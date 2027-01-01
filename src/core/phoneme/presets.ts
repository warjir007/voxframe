/**
 * Built-in phoneme preset packs for one-click import:
 * - ARPAbet (English US, 40 canonical phonemes with IPA & Preston Blair)
 * - Mandarin Pinyin Initials & Finals (39 phonemes calibrated to mandarin.ts)
 * - Japanese Romaji Basics (20 core phonemes)
 * - Preston Blair Classic 9-Shape Universal Set (A-H + X)
 */
import type {
  PhonemeEntry,
  PhonemeLanguageCode,
  PhonemePresetId,
  PhonemePresetPack,
} from './types';
import type { VisemeEdgeAnchors } from '../types';

/** Deep-copy edge anchors so preset entries never share mutable offsets. */
function cloneEdgeAnchors(ea: VisemeEdgeAnchors | undefined): VisemeEdgeAnchors | undefined {
  if (!ea) return undefined;
  const out: VisemeEdgeAnchors = {};
  if (ea.ml) out.ml = { ...ea.ml };
  if (ea.ulL) out.ulL = { ...ea.ulL };
  if (ea.ul) out.ul = { ...ea.ul };
  if (ea.ulR) out.ulR = { ...ea.ulR };
  if (ea.mr) out.mr = { ...ea.mr };
  if (ea.llR) out.llR = { ...ea.llR };
  if (ea.ll) out.ll = { ...ea.ll };
  if (ea.llL) out.llL = { ...ea.llL };
  if (ea.extraPoints && ea.extraPoints.length > 0) {
    out.extraPoints = ea.extraPoints.map((pt) => ({ ...pt }));
  }
  return out;
}

/**
 * Small symmetric default lip-edge contours for the key phoneme groups, so
 * built-in presets articulate with a sculpted rim out of the box instead of
 * relying solely on openness/spread/roundness. du/dv are fractions of mouth
 * width (ml du>0 / mr du<0 = corners drawn in; dv<0 = up, dv>0 = down).
 * Keyed by phoneme id (zh + en + Preston Blair) so every pack gets them;
 * an explicitly authored edgeAnchors always wins.
 */
const DEFAULT_EDGE_ANCHORS: Record<string, VisemeEdgeAnchors> = (() => {
  // Bilabial seal m/b/p: firm horizontal parting seam, corners gently gathered.
  const bilabial: VisemeEdgeAnchors = {
    ml: { du: 0.014, dv: 0.003 }, mr: { du: -0.014, dv: 0.003 },
    ulL: { du: 0.004, dv: 0.007 }, ul: { du: 0, dv: 0.011 }, ulR: { du: -0.004, dv: 0.007 },
    llL: { du: 0.004, dv: -0.007 }, ll: { du: 0, dv: -0.011 }, llR: { du: -0.004, dv: -0.007 },
  };
  // Labiodental f/v: upper lip gently lifts to show upper incisors; lower lip tucks cleanly under center.
  const labiodental: VisemeEdgeAnchors = {
    ml: { du: -0.008, dv: 0.001 }, mr: { du: 0.008, dv: 0.001 },
    ulL: { du: -0.002, dv: -0.003 }, ul: { du: 0, dv: -0.005 }, ulR: { du: 0.002, dv: -0.003 },
    llL: { du: 0.008, dv: -0.012 }, ll: { du: 0, dv: -0.018 }, llR: { du: -0.008, dv: -0.012 },
  };
  // Open a/AA: broad upper incisor framing + smooth rounded U lower jaw drop (avoids triangular peaks).
  const openA: VisemeEdgeAnchors = {
    ml: { du: 0.007, dv: 0.007 }, mr: { du: -0.007, dv: 0.007 },
    ulL: { du: 0.002, dv: -0.007 }, ul: { du: 0, dv: -0.01 }, ulR: { du: -0.002, dv: -0.007 },
    llL: { du: 0.005, dv: 0.02 }, ll: { du: 0, dv: 0.028 }, llR: { du: -0.005, dv: 0.02 },
  };
  // Wide front-open AE/ai/AY: slightly brighter corners, broad upper rim, smooth open hammock below.
  const openFront: VisemeEdgeAnchors = {
    ml: { du: -0.014, dv: -0.003 }, mr: { du: 0.014, dv: -0.003 },
    ulL: { du: -0.004, dv: -0.006 }, ul: { du: 0, dv: -0.009 }, ulR: { du: 0.004, dv: -0.006 },
    llL: { du: -0.002, dv: 0.014 }, ll: { du: 0, dv: 0.02 }, llR: { du: 0.002, dv: 0.014 },
  };
  // Rounded o/OW/AO: gathered corners, smooth vertical oval.
  const roundO: VisemeEdgeAnchors = {
    ml: { du: 0.032, dv: 0.003 }, mr: { du: -0.032, dv: 0.003 },
    ulL: { du: 0.011, dv: -0.008 }, ul: { du: 0, dv: -0.014 }, ulR: { du: -0.011, dv: -0.008 },
    llL: { du: 0.011, dv: 0.011 }, ll: { du: 0, dv: 0.017 }, llR: { du: -0.011, dv: 0.011 },
  };
  // Tight pucker u/ü/UW/w/W: strong corner gather, compact rounded aperture.
  const puckerU: VisemeEdgeAnchors = {
    ml: { du: 0.044, dv: 0.002 }, mr: { du: -0.044, dv: 0.002 },
    ulL: { du: 0.015, dv: -0.006 }, ul: { du: 0, dv: -0.01 }, ulR: { du: -0.015, dv: -0.006 },
    llL: { du: 0.015, dv: 0.008 }, ll: { du: 0, dv: 0.012 }, llR: { du: -0.015, dv: 0.008 },
  };
  // Spread i/IY/IH: taut lateral corners, gentle cupid upper bow, flatter horizontal lower hammock.
  const spreadI: VisemeEdgeAnchors = {
    ml: { du: -0.03, dv: -0.011 }, mr: { du: 0.03, dv: -0.011 },
    ulL: { du: -0.009, dv: -0.006 }, ul: { du: 0, dv: -0.005 }, ulR: { du: 0.009, dv: -0.006 },
    llL: { du: -0.005, dv: 0.003 }, ll: { du: 0, dv: 0.004 }, llR: { du: 0.005, dv: 0.003 },
  };
  // Mid e/EH/ei/EY: moderate spread with crisp horizontal lower shoulder.
  const midE: VisemeEdgeAnchors = {
    ml: { du: -0.02, dv: -0.006 }, mr: { du: 0.02, dv: -0.006 },
    ulL: { du: -0.005, dv: -0.006 }, ul: { du: 0, dv: -0.008 }, ulR: { du: 0.005, dv: -0.006 },
    llL: { du: -0.005, dv: 0.007 }, ll: { du: 0, dv: 0.01 }, llR: { du: 0.005, dv: 0.007 },
  };
  // Retroflex/postalveolar zh/ch/sh/r/SH/CH/JH/R: flared square-oval trumpet lip rim.
  const retroflex: VisemeEdgeAnchors = {
    ml: { du: 0.016, dv: 0.002 }, mr: { du: -0.016, dv: 0.002 },
    ulL: { du: 0.006, dv: -0.006 }, ul: { du: 0, dv: -0.007 }, ulR: { du: -0.006, dv: -0.006 },
    llL: { du: 0.005, dv: 0.007 }, ll: { du: 0, dv: 0.009 }, llR: { du: -0.005, dv: 0.007 },
  };
  // Palatal j/q/x/y/Y: wide flat smile-slit framing the raised blade.
  const palatal: VisemeEdgeAnchors = {
    ml: { du: -0.022, dv: -0.008 }, mr: { du: 0.022, dv: -0.008 },
    ulL: { du: -0.006, dv: -0.003 }, ul: { du: 0, dv: -0.003 }, ulR: { du: 0.006, dv: -0.003 },
    llL: { du: -0.004, dv: 0.002 }, ll: { du: 0, dv: 0.003 }, llR: { du: 0.004, dv: 0.002 },
  };
  // Sibilant s/z/c/S/Z: compact tight horizontal slit near teeth.
  const sibilant: VisemeEdgeAnchors = {
    ml: { du: -0.016, dv: -0.004 }, mr: { du: 0.016, dv: -0.004 },
    ulL: { du: -0.004, dv: 0.001 }, ul: { du: 0, dv: 0.002 }, ulR: { du: 0.004, dv: 0.001 },
    llL: { du: -0.003, dv: -0.001 }, ll: { du: 0, dv: -0.002 }, llR: { du: 0.003, dv: -0.001 },
  };
  // Alveolar stops/nasals/laterals d/t/n/l: clean relaxed rim showing tongue tip clearance.
  const alveolar: VisemeEdgeAnchors = {
    ml: { du: -0.008, dv: -0.002 }, mr: { du: 0.008, dv: -0.002 },
    ulL: { du: -0.002, dv: -0.002 }, ul: { du: 0, dv: -0.003 }, ulR: { du: 0.002, dv: -0.002 },
    llL: { du: -0.001, dv: 0.003 }, ll: { du: 0, dv: 0.005 }, llR: { du: 0.001, dv: 0.003 },
  };
  // Interdental TH/DH: gentle parted rim giving clear space for the tongue tip between incisors.
  const interdental: VisemeEdgeAnchors = {
    ml: { du: -0.008, dv: 0 }, mr: { du: 0.008, dv: 0 },
    ulL: { du: 0, dv: -0.004 }, ul: { du: 0, dv: -0.006 }, ulR: { du: 0, dv: -0.004 },
    llL: { du: 0, dv: 0.005 }, ll: { du: 0, dv: 0.007 }, llR: { du: 0, dv: 0.005 },
  };
  // Velar g/k/h/NG: relaxed neutral small oval without forced smile.
  const velar: VisemeEdgeAnchors = {
    ml: { du: 0.004, dv: 0.001 }, mr: { du: -0.004, dv: 0.001 },
    ul: { du: 0, dv: -0.002 },
    llL: { du: 0.002, dv: 0.003 }, ll: { du: 0, dv: 0.005 }, llR: { du: -0.002, dv: 0.003 },
  };
  const map: Record<string, VisemeEdgeAnchors> = {};
  const assign = (ids: string[], ea: VisemeEdgeAnchors) => {
    for (const id of ids) map[id] = ea;
  };
  assign(['m', 'b', 'p', 'M', 'B', 'P', 'PB_A'], bilabial);
  assign(['f', 'v', 'F', 'V', 'PB_G'], labiodental);
  assign(['a', 'AA', 'PB_D'], openA);
  assign(['AE', 'ai', 'AY'], openFront);
  assign(['o', 'OW', 'AO', 'ou', 'ao', 'PB_E'], roundO);
  assign(['u', 'ü', 'UW', 'UH', 'w', 'W', 'PB_F'], puckerU);
  assign(['i', 'IY', 'IH'], spreadI);
  assign(['e', 'EH', 'ei', 'EY', 'PB_C'], midE);
  assign(['zh', 'ch', 'sh', 'r', 'ZH', 'CH', 'SH', 'R', 'JH', 'zhi_i'], retroflex);
  assign(['j', 'q', 'x', 'y', 'Y'], palatal);
  assign(['s', 'z', 'c', 'S', 'Z', 'zi_i'], sibilant);
  assign(['d', 't', 'n', 'l', 'D', 'T', 'N', 'L', 'coda_n'], alveolar);
  assign(['TH', 'DH'], interdental);
  assign(['g', 'k', 'h', 'G', 'K', 'HH', 'NG', 'coda_ng'], velar);
  return map;
})();

