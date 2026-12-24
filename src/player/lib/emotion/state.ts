// Emotion state machine — three timescales (plan §1/§3):
//   personality (static) -> mood (minutes) -> emotion (seconds).
// The engine owns continuous VAD state with attack/hold/decay dynamics,
// label hysteresis, reversal-through-neutral, and slow mood accumulation.
// It never writes render parameters; planner/expressionMap turn its output
// into per-region channels that parameterLayer submits as registry intents.
import type { AvatarExpression } from '../../../core/types';
import {
  DEFAULT_PERSONALITY, EMOTION_ANCHORS, clampVad, dynamicsFor,
  vadDistance, vadLerp, type Personality, type Vad,
} from './anchors';
import {
  applyPersonality, fuseEvents,
  type EmotionEvent, type EmotionSource, type FusedTarget,
} from './appraisal';

export interface EmotionOutput {
  /** Current continuous state (post expressiveness scaling for display). */
  vad: Vad;
  mood: Vad;
  /** Nearest anchor label, hysteresis-filtered. */
  label: AvatarExpression;
  /** 0..1 display intensity derived from distance to baseline+mood. */
  intensity: number;
  contributions: Partial<Record<EmotionSource, number>>;
  reason?: string;
  /** True while a manual pick locks the state. */
  manualLock: boolean;
}

interface ActiveEvent {
  event: EmotionEvent;
  expiresMs: number;
}

const EVENT_TTL_MS: Record<EmotionSource, number> = {
  manual: Number.POSITIVE_INFINITY,
  llm: 4200,
  explicit: 3600,
  schedule: 900, // continuous producer re-asserts
  text: 3600,
  context: 6000,
  prosody: 700,
};

/** Label switch needs to beat the incumbent by this VAD distance margin. */
const HYSTERESIS_MARGIN = 0.14;
/** Below this distance from rest, the label is neutral. */
const NEUTRAL_RADIUS = 0.16;
/** Mood absorbs emotion with this time constant (minutes scale). */
const MOOD_TAU_MS = 90_000;
const MOOD_GAIN = 0.45;

export class EmotionEngine {
  private personality: Personality = structuredClone(DEFAULT_PERSONALITY);
  private mood: Vad = { v: 0, a: 0, d: 0 };
  private state: Vad = { ...DEFAULT_PERSONALITY.baseline };
  private label: AvatarExpression = 'neutral';
  private events: ActiveEvent[] = [];
  private target: Vad = { ...DEFAULT_PERSONALITY.baseline };
  private targetLabel: AvatarExpression = 'neutral';
  private holdUntilMs = 0;
  private lastFused: FusedTarget | null = null;
  private manualLock = false;
  // Micro-expression / variation: seeded so replays are deterministic.
  private rngState = 0x9e3779b9;
  private micro: Vad = { v: 0, a: 0, d: 0 };
  private microUntilMs = 0;
  private nextMicroMs = 4000;
  private variationPhase = Math.random() * Math.PI * 2;

  setPersonality(p: Partial<Personality>): void {
    this.personality = {
      baseline: p.baseline ? clampVad(p.baseline) : this.personality.baseline,
      sensitivity: clampNum(p.sensitivity, 0, 2, this.personality.sensitivity),
      expressiveness: clampNum(p.expressiveness, 0, 2, this.personality.expressiveness),
      recovery: clampNum(p.recovery, 0.25, 3, this.personality.recovery),
    };
  }

  getPersonality(): Readonly<Personality> {
    return this.personality;
  }

  /** Submit an appraised event. Manual locks until released/replaced. */
  submit(event: EmotionEvent): void {
    if (event.source === 'manual') {
      this.manualLock = true;
      this.events = [{ event, expiresMs: Number.POSITIVE_INFINITY }];
    } else {
      if (this.manualLock) return; // manual is highest priority (plan §2)
      this.events = this.events.filter((e) => e.event.source !== event.source);
      this.events.push({ event, expiresMs: event.nowMs + EVENT_TTL_MS[event.source] });
    }
    this.retarget(event.nowMs);
  }

  releaseManual(nowMs: number): void {
    if (!this.manualLock) return;
    this.manualLock = false;
    this.events = this.events.filter((e) => e.event.source !== 'manual');
    this.retarget(nowMs);
  }

  reset(nowMs: number): void {
    this.events = [];
    this.manualLock = false;
    this.mood = { v: 0, a: 0, d: 0 };
    this.retarget(nowMs);
  }

