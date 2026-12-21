// Eye/brow/iris sprite caches and eyelid colour sampling.
// Split from lipSyncRenderer.ts (behaviour-preserving modularization).
import { BrowSpriteCacheEntry, EyeSpriteCacheEntry, ForeheadWrinkleCacheEntry, GlabellaSpriteCacheEntry, GlassesProtectMaskCache } from './types';
import { BROW_SEGMENTS, BROW_SPLINE_MAX_CTRL, EYE_CONTOUR_HALF_SAMPLES, MESH_BROW_COLS } from './math';
import { BROW_LUT_SEGMENTS, parseCachedCssRgb } from './mouth';
import { createMeshBrowLiveState } from './vfx';
import { R } from './state';
import { EyeCustomConfig, EyeMaskShape, EyebrowConfig, FaceLandmarks, GlassesFrameConfig } from '../../../core/types';
import { EyeMaskBezier, createEmptyEyeMaskBezier, getEyeIrisScale, getEyeNormalizedRadius, getPaintedGlassesMaskVersion, isPointInsideGlassesFrame } from '../../../core/anchorStorage';
import { EYE_GEOMETRY_RATIOS, createEmptyBuiltEyeGeometry, createEmptyOcularFrameState } from '../ocularExpression';

export const _glassesProtectCache: GlassesProtectMaskCache = {
  cfgRef: null,
  width: 0,
  height: 0,
  size: 0,
  paintedVer: -1,
  version: 0,
  minX: 0,
  maxX: -1,
  minY: 0,
  maxY: -1,
  lut: new Uint8Array(0),
};

export function getGlassesProtectMask(
  cfg: GlassesFrameConfig,
  width: number,
  height: number,
  size: number
): GlassesProtectMaskCache {
  const paintedVer = cfg.paintedMaskDataUrl && (cfg.paintedMaskEnabled ?? true)
    ? getPaintedGlassesMaskVersion()
    : 0;
  if (
    _glassesProtectCache.cfgRef === cfg &&
    _glassesProtectCache.width === width &&
    _glassesProtectCache.height === height &&
    _glassesProtectCache.size === size &&
    _glassesProtectCache.paintedVer === paintedVer
  ) {
    return _glassesProtectCache;
  }

  const totalPx = width * height;
  if (_glassesProtectCache.lut.length !== totalPx) {
    _glassesProtectCache.lut = new Uint8Array(totalPx);
  } else {
    _glassesProtectCache.lut.fill(0);
  }

  const lut = _glassesProtectCache.lut;
  const invSize1000 = size > 0 ? 1000 / size : 1;

  // Conservative bounding box in pixel coordinates (includes painted mask if present)
  let xStart = 0;
  let xEnd = width - 1;
  let yStart = 0;
  let yEnd = height - 1;
  const hasPainted = Boolean(cfg.paintedMaskDataUrl && (cfg.paintedMaskEnabled ?? true));
  if (!hasPainted) {
    const padNorm = Math.max(cfg.rimThickness, cfg.templeLength) + 18;
    const minNormX = Math.min(cfg.left.cx - cfg.left.rx, cfg.right.cx - cfg.right.rx) - padNorm;
    const maxNormX = Math.max(cfg.left.cx + cfg.left.rx, cfg.right.cx + cfg.right.rx) + padNorm;
    const minNormY = Math.min(cfg.left.cy - cfg.left.ry, cfg.right.cy - cfg.right.ry) - padNorm;
    const maxNormY = Math.max(cfg.left.cy + cfg.left.ry, cfg.right.cy + cfg.right.ry) + padNorm;
    const scaleToPx = size / 1000;
    xStart = Math.max(0, Math.floor(minNormX * scaleToPx));
    xEnd = Math.min(width - 1, Math.ceil(maxNormX * scaleToPx));
    yStart = Math.max(0, Math.floor(minNormY * scaleToPx));
    yEnd = Math.min(height - 1, Math.ceil(maxNormY * scaleToPx));
  }

  let minHitX = width;
  let maxHitX = -1;
  let minHitY = height;
  let maxHitY = -1;

  for (let py = yStart; py <= yEnd; py++) {
    const ny = py * invSize1000;
    const rowOff = py * width;
    for (let px = xStart; px <= xEnd; px++) {
      const nx = px * invSize1000;
      if (isPointInsideGlassesFrame(nx, ny, cfg)) {
        lut[rowOff + px] = 1;
        if (px < minHitX) minHitX = px;
        if (px > maxHitX) maxHitX = px;
        if (py < minHitY) minHitY = py;
        if (py > maxHitY) maxHitY = py;
      }
    }
  }

  _glassesProtectCache.cfgRef = cfg;
  _glassesProtectCache.width = width;
  _glassesProtectCache.height = height;
  _glassesProtectCache.size = size;
  _glassesProtectCache.paintedVer = paintedVer;
  _glassesProtectCache.version++;
  _glassesProtectCache.minX = minHitX;
  _glassesProtectCache.maxX = maxHitX;
  _glassesProtectCache.minY = minHitY;
  _glassesProtectCache.maxY = maxHitY;
  return _glassesProtectCache;
}

