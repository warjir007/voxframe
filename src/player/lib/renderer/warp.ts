// Body/throat warp fields and side-arm rig extraction.
// Legacy 2D head-pose lattice warp removed — head motion now uses the true 3D
// rigid textured sphere in ./headSphere3D.ts.
import { ArmGestureRig, SideArmPart } from './types';
import { smoothstep } from './math';
import { rgbDist } from './mouth';
import { R } from './state';
import { BodyMotionConfig } from '../../../core/types';
import { sampleChinProtectMask01, type ChinProtectMaskRaster } from './chinProtectMask';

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
  // Match CPU backing with cavCtx so drawImage compositing never stalls on GPU->CPU texture readbacks
  const tongueCtx = R.cachedTongueCanvas.getContext('2d', {
    willReadFrequently: true,
  });
  const teethCtx = R.cachedTeethCanvas.getContext('2d', {
    willReadFrequently: true,
  });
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

  // Lipschitz-limit the displacement field: no neighbour pair may differ by
  // more than 0.55*step, which bounds the inverse-map Jacobian away from
  // fold-over (the direct cause of tearing/breaking at extreme poses).
  // Interior rigid zone gradient is naturally far below this, so feature
  // alignment with the affine face stages is preserved.
  limitDisplacementGradient(gridDx, gridDy, gridMask, gw, dirtyMinGx, dirtyMaxGx, dirtyMinGy, dirtyMaxGy, step * 0.55, 4);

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

/**
 * Lipschitz-limit a coarse displacement lattice in place: no neighbouring node
 * pair may differ by more than `maxDelta` (in pixels). Because the lattice stores
 * the inverse map (dest -> source offset), bounding the node-to-node difference
 * bounds the Jacobian of the inverse map away from singular, i.e. it removes
 * fold-over (the direct cause of tearing / mirrored slivers at pose extremes).
 *
 * Gauss-Seidel sweeps alternate direction. The less-rigid node (lower mask
 * weight) absorbs the correction, so the fully-rigid interior stays on the exact
 * affine and the eyes/brows/mouth overlays remain locked to the skin. Stops early
 * once a sweep finds no violation. Allocation-free.
 */
