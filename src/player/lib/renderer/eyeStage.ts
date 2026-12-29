// Eye stage: eyeball & eyelid overlay inside the anchored eye base
// (offscreen sprite-cached).
// Moved verbatim from renderLipSyncFrame; behaviour unchanged.

import { EyeCustomConfig, EyelashConfig, Point2D } from '../../../core/types';
import { DEFAULT_EYEBROW_CONFIG, DEFAULT_EYELASH_CONFIG, computeEyeMaskBezierInto, getEyeCustomConfigFast, getEyeIrisScale, getEyeMotionConfigFast, getEyeNormalizedRadius, getGlassesConfigFast } from '../../../core/anchorStorage';
import { BuiltEyeGeometry, buildEyesInto } from '../ocularExpression';
import { _browLinkedEyeCfgScratch, _browLinkedEyeMaskScratch, _eyeBaseLoX, _eyeBaseLoY, _eyeBaseUpX, _eyeBaseUpY, _eyeCtrlLoProj, _eyeCtrlLoX, _eyeCtrlLoY, _eyeCtrlUpProj, _eyeCtrlUpX, _eyeCtrlUpY, _irisContourMetricsScratch, _lashPtScratch, _leftEyeAnchorScratch, _leftEyeGeomScratch, _rightEyeAnchorScratch, _rightEyeGeomScratch, ensureEyePerioBuffers, evalEyeContourPointTangent, fillIrisContourMetricsZeroAlloc, getCachedIrisPalette, getGlassesProtectMask, leftEyeSpriteCache, rightEyeSpriteCache, sampleIrisTone, traceCachedEyeAperturePath } from './eye';
import { EYE_CONTOUR_HALF_SAMPLES, NUM_NAT_SAMPLES, evalCatmullRomChainZeroAlloc, evalCubicBezierPointTangent, sampleBellLut, sampleBilinearInto, smoothstep, sortCtrlPointsByU } from './math';
import { LUT_COS_BELL, LUT_SIN_BELL, _natChordX, _natChordY, _natCtrlX, _natCtrlY, _natCurHidV, _natCurLoV, _natCurUpV, _natHidChordU, _natHidV, _natLoChordU, _natLoV, _natRgbScratch, _natTmpV, _natUpChordU, _natUpV, parseCachedCssRgb, resampleNatCurveByU } from './mouth';
import { getEyeIrisMaskRaster, sampleEyeIrisMask01 } from './eyeIrisMask';
import { sampleEyeScleraFromResampledAperture } from './eyeScleraSampler';
import { EyeSpriteCacheEntry } from './types';
import { _natStartV } from './vfx';
import type { CachedMouthGeometry } from './types';
import type { AvatarExpression, EyebrowConfig, FaceLandmarks, MouthStyle } from '../../../core/types';
import type { OcularFrameState } from '../ocularExpression';

// Zero-allocation RGB scratch for per-eye real sclera color sampling
const _sclRgbScratch: [number, number, number] = [232, 224, 220];

const _eyeAutoColorCache = {
  sourcePixels: undefined as Uint8ClampedArray | undefined,
  width: 0,
  height: 0,
  lcx: 0,
  lcy: 0,
  lr: 0,
  rcx: 0,
  rcy: 0,
  rr: 0,
  lidL: '',
  lidR: '',
  unifiedLidCss: '',
  unifiedIrisRgb: [0, 0, 0] as [number, number, number],
};

export interface EyeStageContext {
  sourcePixels: Uint8ClampedArray | undefined;
  width: number;
  height: number;
  landmarks: FaceLandmarks;
  mouthStyle: MouthStyle;
  eyelidColorLeft: string;
  eyelidColorRight: string;
  browLidCoupling: number;
  editingAnchors: boolean;
  previewMaxEyelidClosure: boolean;
  activeOcular: OcularFrameState | null;
  allowEyeOverlay: boolean;
  browCfg: EyebrowConfig;
  cg: CachedMouthGeometry;
  ctx: CanvasRenderingContext2D;
  effExpression: AvatarExpression;
  effEyebrowRaise: number;
  effIsLive: boolean;
  effOcularInput: OcularFrameState | null | undefined;
  perspEnabled: boolean;
  perspYawDeg: number;
  size: number;
}

