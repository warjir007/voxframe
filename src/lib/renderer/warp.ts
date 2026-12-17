// Head/body/throat warp fields and side-arm rig extraction.
// Split from lipSyncRenderer.ts (behaviour-preserving modularization).
import { ArmGestureRig, CachedHeadRigidHull, SideArmPart } from './types';
import { smoothstep } from './math';
import { rgbDist } from './mouth';
import { R } from './state';
import { BodyMotionConfig } from '../../types';

export function getReusableRoiBuffers(w: number, h: number) {
  if (!R.cachedRoiCanvas) {
    R.cachedRoiCanvas = document.createElement('canvas');
  }
  if (!R.cachedCavityCanvas) {
    R.cachedCavityCanvas = document.createElement('canvas');
  }
  if (!R.cachedTongueCanvas) {
    R.cachedTongueCanvas = document.createElement('canvas');
  }
  if (!R.cachedTeethCanvas) {
    R.cachedTeethCanvas = document.createElement('canvas');
  }
  if (R.cachedRoiCanvas.width !== w || R.cachedRoiCanvas.height !== h) {
    R.cachedRoiCanvas.width = w;
    R.cachedRoiCanvas.height = h;
    R.cachedCavityCanvas.width = w;
    R.cachedCavityCanvas.height = h;
    R.cachedTongueCanvas.width = w;
    R.cachedTongueCanvas.height = h;
    R.cachedTeethCanvas.width = w;
    R.cachedTeethCanvas.height = h;
    R.cachedOutImageData = null;
    R.cachedOutImageU32 = null;
    R.cachedCavValid = false;
  }
  const roiCtx = R.cachedRoiCanvas.getContext('2d');
  const cavCtx = R.cachedCavityCanvas.getContext('2d', {
    willReadFrequently: true,
  });
  const tongueCtx = R.cachedTongueCanvas.getContext('2d');
  const teethCtx = R.cachedTeethCanvas.getContext('2d');
  if (roiCtx && (!R.cachedOutImageData || R.cachedOutImageData.width !== w || R.cachedOutImageData.height !== h)) {
    R.cachedOutImageData = roiCtx.createImageData(w, h);
    R.cachedOutImageU32 = new Uint32Array(
      R.cachedOutImageData.data.buffer,
      R.cachedOutImageData.data.byteOffset,
      R.cachedOutImageData.data.byteLength >>> 2
    );
  }
  return {
    roiCanvas: R.cachedRoiCanvas,
    cavityCanvas: R.cachedCavityCanvas,
    tongueCanvas: R.cachedTongueCanvas,
    teethCanvas: R.cachedTeethCanvas,
    roiCtx,
    cavCtx,
    tongueCtx,
    teethCtx,
    outImageData: R.cachedOutImageData,
    outImageU32: R.cachedOutImageU32,
  };
}

export function getReusableMotionBuffers(w: number, h: number, gw: number, gh: number) {
  if (!R.cachedMotionCanvas) {
    R.cachedMotionCanvas = document.createElement('canvas');
  }
  if (R.cachedMotionCanvas.width !== w || R.cachedMotionCanvas.height !== h) {
    R.cachedMotionCanvas.width = w;
    R.cachedMotionCanvas.height = h;
    R.cachedMotionImageData = null;
    R.cachedMotionImageU32 = null;
  }
  const mctx = R.cachedMotionCanvas.getContext('2d');
  if (
    mctx &&
    (!R.cachedMotionImageData ||
      R.cachedMotionImageData.width !== w ||
      R.cachedMotionImageData.height !== h)
  ) {
    R.cachedMotionImageData = mctx.createImageData(w, h);
    R.cachedMotionImageU32 = new Uint32Array(
      R.cachedMotionImageData.data.buffer,
      R.cachedMotionImageData.data.byteOffset,
      R.cachedMotionImageData.data.byteLength >>> 2
    );
  }
  if (!R.cachedEraseCanvas) {
    R.cachedEraseCanvas = document.createElement('canvas');
  }
  if (R.cachedEraseCanvas.width !== w || R.cachedEraseCanvas.height !== h) {
    R.cachedEraseCanvas.width = w;
    R.cachedEraseCanvas.height = h;
    R.cachedEraseImageData = null;
    R.cachedEraseImageU32 = null;
  }
  const ectx = R.cachedEraseCanvas.getContext('2d');
  if (
    ectx &&
    (!R.cachedEraseImageData ||
      R.cachedEraseImageData.width !== w ||
      R.cachedEraseImageData.height !== h)
  ) {
    R.cachedEraseImageData = ectx.createImageData(w, h);
    R.cachedEraseImageU32 = new Uint32Array(
      R.cachedEraseImageData.data.buffer,
      R.cachedEraseImageData.data.byteOffset,
      R.cachedEraseImageData.data.byteLength >>> 2
    );
  }
  if (gw !== R.cachedGridW || gh !== R.cachedGridH) {
    R.cachedGridW = gw;
    R.cachedGridH = gh;
    R.cachedGridDx = new Float32Array(gw * gh);
    R.cachedGridDy = new Float32Array(gw * gh);
    R.cachedGridMask = new Float32Array(gw * gh);
  }
  return {
    motionCanvas: R.cachedMotionCanvas,
    motionCtx: mctx,
    motionImageData: R.cachedMotionImageData,
    motionImageU32: R.cachedMotionImageU32,
    eraseCanvas: R.cachedEraseCanvas,
    eraseCtx: ectx,
    eraseImageData: R.cachedEraseImageData,
    eraseImageU32: R.cachedEraseImageU32,
    gridDx: R.cachedGridDx,
    gridDy: R.cachedGridDy,
    gridMask: R.cachedGridMask,
  };
}

/**
 * Applies optional limb/tentacle/body harmonic motion outside the protected face
 * ellipse using a coarse 16px displacement lattice interpolated at native resolution.
 */
