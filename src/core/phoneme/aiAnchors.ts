/**
 * AI customization of per-phoneme fine mouth anchors.
 *
 * Entry points that emit the same patch shape:
 *  - Gemini Live tool `set_phoneme_anchors` (server/liveCall.ts)
 *  - Avatar chat JSON block (server/avatarChatRoutes.ts instruction)
 *  - Phoneme panel "AI 锚点 JSON" inbox (paste from any external AI)
 *
 * Patch shape:
 *   { "language": "zh-CN", "phonemes": [
 *     { "id": "a", "openness": 0.9, "jawDrop": 1.2, "cornerLift": -0.05,
 *       "edgeAnchors": { "ml": {"du": -0.04, "dv": 0.02},
 *                        "ll": {"du": 0, "dv": 0.10},
 *                        "extraPoints": [{"rim":"lower","t":0.5,"du":0,"dv":0.06}] } } ] }
 *
 * Everything is range-clamped; unknown phoneme ids are reported in
 * `skipped`, never silently created. `edgeAnchors: null` resets one
 * phoneme's fine anchors. Applied patches persist in the phoneme library
 * store (localStorage), sync to the lip-sync runtime immediately, and the
 * exact validated JSON is kept in a log for real-time UI display + reuse.
 */
import { clampVisemeEdgeAnchors } from '../anchors/mouthConfig';
import type {
  LanguagePhonemeLibrary,
  PhonemeEntry,
  PhonemeLanguageCode,
  PhonemeLibraryStore,
} from './types';

export const PHONEME_ANCHORS_AI_EVENT = 'voxframe:phoneme-anchors-ai';
export const PHONEME_ANCHORS_AI_LOG_KEY = 'voxframe-phoneme-anchors-ai-log-v1';

export interface AiPhonemeAnchorLogEntry {
  at: string;
  source: 'live-tool' | 'chat' | 'panel';
  applied: string[];
  skipped: string[];
  json: string;
}

function clampNum(v: unknown, lo: number, hi: number): number | undefined {
  const n = typeof v === 'number' ? v : Number(v);
  if (!Number.isFinite(n)) return undefined;
  return Math.round(Math.max(lo, Math.min(hi, n)) * 1000) / 1000;
}

const SCALAR_RANGES: Record<string, [number, number]> = {
  openness: [0, 1],
  spread: [-1, 1],
  roundness: [0, 1],
  lipPress: [0, 1],
  labiodental: [0, 1],
  tongueLift: [0, 1],
  tongueCurl: [-1, 1],
  tongueBlade: [0, 1],
  tongueProtrusion: [0, 1],
  tongueRetract: [0, 1],
  teethGap: [0, 1],
  tongueBack: [0, 1],
  weight: [0.1, 3],
  soundSensitivity: [0.12, 1.8],
  holdRatio: [0, 0.85],
  transitionRatio: [0.1, 0.9],
  minDurationMs: [0, 300],
  cornerLift: [-0.5, 0.5],
  jawDrop: [0.5, 1.5],
};

export interface AiPhonemeAnchorPatchResult {
  store: PhonemeLibraryStore;
  applied: string[];
  skipped: string[];
  appliedJson: string;
}

/** Pure patch application; caller persists + syncs runtime + shows JSON. */
export function applyAiPhonemeAnchorPatch(
  store: PhonemeLibraryStore,
  payload: unknown,
  nowIso = new Date().toISOString()
): AiPhonemeAnchorPatchResult {
  const src = (payload && typeof payload === 'object' ? payload : {}) as {
    language?: unknown;
    phonemes?: unknown;
  };
  const language = (
    typeof src.language === 'string' && store.languages[src.language as PhonemeLanguageCode]
      ? src.language
      : store.activeLanguage
  ) as PhonemeLanguageCode;
  const lib: LanguagePhonemeLibrary | undefined = store.languages[language];
  const items = Array.isArray(src.phonemes) ? src.phonemes.slice(0, 64) : [];
  const applied: string[] = [];
  const skipped: string[] = [];
  const appliedItems: unknown[] = [];
  if (!lib) return { store, applied, skipped: ['(no library)'], appliedJson: '{}' };

  const byKey = new Map<string, PhonemeEntry>();
  for (const p of lib.phonemes) {
    byKey.set(p.id.toLowerCase(), p);
    byKey.set(p.symbol.toLowerCase(), p);
    for (const al of p.aliases) byKey.set(al.toLowerCase(), p);
  }
  const patched = new Map<string, PhonemeEntry>();
  for (const rawItem of items) {
    if (!rawItem || typeof rawItem !== 'object') continue;
    const item = rawItem as Record<string, unknown>;
    const key = typeof item.id === 'string' ? item.id.trim().toLowerCase() : '';
    const entry = key ? byKey.get(key) : undefined;
    if (!entry) {
      if (key) skipped.push(key);
      continue;
    }
    const next: PhonemeEntry = { ...(patched.get(entry.id) ?? entry) };
    const appliedItem: Record<string, unknown> = { id: entry.id };
    for (const [field, [lo, hi]] of Object.entries(SCALAR_RANGES)) {
      if (item[field] !== undefined) {
        const v = clampNum(item[field], lo, hi);
        if (v !== undefined) {
          (next as unknown as Record<string, unknown>)[field] = v;
          appliedItem[field] = v;
        }
      }
    }
    if (item.edgeAnchors === null) {
      delete next.edgeAnchors;
      appliedItem.edgeAnchors = null;
    } else if (item.edgeAnchors !== undefined) {
      const ea = clampVisemeEdgeAnchors(item.edgeAnchors);
      if (ea) {
        next.edgeAnchors = ea;
        appliedItem.edgeAnchors = ea;
      }
    }
    patched.set(entry.id, next);
    applied.push(entry.id);
    appliedItems.push(appliedItem);
  }
  const appliedJson = JSON.stringify({ language, phonemes: appliedItems }, null, 2);
  if (applied.length === 0) return { store, applied, skipped, appliedJson };
  return {
    store: {
      ...store,
      languages: {
        ...store.languages,
        [language]: {
          ...lib,
          updatedAt: nowIso,
          phonemes: lib.phonemes.map((p) => patched.get(p.id) ?? p),
        },
      },
    },
    applied,
    skipped,
    appliedJson,
  };
}

/** Extract a ```json phoneme-anchor patch block from AI chat text, if any. */
export function extractAiPhonemeAnchorPatch(text: string): unknown | null {
  const m = text.match(/```json\s*([\s\S]*?)```/i);
  if (!m) return null;
  try {
    const parsed = JSON.parse(m[1]) as { phonemes?: unknown };
    return Array.isArray(parsed?.phonemes) ? parsed : null;
  } catch {
    return null;
  }
}

export function loadAiPhonemeAnchorLog(): AiPhonemeAnchorLogEntry[] {
  try {
    const raw = localStorage.getItem(PHONEME_ANCHORS_AI_LOG_KEY);
    const parsed = raw ? (JSON.parse(raw) as unknown) : [];
    return Array.isArray(parsed) ? (parsed as AiPhonemeAnchorLogEntry[]).slice(0, 20) : [];
  } catch {
    return [];
  }
}

export function appendAiPhonemeAnchorLog(entry: AiPhonemeAnchorLogEntry): void {
  try {
    const log = [entry, ...loadAiPhonemeAnchorLog()].slice(0, 20);
    localStorage.setItem(PHONEME_ANCHORS_AI_LOG_KEY, JSON.stringify(log));
  } catch {
    // storage unavailable; live event still fires
  }
}
