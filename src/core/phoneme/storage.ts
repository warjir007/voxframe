/**
 * Validation, localStorage persistence, CRUD, preset import (merge/replace),
 * and JSON import/export helpers for per-language phoneme libraries.
 */
import { clampVisemeEdgeAnchors, hasDirtyVisemeEdgeAnchors } from '../anchors/mouthConfig';
import { clonePhonemes, getDefaultPresetForLanguage } from './presets';
import {
  PRESTON_BLAIR_ORDER,
  type LanguagePhonemeLibrary,
  type PhonemeCategory,
  type PhonemeEntry,
  type PhonemeLanguageCode,
  type PhonemeLibraryStore,
  type PhonemePresetPack,
  type PrestonBlairShape,
} from './types';

export const PHONEME_LIBRARY_STORAGE_KEY = 'voxframe-phoneme-profiles-v1';

/**
 * Increment a language's revision when its built-in default preset table changes.
 * Stale localStorage entries from older revisions migrate once to the new baseline
 * (keeping user custom entries and sculpted edgeAnchors intact), preventing
 * customLibrary.ts from misclassifying outdated defaults as user overrides.
 */
const BUILTIN_PRESET_REVISION: Partial<Record<PhonemeLanguageCode, number>> = {
  'zh-CN': 2,
};

const VALID_CATEGORIES = new Set<PhonemeCategory>([
  'vowel',
  'diphthong',
  'consonant',
  'silence',
]);

const VALID_BLAIR = new Set<PrestonBlairShape>(PRESTON_BLAIR_ORDER);

function clamp(v: unknown, lo: number, hi: number, fallback: number): number {
  const n = typeof v === 'number' && Number.isFinite(v) ? v : Number(v);
  if (!Number.isFinite(n)) return fallback;
  return n < lo ? lo : n > hi ? hi : Math.round(n * 1000) / 1000;
}

function cleanStringArray(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const out: string[] = [];
  const seen = new Set<string>();
  for (const item of raw) {
    if (typeof item !== 'string') continue;
    const t = item.trim();
    if (!t || seen.has(t)) continue;
    seen.add(t);
    out.push(t.slice(0, 32));
  }
  return out;
}

