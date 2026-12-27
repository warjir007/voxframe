// Pure helpers for combining the semantic arm-region mask (painted by the user
// or produced by MediaPipe auto-rig) with the legacy colour-distance matte.
//
// The colour-distance matte fails on gradients, shadows and sleeves that share
// the background colour. The semantic mask is an explicit alpha raster in
// 0..1 portrait-normalised coordinates, so when present it is authoritative
// for the arm silhouette; the capsule envelope still bounds the reach so a
// sloppy mask can never grab the torso or face.

import { clamp, smoothstep } from './core';

/** Bilinearly sample a full-frame arm mask raster into an arm ROI of `size` canvas pixels. */
export function buildSemanticArmMaskRoi(
  alpha: Uint8Array,
  maskW: number,
  maskH: number,
  size: number,
  minX: number,
  minY: number,
  roiW: number,
  roiH: number
): Float32Array | null {
  if (alpha.length < maskW * maskH || maskW <= 0 || maskH <= 0 || size <= 0) return null;
  const scaleX = maskW / size;
  const scaleY = maskH / size;
  const out = new Float32Array(roiW * roiH);
  const inv255 = 1 / 255;
  for (let ly = 0; ly < roiH; ly++) {
    const gy = minY + ly;
    let my = (gy + 0.5) * scaleY - 0.5;
    if (my < 0) my = 0;
    else if (my > maskH - 1) my = maskH - 1;
    const y0 = my | 0;
    const y1 = y0 < maskH - 1 ? y0 + 1 : y0;
    const fy = my - y0;
    const row0 = y0 * maskW;
    const row1 = y1 * maskW;
    for (let lx = 0; lx < roiW; lx++) {
      const gx = minX + lx;
      let mx = (gx + 0.5) * scaleX - 0.5;
      if (mx < 0) mx = 0;
      else if (mx > maskW - 1) mx = maskW - 1;
      const x0 = mx | 0;
      const x1 = x0 < maskW - 1 ? x0 + 1 : x0;
      const fx = mx - x0;
      const a00 = alpha[row0 + x0] * inv255;
      const a10 = alpha[row0 + x1] * inv255;
      const a01 = alpha[row1 + x0] * inv255;
      const a11 = alpha[row1 + x1] * inv255;
      const top = a00 + (a10 - a00) * fx;
      const bot = a01 + (a11 - a01) * fx;
      out[ly * roiW + lx] = clamp(top + (bot - top) * fy, 0, 1);
    }
  }
  return out;
}

/**
 * Fill enclosed pinholes in an arm alpha mask (0..255) without altering the
 * outer silhouette. Colour-distance mattes leave small holes on shadows,
 * highlights and fabric folds; those holes become missing mesh triangles and
 * show up as tears once the arm deforms.
 */
export function fillEnclosedArmMaskHoles(
  mask: Uint8ClampedArray,
  w: number,
  h: number,
  threshold = 6
): Uint8ClampedArray {
  const total = w * h;
  const outside = new Uint8Array(total);
  const queue = new Int32Array(total);
  let head = 0;
  let tail = 0;
  const seed = (p: number) => {
    if (outside[p] || mask[p] > threshold) return;
    outside[p] = 1;
    queue[tail++] = p;
  };
  for (let x = 0; x < w; x++) {
    seed(x);
    seed((h - 1) * w + x);
  }
  for (let y = 0; y < h; y++) {
    seed(y * w);
    seed(y * w + w - 1);
  }
  while (head < tail) {
    const p = queue[head++];
    const x = p % w;
    const y = (p / w) | 0;
    if (x > 0) seed(p - 1);
    if (x + 1 < w) seed(p + 1);
    if (y > 0) seed(p - w);
    if (y + 1 < h) seed(p + w);
  }
  const repaired = new Uint8ClampedArray(mask);
  for (let p = 0; p < total; p++) {
    if (!outside[p] && mask[p] <= threshold) repaired[p] = 255;
  }
  return repaired;
}

/** Foreground authority: semantic mask when available, colour confidence otherwise. */
export function armForegroundGate(
  semantic01: number,
  colorConfidence: number,
  semanticActive: boolean
): number {
  if (!semanticActive) return colorConfidence;
  return smoothstep(0.04, 0.6, semantic01);
}