  private retarget(nowMs: number): void {
    const fused = fuseEvents(this.events.map((e) => e.event), this.mood);
    this.lastFused = fused;
    if (!fused) {
      this.target = clampVad({
        v: this.personality.baseline.v + this.mood.v,
        a: this.personality.baseline.a + this.mood.a,
        d: this.personality.baseline.d + this.mood.d,
      });
      this.targetLabel = 'neutral';
      return;
    }
    let next = applyPersonality(fused.target, this.mood, this.personality);
    // Reversal through neutral: a strong valence flip passes near rest
    // instead of cutting straight across (plan §3).
    if (
      Math.sign(next.v) !== Math.sign(this.state.v) &&
      Math.abs(next.v) > 0.35 && Math.abs(this.state.v) > 0.35
    ) {
      next = { ...next, v: next.v * 0.25 };
      // The full target is re-asserted once state crosses neutral; the
      // event stays alive, so the next retarget/update completes the flip.
      this.pendingReversal = { target: applyPersonality(fused.target, this.mood, this.personality), label: fused.label };
    } else {
      this.pendingReversal = null;
    }
    this.target = next;
    this.targetLabel = fused.label;
    const dyn = dynamicsFor(fused.label);
    this.holdUntilMs = nowMs + dyn.holdMs;
  }

  private pendingReversal: { target: Vad; label: AvatarExpression } | null = null;

  /**
   * Advance one frame. dtMs is real elapsed time; dynamics are time
   * constants, so behaviour is frame-rate independent.
   */
  update(nowMs: number, dtMs: number): EmotionOutput {
    const dt = Math.max(0, Math.min(250, dtMs));
    // Expire stale events -> retarget toward baseline+mood (decay phase).
    const before = this.events.length;
    this.events = this.events.filter((e) => nowMs < e.expiresMs);
    if (this.events.length !== before) this.retarget(nowMs);

    if (this.pendingReversal && Math.abs(this.state.v) < 0.18) {
      this.target = this.pendingReversal.target;
      this.targetLabel = this.pendingReversal.label;
      this.pendingReversal = null;
      this.holdUntilMs = nowMs + dynamicsFor(this.targetLabel).holdMs;
    }

    const dyn = dynamicsFor(this.targetLabel);
    const attacking = vadDistance(this.state, this.target) > 0.02 && nowMs <= this.holdUntilMs + dyn.attackMs * 4;
    const tau = attacking
      ? dyn.attackMs
      : dyn.decayMs / this.personality.recovery;
    // During hold, stay near target; after hold with no live event the
    // target is already baseline+mood, so decay tau governs the return.
    const k = dt > 0 ? 1 - Math.exp(-dt / Math.max(30, tau)) : 0;
    this.state = clampVad(vadLerp(this.state, this.target, k));

    // Mood slowly absorbs the emotion state (plan §3), bounded gain so a
    // single outburst cannot repaint the whole session.
    if (dt > 0) {
      const mk = 1 - Math.exp(-dt / MOOD_TAU_MS);
      const rest = this.personality.baseline;
      this.mood = clampVad({
        v: this.mood.v + ((this.state.v - rest.v) * MOOD_GAIN - this.mood.v) * mk,
        a: this.mood.a + ((this.state.a - rest.a) * MOOD_GAIN - this.mood.a) * mk,
        d: this.mood.d + ((this.state.d - rest.d) * MOOD_GAIN - this.mood.d) * mk,
      });
    }

    this.updateMicro(nowMs);
    this.updateLabel();

    const rest: Vad = {
      v: this.personality.baseline.v + this.mood.v,
      a: this.personality.baseline.a + this.mood.a,
      d: this.personality.baseline.d + this.mood.d,
    };
    const dist = vadDistance(this.state, rest);
    const intensity = Math.max(0, Math.min(1,
      (0.18 + dist * 0.95) * this.personality.expressiveness));
    const display = clampVad({
      v: rest.v + (this.state.v - rest.v) * this.personality.expressiveness + this.micro.v,
      a: rest.a + (this.state.a - rest.a) * this.personality.expressiveness + this.micro.a,
      d: rest.d + (this.state.d - rest.d) * this.personality.expressiveness + this.micro.d,
    });
    const output: EmotionOutput = {
      vad: display,
      mood: { ...this.mood },
      label: this.manualLock && this.events[0] ? this.events[0].event.label : this.label,
      intensity: this.label === 'neutral' && !this.manualLock ? Math.min(intensity, 0.55) : intensity,
      contributions: this.lastFused?.contributions ?? {},
      reason: this.lastFused?.reason,
      manualLock: this.manualLock,
    };
    publishEmotionDebug(output, nowMs);
    return output;
  }

