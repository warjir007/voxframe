// Expressive oral-pose resolution: idle/emotion laugh & pucker blend,
// per-viseme fine-tuning, then the mouth temporal predictor.
// Moved verbatim from renderLipSyncFrame; behaviour unchanged.

import { smoothstep } from './math';
import { stepMouthTemporalPredictor } from './mouth';
import type { AvatarExpression, MouthExpressiveConfig, TongueShapeConfig } from '../../../core/types';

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
  lipPress: number;
  labiodental: number;
  tongueLift: number;
  tongueCurl: number;
  tongueBlade: number;
  tongueProtrusion: number;
  hfCrispness: number;
}

/** Resolve the adjusted, temporally-predicted oral pose for one frame. */
export function resolveExpressiveOralPose(frame: ExpressiveOralPoseContext): ExpressiveOralPoseResult {
  const { outCtx, rawOpenness, rawSpread, rawRoundness, rawTongueLift, rawTongueCurl, rawTongueBlade, rawTongueProtrusion, rawLipPress, rawLabiodental, speechRate, timeSec, isLive, expression, mouthResponse, mouthDamping, isPrecomputedTimeline, temporalFilterApplied, editingAnchors, previewSpeakingDeform, effEmotionIntensity, effIsLive, expressiveCfg, tongueCfg } = frame;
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
  return { hasManualOralPose, suppressMotion, openness, spread, roundness, lipPress, labiodental, tongueLift, tongueCurl, tongueBlade, tongueProtrusion, hfCrispness };
}
