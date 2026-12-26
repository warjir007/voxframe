// Subpixel head-mask edge refinement.
//
// The moving-head silhouette is only as precise as the mask alpha edge.
// That alpha is a composite of a 256px multiclass category mask
// nearest-upsampled into the baked 512px PNG, a 512px hair-confidence
// raster, and stroked contour polygons. At render size the cheek edges
// therefore carry 2-7px staircase teeth and non-monotonic alpha
// (measured 2026-12-27: row-to-row edge steps up to 7px, alpha profile
// 70 -> 47 -> 26 -> 52 -> 255 across one cheek edge), which read as
// extra jagged bits sticking out of both cheeks once the mesh turns.
//
// Refinement: blur the alpha (two separable box passes ~ Gaussian),
// then remap through a centred smoothstep. For a straight edge the
// 0.5 crossing stays put (no systematic shrink/grow, so the erase
// layer and grey-wedge behaviour are unchanged), convex teeth narrower
// than the kernel lose their tip alpha, concave notches fill in, and
// the surviving edge is a smooth anti-aliased ramp instead of blocks.
// Interior alpha (soft wispy-hair alpha well inside the silhouette)
// and far-exterior alpha are preserved; only the boundary band is
// rewritten. Thin *soft* strands (orig alpha < 0.85) keep a fraction
// of their alpha so flyaway hair is not shaved off, while solid teeth
// (orig alpha ~1) get no such protection.

const smoothstep = (a: number, b: number, x: number): number => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** One separable box-blur pass (horizontal then vertical), edge-clamped. */
function boxBlurAlpha(
  src: Float32Array,
  width: number,
  height: number,
  radius: number
): Float32Array {
  const tmp = new Float32Array(src.length);
  const out = new Float32Array(src.length);
  const win = radius * 2 + 1;
  // Prefix sums with edge replication folded into the window sum.
  const prefix = new Float64Array(Math.max(width, height) + 1);
  for (let y = 0; y < height; y++) {
    const row = y * width;
    prefix[0] = 0;
    for (let x = 0; x < width; x++) prefix[x + 1] = prefix[x] + src[row + x];
    for (let x = 0; x < width; x++) {
      const x0 = x - radius;
      const x1 = x + radius;
      let sum = prefix[Math.min(width, x1 + 1)] - prefix[Math.max(0, x0)];
      if (x0 < 0) sum += -x0 * src[row];
      if (x1 >= width) sum += (x1 - width + 1) * src[row + width - 1];
      tmp[row + x] = sum / win;
    }
  }
  for (let x = 0; x < width; x++) {
    prefix[0] = 0;
    for (let y = 0; y < height; y++) prefix[y + 1] = prefix[y] + tmp[y * width + x];
    for (let y = 0; y < height; y++) {
      const y0 = y - radius;
      const y1 = y + radius;
      let sum = prefix[Math.min(height, y1 + 1)] - prefix[Math.max(0, y0)];
      if (y0 < 0) sum += -y0 * tmp[x];
      if (y1 >= height) sum += (y1 - height + 1) * tmp[(height - 1) * width + x];
      out[y * width + x] = sum / win;
    }
  }
  return out;
}

export interface MaskEdgeRefineOptions {
  /** Blur radius in px. Default scales with size: 3px at 720+. */
  radius?: number;
  /** Gentler pass for hand-brushed masks (respect deliberate strokes). */
  gentle?: boolean;
}

/**
 * Refine a mask alpha plane in place-copy fashion; returns a new
 * Uint8Array of the same length. Pure (no DOM) so it is unit-testable.
 */
