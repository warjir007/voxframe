// Split from phonemeVisemes.ts (behaviour-preserving modularization): core responsibility.
import { PhonemeViseme } from './types';
import { NEUTRAL_CJK_PARTICLES, isCjkChar } from './mandarin';
import { UNSTRESSED_EN_FUNCTION_WORDS } from './english';
import { createEmptyVisemeState } from '../audioFeatures';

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
};

/**
 * Interpolates articulatory transition from `a` to `b` at normalized `u ∈ [0, 1]` using C2 quintic curve:
 * - Bilabial M/B/P snaps shut and bursts open crisply with a clean hold plateau (~50..80ms)
 * - O -> I passes cleanly through a half-open intermediate shape without corner pinch
 * - Fast speech (>1.25x) trims excursion cleanly to ~70% to avoid corner chatter
 */
export function interpArticulationInto(
  a: PhonemeViseme,
  b: PhonemeViseme,
  u: number,
  out: PhonemeViseme,
  roundSmoothOverride = -1
): PhonemeViseme {
  const s = quintic01(u);
  const sRound = roundSmoothOverride >= 0 ? roundSmoothOverride : s;

  // O -> I transitional mid-unrounding & half-open bridge (VII.6)
  const isOToI = a.roundness >= 0.45 && b.spread >= 0.45 && b.roundness <= 0.12;
  const effRoundSmooth = isOToI ? quintic01(Math.min(1, u * 1.28)) : sRound;
  const effSpreadSmooth = isOToI ? quintic01(Math.max(0, (u - 0.14) / 0.86)) : s;

  const baseOpen = a.openness + (b.openness - a.openness) * s;
  const oToIBridgeBump = isOToI ? Math.sin(Math.PI * Math.max(0, Math.min(1, u))) * 0.14 : 0;

  out.openness = Math.min(1, baseOpen + oToIBridgeBump);
  out.spread = a.spread + (b.spread - a.spread) * effSpreadSmooth;
  out.roundness = a.roundness + (b.roundness - a.roundness) * effRoundSmooth;
  out.tongueLift = a.tongueLift + (b.tongueLift - a.tongueLift) * s;
  out.tongueCurl = (a.tongueCurl ?? 0) + ((b.tongueCurl ?? 0) - (a.tongueCurl ?? 0)) * s;
  out.tongueBlade = (a.tongueBlade ?? 0) + ((b.tongueBlade ?? 0) - (a.tongueBlade ?? 0)) * s;
  out.tongueProtrusion =
    (a.tongueProtrusion ?? 0) + ((b.tongueProtrusion ?? 0) - (a.tongueProtrusion ?? 0)) * s;
  out.lipPress = a.lipPress + (b.lipPress - a.lipPress) * s;
  out.labiodental = (a.labiodental ?? 0) + ((b.labiodental ?? 0) - (a.labiodental ?? 0)) * s;
  const aSens = a.soundSensitivity ?? computePhonemeSoundSensitivity(a);
  const bSens = b.soundSensitivity ?? computePhonemeSoundSensitivity(b);
  out.soundSensitivity = aSens + (bSens - aSens) * s;
  out.weight = 1;
  return out;
}

export const _visScratch = createEmptyVisemeState();

export const _visScratchA: PhonemeViseme = { ..._emptyPhVis };

export const _visScratchB: PhonemeViseme = { ..._emptyPhVis };

export const _visScratchJaw: PhonemeViseme = { ..._emptyPhVis };

export const _visScratchLip: PhonemeViseme = { ..._emptyPhVis };

export const _visScratchCorner: PhonemeViseme = { ..._emptyPhVis };
