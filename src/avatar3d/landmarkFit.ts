/**
 * Identity-preserving 2D-to-3D head registration.
 *
 * Strictly uses a single uniform similarity transform (scaleX === scaleY === k)
 * with NO piecewise-linear vertical stretching and NO per-row horizontal pinching.
 * This guarantees 100% consistency with the original portrait's facial features:
 * eye spacing, brow-to-eye height, nose bridge length, philtrum, lip proportions,
 * cheekbones, jawline angle, and chin shape remain mathematically identical.
 */

export interface FeatureYs {
  top: number;
  brow: number;
  eye: number;
  nose: number;
  mouth: number;
  chin: number;
}

export interface SourceFeatures {
  cx: number;
  leftX: number;
  rightX: number;
  cheekHalfW: number;
  y: FeatureYs;
}

export interface TargetSurface {
  /** World-space bounds of the measured head geometry (hair excluded). */
  minY: number;
  maxY: number;
  centerX: number;
  centerZ: number;
  width: number;
  height: number;
  depth: number;
  /**
   * Symmetric silhouette half-width (in world units) sampled at evenly spaced
   * Y rows from `minY` (index 0) to `maxY` (index length - 1).
   */
  profileRows: number[];
  /** World-Y positions of anatomical features on the target head (Y upward). */
  featureWorldY: FeatureYs;
  /** Which features were detected directly from 3D surface geometry relief. */
  detected: string[];
}

export interface FitOffset {
  scale: number;
  x: number;
  y: number;
}

export interface FitReport {
  /** Mean reprojection error across key landmarks, normalised to a 512px head height. */
  meanPx: number;
  /** Maximum error among key landmarks (512px scale). */
  maxPx: number;
  /** Mean error of facial oval contour points outside the head silhouette (512px scale). */
  contourPx: number;
  /** Mean error across [brow, eye, nose, mouth, chin] (512px scale). */
  featurePx: number;
  /** Error of the previous uniform cheek-width fit on the same 3D head (512px scale). */
  legacyMeanPx: number;
  /** Anatomical features detected from actual 3D relief vs standard ratios. */
  detected: string[];
  /** Maximum X/Y aspect ratio distortion (strictly 0 for identity-preserving fit). */
  distortion: number;
}

export interface LandmarkFit {
  /** Map a portrait-space vertex (0..1000, Y down) to target head world XY (uniform scale). */
  mapPoint: (vx: number, vy: number) => { x: number; y: number };
  /** Sample target silhouette half-width at a given world Y. */
  silhouetteHalfW: (worldY: number) => number;
  /** Single uniform scale (world units per portrait px) applied equally to X and Y. */
  nominalScale: number;
  /** World Y of the mapped face centre (midpoint of top and chin). */
  faceCenterY: number;
  /** Measured portrait source features. */
  source: SourceFeatures;
  /** Source Y reference knots. */
  knotsSrcY: number[];
  /** Uniformly mapped destination Y positions (preserves exact source ratios). */
  knotsDstY: number[];
  /** Normalized 512px reprojection accuracy report. */
  report: FitReport;
}

const avgY = (verts: number[], ids: number[]): number => {
  let s = 0;
  for (let i = 0; i < ids.length; i++) s += verts[ids[i] * 3 + 1];
  return s / ids.length;
};

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

const BROW_IDS = [70, 105, 107, 336, 334, 300];
const EYE_IDS = [33, 133, 362, 263];
const MOUTH_IDS = [13, 14, 61, 291];
const KEY_OVAL_IDS = [10, 338, 297, 332, 284, 251, 389, 356, 454, 323, 361, 288, 397, 365, 379, 378, 400, 377, 152, 148, 176, 149, 150, 136, 172, 58, 132, 93, 234, 127, 162, 21, 54, 103, 67, 109];

/** Standard anatomical height fractions inside the head box (0 = chin/bottom, 1 = crown). */
export const DEFAULT_FEATURE_FRACS: FeatureYs = {
  top: 0.80,
  brow: 0.61,
  eye: 0.51,
  nose: 0.36,
  mouth: 0.21,
  chin: 0.05,
};

