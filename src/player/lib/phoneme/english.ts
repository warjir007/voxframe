// Split from phonemeVisemes.ts (behaviour-preserving modularization): english responsibility.
import { PhonemeViseme } from './types';
import { CJK_PINYIN_CACHE, NEUTRAL_SCHWA_CHARS, ensureCjkPinyinCache, isCjkChar } from './mandarin';
import { consolidateKeyVisemes } from './timeline';
import { getCustomEnglishPhoneme, resolveEnglishPhoneme } from './customLibrary';
import { applyTongueToLegacy, cloneTongue } from './tongueModel';
import type { TongueArticulation } from '../../../core/phoneme/types';

export const DIGRAPH_RULES: Array<[string, PhonemeViseme]> = [
  ['th', { openness: 0.28, spread: 0.20, roundness: 0.0, tongueLift: 0.54, tongueCurl: 0, tongueBlade: 0.14, tongueProtrusion: 0.82, lipPress: 0.0, weight: 0.44 }],
  ['sh', { openness: 0.24, spread: -0.28, roundness: 0.64, tongueLift: 0.58, tongueCurl: 0.42, tongueBlade: 0.74, tongueProtrusion: 0, lipPress: 0.0, weight: 0.46 }],
  ['ch', { openness: 0.23, spread: -0.24, roundness: 0.58, tongueLift: 0.66, tongueCurl: 0.38, tongueBlade: 0.72, tongueProtrusion: 0, lipPress: 0.0, weight: 0.42 }],
  ['zh', { openness: 0.24, spread: -0.26, roundness: 0.60, tongueLift: 0.6, tongueCurl: 0.42, tongueBlade: 0.72, tongueProtrusion: 0, lipPress: 0.0, weight: 0.44 }],
  // F/V: 0.15 / 0.2
  ['ph', { openness: 0.15, spread: 0.2, roundness: 0.0, tongueLift: 0.04, tongueCurl: 0, tongueBlade: 0.05, tongueProtrusion: 0, lipPress: 0.05, labiodental: 0.96, weight: 0.52 }],
  ['ng', { openness: 0.26, spread: 0.06, roundness: 0.0, tongueLift: 0.08, tongueCurl: 0, tongueBlade: 0.42, tongueProtrusion: 0, lipPress: 0.0, weight: 0.38 }],
  // Forward-Protrusion & Forward-O / U
  ['qu', { openness: 0.25, spread: -0.92, roundness: 0.96, tongueLift: 0.04, tongueCurl: 0, tongueBlade: 0.16, tongueProtrusion: 0, lipPress: 0.0, weight: 0.58 }],
  ['wh', { openness: 0.25, spread: -0.96, roundness: 0.97, tongueLift: 0.02, tongueCurl: 0, tongueBlade: 0.08, tongueProtrusion: 0, lipPress: 0.0, weight: 0.56 }],
  ['oo', { openness: 0.25, spread: -1.0, roundness: 0.98, tongueLift: 0.02, tongueCurl: 0, tongueBlade: 0.08, tongueProtrusion: 0, lipPress: 0.0, weight: 1.4 }],
  ['ew', { openness: 0.25, spread: -0.96, roundness: 0.96, tongueLift: 0.04, tongueCurl: 0, tongueBlade: 0.26, tongueProtrusion: 0, lipPress: 0.0, weight: 1.32 }],
  ['eu', { openness: 0.28, spread: -0.88, roundness: 0.94, tongueLift: 0.04, tongueCurl: 0, tongueBlade: 0.24, tongueProtrusion: 0, lipPress: 0.0, weight: 1.3 }],
  ['ue', { openness: 0.26, spread: -0.95, roundness: 0.96, tongueLift: 0.02, tongueCurl: 0, tongueBlade: 0.12, tongueProtrusion: 0, lipPress: 0.0, weight: 1.3 }],
  ['ui', { openness: 0.26, spread: -0.92, roundness: 0.94, tongueLift: 0.04, tongueCurl: 0, tongueBlade: 0.12, tongueProtrusion: 0, lipPress: 0.0, weight: 1.3 }],
  ['oe', { openness: 0.54, spread: -0.60, roundness: 0.92, tongueLift: 0.02, tongueCurl: 0, tongueBlade: 0.08, tongueProtrusion: 0, lipPress: 0.0, weight: 1.32 }],
  ['ou', { openness: 0.60, spread: -0.60, roundness: 0.92, tongueLift: 0.02, tongueCurl: 0, tongueBlade: 0.08, tongueProtrusion: 0, lipPress: 0.0, weight: 1.34 }],
  ['ow', { openness: 0.60, spread: -0.60, roundness: 0.92, tongueLift: 0.02, tongueCurl: 0, tongueBlade: 0.08, tongueProtrusion: 0, lipPress: 0.0, weight: 1.34 }],
  ['oa', { openness: 0.60, spread: -0.60, roundness: 0.94, tongueLift: 0.02, tongueCurl: 0, tongueBlade: 0.08, tongueProtrusion: 0, lipPress: 0.0, weight: 1.34 }],
  ['au', { openness: 0.68, spread: -0.42, roundness: 0.84, tongueLift: 0.02, tongueCurl: 0, tongueBlade: 0.08, tongueProtrusion: 0, lipPress: 0.0, weight: 1.34 }],
  ['aw', { openness: 0.70, spread: -0.40, roundness: 0.84, tongueLift: 0.02, tongueCurl: 0, tongueBlade: 0.08, tongueProtrusion: 0, lipPress: 0.0, weight: 1.34 }],
  ['oi', { openness: 0.60, spread: -0.60, roundness: 0.90, tongueLift: 0.04, tongueCurl: 0, tongueBlade: 0.12, tongueProtrusion: 0, lipPress: 0.0, weight: 1.32 }],
  ['oy', { openness: 0.60, spread: -0.60, roundness: 0.90, tongueLift: 0.04, tongueCurl: 0, tongueBlade: 0.12, tongueProtrusion: 0, lipPress: 0.0, weight: 1.32 }],
  // Wide spread vowels (I / E)
  ['ee', { openness: 0.2, spread: 1.0, roundness: 0.0, tongueLift: 0.12, tongueCurl: 0, tongueBlade: 0.78, tongueProtrusion: 0, lipPress: 0.0, weight: 1.36 }],
  ['ea', { openness: 0.24, spread: 0.90, roundness: 0.0, tongueLift: 0.12, tongueCurl: 0, tongueBlade: 0.74, tongueProtrusion: 0, lipPress: 0.0, weight: 1.34 }],
  ['ie', { openness: 0.30, spread: 0.76, roundness: 0.0, tongueLift: 0.12, tongueCurl: 0, tongueBlade: 0.7, tongueProtrusion: 0, lipPress: 0.0, weight: 1.28 }],
  ['ai', { openness: 0.50, spread: 0.50, roundness: 0.0, tongueLift: 0.08, tongueCurl: 0, tongueBlade: 0.45, tongueProtrusion: 0, lipPress: 0.0, weight: 1.32 }],
  ['ay', { openness: 0.50, spread: 0.50, roundness: 0.0, tongueLift: 0.08, tongueCurl: 0, tongueBlade: 0.45, tongueProtrusion: 0, lipPress: 0.0, weight: 1.32 }],
  ['er', { openness: 0.42, spread: -0.04, roundness: 0.30, tongueLift: 0.76, tongueCurl: 0.9, tongueBlade: 0.18, tongueProtrusion: 0, lipPress: 0.0, weight: 1.05 }],
  ['ir', { openness: 0.4, spread: -0.02, roundness: 0.28, tongueLift: 0.76, tongueCurl: 0.9, tongueBlade: 0.2, tongueProtrusion: 0, lipPress: 0.0, weight: 1.05 }],
  ['ur', { openness: 0.42, spread: -0.08, roundness: 0.34, tongueLift: 0.76, tongueCurl: 0.9, tongueBlade: 0.18, tongueProtrusion: 0, lipPress: 0.0, weight: 1.05 }],
  ['ar', { openness: 0.88, spread: 0.04, roundness: 0.0, tongueLift: 0.44, tongueCurl: 0.58, tongueBlade: 0.1, tongueProtrusion: 0, lipPress: 0.0, weight: 1.3 }],
  ['or', { openness: 0.60, spread: -0.58, roundness: 0.88, tongueLift: 0.42, tongueCurl: 0.58, tongueBlade: 0.1, tongueProtrusion: 0, lipPress: 0.0, weight: 1.3 }],
];