export function applyBodyMotionWarp(
  ctx: CanvasRenderingContext2D,
  sourcePixels: Uint8ClampedArray,
  width: number,
  height: number,
  le: { x: number; y: number },
  re: { x: number; y: number },
  chin: { x: number; y: number },
  mouthWidth: number,
  openness: number,
  timeSec: number,
  bodyMotion: BodyMotionConfig
): void {
  const step = 16;
  const gw = Math.ceil(width / step) + 1;
  const gh = Math.ceil(height / step) + 1;
  const {
    motionCanvas,
    motionCtx,
    motionImageData,
    motionImageU32,
    eraseCanvas,
    eraseCtx,
    eraseImageData,
    eraseImageU32,
    gridDx,
    gridDy,
    gridMask,
  } = getReusableMotionBuffers(width, height, gw, gh);
  if (!motionCtx || !motionImageData || !motionImageU32) return;

  const faceCx = (le.x + re.x) * 0.5;
  const eyeY = (le.y + re.y) * 0.5;
  const eyeSpan = Math.max(36, Math.hypot(re.x - le.x, re.y - le.y));
  const faceCy = eyeY + (chin.y - eyeY) * 0.42;
  const rxHead = Math.max(eyeSpan * 1.15, mouthWidth * 1.05);
  const ryHead = Math.max((chin.y - eyeY) * 0.85, eyeSpan * 1.05);
  const gain = Math.max(0.25, Math.min(1.8, bodyMotion.intensity));
  const speechBoost = Math.min(1, openness * 1.5);

  const lowerStart = eyeY + (chin.y - eyeY) * 0.35;
  const lowerFull = chin.y + 26;

  let dirtyMinGx = gw;
  let dirtyMaxGx = -1;
  let dirtyMinGy = gh;
  let dirtyMaxGy = -1;

  for (let gy = 0; gy < gh; gy++) {
    const y = Math.min(height - 1, gy * step);
    const v = Math.max(0, (y - eyeY) / Math.max(60, height - eyeY));
    const edgeY = smoothstep(2, 18, y) * smoothstep(2, 18, height - 1 - y);
    const lowerZone = smoothstep(lowerStart, lowerFull, y);
    const flankVert = smoothstep(eyeY - 25, eyeY + 45, y);

    for (let gx = 0; gx < gw; gx++) {
      const x = Math.min(width - 1, gx * step);
      const gi = gy * gw + gx;

      const faceNorm = Math.hypot((x - faceCx) / rxHead, (y - faceCy) / ryHead);
      const faceSafeMask = smoothstep(0.95, 1.38, faceNorm);
      const edgeX = smoothstep(2, 18, x) * smoothstep(2, 18, width - 1 - x);
      const sideFlank =
        smoothstep(rxHead * 1.02, rxHead * 1.48, Math.abs(x - faceCx)) * flankVert;

      let regionMask = 0;
      if (bodyMotion.mode === 'tentacles') {
        regionMask = Math.max(lowerZone, sideFlank * 0.88);
      } else {
        regionMask = Math.min(1, lowerZone * 0.92 + sideFlank * 0.55);
      }

      const mask = faceSafeMask * regionMask * edgeX * edgeY;
      gridMask[gi] = mask;

      if (mask <= 0.002) {
        gridDx[gi] = 0;
        gridDy[gi] = 0;
        continue;
      }

      if (gx < dirtyMinGx) dirtyMinGx = gx;
      if (gx > dirtyMaxGx) dirtyMaxGx = gx;
      if (gy < dirtyMinGy) dirtyMinGy = gy;
      if (gy > dirtyMaxGy) dirtyMaxGy = gy;

      if (bodyMotion.mode === 'tentacles') {
        const u = x / width;
        const sectorPhase = u * Math.PI * 6.2;
        const ampX = (15 + speechBoost * 7.5) * gain;
        const ampY = (9 + speechBoost * 4.5) * gain;
        gridDx[gi] =
          (Math.sin(timeSec * 3.1 + v * 5.4 + sectorPhase) * 0.68 +
            Math.sin(timeSec * 2.05 - v * 3.8 + sectorPhase * 1.55) * 0.32) *
          ampX *
          mask;
        gridDy[gi] =
          (Math.cos(timeSec * 2.55 + sectorPhase * 1.18 + v * 3.1) * 0.72 +
            Math.sin(timeSec * 4.0 + sectorPhase * 0.72) * 0.28) *
          ampY *
          mask;
      } else if (bodyMotion.mode === 'sway') {
        const sideSign = x < faceCx ? -1 : 1;
        // Pin feet & ankles firmly to the ground plane so L/R body sway never lifts or slides feet
        const groundPin = smoothstep(height * 0.95, height * 0.66, y);
        const vertGroundPin = smoothstep(height * 0.86, height * 0.58, y);
        gridDx[gi] =
          (Math.sin(timeSec * 2.0 + v * 2.1) * 8.5 +
            Math.sin(timeSec * 3.7 + sideSign * 0.8) * 2.2 * speechBoost) *
          gain *
          mask *
          groundPin;
        gridDy[gi] =
          Math.cos(timeSec * 2.0 + sideSign * 0.9) *
          3.2 *
          gain *
          mask *
          vertGroundPin;
      } else {
        const pulse = Math.sin(timeSec * 3.8 - v * 1.9);
        gridDx[gi] =
          ((x - faceCx) / (width * 0.5)) * pulse * (6.5 + speechBoost * 4) * gain * mask;
        gridDy[gi] =
          -Math.abs(Math.sin(timeSec * 3.8 - v * 1.4)) *
          (7.5 + speechBoost * 5) *
          gain *
          mask;
      }
    }
  }

  if (dirtyMaxGx < dirtyMinGx || dirtyMaxGy < dirtyMinGy) return;

  const cellsX = gw - 1;
  const cellsY = gh - 1;
  const cxMin = Math.max(0, dirtyMinGx - 1);
  const cxMax = Math.min(cellsX - 1, dirtyMaxGx);
  const cyMin = Math.max(0, dirtyMinGy - 1);
  const cyMax = Math.min(cellsY - 1, dirtyMaxGy);

  const dirtyX = cxMin * step;
  const dirtyY = cyMin * step;
  const dirtyR = Math.min(width, (cxMax + 1) * step);
  const dirtyB = Math.min(height, (cyMax + 1) * step);
  const dirtyW = dirtyR - dirtyX;
  const dirtyH = dirtyB - dirtyY;
  if (dirtyW <= 0 || dirtyH <= 0) return;

  const out = motionImageData.data;
  const eraseOut = eraseImageData ? eraseImageData.data : null;
  for (let py = dirtyY; py < dirtyB; py++) {
    const rStart = py * width;
    motionImageU32.fill(0, rStart + dirtyX, rStart + dirtyR);
    if (eraseImageU32) {
      eraseImageU32.fill(0, rStart + dirtyX, rStart + dirtyR);
    }
  }
  let hasErase = false;

  const maxSrcX = width - 1.001;
  const maxSrcY = height - 1.001;
  const srcStride = width * 4;

  for (let cy = cyMin; cy <= cyMax; cy++) {
    const y0 = cy * step;
    const y1 = Math.min(height, y0 + step);
    const cellH = Math.max(1, y1 - y0);

    for (let cx = cxMin; cx <= cxMax; cx++) {
      const i00 = cy * gw + cx;
      const i10 = i00 + 1;
      const i01 = i00 + gw;
      const i11 = i01 + 1;

      const m00 = gridMask[i00];
      const m10 = gridMask[i10];
      const m01 = gridMask[i01];
      const m11 = gridMask[i11];
      if (m00 <= 0.002 && m10 <= 0.002 && m01 <= 0.002 && m11 <= 0.002) {
        continue;
      }

      const x0 = cx * step;
      const x1 = Math.min(width, x0 + step);
      const cellW = Math.max(1, x1 - x0);

      const dx00 = gridDx[i00];
      const dx10 = gridDx[i10];
      const dx01 = gridDx[i01];
      const dx11 = gridDx[i11];
      const dy00 = gridDy[i00];
      const dy10 = gridDy[i10];
      const dy01 = gridDy[i01];
      const dy11 = gridDy[i11];

      for (let py = y0; py < y1; py++) {
        const ty = (py - y0) / cellH;
        const mL = m00 + (m01 - m00) * ty;
        const mR = m10 + (m11 - m10) * ty;
        const dxL = dx00 + (dx01 - dx00) * ty;
        const dxR = dx10 + (dx11 - dx10) * ty;
        const dyL = dy00 + (dy01 - dy00) * ty;
        const dyR = dy10 + (dy11 - dy10) * ty;
        const rowOffset = py * width;

        for (let px = x0; px < x1; px++) {
          const tx = (px - x0) / cellW;
          const m = mL + (mR - mL) * tx;
          if (m <= 0.004) continue;

          const dx = dxL + (dxR - dxL) * tx;
          const dy = dyL + (dyR - dyL) * tx;
          const sxRaw = px - dx;
          const syRaw = py - dy;
          const sx = sxRaw < 0 ? 0 : sxRaw > maxSrcX ? maxSrcX : sxRaw;
          const sy = syRaw < 0 ? 0 : syRaw > maxSrcY ? maxSrcY : syRaw;
          const x0i = sx | 0;
          const y0i = sy | 0;
          const fx = sx - x0i;
          const fy = sy - y0i;
          const omx = 1 - fx;
          const omy = 1 - fy;
          const w00 = omx * omy;
          const w10 = fx * omy;
          const w01 = omx * fy;
          const w11 = fx * fy;
          const si00 = y0i * srcStride + x0i * 4;
          const si10 = si00 + 4;
          const si01 = si00 + srcStride;
          const si11 = si01 + 4;

          const a00 = sourcePixels[si00 + 3];
          const a10 = sourcePixels[si10 + 3];
          const a01 = sourcePixels[si01 + 3];
          const a11 = sourcePixels[si11 + 3];
          const idx = (rowOffset + px) * 4;
          const k = m >= 1 ? 1 : m;

          if ((a00 & a10 & a01 & a11) === 255) {
            out[idx] =
              sourcePixels[si00] * w00 +
              sourcePixels[si10] * w10 +
              sourcePixels[si01] * w01 +
              sourcePixels[si11] * w11;
            out[idx + 1] =
              sourcePixels[si00 + 1] * w00 +
              sourcePixels[si10 + 1] * w10 +
              sourcePixels[si01 + 1] * w01 +
              sourcePixels[si11 + 1] * w11;
            out[idx + 2] =
              sourcePixels[si00 + 2] * w00 +
              sourcePixels[si10 + 2] * w10 +
              sourcePixels[si01 + 2] * w01 +
              sourcePixels[si11 + 2] * w11;
            out[idx + 3] = Math.round(k * 255);
          } else {
            const wa00 = a00 * w00;
            const wa10 = a10 * w10;
            const wa01 = a01 * w01;
            const wa11 = a11 * w11;
            const srcA = wa00 + wa10 + wa01 + wa11;
            if (srcA <= 0.5) {
              out[idx] = 0;
              out[idx + 1] = 0;
              out[idx + 2] = 0;
              out[idx + 3] = 0;
              if (eraseOut) {
                eraseOut[idx + 3] = Math.round(k * 255);
                hasErase = true;
              }
            } else {
              const invA = 1 / srcA;
              out[idx] =
                (sourcePixels[si00] * wa00 +
                  sourcePixels[si10] * wa10 +
                  sourcePixels[si01] * wa01 +
                  sourcePixels[si11] * wa11) *
                invA;
              out[idx + 1] =
                (sourcePixels[si00 + 1] * wa00 +
                  sourcePixels[si10 + 1] * wa10 +
                  sourcePixels[si01 + 1] * wa01 +
                  sourcePixels[si11 + 1] * wa11) *
                invA;
              out[idx + 2] =
                (sourcePixels[si00 + 2] * wa00 +
                  sourcePixels[si10 + 2] * wa10 +
                  sourcePixels[si01 + 2] * wa01 +
                  sourcePixels[si11 + 2] * wa11) *
                invA;
              out[idx + 3] = Math.round(srcA * k);
              if (eraseOut) {
                const aSrcNorm = srcA / 255;
                const eraseFactor =
                  k >= 0.999 ? 1 : (k * (1 - aSrcNorm)) / Math.max(0.001, 1 - k * aSrcNorm);
                eraseOut[idx + 3] = Math.round(eraseFactor * 255);
                hasErase = true;
              }
            }
          }
        }
      }
    }
  }

  if (hasErase && eraseCtx && eraseImageData) {
    eraseCtx.putImageData(eraseImageData, 0, 0, dirtyX, dirtyY, dirtyW, dirtyH);
    ctx.save();
    ctx.globalCompositeOperation = 'destination-out';
    ctx.drawImage(eraseCanvas, dirtyX, dirtyY, dirtyW, dirtyH, dirtyX, dirtyY, dirtyW, dirtyH);
    ctx.restore();
  }
  motionCtx.putImageData(motionImageData, 0, 0, dirtyX, dirtyY, dirtyW, dirtyH);
  ctx.drawImage(motionCanvas, dirtyX, dirtyY, dirtyW, dirtyH, dirtyX, dirtyY, dirtyW, dirtyH);
}

