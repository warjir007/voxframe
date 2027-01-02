import { applyLipDynamics } from './lipDynamics';
// Split from phonemeVisemes.ts (behaviour-preserving modularization): timeline responsibility.
import { PhonemeViseme, SpeechPlaybackTracker, SpeechVisemeSchedule, TongueArticulation, WordVisemeEntry } from './types';
import { ALVEOLAR_TAIL_N, MANDARIN_INITIAL_RULES, MEDIAL_I, MEDIAL_U, MEDIAL_V, NEUTRAL_CJK_PARTICLES, VELAR_TAIL_NG, buildCjkPinyinOverrides, isCjkChar } from './mandarin';
import { UNSTRESSED_EN_FUNCTION_WORDS, wordToVisemes } from './english';
import { _emptyPhVis, _visScratch, _visScratchA, _visScratchB, _visScratchCorner, _visScratchJaw, _visScratchLip, _visScratchRound, _visScratchTongue, _visScratchTongueBlade, _visScratchTongueBody, computePhonemeSoundSensitivity, computeWordSoundGain, interpArticulationInto, quintic01, resolveTeethGap, resolveTongueBack, smooth01 } from './core';
import { clearActiveSpeechPhonemeEdgeAnchors, getCustomMandarinPhoneme, resolveMandarinPhoneme, setActiveSpeechPhonemeEdgeAnchors } from './customLibrary';
import { PrecomputedAudioTimeline, VISUAL_AUDIO_LEAD_SEC, VisemeState, applyDynamicSensitivityCurve, applyHorizontalRoundness, applyHorizontalSpread, createEmptyVisemeState } from '../audioFeatures';
import { REST_TONGUE, cloneTongue, copyTongueInto, deriveTongue, writeDerivedTongueInto } from './tongueModel';
import { findSyllableSegments } from './syllableAlign';
import { getParamValue } from '../../../core/params/tuningStore';

export function pinyinToVisemes(pinyin: string): PhonemeViseme[] {
  let initial = '';
  let final = pinyin;

  for (const cand of ['zh', 'ch', 'sh']) {
    if (pinyin.startsWith(cand)) {
      initial = cand;
      final = pinyin.slice(2);
      break;
    }
  }
  if (!initial && pinyin.length > 1) {
    const first = pinyin[0];
    if (MANDARIN_INITIAL_RULES[first]) {
      initial = first;
      final = pinyin.slice(1);
    }
  }

  // Handle j/q/x/y + u* -> ü (v), and l/n + ue/ve -> üe (ve)
  const isPalatalRounded =
    (initial === 'j' || initial === 'q' || initial === 'x' || initial === 'y') &&
    final.startsWith('u');
  if (isPalatalRounded) {
    final = 'v' + final.slice(1);
  } else if ((initial === 'l' || initial === 'n') && final === 'ue') {
    final = 've';
  }

  const isRetroflexCarrier = ['zh', 'ch', 'sh', 'r'].includes(initial);
  const isDentalCarrier = ['z', 'c', 's'].includes(initial);
  const isLabialCarrier = ['b', 'p', 'm', 'f'].includes(initial);
  const hasRoundedFollow =
    final.startsWith('u') ||
    final.startsWith('v') ||
    final === 'o' ||
    final === 'ong' ||
    final === 'ao' ||
    final === 'ou';
  // Spread anticipation: i/ei/ai/ie-type finals pull corners out early
  // (not after retroflex/dental carriers whose i is an apical vowel).
  const hasSpreadFollow =
    !isRetroflexCarrier &&
    !isDentalCarrier &&
    (final === 'i' || final.startsWith('ie') || final === 'ei' || final === 'ai' ||
      final === 'in' || final === 'ing' || final.startsWith('ian'));

  const seq: PhonemeViseme[] = [];
  // Coarticulatory anticipatory rounding: when the upcoming final is rounded (O/U/ü, e.g. "不/多/国"),
  // non-labial onsets smoothly begin gathering lips forward early while preserving tongue contact & crisp M/B/P/F seals.
  if (initial && MANDARIN_INITIAL_RULES[initial]) {
    const baseInitial = resolveMandarinPhoneme(initial, MANDARIN_INITIAL_RULES[initial]);
    if (baseInitial.isCustom) {
      seq.push({ ...baseInitial });
    } else if (initial === 'w') {
      if (final === 'o') {
        seq.push({ ...resolveMandarinPhoneme('w', MEDIAL_U), openness: 0.42, teethGap: 0.36, spread: -0.58, roundness: 0.92, weight: 0.30 });
      } else if (final !== 'u') {
        seq.push({ ...resolveMandarinPhoneme('w', MEDIAL_U) });
      }
    } else if (initial === 'y' && (final.startsWith('v') || final === 'i' || final === 'in' || final === 'ing')) {
      // y + u* spells zero-initial ü directly; y + i* spells zero-initial [i] directly without double beat
    } else if (isPalatalRounded) {
      // j/q/x before ü: keep palatal blade arch crisp while gathering lips forward into ü
      seq.push({ ...baseInitial, spread: -0.42, roundness: 0.62 });
    } else if (hasRoundedFollow && isLabialCarrier) {
      // Closure priority: b/p/m/f keep full seal/tuck and openness; they may
      // only inherit rounding, never be opened by the following vowel.
      seq.push({ ...baseInitial, spread: Math.min(baseInitial.spread, -0.15), roundness: 0.35 });
    } else if (hasRoundedFollow) {
      // Anticipatory rounding before u/uo/o/ong/ou/ao (e.g. 书 shu, 读 du, 国)
      seq.push({
        ...baseInitial,
        spread: isRetroflexCarrier ? -0.40 : -0.36,
        roundness: isRetroflexCarrier ? 0.72 : 0.64,
      });
    } else if (hasSpreadFollow && !isLabialCarrier) {
      seq.push({
        ...baseInitial,
        spread: Math.max(baseInitial.spread, 0.45),
        roundness: 0.0,
      });
    } else {
      seq.push({ ...baseInitial });
    }
  }

  // Extract coda (-ng or -n)
  let coda: 'ng' | 'n' | null = null;
  let core = final;
  if (core.endsWith('ng') && core.length > 2) {
    coda = 'ng';
    core = core.slice(0, -2);
  } else if (core.endsWith('n') && core.length > 1) {
    coda = 'n';
    core = core.slice(0, -1);
  }

  // Handle medials (i-, u-, v-/ü-) before another vowel
  let hasMedialIorV = false;
  let hasMedialU = initial === 'w' && final !== 'u' && final !== 'o';
  if (core.length >= 2) {
    if (core[0] === 'i' && core !== 'iu') {
      const mI = resolveMandarinPhoneme('i', MEDIAL_I);
      seq.push({ ...mI });
      core = core.slice(1);
      hasMedialIorV = true;
    } else if (core[0] === 'u' && core !== 'ui') {
      const mU = resolveMandarinPhoneme('u', MEDIAL_U);
      const uMedialRound = core === 'uo' ? 0.88 : 0.84;
      seq.push(
        mU.isCustom
          ? { ...mU }
          : isRetroflexCarrier
            ? { ...mU, roundness: uMedialRound, tongueLift: 0.62, tongueCurl: 0.72, tongueBlade: 0.16 }
            : { ...mU, roundness: uMedialRound }
      );
      core = core.slice(1);
      hasMedialU = true;
    } else if (core[0] === 'v' && core.length > 1) {
      const mV = resolveMandarinPhoneme('ü', MEDIAL_V);
      seq.push({ ...mV });
      core = core.slice(1);
      hasMedialIorV = true;
    }
  }

  const wScale = coda ? 0.8 : 1.0;

  switch (core) {
    case 'a': {
      const customA = getCustomMandarinPhoneme('a');
      if (customA) {
        seq.push({ ...customA });
      } else if (coda === 'n' && hasMedialIorV) {
        // -ian / -üan: fronted [ɛ] between E and A
        seq.push({ openness: 0.62, teethGap: 0.52, spread: 0.38, roundness: 0.0, tongueLift: 0.08, tongueCurl: 0, tongueBlade: 0.34, tongueProtrusion: 0, tongueBack: 0.05, lipPress: 0.0, labiodental: 0, weight: 0.98 * wScale });
      } else {
        // A 啊: 1.0 / 0, wide open, visible tongue
        const baseA = resolveMandarinPhoneme('a', { openness: 0.90, teethGap: 0.85, spread: 0.10, roundness: 0.0, tongueLift: 0.0, tongueCurl: 0, tongueBlade: 0.04, tongueProtrusion: 0, tongueBack: 0, lipPress: 0.0, labiodental: 0, weight: 1.12 });
        seq.push({ ...baseA, weight: baseA.weight * wScale });
      }
      break;
    }
    case 'o':
      if (coda === 'ng') {
        // -ong / -iong: vertical oval rounded O
        const isIong = initial === 'y' || hasMedialIorV;
        const baseO = resolveMandarinPhoneme('o', { openness: 0.50, teethGap: 0.45, spread: -0.52, roundness: 0.90, tongueLift: 0.0, tongueCurl: 0, tongueBlade: isIong ? 0.14 : 0.04, tongueProtrusion: 0, tongueBack: 0.45, lipPress: 0.0, labiodental: 0, weight: 1.02 });
        seq.push(
          baseO.isCustom
            ? { ...baseO }
            : { ...baseO, tongueBlade: isIong ? Math.max(baseO.tongueBlade ?? 0, 0.14) : baseO.tongueBlade, weight: baseO.weight * wScale }
        );
      } else {
        // O 哦: 0.6 / -0.6, vertical oval, slight forward protrusion
        if (isLabialCarrier) {
          const mU = resolveMandarinPhoneme('u', MEDIAL_U);
          seq.push(mU.isCustom ? { ...mU } : { ...mU, openness: 0.32, teethGap: 0.26, spread: -0.55, roundness: 0.82, weight: 0.26 });
        }
        const baseO = resolveMandarinPhoneme('o', { openness: 0.50, teethGap: 0.45, spread: -0.52, roundness: 0.90, tongueLift: 0.0, tongueCurl: 0, tongueBlade: 0.04, tongueProtrusion: 0, tongueBack: 0.30, lipPress: 0.0, labiodental: 0, weight: 1.08 });
        seq.push(
          baseO.isCustom
            ? { ...baseO }
            : { ...baseO, weight: (isLabialCarrier ? Math.min(baseO.weight, 0.94) : baseO.weight) * wScale }
        );
      }
      break;
    case 'e': {
      const customE = getCustomMandarinPhoneme('e');
      if (customE) {
        seq.push({ ...customE });
      } else if (hasMedialIorV) {
        // ie / üe: E 诶 0.5 / 0.5
        const baseE = resolveMandarinPhoneme('e', { openness: 0.42, teethGap: 0.35, spread: 0.20, roundness: 0.0, tongueLift: 0.08, tongueCurl: 0, tongueBlade: 0.36, tongueProtrusion: 0, tongueBack: 0.20, lipPress: 0.0, labiodental: 0, weight: 0.98 });
        seq.push({ ...baseE, weight: baseE.weight * wScale });
      } else if (hasMedialU) {
        seq.push({ openness: 0.42, teethGap: 0.35, spread: 0.05, roundness: 0.28, tongueLift: 0.06, tongueCurl: 0, tongueBlade: 0.2, tongueProtrusion: 0, tongueBack: 0.35, lipPress: 0.0, labiodental: 0, weight: 0.92 * wScale });
      } else {
        // E 诶: 0.5 / 0.5, upper teeth visible
        const baseE = resolveMandarinPhoneme('e', { openness: 0.42, teethGap: 0.35, spread: 0.20, roundness: 0.0, tongueLift: 0.06, tongueCurl: 0, tongueBlade: 0.22, tongueProtrusion: 0, tongueBack: 0.25, lipPress: 0.0, labiodental: 0, weight: 1.0 });
        seq.push({ ...baseE, weight: baseE.weight * wScale });
      }
      break;
    }
    case 'i':
      if (isRetroflexCarrier && !coda) {
        // Apical vowel after zh/ch/sh/r: keep retroflex tongue, slight opening, NOT plain i
        seq.push({ ...resolveMandarinPhoneme('zhi_i', { openness: 0.24, teethGap: 0.12, spread: -0.16, roundness: 0.46, tongueLift: 0.85, tongueCurl: 0.90, tongueBlade: 0.16, tongueProtrusion: 0, tongueBack: 0.15, lipPress: 0.0, labiodental: 0, weight: 0.96 }) });
      } else if (isDentalCarrier && !coda) {
        // Apical vowel after z/c/s: keep dental tongue position, slight opening
        seq.push({ ...resolveMandarinPhoneme('zi_i', { openness: 0.16, teethGap: 0.06, spread: 0.45, roundness: 0.0, tongueLift: 0.15, tongueCurl: 0, tongueBlade: 0.32, tongueProtrusion: 0, tongueBack: 0, lipPress: 0.0, labiodental: 0, weight: 0.96 }) });
      } else {
        // I 衣: 0.2 / 1.0, corners pulled back, upper & lower teeth close
        const baseI = resolveMandarinPhoneme('i', { openness: 0.18, teethGap: 0.10, spread: 0.85, roundness: 0.0, tongueLift: 0.10, tongueCurl: 0, tongueBlade: 0.8, tongueProtrusion: 0, tongueBack: 0, lipPress: 0.0, labiodental: 0, weight: 1.0 });
        seq.push(baseI.isCustom ? { ...baseI } : { ...baseI, weight: baseI.weight * wScale });
      }
      break;
    case 'u': {
      const customU = getCustomMandarinPhoneme('u');
      if (customU) {
        seq.push({ ...customU });
      } else if (coda === 'n') {
        // un = uen: u -> e slide, then -n coda appended below
        seq.push({ openness: 0.20, teethGap: 0.18, spread: -0.70, roundness: 0.95, tongueLift: 0.02, tongueCurl: isRetroflexCarrier ? 0.45 : 0, tongueBlade: 0.08, tongueProtrusion: 0, tongueBack: 0.8, lipPress: 0.0, labiodental: 0, weight: 0.42 });
        seq.push({ openness: 0.36, teethGap: 0.30, spread: 0.05, roundness: 0.25, tongueLift: 0.30, tongueCurl: isRetroflexCarrier ? 0.2 : 0, tongueBlade: 0.12, tongueProtrusion: 0, tongueBack: 0.35, lipPress: 0.0, labiodental: 0, weight: 0.40 });
      } else {
        // U 呜: 0.25 / -1.0, small round mouth, lips pursed forward
        const baseU = resolveMandarinPhoneme('u', { openness: 0.20, teethGap: 0.18, spread: -0.70, roundness: 1.0, tongueLift: 0.02, tongueCurl: isRetroflexCarrier ? 0.35 : 0, tongueBlade: 0.08, tongueProtrusion: 0, tongueBack: 0.8, lipPress: 0.0, labiodental: 0, weight: 1.04 });
        seq.push({ ...baseU, tongueCurl: isRetroflexCarrier ? Math.max(baseU.tongueCurl ?? 0, 0.35) : baseU.tongueCurl, weight: baseU.weight * wScale });
      }
      break;
    }
    case 'v': {
      // ü 鱼: 0.25 / -1.0, tightest forward round mouth
      const baseV = resolveMandarinPhoneme('ü', { openness: 0.18, teethGap: 0.12, spread: -0.60, roundness: 0.95, tongueLift: 0.08, tongueCurl: 0, tongueBlade: 0.8, tongueProtrusion: 0, tongueBack: 0, lipPress: 0.0, labiodental: 0, weight: 1.04 });
      seq.push(baseV.isCustom ? { ...baseV } : { ...baseV, weight: baseV.weight * wScale });
      break;
    }
    case 'ai': {
      const customAi = getCustomMandarinPhoneme('ai');
      if (customAi) {
        seq.push({ ...customAi });
      } else {
        // Diphthong A -> I: primary onset stays ~68% then glides cleanly to I
        seq.push({ openness: 0.90, teethGap: 0.85, spread: 0.10, roundness: 0.0, tongueLift: 0.0, tongueCurl: 0, tongueBlade: 0.04, tongueProtrusion: 0, tongueBack: 0, lipPress: 0.0, weight: 0.72 });
        seq.push({ openness: 0.18, teethGap: 0.10, spread: 0.85, roundness: 0.0, tongueLift: 0.10, tongueCurl: 0, tongueBlade: 0.8, tongueProtrusion: 0, tongueBack: 0, lipPress: 0.0, weight: 0.36 });
      }
      break;
    }
    case 'ei': {
      const customEi = getCustomMandarinPhoneme('ei');
      if (customEi) {
        seq.push({ ...customEi });
      } else {
        if (hasMedialU) {
          seq.push({ openness: 0.36, teethGap: 0.30, spread: -0.45, roundness: 0.70, tongueLift: 0.06, tongueCurl: 0, tongueBlade: 0.36, tongueProtrusion: 0, tongueBack: 0.45, lipPress: 0.0, weight: 0.50 });
        } else {
          // Diphthong E -> I: primary E ~68%, glides to I
          seq.push({ openness: 0.42, teethGap: 0.35, spread: 0.20, roundness: 0.0, tongueLift: 0.08, tongueCurl: 0, tongueBlade: 0.44, tongueProtrusion: 0, tongueBack: 0.25, lipPress: 0.0, weight: 0.72 });
        }
        seq.push({ openness: 0.18, teethGap: 0.10, spread: 0.85, roundness: 0.0, tongueLift: 0.10, tongueCurl: 0, tongueBlade: 0.8, tongueProtrusion: 0, tongueBack: 0, lipPress: 0.0, weight: 0.36 });
      }
      break;
    }
    case 'ao': {
      const customAo = getCustomMandarinPhoneme('ao');
      if (customAo) {
        seq.push({ ...customAo });
      } else {
        // Diphthong A -> O: primary A ~68%, glides cleanly into rounded O tail
        seq.push({ openness: 0.90, teethGap: 0.85, spread: 0.10, roundness: 0.0, tongueLift: 0.0, tongueCurl: 0, tongueBlade: 0.04, tongueProtrusion: 0, tongueBack: 0, lipPress: 0.0, weight: 0.72 });
        seq.push({ openness: 0.50, teethGap: 0.45, spread: -0.52, roundness: 0.90, tongueLift: 0.0, tongueCurl: 0, tongueBlade: 0.06, tongueProtrusion: 0, tongueBack: 0.30, lipPress: 0.0, weight: 0.38 });
      }
      break;
    }
    case 'ou': {
      const customOu = getCustomMandarinPhoneme('ou');
      if (customOu) {
        seq.push({ ...customOu });
      } else {
        // Diphthong O -> U: primary O ~68%, glides smoothly into forward pursed U tail
        seq.push({ openness: 0.50, teethGap: 0.45, spread: -0.52, roundness: 0.90, tongueLift: 0.0, tongueCurl: 0, tongueBlade: 0.06, tongueProtrusion: 0, tongueBack: 0.30, lipPress: 0.0, weight: 0.72 });
        seq.push({ openness: 0.20, teethGap: 0.18, spread: -0.70, roundness: 1.0, tongueLift: 0.02, tongueCurl: 0, tongueBlade: 0.08, tongueProtrusion: 0, tongueBack: 0.8, lipPress: 0.0, weight: 0.38 });
      }
      break;
    }
    case 'iu': {
      const customIu = getCustomMandarinPhoneme('iu');
      if (customIu) {
        seq.push({ ...customIu });
      } else {
        // iu = iou: i -> o -> u three-stage slide
        seq.push({ openness: 0.18, teethGap: 0.10, spread: 0.85, roundness: 0.0, tongueLift: 0.10, tongueCurl: 0, tongueBlade: 0.8, tongueProtrusion: 0, tongueBack: 0, lipPress: 0.0, weight: 0.30 });
        seq.push({ openness: 0.45, teethGap: 0.40, spread: -0.45, roundness: 0.85, tongueLift: 0.02, tongueCurl: 0, tongueBlade: 0.10, tongueProtrusion: 0, tongueBack: 0.35, lipPress: 0.0, weight: 0.42 });
        seq.push({ openness: 0.20, teethGap: 0.18, spread: -0.70, roundness: 1.0, tongueLift: 0.02, tongueCurl: 0, tongueBlade: 0.08, tongueProtrusion: 0, tongueBack: 0.8, lipPress: 0.0, weight: 0.38 });
      }
      break;
    }
    case 'ui': {
      const customUi = getCustomMandarinPhoneme('ui');
      if (customUi) {
        seq.push({ ...customUi });
      } else {
        // ui = uei: u -> e -> i three-stage slide
        seq.push({ openness: 0.20, teethGap: 0.18, spread: -0.70, roundness: 0.95, tongueLift: 0.02, tongueCurl: isRetroflexCarrier ? 0.45 : 0, tongueBlade: 0.08, tongueProtrusion: 0, tongueBack: 0.8, lipPress: 0.0, weight: 0.36 });
        seq.push({ openness: 0.40, teethGap: 0.33, spread: 0.10, roundness: 0.25, tongueLift: 0.06, tongueCurl: isRetroflexCarrier ? 0.25 : 0, tongueBlade: 0.30, tongueProtrusion: 0, tongueBack: 0.30, lipPress: 0.0, weight: 0.40 });
        seq.push({ openness: 0.18, teethGap: 0.10, spread: 0.85, roundness: 0.0, tongueLift: 0.10, tongueCurl: 0, tongueBlade: 0.8, tongueProtrusion: 0, tongueBack: 0, lipPress: 0.0, weight: 0.36 });
      }
      break;
    }
    case 'er':
      seq.push({ ...resolveMandarinPhoneme('er', { openness: 0.45, teethGap: 0.40, spread: 0.10, roundness: 0.10, tongueLift: 0.70, tongueCurl: 0.8, tongueBlade: 0.18, tongueProtrusion: 0, tongueBack: 0.15, lipPress: 0.0, weight: 1.0 }) });
      break;
    default:
      seq.push({ openness: 0.45, teethGap: 0.36, spread: 0.15, roundness: 0.0, tongueLift: 0.06, tongueCurl: 0, tongueBlade: 0.18, tongueProtrusion: 0, tongueBack: 0.1, lipPress: 0.0, weight: 0.9 });
      break;
  }

  if (coda === 'n') {
    const baseN = resolveMandarinPhoneme('-n', ALVEOLAR_TAIL_N);
    seq.push(
      baseN.isCustom
        ? { ...baseN }
        : core === 'v'
          ? { ...baseN, spread: -0.25, roundness: 0.46 }
          : core === 'u'
            ? { ...baseN, spread: 0.08, roundness: 0.12 }
            : { ...baseN }
    );
  } else if (coda === 'ng') {
    const baseNg = resolveMandarinPhoneme('-ng', VELAR_TAIL_NG);
    seq.push(
      baseNg.isCustom
        ? { ...baseNg }
        : core === 'o'
          ? { ...baseNg, openness: 0.38, teethGap: 0.30, spread: -0.45, roundness: 0.78 }
          : { ...baseNg }
    );
  }

  return seq;
}

