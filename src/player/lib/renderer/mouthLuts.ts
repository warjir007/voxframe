// Lip/cheek lookup tables, shared scratch state and lip-point sampling.
// Split verbatim from mouth.ts (behaviour-preserving modularization).
import { LUT_BELL_N } from './math';
import { drawLowerTeethLocal } from './mouthLowerTeeth';
import { drawUpperTeethLocal } from './mouthUpperTeeth';
import { LocalPt } from './types';

export const BROW_LUT_SEGMENTS = 64;

// Pre-allocated 1D lip contour LUTs (257 samples across [-halfW, +halfW])
export const LIP_LUT_N = 256;

export const lutRestTop = new Float32Array(LIP_LUT_N + 1);

export const lutRestBot = new Float32Array(LIP_LUT_N + 1);

export const lutRestInnerTop = new Float32Array(LIP_LUT_N + 1);

export const lutRestInnerBot = new Float32Array(LIP_LUT_N + 1);

export const lutRestThickTop = new Float32Array(LIP_LUT_N + 1);

export const lutRestThickBot = new Float32Array(LIP_LUT_N + 1);

export const lutUpperArch = new Float32Array(LIP_LUT_N + 1);

export const lutLowerArch = new Float32Array(LIP_LUT_N + 1);

export const lutRestChinV = new Float32Array(LIP_LUT_N + 1);

export const lutChinDropW = new Float32Array(LIP_LUT_N + 1);

export const LUT_JAW_ARCH = (() => {
  const lut = new Float32Array(LIP_LUT_N + 1);
  for (let i = 0; i <= LIP_LUT_N; i++) {
    lut[i] = Math.pow(0.5 * (1 + Math.cos(Math.PI * (i / LIP_LUT_N))), 0.85);
  }
  return lut;
})();



export const LUT_COS_BELL = (() => {
  const lut = new Float32Array(LUT_BELL_N + 1);
  for (let i = 0; i <= LUT_BELL_N; i++) {
    lut[i] = 0.5 * (1 + Math.cos((Math.PI * i) / LUT_BELL_N));
  }
  return lut;
})();

export const LUT_SIN_BELL = (() => {
  const lut = new Float32Array(LUT_BELL_N + 1);
  for (let i = 0; i <= LUT_BELL_N; i++) {
    lut[i] = Math.sin((Math.PI * i) / LUT_BELL_N);
  }
  return lut;
})();


// Pre-allocated 2D Cheek Vertex Deformation Lattice (25 x 21 = 525 vertices)
export const CHEEK_GRID_NX = 24;

export const CHEEK_GRID_NY = 20;

export const CHEEK_GRID_STRIDE = CHEEK_GRID_NX + 1;

export const CHEEK_VERTS = CHEEK_GRID_STRIDE * (CHEEK_GRID_NY + 1);

export const cheekVertDispU = new Float32Array(CHEEK_VERTS);

export const cheekVertDispV = new Float32Array(CHEEK_VERTS);

export const cheekVertShade = new Float32Array(CHEEK_VERTS);

// Pre-allocated zero-GC scratch buffers & state for optional real-time Mesh Deformation Overlay
export const MESH_LIP_COLS = 17;

export const MESH_LIP_ROWS = 7;

export const _meshLipX = new Float32Array(MESH_LIP_COLS * MESH_LIP_ROWS);

export const _meshLipY = new Float32Array(MESH_LIP_COLS * MESH_LIP_ROWS);

export const _meshMouthLive = {
  active: false,
  hasCheekActive: false,
  upLiftCenter: 0,
  jawDropCenter: 0,
  restRimBlend: 1,
  effectiveHalfW: 20,
  perspPivotU: 0,
  piv01: 0.5,
  omPiv01: 0.5,
  invEffSpanL: 0.05,
  invEffSpanR: 0.05,
  widthModL: 1,
  widthModR: 1,
  jawHalfW: 30,
  invJawHalfW: 0.03,
  cornerLiftL: 0,
  cornerLiftR: 0,
  thickScaleTop: 1,
  thickScaleBot: 1,
  labioTuck: 0,
  pressOffset: 0,
  sideProfileMix: 0,
  farSideSign: 0,
  frontSilhouetteU: 0,
  invFrontAirFadeSpan: 0.1,
  jawApertureShearU: 0,
  sideOPoutPx: 0,
  sideISpreadRetractPx: 0,
  mouthWidth: 40,
};


export function dedupeSortedLipPts(sorted: LocalPt[]): LocalPt[] {
  const n = sorted.length;
  if (n <= 2) return sorted;
  const out: LocalPt[] = [sorted[0]];
  const uLast = sorted[n - 1].u;
  for (let i = 1; i < n - 1; i++) {
    const pt = sorted[i];
    if (pt.u - out[out.length - 1].u >= 0.08 && uLast - pt.u >= 0.08) {
      out.push(pt);
    }
  }
  out.push(sorted[n - 1]);
  return out;
}

export function sampleLipLut(lut: Float32Array, uNorm01: number): number {
  const f = Math.max(0, Math.min(LIP_LUT_N, uNorm01 * LIP_LUT_N));
  const i0 = f | 0;
  const i1 = i0 < LIP_LUT_N ? i0 + 1 : LIP_LUT_N;
  const frac = f - i0;
  return lut[i0] * (1 - frac) + lut[i1] * frac;
}
