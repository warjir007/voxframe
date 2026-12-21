import type { FaceLandmarks } from '../../../core/types';

export const EYE_IRIS_MASK_RES = 1024;

export interface EyeIrisMaskRaster {
  width: number;
  height: number;
  alpha: Uint8Array;
  version: number;
}

const INV_255 = 1 / 255;

let _cachedUrl = '';
let _cachedRaster: EyeIrisMaskRaster | null = null;
let _decodingUrl = '';
let _offscreenCanvas: HTMLCanvasElement | null = null;
let _decodeSeq = 0;
let _maskVersion = 0;

function extractAlphaBuffer(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number
): Uint8Array {
  const data = ctx.getImageData(0, 0, w, h).data;
  const total = w * h;
  const alpha = new Uint8Array(total);
  for (let i = 0; i < total; i++) {
    alpha[i] = data[i * 4 + 3];
  }
  return alpha;
}

/**
 * Synchronously prime the eyeball/iris raster cache directly from the painter
 * canvas so brush/eraser strokes update native-lid rendering on the very next frame.
 */
export function primeEyeIrisMaskCanvas(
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

  const w = sourceCanvas.width;
  const h = sourceCanvas.height;
  const ctx = sourceCanvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return;

  _cachedUrl = url;
  _decodingUrl = '';
  _decodeSeq++;
  _maskVersion++;
  _cachedRaster = {
    width: w,
    height: h,
    alpha: extractAlphaBuffer(ctx, w, h),
    version: _maskVersion,
  };
}

/**
 * Retrieve the cached alpha raster for the user's hand-painted eyeball/iris mask.
 * Returns null if no custom mask is defined or if explicitly disabled.
 */
export function getEyeIrisMaskRaster(
  landmarks: Pick<FaceLandmarks, 'eyeIrisMaskDataUrl' | 'eyeIrisMaskEnabled'> | null | undefined
): EyeIrisMaskRaster | null {
  const url =
    typeof landmarks?.eyeIrisMaskDataUrl === 'string' &&
    landmarks.eyeIrisMaskDataUrl.startsWith('data:image/')
      ? landmarks.eyeIrisMaskDataUrl
      : '';

  if (!url || landmarks?.eyeIrisMaskEnabled === false) {
    return null;
  }

  if (url === _cachedUrl && _cachedRaster) {
    return _cachedRaster;
  }

  if (typeof document !== 'undefined' && typeof Image !== 'undefined' && _decodingUrl !== url) {
    _decodingUrl = url;
    const seq = ++_decodeSeq;
    const img = new Image();

    const commitDecoded = () => {
      if (_decodeSeq !== seq || img.naturalWidth <= 0) return;
      if (!_offscreenCanvas) {
        _offscreenCanvas = document.createElement('canvas');
        _offscreenCanvas.width = EYE_IRIS_MASK_RES;
        _offscreenCanvas.height = EYE_IRIS_MASK_RES;
      }
      const w = _offscreenCanvas.width;
      const h = _offscreenCanvas.height;
      const ctx = _offscreenCanvas.getContext('2d', { willReadFrequently: true });
      if (!ctx) return;
      ctx.clearRect(0, 0, w, h);
      ctx.drawImage(img, 0, 0, w, h);
      _cachedUrl = url;
      _maskVersion++;
      _cachedRaster = {
        width: w,
        height: h,
        alpha: extractAlphaBuffer(ctx, w, h),
        version: _maskVersion,
      };
      _decodingUrl = '';
    };

    img.onload = commitDecoded;
    img.src = url;
    if (img.complete && img.naturalWidth > 0) {
      commitDecoded();
    }
  }

  return url === _cachedUrl ? _cachedRaster : null;
}

/**
 * Zero-allocation bilinear sample of the painted eyeball mask in normalized [0..1].
 * 0 = outside eyeball (treated as sclera/eyelid background), 1 = inside eyeball/iris.
 */
export function sampleEyeIrisMask01(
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
