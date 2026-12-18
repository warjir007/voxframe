// Pure curve/sampling math helpers. No state, no DOM.
// Split from lipSyncRenderer.ts (behaviour-preserving modularization).
import { LocalPt } from './types';

export function evalCatmullRomChainZeroAlloc(
  ptsX: Float32Array,
  ptsY: Float32Array,
  nPts: number,
  outX: Float32Array,
  outY: Float32Array,
  nOut: number
): void {
  if (nPts <= 0 || nOut <= 0) return;
  if (nPts === 1) {
    for (let i = 0; i < nOut; i++) {
      outX[i] = ptsX[0];
      outY[i] = ptsY[0];
    }
    return;
  }
  const segCount = nPts - 1;
  for (let i = 0; i < nOut; i++) {
    const u = nOut === 1 ? 0 : i / (nOut - 1);
    const f = u * segCount;
    const seg = f >= segCount ? segCount - 1 : Math.floor(f);
    const t = f - seg;
    const p0i = seg > 0 ? seg - 1 : 0;
    const p1i = seg;
    const p2i = seg + 1;
    const p3i = seg + 2 < nPts ? seg + 2 : seg + 1;
    const p0x = seg === 0 ? 2 * ptsX[0] - ptsX[1] : ptsX[p0i];
    const p0y = seg === 0 ? 2 * ptsY[0] - ptsY[1] : ptsY[p0i];
    const p1x = ptsX[p1i];
    const p1y = ptsY[p1i];
    const p2x = ptsX[p2i];
    const p2y = ptsY[p2i];
    const p3x = seg + 2 >= nPts ? 2 * ptsX[nPts - 1] - ptsX[nPts - 2] : ptsX[p3i];
    const p3y = seg + 2 >= nPts ? 2 * ptsY[nPts - 1] - ptsY[nPts - 2] : ptsY[p3i];
    const t2 = t * t;
    const t3 = t2 * t;
    outX[i] =
      0.5 *
      (2 * p1x +
        (-p0x + p2x) * t +
        (2 * p0x - 5 * p1x + 4 * p2x - p3x) * t2 +
        (-p0x + 3 * p1x - 3 * p2x + p3x) * t3);
    outY[i] =
      0.5 *
      (2 * p1y +
        (-p0y + p2y) * t +
        (2 * p0y - 5 * p1y + 4 * p2y - p3y) * t2 +
        (-p0y + 3 * p1y - 3 * p2y + p3y) * t3);
  }
}

export function evalCubicBezierPointTangent(
  p0x: number,
  p0y: number,
  p1x: number,
  p1y: number,
  p2x: number,
  p2y: number,
  p3x: number,
  p3y: number,
  t: number,
  out: { x: number; y: number; tx: number; ty: number }
): void {
  const u = 1 - t;
  const uu = u * u;
  const tt = t * t;
  const uuu = uu * u;
  const ttt = tt * t;
  const u2t3 = 3 * uu * t;
  const ut23 = 3 * u * tt;

  out.x = uuu * p0x + u2t3 * p1x + ut23 * p2x + ttt * p3x;
  out.y = uuu * p0y + u2t3 * p1y + ut23 * p2y + ttt * p3y;
  out.tx = 3 * uu * (p1x - p0x) + 6 * u * t * (p2x - p1x) + 3 * tt * (p3x - p2x);
  out.ty = 3 * uu * (p1y - p0y) + 6 * u * t * (p2y - p1y) + 3 * tt * (p3y - p2y);
}

export const EYE_CONTOUR_HALF_SAMPLES = 48;

export const BROW_SPLINE_MAX_CTRL = 12;

export const LUT_BELL_N = 256;

export function sampleBellLut(lut: Float32Array, t01: number): number {
  if (t01 <= 0) return lut[0];
  if (t01 >= 1) return lut[LUT_BELL_N];
  const f = t01 * LUT_BELL_N;
  const i0 = f | 0;
  return lut[i0] + (lut[i0 + 1] - lut[i0]) * (f - i0);
}

export const MESH_BROW_COLS = 9;

export const MAX_CUSTOM_TEETH = 16;

// Temporal Predictive Buffer for High-Frequency Articulation Stabilization (zero per-frame alloc)
export const TEMPORAL_BUF_CAP = 6;

export const TEMPORAL_CHANNELS = 9;

