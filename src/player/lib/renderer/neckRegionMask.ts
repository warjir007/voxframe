import type { FaceLandmarks } from '../../../core/types';

export const NECK_REGION_MASK_RES = 512;

export interface NeckRegionMaskRaster {
  width: number;
  height: number;
  version: number;
  alpha: Uint8Array;
  canvas: HTMLCanvasElement;
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  hasNeck: boolean;
  /** Per-row left/right anatomical neck bounds in normalized [0..1] image coords (-1 when empty). */
  rowMinXNorm: Float32Array;
  rowMaxXNorm: Float32Array;
}

const INV_255 = 1 / 255;

let _cachedUrl = '';
let _cachedRaster: NeckRegionMaskRaster | null = null;
let _decodingUrl = '';
let _offscreenCanvas: HTMLCanvasElement | null = null;
let _decodeSeq = 0;
let _versionSeq = 0;

function buildNeckRaster(
  sourceCanvas: HTMLCanvasElement
): NeckRegionMaskRaster | null {
  const w = sourceCanvas.width;
  const h = sourceCanvas.height;
  if (w <= 0 || h <= 0) return null;
  const ctx = sourceCanvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return null;

  const data = ctx.getImageData(0, 0, w, h).data;
  const total = w * h;
  const alpha = new Uint8Array(total);
  const rowMinXNorm = new Float32Array(h);
  const rowMaxXNorm = new Float32Array(h);
  rowMinXNorm.fill(-1);
  rowMaxXNorm.fill(-1);

  let minX = w;
  let maxX = -1;
  let minY = h;
  let maxY = -1;
  let solidCount = 0;

  for (let y = 0; y < h; y++) {
    const rowOff = y * w;
    let rMin = w;
    let rMax = -1;
    for (let x = 0; x < w; x++) {
      const a = data[(rowOff + x) * 4 + 3];
      alpha[rowOff + x] = a;
      if (a >= 36) {
        if (x < rMin) rMin = x;
        if (x > rMax) rMax = x;
        solidCount++;
      }
    }
    if (rMax >= rMin) {
      rowMinXNorm[y] = rMin / w;
      rowMaxXNorm[y] = (rMax + 1) / w;
      if (rMin < minX) minX = rMin;
      if (rMax > maxX) maxX = rMax;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
  }

  // Clone into a stable owned canvas so mask stays valid across async updates.
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const cCtx = canvas.getContext('2d');
  if (cCtx) {
    cCtx.drawImage(sourceCanvas, 0, 0, w, h);
  }

  _versionSeq++;
  const hasNeck = solidCount >= 48 && maxX > minX && maxY > minY;
  return {
    width: w,
    height: h,
    version: _versionSeq,
    alpha,
    canvas,
    minX: hasNeck ? minX : 0,
    maxX: hasNeck ? maxX : 0,
    minY: hasNeck ? minY : 0,
    maxY: hasNeck ? maxY : 0,
    hasNeck,
    rowMinXNorm,
    rowMaxXNorm,
  };
}

/**
 * Synchronously prime the neck-region raster cache directly from the painter
 * canvas so brush/eraser strokes take effect on the very next frame with zero flicker.
 */
export function primeNeckRegionMaskCanvas(
  url: string | undefined,
  sourceCanvas?: HTMLCanvasElement | null
): void {
  if (!url || !sourceCanvas || sourceCanvas.width <= 0 || sourceCanvas.height <= 0) {
    if (!url) {
      _cachedUrl = '';
      _cachedRaster = null;
      _decodingUrl = '';
      _decodeSeq++;
    }
    return;
  }

  const raster = buildNeckRaster(sourceCanvas);
  if (!raster) return;
  _cachedUrl = url;
  _decodingUrl = '';
  _decodeSeq++;
  _cachedRaster = raster;
}

/**
 * Retrieve the cached alpha raster & contour bounds for the MediaPipe-detected
 * neck region mask. Zero per-frame allocation and zero cost when unset/disabled.
 */
export function getNeckRegionMaskRaster(
  landmarks: Pick<FaceLandmarks, 'neckRegionMaskDataUrl' | 'neckRegionMaskEnabled'> | null | undefined
): NeckRegionMaskRaster | null {
  const url =
    typeof landmarks?.neckRegionMaskDataUrl === 'string' &&
    landmarks.neckRegionMaskDataUrl.startsWith('data:image/')
      ? landmarks.neckRegionMaskDataUrl
      : '';

  if (!url || landmarks?.neckRegionMaskEnabled === false) {
    return null;
  }

  if (url === _cachedUrl && _cachedRaster) {
    return _cachedRaster.hasNeck ? _cachedRaster : null;
  }

  if (typeof document !== 'undefined' && typeof Image !== 'undefined' && _decodingUrl !== url) {
    _decodingUrl = url;
    const seq = ++_decodeSeq;
    const img = new Image();

    const commitDecoded = () => {
      if (_decodeSeq !== seq || img.naturalWidth <= 0) return;
      if (!_offscreenCanvas) {
        _offscreenCanvas = document.createElement('canvas');
        _offscreenCanvas.width = NECK_REGION_MASK_RES;
        _offscreenCanvas.height = NECK_REGION_MASK_RES;
      }
      const w = _offscreenCanvas.width;
      const h = _offscreenCanvas.height;
      const ctx = _offscreenCanvas.getContext('2d', { willReadFrequently: true });
      if (!ctx) return;
      ctx.clearRect(0, 0, w, h);
      ctx.drawImage(img, 0, 0, w, h);
      const raster = buildNeckRaster(_offscreenCanvas);
      if (raster) {
        _cachedUrl = url;
        _cachedRaster = raster;
      }
      _decodingUrl = '';
    };

    img.onload = commitDecoded;
    img.src = url;
    if (img.complete && img.naturalWidth > 0) {
      commitDecoded();
    }
  }

  return url === _cachedUrl && _cachedRaster?.hasNeck ? _cachedRaster : null;
}

/** Zero-allocation bilinear sample of the neck mask alpha in [0..1]. */
export function sampleNeckRegionMask01(
  alpha: Uint8Array,
  maskW: number,
  maskH: number,
  px: number,
  py: number,
  scaleX: number,
  scaleY: number
): number {
  let mx = (px + 0.5) * scaleX - 0.5;
  let my = (py + 0.5) * scaleY - 0.5;
  const maxX = maskW - 1;
  const maxY = maskH - 1;
  if (mx < 0) mx = 0;
  else if (mx > maxX) mx = maxX;
  if (my < 0) my = 0;
  else if (my > maxY) my = maxY;

  const x0 = mx | 0;
  const y0 = my | 0;
  const x1 = x0 < maxX ? x0 + 1 : x0;
  const y1 = y0 < maxY ? y0 + 1 : y0;
  const fx = mx - x0;
  const fy = my - y0;

  const row0 = y0 * maskW;
  const row1 = y1 * maskW;
  const a00 = alpha[row0 + x0];
  const a10 = alpha[row0 + x1];
  const a01 = alpha[row1 + x0];
  const a11 = alpha[row1 + x1];

  if ((a00 | a10 | a01 | a11) === 0) return 0;
  if ((a00 & a10 & a01 & a11) === 255) return 1;

  const top = a00 + (a10 - a00) * fx;
  const bot = a01 + (a11 - a01) * fx;
  return (top + (bot - top) * fy) * INV_255;
}
