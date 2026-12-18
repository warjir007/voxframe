// Shared mouth-motion tuning constants (no DOM, no state).

/**
 * Jaw travel headroom for wide-open vowels. Geometry reserves
 * `base * JAW_DROP_HEADROOM` of vertical room (ROI/cache bounds); the mouth
 * stage only uses the extra part as openness approaches 1.
 */
export const JAW_DROP_HEADROOM = 1.36;

/**
 * Jaw-drop multiplier (1 .. JAW_DROP_HEADROOM) for a given openness.
 * Linear range below ~0.45 is untouched; open vowels ease into the headroom so
 * "ah" really opens wide while rounded vowels (o/u) and laughs keep their own
 * shaping (`suppress` 0..1 removes the extra travel).
 */
export function jawDropGain(openness: number, suppress = 0): number {
  const t = openness <= 0.45 ? 0 : openness >= 1 ? 1 : (openness - 0.45) / 0.55;
  const ease = t * t * (3 - 2 * t);
  return 1 + (JAW_DROP_HEADROOM - 1) * ease * (1 - Math.max(0, Math.min(1, suppress)));
}
