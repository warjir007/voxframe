/**
 * Critically-damped spring for the horizontal mouth channels (spread /
 * roundness) on the live path.
 *
 * Why not the One-Euro used for openness: its cutoff rises with target
 * velocity, so a fast phoneme change makes the lip corners snap sideways
 * almost in one frame, then stop dead — abrupt and stiff. Lip corners are
 * dragged through cheek soft tissue; they accelerate gradually, travel at
 * bounded speed, and settle without overshoot. A critically damped spring
 * gives exactly that S-curve, and its carried velocity means the next
 * phoneme target is picked up mid-stroke (coarticulation) instead of the
 * corners first returning to rest.
 *
 * Asymmetry: attack (moving away from neutral) is a little quicker than
 * release (settling back), matching muscle recruitment vs elastic recoil.
 * Roundness runs slightly faster than spread so pucker forms before the
 * corners finish travelling, and unrounding leads spread retraction.
 */

export interface HorizontalSpringState {
  x: number;
  v: number;
}

export interface HorizontalSpringOpts {
  /** rad/s when |target| >= |x| (moving away from neutral) */
  attackOmega: number;
  /** rad/s when settling back toward neutral */
  releaseOmega: number;
  /** soft speed ceiling, units/s */
  vMax: number;
  /** overall speed multiplier (speech rate, closure boost, user response) */
  omegaScale?: number;
  /** target velocity (units/s) for anticipatory lead; 0 = none */
  targetVel?: number;
  /** seconds of target motion to anticipate (coarticulation lookahead) */
  leadSec?: number;
}

/** Spread: corners through cheek tissue — the slowest horizontal channel. */
export const SPREAD_SPRING = { attackOmega: 19, releaseOmega: 15.5, vMax: 3.6 } as const;
/** Roundness leads spread so the O pucker is established first. */
export const ROUND_SPRING = { attackOmega: 22, releaseOmega: 17.5, vMax: 4.2 } as const;

function softCapMag(v: number, cap: number): number {
  const a = v < 0 ? -v : v;
  const knee = cap * 0.7;
  if (a <= knee) return v;
  const sat = knee + (cap - knee) * Math.tanh((a - knee) / (cap - knee));
  return v < 0 ? -sat : sat;
}

/**
 * Advance the spring one frame toward `target`. Mutates and returns state.
 * Analytic critically-damped integration: stable at any dt, no overshoot
 * from rest, and a hard no-crossing guard when carried velocity would
 * otherwise shoot past the target.
 */
export function stepHorizontalSpring(
  state: HorizontalSpringState,
  target: number,
  dtSec: number,
  opts: HorizontalSpringOpts
): HorizontalSpringState {
  if (!(dtSec > 0) || !Number.isFinite(target)) return state;
  const dt = Math.min(dtSec, 0.1);
  const lead =
    opts.targetVel && opts.leadSec
      ? Math.max(-0.055, Math.min(0.055, opts.targetVel * opts.leadSec))
      : 0;
  const goal = target + lead;
  const attacking = Math.abs(goal) >= Math.abs(state.x);
  const omega = (attacking ? opts.attackOmega : opts.releaseOmega) * (opts.omegaScale ?? 1);
  const d = state.x - goal;
  const e = Math.exp(-omega * dt);
  const temp = (state.v + omega * d) * dt;
  let next = goal + (d + temp) * e;
  let vel = (state.v - omega * temp) * e;
  // No overshoot: carried momentum must not shoot past the goal and bounce
  // back (that reads as jitter). Land on the goal and bleed the velocity.
  if ((state.x - goal) * (next - goal) < 0) {
    next = goal;
    vel *= 0.3;
  }
  state.x = next;
  state.v = softCapMag(vel, opts.vMax * (opts.omegaScale ?? 1));
  return state;
}
