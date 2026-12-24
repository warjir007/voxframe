// Curious / shy choreographed timelines (curious-shy plan §2-§6).
// Pure sampling: play() returns a cancellable handle; the engine sums the
// sampled offsets into BehaviorOffsets each frame. Amplitudes/timings get
// seeded ±20% variation so replays of a recording stay deterministic.
// Repeat within 20 s plays the short version (gaze + mouth corner only).
// Switching expression cross-blends over 400 ms from the current pose
// instead of returning to neutral first; cancel/interrupt exits smoothly.

import { ZERO_OFFSETS, type BehaviorOffsets } from './types';

export type ChoreographyId = 'curious' | 'shy';
export type CuriousVariant = 'standard' | 'puzzled' | 'surprised';
export type ChoreographyTrigger =
  | 'new-topic' | 'user-trailing' | 'agent-question' // -> curious
  | 'compliment' | 'playful-joke' | 'self-mistake'; // -> shy

export interface PlayOptions {
  /** 0.3 light / 0.6 clear / 1.0 exaggerated (cartoon). Continuous ok. */
  intensity?: number;
  side?: 'left' | 'right';
  variant?: CuriousVariant;
  /** Playback speed; 0.25 for the debug panel. */
  speed?: number;
  /** Force the short version regardless of the 20 s repeat rule. */
  short?: boolean;
}

export interface ChoreographyHandle {
  id: ChoreographyId;
  short: boolean;
  cancel: () => void;
  readonly done: boolean;
}

export interface ChoreographyContext {
  /** Shy is disabled for child users / serious topics (plan §5). */
  childUser?: boolean;
  seriousTopic?: boolean;
}

type Track = ReadonlyArray<readonly [number, number]>;

const smooth = (t: number) => t * t * (3 - 2 * t);

/** Smoothstep interpolation over [ms, value] keyframes. */
export function sampleTrack(track: Track, tMs: number): number {
  if (tMs <= track[0][0]) return track[0][1];
  for (let i = 1; i < track.length; i++) {
    if (tMs <= track[i][0]) {
      const [t0, v0] = track[i - 1];
      const [t1, v1] = track[i];
      return v0 + (v1 - v0) * smooth(Math.min(1, Math.max(0, (tMs - t0) / Math.max(1, t1 - t0))));
    }
  }
  return track[track.length - 1][1];
}

/** Blink pulse: 1 at centre, smooth in/out over ±halfWidth. */
function blinkPulse(tMs: number, centreMs: number, halfWidthMs = 90): number {
  const d = Math.abs(tMs - centreMs) / halfWidthMs;
  return d >= 1 ? 0 : smooth(1 - d);
}

interface Active {
  id: ChoreographyId;
  startMs: number;
  durationMs: number;
  intensity: number;
  sideSign: number;
  variant: CuriousVariant;
  speed: number;
  short: boolean;
  holdMs: number;
  ampJitter: number;
  /** Pose at switch time, blended out over 400 ms (curious->shy etc.). */
  fromPose: BehaviorOffsets | null;
  fromAtMs: number;
  cancelAtMs: number; // -1 = not cancelling
  done: boolean;
}

const REPEAT_WINDOW_MS = 20000;
const TRANSITION_MS = 400;
const EXIT_MS = 350;

export class ChoreographyPlayer {
  private active: Active | null = null;
  private lastFullAtMs: Partial<Record<ChoreographyId, number>> = {};
  private rngState: number;
  private context: ChoreographyContext = {};
  /** Last sampled offsets (for cross-transition starting pose). */
  private lastSample: BehaviorOffsets = { ...ZERO_OFFSETS };

  constructor(seed = 246813579) {
    this.rngState = seed >>> 0 || 1;
  }

