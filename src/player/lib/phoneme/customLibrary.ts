/**
 * Zero-overhead runtime bridge connecting the user's editable per-language
 * phoneme library to the lip-sync schedule builder (mandarin.ts / english.ts / timeline.ts).
 *
 * Performance guarantee:
 * - Lookup maps are compiled ONLY when the user edits/imports a phoneme library.
 * - Never allocates or scans arrays inside the 60fps render loop.
 * - Default built-in presets match VoxFrame's baseline tables, so speech sync is unchanged
 *   until a user explicitly modifies a phoneme.
 */
import { hasDirtyVisemeEdgeAnchors } from '../../../core/anchors/mouthConfig';
import type { VisemeEdgeAnchors } from '../../../core/types';
import {
  PRESET_ARPABET_EN_US,
  PRESET_PINYIN_ZH_CN,
  type PhonemeEntry,
  type PhonemeLanguageCode,
  type PhonemeLibraryStore,
} from '../../../core/phoneme';
import { computePhonemeSoundSensitivity } from './core';
import type { PhonemeViseme } from './types';

function differs(a: number | undefined, b: number | undefined, eps = 0.004): boolean {
  return Math.abs((a ?? 0) - (b ?? 0)) > eps;
}

function isEntryModifiedFromPreset(
  entry: PhonemeEntry,
  baseline: PhonemeEntry | undefined
): boolean {
  if (!baseline) return true;
  if (entry.sourcePreset === 'custom') return true;
  if (hasDirtyVisemeEdgeAnchors(entry.edgeAnchors)) return true;
  return (
    differs(entry.openness, baseline.openness) ||
    differs(entry.spread, baseline.spread) ||
    differs(entry.roundness, baseline.roundness) ||
    differs(entry.tongueLift, baseline.tongueLift) ||
    differs(entry.tongueCurl, baseline.tongueCurl) ||
    differs(entry.tongueBlade, baseline.tongueBlade) ||
    differs(entry.tongueProtrusion, baseline.tongueProtrusion) ||
    differs(entry.tongueRetract, baseline.tongueRetract) ||
    differs(entry.teethGap ?? entry.openness * 0.8, baseline.teethGap ?? baseline.openness * 0.8) ||
    differs(entry.tongueBack ?? 0, baseline.tongueBack ?? 0) ||
    differs(entry.tongue?.groove, baseline.tongue?.groove) ||
    differs(entry.tongue?.lateral, baseline.tongue?.lateral) ||
    differs(entry.tongue?.bodyUp, baseline.tongue?.bodyUp) ||
    differs(entry.tongue?.bodyFront, baseline.tongue?.bodyFront) ||
    differs(entry.tongue?.tipFront, baseline.tongue?.tipFront) ||
    differs(entry.lipPress, baseline.lipPress) ||
    differs(entry.labiodental, baseline.labiodental) ||
    differs(entry.weight, baseline.weight) ||
    differs(entry.holdRatio, baseline.holdRatio) ||
    differs(entry.transitionRatio, baseline.transitionRatio) ||
    differs(entry.minDurationMs, baseline.minDurationMs) ||
    differs(entry.cornerLift, baseline.cornerLift) ||
    differs(entry.jawDrop, baseline.jawDrop) ||
    (entry.soundSensitivity !== undefined &&
      differs(entry.soundSensitivity, baseline.soundSensitivity))
  );
}

const zhBaselineById = new Map<string, PhonemeEntry>();
for (const p of PRESET_PINYIN_ZH_CN.phonemes) {
  zhBaselineById.set(p.id.toLowerCase(), p);
}
const enBaselineById = new Map<string, PhonemeEntry>();
for (const p of PRESET_ARPABET_EN_US.phonemes) {
  enBaselineById.set(p.id.toLowerCase(), p);
}