export function isKeyViseme(v: PhonemeViseme): boolean {
  return (
    v.lipPress >= 0.72 ||
    (v.labiodental ?? 0) >= 0.72 ||
    v.roundness >= 0.68 ||
    v.openness >= 0.7 ||
    v.spread >= 0.48
  );
}

/**
 * Consolidates dense grapheme sequences onto readable key viseme beats:
 * protects M/B/P (closed), F/V (tucked), O/W (rounded), and wide vowels,
 * while merging consecutive non-key consonant clusters so rapid words don't chatter.
 */
export function consolidateKeyVisemes(seq: PhonemeViseme[]): PhonemeViseme[] {
  if (seq.length <= 1) return seq;
  const out: PhonemeViseme[] = [];
  for (let i = 0; i < seq.length; i++) {
    const cur = seq[i];
    const prev = out.length > 0 ? out[out.length - 1] : null;
    if (prev && !isKeyViseme(prev) && !isKeyViseme(cur)) {
      // Collapse consecutive neutral consonants into a single crisp coarticulatory beat
      out[out.length - 1] = {
        openness: Math.min(prev.openness, cur.openness),
        spread: (prev.spread + cur.spread) * 0.5,
        roundness: Math.max(prev.roundness, cur.roundness),
        tongueLift: Math.max(prev.tongueLift, cur.tongueLift),
        tongueCurl: Math.max(prev.tongueCurl ?? 0, cur.tongueCurl ?? 0),
        tongueBlade: Math.max(prev.tongueBlade ?? 0, cur.tongueBlade ?? 0),
        tongueProtrusion: Math.max(prev.tongueProtrusion ?? 0, cur.tongueProtrusion ?? 0),
        lipPress: Math.max(prev.lipPress, cur.lipPress),
        labiodental: Math.max(prev.labiodental ?? 0, cur.labiodental ?? 0),
        teethGap: Math.min(resolveTeethGap(prev), resolveTeethGap(cur)),
        tongueBack: Math.max(resolveTongueBack(prev), resolveTongueBack(cur)),
        tongue: cloneTongue(deriveTongue(cur.tongueLift >= prev.tongueLift ? cur : prev)),
        tongueKey: prev.tongueKey || cur.tongueKey,
        weight: Math.min(0.42, Math.max(prev.weight, cur.weight) + 0.06),
      };
      continue;
    }
    out.push(cur);
  }
  return out;
}

/**
 * Tokenizes a script into character-indexed word viseme entries so browser
 * SpeechSynthesis `onboundary` events snap cleanly onto the exact word being spoken.
 */
