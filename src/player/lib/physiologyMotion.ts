// Physiology: breathing rhythm + heartbeat with continuous phase.
//
// Breath/heartbeat plan (based on 67094eb):
//  - Cardiac phase is INTEGRATED (beatPhase += dt * hrSmooth / 60), never
//    derived from absolute time / period, so heart-rate changes cannot
//    jump the beat no matter how long the session runs.
//  - hrSmooth chases the target (baseline + arousal + speaking) with an
//    asymmetric time constant: ~3 s rise, ~10 s fall.
//  - Per-beat RR interval carries a seeded slow random walk of 2-5% and
//    respiratory sinus arrhythmia (inhale slightly faster, exhale slower).
//  - Visual pulse is a single fast-rise/slow-fall peak; S1/S2 (lub/dub)
//    remain for the optional sound and the facial-flush coupling.
//  - Resting chest displacement stays <= 0.5 px (face-height scaled);
//    excited ~1 px; cartoon characters may opt into exaggerated beats.
//    The visible signs are a very weak neck-side pulse and slight flush,
//    rendered as mesh-local displacement — no translucent overlay.
//
// Breathing: 12-16 /min at rest, inhale ~40%, exhale ~55%, short end
// pause; per-cycle period/depth vary +-10% (seeded); an occasional deep
// breath every 1-3 min. Speaking reshapes the cycle: a quick pre-speech
// inhale (0.3-0.6 s, scheduled from the timeline lookahead) then a slow
// exhale through the phrase. Arousal makes breathing faster/shallower,
// relaxation slower/deeper; a sigh is one long exhale.
//
// Offline/export calls (no state) integrate at a fixed step from a seeded
// state cached across monotonic frame times, so the same seed exports
// frame-identical results.

import type { HeartbeatState } from '../../core/types';

export interface PhysiologyOptions {
  /** Emotion arousal -1..1 (tension raises rate, shallows breath). */
  arousal?: number;
  /** Agent speech starts within ~0.45 s (timeline lookahead). */
  speechAhead?: boolean;
  /** Resting breath rate per minute (plan: 12-16). */
  breathRate?: number;
  /** Breath depth multiplier. */
  breathDepth?: number;
  /** Heart visibility multiplier (0 = hidden). */
  heartVisibility?: number;
  /** Cartoon exaggerated heartbeat toggle. */
  cartoonHeart?: boolean;
  /** Deterministic seed for RR variability / cycle jitter. */
  seed?: number;
}

export interface BreathPhaseState {
  /** Legacy field: last respiratory wave value -1..1. */
  phase: number;
  lastTimeSec: number;
  // --- physiology engine state (lazily initialised) ---
  hrSmooth?: number;
  beatPhase?: number;
  rrFactor?: number;
  rngState?: number;
  breathCyclePhase?: number; // 0..1 within current breath cycle
  breathLevel?: number; // 0 exhaled .. 1 inhaled
  cyclePeriodSec?: number;
  cycleDepth?: number;
  deepBreath?: boolean;
  nextDeepAtSec?: number;
  sighUntilSec?: number;
  shoulderLevel?: number; // breath level delayed ~100 ms
  headLevel?: number; // breath level delayed further
  seededWith?: number;
}

export function createPhysiologyState(seed = 1234567): BreathPhaseState {
  return {
    phase: 0,
    lastTimeSec: 0,
    hrSmooth: 0,
    beatPhase: 0,
    rrFactor: 1,
    rngState: seed >>> 0 || 1,
    breathCyclePhase: 0.2,
    breathLevel: 0.2,
    cyclePeriodSec: 60 / 14,
    cycleDepth: 1,
    deepBreath: false,
    nextDeepAtSec: 90,
    sighUntilSec: 0,
    shoulderLevel: 0.2,
    headLevel: 0.2,
    seededWith: seed,
  };
}

