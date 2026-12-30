/**
 * Landmark-anchored registration of the 2D portrait face onto a 3D head.
 *
 * The portrait side is the MediaPipe 468-landmark mesh (0..1000 space).
 * The model side is a set of target anchors measured from the head surface
 * itself (silhouette width profile + centreline depth profile, see
 * analyzeHeadSurface in faceOnModel.ts): forehead top, brow, eye line,
 * nose tip, mouth line, chin, and the half-width of the head at every row.
 *
 * Mapping is piecewise-linear in Y through the feature rows (so eyes, nose
 * and mouth land on the model's own feature rows when geometry exposes
 * them, and on anatomical rows otherwise) and silhouette-conforming in X
 * (each row is scaled to the head's measured half-width at that row, so
 * the jaw/cheek contour follows the model instead of overflowing it).
 * Identity is preserved by construction: relative feature spacing comes
 * from the portrait, only the frame comes from the model.
 */

export interface TargetAnchors {
  cx: number;
  topY: number; browY: number; eyeY: number; noseY: number; mouthY: number; chinY: number;
  cheekHalfW: number;
  /** Measured silhouette half-width per row, y ascending. */
  widthProfile: Array<{ y: number; halfW: number }>;
  /** Which feature rows were detected from geometry vs anatomical fallback. */
  detected: { brow: boolean; eyes: boolean; nose: boolean; mouth: boolean };
  confidence: number;
}

export interface SourceFeatures {
  cx: number; cheekHalfW: number;
  topY: number; browY: number; eyeY: number; noseY: number; mouthY: number; chinY: number;
}

const avgY = (v: ArrayLike<number>, ids: number[]) =>
  ids.reduce((s, i) => s + v[i * 3 + 1], 0) / ids.length;

/** Feature rows of the portrait from named MediaPipe landmarks. */
export function sourceFeatures(verts: ArrayLike<number>): SourceFeatures {
  return {
    cx: (verts[234 * 3] + verts[454 * 3]) / 2,
    cheekHalfW: Math.max(1, Math.abs(verts[454 * 3] - verts[234 * 3]) / 2),
    topY: verts[10 * 3 + 1],
    browY: avgY(verts, [70, 105, 107, 336, 334, 300]),
    eyeY: avgY(verts, [33, 133, 159, 145, 362, 263, 386, 374]),
    noseY: verts[1 * 3 + 1],
    mouthY: avgY(verts, [13, 14, 61, 291]),
    chinY: verts[152 * 3 + 1],
  };
}

function piecewise(xs: number[], ys: number[], x: number): number {
  if (x <= xs[0]) {
    const slope = (ys[1] - ys[0]) / Math.max(1e-6, xs[1] - xs[0]);
    return ys[0] + (x - xs[0]) * slope;
  }
  for (let i = 1; i < xs.length; i++) {
    if (x <= xs[i]) {
      const t = (x - xs[i - 1]) / Math.max(1e-6, xs[i] - xs[i - 1]);
      return ys[i - 1] + t * (ys[i] - ys[i - 1]);
    }
  }
  const n = xs.length;
  const slope = (ys[n - 1] - ys[n - 2]) / Math.max(1e-6, xs[n - 1] - xs[n - 2]);
  return ys[n - 1] + (x - xs[n - 1]) * slope;
}

export interface LandmarkFit {
  map: (x: number, y: number) => [number, number];
  source: SourceFeatures;
  target: TargetAnchors;
  /** Mean/max anchor error in px on a 512px-tall head render. */
  report: { meanPx: number; maxPx: number; contourPx: number; featurePx: number };
}

const clamp = (n: number, a: number, b: number) => Math.min(b, Math.max(a, n));