export function buildSpeechVisemeSchedule(
  text: string,
  pauseScale = 1.0
): SpeechVisemeSchedule {
  const effPauseScale = Math.max(0.7, Math.min(1.5, Number.isFinite(pauseScale) ? pauseScale : 1.0));
  const words: WordVisemeEntry[] = [];
  const wordPuncts: string[] = [];
  // Phrase-level pinyin overrides fix polyphonic characters (银行 vs 行业, ...)
  // before the one-character-per-word tokenizer discards the surrounding context.
  const cjkOverrides = buildCjkPinyinOverrides(text);
  // Match CJK single characters OR Latin alphanumeric word tokens + trailing punctuation (including ；, ellipses, dashes, pauses)
  const tokenRegex = /([\u4e00-\u9fff\u3400-\u4dbf]|[A-Za-z0-9'’-]+)([,.;!?，。！？、;；:：…—–-]*)/g;
  let match: RegExpExecArray | null;

  while ((match = tokenRegex.exec(text)) !== null) {
    const wordText = match[1];
    const punct = match[2] || '';
    const charStart = match.index;
    const charEnd = match.index + wordText.length;
    const override = cjkOverrides.get(charStart);
    const visemes = override ? override.map((v) => ({ ...v })) : wordToVisemes(wordText);
    const wordGain = computeWordSoundGain(wordText, visemes);

    const totalWeight = visemes.reduce((acc, v) => acc + v.weight, 0);
    const isCjk = isCjkChar(wordText[0]);
    let estDurationSec: number;
    if (isCjk) {
      // Scale Mandarin syllable duration gently by phonetic complexity (bare vowel vs aspirated/fricative/diphthong/coda)
      const complexityScale = Math.max(0.82, Math.min(1.20, 0.76 + totalWeight * 0.24));
      estDurationSec = Math.max(0.142, 0.205 * wordText.length * complexityScale);
    } else {
      const lower = wordText.toLowerCase().replace(/[^a-z0-9]/g, '');
      const isFunctionWord = UNSTRESSED_EN_FUNCTION_WORDS.has(lower);
      // Sub-linear scaling keeps long polysyllabic English words stress-timed like real speech
      const rawWeightDur =
        totalWeight <= 2.6
          ? totalWeight * 0.082 + 0.028
          : 2.6 * 0.082 + 0.028 + Math.pow(totalWeight - 2.6, 0.82) * 0.072;
      estDurationSec = isFunctionWord
        ? Math.max(0.088, Math.min(0.21, rawWeightDur * 0.72))
        : Math.max(0.125, Math.min(0.76, rawWeightDur));
    }

    const isHesitationPause = /[…—]|\.{2,}|-{2,}|–{2,}/.test(punct);
    const isHesitationWord =
      /^(um|uh|er|erm|ah|well|hmm|eh|actually|honestly|嗯|额|那个|其实|就是|这)$/i.test(wordText);

    if (isHesitationWord) {
      estDurationSec *= 1.24;
    }

    // Differentiated human breath & phrasing pauses:
    // connected syllables (<140ms) glide directly; enumeration/comma/clause/period/question/exclamation vary naturally.
    let pauseAfterSec = isCjk ? 0.022 : 0.032;
    if (isHesitationPause) {
      pauseAfterSec = isCjk ? 0.56 : 0.64;
    } else if (/[?？]/.test(punct)) {
      pauseAfterSec = 0.46;
    } else if (/[!！]/.test(punct)) {
      pauseAfterSec = 0.36;
    } else if (/[.。]/.test(punct)) {
      pauseAfterSec = 0.41;
    } else if (/[;；:：]/.test(punct)) {
      pauseAfterSec = 0.30;
    } else if (/[,，]/.test(punct)) {
      pauseAfterSec = 0.22;
    } else if (/、/.test(punct)) {
      pauseAfterSec = 0.15;
    }

    if (isHesitationWord && !punct) {
      pauseAfterSec = Math.max(pauseAfterSec, 0.34);
    }

    const minPhonemeSec = visemes.reduce(
      (sum, v) => sum + (v.minDurationMs && v.minDurationMs > 0 ? v.minDurationMs / 1000 : 0),
      0
    );
    if (minPhonemeSec > 0) {
      estDurationSec = Math.max(estDurationSec, minPhonemeSec);
    }

    // Tag after all per-word adjustments so every viseme carries its language.
    for (const v of visemes) v.zh = isCjk;

    words.push({
      charStart,
      charEnd,
      text: wordText,
      visemes,
      wordGain,
      estDurationSec,
      pauseAfterSec,
      startSec: 0,
    });
    wordPuncts.push(punct);
  }

  // Pass 1: Mandarin neutral-tone / reduplication reduction & cross-syllable anticipatory coarticulation
  for (let i = 0; i < words.length; i++) {
    const w = words[i];
    const prev = i > 0 ? words[i - 1] : null;
    const isCjk = isCjkChar(w.text[0]);
    const isReduplicatedLight =
      prev !== null &&
      prev.pauseAfterSec < 0.14 &&
      w.text.length === 1 &&
      isCjk &&
      prev.text === w.text;
    const isNeutralCjkParticle =
      w.text.length === 1 && isCjk && NEUTRAL_CJK_PARTICLES.has(w.text);

    if (isNeutralCjkParticle) {
      // Unstressed grammatical particles (的/了/吗/呢/着/过/得/地/们/吧): shorter & lighter
      w.wordGain = 0.65;
      w.estDurationSec *= 0.64;
    } else if (isReduplicatedLight) {
      // Second syllable in reduplications (妈妈/爸爸/看看): softly shortened & lighter
      w.wordGain = 0.68;
      w.estDurationSec *= 0.72;
    } else if (isCjk) {
      w.wordGain = Math.max(0.84, Math.min(1.04, w.wordGain ?? 0.94));
    }

    // Cross-syllable anticipatory rounding (O/U/ü) and subtle spread (I/EE) across connected words/characters
    // Never overwrite user-customized coda phonemes (lastV.isCustom)
    if (i + 1 < words.length && w.pauseAfterSec < 0.18) {
      const next = words[i + 1];
      const nextLead = next.visemes[0];
      const nextMain =
        next.visemes.find((v) => v.lipPress < 0.5 && (v.labiodental ?? 0) < 0.5) ?? nextLead;
      if (nextMain && w.visemes.length > 0) {
        const lastIdx = w.visemes.length - 1;
        const lastV = w.visemes[lastIdx];
        if (!lastV.isCustom && lastV.lipPress < 0.5 && (lastV.labiodental ?? 0) < 0.5) {
          if (nextMain.roundness >= 0.70 && lastV.roundness < 0.36) {
            w.visemes[lastIdx] = {
              ...lastV,
              roundness: Math.max(lastV.roundness, 0.58),
              spread: lastV.spread > 0.2 ? lastV.spread * 0.30 : Math.min(lastV.spread, -0.38),
            };
          } else if (
            nextMain.spread >= 0.75 &&
            nextMain.roundness <= 0.08 &&
            lastV.roundness < 0.22 &&
            lastV.spread < 0.38
          ) {
            // Subtle anticipatory unrounding/spread into high front vowels (e.g. a->i, e->i)
            w.visemes[lastIdx] = {
              ...lastV,
              spread: Math.max(lastV.spread, Math.min(0.42, lastV.spread * 0.55 + nextMain.spread * 0.28)),
              roundness: lastV.roundness * 0.72,
            };
          }
        }
      }
    }
  }

  // Pass 2: Whole-sentence breath-group prosody arc
  // - Clause-initial crisp pickup
  // - Gentle mid-clause acceleration (human breath momentum)
  // - Phrase-final lengthening before pauses/punctuation + penultimate soft taper
  // - Declarative declination vs Question upward energy lift vs Exclamation punch
  // - Subtle Mandarin 2-character rhythmic foot groove on long connected runs
  let groupStart = 0;
  for (let i = 0; i < words.length; i++) {
    const isEndOfGroup = words[i].pauseAfterSec >= 0.13 || i === words.length - 1;
    if (!isEndOfGroup) continue;

    const groupEnd = i;
    const len = groupEnd - groupStart + 1;
    const endPunct = wordPuncts[groupEnd] || '';
    const isQuestion = /[?？]/.test(endPunct);
    const isExclaim = /[!！]/.test(endPunct);
    const isHesitationEnd = /[…—]|\.{2,}|-{2,}|–{2,}/.test(endPunct);
    const isPeriod = /[.。]/.test(endPunct);
    const isMinorBreak = /[,，;；:：、]/.test(endPunct);

    let cjkRun = 0;
    for (let k = groupStart; k <= groupEnd; k++) {
      const w = words[k];
      const posInGroup = k - groupStart;
      const u = len > 1 ? posInGroup / (len - 1) : 1;
      const isLast = k === groupEnd;
      const isPenult = k === groupEnd - 1 && len >= 3;
      const isNeutralLight = (w.wordGain ?? 1.0) <= 0.70;
      const isCjk = isCjkChar(w.text[0]);

      let durMul = 1.0;
      let gainMul = 1.0;

      // Subtle breath-group tempo arc: slightly brisker mid-clause on phrases >= 5 tokens
      if (len >= 5 && !isLast) {
        const midArc = Math.sin(Math.PI * Math.min(1, u * 1.05));
        durMul *= 1.02 - midArc * 0.08;
      }

      // Clause-initial crisp pickup
      if (posInGroup === 0 && len >= 2 && !isNeutralLight) {
        gainMul *= 1.03;
      }

      // Subtle Mandarin 2-character rhythmic foot groove (strong-light micro-cadence)
      if (isCjk && !isNeutralLight) {
        if (!isLast && len >= 4) {
          const isFootStrong = cjkRun % 2 === 0;
          durMul *= isFootStrong ? 1.025 : 0.965;
          gainMul *= isFootStrong ? 1.025 : 0.955;
        }
        cjkRun++;
      } else {
        cjkRun = 0;
      }

      // Phrase-final lengthening & sentence-type intonation contour
      if (isLast) {
        if (isHesitationEnd) {
          durMul *= isNeutralLight ? 1.24 : 1.38;
          gainMul *= 0.94;
        } else if (isQuestion) {
          durMul *= isNeutralLight ? 1.15 : 1.28;
          gainMul *= isNeutralLight ? 1.12 : 1.06;
        } else if (isExclaim) {
          durMul *= isNeutralLight ? 1.10 : 1.18;
          gainMul *= 1.09;
        } else if (isPeriod) {
          durMul *= isNeutralLight ? 1.18 : 1.32;
          gainMul *= 0.90;
        } else if (isMinorBreak) {
          durMul *= isNeutralLight ? 1.12 : 1.20;
          gainMul *= 0.97;
        }
      } else if (isPenult) {
        if (isPeriod || isHesitationEnd) {
          durMul *= 1.07;
          gainMul *= 0.96;
        } else if (isQuestion) {
          durMul *= 1.05;
          gainMul *= 1.04;
        } else if (isExclaim) {
          gainMul *= 1.06;
        }
      }

      w.estDurationSec = Math.max(0.085, w.estDurationSec * durMul);
      w.wordGain = Math.max(0.42, Math.min(1.14, (w.wordGain ?? 1.0) * gainMul));
    }

    // Long clauses naturally invite a slightly fuller breath pause at commas
    if (isMinorBreak && /[,，]/.test(endPunct)) {
      words[groupEnd].pauseAfterSec = Math.min(0.30, 0.20 + Math.min(6, Math.max(0, len - 4)) * 0.014);
    }

    groupStart = i + 1;
  }

  // Scale punctuation/breath pauses by emotion pace while preserving connected syllable (<140ms) continuity
  if (Math.abs(effPauseScale - 1.0) > 0.01) {
    for (let i = 0; i < words.length; i++) {
      if (words[i].pauseAfterSec >= 0.14) {
        words[i].pauseAfterSec = Math.max(0.145, Math.min(0.85, words[i].pauseAfterSec * effPauseScale));
      } else {
        words[i].pauseAfterSec = Math.max(0.015, Math.min(0.10, words[i].pauseAfterSec * effPauseScale));
      }
    }
  }

  // Recompute cumulative timestamps cleanly after prosody adjustments
  let cursorSec = 0;
  for (let i = 0; i < words.length; i++) {
    words[i].startSec = cursorSec;
    cursorSec += words[i].estDurationSec + words[i].pauseAfterSec;
  }

  return {
    words,
    totalDurationSec: cursorSec,
  };
}

export function copyPhonemeVisemeInto(src: PhonemeViseme, out: PhonemeViseme): PhonemeViseme {
  out.openness = src.openness;
  out.spread = src.spread;
  out.roundness = src.roundness;
  out.tongueLift = src.tongueLift;
  out.tongueCurl = src.tongueCurl ?? 0;
  out.tongueBlade = src.tongueBlade ?? 0;
  out.tongueProtrusion = src.tongueProtrusion ?? 0;
  out.lipPress = src.lipPress;
  out.labiodental = src.labiodental ?? 0;
  out.soundSensitivity = src.soundSensitivity ?? computePhonemeSoundSensitivity(src);
  out.weight = src.weight;
  out.customMix = src.customMix ?? (src.isCustom ? 1 : 0);
  out.isCustom = out.customMix > 0.05;
  out.cornerLift = src.cornerLift ?? 0;
  out.jawDrop = src.jawDrop ?? 1.0;
  out.tongueRetract = src.tongueRetract ?? 0;
  out.teethGap = resolveTeethGap(src);
  out.tongueBack = resolveTongueBack(src);
  if (out.tongue && out.tongue !== REST_TONGUE && out.tongue !== src.tongue) {
    writeDerivedTongueInto(src, out.tongue);
  } else {
    out.tongue = writeDerivedTongueInto(src, {
      tipUp: 0, tipFront: 0, bladeUp: 0, bodyUp: 0, bodyFront: 0, curl: 0, groove: 0, lateral: 0,
    });
  }
  out.tongueKey = src.tongueKey;
  out.arpabet = src.arpabet;
  out.stress = src.stress;
  out.holdRatio = src.holdRatio ?? 0.35;
  out.zh = src.zh;
  out.transitionRatio = src.transitionRatio ?? 0.40;
  out.minDurationMs = src.minDurationMs ?? 0;
  if (src.edgeAnchors) {
    out.edgeAnchors = src.edgeAnchors;
    out.edgeA = src.edgeAnchors;
    out.edgeWA = 1;
    out.edgeB = undefined;
    out.edgeWB = 0;
  } else if (src.edgeA || src.edgeB) {
    out.edgeAnchors = undefined;
    out.edgeA = src.edgeA;
    out.edgeWA = src.edgeWA ?? 0;
    out.edgeB = src.edgeB;
    out.edgeWB = src.edgeWB ?? 0;
  } else {
    out.edgeAnchors = undefined;
    out.edgeA = undefined;
    out.edgeWA = 0;
    out.edgeB = undefined;
    out.edgeWB = 0;
  }
  return out;
}

const _visemeCumWeightCache = new WeakMap<PhonemeViseme[], Float64Array>();

function getVisemeCumWeights(visemes: PhonemeViseme[]): Float64Array {
  let cum = _visemeCumWeightCache.get(visemes);
  if (!cum || cum.length !== visemes.length) {
    cum = new Float64Array(visemes.length);
    let sum = 0;
    for (let i = 0; i < visemes.length; i++) {
      sum += visemes[i].weight;
      cum[i] = sum;
    }
    _visemeCumWeightCache.set(visemes, cum);
  }
  return cum;
}

function softenTransition(u: number, closing: boolean) {
  const t = Math.max(0, Math.min(1, u));
  return t + getParamValue('mouth.transition.softness') * 0.55 * t * (1 - t) * ((closing ? 0.65 : 1) - 2 * t);
}

export function sampleVisemesAtProgressInto(
  visemes: PhonemeViseme[],
  progress01: number,
  speechRate: number,
  out: PhonemeViseme
): PhonemeViseme {
  if (visemes.length === 0) return copyPhonemeVisemeInto(_emptyPhVis, out);
  if (visemes.length === 1) return copyPhonemeVisemeInto(visemes[0], out);

  // Fast speech: preserve final viseme for smooth continuity across rate changes (no sudden pop across 1.34x),
  // only omitting tiny weak trailing glides at very high rates (>1.48x).
  let effLen = visemes.length;
  const lastVis = visemes[visemes.length - 1];
  if (speechRate > 1.48 && visemes.length >= 3 && lastVis.weight <= 0.30 && !isKeyViseme(lastVis) && !lastVis.isCustom) {
    effLen = visemes.length - 1;
  }

  const cum = getVisemeCumWeights(visemes);
  const totalW = cum[effLen - 1];
  const targetW = Math.max(0, Math.min(totalW - 0.0001, progress01 * totalW));

  let lo = 0;
  let hi = effLen - 1;
  let i = hi;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (targetW <= cum[mid]) {
      i = mid;
      hi = mid - 1;
    } else {
      lo = mid + 1;
    }
  }
  const v = visemes[i];
  const prevAcc = i > 0 ? cum[i - 1] : 0;
  const localT = (targetW - prevAcc) / Math.max(0.001, v.weight);
  const next = visemes[Math.min(effLen - 1, i + 1)];
  // Articulatory hold/release timing by phonetic class, gently scaled by speech rate:
  // - Bilabial M/B/P holds a firm seal plateau before releasing sharply
  // - Labiodental F/V holds a legible tuck
  // - Medial glides (ia/ua/uo/ie/üe) blend early so compound syllables stay fluid
  // - Fricatives/sibilants maintain smooth continuous airflow
  // - Plosive/affricate releases sharply; diphthongs/vowels start gliding earlier for fluid coarticulation
  const rateShift = Math.max(-0.08, Math.min(0.08, (speechRate - 1.0) * 0.10));
      const isBilabialHold = v.lipPress >= 0.72 && i < effLen - 1;
      const isNextBilabial = next.lipPress >= 0.72 && i < effLen - 1;
      const isLabioHold = (v.labiodental ?? 0) >= 0.65 && i < effLen - 1;
      const isNextLabio = (next.labiodental ?? 0) >= 0.65 && i < effLen - 1;
      const isStopConsonant =
        !isBilabialHold &&
        !isLabioHold &&
        v.openness <= 0.34 &&
        (v.tongueLift >= 0.72 || (v.tongueBlade ?? 0) >= 0.76 || (v.tongueCurl ?? 0) >= 0.75) &&
        i < effLen - 1;
      const isMedialGlide =
        !isBilabialHold &&
        !isLabioHold &&
        !isStopConsonant &&
        v.weight <= 0.40 &&
        v.openness >= 0.18 &&
        v.openness <= 0.36 &&
        v.lipPress < 0.3 &&
        (v.labiodental ?? 0) < 0.3 &&
        next.openness >= 0.42 &&
        i < effLen - 1;
      const isFricativeOrSibilant =
        !isBilabialHold &&
        !isLabioHold &&
        !isStopConsonant &&
        !isMedialGlide &&
        v.openness <= 0.30 &&
        (v.spread >= 0.22 || (v.tongueBlade ?? 0) >= 0.42 || (v.tongueProtrusion ?? 0) >= 0.45) &&
        i < effLen - 1;
      const isVowelToVowel =
        v.openness >= 0.22 &&
        next.openness >= 0.22 &&
        v.lipPress < 0.3 &&
        next.lipPress < 0.3 &&
        (v.labiodental ?? 0) < 0.3 &&
        (next.labiodental ?? 0) < 0.3;

      const defaultBlendStart = isBilabialHold
        ? Math.max(0.30, Math.min(0.46, 0.38 - rateShift * 0.7))
        : isNextBilabial
          ? Math.max(0.50, Math.min(0.64, 0.58 - rateShift * 0.7))
          : isLabioHold
            ? Math.max(0.36, Math.min(0.52, 0.44 - rateShift * 0.8))
            : isNextLabio
              ? Math.max(0.50, Math.min(0.64, 0.58 - rateShift * 0.6))
              : isStopConsonant
                ? Math.max(0.41, Math.min(0.56, 0.49 - rateShift * 0.7))
                : isMedialGlide
                  ? Math.max(0.18, Math.min(0.30, 0.23 - rateShift * 0.5))
                  : isFricativeOrSibilant
                    ? Math.max(0.34, Math.min(0.46, 0.40 - rateShift * 0.5))
                    : isVowelToVowel
                      ? Math.max(0.24, Math.min(0.38, 0.30 - rateShift * 0.6))
                      : Math.max(0.28, Math.min(0.48, 0.38 - rateShift * 0.5));
      // Mandarin vowels hold their target a little longer; English moves on sooner.
      const langHold = v.openness >= 0.22 && v.lipPress < 0.3 ? (v.zh ? 0.0 : -0.04) : 0;
      // Continuous coarticulation: the next phoneme starts blending in
      // around the halfway point of the current one instead of holding a
      // plateau then returning toward rest. Closure/labiodental holds keep
      // most of their seal plateau (only slightly earlier release).
      const userOverlap = getParamValue('mouth.transition.overlapScale');
      const overlapRatio = userOverlap / 0.78;
      const overlapScale =
        isBilabialHold || isLabioHold
          ? Math.max(0.65, Math.min(0.96, 0.88 * overlapRatio))
          : isNextBilabial || isNextLabio
            ? Math.max(0.60, Math.min(0.95, 0.84 * overlapRatio))
            : Math.max(0.40, Math.min(0.96, userOverlap));
      const blendStart =
        v.holdRatio !== undefined
          ? Math.max(0.05, Math.min(0.85, (v.holdRatio - rateShift * 0.5) * overlapScale))
          : Math.max(0.06, (defaultBlendStart + langHold) * overlapScale);
      const transRatio =
        v.transitionRatio !== undefined
          ? Math.max(0.10, Math.min(0.90, v.transitionRatio))
          : Math.max(0.14, 1 - blendStart);
      const distance = Math.max(Math.abs(v.openness - next.openness),
        Math.abs(v.spread - next.spread), Math.abs(v.roundness - next.roundness));
      const contact = isBilabialHold || isLabioHold || isNextBilabial || isNextLabio;
      const advance = v.holdRatio !== undefined || v.transitionRatio !== undefined ? 0
        : getParamValue('mouth.transition.glide') * smooth01(0.12, 0.75, distance) * (contact ? 0.3 : 1);
      const start = blendStart * (1 - advance);
      const span = Math.min(1 - start, transRatio + blendStart - start);
      return interpArticulationInto(v, next, softenTransition((localT - start) / span, isNextBilabial || isNextLabio), out);
}

export function sampleScheduleScalarAtSec(
  schedule: SpeechVisemeSchedule,
  sec: number,
  speed: number,
  out: PhonemeViseme
): PhonemeViseme {
  const words = schedule.words;
  if (words.length === 0 || sec <= 0) {
    return copyPhonemeVisemeInto(_emptyPhVis, out);
  }
  let lo = 0;
  let hi = words.length - 1;
  let idx = hi;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    const w = words[mid];
    if (sec < w.startSec + w.estDurationSec + w.pauseAfterSec) {
      idx = mid;
      hi = mid - 1;
    } else {
      lo = mid + 1;
    }
  }
  const entry = words[idx];
  const nextEntry = idx + 1 < words.length ? words[idx + 1] : null;
  const wordGain = entry.wordGain ?? 1.0;
  const localSec = Math.max(0, sec - entry.startSec);

  // Fast speech: gentle amplitude reduction (~12% max) keeps syllables rhythmic & legible; bilabial/labiodental closure exempt
  const fastAmpScale =
    speed > 1.28 ? Math.max(0.88, 1 - ((speed - 1.28) / 0.57) * 0.12) : 1.0;

  // Continuous connected-syllable bridge ratio adapting smoothly to speech rate and phonetic boundary class
  const nextFirst = nextEntry && nextEntry.visemes.length > 0 ? nextEntry.visemes[0] : null;
  const prevLast = entry.visemes.length > 0 ? entry.visemes[entry.visemes.length - 1] : null;
  const nextBilabW = nextFirst ? smooth01(0.48, 0.72, nextFirst.lipPress) : 0;
  const prevBilabW = prevLast ? smooth01(0.48, 0.72, prevLast.lipPress) : 0;
  const nextLabioW = nextFirst ? smooth01(0.38, 0.64, nextFirst.labiodental ?? 0) : 0;
  const nextRoundW = nextFirst ? smooth01(0.42, 0.68, nextFirst.roundness) : 0;
  const hiatusW =
    prevLast && nextFirst
      ? smooth01(0.14, 0.30, prevLast.openness) *
        smooth01(0.14, 0.30, nextFirst.openness) *
        (1 - smooth01(0.18, 0.42, Math.max(prevLast.lipPress, nextFirst.lipPress))) *
        (1 - smooth01(0.18, 0.42, Math.max(prevLast.labiodental ?? 0, nextFirst.labiodental ?? 0)))
      : 0;

  const bridgeScale = getParamValue('mouth.transition.bridgeScale');
  const fastFollow = getParamValue('mouth.transition.fastFollow');
  const fastBridgeTighten = 1 / (1 + Math.max(0, speed - 1.0) * 0.42 * fastFollow);
  const rateBridgeBoost = Math.max(-0.02, Math.min(0.05, (speed - 1.0) * 0.055));
  let bridgeFrac = 0.26 + rateBridgeBoost * 0.85;
  bridgeFrac += (0.32 + rateBridgeBoost * 0.70 - bridgeFrac) * hiatusW;
  bridgeFrac += (0.30 + rateBridgeBoost * 0.65 - bridgeFrac) * nextRoundW;
  bridgeFrac += (0.14 + rateBridgeBoost * 0.50 - bridgeFrac) * nextLabioW;
  bridgeFrac += (0.11 + rateBridgeBoost * 0.45 - bridgeFrac) * prevBilabW;
  bridgeFrac += (0.12 + rateBridgeBoost * 0.45 - bridgeFrac) * nextBilabW;
  bridgeFrac = Math.max(0.08, Math.min(0.48, bridgeFrac * bridgeScale * fastBridgeTighten));
  const duration = Math.max(1e-6, entry.estDurationSec);
  const contact = Math.max(nextBilabW, prevBilabW, nextLabioW);
  const targetSpan = getParamValue('mouth.transition.bridgeMs') * 0.001 * (1 - 0.4 * contact);
  bridgeFrac = Math.max(bridgeFrac, Math.min(0.48, (targetSpan - entry.pauseAfterSec) / duration));
  const bridgeStartP = 1 - bridgeFrac;
  const bridgeSpan = duration * bridgeFrac + entry.pauseAfterSec;
  const bridgeU = softenTransition((localSec - duration * bridgeStartP) / bridgeSpan, nextBilabW + nextLabioW > 0.5);

  if (localSec <= entry.estDurationSec) {
    const progress = Math.max(0, Math.min(1, localSec / duration));
    // Connected syllables (<140ms pause): glide directly toward next syllable onset in the final bridge window
    if (nextEntry && entry.pauseAfterSec < 0.14 && progress > bridgeStartP) {
      sampleVisemesAtProgressInto(entry.visemes, progress, speed, _visScratchA);
      sampleVisemesAtProgressInto(nextEntry.visemes, 0, speed, _visScratchB);
      const nextGain = nextEntry.wordGain ?? 1.0;
      const gainMixA = 1 - quintic01((Math.max(_visScratchA.lipPress, _visScratchA.labiodental ?? 0) - 0.30) / 0.38);
      if (gainMixA > 0) {
        _visScratchA.openness *= 1 + (wordGain * fastAmpScale - 1) * gainMixA;
        _visScratchA.spread *= 1 + (fastAmpScale - 1) * gainMixA;
        _visScratchA.teethGap = resolveTeethGap(_visScratchA) * (1 + (wordGain * fastAmpScale - 1) * gainMixA);
      }
      const gainMixB = 1 - quintic01((Math.max(_visScratchB.lipPress, _visScratchB.labiodental ?? 0) - 0.30) / 0.38);
      if (gainMixB > 0) {
        _visScratchB.openness *= 1 + (nextGain * fastAmpScale - 1) * gainMixB;
        _visScratchB.spread *= 1 + (fastAmpScale - 1) * gainMixB;
        _visScratchB.teethGap = resolveTeethGap(_visScratchB) * (1 + (nextGain * fastAmpScale - 1) * gainMixB);
      }
      return interpArticulationInto(_visScratchA, _visScratchB, bridgeU, out);
    }

    // Smooth C2 onset ramp on utterance start or after any real pause (>=140ms)
    // so openness, spread, rounding, and closures never pop in a single frame.
    sampleVisemesAtProgressInto(entry.visemes, progress, speed, out);
    const outGainMix = 1 - quintic01((Math.max(out.lipPress, out.labiodental ?? 0) - 0.30) / 0.38);
    const isPhraseOnset = idx === 0 || words[idx - 1].pauseAfterSec >= 0.14;
    if (isPhraseOnset && localSec < 0.068) {
      const onset = nextEntry && entry.pauseAfterSec < 0.14 ? duration * bridgeStartP : duration;
      const openRamp = quintic01(localSec / Math.min(0.048, onset));
      const shapeRamp = quintic01(localSec / Math.min(0.068, onset));
      out.openness *= openRamp;
      out.spread *= shapeRamp;
      out.roundness *= shapeRamp;
      out.teethGap = resolveTeethGap(out) * openRamp;
    }
    if (outGainMix > 0) {
      out.openness *= 1 + (wordGain * fastAmpScale - 1) * outGainMix;
      out.spread *= 1 + (fastAmpScale - 1) * outGainMix;
      out.teethGap = resolveTeethGap(out) * (1 + (wordGain * fastAmpScale - 1) * outGainMix);
    }
    return out;
  }

  // After word duration: either bridge directly (<140ms pause) or relax naturally to rest (>=140ms pause)
  const overSec = localSec - entry.estDurationSec;
  if (nextEntry && entry.pauseAfterSec < 0.14) {
    sampleVisemesAtProgressInto(entry.visemes, 1.0, speed, _visScratchA);
    sampleVisemesAtProgressInto(nextEntry.visemes, 0.0, speed, _visScratchB);
    const nextGain = nextEntry.wordGain ?? 1.0;
    const gainMixA = 1 - quintic01((Math.max(_visScratchA.lipPress, _visScratchA.labiodental ?? 0) - 0.30) / 0.38);
    if (gainMixA > 0) {
      _visScratchA.openness *= 1 + (wordGain * fastAmpScale - 1) * gainMixA;
      _visScratchA.spread *= 1 + (fastAmpScale - 1) * gainMixA;
        _visScratchA.teethGap = resolveTeethGap(_visScratchA) * (1 + (wordGain * fastAmpScale - 1) * gainMixA);
    }
    const gainMixB = 1 - quintic01((Math.max(_visScratchB.lipPress, _visScratchB.labiodental ?? 0) - 0.30) / 0.38);
    if (gainMixB > 0) {
      _visScratchB.openness *= 1 + (nextGain * fastAmpScale - 1) * gainMixB;
      _visScratchB.spread *= 1 + (fastAmpScale - 1) * gainMixB;
        _visScratchB.teethGap = resolveTeethGap(_visScratchB) * (1 + (nextGain * fastAmpScale - 1) * gainMixB);
    }
    return interpArticulationInto(_visScratchA, _visScratchB, bridgeU, out);
  }

  // Real pause >= 140ms (or utterance end): soft breath-paced return to rest scaled to pause length and mouth openness
  sampleVisemesAtProgressInto(entry.visemes, 1.0, speed, _visScratchA);
  const pauseGainMix = 1 - quintic01((Math.max(_visScratchA.lipPress, _visScratchA.labiodental ?? 0) - 0.30) / 0.38);
  if (pauseGainMix > 0) {
    _visScratchA.openness *= 1 + (wordGain * fastAmpScale - 1) * pauseGainMix;
    _visScratchA.spread *= 1 + (fastAmpScale - 1) * pauseGainMix;
    _visScratchA.teethGap = resolveTeethGap(_visScratchA) * (1 + (wordGain * fastAmpScale - 1) * pauseGainMix);
  }
  const openSettleBoost = 0.88 + Math.min(1, _visScratchA.openness) * 0.24;
  const restDur = Math.max(
    0.095,
    Math.min(0.24, (entry.pauseAfterSec || 0.18) * 0.58 * openSettleBoost)
  );
  const pauseU = Math.min(1, overSec / restDur);
  return interpArticulationInto(_visScratchA, _emptyPhVis, pauseU, out);
}

