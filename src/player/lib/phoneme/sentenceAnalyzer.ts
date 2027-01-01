/**
 * On-demand sentence-to-phoneme analyzer for the Oral Studio tester.
 * Reuses the exact runtime Mandarin/English rule tables and user custom phoneme
 * overrides without adding any work to the 60fps lip-sync render loop.
 */
import type { OralDebugPoseParams } from '../../../core/oralPresets';
import type {
  LanguagePhonemeLibrary,
  PhonemeEntry,
  PrestonBlairShape,
} from '../../../core/phoneme';
import { resolveEnglishPhoneme, resolveMandarinPhoneme } from './customLibrary';
import {
  DICT_RULE_KEY_MAP,
  DIGRAPH_RULES,
  ENGLISH_PRONUNCIATION_DICT,
  SINGLE_RULES,
  wordToVisemes,
} from './english';
import {
  ALVEOLAR_TAIL_N,
  isCjkChar,
  MANDARIN_INITIAL_RULES,
  MEDIAL_I,
  MEDIAL_U,
  MEDIAL_V,
  PINYIN_SYLLABLE_GROUPS,
  VELAR_TAIL_NG,
} from './mandarin';
import { pinyinToVisemes } from './timeline';
import type { PhonemeViseme } from './types';

export interface SentencePhonemeToken {
  index: number;
  /** Normalized lookup key (e.g. 'zh', 'a', 'ng', 'th', 'ee'). */
  key: string;
  /** Display symbol (prefers matched library entry symbol). */
  symbol: string;
  /** IPA transcription when available from active library or fallback map. */
  ipa: string;
  /** Preston Blair viseme shape code (A–X). */
  prestonBlair: PrestonBlairShape;
  /** Source character / word / token from the input sentence. */
  sourceToken: string;
  /** Optional pinyin syllable for Chinese characters. */
  pinyin?: string;
  /** ID of the matching entry in the active phoneme library, if found. */
  matchedEntryId?: string;
  /** True if matched entry is user-created/custom. */
  isCustom: boolean;
  /** True if this token resolved through a library override entry. */
  hasOverride: boolean;
  /** Exact real-time mouth & tongue pose to drive the digital-human preview. */
  pose: OralDebugPoseParams;
  /** Relative role label for UI grouping. */
  role: 'initial' | 'medial' | 'final' | 'coda' | 'phoneme' | 'custom';
}

export interface SentenceCharGroup {
  id: string;
  sourceToken: string;
  pinyin?: string;
  tokenIndices: number[];
}

export interface SentenceAnalysisResult {
  tokens: SentencePhonemeToken[];
  groups: SentenceCharGroup[];
  uniqueKeys: string[];
  customHitCount: number;
}

const FALLBACK_IPA: Record<string, string> = {
  // Mandarin initials & finals
  b: '/p/', p: '/pʰ/', m: '/m/', f: '/f/',
  d: '/t/', t: '/tʰ/', n: '/n/', l: '/l/',
  g: '/k/', k: '/kʰ/', h: '/x/',
  j: '/tɕ/', q: '/tɕʰ/', x: '/ɕ/',
  zh: '/ʈʂ/', ch: '/ʈʂʰ/', sh: '/ʂ/', r: '/ɻ/',
  z: '/ts/', c: '/tsʰ/', s: '/s/',
  w: '/w/', y: '/j/',
  a: '/a/', o: '/o/', e: '/ɤ/', i: '/i/', u: '/u/', ü: '/y/', v: '/y/',
  ai: '/ai̯/', ei: '/ei̯/', ao: '/ɑu̯/', ou: '/ou̯/', iu: '/jou̯/', ui: '/wei̯/',
  er: '/ɑɚ̯/', ng: '/ŋ/',
  // English digraphs & common vowels
  th: '/θ/', ph: '/f/', qu: '/kw/', wh: '/w/', oo: '/uː/', ew: '/juː/',
  eu: '/juː/', ue: '/uː/', oe: '/oʊ/', ow: '/oʊ/', oa: '/oʊ/', au: '/ɔː/',
  aw: '/ɔː/', oi: '/ɔɪ/', oy: '/ɔɪ/', ee: '/iː/', ea: '/iː/', ie: '/iː/',
  ay: '/eɪ/', ir: '/ɜːr/', ur: '/ɜːr/', ar: '/ɑːr/', or: '/ɔːr/',
};