export const _tearTrailX = new Float32Array(12);

export const _tearTrailY = new Float32Array(12);

export const cachedIrisToneByPixels = new WeakMap<
  Uint8ClampedArray,
  Map<number, [number, number, number]>
>();

export function sampleIrisTone(
  sourcePixels: Uint8ClampedArray | undefined,
  width: number,
  height: number,
  cx: number,
  cy: number,
  r: number
): [number, number, number] {
  if (!sourcePixels) return [54, 34, 24];
  const rcx = Math.round(cx);
  const rcy = Math.round(cy);
  const rr = Math.round(r);
  let pixelCache = cachedIrisToneByPixels.get(sourcePixels);
  if (!pixelCache) {
    pixelCache = new Map();
    cachedIrisToneByPixels.set(sourcePixels, pixelCache);
  }
  const key = ((rcx & 0x3ff) << 20) | ((rcy & 0x3ff) << 10) | (rr & 0x3ff);
  const hit = pixelCache.get(key);
  if (hit) {
    return hit;
  }
  const step = Math.max(1, Math.round(r * 0.22));
  let bestLum = 999;
  let bestR = 54;
  let bestG = 34;
  let bestB = 24;
  for (let i = 0; i < 5; i++) {
    const ox = i === 1 ? -step : i === 2 ? step : 0;
    const oy = i === 3 ? -step : i === 4 ? step : 0;
    const sx = Math.max(0, Math.min(width - 1, Math.round(cx + ox)));
    const sy = Math.max(0, Math.min(height - 1, Math.round(cy + oy)));
    const idx = (sy * width + sx) * 4;
    const rrPx = sourcePixels[idx];
    const gg = sourcePixels[idx + 1];
    const bb = sourcePixels[idx + 2];
    const lum = 0.299 * rrPx + 0.587 * gg + 0.114 * bb;
    if (lum < bestLum) {
      bestLum = lum;
      bestR = rrPx;
      bestG = gg;
      bestB = bb;
    }
  }
  let res: [number, number, number];
  if (bestLum > 120) {
    const scale = 96 / Math.max(1, bestLum);
    res = [
      Math.max(24, Math.round(bestR * scale)),
      Math.max(18, Math.round(bestG * scale)),
      Math.max(14, Math.round(bestB * scale)),
    ];
  } else {
    res = [
      Math.max(22, bestR),
      Math.max(16, bestG),
      Math.max(14, bestB),
    ];
  }
  pixelCache.set(key, res);
  return res;
}

export const cachedIrisPaletteMap = new Map<
  number,
  { light: string; mid: string; dark: string; limbal: string }
>();

export function getCachedIrisPalette(irR: number, irG: number, irB: number) {
  const key = ((irR & 0xff) << 16) | ((irG & 0xff) << 8) | (irB & 0xff);
  let hit = cachedIrisPaletteMap.get(key);
  if (hit) return hit;
  const lightR = Math.min(255, Math.round(irR * 1.38 + 18));
  const lightG = Math.min(255, Math.round(irG * 1.38 + 14));
  const lightB = Math.min(255, Math.round(irB * 1.38 + 12));
  const darkR = Math.max(10, Math.round(irR * 0.48));
  const darkG = Math.max(8, Math.round(irG * 0.48));
  const darkB = Math.max(8, Math.round(irB * 0.48));
  hit = {
    light: `rgb(${lightR}, ${lightG}, ${lightB})`,
    mid: `rgb(${irR}, ${irG}, ${irB})`,
    dark: `rgb(${darkR}, ${darkG}, ${darkB})`,
    limbal: `rgba(${darkR}, ${darkG}, ${darkB}, 0.85)`,
  };
  cachedIrisPaletteMap.set(key, hit);
  return hit;
}