function defaultEdgeAnchorsFor(id: string, symbol: string): VisemeEdgeAnchors | undefined {
  return cloneEdgeAnchors(DEFAULT_EDGE_ANCHORS[id] ?? DEFAULT_EDGE_ANCHORS[symbol]);
}

function entry(
  def: Omit<PhonemeEntry, 'lipPress' | 'labiodental' | 'tongueCurl' | 'tongueBlade' | 'tongueProtrusion' | 'weight' | 'aliases' | 'examples'> & {
    lipPress?: number;
    labiodental?: number;
    tongueCurl?: number;
    tongueBlade?: number;
    tongueProtrusion?: number;
    weight?: number;
    aliases?: string[];
    examples?: string[];
  }
): PhonemeEntry {
  const edgeAnchors =
    cloneEdgeAnchors(def.edgeAnchors) ?? defaultEdgeAnchorsFor(def.id, def.symbol);
  return {
    id: def.id,
    symbol: def.symbol,
    ipa: def.ipa,
    label: def.label,
    category: def.category,
    prestonBlair: def.prestonBlair,
    examples: def.examples ?? [],
    aliases: def.aliases ?? [],
    openness: def.openness,
    spread: def.spread,
    roundness: def.roundness,
    lipPress: def.lipPress ?? 0,
    labiodental: def.labiodental ?? 0,
    weight: def.weight ?? 1.0,
    ...(def.soundSensitivity !== undefined ? { soundSensitivity: def.soundSensitivity } : {}),
    // Timing / morphology / sculpted-contour fields must pass through, not be
    // dropped by this whitelist (authored values were silently lost before).
    ...(def.holdRatio !== undefined ? { holdRatio: def.holdRatio } : {}),
    ...(def.transitionRatio !== undefined ? { transitionRatio: def.transitionRatio } : {}),
    ...(def.minDurationMs !== undefined ? { minDurationMs: def.minDurationMs } : {}),
    ...(def.cornerLift !== undefined ? { cornerLift: def.cornerLift } : {}),
    ...(def.jawDrop !== undefined ? { jawDrop: def.jawDrop } : {}),
    ...(def.tongueRetract !== undefined ? { tongueRetract: def.tongueRetract } : {}),
    ...(def.teethGap !== undefined ? { teethGap: def.teethGap } : {}),
    ...(def.tongueBack !== undefined ? { tongueBack: def.tongueBack } : {}),
    ...(def.tongue ? { tongue: { ...def.tongue } } : {}),
    ...(def.tongueKey ? { tongueKey: true } : {}),
    tongueLift: def.tongueLift,
    tongueCurl: def.tongueCurl ?? 0,
    tongueBlade: def.tongueBlade ?? 0,
    tongueProtrusion: def.tongueProtrusion ?? 0,
    ...(edgeAnchors ? { edgeAnchors } : {}),
    sourcePreset: def.sourcePreset,
  };
}