export function phonemeEntryToViseme(
  entry: PhonemeEntry,
  isCustom = false
): PhonemeViseme {
  const hasEdge = hasDirtyVisemeEdgeAnchors(entry.edgeAnchors);
  const vis: PhonemeViseme = {
    openness: entry.openness,
    spread: entry.spread,
    roundness: entry.roundness,
    tongueLift: entry.tongueLift,
    tongueCurl: entry.tongueCurl,
    tongueBlade: entry.tongueBlade,
    tongueProtrusion: entry.tongueProtrusion,
    lipPress: entry.lipPress,
    labiodental: entry.labiodental,
    weight: entry.weight,
    ...(entry.holdRatio !== undefined ? { holdRatio: entry.holdRatio } : {}),
    ...(entry.transitionRatio !== undefined ? { transitionRatio: entry.transitionRatio } : {}),
    ...(entry.minDurationMs !== undefined ? { minDurationMs: entry.minDurationMs } : {}),
    ...(entry.cornerLift !== undefined ? { cornerLift: entry.cornerLift } : {}),
    ...(entry.jawDrop !== undefined ? { jawDrop: entry.jawDrop } : {}),
    ...(entry.tongueRetract !== undefined ? { tongueRetract: entry.tongueRetract } : {}),
    teethGap: entry.teethGap ?? entry.openness * 0.8,
    tongueBack: entry.tongueBack ?? 0,
    ...(entry.tongue ? { tongue: { ...entry.tongue } } : {}),
    ...(entry.tongueKey ? { tongueKey: true } : {}),
    ...(isCustom ? { isCustom: true, customMix: 1 } : {}),
    ...(hasEdge ? { edgeAnchors: entry.edgeAnchors } : {}),
  };
  vis.soundSensitivity =
    entry.soundSensitivity !== undefined
      ? entry.soundSensitivity
      : computePhonemeSoundSensitivity(vis);
  return vis;
}

const zhOverrides = new Map<string, PhonemeViseme>();
const enOverrides = new Map<string, PhonemeViseme>();
let libraryVersion = 0;

/**
 * Register entries with deterministic priority: exact `id` > `symbol` > `aliases`.
 * Only marks entries `isCustom: true` when they differ from the built-in baseline
 * or were added as custom, so untouched defaults retain full coarticulation.
 */
function registerAliasesInto(
  target: Map<string, PhonemeViseme>,
  phonemes: readonly PhonemeEntry[],
  baselines: Map<string, PhonemeEntry> | null
): void {
  const compiled: PhonemeViseme[] = new Array(phonemes.length);
  for (let i = 0; i < phonemes.length; i++) {
    const p = phonemes[i];
    const baseline = baselines?.get(p.id.toLowerCase());
    const modified = baselines ? isEntryModifiedFromPreset(p, baseline) : p.sourcePreset === 'custom';
    compiled[i] = phonemeEntryToViseme(p, modified);
  }

  // Pass 1: secondary aliases (don't override another entry's alias if already claimed by a custom entry)
  for (let i = 0; i < phonemes.length; i++) {
    const p = phonemes[i];
    const vis = compiled[i];
    if (Array.isArray(p.aliases)) {
      for (let j = 0; j < p.aliases.length; j++) {
        const alias = p.aliases[j].trim().toLowerCase();
        if (!alias) continue;
        const prev = target.get(alias);
        if (!prev || vis.isCustom || !prev.isCustom) {
          target.set(alias, vis);
        }
      }
    }
  }
  // Pass 2: display symbols
  for (let i = 0; i < phonemes.length; i++) {
    const p = phonemes[i];
    if (p.symbol) {
      const sym = p.symbol.toLowerCase();
      const vis = compiled[i];
      const prev = target.get(sym);
      if (!prev || vis.isCustom || !prev.isCustom) {
        target.set(sym, vis);
      }
    }
  }
  // Pass 3: exact IDs always take highest priority
  for (let i = 0; i < phonemes.length; i++) {
    target.set(phonemes[i].id.toLowerCase(), compiled[i]);
  }
}

/**
 * Push an updated phoneme store into the runtime lip-sync lookup maps.
 * Triggers lazy CJK cache rebuild on the next utterance build.
 */
export function setRuntimePhonemeLibraryStore(
  store: PhonemeLibraryStore | null | undefined
): void {
  zhOverrides.clear();
  enOverrides.clear();
  if (store && store.languages) {
    const zhLib = store.languages['zh-CN'];
    if (zhLib?.phonemes?.length) {
      registerAliasesInto(zhOverrides, zhLib.phonemes, zhBaselineById);
    }
    const enLib = store.languages['en-US'];
    if (enLib?.phonemes?.length) {
      registerAliasesInto(enOverrides, enLib.phonemes, enBaselineById);
    }
    // If active language is neither zh-CN nor en-US, map its aliases into enOverrides as Latin fallback
    const active = store.activeLanguage;
    if (active && active !== 'zh-CN' && active !== 'en-US') {
      const other = store.languages[active as PhonemeLanguageCode];
      if (other?.phonemes?.length) {
        registerAliasesInto(enOverrides, other.phonemes, null);
      }
    }
  }
  libraryVersion++;
}

