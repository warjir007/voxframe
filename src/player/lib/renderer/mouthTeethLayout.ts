// Teeth sprites, gum scratch buffers and precomputed tooth layouts.
// Split verbatim from mouth.ts (behaviour-preserving modularization).
import { MouthStyle, ToothSpec } from '../../../core/types';
import { getBaseToothWeights } from '../../../core/dentalConfig';
import { MAX_CUSTOM_TEETH } from './math';

// Offscreen sprite caches for dental arches & whole oral cavity pixel data
export const upperTeethSprite = {
  canvas: null as HTMLCanvasElement | null,
  ctx: null as CanvasRenderingContext2D | null,
  w: 0,
  h: 0,
  originX: 0,
  originY: 0,
  valid: false,
  qMouthW: -1,
  qOpen: -1,
  style: '' as string,
  qLum: -1,
  qBal: -1,
  qGap: -1,
  qDentalHash: 0,
  qSpread: -1,
  qPuckerHide: -1,
  qYaw: 0,
  qPitch: 0,
};

export const lowerTeethSprite = {
  canvas: null as HTMLCanvasElement | null,
  ctx: null as CanvasRenderingContext2D | null,
  w: 0,
  h: 0,
  originX: 0,
  originY: 0,
  valid: false,
  qMouthW: -1,
  qOpen: -1,
  qRound: -1,
  style: '' as string,
  qLum: -1,
  qBal: -1,
  qGap: -1,
  qDentalHash: 0,
  qSpread: -1,
  qPuckerHide: -1,
  qYaw: 0,
  qPitch: 0,
  qBite: -999,
  qExpose: -1,
};

export const _perspToothOrder = new Uint8Array(24);

export const _perspToothZ = new Float32Array(24);

export const _gumLeftX = new Float32Array(24);

export const _gumLeftY = new Float32Array(24);

export const _gumMidX = new Float32Array(24);

export const _gumMidY = new Float32Array(24);

export const _gumRightX = new Float32Array(24);

export const _gumRightY = new Float32Array(24);

export const _gumPapApexY = new Float32Array(24);

export const _gumEnabled = new Uint8Array(24);


// Precomputed tooth layout tables (zero per-frame allocations in drawUpperTeethLocal / drawLowerTeethLocal)
export function buildTeethLayout(weights: readonly number[]) {
  const count = weights.length;
  const weightSum = weights.reduce((a, b) => a + b, 0);
  const order: number[] = [];
  for (let i = 0; i < count; i++) order.push(i);
  order.sort((a, b) => Math.abs(b + 0.5 - count / 2) - Math.abs(a + 0.5 - count / 2));
  const cumS = new Float64Array(count + 1);
  let accW = 0;
  for (let i = 0; i < count; i++) {
    accW += weights[i] / weightSum;
    cumS[i + 1] = accW;
  }
  return { weights, count, order, cumS };
}

export const UPPER_LIPS_TEETH = buildTeethLayout([0.76, 0.84, 0.94, 0.84, 1.08, 1.08, 0.84, 0.94, 0.84, 0.76]);

export const LOWER_LIPS_TEETH = buildTeethLayout([0.78, 0.86, 0.9, 0.78, 0.7, 0.7, 0.78, 0.9, 0.86, 0.78]);

export const UPPER_MUZZLE_TEETH = buildTeethLayout([0.82, 0.98, 1.1, 1.1, 0.98, 0.82]);

export const _customToothWeights = new Float64Array(MAX_CUSTOM_TEETH);

export const _customToothCumS = new Float64Array(MAX_CUSTOM_TEETH + 1);

export const _customToothOrder = new Int32Array(MAX_CUSTOM_TEETH);

export function populateCustomToothLayout(
  specs: readonly ToothSpec[],
  arch: 'upper' | 'lower',
  mouthStyle: MouthStyle
): number {
  const count = Math.min(MAX_CUSTOM_TEETH, specs.length);
  const baseW = getBaseToothWeights(arch, mouthStyle);
  let sum = 0;
  for (let i = 0; i < count; i++) {
    const baseIdx = Math.min(baseW.length - 1, Math.round((i / Math.max(1, count - 1)) * (baseW.length - 1)));
    const w = Math.max(0.25, (baseW[baseIdx] ?? 0.88) * specs[i].widthScale);
    _customToothWeights[i] = w;
    sum += w;
    _customToothOrder[i] = i;
  }
  const invSum = sum > 0 ? 1 / sum : 1;
  _customToothCumS[0] = 0;
  let acc = 0;
  for (let i = 0; i < count; i++) {
    acc += _customToothWeights[i] * invSum;
    _customToothCumS[i + 1] = acc;
  }
  // Insertion sort back-to-front (outer molars first, central incisors + protruding fangs last)
  const halfC = count * 0.5;
  for (let i = 1; i < count; i++) {
    const key = _customToothOrder[i];
    const keySpec = specs[key];
    const keyScore = Math.abs(key + 0.5 - halfC) - (keySpec.type === 'fang' || keySpec.type === 'snaggle' ? 1.5 : 0);
    let j = i - 1;
    while (j >= 0) {
      const cmp = _customToothOrder[j];
      const cmpSpec = specs[cmp];
      const cmpScore = Math.abs(cmp + 0.5 - halfC) - (cmpSpec.type === 'fang' || cmpSpec.type === 'snaggle' ? 1.5 : 0);
      if (cmpScore >= keyScore) break;
      _customToothOrder[j + 1] = cmp;
      j--;
    }
    _customToothOrder[j + 1] = key;
  }
  return count;
}
