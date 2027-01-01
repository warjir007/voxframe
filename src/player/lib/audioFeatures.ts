import type { VisemeEdgeAnchors } from '../../core/types';
import { getParamValue } from '../../core/params/tuningStore';
import type { TongueArticulation } from '../../core/phoneme/types';

export type { TongueArticulation };

export interface VisemeState {
  openness: number;         // 0..1 vertical jaw drop
  spread: number;           // -1..1 horizontal lip width (-1 rounded/pursed .. +1 retracted/spread)
  roundness: number;        // 0..1 lip rounding ("oo"/"oh")
  tongueLift: number;       // 0..1 anterior tongue tip elevation toward alveolar ridge/palate
  tongueCurl: number;       // 0..1 retroflex backward curl (zh/ch/sh/r/er)
  tongueBlade: number;      // 0..1 palatal dorsal/blade arch (j/q/x/i/y)
  tongueProtrusion: number; // 0..1 controlled interdental tip advancement (th only; 0 otherwise)
  lipPress: number;         // 0..1 bilabial lip seal compression (b/p/m)
  labiodental: number;      // 0..1 lower-lip-against-upper-teeth tuck (f/v)
  speechRate: number;       // 0.25..1.85 instantaneous local syllable tempo (1.0 = normal)
  stress: number;           // 0..1 syllable stress / pitch-energy prominence
  soundSensitivity?: number;// ~0.12..1.45 dynamic sound-adapted sensitivity multiplier
  volumeDb: number;
  peakHz: number;          // spectral brightness (ZCR-based), kept for legacy cues
  f0Hz?: number;           // smoothed fundamental frequency, 0 when unvoiced
  phonemeEdgeA?: VisemeEdgeAnchors;
  phonemeEdgeWA?: number;
  phonemeEdgeB?: VisemeEdgeAnchors;
  phonemeEdgeWB?: number;
  cornerLift?: number;       // -0.5..+0.5 fine commissure corner lift
  jawDrop?: number;          // 0.5..1.5 mandibular jaw drop headroom multiplier
  tongueRetract?: number;    // 0..1 pharyngeal root retraction
  teethGap?: number;         // 0..1 vertical teeth separation (default openness*0.8)
  tongueBack?: number;       // 0..1 tongue-root raise (g/k/h/-ng/u)
  tongue?: TongueArticulation; // four-point tongue model (derived from legacy when absent)
}

export interface PrecomputedAudioTimeline {
  fps: number;
  duration: number;
  frames: VisemeState[];
}

// 1.15 frames @ 25fps = 46ms anticipatory visual lead (within 30..60ms articulatory target)
export const VISUAL_AUDIO_LEAD_FRAMES_25FPS = 1.15;
export const VISUAL_AUDIO_LEAD_SEC = VISUAL_AUDIO_LEAD_FRAMES_25FPS / 25;

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

/**
 * Scales jaw opening by the user-configured Lip Sensitivity, with a gentle
 * per-sound correction so wide vowels open a little more and sibilants/close
 * vowels stay compact. The correction is deliberately partial (40%) so the
 * user's calibration stays dominant and no sound can exceed the ±20% range.
 */
export function applyDynamicSensitivityCurve(
  baseOpen: number,
  baseSensitivity: number,
  soundMultiplier = 1.0
): number {
  const safeBase = Math.max(0, baseSensitivity);
  if (safeBase <= 0.001 || baseOpen <= 0.0005) return 0;
  const safeMul = Number.isFinite(soundMultiplier)
    ? clamp(soundMultiplier, 0.12, 1.45)
    : 1.0;
  const soundGain = clamp(1 + (safeMul - 1) * 0.4, 0.6, 1.2);
  return clamp(baseOpen * safeBase * soundGain, 0, 1);
}

function softCapMagnitude(value: number, knee: number, cap: number): number {
  const magnitude = Math.abs(value);
  if (magnitude <= knee) return value;
  const limited = knee + (cap - knee) * Math.tanh((magnitude - knee) / (cap - knee));
  return value < 0 ? -limited : limited;
}

/**
 * Horizontal sensitivity (slider 0..2.5, 1.0 = natural speaking width).
 *
 * The old mapping multiplied spread/roundness linearly by the slider and
 * clamped at 1.25. Combined with the renderer's width extension that made
 * ordinary i/ea vowels stretch the mouth ~20-24% wider at the default and
 * ~34% at the slider extreme, with cheek/corner lift stacked on top.
 *
 * This curve keeps the full slider range but makes 1.0 the natural档:
 * positive spread (the exaggerated direction) gets a 0.68 effective gain,
 * negative spread 0.82 and roundness 0.88, all with sub-linear exponents
 * so raising the slider has diminishing returns, plus soft caps
 * (spread |0.90|, roundness 1.05) so extremes stay bounded without the
 * hard-clamp plateau or cheek pinch. 0 still disables horizontal motion.
 */
export function applyHorizontalSpread(spread: number, sensitivity: number): number {
  if (!Number.isFinite(spread) || spread === 0) return 0;
  const s = clamp(Number.isFinite(sensitivity) ? sensitivity : 1, 0, 2.5);
  if (s <= 0.001) return 0;
  const gain = spread > 0 ? 0.68 * Math.pow(s, 0.72) : 0.82 * Math.pow(s, 0.8);
  return softCapMagnitude(spread * gain, 0.55, 0.9);
}

export function applyHorizontalRoundness(roundness: number, sensitivity: number): number {
  if (!Number.isFinite(roundness) || roundness <= 0) return 0;
  const s = clamp(Number.isFinite(sensitivity) ? sensitivity : 1, 0, 2.5);
  if (s <= 0.001) return 0;
  const gain = 0.88 * Math.pow(s, 0.65);
  return softCapMagnitude(roundness * gain, 0.85, 1.05);
}

/**
 * Estimates a dynamic sound-based sensitivity multiplier from acoustic formant bands,
 * zero-crossing rate, spread/round lip posture, and consonant cues so wide open vowels
 * drop the jaw further while close vowels and sibilants stay compact.
 */
export function computeAcousticSoundSensitivity(params: {
  lowRatio: number;
  midRatio: number;
  highRatio: number;
  zcrHz: number;
  spread: number;
  round: number;
  stress?: number;
  lipPress?: number;
  labiodental?: number;
}): number {
  const {
    lowRatio,
    midRatio,
    highRatio,
    zcrHz,
    spread,
    round,
    stress = 0,
    lipPress = 0,
    labiodental = 0,
  } = params;
  if (lipPress >= 0.45) {
    return clamp(0.28 - (lipPress - 0.45) * 0.28, 0.12, 0.35);
  }
  if (labiodental >= 0.38) {
    return 0.44;
  }
  const sibilance = clamp(
    ((highRatio - 0.36) * 1.8 + (zcrHz - 1550) / 1700) * 0.65,
    0,
    1
  );
  const tightSpread = clamp((Math.max(0, spread) - 0.14) / 0.24, 0, 1);
  const tightRound =
    clamp((round - 0.56) / 0.38, 0, 1) *
    (1 - clamp((midRatio - 0.20) * 2.0, 0, 0.72));
  const warmFormant = clamp((lowRatio * 0.85 + midRatio * 1.15 - 0.48) * 1.45, 0, 1);
  const openBoost =
    warmFormant *
    (1 - tightSpread * 0.75) *
    (1 - tightRound * 0.42) *
    (1 - sibilance * 0.85);

  let gain = 1.05 + openBoost * (0.34 + stress * 0.16);
  gain -= tightSpread * 0.24;
  gain -= tightRound * 0.16;
  gain -= sibilance * 0.34;
  return clamp(gain, 0.48, 1.45);
}

