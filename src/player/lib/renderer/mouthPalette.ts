// CSS colour parsing/cache and RGB distance for mouth rendering.
// Split verbatim from mouth.ts (behaviour-preserving modularization).

export const cachedCssRgbMap = new Map<string, [number, number, number]>();

export function parseCachedCssRgb(color: string): [number, number, number] {
  const hit = cachedCssRgbMap.get(color);
  if (hit) return hit;
  let rgb: [number, number, number] = [228, 186, 166];
  const m = color.match(/(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/);
  if (m) {
    rgb = [Number(m[1]), Number(m[2]), Number(m[3])];
  } else if (color.startsWith('#') && (color.length === 7 || color.length === 4)) {
    if (color.length === 7) {
      const r = parseInt(color.slice(1, 3), 16);
      const g = parseInt(color.slice(3, 5), 16);
      const b = parseInt(color.slice(5, 7), 16);
      rgb = [
        Number.isNaN(r) ? 228 : r,
        Number.isNaN(g) ? 186 : g,
        Number.isNaN(b) ? 166 : b,
      ];
    } else {
      const r = parseInt(color[1] + color[1], 16);
      const g = parseInt(color[2] + color[2], 16);
      const b = parseInt(color[3] + color[3], 16);
      rgb = [
        Number.isNaN(r) ? 228 : r,
        Number.isNaN(g) ? 186 : g,
        Number.isNaN(b) ? 166 : b,
      ];
    }
  }
  cachedCssRgbMap.set(color, rgb);
  return rgb;
}

export function rgbDist(
  pixels: Uint8ClampedArray,
  idx: number,
  r2: number,
  g2: number,
  b2: number
): number {
  const dr = pixels[idx] - r2;
  const dg = pixels[idx + 1] - g2;
  const db = pixels[idx + 2] - b2;
  return Math.sqrt(dr * dr + dg * dg + db * db);
}
