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
import type {
  PhonemeEntry,
  PhonemeLanguageCode,
  PhonemeLibraryStore,
} from '../../../core/phoneme';
import { computePhonemeSoundSensitivity } from './core';
import type { PhonemeViseme } from './types';

export function phonemeEntryToViseme(entry: PhonemeEntry): PhonemeViseme {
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

function registerAliasesInto(
  target: Map<string, PhonemeViseme>,
  phonemes: readonly PhonemeEntry[]
): void {
  for (let i = 0; i < phonemes.length; i++) {
    const p = phonemes[i];
    const vis = phonemeEntryToViseme(p);
    const keyLower = p.id.toLowerCase();
    target.set(keyLower, vis);
    if (p.symbol) {
      target.set(p.symbol.toLowerCase(), vis);
    }
    if (Array.isArray(p.aliases)) {
      for (let j = 0; j < p.aliases.length; j++) {
        const alias = p.aliases[j].trim().toLowerCase();
        if (alias) {
          target.set(alias, vis);
        }
      }
    }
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
      registerAliasesInto(zhOverrides, zhLib.phonemes);
    }
    const enLib = store.languages['en-US'];
    if (enLib?.phonemes?.length) {
      registerAliasesInto(enOverrides, enLib.phonemes);
    }
    // If active language is neither zh-CN nor en-US, map its aliases into enOverrides as Latin fallback
    const active = store.activeLanguage;
    if (active && active !== 'zh-CN' && active !== 'en-US') {
      const other = store.languages[active as PhonemeLanguageCode];
      if (other?.phonemes?.length) {
        registerAliasesInto(enOverrides, other.phonemes);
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

/** Look up an English grapheme/digraph/ARPAbet override, or fall back to default. */
export function resolveEnglishPhoneme(
  key: string,
  fallback: PhonemeViseme
): PhonemeViseme {
  return enOverrides.get(key.toLowerCase()) ?? fallback;
}