export function traceEyeMaskPath(c: CanvasRenderingContext2D, b: EyeMaskBezier): void {
  c.beginPath();
  if (b.hasOcclusion && b.occTop && b.occBot && b.occCtrl) {
    const isNasal = (b.occSide ?? 'inner') !== 'outer';
    if (isNasal) {
      c.moveTo(b.occTop.x, b.occTop.y);
      c.bezierCurveTo(b.u1c1.x, b.u1c1.y, b.u1c2.x, b.u1c2.y, b.upperPeak.x, b.upperPeak.y);
      c.bezierCurveTo(b.u2c1.x, b.u2c1.y, b.u2c2.x, b.u2c2.y, b.outer.x, b.outer.y);
      c.bezierCurveTo(b.l1c1.x, b.l1c1.y, b.l1c2.x, b.l1c2.y, b.lowerTrough.x, b.lowerTrough.y);
      c.bezierCurveTo(b.l2c1.x, b.l2c1.y, b.l2c2.x, b.l2c2.y, b.occBot.x, b.occBot.y);
      c.quadraticCurveTo(b.occCtrl.x, b.occCtrl.y, b.occTop.x, b.occTop.y);
    } else {
      c.moveTo(b.inner.x, b.inner.y);
      c.bezierCurveTo(b.u1c1.x, b.u1c1.y, b.u1c2.x, b.u1c2.y, b.upperPeak.x, b.upperPeak.y);
      c.bezierCurveTo(b.u2c1.x, b.u2c1.y, b.u2c2.x, b.u2c2.y, b.occTop.x, b.occTop.y);
      c.quadraticCurveTo(b.occCtrl.x, b.occCtrl.y, b.occBot.x, b.occBot.y);
      c.bezierCurveTo(b.l1c1.x, b.l1c1.y, b.l1c2.x, b.l1c2.y, b.lowerTrough.x, b.lowerTrough.y);
      c.bezierCurveTo(b.l2c1.x, b.l2c1.y, b.l2c2.x, b.l2c2.y, b.inner.x, b.inner.y);
    }
  } else {
    c.moveTo(b.inner.x, b.inner.y);
    c.bezierCurveTo(b.u1c1.x, b.u1c1.y, b.u1c2.x, b.u1c2.y, b.upperPeak.x, b.upperPeak.y);
    c.bezierCurveTo(b.u2c1.x, b.u2c1.y, b.u2c2.x, b.u2c2.y, b.outer.x, b.outer.y);
    c.bezierCurveTo(b.l1c1.x, b.l1c1.y, b.l1c2.x, b.l1c2.y, b.lowerTrough.x, b.lowerTrough.y);
    c.bezierCurveTo(b.l2c1.x, b.l2c1.y, b.l2c2.x, b.l2c2.y, b.inner.x, b.inner.y);
  }
  c.closePath();
}

export function traceCachedEyeAperturePath(c: CanvasRenderingContext2D, cache: EyeSpriteCacheEntry): void {
  if (cache.hasCustomContour && cache.contourCount >= 6) {
    c.beginPath();
    c.moveTo(cache.contourX[0], cache.contourY[0]);
    for (let i = 1; i < cache.contourCount; i++) {
      c.lineTo(cache.contourX[i], cache.contourY[i]);
    }
    c.closePath();
    return;
  }
  traceEyeMaskPath(c, cache.maskBez);
}

export function evalEyeContourPointTangent(
  cache: EyeSpriteCacheEntry,
  isUpper: boolean,
  u01: number,
  out: { x: number; y: number; tx: number; ty: number }
): void {
  const halfN = cache.contourUpperCount;
  const baseIdx = isUpper ? 0 : halfN;
  const count = isUpper ? halfN : cache.contourCount - halfN;
  if (count < 2) {
    out.x = 0;
    out.y = 0;
    out.tx = 1;
    out.ty = 0;
    return;
  }
  const f = Math.max(0, Math.min(1, u01)) * (count - 1);
  const i0 = Math.min(count - 2, Math.floor(f));
  const frac = f - i0;
  const x0 = cache.contourX[baseIdx + i0];
  const y0 = cache.contourY[baseIdx + i0];
  const x1 = cache.contourX[baseIdx + i0 + 1];
  const y1 = cache.contourY[baseIdx + i0 + 1];
  out.x = x0 + (x1 - x0) * frac;
  out.y = y0 + (y1 - y0) * frac;
  const prevI = Math.max(0, i0 - 1);
  const nextI = Math.min(count - 1, i0 + 2);
  out.tx = cache.contourX[baseIdx + nextI] - cache.contourX[baseIdx + prevI];
  out.ty = cache.contourY[baseIdx + nextI] - cache.contourY[baseIdx + prevI];
}

