import type { FaceLandmarks } from '../../../core/types';

export const DEPTH_MAP_RES = 256;

export interface DepthMapRaster {
  width: number;
  height: number;
  version: number;
  /** Normalized relative depth [0..1] (0 = farthest, 1 = closest to camera). */
  values: Float32Array;
  /** Grayscale canvas ready for WebGL texture upload (`R=G=B=depth, A=255`). */
  canvas: HTMLCanvasElement;
}

const INV_255 = 1 / 255;

let _cachedUrl = '';
let _cachedRaster: DepthMapRaster | null = null;
let _decodingUrl = '';
let _offscreenCanvas: HTMLCanvasElement | null = null;
let _decodeSeq = 0;
let _versionSeq = 0;

/**
 * Resolve normalized depth map strength multiplier [0..1.8] (default 1.0).
 */
export function getDepthMapStrength(
  landmarks: Pick<FaceLandmarks, 'depthMapStrength'> | null | undefined
): number {
  const s = landmarks?.depthMapStrength;
  if (typeof s === 'number' && Number.isFinite(s)) {
    return Math.max(0, Math.min(1.8, s));
  }
  return 1.0;
}

/**
 * Retrieve cached Depth Anything V2 raster & WebGL texture canvas.
 * Zero per-frame allocation and zero cost when unset or disabled.
 */
export function getDepthMapRaster(
  landmarks: Pick<FaceLandmarks, 'depthMapDataUrl' | 'depthMapEnabled'> | null | undefined
): DepthMapRaster | null {
  const url =
    typeof landmarks?.depthMapDataUrl === 'string' &&
    landmarks.depthMapDataUrl.startsWith('data:image/')
      ? landmarks.depthMapDataUrl
      : '';

  if (!url || landmarks?.depthMapEnabled === false) {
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
        _offscreenCanvas.width = DEPTH_MAP_RES;
        _offscreenCanvas.height = DEPTH_MAP_RES;
      }
      const w = _offscreenCanvas.width;
      const h = _offscreenCanvas.height;
      const ctx = _offscreenCanvas.getContext('2d', { willReadFrequently: true });
      if (!ctx) return;
      ctx.clearRect(0, 0, w, h);
      ctx.drawImage(img, 0, 0, w, h);
      const data = ctx.getImageData(0, 0, w, h).data;
      const total = w * h;
      const values = new Float32Array(total);
      for (let i = 0; i < total; i++) {
        values[i] = data[i * 4] * INV_255;
      }

      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const cCtx = canvas.getContext('2d');
      if (cCtx) {
        cCtx.drawImage(_offscreenCanvas, 0, 0, w, h);
      }

      _versionSeq++;
      _cachedUrl = url;
      _cachedRaster = {
        width: w,
        height: h,
        version: _versionSeq,
        values,
        canvas,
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
 * Zero-allocation bilinear depth sample in normalized [0..1] (0 = far, 1 = near).
 */
export function sampleDepthMap01(
  raster: DepthMapRaster,
  px: number,
  py: number,
  viewW: number,
  viewH: number
): number {
  const w = raster.width;
  const h = raster.height;
  const maxX = w - 1;
  const maxY = h - 1;
  let mx = ((px + 0.5) / Math.max(1, viewW)) * w - 0.5;
  let my = ((py + 0.5) / Math.max(1, viewH)) * h - 0.5;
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

  const vals = raster.values;
  const row0 = y0 * w;
  const row1 = y1 * w;
  const v00 = vals[row0 + x0];
  const v10 = vals[row0 + x1];
  const v01 = vals[row1 + x0];
  const v11 = vals[row1 + x1];
  const top = v00 + (v10 - v00) * fx;
  const bot = v01 + (v11 - v01) * fx;
  return top + (bot - top) * fy;
}