// Symmetric taps around "now": rounds corners in the known schedule with no lag.
const TTS_TAPS = [
  { ms: -32, w: 0.28 }, { ms: -16, w: 0.73 }, { ms: 16, w: 0.73 }, { ms: 32, w: 0.28 },
].map((tap) => ({ ...tap, state: {} as VisemeState }));
const TTS_KEYS = [
  'openness', 'spread', 'roundness', 'teethGap', 'tongueLift', 'tongueCurl',
  'tongueBlade', 'tongueProtrusion', 'tongueBack',
] as const;
const TONGUE_KEYS = ['tipUp', 'tipFront', 'bladeUp', 'bodyUp', 'bodyFront', 'curl', 'groove', 'lateral'] as const;

export function sampleSpeechScheduleInto(
  tracker: SpeechPlaybackTracker,
  nowMs: number,
  sensitivity: number,
  out: VisemeState,
  leadSec = VISUAL_AUDIO_LEAD_SEC,
  verticalSensitivity = 1.0,
  horizontalSensitivity = 1.0
): VisemeState {
  const at = (ms: number, dst: VisemeState) =>
    sampleSpeechScheduleRawInto(tracker, ms, sensitivity, dst, leadSec, verticalSensitivity, horizontalSensitivity);
  const windowScale = 1 / Math.sqrt(Math.max(1, Math.min(1.85, tracker.observedSpeedScale)));
  for (const tap of TTS_TAPS) at(nowMs + tap.ms * windowScale, tap.state);
  // Centre last, so the active phoneme edge anchors belong to "now".
  at(nowMs, out);
  // A lip contact keeps its full peak and ramps in and out over ~32 ms.
  const contact = (key: 'lipPress' | 'labiodental') =>
    Math.max(out[key], ...TTS_TAPS.map((tap) => tap.state[key] * (Math.abs(tap.ms) > 16 ? 0.3 : 0.65)));
  const press = contact('lipPress');
  const labio = contact('labiodental') * (1 - quintic01((press - 0.35) / 0.45));
  const t = Math.max(0, Math.min(1, (press - 0.1) / 0.85));
  const seal = t * t * (3 - 2 * t);
  for (const key of TTS_KEYS) {
    let sum = out[key] ?? 0;
    let weight = 1;
    for (const tap of TTS_TAPS) {
      sum += (tap.state[key] ?? 0) * tap.w;
      weight += tap.w;
    }
    const mean = sum / weight;
    // Under a firm press, never open wider than the schedule says for "now".
    out[key] = key === 'openness' || key === 'teethGap'
      ? mean + (Math.min(out[key] ?? 0, mean) - mean) * seal : mean;
  }
  const tongue = out.tongue;
  if (tongue) {
    for (const key of TONGUE_KEYS) {
      const mobility = key === 'tipUp' || key === 'tipFront' || key === 'lateral' ? 0.35 : 1;
      let sum = tongue[key];
      let weight = 1;
      for (const tap of TTS_TAPS) {
        const w = tap.w * mobility;
        sum += (tap.state.tongue ?? REST_TONGUE)[key] * w;
        weight += w;
      }
      tongue[key] = sum / weight;
    }
  }
  out.lipPress = press;
  out.labiodental = labio;
  return out;
}