export function clampPhonemeEntry(raw: unknown, fallbackId = 'custom'): PhonemeEntry {
  const src = (raw && typeof raw === 'object' ? raw : {}) as Partial<PhonemeEntry>;
  const rawId = typeof src.id === 'string' && src.id.trim() ? src.id.trim() : fallbackId;
  const symbol =
    typeof src.symbol === 'string' && src.symbol.trim()
      ? src.symbol.trim().slice(0, 24)
      : rawId.slice(0, 24);
  const ipa =
    typeof src.ipa === 'string' ? src.ipa.trim().slice(0, 24) : '';
  const label =
    typeof src.label === 'string' ? src.label.trim().slice(0, 48) : symbol;
  const category: PhonemeCategory =
    src.category && VALID_CATEGORIES.has(src.category) ? src.category : 'vowel';
  const prestonBlair: PrestonBlairShape =
    src.prestonBlair && VALID_BLAIR.has(src.prestonBlair) ? src.prestonBlair : 'C';

  const soundSensitivity =
    typeof src.soundSensitivity === 'number' && Number.isFinite(src.soundSensitivity)
      ? clamp(src.soundSensitivity, 0.12, 1.80, 1.0)
      : undefined;

  const holdRatio =
    typeof src.holdRatio === 'number' && Number.isFinite(src.holdRatio)
      ? clamp(src.holdRatio, 0, 0.85, 0.45)
      : undefined;

  const transitionRatio =
    typeof src.transitionRatio === 'number' && Number.isFinite(src.transitionRatio)
      ? clamp(src.transitionRatio, 0.1, 0.9, 0.4)
      : undefined;

  const minDurationMs =
    typeof src.minDurationMs === 'number' && Number.isFinite(src.minDurationMs)
      ? clamp(src.minDurationMs, 0, 300, 0)
      : undefined;

  const cornerLift =
    typeof src.cornerLift === 'number' && Number.isFinite(src.cornerLift)
      ? clamp(src.cornerLift, -0.5, 0.5, 0)
      : undefined;

  const jawDrop =
    typeof src.jawDrop === 'number' && Number.isFinite(src.jawDrop)
      ? clamp(src.jawDrop, 0.5, 1.5, 1.0)
      : undefined;

  const tongueRetract =
    typeof src.tongueRetract === 'number' && Number.isFinite(src.tongueRetract)
      ? clamp(src.tongueRetract, 0, 1, 0)
      : undefined;

  // Absent in old libraries: keep undefined so runtime defaults apply
  // (teethGap = openness*0.8, tongueBack = 0) instead of freezing a value.
  const teethGap =
    typeof src.teethGap === 'number' && Number.isFinite(src.teethGap)
      ? clamp(src.teethGap, 0, 1, 0)
      : undefined;
  const tongueBack =
    typeof src.tongueBack === 'number' && Number.isFinite(src.tongueBack)
      ? clamp(src.tongueBack, 0, 1, 0)
      : undefined;

  const tongueSrc = (src.tongue && typeof src.tongue === 'object') ? src.tongue as unknown as Record<string, unknown> : null;
  const tongue = tongueSrc
    ? {
        tipUp: clamp(tongueSrc.tipUp, 0, 1, 0.04),
        tipFront: clamp(tongueSrc.tipFront, 0, 1, 0.45),
        bladeUp: clamp(tongueSrc.bladeUp, 0, 1, 0),
        bodyUp: clamp(tongueSrc.bodyUp, 0, 1, 0.25),
        bodyFront: clamp(tongueSrc.bodyFront, 0, 1, 0.5),
        curl: clamp(tongueSrc.curl, 0, 1, 0),
        groove: clamp(tongueSrc.groove, 0, 1, 0),
        lateral: clamp(tongueSrc.lateral, 0, 1, 0),
      }
    : undefined;

  const edgeAnchors = clampVisemeEdgeAnchors(src.edgeAnchors);

  return {
    id: rawId.slice(0, 40),
    symbol,
    ipa,
    label,
    category,
    prestonBlair,
    examples: cleanStringArray(src.examples),
    aliases: cleanStringArray(src.aliases),
    openness: clamp(src.openness, 0, 1, 0.3),
    spread: clamp(src.spread, -1, 1, 0),
    roundness: clamp(src.roundness, 0, 1, 0),
    lipPress: clamp(src.lipPress, 0, 1, 0),
    labiodental: clamp(src.labiodental, 0, 1, 0),
    weight: clamp(src.weight, 0.1, 3.0, 1.0),
    ...(soundSensitivity !== undefined ? { soundSensitivity } : {}),
    ...(holdRatio !== undefined ? { holdRatio } : {}),
    ...(transitionRatio !== undefined ? { transitionRatio } : {}),
    ...(minDurationMs !== undefined ? { minDurationMs } : {}),
    ...(cornerLift !== undefined ? { cornerLift } : {}),
    ...(jawDrop !== undefined ? { jawDrop } : {}),
    tongueLift: clamp(src.tongueLift, 0, 1, 0.04),
    tongueCurl: clamp(src.tongueCurl, -1, 1, 0),
    tongueBlade: clamp(src.tongueBlade, 0, 1, 0),
    tongueProtrusion: clamp(src.tongueProtrusion, 0, 1, 0),
    ...(tongueRetract !== undefined ? { tongueRetract } : {}),
    ...(teethGap !== undefined ? { teethGap } : {}),
    ...(tongueBack !== undefined ? { tongueBack } : {}),
    ...(tongue ? { tongue } : {}),
    ...(src.tongueKey === true ? { tongueKey: true } : {}),
    ...(edgeAnchors ? { edgeAnchors } : {}),
    sourcePreset:
      typeof src.sourcePreset === 'string' ? src.sourcePreset.slice(0, 40) : 'custom',
  };
}

export function createDefaultLanguageLibrary(
  language: PhonemeLanguageCode
): LanguagePhonemeLibrary {
  const preset = getDefaultPresetForLanguage(language);
  const rev = BUILTIN_PRESET_REVISION[language];
  return {
    language,
    updatedAt: new Date().toISOString(),
    activePresetId: preset.id,
    ...(rev !== undefined ? { presetRevision: rev } : {}),
    phonemes: clonePhonemes(preset.phonemes),
  };
}

