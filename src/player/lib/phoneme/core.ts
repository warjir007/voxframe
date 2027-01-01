// Split from phonemeVisemes.ts (behaviour-preserving modularization): core responsibility.
import { PhonemeViseme } from './types';
import { NEUTRAL_CJK_PARTICLES, isCjkChar } from './mandarin';
import { UNSTRESSED_EN_FUNCTION_WORDS } from './english';
import { createEmptyVisemeState } from '../audioFeatures';
import { REST_TONGUE, interpTongueInto } from './tongueModel';

/**
 * Computes a dynamic Lip Sensitivity multiplier from a phoneme's articulatory class:
 * - Wide low/open vowels ("a"/"ah"/"aw"/"ar") amplify jaw sensitivity (1.22..1.38x)
 * - Mid vowels ("e"/"o"/"er") stay balanced or gently boosted (0.94..1.14x)
 * - Tight/close vowels ("ee"/"i"/"oo"/"u") stay compact vertically (0.64..0.74x)
 * - Tight consonants ("s"/"z"/"t"/"d"/"n"/"sh") stay compact (0.50..0.68x)
 * - Labiodentals ("f"/"v") and bilabials ("m"/"b"/"p") suppress jaw opening (0.12..0.38x)
 */
export function computePhonemeSoundSensitivity(vis: PhonemeViseme): number {
  const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
  if (vis.lipPress >= 0.52) {
    return Math.max(0.08, 0.2 - (vis.lipPress - 0.52) * 0.24);
  }
  if ((vis.labiodental ?? 0) >= 0.42) {
    return 0.38;
  }

  const tongueConsonant =
    vis.tongueLift >= 0.42 ||
    (vis.tongueBlade ?? 0) >= 0.55 ||
    (vis.tongueCurl ?? 0) >= 0.35 ||
    (vis.tongueProtrusion ?? 0) >= 0.35;

  if (vis.openness <= 0.34 && tongueConsonant) {
    // Tight dental sibilants (s/z/c) vs alveolar/palatal/retroflex consonants vs liquids (l/r)
    if (vis.openness <= 0.21 && vis.spread >= 0.18) {
      return 0.5;
    }
    if (vis.openness >= 0.31) {
      return 0.72;
    }
    return 0.6;
  }

  // Close spread vowels ("ee"/"i"/"y") vs tight rounded vowels ("oo"/"u"/"w")
  if (vis.openness <= 0.44 && vis.spread >= 0.24) {
    return 0.68;
  }
  if (vis.openness <= 0.46 && vis.roundness >= 0.72) {
    return 0.66;
  }

  // Wide open jaw vowels ("a"/"aa"/"ah"/"aw"/"au"/"ar")
  if (vis.openness >= 0.68) {
    return 1.22 + clamp01((vis.openness - 0.68) / 0.22) * 0.16;
  }

  // Rounded mid-open vowels ("o"/"oa"/"or")
  if (vis.openness >= 0.56 && vis.roundness >= 0.65) {
    return 1.1 + clamp01((vis.openness - 0.56) / 0.16) * 0.08;
  }

  // Mid vowels ("e"/"ei"/"er") & everything else smoothly scaled
  return Math.max(0.52, Math.min(1.38, 0.72 + vis.openness * 0.54));
}

/**
 * Computes word/syllable-level dynamic sensitivity modulation so prominent open-nucleus
 * words open fuller than unstressed grammatical particles or tight consonant words.
 */
export function computeWordSoundGain(
  wordText: string,
  visemes: PhonemeViseme[]
): number {
  const trimmed = wordText.trim();
  if (!trimmed || visemes.length === 0) return 1.0;

  if (isCjkChar(trimmed[0])) {
    if (trimmed.length === 1 && NEUTRAL_CJK_PARTICLES.has(trimmed)) {
      return 0.86;
    }
    const maxOpen = visemes.reduce((m, v) => Math.max(m, v.openness), 0);
    if (maxOpen >= 0.76) return 1.1;
    if (maxOpen <= 0.38) return 0.9;
    return 1.0;
  }

  const lower = trimmed.toLowerCase().replace(/[^a-z0-9]/g, '');
  if (!lower) return 1.0;
  if (UNSTRESSED_EN_FUNCTION_WORDS.has(lower)) {
    return 0.85;
  }
  const maxOpen = visemes.reduce((m, v) => Math.max(m, v.openness), 0);
  if (maxOpen >= 0.76) return 1.1;
  if (maxOpen <= 0.4) return 0.9;
  return 1.0;
}