let charToPinyinMap: Map<string, string> | null = null;

function ensureCharToPinyinMap(): Map<string, string> {
  if (charToPinyinMap) return charToPinyinMap;
  const map = new Map<string, string>();
  for (const [py, chars] of PINYIN_SYLLABLE_GROUPS) {
    for (let i = 0; i < chars.length; i++) {
      const ch = chars[i];
      if (!map.has(ch)) {
        map.set(ch, py);
      }
    }
  }
  charToPinyinMap = map;
  return map;
}

function visemeToPose(v: PhonemeViseme): OralDebugPoseParams {
  return {
    openness: v.openness ?? 0,
    spread: v.spread ?? 0,
    roundness: v.roundness ?? 0,
    lipPress: v.lipPress ?? 0,
    labiodental: v.labiodental ?? 0,
    tongueLift: v.tongueLift ?? 0,
    tongueCurl: v.tongueCurl ?? 0,
    tongueBlade: v.tongueBlade ?? 0,
    tongueProtrusion: v.tongueProtrusion ?? 0,
    teethGap: v.teethGap ?? v.openness * 0.8,
    tongueBack: v.tongueBack ?? 0,
    ...(v.tongue ? { tongue: { ...v.tongue } } : {}),
  };
}

function inferPrestonBlair(pose: OralDebugPoseParams): PrestonBlairShape {
  if (pose.lipPress >= 0.55) return 'A';
  if (pose.labiodental >= 0.45) return 'G';
  if (pose.roundness >= 0.72) return pose.openness >= 0.48 ? 'E' : 'F';
  if (pose.openness >= 0.65) return 'D';
  if (pose.openness >= 0.40) return 'C';
  if (pose.tongueLift >= 0.62) return 'H';
  if (pose.openness <= 0.10) return 'X';
  return 'B';
}

function buildEntryLookup(library: LanguagePhonemeLibrary | undefined): Map<string, PhonemeEntry> {
  const map = new Map<string, PhonemeEntry>();
  if (!library?.phonemes?.length) return map;
  for (const p of library.phonemes) {
    const idKey = p.id.toLowerCase();
    if (!map.has(idKey)) map.set(idKey, p);
    if (p.symbol) {
      const symKey = p.symbol.toLowerCase();
      if (!map.has(symKey)) map.set(symKey, p);
    }
    if (Array.isArray(p.aliases)) {
      for (const a of p.aliases) {
        const clean = a.trim().toLowerCase();
        if (clean && !map.has(clean)) map.set(clean, p);
      }
    }
  }
  return map;
}

function makeToken(
  index: number,
  rawKey: string,
  viseme: PhonemeViseme,
  sourceToken: string,
  role: SentencePhonemeToken['role'],
  entryLookup: Map<string, PhonemeEntry>,
  pinyin?: string,
  explicitEntry?: PhonemeEntry
): SentencePhonemeToken {
  const normKey = rawKey.toLowerCase();
  const entry =
    explicitEntry ??
    entryLookup.get(normKey) ??
    (normKey === 'v' ? entryLookup.get('ü') : undefined);
  const pose = visemeToPose(viseme);
  return {
    index,
    key: normKey,
    symbol: entry?.symbol || rawKey.toUpperCase(),
    ipa: entry?.ipa || FALLBACK_IPA[normKey] || '',
    prestonBlair: entry?.prestonBlair || inferPrestonBlair(pose),
    sourceToken,
    pinyin,
    matchedEntryId: entry?.id,
    isCustom: entry?.sourcePreset === 'custom',
    hasOverride: Boolean(entry),
    pose,
    role,
  };
}