export function createDefaultPhonemeStore(): PhonemeLibraryStore {
  return {
    version: 1,
    activeLanguage: 'zh-CN',
    languages: {
      'zh-CN': createDefaultLanguageLibrary('zh-CN'),
      'en-US': createDefaultLanguageLibrary('en-US'),
    },
  };
}

export function loadPhonemeLibraryStore(): PhonemeLibraryStore {
  try {
    const raw = localStorage.getItem(PHONEME_LIBRARY_STORAGE_KEY);
    if (!raw) return createDefaultPhonemeStore();
    const parsed = JSON.parse(raw) as Partial<PhonemeLibraryStore>;
    if (!parsed || typeof parsed !== 'object') return createDefaultPhonemeStore();
    const languages: Partial<Record<PhonemeLanguageCode, LanguagePhonemeLibrary>> = {};
    let didMigrate = false;
    if (parsed.languages && typeof parsed.languages === 'object') {
      for (const [k, v] of Object.entries(parsed.languages)) {
        if (!v || typeof v !== 'object') continue;
        const lang = k as PhonemeLanguageCode;
        const rawList = Array.isArray((v as LanguagePhonemeLibrary).phonemes)
          ? (v as LanguagePhonemeLibrary).phonemes
          : [];
        const seen = new Set<string>();
        const cleanList: PhonemeEntry[] = [];
        for (let i = 0; i < rawList.length; i++) {
          const item = clampPhonemeEntry(rawList[i], `p_${i}`);
          if (seen.has(item.id)) continue;
          seen.add(item.id);
          cleanList.push(item);
        }
        const rawPresetRev = (v as LanguagePhonemeLibrary).presetRevision;
        let presetRevision =
          typeof rawPresetRev === 'number' && Number.isFinite(rawPresetRev)
            ? rawPresetRev
            : undefined;
        let migratedPhonemes = cleanList;
        const targetRev = BUILTIN_PRESET_REVISION[lang];
        if (targetRev !== undefined && (presetRevision ?? 1) < targetRev) {
          const preset = getDefaultPresetForLanguage(lang);
          const presetById = new Map<string, PhonemeEntry>();
          for (const item of clonePhonemes(preset.phonemes)) {
            presetById.set(item.id.toLowerCase(), item);
          }
          const seenMigrated = new Set<string>();
          migratedPhonemes = cleanList.map((entry) => {
            const key = entry.id.toLowerCase();
            seenMigrated.add(key);
            const updatedPreset = presetById.get(key);
            if (!updatedPreset) return entry;
            if (entry.sourcePreset === 'custom') return entry;
            // Only migrate entries originating from the built-in preset (or legacy untagged preset IDs).
            if (entry.sourcePreset && entry.sourcePreset !== preset.id) return entry;
            return hasDirtyVisemeEdgeAnchors(entry.edgeAnchors)
              ? { ...updatedPreset, edgeAnchors: entry.edgeAnchors }
              : updatedPreset;
          });
          // Append any newly added built-in preset entries absent from older caches.
          for (const item of presetById.values()) {
            if (!seenMigrated.has(item.id.toLowerCase())) {
              migratedPhonemes.push(item);
            }
          }
          presetRevision = targetRev;
          didMigrate = true;
        }
        languages[lang] = {
          language: lang,
          updatedAt:
            typeof (v as LanguagePhonemeLibrary).updatedAt === 'string'
              ? (v as LanguagePhonemeLibrary).updatedAt
              : new Date().toISOString(),
          activePresetId:
            typeof (v as LanguagePhonemeLibrary).activePresetId === 'string'
              ? (v as LanguagePhonemeLibrary).activePresetId
              : undefined,
          ...(presetRevision !== undefined ? { presetRevision } : {}),
          phonemes: migratedPhonemes,
        };
      }
    }
    const activeLanguage = (parsed.activeLanguage as PhonemeLanguageCode) || 'zh-CN';
    if (!languages[activeLanguage]) {
      languages[activeLanguage] = createDefaultLanguageLibrary(activeLanguage);
    }
    const store: PhonemeLibraryStore = {
      version: 1,
      activeLanguage,
      languages,
    };
    if (didMigrate) {
      savePhonemeLibraryStore(store);
    }
    return store;
  } catch {
    return createDefaultPhonemeStore();
  }
}