  private rand(): number {
    let t = (this.rngState = (this.rngState + 0x6d2b79f5) >>> 0);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  setContext(ctx: ChoreographyContext): void {
    this.context = { ...ctx };
    if ((ctx.childUser || ctx.seriousTopic) && this.active?.id === 'shy') {
      this.active.cancelAtMs = -2; // mark; resolved against next tick time
    }
  }

  get playing(): ChoreographyId | null {
    return this.active && !this.active.done ? this.active.id : null;
  }

  /**
   * behavior.play('curious', { intensity: 0.6, side: 'left' })
   * Returns a cancellable handle, or null when gated (shy + child/serious).
   */
  play(id: ChoreographyId, nowMs: number, opts: PlayOptions = {}): ChoreographyHandle | null {
    if (id === 'shy' && (this.context.childUser || this.context.seriousTopic)) return null;
    const lastFull = this.lastFullAtMs[id] ?? -Infinity;
    const short = opts.short ?? (nowMs - lastFull < REPEAT_WINDOW_MS);
    if (!short) this.lastFullAtMs[id] = nowMs;
    const holdMs = 1000 + this.rand() * 1500; // curious hold 1-2.5 s
    const durationMs = short
      ? (id === 'curious' ? 1000 : 1400)
      : id === 'curious' ? 400 + holdMs + 800 : 8000; // shy blush decays ~5 s
    const active: Active = {
      id,
      startMs: nowMs,
      durationMs,
      intensity: Math.max(0, Math.min(1, opts.intensity ?? 0.6)),
      sideSign: opts.side === 'right' ? 1 : opts.side === 'left' ? -1 : (this.rand() < 0.5 ? -1 : 1),
      variant: opts.variant ?? 'standard',
      speed: Math.max(0.05, opts.speed ?? 1),
      short,
      holdMs,
      ampJitter: 0.8 + this.rand() * 0.4, // ±20%
      fromPose: this.active && !this.active.done ? { ...this.lastSample } : null,
      fromAtMs: nowMs,
      cancelAtMs: -1,
      done: false,
    };
    this.active = active;
    return {
      id,
      short,
      cancel: () => { if (active.cancelAtMs < 0) active.cancelAtMs = -2; },
      get done() { return active.done; },
    };
  }

  /** Context triggers (plan §2/§3). Returns the handle or null. */
  trigger(kind: ChoreographyTrigger, nowMs: number, intensity = 0.6): ChoreographyHandle | null {
    switch (kind) {
      case 'new-topic': return this.play('curious', nowMs, { intensity, variant: 'standard' });
      case 'user-trailing': return this.play('curious', nowMs, { intensity, variant: 'puzzled' });
      case 'agent-question': return this.play('curious', nowMs, { intensity });
      case 'compliment': return this.play('shy', nowMs, { intensity });
      case 'playful-joke': return this.play('shy', nowMs, { intensity: intensity * 0.85 });
      case 'self-mistake': return this.play('shy', nowMs, { intensity: intensity * 0.9 });
    }
  }

  cancel(nowMs: number): void {
    if (this.active && this.active.cancelAtMs < 0) this.active.cancelAtMs = nowMs;
  }

  reset(): void {
    this.active = null;
    this.lastFullAtMs = {};
    this.lastSample = { ...ZERO_OFFSETS };
  }

  /** Sum the active timeline into `out` (additive, like micro-actions). */
  apply(nowMs: number, out: BehaviorOffsets): void {
    const a = this.active;
    if (!a || a.done) { this.lastSample = { ...ZERO_OFFSETS }; return; }
    if (a.cancelAtMs === -2) a.cancelAtMs = nowMs;
    const t = (nowMs - a.startMs) * a.speed;
    const sample: BehaviorOffsets = { ...ZERO_OFFSETS };
    if (a.id === 'curious') this.sampleCurious(a, t, sample);
    else this.sampleShy(a, t, sample);

    // Cross-transition from the previous pose over 400 ms (plan §5).
    if (a.fromPose) {
      const k = Math.min(1, (nowMs - a.fromAtMs) / TRANSITION_MS);
      if (k < 1) {
        const w = 1 - smooth(k);
        for (const key of Object.keys(sample) as Array<keyof BehaviorOffsets>) {
          sample[key] = sample[key] * (1 - w) + a.fromPose[key] * w;
        }
      } else a.fromPose = null;
    }
    // Smooth exit on cancel / interrupt.
    if (a.cancelAtMs >= 0) {
      const k = (nowMs - a.cancelAtMs) / EXIT_MS;
      if (k >= 1) {
        a.done = true;
        this.active = null;
        this.lastSample = { ...ZERO_OFFSETS };
        return;
      }
      const w = 1 - smooth(Math.max(0, k));
      for (const key of Object.keys(sample) as Array<keyof BehaviorOffsets>) sample[key] *= w;
    }
    if (t >= a.durationMs) {
      a.done = true;
      this.active = null;
      this.lastSample = { ...ZERO_OFFSETS };
      return;
    }
    this.lastSample = { ...sample };
    for (const key of Object.keys(sample) as Array<keyof BehaviorOffsets>) {
      if (key === 'blink') out.blink = Math.max(out.blink, sample.blink);
      else out[key] += sample[key];
    }
  }

  private sampleCurious(a: Active, t: number, o: BehaviorOffsets): void {
    const k = a.intensity * a.ampJitter;
    const s = a.sideSign;
    if (a.short) {
      // Short repeat: gaze + mouth corner only (plan §5).
      const env = sampleTrack([[0, 0], [150, 1], [600, 1], [1000, 0]], t);
      o.gazeX += 0.12 * env * k;
      o.cornerPull += 0.18 * env * k;
      o.browRaise += 0.1 * env * k;
      o.blink = Math.max(o.blink, blinkPulse(t, 60));
      return;
    }
    const holdEnd = 400 + a.holdMs;
    const total = a.durationMs;
    // 0 ms: gaze locks on user, one blink.
    o.blink = Math.max(o.blink, blinkPulse(t, 70));
    o.gazeX += sampleTrack([[0, 0.1], [400, 0.04], [holdEnd, 0.04], [total, 0]], t) * k;
    // Hold: small fixation saccades, occasional extra 1-2° tilt.
    if (t > 400 && t < holdEnd) {
      const step = Math.floor((t - 400) / 420);
      o.gazeX += Math.sin(step * 2.39 + a.ampJitter * 7) * 0.045 * k;
      o.gazeY += Math.cos(step * 1.71) * 0.03 * k;
      o.rollDeg += s * Math.max(0, Math.sin((t - 400) / a.holdMs * Math.PI)) * 1.5 * k;
    }
    // 80 ms: asymmetric brow (near side 0.3, far 0.12); puzzled adds inner
    // brow draw, surprised raises both and widens eyes more.
    const browEnv = sampleTrack([[80, 0], [260, 1], [holdEnd, 1], [total, 0]], t);
    const near = a.variant === 'surprised' ? 0.38 : 0.3;
    const far = a.variant === 'surprised' ? 0.34 : a.variant === 'puzzled' ? 0.2 : 0.12;
    o.browRaiseL += (s < 0 ? near : far) * browEnv * k;
    o.browRaiseR += (s < 0 ? far : near) * browEnv * k;
    if (a.variant === 'puzzled') o.browInner += 0.35 * browEnv * k;
    // 150 ms: eyes widen 0.12 (surprised 0.22).
    o.eyeWiden += (a.variant === 'surprised' ? 0.22 : 0.12)
      * sampleTrack([[150, 0], [350, 1], [holdEnd, 1], [total, 0]], t) * k;
    // 200 ms: head tilt 6° + lean in; release head first, brows last
    // (brow track above ends at total, head ends 250 ms earlier).
    o.rollDeg += s * 6 * sampleTrack([[200, 0], [500, 1], [holdEnd, 1], [total - 250, 0]], t) * k;
    o.leanIn += sampleTrack([[200, 0], [550, 1], [holdEnd, 1], [total - 150, 0]], t) * k;
    o.pitchDeg += 1.2 * sampleTrack([[200, 0], [550, 1], [holdEnd, 1], [total - 150, 0]], t) * k;
    // 400 ms: lips part 0.08; surprised adds corner pull.
    o.mouthPart += 0.08 * sampleTrack([[400, 0], [650, 1], [holdEnd, 1], [total - 200, 0]], t) * k;
    if (a.variant === 'surprised') {
      o.cornerPull += 0.22 * sampleTrack([[300, 0], [600, 1], [holdEnd, 1], [total, 0]], t) * k;
      o.eyeSmile += 0.25 * browEnv * k;
    }
  }

  private sampleShy(a: Active, t: number, o: BehaviorOffsets): void {
    const k = a.intensity * a.ampJitter;
    const s = a.sideSign;
    if (a.short) {
      const env = sampleTrack([[0, 0], [250, 1], [900, 1], [1400, 0]], t);
      o.gazeX += s * 0.3 * env * k;
      o.gazeY -= 0.22 * env * k;
      o.cornerPull += 0.2 * env * k;
      o.blush += 0.25 * sampleTrack([[200, 0], [900, 1], [1400, 0.4]], t) * k;
      o.blink = Math.max(o.blink, blinkPulse(t, 180), blinkPulse(t, 360));
      return;
    }
    // 0 ms brief eye contact, eyes slightly wide; 200 ms double blink.
    o.eyeWiden += 0.08 * sampleTrack([[0, 0], [150, 1], [500, 0.3], [2400, 0]], t) * k;
    o.blink = Math.max(o.blink, blinkPulse(t, 230), blinkPulse(t, 430));
    // 300 ms gaze averts down-side 0.4; 1500 ms peek back 300 ms, avert
    // again; gaze returns first on release (~2100 ms).
    const avert = sampleTrack(
      [[300, 0], [600, 1], [1400, 1], [1550, 0.08], [1850, 0.08], [2000, 1], [2600, 1], [3400, 0]], t);
    o.gazeX += s * 0.4 * avert * k;
    o.gazeY -= 0.34 * avert * k;
    // 450 ms head down 5°, yaw 6° same side, tilt 4°; head returns after
    // gaze (2400-3900 ms). Shoulder lift rides the head-down phase.
    const headEnv = sampleTrack([[450, 0], [850, 1], [2400, 1], [3900, 0]], t);
    o.pitchDeg += 5 * headEnv * k;
    o.yawDeg += s * 6 * headEnv * k;
    o.rollDeg += s * 4 * headEnv * k;
    o.shoulderLift += 0.7 * headEnv * k;
    o.leanIn -= 0.35 * headEnv * k; // slight withdraw
    // 500 ms soft lip press 0.2 + corner pull 0.25 (speech gates these in
    // the engine: lip-sync priority, plan §5).
    const mouthEnv = sampleTrack([[500, 0], [850, 1], [2600, 1], [4200, 0]], t);
    o.lipPressSoft += 0.2 * mouthEnv * k;
    o.cornerPull += 0.25 * mouthEnv * k;
    o.eyeSmile += 0.3 * mouthEnv * k;
    // 600 ms blush rises over ~2 s to 0.6, decays slowest (~5 s tail).
    o.blush += 0.6 * sampleTrack([[600, 0], [2600, 1], [3200, 1], [8000, 0]], t) * k;
  }
}

// ---- debug-panel command queue (single entry; render loop consumes) ----
export interface BehaviorPlayRequest {
  id: ChoreographyId;
  opts: PlayOptions;
}
let pendingPlay: BehaviorPlayRequest | null = null;
let pendingCancel = false;
const playListeners = new Set<() => void>();

export function requestBehaviorPlay(id: ChoreographyId, opts: PlayOptions = {}): void {
  pendingPlay = { id, opts };
  for (const fn of playListeners) fn();
}
export function requestBehaviorCancel(): void {
  pendingCancel = true;
  for (const fn of playListeners) fn();
}
/** Consumed by RigParameterStore.updateBehavior each frame. */
export function takeBehaviorPlayRequest(): { play: BehaviorPlayRequest | null; cancel: boolean } {
  const out = { play: pendingPlay, cancel: pendingCancel };
  pendingPlay = null;
  pendingCancel = false;
  return out;
}
export function subscribeBehaviorPlay(fn: () => void): () => void {
  playListeners.add(fn);
  return () => playListeners.delete(fn);
}
