// Brow stage: eyebrow style shaping, eyelid-closure linkage and the
// supraorbital-muscle ROI inverse warp.
// Moved verbatim from renderLipSyncFrame; behaviour unchanged.

import { EyeCustomConfig, Point2D } from '../../../core/types';
import { DEFAULT_EYEBROW_CONFIG, getEyeCustomConfigFast, getEyeNormalizedRadius, getGlassesConfigFast } from '../../../core/anchorStorage';
import { _browDrawX, _browDrawY, _browSortDy, _browSortProj, _browSortX, _browSortY, _browSplineDispY, _browSplineDummyX, _browSplineOrigY, _browTargetX, _browTargetY, _meshBrowLeft, _meshBrowRight, drawStylizedEyebrow, ensureBrowRoiBuffers, ensureGlabellaRoiBuffers, foreheadWrinkleCache, getGlassesProtectMask, glabellaCache, leftBrowSpriteCache, rightBrowSpriteCache } from './eye';
import { BROW_SEGMENTS, BROW_SPLINE_MAX_CTRL, evalCatmullRomChainZeroAlloc, sampleBellLut, smoothstep } from './math';
import { BROW_LUT_SEGMENTS, LUT_COS_BELL, LUT_SIN_BELL } from './mouth';
import { BrowSpriteCacheEntry } from './types';
import type { CachedMouthGeometry } from './types';
import type { AvatarExpression, EyebrowConfig, FaceLandmarks, MouthStyle } from '../../../core/types';
import type { OcularFrameState } from '../ocularExpression';

export interface BrowStageContext {
  sourcePixels: Uint8ClampedArray | undefined;
  width: number;
  height: number;
  landmarks: FaceLandmarks;
  mouthStyle: MouthStyle;
  isLive: boolean;
  expression: AvatarExpression;
  ocular: OcularFrameState | null | undefined;
  eyebrowRaise: number;
  browLidCoupling: number;
  editingAnchors: boolean;
  previewMaxEyelidClosure: boolean;
  showMeshDeformOverlay: boolean;
  activeOcular: OcularFrameState | null;
  allowEyeOverlay: boolean;
  browCfg: EyebrowConfig;
  cg: CachedMouthGeometry;
  ctx: CanvasRenderingContext2D;
  effIsLive: boolean;
  eyeSpan: number;
  hasCustomBrow: boolean;
  le: CachedMouthGeometry['le'];
  leTop: CachedMouthGeometry['leTop'];
  re: CachedMouthGeometry['re'];
  reTop: CachedMouthGeometry['reTop'];
  size: number;
}

