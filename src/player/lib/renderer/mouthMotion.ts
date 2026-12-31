// Shared mouth-motion tuning constants (no DOM, no state).
export const JAW_DROP_HEADROOM = 1.36;

// Projected crown separation in mouth-local pixels. A zero gap channel is
// also used by legacy rigs with no dental track; fade into it continuously.
export function incisorGapPx(width: number, jawDrop: number, gap: number, overlap: number): number {
  const g = Math.max(0, Math.min(1, gap));
  const tracking = Math.min(1, g / 0.08);
  const travel = Math.max(0, jawDrop) * 0.78;
  const target = width * g * 0.20;
  return travel + (target - travel) * tracking * 0.65 -
    overlap * Math.max(0, 1 - Math.max(g, travel / width) / 0.12);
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