export function createLandmarkFit(
  verts: ArrayLike<number>,
  target: TargetAnchors,
  user: { scale: number; x: number; y: number; boxW: number; boxH: number },
): LandmarkFit {
  const src = sourceFeatures(verts);
  // Enforce monotone target rows with minimum spacing (detected rows can
  // cross on noisy geometry; a crossed row would fold the texture).
  const faceH = Math.max(1e-6, target.topY - target.chinY);
  const rows = [target.topY, target.browY, target.eyeY, target.noseY, target.mouthY, target.chinY];
  for (let i = 1; i < rows.length; i++) rows[i] = Math.min(rows[i], rows[i - 1] - faceH * 0.03);
  const srcRows = [src.topY, src.browY, src.eyeY, src.noseY, src.mouthY, src.chinY];

  // Silhouette is a hard bound in X: widening past it to preserve aspect
  // is exactly the old overflow defect. A narrower/wider model head
  // legitimately reshapes the face; feature rows stay exact in Y.

  const halfWAt = (y: number): number => {
    const p = target.widthProfile;
    if (!p.length) return target.cheekHalfW;
    const raw = piecewise(p.map((r) => r.y), p.map((r) => r.halfW), y);
    // Clamp row width near cheek width: temple/jaw rows conform, but a
    // pinched row must not drag the eyes or mouth inward.
    return clamp(raw, target.cheekHalfW * 0.48, target.cheekHalfW * 1.02);
  };

  const map = (x: number, y: number): [number, number] => {
    const ty = piecewise(srcRows, rows, y);
    const u = (x - src.cx) / src.cheekHalfW; // -1..1 at the cheeks
    const halfW = halfWAt(ty) * 0.985;
    const mx = target.cx + u * halfW;
    return [
      target.cx + (mx - target.cx) * user.scale + user.x * user.boxW,
      rows[2] + (ty - rows[2]) * user.scale + user.y * user.boxH,
    ];
  };

  // --- Reprojection report -------------------------------------------------
  // Contour: oval landmarks should sit on the measured silhouette.
  // Feature: mapped feature rows vs target feature rows.
  // Errors normalised to a 512px-tall head so numbers are comparable.
  const px = 512 / faceH;
  const OVAL = [10, 338, 297, 332, 284, 251, 389, 356, 454, 323, 361, 288, 397, 365,
    379, 378, 400, 377, 152, 148, 176, 149, 150, 136, 172, 58, 132, 93, 234, 127,
    162, 21, 54, 103, 67, 109];
  let contourSum = 0, contourMax = 0, contourN = 0;
  for (const id of OVAL) {
    // Side contour only: forehead/chin oval points sit near the centreline,
    // where distance-to-silhouette is not a registration error.
    if (Math.abs(verts[id * 3] - src.cx) < src.cheekHalfW * 0.55) continue;
    const [mx, my] = map(verts[id * 3], verts[id * 3 + 1]);
    if (my > rows[0] - faceH * 0.02 || my < rows[5] + faceH * 0.02) continue;
    const err = Math.max(0, Math.abs(mx - target.cx) - halfWAt(my)) * px; // silhouette overshoot
    contourSum += err; contourMax = Math.max(contourMax, err); contourN++;
  }
  const featureErrs = srcRows.map((y, i) => Math.abs(map(src.cx, y)[1] - rows[i]) * px);
  const contourPx = contourN ? contourSum / contourN : 0;
  const featurePx = featureErrs.reduce((a, b) => a + b, 0) / featureErrs.length;
  return {
    map, source: src, target,
    report: {
      meanPx: (contourPx + featurePx) / 2,
      maxPx: Math.max(contourMax, ...featureErrs),
      contourPx, featurePx,
    },
  };
}

/**
 * Error of the pre-landmark fit (uniform scale from cheek width against the
 * head bounding box, centred) measured the same way, for before/after.
 */
export function legacyFitErrorPx(
  verts: ArrayLike<number>,
  target: TargetAnchors,
  box: { cx: number; cy: number; w: number; h: number },
): { meanPx: number; maxPx: number } {
  const src = sourceFeatures(verts);
  const k = (box.w * 0.78) / (src.cheekHalfW * 2);
  const cy = (src.topY + src.chinY) / 2;
  const map = (x: number, y: number): [number, number] => [
    box.cx + (x - src.cx) * k,
    box.cy - box.h * 0.08 - (y - cy) * k,
  ];
  const faceH = Math.max(1e-6, target.topY - target.chinY);
  const px = 512 / faceH;
  const halfWAt = (y: number) => target.widthProfile.length
    ? clamp(piecewise(target.widthProfile.map((r) => r.y), target.widthProfile.map((r) => r.halfW), y),
        target.cheekHalfW * 0.48, target.cheekHalfW * 1.02)
    : target.cheekHalfW;
  const errs: number[] = [];
  for (const id of [234, 454, 152, 10, 33, 263, 1, 61, 291]) {
    const [mx, my] = map(verts[id * 3], verts[id * 3 + 1]);
    errs.push(Math.max(0, Math.abs(mx - target.cx) - halfWAt(my)) * px);
  }
  const rows = [target.topY, target.eyeY, target.noseY, target.mouthY, target.chinY];
  const srcRows = [src.topY, src.eyeY, src.noseY, src.mouthY, src.chinY];
  srcRows.forEach((y, i) => errs.push(Math.abs(map(src.cx, y)[1] - rows[i]) * px));
  return { meanPx: errs.reduce((a, b) => a + b, 0) / errs.length, maxPx: Math.max(...errs) };
}