  private updateLabel(): void {
    const rest: Vad = {
      v: this.personality.baseline.v + this.mood.v,
      a: this.personality.baseline.a + this.mood.a,
      d: this.personality.baseline.d + this.mood.d,
    };
    if (vadDistance(this.state, rest) < NEUTRAL_RADIUS) {
      // Hysteresis on the way out too: don't flicker at the boundary.
      if (this.label === 'neutral' || vadDistance(this.state, rest) < NEUTRAL_RADIUS * 0.6) {
        this.label = 'neutral';
      }
      return;
    }
    let best: AvatarExpression = this.label;
    let bestDist = Number.POSITIVE_INFINITY;
    for (const [label, anchor] of Object.entries(EMOTION_ANCHORS) as [AvatarExpression, Vad][]) {
      if (label === 'neutral') continue;
      const d = vadDistance(this.state, anchor);
      if (d < bestDist) { bestDist = d; best = label; }
    }
    // The active target label wins ties: state is intensity-scaled toward
    // neutral, so raw nearest-anchor would rename joy->amused, sad->bored.
    if (this.targetLabel !== 'neutral') {
      const targetDist = vadDistance(this.state, EMOTION_ANCHORS[this.targetLabel]);
      if (targetDist <= bestDist + 0.28) best = this.targetLabel;
    }
    if (best === this.label) return;
    const incumbentDist = this.label === 'neutral'
      ? vadDistance(this.state, rest)
      : vadDistance(this.state, EMOTION_ANCHORS[this.label]);
    if (best === this.targetLabel || bestDist + HYSTERESIS_MARGIN < incumbentDist) {
      this.label = best;
    }
  }

  /** Short micro-expression pulses + slow random variation (plan §4). */
  private updateMicro(nowMs: number): void {
    if (nowMs >= this.nextMicroMs && !this.manualLock) {
      const r = () => (this.nextRandom() - 0.5) * 2;
      this.micro = { v: r() * 0.05, a: r() * 0.06, d: r() * 0.03 };
      this.microUntilMs = nowMs + 220 + this.nextRandom() * 380;
      this.nextMicroMs = nowMs + 3500 + this.nextRandom() * 6500;
    }
    if (nowMs > this.microUntilMs) {
      // Decay the pulse and keep a faint continuous variation so the same
      // emotion never renders identically twice.
      const t = nowMs / 1000;
      this.micro = {
        v: Math.sin(t * 0.9 + this.variationPhase) * 0.012,
        a: Math.sin(t * 1.3 + this.variationPhase * 2) * 0.014,
        d: 0,
      };
    }
  }

  private nextRandom(): number {
    // xorshift32 — deterministic per engine instance for replay tests.
    let x = this.rngState;
    x ^= x << 13; x ^= x >>> 17; x ^= x << 5;
    this.rngState = x >>> 0;
    return this.rngState / 0xffffffff;
  }
}

function clampNum(n: number | undefined, min: number, max: number, fallback: number): number {
  return n !== undefined && Number.isFinite(n) ? Math.max(min, Math.min(max, n)) : fallback;
}

// --- Debug publish (plan §7): latest output + VAD trajectory ring. ---
export interface EmotionDebugSnapshot {
  output: EmotionOutput;
  trajectory: { t: number; v: number; a: number; d: number }[];
}

let debugSnapshot: EmotionDebugSnapshot | null = null;
const debugListeners = new Set<() => void>();
let lastPublishMs = 0;

function publishEmotionDebug(output: EmotionOutput, nowMs: number): void {
  if (nowMs - lastPublishMs < 120) return; // panel refresh ~8Hz is plenty
  lastPublishMs = nowMs;
  const trajectory = debugSnapshot?.trajectory ?? [];
  trajectory.push({ t: nowMs, v: output.vad.v, a: output.vad.a, d: output.vad.d });
  while (trajectory.length > 240) trajectory.shift();
  debugSnapshot = { output, trajectory };
  for (const fn of debugListeners) fn();
}

export function getEmotionDebug(): EmotionDebugSnapshot | null {
  return debugSnapshot;
}

export function subscribeEmotionDebug(fn: () => void): () => void {
  debugListeners.add(fn);
  return () => debugListeners.delete(fn);
}
