// Shared mouth-motion tuning constants (no DOM, no state).
export const JAW_DROP_HEADROOM = 1.36;

// Projected crown separation in mouth-local pixels. A zero gap channel is
// also used by legacy rigs with no dental track; fade into it continuously.
// Jaw travel sets a floor even when the rig has no dental track.
export function incisorGapPx(width: number, jawDrop: number, gap: number, overlap: number): number {
  const g = Math.max(0, Math.min(1, gap));
  const travel = Math.max(0, jawDrop) * 0.58;
  const separation = travel + Math.max(0, width * g * 0.20 - travel) * 0.65;
  return separation - overlap * Math.max(0, 1 - separation / (width * 0.06));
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
