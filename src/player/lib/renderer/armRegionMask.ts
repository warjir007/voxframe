import type { FaceLandmarks } from '../../../core/types';

export const ARM_REGION_MASK_RES = 512;

export interface ArmRegionMaskRaster {
  width: number;
  height: number;
  version: number;
  alpha: Uint8Array;
  canvas: HTMLCanvasElement;
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  hasArm: boolean;
  rowMinXNorm: Float32Array;
  rowMaxXNorm: Float32Array;
}

const INV_255 = 1 / 255;

let _cachedUrl = '';
let _cachedRaster: ArmRegionMaskRaster | null = null;
let _decodingUrl = '';
let _offscreenCanvas: HTMLCanvasElement | null = null;
let _decodeSeq = 0;
let _versionSeq = 0;

function buildArmRaster(
  sourceCanvas: HTMLCanvasElement
): ArmRegionMaskRaster | null {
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

  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const cCtx = canvas.getContext('2d');
  if (cCtx) {
    cCtx.drawImage(sourceCanvas, 0, 0, w, h);
  }

  _versionSeq++;
  const hasArm = solidCount >= 36 && maxX > minX && maxY > minY;
  return {
    width: w,
    height: h,
    version: _versionSeq,
    alpha,
    canvas,
    minX: hasArm ? minX : 0,
    maxX: hasArm ? maxX : 0,
    minY: hasArm ? minY : 0,
    maxY: hasArm ? maxY : 0,
    hasArm,
    rowMinXNorm,
    rowMaxXNorm,
  };
}

export function primeArmRegionMaskCanvas(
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

  const raster = buildArmRaster(sourceCanvas);
  if (!raster) return;
  _cachedUrl = url;
  _decodingUrl = '';
  _decodeSeq++;
  _cachedRaster = raster;
}

export function getArmRegionMaskRaster(
  landmarks: Pick<FaceLandmarks, 'armRegionMaskDataUrl' | 'armRegionMaskEnabled'> | null | undefined
): ArmRegionMaskRaster | null {
  const url =
    typeof landmarks?.armRegionMaskDataUrl === 'string' &&
    landmarks.armRegionMaskDataUrl.startsWith('data:image/')
      ? landmarks.armRegionMaskDataUrl
      : '';

  if (!url || landmarks?.armRegionMaskEnabled === false) {
    return null;
  }

  if (url === _cachedUrl && _cachedRaster) {
    return _cachedRaster.hasArm ? _cachedRaster : null;
  }

  if (typeof document !== 'undefined' && typeof Image !== 'undefined' && _decodingUrl !== url) {
    _decodingUrl = url;
    const seq = ++_decodeSeq;
    const img = new Image();

    const commitDecoded = () => {
      if (_decodeSeq !== seq || img.naturalWidth <= 0) return;
      if (!_offscreenCanvas) {
        _offscreenCanvas = document.createElement('canvas');
        _offscreenCanvas.width = ARM_REGION_MASK_RES;
        _offscreenCanvas.height = ARM_REGION_MASK_RES;
      }
      const w = _offscreenCanvas.width;
      const h = _offscreenCanvas.height;
      const ctx = _offscreenCanvas.getContext('2d', { willReadFrequently: true });
      if (!ctx) return;
      ctx.clearRect(0, 0, w, h);
      ctx.drawImage(img, 0, 0, w, h);
      const raster = buildArmRaster(_offscreenCanvas);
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

  return url === _cachedUrl && _cachedRaster?.hasArm ? _cachedRaster : null;
}

export function decodeArmRegionMaskAsync(
  landmarks: Pick<FaceLandmarks, 'armRegionMaskDataUrl' | 'armRegionMaskEnabled'> | null | undefined,
  onReady: () => void
): void {
  const url =
    typeof landmarks?.armRegionMaskDataUrl === 'string' &&
    landmarks.armRegionMaskDataUrl.startsWith('data:image/')
      ? landmarks.armRegionMaskDataUrl
      : '';
  if (!url || landmarks?.armRegionMaskEnabled === false) return;
  if (url === _cachedUrl && _cachedRaster) return;
  if (typeof document === 'undefined' || typeof Image === 'undefined') return;
  const img = new Image();
  img.onload = () => {
    if (img.naturalWidth <= 0) return;
    if (!_offscreenCanvas) {
      _offscreenCanvas = document.createElement('canvas');
      _offscreenCanvas.width = ARM_REGION_MASK_RES;
      _offscreenCanvas.height = ARM_REGION_MASK_RES;
    }
    const ctx = _offscreenCanvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return;
    ctx.clearRect(0, 0, _offscreenCanvas.width, _offscreenCanvas.height);
    ctx.drawImage(img, 0, 0, _offscreenCanvas.width, _offscreenCanvas.height);
    const raster = buildArmRaster(_offscreenCanvas);
    if (raster) {
      _cachedUrl = url;
      _cachedRaster = raster;
      _decodingUrl = '';
      onReady();
    }
  };
  img.src = url;
}

export function sampleArmRegionMask01(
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