function entryToViseme(entry: PhonemeEntry): PhonemeViseme {
  return {
    openness: entry.openness,
    spread: entry.spread,
    roundness: entry.roundness,
    lipPress: entry.lipPress,
    labiodental: entry.labiodental,
    tongueLift: entry.tongueLift,
    tongueCurl: entry.tongueCurl,
    tongueBlade: entry.tongueBlade,
    tongueProtrusion: entry.tongueProtrusion,
    teethGap: entry.teethGap ?? entry.openness * 0.8,
    tongueBack: entry.tongueBack ?? 0,
    ...(entry.tongue ? { tongue: { ...entry.tongue } } : {}),
    weight: entry.weight,
    cornerLift: entry.cornerLift,
    jawDrop: entry.jawDrop,
    tongueRetract: entry.tongueRetract,
    holdRatio: entry.holdRatio,
    transitionRatio: entry.transitionRatio,
    minDurationMs: entry.minDurationMs,
    edgeAnchors: entry.edgeAnchors,
    soundSensitivity: entry.soundSensitivity,
  };
}

const MANDARIN_CORE_DEFAULTS: Record<string, PhonemeViseme> = {
  a: { openness: 0.90, teethGap: 0.85, spread: 0.10, roundness: 0.0, tongueLift: 0.0, tongueCurl: 0, tongueBlade: 0.04, tongueProtrusion: 0, tongueBack: 0, lipPress: 0.0, labiodental: 0, weight: 1.12 },
  o: { openness: 0.50, teethGap: 0.45, spread: -0.35, roundness: 0.75, tongueLift: 0.0, tongueCurl: 0, tongueBlade: 0.04, tongueProtrusion: 0, tongueBack: 0.30, lipPress: 0.0, labiodental: 0, weight: 1.08 },
  e: { openness: 0.42, teethGap: 0.35, spread: 0.20, roundness: 0.0, tongueLift: 0.06, tongueCurl: 0, tongueBlade: 0.22, tongueProtrusion: 0, tongueBack: 0.25, lipPress: 0.0, labiodental: 0, weight: 1.0 },
  i: { openness: 0.18, teethGap: 0.10, spread: 0.85, roundness: 0.0, tongueLift: 0.10, tongueCurl: 0, tongueBlade: 0.8, tongueProtrusion: 0, tongueBack: 0, lipPress: 0.0, labiodental: 0, weight: 1.0 },
  u: { openness: 0.20, teethGap: 0.18, spread: -0.70, roundness: 1.0, tongueLift: 0.02, tongueCurl: 0, tongueBlade: 0.08, tongueProtrusion: 0, tongueBack: 0.8, lipPress: 0.0, labiodental: 0, weight: 1.04 },
  ü: { openness: 0.18, teethGap: 0.12, spread: -0.60, roundness: 0.95, tongueLift: 0.08, tongueCurl: 0, tongueBlade: 0.8, tongueProtrusion: 0, tongueBack: 0, lipPress: 0.0, labiodental: 0, weight: 1.04 },
  ai: { openness: 0.92, spread: 0.15, roundness: 0.0, tongueLift: 0.06, tongueCurl: 0, tongueBlade: 0.22, tongueProtrusion: 0, lipPress: 0.0, labiodental: 0, weight: 1.0 },
  ei: { openness: 0.45, spread: 0.65, roundness: 0.0, tongueLift: 0.11, tongueCurl: 0, tongueBlade: 0.55, tongueProtrusion: 0, lipPress: 0.0, labiodental: 0, weight: 1.0 },
  ao: { openness: 0.88, spread: -0.25, roundness: 0.45, tongueLift: 0.02, tongueCurl: 0, tongueBlade: 0.06, tongueProtrusion: 0, lipPress: 0.0, labiodental: 0, weight: 1.0 },
  ou: { openness: 0.48, spread: -0.78, roundness: 0.92, tongueLift: 0.02, tongueCurl: 0, tongueBlade: 0.1, tongueProtrusion: 0, lipPress: 0.0, labiodental: 0, weight: 1.0 },
  iu: { openness: 0.26, spread: -0.62, roundness: 0.82, tongueLift: 0.05, tongueCurl: 0, tongueBlade: 0.25, tongueProtrusion: 0, lipPress: 0.0, labiodental: 0, weight: 1.0 },
  ui: { openness: 0.25, spread: 0.25, roundness: 0.35, tongueLift: 0.08, tongueCurl: 0, tongueBlade: 0.45, tongueProtrusion: 0, lipPress: 0.0, labiodental: 0, weight: 1.0 },
  er: { openness: 0.45, teethGap: 0.40, spread: 0.10, roundness: 0.10, tongueLift: 0.70, tongueCurl: 0.8, tongueBlade: 0.18, tongueProtrusion: 0, tongueBack: 0.15, lipPress: 0.0, labiodental: 0, weight: 1.0 },
};