export const SINGLE_RULES: Record<string, PhonemeViseme> = {
  // M/B/P: 0 / 0, closed, pressed lips (nasal m slightly longer than stops b/p)
  m: { openness: 0.0, spread: 0.0, roundness: 0.0, tongueLift: 0.02, tongueCurl: 0, tongueBlade: 0, tongueProtrusion: 0, lipPress: 0.98, labiodental: 0, weight: 0.44 },
  b: { openness: 0.0, spread: 0.0, roundness: 0.0, tongueLift: 0.02, tongueCurl: 0, tongueBlade: 0, tongueProtrusion: 0, lipPress: 0.96, labiodental: 0, weight: 0.38 },
  p: { openness: 0.0, spread: 0.0, roundness: 0.0, tongueLift: 0.02, tongueCurl: 0, tongueBlade: 0, tongueProtrusion: 0, lipPress: 0.98, labiodental: 0, weight: 0.41 },
  // F/V: 0.15 / 0.2, lower lip lightly tucked under upper teeth
  f: { openness: 0.15, spread: 0.2, roundness: 0.0, tongueLift: 0.03, tongueCurl: 0, tongueBlade: 0.05, tongueProtrusion: 0, lipPress: 0.05, labiodental: 0.96, weight: 0.48 },
  v: { openness: 0.15, spread: 0.2, roundness: 0.0, tongueLift: 0.03, tongueCurl: 0, tongueBlade: 0.05, tongueProtrusion: 0, lipPress: 0.05, labiodental: 0.95, weight: 0.44 },
  // L/D/T/N: 0.3 / 0.2, tongue tip touching upper alveolar ridge
  l: { openness: 0.3, spread: 0.2, roundness: 0.0, tongueLift: 1.0, tongueCurl: 0.05, tongueBlade: 0.14, tongueProtrusion: 0, lipPress: 0.0, weight: 0.36 },
  t: { openness: 0.3, spread: 0.2, roundness: 0.0, tongueLift: 0.98, tongueCurl: 0.04, tongueBlade: 0.14, tongueProtrusion: 0, lipPress: 0.0, weight: 0.27 },
  d: { openness: 0.3, spread: 0.2, roundness: 0.0, tongueLift: 0.96, tongueCurl: 0.04, tongueBlade: 0.14, tongueProtrusion: 0, lipPress: 0.0, weight: 0.25 },
  n: { openness: 0.3, spread: 0.2, roundness: 0.0, tongueLift: 0.94, tongueCurl: 0.04, tongueBlade: 0.18, tongueProtrusion: 0, lipPress: 0.0, weight: 0.31 },
  r: { openness: 0.30, spread: -0.26, roundness: 0.52, tongueLift: 0.88, tongueCurl: 0.96, tongueBlade: 0.18, tongueProtrusion: 0, lipPress: 0.0, weight: 0.38 },
  s: { openness: 0.18, spread: 0.48, roundness: 0.0, tongueLift: 0.48, tongueCurl: 0, tongueBlade: 0.3, tongueProtrusion: 0.06, lipPress: 0.0, weight: 0.42 },
  z: { openness: 0.18, spread: 0.48, roundness: 0.0, tongueLift: 0.5, tongueCurl: 0, tongueBlade: 0.3, tongueProtrusion: 0.06, lipPress: 0.0, weight: 0.36 },
  c: { openness: 0.22, spread: 0.24, roundness: 0.0, tongueLift: 0.16, tongueCurl: 0, tongueBlade: 0.24, tongueProtrusion: 0, lipPress: 0.0, weight: 0.27 },
  k: { openness: 0.3, spread: 0.06, roundness: 0.0, tongueLift: 0.0, tongueCurl: 0, tongueBlade: 0.32, tongueProtrusion: 0, lipPress: 0.0, weight: 0.27 },
  g: { openness: 0.3, spread: 0.06, roundness: 0.0, tongueLift: 0.0, tongueCurl: 0, tongueBlade: 0.32, tongueProtrusion: 0, lipPress: 0.0, weight: 0.25 },
  q: { openness: 0.25, spread: -0.78, roundness: 0.88, tongueLift: 0.02, tongueCurl: 0, tongueBlade: 0.18, tongueProtrusion: 0, lipPress: 0.0, weight: 0.44 },
  j: { openness: 0.24, spread: -0.24, roundness: 0.54, tongueLift: 0.54, tongueCurl: 0.28, tongueBlade: 0.74, tongueProtrusion: 0, lipPress: 0.0, weight: 0.38 },
  x: { openness: 0.24, spread: 0.40, roundness: 0.0, tongueLift: 0.24, tongueCurl: 0, tongueBlade: 0.34, tongueProtrusion: 0, lipPress: 0.0, weight: 0.38 },
  h: { openness: 0.35, spread: 0.06, roundness: 0.0, tongueLift: 0.0, tongueCurl: 0, tongueBlade: 0.16, tongueProtrusion: 0, lipPress: 0.0, weight: 0.20 },
  w: { openness: 0.25, spread: -0.96, roundness: 0.96, tongueLift: 0.0, tongueCurl: 0, tongueBlade: 0.08, tongueProtrusion: 0, lipPress: 0.0, weight: 0.50 },
  y: { openness: 0.22, spread: 0.80, roundness: 0.06, tongueLift: 0.10, tongueCurl: 0, tongueBlade: 0.80, tongueProtrusion: 0, lipPress: 0.0, weight: 0.42 },
  // Key Vowels: A (1.0/0), E (0.5/0.5), I (0.2/1.0), O (0.6/-0.6), U (0.25/-1.0)
  // Intrinsic vowel duration: low open vowels (a/o) are naturally longer than high close vowels (i/u)
  a: { openness: 1.0, spread: 0.0, roundness: 0.0, tongueLift: 0.0, tongueCurl: 0, tongueBlade: 0.04, tongueProtrusion: 0, lipPress: 0.0, weight: 1.42 },
  e: { openness: 0.5, spread: 0.5, roundness: 0.0, tongueLift: 0.08, tongueCurl: 0, tongueBlade: 0.38, tongueProtrusion: 0, lipPress: 0.0, weight: 1.22 },
  i: { openness: 0.2, spread: 1.0, roundness: 0.0, tongueLift: 0.10, tongueCurl: 0, tongueBlade: 0.78, tongueProtrusion: 0, lipPress: 0.0, weight: 1.14 },
  o: { openness: 0.6, spread: -0.6, roundness: 0.92, tongueLift: 0.0, tongueCurl: 0, tongueBlade: 0.04, tongueProtrusion: 0, lipPress: 0.0, weight: 1.38 },
  u: { openness: 0.25, spread: -1.0, roundness: 0.96, tongueLift: 0.0, tongueCurl: 0, tongueBlade: 0.08, tongueProtrusion: 0, lipPress: 0.0, weight: 1.20 },
};


// ============================================================================
// ARPAbet phoneme table (CMUdict source) with four-point tongue model.
// Tongue values from tongue-articulation-plan §3/§4 (American English);
// mouth values aligned with core/phoneme/presets ARPAbet entries.
// Tuple: [tipUp, tipFront, bladeUp, bodyUp, bodyFront, curl, groove, lateral]
// ============================================================================
type TongueTuple = [number, number, number, number, number, number, number, number];

function arpVis(
  openness: number, spread: number, roundness: number, weight: number,
  t: TongueTuple, extra: Partial<PhonemeViseme> = {}
): PhonemeViseme {
  const tongue: TongueArticulation = {
    tipUp: t[0], tipFront: t[1], bladeUp: t[2], bodyUp: t[3],
    bodyFront: t[4], curl: t[5], groove: t[6], lateral: t[7],
  };
  const v: PhonemeViseme = {
    openness, spread, roundness, tongueLift: 0, lipPress: 0, weight, ...extra,
  };
  applyTongueToLegacy(v, tongue);
  return v;
}

