// Live tongue motion: one critically damped spring per articulator. Velocity is
// carried between frames, so strokes accelerate and settle like muscle instead
// of jumping at full speed on the first frame. The tip is quickest, the heavy
// tongue body slowest.
import type { TongueArticulation } from '../../../core/phoneme/types';

// Natural frequency (rad/s); lag is about 2 / omega.
const OMEGA: Record<keyof TongueArticulation, number> = {
  tipUp: 95, tipFront: 80, bladeUp: 68, curl: 60,
  bodyUp: 50, bodyFront: 50, groove: 70, lateral: 70,
};
const KEYS = Object.keys(OMEGA) as (keyof TongueArticulation)[];

export type TongueVelocity = Partial<Record<keyof TongueArticulation, number>>;

/** Advance `pose` toward `target`. Exact solution, so stable for any frame time. */
export function stepTongueSpring(
  pose: TongueArticulation,
  velocity: TongueVelocity,
  target: TongueArticulation,
  dtSec: number,
  speed = 1
): void {
  for (const key of KEYS) {
    const w = OMEGA[key] * Math.max(0.25, speed);
    const offset = pose[key] - target[key];
    const v = velocity[key] ?? 0;
    const j = (v + w * offset) * dtSec;
    const decay = Math.exp(-w * dtSec);
    const next = target[key] + (offset + j) * decay;
    const clamped = next < 0 ? 0 : next > 1 ? 1 : next;
    pose[key] = clamped;
    velocity[key] = clamped === next ? (v - w * j) * decay : 0;
  }
}