/** Composite iris, eyelids, lashes and periocular shading for both eyes. */
export function renderEyeStage(frame: EyeStageContext): void {
  const { sourcePixels, width, height, landmarks, mouthStyle, eyelidColorLeft, eyelidColorRight, browLidCoupling, editingAnchors, previewMaxEyelidClosure, activeOcular, allowEyeOverlay, browCfg, cg, ctx, effExpression, effEyebrowRaise, effIsLive, effOcularInput, perspEnabled, perspYawDeg, size } = frame;
  // 3. Eyeball & Eyelid Overlay inside Anchored Eye Base (Offscreen Sprite-Cached at 60fps)
  if (activeOcular && allowEyeOverlay) {
    const oc = activeOcular;
    const leftCfg = getEyeCustomConfigFast(landmarks, 'left');
    const rightCfg = getEyeCustomConfigFast(landmarks, 'right');

    _leftEyeAnchorScratch.x = landmarks.leftEye.x / 1000;
    _leftEyeAnchorScratch.y = landmarks.leftEye.y / 1000;
    _leftEyeAnchorScratch.r = getEyeNormalizedRadius(landmarks, 'left');
    _leftEyeAnchorScratch.irisScale = getEyeIrisScale(landmarks, 'left');

    _rightEyeAnchorScratch.x = landmarks.rightEye.x / 1000;
    _rightEyeAnchorScratch.y = landmarks.rightEye.y / 1000;
    _rightEyeAnchorScratch.r = getEyeNormalizedRadius(landmarks, 'right');
    _rightEyeAnchorScratch.irisScale = getEyeIrisScale(landmarks, 'right');

    const liveGazeActive =
      (!editingAnchors || effIsLive) &&
      (effIsLive ||
        effExpression !== 'neutral' ||
        Boolean(effOcularInput) ||
        Math.abs(effEyebrowRaise) > 0.005);
    const baseLookX = liveGazeActive ? (oc.eyeBallX ?? oc.gazeXNorm ?? 0) : 0;
    const baseLookY = liveGazeActive ? (oc.eyeBallY ?? -(oc.gazeYNorm ?? 0)) : 0;
    const leftLookX = Math.max(-1, Math.min(1, leftCfg.pupilOffsetX + baseLookX));
    const leftLookY = Math.max(-1, Math.min(1, leftCfg.pupilOffsetY + baseLookY));
    const rightLookX = Math.max(-1, Math.min(1, rightCfg.pupilOffsetX + baseLookX));
    const rightLookY = Math.max(-1, Math.min(1, rightCfg.pupilOffsetY + baseLookY));

    buildEyesInto(
      {
        leftAnchor: _leftEyeAnchorScratch,
        rightAnchor: _rightEyeAnchorScratch,
        width,
        height,
        lookX: baseLookX,
        lookY: baseLookY,
        leftLookX,
        leftLookY,
        rightLookX,
        rightLookY,
        irisScale: liveGazeActive ? (oc.irisScale ?? 1.0) : 1.0,
        pupilScale: liveGazeActive ? (oc.pupilScale ?? 1.0) : 1.0,
        squint: liveGazeActive ? (oc.squint ?? 0) : 0,
        blinkLeft: effIsLive ? oc.blinkLeft : 0,
        blinkRight: effIsLive ? oc.blinkRight : 0,
      },
      _leftEyeGeomScratch,
      _rightEyeGeomScratch
    );

    const catchBoost = Math.max(0.2, Math.min(1.8, 0.9 * (oc.catchlightBoost ?? 1)));
    const qCatch = Math.round(catchBoost * 16);
    const effBrowCoupling = Math.max(0, Math.min(2.0, oc.browLidCoupling ?? browLidCoupling ?? 1.0));
    const subBrowDeformActive = Boolean(browCfg.subBrowMuscleDeform);
    const perioTension = Math.max(
      0,
      Math.min(2.0, browCfg.periocularTension ?? DEFAULT_EYEBROW_CONFIG.periocularTension ?? 1.0)
    );
    const eyeMuscleLinkScale =
      !editingAnchors || effIsLive
        ? (subBrowDeformActive ? 1.0 : 0.48) * effBrowCoupling * perioTension
        : 0;
    const browFurrowNow = liveGazeActive ? Math.max(0, Math.min(1.25, oc.browFurrow ?? 0)) : 0;
    const procerusNow = liveGazeActive ? Math.max(0, Math.min(1.25, oc.procerusTension ?? 0)) : 0;
    const qBrowShadow = Math.round((browFurrowNow * 0.78 + procerusNow * 0.35) * eyeMuscleLinkScale * 24);
    const glassesCfgEye = getGlassesConfigFast(landmarks);
    const glassesProtectEye = glassesCfgEye.enabled
      ? getGlassesProtectMask(glassesCfgEye, width, height, size)
      : null;
    const glassesVerEye = glassesProtectEye ? glassesProtectEye.version : 0;
    const irisMaskRaster = getEyeIrisMaskRaster(landmarks);
    const irisMaskVer = irisMaskRaster ? irisMaskRaster.version : 0;

    const keepEyesConsistent = landmarks.syncBothEyes !== false;

    let resolvedAutoLeftLid = eyelidColorLeft;
    let resolvedAutoRightLid = eyelidColorRight;
    let unifiedAutoIrisRgb: [number, number, number] | null = null;
    if (keepEyesConsistent) {
      const cache = _eyeAutoColorCache;
      const cacheHit =
        cache.sourcePixels === sourcePixels &&
        cache.width === width &&
        cache.height === height &&
        cache.lcx === _leftEyeGeomScratch.cx &&
        cache.lcy === _leftEyeGeomScratch.cy &&
        cache.lr === _leftEyeGeomScratch.r &&
        cache.rcx === _rightEyeGeomScratch.cx &&
        cache.rcy === _rightEyeGeomScratch.cy &&
        cache.rr === _rightEyeGeomScratch.r &&
        cache.lidL === eyelidColorLeft &&
        cache.lidR === eyelidColorRight;

      if (!cacheHit) {
        const [lr, lg, lb] = parseCachedCssRgb(eyelidColorLeft);
        const [rr, rg, rb] = parseCachedCssRgb(eyelidColorRight);
        const lumL = 0.299 * lr + 0.587 * lg + 0.114 * lb;
        const lumR = 0.299 * rr + 0.587 * rg + 0.114 * rb;
        let ur: number;
        let ug: number;
        let ub: number;
        if (Math.abs(lumL - lumR) > 16) {
          const wL = lumL > lumR ? 0.8 : 0.2;
          const wR = 1 - wL;
          ur = Math.round(lr * wL + rr * wR);
          ug = Math.round(lg * wL + rg * wR);
          ub = Math.round(lb * wL + rb * wR);
        } else {
          ur = Math.round((lr + rr) * 0.5);
          ug = Math.round((lg + rg) * 0.5);
          ub = Math.round((lb + rb) * 0.5);
        }
        cache.unifiedLidCss = `rgb(${ur}, ${ug}, ${ub})`;

        const lAutoIris = sampleIrisTone(
          sourcePixels,
          width,
          height,
          _leftEyeGeomScratch.cx,
          _leftEyeGeomScratch.cy,
          _leftEyeGeomScratch.r
        );
        const rAutoIris = sampleIrisTone(
          sourcePixels,
          width,
          height,
          _rightEyeGeomScratch.cx,
          _rightEyeGeomScratch.cy,
          _rightEyeGeomScratch.r
        );
        const lumIL = 0.299 * lAutoIris[0] + 0.587 * lAutoIris[1] + 0.114 * lAutoIris[2];
        const lumIR = 0.299 * rAutoIris[0] + 0.587 * rAutoIris[1] + 0.114 * rAutoIris[2];
        if (Math.abs(lumIL - lumIR) > 18) {
          const wL = lumIL > lumIR ? 0.72 : 0.28;
          const wR = 1 - wL;
          cache.unifiedIrisRgb[0] = Math.round(lAutoIris[0] * wL + rAutoIris[0] * wR);
          cache.unifiedIrisRgb[1] = Math.round(lAutoIris[1] * wL + rAutoIris[1] * wR);
          cache.unifiedIrisRgb[2] = Math.round(lAutoIris[2] * wL + rAutoIris[2] * wR);
        } else {
          cache.unifiedIrisRgb[0] = Math.round((lAutoIris[0] + rAutoIris[0]) * 0.5);
          cache.unifiedIrisRgb[1] = Math.round((lAutoIris[1] + rAutoIris[1]) * 0.5);
          cache.unifiedIrisRgb[2] = Math.round((lAutoIris[2] + rAutoIris[2]) * 0.5);
        }

        cache.sourcePixels = sourcePixels;
        cache.width = width;
        cache.height = height;
        cache.lcx = _leftEyeGeomScratch.cx;
        cache.lcy = _leftEyeGeomScratch.cy;
        cache.lr = _leftEyeGeomScratch.r;
        cache.rcx = _rightEyeGeomScratch.cx;
        cache.rcy = _rightEyeGeomScratch.cy;
        cache.rr = _rightEyeGeomScratch.r;
        cache.lidL = eyelidColorLeft;
        cache.lidR = eyelidColorRight;
      }

      resolvedAutoLeftLid = cache.unifiedLidCss;
      resolvedAutoRightLid = cache.unifiedLidCss;
      unifiedAutoIrisRgb = cache.unifiedIrisRgb;
    }

    const perspYawAbsEye = perspEnabled ? Math.abs(perspYawDeg) : 0;
    const perspYawRadEye = perspEnabled ? (perspYawDeg * Math.PI) / 180 : 0;
    const isLeftEyeScreenLeft = _leftEyeGeomScratch.cx <= _rightEyeGeomScratch.cx;

    const renderNativeEyelidBlink = (
      eye: BuiltEyeGeometry,
      cfg: EyeCustomConfig,
      cache: EyeSpriteCacheEntry,
      lookX: number,
      lookY: number
    ) => {
      const isLeftSide = eye.side === 'left';
      const rawLowerLidDrv = liveGazeActive
        ? Math.max(0, (oc.lowerLidRaise ?? 0) * 0.85 + (oc.squint ?? 0) * 0.45)
        : 0;
      const eyeLowerLidDrv = Math.round(rawLowerLidDrv * perioTension * 50) / 50;

      const baseClosure = cfg.eyelidClosure;
      const maxClosure = cfg.maxEyelidClosure >= baseClosure ? cfg.maxEyelidClosure : baseClosure;
      const liveBlink = effIsLive ? eye.blink : 0;
      const emoClosure = liveGazeActive
        ? typeof oc.emotionClosure === 'number'
          ? oc.emotionClosure
          : Math.max(0, eye.squint) * 0.34
        : 0;
      const eyeMotionCfgFast = getEyeMotionConfigFast(landmarks);
      const rawGazeLidDelta = liveGazeActive ? Math.max(-0.09, Math.min(0.12, -baseLookY * 0.16 * eyeMotionCfgFast.eyelidGazeFollow)) : 0;
      const qGazeLidDelta = Math.round(rawGazeLidDelta * 50) / 50;
      const restingWithEmotion = Math.max(-0.35, Math.min(maxClosure, baseClosure + emoClosure));
      const effectiveClosure =
        !effIsLive && previewMaxEyelidClosure
          ? maxClosure
          : Math.max(
              -0.35,
              Math.min(
                maxClosure,
                restingWithEmotion + (maxClosure - restingWithEmotion) * liveBlink + qGazeLidDelta
              )
            );

      const pupilActive = Math.abs(lookX) > 0.018 || Math.abs(lookY) > 0.018;
      const uniformSclera = Boolean(cfg.scleraUniform);

      // Expression-linked aperture shaping for the preserved portrait eye.
      // Same drivers, gating and blink taper as the cover-&-redraw path's brow-linked
      // eye mask (inner/peak/tail brow, furrow, procerus, squint), but expressed as
      // per-position lid closure because the native eye can only close the lids over
      // the photographed eyeball (it cannot synthesise extra eyeball). Without this,
      // native-lid eyes only blinked/gazed and ignored every other expression.
      const shInnerDrv = liveGazeActive ? ((isLeftSide ? oc.innerBrowLeft : oc.innerBrowRight) ?? 0) : 0;
      const shPeakDrv = liveGazeActive ? ((isLeftSide ? oc.browPeakLeft : oc.browPeakRight) ?? 0) : 0;
      const shTailDrv = liveGazeActive ? ((isLeftSide ? oc.browTailLeft : oc.browTailRight) ?? 0) : 0;
      const shAvgBrow = 0.3 * shInnerDrv + 0.48 * shPeakDrv + 0.22 * shTailDrv;
      const shBlinkTaper = 1 - smoothstep(0.22, 0.84, Math.max(0, effectiveClosure));
      const shLink = eyeMuscleLinkScale * (subBrowDeformActive ? 1.0 : 0.42) * shBlinkTaper;
      const shOuterSquint = liveGazeActive ? Math.min(0.16, Math.max(0, oc.squint ?? 0) * 0.12 * perioTension) : 0;
      // Closure deltas (+ = lid closes more) in 0.02 steps so the sprite cache stays effective.
      const q02 = (v: number) => Math.round(Math.max(-0.5, Math.min(0.5, v)) * 50);
      const qShIn = q02(
        (browFurrowNow * 0.1 + procerusNow * 0.08 * perioTension + Math.max(0, shInnerDrv - shPeakDrv) * 0.06) * shLink
      );
      const qShOut = q02(Math.max(0, -shTailDrv) * 0.08 * shLink);
      const qShMid = q02(
        (procerusNow * 0.04 * perioTension - Math.max(0, shAvgBrow) * 0.08) * shLink
      );
      const qShLow = q02(shOuterSquint * 1.2);
      const shapeActive = qShIn !== 0 || qShOut !== 0 || qShMid !== 0 || qShLow !== 0;
      const shIn = qShIn / 50;
      const shOut = qShOut / 50;
      const shMid = qShMid / 50;
      const shLow = qShLow / 50;
      const needBlink = effectiveClosure > 0.008 || eyeLowerLidDrv > 0.015 || shapeActive;

      // Fast path: When eye is open, gaze is centered, and uniform sclera isn't active, keep portrait untouched
      if (!needBlink && !pupilActive && !uniformSclera) {
        return;
      }
      if (!sourcePixels) return;

      const qCl = Math.round(effectiveClosure * 50);
      const qLow = Math.round(eyeLowerLidDrv * 50);
      const qLookX = Math.round(lookX * 40);
      const qLookY = Math.round(lookY * 40);

      const flm = cg.fullLm;
      const pInnerRaw = isLeftSide ? flm.leftEyeInner : flm.rightEyeInner;
      const pOuterRaw = isLeftSide ? flm.leftEyeOuter : flm.rightEyeOuter;
      const pTopRaw = isLeftSide ? flm.leftEyeTop : flm.rightEyeTop;
      const pBotRaw = isLeftSide ? flm.leftEyeBottom : flm.rightEyeBottom;
      const uq1Raw = isLeftSide ? flm.leftUpperLidQ1 : flm.rightUpperLidQ1;
      const uq2Raw = isLeftSide ? flm.leftUpperLidQ2 : flm.rightUpperLidQ2;
      const lq1Raw = isLeftSide ? flm.leftLowerLidQ1 : flm.rightLowerLidQ1;
      const lq2Raw = isLeftSide ? flm.leftLowerLidQ2 : flm.rightLowerLidQ2;
      const uExtra = isLeftSide ? (landmarks.leftUpperLidExtra ?? []) : (landmarks.rightUpperLidExtra ?? []);
      const lExtra = isLeftSide ? (landmarks.leftLowerLidExtra ?? []) : (landmarks.rightLowerLidExtra ?? []);

      const hInRaw = isLeftSide ? flm.leftHiddenLidInner : flm.rightHiddenLidInner;
      const hMidRaw = isLeftSide ? flm.leftHiddenLid : flm.rightHiddenLid;
      const hOutRaw = isLeftSide ? flm.leftHiddenLidOuter : flm.rightHiddenLidOuter;
      const hExtra = isLeftSide ? (landmarks.leftHiddenLidExtra ?? []) : (landmarks.rightHiddenLidExtra ?? []);

      const iLRaw = isLeftSide ? flm.leftIrisLeft : flm.rightIrisLeft;
      const iRRaw = isLeftSide ? flm.leftIrisRight : flm.rightIrisRight;
      const iTRaw = isLeftSide ? flm.leftIrisTop : flm.rightIrisTop;
      const iBRaw = isLeftSide ? flm.leftIrisBottom : flm.rightIrisBottom;

      const customScleraHex =
        typeof cfg.scleraColor === 'string' && /^#[0-9a-fA-F]{6}$/.test(cfg.scleraColor)
          ? cfg.scleraColor
          : null;
      let scleraR = 232;
      let scleraG = 224;
      let scleraB = 220;
      const hasCustomSclera = customScleraHex !== null;
      if (customScleraHex) {
        const rgb = parseCachedCssRgb(customScleraHex);
        scleraR = rgb[0];
        scleraG = rgb[1];
        scleraB = rgb[2];
      }

      let qNativeHash = 17;
      const foldNativePt = (pt: Point2D) => {
        qNativeHash = ((qNativeHash * 131 + Math.round(pt.x * 4)) ^ Math.round(pt.y * 4)) | 0;
      };
      foldNativePt(pInnerRaw);
      foldNativePt(pOuterRaw);
      foldNativePt(pTopRaw);
      foldNativePt(pBotRaw);
      foldNativePt(uq1Raw);
      foldNativePt(uq2Raw);
      foldNativePt(lq1Raw);
      foldNativePt(lq2Raw);
      foldNativePt(hInRaw);
      foldNativePt(hMidRaw);
      foldNativePt(hOutRaw);
      foldNativePt(iLRaw);
      foldNativePt(iRRaw);
      foldNativePt(iTRaw);
      foldNativePt(iBRaw);
      for (let i = 0; i < uExtra.length; i++) foldNativePt(uExtra[i]);
      for (let i = 0; i < lExtra.length; i++) foldNativePt(lExtra[i]);
      for (let i = 0; i < hExtra.length; i++) foldNativePt(hExtra[i]);
      qNativeHash =
        ((qNativeHash * 131 +
          (hasCustomSclera ? 1 + (scleraR << 16) + (scleraG << 8) + scleraB : 0) +
          (uniformSclera ? 2 : 0)) |
          0);
      qNativeHash = (qNativeHash * 131 + qShIn * 7 + qShOut * 31 + qShMid * 131 + qShLow * 1021) | 0;

      if (
        cache.nativeValid &&
        cache.nativeSourceRef === sourcePixels &&
        cache.nativeQClosure === qCl &&
        cache.nativeQLowerLid === qLow &&
        cache.nativeQLookX === qLookX &&
        cache.nativeQLookY === qLookY &&
        cache.nativeQHash === qNativeHash &&
        cache.nativeGlassesVer === glassesVerEye &&
        cache.nativeIrisMaskVer === irisMaskVer
      ) {
        if (cache.nativeHasPixels) {
          ctx.drawImage(cache.nativeLidCanvas, cache.nativeDrawMinX, cache.nativeDrawMinY);
        }
        return;
      }

      const sx = width / 1000;
      const sy = height / 1000;
      const pInnerX = pInnerRaw.x * sx;
      const pInnerY = pInnerRaw.y * sy;
      const pOuterX = pOuterRaw.x * sx;
      const pOuterY = pOuterRaw.y * sy;

      const cdx = pOuterX - pInnerX;
      const cdy = pOuterY - pInnerY;
      const chordLen = Math.hypot(cdx, cdy);
      if (chordLen < 6) return;

      const ux = cdx / chordLen;
      const uy = cdy / chordLen;

      let nx = -uy;
      let ny = ux;
      const pBotX = pBotRaw.x * sx;
      const pBotY = pBotRaw.y * sy;
      const botProjV = (pBotX - pInnerX) * nx + (pBotY - pInnerY) * ny;
      if (botProjV < 0) {
        nx = -nx;
        ny = -ny;
      }

      const projU = (px: number, py: number) => (px - pInnerX) * ux + (py - pInnerY) * uy;
      const projV = (px: number, py: number) => (px - pInnerX) * nx + (py - pInnerY) * ny;

      // Upper lid contour control points -> resampled monotonically by exact chord position u
      let nUp = 0;
      _natCtrlX[nUp] = 0;
      _natCtrlY[nUp] = 0;
      nUp++;
      const addUpPt = (pt: Point2D) => {
        if (nUp >= 31) return;
        _natCtrlX[nUp] = projU(pt.x * sx, pt.y * sy);
        _natCtrlY[nUp] = projV(pt.x * sx, pt.y * sy);
        nUp++;
      };
      addUpPt(uq1Raw);
      addUpPt(pTopRaw);
      addUpPt(uq2Raw);
      for (let i = 0; i < uExtra.length; i++) addUpPt(uExtra[i]);
      _natCtrlX[nUp] = chordLen;
      _natCtrlY[nUp] = 0;
      nUp++;
      sortCtrlPointsByU(_natCtrlX, _natCtrlY, nUp);
      evalCatmullRomChainZeroAlloc(_natCtrlX, _natCtrlY, nUp, _natUpChordU, _natTmpV, NUM_NAT_SAMPLES);
      resampleNatCurveByU(_natUpChordU, _natTmpV, NUM_NAT_SAMPLES, chordLen, _natUpV, false);

      // Lower lid contour control points -> resampled monotonically by exact chord position u
      let nLo = 0;
      _natCtrlX[nLo] = 0;
      _natCtrlY[nLo] = 0;
      nLo++;
      const addLoPt = (pt: Point2D) => {
        if (nLo >= 31) return;
        _natCtrlX[nLo] = projU(pt.x * sx, pt.y * sy);
        _natCtrlY[nLo] = projV(pt.x * sx, pt.y * sy);
        nLo++;
      };
      addLoPt(lq1Raw);
      addLoPt(pBotRaw);
      addLoPt(lq2Raw);
      for (let i = 0; i < lExtra.length; i++) addLoPt(lExtra[i]);
      _natCtrlX[nLo] = chordLen;
      _natCtrlY[nLo] = 0;
      nLo++;
      sortCtrlPointsByU(_natCtrlX, _natCtrlY, nLo);
      evalCatmullRomChainZeroAlloc(_natCtrlX, _natCtrlY, nLo, _natLoChordU, _natTmpV, NUM_NAT_SAMPLES);
      resampleNatCurveByU(_natLoChordU, _natTmpV, NUM_NAT_SAMPLES, chordLen, _natLoV, false);

      // Hidden upper eyelid contour control points -> resampled by exact chord position u & smoothly tapered to eye corners
      let nHid = 0;
      const addHidPt = (pt: Point2D) => {
        if (nHid >= 31) return;
        _natCtrlX[nHid] = projU(pt.x * sx, pt.y * sy);
        _natCtrlY[nHid] = projV(pt.x * sx, pt.y * sy);
        nHid++;
      };
      addHidPt(hInRaw);
      addHidPt(hMidRaw);
      for (let i = 0; i < hExtra.length; i++) addHidPt(hExtra[i]);
      addHidPt(hOutRaw);
      sortCtrlPointsByU(_natCtrlX, _natCtrlY, nHid);
      evalCatmullRomChainZeroAlloc(_natCtrlX, _natCtrlY, nHid, _natHidChordU, _natTmpV, NUM_NAT_SAMPLES);
      resampleNatCurveByU(_natHidChordU, _natTmpV, NUM_NAT_SAMPLES, chordLen, _natHidV, true);

      // Respect user's placed HiddenLid curve (never push it up into double-eyelid crease/brow; only enforce a tiny interior non-zero safety band)
      const safeMinInteriorBand = Math.max(1.8 * sy, chordLen * 0.032);
      for (let s = 0; s < NUM_NAT_SAMPLES; s++) {
        const uFrac = s / (NUM_NAT_SAMPLES - 1);
        const cornerTaper = Math.min(1, Math.min(uFrac, 1 - uFrac) / 0.08);
        const vUp = _natUpV[s];
        const minBand = safeMinInteriorBand * cornerTaper;
        if (vUp - _natHidV[s] < minBand) {
          _natHidV[s] = vUp - minBand;
        }
      }

      let minX = width;
      let maxX = 0;
      let minY = height;
      let maxY = 0;

      const clNorm = Math.max(0, Math.min(1.0, effectiveClosure));
      for (let s = 0; s < NUM_NAT_SAMPLES; s++) {
        const u = (s / (NUM_NAT_SAMPLES - 1)) * chordLen;
        const chX = pInnerX + ux * u;
        const chY = pInnerY + uy * u;
        _natChordX[s] = chX;
        _natChordY[s] = chY;

        const vUp = _natUpV[s];
        const vLo = _natLoV[s];
        const vHid = _natHidV[s];
        const meetV = vUp * 0.22 + vLo * 0.78;
        // Position-dependent closure: inner third (furrow / worried), outer third
        // (brow-tail droop), middle (brow raise relief / procerus) + outer lower-lid
        // squint push (Duchenne crow's-feet). Bells vanish at the canthi.
        const uF = s / (NUM_NAT_SAMPLES - 1);
        const bIn = Math.max(0, 1 - ((uF - 0.22) / 0.26) * ((uF - 0.22) / 0.26));
        const bOut = Math.max(0, 1 - ((uF - 0.8) / 0.26) * ((uF - 0.8) / 0.26));
        const bMid = Math.max(0, 1 - ((uF - 0.5) / 0.34) * ((uF - 0.5) / 0.34));
        const clS = Math.max(0, Math.min(1.0, clNorm + shIn * bIn + shOut * bOut + shMid * bMid));
        const curUp = vUp + (meetV - vUp) * clS;
        const rawCurLo =
          vLo + (meetV - vLo) * Math.min(1.0, clS * 0.92 + eyeLowerLidDrv * 0.48 + shLow * bOut);
        const curLo = Math.max(curUp, rawCurLo);
        _natCurUpV[s] = curUp;
        _natCurLoV[s] = curLo;

        const uFrac = s / (NUM_NAT_SAMPLES - 1);
        const cornerTaper = Math.min(1, Math.min(uFrac, 1 - uFrac) / 0.08);
        const foldTravel = (curUp - vUp) * 0.35 * cornerTaper;
        const curHid = vHid + foldTravel;
        _natCurHidV[s] = curHid;

        // Anchor vStart safely above original and moving crease so the fold unfolds downward seamlessly without overlapping brow warp
        const rawSupraBand = Math.max(2.2 * sy, (vUp - vHid) * 0.34) * cornerTaper;
        const supraBand = Math.min(rawSupraBand, chordLen * 0.085);
        const vStart = vHid - supraBand * (0.28 + 0.72 * clS);
        _natStartV[s] = vStart;

        const ptsToCheck = [vStart, vHid, curHid, curUp, curLo, vLo];
        for (let j = 0; j < ptsToCheck.length; j++) {
          const px = chX + nx * ptsToCheck[j];
          const py = chY + ny * ptsToCheck[j];
          if (px < minX) minX = px;
          if (px > maxX) maxX = px;
          if (py < minY) minY = py;
          if (py > maxY) maxY = py;
        }
      }

      const pad = 4;
      const roiMinX = Math.max(0, Math.floor(minX - pad));
      const roiMaxX = Math.min(width - 1, Math.ceil(maxX + pad));
      const roiMinY = Math.max(0, Math.floor(minY - pad));
      const roiMaxY = Math.min(height - 1, Math.ceil(maxY + pad));
      const roiW = roiMaxX - roiMinX + 1;
      const roiH = roiMaxY - roiMinY + 1;

      if (roiW <= 0 || roiH <= 0) return;

      if (cache.nativeLidCanvas.width !== roiW || cache.nativeLidCanvas.height !== roiH) {
        cache.nativeLidCanvas.width = roiW;
        cache.nativeLidCanvas.height = roiH;
        cache.nativeLidCtx = cache.nativeLidCanvas.getContext('2d');
        cache.nativeLidImageData = cache.nativeLidCtx
          ? cache.nativeLidCtx.createImageData(roiW, roiH)
          : null;
      } else if (!cache.nativeLidCtx) {
        cache.nativeLidCtx = cache.nativeLidCanvas.getContext('2d');
        cache.nativeLidImageData = cache.nativeLidCtx
          ? cache.nativeLidCtx.createImageData(roiW, roiH)
          : null;
      }

      const nCtx = cache.nativeLidCtx;
      const nImg = cache.nativeLidImageData;
      if (!nCtx || !nImg) return;

      const nData = nImg.data;
      nData.fill(0);

      const gLut = glassesProtectEye ? glassesProtectEye.lut : null;
      const gMinX = glassesProtectEye ? glassesProtectEye.minX : 0;
      const gMaxX = glassesProtectEye ? glassesProtectEye.maxX : -1;
      const gMinY = glassesProtectEye ? glassesProtectEye.minY : 0;
      const gMaxY = glassesProtectEye ? glassesProtectEye.maxY : -1;
      const chordInv = 1.0 / chordLen;

      // Precompute anchored real iris geometry & sclera fill tone when gaze shifts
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
      const irisRy = Math.max(3.0 * sy, Math.hypot((iBRaw.x - iTRaw.x) * sx, (iBRaw.y - iTRaw.y) * sy) * 0.5);
      const eyeOpenH = Math.max(4.0 * sy, Math.abs(pBotY - pTopRaw.y * sy));
      const isScreenLeftEye = isLeftSide ? isLeftEyeScreenLeft : !isLeftEyeScreenLeft;
      const isFarEye = (perspYawDeg < 0 && isScreenLeftEye) || (perspYawDeg > 0 && !isScreenLeftEye);
      const irisPerspScaleX =
        perspEnabled && perspYawAbsEye > 1
          ? Math.max(0.40, Math.cos(perspYawRadEye * (isFarEye ? 0.92 : 0.48)))
          : 1;
      const maxShiftX = Math.max(
        2.4 * sx,
        Math.min(chordLen * 0.30, Math.max(chordLen * 0.50 - irisRx * 0.56, chordLen * 0.20))
      );
      const maxShiftY = Math.max(
        2.0 * sy,
        Math.min(eyeOpenH * 0.36, Math.max(eyeOpenH * 0.48 - irisRy * 0.34, eyeOpenH * 0.20))
      );
      const shiftX = lookX * maxShiftX * irisPerspScaleX;
      const shiftY = -lookY * maxShiftY;
      const doPupilShift = Math.abs(shiftX) >= 0.10 || Math.abs(shiftY) >= 0.10;
      const irisDstCx = irisCx + shiftX;
      const irisDstCy = irisCy + shiftY;
      const invIrisRx = 1.0 / irisRx;
      const invIrisRy = 1.0 / irisRy;
      const irisV = projV(irisCx, irisCy);

      const padLidSrc = Math.max(0.9 * sy, eyeOpenH * 0.045);
      const irisAlpha = irisMaskRaster ? irisMaskRaster.alpha : null;
      const irisMaskW = irisMaskRaster ? irisMaskRaster.width : 0;
      const irisMaskH = irisMaskRaster ? irisMaskRaster.height : 0;
      const irisScaleX = irisAlpha ? irisMaskW / width : 0;
      const irisScaleY = irisAlpha ? irisMaskH / height : 0;

      // Sample true portrait sclera tone from clean non-iris pockets (respecting hand-painted iris mask)
      if ((doPupilShift || uniformSclera) && !hasCustomSclera) {
        if (
          sampleEyeScleraFromResampledAperture(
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
            invIrisRx,
            invIrisRy,
            irisAlpha,
            irisMaskW,
            irisMaskH,
            irisScaleX,
            irisScaleY,
            _sclRgbScratch
          )
        ) {
          scleraR = _sclRgbScratch[0];
          scleraG = _sclRgbScratch[1];
          scleraB = _sclRgbScratch[2];
        }
      }

      let anyPixel = false;

      for (let ly = 0; ly < roiH; ly++) {
        const gy = roiMinY + ly;
        const rowGlasses = gLut !== null && gy >= gMinY && gy <= gMaxY ? gy * width : -1;

        for (let lx = 0; lx < roiW; lx++) {
          const gx = roiMinX + lx;
          if (rowGlasses >= 0 && gx >= gMinX && gx <= gMaxX && gLut![rowGlasses + gx] !== 0) {
            continue;
          }

          const dx = gx - pInnerX;
          const dy = gy - pInnerY;
          const u = dx * ux + dy * uy;
          const uFrac = u * chordInv;
          if (uFrac < 0 || uFrac > 1) continue;

          const binF = uFrac * (NUM_NAT_SAMPLES - 1);
          const bin0 = Math.floor(binF);
          const bin1 = Math.min(NUM_NAT_SAMPLES - 1, bin0 + 1);
          const tBin = binF - bin0;

          const vStart = _natStartV[bin0] * (1 - tBin) + _natStartV[bin1] * tBin;
          const curHid = _natCurHidV[bin0] * (1 - tBin) + _natCurHidV[bin1] * tBin;
          const curUp = _natCurUpV[bin0] * (1 - tBin) + _natCurUpV[bin1] * tBin;
          const curLo = _natCurLoV[bin0] * (1 - tBin) + _natCurLoV[bin1] * tBin;
          const vHid = _natHidV[bin0] * (1 - tBin) + _natHidV[bin1] * tBin;
          const vUp = _natUpV[bin0] * (1 - tBin) + _natUpV[bin1] * tBin;
          const vLo = _natLoV[bin0] * (1 - tBin) + _natLoV[bin1] * tBin;

          const v = dx * nx + dy * ny;
          const baseChX = pInnerX + ux * u;
          const baseChY = pInnerY + uy * u;
          const bandH = Math.max(1.5 * sy, vUp - vHid);

          // Step A: Shifted real iris/pupil inside open aperture (rendered beneath blinking eyelids)
          let outR = 0;
          let outG = 0;
          let outB = 0;
          let outA = 0;

          const doScleraOrPupil = doPupilShift || uniformSclera;
          const minUEdge = uniformSclera ? 0.012 : 0.02;
          const maxUEdge = uniformSclera ? 0.988 : 0.98;

          if (doScleraOrPupil && v >= vUp && v <= vLo && uFrac > minUEdge && uFrac < maxUEdge) {
            let mDst = 0;
            let mHole = 0;
            let dDst = 2;
            let dSrc = 2;
            let inRegion = uniformSclera;

            if (irisAlpha !== null) {
              mDst = sampleEyeIrisMask01(
                irisAlpha,
                irisMaskW,
                irisMaskH,
                doPupilShift ? gx - shiftX : gx,
                doPupilShift ? gy - shiftY : gy,
                irisScaleX,
                irisScaleY
              );
              mHole = doPupilShift
                ? sampleEyeIrisMask01(
                    irisAlpha,
                    irisMaskW,
                    irisMaskH,
                    gx,
                    gy,
                    irisScaleX,
                    irisScaleY
                  )
                : mDst;
              if (!inRegion) {
                inRegion = mDst > 0.005 || mHole > 0.005;
              }
            } else {
              const relDstX = gx - irisDstCx;
              const relDstY = gy - irisDstCy;
              dDst = Math.hypot(
                (relDstX * iUx + relDstY * iUy) * invIrisRx,
                (relDstX * iVx + relDstY * iVy) * invIrisRy
              );

              if (doPupilShift) {
                const relSrcX = gx - irisCx;
                const relSrcY = gy - irisCy;
                dSrc = Math.hypot(
                  (relSrcX * iUx + relSrcY * iUy) * invIrisRx,
                  (relSrcX * iVx + relSrcY * iVy) * invIrisRy
                );
              } else {
                dSrc = dDst;
              }
              if (!inRegion) {
                inRegion = dDst <= 1.06 || dSrc <= 1.06;
              }
            }

            if (inRegion) {
              // Aperture interior soft clip so the eyeball and unified sclera blend smoothly into lids & eye corners
              const cornerFade = uniformSclera ? 0.045 : 0.05;
              let apAlpha = 1.0;
              if (uFrac < minUEdge + cornerFade) {
                apAlpha = Math.min(apAlpha, (uFrac - minUEdge) / cornerFade);
              } else if (uFrac > maxUEdge - cornerFade) {
                apAlpha = Math.min(apAlpha, (maxUEdge - uFrac) / cornerFade);
              }
              const topDist = v - vUp;
              const botDist = vLo - v;
              const rimFeather = Math.max(1.1 * sy, (vLo - vUp) * (uniformSclera ? 0.065 : 0.08));
              if (topDist < rimFeather) apAlpha = Math.min(apAlpha, topDist / rimFeather);
              if (botDist < rimFeather) apAlpha = Math.min(apAlpha, botDist / rimFeather);
              apAlpha = Math.max(0, Math.min(1, apAlpha));

              if (apAlpha > 0.01) {
                const wDst =
                  irisAlpha !== null
                    ? mDst
                    : dDst >= 1.03
                      ? 0
                      : dDst <= 0.92
                        ? 1
                        : 1 - smoothstep(0.92, 1.03, dDst);
                const wHole = uniformSclera
                  ? 1
                  : irisAlpha !== null
                    ? mHole >= 0.995
                      ? 1
                      : Math.min(1, mHole * 1.12)
                    : dSrc >= 1.09
                      ? 0
                      : dSrc <= 0.95
                        ? 1
                        : 1 - smoothstep(0.95, 1.09, dSrc);

                let bgR: number;
                let bgG: number;
                let bgB: number;
                if (uniformSclera) {
                  // Uniform original sclera fill across the entire eye socket outside the eyeball:
                  // removes patches, seam outlines, and uneven lighting differences completely.
                  bgR = scleraR;
                  bgG = scleraG;
                  bgB = scleraB;
                } else {
                  const uCen = (uFrac - 0.5) * 2;
                  const scleraLuma = 0.299 * scleraR + 0.587 * scleraG + 0.114 * scleraB;
                  const cornerAO = hasCustomSclera
                    ? Math.max(0.93, 1.0 - 0.07 * uCen * uCen)
                    : Math.max(0.88, 1.0 - 0.12 * uCen * uCen);
                  const curTopDist = Math.max(0, v - curUp);
                  const dynShadowReach = rimFeather * (needBlink ? 2.8 : 2.2);
                  const lidShadow =
                    curTopDist < dynShadowReach
                      ? hasCustomSclera
                        ? 0.93 + 0.07 * (curTopDist / dynShadowReach)
                        : 0.88 + 0.12 * (curTopDist / dynShadowReach)
                      : 1.0;
                  const innerPinkScale = hasCustomSclera ? (scleraLuma > 120 ? 0.25 : 0) : 0.45;
                  const innerPink = uFrac < 0.14 ? (1 - uFrac / 0.14) * 10 * innerPinkScale : 0;
                  const sShade = cornerAO * lidShadow;
                  bgR = Math.min(255, Math.max(0, scleraR * sShade + innerPink));
                  bgG = Math.min(255, Math.max(0, scleraG * sShade - innerPink * 0.22));
                  bgB = Math.min(255, Math.max(0, scleraB * sShade - innerPink * 0.20));
                }

                if (wDst > 0.005) {
                  let irR: number;
                  let irG: number;
                  let irB: number;
                  if (doPupilShift) {
                    // Sample real portrait iris pixel at shifted-back source coordinate with lid-reflection clamping
                    let srcX = gx - shiftX;
                    let srcY = gy - shiftY;
                    const srcU = projU(srcX, srcY);
                    let srcV = projV(srcX, srcY);
                    const srcUFrac = Math.max(0.02, Math.min(0.98, srcU * chordInv));
                    const sbF = srcUFrac * (NUM_NAT_SAMPLES - 1);
                    const sb0 = Math.floor(sbF);
                    const sb1 = Math.min(NUM_NAT_SAMPLES - 1, sb0 + 1);
                    const stb = sbF - sb0;
                    const vUpSrc = _natUpV[sb0] * (1 - stb) + _natUpV[sb1] * stb;
                    const vLoSrc = _natLoV[sb0] * (1 - stb) + _natLoV[sb1] * stb;
                    const minV = vUpSrc + padLidSrc;
                    const maxV = vLoSrc - padLidSrc;
                    if (maxV > minV) {
                      if (srcV < minV) {
                        srcV = Math.min(maxV, Math.max(minV, irisV + (irisV - srcV) * 0.72));
                      } else if (srcV > maxV) {
                        srcV = Math.min(maxV, Math.max(minV, irisV - (srcV - irisV) * 0.72));
                      }
                    }
                    const clampedU = Math.max(chordLen * 0.06, Math.min(chordLen * 0.94, srcU));
                    srcX = pInnerX + ux * clampedU + nx * srcV;
                    srcY = pInnerY + uy * clampedU + ny * srcV;
                    sampleBilinearInto(sourcePixels, width, height, srcX, srcY, _natRgbScratch);

                    const curIrTopDist = Math.max(0, v - curUp);
                    const irShadowReach = rimFeather * (needBlink ? 2.6 : 2.1);
                    const irLidShade =
                      curIrTopDist < irShadowReach
                        ? 0.76 + 0.24 * (curIrTopDist / irShadowReach)
                        : 1.0;
                    irR = _natRgbScratch[0] * irLidShade;
                    irG = _natRgbScratch[1] * irLidShade;
                    irB = _natRgbScratch[2] * irLidShade;
                  } else {
                    sampleBilinearInto(sourcePixels, width, height, gx, gy, _natRgbScratch);
                    irR = _natRgbScratch[0];
                    irG = _natRgbScratch[1];
                    irB = _natRgbScratch[2];
                  }

                  if (wHole > 0.005) {
                    outR = bgR + (irR - bgR) * wDst;
                    outG = bgG + (irG - bgG) * wDst;
                    outB = bgB + (irB - bgB) * wDst;
                    outA = apAlpha * Math.max(wDst, wHole);
                  } else {
                    outR = irR;
                    outG = irG;
                    outB = irB;
                    outA = apAlpha * wDst;
                  }
                } else {
                  outR = bgR;
                  outG = bgG;
                  outB = bgB;
                  outA = apAlpha * wHole;
                }
              }
            }
          }

          // Step B: Native eyelid blink skin + mid-blink upper-lid cast shadow composited cleanly on TOP
          if (needBlink && v >= vStart && v <= curUp) {
            const lidSpan = curUp - vStart;
            if (lidSpan > 0.001) {
              let donorV: number;
              if (v < curHid) {
                const spanA = Math.max(0.001, curHid - vStart);
                const tA = Math.max(0, Math.min(1, (v - vStart) / spanA));
                donorV = vStart + tA * (vHid - vStart);
              } else {
                const spanB = Math.max(0.001, curUp - curHid);
                const dFromEdge = curUp - v;
                const rimPx = Math.min(spanB * 0.32, Math.max(1.5 * sy, bandH * 0.28));

                if (dFromEdge <= rimPx) {
                  donorV = vUp - dFromEdge;
                } else {
                  const remSpan = Math.max(0.5, spanB - rimPx);
                  const remDonor = Math.max(0.5, (vUp - rimPx) - vHid);
                  const uRem = Math.max(0, Math.min(1, (curUp - rimPx - v) / remSpan));
                  const linDonor = (vUp - rimPx) - uRem * remDonor;
                  if (remSpan > remDonor * 1.1) {
                    const stretchFrac = Math.min(1, (remSpan / remDonor - 1.1) / 1.4);
                    const midBell = Math.sin(uRem * Math.PI);
                    const vMid = vHid + remDonor * 0.5;
                    donorV = vMid + (linDonor - vMid) * (1 - 0.55 * stretchFrac * midBell);
                  } else {
                    donorV = linDonor;
                  }
                }
              }

              sampleBilinearInto(
                sourcePixels,
                width,
                height,
                baseChX + nx * donorV,
                baseChY + ny * donorV,
                _natRgbScratch
              );

              const uCentered = (uFrac - 0.5) * 2;
              const uDome = Math.max(0, 1 - uCentered * uCentered);
              const cornerSoft = Math.min(1, Math.min(uFrac, 1 - uFrac) / 0.14);
              const vNorm = (v - vStart) / lidSpan;
              const vArch = Math.sin(vNorm * Math.PI);
              const domeLight = 0.055 * clNorm * uDome * vArch;
              const canthusAO = 0.09 * clNorm * (1 - uDome);
              const supraAO = 0.045 * clNorm * (1 - vNorm) * uDome;

              const creaseDist = Math.abs(v - curHid) / Math.max(1.4 * sy, bandH * 0.25);
              const creaseAO = creaseDist < 1 ? 0.065 * clNorm * cornerSoft * (1 - creaseDist * creaseDist) : 0;

              let shade = 1.0 + domeLight - canthusAO - supraAO - creaseAO;
              if (v >= curHid) {
                const bNorm = (v - curHid) / Math.max(0.001, curUp - curHid);
                if (bNorm > 0.82) {
                  const edgeT = (bNorm - 0.82) / 0.18;
                  shade *= 1.0 - edgeT * edgeT * (0.14 + 0.12 * cornerSoft) * clNorm;
                }
              }
              const sssWarm = clNorm * uDome * vArch * 0.72;

              let lidA = 1.0;
              const featherTop = Math.max(2.4 * sy, (vHid - vStart) * 0.68);
              if (v - vStart < featherTop) {
                const ft = Math.max(0, Math.min(1, (v - vStart) / featherTop));
                lidA = ft * ft * (3 - 2 * ft);
              }
              if (uFrac < 0.04) lidA *= uFrac / 0.04;
              else if (uFrac > 0.96) lidA *= (1 - uFrac) / 0.04;

              const lr = Math.min(255, Math.max(0, _natRgbScratch[0] * shade + 7.0 * sssWarm));
              const lg = Math.min(255, Math.max(0, _natRgbScratch[1] * shade + 1.5 * sssWarm));
              const lb = Math.min(255, Math.max(0, _natRgbScratch[2] * shade - 2.5 * sssWarm));
              const combA = lidA + outA * (1 - lidA);
              if (combA > 0.001) {
                outR = (lr * lidA + outR * outA * (1 - lidA)) / combA;
                outG = (lg * lidA + outG * outA * (1 - lidA)) / combA;
                outB = (lb * lidA + outB * outA * (1 - lidA)) / combA;
                outA = combA;
              }
            }
          } else if (needBlink && v > curUp && v >= curLo && v <= vLo) {
            const loSpan = vLo - curLo;
            if (loSpan > 0.4) {
              const loBandH = Math.max(4 * sy, Math.min(bandH * 0.85, Math.max(4 * sy, (vLo - vUp) * 0.28)));
              const loRimPx = Math.min(loSpan * 0.35, Math.max(1.3 * sy, loBandH * 0.25));
              const dLo = v - curLo;
              let donorLoV: number;
              if (dLo <= loRimPx) {
                donorLoV = vLo + dLo;
              } else {
                const loBodySpan = Math.max(0.5, loSpan - loRimPx);
                const loSkinTop = vLo + loRimPx;
                const loSkinBot = vLo + loBandH;
                const loSkinSpan = Math.max(1.0 * sy, loSkinBot - loSkinTop);
                if (loBodySpan <= loSkinSpan * 1.08) {
                  donorLoV = Math.min(loSkinBot, loSkinTop + (dLo - loRimPx));
                } else {
                  const tLo = Math.max(0, Math.min(1, (dLo - loRimPx) / loBodySpan));
                  const loMid = (loSkinTop + loSkinBot) * 0.5;
                  donorLoV = loMid + (loSkinTop + tLo * loSkinSpan - loMid) * (1 - 0.65 * Math.sin(tLo * Math.PI));
                }
              }
              sampleBilinearInto(
                sourcePixels,
                width,
                height,
                baseChX + nx * donorLoV,
                baseChY + ny * donorLoV,
                _natRgbScratch
              );
              const uCenteredLo = (uFrac - 0.5) * 2;
              const uDomeLo = Math.max(0, 1 - uCenteredLo * uCenteredLo);
              const loRimShade =
                (dLo < 2.2 ? 1.0 - (1 - dLo / 2.2) * 0.17 * clNorm : 1.0) *
                (1.0 - 0.06 * clNorm * (1 - uDomeLo));
              let lidA = 1.0;
              if (vLo - v < 1.4) lidA = Math.max(0, (vLo - v) / 1.4);
              if (uFrac < 0.04) lidA *= uFrac / 0.04;
              else if (uFrac > 0.96) lidA *= (1 - uFrac) / 0.04;

              const lr = Math.min(255, _natRgbScratch[0] * loRimShade);
              const lg = Math.min(255, _natRgbScratch[1] * loRimShade);
              const lb = Math.min(255, _natRgbScratch[2] * loRimShade);
              const combA = lidA + outA * (1 - lidA);
              if (combA > 0.001) {
                outR = (lr * lidA + outR * outA * (1 - lidA)) / combA;
                outG = (lg * lidA + outG * outA * (1 - lidA)) / combA;
                outB = (lb * lidA + outB * outA * (1 - lidA)) / combA;
                outA = combA;
              }
            }
          } else if (needBlink && v > curUp && v < curLo && clNorm > 0.06 && clNorm < 0.96) {
            const openGap = curLo - curUp;
            const shadowReach = Math.min(openGap * 0.48, Math.max(2.6 * sy, (vLo - vUp) * 0.26));
            const dv = v - curUp;
            if (dv < shadowReach && shadowReach > 0.5) {
              const decay = 1 - dv / shadowReach;
              const uCorner = Math.min(1, Math.min(uFrac, 1 - uFrac) / 0.10);
              const sA = Math.min(0.42, decay * decay * uCorner * ((44 + 78 * clNorm) / 255));
              if (sA > 0.004) {
                const combA = sA + outA * (1 - sA);
                if (combA > 0.001) {
                  outR = (22 * sA + outR * outA * (1 - sA)) / combA;
                  outG = (14 * sA + outG * outA * (1 - sA)) / combA;
                  outB = (18 * sA + outB * outA * (1 - sA)) / combA;
                  outA = combA;
                }
              }
            }
          }

          if (outA > 0.004) {
            const pIdx = (ly * roiW + lx) * 4;
            nData[pIdx] = Math.min(255, Math.max(0, Math.round(outR)));
            nData[pIdx + 1] = Math.min(255, Math.max(0, Math.round(outG)));
            nData[pIdx + 2] = Math.min(255, Math.max(0, Math.round(outB)));
            nData[pIdx + 3] = Math.min(255, Math.max(0, Math.round(outA * 255)));
            anyPixel = true;
          }
        }
      }

      if (anyPixel) {
        nCtx.putImageData(nImg, 0, 0);
      }

      cache.nativeValid = true;
      cache.nativeHasPixels = anyPixel;
      cache.nativeSourceRef = sourcePixels;
      cache.nativeQClosure = qCl;
      cache.nativeQLowerLid = qLow;
      cache.nativeQLookX = qLookX;
      cache.nativeQLookY = qLookY;
      cache.nativeQHash = qNativeHash;
      cache.nativeGlassesVer = glassesVerEye;
      cache.nativeIrisMaskVer = irisMaskVer;
      cache.nativeDrawMinX = roiMinX;
      cache.nativeDrawMinY = roiMinY;
      cache.nativeDrawW = roiW;
      cache.nativeDrawH = roiH;

      if (anyPixel) {
        ctx.drawImage(cache.nativeLidCanvas, roiMinX, roiMinY);
      }
    };

    const blitCachedEyeSprite = (
      eye: BuiltEyeGeometry,
      cfg: EyeCustomConfig,
      autoEyelidColor: string,
      autoIrisOverrideRgb: [number, number, number] | null,
      cache: EyeSpriteCacheEntry
    ) => {
      const { cx, cy, r, irisR, pupilR, highlightR, offsetX, offsetY } = eye;
      const customLidHex =
        typeof cfg.eyelidColor === 'string' && /^#[0-9a-fA-F]{6}$/.test(cfg.eyelidColor)
          ? cfg.eyelidColor
          : null;
      const hasCustomLidColor = Boolean(customLidHex);
      const effectiveEyelidColor = customLidHex ?? autoEyelidColor;
      const [er, eg, eb] = parseCachedCssRgb(effectiveEyelidColor);
      const lidShadowMul = Math.max(0, Math.min(1.5, cfg.eyelidShadow ?? 1.0));
      const qLidShadow = Math.round(lidShadowMul * 100);

      // Copy & biomechanically modulate eye mask contour with optional brow-eyelid muscle linkage (zero allocations)
      const isLeftSide = eye.side === 'left';
      const innerDrv = liveGazeActive
        ? (isLeftSide ? oc.innerBrowLeft : oc.innerBrowRight)
        : 0;
      const peakDrv = liveGazeActive
        ? (isLeftSide ? oc.browPeakLeft : oc.browPeakRight)
        : 0;
      const tailDrv = liveGazeActive
        ? (isLeftSide ? oc.browTailLeft : oc.browTailRight)
        : 0;
      const avgBrowDrv = 0.3 * innerDrv + 0.48 * peakDrv + 0.22 * tailDrv;
      // Quantize Duchenne lower-lid orbicularis lift in 0.02 steps to preserve eyelid sprite caching
      const rawLowerLidDrv = liveGazeActive
        ? Math.max(0, (oc.lowerLidRaise ?? 0) * 0.85 + (oc.squint ?? 0) * 0.45)
        : 0;
      const eyeLowerLidDrv = Math.round(rawLowerLidDrv * perioTension * 50) / 50;
      const eyeOuterSquintLift = liveGazeActive
        ? Math.min(0.14, Math.max(0, oc.squint ?? 0) * 0.10 * perioTension)
        : 0;

      const baseClosure = cfg.eyelidClosure;
      const maxClosure = cfg.maxEyelidClosure >= baseClosure ? cfg.maxEyelidClosure : baseClosure;
      const liveBlink = effIsLive ? eye.blink : 0;
      const emoClosure = liveGazeActive
        ? typeof oc.emotionClosure === 'number'
          ? oc.emotionClosure
          : Math.max(0, eye.squint) * 0.34
        : 0;
      const eyeMotionCfgFast = getEyeMotionConfigFast(landmarks);
      const rawGazeLidDelta = liveGazeActive ? Math.max(-0.09, Math.min(0.12, -baseLookY * 0.16 * eyeMotionCfgFast.eyelidGazeFollow)) : 0;
      const qGazeLidDelta = Math.round(rawGazeLidDelta * 50) / 50;
      const restingWithEmotion = Math.max(-0.35, Math.min(maxClosure, baseClosure + emoClosure));
      const effectiveClosure =
        !effIsLive && previewMaxEyelidClosure
          ? maxClosure
          : Math.max(
              -0.35,
              Math.min(
                maxClosure,
                restingWithEmotion + (maxClosure - restingWithEmotion) * liveBlink + qGazeLidDelta
              )
            );

      // Taper brow-to-eyelid mask twist during active blinks so eyebrow emotions never warp or tear the closing eyelid
      const blinkMaskTaper = 1 - smoothstep(0.12, 0.72, Math.max(0, effectiveClosure));
      const effMaskLinkScale =
        eyeMuscleLinkScale * (subBrowDeformActive ? 1.0 : 0.42) * blinkMaskTaper;

      const baseMask = cfg.mask;
      _browLinkedEyeMaskScratch.widthScale = baseMask.widthScale;
      _browLinkedEyeMaskScratch.heightScale = Math.max(
        0.2,
        Math.min(
          1.5,
          baseMask.heightScale * (1 + avgBrowDrv * 0.14 * effMaskLinkScale - procerusNow * 0.04 * perioTension * blinkMaskTaper)
        )
      );
      _browLinkedEyeMaskScratch.upperArch = Math.max(
        -0.25,
        Math.min(1.0, baseMask.upperArch + avgBrowDrv * 0.15 * effMaskLinkScale - procerusNow * 0.05 * perioTension * blinkMaskTaper)
      );
      _browLinkedEyeMaskScratch.upperPeakX = Math.max(
        -0.5,
        Math.min(
          0.5,
          Math.round(
            (baseMask.upperPeakX +
              (procerusNow * 0.08 - Math.max(0, innerDrv - peakDrv) * 0.05) * Math.min(1.2, effMaskLinkScale)) *
              100
          ) / 100
        )
      );
      _browLinkedEyeMaskScratch.lowerArch = Math.max(
        -0.25,
        Math.min(
          1.0,
          baseMask.lowerArch -
            Math.max(0, browFurrowNow) * 0.06 * effMaskLinkScale -
            Math.min(0.45, eyeLowerLidDrv * 0.42)
        )
      );
      _browLinkedEyeMaskScratch.lowerPeakX = baseMask.lowerPeakX;
      _browLinkedEyeMaskScratch.tiltDeg = Math.max(
        -35,
        Math.min(35, Math.round((baseMask.tiltDeg + (tailDrv - innerDrv) * 7.5 * effMaskLinkScale) * 10) / 10)
      );
      _browLinkedEyeMaskScratch.innerLift = Math.max(
        -0.45,
        Math.min(
          0.45,
          baseMask.innerLift + (innerDrv * 0.12 - browFurrowNow * 0.08 - procerusNow * 0.06) * effMaskLinkScale
        )
      );
      _browLinkedEyeMaskScratch.outerLift = Math.max(
        -0.45,
        Math.min(0.45, baseMask.outerLift + tailDrv * 0.10 * effMaskLinkScale + eyeOuterSquintLift)
      );
      _browLinkedEyeMaskScratch.feather = baseMask.feather;

      _browLinkedEyeCfgScratch.eyelidClosure = cfg.eyelidClosure;
      _browLinkedEyeCfgScratch.maxEyelidClosure = cfg.maxEyelidClosure;
      _browLinkedEyeCfgScratch.pupilOffsetX = cfg.pupilOffsetX;
      _browLinkedEyeCfgScratch.pupilOffsetY = cfg.pupilOffsetY;
      _browLinkedEyeCfgScratch.maskPreset = cfg.maskPreset;
      _browLinkedEyeCfgScratch.lashConfig = cfg.lashConfig;
      _browLinkedEyeCfgScratch.eyeStyle = cfg.eyeStyle;
      _browLinkedEyeCfgScratch.eyelidColor = cfg.eyelidColor;
      _browLinkedEyeCfgScratch.eyelidShadow = cfg.eyelidShadow;
      _browLinkedEyeCfgScratch.irisColor = cfg.irisColor;
      _browLinkedEyeCfgScratch.perspectiveOcclusion = cfg.perspectiveOcclusion;

      const mask = _browLinkedEyeMaskScratch;
      const lash: EyelashConfig = cfg.lashConfig ?? DEFAULT_EYELASH_CONFIG;
      const lashEnabled = Boolean(lash.enabled);
      const lashExtraMargin = lashEnabled
        ? r * (0.28 + lash.length * 0.48 + lash.outerFlare * 0.22)
        : 0;

      const flmEye = cg.fullLm;
      const hasCustomContour = isLeftSide
        ? Boolean(landmarks.leftEyeContourActive)
        : Boolean(landmarks.rightEyeContourActive);
      let qContourHash = 0;
      let contourBoundR = r;
      if (hasCustomContour) {
        const cIn = isLeftSide ? flmEye.leftEyeInner : flmEye.rightEyeInner;
        const cOut = isLeftSide ? flmEye.leftEyeOuter : flmEye.rightEyeOuter;
        const cTop = isLeftSide ? flmEye.leftEyeTop : flmEye.rightEyeTop;
        const cBot = isLeftSide ? flmEye.leftEyeBottom : flmEye.rightEyeBottom;
        const uQ1 = isLeftSide ? flmEye.leftUpperLidQ1 : flmEye.rightUpperLidQ1;
        const uQ2 = isLeftSide ? flmEye.leftUpperLidQ2 : flmEye.rightUpperLidQ2;
        const lQ1 = isLeftSide ? flmEye.leftLowerLidQ1 : flmEye.rightLowerLidQ1;
        const lQ2 = isLeftSide ? flmEye.leftLowerLidQ2 : flmEye.rightLowerLidQ2;
        const uEx = isLeftSide ? landmarks.leftUpperLidExtra : landmarks.rightUpperLidExtra;
        const lEx = isLeftSide ? landmarks.leftLowerLidExtra : landmarks.rightLowerLidExtra;
        const eyeAnchorPx = isLeftSide ? landmarks.leftEye : landmarks.rightEye;
        const n2px = size / 1000;
        const foldPt = (p: Point2D) => {
          const rx = (p.x - eyeAnchorPx.x) * n2px;
          const ry = (p.y - eyeAnchorPx.y) * n2px;
          const dist = Math.hypot(rx, ry);
          if (dist > contourBoundR) contourBoundR = dist;
          qContourHash = ((qContourHash * 131 + Math.round(rx * 4)) ^ Math.round(ry * 4)) | 0;
        };
        foldPt(cIn);
        foldPt(cOut);
        foldPt(cTop);
        foldPt(cBot);
        foldPt(uQ1);
        foldPt(uQ2);
        foldPt(lQ1);
        foldPt(lQ2);
        if (uEx) {
          for (let ei = 0; ei < uEx.length; ei++) foldPt(uEx[ei]);
        }
        if (lEx) {
          for (let ei = 0; ei < lEx.length; ei++) foldPt(lEx[ei]);
        }
      }

      const widenPad = effectiveClosure < 0 ? Math.min(0.35, -effectiveClosure) * 0.65 : 0;
      const maskSpanR = Math.max(
        contourBoundR * 1.15,
        r * Math.max(1.08, mask.widthScale * 1.08, mask.heightScale * (1 + widenPad) * 1.08)
      );
      const liftPad = Math.max(Math.abs(mask.innerLift), Math.abs(mask.outerLift)) * 0.28;
      const coverRx = Math.max(r * 1.0, contourBoundR * 1.08, r * mask.widthScale * 1.09);
      const coverRy = Math.max(r * 0.54, contourBoundR * 0.96, r * (mask.heightScale * (1 + widenPad) * 1.06 + liftPad));
      const coverMaxR = Math.max(coverRx, coverRy);
      const coverTiltRad = (eye.side === 'left' ? -1 : 1) * ((mask.tiltDeg * Math.PI) / 180);
      const neededHalf = Math.ceil(
        Math.max(
          coverMaxR + 4 + lashExtraMargin * 0.6,
          contourBoundR + 6 + lashExtraMargin,
          perioTension > 0.02 ? r * 1.58 + 6 : 0,
          r * (mask.widthScale + Math.abs(mask.innerLift) + Math.abs(mask.outerLift) + 0.32) +
            lashExtraMargin,
          r * (mask.heightScale * (1 + widenPad) * 1.25 + 0.32) + lashExtraMargin
        ) + 6
      );
      const targetSize = Math.max(32, Math.ceil((neededHalf * 2) / 16) * 16);
      const halfSize = targetSize * 0.5;
      cache.size = targetSize;
      cache.halfSize = halfSize;
      const scx = halfSize;
      const scy = halfSize;

      // 1) Independently cached periocular skin cover patch (elliptical & fitted to eyelid height so it never bleeds into brow skin)
      const qCoverRx = Math.round(coverRx * 4);
      const qCoverRy = Math.round(coverRy * 4);
      const qCoverTilt = Math.round(coverTiltRad * 1000);
      if (
        !cache.coverValid ||
        !cache.coverCtx ||
        cache.coverSize !== targetSize ||
        cache.coverQRad !== qCoverRx ||
        cache.coverQRy !== qCoverRy ||
        cache.coverQTilt !== qCoverTilt ||
        cache.coverEr !== er ||
        cache.coverEg !== eg ||
        cache.coverEb !== eb
      ) {
        if (cache.coverCanvas.width !== targetSize || cache.coverCanvas.height !== targetSize) {
          cache.coverCanvas.width = targetSize;
          cache.coverCanvas.height = targetSize;
          cache.coverCtx = cache.coverCanvas.getContext('2d');
        } else if (!cache.coverCtx) {
          cache.coverCtx = cache.coverCanvas.getContext('2d');
        }
        const cCtx = cache.coverCtx;
        if (cCtx) {
          cCtx.clearRect(0, 0, targetSize, targetSize);
          cCtx.save();
          cCtx.translate(scx, scy);
          if (coverTiltRad !== 0) cCtx.rotate(coverTiltRad);
          cCtx.scale(coverRx, coverRy);
          const domeHiR = Math.min(255, er + 10);
          const domeHiG = Math.min(255, eg + 6);
          const domeHiB = Math.min(255, eb + 4);
          const cornerR = Math.max(0, Math.round(er * 0.87));
          const cornerG = Math.max(0, Math.round(eg * 0.84));
          const cornerB = Math.max(0, Math.round(eb * 0.85));
          const coverGrad = cCtx.createRadialGradient(0, -0.14, 0.08, 0, 0, 1);
          coverGrad.addColorStop(0, `rgb(${domeHiR}, ${domeHiG}, ${domeHiB})`);
          coverGrad.addColorStop(0.55, `rgb(${er}, ${eg}, ${eb})`);
          coverGrad.addColorStop(0.82, `rgba(${cornerR}, ${cornerG}, ${cornerB}, 0.94)`);
          coverGrad.addColorStop(1, `rgba(${cornerR}, ${cornerG}, ${cornerB}, 0)`);
          cCtx.fillStyle = coverGrad;
          cCtx.beginPath();
          cCtx.arc(0, 0, 1, 0, Math.PI * 2);
          cCtx.fill();
          cCtx.restore();
          cache.coverSize = targetSize;
          cache.coverQRad = qCoverRx;
          cache.coverQRy = qCoverRy;
          cache.coverQTilt = qCoverTilt;
          cache.coverEr = er;
          cache.coverEg = eg;
          cache.coverEb = eb;
          cache.coverValid = true;
        }
      }

      const drawX = cx - halfSize;
      const drawY = cy - halfSize;
      if (cache.coverValid) {
        ctx.drawImage(cache.coverCanvas, drawX, drawY);
      }

      // Cached Orbicularis Oculi Periocular Skin Compression, Duchenne Pretarsal Cushion & Crow's-Feet Fan (Zero per-frame alloc)
      const squintVal = Math.max(0, restingWithEmotion * 0.38, eye.squint, liveGazeActive ? (oc.squint ?? 0) : 0);
      const srcPx = sourcePixels;
      const perioActive =
        perioTension > 0.02 &&
        srcPx !== null &&
        srcPx !== undefined &&
        (squintVal > 0.05 || eyeLowerLidDrv > 0.04 || procerusNow > 0.12);
      if (perioActive && srcPx) {
        const qPerioSquint = Math.round(squintVal * 24);
        const qPerioLower = Math.round(eyeLowerLidDrv * 24);
        const qPerioProc = Math.round(procerusNow * 24);
        const qPerioTens = Math.round(perioTension * 20);
        const qPerioEyeR = Math.round(r * 4);
        const qPerioCx = Math.round(cx * 2);
        const qPerioCy = Math.round(cy * 2);

        const pCacheHit =
          cache.perioValid &&
          cache.perioCtx !== null &&
          cache.perioSourceRef === srcPx &&
          cache.perioSize === targetSize &&
          cache.perioQSquint === qPerioSquint &&
          cache.perioQLowerLid === qPerioLower &&
          cache.perioQProcerus === qPerioProc &&
          cache.perioQTension === qPerioTens &&
          cache.perioQEyeR === qPerioEyeR &&
          cache.perioQCx === qPerioCx &&
          cache.perioQCy === qPerioCy &&
          cache.perioGlassesVer === glassesVerEye &&
          cache.perioMouthStyle === mouthStyle;

        if (!pCacheHit) {
          if (ensureEyePerioBuffers(cache, targetSize) && cache.perioCtx && cache.perioImageData && cache.perioU32) {
            const pCtx = cache.perioCtx;
            const pImg = cache.perioImageData;
            const pU32 = cache.perioU32;
            const pOut = pImg.data;
            pU32.fill(0);

            let pMinX = targetSize;
            let pMaxX = -1;
            let pMinY = targetSize;
            let pMaxY = -1;

            const outSign = isLeftSide ? -1 : 1; // viewer-left eye outer corner is -x; viewer-right outer corner is +x
            const srcMaxX = width - 1.001;
            const srcMaxY = height - 1.001;
            const srcStride = width * 4;
            const styleMul = mouthStyle === 'lips' ? 1.0 : 0.38;
            const orbDrive = Math.min(
              1.35,
              (eyeLowerLidDrv * 0.92 + squintVal * 0.32 + procerusNow * 0.16) * perioTension * styleMul
            );
            const cfDrive = Math.min(1.35, squintVal * perioTension * styleMul);
            const invR = 1 / Math.max(4, r);
            const gLutE = glassesProtectEye ? glassesProtectEye.lut : null;
            const gMinXE = glassesProtectEye ? glassesProtectEye.minX : 0;
            const gMaxXE = glassesProtectEye ? glassesProtectEye.maxX : -1;
            const gMinYE = glassesProtectEye ? glassesProtectEye.minY : 0;
            const gMaxYE = glassesProtectEye ? glassesProtectEye.maxY : -1;

            const lxStart = Math.max(0, Math.floor(scx - r * 1.56));
            const lxEnd = Math.min(targetSize - 1, Math.ceil(scx + r * 1.56));
            const lyStart = Math.max(0, Math.floor(scy - r * 0.68));
            const lyEnd = Math.min(targetSize - 1, Math.ceil(scy + r * 1.28));

            for (let ly = lyStart; ly <= lyEnd; ly++) {
              const gyFloat = drawY + ly;
              const gyInt = Math.round(gyFloat);
              if (gyInt < 0 || gyInt >= height) continue;
              const v = (ly - scy) * invR;
              const rowGlasses = gLutE !== null && gyInt >= gMinYE && gyInt <= gMaxYE ? gyInt * width : -1;
              const baseRowIdx = ly * targetSize;

              for (let lx = lxStart; lx <= lxEnd; lx++) {
                const gxFloat = drawX + lx;
                const gxInt = Math.round(gxFloat);
                if (gxInt < 0 || gxInt >= width) continue;
                if (rowGlasses >= 0 && gxInt >= gMinXE && gxInt <= gMaxXE && gLutE![rowGlasses + gxInt] !== 0) {
                  continue;
                }

                const u = (lx - scx) * outSign * invR;
                const apVertScale = Math.max(0.64, mask.heightScale * 0.88);
                const apR = Math.hypot(u / 0.88, v / apVertScale);
                if (apR < 0.78) continue;
                const apMask = apR >= 1.08 ? 1 : (apR - 0.78) / 0.30;

                const latW =
                  u > 0.64 && u < 1.54 && v > -0.58 && v < 0.72
                    ? sampleBellLut(LUT_COS_BELL, Math.abs(u - 1.06) / 0.48) *
                      sampleBellLut(LUT_COS_BELL, Math.abs(v - 0.08) / 0.64)
                    : 0;
                const infW =
                  u > -0.82 && u < 0.92 && v > 0.46 && v < 1.24
                    ? sampleBellLut(LUT_COS_BELL, Math.abs(u - 0.05) / 0.88) *
                      sampleBellLut(LUT_COS_BELL, Math.abs(v - 0.84) / 0.40)
                    : 0;
                const zoneW = (latW > infW ? latW : infW) * apMask;
                if (zoneW <= 0.012) continue;

                // Physical skin compression: lateral canthus pulls toward eye corner; lower lid cushion lifts infraorbital skin
                const pullInPx = squintVal * perioTension * r * 0.14 * latW;
                const dxWarp = outSign * pullInPx * 0.85;
                const dyWarp =
                  (v - 0.06) * pullInPx * 0.45 +
                  eyeLowerLidDrv * perioTension * r * 0.15 * infW;

                const sx = gxFloat + dxWarp;
                const sy = gyFloat + dyWarp;
                const cxS = sx < 0 ? 0 : sx > srcMaxX ? srcMaxX : sx;
                const cyS = sy < 0 ? 0 : sy > srcMaxY ? srcMaxY : sy;
                const x0 = cxS | 0;
                const y0 = cyS | 0;
                const fx = cxS - x0;
                const fy = cyS - y0;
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

                let shade = 1.0;
                // Duchenne lower-lid orbicularis pretarsal cushion + infraorbital crease
                if (infW > 0.01 && orbDrive > 0.04) {
                  const uInfBell = sampleBellLut(LUT_COS_BELL, Math.min(1, Math.abs(u) / 0.84));
                  if (v > 0.54 && v < 0.82) {
                    const cushionBell = sampleBellLut(LUT_SIN_BELL, (v - 0.54) / 0.28);
                    shade += 0.064 * orbDrive * cushionBell * uInfBell;
                  }
                  const creaseDist = Math.abs(v - 0.89) / 0.11;
                  if (creaseDist < 1) {
                    shade -= 0.092 * orbDrive * sampleBellLut(LUT_COS_BELL, creaseDist) * uInfBell;
                  }
                }
                // Lateral canthus crow's-feet radial creases + subtle skin-ridge highlights
                if (latW > 0.01 && cfDrive > 0.05 && u > 0.82 && u < 1.48) {
                  const du = u - 0.88;
                  const uRayBell = sampleBellLut(LUT_COS_BELL, Math.min(1, Math.abs(u - 1.14) / 0.30));
                  const r1 = 0.02 - 0.36 * du - 0.12 * du * du;
                  const r2 = 0.08 + 0.04 * du;
                  const r3 = 0.14 + 0.42 * du + 0.10 * du * du;
                  const d1 = Math.abs(v - r1);
                  const d2 = Math.abs(v - r2);
                  const d3 = Math.abs(v - r3);
                  const minD = d1 < d2 ? (d1 < d3 ? d1 : d3) : d2 < d3 ? d2 : d3;
                  if (minD < 0.085) {
                    shade -= 0.132 * cfDrive * sampleBellLut(LUT_COS_BELL, minD / 0.085) * uRayBell * apMask;
                  } else if (minD < 0.16) {
                    const ridgePhase = (minD - 0.085) / 0.075;
                    shade += 0.028 * cfDrive * sampleBellLut(LUT_SIN_BELL, ridgePhase) * uRayBell * apMask;
                  }
                }

                if (shade < 0.74) shade = 0.74;
                else if (shade > 1.12) shade = 1.12;

                const pa00 = srcPx[i00 + 3];
                const pa10 = srcPx[i10 + 3];
                const pa01 = srcPx[i01 + 3];
                const pa11 = srcPx[i11 + 3];
                let rVal = 0;
                let gVal = 0;
                let bVal = 0;
                let srcAlphaNorm = 1;
                if ((pa00 & pa10 & pa01 & pa11) === 255) {
                  rVal =
                    (srcPx[i00] * w00 +
                      srcPx[i10] * w10 +
                      srcPx[i01] * w01 +
                      srcPx[i11] * w11) *
                    shade;
                  gVal =
                    (srcPx[i00 + 1] * w00 +
                      srcPx[i10 + 1] * w10 +
                      srcPx[i01 + 1] * w01 +
                      srcPx[i11 + 1] * w11) *
                    shade;
                  bVal =
                    (srcPx[i00 + 2] * w00 +
                      srcPx[i10 + 2] * w10 +
                      srcPx[i01 + 2] * w01 +
                      srcPx[i11 + 2] * w11) *
                    shade;
                } else {
                  const wpa00 = pa00 * w00;
                  const wpa10 = pa10 * w10;
                  const wpa01 = pa01 * w01;
                  const wpa11 = pa11 * w11;
                  const srcA = wpa00 + wpa10 + wpa01 + wpa11;
                  srcAlphaNorm = srcA / 255;
                  if (srcA > 0.5) {
                    const scaleShade = shade / srcA;
                    rVal =
                      (srcPx[i00] * wpa00 +
                        srcPx[i10] * wpa10 +
                        srcPx[i01] * wpa01 +
                        srcPx[i11] * wpa11) *
                      scaleShade;
                    gVal =
                      (srcPx[i00 + 1] * wpa00 +
                        srcPx[i10 + 1] * wpa10 +
                        srcPx[i01 + 1] * wpa01 +
                        srcPx[i11 + 1] * wpa11) *
                      scaleShade;
                    bVal =
                      (srcPx[i00 + 2] * wpa00 +
                        srcPx[i10 + 2] * wpa10 +
                        srcPx[i01 + 2] * wpa01 +
                        srcPx[i11 + 2] * wpa11) *
                      scaleShade;
                  }
                }

                const alphaOut = Math.round(255 * srcAlphaNorm * Math.min(1, zoneW * 1.85));
                if (alphaOut <= 0) continue;
                const oIdx = (baseRowIdx + lx) * 4;
                pOut[oIdx] = rVal > 255 ? 255 : rVal;
                pOut[oIdx + 1] = gVal > 255 ? 255 : gVal;
                pOut[oIdx + 2] = bVal > 255 ? 255 : bVal;
                pOut[oIdx + 3] = alphaOut;

                if (lx < pMinX) pMinX = lx;
                if (lx > pMaxX) pMaxX = lx;
                if (ly < pMinY) pMinY = ly;
                if (ly > pMaxY) pMaxY = ly;
              }
            }

            if (pMaxX >= pMinX && pMaxY >= pMinY) {
              const dw = pMaxX - pMinX + 1;
              const dh = pMaxY - pMinY + 1;
              pCtx.putImageData(pImg, 0, 0, pMinX, pMinY, dw, dh);
              cache.perioHasPixels = true;
              cache.perioDrawMinX = pMinX;
              cache.perioDrawMinY = pMinY;
              cache.perioDrawW = dw;
              cache.perioDrawH = dh;
            } else {
              cache.perioHasPixels = false;
              cache.perioDrawW = 0;
              cache.perioDrawH = 0;
            }
            cache.perioValid = true;
            cache.perioSourceRef = srcPx;
            cache.perioSize = targetSize;
            cache.perioQSquint = qPerioSquint;
            cache.perioQLowerLid = qPerioLower;
            cache.perioQProcerus = qPerioProc;
            cache.perioQTension = qPerioTens;
            cache.perioQEyeR = qPerioEyeR;
            cache.perioQCx = qPerioCx;
            cache.perioQCy = qPerioCy;
            cache.perioGlassesVer = glassesVerEye;
            cache.perioMouthStyle = mouthStyle;
          }
        }

        if (cache.perioHasPixels && cache.perioDrawW > 0 && cache.perioDrawH > 0) {
          ctx.drawImage(
            cache.perioCanvas,
            cache.perioDrawMinX,
            cache.perioDrawMinY,
            cache.perioDrawW,
            cache.perioDrawH,
            drawX + cache.perioDrawMinX,
            drawY + cache.perioDrawMinY,
            cache.perioDrawW,
            cache.perioDrawH
          );
        }
      }

      // Quantized keys ONLY for eyelid/mask/lash geometry (completely decoupled from gaze/pupil/catchlight!)
      const qR = Math.round(r * 4);
      const qClosure = Math.round(effectiveClosure * 150);
      const qWidthScale = Math.round(mask.widthScale * 100);
      const qHeightScale = Math.round(mask.heightScale * 100);
      const qUpperArch = Math.round(mask.upperArch * 100);
      const qUpperPeakX = Math.round(mask.upperPeakX * 100);
      const qLowerArch = Math.round(mask.lowerArch * 100);
      const qInnerLift = Math.round(mask.innerLift * 100);
      const qOuterLift = Math.round(mask.outerLift * 100);

      const [lashR, lashG, lashB] = lashEnabled ? parseCachedCssRgb(lash.color) : [24, 16, 22];
      const qLashLen = lashEnabled ? Math.round(lash.length * 100) : 0;
      const qLashDens = lashEnabled ? Math.round(lash.density) : 0;
      const qLashThick = lashEnabled ? Math.round(lash.thickness * 100) : 0;
      const qLashCurl = lashEnabled ? Math.round(lash.curl * 100) : 0;
      const qLashFlare = lashEnabled ? Math.round(lash.outerFlare * 100) : 0;
      const lashLower = lashEnabled && Boolean(lash.lowerLashes);
      const qLashLowerLen = lashLower ? Math.round(lash.lowerLength * 100) : 0;
      const qLashOpac = lashEnabled ? Math.round(lash.opacity * 100) : 0;

      const occCfg = cfg.perspectiveOcclusion;
      const occEnabled = Boolean(occCfg?.enabled);
      const occSide: 'inner' | 'outer' = occCfg?.side === 'outer' ? 'outer' : 'inner';
      const occQInset = occEnabled ? Math.round((occCfg?.inset ?? 0) * 100) : 0;
      const occQAngle = occEnabled ? Math.round((occCfg?.angleDeg ?? 0) * 10) : 0;
      const occQCurv = occEnabled ? Math.round((occCfg?.curvature ?? 0) * 100) : 0;

      const lidCacheHit =
        cache.lidValid &&
        cache.lidCtx !== null &&
        cache.lidCanvas.width === targetSize &&
        cache.lidCanvas.height === targetSize &&
        cache.qR === qR &&
        cache.qClosure === qClosure &&
        cache.qBrowShadow === qBrowShadow &&
        cache.qLidShadow === qLidShadow &&
        cache.hasCustomLidColor === hasCustomLidColor &&
        cache.hasCustomContour === hasCustomContour &&
        cache.qContourHash === qContourHash &&
        cache.er === er &&
        cache.eg === eg &&
        cache.eb === eb &&
        cache.mWidthScale === qWidthScale &&
        cache.mHeightScale === qHeightScale &&
        cache.mUpperArch === qUpperArch &&
        cache.mUpperPeakX === qUpperPeakX &&
        cache.mLowerArch === qLowerArch &&
        cache.mLowerPeakX === mask.lowerPeakX &&
        cache.mTiltDeg === mask.tiltDeg &&
        cache.mInnerLift === qInnerLift &&
        cache.mOuterLift === qOuterLift &&
        cache.mFeather === mask.feather &&
        cache.occEnabled === occEnabled &&
        cache.occSide === occSide &&
        cache.occQInset === occQInset &&
        cache.occQAngle === occQAngle &&
        cache.occQCurv === occQCurv &&
        cache.lashEnabled === lashEnabled &&
        cache.lashStyle === (lashEnabled ? lash.style : 'none') &&
        cache.qLashLen === qLashLen &&
        cache.qLashDens === qLashDens &&
        cache.qLashThick === qLashThick &&
        cache.qLashCurl === qLashCurl &&
        cache.qLashFlare === qLashFlare &&
        cache.lashLower === lashLower &&
        cache.qLashLowerLen === qLashLowerLen &&
        cache.lashR === lashR &&
        cache.lashG === lashG &&
        cache.lashB === lashB &&
        cache.qLashOpac === qLashOpac;

      if (!lidCacheHit) {
        if (cache.lidCanvas.width !== targetSize || cache.lidCanvas.height !== targetSize) {
          cache.lidCanvas.width = targetSize;
          cache.lidCanvas.height = targetSize;
          cache.lidCtx = cache.lidCanvas.getContext('2d');
        } else if (!cache.lidCtx) {
          cache.lidCtx = cache.lidCanvas.getContext('2d');
        }
        const sCtx = cache.lidCtx;
        if (!sCtx) return;

        sCtx.clearRect(0, 0, targetSize, targetSize);

        const maskBez = computeEyeMaskBezierInto(
          scx,
          scy,
          r,
          eye.side,
          _browLinkedEyeCfgScratch,
          effectiveClosure,
          cache.maskBez
        );

        cache.hasCustomContour = hasCustomContour;
        cache.qContourHash = qContourHash;
        if (hasCustomContour) {
          const cIn = isLeftSide ? flmEye.leftEyeInner : flmEye.rightEyeInner;
          const cOut = isLeftSide ? flmEye.leftEyeOuter : flmEye.rightEyeOuter;
          const cTop = isLeftSide ? flmEye.leftEyeTop : flmEye.rightEyeTop;
          const cBot = isLeftSide ? flmEye.leftEyeBottom : flmEye.rightEyeBottom;
          const uQ1 = isLeftSide ? flmEye.leftUpperLidQ1 : flmEye.rightUpperLidQ1;
          const uQ2 = isLeftSide ? flmEye.leftUpperLidQ2 : flmEye.rightUpperLidQ2;
          const lQ1 = isLeftSide ? flmEye.leftLowerLidQ1 : flmEye.rightLowerLidQ1;
          const lQ2 = isLeftSide ? flmEye.leftLowerLidQ2 : flmEye.rightLowerLidQ2;
          const uEx = isLeftSide ? landmarks.leftUpperLidExtra : landmarks.rightUpperLidExtra;
          const lEx = isLeftSide ? landmarks.leftLowerLidExtra : landmarks.rightLowerLidExtra;
          const eyeAnchorPx = isLeftSide ? landmarks.leftEye : landmarks.rightEye;
          const n2px = size / 1000;
          const inX = scx + (cIn.x - eyeAnchorPx.x) * n2px;
          const inY = scy + (cIn.y - eyeAnchorPx.y) * n2px;
          const outX = scx + (cOut.x - eyeAnchorPx.x) * n2px;
          const outY = scy + (cOut.y - eyeAnchorPx.y) * n2px;
          const chDx = outX - inX;
          const chDy = outY - inY;
          const chLen = Math.max(4, Math.hypot(chDx, chDy));
          const ux = chDx / chLen;
          const uy = chDy / chLen;
          const browWidenShiftY = -avgBrowDrv * 0.14 * r * eyeMuscleLinkScale;
          let upCount = 0;
          let loCount = 0;
          const insertSortedLid = (
            arrX: Float32Array,
            arrY: Float32Array,
            arrProj: Float32Array,
            count: number,
            pt: Point2D,
            dyMod: number
          ): number => {
            if (count >= 18) return count;
            const px = scx + (pt.x - eyeAnchorPx.x) * n2px;
            const py = scy + (pt.y - eyeAnchorPx.y) * n2px + dyMod;
            const pr = (px - inX) * ux + (py - inY) * uy;
            let k = count;
            while (k > 0 && arrProj[k - 1] > pr) {
              arrX[k] = arrX[k - 1];
              arrY[k] = arrY[k - 1];
              arrProj[k] = arrProj[k - 1];
              k--;
            }
            arrX[k] = px;
            arrY[k] = py;
            arrProj[k] = pr;
            return count + 1;
          };
          upCount = insertSortedLid(_eyeCtrlUpX, _eyeCtrlUpY, _eyeCtrlUpProj, upCount, cIn, 0);
          upCount = insertSortedLid(_eyeCtrlUpX, _eyeCtrlUpY, _eyeCtrlUpProj, upCount, uQ1, browWidenShiftY * 0.72);
          upCount = insertSortedLid(_eyeCtrlUpX, _eyeCtrlUpY, _eyeCtrlUpProj, upCount, cTop, browWidenShiftY);
          upCount = insertSortedLid(_eyeCtrlUpX, _eyeCtrlUpY, _eyeCtrlUpProj, upCount, uQ2, browWidenShiftY * 0.72);
          if (uEx) {
            for (let ei = 0; ei < uEx.length; ei++) {
              upCount = insertSortedLid(_eyeCtrlUpX, _eyeCtrlUpY, _eyeCtrlUpProj, upCount, uEx[ei], browWidenShiftY * 0.65);
            }
          }
          upCount = insertSortedLid(_eyeCtrlUpX, _eyeCtrlUpY, _eyeCtrlUpProj, upCount, cOut, 0);

          loCount = insertSortedLid(_eyeCtrlLoX, _eyeCtrlLoY, _eyeCtrlLoProj, loCount, cIn, 0);
          loCount = insertSortedLid(_eyeCtrlLoX, _eyeCtrlLoY, _eyeCtrlLoProj, loCount, lQ1, 0);
          loCount = insertSortedLid(_eyeCtrlLoX, _eyeCtrlLoY, _eyeCtrlLoProj, loCount, cBot, 0);
          loCount = insertSortedLid(_eyeCtrlLoX, _eyeCtrlLoY, _eyeCtrlLoProj, loCount, lQ2, 0);
          if (lEx) {
            for (let ei = 0; ei < lEx.length; ei++) {
              loCount = insertSortedLid(_eyeCtrlLoX, _eyeCtrlLoY, _eyeCtrlLoProj, loCount, lEx[ei], 0);
            }
          }
          loCount = insertSortedLid(_eyeCtrlLoX, _eyeCtrlLoY, _eyeCtrlLoProj, loCount, cOut, 0);

          evalCatmullRomChainZeroAlloc(_eyeCtrlUpX, _eyeCtrlUpY, upCount, _eyeBaseUpX, _eyeBaseUpY, EYE_CONTOUR_HALF_SAMPLES);
          evalCatmullRomChainZeroAlloc(_eyeCtrlLoX, _eyeCtrlLoY, loCount, _eyeBaseLoX, _eyeBaseLoY, EYE_CONTOUR_HALF_SAMPLES);

          const occFrac = occEnabled ? Math.max(0, Math.min(0.85, occCfg?.inset ?? 0)) : 0;
          const occTanTilt = occEnabled ? Math.tan(((occCfg?.angleDeg ?? 0) * Math.PI) / 180) : 0;
          const inToOutDir = outX >= inX ? 1 : -1;
          const occTargetInnerClip = occSide === 'inner';
          const occWallBaseX = occTargetInnerClip
            ? inX + inToOutDir * chLen * occFrac
            : outX - inToOutDir * chLen * occFrac;
          const keepGreaterThanWall = occTargetInnerClip ? inToOutDir > 0 : inToOutDir < 0;

          const clEff = Math.max(-0.35, Math.min(1, effectiveClosure));
          const upCloseBlend = clEff >= 0 ? clEff * 0.78 : clEff * 0.25;
          const loCloseBlend = Math.min(
            0.55,
            (clEff >= 0 ? clEff * 0.22 : -clEff * 0.08) + eyeLowerLidDrv * 0.22
          );
          for (let i = 0; i < EYE_CONTOUR_HALF_SAMPLES; i++) {
            const bxUp = _eyeBaseUpX[i];
            const byUp = _eyeBaseUpY[i];
            const bxLo = _eyeBaseLoX[i];
            const byLo = _eyeBaseLoY[i];
            let fxUp = bxUp + (bxLo - bxUp) * upCloseBlend;
            let fyUp = byUp + (byLo - byUp) * upCloseBlend;
            let fxLo = bxLo + (bxUp - bxLo) * loCloseBlend;
            let fyLo = byLo + (byUp - byLo) * loCloseBlend;
            if (occEnabled && occFrac > 0.01) {
              const wallUp = occWallBaseX + (fyUp - scy) * occTanTilt;
              const wallLo = occWallBaseX + (fyLo - scy) * occTanTilt;
              if (keepGreaterThanWall ? fxUp < wallUp : fxUp > wallUp) fxUp = wallUp;
              if (keepGreaterThanWall ? fxLo < wallLo : fxLo > wallLo) fxLo = wallLo;
            }
            cache.contourX[i] = fxUp;
            cache.contourY[i] = fyUp;
            // Store lower outer->inner in indices EYE_CONTOUR_HALF_SAMPLES..2*EYE_CONTOUR_HALF_SAMPLES-1
            const revIdx = EYE_CONTOUR_HALF_SAMPLES + (EYE_CONTOUR_HALF_SAMPLES - 1 - i);
            cache.contourX[revIdx] = fxLo;
            cache.contourY[revIdx] = fyLo;
          }
          cache.contourUpperCount = EYE_CONTOUR_HALF_SAMPLES;
          cache.contourCount = EYE_CONTOUR_HALF_SAMPLES * 2;
        } else {
          cache.contourUpperCount = 0;
          cache.contourCount = 0;
        }

        // Soft upper-eyelid orbital shading + brow-hood shadow + closure tint (clipped inside eye mask)
        if (effectiveClosure < 0.985) {
          const scleraR = Math.max(r * 1.15, maskSpanR * 1.15);
          sCtx.save();
          traceCachedEyeAperturePath(sCtx, cache);
          sCtx.clip();

          let topShadY =
            Math.min(maskBez.inner.y, maskBez.outer.y, maskBez.upperPeak.y) - r * 0.06;
          let botShadY =
            Math.max(maskBez.inner.y, maskBez.outer.y, maskBez.lowerTrough.y) + r * 0.06;
          if (hasCustomContour && cache.contourCount >= 6) {
            let minY = cache.contourY[0];
            let maxY = cache.contourY[0];
            for (let i = 1; i < cache.contourCount; i++) {
              if (cache.contourY[i] < minY) minY = cache.contourY[i];
              if (cache.contourY[i] > maxY) maxY = cache.contourY[i];
            }
            topShadY = minY - r * 0.06;
            botShadY = maxY + r * 0.06;
          }
          const browHoodShade = Math.min(0.26, browFurrowNow * eyeMuscleLinkScale * 0.16);
          const shadSpan = Math.max(
            4,
            (botShadY - topShadY) * (0.42 + effectiveClosure * 0.36 + browHoodShade * 0.65)
          );
          const lidShadowAlpha = Math.min(
            0.78,
            (0.28 + effectiveClosure * 0.24 + browHoodShade) * lidShadowMul
          );
          if (lidShadowAlpha > 0.01) {
            const shadR = Math.round(er * 0.22 + 12);
            const shadG = Math.round(eg * 0.16 + 8);
            const shadB = Math.round(eb * 0.22 + 14);
            const lidShadowGrad = sCtx.createLinearGradient(
              scx,
              topShadY,
              scx,
              topShadY + shadSpan
            );
            lidShadowGrad.addColorStop(
              0,
              `rgba(${shadR}, ${shadG}, ${shadB}, ${lidShadowAlpha.toFixed(3)})`
            );
            lidShadowGrad.addColorStop(1, `rgba(${shadR}, ${shadG}, ${shadB}, 0)`);
            sCtx.fillStyle = lidShadowGrad;
            sCtx.fillRect(scx - scleraR, topShadY, scleraR * 2, shadSpan);
          }

          if (effectiveClosure > 0.03) {
            // Subtle curved lower-lid upward ambient dimming + upper lid depth tint (avoids flat tint box)
            const curShadR = Math.round(er * 0.28 + 14);
            const curShadG = Math.round(eg * 0.20 + 10);
            const curShadB = Math.round(eb * 0.24 + 14);
            const closeArcSpan = Math.max(4, (botShadY - topShadY) * (0.48 + effectiveClosure * 0.36));
            const midBlinkShadow = sCtx.createLinearGradient(scx, topShadY, scx, topShadY + closeArcSpan);
            midBlinkShadow.addColorStop(0, `rgba(${curShadR}, ${curShadG}, ${curShadB}, ${Math.min(0.62, effectiveClosure * 0.56).toFixed(3)})`);
            midBlinkShadow.addColorStop(0.65, `rgba(${er}, ${eg}, ${eb}, ${Math.min(0.32, effectiveClosure * 0.26).toFixed(3)})`);
            midBlinkShadow.addColorStop(1, 'rgba(0, 0, 0, 0)');
            sCtx.fillStyle = midBlinkShadow;
            sCtx.fillRect(scx - scleraR, topShadY, scleraR * 2, closeArcSpan);
          }

          sCtx.restore();
        }

        // Subtle supratarsal eyelid crease fold above the descending upper lid during blinks / closure
        if (effectiveClosure > 0.14 && !hasCustomLidColor) {
          const creaseVis = Math.min(1, (effectiveClosure - 0.14) / 0.65);
          const creaseAlpha = (0.14 + 0.18 * creaseVis) * Math.max(0.4, lidShadowMul);
          const crR = Math.max(0, Math.round(er * 0.42));
          const crG = Math.max(0, Math.round(eg * 0.34));
          const crB = Math.max(0, Math.round(eb * 0.36));
          const creaseLift = r * (0.16 + 0.10 * creaseVis);
          sCtx.save();
          sCtx.lineCap = 'round';
          sCtx.lineJoin = 'round';
          sCtx.strokeStyle = `rgba(${crR}, ${crG}, ${crB}, ${creaseAlpha.toFixed(3)})`;
          sCtx.lineWidth = Math.max(0.8, r * 0.036);
          sCtx.beginPath();
          if (hasCustomContour && cache.contourUpperCount >= 4) {
            const cStart = Math.max(1, Math.floor(cache.contourUpperCount * 0.12));
            const cEnd = Math.min(cache.contourUpperCount - 2, Math.ceil(cache.contourUpperCount * 0.88));
            sCtx.moveTo(cache.contourX[cStart], cache.contourY[cStart] - creaseLift * 0.45);
            for (let i = cStart + 1; i <= cEnd; i++) {
              const frac = (i - cStart) / Math.max(1, cEnd - cStart);
              const arc = Math.sin(frac * Math.PI);
              sCtx.lineTo(cache.contourX[i], cache.contourY[i] - creaseLift * (0.45 + 0.55 * arc));
            }
          } else {
            const crInX = maskBez.inner.x + (maskBez.upperPeak.x - maskBez.inner.x) * 0.14;
            const crInY = maskBez.inner.y + (maskBez.upperPeak.y - maskBez.inner.y) * 0.14 - creaseLift * 0.45;
            const crOutX = maskBez.outer.x + (maskBez.upperPeak.x - maskBez.outer.x) * 0.14;
            const crOutY = maskBez.outer.y + (maskBez.upperPeak.y - maskBez.outer.y) * 0.14 - creaseLift * 0.45;
            sCtx.moveTo(crInX, crInY);
            sCtx.bezierCurveTo(
              maskBez.u1c1.x,
              maskBez.u1c1.y - creaseLift * 0.85,
              maskBez.u1c2.x,
              maskBez.u1c2.y - creaseLift,
              maskBez.upperPeak.x,
              maskBez.upperPeak.y - creaseLift
            );
            sCtx.bezierCurveTo(
              maskBez.u2c1.x,
              maskBez.u2c1.y - creaseLift,
              maskBez.u2c2.x,
              maskBez.u2c2.y - creaseLift * 0.85,
              crOutX,
              crOutY
            );
          }
          sCtx.stroke();
          sCtx.restore();
        }

        // Custom Eyelid Color upper-lid tint / eyeshadow blend outside & along the upper aperture
        if (hasCustomLidColor) {
          sCtx.save();
          sCtx.lineCap = 'round';
          sCtx.lineJoin = 'round';
          if (hasCustomContour && cache.contourUpperCount >= 4) {
            sCtx.strokeStyle = `rgba(${er}, ${eg}, ${eb}, 0.34)`;
            sCtx.lineWidth = Math.max(2.0, r * 0.28);
            sCtx.beginPath();
            sCtx.moveTo(cache.contourX[0], cache.contourY[0] - r * 0.10);
            for (let i = 1; i < cache.contourUpperCount; i++) {
              sCtx.lineTo(cache.contourX[i], cache.contourY[i] - r * 0.14);
            }
            sCtx.stroke();

            sCtx.strokeStyle = `rgba(${er}, ${eg}, ${eb}, 0.56)`;
            sCtx.lineWidth = Math.max(1.2, r * 0.12);
            sCtx.beginPath();
            sCtx.moveTo(cache.contourX[0], cache.contourY[0] - r * 0.04);
            for (let i = 1; i < cache.contourUpperCount; i++) {
              sCtx.lineTo(cache.contourX[i], cache.contourY[i] - r * 0.06);
            }
            sCtx.stroke();
          } else {
            // Soft outer upper-eyelid band shifted slightly upward into the crease zone
            sCtx.strokeStyle = `rgba(${er}, ${eg}, ${eb}, 0.34)`;
            sCtx.lineWidth = Math.max(2.0, r * 0.28);
            sCtx.beginPath();
            sCtx.moveTo(maskBez.inner.x, maskBez.inner.y - r * 0.08);
            sCtx.bezierCurveTo(
              maskBez.u1c1.x,
              maskBez.u1c1.y - r * 0.14,
              maskBez.u1c2.x,
              maskBez.u1c2.y - r * 0.16,
              maskBez.upperPeak.x,
              maskBez.upperPeak.y - r * 0.15
            );
            sCtx.bezierCurveTo(
              maskBez.u2c1.x,
              maskBez.u2c1.y - r * 0.16,
              maskBez.u2c2.x,
              maskBez.u2c2.y - r * 0.14,
              maskBez.outer.x,
              maskBez.outer.y - r * 0.08
            );
            sCtx.stroke();

            sCtx.strokeStyle = `rgba(${er}, ${eg}, ${eb}, 0.56)`;
            sCtx.lineWidth = Math.max(1.2, r * 0.12);
            sCtx.beginPath();
            sCtx.moveTo(maskBez.inner.x, maskBez.inner.y - r * 0.03);
            sCtx.bezierCurveTo(
              maskBez.u1c1.x,
              maskBez.u1c1.y - r * 0.06,
              maskBez.u1c2.x,
              maskBez.u1c2.y - r * 0.07,
              maskBez.upperPeak.x,
              maskBez.upperPeak.y - r * 0.06
            );
            sCtx.bezierCurveTo(
              maskBez.u2c1.x,
              maskBez.u2c1.y - r * 0.07,
              maskBez.u2c2.x,
              maskBez.u2c2.y - r * 0.06,
              maskBez.outer.x,
              maskBez.outer.y - r * 0.03
            );
            sCtx.stroke();
          }
          sCtx.restore();
        }

        // Natural feathered mask edge blending + tapered anatomical lash contours
        const feather = mask.feather;
        if (feather > 0.04 && effectiveClosure < 0.985) {
          sCtx.save();
          traceCachedEyeAperturePath(sCtx, cache);
          sCtx.lineJoin = 'round';
          sCtx.lineCap = 'round';
          sCtx.strokeStyle = `rgba(${er}, ${eg}, ${eb}, ${(0.28 * feather).toFixed(3)})`;
          sCtx.lineWidth = Math.max(1.2, r * (0.04 + 0.14 * feather));
          sCtx.stroke();

          sCtx.strokeStyle = `rgba(${er}, ${eg}, ${eb}, ${(0.54 * feather).toFixed(3)})`;
          sCtx.lineWidth = Math.max(0.8, r * (0.018 + 0.052 * feather));
          sCtx.stroke();
          sCtx.restore();
        }

        // Upper lash contour + soft lower lid rim + optional customizable eyelashes
        sCtx.save();
        sCtx.lineCap = 'round';
        sCtx.lineJoin = 'round';

        if (effectiveClosure < 0.985) {
          sCtx.strokeStyle = lashEnabled
            ? `rgba(${lashR}, ${lashG}, ${lashB}, ${(0.28 * lash.opacity).toFixed(3)})`
            : 'rgba(42, 26, 30, 0.22)';
          sCtx.lineWidth = Math.max(0.75, r * (lashEnabled ? 0.032 : 0.026));
          sCtx.beginPath();
          if (hasCustomContour && cache.contourCount > cache.contourUpperCount + 2) {
            const loStart = cache.contourUpperCount;
            sCtx.moveTo(cache.contourX[loStart], cache.contourY[loStart]);
            for (let i = loStart + 1; i < cache.contourCount; i++) {
              sCtx.lineTo(cache.contourX[i], cache.contourY[i]);
            }
          } else {
            sCtx.moveTo(maskBez.outer.x, maskBez.outer.y);
            sCtx.bezierCurveTo(
              maskBez.l1c1.x,
              maskBez.l1c1.y,
              maskBez.l1c2.x,
              maskBez.l1c2.y,
              maskBez.lowerTrough.x,
              maskBez.lowerTrough.y
            );
            sCtx.bezierCurveTo(
              maskBez.l2c1.x,
              maskBez.l2c1.y,
              maskBez.l2c2.x,
              maskBez.l2c2.y,
              maskBez.inner.x,
              maskBez.inner.y
            );
          }
          sCtx.stroke();
        }

        const baseLashAlpha = 0.44 + effectiveClosure * 0.34;
        const rootAlpha = lashEnabled
          ? Math.max(baseLashAlpha, Math.min(1, lash.opacity * 0.96))
          : baseLashAlpha;
        sCtx.strokeStyle = lashEnabled
          ? `rgba(${lashR}, ${lashG}, ${lashB}, ${rootAlpha.toFixed(3)})`
          : `rgba(24, 16, 22, ${rootAlpha.toFixed(3)})`;
        const rootThicknessBoost = lashEnabled
          ? (lash.style === 'anime' ? 1.55 : lash.style === 'dramatic' ? 1.45 : 1.18) *
            (0.75 + 0.35 * lash.thickness)
          : 1.0;
        sCtx.lineWidth = Math.max(1.0, r * (0.048 + effectiveClosure * 0.028) * rootThicknessBoost);
        sCtx.beginPath();
        if (hasCustomContour && cache.contourUpperCount >= 4) {
          sCtx.moveTo(cache.contourX[0], cache.contourY[0]);
          for (let i = 1; i < cache.contourUpperCount; i++) {
            sCtx.lineTo(cache.contourX[i], cache.contourY[i]);
          }
        } else {
          sCtx.moveTo(maskBez.inner.x, maskBez.inner.y);
          sCtx.bezierCurveTo(
            maskBez.u1c1.x,
            maskBez.u1c1.y,
            maskBez.u1c2.x,
            maskBez.u1c2.y,
            maskBez.upperPeak.x,
            maskBez.upperPeak.y
          );
          sCtx.bezierCurveTo(
            maskBez.u2c1.x,
            maskBez.u2c1.y,
            maskBez.u2c2.x,
            maskBez.u2c2.y,
            maskBez.outer.x,
            maskBez.outer.y
          );
        }
        sCtx.stroke();

        // Optional tapered vector eyelashes along upper & lower eyelid rims (sprite-cached)
        if (lashEnabled && lash.opacity > 0.02 && lash.length > 0.05) {
          const sideSign = eye.side === 'left' ? -1 : 1;
          const clClamp = Math.max(0, Math.min(1, effectiveClosure));
          const count = Math.max(4, Math.min(36, Math.round(lash.density)));
          const isAnime = lash.style === 'anime';
          const isWispy = lash.style === 'wispy';
          const isDramatic = lash.style === 'dramatic';
          const isLowerAccent = lash.style === 'lower-accent';

          sCtx.fillStyle = `rgba(${lashR}, ${lashG}, ${lashB}, ${Math.min(1, lash.opacity).toFixed(3)})`;
          for (let i = 0; i < count; i++) {
            const uFrac = count === 1 ? 0.5 : i / (count - 1);
            const u = 0.07 + uFrac * 0.89;
            if (hasCustomContour && cache.contourUpperCount >= 4) {
              evalEyeContourPointTangent(cache, true, u, _lashPtScratch);
            } else if (u <= 0.5) {
              const tSeg = u * 2;
              evalCubicBezierPointTangent(
                maskBez.inner.x,
                maskBez.inner.y,
                maskBez.u1c1.x,
                maskBez.u1c1.y,
                maskBez.u1c2.x,
                maskBez.u1c2.y,
                maskBez.upperPeak.x,
                maskBez.upperPeak.y,
                tSeg,
                _lashPtScratch
              );
            } else {
              const tSeg = (u - 0.5) * 2;
              evalCubicBezierPointTangent(
                maskBez.upperPeak.x,
                maskBez.upperPeak.y,
                maskBez.u2c1.x,
                maskBez.u2c1.y,
                maskBez.u2c2.x,
                maskBez.u2c2.y,
                maskBez.outer.x,
                maskBez.outer.y,
                tSeg,
                _lashPtScratch
              );
            }

            const tLen = Math.hypot(_lashPtScratch.tx, _lashPtScratch.ty);
            if (tLen < 0.001) continue;
            const txN = _lashPtScratch.tx / tLen;
            const tyN = _lashPtScratch.ty / tLen;
            // Side- & closure-invariant outward upper-lid normal
            const nx0 = (sideSign * _lashPtScratch.ty) / tLen;
            const ny0 = (-sideSign * _lashPtScratch.tx) / tLen;

            // Sweep upper lashes gracefully outward and DOWNWARD (+y) onto cheek as eyelid closes
            const sweepAngle = clClamp * 2.52 * sideSign;
            const cosSw = Math.cos(sweepAngle);
            const sinSw = Math.sin(sweepAngle);
            const nx = nx0 * cosSw - ny0 * sinSw;
            const ny = nx0 * sinSw + ny0 * cosSw;

            // Length profile along eye width + style modulation + outer corner wing flare
            const innerTaper = Math.sin(Math.min(1, u * 1.15) * Math.PI * 0.5);
            const wingBoost = 1 + lash.outerFlare * 0.72 * Math.pow(u, 1.45);
            const clusterMod = isWispy
              ? i % 3 === 0
                ? 1.28
                : i % 2 === 0
                  ? 0.72
                  : 0.96
              : isAnime
                ? 1.05 + (i % 2) * 0.14
                : 0.88 + 0.24 * Math.sin(i * 2.17);
            // Mid-blink lashes point toward viewer camera so they foreshorten cleanly before extending downward
            const blinkForeshorten = 1 - Math.sin(clClamp * Math.PI) * 0.28 - clClamp * 0.14;
            const lenPx =
              r *
              0.34 *
              lash.length *
              innerTaper *
              wingBoost *
              clusterMod *
              blinkForeshorten *
              (isLowerAccent ? 0.85 : 1.0);

            const fanOut = sideSign * ((u - 0.36) * 0.48 + lash.outerFlare * 0.32 * u * u) * (1 - clClamp * 0.35);
            const dirX = nx + txN * fanOut * sideSign;
            const dirY = ny + tyN * fanOut * sideSign;
            const dirLen = Math.hypot(dirX, dirY) || 1;
            const dux = dirX / dirLen;
            const duy = dirY / dirLen;

            // Curl lifts tip toward upward/outward arc when open, flattening naturally when eye is shut
            const curlBend = (lash.curl - 0.25) * lenPx * (isDramatic ? 0.36 : 0.28) * (1 - clClamp * 0.82);
            const midX = _lashPtScratch.x + dux * (lenPx * 0.52) - txN * sideSign * curlBend * 0.22;
            const midY = _lashPtScratch.y + duy * (lenPx * 0.52) - Math.abs(curlBend) * 0.12 * (1 - clClamp);
            const tipX = _lashPtScratch.x + dux * lenPx + txN * sideSign * (lash.outerFlare * lenPx * 0.14);
            const tipY = _lashPtScratch.y + duy * lenPx - curlBend * 0.45 * (1 - clClamp);

            const baseHalfW = Math.max(
              0.45,
              r * (isAnime ? 0.056 : isDramatic ? 0.036 : 0.024) * lash.thickness * (0.75 + 0.25 * u)
            );
            const rx = txN * baseHalfW;
            const ry = tyN * baseHalfW;

            sCtx.beginPath();
            sCtx.moveTo(_lashPtScratch.x - rx, _lashPtScratch.y - ry);
            sCtx.quadraticCurveTo(midX - rx * 0.35, midY - ry * 0.35, tipX, tipY);
            sCtx.quadraticCurveTo(midX + rx * 0.35, midY + ry * 0.35, _lashPtScratch.x + rx, _lashPtScratch.y + ry);
            sCtx.closePath();
            sCtx.fill();
          }

          // Optional lower lashes along outer-to-inner lower lid curve (fade smoothly on blink)
          if (lash.lowerLashes && lash.lowerLength > 0.05 && clClamp < 0.85) {
            const lowerVis = Math.min(1, (1 - clClamp / 0.85) * 1.15);
            const lowCount = Math.max(3, Math.round(count * (isLowerAccent ? 0.72 : 0.48)));
            sCtx.fillStyle = `rgba(${lashR}, ${lashG}, ${lashB}, ${(lash.opacity * 0.78 * lowerVis).toFixed(3)})`;
            for (let i = 0; i < lowCount; i++) {
              const uFrac = lowCount === 1 ? 0.5 : i / (lowCount - 1);
              // Concentrate lower lashes on outer 78% of lower rim (u = 0.06..0.78 where s0 is outer->trough)
              const u = 0.06 + uFrac * 0.72;
              if (hasCustomContour && cache.contourCount > cache.contourUpperCount + 2) {
                evalEyeContourPointTangent(cache, false, u, _lashPtScratch);
              } else if (u <= 0.5) {
                evalCubicBezierPointTangent(
                  maskBez.outer.x,
                  maskBez.outer.y,
                  maskBez.l1c1.x,
                  maskBez.l1c1.y,
                  maskBez.l1c2.x,
                  maskBez.l1c2.y,
                  maskBez.lowerTrough.x,
                  maskBez.lowerTrough.y,
                  u * 2,
                  _lashPtScratch
                );
              } else {
                evalCubicBezierPointTangent(
                  maskBez.lowerTrough.x,
                  maskBez.lowerTrough.y,
                  maskBez.l2c1.x,
                  maskBez.l2c1.y,
                  maskBez.l2c2.x,
                  maskBez.l2c2.y,
                  maskBez.inner.x,
                  maskBez.inner.y,
                  (u - 0.5) * 2,
                  _lashPtScratch
                );
              }
              const tLen = Math.hypot(_lashPtScratch.tx, _lashPtScratch.ty);
              if (tLen < 0.001) continue;
              const txN = _lashPtScratch.tx / tLen;
              const tyN = _lashPtScratch.ty / tLen;
              const nx = (sideSign * _lashPtScratch.ty) / tLen;
              const ny = (-sideSign * _lashPtScratch.tx) / tLen;
              const outerRamp = 1 - uFrac * 0.45 + lash.outerFlare * 0.25 * (1 - uFrac);
              const lowLen =
                r *
                0.19 *
                lash.lowerLength *
                Math.max(0.4, lash.length * 0.75) *
                outerRamp *
                (isLowerAccent ? 1.32 : 1.0);
              const tipX = _lashPtScratch.x + nx * lowLen + sideSign * (0.25 * (1 - uFrac) * lowLen);
              const tipY = _lashPtScratch.y + ny * lowLen;
              const baseHalfW = Math.max(
                0.35,
                r * (isLowerAccent ? 0.026 : 0.018) * lash.thickness
              );
              sCtx.beginPath();
              sCtx.moveTo(_lashPtScratch.x - txN * baseHalfW, _lashPtScratch.y - tyN * baseHalfW);
              sCtx.lineTo(tipX, tipY);
              sCtx.lineTo(_lashPtScratch.x + txN * baseHalfW, _lashPtScratch.y + tyN * baseHalfW);
              sCtx.closePath();
              sCtx.fill();
            }
          }
        }
        sCtx.restore();

        cache.lidValid = true;
        cache.qR = qR;
        cache.qClosure = qClosure;
        cache.qBrowShadow = qBrowShadow;
        cache.qLidShadow = qLidShadow;
        cache.hasCustomLidColor = hasCustomLidColor;
        cache.er = er;
        cache.eg = eg;
        cache.eb = eb;
        cache.mWidthScale = qWidthScale;
        cache.mHeightScale = qHeightScale;
        cache.mUpperArch = qUpperArch;
        cache.mUpperPeakX = qUpperPeakX;
        cache.mLowerArch = qLowerArch;
        cache.mLowerPeakX = mask.lowerPeakX;
        cache.mTiltDeg = mask.tiltDeg;
        cache.mInnerLift = qInnerLift;
        cache.mOuterLift = qOuterLift;
        cache.mFeather = mask.feather;
        cache.occEnabled = occEnabled;
        cache.occSide = occSide;
        cache.occQInset = occQInset;
        cache.occQAngle = occQAngle;
        cache.occQCurv = occQCurv;
        cache.lashEnabled = lashEnabled;
        cache.lashStyle = lashEnabled ? lash.style : 'none';
        cache.qLashLen = qLashLen;
        cache.qLashDens = qLashDens;
        cache.qLashThick = qLashThick;
        cache.qLashCurl = qLashCurl;
        cache.qLashFlare = qLashFlare;
        cache.lashLower = lashLower;
        cache.qLashLowerLen = qLashLowerLen;
        cache.lashR = lashR;
        cache.lashG = lashG;
        cache.lashB = lashB;
        cache.qLashOpac = qLashOpac;
      }

      // 2) Independently cached sclera + iris/pupil composited inside clipped eye aperture at exact sub-pixel float (offsetX, offsetY)
      if (effectiveClosure < 0.985) {
        const scleraR = Math.max(r * 1.15, maskSpanR * 1.15);
        const qScleraSpan = Math.round(scleraR * 2);
        const customScleraHex =
          typeof cfg.scleraColor === 'string' && /^#[0-9a-fA-F]{6}$/.test(cfg.scleraColor)
            ? cfg.scleraColor
            : null;
        const hasCustomSclera = Boolean(customScleraHex);
        const [sr, sg, sb] = customScleraHex ? parseCachedCssRgb(customScleraHex) : [255, 255, 255];
        if (
          !cache.scleraValid ||
          !cache.scleraCtx ||
          cache.scleraSize !== targetSize ||
          cache.scleraQR !== qR ||
          cache.scleraQSpan !== qScleraSpan ||
          cache.hasCustomSclera !== hasCustomSclera ||
          cache.scleraR !== sr ||
          cache.scleraG !== sg ||
          cache.scleraB !== sb
        ) {
          if (cache.scleraCanvas.width !== targetSize || cache.scleraCanvas.height !== targetSize) {
            cache.scleraCanvas.width = targetSize;
            cache.scleraCanvas.height = targetSize;
            cache.scleraCtx = cache.scleraCanvas.getContext('2d');
          } else if (!cache.scleraCtx) {
            cache.scleraCtx = cache.scleraCanvas.getContext('2d');
          }
          const scCtx = cache.scleraCtx;
          if (scCtx) {
            scCtx.clearRect(0, 0, targetSize, targetSize);
            const scleraGrad = scCtx.createRadialGradient(
              scx,
              scy - r * 0.1,
              r * 0.1,
              scx,
              scy,
              scleraR
            );
            if (hasCustomSclera) {
              const lum = 0.299 * sr + 0.587 * sg + 0.114 * sb;
              const hiBoost = lum < 80 ? 0.08 : 0.16;
              const hiR = Math.min(255, Math.round(sr + (255 - sr) * hiBoost));
              const hiG = Math.min(255, Math.round(sg + (255 - sg) * hiBoost));
              const hiB = Math.min(255, Math.round(sb + (255 - sb) * hiBoost));
              const shR = Math.round(sr * 0.85);
              const shG = Math.round(sg * 0.85);
              const shB = Math.round(sb * 0.85);
              scleraGrad.addColorStop(0, `rgb(${hiR}, ${hiG}, ${hiB})`);
              scleraGrad.addColorStop(0.74, `rgb(${sr}, ${sg}, ${sb})`);
              scleraGrad.addColorStop(1, `rgb(${shR}, ${shG}, ${shB})`);
            } else {
              scleraGrad.addColorStop(0, '#ffffff');
              scleraGrad.addColorStop(0.74, '#f3f6f9');
              scleraGrad.addColorStop(1, '#d8e0eb');
            }
            scCtx.fillStyle = scleraGrad;
            scCtx.fillRect(scx - scleraR, scy - scleraR, scleraR * 2, scleraR * 2);
            cache.scleraSize = targetSize;
            cache.scleraQR = qR;
            cache.scleraQSpan = qScleraSpan;
            cache.hasCustomSclera = hasCustomSclera;
            cache.scleraR = sr;
            cache.scleraG = sg;
            cache.scleraB = sb;
            cache.scleraValid = true;
          }
        }

        const customIrisHex =
          typeof cfg.irisColor === 'string' && /^#[0-9a-fA-F]{6}$/.test(cfg.irisColor)
            ? cfg.irisColor
            : null;
        const [irR, irG, irB] = customIrisHex
          ? parseCachedCssRgb(customIrisHex)
          : autoIrisOverrideRgb ?? sampleIrisTone(sourcePixels, width, height, cx, cy, r);
        const qIrisR = Math.round(irisR * 4);
        const qPupilR = Math.round(pupilR * 4);
        const qHighlightR = Math.round(highlightR * 4);
        const irisEyeStyle = cfg.eyeStyle ?? 'standard';
        const irisPad = Math.max(2, Math.ceil(irisR * 0.15 + 2));
        const irisTargetSize = Math.max(16, Math.ceil(((irisR + irisPad) * 2) / 4) * 4);

        if (
          !cache.irisValid ||
          !cache.irisCtx ||
          cache.irisSize !== irisTargetSize ||
          cache.irisQRad !== qIrisR ||
          cache.irisQPupil !== qPupilR ||
          cache.irisQHi !== qHighlightR ||
          cache.irisQCatch !== qCatch ||
          cache.irisEyeStyle !== irisEyeStyle ||
          cache.irisR !== irR ||
          cache.irisG !== irG ||
          cache.irisB !== irB
        ) {
          if (cache.irisCanvas.width !== irisTargetSize || cache.irisCanvas.height !== irisTargetSize) {
            cache.irisCanvas.width = irisTargetSize;
            cache.irisCanvas.height = irisTargetSize;
            cache.irisCtx = cache.irisCanvas.getContext('2d');
          } else if (!cache.irisCtx) {
            cache.irisCtx = cache.irisCanvas.getContext('2d');
          }
          const iCtx = cache.irisCtx;
          if (iCtx) {
            const irisPal = getCachedIrisPalette(irR, irG, irB);
            const ic = irisTargetSize * 0.5;
            iCtx.clearRect(0, 0, irisTargetSize, irisTargetSize);
            const irisGrad = iCtx.createRadialGradient(
              ic,
              ic + irisR * 0.16,
              pupilR * 0.7,
              ic,
              ic,
              irisR
            );
            irisGrad.addColorStop(0, irisPal.light);
            irisGrad.addColorStop(0.65, irisPal.mid);
            irisGrad.addColorStop(1, irisPal.dark);
            iCtx.fillStyle = irisGrad;
            iCtx.beginPath();
            iCtx.arc(ic, ic, irisR, 0, Math.PI * 2);
            iCtx.fill();

            iCtx.strokeStyle = irisPal.limbal;
            iCtx.lineWidth = Math.max(0.9, irisR * 0.08);
            iCtx.stroke();

            iCtx.fillStyle = '#09090d';
            iCtx.beginPath();
            iCtx.arc(ic, ic, pupilR, 0, Math.PI * 2);
            iCtx.fill();

            const effCatchAlpha = Math.min(1.0, catchBoost);
            const catchScale = Math.min(1.45, Math.max(0.65, Math.sqrt(catchBoost)));

            if (irisEyeStyle === 'anime') {
              iCtx.fillStyle = `rgba(255, 255, 255, ${Math.min(1, effCatchAlpha * 1.15).toFixed(3)})`;
              iCtx.beginPath();
              iCtx.ellipse(ic - irisR * 0.22, ic - irisR * 0.26, highlightR * 1.35 * catchScale, highlightR * 0.9 * catchScale, -0.35, 0, Math.PI * 2);
              iCtx.fill();

              iCtx.fillStyle = `rgba(255, 255, 255, ${(effCatchAlpha * 0.75).toFixed(3)})`;
              iCtx.beginPath();
              iCtx.arc(ic + irisR * 0.22, ic + irisR * 0.22, Math.max(1.2, highlightR * 0.62 * catchScale), 0, Math.PI * 2);
              iCtx.fill();
            } else if (irisEyeStyle === 'chibi') {
              iCtx.fillStyle = `rgba(255, 255, 255, ${Math.min(1, effCatchAlpha * 1.25).toFixed(3)})`;
              iCtx.beginPath();
              iCtx.arc(ic - irisR * 0.18, ic - irisR * 0.18, irisR * 0.42 * catchScale, 0, Math.PI * 2);
              iCtx.fill();

              iCtx.fillStyle = `rgba(255, 255, 255, ${(effCatchAlpha * 0.65).toFixed(3)})`;
              iCtx.beginPath();
              iCtx.arc(ic + irisR * 0.25, ic + irisR * 0.28, irisR * 0.18, 0, Math.PI * 2);
              iCtx.fill();
            } else if (irisEyeStyle === 'cartoon') {
              iCtx.fillStyle = `rgba(255, 255, 255, ${effCatchAlpha.toFixed(3)})`;
              iCtx.beginPath();
              iCtx.moveTo(ic - irisR * 0.35, ic - irisR * 0.35);
              iCtx.lineTo(ic, ic - irisR * 0.12);
              iCtx.lineTo(ic - irisR * 0.12, ic - irisR * 0.35);
              iCtx.closePath();
              iCtx.fill();
            } else {
              iCtx.fillStyle = `rgba(255, 255, 255, ${effCatchAlpha.toFixed(3)})`;
              iCtx.beginPath();
              iCtx.arc(ic - irisR * 0.28, ic - irisR * 0.28, highlightR * catchScale, 0, Math.PI * 2);
              iCtx.fill();

              iCtx.fillStyle = `rgba(255, 255, 255, ${(effCatchAlpha * 0.55).toFixed(3)})`;
              iCtx.beginPath();
              iCtx.arc(
                ic + irisR * 0.24,
                ic + irisR * 0.24,
                Math.max(0.6, highlightR * 0.48 * catchScale),
                0,
                Math.PI * 2
              );
              iCtx.fill();
            }

            cache.irisSize = irisTargetSize;
            cache.irisHalf = ic;
            cache.irisQRad = qIrisR;
            cache.irisQPupil = qPupilR;
            cache.irisQHi = qHighlightR;
            cache.irisQCatch = qCatch;
            cache.irisEyeStyle = irisEyeStyle;
            cache.irisR = irR;
            cache.irisG = irG;
            cache.irisB = irB;
            cache.irisValid = true;
          }
        }

        if (cache.scleraValid && cache.irisValid) {
          const isScreenLeftEye = isLeftSide ? isLeftEyeScreenLeft : !isLeftEyeScreenLeft;
          const isFarEye = (perspYawDeg < 0 && isScreenLeftEye) || (perspYawDeg > 0 && !isScreenLeftEye);
          const irisPerspScaleX =
            perspEnabled && perspYawAbsEye > 1
              ? Math.max(0.40, Math.cos(perspYawRadEye * (isFarEye ? 0.92 : 0.48)))
              : 1;
          const effOffsetX = offsetX * irisPerspScaleX;
          fillIrisContourMetricsZeroAlloc(landmarks, eye.side, size);
          const irisContourScaleX = irisPerspScaleX * _irisContourMetricsScratch.scaleX;
          const irisContourScaleY = _irisContourMetricsScratch.scaleY;
          const irisCenterX = scx + effOffsetX + _irisContourMetricsScratch.offsetX;
          const irisCenterY = scy + offsetY + _irisContourMetricsScratch.offsetY;

          ctx.save();
          ctx.translate(drawX, drawY);
          traceCachedEyeAperturePath(ctx, cache);
          ctx.clip();
          ctx.drawImage(cache.scleraCanvas, 0, 0);
          ctx.drawImage(
            cache.irisCanvas,
            irisCenterX - cache.irisHalf * irisContourScaleX,
            irisCenterY - cache.irisHalf * irisContourScaleY,
            cache.irisCanvas.width * irisContourScaleX,
            cache.irisCanvas.height * irisContourScaleY
          );
          if (cache.maskBez.hasOcclusion) {
            // Soft nasal/orbital occlusion contact shadow for 3/4 & side views
            const mb = cache.maskBez;
            const occMidX = 0.5 * (mb.occTop.x + mb.occBot.x);
            const occMidY = 0.5 * (mb.occTop.y + mb.occBot.y);
            const intoEyeSign = occMidX <= scx ? 1 : -1;
            const shadowSpan = Math.max(4, r * 0.42);
            const occGrad = ctx.createLinearGradient(
              occMidX,
              occMidY,
              occMidX + intoEyeSign * shadowSpan,
              occMidY
            );
            occGrad.addColorStop(0, `rgba(${Math.round(er * 0.25)}, ${Math.round(eg * 0.18)}, ${Math.round(eb * 0.22)}, 0.48)`);
            occGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
            ctx.fillStyle = occGrad;
            ctx.fillRect(0, 0, targetSize, targetSize);
          }
          // Live 3D corneal catchlight parallax & wet tear-film glisten (dims as upper lid closes over cornea)
          const catchLiveliness = eyeMotionCfgFast.catchlightLiveliness;
          const lidCatchFade =
            effectiveClosure > 0.16
              ? Math.max(0.08, 1 - Math.min(1, (effectiveClosure - 0.16) / 0.72) * 0.92)
              : 1.0;
          if (catchLiveliness > 0.05 && catchBoost > 0.05) {
            const hiAlpha = Math.min(1.0, 0.9 * catchBoost * catchLiveliness * lidCatchFade);
            const effHiX = irisCenterX - effOffsetX * 0.42;
            const effHiY = irisCenterY - offsetY * 0.42;
            ctx.fillStyle = `rgba(255, 255, 255, ${hiAlpha.toFixed(3)})`;
            ctx.beginPath();
            ctx.arc(effHiX - irisR * 0.24, effHiY - irisR * 0.24, Math.max(1.0, highlightR * 0.95), 0, Math.PI * 2);
            ctx.fill();

            ctx.fillStyle = `rgba(255, 255, 255, ${(hiAlpha * 0.55).toFixed(3)})`;
            ctx.beginPath();
            ctx.arc(effHiX + irisR * 0.22, effHiY + irisR * 0.22, Math.max(0.6, highlightR * 0.45), 0, Math.PI * 2);
            ctx.fill();

            const tearAlpha = Math.min(0.85, (oc.tearGlisten ?? 0.04) * catchLiveliness * 2.5 * lidCatchFade);
            if (tearAlpha > 0.02) {
              ctx.strokeStyle = `rgba(255, 255, 255, ${tearAlpha.toFixed(3)})`;
              ctx.lineWidth = Math.max(0.7, r * 0.035);
              ctx.beginPath();
              ctx.moveTo(scx - r * 0.42, scy + r * 0.65);
              ctx.quadraticCurveTo(scx, scy + r * 0.78, scx + r * 0.42, scy + r * 0.65);
              ctx.stroke();
            }
          }
          ctx.restore();
        }
      }

      // 3) Draw cached lid shadow + feathered aperture border + eyelashes overlay
      if (cache.lidValid) {
        ctx.drawImage(cache.lidCanvas, drawX, drawY);
      }
    };

    if (leftCfg.eyeRenderMode === 'native-lid') {
      renderNativeEyelidBlink(_leftEyeGeomScratch, leftCfg, leftEyeSpriteCache, leftLookX, leftLookY);
    } else {
      blitCachedEyeSprite(
        _leftEyeGeomScratch,
        leftCfg,
        resolvedAutoLeftLid,
        unifiedAutoIrisRgb,
        leftEyeSpriteCache
      );
    }

    if (rightCfg.eyeRenderMode === 'native-lid') {
      renderNativeEyelidBlink(_rightEyeGeomScratch, rightCfg, rightEyeSpriteCache, rightLookX, rightLookY);
    } else {
      blitCachedEyeSprite(
        _rightEyeGeomScratch,
        rightCfg,
        resolvedAutoRightLid,
        unifiedAutoIrisRgb,
        rightEyeSpriteCache
      );
    }
  }

}