export function savePhonemeLibraryStore(store: PhonemeLibraryStore): void {
  try {
    localStorage.setItem(PHONEME_LIBRARY_STORAGE_KEY, JSON.stringify(store));
  } catch {
    // Ignore quota/storage errors
  }
}

export function getOrCreateLanguageLibrary(
  store: PhonemeLibraryStore,
  language: PhonemeLanguageCode
): LanguagePhonemeLibrary {
  return store.languages[language] ?? createDefaultLanguageLibrary(language);
}

export function importPresetIntoLibrary(
  library: LanguagePhonemeLibrary,
  preset: PhonemePresetPack,
  mode: 'merge' | 'replace'
): LanguagePhonemeLibrary {
  const incoming = clonePhonemes(preset.phonemes);
  const rev = BUILTIN_PRESET_REVISION[library.language];
  if (mode === 'replace') {
    return {
      ...library,
      activePresetId: preset.id,
      ...(rev !== undefined ? { presetRevision: rev } : {}),
      updatedAt: new Date().toISOString(),
      phonemes: incoming,
    };
  }
  // Merge: overwrite entries matching id, preserve user custom entries
  const nextMap = new Map<string, PhonemeEntry>();
  for (const existing of library.phonemes) {
    nextMap.set(existing.id, existing);
  }
  for (const item of incoming) {
    nextMap.set(item.id, item);
  }
  return {
    ...library,
    activePresetId: preset.id,
    ...(rev !== undefined ? { presetRevision: rev } : {}),
    updatedAt: new Date().toISOString(),
    phonemes: Array.from(nextMap.values()),
  };
}

export function serializePhonemeLibrary(library: LanguagePhonemeLibrary): string {
  return JSON.stringify(
    {
      $schema: 'voxframe.phoneme_library.v1',
      language: library.language,
      activePresetId: library.activePresetId,
      updatedAt: library.updatedAt,
      phonemes: library.phonemes,
    },
    null,
    2
  );
}

export function parsePhonemeLibraryJson(
  raw: string
): { ok: true; phonemes: PhonemeEntry[]; language?: PhonemeLanguageCode } | { ok: false; error: string } {
  let obj: unknown;
  try {
    obj = JSON.parse(raw);
  } catch {
    return { ok: false, error: 'JSON 格式错误，请检查括号与逗号。' };
  }
  if (!obj || typeof obj !== 'object') {
    return { ok: false, error: 'JSON 顶层必须是对象或音素数组。' };
  }
  const list = Array.isArray(obj)
    ? obj
    : Array.isArray((obj as { phonemes?: unknown }).phonemes)
      ? ((obj as { phonemes: unknown[] }).phonemes)
      : null;
  if (!list || list.length === 0) {
    return { ok: false, error: '未找到有效的 phonemes 数组。' };
  }
  const seen = new Set<string>();
  const clean: PhonemeEntry[] = [];
  for (let i = 0; i < list.length; i++) {
    const item = clampPhonemeEntry(list[i], `imp_${i}`);
    let id = item.id;
    let suffix = 1;
    while (seen.has(id)) {
      id = `${item.id}_${suffix++}`;
    }
    seen.add(id);
    clean.push({ ...item, id });
  }
  const lang =
    !Array.isArray(obj) && typeof (obj as { language?: unknown }).language === 'string'
      ? ((obj as { language: PhonemeLanguageCode }).language)
      : undefined;
  return { ok: true, phonemes: clean, language: lang };
}

/** Suggest a unique phoneme ID when the user clicks "+ 新增音素". */
export function suggestUniquePhonemeId(
  existing: readonly PhonemeEntry[],
  base: string
): string {
  const clean = base.trim().replace(/[^A-Za-z0-9_\-\u00c0-\u024f\u0250-\u02af]/g, '') || 'PH';
  const ids = new Set(existing.map((p) => p.id));
  if (!ids.has(clean)) return clean;
  let i = 2;
  while (ids.has(`${clean}_${i}`)) i++;
  return `${clean}_${i}`;
}