export const cachedHeadHullByPixels = new WeakMap<Uint8ClampedArray, CachedHeadRigidHull>();

export function getHeadRigidHull(
  sourcePixels: Uint8ClampedArray,
  width: number,
  height: number,
  step: number,
  gh: number,
  headCx: number,
  eyeMidYApprox: number,
  chinY: number,
  faceH: number,
  eyeSpan: number,
  mouthWidth: number,
  neckFadeSpan: number,
  perspSin = 0
): CachedHeadRigidHull {
  const qHeadCx = Math.round(headCx);
  const qEyeMidY = Math.round(eyeMidYApprox);
  const qChinY = Math.round(chinY);
  const qEyeSpan = Math.round(eyeSpan);
  const qMouthW = Math.round(mouthWidth);
  const qPerspSin = Math.round(perspSin * 100);

  const prev = cachedHeadHullByPixels.get(sourcePixels);
  if (
    prev &&
    prev.width === width &&
    prev.height === height &&
    prev.qHeadCx === qHeadCx &&
    prev.qEyeMidY === qEyeMidY &&
    prev.qChinY === qChinY &&
    prev.qEyeSpan === qEyeSpan &&
    prev.qMouthW === qMouthW &&
    prev.qPerspSin === qPerspSin &&
    prev.leftInner.length === gh
  ) {
    return prev;
  }

  const leftInner = new Float32Array(gh);
  const leftOuter = new Float32Array(gh);
  const rightInner = new Float32Array(gh);
  const rightOuter = new Float32Array(gh);

  // Inspect upper portrait border pixels (above chin) to detect transparent PNG or smooth backdrop
  const scanChinY = Math.max(8, Math.min(height - 3, qChinY));
  let borderTotal = 0;
  let transpSamples = 0;
  let vertVarSum = 0;
  let horizVarSum = 0;
  let vertSamples = 0;

  let cornerLR = 0;
  let cornerLG = 0;
  let cornerLB = 0;
  let cornerLCnt = 0;
  let cornerRR = 0;
  let cornerRG = 0;
  let cornerRB = 0;
  let cornerRCnt = 0;

  for (let x = 2; x <= width - 3; x += 8) {
    const idx = (2 * width + x) * 4;
    if (sourcePixels[idx + 3] < 64) transpSamples++;
    borderTotal++;
  }
  for (let y = 2; y <= scanChinY; y += 6) {
    const lIdx = (y * width + 2) * 4;
    const rIdx = (y * width + (width - 3)) * 4;
    if (sourcePixels[lIdx + 3] < 64) transpSamples++;
    if (sourcePixels[rIdx + 3] < 64) transpSamples++;
    borderTotal += 2;

    if (y <= 14) {
      cornerLR += sourcePixels[lIdx];
      cornerLG += sourcePixels[lIdx + 1];
      cornerLB += sourcePixels[lIdx + 2];
      cornerLCnt++;
      cornerRR += sourcePixels[rIdx];
      cornerRG += sourcePixels[rIdx + 1];
      cornerRB += sourcePixels[rIdx + 2];
      cornerRCnt++;
    }

    if (y + 6 <= scanChinY) {
      const lNext = ((y + 6) * width + 2) * 4;
      const rNext = ((y + 6) * width + (width - 3)) * 4;
      const lIn = (y * width + Math.min(width - 1, 8)) * 4;
      const rIn = (y * width + Math.max(0, width - 9)) * 4;
      vertVarSum +=
        rgbDist(sourcePixels, lIdx, sourcePixels[lNext], sourcePixels[lNext + 1], sourcePixels[lNext + 2]) +
        rgbDist(sourcePixels, rIdx, sourcePixels[rNext], sourcePixels[rNext + 1], sourcePixels[rNext + 2]);
      horizVarSum +=
        rgbDist(sourcePixels, lIdx, sourcePixels[lIn], sourcePixels[lIn + 1], sourcePixels[lIn + 2]) +
        rgbDist(sourcePixels, rIdx, sourcePixels[rIn], sourcePixels[rIn + 1], sourcePixels[rIn + 2]);
      vertSamples += 2;
    }
  }

  const isTransparentBg = borderTotal > 0 && transpSamples / borderTotal >= 0.55;
  const isSmoothBackdrop =
    !isTransparentBg &&
    vertSamples > 0 &&
    vertVarSum / vertSamples < 20 &&
    horizVarSum / vertSamples < 22;

  if (cornerLCnt > 0) {
    cornerLR /= cornerLCnt;
    cornerLG /= cornerLCnt;
    cornerLB /= cornerLCnt;
  }
  if (cornerRCnt > 0) {
    cornerRR /= cornerRCnt;
    cornerRG /= cornerRCnt;
    cornerRB /= cornerRCnt;
  }

  // Generous guaranteed base rigid cranial profile (uniformly wide across crown, forehead, temples & ears;
  // expanded posteriorly & scaled by faceH in 3/4 and side-profile views where eyeSpan foreshortens)
  const absPerspSin = Math.min(1, Math.abs(perspSin));
  const effCranialSpan = Math.max(eyeSpan, faceH * (0.42 + 0.56 * absPerspSin));
  const earMidY = eyeMidYApprox + faceH * 0.34;
  const jawTaperStartY = eyeMidYApprox + faceH * 0.72;
  const rxUpperInner = Math.max(effCranialSpan * 2.65, mouthWidth * 3.15, faceH * (1.28 + 0.36 * absPerspSin));
  const rxUpperFeather = Math.max(28, effCranialSpan * 0.38);
  const rxCheekInner = Math.max(effCranialSpan * 1.45, mouthWidth * 1.75, faceH * (0.86 + 0.24 * absPerspSin));
  const rxCheekFeather = Math.max(22, effCranialSpan * 0.26);
  const rxChinInner = Math.max(effCranialSpan * 0.60, mouthWidth * 0.78, faceH * (0.46 + 0.14 * absPerspSin));
  const rxChinFeather = Math.max(16, effCranialSpan * 0.20);
  const rxNeckInner = Math.max(effCranialSpan * 0.34, mouthWidth * 0.44, faceH * (0.30 + 0.12 * absPerspSin));
  const rxNeckOuter = Math.max(effCranialSpan * 0.52, mouthWidth * 0.64, faceH * (0.48 + 0.14 * absPerspSin));
  // Posterior-side skull & neck extra expansion for 3/4 & ±90° side-profiles
  const leftSideBiasExtra = (perspSin > 0 ? 0.58 : 0.20) * faceH * absPerspSin;
  const rightSideBiasExtra = (perspSin < 0 ? 0.58 : 0.20) * faceH * absPerspSin;

  // When portrait has transparent or smooth outer backdrop, trace actual hair/hat/ear/accessory edges
  const silEndY = Math.max(4, Math.min(height - 2, jawTaperStartY));
  const silEndGy = Math.min(gh - 1, Math.ceil(silEndY / step));
  const rawLeft = new Float32Array(silEndGy + 1);
  const rawRight = new Float32Array(silEndGy + 1);

  if (isTransparentBg || isSmoothBackdrop) {
    const cxFloor = Math.max(2, Math.min(width - 4, Math.floor(headCx)));
    const cxCeil = Math.max(3, Math.min(width - 3, Math.ceil(headCx)));
    const silMaxRow = Math.min(height - 1, Math.round(silEndY));

    for (let gy = 0; gy <= silEndGy; gy++) {
      const yCenter = Math.min(silMaxRow, gy * step);
      const yMin = Math.max(0, yCenter - 4);
      const yMax = Math.min(silMaxRow, yCenter + 4);
      let bestL = 0;
      let bestR = 0;

      for (let sy = yMin; sy <= yMax; sy += 2) {
        const rowOff = sy * width;
        if (isTransparentBg) {
          for (let x = 0; x < cxFloor; x += 2) {
            if (sourcePixels[(rowOff + x) * 4 + 3] > 12) {
              const d = headCx - x;
              if (d > bestL) bestL = d;
              break;
            }
          }
          for (let x = width - 1; x > cxCeil; x -= 2) {
            if (sourcePixels[(rowOff + x) * 4 + 3] > 12) {
              const d = x - headCx;
              if (d > bestR) bestR = d;
              break;
            }
          }
        } else {
          const edgeLIdx = (rowOff + 2) * 4;
          const useRowL =
            rgbDist(sourcePixels, edgeLIdx, cornerLR, cornerLG, cornerLB) <= 28;
          const refLR = useRowL ? sourcePixels[edgeLIdx] : cornerLR;
          const refLG = useRowL ? sourcePixels[edgeLIdx + 1] : cornerLG;
          const refLB = useRowL ? sourcePixels[edgeLIdx + 2] : cornerLB;

          for (let x = 2; x < cxFloor - 2; x += 2) {
            const p0 = (rowOff + x) * 4;
            if (rgbDist(sourcePixels, p0, refLR, refLG, refLB) > 20) {
              const p1 = (rowOff + x + 2) * 4;
              if (x <= 4 || rgbDist(sourcePixels, p1, refLR, refLG, refLB) > 16) {
                const d = headCx - x;
                if (d > bestL) bestL = d;
                break;
              }
            }
          }

          const edgeRIdx = (rowOff + (width - 3)) * 4;
          const useRowR =
            rgbDist(sourcePixels, edgeRIdx, cornerRR, cornerRG, cornerRB) <= 28;
          const refRR = useRowR ? sourcePixels[edgeRIdx] : cornerRR;
          const refRG = useRowR ? sourcePixels[edgeRIdx + 1] : cornerRG;
          const refRB = useRowR ? sourcePixels[edgeRIdx + 2] : cornerRB;

          for (let x = width - 3; x > cxCeil + 2; x -= 2) {
            const p0 = (rowOff + x) * 4;
            if (rgbDist(sourcePixels, p0, refRR, refRG, refRB) > 20) {
              const p1 = (rowOff + x - 2) * 4;
              if (x >= width - 5 || rgbDist(sourcePixels, p1, refRR, refRG, refRB) > 16) {
                const d = x - headCx;
                if (d > bestR) bestR = d;
                break;
              }
            }
          }
        }
      }
      rawLeft[gy] = bestL;
      rawRight[gy] = bestR;
    }
  }

  // Dilate silhouette vertically so tilted hats/ears/twintails never exit the rigid hull during rotation
  const dilateRows = Math.max(2, Math.ceil((height * 0.055 + 14) / step));
  const hullPad = Math.max(28, Math.ceil(eyeSpan * 0.36 + 18));
  let tailLeftInner = rxCheekInner;
  let tailRightInner = rxCheekInner;

  let maxLeftOuter = rxUpperInner + rxUpperFeather;
  let maxRightOuter = rxUpperInner + rxUpperFeather;

  for (let gy = 0; gy < gh; gy++) {
    const y = Math.min(height - 1, gy * step);
    let baseInner = rxUpperInner;
    let feather = rxUpperFeather;

    if (y > earMidY && y <= jawTaperStartY) {
      const t = smoothstep(earMidY, jawTaperStartY, y);
      baseInner = rxUpperInner + (rxCheekInner - rxUpperInner) * t;
      feather = rxUpperFeather + (rxCheekFeather - rxUpperFeather) * t;
    } else if (y > jawTaperStartY && y <= chinY) {
      const t = smoothstep(jawTaperStartY, chinY, y);
      baseInner = rxCheekInner + (rxChinInner - rxCheekInner) * t;
      feather = rxCheekFeather + (rxChinFeather - rxCheekFeather) * t;
    } else if (y > chinY) {
      const tBelow = Math.max(0, Math.min(1, (y - chinY) / Math.max(4, neckFadeSpan)));
      const fadeT = smoothstep(0.0, 0.75, tBelow);
      baseInner = rxChinInner + (rxNeckInner - rxChinInner) * fadeT;
      const baseOuter = (rxChinInner + rxChinFeather) + (rxNeckOuter - (rxChinInner + rxChinFeather)) * fadeT;
      feather = Math.max(10, baseOuter - baseInner);
    }

    let effL = baseInner + leftSideBiasExtra * (y <= jawTaperStartY ? 1 : y <= chinY ? 0.8 : 0.55);
    let effR = baseInner + rightSideBiasExtra * (y <= jawTaperStartY ? 1 : y <= chinY ? 0.8 : 0.55);

    if ((isTransparentBg || isSmoothBackdrop) && gy <= silEndGy) {
      const kMin = Math.max(0, gy - dilateRows);
      const kMax = Math.min(silEndGy, gy + dilateRows);
      let dL = 0;
      let dR = 0;
      for (let k = kMin; k <= kMax; k++) {
        if (rawLeft[k] > dL) dL = rawLeft[k];
        if (rawRight[k] > dR) dR = rawRight[k];
      }
      if (dL > 0) effL = Math.max(effL, dL + hullPad);
      if (dR > 0) effR = Math.max(effR, dR + hullPad);
      if (gy === silEndGy) {
        tailLeftInner = Math.max(rxCheekInner, effL);
        tailRightInner = Math.max(rxCheekInner, effR);
      }
    } else if ((isTransparentBg || isSmoothBackdrop) && y > jawTaperStartY && y <= chinY) {
      const t = smoothstep(jawTaperStartY, chinY, y);
      effL = tailLeftInner + (rxChinInner + leftSideBiasExtra * 0.8 - tailLeftInner) * t;
      effR = tailRightInner + (rxChinInner + rightSideBiasExtra * 0.8 - tailRightInner) * t;
    }

    leftInner[gy] = effL;
    leftOuter[gy] = effL + feather;
    rightInner[gy] = effR;
    rightOuter[gy] = effR + feather;

    if (leftOuter[gy] > maxLeftOuter) maxLeftOuter = leftOuter[gy];
    if (rightOuter[gy] > maxRightOuter) maxRightOuter = rightOuter[gy];
  }

  const hull: CachedHeadRigidHull = {
    width,
    height,
    qHeadCx,
    qEyeMidY,
    qChinY,
    qEyeSpan,
    qMouthW,
    qPerspSin,
    leftInner,
    leftOuter,
    rightInner,
    rightOuter,
    maxLeftOuter,
    maxRightOuter,
  };
  cachedHeadHullByPixels.set(sourcePixels, hull);
  return hull;
}