export function createEyeSpriteCacheEntry(): EyeSpriteCacheEntry {
  return {
    lidCanvas: document.createElement('canvas'),
    lidCtx: null,
    scleraCanvas: document.createElement('canvas'),
    scleraCtx: null,
    scleraValid: false,
    scleraSize: 0,
    scleraQR: -1,
    scleraQSpan: -1,
    hasCustomSclera: false,
    scleraR: -1,
    scleraG: -1,
    scleraB: -1,
    coverCanvas: document.createElement('canvas'),
    coverCtx: null,
    coverValid: false,
    coverSize: 0,
    coverQRad: -1,
    coverQRy: -1,
    coverQTilt: 99999,
    coverEr: -1,
    coverEg: -1,
    coverEb: -1,
    irisCanvas: document.createElement('canvas'),
    irisCtx: null,
    irisSize: 0,
    irisHalf: 0,
    irisValid: false,
    irisQRad: -1,
    irisQPupil: -1,
    irisQHi: -1,
    irisQCatch: -1,
    irisEyeStyle: 'realistic',
    irisR: -1,
    irisG: -1,
    irisB: -1,
    maskBez: createEmptyEyeMaskBezier(),
    hasCustomContour: false,
    contourCount: 0,
    contourUpperCount: 0,
    qContourHash: 0,
    contourX: new Float32Array(96),
    contourY: new Float32Array(96),
    size: 0,
    halfSize: 0,
    lidValid: false,
    qR: -1,
    qClosure: -1,
    qBrowShadow: -1,
    qLidShadow: -1,
    hasCustomLidColor: false,
    er: -1,
    eg: -1,
    eb: -1,
    mWidthScale: -1,
    mHeightScale: -1,
    mUpperArch: -1,
    mUpperPeakX: -1,
    mLowerArch: -1,
    mLowerPeakX: -1,
    mTiltDeg: 0,
    mInnerLift: 0,
    mOuterLift: 0,
    mFeather: -1,
    occEnabled: false,
    occSide: 'inner',
    occQInset: -1,
    occQAngle: 9999,
    occQCurv: 9999,
    lashEnabled: false,
    lashStyle: 'natural',
    qLashLen: -1,
    qLashDens: -1,
    qLashThick: -1,
    qLashCurl: -1,
    qLashFlare: -1,
    lashLower: false,
    qLashLowerLen: -1,
    lashR: -1,
    lashG: -1,
    lashB: -1,
    qLashOpac: -1,
    perioCanvas: document.createElement('canvas'),
    perioCtx: null,
    perioImageData: null,
    perioU32: null,
    perioValid: false,
    perioHasPixels: false,
    perioSourceRef: null,
    perioSize: 0,
    perioQSquint: -1,
    perioQLowerLid: -1,
    perioQProcerus: -1,
    perioQTension: -1,
    perioQEyeR: -1,
    perioQCx: -1,
    perioQCy: -1,
    perioGlassesVer: -1,
    perioMouthStyle: '',
    perioDrawMinX: 0,
    perioDrawMinY: 0,
    perioDrawW: 0,
    perioDrawH: 0,
    nativeLidCanvas: document.createElement('canvas'),
    nativeLidCtx: null,
    nativeLidImageData: null,
    nativeValid: false,
    nativeHasPixels: false,
    nativeSourceRef: null,
    nativeQClosure: -1,
    nativeQLowerLid: -1,
    nativeQLookX: 0,
    nativeQLookY: 0,
    nativeQHash: -1,
    nativeGlassesVer: -1,
    nativeIrisMaskVer: -1,
    nativeDrawMinX: 0,
    nativeDrawMinY: 0,
    nativeDrawW: 0,
    nativeDrawH: 0,
  };
}

export function createBrowSpriteCacheEntry(): BrowSpriteCacheEntry {
  return {
    canvas: document.createElement('canvas'),
    ctx: null,
    imageData: null,
    u32: null,
    valid: false,
    sourcePixelsRef: null,
    roiX: 0,
    roiY: 0,
    roiW: 0,
    roiH: 0,
    qInX: 0,
    qInY: 0,
    qPkX: 0,
    qPkY: 0,
    qTlX: 0,
    qTlY: 0,
    qSplitX: 0,
    qExtraHash: 0,
    qDInnerY: 0,
    qDPeakY: 0,
    qDTailY: 0,
    qPinchPx: 0,
    qFurrow: 0,
    qEyeR: 0,
    qEyeTopY: -1,
    glassesVer: -1,
    overlayMode: '',
    browStyle: '',
    browColor: '',
    qBrowThick: -1,
    qBrowOpac: -1,
    subBrowMuscleDeform: false,
    isNativeLid: false,
    qHidTopY: -1,
    hasPixels: false,
    drawPxMin: 0,
    drawPyMin: 0,
    drawW: 0,
    drawH: 0,
  };
}

export const foreheadWrinkleCache: ForeheadWrinkleCacheEntry = {
  canvas: document.createElement('canvas'),
  ctx: null,
  valid: false,
  sourcePixelsRef: null,
  roiX: 0,
  roiY: 0,
  roiW: 0,
  roiH: 0,
  qForehead: -1,
  qGlabella: -1,
  qAsym: 0,
  qLiftL: 0,
  qLiftR: 0,
  qEyeR: 0,
  qHideGlabella: 0,
  glassesVer: -1,
  hasPixels: false,
};

