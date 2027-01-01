import { buildLipRings, drawLipRings, LiveRingBins } from './lipRings';
// Mouth stage: bilinear inverse mesh warp + oral-cavity composite
// (lips, oral slit, jaw & chin ROI), cheek soft tissue and cheek flush.
// Moved verbatim from renderLipSyncFrame; behaviour unchanged.

import { getGlassesConfigFast } from '../../../core/anchorStorage';
import { getParamValue } from '../../../core/params/tuningStore';
import { resolveOralPaletteFast } from '../../../core/dentalConfig';
import { getChinProtectMaskRaster, sampleChinProtectMask01 } from './chinProtectMask';
import { getGlassesProtectMask } from './eye';
import { evalPchipN, evalPchipZeroAlloc, sampleBellLut, sampleCrispBicubicInto, smoothstep } from './math';

// import { JAW_DROP_HEADROOM, jawDropGain } from './mouthMotion';
import { JAW_DROP_HEADROOM, incisorGapPx, jawDropGain, lipVolumeScale, tongueClearance } from './mouthMotion'; 

import { samplePerioralCreaseShade } from './mouthSkin';
import { CHEEK_GRID_NX, CHEEK_GRID_NY, CHEEK_GRID_STRIDE, CHEEK_VERTS, LIP_LUT_N, LUT_COS_BELL, LUT_JAW_ARCH, LUT_SIN_BELL, MAX_EDGE_RIM_PTS, MOUTH_EDGE_CURVE_SAMPLES, _edgePtsBotU, _edgePtsBotV, _edgePtsTopU, _edgePtsTopV, _liveMouthEdgeContour, _lowerRevealScratch, _meshMouthLive, _rgbScratch, _rimPtsDv, _rimPtsNom, _rimPtsU, cheekVertDispU, cheekVertDispV, cheekVertShade, computeLowerTeethExposureInto, drawLowerTeethLocal, drawTongueLocal, drawUpperTeethLocal, lutChinDropW, lutEdgeBotDv, lutEdgeBotU01, lutEdgeTopDv, lutEdgeTopU01, lutLowerArch, lutRestChinV, lutRestInnerBot, lutRestInnerTop, lutRestTop, lutRestBot, lutRestThickBot, lutRestThickTop, lutUpperArch, sampleLipLut, stepCheekSoftTissueInto, stepJawSilhouette } from './mouth';
import type { WeightedEdgeViseme } from './expressivePose';
import { R } from './state';
import { getReusableRoiBuffers } from './warp';
import type { CachedMouthGeometry } from './types';
import type { DentalArchConfig, FaceLandmarks, MouthExpressiveConfig, MouthPerspectiveConfig, MouthStyle, VisemeEdgeAnchors } from '../../../core/types';
import type { OcularFrameState } from '../ocularExpression';
import { createFaceMuscleState, stepFaceMuscle, type FaceMuscleState } from './faceMuscle';

export interface MouthStageContext {
  sourcePixels: Uint8ClampedArray | undefined;
  width: number;
  height: number;
  landmarks: FaceLandmarks;
  mouthStyle: MouthStyle;
  timeSec: number;
  isLive: boolean;
  skinLuminance: number;
  teethBalance: number;
  teethGap: number;
  dentalConfig: DentalArchConfig | null;
  editingAnchors: boolean;
  showMeshDeformOverlay: boolean;
  activeOcular: OcularFrameState | null;
  cg: CachedMouthGeometry;
  chin: CachedMouthGeometry['chin'];
  chinSpan: number;
  cosT: number;
  ctx: CanvasRenderingContext2D;
  dentalHash: number;
  effIsLive: boolean;
  expressiveCfg: MouthExpressiveConfig;
  halfW: number;
  hasHeadPose: boolean;
  hbLub: number;
  hfCrispness: number;
  labiodental: number;
  le: CachedMouthGeometry['le'];
  lipPress: number;
  ll: CachedMouthGeometry['ll'];
  ml: CachedMouthGeometry['ml'];
  mouthCenterX: number;
  mouthCenterY: number;
  mouthWidth: number;
  mr: CachedMouthGeometry['mr'];
  openness: number;
  perspCfg: MouthPerspectiveConfig;
  perspEnabled: boolean;
  perspFarDampen: number;
  perspPitchDeg: number;
  perspYawDeg: number;
  re: CachedMouthGeometry['re'];
  roundness: number;
  widthScale?: number;
  sinT: number;
  size: number;
  spread: number;
  theta: number;
  tongueBlade: number;
  tongueCurl: number;
  tongueLift: number;
  tongueProtrusion: number;
  jawTeethGap?: number;
  tongueBack?: number;
  tongue?: import('../../../core/phoneme/types').TongueArticulation;
  ul: CachedMouthGeometry['ul'];
  edgeOffsets?: Float32Array;
  hasEdgeAnchors?: boolean;
  activeEdgeVisemes?: WeightedEdgeViseme[];
  activeEdgeVisemeCount?: number;
  emotionCorner?: number;
  micro?: import('../emotion/microExpression').MicroParams | null;
  hasExtraEdgeAnchors?: boolean;
}

export interface MouthStageResult {
  eyeSpan: number;
}

