// Shared scalar math primitives — single source for the clamp/lerp family
// that was previously redefined identically in ~15 modules across core,
// player and editor. Semantics are deliberately the historical ternary
// form: NaN passes through unchanged (callers that need NaN sanitising do
// it explicitly at their boundary), and smoothstep does not guard a zero
// edge span. Do not "harden" these without auditing every caller.

export function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

export function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}
