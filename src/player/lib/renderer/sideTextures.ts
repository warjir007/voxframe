/**
 * Color-matching helper for blending side-view photos onto the 3D head mesh.
 *
 * Samples the same visible facial skin landmarks (forehead, nose bridge, and
 * near-camera cheek) from both the frontal portrait canvas and each decoded
 * side photo, computing a clamped per-channel RGB gain so the seam between
 * views stays natural. Results are cached per photo URL so per-frame calls in
 * the render loop are O(1) with zero allocations.
 */
import { showsImageLeft, type SideView } from '../../../core/sideViews';

export type RgbGain = [number, number, number];

const IDENTITY_GAIN: RgbGain = [1, 1, 1];
const SAMPLE_SIZE = 128;

// Stable, non-occluded skin landmarks (MediaPipe 468 topology).
const CENTER_SKIN_INDICES = [10, 151, 9, 8, 168, 6, 197, 195];
const IMAGE_LEFT_CHEEK_INDICES = [50, 101, 118, 119, 123, 147, 187, 205, 206];
const IMAGE_RIGHT_CHEEK_INDICES = [280, 330, 347, 348, 352, 376, 411, 425, 426];

interface SideGainEntry {
  status: 'loading' | 'ready' | 'error';
  gain: RgbGain;
  frontKey: string;
}

const gainCache = new Map<string, SideGainEntry>();
const MAX_CACHE_ENTRIES = 16;

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

function medianChannel(values: number[]): number {
  if (values.length === 0) return 0;
  values.sort((a, b) => a - b);
  return values[values.length >> 1];
}

function sampleMedianRgb(
  data: Uint8ClampedArray,
  w: number,
  h: number,
  indices: number[],
  getXY: (idx: number) => [number, number],
): [number, number, number] | null {
  const rs: number[] = [];
  const gs: number[] = [];
  const bs: number[] = [];
  for (const idx of indices) {
    const [nx, ny] = getXY(idx);
    if (!Number.isFinite(nx) || !Number.isFinite(ny)) continue;
    const cx = Math.round(clamp(nx, 0, 1) * (w - 1));
    const cy = Math.round(clamp(ny, 0, 1) * (h - 1));
    for (let dy = -1; dy <= 1; dy++) {
      const py = cy + dy;
      if (py < 0 || py >= h) continue;
      for (let dx = -1; dx <= 1; dx++) {
        const px = cx + dx;
        if (px < 0 || px >= w) continue;
        const off = (py * w + px) * 4;
        const a = data[off + 3];
        if (a < 200) continue;
        const r = data[off];
        const g = data[off + 1];
        const b = data[off + 2];
        // Skip near-black hair/shadow pixels and blown-out highlights.
        const luma = 0.299 * r + 0.587 * g + 0.114 * b;
        if (luma < 24 || luma > 248) continue;
        rs.push(r);
        gs.push(g);
        bs.push(b);
      }
    }
  }
  if (rs.length < 6) return null;
  return [medianChannel(rs), medianChannel(gs), medianChannel(bs)];
}

function computeGainFromImage(
  img: HTMLImageElement,
  view: SideView,
  frontVerts: ArrayLike<number>,
  liveFace: HTMLCanvasElement,
  width: number,
  height: number,
): RgbGain {
  try {
    if (typeof document === 'undefined') return IDENTITY_GAIN;
    if (frontVerts.length < 468 * 3 || view.points.length < 468 * 2) return IDENTITY_GAIN;

    const sideCanvas = document.createElement('canvas');
    sideCanvas.width = SAMPLE_SIZE;
    sideCanvas.height = SAMPLE_SIZE;
    const sCtx = sideCanvas.getContext('2d', { willReadFrequently: true });
    if (!sCtx) return IDENTITY_GAIN;
    sCtx.drawImage(img, 0, 0, SAMPLE_SIZE, SAMPLE_SIZE);
    const sideData = sCtx.getImageData(0, 0, SAMPLE_SIZE, SAMPLE_SIZE).data;

    const frontCanvas = document.createElement('canvas');
    frontCanvas.width = SAMPLE_SIZE;
    frontCanvas.height = SAMPLE_SIZE;
    const fCtx = frontCanvas.getContext('2d', { willReadFrequently: true });
    if (!fCtx) return IDENTITY_GAIN;
    fCtx.drawImage(liveFace, 0, 0, SAMPLE_SIZE, SAMPLE_SIZE);
    const frontData = fCtx.getImageData(0, 0, SAMPLE_SIZE, SAMPLE_SIZE).data;

    const cheek = showsImageLeft(view.points) ? IMAGE_LEFT_CHEEK_INDICES : IMAGE_RIGHT_CHEEK_INDICES;
    const indices = [...CENTER_SKIN_INDICES, ...cheek];

    const fw = Math.max(1, width);
    const fh = Math.max(1, height);
    const frontRgb = sampleMedianRgb(frontData, SAMPLE_SIZE, SAMPLE_SIZE, indices, (i) => [
      (frontVerts[i * 3] / 1000) * (fw / Math.max(1, liveFace.width || fw)),
      (frontVerts[i * 3 + 1] / 1000) * (fh / Math.max(1, liveFace.height || fh)),
    ]);
    const sideRgb = sampleMedianRgb(sideData, SAMPLE_SIZE, SAMPLE_SIZE, indices, (i) => [
      view.points[i * 2],
      view.points[i * 2 + 1],
    ]);
    if (!frontRgb || !sideRgb) return IDENTITY_GAIN;

    return [
      clamp(frontRgb[0] / Math.max(12, sideRgb[0]), 0.72, 1.38),
      clamp(frontRgb[1] / Math.max(12, sideRgb[1]), 0.72, 1.38),
      clamp(frontRgb[2] / Math.max(12, sideRgb[2]), 0.72, 1.38),
    ];
  } catch {
    return IDENTITY_GAIN;
  }
}

/**
 * Returns per-channel RGB gain `[r, g, b]` to match a side photo's skin tone
 * to the frontal portrait canvas. Returns `[1, 1, 1]` while decoding or on error.
 */
export function sideColorGain(
  view: SideView,
  frontVerts: ArrayLike<number>,
  liveFace: HTMLCanvasElement,
  width: number,
  height: number,
): RgbGain {
  if (!view?.dataUrl || typeof Image === 'undefined') return IDENTITY_GAIN;
  const frontKey = `${Math.round(frontVerts[10 * 3] ?? 0)}:${Math.round(frontVerts[152 * 3 + 1] ?? 0)}:${width}x${height}`;
  const cached = gainCache.get(view.dataUrl);
  if (cached && cached.frontKey === frontKey) {
    return cached.gain;
  }

  if (gainCache.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = gainCache.keys().next().value;
    if (oldestKey !== undefined) gainCache.delete(oldestKey);
  }

  const entry: SideGainEntry = { status: 'loading', gain: IDENTITY_GAIN, frontKey };
  gainCache.set(view.dataUrl, entry);

  const img = new Image();
  img.onload = () => {
    entry.gain = computeGainFromImage(img, view, frontVerts, liveFace, width, height);
    entry.status = 'ready';
  };
  img.onerror = () => {
    entry.gain = IDENTITY_GAIN;
    entry.status = 'error';
  };
  img.src = view.dataUrl;

  if (img.complete && img.naturalWidth > 0) {
    entry.gain = computeGainFromImage(img, view, frontVerts, liveFace, width, height);
    entry.status = 'ready';
  }

  return entry.gain;
}
