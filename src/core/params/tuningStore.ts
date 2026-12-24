// Tuning overrides: global default + per-character override, persisted in
// localStorage, resolved through the registry (default -> global ->
// character). Consumers read getParamValue() at use time (not module-load
// constants) so panel edits take effect immediately without a reload.
//
// Character scope is keyed by a caller-supplied character key; the panel
// currently uses the 'current' slot because the app has no stable profile
// id in the performance tab props yet. When one exists, pass it through
// setCharacterKey() and overrides follow the character.

import {
  clampParam, getParamDef, migrateParams, paramDefault,
  type ParamValues, type ParamWarning,
} from './registry';

const STORAGE_KEY = 'voxframe-param-tuning-v1';

export type TuningScope = 'global' | 'character';

interface Persisted {
  paramsVersion: number;
  global: ParamValues;
  characters: Record<string, ParamValues>;
}

let state: Persisted = { paramsVersion: 1, global: {}, characters: {} };
let characterKey = 'current';
let loaded = false;
let loadWarnings: ParamWarning[] = [];
const listeners = new Set<() => void>();
let resolvedCache: ParamValues | null = null;

function load(): void {
  if (loaded) return;
  loaded = true;
  try {
    const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(STORAGE_KEY) : null;
    if (!raw) return;
    const parsed = JSON.parse(raw) as Partial<Persisted>;
    const g = migrateParams(parsed.global ?? {});
    state.global = g.values;
    loadWarnings = [...g.warnings];
    for (const [key, values] of Object.entries(parsed.characters ?? {})) {
      const m = migrateParams(values ?? {});
      state.characters[key] = m.values;
      loadWarnings.push(...m.warnings);
    }
  } catch {
    loadWarnings = [{ id: STORAGE_KEY, message: 'saved tuning unreadable, using defaults' }];
    state = { paramsVersion: 1, global: {}, characters: {} };
  }
}

function persist(): void {
  resolvedCache = null;
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    }
  } catch { /* storage full/blocked: tuning stays session-only */ }
  for (const fn of listeners) fn();
}

export function subscribeTuning(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function setCharacterKey(key: string): void {
  if (key && key !== characterKey) {
    characterKey = key;
    resolvedCache = null;
    for (const fn of listeners) fn();
  }
}

export function tuningLoadWarnings(): ParamWarning[] {
  load();
  return loadWarnings;
}

export function getOverrides(scope: TuningScope): ParamValues {
  load();
  return scope === 'global' ? state.global : (state.characters[characterKey] ?? {});
}

/** Set (value) or clear (null) one override. Unknown ids are ignored. */
export function setOverride(scope: TuningScope, id: string, value: number | null): void {
  load();
  if (!getParamDef(id)) return;
  const bag = scope === 'global'
    ? state.global
    : (state.characters[characterKey] ??= {});
  if (value === null || !Number.isFinite(value)) delete bag[id];
  else bag[id] = clampParam(id, value);
  persist();
}

export function clearOverrides(scope: TuningScope): void {
  load();
  if (scope === 'global') state.global = {};
  else delete state.characters[characterKey];
  persist();
}

/** Merged overrides (global under character) for evaluator layers. */
export function mergedTuningOverrides(): ParamValues {
  load();
  return { ...state.global, ...(state.characters[characterKey] ?? {}) };
}

/**
 * Current effective value: registry default -> global -> character.
 * Cheap enough for per-frame reads (cached merge, invalidated on edit).
 */
export function getParamValue(id: string): number {
  load();
  if (!resolvedCache) resolvedCache = mergedTuningOverrides();
  const v = resolvedCache[id];
  return v !== undefined && Number.isFinite(v) ? clampParam(id, v) : paramDefault(id);
}
