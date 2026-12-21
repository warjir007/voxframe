import { resolveFullLandmarks } from '../../../core/anchorStorage';
import type { FaceLandmarks, Point2D } from '../../../core/types';
import { getEyeIrisMaskRaster, sampleEyeIrisMask01 } from './eyeIrisMask';
import {
  NUM_NAT_SAMPLES,
  evalCatmullRomChainZeroAlloc,
  sampleBilinearInto,
  sortCtrlPointsByU,
} from './math';
import {
  _natCtrlX,
  _natCtrlY,
  _natLoChordU,
  _natLoV,
  _natRgbScratch,
  _natTmpV,
  _natUpChordU,
  _natUpV,
  resampleNatCurveByU,
} from './mouth';

const MAX_SCLERA_SAMPLES = 72;
const _sclR = new Float32Array(MAX_SCLERA_SAMPLES);
const _sclG = new Float32Array(MAX_SCLERA_SAMPLES);
const _sclB = new Float32Array(MAX_SCLERA_SAMPLES);
const _sclL = new Float32Array(MAX_SCLERA_SAMPLES);

export function rgbToHexColor(r: number, g: number, b: number): string {
  const clampByte = (v: number) => Math.max(0, Math.min(255, Math.round(v)));
  const hexByte = (v: number) => clampByte(v).toString(16).padStart(2, '0');
  return `#${hexByte(r)}${hexByte(g)}${hexByte(b)}`;
}

/**
 * Sample the true portrait sclera RGB directly from clean non-iris pockets inside
 * the already-resampled `_natUpV`..`_natLoV` eye aperture. Zero allocations.
 */