// ============================================================================
// 1. ARPAbet (English US) — Full 39 phonemes + SIL
// ============================================================================
export const PRESET_ARPABET_EN_US: PhonemePresetPack = {
  id: 'arpabet-en-us',
  name: 'ARPAbet 标准英语音素表 (40)',
  shortName: 'ARPAbet (EN)',
  languageHint: 'en-US',
  description: '标准 CMUdict 英语 39 个音素 + 静音（含 IPA 音标、Preston Blair 分类与舌位参数）。',
  phonemes: [
    // Vowels
    entry({
      id: 'AA', symbol: 'AA', ipa: '/ɑː/', label: '大开口 ah', category: 'vowel', prestonBlair: 'D',
      examples: ['odd', 'father'], aliases: ['a', 'ar'],
      openness: 0.96, spread: 0.0, roundness: 0.0, tongueLift: 0.02, tongueCurl: -0.26, tongueBlade: 0.04, weight: 1.38, sourcePreset: 'arpabet-en-us',
    }),
    entry({
      id: 'AE', symbol: 'AE', ipa: '/æ/', label: '扁大口 cat', category: 'vowel', prestonBlair: 'D',
      examples: ['at', 'fast'], aliases: ['ae'],
      openness: 0.80, spread: 0.44, roundness: 0.0, tongueLift: 0.06, tongueCurl: -0.14, tongueBlade: 0.20, weight: 1.28, sourcePreset: 'arpabet-en-us',
    }),
    entry({
      id: 'AH', symbol: 'AH', ipa: '/ʌ, ə/', label: '中央元音 hut', category: 'vowel', prestonBlair: 'C',
      examples: ['hut', 'about'], aliases: ['ah'],
      openness: 0.50, spread: 0.08, roundness: 0.04, tongueLift: 0.06, tongueCurl: -0.06, tongueBlade: 0.14, weight: 1.0, sourcePreset: 'arpabet-en-us',
    }),
    entry({
      id: 'AO', symbol: 'AO', ipa: '/ɔː/', label: '圆开口 awe', category: 'vowel', prestonBlair: 'E',
      examples: ['ought', 'all'], aliases: ['au', 'aw', 'o'],
      openness: 0.68, spread: -0.44, roundness: 0.86, tongueLift: 0.02, tongueCurl: 0.18, tongueBlade: 0.06, weight: 1.34, sourcePreset: 'arpabet-en-us',
    }),
    entry({
      id: 'EH', symbol: 'EH', ipa: '/ɛ/', label: '前中元音 bed', category: 'vowel', prestonBlair: 'C',
      examples: ['ed', 'bed'], aliases: ['e'],
      openness: 0.52, spread: 0.50, roundness: 0.0, tongueLift: 0.08, tongueCurl: -0.10, tongueBlade: 0.38, weight: 1.24, sourcePreset: 'arpabet-en-us',
    }),
    entry({
      id: 'ER', symbol: 'ER', ipa: '/ɝ, ɚ/', label: '卷舌元音 her', category: 'vowel', prestonBlair: 'H',
      examples: ['hurt', 'bird'], aliases: ['er', 'ir', 'ur'],
      openness: 0.42, spread: -0.06, roundness: 0.30, tongueLift: 0.78, tongueCurl: 0.90, tongueBlade: 0.18, weight: 1.08, sourcePreset: 'arpabet-en-us',
    }),
    entry({
      id: 'IH', symbol: 'IH', ipa: '/ɪ/', label: '松前高 it', category: 'vowel', prestonBlair: 'B',
      examples: ['it', 'big'], aliases: ['ih'],
      openness: 0.32, spread: 0.66, roundness: 0.0, tongueLift: 0.12, tongueCurl: 0.0, tongueBlade: 0.58, weight: 1.0, sourcePreset: 'arpabet-en-us',
    }),
    entry({
      id: 'IY', symbol: 'IY', ipa: '/iː/', label: '紧展唇 ee', category: 'vowel', prestonBlair: 'B',
      examples: ['eat', 'see'], aliases: ['i', 'ee', 'ea'],
      openness: 0.20, spread: 1.0, roundness: 0.0, tongueLift: 0.12, tongueCurl: 0.02, tongueBlade: 0.80, weight: 1.32, sourcePreset: 'arpabet-en-us',
    }),
    entry({
      id: 'UH', symbol: 'UH', ipa: '/ʊ/', label: '松圆高 book', category: 'vowel', prestonBlair: 'F',
      examples: ['hood', 'put'], aliases: ['uh'],
      openness: 0.34, spread: -0.58, roundness: 0.78, tongueLift: 0.04, tongueCurl: 0.16, tongueBlade: 0.10, weight: 1.06, sourcePreset: 'arpabet-en-us',
    }),
    entry({
      id: 'UW', symbol: 'UW', ipa: '/uː/', label: '紧圆嘟 oo', category: 'vowel', prestonBlair: 'F',
      examples: ['two', 'moon'], aliases: ['u', 'oo', 'ue', 'ew'],
      openness: 0.25, spread: -1.0, roundness: 0.98, tongueLift: 0.04, tongueCurl: 0.26, tongueBlade: 0.08, weight: 1.36, sourcePreset: 'arpabet-en-us',
    }),

    // Diphthongs
    entry({
      id: 'AW', symbol: 'AW', ipa: '/aʊ/', label: '双元音 ow', category: 'diphthong', prestonBlair: 'E',
      examples: ['cow', 'out'], aliases: ['ou', 'ow'],
      openness: 0.66, spread: -0.34, roundness: 0.64, tongueLift: 0.02, tongueCurl: 0.0, tongueBlade: 0.06, weight: 1.34, sourcePreset: 'arpabet-en-us',
    }),
    entry({
      id: 'AY', symbol: 'AY', ipa: '/aɪ/', label: '双元音 eye', category: 'diphthong', prestonBlair: 'D',
      examples: ['hide', 'time'], aliases: ['ai', 'ay'],
      openness: 0.68, spread: 0.38, roundness: 0.0, tongueLift: 0.08, tongueCurl: -0.06, tongueBlade: 0.42, weight: 1.32, sourcePreset: 'arpabet-en-us',
    }),
    entry({
      id: 'EY', symbol: 'EY', ipa: '/eɪ/', label: '双元音 day', category: 'diphthong', prestonBlair: 'C',
      examples: ['ate', 'play'], aliases: ['ey'],
      openness: 0.44, spread: 0.68, roundness: 0.0, tongueLift: 0.10, tongueCurl: 0.0, tongueBlade: 0.52, weight: 1.28, sourcePreset: 'arpabet-en-us',
    }),
    entry({
      id: 'OW', symbol: 'OW', ipa: '/oʊ/', label: '双元音 go', category: 'diphthong', prestonBlair: 'E',
      examples: ['oat', 'show'], aliases: ['oa', 'oe'],
      openness: 0.58, spread: -0.60, roundness: 0.92, tongueLift: 0.02, tongueCurl: 0.20, tongueBlade: 0.06, weight: 1.36, sourcePreset: 'arpabet-en-us',
    }),
    entry({
      id: 'OY', symbol: 'OY', ipa: '/ɔɪ/', label: '双元音 boy', category: 'diphthong', prestonBlair: 'E',
      examples: ['toy', 'voice'], aliases: ['oi', 'oy'],
      openness: 0.54, spread: -0.36, roundness: 0.80, tongueLift: 0.06, tongueCurl: 0.0, tongueBlade: 0.26, weight: 1.32, sourcePreset: 'arpabet-en-us',
    }),

    // Bilabials (A)
    entry({
      id: 'B', symbol: 'B', ipa: '/b/', label: '浊双唇爆破', category: 'consonant', prestonBlair: 'A',
      examples: ['be', 'cab'], aliases: ['b'],
      openness: 0.0, spread: 0.0, roundness: 0.0, lipPress: 0.96, tongueLift: 0.03, weight: 0.44, sourcePreset: 'arpabet-en-us',
    }),
    entry({
      id: 'P', symbol: 'P', ipa: '/p/', label: '清双唇爆破', category: 'consonant', prestonBlair: 'A',
      examples: ['pee', 'cap'], aliases: ['p'],
      openness: 0.0, spread: 0.0, roundness: 0.0, lipPress: 0.98, tongueLift: 0.03, weight: 0.44, sourcePreset: 'arpabet-en-us',
    }),
    entry({
      id: 'M', symbol: 'M', ipa: '/m/', label: '双唇鼻音', category: 'consonant', prestonBlair: 'A',
      examples: ['me', 'sum'], aliases: ['m'],
      openness: 0.0, spread: 0.0, roundness: 0.0, lipPress: 0.98, tongueLift: 0.03, weight: 0.48, sourcePreset: 'arpabet-en-us',
    }),

    // Labiodentals (G)
    entry({
      id: 'F', symbol: 'F', ipa: '/f/', label: '清唇齿擦音', category: 'consonant', prestonBlair: 'G',
      examples: ['fee', 'fine'], aliases: ['f', 'ph'],
      openness: 0.15, spread: 0.20, roundness: 0.0, labiodental: 0.96, lipPress: 0.05, tongueLift: 0.04, tongueBlade: 0.05, weight: 0.50, sourcePreset: 'arpabet-en-us',
    }),
    entry({
      id: 'V', symbol: 'V', ipa: '/v/', label: '浊唇齿擦音', category: 'consonant', prestonBlair: 'G',
      examples: ['vee', 'voice'], aliases: ['v'],
      openness: 0.15, spread: 0.20, roundness: 0.0, labiodental: 0.95, lipPress: 0.05, tongueLift: 0.04, tongueBlade: 0.05, weight: 0.50, sourcePreset: 'arpabet-en-us',
    }),

    // Interdentals (H)
    entry({
      id: 'TH', symbol: 'TH', ipa: '/θ/', label: '清齿间擦音', category: 'consonant', prestonBlair: 'H',
      examples: ['think', 'teeth'], aliases: ['th'],
      openness: 0.30, spread: 0.20, roundness: 0.0, tongueLift: 0.62, tongueCurl: -0.32, tongueBlade: 0.42, tongueProtrusion: 0.88, weight: 0.46, sourcePreset: 'arpabet-en-us',
    }),
    entry({
      id: 'DH', symbol: 'DH', ipa: '/ð/', label: '浊齿间擦音', category: 'consonant', prestonBlair: 'H',
      examples: ['this', 'the'], aliases: [],
      openness: 0.28, spread: 0.20, roundness: 0.0, tongueLift: 0.58, tongueCurl: -0.28, tongueBlade: 0.38, tongueProtrusion: 0.78, weight: 0.42, sourcePreset: 'arpabet-en-us',
    }),

    // Alveolar Stops / Nasals / Laterals (H / B)
    entry({
      id: 'D', symbol: 'D', ipa: '/d/', label: '浊齿龈爆破', category: 'consonant', prestonBlair: 'B',
      examples: ['dee', 'day'], aliases: ['d'],
      openness: 0.28, spread: 0.20, roundness: 0.0, tongueLift: 0.96, tongueCurl: 0.04, tongueBlade: 0.14, weight: 0.28, sourcePreset: 'arpabet-en-us',
    }),
    entry({
      id: 'T', symbol: 'T', ipa: '/t/', label: '清齿龈爆破', category: 'consonant', prestonBlair: 'B',
      examples: ['tea', 'cat'], aliases: ['t'],
      openness: 0.28, spread: 0.20, roundness: 0.0, tongueLift: 0.98, tongueCurl: 0.04, tongueBlade: 0.14, weight: 0.28, sourcePreset: 'arpabet-en-us',
    }),
    entry({
      id: 'N', symbol: 'N', ipa: '/n/', label: '齿龈鼻音', category: 'consonant', prestonBlair: 'H',
      examples: ['no', 'sun'], aliases: ['n'],
      openness: 0.30, spread: 0.20, roundness: 0.0, tongueLift: 0.95, tongueCurl: 0.04, tongueBlade: 0.18, weight: 0.32, sourcePreset: 'arpabet-en-us',
    }),
    entry({
      id: 'L', symbol: 'L', ipa: '/l/', label: '齿龈边音', category: 'consonant', prestonBlair: 'H',
      examples: ['lee', 'love'], aliases: ['l'],
      openness: 0.32, spread: 0.20, roundness: 0.0, tongueLift: 1.0, tongueCurl: 0.05, tongueBlade: 0.14, weight: 0.36, sourcePreset: 'arpabet-en-us',
    }),
    entry({
      id: 'R', symbol: 'R', ipa: '/ɹ/', label: '齿龈近音 r', category: 'consonant', prestonBlair: 'H',
      examples: ['read', 'red'], aliases: ['r'],
      openness: 0.30, spread: -0.26, roundness: 0.52, tongueLift: 0.88, tongueCurl: 0.96, tongueBlade: 0.18, weight: 0.40, sourcePreset: 'arpabet-en-us',
    }),

    // Sibilants & Postalveolars
    entry({
      id: 'S', symbol: 'S', ipa: '/s/', label: '清齿龈擦音', category: 'consonant', prestonBlair: 'B',
      examples: ['sea', 'sun'], aliases: ['s'],
      openness: 0.18, spread: 0.48, roundness: 0.0, tongueLift: 0.48, tongueBlade: 0.30, tongueProtrusion: 0.06, weight: 0.34, sourcePreset: 'arpabet-en-us',
    }),
    entry({
      id: 'Z', symbol: 'Z', ipa: '/z/', label: '浊齿龈擦音', category: 'consonant', prestonBlair: 'B',
      examples: ['zee', 'buzz'], aliases: ['z'],
      openness: 0.18, spread: 0.48, roundness: 0.0, tongueLift: 0.50, tongueBlade: 0.30, tongueProtrusion: 0.06, weight: 0.34, sourcePreset: 'arpabet-en-us',
    }),
    entry({
      id: 'SH', symbol: 'SH', ipa: '/ʃ/', label: '清龈后擦音', category: 'consonant', prestonBlair: 'H',
      examples: ['she', 'ship'], aliases: ['sh'],
      openness: 0.24, spread: -0.28, roundness: 0.64, tongueLift: 0.58, tongueCurl: 0.42, tongueBlade: 0.74, weight: 0.46, sourcePreset: 'arpabet-en-us',
    }),
    entry({
      id: 'ZH', symbol: 'ZH', ipa: '/ʒ/', label: '浊龈后擦音', category: 'consonant', prestonBlair: 'H',
      examples: ['seizure', 'vision'], aliases: ['zh'],
      openness: 0.24, spread: -0.26, roundness: 0.60, tongueLift: 0.60, tongueCurl: 0.42, tongueBlade: 0.72, weight: 0.44, sourcePreset: 'arpabet-en-us',
    }),
    entry({
      id: 'CH', symbol: 'CH', ipa: '/tʃ/', label: '清破擦音', category: 'consonant', prestonBlair: 'H',
      examples: ['cheese', 'chat'], aliases: ['ch'],
      openness: 0.23, spread: -0.24, roundness: 0.58, tongueLift: 0.66, tongueCurl: 0.38, tongueBlade: 0.72, weight: 0.42, sourcePreset: 'arpabet-en-us',
    }),
    entry({
      id: 'JH', symbol: 'JH', ipa: '/dʒ/', label: '浊破擦音', category: 'consonant', prestonBlair: 'H',
      examples: ['gee', 'joy'], aliases: ['j'],
      openness: 0.24, spread: -0.24, roundness: 0.54, tongueLift: 0.54, tongueCurl: 0.28, tongueBlade: 0.74, weight: 0.38, sourcePreset: 'arpabet-en-us',
    }),

    // Velars & Glottal
    entry({
      id: 'K', symbol: 'K', ipa: '/k/', label: '清软腭爆破', category: 'consonant', prestonBlair: 'B',
      examples: ['key', 'cat'], aliases: ['k', 'c'],
      openness: 0.30, spread: 0.06, roundness: 0.0, tongueLift: 0.0, tongueBlade: 0.32, weight: 0.26, sourcePreset: 'arpabet-en-us',
    }),
    entry({
      id: 'G', symbol: 'G', ipa: '/ɡ/', label: '浊软腭爆破', category: 'consonant', prestonBlair: 'B',
      examples: ['go', 'bag'], aliases: ['g'],
      openness: 0.30, spread: 0.06, roundness: 0.0, tongueLift: 0.0, tongueBlade: 0.32, weight: 0.26, sourcePreset: 'arpabet-en-us',
    }),
    entry({
      id: 'NG', symbol: 'NG', ipa: '/ŋ/', label: '软腭鼻音', category: 'consonant', prestonBlair: 'B',
      examples: ['ping', 'song'], aliases: ['ng'],
      openness: 0.26, spread: 0.06, roundness: 0.0, tongueLift: 0.08, tongueBlade: 0.42, weight: 0.38, sourcePreset: 'arpabet-en-us',
    }),
    entry({
      id: 'HH', symbol: 'HH', ipa: '/h/', label: '声门擦音', category: 'consonant', prestonBlair: 'C',
      examples: ['he', 'hello'], aliases: ['h'],
      openness: 0.35, spread: 0.06, roundness: 0.0, tongueLift: 0.0, tongueBlade: 0.16, weight: 0.22, sourcePreset: 'arpabet-en-us',
    }),

    // Glides
    entry({
      id: 'W', symbol: 'W', ipa: '/w/', label: '圆唇半元音', category: 'consonant', prestonBlair: 'F',
      examples: ['we', 'water'], aliases: ['w', 'wh', 'qu'],
      openness: 0.25, spread: -0.96, roundness: 0.96, tongueLift: 0.0, tongueBlade: 0.08, weight: 0.56, sourcePreset: 'arpabet-en-us',
    }),
    entry({
      id: 'Y', symbol: 'Y', ipa: '/j/', label: '硬腭半元音', category: 'consonant', prestonBlair: 'B',
      examples: ['yes', 'you'], aliases: ['y'],
      openness: 0.22, spread: 0.80, roundness: 0.06, tongueLift: 0.10, tongueBlade: 0.80, weight: 0.46, sourcePreset: 'arpabet-en-us',
    }),

    // Silence
    entry({
      id: 'SIL', symbol: 'SIL', ipa: '/∅/', label: '静音 / 闭口', category: 'silence', prestonBlair: 'X',
      examples: ['pause', 'rest'], aliases: [],
      openness: 0.0, spread: 0.0, roundness: 0.0, lipPress: 0.12, tongueLift: 0.06, weight: 0.4, sourcePreset: 'arpabet-en-us',
    }),
  ],
};


