// Planner + expression map (plan §4/§5): turn continuous emotion output
// into per-region channels with physiological timing — brows/eyes react
// first, mouth corners lag 80-150ms, head follows, breath/blink track
// arousal. Speech keeps lip priority: emotion only adds mouth-corner /
// lower-face tint, and bilabial closure is never weakened (the registry
// constraint + renderer seal still own closure; corner channel is additive
// and zeroed while press is high).
import type { EmotionOutput } from './state';

export interface EmotionChannels {
  /** Intensity seen by brows/eyes (fast attack). */
  eyeIntensity: number;
  /** Intensity seen by mouth corners/lower face (delayed). */
  mouthIntensity: number;
  /** Additive mouth-corner lift -1..1 (valence-driven, delayed). */
  mouthCorner: number;
  /** Additive brow raise -1..1 (arousal/valence, immediate). */
  browRaise: number;
  /** Head roll/pitch offsets in degrees (slow follow). */
  headRollDeg: number;
  headPitchDeg: number;
  /** Multipliers around 1.0 driven by arousal. */
  breathRateMul: number;
  blinkRateMul: number;
  /** Arousal -1..1 for ocular breath/blink coupling. */
  arousal: number;
}

interface DelaySample { t: number; value: number }

const MOUTH_DELAY_MS = 120; // plan: corners 80-150ms after brows/eyes
const HEAD_DELAY_MS = 220;

export class EmotionPlanner {
  private eyeIntensity = 0.55;
  private mouthHistory: DelaySample[] = [];
  private headHistory: DelaySample[] = [];
  private mouthCornerSmooth = 0;

  /**
   * @param speaking speech lip-sync is live: corner tint is damped so it
   *   can never fight viseme shapes or closure.
   * @param press bilabial press 0..1: corner channel zeroes near closure.
   */
  plan(output: EmotionOutput, nowMs: number, dtMs: number, speaking: boolean, press: number): EmotionChannels {
    const dt = Math.max(0, Math.min(250, dtMs));
    // Brows/eyes: fast attack (~90ms), slower release.
    const tau = output.intensity > this.eyeIntensity ? 90 : 320;
    const k = dt > 0 ? 1 - Math.exp(-dt / tau) : 0;
    this.eyeIntensity += (output.intensity - this.eyeIntensity) * k;

    this.mouthHistory.push({ t: nowMs, value: output.intensity });
    this.headHistory.push({ t: nowMs, value: output.vad.v });
    const mouthIntensity = sampleDelayed(this.mouthHistory, nowMs - MOUTH_DELAY_MS, output.intensity);
    const delayedValence = sampleDelayed(this.headHistory, nowMs - HEAD_DELAY_MS, output.vad.v);
    prune(this.mouthHistory, nowMs - 600);
    prune(this.headHistory, nowMs - 800);

    const closureGuard = press >= 0.6 ? 0 : 1 - press / 0.6;
    const speechDamp = speaking ? 0.65 : 1;
    const cornerTarget = clamp(
      delayedValence * 0.78 * mouthIntensity, -1, 1,
    ) * closureGuard * speechDamp;
    const ck = dt > 0 ? 1 - Math.exp(-dt / 120) : 0;
    this.mouthCornerSmooth += (cornerTarget - this.mouthCornerSmooth) * ck;

    const arousal = clamp(output.vad.a, -1, 1);
    return {
      eyeIntensity: clamp(this.eyeIntensity, 0, 1),
      mouthIntensity: clamp(mouthIntensity, 0, 1),
      mouthCorner: this.mouthCornerSmooth,
      browRaise: clamp(arousal * 0.48 + Math.max(0, output.vad.v) * 0.22, -1, 1) * this.eyeIntensity,
      // Gentle tilt toward positive valence, slight bow when dominance drops.
      headRollDeg: clamp(delayedValence * 4.2, -5.5, 5.5) * mouthIntensity,
      headPitchDeg: clamp(output.vad.d * 3.0, -4.0, 4.0) * mouthIntensity,
      breathRateMul: clamp(1 + arousal * 0.45, 0.55, 1.6),
      blinkRateMul: clamp(1 + arousal * 0.4, 0.6, 1.55),
      arousal,
    };
  }
}

function sampleDelayed(history: DelaySample[], atMs: number, fallback: number): number {
  let value = fallback;
  for (const s of history) {
    if (s.t <= atMs) value = s.value;
    else break;
  }
  return value;
}

function prune(history: DelaySample[], beforeMs: number): void {
  let i = 0;
  while (i < history.length - 1 && history[i + 1].t < beforeMs) i += 1;
  if (i > 0) history.splice(0, i);
}

function clamp(n: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, Number.isFinite(n) ? n : 0));
}