/**
 * Pre-computes a zero-phase, 120fps viseme timeline directly from an AudioBuffer's
 * PCM samples. Uses 14ms symmetric windows, instantaneous speech-rate estimation,
 * and adaptive inter-syllable valley sharpening so mouth openings and closures
 * lock tightly to every phoneme beat without phase lag, swallowing, or smearing.
 */
export interface StreamingAudioStats {
  peakVocalRms?: number;
  noiseFloorRms?: number;
}

export function buildAudioTimeline(
  audioBuffer: AudioBuffer,
  fps = 120,
  streamingStats?: StreamingAudioStats
): PrecomputedAudioTimeline {
  return buildAudioTimelineFromSamples(
    audioBuffer.getChannelData(0),
    audioBuffer.sampleRate,
    audioBuffer.duration,
    fps,
    streamingStats
  );
}

export function createEmptyVisemeState(): VisemeState {
  return {
    openness: 0,
    spread: 0,
    roundness: 0,
    tongueLift: 0.04,
    tongueCurl: 0,
    tongueBlade: 0,
    tongueProtrusion: 0,
    lipPress: 0,
    labiodental: 0,
    speechRate: 1.0,
    stress: 0,
    soundSensitivity: 1.0,
    volumeDb: -60,
    peakHz: 0,
    f0Hz: 0,
    teethGap: 0,
    tongueBack: 0,
    tongue: { tipUp: 0.04, tipFront: 0.45, bladeUp: 0, bodyUp: 0.25, bodyFront: 0.5, curl: 0, groove: 0, lateral: 0 },
  };
}

function slidingWindowMin(arr: Float32Array, halfWin: number, out: Float32Array): void {
  const n = arr.length;
  if (n === 0) return;
  const dq = new Int32Array(n);
  let head = 0;
  let tail = 0;
  let r = 0;
  for (let f = 0; f < n; f++) {
    const wEnd = Math.min(n - 1, f + halfWin);
    while (r <= wEnd) {
      const val = arr[r];
      while (tail > head && arr[dq[tail - 1]] >= val) {
        tail--;
      }
      dq[tail++] = r;
      r++;
    }
    const wStart = f - halfWin;
    while (head < tail && dq[head] < wStart) {
      head++;
    }
    out[f] = arr[dq[head]];
  }
}

function slidingWindowMax(arr: Float32Array, halfWin: number, out: Float32Array): void {
  const n = arr.length;
  if (n === 0) return;
  const dq = new Int32Array(n);
  let head = 0;
  let tail = 0;
  let r = 0;
  for (let f = 0; f < n; f++) {
    const wEnd = Math.min(n - 1, f + halfWin);
    while (r <= wEnd) {
      const val = arr[r];
      while (tail > head && arr[dq[tail - 1]] <= val) {
        tail--;
      }
      dq[tail++] = r;
      r++;
    }
    const wStart = f - halfWin;
    while (head < tail && dq[head] < wStart) {
      head++;
    }
    out[f] = arr[dq[head]];
  }
}

const _pitchScratch = { maxCorr: 0, bestLag: 0 };

function computePitchAutocorrLag(
  channel: Float32Array,
  pStart: number,
  pEnd: number,
  lagFrom: number,
  lagTo: number,
  step: number,
  pitchStride: number
): void {
  let maxCorr = 0;
  let bestLag = 0;
  for (let lag = lagFrom; lag <= lagTo; lag += step) {
    let dot = 0;
    let e0 = 0;
    let e1 = 0;
    const limit = pEnd - lag;
    for (let j = pStart; j < limit; j += pitchStride) {
      const a = channel[j];
      const b = channel[j + lag];
      dot += a * b;
      e0 += a * a;
      e1 += b * b;
    }
    const denom = Math.sqrt(e0 * e1);
    if (denom > 1e-7) {
      const corr = dot / denom;
      if (corr > maxCorr) {
        maxCorr = corr;
        bestLag = lag;
      }
    }
  }
  _pitchScratch.maxCorr = maxCorr;
  _pitchScratch.bestLag = bestLag;
}