export const _cheekSoftOut = {
  openness: 0,
  spread: 0,
  roundness: 0,
  cornerLift: 0,
  labioPress: 0,
  smileGate: 0,
};

/**
 * Zero-allocation monotone piecewise cubic Hermite (PCHIP) evaluation across N ordered lip contour anchors (up to 11 per lip / 20 total).
 * Used only when baking static rest-lip LUTs on geometry change (0ms overhead per frame).
 */
export function evalPchipN(pts: LocalPt[], uQuery: number): number {
  const n = pts.length;
  if (n === 0) return 0;
  if (n === 1) return pts[0].v;
  const uMin = pts[0].u;
  const uMax = pts[n - 1].u;
  const u = uQuery < uMin ? uMin : uQuery > uMax ? uMax : uQuery;

  let i = 0;
  while (i < n - 2 && u > pts[i + 1].u) {
    i++;
  }

  const pCurr = pts[i];
  const pNext = pts[i + 1];
  const h = pNext.u - pCurr.u;
  if (h <= 0.05) return pCurr.v;

  const dCurr = (pNext.v - pCurr.v) / h;
  let mStart = dCurr;
  if (i > 0) {
    const duPrev = pCurr.u - pts[i - 1].u;
    const dPrev = duPrev > 0.05 ? (pCurr.v - pts[i - 1].v) / duPrev : 0;
    mStart = dPrev * dCurr > 0 ? (2 * dPrev * dCurr) / (dPrev + dCurr) : 0;
  }

  let mEnd = dCurr;
  if (i + 2 < n) {
    const duNext = pts[i + 2].u - pNext.u;
    const dNext = duNext > 0.05 ? (pts[i + 2].v - pNext.v) / duNext : 0;
    mEnd = dCurr * dNext > 0 ? (2 * dCurr * dNext) / (dCurr + dNext) : 0;
  }

  const tRaw = (u - pCurr.u) / h;
  const t = tRaw < 0 ? 0 : tRaw > 1 ? 1 : tRaw;
  const t2 = t * t;
  const t3 = t2 * t;
  const h00 = 2 * t3 - 3 * t2 + 1;
  const h10 = t3 - 2 * t2 + t;
  const h01 = -2 * t3 + 3 * t2;
  const h11 = t3 - t2;

  return h00 * pCurr.v + h10 * h * mStart + h01 * pNext.v + h11 * h * mEnd;
}

/**
 * Zero-allocation monotone PCHIP evaluation on pre-allocated Float32Arrays (safe for 60fps per-viseme edge LUTs).
 */
export function evalPchipZeroAlloc(
  ptsU: Float32Array,
  ptsV: Float32Array,
  count: number,
  uQuery: number
): number {
  if (count <= 0) return 0;
  if (count === 1) return ptsV[0];
  const uMin = ptsU[0];
  const uMax = ptsU[count - 1];
  const u = uQuery < uMin ? uMin : uQuery > uMax ? uMax : uQuery;

  let i = 0;
  while (i < count - 2 && u > ptsU[i + 1]) {
    i++;
  }

  const h = ptsU[i + 1] - ptsU[i];
  if (h <= 1e-4) return ptsV[i];

  const vCurr = ptsV[i];
  const vNext = ptsV[i + 1];
  const dCurr = (vNext - vCurr) / h;

  let mStart = dCurr;
  if (i > 0) {
    const duPrev = ptsU[i] - ptsU[i - 1];
    const dPrev = duPrev > 1e-4 ? (vCurr - ptsV[i - 1]) / duPrev : 0;
    mStart = dPrev * dCurr > 0 ? (2 * dPrev * dCurr) / (dPrev + dCurr) : 0;
  }

  let mEnd = dCurr;
  if (i + 2 < count) {
    const duNext = ptsU[i + 2] - ptsU[i + 1];
    const dNext = duNext > 1e-4 ? (ptsV[i + 2] - vNext) / duNext : 0;
    mEnd = dCurr * dNext > 0 ? (2 * dCurr * dNext) / (dCurr + dNext) : 0;
  }

  const tRaw = (u - ptsU[i]) / h;
  const t = tRaw < 0 ? 0 : tRaw > 1 ? 1 : tRaw;
  const t2 = t * t;
  const t3 = t2 * t;
  return (
    (2 * t3 - 3 * t2 + 1) * vCurr +
    (t3 - 2 * t2 + t) * h * mStart +
    (-2 * t3 + 3 * t2) * vNext +
    (t3 - t2) * h * mEnd
  );
}

