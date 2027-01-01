// Shared mouth-motion tuning constants (no DOM, no state).
export const JAW_DROP_HEADROOM = 1.36;

/**
 * Projected upper-to-lower central incisor gap in mouth-local pixels.
 * - Explicit `gap >= 0` (phoneme / debug pose / rig track): mandible rotates strictly
 *   to the occlusal target so `gap = 0` achieves true biting / Class I overbite contact
 *   even when soft lips part (`jawDrop > 0`), and wide vowels blend smoothly with jaw travel.
 * - Unset `gap < 0` (legacy callers with no dental track): follows `jawDrop * 0.58`.
 */
export function incisorGapPx(width: number, jawDrop: number, gap: number, overlap: number): number {
  const maxTravel = Math.max(0, jawDrop) * 0.58;
  let separation: number;
  if (!Number.isFinite(gap) || gap < 0) {
    separation = maxTravel;
  } else {
    const g = Math.max(0, Math.min(1, gap));
    const occlusalTarget = width * g * 0.20;
    const bt = g <= 0.16 ? 0 : g >= 0.42 ? 1 : (g - 0.16) / 0.26;
    const jawBlend = bt * bt * (3 - 2 * bt);
    const softFollow = maxTravel + Math.max(0, occlusalTarget - maxTravel) * 0.65;
    separation = occlusalTarget * (1 - jawBlend * 0.35) + softFollow * (jawBlend * 0.35);
  }
  const safeOverlap = Math.max(0, overlap);
  const overbiteFade = width > 0 ? Math.max(0, 1 - separation / (width * 0.06)) : 1;
  return separation - safeOverlap * overbiteFade;
}

/** Normalized mandibular opening (0 = biting/centric occlusion, 1 = wide open) from inter-incisal gap. */
export function mandibleOpenFrac(gapPx: number, width: number): number {
  if (!(width > 0) || !Number.isFinite(gapPx)) return 0;
  return Math.max(0, Math.min(1, gapPx / (width * 0.20)));
}

export function tongueClearance(gapPx: number, width: number): number {
  const t = Math.max(0, Math.min(1, (gapPx / width - 0.003) / 0.019));
  return t * t * (3 - 2 * t);
}

export function lipVolumeScale(widthRatio: number): number {
  // Split stretch compensation between visible thickness and depth.
  return 1 / Math.sqrt(Math.max(0.65, Math.min(1.5, widthRatio)));
}

export function jawDropGain(openness: number, suppress = 0): number {
  const t = openness <= 0.45 ? 0 : openness >= 1 ? 1 : (openness - 0.45) / 0.55;
  const ease = t * t * (3 - 2 * t);
  return 1 + (JAW_DROP_HEADROOM - 1) * ease * (1 - Math.max(0, Math.min(1, suppress)));
}