export const glabellaCache: GlabellaSpriteCacheEntry = {
  canvas: document.createElement('canvas'),
  ctx: null,
  imageData: null,
  u32: null,
  valid: false,
  sourcePixelsRef: null,
  roiX: 0,
  roiY: 0,
  roiW: 0,
  roiH: 0,
  qInMidX: 0,
  qInMidY: 0,
  qNasalY: 0,
  qBrowGap: 0,
  qEyeGap: 0,
  qEyeR: 0,
  qCorrugator: -1,
  qProcerus: -1,
  qTightness: -1,
  mouthStyle: '',
  glassesVer: -1,
  hasPixels: false,
  drawPxMin: 0,
  drawPyMin: 0,
  drawW: 0,
  drawH: 0,
};

export const leftBrowSpriteCache = createBrowSpriteCacheEntry();

export const rightBrowSpriteCache = createBrowSpriteCacheEntry();

export const leftEyeSpriteCache = createEyeSpriteCacheEntry();

export const rightEyeSpriteCache = createEyeSpriteCacheEntry();

export const _eyeMaskBezierScratch = createEmptyEyeMaskBezier();

export const _renderOcularScratch = createEmptyOcularFrameState();

export const _leftEyeGeomScratch = createEmptyBuiltEyeGeometry('left');

export const _rightEyeGeomScratch = createEmptyBuiltEyeGeometry('right');

export const _leftEyeAnchorScratch = { x: 0, y: 0, r: 0.06, irisScale: 1 };

export const _rightEyeAnchorScratch = { x: 0, y: 0, r: 0.06, irisScale: 1 };

export const _lashPtScratch = { x: 0, y: 0, tx: 1, ty: 0 };

export const _irisContourMetricsScratch = { scaleX: 1, scaleY: 1, offsetX: 0, offsetY: 0 };

export const _eyeCtrlUpX = new Float32Array(18);

export const _eyeCtrlUpY = new Float32Array(18);

export const _eyeCtrlUpProj = new Float32Array(18);

export const _eyeCtrlLoX = new Float32Array(18);

export const _eyeCtrlLoY = new Float32Array(18);

export const _eyeCtrlLoProj = new Float32Array(18);

export const _eyeBaseUpX = new Float32Array(EYE_CONTOUR_HALF_SAMPLES);

export const _eyeBaseUpY = new Float32Array(EYE_CONTOUR_HALF_SAMPLES);

export const _eyeBaseLoX = new Float32Array(EYE_CONTOUR_HALF_SAMPLES);

export const _eyeBaseLoY = new Float32Array(EYE_CONTOUR_HALF_SAMPLES);

export const _browSortX = new Float32Array(BROW_SPLINE_MAX_CTRL);

export const _browSortY = new Float32Array(BROW_SPLINE_MAX_CTRL);

export const _browSortDy = new Float32Array(BROW_SPLINE_MAX_CTRL);

export const _browSortProj = new Float32Array(BROW_SPLINE_MAX_CTRL);

export const _browTargetX = new Float32Array(BROW_SPLINE_MAX_CTRL);

export const _browTargetY = new Float32Array(BROW_SPLINE_MAX_CTRL);

export const _browSplineOrigY = new Float32Array(BROW_LUT_SEGMENTS + 1);

export const _browSplineDispY = new Float32Array(BROW_LUT_SEGMENTS + 1);

export const _browSplineDummyX = new Float32Array(BROW_LUT_SEGMENTS + 1);

export const _browDrawX = new Float32Array(29);

export const _browDrawY = new Float32Array(29);

