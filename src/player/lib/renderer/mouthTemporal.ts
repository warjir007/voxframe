// Cheek soft-tissue step and mouth temporal predictor.
// Split verbatim from mouth.ts (behaviour-preserving modularization).
import { TEMPORAL_BUF_CAP, TEMPORAL_CHANNELS, _cheekSoftOut, smoothstep } from './math';
import { MouthTemporalBuffer } from './types';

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

/**
 * 横纵肌肉关联敏感度 factors. Sensitivity 1.00 is the gentle natural档:
 * cross-axis coupling amplitude 0.65x and soft-tissue rates 0.72x of the
 * previous behaviour (tau ~1.39x longer), so spread/roundness no longer
 * yank the corners, cheeks and nasolabial folds vertically in one step.
 * 0 disables cross-axis coupling (primary lip/jaw motion unchanged);
 * 2.00 is stronger (1.30x) and slightly faster (1.12x) than before.
 */
export function muscleCouplingFactors(sensitivity: number | undefined): {
  sensitivity: number;
  gain: number;
  rateScale: number;
  tauScale: number;
} {
  const s = Number.isFinite(sensitivity)
    ? Math.max(0, Math.min(2, sensitivity as number))
    : 1;
  const rateScale = 0.5 + 0.13 * s + 0.09 * s * s;
  return { sensitivity: s, gain: 0.65 * s, rateScale, tauScale: 1 / rateScale };
}

/**
 * 嘴角内拉肌肉强度 factors. Controls how strongly narrowing mouth corners
 * pull surrounding side cheek muscles toward the mouth midpoint during speech.
 * 0.00 = lock cheeks outside the immediate anti-fold corner rim (inwardCheekScale = 0).
 * 1.00 = gentle realistic modiolus falloff (default; inwardCheekScale = 0.5).
 * 2.00 = full legacy wide pull across the cheeks (inwardCheekScale = 1.0).
 */