function decomposeMandarinSyllable(
  rawPinyin: string
): Array<{ key: string; viseme: PhonemeViseme; role: SentencePhonemeToken['role'] }> {
  const pinyin = rawPinyin.toLowerCase().trim();
  if (!pinyin) return [];

  let initial = '';
  let final = pinyin;
  for (const cand of ['zh', 'ch', 'sh']) {
    if (pinyin.startsWith(cand)) {
      initial = cand;
      final = pinyin.slice(2);
      break;
    }
  }
  if (!initial && pinyin.length > 1 && MANDARIN_INITIAL_RULES[pinyin[0]]) {
    initial = pinyin[0];
    final = pinyin.slice(1);
  }

  const isPalatalRounded =
    (initial === 'j' || initial === 'q' || initial === 'x' || initial === 'y') &&
    final.startsWith('u');
  if (isPalatalRounded) {
    final = 'v' + final.slice(1);
  } else if ((initial === 'l' || initial === 'n') && final === 'ue') {
    final = 've';
  }

  const out: Array<{ key: string; viseme: PhonemeViseme; role: SentencePhonemeToken['role'] }> = [];
  if (initial && MANDARIN_INITIAL_RULES[initial]) {
    const skipInitial =
      initial === 'y' && (final.startsWith('v') || final === 'i' || final === 'in' || final === 'ing');
    if (!skipInitial) {
      const base =
        initial === 'w'
          ? resolveMandarinPhoneme('w', MEDIAL_U)
          : resolveMandarinPhoneme(initial, MANDARIN_INITIAL_RULES[initial]);
      out.push({ key: initial, viseme: base, role: 'initial' });
    }
  }

  let coda: 'ng' | 'n' | null = null;
  let core = final;
  if (core.endsWith('ng') && core.length > 2) {
    coda = 'ng';
    core = core.slice(0, -2);
  } else if (core.endsWith('n') && core.length > 1) {
    coda = 'n';
    core = core.slice(0, -1);
  }

  if (core.length >= 2) {
    if (core[0] === 'i' && core !== 'iu') {
      out.push({ key: 'i', viseme: resolveMandarinPhoneme('i', MEDIAL_I), role: 'medial' });
      core = core.slice(1);
    } else if (core[0] === 'u' && core !== 'ui') {
      out.push({ key: 'u', viseme: resolveMandarinPhoneme('u', MEDIAL_U), role: 'medial' });
      core = core.slice(1);
    } else if (core[0] === 'v' && core.length > 1) {
      out.push({ key: 'ü', viseme: resolveMandarinPhoneme('ü', MEDIAL_V), role: 'medial' });
      core = core.slice(1);
    }
  }

  const isRetroflexCarrier = ['zh', 'ch', 'sh', 'r'].includes(initial);
  const isDentalCarrier = ['z', 'c', 's'].includes(initial);
  const coreKey =
    core === 'v'
      ? 'ü'
      : core === 'i' && !coda && isRetroflexCarrier
        ? 'zhi_i'
        : core === 'i' && !coda && isDentalCarrier
          ? 'zi_i'
          : core;
  const fallbackCore =
    coreKey === 'zhi_i'
      ? { openness: 0.24, teethGap: 0.12, spread: -0.16, roundness: 0.46, tongueLift: 0.85, tongueCurl: 0.90, tongueBlade: 0.16, tongueProtrusion: 0, tongueBack: 0.15, lipPress: 0.0, labiodental: 0, weight: 0.96 }
      : coreKey === 'zi_i'
        ? { openness: 0.16, teethGap: 0.06, spread: 0.45, roundness: 0.0, tongueLift: 0.15, tongueCurl: 0, tongueBlade: 0.32, tongueProtrusion: 0, tongueBack: 0, lipPress: 0.0, labiodental: 0, weight: 0.96 }
        : MANDARIN_CORE_DEFAULTS[coreKey];
  if (fallbackCore) {
    out.push({
      key: coreKey,
      viseme: resolveMandarinPhoneme(coreKey, fallbackCore),
      role: 'final',
    });
  } else {
    // Fallback to actual runtime pinyinToVisemes so no syllable is ever lost
    const runtimeSeq = pinyinToVisemes(pinyin);
    if (runtimeSeq.length > 0) {
      out.push({
        key: coreKey || pinyin,
        viseme: runtimeSeq[Math.min(runtimeSeq.length - 1, out.length > 0 ? 1 : 0)],
        role: 'final',
      });
    }
  }

  if (coda === 'ng') {
    out.push({ key: '-ng', viseme: resolveMandarinPhoneme('-ng', VELAR_TAIL_NG), role: 'coda' });
  } else if (coda === 'n') {
    out.push({ key: '-n', viseme: resolveMandarinPhoneme('-n', ALVEOLAR_TAIL_N), role: 'coda' });
  }

  return out;
}

