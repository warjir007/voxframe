// Natural-curve scratch buffers and resampling.
// Split verbatim from mouth.ts (behaviour-preserving modularization).
import { NUM_NAT_SAMPLES } from './math';

export const _rgbScratch = new Float64Array(3);

export const _natCtrlX = new Float32Array(32);

export const _natCtrlY = new Float32Array(32);

export const _natUpChordU = new Float32Array(NUM_NAT_SAMPLES);

export const _natUpV = new Float32Array(NUM_NAT_SAMPLES);

export const _natLoChordU = new Float32Array(NUM_NAT_SAMPLES);

export const _natLoV = new Float32Array(NUM_NAT_SAMPLES);

export const _natHidChordU = new Float32Array(NUM_NAT_SAMPLES);

export const _natHidV = new Float32Array(NUM_NAT_SAMPLES);

export const _natCurUpV = new Float32Array(NUM_NAT_SAMPLES);

export const _natCurLoV = new Float32Array(NUM_NAT_SAMPLES);

export const _natCurHidV = new Float32Array(NUM_NAT_SAMPLES);

export const _natChordX = new Float32Array(NUM_NAT_SAMPLES);

export const _natChordY = new Float32Array(NUM_NAT_SAMPLES);

export const _natTmpV = new Float32Array(NUM_NAT_SAMPLES);

export const _natRgbScratch = new Float64Array(3);

export const _natRgbScratch2 = new Float64Array(3);

export function resampleNatCurveByU(
  srcU: Float32Array,
  srcV: Float32Array,
  nSamples: number,
  chordLen: number,
  outV: Float32Array,
  taperEndsToZero: boolean
): void {
  if (nSamples <= 0 || chordLen <= 0.001) return;
  const uFirst = srcU[0];
  const uLast = srcU[nSamples - 1];
  let k = 0;
  for (let s = 0; s < nSamples; s++) {
    const u = (s / (nSamples - 1)) * chordLen;
    if (u <= uFirst) {
      if (taperEndsToZero && uFirst > 0.5) {
        const t = Math.max(0, Math.min(1, u / uFirst));
        outV[s] = srcV[0] * (t * t * (3 - 2 * t));
      } else {
        outV[s] = srcV[0];
      }
      continue;
    }
    if (u >= uLast) {
      if (taperEndsToZero && chordLen - uLast > 0.5) {
        const t = Math.max(0, Math.min(1, (chordLen - u) / (chordLen - uLast)));
        outV[s] = srcV[nSamples - 1] * (t * t * (3 - 2 * t));
      } else {
        outV[s] = srcV[nSamples - 1];
      }
      continue;
    }
    while (k < nSamples - 2 && srcU[k + 1] < u) {
      k++;
    }
    const ua = srcU[k];
    const ub = srcU[k + 1];
    const span = ub - ua;
    const frac = span > 1e-4 ? Math.max(0, Math.min(1, (u - ua) / span)) : 0;
    outV[s] = srcV[k] + (srcV[k + 1] - srcV[k]) * frac;
  }
}
