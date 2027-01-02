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
  PARAM_DEFS, clampParam, getParamDef, migrateParams, paramDefault,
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
let resolvedFullCache: Record<string, number> | null = null;

function buildResolvedFullCache(): Record<string, number> {
  const out: Record<string, number> = Object.create(null);
  const globalOverrides = state.global;
  const charOverrides = state.characters[characterKey];
  for (let i = 0; i < PARAM_DEFS.length; i++) {
    const def = PARAM_DEFS[i];
    const id = def.id;
    let v = def.default;
    const gv = globalOverrides[id];
    if (gv !== undefined && Number.isFinite(gv)) v = gv;
    if (charOverrides) {
      const cv = charOverrides[id];
      if (cv !== undefined && Number.isFinite(cv)) v = cv;
    }
    if (v < def.min) v = def.min;
    else if (v > def.max) v = def.max;
    out[id] = v;
  }
  return out;
}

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
  resolvedFullCache = null;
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
    resolvedFullCache = null;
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

/** Copy of the current character-scope overrides, for embedding in a profile. */
export function getCharacterOverridesSnapshot(): ParamValues {
  load();
  return { ...(state.characters[characterKey] ?? {}) };
}

/**
 * Replace the current character-scope overrides wholesale (profile load).
 * Unknown ids are dropped and values clamped/migrated via the registry.
 * Returns true when the effective bag actually changed.
 */
export function replaceCharacterOverrides(values: ParamValues | undefined): boolean {
  load();
  const migrated = migrateParams(values ?? {}).values;
  const clean: ParamValues = {};
  for (const [id, v] of Object.entries(migrated)) {
    if (getParamDef(id) && Number.isFinite(v)) clean[id] = clampParam(id, v);
  }
  const prev = state.characters[characterKey] ?? {};
  const prevKeys = Object.keys(prev);
  const cleanKeys = Object.keys(clean);
  const same =
    prevKeys.length === cleanKeys.length &&
    cleanKeys.every((k) => prev[k] === clean[k]);
  if (same) return false;
  state.characters[characterKey] = clean;
  persist();
  return true;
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
 * O(1) direct table read (all registry values pre-resolved and pre-clamped on edit).
 */
export function getParamValue(id: string): number {
  if (!loaded) load();
  let cache = resolvedFullCache;
  if (cache === null) {
    cache = buildResolvedFullCache();
    resolvedFullCache = cache;
  }
  const v = cache[id];
  return v !== undefined ? v : paramDefault(id);
}