// Four-point tongue values for ARPAbet entries (plan §3/§4), kept in sync
// with player/lib/phoneme/english.ts ARPABET_VISEMES.
// Tuple: [tipUp, tipFront, bladeUp, bodyUp, bodyFront, curl, groove, lateral]
const ARPABET_TONGUE: Record<string, [number, number, number, number, number, number, number, number]> = {
  IY: [0.12, 0.62, 0.80, 0.90, 0.90, 0, 0, 0], IH: [0.12, 0.58, 0.58, 0.75, 0.75, 0, 0, 0],
  EH: [0.08, 0.55, 0.38, 0.50, 0.75, 0, 0, 0], AE: [0.06, 0.55, 0.20, 0.20, 0.80, 0, 0, 0],
  AA: [0.02, 0.45, 0.04, 0.10, 0.25, 0, 0, 0], AO: [0.02, 0.40, 0.06, 0.30, 0.20, 0.10, 0, 0],
  UH: [0.04, 0.38, 0.10, 0.70, 0.25, 0.10, 0, 0], UW: [0.04, 0.35, 0.08, 0.90, 0.15, 0.15, 0, 0],
  AH: [0.06, 0.48, 0.14, 0.45, 0.50, 0, 0, 0], ER: [0.50, 0.42, 0.18, 0.55, 0.45, 0.60, 0, 0],
  T: [1.0, 0.70, 0.14, 0.35, 0.55, 0, 0, 0], D: [1.0, 0.70, 0.14, 0.35, 0.55, 0, 0, 0],
  N: [1.0, 0.70, 0.18, 0.35, 0.55, 0, 0, 0], S: [0.70, 0.68, 0.30, 0.45, 0.60, 0, 0.90, 0],
  Z: [0.70, 0.68, 0.30, 0.45, 0.60, 0, 0.90, 0], SH: [0.55, 0.40, 0.80, 0.60, 0.45, 0.35, 0.30, 0],
  ZH: [0.55, 0.40, 0.80, 0.60, 0.45, 0.35, 0.30, 0], CH: [0.65, 0.40, 0.80, 0.60, 0.45, 0.35, 0.20, 0],
  JH: [0.60, 0.40, 0.80, 0.60, 0.45, 0.30, 0.20, 0], TH: [0.55, 1.0, 0.20, 0.35, 0.55, 0, 0, 0],
  DH: [0.55, 1.0, 0.20, 0.35, 0.55, 0, 0, 0], L: [1.0, 0.70, 0.14, 0.35, 0.55, 0, 0, 0.90],
  R: [0.45, 0.42, 0.25, 0.55, 0.35, 0.60, 0, 0], K: [0.0, 0.35, 0.25, 1.0, 0.20, 0, 0, 0],
  G: [0.0, 0.35, 0.25, 1.0, 0.20, 0, 0, 0], NG: [0.0, 0.35, 0.30, 1.0, 0.20, 0, 0, 0],
  Y: [0.10, 0.60, 0.85, 0.85, 0.85, 0, 0, 0], W: [0.0, 0.35, 0.08, 0.70, 0.15, 0, 0, 0],
};
const ARPABET_TONGUE_KEY = new Set(['T', 'D', 'N', 'TH', 'DH', 'L', 'K', 'G', 'NG']);
for (const ph of PRESET_ARPABET_EN_US.phonemes) {
  const t = ARPABET_TONGUE[ph.id];
  if (t) {
    ph.tongue = { tipUp: t[0], tipFront: t[1], bladeUp: t[2], bodyUp: t[3], bodyFront: t[4], curl: t[5], groove: t[6], lateral: t[7] };
    if (ARPABET_TONGUE_KEY.has(ph.id)) ph.tongueKey = true;
  }
}

