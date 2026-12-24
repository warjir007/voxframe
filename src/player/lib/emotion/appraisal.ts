// Appraisal: turn raw inputs (LLM markers, text classification, prosody,
// manual picks, conversation context) into a fused VAD event target.
//
// Rules from the plan (§2):
// - sources are confidence-weighted; low confidence falls back to mood;
// - the character's emotion is a *response* to the user, not a copy:
//   an angry user gets concern, a sad user gets warmth, etc.;
// - manual instruction outranks everything (enforced by the caller's
//   priority slot; appraisal only shapes the target).
import type { AvatarExpression } from '../../../core/types';
import {
  EMOTION_ANCHORS, clampVad, resolveEmotionLabel, vadLerp, vadScale,
  type Vad,
} from './anchors';

export type EmotionSource =
  | 'manual' // user picked a preset — highest priority
  | 'llm' // structured marker from the model (tool call / JSON)
  | 'explicit' // AI tool / chat / TTS init (legacy discrete producers)
  | 'schedule' // scripted expression schedule during playback
  | 'text' // keyword/text classification fallback
  | 'prosody' // voice pitch/energy/rate — mainly arousal
  | 'context'; // conversation topic / appraisal of user state

export interface EmotionMarker {
  emotion?: string;
  intensity?: number; // 0..1
  v?: number;
  a?: number;
  d?: number;
  span?: [number, number];
  reason?: string;
  confidence?: number; // 0..1
}

export interface EmotionEvent {
  source: EmotionSource;
  /** Appraised target in VAD space (before personality scaling). */
  target: Vad;
  label: AvatarExpression;
  intensity: number; // 0..1
  confidence: number; // 0..1
  reason?: string;
  span?: [number, number];
  nowMs: number;
}

const clamp01 = (n: number, fallback: number) =>
  Number.isFinite(n) ? Math.max(0, Math.min(1, n)) : fallback;

/**
 * Validate an untrusted LLM marker. Returns null when it carries neither a
 * known label nor usable VAD numbers, so callers fall back to prosody/text.
 */
export function parseEmotionMarker(raw: unknown): EmotionMarker | null {
  if (!raw || typeof raw !== 'object') return null;
  const m = raw as Record<string, unknown>;
  const label = resolveEmotionLabel(m.emotion);
  const num = (x: unknown) => (typeof x === 'number' && Number.isFinite(x) ? x : undefined);
  const v = num(m.v); const a = num(m.a); const d = num(m.d);
  if (!label && v === undefined && a === undefined) return null;
  const spanRaw = Array.isArray(m.span) ? m.span : undefined;
  const span: [number, number] | undefined =
    spanRaw && typeof spanRaw[0] === 'number' && typeof spanRaw[1] === 'number'
      ? [spanRaw[0], spanRaw[1]]
      : undefined;
  return {
    emotion: label ?? undefined,
    intensity: clamp01(num(m.intensity) ?? 0.6, 0.6),
    v, a, d, span,
    reason: typeof m.reason === 'string' ? m.reason.slice(0, 120) : undefined,
    confidence: clamp01(num(m.confidence) ?? 0.8, 0.8),
  };
}

/** Extract a JSON emotion marker embedded in reply text, if present. */
export function extractEmotionMarkerFromText(text: string): EmotionMarker | null {
  const match = text.match(/\{[^{}]*"emotion"\s*:[^{}]*\}/);
  if (!match) return null;
  try {
    return parseEmotionMarker(JSON.parse(match[0]));
  } catch {
    return null;
  }
}

/**
 * Appraise a marker into an event. Explicit VAD wins over the label anchor;
 * intensity scales distance from neutral so a mild marker stays mild.
 */
