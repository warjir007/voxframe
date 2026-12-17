// Lip-sync frame renderer (composition root).
//
// Modularization (SOLID / high cohesion, low coupling): implementation is
// split by single responsibility under ./renderer/ —
//   types    : type contracts between renderer modules
//   state    : shared mutable caches/scratch (explicit R object)
//   math     : pure curve/sampling helpers
//   eye      : eye/brow/iris sprites + eyelid colours
//   mouth    : mouth geometry, teeth, tongue, temporal predictor
//   warp     : head/body/throat warps, side-arm rig
//   portrait : portrait preparation (public API)
//   vfx      : avatar VFX + debug overlays
// This file only orchestrates one frame (renderLipSyncFrame) and re-exports
// the original public API, so existing imports keep working unchanged.
import { BrowSpriteCacheEntry, EyeSpriteCacheEntry, LocalPt, RenderFrameParams, SideArmPart } from './renderer/types';
import { BROW_SEGMENTS, BROW_SPLINE_MAX_CTRL, EYE_CONTOUR_HALF_SAMPLES, NUM_NAT_SAMPLES, evalCatmullRomChainZeroAlloc, evalCubicBezierPointTangent, evalPchipN, sampleBellLut, sampleBilinearInto, sampleCrispBicubicInto, smoothstep, sortCtrlPointsByU, toPx } from './renderer/math';
import { _browDrawX, _browDrawY, _browLinkedEyeCfgScratch, _browLinkedEyeMaskScratch, _browSortDy, _browSortProj, _browSortX, _browSortY, _browSplineDispY, _browSplineDummyX, _browSplineOrigY, _browTargetX, _browTargetY, _eyeBaseLoX, _eyeBaseLoY, _eyeBaseUpX, _eyeBaseUpY, _eyeCtrlLoProj, _eyeCtrlLoX, _eyeCtrlLoY, _eyeCtrlUpProj, _eyeCtrlUpX, _eyeCtrlUpY, _irisContourMetricsScratch, _lashPtScratch, _leftEyeAnchorScratch, _leftEyeGeomScratch, _meshBrowLeft, _meshBrowRight, _renderOcularScratch, _rightEyeAnchorScratch, _rightEyeGeomScratch, drawStylizedEyebrow, ensureBrowRoiBuffers, ensureEyePerioBuffers, ensureGlabellaRoiBuffers, evalEyeContourPointTangent, fillIrisContourMetricsZeroAlloc, foreheadWrinkleCache, getCachedIrisPalette, getGlassesProtectMask, glabellaCache, leftBrowSpriteCache, leftEyeSpriteCache, rightBrowSpriteCache, rightEyeSpriteCache, sampleIrisTone, traceCachedEyeAperturePath } from './renderer/eye';
import { BROW_LUT_SEGMENTS, CHEEK_GRID_NX, CHEEK_GRID_NY, CHEEK_GRID_STRIDE, CHEEK_VERTS, LIP_LUT_N, LUT_COS_BELL, LUT_JAW_ARCH, LUT_SIN_BELL, _meshMouthLive, _natChordX, _natChordY, _natCtrlX, _natCtrlY, _natCurHidV, _natCurLoV, _natCurUpV, _natHidChordU, _natHidV, _natLoChordU, _natLoV, _natRgbScratch, _natRgbScratch2, _natTmpV, _natUpChordU, _natUpV, _rgbScratch, cheekVertDispU, cheekVertDispV, cheekVertShade, dedupeSortedLipPts, drawLowerTeethLocal, drawTongueLocal, drawUpperTeethLocal, lutChinDropW, lutLowerArch, lutRestBot, lutRestChinV, lutRestInnerBot, lutRestInnerTop, lutRestThickBot, lutRestThickTop, lutRestTop, lutUpperArch, parseCachedCssRgb, resampleNatCurveByU, sampleLipLut, stepCheekSoftTissueInto, stepMouthTemporalPredictor } from './renderer/mouth';
import { applyBodyMotionWarp, applyHeadPoseWarp, applyThroatMicroWarp, getReusableRoiBuffers } from './renderer/warp';
import { getSubjectCutoutData } from './renderer/portrait';
import { _natStartV, drawBrowDeformMeshOverlay, drawEyeDeformMeshOverlay, drawHeadPoseLatticeOverlay, drawMouthJawCheekDeformMesh, renderAvatarVfx, renderLiveBodySkeletonOverlay } from './renderer/vfx';
import { R } from './renderer/state';
import { EyeCustomConfig, EyelashConfig, Point2D } from '../types';
import { buildFaceRigWire, type FaceRigDeformState, type FaceRigMesh } from './faceRigMesh';
import { DEFAULT_EYEBROW_CONFIG, DEFAULT_EYELASH_CONFIG, computeEyeMaskBezierInto, deriveThroatAnchor, estimateMouthPerspectiveFromLandmarks, getEyeCustomConfigFast, getEyeIrisScale, getEyeMotionConfigFast, getEyeNormalizedRadius, getEyebrowConfigFast, getGlassesConfigFast, getMouthExpressiveConfigFast, getMouthPerspectiveConfigFast, getThroatConfigFast, hasCustomEyeConfig, resolveFullLandmarks } from './anchorStorage';
import { evaluateLiveBodyPose, hasActiveHandJointAngles, inpaintArmRestFootprint, renderBodyMeshWireframeOverlay, renderSkinnedArmAndHand } from './bodyRigEngine';
import { computeDentalConfigHash, getTongueShapeConfigFast, resolveOralPaletteFast } from './dentalConfig';
import { BuiltEyeGeometry, buildEyesInto, computeOcularTargetsInto } from './ocularExpression';

export { computeSquareCoverCrop, getSubjectCutoutCanvas, getSubjectCutoutData, preparePortraitBuffer, sampleCleanEyelidColors, sampleColorAt, sampleLuminanceAt } from './renderer/portrait';
export type { ArmGestureRig, PreparedPortrait, RenderFrameParams, SideArmPart } from './renderer/types';

/**
 * Renders a single 60fps lip-synced frame onto the main video canvas using
 * crisp bicubic 2D mouth-aligned mesh warping + seamless anti-aliased oral cavity compositing.
 */