export function fillIrisContourMetricsZeroAlloc(
  lm: FaceLandmarks,
  side: 'left' | 'right',
  canvasSize: number
): void {
  const active = side === 'left' ? lm.leftIrisContourActive : lm.rightIrisContourActive;
  if (!active) {
    _irisContourMetricsScratch.scaleX = 1;
    _irisContourMetricsScratch.scaleY = 1;
    _irisContourMetricsScratch.offsetX = 0;
    _irisContourMetricsScratch.offsetY = 0;
    return;
  }
  const center = side === 'left' ? lm.leftEye : lm.rightEye;
  const rPx = getEyeNormalizedRadius(lm, side) * canvasSize;
  const baseIrisR = Math.max(2, Math.min(rPx * 0.92, rPx * EYE_GEOMETRY_RATIOS.irisRatio * getEyeIrisScale(lm, side)));
  const il = side === 'left' ? lm.leftIrisLeft : lm.rightIrisLeft;
  const ir = side === 'left' ? lm.leftIrisRight : lm.rightIrisRight;
  const it = side === 'left' ? lm.leftIrisTop : lm.rightIrisTop;
  const ib = side === 'left' ? lm.leftIrisBottom : lm.rightIrisBottom;
  const scaleNorm = canvasSize / 1000;
  const cxPx = center.x * scaleNorm;
  const cyPx = center.y * scaleNorm;
  const halfW = il && ir ? Math.max(2, Math.hypot(ir.x - il.x, ir.y - il.y) * scaleNorm * 0.5) : baseIrisR;
  const halfH = it && ib ? Math.max(2, Math.hypot(ib.x - it.x, ib.y - it.y) * scaleNorm * 0.5) : baseIrisR;
  const midX =
    il && ir && it && ib
      ? (il.x + ir.x + it.x + ib.x) * 0.25 * scaleNorm
      : il && ir
        ? (il.x + ir.x) * 0.5 * scaleNorm
        : cxPx;
  const midY =
    il && ir && it && ib
      ? (il.y + ir.y + it.y + ib.y) * 0.25 * scaleNorm
      : it && ib
        ? (it.y + ib.y) * 0.5 * scaleNorm
        : cyPx;
  _irisContourMetricsScratch.scaleX = Math.max(0.35, Math.min(2.2, halfW / baseIrisR));
  _irisContourMetricsScratch.scaleY = Math.max(0.35, Math.min(2.2, halfH / baseIrisR));
  _irisContourMetricsScratch.offsetX = Math.max(-rPx * 0.85, Math.min(rPx * 0.85, midX - cxPx));
  _irisContourMetricsScratch.offsetY = Math.max(-rPx * 0.85, Math.min(rPx * 0.85, midY - cyPx));
}

export const _browLinkedEyeMaskScratch: EyeMaskShape = {
  widthScale: 1,
  heightScale: 1,
  upperArch: 0.72,
  upperPeakX: 0,
  lowerArch: 0.72,
  lowerPeakX: 0,
  tiltDeg: 0,
  innerLift: 0,
  outerLift: 0,
  feather: 0.42,
};

export const _browLinkedEyeCfgScratch: EyeCustomConfig = {
  eyelidClosure: 0,
  maxEyelidClosure: 1,
  pupilOffsetX: 0,
  pupilOffsetY: 0,
  maskPreset: 'custom',
  mask: _browLinkedEyeMaskScratch,
};

export const _meshBrowLeft = createMeshBrowLiveState();

export const _meshBrowRight = createMeshBrowLiveState();

export const _meshBrowUpperX = new Float32Array(MESH_BROW_COLS);

export const _meshBrowUpperY = new Float32Array(MESH_BROW_COLS);

export const _meshBrowMidX = new Float32Array(MESH_BROW_COLS);

export const _meshBrowMidY = new Float32Array(MESH_BROW_COLS);

export const _meshBrowLowerX = new Float32Array(MESH_BROW_COLS);

export const _meshBrowLowerY = new Float32Array(MESH_BROW_COLS);

export const _meshEyeMaskBezScratch = createEmptyEyeMaskBezier();

export function getReusableOcularBuffer(w: number, h: number) {
  if (!R.cachedOcularCanvas) {
    R.cachedOcularCanvas = document.createElement('canvas');
  }
  if (R.cachedOcularCanvas.width !== w || R.cachedOcularCanvas.height !== h) {
    R.cachedOcularCanvas.width = w;
    R.cachedOcularCanvas.height = h;
    R.cachedOcularImageData = null;
    R.cachedOcularImageU32 = null;
  }
  const octx = R.cachedOcularCanvas.getContext('2d');
  if (
    octx &&
    (!R.cachedOcularImageData ||
      R.cachedOcularImageData.width !== w ||
      R.cachedOcularImageData.height !== h)
  ) {
    R.cachedOcularImageData = octx.createImageData(w, h);
    R.cachedOcularImageU32 = new Uint32Array(
      R.cachedOcularImageData.data.buffer,
      R.cachedOcularImageData.data.byteOffset,
      R.cachedOcularImageData.data.byteLength >>> 2
    );
  }
  return {
    ocularCanvas: R.cachedOcularCanvas,
    ocularCtx: octx,
    ocularImageData: R.cachedOcularImageData,
    ocularImageU32: R.cachedOcularImageU32,
  };
}

