// Multi-layer 3D Hair Solver (runs heavy analysis ONCE on portrait/mask cache rebuild,
// zero per-frame pixel loops, zero lip-sync overhead):
//
//   1. Hair Alpha Matting & Background Color Decontamination (色溢去除 / 去光边):
//      - Estimates local foreground hair color (F) inward along mask normal and
//        local exterior background color (B) outward along mask normal.
//      - Refines semi-transparent fringe alpha via color-line projection when F/B
//        contrast is clear (gracefully falls back when hair matches background!).
//      - Solves F_true = (C - (1 - a) * B) / a to strip white/dark halos on
//        dark hair, light/blonde hair, and curly wisps alike.
//   2. Volumetric Hair Thickness / Depth Field (96×96 RGBA packed texture):
//      - Fast 2-pass Chamfer distance transform inside the hair mask + normalized
//        luminance ridge cues -> genuine 3D crown/volume depth relief (`A`).
//   3. Strand-Orientation Field (2D Structure Tensor, packed in same 96×96 texture):
//      - Smoothed luminance gradients -> dominant strand tangent (`R`, `G`) and
//        anisotropy/coherence (`B`), letting vertex lag flow along hair locks
//        instead of shearing horizontally across strands.
//   4. 2nd-Order Damped Spring-Damper Physics:
//      - Separate critically-underdamped oscillators for mid-length hair and
//        lower/drape tips with clamped semi-implicit Euler sub-stepping.

import { smoothstep } from './math';
import {
  sampleHairRegionMask01,
  type HairRegionMaskRaster,
} from './hairRegionMask';

export const HAIR_FIELD_RES = 96;

export interface HairAnalysisResult {
  /** Decontaminated pure-hair RGB overlay (non-zero alpha strictly on hair fringe pixels). */
  decontamFringeCanvas: HTMLCanvasElement;
  /** Packed 96×96 RGBA field: R=tangentX, G=tangentY, B=coherence*hairW, A=volumeDepth. */
  hairFieldCanvas: HTMLCanvasElement;
  /** Robust dark inner-hair under-layer RGB sampled from the portrait's hair interior. */
  innerHairRgb: [number, number, number];
  /** Whether a meaningful hair region was detected around the skull/temples. */
  hasHairRegion: boolean;
  /** Monotonic version matching the rebuild pass (for WebGL texture upload caching). */
  version: number;
}

export interface HairSpringState {
  yaw: number;
  pitch: number;
  roll: number;
  vy: number;
  vp: number;
  vr: number;
  t: number;
  init: boolean;
}

export function createHairSpringState(): HairSpringState {
  return { yaw: 0, pitch: 0, roll: 0, vy: 0, vp: 0, vr: 0, t: 0, init: false };
}

export interface HairThreeSegmentRig {
  midYaw: number;
  midPitch: number;
  midRoll: number;
  drapeYaw: number;
  drapePitch: number;
  drapeRoll: number;
}

let _analysisSeq = 0;

/** Create an empty/reusable 2D canvas of exact dimensions. */
function ensureCanvas(
  existing: HTMLCanvasElement | null,
  w: number,
  h: number
): HTMLCanvasElement {
  const c = existing ?? document.createElement('canvas');
  if (c.width !== w || c.height !== h) {
    c.width = w;
    c.height = h;
  }
  return c;
}

/**
 * Compute hair alpha matte refinement, fringe color decontamination, volumetric
 * thickness map, and 2D structure-tensor strand-orientation field.
 *
 * Modifies `maskCanvas` in place with the refined wispy hair alpha (leaving the
 * face interior 100% solid and never overriding untouched pixels).
 */