export function cornerMusclePullFactors(pull: number | undefined): {
  pull: number;
  inwardCheekScale: number;
} {
  const p = Number.isFinite(pull)
    ? Math.max(0, Math.min(2, pull as number))
    : 1;
  return { pull: p, inwardCheekScale: p * 0.5 };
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
  rawSmileGate: number,
  muscleSensitivity = 1
): typeof _cheekSoftOut {
  const rateScale = muscleCouplingFactors(muscleSensitivity).rateScale;
  const buf = getOrCreateTemporalBuffer(ctx);
  const dt = timeSec - buf.lastCheekTimeSec;
  if (!isLive || editingAnchors || buf.lastCheekTimeSec < 0 || dt < 0 || dt > 0.8) {
    const prevOpen = buf.cheekOpen;
    const prevSpread = buf.cheekSpread;
    const prevRound = buf.cheekRound;
    const prevLift = buf.cheekCornerLift;
    const prevPress = buf.cheekLabioPress;
    const prevSmile = buf.cheekSmileGate;
    const hadPrevTime = buf.lastCheekTimeSec >= 0;
    buf.lastCheekTimeSec = timeSec;
    const hasPrev = hadPrevTime && dt >= 0 && dt <= 1.5;
    const a = hasPrev ? 1 - Math.exp(-dt * 22.0 * rateScale) : 1;
    buf.cheekOpen = prevOpen + (rawOpenness - prevOpen) * a;
    buf.cheekSpread = prevSpread + (rawSpread - prevSpread) * a;
    buf.cheekRound = prevRound + (rawRoundness - prevRound) * a;
    buf.cheekCornerLift = prevLift + (rawCornerLift - prevLift) * a;
    buf.cheekLabioPress = prevPress + (rawLabioPress - prevPress) * a;
    buf.cheekSmileGate = prevSmile + (rawSmileGate - prevSmile) * a;
  } else if (dt >= 0.0005) {
    buf.lastCheekTimeSec = timeSec;
    const dampAsym = (cur: number, tgt: number, kAttack: number, kRelease: number): number => {
      const k = Math.abs(tgt) >= Math.abs(cur) ? kAttack : kRelease;
      return cur + (tgt - cur) * (1 - Math.exp(-k * dt));
    };
    // Viscoelastic soft-tissue inertia (~55-120ms) prevents cheek vibration while keeping cheeks & lateral jaw coupled to mandible motion
    buf.cheekOpen = dampAsym(buf.cheekOpen, rawOpenness, 18.5 * rateScale, 11.5 * rateScale);
    buf.cheekSpread = dampAsym(buf.cheekSpread, rawSpread, 11.8 * rateScale, 8.6 * rateScale);
    buf.cheekRound = dampAsym(buf.cheekRound, rawRoundness, 12.8 * rateScale, 9.0 * rateScale);
    buf.cheekCornerLift = dampAsym(buf.cheekCornerLift, rawCornerLift, 11.2 * rateScale, 8.2 * rateScale);
    buf.cheekLabioPress = dampAsym(buf.cheekLabioPress, rawLabioPress, 16.0 * rateScale, 10.5 * rateScale);
    buf.cheekSmileGate = dampAsym(buf.cheekSmileGate, rawSmileGate, 9.2 * rateScale, 6.8 * rateScale);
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
    dt > 0.8 ||
    (safeDamp <= 0.02 && safeResp >= 2.3)
  ) {
    const canSmoothTongue =
      isLive && buf.count > 0 && dt > 0.0005 && dt <= 0.8 && safeTongueSmooth > 0.03;
    const p0 = buf.filtered[0];
    const p1 = buf.filtered[1];
    const p2 = buf.filtered[2];
    const p3 = buf.filtered[3];
    const p4 = buf.filtered[4];
    const p5 = buf.filtered[5];
    const p6 = buf.filtered[6];
    const p7 = buf.filtered[7];
    const p8 = buf.filtered[8];
    const hasPrev = buf.count > 0 && dt >= 0 && dt <= 1.5;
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
    if (isPrecomputedTimeline || temporalFilterApplied) {
      // Upstream already applied One-Euro/timeline shaping: pass lip/jaw channels through with zero extra phase lag
      buf.filtered[0] = rawOpenness;
      buf.filtered[1] = rawSpread;
      buf.filtered[2] = rawRoundness;
      buf.filtered[3] = rawLipPress;
      buf.filtered[4] = rawLabiodental;
      buf.filtered[5] = rawTongueLift;
      buf.filtered[6] = rawTongueCurl;
      buf.filtered[7] = rawTongueBlade;
      buf.filtered[8] = rawTongueProtrusion;
    } else if (hasPrev && dt <= 1.0) {
      const alpha = 1 - Math.exp(-dt * 26.0);
      buf.filtered[0] = p0 + (rawOpenness - p0) * alpha;
      buf.filtered[1] = p1 + (rawSpread - p1) * alpha;
      buf.filtered[2] = p2 + (rawRoundness - p2) * alpha;
      buf.filtered[3] = p3 + (rawLipPress - p3) * alpha;
      buf.filtered[4] = p4 + (rawLabiodental - p4) * alpha;
      buf.filtered[5] = p5 + (rawTongueLift - p5) * alpha;
      buf.filtered[6] = p6 + (rawTongueCurl - p6) * alpha;
      buf.filtered[7] = p7 + (rawTongueBlade - p7) * alpha;
      buf.filtered[8] = p8 + (rawTongueProtrusion - p8) * alpha;
    } else {
      buf.filtered[0] = rawOpenness;
      buf.filtered[1] = rawSpread;
      buf.filtered[2] = rawRoundness;
      buf.filtered[3] = rawLipPress;
      buf.filtered[4] = rawLabiodental;
      buf.filtered[5] = rawTongueLift;
      buf.filtered[6] = rawTongueCurl;
      buf.filtered[7] = rawTongueBlade;
      buf.filtered[8] = rawTongueProtrusion;
    }
    for (let c = 0; c < TEMPORAL_CHANNELS; c++) {
      buf.velocities[c] = 0;
    }
    if (canSmoothTongue) {
      // Anatomically staggered & asymmetric muscular inertia: fast onset attack, slower elastic release
      const baseRate = 36 - 24 * safeTongueSmooth;
      const aLift = 1 - Math.exp(-dt * baseRate * 1.14 * (rawTongueLift > p5 ? 1.18 : 0.80));
      const aCurl = 1 - Math.exp(-dt * baseRate * 0.92 * (rawTongueCurl > p6 ? 1.16 : 0.80));
      const aBlade = 1 - Math.exp(-dt * baseRate * 0.78 * (rawTongueBlade > p7 ? 1.12 : 0.82));
      const aProt = 1 - Math.exp(-dt * baseRate * 1.04 * (rawTongueProtrusion > p8 ? 1.18 : 0.80));
      buf.filtered[5] = p5 + (rawTongueLift - p5) * aLift;
      buf.filtered[6] = p6 + (rawTongueCurl - p6) * aCurl;
      buf.filtered[7] = p7 + (rawTongueBlade - p7) * aBlade;
      buf.filtered[8] = p8 + (rawTongueProtrusion - p8) * aProt;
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
    buf.hfEnergy *= Math.exp(-dt * 19.7);
    const restDecay = Math.exp(-dt * 35.9);
    const restChanAlpha = 1 - Math.exp(-dt * 52.0);
    const restVelDecay = Math.exp(-dt * 55.0);
    if (buf.filtered[0] > 0.025) {
      buf.filtered[0] = buf.filtered[0] * restDecay + rawOpenness * (1 - restDecay);
    } else {
      buf.filtered[0] = rawOpenness;
    }
    for (let c = 1; c < TEMPORAL_CHANNELS; c++) {
      // Corners/pucker settle back to rest through cheek tissue (~60ms tau),
      // far slower than the 52/s snap other channels use.
      const chanAlpha =
        c === 1 ? 1 - Math.exp(-dt * 15.0) : c === 2 ? 1 - Math.exp(-dt * 17.0) : restChanAlpha;
      buf.filtered[c] += (buf.samples[base + c] - buf.filtered[c]) * chanAlpha;
      buf.velocities[c] *= restVelDecay;
    }
    buf.velocities[0] *= restVelDecay;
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
  const hfAlpha = 1 - Math.exp(-dt * (rawHf > buf.hfEnergy ? 28.7 : 9.05));
  buf.hfEnergy += (rawHf - buf.hfEnergy) * hfAlpha;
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
    // Horizontal channels get no predictive lead: extrapolating corner
    // velocity made spread lurch ahead of the phoneme and stop dead.
    if (c !== 1 && c !== 2 && hfCrispness > 0.12 && flips === 0 && coherence >= 0.8 && instStep * buf.velocities[c] > 0) {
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
    const tongueChannelMult =
      c === 5 ? 1.14 : c === 8 ? 1.04 : c === 6 ? 0.92 : c === 7 ? 0.78 : 1.0;
    const tongueCutScale = c >= 5 ? (1 - safeTongueSmooth * 0.56) * tongueChannelMult : 1;
    // Biomechanical asymmetry across jaw, lips, and tongue:
    // - Jaw opening (c === 0): fast attack, slower viscoelastic closing (bilabial seal override below preserves M/B/P snaps)
    // - Lip shape (c === 1, 2): moderate stretch/pucker attack, elastic release
    // - Tongue (c >= 5): crisp articulatory onset, smooth follow-through release
    const isAttacking = Math.abs(predTarget) > Math.abs(buf.filtered[c]);
    const isHorizontal = c === 1 || c === 2;
    const isJawChannel = c === 0;
    const isTongueChannel = c >= 5;
    const asymScale = isHorizontal
      ? isAttacking
        ? 0.98
        : 0.72
      : isJawChannel
        ? isAttacking
          ? 1.18 + 0.14 * cohLeadGate
          : 0.72 + 0.08 * cohLeadGate
        : isTongueChannel
          ? isAttacking
            ? 1.14 + 0.12 * cohLeadGate
            : 0.78 + 0.08 * cohLeadGate
          : isAttacking
            ? 1.04 + 0.14 * cohLeadGate
            : 0.86 + 0.10 * cohLeadGate;
    const baseCutoff =
      (c === 1
        ? 12 + 8 * coherence + (1 - hfCrispness) * 3
        : c === 2
          ? 14 + 9 * coherence + (1 - hfCrispness) * 3
          : isShapeChannel
            ? 18 + 26 * coherence + (1 - hfCrispness) * 8
            : 24 + 30 * coherence + (1 - hfCrispness) * 10) *
      cutMult *
      tongueCutScale *
      asymScale;
    let alpha = 1 - Math.exp(-dt * baseCutoff);
    // Preserve crisp bilabial M/B/P closure & labiodental F/V tuck with dt-independent alpha ramp
    const rawLipPress = buf.samples[newOff + 3];
    if ((c === 3 || c === 4) && rawVal > buf.filtered[c]) {
      const targetGain = smoothstep(0.18, 0.52, rawVal);
      const fastSealAlpha = 1 - Math.exp(-dt * 110.0);
      alpha = Math.max(alpha, fastSealAlpha * targetGain);
    } else if (c === 0 && rawLipPress > 0.36 && rawVal < buf.filtered[0]) {
      const sealGain = smoothstep(0.36, 0.72, rawLipPress);
      const fastCloseAlpha = 1 - Math.exp(-dt * 96.6);
      alpha = Math.max(alpha, fastCloseAlpha * sealGain);
    }

    let delta = (predTarget - buf.filtered[c]) * alpha;
    if (c === 1 || c === 2) {
      // Soft corner-speed ceiling; bilabial seal speed lives on lipPress /
      // openness, which keep their fast paths above.
      const maxStep = (c === 1 ? 4.6 : 5.2) * cutMult * dt;
      delta = maxStep * Math.tanh(delta / maxStep);
    }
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
    if (c === 0) {
      nextVal = Math.max(0, Math.min(1.45, nextVal));
    } else if (c === 1) {
      nextVal = Math.max(-1.25, Math.min(1.25, nextVal));
    } else if (c === 2) {
      nextVal = Math.max(0, Math.min(1.20, nextVal));
    } else if (c === 6) {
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

// Jaw-silhouette temporal smoothing: the chin/mandible outline (head edge)
// must not jump at phoneme rate even though the lip aperture does. The
// aperture keeps raw jawDropCenter; only the silhouette envelope uses
// this damped value (attack tau ~45 ms, release ~70 ms).
const _jawSilhouette = new WeakMap<CanvasRenderingContext2D, { t: number; v: number }>();
export function stepJawSilhouette(
  ctx: CanvasRenderingContext2D,
  timeSec: number,
  isLive: boolean,
  jawDropCenter: number,
  muscleSensitivity = 1
): number {
  let st = _jawSilhouette.get(ctx);
  if (!st) { st = { t: timeSec, v: jawDropCenter }; _jawSilhouette.set(ctx, st); return jawDropCenter; }
  const dt = timeSec - st.t;
  if (!isLive || dt < 0 || dt > 0.25) { st.t = timeSec; st.v = jawDropCenter; return jawDropCenter; }
  if (dt >= 0.0005) {
    st.t = timeSec;
    const tau = (jawDropCenter > st.v ? 0.036 : 0.062) * muscleCouplingFactors(muscleSensitivity).tauScale;
    st.v += (jawDropCenter - st.v) * (1 - Math.exp(-dt / tau));
  }
  return st.v;
}
