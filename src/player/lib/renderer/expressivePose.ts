import { getEmotionLipProfile, NEUTRAL_LIP_PROFILE } from '../../../core/emotionLipProfiles';
// Expressive oral-pose resolution: idle/emotion laugh & pucker blend,
// per-viseme fine-tuning, then the mouth temporal predictor.
// Moved verbatim from renderLipSyncFrame; behaviour unchanged.

import {
  getActiveSpeechPhonemeEdgeState,
  getPreviewPhonemeEdgeAnchors,
  isPreviewPhonemeEdgeActive,
} from '../phoneme/customLibrary';
import { smoothstep } from './math';
import { stepMouthTemporalPredictor } from './mouth';
import type { AvatarExpression, BigLaughConfig, MouthExpressiveConfig, OPuckerConfig, TongueShapeConfig, VisemeEdgeAnchors, VisemeTuningEntry } from '../../../core/types';

export interface WeightedEdgeViseme {
  weight: number;
  edgeAnchors: VisemeEdgeAnchors | null;
}

const _visemeEdgeOffsets = new Float32Array(16);
const _activeEdgeVisemes: WeightedEdgeViseme[] = Array.from({ length: 12 }, () => ({
  weight: 0,
  edgeAnchors: null,
}));
let _activeEdgeVisemeCount = 0;
let _hasExtraEdgeInFrame = false;
// One-pole smoothing slot for the emotion mouth-shape weight (tau ~90ms) so
// expression onsets/offsets and speech-activity changes cannot pop the mouth.
let _wEmoSmooth = 0;
let _wEmoSmoothTimeSec = -1;
let _lipProfileTime = 0;
const _lipProfile = { ...NEUTRAL_LIP_PROFILE };

function accumulateRawEdgeOffsets(w: number, ea: VisemeEdgeAnchors | undefined): void {
  if (w <= 0.0005 || !ea) return;
  if (_activeEdgeVisemeCount < _activeEdgeVisemes.length) {
    const slot = _activeEdgeVisemes[_activeEdgeVisemeCount++];
    slot.weight = w;
    slot.edgeAnchors = ea;
    if (ea.extraPoints && ea.extraPoints.length > 0) {
      _hasExtraEdgeInFrame = true;
    }
  }
  if (ea.ml) {
    _visemeEdgeOffsets[0] += ea.ml.du * w;
    _visemeEdgeOffsets[1] += ea.ml.dv * w;
  }
  if (ea.ulL) {
    _visemeEdgeOffsets[2] += ea.ulL.du * w;
    _visemeEdgeOffsets[3] += ea.ulL.dv * w;
  }
  if (ea.ul) {
    _visemeEdgeOffsets[4] += ea.ul.du * w;
    _visemeEdgeOffsets[5] += ea.ul.dv * w;
  }
  if (ea.ulR) {
    _visemeEdgeOffsets[6] += ea.ulR.du * w;
    _visemeEdgeOffsets[7] += ea.ulR.dv * w;
  }
  if (ea.mr) {
    _visemeEdgeOffsets[8] += ea.mr.du * w;
    _visemeEdgeOffsets[9] += ea.mr.dv * w;
  }
  if (ea.llR) {
    _visemeEdgeOffsets[10] += ea.llR.du * w;
    _visemeEdgeOffsets[11] += ea.llR.dv * w;
  }
  if (ea.ll) {
    _visemeEdgeOffsets[12] += ea.ll.du * w;
    _visemeEdgeOffsets[13] += ea.ll.dv * w;
  }
  if (ea.llL) {
    _visemeEdgeOffsets[14] += ea.llL.du * w;
    _visemeEdgeOffsets[15] += ea.llL.dv * w;
  }
}

function accumulateEdgeOffsets(w: number, entry: VisemeTuningEntry | undefined, scale: number): void {
  if (w <= 0.0005 || !entry?.edgeAnchors) return;
  accumulateRawEdgeOffsets(w * scale, entry.edgeAnchors);
}

export interface ExpressiveOralPoseContext {
  outCtx: CanvasRenderingContext2D;
  rawOpenness: number;
  rawSpread: number;
  rawRoundness: number;
  rawTongueLift: number;
  rawTongueCurl: number;
  rawTongueBlade: number;
  rawTongueProtrusion: number;
  rawLipPress: number;
  rawLabiodental: number;
  speechRate: number;
  timeSec: number;
  isLive: boolean;
  expression: AvatarExpression;
  mouthResponse: number;
  mouthDamping: number;
  isPrecomputedTimeline: boolean;
  temporalFilterApplied: boolean;
  editingAnchors: boolean;
  previewSpeakingDeform: boolean;
  effEmotionIntensity: number;
  effIsLive: boolean;
  expressiveCfg: MouthExpressiveConfig;
  tongueCfg: TongueShapeConfig;
}

export interface ExpressiveOralPoseResult {
  hasManualOralPose: boolean;
  suppressMotion: boolean;
  openness: number;
  spread: number;
  roundness: number;
  widthScale: number;
  lipPress: number;
  labiodental: number;
  tongueLift: number;
  tongueCurl: number;
  tongueBlade: number;
  tongueProtrusion: number;
  hfCrispness: number;
  edgeOffsets: Float32Array;
  hasEdgeAnchors: boolean;
  activeEdgeVisemes: WeightedEdgeViseme[];
  activeEdgeVisemeCount: number;
  hasExtraEdgeAnchors: boolean;
}