/**
 * Neck-pivoted rigid head pose warp (pitch up/down, yaw left/right, roll tilt)
 * using a silhouette-aware 12px bilinear displacement lattice so the skull, hair,
 * hats, ears, and hair accessories move together as a rigid solid unit without
 * collapsing or pinching, while keeping neck/shoulders/clothing stationary.
 */
export function applyHeadPoseWarp(
  ctx: CanvasRenderingContext2D,
  sourcePixels: Uint8ClampedArray,
  width: number,
  height: number,
  headCx: number,
  headCy: number,
  neckPivotX: number,
  neckPivotY: number,
  eyeSpan: number,
  mouthWidth: number,
  chinY: number,
  faceH: number,
  headTx: number,
  headTy: number,
  headSx: number,
  headSy: number,
  headRot: number,
  perspSin = 0,
  yawVal = 0,
  pitchVal = 0
): void {
  const step = 12;
  const gw = Math.ceil(width / step) + 1;
  const gh = Math.ceil(height / step) + 1;
  const {
    motionCanvas,
    motionCtx,
    motionImageData,
    motionImageU32,
    eraseCanvas,
    eraseCtx,
    eraseImageData,
    eraseImageU32,
    gridDx,
    gridDy,
    gridMask,
  } = getReusableMotionBuffers(width, height, gw, gh);
  if (!motionCtx || !motionImageData || !motionImageU32) return;
  gridMask.fill(0);
  gridDx.fill(0);
  gridDy.fill(0);

  const absPerspSin = Math.min(1, Math.abs(perspSin));
  const eyeMidYApprox = chinY - faceH;
  const neckStartFade = chinY + 1;
  const neckLen = Math.max(
    12,
    Math.min(faceH * (0.14 + 0.08 * absPerspSin), Math.max(eyeSpan, faceH * 0.65) * 0.24)
  );
  const neckBotY = Math.min(height - 3, chinY + neckLen);
  const neckFadeSpan = Math.max(8, neckBotY - chinY);

  const hull = getHeadRigidHull(
    sourcePixels,
    width,
    height,
    step,
    gh,
    headCx,
    eyeMidYApprox,
    chinY,
    faceH,
    eyeSpan,
    mouthWidth,
    neckFadeSpan,
    perspSin
  );

  const rotArcPad = Math.ceil(Math.abs(height * Math.sin(headRot))) + 14;
  const boundPad = Math.max(20, Math.ceil(Math.hypot(headTx, headTy) + rotArcPad));
  const minGx = Math.max(0, Math.floor((headCx - hull.maxLeftOuter - boundPad) / step));
  const maxGx = Math.min(gw - 1, Math.ceil((headCx + hull.maxRightOuter + boundPad) / step));
  const minGy = 0;
  const maxGy = Math.min(gh - 1, Math.ceil((neckBotY + boundPad) / step));

  let dirtyMinGx = gw;
  let dirtyMaxGx = -1;
  let dirtyMinGy = gh;
  let dirtyMaxGy = -1;

  const sinHeadRot = Math.sin(headRot);
  const invFaceRx = 1 / Math.max(24, eyeSpan * 0.78);
  const invFaceRy = 1 / Math.max(24, faceH * 0.68);
  const faceCenterY = eyeMidYApprox + faceH * 0.42;
  const poseMag25D = Math.min(1, Math.hypot(yawVal, pitchVal) * 0.85);
  const pitchCrownWrap = pitchVal * Math.min(8, faceH * 0.055);
  const yawOccWrap = yawVal * Math.min(10, eyeSpan * 0.065);

  for (let gy = minGy; gy <= maxGy; gy++) {
    const y = Math.min(height - 1, gy * step);
    const bottomEdge = smoothstep(2, 16, height - 1 - y);
    const vertNeckFade =
      y <= neckStartFade ? 1.0 : 1.0 - smoothstep(neckStartFade, neckBotY, y);

    const effLeftInner = hull.leftInner[gy];
    const effLeftOuter = hull.leftOuter[gy];
    const effRightInner = hull.rightInner[gy];
    const effRightOuter = hull.rightOuter[gy];

    const shiftedCx =
      headCx + (headTx - (y - neckPivotY) * sinHeadRot) * vertNeckFade;
    const faceV = (y - faceCenterY) * invFaceRy;

    for (let gx = minGx; gx <= maxGx; gx++) {
      const x = Math.min(width - 1, gx * step);
      const gi = gy * gw + gx;

      let horizMask = 1.0;
      if (x < shiftedCx) {
        const dxLeft = shiftedCx - x;
        if (dxLeft > effLeftInner) {
          horizMask = 1.0 - smoothstep(effLeftInner, effLeftOuter, dxLeft);
        }
      } else {
        const dxRight = x - shiftedCx;
        if (dxRight > effRightInner) {
          horizMask = 1.0 - smoothstep(effRightInner, effRightOuter, dxRight);
        }
      }

      const headWeight = horizMask * vertNeckFade * bottomEdge;
      gridMask[gi] = headWeight;

      if (headWeight <= 0.002) {
        gridDx[gi] = 0;
        gridDy[gi] = 0;
        continue;
      }

      if (gx < dirtyMinGx) dirtyMinGx = gx;
      if (gx > dirtyMaxGx) dirtyMaxGx = gx;
      if (gy < dirtyMinGy) dirtyMinGy = gy;
      if (gy > dirtyMaxGy) dirtyMaxGy = gy;

      // Preserve exact affine plane inside central face mask (radialFace <= 0.88) so eyes/brows/glasses/mouth stay 100% locked;
      // taper gently on outer temples/crown/occiput for authentic 2.5D head-turn parallax depth
      const faceU = (x - headCx) * invFaceRx;
      const radialFace = Math.hypot(faceU, faceV);
      const occT = radialFace > 0.88 ? smoothstep(0.88, 1.65, radialFace) : 0;
      const depthLead = 1 - occT * 0.24 * poseMag25D;

      const txEff = (headTx * depthLead - occT * yawOccWrap * 0.32) * headWeight;
      const tyEff = (headTy * depthLead + occT * pitchCrownWrap * 0.28) * headWeight;
      const rotEff = headRot * headWeight;
      const sxEff = 1 + (headSx - 1) * headWeight;
      const syEff = 1 + (headSy - 1) * headWeight;

      const ux = x - (neckPivotX + txEff);
      const uy = y - (neckPivotY + tyEff);
      const cosE = Math.cos(rotEff);
      const sinE = Math.sin(rotEff);
      const srcX = neckPivotX + (cosE * ux + sinE * uy) / sxEff;
      const srcY = neckPivotY + (-sinE * ux + cosE * uy) / syEff;

      gridDx[gi] = x - srcX;
      gridDy[gi] = y - srcY;
    }
  }

  if (dirtyMaxGx < dirtyMinGx || dirtyMaxGy < dirtyMinGy) return;

  const cellsX = gw - 1;
  const cellsY = gh - 1;
  const cxMin = Math.max(0, dirtyMinGx - 1);
  const cxMax = Math.min(cellsX - 1, dirtyMaxGx);
  const cyMin = Math.max(0, dirtyMinGy - 1);
  const cyMax = Math.min(cellsY - 1, dirtyMaxGy);

  const dirtyX = cxMin * step;
  const dirtyY = cyMin * step;
  const dirtyR = Math.min(width, (cxMax + 1) * step);
  const dirtyB = Math.min(height, (cyMax + 1) * step);
  const dirtyW = dirtyR - dirtyX;
  const dirtyH = dirtyB - dirtyY;
  if (dirtyW <= 0 || dirtyH <= 0) return;

  const out = motionImageData.data;
  const eraseOut = eraseImageData ? eraseImageData.data : null;
  for (let py = dirtyY; py < dirtyB; py++) {
    const rStart = py * width;
    motionImageU32.fill(0, rStart + dirtyX, rStart + dirtyR);
    if (eraseImageU32) {
      eraseImageU32.fill(0, rStart + dirtyX, rStart + dirtyR);
    }
  }
  let hasErase = false;

  const maxSrcX = width - 1.001;
  const maxSrcY = height - 1.001;
  const srcStride = width * 4;

  for (let cy = cyMin; cy <= cyMax; cy++) {
    const y0 = cy * step;
    const y1 = Math.min(height, y0 + step);
    const cellH = Math.max(1, y1 - y0);

    for (let cx = cxMin; cx <= cxMax; cx++) {
      const i00 = cy * gw + cx;
      const i10 = i00 + 1;
      const i01 = i00 + gw;
      const i11 = i01 + 1;

      const m00 = gridMask[i00];
      const m10 = gridMask[i10];
      const m01 = gridMask[i01];
      const m11 = gridMask[i11];
      if (m00 <= 0.002 && m10 <= 0.002 && m01 <= 0.002 && m11 <= 0.002) {
        continue;
      }

      const x0 = cx * step;
      const x1 = Math.min(width, x0 + step);
      const cellW = Math.max(1, x1 - x0);

      const dx00 = gridDx[i00];
      const dx10 = gridDx[i10];
      const dx01 = gridDx[i01];
      const dx11 = gridDx[i11];
      const dy00 = gridDy[i00];
      const dy10 = gridDy[i10];
      const dy01 = gridDy[i01];
      const dy11 = gridDy[i11];

      for (let py = y0; py < y1; py++) {
        const ty = (py - y0) / cellH;
        const mL = m00 + (m01 - m00) * ty;
        const mR = m10 + (m11 - m10) * ty;
        const dxL = dx00 + (dx01 - dx00) * ty;
        const dxR = dx10 + (dx11 - dx10) * ty;
        const dyL = dy00 + (dy01 - dy00) * ty;
        const dyR = dy10 + (dy11 - dy10) * ty;
        const rowOffset = py * width;

        for (let px = x0; px < x1; px++) {
          const tx = (px - x0) / cellW;
          const m = mL + (mR - mL) * tx;
          if (m <= 0.004) continue;

          const dx = dxL + (dxR - dxL) * tx;
          const dy = dyL + (dyR - dyL) * tx;
          const sxRaw = px - dx;
          const syRaw = py - dy;
          const sx = sxRaw < 0 ? 0 : sxRaw > maxSrcX ? maxSrcX : sxRaw;
          const sy = syRaw < 0 ? 0 : syRaw > maxSrcY ? maxSrcY : syRaw;
          const x0i = sx | 0;
          const y0i = sy | 0;
          const fx = sx - x0i;
          const fy = sy - y0i;
          const omx = 1 - fx;
          const omy = 1 - fy;
          const w00 = omx * omy;
          const w10 = fx * omy;
          const w01 = omx * fy;
          const w11 = fx * fy;
          const si00 = y0i * srcStride + x0i * 4;
          const si10 = si00 + 4;
          const si01 = si00 + srcStride;
          const si11 = si01 + 4;

          const a00 = sourcePixels[si00 + 3];
          const a10 = sourcePixels[si10 + 3];
          const a01 = sourcePixels[si01 + 3];
          const a11 = sourcePixels[si11 + 3];
          const idx = (rowOffset + px) * 4;
          const k = m >= 0.08 ? 1 : m / 0.08;

          if ((a00 & a10 & a01 & a11) === 255) {
            out[idx] =
              sourcePixels[si00] * w00 +
              sourcePixels[si10] * w10 +
              sourcePixels[si01] * w01 +
              sourcePixels[si11] * w11;
            out[idx + 1] =
              sourcePixels[si00 + 1] * w00 +
              sourcePixels[si10 + 1] * w10 +
              sourcePixels[si01 + 1] * w01 +
              sourcePixels[si11 + 1] * w11;
            out[idx + 2] =
              sourcePixels[si00 + 2] * w00 +
              sourcePixels[si10 + 2] * w10 +
              sourcePixels[si01 + 2] * w01 +
              sourcePixels[si11 + 2] * w11;
            out[idx + 3] = Math.round(k * 255);
          } else {
            const wa00 = a00 * w00;
            const wa10 = a10 * w10;
            const wa01 = a01 * w01;
            const wa11 = a11 * w11;
            const srcA = wa00 + wa10 + wa01 + wa11;
            if (srcA <= 0.5) {
              out[idx] = 0;
              out[idx + 1] = 0;
              out[idx + 2] = 0;
              out[idx + 3] = 0;
              if (eraseOut) {
                eraseOut[idx + 3] = Math.round(k * 255);
                hasErase = true;
              }
            } else {
              const invA = 1 / srcA;
              out[idx] =
                (sourcePixels[si00] * wa00 +
                  sourcePixels[si10] * wa10 +
                  sourcePixels[si01] * wa01 +
                  sourcePixels[si11] * wa11) *
                invA;
              out[idx + 1] =
                (sourcePixels[si00 + 1] * wa00 +
                  sourcePixels[si10 + 1] * wa10 +
                  sourcePixels[si01 + 1] * wa01 +
                  sourcePixels[si11 + 1] * wa11) *
                invA;
              out[idx + 2] =
                (sourcePixels[si00 + 2] * wa00 +
                  sourcePixels[si10 + 2] * wa10 +
                  sourcePixels[si01 + 2] * wa01 +
                  sourcePixels[si11 + 2] * wa11) *
                invA;
              out[idx + 3] = Math.round(srcA * k);
              if (eraseOut) {
                const aSrcNorm = srcA / 255;
                const eraseFactor =
                  k >= 0.999 ? 1 : (k * (1 - aSrcNorm)) / Math.max(0.001, 1 - k * aSrcNorm);
                eraseOut[idx + 3] = Math.round(eraseFactor * 255);
                hasErase = true;
              }
            }
          }
        }
      }
    }
  }

  if (hasErase && eraseCtx && eraseImageData) {
    eraseCtx.putImageData(eraseImageData, 0, 0, dirtyX, dirtyY, dirtyW, dirtyH);
    ctx.save();
    ctx.globalCompositeOperation = 'destination-out';
    ctx.drawImage(eraseCanvas, dirtyX, dirtyY, dirtyW, dirtyH, dirtyX, dirtyY, dirtyW, dirtyH);
    ctx.restore();
  }
  motionCtx.putImageData(motionImageData, 0, 0, dirtyX, dirtyY, dirtyW, dirtyH);
  ctx.drawImage(motionCanvas, dirtyX, dirtyY, dirtyW, dirtyH, dirtyX, dirtyY, dirtyW, dirtyH);
}