function decomposeEnglishWord(
  rawWord: string
): Array<{ key: string; viseme: PhonemeViseme }> {
  const lower = rawWord.toLowerCase().replace(/[^a-z]/g, '');
  if (!lower) return [];

  const dictMatch = ENGLISH_PRONUNCIATION_DICT.get(lower);
  if (dictMatch && dictMatch.length > 0) {
    return dictMatch.map((v, idx) => {
      const ruleKey = DICT_RULE_KEY_MAP.get(v);
      const resolved = ruleKey ? resolveEnglishPhoneme(ruleKey, v) : v;
      return {
        key: ruleKey || `p${idx + 1}`,
        viseme: resolved,
      };
    });
  }

  const out: Array<{ key: string; viseme: PhonemeViseme }> = [];
  let i = 0;
  while (i < lower.length) {
    if (i === 0 && lower.startsWith('kn') && lower.length > 2) {
      out.push({ key: 'n', viseme: resolveEnglishPhoneme('n', SINGLE_RULES.n) });
      i += 2;
      continue;
    }
    if (i === 0 && lower.startsWith('wr') && lower.length > 2) {
      out.push({ key: 'r', viseme: resolveEnglishPhoneme('r', SINGLE_RULES.r) });
      i += 2;
      continue;
    }
    let matchedDigraph = false;
    if (i + 1 < lower.length) {
      const two = lower.slice(i, i + 2);
      for (const [pat, rule] of DIGRAPH_RULES) {
        if (pat === two) {
          out.push({ key: pat, viseme: resolveEnglishPhoneme(pat, rule) });
          i += 2;
          matchedDigraph = true;
          break;
        }
      }
    }
    if (matchedDigraph) continue;

    const ch = lower[i];
    if (ch === 'e' && i === lower.length - 1 && lower.length > 2 && out.length >= 2) {
      // Silent trailing e
      i += 1;
      continue;
    }
    const singleRule = SINGLE_RULES[ch];
    if (singleRule) {
      out.push({ key: ch, viseme: resolveEnglishPhoneme(ch, singleRule) });
    }
    i += 1;
  }

  if (out.length === 0) {
    const runtime = wordToVisemes(lower);
    runtime.forEach((v, idx) => out.push({ key: lower[idx] || `p${idx + 1}`, viseme: v }));
  }

  return out;
}

/**
 * Extract all phonemes contained in an arbitrary sentence (Chinese, English,
 * Pinyin, or exact custom phoneme symbols/IDs from the active library).
 */