/** Extract core facial landmark anchors from MediaPipe 468 vertices (0..1000 space). */
export function sourceFeatures(verts: number[]): SourceFeatures {
  const leftX = verts[234 * 3];
  const rightX = verts[454 * 3];
  const cx = (leftX + rightX) * 0.5;
  const cheekHalfW = Math.max(1, Math.abs(rightX - leftX) * 0.5);

  const top = verts[10 * 3 + 1];
  const rawChin = verts[152 * 3 + 1];
  const span = Math.max(20, rawChin - top);
  const minGap = span * 0.03;

  const brow = Math.max(top + minGap, avgY(verts, BROW_IDS));
  const eye = Math.max(brow + minGap, avgY(verts, EYE_IDS));
  const nose = Math.max(eye + minGap, verts[1 * 3 + 1]);
  const mouth = Math.max(nose + minGap, avgY(verts, MOUTH_IDS));
  const chin = Math.max(mouth + minGap, rawChin);

  return {
    cx,
    leftX,
    rightX,
    cheekHalfW,
    y: { top, brow, eye, nose, mouth, chin },
  };
}

/** Sample a row-profile array with linear interpolation. */
export function sampleProfile(rows: number[], minY: number, maxY: number, worldY: number): number {
  const n = rows.length;
  if (n === 0) return 0;
  if (n === 1) return rows[0];
  const t = clamp((worldY - minY) / Math.max(1e-6, maxY - minY), 0, 1);
  const f = t * (n - 1);
  const i0 = Math.floor(f);
  const i1 = Math.min(n - 1, i0 + 1);
  const frac = f - i0;
  return rows[i0] * (1 - frac) + rows[i1] * frac;
}

export function legacyFitErrorPx(verts: number[], target: TargetSurface): number {
  const src = sourceFeatures(verts);
  const pxPerWorld = 512 / Math.max(1e-5, target.height);
  const k = (target.width * 0.78) / (src.cheekHalfW * 2);
  const cy = (src.y.top + src.y.chin) * 0.5;
  const legacyMidY = (target.minY + target.maxY) * 0.5 - target.height * 0.08;

  const srcYs = [src.y.brow, src.y.eye, src.y.nose, src.y.mouth, src.y.chin];
  const dstYs = [
    target.featureWorldY.brow,
    target.featureWorldY.eye,
    target.featureWorldY.nose,
    target.featureWorldY.mouth,
    target.featureWorldY.chin,
  ];

  let errSum = 0;
  let count = 0;
  for (let i = 0; i < srcYs.length; i++) {
    const mappedY = legacyMidY - (srcYs[i] - cy) * k;
    errSum += Math.abs(mappedY - dstYs[i]) * pxPerWorld;
    count++;
  }
  for (let i = 0; i < KEY_OVAL_IDS.length; i++) {
    const id = KEY_OVAL_IDS[i];
    const mx = target.centerX + (verts[id * 3] - src.cx) * k;
    const my = legacyMidY - (verts[id * 3 + 1] - cy) * k;
    const silW = sampleProfile(target.profileRows, target.minY, target.maxY, my);
    const over = Math.max(0, Math.abs(mx - target.centerX) - silW * 0.92);
    errSum += over * pxPerWorld;
    count++;
  }
  return count > 0 ? errSum / count : 0;
}

/**
 * Create a strictly uniform (aspect-preserving) landmark fit mapping portrait
 * coordinates (0..1000) onto the 3D head surface.
 *
 * Only solves for (uniformScale k, centerY) so the portrait's internal geometry
 * and facial identity are NEVER stretched, squashed, or pinched.
 */