export function getReusableThroatBuffers(roiW: number, roiH: number) {
  if (!R.cachedThroatCanvas) {
    R.cachedThroatCanvas = document.createElement('canvas');
    R.cachedThroatCtx = R.cachedThroatCanvas.getContext('2d');
  }
  if (R.cachedThroatCanvas.width < roiW || R.cachedThroatCanvas.height < roiH) {
    R.cachedThroatCanvas.width = Math.max(R.cachedThroatCanvas.width, roiW);
    R.cachedThroatCanvas.height = Math.max(R.cachedThroatCanvas.height, roiH);
    R.cachedThroatImageData = null;
    R.cachedThroatImageU32 = null;
  }
  const tCtx = R.cachedThroatCtx;
  if (
    tCtx &&
    (!R.cachedThroatImageData ||
      R.cachedThroatImageData.width !== R.cachedThroatCanvas.width ||
      R.cachedThroatImageData.height !== R.cachedThroatCanvas.height)
  ) {
    R.cachedThroatImageData = tCtx.createImageData(
      R.cachedThroatCanvas.width,
      R.cachedThroatCanvas.height
    );
    R.cachedThroatImageU32 = new Uint32Array(
      R.cachedThroatImageData.data.buffer,
      R.cachedThroatImageData.data.byteOffset,
      R.cachedThroatImageData.data.byteLength >>> 2
    );
  }
  return {
    throatCanvas: R.cachedThroatCanvas,
    throatCtx: tCtx,
    throatImageData: R.cachedThroatImageData,
    throatImageU32: R.cachedThroatImageU32,
  };
}

