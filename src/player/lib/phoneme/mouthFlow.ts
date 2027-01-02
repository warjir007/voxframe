// Final motion stage for the visible mouth, shared by every speech source.
// Each channel is a critically damped spring, so velocity is continuous: the
// lips ease into a movement, ease out of it, and blend into the next shape
// mid-stroke instead of jumping from target to target. Opening is quicker than
// closing, which lets the jaw stay partly open between syllables.

export interface FlowPose {
  openness: number;
  teethGap: number;
  spread: number;
  roundness: number;
  lipPress: number;
  labiodental: number;
}

/** Added to the visual lead so the springs do not make the mouth trail the audio. */
export const MOUTH_FLOW_LEAD_SEC = 0.045;

// [omega rising, omega falling, speed limit in units per second]
const CHANNELS: Record<keyof FlowPose, [number, number, number]> = {
  openness: [40, 28, 7.5],
  teethGap: [40, 28, 7.5],
  spread: [26, 24, 6],
  roundness: [26, 22, 6],
  lipPress: [80, 45, 16],
  labiodental: [80, 45, 16],
};
const KEYS = Object.keys(CHANNELS) as (keyof FlowPose)[];

const zero = (): FlowPose => ({ openness: 0, teethGap: 0, spread: 0, roundness: 0, lipPress: 0, labiodental: 0 });
const smooth = (a: number, b: number, x: number) => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

export interface MouthFlow { pose: FlowPose; velocity: FlowPose; out: FlowPose }
export const createMouthFlow = (): MouthFlow => ({ pose: zero(), velocity: zero(), out: zero() });

/** `amount` 0 = off (raw targets), 1 = default, higher = rounder and lazier. */
export function stepMouthFlow(flow: MouthFlow, target: FlowPose, dtSec: number, amount = 1): FlowPose {
  const { pose, velocity, out } = flow;
  const dt = Math.max(0.001, Math.min(0.05, dtSec));
  // A coming lip closure must not be softened away (M B P F V).
  const closing = smooth(0.3, 0.8, Math.max(target.lipPress, target.labiodental));
  for (const key of KEYS) {
    if (amount <= 0) {
      pose[key] = target[key];
      velocity[key] = 0;
      continue;
    }
    const [up, down, vMax] = CHANNELS[key];
    const x = pose[key];
    let w = target[key] > x ? up : down;
    let limit = vMax;
    if ((key === 'openness' || key === 'teethGap') && target[key] < x) {
      w += (62 - w) * closing;
      limit += 4 * closing;
    }
    w /= amount;
    // Exact critically damped step: stable at any frame rate.
    const offset = x - target[key];
    const j = (velocity[key] + w * offset) * dt;
    const decay = Math.exp(-w * dt);
    const wanted = target[key] + (offset + j) * decay - x;
    const max = limit * dt;
    const knee = 0.6 * max;
    const size = Math.abs(wanted);
    const step = size <= knee ? wanted : Math.sign(wanted) * (knee + (max - knee) * Math.tanh((size - knee) / (max - knee)));
    pose[key] = x + step;
    velocity[key] = (velocity[key] - w * j) * decay * (wanted ? step / wanted : 1);
  }
  Object.assign(out, pose);
  // Pressed lips cap the opening gradually (a multiplier would snap it shut).
  out.openness = Math.max(0, Math.min(pose.openness, 1.6 - 1.6 * pose.lipPress));
  return out;
}
