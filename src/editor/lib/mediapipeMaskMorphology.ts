// Binary-mask morphology for MediaPipe segmentation post-processing,
// split out of mediapipeHeadFit.ts: pure Uint8Array transforms with no
// runtime/canvas dependency, unit-testable in isolation.

import type { Point2D } from '../../core/types';

/**
 * Scanline rasterize the 36-point face oval polygon into a binary mask buffer
 * so shadowed cheeks, beards, sunglasses, or lenses never leave holes in the 3D head mask.
 */
export function rasterizePolygonIntoMask(
  mask: Uint8Array,
  size: number,
  polyNorm: Point2D[]
): void {
  const n = polyNorm.length;
  if (n < 3) return;
  let minY = size - 1;
  let maxY = 0;
  const px = new Float32Array(n);
  const py = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    px[i] = (polyNorm[i].x / 1000) * size;
    py[i] = (polyNorm[i].y / 1000) * size;
    if (py[i] < minY) minY = Math.floor(py[i]);
    if (py[i] > maxY) maxY = Math.ceil(py[i]);
  }
  minY = Math.max(0, minY);
  maxY = Math.min(size - 1, maxY);
  const xs: number[] = [];
  for (let y = minY; y <= maxY; y++) {
    const sy = y + 0.5;
    xs.length = 0;
    for (let i = 0, j = n - 1; i < n; j = i++) {
      const y0 = py[i];
      const y1 = py[j];
      if ((y0 <= sy && y1 > sy) || (y1 <= sy && y0 > sy)) {
        const t = (sy - y0) / (y1 - y0);
        xs.push(px[i] + t * (px[j] - px[i]));
      }
    }
    xs.sort((a, b) => a - b);
    for (let k = 0; k + 1 < xs.length; k += 2) {
      const xStart = Math.max(0, Math.floor(xs[k]));
      const xEnd = Math.min(size - 1, Math.ceil(xs[k + 1]));
      const row = y * size;
      for (let x = xStart; x <= xEnd; x++) {
        mask[row + x] = 1;
      }
    }
  }
}

/**
 * Keep only candidate head/hair/accessory mask pixels connected to the core face oval
 * (removes stray background hands, second people, or noise speckles).
 */
export function filterConnectedToSeeds(
  allowed: Uint8Array,
  seed: Uint8Array,
  size: number
): Uint8Array {
  const total = size * size;
  const visited = new Uint8Array(total);
  const queue = new Int32Array(total);
  let head = 0;
  let tail = 0;
  for (let i = 0; i < total; i++) {
    if (seed[i]) {
      visited[i] = 1;
      queue[tail++] = i;
    }
  }
  while (head < tail) {
    const idx = queue[head++];
    const x = idx % size;
    const y = (idx - x) / size;
    if (x > 0) {
      const n = idx - 1;
      if (!visited[n] && allowed[n]) { visited[n] = 1; queue[tail++] = n; }
    }
    if (x + 1 < size) {
      const n = idx + 1;
      if (!visited[n] && allowed[n]) { visited[n] = 1; queue[tail++] = n; }
    }
    if (y > 0) {
      const n = idx - size;
      if (!visited[n] && allowed[n]) { visited[n] = 1; queue[tail++] = n; }
    }
    if (y + 1 < size) {
      const n = idx + size;
      if (!visited[n] && allowed[n]) { visited[n] = 1; queue[tail++] = n; }
    }
  }
  return visited;
}

/**
 * Single fast 3x3 morphological closing (dilate then erode) to seal tiny pinholes
 * between hair strands, glasses frames, and ears.
 */
export function morphClose3x3(src: Uint8Array, size: number): Uint8Array {
  const total = size * size;
  const dil = new Uint8Array(total);
  for (let y = 0; y < size; y++) {
    const row = y * size;
    for (let x = 0; x < size; x++) {
      let on = 0;
      for (let dy = -1; dy <= 1 && !on; dy++) {
        const ny = y + dy;
        if (ny < 0 || ny >= size) continue;
        const nrow = ny * size;
        for (let dx = -1; dx <= 1; dx++) {
          const nx = x + dx;
          if (nx >= 0 && nx < size && src[nrow + nx]) {
            on = 1;
            break;
          }
        }
      }
      dil[row + x] = on;
    }
  }
  const out = new Uint8Array(total);
  for (let y = 0; y < size; y++) {
    const row = y * size;
    for (let x = 0; x < size; x++) {
      let all = 1;
      for (let dy = -1; dy <= 1 && all; dy++) {
        const ny = y + dy;
        if (ny < 0 || ny >= size) { all = 0; break; }
        const nrow = ny * size;
        for (let dx = -1; dx <= 1; dx++) {
          const nx = x + dx;
          if (nx < 0 || nx >= size || !dil[nrow + nx]) {
            all = 0;
            break;
          }
        }
      }
      out[row + x] = all;
    }
  }
  return out;
}

/**
 * Remove 1px staircase teeth / fill 1px notches left by nearest-neighbour
 * upsampling the 256px category mask to the 512px bake grid. A set pixel
 * with <=2 set neighbours is a tooth tip; an unset pixel with >=7 set
 * neighbours is a notch. Two passes; genuine hair strands (long, >=3
 * neighbours along their length) survive.
 */
export function despikeMask(src: Uint8Array, size: number): Uint8Array {
  let cur = src;
  for (let pass = 0; pass < 2; pass++) {
    const out = new Uint8Array(cur);
    for (let y = 0; y < size; y++) {
      const row = y * size;
      for (let x = 0; x < size; x++) {
        let n = 0;
        for (let dy = -1; dy <= 1; dy++) {
          const ny = y + dy;
          if (ny < 0 || ny >= size) continue;
          const nrow = ny * size;
          for (let dx = -1; dx <= 1; dx++) {
            if (dx === 0 && dy === 0) continue;
            const nx = x + dx;
            if (nx >= 0 && nx < size && cur[nrow + nx]) n++;
          }
        }
        const idx = row + x;
        if (cur[idx] && n <= 2) out[idx] = 0;
        else if (!cur[idx] && n >= 7) out[idx] = 1;
      }
    }
    cur = out;
  }
  return cur;
}