function sampleSpeechScheduleRawInto(
  tracker: SpeechPlaybackTracker,
  nowMs: number,
  sensitivity: number,
  out: VisemeState,
  leadSec = VISUAL_AUDIO_LEAD_SEC,
  verticalSensitivity = 1.0,
  horizontalSensitivity = 1.0
): VisemeState {
  const schedule = tracker.schedule;
  const safeSens = Math.max(0, sensitivity);
  const safeVert = Math.max(0, verticalSensitivity);
  const safeHoriz = Math.max(0, horizontalSensitivity);
  if (safeSens <= 0.001 || !schedule || schedule.words.length === 0) {
    out.openness = 0;
    out.spread = 0;
    out.roundness = 0;
    out.tongueLift = 0.04;
    out.tongueCurl = 0;
    out.tongueBlade = 0;
    out.tongueProtrusion = 0;
    out.lipPress = 0;
    out.labiodental = 0;
    out.teethGap = 0;
    out.tongueBack = 0;
    if (out.tongue && out.tongue !== REST_TONGUE) {
      copyTongueInto(REST_TONGUE, out.tongue);
    } else {
      out.tongue = { ...REST_TONGUE };
    }
    out.speechRate = 1.0;
    out.stress = 0;
    out.soundSensitivity = 1.0;
    out.volumeDb = -60;
    out.peakHz = 0;
    clearActiveSpeechPhonemeEdgeAnchors();
    return out;
  }

  // Allow slow-motion inspection down to 0.25x while keeping fast-speech cap at 1.85x
  const speed = Math.max(0.22, Math.min(1.85, tracker.observedSpeedScale));
  const anticipationSec = leadSec / Math.sqrt(Math.max(0.5, speed));

  let baseScheduleSec = ((nowMs - tracker.startMs) / 1000) * speed + anticipationSec;
  const curIdx = Math.min(schedule.words.length - 1, tracker.currentWordIdx);
  const curEntry = schedule.words[curIdx];
  const sinceBoundary = nowMs - tracker.lastBoundaryMs;
  if (
    tracker.hasReceivedBoundary &&
    sinceBoundary <= ((curEntry.estDurationSec + curEntry.pauseAfterSec) / speed) * 1800
  ) {
    const boundaryElapsedSec = ((nowMs - tracker.wordStartMs) / 1000) * speed + anticipationSec;
    baseScheduleSec = curEntry.startSec + boundaryElapsedSec;
  }

  if (baseScheduleSec < 0) {
    out.openness = 0;
    out.spread = 0;
    out.roundness = 0;
    out.tongueLift = 0.04;
    out.tongueCurl = 0;
    out.tongueBlade = 0;
    out.tongueProtrusion = 0;
    out.lipPress = 0;
    out.labiodental = 0;
    out.teethGap = 0;
    out.tongueBack = 0;
    if (out.tongue && out.tongue !== REST_TONGUE) {
      copyTongueInto(REST_TONGUE, out.tongue);
    } else {
      out.tongue = { ...REST_TONGUE };
    }
    out.speechRate = speed;
    out.stress = 0;
    out.soundSensitivity = 1.0;
    out.volumeDb = -60;
    out.peakHz = 0;
    clearActiveSpeechPhonemeEdgeAnchors();
    return out;
  }

  // Articulatory transition leads (plan ratios round 80 / jaw 70 / lips 50 /
  // tongue-tip 30ms, scaled into the visual-lead budget so rounding still
  // anticipates earliest, jaw next, lips on beat, tongue tip fastest):
  // Lip rounding starts ~80ms early for natural anticipatory coarticulation
  const speedScale = Math.min(1.05, Math.max(0.55, speed));
  const roundLead = (getParamValue('mouth.transition.roundLeadMs') / 1000) * speedScale;
  const jawLead = 0.022 * speedScale;
  const lipLead = 0.014 * speedScale;
  // Tongue articulator leads follow plan transition ratios tip 30ms /
  // blade 45ms / body 80ms scaled into the lead budget: the slow body gets
  // the most anticipation, the fast tip the least.
  const tongueTipLead = 0.014 * speedScale;
  const tongueBladeLead = 0.020 * speedScale;
  const tongueBodyLead = 0.030 * speedScale;
  const cornerLag = 0;
  sampleScheduleScalarAtSec(schedule, baseScheduleSec + roundLead, speed, _visScratchRound);
  sampleScheduleScalarAtSec(schedule, baseScheduleSec + jawLead, speed, _visScratchJaw);
  sampleScheduleScalarAtSec(schedule, baseScheduleSec + lipLead, speed, _visScratchLip);
  sampleScheduleScalarAtSec(schedule, baseScheduleSec + tongueTipLead, speed, _visScratchTongue);
  sampleScheduleScalarAtSec(schedule, baseScheduleSec + tongueBladeLead, speed, _visScratchTongueBlade);
  sampleScheduleScalarAtSec(schedule, baseScheduleSec + tongueBodyLead, speed, _visScratchTongueBody);
  sampleScheduleScalarAtSec(schedule, Math.max(0, baseScheduleSec - cornerLag), speed, _visScratchCorner);

  const shapeScale = safeSens < 1 ? Math.pow(safeSens, 0.7) : 1;
  // Bilabial/labiodental seals are exempt from sensitivity scaling: quiet
  // speech still fully closes for M/B/P and tucks for F/V.
  const lipPressVal = _visScratchLip.lipPress;
  const labioVal = _visScratchLip.labiodental ?? 0;
  const bilabialGate = 1 - quintic01((lipPressVal - 0.16) / 0.56);
  const jawDropMult = Math.max(0.5, Math.min(1.5, _visScratchJaw.jawDrop ?? 1.0));
  const rawOpen = _visScratchJaw.openness * jawDropMult * bilabialGate;
  const phonemeSensitivity = Number.isFinite(_visScratchJaw.soundSensitivity)
    ? _visScratchJaw.soundSensitivity!
    : 1.0;
  const scaledOpen = applyDynamicSensitivityCurve(rawOpen, safeSens, phonemeSensitivity);

  // Smoothly synchronize corners & rounding during M/B/P bilabial press with zero 1-frame snap
  const sealMix = quintic01((lipPressVal - 0.34) / 0.34);
  const rawCornerSpread =
    _visScratchCorner.spread + (_visScratchLip.spread - _visScratchCorner.spread) * sealMix;
  const cornerLiftVal = (_visScratchCorner.cornerLift ?? 0) * shapeScale;
  const cornerSpread = rawCornerSpread + cornerLiftVal * 0.30;
  const blendedRound =
    _visScratchRound.roundness > _visScratchLip.roundness
      ? _visScratchRound.roundness * 0.68 + _visScratchLip.roundness * 0.32
      : _visScratchRound.roundness * 0.22 + _visScratchLip.roundness * 0.78;
  const roundVal = blendedRound + (_visScratchLip.roundness - blendedRound) * sealMix;

  // Smoothly tuck lower lip for F/V labiodental consonants without hard boolean pop
  const labioMix = quintic01((labioVal - 0.28) / 0.38);
  const labioTargetOpen = Math.min(0.20, Math.max(0.12 * shapeScale, scaledOpen));
  const baseOpenVal = scaledOpen + (labioTargetOpen - scaledOpen) * labioMix;
  out.openness = Math.max(0, Math.min(1, baseOpenVal * safeVert));
  out.spread = applyHorizontalSpread(cornerSpread * shapeScale, safeHoriz);
  out.roundness = applyHorizontalRoundness(roundVal * shapeScale, safeHoriz);
  out.tongueLift = 0.04 + (_visScratchTongue.tongueLift - 0.04) * shapeScale;
  out.tongueCurl = (_visScratchTongue.tongueCurl ?? 0) * shapeScale;
  const fineTongueRetract = (_visScratchLip.tongueRetract ?? 0) * shapeScale;
  out.tongueBlade = Math.max(0, Math.min(1, ((_visScratchTongue.tongueBlade ?? 0) + fineTongueRetract * 0.30) * shapeScale));
  out.tongueProtrusion = Math.max(0, (_visScratchTongue.tongueProtrusion ?? 0) * (1 - fineTongueRetract * 0.85) * shapeScale);
  out.teethGap = Math.max(0, Math.min(1, resolveTeethGap(_visScratchJaw) * bilabialGate * shapeScale));
  out.tongueBack = Math.max(0, Math.min(1, resolveTongueBack(_visScratchTongue) * shapeScale));
  {
    const tipT = deriveTongue(_visScratchTongue);
    const bladeT = deriveTongue(_visScratchTongueBlade);
    const bodyT = deriveTongue(_visScratchTongueBody);
    const rest = REST_TONGUE;
    const tDst =
      out.tongue && out.tongue !== REST_TONGUE
        ? out.tongue
        : (out.tongue = { ...REST_TONGUE });
    tDst.tipUp = rest.tipUp + (tipT.tipUp - rest.tipUp) * shapeScale;
    tDst.tipFront = rest.tipFront + (tipT.tipFront - rest.tipFront) * shapeScale;
    tDst.bladeUp = bladeT.bladeUp * shapeScale;
    tDst.bodyUp = rest.bodyUp + (bodyT.bodyUp - rest.bodyUp) * shapeScale;
    tDst.bodyFront = rest.bodyFront + (bodyT.bodyFront - rest.bodyFront) * shapeScale;
    tDst.curl = bladeT.curl * shapeScale;
    tDst.groove = tipT.groove * shapeScale;
    tDst.lateral = tipT.lateral * shapeScale;
    // Visibility floor (plan §6): TH/DH interdental tip and L tip contact
    // need ~0.12 minimum opening or the tongue is clipped away entirely.
    const tipContact = Math.max(smooth01(0.76, 0.85, tDst.tipFront),
      smooth01(0.8, 0.9, tDst.tipUp) * smooth01(0.35, 0.45, tDst.lateral));
    const clearance = 0.12 * shapeScale * tipContact * bilabialGate * Math.min(1, safeVert);
    out.openness = Math.max(out.openness, clearance);
  }
  out.cornerLift = cornerLiftVal;
  out.jawDrop = jawDropMult;
  out.tongueRetract = fineTongueRetract;
  out.lipPress = lipPressVal;
  out.labiodental = labioVal;
  out.speechRate = speed;
  out.stress = Math.max(0, Math.min(1, rawOpen)) * shapeScale;
  out.soundSensitivity = phonemeSensitivity;
  out.volumeDb = out.openness > 0.04 ? Math.round(-26 + out.openness * 22) : -54;
  out.peakHz =
    out.openness > 0.04
      ? Math.round(380 + cornerSpread * 650 + _visScratchLip.tongueLift * 450)
      : 0;
  setActiveSpeechPhonemeEdgeAnchors(
    _visScratchLip.edgeA ?? _visScratchLip.edgeAnchors ?? null,
    _visScratchLip.edgeA ? _visScratchLip.edgeWA : _visScratchLip.edgeAnchors ? 1 : 0,
    _visScratchLip.edgeB ?? null,
    _visScratchLip.edgeWB ?? 0
  );
  return out;
}