export function appraiseMarker(
  marker: EmotionMarker,
  source: EmotionSource,
  nowMs: number,
): EmotionEvent {
  const label = resolveEmotionLabel(marker.emotion) ?? 'neutral';
  const anchor = EMOTION_ANCHORS[label];
  const intensity = clamp01(marker.intensity ?? 0.6, 0.6);
  const raw: Vad = {
    v: marker.v ?? anchor.v,
    a: marker.a ?? anchor.a,
    d: marker.d ?? anchor.d,
  };
  // Intensity 0.6 ≈ the historical default preset strength; scale so that
  // 1.0 reaches the anchor and 0.3 is a faint tint.
  const scaled = vadScale(clampVad(raw), 0.35 + 0.65 * intensity);
  return {
    source,
    target: scaled,
    label,
    intensity,
    confidence: clamp01(marker.confidence ?? 0.8, 0.8),
    reason: marker.reason,
    span: marker.span,
    nowMs,
  };
}

export function appraiseLabel(
  label: AvatarExpression,
  intensity: number,
  source: EmotionSource,
  nowMs: number,
  confidence = 0.8,
): EmotionEvent {
  return appraiseMarker({ emotion: label, intensity, confidence }, source, nowMs);
}

/**
 * Prosody appraisal: pitch/energy/rate mostly say how *aroused* the voice
 * is, not its valence. Returns an arousal-only target; valence/dominance
 * are left to stronger sources during fusion.
 */
export function appraiseProsody(input: {
  /** 0..1 vocal energy (volume + emphasis). */
  energy01: number;
  /** -1..1 pitch deviation from the speaker baseline, if known. */
  pitchNorm?: number;
  /** Speech rate relative to 1.0 baseline. */
  rateRatio?: number;
  nowMs: number;
}): EmotionEvent {
  const energy = clamp01(input.energy01, 0.3);
  const pitch = Math.max(-1, Math.min(1, input.pitchNorm ?? 0));
  const rate = Math.max(0.5, Math.min(2, input.rateRatio ?? 1));
  const arousal = Math.max(-1, Math.min(1,
    (energy - 0.38) * 1.5 + pitch * 0.35 + (rate - 1) * 0.5));
  return {
    source: 'prosody',
    target: { v: 0, a: arousal, d: 0 },
    label: arousal > 0.45 ? 'excited' : arousal < -0.45 ? 'fatigued' : 'neutral',
    intensity: Math.abs(arousal),
    // Prosody alone is weak evidence for a full emotion change.
    confidence: 0.35,
    reason: 'prosody',
    nowMs: input.nowMs,
  };
}

/**
 * Response appraisal: how the character should feel *in reply* to the
 * user's apparent state — deliberately not mirroring (plan §2/§6).
 * Crisis/sad topics stay steady and warm, never theatrical.
 */
const USER_RESPONSE: Partial<Record<AvatarExpression, { label: AvatarExpression; intensity: number }>> = {
  angry: { label: 'thoughtful', intensity: 0.45 }, // concern, not counter-anger
  sad: { label: 'trust', intensity: 0.5 }, // steady warmth
  anxious: { label: 'trust', intensity: 0.45 },
  ashamed: { label: 'trust', intensity: 0.5 },
  fatigued: { label: 'thoughtful', intensity: 0.4 },
  confused: { label: 'curious', intensity: 0.5 },
  joy: { label: 'happy', intensity: 0.65 }, // shared, slightly damped
  excited: { label: 'happy', intensity: 0.6 },
  bored: { label: 'curious', intensity: 0.45 },
  suspicious: { label: 'thoughtful', intensity: 0.45 },
  shocked: { label: 'thoughtful', intensity: 0.5 },
};

export function appraiseUserState(
  userLabel: AvatarExpression,
  intensity: number,
  nowMs: number,
): EmotionEvent {
  const response = USER_RESPONSE[userLabel] ?? { label: 'thoughtful' as AvatarExpression, intensity: 0.4 };
  const event = appraiseLabel(response.label, response.intensity * clamp01(intensity, 0.6), 'context', nowMs, 0.55);
  event.reason = `response to user ${userLabel}`;
  return event;
}