// ============================================================================
// 2. Mandarin Pinyin Initials & Finals (39 phonemes calibrated to mandarin.ts)
// ============================================================================
export const PRESET_PINYIN_ZH_CN: PhonemePresetPack = {
  id: 'pinyin-zh-cn',
  name: '汉语拼音声韵母 (39)',
  shortName: '拼音声韵母',
  languageHint: 'zh-CN',
  description: '完整 23 个声母 + 核心单/复韵母与鼻韵尾（含 IPA 音标、Preston Blair 分类与舌尖/卷舌/舌面参数）。',
  phonemes: [
    // Initials — Bilabial & Labiodental
    entry({
      id: 'b', symbol: 'b', ipa: '/p/', label: '声母 b · 双唇', category: 'consonant', prestonBlair: 'A',
      examples: ['爸', '波'], aliases: ['b'],
      openness: 0.0, teethGap: 0.12, spread: 0.0, roundness: 0.0, lipPress: 0.97, tongueLift: 0.03, tongueBack: 0, weight: 0.36, sourcePreset: 'pinyin-zh-cn',
    }),
    entry({
      id: 'p', symbol: 'p', ipa: '/pʰ/', label: '声母 p · 送气', category: 'consonant', prestonBlair: 'A',
      examples: ['拍', '跑'], aliases: ['p'],
      openness: 0.0, teethGap: 0.12, spread: 0.0, roundness: 0.0, lipPress: 0.97, tongueLift: 0.03, tongueBack: 0, weight: 0.38, sourcePreset: 'pinyin-zh-cn',
    }),
    entry({
      id: 'm', symbol: 'm', ipa: '/m/', label: '声母 m · 鼻音', category: 'consonant', prestonBlair: 'A',
      examples: ['妈', '门'], aliases: ['m'],
      openness: 0.0, teethGap: 0.12, spread: 0.0, roundness: 0.0, lipPress: 0.97, tongueLift: 0.03, tongueBack: 0, weight: 0.38, sourcePreset: 'pinyin-zh-cn',
    }),
    entry({
      id: 'f', symbol: 'f', ipa: '/f/', label: '声母 f · 唇齿', category: 'consonant', prestonBlair: 'G',
      examples: ['风', '发'], aliases: ['f'],
      openness: 0.12, teethGap: 0.10, spread: 0.15, roundness: 0.0, lipPress: 0.04, labiodental: 0.96, tongueLift: 0.04, tongueBlade: 0.05, tongueBack: 0, weight: 0.38, sourcePreset: 'pinyin-zh-cn',
    }),

    // Alveolar initials
    entry({
      id: 'd', symbol: 'd', ipa: '/t/', label: '声母 d · 舌尖', category: 'consonant', prestonBlair: 'H',
      examples: ['大', '的'], aliases: ['d'],
      openness: 0.28, teethGap: 0.25, spread: 0.15, roundness: 0.0, tongueLift: 0.95, tongueCurl: 0.03, tongueBlade: 0.14, tongueBack: 0, minDurationMs: 40, weight: 0.32, sourcePreset: 'pinyin-zh-cn',
    }),
    entry({
      id: 't', symbol: 't', ipa: '/tʰ/', label: '声母 t · 送气', category: 'consonant', prestonBlair: 'H',
      examples: ['他', '天'], aliases: ['t'],
      openness: 0.28, teethGap: 0.25, spread: 0.15, roundness: 0.0, tongueLift: 0.95, tongueCurl: 0.03, tongueBlade: 0.14, tongueBack: 0, minDurationMs: 40, weight: 0.34, sourcePreset: 'pinyin-zh-cn',
    }),
    entry({
      id: 'n', symbol: 'n', ipa: '/n/', label: '声母 n · 鼻音', category: 'consonant', prestonBlair: 'H',
      examples: ['你', '那'], aliases: ['n'],
      openness: 0.28, teethGap: 0.25, spread: 0.15, roundness: 0.0, tongueLift: 0.95, tongueCurl: 0.03, tongueBlade: 0.18, tongueBack: 0, minDurationMs: 40, weight: 0.36, sourcePreset: 'pinyin-zh-cn',
    }),
    entry({
      id: 'l', symbol: 'l', ipa: '/l/', label: '声母 l · 边音', category: 'consonant', prestonBlair: 'H',
      examples: ['来', '路'], aliases: ['l'],
      openness: 0.28, teethGap: 0.25, spread: 0.15, roundness: 0.0, tongueLift: 0.95, tongueCurl: 0.04, tongueBlade: 0.10, tongueBack: 0, minDurationMs: 40, weight: 0.38, sourcePreset: 'pinyin-zh-cn',
    }),

    // Velar initials
    entry({
      id: 'g', symbol: 'g', ipa: '/k/', label: '声母 g · 舌根', category: 'consonant', prestonBlair: 'B',
      examples: ['高', '个'], aliases: ['g'],
      openness: 0.32, teethGap: 0.30, spread: 0.05, roundness: 0.0, tongueLift: 0.0, tongueBlade: 0.20, tongueBack: 0.9, weight: 0.32, sourcePreset: 'pinyin-zh-cn',
    }),
    entry({
      id: 'k', symbol: 'k', ipa: '/kʰ/', label: '声母 k · 送气', category: 'consonant', prestonBlair: 'B',
      examples: ['开', '看'], aliases: ['k'],
      openness: 0.32, teethGap: 0.30, spread: 0.05, roundness: 0.0, tongueLift: 0.0, tongueBlade: 0.20, tongueBack: 0.9, weight: 0.34, sourcePreset: 'pinyin-zh-cn',
    }),
    entry({
      id: 'h', symbol: 'h', ipa: '/x/', label: '声母 h · 擦音', category: 'consonant', prestonBlair: 'C',
      examples: ['好', '和'], aliases: ['h'],
      openness: 0.32, teethGap: 0.30, spread: 0.05, roundness: 0.0, tongueLift: 0.0, tongueBlade: 0.12, tongueBack: 0.6, weight: 0.30, sourcePreset: 'pinyin-zh-cn',
    }),

    // Palatal initials
    entry({
      id: 'j', symbol: 'j', ipa: '/tɕ/', label: '声母 j · 舌面', category: 'consonant', prestonBlair: 'B',
      examples: ['家', '几'], aliases: ['j'],
      openness: 0.20, teethGap: 0.10, spread: 0.34, roundness: 0.14, tongueLift: 0.08, tongueBlade: 0.9, tongueBack: 0, weight: 0.32, sourcePreset: 'pinyin-zh-cn',
    }),
    entry({
      id: 'q', symbol: 'q', ipa: '/tɕʰ/', label: '声母 q · 舌面', category: 'consonant', prestonBlair: 'B',
      examples: ['去', '前'], aliases: ['q'],
      openness: 0.20, teethGap: 0.10, spread: 0.32, roundness: 0.16, tongueLift: 0.08, tongueBlade: 0.9, tongueBack: 0, weight: 0.32, sourcePreset: 'pinyin-zh-cn',
    }),
    entry({
      id: 'x', symbol: 'x', ipa: '/ɕ/', label: '声母 x · 舌面', category: 'consonant', prestonBlair: 'B',
      examples: ['小', '西'], aliases: ['x'],
      openness: 0.20, teethGap: 0.10, spread: 0.30, roundness: 0.18, tongueLift: 0.08, tongueBlade: 0.9, tongueBack: 0, weight: 0.34, sourcePreset: 'pinyin-zh-cn',
    }),

    // Retroflex initials
    entry({
      id: 'zh', symbol: 'zh', ipa: '/ʈʂ/', label: '声母 zh · 翘舌', category: 'consonant', prestonBlair: 'H',
      examples: ['知', '中'], aliases: ['zh'],
      openness: 0.26, teethGap: 0.14, spread: -0.20, roundness: 0.50, tongueLift: 0.85, tongueCurl: 0.90, tongueBlade: 0.16, tongueBack: 0.15, weight: 0.36, sourcePreset: 'pinyin-zh-cn',
    }),
    entry({
      id: 'ch', symbol: 'ch', ipa: '/ʈʂʰ/', label: '声母 ch · 翘舌', category: 'consonant', prestonBlair: 'H',
      examples: ['吃', '常'], aliases: ['ch'],
      openness: 0.26, teethGap: 0.14, spread: -0.22, roundness: 0.52, tongueLift: 0.85, tongueCurl: 0.95, tongueBlade: 0.16, tongueBack: 0.15, weight: 0.36, sourcePreset: 'pinyin-zh-cn',
    }),
    entry({
      id: 'sh', symbol: 'sh', ipa: '/ʂ/', label: '声母 sh · 翘舌', category: 'consonant', prestonBlair: 'H',
      examples: ['是', '说'], aliases: ['sh'],
      openness: 0.26, teethGap: 0.14, spread: -0.24, roundness: 0.56, tongueLift: 0.82, tongueCurl: 0.85, tongueBlade: 0.18, tongueBack: 0.15, weight: 0.38, sourcePreset: 'pinyin-zh-cn',
    }),
    entry({
      id: 'r', symbol: 'r', ipa: '/ʐ/', label: '声母 r · 翘舌', category: 'consonant', prestonBlair: 'H',
      examples: ['人', '日'], aliases: ['r'],
      openness: 0.26, teethGap: 0.14, spread: -0.18, roundness: 0.48, tongueLift: 0.82, tongueCurl: 0.80, tongueBlade: 0.16, tongueBack: 0.15, weight: 0.36, sourcePreset: 'pinyin-zh-cn',
    }),

    // Dental sibilants
    entry({
      id: 'z', symbol: 'z', ipa: '/ts/', label: '声母 z · 平舌', category: 'consonant', prestonBlair: 'B',
      examples: ['在', '自'], aliases: ['z'],
      openness: 0.14, teethGap: 0.05, spread: 0.45, roundness: 0.0, tongueLift: 0.15, tongueBlade: 0.30, tongueBack: 0, weight: 0.32, sourcePreset: 'pinyin-zh-cn',
    }),
    entry({
      id: 'c', symbol: 'c', ipa: '/tsʰ/', label: '声母 c · 平舌', category: 'consonant', prestonBlair: 'B',
      examples: ['才', '次'], aliases: ['c'],
      openness: 0.14, teethGap: 0.05, spread: 0.45, roundness: 0.0, tongueLift: 0.15, tongueBlade: 0.30, tongueBack: 0, weight: 0.32, sourcePreset: 'pinyin-zh-cn',
    }),
    entry({
      id: 's', symbol: 's', ipa: '/s/', label: '声母 s · 平舌', category: 'consonant', prestonBlair: 'B',
      examples: ['三', '四'], aliases: ['s'],
      openness: 0.14, teethGap: 0.05, spread: 0.45, roundness: 0.0, tongueLift: 0.15, tongueBlade: 0.32, tongueBack: 0, weight: 0.34, sourcePreset: 'pinyin-zh-cn',
    }),

    // Semivowel initials
    entry({
      id: 'w', symbol: 'w', ipa: '/w/', label: '零声母 w · 合口', category: 'consonant', prestonBlair: 'F',
      examples: ['我', '无'], aliases: ['w'],
      openness: 0.24, teethGap: 0.18, spread: -0.70, roundness: 0.92, tongueLift: 0.0, tongueBlade: 0.06, tongueBack: 0.7, weight: 0.30, sourcePreset: 'pinyin-zh-cn',
    }),
    entry({
      id: 'y', symbol: 'y', ipa: '/j/', label: '零声母 y · 齐齿', category: 'consonant', prestonBlair: 'B',
      examples: ['一', '也'], aliases: ['y'],
      openness: 0.20, teethGap: 0.12, spread: 0.66, roundness: 0.06, tongueLift: 0.08, tongueBlade: 0.8, tongueBack: 0, weight: 0.26, sourcePreset: 'pinyin-zh-cn',
    }),

    // Core Finals (Single Vowels)
    entry({
      id: 'a', symbol: 'a', ipa: '/a/', label: '韵母 a · 开口大', category: 'vowel', prestonBlair: 'D',
      examples: ['啊', '妈'], aliases: ['a'],
      openness: 0.90, teethGap: 0.85, spread: 0.10, roundness: 0.0, tongueLift: 0.0, tongueCurl: -0.24, tongueBlade: 0.04, tongueBack: 0, weight: 1.12, sourcePreset: 'pinyin-zh-cn',
    }),
    entry({
      id: 'o', symbol: 'o', ipa: '/o/', label: '韵母 o · 竖圆', category: 'vowel', prestonBlair: 'E',
      examples: ['哦', '波'], aliases: ['o'],
      openness: 0.50, teethGap: 0.45, spread: -0.35, roundness: 0.75, tongueLift: 0.0, tongueCurl: 0.16, tongueBlade: 0.04, tongueBack: 0.30, weight: 1.08, sourcePreset: 'pinyin-zh-cn',
    }),
    entry({
      id: 'e', symbol: 'e', ipa: '/ɤ/', label: '韵母 e · 半开', category: 'vowel', prestonBlair: 'C',
      examples: ['饿', '哥'], aliases: ['e'],
      openness: 0.42, teethGap: 0.35, spread: 0.20, roundness: 0.0, tongueLift: 0.06, tongueCurl: -0.08, tongueBlade: 0.22, tongueBack: 0.25, weight: 1.0, sourcePreset: 'pinyin-zh-cn',
    }),
    entry({
      id: 'i', symbol: 'i', ipa: '/i/', label: '韵母 i · 展唇', category: 'vowel', prestonBlair: 'B',
      examples: ['衣', '米'], aliases: ['i'],
      openness: 0.18, teethGap: 0.10, spread: 0.85, roundness: 0.0, tongueLift: 0.10, tongueBlade: 0.8, tongueBack: 0, weight: 1.0, sourcePreset: 'pinyin-zh-cn',
    }),
    entry({
      id: 'u', symbol: 'u', ipa: '/u/', label: '韵母 u · 圆嘟', category: 'vowel', prestonBlair: 'F',
      examples: ['乌', '不'], aliases: ['u'],
      openness: 0.20, teethGap: 0.18, spread: -0.70, roundness: 1.0, tongueLift: 0.02, tongueCurl: 0.22, tongueBlade: 0.08, tongueBack: 0.8, weight: 1.04, sourcePreset: 'pinyin-zh-cn',
    }),
    entry({
      id: 'ü', symbol: 'ü', ipa: '/y/', label: '韵母 ü · 撮口圆', category: 'vowel', prestonBlair: 'F',
      examples: ['鱼', '去'], aliases: ['v', 'ü'],
      openness: 0.18, teethGap: 0.12, spread: -0.60, roundness: 0.95, tongueLift: 0.08, tongueBlade: 0.8, tongueBack: 0, weight: 1.04, sourcePreset: 'pinyin-zh-cn',
    }),
    entry({
      id: 'er', symbol: 'er', ipa: '/ɑɻ/', label: '韵母 er · 卷舌', category: 'vowel', prestonBlair: 'H',
      examples: ['儿', '二'], aliases: ['er'],
      openness: 0.45, teethGap: 0.40, spread: 0.10, roundness: 0.10, tongueLift: 0.70, tongueCurl: 0.8, tongueBlade: 0.18, tongueBack: 0.15, weight: 1.0, sourcePreset: 'pinyin-zh-cn',
    }),

    // Compound Finals (Diphthongs)
    entry({
      id: 'ai', symbol: 'ai', ipa: '/ai/', label: '复韵母 ai', category: 'diphthong', prestonBlair: 'D',
      examples: ['爱', '来'], aliases: ['ai'],
      openness: 0.76, spread: 0.32, roundness: 0.0, tongueLift: 0.06, tongueBlade: 0.32, weight: 1.08, sourcePreset: 'pinyin-zh-cn',
    }),
    entry({
      id: 'ei', symbol: 'ei', ipa: '/ei/', label: '复韵母 ei', category: 'diphthong', prestonBlair: 'C',
      examples: ['黑', '没'], aliases: ['ei'],
      openness: 0.44, spread: 0.66, roundness: 0.0, tongueLift: 0.10, tongueBlade: 0.56, weight: 1.08, sourcePreset: 'pinyin-zh-cn',
    }),
    entry({
      id: 'ao', symbol: 'ao', ipa: '/ɑʊ/', label: '复韵母 ao', category: 'diphthong', prestonBlair: 'E',
      examples: ['好', '高'], aliases: ['ao'],
      openness: 0.78, spread: -0.26, roundness: 0.48, tongueLift: 0.02, tongueBlade: 0.06, weight: 1.10, sourcePreset: 'pinyin-zh-cn',
    }),
    entry({
      id: 'ou', symbol: 'ou', ipa: '/oʊ/', label: '复韵母 ou', category: 'diphthong', prestonBlair: 'E',
      examples: ['头', '走'], aliases: ['ou'],
      openness: 0.48, spread: -0.78, roundness: 0.92, tongueLift: 0.02, tongueBlade: 0.08, weight: 1.10, sourcePreset: 'pinyin-zh-cn',
    }),

    // Special Apical Vowels & Nasal Codas
    entry({
      id: 'zhi_i', symbol: '-i(后)', ipa: '/ɻ̩/', label: '舌尖后元音', category: 'vowel', prestonBlair: 'H',
      examples: ['知', '日'], aliases: [],
      openness: 0.24, teethGap: 0.12, spread: -0.16, roundness: 0.46, tongueLift: 0.85, tongueCurl: 0.90, tongueBlade: 0.16, tongueBack: 0.15, weight: 0.96, sourcePreset: 'pinyin-zh-cn',
    }),
    entry({
      id: 'zi_i', symbol: '-i(前)', ipa: '/ɹ̩/', label: '舌尖前元音', category: 'vowel', prestonBlair: 'B',
      examples: ['资', '四'], aliases: [],
      openness: 0.16, teethGap: 0.06, spread: 0.45, roundness: 0.0, tongueLift: 0.15, tongueBlade: 0.32, tongueBack: 0, weight: 0.96, sourcePreset: 'pinyin-zh-cn',
    }),
    entry({
      id: 'coda_n', symbol: '-n', ipa: '/n/', label: '前鼻音尾 -n', category: 'consonant', prestonBlair: 'H',
      examples: ['安', '天'], aliases: ['-n'],
      openness: 0.24, teethGap: 0.12, spread: 0.15, roundness: 0.0, tongueLift: 0.9, tongueCurl: 0.04, tongueBlade: 0.18, tongueBack: 0, minDurationMs: 40, weight: 0.28, sourcePreset: 'pinyin-zh-cn',
    }),
    entry({
      id: 'coda_ng', symbol: '-ng', ipa: '/ŋ/', label: '后鼻音尾 -ng', category: 'consonant', prestonBlair: 'B',
      examples: ['昂', '风'], aliases: ['-ng'],
      openness: 0.30, teethGap: 0.24, spread: 0.05, roundness: 0.04, tongueLift: 0.04, tongueBlade: 0.20, tongueBack: 0.85, weight: 0.30, sourcePreset: 'pinyin-zh-cn',
    }),
    entry({
      id: 'SIL', symbol: 'SIL', ipa: '/∅/', label: '静音 / 闭口', category: 'silence', prestonBlair: 'X',
      examples: ['停顿'], aliases: [],
      openness: 0.0, spread: 0.0, roundness: 0.0, lipPress: 0.12, tongueLift: 0.06, weight: 0.4, sourcePreset: 'pinyin-zh-cn',
    }),
  ],
};