/**
 * Zero-allocation localized larynx / hyoid / submental throat micro-warp during speech.
 * Driven strictly in a compact ROI around `landmarks.throat` with collar/clothing skin guard.
 */
export function applyThroatMicroWarp(
  ctx: CanvasRenderingContext2D,
  sourcePixels: Uint8ClampedArray,
  width: number,
  height: number,
  throatX: number,
  throatY: number,
  chinY: number,
  faceH: number,
  mouthWidth: number,
  intensity: number,
  radiusScale: number,
  submentalPull: number,
  pitchFollow: number,
  openness: number,
  lipPress: number,
  labiodental: number,
  peakHz: number,
  breathPhase: number,
  timeSec: number
): void {
  const voiceActive = Math.min(1.25, openness * 1.15 + lipPress * 0.45 + labiodental * 0.40);
  const breathAbs = Math.abs(breathPhase);
  if (voiceActive < 0.018 && breathAbs * intensity < 0.04) return;

  const rx = Math.max(10, Math.min(width * 0.17, mouthWidth * 0.68 * radiusScale));
  const ry = Math.max(12, Math.min(height * 0.19, faceH * 0.34 * radiusScale));
  const roiX = Math.max(0, Math.floor(throatX - rx - 2));
  const roiY = Math.max(0, Math.floor(throatY - ry - 2));
  const roiR = Math.min(width, Math.ceil(throatX + rx + 2));
  const roiB = Math.min(height, Math.ceil(throatY + ry + 2));
  const roiW = roiR - roiX;
  const roiH = roiB - roiY;
  if (roiW < 6 || roiH < 6) return;

  const pitchNorm = peakHz > 80 ? Math.max(-0.45, Math.min(1.0, (peakHz - 210) / 680)) : 0;
  const phonationVib =
    voiceActive > 0.025
      ? (Math.sin(timeSec * 15.2) * 0.45 + Math.sin(timeSec * 24.4 + 0.7) * 0.35 + 0.2) *
        Math.min(1, voiceActive)
      : 0;
  const submentalDrive =
    (lipPress * 0.68 + labiodental * 0.56 - Math.min(0.65, openness * 0.72)) * submentalPull;

  const faceScale = Math.max(0.55, Math.min(1.4, faceH / 120));
  const rawDy =
    (-pitchNorm * pitchFollow * 2.9 +
      openness * 1.85 -
      lipPress * 2.15 +
      phonationVib * 0.85 +
      breathPhase * 0.48) *
    intensity *
    faceScale;
  const maxStepY = ry * 0.22;
  const larynxDy = rawDy < -maxStepY ? -maxStepY : rawDy > maxStepY ? maxStepY : rawDy;

  const radialSwell = Math.max(
    -0.055,
    Math.min(
      0.068,
      (voiceActive * 0.032 + phonationVib * 0.018 + breathPhase * 0.014) * intensity
    )
  );
  const submentalDy = Math.max(
    -ry * 0.18,
    Math.min(ry * 0.18, -submentalDrive * 2.3 * intensity * faceScale)
  );
  const shadowGain = Math.max(
    -0.048,
    Math.min(
      0.048,
      (voiceActive * 0.024 + phonationVib * 0.014 - larynxDy * 0.008) * intensity
    )
  );

  if (Math.abs(larynxDy) < 0.06 && Math.abs(radialSwell) < 0.003 && Math.abs(submentalDy) < 0.06) {
    return;
  }

  const { throatCanvas, throatCtx, throatImageData, throatImageU32 } = getReusableThroatBuffers(roiW, roiH);
  if (!throatCtx || !throatImageData || !throatImageU32) return;

  const bufW = throatCanvas.width;
  const out = throatImageData.data;
  for (let py = 0; py < roiH; py++) {
    const rowStart = py * bufW;
    throatImageU32.fill(0, rowStart, rowStart + roiW);
  }

  // Sample resting throat skin RGB directly around the anchor for neck-collar / jewelry protection
  const sxRef = Math.max(1, Math.min(width - 2, Math.round(throatX)));
  const syRef = Math.max(1, Math.min(height - 2, Math.round(throatY)));
  const refIdx = (syRef * width + sxRef) * 4;
  const refR = sourcePixels[refIdx];
  const refG = sourcePixels[refIdx + 1];
  const refB = sourcePixels[refIdx + 2];
  const hasSkinRef = sourcePixels[refIdx + 3] > 64;

  const invRx = 1 / rx;
  const invRy = 1 / ry;
  const topClipY = Math.max(roiY, chinY - faceH * 0.02);
  const topFeather = Math.max(5, ry * 0.34);
  const maxSrcX = width - 1.001;
  const maxSrcY = height - 1.001;
  const srcStride = width * 4;

  let hasWritten = false;
  for (let py = 0; py < roiH; py++) {
    const gy = roiY + py;
    const ny = (gy - throatY) * invRy;
    const nySq = ny * ny;
    if (nySq >= 1) continue;
    const topPin = gy <= topClipY ? 0 : smoothstep(topClipY, topClipY + topFeather, gy);
    if (topPin <= 0.01) continue;

    const rowOutOff = py * bufW;
    const rowSrcOff = gy * width;
    const upperWeight = ny < 0 ? 1 - smoothstep(0.15, 0.9, -ny) : 1 - smoothstep(0, 0.8, ny);
    const submentalBias = ny < 0 ? (-ny) * (1 + ny) * 2.2 : 0;

    for (let px = 0; px < roiW; px++) {
      const gx = roiX + px;
      const nx = (gx - throatX) * invRx;
      const rSq = nx * nx + nySq;
      if (rSq >= 1) continue;

      const sIdx = (rowSrcOff + gx) * 4;
      if (sourcePixels[sIdx + 3] < 24) continue;

      let skinGuard = topPin;
      if (hasSkinRef) {
        const colDiff =
          Math.abs(sourcePixels[sIdx] - refR) +
          Math.abs(sourcePixels[sIdx + 1] - refG) +
          Math.abs(sourcePixels[sIdx + 2] - refB);
        skinGuard *= 1 - smoothstep(95, 195, colDiff);
      }
      if (skinGuard <= 0.01) continue;

      const r = Math.sqrt(rSq);
      const bell = 1 - r * r * (3 - 2 * r); // smooth cubic falloff
      const effW = bell * skinGuard;

      const dispX = -nx * rx * radialSwell * (1 - rSq) * skinGuard * 0.55;
      const dispY =
        (larynxDy * upperWeight + submentalDy * submentalBias - ny * ry * radialSwell * 0.25) * effW;

      const sxRaw = gx - dispX;
      const syRaw = gy - dispY;
      const sx = sxRaw < 0 ? 0 : sxRaw > maxSrcX ? maxSrcX : sxRaw;
      const sy = syRaw < 0 ? 0 : syRaw > maxSrcY ? maxSrcY : syRaw;
      const x0i = sx | 0;
      const y0i = sy | 0;
      const fx = sx - x0i;
      const fy = sy - y0i;
      const omx = 1 - fx;
      const omy = 1 - fy;
      const w00 = omx * omy;
      const w10 = fx * omy;
      const w01 = omx * fy;
      const w11 = fx * fy;
      const si00 = y0i * srcStride + x0i * 4;
      const si10 = si00 + 4;
      const si01 = si00 + srcStride;
      const si11 = si01 + 4;

      const shade =
        1 +
        shadowGain *
          bell *
          skinGuard *
          (ny < 0.08 ? 0.85 : -1.15) *
          (1 - Math.abs(nx) * 0.72);

      const oIdx = (rowOutOff + px) * 4;
      out[oIdx] =
        (sourcePixels[si00] * w00 +
          sourcePixels[si10] * w10 +
          sourcePixels[si01] * w01 +
          sourcePixels[si11] * w11) *
        shade;
      out[oIdx + 1] =
        (sourcePixels[si00 + 1] * w00 +
          sourcePixels[si10 + 1] * w10 +
          sourcePixels[si01 + 1] * w01 +
          sourcePixels[si11 + 1] * w11) *
        shade;
      out[oIdx + 2] =
        (sourcePixels[si00 + 2] * w00 +
          sourcePixels[si10 + 2] * w10 +
          sourcePixels[si01 + 2] * w01 +
          sourcePixels[si11 + 2] * w11) *
        shade;
      out[oIdx + 3] = Math.round(
        sourcePixels[sIdx + 3] * (effW >= 0.08 ? 1 : effW / 0.08)
      );
      hasWritten = true;
    }
  }

  if (!hasWritten) return;
  throatCtx.putImageData(throatImageData, 0, 0, 0, 0, roiW, roiH);
  ctx.drawImage(throatCanvas, 0, 0, roiW, roiH, roiX, roiY, roiW, roiH);
}