export function quintic01(t: number): number {
  const c = t < 0 ? 0 : t > 1 ? 1 : t;
  return c * c * c * (c * (c * 6 - 15) + 10);
}

export function smooth01(edge0: number, edge1: number, x: number): number {
  const t = (x - edge0) / (edge1 - edge0);
  const c = t <= 0 ? 0 : t >= 1 ? 1 : t;
  return c * c * (3 - 2 * c);
}

/** Old data without teethGap: derive from openness (plan default). */
export function resolveTeethGap(v: PhonemeViseme): number {
  return v.teethGap ?? v.openness * 0.8;
}
export function resolveTongueBack(v: PhonemeViseme): number {
  return v.tongueBack ?? 0;
}

export const _emptyPhVis: PhonemeViseme = {
  openness: 0,
  spread: 0,
  roundness: 0,
  tongueLift: 0.04,
  tongueCurl: 0,
  tongueBlade: 0,
  tongueProtrusion: 0,
  lipPress: 0,
  labiodental: 0,
  soundSensitivity: 1.0,
  weight: 1,
  customMix: 0,
  cornerLift: 0,
  jawDrop: 1.0,
  tongueRetract: 0,
  teethGap: 0,
  tongueBack: 0,
  tongue: { ...REST_TONGUE },
  holdRatio: 0.35,
  transitionRatio: 0.40,
  minDurationMs: 0,
};

function fastPow01(c: number, exp: number): number {
  if (c <= 0) return 0;
  if (c >= 1) return 1;
  // Exact endpoints, strictly monotonic, ~10x faster than Math.pow for exp in [0.5, 1.0].
  const k = (1 - exp) * 2;
  return c + (Math.sqrt(c) - c) * k;
}

function fastInEase01(t: number): number {
  const c = t < 0 ? 0 : t > 1 ? 1 : t;
  // Front-loaded C2 curve (brisk closure/tuck onset without an abrupt initial jerk)
  return quintic01(fastPow01(c, 0.78));
}

function burstOutEase01(t: number): number {
  const c = t < 0 ? 0 : t > 1 ? 1 : t;
  // Crisp C2 acceleration off a stop/bilabial seal release into the following vowel nucleus
  return quintic01(fastPow01(c, 0.74));
}

function softGlideEase01(t: number): number {
  const c = t < 0 ? 0 : t > 1 ? 1 : t;
  // Relaxed C2 easing for heavy dorsum/blade and vowel-to-vowel glides
  const q = quintic01(c);
  return q * 0.90 + c * c * (3 - 2 * c) * 0.10;
}

function smoothLead01(t: number, gain: number): number {
  const c = t < 0 ? 0 : t > 1 ? 1 : t;
  if (c <= 0) return 0;
  if (c >= 1) return 1;
  // Front-loaded C2 progression without a flat early-clamp plateau
  const exp = gain > 1 ? 1 / gain : 1;
  return quintic01(fastPow01(c, exp));
}

/**
 * Interpolates articulatory transition from `a` to `b` at normalized `u ∈ [0, 1]` using C2 curves:
 * - Bilabial M/B/P snaps shut firmly, stays sealed across M/B/P clusters, and bursts open crisply
 * - Labiodental F/V tucks promptly and releases cleanly into the vowel
 * - Alveolar/velar/retroflex stops dip crisply on entry and burst energetically on release
 * - O -> I unrounds early through a half-open bridge; I -> O relaxes corners before puckering
 * - A <-> I lets the jaw lead slightly ahead of horizontal lip shaping
 * - Agile tongue tip moves faster than curled anterior body, which moves faster than heavy blade/dorsum
 */