export function buildHairAnalysis(params: {
  sourcePixels: Uint8ClampedArray;
  maskCanvas: HTMLCanvasElement;
  width: number;
  height: number;
  sphereCx: number;
  sphereCy: number;
  sphereRx: number;
  sphereRy: number;
  chinY: number;
  eyeMidY: number;
  faceH: number;
  hasTransparentBg: boolean;
  paintedHairMask?: HairRegionMaskRaster | null;
  prevDecontamCanvas?: HTMLCanvasElement | null;
  prevFieldCanvas?: HTMLCanvasElement | null;
}): HairAnalysisResult {
  const {
    sourcePixels,
    maskCanvas,
    width,
    height,
    sphereCx,
    sphereCy,
    sphereRx,
    sphereRy,
    chinY,
    eyeMidY,
    faceH,
    hasTransparentBg,
    paintedHairMask = null,
    prevDecontamCanvas = null,
    prevFieldCanvas = null,
  } = params;

  const decontamFringeCanvas = ensureCanvas(prevDecontamCanvas, width, height);
  const hairFieldCanvas = ensureCanvas(prevFieldCanvas, HAIR_FIELD_RES, HAIR_FIELD_RES);
  const dCtx = decontamFringeCanvas.getContext('2d');
  const fCtx = hairFieldCanvas.getContext('2d');
  const mCtx = maskCanvas.getContext('2d');

  const fallbackResult: HairAnalysisResult = {
    decontamFringeCanvas,
    hairFieldCanvas,
    innerHairRgb: [36, 30, 28],
    hasHairRegion: false,
    version: ++_analysisSeq,
  };
  if (!dCtx || !fCtx || !mCtx) return fallbackResult;

  dCtx.clearRect(0, 0, width, height);
  fCtx.clearRect(0, 0, HAIR_FIELD_RES, HAIR_FIELD_RES);

  const maskImg = mCtx.getImageData(0, 0, width, height);
  const md = maskImg.data;
  const originalAlpha = new Uint8Array(width * height);
  for (let i = 0; i < originalAlpha.length; i++) originalAlpha[i] = md[i * 4 + 3];

  // Approximate protected core face oval (never decontaminate or deform eyes, mouth, nose, skin).
  const faceCoreRx = Math.max(16, Math.min(sphereRx * 0.62, faceH * 0.56));
  const faceCoreRy = Math.max(20, Math.min(sphereRy * 0.58, faceH * 0.66));
  const faceCoreCy = eyeMidY + faceH * 0.34;
  const invFaceRx2 = 1 / (faceCoreRx * faceCoreRx);
  const invFaceRy2 = 1 / (faceCoreRy * faceCoreRy);

  const isInsideFaceCore = (x: number, y: number): boolean => {
    const dx = x - sphereCx;
    const dy = y - faceCoreCy;
    return dx * dx * invFaceRx2 + dy * dy * invFaceRy2 < 0.86;
  };

  // --- Step 1: Collect interior hair luminance stats (handles dark, brown, and blonde/light hair) ---
  let hairSumR = 0;
  let hairSumG = 0;
  let hairSumB = 0;
  let hairSamples = 0;
  const lumHist = new Uint16Array(32);

  const scanY0 = Math.max(0, Math.floor(sphereCy - sphereRy * 1.18));
  const scanY1 = Math.min(height - 1, Math.ceil(chinY + faceH * 0.25));
  const scanX0 = Math.max(0, Math.floor(sphereCx - sphereRx * 1.25));
  const scanX1 = Math.min(width - 1, Math.ceil(sphereCx + sphereRx * 1.25));

  const hasPaintedHair = Boolean(
    paintedHairMask && paintedHairMask.width > 0 && paintedHairMask.height > 0
  );
  const phScaleX = hasPaintedHair ? paintedHairMask!.width / width : 0;
  const phScaleY = hasPaintedHair ? paintedHairMask!.height / height : 0;
  const samplePainted = (x: number, y: number): number =>
    hasPaintedHair
      ? sampleHairRegionMask01(
          paintedHairMask!.alpha,
          paintedHairMask!.width,
          paintedHairMask!.height,
          x,
          y,
          phScaleX,
          phScaleY
        )
      : 0;

  for (let y = scanY0; y <= scanY1; y += 2) {
    const rowOff = y * width;
    for (let x = scanX0; x <= scanX1; x += 2) {
      if (isInsideFaceCore(x, y)) continue;
      // Only consider crown / temple / upper-side hair zone for interior tone estimation.
      if (y > chinY - faceH * 0.08 && Math.abs(x - sphereCx) < faceCoreRx * 0.95) continue;
      const idx = rowOff + x;
      const p = idx * 4;
      if (sourcePixels[p + 3] < 230) continue;
      if (hasPaintedHair) {
        if (samplePainted(x, y) < 0.35) continue;
      } else if (md[p + 3] < 235) {
        continue;
      }
      const r = sourcePixels[p];
      const g = sourcePixels[p + 1];
      const b = sourcePixels[p + 2];
      const lum = 0.299 * r + 0.587 * g + 0.114 * b;
      lumHist[Math.min(31, (lum / 8) | 0)]++;
      hairSumR += r;
      hairSumG += g;
      hairSumB += b;
      hairSamples++;
    }
  }

  const hasHairRegion = hairSamples >= 40;
  let avgHairR = 45;
  let avgHairG = 38;
  let avgHairB = 34;
  let p20Lum = 30;
  let p85Lum = 120;
  if (hasHairRegion) {
    avgHairR = hairSumR / hairSamples;
    avgHairG = hairSumG / hairSamples;
    avgHairB = hairSumB / hairSamples;
    let acc = 0;
    const t20 = hairSamples * 0.20;
    const t85 = hairSamples * 0.85;
    let got20 = false;
    for (let bin = 0; bin < 32; bin++) {
      acc += lumHist[bin];
      if (!got20 && acc >= t20) {
        p20Lum = bin * 8 + 4;
        got20 = true;
      }
      if (acc >= t85) {
        p85Lum = Math.max(p20Lum + 16, bin * 8 + 4);
        break;
      }
    }
  }

  // Darkened under-hair shade (for baked inner-hair gap fill without leaving bright wall slivers).
  const avgLum = Math.max(8, 0.299 * avgHairR + 0.587 * avgHairG + 0.114 * avgHairB);
  const underScale = Math.max(0.55, Math.min(0.84, (p20Lum * 0.92) / avgLum));
  const innerHairRgb: [number, number, number] = [
    Math.round(Math.max(8, Math.min(240, avgHairR * underScale))),
    Math.round(Math.max(8, Math.min(240, avgHairG * underScale))),
    Math.round(Math.max(8, Math.min(240, avgHairB * underScale))),
  ];

  // --- Step 2: Hair fringe alpha matte refinement & background color decontamination ---
  // Skip decontamination when background is pure transparent PNG (no background bleed).
  if (hasHairRegion && !hasTransparentBg) {
    const outDecontam = dCtx.createImageData(width, height);
    const dd = outDecontam.data;
    const maxStepIn = Math.max(5, Math.min(12, Math.round(sphereRx * 0.08)));
    const maxStepOut = Math.max(5, Math.min(14, Math.round(sphereRx * 0.095)));
    let maskChanged = false;

    for (let y = scanY0; y <= scanY1; y++) {
      const rowOff = y * width;
      for (let x = scanX0; x <= scanX1; x++) {
        const idx = rowOff + x;
        const p = idx * 4;
        const aByte = md[p + 3];
        // Strictly target the semi-transparent wispy edge band (never touch solid core or face).
        if (aByte <= 8 || aByte >= 247) continue;
        if (isInsideFaceCore(x, y)) continue;
        if (hasPaintedHair && samplePainted(x, y) < 0.08) continue;
        // Skip lower chin/neck junction so decontamination never alters neck skin!
        if (y > chinY - faceH * 0.12 && Math.abs(x - sphereCx) < faceCoreRx * 0.95) continue;

        const sa = sourcePixels[p + 3];
        if (sa < 120) continue;

        // Estimate outward mask gradient (points from solid hair toward background).
        const xm = x > 0 ? x - 1 : x;
        const xp = x < width - 1 ? x + 1 : x;
        const ym = y > 0 ? y - 1 : y;
        const yp = y < height - 1 ? y + 1 : y;
        const gaX = originalAlpha[rowOff + xp] - originalAlpha[rowOff + xm];
        const gaY = originalAlpha[yp * width + x] - originalAlpha[ym * width + x];
        const gLen = Math.hypot(gaX, gaY);
        if (gLen < 1.5) continue;
        const nx = gaX / gLen; // points INWARD toward solid hair
        const ny = gaY / gLen;

        // Sample interior pure hair color F along +normal.
        let fR = 0, fG = 0, fB = 0, fFound = false;
        for (let s = 2; s <= maxStepIn; s++) {
          const sx = Math.round(x + nx * s);
          const sy = Math.round(y + ny * s);
          if (sx < 0 || sy < 0 || sx >= width || sy >= height) break;
          const sp = (sy * width + sx) * 4;
          if (originalAlpha[sy * width + sx] >= 242 && sourcePixels[sp + 3] >= 220
            && !isInsideFaceCore(sx, sy) && (!hasPaintedHair || samplePainted(sx, sy) >= 0.35)) {
            fR = sourcePixels[sp];
            fG = sourcePixels[sp + 1];
            fB = sourcePixels[sp + 2];
            fFound = true;
            break;
          }
        }
        if (!fFound) continue;

        // Sample exterior background color B along -normal.
        let bR = 0, bG = 0, bB = 0, bFound = false;
        for (let s = 2; s <= maxStepOut; s++) {
          const sx = Math.round(x - nx * s);
          const sy = Math.round(y - ny * s);
          if (sx < 0 || sy < 0 || sx >= width || sy >= height) break;
          const sp = (sy * width + sx) * 4;
          if (originalAlpha[sy * width + sx] <= 12 && sourcePixels[sp + 3] >= 200) {
            bR = sourcePixels[sp];
            bG = sourcePixels[sp + 1];
            bB = sourcePixels[sp + 2];
            bFound = true;
            break;
          }
        }
        if (!bFound) continue;

        const dr = fR - bR;
        const dg = fG - bG;
        const db = fB - bB;
        const fbDist2 = dr * dr + dg * dg + db * db;
        const fbDist = Math.sqrt(fbDist2);
        // When hair and background share almost the same color, gracefully leave mask untouched
        // (avoids punching holes or amplifying sensor noise on hardest edge cases).
        const conf = smoothstep(18, 56, fbDist);
        if (conf <= 0.01) continue;

        const cR = sourcePixels[p];
        const cG = sourcePixels[p + 1];
        const cB = sourcePixels[p + 2];

        // Color-line matte projection: alpha = dot(C - B, F - B) / |F - B|^2
        const proj = ((cR - bR) * dr + (cG - bG) * dg + (cB - bB) * db) / Math.max(1, fbDist2);
        const origA = aByte / 255;
        const matteA = Math.max(0, Math.min(1, proj));
        const residual = Math.hypot(cR - bR - matteA * dr, cG - bG - matteA * dg,
          cB - bB - matteA * db);
        const fitConfidence = conf * (1 - smoothstep(12, 40, residual));
        if (fitConfidence <= 0.01) continue;
        // Gentle blend keeps thin wispy strands intact without stripping curl volume.
        const refinedA = hasPaintedHair ? origA : origA + (matteA - origA) * (0.64 * fitConfidence);
        const newAByte = Math.max(0, Math.min(255, Math.round(refinedA * 255)));
        if (newAByte !== aByte) {
          md[p + 3] = newAByte;
          maskChanged = true;
        }

        // Exact background color decontamination: F_true = (C - (1 - a) * B) / a
        // Clamped tightly toward sampled interior F so JPEG fringe noise never spikes.
        const effA = Math.max(0.22, refinedA);
        const invA = 1 / effA;
        const rawFr = (cR - (1 - refinedA) * bR) * invA;
        const rawFg = (cG - (1 - refinedA) * bG) * invA;
        const rawFb = (cB - (1 - refinedA) * bB) * invA;
        // Softly blend recovered true foreground with interior hair sample for crisp halo-free edges.
        const cleanR = Math.max(0, Math.min(255, rawFr * 0.55 + fR * 0.45));
        const cleanG = Math.max(0, Math.min(255, rawFg * 0.55 + fG * 0.45));
        const cleanB = Math.max(0, Math.min(255, rawFb * 0.55 + fB * 0.45));

        const fringeW = Math.min(1, fitConfidence * (1 - Math.abs(refinedA - 0.5) * 1.45));
        const outAlpha = Math.round(255 * Math.max(0.25 * fitConfidence, Math.min(0.95, fringeW * 1.15)));
        if (outAlpha > 4) {
          dd[p] = Math.round(cleanR);
          dd[p + 1] = Math.round(cleanG);
          dd[p + 2] = Math.round(cleanB);
          dd[p + 3] = outAlpha;
        }
      }
    }

    if (maskChanged) {
      mCtx.putImageData(maskImg, 0, 0);
    }
    dCtx.putImageData(outDecontam, 0, 0);
  }

  // --- Step 3: Build 96×96 packed Volumetric Depth + Strand-Orientation Field ---
  const N = HAIR_FIELD_RES;
  const total = N * N;
  const lumGrid = new Float32Array(total);
  const hairGrid = new Uint8Array(total);
  const distGrid = new Float32Array(total);

  for (let gy = 0; gy < N; gy++) {
    const sy = Math.min(height - 1, Math.floor(((gy + 0.5) / N) * height));
    const rowS = sy * width;
    const rowG = gy * N;
    for (let gx = 0; gx < N; gx++) {
      const sx = Math.min(width - 1, Math.floor(((gx + 0.5) / N) * width));
      const p = (rowS + sx) * 4;
      lumGrid[rowG + gx] =
        0.299 * sourcePixels[p] + 0.587 * sourcePixels[p + 1] + 0.114 * sourcePixels[p + 2];
      // Hair zone: prioritize user-painted hair mask when present, still strictly outside face core oval.
      const isHairCell = hasPaintedHair
        ? samplePainted(sx, sy) > 0.12 && !isInsideFaceCore(sx, sy)
        : md[p + 3] > 32 && !isInsideFaceCore(sx, sy);
      if (isHairCell) {
        hairGrid[rowG + gx] = 1;
        distGrid[rowG + gx] = 999;
      }
    }
  }

  // Fast 2-pass Chamfer distance transform inside hair region for smooth hair thickness depth.
  for (let y = 1; y < N - 1; y++) {
    const r = y * N;
    for (let x = 1; x < N - 1; x++) {
      const i = r + x;
      if (!hairGrid[i]) continue;
      const d = Math.min(
        distGrid[i],
        distGrid[i - 1] + 1,
        distGrid[i - N] + 1,
        distGrid[i - N - 1] + 1.414,
        distGrid[i - N + 1] + 1.414
      );
      distGrid[i] = d;
    }
  }
  let maxDist = 1;
  for (let y = N - 2; y >= 1; y--) {
    const r = y * N;
    for (let x = N - 2; x >= 1; x--) {
      const i = r + x;
      if (!hairGrid[i]) continue;
      const d = Math.min(
        distGrid[i],
        distGrid[i + 1] + 1,
        distGrid[i + N] + 1,
        distGrid[i + N + 1] + 1.414,
        distGrid[i + N - 1] + 1.414
      );
      distGrid[i] = d;
      if (d < 900 && d > maxDist) maxDist = d;
    }
  }
  const normDistMax = Math.max(4, Math.min(18, maxDist * 0.85));

  // Structure tensor raw components from luminance gradients.
  const jxx = new Float32Array(total);
  const jxy = new Float32Array(total);
  const jyy = new Float32Array(total);
  for (let y = 1; y < N - 1; y++) {
    const r = y * N;
    for (let x = 1; x < N - 1; x++) {
      const i = r + x;
      if (!hairGrid[i]) continue;
      const gx =
        (lumGrid[i - N + 1] + 2 * lumGrid[i + 1] + lumGrid[i + N + 1]) -
        (lumGrid[i - N - 1] + 2 * lumGrid[i - 1] + lumGrid[i + N - 1]);
      const gy =
        (lumGrid[i + N - 1] + 2 * lumGrid[i + N] + lumGrid[i + N + 1]) -
        (lumGrid[i - N - 1] + 2 * lumGrid[i - N] + lumGrid[i - N + 1]);
      jxx[i] = gx * gx;
      jxy[i] = gx * gy;
      jyy[i] = gy * gy;
    }
  }

  // Fast 2-pass 3×3 smoothing of structure tensor for coherent hair lock tangents.
  const blur3 = (src: Float32Array): Float32Array => {
    const tmp = new Float32Array(total);
    for (let y = 1; y < N - 1; y++) {
      const r = y * N;
      for (let x = 1; x < N - 1; x++) {
        const i = r + x;
        tmp[i] =
          (src[i - N - 1] + src[i - N] + src[i - N + 1] +
            src[i - 1] + src[i] * 2 + src[i + 1] +
            src[i + N - 1] + src[i + N] + src[i + N + 1]) * 0.1;
      }
    }
    return tmp;
  };
  const sxx = blur3(blur3(jxx));
  const sxy = blur3(blur3(jxy));
  const syy = blur3(blur3(jyy));

  const fieldImg = fCtx.createImageData(N, N);
  const fd = fieldImg.data;
  const lumSpan = Math.max(18, p85Lum - p20Lum);

  for (let y = 0; y < N; y++) {
    const r = y * N;
    for (let x = 0; x < N; x++) {
      const i = r + x;
      const o = i * 4;
      if (!hairGrid[i]) {
        // Default neutral vertical tangent, zero coherence, zero thickness.
        fd[o] = 128;
        fd[o + 1] = 255;
        fd[o + 2] = 0;
        fd[o + 3] = 0;
        continue;
      }
      const xx = sxx[i];
      const xy = sxy[i];
      const yy = syy[i];
      const trace = xx + yy;
      const diff = xx - yy;
      const rad = Math.hypot(diff, 2 * xy);
      const coh = trace > 1e-3 ? Math.max(0, Math.min(1, rad / trace)) : 0;

      // Dominant eigenvector points ACROSS strands; tangent runs perpendicular (along strands!).
      const gradAngle = 0.5 * Math.atan2(2 * xy, diff);
      let tx = -Math.sin(gradAngle);
      let ty = Math.cos(gradAngle);
      // Canonical downward sign so interpolation across neighbors never cancels out.
      if (ty < 0) {
        tx = -tx;
        ty = -ty;
      }
      // Gentle default toward vertical drape where coherence is weak (e.g. curls / flat hair).
      const txB = tx * coh;
      const tyB = ty * coh + (1 - coh);
      const tLen = Math.max(1e-4, Math.hypot(txB, tyB));
      tx = txB / tLen;
      ty = tyB / tLen;

      // Volumetric thickness: combines distance-from-hair-edge + normalized outer highlight ridge.
      const dist01 = Math.max(0, Math.min(1, distGrid[i] / normDistMax));
      const lum01 = Math.max(0, Math.min(1, (lumGrid[i] - p20Lum) / lumSpan));
      const volume = Math.max(0, Math.min(1, dist01 * 0.72 + lum01 * 0.28));

      fd[o] = Math.round(128 + tx * 127);
      fd[o + 1] = Math.round(128 + ty * 127);
      fd[o + 2] = Math.round(Math.max(0.08, coh) * 255);
      fd[o + 3] = Math.round(volume * 255);
    }
  }
  fCtx.putImageData(fieldImg, 0, 0);

  return {
    decontamFringeCanvas,
    hairFieldCanvas,
    innerHairRgb,
    hasHairRegion,
    version: ++_analysisSeq,
  };
}

