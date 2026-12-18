// Shared mouth-motion tuning constants (no DOM, no state).
export const JAW_DROP_HEADROOM = 1.36;

export function jawDropGain(openness: number, suppress = 0): number {
  const t = openness <= 0.45 ? 0 : openness >= 1 ? 1 : (openness - 0.45) / 0.55;
  const ease = t * t * (3 - 2 * t);
  return 1 + (JAW_DROP_HEADROOM - 1) * ease * (1 - Math.max(0, Math.min(1, suppress)));
}