export const BROW_SEGMENTS = 28;

export function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / Math.max(0.0001, edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

export function toPx(pt: { x: number; y: number }, size: number) {
  return {
    x: (pt.x / 1000) * size,
    y: (pt.y / 1000) * size,
  };
}

/**
 * Zero-allocation bilinear sample into a 3-element scratch buffer.
 */
export function sampleBilinearInto(
  pixels: Uint8ClampedArray,
  w: number,
  h: number,
  x: number,
  y: number,
  outRgb: Float64Array
): void {
  const cx = Math.max(0, Math.min(w - 1.001, x));
  const cy = Math.max(0, Math.min(h - 1.001, y));
  const x0 = cx | 0;
  const y0 = cy | 0;
  const x1 = x0 + 1;
  const y1 = y0 + 1;
  const fx = cx - x0;
  const fy = cy - y0;
  const w00 = (1 - fx) * (1 - fy);
  const w10 = fx * (1 - fy);
  const w01 = (1 - fx) * fy;
  const w11 = fx * fy;

  const i00 = (y0 * w + x0) * 4;
  const i10 = (y0 * w + x1) * 4;
  const i01 = (y1 * w + x0) * 4;
  const i11 = (y1 * w + x1) * 4;

  outRgb[0] =
    pixels[i00] * w00 +
    pixels[i10] * w10 +
    pixels[i01] * w01 +
    pixels[i11] * w11;
  outRgb[1] =
    pixels[i00 + 1] * w00 +
    pixels[i10 + 1] * w10 +
    pixels[i01 + 1] * w01 +
    pixels[i11 + 1] * w11;
  outRgb[2] =
    pixels[i00 + 2] * w00 +
    pixels[i10 + 2] * w10 +
    pixels[i01 + 2] * w01 +
    pixels[i11 + 2] * w11;
}

export const NUM_NAT_SAMPLES = 48;

export function sortCtrlPointsByU(ptsU: Float32Array, ptsV: Float32Array, count: number): void {
  for (let i = 0; i < count - 1; i++) {
    for (let j = i + 1; j < count; j++) {
      if (ptsU[j] < ptsU[i]) {
        const tu = ptsU[i];
        ptsU[i] = ptsU[j];
        ptsU[j] = tu;
        const tv = ptsV[i];
        ptsV[i] = ptsV[j];
        ptsV[j] = tv;
      }
    }
  }
}

/**
 * Zero-allocation Catmull-Rom bicubic sample with local 2x2 anti-ringing clamp.
 * Preserves sharp lip contours, skin texture, and facial features during high-speed speech warps.
 */
export function sampleCrispBicubicInto(
  pixels: Uint8ClampedArray,
  w: number,
  h: number,
  x: number,
  y: number,
  outRgb: Float64Array,
  antiRingTol = 5
): void {
  if (x < 1 || y < 1 || x >= w - 2.001 || y >= h - 2.001) {
    sampleBilinearInto(pixels, w, h, x, y, outRgb);
    return;
  }

  const x1 = x | 0;
  const y1 = y | 0;
  const fx = x - x1;
  const fy = y - y1;
  const fx2 = fx * fx;
  const fx3 = fx2 * fx;
  const fy2 = fy * fy;
  const fy3 = fy2 * fy;

  const wx0 = -0.5 * fx + fx2 - 0.5 * fx3;
  const wx1 = 1 - 2.5 * fx2 + 1.5 * fx3;
  const wx2 = 0.5 * fx + 2 * fx2 - 1.5 * fx3;
  const wx3 = -0.5 * fx2 + 0.5 * fx3;

  const wy0 = -0.5 * fy + fy2 - 0.5 * fy3;
  const wy1 = 1 - 2.5 * fy2 + 1.5 * fy3;
  const wy2 = 0.5 * fy + 2 * fy2 - 1.5 * fy3;
  const wy3 = -0.5 * fy2 + 0.5 * fy3;

  const rowStride = w * 4;
  const baseX = (x1 - 1) * 4;
  const rOff0 = (y1 - 1) * rowStride + baseX;
  const rOff1 = rOff0 + rowStride;
  const rOff2 = rOff1 + rowStride;
  const rOff3 = rOff2 + rowStride;

  const accR =
    (pixels[rOff0] * wx0 + pixels[rOff0 + 4] * wx1 + pixels[rOff0 + 8] * wx2 + pixels[rOff0 + 12] * wx3) * wy0 +
    (pixels[rOff1] * wx0 + pixels[rOff1 + 4] * wx1 + pixels[rOff1 + 8] * wx2 + pixels[rOff1 + 12] * wx3) * wy1 +
    (pixels[rOff2] * wx0 + pixels[rOff2 + 4] * wx1 + pixels[rOff2 + 8] * wx2 + pixels[rOff2 + 12] * wx3) * wy2 +
    (pixels[rOff3] * wx0 + pixels[rOff3 + 4] * wx1 + pixels[rOff3 + 8] * wx2 + pixels[rOff3 + 12] * wx3) * wy3;
  const accG =
    (pixels[rOff0 + 1] * wx0 + pixels[rOff0 + 5] * wx1 + pixels[rOff0 + 9] * wx2 + pixels[rOff0 + 13] * wx3) * wy0 +
    (pixels[rOff1 + 1] * wx0 + pixels[rOff1 + 5] * wx1 + pixels[rOff1 + 9] * wx2 + pixels[rOff1 + 13] * wx3) * wy1 +
    (pixels[rOff2 + 1] * wx0 + pixels[rOff2 + 5] * wx1 + pixels[rOff2 + 9] * wx2 + pixels[rOff2 + 13] * wx3) * wy2 +
    (pixels[rOff3 + 1] * wx0 + pixels[rOff3 + 5] * wx1 + pixels[rOff3 + 9] * wx2 + pixels[rOff3 + 13] * wx3) * wy3;
  const accB =
    (pixels[rOff0 + 2] * wx0 + pixels[rOff0 + 6] * wx1 + pixels[rOff0 + 10] * wx2 + pixels[rOff0 + 14] * wx3) * wy0 +
    (pixels[rOff1 + 2] * wx0 + pixels[rOff1 + 6] * wx1 + pixels[rOff1 + 10] * wx2 + pixels[rOff1 + 14] * wx3) * wy1 +
    (pixels[rOff2 + 2] * wx0 + pixels[rOff2 + 6] * wx1 + pixels[rOff2 + 10] * wx2 + pixels[rOff2 + 14] * wx3) * wy2 +
    (pixels[rOff3 + 2] * wx0 + pixels[rOff3 + 6] * wx1 + pixels[rOff3 + 10] * wx2 + pixels[rOff3 + 14] * wx3) * wy3;

  // Clamp subtle cubic overshoot to local 2x2 neighborhood bounds (+5 tolerance) to eliminate halos
  const i00 = y1 * rowStride + x1 * 4;
  const i10 = i00 + 4;
  const i01 = i00 + rowStride;
  const i11 = i01 + 4;

  const r00 = pixels[i00], r10 = pixels[i10], r01 = pixels[i01], r11 = pixels[i11];
  const rMin = Math.max(0, Math.min(r00, r10, r01, r11) - antiRingTol);
  const rMax = Math.min(255, Math.max(r00, r10, r01, r11) + antiRingTol);

  const g00 = pixels[i00 + 1], g10 = pixels[i10 + 1], g01 = pixels[i01 + 1], g11 = pixels[i11 + 1];
  const gMin = Math.max(0, Math.min(g00, g10, g01, g11) - antiRingTol);
  const gMax = Math.min(255, Math.max(g00, g10, g01, g11) + antiRingTol);

  const b00 = pixels[i00 + 2], b10 = pixels[i10 + 2], b01 = pixels[i01 + 2], b11 = pixels[i11 + 2];
  const bMin = Math.max(0, Math.min(b00, b10, b01, b11) - antiRingTol);
  const bMax = Math.min(255, Math.max(b00, b10, b01, b11) + antiRingTol);

  outRgb[0] = accR < rMin ? rMin : accR > rMax ? rMax : accR;
  outRgb[1] = accG < gMin ? gMin : accG > gMax ? gMax : accG;
  outRgb[2] = accB < bMin ? bMin : accB > bMax ? bMax : accB;
}