/**
 * Unsaturated O-pucker geometry factors, normalised so the shipped defaults
 * (pinch 1.35 / ring 1.35) reproduce the previous geometry exactly while the
 * full slider ranges stay visibly effective. Previously pinch was capped at
 * 1.22, ring aspect saturated near 0.55 and the anatomical width floor masked
 * both, so dragging those sliders past the default changed nothing.
 */
export function oPuckerFactors(cfg: OPuckerConfig): {
  pinchWidthScale: number;
  ringAspectScale: number;
  protrusionGain: number;
  teethHide: number;
} {
  const pinch = Number.isFinite(cfg.pinchStrength) ? cfg.pinchStrength : 1.35;
  const ring = Number.isFinite(cfg.ringRoundness) ? cfg.ringRoundness : 1.35;
  const protrusion = Number.isFinite(cfg.lipProtrusion) ? cfg.lipProtrusion : 1.3;
  const teeth = Number.isFinite(cfg.teethRecession) ? cfg.teethRecession : 0.78;
  return {
    pinchWidthScale: Math.max(0.78, Math.min(1.22, 1 - 0.22 * (pinch - 1.35))),
    ringAspectScale: Math.max(0.68, Math.min(1.28, 0.55 + ring / 3)),
    protrusionGain: Math.max(0, Math.min(2.2, protrusion)),
    teethHide: Math.max(0, Math.min(1, teeth)),
  };
}

/**
 * Big-laugh slider gains with soft knees instead of the old hard caps
 * (width/corner min(1.6), teeth min(1.5), cheek drive caps), which made
 * the top of every 大笑 slider a dead zone. Below each knee — including
 * all defaults (1.35/1.35/1.30/1.25) — the gain is the raw slider value,
 * so default geometry is unchanged; above the knee it keeps rising at a
 * reduced slope, monotonic across the whole range.
 */
function softKneeGain(value: number, knee: number, slope: number): number {
  return value <= knee ? value : knee + slope * (value - knee);
}

export function bigLaughFactors(cfg: BigLaughConfig): {
  widthGain: number;
  cornerGain: number;
  teethGain: number;
  cheekGain: number;
} {
  const width = Number.isFinite(cfg.widthBoost) ? cfg.widthBoost : 1.35;
  const corner = Number.isFinite(cfg.cornerLift) ? cfg.cornerLift : 1.35;
  const teeth = Number.isFinite(cfg.upperTeethReveal) ? cfg.upperTeethReveal : 1.3;
  const cheek = Number.isFinite(cfg.cheekLift) ? cfg.cheekLift : 1.25;
  return {
    widthGain: softKneeGain(width, 1.6, 0.45),
    cornerGain: softKneeGain(corner, 1.6, 0.45),
    teethGain: softKneeGain(teeth, 1.5, 0.5),
    cheekGain: softKneeGain(cheek, 1.25, 0.6),
  };
}

/**
 * Soft cap for the emotion/idle laugh bias: identical up to the old hard
 * cap 1.05 (default 情绪联动 0.70 joy bias ≈0.58), then keeps rising so
 * coupling 1.27–1.50 is no longer a dead zone.
 */
export function laughBiasSoftCap(bias: number): number {
  return bias <= 1.05 ? bias : 1.05 + 0.35 * (bias - 1.05);
}

/** Scale speaking roundness (o/u/ü) by the user 圆拢敏感度; default 1 = unchanged. */
export function applyRoundSensitivity(rawRoundness: number, sensitivity: number | undefined): number {
  const sens = Number.isFinite(sensitivity) ? Math.max(0, Math.min(2.5, sensitivity as number)) : 1;
  return Math.max(0, Math.min(1.25, rawRoundness * sens));
}