export function buildAudioTimelineFromSamples(
  channel: Float32Array,
  sampleRate: number,
  duration: number,
  fps = 120,
  streamingStats?: StreamingAudioStats
): PrecomputedAudioTimeline {
  const totalSamples = channel.length;
  const hop = Math.max(1, Math.floor(sampleRate / fps));
  // Tight 14ms symmetric window for crisp consonant/plosive transient alignment
  const winSize = Math.max(hop * 2, Math.floor(sampleRate * 0.014));
  const halfWin = Math.floor(winSize / 2);
  const frameCount = Math.ceil(totalSamples / hop);

  if (totalSamples === 0 || frameCount === 0) {
    return { fps, duration, frames: [] };
  }

  // Sample-rate-calibrated 1-pole cutoffs for vocal formants & anti-music/anti-noise separation:
  // Sub-bass (< 120Hz): kick drums, basslines, AC hum, wind rumble (rejected from vocal drive)
  // Vocal speech core (210..3300Hz): human F1/F2/F3 formants
  // Ultra-high (> 4200Hz): cymbals, hi-hats, broadband static hiss (rejected from vocal drive)
  const srClamped = Math.max(8000, sampleRate);
  const subLpAlpha = 1 - Math.exp((-2 * Math.PI * 120) / srClamped);
  const vocalHpAlpha = 1 - Math.exp((-2 * Math.PI * 210) / srClamped);
  const vocalLpAlpha = 1 - Math.exp((-2 * Math.PI * 3300) / srClamped);
  const uhpAlpha = 1 - Math.exp((-2 * Math.PI * 4200) / srClamped);

  const lpAlpha = 1 - Math.exp((-2 * Math.PI * 520) / srClamped);     // F1 close (210..520Hz)
  const f1oAlpha = 1 - Math.exp((-2 * Math.PI * 1020) / srClamped);   // F1 open (520..1020Hz)
  const f2bLoAlpha = 1 - Math.exp((-2 * Math.PI * 620) / srClamped);  // F2 back low (620Hz, captures low /u/ & /o/ F2)
  const f2bHiAlpha = 1 - Math.exp((-2 * Math.PI * 1320) / srClamped); // F2 back high (1320Hz)
  const f2fLoAlpha = 1 - Math.exp((-2 * Math.PI * 1650) / srClamped); // F2 front low (1650Hz)
  const f2fHiAlpha = 1 - Math.exp((-2 * Math.PI * 2850) / srClamped); // F2 front high (2850Hz)
  const hpCutoffAlpha = 1 - Math.exp((-2 * Math.PI * 2650) / srClamped); // Sibilant (>2650Hz)

  const rawRms = new Float32Array(frameCount);
  const rawVocalRms = new Float32Array(frameCount);
  const rawVoiced = new Float32Array(frameCount);
  const rawZcr = new Float32Array(frameCount);
  const rawLowRatio = new Float32Array(frameCount);
  const rawMidRatio = new Float32Array(frameCount);
  const rawHighRatio = new Float32Array(frameCount);
  const rawF0Hz = new Float32Array(frameCount);
  const rawF1OpenRatio = new Float32Array(frameCount);
  const rawF2FrontRatio = new Float32Array(frameCount);
  const rawF2BackRatio = new Float32Array(frameCount);

  let globalMaxVocalRms = Math.max(0.03, streamingStats?.peakVocalRms ?? 0);

  // Precompute human vocal pitch autocorrelation lags (85Hz..340Hz)
  const minLag = Math.max(4, Math.floor(sampleRate / 340));
  const maxLag = Math.max(minLag + 4, Math.floor(sampleRate / 85));
  const lagStep = Math.max(1, Math.floor((maxLag - minLag) / 30));
  const pitchWin = Math.max(maxLag + 16, Math.floor(sampleRate * 0.022));
  const pitchHalfWin = Math.floor(pitchWin / 2);
  // 10-12kHz effective sampling stride (>30x Nyquist for 340Hz F0) keeps correlation exact at 2x speed
  const pitchStride = sampleRate >= 40000 ? 4 : sampleRate >= 20000 ? 2 : 1;

  // Single-pass continuous LTI filter bank with constant-memory sliding ring buffer (winSize + 4)
  const ringCap = winSize + 4;
  const rSq = new Float64Array(ringCap);
  const rZcr = new Uint8Array(ringCap);
  const rSub = new Float64Array(ringCap);
  const rVoc = new Float64Array(ringCap);
  const rUhp = new Float64Array(ringCap);
  const rF1c = new Float64Array(ringCap);
  const rF1o = new Float64Array(ringCap);
  const rF2b = new Float64Array(ringCap);
  const rF2f = new Float64Array(ringCap);
  const rHp = new Float64Array(ringCap);

  let prev = channel[0] || 0;
  let subLp = prev;
  let vHpLp = prev;
  let vLp = 0;
  let uhpLp = prev;
  let f1cLp = 0;
  let f1oLp = 0;
  let f2bLoLp = 0;
  let f2bHiLp = 0;
  let f2fLoLp = 0;
  let f2fHiLp = 0;
  let hpLp = prev;

  let sumSq = 0;
  let zcrSum = 0;
  let subSumSq = 0;
  let vocalSumSq = 0;
  let uhpSumSq = 0;
  let f1cSumSq = 0;
  let f1oSumSq = 0;
  let f2bSumSq = 0;
  let f2fSumSq = 0;
  let hpSumSq = 0;

  let curStart = 0;
  let curEnd = 0;
  let startSlot = 0;
  let endSlot = 0;
  let prevBestLag = 0;
  let prevVoicedScore = 0;

  for (let f = 0; f < frameCount; f++) {
    const center = f * hop;
    const start = Math.max(0, center - halfWin);
    const end = Math.min(totalSamples, start + winSize);
    const len = Math.max(1, end - start);

    while (curStart < start) {
      const slot = startSlot;
      sumSq -= rSq[slot];
      zcrSum -= rZcr[slot];
      subSumSq -= rSub[slot];
      vocalSumSq -= rVoc[slot];
      uhpSumSq -= rUhp[slot];
      f1cSumSq -= rF1c[slot];
      f1oSumSq -= rF1o[slot];
      f2bSumSq -= rF2b[slot];
      f2fSumSq -= rF2f[slot];
      hpSumSq -= rHp[slot];
      curStart++;
      startSlot++;
      if (startSlot === ringCap) startSlot = 0;
    }

    while (curEnd < end) {
      const i = curEnd;
      const s = channel[i];
      const slot = endSlot;

      const s2 = s * s;
      const cross = i > 0 && ((s >= 0 && prev < 0) || (s < 0 && prev >= 0)) ? 1 : 0;

      subLp += subLpAlpha * (s - subLp);
      const sub2 = subLp * subLp;

      // Post-210Hz signal isolates true F1/F2 formants cleanly from F0 fundamental (85..250Hz)
      vHpLp += vocalHpAlpha * (s - vHpLp);
      const vHp = s - vHpLp;
      vLp += vocalLpAlpha * (vHp - vLp);
      const voc2 = vLp * vLp;

      uhpLp += uhpAlpha * (s - uhpLp);
      const uhp = s - uhpLp;
      const uhp2 = uhp * uhp;

      f1cLp += lpAlpha * (vHp - f1cLp);
      const f1c2 = f1cLp * f1cLp;

      f1oLp += f1oAlpha * (vHp - f1oLp);
      const f1Open = f1oLp - f1cLp;
      const f1o2 = f1Open * f1Open;

      f2bLoLp += f2bLoAlpha * (vHp - f2bLoLp);
      f2bHiLp += f2bHiAlpha * (vHp - f2bHiLp);
      const f2Back = f2bHiLp - f2bLoLp;
      const f2b2 = f2Back * f2Back;

      f2fLoLp += f2fLoAlpha * (vHp - f2fLoLp);
      f2fHiLp += f2fHiAlpha * (vHp - f2fHiLp);
      const f2Front = f2fHiLp - f2fLoLp;
      const f2f2 = f2Front * f2Front;

      hpLp += hpCutoffAlpha * (s - hpLp);
      const hp = s - hpLp;
      const hp2 = hp * hp;

      rSq[slot] = s2;
      rZcr[slot] = cross;
      rSub[slot] = sub2;
      rVoc[slot] = voc2;
      rUhp[slot] = uhp2;
      rF1c[slot] = f1c2;
      rF1o[slot] = f1o2;
      rF2b[slot] = f2b2;
      rF2f[slot] = f2f2;
      rHp[slot] = hp2;

      sumSq += s2;
      zcrSum += cross;
      subSumSq += sub2;
      vocalSumSq += voc2;
      uhpSumSq += uhp2;
      f1cSumSq += f1c2;
      f1oSumSq += f1o2;
      f2bSumSq += f2b2;
      f2fSumSq += f2f2;
      hpSumSq += hp2;

      prev = s;
      curEnd++;
      endSlot++;
      if (endSlot === ringCap) endSlot = 0;
    }

    const startCross = start > 0 ? rZcr[startSlot] : 0;
    const zcr = Math.max(0, zcrSum - startCross);

    const rms = Math.sqrt(Math.max(0, sumSq) / len);
    const subRms = Math.sqrt(Math.max(0, subSumSq) / len);
    const vocalRms = Math.sqrt(Math.max(0, vocalSumSq) / len);
    const uhpRms = Math.sqrt(Math.max(0, uhpSumSq) / len);
    const f1cRms = Math.sqrt(Math.max(0, f1cSumSq) / len);
    const f1oRms = Math.sqrt(Math.max(0, f1oSumSq) / len);
    const f2bRms = Math.sqrt(Math.max(0, f2bSumSq) / len);
    const f2fRms = Math.sqrt(Math.max(0, f2fSumSq) / len);
    const hpRms = Math.sqrt(Math.max(0, hpSumSq) / len);
    const zcrRate = (zcr / len) * sampleRate;

    const formantDenom = Math.max(0.0025, f1cRms + f1oRms + f2bRms + f2fRms);
    const activeRms = rms > 0.004;

    rawRms[f] = rms;
    rawVocalRms[f] = vocalRms;
    rawZcr[f] = zcrRate;
    rawF1OpenRatio[f] = activeRms ? clamp(f1oRms / formantDenom, 0, 1) : 0.25;
    rawF2BackRatio[f] = activeRms ? clamp(f2bRms / formantDenom, 0, 1) : 0.25;
    rawF2FrontRatio[f] = activeRms ? clamp(f2fRms / formantDenom, 0, 1) : 0.25;
    rawLowRatio[f] = activeRms ? clamp((f1cRms * 0.65 + f2bRms * 0.85) / formantDenom, 0, 1) : 0.45;
    rawMidRatio[f] = activeRms ? clamp((f1oRms * 0.72 + f2bRms * 0.42) / formantDenom, 0, 1) : 0.28;
    rawHighRatio[f] = activeRms ? clamp((f2fRms * 0.82 + hpRms * 0.52) / Math.max(0.003, vocalRms), 0, 1) : 0.2;
    if (vocalRms > globalMaxVocalRms) globalMaxVocalRms = vocalRms;

    // Vocal-only purity & pitch-periodicity check (rejects sub-bass drums, cymbals, broadband noise)
    let voicedScore = 0;
    let bestLag = 0;
    if (vocalRms > 0.005 && rms > 0.005) {
      const subRatio = subRms / rms;
      const uhpRatio = uhpRms / rms;
      const vocalCoreRatio = vocalRms / rms;
      const bandPurity =
        clamp((vocalCoreRatio - 0.36) / 0.34, 0, 1) *
        clamp(1 - Math.max(0, subRatio - 0.24) * 2.4, 0, 1) *
        clamp(1 - Math.max(0, uhpRatio - 0.28) * 2.2, 0, 1);

      if (bandPurity > 0.12) {
        // Normalized pitch autocorrelation over a 22ms window for human vocal fold periodicity.
        // Uses decimated sample stride and continuity-guided narrow tracking on odd 120Hz sub-frames.
        const pStart = Math.max(0, center - pitchHalfWin);
        const pEnd = Math.min(totalSamples, pStart + pitchWin);
        const pLen = pEnd - pStart;
        let maxCorr = 0;
        if (pLen > maxLag + 8) {
          let trackedOk = false;
          if ((f & 1) === 1 && prevBestLag > 0 && prevVoicedScore > 0.28) {
            const trackLo = Math.max(minLag, prevBestLag - lagStep);
            const trackHi = Math.min(maxLag, prevBestLag + lagStep);
            const trackStep = Math.max(1, lagStep >> 1);
            computePitchAutocorrLag(channel, pStart, pEnd, trackLo, trackHi, trackStep, pitchStride);
            if (_pitchScratch.maxCorr >= 0.42) {
              maxCorr = _pitchScratch.maxCorr;
              bestLag = _pitchScratch.bestLag;
              trackedOk = true;
            }
          }
          if (!trackedOk) {
            computePitchAutocorrLag(channel, pStart, pEnd, minLag, maxLag, lagStep, pitchStride);
            maxCorr = _pitchScratch.maxCorr;
            bestLag = _pitchScratch.bestLag;
          }
        }
        const pitchEvidence = clamp((maxCorr - 0.28) / 0.28, 0, 1);
        voicedScore = clamp(
          pitchEvidence * (0.45 + 0.55 * bandPurity) +
            (bandPurity > 0.8 && maxCorr > 0.22 ? 0.22 : 0),
          0,
          1
        );
      }
    }
    rawVoiced[f] = voicedScore;
    prevBestLag = bestLag;
    prevVoicedScore = voicedScore;
    // Retain the lag that produced the periodicity peak: this is the real F0,
    // unlike peakHz (ZCR brightness) which cannot express intonation direction.
    rawF0Hz[f] = voicedScore > 0.24 && bestLag > 0 ? sampleRate / bestLag : 0;
  }

  // Propagate tighter syllable voicing hangover (+/-75ms) so unvoiced speech consonants (s/t/k/p/f)
  // attached to voiced vowels remain crisp without dragging phrase endings open.
  const hangoverHalf = Math.max(3, Math.floor(fps * 0.075));
  const invHangover = 1 / Math.max(1, hangoverHalf);
  const voicedGate = new Float32Array(frameCount);
  for (let f = 0; f < frameCount; f++) {
    const hStart = Math.max(0, f - hangoverHalf);
    const hEnd = Math.min(frameCount - 1, f + hangoverHalf);
    let peakVoiced = rawVoiced[f];
    for (let k = hStart; k <= hEnd; k += 2) {
      const dist01 = Math.abs(k - f) * invHangover;
      const weighted = rawVoiced[k] * (1 - dist01 * 0.45);
      if (weighted > peakVoiced) peakVoiced = weighted;
    }
    voicedGate[f] = peakVoiced;
  }

  // Zero-phase F0 contour smoothing over voiced neighbours. Unvoiced frames
  // keep 0 so the renderer can distinguish "no pitch" from "low pitch".
  const smoothF0Hz = new Float32Array(frameCount);
  for (let f = 0; f < frameCount; f++) {
    let sum = 0;
    let weightSum = 0;
    for (let k = Math.max(0, f - 3); k <= Math.min(frameCount - 1, f + 3); k++) {
      const hz = rawF0Hz[k];
      const gate = voicedGate[k];
      if (hz <= 0 || gate <= 0.12) continue;
      const weight = gate * (1 - Math.abs(k - f) * 0.13);
      sum += hz * weight;
      weightSum += weight;
    }
    smoothF0Hz[f] = weightSum > 0 ? sum / weightSum : 0;
  }

  // Adaptive local peak normalization (~1.0s symmetric window) + background bed floor subtraction (~1.8s)
  // computed in O(N) via monotonic sliding deques and prefix sums.
  // Note: for short streaming chunks (<0.75s or when streamingStats is supplied), avoid full-chunk bgMin subtraction
  // which would mistake a continuous spoken vowel for steady background noise.
  const localWinHalf = Math.max(12, Math.floor(fps * 0.50));
  const bgWinHalf = Math.max(20, Math.floor(fps * 0.9));
  const syllablePeakHalf = Math.max(4, Math.floor(fps * 0.058)); // +/-58ms for crisp syllable beat contrast
  const isShortStreamChunk = Boolean(streamingStats) || duration < 0.75;

  const bgMinArr = new Float32Array(frameCount);
  const localMaxArr = new Float32Array(frameCount);
  const speechRmsArr = new Float32Array(frameCount);
  const syllMaxArr = new Float32Array(frameCount);

  if (isShortStreamChunk) {
    const fixedFloor = Math.max(0.004, streamingStats?.noiseFloorRms ?? globalMaxVocalRms * 0.032);
    bgMinArr.fill(fixedFloor);
  } else {
    slidingWindowMin(rawVocalRms, bgWinHalf, bgMinArr);
  }
  slidingWindowMax(rawVocalRms, localWinHalf, localMaxArr);

  const noiseFloor = Math.max(
    0.0052,
    streamingStats?.noiseFloorRms ?? globalMaxVocalRms * 0.032
  );
  const prefSpeechSum = new Float64Array(frameCount + 1);
  const prefSpeechCnt = new Int32Array(frameCount + 1);

  for (let f = 0; f < frameCount; f++) {
    const effFloor = isShortStreamChunk ? noiseFloor : Math.max(noiseFloor, bgMinArr[f] * 1.24);
    const sp = rawVocalRms[f] > effFloor && voicedGate[f] >= 0.24
      ? rawVocalRms[f] - effFloor
      : 0;
    speechRmsArr[f] = sp;
    prefSpeechSum[f + 1] = prefSpeechSum[f] + sp;
    prefSpeechCnt[f + 1] = prefSpeechCnt[f] + (sp > 0 ? 1 : 0);
  }

  slidingWindowMax(speechRmsArr, syllablePeakHalf, syllMaxArr);

  const rawOpen = new Float32Array(frameCount);
  const rawSpread = new Float32Array(frameCount);
  const rawRound = new Float32Array(frameCount);
  const rawTongue = new Float32Array(frameCount);
  const rawCurl = new Float32Array(frameCount);
  const rawBlade = new Float32Array(frameCount);
  const rawStress = new Float32Array(frameCount);

  const localFloorPeak = globalMaxVocalRms * 0.35;

  for (let f = 0; f < frameCount; f++) {
    const rms = rawVocalRms[f];
    const gate = voicedGate[f];
    if (rms <= noiseFloor || gate < 0.24) {
      rawOpen[f] = 0;
      rawTongue[f] = 0.04;
      continue;
    }

    const effectiveFloor = isShortStreamChunk
      ? noiseFloor
      : Math.max(noiseFloor, bgMinArr[f] * 1.24);
    const speechRms = Math.max(0, rms - effectiveFloor);
    if (speechRms <= 0.002) {
      rawOpen[f] = 0;
      rawTongue[f] = 0.04;
      continue;
    }

    const lStart = Math.max(0, f - localWinHalf);
    const lEnd = Math.min(frameCount - 1, f + localWinHalf);
    const localMax = Math.max(localFloorPeak, localMaxArr[f]);
    const localMeanCount = prefSpeechCnt[lEnd + 1] - prefSpeechCnt[lStart];
    const localMean =
      localMeanCount > 0
        ? (prefSpeechSum[lEnd + 1] - prefSpeechSum[lStart]) / localMeanCount
        : speechRms;

    const refPeak = Math.max(0.05, (globalMaxVocalRms * 0.42 + localMax * 0.58) * 0.85 - effectiveFloor);
    const normRms = Math.max(0, speechRms / refPeak);

    // Vocal stress: relative loudness prominence + pitched vocal resonance (mid+low)
    const rmsProminence = clamp((speechRms / Math.max(0.015, localMean) - 0.85) / 0.85, 0, 1);
    const pitchWarmth = clamp((rawLowRatio[f] + rawMidRatio[f] - 0.55) * 1.15, 0, 1);
    const stress = clamp(rmsProminence * 0.72 + pitchWarmth * 0.28, 0, 1);
    rawStress[f] = stress;

    // Inter-syllable valley sharpening: check +/-64ms syllable neighbors so valleys
    // between rapid syllables carve crisp closures/dips instead of hovering half-open.
    const syllMax = Math.max(speechRms, syllMaxArr[f]);
    const valleyRatio = syllMax > noiseFloor * 2 ? speechRms / syllMax : 1;
    const valleyContrast = valleyRatio < 0.80 ? Math.pow(valleyRatio / 0.80, 1.18) : 1;

    // Crisp syllable onset boost (~16ms attack flux) so jaw drops lock onto each syllable beat
    const prevRms = f >= 2 ? speechRmsArr[f - 2] : 0;
    const onsetFlux = clamp(((speechRms - prevRms) / refPeak) * 1.95, 0, 0.16);

    // Smooth gate scale so borderline noise stays closed and true speech opens cleanly
    const gateScale = clamp((gate - 0.22) / 0.34, 0, 1);

    const zcr = rawZcr[f];
    const lowRatio = rawLowRatio[f];
    const midRatio = rawMidRatio[f];
    const highRatio = rawHighRatio[f];
    const f1OpenRatio = rawF1OpenRatio[f];
    const f2FrontRatio = rawF2FrontRatio[f];
    const f2BackRatio = rawF2BackRatio[f];

    // Match vowel aperture to volume, true F1-open formant prominence ("ah"/"ae" vs half-open "e"/"o" vs close "ee"/"oo") & stress
    const closeBackAtten = clamp((0.26 - f1OpenRatio) * 1.45, 0, 0.28);
    const openFormantGain = clamp(0.76 + (f1OpenRatio - 0.16) * 1.28 - closeBackAtten * 0.45, 0.64, 1.32);
    const stressGain = 0.94 + stress * 0.28;
    const baseCurve = Math.pow(normRms, 0.82) * valleyContrast + onsetFlux * valleyContrast;
    const open = Math.min(1, baseCurve * openFormantGain * stressGain * gateScale);
    rawOpen[f] = open;

    const activeFade = Math.min(1, Math.max(0, (open - 0.025) / 0.07));

    // Formant-driven key shape contrast: F2-front spread ("ee"/"eh") vs F2-back + F1-close/mid round ("oo"/"oh")
    const backDominance = clamp((f2BackRatio - f2FrontRatio) * 2.2, 0, 1);
    const zcrSpreadCue = ((zcr - 1400) / 2200) * 0.34 * (1 - backDominance * 0.78);
    const spread =
      activeFade > 0
        ? clamp(
            ((f2FrontRatio - f2BackRatio * 0.85) * 1.48 +
              (highRatio - lowRatio * 0.46) * 0.44 +
              zcrSpreadCue) *
              activeFade,
            -0.92,
            0.88
          )
        : 0;
    const round =
      activeFade > 0
        ? clamp(
            ((f2BackRatio * 1.12 + lowRatio * 0.56 - f2FrontRatio * 0.92 - f1OpenRatio * 0.14 - 0.08) *
              2.55) *
              (1 - Math.max(0, spread) * 0.95) *
              activeFade,
            0,
            1
          )
        : 0;

    const openAtten = open > 0.48 ? Math.max(0.12, 1 - (open - 0.48) * 1.95) : 1;
    const vowelFloorSuppression = clamp(1 - Math.max(0, lowRatio - highRatio * 0.85 - 0.38) * 1.9, 0.15, 1);

    const rawAlveolar =
      activeFade > 0
        ? clamp(
            (((zcr - 1080) / 1750) * 0.66 +
              Math.max(0, highRatio - lowRatio * 0.32) * 0.48 +
              Math.max(0, midRatio - 0.3) * 0.36) *
              (1 - round * 0.78) *
              openAtten *
              vowelFloorSuppression,
            0,
            1
          )
        : 0;

    const rawRetroflex =
      activeFade > 0
        ? clamp(
            Math.max(0, midRatio - lowRatio * 0.4 - 0.11) *
              2.25 *
              (1 - Math.max(0, spread) * 1.55) *
              (1 - round * 0.5) *
              openAtten,
            0,
            0.94
          )
        : 0;

    const rawPalatal =
      activeFade > 0
        ? clamp(
            (Math.max(0, highRatio - lowRatio * 0.28) * 1.05 + Math.max(0, spread) * 1.15) *
              (1 - round * 0.82) *
              openAtten,
            0,
            0.9
          )
        : 0;

    // Winner-take-most mode competition so retroflex curl, palatal blade, and jaw-rest stay anatomically distinct
    const retroflexWin = rawRetroflex > rawPalatal * 0.92 ? 1 : 0.38;
    const palatalWin = rawPalatal > rawRetroflex * 1.08 ? 1 : 0.42;
    const retroflexScore = rawRetroflex * retroflexWin;
    const palatalScore = rawPalatal * palatalWin;
    const midConsonantScore = Math.max(rawAlveolar, retroflexScore * 0.88);

    rawSpread[f] = spread;
    rawRound[f] = round;
    rawTongue[f] = Math.min(0.95, 0.02 + midConsonantScore * 0.93 * activeFade);
    rawCurl[f] = retroflexScore * activeFade;
    rawBlade[f] = palatalScore * activeFade;
  }

  // Estimate instantaneous local speech rate (normalized 0.65..1.85; 1.0 = normal ~3.8 syl/s)
  // via O(N) prefix sums over positive onset energy flux inside a +/-0.36s symmetric window.
  const rateWinHalf = Math.max(10, Math.floor(fps * 0.36));
  const minVoicedFrames = Math.max(4, Math.floor(fps * 0.06));
  const prefFlux = new Float64Array(frameCount + 1);
  const prefVoiced = new Int32Array(frameCount + 1);
  for (let k = 1; k < frameCount; k++) {
    const active = rawOpen[k] > 0.05 || rawOpen[k - 1] > 0.05;
    prefVoiced[k + 1] = prefVoiced[k] + (active ? 1 : 0);
    prefFlux[k + 1] = prefFlux[k] + (active ? Math.abs(rawOpen[k] - rawOpen[k - 1]) : 0);
  }
  const rawRate = new Float32Array(frameCount);
  for (let f = 0; f < frameCount; f++) {
    const rStart = Math.max(1, f - rateWinHalf);
    const rEnd = Math.min(frameCount - 1, f + rateWinHalf);
    const voicedFrames = rEnd >= rStart ? prefVoiced[rEnd + 1] - prefVoiced[rStart] : 0;
    if (voicedFrames < minVoicedFrames) {
      rawRate[f] = 1.0;
    } else {
      const fluxSum = prefFlux[rEnd + 1] - prefFlux[rStart];
      const voicedDurSec = voicedFrames / fps;
      const fluxPerSec = fluxSum / Math.max(0.06, voicedDurSec);
      rawRate[f] = clamp(fluxPerSec / 3.4, 0.65, 1.85);
    }
  }

  // Zero-phase speech-rate-adaptive temporal smoothing:
  // - Fast speech gets a tighter kernel so rapid syllables stay separated and never blur.
  // - Slow speech gets a smooth 3/5-tap glide so sustained vowels don't jitter or look stiff.
  const frames: VisemeState[] = new Array(frameCount);
  const lastIdx = frameCount - 1;
  const lookWin = Math.max(1, Math.round(fps * 0.042));

  for (let f = 0; f < frameCount; f++) {
    const fM2 = f >= 2 ? f - 2 : 0;
    const fM1 = f >= 1 ? f - 1 : 0;
    const fP1 = f + 1 <= lastIdx ? f + 1 : lastIdx;
    const fP2 = f + 2 <= lastIdx ? f + 2 : lastIdx;

    const rate = clamp(
      rawRate[fM2] * 0.15 +
        rawRate[fM1] * 0.2 +
        rawRate[f] * 0.3 +
        rawRate[fP1] * 0.2 +
        rawRate[fP2] * 0.15,
      0.65,
      1.85
    );

    const rawC = rawOpen[f];
    const rawM = rawOpen[fM1];
    const rawP = rawOpen[fP1];
    const isRhythmTrough = rawC < Math.min(rawM, rawP) - 0.025;
    const isRhythmPeak = rawC > Math.max(rawM, rawP) + 0.025;
    const sideTap =
      isRhythmTrough || isRhythmPeak
        ? 0.11
        : rate > 1.15
          ? 0.15
          : rate < 0.85
            ? 0.25
            : 0.20;
    const centerTap = 1 - 2 * sideTap;
    const open = rawM * sideTap + rawC * centerTap + rawP * sideTap;

    // Gentle spread/round smoothing so lip posture glides organically without jitter or rushed snapping
    const gSpread =
      rawSpread[fM2] * 0.12 + rawSpread[fM1] * 0.22 + rawSpread[f] * 0.32 + rawSpread[fP1] * 0.22 + rawSpread[fP2] * 0.12;
    const gRound =
      rawRound[fM2] * 0.12 + rawRound[fM1] * 0.22 + rawRound[f] * 0.32 + rawRound[fP1] * 0.22 + rawRound[fP2] * 0.12;
    const triSpread = rawSpread[fM1] * 0.24 + rawSpread[f] * 0.52 + rawSpread[fP1] * 0.24;
    const triRound = rawRound[fM1] * 0.24 + rawRound[f] * 0.52 + rawRound[fP1] * 0.24;
    const fastBlend = clamp((rate - 1.08) / 0.60, 0, 0.65);
    const spread = gSpread * (1 - fastBlend) + triSpread * fastBlend;
    const round = gRound * (1 - fastBlend) + triRound * fastBlend;

    const rawTongueG =
      rawTongue[fM2] * 0.1 + rawTongue[fM1] * 0.22 + rawTongue[f] * 0.36 + rawTongue[fP1] * 0.22 + rawTongue[fP2] * 0.1;
    const rawCurlG =
      rawCurl[fM2] * 0.1 + rawCurl[fM1] * 0.22 + rawCurl[f] * 0.36 + rawCurl[fP1] * 0.22 + rawCurl[fP2] * 0.1;
    const blade =
      rawBlade[fM2] * 0.1 + rawBlade[fM1] * 0.22 + rawBlade[f] * 0.36 + rawBlade[fP1] * 0.22 + rawBlade[fP2] * 0.1;
    // Expand dynamic reach: relax low vowel floor toward 0.0 and boost consonant peaks cleanly toward upper palate
    const tongue = clamp((rawTongueG - 0.12) / 0.62, 0, 1);
    const curl = clamp((rawCurlG - 0.10) / 0.64, 0, 1);

    // Smooth continuous acoustic stop-closure curve for bilabial M/B/P seal (avoids 0 -> 0.85 1-frame snap)
    const aheadOpen = rawOpen[f + lookWin <= lastIdx ? f + lookWin : lastIdx];
    const behindOpen = rawOpen[f >= lookWin ? f - lookWin : 0];
    const burstPeak = Math.max(aheadOpen, behindOpen);
    const valleyDepth = Math.min(aheadOpen, behindOpen) - open;
    const closeGate = 1 - smoothstep(0.06, 0.145, open);
    const burstGate = smoothstep(0.12, 0.24, burstPeak);
    const valleyGate = smoothstep(0.04, 0.13, valleyDepth);
    const lipPress = Math.max(closeGate * burstGate, closeGate * valleyGate) * clamp(0.86 - open * 3.2, 0.32, 0.88);

    // Smooth acoustic labiodental F/V cue: diffuse moderate-ZCR friction at low openness
    const labioOpenGate = smoothstep(0.025, 0.065, open) * (1 - smoothstep(0.14, 0.24, open));
    const labioHighGate = smoothstep(0.42, 0.52, rawHighRatio[f]) * (1 - smoothstep(0.60, 0.72, rawHighRatio[f]));
    const labioZcrGate = smoothstep(1400, 1720, rawZcr[f]) * (1 - smoothstep(2300, 2650, rawZcr[f]));
    const labioRiseGate = smoothstep(0.03, 0.11, aheadOpen - open);
    const labiodental = 0.7 * labioOpenGate * labioHighGate * labioZcrGate * labioRiseGate;

    const soundSensitivity = computeAcousticSoundSensitivity({
      lowRatio: rawLowRatio[f],
      midRatio: rawMidRatio[f],
      highRatio: rawHighRatio[f],
      zcrHz: rawZcr[f],
      spread,
      round,
      stress: rawStress[f],
      lipPress,
      labiodental,
    });

    const db =
      rawRms[f] > 0.001
        ? Math.max(-60, Math.round(20 * Math.log10(rawRms[f])))
        : -60;

    frames[f] = {
      openness: open,
      spread,
      roundness: round,
      tongueLift: tongue,
      tongueCurl: curl,
      tongueBlade: blade,
      tongueProtrusion: 0, // Never protrude tongue unprompted from raw audio alone
      lipPress,
      labiodental,
      speechRate: rate,
      stress: rawStress[f],
      soundSensitivity,
      volumeDb: db,
      peakHz: Math.round(Math.min(5000, rawZcr[f] * 0.5)),
      f0Hz: Math.round(smoothF0Hz[f]),
    };
  }

  // Zero-phase 3-tap conditioning on bilabial/labiodental channels + context-adaptive asymmetrical closing decay:
  // - Inside rapid connected speech or before an immediate next syllable: crisp ~30ms dip so beats stay distinct.
  // - Into real pauses / phrase endings: soft ~55ms breath-paced decay so jaw settles naturally.
  // (Taus shortened from 68/125ms: the longer holds smeared closures and
  // made the mouth lag the audio on syllable offsets.)
  if (frameCount >= 3) {
    const rawPressArr = new Float32Array(frameCount);
    const rawLabioArr = new Float32Array(frameCount);
    const rawOpenCopy = new Float32Array(frameCount);
    for (let f = 0; f < frameCount; f++) {
      rawPressArr[f] = frames[f].lipPress;
      rawLabioArr[f] = frames[f].labiodental;
      rawOpenCopy[f] = frames[f].openness;
    }
    const invFps = 1 / Math.max(20, fps);
    const pauseReleaseDecay = Math.exp(-invFps / (getParamValue('mouth.decay.pauseMs') / 1000));
    const fastValleyDecay = Math.exp(-invFps / (getParamValue('mouth.decay.fastMs') / 1000));
    const pauseCornerDecay = Math.exp(-invFps / (getParamValue('mouth.decay.cornerPauseMs') / 1000));
    const fastCornerDecay = Math.exp(-invFps / (getParamValue('mouth.decay.cornerFastMs') / 1000));
    const nextLook = Math.max(2, Math.round(fps * 0.065));
    for (let f = 0; f < frameCount; f++) {
      const fM = f > 0 ? f - 1 : 0;
      const fP = f + 1 < frameCount ? f + 1 : frameCount - 1;
      const pressBlur = rawPressArr[fM] * 0.22 + rawPressArr[f] * 0.56 + rawPressArr[fP] * 0.22;
      frames[f].lipPress = rawPressArr[f] > 0.62 ? Math.max(pressBlur, rawPressArr[f] * 0.94) : pressBlur;
      const labioBlur = rawLabioArr[fM] * 0.22 + rawLabioArr[f] * 0.56 + rawLabioArr[fP] * 0.22;
      frames[f].labiodental = rawLabioArr[f] > 0.58 ? Math.max(labioBlur, rawLabioArr[f] * 0.94) : labioBlur;
      if (f > 0 && frames[f].lipPress < 0.42 && frames[f].labiodental < 0.42) {
        const prev = frames[f - 1];
        const cur = frames[f];
        const lookIdx = f + nextLook < frameCount ? f + nextLook : frameCount - 1;
        const hasUpcomingSyllable = rawOpenCopy[lookIdx] > cur.openness + 0.06;
        const fastMode = hasUpcomingSyllable || cur.speechRate > 1.15;
        const openDecay = fastMode ? fastValleyDecay : pauseReleaseDecay;
        const cornerDecay = fastMode ? fastCornerDecay : pauseCornerDecay;
        if (cur.openness < prev.openness) {
          const fadedOpen = prev.openness * openDecay + cur.openness * (1 - openDecay);
          cur.openness = Math.max(cur.openness, fadedOpen);
        }
        if (Math.abs(cur.spread) < Math.abs(prev.spread)) {
          cur.spread = prev.spread * cornerDecay + cur.spread * (1 - cornerDecay);
        }
        if (cur.roundness < prev.roundness) {
          cur.roundness = prev.roundness * cornerDecay + cur.roundness * (1 - cornerDecay);
        }
      }
    }
    // Anticipation pass (timeline is precomputed, so we can look ahead): ease
    // into opening and start lip rounding early instead of snapping on onset.
    const openLead = Math.exp(-invFps / (getParamValue('mouth.anticipation.openMs') / 1000));
    const roundLead = Math.exp(-invFps / (getParamValue('mouth.anticipation.roundMs') / 1000));
    for (let f = frameCount - 2; f >= 0; f--) {
      const cur = frames[f];
      const next = frames[f + 1];
      if (cur.lipPress >= 0.42 || cur.labiodental >= 0.42) continue;
      if (next.openness > cur.openness) {
        cur.openness = next.openness * openLead + cur.openness * (1 - openLead);
      }
      if (next.roundness > cur.roundness) {
        cur.roundness = next.roundness * roundLead + cur.roundness * (1 - roundLead);
      }
    }
  }

  return {
    fps,
    duration,
    frames,
  };
}