/**
 * Advance a critically-underdamped 2nd-order spring-damper oscillator using
 * clamped semi-implicit Euler sub-steps (unconditionally stable at any FPS).
 */
export function stepHairSpring(
  state: HairSpringState,
  targetYaw: number,
  targetPitch: number,
  targetRoll: number,
  timeSec: number,
  omega: number,
  zeta: number,
  enabled: boolean
): void {
  if (!state.init || !Number.isFinite(timeSec) || !enabled
    || timeSec < state.t || timeSec - state.t > 0.5) {
    state.yaw = targetYaw;
    state.pitch = targetPitch;
    state.roll = targetRoll;
    state.vy = 0;
    state.vp = 0;
    state.vr = 0;
    state.t = Number.isFinite(timeSec) ? timeSec : 0;
    state.init = Number.isFinite(timeSec);
    return;
  }
  const rawDt = timeSec - state.t;
  if (Math.abs(rawDt) <= 0.0005) return;
  const steps = Math.max(1, Math.ceil(rawDt / (1 / 120)));
  const dt = rawDt / steps;
  const k = omega * omega;
  const c = 2 * zeta * omega;

  for (let s = 0; s < steps; s++) {
    const ay = k * (targetYaw - state.yaw) - c * state.vy;
    const ap = k * (targetPitch - state.pitch) - c * state.vp;
    const ar = k * (targetRoll - state.roll) - c * state.vr;
    state.vy += ay * dt;
    state.vp += ap * dt;
    state.vr += ar * dt;
    state.yaw += state.vy * dt;
    state.pitch += state.vp * dt;
    state.roll += state.vr * dt;
  }
  state.t = timeSec;
}
