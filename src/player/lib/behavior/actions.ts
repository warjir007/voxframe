// Micro-action scheduler (plan §5): transient actions with attack /
// release envelopes and cooldowns, amplitude jittered 0.8-1.2 by a seeded
// RNG so the same input recording replays identically.

import type { BehaviorActionId, BehaviorOffsets } from './types';

export interface ActionSpec {
  attackMs: number;
  releaseMs: number;
  cooldownMs: number;
}

export const ACTION_SPECS: Record<Exclude<BehaviorActionId, 'curious' | 'shy'>, ActionSpec> = {
  nod: { attackMs: 160, releaseMs: 300, cooldownMs: 2500 },
  browFlash: { attackMs: 120, releaseMs: 350, cooldownMs: 3000 },
  blink: { attackMs: 60, releaseMs: 100, cooldownMs: 1500 },
  mouthPart: { attackMs: 200, releaseMs: 150, cooldownMs: 2000 },
  gazeAvert: { attackMs: 200, releaseMs: 300, cooldownMs: 4000 },
};

/** Envelope: sine attack, quadratic release (plan §5). */
export function actionEnvelope(tMs: number, attackMs: number, releaseMs: number): number {
  if (tMs < 0) return 0;
  if (tMs < attackMs) return Math.sin((tMs / attackMs) * (Math.PI / 2));
  const r = 1 - (tMs - attackMs) / releaseMs;
  return r <= 0 ? 0 : r * r;
}

interface ActiveAction {
  id: Exclude<BehaviorActionId, 'curious' | 'shy'>;
  startMs: number;
  amplitude: number;
  gazeSign: number;
}

export class ActionScheduler {
  private active: ActiveAction[] = [];
  private lastFiredMs: Partial<Record<BehaviorActionId, number>> = {};
  private rngState: number;

  constructor(seed = 987654321) {
    this.rngState = seed >>> 0 || 1;
  }

  private nextRandom(): number {
    let t = (this.rngState = (this.rngState + 0x6d2b79f5) >>> 0);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  /** Fire if cooldown elapsed. Returns true when the action started. */
  trigger(id: Exclude<BehaviorActionId, 'curious' | 'shy'>, nowMs: number): boolean {
    const spec = ACTION_SPECS[id];
    const last = this.lastFiredMs[id] ?? -Infinity;
    if (nowMs - last < spec.cooldownMs) return false;
    this.lastFiredMs[id] = nowMs;
    this.active.push({
      id,
      startMs: nowMs,
      amplitude: 0.8 + this.nextRandom() * 0.4, // 0.8-1.2 seeded jitter
      gazeSign: this.nextRandom() < 0.5 ? -1 : 1,
    });
    return true;
  }

  /** Sum active action envelopes into the offsets object (reused). */
  apply(nowMs: number, out: BehaviorOffsets): void {
    if (this.active.length === 0) return;
    const still: ActiveAction[] = [];
    for (const a of this.active) {
      const spec = ACTION_SPECS[a.id];
      const t = nowMs - a.startMs;
      if (t > spec.attackMs + spec.releaseMs) continue;
      still.push(a);
      const e = actionEnvelope(t, spec.attackMs, spec.releaseMs) * a.amplitude;
      switch (a.id) {
        case 'nod':
          out.pitchDeg += 3 * e;
          break;
        case 'browFlash':
          out.browRaise += 0.2 * e;
          break;
        case 'blink':
          out.blink = Math.max(out.blink, Math.min(1, e));
          break;
        case 'mouthPart':
          out.mouthPart += 0.08 * e;
          break;
        case 'gazeAvert':
          out.gazeX += 0.3 * e * a.gazeSign;
          out.gazeY -= 0.12 * e;
          break;
      }
    }
    this.active = still;
  }

  reset(): void {
    this.active = [];
    this.lastFiredMs = {};
  }
}