/** mulberry32 step; deterministic per seed. */
function nextRandom(state: BreathPhaseState): number {
  let t = (state.rngState = ((state.rngState ?? 1) + 0x6d2b79f5) >>> 0);
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

function smooth01(x: number): number {
  const t = clamp(x, 0, 1);
  return t * t * (3 - 2 * t);
}

/** Breath level for a cycle phase: inhale 40%, exhale 55%, pause 5%. */
export function breathLevelAt(cyclePhase: number): number {
  const p = ((cyclePhase % 1) + 1) % 1;
  if (p < 0.4) return smooth01(p / 0.4);
  if (p < 0.95) return 1 - smooth01((p - 0.4) / 0.55);
  return 0;
}

function ensureState(state: BreathPhaseState, seed: number): void {
  if (state.seededWith === seed && state.hrSmooth !== undefined) return;
  Object.assign(state, createPhysiologyState(seed), {
    phase: state.phase ?? 0,
    lastTimeSec: state.lastTimeSec ?? 0,
  });
}

function stepPhysiology(
  state: BreathPhaseState,
  dt: number,
  timeSec: number,
  baseBpm: number,
  vocal: number,
  pauseSec: number,
  opts: PhysiologyOptions,
): HeartbeatState {
  const arousal = clamp(opts.arousal ?? 0, -1, 1);
  const breathRateBase = clamp(opts.breathRate ?? 14, 6, 30);
  const depthBase = clamp(opts.breathDepth ?? 1, 0, 2.5);
  const visibility = clamp(opts.heartVisibility ?? 1, 0, 2);
  const speaking = vocal > 0.06;

  // ---- breathing cycle -------------------------------------------------
  // Rate/depth targets: tension fast+shallow, relaxed slow+deep.
  const rateTarget = breathRateBase * (1 + arousal * 0.35);
  const depthTarget = depthBase * (1 - arousal * 0.3);
  const sighing = timeSec < (state.sighUntilSec ?? 0);

  let level = state.breathLevel ?? 0;
  if (opts.speechAhead && !speaking) {
    // Pre-speech inhale: reach a full breath in 0.3-0.6 s.
    const k = 1 - Math.exp(-dt / 0.16);
    level += (1 - level) * k;
    state.breathCyclePhase = 0.4; // park at top; exhale starts with speech
  } else if (speaking) {
    // Slow exhale through the phrase; clause pauses allow a top-up inhale.
    if (pauseSec > 0.35) {
      const k = 1 - Math.exp(-dt / 0.22);
      level += (0.85 - level) * k;
    } else {
      level = Math.max(0.08, level - dt * (0.10 + vocal * 0.08));
    }
    state.breathCyclePhase = level > 0.5 ? 0.45 : 0.8;
  } else if (sighing) {
    level = Math.max(0, level - dt * 0.22); // one long exhale
    state.breathCyclePhase = 0.9;
  } else {
    // Free-running rest cycle with seeded per-cycle jitter.
    const period = state.cyclePeriodSec ?? 60 / rateTarget;
    let cp = (state.breathCyclePhase ?? 0) + dt / period;
    if (cp >= 1) {
      cp %= 1;
      const jitter = 0.9 + nextRandom(state) * 0.2; // +-10%
      state.cyclePeriodSec = (60 / rateTarget) * jitter;
      state.cycleDepth = depthTarget * (0.9 + nextRandom(state) * 0.2);
      state.deepBreath = timeSec >= (state.nextDeepAtSec ?? Infinity);
      if (state.deepBreath) {
        state.cycleDepth *= 1.8;
        state.cyclePeriodSec *= 1.35;
        state.nextDeepAtSec = timeSec + 60 + nextRandom(state) * 120; // 1-3 min
      }
    }
    state.breathCyclePhase = cp;
    level = breathLevelAt(cp) * clamp(state.cycleDepth ?? depthTarget, 0, 2.2);
    level = clamp(level, 0, 1.15);
  }
  const prevLevel = state.breathLevel ?? level;
  state.breathLevel = level;
  const breathDerivative = dt > 0 ? (level - prevLevel) / dt : 0;
  const inhaling = breathDerivative > 0.02;

  // Delayed followers: shoulders ~100 ms behind chest, head later still.
  const kShoulder = 1 - Math.exp(-dt / 0.1);
  state.shoulderLevel = (state.shoulderLevel ?? level) + (level - (state.shoulderLevel ?? level)) * kShoulder;
  const kHead = 1 - Math.exp(-dt / 0.22);
  state.headLevel = (state.headLevel ?? level) + (level - (state.headLevel ?? level)) * kHead;

  const breathPhase = clamp(level * 2 - 0.85, -1, 1);
  state.phase = breathPhase;

  // ---- heart ------------------------------------------------------------
  const targetBpm = clamp(baseBpm + arousal * 16 + (speaking ? 6.5 : 0), 20, 160);
  if (!state.hrSmooth) state.hrSmooth = targetBpm;
  // Rise ~3 s, fall ~10 s (asymmetric tau; plan snippet used 2.5 s both).
  const tau = targetBpm > state.hrSmooth ? 1.0 : 3.3;
  state.hrSmooth += (targetBpm - state.hrSmooth) * (1 - Math.exp(-dt / tau));

  // RSA: inhale slightly faster, exhale slightly slower.
  const rsa = inhaling ? 1.03 : breathDerivative < -0.02 ? 0.97 : 1;
  const instantBpm = state.hrSmooth * rsa;
  const rr = clamp(state.rrFactor ?? 1, 0.95, 1.05);
  const prevPhase = state.beatPhase ?? 0;
  let beatPhase = prevPhase + (dt * instantBpm) / 60 / rr;
  if (beatPhase >= 1) {
    beatPhase %= 1;
    // Seeded slow random walk of the RR interval, bounded to +-5%.
    const walk = (nextRandom(state) - 0.5) * 0.03;
    state.rrFactor = clamp(rr + walk, 0.95, 1.05);
  }
  state.beatPhase = beatPhase;

  // S1/S2 for optional sound; visual pulse is one fast-rise/slow-fall peak.
  const lubDist = (beatPhase - 0.08) / 0.048;
  const lub = Math.exp(-(lubDist * lubDist));
  const dubDist = (beatPhase - 0.27) / 0.04;
  const dub = 0.64 * Math.exp(-(dubDist * dubDist));
  const pulseWidth = beatPhase < 0.08 ? 0.03 : 0.09;
  const pulseDist = (beatPhase - 0.08) / pulseWidth;
  const pulse = Math.exp(-(pulseDist * pulseDist));

  const excitement = clamp((state.hrSmooth - baseBpm) / 25 + Math.max(0, arousal) * 0.5, 0, 1);
  const cartoon = opts.cartoonHeart ? 6 : 1;
  // Resting chest displacement <= 0.5 px, excited ~1 px (at 720 canvas;
  // renderer scales by face height). Cartoon toggle exaggerates.
  const chestDispPx = pulse * visibility * cartoon * (0.45 + excitement * 0.55);
  const neckPulse = pulse * visibility * (0.35 + excitement * 0.65);
  const flush = lub * visibility * (0.3 + excitement * 0.7);

  return {
    bpm: Math.round(instantBpm),
    phase01: beatPhase,
    lub,
    dub,
    pulse,
    breathPhase,
    breathLevel: clamp(level, 0, 1.15),
    breathRate: rateTarget,
    inhaling,
    deepBreath: Boolean(state.deepBreath) && !speaking,
    shoulderLevel: state.shoulderLevel,
    headLevel: state.headLevel,
    hrSmooth: state.hrSmooth,
    chestDispPx,
    neckPulse,
    flush,
  };
}

// Offline/export determinism: fixed-step integration from a seeded state,
// cached across monotonic frame times; a backward jump reseeds.
let offlineCache: { state: BreathPhaseState; timeSec: number; key: string } | null = null;

export function computeHeartbeatState(
  timeSec: number,
  baseBpm: number,
  speechActivity01 = 0,
  pauseMs = 0,
  breathState?: BreathPhaseState,
  opts: PhysiologyOptions = {},
): HeartbeatState {
  const clampedBpm = Math.max(20, Math.min(135, baseBpm));
  const vocal = clamp(speechActivity01, 0, 1);
  const pauseSec = clamp(pauseMs / 1000, 0, 2);
  const seed = opts.seed ?? 1234567;

  if (breathState) {
    ensureState(breathState, seed);
    const dt = clamp(timeSec - breathState.lastTimeSec, 0, 0.25);
    breathState.lastTimeSec = timeSec;
    return stepPhysiology(breathState, dt, timeSec, clampedBpm, vocal, pauseSec, opts);
  }

  const key = `${seed}|${clampedBpm}|${opts.breathRate ?? 14}|${opts.cartoonHeart ? 1 : 0}`;
  if (!offlineCache || offlineCache.key !== key || timeSec < offlineCache.timeSec - 1e-9) {
    offlineCache = { state: createPhysiologyState(seed), timeSec: 0, key };
  }
  const step = 1 / 60;
  let out: HeartbeatState | null = null;
  while (offlineCache.timeSec < timeSec - 1e-9) {
    const dt = Math.min(step, timeSec - offlineCache.timeSec);
    offlineCache.timeSec += dt;
    out = stepPhysiology(offlineCache.state, dt, offlineCache.timeSec, clampedBpm, vocal, pauseSec, opts);
  }
  return out ?? stepPhysiology(offlineCache.state, 0, timeSec, clampedBpm, vocal, pauseSec, opts);
}

/** Trigger a sigh (one long exhale) on a live physiology state. */
export function triggerSigh(state: BreathPhaseState, timeSec: number): void {
  ensureState(state, state.seededWith ?? 1234567);
  state.breathLevel = Math.max(state.breathLevel ?? 0, 0.9);
  state.sighUntilSec = timeSec + 2.2;
}