function limitDisplacementGradient(
  gridDx: Float32Array,
  gridDy: Float32Array,
  gridMask: Float32Array,
  gw: number,
  minGx: number,
  maxGx: number,
  minGy: number,
  maxGy: number,
  maxDelta: number,
  passes: number
): void {
  for (let pass = 0; pass < passes; pass++) {
    const fwd = pass % 2 === 0;
    let violated = false;
    for (let gy = minGy; gy <= maxGy; gy++) {
      for (let k = 0; k <= maxGx - minGx; k++) {
        const gx = fwd ? minGx + k : maxGx - k;
        const gi = gy * gw + gx;
        if (gridMask[gi] <= 0.002) continue;
        // right + down neighbours (covered both ways across passes)
        for (let n = 0; n < 2; n++) {
          const nx = n === 0 ? gx + 1 : gx;
          const ny = n === 0 ? gy : gy + 1;
          if (nx > maxGx || ny > maxGy) continue;
          const ni = ny * gw + nx;
          const ddx = gridDx[ni] - gridDx[gi];
          const ddy = gridDy[ni] - gridDy[gi];
          const dMag = Math.hypot(ddx, ddy);
          if (dMag > maxDelta) {
            violated = true;
            const excess = ((dMag - maxDelta) * 0.5) / dMag;
            // Move the less-rigid node more, keep rigid interior anchored.
            const wHere = gridMask[gi];
            const wThere = gridMask[ni];
            const shareHere = (1 - wHere) / Math.max(0.05, 2 - wHere - wThere);
            gridDx[gi] += ddx * excess * 2 * shareHere;
            gridDy[gi] += ddy * excess * 2 * shareHere;
            gridDx[ni] -= ddx * excess * 2 * (1 - shareHere);
            gridDy[ni] -= ddy * excess * 2 * (1 - shareHere);
          }
        }
      }
    }
    if (!violated) break;
  }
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
  timeSec: number,
  chinProtectRaster?: ChinProtectMaskRaster | null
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
  const protAlpha = chinProtectRaster ? chinProtectRaster.alpha : null;
  const protW = chinProtectRaster ? chinProtectRaster.width : 0;
  const protH = chinProtectRaster ? chinProtectRaster.height : 0;
  const protScaleX = protW > 0 ? protW / Math.max(1, width) : 0;
  const protScaleY = protH > 0 ? protH / Math.max(1, height) : 0;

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
      if (protAlpha) {
        const prot01 = sampleChinProtectMask01(
          protAlpha,
          protW,
          protH,
          gx,
          gy,
          protScaleX,
          protScaleY
        );
        if (prot01 >= 0.996) continue;
        skinGuard *= 1 - prot01;
        if (skinGuard <= 0.01) continue;
      }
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
 * Chest breathing + heartbeat mesh-local displacement (breath-heartbeat
 * plan): replaces the old translucent scaled-overlay ellipse (ghosting +
 * hard boundary) with a smooth weight-field warp sampled from the source
 * pixels. Chest lifts and widens with breath level (centre-weighted,
 * decaying outward), shoulders follow the delayed level, the neck sides
 * carry the weak cardiac pulse, and background / frame edges stay fixed.
 * Resting cardiac chest displacement is <= 0.5 px at 720 canvas.
 */
export function applyChestBreathWarp(
  ctx: CanvasRenderingContext2D,
  sourcePixels: Uint8ClampedArray,
  width: number,
  height: number,
  chin: { x: number; y: number },
  chinSpan: number,
  mouthCenterX: number,
  phys: {
    breathLevel: number;
    shoulderLevel: number;
    chestDispPx: number;
    neckPulse: number;
    deepBreath: boolean;
  },
): void {
  const faceH = Math.max(40, chinSpan);
  const scale = height / 720;
  const chestTop = chin.y + Math.max(18, faceH * 0.16);
  const chestBottom = Math.min(height - 2, chestTop + Math.max(60, (height - chin.y) * 0.72));
  if (chestBottom - chestTop < 30) return;
  const cx = Math.max(width * 0.3, Math.min(width * 0.7, mouthCenterX));
  const halfW = Math.max(50, width * 0.30);
  const roiX = Math.max(0, Math.floor(cx - halfW - 4));
  const roiR = Math.min(width, Math.ceil(cx + halfW + 4));
  const roiY = Math.max(0, Math.floor(chin.y + faceH * 0.02));
  const roiB = Math.min(height, Math.ceil(chestBottom + 4));
  const roiW = roiR - roiX;
  const roiH = roiB - roiY;
  if (roiW < 12 || roiH < 12) return;

  const breathAmp = phys.breathLevel * faceH * 0.026 * (phys.deepBreath ? 1.5 : 1);
  const shoulderAmp = phys.shoulderLevel * Math.min(5.2, faceH * 0.020);
  const heartAmp = phys.chestDispPx * scale * 1.4;
  if (Math.abs(breathAmp) < 0.03 && heartAmp < 0.02 && phys.neckPulse < 0.02) return;

  const { throatCanvas, throatCtx, throatImageData, throatImageU32 } =
    getReusableThroatBuffers(roiW, roiH);
  if (!throatCtx || !throatImageData || !throatImageU32) return;
  const bufW = throatCanvas.width;
  const out = throatImageData.data;
  for (let py = 0; py < roiH; py++) {
    throatImageU32.fill(0, py * bufW, py * bufW + roiW);
  }
  const maxSrcX = width - 1.001;
  const maxSrcY = height - 1.001;
  const srcStride = width * 4;
  const neckY = chin.y + faceH * 0.18;
  const neckHalf = Math.max(14, faceH * 0.16);
  let hasWritten = false;

  for (let py = 0; py < roiH; py++) {
    const gy = roiY + py;
    // Vertical weight: 0 at chin/collar top, full through chest, 0 at
    // the bottom edge so background and frame stay fixed.
    const vTop = smoothstep(chestTop - faceH * 0.1, chestTop + faceH * 0.22, gy);
    const vBottom = 1 - smoothstep(chestBottom - faceH * 0.25, chestBottom, gy);
    const vW = vTop * vBottom;
    const shoulderW =
      smoothstep(chin.y + faceH * 0.05, chin.y + faceH * 0.3, gy) *
      (1 - smoothstep(chin.y + faceH * 0.55, chin.y + faceH * 0.95, gy));
    const neckDy = (gy - neckY) / Math.max(10, faceH * 0.16);
    const neckRowW = Math.exp(-(neckDy * neckDy));
    if (vW <= 0.002 && shoulderW <= 0.002 && neckRowW <= 0.002) continue;
    const rowOutOff = py * bufW;
    for (let px = 0; px < roiW; px++) {
      const gx = roiX + px;
      const nx = (gx - cx) / halfW;
      if (Math.abs(nx) > 1) continue;
      const edgeX = 1 - smoothstep(0.72, 1, Math.abs(nx));
      const centreW = Math.exp(-(nx * nx) * 1.6);
      const w = vW * edgeX;
      // Shoulder band sits wider than the chest centre.
      const shoulderBand = Math.exp(-Math.pow((Math.abs(nx) - 0.62) / 0.34, 2));
      const dispY =
        -breathAmp * w * (0.35 + 0.65 * centreW) -
        heartAmp * w * centreW -
        shoulderAmp * shoulderW * shoulderBand * edgeX;
      const dispX =
        Math.sign(nx) * breathAmp * 0.45 * w * Math.abs(nx) * centreW +
        Math.sign(gx - cx) *
          phys.neckPulse *
          0.35 *
          scale *
          neckRowW *
          Math.exp(-Math.pow((Math.abs(gx - cx) - neckHalf) / Math.max(6, faceH * 0.07), 2));
      if (Math.abs(dispX) < 0.01 && Math.abs(dispY) < 0.01) continue;
      const sIdx = (gy * width + gx) * 4;
      if (sourcePixels[sIdx + 3] < 24) continue;
      const sx = Math.max(0, Math.min(maxSrcX, gx - dispX));
      const sy = Math.max(0, Math.min(maxSrcY, gy - dispY));
      const x0i = sx | 0;
      const y0i = sy | 0;
      const fx = sx - x0i;
      const fy = sy - y0i;
      const omx = 1 - fx;
      const omy = 1 - fy;
      const si00 = y0i * srcStride + x0i * 4;
      const si10 = si00 + 4;
      const si01 = si00 + srcStride;
      const si11 = si01 + 4;
      const oIdx = (rowOutOff + px) * 4;
      out[oIdx] =
        sourcePixels[si00] * omx * omy + sourcePixels[si10] * fx * omy +
        sourcePixels[si01] * omx * fy + sourcePixels[si11] * fx * fy;
      out[oIdx + 1] =
        sourcePixels[si00 + 1] * omx * omy + sourcePixels[si10 + 1] * fx * omy +
        sourcePixels[si01 + 1] * omx * fy + sourcePixels[si11 + 1] * fx * fy;
      out[oIdx + 2] =
        sourcePixels[si00 + 2] * omx * omy + sourcePixels[si10 + 2] * fx * omy +
        sourcePixels[si01 + 2] * omx * fy + sourcePixels[si11 + 2] * fx * fy;
      const cover = Math.max(w, shoulderW * shoulderBand, neckRowW * 0.6);
      out[oIdx + 3] = Math.round(sourcePixels[sIdx + 3] * Math.min(1, cover / 0.12));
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
