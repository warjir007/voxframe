import type { HeartbeatState } from '../../core/types';

export interface BreathPhaseState {
  phase: number;
  lastTimeSec: number;
}

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

/**
 * Computes a physiological S1 ("lub") + S2 ("dub") cardiac pulse wave
 * coupled with respiratory sinus arrhythmia and vocal arousal.
 *
 * When `breathState` is supplied (live rendering), the respiratory wave
 * inhales during clause pauses and exhales while the avatar is speaking,
 * with continuous easing so voice onset/offset never snaps the chest pose.
 * Without state (offline/export rendering) the original deterministic
 * free-running wave is used, keeping exports reproducible.
 */
export function computeHeartbeatState(
  timeSec: number,
  baseBpm: number,
  speechActivity01 = 0,
  pauseMs = 0,
  breathState?: BreathPhaseState
): HeartbeatState {
  const clampedBpm = Math.max(20, Math.min(135, baseBpm));
  const vocal = clamp(speechActivity01, 0, 1);
  const pauseSec = clamp(pauseMs / 1000, 0, 2);
  let breathPhase: number;

  if (breathState) {
    const dt = clamp(timeSec - breathState.lastTimeSec, 0, 0.25);
    breathState.lastTimeSec = timeSec;
    // Inhale after a clause ends, exhale through a spoken phrase, drift to
    // neutral during ordinary alert silence.
    const target =
      pauseSec > 0.22
        ? clamp(0.15 + (pauseSec - 0.22) * 0.95, 0, 0.9)
        : vocal > 0.06
          ? -0.35 - vocal * 0.45
          : 0;
    const k = 1 - Math.exp(-2.1 * dt);
    breathState.phase += (target - breathState.phase) * k;
    breathPhase = clamp(
      breathState.phase + Math.sin(timeSec * 1.38) * 0.14,
      -1,
      1
    );
  } else {
    breathPhase = Math.sin(timeSec * 1.38);
  }

  const effectiveBpm = clampedBpm + breathPhase * 2.4 + vocal * 6.5;

  const periodSec = 60 / Math.max(18, effectiveBpm);
  // Integrate smooth phase offset so gentle BPM shifts stay continuous
  const phase01 = ((timeSec / periodSec) % 1 + 1) % 1;

  // S1 ("lub") systolic impulse peaking around phase = 0.08
  const lubDist = (phase01 - 0.08) / 0.048;
  const lub = Math.exp(-(lubDist * lubDist));

  // S2 ("dub") dicrotic/diastolic notch impulse peaking around phase = 0.27
  const dubDist = (phase01 - 0.27) / 0.04;
  const dub = 0.64 * Math.exp(-(dubDist * dubDist));

  // Slow diastolic chest recoil tail
  const recoilDist = (phase01 - 0.17) / 0.14;
  const recoil = 0.22 * Math.exp(-(recoilDist * recoilDist));

  const pulse = Math.min(1, lub + dub * 0.85 + recoil);

  return {
    bpm: Math.round(effectiveBpm),
    phase01,
    lub,
    dub,
    pulse,
    breathPhase,
  };
}