// ============================================================================
// 3. Japanese Romaji Core Phonemes (20)
// ============================================================================
export const PRESET_ROMAJI_JA_JP: PhonemePresetPack = {
  id: 'romaji-ja-jp',
  name: '日本語 基础音素 (20)',
  shortName: '日本語 (Romaji)',
  languageHint: 'ja-JP',
  description: '日语五十音 5 个元音（あいうえお）+ 核心辅音与拨音（ん）。',
  phonemes: [
    entry({ id: 'a', symbol: 'あ a', ipa: '/a/', label: '元音 a', category: 'vowel', prestonBlair: 'D', examples: ['あさ'], aliases: ['a'], openness: 0.92, spread: 0.05, roundness: 0.0, tongueLift: 0.02, tongueCurl: -0.22, tongueBlade: 0.04, weight: 1.15, sourcePreset: 'romaji-ja-jp' }),
    entry({ id: 'i', symbol: 'い i', ipa: '/i/', label: '元音 i', category: 'vowel', prestonBlair: 'B', examples: ['いま'], aliases: ['i'], openness: 0.22, spread: 0.94, roundness: 0.0, tongueLift: 0.12, tongueBlade: 0.78, weight: 1.05, sourcePreset: 'romaji-ja-jp' }),
    entry({ id: 'u', symbol: 'う u', ipa: '/ɯ/', label: '非圆唇 u', category: 'vowel', prestonBlair: 'F', examples: ['うみ'], aliases: ['u'], openness: 0.24, spread: -0.56, roundness: 0.62, tongueLift: 0.04, tongueBlade: 0.16, weight: 1.0, sourcePreset: 'romaji-ja-jp' }),
    entry({ id: 'e', symbol: 'え e', ipa: '/e/', label: '元音 e', category: 'vowel', prestonBlair: 'C', examples: ['えき'], aliases: ['e'], openness: 0.48, spread: 0.54, roundness: 0.0, tongueLift: 0.08, tongueBlade: 0.36, weight: 1.05, sourcePreset: 'romaji-ja-jp' }),
    entry({ id: 'o', symbol: 'お o', ipa: '/o/', label: '元音 o', category: 'vowel', prestonBlair: 'E', examples: ['おと'], aliases: ['o'], openness: 0.56, spread: -0.54, roundness: 0.86, tongueLift: 0.02, tongueCurl: 0.14, tongueBlade: 0.06, weight: 1.10, sourcePreset: 'romaji-ja-jp' }),
    entry({ id: 'k', symbol: 'k', ipa: '/k/', label: 'か行 k', category: 'consonant', prestonBlair: 'B', examples: ['かき'], aliases: ['k'], openness: 0.30, spread: 0.06, roundness: 0.0, tongueLift: 0.0, tongueBlade: 0.32, weight: 0.30, sourcePreset: 'romaji-ja-jp' }),
    entry({ id: 's', symbol: 's', ipa: '/s/', label: 'さ行 s', category: 'consonant', prestonBlair: 'B', examples: ['そら'], aliases: ['s'], openness: 0.18, spread: 0.44, roundness: 0.0, tongueLift: 0.38, tongueBlade: 0.36, weight: 0.32, sourcePreset: 'romaji-ja-jp' }),
    entry({ id: 'sh', symbol: 'sh', ipa: '/ɕ/', label: 'し sh', category: 'consonant', prestonBlair: 'H', examples: ['しお'], aliases: ['sh'], openness: 0.22, spread: 0.18, roundness: 0.24, tongueLift: 0.32, tongueBlade: 0.84, weight: 0.34, sourcePreset: 'romaji-ja-jp' }),
    entry({ id: 't', symbol: 't', ipa: '/t/', label: 'た行 t', category: 'consonant', prestonBlair: 'H', examples: ['たね'], aliases: ['t'], openness: 0.28, spread: 0.20, roundness: 0.0, tongueLift: 0.96, tongueBlade: 0.16, weight: 0.30, sourcePreset: 'romaji-ja-jp' }),
    entry({ id: 'ch', symbol: 'ch', ipa: '/tɕ/', label: 'ち ch', category: 'consonant', prestonBlair: 'H', examples: ['ちず'], aliases: ['ch'], openness: 0.24, spread: 0.16, roundness: 0.22, tongueLift: 0.56, tongueBlade: 0.82, weight: 0.34, sourcePreset: 'romaji-ja-jp' }),
    entry({ id: 'ts', symbol: 'ts', ipa: '/ts/', label: 'つ ts', category: 'consonant', prestonBlair: 'B', examples: ['つき'], aliases: ['ts'], openness: 0.20, spread: 0.26, roundness: 0.16, tongueLift: 0.48, tongueBlade: 0.40, weight: 0.34, sourcePreset: 'romaji-ja-jp' }),
    entry({ id: 'n', symbol: 'n', ipa: '/n/', label: 'な行 n', category: 'consonant', prestonBlair: 'H', examples: ['なつ'], aliases: ['n'], openness: 0.30, spread: 0.20, roundness: 0.0, tongueLift: 0.94, tongueBlade: 0.18, weight: 0.32, sourcePreset: 'romaji-ja-jp' }),
    entry({ id: 'h', symbol: 'h', ipa: '/h/', label: 'は行 h', category: 'consonant', prestonBlair: 'C', examples: ['はな'], aliases: ['h'], openness: 0.34, spread: 0.06, roundness: 0.0, tongueLift: 0.0, tongueBlade: 0.16, weight: 0.26, sourcePreset: 'romaji-ja-jp' }),
    entry({ id: 'f', symbol: 'f', ipa: '/ɸ/', label: 'ふ bilabial f', category: 'consonant', prestonBlair: 'G', examples: ['ふゆ'], aliases: ['f'], openness: 0.16, spread: -0.24, roundness: 0.44, lipPress: 0.24, labiodental: 0.40, tongueLift: 0.04, weight: 0.36, sourcePreset: 'romaji-ja-jp' }),
    entry({ id: 'm', symbol: 'm', ipa: '/m/', label: 'ま行 m', category: 'consonant', prestonBlair: 'A', examples: ['みず'], aliases: ['m'], openness: 0.0, spread: 0.0, roundness: 0.0, lipPress: 0.96, tongueLift: 0.03, weight: 0.38, sourcePreset: 'romaji-ja-jp' }),
    entry({ id: 'y', symbol: 'y', ipa: '/j/', label: 'や行 y', category: 'consonant', prestonBlair: 'B', examples: ['やま'], aliases: ['y'], openness: 0.22, spread: 0.72, roundness: 0.0, tongueLift: 0.10, tongueBlade: 0.78, weight: 0.32, sourcePreset: 'romaji-ja-jp' }),
    entry({ id: 'r', symbol: 'r', ipa: '/ɾ/', label: 'ら行 弹舌', category: 'consonant', prestonBlair: 'H', examples: ['らい'], aliases: ['r'], openness: 0.30, spread: 0.16, roundness: 0.0, tongueLift: 0.92, tongueCurl: 0.32, tongueBlade: 0.18, weight: 0.30, sourcePreset: 'romaji-ja-jp' }),
    entry({ id: 'w', symbol: 'w', ipa: '/w/', label: 'わ行 w', category: 'consonant', prestonBlair: 'F', examples: ['わ'], aliases: ['w'], openness: 0.26, spread: -0.62, roundness: 0.70, tongueLift: 0.0, tongueBlade: 0.08, weight: 0.32, sourcePreset: 'romaji-ja-jp' }),
    entry({ id: 'N', symbol: 'ん N', ipa: '/ɴ/', label: '拨音 ん', category: 'consonant', prestonBlair: 'B', examples: ['さん'], aliases: [], openness: 0.14, spread: 0.05, roundness: 0.0, lipPress: 0.28, tongueLift: 0.36, tongueBlade: 0.28, weight: 0.44, sourcePreset: 'romaji-ja-jp' }),
    entry({ id: 'SIL', symbol: 'SIL', ipa: '/∅/', label: '静音 / 闭口', category: 'silence', prestonBlair: 'X', examples: ['休止'], aliases: [], openness: 0.0, spread: 0.0, roundness: 0.0, lipPress: 0.12, tongueLift: 0.06, weight: 0.4, sourcePreset: 'romaji-ja-jp' }),
  ],
};