export const ARPABET_VISEMES: Record<string, PhonemeViseme> = {
  // Vowels: bodyUp/bodyFront per plan §4
  IY: arpVis(0.20, 1.0, 0.0, 1.32, [0.12, 0.62, 0.80, 0.90, 0.90, 0, 0, 0], { teethGap: 0.10 }),
  IH: arpVis(0.32, 0.66, 0.0, 1.0, [0.12, 0.58, 0.58, 0.75, 0.75, 0, 0, 0], { teethGap: 0.16 }),
  EH: arpVis(0.52, 0.50, 0.0, 1.24, [0.08, 0.55, 0.38, 0.50, 0.75, 0, 0, 0], { teethGap: 0.34 }),
  AE: arpVis(0.80, 0.44, 0.0, 1.28, [0.06, 0.55, 0.20, 0.20, 0.80, 0, 0, 0], { teethGap: 0.62 }),
  AA: arpVis(0.96, 0.0, 0.0, 1.38, [0.02, 0.45, 0.04, 0.10, 0.25, 0, 0, 0], { teethGap: 0.80 }),
  AO: arpVis(0.68, -0.44, 0.86, 1.34, [0.02, 0.40, 0.06, 0.30, 0.20, 0.10, 0, 0], { teethGap: 0.50 }),
  UH: arpVis(0.34, -0.58, 0.78, 1.06, [0.04, 0.38, 0.10, 0.70, 0.25, 0.10, 0, 0], { teethGap: 0.24 }),
  UW: arpVis(0.25, -1.0, 0.98, 1.36, [0.04, 0.35, 0.08, 0.90, 0.15, 0.15, 0, 0], { teethGap: 0.18 }),
  AH: arpVis(0.50, 0.08, 0.04, 1.0, [0.06, 0.48, 0.14, 0.45, 0.50, 0, 0, 0], { teethGap: 0.36 }),
  ER: arpVis(0.42, -0.06, 0.30, 1.08, [0.50, 0.42, 0.18, 0.55, 0.45, 0.60, 0, 0], { teethGap: 0.30 }),
  // Consonants per plan §3
  T: arpVis(0.28, 0.20, 0.0, 0.28, [1.0, 0.70, 0.14, 0.35, 0.55, 0, 0, 0], { teethGap: 0.20, tongueKey: true, minDurationMs: 40 }),
  D: arpVis(0.28, 0.20, 0.0, 0.28, [1.0, 0.70, 0.14, 0.35, 0.55, 0, 0, 0], { teethGap: 0.20, tongueKey: true, minDurationMs: 40 }),
  N: arpVis(0.30, 0.20, 0.0, 0.32, [1.0, 0.70, 0.18, 0.35, 0.55, 0, 0, 0], { teethGap: 0.20, tongueKey: true, minDurationMs: 40 }),
  S: arpVis(0.14, 0.48, 0.0, 0.42, [0.70, 0.68, 0.30, 0.45, 0.60, 0, 0.90, 0], { teethGap: 0.05 }),
  Z: arpVis(0.14, 0.48, 0.0, 0.38, [0.70, 0.68, 0.30, 0.45, 0.60, 0, 0.90, 0], { teethGap: 0.05 }),
  SH: arpVis(0.24, -0.28, 0.64, 0.46, [0.55, 0.40, 0.80, 0.60, 0.45, 0.35, 0.30, 0], { teethGap: 0.14 }),
  ZH: arpVis(0.24, -0.26, 0.60, 0.44, [0.55, 0.40, 0.80, 0.60, 0.45, 0.35, 0.30, 0], { teethGap: 0.14 }),
  CH: arpVis(0.23, -0.24, 0.58, 0.42, [0.65, 0.40, 0.80, 0.60, 0.45, 0.35, 0.20, 0], { teethGap: 0.12 }),
  JH: arpVis(0.24, -0.24, 0.54, 0.38, [0.60, 0.40, 0.80, 0.60, 0.45, 0.30, 0.20, 0], { teethGap: 0.12 }),
  TH: arpVis(0.28, 0.20, 0.0, 0.46, [0.55, 1.0, 0.20, 0.35, 0.55, 0, 0, 0], { teethGap: 0.18, tongueKey: true, minDurationMs: 40 }),
  DH: arpVis(0.28, 0.20, 0.0, 0.42, [0.55, 1.0, 0.20, 0.35, 0.55, 0, 0, 0], { teethGap: 0.18, tongueKey: true, minDurationMs: 40 }),
  L: arpVis(0.30, 0.20, 0.0, 0.36, [1.0, 0.70, 0.14, 0.35, 0.55, 0, 0, 0.90], { teethGap: 0.22, tongueKey: true, minDurationMs: 40 }),
  R: arpVis(0.30, -0.26, 0.52, 0.40, [0.45, 0.42, 0.25, 0.55, 0.35, 0.60, 0, 0], { teethGap: 0.22 }),
  K: arpVis(0.30, 0.06, 0.0, 0.26, [0.0, 0.35, 0.25, 1.0, 0.20, 0, 0, 0], { teethGap: 0.24, tongueKey: true, minDurationMs: 40 }),
  G: arpVis(0.30, 0.06, 0.0, 0.26, [0.0, 0.35, 0.25, 1.0, 0.20, 0, 0, 0], { teethGap: 0.24, tongueKey: true, minDurationMs: 40 }),
  NG: arpVis(0.26, 0.06, 0.0, 0.38, [0.0, 0.35, 0.30, 1.0, 0.20, 0, 0, 0], { teethGap: 0.20, tongueKey: true, minDurationMs: 40 }),
  Y: arpVis(0.22, 0.80, 0.06, 0.46, [0.10, 0.60, 0.85, 0.85, 0.85, 0, 0, 0], { teethGap: 0.14 }),
  W: arpVis(0.25, -0.96, 0.96, 0.56, [0.0, 0.35, 0.08, 0.70, 0.15, 0, 0, 0], { teethGap: 0.18 }),
  P: arpVis(0.0, 0.0, 0.0, 0.41, [0.05, 0.45, 0.05, 0.30, 0.50, 0, 0, 0], { lipPress: 0.98, teethGap: 0.12 }),
  B: arpVis(0.0, 0.0, 0.0, 0.38, [0.05, 0.45, 0.05, 0.30, 0.50, 0, 0, 0], { lipPress: 0.96, teethGap: 0.12 }),
  M: arpVis(0.0, 0.0, 0.0, 0.44, [0.05, 0.45, 0.05, 0.30, 0.50, 0, 0, 0], { lipPress: 0.98, teethGap: 0.12 }),
  F: arpVis(0.15, 0.20, 0.0, 0.48, [0.05, 0.45, 0.05, 0.30, 0.50, 0, 0, 0], { labiodental: 0.96, lipPress: 0.05, teethGap: 0.10 }),
  V: arpVis(0.15, 0.20, 0.0, 0.44, [0.05, 0.45, 0.05, 0.30, 0.50, 0, 0, 0], { labiodental: 0.95, lipPress: 0.05, teethGap: 0.10 }),
  HH: arpVis(0.35, 0.06, 0.0, 0.20, [0.05, 0.45, 0.10, 0.35, 0.50, 0, 0, 0], { teethGap: 0.26 }),
};

const ARPABET_VOWELS = new Set(['AA','AE','AH','AO','AW','AY','EH','ER','EY','IH','IY','OW','OY','UH','UW']);
// Diphthongs slide between vowel targets (plan §4), never a static average.
const DIPHTHONG_SLIDES: Record<string, [string, string]> = {
  EY: ['EH', 'IY'], AY: ['AA', 'IH'], OY: ['AO', 'IH'], AW: ['AA', 'UH'], OW: ['AO', 'UH'],
};

export interface ArpabetToken { phone: string; stress: number }

/**
 * Convert a CMUdict ARPAbet sequence to visemes: stress amplitude (unstressed
 * x0.7), diphthong slides, dark L, American flapping (~30ms tip tap),
 * CH/JH closure-then-release, and P/B/M/F/V/HH tongue anticipation of the
 * following vowel.
 */
