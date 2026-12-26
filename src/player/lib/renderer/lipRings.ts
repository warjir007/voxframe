/**
 * Paired inner / outer lip rings derived from the rest contour LUTs, in
 * mouth-local (u, v) space (v grows downward). Upper and lower arcs are kept
 * separate so the corners stay sharp.
 *
 * Ring parameter s in [0, 1): 0 = left corner, 0.5 = right corner,
 * clockwise (upper arc first).
 */
export interface LipRings {
  /** u of every column, left corner to right corner. */
  u: Float32Array;
  inner: { upper: Float32Array; lower: Float32Array };
  outer: { upper: Float32Array; lower: Float32Array };
}

export function buildLipRings(
  uLeft: number,
  uRight: number,
  innerTop: Float32Array,
  innerBot: Float32Array,
  outerTop: Float32Array,
  outerBot: Float32Array
): LipRings {
  const n = innerTop.length;
  const u = new Float32Array(n);
  for (let i = 0; i < n; i++) u[i] = uLeft + ((uRight - uLeft) * i) / (n - 1);
  const inner = { upper: innerTop.slice(), lower: innerBot.slice() };
  const outer = { upper: outerTop.slice(), lower: outerBot.slice() };
  // All four arcs meet in a single point at each commissure.
  for (const i of [0, n - 1]) {
    const v = 0.5 * (innerTop[i] + innerBot[i]);
    inner.upper[i] = inner.lower[i] = outer.upper[i] = outer.lower[i] = v;
  }
  // Keep the inner ring inside the outer ring and never self-crossing.
  for (let i = 1; i < n - 1; i++) {
    inner.lower[i] = Math.max(inner.lower[i], inner.upper[i]);
    outer.upper[i] = Math.min(outer.upper[i], inner.upper[i]);
    outer.lower[i] = Math.max(outer.lower[i], inner.lower[i]);
  }
  return { u, inner, outer };
}

/** Point on one ring at parameter s, as [u, v]. */
export function lipRingPoint(rings: LipRings, ring: 'inner' | 'outer', s: number): [number, number] {
  const t = ((s % 1) + 1) % 1;
  const upper = t <= 0.5;
  const x = (upper ? t * 2 : (1 - t) * 2) * (rings.u.length - 1);
  const i = Math.min(rings.u.length - 2, Math.floor(x));
  const f = x - i;
  const arc = rings[ring][upper ? 'upper' : 'lower'];
  return [rings.u[i] + (rings.u[i + 1] - rings.u[i]) * f, arc[i] + (arc[i + 1] - arc[i]) * f];
}

/** Debug overlay: stroke both rings (outer amber, inner cyan). */
export function drawLipRings(
  ctx: CanvasRenderingContext2D,
  rings: LipRings,
  cx: number,
  cy: number,
  cosT: number,
  sinT: number
): void {
  ctx.save();
  ctx.lineWidth = 1;
  for (const [ring, color] of [['outer', '#fbbf24'], ['inner', '#22d3ee']] as const) {
    ctx.beginPath();
    for (let k = 0; k < 96; k++) {
      const [u, v] = lipRingPoint(rings, ring, k / 96);
      const x = cx + u * cosT - v * sinT;
      const y = cy + u * sinT + v * cosT;
      if (k === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.closePath();
    ctx.strokeStyle = color;
    ctx.stroke();
  }
  ctx.restore();
}
