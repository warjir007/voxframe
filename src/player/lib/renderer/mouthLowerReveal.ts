import { clamp01 } from '../../../core/math';
// Pronunciation-driven lower dental arch reveal & lip-coverage kinematics.
// Pure zero-allocation module shared by mouthStage, mouthLowerTeeth, and unit tests.

export interface LowerTeethExposure {
  /** 0..1: how prominently the lower incisors/arch should show for this articulation */
  exposure: number;
  /** 0..1: how far the lower lip curves up/over the lower enamel (0 = wide reveal, 1 = tucked behind lip) */
  lipCover: number;
  /** 0..1: downward arch recession in lower toothH units (keeps teeth opaque, never ghostly) */
  recessFrac: number;
  /** 0.44..1.10: lighting gain (crisp on sibilants/spread; recessed shadow on rounded/tucked) */
  lightGain: number;
  /** 0.45..1.0: upper-arch cast bite shadow attenuation on the lower incisal row */
  upperShadowGain: number;
}


function smooth01(edge0: number, edge1: number, x: number): number {
  const span = edge1 - edge0;
  if (span <= 1e-6) return x >= edge1 ? 1 : 0;
  const t = clamp01((x - edge0) / span);
  return t * t * (3 - 2 * t);
}

/**
 * Reusable module-level scratch output for hot 60fps render paths.
 */
export const _lowerRevealScratch: LowerTeethExposure = {
  exposure: 0,
  lipCover: 1,
  recessFrac: 0.56,
  lightGain: 0.46,
  upperShadowGain: 1,
};

/**
 * Computes realistic pronunciation-dependent lower-teeth exposure from continuous
 * articulation channels (works for CMUdict/ARPAbet, Mandarin Pinyin, debug poses,
 * and live microphone formant estimates alike).
 */
export function computeLowerTeethExposureInto(
  openness: number,
  spread: number,
  roundness: number,
  bilabialSeal: number,
  labioTuck: number,
  jawTeethGap: number,
  out: LowerTeethExposure
): LowerTeethExposure {
  const safeOpen = Number.isFinite(openness) ? clamp01(openness / 1.0) : 0;
  const rawSpread = Number.isFinite(spread) ? spread : 0;
  const posSpread = clamp01(rawSpread);
  const negSpread = clamp01(-rawSpread);
  const safeRound = Number.isFinite(roundness) ? (roundness < 0 ? 0 : roundness > 1.2 ? 1.2 : roundness) : 0;
  const safeSeal = Number.isFinite(bilabialSeal) ? clamp01(bilabialSeal) : 0;
  const safeLabio = Number.isFinite(labioTuck) ? clamp01(labioTuck) : 0;

  // Close occlusal bite (e.g. S/Z/C, EE/IY, SH/CH/ZH)
  const hasGap = Number.isFinite(jawTeethGap) && jawTeethGap >= 0;
  const closeBite = hasGap
    ? 1 - smooth01(0.08, 0.30, jawTeethGap)
    : 1 - smooth01(0.20, 0.42, safeOpen);

  const openGateRaw = smooth01(0.04, 0.16, safeOpen);
  const nonRoundMask = 1 - smooth01(0.28, 0.58, safeRound);

  // Sibilant / tight-spread dental display (S/Z/C, IY/IH)
  const sibilantBoost =
    closeBite *
    smooth01(0.16, 0.50, posSpread) *
    nonRoundMask *
    smooth01(0.05, 0.14, safeOpen);

  // Horizontal lip retraction pulls lower lip down/out (EE/EH/AE/Smile/Laugh)
  const spreadReveal = smooth01(0.10, 0.72, posSpread) * (1 - smooth01(0.32, 0.68, safeRound));

  // Postalveolar flared lip (SH/CH/ZH/JH/R): moderate roundness with close teeth shows incisal glint
  const flareReveal =
    smooth01(0.18, 0.36, safeRound) *
    (1 - smooth01(0.62, 0.88, safeRound)) *
    smooth01(0.10, 0.22, safeOpen) *
    (1 - smooth01(0.42, 0.66, safeOpen));

  // Wide jaw depression (AA/AH/AE/A) reveals lower arch nested in a relaxed U-shaped lower lip
  const wideOpenReveal =
    smooth01(0.10, 0.56, safeOpen) * (1 - smooth01(0.48, 0.90, safeRound) * 0.70);

  // Unrounded parted-lip alveolar/interdental baseline (T/D/N/L, TH)
  const unroundedParted = smooth01(0.10, 0.26, safeOpen) * nonRoundMask;

  // Explicit tight bite / clench (e.g. teethGap 0..0.12 with parted lips, even at neutral spread)
  const tightBite = hasGap ? 1 - smooth01(0.02, 0.14, jawTeethGap) : 0;
  const clenchReveal = tightBite * nonRoundMask * smooth01(0.08, 0.22, safeOpen);

  const rawReveal = clamp01(
    0.16 +
      0.56 * wideOpenReveal +
      0.14 * unroundedParted +
      0.22 * spreadReveal +
      0.40 * sibilantBoost +
      0.30 * flareReveal +
      0.46 * clenchReveal
  );
  const openGate = Math.max(openGateRaw, sibilantBoost * 0.92, clenchReveal * 0.92);

  // Lip covering / tucking:
  // - Bilabial M/B/P: sealed closed (100% hidden)
  // - Labiodental F/V: lower lip rolls inward against upper incisors (100% hidden)
  // - True rounded/puckered O/U/W: strong recession (O retains subtle deep bottom hint; OO fully tucked)
  const puckerDrive = Math.max(safeRound, negSpread * 0.96);
  const truePuckerHide = smooth01(0.58, 0.94, puckerDrive);
  const openHintKeep = smooth01(0.46, 0.78, safeOpen) * 0.26;
  const puckerMul = 1 - truePuckerHide * (0.94 - openHintKeep);

  const labioHide = smooth01(0.08, 0.64, safeLabio);
  const sealHide = smooth01(0.28, 0.72, safeSeal);
  const hideMul = puckerMul * (1 - labioHide) * (1 - sealHide);

  const exposure = clamp01(rawReveal * openGate * hideMul);
  const lipCover = clamp01(1 - exposure * 0.92);
  const recessFrac = clamp01((1 - exposure) * 0.56);
  const lightGain = Math.max(
    0.44,
    Math.min(1.10, 0.46 + 0.54 * exposure + 0.06 * spreadReveal + 0.04 * sibilantBoost)
  );
  const upperShadowGain = clamp01(0.95 - 0.30 * spreadReveal - 0.14 * sibilantBoost);

  out.exposure = exposure;
  out.lipCover = lipCover;
  out.recessFrac = recessFrac;
  out.lightGain = lightGain;
  out.upperShadowGain = upperShadowGain;
  return out;
}

/** Convenience wrapper allocating a fresh result object (for tests & UI inspection). */
export function computeLowerTeethExposure(
  openness: number,
  spread: number,
  roundness: number,
  bilabialSeal = 0,
  labioTuck = 0,
  jawTeethGap = -1
): LowerTeethExposure {
  return computeLowerTeethExposureInto(
    openness,
    spread,
    roundness,
    bilabialSeal,
    labioTuck,
    jawTeethGap,
    {
      exposure: 0,
      lipCover: 1,
      recessFrac: 0.56,
      lightGain: 0.46,
      upperShadowGain: 1,
    }
  );
}
