// Parameter evaluation pipeline:
//   intent -> priority arbitration -> blend -> constraints -> smoothing
//   -> clamp -> frozen per-frame snapshot.
//
// The renderer reads the snapshot only and never writes parameters back.
// Smoothing uses time constants, so behaviour is frame-rate independent.
// The snapshot object (and its values record) is reused every frame to
// avoid per-frame allocation; consumers must copy anything they keep.

import {
  PARAM_DEFS, clampParam, getParamDef, resolveParams,
  type ParamValues, type ResolveLayers,
} from './registry';

export interface ParamIntent {
  id: string;
  value: number;
  /** Higher wins arbitration for override-blend params. */
  priority: number;
  source: string;
}

export interface ParamSnapshot {
  readonly values: Readonly<ParamValues>;
  /** Winning source per param id, for the debug view. */
  readonly sources: Readonly<Record<string, string>>;
  readonly frame: number;
}

const POSE_BUDGET = 1.44; // (yaw/28)^2+(pitch/16)^2+(roll/9)^2 <= 1.44

/**
 * Central constraints, applied after blending and before smoothing:
 * - bilabial press forces the jaw closed in proportion to press strength;
 * - combined head pose stays inside the total pose budget (scaled down
 *   uniformly so direction is preserved).
 */
export function applyConstraints(values: ParamValues): void {
  const press = values['mouth.press'] ?? 0;
  // Guard only inconsistent producer states (strong press with a wide-open
  // jaw). Normal speech frames already carry closure in the timeline and
  // the renderer seals via bilabialSeal; scaling every transition frame
  // here would change composed openness downstream (gesture/acoustic
  // sampling) and break frame equivalence with the pre-switch path.
  if (press >= 0.9 && (values['mouth.jaw.open'] ?? 0) > 0.25) {
    values['mouth.jaw.open'] *= 1 - Math.min(1, press);
  }
  const yaw = values['head.yaw'] ?? 0;
  const pitch = values['head.pitch'] ?? 0;
  const roll = values['head.roll'] ?? 0;
  const yawLim = values['head.yaw.limit'] || 28;
  const pitchLim = values['head.pitch.limit'] || 16;
  const rollLim = values['head.roll.limit'] || 9;
  const budget = (yaw / yawLim) ** 2 + (pitch / pitchLim) ** 2 + (roll / rollLim) ** 2;
  if (budget > POSE_BUDGET) {
    const scale = Math.sqrt(POSE_BUDGET / budget);
    values['head.yaw'] = yaw * scale;
    values['head.pitch'] = pitch * scale;
    values['head.roll'] = roll * scale;
  }
}

/** Frame-rate independent exponential smoothing toward target. */
export function smoothToward(
  current: number, target: number, dtMs: number,
  attackMs: number, releaseMs: number,
): number {
  if (dtMs <= 0) return current;
  const tau = target > current ? attackMs : releaseMs;
  if (tau <= 0) return target;
  const k = 1 - Math.exp(-dtMs / tau);
  return current + (target - current) * k;
}

export class ParamEvaluator {
  private values: ParamValues = resolveParams();
  private sources: Record<string, string> = {};
  private frame = 0;
  private readonly snapshot: ParamSnapshot;

  constructor(private layers: ResolveLayers = {}) {
    this.values = resolveParams(layers);
    this.snapshot = { values: this.values, sources: this.sources, frame: 0 };
  }

  setLayers(layers: ResolveLayers): void {
    this.layers = layers;
  }

  /**
   * Evaluate one frame. `intents` are this frame's runtime submissions;
   * arbitration keeps the highest-priority intent per override param,
   * add/multiply/max params combine all intents over the resolved base.
   */
  evaluate(intents: readonly ParamIntent[], dtMs: number): ParamSnapshot {
    const base = resolveParams(this.layers);
    const target: ParamValues = { ...base };
    for (const id of Object.keys(this.sources)) delete this.sources[id];

    const winners = new Map<string, ParamIntent>();
    for (const intent of intents) {
      const def = getParamDef(intent.id);
      if (!def || !Number.isFinite(intent.value)) continue;
      if (def.blend === 'override') {
        const cur = winners.get(intent.id);
        if (!cur || intent.priority >= cur.priority) winners.set(intent.id, intent);
      } else if (def.blend === 'add') {
        target[intent.id] = (target[intent.id] ?? def.default) + intent.value;
        this.sources[intent.id] = intent.source;
      } else if (def.blend === 'multiply') {
        target[intent.id] = (target[intent.id] ?? def.default) * intent.value;
        this.sources[intent.id] = intent.source;
      } else if (def.blend === 'max') {
        target[intent.id] = Math.max(target[intent.id] ?? def.default, intent.value);
        this.sources[intent.id] = intent.source;
      }
    }
    for (const [id, intent] of winners) {
      target[id] = intent.value;
      this.sources[id] = intent.source;
    }

    applyConstraints(target);

    for (const def of PARAM_DEFS) {
      const t = clampParam(def.id, target[def.id] ?? def.default);
      const cur = this.values[def.id] ?? def.default;
      this.values[def.id] = def.smoothing && def.smoothingAppliedBy !== 'producer'
        ? clampParam(def.id, smoothToward(cur, t, dtMs, def.smoothing.attackMs, def.smoothing.releaseMs))
        : t;
    }
    this.frame += 1;
    (this.snapshot as { frame: number }).frame = this.frame;
    return this.snapshot;
  }
}