// ============================================================================
// 4. Preston Blair Classic 9-Shape Universal Set (A-H + X)
// ============================================================================
export const PRESET_PRESTON_BLAIR: PhonemePresetPack = {
  id: 'preston-blair-9',
  name: 'Preston Blair 标准 9 口型 (A–X)',
  shortName: 'Preston Blair 9',
  languageHint: 'en-US',
  description: '经典动画工业 9 种基础口型分类（A/MBP、B/CSK、C/EH、D/AA、E/AO、F/UW、G/FV、H/LN、X/Rest）。',
  phonemes: [
    entry({ id: 'PB_A', symbol: 'A · MBP', ipa: '/p, b, m/', label: '双唇闭紧', category: 'consonant', prestonBlair: 'A', examples: ['mama', 'papa'], aliases: ['b', 'p', 'm'], openness: 0.0, spread: 0.0, roundness: 0.0, lipPress: 0.96, tongueLift: 0.04, weight: 0.46, sourcePreset: 'preston-blair-9' }),
    entry({ id: 'PB_B', symbol: 'B · CSK', ipa: '/s, z, k, i/', label: '窄齿微展', category: 'consonant', prestonBlair: 'B', examples: ['see', 'key'], aliases: ['s', 'z', 'k'], openness: 0.20, spread: 0.68, roundness: 0.0, tongueLift: 0.24, tongueBlade: 0.64, weight: 0.48, sourcePreset: 'preston-blair-9' }),
    entry({ id: 'PB_C', symbol: 'C · EH', ipa: '/ɛ, e, æ/', label: '半开中元音', category: 'vowel', prestonBlair: 'C', examples: ['bed', 'hey'], aliases: ['e'], openness: 0.50, spread: 0.48, roundness: 0.0, tongueLift: 0.12, tongueCurl: -0.10, tongueBlade: 0.36, weight: 1.08, sourcePreset: 'preston-blair-9' }),
    entry({ id: 'PB_D', symbol: 'D · AA', ipa: '/ɑː, a/', label: '大张口元音', category: 'vowel', prestonBlair: 'D', examples: ['ah', '爸'], aliases: ['a'], openness: 0.98, spread: 0.0, roundness: 0.0, tongueLift: 0.02, tongueCurl: -0.26, tongueBlade: 0.06, weight: 1.24, sourcePreset: 'preston-blair-9' }),
    entry({ id: 'PB_E', symbol: 'E · AO', ipa: '/o, ɔ/', label: '圆口前突 O', category: 'vowel', prestonBlair: 'E', examples: ['oh', 'go'], aliases: ['o'], openness: 0.60, spread: -0.60, roundness: 0.92, tongueLift: 0.02, tongueCurl: 0.20, tongueBlade: 0.06, weight: 1.20, sourcePreset: 'preston-blair-9' }),
    entry({ id: 'PB_F', symbol: 'F · UW', ipa: '/u, w, y/', label: '小圆嘟嘴 U', category: 'vowel', prestonBlair: 'F', examples: ['ooh', 'woo'], aliases: ['u', 'w'], openness: 0.25, spread: -1.0, roundness: 0.98, tongueLift: 0.05, tongueCurl: 0.28, tongueBlade: 0.08, weight: 1.18, sourcePreset: 'preston-blair-9' }),
    entry({ id: 'PB_G', symbol: 'G · FV', ipa: '/f, v/', label: '唇齿咬下唇', category: 'consonant', prestonBlair: 'G', examples: ['fine', 'voice'], aliases: ['f', 'v'], openness: 0.15, spread: 0.20, roundness: 0.0, lipPress: 0.04, labiodental: 0.96, tongueLift: 0.06, weight: 0.50, sourcePreset: 'preston-blair-9' }),
    entry({ id: 'PB_H', symbol: 'H · L/TH', ipa: '/l, r, θ/', label: '抬舌/翘舌', category: 'consonant', prestonBlair: 'H', examples: ['la', 'the'], aliases: ['l', 'r', 'th'], openness: 0.32, spread: 0.16, roundness: 0.08, tongueLift: 0.96, tongueCurl: 0.20, tongueBlade: 0.22, weight: 0.42, sourcePreset: 'preston-blair-9' }),
    entry({ id: 'PB_X', symbol: 'X · Rest', ipa: '/∅/', label: '静止闭口', category: 'silence', prestonBlair: 'X', examples: ['rest'], aliases: [], openness: 0.0, spread: 0.0, roundness: 0.0, lipPress: 0.12, tongueLift: 0.06, weight: 0.40, sourcePreset: 'preston-blair-9' }),
  ],
};

