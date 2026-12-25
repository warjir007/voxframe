import type { VisemeEdgeAnchors } from '../types';

/**
 * Configurable per-language phoneme-to-viseme & tongue parameter contracts.
 * Combines IPA notation, Preston Blair mouth classification (A-X), and
 * VoxFrame's parametric mouth & tongue articulation model.
 */

export type PhonemeLanguageCode =
  | 'zh-CN'
  | 'en-US'
  | 'ja-JP'
  | 'ko-KR'
  | 'es-ES'
  | 'fr-FR'
  | 'de-DE';

/** Classic Preston Blair 9-shape animation mouth taxonomy (A-H + X rest). */
export type PrestonBlairShape = 'A' | 'B' | 'C' | 'D' | 'E' | 'F' | 'G' | 'H' | 'X';

export type PhonemeCategory = 'vowel' | 'diphthong' | 'consonant' | 'silence';

/**
 * Four-point tongue articulation model (tip / blade / body / root), all 0..1.
 * Legacy tongueLift/Curl/Blade/Protrusion remain as a compatibility mapping
 * (see player/lib/phoneme/tongueModel.ts derive/apply helpers).
 */
export interface TongueArticulation {
  /** Tongue-tip height: 1 = touching alveolar ridge/upper teeth. */
  tipUp: number;
  /** Tongue-tip frontness: 1 = interdental (between teeth), 0 = retracted. */
  tipFront: number;
  /** Tongue-blade raise (postalveolar/palatal constriction). */
  bladeUp: number;
  /** Tongue-body height (vowel height / dorsum raise). */
  bodyUp: number;
  /** Tongue-body frontness: 1 = front vowel, 0 = back vowel/velar. */
  bodyFront: number;
  /** Retroflex curl (R/ER/zh-group). */
  curl: number;
  /** Midline groove (S/Z sibilant channel). */
  groove: number;
  /** Lateral lowering for airflow around the sides (L). */
  lateral: number;
}

export interface PhonemeEntry {
  /** Stable unique ID within its language table (e.g. "AA", "TH", "zh", "ü", "custom_1"). */
  id: string;
  /** Primary displayed phoneme symbol (e.g. "AA", "TH", "zh", "ü"). */
  symbol: string;
  /** International Phonetic Alphabet transcription (e.g. "/ɑː/", "/θ/", "/ʈʂ/"). */
  ipa: string;
  /** Concise human-readable name/hint (e.g. "啊 · 大张口", "father / odd"). */
  label: string;
  /** Articulatory class used for filtering and timing heuristics. */
  category: PhonemeCategory;
  /** Preston Blair equivalent mouth shape classification. */
  prestonBlair: PrestonBlairShape;
  /** Example syllables/words demonstrating this phoneme. */
  examples: string[];
  /**
   * Optional runtime trigger aliases (e.g. pinyin initials/finals like "zh", "v", "ü",
   * or English graphemes/digraphs like "th", "sh", "ee", "oo") used by the lip-sync
   * schedule builder so edits take effect immediately during live speech.
   */
  aliases: string[];

  // --- Mouth / Lip Parameters (maps directly to PhonemeViseme) ---
  /** Vertical jaw/lip opening: 0..1 */
  openness: number;
  /** Horizontal lip spread: -1 (pursed) .. +1 (retracted/smile) */
  spread: number;
  /** Lip pursing/protrusion roundness: 0..1 */
  roundness: number;
  /** Bilabial compression seal (M/B/P): 0..1 */
  lipPress: number;
  /** Labiodental lower-lip tuck under upper teeth (F/V): 0..1 */
  labiodental: number;
  /** Relative duration weight inside a syllable/word: 0.1..3.0 */
  weight: number;
  /** Optional explicit per-phoneme jaw sensitivity multiplier: 0.12..1.80 */
  soundSensitivity?: number;

  // --- Timing & Dynamics (Fine-grained Articulation Curves) ---
  /** Plateau hold ratio before departing to next phoneme: 0.0..0.85 (higher = clearer enunciation) */
  holdRatio?: number;
  /** Transition blend speed / attack into next sound: 0.1..0.9 (lower = sharper snap, higher = softer glide) */
  transitionRatio?: number;
  /** Minimum duration in milliseconds (0..300ms) to guarantee clarity during rapid speech */
  minDurationMs?: number;

  // --- Fine Morphological Offsets ---
  /** Commissure corner lift/smile offset: -0.5 (pout/down) .. +0.5 (smile/lift) */
  cornerLift?: number;
  /** Extra mandibular jaw opening headroom multiplier: 0.5 .. 1.5 */
  jawDrop?: number;

  // --- Parametric Tongue Parameters ---
  /** Alveolar tongue-tip lift toward upper teeth/ridge: 0..1 */
  tongueLift: number;
  /** Signed tongue curl: +1 retroflex upward curl (zh/ch/sh/r), -1 downward slope (aa/eh/th) */
  tongueCurl: number;
  /** Palatal dorsal/blade arch toward hard palate (i/j/q/x/y): 0..1 */
  tongueBlade: number;
  /** Interdental tip protrusion forward between teeth (th): 0..1 */
  tongueProtrusion: number;
  /** Pharyngeal root / tongue base retraction for gutturals and back vowels: 0..1 */
  tongueRetract?: number;
  /** Vertical upper/lower teeth separation 0..1 (default openness*0.8 when absent). */
  teethGap?: number;
  /** Tongue-root/dorsum raise 0..1 for g/k/h/-ng/u (default 0 when absent). */
  tongueBack?: number;
  /** Four-point tongue model; derived from legacy fields when absent. */
  tongue?: TongueArticulation;
  /** Key-contact phoneme (TH/DH/L/T/D/N/K/G/NG): contact must not be smoothed away. */
  tongueKey?: boolean;