function clampEdge01(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

function bakeSingleRimEdgeLuts(
  ea: VisemeEdgeAnchors,
  rim: 'upper' | 'lower',
  wg: number,
  mouthWidth: number,
  piv01: number,
  omPiv01: number,
  invEffSpanL: number,
  invEffSpanR: number,
  outU01: Float32Array,
  outDv: Float32Array
): void {
  const shiftToU01 = (uPx: number) =>
    uPx >= 0 ? uPx * invEffSpanR * omPiv01 : uPx * invEffSpanL * piv01;
  const mlDv = (ea.ml?.dv ?? 0) * mouthWidth;
  const mrDv = (ea.mr?.dv ?? 0) * mouthWidth;
  let count = 0;

  // 0: left corner (ml)
  _rimPtsU[count] = 0;
  _rimPtsNom[count] = 0;
  _rimPtsDv[count] = mlDv;
  count++;

  // 1..3: canonical upper/lower quarter/mid/quarter points
  const cKeys =
    rim === 'upper'
      ? ([ea.ulL, ea.ul, ea.ulR] as const)
      : ([ea.llL, ea.ll, ea.llR] as const);
  const cNoms = [piv01 * 0.5, piv01, piv01 + omPiv01 * 0.5];
  for (let i = 0; i < 3; i++) {
    const pt = cKeys[i];
    const nom = cNoms[i];
    const duPx = (pt?.du ?? 0) * mouthWidth;
    const dvPx = (pt?.dv ?? 0) * mouthWidth;
    _rimPtsU[count] = clampEdge01(nom + shiftToU01(duPx), 0.03, 0.97);
    _rimPtsNom[count] = nom;
    _rimPtsDv[count] = dvPx;
    count++;
  }

  // User-added extra points along the rim
  const extras = ea.extraPoints;
  if (extras && extras.length > 0) {
    for (let i = 0; i < extras.length && count < MAX_EDGE_RIM_PTS - 1; i++) {
      const ex = extras[i];
      if (ex.rim !== rim) continue;
      const nom =
        ex.t <= 0.5
          ? (ex.t / 0.5) * piv01
          : piv01 + ((ex.t - 0.5) / 0.5) * omPiv01;
      const duPx = ex.du * mouthWidth;
      const dvPx = ex.dv * mouthWidth;
      _rimPtsU[count] = clampEdge01(nom + shiftToU01(duPx), 0.025, 0.975);
      _rimPtsNom[count] = nom;
      _rimPtsDv[count] = dvPx;
      count++;
    }
  }

  // Last: right corner (mr)
  _rimPtsU[count] = 1;
  _rimPtsNom[count] = 1;
  _rimPtsDv[count] = mrDv;
  count++;

  // In-place insertion sort on interior indices [1 .. count - 2] by deformed u01
  for (let i = 2; i < count - 1; i++) {
    const ku = _rimPtsU[i];
    const kn = _rimPtsNom[i];
    const kd = _rimPtsDv[i];
    let j = i - 1;
    while (j >= 1 && _rimPtsU[j] > ku) {
      _rimPtsU[j + 1] = _rimPtsU[j];
      _rimPtsNom[j + 1] = _rimPtsNom[j];
      _rimPtsDv[j + 1] = _rimPtsDv[j];
      j--;
    }
    _rimPtsU[j + 1] = ku;
    _rimPtsNom[j + 1] = kn;
    _rimPtsDv[j + 1] = kd;
  }

  // Enforce strict monotonic progression inside (0, 1)
  for (let i = 1; i < count - 1; i++) {
    const minU = _rimPtsU[i - 1] + 0.008;
    const maxU = 1 - (count - 1 - i) * 0.008;
    if (_rimPtsU[i] < minU) _rimPtsU[i] = minU;
    if (_rimPtsU[i] > maxU) _rimPtsU[i] = maxU;
  }

  for (let i = 0; i <= LIP_LUT_N; i++) {
    const uq = i / LIP_LUT_N;
    outU01[i] += wg * (evalPchipZeroAlloc(_rimPtsU, _rimPtsNom, count, uq) - uq);
    outDv[i] += wg * evalPchipZeroAlloc(_rimPtsU, _rimPtsDv, count, uq);
  }
}

/** Strength of chin / cheek muscle micro-motion (0 disables). */
const FACE_MUSCLE_STRENGTH = 1;
const _faceMuscle = new WeakMap<CanvasRenderingContext2D, FaceMuscleState>();

function recordCanvasNormPt(
  u: number,
  v: number,
  mA: number,
  mB: number,
  mC: number,
  mD: number,
  mE: number,
  mF: number,
  invCw: number,
  invCh: number,
  cosT: number,
  sinT: number,
  mouthCenterX: number,
  mouthCenterY: number,
  outX: Float32Array,
  outY: Float32Array,
  idx: number
): void {
  const sx = mouthCenterX + u * cosT - v * sinT;
  const sy = mouthCenterY + u * sinT + v * cosT;
  outX[idx] = (mA * sx + mC * sy + mE) * invCw;
  outY[idx] = (mB * sx + mD * sy + mF) * invCh;
}

/** Strength of the dynamic lip relief shading (0 disables). Registry: render.lipReliefStrength. */
const lip3dStrength = () => getParamValue('render.lipReliefStrength');

const _cheekRefL: [number, number, number] = [0, 0, 0];
const _cheekRefR: [number, number, number] = [0, 0, 0];
const _chinSkinRef: [number, number, number] = [0, 0, 0];

const _nasoFoldCache = {
  sourcePixels: undefined as Uint8ClampedArray | undefined,
  width: 0,
  height: 0,
  mouthCenterX: 0,
  mouthCenterY: 0,
  mouthWidth: 0,
  theta: 0,
  left: 0,
  right: 0,
};

const _evalUVScratch = { u: 0, v: 0 };

/** Deform the mouth/jaw ROI and composite the oral cavity. */
export function renderMouthStage(frame: MouthStageContext): MouthStageResult {
  const { sourcePixels, width, height, landmarks, mouthStyle, timeSec, isLive, skinLuminance, teethBalance, teethGap, dentalConfig, editingAnchors, showMeshDeformOverlay, activeOcular, cg, chin, chinSpan, cosT, ctx, dentalHash, effIsLive, expressiveCfg, halfW, hasHeadPose, hbLub, hfCrispness, labiodental, le, lipPress, ll, ml, mouthCenterX, mouthCenterY, mouthWidth, mr, openness, perspCfg, perspEnabled, perspFarDampen, perspPitchDeg, perspYawDeg, re, roundness, widthScale = 1.0, sinT, size, spread, theta, tongueBlade, tongueCurl, tongueLift, tongueProtrusion, jawTeethGap = 0, tongueBack = 0, tongue, ul, edgeOffsets, hasEdgeAnchors = false, activeEdgeVisemes, activeEdgeVisemeCount = 0, hasExtraEdgeAnchors = false, emotionCorner = 0, micro = null } = frame;
  const liveRingBins = showMeshDeformOverlay ? new LiveRingBins() : null;
  const tunedWidthScale = Math.max(0.5, Math.min(1.65, widthScale));
  const hasEdge = Boolean(hasEdgeAnchors && edgeOffsets);
  const eaMlU = hasEdge ? edgeOffsets![0] * mouthWidth : 0;
  const eaMlV = hasEdge ? edgeOffsets![1] * mouthWidth : 0;
  const eaUlLU = hasEdge ? edgeOffsets![2] * mouthWidth : 0;
  const eaUlLV = hasEdge ? edgeOffsets![3] * mouthWidth : 0;
  const eaUlU = hasEdge ? edgeOffsets![4] * mouthWidth : 0;
  const eaUlV = hasEdge ? edgeOffsets![5] * mouthWidth : 0;
  const eaUlRU = hasEdge ? edgeOffsets![6] * mouthWidth : 0;
  const eaUlRV = hasEdge ? edgeOffsets![7] * mouthWidth : 0;
  const eaMrU = hasEdge ? edgeOffsets![8] * mouthWidth : 0;
  const eaMrV = hasEdge ? edgeOffsets![9] * mouthWidth : 0;
  const eaLlRU = hasEdge ? edgeOffsets![10] * mouthWidth : 0;
  const eaLlRV = hasEdge ? edgeOffsets![11] * mouthWidth : 0;
  const eaLlU = hasEdge ? edgeOffsets![12] * mouthWidth : 0;
  const eaLlV = hasEdge ? edgeOffsets![13] * mouthWidth : 0;
  const eaLlLU = hasEdge ? edgeOffsets![14] * mouthWidth : 0;
  const eaLlLV = hasEdge ? edgeOffsets![15] * mouthWidth : 0;

  // 2. Smooth 2D Bilinear Inverse Mesh Warp + Oral Cavity Composite (Lips, Oral Slit, Jaw & Chin ROI only)
  const shouldDeform =
    sourcePixels &&
    (openness > 0.008 ||
      Math.abs(spread) > 0.015 ||
      Math.abs(tunedWidthScale - 1) > 0.015 ||
      roundness > 0.015 ||
      lipPress > 0.03 ||
      labiodental > 0.03 ||
      hasEdge);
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
  const speechSkinCfg = expressiveCfg.speechSkin;
  const anatomical = mouthStyle === 'lips';
  const speaker = anatomical && speechSkinCfg.enabled && !editingAnchors && !hasEdgeAnchors
    ? speechSkinCfg : undefined;
  const articulation = speaker?.articulation ?? 1;
  const tipLift = Math.min(1, tongueLift * (speaker?.tongueMobility ?? 1));

  const bilabialHint = Math.max(0, Math.min(1, lipPress * (1 - labiodental * 0.85)));
  const openPerimeterNarrowCheek =
    Math.max(0, openness - 0.10) * 0.085 * (1 - Math.min(1, posSpreadVal * 1.1)) * (1 - bilabialHint * 0.7);
  const spreadExtend =
    posSpreadVal * 0.20 * Math.min(1.6, expressiveCfg.bigLaugh.widthBoost) * animMouthMult;
  // Roundness and negative spread describe the same pucker; take the larger
  // term instead of summing (the sum double-counted and over-pinched width).
  const puckerPinch =
    Math.max(roundness * 0.44, negSpreadVal * 0.28) *
      Math.min(1.22, expressiveCfg.oPucker.pinchStrength) +
    openPerimeterNarrowCheek;
  const widthModForCheek = Math.max(
    0.42,
    Math.min(1.72, (1 + spreadExtend - puckerPinch) * (1 + (tunedWidthScale - 1) * 0.65))
  );
  const cheekTopReach = cg.cheekTopReach;
  const cheekHalfW = cg.cheekLatCheekW;

  // Dynamic speech-coupled & expressive laugh cheek lift/puff state (softly damped for realistic flush placement)
  const speechOpenCheek = Math.min(1, openness);
  const cheekLiftDriveGlobal = Math.min(
    1.35,
    speechOpenCheek * 0.40 +
      posSpreadVal * 0.52 * (0.25 + 0.75 * smileOpenGate) * expressiveCfg.bigLaugh.cheekLift +
      labiodental * 0.14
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

    const padX = Math.ceil(Math.max(mouthWidth * 1.48, cheekHalfW + 8));
    const padTop = Math.ceil(Math.max(mouthWidth * 0.78, cheekTopReach + 6));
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
      roiCtx,
      cavCtx,
      outImageData,
      outImageU32,
    } = getReusableRoiBuffers(roiW, roiH);

    if (roiCtx && cavCtx && outImageData && outImageU32) {
      const oRingBoost = roundness * 0.048 * Math.min(1.5, expressiveCfg.oPucker.ringRoundness);
      const laughUpperBoost = laughStrength * 0.025 * Math.min(1.5, expressiveCfg.bigLaugh.upperTeethReveal);
      const baseMaxUpLift = mouthWidth * 0.132;
      const maxUpLift = mouthWidth * Math.min(0.17, 0.132 + oRingBoost + laughUpperBoost);

      // Bilabial B/P/M complete closure vs Labiodental F/V tuck
      const rawOpen = articulation === 1 ? openness : Math.min(1.05, openness * articulation);
      const bilabialSeal = Math.max(0, Math.min(1, lipPress * (1 - labiodental * 0.85)));
      const labioTuck = Math.max(
        0,
        Math.min(1, labiodental * (1 - Math.max(0, rawOpen - 0.38) * 1.8))
      );
      // Smooth bilabial B/P/M seal attenuation without amplifying rapid vertical jaw snap
      const sealAtten =
        1 - smoothstep(0.36, 0.84, bilabialSeal) * (1 - smoothstep(0.04, 0.24, rawOpen));
      // Seal floor: even a wide raw opening cannot hold the mouth open
      // against a strong bilabial seal (sealAtten alone faded out as rawOpen
      // rose, letting laugh/emotion opening break M/B/P closure).
      const effectiveOpenness =
        rawOpen * sealAtten * (1 - smoothstep(0.62, 0.9, bilabialSeal) * 0.85);

      // Two-phase TMJ mandible kinematics: Phase 1 condylar hinge rotation (0..0.42), Phase 2 anterior glide (0.36..1.0)
      const jawHingePhase = smoothstep(0.0, 0.42, effectiveOpenness);
      const jawCondyleSlide = smoothstep(0.36, 1.0, effectiveOpenness);

      const ringRoundWeightPre = roundness * expressiveCfg.oPucker.ringRoundness;
      const oShapeWeight =
        smoothstep(0.10, 0.54, ringRoundWeightPre) *
        (1 - laughStrength * 0.65) *
        (1 - bilabialSeal * 0.85);

      const pressFactor = bilabialSeal * (1 - Math.min(1, effectiveOpenness * 2.5));
      const pressOffset = pressFactor * Math.max(1.8, mouthWidth * 0.048) * (speaker?.sealPressure ?? 1);
      const labioGate = smoothstep(0.02, 0.16, labioTuck);
      // Speech-skin activity gate: 0 at rest, ramps up with jaw opening, lip
      // spread/pucker, labiodental tuck, and lip press. Drives the extra
      // corner/cheek coupling (and, when opted in, the micro-creases).
      const speechSkinGateRaw = speechSkinCfg.enabled
        ? smoothstep(
            0.05,
            0.26,
            Math.min(
              1.2,
              effectiveOpenness * 0.72 +
                posSpreadVal * 0.55 +
                roundness * 0.35 +
                Math.max(pressFactor, labioTuck) * 0.5
            )
          )
        : 0;
      const freeLip = anatomical && !editingAnchors && !hasEdgeAnchors
        ? speechSkinGateRaw * (1 - bilabialSeal) * (1 - labioTuck) : 0;
      const stretch = freeLip * posSpreadVal * (1 - Math.min(1, roundness));
      const purse = freeLip * Math.min(1, roundness) * (1 - Math.min(1, effectiveOpenness));
      const laughUpperRetract =
        laughStrength * mouthWidth * 0.024 * Math.min(1.5, expressiveCfg.bigLaugh.upperTeethReveal) * (1 - pressFactor);
      const oUpperLiftAdd =
        oShapeWeight *
        effectiveOpenness *
        mouthWidth *
        0.024 *
        Math.min(1.35, expressiveCfg.oPucker.ringRoundness) *
        (1 - pressFactor);
      const upLiftCenter = Math.min(
        mouthWidth * 0.17,
        effectiveOpenness * (0.84 + 0.16 * effectiveOpenness) * maxUpLift -
          pressOffset +
          labioTuck * mouthWidth * 0.036 +
          stretch * mouthWidth * 0.009 +
          effectiveOpenness * mouthWidth * 0.065 * ((speaker?.teethExposure ?? 1) - 1) +
          laughUpperRetract +
          oUpperLiftAdd
      );
      const tmjJawDropCurve = effectiveOpenness * (0.91 + 0.09 * jawCondyleSlide);
      // maxJawDrop carries JAW_DROP_HEADROOM; spend only the base range at low
      // openness and ease into the headroom for wide-open vowels. Rounded
      // vowels keep their own vertical-oval shaping, big laughs their own.
      const jawDropRef = maxJawDrop / JAW_DROP_HEADROOM * (speaker?.jawMobility ?? 1);
      const openJawGain = jawDropGain(effectiveOpenness, Math.max(oShapeWeight * 0.85, laughStrength * 0.5));
      let jawDropCenter = Math.max(0, tmjJawDropCurve * jawDropRef * openJawGain - pressOffset);
      // Speech rarely parts human lips past ~0.4 mouth widths: approach that limit smoothly.
      if (anatomical) {
        const dropLimit = mouthWidth * 0.4;
        jawDropCenter = dropLimit * Math.tanh(jawDropCenter / dropLimit);
      }

      const localOriginX = mouthCenterX - roiX;
      const localOriginY = mouthCenterY - roiY;
      const ulLocalV = -(ul.x - mouthCenterX) * sinT + (ul.y - mouthCenterY) * cosT;
      const llLocalV = -(ll.x - mouthCenterX) * sinT + (ll.y - mouthCenterY) * cosT;
      const restRimBlend = Math.min(1, Math.max(effectiveOpenness, labioTuck * 0.35, laughStrength * 0.35, roundness * 0.3) * 6.5);

      // Smooth C1 vertical-oval drop when mouth pronounces a sustained/clear O
      if (oShapeWeight > 0.04 && effectiveOpenness > 0.14) {
        const oFloorBlend =
          smoothstep(0.04, 0.18, oShapeWeight) *
          oShapeWeight *
          smoothstep(0.14, 0.42, effectiveOpenness);
        const oneFingerFloor = mouthWidth * 0.265 * oFloorBlend;
        const diff = oneFingerFloor - jawDropCenter;
        const kSoft = Math.max(2, mouthWidth * 0.032);
        jawDropCenter = 0.5 * (jawDropCenter + oneFingerFloor + Math.hypot(diff, kSoft)) - 0.5 * kSoft;
      }

      // Expressive width modulation with vertical-oval O aspect ratio & constant-perimeter narrowing
      const jawDropSilhouette = stepJawSilhouette(ctx, timeSec, effIsLive, jawDropCenter);
      const vertAperturePx = Math.max(
        4,
        upLiftCenter + jawDropCenter + Math.max(0, llLocalV - ulLocalV) * restRimBlend
      );
      const targetOWidthMod = Math.max(
        0.28,
        Math.min(0.68, (vertAperturePx * 0.68) / Math.max(8, mouthWidth))
      );
      const oAspectMix =
        oShapeWeight *
        smoothstep(0.04, 0.26, effectiveOpenness + roundness * 0.14) *
        (mouthStyle === 'beak' ? 0.35 : 0.90);
      const openPerimeterAdjust =
        (openness - effectiveOpenness) * 0.08 * (1 - Math.min(1, posSpreadVal * 1.15));
      // Human mouths do not purse below about two thirds of their resting width.
      const widthMod = Math.max(
        anatomical ? 0.66 : 0.42,
        Math.min(
          1.72,
          ((widthModForCheek + openPerimeterAdjust) * (1 - oAspectMix) + targetOWidthMod * oAspectMix) *
            (1 + (tunedWidthScale - 1) * 0.55)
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
      const posCornerLift = Math.min(
        mouthWidth * 0.22,
        Math.max(0, spread) *
          mouthWidth *
          (0.135 * Math.min(1.6, expressiveCfg.bigLaugh.cornerLift) * animMouthMult) *
          (0.22 + 0.78 * smileOpenGate)
      );
      const negCornerLift = Math.max(-mouthWidth * oCornerCap, Math.min(0, spread) * mouthWidth * 0.065);
      const spreadSignMix = smoothstep(-0.08, 0.08, spread);
      const baseCornerLift = negCornerLift + (posCornerLift - negCornerLift) * spreadSignMix;
      // Speech corner linkage: while speaking, wide/open vowels give both
      // corners a small coordinated lift so they move with the cheek lift
      // instead of sitting still while the cheeks rise. Off at rest (gate 0).
      const speechCornerLift = speechSkinCfg.enabled
        ? speechSkinGateRaw *
          Math.max(0, Math.min(2, speechSkinCfg.cornerCoupling)) *
          mouthWidth *
          (0.014 * Math.min(1, effectiveOpenness) +
            0.026 * posSpreadVal * (0.35 + 0.65 * smileOpenGate))
        : 0;
      // Emotion corner tint: additive only, zeroed by bilabial seal so
      // closure frames stay pixel-exact (speech lip priority, plan §4).
      const emotionCornerLift = emotionCorner * mouthWidth * 0.06 * (1 - bilabialSeal);
      const cornerLift = baseCornerLift + jawCornerDrop + speechCornerLift + emotionCornerLift +
        mouthWidth * (0.008 * stretch - 0.004 * purse);
      // Micro-expressions (plan §3/§4): corner travel capped at 4% of mouth
      // width, lip priority already applied by the engine (closure zeroes,
      // round scales pull); re-apply seal here so debug/manual values can
      // never break bilabial closure.
      const microSeal = 1 - bilabialSeal;
      const microPullL = (micro?.cornerPullL ?? 0) * microSeal;
      const microPullR = (micro?.cornerPullR ?? 0) * microSeal;
      const microDownL = (micro?.cornerDownL ?? 0) * microSeal;
      const microDownR = (micro?.cornerDownR ?? 0) * microSeal;
      const microDimpleL = (micro?.dimpleL ?? 0) * microSeal;
      const microDimpleR = (micro?.dimpleR ?? 0) * microSeal;
      const microCheekL = micro?.cheekRaiseL ?? 0;
      const microCheekR = micro?.cheekRaiseR ?? 0;
      // Character type (plan §5): human uses registry strength (default
      // 0.7); anime/cartoon and animal styles draw no nasolabial fold,
      // corner motion remains.
      const nasoStrength = mouthStyle === 'lips'
        ? getParamValue('mouth.nasolabial.strength') : 0;
      const microNasoL = (micro?.nasolabialL ?? 0) * nasoStrength;
      const microNasoR = (micro?.nasolabialR ?? 0) * nasoStrength;

      const lumScale = Math.max(0.76, Math.min(1.04, 0.72 + skinLuminance * 0.45));
      const cavityMidV = 0.5 * (ulLocalV + llLocalV);

      let extraTopDvMin = 0;
      let extraBotDvMax = 0;
      let extraCavHash = 0;
      if (hasEdge && hasExtraEdgeAnchors && activeEdgeVisemes) {
        for (let k = 0; k < activeEdgeVisemeCount; k++) {
          const slot = activeEdgeVisemes[k];
          const extras = slot.edgeAnchors?.extraPoints;
          if (!extras || slot.weight <= 0.0005) continue;
          for (let j = 0; j < extras.length; j++) {
            const ex = extras[j];
            const wDv = ex.dv * mouthWidth * slot.weight;
            if (ex.rim === 'upper') {
              if (wDv < extraTopDvMin) extraTopDvMin = wDv;
            } else {
              if (wDv > extraBotDvMax) extraBotDvMax = wDv;
            }
            extraCavHash = (extraCavHash * 31 + Math.round((ex.t * 100 + ex.du * 120 + ex.dv * 180) * slot.weight)) | 0;
          }
        }
      }

      const cavMinTopDv = hasEdge ? Math.min(0, eaMlV, eaUlLV, eaUlV, eaUlRV, eaMrV, extraTopDvMin) : 0;
      const cavMaxBotDv = hasEdge ? Math.max(0, eaMlV, eaLlLV, eaLlV, eaLlRV, eaMrV, extraBotDvMax) : 0;
      const cavEffHalfW = hasEdge
        ? Math.max(effectiveHalfW, effectiveHalfW - eaMlU, effectiveHalfW + eaMrU)
        : effectiveHalfW;
      const cavEffSpan = cavEffHalfW * 2;
      const cavTop = ulLocalV - upLiftCenter - Math.max(6, Math.max(0, cornerLift) * 0.88) + cavMinTopDv - 2;
      const cavBot = llLocalV + jawDropCenter + Math.max(12, Math.abs(cornerLift) * 0.65 + 10) + cavMaxBotDv + 2;
      const cavH = Math.max(6, cavBot - cavTop);

      // Skip oral cavity rendering and synchronous GPU->CPU getImageData readback completely when mouth is closed
      const eaOpenExtra = hasEdge ? Math.max(0, eaLlV - eaUlV, eaLlLV - eaUlLV, eaLlRV - eaUlRV, extraBotDvMax - extraTopDvMin) : 0;
      const effSealForCavity = Math.max(0, bilabialSeal - Math.max(0, eaOpenExtra - 1.2) * 0.14);
      const needsOralCavity = effSealForCavity < 0.72 && (jawDropCenter > 0.48 || upLiftCenter > 0.95 || eaOpenExtra > 1.2);
      let cavSubX = 0;
      let cavSubY = 0;
      let cavSubW = 2;
      let cavSubH = 2;
      let cavData: Uint8ClampedArray | null = null;


      // Dental arch tracks the (clamped) mouth width modulation so teeth
      // narrow with a pucker and widen with a laugh instead of staying put.
      // const oralWidthScale = Math.max(0.55, Math.min(1.25, widthMod));
      // const teethSpreadScale = Math.max(
      const oralWidthScale = anatomical ? 1 : Math.max(0.55, Math.min(1.25, widthMod));
      const teethSpreadScale = anatomical ? 1 : Math.max(
        0.65,
        Math.min(1.52, (1 + posSpreadVal * 0.32 * expressiveCfg.bigLaugh.widthBoost) * (1 + (tunedWidthScale - 1) * 0.35))
      ) * oralWidthScale;
      const puckerTeethHide = Math.max(
        0,
        Math.min(
          1,
          ((roundness - 0.28) / 0.50) *
            expressiveCfg.oPucker.teethRecession *
            (1 - Math.max(0, effectiveOpenness - 0.68) * 1.15)
        )
      );
      // const laughTeethReveal = laughStrength * expressiveCfg.bigLaugh.upperTeethReveal;
      const laughTeethReveal = anatomical ? 0 : laughStrength * expressiveCfg.bigLaugh.upperTeethReveal;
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
        const cavHalfExtX = (cavEffHalfW + 14 + cavHalfShearMargin) * absCosT + (cavH * 0.5 + 4) * absSinT + 3;
        const cavHalfExtY = (cavEffHalfW + 14 + cavHalfShearMargin) * absSinT + (cavH * 0.5 + 4) * absCosT + 3;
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
        const qCavTLift = Math.round(tipLift * 48);
        const qCavTCurl = Math.round(tongueCurl * 48);
        const qCavTBlade = Math.round(tongueBlade * 48);
        const qCavTProt = Math.round(tongueProtrusion * 48);
        const qCavJawGap = Math.round(Math.max(0, Math.min(1, jawTeethGap)) * 48);
        const qCavTBack = Math.round(Math.max(0, Math.min(1, tongueBack)) * 48);
        const qCavTongueModel = tongue
          ? (Math.round(tongue.groove * 24) * 73856093) ^
            (Math.round(tongue.lateral * 24) * 19349663) ^
            (Math.round(tongue.bodyFront * 24) * 83492791) ^
            (Math.round(tongue.tipFront * 24) * 297121507) ^
            (Math.round(tongue.bodyUp * 24) * 433494437)
          : 0;
        const qCavLabio = Math.round(labioTuck * 48);
        const qCavCorner = Math.round(cornerLift * 4);
        const qCavLum = Math.round(lumScale * 50);
        const qCavBal = Math.round(teethBalance * 100);
        const qCavGap = Math.round(teethGap * 100);
        const qCavTime4 = effIsLive && effectiveOpenness > 0.08 ? Math.floor(timeSec * 2) : 0;
        const qCavTeethSpread = Math.round(teethSpreadScale * 50);
        const qCavSpread = Math.round(spread * 24);
        const qCavPuckerHide = Math.round(puckerTeethHide * 40);
        const qCavLaughReveal = Math.round(laughTeethReveal * 30);
        const qCavYaw = Math.abs(perspTeethYaw) < 1 ? 0 : Math.round(perspTeethYaw * 0.5);
        const qCavPitch = Math.abs(perspTeethPitch) < 1 ? 0 : Math.round(perspTeethPitch * 0.5);
        const qCavEdgeHash = hasEdge
          ? (Math.round(eaUlV * 4) * 73856093) ^
            (Math.round(eaLlV * 4) * 19349663) ^
            (Math.round(eaMlU * 4) * 83492791) ^
            (Math.round(eaMrU * 4) * 297121507) ^
            extraCavHash
          : 0;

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
          R.cachedCavJawGap === qCavJawGap &&
          R.cachedCavTBack === qCavTBack &&
          R.cachedCavTongueModel === qCavTongueModel &&
          R.cachedCavLabio === qCavLabio &&
          R.cachedCavCorner === qCavCorner &&
          R.cachedCavLum === qCavLum &&
          R.cachedCavBal === qCavBal &&
          R.cachedCavGap === qCavGap &&
          R.cachedCavStyle === mouthStyle &&
          R.cachedCavTime4 === qCavTime4 &&
          R.cachedCavDentalHash === dentalHash &&
          R.cachedCavTeethSpread === qCavTeethSpread &&
          R.cachedCavSpread === qCavSpread &&
          R.cachedCavPuckerHide === qCavPuckerHide &&
          R.cachedCavLaughReveal === qCavLaughReveal &&
          R.cachedCavYaw === qCavYaw &&
          R.cachedCavPitch === qCavPitch &&
          R.cachedCavEdgeHash === qCavEdgeHash;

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
          const cavLeft = -cavEffHalfW - 14 - cavHalfShearMargin;
          const cavSpanW = cavEffSpan + 28 + cavHalfShearMargin * 2;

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

            // 3D deep pharyngeal vault, soft palate, faucial pillars, subtle uvula & buccal walls
            // Rendered inside the cached cavity canvas so steady/cached frames cost zero extra work.
            if (effectiveOpenness > 0.08 && mouthStyle !== 'beak') {
              const openDepthMix = Math.min(1, (effectiveOpenness - 0.08) / 0.30);
              const oExtraMix = roundness > 0.18 ? Math.min(1, (roundness - 0.18) / 0.52) : 0;
              const cavLumMul = Math.max(0.70, Math.min(1.22, lumScale));
              const yawCoreShift =
                Math.abs(perspTeethYaw) > 1
                  ? Math.sin((perspTeethYaw * Math.PI) / 180) * effectiveHalfW * 0.24
                  : 0;
              const pitchShiftV =
                Math.abs(perspTeethPitch) > 1
                  ? Math.sin((perspTeethPitch * Math.PI) / 180) * cavH * 0.10
                  : 0;
              const chamberMidY = cavTop + cavH * (0.48 - 0.04 * oExtraMix) + pitchShiftV * 0.5;
              const chamberR = Math.max(
                8,
                Math.max(effectiveHalfW * (0.98 - 0.08 * oExtraMix), cavH * 0.56)
              );

              // Subtle moist inner buccal cheek walls (warm bounce light near corners on wide smiles)
              if (mouthStyle === 'lips' && cavH > 7.0) {
                const buccalBounce =
                  (0.14 + 0.16 * Math.min(1, laughStrength + Math.max(0, spread) * 0.5)) *
                  openDepthMix *
                  (cavStyle === 'shadowed' ? 0.65 : 1.0);
                const cheekGrad = cavCtx.createRadialGradient(
                  -effectiveHalfW * 0.72,
                  cavTop + cavH * 0.56,
                  1,
                  -effectiveHalfW * 0.72,
                  cavTop + cavH * 0.56,
                  Math.max(4, effectiveHalfW * 0.42)
                );
                cheekGrad.addColorStop(
                  0,
                  `rgba(${Math.min(255, Math.round((cavBotRgb[0] + 42) * cavLumMul))}, ${Math.min(255, Math.round((cavBotRgb[1] + 18) * cavLumMul))}, ${Math.min(255, Math.round((cavBotRgb[2] + 22) * cavLumMul))}, ${buccalBounce.toFixed(3)})`
                );
                cheekGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
                cavCtx.fillStyle = cheekGrad;
                cavCtx.fillRect(cavLeft, cavTop, cavSpanW * 0.55, cavH);

                const cheekGradR = cavCtx.createRadialGradient(
                  effectiveHalfW * 0.72,
                  cavTop + cavH * 0.56,
                  1,
                  effectiveHalfW * 0.72,
                  cavTop + cavH * 0.56,
                  Math.max(4, effectiveHalfW * 0.42)
                );
                cheekGradR.addColorStop(
                  0,
                  `rgba(${Math.min(255, Math.round((cavBotRgb[0] + 42) * cavLumMul))}, ${Math.min(255, Math.round((cavBotRgb[1] + 18) * cavLumMul))}, ${Math.min(255, Math.round((cavBotRgb[2] + 22) * cavLumMul))}, ${buccalBounce.toFixed(3)})`
                );
                cheekGradR.addColorStop(1, 'rgba(0, 0, 0, 0)');
                cavCtx.fillStyle = cheekGradR;
                cavCtx.fillRect(-cavSpanW * 0.05, cavTop, cavSpanW * 0.55, cavH);
              }

              // Deep pharyngeal tunnel radial core (never flat pure black)
              const deepCoreAlpha = (0.42 * openDepthMix + 0.36 * oExtraMix) * (cavStyle === 'shadowed' ? 1.12 : 1.0);
              const midCoreAlpha = 0.21 * openDepthMix + 0.20 * oExtraMix;
              const eggChamber = cavCtx.createRadialGradient(
                yawCoreShift,
                chamberMidY,
                Math.max(2, chamberR * 0.12),
                yawCoreShift * 0.5,
                chamberMidY,
                chamberR
              );
              eggChamber.addColorStop(
                0,
                `rgba(16, 4, 8, ${Math.min(0.84, deepCoreAlpha).toFixed(3)})`
              );
              eggChamber.addColorStop(
                0.55,
                `rgba(32, 7, 13, ${Math.min(0.54, midCoreAlpha).toFixed(3)})`
              );
              eggChamber.addColorStop(1, 'rgba(0, 0, 0, 0)');
              cavCtx.fillStyle = eggChamber;
              cavCtx.fillRect(cavLeft, cavTop, cavSpanW, cavH);

              // Hard/soft palate vault dome & subtle faucial arches framing the oropharynx
              if (mouthStyle === 'lips' && cavH > 8.5 && effectiveOpenness > 0.20) {
                const throatVis = Math.min(1, (effectiveOpenness - 0.20) / 0.34) * (cavStyle === 'shadowed' ? 0.65 : 1.0);
                const archHalfW = effectiveHalfW * (0.48 - 0.08 * oExtraMix);
                const archApexY = cavTop + cavH * 0.20 + pitchShiftV * 0.45;
                const archBaseY = cavTop + cavH * 0.86;
                const archCx = yawCoreShift * 0.72;

                // Subtle warm posterior pharyngeal wall catching soft frontal bounce light inside the arch
                const wallGrad = cavCtx.createRadialGradient(
                  archCx,
                  cavTop + cavH * 0.46 + pitchShiftV * 0.35,
                  Math.max(1.2, archHalfW * 0.10),
                  archCx,
                  cavTop + cavH * 0.48 + pitchShiftV * 0.35,
                  Math.max(4, archHalfW * 0.92)
                );
                wallGrad.addColorStop(
                  0,
                  `rgba(${Math.min(255, Math.round((cavBotRgb[0] + 22) * cavLumMul))}, ${Math.min(255, Math.round((cavBotRgb[1] + 5) * cavLumMul))}, ${Math.min(255, Math.round((cavBotRgb[2] + 8) * cavLumMul))}, ${(0.28 * throatVis).toFixed(3)})`
                );
                wallGrad.addColorStop(1, 'rgba(18, 4, 8, 0)');
                cavCtx.fillStyle = wallGrad;
                cavCtx.fillRect(archCx - archHalfW * 1.1, cavTop, archHalfW * 2.2, cavH);

                // Bilateral dark tonsillar recesses behind the faucial pillars
                const recessAlpha = (0.34 * throatVis).toFixed(3);
                cavCtx.fillStyle = `rgba(14, 3, 6, ${recessAlpha})`;
                cavCtx.beginPath();
                cavCtx.ellipse(archCx - archHalfW * 0.82, cavTop + cavH * 0.48, Math.max(1.5, archHalfW * 0.28), Math.max(2.0, cavH * 0.24), -0.18, 0, Math.PI * 2);
                cavCtx.ellipse(archCx + archHalfW * 0.82, cavTop + cavH * 0.48, Math.max(1.5, archHalfW * 0.28), Math.max(2.0, cavH * 0.24), 0.18, 0, Math.PI * 2);
                cavCtx.fill();

                // Soft paired faucial pillars (palatoglossal arches) curving smoothly out of the soft palate
                const pillarR = Math.min(255, Math.round((cavBotRgb[0] + 18) * cavLumMul));
                const pillarG = Math.min(255, Math.round((cavBotRgb[1] + 6) * cavLumMul));
                const pillarB = Math.min(255, Math.round((cavBotRgb[2] + 9) * cavLumMul));
                cavCtx.strokeStyle = `rgba(${pillarR}, ${pillarG}, ${pillarB}, ${(0.24 * throatVis).toFixed(3)})`;
                cavCtx.lineWidth = Math.max(1.4, Math.min(4.8, archHalfW * 0.18));
                cavCtx.lineCap = 'round';
                cavCtx.beginPath();
                cavCtx.moveTo(archCx - archHalfW * 0.96, archBaseY);
                cavCtx.quadraticCurveTo(archCx - archHalfW * 0.72, archApexY + cavH * 0.04, archCx - archHalfW * 0.16, archApexY);
                cavCtx.moveTo(archCx + archHalfW * 0.96, archBaseY);
                cavCtx.quadraticCurveTo(archCx + archHalfW * 0.72, archApexY + cavH * 0.04, archCx + archHalfW * 0.16, archApexY);
                cavCtx.stroke();

                // Subtle soft-palate edge & pendant uvula hint ONLY during wide-open deep vowels
                if (effectiveOpenness > 0.36 && cavH > 11.5) {
                  const uvulaVis = Math.min(1, (effectiveOpenness - 0.36) / 0.32) * (1 - oExtraMix * 0.35) * throatVis;
                  const uvW = Math.max(1.2, Math.min(3.4, mouthWidth * 0.030));
                  const uvH = Math.max(1.8, Math.min(5.8, cavH * 0.17));
                  const uvTopY = archApexY - uvH * 0.15;

                  // Delicate velar arch highlight rim above uvula separating hard vault from soft palate
                  cavCtx.strokeStyle = `rgba(${Math.min(255, pillarR + 28)}, ${Math.min(220, pillarG + 14)}, ${Math.min(224, pillarB + 16)}, ${(0.18 * uvulaVis).toFixed(3)})`;
                  cavCtx.lineWidth = Math.max(0.7, Math.min(1.8, cavH * 0.025));
                  cavCtx.beginPath();
                  cavCtx.moveTo(archCx - archHalfW * 0.56, archApexY + cavH * 0.05);
                  cavCtx.quadraticCurveTo(archCx, archApexY - cavH * 0.06, archCx + archHalfW * 0.56, archApexY + cavH * 0.05);
                  cavCtx.stroke();

                  const uvGrad = cavCtx.createLinearGradient(0, uvTopY, 0, uvTopY + uvH);
                  uvGrad.addColorStop(0, `rgba(${Math.round(pillarR * 0.72)}, ${Math.round(pillarG * 0.65)}, ${Math.round(pillarB * 0.68)}, ${(0.38 * uvulaVis).toFixed(3)})`);
                  uvGrad.addColorStop(0.68, `rgba(${pillarR}, ${pillarG}, ${pillarB}, ${(0.44 * uvulaVis).toFixed(3)})`);
                  uvGrad.addColorStop(1, `rgba(28, 6, 11, ${(0.22 * uvulaVis).toFixed(3)})`);
                  cavCtx.fillStyle = uvGrad;
                  cavCtx.beginPath();
                  cavCtx.moveTo(archCx - uvW, uvTopY);
                  cavCtx.quadraticCurveTo(archCx - uvW * 0.95, uvTopY + uvH * 0.95, archCx, uvTopY + uvH);
                  cavCtx.quadraticCurveTo(archCx + uvW * 0.95, uvTopY + uvH * 0.95, archCx + uvW, uvTopY);
                  cavCtx.closePath();
                  cavCtx.fill();

                  // Soft wet uvula tip specular micro-glint
                  cavCtx.fillStyle = `rgba(255, 232, 236, ${(0.18 * uvulaVis).toFixed(3)})`;
                  cavCtx.beginPath();
                  cavCtx.arc(archCx - uvW * 0.16, uvTopY + uvH * 0.68, Math.max(0.45, uvW * 0.24), 0, Math.PI * 2);
                  cavCtx.fill();
                }

                // Subtle hard-palate transverse palatine rugae hint at wide openings
                if (effectiveOpenness > 0.34 && cavH > 10.5) {
                  const rugaeVis = Math.min(1, (effectiveOpenness - 0.34) / 0.36) * throatVis;
                  const rugW = archHalfW * 0.62;
                  cavCtx.strokeStyle = `rgba(${Math.min(255, pillarR + 12)}, ${Math.min(210, pillarG + 4)}, ${Math.min(214, pillarB + 6)}, ${(0.095 * rugaeVis).toFixed(3)})`;
                  cavCtx.lineWidth = Math.max(0.6, cavH * 0.018);
                  cavCtx.lineCap = 'round';
                  for (let ri = 0; ri < 3; ri++) {
                    const ry = cavTop + cavH * (0.09 + ri * 0.052) + pitchShiftV * 0.35;
                    const rw = rugW * (1 - ri * 0.14);
                    cavCtx.beginPath();
                    cavCtx.moveTo(archCx - rw, ry + 0.8);
                    cavCtx.quadraticCurveTo(archCx, ry - 0.8, archCx + rw, ry + 0.8);
                    cavCtx.stroke();
                  }
                }

                // Soft bilateral pterygomandibular raphe buccal fold depth framing the back throat arch
                if (effectiveOpenness > 0.42 && cavH > 12.0) {
                  const rapheVis = Math.min(1, (effectiveOpenness - 0.42) / 0.34) * throatVis;
                  cavCtx.strokeStyle = `rgba(14, 3, 6, ${(0.28 * rapheVis).toFixed(3)})`;
                  cavCtx.lineWidth = Math.max(1.2, archHalfW * 0.12);
                  cavCtx.lineCap = 'round';
                  cavCtx.beginPath();
                  cavCtx.moveTo(archCx - archHalfW * 1.18, archApexY + cavH * 0.08);
                  cavCtx.quadraticCurveTo(archCx - archHalfW * 1.24, cavTop + cavH * 0.54, archCx - archHalfW * 1.06, archBaseY);
                  cavCtx.moveTo(archCx + archHalfW * 1.18, archApexY + cavH * 0.08);
                  cavCtx.quadraticCurveTo(archCx + archHalfW * 1.24, cavTop + cavH * 0.54, archCx + archHalfW * 1.06, archBaseY);
                  cavCtx.stroke();
                }
              }

              // Subtle palatal vault occlusion band arching beneath the upper vestibule so cavity recedes inward
              const vaultH = Math.max(4, Math.min(cavH * 0.36, mouthWidth * 0.18));
              const vaultGrad = cavCtx.createLinearGradient(0, cavTop, 0, cavTop + vaultH);
              vaultGrad.addColorStop(0, `rgba(16, 3, 7, ${(0.50 * openDepthMix).toFixed(3)})`);
              vaultGrad.addColorStop(1, 'rgba(16, 3, 7, 0)');
              cavCtx.fillStyle = vaultGrad;
              cavCtx.fillRect(cavLeft, cavTop, cavSpanW, vaultH);
            }
          }

          const isAnimCav = mouthStyle === 'anime' || mouthStyle === 'chibi' || mouthStyle === 'cartoon';
          const safeTeethBal = Math.max(0.5, Math.min(2.0, teethBalance));
          // Tooth height scales with mouth width & teethBalance, matching mouthUpperTeeth / mouthLowerTeeth exactly.
          const upperToothH =
            (mouthStyle === 'lips'
              ? Math.max(4.5, Math.min(mouthWidth * 0.16, mouthWidth * 0.118))
              : isAnimCav
                ? Math.max(4.5, Math.min(mouthWidth * 0.16, mouthWidth * 0.102))
                : mouthStyle === 'bunny'
                  ? Math.max(4.5, Math.min(mouthWidth * 0.16, mouthWidth * 0.096))
                  : mouthStyle === 'cat' || mouthStyle === 'muzzle'
                    ? Math.max(4.5, Math.min(mouthWidth * 0.16, mouthWidth * 0.09))
                    : 0) * safeTeethBal;
          const lowerToothH =
            mouthStyle === 'lips'
              ? Math.max(4.2, Math.min(mouthWidth * 0.12, mouthWidth * 0.088)) / safeTeethBal
              : isAnimCav
                ? Math.max(4.2, Math.min(mouthWidth * 0.12, mouthWidth * 0.072)) / safeTeethBal
                : mouthStyle === 'cat' || mouthStyle === 'muzzle'
                  ? Math.max(4.2, Math.min(mouthWidth * 0.12, mouthWidth * 0.068)) / safeTeethBal
                  : 0;

          // Center inner-lip boundaries (口缘) so upper teeth stay flush with upper lip and lower teeth track lower lip + jaw
          const ulInnerRestC = sampleLipLut(lutRestInnerTop, 0.5);
          const llInnerRestC = sampleLipLut(lutRestInnerBot, 0.5);
          const innerMidRestC = 0.5 * (ulInnerRestC + llInnerRestC);
          const labioC = labioGate;
          const labioTopC = labioTuck * mouthWidth * 0.026 * labioC;
          const labioBotC = labioTuck * mouthWidth * 0.062 * labioC;
          const topEdgeCenterRaw =
            innerMidRestC -
            (innerMidRestC - ulInnerRestC) * restRimBlend -
            upLiftCenter -
            labioTopC +
            eaUlV;
          const botEdgeCenterRaw =
            innerMidRestC +
            (llInnerRestC - innerMidRestC) * restRimBlend +
            jawDropCenter -
            labioBotC +
            eaLlV;
          const topEdgeCenter = Math.min(topEdgeCenterRaw, 0.5 * (topEdgeCenterRaw + botEdgeCenterRaw));
          const botEdgeCenter = Math.max(botEdgeCenterRaw, 0.5 * (topEdgeCenterRaw + botEdgeCenterRaw));

          // Upper teeth hang fixed from the maxilla/skull: anchor to the rest inner-lip LUT centre.
          // Wide spread lifts the upper lip upward (never drops the skull-fixed upper teeth down over lower incisors).
          const upperTeethAnchorY =
            ulInnerRestC -
            upperToothH * (mouthStyle === 'lips' ? 0.34 : 0.28) -
            laughTeethReveal * upperToothH * 0.14;
          // Match central incisor crown extension (1.045x in mouthUpperTeeth for 'lips')
          const upperTeethEdgeY =
            // upperTeethAnchorY + upperToothH * (mouthStyle === 'lips' ? 1.03 : 1.0);
            upperTeethAnchorY + upperToothH * (anatomical ? 1.045 : 1.0);
          // Match lower central incisor edge offset (-0.96 * toothH in mouthLowerTeeth)
          const lowerCrownOffset = lowerToothH * 0.96;
          // Natural Class I overbite clamp prevents lower incisors from crashing up past upper gumline
          const hasCustomUnderbite =
            Boolean(dentalConfig?.lower?.some((t) => t.enabled && (t.type === 'snaggle' || t.offsetY < -0.22)));
          const lipTrackedBottomY = botEdgeCenter + (mouthStyle === 'lips' ? 1.4 : 1.0);
          const gapCrownY =
            upperTeethEdgeY + Math.max(0, Math.min(1, jawTeethGap)) * mouthWidth * 0.20;
          const gapBottomY = gapCrownY + lowerCrownOffset;
          const rawLowerBottomY =
            jawTeethGap > 0.01
              ? Math.max(
                  upperTeethEdgeY + lowerToothH * 0.5,
                  Math.min(lipTrackedBottomY + mouthWidth * 0.03, lipTrackedBottomY * 0.45 + gapBottomY * 0.55)
                )
              : lipTrackedBottomY;
          const minLowerCrownY =
            !hasCustomUnderbite && upperToothH > 0
              ? upperTeethEdgeY - upperToothH * (mouthStyle === 'lips' ? 0.32 : 0.22)
              : -1e6;
          // const lowerTeethCrownY = Math.max(minLowerCrownY, rawLowerBottomY - lowerCrownOffset);
          const lowerTeethCrownY = anatomical
            ? upperTeethEdgeY + incisorGapPx(
                 mouthWidth, jawDropCenter, jawTeethGap, hasCustomUnderbite ? 0 : upperToothH * 0.24
            )
            : Math.max(minLowerCrownY, rawLowerBottomY - lowerCrownOffset);

          const lowerTeethBottomY = lowerTeethCrownY + lowerCrownOffset;
          const interDentalGapPx = lowerTeethCrownY - upperTeethEdgeY;

          // const palateContactY =
          const palateContactY = anatomical ? ulInnerRestC :
            mouthStyle === 'beak'
              ? cavityMidV - upLiftCenter + 1.2
              : Math.min(
                  topEdgeCenter + 1.8,
                  cavityMidV - upLiftCenter + 2.0
                );
          // const tongueFloorY = botEdgeCenter + 1.6;
          const tongueFloorY = anatomical ? lowerTeethBottomY: botEdgeCenter + 1.6;
          cavCtx.restore();

          // const isInterdentalLayer =
          //   tongueProtrusion > 0.20 &&
          //   effectiveOpenness >= 0.05 &&
          //   (mouthStyle !== 'lips' || interDentalGapPx > 0.8);

          const tipReach = anatomical
            ? tongueProtrusion * tongueClearance(interDentalGapPx, mouthWidth)
            : tongueProtrusion;
          const isInterdentalLayer = tipReach > 0.20 && effectiveOpenness >= 0.05;
        

          // Note: callers default unset jawTeethGap to 0, so treat <= 0.001 as unset (-1)
          const lowerReveal = computeLowerTeethExposureInto(
            effectiveOpenness,
            spread,
            roundness,
            bilabialSeal,
            labioTuck,
            jawTeethGap > 0.001 ? jawTeethGap : -1,
            _lowerRevealScratch
          );
          const lowerPuckerHide = Math.min(0.95, puckerTeethHide * 0.55 + labioTuck * 0.90);
          const drawLowerArchOn = (targetCtx: CanvasRenderingContext2D) => {
            targetCtx.save();
            targetCtx.translate(localOriginX + cavAnchorShiftU * cosT - cavSubX, localOriginY + cavAnchorShiftU * sinT - cavSubY);
            targetCtx.rotate(theta);
            drawLowerTeethLocal(
              targetCtx,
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
              lowerPuckerHide,
              perspTeethYaw,
              perspTeethPitch,
              interDentalGapPx,
              lowerReveal.upperShadowGain,
              lowerReveal.exposure,
              lowerReveal.lipCover,
              // lowerReveal.recessFrac
              anatomical ? 0 : lowerReveal.recessFrac
            );
            targetCtx.restore();
          };

          const drawTongueOnCav = (tipOnly = false) => {
            cavCtx.save();
            cavCtx.translate(localOriginX + cavAnchorShiftU * cosT - cavSubX, localOriginY + cavAnchorShiftU * sinT - cavSubY);
            cavCtx.rotate(theta);
            drawTongueLocal(
              cavCtx,
              palateContactY,
              upperTeethEdgeY,
              tongueFloorY,
              lowerTeethCrownY,
              mouthWidth * oralWidthScale,
              effectiveOpenness,
              tipLift,
              tongueCurl,
              tongueBlade,
              // tongueProtrusion,
              tipReach,
              roundness,
              mouthStyle,
              lumScale,
              timeSec,
              perspTeethYaw,
              perspTeethPitch,
              dentalConfig,
              spread,
              tongueBack,
              tongue,
              tipOnly
            );
            cavCtx.restore();
          };

          const drawUpperTeethOnCav = () => {
            cavCtx.save();
            cavCtx.translate(localOriginX + cavAnchorShiftU * cosT - cavSubX, localOriginY + cavAnchorShiftU * sinT - cavSubY);
            cavCtx.rotate(theta);
            if (anatomical && perspEnabled) cavCtx.translate(-jawShearSlope * jawDropCenter * 0.25, 0);
            drawUpperTeethLocal(
              cavCtx,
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
            cavCtx.restore();
          };

          // Anatomically true depth order (back -> front) drawn directly into cavCtx:
          //   Normal speech:     口腔 -> 舌头 (behind both arches) -> 下牙 -> 上牙 (Class I overbite on top)
          //   Interdental (TH):  口腔 -> 下牙 (below tip) -> 舌尖 (between teeth) -> 上牙 (on top casting bite shadow)
          if (isInterdentalLayer && !anatomical) {
            drawLowerArchOn(cavCtx);
            drawTongueOnCav();
            drawUpperTeethOnCav();
          } else {
            drawTongueOnCav();
            drawLowerArchOn(cavCtx);
            if (anatomical && tipReach > 0.12 && interDentalGapPx > 0) drawTongueOnCav(true);
            drawUpperTeethOnCav();
          }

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
          R.cachedCavJawGap = qCavJawGap;
          R.cachedCavTBack = qCavTBack;
          R.cachedCavTongueModel = qCavTongueModel;
          R.cachedCavLabio = qCavLabio;
          R.cachedCavCorner = qCavCorner;
          R.cachedCavLum = qCavLum;
          R.cachedCavBal = qCavBal;
          R.cachedCavGap = qCavGap;
          R.cachedCavStyle = mouthStyle;
          R.cachedCavTime4 = qCavTime4;
          R.cachedCavDentalHash = dentalHash;
          R.cachedCavTeethSpread = qCavTeethSpread;
          R.cachedCavSpread = qCavSpread;
          R.cachedCavPuckerHide = qCavPuckerHide;
          R.cachedCavLaughReveal = qCavLaughReveal;
          R.cachedCavYaw = qCavYaw;
          R.cachedCavPitch = qCavPitch;
          R.cachedCavEdgeHash = qCavEdgeHash;
        }
      }

      const cavMaxX = cavSubW - 1;
      const cavMaxY = cavSubH - 1;
      const out = outImageData.data;

      // Step B: Crisp bicubic inverse warp using cached rest lip LUTs & arch LUTs
      const featherPx = Math.max(
        1.15,
        Math.min(1.65, mouthWidth * 0.019 * (1 - 0.12 * hfCrispness))
      );
      const mouthAntiRingTol = 5 - 1.8 * hfCrispness;

      const sampleRefCheekInto = (cx: number, cy: number, dst: [number, number, number]): [number, number, number] => {
        const sx = Math.max(0, Math.min(width - 1, Math.round(cx)));
        const sy = Math.max(0, Math.min(height - 1, Math.round(cy)));
        const sIdx = (sy * width + sx) * 4;
        dst[0] = sourcePixels[sIdx];
        dst[1] = sourcePixels[sIdx + 1];
        dst[2] = sourcePixels[sIdx + 2];
        return dst;
      };
      const cheekRefL = sampleRefCheekInto(
        (le.x + ml.x) * 0.5 - eyeSpan * 0.08,
        (le.y + ml.y) * 0.55,
        _cheekRefL
      );
      const cheekRefR = sampleRefCheekInto(
        (re.x + mr.x) * 0.5 + eyeSpan * 0.08,
        (re.y + mr.y) * 0.55,
        _cheekRefR
      );
      const chinSkinRef = sampleRefCheekInto(
        mouthCenterX,
        ll.y + (chin.y - ll.y) * 0.48,
        _chinSkinRef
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

      // Recompute arch LUTs only when geometry, roundness, laugh, spread, labiodental, press, openness, or side-profile mix changes
      if (
        cg.lastArchVersion !== cg.version ||
        Math.abs(roundness - cg.lastArchRoundness) > 0.002 ||
        Math.abs(ringRoundWeight - cg.lastArchRingBoost) > 0.002 ||
        Math.abs(laughArchWeight - cg.lastArchLaughWeight) > 0.002 ||
        Math.abs(sideProfileMix - cg.lastArchSideMix) > 0.002 ||
        Math.abs(effectiveOpenness - cg.lastArchOpenness) > 0.002 ||
        Math.abs(posSpreadVal - cg.lastArchSpread) > 0.004 ||
        Math.abs(labioTuck - cg.lastArchLabio) > 0.004 ||
        Math.abs(pressFactor - cg.lastArchPress) > 0.004
      ) {
        cg.lastArchVersion = cg.version;
        cg.lastArchRoundness = roundness;
        cg.lastArchRingBoost = ringRoundWeight;
        cg.lastArchLaughWeight = laughArchWeight;
        cg.lastArchSideMix = sideProfileMix;
        cg.lastArchOpenness = effectiveOpenness;
        cg.lastArchSpread = posSpreadVal;
        cg.lastArchLabio = labioTuck;
        cg.lastArchPress = pressFactor;
        const cupidFlatten = 1 - 0.55 * smoothstep(0.45, 1.0, effectiveOpenness);
        const oCircleMix =
          Math.max(0, Math.min(1, (ringRoundWeight - 0.08) / 0.46)) *
          (mouthStyle === 'beak' ? 0.35 : 1.0);
        const spreadRimMix =
          mouthStyle === 'lips'
            ? smoothstep(0.18, 0.90, posSpreadVal) * (1 - oCircleMix * 0.85) * (1 - pressFactor * 0.85)
            : 0;
        const retroFlareMix =
          mouthStyle === 'lips'
            ? smoothstep(0.14, 0.34, ringRoundWeight) *
              (1 - smoothstep(0.56, 0.84, ringRoundWeight)) *
              smoothstep(0.08, 0.22, effectiveOpenness) *
              (1 - smoothstep(0.48, 0.74, effectiveOpenness)) *
              (1 - laughArchWeight * 0.65)
            : 0;
        const openArchBroadMix =
          mouthStyle === 'lips'
            ? smoothstep(0.30, 0.92, effectiveOpenness) * (1 - oCircleMix * 0.72) * (1 - laughArchWeight * 0.45)
            : 0;
        const pressSealMix = smoothstep(0.08, 0.65, pressFactor);
        const upperArchExp = Math.max(
          0.44,
          1.04 - ringRoundWeight * 0.44 - laughArchWeight * 0.28 - openArchBroadMix * 0.14 - spreadRimMix * 0.12 - retroFlareMix * 0.12
        );
        // Wide-open mouths need a broad, rounded lower rim (ellipse-like U), not
        // the peaked cos^1.16 hump that made "ah" an inverted triangle.
        const openRoundLower = smoothstep(0.28, 0.96, effectiveOpenness) * (1 - Math.min(1, laughArchWeight * 0.6));
        const lowerArchExp = Math.max(
          0.46,
          1.04 - ringRoundWeight * 0.38 + laughArchWeight * 0.12 - 0.46 * openRoundLower - spreadRimMix * 0.18 - retroFlareMix * 0.14
        );
        const restCurveAtten = (1 - oCircleMix * 0.85) * cupidFlatten * (1 - pressSealMix * 0.35);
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
        const botSideDropL = cg.botSideDropL * (1 - oCircleMix * 0.85) * (1 - pressSealMix * 0.35);
        const botSideDropR = cg.botSideDropR * (1 - oCircleMix * 0.85) * (1 - pressSealMix * 0.35);
        const cupidDipFromAnchors =
          mouthStyle === 'lips'
            ? Math.max(0.04 * (1 - roundness * 1.65), cg.cupidBase) *
              Math.max(0, 1 - roundness * 1.65) *
              cupidFlatten *
              (1 - pressSealMix * 0.72) *
              (1 - labioGate * 0.48) *
              (1 + spreadRimMix * 0.14)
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
        const hasPhonemeRimSculpt = spreadRimMix > 0.005 || retroFlareMix > 0.005 || openArchBroadMix > 0.005;

        for (let i = 0; i <= LIP_LUT_N; i++) {
          const u01 = i / LIP_LUT_N;
          const uSample = uLeft + u01 * localSpan;
          let uArchVal = 0;
          if (uSample <= uMidTop) {
            const t = Math.max(0, Math.min(1, (uMidTop - uSample) / spanTopL));
            const hxSide = Math.pow(t, powTopL);
            const rawCos = hxSide < 1 ? Math.pow(Math.cos(Math.PI * 0.5 * hxSide), upperArchExp) : 0;
            const rawBase = blendRoundCircle(hxSide, rawCos);
            let base = shapeAnimalUpper(hxSide, rawBase);
            if (hasPhonemeRimSculpt && hxSide < 1) {
              const shoulder = hxSide * hxSide * (1 - hxSide * hxSide) * 4;
              base *= 1 + (0.045 * openArchBroadMix + 0.06 * retroFlareMix + 0.04 * spreadRimMix) * shoulder;
            }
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
            let base = shapeAnimalUpper(hxSide, rawBase);
            if (hasPhonemeRimSculpt && hxSide < 1) {
              const shoulder = hxSide * hxSide * (1 - hxSide * hxSide) * 4;
              base *= 1 + (0.045 * openArchBroadMix + 0.06 * retroFlareMix + 0.04 * spreadRimMix) * shoulder;
            }
            const cupidMod =
              cupidDipFromAnchors > 0 && hxSide < 0.5
                ? 1 - cupidDipFromAnchors * Math.exp(-(hxSide * hxSide) / 0.045)
                : 1;
            uArchVal = Math.max(0, base * cupidMod * (1 + topSideLiftR * Math.sin(Math.PI * t)));
          }

          let lArchVal = 0;
          if (uSample <= uMidBot) {
            const t = Math.max(0, Math.min(1, (uMidBot - uSample) / spanBotL));
            // Human lips open as a broad, flat-bottomed U. The per-photo exponent and side drop
            // bend that into a pointed, notched triangle, so they only shape stylised mouths.
            const hxSide = anatomical ? t : Math.pow(t, powBotL);
            const rawCos = hxSide >= 1 ? 0 : anatomical
              ? Math.pow(1 - Math.pow(hxSide, 2.4), 0.62)
              : Math.pow(Math.cos(Math.PI * 0.5 * hxSide), lowerArchExp);
            const rawBase = blendRoundCircle(hxSide, rawCos);
            let base = shapeAnimalLower(hxSide, rawBase);
            if (hasPhonemeRimSculpt && hxSide < 1) {
              const shoulder = hxSide * (1 - hxSide) * 4;
              base *= 1 + (0.08 * spreadRimMix + 0.055 * retroFlareMix + 0.03 * openArchBroadMix) * shoulder * (1 - hxSide * 0.35);
            }
            if (labioGate > 0.005 && hxSide < 1) {
              base *= 1 - 0.14 * labioGate * smoothstep(0.28, 0.88, hxSide);
            }
            lArchVal = Math.max(0, base * (1 + (anatomical ? 0 : botSideDropL) * Math.sin(Math.PI * t)));
          } else {
            const t = Math.max(0, Math.min(1, (uSample - uMidBot) / spanBotR));
            // Human lips open as a broad, flat-bottomed U. The per-photo exponent and side drop
            // bend that into a pointed, notched triangle, so they only shape stylised mouths.
            const hxSide = anatomical ? t : Math.pow(t, powBotR);
            const rawCos = hxSide >= 1 ? 0 : anatomical
              ? Math.pow(1 - Math.pow(hxSide, 2.4), 0.62)
              : Math.pow(Math.cos(Math.PI * 0.5 * hxSide), lowerArchExp);
            const rawBase = blendRoundCircle(hxSide, rawCos);
            let base = shapeAnimalLower(hxSide, rawBase);
            if (hasPhonemeRimSculpt && hxSide < 1) {
              const shoulder = hxSide * (1 - hxSide) * 4;
              base *= 1 + (0.08 * spreadRimMix + 0.055 * retroFlareMix + 0.03 * openArchBroadMix) * shoulder * (1 - hxSide * 0.35);
            }
            if (labioGate > 0.005 && hxSide < 1) {
              base *= 1 - 0.14 * labioGate * smoothstep(0.28, 0.88, hxSide);
            }
            lArchVal = Math.max(0, base * (1 + (anatomical ? 0 : botSideDropR) * Math.sin(Math.PI * t)));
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
      const pressLabioSum = pressFactor + labioTuck;
      const cPressFactor = pressLabioSum > 0.001 ? softCheek.labioPress * (pressFactor / pressLabioSum) : 0;
      const cLabioTuck = pressLabioSum > 0.001 ? softCheek.labioPress * (labioTuck / pressLabioSum) : 0;
      // Chin / cheek muscle micro-motion (live speech only).
      let muscleState = _faceMuscle.get(ctx);
      if (!muscleState) _faceMuscle.set(ctx, (muscleState = createFaceMuscleState()));
      const muscle = stepFaceMuscle(
        muscleState,
        effIsLive && !editingAnchors ? timeSec : -1,
        effectiveOpenness,
        pressFactor,
        labioTuck,
        roundNormVal
      );
      const muscleGain = FACE_MUSCLE_STRENGTH * mouthWidth * cheekStyleGain;

      const cHinge = smoothstep(0.0, 0.42, cOpen);
      const cCondyleSlide = smoothstep(0.36, 1.0, cOpen);
      const openDrive = Math.min(1.15, cHinge * 0.72 + cCondyleSlide * 0.43);
      const cJawDropEst =
        cOpen * (0.86 + 0.14 * cCondyleSlide) * (maxJawDrop / JAW_DROP_HEADROOM) * jawDropGain(cOpen, Math.max(oShapeWeight * 0.85, laughStrength * 0.5));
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

      // Speech-skin coupling: extra cheek linkage while speaking, proportional
      // to the opt-in config. Uses the soft-tissue-damped channels (c*) so
      // cheeks never chase rapid phonemes. Dimensionless factors; the shared
      // mouthWidth * cheekStyleGain scaling below keeps units consistent.
      const speechSkinGateSoft = speechSkinCfg.enabled
        ? smoothstep(
            0.05,
            0.26,
            Math.min(
              1.2,
              cOpen * 0.72 +
                cPosSpread * 0.55 +
                cRound * 0.35 +
                Math.max(cPressFactor, cLabioTuck) * 0.5
            )
          )
        : 0;
      const speechCheekK =
        speechSkinCfg.enabled
          ? Math.max(0, Math.min(2, speechSkinCfg.cheekCoupling)) * speechSkinGateSoft
          : 0;
      const speechNasoDu =
        speechCheekK *
        (0.018 * cPosSpread * expressiveCfg.bigLaugh.widthBoost - 0.010 * cRound);
      const speechNasoDv =
        speechCheekK *
        (0.022 * cOpen * (1 - 0.35 * cRound) +
          0.030 * cPosSpread * (0.35 + 0.65 * cSmileGate) +
          0.016 * cLabioTuck);
      const speechMalarDv =
        speechCheekK *
        (0.028 * cOpen * (1 - 0.30 * cRound) +
          0.040 * cPosSpread * (0.35 + 0.65 * cSmileGate));
      const speechBuccalDu =
        speechCheekK *
        (0.016 * cPosSpread * (0.35 + 0.65 * cSmileGate) -
          0.012 * cNegSpread -
          0.010 * cRound);

      // Nasolabial & alar (nostril wing): subtle alar flare on wide vowels & F/V, gentle smile lift, mild O/U draw-in
      const nasoDu =
        (smileCheekSpread * 0.115 * expressiveCfg.bigLaugh.widthBoost -
          cNegSpread * 0.045 +
          openDrive * 0.044 +
          cLabioTuck * 0.042 +
          cPressFactor * 0.020 -
          cRound * 0.10 * puckerPinchGain +
          speechNasoDu) *
        mouthWidth *
        cheekStyleGain;
      const nasoDv =
        (-(smileCheekSpread * 0.10 * laughCheekGain + openDrive * 0.042 + cLabioTuck * 0.038) * mouthWidth -
          cCornerLift * 0.18 * laughCheekGain +
          cJawDropEst * 0.08 +
          (cNegSpread * 0.018 + cRound * 0.016) * mouthWidth -
          speechNasoDv) *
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
          cJawDropEst * 0.045 -
          speechMalarDv) *
        cheekStyleGain;

      // Buccinator mid-cheek: smooth jaw elongation & O/U draw-in without high-frequency side shaking
      const buccalDu =
        (cSpread * 0.115 * (cSpread > 0 ? expressiveCfg.bigLaugh.widthBoost : puckerPinchGain) -
          cRound * 0.155 * puckerPinchGain -
          (openDrive * 0.088 + cCondyleSlide * 0.030) -
          cPressFactor * 0.030 +
          speechBuccalDu) *
        mouthWidth *
        cheekStyleGain +
        (muscle.puff * 0.022 - Math.max(0, muscle.jawLag) * 0.03) * muscleGain;
      const buccalDv =
        (cJawDropEst * (0.34 + 0.05 * cCondyleSlide) -
          smileCheekSpread * mouthWidth * 0.086 * laughCheekGain -
          cCornerLift * 0.20 +
          (cNegSpread * 0.022 + cRound * 0.014) * mouthWidth) *
        cheekStyleGain +
        muscle.jawLag * 0.11 * muscleGain;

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
        cheekStyleGain +
        (muscle.jawLag * 0.16 - muscle.mentalis * 0.038) * muscleGain;

      // Smooth volumetric muscle shading (soft-tissue damped so cheek lighting never flickers)
      const speechFoldDrive =
        speechCheekK *
        (cOpen * 0.30 + cPosSpread * 0.55 * (0.35 + 0.65 * cSmileGate));
      const malarShadeGain =
        0.042 *
        Math.min(
          1.4,
          Math.max(
            0,
            zygomaticDrive * 0.85 +
              openDrive * 0.20 +
              ocularCheekSmile * 0.42 +
              speechFoldDrive * 0.55
          )
        );
      const nasoFoldDrive = Math.max(
        0,
        zygomaticDrive * 0.85 + cLabioTuck * 0.24 + cRound * 0.10 + speechFoldDrive * 0.35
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

      // Optional dynamic perioral micro-creases (opt-in, lips style only).
      // Drives follow the same soft-tissue-damped channels as the cheek lift,
      // so the fine folds settle in sync with the cheeks instead of flickering.
      const microWrinklesOn =
        mouthStyle === 'lips' && speechSkinCfg.enabled && speechSkinCfg.microWrinkles;
      const wrinkleGain = microWrinklesOn
        ? Math.max(0, Math.min(2, speechSkinCfg.wrinkleIntensity))
        : 0;
      const creaseNasoDrive =
        wrinkleGain *
        speechSkinGateSoft *
        Math.max(
          0,
          cOpen * 0.55 +
            cPosSpread * 0.90 * (0.3 + 0.7 * cSmileGate) +
            cLabioTuck * 0.35 +
            cRound * 0.20
        );
      const creaseCornerDrive =
        wrinkleGain *
        speechSkinGateSoft *
        Math.max(
          0,
          cOpen * 0.35 +
            cPosSpread * 0.85 +
            cNegSpread * 0.55 +
            cRound * 0.35 +
            Math.min(1, Math.abs(cCornerLift) / Math.max(1, mouthWidth * 0.12)) * 0.4
        );
      const creaseMalarDrive =
        wrinkleGain *
        speechSkinGateSoft *
        Math.max(
          0,
          cOpen * 0.30 +
            cPosSpread * 0.75 * (0.3 + 0.7 * cSmileGate) +
            ocularCheekSmile * 0.50
        );
      // Existing-fold detection (plan §2): cached per portrait geometry and skipped when naso is inactive.
      let existFoldL = 0;
      let existFoldR = 0;
      if (sourcePixels && (microNasoL > 0.001 || microNasoR > 0.001)) {
        const fc = _nasoFoldCache;
        if (
          fc.sourcePixels !== sourcePixels ||
          fc.width !== width ||
          fc.height !== height ||
          fc.mouthCenterX !== mouthCenterX ||
          fc.mouthCenterY !== mouthCenterY ||
          fc.mouthWidth !== mouthWidth ||
          fc.theta !== theta
        ) {
          const measureSide = (side: number): number => {
            let dark = 0;
            let n = 0;
            const dxOff = side * mouthWidth * 0.09;
            for (let i = 0; i <= 8; i++) {
              const t = i / 8;
              const pu = side * (0.36 + 0.24 * t) * mouthWidth;
              const pv = (-0.5 + 0.52 * t) * mouthWidth;
              const xOn = Math.round(mouthCenterX + pu * cosT - pv * sinT);
              const yOn = Math.round(mouthCenterY + pu * sinT + pv * cosT);
              const puOff = pu + dxOff;
              const xOff = Math.round(mouthCenterX + puOff * cosT - pv * sinT);
              const yOff = Math.round(mouthCenterY + puOff * sinT + pv * cosT);
              if (
                xOn >= 0 && yOn >= 0 && xOn < width && yOn < height &&
                xOff >= 0 && yOff >= 0 && xOff < width && yOff < height
              ) {
                const iOn = (yOn * width + xOn) * 4;
                const iOff = (yOff * width + xOff) * 4;
                const lumDiff =
                  (sourcePixels[iOff] + sourcePixels[iOff + 1] + sourcePixels[iOff + 2] -
                    (sourcePixels[iOn] + sourcePixels[iOn + 1] + sourcePixels[iOn + 2])) /
                  765;
                if (lumDiff > 0) dark += lumDiff;
                n++;
              }
            }
            return n ? Math.min(1, (dark / n) * 6) : 0;
          };
          fc.left = measureSide(-1);
          fc.right = measureSide(1);
          fc.sourcePixels = sourcePixels;
          fc.width = width;
          fc.height = height;
          fc.mouthCenterX = mouthCenterX;
          fc.mouthCenterY = mouthCenterY;
          fc.mouthWidth = mouthWidth;
          fc.theta = theta;
        }
        existFoldL = fc.left;
        existFoldR = fc.right;
      }
      const farNasoGain = perspEnabled ? Math.max(0.25, 1 - Math.abs(Math.sin((perspYawDeg * Math.PI) / 180)) * 0.55) : 1; // far side weaker in yaw
      const microNasoDriveL = microNasoL * (farSideSign < 0 ? farNasoGain : 1)
        * (1 - 0.55 * existFoldL);
      const microNasoDriveR = microNasoR * (farSideSign > 0 ? farNasoGain : 1)
        * (1 - 0.55 * existFoldR);
      const hasSpeechCreases =
        creaseNasoDrive > 0.001 ||
        creaseCornerDrive > 0.001 ||
        creaseMalarDrive > 0.001 ||
        microNasoDriveL > 0.001 || microNasoDriveR > 0.001 ||
        microDimpleL > 0.001 || microDimpleR > 0.001;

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
        // Apple-cheek raise per side rides the existing CHEEK mesh malar
        // weights (distance falloff via wm/pin), no new deformation.
        const sideCheek = cSide[vIdx] < 0 ? microCheekL : microCheekR;
        const sideNaso = cSide[vIdx] < 0 ? microNasoL : microNasoR;
        cheekVertDispU[vIdx] =
          (wn * nasoDu + wm * (malarDu + sideCheek * mouthWidth * 0.03) + wb * buccalDu + wj * jawDu) * pn * cSide[vIdx];
        cheekVertDispV[vIdx] =
          (wn * nasoDv + wm * (malarDv - sideCheek * mouthWidth * 0.055) + wb * buccalDv + wj * jawDv) * pn;
        cheekVertShade[vIdx] =
          (malarShadeGain * wm + sideCheek * 0.02 * wm - (nasoShadeGain + sideNaso * 0.02) * wn - buccalShadeGain * wb) * pin;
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
      // When the 3D head mesh is enabled, confine below-chin blending to a tight
      // feathered rim so chin micro-movements never stretch, shear, or distort neck/collar pixels.
      const headMeshSubmentalFadeSpan = Math.max(3.5, Math.min(6, submentalTaperSpan * 0.18));
      const invCornerReachV = 1 / cornerReachV;
      const lipRimBandPx = Math.max(4.5, mouthWidth * 0.055);
      const srcClampMaxX = width - 1.001;
      const srcClampMaxY = height - 1.001;
      const srcStride = width * 4;

      const chinProtRaster = getChinProtectMaskRaster(landmarks);
      const chinProtAlpha = chinProtRaster ? chinProtRaster.alpha : null;
      const chinProtW = chinProtRaster ? chinProtRaster.width : 0;
      const chinProtH = chinProtRaster ? chinProtRaster.height : 0;
      const chinProtScaleX = chinProtW > 0 ? chinProtW / Math.max(1, width) : 0;
      const chinProtScaleY = chinProtH > 0 ? chinProtH / Math.max(1, height) : 0;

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
      const baseSpanL = perspEnabled ? Math.max(4, perspPivotU - uLeft) : halfW;
      const baseSpanR = perspEnabled ? Math.max(4, cg.uRight - perspPivotU) : halfW;
      const widthModLBase = farSideSign < 0 ? 1 + (widthMod - 1) * farStretchGain : widthMod;
      const widthModRBase = farSideSign > 0 ? 1 + (widthMod - 1) * farStretchGain : widthMod;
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
      const effSpanL = Math.max(6, baseSpanL * widthModLBase + (farSideSign < 0 ? sideOPoutPx : 0) - eaMlU + (microPullL * 0.018 - microDimpleL * 0.028) * mouthWidth);
      const effSpanR = Math.max(6, baseSpanR * widthModRBase + (farSideSign > 0 ? sideOPoutPx : 0) + eaMrU + (microPullR * 0.018 - microDimpleR * 0.028) * mouthWidth);
      const widthModL = hasEdge ? effSpanL / Math.max(4, baseSpanL) : widthModLBase;
      const widthModR = hasEdge ? effSpanR / Math.max(4, baseSpanR) : widthModRBase;
      const invEffSpanL = 1 / effSpanL;
      const invEffSpanR = 1 / effSpanR;
      const piv01 = perspEnabled ? baseSpanL * invLocalSpan : 0.5;
      const omPiv01 = 1 - piv01;
      const liveAsymWave = anatomical ? (speaker?.cornerBias ?? 0) * freeLip :
        effIsLive && !editingAnchors && !perspEnabled && Math.abs(cornerLift) > 0.2
          ? 0.024 * Math.sin(timeSec * 0.85)
          : 0;
      const cornerLiftL =
        cornerLift * (farSideSign < 0 ? farCornerGain : 1) * (1 + liveAsymWave) + pitchCornerBias - eaMlV * 0.35
        + (microPullL * 0.04 - microDownL * 0.035) * mouthWidth;
      const cornerLiftR =
        cornerLift * (farSideSign > 0 ? farCornerGain : 1) * (1 - liveAsymWave) + pitchCornerBias - eaMrV * 0.35
        + (microPullR * 0.04 - microDownR * 0.035) * mouthWidth;
      const jawApertureShearU = jawShearSlope !== 0 ? jawShearSlope * jawDropCenter * 0.55 : 0;

      // Bake per-viseme 8-point mouth-edge deformation LUTs when custom edge anchors are active (257 samples, zero GC)
      let edgeTopX1 = piv01 * 0.5;
      let edgeTopX2 = piv01;
      let edgeTopX3 = piv01 + omPiv01 * 0.5;
      let edgeBotX1 = piv01 * 0.5;
      let edgeBotX2 = piv01;
      let edgeBotX3 = piv01 + omPiv01 * 0.5;
      const cornerOutFadeSpan = Math.max(6, mouthWidth * 0.22);
      const invCornerOutFadeSpan = 1 / cornerOutFadeSpan;
      if (hasEdge) {
        const nom1 = piv01 * 0.5;
        const nom2 = piv01;
        const nom3 = piv01 + omPiv01 * 0.5;
        const shiftToU01 = (uPx: number) =>
          uPx >= 0 ? uPx * invEffSpanR * omPiv01 : uPx * invEffSpanL * piv01;
        edgeTopX2 = clampEdge01(nom2 + shiftToU01(eaUlU), 0.14, 0.86);
        edgeTopX1 = clampEdge01(nom1 + shiftToU01(eaUlLU), 0.05, edgeTopX2 - 0.05);
        edgeTopX3 = clampEdge01(nom3 + shiftToU01(eaUlRU), edgeTopX2 + 0.05, 0.95);
        edgeBotX2 = clampEdge01(nom2 + shiftToU01(eaLlU), 0.14, 0.86);
        edgeBotX1 = clampEdge01(nom1 + shiftToU01(eaLlLU), 0.05, edgeBotX2 - 0.05);
        edgeBotX3 = clampEdge01(nom3 + shiftToU01(eaLlRU), edgeBotX2 + 0.05, 0.95);

        if (hasExtraEdgeAnchors && activeEdgeVisemes && activeEdgeVisemeCount > 0) {
          for (let i = 0; i <= LIP_LUT_N; i++) {
            const uq = i / LIP_LUT_N;
            lutEdgeTopU01[i] = uq;
            lutEdgeTopDv[i] = 0;
            lutEdgeBotU01[i] = uq;
            lutEdgeBotDv[i] = 0;
          }
          for (let k = 0; k < activeEdgeVisemeCount; k++) {
            const slot = activeEdgeVisemes[k];
            if (!slot.edgeAnchors || slot.weight <= 0.0005) continue;
            bakeSingleRimEdgeLuts(
              slot.edgeAnchors,
              'upper',
              slot.weight,
              mouthWidth,
              piv01,
              omPiv01,
              invEffSpanL,
              invEffSpanR,
              lutEdgeTopU01,
              lutEdgeTopDv
            );
            bakeSingleRimEdgeLuts(
              slot.edgeAnchors,
              'lower',
              slot.weight,
              mouthWidth,
              piv01,
              omPiv01,
              invEffSpanL,
              invEffSpanR,
              lutEdgeBotU01,
              lutEdgeBotDv
            );
          }
          for (let i = 0; i <= LIP_LUT_N; i++) {
            lutEdgeTopU01[i] = clampEdge01(lutEdgeTopU01[i], 0, 1);
            lutEdgeBotU01[i] = clampEdge01(lutEdgeBotU01[i], 0, 1);
          }
        } else {
          _edgePtsTopU[0].u = 0; _edgePtsTopU[0].v = 0;
          _edgePtsTopU[1].u = edgeTopX1; _edgePtsTopU[1].v = nom1;
          _edgePtsTopU[2].u = edgeTopX2; _edgePtsTopU[2].v = nom2;
          _edgePtsTopU[3].u = edgeTopX3; _edgePtsTopU[3].v = nom3;
          _edgePtsTopU[4].u = 1; _edgePtsTopU[4].v = 1;

          _edgePtsTopV[0].u = 0; _edgePtsTopV[0].v = eaMlV;
          _edgePtsTopV[1].u = edgeTopX1; _edgePtsTopV[1].v = eaUlLV;
          _edgePtsTopV[2].u = edgeTopX2; _edgePtsTopV[2].v = eaUlV;
          _edgePtsTopV[3].u = edgeTopX3; _edgePtsTopV[3].v = eaUlRV;
          _edgePtsTopV[4].u = 1; _edgePtsTopV[4].v = eaMrV;

          _edgePtsBotU[0].u = 0; _edgePtsBotU[0].v = 0;
          _edgePtsBotU[1].u = edgeBotX1; _edgePtsBotU[1].v = nom1;
          _edgePtsBotU[2].u = edgeBotX2; _edgePtsBotU[2].v = nom2;
          _edgePtsBotU[3].u = edgeBotX3; _edgePtsBotU[3].v = nom3;
          _edgePtsBotU[4].u = 1; _edgePtsBotU[4].v = 1;

          _edgePtsBotV[0].u = 0; _edgePtsBotV[0].v = eaMlV;
          _edgePtsBotV[1].u = edgeBotX1; _edgePtsBotV[1].v = eaLlLV;
          _edgePtsBotV[2].u = edgeBotX2; _edgePtsBotV[2].v = eaLlV;
          _edgePtsBotV[3].u = edgeBotX3; _edgePtsBotV[3].v = eaLlRV;
          _edgePtsBotV[4].u = 1; _edgePtsBotV[4].v = eaMrV;

          for (let i = 0; i <= LIP_LUT_N; i++) {
            const uq = i / LIP_LUT_N;
            lutEdgeTopU01[i] = clampEdge01(evalPchipN(_edgePtsTopU, uq), 0, 1);
            lutEdgeTopDv[i] = evalPchipN(_edgePtsTopV, uq);
            lutEdgeBotU01[i] = clampEdge01(evalPchipN(_edgePtsBotU, uq), 0, 1);
            lutEdgeBotDv[i] = evalPchipN(_edgePtsBotV, uq);
          }
        }
      }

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
      const labioThinTop = Math.min(0.08, labioTuck * 0.06);
      const labioThinBot = Math.min(0.30, labioTuck * 0.26);
      const tissueScale = anatomical
        ? 1 + (lipVolumeScale(widthMod) - 1) * (speaker?.lipElasticity ?? 1) : 1;
      const shapeWeight = anatomical ? 0.55: 1;
      const thickScaleTop = Math.max(
        0.58,
        //Math.min(1.98, (1 + 0.58 * poutThickGain) * (1 - smileThinGain - pressThinGain - labioThinTop))
        Math.min(1.98, tissueScale * (1 + 0.58 * poutThickGain * shapeWeight + 0.04 * purse) *
            (1 - smileThinGain * shapeWeight - pressThinGain - labioThinTop))
      );
      const thickScaleBot = Math.max(
        0.58,
        //Math.min(2.04, (1 + 0.66 * poutThickGain) * (1 - smileThinGain * 1.05 - pressThinGain - labioThinBot))
        // Real lips thicken only modestly when pursed; more stretches "O" into a long triangle.
        Math.min(anatomical ? Math.min(1.1, 0.3 + 0.75 * widthMod) : 2.04, tissueScale * (1 + 0.66 * poutThickGain * shapeWeight + 0.09 * purse) *
            (1 - smileThinGain * 1.05 * shapeWeight - pressThinGain - labioThinBot))
      );
      const zBulgePinch = Math.min(0.16, puckerRollGain * 0.085);
      const lipCheekMarginTop = Math.max(6, mouthWidth * 0.10);
      const lipCheekMarginBot = Math.max(7, mouthWidth * 0.12);
      const lipCheekFeatherV = Math.max(7, mouthWidth * 0.10);
      const noseProtHalfW = mouthWidth * 0.34;
      const invNoseProtHalfW = 1 / Math.max(4, noseProtHalfW);
      const lipRollUpperGain =
        (0.056 * Math.min(1, speechOpenVal + laughStrength * 0.35) + 0.135 * puckerRollGain) *
        vol3DGain;
      const lipRollLowerGain =
        (0.074 * Math.min(1, speechOpenVal + laughStrength * 0.45) + 0.162 * puckerRollGain) *
        vol3DGain;
      const lipMentoShadowGain =
        (0.102 * Math.min(1, effectiveOpenness) + 0.128 * puckerRollGain) * vol3DGain;
      const lipRimBevelGain =
        Math.min(0.28, (0.105 + 0.128 * speechOpenVal + 0.098 * puckerRollGain) * vol3DGain);
      const lipWrapFalloffGain =
        0.062 * Math.min(1.32, speechOpenVal * 0.80 + puckerRollGain * 0.94) * vol3DGain;
      const hasMouthVolShading =
        speechOpenVal > 0.03 ||
        puckerRollGain > 0.06 ||
        laughStrength > 0.12 ||
        labioTuck > 0.12 ||
        pressFactor > 0.15;
      const cornerLaughMix = smoothstep(0.18, 0.55, laughStrength);
      const cornerDarkStart = 0.50 + 0.16 * cornerLaughMix;
      const cornerDarkDepth = 0.66 - 0.22 * cornerLaughMix;
      // 3D lip-thickness perspective asymmetry & zero-alloc inner mucosal wet-line reference colors (lips style only)
      const isLipsStyle = mouthStyle === 'lips';
      const perspThickAsym =
        isLipsStyle && perspEnabled && absSinYawFrame > 0.08
          ? Math.min(0.16, (absSinYawFrame - 0.08) * 0.28)
          : 0;
      const nearCornerSign = farSideSign > 0 ? -1 : farSideSign < 0 ? 1 : 0;
      const openMucosalVis =
        isLipsStyle && cavData !== null ? smoothstep(0.06, 0.24, effectiveOpenness) : 0;
      const mucosalBandTop =
        openMucosalVis > 0.001
          ? Math.max(1.15, Math.min(2.8, mouthWidth * 0.022)) * (0.65 + 0.35 * openMucosalVis)
          : 0;
      const mucosalBandBot =
        openMucosalVis > 0.001
          ? Math.max(1.65, Math.min(4.2, mouthWidth * 0.036)) *
            (0.62 + 0.38 * openMucosalVis) *
            (1 + 0.14 * Math.min(1, puckerRollGain))
          : 0;
      const topShadowSpan = isLipsStyle
        ? Math.max(5.8, Math.min(14.0, mouthWidth * 0.118)) *
          (0.62 + 0.38 * Math.min(1, effectiveOpenness * 1.35)) *
          (1 + 0.22 * purse + 0.15 * labioTuck)
        : 5.6;
      const invTopShadowSpan = 1 / topShadowSpan;
      const botShadowSpan = isLipsStyle
        ? Math.max(3.6, Math.min(7.8, mouthWidth * 0.058))
        : 2.8;
      const invBotShadowSpan = 1 / botShadowSpan;
      let lipInTopR = 142;
      let lipInTopG = 66;
      let lipInTopB = 72;
      let lipInBotR = 176;
      let lipInBotG = 82;
      let lipInBotB = 88;
      if (openMucosalVis > 0.001) {
        const refInTopV = sampleLipLut(lutRestInnerTop, piv01);
        const refInBotV = sampleLipLut(lutRestInnerBot, piv01);
        const refThickTop = sampleLipLut(lutRestThickTop, piv01);
        const refThickBot = sampleLipLut(lutRestThickBot, piv01);
        const refTopV = refInTopV - refThickTop * 0.28;
        const refBotV = refInBotV + refThickBot * 0.30;
        sampleCrispBicubicInto(
          sourcePixels,
          width,
          height,
          mouthCenterX + perspPivotU * cosT - refTopV * sinT,
          mouthCenterY + perspPivotU * sinT + refTopV * cosT,
          _rgbScratch,
          mouthAntiRingTol
        );
        lipInTopR = Math.min(220, Math.max(30, _rgbScratch[0] * 0.86 + 8));
        lipInTopG = Math.min(140, Math.max(12, _rgbScratch[1] * 0.62 + 2));
        lipInTopB = Math.min(145, Math.max(14, _rgbScratch[2] * 0.66 + 3));
        sampleCrispBicubicInto(
          sourcePixels,
          width,
          height,
          mouthCenterX + perspPivotU * cosT - refBotV * sinT,
          mouthCenterY + perspPivotU * sinT + refBotV * cosT,
          _rgbScratch,
          mouthAntiRingTol
        );
        lipInBotR = Math.min(238, Math.max(38, _rgbScratch[0] * 0.94 + 10));
        lipInBotG = Math.min(162, Math.max(16, _rgbScratch[1] * 0.68 + 3));
        lipInBotB = Math.min(166, Math.max(18, _rgbScratch[2] * 0.72 + 4));
      }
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

      const lip3dVal = lip3dStrength();
      for (let py = pyMin; py <= pyMax; py++) {
        const dy = py - localOriginY;
        const rowOffset = py * roiW;
        outImageU32.fill(0, rowOffset + pxMin, rowOffset + pxMax + 1);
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
            const archTopU01 = hasEdge ? sampleLipLut(lutEdgeTopU01, outU01) : outU01;
            upperArch = sampleLipLut(lutUpperArch, archTopU01);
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
                const archBotU01 = hasEdge ? sampleLipLut(lutEdgeBotU01, lowU01) : lowU01;
                lowerArch = sampleLipLut(lutLowerArch, archBotU01);
                restBotOut = sampleLipLut(lutRestInnerBot, lowU01);
                restThickBotOut = sampleLipLut(lutRestThickBot, lowU01);
                restOuterBotOut = restBotOut + restThickBotOut;
              } else {
                restBotOut = lowRight ? restBotEdgeR : restBotEdgeL;
                restOuterBotOut = restBotOut;
              }
            } else {
              const archBotU01 = hasEdge ? sampleLipLut(lutEdgeBotU01, outU01) : outU01;
              lowerArch = sampleLipLut(lutLowerArch, archBotU01);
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
            labioGate > 0.001 && hx < 0.90
              ? sampleBellLut(LUT_COS_BELL, hx / 0.90) * labioGate
              : 0;
          const labioTuckBotOffset = labioTuck * mouthWidth * 0.062 * labioTuckCenterW;
          const labioTuckTopOffset = labioTuck * mouthWidth * 0.026 * labioTuckCenterW;

          let edgeTopDv = 0;
          let edgeBotDv = 0;
          if (hasEdge) {
            if (hx < 1) {
              const outU01Edge = isRightSide ? piv01 + hx * omPiv01 : piv01 - hx * piv01;
              edgeTopDv = sampleLipLut(lutEdgeTopDv, outU01Edge);
              if (jawApertureShearU !== 0) {
                const shearCornerFade = hx > 0.68 ? 1 - smoothstep(0.68, 1.0, hx) : 1;
                const uLowFromPiv = u - jawApertureShearU * shearCornerFade - perspPivotU;
                const lowRight = uLowFromPiv >= 0;
                const lowDist = lowRight ? uLowFromPiv : -uLowFromPiv;
                const lowHx = lowDist * (lowRight ? invEffSpanR : invEffSpanL);
                if (lowHx < 1) {
                  const lowU01 = lowRight ? piv01 + lowHx * omPiv01 : piv01 - lowHx * piv01;
                  edgeBotDv = sampleLipLut(lutEdgeBotDv, lowU01);
                } else {
                  edgeBotDv = lowRight ? eaMrV : eaMlV;
                }
              } else {
                edgeBotDv = sampleLipLut(lutEdgeBotDv, outU01Edge);
              }
            } else {
              const dOut = sideDist - (isRightSide ? effSpanR : effSpanL);
              if (dOut < cornerOutFadeSpan) {
                const wOut = sampleBellLut(LUT_COS_BELL, dOut * invCornerOutFadeSpan);
                const cDv = (isRightSide ? eaMrV : eaMlV) * wOut;
                edgeTopDv = cDv;
                edgeBotDv = cDv;
              }
            }
          }

          let topEdge =
            restMidOut -
            (restMidOut - restTopOut) * restRimBlend -
            upLiftCenter * upperArch -
            labioTuckTopOffset -
            smileLiftUpper +
            edgeTopDv;
          let botEdge =
            restMidOut +
            (restBotOut - restMidOut) * restRimBlend +
            jawDropCenter * lowerArch -
            labioTuckBotOffset -
            smileLiftLower +
            edgeBotDv;
          if (hasEdge && botEdge < topEdge && lipArch > 0.02) {
            const midFlip = 0.5 * (topEdge + botEdge);
            topEdge = midFlip;
            botEdge = midFlip;
          }
          const sidePerspThickMul =
            perspThickAsym > 0 && hx < 1.15
              ? (isRightSide ? nearCornerSign > 0 : nearCornerSign < 0)
                ? 1 + perspThickAsym * (hx < 1 ? hx : 1)
                : 1 - perspThickAsym * 0.92 * (hx < 1 ? hx : 1)
              : 1;
          const defThickTop = restThickTopOut * thickScaleTop * sidePerspThickMul;
          const defThickBot = restThickBotOut * thickScaleBot * sidePerspThickMul;
          const outerTopEdge = topEdge - defThickTop;
          const outerBotEdge = botEdge + defThickBot;
          if (liveRingBins && hx <= 1) {
            liveRingBins.add(0.5 + (isRightSide ? 0.5 : -0.5) * hx, u, outerTopEdge, topEdge, botEdge, outerBotEdge);
          }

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
            jawDropSilhouette * effMandibleW -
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
            let cr = cavData[cIdx];
            let cg = cavData[cIdx + 1];
            let cb = cavData[cIdx + 2];
            // Warm bounce on bright enamel near either rim, not in deep shadow.
            if (isLipsStyle && cg > 90 && cb > 75) {
              const upper = Math.max(0, 1 - distTop * invTopShadowSpan);
              const lower = Math.max(0, 1 - distBot * invBotShadowSpan);
              const bounce = Math.min(1, (cg - 90) / 100) * 0.085;
              cr += ((lipInTopR - cr) * upper + (lipInBotR - cr) * lower) * bounce;
              cg += ((lipInTopG - cg) * upper + (lipInBotG - cg) * lower) * bounce;
              cb += ((lipInTopB - cb) * upper + (lipInBotB - cb) * lower) * bounce;
            }
            // Lateral buccal-corridor darkening near corners (upper corner sits deeper in shadow than lower)
            let cornerShadow = 1;
            if (!isFrontProfileRim && hx > cornerDarkStart) {
              const ct = (hx - cornerDarkStart) / (1 - cornerDarkStart);
              const ctClamp = ct > 1 ? 1 : ct;
              const upperCornerBias = distTop < distBot ? 1.12 : 0.94;
              cornerShadow = Math.max(0.18, 1 - cornerDarkDepth * upperCornerBias * ctClamp * (0.65 + 0.35 * ctClamp));
            }

            if (minEdgeDist >= featherPx) {
              // Inner oral cavity with 3D upper-lip cast overhang, O-tunnel depth, and inner mucosal wet-line rim
              let topShadow = 1;
              if (distTop < topShadowSpan) {
                const tTop = distTop * invTopShadowSpan;
                topShadow = isLipsStyle
                  ? 0.38 + 0.62 * tTop * (1.34 - 0.34 * tTop)
                  : 0.44 + 0.56 * tTop;
              }
              const botShadowBase = isLipsStyle
                ? 0.72 - (labioTuck > 0.05 ? Math.min(0.18, labioTuck * 0.22) : 0)
                : 0.78;
              const botShadow =
                distBot < botShadowSpan
                  ? botShadowBase + (1 - botShadowBase) * (distBot * invBotShadowSpan)
                  : 1;
              const oTunnelWall =
                roundNormVal > 0.25 && hx > 0.38
                  ? 1 - 0.26 * Math.min(1, roundNormVal) * ((hx - 0.38) / 0.62)
                  : 1;
              const cavShade = topShadow * botShadow * cornerShadow * oTunnelWall;
              let outR = cr * cavShade;
              let outG = cg * cavShade;
              let outB = cb * cavShade;

              // Layered inner mucosal rim / wet-line vestibule so open mouth shows lip thickness & depth
              if (openMucosalVis > 0.001 && !isFrontProfileRim) {
                const apertureGapScale = Math.min(
                  1,
                  (distTop + distBot) / (mucosalBandBot * 2.25)
                );
                if (distBot < mucosalBandBot && distBot < distTop && hx < 0.94) {
                  const mT = distBot / mucosalBandBot;
                  const omM = 1 - mT;
                  const cornerFade = hx > 0.56 ? 1 - smoothstep(0.56, 0.94, hx) : 1;
                  const isNearSide =
                    nearCornerSign === 0 ||
                    (isRightSide ? nearCornerSign > 0 : nearCornerSign < 0);
                  const perspRimFade = perspThickAsym > 0 && !isNearSide ? 0.72 : 1;
                  const mMix =
                    omM * omM * 0.70 * openMucosalVis * cornerFade * apertureGapScale * perspRimFade;
                  const rimTone = (0.76 + 0.24 * omM) * cornerShadow;
                  outR = outR * (1 - mMix) + (lipInBotR * rimTone + 10 * omM) * mMix;
                  outG = outG * (1 - mMix) + lipInBotG * rimTone * mMix;
                  outB = outB * (1 - mMix) + lipInBotB * rimTone * mMix;
                  // Subtle wet-line specular glint tracing the lower inner mucosal crest
                  if (mT > 0.14 && mT < 0.64 && hx < 0.78) {
                    const wetArch = sampleBellLut(LUT_SIN_BELL, (mT - 0.14) / 0.5);
                    const wetLightBias =
                      perspThickAsym > 0 ? (isNearSide ? 1.18 : 0.65) : 1;
                    const wetGlint =
                      wetArch *
                      (1 - hx / 0.78) *
                      openMucosalVis *
                      apertureGapScale *
                      wetLightBias *
                      (0.16 + 0.12 * Math.min(1, puckerRollGain)) *
                      vol3DGain;
                    outR += 34 * wetGlint;
                    outG += 22 * wetGlint;
                    outB += 22 * wetGlint;
                  }
                  // Subtle lower-lip-to-teeth wet contact meniscus when lips open across lower incisors
                  if (isLipsStyle && distBot < 2.1 && hx < 0.74 && effectiveOpenness > 0.14) {
                    const contactWet = (1 - distBot / 2.1) * (1 - hx / 0.74) * openMucosalVis * 0.11;
                    outR += 28 * contactWet;
                    outG += 20 * contactWet;
                    outB += 22 * contactWet;
                  }
                } else if (distTop < mucosalBandTop && distTop <= distBot && hx < 0.90) {
                  const mT = distTop / mucosalBandTop;
                  const omM = 1 - mT;
                  const cornerFade = hx > 0.52 ? 1 - smoothstep(0.52, 0.90, hx) : 1;
                  const mMix =
                    omM * omM * 0.50 * openMucosalVis * cornerFade * apertureGapScale;
                  const rimTone = (0.60 + 0.20 * omM) * cornerShadow;
                  outR = outR * (1 - mMix) + (lipInTopR * rimTone + 6 * omM) * mMix;
                  outG = outG * (1 - mMix) + lipInTopG * rimTone * mMix;
                  outB = outB * (1 - mMix) + lipInTopB * rimTone * mMix;
                }
                // Whisper-soft mucosal moisture highlight tucked at inner oral commissure corners
                if (hx > 0.78 && hx < 0.95 && distTop + distBot < mucosalBandBot * 2.1 && effectiveOpenness < 0.44) {
                  const cOpenFade = effectiveOpenness < 0.10 ? 0 : 1 - (effectiveOpenness - 0.10) / 0.34;
                  const cPos = 1 - Math.abs(hx - 0.87) / 0.09;
                  const cGap = 1 - Math.abs(distTop - distBot) / Math.max(1.2, distTop + distBot);
                  const cGlint = cPos * cGap * cOpenFade * openMucosalVis * 0.16;
                  if (cGlint > 0.002) {
                    outR += 110 * cGlint;
                    outG += 78 * cGlint;
                    outB += 82 * cGlint;
                  }
                }
              }

              out[idx] = outR > 255 ? 255 : outR;
              out[idx + 1] = outG > 255 ? 255 : outG;
              out[idx + 2] = outB > 255 ? 255 : outB;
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
          if (hasHeadPose && submentalDist >= headMeshSubmentalFadeSpan) {
            continue;
          }
          let chinProt01 = 0;
          if (chinProtAlpha) {
            const gxProt = roiX + px;
            const gyProt = roiY + py;
            if (gxProt >= 0 && gxProt < width && gyProt >= 0 && gyProt < height) {
              chinProt01 = sampleChinProtectMask01(
                chinProtAlpha,
                chinProtW,
                chinProtH,
                gxProt,
                gyProt,
                chinProtScaleX,
                chinProtScaleY
              );
              if (chinProt01 >= 0.996) {
                continue;
              }
            }
          }
          const submentalAlphaScale =
            hasHeadPose && submentalDist > 0
              ? Math.max(0, 1 - smoothstep(0, headMeshSubmentalFadeSpan, submentalDist))
              : 1;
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
                const tubercleBoost =
                  isLipsStyle && hx < 0.34 && ringT < 0.58
                    ? 0.036 *
                      (1 - hx / 0.34) *
                      sampleBellLut(LUT_SIN_BELL, ringT / 0.58) *
                      vol3DGain *
                      Math.min(1, effectiveOpenness * 1.4 + puckerRollGain * 0.6)
                    : 0;
                shade +=
                  (lipRollUpperGain + poutThickGain * 0.044 * vol3DGain) * crestU * (1 - hx * 0.45) +
                  tubercleBoost;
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

            if (labioGate > 0.001 && hx < 0.88 && ringT < 0.58) {
              shade -= 0.18 * labioTuck * labioGate * (1 - ringT / 0.58) * (1 - hx * 0.36);
            } else if (hasMouthVolShading) {
              if ((jawDropCenter > 2.0 || puckerRollGain > 0.20) && lipArch > 0.04 && ringT < 0.30) {
                shade -= (0.14 + 0.06 * Math.min(1, jawDropCenter * 0.1)) * vol3DGain * (1 - ringT / 0.30);
              } else if (lipRollLowerGain > 0.008 && hx < 0.90) {
                const puckerRoll = sampleBellLut(LUT_SIN_BELL, ringT);
                const wetSheen =
                  puckerRollGain > 0.26 && hx < 0.40
                    ? 0.042 * (1 - hx / 0.40) * vol3DGain
                    : 0;
                const eversionCatch =
                  isLipsStyle && effectiveOpenness > 0.10 && hx < 0.56 && ringT > 0.26 && ringT < 0.86
                    ? 0.048 *
                      Math.min(1, effectiveOpenness * 1.25) *
                      (1 - hx / 0.56) *
                      sampleBellLut(LUT_SIN_BELL, (ringT - 0.26) / 0.60) *
                      vol3DGain
                    : 0;
                shade +=
                  (lipRollLowerGain + poutThickGain * 0.052 * vol3DGain) * puckerRoll * (1 - hx * 0.45) +
                  wetSheen * puckerRoll +
                  eversionCatch;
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
                shade -=
                  0.055 *
                  Math.min(1, effectiveOpenness) *
                  subShadeFade *
                  effMandibleW *
                  submentalClothGuard *
                  submentalAlphaScale;
              }
            }
          }

          // Subtle commissure corner pocket AO, O-pucker radial corner gather, and bilabial B/P/M seal line
          if ((effectiveOpenness > 0.12 || laughStrength > 0.25) && hx > 0.78 && hx < 1.18 && absV < mouthWidth * 0.20) {
            const cornerFalloff = 1 - Math.abs(hx - 0.98) / 0.20;
            const vFalloff = 1 - absV / (mouthWidth * 0.20);
            const cornerDimAmt = Math.max(Math.min(1, effectiveOpenness * 1.12), laughStrength * 0.72);
            shade -=
              0.145 *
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
          let cheekColorGuard = submentalDist > 0 ? submentalClothGuard * submentalAlphaScale : 1;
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

          let finalSrcU = srcU - cheekDispU * cheekColorGuard;
          let finalSrcV = srcV - cheekDispV * cheekColorGuard;
          shade += cheekShade * cheekColorGuard;

          // Speech-driven micro-creases: skin only (never on the vermilion lip
          // band or inside the oral aperture), guarded against clothing edges.
          if (hasSpeechCreases && cheekColorGuard > 0.001) {
            const insideLipBand =
              hx < 1.05 && v > outerTopEdge - 1 && v < outerBotEdge + 1;
            if (!insideLipBand) {
              const invMouthW = 1 / Math.max(1, mouthWidth);
              const sideSign = u >= 0 ? 1 : -1;
              shade += samplePerioralCreaseShade(
                absU * invMouthW,
                v * invMouthW,
                creaseNasoDrive + (sideSign < 0 ? microNasoDriveL : microNasoDriveR) * 2.2,
                creaseCornerDrive + (sideSign < 0 ? microDimpleL : microDimpleR) * 0.8,
                creaseMalarDrive + (sideSign < 0 ? microCheekL : microCheekR) * 0.5,
                cheekColorGuard
              );
            }
          }

          if (chinProt01 > 0.002) {
            const keepW = 1 - chinProt01;
            finalSrcU = u + (finalSrcU - u) * keepW;
            finalSrcV = v + (finalSrcV - v) * keepW;
            shade = 1 + (shade - 1) * keepW;
          }

          // Dynamic lip relief: seam shade, darker upper lip, soft lower-lip
          // highlight and under-lip shadow. Fades to zero at rest and corners.
          const lip3d = lip3dVal;
          if (lip3d > 0 && hx < 1) {
            const active = Math.min(1, Math.max(effectiveOpenness * 3, roundness * 1.8));
            const k3d = lip3d * active * (1 - hx * hx) * (1 - chinProt01);
            const upH = topEdge - outerTopEdge;
            const lowH = outerBotEdge - botEdge;
            if (k3d > 0.002) {
              if (upH > 0.5 && v >= outerTopEdge && v <= topEdge) {
                const t = (topEdge - v) / upH;
                shade -= k3d * (0.085 * Math.sin(Math.PI * t) + (t < 0.32 ? 0.115 * (1 - t / 0.32) * (0.4 + 0.6 * hx) : 0));
              } else if (lowH > 0.5 && v >= botEdge && v <= outerBotEdge) {
                const t = (v - botEdge) / lowH;
                const g = (t - 0.48) / 0.24;
                shade += k3d * 0.125 * (1 + 0.45 * roundness) * Math.exp(-g * g);
              } else if (lowH > 0.5 && v > outerBotEdge && v < outerBotEdge + lowH * 0.75) {
                const t = (v - outerBotEdge) / (lowH * 0.75);
                shade -= k3d * 0.105 * Math.sin(Math.PI * t);
              }
            }
          }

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

      // Export exact transformed live lip-edge curves & 8 draggable anchors (zero heap allocations)
      const cnv = ctx.canvas;
      if (cnv && cnv.width > 0 && cnv.height > 0) {
        const m = ctx.getTransform();
        const invCw = 1000 / cnv.width;
        const invCh = 1000 / cnv.height;
        const live = _liveMouthEdgeContour;
        live.active = true;
        live.targetCanvas = cnv;
        live.mouthWidthSrcPx = mouthWidth;
        live.piv01 = piv01;
        live.effSpanL = effSpanL;
        live.effSpanR = effSpanR;
        live.cosT = cosT;
        live.sinT = sinT;
        live.matA = m.a;
        live.matB = m.b;
        live.matC = m.c;
        live.matD = m.d;
        live.canvasWidth = cnv.width;
        live.canvasHeight = cnv.height;

        const evalTopUV = (u01: number): void => {
          const isR = u01 >= piv01;
          const hxv = isR
            ? (u01 - piv01) / Math.max(1e-5, omPiv01)
            : (piv01 - u01) / Math.max(1e-5, piv01);
          const u = perspPivotU + (isR ? hxv * effSpanR : -hxv * effSpanL);
          const sDist = isR ? hxv * effSpanR : hxv * effSpanL;
          const aU01 = hasEdge ? sampleLipLut(lutEdgeTopU01, u01) : u01;
          const uA = hxv < 1 ? sampleLipLut(lutUpperArch, aU01) : 0;
          const bU01 = hasEdge ? sampleLipLut(lutEdgeBotU01, u01) : u01;
          const lA = hxv < 1 ? sampleLipLut(lutLowerArch, bU01) : 0;
          const rT = hxv < 1 ? sampleLipLut(lutRestInnerTop, u01) : (u < 0 ? restTopEdgeL : restTopEdgeR);
          const rB = hxv < 1 ? sampleLipLut(lutRestInnerBot, u01) : (u < 0 ? restBotEdgeL : restBotEdgeR);
          const rM = 0.5 * (rT + rB);
          const jxV = (u < 0 ? -u : u) * invJawHalfW;
          let jA = jxV >= 1 ? 0 : sampleLipLut(LUT_JAW_ARCH, jxV);
          let fClamp = 1;
          if (sideProfileMix > 0.002 && farSideSign !== 0) {
            const fOut = (u - frontSilhouetteU) * farSideSign;
            if (fOut > 0) {
              const fT = fOut * invFrontAirFadeSpan;
              fClamp = fT >= 1 ? 0 : 1 - fT * fT * (3 - 2 * fT) * sideProfileMix;
              jA *= fClamp;
            }
          }
          const cPinW = Math.max(
            jA,
            sampleBellLut(LUT_COS_BELL, Math.min(1, sDist / Math.max(8, effectiveHalfW * 1.25))) * fClamp
          );
          const cLift = isR ? cornerLiftR : cornerLiftL;
          const la = uA > lA ? uA : lA;
          const smU = cLift > 0 ? cLift * (1 - uA) * cPinW : cLift * (1 - la) * cPinW;
          const lbW = labioGate > 0.001 && hxv < 0.90 ? sampleBellLut(LUT_COS_BELL, hxv / 0.90) * labioGate : 0;
          const eDv = hasEdge ? sampleLipLut(lutEdgeTopDv, u01) : 0;
          let topV = rM - (rM - rT) * restRimBlend - upLiftCenter * uA - labioTuck * mouthWidth * 0.026 * lbW - smU + eDv;
          if (hasEdge && la > 0.02) {
            const smL = cLift > 0 ? cLift * (1 - lA) * cPinW : cLift * (1 - la) * cPinW;
            const eBDv = sampleLipLut(lutEdgeBotDv, u01);
            const botV = rM + (rB - rM) * restRimBlend + jawDropCenter * lA - labioTuck * mouthWidth * 0.062 * lbW - smL + eBDv;
            if (botV < topV) topV = 0.5 * (topV + botV);
          }
          _evalUVScratch.u = u;
          _evalUVScratch.v = topV;
        };

        const evalBotUV = (u01: number): void => {
          const isR = u01 >= piv01;
          const hxv = isR
            ? (u01 - piv01) / Math.max(1e-5, omPiv01)
            : (piv01 - u01) / Math.max(1e-5, piv01);
          const shearFade = hxv > 0.68 ? 1 - smoothstep(0.68, 1.0, hxv) : 1;
          const u = perspPivotU + (isR ? hxv * effSpanR : -hxv * effSpanL) + jawApertureShearU * shearFade;
          const sDist = isR ? hxv * effSpanR : hxv * effSpanL;
          const aU01 = hasEdge ? sampleLipLut(lutEdgeTopU01, u01) : u01;
          const uA = hxv < 1 ? sampleLipLut(lutUpperArch, aU01) : 0;
          const bU01 = hasEdge ? sampleLipLut(lutEdgeBotU01, u01) : u01;
          const lA = hxv < 1 ? sampleLipLut(lutLowerArch, bU01) : 0;
          const rT = hxv < 1 ? sampleLipLut(lutRestInnerTop, u01) : (u < 0 ? restTopEdgeL : restTopEdgeR);
          const rB = hxv < 1 ? sampleLipLut(lutRestInnerBot, u01) : (u < 0 ? restBotEdgeL : restBotEdgeR);
          const rM = 0.5 * (rT + rB);
          const jxV = (u < 0 ? -u : u) * invJawHalfW;
          let jA = jxV >= 1 ? 0 : sampleLipLut(LUT_JAW_ARCH, jxV);
          let fClamp = 1;
          if (sideProfileMix > 0.002 && farSideSign !== 0) {
            const fOut = (u - frontSilhouetteU) * farSideSign;
            if (fOut > 0) {
              const fT = fOut * invFrontAirFadeSpan;
              fClamp = fT >= 1 ? 0 : 1 - fT * fT * (3 - 2 * fT) * sideProfileMix;
              jA *= fClamp;
            }
          }
          const cPinW = Math.max(
            jA,
            sampleBellLut(LUT_COS_BELL, Math.min(1, sDist / Math.max(8, effectiveHalfW * 1.25))) * fClamp
          );
          const cLift = isR ? cornerLiftR : cornerLiftL;
          const la = uA > lA ? uA : lA;
          const smL = cLift > 0 ? cLift * (1 - lA) * cPinW : cLift * (1 - la) * cPinW;
          const lbW = labioGate > 0.001 && hxv < 0.90 ? sampleBellLut(LUT_COS_BELL, hxv / 0.90) * labioGate : 0;
          const eBDv = hasEdge ? sampleLipLut(lutEdgeBotDv, u01) : 0;
          let botV = rM + (rB - rM) * restRimBlend + jawDropCenter * lA - labioTuck * mouthWidth * 0.062 * lbW - smL + eBDv;
          if (hasEdge && la > 0.02) {
            const smU = cLift > 0 ? cLift * (1 - uA) * cPinW : cLift * (1 - la) * cPinW;
            const eDv = sampleLipLut(lutEdgeTopDv, u01);
            const topV = rM - (rM - rT) * restRimBlend - upLiftCenter * uA - labioTuck * mouthWidth * 0.026 * lbW - smU + eDv;
            if (botV < topV) botV = 0.5 * (topV + botV);
          }
          _evalUVScratch.u = u;
          _evalUVScratch.v = botV;
        };

        for (let k = 0; k < MOUTH_EDGE_CURVE_SAMPLES; k++) {
          const t01 = k / (MOUTH_EDGE_CURVE_SAMPLES - 1);
          evalTopUV(t01);
          recordCanvasNormPt(_evalUVScratch.u, _evalUVScratch.v, m.a, m.b, m.c, m.d, m.e, m.f, invCw, invCh, cosT, sinT, mouthCenterX, mouthCenterY, live.upperCurveNormX, live.upperCurveNormY, k);
          evalBotUV(t01);
          recordCanvasNormPt(_evalUVScratch.u, _evalUVScratch.v, m.a, m.b, m.c, m.d, m.e, m.f, invCw, invCh, cosT, sinT, mouthCenterX, mouthCenterY, live.lowerCurveNormX, live.lowerCurveNormY, k);
        }

        // 8 canonical handles: 0:ml, 1:ulL, 2:ul, 3:ulR, 4:mr, 5:llR, 6:ll, 7:llL
        evalTopUV(0);
        const mlTu = _evalUVScratch.u, mlTv = _evalUVScratch.v;
        evalBotUV(0);
        recordCanvasNormPt(0.5 * (mlTu + _evalUVScratch.u), 0.5 * (mlTv + _evalUVScratch.v), m.a, m.b, m.c, m.d, m.e, m.f, invCw, invCh, cosT, sinT, mouthCenterX, mouthCenterY, live.anchorNormX, live.anchorNormY, 0);

        evalTopUV(edgeTopX1);
        recordCanvasNormPt(_evalUVScratch.u, _evalUVScratch.v, m.a, m.b, m.c, m.d, m.e, m.f, invCw, invCh, cosT, sinT, mouthCenterX, mouthCenterY, live.anchorNormX, live.anchorNormY, 1);

        evalTopUV(edgeTopX2);
        recordCanvasNormPt(_evalUVScratch.u, _evalUVScratch.v, m.a, m.b, m.c, m.d, m.e, m.f, invCw, invCh, cosT, sinT, mouthCenterX, mouthCenterY, live.anchorNormX, live.anchorNormY, 2);

        evalTopUV(edgeTopX3);
        recordCanvasNormPt(_evalUVScratch.u, _evalUVScratch.v, m.a, m.b, m.c, m.d, m.e, m.f, invCw, invCh, cosT, sinT, mouthCenterX, mouthCenterY, live.anchorNormX, live.anchorNormY, 3);

        evalTopUV(1);
        const mrTu = _evalUVScratch.u, mrTv = _evalUVScratch.v;
        evalBotUV(1);
        recordCanvasNormPt(0.5 * (mrTu + _evalUVScratch.u), 0.5 * (mrTv + _evalUVScratch.v), m.a, m.b, m.c, m.d, m.e, m.f, invCw, invCh, cosT, sinT, mouthCenterX, mouthCenterY, live.anchorNormX, live.anchorNormY, 4);

        evalBotUV(edgeBotX3);
        recordCanvasNormPt(_evalUVScratch.u, _evalUVScratch.v, m.a, m.b, m.c, m.d, m.e, m.f, invCw, invCh, cosT, sinT, mouthCenterX, mouthCenterY, live.anchorNormX, live.anchorNormY, 5);

        evalBotUV(edgeBotX2);
        recordCanvasNormPt(_evalUVScratch.u, _evalUVScratch.v, m.a, m.b, m.c, m.d, m.e, m.f, invCw, invCh, cosT, sinT, mouthCenterX, mouthCenterY, live.anchorNormX, live.anchorNormY, 6);

        evalBotUV(edgeBotX1);
        recordCanvasNormPt(_evalUVScratch.u, _evalUVScratch.v, m.a, m.b, m.c, m.d, m.e, m.f, invCw, invCh, cosT, sinT, mouthCenterX, mouthCenterY, live.anchorNormX, live.anchorNormY, 7);
      }
    }
  }

  if (!shouldDeform) {
    const cnv = ctx.canvas;
    if (cnv && cnv.width > 0 && cnv.height > 0) {
      const m = ctx.getTransform();
      const invCw = 1000 / cnv.width;
      const invCh = 1000 / cnv.height;
      const live = _liveMouthEdgeContour;
      live.active = true;
      live.targetCanvas = cnv;
      live.mouthWidthSrcPx = mouthWidth;
      live.piv01 = 0.5;
      live.effSpanL = halfW;
      live.effSpanR = halfW;
      live.cosT = cosT;
      live.sinT = sinT;
      live.matA = m.a;
      live.matB = m.b;
      live.matC = m.c;
      live.matD = m.d;
      live.canvasWidth = cnv.width;
      live.canvasHeight = cnv.height;

      const uLeft = cg.uLeft;
      const localSpan = cg.localSpan;
      for (let k = 0; k < MOUTH_EDGE_CURVE_SAMPLES; k++) {
        const u01 = k / (MOUTH_EDGE_CURVE_SAMPLES - 1);
        const u = uLeft + u01 * localSpan;
        const tv = sampleLipLut(lutRestInnerTop, u01);
        const bv = sampleLipLut(lutRestInnerBot, u01);
        recordCanvasNormPt(u, tv, m.a, m.b, m.c, m.d, m.e, m.f, invCw, invCh, cosT, sinT, mouthCenterX, mouthCenterY, live.upperCurveNormX, live.upperCurveNormY, k);
        recordCanvasNormPt(u, bv, m.a, m.b, m.c, m.d, m.e, m.f, invCw, invCh, cosT, sinT, mouthCenterX, mouthCenterY, live.lowerCurveNormX, live.lowerCurveNormY, k);
      }
      const restCols = [0, 0.25, 0.5, 0.75, 1];
      recordCanvasNormPt(uLeft, 0.5 * (lutRestInnerTop[0] + lutRestInnerBot[0]), m.a, m.b, m.c, m.d, m.e, m.f, invCw, invCh, cosT, sinT, mouthCenterX, mouthCenterY, live.anchorNormX, live.anchorNormY, 0);
      for (let idxA = 1; idxA <= 3; idxA++) {
        const u01 = restCols[idxA];
        const u = uLeft + u01 * localSpan;
        recordCanvasNormPt(u, sampleLipLut(lutRestInnerTop, u01), m.a, m.b, m.c, m.d, m.e, m.f, invCw, invCh, cosT, sinT, mouthCenterX, mouthCenterY, live.anchorNormX, live.anchorNormY, idxA);
      }
      recordCanvasNormPt(cg.uRight, 0.5 * (lutRestInnerTop[LIP_LUT_N] + lutRestInnerBot[LIP_LUT_N]), m.a, m.b, m.c, m.d, m.e, m.f, invCw, invCh, cosT, sinT, mouthCenterX, mouthCenterY, live.anchorNormX, live.anchorNormY, 4);
      recordCanvasNormPt(uLeft + 0.75 * localSpan, sampleLipLut(lutRestInnerBot, 0.75), m.a, m.b, m.c, m.d, m.e, m.f, invCw, invCh, cosT, sinT, mouthCenterX, mouthCenterY, live.anchorNormX, live.anchorNormY, 5);
      recordCanvasNormPt(uLeft + 0.5 * localSpan, sampleLipLut(lutRestInnerBot, 0.5), m.a, m.b, m.c, m.d, m.e, m.f, invCw, invCh, cosT, sinT, mouthCenterX, mouthCenterY, live.anchorNormX, live.anchorNormY, 6);
      recordCanvasNormPt(uLeft + 0.25 * localSpan, sampleLipLut(lutRestInnerBot, 0.25), m.a, m.b, m.c, m.d, m.e, m.f, invCw, invCh, cosT, sinT, mouthCenterX, mouthCenterY, live.anchorNormX, live.anchorNormY, 7);
      if (showMeshDeformOverlay) {
        const rings = liveRingBins?.toRings() ?? buildLipRings(uLeft, uLeft + localSpan, lutRestInnerTop, lutRestInnerBot, lutRestTop, lutRestBot);
        drawLipRings(ctx, rings, mouthCenterX, mouthCenterY, cosT, sinT);
      }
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

  return { eyeSpan };
}