export function createLandmarkFit(
  verts: number[],
  target: TargetSurface,
  user: FitOffset = { scale: 1, x: 0, y: 0 },
): LandmarkFit {
  const src = sourceFeatures(verts);
  const srcCenterY = (src.y.top + src.y.chin) * 0.5;
  const srcFaceH = Math.max(1, src.y.chin - src.y.top);

  const knotsSrcY = [src.y.top, src.y.brow, src.y.eye, src.y.nose, src.y.mouth, src.y.chin];
  const featureTargetsY = [
    target.featureWorldY.top,
    target.featureWorldY.brow,
    target.featureWorldY.eye,
    target.featureWorldY.nose,
    target.featureWorldY.mouth,
    target.featureWorldY.chin,
  ];

  // Candidate height-driven uniform scale & centre.
  const targetFaceH = Math.max(1e-5, target.featureWorldY.top - target.featureWorldY.chin);
  let k = targetFaceH / srcFaceH;

  // Solve optimal vertical centre (weighted least squares on [brow, eye, nose, mouth, chin])
  // without altering the uniform scale ratio between any pair of landmarks.
  const solveCenterY = (scaleK: number): number => {
    const weights = [0.6, 1.0, 1.2, 1.2, 1.0, 0.8];
    let num = 0;
    let den = 0;
    for (let i = 0; i < knotsSrcY.length; i++) {
      // dstY = centerY - (srcY - srcCenterY) * scaleK  =>  centerY = dstY + (srcY - srcCenterY) * scaleK
      num += weights[i] * (featureTargetsY[i] + (knotsSrcY[i] - srcCenterY) * scaleK);
      den += weights[i];
    }
    return num / Math.max(1e-6, den);
  };

  let faceCenterY = solveCenterY(k);

  const silhouetteHalfW = (worldY: number) =>
    sampleProfile(target.profileRows, target.minY, target.maxY, worldY);

  // Tighten the SINGLE uniform scale `k` so every oval contour point (cheeks, jaw,
  // temples, chin) stays comfortably inside the 3D head's curved front arc —
  // never pinching X independently from Y!
  for (let pass = 0; pass < 2; pass++) {
    let minAllowedK = k;
    for (let i = 0; i < KEY_OVAL_IDS.length; i++) {
      const id = KEY_OVAL_IDS[i];
      const dx = Math.abs(verts[id * 3] - src.cx);
      if (dx < 1) continue;
      const my = faceCenterY - (verts[id * 3 + 1] - srcCenterY) * k;
      const silW = silhouetteHalfW(my) * 0.91;
      if (silW > 1e-5) {
        const capK = silW / dx;
        if (capK < minAllowedK) minAllowedK = capK;
      }
    }
    k = minAllowedK;
    faceCenterY = solveCenterY(k);
  }

  // Clamp centre inside the head box bounds so forehead/chin never slide off the skull.
  const halfMappedH = srcFaceH * 0.5 * k;
  const minCY = target.minY + halfMappedH * 0.95;
  const maxCY = target.maxY - halfMappedH * 0.95;
  if (minCY < maxCY) faceCenterY = clamp(faceCenterY, minCY, maxCY);

  const knotsDstY = knotsSrcY.map((sy) => faceCenterY - (sy - srcCenterY) * k);

  const mapPointBase = (vx: number, vy: number): { x: number; y: number } => ({
    x: target.centerX + (vx - src.cx) * k,
    y: faceCenterY - (vy - srcCenterY) * k,
  });

  const mapPoint = (vx: number, vy: number): { x: number; y: number } => {
    const base = mapPointBase(vx, vy);
    const x = target.centerX + (base.x - target.centerX) * user.scale + user.x * target.width;
    const y = faceCenterY + (base.y - faceCenterY) * user.scale + user.y * target.height;
    return { x, y };
  };

  const pxPerWorld = 512 / Math.max(1e-5, target.height);
  const featureSrcYs = [src.y.brow, src.y.eye, src.y.nose, src.y.mouth, src.y.chin];
  const featureDstYs = [
    target.featureWorldY.brow,
    target.featureWorldY.eye,
    target.featureWorldY.nose,
    target.featureWorldY.mouth,
    target.featureWorldY.chin,
  ];

  let featSum = 0;
  let maxPx = 0;
  for (let i = 0; i < featureSrcYs.length; i++) {
    const m = mapPointBase(src.cx, featureSrcYs[i]);
    const e = Math.abs(m.y - featureDstYs[i]) * pxPerWorld;
    featSum += e;
    if (e > maxPx) maxPx = e;
  }
  const featurePx = featSum / featureSrcYs.length;

  let contourSum = 0;
  for (let i = 0; i < KEY_OVAL_IDS.length; i++) {
    const id = KEY_OVAL_IDS[i];
    const m = mapPointBase(verts[id * 3], verts[id * 3 + 1]);
    const silW = silhouetteHalfW(m.y);
    const over = Math.max(0, Math.abs(m.x - target.centerX) - silW * 0.92);
    const e = over * pxPerWorld;
    contourSum += e;
    if (e > maxPx) maxPx = e;
  }
  const contourPx = contourSum / KEY_OVAL_IDS.length;
  const meanPx = (featSum + contourSum) / (featureSrcYs.length + KEY_OVAL_IDS.length);

  return {
    mapPoint,
    silhouetteHalfW,
    nominalScale: k,
    faceCenterY,
    source: src,
    knotsSrcY,
    knotsDstY,
    report: {
      meanPx,
      maxPx,
      contourPx,
      featurePx,
      legacyMeanPx: legacyFitErrorPx(verts, target),
      detected: target.detected,
      distortion: 0,
    },
  };
}