export function renderLipSyncFrame({
  ctx: outCtx,
  sourceCanvas,
  sourcePixels,
  width,
  height,
  landmarks,
  mouthStyle,
  openness: rawOpenness,
  spread: rawSpread,
  roundness: rawRoundness = 0,
  tongueLift: rawTongueLift = 0.15,
  tongueCurl: rawTongueCurl = 0,
  tongueBlade: rawTongueBlade = 0,
  tongueProtrusion: rawTongueProtrusion = 0,
  lipPress: rawLipPress = 0,
  labiodental: rawLabiodental = 0,
  speechRate = 1.0,
  peakHz = 0,
  timeSec,
  isLive,
  eyelidColorLeft,
  eyelidColorRight,
  skinLuminance = 0.65,
  heartbeat,
  heartbeatIntensity = 1,
  gesture,
  armRig,
  expression = 'neutral',
  bodyMotion,
  ocular,
  eyebrowRaise = 0,
  browLidCoupling = 1.0,
  teethBalance = 1.0,
  teethGap = 1.0,
  dentalConfig = null,
  mouthExpressiveConfig = null,
  mouthResponse = 1.0,
  mouthDamping = 0.35,
  vfxMode = 'none',
  bodyRig,
  bodySegCache,
  externalMotionDrive,
  evaluatedAnimation = null,
  showBodySkeletonOverlay = false,
  isPrecomputedTimeline = false,
  temporalFilterApplied = false,
  avatarScale = 1.0,
  avatarOffsetY = 0,
  backdropMode = 'ambient-blur',
  mouseTargetPx = null,
  editingAnchors = false,
  previewSpeakingDeform = false,
  previewEyeCustomization = false,
  previewMaxEyelidClosure = false,
  emotionIntensity = 0.6,
  customBgImage = null,
  isolateSubjectCutout = true,
  headTurnDebug = null,
  showMeshDeformOverlay = false,
  faceRigWire = null,
  closedEyeCanvas = null,
  photoBlinkLeft,
  photoBlinkRight,
}: RenderFrameParams): void {
  const effIsLive = isLive;
  const effEmotionIntensity = typeof emotionIntensity === 'number' ? emotionIntensity : 0.6;
  const expressiveCfg = getMouthExpressiveConfigFast(mouthExpressiveConfig);
  const tongueCfg = getTongueShapeConfigFast(dentalConfig);

  // Expressive idle + emotion-coupled Big Laugh & O-Pucker blend + per-viseme fine-tuning (zero allocations)
  let adjRawOpen = rawOpenness;
  let adjRawSpread = rawSpread;
  let adjRawRound = rawRoundness;
  let adjRawTongueLift = rawTongueLift;
  let adjRawTongueCurl = rawTongueCurl;
  let adjRawTongueBlade = rawTongueBlade;
  let adjRawTongueProtrusion = rawTongueProtrusion;
  const hasManualOralPose =
    !isLive &&
    (rawOpenness > 0.005 ||
      Math.abs(rawSpread) > 0.005 ||
      rawRoundness > 0.005 ||
      rawLipPress > 0.005 ||
      rawLabiodental > 0.005);
  const isNeutral = !expression || expression === 'neutral';
  if (!editingAnchors || isLive || hasManualOralPose) {
    if (isNeutral) {
      const openFade = 1 - Math.min(1, adjRawOpen * 1.85);
      const roundFade = 1 - Math.min(0.95, adjRawRound * 1.1);
      const pressFade = 1 - Math.min(1, rawLipPress * 1.4);
      const gentleSmile = 0.165 * openFade * roundFade * pressFade;
      if (gentleSmile > 0.005) {
        adjRawSpread = Math.max(adjRawSpread, gentleSmile);
      }
    }

    const emoIntScale = Math.max(0.18, Math.min(1.25, effEmotionIntensity * 1.15));
    const laughEmoCoup = expressiveCfg.bigLaugh.emotionCoupling;
    let emoLaugh = 0;
    if (laughEmoCoup > 0.005) {
      if (expression === 'joy') emoLaugh = 0.72;
      else if (expression === 'happy') emoLaugh = 0.56;
      else if (expression === 'excited') emoLaugh = 0.62;
      else if (expression === 'playful') emoLaugh = 0.44;
      else if (expression === 'amused') emoLaugh = 0.38;
      else if (expression === 'energy') emoLaugh = 0.34;
      else if (expression === 'confident') emoLaugh = 0.24;
      emoLaugh *= laughEmoCoup * emoIntScale;
    }

    const puckerEmoCoup = expressiveCfg.oPucker.emotionCoupling;
    let emoPucker = 0;
    let emoPuckerOpen = 0;
    if (puckerEmoCoup > 0.005) {
      if (expression === 'surprise') {
        emoPucker = 0.86;
        emoPuckerOpen = 0.44;
      } else if (expression === 'shocked') {
        emoPucker = 0.76;
        emoPuckerOpen = 0.58;
      } else if (expression === 'shy') {
        emoPucker = 0.64;
        emoPuckerOpen = 0.08;
      } else if (expression === 'curious') {
        emoPucker = 0.40;
        emoPuckerOpen = 0.14;
      }
      emoPucker *= puckerEmoCoup * emoIntScale;
      emoPuckerOpen *= Math.min(1.25, puckerEmoCoup * emoIntScale);
    }

    const idleLaugh = expressiveCfg.bigLaugh.idleAmount;
    const idlePucker = expressiveCfg.oPucker.idleAmount;
    const laughBias = Math.min(1.05, Math.max(idleLaugh, emoLaugh));
    const puckerBias = Math.min(1.05, Math.max(idlePucker, emoPucker));

    if (puckerBias > 0.02 && puckerBias >= laughBias * 0.9) {
      const targetIdleOOpen = Math.max(idlePucker * 0.34, emoPuckerOpen);
      if (adjRawOpen < 0.08) {
        const silentMix = 1 - adjRawOpen / 0.08;
        adjRawOpen = Math.max(adjRawOpen, targetIdleOOpen * silentMix);
        adjRawSpread = Math.min(adjRawSpread, -0.42 * Math.min(1, puckerBias));
      } else {
        adjRawSpread = Math.max(-0.55, adjRawSpread - 0.18 * Math.min(1, puckerBias));
      }
      adjRawRound = Math.max(
        adjRawRound,
        Math.min(1, puckerBias * (1 - Math.max(0, rawSpread) * 0.65))
      );
    } else if (laughBias > 0.02) {
      const targetLaughOpen = idleLaugh > emoLaugh ? idleLaugh * 0.48 : Math.max(0, emoLaugh - 0.25) * 0.58;
      if (adjRawOpen < 0.08) {
        const silentMix = 1 - adjRawOpen / 0.08;
        adjRawOpen = Math.max(adjRawOpen, targetLaughOpen * silentMix);
      }
      const speechFade = 1 - Math.min(0.85, adjRawRound * 0.85);
      const smileSpreadAdd = laughBias * (adjRawOpen < 0.08 ? 0.74 : 0.44) * speechFade;
      adjRawSpread = Math.min(0.85, Math.max(adjRawSpread, smileSpreadAdd * 0.85) + (adjRawOpen >= 0.08 ? smileSpreadAdd * 0.35 : 0));
    }

    // Global phoneme-coupled tongue motion gains (can boost, soften, or mute specific articulation mechanisms)
    adjRawTongueLift = Math.max(0, Math.min(1, adjRawTongueLift * tongueCfg.liftGain));
    adjRawTongueCurl = Math.max(-1, Math.min(1, adjRawTongueCurl * tongueCfg.curlGain));
    adjRawTongueBlade = Math.max(0, Math.min(1, adjRawTongueBlade * tongueCfg.bladeGain));
    adjRawTongueProtrusion = Math.max(0, Math.min(1, adjRawTongueProtrusion * tongueCfg.protrusionGain));

    const vt = expressiveCfg.visemeTuning;
    if (vt) {
      const vo = adjRawOpen < 0 ? 0 : adjRawOpen > 1 ? 1 : adjRawOpen;
      const vs = adjRawSpread < -1 ? -1 : adjRawSpread > 1 ? 1 : adjRawSpread;
      const vr = adjRawRound < 0 ? 0 : adjRawRound > 1 ? 1 : adjRawRound;
      const vp = rawLipPress < 0 ? 0 : rawLipPress > 1 ? 1 : rawLipPress;
      const vf = rawLabiodental < 0 ? 0 : rawLabiodental > 1 ? 1 : rawLabiodental;
      const vtl = adjRawTongueLift < 0 ? 0 : adjRawTongueLift > 1 ? 1 : adjRawTongueLift;
      const vtc = adjRawTongueCurl < 0 ? 0 : adjRawTongueCurl > 1 ? 1 : adjRawTongueCurl;
      const vtp = adjRawTongueProtrusion < 0 ? 0 : adjRawTongueProtrusion > 1 ? 1 : adjRawTongueProtrusion;
      const posS = vs > 0 ? vs : 0;

      const wBpm = vp * (1 - vf * 0.7) * Math.max(0.25, 1 - vo * 2.0);
      const wFv = vf * (1 - vp * 0.4);
      const wTh = vtp * smoothstep(0.15, 0.55, vtp) * (1 - vp) * (1 - vf);
      const wDtnl =
        vtl * smoothstep(0.30, 0.72, vtl) * (1 - vtc * 0.82) * (1 - vtp * 0.7) * (1 - vr * 0.5) * (1 - vf);
      const wZh = vtc * smoothstep(0.28, 0.72, vtc) * (1 - vtp * 0.7) * (1 - vf);
      const hasSplitCons = Boolean(vt.dtnl || vt.zh);
      const wLr =
        Math.max(vtl * 0.55, vtc * 0.9) *
        smoothstep(0.32, 0.72, Math.max(vtl, vtc)) *
        (1 - vtp * 0.7) *
        (1 - vr * 0.5) *
        (1 - vf) *
        (hasSplitCons ? 0.42 : 1.0);
      const wOo = vr * smoothstep(0.40, 0.85, vr) * (1 - posS) * Math.max(0.2, 1 - Math.max(0, vo - 0.45) * 1.4);
      const wOh = vr * smoothstep(0.20, 0.70, vo) * smoothstep(0.22, 0.65, vr) * (1 - posS);
      const wEe = posS * smoothstep(0.20, 0.68, posS) * (1 - vr * 0.85) * (1 - vf * 0.6);
      const wAa = vo * smoothstep(0.42, 0.85, vo) * (1 - vr * 0.8) * (1 - posS * 0.4);
      const wEh = vo * smoothstep(0.08, 0.42, vo) * (1 - smoothstep(0.55, 0.85, vo)) * (1 - vr * 0.75) * (1 - posS * 0.45) * (1 - vf * 0.7) * (1 - vp * 0.7);

      const sumW = wBpm + wFv + wTh + wDtnl + wZh + wLr + wOo + wOh + wEe + wAa + wEh;
      if (sumW > 0.02) {
        const invW = 1 / sumW;
        const gate = sumW < 0.25 ? sumW * 4 : 1;
        const eAa = vt.aa;
        const eEh = vt.eh;
        const eEe = vt.ee;
        const eOh = vt.oh;
        const eOo = vt.oo;
        const eFv = vt.fv;
        const eTh = vt.th;
        const eDtnl = vt.dtnl;
        const eZh = vt.zh;
        const eLr = vt.lr;
        const eBpm = vt.bpm;

        const avgOpenScale =
          (wAa * (eAa ? eAa.opennessScale : 1) +
            wEh * (eEh ? eEh.opennessScale : 1) +
            wEe * (eEe ? eEe.opennessScale : 1) +
            wOh * (eOh ? eOh.opennessScale : 1) +
            wOo * (eOo ? eOo.opennessScale : 1) +
            wFv * (eFv ? eFv.opennessScale : 1) +
            wTh * (eTh ? eTh.opennessScale : 1) +
            wDtnl * (eDtnl ? eDtnl.opennessScale : 1) +
            wZh * (eZh ? eZh.opennessScale : 1) +
            wLr * (eLr ? eLr.opennessScale : 1) +
            wBpm * (eBpm ? eBpm.opennessScale : 1)) *
          invW;

        const avgWidthScale =
          (wAa * (eAa ? eAa.widthScale : 1) +
            wEh * (eEh ? eEh.widthScale : 1) +
            wEe * (eEe ? eEe.widthScale : 1) +
            wOh * (eOh ? eOh.widthScale : 1) +
            wOo * (eOo ? eOo.widthScale : 1) +
            wFv * (eFv ? eFv.widthScale : 1) +
            wTh * (eTh ? eTh.widthScale : 1) +
            wDtnl * (eDtnl ? eDtnl.widthScale : 1) +
            wZh * (eZh ? eZh.widthScale : 1) +
            wLr * (eLr ? eLr.widthScale : 1) +
            wBpm * (eBpm ? eBpm.widthScale : 1)) *
          invW;

        const avgRoundOff =
          (wAa * (eAa ? eAa.roundnessOffset : 0) +
            wEh * (eEh ? eEh.roundnessOffset : 0) +
            wEe * (eEe ? eEe.roundnessOffset : 0) +
            wOh * (eOh ? eOh.roundnessOffset : 0) +
            wOo * (eOo ? eOo.roundnessOffset : 0) +
            wFv * (eFv ? eFv.roundnessOffset : 0) +
            wTh * (eTh ? eTh.roundnessOffset : 0) +
            wDtnl * (eDtnl ? eDtnl.roundnessOffset : 0) +
            wZh * (eZh ? eZh.roundnessOffset : 0) +
            wLr * (eLr ? eLr.roundnessOffset : 0) +
            wBpm * (eBpm ? eBpm.roundnessOffset : 0)) *
          invW;

        const avgTongueLiftOff =
          (wAa * (eAa ? eAa.tongueLiftOffset : 0) +
            wEh * (eEh ? eEh.tongueLiftOffset : 0) +
            wEe * (eEe ? eEe.tongueLiftOffset : 0) +
            wOh * (eOh ? eOh.tongueLiftOffset : 0) +
            wOo * (eOo ? eOo.tongueLiftOffset : 0) +
            wFv * (eFv ? eFv.tongueLiftOffset : 0) +
            wTh * (eTh ? eTh.tongueLiftOffset : 0) +
            wDtnl * (eDtnl ? eDtnl.tongueLiftOffset : 0) +
            wZh * (eZh ? eZh.tongueLiftOffset : 0) +
            wLr * (eLr ? eLr.tongueLiftOffset : 0) +
            wBpm * (eBpm ? eBpm.tongueLiftOffset : 0)) *
          invW;

        const avgTongueCurlOff =
          (wAa * (eAa?.tongueCurlOffset ?? 0) +
            wEh * (eEh?.tongueCurlOffset ?? 0) +
            wEe * (eEe?.tongueCurlOffset ?? 0) +
            wOh * (eOh?.tongueCurlOffset ?? 0) +
            wOo * (eOo?.tongueCurlOffset ?? 0) +
            wFv * (eFv?.tongueCurlOffset ?? 0) +
            wTh * (eTh?.tongueCurlOffset ?? 0) +
            wDtnl * (eDtnl?.tongueCurlOffset ?? 0) +
            wZh * (eZh?.tongueCurlOffset ?? 0) +
            wLr * (eLr?.tongueCurlOffset ?? 0) +
            wBpm * (eBpm?.tongueCurlOffset ?? 0)) *
          invW;

        const avgTongueBladeOff =
          (wAa * (eAa?.tongueBladeOffset ?? 0) +
            wEh * (eEh?.tongueBladeOffset ?? 0) +
            wEe * (eEe?.tongueBladeOffset ?? 0) +
            wOh * (eOh?.tongueBladeOffset ?? 0) +
            wOo * (eOo?.tongueBladeOffset ?? 0) +
            wFv * (eFv?.tongueBladeOffset ?? 0) +
            wTh * (eTh?.tongueBladeOffset ?? 0) +
            wDtnl * (eDtnl?.tongueBladeOffset ?? 0) +
            wZh * (eZh?.tongueBladeOffset ?? 0) +
            wLr * (eLr?.tongueBladeOffset ?? 0) +
            wBpm * (eBpm?.tongueBladeOffset ?? 0)) *
          invW;

        const avgTongueProtOff =
          (wAa * (eAa?.tongueProtrusionOffset ?? 0) +
            wEh * (eEh?.tongueProtrusionOffset ?? 0) +
            wEe * (eEe?.tongueProtrusionOffset ?? 0) +
            wOh * (eOh?.tongueProtrusionOffset ?? 0) +
            wOo * (eOo?.tongueProtrusionOffset ?? 0) +
            wFv * (eFv?.tongueProtrusionOffset ?? 0) +
            wTh * (eTh?.tongueProtrusionOffset ?? 0) +
            wDtnl * (eDtnl?.tongueProtrusionOffset ?? 0) +
            wZh * (eZh?.tongueProtrusionOffset ?? 0) +
            wLr * (eLr?.tongueProtrusionOffset ?? 0) +
            wBpm * (eBpm?.tongueProtrusionOffset ?? 0)) *
          invW;

        const effOpenScale = 1 + (avgOpenScale - 1) * gate;
        const effWidthDelta = (avgWidthScale - 1) * gate;
        adjRawOpen = Math.max(0, Math.min(1.35, adjRawOpen * effOpenScale));
        adjRawSpread = Math.max(-0.85, Math.min(1.0, adjRawSpread + effWidthDelta * 0.72));
        adjRawRound = Math.max(0, Math.min(1.15, adjRawRound + avgRoundOff * gate));
        adjRawTongueLift = Math.max(0, Math.min(1.0, adjRawTongueLift + avgTongueLiftOff * gate));
        adjRawTongueCurl = Math.max(-1.0, Math.min(1.0, adjRawTongueCurl + avgTongueCurlOff * gate));
        adjRawTongueBlade = Math.max(0, Math.min(1.0, adjRawTongueBlade + avgTongueBladeOff * gate));
        adjRawTongueProtrusion = Math.max(
          0,
          Math.min(1.0, adjRawTongueProtrusion + avgTongueProtOff * gate)
        );
      }
    }
  }

  const pred = stepMouthTemporalPredictor(
    outCtx,
    timeSec,
    effIsLive,
    speechRate,
    adjRawOpen,
    adjRawSpread,
    adjRawRound,
    rawLipPress,
    rawLabiodental,
    adjRawTongueLift,
    adjRawTongueCurl,
    adjRawTongueBlade,
    adjRawTongueProtrusion,
    isPrecomputedTimeline,
    temporalFilterApplied,
    mouthResponse,
    mouthDamping,
    tongueCfg.motionSmoothness
  );
  const suppressMotion = editingAnchors && !previewSpeakingDeform && !isLive && !hasManualOralPose;
  const openness = suppressMotion ? 0 : pred.openness;
  const spread = suppressMotion ? 0 : pred.spread;
  const roundness = suppressMotion ? 0 : pred.roundness;
  const lipPress = suppressMotion ? 0 : pred.lipPress;
  const labiodental = suppressMotion ? 0 : pred.labiodental;
  const tongueLift = suppressMotion ? 0 : pred.tongueLift;
  const tongueCurl = suppressMotion ? 0 : pred.tongueCurl;
  const tongueBlade = suppressMotion ? 0 : pred.tongueBlade;
  const tongueProtrusion = suppressMotion ? 0 : pred.tongueProtrusion;
  const hfCrispness = pred.hfCrispness;

  const size = Math.min(width, height);
  outCtx.clearRect(0, 0, width, height);

  const rawSourceCanvas = sourceCanvas;
  const rawSourcePixels = sourcePixels;
  const hasCustomBg = Boolean(
    backdropMode !== 'transparent' &&
      customBgImage &&
      customBgImage.complete &&
      customBgImage.naturalWidth > 0
  );

  if ((backdropMode === 'transparent' || hasCustomBg) && isolateSubjectCutout && rawSourcePixels) {
    const cutout = getSubjectCutoutData(rawSourceCanvas, rawSourcePixels, width, height, landmarks);
    sourceCanvas = cutout.canvas;
    sourcePixels = cutout.pixels;
  }

  const allowEyeOverlay = !editingAnchors || isLive || Boolean(previewEyeCustomization);
  const browCfg = getEyebrowConfigFast(landmarks);
  const hasCustomBrow =
    browCfg.style !== 'original' ||
    browCfg.overlayMode !== 'warp' ||
    Boolean(browCfg.speechProsodyMotion) !== Boolean(DEFAULT_EYEBROW_CONFIG.speechProsodyMotion) ||
    Boolean(browCfg.subBrowMuscleDeform) ||
    Boolean(browCfg.foreheadWrinkles) ||
    Math.abs(browCfg.verticalOffset) > 0.005 ||
    Math.abs(browCfg.archHeight - DEFAULT_EYEBROW_CONFIG.archHeight) > 0.01 ||
    Math.abs(browCfg.tailSlope) > 0.005 ||
    Math.abs(browCfg.innerTilt) > 0.005 ||
    Math.abs(browCfg.lengthScale - 1.0) > 0.005 ||
    Math.abs(browCfg.thickness - 1.0) > 0.01 ||
    Math.abs(browCfg.deformationSensitivity - 1.0) > 0.01 ||
    Math.abs(browCfg.closureCoupling - DEFAULT_EYEBROW_CONFIG.closureCoupling) > 0.01 ||
    Math.abs((browCfg.glabellaTightness ?? 1.0) - (DEFAULT_EYEBROW_CONFIG.glabellaTightness ?? 1.0)) > 0.01 ||
    Math.abs((browCfg.periocularTension ?? 1.0) - (DEFAULT_EYEBROW_CONFIG.periocularTension ?? 1.0)) > 0.01;
  const shouldPreviewCustomEyes =
    Boolean(previewEyeCustomization) || hasCustomEyeConfig(landmarks) || hasCustomBrow;
  const dentalHash = computeDentalConfigHash(dentalConfig);
  const effExpression = suppressMotion ? 'neutral' : expression;
  const effEyebrowRaise = suppressMotion ? 0 : eyebrowRaise;
  const effOcularInput = suppressMotion ? undefined : ocular;
  const activeOcular =
    allowEyeOverlay &&
    (effIsLive ||
      effExpression !== 'neutral' ||
      Boolean(effOcularInput) ||
      shouldPreviewCustomEyes ||
      Math.abs(effEyebrowRaise) > 0.005)
      ? (effOcularInput ??
        computeOcularTargetsInto(
          {
            timeSec: suppressMotion ? 0 : timeSec,
            expression: effExpression,
            gesture: suppressMotion ? undefined : gesture,
            openness,
            speechRate,
            isLive: effIsLive,
            previewEmotionOnly: !effIsLive,
            eyebrowRaise: effEyebrowRaise,
            browLidCoupling: suppressMotion ? 0 : browLidCoupling,
            browSensitivity: suppressMotion ? 0 : browCfg.deformationSensitivity,
            speechProsodyMotion: suppressMotion ? false : Boolean(browCfg.speechProsodyMotion),
            emotionIntensity: effEmotionIntensity,
            eyeMotionConfig: getEyeMotionConfigFast(landmarks),
          },
          _renderOcularScratch
        ))
      : null;
  const ctx = outCtx;

  const hbActive = effIsLive && heartbeat ? Math.max(0, heartbeatIntensity) : 0;
  const hbPulse = hbActive > 0 && heartbeat ? heartbeat.pulse * hbActive : 0;
  const hbLub = hbActive > 0 && heartbeat ? heartbeat.lub * hbActive : 0;

  // Organic multi-harmonic body sway, breathing, cardiac micro-bob, and sentence pose
  // Keep speech-coupled head bob damped & low-frequency so fast syllable bursts don't shake the head
  const breatheY = heartbeat
    ? heartbeat.breathPhase * 1.9
    : Math.sin(timeSec * 1.38) * 1.5;
  const speechBobAmp = 0.2 + 0.24 * Math.min(1, openness);
  const speechBob = effIsLive
    ? speechBobAmp * 1.1 * (0.65 * Math.sin(timeSec * 2.3) + 0.35 * Math.sin(timeSec * 1.5))
    : Math.sin(timeSec * 1.1) * 0.4;
  const ambientSwayX =
    (Math.sin(timeSec * 0.78) * 3.2 + Math.sin(timeSec * 1.37 + 1.1) * 1.3) *
    (0.75 + 0.35 * speechBobAmp);
  const microTilt =
    Math.sin(timeSec * 0.78 - 0.35) * 0.01 +
    speechBobAmp * Math.sin(timeSec * 1.9 + 0.6) * 0.003;

  const poseLeanX = effIsLive && gesture ? gesture.leanX : 0;
  const poseLeanY = effIsLive && gesture ? gesture.leanY : 0;
  const poseTilt = effIsLive && gesture ? gesture.tiltRad : 0;
  const poseScale = effIsLive && gesture ? gesture.poseScale : 1;

  let bodyFloatX = 0;
  let bodyFloatY = 0;
  let bodyFloatTilt = 0;
  let bodyScaleX = 1;
  let bodyScaleY = 1;
  if (effIsLive && bodyMotion?.enabled) {
    const bmGain = Math.max(0.25, Math.min(1.8, bodyMotion.intensity));
    if (bodyMotion.mode === 'tentacles') {
      bodyFloatX = Math.sin(timeSec * 1.15) * 4.5 * bmGain;
      bodyFloatY = Math.cos(timeSec * 1.55) * 4.0 * bmGain;
      bodyFloatTilt = Math.sin(timeSec * 0.95) * 0.025 * bmGain;
      const pulseScale = 1 + Math.sin(timeSec * 1.8) * 0.012 * bmGain;
      bodyScaleX = pulseScale;
      bodyScaleY = pulseScale;
    } else if (bodyMotion.mode === 'sway') {
      bodyFloatX = Math.sin(timeSec * 1.8) * 6.5 * bmGain;
      bodyFloatY = 0; // Keep feet planted on the ground during left-right sway
      bodyFloatTilt = Math.sin(timeSec * 1.8) * 0.042 * bmGain;
    } else {
      bodyFloatY = -Math.abs(Math.sin(timeSec * 3.6)) * (5.5 + openness * 6) * bmGain;
      const squash = Math.sin(timeSec * 7.2) * 0.015 * bmGain;
      bodyScaleX = 1 - squash;
      bodyScaleY = 1 + squash;
    }
  }

  const perspCfg = getMouthPerspectiveConfigFast(landmarks);
  const perspEnabled = perspCfg.enabled;
  const perspYawDeg = perspEnabled ? perspCfg.yawDeg : 0;
  const perspPitchDeg = perspEnabled ? perspCfg.pitchDeg : 0;
  const perspJawFollow = perspEnabled ? perspCfg.jawFollowChin : 0;
  const perspFarDampen = perspEnabled ? perspCfg.farSideDampen : 0;

  const cg =
    R._cachedMouthGeom &&
    R._cachedMouthGeom.landmarksRef === landmarks &&
    R._cachedMouthGeom.size === size &&
    R._cachedMouthGeom.mouthStyle === mouthStyle &&
    R._cachedMouthGeom.ulX === landmarks.upperLip.x &&
    R._cachedMouthGeom.ulY === landmarks.upperLip.y &&
    R._cachedMouthGeom.llX === landmarks.lowerLip.x &&
    R._cachedMouthGeom.llY === landmarks.lowerLip.y &&
    R._cachedMouthGeom.uiX === landmarks.upperInnerLip?.x &&
    R._cachedMouthGeom.uiY === landmarks.upperInnerLip?.y &&
    R._cachedMouthGeom.liX === landmarks.lowerInnerLip?.x &&
    R._cachedMouthGeom.liY === landmarks.lowerInnerLip?.y &&
    R._cachedMouthGeom.mlX === landmarks.mouthLeft.x &&
    R._cachedMouthGeom.mlY === landmarks.mouthLeft.y &&
    R._cachedMouthGeom.leX === landmarks.leftEye.x &&
    R._cachedMouthGeom.reX === landmarks.rightEye.x &&
    R._cachedMouthGeom.chinX === landmarks.chinBottom.x &&
    R._cachedMouthGeom.chinY === landmarks.chinBottom.y &&
    R._cachedMouthGeom.chinJawLeftX === landmarks.chinJawLeft?.x &&
    R._cachedMouthGeom.chinJawLeftY === landmarks.chinJawLeft?.y &&
    R._cachedMouthGeom.chinLeftX === landmarks.chinLeft?.x &&
    R._cachedMouthGeom.chinLeftY === landmarks.chinLeft?.y &&
    R._cachedMouthGeom.chinRightX === landmarks.chinRight?.x &&
    R._cachedMouthGeom.chinRightY === landmarks.chinRight?.y &&
    R._cachedMouthGeom.chinJawRightX === landmarks.chinJawRight?.x &&
    R._cachedMouthGeom.chinJawRightY === landmarks.chinJawRight?.y &&
    R._cachedMouthGeom.throatX === landmarks.throat?.x &&
    R._cachedMouthGeom.throatY === landmarks.throat?.y &&
    R._cachedMouthGeom.upperLipExtraRef === landmarks.upperLipExtra &&
    R._cachedMouthGeom.lowerLipExtraRef === landmarks.lowerLipExtra &&
    R._cachedMouthGeom.upperExtraLen === (landmarks.upperLipExtra?.length ?? 0) &&
    R._cachedMouthGeom.lowerExtraLen === (landmarks.lowerLipExtra?.length ?? 0) &&
    R._cachedMouthGeom.perspEnabled === perspEnabled &&
    R._cachedMouthGeom.perspYawDeg === perspYawDeg &&
    R._cachedMouthGeom.perspPitchDeg === perspPitchDeg &&
    R._cachedMouthGeom.perspJawFollow === perspJawFollow &&
    R._cachedMouthGeom.perspFarDampen === perspFarDampen
      ? R._cachedMouthGeom
      : (() => {
          const fullLm = resolveFullLandmarks(landmarks);
          const ml = toPx(fullLm.mouthLeft, size);
          const mr = toPx(fullLm.mouthRight, size);
          const ul = toPx(fullLm.upperLip, size);
          const ll = toPx(fullLm.lowerLip, size);
          const chin = toPx(fullLm.chinBottom, size);
          const throat = toPx(fullLm.throat ?? deriveThroatAnchor(landmarks), size);
          const le = toPx(fullLm.leftEye, size);
          const re = toPx(fullLm.rightEye, size);
          const leInner = toPx(fullLm.leftEyeInner, size);
          const leOuter = toPx(fullLm.leftEyeOuter, size);
          const leTop = toPx(fullLm.leftEyeTop, size);
          const leBot = toPx(fullLm.leftEyeBottom, size);
          const lb = toPx(fullLm.leftBrowPeak ?? fullLm.leftBrow, size);
          const reInner = toPx(fullLm.rightEyeInner, size);
          const reOuter = toPx(fullLm.rightEyeOuter, size);
          const reTop = toPx(fullLm.rightEyeTop, size);
          const reBot = toPx(fullLm.rightEyeBottom, size);
          const rb = toPx(fullLm.rightBrowPeak ?? fullLm.rightBrow, size);

          const mouthCenterX = (ml.x + mr.x) * 0.5;
          const mouthCenterY = (ul.y + ll.y) * 0.5;
          const rawDx = mr.x - ml.x;
          const rawDy = mr.y - ml.y;
          const mouthWidth = Math.max(28, Math.hypot(rawDx, rawDy));
          const halfW = mouthWidth * 0.5;
          const chinSpan = Math.max(36, Math.hypot(chin.x - ul.x, chin.y - ul.y), chin.y - ul.y);
          const theta = Math.hypot(rawDx, rawDy) > 2 ? Math.atan2(rawDy, rawDx) : 0;
          const cosT = Math.cos(theta);
          const sinT = Math.sin(theta);
          const lipGapProj = (ll.x - ul.x) * -sinT + (ll.y - ul.y) * cosT;
          const restHalfGap = Math.max(0.5, Math.min(mouthWidth * 0.14, lipGapProj * 0.5));
          const eyeSpan = Math.max(36, Math.hypot(re.x - le.x, re.y - le.y));

          const toL = (pt: { x: number; y: number }): LocalPt => {
            const ldx = pt.x - mouthCenterX;
            const ldy = pt.y - mouthCenterY;
            return { u: ldx * cosT + ldy * sinT, v: -ldx * sinT + ldy * cosT };
          };
          const toLF = (pt: { x: number; y: number }): LocalPt => toL(toPx(pt, size));

          const leBotL = toL(leBot);
          const reBotL = toL(reBot);
          const lowerEyeClearanceV = Math.max(mouthWidth * 0.64, Math.min(-leBotL.v, -reBotL.v) - 3);
          const cheekTopReach = Math.max(mouthWidth * 0.72, Math.min(mouthWidth * 1.38, lowerEyeClearanceV * 0.9));
          const cheekHalfWBase = Math.max(mouthWidth * 1.62, eyeSpan * 0.96);

          const mlL = toLF(fullLm.mouthLeft);
          const mrL = toLF(fullLm.mouthRight);
          const ullL = toLF(fullLm.upperLipLeft);
          const ulL = toLF(fullLm.upperLip);
          const ulrL = toLF(fullLm.upperLipRight);
          const lllL = toLF(fullLm.lowerLipLeft);
          const llL = toLF(fullLm.lowerLip);
          const llrL = toLF(fullLm.lowerLipRight);
          const uiL = toLF(fullLm.upperInnerLip);
          const liL = toLF(fullLm.lowerInnerLip);
          const chinJawLeftL = toLF(fullLm.chinJawLeft);
          const chinLeftL = toLF(fullLm.chinLeft);
          const chinL = toLF(fullLm.chinBottom);
          const chinRightL = toLF(fullLm.chinRight);
          const chinJawRightL = toLF(fullLm.chinJawRight);

          const chinHalfSpanU = Math.max(
            mouthWidth * 1.45,
            eyeSpan * 0.88,
            Math.abs(chinJawLeftL.u) + mouthWidth * 0.18,
            Math.abs(chinJawRightL.u) + mouthWidth * 0.18
          );
          const inv2ChinHalfSpanU = 1 / (2 * chinHalfSpanU);
          const chinOrdered = dedupeSortedLipPts(
            [chinJawLeftL, chinLeftL, chinL, chinRightL, chinJawRightL].sort((a, b) => a.u - b.u)
          );
          const chinDropWeightsOrdered = dedupeSortedLipPts(
            [
              { u: chinJawLeftL.u, v: 0.66 },
              { u: chinLeftL.u, v: 0.92 },
              { u: chinL.u, v: 1.0 },
              { u: chinRightL.u, v: 0.92 },
              { u: chinJawRightL.u, v: 0.66 },
            ].sort((a, b) => a.u - b.u)
          );
          const chinMinU = chinOrdered[0].u;
          const chinMaxU = chinOrdered[chinOrdered.length - 1].u;
          for (let i = 0; i <= LIP_LUT_N; i++) {
            const uSample = -chinHalfSpanU + (i / LIP_LUT_N) * 2 * chinHalfSpanU;
            if (uSample < chinMinU) {
              const outDist = chinMinU - uSample;
              const outSpan = Math.max(6, chinHalfSpanU + chinMinU);
              const outT = Math.min(1, outDist / outSpan);
              lutRestChinV[i] = chinOrdered[0].v - outDist * 0.18;
              lutChinDropW[i] = 0.66 * (0.5 * (1 + Math.cos(Math.PI * outT)));
            } else if (uSample > chinMaxU) {
              const outDist = uSample - chinMaxU;
              const outSpan = Math.max(6, chinHalfSpanU - chinMaxU);
              const outT = Math.min(1, outDist / outSpan);
              lutRestChinV[i] = chinOrdered[chinOrdered.length - 1].v - outDist * 0.18;
              lutChinDropW[i] = 0.66 * (0.5 * (1 + Math.cos(Math.PI * outT)));
            } else {
              lutRestChinV[i] = evalPchipN(chinOrdered, uSample);
              lutChinDropW[i] = Math.max(0, Math.min(1, evalPchipN(chinDropWeightsOrdered, uSample)));
            }
          }

          const chinEarlyDist = Math.max(12, chinL.v - llL.v);
          const chinLocalVPre = Math.max(mouthWidth * 0.42, chinL.v);
          const chinMaxRestV = Math.max(
            chinLocalVPre,
            chinJawLeftL.v,
            chinLeftL.v,
            chinRightL.v,
            chinJawRightL.v
          );
          const maxJawDrop = Math.min(
            chinSpan * 0.72,
            Math.max(mouthWidth * 0.36, Math.min(mouthWidth * 0.56, chinSpan * 0.64))
          );
          const submentalTaperSpan = Math.max(
            14,
            Math.min(chinSpan * 0.56, Math.max(chinEarlyDist * 0.52, maxJawDrop * 0.92))
          );
          const chinFloorEndPre = chinMaxRestV + maxJawDrop + submentalTaperSpan;
          const cheekBotEnd = chinMaxRestV + maxJawDrop * 0.48 + Math.max(8, eyeSpan * 0.10);

          const upperExtraL = fullLm.upperLipExtra.map(toLF);
          const lowerExtraL = fullLm.lowerLipExtra.map(toLF);
          const upperOrdered = dedupeSortedLipPts(
            [mlL, ullL, ulL, ulrL, ...upperExtraL, mrL].sort((a, b) => a.u - b.u)
          );
          const lowerOrdered = dedupeSortedLipPts(
            [mlL, lllL, llL, llrL, ...lowerExtraL, mrL].sort((a, b) => a.u - b.u)
          );
          const ullIn = { u: ullL.u, v: ullL.v + Math.max(0, uiL.v - ulL.v) * 0.72 };
          const ulrIn = { u: ulrL.u, v: ulrL.v + Math.max(0, uiL.v - ulL.v) * 0.72 };
          const lllIn = { u: lllL.u, v: lllL.v - Math.max(0, llL.v - liL.v) * 0.72 };
          const llrIn = { u: llrL.u, v: llrL.v - Math.max(0, llL.v - liL.v) * 0.72 };
          const innerUpperOrdered = dedupeSortedLipPts(
            [mlL, ullIn, uiL, ulrIn, mrL].sort((a, b) => a.u - b.u)
          );
          const innerLowerOrdered = dedupeSortedLipPts(
            [mlL, lllIn, liL, llrIn, mrL].sort((a, b) => a.u - b.u)
          );

          const uLeft = mlL.u;
          const uRight = Math.max(uLeft + 8, mrL.u);
          const localSpan = uRight - uLeft;
          const uMidTop = Math.max(uLeft + 4, Math.min(uRight - 4, ulL.u));
          const uMidBot = Math.max(uLeft + 4, Math.min(uRight - 4, llL.u));

          // Optional side-angle / full side-profile mouth perspective invariants (0 overhead when disabled)
          const yawRadGeom = (perspYawDeg * Math.PI) / 180;
          const sinYawGeom = Math.sin(yawRadGeom);
          const absSinYawGeom = Math.abs(sinYawGeom);
          const farSideSign = perspEnabled ? (sinYawGeom < -0.02 ? -1 : sinYawGeom > 0.02 ? 1 : 0) : 0;
          const sideProfileMix =
            perspEnabled && farSideSign !== 0
              ? Math.max(0, Math.min(1, (Math.abs(perspYawDeg) - 42) / 42))
              : 0;
          const midLipU = 0.5 * (uMidTop + uMidBot);
          const obliquePivotU = midLipU * Math.min(1, absSinYawGeom * 1.15 + 0.25);
          const frontSideU = farSideSign > 0 ? uRight : farSideSign < 0 ? uLeft : midLipU;
          const perspPivotU = perspEnabled
            ? obliquePivotU + (frontSideU - obliquePivotU) * (sideProfileMix * 0.62)
            : 0;
          const chinMidOffsetU = chinL.u - 0.5 * (ulL.u + llL.u);
          const chinDropDistGeom = Math.max(16, chinL.v - llL.v);
          const rawChinSlope = Math.max(-0.72, Math.min(0.72, chinMidOffsetU / chinDropDistGeom));
          const jawShearSlope = perspEnabled
            ? Math.max(
                -0.78,
                Math.min(
                  0.78,
                  rawChinSlope * perspJawFollow -
                    sinYawGeom * (0.16 + 0.10 * sideProfileMix) * (1 - perspJawFollow * 0.28) * absSinYawGeom
                )
              )
            : 0;

          const spanTopL = Math.max(4, uMidTop - uLeft);
          const spanTopR = Math.max(4, uRight - uMidTop);
          const ratioTopL = Math.max(0.22, Math.min(0.78, (uMidTop - ullL.u) / spanTopL));
          const ratioTopR = Math.max(0.22, Math.min(0.78, (ulrL.u - uMidTop) / spanTopR));
          const powTopL = Math.log(0.5) / Math.log(ratioTopL);
          const powTopR = Math.log(0.5) / Math.log(ratioTopR);

          const spanBotL = Math.max(4, uMidBot - uLeft);
          const spanBotR = Math.max(4, uRight - uMidBot);
          const ratioBotL = Math.max(0.22, Math.min(0.78, (uMidBot - lllL.u) / spanBotL));
          const ratioBotR = Math.max(0.22, Math.min(0.78, (llrL.u - uMidBot) / spanBotR));
          const powBotL = Math.log(0.5) / Math.log(ratioBotL);
          const powBotR = Math.log(0.5) / Math.log(ratioBotR);

          const ullChordV = mlL.v + (ulL.v - mlL.v) * (1 - ratioTopL);
          const ulrChordV = mrL.v + (ulL.v - mrL.v) * (1 - ratioTopR);
          const topSideLiftL = Math.max(-0.18, Math.min(0.28, (ullChordV - ullL.v) / Math.max(6, mouthWidth * 0.24)));
          const topSideLiftR = Math.max(-0.18, Math.min(0.28, (ulrChordV - ulrL.v) / Math.max(6, mouthWidth * 0.24)));

          const lllChordV = mlL.v + (llL.v - mlL.v) * (1 - ratioBotL);
          const llrChordV = mrL.v + (llL.v - mrL.v) * (1 - ratioBotR);
          const botSideDropL = Math.max(-0.18, Math.min(0.28, (lllL.v - lllChordV) / Math.max(6, mouthWidth * 0.24)));
          const botSideDropR = Math.max(-0.18, Math.min(0.28, (llrL.v - llrChordV) / Math.max(6, mouthWidth * 0.24)));

          const cupidBase =
            mouthStyle === 'lips'
              ? Math.min(0.18, ((ulL.v - 0.5 * (ullL.v + ulrL.v)) / Math.max(6, mouthWidth * 0.16)) * 0.12)
              : 0;

          // Bake static inner-rim & outer lip-ring LUTs once per geometry change (thickness converges to 0 at corners)
          for (let i = 0; i <= LIP_LUT_N; i++) {
            const t01 = i / LIP_LUT_N;
            const uSample = uLeft + t01 * localSpan;
            const rawOutTop = evalPchipN(upperOrdered, uSample);
            const rawOutBot = evalPchipN(lowerOrdered, uSample);
            const rawInTop = evalPchipN(innerUpperOrdered, uSample);
            const rawInBot = evalPchipN(innerLowerOrdered, uSample);
            const inMid = 0.5 * (rawInTop + rawInBot);
            const inTop = Math.max(rawOutTop, Math.min(inMid, rawInTop));
            const inBot = Math.min(rawOutBot, Math.max(inMid, rawInBot));
            const archBell = Math.sin(Math.PI * t01);
            const cornerLock = i === 0 || i === LIP_LUT_N ? 0 : Math.min(1, archBell * 3.5);
            const minEnv =
              (mouthStyle === 'lips' ? mouthWidth * 0.044 : mouthWidth * 0.022) *
              Math.pow(Math.max(0, archBell), 0.78);
            const thickT = Math.max(inTop - rawOutTop, minEnv) * cornerLock;
            const thickB = Math.max(rawOutBot - inBot, minEnv * 1.15) * cornerLock;
            lutRestInnerTop[i] = inTop;
            lutRestInnerBot[i] = inBot;
            lutRestThickTop[i] = thickT;
            lutRestThickBot[i] = thickB;
            lutRestTop[i] = inTop - thickT;
            lutRestBot[i] = inBot + thickB;
          }

          // Precompute static cheek lattice weights once per geometry
          const restMidCenterV = 0.5 * (ulL.v + llL.v);
          const chinLocalV = chinLocalVPre;
          const cheekLatCheekW = Math.min(width * 0.45, cheekHalfWBase);
          const cheekSpanU = Math.max(1, 2 * cheekLatCheekW);
          const cheekSpanV = Math.max(1, cheekTopReach + cheekBotEnd);

          const nasoAu = Math.min(cheekLatCheekW * 0.68, Math.max(halfW * 1.12, mouthWidth * 0.64));
          const nasoAv = restMidCenterV - mouthWidth * 0.24;
          const nasoRu = Math.max(14, mouthWidth * 0.42);
          const nasoRv = Math.max(12, mouthWidth * 0.36);

          const malarAu = Math.min(cheekLatCheekW * 0.72, Math.max(mouthWidth * 0.84, eyeSpan * 0.56));
          const malarAv = Math.max(-cheekTopReach * 0.62, -mouthWidth * 0.50);
          const malarRu = Math.max(16, mouthWidth * 0.52);
          const malarRv = Math.max(14, cheekTopReach * 0.48);

          const buccalAu = Math.min(cheekLatCheekW * 0.76, Math.max(halfW * 1.24, mouthWidth * 0.92, eyeSpan * 0.62));
          const buccalAv = restMidCenterV + mouthWidth * 0.08;
          const buccalRu = Math.max(16, mouthWidth * 0.52);
          const buccalRv = Math.max(14, mouthWidth * 0.46);

          const jawAu = Math.min(cheekLatCheekW * 0.72, Math.max(mouthWidth * 0.80, eyeSpan * 0.54));
          const jawAv = Math.min(cheekBotEnd * 0.62, Math.max(mouthWidth * 0.38, chinLocalV * 0.58));
          const jawRu = Math.max(15, mouthWidth * 0.48);
          const jawRv = Math.max(12, chinLocalV * 0.40);

          const coreRx = Math.max(12, halfW * 0.78);
          const coreRy = Math.max(10, mouthWidth * 0.38);

          const cheekWNaso = R._cachedMouthGeom?.cheekWNaso ?? new Float32Array(CHEEK_VERTS);
          const cheekWMalar = R._cachedMouthGeom?.cheekWMalar ?? new Float32Array(CHEEK_VERTS);
          const cheekWBuccal = R._cachedMouthGeom?.cheekWBuccal ?? new Float32Array(CHEEK_VERTS);
          const cheekWJaw = R._cachedMouthGeom?.cheekWJaw ?? new Float32Array(CHEEK_VERTS);
          const cheekSideSign = R._cachedMouthGeom?.cheekSideSign ?? new Int8Array(CHEEK_VERTS);
          const cheekPin = R._cachedMouthGeom?.cheekPin ?? new Float32Array(CHEEK_VERTS);
          const cheekWNorm = R._cachedMouthGeom?.cheekWNorm ?? new Float32Array(CHEEK_VERTS);

          for (let gy = 0; gy <= CHEEK_GRID_NY; gy++) {
            const v = -cheekTopReach + (gy / CHEEK_GRID_NY) * cheekSpanV;
            const topPin = smoothstep(-cheekTopReach, -cheekTopReach * 0.36, v);
            const botPin = 1 - smoothstep(chinLocalV * 0.68, cheekBotEnd, v);
            const aboveLipUpper = 1 - smoothstep(-mouthWidth * 0.36, -mouthWidth * 0.02, v);

            for (let gx = 0; gx <= CHEEK_GRID_NX; gx++) {
              const u = -cheekLatCheekW + (gx / CHEEK_GRID_NX) * cheekSpanU;
              const absU = Math.abs(u);
              const vIdx = gy * CHEEK_GRID_STRIDE + gx;
              cheekSideSign[vIdx] = u >= 0 ? 1 : -1;

              const latNorm = Math.min(1, absU / Math.max(1, cheekLatCheekW));
              const latPin =
                latNorm < 0.42
                  ? 1
                  : latNorm >= 1
                    ? 0
                    : 0.5 * (1 + Math.cos((Math.PI * (latNorm - 0.42)) / 0.58));
              const lateralNoseClear = smoothstep(mouthWidth * 0.24, mouthWidth * 0.60, absU);
              const nosePin = 1 - aboveLipUpper * (1 - lateralNoseClear);
              const coreEllipseR = Math.hypot(u / coreRx, (v - restMidCenterV) / coreRy);
              const centerCorePin = smoothstep(0.52, 1.18, coreEllipseR);
              const centerAxisPin = smoothstep(mouthWidth * 0.12, mouthWidth * 0.44, absU);
              let farCheekAtten = 1;
              if (perspEnabled && farSideSign !== 0 && (u - perspPivotU) * farSideSign > 0) {
                const farDist = Math.abs(u - perspPivotU);
                const farT = smoothstep(0, mouthWidth * 0.48, farDist);
                farCheekAtten = 1 - perspFarDampen * absSinYawGeom * 0.78 * farT;
                if (sideProfileMix > 0.01) {
                  const frontOver = (u - frontSideU) * farSideSign;
                  if (frontOver > 0) {
                    farCheekAtten *= Math.max(0, 1 - smoothstep(0, mouthWidth * 0.14, frontOver) * sideProfileMix);
                  }
                }
              }
              const pin = latPin * topPin * botPin * nosePin * centerCorePin * centerAxisPin * farCheekAtten;

              cheekPin[vIdx] = pin;
              if (pin <= 0.0005) {
                cheekWNaso[vIdx] = 0;
                cheekWMalar[vIdx] = 0;
                cheekWBuccal[vIdx] = 0;
                cheekWJaw[vIdx] = 0;
                cheekWNorm[vIdx] = 1;
                continue;
              }

              const dNasoU = (absU - nasoAu) / nasoRu;
              const dNasoV = (v - nasoAv) / nasoRv;
              const wNaso = Math.exp(-(dNasoU * dNasoU + dNasoV * dNasoV));

              const dMalarU = (absU - malarAu) / malarRu;
              const dMalarV = (v - malarAv) / malarRv;
              const wMalar = Math.exp(-(dMalarU * dMalarU + dMalarV * dMalarV));

              const dBuccalU = (absU - buccalAu) / buccalRu;
              const dBuccalV = (v - buccalAv) / buccalRv;
              const wBuccal = Math.exp(-(dBuccalU * dBuccalU + dBuccalV * dBuccalV));

              const dJawU = (absU - jawAu) / jawRu;
              const dJawV = (v - jawAv) / jawRv;
              const wJaw = Math.exp(-(dJawU * dJawU + dJawV * dJawV));

              const wNorm = Math.max(1, wNaso + wMalar + wBuccal + wJaw);
              cheekWNaso[vIdx] = wNaso;
              cheekWMalar[vIdx] = wMalar;
              cheekWBuccal[vIdx] = wBuccal;
              cheekWJaw[vIdx] = wJaw;
              cheekWNorm[vIdx] = pin / wNorm;
            }
          }

          R._cachedMouthGeom = {
            landmarksRef: landmarks,
            size,
            mouthStyle,
            ulX: landmarks.upperLip.x,
            ulY: landmarks.upperLip.y,
            llX: landmarks.lowerLip.x,
            llY: landmarks.lowerLip.y,
            uiX: landmarks.upperInnerLip?.x,
            uiY: landmarks.upperInnerLip?.y,
            liX: landmarks.lowerInnerLip?.x,
            liY: landmarks.lowerInnerLip?.y,
            mlX: landmarks.mouthLeft.x,
            mlY: landmarks.mouthLeft.y,
            leX: landmarks.leftEye.x,
            reX: landmarks.rightEye.x,
            chinX: landmarks.chinBottom.x,
            chinY: landmarks.chinBottom.y,
            chinJawLeftX: landmarks.chinJawLeft?.x,
            chinJawLeftY: landmarks.chinJawLeft?.y,
            chinLeftX: landmarks.chinLeft?.x,
            chinLeftY: landmarks.chinLeft?.y,
            chinRightX: landmarks.chinRight?.x,
            chinRightY: landmarks.chinRight?.y,
            chinJawRightX: landmarks.chinJawRight?.x,
            chinJawRightY: landmarks.chinJawRight?.y,
            throatX: landmarks.throat?.x,
            throatY: landmarks.throat?.y,
            upperLipExtraRef: landmarks.upperLipExtra,
            lowerLipExtraRef: landmarks.lowerLipExtra,
            upperExtraLen: landmarks.upperLipExtra?.length ?? 0,
            lowerExtraLen: landmarks.lowerLipExtra?.length ?? 0,
            version: ++R._geomVersionCounter,
            fullLm,
            ml,
            mr,
            ul,
            ll,
            chin,
            throat,
            le,
            re,
            leInner,
            leOuter,
            leTop,
            leBot,
            lb,
            reInner,
            reOuter,
            reTop,
            reBot,
            rb,
            mouthCenterX,
            mouthCenterY,
            mouthWidth,
            halfW,
            chinSpan,
            theta,
            cosT,
            sinT,
            restHalfGap,
            eyeSpan,
            lowerEyeClearanceV,
            cheekTopReach,
            cheekHalfWBase,
            chinHalfSpanU,
            inv2ChinHalfSpanU,
            chinMaxRestV,
            submentalTaperSpan,
            chinFloorEndPre,
            maxJawDrop,
            uLeft,
            uRight,
            localSpan,
            uMidTop,
            uMidBot,
            spanTopL,
            spanTopR,
            powTopL,
            powTopR,
            spanBotL,
            spanBotR,
            powBotL,
            powBotR,
            topSideLiftL,
            topSideLiftR,
            botSideDropL,
            botSideDropR,
            cupidBase,
            restMidCenterV,
            chinLocalV,
            cheekWNaso,
            cheekWMalar,
            cheekWBuccal,
            cheekWJaw,
            cheekSideSign,
            cheekPin,
            cheekWNorm,
            cheekLatCheekW,
            cheekSpanU,
            cheekSpanV,
            lastArchVersion: -1,
            lastArchRoundness: -1,
            lastArchRingBoost: -1,
            lastArchLaughWeight: -1,
            lastArchSideMix: -1,
            lastArchOpenness: -1,
            perspEnabled,
            perspYawDeg,
            perspPitchDeg,
            perspJawFollow,
            perspFarDampen,
            perspPivotU,
            jawShearSlope,
            farSideSign,
            sideProfileMix,
            autoEstYawDeg: estimateMouthPerspectiveFromLandmarks(landmarks).yawDeg,
          };
          return R._cachedMouthGeom;
        })();

  const {
    fullLm,
    ml,
    mr,
    ul,
    ll,
    chin,
    throat,
    le,
    re,
    leInner,
    leOuter,
    leTop,
    leBot,
    lb,
    reInner,
    reOuter,
    reTop,
    reBot,
    rb,
    mouthCenterX,
    mouthCenterY,
    mouthWidth,
    halfW,
    chinSpan,
    theta,
    cosT,
    sinT,
    restHalfGap,
  } = cg;

  const scale = editingAnchors ? 1 : Math.max(0.35, Math.min(1.35, avatarScale));
  const offY = editingAnchors ? 0 : Math.max(-200, Math.min(200, avatarOffsetY));
  const isMiniature = !editingAnchors && scale < 0.999;
  const isMacroCloseUp = !editingAnchors && scale > 1.05;
  const isBounceMode = isLive && bodyMotion?.enabled && bodyMotion.mode === 'bounce';
  const eyeMidY =
    (landmarks.leftEye.y + landmarks.rightEye.y) * 0.5 * (height / 1000);
  const footPivotY = isMiniature
    ? height * 0.95
    : isMacroCloseUp
      ? eyeMidY
      : height * 0.97;
  const swaySpanY = Math.max(height * 0.45, footPivotY - eyeMidY);
  const animSpineX = evaluatedAnimation?.active ? evaluatedAnimation.spineLeanX : 0;
  const animSpineY = evaluatedAnimation?.active ? evaluatedAnimation.spineLeanY : 0;
  const animSpineTilt = evaluatedAnimation?.active ? evaluatedAnimation.spineTiltRad : 0;
  const animSpineScale = evaluatedAnimation?.active ? evaluatedAnimation.spineScale : 1.0;
  const perspBodyYawRad = perspEnabled ? (perspYawDeg * Math.PI) / 180 : 0;
  const perspBodySwayGain = perspEnabled ? 0.42 + 0.58 * Math.abs(Math.cos(perspBodyYawRad)) : 1;
  const perspBodySin = perspEnabled ? Math.sin(perspBodyYawRad) : 0;
  const rawBodySwayX = ambientSwayX + poseLeanX + bodyFloatX + animSpineX;
  const totalSwayX = rawBodySwayX * perspBodySwayGain;
  const totalTilt =
    microTilt +
    poseTilt +
    bodyFloatTilt +
    animSpineTilt +
    (perspEnabled ? rawBodySwayX * 0.0022 * perspBodySin : 0);
  const groundedShearX = Math.max(
    -0.06,
    Math.min(0.06, -(totalSwayX / swaySpanY + Math.tan(totalTilt) * 0.55))
  );
  const safeOverscan = isLive
    ? isMiniature
      ? 1.0
      : Math.max(1.055, isMacroCloseUp ? 1.055 : 1 + Math.abs(groundedShearX) * 1.08)
    : 1;
  const effScale = safeOverscan * poseScale * scale * animSpineScale;

  // Prepare cached atmospheric ambient stage for miniature (dwarf mode), composited behind character at end of frame
  if (isMiniature && backdropMode !== 'none' && backdropMode !== 'transparent' && !hasCustomBg) {
    if (
      !R.cachedBackdropCanvas ||
      R.cachedBackdropW !== width ||
      R.cachedBackdropH !== height ||
      R.cachedBackdropMode !== backdropMode ||
      (backdropMode === 'ambient-blur' && R.cachedBackdropSource !== rawSourceCanvas)
    ) {
      if (!R.cachedBackdropCanvas) {
        R.cachedBackdropCanvas = document.createElement('canvas');
      }
      R.cachedBackdropCanvas.width = width;
      R.cachedBackdropCanvas.height = height;
      R.cachedBackdropSource = rawSourceCanvas;
      R.cachedBackdropW = width;
      R.cachedBackdropH = height;
      R.cachedBackdropMode = backdropMode;
      const bCtx = R.cachedBackdropCanvas.getContext('2d');
      if (bCtx) {
        bCtx.clearRect(0, 0, width, height);
        if (backdropMode === 'ambient-blur') {
          bCtx.save();
          bCtx.filter = 'blur(20px) brightness(0.36) saturate(1.15)';
          bCtx.drawImage(rawSourceCanvas, 0, 0, width, height);
          bCtx.filter = 'none';

          const vignette = bCtx.createRadialGradient(
            width * 0.5, height * 0.62, width * 0.1,
            width * 0.5, height * 0.62, width * 0.72
          );
          vignette.addColorStop(0, 'rgba(15, 23, 42, 0.18)');
          vignette.addColorStop(0.65, 'rgba(15, 23, 42, 0.65)');
          vignette.addColorStop(1, 'rgba(2, 6, 23, 0.95)');
          bCtx.fillStyle = vignette;
          bCtx.fillRect(0, 0, width, height);
          bCtx.restore();
        } else if (backdropMode === 'solid-dark') {
          bCtx.fillStyle = '#020617';
          bCtx.fillRect(0, 0, width, height);
        } else {
          const stageGrad = bCtx.createRadialGradient(
            width * 0.5, height * 0.78, width * 0.08,
            width * 0.5, height * 0.78, width * 0.68
          );
          stageGrad.addColorStop(0, 'rgba(30, 41, 59, 0.92)');
          stageGrad.addColorStop(0.55, 'rgba(15, 23, 42, 0.96)');
          stageGrad.addColorStop(1, 'rgba(2, 6, 23, 1)');
          bCtx.fillStyle = stageGrad;
          bCtx.fillRect(0, 0, width, height);
        }
      }
    }
  }

  const applyGlobalBodyTransform = (targetCtx: CanvasRenderingContext2D) => {
    const pivotX = width * 0.5;
    const effPivotY = footPivotY;

    if (isMacroCloseUp) {
      targetCtx.translate(
        pivotX + totalSwayX,
        effPivotY + breatheY + speechBob + poseLeanY + bodyFloatY + animSpineY + offY
      );
      targetCtx.rotate(totalTilt);
      targetCtx.scale(effScale * bodyScaleX, effScale * bodyScaleY);
      targetCtx.translate(-pivotX, -effPivotY);
      return;
    }

    // Grounded standing / miniature transform:
    // Anchor feet at (pivotX, effPivotY + offY) and apply lateral shear so upper body & head sway
    // left/right while feet remain planted on the ground without lifting or sliding.
    const verticalBounceY = isBounceMode ? bodyFloatY : 0;
    const breatheScaleY =
      1 -
      (breatheY + speechBob + (isBounceMode ? 0 : (poseLeanY + bodyFloatY + animSpineY) * 0.35)) /
        Math.max(240, effPivotY);

    targetCtx.translate(pivotX, effPivotY + verticalBounceY + animSpineY + offY);
    targetCtx.transform(1, 0, groundedShearX, 1, 0, 0);
    targetCtx.scale(effScale * bodyScaleX, effScale * bodyScaleY * breatheScaleY);
    targetCtx.translate(-pivotX, -effPivotY);
  };

  outCtx.save();
  if (!editingAnchors) {
    applyGlobalBodyTransform(outCtx);
  }

  // 1. Draw base portrait frame (already subject-isolated when transparent or custom bg is active)
  if (isMiniature) {
    const cornerR = Math.max(16, Math.round(36 * effScale));
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(0, 0, width, height, cornerR);
    ctx.clip();
    ctx.drawImage(sourceCanvas, 0, 0, width, height);
    ctx.restore();
  } else {
    ctx.drawImage(sourceCanvas, 0, 0, width, height);
  }

  // 1a. Optional limb / tentacle / appendage harmonic motion warp
  if (isLive && bodyMotion?.enabled && sourcePixels) {
    applyBodyMotionWarp(
      ctx,
      sourcePixels,
      width,
      height,
      le,
      re,
      chin,
      mouthWidth,
      openness,
      timeSec,
      bodyMotion
    );
  }

  // 1b. Physiological Chest Heartbeat Expansion
  if (isLive && hbActive > 0.02) {
    const chestTopFloor = chin.y + Math.max(24, chinSpan * 0.2);
    const availableChestH = height * 0.95 - chestTopFloor;
    const chestX = Math.max(width * 0.25, Math.min(width * 0.75, mouthCenterX));
    const chestY = chestTopFloor + Math.max(16, availableChestH * 0.52);
    const chestRx = Math.max(56, width * 0.22);
    const chestRy = Math.max(14, Math.min(availableChestH * 0.46, (height - chin.y) * 0.34));

    if (isLive && hbActive > 0.02 && hbPulse > 0.01 && availableChestH > 26) {
      const chestScale = 1 + hbPulse * 0.012;
      ctx.save();
      ctx.beginPath();
      ctx.ellipse(chestX, chestY, chestRx, chestRy, 0, 0, Math.PI * 2);
      ctx.clip();
      ctx.globalAlpha = 0.72;
      ctx.translate(chestX, chestY - hbPulse * 1.4);
      ctx.scale(chestScale, chestScale);
      ctx.translate(-chestX, -chestY);
      ctx.drawImage(sourceCanvas, 0, 0, width, height);
      ctx.restore();
    }

  }

  // 1c. 2D Rigged Arms (2-Bone IK + LBS Skinning + Z-Layering) & Shoulder Lift Fallback
  const solvedBody = bodyRig
    ? evaluateLiveBodyPose(
        bodyRig,
        gesture ?? null,
        externalMotionDrive ?? null,
        isLive,
        evaluatedAnimation ?? null
      )
    : null;
  const hasManualHandPose = Boolean(
    (bodyRig?.anchors?.leftArm?.visible &&
      ((bodyRig?.anchors?.leftArm?.poseClass &&
        bodyRig?.anchors?.leftArm?.poseClass !== 'neutral' &&
        bodyRig?.anchors?.leftArm?.poseClass !== 'open-palm') ||
        hasActiveHandJointAngles(bodyRig?.anchors?.leftArm?.fingerJointAngles))) ||
      (bodyRig?.anchors?.rightArm?.visible &&
        ((bodyRig?.anchors?.rightArm?.poseClass &&
          bodyRig?.anchors?.rightArm?.poseClass !== 'neutral' &&
          bodyRig?.anchors?.rightArm?.poseClass !== 'open-palm') ||
          hasActiveHandJointAngles(bodyRig?.anchors?.rightArm?.fingerJointAngles)))
  );
  const hasManualIkOrExternal = Boolean(
    bodyRig?.ikTargets?.leftWrist ||
      bodyRig?.ikTargets?.rightWrist ||
      hasManualHandPose ||
      externalMotionDrive ||
      evaluatedAnimation?.active
  );

  let lbsRenderedLeft = false;
  let lbsRenderedRight = false;
  let renderLbsSideRef:
    | ((
        targetCtx: CanvasRenderingContext2D,
        side: 'left' | 'right',
        layerFilter: 'behind-torso' | 'front-of-torso'
      ) => void)
    | null = null;

  if (bodyRig && bodySegCache && solvedBody) {
    const canAnimateBody = isLive || hasManualIkOrExternal;
    const hasLbsCover = (side: 'left' | 'right'): boolean => {
      const sideCache = side === 'left' ? bodySegCache.leftArm : bodySegCache.rightArm;
      if (!sideCache) return false;
      const armVis =
        side === 'left' ? bodyRig.partVisibility.leftArm : bodyRig.partVisibility.rightArm;
      if (!armVis) return true;
      const solved = side === 'left' ? solvedBody.left : solvedBody.right;
      return canAnimateBody && solved.displacementMag > 0.2;
    };
    lbsRenderedLeft = hasLbsCover('left');
    lbsRenderedRight = hasLbsCover('right');

    const renderLbsSide = (
      targetCtx: CanvasRenderingContext2D,
      side: 'left' | 'right',
      layerFilter: 'behind-torso' | 'front-of-torso'
    ) => {
      const sideCache = side === 'left' ? bodySegCache.leftArm : bodySegCache.rightArm;
      const solved = side === 'left' ? solvedBody.left : solvedBody.right;
      const armVis =
        side === 'left'
          ? bodyRig.partVisibility.leftArm
          : bodyRig.partVisibility.rightArm;
      const handVis =
        side === 'left'
          ? bodyRig.partVisibility.leftHand
          : bodyRig.partVisibility.rightHand;

      if (!sideCache || !armVis) return;

      if (!canAnimateBody || solved.displacementMag <= 0.2) {
        return;
      }

      if (solved.zLayer === layerFilter) {
        renderSkinnedArmAndHand(targetCtx, bodySegCache, sideCache, solved, handVis);
      }
    };

    // Erase/inpaint static rest-pose arm footprint ONCE at the base layer BEFORE behind-torso arms or head turn
    for (const side of ['left', 'right'] as const) {
      const sideCache = side === 'left' ? bodySegCache.leftArm : bodySegCache.rightArm;
      if (!sideCache) continue;
      const armVis =
        side === 'left' ? bodyRig.partVisibility.leftArm : bodyRig.partVisibility.rightArm;
      const solved = side === 'left' ? solvedBody.left : solvedBody.right;
      if (!armVis || (canAnimateBody && solved.displacementMag > 0.2)) {
        inpaintArmRestFootprint(ctx, sideCache);
      }
    }

    renderLbsSideRef = renderLbsSide;
    // Depth-ordered composite: behind-torso arms now; front-of-torso arms after head turn
    renderLbsSide(ctx, 'left', 'behind-torso');
    renderLbsSide(ctx, 'right', 'behind-torso');
  }

  let pendingFallbackLeftPart: SideArmPart | null = null;
  let pendingFallbackLeftAngle = 0;
  let pendingFallbackLeftLift = 0;
  let pendingFallbackLeftWave = 0;
  let pendingFallbackRightPart: SideArmPart | null = null;
  let pendingFallbackRightAngle = 0;
  let pendingFallbackRightLift = 0;
  let pendingFallbackRightWave = 0;

  if (isLive && gesture) {
    const leftLift = gesture.leftShoulderLift;
    const rightLift = gesture.rightShoulderLift;

    // Subtle shoulder elevation for close-up & half-body portraits when no detached arm rig covers that side
    const drawShoulderLift = (isLeft: boolean, liftPx: number) => {
      if (Math.abs(liftPx) < 0.25) return;
      const sx = isLeft ? width * 0.24 : width * 0.76;
      const sy = Math.min(height * 0.88, chin.y + Math.max(42, (height - chin.y) * 0.45));
      const rx = width * 0.18;
      const ry = Math.max(44, (height - chin.y) * 0.36);

      ctx.save();
      ctx.beginPath();
      ctx.ellipse(sx, sy, rx, ry, 0, 0, Math.PI * 2);
      ctx.clip();
      ctx.globalAlpha = 0.78;
      ctx.translate(0, -liftPx * 0.75);
      ctx.drawImage(sourceCanvas, 0, 0, width, height);
      ctx.restore();
    };

    const hasSegLeft = Boolean(bodyRig?.partVisibility.leftArm && bodySegCache?.leftArm);
    const hasSegRight = Boolean(bodyRig?.partVisibility.rightArm && bodySegCache?.rightArm);
    if (!lbsRenderedLeft && !hasSegLeft && !armRig?.left) drawShoulderLift(true, leftLift);
    if (!lbsRenderedRight && !hasSegRight && !armRig?.right) drawShoulderLift(false, rightLift);

    // Inpaint background behind static side arms before head warp; draw rotated cutout in front after head warp
    const inpaintFallbackArmBg = (part: SideArmPart | undefined) => {
      if (!part) return;
      if (part.isTransparentBg) {
        ctx.save();
        ctx.globalCompositeOperation = 'destination-out';
        ctx.drawImage(part.bgPatchCanvas, part.boxX, part.boxY);
        ctx.restore();
      } else {
        ctx.drawImage(part.bgPatchCanvas, part.boxX, part.boxY);
      }
    };

    if (!lbsRenderedLeft && !hasSegLeft && armRig?.left) {
      inpaintFallbackArmBg(armRig.left);
      pendingFallbackLeftPart = armRig.left;
      pendingFallbackLeftAngle = gesture.leftArmAngle;
      pendingFallbackLeftLift = leftLift;
      pendingFallbackLeftWave = gesture.handWavePhase;
    }
    if (!lbsRenderedRight && !hasSegRight && armRig?.right) {
      inpaintFallbackArmBg(armRig.right);
      pendingFallbackRightPart = armRig.right;
      pendingFallbackRightAngle = gesture.rightArmAngle;
      pendingFallbackRightLift = rightLift;
      pendingFallbackRightWave = gesture.handWavePhase;
    }
  }

  // 1d. Neck-pivoted 2.5D Head Pose Warp (pitch up/down, yaw turn, roll tilt)
  const animHeadPitch = evaluatedAnimation?.active ? evaluatedAnimation.headPitch : 0;
  const animHeadYaw = evaluatedAnimation?.active ? evaluatedAnimation.headYaw : 0;
  const animHeadRoll = evaluatedAnimation?.active ? evaluatedAnimation.headRollRad : 0;
  const htd = headTurnDebug;
  const htdPitch = htd ? htd.pitch * 0.75 : 0;
  const htdYaw = htd ? htd.yaw * 0.85 : 0;
  const htdRoll = htd ? htd.rollRad : 0;
  const rawHeadPitch = (activeOcular ? (activeOcular.headPitch ?? 0) : 0) + animHeadPitch + htdPitch;
  const rawHeadYaw = (activeOcular ? (activeOcular.headYaw ?? 0) : 0) + animHeadYaw + htdYaw;
  const rawHeadRoll =
    (activeOcular ? (activeOcular.headTiltRad ?? 0) : 0) +
    animHeadRoll +
    (effIsLive && externalMotionDrive?.headTiltRad ? externalMotionDrive.headTiltRad : 0) +
    htdRoll;
  // An explicit head-turn debug pose (yaw/pitch/roll sliders) must drive the
  // head warp even while editing anchors, where allowEyeOverlay is otherwise
  // false. Without this the head-turn sliders appeared to do nothing in the
  // anchor editor.
  const htdActive = Boolean(htd && (htd.yaw !== 0 || htd.pitch !== 0 || htd.rollRad !== 0));
  const hasHeadPose =
    (!editingAnchors || htdActive) &&
    (allowEyeOverlay || htdActive) &&
    (Math.abs(rawHeadPitch) > 0.002 ||
      Math.abs(rawHeadYaw) > 0.002 ||
      Math.abs(rawHeadRoll) > 0.0008 ||
      htdActive);

  const eyeMidXHead = (le.x + re.x) * 0.5;
  const eyeMidYHead = (le.y + re.y) * 0.5;
  const faceHHead = Math.max(36, chin.y - eyeMidYHead, cg.eyeSpan * 0.85);
  const effHeadProfileYawDeg = perspEnabled
    ? perspYawDeg
    : Math.abs(cg.autoEstYawDeg) >= 22
      ? cg.autoEstYawDeg
      : 0;
  const hasProfileYaw = Math.abs(effHeadProfileYawDeg) > 1;
  const perspHeadYawRad = hasProfileYaw ? (effHeadProfileYawDeg * Math.PI) / 180 : 0;
  const perspHeadSin = hasProfileYaw ? Math.sin(perspHeadYawRad) : 0;
  const perspHeadCos = hasProfileYaw ? Math.cos(perspHeadYawRad) : 1;
  const absHeadSin = Math.abs(perspHeadSin);
  const absHeadCos = Math.abs(perspHeadCos);

  const headCx = (eyeMidXHead + mouthCenterX) * 0.5 - perspHeadSin * faceHHead * 0.22;
  const headCy = eyeMidYHead + faceHHead * 0.36;
  const maxNeckPivotDrop = Math.max(8, faceHHead * (0.10 + 0.11 * absHeadSin));
  let neckPivotX = headCx - perspHeadSin * faceHHead * 0.44;
  let neckPivotY = Math.min(height * 0.94, chin.y + maxNeckPivotDrop * 0.78);
  if (bodyRig?.anchors.neck) {
    const rigNx = (bodyRig.anchors.neck.x / 1000) * width;
    const rigNy = (bodyRig.anchors.neck.y / 1000) * height;
    if (rigNy >= eyeMidYHead - faceHHead * 0.15 && rigNy <= chin.y + faceHHead * 1.15) {
      neckPivotX = neckPivotX * (0.42 + 0.22 * absHeadSin) + rigNx * (0.58 - 0.22 * absHeadSin);
      neckPivotY = Math.max(chin.y + 4, Math.min(chin.y + maxNeckPivotDrop, rigNy));
    }
  } else if (throat) {
    neckPivotX = neckPivotX * (0.65 + 0.15 * absHeadSin) + throat.x * (0.35 - 0.15 * absHeadSin);
    neckPivotY = Math.max(chin.y + 4, Math.min(chin.y + maxNeckPivotDrop, throat.y * 0.55 + chin.y * 0.45));
  }
  const headPitchC = Math.max(-1.0, Math.min(1.0, rawHeadPitch));
  const headYawC = Math.max(-1.0, Math.min(1.0, rawHeadYaw));
  const headRollC = Math.max(-0.22, Math.min(0.22, rawHeadRoll));
  const yawSlideScale = absHeadCos * absHeadCos;
  const headTx =
    headYawC * Math.min(cg.eyeSpan * 0.145, size * 0.028) * (0.16 + 0.84 * yawSlideScale);
  const headTy =
    -headPitchC * Math.min(cg.chinSpan * 0.140, size * 0.026) * (0.18 + 0.82 * absHeadCos);
  const yawForeshorten = 1 - Math.abs(headYawC) * 0.028;
  const headSx = hasProfileYaw
    ? Math.max(0.86, Math.min(1.12, 1 - headYawC * perspHeadSin * (0.045 + 0.075 * absHeadSin) - Math.abs(headYawC) * 0.022))
    : Math.max(0.94, yawForeshorten);
  const headSy = Math.max(0.955, 1 - Math.abs(headPitchC) * 0.026);
  const headRot = Math.max(
    -0.26,
    Math.min(
      0.26,
      headRollC * (0.50 + 0.44 * absHeadCos) +
        headYawC * (0.026 * absHeadCos - perspHeadSin * 0.024 * absHeadSin) -
        headPitchC * perspHeadSin * (0.095 + 0.11 * absHeadSin)
    )
  );

  if (hasHeadPose && sourcePixels) {
    const faceFull = cg.fullLm;
    const facePolyXY = R.headFacePolyXY;
    const facePolyAng = R.headFacePolyAng;
    const normToPxX = width / 1000;
    const normToPxY = height / 1000;
    let facePolyCount = 0;

    const pushFacePt = (pt: Point2D | undefined) => {
      if (!pt || facePolyCount >= 64) return;
      facePolyXY[facePolyCount * 2] = pt.x * normToPxX;
      facePolyXY[facePolyCount * 2 + 1] = pt.y * normToPxY;
      facePolyCount++;
    };
    pushFacePt(faceFull.faceTop);
    pushFacePt(faceFull.faceTempleRight);
    pushFacePt(faceFull.faceCheekRight);
    pushFacePt(faceFull.chinJawRight);
    pushFacePt(faceFull.chinRight);
    pushFacePt(faceFull.chinBottom);
    pushFacePt(faceFull.chinLeft);
    pushFacePt(faceFull.chinJawLeft);
    pushFacePt(faceFull.faceCheekLeft);
    pushFacePt(faceFull.faceTempleLeft);
    const faceExArr = landmarks.faceExtra;
    if (faceExArr && faceExArr.length > 0) {
      for (let i = 0; i < faceExArr.length && facePolyCount < 64; i++) {
        pushFacePt(faceExArr[i]);
      }
    }
    if (facePolyCount >= 3) {
      let cxPoly = 0;
      let cyPoly = 0;
      for (let i = 0; i < facePolyCount; i++) {
        cxPoly += facePolyXY[i * 2];
        cyPoly += facePolyXY[i * 2 + 1];
      }
      cxPoly /= facePolyCount;
      cyPoly /= facePolyCount;
      for (let i = 0; i < facePolyCount; i++) {
        facePolyAng[i] = Math.atan2(facePolyXY[i * 2 + 1] - cyPoly, facePolyXY[i * 2] - cxPoly);
      }
      for (let i = 1; i < facePolyCount; i++) {
        const keyA = facePolyAng[i];
        const keyX = facePolyXY[i * 2];
        const keyY = facePolyXY[i * 2 + 1];
        let j = i - 1;
        while (j >= 0 && facePolyAng[j] > keyA) {
          facePolyAng[j + 1] = facePolyAng[j];
          facePolyXY[(j + 1) * 2] = facePolyXY[j * 2];
          facePolyXY[(j + 1) * 2 + 1] = facePolyXY[j * 2 + 1];
          j--;
        }
        facePolyAng[j + 1] = keyA;
        facePolyXY[(j + 1) * 2] = keyX;
        facePolyXY[(j + 1) * 2 + 1] = keyY;
      }
    }

    const faceContourActiveFlag = Boolean(faceFull.faceContourActive);
    const faceRigidMarginPx = (faceFull.faceRigidMargin ?? 8) * Math.min(normToPxX, normToPxY);
    const faceFeatherScale = faceFull.faceFeatherScale ?? 1.0;

    const hairContourActiveFlag = Boolean(faceFull.hairContourActive);
    let hairPolyCount = 0;
    const hairPolyXY = R.headHairPolyXY;
    if (hairContourActiveFlag) {
      const pushHairPt = (pt: Point2D | undefined) => {
        if (!pt || hairPolyCount >= 32) return;
        hairPolyXY[hairPolyCount * 2] = pt.x * normToPxX;
        hairPolyXY[hairPolyCount * 2 + 1] = pt.y * normToPxY;
        hairPolyCount++;
      };
      pushHairPt(faceFull.hairTipLeft);
      pushHairPt(faceFull.hairLeft);
      pushHairPt(faceFull.hairTop);
      pushHairPt(faceFull.hairRight);
      pushHairPt(faceFull.hairTipRight);
      if (faceFull.hairExtra && faceFull.hairExtra.length > 0) {
        for (let i = 0; i < faceFull.hairExtra.length && hairPolyCount < 32; i++) {
          pushHairPt(faceFull.hairExtra[i]);
        }
      }
    }

    if (isMiniature) {
      const cornerR = Math.max(16, Math.round(36 * effScale));
      ctx.save();
      ctx.beginPath();
      ctx.roundRect(0, 0, width, height, cornerR);
      ctx.clip();
    }
    applyHeadPoseWarp(
      ctx,
      sourcePixels,
      width,
      height,
      headCx,
      headCy,
      neckPivotX,
      neckPivotY,
      cg.eyeSpan,
      mouthWidth,
      chin.y,
      faceHHead,
      headTx,
      headTy,
      headSx,
      headSy,
      headRot,
      perspHeadSin,
      headYawC,
      headPitchC,
      facePolyXY,
      facePolyCount,
      faceContourActiveFlag,
      faceRigidMarginPx,
      faceFeatherScale,
      hairPolyXY,
      hairPolyCount,
      hairContourActiveFlag
    );
    if (showMeshDeformOverlay) {
      drawHeadPoseLatticeOverlay(ctx, width, height, 12);
    }
    if (isMiniature) {
      ctx.restore();
    }
  }

  // 1e. Subtle Larynx / Throat Micro-Movement (in stationary neck space before head affine)
  const throatCfg = getThroatConfigFast(landmarks);
  if (throatCfg.enabled && throatCfg.intensity > 0.004 && sourcePixels && (!editingAnchors || isLive || hasManualOralPose)) {
    const throatNeckFollow = hasHeadPose
      ? 1 - smoothstep(chin.y, chin.y + faceHHead * 0.28, throat.y)
      : 0;
    const effThroatX = throat.x + headTx * throatNeckFollow * 0.35;
    const effThroatY = throat.y + headTy * throatNeckFollow * 0.35;
    applyThroatMicroWarp(
      ctx,
      sourcePixels,
      width,
      height,
      effThroatX,
      effThroatY,
      chin.y + (hasHeadPose ? headTy * 0.55 : 0),
      faceHHead,
      mouthWidth,
      throatCfg.intensity,
      throatCfg.radiusScale,
      throatCfg.submentalPull,
      throatCfg.pitchFollow,
      openness,
      lipPress,
      labiodental,
      peakHz,
      heartbeat ? heartbeat.breathPhase : Math.sin(timeSec * 1.38),
      timeSec
    );
  }

  const applyHeadAffineToCtx = (targetCtx: CanvasRenderingContext2D) => {
    targetCtx.translate(neckPivotX + headTx, neckPivotY + headTy);
    targetCtx.rotate(headRot);
    targetCtx.scale(headSx, headSy);
    targetCtx.translate(-neckPivotX, -neckPivotY);
  };

  if (hasHeadPose) {
    ctx.save();
    applyHeadAffineToCtx(ctx);
  }

  // 2. Smooth 2D Bilinear Inverse Mesh Warp + Oral Cavity Composite (Lips, Oral Slit, Jaw & Chin ROI only)
  const shouldDeform =
    sourcePixels &&
    (openness > 0.008 ||
      Math.abs(spread) > 0.015 ||
      roundness > 0.015 ||
      lipPress > 0.03 ||
      labiodental > 0.03);
  if (!shouldDeform) {
    _meshMouthLive.active = false;
  }

  const eyeSpan = cg.eyeSpan;
  const posSpreadVal = spread > 0 ? spread : 0;
  const negSpreadVal = spread < 0 ? -spread : 0;
  const smileOpenGate = smoothstep(0.24, 0.48, openness + roundness * 0.05);
  const laughStrength = smoothstep(0.18, 0.78, posSpreadVal) * (0.28 + 0.72 * smileOpenGate);
  const animMouthMult =
    mouthStyle === 'anime' || mouthStyle === 'chibi' || mouthStyle === 'cartoon'
      ? 1.12
      : 1.0;

  const bilabialHint = Math.max(0, Math.min(1, lipPress * (1 - labiodental * 0.85)));
  const openPerimeterNarrowCheek =
    Math.max(0, openness - 0.10) * 0.105 * (1 - Math.min(1, posSpreadVal * 0.9)) * (1 - bilabialHint * 0.7);
  const spreadExtend =
    posSpreadVal * 0.24 * Math.min(1.45, expressiveCfg.bigLaugh.widthBoost) * animMouthMult;
  const puckerPinch =
    (roundness * 0.28 + negSpreadVal * 0.13) * Math.min(1.5, expressiveCfg.oPucker.pinchStrength) +
    openPerimeterNarrowCheek;
  const widthModForCheek = Math.max(
    0.45,
    Math.min(1.44, 1 + spreadExtend - puckerPinch)
  );
  const cheekTopReach = cg.cheekTopReach;
  const cheekHalfW = cg.cheekLatCheekW;

  // Dynamic speech-coupled & expressive laugh cheek lift/puff state (softly damped for realistic flush placement)
  const speechOpenCheek = Math.min(1, openness);
  const cheekLiftDriveGlobal = Math.min(
    1.25,
    speechOpenCheek * 0.36 +
      posSpreadVal * 0.42 * (0.25 + 0.75 * smileOpenGate) * expressiveCfg.bigLaugh.cheekLift +
      labiodental * 0.12
  );

  if (shouldDeform && sourcePixels) {
    const glassesCfgMouth = getGlassesConfigFast(landmarks);
    const glassesProtectMouth = glassesCfgMouth.enabled
      ? getGlassesProtectMask(glassesCfgMouth, width, height, size)
      : null;
    const maxJawDrop = cg.maxJawDrop;
    const chinHalfSpanU = cg.chinHalfSpanU;
    const inv2ChinHalfSpanU = cg.inv2ChinHalfSpanU;
    const submentalTaperSpan = cg.submentalTaperSpan;

    const padX = Math.ceil(Math.max(mouthWidth * 1.38, cheekHalfW + 8));
    const padTop = Math.ceil(Math.max(mouthWidth * 0.68, cheekTopReach + 6));
    const padBottom = Math.ceil(
      Math.max(
        chinSpan * 1.35,
        cg.chinMaxRestV + maxJawDrop + submentalTaperSpan + 10
      )
    );

    const roiX = Math.max(0, Math.floor(mouthCenterX - padX));
    const roiY = Math.max(0, Math.floor(mouthCenterY - padTop));
    const roiRight = Math.min(width, Math.ceil(mouthCenterX + padX));
    const roiBottom = Math.min(height, Math.ceil(mouthCenterY + padBottom));
    const roiW = Math.max(4, roiRight - roiX);
    const roiH = Math.max(4, roiBottom - roiY);

    const {
      roiCanvas,
      cavityCanvas: _cavityCanvas,
      tongueCanvas,
      teethCanvas,
      roiCtx,
      cavCtx,
      tongueCtx,
      teethCtx,
      outImageData,
      outImageU32,
    } = getReusableRoiBuffers(roiW, roiH);

    if (roiCtx && cavCtx && tongueCtx && teethCtx && outImageData && outImageU32) {
      const oRingBoost = roundness * 0.048 * Math.min(1.5, expressiveCfg.oPucker.ringRoundness);
      const laughUpperBoost = laughStrength * 0.025 * Math.min(1.5, expressiveCfg.bigLaugh.upperTeethReveal);
      const baseMaxUpLift = mouthWidth * 0.132;
      const maxUpLift = mouthWidth * Math.min(0.17, 0.132 + oRingBoost + laughUpperBoost);

      // Bilabial B/P/M complete closure vs Labiodental F/V tuck
      const rawOpen = openness;
      const bilabialSeal = Math.max(0, Math.min(1, lipPress * (1 - labiodental * 0.85)));
      const labioTuck = Math.max(
        0,
        Math.min(1, labiodental * (1 - Math.max(0, rawOpen - 0.38) * 1.8))
      );
      // Smooth bilabial B/P/M seal attenuation without amplifying rapid vertical jaw snap
      const sealAtten =
        1 - smoothstep(0.36, 0.84, bilabialSeal) * (1 - smoothstep(0.04, 0.24, rawOpen));
      const effectiveOpenness = rawOpen * sealAtten;

      // Two-phase TMJ mandible kinematics: Phase 1 condylar hinge rotation (0..0.42), Phase 2 anterior glide (0.36..1.0)
      const jawHingePhase = smoothstep(0.0, 0.42, effectiveOpenness);
      const jawCondyleSlide = smoothstep(0.36, 1.0, effectiveOpenness);

      const ringRoundWeightPre = roundness * expressiveCfg.oPucker.ringRoundness;
      const oShapeWeight =
        smoothstep(0.18, 0.72, ringRoundWeightPre) *
        (1 - laughStrength * 0.65) *
        (1 - bilabialSeal * 0.85);

      const pressFactor = bilabialSeal * (1 - Math.min(1, effectiveOpenness * 2.5));
      const pressOffset = pressFactor * Math.max(1.8, mouthWidth * 0.048);
      const laughUpperRetract =
        laughStrength * mouthWidth * 0.024 * Math.min(1.5, expressiveCfg.bigLaugh.upperTeethReveal) * (1 - pressFactor);
      const oUpperLiftAdd =
        oShapeWeight *
        effectiveOpenness *
        mouthWidth *
        0.014 *
        Math.min(1.3, expressiveCfg.oPucker.ringRoundness) *
        (1 - pressFactor);
      const upLiftCenter = Math.min(
        mouthWidth * 0.17,
        effectiveOpenness * (0.76 + 0.24 * effectiveOpenness) * maxUpLift -
          pressOffset +
          labioTuck * mouthWidth * 0.036 +
          laughUpperRetract +
          oUpperLiftAdd
      );
      const tmjJawDropCurve = effectiveOpenness * (0.91 + 0.09 * jawCondyleSlide);
      let jawDropCenter = Math.max(0, tmjJawDropCurve * maxJawDrop - pressOffset);

      const localOriginX = mouthCenterX - roiX;
      const localOriginY = mouthCenterY - roiY;
      const ulLocalV = -(ul.x - mouthCenterX) * sinT + (ul.y - mouthCenterY) * cosT;
      const llLocalV = -(ll.x - mouthCenterX) * sinT + (ll.y - mouthCenterY) * cosT;
      const restRimBlend = Math.min(1, Math.max(effectiveOpenness, labioTuck * 0.35, laughStrength * 0.35, roundness * 0.3) * 6.5);

      // Balanced vertical-oval drop when mouth pronounces a sustained/clear O
      if (oShapeWeight > 0.06 && effectiveOpenness > 0.24) {
        const oFloorBlend =
          smoothstep(0.06, 0.22, oShapeWeight) *
          oShapeWeight *
          smoothstep(0.24, 0.50, effectiveOpenness);
        const oneFingerFloor = mouthWidth * 0.235 * oFloorBlend;
        if (jawDropCenter < oneFingerFloor) {
          jawDropCenter = oneFingerFloor;
        }
      }

      // Expressive width modulation with vertical-oval O aspect ratio & constant-perimeter narrowing
      const vertAperturePx = Math.max(
        4,
        upLiftCenter + jawDropCenter + Math.max(0, llLocalV - ulLocalV) * restRimBlend
      );
      const targetOWidthMod = Math.max(
        0.46,
        Math.min(0.76, (vertAperturePx * 0.84) / Math.max(8, mouthWidth))
      );
      const oAspectMix =
        oShapeWeight *
        smoothstep(0.08, 0.38, effectiveOpenness + roundness * 0.14) *
        (mouthStyle === 'beak' ? 0.35 : 0.76);
      const openPerimeterAdjust =
        (openness - effectiveOpenness) * 0.08 * (1 - Math.min(1, posSpreadVal * 1.15));
      const widthMod = Math.max(
        0.45,
        Math.min(
          1.44,
          (widthModForCheek + openPerimeterAdjust) * (1 - oAspectMix) + targetOWidthMod * oAspectMix
        )
      );
      const effectiveHalfW = halfW * widthMod;
      const currentSpan = effectiveHalfW * 2;

      const upperReach = Math.min(
        cheekTopReach * 0.86,
        mouthWidth * (0.34 + roundness * 0.065 * Math.min(1.3, expressiveCfg.oPucker.lipProtrusion))
      );
      const jawHalfW = Math.max(effectiveHalfW * 1.66, mouthWidth * 1.44, eyeSpan * 0.88);
      const cornerReachV = mouthWidth * (0.64 + roundness * 0.16);
      // Expressive commissure corner lift for smiles/laughs vs wide-open drop & gathered corners
      const oCornerCap = 0.055 - 0.033 * smoothstep(0.16, 0.44, oShapeWeight);
      const jawCornerDrop =
        -jawDropCenter *
        0.145 *
        (1 - laughStrength * 0.82) *
        (1 - bilabialSeal * 0.9);
      const baseCornerLift =
        spread > 0
          ? Math.min(
              mouthWidth * 0.18,
              spread *
                mouthWidth *
                (0.105 * Math.min(1.5, expressiveCfg.bigLaugh.cornerLift) * animMouthMult) *
                (0.35 + 0.65 * smileOpenGate)
            )
          : Math.max(-mouthWidth * oCornerCap, spread * mouthWidth * 0.055);
      const cornerLift = baseCornerLift + jawCornerDrop;

      const lumScale = Math.max(0.76, Math.min(1.04, 0.72 + skinLuminance * 0.45));
      const cavityMidV = 0.5 * (ulLocalV + llLocalV);

      const cavTop = ulLocalV - upLiftCenter - Math.max(6, Math.max(0, cornerLift) * 0.88);
      const cavBot = llLocalV + jawDropCenter + Math.max(12, Math.abs(cornerLift) * 0.65 + 10);
      const cavH = Math.max(6, cavBot - cavTop);

      // Skip oral cavity rendering and synchronous GPU->CPU getImageData readback completely when mouth is closed
      const needsOralCavity = bilabialSeal < 0.72 && (jawDropCenter > 0.48 || upLiftCenter > 0.95);
      let cavSubX = 0;
      let cavSubY = 0;
      let cavSubW = 2;
      let cavSubH = 2;
      let cavData: Uint8ClampedArray | null = null;

      const teethSpreadScale = Math.max(
        0.75,
        Math.min(1.42, 1 + posSpreadVal * 0.32 * expressiveCfg.bigLaugh.widthBoost)
      );
      const puckerTeethHide = Math.max(
        0,
        Math.min(
          1,
          ((roundness - 0.28) / 0.50) *
            expressiveCfg.oPucker.teethRecession *
            (1 - Math.max(0, effectiveOpenness - 0.68) * 1.15)
        )
      );
      const laughTeethReveal = laughStrength * expressiveCfg.bigLaugh.upperTeethReveal;

      const jawShearSlope = cg.jawShearSlope;
      const sideProfileMix = cg.sideProfileMix;
      const perspTeethYaw = perspEnabled ? perspYawDeg * perspCfg.teethTongueSync : 0;
      const perspTeethPitch = perspEnabled ? perspPitchDeg * perspCfg.teethTongueSync : 0;
      const cavHalfShearMargin =
        Math.abs(perspTeethYaw) > 1 ? Math.ceil(mouthWidth * (0.14 + 0.22 * sideProfileMix)) : 0;
      const cavAnchorShiftU = perspEnabled
        ? jawShearSlope * (jawDropCenter * 0.25) +
          Math.sin((perspTeethYaw * Math.PI) / 180) * mouthWidth * (0.04 + 0.22 * sideProfileMix)
        : 0;

      if (needsOralCavity) {
        const absCosT = Math.abs(cosT);
        const absSinT = Math.abs(sinT);
        const cavCenterV = 0.5 * (cavTop + cavBot);
        const cavRotCx = cavAnchorShiftU * cosT - cavCenterV * sinT;
        const cavRotCy = cavAnchorShiftU * sinT + cavCenterV * cosT;
        const cavHalfExtX = (effectiveHalfW + 14 + cavHalfShearMargin) * absCosT + (cavH * 0.5 + 4) * absSinT + 3;
        const cavHalfExtY = (effectiveHalfW + 14 + cavHalfShearMargin) * absSinT + (cavH * 0.5 + 4) * absCosT + 3;
        cavSubX = Math.max(0, Math.floor(localOriginX + cavRotCx - cavHalfExtX));
        cavSubY = Math.max(0, Math.floor(localOriginY + cavRotCy - cavHalfExtY));
        const cavSubR = Math.min(roiW, Math.ceil(localOriginX + cavRotCx + cavHalfExtX));
        const cavSubB = Math.min(roiH, Math.ceil(localOriginY + cavRotCy + cavHalfExtY));
        cavSubW = Math.max(2, cavSubR - cavSubX);
        cavSubH = Math.max(2, cavSubB - cavSubY);

        const qCavRelX = Math.round((localOriginX + cavAnchorShiftU * cosT - cavSubX) * 4);
        const qCavRelY = Math.round((localOriginY + cavAnchorShiftU * sinT - cavSubY) * 4);
        const qCavTheta = Math.round(theta * 200);
        const qCavTop = Math.round(cavTop * 4);
        const qCavBot = Math.round(cavBot * 4);
        const qCavMouthW = Math.round(mouthWidth * 4);
        const qCavOpen = Math.round(effectiveOpenness * 120);
        const qCavRound = Math.round(roundness * 48);
        const qCavTLift = Math.round(tongueLift * 48);
        const qCavTCurl = Math.round(tongueCurl * 48);
        const qCavTBlade = Math.round(tongueBlade * 48);
        const qCavTProt = Math.round(tongueProtrusion * 48);
        const qCavLabio = Math.round(labioTuck * 48);
        const qCavCorner = Math.round(cornerLift * 4);
        const qCavLum = Math.round(lumScale * 50);
        const qCavBal = Math.round(teethBalance * 100);
        const qCavGap = Math.round(teethGap * 100);
        const qCavTime4 = effIsLive && effectiveOpenness > 0.08 ? Math.floor(timeSec * 3) : 0;
        const qCavTeethSpread = Math.round(teethSpreadScale * 50);
        const qCavPuckerHide = Math.round(puckerTeethHide * 40);
        const qCavLaughReveal = Math.round(laughTeethReveal * 30);
        const qCavYaw = Math.abs(perspTeethYaw) < 1 ? 0 : Math.round(perspTeethYaw * 0.5);
        const qCavPitch = Math.abs(perspTeethPitch) < 1 ? 0 : Math.round(perspTeethPitch * 0.5);

        const cavCacheHit =
          R.cachedCavValid &&
          R.cachedCavPixels !== null &&
          R.cachedCavW === cavSubW &&
          R.cachedCavH === cavSubH &&
          R.cachedCavRelX === qCavRelX &&
          R.cachedCavRelY === qCavRelY &&
          R.cachedCavTheta === qCavTheta &&
          R.cachedCavTop === qCavTop &&
          R.cachedCavBot === qCavBot &&
          R.cachedCavMouthW === qCavMouthW &&
          R.cachedCavOpen === qCavOpen &&
          R.cachedCavRound === qCavRound &&
          R.cachedCavTLift === qCavTLift &&
          R.cachedCavTCurl === qCavTCurl &&
          R.cachedCavTBlade === qCavTBlade &&
          R.cachedCavTProt === qCavTProt &&
          R.cachedCavLabio === qCavLabio &&
          R.cachedCavCorner === qCavCorner &&
          R.cachedCavLum === qCavLum &&
          R.cachedCavBal === qCavBal &&
          R.cachedCavGap === qCavGap &&
          R.cachedCavStyle === mouthStyle &&
          R.cachedCavTime4 === qCavTime4 &&
          R.cachedCavDentalHash === dentalHash &&
          R.cachedCavTeethSpread === qCavTeethSpread &&
          R.cachedCavPuckerHide === qCavPuckerHide &&
          R.cachedCavLaughReveal === qCavLaughReveal &&
          R.cachedCavYaw === qCavYaw &&
          R.cachedCavPitch === qCavPitch;

        if (cavCacheHit) {
          cavData = R.cachedCavPixels;
        } else {
          cavCtx.clearRect(0, 0, cavSubW, cavSubH);
          cavCtx.save();
          cavCtx.translate(localOriginX + cavAnchorShiftU * cosT - cavSubX, localOriginY + cavAnchorShiftU * sinT - cavSubY);
          cavCtx.rotate(theta);

          const cavPal = resolveOralPaletteFast(dentalConfig);
          const cavTopRgb = cavPal.cavityTop;
          const cavMidRgb = cavPal.cavityMid;
          const cavBotRgb = cavPal.cavityBot;
          const cavStyle = cavPal.cavityStyle;
          const cavLeft = -effectiveHalfW - 14 - cavHalfShearMargin;
          const cavSpanW = currentSpan + 28 + cavHalfShearMargin * 2;

          if (cavStyle === 'anime-cel') {
            cavCtx.fillStyle = `rgb(${cavMidRgb[0]}, ${cavMidRgb[1]}, ${cavMidRgb[2]})`;
            cavCtx.fillRect(cavLeft, cavTop, cavSpanW, cavH);
            cavCtx.fillStyle = `rgb(${cavTopRgb[0]}, ${cavTopRgb[1]}, ${cavTopRgb[2]})`;
            cavCtx.fillRect(cavLeft, cavTop, cavSpanW, cavH * 0.28);
          } else {
            const cavityGrad = cavCtx.createLinearGradient(0, cavTop, 0, cavBot);
            if (mouthStyle === 'beak' && !cavPal.isCustomCavityColor) {
              cavityGrad.addColorStop(0, '#120809');
              cavityGrad.addColorStop(0.55, '#291215');
              cavityGrad.addColorStop(1, '#3f1d20');
            } else if (cavStyle === 'shadowed') {
              cavityGrad.addColorStop(0, `rgb(${Math.round(cavTopRgb[0] * 0.6)}, ${Math.round(cavTopRgb[1] * 0.6)}, ${Math.round(cavTopRgb[2] * 0.6)})`);
              cavityGrad.addColorStop(0.58, `rgb(${Math.round(cavMidRgb[0] * 0.65)}, ${Math.round(cavMidRgb[1] * 0.65)}, ${Math.round(cavMidRgb[2] * 0.65)})`);
              cavityGrad.addColorStop(1, `rgb(${Math.round(cavBotRgb[0] * 0.82)}, ${Math.round(cavBotRgb[1] * 0.82)}, ${Math.round(cavBotRgb[2] * 0.82)})`);
            } else {
              cavityGrad.addColorStop(0, `rgb(${cavTopRgb[0]}, ${cavTopRgb[1]}, ${cavTopRgb[2]})`);
              cavityGrad.addColorStop(0.45, `rgb(${cavMidRgb[0]}, ${cavMidRgb[1]}, ${cavMidRgb[2]})`);
              cavityGrad.addColorStop(1, `rgb(${cavBotRgb[0]}, ${cavBotRgb[1]}, ${cavBotRgb[2]})`);
            }
            cavCtx.fillStyle = cavityGrad;
            cavCtx.fillRect(cavLeft, cavTop, cavSpanW, cavH);

            if (cavStyle === 'warm-glow') {
              const glow = cavCtx.createRadialGradient(
                0,
                cavTop + cavH * 0.56,
                Math.max(2, cavH * 0.08),
                0,
                cavTop + cavH * 0.56,
                Math.max(8, effectiveHalfW * 0.92)
              );
              glow.addColorStop(
                0,
                `rgba(${Math.min(255, Math.round(cavBotRgb[0] * 1.45))}, ${Math.min(255, Math.round(cavBotRgb[1] * 1.35))}, ${Math.min(255, Math.round(cavBotRgb[2] * 1.35))}, 0.55)`
              );
              glow.addColorStop(1, 'rgba(0, 0, 0, 0)');
              cavCtx.fillStyle = glow;
              cavCtx.fillRect(cavLeft, cavTop, cavSpanW, cavH);
            }

            // 3D egg-shaped spacious pharyngeal depth ("含着一个鸡蛋"空间感) inside rounded O chamber
            if (roundness > 0.18) {
              const oChamberMix = Math.min(1, (roundness - 0.18) / 0.52);
              const chamberMidY = cavTop + cavH * 0.48;
              const chamberR = Math.max(8, Math.max(effectiveHalfW * 0.94, cavH * 0.52));
              const eggChamber = cavCtx.createRadialGradient(
                0,
                chamberMidY,
                Math.max(2, chamberR * 0.12),
                0,
                chamberMidY,
                chamberR
              );
              eggChamber.addColorStop(0, `rgba(8, 2, 4, ${(0.64 * oChamberMix).toFixed(3)})`);
              eggChamber.addColorStop(0.55, `rgba(24, 5, 10, ${(0.30 * oChamberMix).toFixed(3)})`);
              eggChamber.addColorStop(1, 'rgba(0, 0, 0, 0)');
              cavCtx.fillStyle = eggChamber;
              cavCtx.fillRect(cavLeft, cavTop, cavSpanW, cavH);
            }
          }

          const isAnimCav = mouthStyle === 'anime' || mouthStyle === 'chibi' || mouthStyle === 'cartoon';
          const upperToothH =
            mouthStyle === 'lips'
              ? Math.min(11.4, Math.max(5.4, mouthWidth * 0.114))
              : isAnimCav
                ? Math.min(10.0, Math.max(4.6, mouthWidth * 0.10))
                : mouthStyle === 'bunny'
                  ? Math.min(9.4, Math.max(4.2, mouthWidth * 0.094))
                  : mouthStyle === 'cat' || mouthStyle === 'muzzle'
                    ? Math.min(8.4, Math.max(3.8, mouthWidth * 0.082))
                    : 0;
          const lowerToothH =
            mouthStyle === 'lips' || isAnimCav
              ? Math.min(8.8, Math.max(4.4, mouthWidth * (mouthStyle === 'lips' ? 0.088 : 0.072))) /
                Math.max(0.5, Math.min(2.0, teethBalance))
              : mouthStyle === 'cat' || mouthStyle === 'muzzle'
                ? Math.min(7.4, Math.max(3.6, mouthWidth * 0.068)) /
                  Math.max(0.5, Math.min(2.0, teethBalance))
                : 0;

          // Center inner-lip boundaries (口缘) so upper teeth stay flush with upper lip and lower teeth track lower lip + jaw
          const ulInnerRestC = sampleLipLut(lutRestInnerTop, 0.5);
          const llInnerRestC = sampleLipLut(lutRestInnerBot, 0.5);
          const innerMidRestC = 0.5 * (ulInnerRestC + llInnerRestC);
          const labioC = labioTuck > 0.05 ? 1 : 0;
          const labioTopC = labioTuck * mouthWidth * 0.026 * labioC;
          const labioBotC = labioTuck * mouthWidth * 0.062 * labioC;
          const topEdgeCenter =
            innerMidRestC -
            (innerMidRestC - ulInnerRestC) * restRimBlend -
            upLiftCenter -
            labioTopC;
          const botEdgeCenter =
            innerMidRestC +
            (llInnerRestC - innerMidRestC) * restRimBlend +
            jawDropCenter -
            labioBotC;

          const upperTeethAnchorY =
            topEdgeCenter -
            upperToothH * (mouthStyle === 'lips' ? 0.34 : 0.28) -
            laughTeethReveal * upperToothH * 0.14;
          const upperTeethEdgeY = upperTeethAnchorY + upperToothH;
          const lowerTeethBottomY = botEdgeCenter + (mouthStyle === 'lips' ? 1.4 : 1.0);
          const lowerTeethCrownY = lowerTeethBottomY - lowerToothH * 0.88;

          const palateContactY =
            mouthStyle === 'beak'
              ? cavityMidV - upLiftCenter + 1.2
              : Math.min(
                  topEdgeCenter + 1.8,
                  cavityMidV - upLiftCenter + 2.0
                );
          const tongueFloorY = botEdgeCenter + 1.6;
          cavCtx.restore();

          // Layer 2: Independent Tongue Layer (口腔内部 -> 舌头 -> 牙齿 -> 嘴唇; TH伸舌时下牙置于舌后)
          tongueCtx.clearRect(0, 0, cavSubW, cavSubH);
          tongueCtx.save();
          tongueCtx.translate(localOriginX + cavAnchorShiftU * cosT - cavSubX, localOriginY + cavAnchorShiftU * sinT - cavSubY);
          tongueCtx.rotate(theta);
          drawTongueLocal(
            tongueCtx,
            palateContactY,
            upperTeethEdgeY,
            tongueFloorY,
            lowerTeethCrownY,
            mouthWidth,
            effectiveOpenness,
            tongueLift,
            tongueCurl,
            tongueBlade,
            tongueProtrusion,
            roundness,
            mouthStyle,
            lumScale,
            timeSec,
            perspTeethYaw,
            perspTeethPitch,
            dentalConfig
          );
          tongueCtx.restore();

          const isInterdentalLayer =
            tongueProtrusion > 0.20 &&
            effectiveOpenness >= 0.05 &&
            (mouthStyle !== 'lips' || lowerTeethCrownY - upperTeethEdgeY > 1.0);

          if (isInterdentalLayer) {
            cavCtx.save();
            cavCtx.translate(localOriginX + cavAnchorShiftU * cosT - cavSubX, localOriginY + cavAnchorShiftU * sinT - cavSubY);
            cavCtx.rotate(theta);
            drawLowerTeethLocal(
              cavCtx,
              lowerTeethBottomY,
              mouthWidth,
              cavH,
              effectiveOpenness,
              roundness,
              mouthStyle,
              lumScale,
              teethBalance,
              teethGap,
              timeSec,
              dentalConfig,
              dentalHash,
              teethSpreadScale,
              Math.min(0.95, puckerTeethHide + labioTuck * 0.85),
              perspTeethYaw,
              perspTeethPitch
            );
            cavCtx.restore();
          }

          // Layer 3: Independent Teeth Layer (upper teeth track upper lip; lower teeth track lower lip + mandible)
          teethCtx.clearRect(0, 0, cavSubW, cavSubH);
          teethCtx.save();
          teethCtx.translate(localOriginX + cavAnchorShiftU * cosT - cavSubX, localOriginY + cavAnchorShiftU * sinT - cavSubY);
          teethCtx.rotate(theta);
          if (!isInterdentalLayer) {
            drawLowerTeethLocal(
              teethCtx,
              lowerTeethBottomY,
              mouthWidth,
              cavH,
              effectiveOpenness,
              roundness,
              mouthStyle,
              lumScale,
              teethBalance,
              teethGap,
              timeSec,
              dentalConfig,
              dentalHash,
              teethSpreadScale,
              Math.min(0.95, puckerTeethHide + labioTuck * 0.85),
              perspTeethYaw,
              perspTeethPitch
            );
          }
          drawUpperTeethLocal(
            teethCtx,
            upperTeethAnchorY,
            mouthWidth,
            Math.max(effectiveOpenness, labioTuck * 0.24, laughStrength * 0.28),
            mouthStyle,
            lumScale,
            teethBalance,
            teethGap,
            timeSec,
            dentalConfig,
            dentalHash,
            teethSpreadScale,
            puckerTeethHide,
            perspTeethYaw,
            perspTeethPitch
          );
          teethCtx.restore();

          // Z-order composite: 口腔内部 (cavCtx [+ 下牙 when TH]) -> 舌头 (tongueCanvas) -> 上牙/牙齿 (teethCanvas)
          cavCtx.drawImage(tongueCanvas, 0, 0);
          cavCtx.drawImage(teethCanvas, 0, 0);

          cavData = cavCtx.getImageData(0, 0, cavSubW, cavSubH).data;
          R.cachedCavPixels = cavData;
          R.cachedCavValid = true;
          R.cachedCavW = cavSubW;
          R.cachedCavH = cavSubH;
          R.cachedCavRelX = qCavRelX;
          R.cachedCavRelY = qCavRelY;
          R.cachedCavTheta = qCavTheta;
          R.cachedCavTop = qCavTop;
          R.cachedCavBot = qCavBot;
          R.cachedCavMouthW = qCavMouthW;
          R.cachedCavOpen = qCavOpen;
          R.cachedCavRound = qCavRound;
          R.cachedCavTLift = qCavTLift;
          R.cachedCavTCurl = qCavTCurl;
          R.cachedCavTBlade = qCavTBlade;
          R.cachedCavTProt = qCavTProt;
          R.cachedCavLabio = qCavLabio;
          R.cachedCavCorner = qCavCorner;
          R.cachedCavLum = qCavLum;
          R.cachedCavBal = qCavBal;
          R.cachedCavGap = qCavGap;
          R.cachedCavStyle = mouthStyle;
          R.cachedCavTime4 = qCavTime4;
          R.cachedCavDentalHash = dentalHash;
          R.cachedCavTeethSpread = qCavTeethSpread;
          R.cachedCavPuckerHide = qCavPuckerHide;
          R.cachedCavLaughReveal = qCavLaughReveal;
          R.cachedCavYaw = qCavYaw;
          R.cachedCavPitch = qCavPitch;
        }
      }

      const cavMaxX = cavSubW - 1;
      const cavMaxY = cavSubH - 1;
      const out = outImageData.data;
      outImageU32.fill(0);

      // Step B: Crisp bicubic inverse warp using cached rest lip LUTs & arch LUTs
      const featherPx = Math.max(
        1.15,
        Math.min(1.65, mouthWidth * 0.019 * (1 - 0.12 * hfCrispness))
      );
      const mouthAntiRingTol = 5 - 1.8 * hfCrispness;

      const sampleRefCheek = (cx: number, cy: number): [number, number, number] => {
        const sx = Math.max(0, Math.min(width - 1, Math.round(cx)));
        const sy = Math.max(0, Math.min(height - 1, Math.round(cy)));
        const sIdx = (sy * width + sx) * 4;
        return [sourcePixels[sIdx], sourcePixels[sIdx + 1], sourcePixels[sIdx + 2]];
      };
      const cheekRefL = sampleRefCheek(
        (le.x + ml.x) * 0.5 - eyeSpan * 0.08,
        (le.y + ml.y) * 0.55
      );
      const cheekRefR = sampleRefCheek(
        (re.x + mr.x) * 0.5 + eyeSpan * 0.08,
        (re.y + mr.y) * 0.55
      );
      const chinSkinRef = sampleRefCheek(
        mouthCenterX,
        ll.y + (chin.y - ll.y) * 0.48
      );

      const cheekStyleGain =
        mouthStyle === 'beak'
          ? 0.30
          : mouthStyle === 'bunny' || mouthStyle === 'muzzle' || mouthStyle === 'cat'
            ? 0.40
            : mouthStyle === 'lips'
              ? 0.56
              : 0.50;
      const speechOpenVal = Math.min(1, effectiveOpenness);
      const roundNormVal = Math.max(0, roundness);
      const laughCheekGain = expressiveCfg.bigLaugh.cheekLift;
      const puckerPinchGain = expressiveCfg.oPucker.pinchStrength;
      const smileNormVal = Math.max(0, cornerLift) / Math.max(12, mouthWidth * 0.22);
      const cheekLiftDrive = Math.min(
        1.55,
        speechOpenVal * 0.54 +
          posSpreadVal * 0.92 * laughCheekGain +
          smileNormVal * 0.58 * laughCheekGain +
          labioTuck * 0.22
      );

      const uLeft = cg.uLeft;
      const localSpan = cg.localSpan;
      const uMidTop = cg.uMidTop;
      const uMidBot = cg.uMidBot;

      const ringRoundWeight = roundness * expressiveCfg.oPucker.ringRoundness;
      const laughArchWeight = laughStrength * Math.min(1.5, expressiveCfg.bigLaugh.cornerLift * 0.72);

      const farSideSign = cg.farSideSign;

      // Recompute arch LUTs only when geometry, O-ring roundness, D-laugh curvature, openness, or side-profile mix changes
      if (
        cg.lastArchVersion !== cg.version ||
        Math.abs(roundness - cg.lastArchRoundness) > 0.002 ||
        Math.abs(ringRoundWeight - cg.lastArchRingBoost) > 0.002 ||
        Math.abs(laughArchWeight - cg.lastArchLaughWeight) > 0.002 ||
        Math.abs(sideProfileMix - cg.lastArchSideMix) > 0.002 ||
        Math.abs(effectiveOpenness - cg.lastArchOpenness) > 0.002
      ) {
        cg.lastArchVersion = cg.version;
        cg.lastArchRoundness = roundness;
        cg.lastArchRingBoost = ringRoundWeight;
        cg.lastArchLaughWeight = laughArchWeight;
        cg.lastArchSideMix = sideProfileMix;
        cg.lastArchOpenness = effectiveOpenness;
        const cupidFlatten = 1 - 0.55 * smoothstep(0.45, 1.0, effectiveOpenness);
        const upperArchExp = Math.max(0.52, 1.18 - ringRoundWeight * 0.42 - laughArchWeight * 0.32);
        const lowerArchExp = Math.max(0.68, 1.16 - ringRoundWeight * 0.36 + laughArchWeight * 0.12);
        const oCircleMix =
          Math.max(0, Math.min(1, (ringRoundWeight - 0.16) / 0.62)) *
          (mouthStyle === 'beak' ? 0.35 : 1.0);
        const restCurveAtten = (1 - oCircleMix * 0.85) * cupidFlatten;
        const spanTopL = cg.spanTopL;
        const spanTopR = cg.spanTopR;
        const powTopL = cg.powTopL;
        const powTopR = cg.powTopR;
        const spanBotL = cg.spanBotL;
        const spanBotR = cg.spanBotR;
        const powBotL = cg.powBotL;
        const powBotR = cg.powBotR;
        const topSideLiftL = cg.topSideLiftL * restCurveAtten;
        const topSideLiftR = cg.topSideLiftR * restCurveAtten;
        const botSideDropL = cg.botSideDropL * (1 - oCircleMix * 0.85);
        const botSideDropR = cg.botSideDropR * (1 - oCircleMix * 0.85);
        const cupidDipFromAnchors =
          mouthStyle === 'lips'
            ? Math.max(0.04 * (1 - roundness * 1.65), cg.cupidBase) * Math.max(0, 1 - roundness * 1.65) * cupidFlatten
            : 0;
        const isCatArch = mouthStyle === 'cat';
        const isBunnyArch = mouthStyle === 'bunny';
        const isMuzzleArch = mouthStyle === 'muzzle';
        const isBeakArch = mouthStyle === 'beak';
        const animalRoundSoften = Math.max(0.42, 1 - ringRoundWeight * 0.48);

        const shapeAnimalUpper = (hxSide: number, baseCos: number): number => {
          if (isCatArch) {
            // Feline ω / :3 philtrum dip below nose pad + twin rounded whisker-pad arches
            const philtrumDip = Math.exp(-(hxSide * hxSide) / 0.052);
            const lobeDist = (hxSide - 0.44) / 0.25;
            const lobeBump = Math.exp(-(lobeDist * lobeDist));
            const catNotch = 0.44 * animalRoundSoften;
            const catLobe = 0.26 * (1 + laughArchWeight * 0.22);
            return Math.max(
              0.08 * (1 - hxSide),
              baseCos * (1 - catNotch * philtrumDip) + catLobe * lobeBump * (1 - hxSide * 0.25)
            );
          }
          if (isBunnyArch) {
            // Rabbit / rodent Y-cleft central philtrum split + plump twin muzzle puffs
            const philtrumDip = Math.exp(-(hxSide * hxSide) / 0.028);
            const lobeDist = (hxSide - 0.36) / 0.22;
            const lobeBump = Math.exp(-(lobeDist * lobeDist));
            return Math.max(
              0.06 * (1 - hxSide),
              baseCos * (1 - 0.54 * animalRoundSoften * philtrumDip) + 0.28 * lobeBump * (1 - hxSide * 0.25)
            );
          }
          if (isMuzzleArch) {
            // Canine / fox broad snout upper arch with subtle medial nose cleft
            const philtrumDip = Math.exp(-(hxSide * hxSide) / 0.038);
            const broad = hxSide < 1 ? Math.pow(Math.cos(Math.PI * 0.5 * hxSide), upperArchExp * 0.88) : 0;
            return Math.max(0, broad * (1 - 0.16 * animalRoundSoften * philtrumDip));
          }
          if (isBeakArch) {
            // Angular avian diamond/V beak ridge
            const tri = hxSide < 1 ? Math.max(0, 1 - Math.pow(hxSide, 0.9)) : 0;
            const triMix = 0.76 * animalRoundSoften;
            return tri * triMix + baseCos * (1 - triMix);
          }
          return baseCos;
        };

        const shapeAnimalLower = (hxSide: number, baseCos: number): number => {
          if (isCatArch) {
            // Cute rounded-triangle / shield feline lower jaw opening
            return hxSide < 1 ? Math.pow(Math.cos(Math.PI * 0.5 * hxSide), lowerArchExp * 1.28) : 0;
          }
          if (isBunnyArch) {
            // Compact centered lower cup framing twin bunny incisors
            return hxSide < 1 ? Math.pow(Math.cos(Math.PI * 0.5 * hxSide), lowerArchExp * 1.52) : 0;
          }
          if (isMuzzleArch) {
            // Broad, deep canine lower mandible drop
            return hxSide < 1 ? Math.pow(Math.cos(Math.PI * 0.5 * hxSide), lowerArchExp * 0.84) : 0;
          }
          if (isBeakArch) {
            const tri = hxSide < 1 ? Math.max(0, 1 - Math.pow(hxSide, 0.88)) : 0;
            const triMix = 0.78 * animalRoundSoften;
            return tri * triMix + baseCos * (1 - triMix);
          }
          return baseCos;
        };

        const blendRoundCircle = (hxSide: number, rawCos: number): number => {
          let val = rawCos;
          if (oCircleMix > 0.002) {
            const circ = hxSide < 1 ? Math.sqrt(Math.max(0, 1 - hxSide * hxSide)) : 0;
            val = rawCos * (1 - oCircleMix) + circ * oCircleMix;
          }
          if (hxSide > 0.84 && !isBeakArch) {
            const cornerBlend = smoothstep(0.84, 1.0, hxSide);
            const smoothCorner = hxSide < 1 ? 0.5 + 0.5 * Math.cos(Math.PI * hxSide) : 0;
            val = val * (1 - cornerBlend * 0.65) + smoothCorner * (cornerBlend * 0.65);
          }
          return val;
        };

        const useSideProfileArch = sideProfileMix > 0.002 && farSideSign !== 0;
        const hingeRiseExp = isBeakArch ? 0.94 : Math.max(0.55, 0.78 - oCircleMix * 0.16);
        const frontRimTaper = 0.36 - 0.12 * oCircleMix;

        for (let i = 0; i <= LIP_LUT_N; i++) {
          const u01 = i / LIP_LUT_N;
          const uSample = uLeft + u01 * localSpan;
          let uArchVal = 0;
          if (uSample <= uMidTop) {
            const t = Math.max(0, Math.min(1, (uMidTop - uSample) / spanTopL));
            const hxSide = Math.pow(t, powTopL);
            const rawCos = hxSide < 1 ? Math.pow(Math.cos(Math.PI * 0.5 * hxSide), upperArchExp) : 0;
            const rawBase = blendRoundCircle(hxSide, rawCos);
            const base = shapeAnimalUpper(hxSide, rawBase);
            const cupidMod =
              cupidDipFromAnchors > 0 && hxSide < 0.5
                ? 1 - cupidDipFromAnchors * Math.exp(-(hxSide * hxSide) / 0.045)
                : 1;
            uArchVal = Math.max(0, base * cupidMod * (1 + topSideLiftL * Math.sin(Math.PI * t)));
          } else {
            const t = Math.max(0, Math.min(1, (uSample - uMidTop) / spanTopR));
            const hxSide = Math.pow(t, powTopR);
            const rawCos = hxSide < 1 ? Math.pow(Math.cos(Math.PI * 0.5 * hxSide), upperArchExp) : 0;
            const rawBase = blendRoundCircle(hxSide, rawCos);
            const base = shapeAnimalUpper(hxSide, rawBase);
            const cupidMod =
              cupidDipFromAnchors > 0 && hxSide < 0.5
                ? 1 - cupidDipFromAnchors * Math.exp(-(hxSide * hxSide) / 0.045)
                : 1;
            uArchVal = Math.max(0, base * cupidMod * (1 + topSideLiftR * Math.sin(Math.PI * t)));
          }

          let lArchVal = 0;
          if (uSample <= uMidBot) {
            const t = Math.max(0, Math.min(1, (uMidBot - uSample) / spanBotL));
            const hxSide = Math.pow(t, powBotL);
            const rawCos = hxSide < 1 ? Math.pow(Math.cos(Math.PI * 0.5 * hxSide), lowerArchExp) : 0;
            const rawBase = blendRoundCircle(hxSide, rawCos);
            const base = shapeAnimalLower(hxSide, rawBase);
            lArchVal = Math.max(0, base * (1 + botSideDropL * Math.sin(Math.PI * t)));
          } else {
            const t = Math.max(0, Math.min(1, (uSample - uMidBot) / spanBotR));
            const hxSide = Math.pow(t, powBotR);
            const rawCos = hxSide < 1 ? Math.pow(Math.cos(Math.PI * 0.5 * hxSide), lowerArchExp) : 0;
            const rawBase = blendRoundCircle(hxSide, rawCos);
            const base = shapeAnimalLower(hxSide, rawBase);
            lArchVal = Math.max(0, base * (1 + botSideDropR * Math.sin(Math.PI * t)));
          }

          if (useSideProfileArch) {
            // Hinged side-profile opening: back cheek corner (s=0) stays anchored, jaw opens toward front lip tip (s=1)
            const sFromBack = farSideSign < 0 ? 1 - u01 : u01;
            let profArch = 0;
            if (sFromBack > 0) {
              if (sFromBack < 0.85) {
                profArch = Math.pow(Math.sin((sFromBack / 0.85) * Math.PI * 0.5), hingeRiseExp);
              } else {
                const rimU = (sFromBack - 0.85) / 0.15;
                profArch = 1 - frontRimTaper * rimU * rimU;
              }
            }
            const profUpper = profArch * (isBeakArch ? 0.94 : 1.0);
            const profLower = profArch * (isCatArch || isBunnyArch ? 0.92 : 1.0);
            uArchVal = uArchVal * (1 - sideProfileMix) + profUpper * sideProfileMix;
            lArchVal = lArchVal * (1 - sideProfileMix) + profLower * sideProfileMix;
          }

          lutUpperArch[i] = Math.min(1.18, uArchVal);
          lutLowerArch[i] = Math.min(1.18, lArchVal);
        }
      }

      // Viscoelastic soft-tissue smoothing for cheek fat pads & buccinator/malar/nasolabial skin
      // (zero lag on lips/jaw/teeth/tongue; prevents high-frequency cheek vibration across rapid phonemes)
      const softCheek = stepCheekSoftTissueInto(
        ctx,
        timeSec,
        effIsLive,
        editingAnchors,
        effectiveOpenness,
        spread,
        roundNormVal,
        cornerLift,
        Math.max(pressFactor, labioTuck),
        smileOpenGate
      );
      const cOpen = softCheek.openness;
      const cSpread = softCheek.spread;
      const cPosSpread = cSpread > 0 ? cSpread : 0;
      const cNegSpread = cSpread < 0 ? -cSpread : 0;
      const cRound = softCheek.roundness;
      const cCornerLift = softCheek.cornerLift;
      const cSmileGate = softCheek.smileGate;
      const cPressFactor = pressFactor > labioTuck ? softCheek.labioPress : 0;
      const cLabioTuck = labioTuck >= pressFactor ? softCheek.labioPress : 0;
      const cHinge = smoothstep(0.0, 0.42, cOpen);
      const cCondyleSlide = smoothstep(0.36, 1.0, cOpen);
      const openDrive = Math.min(1.15, cHinge * 0.72 + cCondyleSlide * 0.43);
      const cJawDropEst = cOpen * (0.86 + 0.14 * cCondyleSlide) * maxJawDrop;
      const smileCheekSpread = cPosSpread * (0.28 + 0.72 * cSmileGate);
      const cSmileNorm = Math.max(0, cCornerLift) / Math.max(12, mouthWidth * 0.22);
      const zygomaticDrive =
        smileCheekSpread * 0.78 * laughCheekGain + cSmileNorm * 0.48 * laughCheekGain;
      const ocularCheekSmile =
        activeOcular && !editingAnchors
          ? Math.max(
              0,
              Math.min(
                1,
                (activeOcular.lowerLidRaise ?? 0) * 0.58 +
                  ((activeOcular.eyeLSmile ?? 0) + (activeOcular.eyeRSmile ?? 0)) * 0.18
              )
            )
          : 0;

      // Nasolabial & alar (nostril wing): subtle alar flare on wide vowels & F/V, gentle smile lift, mild O/U draw-in
      const nasoDu =
        (smileCheekSpread * 0.115 * expressiveCfg.bigLaugh.widthBoost -
          cNegSpread * 0.045 +
          openDrive * 0.044 +
          cLabioTuck * 0.042 +
          cPressFactor * 0.020 -
          cRound * 0.10 * puckerPinchGain) *
        mouthWidth *
        cheekStyleGain;
      const nasoDv =
        (-(smileCheekSpread * 0.10 * laughCheekGain + openDrive * 0.042 + cLabioTuck * 0.038) * mouthWidth -
          cCornerLift * 0.18 * laughCheekGain +
          cJawDropEst * 0.08 +
          (cNegSpread * 0.018 + cRound * 0.016) * mouthWidth) *
        cheekStyleGain;

      // Zygomatic malar apple cheek: primarily driven by genuine smiles/eye-smiles + mild speech lift
      const malarDu =
        (openDrive * 0.032 +
          smileCheekSpread * 0.125 * laughCheekGain +
          ocularCheekSmile * 0.040 -
          cNegSpread * 0.024 -
          cRound * 0.050 * puckerPinchGain) *
        mouthWidth *
        cheekStyleGain;
      const malarDv =
        (-(openDrive * 0.038 + smileCheekSpread * 0.165 * laughCheekGain + ocularCheekSmile * 0.075) *
          mouthWidth -
          Math.max(0, cCornerLift) * 0.22 * laughCheekGain +
          cJawDropEst * 0.045) *
        cheekStyleGain;

      // Buccinator mid-cheek: smooth jaw elongation & O/U draw-in without high-frequency side shaking
      const buccalDu =
        (cSpread * 0.115 * (cSpread > 0 ? expressiveCfg.bigLaugh.widthBoost : puckerPinchGain) -
          cRound * 0.155 * puckerPinchGain -
          (openDrive * 0.088 + cCondyleSlide * 0.030) -
          cPressFactor * 0.030) *
        mouthWidth *
        cheekStyleGain;
      const buccalDv =
        (cJawDropEst * (0.34 + 0.05 * cCondyleSlide) -
          smileCheekSpread * mouthWidth * 0.086 * laughCheekGain -
          cCornerLift * 0.20 +
          (cNegSpread * 0.022 + cRound * 0.014) * mouthWidth) *
        cheekStyleGain;

      // Mentalis / chin-pad & lateral mandibular border: follows smooth jaw drop + lip-seal mentalis elevation
      const jawDu =
        (cSpread * 0.052 -
          openDrive * 0.074 -
          cRound * 0.050 * puckerPinchGain -
          (cPressFactor * 0.026 + cLabioTuck * 0.022)) *
        mouthWidth *
        cheekStyleGain;
      const jawDv =
        (cJawDropEst * (0.64 + 0.06 * cCondyleSlide) -
          smileCheekSpread * mouthWidth * 0.028 * laughCheekGain -
          cRound * mouthWidth * 0.020 * expressiveCfg.oPucker.lipProtrusion -
          (cPressFactor * 0.068 + cLabioTuck * 0.054) * mouthWidth) *
        cheekStyleGain;

      // Smooth volumetric muscle shading (soft-tissue damped so cheek lighting never flickers)
      const malarShadeGain =
        0.042 *
        Math.min(1.4, Math.max(0, zygomaticDrive * 0.85 + openDrive * 0.20 + ocularCheekSmile * 0.42));
      const nasoFoldDrive = Math.max(
        0,
        zygomaticDrive * 0.85 + cLabioTuck * 0.24 + cRound * 0.10
      );
      const nasoShadeGain =
        nasoFoldDrive > 0.06
          ? (mouthStyle === 'lips' ? 0.036 : 0.014) *
            smoothstep(0.06, 0.26, nasoFoldDrive) *
            Math.min(1.45, nasoFoldDrive * laughCheekGain)
          : 0;
      const buccalHollowDrive =
        cRound > 0.08
          ? 0.048 *
            smoothstep(0.08, 0.30, cRound) *
            cRound *
            Math.min(1.45, expressiveCfg.oPucker.lipProtrusion * 0.85)
          : 0;
      const buccalShadeGain =
        buccalHollowDrive +
        (openDrive > 0.14
          ? 0.018 * smoothstep(0.14, 0.36, openDrive) * (openDrive - 0.14)
          : 0);

      const cWNaso = cg.cheekWNaso;
      const cWMalar = cg.cheekWMalar;
      const cWBuccal = cg.cheekWBuccal;
      const cWJaw = cg.cheekWJaw;
      const cSide = cg.cheekSideSign;
      const cPin = cg.cheekPin;
      const cPinNorm = cg.cheekWNorm;

      for (let vIdx = 0; vIdx < CHEEK_VERTS; vIdx++) {
        const pin = cPin[vIdx];
        if (pin <= 0.0005) {
          cheekVertDispU[vIdx] = 0;
          cheekVertDispV[vIdx] = 0;
          cheekVertShade[vIdx] = 0;
          continue;
        }
        const wn = cWNaso[vIdx];
        const wm = cWMalar[vIdx];
        const wb = cWBuccal[vIdx];
        const wj = cWJaw[vIdx];
        const pn = cPinNorm[vIdx];
        cheekVertDispU[vIdx] =
          (wn * nasoDu + wm * malarDu + wb * buccalDu + wj * jawDu) * pn * cSide[vIdx];
        cheekVertDispV[vIdx] =
          (wn * nasoDv + wm * malarDv + wb * buccalDv + wj * jawDv) * pn;
        cheekVertShade[vIdx] =
          (malarShadeGain * wm - nasoShadeGain * wn - buccalShadeGain * wb) * pin;
      }

      const cheekSpanU = cg.cheekSpanU;
      const cheekSpanV = cg.cheekSpanV;
      const invCheekSpanU = CHEEK_GRID_NX / cheekSpanU;
      const invCheekSpanV = CHEEK_GRID_NY / cheekSpanV;

      const invEffectiveHalfW = 1 / effectiveHalfW;
      const invCurrentSpan = 1 / currentSpan;
      const invLocalSpan = 1 / localSpan;
      const invJawHalfW = 1 / jawHalfW;
      const invCheekHalfW = 1 / cheekHalfW;
      const invUpperReach = 1 / upperReach;
      const invSubmentalTaperSpan = 1 / Math.max(8, submentalTaperSpan);
      const invCornerReachV = 1 / cornerReachV;
      const lipRimBandPx = Math.max(4.5, mouthWidth * 0.055);
      const srcClampMaxX = width - 1.001;
      const srcClampMaxY = height - 1.001;
      const srcStride = width * 4;

      const chinLimitV = Math.max(
        cg.chinFloorEndPre + 4,
        cg.chinMaxRestV + maxJawDrop + submentalTaperSpan + 6
      );
      const vMid = 0.5 * (chinLimitV - cheekTopReach);
      const vHalf = 0.5 * (chinLimitV + cheekTopReach);
      const rotCx = localOriginX - vMid * sinT;
      const rotCy = localOriginY + vMid * cosT;
      const absCosT = cosT < 0 ? -cosT : cosT;
      const absSinT = sinT < 0 ? -sinT : sinT;
      const shearMarginPx = jawShearSlope !== 0 ? Math.ceil(Math.abs(jawShearSlope) * (maxJawDrop + submentalTaperSpan)) : 0;
      const extX = (cheekHalfW + shearMarginPx) * absCosT + vHalf * absSinT + 2;
      const extY = (cheekHalfW + shearMarginPx) * absSinT + vHalf * absCosT + 2;
      const pxMin = Math.max(0, Math.floor(rotCx - extX));
      const pxMax = Math.min(roiW - 1, Math.ceil(rotCx + extX));
      const pyMin = Math.max(0, Math.floor(rotCy - extY));
      const pyMax = Math.min(roiH - 1, Math.ceil(rotCy + extY));

      // Precomputed side-angle / side-profile lip scaling & pitch curve invariants (reduces cleanly to symmetric frontal when disabled)
      const perspPivotU = cg.perspPivotU;
      const yawRadFrame = (perspYawDeg * Math.PI) / 180;
      const absSinYawFrame = Math.abs(Math.sin(yawRadFrame));
      const farStretchGain = perspEnabled
        ? Math.max(0.08, 1 - perspFarDampen * absSinYawFrame * (0.62 + 0.30 * sideProfileMix))
        : 1;
      const farCornerGain = perspEnabled
        ? Math.max(0.18, 1 - perspFarDampen * absSinYawFrame * (0.52 + 0.28 * sideProfileMix))
        : 1;
      const pitchCornerBias =
        perspEnabled && Math.abs(perspPitchDeg) > 0.5
          ? -Math.sin((perspPitchDeg * Math.PI) / 180) * mouthWidth * 0.045 * Math.max(0.25, effectiveOpenness)
          : 0;
      const widthModL = farSideSign < 0 ? 1 + (widthMod - 1) * farStretchGain : widthMod;
      const widthModR = farSideSign > 0 ? 1 + (widthMod - 1) * farStretchGain : widthMod;
      const baseSpanL = perspEnabled ? Math.max(4, perspPivotU - uLeft) : halfW;
      const baseSpanR = perspEnabled ? Math.max(4, cg.uRight - perspPivotU) : halfW;
      const obliquePoutGain = perspEnabled
        ? Math.min(1, absSinYawFrame * 0.42 + sideProfileMix * 0.58)
        : 0;
      const sideOPoutPx =
        obliquePoutGain > 0.01 && roundNormVal > 0.05
          ? roundNormVal * expressiveCfg.oPucker.lipProtrusion * mouthWidth * 0.072 * obliquePoutGain
          : 0;
      const sideISpreadRetractPx =
        obliquePoutGain > 0.01 && posSpreadVal > 0.18
          ? posSpreadVal * mouthWidth * 0.048 * obliquePoutGain
          : 0;
      const effSpanL = Math.max(4, baseSpanL * widthModL + (farSideSign < 0 ? sideOPoutPx : 0));
      const effSpanR = Math.max(4, baseSpanR * widthModR + (farSideSign > 0 ? sideOPoutPx : 0));
      const invEffSpanL = 1 / effSpanL;
      const invEffSpanR = 1 / effSpanR;
      const piv01 = perspEnabled ? baseSpanL * invLocalSpan : 0.5;
      const omPiv01 = 1 - piv01;
      const liveAsymWave =
        effIsLive && !editingAnchors && !perspEnabled && Math.abs(cornerLift) > 0.2
          ? 0.024 * Math.sin(timeSec * 0.85)
          : 0;
      const cornerLiftL =
        cornerLift * (farSideSign < 0 ? farCornerGain : 1) * (1 + liveAsymWave) + pitchCornerBias;
      const cornerLiftR =
        cornerLift * (farSideSign > 0 ? farCornerGain : 1) * (1 - liveAsymWave) + pitchCornerBias;
      const jawApertureShearU = jawShearSlope !== 0 ? jawShearSlope * jawDropCenter * 0.55 : 0;

      const uRight = cg.uRight;
      const frontSilhouetteU = farSideSign > 0 ? uRight + sideOPoutPx : uLeft - sideOPoutPx;
      const frontAirFadeSpan = Math.max(5, mouthWidth * 0.16);
      const invFrontAirFadeSpan = 1 / frontAirFadeSpan;
      const effSpanFront = farSideSign > 0 ? effSpanR : effSpanL;
      const restTopEdgeL = lutRestInnerTop[0];
      const restTopEdgeR = lutRestInnerTop[LIP_LUT_N];
      const restBotEdgeL = lutRestInnerBot[0];
      const restBotEdgeR = lutRestInnerBot[LIP_LUT_N];
      const hasCheekActive =
        (nasoDu > 0.001 || nasoDu < -0.001) ||
        (nasoDv > 0.001 || nasoDv < -0.001) ||
        (malarDu > 0.001 || malarDu < -0.001) ||
        (malarDv > 0.001 || malarDv < -0.001) ||
        (buccalDu > 0.001 || buccalDu < -0.001) ||
        (buccalDv > 0.001 || buccalDv < -0.001) ||
        (jawDu > 0.001 || jawDu < -0.001) ||
        (jawDv > 0.001 || jawDv < -0.001) ||
        malarShadeGain > 0.0005 ||
        nasoShadeGain > 0.0005 ||
        buccalShadeGain > 0.0005;

      const vol3DGain = mouthStyle === 'lips' ? 1.0 : mouthStyle === 'beak' ? 0.28 : 0.58;
      const puckerRollGain = Math.min(1.65, roundness * expressiveCfg.oPucker.lipProtrusion);
      const puckerPuffBand = Math.max(8, mouthWidth * (0.172 + 0.022 * Math.min(1, puckerRollGain)));
      const invPuckerPuffBand = 1 / puckerPuffBand;
      const puckerBotBand = puckerPuffBand * 1.18;
      const invPuckerBotBand = 1 / puckerBotBand;
      const poutThickGain = Math.min(
        1.65,
        roundness * expressiveCfg.oPucker.lipProtrusion + negSpreadVal * 0.35
      );
      const smileThinGain = Math.min(
        0.42,
        posSpreadVal * 0.30 * (1 - Math.min(1, roundness * 0.85)) + laughStrength * 0.14
      );
      const pressThinGain = Math.min(0.30, pressFactor * 0.26);
      const thickScaleTop = Math.max(
        0.55,
        Math.min(1.85, (1 + 0.48 * poutThickGain) * (1 - smileThinGain - pressThinGain))
      );
      const thickScaleBot = Math.max(
        0.55,
        Math.min(1.92, (1 + 0.54 * poutThickGain) * (1 - smileThinGain * 1.05 - pressThinGain))
      );
      const zBulgePinch = Math.min(0.11, puckerRollGain * 0.055);
      const lipCheekMarginTop = Math.max(6, mouthWidth * 0.10);
      const lipCheekMarginBot = Math.max(7, mouthWidth * 0.12);
      const lipCheekFeatherV = Math.max(7, mouthWidth * 0.10);
      const noseProtHalfW = mouthWidth * 0.34;
      const invNoseProtHalfW = 1 / Math.max(4, noseProtHalfW);
      const lipRollUpperGain =
        (0.036 * Math.min(1, speechOpenVal + laughStrength * 0.35) + 0.102 * puckerRollGain) *
        vol3DGain;
      const lipRollLowerGain =
        (0.044 * Math.min(1, speechOpenVal + laughStrength * 0.45) + 0.122 * puckerRollGain) *
        vol3DGain;
      const lipMentoShadowGain =
        (0.056 * Math.min(1, effectiveOpenness) + 0.092 * puckerRollGain) * vol3DGain;
      const lipRimBevelGain =
        Math.min(0.22, (0.075 + 0.095 * speechOpenVal + 0.075 * puckerRollGain) * vol3DGain);
      const lipWrapFalloffGain =
        0.040 * Math.min(1.25, speechOpenVal * 0.72 + puckerRollGain * 0.85) * vol3DGain;
      const hasMouthVolShading =
        speechOpenVal > 0.03 ||
        puckerRollGain > 0.06 ||
        laughStrength > 0.12 ||
        labioTuck > 0.12 ||
        pressFactor > 0.15;
      const cornerLaughMix = smoothstep(0.18, 0.55, laughStrength);
      const cornerDarkStart = 0.52 + 0.16 * cornerLaughMix;
      const cornerDarkDepth = 0.62 - 0.22 * cornerLaughMix;
      const gLut = glassesProtectMouth ? glassesProtectMouth.lut : null;
      const gMinX = glassesProtectMouth ? glassesProtectMouth.minX : 0;
      const gMaxX = glassesProtectMouth ? glassesProtectMouth.maxX : -1;
      const gMinY = glassesProtectMouth ? glassesProtectMouth.minY : 0;
      const gMaxY = glassesProtectMouth ? glassesProtectMouth.maxY : -1;

      if (showMeshDeformOverlay) {
        _meshMouthLive.active = true;
        _meshMouthLive.hasCheekActive = hasCheekActive;
        _meshMouthLive.upLiftCenter = upLiftCenter;
        _meshMouthLive.jawDropCenter = jawDropCenter;
        _meshMouthLive.restRimBlend = restRimBlend;
        _meshMouthLive.effectiveHalfW = effectiveHalfW;
        _meshMouthLive.perspPivotU = perspPivotU;
        _meshMouthLive.piv01 = piv01;
        _meshMouthLive.omPiv01 = omPiv01;
        _meshMouthLive.invEffSpanL = invEffSpanL;
        _meshMouthLive.invEffSpanR = invEffSpanR;
        _meshMouthLive.widthModL = widthModL;
        _meshMouthLive.widthModR = widthModR;
        _meshMouthLive.jawHalfW = jawHalfW;
        _meshMouthLive.invJawHalfW = invJawHalfW;
        _meshMouthLive.cornerLiftL = cornerLiftL;
        _meshMouthLive.cornerLiftR = cornerLiftR;
        _meshMouthLive.thickScaleTop = thickScaleTop;
        _meshMouthLive.thickScaleBot = thickScaleBot;
        _meshMouthLive.labioTuck = labioTuck;
        _meshMouthLive.pressOffset = pressOffset;
        _meshMouthLive.sideProfileMix = sideProfileMix;
        _meshMouthLive.farSideSign = farSideSign;
        _meshMouthLive.frontSilhouetteU = frontSilhouetteU;
        _meshMouthLive.invFrontAirFadeSpan = invFrontAirFadeSpan;
        _meshMouthLive.jawApertureShearU = jawApertureShearU;
        _meshMouthLive.sideOPoutPx = sideOPoutPx;
        _meshMouthLive.sideISpreadRetractPx = sideISpreadRetractPx;
        _meshMouthLive.mouthWidth = mouthWidth;
      }

      for (let py = pyMin; py <= pyMax; py++) {
        const dy = py - localOriginY;
        const rowOffset = py * roiW;
        const gy = roiY + py;
        const rowGlassesOff = gLut !== null && gy >= gMinY && gy <= gMaxY ? gy * width : -1;

        for (let px = pxMin; px <= pxMax; px++) {
          if (rowGlassesOff >= 0) {
            const gx = roiX + px;
            if (gx >= gMinX && gx <= gMaxX && gLut![rowGlassesOff + gx] !== 0) {
              continue;
            }
          }
          const dx = px - localOriginX;
          const idx = (rowOffset + px) * 4;

          // Transform to mouth-aligned (u, v)
          const u = dx * cosT + dy * sinT;
          const v = -dx * sinT + dy * cosT;
          const absU = u < 0 ? -u : u;

          if (absU >= cheekHalfW || v <= -cheekTopReach || v >= chinLimitV) {
            continue;
          }

          // 1) Lip aperture inner-rim & outer-ring coordinates mapped around pivot (0 thickness at corners)
          const uFromPiv = u - perspPivotU;
          const isRightSide = uFromPiv >= 0;
          const sideDist = isRightSide ? uFromPiv : -uFromPiv;
          const hx = sideDist * (isRightSide ? invEffSpanR : invEffSpanL);
          let upperArch = 0;
          let lowerArch = 0;
          let restTopOut: number;
          let restBotOut: number;
          let restOuterTopOut: number;
          let restOuterBotOut: number;
          let restThickTopOut = 0;
          let restThickBotOut = 0;
          if (hx < 1) {
            const outU01 = isRightSide ? piv01 + hx * omPiv01 : piv01 - hx * piv01;
            upperArch = sampleLipLut(lutUpperArch, outU01);
            restTopOut = sampleLipLut(lutRestInnerTop, outU01);
            restThickTopOut = sampleLipLut(lutRestThickTop, outU01);
            restOuterTopOut = restTopOut - restThickTopOut;
            if (jawApertureShearU !== 0) {
              const shearCornerFade = hx > 0.68 ? 1 - smoothstep(0.68, 1.0, hx) : 1;
              const uLowFromPiv = u - jawApertureShearU * shearCornerFade - perspPivotU;
              const lowRight = uLowFromPiv >= 0;
              const lowDist = lowRight ? uLowFromPiv : -uLowFromPiv;
              const lowHx = lowDist * (lowRight ? invEffSpanR : invEffSpanL);
              if (lowHx < 1) {
                const lowU01 = lowRight ? piv01 + lowHx * omPiv01 : piv01 - lowHx * piv01;
                lowerArch = sampleLipLut(lutLowerArch, lowU01);
                restBotOut = sampleLipLut(lutRestInnerBot, lowU01);
                restThickBotOut = sampleLipLut(lutRestThickBot, lowU01);
                restOuterBotOut = restBotOut + restThickBotOut;
              } else {
                restBotOut = lowRight ? restBotEdgeR : restBotEdgeL;
                restOuterBotOut = restBotOut;
              }
            } else {
              lowerArch = sampleLipLut(lutLowerArch, outU01);
              restBotOut = sampleLipLut(lutRestInnerBot, outU01);
              restThickBotOut = sampleLipLut(lutRestThickBot, outU01);
              restOuterBotOut = restBotOut + restThickBotOut;
            }
          } else {
            restTopOut = u < 0 ? restTopEdgeL : restTopEdgeR;
            restBotOut = u < 0 ? restBotEdgeL : restBotEdgeR;
            restOuterTopOut = restTopOut;
            restOuterBotOut = restBotOut;
          }
          const lipArch = upperArch > lowerArch ? upperArch : lowerArch;
          const restMidOut = 0.5 * (restTopOut + restBotOut);

          // 2) Wider anatomical mandible (jaw/chin) envelope out to jawHalfW (precomputed LUT)
          const jx = absU * invJawHalfW;
          let jawArch = jx >= 1 ? 0 : sampleLipLut(LUT_JAW_ARCH, jx);
          let frontAirClamp = 1;
          if (sideProfileMix > 0.002 && farSideSign !== 0) {
            const frontOutDist = (u - frontSilhouetteU) * farSideSign;
            if (frontOutDist > 0) {
              const fadeT = frontOutDist * invFrontAirFadeSpan;
              frontAirClamp = fadeT >= 1 ? 0 : 1 - fadeT * fadeT * (3 - 2 * fadeT) * sideProfileMix;
              jawArch *= frontAirClamp;
            }
          }
          const sideCornerLift = isRightSide ? cornerLiftR : cornerLiftL;
          const cornerPinFreeW = Math.max(
            jawArch,
            sampleBellLut(LUT_COS_BELL, Math.min(1, sideDist / Math.max(8, effectiveHalfW * 1.25))) * frontAirClamp
          );

          const smileLiftUpper =
            sideCornerLift > 0
              ? sideCornerLift * (1 - upperArch) * cornerPinFreeW
              : sideCornerLift * (1 - lipArch) * cornerPinFreeW;
          const smileLiftLower =
            sideCornerLift > 0
              ? sideCornerLift * (1 - lowerArch) * cornerPinFreeW
              : sideCornerLift * (1 - lipArch) * cornerPinFreeW;
          const labioTuckCenterW =
            labioTuck > 0.05 && hx < 0.82
              ? sampleBellLut(LUT_COS_BELL, hx / 0.82) * 2 - 1
              : 0;
          const labioTuckBotOffset = labioTuck * mouthWidth * 0.062 * labioTuckCenterW;
          const labioTuckTopOffset = labioTuck * mouthWidth * 0.026 * labioTuckCenterW;

          const topEdge =
            restMidOut -
            (restMidOut - restTopOut) * restRimBlend -
            upLiftCenter * upperArch -
            labioTuckTopOffset -
            smileLiftUpper;
          const botEdge =
            restMidOut +
            (restBotOut - restMidOut) * restRimBlend +
            jawDropCenter * lowerArch -
            labioTuckBotOffset -
            smileLiftLower;
          const defThickTop = restThickTopOut * thickScaleTop;
          const defThickBot = restThickBotOut * thickScaleBot;
          const outerTopEdge = topEdge - defThickTop;
          const outerBotEdge = botEdge + defThickBot;

          // Mandibular U-contour & primary jaw-drop envelope from 5 chin/jaw anchors
          const chinU01 = (u + chinHalfSpanU) * inv2ChinHalfSpanU;
          const restChinV =
            chinU01 <= 0
              ? lutRestChinV[0]
              : chinU01 >= 1
                ? lutRestChinV[LIP_LUT_N]
                : sampleLipLut(lutRestChinV, chinU01);
          const chinArchW =
            chinU01 <= 0 || chinU01 >= 1
              ? 0
              : sampleLipLut(lutChinDropW, chinU01) * frontAirClamp;
          const effMandibleW = chinArchW > jawArch * 0.82 ? chinArchW : jawArch * 0.82;
          const chinDropAtU =
            jawDropCenter * effMandibleW -
            pressOffset * 0.45 * effMandibleW -
            labioTuck * mouthWidth * 0.014 * effMandibleW -
            smileLiftLower * 0.28;

          // Horizontal corner stretch / tight O-pucker inward gather
          const vDiffMid = v - restMidOut;
          const absV = vDiffMid < 0 ? -vDiffMid : vDiffMid;
          const vCornerW =
            absV < cornerReachV
              ? sampleBellLut(LUT_COS_BELL, absV * invCornerReachV)
              : 0;
          const sideWidthMod = isRightSide ? widthModR : widthModL;
          const localWidthScale = 1 + (sideWidthMod - 1) * vCornerW * cornerPinFreeW;
          let srcU = perspPivotU + uFromPiv / (localWidthScale > 0.22 ? localWidthScale : 0.22);
          if (sideOPoutPx > 0.05 && frontAirClamp > 0.001 && absV < puckerPuffBand * 1.45) {
            const poutLipBandW = sampleBellLut(LUT_COS_BELL, absV / (puckerPuffBand * 1.45));
            const poutFrontBias =
              farSideSign > 0
                ? isRightSide
                  ? 1
                  : Math.max(0, 1 - hx * 0.9)
                : !isRightSide
                  ? 1
                  : Math.max(0, 1 - hx * 0.9);
            srcU -= farSideSign * sideOPoutPx * poutLipBandW * poutFrontBias * frontAirClamp;
          }
          if (sideISpreadRetractPx > 0.05 && frontAirClamp > 0.001 && absV < cornerReachV) {
            const retBandW = sampleBellLut(LUT_COS_BELL, absV * invCornerReachV);
            srcU += farSideSign * sideISpreadRetractPx * retBandW * frontAirClamp;
          }
          let srcU01 = (srcU - uLeft) * invLocalSpan;

          // Inside open mouth aperture (closed strictly on bilabial B/P/M stops)
          if (
            cavData !== null &&
            lipArch > 0 &&
            v > topEdge &&
            v < botEdge
          ) {
            const distTop = v - topEdge;
            const distBot = botEdge - v;
            const minVEdgeDist = distTop < distBot ? distTop : distBot;
            const isFrontProfileRim =
              sideProfileMix > 0.05 && farSideSign !== 0 && (isRightSide ? farSideSign > 0 : farSideSign < 0);
            const distFrontProfile = isFrontProfileRim ? (1 - hx) * effSpanFront : 1e6;
            const isFrontEdgeFeather = distFrontProfile < minVEdgeDist;
            const minEdgeDist = isFrontEdgeFeather ? distFrontProfile : minVEdgeDist;

            const cavPx = px - cavSubX;
            const cavPy = py - cavSubY;
            const cX = cavPx < 0 ? 0 : cavPx > cavMaxX ? cavMaxX : cavPx;
            const cY = cavPy < 0 ? 0 : cavPy > cavMaxY ? cavMaxY : cavPy;
            const cIdx = (cY * cavSubW + cX) * 4;
            const cr = cavData[cIdx];
            const cg = cavData[cIdx + 1];
            const cb = cavData[cIdx + 2];
            // Lateral buccal-corridor darkening near corners (brighter lateral smile corridor during wide Big Laugh)
            let cornerShadow = 1;
            if (!isFrontProfileRim && hx > cornerDarkStart) {
              const ct = (hx - cornerDarkStart) / (1 - cornerDarkStart);
              const ctClamp = ct > 1 ? 1 : ct;
              cornerShadow = 1 - cornerDarkDepth * ctClamp * (0.65 + 0.35 * ctClamp);
            }

            if (minEdgeDist >= featherPx) {
              // Inner oral cavity with 3D upper-lip cast overhang & O-tunnel radial depth
              const topShadow =
                distTop < 5.6 ? 0.44 + 0.56 * (distTop / 5.6) : 1;
              const botShadow =
                distBot < 2.8 ? 0.78 + 0.22 * (distBot / 2.8) : 1;
              const oTunnelWall =
                roundNormVal > 0.25 && hx > 0.38
                  ? 1 - 0.24 * Math.min(1, roundNormVal) * ((hx - 0.38) / 0.62)
                  : 1;
              const cavShade = topShadow * botShadow * cornerShadow * oTunnelWall;
              out[idx] = cr * cavShade;
              out[idx + 1] = cg * cavShade;
              out[idx + 2] = cb * cavShade;
              out[idx + 3] = 255;
            } else if (isFrontEdgeFeather) {
              // Side-profile front opening feathers softly into background/air outside front silhouette
              const frontT = smoothstep(0, featherPx, featherPx - minEdgeDist);
              const gxFront = Math.max(0, Math.min(width - 1, roiX + px));
              const gyFront = Math.max(0, Math.min(height - 1, roiY + py));
              const fIdx = (gyFront * width + gxFront) * 4;
              const bgA = sourcePixels[fIdx + 3];
              out[idx] = cr * cornerShadow * (1 - frontT) + sourcePixels[fIdx] * frontT;
              out[idx + 1] = cg * cornerShadow * (1 - frontT) + sourcePixels[fIdx + 1] * frontT;
              out[idx + 2] = cb * cornerShadow * (1 - frontT) + sourcePixels[fIdx + 2] * frontT;
              out[idx + 3] = Math.round(255 * (1 - frontT) + bgA * frontT);
            } else {
              // Crisp C1 anti-aliased lip border sampled from the TRUE inner lip rim (口缘)
              const lipT = smoothstep(0, featherPx, featherPx - minEdgeDist);
              const sRestTop =
                srcU <= uLeft
                  ? restTopEdgeL
                  : srcU >= uRight
                    ? restTopEdgeR
                    : sampleLipLut(lutRestInnerTop, srcU01);
              const sRestBot =
                srcU <= uLeft
                  ? restBotEdgeL
                  : srcU >= uRight
                    ? restBotEdgeR
                    : sampleLipLut(lutRestInnerBot, srcU01);
              const sRestMid = 0.5 * (sRestTop + sRestBot);
              const rimLocalV =
                distTop <= distBot
                  ? sRestMid - (sRestMid - sRestTop) * restRimBlend - 0.35
                  : sRestMid + (sRestBot - sRestMid) * restRimBlend + 0.25;
              const edgeSrcX = mouthCenterX + srcU * cosT - rimLocalV * sinT;
              const edgeSrcY = mouthCenterY + srcU * sinT + rimLocalV * cosT;
              sampleCrispBicubicInto(
                sourcePixels,
                width,
                height,
                edgeSrcX,
                edgeSrcY,
                _rgbScratch,
                mouthAntiRingTol
              );
              const lipShade = distTop <= distBot ? 0.74 : 0.8;
              out[idx] = cr * cornerShadow * (1 - lipT) + _rgbScratch[0] * lipShade * lipT;
              out[idx + 1] = cg * cornerShadow * (1 - lipT) + _rgbScratch[1] * lipShade * lipT;
              out[idx + 2] = cb * cornerShadow * (1 - lipT) + _rgbScratch[2] * lipShade * lipT;
              out[idx + 3] = 255;
            }
            continue;
          }

          // Submental collar/background guard (only engages BELOW the moved mandible contour deformedChinV + 2)
          const minBodyChinV = outerBotEdge + Math.max(6, chinSpan * 0.16);
          const deformedChinV = Math.max(minBodyChinV, restChinV + chinDropAtU);
          const submentalDist = v - deformedChinV;
          let submentalClothGuard = 1;
          if (submentalDist > 2 && submentalDist < submentalTaperSpan) {
            const gx = Math.max(0, Math.min(width - 1, roiX + px));
            const gy = Math.max(0, Math.min(height - 1, roiY + py));
            const oIdx = (gy * width + gx) * 4;
            const guardEngage = submentalDist >= 10 ? 1 : smoothstep(2, 10, submentalDist);
            if (sourcePixels[oIdx + 3] < 24) {
              submentalClothGuard = 1 - guardEngage;
            } else {
              const colDiff =
                Math.abs(sourcePixels[oIdx] - chinSkinRef[0]) +
                Math.abs(sourcePixels[oIdx + 1] - chinSkinRef[1]) +
                Math.abs(sourcePixels[oIdx + 2] - chinSkinRef[2]);
              submentalClothGuard = 1 - guardEngage * smoothstep(115, 235, colDiff);
            }
          } else if (submentalDist >= submentalTaperSpan) {
            submentalClothGuard = 0;
          }

          let srcV = v;
          let shade = 1;

          if (v >= outerTopEdge && v <= topEdge && defThickTop > 0.05) {
            // Inside upper lip ring (outerTopEdge -> topEdge): inner vertices match aperture rim, thickness adapts dynamically
            const ringT = (topEdge - v) / defThickTop;
            if (zBulgePinch > 0.008 && hx < 1.02) {
              const zBell = sampleBellLut(LUT_SIN_BELL, ringT);
              srcU += uFromPiv * zBulgePinch * (hx * 1.32 - 0.38) * zBell * (1 - hx * 0.30);
              srcU01 = (srcU - uLeft) * invLocalSpan;
            }
            const sRestInTop =
              srcU <= uLeft ? restTopEdgeL : srcU >= uRight ? restTopEdgeR : sampleLipLut(lutRestInnerTop, srcU01);
            const sRestInBot =
              srcU <= uLeft ? restBotEdgeL : srcU >= uRight ? restBotEdgeR : sampleLipLut(lutRestInnerBot, srcU01);
            const sRestMid = 0.5 * (sRestInTop + sRestInBot);
            const sRestThickT =
              srcU <= uLeft || srcU >= uRight ? 0 : sampleLipLut(lutRestThickTop, srcU01);
            const targetSrcInnerTop = sRestMid - (sRestMid - sRestInTop) * restRimBlend;
            const targetSrcOuterTop = targetSrcInnerTop - sRestThickT;
            srcV = targetSrcInnerTop + (targetSrcOuterTop - targetSrcInnerTop) * ringT;

            if (hasMouthVolShading) {
              if (hx < 0.94 && ringT < 0.28) {
                shade -= lipRimBevelGain * 0.48 * (1 - ringT / 0.28) * (1 - hx * 0.42);
              }
              if (lipRollUpperGain > 0.008 && hx < 0.90) {
                const crestU = sampleBellLut(LUT_SIN_BELL, ringT);
                shade += (lipRollUpperGain + poutThickGain * 0.042 * vol3DGain) * crestU * (1 - hx * 0.45);
              }
              if (lipWrapFalloffGain > 0.005 && hx > 0.35 && hx < 1.02) {
                const cornerZ = (hx - 0.35) / 0.67;
                shade -= lipWrapFalloffGain * cornerZ * cornerZ * (1 - ringT * 0.45);
              }
            }
          } else if (v < outerTopEdge) {
            const vDist = outerTopEdge - v;
            if (vDist < upperReach) {
              if (zBulgePinch > 0.008 && hx < 1.02 && vDist < puckerPuffBand) {
                const zBell = sampleBellLut(LUT_SIN_BELL, vDist * invPuckerPuffBand);
                srcU += uFromPiv * zBulgePinch * (hx * 1.32 - 0.38) * zBell * (1 - hx * 0.30);
                srcU01 = (srcU - uLeft) * invLocalSpan;
              }
              const sRestInTop =
                srcU <= uLeft ? restTopEdgeL : srcU >= uRight ? restTopEdgeR : sampleLipLut(lutRestInnerTop, srcU01);
              const sRestInBot =
                srcU <= uLeft ? restBotEdgeL : srcU >= uRight ? restBotEdgeR : sampleLipLut(lutRestInnerBot, srcU01);
              const sRestMid = 0.5 * (sRestInTop + sRestInBot);
              const sRestThickT =
                srcU <= uLeft || srcU >= uRight ? 0 : sampleLipLut(lutRestThickTop, srcU01);
              const noseBridgePin =
                absU < noseProtHalfW
                  ? 1 - 0.42 * (1 - absU * invNoseProtHalfW) * smoothstep(upperReach * 0.36, upperReach * 0.88, vDist)
                  : 1;
              const upperProf = sampleBellLut(LUT_COS_BELL, vDist * invUpperReach) * noseBridgePin;
              const targetSrcOuterTop =
                sRestMid - (sRestMid - sRestInTop) * restRimBlend - sRestThickT;
              srcV = v - (outerTopEdge - targetSrcOuterTop) * upperProf;

              if (hasMouthVolShading) {
                if (hx < 0.94 && defThickTop <= 0.05 && vDist < 2.2) {
                  shade -= lipRimBevelGain * 0.48 * (1 - vDist / 2.2) * (1 - hx * 0.42);
                }
                if (lipWrapFalloffGain > 0.005 && hx > 0.35 && hx < 1.02) {
                  const cornerZ = (hx - 0.35) / 0.67;
                  shade -= lipWrapFalloffGain * cornerZ * cornerZ * (1 - vDist * invUpperReach);
                }
              }
            }
          } else if (v < botEdge) {
            // Smooth C1 vertical bridge inside closed/pressed lip slit when cavData is inactive
            const sRestTop =
              srcU <= uLeft ? restTopEdgeL : srcU >= uRight ? restTopEdgeR : sampleLipLut(lutRestInnerTop, srcU01);
            const sRestBot =
              srcU <= uLeft ? restBotEdgeL : srcU >= uRight ? restBotEdgeR : sampleLipLut(lutRestInnerBot, srcU01);
            const sRestMid = 0.5 * (sRestTop + sRestBot);
            const targetSrcRimTop = sRestMid - (sRestMid - sRestTop) * restRimBlend;
            const targetSrcRimBot = sRestMid + (sRestBot - sRestMid) * restRimBlend;
            const slitSpan = botEdge - topEdge;
            const slitT = slitSpan > 0.05 ? (v - topEdge) / slitSpan : 0.5;
            const srcTopV = v - (topEdge - targetSrcRimTop);
            const srcBotV = v - (botEdge - targetSrcRimBot);
            srcV = srcTopV + (srcBotV - srcTopV) * slitT;
            if (jawShearSlope !== 0) {
              srcU -= jawShearSlope * (v - srcV);
              srcU01 = (srcU - uLeft) * invLocalSpan;
            }
          } else if (v <= outerBotEdge && defThickBot > 0.05) {
            // Inside lower lip ring (botEdge -> outerBotEdge): inner vertices match lower rim, thickness scales on pout/smile
            const ringT = (v - botEdge) / defThickBot;
            if (zBulgePinch > 0.008 && hx < 1.05) {
              const zBell = sampleBellLut(LUT_SIN_BELL, ringT);
              srcU += uFromPiv * zBulgePinch * 1.08 * (hx * 1.35 - 0.42) * zBell * (1 - hx * 0.25);
              srcU01 = (srcU - uLeft) * invLocalSpan;
            }
            const sRestInTop =
              srcU <= uLeft ? restTopEdgeL : srcU >= uRight ? restTopEdgeR : sampleLipLut(lutRestInnerTop, srcU01);
            const sRestInBot =
              srcU <= uLeft ? restBotEdgeL : srcU >= uRight ? restBotEdgeR : sampleLipLut(lutRestInnerBot, srcU01);
            const sRestMid = 0.5 * (sRestInTop + sRestInBot);
            const sRestThickB =
              srcU <= uLeft || srcU >= uRight ? 0 : sampleLipLut(lutRestThickBot, srcU01);
            const targetSrcInnerBot = sRestMid + (sRestInBot - sRestMid) * restRimBlend;
            const targetSrcOuterBot = targetSrcInnerBot + sRestThickB;
            srcV = targetSrcInnerBot + (targetSrcOuterBot - targetSrcInnerBot) * ringT;
            if (jawShearSlope !== 0) {
              srcU -= jawShearSlope * (v - srcV);
              srcU01 = (srcU - uLeft) * invLocalSpan;
            }

            if (labioTuck > 0.20 && hx < 0.82 && ringT < 0.55) {
              shade -= 0.18 * labioTuck * (1 - ringT / 0.55) * (1 - hx * 0.38);
            } else if (hasMouthVolShading) {
              if ((jawDropCenter > 2.0 || puckerRollGain > 0.20) && lipArch > 0.04 && ringT < 0.32) {
                shade -= (0.14 + 0.06 * Math.min(1, jawDropCenter * 0.1)) * vol3DGain * (1 - ringT / 0.32);
              } else if (lipRollLowerGain > 0.008 && hx < 0.90) {
                const puckerRoll = sampleBellLut(LUT_SIN_BELL, ringT);
                const wetSheen = puckerRollGain > 0.26 && hx < 0.40 ? 0.038 * (1 - hx / 0.40) * vol3DGain : 0;
                shade += (lipRollLowerGain + poutThickGain * 0.048 * vol3DGain) * puckerRoll * (1 - hx * 0.45) + wetSheen * puckerRoll;
              }
              if (lipWrapFalloffGain > 0.005 && hx > 0.35 && hx < 1.02) {
                const cornerZ = (hx - 0.35) / 0.67;
                shade -= lipWrapFalloffGain * cornerZ * cornerZ * (1 - ringT * 0.45);
              }
            }
          } else {
            const vDist = v > outerBotEdge ? v - outerBotEdge : 0;
            const sRestInTop =
              srcU <= uLeft ? restTopEdgeL : srcU >= uRight ? restTopEdgeR : sampleLipLut(lutRestInnerTop, srcU01);
            const sRestInBot =
              srcU <= uLeft ? restBotEdgeL : srcU >= uRight ? restBotEdgeR : sampleLipLut(lutRestInnerBot, srcU01);
            const sRestMid = 0.5 * (sRestInTop + sRestInBot);
            const sRestThickB =
              srcU <= uLeft || srcU >= uRight ? 0 : sampleLipLut(lutRestThickBot, srcU01);
            const targetSrcOuterBot =
              sRestMid + (sRestInBot - sRestMid) * restRimBlend + sRestThickB;
            const effRestChinV = restChinV > targetSrcOuterBot + 4 ? restChinV : targetSrcOuterBot + 4;
            const chinDisp = deformedChinV - effRestChinV;

            if (v <= deformedChinV) {
              // Lower-lip-to-chin mass: C1-continuous blend from auxiliary lower lip rim (tBody=0) to primary lowered mandible contour (tBody=1)
              if (zBulgePinch > 0.008 && hx < 1.05 && vDist < puckerBotBand) {
                const zBell = sampleBellLut(LUT_SIN_BELL, vDist * invPuckerBotBand);
                srcU += uFromPiv * zBulgePinch * 1.08 * (hx * 1.35 - 0.42) * zBell * (1 - hx * 0.25);
                srcU01 = (srcU - uLeft) * invLocalSpan;
              }
              const bodySpan = deformedChinV - outerBotEdge;
              const tBody = bodySpan > 0.5 ? vDist / bodySpan : 1;
              srcV = targetSrcOuterBot + (effRestChinV - targetSrcOuterBot) * tBody;
              if (jawShearSlope !== 0) {
                srcU -= jawShearSlope * (v - srcV);
                srcU01 = (srcU - uLeft) * invLocalSpan;
              }

              if (hasMouthVolShading) {
                if (lipMentoShadowGain > 0.008 && hx < 0.82 && vDist < puckerBotBand * 1.25) {
                  const mentoPhase = vDist / (puckerBotBand * 1.25);
                  const mentolabial = sampleBellLut(LUT_SIN_BELL, mentoPhase);
                  shade -= lipMentoShadowGain * mentolabial * (1 - hx * 0.65);
                }
                if (lipWrapFalloffGain > 0.005 && hx > 0.35 && hx < 1.02 && vDist < puckerBotBand) {
                  const cornerZ = (hx - 0.35) / 0.67;
                  shade -= lipWrapFalloffGain * cornerZ * cornerZ * (1 - vDist * invPuckerBotBand);
                }
              }
              if ((pressFactor > 0.22 || labioTuck > 0.22) && hx < 0.72 && tBody > 0.22 && tBody < 0.88) {
                const mentPadDrive = Math.max(pressFactor, labioTuck);
                const mentPadPhase = (tBody - 0.22) / 0.66;
                const mentPadBell = sampleBellLut(LUT_SIN_BELL, mentPadPhase);
                shade += 0.028 * mentPadDrive * mentPadBell * (1 - hx * 0.75);
              }
              if (effectiveOpenness > 0.18 && tBody > 0.72 && effMandibleW > 0.15) {
                const subPhase = (tBody - 0.72) / 0.28;
                shade -= 0.042 * Math.min(1, effectiveOpenness) * subPhase * effMandibleW;
              }
            } else if (submentalDist < submentalTaperSpan && submentalClothGuard > 0.001) {
              // Submental neck stretch strictly below the descended jawline
              const vSub = sampleBellLut(LUT_COS_BELL, submentalDist * invSubmentalTaperSpan);
              srcV = v - chinDisp * vSub * submentalClothGuard;
              if (jawShearSlope !== 0) {
                srcU -= jawShearSlope * (v - srcV);
                srcU01 = (srcU - uLeft) * invLocalSpan;
              }
              if (effectiveOpenness > 0.18 && effMandibleW > 0.15) {
                const subShadeFade = 1 - smoothstep(0, submentalTaperSpan * 0.85, submentalDist);
                shade -= 0.055 * Math.min(1, effectiveOpenness) * subShadeFade * effMandibleW * submentalClothGuard;
              }
            }
          }

          // Subtle commissure corner shading, O-pucker radial corner gather, and bilabial B/P/M seal line
          if ((effectiveOpenness > 0.15 || laughStrength > 0.25) && hx > 0.80 && hx < 1.16 && absV < mouthWidth * 0.19) {
            const cornerFalloff = 1 - Math.abs(hx - 0.98) / 0.18;
            const vFalloff = 1 - absV / (mouthWidth * 0.19);
            const cornerDimAmt = Math.max(Math.min(1, effectiveOpenness), laughStrength * 0.7);
            shade -=
              0.115 *
              vol3DGain *
              cornerDimAmt *
              Math.max(0, cornerFalloff) *
              vFalloff;
          }
          if (puckerRollGain > 0.16 && hx > 0.60 && hx < 1.16 && absV < mouthWidth * 0.20) {
            const puckerEdge = 1 - Math.abs(hx - 0.88) / 0.28;
            const vPucker = 1 - absV / (mouthWidth * 0.20);
            shade -= 0.128 * vol3DGain * puckerRollGain * Math.max(0, puckerEdge) * vPucker;
          }
          if (pressFactor > 0.22 && hx < 0.94 && absV < 2.8) {
            shade -= 0.16 * pressFactor * (1 - absV / 2.8) * (1 - hx * 0.55);
          }

          // 3) Secondary Cheek Anchor Vertex-Grid Deformation + Volumetric Shading
          let cheekDispU = 0;
          let cheekDispV = 0;
          let cheekShade = 0;
          let cheekColorGuard = submentalDist > 0 ? submentalClothGuard : 1;
          if (hasCheekActive && cheekColorGuard > 0.001) {
            const rawGu = (u + cheekHalfW) * invCheekSpanU;
            const rawGv = (v + cheekTopReach) * invCheekSpanV;
            const gu = rawGu < 0 ? 0 : rawGu > CHEEK_GRID_NX - 0.0001 ? CHEEK_GRID_NX - 0.0001 : rawGu;
            const gv = rawGv < 0 ? 0 : rawGv > CHEEK_GRID_NY - 0.0001 ? CHEEK_GRID_NY - 0.0001 : rawGv;
            const gx0 = gu | 0;
            const gy0 = gv | 0;
            const tx = gu - gx0;
            const ty = gv - gy0;
            const omTx = 1 - tx;
            const omTy = 1 - ty;
            const v00 = gy0 * CHEEK_GRID_STRIDE + gx0;
            const v10 = v00 + 1;
            const v01 = v00 + CHEEK_GRID_STRIDE;
            const v11 = v01 + 1;
            const w00 = omTx * omTy;
            const w10 = tx * omTy;
            const w01 = omTx * ty;
            const w11 = tx * ty;

            cheekDispU =
              cheekVertDispU[v00] * w00 +
              cheekVertDispU[v10] * w10 +
              cheekVertDispU[v01] * w01 +
              cheekVertDispU[v11] * w11;
            cheekDispV =
              cheekVertDispV[v00] * w00 +
              cheekVertDispV[v10] * w10 +
              cheekVertDispV[v01] * w01 +
              cheekVertDispV[v11] * w11;
            cheekShade =
              cheekVertShade[v00] * w00 +
              cheekVertShade[v10] * w10 +
              cheekVertShade[v01] * w01 +
              cheekVertShade[v11] * w11;

            const cheekLatNorm = absU * invCheekHalfW;
            if (cheekLatNorm > 0.7 && (cheekDispU !== 0 || cheekDispV !== 0 || cheekShade !== 0)) {
              const gx = Math.max(0, Math.min(width - 1, roiX + px));
              const gy = Math.max(0, Math.min(height - 1, roiY + py));
              const oIdx = (gy * width + gx) * 4;
              const ref = u < 0 ? cheekRefL : cheekRefR;
              const colDiff =
                Math.abs(sourcePixels[oIdx] - ref[0]) +
                Math.abs(sourcePixels[oIdx + 1] - ref[1]) +
                Math.abs(sourcePixels[oIdx + 2] - ref[2]);
              const outerRimT = smoothstep(0.7, 0.96, cheekLatNorm);
              const skinMatch = 1 - smoothstep(135, 275, colDiff);
              cheekColorGuard *= 1 - outerRimT * (1 - skinMatch);
            }

            // Shield active vermilion lip band from secondary cheek-grid double displacement
            if (hx < 1.18 && cheekColorGuard > 0.001) {
              const lipBandTop = topEdge - lipCheekMarginTop;
              const lipBandBot = botEdge + lipCheekMarginBot;
              if (v > lipBandTop && v < lipBandBot) {
                const edgeU = hx <= 0.86 ? 1 : 1 - smoothstep(0.86, 1.18, hx);
                const topDistP = v - lipBandTop;
                const botDistP = lipBandBot - v;
                const minDistP = topDistP < botDistP ? topDistP : botDistP;
                const edgeV = smoothstep(0, lipCheekFeatherV, minDistP);
                cheekColorGuard *= 1 - edgeU * edgeV;
              }
            }
          }

          const finalSrcU = srcU - cheekDispU * cheekColorGuard;
          const finalSrcV = srcV - cheekDispV * cheekColorGuard;
          shade += cheekShade * cheekColorGuard;

          // Skip unwarped perimeter/static pixels (identical sourceCanvas lies cleanly beneath)
          const dU = finalSrcU - u;
          const dV = finalSrcV - v;
          if (
            dU > -0.045 &&
            dU < 0.045 &&
            dV > -0.045 &&
            dV < 0.045 &&
            shade > 0.997 &&
            shade < 1.003
          ) {
            continue;
          }

          const srcX = mouthCenterX + finalSrcU * cosT - finalSrcV * sinT;
          const srcY = mouthCenterY + finalSrcU * sinT + finalSrcV * cosT;

          const submentalAlphaScale =
            hasHeadPose && submentalDist > 2
              ? Math.max(0, 1 - smoothstep(2, Math.max(8, submentalTaperSpan * 0.72), submentalDist))
              : 1;

          // Crisp 16-tap Catmull-Rom strictly on the high-contrast lip border; fast bilinear on smooth cheek/jaw skin
          if (hx <= 1.04 && v >= topEdge - lipRimBandPx && v <= botEdge + lipRimBandPx) {
            sampleCrispBicubicInto(
              sourcePixels,
              width,
              height,
              srcX,
              srcY,
              _rgbScratch,
              mouthAntiRingTol
            );
            const sxLip = srcX < 0 ? 0 : srcX > srcClampMaxX ? srcClampMaxX : srcX;
            const syLip = srcY < 0 ? 0 : srcY > srcClampMaxY ? srcClampMaxY : srcY;
            const lipAIdx = ((syLip | 0) * width + (sxLip | 0)) * 4 + 3;
            out[idx] = _rgbScratch[0] * shade;
            out[idx + 1] = _rgbScratch[1] * shade;
            out[idx + 2] = _rgbScratch[2] * shade;
            out[idx + 3] = Math.round(sourcePixels[lipAIdx] * submentalAlphaScale);
          } else {
            const sx = srcX < 0 ? 0 : srcX > srcClampMaxX ? srcClampMaxX : srcX;
            const sy = srcY < 0 ? 0 : srcY > srcClampMaxY ? srcClampMaxY : srcY;
            const bx0 = sx | 0;
            const by0 = sy | 0;
            const bfx = sx - bx0;
            const bfy = sy - by0;
            const bomx = 1 - bfx;
            const bomy = 1 - bfy;
            const bw00 = bomx * bomy;
            const bw10 = bfx * bomy;
            const bw01 = bomx * bfy;
            const bw11 = bfx * bfy;
            const bi00 = by0 * srcStride + bx0 * 4;
            const bi10 = bi00 + 4;
            const bi01 = bi00 + srcStride;
            const bi11 = bi01 + 4;
            const ba00 = sourcePixels[bi00 + 3];
            const ba10 = sourcePixels[bi10 + 3];
            const ba01 = sourcePixels[bi01 + 3];
            const ba11 = sourcePixels[bi11 + 3];
            if ((ba00 & ba10 & ba01 & ba11) === 255) {
              out[idx] =
                (sourcePixels[bi00] * bw00 +
                  sourcePixels[bi10] * bw10 +
                  sourcePixels[bi01] * bw01 +
                  sourcePixels[bi11] * bw11) *
                shade;
              out[idx + 1] =
                (sourcePixels[bi00 + 1] * bw00 +
                  sourcePixels[bi10 + 1] * bw10 +
                  sourcePixels[bi01 + 1] * bw01 +
                  sourcePixels[bi11 + 1] * bw11) *
                shade;
              out[idx + 2] =
                (sourcePixels[bi00 + 2] * bw00 +
                  sourcePixels[bi10 + 2] * bw10 +
                  sourcePixels[bi01 + 2] * bw01 +
                  sourcePixels[bi11 + 2] * bw11) *
                shade;
              out[idx + 3] = Math.round(255 * submentalAlphaScale);
            } else {
              const wba00 = ba00 * bw00;
              const wba10 = ba10 * bw10;
              const wba01 = ba01 * bw01;
              const wba11 = ba11 * bw11;
              const srcA = wba00 + wba10 + wba01 + wba11;
              if (srcA <= 0.5) {
                out[idx] = 0;
                out[idx + 1] = 0;
                out[idx + 2] = 0;
                out[idx + 3] = 0;
              } else {
                const scaleShade = shade / srcA;
                out[idx] =
                  (sourcePixels[bi00] * wba00 +
                    sourcePixels[bi10] * wba10 +
                    sourcePixels[bi01] * wba01 +
                    sourcePixels[bi11] * wba11) *
                  scaleShade;
                out[idx + 1] =
                  (sourcePixels[bi00 + 1] * wba00 +
                    sourcePixels[bi10 + 1] * wba10 +
                    sourcePixels[bi01 + 1] * wba01 +
                    sourcePixels[bi11 + 1] * wba11) *
                  scaleShade;
                out[idx + 2] =
                  (sourcePixels[bi00 + 2] * wba00 +
                    sourcePixels[bi10 + 2] * wba10 +
                    sourcePixels[bi01 + 2] * wba01 +
                    sourcePixels[bi11 + 2] * wba11) *
                  scaleShade;
                out[idx + 3] = Math.round(srcA * submentalAlphaScale);
              }
            }
          }
        }
      }

      const dirtyW = Math.max(1, pxMax - pxMin + 1);
      const dirtyH = Math.max(1, pyMax - pyMin + 1);
      roiCtx.putImageData(outImageData, 0, 0, pxMin, pyMin, dirtyW, dirtyH);
      ctx.drawImage(
        roiCanvas,
        pxMin,
        pyMin,
        dirtyW,
        dirtyH,
        roiX + pxMin,
        roiY + pyMin,
        dirtyW,
        dirtyH
      );
    }
  }

  // 2b. Subtle systolic arterial cheek flush on S1 ("lub") when live
  if (isLive && hbLub > 0.05) {
    const flushAlpha = 0.042 * hbLub;
    const cheekR = eyeSpan * 0.42;
    const cheekFlushShiftY = Math.max(-5, Math.min(3, -cheekLiftDriveGlobal * mouthWidth * 0.045));
    const drawFlush = (cx: number, cy: number) => {
      const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, cheekR);
      g.addColorStop(0, `rgba(232, 82, 92, ${flushAlpha.toFixed(4)})`);
      g.addColorStop(1, 'rgba(232, 82, 92, 0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(cx, cy, cheekR, 0, Math.PI * 2);
      ctx.fill();
    };
    drawFlush(le.x - eyeSpan * 0.12, (le.y + ml.y) * 0.53 + cheekFlushShiftY);
    drawFlush(re.x + eyeSpan * 0.12, (re.y + mr.y) * 0.53 + cheekFlushShiftY);
  }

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

    // Sustained brow follow-down for resting eye closure and intentional squints only;
    // transient reflexive blink excursions do not yank or plunge the eyebrow muscles during emotions!
    const restClosureL = Math.max(
      -0.20,
      Math.min(
        0.35,
        leftCfgBrow.eyelidClosure + (ocBrow.emotionClosure ?? 0) * 0.35 + (ocBrow.squint ?? 0) * 0.15
      )
    );
    const restClosureR = Math.max(
      -0.20,
      Math.min(
        0.35,
        rightCfgBrow.eyelidClosure + (ocBrow.emotionClosure ?? 0) * 0.35 + (ocBrow.squint ?? 0) * 0.15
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
          : eyeTopPx.y - Math.max(3.5, eyeRadiusPx * 0.20);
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
        const safeFloorY = isNativeLid
          ? Math.max(browMaxY + 3, Math.min(rawSafeFloorY, eyeTopPx.y - 2.5, hiddenLidTopY - 1.5))
          : rawSafeFloorY;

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
        flm.rightBrowExtra
      );
    }

    // 2c-bis. Anatomical Glabella & Nasal-Root Skin Tightening (Procerus & Corrugator Supercilii, Cached Zero-Alloc)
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
      const browBridgeHalfG = Math.max(eyeRadAvgG * 0.34, Math.abs(rInXG - lInXG) * 0.52);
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

    // 2d. Optional Emotion-Driven Forehead & Glabella Wrinkles / Creases (Cached Sprite, Alpha & Glasses Protected)
    if (foreheadWrinklesEnabled) {
      const wrinkleStrength = Math.max(0.2, Math.min(2.0, browCfg.foreheadWrinkleIntensity ?? 1.0));
      const rawForehead = Math.max(0, ocBrow.foreheadCrease ?? 0) * wrinkleStrength;
      const rawGlabella = Math.max(0, ocBrow.glabellaCrease ?? 0) * wrinkleStrength;
      const hideLowerGlabella = glabellaActive ? 1 : 0;
      if (rawForehead >= 0.08 || rawGlabella >= 0.10) {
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
              if (rawGlabella >= 0.10) {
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

    const keepEyesConsistent = landmarks.syncBothEyes !== false;

    // Harmonize auto eyelid color between left & right eyes when syncBothEyes is active
    // so mismatched periocular shading never turns one eyelid dark while the other stays light.
    let resolvedAutoLeftLid = eyelidColorLeft;
    let resolvedAutoRightLid = eyelidColorRight;
    if (keepEyesConsistent) {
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
      const unifiedCss = `rgb(${ur}, ${ug}, ${ub})`;
      resolvedAutoLeftLid = unifiedCss;
      resolvedAutoRightLid = unifiedCss;
    }

    // Also compute unified auto iris tone when both eyes stay consistent
    let unifiedAutoIrisRgb: [number, number, number] | null = null;
    if (keepEyesConsistent) {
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
        unifiedAutoIrisRgb = [
          Math.round(lAutoIris[0] * wL + rAutoIris[0] * wR),
          Math.round(lAutoIris[1] * wL + rAutoIris[1] * wR),
          Math.round(lAutoIris[2] * wL + rAutoIris[2] * wR),
        ];
      } else {
        unifiedAutoIrisRgb = [
          Math.round((lAutoIris[0] + rAutoIris[0]) * 0.5),
          Math.round((lAutoIris[1] + rAutoIris[1]) * 0.5),
          Math.round((lAutoIris[2] + rAutoIris[2]) * 0.5),
        ];
      }
    }

    const perspYawAbsEye = perspEnabled ? Math.abs(perspYawDeg) : 0;
    const perspYawRadEye = perspEnabled ? (perspYawDeg * Math.PI) / 180 : 0;
    const isLeftEyeScreenLeft = _leftEyeGeomScratch.cx <= _rightEyeGeomScratch.cx;

    const renderNativeEyelidBlink = (
      eye: BuiltEyeGeometry,
      cfg: EyeCustomConfig,
      cache: EyeSpriteCacheEntry
    ) => {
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

      // Fast path: When eye is open, keep original portrait eye 100% untouched with 0 overhead!
      if (effectiveClosure <= 0.008 && eyeLowerLidDrv <= 0.015) {
        return;
      }
      if (!sourcePixels) return;

      const qCl = Math.round(effectiveClosure * 50);
      const qLow = Math.round(eyeLowerLidDrv * 50);
      const qBrow = Math.round(avgBrowDrv * 50);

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
      for (let i = 0; i < uExtra.length; i++) foldNativePt(uExtra[i]);
      for (let i = 0; i < lExtra.length; i++) foldNativePt(lExtra[i]);
      for (let i = 0; i < hExtra.length; i++) foldNativePt(hExtra[i]);

      if (
        cache.nativeValid &&
        cache.nativeSourceRef === sourcePixels &&
        cache.nativeQClosure === qCl &&
        cache.nativeQLowerLid === qLow &&
        cache.nativeQAvgBrow === qBrow &&
        cache.nativeQHash === qNativeHash &&
        cache.nativeGlassesVer === glassesVerEye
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
        const curUp = vUp + (meetV - vUp) * clNorm;
        const rawCurLo = vLo + (meetV - vLo) * Math.min(1.0, clNorm * 0.92 + eyeLowerLidDrv * 0.35);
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
        const vStart = vHid - supraBand * (0.28 + 0.72 * clNorm);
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

      let anyPixel = false;
      const chordInv = 1.0 / chordLen;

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

          if (v >= vStart && v <= curUp) {
            const lidSpan = curUp - vStart;
            if (lidSpan <= 0.001) continue;

            let donorV: number;
            if (v < curHid) {
              // Zone A: Supraorbital eyelid skin unfolding down to moving crease curHid
              const spanA = Math.max(0.001, curHid - vStart);
              const tA = Math.max(0, Math.min(1, (v - vStart) / spanA));
              donorV = vStart + tA * (vHid - vStart);
            } else {
              // Zone B: Pretarsal eyelid skin unfolding from moving crease curHid down to lash edge curUp
              const spanB = Math.max(0.001, curUp - curHid);
              const dFromEdge = curUp - v;
              const rimPx = Math.min(spanB * 0.32, Math.max(1.5 * sy, bandH * 0.28));

              if (dFromEdge <= rimPx) {
                // 1:1 upper lash / eyelid rim translation — keeps eyelashes crisp without stretching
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

            // 3D spherical eyeball curvature shading, moving crease depth & warm pretarsal subsurface tint
            const uCentered = (uFrac - 0.5) * 2;
            const uDome = Math.max(0, 1 - uCentered * uCentered);
            const cornerSoft = Math.min(1, Math.min(uFrac, 1 - uFrac) / 0.14);
            const vNorm = (v - vStart) / lidSpan;
            const vArch = Math.sin(vNorm * Math.PI);
            const domeLight = 0.055 * clNorm * uDome * vArch;
            const canthusAO = 0.09 * clNorm * (1 - uDome);
            const supraAO = 0.045 * clNorm * (1 - vNorm) * uDome;

            // Subtle moving crease shadow along curHid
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

            let alpha = 255;
            const featherTop = Math.max(2.4 * sy, (vHid - vStart) * 0.68);
            if (v - vStart < featherTop) {
              const ft = Math.max(0, Math.min(1, (v - vStart) / featherTop));
              alpha = Math.round(255 * ft * ft * (3 - 2 * ft));
            }
            if (uFrac < 0.04) {
              alpha = Math.round(alpha * (uFrac / 0.04));
            } else if (uFrac > 0.96) {
              alpha = Math.round(alpha * ((1 - uFrac) / 0.04));
            }

            const pIdx = (ly * roiW + lx) * 4;
            nData[pIdx] = Math.min(255, Math.max(0, Math.round(_natRgbScratch[0] * shade + 7.0 * sssWarm)));
            nData[pIdx + 1] = Math.min(255, Math.max(0, Math.round(_natRgbScratch[1] * shade + 1.5 * sssWarm)));
            nData[pIdx + 2] = Math.min(255, Math.max(0, Math.round(_natRgbScratch[2] * shade - 2.5 * sssWarm)));
            nData[pIdx + 3] = alpha;
            anyPixel = true;
          } else if (v > curUp && v >= curLo && v <= vLo) {
            // Rising lower eyelid skin from just below vLo so round eyes close smoothly at meetV without exposing bottom eyeball pixels
            const loSpan = vLo - curLo;
            if (loSpan <= 0.4) continue;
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
            let alpha = 255;
            if (vLo - v < 1.4) {
              alpha = Math.round(255 * Math.max(0, (vLo - v) / 1.4));
            }
            if (uFrac < 0.04) {
              alpha = Math.round(alpha * (uFrac / 0.04));
            } else if (uFrac > 0.96) {
              alpha = Math.round(alpha * ((1 - uFrac) / 0.04));
            }
            const pIdx = (ly * roiW + lx) * 4;
            nData[pIdx] = Math.min(255, Math.round(_natRgbScratch[0] * loRimShade));
            nData[pIdx + 1] = Math.min(255, Math.round(_natRgbScratch[1] * loRimShade));
            nData[pIdx + 2] = Math.min(255, Math.round(_natRgbScratch[2] * loRimShade));
            nData[pIdx + 3] = alpha;
            anyPixel = true;
          } else if (v > curUp && v < curLo && clNorm > 0.06 && clNorm < 0.96) {
            // Dynamic descending upper-lid cast shadow onto exposed sclera & iris during mid-blink
            const openGap = curLo - curUp;
            const shadowReach = Math.min(openGap * 0.48, Math.max(2.6 * sy, (vLo - vUp) * 0.26));
            const dv = v - curUp;
            if (dv < shadowReach && shadowReach > 0.5) {
              const decay = 1 - dv / shadowReach;
              const uCorner = Math.min(1, Math.min(uFrac, 1 - uFrac) / 0.10);
              const shadAlpha = Math.round(decay * decay * uCorner * Math.min(108, (44 + 78 * clNorm)));
              if (shadAlpha > 1) {
                const pIdx = (ly * roiW + lx) * 4;
                nData[pIdx] = 22;
                nData[pIdx + 1] = 14;
                nData[pIdx + 2] = 18;
                nData[pIdx + 3] = shadAlpha;
                anyPixel = true;
              }
            }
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
      cache.nativeQAvgBrow = qBrow;
      cache.nativeQHash = qNativeHash;
      cache.nativeGlassesVer = glassesVerEye;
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
      renderNativeEyelidBlink(_leftEyeGeomScratch, leftCfg, leftEyeSpriteCache);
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
      renderNativeEyelidBlink(_rightEyeGeomScratch, rightCfg, rightEyeSpriteCache);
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

  if (showMeshDeformOverlay) {
    drawMouthJawCheekDeformMesh(ctx, cg);
    drawEyeDeformMeshOverlay(
      ctx,
      landmarks,
      cg,
      'left',
      width,
      height,
      size,
      activeOcular,
      effIsLive,
      editingAnchors,
      effExpression,
      effOcularInput,
      effEyebrowRaise,
      previewMaxEyelidClosure,
      browCfg,
      browLidCoupling
    );
    drawEyeDeformMeshOverlay(
      ctx,
      landmarks,
      cg,
      'right',
      width,
      height,
      size,
      activeOcular,
      effIsLive,
      editingAnchors,
      effExpression,
      effOcularInput,
      effEyebrowRaise,
      previewMaxEyelidClosure,
      browCfg,
      browLidCoupling
    );
    drawBrowDeformMeshOverlay(ctx, cg, size, true, browCfg, _meshBrowLeft);
    drawBrowDeformMeshOverlay(ctx, cg, size, false, browCfg, _meshBrowRight);
    if (faceRigWire) {
      drawFaceRigWireOverlay(ctx, size, faceRigWire.mesh, faceRigWire.state);
    }
  }

  if (hasHeadPose) {
    ctx.restore();
  }

  if (renderLbsSideRef) {
    renderLbsSideRef(outCtx, 'left', 'front-of-torso');
    renderLbsSideRef(outCtx, 'right', 'front-of-torso');
  }

  if (pendingFallbackLeftPart) {
    outCtx.save();
    outCtx.translate(pendingFallbackLeftPart.pivotX, pendingFallbackLeftPart.pivotY - pendingFallbackLeftLift * 0.55);
    outCtx.rotate(pendingFallbackLeftAngle + pendingFallbackLeftWave * 0.28);
    outCtx.transform(1, -pendingFallbackLeftWave * 0.16, 0, 1, 0, 0);
    outCtx.drawImage(
      pendingFallbackLeftPart.armCutoutCanvas,
      pendingFallbackLeftPart.boxX - pendingFallbackLeftPart.pivotX,
      pendingFallbackLeftPart.boxY - pendingFallbackLeftPart.pivotY
    );
    outCtx.restore();
  }
  if (pendingFallbackRightPart) {
    outCtx.save();
    outCtx.translate(pendingFallbackRightPart.pivotX, pendingFallbackRightPart.pivotY - pendingFallbackRightLift * 0.55);
    outCtx.rotate(pendingFallbackRightAngle + pendingFallbackRightWave * 0.72);
    outCtx.transform(1, pendingFallbackRightWave * 0.32, 0, 1, 0, 0);
    outCtx.drawImage(
      pendingFallbackRightPart.armCutoutCanvas,
      pendingFallbackRightPart.boxX - pendingFallbackRightPart.pivotX,
      pendingFallbackRightPart.boxY - pendingFallbackRightPart.pivotY
    );
    outCtx.restore();
  }

  if (hasHeadPose) {
    outCtx.save();
    applyHeadAffineToCtx(outCtx);
  }
  renderAvatarVfx(
    outCtx,
    vfxMode,
    expression,
    timeSec,
    mouthCenterX,
    mouthCenterY,
    le,
    re,
    chin,
    openness,
    { leInner, leOuter, leTop, leBot, reInner, reOuter, reTop, reBot },
    skinLuminance
  );
  if (hasHeadPose) {
    outCtx.restore();
  }

  if (showMeshDeformOverlay && bodyRig && bodySegCache && solvedBody) {
    renderBodyMeshWireframeOverlay(outCtx, bodyRig, solvedBody, bodySegCache, isLive || hasManualIkOrExternal);
  }

  if (showBodySkeletonOverlay && bodyRig && solvedBody) {
    renderLiveBodySkeletonOverlay(outCtx, size, bodyRig, solvedBody, bodySegCache ?? null);
  }

  // Photo blink: crossfade each eye region to the closed-eye photo. Done here,
  // inside the global body transform (overscan/avatar scale/sway shear) and the
  // head-pose affine, so the patch tracks the rendered face exactly instead of
  // sitting at static landmark coordinates. Feathered elliptical mask avoids a
  // hard seam / mid-blink ghost ellipse.
  if (closedEyeCanvas && !editingAnchors) {
    const blinkL = Math.max(0, Math.min(1, photoBlinkLeft ?? ocular?.blinkLeft ?? 0));
    const blinkR = Math.max(0, Math.min(1, photoBlinkRight ?? ocular?.blinkRight ?? 0));
    if (blinkL > 0.01 || blinkR > 0.01) {
      const ipd = Math.max(40, Math.abs(landmarks.rightEye.x - landmarks.leftEye.x) * (width / 1000));
      const rx = Math.max(28, Math.min(width * 0.11, ipd * 0.34));
      const ry = rx * 0.62;
      const pw = Math.ceil(rx * 2), ph = Math.ceil(ry * 2);
      if (!R.cachedPhotoBlinkCanvas) R.cachedPhotoBlinkCanvas = document.createElement('canvas');
      const patch = R.cachedPhotoBlinkCanvas;
      if (patch.width !== pw || patch.height !== ph) { patch.width = pw; patch.height = ph; }
      const pCtx = patch.getContext('2d');
      if (pCtx) {
        outCtx.save();
        if (hasHeadPose) applyHeadAffineToCtx(outCtx);
        const eyes: Array<[number, number, number]> = [
          [landmarks.leftEye.x * (width / 1000), landmarks.leftEye.y * (height / 1000), blinkL],
          [landmarks.rightEye.x * (width / 1000), landmarks.rightEye.y * (height / 1000), blinkR],
        ];
        for (const [cx, cy, blink] of eyes) {
          if (blink <= 0.01) continue;
          pCtx.clearRect(0, 0, pw, ph);
          pCtx.globalCompositeOperation = 'source-over';
          // Eyelid deformation (Bezier lid + per-column texture mapping):
          // fold line travels 0.34x the lash line, so skin unfolds from the
          // crease; eyeball is never scaled, only covered by the descending lid.
          const sx = closedEyeCanvas.width / width, sy = closedEyeCanvas.height / height;
          const upperH = ry * 0.72, lowerH = ry * 0.58, foldH = ry * 1.02;
          const lerpN = (a: number, b: number, t: number) => a + (b - a) * t;
          for (let i = 0; i < pw; i++) {
            const u = i / pw;
            const arc = 4 * u * (1 - u);
            const baseY = ry;
            const upperOpen = baseY - upperH * arc;
            const closedY = baseY + lowerH * 0.76 * arc;
            const upper = lerpN(upperOpen, closedY, blink);
            const foldOpen = baseY - foldH * arc;
            const fold = foldOpen + (closedY - upperOpen) * blink * 0.34;
            const srcTop = foldOpen, srcBottom = closedY;
            const dstTop = fold, dstBottom = upper;
            const srcH = srcBottom - srcTop, dstH = dstBottom - dstTop;
            if (srcH < 1 || dstH < 1) continue;
            pCtx.drawImage(
              closedEyeCanvas,
              (cx - rx + i) * sx, (cy - ry + srcTop) * sy, Math.max(1, sx), srcH * sy,
              i, dstTop, 1, dstH
            );
            // Soft descending upper-lid shadow onto underlying eye during mid-blink transition
            if (blink > 0.14 && blink < 0.90) {
              const shadowBand = Math.max(2, Math.min(8, ry * 0.22)) * arc;
              if (shadowBand > 0.5) {
                const cornerFade = Math.min(1, Math.min(u, 1 - u) / 0.15);
                pCtx.fillStyle = `rgba(22, 12, 16, ${(0.28 * (1 - blink) * cornerFade).toFixed(3)})`;
                pCtx.fillRect(i, upper, 1, shadowBand);
              }
            }
          }
          pCtx.globalCompositeOperation = 'destination-in';
          pCtx.save();
          pCtx.translate(rx, ry);
          pCtx.scale(1, ry / rx);
          const grad = pCtx.createRadialGradient(0, 0, rx * 0.45, 0, 0, rx);
          grad.addColorStop(0, 'rgba(0,0,0,1)');
          grad.addColorStop(0.72, 'rgba(0,0,0,0.92)');
          grad.addColorStop(1, 'rgba(0,0,0,0)');
          pCtx.fillStyle = grad;
          pCtx.fillRect(-rx, -rx, pw, pw);
          pCtx.restore();
          outCtx.globalAlpha = Math.min(1, blink * 1.6);
          outCtx.drawImage(patch, cx - rx, cy - ry);
        }
        outCtx.globalAlpha = 1;
        outCtx.restore();
      }
    }
  }

  outCtx.restore();

  // Composite miniature contact shadow, stage backdrop & custom wallpaper strictly BEHIND character so destination-out warps never punch holes in backdrop
  if ((isMiniature && backdropMode !== 'none' && backdropMode !== 'transparent' && !hasCustomBg) || (hasCustomBg && customBgImage)) {
    outCtx.save();
    outCtx.globalCompositeOperation = 'destination-over';
    if (isMiniature) {
      const groundY = height * 0.94 + offY;
      const shadowRx = width * 0.36 * scale;
      const shadowRy = Math.max(6, 16 * scale);
      const groundShadow = outCtx.createRadialGradient(
        width * 0.5, groundY, shadowRx * 0.08,
        width * 0.5, groundY, shadowRx
      );
      groundShadow.addColorStop(0, 'rgba(0, 0, 0, 0.65)');
      groundShadow.addColorStop(0.5, 'rgba(0, 0, 0, 0.28)');
      groundShadow.addColorStop(1, 'rgba(0, 0, 0, 0)');
      outCtx.fillStyle = groundShadow;
      outCtx.beginPath();
      outCtx.ellipse(width * 0.5, groundY, shadowRx, shadowRy, 0, 0, Math.PI * 2);
      outCtx.fill();
    }
    if (hasCustomBg && customBgImage) {
      const imgW = customBgImage.naturalWidth;
      const imgH = customBgImage.naturalHeight;
      const scaleBg = Math.max(width / imgW, height / imgH);
      const dw = imgW * scaleBg;
      const dh = imgH * scaleBg;
      const dx = (width - dw) * 0.5;
      const dy = (height - dh) * 0.5;
      outCtx.drawImage(customBgImage, dx, dy, dw, dh);
    } else if (isMiniature && R.cachedBackdropCanvas) {
      outCtx.drawImage(R.cachedBackdropCanvas, 0, 0);
    }
    outCtx.restore();
  }
}

/**
 * Draw the unified full-face binding rig as a wireframe: faint rest lattice,
 * bright moved segments where anchors pulled the skin, and yellow handle dots.
 * Visual-only overlay; never touches avatar pixels. Ports the local full-face-rig
 * branch's visualization to the modular renderer.
 */
function drawFaceRigWireOverlay(
  ctx: CanvasRenderingContext2D,
  size: number,
  mesh: FaceRigMesh,
  state: FaceRigDeformState,
): void {
  const scale = size / 1000;
  const segs = buildFaceRigWire(mesh, state, 2);
  ctx.save();
  ctx.lineWidth = Math.max(0.7, size * 0.0016);
  ctx.lineCap = 'round';
  ctx.strokeStyle = 'rgba(56, 189, 248, 0.13)';
  ctx.beginPath();
  for (let i = 0; i < segs.length; i++) {
    const s = segs[i];
    if (s.active) continue;
    ctx.moveTo(s.ax * scale, s.ay * scale);
    ctx.lineTo(s.bx * scale, s.by * scale);
  }
  ctx.stroke();
  ctx.strokeStyle = 'rgba(34, 211, 238, 0.72)';
  ctx.beginPath();
  for (let i = 0; i < segs.length; i++) {
    const s = segs[i];
    if (!s.active) continue;
    ctx.moveTo(s.ax * scale, s.ay * scale);
    ctx.lineTo(s.bx * scale, s.by * scale);
  }
  ctx.stroke();
  ctx.fillStyle = 'rgba(250, 204, 21, 0.9)';
  for (let hi = 0; hi < mesh.handleCount; hi++) {
    const x = mesh.handleX[hi] * scale;
    const y = mesh.handleY[hi] * scale;
    ctx.beginPath();
    ctx.arc(x, y, Math.max(1.6, size * 0.0035), 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}