/** Resolve the adjusted, temporally-predicted oral pose for one frame. */
export function resolveExpressiveOralPose(frame: ExpressiveOralPoseContext): ExpressiveOralPoseResult {
  const { outCtx, rawOpenness, rawSpread, rawRoundness, rawTongueLift, rawTongueCurl, rawTongueBlade, rawTongueProtrusion, rawLipPress, rawLabiodental, speechRate, timeSec, isLive, expression, mouthResponse, mouthDamping, isPrecomputedTimeline, temporalFilterApplied, editingAnchors, previewSpeakingDeform, effEmotionIntensity, effIsLive, expressiveCfg, tongueCfg } = frame;
  // Expressive idle + emotion-coupled Big Laugh & O-Pucker blend + per-viseme fine-tuning (zero allocations)
  let adjRawOpen = rawOpenness;
  let adjRawSpread = rawSpread;
  let adjRawRound = applyRoundSensitivity(rawRoundness, expressiveCfg.oPucker.roundSensitivity);
  // Speaking O-pucker emphasis: a phonetically rounded target (o/u/ü/w/ao/ou)
  // must read as an obvious pucker, not a mild gather. Nonlinear lift after
  // the user 圆拢敏感度 (sensitivity 0 still disables it), gated off during
  // bilabial/labiodental seals; corners pull in with it.
  {
    const puckerGate = (1 - smoothstep(0.30, 0.60, rawLipPress)) * (1 - smoothstep(0.30, 0.60, rawLabiodental));
    const lift = smoothstep(0.40, 0.85, adjRawRound) * 0.17 * Math.max(0, 1 - adjRawRound / 1.25) * puckerGate;
    adjRawRound += lift;
    adjRawSpread -= lift * 0.85;
  }
  let adjRawLipPress = rawLipPress;
  let adjRawLabiodental = rawLabiodental;
  let adjRawTongueLift = rawTongueLift;
  let adjRawTongueCurl = rawTongueCurl;
  let adjRawTongueBlade = rawTongueBlade;
  let adjRawTongueProtrusion = rawTongueProtrusion;
  let effWidthScale = 1.0;
  _visemeEdgeOffsets.fill(0);
  _activeEdgeVisemeCount = 0;
  _hasExtraEdgeInFrame = false;
  let hasEdgeOffsets = false;
  const hasManualOralPose =
    !isLive &&
    (rawOpenness > 0.005 ||
      Math.abs(rawSpread) > 0.005 ||
      rawRoundness > 0.005 ||
      rawLipPress > 0.005 ||
      rawLabiodental > 0.005 ||
      rawTongueLift > 0.10 ||
      Math.abs(rawTongueCurl) > 0.05 ||
      rawTongueBlade > 0.05 ||
      rawTongueProtrusion > 0.05);
  const previewPhonemeActive = !isLive && isPreviewPhonemeEdgeActive();
  const previewPhonemeEdge = previewPhonemeActive ? getPreviewPhonemeEdgeAnchors() : null;
  const isNeutral = !expression || expression === 'neutral';
  const rawEmoShape = expressiveCfg.emotionMouthShapes?.[expression];
  // Never let a background expression mouth shape contaminate pure manual viseme/phoneme preview in OralDebugStudio
  const activeEmoShape =
    rawEmoShape?.enabled && !hasManualOralPose && !previewPhonemeActive && !editingAnchors
      ? rawEmoShape
      : undefined;
  const emoShapeStrength = activeEmoShape
    ? Math.max(0, Math.min(1, activeEmoShape.strength)) * Math.max(0, Math.min(1.15, effEmotionIntensity))
    : 0;
  const emoAutoSuppress = Math.max(0, 1 - Math.min(1, emoShapeStrength));

  if (!editingAnchors || isLive || hasManualOralPose || previewPhonemeActive) {
    if (isNeutral && !activeEmoShape) {
      const openFade = 1 - Math.min(1, adjRawOpen * 1.85);
      const roundFade = 1 - Math.min(0.95, adjRawRound * 1.1);
      const pressFade = 1 - Math.min(1, rawLipPress * 1.4);
      const gentleSmile = 0.165 * openFade * roundFade * pressFade;
      if (gentleSmile > 0.005) {
        adjRawSpread = Math.max(adjRawSpread, gentleSmile);
      }
    }

    const emoIntScale = Math.max(0.18, Math.min(1.25, effEmotionIntensity * 1.15));
    const laughEmoCoup = expressiveCfg.bigLaugh.emotionCoupling * emoAutoSuppress;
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

    const puckerEmoCoup = expressiveCfg.oPucker.emotionCoupling * emoAutoSuppress;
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

    // Speech activity gates the emotion laugh/pucker biases too (previously
    // only the custom emotion mouth shape honoured speechBlend, so a laugh /
    // pucker expression could pry open or round a bilabial closure mid-word).
    const speechActivity = isLive
      ? Math.max(
          smoothstep(0.04, 0.20, rawOpenness),
          smoothstep(0.18, 0.50, Math.abs(rawSpread)),
          smoothstep(0.18, 0.50, rawRoundness),
          smoothstep(0.20, 0.55, rawLipPress),
          smoothstep(0.20, 0.55, rawLabiodental)
        )
      : 0;
    const speechBiasDamp = isLive ? 1 - speechActivity * 0.78 : 1;
    // Hard bilabial guard: above lipPress 0.45 no emotion opening at all, and
    // spread/roundness floors fade out fully by 0.8 so M/B/P seals stay shut.
    const bilabialFloorGuard = 1 - smoothstep(0.45, 0.8, rawLipPress);

    const idleLaugh = expressiveCfg.bigLaugh.idleAmount;
    const idlePucker = expressiveCfg.oPucker.idleAmount;
    const laughBias = laughBiasSoftCap(Math.max(idleLaugh, emoLaugh)) * speechBiasDamp;
    const puckerBias = Math.min(1.05, Math.max(idlePucker, emoPucker)) * speechBiasDamp;

    const puckerBlend =
      puckerBias > 0.02
        ? smoothstep(-0.14, 0.14, puckerBias - laughBias * 0.9)
        : 0;
    const laughBlend = laughBias > 0.02 ? 1 - puckerBlend : 0;

    const closedMix = 1 - smoothstep(0.02, 0.15, adjRawOpen);
    const puckerGate = 1 - smoothstep(0.36, 0.56, rawLipPress);
    if (puckerBlend > 0.001) {
      const puckerOpenAdd = Math.max(idlePucker * 0.34, emoPuckerOpen) * puckerGate;
      const pOpen = Math.max(adjRawOpen, puckerOpenAdd * closedMix);
      const pSpreadClosed = Math.min(adjRawSpread, -0.42 * Math.min(1, puckerBias) * bilabialFloorGuard);
      const pSpreadOpen = Math.max(-0.55, adjRawSpread - 0.18 * Math.min(1, puckerBias) * bilabialFloorGuard);
      const pSpread = pSpreadOpen + (pSpreadClosed - pSpreadOpen) * closedMix;
      const pRound = Math.max(
        adjRawRound,
        Math.min(1, puckerBias * (1 - Math.max(0, rawSpread) * 0.65)) * bilabialFloorGuard
      );

      if (laughBlend > 0.001) {
        const targetLaughOpen = idleLaugh > emoLaugh ? idleLaugh * 0.48 : Math.max(0, emoLaugh - 0.25) * 0.58;
        const laughOpenAdd = targetLaughOpen * puckerGate;
        const lOpen = Math.max(adjRawOpen, laughOpenAdd * closedMix);
        const speechFade = 1 - Math.min(0.85, adjRawRound * 0.85);
        const smileSpreadAdd =
          laughBias * (0.44 + 0.30 * closedMix) * speechFade * bilabialFloorGuard;
        const lSpread = Math.min(0.85, Math.max(adjRawSpread, smileSpreadAdd * 0.85) + smileSpreadAdd * 0.35 * (1 - closedMix));
        adjRawOpen = lOpen + (pOpen - lOpen) * puckerBlend;
        adjRawSpread = lSpread + (pSpread - lSpread) * puckerBlend;
        adjRawRound = adjRawRound + (pRound - adjRawRound) * puckerBlend;
      } else {
        adjRawOpen = pOpen;
        adjRawSpread = pSpread;
        adjRawRound = pRound;
      }
    } else if (laughBlend > 0.001) {
      const targetLaughOpen = idleLaugh > emoLaugh ? idleLaugh * 0.48 : Math.max(0, emoLaugh - 0.25) * 0.58;
      const laughOpenAdd = targetLaughOpen * puckerGate;
      adjRawOpen = Math.max(adjRawOpen, laughOpenAdd * closedMix);
      const speechFade = 1 - Math.min(0.85, adjRawRound * 0.85);
      const smileSpreadAdd =
        laughBias * (0.44 + 0.30 * closedMix) * speechFade * bilabialFloorGuard;
      adjRawSpread = Math.min(0.85, Math.max(adjRawSpread, smileSpreadAdd * 0.85) + smileSpreadAdd * 0.35 * (1 - closedMix));
    }

    // Global phoneme-coupled tongue motion gains (can boost, soften, or mute specific articulation mechanisms)
    adjRawTongueLift = Math.max(0, Math.min(1, adjRawTongueLift * tongueCfg.liftGain));
    adjRawTongueCurl = Math.max(-1, Math.min(1, adjRawTongueCurl * tongueCfg.curlGain));
    adjRawTongueBlade = Math.max(0, Math.min(1, adjRawTongueBlade * tongueCfg.bladeGain));
    adjRawTongueProtrusion = Math.max(0, Math.min(1, adjRawTongueProtrusion * tongueCfg.protrusionGain));

    const vt = expressiveCfg.visemeTuning;
    if (vt) {
      // Classify on raw acoustic/phoneme mouth pose so gentle neutral idle smile never steals spread vowels
      const vo = rawOpenness < 0 ? 0 : rawOpenness > 1.25 ? 1.25 : rawOpenness;
      const vs = rawSpread < -1.25 ? -1.25 : rawSpread > 1.25 ? 1.25 : rawSpread;
      const vr = rawRoundness < 0 ? 0 : rawRoundness > 1.15 ? 1.15 : rawRoundness;
      const vp = rawLipPress < 0 ? 0 : rawLipPress > 1 ? 1 : rawLipPress;
      const vf = rawLabiodental < 0 ? 0 : rawLabiodental > 1 ? 1 : rawLabiodental;
      const vtl = rawTongueLift < 0 ? 0 : rawTongueLift > 1 ? 1 : rawTongueLift;
      const vtc = rawTongueCurl < 0 ? 0 : rawTongueCurl > 1 ? 1 : rawTongueCurl;
      const vtb = rawTongueBlade < 0 ? 0 : rawTongueBlade > 1 ? 1 : rawTongueBlade;
      const vtp = rawTongueProtrusion < 0 ? 0 : rawTongueProtrusion > 1 ? 1 : rawTongueProtrusion;
      const posS = vs > 0 ? vs : 0;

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

      // Orthogonalized viseme classification weights (0..1)
      const wBpm = smoothstep(0.24, 0.68, vp) * (1 - vf * 0.7) * (1 - smoothstep(0.14, 0.36, vo));
      const wFv = smoothstep(0.22, 0.60, vf) * (1 - vp * 0.6);
      const wTh = smoothstep(0.18, 0.52, vtp) * (1 - vp) * (1 - vf);
      const wDtnl =
        smoothstep(0.35, 0.74, vtl) *
        (1 - smoothstep(0.18, 0.45, vtc)) *
        (1 - smoothstep(0.18, 0.45, vtp)) *
        (1 - smoothstep(0.35, 0.75, vr)) *
        (1 - vf) *
        (1 - vp * 0.6);
      const lrHint = eLr
        ? Math.max(
            smoothstep(0.24, 0.40, vtb) * smoothstep(0.45, 0.85, vtc),
            smoothstep(0.03, 0.09, vtp) * smoothstep(0.45, 0.85, vtc),
            !eZh ? smoothstep(0.28, 0.72, Math.max(vtc, vtl * 0.8)) : 0
          )
        : 0;
      const wZh =
        smoothstep(0.22, 0.52, vtc) *
        (1 - smoothstep(0.25, 0.60, vtp)) *
        (1 - vf) *
        (1 - lrHint * 0.92);
      const wLr = eLr
        ? Math.max(
            lrHint * (1 - smoothstep(0.22, 0.55, vtp)) * (1 - vf),
            !eDtnl && !eZh ? smoothstep(0.35, 0.75, Math.max(vtc, vtl * 0.85)) * (1 - smoothstep(0.22, 0.55, vtp)) * (1 - vf) : 0
          )
        : 0;

      const consMask = Math.max(0, 1 - Math.max(wBpm, wFv, wTh, wDtnl, wZh, wLr) * 1.1);
      const wOo =
        vr *
        smoothstep(0.36, 0.80, vr) *
        (1 - smoothstep(0.0, 0.35, posS)) *
        (1 - smoothstep(0.34, 0.54, vo)) *
        consMask;
      const wOh =
        vr *
        smoothstep(0.34, 0.56, vo) *
        smoothstep(0.28, 0.68, vr) *
        (1 - smoothstep(0.0, 0.35, posS)) *
        consMask;
      const wEe =
        posS *
        smoothstep(0.56, 0.88, posS) *
        (1 - smoothstep(0.22, 0.60, vr)) *
        (1 - smoothstep(0.32, 0.58, vo)) *
        (1 - vf * 0.7) *
        consMask;
      const wAa =
        vo *
        smoothstep(0.38, 0.68, vo) *
        (1 - smoothstep(0.30, 0.65, vr)) *
        (1 - smoothstep(0.28, 0.55, posS)) *
        consMask;
      const wEh =
        smoothstep(0.14, 0.36, vo) *
        (1 - smoothstep(0.46, 0.68, vo)) *
        (1 - smoothstep(0.28, 0.62, vr)) *
        (1 - smoothstep(0.56, 0.84, posS)) *
        (1 - vf * 0.8) *
        (1 - vp * 0.8) *
        consMask;

      // Normalize across active viseme matches; untuned buckets still participate smoothly ONLY when matched strongly,
      // while avoiding weak overlap dilution of tuned neighbors.
      const wEffAa = eAa ? wAa : wAa * 0.35;
      const wEffEh = eEh ? wEh : wEh * 0.35;
      const wEffEe = eEe ? wEe : wEe * 0.35;
      const wEffOh = eOh ? wOh : wOh * 0.35;
      const wEffOo = eOo ? wOo : wOo * 0.35;
      const wEffFv = eFv ? wFv : wFv * 0.35;
      const wEffTh = eTh ? wTh : wTh * 0.35;
      const wEffDtnl = eDtnl ? wDtnl : wDtnl * 0.35;
      const wEffZh = eZh ? wZh : wZh * 0.35;
      const wEffLr = eLr ? wLr : 0;
      const wEffBpm = eBpm ? wBpm : wBpm * 0.35;

      const sumW =
        wEffAa +
        wEffEh +
        wEffEe +
        wEffOh +
        wEffOo +
        wEffFv +
        wEffTh +
        wEffDtnl +
        wEffZh +
        wEffLr +
        wEffBpm;
      if (sumW > 0.015) {
        const invW = 1 / sumW;
        const gate = sumW < 0.25 ? sumW * 4 : 1;

        const avgOpenScale =
          (wEffAa * (eAa ? eAa.opennessScale : 1) +
            wEffEh * (eEh ? eEh.opennessScale : 1) +
            wEffEe * (eEe ? eEe.opennessScale : 1) +
            wEffOh * (eOh ? eOh.opennessScale : 1) +
            wEffOo * (eOo ? eOo.opennessScale : 1) +
            wEffFv * (eFv ? eFv.opennessScale : 1) +
            wEffTh * (eTh ? eTh.opennessScale : 1) +
            wEffDtnl * (eDtnl ? eDtnl.opennessScale : 1) +
            wEffZh * (eZh ? eZh.opennessScale : 1) +
            wEffLr * (eLr ? eLr.opennessScale : 1) +
            wEffBpm * (eBpm ? eBpm.opennessScale : 1)) *
          invW;

        const avgWidthScale =
          (wEffAa * (eAa ? eAa.widthScale : 1) +
            wEffEh * (eEh ? eEh.widthScale : 1) +
            wEffEe * (eEe ? eEe.widthScale : 1) +
            wEffOh * (eOh ? eOh.widthScale : 1) +
            wEffOo * (eOo ? eOo.widthScale : 1) +
            wEffFv * (eFv ? eFv.widthScale : 1) +
            wEffTh * (eTh ? eTh.widthScale : 1) +
            wEffDtnl * (eDtnl ? eDtnl.widthScale : 1) +
            wEffZh * (eZh ? eZh.widthScale : 1) +
            wEffLr * (eLr ? eLr.widthScale : 1) +
            wEffBpm * (eBpm ? eBpm.widthScale : 1)) *
          invW;

        const avgRoundOff =
          (wEffAa * (eAa ? eAa.roundnessOffset : 0) +
            wEffEh * (eEh ? eEh.roundnessOffset : 0) +
            wEffEe * (eEe ? eEe.roundnessOffset : 0) +
            wEffOh * (eOh ? eOh.roundnessOffset : 0) +
            wEffOo * (eOo ? eOo.roundnessOffset : 0) +
            wEffFv * (eFv ? eFv.roundnessOffset : 0) +
            wEffTh * (eTh ? eTh.roundnessOffset : 0) +
            wEffDtnl * (eDtnl ? eDtnl.roundnessOffset : 0) +
            wEffZh * (eZh ? eZh.roundnessOffset : 0) +
            wEffLr * (eLr ? eLr.roundnessOffset : 0) +
            wEffBpm * (eBpm ? eBpm.roundnessOffset : 0)) *
          invW;

        const avgTongueLiftOff =
          (wEffAa * (eAa ? eAa.tongueLiftOffset : 0) +
            wEffEh * (eEh ? eEh.tongueLiftOffset : 0) +
            wEffEe * (eEe ? eEe.tongueLiftOffset : 0) +
            wEffOh * (eOh ? eOh.tongueLiftOffset : 0) +
            wEffOo * (eOo ? eOo.tongueLiftOffset : 0) +
            wEffFv * (eFv ? eFv.tongueLiftOffset : 0) +
            wEffTh * (eTh ? eTh.tongueLiftOffset : 0) +
            wEffDtnl * (eDtnl ? eDtnl.tongueLiftOffset : 0) +
            wEffZh * (eZh ? eZh.tongueLiftOffset : 0) +
            wEffLr * (eLr ? eLr.tongueLiftOffset : 0) +
            wEffBpm * (eBpm ? eBpm.tongueLiftOffset : 0)) *
          invW;

        const avgTongueCurlOff =
          (wEffAa * (eAa?.tongueCurlOffset ?? 0) +
            wEffEh * (eEh?.tongueCurlOffset ?? 0) +
            wEffEe * (eEe?.tongueCurlOffset ?? 0) +
            wEffOh * (eOh?.tongueCurlOffset ?? 0) +
            wEffOo * (eOo?.tongueCurlOffset ?? 0) +
            wEffFv * (eFv?.tongueCurlOffset ?? 0) +
            wEffTh * (eTh?.tongueCurlOffset ?? 0) +
            wEffDtnl * (eDtnl?.tongueCurlOffset ?? 0) +
            wEffZh * (eZh?.tongueCurlOffset ?? 0) +
            wEffLr * (eLr?.tongueCurlOffset ?? 0) +
            wEffBpm * (eBpm?.tongueCurlOffset ?? 0)) *
          invW;

        const avgTongueBladeOff =
          (wEffAa * (eAa?.tongueBladeOffset ?? 0) +
            wEffEh * (eEh?.tongueBladeOffset ?? 0) +
            wEffEe * (eEe?.tongueBladeOffset ?? 0) +
            wEffOh * (eOh?.tongueBladeOffset ?? 0) +
            wEffOo * (eOo?.tongueBladeOffset ?? 0) +
            wEffFv * (eFv?.tongueBladeOffset ?? 0) +
            wEffTh * (eTh?.tongueBladeOffset ?? 0) +
            wEffDtnl * (eDtnl?.tongueBladeOffset ?? 0) +
            wEffZh * (eZh?.tongueBladeOffset ?? 0) +
            wEffLr * (eLr?.tongueBladeOffset ?? 0) +
            wEffBpm * (eBpm?.tongueBladeOffset ?? 0)) *
          invW;

        const avgTongueProtOff =
          (wEffAa * (eAa?.tongueProtrusionOffset ?? 0) +
            wEffEh * (eEh?.tongueProtrusionOffset ?? 0) +
            wEffEe * (eEe?.tongueProtrusionOffset ?? 0) +
            wEffOh * (eOh?.tongueProtrusionOffset ?? 0) +
            wEffOo * (eOo?.tongueProtrusionOffset ?? 0) +
            wEffFv * (eFv?.tongueProtrusionOffset ?? 0) +
            wEffTh * (eTh?.tongueProtrusionOffset ?? 0) +
            wEffDtnl * (eDtnl?.tongueProtrusionOffset ?? 0) +
            wEffZh * (eZh?.tongueProtrusionOffset ?? 0) +
            wEffLr * (eLr?.tongueProtrusionOffset ?? 0) +
            wEffBpm * (eBpm?.tongueProtrusionOffset ?? 0)) *
          invW;

        const effOpenScale = 1 + (avgOpenScale - 1) * gate;
        effWidthScale = 1 + (avgWidthScale - 1) * gate;
        const effWidthDelta = effWidthScale - 1;
        // Support opening M/B/P bilabials smoothly when user increases bpm opennessScale (> 1)
        const bpmClosedW = smoothstep(0.20, 0.48, wBpm) * (1 - smoothstep(0.02, 0.14, adjRawOpen));
        if (bpmClosedW > 0.001) {
          if (effOpenScale > 1.02) {
            const delta = (effOpenScale - 1) * bpmClosedW;
            adjRawOpen = Math.max(adjRawOpen, delta * 0.28);
            adjRawLipPress = Math.max(0, adjRawLipPress - delta * 1.05);
          } else if (effOpenScale < 0.98) {
            adjRawLipPress = Math.min(1, adjRawLipPress + (1 - effOpenScale) * 0.25 * bpmClosedW);
          }
        }
        adjRawOpen = Math.max(0, Math.min(1.45, adjRawOpen * effOpenScale));
        adjRawSpread = Math.max(-1.25, Math.min(1.25, adjRawSpread + effWidthDelta * 0.55));
        adjRawRound = Math.max(0, Math.min(1.20, adjRawRound + avgRoundOff * gate));
        adjRawTongueLift = Math.max(0, Math.min(1.0, adjRawTongueLift + avgTongueLiftOff * gate));
        adjRawTongueCurl = Math.max(-1.0, Math.min(1.0, adjRawTongueCurl + avgTongueCurlOff * gate));
        adjRawTongueBlade = Math.max(0, Math.min(1.0, adjRawTongueBlade + avgTongueBladeOff * gate));
        adjRawTongueProtrusion = Math.max(
          0,
          Math.min(1.0, adjRawTongueProtrusion + avgTongueProtOff * gate)
        );

        if (!previewPhonemeActive) {
          const edgeScale = invW * gate;
          accumulateEdgeOffsets(wEffAa, eAa, edgeScale);
          accumulateEdgeOffsets(wEffEh, eEh, edgeScale);
          accumulateEdgeOffsets(wEffEe, eEe, edgeScale);
          accumulateEdgeOffsets(wEffOh, eOh, edgeScale);
          accumulateEdgeOffsets(wEffOo, eOo, edgeScale);
          accumulateEdgeOffsets(wEffFv, eFv, edgeScale);
          accumulateEdgeOffsets(wEffTh, eTh, edgeScale);
          accumulateEdgeOffsets(wEffDtnl, eDtnl, edgeScale);
          accumulateEdgeOffsets(wEffZh, eZh, edgeScale);
          accumulateEdgeOffsets(wEffLr, eLr, edgeScale);
          accumulateEdgeOffsets(wEffBpm, eBpm, edgeScale);
        }
      }
    }

    // Per-phoneme sculpted lip-edge anchors: exact isolation during OralDebugStudio editing,
    // smooth weighted blending during live TTS / audio-timeline speech playback (zero alloc)
    if (previewPhonemeActive) {
      if (previewPhonemeEdge) {
        accumulateRawEdgeOffsets(1.0, previewPhonemeEdge);
      }
    } else if (isLive) {
      const sp = getActiveSpeechPhonemeEdgeState();
      if (sp.a && sp.wA > 0.001) {
        accumulateRawEdgeOffsets(sp.wA, sp.a);
      }
      if (sp.b && sp.wB > 0.001) {
        accumulateRawEdgeOffsets(sp.wB, sp.b);
      }
    }

    // Custom expression-linked mouth shape & anchor-sculpted contour (speech-safe blending)
    if (activeEmoShape) {
      const speechBlend = Math.max(0, Math.min(1, activeEmoShape.speechBlend ?? 0.22));
      const wEmoTarget =
        emoShapeStrength > 0.005
          ? Math.min(1, emoShapeStrength * (1 - speechActivity * (1 - speechBlend)))
          : 0;
      // 90ms one-pole so wEmo cannot step when speech starts/stops or the
      // expression flips; snap after a long gap (pause / first frame).
      const wEmoDt = timeSec - _wEmoSmoothTimeSec;
      if (_wEmoSmoothTimeSec < 0 || wEmoDt <= 0 || wEmoDt > 0.5) {
        _wEmoSmooth = wEmoTarget;
      } else {
        _wEmoSmooth += (wEmoTarget - _wEmoSmooth) * (1 - Math.exp(-wEmoDt / 0.09));
      }
      _wEmoSmoothTimeSec = timeSec;
      const wEmo = _wEmoSmooth;
      if (wEmo > 0.005) {
        const pose = activeEmoShape.pose;
        if (pose) {
          // Keep M/B/P bilabial closures crisp and open vowels unobstructed during live speech
          const bilabialGuard = isLive ? 1 - smoothstep(0.24, 0.72, rawLipPress) : 1;
          const vowelGuard = isLive ? 1 - smoothstep(0.18, 0.48, rawOpenness) : 1;
          const wOpen = wEmo * bilabialGuard;
          const wPress = wEmo * vowelGuard;
          adjRawOpen = Math.max(0, Math.min(1.45, adjRawOpen + (pose.openness - adjRawOpen) * wOpen));
          adjRawSpread = Math.max(-1.25, Math.min(1.25, adjRawSpread + (pose.spread - adjRawSpread) * wEmo));
          adjRawRound = Math.max(0, Math.min(1.20, adjRawRound + (pose.roundness - adjRawRound) * wEmo));
          adjRawLipPress = Math.max(0, Math.min(1, adjRawLipPress + (pose.lipPress - adjRawLipPress) * wPress));
          adjRawLabiodental = Math.max(0, Math.min(1, adjRawLabiodental + (pose.labiodental - adjRawLabiodental) * wPress));
        }
        if (activeEmoShape.edgeAnchors) {
          accumulateRawEdgeOffsets(wEmo, activeEmoShape.edgeAnchors);
        }
      }
    } else {
      const wEmoDt = timeSec - _wEmoSmoothTimeSec;
      if (_wEmoSmoothTimeSec < 0 || wEmoDt <= 0 || wEmoDt > 0.5) {
        _wEmoSmooth = 0;
      } else if (_wEmoSmooth > 0.0005) {
        _wEmoSmooth *= Math.exp(-wEmoDt / 0.09);
      } else {
        _wEmoSmooth = 0;
      }
      _wEmoSmoothTimeSec = timeSec;
    }

    // Cap the summed live edge offsets (viseme tuning + phoneme + emotion can
    // stack) at ±0.10 of mouthWidth per component. Non-live sculpting preview
    // keeps the full authored range so the editor shows what was sculpted.
    if (isLive) {
      for (let k = 0; k < 16; k++) {
        const v = _visemeEdgeOffsets[k];
        _visemeEdgeOffsets[k] = v < -0.1 ? -0.1 : v > 0.1 ? 0.1 : v;
      }
    }

    if (_hasExtraEdgeInFrame) {
      hasEdgeOffsets = true;
    } else if (_activeEdgeVisemeCount > 0) {
      for (let k = 0; k < 16; k++) {
        if (Math.abs(_visemeEdgeOffsets[k]) > 0.001) {
          hasEdgeOffsets = true;
          break;
        }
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
    adjRawLipPress,
    adjRawLabiodental,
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
  const suppressMotion = editingAnchors && !previewSpeakingDeform && !isLive && !hasManualOralPose && !previewPhonemeActive;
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
  const hasEdgeAnchors = !suppressMotion && hasEdgeOffsets;
  if (!hasEdgeAnchors) {
    _visemeEdgeOffsets.fill(0);
    _activeEdgeVisemeCount = 0;
    _hasExtraEdgeInFrame = false;
  }
  // Emotion-specific lip deformation, eased so expression changes do not pop.
  // Skipped for manual / editor poses so sculpting stays exact.
  const profileOn = !suppressMotion && !hasManualOralPose && !editingAnchors;
  const target = getEmotionLipProfile(profileOn ? expression : undefined);
  const amount = Math.max(0, Math.min(1, effEmotionIntensity));
  const dt = timeSec - _lipProfileTime;
  const k = dt > 0 && dt < 0.5 ? 1 - Math.exp(-dt / 0.18) : 1;
  _lipProfileTime = timeSec;
  const gOpenGain = NEUTRAL_LIP_PROFILE.openGain + (target.openGain - NEUTRAL_LIP_PROFILE.openGain) * amount;
  const gSpread = NEUTRAL_LIP_PROFILE.spread + (target.spread - NEUTRAL_LIP_PROFILE.spread) * amount;
  const gRound = NEUTRAL_LIP_PROFILE.round + (target.round - NEUTRAL_LIP_PROFILE.round) * amount;
  const gWidth = NEUTRAL_LIP_PROFILE.width + (target.width - NEUTRAL_LIP_PROFILE.width) * amount;
  const gPress = NEUTRAL_LIP_PROFILE.press + (target.press - NEUTRAL_LIP_PROFILE.press) * amount;
  _lipProfile.openGain += (gOpenGain - _lipProfile.openGain) * k;
  _lipProfile.spread += (gSpread - _lipProfile.spread) * k;
  _lipProfile.round += (gRound - _lipProfile.round) * k;
  _lipProfile.width += (gWidth - _lipProfile.width) * k;
  _lipProfile.press += (gPress - _lipProfile.press) * k;
  // Closures (b p m, f v) keep their own shape; soft anatomical ceiling avoids over-stretching anchors on loud/excited peaks.
  const free = profileOn ? 1 - Math.min(1, Math.max(lipPress, labiodental) * 1.8) : 0;
  const speaking = smoothstep(0, 0.14, openness);
  const rawEmoOpen = openness * (1 + (_lipProfile.openGain - 1) * free);
  const emoOpen =
    rawEmoOpen <= 0.96 ? rawEmoOpen : 0.96 + 0.16 * Math.tanh((rawEmoOpen - 0.96) / 0.16);
  const emoSpread = Math.max(-1, Math.min(1, spread + _lipProfile.spread * free * (1 - 0.6 * roundness)));
  const emoRound = Math.max(0, Math.min(1, roundness + _lipProfile.round * free * speaking));
  const emoWidth = effWidthScale * (1 + (_lipProfile.width - 1) * free);
  const emoPress = Math.max(lipPress, _lipProfile.press * (1 - speaking) * free);
  return { hasManualOralPose, suppressMotion, openness: emoOpen, spread: emoSpread, roundness: emoRound, widthScale: suppressMotion ? 1 : emoWidth, lipPress: emoPress, labiodental, tongueLift, tongueCurl, tongueBlade, tongueProtrusion, hfCrispness, edgeOffsets: _visemeEdgeOffsets, hasEdgeAnchors, activeEdgeVisemes: _activeEdgeVisemes, activeEdgeVisemeCount: hasEdgeAnchors ? _activeEdgeVisemeCount : 0, hasExtraEdgeAnchors: hasEdgeAnchors && _hasExtraEdgeInFrame };
}