export function ensureBrowRoiBuffers(cache: BrowSpriteCacheEntry, w: number, h: number): boolean {
  if (cache.canvas.width !== w || cache.canvas.height !== h) {
    cache.canvas.width = w;
    cache.canvas.height = h;
    cache.ctx = cache.canvas.getContext('2d');
    cache.imageData = null;
    cache.u32 = null;
  } else if (!cache.ctx) {
    cache.ctx = cache.canvas.getContext('2d');
  }
  const bctx = cache.ctx;
  if (!bctx) return false;
  if (!cache.imageData || cache.imageData.width !== w || cache.imageData.height !== h) {
    cache.imageData = bctx.createImageData(w, h);
    cache.u32 = new Uint32Array(
      cache.imageData.data.buffer,
      cache.imageData.data.byteOffset,
      cache.imageData.data.byteLength >>> 2
    );
  }
  return Boolean(cache.imageData && cache.u32);
}

export function ensureGlabellaRoiBuffers(cache: GlabellaSpriteCacheEntry, w: number, h: number): boolean {
  if (cache.canvas.width !== w || cache.canvas.height !== h) {
    cache.canvas.width = w;
    cache.canvas.height = h;
    cache.ctx = cache.canvas.getContext('2d');
    cache.imageData = null;
    cache.u32 = null;
  } else if (!cache.ctx) {
    cache.ctx = cache.canvas.getContext('2d');
  }
  const gctx = cache.ctx;
  if (!gctx) return false;
  if (!cache.imageData || cache.imageData.width !== w || cache.imageData.height !== h) {
    cache.imageData = gctx.createImageData(w, h);
    cache.u32 = new Uint32Array(
      cache.imageData.data.buffer,
      cache.imageData.data.byteOffset,
      cache.imageData.data.byteLength >>> 2
    );
  }
  return Boolean(cache.imageData && cache.u32);
}

export function ensureEyePerioBuffers(cache: EyeSpriteCacheEntry, targetSize: number): boolean {
  if (cache.perioCanvas.width !== targetSize || cache.perioCanvas.height !== targetSize) {
    cache.perioCanvas.width = targetSize;
    cache.perioCanvas.height = targetSize;
    cache.perioCtx = cache.perioCanvas.getContext('2d');
    cache.perioImageData = null;
    cache.perioU32 = null;
  } else if (!cache.perioCtx) {
    cache.perioCtx = cache.perioCanvas.getContext('2d');
  }
  const pctx = cache.perioCtx;
  if (!pctx) return false;
  if (!cache.perioImageData || cache.perioImageData.width !== targetSize || cache.perioImageData.height !== targetSize) {
    cache.perioImageData = pctx.createImageData(targetSize, targetSize);
    cache.perioU32 = new Uint32Array(
      cache.perioImageData.data.buffer,
      cache.perioImageData.data.byteOffset,
      cache.perioImageData.data.byteLength >>> 2
    );
  }
  return Boolean(cache.perioImageData && cache.perioU32);
}

export const _browUpperX = new Float32Array(BROW_SEGMENTS + 1);

export const _browUpperY = new Float32Array(BROW_SEGMENTS + 1);

export const _browLowerX = new Float32Array(BROW_SEGMENTS + 1);

export const _browLowerY = new Float32Array(BROW_SEGMENTS + 1);