export function sampleEyeScleraFromResampledAperture(
  sourcePixels: Uint8ClampedArray,
  width: number,
  height: number,
  pInnerX: number,
  pInnerY: number,
  ux: number,
  uy: number,
  nx: number,
  ny: number,
  chordLen: number,
  irisCx: number,
  irisCy: number,
  iUx: number,
  iUy: number,
  iVx: number,
  iVy: number,
  invIrisRx: number,
  invIrisRy: number,
  irisAlpha: Uint8Array | null,
  irisMaskW: number,
  irisMaskH: number,
  irisScaleX: number,
  irisScaleY: number,
  outRgb: [number, number, number]
): boolean {
  let sCnt = 0;

  const isExcludedByIris = (px: number, py: number, minDistRatio: number, maxMaskVal: number): boolean => {
    if (irisAlpha !== null) {
      const mC = sampleEyeIrisMask01(irisAlpha, irisMaskW, irisMaskH, px, py, irisScaleX, irisScaleY);
      if (mC > maxMaskVal) return true;
      // Dilate exclusion by ~1.8px so dark limbus anti-aliasing does not taint sclera
      const pad = 1.8;
      if (
        sampleEyeIrisMask01(irisAlpha, irisMaskW, irisMaskH, px - pad, py, irisScaleX, irisScaleY) > maxMaskVal ||
        sampleEyeIrisMask01(irisAlpha, irisMaskW, irisMaskH, px + pad, py, irisScaleX, irisScaleY) > maxMaskVal ||
        sampleEyeIrisMask01(irisAlpha, irisMaskW, irisMaskH, px, py - pad, irisScaleX, irisScaleY) > maxMaskVal ||
        sampleEyeIrisMask01(irisAlpha, irisMaskW, irisMaskH, px, py + pad, irisScaleX, irisScaleY) > maxMaskVal
      ) {
        return true;
      }
      return false;
    }
    const rdx = px - irisCx;
    const rdy = py - irisCy;
    const d = Math.hypot(
      (rdx * iUx + rdy * iUy) * invIrisRx,
      (rdx * iVx + rdy * iVy) * invIrisRy
    );
    return d < minDistRatio;
  };

  const scanGrid = (
    uMin: number,
    uMax: number,
    nCols: number,
    vStartFrac: number,
    vStepFrac: number,
    nRows: number,
    minDistRatio: number,
    maxMaskVal: number
  ) => {
    for (let k = 0; k < nCols && sCnt < MAX_SCLERA_SAMPLES; k++) {
      const uf = uMin + ((uMax - uMin) * (k + 0.5)) / nCols;
      const binF = uf * (NUM_NAT_SAMPLES - 1);
      const b0 = Math.floor(binF);
      const b1 = Math.min(NUM_NAT_SAMPLES - 1, b0 + 1);
      const tb = binF - b0;
      const vu = _natUpV[b0] * (1 - tb) + _natUpV[b1] * tb;
      const vl = _natLoV[b0] * (1 - tb) + _natLoV[b1] * tb;
      const span = vl - vu;
      if (span < 1.6) continue;

      for (let rIdx = 0; rIdx < nRows && sCnt < MAX_SCLERA_SAMPLES; rIdx++) {
        const vf = vu + span * (vStartFrac + rIdx * vStepFrac);
        const px = pInnerX + ux * (uf * chordLen) + nx * vf;
        const py = pInnerY + uy * (uf * chordLen) + ny * vf;
        if (isExcludedByIris(px, py, minDistRatio, maxMaskVal)) continue;

        sampleBilinearInto(sourcePixels, width, height, px, py, _natRgbScratch);
        const r = _natRgbScratch[0];
        const g = _natRgbScratch[1];
        const b = _natRgbScratch[2];
        _sclR[sCnt] = r;
        _sclG[sCnt] = g;
        _sclB[sCnt] = b;
        _sclL[sCnt] = 0.299 * r + 0.587 * g + 0.114 * b;
        sCnt++;
      }
    }
  };

  // Pass 1: Strict central band strictly away from lashes, waterline, and iris rim
  scanGrid(0.09, 0.91, 16, 0.28, 0.16, 4, 1.12, 0.03);

  // Pass 2 fallback: Widen slightly for tight/large-iris anime eyes
  if (sCnt < 4) {
    scanGrid(0.05, 0.95, 18, 0.22, 0.18, 4, 1.03, 0.12);
  }

  if (sCnt <= 0) return false;

  // Insertion sort ascending by luminance so we discard dark lashes/shadows and hot specular dots
  for (let i = 1; i < sCnt; i++) {
    const kl = _sclL[i];
    const kr = _sclR[i];
    const kg = _sclG[i];
    const kb = _sclB[i];
    let j = i - 1;
    while (j >= 0 && _sclL[j] > kl) {
      _sclL[j + 1] = _sclL[j];
      _sclR[j + 1] = _sclR[j];
      _sclG[j + 1] = _sclG[j];
      _sclB[j + 1] = _sclB[j];
      j--;
    }
    _sclL[j + 1] = kl;
    _sclR[j + 1] = kr;
    _sclG[j + 1] = kg;
    _sclB[j + 1] = kb;
  }

  const loIdx = sCnt <= 4 ? Math.floor(sCnt * 0.4) : Math.floor(sCnt * 0.56);
  const hiIdx = Math.max(loIdx + 1, Math.min(sCnt, Math.ceil(sCnt * 0.88)));
  let sr = 0;
  let sg = 0;
  let sb = 0;
  let sc = 0;
  for (let i = loIdx; i < hiIdx; i++) {
    sr += _sclR[i];
    sg += _sclG[i];
    sb += _sclB[i];
    sc++;
  }
  if (sc <= 0) return false;

  outRgb[0] = sr / sc;
  outRgb[1] = sg / sc;
  outRgb[2] = sb / sc;
  return true;
}

