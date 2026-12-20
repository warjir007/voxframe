// Split from phonemeVisemes.ts (behaviour-preserving modularization): timeline responsibility.
import { PhonemeViseme, SpeechPlaybackTracker, SpeechVisemeSchedule, WordVisemeEntry } from './types';
import { ALVEOLAR_TAIL_N, MANDARIN_INITIAL_RULES, MEDIAL_I, MEDIAL_U, MEDIAL_V, NEUTRAL_CJK_PARTICLES, VELAR_TAIL_NG, buildCjkPinyinOverrides, isCjkChar } from './mandarin';
import { wordToVisemes } from './english';
import { _emptyPhVis, _visScratch, _visScratchA, _visScratchB, _visScratchCorner, _visScratchJaw, _visScratchLip, computePhonemeSoundSensitivity, computeWordSoundGain, interpArticulationInto, quintic01 } from './core';
import { resolveMandarinPhoneme } from './customLibrary';
import { PrecomputedAudioTimeline, VISUAL_AUDIO_LEAD_SEC, VisemeState, applyDynamicSensitivityCurve, createEmptyVisemeState } from '../audioFeatures';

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

  const seq: PhonemeViseme[] = [];
  // Coarticulatory anticipatory rounding: when the upcoming final is rounded (O/U/ü, e.g. "不/多/国"),
  // non-labial onsets smoothly begin gathering lips forward early while preserving tongue contact & crisp M/B/P/F seals.
  if (initial && MANDARIN_INITIAL_RULES[initial]) {
    const baseInitial = resolveMandarinPhoneme(initial, MANDARIN_INITIAL_RULES[initial]);
    if (initial === 'w') {
      if (final === 'o') {
        seq.push({ ...resolveMandarinPhoneme('w', MEDIAL_U), openness: 0.42, spread: -0.72, roundness: 0.86, weight: 0.30 });
      } else if (final !== 'u') {
        seq.push({ ...resolveMandarinPhoneme('w', MEDIAL_U) });
      }
    } else if (initial === 'y' && (final.startsWith('v') || final === 'i' || final === 'in' || final === 'ing')) {
      // y + u* spells zero-initial ü directly; y + i* spells zero-initial [i] directly without double beat
    } else if (isPalatalRounded) {
      // j/q/x before ü: keep palatal blade arch crisp while gathering lips forward into ü
      seq.push({ ...baseInitial, spread: -0.35, roundness: 0.48 });
    } else if (hasRoundedFollow && !isLabialCarrier) {
      // Anticipatory rounding before u/uo/o/ong/ou/ao (e.g. 多, 走, 国)
      seq.push({
        ...baseInitial,
        spread: isRetroflexCarrier ? -0.28 : -0.24,
        roundness: isRetroflexCarrier ? 0.42 : 0.38,
      });
    } else {
      seq.push({ ...baseInitial, roundness: 0.0 });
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
      seq.push({ ...MEDIAL_I });
      core = core.slice(1);
      hasMedialIorV = true;
    } else if (core[0] === 'u' && core !== 'ui') {
      const uMedialRound = core === 'uo' ? 0.88 : 0.84;
      seq.push(
        isRetroflexCarrier
          ? { ...MEDIAL_U, roundness: uMedialRound, tongueLift: 0.62, tongueCurl: 0.72, tongueBlade: 0.16 }
          : { ...MEDIAL_U, roundness: uMedialRound }
      );
      core = core.slice(1);
      hasMedialU = true;
    } else if (core[0] === 'v' && core.length > 1) {
      seq.push({ ...MEDIAL_V });
      core = core.slice(1);
      hasMedialIorV = true;
    }
  }

  const wScale = coda ? 0.8 : 1.0;

  switch (core) {
    case 'a':
      if (coda === 'n' && hasMedialIorV) {
        // -ian / -üan: fronted [ɛ] between E and A
        seq.push({ openness: 0.62, spread: 0.38, roundness: 0.0, tongueLift: 0.08, tongueCurl: 0, tongueBlade: 0.34, tongueProtrusion: 0, lipPress: 0.0, labiodental: 0, weight: 0.98 * wScale });
      } else {
        // A 啊: 1.0 / 0, wide open, visible tongue
        const baseA = resolveMandarinPhoneme('a', { openness: 1.0, spread: 0.0, roundness: 0.0, tongueLift: 0.0, tongueCurl: 0, tongueBlade: 0.04, tongueProtrusion: 0, lipPress: 0.0, labiodental: 0, weight: 1.12 });
        seq.push({ ...baseA, weight: baseA.weight * wScale });
      }
      break;
    case 'o':
      if (coda === 'ng') {
        // -ong / -iong: vertical oval rounded O
        const isIong = initial === 'y' || hasMedialIorV;
        const baseO = resolveMandarinPhoneme('o', { openness: 0.58, spread: -0.60, roundness: 0.88, tongueLift: 0.0, tongueCurl: 0, tongueBlade: isIong ? 0.14 : 0.04, tongueProtrusion: 0, lipPress: 0.0, labiodental: 0, weight: 1.02 });
        seq.push({ ...baseO, tongueBlade: isIong ? Math.max(baseO.tongueBlade ?? 0, 0.14) : baseO.tongueBlade, weight: baseO.weight * wScale });
      } else {
        // O 哦: 0.6 / -0.6, vertical oval, slight forward protrusion
        if (isLabialCarrier) {
          seq.push({ ...MEDIAL_U, openness: 0.36, spread: -0.72, roundness: 0.86, weight: 0.26 });
        }
        const baseO = resolveMandarinPhoneme('o', { openness: 0.6, spread: -0.6, roundness: 0.92, tongueLift: 0.0, tongueCurl: 0, tongueBlade: 0.04, tongueProtrusion: 0, lipPress: 0.0, labiodental: 0, weight: 1.08 });
        seq.push({ ...baseO, weight: (isLabialCarrier ? Math.min(baseO.weight, 0.94) : baseO.weight) * wScale });
      }
      break;
    case 'e':
      if (hasMedialIorV) {
        // ie / üe: E 诶 0.5 / 0.5
        const baseE = resolveMandarinPhoneme('e', { openness: 0.5, spread: 0.5, roundness: 0.0, tongueLift: 0.1, tongueCurl: 0, tongueBlade: 0.36, tongueProtrusion: 0, lipPress: 0.0, labiodental: 0, weight: 0.98 });
        seq.push({ ...baseE, weight: baseE.weight * wScale });
      } else if (hasMedialU) {
        seq.push({ openness: 0.48, spread: 0.10, roundness: 0.28, tongueLift: 0.06, tongueCurl: 0, tongueBlade: 0.2, tongueProtrusion: 0, lipPress: 0.0, labiodental: 0, weight: 0.92 * wScale });
      } else {
        // E 诶: 0.5 / 0.5, upper teeth visible
        const baseE = resolveMandarinPhoneme('e', { openness: 0.5, spread: 0.5, roundness: 0.0, tongueLift: 0.06, tongueCurl: 0, tongueBlade: 0.22, tongueProtrusion: 0, lipPress: 0.0, labiodental: 0, weight: 1.0 });
        seq.push({ ...baseE, weight: baseE.weight * wScale });
      }
      break;
    case 'i':
      if (isRetroflexCarrier && !coda) {
        seq.push({ ...resolveMandarinPhoneme('zhi_i', { openness: 0.26, spread: 0.0, roundness: 0.04, tongueLift: 0.82, tongueCurl: 0.94, tongueBlade: 0.16, tongueProtrusion: 0, lipPress: 0.0, labiodental: 0, weight: 0.96 }) });
      } else if (isDentalCarrier && !coda) {
        seq.push({ ...resolveMandarinPhoneme('zi_i', { openness: 0.18, spread: 0.52, roundness: 0.0, tongueLift: 0.16, tongueCurl: 0, tongueBlade: 0.42, tongueProtrusion: 0, lipPress: 0.0, labiodental: 0, weight: 0.96 }) });
      } else {
        // I 衣: 0.2 / 1.0, corners pulled back, upper & lower teeth close
        const baseI = resolveMandarinPhoneme('i', { openness: 0.2, spread: 1.0, roundness: 0.0, tongueLift: 0.12, tongueCurl: 0, tongueBlade: 0.8, tongueProtrusion: 0, lipPress: 0.0, labiodental: 0, weight: 1.0 });
        seq.push({ ...baseI, weight: baseI.weight * wScale });
      }
      break;
    case 'u':
      if (coda === 'n') {
        seq.push({ openness: 0.28, spread: -0.88, roundness: 0.90, tongueLift: 0.04, tongueCurl: isRetroflexCarrier ? 0.45 : 0, tongueBlade: 0.08, tongueProtrusion: 0, lipPress: 0.0, labiodental: 0, weight: 0.58 });
        seq.push({ openness: 0.30, spread: 0.05, roundness: 0.25, tongueLift: 0.38, tongueCurl: isRetroflexCarrier ? 0.2 : 0, tongueBlade: 0.12, tongueProtrusion: 0, lipPress: 0.0, labiodental: 0, weight: 0.34 });
      } else {
        // U 呜: 0.25 / -1.0, small round mouth, lips pursed forward
        const baseU = resolveMandarinPhoneme('u', { openness: 0.25, spread: -1.0, roundness: 0.96, tongueLift: 0.02, tongueCurl: isRetroflexCarrier ? 0.35 : 0, tongueBlade: 0.08, tongueProtrusion: 0, lipPress: 0.0, labiodental: 0, weight: 1.04 });
        seq.push({ ...baseU, tongueCurl: isRetroflexCarrier ? Math.max(baseU.tongueCurl ?? 0, 0.35) : baseU.tongueCurl, weight: baseU.weight * wScale });
      }
      break;
    case 'v': {
      // ü 鱼: 0.25 / -1.0, tightest forward round mouth
      const baseV = resolveMandarinPhoneme('ü', { openness: 0.25, spread: -1.0, roundness: 1.0, tongueLift: 0.1, tongueCurl: 0, tongueBlade: 0.64, tongueProtrusion: 0, lipPress: 0.0, labiodental: 0, weight: 1.04 });
      seq.push({ ...baseV, weight: baseV.weight * wScale });
      break;
    }
    case 'ai':
      // Diphthong A -> I: primary onset stays ~68% then glides cleanly to I
      seq.push({ openness: 1.0, spread: 0.0, roundness: 0.0, tongueLift: 0.02, tongueCurl: 0, tongueBlade: 0.06, tongueProtrusion: 0, lipPress: 0.0, weight: 0.72 });
      seq.push({ openness: 0.2, spread: 1.0, roundness: 0.0, tongueLift: 0.12, tongueCurl: 0, tongueBlade: 0.72, tongueProtrusion: 0, lipPress: 0.0, weight: 0.36 });
      break;
    case 'ei':
      if (hasMedialU) {
        seq.push({ openness: 0.38, spread: -0.58, roundness: 0.74, tongueLift: 0.08, tongueCurl: 0, tongueBlade: 0.36, tongueProtrusion: 0, lipPress: 0.0, weight: 0.56 });
      } else {
        // Diphthong E -> I: primary E ~68%, glides to I
        seq.push({ openness: 0.5, spread: 0.5, roundness: 0.0, tongueLift: 0.1, tongueCurl: 0, tongueBlade: 0.44, tongueProtrusion: 0, lipPress: 0.0, weight: 0.72 });
      }
      seq.push({ openness: 0.2, spread: 1.0, roundness: 0.0, tongueLift: 0.12, tongueCurl: 0, tongueBlade: 0.76, tongueProtrusion: 0, lipPress: 0.0, weight: 0.36 });
      break;
    case 'ao':
      // Diphthong A -> O: primary A ~68%, glides cleanly into rounded O tail
      seq.push({ openness: 1.0, spread: 0.0, roundness: 0.0, tongueLift: 0.02, tongueCurl: 0, tongueBlade: 0.06, tongueProtrusion: 0, lipPress: 0.0, weight: 0.72 });
      seq.push({ openness: 0.6, spread: -0.6, roundness: 0.90, tongueLift: 0.02, tongueCurl: 0, tongueBlade: 0.08, tongueProtrusion: 0, lipPress: 0.0, weight: 0.38 });
      break;
    case 'ou':
      // Diphthong O -> U: primary O ~68%, glides smoothly into forward pursed U tail
      seq.push({ openness: 0.6, spread: -0.6, roundness: 0.90, tongueLift: 0.02, tongueCurl: 0, tongueBlade: 0.08, tongueProtrusion: 0, lipPress: 0.0, weight: 0.72 });
      seq.push({ openness: 0.25, spread: -1.0, roundness: 0.98, tongueLift: 0.04, tongueCurl: 0, tongueBlade: 0.12, tongueProtrusion: 0, lipPress: 0.0, weight: 0.38 });
      break;
    case 'iu':
      // iu / iou: I onset -> forward pursed U/O tail
      seq.push({ openness: 0.22, spread: 0.85, roundness: 0.0, tongueLift: 0.12, tongueCurl: 0, tongueBlade: 0.7, tongueProtrusion: 0, lipPress: 0.0, weight: 0.38 });
      seq.push({ openness: 0.28, spread: -0.90, roundness: 0.95, tongueLift: 0.02, tongueCurl: 0, tongueBlade: 0.08, tongueProtrusion: 0, lipPress: 0.0, weight: 0.72 });
      break;
    case 'ui':
      // ui / uei: U onset -> spread I tail
      seq.push({ openness: 0.28, spread: -0.88, roundness: 0.90, tongueLift: 0.02, tongueCurl: isRetroflexCarrier ? 0.45 : 0, tongueBlade: 0.08, tongueProtrusion: 0, lipPress: 0.0, weight: 0.56 });
      seq.push({ openness: 0.2, spread: 1.0, roundness: 0.0, tongueLift: 0.12, tongueCurl: 0, tongueBlade: 0.76, tongueProtrusion: 0, lipPress: 0.0, weight: 0.52 });
      break;
    case 'er':
      seq.push({ ...resolveMandarinPhoneme('er', { openness: 0.42, spread: 0.0, roundness: 0.14, tongueLift: 0.78, tongueCurl: 0.94, tongueBlade: 0.18, tongueProtrusion: 0, lipPress: 0.0, weight: 1.0 }) });
      break;
    default:
      seq.push({ openness: 0.5, spread: 0.2, roundness: 0.0, tongueLift: 0.06, tongueCurl: 0, tongueBlade: 0.18, tongueProtrusion: 0, lipPress: 0.0, weight: 0.9 });
      break;
  }

  if (coda === 'n') {
    const baseN = resolveMandarinPhoneme('-n', ALVEOLAR_TAIL_N);
    seq.push(
      core === 'v'
        ? { ...baseN, spread: -0.25, roundness: 0.46 }
        : core === 'u'
          ? { ...baseN, spread: 0.08, roundness: 0.12 }
          : { ...baseN }
    );
  } else if (coda === 'ng') {
    const baseNg = resolveMandarinPhoneme('-ng', VELAR_TAIL_NG);
    seq.push(
      core === 'o'
        ? { ...baseNg, openness: 0.42, spread: -0.45, roundness: 0.58 }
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
export function buildSpeechVisemeSchedule(text: string): SpeechVisemeSchedule {
  const words: WordVisemeEntry[] = [];
  // Phrase-level pinyin overrides fix polyphonic characters (银行 vs 行业, ...)
  // before the one-character-per-word tokenizer discards the surrounding context.
  const cjkOverrides = buildCjkPinyinOverrides(text);
  // Match CJK single characters OR Latin alphanumeric word tokens + trailing punctuation (including ellipses, dashes, pauses)
  const tokenRegex = /([\u4e00-\u9fff\u3400-\u4dbf]|[A-Za-z0-9'’-]+)([,.;!?，。！？、:：…—–-]*)/g;
  let match: RegExpExecArray | null;
  let cursorSec = 0;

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
    let estDurationSec = isCjk
      ? Math.max(0.19, 0.21 * wordText.length)
      : Math.max(0.14, Math.min(0.8, totalWeight * 0.08 + 0.035));

    const isHesitationPause = /[…—]|\.{2,}|-{2,}/.test(punct);
    const isHesitationWord =
      /^(um|uh|er|erm|ah|well|hmm|eh|actually|honestly|嗯|额|那个|其实|就是|这)$/i.test(wordText);

    if (isHesitationWord) {
      estDurationSec *= 1.25;
    }

    // Connected syllables (<200ms) transition directly without returning to rest; punctuation >=200ms relaxes to rest
    let pauseAfterSec = isCjk ? 0.032 : 0.04;
    if (isHesitationPause) {
      pauseAfterSec = isCjk ? 0.54 : 0.64;
    } else if (/[.!?。！？]/.test(punct)) {
      pauseAfterSec = 0.42;
    } else if (/[,;，、:：]/.test(punct)) {
      pauseAfterSec = 0.24;
    }

    if (isHesitationWord && !punct) {
      pauseAfterSec = Math.max(pauseAfterSec, 0.36);
    }

    words.push({
      charStart,
      charEnd,
      text: wordText,
      visemes,
      wordGain,
      estDurationSec,
      pauseAfterSec,
      startSec: cursorSec,
    });

    cursorSec += estDurationSec + pauseAfterSec;
  }

  // Stress/light syllable prosody pass for Mandarin reduplication (e.g. "妈妈"/"爸爸") & particles +
  // cross-syllable coarticulation (if next syllable opens rounded O/U, pre-round current vowel/tail slightly).
  for (let i = 0; i < words.length; i++) {
    const w = words[i];
    const prev = i > 0 ? words[i - 1] : null;
    const isReduplicatedLight =
      prev !== null &&
      prev.pauseAfterSec < 0.2 &&
      w.text.length === 1 &&
      isCjkChar(w.text[0]) &&
      prev.text === w.text;
    const isNeutralCjkParticle =
      w.text.length === 1 && NEUTRAL_CJK_PARTICLES.has(w.text);

    if (isReduplicatedLight || isNeutralCjkParticle) {
      // Light syllable ~0.42..0.48 while stressed syllable stays ~0.88..1.0
      w.wordGain = 0.44;
    } else if (isCjkChar(w.text[0])) {
      w.wordGain = Math.max(0.84, Math.min(1.0, w.wordGain ?? 0.94));
    }

    // Cross-syllable O/U rounding anticipation when next character immediately follows (<0.20s)
    if (i + 1 < words.length && w.pauseAfterSec < 0.2) {
      const next = words[i + 1];
      const nextLead = next.visemes[0];
      const nextMain = next.visemes.find((v) => v.lipPress < 0.5 && (v.labiodental ?? 0) < 0.5) ?? nextLead;
      if (nextMain && nextMain.roundness >= 0.72 && w.visemes.length > 0) {
        const lastIdx = w.visemes.length - 1;
        const lastV = w.visemes[lastIdx];
        if (lastV.lipPress < 0.5 && (lastV.labiodental ?? 0) < 0.5 && lastV.roundness < 0.35) {
          w.visemes[lastIdx] = {
            ...lastV,
            roundness: Math.max(lastV.roundness, 0.32),
            spread: lastV.spread > 0.2 ? lastV.spread * 0.5 : Math.min(lastV.spread, -0.22),
          };
        }
      }
    }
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
  return out;
}

export function sampleVisemesAtProgressInto(
  visemes: PhonemeViseme[],
  progress01: number,
  speechRate: number,
  out: PhonemeViseme
): PhonemeViseme {
  if (visemes.length === 0) return copyPhonemeVisemeInto(_emptyPhVis, out);
  if (visemes.length === 1) return copyPhonemeVisemeInto(visemes[0], out);

  // Fast speech (>1.32x): omit minor secondary codas/glides while preserving vowels and M/B/P/F
  let effLen = visemes.length;
  if (speechRate > 1.34 && visemes.length >= 3 && !isKeyViseme(visemes[visemes.length - 1])) {
    effLen = visemes.length - 1;
  }

  let totalW = 0;
  for (let i = 0; i < effLen; i++) totalW += visemes[i].weight;
  const targetW = Math.max(0, Math.min(totalW - 0.0001, progress01 * totalW));

  let acc = 0;
  for (let i = 0; i < effLen; i++) {
    const v = visemes[i];
    const nextAcc = acc + v.weight;
    if (targetW <= nextAcc || i === effLen - 1) {
      const localT = (targetW - acc) / Math.max(0.001, v.weight);
      const next = visemes[Math.min(effLen - 1, i + 1)];
      // Bilabial M/B/P keeps a solid crisp seal hold plateau (~55..75ms) before bursting open cleanly
      const isBilabialHold = v.lipPress >= 0.72 && i < effLen - 1;
      const isNextBilabial = next.lipPress >= 0.72 && i < effLen - 1;
      const blendStart = isBilabialHold
        ? 0.56
        : isNextBilabial
          ? 0.64
          : Math.max(0.32, Math.min(0.56, 0.44 + (speechRate - 1.0) * 0.08));
      const blendDenom = Math.max(0.14, 1 - blendStart);
      const rawBlend = localT > blendStart ? (localT - blendStart) / blendDenom : 0;
      return interpArticulationInto(v, next, rawBlend, out);
    }
    acc = nextAcc;
  }

  return copyPhonemeVisemeInto(visemes[effLen - 1], out);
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
  let idx = words.length - 1;
  for (let i = 0; i < words.length; i++) {
    const w = words[i];
    if (sec < w.startSec + w.estDurationSec + w.pauseAfterSec) {
      idx = i;
      break;
    }
  }
  const entry = words[idx];
  const nextEntry = idx + 1 < words.length ? words[idx + 1] : null;
  const wordGain = entry.wordGain ?? 1.0;
  const localSec = Math.max(0, sec - entry.startSec);

  // Fast speech reduces mouth excursion to ~70% to avoid rapid jitter
  const fastAmpScale =
    speed > 1.22 ? Math.max(0.7, 1 - ((speed - 1.22) / 0.55) * 0.3) : 1.0;

  if (localSec <= entry.estDurationSec) {
    const progress = Math.max(0, Math.min(1, localSec / Math.max(0.055, entry.estDurationSec)));
    // Connected syllables (<200ms pause): glide directly toward next syllable onset in the final 24%
    if (nextEntry && entry.pauseAfterSec < 0.20 && progress > 0.76) {
      const bridgeSpan = entry.estDurationSec * 0.24 + entry.pauseAfterSec;
      const bridgeU = (localSec - entry.estDurationSec * 0.76) / Math.max(0.04, bridgeSpan);
      sampleVisemesAtProgressInto(entry.visemes, progress, speed, _visScratchA);
      sampleVisemesAtProgressInto(nextEntry.visemes, 0, speed, _visScratchB);
      const nextGain = nextEntry.wordGain ?? 1.0;
      if (_visScratchA.lipPress < 0.5) {
        _visScratchA.openness *= wordGain * fastAmpScale;
        _visScratchA.spread *= fastAmpScale;
      }
      if (_visScratchB.lipPress < 0.5) {
        _visScratchB.openness *= nextGain * fastAmpScale;
        _visScratchB.spread *= fastAmpScale;
      }
      return interpArticulationInto(_visScratchA, _visScratchB, bridgeU, out);
    }

    // Smooth opening (60..90ms) from initial entry vs internal progression
    sampleVisemesAtProgressInto(entry.visemes, progress, speed, out);
    if (idx === 0 && localSec < 0.075 && out.lipPress < 0.5) {
      const openRamp = quintic01(localSec / 0.075);
      out.openness *= openRamp;
    }
    if (out.lipPress < 0.5) {
      out.openness *= wordGain * fastAmpScale;
      out.spread *= fastAmpScale;
    }
    return out;
  }

  // After word duration: either bridge directly (<200ms pause) or slowly relax to rest (>=200ms pause)
  const overSec = localSec - entry.estDurationSec;
  if (nextEntry && entry.pauseAfterSec < 0.20) {
    const bridgeSpan = entry.estDurationSec * 0.24 + entry.pauseAfterSec;
    const bridgeU = (entry.estDurationSec * 0.24 + overSec) / Math.max(0.04, bridgeSpan);
    sampleVisemesAtProgressInto(entry.visemes, 1.0, speed, _visScratchA);
    sampleVisemesAtProgressInto(nextEntry.visemes, 0.0, speed, _visScratchB);
    const nextGain = nextEntry.wordGain ?? 1.0;
    if (_visScratchA.lipPress < 0.5) {
      _visScratchA.openness *= wordGain * fastAmpScale;
      _visScratchA.spread *= fastAmpScale;
    }
    if (_visScratchB.lipPress < 0.5) {
      _visScratchB.openness *= nextGain * fastAmpScale;
      _visScratchB.spread *= fastAmpScale;
    }
    return interpArticulationInto(_visScratchA, _visScratchB, bridgeU, out);
  }

  // Real pause >= ~200ms (or utterance end): slowly return to natural closed rest (~180ms quintic ease-out)
  sampleVisemesAtProgressInto(entry.visemes, 1.0, speed, _visScratchA);
  if (_visScratchA.lipPress < 0.5) {
    _visScratchA.openness *= wordGain * fastAmpScale;
    _visScratchA.spread *= fastAmpScale;
  }
  const restDur = Math.max(0.16, Math.min(0.24, entry.pauseAfterSec || 0.20));
  const pauseU = Math.min(1, overSec / restDur);
  return interpArticulationInto(_visScratchA, _emptyPhVis, pauseU, out);
}

export function sampleSpeechScheduleInto(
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
    out.speechRate = 1.0;
    out.stress = 0;
    out.soundSensitivity = 1.0;
    out.volumeDb = -60;
    out.peakHz = 0;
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
    out.speechRate = speed;
    out.stress = 0;
    out.soundSensitivity = 1.0;
    out.volumeDb = -60;
    out.peakHz = 0;
    return out;
  }

  // Staggered articulatory timing (~18ms spacing): mandible (openness) leads -> lip shape -> corners (spread) settle last
  const staggerSec = 0.018 * Math.min(1.0, speed);
  sampleScheduleScalarAtSec(schedule, baseScheduleSec + staggerSec, speed, _visScratchJaw);
  sampleScheduleScalarAtSec(schedule, baseScheduleSec, speed, _visScratchLip);
  sampleScheduleScalarAtSec(schedule, Math.max(0, baseScheduleSec - staggerSec), speed, _visScratchCorner);

  const shapeScale = safeSens < 1 ? Math.pow(safeSens, 0.7) : 1;
  const lipPressVal = _visScratchLip.lipPress * shapeScale;
  const labioVal = (_visScratchLip.labiodental ?? 0) * shapeScale;
  const bilabialGate = lipPressVal > 0.55 ? Math.max(0, 1 - lipPressVal * 1.18) : 1;
  const rawOpen = _visScratchJaw.openness * bilabialGate;
  const phonemeSensitivity = Number.isFinite(_visScratchJaw.soundSensitivity)
    ? _visScratchJaw.soundSensitivity!
    : 1.0;
  const scaledOpen = applyDynamicSensitivityCurve(rawOpen, safeSens, phonemeSensitivity);

  // Align corners quickly during M/B/P bilabial press so corners don't hang out while lips seal
  const cornerSpread = lipPressVal > 0.60 ? _visScratchLip.spread : _visScratchCorner.spread;

  const baseOpenVal =
    labioVal > 0.55
      ? Math.min(0.20, Math.max(0.12 * shapeScale, scaledOpen))
      : scaledOpen;
  out.openness = Math.max(0, Math.min(1, baseOpenVal * safeVert));
  out.spread = Math.max(-1.25, Math.min(1.25, cornerSpread * shapeScale * safeHoriz));
  out.roundness = Math.max(0, Math.min(1.25, _visScratchLip.roundness * shapeScale * safeHoriz));
  out.tongueLift = 0.04 + (_visScratchLip.tongueLift - 0.04) * shapeScale;
  out.tongueCurl = (_visScratchLip.tongueCurl ?? 0) * shapeScale;
  out.tongueBlade = (_visScratchLip.tongueBlade ?? 0) * shapeScale;
  out.tongueProtrusion = (_visScratchLip.tongueProtrusion ?? 0) * shapeScale;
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
    if (w.pauseAfterSec >= 0.14 && wi < schedule.words.length - 1 && currentGroup.length > 0) {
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

  // Detect acoustic speech bursts separated by silence gaps (>=115ms)
  const minSilenceFrames = Math.max(4, Math.round(timeline.fps * 0.115));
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
        // Keep a little of the original tempo signal so fast speech and
        // stressed vowels still shape the transitions between nuclei.
        frameClauseProgress[i] = Math.max(
          0,
          Math.min(0.9999, p * 0.78 + frameClauseProgress[i] * 0.22)
        );
      }
    }
  }

  const valleyRadius = Math.max(2, Math.round(timeline.fps * 0.05));
  const invRunning = 1 / running;
  const _tlPhScratch: PhonemeViseme = { ..._emptyPhVis };
  const _tlPhNeighbor: PhonemeViseme = { ..._emptyPhVis };

  const samplePhonemeAtIdx = (frameIdx: number, out: PhonemeViseme = _tlPhScratch): PhonemeViseme => {
    if (canAnchorClauses) {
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

  const rawFused: VisemeState[] = new Array(frameCount);

  for (let idx = 0; idx < frameCount; idx++) {
    const frame = frames[idx];
    // Allow phoneme alignment both on voiced openings AND stop-closure valleys adjacent to voiced bursts
    const openFade = Math.min(1, Math.max(0, (frame.openness - 0.015) / 0.055));
    const isStopValley = frame.lipPress > 0.22 && cumTempo[idx] > 0 && cumTempo[idx] < running;
    if (openFade <= 0 && !isStopValley) {
      rawFused[idx] = {
        ...frame,
        tongueLift: 0.04,
        tongueCurl: 0,
        tongueBlade: 0,
        tongueProtrusion: 0,
        lipPress: frame.lipPress * 0.45,
        labiodental: 0,
        soundSensitivity: frame.soundSensitivity ?? 1.0,
      };
      continue;
    }

    const phon = samplePhonemeAtIdx(idx, _tlPhScratch);

    // Local +/-50ms acoustic stop-valley snapping for bilabial M/B/P and labiodental F/V closures
    let phonLipPress = phon.lipPress;
    let phonLabio = phon.labiodental ?? 0;
    let phonOpenness = phon.openness;
    if (frame.openness < 0.20 && (phonLipPress < 0.5 || phonLabio < 0.45)) {
      let bestPress = 0;
      let bestLabio = 0;
      for (let d = 1; d <= valleyRadius; d++) {
        if (idx - d >= 0) {
          const candPrev = samplePhonemeAtIdx(idx - d, _tlPhNeighbor);
          if (candPrev.lipPress >= 0.70 && candPrev.lipPress > bestPress) {
            bestPress = candPrev.lipPress;
          }
          if ((candPrev.labiodental ?? 0) >= 0.62 && (candPrev.labiodental ?? 0) > bestLabio) {
            bestLabio = candPrev.labiodental ?? 0;
          }
        }
        if (idx + d < frameCount) {
          const candNext = samplePhonemeAtIdx(idx + d, _tlPhNeighbor);
          if (candNext.lipPress >= 0.70 && candNext.lipPress > bestPress) {
            bestPress = candNext.lipPress;
          }
          if ((candNext.labiodental ?? 0) >= 0.62 && (candNext.labiodental ?? 0) > bestLabio) {
            bestLabio = candNext.labiodental ?? 0;
          }
        }
      }
      if (bestPress > 0 && frame.lipPress > 0.28) {
        phonLipPress = Math.max(phonLipPress, bestPress * 0.92);
        phonOpenness = Math.min(phonOpenness, 0.07);
      } else if (bestLabio > 0 && (frame.labiodental > 0.22 || frame.openness < 0.16)) {
        phonLabio = Math.max(phonLabio, bestLabio * 0.88);
      }
    }

    const phonSoundSens = phon.soundSensitivity ?? computePhonemeSoundSensitivity(phon);

    // Bilabial M/B/P must close lips cleanly even when adjacent vowel energy bleeds into RMS window
    const dipStrength =
      frame.openness < 0.46 ? 0.96 : frame.openness < 0.68 ? 0.76 : 0.36;
    const bilabialDip = 1 - phonLipPress * dipStrength;
    let blendedOpen = Math.min(1, frame.openness * bilabialDip);

    // Keep REAL acoustic waveform openness (syllable peaks & inter-syllable dips) as primary rhythm (~68%),
    // while phoneme aperture sculpts vowel width/closeness (~32%) without drifting off the audio beat.
    if (phonLabio > 0.42 && frame.openness < 0.68) {
      const targetLabioOpen = 0.11;
      const labioPull = Math.min(0.88, phonLabio * 0.9);
      blendedOpen = blendedOpen * (1 - labioPull) + targetLabioOpen * labioPull;
    } else if (phonLipPress < 0.25 && phonLabio < 0.25) {
      const loudnessScale = Math.min(1.16, blendedOpen / 0.56);
      const phonTarget = phonOpenness * loudnessScale;
      const stressGain = 0.95 + frame.stress * 0.14;
      blendedOpen = Math.min(1.04, (blendedOpen * 0.68 + phonTarget * 0.32) * stressGain);
    }

    // Strong key-viseme shape dominance (O/W rounded, wide vowels spread, vs acoustic heuristics)
    const phonShapeW = Math.max(
      0.78,
      Math.min(0.92, 0.82 + (frame.speechRate - 1.0) * 0.12)
    );
    const audioShapeW = 1 - phonShapeW;

    const effFade = Math.max(openFade, isStopValley ? 0.24 : 0);

    const hasHighTipTarget = phon.tongueLift >= 0.62 || (phon.tongueCurl ?? 0) >= 0.55;
    const openRelax = hasHighTipTarget
      ? blendedOpen > 0.80
        ? Math.max(0.88, 1 - (blendedOpen - 0.80) * 0.55)
        : 1
      : blendedOpen > 0.45
        ? Math.max(0.0, 1 - (blendedOpen - 0.45) * 2.1)
        : 1;
    const targetTongue = phon.tongueLift * openRelax;
    const targetCurl = (phon.tongueCurl ?? 0) * openRelax;
    const targetBlade = (phon.tongueBlade ?? 0) * (blendedOpen > 0.68 ? 0.52 : 1);
    const targetProt =
      (phon.tongueProtrusion ?? 0) * (blendedOpen > 0.18 && blendedOpen < 0.56 ? 1 : 0);

    const fusedLipPress = Math.max(
      frame.lipPress * 0.85,
      frame.openness < 0.6 ? phonLipPress : phonLipPress * 0.35
    );
    const fusedLabio =
      blendedOpen < 0.52
        ? Math.max(frame.labiodental * 0.65, phonLabio)
        : Math.max(frame.labiodental * 0.3, phonLabio * 0.35);

    const fusedSoundSens = Math.max(
      0.12,
      Math.min(
        1.45,
        phonSoundSens * 0.82 + (frame.soundSensitivity ?? 1.0) * 0.18
      )
    );

    const flowRoundScale =
      Math.max(0.76, Math.min(1.0, 1.04 - Math.max(0, frame.speechRate - 1.0) * 0.24)) *
      (0.84 + Math.min(1, frame.stress) * 0.16);

    // Prevent residual acoustic roundness from muddying unrounded sibilants, bilabials, or spread vowels
    const suppressRoundBleed =
      phon.roundness <= 0.02 &&
      (phon.spread >= 0.14 || phonLipPress >= 0.5 || phonLabio >= 0.5);
    const rawAcousticRoundWeight = suppressRoundBleed ? audioShapeW * 0.2 : audioShapeW;

    rawFused[idx] = {
      ...frame,
      openness: blendedOpen,
      spread: frame.spread * audioShapeW + phon.spread * phonShapeW,
      roundness: Math.max(
        frame.roundness * rawAcousticRoundWeight + phon.roundness * phonShapeW * flowRoundScale,
        phon.roundness >= 0.8 ? phon.roundness * 0.78 * effFade * flowRoundScale : 0
      ),
      tongueLift: (targetTongue * 0.97 + frame.tongueLift * 0.03) * effFade,
      tongueCurl: (targetCurl * 0.97 + frame.tongueCurl * 0.03) * effFade,
      tongueBlade: (targetBlade * 0.94 + frame.tongueBlade * 0.06) * effFade,
      tongueProtrusion: targetProt * effFade,
      lipPress: fusedLipPress,
      labiodental: fusedLabio,
      soundSensitivity: fusedSoundSens,
    };
  }

  // Post-fusion zero-phase speech-rate-adaptive temporal smoothing:
  // keeps consonant tongue placements AND bilabial/labiodental stops AND syllable valleys crisp.
  const n = rawFused.length;
  const lastN = n - 1;
  const updatedFrames: VisemeState[] = new Array(n);

  for (let i = 0; i < n; i++) {
    const frame = rawFused[i];
    const fM2 = rawFused[i >= 2 ? i - 2 : 0];
    const fM1 = rawFused[i >= 1 ? i - 1 : 0];
    const fP1 = rawFused[i + 1 <= lastN ? i + 1 : lastN];
    const fP2 = rawFused[i + 2 <= lastN ? i + 2 : lastN];

    const isFast = frame.speechRate > 1.18;
    const isSlow = frame.speechRate < 0.85;
    const w0 = isFast ? 0.50 : isSlow ? 0.38 : 0.44;
    const w1 = isFast ? 0.20 : isSlow ? 0.22 : 0.20;
    const w2 = isFast ? 0.05 : isSlow ? 0.09 : 0.08;

    const isTrough = frame.openness < Math.min(fM1.openness, fP1.openness) - 0.025;
    const isPeak = frame.openness > Math.max(fM1.openness, fP1.openness) + 0.025;
    const stopPreserve = frame.lipPress > 0.55 || frame.labiodental > 0.55 || isTrough || isPeak;
    const openSmoothed = stopPreserve
      ? frame.openness
      : fM1.openness * (isFast ? 0.14 : 0.19) +
        frame.openness * (isFast ? 0.72 : 0.62) +
        fP1.openness * (isFast ? 0.14 : 0.19);

    const avgLift =
      fM2.tongueLift * w2 +
      fM1.tongueLift * w1 +
      frame.tongueLift * w0 +
      fP1.tongueLift * w1 +
      fP2.tongueLift * w2;
    const isLiftPeak = frame.tongueLift >= 0.68 && frame.tongueLift >= fM1.tongueLift && frame.tongueLift >= fP1.tongueLift;
    const isLiftTrough = frame.tongueLift <= 0.10 && frame.openness >= 0.40;
    const liftSmoothed = isLiftPeak
      ? Math.max(avgLift, frame.tongueLift * 0.96)
      : isLiftTrough
        ? Math.min(avgLift, frame.tongueLift * 1.15)
        : avgLift;

    const avgCurl =
      fM2.tongueCurl * w2 +
      fM1.tongueCurl * w1 +
      frame.tongueCurl * w0 +
      fP1.tongueCurl * w1 +
      fP2.tongueCurl * w2;
    const isCurlPeak = frame.tongueCurl >= 0.68 && frame.tongueCurl >= fM1.tongueCurl && frame.tongueCurl >= fP1.tongueCurl;
    const curlSmoothed = isCurlPeak ? Math.max(avgCurl, frame.tongueCurl * 0.96) : avgCurl;

    const avgBlade =
      fM2.tongueBlade * w2 +
      fM1.tongueBlade * w1 +
      frame.tongueBlade * w0 +
      fP1.tongueBlade * w1 +
      fP2.tongueBlade * w2;
    const isBladePeak = frame.tongueBlade >= 0.70 && frame.tongueBlade >= fM1.tongueBlade && frame.tongueBlade >= fP1.tongueBlade;
    const bladeSmoothed = isBladePeak ? Math.max(avgBlade, frame.tongueBlade * 0.95) : avgBlade;

    const soundSensSmoothed = stopPreserve
      ? frame.soundSensitivity ?? 1.0
      : (fM1.soundSensitivity ?? 1.0) * 0.16 +
        (frame.soundSensitivity ?? 1.0) * 0.68 +
        (fP1.soundSensitivity ?? 1.0) * 0.16;

    updatedFrames[i] = {
      ...frame,
      openness: openSmoothed,
      soundSensitivity: soundSensSmoothed,
      labiodental:
        fM1.labiodental * 0.2 + frame.labiodental * 0.6 + fP1.labiodental * 0.2,
      tongueLift: liftSmoothed,
      tongueCurl: curlSmoothed,
      tongueBlade: bladeSmoothed,
      tongueProtrusion:
        fM2.tongueProtrusion * 0.06 +
        fM1.tongueProtrusion * 0.2 +
        frame.tongueProtrusion * 0.48 +
        fP1.tongueProtrusion * 0.2 +
        fP2.tongueProtrusion * 0.06,
    };
  }

  return {
    ...timeline,
    frames: updatedFrames,
  };
}