export const BUILTIN_PHONEME_PRESETS: readonly PhonemePresetPack[] = [
  PRESET_ARPABET_EN_US,
  PRESET_PINYIN_ZH_CN,
  PRESET_ROMAJI_JA_JP,
  PRESET_PRESTON_BLAIR,
] as const;

export function getPhonemePresetById(id: PhonemePresetId): PhonemePresetPack {
  return BUILTIN_PHONEME_PRESETS.find((p) => p.id === id) ?? PRESET_ARPABET_EN_US;
}

export function getDefaultPresetForLanguage(lang: PhonemeLanguageCode): PhonemePresetPack {
  switch (lang) {
    case 'zh-CN':
      return PRESET_PINYIN_ZH_CN;
    case 'ja-JP':
      return PRESET_ROMAJI_JA_JP;
    case 'en-US':
      return PRESET_ARPABET_EN_US;
    default:
      return PRESET_PRESTON_BLAIR;
  }
}

export function clonePhonemes(list: readonly PhonemeEntry[]): PhonemeEntry[] {
  return list.map((p) => {
    const edgeAnchors = cloneEdgeAnchors(p.edgeAnchors);
    return {
      ...p,
      examples: [...p.examples],
      aliases: [...p.aliases],
      ...(edgeAnchors ? { edgeAnchors } : { edgeAnchors: undefined }),
    };
  });
}