function sampleOneEyeScleraFromLandmarks(
  sourcePixels: Uint8ClampedArray,
  width: number,
  height: number,
  landmarks: FaceLandmarks,
  side: 'left' | 'right',
  outRgb: [number, number, number]
): boolean {
  const flm = resolveFullLandmarks(landmarks);
  const isLeft = side === 'left';
  const pInnerRaw = isLeft ? flm.leftEyeInner : flm.rightEyeInner;
  const pOuterRaw = isLeft ? flm.leftEyeOuter : flm.rightEyeOuter;
  const pTopRaw = isLeft ? flm.leftEyeTop : flm.rightEyeTop;
  const pBotRaw = isLeft ? flm.leftEyeBottom : flm.rightEyeBottom;
  const uq1Raw = isLeft ? flm.leftUpperLidQ1 : flm.rightUpperLidQ1;
  const uq2Raw = isLeft ? flm.leftUpperLidQ2 : flm.rightUpperLidQ2;
  const lq1Raw = isLeft ? flm.leftLowerLidQ1 : flm.rightLowerLidQ1;
  const lq2Raw = isLeft ? flm.leftLowerLidQ2 : flm.rightLowerLidQ2;
  const uExtra = isLeft ? (landmarks.leftUpperLidExtra ?? []) : (landmarks.rightUpperLidExtra ?? []);
  const lExtra = isLeft ? (landmarks.leftLowerLidExtra ?? []) : (landmarks.rightLowerLidExtra ?? []);

  const iLRaw = isLeft ? flm.leftIrisLeft : flm.rightIrisLeft;
  const iRRaw = isLeft ? flm.leftIrisRight : flm.rightIrisRight;
  const iTRaw = isLeft ? flm.leftIrisTop : flm.rightIrisTop;
  const iBRaw = isLeft ? flm.leftIrisBottom : flm.rightIrisBottom;

  const sx = width / 1000;
  const sy = height / 1000;
  const pInnerX = pInnerRaw.x * sx;
  const pInnerY = pInnerRaw.y * sy;
  const pOuterX = pOuterRaw.x * sx;
  const pOuterY = pOuterRaw.y * sy;

  const cdx = pOuterX - pInnerX;
  const cdy = pOuterY - pInnerY;
  const chordLen = Math.hypot(cdx, cdy);
  if (chordLen < 6) return false;

  const ux = cdx / chordLen;
  const uy = cdy / chordLen;
  let nx = -uy;
  let ny = ux;
  const botProjV = (pBotRaw.x * sx - pInnerX) * nx + (pBotRaw.y * sy - pInnerY) * ny;
  if (botProjV < 0) {
    nx = -nx;
    ny = -ny;
  }

  const projU = (px: number, py: number) => (px - pInnerX) * ux + (py - pInnerY) * uy;
  const projV = (px: number, py: number) => (px - pInnerX) * nx + (py - pInnerY) * ny;

  let nUp = 0;
  _natCtrlX[nUp] = 0;
  _natCtrlY[nUp] = 0;
  nUp++;
  const addUp = (pt: Point2D) => {
    if (nUp >= 31) return;
    _natCtrlX[nUp] = projU(pt.x * sx, pt.y * sy);
    _natCtrlY[nUp] = projV(pt.x * sx, pt.y * sy);
    nUp++;
  };
  addUp(uq1Raw);
  addUp(pTopRaw);
  addUp(uq2Raw);
  for (let i = 0; i < uExtra.length; i++) addUp(uExtra[i]);
  _natCtrlX[nUp] = chordLen;
  _natCtrlY[nUp] = 0;
  nUp++;
  sortCtrlPointsByU(_natCtrlX, _natCtrlY, nUp);
  evalCatmullRomChainZeroAlloc(_natCtrlX, _natCtrlY, nUp, _natUpChordU, _natTmpV, NUM_NAT_SAMPLES);
  resampleNatCurveByU(_natUpChordU, _natTmpV, NUM_NAT_SAMPLES, chordLen, _natUpV, false);

  let nLo = 0;
  _natCtrlX[nLo] = 0;
  _natCtrlY[nLo] = 0;
  nLo++;
  const addLo = (pt: Point2D) => {
    if (nLo >= 31) return;
    _natCtrlX[nLo] = projU(pt.x * sx, pt.y * sy);
    _natCtrlY[nLo] = projV(pt.x * sx, pt.y * sy);
    nLo++;
  };
  addLo(lq1Raw);
  addLo(pBotRaw);
  addLo(lq2Raw);
  for (let i = 0; i < lExtra.length; i++) addLo(lExtra[i]);
  _natCtrlX[nLo] = chordLen;
  _natCtrlY[nLo] = 0;
  nLo++;
  sortCtrlPointsByU(_natCtrlX, _natCtrlY, nLo);
  evalCatmullRomChainZeroAlloc(_natCtrlX, _natCtrlY, nLo, _natLoChordU, _natTmpV, NUM_NAT_SAMPLES);
  resampleNatCurveByU(_natLoChordU, _natTmpV, NUM_NAT_SAMPLES, chordLen, _natLoV, false);

  const irisCx = (iLRaw.x + iRRaw.x + iTRaw.x + iBRaw.x) * 0.25 * sx;
  const irisCy = (iLRaw.y + iRRaw.y + iTRaw.y + iBRaw.y) * 0.25 * sy;
  const iAxisDx = (iRRaw.x - iLRaw.x) * sx;
  const iAxisDy = (iRRaw.y - iLRaw.y) * sy;
  const iSpanH = Math.hypot(iAxisDx, iAxisDy);
  const irisRx = Math.max(3.0 * sx, iSpanH * 0.5);
  const iSignH = iAxisDx >= 0 ? 1 : -1;
  const iUx = iSpanH > 0.5 ? (iAxisDx * iSignH) / iSpanH : 1;
  const iUy = iSpanH > 0.5 ? (iAxisDy * iSignH) / iSpanH : 0;
  const iVx = -iUy;
  const iVy = iUx;
  const irisRy = Math.max(
    3.0 * sy,
    Math.hypot((iBRaw.x - iTRaw.x) * sx, (iBRaw.y - iTRaw.y) * sy) * 0.5
  );

  const irisMaskRaster = getEyeIrisMaskRaster(landmarks);
  const irisAlpha = irisMaskRaster ? irisMaskRaster.alpha : null;
  const irisMaskW = irisMaskRaster ? irisMaskRaster.width : 0;
  const irisMaskH = irisMaskRaster ? irisMaskRaster.height : 0;
  const irisScaleX = irisAlpha ? irisMaskW / width : 0;
  const irisScaleY = irisAlpha ? irisMaskH / height : 0;

  return sampleEyeScleraFromResampledAperture(
    sourcePixels,
    width,
    height,
    pInnerX,
    pInnerY,
    ux,
    uy,
    nx,
    ny,
    chordLen,
    irisCx,
    irisCy,
    iUx,
    iUy,
    iVx,
    iVy,
    1.0 / irisRx,
    1.0 / irisRy,
    irisAlpha,
    irisMaskW,
    irisMaskH,
    irisScaleX,
    irisScaleY,
    outRgb
  );
}