export function interpArticulationInto(
  a: PhonemeViseme,
  b: PhonemeViseme,
  u: number,
  out: PhonemeViseme,
  roundSmoothOverride = -1
): PhonemeViseme {
  const clampedU = u < 0 ? 0 : u > 1 ? 1 : u;
  const s = quintic01(clampedU);
  // Keep lipU as a raw [0,1] progress so downstream smoothLead01/quintic01 eases it exactly ONCE (no double-quintic steepness)
  const zh = a.zh === true;
  const lipU = zh ? fastPow01(clampedU, 0.90) : clampedU * (0.92 + 0.08 * clampedU);
  const tipRate = zh ? 1.12 : 1.22;

  const aMix = a.customMix ?? (a.isCustom ? 1 : 0);
  const bMix = b.customMix ?? (b.isCustom ? 1 : 0);
  const outCustomMix = aMix + (bMix - aMix) * s;

  const aIsBilabial = a.lipPress >= 0.62;
  const bIsBilabial = b.lipPress >= 0.62;
  const aIsLabio = (a.labiodental ?? 0) >= 0.58;
  const bIsLabio = (b.labiodental ?? 0) >= 0.58;
  const aIsStopOrAffricate =
    !aIsBilabial &&
    !aIsLabio &&
    a.openness <= 0.34 &&
    (a.tongueLift >= 0.72 || (a.tongueBlade ?? 0) >= 0.76 || (a.tongueCurl ?? 0) >= 0.75);
  const bIsStopOrAffricate =
    !bIsBilabial &&
    !bIsLabio &&
    b.openness <= 0.34 &&
    (b.tongueLift >= 0.72 || (b.tongueBlade ?? 0) >= 0.76 || (b.tongueCurl ?? 0) >= 0.75);
  const aIsOpenVowel = a.openness >= 0.56 && !aIsBilabial && !aIsLabio;
  const bIsOpenVowel = b.openness >= 0.56 && !bIsBilabial && !bIsLabio;
  const isVowelPair =
    !aIsBilabial && !bIsBilabial && !aIsLabio && !bIsLabio && !aIsStopOrAffricate && !bIsStopOrAffricate;

  // Asymmetric jaw/aperture curve: crisp seal closing, energetic stop release, smooth vowel glide
  let sOpen = s;
  if (bIsBilabial && !aIsBilabial) {
    sOpen = fastInEase01(clampedU);
  } else if (aIsBilabial && !bIsBilabial) {
    sOpen = burstOutEase01(clampedU);
  } else if (aIsStopOrAffricate && b.openness >= 0.40) {
    sOpen = burstOutEase01(clampedU);
  } else if (bIsStopOrAffricate && a.openness >= 0.40) {
    sOpen = fastInEase01(clampedU);
  } else if (bIsLabio && !aIsLabio) {
    sOpen = fastInEase01(clampedU);
  } else if (aIsLabio && !bIsLabio && b.openness >= 0.36) {
    sOpen = burstOutEase01(clampedU);
  } else if (isVowelPair && (aIsOpenVowel !== bIsOpenVowel)) {
    // Asymmetric jaw trajectory: opening accelerates briskly; closing settles with softer viscoelastic drag
    sOpen = b.openness > a.openness ? smoothLead01(clampedU, 1.24) : softGlideEase01(clampedU);
  }

  // Continuous bidirectional rounding/spread decoupling (eliminates threshold pops and stretched-pucker overlap):
  // - O -> I unrounds early and delays spread retraction through a gentle half-open bridge
  // - I -> O relaxes smile corners early before puckering lips forward into O/U
  const nonBilabB = b.lipPress > 0.50 ? 1 - smooth01(0.50, 0.68, b.lipPress) : 1;
  const oToIW =
    a.roundness > 0.28 && b.spread > 0.24 && b.roundness < 0.24
      ? smooth01(0.28, 0.52, a.roundness) *
        smooth01(0.24, 0.50, b.spread) *
        (1 - smooth01(0.08, 0.24, b.roundness))
      : 0;
  const iToOW =
    nonBilabB > 0 && a.spread > 0.24 && a.roundness < 0.24 && b.roundness > 0.30
      ? smooth01(0.24, 0.50, a.spread) *
        (1 - smooth01(0.08, 0.24, a.roundness)) *
        smooth01(0.30, 0.54, b.roundness) *
        nonBilabB
      : 0;
  const toRoundW =
    nonBilabB > 0 && iToOW < 1 && a.roundness < 0.28 && b.roundness > 0.42
      ? (1 - iToOW) *
        (1 - smooth01(0.10, 0.28, a.roundness)) *
        smooth01(0.42, 0.68, b.roundness) *
        nonBilabB
      : 0;
  const fromRoundW =
    nonBilabB > 0 && oToIW < 1 && a.roundness > 0.42 && b.roundness < 0.28
      ? (1 - oToIW) *
        smooth01(0.42, 0.68, a.roundness) *
        (1 - smooth01(0.10, 0.28, b.roundness)) *
        nonBilabB
      : 0;

  const baseLipS = quintic01(lipU);
  let effRoundSmooth = baseLipS;
  if (roundSmoothOverride >= 0) {
    effRoundSmooth = roundSmoothOverride;
  } else {
    const wSumR = oToIW + iToOW + toRoundW + fromRoundW;
    if (wSumR > 0.001) {
      const sOToI = oToIW > 0.001 ? smoothLead01(lipU, 1.28) : 0;
      const sIToO = iToOW > 0.001 ? quintic01(Math.max(0, (lipU - 0.08) / 0.92)) : 0;
      const sToR = toRoundW > 0.001 ? smoothLead01(lipU, 1.20) : 0;
      const sFromR = fromRoundW > 0.001 ? smoothLead01(lipU, 1.16) : 0;
      const baseW = wSumR < 1 ? 1 - wSumR : 0;
      effRoundSmooth =
        (baseLipS * baseW + sOToI * oToIW + sIToO * iToOW + sToR * toRoundW + sFromR * fromRoundW) /
        (wSumR + baseW);
    }
  }

  const baseSpreadS = isVowelPair ? softGlideEase01(lipU) : zh ? baseLipS : sOpen;
  let effSpreadSmooth = baseSpreadS;
  {
    const wSumS = oToIW + iToOW + toRoundW;
    if (wSumS > 0.001) {
      const spOToI = oToIW > 0.001 ? quintic01(Math.max(0, (lipU - 0.10) / 0.90)) : 0;
      const spIToO = iToOW > 0.001 ? smoothLead01(lipU, 1.28) : 0;
      const spToR = toRoundW > 0.001 ? smoothLead01(lipU, 1.14) : 0;
      const baseW = wSumS < 1 ? 1 - wSumS : 0;
      effSpreadSmooth =
        (baseSpreadS * baseW + spOToI * oToIW + spIToO * iToOW + spToR * toRoundW) /
        (wSumS + baseW);
    }
  }

  // Plain vowel-to-vowel jaw motion only: stops and closures keep their curves.
  // Keep endpoint derivatives and curvature smooth (C2 continuous) while preserving natural mid-stroke speed.
  if (isVowelPair) {
    if (zh) {
      const zhJawDelay = !aIsOpenVowel && bIsOpenVowel ? 0.025 : 0.045;
      sOpen = quintic01(Math.max(0, (clampedU - zhJawDelay) / (1 - zhJawDelay)));
    } else if (b.openness > a.openness + 0.04) {
      sOpen = smoothLead01(clampedU, 1.22);
    } else if (b.openness < a.openness - 0.04) {
      sOpen = softGlideEase01(clampedU) * 0.55 + s * 0.45;
    } else {
      sOpen = sOpen * 0.78 + softGlideEase01(clampedU) * 0.22;
    }
  }
  const baseOpen = a.openness + (b.openness - a.openness) * sOpen;
  // Soft C1 mid-transition lip clearance bridge for O <-> I shifts (zero slope at u=0 and u=1)
  const bridgeScale = 1 - outCustomMix * 0.65;
  const invU = 1 - clampedU;
  const c1Bump = 16 * clampedU * clampedU * invU * invU;
  const oToIBridgeBump = c1Bump * bridgeScale * (oToIW * 0.125 + iToOW * 0.075);

  // Lip press snaps shut briskly, stays sealed across M/B/P -> M/B/P, and releases crisply without a 1-frame pop
  const sLipPress =
    aIsBilabial && bIsBilabial
      ? s
      : bIsBilabial && !aIsBilabial
        ? fastInEase01(clampedU)
        : aIsBilabial && !bIsBilabial
          ? s
          : s;
  const sLabio =
    bIsLabio && !aIsLabio
      ? fastInEase01(clampedU)
      : aIsLabio && !bIsLabio
        ? s
        : s;

  // Anatomically staggered & asymmetric tongue musculature:
  // tip attacks rapidly on elevation/protrusion and settles smoothly on passive drop; dorsum glides smoothest
  const tipAttack =
    b.tongueLift > a.tongueLift + 0.06 || (b.tongueProtrusion ?? 0) > (a.tongueProtrusion ?? 0) + 0.06;
  const sTip =
    (aIsStopOrAffricate && b.openness >= 0.38) || (bIsStopOrAffricate && a.openness >= 0.38)
      ? fastInEase01(clampedU)
      : tipAttack
        ? smoothLead01(clampedU, tipRate)
        : s * 0.65 + softGlideEase01(clampedU) * 0.35;
  const sCurl =
    (a.tongueCurl ?? 0) >= 0.55 && b.spread >= 0.45
      ? smoothLead01(clampedU, 1.24)
      : s;
  const sBlade = aIsStopOrAffricate && b.openness >= 0.42 ? s : softGlideEase01(clampedU);

  let nextSpread = a.spread + (b.spread - a.spread) * effSpreadSmooth;
  let nextRound = a.roundness + (b.roundness - a.roundness) * effRoundSmooth;
  // Smoothly prevent extreme simultaneous positive spread + strong pucker during rapid unedited vowel flips
  if (outCustomMix < 0.55 && nextSpread > 0.18 && nextRound > 0.28) {
    const conflictMix =
      (1 - smooth01(0.15, 0.55, outCustomMix)) *
      smooth01(0.18, 0.38, nextSpread) *
      smooth01(0.28, 0.52, nextRound);
    nextSpread *= 1 - conflictMix * 0.34;
  }

  let nextLipPress = a.lipPress + (b.lipPress - a.lipPress) * sLipPress;
  if (aIsBilabial && bIsBilabial) {
    nextLipPress = Math.max(nextLipPress, Math.min(a.lipPress, b.lipPress));
  }

  out.zh = a.zh;
  out.openness = Math.min(1, baseOpen + oToIBridgeBump);
  out.spread = nextSpread;
  out.roundness = nextRound;
  out.tongueLift = a.tongueLift + (b.tongueLift - a.tongueLift) * sTip;
  out.tongueCurl = (a.tongueCurl ?? 0) + ((b.tongueCurl ?? 0) - (a.tongueCurl ?? 0)) * sCurl;
  out.tongueBlade = (a.tongueBlade ?? 0) + ((b.tongueBlade ?? 0) - (a.tongueBlade ?? 0)) * sBlade;
  out.tongueProtrusion =
    (a.tongueProtrusion ?? 0) + ((b.tongueProtrusion ?? 0) - (a.tongueProtrusion ?? 0)) * sTip;
  // Dominance-weighted four-point tongue: key-contact targets snap in and
  // hold on release (contact not smoothed away); the body anticipates the
  // next vowel while the tip contact is still held. Transition speeds follow
  // plan ratios tip 30ms / blade 45ms / body 80ms scaled into the blend.
  const aKey = a.tongueKey === true;
  const bKey = b.tongueKey === true;
  const sTongueTip = bKey && !aKey
    ? fastInEase01(clampedU)
    : aKey && !bKey
      ? quintic01(Math.max(0, (clampedU - 0.30) / 0.70))
      : sTip;
  const sTongueBody = aKey && !bKey
    ? quintic01(Math.min(1, clampedU * 1.45))
    : bKey && !aKey
      ? softGlideEase01(clampedU)
      : sBlade;
  _tongueCurvesScratch.tip = sTongueTip;
  _tongueCurvesScratch.blade = sBlade;
  _tongueCurvesScratch.body = sTongueBody;
  interpTongueInto(a, b, _tongueCurvesScratch, out);
  out.lipPress = nextLipPress;
  out.labiodental = (a.labiodental ?? 0) + ((b.labiodental ?? 0) - (a.labiodental ?? 0)) * sLabio;
  const aCornerLift = a.cornerLift ?? 0;
  const bCornerLift = b.cornerLift ?? 0;
  out.cornerLift = aCornerLift + (bCornerLift - aCornerLift) * effSpreadSmooth;
  const aJawDrop = a.jawDrop ?? 1.0;
  const bJawDrop = b.jawDrop ?? 1.0;
  out.jawDrop = aJawDrop + (bJawDrop - aJawDrop) * sOpen;
  const aTongueRetract = a.tongueRetract ?? 0;
  const bTongueRetract = b.tongueRetract ?? 0;
  out.tongueRetract = aTongueRetract + (bTongueRetract - aTongueRetract) * sBlade;
  // Teeth separation follows the jaw curve; tongue root is heavy dorsum (blade timing)
  const aTeethGap = resolveTeethGap(a);
  const bTeethGap = resolveTeethGap(b);
  out.teethGap = aTeethGap + (bTeethGap - aTeethGap) * sOpen;
  const aTongueBack = resolveTongueBack(a);
  const bTongueBack = resolveTongueBack(b);
  out.tongueBack = aTongueBack + (bTongueBack - aTongueBack) * sBlade;
  const aHold = a.holdRatio ?? 0.35;
  const bHold = b.holdRatio ?? 0.35;
  out.holdRatio = aHold + (bHold - aHold) * s;
  const aTrans = a.transitionRatio ?? 0.40;
  const bTrans = b.transitionRatio ?? 0.40;
  out.transitionRatio = aTrans + (bTrans - aTrans) * s;
  const aMinDur = a.minDurationMs ?? 0;
  const bMinDur = b.minDurationMs ?? 0;
  out.minDurationMs = Math.round(aMinDur + (bMinDur - aMinDur) * s);
  const aSens = a.soundSensitivity ?? computePhonemeSoundSensitivity(a);
  const bSens = b.soundSensitivity ?? computePhonemeSoundSensitivity(b);
  out.soundSensitivity = aSens + (bSens - aSens) * sOpen;
  out.customMix = outCustomMix;
  out.isCustom = outCustomMix > 0.05;
  out.weight = 1;
  // Zero-allocation per-phoneme lip-edge anchor blending
  const ea = a.edgeAnchors ?? (a.edgeA && (a.edgeWA ?? 0) >= (a.edgeWB ?? 0) ? a.edgeA : a.edgeB);
  const eb = b.edgeAnchors ?? (b.edgeA && (b.edgeWA ?? 0) >= (b.edgeWB ?? 0) ? b.edgeA : b.edgeB);
  if (ea || eb) {
    const sEdge =
      aIsBilabial || bIsBilabial
        ? sLipPress
        : aIsLabio || bIsLabio
          ? sLabio
          : s;
    const wa = ea ? (a.edgeAnchors ? 1 - sEdge : Math.max(a.edgeWA ?? 0, a.edgeWB ?? 0) * (1 - sEdge)) : 0;
    const wb = eb ? (b.edgeAnchors ? sEdge : Math.max(b.edgeWA ?? 0, b.edgeWB ?? 0) * sEdge) : 0;
    if (ea && eb && ea === eb) {
      out.edgeA = ea;
      out.edgeWA = Math.min(1, wa + wb);
      out.edgeB = undefined;
      out.edgeWB = 0;
    } else {
      out.edgeA = wa > 0.001 ? ea : undefined;
      out.edgeWA = wa > 0.001 ? wa : 0;
      out.edgeB = wb > 0.001 ? eb : undefined;
      out.edgeWB = wb > 0.001 ? wb : 0;
    }
    out.edgeAnchors = undefined;
  } else {
    out.edgeAnchors = undefined;
    out.edgeA = undefined;
    out.edgeWA = 0;
    out.edgeB = undefined;
    out.edgeWB = 0;
  }
  return out;
}

export const _visScratch = createEmptyVisemeState();

export const _visScratchA: PhonemeViseme = { ..._emptyPhVis };

export const _visScratchB: PhonemeViseme = { ..._emptyPhVis };

export const _visScratchJaw: PhonemeViseme = { ..._emptyPhVis };

export const _visScratchLip: PhonemeViseme = { ..._emptyPhVis };

export const _visScratchCorner: PhonemeViseme = { ..._emptyPhVis };

export const _visScratchRound: PhonemeViseme = { ..._emptyPhVis };
export const _visScratchTongue: PhonemeViseme = { ..._emptyPhVis };
export const _visScratchTongueBlade: PhonemeViseme = { ..._emptyPhVis };
export const _visScratchTongueBody: PhonemeViseme = { ..._emptyPhVis };
const _tongueCurvesScratch = { tip: 0, blade: 0, body: 0 };