export function arpabetToVisemes(tokens: ArpabetToken[]): PhonemeViseme[] {
  const out: PhonemeViseme[] = [];
  const isVowelAt = (i: number) => i >= 0 && i < tokens.length && ARPABET_VOWELS.has(tokens[i].phone);
  for (let i = 0; i < tokens.length; i++) {
    const { phone, stress } = tokens[i];
    const slide = DIPHTHONG_SLIDES[phone];
    if (slide) {
      const amp = stress === 0 ? 0.7 : stress === 2 ? 0.85 : 1;
      const [a, b] = slide;
      const va = { ...ARPABET_VISEMES[a], tongue: cloneTongue(ARPABET_VISEMES[a].tongue!), arpabet: phone, stress, weight: ARPABET_VISEMES[a].weight * 0.62 * (stress === 0 ? 0.85 : 1) };
      const vb = { ...ARPABET_VISEMES[b], tongue: cloneTongue(ARPABET_VISEMES[b].tongue!), arpabet: phone, stress, weight: ARPABET_VISEMES[b].weight * 0.45 * (stress === 0 ? 0.85 : 1) };
      va.openness *= amp; vb.openness *= amp;
      out.push(va, vb);
      continue;
    }
    const base = ARPABET_VISEMES[phone];
    if (!base) continue;
    // User-customized entry for this phoneme wins over the built-in table.
    const resolved = resolveEnglishPhoneme(phone.toLowerCase(), base);
    const v: PhonemeViseme = { ...resolved, tongue: resolved.tongue ? cloneTongue(resolved.tongue) : undefined, arpabet: phone };
    if (ARPABET_VOWELS.has(phone)) {
      v.stress = stress;
      const amp = stress === 0 ? 0.7 : stress === 2 ? 0.85 : 1;
      if (amp !== 1) {
        v.openness *= amp;
        if (v.teethGap !== undefined) v.teethGap *= amp;
        v.weight *= stress === 0 ? 0.85 : 0.95;
        if (v.tongue) {
          // Unstressed vowels centralize: body drifts toward rest position.
          v.tongue.bodyUp = 0.25 + (v.tongue.bodyUp - 0.25) * amp;
          v.tongue.bodyFront = 0.5 + (v.tongue.bodyFront - 0.5) * amp;
          applyTongueToLegacy(v, v.tongue);
        }
      }
    }
    // Dark L: coda L (after a vowel and word-final or before a consonant)
    // adds root retraction; intervocalic onset L (hello) stays light.
    if (phone === 'L' && isVowelAt(i - 1) && !isVowelAt(i + 1) && v.tongue) {
      v.tongue = { ...v.tongue, tipUp: 0.9, bodyUp: 0.6, bodyFront: 0.2, lateral: 0.5 };
      applyTongueToLegacy(v, v.tongue);
    }
    // American flapping: intervocalic T/D before an unstressed vowel is a
    // ~30ms tongue-tip tap, not a full stop contact (water, city).
    if ((phone === 'T' || phone === 'D') && isVowelAt(i - 1) && isVowelAt(i + 1) && tokens[i + 1].stress === 0) {
      v.weight = 0.12;
      v.minDurationMs = 30;
      v.tongueKey = false;
      if (v.tongue) {
        v.tongue = { ...v.tongue, tipUp: 0.75 };
        applyTongueToLegacy(v, v.tongue);
      }
    }
    // CH/JH: blade closure first, then fricative release.
    if (phone === 'CH' || phone === 'JH') {
      const closure: PhonemeViseme = {
        ...v, openness: 0.12, teethGap: 0.06, weight: v.weight * 0.45,
        tongue: v.tongue ? { ...v.tongue, bladeUp: 0.95 } : undefined,
      };
      if (closure.tongue) applyTongueToLegacy(closure, closure.tongue);
      v.weight *= 0.75;
      out.push(closure, v);
      continue;
    }
    out.push(v);
  }
  // P/B/M/F/V/HH: tongue pre-positions for the following vowel (HH fully).
  for (let i = 0; i < out.length; i++) {
    const ph = out[i].arpabet;
    if (!ph || !['P', 'B', 'M', 'F', 'V', 'HH'].includes(ph)) continue;
    const next = out[i + 1];
    if (!next?.tongue) continue;
    const cur = out[i].tongue ?? { tipUp: 0.05, tipFront: 0.45, bladeUp: 0.05, bodyUp: 0.3, bodyFront: 0.5, curl: 0, groove: 0, lateral: 0 };
    out[i].tongue = ph === 'HH'
      ? cloneTongue(next.tongue)
      : { ...cur, bladeUp: next.tongue.bladeUp, bodyUp: next.tongue.bodyUp, bodyFront: next.tongue.bodyFront, curl: next.tongue.curl };
    applyTongueToLegacy(out[i], out[i].tongue!);
  }
  return out;
}

// ============================================================================
// CMUdict (compact lazy-loaded asset). Full dictionary is 3.6MB / ~126k words
// (BSD-2-Clause, Carnegie Mellon University); shipping it in the JS bundle
// would tax every mobile load, so a compact re-encoding (2.77MB raw,
// ~830KB gzip, first pronunciation per word) lives in
// public/cmudict-compact.txt and is fetched once, only when English text is
// spoken. Until it arrives (or if the fetch fails offline), the spelling
// rules below remain the G2P fallback.
// ============================================================================
const CMUDICT_PHONES = ['AA','AE','AH','AO','AW','AY','B','CH','D','DH','EH','ER','EY','F','G','HH','IH','IY','JH','K','L','M','N','NG','OW','OY','P','R','S','SH','T','TH','UH','UW','V','W','Y','Z','ZH'];
let cmudictMap: Map<string, ArpabetToken[]> | null = null;
let cmudictLoadPromise: Promise<boolean> | null = null;

export function parseCmudictCompact(text: string): Map<string, ArpabetToken[]> {
  const map = new Map<string, ArpabetToken[]>();
  for (const line of text.split('\n')) {
    if (!line || line.startsWith('#')) continue;
    const tab = line.indexOf('\t');
    if (tab <= 0) continue;
    const word = line.slice(0, tab);
    const codes = line.slice(tab + 1);
    const tokens: ArpabetToken[] = [];
    for (let i = 0; i < codes.length; i++) {
      const c = codes.charCodeAt(i);
      if (c >= 0x100 && c < 0x200) {
        const idx = Math.floor((c - 0x100) / 3);
        tokens.push({ phone: CMUDICT_PHONES[idx], stress: (c - 0x100) % 3 });
      } else if (c >= 0x200 && c < 0x300) {
        tokens.push({ phone: CMUDICT_PHONES[c - 0x200], stress: 0 });
      }
    }
    if (tokens.length) map.set(word, tokens);
  }
  return map;
}

/** Inject dictionary text directly (tests / offline bundles). */
export function loadCmudictText(text: string): number {
  cmudictMap = parseCmudictCompact(text);
  return cmudictMap.size;
}

export function isCmudictLoaded(): boolean {
  return cmudictMap !== null;
}

/** Fetch the compact dictionary once; resolves false when unavailable. */
export function ensureCmudictLoaded(): Promise<boolean> {
  if (cmudictMap) return Promise.resolve(true);
  if (cmudictLoadPromise) return cmudictLoadPromise;
  if (typeof fetch === 'undefined') return Promise.resolve(false);
  const base = (import.meta as any)?.env?.BASE_URL ?? '/';
  cmudictLoadPromise = fetch(`${base}cmudict-compact.txt`)
    .then((r) => (r.ok ? r.text() : Promise.reject(new Error(String(r.status)))))
    .then((text) => { loadCmudictText(text); return true; })
    .catch(() => { cmudictLoadPromise = null; return false; });
  return cmudictLoadPromise;
}

export function lookupCmudict(word: string): ArpabetToken[] | null {
  return cmudictMap?.get(word) ?? null;
}

