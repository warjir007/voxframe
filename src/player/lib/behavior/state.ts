// Continuous behaviour state (plan §4): speaking / listening / onset
// probability / yielding / engagement, each eased with asymmetric time
// constants so reactions start fast and release slowly.

import type { BehaviorInput, BehaviorState } from './types';

export function createBehaviorState(): BehaviorState {
  return { speaking: 0, listening: 0, onsetProb: 0, yielding: 0, engagement: 0 };
}

const ease = (x: number, target: number, up: number, down: number, dt: number): number =>
  x + (target - x) * (1 - Math.exp(-dt / (target > x ? up : down)));

export function updateState(s: BehaviorState, i: BehaviorInput): BehaviorState {
  s.speaking = ease(s.speaking, i.agent.voiced ? 1 : 0, 0.05, 0.30, i.dt);
  s.listening = ease(s.listening, i.user.voiced ? 1 : 0, 0.08, 0.60, i.dt);
  let p = 0;
  if (i.typing) p = 0.6;
  if (i.micPressed) p = 0.8;
  if (i.agentJustAsked) p = Math.max(p, 0.4);
  if (i.user.onset) p = 1;
  s.onsetProb = ease(s.onsetProb, p, 0.10, 0.70, i.dt);
  s.yielding = ease(s.yielding, s.speaking * s.listening, 0.05, 0.25, i.dt);
  s.engagement = ease(
    s.engagement,
    Math.max(s.listening, s.onsetProb, s.speaking),
    0.5, 4, i.dt,
  );
  return s;
}