/**
 * Automatically detects outstretched side arms against a relatively uniform
 * backdrop (e.g. mascot/full-body portraits) and builds seamless background-inpainted
 * patches + shoulder-anchored arm cutouts so gestures wave without ghost duplicates.
 */
export function extractSideArmRig(
  pixels: Uint8ClampedArray,
  size: number
): ArmGestureRig | undefined {
  const buildSide = (isLeft: boolean): SideArmPart | undefined => {
    const yScanTop = Math.floor(size * 0.32);
    const yScanBot = Math.floor(size * 0.72);
    const edgeX = isLeft ? Math.floor(size * 0.018) : Math.floor(size * 0.982);
    const innerX = isLeft ? Math.floor(size * 0.285) : Math.floor(size * 0.715);
    const scanStartX = isLeft ? Math.floor(size * 0.035) : innerX;
    const scanEndX = isLeft ? innerX : Math.floor(size * 0.965);

    // Verify outer border strip is smooth backdrop or transparent exterior
    let edgeVarSum = 0;
    let edgeAlphaSum = 0;
    let edgeSamples = 0;
    for (let y = yScanTop + 4; y < yScanBot - 4; y += 6) {
      const i0 = (y * size + edgeX) * 4;
      const i1 = ((y + 6) * size + edgeX) * 4;
      edgeVarSum += rgbDist(pixels, i0, pixels[i1], pixels[i1 + 1], pixels[i1 + 2]);
      edgeAlphaSum += pixels[i0 + 3];
      edgeSamples++;
    }
    if (edgeSamples === 0 || edgeVarSum / edgeSamples > 12) {
      return undefined;
    }
    const isTransparentBg = edgeAlphaSum / edgeSamples < 128;

    // Locate foreground arm pixels distinct from each scanline's outer backdrop
    let minX = size;
    let maxX = 0;
    let minY = size;
    let maxY = 0;
    let fgCount = 0;

    for (let y = yScanTop; y <= yScanBot; y += 3) {
      const bgIdx = (y * size + edgeX) * 4;
      const br = pixels[bgIdx];
      const bg = pixels[bgIdx + 1];
      const bb = pixels[bgIdx + 2];

      for (let x = scanStartX; x <= scanEndX; x += 3) {
        const idx = (y * size + x) * 4;
        const isFg = isTransparentBg
          ? pixels[idx + 3] > 28
          : rgbDist(pixels, idx, br, bg, bb) > 36;
        if (isFg) {
          fgCount++;
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
          if (y < minY) minY = y;
          if (y > maxY) maxY = y;
        }
      }
    }

    if (fgCount < 140) return undefined;
    // Ensure arm silhouette sits cleanly inside top/bottom/outer bounds (not cropped head/hair/torso)
    if (minY <= yScanTop + 8 || maxY >= yScanBot - 8) return undefined;
    if (isLeft && minX <= scanStartX + 6) return undefined;
    if (!isLeft && maxX >= scanEndX - 6) return undefined;

    const pad = Math.max(10, Math.round(size * 0.02));
    const boxX = Math.max(0, (isLeft ? minX : innerX) - (isLeft ? pad : 0));
    const boxRight = Math.min(size, (isLeft ? innerX : maxX) + (isLeft ? 0 : pad));
    const boxY = Math.max(0, minY - pad);
    const boxBot = Math.min(size, maxY + pad);
    const boxW = Math.max(16, boxRight - boxX);
    const boxH = Math.max(16, boxBot - boxY);

    // Estimate shoulder vertical center near inner joint
    let ySum = 0;
    let yCnt = 0;
    const jointSampleX = isLeft
      ? Math.max(boxX, boxRight - Math.round(size * 0.035))
      : Math.min(size - 1, boxX + Math.round(size * 0.035));
    for (let y = boxY; y < boxBot; y += 2) {
      const bgIdx = (y * size + edgeX) * 4;
      const idx = (y * size + jointSampleX) * 4;
      const isJointFg = isTransparentBg
        ? pixels[idx + 3] > 28
        : rgbDist(pixels, idx, pixels[bgIdx], pixels[bgIdx + 1], pixels[bgIdx + 2]) > 36;
      if (isJointFg) {
        ySum += y;
        yCnt++;
      }
    }
    const pivotX = isLeft ? boxRight - 4 : boxX + 4;
    const pivotY = yCnt > 0 ? ySum / yCnt : boxY + boxH * 0.52;

    // 1. Build clean background-inpainted patch across the arm box
    const bgPatchCanvas = document.createElement('canvas');
    bgPatchCanvas.width = boxW;
    bgPatchCanvas.height = boxH;
    const bgCtx = bgPatchCanvas.getContext('2d');
    if (!bgCtx) return undefined;
    const bgImg = bgCtx.createImageData(boxW, boxH);
    const bgOut = bgImg.data;

    // 2. Build anti-aliased arm cutout canvas anchored softly at shoulder seam
    const armCutoutCanvas = document.createElement('canvas');
    armCutoutCanvas.width = boxW;
    armCutoutCanvas.height = boxH;
    const armCtx = armCutoutCanvas.getContext('2d');
    if (!armCtx) return undefined;
    const armImg = armCtx.createImageData(boxW, boxH);
    const armOut = armImg.data;

    const shoulderFeather = Math.max(12, size * 0.028);

    for (let ly = 0; ly < boxH; ly++) {
      const gy = boxY + ly;
      const outerEdgeIdx = (gy * size + edgeX) * 4;
      const or = pixels[outerEdgeIdx];
      const og = pixels[outerEdgeIdx + 1];
      const ob = pixels[outerEdgeIdx + 2];

      const topRowIdx = (boxY * size + Math.min(size - 1, boxX + Math.floor(boxW * 0.5))) * 4;
      const botRowIdx = (Math.min(size - 1, boxBot - 1) * size + Math.min(size - 1, boxX + Math.floor(boxW * 0.5))) * 4;
      const vFrac = ly / Math.max(1, boxH - 1);
      const vertR = pixels[topRowIdx] * (1 - vFrac) + pixels[botRowIdx] * vFrac;
      const vertG = pixels[topRowIdx + 1] * (1 - vFrac) + pixels[botRowIdx + 1] * vFrac;
      const vertB = pixels[topRowIdx + 2] * (1 - vFrac) + pixels[botRowIdx + 2] * vFrac;

      const edgeVertFade =
        Math.min(1, ly / 10) * Math.min(1, (boxH - 1 - ly) / 10);

      for (let lx = 0; lx < boxW; lx++) {
        const gx = boxX + lx;
        const srcIdx = (gy * size + gx) * 4;
        const outIdx = (ly * boxW + lx) * 4;

        // Smooth blend between outer edge row backdrop and top-bottom interpolated studio gradient
        const hFrac = isLeft
          ? lx / Math.max(1, boxW - 1)
          : 1 - lx / Math.max(1, boxW - 1);
        const estR = or * (1 - hFrac * 0.55) + vertR * (hFrac * 0.55);
        const estG = og * (1 - hFrac * 0.55) + vertG * (hFrac * 0.55);
        const estB = ob * (1 - hFrac * 0.55) + vertB * (hFrac * 0.55);

        const d = rgbDist(pixels, srcIdx, estR, estG, estB);
        const fgMask = isTransparentBg
          ? smoothstep(20, 160, pixels[srcIdx + 3])
          : smoothstep(22, 48, d);

        // Shoulder attachment feathering so rotating arm blends seamlessly onto torso
        const distFromJoint = isLeft ? boxW - 1 - lx : lx;
        const jointMask = smoothstep(2, shoulderFeather, distFromJoint);
        const outerFade = isLeft
          ? smoothstep(0, 8, lx)
          : smoothstep(0, 8, boxW - 1 - lx);
        const patchAlpha = fgMask * jointMask * edgeVertFade * outerFade;

        if (isTransparentBg) {
          bgOut[outIdx] = 0;
          bgOut[outIdx + 1] = 0;
          bgOut[outIdx + 2] = 0;
          bgOut[outIdx + 3] = Math.round(patchAlpha * 255);
        } else {
          bgOut[outIdx] = Math.round(estR);
          bgOut[outIdx + 1] = Math.round(estG);
          bgOut[outIdx + 2] = Math.round(estB);
          bgOut[outIdx + 3] = Math.round(patchAlpha * 255);
        }

        const srcA = pixels[srcIdx + 3] / 255;
        armOut[outIdx] = pixels[srcIdx];
        armOut[outIdx + 1] = pixels[srcIdx + 1];
        armOut[outIdx + 2] = pixels[srcIdx + 2];
        armOut[outIdx + 3] = Math.round(fgMask * jointMask * srcA * 255);
      }
    }

    bgCtx.putImageData(bgImg, 0, 0);
    armCtx.putImageData(armImg, 0, 0);

    return {
      boxX,
      boxY,
      boxW,
      boxH,
      pivotX,
      pivotY,
      isLeft,
      bgPatchCanvas,
      isTransparentBg,
      armCutoutCanvas,
    };
  };

  const left = buildSide(true);
  const right = buildSide(false);
  if (!left && !right) return undefined;
  return { left, right };
}