export function wordToVisemes(rawWord: string): PhonemeViseme[] {
  const trimmed = rawWord.trim();
  if (!trimmed) return [];

  // CJK characters -> true Mandarin Pinyin initial + final sequence
  if (isCjkChar(trimmed[0])) {
    ensureCjkPinyinCache();
    const seq: PhonemeViseme[] = [];
    for (let i = 0; i < trimmed.length; i++) {
      const ch = trimmed[i];
      if (!isCjkChar(ch)) continue;
      const mapped = CJK_PINYIN_CACHE.get(ch);
      if (mapped) {
        const isNeutralSchwa = trimmed.length === 1 && NEUTRAL_SCHWA_CHARS.has(ch);
        for (let vi = 0; vi < mapped.length; vi++) {
          const v = mapped[vi];
          if (isNeutralSchwa && vi > 0 && v.lipPress < 0.5) {
            // Soften unstressed Mandarin particle finals (的/了/着/呢/么/们) into a relaxed central schwa [ə]
            seq.push({
              ...v,
              openness: Math.min(v.openness, 0.34),
              spread: Math.min(v.spread, 0.05),
              tongueBlade: Math.min(v.tongueBlade ?? 0, 0.22),
            });
          } else {
            seq.push({ ...v });
          }
        }
      } else {
        // Unknown character: use a relaxed central schwa instead of a
        // hash-selected random consonant/vowel, which produced visibly wrong
        // mouth shapes for rare names and newly coined words.
        seq.push({
          openness: 0.34,
          spread: 0.12,
          roundness: 0.0,
          tongueLift: 0.06,
          tongueCurl: 0,
          tongueBlade: 0.18,
          tongueProtrusion: 0,
          lipPress: 0,
          labiodental: 0,
          weight: 0.62,
        });
      }
    }
    return seq;
  }

  const lower = trimmed.toLowerCase().replace(/[^a-z0-9]/g, '');
  if (!lower) return [];

  // CMUdict first when loaded; trigger the one-time lazy fetch otherwise and
  // fall through to the small built-in dict + spelling-rule G2P for this word.
  const cmu = lookupCmudict(lower);
  if (cmu) return arpabetToVisemes(cmu);
  if (!isCmudictLoaded()) void ensureCmudictLoaded();

  const dictMatch = ENGLISH_PRONUNCIATION_DICT.get(lower);
  if (dictMatch) {
    const mapped: PhonemeViseme[] = [];
    for (let k = 0; k < dictMatch.length; k++) {
      const v = dictMatch[k];
      const nextV = k + 1 < dictMatch.length ? dictMatch[k + 1] : null;
      if (v === R_AU_OPEN && nextV === R_AU_PUCK) {
        const customAw = getCustomEnglishPhoneme('ou') ?? getCustomEnglishPhoneme('ow');
        if (customAw) {
          mapped.push({ ...customAw });
          k++;
          continue;
        }
      }
      if (v === R_OI_O && nextV === R_OI_I) {
        const customOy = getCustomEnglishPhoneme('oi') ?? getCustomEnglishPhoneme('oy');
        if (customOy) {
          mapped.push({ ...customOy });
          k++;
          continue;
        }
      }
      const key = DICT_RULE_KEY_MAP.get(v);
      mapped.push(key ? { ...resolveEnglishPhoneme(key, v) } : { ...v });
    }
    return mapped;
  }

  const out: PhonemeViseme[] = [];
  let i = 0;
  while (i < lower.length) {
    // Word-initial silent k in "kn-" (know, knife) or w in "wr-" (write, wrong)
    if (i === 0 && lower.startsWith('kn') && lower.length > 2) {
      out.push({ ...resolveEnglishPhoneme('n', SINGLE_RULES.n) });
      i += 2;
      continue;
    }
    if (i === 0 && lower.startsWith('wr') && lower.length > 2) {
      out.push({ ...resolveEnglishPhoneme('r', SINGLE_RULES.r) });
      i += 2;
      continue;
    }

    // "tion" / "sion" suffix
    if (lower.startsWith('tion', i) || lower.startsWith('sion', i)) {
      const cSh = getCustomEnglishPhoneme('sh');
      const cE = getCustomEnglishPhoneme('e');
      out.push(cSh ? { ...cSh } : { openness: 0.26, spread: -0.08, roundness: 0.56, tongueLift: 0.54, tongueCurl: 0.28, tongueBlade: 0.76, tongueProtrusion: 0, lipPress: 0, weight: 0.55 });
      out.push(cE ? { ...cE } : { openness: 0.42, spread: 0.08, roundness: 0.0, tongueLift: 0.2, tongueCurl: 0, tongueBlade: 0.24, tongueProtrusion: 0, lipPress: 0, weight: 0.72 });
      out.push({ ...resolveEnglishPhoneme('n', SINGLE_RULES.n) });
      i += 4;
      continue;
    }

    // "dge" -> /dʒ/ (judge, bridge, edge): gentle lip flare/protrusion
    if (lower.startsWith('dge', i)) {
      const cJ = getCustomEnglishPhoneme('j');
      out.push(cJ ? { ...cJ } : { openness: 0.24, spread: -0.08, roundness: 0.52, tongueLift: 0.64, tongueCurl: 0.28, tongueBlade: 0.76, tongueProtrusion: 0, lipPress: 0, weight: 0.56 });
      i += 3;
      continue;
    }

    // "tch" -> /tʃ/
    if (lower.startsWith('tch', i)) {
      const cCh = getCustomEnglishPhoneme('ch');
      out.push(cCh ? { ...cCh } : { openness: 0.25, spread: -0.08, roundness: 0.54, tongueLift: 0.62, tongueCurl: 0.28, tongueBlade: 0.76, tongueProtrusion: 0, lipPress: 0, weight: 0.58 });
      i += 3;
      continue;
    }

    // "oor" / "oar" / "our" (door, floor, board, four, pour, court): strong forward-O
    if (lower.startsWith('oor', i) || lower.startsWith('oar', i)) {
      const cOr = getCustomEnglishPhoneme('or') ?? getCustomEnglishPhoneme('o');
      out.push(cOr ? { ...cOr } : { openness: 0.58, spread: -0.24, roundness: 0.92, tongueLift: 0.42, tongueCurl: 0.58, tongueBlade: 0.1, tongueProtrusion: 0, lipPress: 0, weight: 1.32 });
      i += 3;
      continue;
    }

    // "all" / "alk" (all, ball, call, fall, small, tall, wall, talk, walk): rounded /ɔː/
    if (
      (lower.startsWith('all', i) || lower.startsWith('alk', i)) &&
      (i + 3 === lower.length || !'aeiou'.includes(lower[i + 3]))
    ) {
      const cAw = getCustomEnglishPhoneme('aw') ?? getCustomEnglishPhoneme('au') ?? getCustomEnglishPhoneme('o');
      out.push(cAw ? { ...cAw } : { openness: 0.62, spread: -0.22, roundness: 0.9, tongueLift: 0.04, tongueCurl: 0, tongueBlade: 0.08, tongueProtrusion: 0, lipPress: 0, weight: 1.32 });
      if (lower[i + 2] === 'l') {
        out.push({ ...resolveEnglishPhoneme('l', SINGLE_RULES.l) });
      } else {
        out.push({ ...resolveEnglishPhoneme('k', SINGLE_RULES.k) });
      }
      i += 3;
      continue;
    }

    // "igh" -> /aɪ/ (night, high, light)
    if (lower.startsWith('igh', i)) {
      const cAy = getCustomEnglishPhoneme('ai') ?? getCustomEnglishPhoneme('ay');
      if (cAy) {
        out.push({ ...cAy });
      } else {
        out.push({ openness: 0.74, spread: 0.1, roundness: 0.0, tongueLift: 0.12, lipPress: 0, weight: 0.82 });
        out.push({ openness: 0.36, spread: 0.32, roundness: 0.0, tongueLift: 0.32, lipPress: 0, weight: 0.58 });
      }
      i += 3;
      continue;
    }

    // Silent "gh" after vowel (though, laugh handled roughly, eight)
    if (lower.startsWith('gh', i) && i > 0) {
      i += 2;
      continue;
    }

    // Syllabic "-le" at word end after consonant (little, table, apple, people)
    if (
      i === lower.length - 2 &&
      lower.length > 3 &&
      lower[i] === 'l' &&
      lower[i + 1] === 'e' &&
      !'aeiou'.includes(lower[i - 1])
    ) {
      out.push({ openness: 0.38, spread: 0.08, roundness: 0.0, tongueLift: 0.24, lipPress: 0, weight: 0.56 });
      const resolvedL = resolveEnglishPhoneme('l', SINGLE_RULES.l);
      out.push(resolvedL.isCustom ? { ...resolvedL } : { ...resolvedL, weight: 0.68 });
      i += 2;
      continue;
    }

    // Skip trailing silent 'e' in English words longer than 3 letters (e.g. "make", "everyone")
    if (
      i === lower.length - 1 &&
      lower.length > 3 &&
      lower[i] === 'e' &&
      !'aeiou'.includes(lower[i - 1])
    ) {
      break;
    }

    // Collapse double identical letters (e.g., "hello" -> crisp single 'l' with slight hold)
    if (
      i + 1 < lower.length &&
      lower[i] === lower[i + 1] &&
      lower[i] !== 'e' &&
      lower[i] !== 'o'
    ) {
      const single = SINGLE_RULES[lower[i]];
      if (single) {
        const resolved = resolveEnglishPhoneme(lower[i], single);
        out.push({ ...resolved, weight: resolved.weight * 1.2 });
        i += 2;
        continue;
      }
    }

    if (i + 1 < lower.length) {
      const pair = lower.slice(i, i + 2);
      // Dynamic diphthong "oi" / "oy" (/ɔɪ/): forward-O onset gliding to spread /ɪ/
      if (pair === 'oi' || pair === 'oy') {
        const cOi = getCustomEnglishPhoneme(pair);
        if (cOi) {
          out.push({ ...cOi });
        } else {
          out.push({ openness: 0.56, spread: -0.24, roundness: 0.90, tongueLift: 0.02, tongueCurl: 0, tongueBlade: 0.08, tongueProtrusion: 0, lipPress: 0, weight: 0.84 });
          out.push({ openness: 0.36, spread: 0.34, roundness: 0.0, tongueLift: 0.14, tongueCurl: 0, tongueBlade: 0.72, tongueProtrusion: 0, lipPress: 0, weight: 0.52 });
        }
        i += 2;
        continue;
      }
      // Dynamic diphthong "ou" / "ow" when medial or stressed /aʊ/ vs final /oʊ/
      if (pair === 'ou' || pair === 'ow') {
        if (pair === 'ow' && i + 2 === lower.length && lower.length >= 4 && !'hnc'.includes(lower[i - 1] ?? '')) {
          // -ow word endings like show/grow/flow/slow/yellow/window/tomorrow -> crisp forward-O
          const cOw = getCustomEnglishPhoneme('oa') ?? getCustomEnglishPhoneme('ow');
          out.push(cOw ? { ...cOw } : { openness: 0.52, spread: -0.25, roundness: 0.94, tongueLift: 0.02, tongueCurl: 0, tongueBlade: 0.08, tongueProtrusion: 0, lipPress: 0, weight: 1.32 });
        } else {
          // /aʊ/ diphthong (now/how/out/down/house/sound): open /a/ -> protruding forward-O /ʊ/
          const cOu = getCustomEnglishPhoneme(pair);
          if (cOu) {
            out.push({ ...cOu });
          } else {
            out.push({ openness: 0.76, spread: 0.02, roundness: 0.14, tongueLift: 0.02, tongueCurl: 0, tongueBlade: 0.06, tongueProtrusion: 0, lipPress: 0, weight: 0.68 });
            out.push({ openness: 0.40, spread: -0.26, roundness: 0.94, tongueLift: 0.02, tongueCurl: 0, tongueBlade: 0.08, tongueProtrusion: 0, lipPress: 0, weight: 0.72 });
          }
        }
        i += 2;
        continue;
      }
      const match = DIGRAPH_RULES.find(([key]) => key === pair);
      if (match) {
        out.push({ ...resolveEnglishPhoneme(pair, match[1]) });
        i += 2;
        continue;
      }
    }

    const ch = lower[i];
    const nextCh = i + 1 < lower.length ? lower[i + 1] : '';
    // Absorb breathy pre-vocalic 'h' (e.g. "hello", "hi", "happy") so the mouth anticipates the vowel shape directly
    if (ch === 'h' && 'aeiouy'.includes(nextCh)) {
      i++;
      continue;
    }
    // Soft c before e/i/y sounds like s; hard c sounds like k
    if (ch === 'c' && 'eiy'.includes(nextCh)) {
      out.push({ ...resolveEnglishPhoneme('s', SINGLE_RULES.s) });
      i++;
      continue;
    }
    if (ch === 'g' && 'eiy'.includes(nextCh)) {
      out.push({ ...resolveEnglishPhoneme('j', SINGLE_RULES.j) });
      i++;
      continue;
    }

    const single = SINGLE_RULES[ch];
    if (single) {
      out.push({ ...resolveEnglishPhoneme(ch, single) });
    } else if (/\d/.test(ch)) {
      out.push({
        openness: 0.5,
        spread: 0.1,
        roundness: 0.2,
        tongueLift: 0.36,
        lipPress: 0,
        weight: 1.0,
      });
    }
    i++;
  }

  const consolidated = consolidateKeyVisemes(out);
  if (consolidated.length === 0) {
    consolidated.push({
      openness: 0.45,
      spread: 0.05,
      roundness: 0.1,
      tongueLift: 0.18,
      lipPress: 0,
      weight: 1.0,
    });
  }
  return consolidated;
}