export interface FusedTarget {
  target: Vad;
  label: AvatarExpression;
  intensity: number;
  /** Per-source contribution weights (sum ≈ 1) for the debug panel. */
  contributions: Partial<Record<EmotionSource, number>>;
  reason?: string;
}

/**
 * Confidence-weighted fusion. Each event pulls the target toward itself in
 * proportion to confidence × source weight; whatever confidence is missing
 * falls back to the current mood (plan §2). Prosody only moves arousal.
 */
const SOURCE_WEIGHT: Record<EmotionSource, number> = {
  manual: 100,
  llm: 1.0,
  explicit: 0.95,
  schedule: 0.9,
  text: 0.55,
  context: 0.6,
  prosody: 0.4,
};

export function fuseEvents(events: readonly EmotionEvent[], mood: Vad): FusedTarget | null {
  if (events.length === 0) return null;
  const manual = events.find((e) => e.source === 'manual');
  if (manual) {
    return {
      target: manual.target, label: manual.label, intensity: manual.intensity,
      contributions: { manual: 1 }, reason: manual.reason,
    };
  }
  let totalWeight = 0;
  let acc: Vad = { v: 0, a: 0, d: 0 };
  let arousalAcc = 0;
  let arousalWeight = 0;
  const contributions: Partial<Record<EmotionSource, number>> = {};
  let best: EmotionEvent | null = null;
  let bestWeight = -1;
  for (const e of events) {
    const w = SOURCE_WEIGHT[e.source] * Math.max(0.02, e.confidence);
    contributions[e.source] = (contributions[e.source] ?? 0) + w;
    if (e.source === 'prosody') {
      arousalAcc += e.target.a * w;
      arousalWeight += w;
      continue;
    }
    totalWeight += w;
    acc = { v: acc.v + e.target.v * w, a: acc.a + e.target.a * w, d: acc.d + e.target.d * w };
    if (w > bestWeight) { bestWeight = w; best = e; }
  }
  // Missing confidence mass falls back to mood instead of neutral.
  const moodWeight = Math.max(0, 1 - totalWeight);
  const denom = totalWeight + moodWeight;
  let target: Vad = denom > 0
    ? {
        v: (acc.v + mood.v * moodWeight) / denom,
        a: (acc.a + mood.a * moodWeight) / denom,
        d: (acc.d + mood.d * moodWeight) / denom,
      }
    : { ...mood };
  if (arousalWeight > 0) {
    const prosodyA = arousalAcc / arousalWeight;
    const blend = Math.min(0.5, arousalWeight);
    target = { ...target, a: target.a * (1 - blend) + prosodyA * blend };
  }
  const contribSum = Object.values(contributions).reduce((s, x) => s + (x ?? 0), 0) + moodWeight;
  for (const k of Object.keys(contributions) as EmotionSource[]) {
    contributions[k] = (contributions[k] ?? 0) / contribSum;
  }
  return {
    target: clampVad(target),
    label: best?.label ?? 'neutral',
    intensity: best?.intensity ?? 0.5,
    contributions,
    reason: best?.reason,
  };
}

/** Blend a fused target with personality: baseline + mood + sensitivity×event. */
export function applyPersonality(
  fused: Vad,
  mood: Vad,
  personality: { baseline: Vad; sensitivity: number },
): Vad {
  const eventPart: Vad = {
    v: (fused.v - mood.v) * personality.sensitivity,
    a: (fused.a - mood.a) * personality.sensitivity,
    d: (fused.d - mood.d) * personality.sensitivity,
  };
  return clampVad(vadLerp(
    {
      v: personality.baseline.v + mood.v + eventPart.v,
      a: personality.baseline.a + mood.a + eventPart.a,
      d: personality.baseline.d + mood.d + eventPart.d,
    },
    fused,
    0.55,
  ));
}