  /** Optional per-phoneme sculpted lip-edge anchor offsets (in normalized mouth coords). */
  edgeAnchors?: VisemeEdgeAnchors;

  /** Tracks origin preset pack ID when imported, or 'custom' for user-created entries. */
  sourcePreset?: string;
}

export interface LanguagePhonemeLibrary {
  language: PhonemeLanguageCode;
  updatedAt: string;
  activePresetId?: string;
  /** Tracks built-in preset baseline revision so updated defaults migrate stale localStorage caches once. */
  presetRevision?: number;
  phonemes: PhonemeEntry[];
}

export interface PhonemeLibraryStore {
  version: 1;
  activeLanguage: PhonemeLanguageCode;
  languages: Partial<Record<PhonemeLanguageCode, LanguagePhonemeLibrary>>;
}

export type PhonemePresetId =
  | 'arpabet-en-us'
  | 'pinyin-zh-cn'
  | 'romaji-ja-jp'
  | 'preston-blair-9';

export interface PhonemePresetPack {
  id: PhonemePresetId;
  name: string;
  shortName: string;
  languageHint: PhonemeLanguageCode;
  description: string;
  phonemes: PhonemeEntry[];
}

export const PHONEME_LANGUAGE_META: ReadonlyArray<{
  code: PhonemeLanguageCode;
  label: string;
  shortLabel: string;
  sampleText: string;
}> = [
  {
    code: 'zh-CN',
    label: '中文 (普通话)',
    shortLabel: '中文',
    sampleText: '妈妈拍皮球，知道吃饭说话，去鱼塘看风景。',
  },
  {
    code: 'en-US',
    label: 'English (US)',
    shortLabel: 'EN',
    sampleText: 'Think about the smooth blue moon over the ship.',
  },
  {
    code: 'ja-JP',
    label: '日本語',
    shortLabel: '日本語',
    sampleText: 'あいうえお、かきくけこ、さしすせそ。',
  },
  {
    code: 'ko-KR',
    label: '한국어',
    shortLabel: '한국어',
    sampleText: '안녕하세요, 오늘 날씨가 정말 좋네요.',
  },
  {
    code: 'es-ES',
    label: 'Español',
    shortLabel: 'ES',
    sampleText: 'Hola amigos, hoy hablamos español con claridad.',
  },
  {
    code: 'fr-FR',
    label: 'Français',
    shortLabel: 'FR',
    sampleText: 'Bonjour à tous, la lumière est magnifique.',
  },
  {
    code: 'de-DE',
    label: 'Deutsch',
    shortLabel: 'DE',
    sampleText: 'Hallo zusammen, wie geht es euch heute?',
  },
];

export const PHONEME_CATEGORY_META: Record<
  PhonemeCategory,
  { label: string; colorClass: string }
> = {
  vowel: {
    label: '元音',
    colorClass: 'bg-sky-50 text-sky-700 border-sky-200',
  },
  diphthong: {
    label: '双元音',
    colorClass: 'bg-violet-50 text-violet-700 border-violet-200',
  },
  consonant: {
    label: '辅音',
    colorClass: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  },
  silence: {
    label: '静音/闭口',
    colorClass: 'bg-slate-100 text-slate-600 border-slate-200',
  },
};

export const PRESTON_BLAIR_META: Record<
  PrestonBlairShape,
  { code: PrestonBlairShape; name: string; desc: string; phones: string }
> = {
  A: {
    code: 'A',
    name: '闭唇',
    desc: '双唇紧闭压平',
    phones: 'M / B / P',
  },
  B: {
    code: 'B',
    name: '窄齿缝',
    desc: '牙齿轻合微展',
    phones: 'S / Z / K / T / D / N / IY',
  },
  C: {
    code: 'C',
    name: '半开元音',
    desc: '自然半张微展',
    phones: 'EH / AE / UH / Y',
  },
  D: {
    code: 'D',
    name: '大张口',
    desc: '下颌全开露舌',
    phones: 'AA / AH / AI / a',
  },
  E: {
    code: 'E',
    name: '圆口 O',
    desc: '竖椭圆前突',
    phones: 'AO / OW / OY / o',
  },
  F: {
    code: 'F',
    name: '嘟嘴 U',
    desc: '小圆撮唇前嘟',
    phones: 'UW / W / ü / u',
  },
  G: {
    code: 'G',
    name: '唇齿咬合',
    desc: '上齿轻触下唇',
    phones: 'F / V / PH',
  },
  H: {
    code: 'H',
    name: '翘舌/齿龈',
    desc: '舌尖明显抬升',
    phones: 'L / R / TH / zh',
  },
  X: {
    code: 'X',
    name: '静止',
    desc: '放松闭合状态',
    phones: 'SIL / Rest',
  },
};

export const PRESTON_BLAIR_ORDER: readonly PrestonBlairShape[] = [
  'A',
  'B',
  'C',
  'D',
  'E',
  'F',
  'G',
  'H',
  'X',
] as const;
