// Emotion anchors: labels are points in continuous VAD space, not states.
// V = valence (pleasure), A = arousal, D = dominance/control, each -1..1.
// The discrete AvatarExpression set stays the renderer's vocabulary; the
// emotion engine moves continuously through VAD and only *names* the
// nearest anchor (with hysteresis) for the existing expression channels.
import type { AvatarExpression } from '../../../core/types';

export interface Vad {
  v: number;
  a: number;
  d: number;
}

export const VAD_NEUTRAL: Vad = { v: 0, a: 0, d: 0 };

export function clampVad(x: Vad): Vad {
  const c = (n: number) => Math.max(-1, Math.min(1, Number.isFinite(n) ? n : 0));
  return { v: c(x.v), a: c(x.a), d: c(x.d) };
}

export function vadDistance(x: Vad, y: Vad): number {
  return Math.hypot(x.v - y.v, x.a - y.a, (x.d - y.d) * 0.7);
}

export function vadLerp(x: Vad, y: Vad, t: number): Vad {
  return {
    v: x.v + (y.v - x.v) * t,
    a: x.a + (y.a - x.a) * t,
    d: x.d + (y.d - x.d) * t,
  };
}

export function vadScale(x: Vad, s: number): Vad {
  return { v: x.v * s, a: x.a * s, d: x.d * s };
}

export function vadAdd(x: Vad, y: Vad): Vad {
  return clampVad({ v: x.v + y.v, a: x.a + y.a, d: x.d + y.d });
}

/** Anchor position per expression label (starting values, calibrate live). */
export const EMOTION_ANCHORS: Record<AvatarExpression, Vad> = {
  neutral: { v: 0, a: 0, d: 0 },
  joy: { v: 0.85, a: 0.55, d: 0.35 },
  happy: { v: 0.65, a: 0.3, d: 0.3 },
  excited: { v: 0.75, a: 0.9, d: 0.45 },
  playful: { v: 0.6, a: 0.55, d: 0.4 },
  surprise: { v: 0.15, a: 0.85, d: -0.25 },
  thoughtful: { v: 0.05, a: -0.05, d: 0.15 },
  confused: { v: -0.25, a: 0.3, d: -0.45 },
  angry: { v: -0.75, a: 0.8, d: 0.55 },
  energy: { v: 0.45, a: 0.85, d: 0.6 },
  sarcastic: { v: -0.3, a: 0.25, d: 0.55 },
  sad: { v: -0.7, a: -0.45, d: -0.5 },
  shocked: { v: -0.35, a: 0.95, d: -0.6 },
  confident: { v: 0.45, a: 0.35, d: 0.8 },
  curious: { v: 0.3, a: 0.45, d: 0.1 },
  amused: { v: 0.55, a: 0.4, d: 0.35 },
  shy: { v: 0.2, a: 0.3, d: -0.55 },
  bored: { v: -0.35, a: -0.65, d: -0.1 },
  skeptical: { v: -0.3, a: 0.1, d: 0.45 },
  trust: { v: 0.55, a: -0.05, d: 0.25 },
  anxious: { v: -0.55, a: 0.65, d: -0.65 },
  fatigued: { v: -0.4, a: -0.8, d: -0.35 },
  ashamed: { v: -0.6, a: 0.15, d: -0.75 },
  suspicious: { v: -0.45, a: 0.35, d: 0.3 },
};

/** Extra label vocabulary from LLM markers that has no renderer preset. */
export const EMOTION_LABEL_ALIASES: Record<string, AvatarExpression> = {
  concern: 'thoughtful',
  concerned: 'thoughtful',
  worried: 'anxious',
  calm: 'trust',
  thinking: 'thoughtful',
  joyful: 'joy',
  pleased: 'happy',
  cheerful: 'happy',
  surprised: 'surprise',
  mad: 'angry',
  furious: 'angry',
  fear: 'anxious',
  disgust: 'sarcastic',
  love: 'joy',
  proud: 'confident',
  tired: 'fatigued',
};

export function resolveEmotionLabel(raw: unknown): AvatarExpression | null {
  if (typeof raw !== 'string') return null;
  const key = raw.toLowerCase().trim();
  if (key in EMOTION_ANCHORS) return key as AvatarExpression;
  return EMOTION_LABEL_ALIASES[key] ?? null;
}

export interface DynamicsProfile {
  /** Time constant to reach a new target (ms). Plan range 150-400. */
  attackMs: number;
  /** How long the emotion holds before decay starts (ms). 500-2000. */
  holdMs: number;
  /** Time constant decaying back toward baseline+mood (ms). 2000-6000. */
  decayMs: number;
}

const DEFAULT_DYNAMICS: DynamicsProfile = { attackMs: 280, holdMs: 1100, decayMs: 3600 };

/** Per-emotion dynamics: surprise is fast, sadness is slow (plan §3). */
export const EMOTION_DYNAMICS: Partial<Record<AvatarExpression, DynamicsProfile>> = {
  surprise: { attackMs: 150, holdMs: 600, decayMs: 2200 },
  shocked: { attackMs: 150, holdMs: 700, decayMs: 2600 },
  excited: { attackMs: 200, holdMs: 900, decayMs: 3000 },
  joy: { attackMs: 240, holdMs: 1200, decayMs: 3400 },
  angry: { attackMs: 200, holdMs: 1000, decayMs: 3800 },
  anxious: { attackMs: 260, holdMs: 1400, decayMs: 4600 },
  sad: { attackMs: 400, holdMs: 2000, decayMs: 6000 },
  ashamed: { attackMs: 380, holdMs: 1800, decayMs: 5600 },
  fatigued: { attackMs: 400, holdMs: 2000, decayMs: 6000 },
  bored: { attackMs: 380, holdMs: 1800, decayMs: 5200 },
  thoughtful: { attackMs: 340, holdMs: 1600, decayMs: 4400 },
  trust: { attackMs: 360, holdMs: 1800, decayMs: 5000 },
  shy: { attackMs: 300, holdMs: 1300, decayMs: 4000 },
};

export function dynamicsFor(label: AvatarExpression): DynamicsProfile {
  return EMOTION_DYNAMICS[label] ?? DEFAULT_DYNAMICS;
}

/**
 * Personality — the slowest timescale. Baseline is where the character
 * rests, sensitivity scales event appraisal, expressiveness scales how
 * much of the internal state shows, recovery scales decay speed.
 * Values come from registry tuning params (emotion.*) so the generated
 * panel is the single editing entry point.
 */
export interface Personality {
  baseline: Vad;
  sensitivity: number; // 0..2, default 1
  expressiveness: number; // 0..2, default 1
  recovery: number; // 0.25..3, default 1 (higher = faster decay)
}

export const DEFAULT_PERSONALITY: Personality = {
  baseline: { v: 0.08, a: 0, d: 0.1 },
  sensitivity: 1,
  expressiveness: 1,
  recovery: 1,
};