export const DIGRAPH_RULE_MAP = new Map<string, PhonemeViseme>(DIGRAPH_RULES);

export const DICT_RULE_KEY_MAP = new WeakMap<PhonemeViseme, string>();
for (const [k, v] of DIGRAPH_RULES) {
  DICT_RULE_KEY_MAP.set(v, k);
}
for (const [k, v] of Object.entries(SINGLE_RULES)) {
  DICT_RULE_KEY_MAP.set(v, k);
}

export const R_TH = DIGRAPH_RULE_MAP.get('th')!;

export const R_SH = DIGRAPH_RULE_MAP.get('sh')!;

export const R_CH = DIGRAPH_RULE_MAP.get('ch')!;

export const R_NG = DIGRAPH_RULE_MAP.get('ng')!;

export const R_OO = DIGRAPH_RULE_MAP.get('oo')!;

export const R_EE = DIGRAPH_RULE_MAP.get('ee')!;

export const R_AI = DIGRAPH_RULE_MAP.get('ai')!;

export const R_AU = DIGRAPH_RULE_MAP.get('au')!;

export const R_OA = DIGRAPH_RULE_MAP.get('oa')!;

export const R_ER = DIGRAPH_RULE_MAP.get('er')!;

export const R_AR = DIGRAPH_RULE_MAP.get('ar')!;

export const R_EW = DIGRAPH_RULE_MAP.get('ew')!;

export const R_OR = DIGRAPH_RULE_MAP.get('or')!;

export const R_AW = DIGRAPH_RULE_MAP.get('aw')!;

export const R_AU_OPEN: PhonemeViseme = { openness: 0.76, spread: 0.02, roundness: 0.14, tongueLift: 0.02, tongueCurl: 0, tongueBlade: 0.06, tongueProtrusion: 0, lipPress: 0, weight: 0.68 };

export const R_AU_PUCK: PhonemeViseme = { openness: 0.38, spread: -0.26, roundness: 0.94, tongueLift: 0.02, tongueCurl: 0, tongueBlade: 0.08, tongueProtrusion: 0, lipPress: 0, weight: 0.72 };

export const R_OI_O: PhonemeViseme = { openness: 0.56, spread: -0.24, roundness: 0.90, tongueLift: 0.02, tongueCurl: 0, tongueBlade: 0.08, tongueProtrusion: 0, lipPress: 0, weight: 0.84 };

export const R_OI_I: PhonemeViseme = { openness: 0.36, spread: 0.34, roundness: 0.0, tongueLift: 0.14, tongueCurl: 0, tongueBlade: 0.72, tongueProtrusion: 0, lipPress: 0, weight: 0.52 };

DICT_RULE_KEY_MAP.set(R_AU_OPEN, 'ou');
DICT_RULE_KEY_MAP.set(R_AU_PUCK, 'ou');
DICT_RULE_KEY_MAP.set(R_OI_O, 'oi');
DICT_RULE_KEY_MAP.set(R_OI_I, 'oi');