/**
 * Sample true portrait eye-white hex colors for left, right, and harmonized both eyes
 * directly from exposed non-iris pockets in the original source buffer.
 */
export function samplePortraitScleraHexPair(
  sourcePixels: Uint8ClampedArray,
  width: number,
  height: number,
  landmarks: FaceLandmarks
): { leftHex: string; rightHex: string; unifiedHex: string } {
  const leftRgb: [number, number, number] = [232, 226, 222];
  const rightRgb: [number, number, number] = [232, 226, 222];
  const okL = sampleOneEyeScleraFromLandmarks(sourcePixels, width, height, landmarks, 'left', leftRgb);
  const okR = sampleOneEyeScleraFromLandmarks(sourcePixels, width, height, landmarks, 'right', rightRgb);

  const finalLeft = okL ? leftRgb : okR ? rightRgb : [232, 226, 222];
  const finalRight = okR ? rightRgb : okL ? leftRgb : [232, 226, 222];

  const lumL = 0.299 * finalLeft[0] + 0.587 * finalLeft[1] + 0.114 * finalLeft[2];
  const lumR = 0.299 * finalRight[0] + 0.587 * finalRight[1] + 0.114 * finalRight[2];
  let wL = 0.5;
  if (Math.abs(lumL - lumR) > 16) {
    wL = lumL > lumR ? 0.78 : 0.22;
  }
  const wR = 1 - wL;
  const unifiedHex = rgbToHexColor(
    finalLeft[0] * wL + finalRight[0] * wR,
    finalLeft[1] * wL + finalRight[1] * wR,
    finalLeft[2] * wL + finalRight[2] * wR
  );

  return {
    leftHex: rgbToHexColor(finalLeft[0], finalLeft[1], finalLeft[2]),
    rightHex: rgbToHexColor(finalRight[0], finalRight[1], finalRight[2]),
    unifiedHex,
  };
}
