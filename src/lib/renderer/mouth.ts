// Mouth geometry, teeth, tongue, cheek soft-tissue and temporal predictor.
// Split from lipSyncRenderer.ts (behaviour-preserving modularization).
import { AnatomicalToothRole, LocalPt, MouthTemporalBuffer } from './types';
import { LUT_BELL_N, MAX_CUSTOM_TEETH, NUM_NAT_SAMPLES, TEMPORAL_BUF_CAP, TEMPORAL_CHANNELS, _cheekSoftOut, smoothstep } from './math';
import { DentalArchConfig, MouthStyle, ToothSpec } from '../../types';
import { getBaseToothWeights, getTongueShapeConfigFast, resolveOralPaletteFast } from '../dentalConfig';

export const cachedCssRgbMap = new Map<string, [number, number, number]>();

export function parseCachedCssRgb(color: string): [number, number, number] {
  const hit = cachedCssRgbMap.get(color);
  if (hit) return hit;
  let rgb: [number, number, number] = [228, 186, 166];
  const m = color.match(/(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/);
  if (m) {
    rgb = [Number(m[1]), Number(m[2]), Number(m[3])];
  } else if (color.startsWith('#') && (color.length === 7 || color.length === 4)) {
    if (color.length === 7) {
      const r = parseInt(color.slice(1, 3), 16);
      const g = parseInt(color.slice(3, 5), 16);
      const b = parseInt(color.slice(5, 7), 16);
      rgb = [
        Number.isNaN(r) ? 228 : r,
        Number.isNaN(g) ? 186 : g,
        Number.isNaN(b) ? 166 : b,
      ];
    } else {
      const r = parseInt(color[1] + color[1], 16);
      const g = parseInt(color[2] + color[2], 16);
      const b = parseInt(color[3] + color[3], 16);
      rgb = [
        Number.isNaN(r) ? 228 : r,
        Number.isNaN(g) ? 186 : g,
        Number.isNaN(b) ? 166 : b,
      ];
    }
  }
  cachedCssRgbMap.set(color, rgb);
  return rgb;
}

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

export const mouthTemporalBuffers = new WeakMap<CanvasRenderingContext2D, MouthTemporalBuffer>();

export const _temporalWeights = [1.0, 1.5, 2.2, 3.0];

export const _temporalOut = {
  openness: 0,
  spread: 0,
  roundness: 0,
  lipPress: 0,
  labiodental: 0,
  tongueLift: 0.15,
  tongueCurl: 0,
  tongueBlade: 0,
  tongueProtrusion: 0,
  hfCrispness: 0,
};

export function getOrCreateTemporalBuffer(ctx: CanvasRenderingContext2D): MouthTemporalBuffer {
  let buf = mouthTemporalBuffers.get(ctx);
  if (!buf) {
    buf = {
      head: 0,
      count: 0,
      lastTimeSec: -1,
      hfEnergy: 0,
      times: new Float64Array(TEMPORAL_BUF_CAP),
      samples: new Float64Array(TEMPORAL_BUF_CAP * TEMPORAL_CHANNELS),
      filtered: new Float64Array(TEMPORAL_CHANNELS),
      velocities: new Float64Array(TEMPORAL_CHANNELS),
      lastCheekTimeSec: -1,
      cheekOpen: 0,
      cheekSpread: 0,
      cheekRound: 0,
      cheekCornerLift: 0,
      cheekLabioPress: 0,
      cheekSmileGate: 0,
    };
    mouthTemporalBuffers.set(ctx, buf);
  }
  return buf;
}

export function stepCheekSoftTissueInto(
  ctx: CanvasRenderingContext2D,
  timeSec: number,
  isLive: boolean,
  editingAnchors: boolean,
  rawOpenness: number,
  rawSpread: number,
  rawRoundness: number,
  rawCornerLift: number,
  rawLabioPress: number,
  rawSmileGate: number
): typeof _cheekSoftOut {
  const buf = getOrCreateTemporalBuffer(ctx);
  const dt = timeSec - buf.lastCheekTimeSec;
  if (!isLive || editingAnchors || buf.lastCheekTimeSec < 0 || dt < 0 || dt > 0.18) {
    buf.lastCheekTimeSec = timeSec;
    buf.cheekOpen = rawOpenness;
    buf.cheekSpread = rawSpread;
    buf.cheekRound = rawRoundness;
    buf.cheekCornerLift = rawCornerLift;
    buf.cheekLabioPress = rawLabioPress;
    buf.cheekSmileGate = rawSmileGate;
  } else if (dt >= 0.0005) {
    buf.lastCheekTimeSec = timeSec;
    const dampAsym = (cur: number, tgt: number, kAttack: number, kRelease: number): number => {
      const k = Math.abs(tgt) >= Math.abs(cur) ? kAttack : kRelease;
      return cur + (tgt - cur) * (1 - Math.exp(-k * dt));
    };
    // Viscoelastic soft-tissue inertia (~85-165ms) prevents cheek vibration while keeping cheeks & lateral jaw coupled to mandible motion
    buf.cheekOpen = dampAsym(buf.cheekOpen, rawOpenness, 13.5, 7.8);
    buf.cheekSpread = dampAsym(buf.cheekSpread, rawSpread, 7.4, 5.4);
    buf.cheekRound = dampAsym(buf.cheekRound, rawRoundness, 8.8, 6.0);
    buf.cheekCornerLift = dampAsym(buf.cheekCornerLift, rawCornerLift, 7.4, 5.2);
    buf.cheekLabioPress = dampAsym(buf.cheekLabioPress, rawLabioPress, 11.2, 7.0);
    buf.cheekSmileGate = dampAsym(buf.cheekSmileGate, rawSmileGate, 6.8, 4.8);
  }
  _cheekSoftOut.openness = buf.cheekOpen;
  _cheekSoftOut.spread = buf.cheekSpread;
  _cheekSoftOut.roundness = buf.cheekRound;
  _cheekSoftOut.cornerLift = buf.cheekCornerLift;
  _cheekSoftOut.labioPress = buf.cheekLabioPress;
  _cheekSoftOut.smileGate = buf.cheekSmileGate;
  return _cheekSoftOut;
}

export function stepMouthTemporalPredictor(
  ctx: CanvasRenderingContext2D,
  timeSec: number,
  isLive: boolean,
  speechRate: number,
  rawOpenness: number,
  rawSpread: number,
  rawRoundness: number,
  rawLipPress: number,
  rawLabiodental: number,
  rawTongueLift: number,
  rawTongueCurl: number,
  rawTongueBlade: number,
  rawTongueProtrusion: number,
  isPrecomputedTimeline = false,
  temporalFilterApplied = false,
  mouthResponse = 1.0,
  mouthDamping = 0.35,
  tongueMotionSmoothness = 0.35
): typeof _temporalOut {
  const buf = getOrCreateTemporalBuffer(ctx);
  const dt = timeSec - buf.lastTimeSec;
  const safeResp = Math.max(0.5, Math.min(2.5, mouthResponse));
  const safeDamp = Math.max(0, Math.min(1, mouthDamping));
  const safeTongueSmooth = Math.max(0, Math.min(1, tongueMotionSmoothness));

  const isResting =
    rawOpenness <= 0.008 &&
    Math.abs(rawSpread) <= 0.015 &&
    rawRoundness <= 0.015 &&
    rawLipPress <= 0.03 &&
    rawLabiodental <= 0.03;

  // Precomputed zero-phase timelines, upstream-filtered callers (App.tsx One-Euro), standby, seek/wrap,
  // ultra-responsive direct mode, or first frame: pass lip/jaw keyframes directly without causal phase lag,
  // while optionally applying independent smoothing inertia ONLY to tongue channels (5..8) when speaking live.
  if (
    isPrecomputedTimeline ||
    temporalFilterApplied ||
    !isLive ||
    buf.count === 0 ||
    dt < 0 ||
    dt > 0.25 ||
    (safeDamp <= 0.02 && safeResp >= 2.3)
  ) {
    const canSmoothTongue =
      isLive && buf.count > 0 && dt > 0.0005 && dt <= 0.25 && safeTongueSmooth > 0.03;
    const prevT5 = buf.filtered[5];
    const prevT6 = buf.filtered[6];
    const prevT7 = buf.filtered[7];
    const prevT8 = buf.filtered[8];
    buf.head = 1;
    buf.count = 1;
    buf.lastTimeSec = timeSec;
    buf.hfEnergy =
      isPrecomputedTimeline || temporalFilterApplied
        ? Math.max(0, Math.min(1, (speechRate - 0.92) / 0.7))
        : 0;
    buf.times[0] = timeSec;
    buf.samples[0] = rawOpenness;
    buf.samples[1] = rawSpread;
    buf.samples[2] = rawRoundness;
    buf.samples[3] = rawLipPress;
    buf.samples[4] = rawLabiodental;
    buf.samples[5] = rawTongueLift;
    buf.samples[6] = rawTongueCurl;
    buf.samples[7] = rawTongueBlade;
    buf.samples[8] = rawTongueProtrusion;
    for (let c = 0; c < TEMPORAL_CHANNELS; c++) {
      buf.filtered[c] = buf.samples[c];
      buf.velocities[c] = 0;
    }
    if (canSmoothTongue) {
      const tAlpha = 1 - Math.exp(-dt * (36 - 24 * safeTongueSmooth));
      buf.filtered[5] = prevT5 + (rawTongueLift - prevT5) * tAlpha;
      buf.filtered[6] = prevT6 + (rawTongueCurl - prevT6) * tAlpha;
      buf.filtered[7] = prevT7 + (rawTongueBlade - prevT7) * tAlpha;
      buf.filtered[8] = prevT8 + (rawTongueProtrusion - prevT8) * tAlpha;
    }
    _temporalOut.openness = buf.filtered[0];
    _temporalOut.spread = buf.filtered[1];
    _temporalOut.roundness = buf.filtered[2];
    _temporalOut.lipPress = buf.filtered[3];
    _temporalOut.labiodental = buf.filtered[4];
    _temporalOut.tongueLift = buf.filtered[5];
    _temporalOut.tongueCurl = buf.filtered[6];
    _temporalOut.tongueBlade = buf.filtered[7];
    _temporalOut.tongueProtrusion = buf.filtered[8];
    _temporalOut.hfCrispness = buf.hfEnergy;
    return _temporalOut;
  }

  // Same-timestamp redraw: return current stabilized state without corrupting derivatives
  if (dt < 0.0005) {
    _temporalOut.openness = buf.filtered[0];
    _temporalOut.spread = buf.filtered[1];
    _temporalOut.roundness = buf.filtered[2];
    _temporalOut.lipPress = buf.filtered[3];
    _temporalOut.labiodental = buf.filtered[4];
    _temporalOut.tongueLift = buf.filtered[5];
    _temporalOut.tongueCurl = buf.filtered[6];
    _temporalOut.tongueBlade = buf.filtered[7];
    _temporalOut.tongueProtrusion = buf.filtered[8];
    _temporalOut.hfCrispness = buf.hfEnergy;
    return _temporalOut;
  }

  // Push new frame sample into the circular predictive buffer
  const wIdx = buf.head;
  const base = wIdx * TEMPORAL_CHANNELS;
  buf.times[wIdx] = timeSec;
  buf.samples[base] = rawOpenness;
  buf.samples[base + 1] = rawSpread;
  buf.samples[base + 2] = rawRoundness;
  buf.samples[base + 3] = rawLipPress;
  buf.samples[base + 4] = rawLabiodental;
  buf.samples[base + 5] = rawTongueLift;
  buf.samples[base + 6] = rawTongueCurl;
  buf.samples[base + 7] = rawTongueBlade;
  buf.samples[base + 8] = rawTongueProtrusion;
  buf.head = (wIdx + 1) % TEMPORAL_BUF_CAP;
  if (buf.count < TEMPORAL_BUF_CAP) buf.count++;
  buf.lastTimeSec = timeSec;

  if (isResting) {
    buf.hfEnergy *= 0.72;
    const restDecay = Math.pow(0.55, Math.min(3, dt * 60));
    if (buf.filtered[0] > 0.025) {
      buf.filtered[0] = buf.filtered[0] * restDecay + rawOpenness * (1 - restDecay);
    } else {
      buf.filtered[0] = rawOpenness;
    }
    for (let c = 1; c < TEMPORAL_CHANNELS; c++) {
      buf.filtered[c] += (buf.samples[base + c] - buf.filtered[c]) * 0.58;
      buf.velocities[c] *= 0.4;
    }
    buf.velocities[0] *= 0.4;
    _temporalOut.openness = buf.filtered[0];
    _temporalOut.spread = buf.filtered[1];
    _temporalOut.roundness = buf.filtered[2];
    _temporalOut.lipPress = buf.filtered[3];
    _temporalOut.labiodental = buf.filtered[4];
    _temporalOut.tongueLift = buf.filtered[5];
    _temporalOut.tongueCurl = buf.filtered[6];
    _temporalOut.tongueBlade = buf.filtered[7];
    _temporalOut.tongueProtrusion = buf.filtered[8];
    _temporalOut.hfCrispness = buf.hfEnergy;
    return _temporalOut;
  }

  // Analyze recent window coherence (path travel vs net displacement) & high-frequency cadence
  const m = Math.min(buf.count, 4);
  const oldestSlot = (buf.head - m + TEMPORAL_BUF_CAP) % TEMPORAL_BUF_CAP;
  const newestSlot = wIdx;
  const winDur = Math.max(0.012, buf.times[newestSlot] - buf.times[oldestSlot]);

  let pathLen = 0;
  let flips = 0;
  let prevDeltaOpen = 0;
  let prevDeltaSpread = 0;
  for (let k = 1; k < m; k++) {
    const sPrev = ((buf.head - m + k - 1 + TEMPORAL_BUF_CAP) % TEMPORAL_BUF_CAP) * TEMPORAL_CHANNELS;
    const sCur = ((buf.head - m + k + TEMPORAL_BUF_CAP) % TEMPORAL_BUF_CAP) * TEMPORAL_CHANNELS;
    const dO = buf.samples[sCur] - buf.samples[sPrev];
    const dS = buf.samples[sCur + 1] - buf.samples[sPrev + 1];
    const dR = buf.samples[sCur + 2] - buf.samples[sPrev + 2];
    pathLen += Math.abs(dO) + 0.85 * Math.abs(dS) + 0.85 * Math.abs(dR);
    if (k > 1) {
      if (dO * prevDeltaOpen < -0.0012) flips++;
      if (dS * prevDeltaSpread < -0.001) flips++;
    }
    prevDeltaOpen = dO;
    prevDeltaSpread = dS;
  }

  const oldOff = oldestSlot * TEMPORAL_CHANNELS;
  const newOff = newestSlot * TEMPORAL_CHANNELS;
  const netDisp =
    Math.abs(buf.samples[newOff] - buf.samples[oldOff]) +
    0.85 * Math.abs(buf.samples[newOff + 1] - buf.samples[oldOff + 1]) +
    0.85 * Math.abs(buf.samples[newOff + 2] - buf.samples[oldOff + 2]);
  const coherence = pathLen > 0.008 ? Math.min(1, netDisp / pathLen) : 1;
  const instCadence = pathLen / winDur;

  const rateDrive = Math.max(0, Math.min(1, (speechRate - 1.02) / 0.72));
  const cadenceDrive = Math.max(0, Math.min(1, (instCadence - 1.25) / 3.6));
  const rawHf = Math.min(1, Math.max(rateDrive, cadenceDrive * 0.92));
  buf.hfEnergy += (rawHf - buf.hfEnergy) * (rawHf > buf.hfEnergy ? 0.38 : 0.14);
  const hfCrispness = buf.hfEnergy;

  const prevSampleSlot = ((wIdx - 1 + TEMPORAL_BUF_CAP) % TEMPORAL_BUF_CAP) * TEMPORAL_CHANNELS;
  const vAlpha = 1 - Math.exp(-dt * 28);
  const cohLeadGate = smoothstep(0.42, 0.92, coherence);

  for (let c = 0; c < TEMPORAL_CHANNELS; c++) {
    // 1) Weighted linear regression slope across last m buffered frames
    let wSum = 0;
    let tMean = 0;
    let xMean = 0;
    const wOffset = 4 - m;
    for (let k = 0; k < m; k++) {
      const slot = (buf.head - m + k + TEMPORAL_BUF_CAP) % TEMPORAL_BUF_CAP;
      const w = _temporalWeights[wOffset + k];
      wSum += w;
      tMean += w * buf.times[slot];
      xMean += w * buf.samples[slot * TEMPORAL_CHANNELS + c];
    }
    tMean /= wSum;
    xMean /= wSum;

    let num = 0;
    let den = 0;
    for (let k = 0; k < m; k++) {
      const slot = (buf.head - m + k + TEMPORAL_BUF_CAP) % TEMPORAL_BUF_CAP;
      const w = _temporalWeights[wOffset + k];
      const dtK = buf.times[slot] - tMean;
      const dxK = buf.samples[slot * TEMPORAL_CHANNELS + c] - xMean;
      num += w * dtK * dxK;
      den += w * dtK * dtK;
    }

    const rawVel = den > 1e-6 ? Math.max(-12, Math.min(12, num / den)) : 0;
    buf.velocities[c] += (rawVel - buf.velocities[c]) * vAlpha;

    const rawVal = buf.samples[newOff + c];
    const prevRawVal = buf.samples[prevSampleSlot + c];
    const instStep = rawVal - prevRawVal;

    // 2) Smooth zero-overshoot predictive lead (only when coherent & non-oscillatory)
    const cutMult = safeResp / (0.62 + 0.78 * safeDamp);
    let leadOffset = 0;
    if (hfCrispness > 0.12 && flips === 0 && coherence >= 0.8 && instStep * buf.velocities[c] > 0) {
      const stepTaper = Math.min(1, Math.abs(instStep) / 0.022);
      const peakTaper = c === 0 ? Math.max(0, 1 - Math.max(0, rawVal - 0.58) / 0.35) : 1;
      const leadSec = Math.min(
        0.016,
        dt * (0.14 + 0.2 * hfCrispness) * cohLeadGate * stepTaper * peakTaper * (0.7 + 0.45 * safeResp) * (1 - 0.5 * safeDamp)
      );
      const maxLead = (c === 0 ? 0.022 : c <= 2 ? 0.026 : 0.032) * (0.7 + 0.35 * safeResp);
      leadOffset = Math.max(-maxLead, Math.min(maxLead, buf.velocities[c] * leadSec));
    }
    const predTarget = rawVal + leadOffset;

    // 3) Coherence-adaptive temporal stabilization & chatter slew clamp
    const isShapeChannel = c === 1 || c === 2 || c >= 5;
    const tongueCutScale = c >= 5 ? 1 - safeTongueSmooth * 0.56 : 1;
    const baseCutoff =
      (isShapeChannel
        ? 18 + 26 * coherence + (1 - hfCrispness) * 8
        : 24 + 30 * coherence + (1 - hfCrispness) * 10) *
      cutMult *
      tongueCutScale;
    let alpha = 1 - Math.exp(-dt * baseCutoff);
    // Preserve crisp bilabial M/B/P closure & labiodental F/V tuck with smooth progressive alpha ramp
    const rawLipPress = buf.samples[newOff + 3];
    if ((c === 3 || c === 4) && rawVal > buf.filtered[c]) {
      const targetGain = smoothstep(0.18, 0.52, rawVal);
      alpha = Math.max(alpha, 0.84 * targetGain);
    } else if (c === 0 && rawLipPress > 0.36 && rawVal < buf.filtered[0]) {
      const sealGain = smoothstep(0.36, 0.72, rawLipPress);
      alpha = Math.max(alpha, 0.80 * sealGain);
    }

    let delta = (predTarget - buf.filtered[c]) * alpha;
    if (c === 0) {
      const maxOpenRatePerSec =
        (flips > 0 || coherence < 0.72 ? 18 + 8 * coherence : 34) * cutMult;
      const maxOpenStep = maxOpenRatePerSec * dt;
      if (Math.abs(delta) > maxOpenStep) {
        delta = Math.sign(delta) * maxOpenStep;
      }
    } else if (hfCrispness > 0.24 && flips > 0 && coherence < 0.65) {
      const maxRatePerSec = (12 + 8 * coherence) * cutMult;
      const maxStep = maxRatePerSec * dt;
      if (Math.abs(delta) > maxStep) {
        delta = Math.sign(delta) * maxStep;
      }
    }

    let nextVal = buf.filtered[c] + delta;
    if (c === 1) {
      nextVal = Math.max(-1.0, Math.min(1.0, nextVal));
    } else {
      nextVal = Math.max(0, Math.min(1, nextVal));
    }
    buf.filtered[c] = nextVal;
  }

  _temporalOut.openness = buf.filtered[0];
  _temporalOut.spread = buf.filtered[1];
  _temporalOut.roundness = buf.filtered[2];
  _temporalOut.lipPress = buf.filtered[3];
  _temporalOut.labiodental = buf.filtered[4];
  _temporalOut.tongueLift = buf.filtered[5];
  _temporalOut.tongueCurl = buf.filtered[6];
  _temporalOut.tongueBlade = buf.filtered[7];
  _temporalOut.tongueProtrusion = buf.filtered[8];
  _temporalOut.hfCrispness = hfCrispness;
  return _temporalOut;
}

/**
 * Ensures strictly increasing local u coordinates before PCHIP interpolation when extra lip anchors sit close together.
 */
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

export function rgbDist(
  pixels: Uint8ClampedArray,
  idx: number,
  r2: number,
  g2: number,
  b2: number
): number {
  const dr = pixels[idx] - r2;
  const dg = pixels[idx + 1] - g2;
  const db = pixels[idx + 2] - b2;
  return Math.sqrt(dr * dr + dg * dg + db * db);
}

export function getToothRole(i: number, count: number): AnatomicalToothRole {
  const distFromMid = Math.abs(i + 0.5 - count * 0.5);
  if (distFromMid < 0.75) return 'central';
  if (distFromMid < 1.75) return 'lateral';
  if (distFromMid < 2.75) return 'canine';
  return 'premolar';
}

export function traceAndFillSingleTooth(
  sCtx: CanvasRenderingContext2D,
  spec: ToothSpec | null,
  xL: number,
  xR: number,
  wDraw: number,
  xMid: number,
  topYL: number,
  topYR: number,
  botYL: number,
  botYR: number,
  localH: number,
  isUpper: boolean,
  isDefaultCanine: boolean,
  phiMid: number,
  enamelLum: number,
  persp: number,
  visibility: number,
  openness: number,
  toothRole: AnatomicalToothRole = 'central',
  isRealisticStyle: boolean = true
) {
  if (spec && (!spec.enabled || spec.type === 'missing')) {
    return;
  }

  const crownTopY = 0.5 * (topYL + topYR);
  const crownBotY = 0.5 * (botYL + botYR);
  const tType = spec?.type ?? 'normal';
  const pointiness = spec
    ? spec.pointiness
    : isDefaultCanine || toothRole === 'canine'
      ? 0.30
      : toothRole === 'premolar'
        ? 0.16
        : 0.05;
  const tiltRad = spec && Math.abs(spec.tiltDeg) > 0.2 ? (spec.tiltDeg * Math.PI) / 180 : 0;

  sCtx.save();
  if (tiltRad !== 0) {
    const pivotY = isUpper ? crownTopY : crownBotY;
    sCtx.translate(xMid, pivotY);
    sCtx.rotate(tiltRad);
    sCtx.translate(-xMid, -pivotY);
  }

  const sinPhi = Math.sin(phiMid);
  const cosPhi = Math.max(0.08, Math.cos(phiMid));
  // Natural anterior brightness falloff along the horseshoe arch
  const archLight = Math.max(0.20, (0.18 + 0.82 * Math.pow(cosPhi, 1.32)) * (0.30 + 0.70 * persp));
  const baseShade = (isUpper ? 248 : 241) * enamelLum * archLight;
  const r = Math.min(254, Math.round(baseShade));
  const g = Math.min(250, Math.round(baseShade - (isUpper ? 3 : 5)));
  const b = Math.min(242, Math.round(baseShade - (isUpper ? 9 : 11)));

  const isSharp = tType === 'fang' || tType === 'snaggle' || pointiness > 0.45;
  const tipSharpAmt =
    tType === 'fang' || tType === 'snaggle'
      ? Math.max(0.55, pointiness)
      : pointiness;

  // Anatomical mesial vs distal asymmetry: distal incisal corner rounds subtly softer than mesial
  const isRightSide = phiMid >= 0;
  const mesialInset = wDraw * (toothRole === 'lateral' ? 0.12 : 0.08);
  const distalInset = wDraw * (toothRole === 'lateral' ? 0.19 : 0.13);
  const leftIncInset = isRightSide ? mesialInset : distalInset;
  const rightIncInset = isRightSide ? distalInset : mesialInset;
  const zenithOffsetX =
    isUpper && (toothRole === 'central' || toothRole === 'canine')
      ? (isRightSide ? wDraw * 0.07 : -wDraw * 0.07)
      : 0;

  sCtx.beginPath();
  if (isUpper) {
    const gumInset = wDraw * 0.11;
    sCtx.moveTo(xL + gumInset, topYL + localH * 0.08);
    sCtx.quadraticCurveTo(
      xMid + zenithOffsetX,
      crownTopY - localH * 0.08,
      xR - gumInset,
      topYR + localH * 0.08
    );

    if (tType === 'fang' || tType === 'snaggle') {
      const waistYL = topYL + localH * 0.48;
      const waistYR = topYR + localH * 0.48;
      const apexX = xMid + (tType === 'snaggle' ? wDraw * 0.08 : 0);
      const neckXInset = wDraw * (0.14 + tipSharpAmt * 0.18);
      sCtx.quadraticCurveTo(xR + wDraw * 0.02, waistYR, xR - neckXInset, botYR - localH * 0.22);
      sCtx.quadraticCurveTo(apexX + wDraw * 0.06 * (1 - tipSharpAmt * 0.7), crownBotY, apexX, crownBotY + localH * 0.08);
      sCtx.quadraticCurveTo(apexX - wDraw * 0.06 * (1 - tipSharpAmt * 0.7), crownBotY, xL + neckXInset, botYL - localH * 0.22);
      sCtx.quadraticCurveTo(xL - wDraw * 0.02, waistYL, xL + gumInset, topYL + localH * 0.08);
    } else if (tType === 'round') {
      sCtx.quadraticCurveTo(xR + wDraw * 0.06, topYR + localH * 0.56, xR - wDraw * 0.16, botYR - localH * 0.08);
      sCtx.quadraticCurveTo(xMid, crownBotY + localH * 0.1, xL + wDraw * 0.16, botYL - localH * 0.08);
      sCtx.quadraticCurveTo(xL - wDraw * 0.06, topYL + localH * 0.56, xL + gumInset, topYL + localH * 0.08);
    } else if (tType === 'flat') {
      sCtx.lineTo(xR - wDraw * 0.04, botYR - localH * 0.04);
      sCtx.lineTo(xL + wDraw * 0.04, botYL - localH * 0.04);
      sCtx.closePath();
    } else {
      const cuspDip =
        toothRole === 'canine'
          ? localH * (0.09 + tipSharpAmt * 0.14)
          : toothRole === 'premolar'
            ? localH * 0.08
            : localH * (0.025 + tipSharpAmt * 0.08);
      const shoulderL = leftIncInset + tipSharpAmt * wDraw * 0.07;
      const shoulderR = rightIncInset + tipSharpAmt * wDraw * 0.07;
      const cuspX =
        toothRole === 'canine'
          ? xMid + (isRightSide ? -wDraw * 0.05 : wDraw * 0.05)
          : xMid;
      sCtx.quadraticCurveTo(xR + wDraw * 0.035, topYR + localH * 0.52, xR - shoulderR, botYR - localH * 0.09);
      sCtx.quadraticCurveTo(cuspX, crownBotY + cuspDip, xL + shoulderL, botYL - localH * 0.09);
      sCtx.quadraticCurveTo(xL - wDraw * 0.035, topYL + localH * 0.52, xL + gumInset, topYL + localH * 0.08);
    }
  } else {
    const gumInset = wDraw * 0.10;
    if (tType === 'fang' || tType === 'snaggle') {
      const apexX = xMid + (tType === 'snaggle' ? wDraw * 0.07 : 0);
      const neckXInset = wDraw * (0.14 + tipSharpAmt * 0.18);
      sCtx.moveTo(xL + neckXInset, topYL + localH * 0.22);
      sCtx.quadraticCurveTo(apexX - wDraw * 0.06 * (1 - tipSharpAmt * 0.7), crownTopY, apexX, crownTopY - localH * 0.08);
      sCtx.quadraticCurveTo(apexX + wDraw * 0.06 * (1 - tipSharpAmt * 0.7), crownTopY, xR - neckXInset, topYR + localH * 0.22);
      sCtx.quadraticCurveTo(xR + wDraw * 0.02, topYR + localH * 0.55, xR - gumInset, botYR);
      sCtx.quadraticCurveTo(xMid, crownBotY + localH * 0.06, xL + gumInset, botYL);
      sCtx.quadraticCurveTo(xL - wDraw * 0.02, topYL + localH * 0.55, xL + neckXInset, topYL + localH * 0.22);
    } else if (tType === 'round') {
      sCtx.moveTo(xL + wDraw * 0.16, topYL + localH * 0.12);
      sCtx.quadraticCurveTo(xMid, crownTopY - localH * 0.1, xR - wDraw * 0.16, topYR + localH * 0.12);
      sCtx.quadraticCurveTo(xR + wDraw * 0.05, topYR + localH * 0.54, xR - wDraw * 0.12, botYR);
      sCtx.quadraticCurveTo(xMid, crownBotY + localH * 0.05, xL + wDraw * 0.12, botYL);
      sCtx.quadraticCurveTo(xL - wDraw * 0.05, topYL + localH * 0.54, xL + wDraw * 0.16, topYL + localH * 0.12);
    } else if (tType === 'flat') {
      sCtx.moveTo(xL + wDraw * 0.05, topYL + localH * 0.04);
      sCtx.lineTo(xR - wDraw * 0.05, topYR + localH * 0.04);
      sCtx.lineTo(xR - wDraw * 0.08, botYR);
      sCtx.lineTo(xL + wDraw * 0.08, botYL);
    } else {
      const cuspRise =
        toothRole === 'canine'
          ? localH * (0.08 + tipSharpAmt * 0.14)
          : localH * (0.02 + tipSharpAmt * 0.09);
      const shoulderL = leftIncInset + tipSharpAmt * wDraw * 0.06;
      const shoulderR = rightIncInset + tipSharpAmt * wDraw * 0.06;
      sCtx.moveTo(xL + shoulderL, topYL + localH * 0.09);
      sCtx.quadraticCurveTo(xMid, crownTopY - cuspRise, xR - shoulderR, topYR + localH * 0.09);
      sCtx.quadraticCurveTo(xR + wDraw * 0.03, topYR + localH * 0.52, xR - gumInset, botYR);
      sCtx.quadraticCurveTo(xMid, crownBotY + localH * 0.06, xL + gumInset, botYL);
      sCtx.quadraticCurveTo(xL - wDraw * 0.03, topYL + localH * 0.52, xL + shoulderL, topYL + localH * 0.09);
    }
  }
  sCtx.closePath();

  const gradTopY = Math.min(topYL, topYR);
  const gradBotY = Math.max(botYL, botYR);
  const enamelGrad = sCtx.createLinearGradient(0, gradTopY, 0, gradBotY);
  if (tType === 'gold') {
    const gScale = Math.max(0.45, Math.min(1.15, archLight * enamelLum));
    enamelGrad.addColorStop(0, `rgb(${Math.round(168 * gScale)}, ${Math.round(122 * gScale)}, ${Math.round(28 * gScale)})`);
    enamelGrad.addColorStop(0.32, `rgb(${Math.min(255, Math.round(252 * gScale))}, ${Math.min(240, Math.round(212 * gScale))}, ${Math.round(92 * gScale)})`);
    enamelGrad.addColorStop(0.7, `rgb(${Math.round(218 * gScale)}, ${Math.round(166 * gScale)}, ${Math.round(38 * gScale)})`);
    enamelGrad.addColorStop(1, `rgb(${Math.round(148 * gScale)}, ${Math.round(104 * gScale)}, ${Math.round(22 * gScale)})`);
  } else if (isUpper) {
    // Cervical gingival-sulcus crevice + warm cervical dentin + ivory mid-crown + subtle cool translucent incisal halo
    const incisalCool = isRealisticStyle ? 4 : 0;
    enamelGrad.addColorStop(
      0,
      `rgb(${Math.max(0, r - 38)}, ${Math.max(0, g - 44)}, ${Math.max(0, b - 44)})`
    );
    enamelGrad.addColorStop(
      0.16,
      `rgb(${Math.max(0, r - 8)}, ${Math.max(0, g - 12)}, ${Math.max(0, b - 18)})`
    );
    enamelGrad.addColorStop(0.46, `rgb(${r}, ${g}, ${b})`);
    enamelGrad.addColorStop(
      0.86,
      `rgb(${Math.max(0, r - 9)}, ${Math.max(0, g - 9)}, ${Math.max(0, b - 6)})`
    );
    enamelGrad.addColorStop(
      1,
      `rgb(${Math.max(0, r - 20 - incisalCool)}, ${Math.max(0, g - 17)}, ${Math.max(0, b - 10 + incisalCool)})`
    );
  } else {
    const incisalCool = isRealisticStyle ? 3 : 0;
    enamelGrad.addColorStop(
      0,
      `rgb(${Math.max(0, r - 12 - incisalCool)}, ${Math.max(0, g - 10)}, ${Math.max(0, b - 6 + incisalCool)})`
    );
    enamelGrad.addColorStop(0.24, `rgb(${Math.min(255, r + 3)}, ${Math.min(252, g + 3)}, ${Math.min(246, b + 3)})`);
    enamelGrad.addColorStop(
      0.72,
      `rgb(${Math.max(0, r - 16)}, ${Math.max(0, g - 20)}, ${Math.max(0, b - 24)})`
    );
    enamelGrad.addColorStop(
      1,
      `rgb(${Math.max(0, r - 52)}, ${Math.max(0, g - 60)}, ${Math.max(0, b - 58)})`
    );
  }
  sCtx.fillStyle = enamelGrad;
  sCtx.fill();

  // Asymmetric 3D cylindrical wrap: mesial (camera-facing) side catches light while distal side wraps into buccal shadow
  const turnFrac = Math.max(-0.85, Math.min(0.85, sinPhi));
  const leftSideDark =
    (tType === 'gold' ? 0.30 : 0.21) +
    Math.max(0, -turnFrac) * 0.38 +
    Math.max(0, turnFrac) * 0.05;
  const rightSideDark =
    (tType === 'gold' ? 0.30 : 0.21) +
    Math.max(0, turnFrac) * 0.38 +
    Math.max(0, -turnFrac) * 0.05;
  const hiStop = Math.max(0.20, Math.min(0.80, 0.50 - turnFrac * 0.28));
  const cylGrad = sCtx.createLinearGradient(xL, 0, xR, 0);
  cylGrad.addColorStop(0, `rgba(26, 6, 10, ${leftSideDark})`);
  cylGrad.addColorStop(Math.max(0.08, hiStop - 0.18), 'rgba(255, 255, 255, 0)');
  cylGrad.addColorStop(
    hiStop,
    `rgba(255, 255, 255, ${(tType === 'gold' ? 0.30 : isSharp ? 0.17 : 0.10) * Math.max(0.35, cosPhi) * visibility})`
  );
  cylGrad.addColorStop(Math.min(0.92, hiStop + 0.20), 'rgba(255, 255, 255, 0)');
  cylGrad.addColorStop(1, `rgba(26, 6, 10, ${rightSideDark})`);
  sCtx.fillStyle = cylGrad;
  sCtx.fill();

  // Labial enamel specular lobe
  if (Math.abs(phiMid) < 0.94 && localH > 3.6 && wDraw > 1.7) {
    sCtx.fillStyle = `rgba(255, 255, 255, ${(tType === 'gold' ? 0.44 : 0.28) * Math.max(0.30, cosPhi) * visibility})`;
    sCtx.beginPath();
    const specY = isUpper
      ? crownTopY + localH * (isSharp ? 0.34 : 0.42)
      : crownTopY + Math.min(localH * 0.34, 3.0);
    sCtx.ellipse(
      xMid - sinPhi * wDraw * 0.22,
      specY,
      Math.max(0.55, wDraw * (isSharp ? 0.14 : 0.19)),
      Math.max(0.75, localH * (isSharp ? 0.22 : 0.17)),
      phiMid * 0.22,
      0,
      Math.PI * 2
    );
    sCtx.fill();
  }

  // Overbite & upper-arch cast shadow onto lower incisors when jaw opening is small-to-medium
  if (!isUpper && openness < 0.34 && (!spec || spec.offsetY < 0.18)) {
    const obNorm = 1 - openness / 0.34;
    const overbiteAlpha = obNorm * (0.14 + obNorm * 0.28);
    const ovH = Math.max(1.2, localH * (0.20 + obNorm * 0.22));
    const obGrad = sCtx.createLinearGradient(0, Math.min(topYL, topYR) - 0.3, 0, Math.max(topYL, topYR) + ovH);
    obGrad.addColorStop(0, `rgba(18, 4, 7, ${overbiteAlpha})`);
    obGrad.addColorStop(1, 'rgba(18, 4, 7, 0)');
    sCtx.fillStyle = obGrad;
    sCtx.beginPath();
    sCtx.moveTo(xL, topYL - 0.3);
    sCtx.lineTo(xR, topYR - 0.3);
    sCtx.lineTo(xR, topYR + ovH);
    sCtx.lineTo(xL, topYL + ovH);
    sCtx.closePath();
    sCtx.fill();
  }

  sCtx.restore();
}

export function drawUpperTeethLocal(
  ctx: CanvasRenderingContext2D,
  topY: number,
  mouthWidth: number,
  openness: number,
  mouthStyle: MouthStyle,
  lumScale: number,
  teethBalance: number = 1.0,
  teethGap: number = 1.0,
  timeSec: number = 0,
  dentalConfig?: DentalArchConfig | null,
  dentalHash: number = 0,
  teethSpreadScale: number = 1.0,
  puckerTeethHide: number = 0,
  yawDeg: number = 0,
  pitchDeg: number = 0
) {
  if (mouthStyle === 'beak') return;
  if (dentalConfig && dentalConfig.upperShow === false) return;
  if (puckerTeethHide >= 0.94) return;

  const isAnimStyle = mouthStyle === 'anime' || mouthStyle === 'chibi' || mouthStyle === 'cartoon';
  const minOpen =
    mouthStyle === 'lips'
      ? 0.04
      : isAnimStyle
        ? 0.08
        : mouthStyle === 'bunny'
          ? 0.09
          : mouthStyle === 'cat'
            ? 0.13
            : 0.22;
  if (openness < minOpen) return;

  const teethVisibility = Math.min(1, (openness - minOpen) / 0.08);
  const brightMul = dentalConfig?.enamelBright ?? 1.0;
  const puckerDim = 1 - Math.max(0, Math.min(1, puckerTeethHide)) * 0.85;
  const enamelLum = lumScale * brightMul * (0.62 + 0.38 * teethVisibility) * puckerDim;
  const gumFade = Math.min(1, 0.45 + 0.55 * teethVisibility) * puckerDim;
  const toothH =
    (mouthStyle === 'lips'
      ? Math.min(11.8, Math.max(5.8, mouthWidth * 0.118))
      : isAnimStyle
        ? Math.min(10.2, Math.max(4.8, mouthWidth * 0.102))
        : mouthStyle === 'bunny'
          ? Math.min(9.8, Math.max(4.6, mouthWidth * 0.096))
          : mouthStyle === 'cat'
            ? Math.min(9.0, Math.max(4.4, mouthWidth * 0.09))
            : Math.min(8.8, Math.max(4.2, mouthWidth * 0.088))) * teethBalance;

  if (toothH < 2) return;

  const customRow = dentalConfig?.upper && dentalConfig.upper.length >= 2 ? dentalConfig.upper : null;
  let maxUpperExtScale = 1.05;
  if (customRow) {
    for (let k = 0; k < customRow.length; k++) {
      const sp = customRow[k];
      if (!sp.enabled || sp.type === 'missing') continue;
      const ext = sp.heightScale + Math.max(0, sp.offsetY);
      if (ext > maxUpperExtScale) maxUpperExtScale = ext;
    }
  }

  const safeSpreadScale = Math.max(0.72, Math.min(1.42, teethSpreadScale));
  const qMouthW = Math.round(mouthWidth * 4);
  const qOpen = openness >= 0.3 ? Math.round(openness * 20) : Math.round(openness * 64);
  const qLum = Math.round(lumScale * 50);
  const qBal = Math.round(teethBalance * 100);
  const qGap = Math.round(teethGap * 100);
  const qSpread = Math.round(safeSpreadScale * 50);
  const qPuckerHide = Math.round(puckerTeethHide * 40);
  const qYaw = Math.abs(yawDeg) < 1 ? 0 : Math.round(Math.max(-90, Math.min(90, yawDeg)) * 0.5);
  const qPitch = Math.abs(pitchDeg) < 1 ? 0 : Math.round(Math.max(-35, Math.min(35, pitchDeg)) * 0.5);

  const baseArchRx =
    mouthStyle === 'lips'
      ? mouthWidth * 0.49
      : isAnimStyle
        ? mouthWidth * 0.43
        : mouthStyle === 'bunny'
          ? mouthWidth * 0.32
          : mouthStyle === 'cat'
            ? mouthWidth * 0.38
            : mouthWidth * 0.36;
  const archRx = baseArchRx * safeSpreadScale;
  const extraPerspW = qYaw !== 0 ? archRx * 0.72 : 0;
  const spriteW = Math.max(32, Math.ceil(archRx * 2.45 + extraPerspW + 28));
  const originY = Math.ceil(toothH * 1.28 + 22);
  const spriteH = Math.max(24, Math.ceil(originY + toothH * Math.max(1.45, maxUpperExtScale + 0.35) + 18));
  const originX = spriteW * 0.5;

  if (
    !upperTeethSprite.valid ||
    !upperTeethSprite.ctx ||
    upperTeethSprite.w !== spriteW ||
    upperTeethSprite.h !== spriteH ||
    upperTeethSprite.qMouthW !== qMouthW ||
    upperTeethSprite.qOpen !== qOpen ||
    upperTeethSprite.style !== mouthStyle ||
    upperTeethSprite.qLum !== qLum ||
    upperTeethSprite.qBal !== qBal ||
    upperTeethSprite.qGap !== qGap ||
    upperTeethSprite.qDentalHash !== dentalHash ||
    upperTeethSprite.qSpread !== qSpread ||
    upperTeethSprite.qPuckerHide !== qPuckerHide ||
    upperTeethSprite.qYaw !== qYaw ||
    upperTeethSprite.qPitch !== qPitch
  ) {
    if (!upperTeethSprite.canvas) {
      upperTeethSprite.canvas = document.createElement('canvas');
    }
    if (upperTeethSprite.canvas.width !== spriteW || upperTeethSprite.canvas.height !== spriteH) {
      upperTeethSprite.canvas.width = spriteW;
      upperTeethSprite.canvas.height = spriteH;
      upperTeethSprite.ctx = upperTeethSprite.canvas.getContext('2d');
    } else if (!upperTeethSprite.ctx) {
      upperTeethSprite.ctx = upperTeethSprite.canvas.getContext('2d');
    }
    const sCtx = upperTeethSprite.ctx;
    if (!sCtx) return;

    sCtx.clearRect(0, 0, spriteW, spriteH);
    sCtx.save();
    sCtx.translate(originX, originY);

    let teethCount: number;
    let order: ArrayLike<number>;
    let cumS: ArrayLike<number>;
    if (customRow) {
      teethCount = populateCustomToothLayout(customRow, 'upper', mouthStyle);
      order = _customToothOrder;
      cumS = _customToothCumS;
    } else {
      const layout = mouthStyle === 'lips' ? UPPER_LIPS_TEETH : UPPER_MUZZLE_TEETH;
      teethCount = layout.count;
      order = layout.order;
      cumS = layout.cumS;
    }

    const archRz = archRx * (mouthStyle === 'lips' ? 1.18 : 0.96);
    const camDist = archRx * 1.86;
    const maxPhi = mouthStyle === 'lips' ? 1.34 : 1.08;
    void timeSec;

    const yawRad = ((qYaw * 2) * Math.PI) / 180;
    const pitchRad = ((qPitch * 2) * Math.PI) / 180;
    const cosY = Math.cos(yawRad);
    const sinY = Math.sin(yawRad);
    const sinP = Math.sin(pitchRad);
    const hasYaw = qYaw !== 0;
    const pivotZ = archRz * 0.28;

    // Maxillary dental arch is rigidly fused to the cranium (zero vertical jaw wobble when opening)
    const projectUpperPt = (phi: number) => {
      const z0 = Math.max(0.1, archRz * (1 - Math.cos(phi)));
      let xProj: number;
      let zEff: number;
      if (hasYaw) {
        const x0 = archRx * Math.sin(phi);
        const dz0 = z0 - pivotZ;
        const xRot = x0 * cosY - dz0 * sinY;
        const zRot = Math.max(0.05, pivotZ + x0 * sinY + dz0 * cosY);
        const persp = camDist / (camDist + zRot);
        xProj = xRot * persp;
        zEff = zRot;
      } else {
        const persp = camDist / (camDist + z0);
        xProj = archRx * Math.sin(phi) * persp;
        zEff = z0;
      }
      const persp = camDist / (camDist + zEff);
      const zNorm = zEff / Math.max(1, archRz);
      const phiFrac = phi / maxPhi;
      const depthLift = zNorm * toothH * (mouthStyle === 'lips' ? 0.56 : isAnimStyle ? 0.42 : 0.28);
      const anatSmileLift = phiFrac * phiFrac * toothH * (mouthStyle === 'lips' ? 0.20 : 0.10);
      const pitchShiftY = sinP * zNorm * toothH * 0.42;
      return {
        x: xProj,
        zNorm,
        persp,
        gumY: -depthLift - anatSmileLift + pitchShiftY,
      };
    };

    const pal = resolveOralPaletteFast(dentalConfig);
    const gumStyle = pal.gumStyle;
    const gTop = pal.gumUpperTop;
    const gMid = pal.gumUpperMid;
    const gBot = pal.gumUpperBot;
    const gPap = pal.gumUpperPapilla;

    const leftOuter = projectUpperPt(-maxPhi * 1.05);
    const rightOuter = projectUpperPt(maxPhi * 1.05);
    const minOuterX = Math.min(leftOuter.x, rightOuter.x);
    const maxOuterX = Math.max(leftOuter.x, rightOuter.x);
    const gumAlpha = gumStyle === 'minimal' ? 0.62 : 1.0;

    // Sort teeth back-to-front by rotated depth when off-axis so nearer teeth overlap farther teeth cleanly
    let drawOrder: ArrayLike<number> = order;
    if (hasYaw && teethCount <= 24) {
      for (let oi = 0; oi < teethCount; oi++) {
        _perspToothOrder[oi] = oi;
        const sMid = cumS[oi] + cumS[oi + 1] - 1;
        const pMidDepth = projectUpperPt(sMid * maxPhi);
        _perspToothZ[oi] = pMidDepth.zNorm;
      }
      for (let a = 1; a < teethCount; a++) {
        const keyIdx = _perspToothOrder[a];
        const keyZ = _perspToothZ[keyIdx];
        let b = a - 1;
        while (b >= 0 && _perspToothZ[_perspToothOrder[b]] < keyZ) {
          _perspToothOrder[b + 1] = _perspToothOrder[b];
          b--;
        }
        _perspToothOrder[b + 1] = keyIdx;
      }
      drawOrder = _perspToothOrder;
    }

    // Pass 1: Compute exact per-tooth cervical margin and interdental papilla coordinates (zero alloc)
    const gapScale = Math.max(-2.0, Math.min(3.0, teethGap));
    const papillaDropBase =
      gumStyle === 'plump' ? toothH * 0.34 : gumStyle === 'minimal' ? toothH * 0.14 : toothH * 0.25;
    for (let i = 0; i < teethCount && i < 24; i++) {
      const spec = customRow ? customRow[i] : null;
      const role = getToothRole(i, teethCount);
      const s0 = cumS[i] * 2 - 1;
      const s1 = cumS[i + 1] * 2 - 1;
      const sMid = 0.5 * (s0 + s1);
      const p0 = projectUpperPt(s0 * maxPhi);
      const p1 = projectUpperPt(s1 * maxPhi);
      const pMid = projectUpperPt(sMid * maxPhi);
      const rawChordW = p1.x - p0.x;
      const rawW = Math.max(1.4, rawChordW);
      const gap = Math.min(rawW * 0.42, rawW * 0.068 * gapScale);
      const shiftX = spec ? spec.offsetX * rawW : 0;
      const shiftY = spec ? spec.offsetY * toothH : 0;
      const xL = p0.x + gap * 0.5 + shiftX;
      const xR = p1.x - gap * 0.5 + shiftX;
      const xMid = 0.5 * (xL + xR);
      const gapFrac = rawW > 0.01 ? (gap * 0.5) / rawW : 0;
      const dGumY = p1.gumY - p0.gumY;
      const topYL = p0.gumY + dGumY * gapFrac + Math.min(0, shiftY);
      const topYR = p1.gumY - dGumY * gapFrac + Math.min(0, shiftY);
      const roleZenithBoost =
        role === 'lateral' ? 0.03 : role === 'canine' ? -0.10 : -0.06;
      const localH = Math.max(2.6, toothH * pMid.persp * (1 - pMid.zNorm * 0.16));
      _gumLeftX[i] = xL;
      _gumLeftY[i] = topYL + localH * 0.07;
      _gumMidX[i] = xMid + (sMid >= 0 ? 1 : -1) * Math.max(0, xR - xL) * 0.06;
      _gumMidY[i] = 0.5 * (topYL + topYR) + localH * roleZenithBoost;
      _gumRightX[i] = xR;
      _gumRightY[i] = topYR + localH * 0.07;
      _gumPapApexY[i] =
        0.5 * (topYL + topYR) +
        papillaDropBase * pMid.persp * (1 - pMid.zNorm * 0.18) +
        localH * 0.04;
      _gumEnabled[i] = !spec || (spec.enabled && spec.type !== 'missing') ? 1 : 0;
    }

    // Soft palatal shadow behind maxillary dental arch so teeth sit clearly forward of the palate
    if (mouthStyle === 'lips' && gumStyle !== 'minimal') {
      const palGrad = sCtx.createLinearGradient(0, -toothH * 0.4, 0, toothH * 1.15);
      palGrad.addColorStop(0, `rgba(${pal.cavityTop[0]}, ${pal.cavityTop[1]}, ${pal.cavityTop[2]}, 0.55)`);
      palGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
      sCtx.fillStyle = palGrad;
      sCtx.beginPath();
      sCtx.moveTo(leftOuter.x - 2, leftOuter.gumY - 6);
      sCtx.lineTo(rightOuter.x + 2, rightOuter.gumY - 6);
      sCtx.lineTo(rightOuter.x + 2, rightOuter.gumY + toothH * 1.05);
      sCtx.lineTo(leftOuter.x - 2, leftOuter.gumY + toothH * 1.05);
      sCtx.closePath();
      sCtx.fill();
    }

    // Attached gingiva + exact per-tooth scalloped free gingival margin & interdental papillae
    if (gumStyle === 'cartoon') {
      sCtx.fillStyle = `rgb(${Math.round(gMid[0] * gumFade)}, ${Math.round(gMid[1] * gumFade)}, ${Math.round(gMid[2] * gumFade)})`;
    } else {
      const gumGrad = sCtx.createLinearGradient(0, -toothH * 1.2 - 12, 0, toothH * 0.58);
      gumGrad.addColorStop(
        0,
        `rgba(${Math.round(gTop[0] * gumFade)}, ${Math.round(gTop[1] * gumFade)}, ${Math.round(gTop[2] * gumFade)}, ${gumAlpha})`
      );
      gumGrad.addColorStop(
        0.56,
        `rgba(${Math.round(gMid[0] * gumFade)}, ${Math.round(gMid[1] * gumFade)}, ${Math.round(gMid[2] * gumFade)}, ${gumAlpha})`
      );
      gumGrad.addColorStop(
        1,
        `rgba(${Math.round(gBot[0] * gumFade)}, ${Math.round(gBot[1] * gumFade)}, ${Math.round(gBot[2] * gumFade)}, ${gumAlpha})`
      );
      sCtx.fillStyle = gumGrad;
    }

    const gumDropOffset =
      gumStyle === 'plump' ? 1.9 : gumStyle === 'minimal' ? 0.35 : 1.15;
    sCtx.beginPath();
    sCtx.moveTo(leftOuter.x - 5, leftOuter.gumY - 12);
    sCtx.lineTo(_gumLeftX[0] - 2, _gumLeftY[0] + gumDropOffset + 0.5);
    const gumLim = Math.min(teethCount, 24);
    for (let i = 0; i < gumLim; i++) {
      if (_gumEnabled[i]) {
        sCtx.quadraticCurveTo(
          _gumMidX[i],
          _gumMidY[i] + gumDropOffset * 0.65,
          _gumRightX[i],
          _gumRightY[i] + gumDropOffset
        );
      } else {
        sCtx.lineTo(_gumRightX[i], _gumRightY[i] + gumDropOffset + 0.6);
      }
      if (i < gumLim - 1) {
        const papMidX = 0.5 * (_gumRightX[i] + _gumLeftX[i + 1]);
        const papY =
          (_gumEnabled[i] || _gumEnabled[i + 1]) && gumStyle !== 'minimal'
            ? 0.5 * (_gumPapApexY[i] + _gumPapApexY[i + 1]) + gumDropOffset * 0.5
            : 0.5 * (_gumRightY[i] + _gumLeftY[i + 1]) + gumDropOffset;
        sCtx.lineTo(papMidX, papY);
        sCtx.lineTo(_gumLeftX[i + 1], _gumLeftY[i + 1] + gumDropOffset);
      }
    }
    sCtx.lineTo(_gumRightX[gumLim - 1] + 2, _gumRightY[gumLim - 1] + gumDropOffset + 0.5);
    sCtx.lineTo(rightOuter.x + 5, rightOuter.gumY - 12);
    sCtx.closePath();
    sCtx.fill();

    // Anatomical gingival modeling: root eminences, mucogingival vestibule shadow & moist mucosal sheen
    if (gumStyle === 'natural' || gumStyle === 'plump') {
      sCtx.save();
      sCtx.clip();
      const rootGlowAlpha = (gumStyle === 'plump' ? 0.24 : 0.16) * gumFade;
      for (let i = 0; i < gumLim; i++) {
        if (!_gumEnabled[i]) continue;
        const role = getToothRole(i, teethCount);
        if (role === 'central' || role === 'canine') {
          const rx = Math.max(1.2, (_gumRightX[i] - _gumLeftX[i]) * (role === 'canine' ? 0.36 : 0.32));
          const ry = Math.max(1.8, toothH * 0.52);
          sCtx.fillStyle = `rgba(255, 198, 206, ${rootGlowAlpha})`;
          sCtx.beginPath();
          sCtx.ellipse(_gumMidX[i], _gumMidY[i] - ry * 0.55, rx, ry, 0, 0, Math.PI * 2);
          sCtx.fill();
        }
      }
      const vestShadow = sCtx.createLinearGradient(0, -toothH * 1.1 - 8, 0, -toothH * 0.18);
      vestShadow.addColorStop(0, `rgba(28, 4, 8, ${0.42 * gumFade})`);
      vestShadow.addColorStop(1, 'rgba(28, 4, 8, 0)');
      sCtx.fillStyle = vestShadow;
      sCtx.fillRect(minOuterX - 6, -toothH * 1.2 - 12, maxOuterX - minOuterX + 12, toothH * 1.15);
      sCtx.restore();
    } else if (gumStyle === 'dark-anime' || gumStyle === 'cartoon') {
      sCtx.strokeStyle = `rgba(${Math.round(gBot[0] * 0.45)}, ${Math.round(gBot[1] * 0.4)}, ${Math.round(gBot[2] * 0.45)}, 0.72)`;
      sCtx.lineWidth = gumStyle === 'cartoon' ? 1.1 : 0.85;
      sCtx.stroke();
    }

    for (let oi = 0; oi < teethCount; oi++) {
      const i = drawOrder[oi];
      const spec = customRow ? customRow[i] : null;
      const role = getToothRole(i, teethCount);
      const s0 = cumS[i] * 2 - 1;
      const s1 = cumS[i + 1] * 2 - 1;
      const sMid = 0.5 * (s0 + s1);
      const phi0 = s0 * maxPhi;
      const phi1 = s1 * maxPhi;
      const phiMid = sMid * maxPhi;

      const p0 = projectUpperPt(phi0);
      const p1 = projectUpperPt(phi1);
      const pMid = projectUpperPt(phiMid);

      const rawChordW = p1.x - p0.x;
      if (hasYaw && rawChordW <= 0.35) continue;
      const rawW = Math.max(1.4, rawChordW);
      const gap = Math.min(rawW * 0.42, rawW * 0.068 * gapScale);
      const shiftX = spec ? spec.offsetX * rawW : 0;
      const xL = p0.x + gap * 0.5 + shiftX;
      const xR = p1.x - gap * 0.5 + shiftX;
      const wDraw = Math.max(0.95, xR - xL);
      const xMid = 0.5 * (xL + xR);

      const isCanine = !spec && mouthStyle === 'lips' && role === 'canine';
      const defaultRoleH =
        mouthStyle === 'lips'
          ? role === 'central'
            ? 1.045
            : role === 'lateral'
              ? 0.915
              : role === 'canine'
                ? 1.055
                : 0.935
          : 1.0;
      const heightMult = spec ? spec.heightScale : defaultRoleH;
      const localH0 = Math.max(2.6, toothH * p0.persp * (1 - p0.zNorm * 0.16) * heightMult);
      const localH1 = Math.max(2.6, toothH * p1.persp * (1 - p1.zNorm * 0.16) * heightMult);
      const shiftY = spec ? spec.offsetY * toothH : 0;
      const gapFrac = rawW > 0.01 ? (gap * 0.5) / rawW : 0;
      const dGumY = p1.gumY - p0.gumY;
      const topYL = p0.gumY + dGumY * gapFrac + Math.min(0, shiftY);
      const topYR = p1.gumY - dGumY * gapFrac + Math.min(0, shiftY);
      const botYL = topYL + (localH0 + (localH1 - localH0) * gapFrac) + Math.abs(shiftY);
      const botYR = topYR + (localH1 - (localH1 - localH0) * gapFrac) + Math.abs(shiftY);

      const shadePhi = hasYaw ? phiMid - yawRad * 0.65 : phiMid;
      traceAndFillSingleTooth(
        sCtx,
        spec,
        xL,
        xR,
        wDraw,
        xMid,
        topYL,
        topYR,
        botYL,
        botYR,
        Math.max(2.6, 0.5 * (botYL + botYR - topYL - topYR)),
        true,
        isCanine,
        shadePhi,
        enamelLum,
        pMid.persp,
        teethVisibility,
        openness,
        role,
        mouthStyle === 'lips'
      );

      if (i < teethCount - 1 && gap > 0.1) {
        const cavDark = pal.cavityTop;
        const embrasureTopY = Math.max(p1.gumY, i < 24 ? _gumPapApexY[i] : p1.gumY);
        const embrasureH = Math.max(1.5, Math.min(toothH * 1.05, localH1 * 0.94) - (embrasureTopY - p1.gumY));
        sCtx.fillStyle = `rgb(${cavDark[0]}, ${cavDark[1]}, ${cavDark[2]})`;
        sCtx.fillRect(xR - 0.15, embrasureTopY, gap + 0.3, embrasureH);
        if (gumStyle !== 'minimal') {
          sCtx.fillStyle = `rgb(${Math.round(gPap[0] * gumFade)}, ${Math.round(gPap[1] * gumFade)}, ${Math.round(gPap[2] * gumFade)})`;
          sCtx.beginPath();
          sCtx.moveTo(xR - 0.2, p1.gumY);
          sCtx.lineTo(xR + gap + 0.2, p1.gumY);
          sCtx.lineTo(xR + gap * 0.5, embrasureTopY + 0.35);
          sCtx.closePath();
          sCtx.fill();
        }
      }
    }

    const corrW = archRx * 0.44;
    const cavEdge = pal.cavityTop;
    const corrTopY = -toothH * 1.1 - 8;
    const corrH = toothH * (maxUpperExtScale + 1.1) + 20;
    const leftCorr = sCtx.createLinearGradient(minOuterX - 4, 0, minOuterX + corrW, 0);
    leftCorr.addColorStop(0, `rgba(${cavEdge[0]}, ${cavEdge[1]}, ${cavEdge[2]}, 0.92)`);
    leftCorr.addColorStop(1, `rgba(${cavEdge[0]}, ${cavEdge[1]}, ${cavEdge[2]}, 0)`);
    sCtx.fillStyle = leftCorr;
    sCtx.fillRect(minOuterX - 4, corrTopY, corrW + 4, corrH);

    const rightCorr = sCtx.createLinearGradient(maxOuterX + 4, 0, maxOuterX - corrW, 0);
    rightCorr.addColorStop(0, `rgba(${cavEdge[0]}, ${cavEdge[1]}, ${cavEdge[2]}, 0.92)`);
    rightCorr.addColorStop(1, `rgba(${cavEdge[0]}, ${cavEdge[1]}, ${cavEdge[2]}, 0)`);
    sCtx.fillStyle = rightCorr;
    sCtx.fillRect(maxOuterX - corrW, corrTopY, corrW + 4, corrH);

    sCtx.restore();

    upperTeethSprite.w = spriteW;
    upperTeethSprite.h = spriteH;
    upperTeethSprite.originX = originX;
    upperTeethSprite.originY = originY;
    upperTeethSprite.qMouthW = qMouthW;
    upperTeethSprite.qOpen = qOpen;
    upperTeethSprite.style = mouthStyle;
    upperTeethSprite.qLum = qLum;
    upperTeethSprite.qBal = qBal;
    upperTeethSprite.qGap = qGap;
    upperTeethSprite.qDentalHash = dentalHash;
    upperTeethSprite.qSpread = qSpread;
    upperTeethSprite.qPuckerHide = qPuckerHide;
    upperTeethSprite.qYaw = qYaw;
    upperTeethSprite.qPitch = qPitch;
    upperTeethSprite.valid = true;
  }

  if (upperTeethSprite.valid && upperTeethSprite.canvas) {
    ctx.drawImage(
      upperTeethSprite.canvas,
      -upperTeethSprite.originX,
      topY - upperTeethSprite.originY
    );
  }
}

/**
 * Draws a 3D-arc-projected lower dental arch anchored flush behind the lower lip rim.
 * Uses cylindrical horseshoe projection slightly recessed inside the upper arch, with
 * Curve-of-Spee molar rise, cosine-law depth shading, and curved 3D gingiva.
 * Kept 100% opaque (shading/recession instead of translucent alpha) so fast jaw opening
 * never shows tongue/cavity ghost bleed-through behind moving lower teeth.
 */
export function drawLowerTeethLocal(
  ctx: CanvasRenderingContext2D,
  bottomY: number,
  mouthWidth: number,
  cavityHeight: number,
  openness: number,
  roundness: number,
  mouthStyle: MouthStyle,
  lumScale: number,
  teethBalance: number = 1.0,
  teethGap: number = 1.0,
  timeSec: number = 0,
  dentalConfig?: DentalArchConfig | null,
  dentalHash: number = 0,
  teethSpreadScale: number = 1.0,
  puckerTeethHide: number = 0,
  yawDeg: number = 0,
  pitchDeg: number = 0
) {
  if (mouthStyle === 'beak' || openness < 0.04 || cavityHeight < 4.2) return;
  if (
    mouthStyle !== 'lips' &&
    mouthStyle !== 'cat' &&
    mouthStyle !== 'muzzle' &&
    !dentalConfig?.lower?.some((t) => t.enabled && t.type !== 'normal')
  ) {
    return;
  }
  if (dentalConfig && dentalConfig.lowerShow === false) return;
  if (puckerTeethHide >= 0.92) return;

  const rawOpenVis = Math.min(1, (openness - 0.04) / 0.13);
  const openVis = rawOpenVis * rawOpenVis * (3 - 2 * rawOpenVis);
  if (openVis < 0.03) return;

  const puckerDim = 1 - Math.max(0, Math.min(1, puckerTeethHide)) * 0.88;
  const roundHideLower =
    roundness > 0.42
      ? Math.max(0, Math.min(1, (roundness - 0.42) / 0.44))
      : 0;
  const roundHideSmooth = roundHideLower * roundHideLower * (3 - 2 * roundHideLower);
  const roundShade = (1 - roundHideSmooth * 0.68) * puckerDim;
  const brightMul = dentalConfig?.enamelBright ?? 1.0;
  const enamelLum = lumScale * brightMul * (0.28 + 0.72 * openVis) * roundShade;
  const gumLum = (0.26 + 0.74 * openVis) * roundShade;

  const customRow = dentalConfig?.lower && dentalConfig.lower.length >= 2 ? dentalConfig.lower : null;
  let maxLowerExtScale = 1.05;
  if (customRow) {
    for (let k = 0; k < customRow.length; k++) {
      const sp = customRow[k];
      if (!sp.enabled || sp.type === 'missing') continue;
      const ext = sp.heightScale + Math.max(0, sp.offsetY);
      if (ext > maxLowerExtScale) maxLowerExtScale = ext;
    }
  }

  let teethCount: number;
  let order: ArrayLike<number>;
  let cumS: ArrayLike<number>;
  if (customRow) {
    teethCount = populateCustomToothLayout(customRow, 'lower', mouthStyle);
    order = _customToothOrder;
    cumS = _customToothCumS;
  } else {
    teethCount = LOWER_LIPS_TEETH.count;
    order = LOWER_LIPS_TEETH.order;
    cumS = LOWER_LIPS_TEETH.cumS;
  }

  const balanceFactor = Math.max(0.5, Math.min(2.0, teethBalance));
  const toothH = Math.min(8.8, Math.max(4.4, mouthWidth * 0.088)) / balanceFactor;

  const safeSpreadScale = Math.max(0.75, Math.min(1.36, teethSpreadScale));
  const qMouthW = Math.round(mouthWidth * 4);
  const qOpen = openness >= 0.24 ? Math.round(openness * 20) : Math.round(openness * 64);
  const qRound = Math.round(roundness * 24);
  const qLum = Math.round(lumScale * 50);
  const qBal = Math.round(teethBalance * 100);
  const qGap = Math.round(teethGap * 100);
  const qSpread = Math.round(safeSpreadScale * 50);
  const qPuckerHide = Math.round(puckerTeethHide * 40);
  const qYaw = Math.abs(yawDeg) < 1 ? 0 : Math.round(Math.max(-90, Math.min(90, yawDeg)) * 0.5);
  const qPitch = Math.abs(pitchDeg) < 1 ? 0 : Math.round(Math.max(-35, Math.min(35, pitchDeg)) * 0.5);

  const archRx = mouthWidth * 0.44 * safeSpreadScale;
  const extraPerspW = qYaw !== 0 ? archRx * 0.72 : 0;
  const spriteW = Math.max(32, Math.ceil(archRx * 2.45 + extraPerspW + 28));
  const originY = Math.ceil(toothH * Math.max(1.85, maxLowerExtScale + 0.85) + 20);
  const spriteH = Math.max(24, Math.ceil(originY + 26));
  const originX = spriteW * 0.5;

  if (
    !lowerTeethSprite.valid ||
    !lowerTeethSprite.ctx ||
    lowerTeethSprite.w !== spriteW ||
    lowerTeethSprite.h !== spriteH ||
    lowerTeethSprite.qMouthW !== qMouthW ||
    lowerTeethSprite.qOpen !== qOpen ||
    lowerTeethSprite.qRound !== qRound ||
    lowerTeethSprite.style !== mouthStyle ||
    lowerTeethSprite.qLum !== qLum ||
    lowerTeethSprite.qBal !== qBal ||
    lowerTeethSprite.qGap !== qGap ||
    lowerTeethSprite.qDentalHash !== dentalHash ||
    lowerTeethSprite.qSpread !== qSpread ||
    lowerTeethSprite.qPuckerHide !== qPuckerHide ||
    lowerTeethSprite.qYaw !== qYaw ||
    lowerTeethSprite.qPitch !== qPitch
  ) {
    if (!lowerTeethSprite.canvas) {
      lowerTeethSprite.canvas = document.createElement('canvas');
    }
    if (lowerTeethSprite.canvas.width !== spriteW || lowerTeethSprite.canvas.height !== spriteH) {
      lowerTeethSprite.canvas.width = spriteW;
      lowerTeethSprite.canvas.height = spriteH;
      lowerTeethSprite.ctx = lowerTeethSprite.canvas.getContext('2d');
    } else if (!lowerTeethSprite.ctx) {
      lowerTeethSprite.ctx = lowerTeethSprite.canvas.getContext('2d');
    }
    const sCtx = lowerTeethSprite.ctx;
    if (!sCtx) return;

    sCtx.clearRect(0, 0, spriteW, spriteH);
    sCtx.save();
    sCtx.translate(originX, originY);

    const archRz = archRx * 1.14;
    const camDist = archRx * 1.86;
    const maxPhi = 1.30;

    // TMJ mandibular condylar rotation: opening tilts the lower dental arch slightly posteriorly & down
    const jawRotRad = Math.min(0.32, openness * 0.30);
    const cosJawRot = Math.cos(jawRotRad);
    const jawPosteriorRecess = Math.sin(jawRotRad) * toothH * 0.28;

    const yawRad = ((qYaw * 2) * Math.PI) / 180;
    const pitchRad = ((qPitch * 2) * Math.PI) / 180;
    const cosY = Math.cos(yawRad);
    const sinY = Math.sin(yawRad);
    const sinP = Math.sin(pitchRad);
    const hasYaw = qYaw !== 0;
    const pivotZ = archRz * 0.28;

    const projectLowerPt = (phi: number) => {
      const baseZ = archRz * (1 - Math.cos(phi));
      const z0 = Math.max(0.1, baseZ + jawPosteriorRecess);
      let xProj: number;
      let zEff: number;
      if (hasYaw) {
        const x0 = archRx * Math.sin(phi);
        const dz0 = z0 - pivotZ;
        const xRot = x0 * cosY - dz0 * sinY;
        const zRot = Math.max(0.05, pivotZ + x0 * sinY + dz0 * cosY);
        const persp = camDist / (camDist + zRot);
        xProj = xRot * persp;
        zEff = zRot;
      } else {
        const persp = camDist / (camDist + z0);
        xProj = archRx * Math.sin(phi) * persp;
        zEff = z0;
      }
      const persp = camDist / (camDist + zEff);
      const zNorm = zEff / Math.max(1, archRz);
      const phiFrac = phi / maxPhi;
      const lowerArcLift =
        zNorm * toothH * (mouthStyle === 'lips' ? 0.60 : 0.40) +
        phiFrac * phiFrac * toothH * (mouthStyle === 'lips' ? 0.16 : 0.09);
      const pitchShiftY = sinP * zNorm * toothH * 0.42;
      // Lower incisal edge rides solidly on the mandible; slight foreshortening from TMJ downward hinge
      const edgeY = -toothH * 0.96 - lowerArcLift + pitchShiftY;
      const crownSpan = (4.2 + toothH * 0.90 * cosJawRot) * persp * (1 - zNorm * 0.10);
      const rootY = edgeY + crownSpan;
      return {
        x: xProj,
        zNorm,
        persp,
        rootY,
        edgeY,
      };
    };

    const pal = resolveOralPaletteFast(dentalConfig);
    const gumStyle = pal.gumStyle;
    const gTop = pal.gumLowerTop;
    const gMid = pal.gumLowerMid;
    const gBot = pal.gumLowerBot;
    const gPap = pal.gumLowerPapilla;

    const leftOuter = projectLowerPt(-maxPhi * 1.05);
    const rightOuter = projectLowerPt(maxPhi * 1.05);
    const minOuterX = Math.min(leftOuter.x, rightOuter.x);
    const maxOuterX = Math.max(leftOuter.x, rightOuter.x);
    const gumAlpha = gumStyle === 'minimal' ? 0.65 : 1.0;

    let drawOrder: ArrayLike<number> = order;
    if (hasYaw && teethCount <= 24) {
      for (let oi = 0; oi < teethCount; oi++) {
        _perspToothOrder[oi] = oi;
        const sMid = cumS[oi] + cumS[oi + 1] - 1;
        const pMidDepth = projectLowerPt(sMid * maxPhi);
        _perspToothZ[oi] = pMidDepth.zNorm;
      }
      for (let a = 1; a < teethCount; a++) {
        const keyIdx = _perspToothOrder[a];
        const keyZ = _perspToothZ[keyIdx];
        let b = a - 1;
        while (b >= 0 && _perspToothZ[_perspToothOrder[b]] < keyZ) {
          _perspToothOrder[b + 1] = _perspToothOrder[b];
          b--;
        }
        _perspToothOrder[b + 1] = keyIdx;
      }
      drawOrder = _perspToothOrder;
    }

    // Pass 1: Compute exact per-tooth cervical margin & interdental papilla positions for lower gingiva
    const gapScale = Math.max(-2.0, Math.min(3.0, teethGap));
    const gumCrestFrac =
      gumStyle === 'plump' ? 0.56 : gumStyle === 'minimal' ? 0.78 : 0.66;
    const papRiseFrac =
      gumStyle === 'plump' ? 0.30 : gumStyle === 'minimal' ? 0.64 : 0.42;
    for (let i = 0; i < teethCount && i < 24; i++) {
      const spec = customRow ? customRow[i] : null;
      const role = getToothRole(i, teethCount);
      const s0 = cumS[i] * 2 - 1;
      const s1 = cumS[i + 1] * 2 - 1;
      const sMid = 0.5 * (s0 + s1);
      const p0 = projectLowerPt(s0 * maxPhi);
      const p1 = projectLowerPt(s1 * maxPhi);
      const rawChordW = p1.x - p0.x;
      const rawW = Math.max(1.3, rawChordW);
      const gap = Math.min(rawW * 0.42, rawW * 0.064 * gapScale);
      const shiftX = spec ? spec.offsetX * rawW : 0;
      const shiftY = spec ? spec.offsetY * toothH : 0;
      const xL = p0.x + gap * 0.5 + shiftX;
      const xR = p1.x - gap * 0.5 + shiftX;
      const xMid = 0.5 * (xL + xR);
      const gapFrac = rawW > 0.01 ? (gap * 0.5) / rawW : 0;
      const baseH0 = Math.max(2.8, p0.rootY - p0.edgeY);
      const baseH1 = Math.max(2.8, p1.rootY - p1.edgeY);
      const dRootY = p1.rootY - p0.rootY;
      const botYL = p0.rootY + dRootY * gapFrac + Math.max(0, -shiftY);
      const botYR = p1.rootY - dRootY * gapFrac + Math.max(0, -shiftY);
      const topYL = botYL - baseH0 - Math.max(0, shiftY);
      const topYR = botYR - baseH1 - Math.max(0, shiftY);
      const roleZenithDrop = role === 'canine' ? 0.08 : 0.04;
      _gumLeftX[i] = xL;
      _gumLeftY[i] = topYL + baseH0 * gumCrestFrac;
      _gumMidX[i] = xMid;
      _gumMidY[i] = 0.5 * (topYL + topYR) + 0.5 * (baseH0 + baseH1) * (gumCrestFrac + roleZenithDrop);
      _gumRightX[i] = xR;
      _gumRightY[i] = topYR + baseH1 * gumCrestFrac;
      _gumPapApexY[i] = 0.5 * (topYL + topYR) + 0.5 * (baseH0 + baseH1) * papRiseFrac;
      _gumEnabled[i] = !spec || (spec.enabled && spec.type !== 'missing') ? 1 : 0;
    }

    if (gumStyle === 'cartoon') {
      sCtx.fillStyle = `rgb(${Math.round(gMid[0] * gumLum)}, ${Math.round(gMid[1] * gumLum)}, ${Math.round(gMid[2] * gumLum)})`;
    } else {
      const gumGrad = sCtx.createLinearGradient(0, -toothH * 1.2, 0, 10);
      gumGrad.addColorStop(
        0,
        `rgba(${Math.round(gTop[0] * gumLum)}, ${Math.round(gTop[1] * gumLum)}, ${Math.round(gTop[2] * gumLum)}, ${gumAlpha})`
      );
      gumGrad.addColorStop(
        0.55,
        `rgba(${Math.round(gMid[0] * gumLum)}, ${Math.round(gMid[1] * gumLum)}, ${Math.round(gMid[2] * gumLum)}, ${gumAlpha})`
      );
      gumGrad.addColorStop(
        1,
        `rgba(${Math.round(gBot[0] * gumLum)}, ${Math.round(gBot[1] * gumLum)}, ${Math.round(gBot[2] * gumLum)}, ${gumAlpha})`
      );
      sCtx.fillStyle = gumGrad;
    }

    const gumLim = Math.min(teethCount, 24);
    sCtx.beginPath();
    sCtx.moveTo(leftOuter.x - 6, leftOuter.rootY + 10);
    sCtx.lineTo(_gumLeftX[0] - 2, _gumLeftY[0]);
    for (let i = 0; i < gumLim; i++) {
      if (_gumEnabled[i]) {
        sCtx.quadraticCurveTo(_gumMidX[i], _gumMidY[i], _gumRightX[i], _gumRightY[i]);
      } else {
        sCtx.lineTo(_gumRightX[i], _gumRightY[i] - 0.5);
      }
      if (i < gumLim - 1) {
        const papMidX = 0.5 * (_gumRightX[i] + _gumLeftX[i + 1]);
        const papY =
          (_gumEnabled[i] || _gumEnabled[i + 1]) && gumStyle !== 'minimal'
            ? 0.5 * (_gumPapApexY[i] + _gumPapApexY[i + 1])
            : 0.5 * (_gumRightY[i] + _gumLeftY[i + 1]);
        sCtx.lineTo(papMidX, papY);
        sCtx.lineTo(_gumLeftX[i + 1], _gumLeftY[i + 1]);
      }
    }
    sCtx.lineTo(_gumRightX[gumLim - 1] + 2, _gumRightY[gumLim - 1]);
    sCtx.lineTo(rightOuter.x + 6, rightOuter.rootY + 10);
    sCtx.closePath();
    sCtx.fill();

    if (gumStyle === 'natural' || gumStyle === 'plump') {
      sCtx.save();
      sCtx.clip();
      const lowerRootGlow = (gumStyle === 'plump' ? 0.20 : 0.13) * gumLum;
      for (let i = 0; i < gumLim; i++) {
        if (!_gumEnabled[i]) continue;
        const rx = Math.max(1.0, (_gumRightX[i] - _gumLeftX[i]) * 0.30);
        const ry = Math.max(1.5, toothH * 0.42);
        sCtx.fillStyle = `rgba(255, 204, 212, ${lowerRootGlow})`;
        sCtx.beginPath();
        sCtx.ellipse(_gumMidX[i], _gumMidY[i] + ry * 0.55, rx, ry, 0, 0, Math.PI * 2);
        sCtx.fill();
      }
      const lowerVestShadow = sCtx.createLinearGradient(0, -toothH * 0.15, 0, 10);
      lowerVestShadow.addColorStop(0, 'rgba(32, 6, 10, 0)');
      lowerVestShadow.addColorStop(1, `rgba(24, 4, 8, ${0.44 * gumLum})`);
      sCtx.fillStyle = lowerVestShadow;
      sCtx.fillRect(minOuterX - 6, -toothH * 0.15, maxOuterX - minOuterX + 12, toothH + 12);
      sCtx.restore();
    } else if (gumStyle === 'dark-anime' || gumStyle === 'cartoon') {
      sCtx.strokeStyle = `rgba(${Math.round(gBot[0] * 0.45)}, ${Math.round(gBot[1] * 0.4)}, ${Math.round(gBot[2] * 0.45)}, 0.7)`;
      sCtx.lineWidth = gumStyle === 'cartoon' ? 1.05 : 0.8;
      sCtx.stroke();
    }

    for (let oi = 0; oi < teethCount; oi++) {
      const i = drawOrder[oi];
      const spec = customRow ? customRow[i] : null;
      const role = getToothRole(i, teethCount);
      const s0 = cumS[i] * 2 - 1;
      const s1 = cumS[i + 1] * 2 - 1;
      const sMid = 0.5 * (s0 + s1);
      const phi0 = s0 * maxPhi;
      const phi1 = s1 * maxPhi;
      const phiMid = sMid * maxPhi;

      const p0 = projectLowerPt(phi0);
      const p1 = projectLowerPt(phi1);
      const pMid = projectLowerPt(phiMid);

      const rawChordW = p1.x - p0.x;
      if (hasYaw && rawChordW <= 0.35) continue;
      const rawW = Math.max(1.3, rawChordW);
      const gap = Math.min(rawW * 0.42, rawW * 0.064 * gapScale);
      const shiftX = spec ? spec.offsetX * rawW : 0;
      const xL = p0.x + gap * 0.5 + shiftX;
      const xR = p1.x - gap * 0.5 + shiftX;
      const wDraw = Math.max(0.95, xR - xL);
      const xMid = 0.5 * (xL + xR);

      const isCanine = !spec && role === 'canine';
      const baseH0 = Math.max(2.8, p0.rootY - p0.edgeY);
      const baseH1 = Math.max(2.8, p1.rootY - p1.edgeY);
      const baseH = Math.max(2.8, pMid.rootY - pMid.edgeY);
      const defaultRoleMult =
        mouthStyle === 'lips'
          ? role === 'central'
            ? 0.96
            : role === 'lateral'
              ? 1.0
              : role === 'canine'
                ? 1.08
                : 0.95
          : 1.0;
      const scaledH0 = spec ? baseH0 * spec.heightScale : baseH0 * defaultRoleMult;
      const scaledH1 = spec ? baseH1 * spec.heightScale : baseH1 * defaultRoleMult;
      const shiftY = spec ? spec.offsetY * toothH : 0;
      const gapFrac = rawW > 0.01 ? (gap * 0.5) / rawW : 0;
      const dRootY = p1.rootY - p0.rootY;
      const botYL = p0.rootY + dRootY * gapFrac + Math.max(0, -shiftY);
      const botYR = p1.rootY - dRootY * gapFrac + Math.max(0, -shiftY);
      const topYL = botYL - (scaledH0 + (scaledH1 - scaledH0) * gapFrac) - Math.max(0, shiftY);
      const topYR = botYR - (scaledH1 - (scaledH1 - scaledH0) * gapFrac) - Math.max(0, shiftY);
      const localH = Math.max(2.6, 0.5 * (botYL + botYR - topYL - topYR));

      const shadePhi = hasYaw ? phiMid - yawRad * 0.65 : phiMid;
      traceAndFillSingleTooth(
        sCtx,
        spec,
        xL,
        xR,
        wDraw,
        xMid,
        topYL,
        topYR,
        botYL,
        botYR,
        localH,
        false,
        isCanine,
        shadePhi,
        enamelLum,
        pMid.persp,
        openVis * roundShade,
        openness,
        role,
        mouthStyle === 'lips'
      );

      if (i < teethCount - 1 && gap > 0.1) {
        const cavDark = pal.cavityTop;
        const papTopY = i < 24 ? _gumPapApexY[i] : p1.edgeY + baseH1 * 0.34;
        sCtx.fillStyle = `rgb(${cavDark[0]}, ${cavDark[1]}, ${cavDark[2]})`;
        sCtx.fillRect(xR - 0.15, p1.edgeY + 0.3, gap + 0.3, Math.max(1.2, papTopY - p1.edgeY));
        if (gumStyle !== 'minimal') {
          sCtx.fillStyle = `rgb(${Math.round(gPap[0] * gumLum)}, ${Math.round(gPap[1] * gumLum)}, ${Math.round(gPap[2] * gumLum)})`;
          sCtx.beginPath();
          sCtx.moveTo(xR - 0.2, p1.edgeY + baseH1 * 0.68);
          sCtx.lineTo(xR + gap + 0.2, p1.edgeY + baseH1 * 0.68);
          sCtx.lineTo(xR + gap * 0.5, papTopY - 0.25);
          sCtx.closePath();
          sCtx.fill();
        }
      }
      void baseH;
    }

    const corrW = archRx * 0.42;
    const cavEdge = pal.cavityTop;
    const corrTopY = -toothH * Math.max(1.8, maxLowerExtScale + 0.75) - 6;
    const corrH = toothH * Math.max(1.9, maxLowerExtScale + 0.85) + 22;
    const leftCorr = sCtx.createLinearGradient(minOuterX - 4, 0, minOuterX + corrW, 0);
    leftCorr.addColorStop(0, `rgba(${cavEdge[0]}, ${cavEdge[1]}, ${cavEdge[2]}, 0.86)`);
    leftCorr.addColorStop(1, `rgba(${cavEdge[0]}, ${cavEdge[1]}, ${cavEdge[2]}, 0)`);
    sCtx.fillStyle = leftCorr;
    sCtx.fillRect(minOuterX - 6, corrTopY, corrW + 6, corrH);

    const rightCorr = sCtx.createLinearGradient(maxOuterX + 4, 0, maxOuterX - corrW, 0);
    rightCorr.addColorStop(0, `rgba(${cavEdge[0]}, ${cavEdge[1]}, ${cavEdge[2]}, 0.86)`);
    rightCorr.addColorStop(1, `rgba(${cavEdge[0]}, ${cavEdge[1]}, ${cavEdge[2]}, 0)`);
    sCtx.fillStyle = rightCorr;
    sCtx.fillRect(maxOuterX - corrW, corrTopY, corrW + 6, corrH);

    sCtx.restore();

    lowerTeethSprite.w = spriteW;
    lowerTeethSprite.h = spriteH;
    lowerTeethSprite.originX = originX;
    lowerTeethSprite.originY = originY;
    lowerTeethSprite.qMouthW = qMouthW;
    lowerTeethSprite.qOpen = qOpen;
    lowerTeethSprite.qRound = qRound;
    lowerTeethSprite.style = mouthStyle;
    lowerTeethSprite.qLum = qLum;
    lowerTeethSprite.qBal = qBal;
    lowerTeethSprite.qGap = qGap;
    lowerTeethSprite.qDentalHash = dentalHash;
    lowerTeethSprite.qSpread = qSpread;
    lowerTeethSprite.qPuckerHide = qPuckerHide;
    lowerTeethSprite.qYaw = qYaw;
    lowerTeethSprite.qPitch = qPitch;
    lowerTeethSprite.valid = true;
  }

  if (lowerTeethSprite.valid && lowerTeethSprite.canvas) {
    ctx.drawImage(
      lowerTeethSprite.canvas,
      -lowerTeethSprite.originX,
      bottomY - lowerTeethSprite.originY
    );
  }
  void timeSec;
}

/**
 * Draws an anatomically grounded, complete 3-part 3D tongue inside local mouth (u, v) coordinates:
 * - 舌根 (Tongue Root): posterior pharyngeal/mandibular base anchored deep inside the back cavity
 * - 舌身 (Tongue Body): muscular dorsum with 3D lateral borders, median sulcus, and moisture sheen
 * - 舌头/舌尖 (Tongue Tip): articulated anterior apex that reaches all the way UP to upper palate/teeth
 *   (d/t/n/l, zh/ch/sh/r/er) or rests all the way DOWN onto the lower jaw/teeth floor (a/o/g/k/h).
 */
export function drawTongueLocal(
  ctx: CanvasRenderingContext2D,
  palateY: number,
  teethEdgeY: number,
  bottomY: number,
  lowerTeethCrownY: number,
  mouthSpan: number,
  openness: number,
  tongueLift: number,
  tongueCurl: number,
  tongueBlade: number,
  tongueProtrusion: number,
  roundness: number,
  mouthStyle: MouthStyle,
  lumScale: number,
  timeSec: number = 0,
  yawDeg: number = 0,
  pitchDeg: number = 0,
  dentalConfig?: DentalArchConfig | null
) {
  const tc = getTongueShapeConfigFast(dentalConfig);
  if (!tc.visible) return;
  if (openness < 0.05) return;
  const cavityH = bottomY - palateY;
  if (cavityH < 3.0) return;

  // Preserve tongue legibility inside rounded vowels ("OO/OH") + staged initial cavity depth reveal:
  // at openness 0.05..0.18, expose deep oral cavity darkness first before tongue emerges along its slope.
  const roundOcc = 1 - Math.min(0.22, roundness * 0.24);
  const visRaw = Math.min(1, (openness - 0.05) / 0.09) * roundOcc;
  if (visRaw < 0.04) return;

  const smooth01 = (edge0: number, edge1: number, x: number) => {
    const span = edge1 - edge0;
    if (Math.abs(span) < 1e-5) return x >= edge1 ? 1 : 0;
    const t = Math.max(0, Math.min(1, (x - edge0) / span));
    return t * t * (3 - 2 * t);
  };

  // Subtle slow organic tongue posture drift quantized at 4Hz so sustained vowels cache cleanly
  const qTimeSec = Math.floor(timeSec * 4) * 0.25;
  const openIntensity = smooth01(0.08, 0.5, openness);
  const rawNoiseX =
    Math.sin(qTimeSec * 2.15 + 0.7) * 0.65 +
    Math.cos(qTimeSec * 3.45 + 1.9) * 0.35;
  const rawNoiseY =
    Math.cos(qTimeSec * 1.95 + 1.4) * 0.6 +
    Math.sin(qTimeSec * 3.15 + 0.6) * 0.4;

  const driftScale = tc.microDrift;
  const maxDispX = Math.min(0.32, mouthSpan * 0.0035) * openIntensity * driftScale;
  const maxDispY = Math.min(0.45, cavityH * 0.012) * openIntensity * driftScale;

  const yawRad = (Math.max(-90, Math.min(90, yawDeg)) * Math.PI) / 180;
  const sinYaw = Math.sin(yawRad);
  const absSinYaw = Math.abs(sinYaw);
  const yawShiftX = Math.abs(yawDeg) >= 1 ? sinYaw * mouthSpan * 0.065 : 0;
  const pitchShiftY = Math.abs(pitchDeg) >= 1 ? Math.sin((pitchDeg * Math.PI) / 180) * cavityH * 0.045 : 0;

  const microDispX = rawNoiseX * maxDispX;
  const microDispY = rawNoiseY * maxDispY + pitchShiftY;

  const lift = Math.max(0, Math.min(1, tongueLift));
  // Signed tongueCurl (-1..+1): +1 = upward/retroflex toward throat/palate, -1 = downward/forward mandibular slope
  const signedCurl = Math.max(-1, Math.min(1, tongueCurl));
  const curlUp = Math.max(0, signedCurl);
  const curlDown = Math.max(0, -signedCurl);
  const blade = Math.max(0, Math.min(1, tongueBlade));
  const prot = Math.max(0, Math.min(1, tongueProtrusion));

  // Actual vertical clearance between upper and lower incisors:
  // Only retract intra-oral tongue lift/curl when incisors physically overlap/close tight,
  // preserving crisp alveolar (d/t/n/l) and retroflex (zh/ch/sh/r) posture at natural Chinese openings,
  // while keeping interdental protrusion strictly gated behind wider clearance.
  const interDentalGapPx = lowerTeethCrownY - teethEdgeY;
  const closedTeethFactor = mouthStyle === 'lips' ? smooth01(1.3, -1.4, interDentalGapPx) : 0;
  const closedProtFactor = mouthStyle === 'lips' ? smooth01(2.2, 0.25, interDentalGapPx) : 0;

  // Responsive reach curves with balanced intra-oral clearance
  const rawUp = Math.max(lift, curlUp * 0.94);
  const lengthReachBoost = 0.85 + 0.15 * tc.lengthScale;
  const upReach = Math.min(1, smooth01(0.14, 0.84, rawUp) * (1 - closedTeethFactor * 0.48) * lengthReachBoost);
  const curlDrive = smooth01(0.18, 0.84, curlUp) * (1 - closedTeethFactor * 0.48);
  const bladeDominance = Math.max(0, blade - rawUp * 0.48) * (1 - prot);
  const bladeReach = smooth01(0.14, 0.86, bladeDominance) * (1 - closedTeethFactor * 0.32);
  const effProt = prot * (1 - closedProtFactor);

  // Staged initial depth emergence: initial jaw opening reveals dark cavity depth first, then tongue emerges smoothly
  const depthEmergence = smooth01(0.08, 0.26, openness);
  const consonantEmergence = Math.max(smooth01(0.28, 0.72, upReach), smooth01(0.20, 0.65, effProt));
  const depthRevealScale = Math.max(depthEmergence, consonantEmergence * 0.88);
  const vis = visRaw * (0.28 + 0.72 * depthRevealScale);
  if (vis < 0.03) return;
  const depthAmbientScale = 0.56 + 0.44 * depthRevealScale;

  const pal = resolveOralPaletteFast(dentalConfig);
  const tongueStyle = pal.tongueStyle;
  const styleWidthMul = tc.widthScale;

  // Jaw-coupled spatial slope (tongueArch) & U-shaped lateral valley convergence
  const archSlopeGain = tc.archSlopeGain ?? 1.0;
  const thicknessGain = tc.thicknessGain ?? 1.0;
  const oTongueFlatten = Math.min(
    1,
    smooth01(0.20, 0.78, roundness) *
      (1 - smooth01(0.24, 0.55, upReach)) *
      (1 - smooth01(0.32, 0.68, bladeReach)) *
      (1 - smooth01(0.18, 0.45, effProt)) *
      tc.flattenInRound
  );
  const jawAutoArch = 0.52 * smooth01(0.20, 0.88, openness) * archSlopeGain;
  const finalArch = Math.max(
    0,
    Math.min(
      1,
      Math.max(bladeReach * 0.82, jawAutoArch * (1 - oTongueFlatten * 0.48)) +
        (1 - oTongueFlatten) * jawAutoArch * 0.20
    )
  );
  const uGroovePinch = Math.min(
    0.22,
    (0.13 * finalArch + 0.05 * openness) * (1 - curlDrive * 0.45) * (1 - oTongueFlatten * 0.28)
  );
  const thicknessWeight = Math.max(
    0.08,
    Math.min(
      1.0,
      (0.10 + 0.46 * openness + 0.35 * Math.max(curlDrive, upReach * 0.65) + 0.22 * finalArch) *
        thicknessGain
    )
  );

  // Keep entire tongue strictly inside inner dental arch so dark buccal corridors remain visible
  const innerArchLimit = mouthSpan * 0.445 * (1 - absSinYaw * 0.22);
  const baseWidth =
    (mouthStyle === 'beak'
      ? mouthSpan * 0.38
      : mouthStyle === 'bunny'
        ? mouthSpan * 0.40
        : mouthStyle === 'cat'
          ? mouthSpan * 0.44
          : mouthStyle === 'muzzle'
            ? mouthSpan * 0.47
            : mouthSpan * 0.45) *
    (1 - absSinYaw * 0.24) *
    styleWidthMul;

  const effectiveLift = Math.max(upReach, bladeReach * 0.55);
  const retractNarrow = 1 - closedTeethFactor * 0.14;
  // Muscular hydrostat volume conservation + U-valley lateral border convergence when jaw opens wide
  const hydrostatFactor =
    (1.0 -
      effProt * 0.14 -
      upReach * 0.08 -
      curlDrive * 0.06 +
      bladeReach * 0.05) *
    (1 - uGroovePinch * 0.65);
  const rawTongueW = Math.max(
    baseWidth * 0.62,
    baseWidth * hydrostatFactor * retractNarrow
  );
  const tongueW =
    mouthStyle === 'lips'
      ? Math.min(innerArchLimit * 1.98, rawTongueW)
      : rawTongueW;

  // Hard dental anti-clipping envelope: tongue tip and dorsum must stay inside upper & lower teeth limits
  const hasUpperArch =
    mouthStyle !== 'beak' && (dentalConfig ? dentalConfig.upperShow : mouthStyle !== 'chibi');
  const hasLowerArch =
    mouthStyle !== 'beak' && (dentalConfig ? dentalConfig.lowerShow : mouthStyle !== 'bunny');
  const safePalateY = palateY + (mouthStyle === 'beak' ? 0.9 : 0.45);
  const dentalSafeTopY = hasUpperArch
    ? Math.max(safePalateY, teethEdgeY - (upReach > 0.42 ? 0.85 : 0.15))
    : safePalateY;
  const dentalSafeBotY = hasLowerArch
    ? Math.min(bottomY - 0.6, lowerTeethCrownY + (effProt > 0.18 ? 1.6 : 1.0))
    : bottomY - 0.6;
  const safeClampTopY = effProt > 0.18 ? safePalateY : dentalSafeTopY;
  const safeClampBotY = Math.max(safeClampTopY + 1.5, dentalSafeBotY);

  const cavSpanSafe = Math.max(3.0, safeClampBotY - safeClampTopY);
  const restHeightBias = Math.max(-0.65, Math.min(0.65, tc.restHeight));
  // Neutral resting baseline inside oral chamber (~68% down from upper safe bound toward mandibular floor),
  // raised upward linearly by positive "舌位" or dropped smoothly downward by negative "舌位".
  const tongueHeightNorm01 = Math.max(
    0.04,
    Math.min(0.96, 0.68 - restHeightBias * 0.72)
  );
  const neutralTongueLevelY = safeClampTopY + cavSpanSafe * tongueHeightNorm01;
  const upperPalateTargetY = Math.max(
    safeClampTopY,
    Math.min(safeClampBotY - 1.6, safeClampTopY + Math.max(0.4, cavSpanSafe * 0.12))
  );
  const lowerFloorRestY = Math.max(
    upperPalateTargetY + 1.4,
    Math.min(safeClampBotY - 0.4, neutralTongueLevelY + closedTeethFactor * 0.8)
  );
  const biteMidY = Math.max(
    safePalateY + 0.8,
    Math.min(bottomY - 1.0, safePalateY + (bottomY - safePalateY) * 0.46)
  );

  const floorEdgeY = Math.min(bottomY + 2.0, safeClampBotY + 2.4);
  const restShiftPx = -restHeightBias * cavSpanSafe * 0.42;

  // 1) 舌尖 (Tip): independent "舌位" height + phoneme reach + gravity/negative-curl slope toward lower incisors
  const tipLiftY = lowerFloorRestY + (upperPalateTargetY - lowerFloorRestY) * upReach;
  const gravityTipDrop =
    (smooth01(0.42, 0.92, openness) * 0.24 * (1 - upReach) + curlDown * 0.46) *
    Math.min(cavSpanSafe * 0.24, 4.8);
  const rawTipApexY =
    effProt > 0.18
      ? tipLiftY + (biteMidY - tipLiftY) * effProt
      : bladeReach > 0.18 && upReach < 0.42
        ? lowerFloorRestY + gravityTipDrop * 0.35
        : tipLiftY + gravityTipDrop * (1 - upReach * 0.85);
  const unshiftedTipY = Math.max(
    safeClampTopY,
    Math.min(safeClampBotY, rawTipApexY)
  );
  const tipApexY = Math.min(
    safeClampBotY,
    Math.max(safeClampTopY, unshiftedTipY + microDispY * 0.75)
  );

  const tipMidX = microDispX * 0.65 + yawShiftX;
  const bodyMidX = microDispX * 0.4 + yawShiftX * 0.72;

  // 2) 舌根 (Root Pivot): anchored deep at posterior pharyngeal floor; damped jaw coupling lifts root relative to floor
  const rootVisSpan = Math.min(
    cavityH * 0.76,
    Math.max(
      3.6,
      cavityH *
        (0.36 +
          finalArch * 0.20 +
          bladeReach * 0.10 +
          (1 - upReach) * 0.06 * (1 - oTongueFlatten * 0.75)) *
        tc.lengthScale
    )
  );
  const oRootDropOffset = oTongueFlatten * Math.min(4.2, cavityH * 0.14);
  const jawRootArchLift = finalArch * Math.min(cavSpanSafe * 0.22, 5.2) * (1 - upReach * 0.5);
  const baseRootTopY = Math.max(
    safeClampTopY + Math.min(cavSpanSafe * 0.16, 4.2),
    Math.min(
      safeClampBotY - 1.8,
      lowerFloorRestY - rootVisSpan - jawRootArchLift + oRootDropOffset + restShiftPx * 0.35
    )
  );
  const rootTopY = Math.max(
    safeClampTopY + Math.min(cavSpanSafe * 0.16, 4.2),
    Math.min(safeClampBotY - 1.8, baseRootTopY + microDispY * 0.2)
  );

  // 3) 舌背/舌身 (Dorsum Spatial Slope): arches UP and FORWARD from deep root pivot when jaw opens wide
  const dorsalArchY = Math.max(
    upperPalateTargetY + 0.5,
    safeClampTopY + Math.max(0.9, cavSpanSafe * 0.14)
  );
  const slopeArchTargetY = Math.max(
    dorsalArchY + 0.5,
    Math.min(
      safeClampBotY - 1.2,
      lowerFloorRestY - Math.max(1.2, cavSpanSafe * (0.16 + finalArch * 0.28))
    )
  );
  const restArchCrestY = Math.max(
    dorsalArchY + 0.4,
    Math.min(
      safeClampBotY - 1.0,
      slopeArchTargetY + closedTeethFactor * 0.9
    )
  );

  let bodyCrestY: number;
  if (bladeReach > 0.18 && upReach < 0.72) {
    bodyCrestY = restArchCrestY + (dorsalArchY - restArchCrestY) * bladeReach;
  } else if (upReach > 0.38) {
    bodyCrestY = tipApexY + (rootTopY - tipApexY) * (0.4 - curlDrive * 0.08);
  } else {
    const flatOCrestTarget = Math.min(
      safeClampBotY - 0.8,
      Math.max(restArchCrestY, lowerFloorRestY + Math.max(0.4, cavSpanSafe * 0.05))
    );
    bodyCrestY = Math.min(
      tipApexY - Math.max(0.45, finalArch * cavSpanSafe * 0.14),
      restArchCrestY + (flatOCrestTarget - restArchCrestY) * oTongueFlatten
    );
  }
  bodyCrestY = Math.max(safeClampTopY + 0.4, Math.min(safeClampBotY - 0.9, bodyCrestY + microDispY * 0.5));

  // Sublingual underside lift when anterior tip elevates or curls upward toward upper alveolar ridge
  const tipAirDrive = Math.max(
    upReach * (1 - bladeReach * 0.7) * (1 - effProt * 0.55),
    curlDrive * 0.95
  );
  const subArchFactor = Math.max(0, (tipAirDrive - 0.30) / 0.70);
  const subArchLift = subArchFactor * Math.min(10.5, cavityH * 0.34);
  const underCenterY = Math.max(tipApexY + 2.2, Math.min(floorEdgeY, safeClampBotY + 1.2) - subArchLift);

  ctx.save();

  const isTipRaised = upReach > 0.34 || curlDrive > 0.24;

  // Hard anatomical containment clip strictly bounded by upper/lower dental safe zone (except TH interdental)
  const clipRoofY = effProt > 0.18 ? Math.min(palateY, teethEdgeY - 0.5) : Math.max(palateY - 0.2, safeClampTopY - 0.8);
  const clipFloorY = Math.min(floorEdgeY + 0.8, safeClampBotY + (isTipRaised ? 2.4 : 1.8));
  ctx.beginPath();
  ctx.rect(-mouthSpan * 0.62, clipRoofY, mouthSpan * 1.24, Math.max(2, clipFloorY - clipRoofY));
  ctx.clip();

  // Mucosal palette calibrated to portrait luminance, custom color palette & recessed depth
  const retractShade = (1 - closedTeethFactor * 0.28) * depthAmbientScale;
  const oRootRetractShade = retractShade * (1 - oTongueFlatten * 0.12);
  const tipGain = (0.96 + Math.max(upReach, curlDrive * 0.8, bladeReach * 0.45, effProt * 0.85) * 0.12) * retractShade;
  const muzzleBoost =
    (mouthStyle === 'muzzle' || mouthStyle === 'cat') && !pal.isCustomTongueColor ? 1.04 : 1.0;
  const tTipRgb = pal.tongueTip;
  const tBodyRgb = pal.tongueBody;
  const tRootRgb = pal.tongueRoot;
  const tSulcusRgb = pal.tongueSulcus;
  const tHighRgb = pal.tongueHighlight;

  const rTip = Math.min(248, Math.round(tTipRgb[0] * muzzleBoost * lumScale * tipGain));
  const gTip = Math.min(238, Math.round(tTipRgb[1] * muzzleBoost * lumScale * tipGain));
  const bTip = Math.min(240, Math.round(tTipRgb[2] * muzzleBoost * lumScale * tipGain));

  const rBody = Math.min(240, Math.round(tBodyRgb[0] * lumScale * retractShade));
  const gBody = Math.min(230, Math.round(tBodyRgb[1] * lumScale * retractShade));
  const bBody = Math.min(234, Math.round(tBodyRgb[2] * lumScale * retractShade));

  const rRoot = Math.min(210, Math.round(tRootRgb[0] * lumScale * oRootRetractShade));
  const gRoot = Math.min(198, Math.round(tRootRgb[1] * lumScale * oRootRetractShade));
  const bRoot = Math.min(204, Math.round(tRootRgb[2] * lumScale * oRootRetractShade));

  // -------------------------------------------------------------------------
  // PART 1: 舌根 (Posterior Tongue Root & Pharyngeal Base behind Sulcus Terminalis)
  // -------------------------------------------------------------------------
  const rootW = tongueW * (mouthStyle === 'beak' ? 0.94 : 1.05) * (1 - oTongueFlatten * 0.10);
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(-rootW * 0.5, floorEdgeY);
  ctx.bezierCurveTo(
    -rootW * 0.47,
    rootTopY + cavityH * 0.08,
    -rootW * 0.28 + bodyMidX * 0.5,
    rootTopY,
    bodyMidX * 0.45,
    rootTopY
  );
  ctx.bezierCurveTo(
    rootW * 0.28 + bodyMidX * 0.5,
    rootTopY,
    rootW * 0.47,
    rootTopY + cavityH * 0.08,
    rootW * 0.5,
    floorEdgeY
  );
  ctx.closePath();

  const rootGrad = ctx.createLinearGradient(0, rootTopY, 0, floorEdgeY);
  rootGrad.addColorStop(0, `rgba(${rRoot}, ${gRoot}, ${bRoot}, ${0.96 * vis})`);
  rootGrad.addColorStop(
    0.52,
    `rgba(${Math.round(rRoot * 0.68)}, ${Math.round(gRoot * 0.60)}, ${Math.round(bRoot * 0.64)}, ${0.98 * vis})`
  );
  rootGrad.addColorStop(1, `rgba(38, 9, 14, ${0.98 * vis})`);
  ctx.fillStyle = rootGrad;
  ctx.fill();

  ctx.clip();
  const rootTopShadow = ctx.createLinearGradient(0, palateY, 0, rootTopY + Math.max(4.5, cavityH * 0.22));
  rootTopShadow.addColorStop(0, `rgba(12, 2, 5, ${0.68 * vis})`);
  rootTopShadow.addColorStop(1, 'rgba(12, 2, 5, 0)');
  ctx.fillStyle = rootTopShadow;
  ctx.fillRect(-rootW * 0.56, palateY, rootW * 1.12, rootTopY - palateY + cavityH * 0.26);

  // V-shaped Sulcus Terminalis (人字界沟) + circumvallate shadow cues when mouth opens deep on A/O
  if (cavityH > 7.5 && mouthStyle !== 'beak' && tongueStyle !== 'anime-flat') {
    const vCenterY = rootTopY + Math.max(3.6, cavityH * 0.13);
    ctx.strokeStyle = `rgba(48, 12, 18, ${0.38 * vis})`;
    ctx.lineWidth = Math.max(0.95, mouthSpan * 0.013);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-rootW * 0.30 + bodyMidX * 0.3, rootTopY + Math.max(1.5, cavityH * 0.045));
    ctx.quadraticCurveTo(bodyMidX * 0.45, vCenterY, rootW * 0.30 + bodyMidX * 0.3, rootTopY + Math.max(1.5, cavityH * 0.045));
    ctx.stroke();
  }
  ctx.restore();

  // -------------------------------------------------------------------------
  // PART 1.5: 舌下口底与舌腹 (Sublingual Oral Floor, Deep Lingual Veins, Plica Fimbriata & Frenulum)
  // Exposed naturally whenever tip elevates (d/t/n/l) or curls backward (zh/ch/sh/r)
  // -------------------------------------------------------------------------
  if ((upReach > 0.26 || curlDrive > 0.18) && cavityH > 4.8 && bladeReach < 0.50) {
    const subStrength = Math.max(upReach, curlDrive * 0.96);
    const subVis = Math.min(1, (subStrength - 0.18) / 0.54) * vis;
    const subFloorY = bottomY - Math.max(0.8, cavityH * 0.075);
    const subRx = Math.max(1.8, tongueW * (0.43 - curlDrive * 0.04));
    const subRy = Math.max(1.8, cavityH * (0.16 + curlDrive * 0.08));

    // Recessed sublingual mucosal pocket beneath elevated ventral tongue
    const subGrad = ctx.createRadialGradient(
      tipMidX * 0.4,
      subFloorY,
      Math.max(0.6, subRx * 0.14),
      tipMidX * 0.4,
      subFloorY,
      Math.max(2.0, subRx * 1.08)
    );
    subGrad.addColorStop(
      0,
      `rgba(${Math.round(rRoot * 0.68)}, ${Math.round(gRoot * 0.46)}, ${Math.round(bRoot * 0.52)}, ${0.78 * subVis})`
    );
    subGrad.addColorStop(0.62, `rgba(42, 9, 15, ${0.68 * subVis})`);
    subGrad.addColorStop(1, `rgba(14, 2, 5, ${0.74 * subVis})`);
    ctx.fillStyle = subGrad;
    ctx.beginPath();
    ctx.ellipse(tipMidX * 0.4, subFloorY, subRx, subRy, 0, 0, Math.PI * 2);
    ctx.fill();

    // Lingual frenulum (舌系带) & sublingual caruncles (舌下肉阜)
    if (mouthStyle !== 'beak' && tongueStyle !== 'anime-flat' && subVis > 0.16) {
      const frenTopY = Math.max(tipApexY + 1.8, underCenterY - subRy * 0.52);
      const frenBotY = Math.min(bottomY - 0.3, subFloorY + subRy * 0.22);
      if (frenBotY - frenTopY > 1.0) {
        // Soft flanking floor recess shadows around the taut frenulum cord
        ctx.strokeStyle = `rgba(32, 6, 12, ${0.38 * subVis})`;
        ctx.lineWidth = Math.max(1.6, mouthSpan * 0.022);
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(tipMidX * 0.62, frenTopY);
        ctx.quadraticCurveTo(tipMidX * 0.44, (frenTopY + frenBotY) * 0.52, tipMidX * 0.34, frenBotY);
        ctx.stroke();

        // Taut translucent pink frenulum membrane + highlight ridge
        ctx.strokeStyle = `rgba(${Math.min(242, Math.round(rBody * 0.96))}, ${Math.min(200, Math.round(gBody * 0.72))}, ${Math.min(208, Math.round(bBody * 0.76))}, ${0.64 * subVis})`;
        ctx.lineWidth = Math.max(0.85, mouthSpan * 0.011);
        ctx.beginPath();
        ctx.moveTo(tipMidX * 0.62, frenTopY);
        ctx.quadraticCurveTo(tipMidX * 0.44, (frenTopY + frenBotY) * 0.52, tipMidX * 0.34, frenBotY);
        ctx.stroke();

        // Sublingual caruncle moisture glints near frenulum base
        if (cavityH > 7.0) {
          ctx.fillStyle = `rgba(${tHighRgb[0]}, ${tHighRgb[1]}, ${tHighRgb[2]}, ${0.26 * subVis * tc.sheenIntensity})`;
          const carR = Math.max(0.55, mouthSpan * 0.008);
          ctx.beginPath();
          ctx.arc(tipMidX * 0.34 - carR * 1.6, frenBotY - carR * 0.6, carR, 0, Math.PI * 2);
          ctx.arc(tipMidX * 0.34 + carR * 1.6, frenBotY - carR * 0.6, carR, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }
  }

  // -------------------------------------------------------------------------
  // PART 2 & 3: 统一肌性舌背与舌尖 (Continuous Muscular Dorsum + Articulated Anterior Tip)
  // Draws one continuous muscular organ (no harsh stacked oval seams) when relaxed/palatal,
  // or clearly distinguishes curled anterior rim + ventral sublingual underside when raised/curled.
  // -------------------------------------------------------------------------
  const bodyW = tongueW * (mouthStyle === 'beak' ? 0.88 : 0.96 + bladeReach * 0.05);
  const bodyBaseY =
    upReach > 0.38
      ? underCenterY
      : Math.min(floorEdgeY, Math.max(bodyCrestY + 3.0, bottomY + 1.4));
  const bodyTopY = Math.min(bodyCrestY, tipApexY + Math.max(1.5, cavityH * 0.12));

  const sharp = tc.tipSharpness;
  const effFork =
    tongueStyle === 'forked'
      ? Math.max(0.18, tc.forkDepth || 0.45)
      : tongueStyle === 'heart'
        ? Math.max(0.12, tc.forkDepth || 0.24)
        : tc.forkDepth;
  const tipWidth =
    tongueW *
    tc.tipWidthScale *
    Math.max(
      0.34,
      (tongueStyle === 'cute-round' || tongueStyle === 'heart'
        ? 0.68
        : tongueStyle === 'forked' || tongueStyle === 'pointed'
          ? 0.54
          : 0.62) *
        (1.08 - sharp * 0.34) -
        upReach * 0.08 -
        curlDrive * 0.08 -
        effProt * 0.06 +
        (1 - upReach) * 0.05
    );
  const tipDepth = Math.max(2.6, Math.min(cavityH * 0.42, mouthSpan * 0.13 * tc.lengthScale));
  const tipRearY =
    isTipRaised
      ? Math.min(bodyBaseY, tipApexY + tipDepth)
      : Math.max(bodyTopY + 1.0, tipApexY - tipDepth * 0.55);
  const tipShoulderFactor = 0.44 - sharp * 0.28;

  // Compute unified lateral silhouette bounds
  const uniHalfW = Math.max(bodyW * 0.48, tipWidth * 0.50);
  const dorsalVisibleTopY = isTipRaised ? Math.min(bodyTopY, tipApexY - sharp * 0.8) : bodyTopY;
  const dorsalVisibleBotY = isTipRaised
    ? Math.max(bodyBaseY, tipRearY)
    : Math.max(bodyBaseY, tipApexY + 1.2 + sharp * 0.9);

  // 3D Lateral & Ventral Thickness Skirt (tongueThickness) exposed beneath the forward-sloping anterior rim
  if (!isTipRaised && mouthStyle !== 'beak' && openness > 0.24 && cavityH > 4.8 && thicknessWeight > 0.14) {
    const skirtDropPx = Math.max(
      1.2,
      Math.min(cavityH * 0.16, mouthSpan * 0.044 * thicknessWeight)
    );
    const antWaistY = bodyTopY + Math.max(1.5, (dorsalVisibleBotY - bodyTopY) * 0.36);
    const antRimY = Math.min(safeClampBotY, Math.max(bodyTopY + 1.8, tipApexY + 0.6 + sharp * 0.9));
    const skirtApexY = Math.min(safeClampBotY + 0.8, Math.max(antRimY + 0.8, antRimY + skirtDropPx));
    const skirtSideW = Math.max(tipWidth * 0.50, uniHalfW * (0.90 - uGroovePinch * 0.35));
    const skirtSideY = Math.min(skirtApexY - 0.3, antWaistY + skirtDropPx * 0.45);
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(-skirtSideW + tipMidX * 0.4, antWaistY);
    ctx.bezierCurveTo(
      -skirtSideW * 0.78 + tipMidX * 0.5,
      skirtSideY,
      -tipWidth * 0.32 + tipMidX,
      skirtApexY,
      tipMidX,
      skirtApexY
    );
    ctx.bezierCurveTo(
      tipWidth * 0.32 + tipMidX,
      skirtApexY,
      skirtSideW * 0.78 + tipMidX * 0.5,
      skirtSideY,
      skirtSideW + tipMidX * 0.4,
      antWaistY
    );
    ctx.quadraticCurveTo(tipMidX * 0.5, antRimY - 1.0, -skirtSideW + tipMidX * 0.4, antWaistY);
    ctx.closePath();
    if (tongueStyle === 'anime-flat') {
      ctx.fillStyle = `rgba(${Math.round(rRoot * 0.76)}, ${Math.round(gRoot * 0.64)}, ${Math.round(bRoot * 0.70)}, ${0.96 * vis})`;
    } else {
      const skirtGrad = ctx.createLinearGradient(0, antRimY - 0.4, 0, skirtApexY + 0.4);
      skirtGrad.addColorStop(0, `rgba(${Math.round(rBody * 0.72)}, ${Math.round(gBody * 0.56)}, ${Math.round(bBody * 0.62)}, ${0.98 * vis})`);
      skirtGrad.addColorStop(1, `rgba(${Math.round(rRoot * 0.52)}, ${Math.round(gRoot * 0.40)}, ${Math.round(bRoot * 0.46)}, ${0.99 * vis})`);
      ctx.fillStyle = skirtGrad;
    }
    ctx.fill();
    ctx.restore();
  }

  // Unified Muscular Dorsum (posterior lateral shoulders sweeping organically to anterior apex)
  ctx.save();
  ctx.beginPath();
  if (mouthStyle === 'beak') {
    const beakApexY = isTipRaised ? Math.min(bodyTopY, tipApexY) : Math.max(bodyTopY, tipApexY);
    ctx.moveTo(-bodyW * 0.46, bodyBaseY);
    ctx.quadraticCurveTo(bodyMidX, beakApexY, bodyW * 0.46, bodyBaseY);
    ctx.quadraticCurveTo(bodyMidX * 0.5, underCenterY, -bodyW * 0.46, bodyBaseY);
  } else if (isTipRaised) {
    // Raised / Curled alveolar-retroflex dorsum arch behind upturned tip
    const bodyShoulderW = bodyW * (0.38 + bladeReach * 0.05 - curlDrive * 0.04);
    const bodyShoulderY = bodyTopY + cavityH * 0.04;
    ctx.moveTo(-bodyW * 0.48, bodyBaseY);
    ctx.bezierCurveTo(
      -bodyW * 0.46,
      bodyShoulderY,
      -bodyShoulderW + bodyMidX,
      bodyTopY,
      bodyMidX,
      bodyTopY
    );
    ctx.bezierCurveTo(
      bodyShoulderW + bodyMidX,
      bodyTopY,
      bodyW * 0.46,
      bodyShoulderY,
      bodyW * 0.48,
      bodyBaseY
    );
    ctx.quadraticCurveTo(bodyMidX * 0.5, underCenterY, -bodyW * 0.48, bodyBaseY);
  } else {
    // Unified organic dorsum -> lateral U-pinched margins -> forward-sloping tip (zero flat slab look!)
    const shoulderW = bodyW * (0.43 + bladeReach * 0.04 - sharp * 0.06 - uGroovePinch * 0.30);
    const shoulderY = bodyTopY + cavityH * (0.045 + (1 - effectiveLift) * 0.03) * (1 - oTongueFlatten * 0.42);
    const marginY = bodyTopY + Math.max(1.5, (dorsalVisibleBotY - bodyTopY) * 0.34);
    const waistW = uniHalfW * (0.94 - sharp * 0.16 - uGroovePinch * 0.42);
    ctx.moveTo(-bodyW * 0.48, bodyBaseY);
    ctx.bezierCurveTo(
      -bodyW * 0.46,
      shoulderY,
      -shoulderW + bodyMidX,
      bodyTopY,
      bodyMidX,
      bodyTopY
    );
    ctx.bezierCurveTo(
      shoulderW + bodyMidX,
      bodyTopY,
      bodyW * 0.46,
      shoulderY,
      bodyW * 0.48,
      bodyBaseY
    );
    // Smooth continuous sweep from right lateral margin down into anterior tip / cleft or rounded apex
    if (effFork > 0.04) {
      const forkSpan = Math.max(1.2, dorsalVisibleBotY - marginY);
      const forkCleftY = tipApexY - Math.max(0.8, forkSpan * Math.min(0.62, 0.16 + effFork * 0.44));
      const prongX = tipWidth * (0.26 - sharp * 0.06);
      ctx.quadraticCurveTo(tipWidth * 0.45 + tipMidX, tipApexY + 0.5, tipMidX + prongX, tipApexY + 1.0);
      ctx.quadraticCurveTo(tipMidX + prongX * 0.35, forkCleftY, tipMidX, forkCleftY);
      ctx.quadraticCurveTo(tipMidX - prongX * 0.35, forkCleftY, tipMidX - prongX, tipApexY + 1.0);
      ctx.quadraticCurveTo(-tipWidth * 0.45 + tipMidX, tipApexY + 0.5, -bodyW * 0.48, bodyBaseY);
    } else {
      const apexY = Math.min(safeClampBotY, Math.max(bodyTopY + 1.8, tipApexY + 0.6 + sharp * 0.9));
      ctx.bezierCurveTo(
        waistW + tipMidX * 0.5,
        Math.max(marginY, apexY - (apexY - marginY) * (0.18 + sharp * 0.22)),
        tipWidth * tipShoulderFactor + tipMidX,
        apexY,
        tipMidX,
        apexY
      );
      ctx.bezierCurveTo(
        -tipWidth * tipShoulderFactor + tipMidX,
        apexY,
        -waistW + tipMidX * 0.5,
        Math.max(marginY, apexY - (apexY - marginY) * (0.18 + sharp * 0.22)),
        -bodyW * 0.48,
        bodyBaseY
      );
    }
  }
  ctx.closePath();

  if (tongueStyle === 'anime-flat') {
    ctx.fillStyle = `rgba(${rBody}, ${gBody}, ${bBody}, ${0.98 * vis})`;
  } else {
    const bodyGrad = ctx.createLinearGradient(0, dorsalVisibleTopY, 0, dorsalVisibleBotY);
    if (isTipRaised) {
      bodyGrad.addColorStop(0, `rgba(${rBody}, ${gBody}, ${bBody}, ${0.98 * vis})`);
      bodyGrad.addColorStop(
        0.58,
        `rgba(${Math.round(rBody * 0.84)}, ${Math.round(gBody * 0.75)}, ${Math.round(bBody * 0.78)}, ${0.99 * vis})`
      );
      bodyGrad.addColorStop(
        1,
        `rgba(${Math.round(rRoot * 0.78)}, ${Math.round(gRoot * 0.70)}, ${Math.round(bRoot * 0.74)}, ${0.99 * vis})`
      );
    } else {
      // Natural depth-to-anterior shading along the spatial slope: deeper root transitioning to sunlit dorsum crest & pink tip
      bodyGrad.addColorStop(
        0,
        `rgba(${Math.round(rRoot * 0.82)}, ${Math.round(gRoot * 0.74)}, ${Math.round(bRoot * 0.78)}, ${0.99 * vis})`
      );
      bodyGrad.addColorStop(0.42, `rgba(${rBody}, ${gBody}, ${bBody}, ${0.99 * vis})`);
      bodyGrad.addColorStop(1, `rgba(${rTip}, ${gTip}, ${bTip}, ${0.99 * vis})`);
    }
    ctx.fillStyle = bodyGrad;
  }
  ctx.fill();

  ctx.save();
  ctx.clip();

  const yawInteriorShift = Math.abs(yawDeg) >= 1 ? sinYaw * bodyW * 0.14 : 0;

  if (tongueStyle !== 'anime-flat') {
    // 3D lateral lingual-margin occlusion defining soft rounded muscle borders inside buccal dark vault
    const sideShadow = ctx.createRadialGradient(
      bodyMidX * 0.5 + yawInteriorShift * 0.55,
      (dorsalVisibleTopY + dorsalVisibleBotY) * 0.48,
      Math.max(1, bodyW * 0.16),
      bodyMidX * 0.5,
      (dorsalVisibleTopY + dorsalVisibleBotY) * 0.50,
      Math.max(2, uniHalfW * 1.06)
    );
    sideShadow.addColorStop(0, 'rgba(0, 0, 0, 0)');
    sideShadow.addColorStop(0.64, `rgba(42, 8, 13, ${0.19 * vis})`);
    sideShadow.addColorStop(1, `rgba(14, 2, 5, ${0.56 * vis})`);
    ctx.fillStyle = sideShadow;
    ctx.fillRect(-uniHalfW * 1.15, dorsalVisibleTopY - 4, uniHalfW * 2.3, dorsalVisibleBotY - dorsalVisibleTopY + 10);

    // Subtle translucent subsurface scattering warmth through anterior-lateral lingual mucosa
    if (!isTipRaised && openness > 0.16) {
      const sssCenterY = dorsalVisibleTopY + (dorsalVisibleBotY - dorsalVisibleTopY) * 0.72;
      const sssR = Math.max(2, uniHalfW * 0.78);
      const sssGrad = ctx.createRadialGradient(
        tipMidX * 0.7 + yawInteriorShift * 0.35,
        sssCenterY,
        Math.max(0.5, sssR * 0.08),
        tipMidX * 0.7,
        sssCenterY,
        sssR
      );
      const sssAlpha = Math.min(0.24, (0.14 + effProt * 0.08) * retractShade * vis);
      sssGrad.addColorStop(
        0,
        `rgba(${Math.min(255, rTip + 24)}, ${Math.min(212, Math.round(gTip * 0.94 + 8))}, ${Math.min(206, Math.round(bTip * 0.84))}, ${sssAlpha.toFixed(3)})`
      );
      sssGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = sssGrad;
      ctx.fillRect(-uniHalfW * 1.1, dorsalVisibleTopY, uniHalfW * 2.2, dorsalVisibleBotY - dorsalVisibleTopY + 4);
    }

    // Dynamic U-shaped longitudinal trough / dorsolateral muscle bolster shading across spatial slope
    const troughCenterX = bodyMidX + yawInteriorShift * 0.48;
    const troughFactor = Math.max(
      oTongueFlatten * 0.90,
      finalArch * 0.86,
      smooth01(0.36, 0.86, openness) * 0.76,
      bladeReach * 0.42
    );
    if (troughFactor > 0.10 && upReach < 0.42) {
      const troughGrad = ctx.createLinearGradient(-bodyW * 0.34 + troughCenterX, 0, bodyW * 0.34 + troughCenterX, 0);
      troughGrad.addColorStop(0, 'rgba(0, 0, 0, 0)');
      troughGrad.addColorStop(0.26, `rgba(${tHighRgb[0]}, ${tHighRgb[1]}, ${tHighRgb[2]}, ${0.09 * troughFactor * tc.sheenIntensity * vis})`);
      troughGrad.addColorStop(0.5, `rgba(${tSulcusRgb[0]}, ${tSulcusRgb[1]}, ${tSulcusRgb[2]}, ${0.28 * troughFactor * Math.max(0.45, tc.sulcusDepth) * vis})`);
      troughGrad.addColorStop(0.74, `rgba(${tHighRgb[0]}, ${tHighRgb[1]}, ${tHighRgb[2]}, ${0.08 * troughFactor * tc.sheenIntensity * vis})`);
      troughGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = troughGrad;
      ctx.fillRect(-bodyW * 0.36 + troughCenterX, dorsalVisibleTopY, bodyW * 0.72, dorsalVisibleBotY - dorsalVisibleTopY + 2);
    }

    // Organic zero-allocation velvety filiform & scattered fungiform mucosal micro-texture across anterior 2/3 dorsum
    if (
      (tongueStyle === 'anatomical' || tongueStyle === 'cute-round') &&
      !isTipRaised &&
      cavityH > 6.8 &&
      openness > 0.16
    ) {
      const pSpanY = Math.max(2.0, dorsalVisibleBotY - bodyTopY - 2.0);
      const pStartY = bodyTopY + pSpanY * 0.18;
      const baseDotR = Math.max(0.32, Math.min(0.82, mouthSpan * 0.0056));
      const papAlpha = (tongueStyle === 'anatomical' ? 0.13 : 0.085) * vis * retractShade;
      const sampleCount = tongueStyle === 'anatomical' ? 24 : 14;
      for (let i = 0; i < sampleCount; i++) {
        // Deterministic integer hash mix (zero heap allocations)
        const h1 = (((i + 1) * 2654435761) >>> 0) / 4294967296;
        const h2 = (((i * 7 + 3) * 2246822519) >>> 0) / 4294967296;
        const h3 = (((i * 13 + 11) * 3266489917) >>> 0) / 4294967296;
        // Concentrate lightly along lateral cushions & anterior 2/3, avoiding exact deep midline sulcus
        const rawU = h1 * 2 - 1;
        const sideSignU = rawU >= 0 ? 1 : -1;
        const uMag = 0.09 + Math.abs(rawU) * 0.66;
        const vFrac = Math.pow(h2, 0.85);
        const taperW = bodyW * (0.44 - vFrac * 0.11);
        const px = troughCenterX * (1 - vFrac * 0.35) + tipMidX * (vFrac * 0.35) + sideSignU * uMag * taperW;
        const py = pStartY + vFrac * pSpanY * 0.72;
        const dotR = baseDotR * (0.52 + 0.68 * h3);
        const isFungiform = h3 > 0.56;
        ctx.fillStyle = isFungiform
          ? `rgba(${Math.min(255, tHighRgb[0] + 8)}, ${Math.min(242, tHighRgb[1])}, ${Math.min(242, tHighRgb[2])}, ${(papAlpha * (0.55 + 0.45 * h3)).toFixed(3)})`
          : `rgba(${tSulcusRgb[0]}, ${tSulcusRgb[1]}, ${tSulcusRgb[2]}, ${(papAlpha * (0.55 + 0.55 * (1 - h3))).toFixed(3)})`;
        ctx.beginPath();
        ctx.ellipse(px, py, dotR, dotR * (0.72 + 0.35 * h1), (h1 - 0.5) * 0.6, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  // Curved upper-dental / palatal horseshoe ambient occlusion over upper dorsum & lateral buccal margins
  if (tongueStyle === 'anime-flat') {
    const palateShadowH = Math.max(2.4, Math.min(7.0, cavityH * 0.16));
    const palateOcclusion = ctx.createLinearGradient(0, dorsalVisibleTopY - 0.5, 0, dorsalVisibleTopY + palateShadowH);
    palateOcclusion.addColorStop(0, `rgba(14, 2, 5, ${(0.44 + closedTeethFactor * 0.22) * vis})`);
    palateOcclusion.addColorStop(1, 'rgba(14, 2, 5, 0)');
    ctx.fillStyle = palateOcclusion;
    ctx.fillRect(-uniHalfW * 1.15, dorsalVisibleTopY - 1, uniHalfW * 2.3, palateShadowH + 1);
  } else {
    const palateShadowH = Math.max(3.0, Math.min(9.5, cavityH * 0.29));
    const archTopY = dorsalVisibleTopY + palateShadowH * 0.28;
    const archDepth = palateShadowH * 0.85;
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(-uniHalfW * 1.18, dorsalVisibleTopY - 2);
    ctx.lineTo(uniHalfW * 1.18, dorsalVisibleTopY - 2);
    ctx.lineTo(uniHalfW * 1.18, archTopY + archDepth * 0.95);
    ctx.quadraticCurveTo(bodyMidX * 0.45, archTopY - archDepth * 0.15, -uniHalfW * 1.18, archTopY + archDepth * 0.95);
    ctx.closePath();
    const archGrad = ctx.createLinearGradient(0, dorsalVisibleTopY - 1, 0, dorsalVisibleTopY + palateShadowH + 1.5);
    archGrad.addColorStop(0, `rgba(12, 2, 4, ${(0.54 + closedTeethFactor * 0.22) * vis})`);
    archGrad.addColorStop(0.65, `rgba(16, 3, 6, ${(0.22 + closedTeethFactor * 0.12) * vis})`);
    archGrad.addColorStop(1, 'rgba(16, 3, 6, 0)');
    ctx.fillStyle = archGrad;
    ctx.fill();
    ctx.restore();
  }

  // Lower-incisor lingual contact ambient shadow when tongue rests behind lower dental arch
  if (mouthStyle === 'lips' && !isTipRaised && dorsalVisibleBotY > lowerTeethCrownY - 1.0) {
    const lingH = Math.max(2.0, Math.min(5.5, bottomY - lowerTeethCrownY + 2.5));
    const lingShadow = ctx.createLinearGradient(0, dorsalVisibleBotY - lingH, 0, dorsalVisibleBotY + 1.0);
    lingShadow.addColorStop(0, 'rgba(20, 4, 8, 0)');
    lingShadow.addColorStop(1, `rgba(22, 4, 8, ${0.38 * vis})`);
    ctx.fillStyle = lingShadow;
    ctx.fillRect(-uniHalfW * 1.12, dorsalVisibleBotY - lingH, uniHalfW * 2.24, lingH + 1.5);
  }

  // Median Lingual Sulcus (舌中沟) + Curvature-Tracking Dorsolateral Salivary Sheen & Specular Glints
  if (curlDrive < 0.45 && mouthStyle !== 'beak') {
    const sulcusAlpha =
      (tongueStyle === 'anime-flat' ? 0.20 : 0.32) * tc.sulcusDepth * (1 - curlDrive * 1.6) * vis;
    const sulcusStartX = bodyMidX + yawInteriorShift * 0.55;
    if (sulcusAlpha > 0.01) {
      const sTopY = bodyTopY + cavityH * 0.05;
      const sBotY = isTipRaised
        ? Math.min(bottomY - 0.8, bodyBaseY - 1.2)
        : Math.min(bottomY - 0.6, tipApexY - 1.7);
      if (sBotY > sTopY + 1.5) {
        const sulcusCtrlX = sulcusStartX * 0.68 + tipMidX * 0.32;
        const sulcusEndX = tipMidX * 0.78 + yawInteriorShift * 0.18;
        if (tongueStyle !== 'anime-flat') {
          // Soft concave trough ambient shadow beneath central sulcus
          ctx.strokeStyle = `rgba(${tSulcusRgb[0]}, ${tSulcusRgb[1]}, ${tSulcusRgb[2]}, ${(sulcusAlpha * 0.38).toFixed(3)})`;
          ctx.lineWidth = Math.max(1.8, mouthSpan * 0.036 * Math.min(1.4, 0.75 + tc.sulcusDepth * 0.25));
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(sulcusStartX, sTopY);
          ctx.quadraticCurveTo(sulcusCtrlX, (sTopY + sBotY) * 0.5, sulcusEndX, sBotY);
          ctx.stroke();
        }
        const sulcusGrad = ctx.createLinearGradient(0, sTopY, 0, sBotY);
        sulcusGrad.addColorStop(0, `rgba(${tSulcusRgb[0]}, ${tSulcusRgb[1]}, ${tSulcusRgb[2]}, ${Math.min(0.85, sulcusAlpha * 0.72)})`);
        sulcusGrad.addColorStop(0.45, `rgba(${tSulcusRgb[0]}, ${tSulcusRgb[1]}, ${tSulcusRgb[2]}, ${Math.min(0.88, sulcusAlpha)})`);
        sulcusGrad.addColorStop(1, `rgba(${tSulcusRgb[0]}, ${tSulcusRgb[1]}, ${tSulcusRgb[2]}, ${Math.min(0.85, sulcusAlpha * 0.16)})`);
        ctx.strokeStyle = sulcusGrad;
        ctx.lineWidth = Math.max(0.85, mouthSpan * 0.012 * Math.min(1.4, 0.75 + tc.sulcusDepth * 0.25));
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(sulcusStartX, sTopY);
        ctx.quadraticCurveTo(sulcusCtrlX, (sTopY + sBotY) * 0.5, sulcusEndX, sBotY);
        ctx.stroke();
      }
    }

    // Curvature-tracking bilateral wet salivary sheen ribbons along the dorsolateral muscle cushions
    const sheenAlpha =
      (tongueStyle === 'cute-round' ? 0.19 : tongueStyle === 'anime-flat' ? 0.15 : 0.11 + bladeReach * 0.06) *
      tc.sheenIntensity *
      retractShade *
      vis;
    if (sheenAlpha > 0.008) {
      const ribbonY0 = bodyTopY + Math.max(1.5, cavityH * 0.11);
      const ribbonY1 = isTipRaised
        ? Math.min(bodyBaseY - 1.0, ribbonY0 + Math.max(2.0, cavityH * 0.16))
        : Math.max(ribbonY0 + 1.8, tipApexY - Math.max(1.4, cavityH * 0.07));
      const rxOff = bodyW * (tongueStyle === 'cute-round' ? 0.16 : 0.19);
      const sheenCenter = bodyMidX + yawInteriorShift * 0.42;
      if (tongueStyle === 'anime-flat' || tongueStyle === 'cute-round') {
        ctx.fillStyle = `rgba(${tHighRgb[0]}, ${tHighRgb[1]}, ${tHighRgb[2]}, ${Math.min(0.75, sheenAlpha)})`;
        ctx.beginPath();
        ctx.ellipse(-rxOff * 0.8 + sheenCenter, ribbonY0 + 1.2, Math.max(1.0, bodyW * 0.14), Math.max(0.8, cavityH * 0.045), -0.16, 0, Math.PI * 2);
        ctx.ellipse(rxOff * 0.8 + sheenCenter, ribbonY0 + 1.2, Math.max(1.0, bodyW * 0.14), Math.max(0.8, cavityH * 0.045), 0.16, 0, Math.PI * 2);
        ctx.fill();
      } else {
        // Broken asymmetrical wet salivary highlight patches (key light upper-left + soft right bounce + wet micro-glints)
        const midSheenY = (ribbonY0 + ribbonY1) * 0.5;
        ctx.lineCap = 'round';
        ctx.strokeStyle = `rgba(${tHighRgb[0]}, ${tHighRgb[1]}, ${tHighRgb[2]}, ${Math.min(0.46, sheenAlpha * 1.12).toFixed(3)})`;
        ctx.lineWidth = Math.max(1.1, bodyW * 0.072);
        ctx.beginPath();
        ctx.moveTo(-rxOff * 0.96 + sheenCenter, ribbonY0 + 0.4);
        ctx.quadraticCurveTo(-rxOff * 0.88 + sheenCenter * 0.65, midSheenY, -tipWidth * 0.18 + tipMidX, ribbonY1 - 0.5);
        ctx.stroke();

        ctx.strokeStyle = `rgba(${tHighRgb[0]}, ${tHighRgb[1]}, ${tHighRgb[2]}, ${Math.min(0.36, sheenAlpha * 0.82).toFixed(3)})`;
        ctx.lineWidth = Math.max(0.9, bodyW * 0.052);
        ctx.beginPath();
        ctx.moveTo(rxOff * 0.92 + sheenCenter, ribbonY0 + 0.9);
        ctx.quadraticCurveTo(rxOff * 0.84 + sheenCenter * 0.65, midSheenY * 0.52 + ribbonY1 * 0.48, tipWidth * 0.16 + tipMidX, ribbonY1 - 0.9);
        ctx.stroke();

        // Crisp localized wet mucosal micro-glints catching overhead key light
        if (cavityH > 6.5) {
          const glintAlpha = Math.min(0.48, sheenAlpha * 1.65);
          ctx.fillStyle = `rgba(255, 245, 246, ${glintAlpha.toFixed(3)})`;
          ctx.beginPath();
          ctx.ellipse(
            -rxOff * 0.72 + sheenCenter + rawNoiseX * 0.25,
            ribbonY0 + (ribbonY1 - ribbonY0) * 0.42,
            Math.max(0.65, bodyW * 0.048),
            Math.max(0.45, cavityH * 0.024),
            -0.38,
            0,
            Math.PI * 2
          );
          ctx.ellipse(
            rxOff * 0.65 + sheenCenter + rawNoiseX * 0.18,
            ribbonY0 + (ribbonY1 - ribbonY0) * 0.58,
            Math.max(0.55, bodyW * 0.036),
            Math.max(0.4, cavityH * 0.019),
            0.34,
            0,
            Math.PI * 2
          );
          ctx.fill();
        }
      }
    }
  }

  // Feline / beast staggered directional filiform spines across dorsum when cat-rough style is selected
  if (tongueStyle === 'cat-rough' && cavityH > 6.0 && openness > 0.15) {
    ctx.strokeStyle = `rgba(${tSulcusRgb[0]}, ${tSulcusRgb[1]}, ${tSulcusRgb[2]}, ${(0.30 * vis).toFixed(3)})`;
    ctx.lineCap = 'round';
    ctx.lineWidth = Math.max(0.65, Math.min(1.25, mouthSpan * 0.0085));
    const pStartY = bodyTopY + cavityH * 0.15;
    const pSpanY = Math.max(2, dorsalVisibleBotY - pStartY - 1.6);
    const spineH = Math.max(0.9, Math.min(2.1, cavityH * 0.055));
    const catCenter = bodyMidX + yawInteriorShift * 0.4;
    ctx.beginPath();
    for (let i = 0; i < 20; i++) {
      const h1 = (((i + 5) * 2654435761) >>> 0) / 4294967296;
      const h2 = (((i * 11 + 2) * 2246822519) >>> 0) / 4294967296;
      const uNorm = (h1 * 2 - 1) * 0.72;
      const vNorm = h2 * 0.78;
      const px = catCenter + uNorm * bodyW * 0.40;
      const py = pStartY + vNorm * pSpanY;
      ctx.moveTo(px - uNorm * 0.35, py);
      ctx.lineTo(px, py - spineH);
    }
    ctx.stroke();
  }

  // Soft blade overhang occlusion & resting tip highlight when in unified posture
  if (!isTipRaised) {
    if (bladeReach > 0.2) {
      const bladeAlpha = Math.min(1, bladeReach / 0.65) * vis;
      const bladeGrad = ctx.createLinearGradient(0, tipApexY - 3, 0, tipApexY + 2.2);
      bladeGrad.addColorStop(0, `rgba(20, 4, 8, ${0.30 * bladeAlpha})`);
      bladeGrad.addColorStop(1, 'rgba(20, 4, 8, 0)');
      ctx.fillStyle = bladeGrad;
      ctx.fillRect(-tipWidth * 0.6 + tipMidX, tipApexY - 3, tipWidth * 1.2, 5.2);
    }

    const tipSheenAlpha =
      ((tongueStyle === 'cute-round' || tongueStyle === 'anime-flat' || tongueStyle === 'heart' ? 0.22 : 0.14) +
        effProt * 0.06) *
      tc.sheenIntensity *
      retractShade *
      vis;
    if (tipSheenAlpha > 0.008) {
      ctx.fillStyle = `rgba(${tHighRgb[0]}, ${tHighRgb[1]}, ${tHighRgb[2]}, ${Math.min(0.75, tipSheenAlpha)})`;
      ctx.beginPath();
      ctx.ellipse(
        -tipWidth * 0.06 + tipMidX + yawInteriorShift * 0.22,
        tipApexY - Math.max(1.1, cavityH * 0.05),
        Math.max(1.0, tipWidth * (tongueStyle === 'cute-round' ? 0.24 : 0.18)),
        Math.max(0.75, Math.min(2.0, cavityH * 0.042)),
        -0.08,
        0,
        Math.PI * 2
      );
      ctx.fill();
      if (tongueStyle !== 'anime-flat' && tongueStyle !== 'cute-round' && cavityH > 6.5) {
        ctx.fillStyle = `rgba(255, 246, 247, ${Math.min(0.45, tipSheenAlpha * 1.9).toFixed(3)})`;
        ctx.beginPath();
        ctx.ellipse(
          -tipWidth * 0.10 + tipMidX + yawInteriorShift * 0.22,
          tipApexY - Math.max(1.2, cavityH * 0.052),
          Math.max(0.55, tipWidth * 0.07),
          Math.max(0.38, cavityH * 0.017),
          -0.12,
          0,
          Math.PI * 2
        );
        ctx.fill();
      }
    }

    // Soft peripheral muscular edge definition (bold outline for anime-flat, gentle ambient rim for realistic)
    ctx.strokeStyle = `rgba(${tSulcusRgb[0]}, ${tSulcusRgb[1]}, ${tSulcusRgb[2]}, ${
      ((tongueStyle === 'anime-flat' ? 0.56 : 0.13) * vis).toFixed(3)
    })`;
    ctx.lineWidth = tongueStyle === 'anime-flat' ? 1.1 : 0.72;
    ctx.stroke();
  }

  ctx.restore();
  ctx.restore();

  // -------------------------------------------------------------------------
  // PART 3 (Raised / Curled Mode Only): Upturned Anterior Blade + Ventral Sublingual Anatomy
  // Drawn ONLY when tongue lifts/curls so ventral veins, plica fimbriata, and rolled edge appear authentically
  // -------------------------------------------------------------------------
  if (isTipRaised) {
    ctx.save();
    ctx.beginPath();
    if (effFork > 0.04) {
      const forkCleftY = tipApexY + Math.max(1.0, (tipRearY - tipApexY) * Math.min(0.68, 0.18 + effFork * 0.48));
      const prongX = tipWidth * (0.26 - sharp * 0.06);
      ctx.moveTo(-tipWidth * 0.48, tipRearY);
      ctx.quadraticCurveTo(-tipWidth * (0.40 - sharp * 0.08) + tipMidX, tipApexY + 1.0, tipMidX - prongX, tipApexY - 0.5);
      ctx.quadraticCurveTo(tipMidX - prongX * 0.35, forkCleftY, tipMidX, forkCleftY);
      ctx.quadraticCurveTo(tipMidX + prongX * 0.35, forkCleftY, tipMidX + prongX, tipApexY - 0.5);
      ctx.quadraticCurveTo(tipWidth * (0.40 - sharp * 0.08) + tipMidX, tipApexY + 1.0, tipWidth * 0.48, tipRearY);
      ctx.quadraticCurveTo(tipMidX * 0.4, Math.min(underCenterY, tipRearY + 1.5), -tipWidth * 0.48, tipRearY);
    } else {
      ctx.moveTo(-tipWidth * 0.52, tipRearY);
      ctx.bezierCurveTo(
        -tipWidth * (0.5 - sharp * 0.12),
        tipApexY + (tipRearY - tipApexY) * (0.18 + sharp * 0.22),
        -tipWidth * tipShoulderFactor + tipMidX,
        tipApexY,
        tipMidX,
        tipApexY - sharp * 0.8
      );
      ctx.bezierCurveTo(
        tipWidth * tipShoulderFactor + tipMidX,
        tipApexY,
        tipWidth * (0.5 - sharp * 0.12),
        tipApexY + (tipRearY - tipApexY) * (0.18 + sharp * 0.22),
        tipWidth * 0.52,
        tipRearY
      );
      ctx.quadraticCurveTo(tipMidX * 0.4, Math.min(underCenterY, tipRearY + 1.5), -tipWidth * 0.52, tipRearY);
    }
    ctx.closePath();

    if (tongueStyle === 'anime-flat') {
      ctx.fillStyle = `rgba(${rTip}, ${gTip}, ${bTip}, ${0.98 * vis})`;
    } else {
      const tipGrad = ctx.createLinearGradient(0, tipApexY, 0, Math.max(tipApexY + 1, tipRearY) + 1);
      tipGrad.addColorStop(0, `rgba(${rTip}, ${gTip}, ${bTip}, ${0.98 * vis})`);
      tipGrad.addColorStop(0.54, `rgba(${rBody}, ${gBody}, ${bBody}, ${0.94 * vis})`);
      tipGrad.addColorStop(
        0.84,
        `rgba(${Math.round(rBody * 0.82)}, ${Math.round(gBody * 0.70)}, ${Math.round(bBody * 0.75)}, ${0.58 * vis})`
      );
      // Fade cleanly to 0 at posterior merge boundary so Part 3 blends seamlessly into Part 2 dorsum
      tipGrad.addColorStop(
        1,
        `rgba(${Math.round(rBody * 0.80)}, ${Math.round(gBody * 0.68)}, ${Math.round(bBody * 0.73)}, 0)`
      );
      ctx.fillStyle = tipGrad;
    }
    ctx.fill();

    ctx.save();
    ctx.clip();

    if (mouthStyle !== 'beak' && curlDrive > 0.20 && cavityH > 5.2) {
      const curlAlpha = Math.min(1, (curlDrive - 0.20) / 0.50) * vis;
      const underH = Math.max(2.2, Math.min(cavityH * 0.32, (underCenterY - tipApexY) * (0.52 + 0.22 * thicknessWeight)));
      const underMidY = tipApexY + underH * 0.80;

      // Sublingual ventral concave shadow with feathered radial falloff
      const ventGrad = ctx.createRadialGradient(
        tipMidX * 0.6 + yawInteriorShift * 0.25,
        underMidY,
        Math.max(0.4, tipWidth * 0.08),
        tipMidX * 0.6,
        underMidY,
        Math.max(1.4, tipWidth * 0.42)
      );
      ventGrad.addColorStop(0, `rgba(70, 18, 30, ${(0.56 * curlAlpha).toFixed(3)})`);
      ventGrad.addColorStop(0.68, `rgba(88, 26, 38, ${(0.34 * curlAlpha).toFixed(3)})`);
      ventGrad.addColorStop(1, 'rgba(88, 26, 38, 0)');
      ctx.fillStyle = ventGrad;
      ctx.beginPath();
      ctx.ellipse(
        tipMidX * 0.6,
        underMidY,
        Math.max(1.2, tipWidth * 0.40),
        Math.max(1.0, underH * 0.68),
        0,
        0,
        Math.PI * 2
      );
      ctx.fill();

      if (tongueStyle !== 'anime-flat') {
        // Bilateral Deep Lingual Veins (舌下深静脉 — soft bluish-plum vascular hints under ventral mucosa)
        if (cavityH > 6.5) {
          ctx.strokeStyle = `rgba(116, 72, 118, ${0.38 * curlAlpha})`;
          ctx.lineWidth = Math.max(0.75, mouthSpan * 0.011);
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(-tipWidth * 0.14 + tipMidX * 0.6, underMidY + underH * 0.45);
          ctx.quadraticCurveTo(-tipWidth * 0.18 + tipMidX * 0.8, underMidY, -tipWidth * 0.08 + tipMidX, tipApexY + 2.2);
          ctx.moveTo(tipWidth * 0.14 + tipMidX * 0.6, underMidY + underH * 0.45);
          ctx.quadraticCurveTo(tipWidth * 0.18 + tipMidX * 0.8, underMidY, tipWidth * 0.08 + tipMidX, tipApexY + 2.2);
          ctx.stroke();

          // Plica fimbriata (伞襞黏膜浅折纹) flanking deep lingual veins
          ctx.strokeStyle = `rgba(${Math.min(238, rTip)}, ${Math.min(190, gTip)}, ${Math.min(198, bTip)}, ${0.28 * curlAlpha})`;
          ctx.lineWidth = Math.max(0.6, mouthSpan * 0.007);
          ctx.beginPath();
          ctx.moveTo(-tipWidth * 0.26 + tipMidX * 0.6, underMidY + underH * 0.32);
          ctx.quadraticCurveTo(-tipWidth * 0.28 + tipMidX * 0.8, underMidY - underH * 0.08, -tipWidth * 0.16 + tipMidX, tipApexY + 2.5);
          ctx.moveTo(tipWidth * 0.26 + tipMidX * 0.6, underMidY + underH * 0.32);
          ctx.quadraticCurveTo(tipWidth * 0.28 + tipMidX * 0.8, underMidY - underH * 0.08, tipWidth * 0.16 + tipMidX, tipApexY + 2.5);
          ctx.stroke();
        }

        // Midline ventral frenular crest merging down toward floor
        ctx.strokeStyle = `rgba(196, 112, 126, ${0.56 * curlAlpha})`;
        ctx.lineWidth = Math.max(0.95, mouthSpan * 0.012);
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(tipMidX, tipApexY + 2.0);
        ctx.lineTo(tipMidX * 0.38, Math.min(underCenterY - 0.3, underMidY + underH * 0.78));
        ctx.stroke();
      }

      // Upturned muscular tip lip-roll meniscus catching wet overhead highlight
      ctx.strokeStyle = `rgba(${tHighRgb[0]}, ${tHighRgb[1]}, ${tHighRgb[2]}, ${Math.min(0.68, 0.42 * curlAlpha * tc.sheenIntensity)})`;
      ctx.lineWidth = Math.max(1.1, mouthSpan * 0.014);
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-tipWidth * 0.29 + tipMidX, tipApexY + 1.7);
      ctx.quadraticCurveTo(tipMidX, tipApexY + 0.35, tipWidth * 0.29 + tipMidX, tipApexY + 1.7);
      ctx.stroke();
    }

    if (upReach > 0.40) {
      const contactAlpha = Math.min(0.38, (upReach - 0.40) * 0.60) * vis;
      const palContactGrad = ctx.createLinearGradient(0, tipApexY - 0.6, 0, tipApexY + 2.4);
      palContactGrad.addColorStop(0, `rgba(18, 3, 6, ${contactAlpha})`);
      palContactGrad.addColorStop(1, 'rgba(18, 3, 6, 0)');
      ctx.fillStyle = palContactGrad;
      ctx.fillRect(-tipWidth * 0.6 + tipMidX, tipApexY - 0.6, tipWidth * 1.2, 3.0);
    }

    const tipSheenAlpha =
      ((tongueStyle === 'cute-round' || tongueStyle === 'anime-flat' || tongueStyle === 'heart' ? 0.22 : 0.14) +
        effectiveLift * 0.06 +
        effProt * 0.05) *
      tc.sheenIntensity *
      retractShade *
      vis;
    if (tipSheenAlpha > 0.008) {
      ctx.fillStyle = `rgba(${tHighRgb[0]}, ${tHighRgb[1]}, ${tHighRgb[2]}, ${Math.min(0.75, tipSheenAlpha)})`;
      ctx.beginPath();
      ctx.ellipse(
        -tipWidth * 0.05 + tipMidX + yawInteriorShift * 0.20,
        tipApexY + Math.max(1.3, cavityH * 0.075),
        Math.max(1.0, tipWidth * (tongueStyle === 'cute-round' ? 0.25 : 0.18)),
        Math.max(0.75, Math.min(2.1, cavityH * 0.044)),
        -0.08,
        0,
        Math.PI * 2
      );
      ctx.fill();
      if (tongueStyle !== 'anime-flat' && tongueStyle !== 'cute-round' && cavityH > 6.5) {
        ctx.fillStyle = `rgba(255, 246, 247, ${Math.min(0.46, tipSheenAlpha * 1.9).toFixed(3)})`;
        ctx.beginPath();
        ctx.ellipse(
          -tipWidth * 0.10 + tipMidX + yawInteriorShift * 0.20,
          tipApexY + Math.max(1.1, cavityH * 0.068),
          Math.max(0.55, tipWidth * 0.072),
          Math.max(0.38, cavityH * 0.018),
          -0.12,
          0,
          Math.PI * 2
        );
        ctx.fill();
      }
    }

    ctx.restore();

    // Open perimeter rim stroke (never stroke across tipRearY so raised tip blends seamlessly into dorsum)
    ctx.strokeStyle = `rgba(${tSulcusRgb[0]}, ${tSulcusRgb[1]}, ${tSulcusRgb[2]}, ${
      ((tongueStyle === 'anime-flat' ? 0.56 : 0.16) * vis).toFixed(3)
    })`;
    ctx.lineWidth = tongueStyle === 'anime-flat' ? 1.1 : 0.78;
    ctx.lineCap = 'round';
    ctx.beginPath();
    if (effFork > 0.04) {
      const forkCleftY = tipApexY + Math.max(1.0, (tipRearY - tipApexY) * Math.min(0.68, 0.18 + effFork * 0.48));
      const prongX = tipWidth * (0.26 - sharp * 0.06);
      ctx.moveTo(-tipWidth * 0.48, tipRearY);
      ctx.quadraticCurveTo(-tipWidth * (0.40 - sharp * 0.08) + tipMidX, tipApexY + 1.0, tipMidX - prongX, tipApexY - 0.5);
      ctx.quadraticCurveTo(tipMidX - prongX * 0.35, forkCleftY, tipMidX, forkCleftY);
      ctx.quadraticCurveTo(tipMidX + prongX * 0.35, forkCleftY, tipMidX + prongX, tipApexY - 0.5);
      ctx.quadraticCurveTo(tipWidth * (0.40 - sharp * 0.08) + tipMidX, tipApexY + 1.0, tipWidth * 0.48, tipRearY);
    } else {
      ctx.moveTo(-tipWidth * 0.52, tipRearY);
      ctx.bezierCurveTo(
        -tipWidth * (0.5 - sharp * 0.12),
        tipApexY + (tipRearY - tipApexY) * (0.18 + sharp * 0.22),
        -tipWidth * tipShoulderFactor + tipMidX,
        tipApexY,
        tipMidX,
        tipApexY - sharp * 0.8
      );
      ctx.bezierCurveTo(
        tipWidth * tipShoulderFactor + tipMidX,
        tipApexY,
        tipWidth * (0.5 - sharp * 0.12),
        tipApexY + (tipRearY - tipApexY) * (0.18 + sharp * 0.22),
        tipWidth * 0.52,
        tipRearY
      );
    }
    ctx.stroke();

    ctx.restore();
  }
  ctx.restore();
}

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