export function getRuntimePhonemeLibraryVersion(): number {
  return libraryVersion;
}

/** Look up a Mandarin pinyin initial/final/coda override, or fall back to default. */
export function resolveMandarinPhoneme(
  key: string,
  fallback: PhonemeViseme
): PhonemeViseme {
  return zhOverrides.get(key.toLowerCase()) ?? fallback;
}

/** Look up a Mandarin override only when explicitly customized by the user. */
export function getCustomMandarinPhoneme(key: string): PhonemeViseme | undefined {
  const hit = zhOverrides.get(key.toLowerCase());
  return hit?.isCustom ? hit : undefined;
}

/** Look up an English grapheme/digraph/ARPAbet override, or fall back to default. */
export function resolveEnglishPhoneme(
  key: string,
  fallback: PhonemeViseme
): PhonemeViseme {
  return enOverrides.get(key.toLowerCase()) ?? fallback;
}

/** Look up an English override only when explicitly customized by the user. */
export function getCustomEnglishPhoneme(key: string): PhonemeViseme | undefined {
  const hit = enOverrides.get(key.toLowerCase());
  return hit?.isCustom ? hit : undefined;
}

// ============================================================================
// Zero-allocation runtime slots for per-phoneme sculpted lip-edge anchors
// ============================================================================

let _previewPhonemeEdgeActive = false;
let _previewPhonemeEdgeAnchors: VisemeEdgeAnchors | null = null;

/**
 * Activates or clears the live phoneme-sculpting preview slot used by OralDebugStudio.
 * Passing `active = true` with `edgeAnchors = null` explicitly isolates the previewed
 * phoneme from coarse visemeTuning edge offsets so the user sees the exact phoneme contour.
 */
export function setPreviewPhonemeEdgeAnchors(
  edgeAnchors: VisemeEdgeAnchors | null | undefined,
  active = Boolean(edgeAnchors)
): void {
  _previewPhonemeEdgeActive = active;
  _previewPhonemeEdgeAnchors = edgeAnchors && hasDirtyVisemeEdgeAnchors(edgeAnchors) ? edgeAnchors : null;
}

export function isPreviewPhonemeEdgeActive(): boolean {
  return _previewPhonemeEdgeActive;
}

export function getPreviewPhonemeEdgeAnchors(): VisemeEdgeAnchors | null {
  return _previewPhonemeEdgeActive ? _previewPhonemeEdgeAnchors : null;
}

export interface ActiveSpeechPhonemeEdgeState {
  a: VisemeEdgeAnchors | null;
  wA: number;
  b: VisemeEdgeAnchors | null;
  wB: number;
}

const _activeSpeechEdgeState: ActiveSpeechPhonemeEdgeState = {
  a: null,
  wA: 0,
  b: null,
  wB: 0,
};

export function setActiveSpeechPhonemeEdgeAnchors(
  a: VisemeEdgeAnchors | null | undefined,
  wA: number | undefined,
  b: VisemeEdgeAnchors | null | undefined,
  wB: number | undefined
): void {
  const safeA = a && (wA ?? 0) > 0.001 ? a : null;
  const safeB = b && (wB ?? 0) > 0.001 ? b : null;
  _activeSpeechEdgeState.a = safeA;
  _activeSpeechEdgeState.wA = safeA ? (wA ?? 0) : 0;
  _activeSpeechEdgeState.b = safeB;
  _activeSpeechEdgeState.wB = safeB ? (wB ?? 0) : 0;
}

export function clearActiveSpeechPhonemeEdgeAnchors(): void {
  _activeSpeechEdgeState.a = null;
  _activeSpeechEdgeState.wA = 0;
  _activeSpeechEdgeState.b = null;
  _activeSpeechEdgeState.wB = 0;
}

export function getActiveSpeechPhonemeEdgeState(): ActiveSpeechPhonemeEdgeState {
  return _activeSpeechEdgeState;
}