export function sampleSpeechSchedule(
  tracker: SpeechPlaybackTracker,
  nowMs: number,
  sensitivity: number,
  leadSec = VISUAL_AUDIO_LEAD_SEC,
  verticalSensitivity = 1.0,
  horizontalSensitivity = 1.0
): {
  openness: number;
  spread: number;
  roundness: number;
  tongueLift: number;
  tongueCurl: number;
  tongueBlade: number;
  tongueProtrusion: number;
  lipPress: number;
  labiodental: number;
  speechRate: number;
  stress: number;
  volumeDb: number;
  peakHz: number;
} {
  return sampleSpeechScheduleInto(
    tracker,
    nowMs,
    sensitivity,
    _visScratch ?? createEmptyVisemeState(),
    leadSec,
    verticalSensitivity,
    horizontalSensitivity
  );
}

/**
 * Fuses an AudioBuffer PCM energy/silence timeline with text phoneme cues using
 * resilient clause-to-burst matching, onset-flux syllable tracking, and waveform-first
 * rhythm locking so every syllable opening, inter-syllable dip, and bilabial closure
 * aligns tightly with the true acoustic beat.
 */
export function applyPhonemesToAudioTimeline(
  timeline: PrecomputedAudioTimeline,
  text: string
): PrecomputedAudioTimeline {
  const schedule = buildSpeechVisemeSchedule(text);
  if (schedule.words.length === 0 || timeline.frames.length === 0) {
    return timeline;
  }

  // Single combined pass builds flat allVisemes, clauseGroups, and per-clause weight budgets
  const allVisemes: PhonemeViseme[] = [];
  const clauseGroups: Array<{ visemes: PhonemeViseme[]; estWeight: number }> = [];
  let currentGroup: PhonemeViseme[] = [];
  let currentGroupWeight = 0;
  for (let wi = 0; wi < schedule.words.length; wi++) {
    const w = schedule.words[wi];
    const wg = w.wordGain ?? 1.0;
    for (let vi = 0; vi < w.visemes.length; vi++) {
      const v = w.visemes[vi];
      const item: PhonemeViseme = {
        ...v,
        soundSensitivity: computePhonemeSoundSensitivity(v) * wg,
      };
      allVisemes.push(item);
      currentGroup.push(item);
      currentGroupWeight += v.weight;
    }
    if (w.pauseAfterSec >= 0.13 && wi < schedule.words.length - 1 && currentGroup.length > 0) {
      clauseGroups.push({ visemes: currentGroup, estWeight: Math.max(0.5, currentGroupWeight) });
      currentGroup = [];
      currentGroupWeight = 0;
    }
  }
  if (currentGroup.length > 0) {
    clauseGroups.push({ visemes: currentGroup, estWeight: Math.max(0.5, currentGroupWeight) });
  }
  if (allVisemes.length === 0) return timeline;

  const frames = timeline.frames;
  const frameCount = frames.length;

  // Detect acoustic speech bursts separated by silence gaps (>=105ms)
  const minSilenceFrames = Math.max(4, Math.round(timeline.fps * 0.105));
  const acousticBursts: Array<{ start: number; end: number }> = [];
  let inBurst = false;
  let burstStart = 0;
  let silenceRun = 0;
  let lastActive = 0;
  for (let i = 0; i < frameCount; i++) {
    const active = frames[i].openness >= 0.038;
    if (active) {
      if (!inBurst) {
        inBurst = true;
        burstStart = i;
      }
      lastActive = i;
      silenceRun = 0;
    } else if (inBurst) {
      silenceRun++;
      if (silenceRun >= minSilenceFrames) {
        if (lastActive >= burstStart + 2) {
          acousticBursts.push({ start: burstStart, end: lastActive });
        }
        inBurst = false;
      }
    }
  }
  if (inBurst && lastActive >= burstStart + 2) {
    acousticBursts.push({ start: burstStart, end: lastActive });
  }

  // Reconcile acousticBursts count with clauseGroups count when minor pause mismatches occur:
  // - If speaker took an extra mid-clause pause, merge the pair separated by the smallest gap.
  // - If speaker ran two clauses together without a >=115ms silence, split the longest burst at its deepest valley.
  const alignedBursts = acousticBursts.map((b) => ({ ...b }));
  if (clauseGroups.length > 1 && alignedBursts.length >= 1) {
    while (alignedBursts.length > clauseGroups.length && alignedBursts.length > 1) {
      let minGap = Infinity;
      let mergeIdx = 0;
      for (let g = 0; g < alignedBursts.length - 1; g++) {
        const gap = alignedBursts[g + 1].start - alignedBursts[g].end;
        if (gap < minGap) {
          minGap = gap;
          mergeIdx = g;
        }
      }
      alignedBursts[mergeIdx].end = alignedBursts[mergeIdx + 1].end;
      alignedBursts.splice(mergeIdx + 1, 1);
    }

    const totalClauseW = clauseGroups.reduce((s, c) => s + c.estWeight, 0) || 1;
    let guard = 0;
    while (alignedBursts.length < clauseGroups.length && guard++ < 16) {
      // Split the burst with the largest span relative to a single clause around its proportional internal valley
      let bestIdx = 0;
      let bestSpan = -1;
      for (let g = 0; g < alignedBursts.length; g++) {
        const span = alignedBursts[g].end - alignedBursts[g].start;
        if (span > bestSpan) {
          bestSpan = span;
          bestIdx = g;
        }
      }
      const target = alignedBursts[bestIdx];
      const span = target.end - target.start;
      if (span < 12) break;
      const ratioHint = Math.max(0.25, Math.min(0.75, clauseGroups[Math.min(clauseGroups.length - 1, bestIdx)].estWeight / (totalClauseW / alignedBursts.length)));
      const midGuess = Math.round(target.start + span * Math.max(0.3, Math.min(0.7, ratioHint * 0.5)));
      const searchRad = Math.max(3, Math.floor(span * 0.22));
      const sLo = Math.max(target.start + 4, midGuess - searchRad);
      const sHi = Math.min(target.end - 4, midGuess + searchRad);
      let minOpen = Infinity;
      let splitAt = midGuess;
      for (let k = sLo; k <= sHi; k++) {
        if (frames[k].openness < minOpen) {
          minOpen = frames[k].openness;
          splitAt = k;
        }
      }
      const rightBurst = { start: splitAt + 1, end: target.end };
      target.end = Math.max(target.start + 2, splitAt);
      alignedBursts.splice(bestIdx + 1, 0, rightBurst);
    }
  }

  // Balanced active-time + onset-flux accumulation so held loud vowels don't steal subsequent syllables' time
  const cumTempo = new Float64Array(frameCount);
  const frameClauseProgress = new Float64Array(frameCount);
  const frameClauseIndex = new Int32Array(frameCount).fill(-1);

  const canAnchorClauses =
    clauseGroups.length > 1 &&
    alignedBursts.length === clauseGroups.length;

  let running = 0;
  for (let i = 0; i < frameCount; i++) {
    const o = frames[i].openness;
    const prevO = i >= 2 ? frames[i - 2].openness : 0;
    const onsetFlux = o > prevO ? Math.min(0.45, (o - prevO) * 1.4) : 0;
    // Acoustic energy (RMS-derived dB) participates in syllable timing so a
    // loud, held vowel cannot silently swallow the following quiet syllable.
    const energy = Math.max(0, Math.min(1, (frames[i].volumeDb + 52) / 30));
    if (o >= 0.035) {
      running += 0.48 + Math.pow(o, 0.35) * 0.22 + energy * 0.12 + onsetFlux * 0.32;
    }
    cumTempo[i] = running;
  }

  if (running <= 0.001) {
    return timeline;
  }

  if (canAnchorClauses) {
    for (let g = 0; g < alignedBursts.length; g++) {
      const seg = alignedBursts[g];
      const segStartE = seg.start > 0 ? cumTempo[seg.start - 1] : 0;
      const segSpanE = Math.max(0.001, cumTempo[seg.end] - segStartE);
      const nextSegStart =
        g + 1 < alignedBursts.length ? alignedBursts[g + 1].start : frameCount;
      for (let i = seg.start; i < nextSegStart; i++) {
        frameClauseIndex[i] = g;
        frameClauseProgress[i] = Math.max(
          0,
          Math.min(0.9999, (cumTempo[i] - segStartE) / segSpanE)
        );
      }
    }
    // Fill any initial pre-speech frames cleanly to clause 0
    for (let i = 0; i < alignedBursts[0].start; i++) {
      frameClauseIndex[i] = 0;
      frameClauseProgress[i] = 0;
    }

    // Nucleus-aware within-clause remapping: snap acoustic vowel peaks onto
    // the weight centres of vowel visemes. This replaces pure weight-proportional
    // drift inside a clause, where a held vowel could push the next consonant
    // early and make the mouth "speech-sync by average" rather than by syllable.
    const minNucleusSpacing = Math.max(4, Math.round(timeline.fps * 0.085));
    for (let g = 0; g < alignedBursts.length; g++) {
      const seg = alignedBursts[g];
      const visemes = clauseGroups[g].visemes;
      if (visemes.length < 2) continue;

      let totalW = 0;
      for (const v of visemes) totalW += v.weight;
      if (totalW <= 0) continue;
      const vowelCentres: number[] = [];
      let accW = 0;
      for (const v of visemes) {
        const isVowelNucleus =
          v.openness >= 0.42 && v.lipPress < 0.4 && (v.labiodental ?? 0) < 0.3;
        if (isVowelNucleus) vowelCentres.push((accW + v.weight * 0.5) / totalW);
        accW += v.weight;
      }
      if (vowelCentres.length < 2) continue;

      const nuclei: number[] = [];
      let lastNucleus = seg.start - minNucleusSpacing;
      for (let i = seg.start + 1; i < seg.end; i++) {
        const o = frames[i].openness;
        const nextO = frames[i + 1]?.openness ?? 0;
        const prevO = frames[i - 1].openness;
        const energy = Math.max(0, Math.min(1, (frames[i].volumeDb + 52) / 30));
        if (
          o >= 0.17 &&
          o >= prevO &&
          o > nextO &&
          o + energy * 0.18 >= 0.24 &&
          i - lastNucleus >= minNucleusSpacing
        ) {
          nuclei.push(i);
          lastNucleus = i;
        }
      }

      const tolerance = Math.max(1, Math.round(vowelCentres.length * 0.4));
      if (nuclei.length < 2 || Math.abs(nuclei.length - vowelCentres.length) > tolerance) {
        continue;
      }

      const clauseEnd =
        g + 1 < alignedBursts.length ? alignedBursts[g + 1].start : frameCount;
      const lastNucleusIdx = nuclei.length - 1;
      for (let i = seg.start; i < clauseEnd; i++) {
        let p: number;
        if (i <= nuclei[0]) {
          const span = Math.max(1, nuclei[0] - seg.start);
          p = vowelCentres[0] * Math.max(0, (i - seg.start) / span);
        } else if (i >= nuclei[lastNucleusIdx]) {
          const span = Math.max(1, clauseEnd - nuclei[lastNucleusIdx]);
          const u = quintic01(Math.min(1, (i - nuclei[lastNucleusIdx]) / span));
          const lastCentre = vowelCentres[Math.min(lastNucleusIdx, vowelCentres.length - 1)];
          p = lastCentre + (1 - lastCentre) * u;
        } else {
          let k = 0;
          while (k < lastNucleusIdx && i > nuclei[k + 1]) k++;
          const span = Math.max(1, nuclei[k + 1] - nuclei[k]);
          const u = quintic01(Math.max(0, Math.min(1, (i - nuclei[k]) / span)));
          const from = vowelCentres[Math.min(k, vowelCentres.length - 1)];
          const to = vowelCentres[Math.min(k + 1, vowelCentres.length - 1)];
          p = from + (to - from) * u;
        }
        // Lock tightly to true acoustic vowel nuclei while preserving tempo fluidity between beats
        frameClauseProgress[i] = Math.max(
          0,
          Math.min(0.9999, p * 0.82 + frameClauseProgress[i] * 0.18)
        );
      }
    }
  }

  // Mandarin: one character is one syllable, so pin each to its own audio segment.
  let syllableAnchored = false;
  const words = schedule.words.filter((w) => w.visemes.length > 0);
  if (words.every((w) => w.visemes[0].zh)) {
    const openEnv = new Float32Array(frameCount);
    for (let i = 0; i < frameCount; i++) openEnv[i] = frames[i].openness;
    const segments = findSyllableSegments(openEnv, timeline.fps, words.length);
    if (segments) {
      let group = 0;
      let before = 0;
      let groupWeight = clauseGroups[0].visemes.reduce((t, v) => t + v.weight, 0);
      let used = 0;
      for (let k = 0; k < words.length; k++) {
        if (used >= clauseGroups[group].visemes.length) {
          group++;
          used = 0;
          before = 0;
          groupWeight = clauseGroups[group].visemes.reduce((t, v) => t + v.weight, 0);
        }
        used += words[k].visemes.length;
        const weight = words[k].visemes.reduce((t, v) => t + v.weight, 0);
        const { start, end } = segments[k];
        const next = k + 1 < segments.length ? segments[k + 1].start : frameCount;
        for (let i = k === 0 ? 0 : start; i < next; i++) {
          const u = Math.max(0, Math.min(0.999, (i - start) / Math.max(1, end - start)));
          frameClauseIndex[i] = group;
          frameClauseProgress[i] = (before + u * weight) / Math.max(1e-6, groupWeight);
        }
        before += weight;
      }
      syllableAnchored = true;
    }
  }

  const valleyRadius = Math.max(2, Math.round(timeline.fps * 0.05));
  const invRunning = 1 / running;
  const _tlPhScratch: PhonemeViseme = { ..._emptyPhVis };

  const samplePhonemeAtIdx = (frameIdx: number, out: PhonemeViseme = _tlPhScratch): PhonemeViseme => {
    if (canAnchorClauses || syllableAnchored) {
      const gIdx = frameClauseIndex[frameIdx];
      if (gIdx >= 0 && gIdx < clauseGroups.length) {
        return sampleVisemesAtProgressInto(
          clauseGroups[gIdx].visemes,
          frameClauseProgress[frameIdx],
          frames[frameIdx].speechRate,
          out
        );
      }
    }
    const p = Math.max(0, Math.min(0.9999, cumTempo[frameIdx] * invRunning));
    return sampleVisemesAtProgressInto(allVisemes, p, frames[frameIdx].speechRate, out);
  };

  // Separate "how loud is this syllable" from "where are we inside it". The
  // phoneme sets the aperture height; audio only shapes rise/fall around it.
  const peakRadius = Math.max(2, Math.round(timeline.fps * 0.11));
  const localPeak = new Float32Array(frameCount);
  const peakDq = new Int32Array(frameCount);
  let pHead = 0;
  let pTail = 0;
  let pR = 0;
  let voicedCount = 0;
  for (let i = 0; i < frameCount; i++) {
    const wEnd = Math.min(frameCount - 1, i + peakRadius);
    while (pR <= wEnd) {
      const val = frames[pR].openness;
      while (pTail > pHead && frames[peakDq[pTail - 1]].openness <= val) pTail--;
      peakDq[pTail++] = pR++;
    }
    const wStart = i - peakRadius;
    while (pHead < pTail && peakDq[pHead] < wStart) pHead++;
    const pk = frames[peakDq[pHead]].openness;
    localPeak[i] = pk;
    if (pk > 0.08) voicedCount++;
  }
  let refPeak = 0.6;
  if (voicedCount > 0) {
    const voicedPeaks = new Float32Array(voicedCount);
    let vp = 0;
    for (let i = 0; i < frameCount; i++) {
      if (localPeak[i] > 0.08) voicedPeaks[vp++] = localPeak[i];
    }
    voicedPeaks.sort();
    refPeak = voicedPeaks[Math.floor(voicedCount * 0.75)];
  }

  // Pre-cache per-frame phoneme lipPress/labiodental lazily so +/-50ms valley scans never re-sample
  const cachedPhonPress = new Float32Array(frameCount);
  const cachedPhonLabio = new Float32Array(frameCount);
  const neighborScratch: PhonemeViseme = { ..._emptyPhVis, tongue: { ...REST_TONGUE } };
  const hasCachedNeighbor = new Uint8Array(frameCount);
  const getNeighborClosure = (k: number): number => {
    if (!hasCachedNeighbor[k]) {
      const ph = samplePhonemeAtIdx(k, neighborScratch);
      cachedPhonPress[k] = ph.lipPress;
      cachedPhonLabio[k] = ph.labiodental ?? 0;
      hasCachedNeighbor[k] = 1;
    }
    return cachedPhonPress[k];
  };

  // Build fused scalar channels in typed arrays + auxiliary visual channels, avoiding double object clones & IIFEs
  const fOpen = new Float32Array(frameCount);
  const fSpread = new Float32Array(frameCount);
  const fRound = new Float32Array(frameCount);
  const fLift = new Float32Array(frameCount);
  const fCurl = new Float32Array(frameCount);
  const fBlade = new Float32Array(frameCount);
  const fProt = new Float32Array(frameCount);
  const fPress = new Float32Array(frameCount);
  const fLabio = new Float32Array(frameCount);
  const fSens = new Float32Array(frameCount);
  const fTeethGap = new Float32Array(frameCount);
  const fTongueBack = new Float32Array(frameCount);
  const fTongueArr: Array<TongueArticulation | undefined> = new Array(frameCount);
  const fEdgeA: Array<VisemeState['phonemeEdgeA']> = new Array(frameCount);
  const fEdgeB: Array<VisemeState['phonemeEdgeB']> = new Array(frameCount);
  const fEdgeWA = new Float32Array(frameCount);
  const fEdgeWB = new Float32Array(frameCount);

  for (let idx = 0; idx < frameCount; idx++) {
    const frame = frames[idx];
    const openFade = Math.min(1, Math.max(0, (frame.openness - 0.015) / 0.055));
    const isStopValley = frame.lipPress > 0.22 && cumTempo[idx] > 0 && cumTempo[idx] < running;
    if (openFade <= 0 && !isStopValley) {
      // Between syllables the acoustic envelope dips, but the mouth must
      // glide phoneme-to-phoneme, not fall back to the idle pose: carry the
      // phoneme shape through mid-utterance valleys (real pauses at the
      // edges still rest). Closure phonemes keep their seal via lipPress.
      const midSpeech = cumTempo[idx] > 0 && cumTempo[idx] < running && localPeak[idx] > 0.035;
      const valleyPhon = midSpeech ? samplePhonemeAtIdx(idx, _tlPhScratch) : null;
      const carry = valleyPhon && valleyPhon.lipPress < 0.5 && (valleyPhon.labiodental ?? 0) < 0.5 ? 0.62 : 0;
      fOpen[idx] = Math.max(frame.openness, valleyPhon ? valleyPhon.openness * 0.38 * (carry / 0.62) : 0);
      fSpread[idx] = frame.spread * (1 - carry) + (valleyPhon ? valleyPhon.spread * carry : 0);
      fRound[idx] = Math.max(frame.roundness, valleyPhon ? valleyPhon.roundness * carry : 0);
      fLift[idx] = valleyPhon?.tongueLift ?? 0.04;
      fCurl[idx] = valleyPhon?.tongueCurl ?? 0;
      fBlade[idx] = valleyPhon?.tongueBlade ?? 0;
      fProt[idx] = valleyPhon?.tongueProtrusion ?? 0;
      fPress[idx] = Math.max(frame.lipPress * 0.45, valleyPhon?.lipPress ?? 0);
      fLabio[idx] = valleyPhon?.labiodental ?? 0;
      fSens[idx] = frame.soundSensitivity ?? 1.0;
      fTeethGap[idx] = fOpen[idx] * 0.8;
      fTongueBack[idx] = valleyPhon ? resolveTongueBack(valleyPhon) : 0;
      fTongueArr[idx] = { ...(valleyPhon ? deriveTongue(valleyPhon) : REST_TONGUE) };
      continue;
    }

    const phon = samplePhonemeAtIdx(idx, _tlPhScratch);
    if (!hasCachedNeighbor[idx]) {
      cachedPhonPress[idx] = phon.lipPress;
      cachedPhonLabio[idx] = phon.labiodental ?? 0;
      hasCachedNeighbor[idx] = 1;
    }

    // Local +/-50ms acoustic stop-valley snapping for bilabial M/B/P and labiodental F/V closures
    let phonLipPress = phon.lipPress;
    let phonLabio = phon.labiodental ?? 0;
    let phonOpenness = phon.openness;
    if (frame.openness < 0.20 && (phonLipPress < 0.5 || phonLabio < 0.45)) {
      let bestPress = 0;
      let bestLabio = 0;
      const dStart = Math.max(0, idx - valleyRadius);
      const dEnd = Math.min(frameCount - 1, idx + valleyRadius);
      for (let k = dStart; k <= dEnd; k++) {
        if (k === idx) continue;
        const kPress = getNeighborClosure(k);
        const kLabio = cachedPhonLabio[k];
        if (kPress >= 0.70 && kPress > bestPress) bestPress = kPress;
        if (kLabio >= 0.62 && kLabio > bestLabio) bestLabio = kLabio;
      }
      if (bestPress > 0 && frame.lipPress > 0.28) {
        phonLipPress = Math.max(phonLipPress, bestPress * 0.92);
        phonOpenness = Math.min(phonOpenness, 0.07);
      } else if (bestLabio > 0 && (frame.labiodental > 0.22 || frame.openness < 0.16)) {
        phonLabio = Math.max(phonLabio, bestLabio * 0.88);
      }
    }

    const phonSoundSens = phon.soundSensitivity ?? computePhonemeSoundSensitivity(phon);
    const customMix = phon.customMix ?? (phon.isCustom ? 1 : 0);

    // Continuous dipStrength across acoustic openness (no jump at 0.46 / 0.68)
    const dipStrength =
      0.96 -
      smooth01(0.36, 0.56, frame.openness) * 0.20 -
      smooth01(0.58, 0.78, frame.openness) * 0.40;
    const bilabialDip = 1 - phonLipPress * dipStrength;
    let blendedOpen = Math.min(1, frame.openness * bilabialDip);

    const openBlendBase = blendedOpen;
    const peak = Math.max(0.08, localPeak[idx]);
    const rawContour = Math.pow(Math.min(1, frame.openness / peak), 0.75);
    // Aperture floor between syllables: acoustic dips shape the rise/fall
    // but must not collapse a vowel/rounded target back to idle openness.
    const contourFloor =
      phonLipPress < 0.5 && phonLabio < 0.5 && (phon.roundness >= 0.5 || phonOpenness >= 0.4)
        ? 0.42
        : 0.18;
    const contour = contourFloor + (1 - contourFloor) * rawContour;
    const loud = Math.max(0.82, Math.min(1.1, 0.4 + 0.6 * (peak / Math.max(0.08, refPeak))));
    const stressGain = 0.96 + frame.stress * 0.08;
    const phonTarget = Math.min(1.05, phonOpenness * contour * loud * stressGain) * bilabialDip;
    const phonWeight = 0.85 + 0.1 * customMix;
    blendedOpen = openBlendBase * (1 - phonWeight) + phonTarget * phonWeight;
    const labioW =
      phonLabio > 0.28 && frame.openness < 0.78 && customMix < 0.65
        ? smooth01(0.28, 0.56, phonLabio) *
          (1 - smooth01(0.56, 0.78, frame.openness)) *
          (1 - smooth01(0.30, 0.65, customMix))
        : 0;
    if (labioW > 0.001) {
      const targetLabioOpen = 0.11;
      const labioPull = Math.min(0.88, phonLabio * 0.9) * labioW;
      blendedOpen = blendedOpen * (1 - labioPull) + targetLabioOpen * labioPull;
    }

    const basePhonShapeW = Math.max(
      0.78,
      Math.min(0.92, 0.82 + (frame.speechRate - 1.0) * 0.12)
    );
    const phonShapeW = basePhonShapeW + (0.97 - basePhonShapeW) * customMix;
    const audioShapeW = 1 - phonShapeW;
    const effFade = Math.max(openFade, isStopValley ? 0.24 : 0);

    const hasHighTipTarget = phon.tongueLift >= 0.62 || (phon.tongueCurl ?? 0) >= 0.55;
    const baseOpenRelax = hasHighTipTarget
      ? blendedOpen > 0.80
        ? Math.max(0.88, 1 - (blendedOpen - 0.80) * 0.55)
        : 1
      : blendedOpen > 0.45
        ? Math.max(0.0, 1 - (blendedOpen - 0.45) * 2.1)
        : 1;
    const openRelax = baseOpenRelax + (1 - baseOpenRelax) * customMix;
    const targetTongue = phon.tongueLift * openRelax;
    const targetCurl = (phon.tongueCurl ?? 0) * openRelax;
    const bladeScale = blendedOpen > 0.68 ? 0.52 + 0.48 * customMix : 1;
    const targetBlade = (phon.tongueBlade ?? 0) * bladeScale;
    const protGate = blendedOpen > 0.18 && blendedOpen < 0.56 ? 1 : customMix;
    const targetProt = (phon.tongueProtrusion ?? 0) * protGate;

    const lpOpenGate = 1 - smooth01(0.46, 0.74, frame.openness);
    const defaultLipPress = Math.max(
      frame.lipPress * 0.85,
      phonLipPress * (0.35 + 0.65 * lpOpenGate)
    );
    const fusedLipPress =
      customMix > 0.001
        ? defaultLipPress + (phonLipPress - defaultLipPress) * customMix
        : defaultLipPress;
    const labioOpenGate = 1 - smooth01(0.38, 0.64, blendedOpen);
    const defaultLabioLow = Math.max(frame.labiodental * 0.65, phonLabio);
    const defaultLabioHigh = Math.max(frame.labiodental * 0.3, phonLabio * 0.35);
    const defaultLabio = defaultLabioHigh + (defaultLabioLow - defaultLabioHigh) * labioOpenGate;
    const fusedLabio =
      customMix > 0.001
        ? defaultLabio + (phonLabio - defaultLabio) * customMix
        : defaultLabio;

    const sensWeight = 0.82 + 0.16 * customMix;
    const fusedSoundSens = Math.max(
      0.12,
      Math.min(
        1.45,
        phonSoundSens * sensWeight + (frame.soundSensitivity ?? 1.0) * (1 - sensWeight)
      )
    );

    const baseFlowRoundScale =
      Math.max(0.90, Math.min(1.0, 1.04 - Math.max(0, frame.speechRate - 1.0) * 0.14)) *
      (0.92 + Math.min(1, frame.stress) * 0.08);
    const flowRoundScale = baseFlowRoundScale + (1.0 - baseFlowRoundScale) * customMix;

    const suppressDriver = Math.max(
      smooth01(0.08, 0.24, phon.spread),
      smooth01(0.34, 0.58, phonLipPress),
      smooth01(0.34, 0.58, phonLabio),
      smooth01(0.35, 0.65, customMix)
    );
    const suppressRoundW = (1 - smooth01(0.01, 0.10, phon.roundness)) * suppressDriver;
    const rawAcousticRoundWeight = audioShapeW * (1 - 0.8 * suppressRoundW);

    const highRoundFloorW = smooth01(0.55, 0.80, phon.roundness);
    fOpen[idx] = blendedOpen;
    fSpread[idx] = frame.spread * audioShapeW + phon.spread * phonShapeW;
    fRound[idx] = Math.max(
      frame.roundness * rawAcousticRoundWeight + phon.roundness * phonShapeW * flowRoundScale,
      highRoundFloorW * phon.roundness * (0.94 + 0.06 * customMix) * Math.max(effFade, 0.92) * flowRoundScale
    );
    fLift[idx] = (targetTongue * 0.97 + frame.tongueLift * 0.03) * effFade;
    fCurl[idx] = (targetCurl * 0.97 + frame.tongueCurl * 0.03) * effFade;
    fBlade[idx] = (targetBlade * 0.94 + frame.tongueBlade * 0.06) * effFade;
    fProt[idx] = targetProt * effFade;
    fPress[idx] = fusedLipPress;
    fLabio[idx] = fusedLabio;
    fSens[idx] = fusedSoundSens;
    fTeethGap[idx] = Math.max(0, Math.min(1, resolveTeethGap(phon) * (0.35 + 0.65 * effFade) * (phonLipPress >= 0.5 ? 1 : Math.min(1.15, blendedOpen / Math.max(0.2, phonOpenness)))));
    fTongueBack[idx] = resolveTongueBack(phon) * effFade;

    const t = deriveTongue(phon);
    fTongueArr[idx] = {
      tipUp: 0.04 + (t.tipUp - 0.04) * effFade,
      tipFront: 0.45 + (t.tipFront - 0.45) * effFade,
      bladeUp: t.bladeUp * effFade,
      bodyUp: 0.25 + (t.bodyUp - 0.25) * effFade,
      bodyFront: 0.5 + (t.bodyFront - 0.5) * effFade,
      curl: t.curl * effFade,
      groove: t.groove * effFade,
      lateral: t.lateral * effFade,
    };

    if (phon.edgeA || phon.edgeB || phon.edgeAnchors) {
      fEdgeA[idx] = phon.edgeA ?? phon.edgeAnchors;
      fEdgeWA[idx] = phon.edgeA ? (phon.edgeWA ?? 0) * effFade : phon.edgeAnchors ? effFade : 0;
      fEdgeB[idx] = phon.edgeB;
      fEdgeWB[idx] = (phon.edgeWB ?? 0) * effFade;
    }
  }

  // Post-fusion zero-phase speech-rate-adaptive temporal smoothing (single output object allocation per frame)
  const lastN = frameCount - 1;
  const updatedFrames: VisemeState[] = new Array(frameCount);
  const trFastFollow = getParamValue('mouth.transition.fastFollow');

  for (let i = 0; i < frameCount; i++) {
    const frame = frames[i];
    const iM2 = i >= 2 ? i - 2 : 0;
    const iM1 = i >= 1 ? i - 1 : 0;
    const iP1 = i + 1 <= lastN ? i + 1 : lastN;
    const iP2 = i + 2 <= lastN ? i + 2 : lastN;

    const fastW = smooth01(1.06, 1.28, frame.speechRate);
    const slowW = 1 - smooth01(0.76, 0.96, frame.speechRate);
    const fastPreScale = Math.max(0.25, 1 - fastW * 0.55 * trFastFollow);
    const w0 = 0.46 + 0.06 * fastW - 0.06 * slowW;
    const w1 = 0.20 + 0.02 * slowW;
    const w2 = 0.07 - 0.03 * fastW + 0.01 * slowW;

    const oC = fOpen[i];
    const oM1 = fOpen[iM1];
    const oP1 = fOpen[iP1];
    const pC = fPress[i];
    const pM1 = fPress[iM1];
    const pP1 = fPress[iP1];
    const lC = fLabio[i];
    const lM1 = fLabio[iM1];
    const lP1 = fLabio[iP1];

    const stopW = Math.max(
      smooth01(0.38, 0.62, pC),
      smooth01(0.38, 0.62, lC)
    );
    const troughProm = (oM1 < oP1 ? oM1 : oP1) - oC;
    const peakProm = oC - (oM1 > oP1 ? oM1 : oP1);
    const extremumW = Math.max(
      smooth01(0.015, 0.065, troughProm),
      smooth01(0.015, 0.065, peakProm)
    );
    const openPreserveW = Math.max(stopW, extremumW);
    const openSideW = (0.11 - 0.025 * fastW + 0.025 * slowW) * fastPreScale;
    const openAvg = oM1 * openSideW + oC * (1 - 2 * openSideW) + oP1 * openSideW;
    const openSmoothed = openAvg + (oC - openAvg) * openPreserveW;

    const tlC = fLift[i];
    const tlM1 = fLift[iM1];
    const tlP1 = fLift[iP1];
    const avgLift =
      fLift[iM2] * w2 + tlM1 * w1 + tlC * w0 + tlP1 * w1 + fLift[iP2] * w2;
    const liftPeakW = smooth01(0.56, 0.74, tlC) * smooth01(-0.01, 0.03, tlC - Math.max(tlM1, tlP1));
    const liftTroughW = (1 - smooth01(0.06, 0.16, tlC)) * smooth01(0.30, 0.48, oC);
    let liftSmoothed = avgLift;
    if (liftPeakW > 0.001) liftSmoothed += (Math.max(avgLift, tlC * 0.96) - liftSmoothed) * liftPeakW;
    if (liftTroughW > 0.001) liftSmoothed += (Math.min(avgLift, tlC * 1.15) - liftSmoothed) * liftTroughW;

    const crC = fCurl[i];
    const crM1 = fCurl[iM1];
    const crP1 = fCurl[iP1];
    const avgCurl =
      fCurl[iM2] * w2 + crM1 * w1 + crC * w0 + crP1 * w1 + fCurl[iP2] * w2;
    const curlPeakW = smooth01(0.56, 0.74, crC) * smooth01(-0.01, 0.03, crC - Math.max(crM1, crP1));
    const curlSmoothed = avgCurl + (Math.max(avgCurl, crC * 0.96) - avgCurl) * curlPeakW;

    const blC = fBlade[i];
    const blM1 = fBlade[iM1];
    const blP1 = fBlade[iP1];
    const avgBlade =
      fBlade[iM2] * w2 + blM1 * w1 + blC * w0 + blP1 * w1 + fBlade[iP2] * w2;
    const bladePeakW = smooth01(0.58, 0.76, blC) * smooth01(-0.01, 0.03, blC - Math.max(blM1, blP1));
    const bladeSmoothed = avgBlade + (Math.max(avgBlade, blC * 0.95) - avgBlade) * bladePeakW;

    const spC = fSpread[i];
    const spM1 = fSpread[iM1];
    const spP1 = fSpread[iP1];
    const spExtW = Math.max(
      stopW,
      smooth01(0.52, 0.72, Math.abs(spC)),
      smooth01(0.02, 0.065, spC - Math.max(spM1, spP1)),
      smooth01(0.02, 0.065, Math.min(spM1, spP1) - spC)
    );
    const spSideW = (0.10 - 0.02 * fastW + 0.02 * slowW) * fastPreScale;
    const spreadAvg = spM1 * spSideW + spC * (1 - 2 * spSideW) + spP1 * spSideW;
    const spreadSmoothed = spreadAvg + (spC - spreadAvg) * spExtW;

    const rdC = fRound[i];
    const rdM1 = fRound[iM1];
    const rdP1 = fRound[iP1];
    const rdExtW = Math.max(
      stopW,
      smooth01(0.55, 0.74, rdC) * smooth01(-0.01, 0.03, rdC - Math.max(rdM1, rdP1))
    );
    const rdSideW = (0.10 - 0.02 * fastW + 0.02 * slowW) * fastPreScale;
    const roundAvg = rdM1 * rdSideW + rdC * (1 - 2 * rdSideW) + rdP1 * rdSideW;
    const roundSmoothed = roundAvg + (rdC - roundAvg) * rdExtW;

    const pressPeakW = smooth01(0.46, 0.68, pC) * smooth01(-0.01, 0.03, pC - Math.max(pM1, pP1));
    const pressSideW = (0.10 - 0.02 * fastW + 0.015 * slowW) * fastPreScale;
    const pressAvg = pM1 * pressSideW + pC * (1 - 2 * pressSideW) + pP1 * pressSideW;
    const lipPressSmoothed = pressAvg + (pC - pressAvg) * pressPeakW;

    const labioPeakW = smooth01(0.50, 0.70, lC) * smooth01(-0.01, 0.03, lC - Math.max(lM1, lP1));
    const labioAvg = lM1 * 0.18 + lC * 0.64 + lP1 * 0.18;
    const labioSmoothed = labioAvg + (lC - labioAvg) * labioPeakW;

    const sensAvg = fSens[iM1] * 0.16 + fSens[i] * 0.68 + fSens[iP1] * 0.16;
    const soundSensSmoothed = sensAvg + (fSens[i] - sensAvg) * stopW;

    const protSmoothed =
      fProt[iM2] * 0.06 +
      fProt[iM1] * 0.2 +
      fProt[i] * 0.48 +
      fProt[iP1] * 0.2 +
      fProt[iP2] * 0.06;

    const eA = fEdgeA[i];
    const eB = fEdgeB[i];
    updatedFrames[i] = {
      openness: openSmoothed,
      spread: spreadSmoothed,
      roundness: roundSmoothed,
      tongueLift: liftSmoothed,
      tongueCurl: curlSmoothed,
      tongueBlade: bladeSmoothed,
      tongueProtrusion: protSmoothed,
      lipPress: lipPressSmoothed,
      labiodental: labioSmoothed,
      speechRate: frame.speechRate,
      stress: frame.stress,
      soundSensitivity: soundSensSmoothed,
      volumeDb: frame.volumeDb,
      peakHz: frame.peakHz,
      f0Hz: frame.f0Hz,
      teethGap: fTeethGap[i],
      tongueBack: fTongueBack[i],
      tongue: fTongueArr[i],
      ...(eA || eB
        ? {
            phonemeEdgeA: eA,
            phonemeEdgeWA: fEdgeWA[i],
            phonemeEdgeB: eB,
            phonemeEdgeWB: fEdgeWB[i],
          }
        : {}),
    };
  }

  return {
    ...timeline,
    frames: applyLipDynamics(updatedFrames, timeline.fps, true),
    smoothed: true,
  };
}