export const ENGLISH_PRONUNCIATION_DICT = new Map<string, PhonemeViseme[]>([
  ['one', [SINGLE_RULES.w, SINGLE_RULES.u, SINGLE_RULES.n]],
  ['two', [SINGLE_RULES.t, R_OO]],
  ['do', [SINGLE_RULES.d, R_OO]],
  ['to', [SINGLE_RULES.t, R_OO]],
  ['too', [SINGLE_RULES.t, R_OO]],
  ['you', [SINGLE_RULES.y, R_OO]],
  ['your', [SINGLE_RULES.y, R_OR]],
  ['are', [R_AR]],
  ['was', [SINGLE_RULES.w, SINGLE_RULES.o, SINGLE_RULES.z]],
  ['were', [SINGLE_RULES.w, R_ER]],
  ['what', [SINGLE_RULES.w, SINGLE_RULES.o, SINGLE_RULES.t]],
  ['where', [SINGLE_RULES.w, SINGLE_RULES.e, SINGLE_RULES.r]],
  ['when', [SINGLE_RULES.w, SINGLE_RULES.e, SINGLE_RULES.n]],
  ['who', [SINGLE_RULES.h, R_OO]],
  ['whose', [SINGLE_RULES.h, R_OO, SINGLE_RULES.z]],
  ['whom', [SINGLE_RULES.h, R_OO, SINGLE_RULES.m]],
  ['why', [SINGLE_RULES.w, SINGLE_RULES.a, SINGLE_RULES.i]],
  ['how', [SINGLE_RULES.h, R_AU_OPEN, R_AU_PUCK]],
  ['now', [SINGLE_RULES.n, R_AU_OPEN, R_AU_PUCK]],
  ['wow', [SINGLE_RULES.w, R_AU_OPEN, R_AU_PUCK]],
  ['down', [SINGLE_RULES.d, R_AU_OPEN, R_AU_PUCK, SINGLE_RULES.n]],
  ['town', [SINGLE_RULES.t, R_AU_OPEN, R_AU_PUCK, SINGLE_RULES.n]],
  ['go', [SINGLE_RULES.g, R_OA]],
  ['no', [SINGLE_RULES.n, R_OA]],
  ['so', [SINGLE_RULES.s, R_OA]],
  ['oh', [R_OA]],
  ['ok', [R_OA, SINGLE_RULES.k, R_AI]],
  ['show', [R_SH, R_OA]],
  ['grow', [SINGLE_RULES.g, SINGLE_RULES.r, R_OA]],
  ['flow', [SINGLE_RULES.f, SINGLE_RULES.l, R_OA]],
  ['slow', [SINGLE_RULES.s, SINGLE_RULES.l, R_OA]],
  ['snow', [SINGLE_RULES.s, SINGLE_RULES.n, R_OA]],
  ['blow', [SINGLE_RULES.b, SINGLE_RULES.l, R_OA]],
  ['low', [SINGLE_RULES.l, R_OA]],
  ['for', [SINGLE_RULES.f, R_OR]],
  ['or', [R_OR]],
  ['more', [SINGLE_RULES.m, R_OR]],
  ['door', [SINGLE_RULES.d, R_OR]],
  ['floor', [SINGLE_RULES.f, SINGLE_RULES.l, R_OR]],
  ['four', [SINGLE_RULES.f, R_OR]],
  ['only', [R_OA, SINGLE_RULES.n, SINGLE_RULES.l, SINGLE_RULES.i]],
  ['open', [R_OA, SINGLE_RULES.p, SINGLE_RULES.e, SINGLE_RULES.n]],
  ['over', [R_OA, SINGLE_RULES.v, R_ER]],
  ['home', [SINGLE_RULES.h, R_OA, SINGLE_RULES.m]],
  ['phone', [SINGLE_RULES.f, R_OA, SINGLE_RULES.n]],
  ['hope', [SINGLE_RULES.h, R_OA, SINGLE_RULES.p]],
  ['hold', [SINGLE_RULES.h, R_OA, SINGLE_RULES.l, SINGLE_RULES.d]],
  ['old', [R_OA, SINGLE_RULES.l, SINGLE_RULES.d]],
  ['cold', [SINGLE_RULES.k, R_OA, SINGLE_RULES.l, SINGLE_RULES.d]],
  ['gold', [SINGLE_RULES.g, R_OA, SINGLE_RULES.l, SINGLE_RULES.d]],
  ['cool', [SINGLE_RULES.k, R_OO, SINGLE_RULES.l]],
  ['room', [SINGLE_RULES.r, R_OO, SINGLE_RULES.m]],
  ['soon', [SINGLE_RULES.s, R_OO, SINGLE_RULES.n]],
  ['food', [SINGLE_RULES.f, R_OO, SINGLE_RULES.d]],
  ['moon', [SINGLE_RULES.m, R_OO, SINGLE_RULES.n]],
  ['choose', [R_CH, R_OO, SINGLE_RULES.z]],
  ['lose', [SINGLE_RULES.l, R_OO, SINGLE_RULES.z]],
  ['prove', [SINGLE_RULES.p, SINGLE_RULES.r, R_OO, SINGLE_RULES.v]],
  ['blue', [SINGLE_RULES.b, SINGLE_RULES.l, R_OO]],
  ['true', [SINGLE_RULES.t, SINGLE_RULES.r, R_OO]],
  ['new', [SINGLE_RULES.n, SINGLE_RULES.y, R_EW]],
  ['news', [SINGLE_RULES.n, SINGLE_RULES.y, R_EW, SINGLE_RULES.z]],
  ['few', [SINGLE_RULES.f, SINGLE_RULES.y, R_EW]],
  ['view', [SINGLE_RULES.v, SINGLE_RULES.y, R_EW]],
  ['fruit', [SINGLE_RULES.f, SINGLE_RULES.r, R_OO, SINGLE_RULES.t]],
  ['juice', [SINGLE_RULES.j, R_OO, SINGLE_RULES.s]],
  ['suit', [SINGLE_RULES.s, R_OO, SINGLE_RULES.t]],
  ['cute', [SINGLE_RULES.k, SINGLE_RULES.y, R_OO, SINGLE_RULES.t]],
  ['use', [SINGLE_RULES.y, R_OO, SINGLE_RULES.z]],
  ['music', [SINGLE_RULES.m, SINGLE_RULES.y, R_OO, SINGLE_RULES.z, SINGLE_RULES.i, SINGLE_RULES.k]],
  ['future', [SINGLE_RULES.f, SINGLE_RULES.y, R_OO, R_CH, R_ER]],
  ['boy', [SINGLE_RULES.b, R_OI_O, R_OI_I]],
  ['toy', [SINGLE_RULES.t, R_OI_O, R_OI_I]],
  ['joy', [SINGLE_RULES.j, R_OI_O, R_OI_I]],
  ['oil', [R_OI_O, R_OI_I, SINGLE_RULES.l]],
  ['point', [SINGLE_RULES.p, R_OI_O, R_OI_I, SINGLE_RULES.n, SINGLE_RULES.t]],
  ['join', [SINGLE_RULES.j, R_OI_O, R_OI_I, SINGLE_RULES.n]],
  ['enjoy', [SINGLE_RULES.e, SINGLE_RULES.n, SINGLE_RULES.j, R_OI_O, R_OI_I]],
  ['choice', [R_CH, R_OI_O, R_OI_I, SINGLE_RULES.s]],
  ['noise', [SINGLE_RULES.n, R_OI_O, R_OI_I, SINGLE_RULES.z]],
  ['the', [R_TH, SINGLE_RULES.e]],
  ['they', [R_TH, R_AI]],
  ['there', [R_TH, SINGLE_RULES.e, SINGLE_RULES.r]],
  ['their', [R_TH, SINGLE_RULES.e, SINGLE_RULES.r]],
  ['have', [SINGLE_RULES.a, SINGLE_RULES.v]],
  ['love', [SINGLE_RULES.l, SINGLE_RULES.u, SINGLE_RULES.v]],
  ['come', [SINGLE_RULES.k, SINGLE_RULES.u, SINGLE_RULES.m]],
  ['some', [SINGLE_RULES.s, SINGLE_RULES.u, SINGLE_RULES.m]],
  ['done', [SINGLE_RULES.d, SINGLE_RULES.u, SINGLE_RULES.n]],
  ['give', [SINGLE_RULES.g, SINGLE_RULES.i, SINGLE_RULES.v]],
  ['live', [SINGLE_RULES.l, SINGLE_RULES.i, SINGLE_RULES.v]],
  ['move', [SINGLE_RULES.m, R_OO, SINGLE_RULES.v]],
  ['though', [R_TH, R_OA]],
  ['thought', [R_TH, R_AW, SINGLE_RULES.t]],
  ['bought', [SINGLE_RULES.b, R_AW, SINGLE_RULES.t]],
  ['brought', [SINGLE_RULES.b, SINGLE_RULES.r, R_AW, SINGLE_RULES.t]],
  ['caught', [SINGLE_RULES.k, R_AW, SINGLE_RULES.t]],
  ['taught', [SINGLE_RULES.t, R_AW, SINGLE_RULES.t]],
  ['through', [R_TH, SINGLE_RULES.r, R_OO]],
  ['enough', [SINGLE_RULES.i, SINGLE_RULES.n, SINGLE_RULES.u, SINGLE_RULES.f]],
  ['water', [SINGLE_RULES.w, R_AU, SINGLE_RULES.t, R_ER]],
  ['watch', [SINGLE_RULES.w, R_AW, R_CH]],
  ['wash', [SINGLE_RULES.w, R_AW, R_SH]],
  ['warm', [SINGLE_RULES.w, R_OR, SINGLE_RULES.m]],
  ['walk', [SINGLE_RULES.w, R_AW, SINGLE_RULES.k]],
  ['talk', [SINGLE_RULES.t, R_AW, SINGLE_RULES.k]],
  ['all', [R_AW, SINGLE_RULES.l]],
  ['call', [SINGLE_RULES.k, R_AW, SINGLE_RULES.l]],
  ['fall', [SINGLE_RULES.f, R_AW, SINGLE_RULES.l]],
  ['small', [SINGLE_RULES.s, SINGLE_RULES.m, R_AW, SINGLE_RULES.l]],
  ['people', [SINGLE_RULES.p, R_EE, SINGLE_RULES.p, SINGLE_RULES.l]],
  ['said', [SINGLE_RULES.s, SINGLE_RULES.e, SINGLE_RULES.d]],
  ['says', [SINGLE_RULES.s, SINGLE_RULES.e, SINGLE_RULES.z]],
  ['because', [SINGLE_RULES.b, SINGLE_RULES.i, SINGLE_RULES.k, SINGLE_RULES.o, SINGLE_RULES.z]],
  ['friend', [SINGLE_RULES.f, SINGLE_RULES.r, SINGLE_RULES.e, SINGLE_RULES.n, SINGLE_RULES.d]],
  ['business', [SINGLE_RULES.b, SINGLE_RULES.i, SINGLE_RULES.z, SINGLE_RULES.n, SINGLE_RULES.s]],
  ['answer', [SINGLE_RULES.a, SINGLE_RULES.n, SINGLE_RULES.s, R_ER]],
  ['laugh', [SINGLE_RULES.l, SINGLE_RULES.a, SINGLE_RULES.f]],
  ['rough', [SINGLE_RULES.r, SINGLE_RULES.u, SINGLE_RULES.f]],
  ['tough', [SINGLE_RULES.t, SINGLE_RULES.u, SINGLE_RULES.f]],
  ['heart', [SINGLE_RULES.h, R_AR, SINGLE_RULES.t]],
  ['shoe', [R_SH, R_OO]],
  ['stew', [SINGLE_RULES.s, SINGLE_RULES.t, R_EW]],
  ['hello', [SINGLE_RULES.e, SINGLE_RULES.l, R_OA]],
  ['yellow', [SINGLE_RULES.y, SINGLE_RULES.e, SINGLE_RULES.l, R_OA]],
  ['tomorrow', [SINGLE_RULES.t, SINGLE_RULES.u, SINGLE_RULES.m, R_OR, R_OA]],
  ['follow', [SINGLE_RULES.f, SINGLE_RULES.o, SINGLE_RULES.l, R_OA]],
  ['window', [SINGLE_RULES.w, SINGLE_RULES.i, SINGLE_RULES.n, SINGLE_RULES.d, R_OA]],
  ['world', [SINGLE_RULES.w, R_ER, SINGLE_RULES.l, SINGLE_RULES.d]],
  ['voice', [SINGLE_RULES.v, R_OI_O, R_OI_I, SINGLE_RULES.s]],
  ['video', [SINGLE_RULES.v, SINGLE_RULES.i, SINGLE_RULES.d, SINGLE_RULES.i, R_OA]],
  ['audio', [R_AU, SINGLE_RULES.d, SINGLE_RULES.i, R_OA]],
  ['photo', [SINGLE_RULES.f, R_OA, SINGLE_RULES.t, R_OA]],
  ['robot', [SINGLE_RULES.r, R_OA, SINGLE_RULES.b, SINGLE_RULES.o, SINGLE_RULES.t]],
  ['know', [SINGLE_RULES.n, R_OA]],
  ['think', [R_TH, SINGLE_RULES.i, R_NG, SINGLE_RULES.k]],
  ['right', [SINGLE_RULES.r, SINGLE_RULES.a, SINGLE_RULES.i, SINGLE_RULES.t]],
  ['could', [SINGLE_RULES.k, SINGLE_RULES.u, SINGLE_RULES.d]],
  ['would', [SINGLE_RULES.w, SINGLE_RULES.u, SINGLE_RULES.d]],
  ['should', [R_SH, SINGLE_RULES.u, SINGLE_RULES.d]],
  ['about', [SINGLE_RULES.e, SINGLE_RULES.b, R_AU_OPEN, R_AU_PUCK, SINGLE_RULES.t]],
  ['around', [SINGLE_RULES.e, SINGLE_RULES.r, R_AU_OPEN, R_AU_PUCK, SINGLE_RULES.n, SINGLE_RULES.d]],
  ['found', [SINGLE_RULES.f, R_AU_OPEN, R_AU_PUCK, SINGLE_RULES.n, SINGLE_RULES.d]],
  ['sound', [SINGLE_RULES.s, R_AU_OPEN, R_AU_PUCK, SINGLE_RULES.n, SINGLE_RULES.d]],
  ['round', [SINGLE_RULES.r, R_AU_OPEN, R_AU_PUCK, SINGLE_RULES.n, SINGLE_RULES.d]],
  ['house', [SINGLE_RULES.h, R_AU_OPEN, R_AU_PUCK, SINGLE_RULES.s]],
  ['cloud', [SINGLE_RULES.k, SINGLE_RULES.l, R_AU_OPEN, R_AU_PUCK, SINGLE_RULES.d]],
  ['our', [R_AU_OPEN, R_AU_PUCK, R_ER]],
  ['out', [R_AU_OPEN, R_AU_PUCK, SINGLE_RULES.t]],
  ['power', [SINGLE_RULES.p, R_AU_OPEN, R_AU_PUCK, R_ER]],
  ['flower', [SINGLE_RULES.f, SINGLE_RULES.l, R_AU_OPEN, R_AU_PUCK, R_ER]],
  ['word', [SINGLE_RULES.w, R_ER, SINGLE_RULES.d]],
  ['work', [SINGLE_RULES.w, R_ER, SINGLE_RULES.k]],
  ['first', [SINGLE_RULES.f, R_ER, SINGLE_RULES.s, SINGLE_RULES.t]],
  ['great', [SINGLE_RULES.g, SINGLE_RULES.r, R_AI, SINGLE_RULES.t]],
  ['time', [SINGLE_RULES.t, SINGLE_RULES.a, SINGLE_RULES.i, SINGLE_RULES.m]],
  ['good', [SINGLE_RULES.g, SINGLE_RULES.u, SINGLE_RULES.d]],
  ['look', [SINGLE_RULES.l, SINGLE_RULES.u, SINGLE_RULES.k]],
  ['book', [SINGLE_RULES.b, SINGLE_RULES.u, SINGLE_RULES.k]],
  ['put', [SINGLE_RULES.p, SINGLE_RULES.u, SINGLE_RULES.t]],
  ['push', [SINGLE_RULES.p, SINGLE_RULES.u, R_SH]],
  ['full', [SINGLE_RULES.f, SINGLE_RULES.u, SINGLE_RULES.l]],
  ['want', [SINGLE_RULES.w, SINGLE_RULES.o, SINGLE_RULES.n, SINGLE_RULES.t]],
  ['eyes', [SINGLE_RULES.a, SINGLE_RULES.i, SINGLE_RULES.z]],
  ['mouth', [SINGLE_RULES.m, R_AU_OPEN, R_AU_PUCK, R_TH]],
  ['teeth', [SINGLE_RULES.t, R_EE, R_TH]],
  ['tongue', [SINGLE_RULES.t, SINGLE_RULES.u, R_NG]],
  ['please', [SINGLE_RULES.p, SINGLE_RULES.l, R_EE, SINGLE_RULES.z]],
  ['thank', [R_TH, SINGLE_RULES.a, R_NG, SINGLE_RULES.k]],
  ['thanks', [R_TH, SINGLE_RULES.a, R_NG, SINGLE_RULES.k, SINGLE_RULES.s]],
  ['sorry', [SINGLE_RULES.s, SINGLE_RULES.o, SINGLE_RULES.r, SINGLE_RULES.i]],
  ['story', [SINGLE_RULES.s, SINGLE_RULES.t, R_OR, SINGLE_RULES.i]],
  ['short', [R_SH, R_OR, SINGLE_RULES.t]],
  ['welcome', [SINGLE_RULES.w, SINGLE_RULES.e, SINGLE_RULES.l, SINGLE_RULES.k, SINGLE_RULES.u, SINGLE_RULES.m]],
  ['morning', [SINGLE_RULES.m, R_OR, SINGLE_RULES.n, SINGLE_RULES.i, R_NG]],
  ['night', [SINGLE_RULES.n, SINGLE_RULES.a, SINGLE_RULES.i, SINGLE_RULES.t]],
  ['very', [SINGLE_RULES.v, SINGLE_RULES.e, SINGLE_RULES.r, SINGLE_RULES.i]],
  ['much', [SINGLE_RULES.m, SINGLE_RULES.u, R_CH]],
  ['really', [SINGLE_RULES.r, R_EE, SINGLE_RULES.l, SINGLE_RULES.i]],
  ['actually', [SINGLE_RULES.a, SINGLE_RULES.k, R_CH, SINGLE_RULES.u, SINGLE_RULES.l, SINGLE_RULES.i]],
  ['today', [SINGLE_RULES.t, SINGLE_RULES.u, SINGLE_RULES.d, R_AI]],
  ['always', [R_AU, SINGLE_RULES.l, SINGLE_RULES.w, R_AI, SINGLE_RULES.z]],
  ['never', [SINGLE_RULES.n, SINGLE_RULES.e, SINGLE_RULES.v, R_ER]],
  ['everyone', [SINGLE_RULES.e, SINGLE_RULES.v, SINGLE_RULES.r, SINGLE_RULES.i, SINGLE_RULES.w, SINGLE_RULES.u, SINGLE_RULES.n]],
  ['something', [SINGLE_RULES.s, SINGLE_RULES.u, SINGLE_RULES.m, R_TH, SINGLE_RULES.i, R_NG]],
  ['nothing', [SINGLE_RULES.n, SINGLE_RULES.u, R_TH, SINGLE_RULES.i, R_NG]],
]);

export const UNSTRESSED_EN_FUNCTION_WORDS = new Set([
  'the',
  'a',
  'an',
  'to',
  'of',
  'in',
  'on',
  'at',
  'is',
  'am',
  'are',
  'was',
  'were',
  'be',
  'been',
  'it',
  'its',
  'and',
  'or',
  'but',
  'for',
  'by',
  'as',
  'with',
  'this',
  'that',
  'from',
  'into',
  'per',
  'via',
  'than',
  'has',
  'had',
  'did',
  'does',
  'your',
  'their',
  'our',
  'my',
  'his',
  'her',
  'him',
  'us',
  'me',
  'we',
  'he',
  'she',
]);