/** Shape/warp the brows and linked upper-eyelid region. */
export function renderBrowStage(frame: BrowStageContext): void {
  const { sourcePixels, width, height, landmarks, mouthStyle, isLive, expression, ocular, eyebrowRaise, browLidCoupling, editingAnchors, previewMaxEyelidClosure, showMeshDeformOverlay, activeOcular, allowEyeOverlay, browCfg, cg, ctx, effIsLive, eyeSpan, hasCustomBrow, le, leTop, re, reTop, size } = frame;
  // 2c. Eyebrow Style Shaping, Eyelid-Closure Linkage & Supraorbital Muscle ROI Inverse Warp (zero per-frame heap allocations)
  _meshBrowLeft.active = false;
  _meshBrowRight.active = false;
  if ((!editingAnchors || isLive) && allowEyeOverlay && sourcePixels && activeOcular) {
    const glassesCfg = getGlassesConfigFast(landmarks);
    const ocBrow = activeOcular;
    const leftCfgBrow = getEyeCustomConfigFast(landmarks, 'left');
    const rightCfgBrow = getEyeCustomConfigFast(landmarks, 'right');
    const liveGazeActiveBrow =
      effIsLive ||
      expression !== 'neutral' ||
      Boolean(ocular) ||
      Math.abs(eyebrowRaise) > 0.005;
    const computeBrowEyeClosure = (cfg: EyeCustomConfig, blinkVal: number, squintVal: number) => {
      const baseC = cfg.eyelidClosure;
      const maxC = cfg.maxEyelidClosure >= baseC ? cfg.maxEyelidClosure : baseC;
      const liveB = effIsLive ? blinkVal : 0;
      const emoC = liveGazeActiveBrow
        ? typeof ocBrow.emotionClosure === 'number'
          ? ocBrow.emotionClosure
          : Math.max(0, squintVal) * 0.34
        : 0;
      const restWithEmo = Math.max(-0.35, Math.min(maxC, baseC + emoC));
      return !effIsLive && previewMaxEyelidClosure
        ? maxC
        : Math.max(-0.35, Math.min(maxC, restWithEmo + (maxC - restWithEmo) * liveB));
    };
    const effectiveClosureL = computeBrowEyeClosure(leftCfgBrow, ocBrow.blinkLeft, ocBrow.squint ?? 0);
    const effectiveClosureR = computeBrowEyeClosure(rightCfgBrow, ocBrow.blinkRight, ocBrow.squint ?? 0);

    // Sustained brow follow-down for resting eye closure and emotional squints only;
    // transient reflexive blinks and neutral speech-phoneme cheek/mouth spread must not yank brows down.
    const emoBrowClosure = expression !== 'neutral' ? (ocBrow.emotionClosure ?? 0) * 0.35 : 0;
    const emoBrowSquint = expression !== 'neutral' ? (ocBrow.squint ?? 0) * 0.15 : 0;
    const restClosureL = Math.max(
      -0.20,
      Math.min(
        0.35,
        leftCfgBrow.eyelidClosure + emoBrowClosure + emoBrowSquint
      )
    );
    const restClosureR = Math.max(
      -0.20,
      Math.min(
        0.35,
        rightCfgBrow.eyelidClosure + emoBrowClosure + emoBrowSquint
      )
    );
    const closureDropL =
      (restClosureL >= 0 ? restClosureL * 0.16 : restClosureL * 0.08) *
      browCfg.closureCoupling;
    const closureDropR =
      (restClosureR >= 0 ? restClosureR * 0.16 : restClosureR * 0.08) *
      browCfg.closureCoupling;

    const subBrowMuscleDeform = Boolean(browCfg.subBrowMuscleDeform);
    const foreheadWrinklesEnabled = Boolean(browCfg.foreheadWrinkles);
    const maxBrowDrive = Math.max(
      Math.abs(ocBrow.browLY),
      Math.abs(ocBrow.browRY),
      Math.abs(ocBrow.innerBrowLeft),
      Math.abs(ocBrow.innerBrowRight),
      Math.abs(ocBrow.browPeakLeft),
      Math.abs(ocBrow.browPeakRight),
      Math.abs(ocBrow.browTailLeft),
      Math.abs(ocBrow.browTailRight),
      Math.abs(ocBrow.browFurrow),
      Math.abs(ocBrow.procerusTension ?? 0),
      Math.abs(closureDropL),
      Math.abs(closureDropR)
    );
    const glassesProtectBrow = glassesCfg.enabled
      ? getGlassesProtectMask(glassesCfg, width, height, size)
      : null;
    const glassesVerBrow = glassesProtectBrow ? glassesProtectBrow.version : 0;

    // 2c-bis. Anatomical Glabella & Nasal-Root Skin Tightening — drawn
    // BEFORE the brow warps. Both passes warp from the original source
    // pixels; drawing glabella first means the brow warps (which fade to
    // zero at the midline split) composite cleanly on top instead of the
    // glabella pass overwriting already-warped inner-brow skin (tears
    // when frowning). Cached zero-alloc.
    const glabellaTightness = Math.max(
      0,
      Math.min(2.0, browCfg.glabellaTightness ?? DEFAULT_EYEBROW_CONFIG.glabellaTightness ?? 1.0)
    );
    const rawCorrugator =
      Math.max(0, ocBrow.browFurrow ?? 0) + Math.max(0, browCfg.innerTilt) * 0.25;
    const rawProcerus =
      Math.max(0, ocBrow.procerusTension ?? 0) + Math.max(0, browCfg.innerTilt) * 0.22;
    const effCorrugator = Math.min(1.45, rawCorrugator * glabellaTightness);
    const effProcerus = Math.min(1.45, rawProcerus * glabellaTightness);
    const glabellaActive = glabellaTightness > 0.02 && (effCorrugator > 0.06 || effProcerus > 0.06);

    if (glabellaActive) {
      const flmG = cg.fullLm;
      const lInXG = (flmG.leftBrowInner.x / 1000) * size;
      const lInYG = (flmG.leftBrowInner.y / 1000) * size;
      const rInXG = (flmG.rightBrowInner.x / 1000) * size;
      const rInYG = (flmG.rightBrowInner.y / 1000) * size;
      const leInXG = (flmG.leftEyeInner.x / 1000) * size;
      const leInYG = (flmG.leftEyeInner.y / 1000) * size;
      const reInXG = (flmG.rightEyeInner.x / 1000) * size;
      const reInYG = (flmG.rightEyeInner.y / 1000) * size;

      const eyeRadAvgG =
        (getEyeNormalizedRadius(landmarks, 'left') + getEyeNormalizedRadius(landmarks, 'right')) *
        0.5 *
        size;
      const inMidXG = (lInXG + rInXG) * 0.5;
      const inMidYG = (lInYG + rInYG) * 0.5;
      const nasalRootY = (inMidYG + (leInYG + reInYG) * 0.5) * 0.52 + eyeRadAvgG * 0.16;
      // Keep the glabella warp inside the inner-brow gap at brow level. The
      // old width could exceed the gap and overwrite the inner-brow skin with
      // a second, incompatible warp (horizontal tearing when frowning).
      const innerBrowHalfGap = Math.max(4, Math.abs(rInXG - lInXG) * 0.5);
      const browBridgeHalfG = Math.max(
        3,
        Math.min(
          innerBrowHalfGap * 0.86,
          Math.max(eyeRadAvgG * 0.30, innerBrowHalfGap * 0.72)
        )
      );
      const eyeBridgeHalfG = Math.max(eyeRadAvgG * 0.36, Math.abs(reInXG - leInXG) * 0.44);
      const roiHalfWG = Math.max(
        10,
        Math.min(Math.max(browBridgeHalfG, eyeBridgeHalfG) * 1.15, eyeSpan * 0.36)
      );

      const gRoiX = Math.max(0, Math.floor(inMidXG - roiHalfWG));
      const gRoiRight = Math.min(width, Math.ceil(inMidXG + roiHalfWG));
      const gRoiW = Math.max(4, gRoiRight - gRoiX);
      const gRoiY = Math.max(0, Math.floor(inMidYG - eyeRadAvgG * 0.85));
      const gRoiBottom = Math.min(height, Math.ceil(nasalRootY + eyeRadAvgG * 0.72));
      const gRoiH = Math.max(4, gRoiBottom - gRoiY);

      const qInMidX = Math.round(inMidXG * 4);
      const qInMidY = Math.round(inMidYG * 4);
      const qNasalY = Math.round(nasalRootY * 4);
      const qBrowGap = Math.round(browBridgeHalfG * 4);
      const qEyeGap = Math.round(eyeBridgeHalfG * 4);
      const qEyeRG = Math.round(eyeRadAvgG * 4);
      const qCorrugator = Math.round(effCorrugator * 32);
      const qProcerus = Math.round(effProcerus * 32);
      const qTightness = Math.round(glabellaTightness * 20);

      const gCache = glabellaCache;
      const gCacheHit =
        gCache.valid &&
        gCache.ctx !== null &&
        gCache.sourcePixelsRef === sourcePixels &&
        gCache.roiX === gRoiX &&
        gCache.roiY === gRoiY &&
        gCache.roiW === gRoiW &&
        gCache.roiH === gRoiH &&
        gCache.qInMidX === qInMidX &&
        gCache.qInMidY === qInMidY &&
        gCache.qNasalY === qNasalY &&
        gCache.qBrowGap === qBrowGap &&
        gCache.qEyeGap === qEyeGap &&
        gCache.qEyeR === qEyeRG &&
        gCache.qCorrugator === qCorrugator &&
        gCache.qProcerus === qProcerus &&
        gCache.qTightness === qTightness &&
        gCache.mouthStyle === mouthStyle &&
        gCache.glassesVer === glassesVerBrow;

      if (!gCacheHit) {
        if (ensureGlabellaRoiBuffers(gCache, gRoiW, gRoiH) && gCache.ctx && gCache.imageData && gCache.u32) {
          const gCtx = gCache.ctx;
          const gImg = gCache.imageData;
          const gU32 = gCache.u32;
          const gOut = gImg.data;
          gU32.fill(0);

          let pxMin = gRoiW;
          let pxMax = -1;
          let pyMin = gRoiH;
          let pyMax = -1;

          const srcMaxX = width - 1.001;
          const srcMaxY = height - 1.001;
          const srcStride = width * 4;
          const styleRelief = mouthStyle === 'lips' ? 1.0 : 0.45;
          const procerusDownPx = effProcerus * Math.min(eyeRadAvgG * 0.34, 7.5);
          const zoneStartY = inMidYG - eyeRadAvgG * 0.10;
          const zoneSpanY = Math.max(4, nasalRootY - inMidYG + eyeRadAvgG * 0.25);
          const upZoneTop = inMidYG - eyeRadAvgG * 0.78;
          const upZoneSpan = Math.max(4, inMidYG - eyeRadAvgG * 0.16 - upZoneTop);
          const downZoneBot = nasalRootY + eyeRadAvgG * 0.66;
          const downZoneStart = nasalRootY + eyeRadAvgG * 0.16;
          const downZoneSpan = Math.max(4, downZoneBot - downZoneStart);
          const gLutG = glassesProtectBrow ? glassesProtectBrow.lut : null;
          const gMinXG = glassesProtectBrow ? glassesProtectBrow.minX : 0;
          const gMaxXG = glassesProtectBrow ? glassesProtectBrow.maxX : -1;
          const gMinYG = glassesProtectBrow ? glassesProtectBrow.minY : 0;
          const gMaxYG = glassesProtectBrow ? glassesProtectBrow.maxY : -1;
          const ridgeBandW = Math.max(1.4, eyeRadAvgG * 0.125);
          const procBandH = Math.max(1.3, eyeRadAvgG * 0.115);

          for (let ly = 0; ly < gRoiH; ly++) {
            const gy = gRoiY + ly;
            const rowGlasses = gLutG !== null && gy >= gMinYG && gy <= gMaxYG ? gy * width : -1;
            const baseRowIdx = ly * gRoiW;

            let wY = 1;
            if (gy < inMidYG - eyeRadAvgG * 0.16) {
              const tUp = Math.max(0, Math.min(1, (inMidYG - eyeRadAvgG * 0.16 - gy) / upZoneSpan));
              wY = sampleBellLut(LUT_COS_BELL, tUp);
            } else if (gy > downZoneStart) {
              const tDn = Math.max(0, Math.min(1, (gy - downZoneStart) / downZoneSpan));
              wY = sampleBellLut(LUT_COS_BELL, tDn);
            }
            if (wY <= 0.008) continue;

            const rawZoneBlend = (gy - zoneStartY) / zoneSpanY;
            const browZoneBlend = rawZoneBlend < 0 ? 0 : rawZoneBlend > 1 ? 1 : rawZoneBlend;
            const safeHalfX = browBridgeHalfG * 0.90 * (1 - browZoneBlend) + eyeBridgeHalfG * 0.86 * browZoneBlend;
            const invSafeHalfX = 1 / Math.max(3, safeHalfX);
            const curRidgePos = Math.max(2.0, safeHalfX * 0.36) * (1 - 0.24 * browZoneBlend);
            const vertZone = sampleBellLut(
              LUT_COS_BELL,
              Math.min(1, Math.abs(gy - (inMidYG - eyeRadAvgG * 0.06)) / Math.max(4, eyeRadAvgG * 0.68))
            );
            const pullFracRaw = (nasalRootY - gy) / Math.max(4, eyeRadAvgG * 0.95);
            const pullFrac = pullFracRaw < 0 ? 0 : pullFracRaw > 1 ? 1 : pullFracRaw;
            const pushBelowRaw = (gy - nasalRootY) / Math.max(3, eyeRadAvgG * 0.45);
            const pushBelow = pushBelowRaw < 0 ? 0 : pushBelowRaw > 1 ? 1 : pushBelowRaw;

            for (let lx = 0; lx < gRoiW; lx++) {
              const gx = gRoiX + lx;
              if (rowGlasses >= 0 && gx >= gMinXG && gx <= gMaxXG && gLutG![rowGlasses + gx] !== 0) {
                continue;
              }
              const dx = gx - inMidXG;
              const absDx = dx < 0 ? -dx : dx;
              const xNorm = absDx * invSafeHalfX;
              if (xNorm >= 1) continue;
              const wX = sampleBellLut(LUT_COS_BELL, xNorm);
              const w = wX * wY;
              if (w <= 0.01) continue;

              // Corrugator inward compression + Procerus downward tightening onto nasal root
              const gatherFactor = effCorrugator * 0.26 * w;
              const sx = inMidXG + dx * (1 + gatherFactor);
              const nasalPinchY =
                pullFrac > 0
                  ? -procerusDownPx * pullFrac * wX * (1 - 0.35 * xNorm)
                  : procerusDownPx * 0.24 * (1 - pushBelow) * wX * (1 - 0.45 * xNorm);
              const sy = gy + nasalPinchY;

              const cx = sx < 0 ? 0 : sx > srcMaxX ? srcMaxX : sx;
              const cy = sy < 0 ? 0 : sy > srcMaxY ? srcMaxY : sy;
              const x0 = cx | 0;
              const y0 = cy | 0;
              const fx = cx - x0;
              const fy = cy - y0;
              const omx = 1 - fx;
              const omy = 1 - fy;
              const w00 = omx * omy;
              const w10 = fx * omy;
              const w01 = omx * fy;
              const w11 = fx * fy;
              const i00 = y0 * srcStride + x0 * 4;
              const i10 = i00 + 4;
              const i01 = i00 + srcStride;
              const i11 = i01 + 4;

              // Volumetric 3D skin relief: "11" corrugator troughs + medial bunching ridge + nasal-root procerus fold
              let shade = 1.0;
              if (effCorrugator > 0.08 && vertZone > 0.02) {
                const distTo11 = Math.abs(absDx - curRidgePos) / ridgeBandW;
                if (distTo11 < 1) {
                  shade -= 0.16 * effCorrugator * styleRelief * sampleBellLut(LUT_COS_BELL, distTo11) * vertZone;
                }
                if (absDx < curRidgePos) {
                  shade += 0.055 * effCorrugator * styleRelief * (1 - absDx / curRidgePos) * vertZone;
                }
              }
              if (effProcerus > 0.08) {
                const bowDrop = (dx * dx) / Math.max(12, safeHalfX * safeHalfX) * (eyeRadAvgG * 0.08);
                const creaseY = nasalRootY - effProcerus * 0.7 - bowDrop;
                const procSpanX = sampleBellLut(LUT_COS_BELL, Math.min(1, absDx / Math.max(4, safeHalfX * 0.78)));
                const distProc = Math.abs(gy - creaseY) / procBandH;
                if (distProc < 1) {
                  shade -= 0.20 * effProcerus * styleRelief * sampleBellLut(LUT_COS_BELL, distProc) * procSpanX;
                }
                const moundAbove = (creaseY - gy) / Math.max(2, eyeRadAvgG * 0.25);
                if (moundAbove > 0 && moundAbove < 1) {
                  shade += 0.072 * effProcerus * styleRelief * sampleBellLut(LUT_SIN_BELL, moundAbove) * procSpanX;
                }
              }
              if (shade < 0.72) shade = 0.72;
              else if (shade > 1.12) shade = 1.12;

              const ga00 = sourcePixels[i00 + 3];
              const ga10 = sourcePixels[i10 + 3];
              const ga01 = sourcePixels[i01 + 3];
              const ga11 = sourcePixels[i11 + 3];
              let rVal = 0;
              let gVal = 0;
              let bVal = 0;
              let srcAlphaNorm = 1;
              if ((ga00 & ga10 & ga01 & ga11) === 255) {
                rVal =
                  (sourcePixels[i00] * w00 +
                    sourcePixels[i10] * w10 +
                    sourcePixels[i01] * w01 +
                    sourcePixels[i11] * w11) *
                  shade;
                gVal =
                  (sourcePixels[i00 + 1] * w00 +
                    sourcePixels[i10 + 1] * w10 +
                    sourcePixels[i01 + 1] * w01 +
                    sourcePixels[i11 + 1] * w11) *
                  shade;
                bVal =
                  (sourcePixels[i00 + 2] * w00 +
                    sourcePixels[i10 + 2] * w10 +
                    sourcePixels[i01 + 2] * w01 +
                    sourcePixels[i11 + 2] * w11) *
                  shade;
              } else {
                const wga00 = ga00 * w00;
                const wga10 = ga10 * w10;
                const wga01 = ga01 * w01;
                const wga11 = ga11 * w11;
                const srcA = wga00 + wga10 + wga01 + wga11;
                srcAlphaNorm = srcA / 255;
                if (srcA > 0.5) {
                  const scaleShade = shade / srcA;
                  rVal =
                    (sourcePixels[i00] * wga00 +
                      sourcePixels[i10] * wga10 +
                      sourcePixels[i01] * wga01 +
                      sourcePixels[i11] * wga11) *
                    scaleShade;
                  gVal =
                    (sourcePixels[i00 + 1] * wga00 +
                      sourcePixels[i10 + 1] * wga10 +
                      sourcePixels[i01 + 1] * wga01 +
                      sourcePixels[i11 + 1] * wga11) *
                    scaleShade;
                  bVal =
                    (sourcePixels[i00 + 2] * wga00 +
                      sourcePixels[i10 + 2] * wga10 +
                      sourcePixels[i01 + 2] * wga01 +
                      sourcePixels[i11 + 2] * wga11) *
                    scaleShade;
                }
              }

              const alphaOut = Math.round(255 * srcAlphaNorm * Math.min(1, w * 1.95));
              if (alphaOut <= 0) continue;
              const oIdx = (baseRowIdx + lx) * 4;
              gOut[oIdx] = rVal > 255 ? 255 : rVal;
              gOut[oIdx + 1] = gVal > 255 ? 255 : gVal;
              gOut[oIdx + 2] = bVal > 255 ? 255 : bVal;
              gOut[oIdx + 3] = alphaOut;

              if (lx < pxMin) pxMin = lx;
              if (lx > pxMax) pxMax = lx;
              if (ly < pyMin) pyMin = ly;
              if (ly > pyMax) pyMax = ly;
            }
          }

          if (pxMax >= pxMin && pyMax >= pyMin) {
            const dw = pxMax - pxMin + 1;
            const dh = pyMax - pyMin + 1;
            gCtx.putImageData(gImg, 0, 0, pxMin, pyMin, dw, dh);
            gCache.hasPixels = true;
            gCache.drawPxMin = pxMin;
            gCache.drawPyMin = pyMin;
            gCache.drawW = dw;
            gCache.drawH = dh;
          } else {
            gCache.hasPixels = false;
            gCache.drawW = 0;
            gCache.drawH = 0;
          }
          gCache.valid = true;
          gCache.sourcePixelsRef = sourcePixels;
          gCache.roiX = gRoiX;
          gCache.roiY = gRoiY;
          gCache.roiW = gRoiW;
          gCache.roiH = gRoiH;
          gCache.qInMidX = qInMidX;
          gCache.qInMidY = qInMidY;
          gCache.qNasalY = qNasalY;
          gCache.qBrowGap = qBrowGap;
          gCache.qEyeGap = qEyeGap;
          gCache.qEyeR = qEyeRG;
          gCache.qCorrugator = qCorrugator;
          gCache.qProcerus = qProcerus;
          gCache.qTightness = qTightness;
          gCache.mouthStyle = mouthStyle;
          gCache.glassesVer = glassesVerBrow;
        }
      }

      if (gCache.hasPixels && gCache.drawW > 0 && gCache.drawH > 0) {
        ctx.drawImage(
          gCache.canvas,
          gCache.drawPxMin,
          gCache.drawPyMin,
          gCache.drawW,
          gCache.drawH,
          gRoiX + gCache.drawPxMin,
          gRoiY + gCache.drawPyMin,
          gCache.drawW,
          gCache.drawH
        );
      }
    }


    if (maxBrowDrive > 0.004 || hasCustomBrow) {
      const browCouplingScale = Math.max(
        0.25,
        Math.min(2.2, (ocBrow.browLidCoupling ?? browLidCoupling ?? 1.0) * (0.85 + 0.15 * browCfg.deformationSensitivity))
      );
      const archBias = browCfg.archHeight - DEFAULT_EYEBROW_CONFIG.archHeight;
      const warpAndDrawOneBrow = (
        browCache: BrowSpriteCacheEntry,
        isLeft: boolean,
        inNorm: { x: number; y: number },
        pkNorm: { x: number; y: number },
        tlNorm: { x: number; y: number },
        eyeTopPx: { x: number; y: number },
        eyeCenterPx: { x: number; y: number },
        eyeRadiusNorm: number,
        innerDrive: number,
        peakDrive: number,
        tailDrive: number,
        furrowAmt: number,
        closureDrop: number,
        isNativeLid: boolean,
        hiddenLidTopNorm: Point2D,
        splitX: number,
        extraNormPts?: Point2D[]
      ) => {
        const rawInX = (inNorm.x / 1000) * size;
        const bInY = (inNorm.y / 1000) * size;
        const bPkX = (pkNorm.x / 1000) * size;
        const bPkY = (pkNorm.y / 1000) * size;
        const rawTlX = (tlNorm.x / 1000) * size;
        const bTlY = (tlNorm.y / 1000) * size;

        const spanMidX = (rawInX + rawTlX) * 0.5;
        const bInX = spanMidX + (rawInX - spanMidX) * browCfg.lengthScale;
        const bTlX = spanMidX + (rawTlX - spanMidX) * browCfg.lengthScale;

        let browMinX = Math.min(bInX, bPkX, bTlX, rawInX, rawTlX);
        let browMaxX = Math.max(bInX, bPkX, bTlX, rawInX, rawTlX);
        let browMinY = Math.min(bInY, bPkY, bTlY);
        let browMaxY = Math.max(bInY, bPkY, bTlY);
        const extraLen = extraNormPts ? Math.min(6, extraNormPts.length) : 0;
        let qExtraHash = extraLen;
        if (extraNormPts && extraLen > 0) {
          for (let ei = 0; ei < extraLen; ei++) {
            const exX = spanMidX + ((extraNormPts[ei].x / 1000) * size - spanMidX) * browCfg.lengthScale;
            const exY = (extraNormPts[ei].y / 1000) * size;
            if (exX < browMinX) browMinX = exX;
            if (exX > browMaxX) browMaxX = exX;
            if (exY < browMinY) browMinY = exY;
            if (exY > browMaxY) browMaxY = exY;
            qExtraHash = ((qExtraHash * 131 + Math.round(exX * 8)) ^ Math.round(exY * 8)) | 0;
          }
        }
        const browSpan = Math.max(18, browMaxX - browMinX);
        const eyeRadiusPx = Math.max(8, eyeRadiusNorm * size);

        const hiddenLidTopY = (hiddenLidTopNorm.y / 1000) * size;
        const nativeGuardAnchorY = isNativeLid
          ? Math.min(
              eyeTopPx.y - Math.max(4.5, eyeRadiusPx * 0.28),
              hiddenLidTopY - Math.max(3.5, eyeRadiusPx * 0.14)
            )
          : eyeTopPx.y - Math.max(6, eyeRadiusPx * 0.52);
        const browClearance = Math.max(2, nativeGuardAnchorY - browMaxY);
        const effClosureDrop = isNativeLid
          ? closureDrop * Math.min(1, Math.max(0.18, browClearance / Math.max(10, eyeRadiusPx * 0.45)))
          : closureDrop;

        // Combine emotion/manual deformation + user resting shape + eyelid closure follow-down linkage
        const effInnerDrive =
          innerDrive +
          browCfg.verticalOffset -
          browCfg.innerTilt * 0.65 -
          archBias * 0.08 -
          effClosureDrop * 0.85;
        const effPeakDrive =
          peakDrive + browCfg.verticalOffset + archBias * 0.72 - effClosureDrop * 1.08;
        const effTailDrive =
          tailDrive +
          browCfg.verticalOffset +
          browCfg.tailSlope * 0.65 -
          archBias * 0.1 -
          effClosureDrop * 0.96;
        const effFurrowAmt = Math.max(0, Math.min(1.25, furrowAmt + Math.max(0, browCfg.innerTilt) * 0.35));

        const maxShiftPx =
          Math.max(11, Math.min(46, eyeSpan * 0.27)) *
          (0.72 + 0.28 * Math.min(1.6, browCouplingScale));
        const dInnerY = -(effInnerDrive - effFurrowAmt * 0.24) * maxShiftPx;
        const dPeakY = -effPeakDrive * maxShiftPx;
        const dTailY = -effTailDrive * maxShiftPx;
        const inwardSign = isLeft ? 1 : -1;
        const pinchPx = Math.max(0, effFurrowAmt) * Math.min(9.5, browSpan * 0.13);

        // Optionally extend ROI into the supraorbital hood & glabella so eyebrow muscles pull upper-lid skin seamlessly;
        // when subBrowMuscleDeform is off (or in native-lid mode), protect the upper eyelid & double-eyelid crease from brow smear.
        const padX = Math.max(14, browSpan * 0.48);
        const upReach = Math.max(26, browSpan * 0.95);
        const baseTightHalfH = Math.max(
          3.5,
          Math.min(eyeRadiusPx * 0.28, browCfg.thickness * eyeRadiusPx * 0.20)
        );
        const tightBrowHalfH = isNativeLid
          ? Math.min(baseTightHalfH, Math.max(3, browClearance * 0.65))
          : baseTightHalfH;
        const lidGuardY = nativeGuardAnchorY;
        const rawDownY = Math.max(browMaxY + 14, eyeTopPx.y + eyeRadiusPx * 0.16);
        const rawSafeFloorY = Math.min(eyeCenterPx.y - eyeRadiusPx * 0.14, rawDownY);
        // Hard lid-overlay guard for EVERY mode: renderEyeStage draws the
        // synthetic periocular cover/eye after this stage from its own skin
        // model, so letting the brow warp reach into the upper-lid zone made
        // blink + furrow seams. Keep brow-warped skin above the lid overlay;
        // brow-to-eyelid linkage still moves the eye mask itself in eyeStage.
        const overlayGuardY = eyeTopPx.y - Math.max(6, eyeRadiusPx * 0.52);
        const safeFloorY = isNativeLid
          ? Math.max(browMaxY + 3, Math.min(rawSafeFloorY, eyeTopPx.y - 2.5, hiddenLidTopY - 1.5))
          : Math.max(browMaxY + 4, Math.min(rawSafeFloorY, overlayGuardY));

        const clampBrowShiftY = (origY: number, rawDy: number): number => {
          const maxUp = -upReach * 0.52;
          const colGuard = Math.max(origY + 2.5, lidGuardY);
          const availDown = subBrowMuscleDeform
            ? Math.max(isNativeLid ? 1.5 : 4, safeFloorY - origY - 2.5)
            : Math.max(0, (colGuard - origY) * 0.64);
          return Math.max(maxUp, Math.min(availDown, rawDy));
        };
        const effDInnerY = clampBrowShiftY(bInY, dInnerY);
        const effDPeakY = clampBrowShiftY(bPkY, dPeakY);
        const effDTailY = clampBrowShiftY(bTlY, dTailY);
        let targetMinY = Math.min(bInY + effDInnerY, bPkY + effDPeakY, bTlY + effDTailY);
        let targetMaxY = Math.max(bInY + effDInnerY, bPkY + effDPeakY, bTlY + effDTailY);
        if (extraLen > 0) {
          const maxD = Math.max(effDInnerY, effDPeakY, effDTailY);
          const minD = Math.min(effDInnerY, effDPeakY, effDTailY);
          targetMinY = Math.min(targetMinY, browMinY + minD);
          targetMaxY = Math.max(targetMaxY, browMaxY + maxD);
        }

        const hasStylizedOverlay =
          browCfg.overlayMode === 'blend' || browCfg.overlayMode === 'draw';
        const needSkinWarp =
          browCfg.overlayMode === 'draw' ||
          Math.abs(effDInnerY) > 0.08 ||
          Math.abs(effDPeakY) > 0.08 ||
          Math.abs(effDTailY) > 0.08 ||
          pinchPx > 0.08 ||
          Math.abs(browCfg.lengthScale - 1.0) > 0.01;
        if (showMeshDeformOverlay) {
          const mb = isLeft ? _meshBrowLeft : _meshBrowRight;
          mb.active = true;
          mb.bInX = bInX;
          mb.bInY = bInY;
          mb.bPkX = bPkX;
          mb.bPkY = bPkY;
          mb.bTlX = bTlX;
          mb.bTlY = bTlY;
          mb.effDInnerY = effDInnerY;
          mb.effDPeakY = effDPeakY;
          mb.effDTailY = effDTailY;
          mb.inwardSign = inwardSign;
          mb.pinchPx = pinchPx;
          mb.lidGuardY = lidGuardY;
          mb.safeFloorY = safeFloorY;
          mb.eyeRadiusPx = eyeRadiusPx;
          mb.sortedCount = 0;
          if (extraNormPts && extraLen > 0) {
            const cDxM = bTlX - bInX;
            const cDyM = bTlY - bInY;
            const cSpanM = Math.max(4, Math.hypot(cDxM, cDyM));
            const uxM = cDxM / cSpanM;
            const uyM = cDyM / cSpanM;
            const pushM = (kx: number, ky: number, rawDy: number) => {
              if (mb.sortedCount >= 12) return;
              const proj = (kx - bInX) * uxM + (ky - bInY) * uyM;
              let ins = mb.sortedCount;
              while (ins > 0 && mb.sortProj[ins - 1] > proj) {
                mb.sortX[ins] = mb.sortX[ins - 1];
                mb.sortY[ins] = mb.sortY[ins - 1];
                mb.sortDy[ins] = mb.sortDy[ins - 1];
                mb.sortProj[ins] = mb.sortProj[ins - 1];
                ins--;
              }
              mb.sortX[ins] = kx;
              mb.sortY[ins] = ky;
              mb.sortDy[ins] = clampBrowShiftY(ky, rawDy);
              mb.sortProj[ins] = proj;
              mb.sortedCount++;
            };
            pushM(bInX, bInY, dInnerY);
            pushM(bPkX, bPkY, dPeakY);
            pushM(bTlX, bTlY, dTailY);
            for (let ei = 0; ei < extraLen; ei++) {
              const exX = spanMidX + ((extraNormPts[ei].x / 1000) * size - spanMidX) * browCfg.lengthScale;
              const exY = (extraNormPts[ei].y / 1000) * size;
              const exT = Math.max(0, Math.min(1, ((exX - bInX) * uxM + (exY - bInY) * uyM) / cSpanM));
              const exRawDy =
                exT <= 0.5
                  ? dInnerY + (dPeakY - dInnerY) * (exT * 2)
                  : dPeakY + (dTailY - dPeakY) * ((exT - 0.5) * 2);
              pushM(exX, exY, exRawDy);
            }
          }
        }
        if (!needSkinWarp && !hasStylizedOverlay) return;

        const warpMaxFloorY = subBrowMuscleDeform
          ? Math.max(browMaxY + (isNativeLid ? 4 : 10), targetMaxY + (isNativeLid ? 3 : 6), safeFloorY)
          : Math.min(
              Math.max(browMaxY + 2, lidGuardY),
              Math.max(browMaxY, targetMaxY) + tightBrowHalfH
            );
        const stylizedFloorY = hasStylizedOverlay
          ? targetMaxY + Math.max(4, eyeRadiusPx * 0.36 * Math.max(0.8, browCfg.thickness))
          : browMaxY;
        const roiX = Math.max(0, Math.floor(browMinX - padX));
        const roiRight = Math.min(width, Math.ceil(browMaxX + padX));
        const roiY = Math.max(0, Math.floor(Math.min(browMinY, targetMinY) - upReach));
        const roiBottom = Math.min(
          height,
          Math.ceil(Math.max(warpMaxFloorY + 2, stylizedFloorY + 2))
        );
        const roiW = roiRight - roiX;
        const roiH = roiBottom - roiY;
        if (roiW < 6 || roiH < 6) return;

        const qInX = Math.round(bInX * 8);
        const qInY = Math.round(bInY * 8);
        const qPkX = Math.round(bPkX * 8);
        const qPkY = Math.round(bPkY * 8);
        const qTlX = Math.round(bTlX * 8);
        const qTlY = Math.round(bTlY * 8);
        const qSplitX = Math.round(splitX * 8);
        const qDInnerY = Math.round(effDInnerY * 12);
        const qDPeakY = Math.round(effDPeakY * 12);
        const qDTailY = Math.round(effDTailY * 12);
        const qPinchPx = Math.round(pinchPx * 12);
        const qFurrow = Math.round(effFurrowAmt * 40);
        const qEyeR = Math.round(eyeRadiusPx * 4);
        const qEyeTopY = Math.round(eyeTopPx.y * 4);
        const qHidTopY = isNativeLid ? Math.round(hiddenLidTopY * 4) : -1;
        const qBrowThick = Math.round(browCfg.thickness * 100);
        const qBrowOpac = hasStylizedOverlay ? Math.round(browCfg.opacity * 100) : 0;
        const browColKey = hasStylizedOverlay ? browCfg.color : '';

        const browCacheHit =
          browCache.valid &&
          browCache.ctx !== null &&
          browCache.sourcePixelsRef === sourcePixels &&
          browCache.roiX === roiX &&
          browCache.roiY === roiY &&
          browCache.roiW === roiW &&
          browCache.roiH === roiH &&
          browCache.qInX === qInX &&
          browCache.qInY === qInY &&
          browCache.qPkX === qPkX &&
          browCache.qPkY === qPkY &&
          browCache.qTlX === qTlX &&
          browCache.qTlY === qTlY &&
          browCache.qSplitX === qSplitX &&
          browCache.qExtraHash === qExtraHash &&
          browCache.qDInnerY === qDInnerY &&
          browCache.qDPeakY === qDPeakY &&
          browCache.qDTailY === qDTailY &&
          browCache.qPinchPx === qPinchPx &&
          browCache.qFurrow === qFurrow &&
          browCache.qEyeR === qEyeR &&
          browCache.qEyeTopY === qEyeTopY &&
          browCache.glassesVer === glassesVerBrow &&
          browCache.overlayMode === browCfg.overlayMode &&
          browCache.browStyle === browCfg.style &&
          browCache.browColor === browColKey &&
          browCache.qBrowThick === qBrowThick &&
          browCache.qBrowOpac === qBrowOpac &&
          browCache.subBrowMuscleDeform === subBrowMuscleDeform &&
          browCache.isNativeLid === isNativeLid &&
          browCache.qHidTopY === qHidTopY;

        if (!browCacheHit) {
          if (!ensureBrowRoiBuffers(browCache, roiW, roiH) || !browCache.ctx || !browCache.imageData || !browCache.u32) {
            return;
          }
          const browCtx = browCache.ctx;
          const browImageData = browCache.imageData;
          const browImageU32 = browCache.u32;

          let pxMin = roiW;
          let pxMax = -1;
          let pyMin = roiH;
          let pyMax = -1;

          browCtx.clearRect(0, 0, roiW, roiH);

          // Pre-bake smooth Catmull-Rom eyebrow ridge & displacement LUT when extra anchors exist (zero per-pixel cost)
          const hasExtras = extraLen > 0;
          let sortedCount = 0;
          if (hasExtras) {
            const cDx = bTlX - bInX;
            const cDy = bTlY - bInY;
            const cSpan = Math.max(4, Math.hypot(cDx, cDy));
            const ux = cDx / cSpan;
            const uy = cDy / cSpan;
            const pushBrowKnot = (kx: number, ky: number, rawDy: number) => {
              if (sortedCount >= BROW_SPLINE_MAX_CTRL) return;
              const proj = (kx - bInX) * ux + (ky - bInY) * uy;
              let ins = sortedCount;
              while (ins > 0 && _browSortProj[ins - 1] > proj) {
                _browSortX[ins] = _browSortX[ins - 1];
                _browSortY[ins] = _browSortY[ins - 1];
                _browSortDy[ins] = _browSortDy[ins - 1];
                _browSortProj[ins] = _browSortProj[ins - 1];
                ins--;
              }
              _browSortX[ins] = kx;
              _browSortY[ins] = ky;
              _browSortDy[ins] = clampBrowShiftY(ky, rawDy);
              _browSortProj[ins] = proj;
              sortedCount++;
            };
            pushBrowKnot(bInX, bInY, dInnerY);
            pushBrowKnot(bPkX, bPkY, dPeakY);
            pushBrowKnot(bTlX, bTlY, dTailY);
            for (let ei = 0; ei < extraLen; ei++) {
              const exX =
                spanMidX + ((extraNormPts![ei].x / 1000) * size - spanMidX) * browCfg.lengthScale;
              const exY = (extraNormPts![ei].y / 1000) * size;
              const exT = Math.max(0, Math.min(1, ((exX - bInX) * ux + (exY - bInY) * uy) / cSpan));
              const exRawDy =
                exT <= 0.5
                  ? dInnerY + (dPeakY - dInnerY) * (exT * 2)
                  : dPeakY + (dTailY - dPeakY) * ((exT - 0.5) * 2);
              pushBrowKnot(exX, exY, exRawDy);
            }
            evalCatmullRomChainZeroAlloc(
              _browSortX,
              _browSortY,
              sortedCount,
              _browSplineDummyX,
              _browSplineOrigY,
              BROW_LUT_SEGMENTS + 1
            );
            evalCatmullRomChainZeroAlloc(
              _browSortX,
              _browSortDy,
              sortedCount,
              _browSplineDummyX,
              _browSplineDispY,
              BROW_LUT_SEGMENTS + 1
            );
          }

          if (needSkinWarp) {
            let eraseSkinR = 0;
            let eraseSkinG = 0;
            let eraseSkinB = 0;
            const isDrawMode = browCfg.overlayMode === 'draw';
            if (isDrawMode) {
              const sYAbove = Math.max(1, Math.min(height - 2, Math.round(browMinY - eyeRadiusPx * 0.42)));
              const maxBelowProbe = subBrowMuscleDeform
                ? safeFloorY - 2
                : Math.min(lidGuardY - 1, browMaxY + tightBrowHalfH * 1.15);
              const sYBelow = Math.max(1, Math.min(height - 2, Math.round(maxBelowProbe)));
              const useBelowProbe = sYBelow > browMaxY + 1;
              let accR = 0;
              let accG = 0;
              let accB = 0;
              let accCnt = 0;
              for (let k = 0; k < 3; k++) {
                const sx = Math.max(
                  1,
                  Math.min(width - 2, Math.round(browMinX + browSpan * (0.2 + k * 0.3)))
                );
                const offA = (sYAbove * width + sx) * 4;
                const offB = (sYBelow * width + sx) * 4;
                const aAlphaOk = sourcePixels[offA + 3] >= 140;
                const bAlphaOk = useBelowProbe && sourcePixels[offB + 3] >= 140;
                if (aAlphaOk && bAlphaOk) {
                  accR += sourcePixels[offA] * 0.68 + sourcePixels[offB] * 0.32;
                  accG += sourcePixels[offA + 1] * 0.68 + sourcePixels[offB + 1] * 0.32;
                  accB += sourcePixels[offA + 2] * 0.68 + sourcePixels[offB + 2] * 0.32;
                  accCnt++;
                } else if (aAlphaOk) {
                  accR += sourcePixels[offA];
                  accG += sourcePixels[offA + 1];
                  accB += sourcePixels[offA + 2];
                  accCnt++;
                } else if (bAlphaOk) {
                  accR += sourcePixels[offB];
                  accG += sourcePixels[offB + 1];
                  accB += sourcePixels[offB + 2];
                  accCnt++;
                }
              }
              if (accCnt > 0) {
                eraseSkinR = accR / accCnt;
                eraseSkinG = accG / accCnt;
                eraseSkinB = accB / accCnt;
              }
            }

            const out = browImageData.data;
            browImageU32.fill(0);
            const srcMaxX = width - 1.001;
            const srcMaxY = height - 1.001;
            const srcStride = width * 4;
            const eraseHalfBand = subBrowMuscleDeform
              ? Math.max(4.5, eyeRadiusPx * 0.36)
              : Math.min(tightBrowHalfH * 0.95, Math.max(3.5, eyeRadiusPx * 0.22));
            const spanInToTl = Math.abs(bTlX - bInX);
            const invSpanInToTl = spanInToTl > 2 ? 1 / spanInToTl : 0;
            const invPadX = 1 / padX;
            const invUpReach = 1 / upReach;
            const gLutB = glassesProtectBrow ? glassesProtectBrow.lut : null;
            const gMinXB = glassesProtectBrow ? glassesProtectBrow.minX : 0;
            const gMaxXB = glassesProtectBrow ? glassesProtectBrow.maxX : -1;
            const gMinYB = glassesProtectBrow ? glassesProtectBrow.minY : 0;
            const gMaxYB = glassesProtectBrow ? glassesProtectBrow.maxY : -1;

            for (let ly = 0; ly < roiH; ly++) {
              const gy = roiY + ly;
              const baseRowIdx = ly * roiW;
              const rowGlassesOff = gLutB !== null && gy >= gMinYB && gy <= gMaxYB ? gy * width : -1;
              for (let lx = 0; lx < roiW; lx++) {
                const gx = roiX + lx;
                if (rowGlassesOff >= 0 && gx >= gMinXB && gx <= gMaxXB && gLutB![rowGlassesOff + gx] !== 0) {
                  continue;
                }
                const rawT = invSpanInToTl > 0 ? Math.abs(gx - bInX) * invSpanInToTl : 0.5;
                const t01 = rawT < 0 ? 0 : rawT > 1 ? 1 : rawT;

                let ridgeY: number;
                let dispY: number;
                if (hasExtras) {
                  const lf = t01 * BROW_LUT_SEGMENTS;
                  const li0 = lf >= BROW_LUT_SEGMENTS ? BROW_LUT_SEGMENTS - 1 : Math.floor(lf);
                  const lfrac = lf - li0;
                  ridgeY = _browSplineOrigY[li0] + (_browSplineOrigY[li0 + 1] - _browSplineOrigY[li0]) * lfrac;
                  dispY = _browSplineDispY[li0] + (_browSplineDispY[li0 + 1] - _browSplineDispY[li0]) * lfrac;
                } else if (t01 <= 0.5) {
                  const u = t01 * 2;
                  const s = u * u * (3 - 2 * u);
                  ridgeY = bInY + (bPkY - bInY) * s;
                  dispY = effDInnerY + (effDPeakY - effDInnerY) * s;
                } else {
                  const u = (t01 - 0.5) * 2;
                  const s = u * u * (3 - 2 * u);
                  ridgeY = bPkY + (bTlY - bPkY) * s;
                  dispY = effDPeakY + (effDTailY - effDPeakY) * s;
                }

                let wX = 1;
                if (gx < browMinX) {
                  wX = sampleBellLut(LUT_COS_BELL, (browMinX - gx) * invPadX);
                } else if (gx > browMaxX) {
                  wX = sampleBellLut(LUT_COS_BELL, (gx - browMaxX) * invPadX);
                }
                // Partition the two brow passes at the midline between the
                // inner brow anchors. Each fades to zero there, so left/right
                // warps never overwrite each other (or the glabella pass) in
                // the centre — the old overlapping pads produced ghosted /
                // torn inner-brow skin when frowning.
                if (isLeft) {
                  if (splitX > browMaxX) {
                    if (gx >= splitX) continue;
                    wX *= 1 - smoothstep(browMaxX, splitX, gx);
                  }
                } else if (splitX < browMinX) {
                  if (gx <= splitX) continue;
                  wX *= smoothstep(splitX, browMinX, gx);
                }
                if (wX <= 0.005) continue;

                const colGuardY = Math.max(ridgeY + 2.5, lidGuardY);
                const targetRidgeY = Math.min(colGuardY - 2.0, ridgeY + dispY);
                const effDispY = targetRidgeY - ridgeY;
                const upLiftSpread = effDispY < 0 ? Math.max(tightBrowHalfH * 1.45, Math.min(eyeRadiusPx * 0.32, Math.abs(effDispY) * 1.15)) : tightBrowHalfH;
                const lowerFloorY = subBrowMuscleDeform
                  ? Math.max(targetRidgeY + 4, safeFloorY)
                  : Math.max(
                      targetRidgeY + 2.5,
                      Math.min(colGuardY, Math.max(ridgeY, targetRidgeY) + upLiftSpread)
                    );

                let wY: number;
                let syRaw: number;
                let isSupraorbital = 0;
                if (gy <= targetRidgeY) {
                  const upDist = targetRidgeY - gy;
                  wY = sampleBellLut(LUT_COS_BELL, upDist * invUpReach);
                  syRaw = gy - effDispY * wY;
                } else {
                  const downSpan = Math.max(2.5, lowerFloorY - targetRidgeY);
                  const dNorm = (gy - targetRidgeY) / downSpan;
                  if (dNorm >= 1) continue;
                  wY = sampleBellLut(LUT_COS_BELL, dNorm);
                  const srcDownSpan = Math.max(0.5, lowerFloorY - ridgeY);
                  if (effDispY < 0 && downSpan >= 1.72 * -effDispY) {
                    // C1 continuous cosine-bell transition when lifting the brow cleanly
                    syRaw = gy - effDispY * wY;
                  } else {
                    // Monotonic C1 Hermite transition matching upper slope near targetRidgeY to prevent horizontal tear seams
                    const ratio = srcDownSpan / downSpan;
                    const m0 = Math.max(0.45, Math.min(1.65, 1.0 / Math.max(0.52, ratio)));
                    const m1 = Math.max(0.45, Math.min(1.35, 1.0 / Math.max(0.74, ratio)));
                    const t2 = dNorm * dNorm;
                    const t3 = t2 * dNorm;
                    const hNorm = (t3 - 2 * t2 + dNorm) * m0 + (-2 * t3 + 3 * t2) + (t3 - t2) * m1;
                    syRaw = ridgeY + srcDownSpan * hNorm;
                  }
                  isSupraorbital = subBrowMuscleDeform ? 1 - dNorm * 0.35 : 0;
                }
                if (wY <= 0.005) continue;

                const w = wX * wY;
                const innerWeight = (1 - Math.min(1, t01 * 1.4)) * w;
                const finalDx = inwardSign * pinchPx * innerWeight;
                const sy = gy + (syRaw - gy) * wX;
                if (!isDrawMode && Math.abs(sy - gy) < 0.06 && Math.abs(finalDx) < 0.06) continue;

                const sx = gx - finalDx;
                const cx = sx < 0 ? 0 : sx > srcMaxX ? srcMaxX : sx;
                const cy = sy < 0 ? 0 : sy > srcMaxY ? srcMaxY : sy;
                const x0 = cx | 0;
                const y0 = cy | 0;
                const fx = cx - x0;
                const fy = cy - y0;
                const omx = 1 - fx;
                const omy = 1 - fy;
                const w00 = omx * omy;
                const w10 = fx * omy;
                const w01 = omx * fy;
                const w11 = fx * fy;
                const i00 = y0 * srcStride + x0 * 4;
                const i10 = i00 + 4;
                const i01 = i00 + srcStride;
                const i11 = i01 + 4;

                let shade = 1;
                if (subBrowMuscleDeform && effFurrowAmt > 0.12 && effDispY > 0.4) {
                  const hoodShadow =
                    effFurrowAmt *
                    (innerWeight * 0.14 + isSupraorbital * w * 0.1);
                  shade = Math.max(0.8, 1 - hoodShadow);
                } else if (subBrowMuscleDeform && effDispY < -1.5 && isSupraorbital > 0.1) {
                  shade = Math.min(1.06, 1 + Math.min(1, -effDispY / maxShiftPx) * isSupraorbital * w * 0.05);
                }

                const ba00 = sourcePixels[i00 + 3];
                const ba10 = sourcePixels[i10 + 3];
                const ba01 = sourcePixels[i01 + 3];
                const ba11 = sourcePixels[i11 + 3];
                let rVal = 0;
                let gVal = 0;
                let bVal = 0;
                let srcAlphaNorm = 1;
                if ((ba00 & ba10 & ba01 & ba11) === 255) {
                  rVal =
                    (sourcePixels[i00] * w00 +
                      sourcePixels[i10] * w10 +
                      sourcePixels[i01] * w01 +
                      sourcePixels[i11] * w11) *
                    shade;
                  gVal =
                    (sourcePixels[i00 + 1] * w00 +
                      sourcePixels[i10 + 1] * w10 +
                      sourcePixels[i01 + 1] * w01 +
                      sourcePixels[i11 + 1] * w11) *
                    shade;
                  bVal =
                    (sourcePixels[i00 + 2] * w00 +
                      sourcePixels[i10 + 2] * w10 +
                      sourcePixels[i01 + 2] * w01 +
                      sourcePixels[i11 + 2] * w11) *
                    shade;
                } else {
                  const wba00 = ba00 * w00;
                  const wba10 = ba10 * w10;
                  const wba01 = ba01 * w01;
                  const wba11 = ba11 * w11;
                  const srcA = wba00 + wba10 + wba01 + wba11;
                  srcAlphaNorm = srcA / 255;
                  if (srcA > 0.5) {
                    const scaleShade = shade / srcA;
                    rVal =
                      (sourcePixels[i00] * wba00 +
                        sourcePixels[i10] * wba10 +
                        sourcePixels[i01] * wba01 +
                        sourcePixels[i11] * wba11) *
                      scaleShade;
                    gVal =
                      (sourcePixels[i00 + 1] * wba00 +
                        sourcePixels[i10 + 1] * wba10 +
                        sourcePixels[i01 + 1] * wba01 +
                        sourcePixels[i11 + 1] * wba11) *
                      scaleShade;
                    bVal =
                      (sourcePixels[i00 + 2] * wba00 +
                        sourcePixels[i10 + 2] * wba10 +
                        sourcePixels[i01 + 2] * wba01 +
                        sourcePixels[i11 + 2] * wba11) *
                      scaleShade;
                  }
                }

                if (isDrawMode) {
                  const ridgeDist = Math.min(Math.abs(sy - ridgeY), Math.abs(gy - ridgeY)) / eraseHalfBand;
                  if (ridgeDist < 1) {
                    const eBell = sampleBellLut(LUT_COS_BELL, ridgeDist) * wX * 0.92;
                    const invBell = 1 - eBell;
                    rVal = rVal * invBell + eraseSkinR * shade * eBell;
                    gVal = gVal * invBell + eraseSkinG * shade * eBell;
                    bVal = bVal * invBell + eraseSkinB * shade * eBell;
                  }
                }

                const idx = (baseRowIdx + lx) * 4;
                out[idx] = rVal > 255 ? 255 : rVal;
                out[idx + 1] = gVal > 255 ? 255 : gVal;
                out[idx + 2] = bVal > 255 ? 255 : bVal;
                const alphaRamp = w >= 0.48 ? 1 : smoothstep(0, 0.48, w);
                out[idx + 3] = Math.round(255 * srcAlphaNorm * alphaRamp);

                if (lx < pxMin) pxMin = lx;
                if (lx > pxMax) pxMax = lx;
                if (ly < pyMin) pyMin = ly;
                if (ly > pyMax) pyMax = ly;
              }
            }

            if (pxMax >= pxMin && pyMax >= pyMin) {
              const dw = pxMax - pxMin + 1;
              const dh = pyMax - pyMin + 1;
              browCtx.putImageData(browImageData, 0, 0, pxMin, pyMin, dw, dh);
            }
          }

          if (hasStylizedOverlay) {
            if (hasExtras && sortedCount >= 3) {
              const pEnd = _browSortProj[sortedCount - 1] || 1;
              for (let si = 0; si < sortedCount; si++) {
                const frac = Math.max(0, Math.min(1, _browSortProj[si] / pEnd));
                _browTargetX[si] = _browSortX[si] + inwardSign * pinchPx * (1 - frac) - roiX;
                _browTargetY[si] = _browSortY[si] + _browSortDy[si] - roiY;
              }
              evalCatmullRomChainZeroAlloc(
                _browTargetX,
                _browTargetY,
                sortedCount,
                _browDrawX,
                _browDrawY,
                BROW_SEGMENTS + 1
              );
            }
            drawStylizedEyebrow(
              browCtx,
              isLeft,
              bInX + inwardSign * pinchPx - roiX,
              bInY + effDInnerY - roiY,
              bPkX + inwardSign * pinchPx * 0.35 - roiX,
              bPkY + effDPeakY - roiY,
              bTlX - roiX,
              bTlY + effDTailY - roiY,
              eyeRadiusPx,
              browCfg,
              effFurrowAmt,
              hasExtras && sortedCount >= 3
            );
            pxMin = 0;
            pyMin = 0;
            pxMax = roiW - 1;
            pyMax = roiH - 1;
          }

          browCache.valid = true;
          browCache.sourcePixelsRef = sourcePixels;
          browCache.roiX = roiX;
          browCache.roiY = roiY;
          browCache.roiW = roiW;
          browCache.roiH = roiH;
          browCache.qInX = qInX;
          browCache.qInY = qInY;
          browCache.qPkX = qPkX;
          browCache.qPkY = qPkY;
          browCache.qTlX = qTlX;
          browCache.qTlY = qTlY;
          browCache.qSplitX = qSplitX;
          browCache.qExtraHash = qExtraHash;
          browCache.qDInnerY = qDInnerY;
          browCache.qDPeakY = qDPeakY;
          browCache.qDTailY = qDTailY;
          browCache.qPinchPx = qPinchPx;
          browCache.qFurrow = qFurrow;
          browCache.qEyeR = qEyeR;
          browCache.qEyeTopY = qEyeTopY;
          browCache.glassesVer = glassesVerBrow;
          browCache.overlayMode = browCfg.overlayMode;
          browCache.browStyle = browCfg.style;
          browCache.browColor = browColKey;
          browCache.qBrowThick = qBrowThick;
          browCache.qBrowOpac = qBrowOpac;
          browCache.subBrowMuscleDeform = subBrowMuscleDeform;
          browCache.isNativeLid = isNativeLid;
          browCache.qHidTopY = qHidTopY;
          if (pxMax >= pxMin && pyMax >= pyMin) {
            browCache.hasPixels = true;
            browCache.drawPxMin = pxMin;
            browCache.drawPyMin = pyMin;
            browCache.drawW = pxMax - pxMin + 1;
            browCache.drawH = pyMax - pyMin + 1;
          } else {
            browCache.hasPixels = false;
            browCache.drawW = 0;
            browCache.drawH = 0;
          }
        }

        if (browCache.hasPixels && browCache.drawW > 0 && browCache.drawH > 0) {
          ctx.drawImage(
            browCache.canvas,
            browCache.drawPxMin,
            browCache.drawPyMin,
            browCache.drawW,
            browCache.drawH,
            roiX + browCache.drawPxMin,
            roiY + browCache.drawPyMin,
            browCache.drawW,
            browCache.drawH
          );
        }
      };

      const flm = cg.fullLm;
      const browSplitX =
        ((flm.leftBrowInner.x + flm.rightBrowInner.x) * 0.5 * size) / 1000;
      warpAndDrawOneBrow(
        leftBrowSpriteCache,
        true,
        flm.leftBrowInner,
        flm.leftBrowPeak,
        flm.leftBrowTail,
        leTop,
        le,
        getEyeNormalizedRadius(landmarks, 'left'),
        ocBrow.innerBrowLeft,
        ocBrow.browPeakLeft,
        ocBrow.browTailLeft,
        ocBrow.browFurrow,
        closureDropL,
        leftCfgBrow.eyeRenderMode === 'native-lid',
        flm.leftHiddenLid,
        browSplitX,
        flm.leftBrowExtra
      );
      warpAndDrawOneBrow(
        rightBrowSpriteCache,
        false,
        flm.rightBrowInner,
        flm.rightBrowPeak,
        flm.rightBrowTail,
        reTop,
        re,
        getEyeNormalizedRadius(landmarks, 'right'),
        ocBrow.innerBrowRight,
        ocBrow.browPeakRight,
        ocBrow.browTailRight,
        ocBrow.browFurrow,
        closureDropR,
        rightCfgBrow.eyeRenderMode === 'native-lid',
        flm.rightHiddenLid,
        browSplitX,
        flm.rightBrowExtra
      );
    }

    // 2d. Optional Emotion-Driven Forehead & Glabella Wrinkles / Creases (Cached Sprite, Alpha & Glasses Protected)
    if (foreheadWrinklesEnabled) {
      const wrinkleStrength = Math.max(0.2, Math.min(2.0, browCfg.foreheadWrinkleIntensity ?? 1.0));
      const rawForehead = Math.max(0, ocBrow.foreheadCrease ?? 0) * wrinkleStrength;
      const rawGlabella = Math.max(0, ocBrow.glabellaCrease ?? 0) * wrinkleStrength;
      // When the anatomical glabella warp is active it already shades the
      // corrugator "11" troughs / procerus fold on the WARPed skin. Drawing the
      // old fixed-coordinate glabella overlay on top of that warped skin makes
      // the creases sit off the compressed surface (reads as torn/re-doubled
      // lines), so only the forehead transverse folds remain as an overlay.
      const hideLowerGlabella = glabellaActive ? 1 : 0;
      if (rawForehead >= 0.08 || (rawGlabella >= 0.10 && !hideLowerGlabella)) {
        const flmW = cg.fullLm;
        const lInX = (flmW.leftBrowInner.x / 1000) * size;
        const lInY = (flmW.leftBrowInner.y / 1000) * size;
        const lPkX = (flmW.leftBrowPeak.x / 1000) * size;
        const lPkY = (flmW.leftBrowPeak.y / 1000) * size;
        const rInX = (flmW.rightBrowInner.x / 1000) * size;
        const rInY = (flmW.rightBrowInner.y / 1000) * size;
        const rPkX = (flmW.rightBrowPeak.x / 1000) * size;
        const rPkY = (flmW.rightBrowPeak.y / 1000) * size;

        const eyeRadAvg =
          (getEyeNormalizedRadius(landmarks, 'left') + getEyeNormalizedRadius(landmarks, 'right')) *
          0.5 *
          size;
        const browShiftScale = Math.max(10, Math.min(44, eyeSpan * 0.25));
        const liftL = (ocBrow.browPeakLeft + browCfg.verticalOffset - closureDropL * 0.85) * browShiftScale;
        const liftR = (ocBrow.browPeakRight + browCfg.verticalOffset - closureDropR * 0.85) * browShiftScale;
        const asymPx = liftL - liftR;

        const inMidX = (lInX + rInX) * 0.5;
        const inMidY = (lInY + rInY) * 0.5;
        const browBridgeGap = Math.max(eyeRadAvg * 0.45, Math.abs(rInX - lInX));
        const foreheadSpanW = Math.max(eyeSpan * 1.12, Math.abs(rPkX - lPkX) * 1.24);

        const roiW = Math.max(32, Math.ceil(foreheadSpanW + eyeRadAvg * 1.1));
        const roiX = Math.max(0, Math.floor(inMidX - roiW * 0.5));
        const roiRight = Math.min(width, roiX + roiW);
        const effRoiW = Math.max(8, roiRight - roiX);
        const roiY = Math.max(
          0,
          Math.floor(Math.min(lPkY - liftL, rPkY - liftR, inMidY) - eyeRadAvg * 2.25)
        );
        const roiBottom = Math.min(
          height,
          Math.ceil(Math.max(lInY, rInY) + eyeRadAvg * 0.72)
        );
        const effRoiH = Math.max(8, roiBottom - roiY);

        const qForehead = Math.round(rawForehead * 40);
        const qGlabella = Math.round(rawGlabella * 40);
        const qAsym = Math.round(asymPx * 4);
        const qLiftL = Math.round(liftL * 4);
        const qLiftR = Math.round(liftR * 4);
        const qEyeR = Math.round(eyeRadAvg * 4);

        const fCache = foreheadWrinkleCache;
        const fCacheHit =
          fCache.valid &&
          fCache.ctx !== null &&
          fCache.sourcePixelsRef === sourcePixels &&
          fCache.roiX === roiX &&
          fCache.roiY === roiY &&
          fCache.roiW === effRoiW &&
          fCache.roiH === effRoiH &&
          fCache.qForehead === qForehead &&
          fCache.qGlabella === qGlabella &&
          fCache.qAsym === qAsym &&
          fCache.qLiftL === qLiftL &&
          fCache.qLiftR === qLiftR &&
          fCache.qEyeR === qEyeR &&
          fCache.qHideGlabella === hideLowerGlabella &&
          fCache.glassesVer === glassesVerBrow;

        if (!fCacheHit) {
          if (fCache.canvas.width !== effRoiW || fCache.canvas.height !== effRoiH) {
            fCache.canvas.width = effRoiW;
            fCache.canvas.height = effRoiH;
            fCache.ctx = fCache.canvas.getContext('2d', { willReadFrequently: true });
          } else if (!fCache.ctx) {
            fCache.ctx = fCache.canvas.getContext('2d', { willReadFrequently: true });
          }
          const fCtx = fCache.ctx;
          if (fCtx) {
            fCtx.clearRect(0, 0, effRoiW, effRoiH);

            // Sample skin tone & alpha across upper forehead so wrinkles adapt to skin tone and never float on transparent BG
            let sR = 0;
            let sG = 0;
            let sB = 0;
            let sA = 0;
            let sCnt = 0;
            const sampleY = Math.max(1, Math.min(height - 2, Math.round(inMidY - eyeRadAvg * 0.78)));
            for (let k = -2; k <= 2; k++) {
              const sx = Math.max(1, Math.min(width - 2, Math.round(inMidX + k * browBridgeGap * 0.28)));
              const sIdx = (sampleY * width + sx) * 4;
              const pa = sourcePixels[sIdx + 3];
              sA += pa;
              if (pa > 64) {
                sR += sourcePixels[sIdx];
                sG += sourcePixels[sIdx + 1];
                sB += sourcePixels[sIdx + 2];
                sCnt++;
              }
            }

            const avgAlphaNorm = sA / (5 * 255);
            if (sCnt >= 2 && avgAlphaNorm >= 0.35) {
              const skinR = sR / sCnt;
              const skinG = sG / sCnt;
              const skinB = sB / sCnt;
              const crR = Math.round(Math.max(18, skinR * 0.56 - 10));
              const crG = Math.round(Math.max(12, skinG * 0.45 - 12));
              const crB = Math.round(Math.max(12, skinB * 0.43 - 10));
              const hiR = Math.round(Math.min(255, skinR * 1.09 + 10));
              const hiG = Math.round(Math.min(255, skinG * 1.07 + 8));
              const hiB = Math.round(Math.min(255, skinB * 1.05 + 6));

              const lxMid = inMidX - roiX;
              const drawSkinFoldCurve = (
                x0: number,
                y0: number,
                c1x: number,
                c1y: number,
                c2x: number,
                c2y: number,
                x1: number,
                y1: number,
                alpha: number,
                lineW: number
              ) => {
                if (alpha <= 0.015) return;
                const grad = fCtx.createLinearGradient(x0, y0, x1, y1);
                grad.addColorStop(0, `rgba(${crR}, ${crG}, ${crB}, 0)`);
                grad.addColorStop(0.22, `rgba(${crR}, ${crG}, ${crB}, ${(alpha * 0.85).toFixed(3)})`);
                grad.addColorStop(0.5, `rgba(${crR}, ${crG}, ${crB}, ${alpha.toFixed(3)})`);
                grad.addColorStop(0.78, `rgba(${crR}, ${crG}, ${crB}, ${(alpha * 0.85).toFixed(3)})`);
                grad.addColorStop(1, `rgba(${crR}, ${crG}, ${crB}, 0)`);

                // Soft outer furrow shadow
                fCtx.strokeStyle = grad;
                fCtx.lineWidth = lineW * 2.15;
                fCtx.lineCap = 'round';
                fCtx.beginPath();
                fCtx.moveTo(x0, y0);
                fCtx.bezierCurveTo(c1x, c1y, c2x, c2y, x1, y1);
                fCtx.stroke();

                // Crisp fold trough
                fCtx.lineWidth = Math.max(0.75, lineW * 0.85);
                fCtx.stroke();

                // Subtle lower skin-ridge highlight for natural 3D depth
                const hiGrad = fCtx.createLinearGradient(x0, y0, x1, y1);
                hiGrad.addColorStop(0, `rgba(${hiR}, ${hiG}, ${hiB}, 0)`);
                hiGrad.addColorStop(0.3, `rgba(${hiR}, ${hiG}, ${hiB}, ${(alpha * 0.42).toFixed(3)})`);
                hiGrad.addColorStop(0.7, `rgba(${hiR}, ${hiG}, ${hiB}, ${(alpha * 0.42).toFixed(3)})`);
                hiGrad.addColorStop(1, `rgba(${hiR}, ${hiG}, ${hiB}, 0)`);
                fCtx.strokeStyle = hiGrad;
                fCtx.lineWidth = Math.max(0.7, lineW * 0.72);
                const hiOff = Math.max(1.0, lineW * 1.15);
                fCtx.beginPath();
                fCtx.moveTo(x0, y0 + hiOff);
                fCtx.bezierCurveTo(c1x, c1y + hiOff, c2x, c2y + hiOff, x1, y1 + hiOff);
                fCtx.stroke();
              };

              // 1) Transverse Frontalis Wrinkles (抬头纹) on surprise/shocked/curious/anxious/skeptical
              if (rawForehead >= 0.08) {
                const fAmt = Math.min(1.25, rawForehead);
                const baseForeY = (lPkY - liftL + rPkY - liftR) * 0.5 - roiY;
                const foldSpecs = [
                  { dy: 0.54, spanMul: 0.42, alphaMul: 0.34, dip: 0.08, lw: 0.036 },
                  { dy: 0.94, spanMul: 0.47, alphaMul: 0.42, dip: 0.11, lw: 0.042 },
                  { dy: 1.34, spanMul: 0.36, alphaMul: 0.27, dip: 0.07, lw: 0.033 },
                ];
                const asymBias = Math.max(-1, Math.min(1, asymPx / Math.max(6, eyeRadAvg * 0.7)));
                for (let fi = 0; fi < foldSpecs.length; fi++) {
                  const sp = foldSpecs[fi];
                  const halfSpan = foreheadSpanW * sp.spanMul * (0.85 + 0.15 * Math.min(1, fAmt));
                  const fy = baseForeY - eyeRadAvg * sp.dy;
                  if (fy < 2 || fy > effRoiH - 3) continue;
                  const dipY = eyeRadAvg * sp.dip;
                  const xL = lxMid - halfSpan;
                  const xR = lxMid + halfSpan;
                  const yL = fy - asymBias * eyeRadAvg * 0.14;
                  const yR = fy + asymBias * eyeRadAvg * 0.14;
                  const archLift = eyeRadAvg * 0.14;
                  const alphaL = fAmt * sp.alphaMul * (asymBias < -0.2 ? 0.75 : 1);
                  const alphaR = fAmt * sp.alphaMul * (asymBias > 0.2 ? 0.75 : 1);
                  const foldAlpha = Math.min(0.46, Math.max(alphaL, alphaR));
                  const lw = Math.max(0.85, eyeRadAvg * sp.lw);

                  drawSkinFoldCurve(
                    xL,
                    yL + dipY * 0.6,
                    lxMid - halfSpan * 0.42,
                    yL - archLift,
                    lxMid + halfSpan * 0.42,
                    yR - archLift,
                    xR,
                    yR + dipY * 0.6,
                    foldAlpha,
                    lw
                  );
                }
              }

              // 2) Glabella Corrugator "11" Lines & Nasal Root Furrow (眉间川字纹) on angry/suspicious/sad/anxious
              if (rawGlabella >= 0.10 && !hideLowerGlabella) {
                const gAmt = Math.min(1.3, rawGlabella) * (hideLowerGlabella ? 0.55 : 1.0);
                const glYTop = inMidY - eyeRadAvg * 0.78 - roiY;
                const glYBot = inMidY + eyeRadAvg * (hideLowerGlabella ? -0.02 : 0.24) - roiY;
                const glOffX = Math.max(2.5, browBridgeGap * 0.22);
                const glAlpha = Math.min(0.46, gAmt * 0.38);
                const glLw = Math.max(0.85, eyeRadAvg * 0.042);

                // Left & right vertical corrugator creases
                for (const sideS of [-1, 1]) {
                  const gxTop = lxMid + sideS * (glOffX + eyeRadAvg * 0.10);
                  const gxBot = lxMid + sideS * (glOffX * 0.78);
                  const c1x = lxMid + sideS * (glOffX * 0.88);
                  const c1y = glYTop + (glYBot - glYTop) * 0.34;
                  const c2x = lxMid + sideS * (glOffX * 0.72);
                  const c2y = glYTop + (glYBot - glYTop) * 0.70;
                  drawSkinFoldCurve(gxTop, glYTop, c1x, c1y, c2x, c2y, gxBot, glYBot, glAlpha, glLw);
                }

                // Subtle third central crease + horizontal procerus bridge fold when glabella warp isn't already drawing nasal-root folds
                if (!hideLowerGlabella && gAmt > 0.48) {
                  const midCreaseAlpha = Math.min(0.32, (gAmt - 0.42) * 0.42);
                  drawSkinFoldCurve(
                    lxMid,
                    glYTop + eyeRadAvg * 0.14,
                    lxMid - 0.4,
                    (glYTop + glYBot) * 0.45,
                    lxMid + 0.4,
                    (glYTop + glYBot) * 0.7,
                    lxMid,
                    glYBot - eyeRadAvg * 0.06,
                    midCreaseAlpha,
                    glLw * 0.85
                  );
                  const bridgeY = glYBot + eyeRadAvg * 0.06;
                  const bridgeSpan = browBridgeGap * 0.34;
                  drawSkinFoldCurve(
                    lxMid - bridgeSpan,
                    bridgeY - 0.8,
                    lxMid - bridgeSpan * 0.35,
                    bridgeY + 1.0,
                    lxMid + bridgeSpan * 0.35,
                    bridgeY + 1.0,
                    lxMid + bridgeSpan,
                    bridgeY - 0.8,
                    midCreaseAlpha * 0.88,
                    glLw * 0.85
                  );
                }
              }

              // Strictly mask output against source alpha & glasses frames so transparent BG / glasses stay 100% untouched
              const fImg = fCtx.getImageData(0, 0, effRoiW, effRoiH);
              const fData = fImg.data;
              const gLutW = glassesProtectBrow ? glassesProtectBrow.lut : null;
              const gMinXW = glassesProtectBrow ? glassesProtectBrow.minX : 0;
              const gMaxXW = glassesProtectBrow ? glassesProtectBrow.maxX : -1;
              const gMinYW = glassesProtectBrow ? glassesProtectBrow.minY : 0;
              const gMaxYW = glassesProtectBrow ? glassesProtectBrow.maxY : -1;
              let anyPixel = false;
              for (let ly = 0; ly < effRoiH; ly++) {
                const gy = roiY + ly;
                const rowGlasses = gLutW !== null && gy >= gMinYW && gy <= gMaxYW ? gy * width : -1;
                for (let lx = 0; lx < effRoiW; lx++) {
                  const oIdx = (ly * effRoiW + lx) * 4;
                  const curA = fData[oIdx + 3];
                  if (curA === 0) continue;
                  const gx = roiX + lx;
                  if (rowGlasses >= 0 && gx >= gMinXW && gx <= gMaxXW && gLutW![rowGlasses + gx] !== 0) {
                    fData[oIdx + 3] = 0;
                    continue;
                  }
                  const srcA = sourcePixels[(gy * width + gx) * 4 + 3];
                  if (srcA < 255) {
                    const maskedA = Math.round((curA * srcA) / 255);
                    fData[oIdx + 3] = maskedA;
                    if (maskedA > 0) anyPixel = true;
                  } else {
                    anyPixel = true;
                  }
                }
              }
              if (anyPixel) {
                fCtx.putImageData(fImg, 0, 0);
              }
              fCache.hasPixels = anyPixel;
            } else {
              fCache.hasPixels = false;
            }

            fCache.valid = true;
            fCache.sourcePixelsRef = sourcePixels;
            fCache.roiX = roiX;
            fCache.roiY = roiY;
            fCache.roiW = effRoiW;
            fCache.roiH = effRoiH;
            fCache.qForehead = qForehead;
            fCache.qGlabella = qGlabella;
            fCache.qAsym = qAsym;
            fCache.qLiftL = qLiftL;
            fCache.qLiftR = qLiftR;
            fCache.qEyeR = qEyeR;
            fCache.qHideGlabella = hideLowerGlabella;
            fCache.glassesVer = glassesVerBrow;
          }
        }

        if (fCache.hasPixels) {
          ctx.drawImage(fCache.canvas, roiX, roiY);
        }
      }
    }
  }

}