function catmullRomClamped(p0: number, p1: number, p2: number, p3: number, t: number): number {
  const t2 = t * t;
  const t3 = t2 * t;
  const v =
    0.5 *
    (2 * p1 +
      (-p0 + p2) * t +
      (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 +
      (-p0 + 3 * p1 - 3 * p2 + p3) * t3);
  const lo = p1 < p2 ? p1 : p2;
  const hi = p1 > p2 ? p1 : p2;
  return v < lo ? lo : v > hi ? hi : v;
}

/**
 * Sample interpolated viseme state at exact playback timestamp into a reusable output object (zero GC).
 */
export function sampleTimelineAtInto(
  timeline: PrecomputedAudioTimeline,
  timeSec: number,
  sensitivity: number,
  out: VisemeState,
  verticalSensitivity = 1.0,
  horizontalSensitivity = 1.0
): VisemeState {
  const safeSens = Math.max(0, sensitivity);
  const safeVert = Math.max(0, verticalSensitivity);
  const safeHoriz = Math.max(0, horizontalSensitivity);
  const tDst = out.tongue ?? (out.tongue = { tipUp: 0.04, tipFront: 0.45, bladeUp: 0, bodyUp: 0.25, bodyFront: 0.5, curl: 0, groove: 0, lateral: 0 });
  if (
    safeSens <= 0.001 ||
    timeSec < 0 ||
    timeSec >= timeline.duration ||
    timeline.frames.length === 0
  ) {
    out.openness = 0;
    out.spread = 0;
    out.roundness = 0;
    out.tongueLift = 0.04;
    out.tongueCurl = 0;
    out.tongueBlade = 0;
    out.tongueProtrusion = 0;
    out.lipPress = 0;
    out.labiodental = 0;
    out.teethGap = 0;
    out.tongueBack = 0;
    tDst.tipUp = 0.04;
    tDst.tipFront = 0.45;
    tDst.bladeUp = 0;
    tDst.bodyUp = 0.25;
    tDst.bodyFront = 0.5;
    tDst.curl = 0;
    tDst.groove = 0;
    tDst.lateral = 0;
    out.speechRate = 1.0;
    out.stress = 0;
    out.soundSensitivity = 1.0;
    out.volumeDb = -60;
    out.peakHz = 0;
    out.f0Hz = 0;
    out.phonemeEdgeA = undefined;
    out.phonemeEdgeWA = 0;
    out.phonemeEdgeB = undefined;
    out.phonemeEdgeWB = 0;
    return out;
  }
  const n = timeline.frames.length;
  const exactIdx = timeSec * timeline.fps;
  const i1 = Math.min(n - 1, Math.max(0, Math.floor(exactIdx)));
  const i0 = Math.max(0, i1 - 1);
  const i2 = Math.min(n - 1, i1 + 1);
  const i3 = Math.min(n - 1, i1 + 2);
  const t = exactIdx - i1;

  const p0 = timeline.frames[i0];
  const a = timeline.frames[i1];
  const b = timeline.frames[i2];
  const p3 = timeline.frames[i3];

  const rawOpen = catmullRomClamped(p0.openness, a.openness, b.openness, p3.openness, t);
  const stress = a.stress + (b.stress - a.stress) * t;
  const sensA = Number.isFinite(a.soundSensitivity) ? a.soundSensitivity! : 1.0;
  const sensB = Number.isFinite(b.soundSensitivity) ? b.soundSensitivity! : 1.0;
  const soundSensitivity = sensA + (sensB - sensA) * t;
  const scaledOpen = clamp(
    applyDynamicSensitivityCurve(rawOpen, safeSens, soundSensitivity) * safeVert,
    0,
    1
  );
  const shapeScale = safeSens < 1 ? Math.pow(safeSens, 0.7) : 1;

  const interpTongue = catmullRomClamped(p0.tongueLift, a.tongueLift, b.tongueLift, p3.tongueLift, t);
  out.openness = scaledOpen;
  out.spread = applyHorizontalSpread(
    catmullRomClamped(p0.spread, a.spread, b.spread, p3.spread, t) * shapeScale,
    safeHoriz
  );
  out.roundness = applyHorizontalRoundness(
    catmullRomClamped(p0.roundness, a.roundness, b.roundness, p3.roundness, t) * shapeScale,
    safeHoriz
  );
  out.tongueLift = 0.04 + (interpTongue - 0.04) * shapeScale;
  out.tongueCurl = catmullRomClamped(p0.tongueCurl, a.tongueCurl, b.tongueCurl, p3.tongueCurl, t) * shapeScale;
  out.tongueBlade = catmullRomClamped(p0.tongueBlade, a.tongueBlade, b.tongueBlade, p3.tongueBlade, t) * shapeScale;
  out.tongueProtrusion =
    catmullRomClamped(p0.tongueProtrusion, a.tongueProtrusion, b.tongueProtrusion, p3.tongueProtrusion, t) * shapeScale;
  // Old frames without teethGap default to openness*0.8; tongueBack defaults 0
  out.teethGap = clamp(
    catmullRomClamped(p0.teethGap ?? p0.openness * 0.8, a.teethGap ?? a.openness * 0.8, b.teethGap ?? b.openness * 0.8, p3.teethGap ?? p3.openness * 0.8, t) * shapeScale,
    0, 1
  );
  out.tongueBack = clamp(
    catmullRomClamped(p0.tongueBack ?? 0, a.tongueBack ?? 0, b.tongueBack ?? 0, p3.tongueBack ?? 0, t) * shapeScale,
    0, 1
  );
  const t0 = p0.tongue;
  const t1 = a.tongue;
  const t2 = b.tongue;
  const t3 = p3.tongue;
  if (t0 || t1 || t2 || t3) {
    tDst.tipUp = 0.04 + (catmullRomClamped(t0?.tipUp ?? 0.04, t1?.tipUp ?? 0.04, t2?.tipUp ?? 0.04, t3?.tipUp ?? 0.04, t) - 0.04) * shapeScale;
    tDst.tipFront = 0.45 + (catmullRomClamped(t0?.tipFront ?? 0.45, t1?.tipFront ?? 0.45, t2?.tipFront ?? 0.45, t3?.tipFront ?? 0.45, t) - 0.45) * shapeScale;
    tDst.bladeUp = catmullRomClamped(t0?.bladeUp ?? 0, t1?.bladeUp ?? 0, t2?.bladeUp ?? 0, t3?.bladeUp ?? 0, t) * shapeScale;
    tDst.bodyUp = 0.25 + (catmullRomClamped(t0?.bodyUp ?? 0.25, t1?.bodyUp ?? 0.25, t2?.bodyUp ?? 0.25, t3?.bodyUp ?? 0.25, t) - 0.25) * shapeScale;
    tDst.bodyFront = 0.5 + (catmullRomClamped(t0?.bodyFront ?? 0.5, t1?.bodyFront ?? 0.5, t2?.bodyFront ?? 0.5, t3?.bodyFront ?? 0.5, t) - 0.5) * shapeScale;
    tDst.curl = catmullRomClamped(t0?.curl ?? 0, t1?.curl ?? 0, t2?.curl ?? 0, t3?.curl ?? 0, t) * shapeScale;
    tDst.groove = catmullRomClamped(t0?.groove ?? 0, t1?.groove ?? 0, t2?.groove ?? 0, t3?.groove ?? 0, t) * shapeScale;
    tDst.lateral = catmullRomClamped(t0?.lateral ?? 0, t1?.lateral ?? 0, t2?.lateral ?? 0, t3?.lateral ?? 0, t) * shapeScale;
  } else {
    tDst.tipUp = 0.04;
    tDst.tipFront = 0.45;
    tDst.bladeUp = 0;
    tDst.bodyUp = 0.25;
    tDst.bodyFront = 0.5;
    tDst.curl = 0;
    tDst.groove = 0;
    tDst.lateral = 0;
  }
  out.lipPress = catmullRomClamped(p0.lipPress, a.lipPress, b.lipPress, p3.lipPress, t) * shapeScale;
  out.labiodental = catmullRomClamped(p0.labiodental, a.labiodental, b.labiodental, p3.labiodental, t) * shapeScale;
  out.speechRate = a.speechRate + (b.speechRate - a.speechRate) * t;
  out.stress = stress * shapeScale;
  out.soundSensitivity = soundSensitivity;
  out.volumeDb = Math.round(a.volumeDb + (b.volumeDb - a.volumeDb) * t);
  out.peakHz = Math.round(a.peakHz + (b.peakHz - a.peakHz) * t);
  const f0A = a.f0Hz ?? 0;
  const f0B = b.f0Hz ?? 0;
  out.f0Hz =
    f0A > 0 && f0B > 0
      ? Math.round(f0A + (f0B - f0A) * t)
      : Math.round(t < 0.5 ? f0A : f0B);
  const pEa = a.phonemeEdgeA ?? a.phonemeEdgeB;
  const pEb = b.phonemeEdgeA ?? b.phonemeEdgeB;
  if (pEa || pEb) {
    const wa = (pEa ? Math.max(a.phonemeEdgeWA ?? 0, a.phonemeEdgeWB ?? 0) * (1 - t) : 0);
    const wb = (pEb ? Math.max(b.phonemeEdgeWA ?? 0, b.phonemeEdgeWB ?? 0) * t : 0);
    if (pEa && pEb && pEa === pEb) {
      out.phonemeEdgeA = pEa;
      out.phonemeEdgeWA = Math.min(1, wa + wb);
      out.phonemeEdgeB = undefined;
      out.phonemeEdgeWB = 0;
    } else {
      out.phonemeEdgeA = wa > 0.001 ? pEa : undefined;
      out.phonemeEdgeWA = wa > 0.001 ? wa : 0;
      out.phonemeEdgeB = wb > 0.001 ? pEb : undefined;
      out.phonemeEdgeWB = wb > 0.001 ? wb : 0;
    }
  } else {
    out.phonemeEdgeA = undefined;
    out.phonemeEdgeWA = 0;
    out.phonemeEdgeB = undefined;
    out.phonemeEdgeWB = 0;
  }
  return out;
}

/**
 * Sample interpolated viseme state at exact playback timestamp.
 */
export function sampleTimelineAt(
  timeline: PrecomputedAudioTimeline,
  timeSec: number,
  sensitivity: number,
  verticalSensitivity = 1.0,
  horizontalSensitivity = 1.0
): VisemeState {
  return sampleTimelineAtInto(
    timeline,
    timeSec,
    sensitivity,
    createEmptyVisemeState(),
    verticalSensitivity,
    horizontalSensitivity
  );
}