export function drawStylizedEyebrow(
  ctx: CanvasRenderingContext2D,
  isLeft: boolean,
  inX: number,
  inY: number,
  pkX: number,
  pkY: number,
  tlX: number,
  tlY: number,
  eyeRadiusPx: number,
  browCfg: EyebrowConfig,
  furrowAmt: number,
  useCustomSpline = false
): void {
  const [br, bg, bb] = parseCachedCssRgb(browCfg.color);
  const ctrlX = 2 * pkX - 0.5 * (inX + tlX);
  const ctrlY = 2 * pkY - 0.5 * (inY + tlY);
  const isDraw = browCfg.overlayMode === 'draw';
  const baseHalfW = Math.max(1.35, eyeRadiusPx * 0.135 * browCfg.thickness);

  for (let i = 0; i <= BROW_SEGMENTS; i++) {
    const t = i / BROW_SEGMENTS;
    let bx: number;
    let by: number;
    let tx: number;
    let ty: number;
    if (useCustomSpline) {
      bx = _browDrawX[i];
      by = _browDrawY[i];
      const pPrev = i > 0 ? i - 1 : 0;
      const pNext = i < BROW_SEGMENTS ? i + 1 : BROW_SEGMENTS;
      tx = _browDrawX[pNext] - _browDrawX[pPrev];
      ty = _browDrawY[pNext] - _browDrawY[pPrev];
    } else {
      const omt = 1 - t;
      bx = omt * omt * inX + 2 * omt * t * ctrlX + t * t * tlX;
      by = omt * omt * inY + 2 * omt * t * ctrlY + t * t * tlY;
      tx = 2 * omt * (ctrlX - inX) + 2 * t * (tlX - ctrlX);
      ty = 2 * omt * (ctrlY - inY) + 2 * t * (tlY - ctrlY);
    }
    const len = Math.hypot(tx, ty) || 1;
    let nx = -ty / len;
    let ny = tx / len;
    if (ny > 0) {
      nx = -nx;
      ny = -ny;
    }
    const headRound = t < 0.09 ? 0.56 + 0.44 * (t / 0.09) : 1;
    const bodyTaper =
      t <= 0.5 ? 1.0 - t * 0.12 : Math.max(0.07, 0.94 * (1 - ((t - 0.5) / 0.5) * 0.9));
    const halfW = baseHalfW * headRound * bodyTaper;
    _browUpperX[i] = bx + nx * halfW;
    _browUpperY[i] = by + ny * halfW;
    _browLowerX[i] = bx - nx * halfW * 0.84;
    _browLowerY[i] = by - ny * halfW * 0.84;
  }

  ctx.save();
  // 1. Soft feathered skin-integration under-wash
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.strokeStyle = `rgba(${br}, ${bg}, ${bb}, ${(browCfg.opacity * (isDraw ? 0.24 : 0.16)).toFixed(3)})`;
  ctx.lineWidth = baseHalfW * 2.55;
  ctx.beginPath();
  if (useCustomSpline) {
    ctx.moveTo(_browDrawX[0], _browDrawY[0]);
    for (let i = 1; i <= BROW_SEGMENTS; i++) {
      ctx.lineTo(_browDrawX[i], _browDrawY[i]);
    }
  } else {
    ctx.moveTo(inX, inY);
    ctx.quadraticCurveTo(ctrlX, ctrlY, tlX, tlY);
  }
  ctx.stroke();

  // 2. Tapered eyebrow silhouette body
  ctx.fillStyle = `rgba(${br}, ${bg}, ${bb}, ${(browCfg.opacity * (isDraw ? 0.92 : 0.66)).toFixed(3)})`;
  ctx.beginPath();
  ctx.moveTo(_browUpperX[0], _browUpperY[0]);
  for (let i = 1; i <= BROW_SEGMENTS; i++) {
    ctx.lineTo(_browUpperX[i], _browUpperY[i]);
  }
  for (let i = BROW_SEGMENTS; i >= 0; i--) {
    ctx.lineTo(_browLowerX[i], _browLowerY[i]);
  }
  ctx.closePath();
  ctx.fill();

  // 3. Subtle directional hair strokes for natural texture
  const hairR = Math.max(0, br - 14);
  const hairG = Math.max(0, bg - 14);
  const hairB = Math.max(0, bb - 14);
  ctx.strokeStyle = `rgba(${hairR}, ${hairG}, ${hairB}, ${(browCfg.opacity * (isDraw ? 0.46 : 0.32)).toFixed(3)})`;
  ctx.lineWidth = Math.max(0.75, baseHalfW * 0.28);
  const dirSign = isLeft ? -1 : 1; // direction from inner corner toward outer tail
  const strokeCount = 9;
  for (let s = 0; s < strokeCount; s++) {
    const idx = Math.min(BROW_SEGMENTS - 1, Math.round(1 + (s / (strokeCount - 1)) * (BROW_SEGMENTS - 3)));
    const sx = (_browLowerX[idx] * 0.72 + _browUpperX[idx] * 0.28);
    const sy = (_browLowerY[idx] * 0.72 + _browUpperY[idx] * 0.28);
    const nextIdx = Math.min(BROW_SEGMENTS, idx + 1);
    const dx = (_browUpperX[nextIdx] - _browLowerX[idx]) * 0.82 + dirSign * baseHalfW * 0.35;
    const dy = (_browUpperY[nextIdx] - _browLowerY[idx]) * 0.88;
    ctx.beginPath();
    ctx.moveTo(sx, sy);
    ctx.lineTo(sx + dx, sy + dy);
    ctx.stroke();
  }

  // 4. Subtle glabella furrow crease accent when intensely furrowed
  if (furrowAmt > 0.22) {
    ctx.strokeStyle = `rgba(${hairR}, ${hairG}, ${hairB}, ${Math.min(0.24, (furrowAmt - 0.15) * 0.22 * browCfg.opacity).toFixed(3)})`;
    ctx.lineWidth = Math.max(0.9, baseHalfW * 0.25);
    const glX = inX - dirSign * Math.max(2, baseHalfW * 0.45);
    ctx.beginPath();
    ctx.moveTo(glX, inY - baseHalfW * 0.85);
    ctx.quadraticCurveTo(glX - dirSign * 1.2, inY + baseHalfW * 0.2, glX + dirSign * 0.6, inY + baseHalfW * 1.15);
    ctx.stroke();
  }
  ctx.restore();
}