export function refineMaskAlphaEdges(
  alpha: ArrayLike<number>,
  width: number,
  height: number,
  opts: MaskEdgeRefineOptions = {}
): Uint8Array {
  const total = width * height;
  const out = new Uint8Array(total);
  if (width < 8 || height < 8 || alpha.length < total) {
    for (let i = 0; i < total; i++) out[i] = alpha[i] ?? 0;
    return out;
  }
  const gentle = Boolean(opts.gentle);
  const radius = Math.max(
    1,
    Math.min(
      6,
      Math.round(opts.radius ?? Math.min(width, height) / 144) - (gentle ? 1 : 0)
    )
  );
  const src = new Float32Array(total);
  for (let i = 0; i < total; i++) src[i] = (alpha[i] ?? 0) / 255;

  // Morphological opening of the *solid* region first: blur+remap alone
  // reaches a fixed point with a ~2px bump where a tooth was, while an
  // opening (erode then dilate, disk radius-1) removes teeth narrower
  // than the disk outright and restores straight/convex cheek edges.
  // Soft alpha (< 0.85, wispy hair) never participates and is kept.
  const rOpen = Math.max(1, radius - 1);
  const offsets: Array<[number, number]> = [];
  for (let dy = -rOpen; dy <= rOpen; dy++)
    for (let dx = -rOpen; dx <= rOpen; dx++)
      if (dx * dx + dy * dy <= rOpen * rOpen + rOpen * 0.5) offsets.push([dx, dy]);
  const eroded = new Uint8Array(total);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (src[y * width + x] <= 0.85) continue;
      let all = 1;
      for (const [dx, dy] of offsets) {
        const nx = x + dx;
        const ny = y + dy;
        if (nx < 0 || nx >= width || ny < 0 || ny >= height || src[ny * width + nx] <= 0.85) {
          all = 0;
          break;
        }
      }
      eroded[y * width + x] = all;
    }
  }
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = y * width + x;
      if (src[i] <= 0.85) continue;
      let any = 0;
      for (const [dx, dy] of offsets) {
        const nx = x + dx;
        const ny = y + dy;
        if (nx >= 0 && nx < width && ny >= 0 && ny < height && eroded[ny * width + nx]) {
          any = 1;
          break;
        }
      }
      if (!any) src[i] = 0; // solid tooth / spike: removed before AA remap
    }
  }
  // Closing (dilate then erode) fills concave notches/holes of similar
  // scale, but only where some alpha already exists, so genuine gaps
  // between hair and wall/shoulder are never bridged.
  const dilated = new Uint8Array(total);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (src[y * width + x] <= 0.85) continue;
      for (const [dx, dy] of offsets) {
        const nx = x + dx;
        const ny = y + dy;
        if (nx >= 0 && nx < width && ny >= 0 && ny < height) dilated[ny * width + nx] = 1;
      }
    }
  }
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = y * width + x;
      if (src[i] > 0.85 || src[i] <= 0.08) continue;
      let all = 1;
      for (const [dx, dy] of offsets) {
        const nx = x + dx;
        const ny = y + dy;
        if (nx < 0 || nx >= width || ny < 0 || ny >= height || !dilated[ny * width + nx]) {
          all = 0;
          break;
        }
      }
      if (all) src[i] = 0.92; // notch fill; AA remap below softens it
    }
  }
  // Two box passes approximate a Gaussian with sigma ~ radius.
  const blurred = boxBlurAlpha(boxBlurAlpha(src, width, height, radius), width, height, radius);

  const lo = gentle ? 0.34 : 0.3;
  const hi = gentle ? 0.66 : 0.7;
  for (let i = 0; i < total; i++) {
    const orig = src[i];
    const b = blurred[i];
    if (b <= 0.03 || b >= 0.97) {
      out[i] = Math.round(src[i] * 255);
      continue;
    }
    const edge = smoothstep(lo, hi, b);
    // Solid pixels follow the smoothed contour exactly. Soft pixels
    // (wispy hair alpha) must never be solidified by the remap — a
    // uniform soft region stays uniform, and a thin soft strand keeps
    // a fraction of its alpha; solid teeth get no such protection.
    const solidness = smoothstep(0.75, 0.95, orig);
    const softTarget = Math.max(
      orig * (0.35 + 0.65 * smoothstep(0.02, 0.35, b)),
      Math.min(edge, orig)
    );
    const refined = solidness * edge + (1 - solidness) * softTarget;
    // Blend only inside the boundary band so interior soft alpha and
    // the far exterior stay byte-identical.
    const band =
      smoothstep(0.03, 0.16, b) * (1 - smoothstep(0.84, 0.97, b));
    const v = orig * (1 - band) + refined * band;
    out[i] = Math.round(Math.min(1, Math.max(0, v)) * 255);
  }
  return out;
}