export function analyzeSentencePhonemes(
  text: string,
  activeLibrary?: LanguagePhonemeLibrary
): SentenceAnalysisResult {
  const trimmed = text.trim();
  if (!trimmed) {
    return { tokens: [], groups: [], uniqueKeys: [], customHitCount: 0 };
  }

  const pyMap = ensureCharToPinyinMap();
  const entryLookup = buildEntryLookup(activeLibrary);
  const tokens: SentencePhonemeToken[] = [];
  const groups: SentenceCharGroup[] = [];
  const uniqueSet = new Set<string>();
  let customHitCount = 0;

  // Tokenize sequentially preserving Chinese characters individually and Latin/custom chunks
  const parts = trimmed.match(/[\u3400-\u4dbf\u4e00-\u9fff]|[A-Za-z0-9_'üÜ-]+/g) ?? [];

  for (let pIdx = 0; pIdx < parts.length; pIdx++) {
    const part = parts[pIdx];
    const groupIndices: number[] = [];

    if (part.length === 1 && isCjkChar(part)) {
      const py = pyMap.get(part);
      if (py) {
        const sub = decomposeMandarinSyllable(py);
        for (const item of sub) {
          const tok = makeToken(
            tokens.length,
            item.key,
            item.viseme,
            part,
            item.role,
            entryLookup,
            py
          );
          tokens.push(tok);
          groupIndices.push(tok.index);
          uniqueSet.add(tok.key);
          if (tok.isCustom) customHitCount++;
        }
        groups.push({ id: `g-${pIdx}-${part}`, sourceToken: part, pinyin: py, tokenIndices: groupIndices });
      }
      continue;
    }

    // Check if the user typed an exact custom phoneme ID / symbol / alias directly
    const directEntry = entryLookup.get(part.toLowerCase());
    if (directEntry && (directEntry.sourcePreset === 'custom' || part.length <= 3)) {
      const tok = makeToken(
        tokens.length,
        directEntry.symbol || directEntry.id,
        entryToViseme(directEntry),
        part,
        'custom',
        entryLookup,
        undefined,
        directEntry
      );
      tokens.push(tok);
      groupIndices.push(tok.index);
      uniqueSet.add(tok.key);
      if (tok.isCustom) customHitCount++;
      groups.push({ id: `g-${pIdx}-${part}`, sourceToken: part, tokenIndices: groupIndices });
      continue;
    }

    // If active language is zh-CN and the token looks like a valid pinyin syllable
    const lowerPart = part.toLowerCase();
    const isLikelyEnglish = ENGLISH_PRONUNCIATION_DICT.has(lowerPart);
    if (activeLibrary?.language === 'zh-CN' && !isLikelyEnglish && /^[a-züv]+$/.test(lowerPart)) {
      const normPy = lowerPart.replace(/ü/g, 'v');
      const sub = decomposeMandarinSyllable(normPy);
      if (sub.length > 0) {
        for (const item of sub) {
          const tok = makeToken(
            tokens.length,
            item.key,
            item.viseme,
            part,
            item.role,
            entryLookup,
            lowerPart
          );
          tokens.push(tok);
          groupIndices.push(tok.index);
          uniqueSet.add(tok.key);
          if (tok.isCustom) customHitCount++;
        }
        groups.push({ id: `g-${pIdx}-${part}`, sourceToken: part, pinyin: lowerPart, tokenIndices: groupIndices });
        continue;
      }
    }

    // Default: English word / Latin grapheme breakdown
    const engTokens = decomposeEnglishWord(part);
    for (const item of engTokens) {
      const tok = makeToken(
        tokens.length,
        item.key,
        item.viseme,
        part,
        'phoneme',
        entryLookup
      );
      tokens.push(tok);
      groupIndices.push(tok.index);
      uniqueSet.add(tok.key);
      if (tok.isCustom) customHitCount++;
    }
    if (groupIndices.length > 0) {
      groups.push({ id: `g-${pIdx}-${part}`, sourceToken: part, tokenIndices: groupIndices });
    }
  }

  return {
    tokens,
    groups,
    uniqueKeys: Array.from(uniqueSet),
    customHitCount,
  };
}
