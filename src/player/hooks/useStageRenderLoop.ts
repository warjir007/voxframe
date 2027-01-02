// useStageRenderLoop: the stage render loop (lip-sync frame driver)
// Split from App.tsx (behaviour-preserving modularization). Statements moved
// verbatim in original relative order; former App locals arrive via the typed
// AppContext (ctx). Forward references to later logic modules read ctx.* at
// call time, matching the original closure over later declarations.

import { DEFAULT_EYE_MOTION_CONFIG } from '../../core/anchorStorage';
import { CANVAS_SIZE } from '../../core/options';
import { sampleNaturalOralAutoCycleInto } from '../../core/oralPresets';
import { type AvatarExpression, type AvatarVfxMode, type GesturePoseState, type BodyMotionConfig, type EvaluatedRigAnimation } from '../../core/types';
import { createEmptyVisemeState, sampleTimelineAtInto, applyDynamicSensitivityCurve, applyHorizontalRoundness, applyHorizontalSpread } from '../api/audioFeatures';
import { sampleRigAnimationClip } from '../api/bodyRigEngine';
import { sampleExpressionFromSchedule, inferAcousticExpression } from '../api/expressionDetector';
import { sampleLiveGesturePose, sampleGesturePoseFromSchedule } from '../api/gestureEngine';
import { type PreparedPortrait, renderLipSyncFrame } from '../api/lipSyncRenderer';
import {
  activeEmotionOcularMap,
  computeNaturalBlinkInto,
  createEmptyOcularFrameState,
  computeOcularTargetsInto,
} from '../api/ocularExpression';
import {
  clearActiveSpeechPhonemeEdgeAnchors,
  sampleSpeechScheduleInto,
  setActiveSpeechPhonemeEdgeAnchors,
} from '../api/phonemeVisemes';
import { computeHeartbeatState } from '../api/physiologyMotion';
import { UserFeatureTracker, agentFeature, SILENT_FEAT } from '../lib/behavior/features';
import type { AudioFeat } from '../lib/behavior/types';
import { getParamValue } from '../../core/params/tuningStore';
import { sampleSubtitleAt, drawCanvasSubtitles } from '../api/subtitleEngine';
import { useEffect } from 'react';
import { REST_TONGUE } from '../lib/phoneme/tongueModel';
import { lightFollow } from '../lib/phoneme/lipDynamics';
import { createMouthFlow, stepMouthFlow, MOUTH_FLOW_LEAD_SEC } from '../lib/phoneme/mouthFlow';
import { stepTongueSpring, type TongueVelocity } from '../lib/phoneme/tongueMotion';
import { stepHorizontalSpring, SPREAD_SPRING, ROUND_SPRING, type HorizontalSpringState } from '../lib/horizontalSpring';
import { liveTurnClock } from '../lib/live/turnClock';
import { parseEmotionMarker } from '../lib/emotion/appraisal';
import type { TongueArticulation } from '../../core/phoneme/types';
import type { AfterPortraitBufferAudioLogic } from './usePortraitBufferAudioLogic';

// Module-level zero-allocation helpers for the 60fps render loop
const _oneEuroOut = { next: 0, vel: 0 };
const _spreadSpring: HorizontalSpringState = { x: 0, v: 0 };
const _roundSpring: HorizontalSpringState = { x: 0, v: 0 };
const _spreadSpringOpts = { attackOmega: 19, releaseOmega: 15.5, vMax: 3.6, omegaScale: 1, targetVel: 0, leadSec: 0 };
const _roundSpringOpts = { attackOmega: 22, releaseOmega: 17.5, vMax: 4.2, omegaScale: 1, targetVel: 0, leadSec: 0 };
// Smoothed jaw teeth separation / tongue-root raise (single stage loop)
let _smoothJawTeethGap = 0;
let _smoothTongueBack = 0;
const _smoothTongue: TongueArticulation = { ...REST_TONGUE };
const _tongueTarget: TongueArticulation = { ...REST_TONGUE };
const _tongueSpringVel: TongueVelocity = {};
const _mouthFlow = createMouthFlow();
const _tongueVel = { lift: 0, curl: 0, blade: 0, prot: 0, gap: 0, back: 0 };
const _tonguePrev = { lift: 0.04, curl: 0, blade: 0, prot: 0, gap: 0, back: 0 };
let _renderOcularScratch: any = null;
let _effMicroScratch: any = null;
let _heartbeatScratch: any = null;
// Duplex behaviour scratch (zero-allocation two-channel features).
const _userFeatTracker = new UserFeatureTracker();
const _agentFeat: AudioFeat = { ...SILENT_FEAT };
const _agentAheadFeat: AudioFeat = { ...SILENT_FEAT };
let _prevEmphasis = false;
const _aheadVisemeScratch = createEmptyVisemeState();

function smoothstep01(t: number): number {
  if (t <= 0) return 0;
  if (t >= 1) return 1;
  return t * t * (3 - 2 * t);
}

// Strictly C1-continuous velocity clamp: exact identity up to 68% of maxStep,
// then smoothly tapers toward maxStep via tanh (slope = 1 at the knee).
function softClampStep(step: number, maxStep: number): number {
  if (maxStep <= 1e-6) return 0;
  const abs = Math.abs(step);
  const knee = maxStep * 0.68;
  if (abs <= knee) return step;
  const head = maxStep - knee;
  const clamped = knee + head * Math.tanh((abs - knee) / head);
  return step >= 0 ? clamped : -clamped;
}

function stepOneEuroInto(
  cur: number,
  target: number,
  prevTarget: number,
  prevVel: number,
  velDtSec: number,
  dtSec: number,
  dtFrames: number,
  dAlpha: number,
  reversalVelScale: number,
  minCutoff: number,
  beta: number,
  maxStepPerFrame: number,
  reversalBoost = 1.35
): void {
  const rawVel = (target - prevTarget) / velDtSec;
  const isReversing = rawVel * prevVel < -0.15;
  // Track genuine large direction reversals promptly at normal speed, while easing the boost at fast rates to avoid chatter
  const dAlphaEff =
    isReversing && Math.abs(rawVel) > 0.45 && Math.abs(prevVel) > 0.35
      ? Math.min(0.95, dAlpha * reversalBoost)
      : dAlpha;
  const filtVel = prevVel + dAlphaEff * (rawVel - prevVel);
  const effectiveVelMag = isReversing
    ? Math.abs(filtVel) * reversalVelScale
    : Math.abs(filtVel);
  const cutoff = minCutoff + beta * effectiveVelMag;
  const r = 2 * Math.PI * cutoff * dtSec;
  const alpha = r / (r + 1);
  const step = softClampStep((target - cur) * alpha, maxStepPerFrame * dtFrames);
  _oneEuroOut.next = cur + step;
  _oneEuroOut.vel = filtVel;
}

export function useStageRenderLoop(appCtx: AfterPortraitBufferAudioLogic) {
  const { canvasRenderSeqRef, faceFrameRef, closedEyeCanvasRef, faceRigWireRef, previewSpeakingDeformRef, showAnchorMeshOverlayRef, setAvatarExpression, setAvatarEmotionIntensity, setActiveSubtitle, customBgImgRef, telemetryDbRef, telemetryHzRef, telemetryOpenPctRef, telemetryBarRef, stageMicMeterBarRef, stageMicDbRef, liveBpmTextRef, activeGestureLabelRef, liveUiCacheRef, headTurnDebugRef, setActiveAnimationId, animationLoopModeRef, characterAnimationsRef, activeAnimationIdRef, animationStartTimeRef, evaluatedAnimationRef, canvasRef, pipVideoTrackRef, pipMirrorCtxRef, forceTickRef, isPipActiveRef, syncBackgroundLoopRef, bufferRef, audioCtxRef, analyserRef, micActiveRef, micNoiseFloorRef, micVoicedHoldUntilRef, micVocalGateRef, activeBufferSourceRef, playbackTimelineRef, speechSynthRef, speechGestureScheduleRef, speechExpressionScheduleRef, speechSubtitleScheduleRef, subtitlesEnabledRef, subtitleStyleRef, activeSubtitleRef, audioModeRef, liveCallStatusRef, liveCallLastAudioEndTimeRef, liveCallChunksRef, liveCallTurnJustEndedRef, isLiveRef, editingAnchorsRef, freezeAnchorSwayRef, placingEyeStepRef, previewEyeInEditorRef, landmarksRef, mouthStyleRef, sensitivityRef, verticalSensitivityRef, horizontalSensitivityRef, teethBalanceRef, teethGapRef, smoothingRef, mouthResponseRef, mouthDampingRef, visualLeadFramesRef, heartbeatEnabledRef, heartbeatBpmRef, gesturesEnabledRef, gestureIntensityRef, bodyMotionEnabledRef, bodyMotionModeRef, bodyMotionIntensityRef, vfxModeRef, bodyRigRef, bodySegCacheRef, showBodySkeletonRef, manualGestureOverrideRef, externalDriveFrameRef, avatarExpressionRef, avatarEmotionIntensityRef, targetEmotionIntensityRef, lastEmotionUpdateTimeRef, liveCallToolEmotionTurnRef, prevOpennessForEmphasisRef, vocalEmphasisUntilMsRef, autoExpressionRef, eyebrowRaiseRef, browLidCouplingRef, emotionTransitionMsRef, standbyOcularVersionRef, dentalConfigRef, mouthExpressiveConfigRef, oralDebugActiveRef, oralDebugAutoCycleRef, oralDebugParamsRef, oralDebugVersionRef, avatarScaleRef, avatarOffsetYRef, backdropModeRef, isolateSubjectCutoutRef, smoothOpenRef, smoothOpenOutRef, smoothSpreadRef, smoothRoundRef, smoothTongueLiftRef, smoothTongueCurlRef, smoothTongueBladeRef, smoothTongueProtrusionRef, smoothLipPressRef, smoothLabiodentalRef, oralAutoCycleScratchRef, smoothVelRef, smoothPrevTargetRef, micStopHoldRef, micPrevOpenRef, micPrevRmsRef, micOpenEnvRef, micRateRef, lastVocalActivityMsRef, breathStateRef, lastAcousticExprChangeMsRef, cachedCanvasCtxRef, bodyMotionObjRef, liveOcularSmootherRef, smoothGestureRef, rigParamsRef } = appCtx;

  // 60fps Animation & Sample-Accurate Audio-Viseme Loop (with 30fps background Web Worker fallback for PiP)
  useEffect(() => {
    let rafId = 0;
    let lastTickMs = performance.now();
    let smoothedVelDtSec = 1 / 60;
    let lastRenderedMs = 0;
    let lastRafMs = 0;
    let lastTelemetryPush = 0;
    let lastMicTelemetryPush = 0;
    const freqData = new Uint8Array(512);
    const timeData = new Float32Array(1024);
    const visemeScratch = createEmptyVisemeState();
    const ocularScratch = createEmptyOcularFrameState();
    const standbyBlinkProbe = { left: 0, right: 0 };
    let lastStandbyBlinking = false;
    let wasLiveInTick = false;
    let lastStandbyPrepared: PreparedPortrait | null = null;
    let lastStandbyExpr: AvatarExpression = avatarExpressionRef.current;
    let lastStandbyVfx: AvatarVfxMode = vfxModeRef.current;
    let lastStandbyMouthStyle = mouthStyleRef.current;
    let lastStandbyOcularVer = standbyOcularVersionRef.current;
    let lastStandbyOralVer = oralDebugVersionRef.current;
    let lastStandbyEditingAnchors = editingAnchorsRef.current;
    let cachedFftSr = 0;
    let cachedFftBins = 0;
    let bSpeechLo = 0, bSpeechHi = -1, cSpeech = 0;
    let bNonLoA = 0, bNonHiA = -1, bNonLoB = 0, bNonHiB = -1, cNon = 0;
    let bLowLo = 0, bLowHi = -1, cLow = 0;
    let bMidLo = 0, bMidHi = -1, cMid = 0;
    let bHighLo = 0, bHighHi = -1, cHigh = 0;
    let bF1Lo = 0, bF1Hi = -1, cF1 = 0;
    let bF2bLo = 0, bF2bHi = -1, cF2b = 0;
    let bF2fLo = 0, bF2fHi = -1, cF2f = 0;
    let bMaxBinNeeded = -1;
    let micFreqPrefix = new Int32Array(0);
    let cachedBinHz = 0;

    const runTick = (nowMs: number, _fromBackground = false) => {
      // Guard against 120Hz/144Hz saturation without ever dropping 60Hz frames from rAF jitter
      const isLiveNow = isLiveRef.current;
      const isEditingAnchorsNow = editingAnchorsRef.current;
      const prepared = bufferRef.current;
      const curExpr = avatarExpressionRef.current;
      const curVfx = vfxModeRef.current;
      const curMouthStyle = mouthStyleRef.current;
      const curOcularVer = standbyOcularVersionRef.current;
      const curOralVer = oralDebugVersionRef.current;
      const isOcularSettling = liveOcularSmootherRef.current.isSettling();
      const isOralAutoCycling =
        oralDebugActiveRef.current &&
        oralDebugAutoCycleRef.current;
      const freezeSwayNow = isEditingAnchorsNow && freezeAnchorSwayRef.current;
      // Treat manual head-turn (enabled, even without autoSweep) as active standby
      // animation so the loop keeps redrawing while the yaw/pitch/roll sliders move.
      const isHeadSweeping =
        !freezeSwayNow && headTurnDebugRef.current.enabled;
      const hasHairWind = Boolean(
        !isEditingAnchorsNow &&
          landmarksRef.current.hairRegionMaskEnabled &&
          landmarksRef.current.hairRegionMaskDataUrl &&
          landmarksRef.current.hairWindConfig?.enabled !== false &&
          (landmarksRef.current.hairWindConfig?.strength ?? 0) > 0.004
      );
      const hasStandbyAnim =
        prepared !== null &&
        (!isEditingAnchorsNow ||
          isOralAutoCycling ||
          isHeadSweeping ||
          (!freezeSwayNow && Boolean(activeAnimationIdRef.current)) ||
          isOcularSettling);

      const standbyDirty =
        !isLiveNow &&
        (wasLiveInTick ||
          lastStandbyEditingAnchors !== isEditingAnchorsNow ||
          lastStandbyPrepared !== prepared ||
          lastStandbyExpr !== curExpr ||
          lastStandbyVfx !== curVfx ||
          lastStandbyMouthStyle !== curMouthStyle ||
          lastStandbyOcularVer !== curOcularVer ||
          lastStandbyOralVer !== curOralVer);

      let minFrameIntervalMs = isLiveNow || isPipActiveRef.current ? 10.5 : 27;
      if (!isLiveNow && !isPipActiveRef.current && hasStandbyAnim && !standbyDirty) {
        const highRateStandby =
          isOralAutoCycling ||
          isHeadSweeping ||
          Boolean(!freezeSwayNow && activeAnimationIdRef.current) ||
          Boolean(!freezeSwayNow && externalDriveFrameRef.current) ||
          isOcularSettling ||
          Boolean(previewSpeakingDeformRef.current && isEditingAnchorsNow) ||
          hasHairWind;
        if (!highRateStandby && !lastStandbyBlinking) {
          const eyeCfg = landmarksRef.current.eyeMotionConfig ?? DEFAULT_EYE_MOTION_CONFIG;
          const emoBlinkMul =
            (activeEmotionOcularMap[curExpr] ?? activeEmotionOcularMap.neutral)?.blinkCadence ?? 1.0;
          const blinkRateMul =
            eyeCfg.enabled !== false ? Math.max(0.2, Math.min(2.5, eyeCfg.blinkRate)) : 1.0;
          computeNaturalBlinkInto(
            nowMs / 1000,
            curExpr,
            emoBlinkMul * blinkRateMul,
            standbyBlinkProbe,
            Math.max(0, nowMs - lastVocalActivityMsRef.current),
            false,
            false
          );
          if (standbyBlinkProbe.left <= 0.004 && standbyBlinkProbe.right <= 0.004) {
            minFrameIntervalMs = 95;
          }
        }
      }

      if (!standbyDirty && nowMs - lastRenderedMs < minFrameIntervalMs) return;

      if (!isLiveNow && !hasStandbyAnim && !standbyDirty) {
        lastTickMs = nowMs;
        return;
      }

      lastRenderedMs = nowMs;
      wasLiveInTick = isLiveNow;
      lastStandbyEditingAnchors = isEditingAnchorsNow;
      lastStandbyPrepared = prepared;
      lastStandbyExpr = curExpr;
      lastStandbyVfx = curVfx;
      lastStandbyMouthStyle = curMouthStyle;
      lastStandbyOcularVer = curOcularVer;
      lastStandbyOralVer = curOralVer;

      const dtMs = Math.min(100, Math.max(4, nowMs - lastTickMs));
      lastTickMs = nowMs;
      const dtFrames = dtMs / 16.667;

      const canvas = canvasRef.current;

      if (canvas && prepared) {
        let ctx: CanvasRenderingContext2D | null = null;
        if (cachedCanvasCtxRef.current && cachedCanvasCtxRef.current.canvas === canvas) {
          ctx = cachedCanvasCtxRef.current.ctx;
        } else {
          ctx = canvas.getContext('2d');
          if (ctx) {
            cachedCanvasCtxRef.current = { canvas, ctx };
          }
        }
        if (ctx) {
          let targetOpen = 0;
          let targetSpread = 0;
          let targetRound = 0;
          let targetTongueLift = 0.04;
          let targetTongueCurl = 0;
          let targetTongueBlade = 0;
          let targetTongueProtrusion = 0;
          let targetJawTeethGap = 0;
          let targetTongueBack = 0;
          let targetTongueModel: TongueArticulation | null = null;
          let targetLipPress = 0;
          let targetLabiodental = 0;
          let targetSpeechRate = 1.0;
          let volumeDb = -60;
          let peakHz = 0;
          let f0Hz = 0;
          let micRawRms = -1;
          let agentAheadOpen = 0;
          let agentAheadDb = -60;
          let isPrecomputedSource = false;
          let isSmoothedSource = false;

          const analyser = analyserRef.current;
          const audioCtx = audioCtxRef.current;
          const activePlayback = playbackTimelineRef.current;
          const flowAmount = getParamValue('mouth.transition.flow');
          // Sample slightly ahead to cancel the delay of the final motion stage.
          const visualLeadSec = Math.max(
            -0.4,
            Math.min(0.6, visualLeadFramesRef.current / 25)
          ) + MOUTH_FLOW_LEAD_SEC * Math.min(1.5, flowAmount);

          clearActiveSpeechPhonemeEdgeAnchors();

          if (isLiveRef.current && activePlayback && audioCtx) {
            isPrecomputedSource = true;
            // Compensate hardware speaker buffer latency + natural anticipatory articulation lead
            const ctxLatency =
              (audioCtx as AudioContext & { outputLatency?: number }).outputLatency ||
              audioCtx.baseLatency ||
              0.015;
            const speakerLatency = Math.min(0.12, Math.max(0, ctxLatency));
            const rawElapsed =
              (audioCtx.currentTime - activePlayback.anchorAudioTime - speakerLatency) *
                (activePlayback.playbackSpeed ?? 1) +
              (activePlayback.anchorTimelineTime ?? 0) +
              visualLeadSec;
            const dur = activePlayback.timeline.duration;
            const isCurrentlyLooping = Boolean(
              activeBufferSourceRef.current?.loop || activePlayback.wasLooped
            );
            const elapsed =
              isCurrentlyLooping && dur > 0 && rawElapsed >= 0
                ? rawElapsed % dur
                : rawElapsed;
              isSmoothedSource = Boolean(activePlayback.timeline.smoothed);
            if (elapsed >= 0 && elapsed <= dur) {
              const viseme = sampleTimelineAtInto(
                activePlayback.timeline,
                elapsed,
                sensitivityRef.current,
                visemeScratch,
                verticalSensitivityRef.current,
                horizontalSensitivityRef.current
              );
              targetOpen = viseme.openness;
              targetSpread = viseme.spread;
              targetRound = viseme.roundness;
              targetTongueLift = viseme.tongueLift;
              targetTongueCurl = viseme.tongueCurl;
              targetTongueBlade = viseme.tongueBlade;
              targetTongueProtrusion = viseme.tongueProtrusion;
              targetJawTeethGap = viseme.teethGap ?? viseme.openness * 0.8;
              targetTongueBack = viseme.tongueBack ?? 0;
              targetTongueModel = viseme.tongue ?? null;
              targetLipPress = viseme.lipPress;
              targetLabiodental = viseme.labiodental;
              targetSpeechRate = viseme.speechRate;
              volumeDb = viseme.volumeDb;
              peakHz = viseme.peakHz;
              f0Hz = viseme.f0Hz ?? 0;
              setActiveSpeechPhonemeEdgeAnchors(
                viseme.phonemeEdgeA,
                viseme.phonemeEdgeWA,
                viseme.phonemeEdgeB,
                viseme.phonemeEdgeWB
              );
              // Duplex lookahead: agent voice 200 ms ahead (pre-speech
              // inhale + mouth-part scheduling from the timeline).
              const ahead = sampleTimelineAtInto(
                activePlayback.timeline,
                Math.min(dur - 0.0001, elapsed + 0.2),
                sensitivityRef.current,
                _aheadVisemeScratch,
                verticalSensitivityRef.current,
                horizontalSensitivityRef.current
              );
              agentAheadOpen = ahead.openness;
              agentAheadDb = ahead.volumeDb;
            }
          } else if (isLiveRef.current && liveCallChunksRef.current.length > 0 && audioCtx) {
            isPrecomputedSource = true;
            const ctxLatency =
              (audioCtx as AudioContext & { outputLatency?: number }).outputLatency ||
              audioCtx.baseLatency ||
              0.015;
            const speakerLatency = Math.min(0.12, Math.max(0, ctxLatency));
            const nowT = audioCtx.currentTime - speakerLatency + visualLeadSec;
            // Word-timed emotion cues (turn clock): fire 150 ms before the
            // word so the expression attack lands on it; explicit intent
            // keeps manual priority above it.
            if (autoExpressionRef.current) {
              for (const cue of liveTurnClock.dueCues(nowT)) {
                rigParamsRef.current.setExpressionIntent({
                  id: cue.expr, source: 'explicit', nowMs: performance.now(), intensity: cue.intensity,
                });
                const marker = parseEmotionMarker(cue.marker);
                if (marker) rigParamsRef.current.submitEmotionMarker(marker, performance.now());
                avatarExpressionRef.current = cue.expr;
                rigParamsRef.current.lastMirroredExpression = cue.expr;
                setAvatarExpression(cue.expr);
                targetEmotionIntensityRef.current = cue.intensity;
                setAvatarEmotionIntensity(cue.intensity);
                lastEmotionUpdateTimeRef.current = performance.now();
              }
            }
            while (
              liveCallChunksRef.current.length > 0 &&
              liveCallChunksRef.current[0].endTime < nowT - 0.1
            ) {
              liveCallChunksRef.current.shift();
            }
            const chunk = liveCallChunksRef.current.find(
              (c) => nowT >= c.startTime && nowT <= c.endTime + 0.008
            );
            if (chunk) {
              isSmoothedSource = Boolean(chunk.timeline.smoothed);
              const viseme = sampleTimelineAtInto(
                chunk.timeline,
                Math.min(chunk.timeline.duration - 0.0001, Math.max(0, nowT - chunk.startTime)),
                sensitivityRef.current,
                visemeScratch,
                verticalSensitivityRef.current,
                horizontalSensitivityRef.current
              );
              targetOpen = viseme.openness;
              targetSpread = viseme.spread;
              targetRound = viseme.roundness;
              targetTongueLift = viseme.tongueLift;
              targetTongueCurl = viseme.tongueCurl;
              targetTongueBlade = viseme.tongueBlade;
              targetTongueProtrusion = viseme.tongueProtrusion;
              targetJawTeethGap = viseme.teethGap ?? viseme.openness * 0.8;
              targetTongueBack = viseme.tongueBack ?? 0;
              targetTongueModel = viseme.tongue ?? null;
              targetLipPress = viseme.lipPress;
              targetLabiodental = viseme.labiodental;
              targetSpeechRate = viseme.speechRate;
              volumeDb = viseme.volumeDb;
              peakHz = viseme.peakHz;
              f0Hz = viseme.f0Hz ?? 0;
              setActiveSpeechPhonemeEdgeAnchors(
                viseme.phonemeEdgeA,
                viseme.phonemeEdgeWA,
                viseme.phonemeEdgeB,
                viseme.phonemeEdgeWB
              );
              const aheadT = nowT + 0.2;
              if (aheadT <= chunk.endTime) {
                const ahead = sampleTimelineAtInto(
                  chunk.timeline,
                  Math.min(chunk.timeline.duration - 0.0001, Math.max(0, aheadT - chunk.startTime)),
                  sensitivityRef.current,
                  _aheadVisemeScratch,
                  verticalSensitivityRef.current,
                  horizontalSensitivityRef.current
                );
                agentAheadOpen = ahead.openness;
                agentAheadDb = ahead.volumeDb;
              } else {
                const next = liveCallChunksRef.current.find((c) => c.startTime > chunk.startTime);
                if (next && next.startTime - nowT < 0.45) {
                  agentAheadOpen = 0.3;
                  agentAheadDb = -30;
                }
              }
            }
          } else if (isLiveRef.current && speechSynthRef.current.active) {
            isPrecomputedSource = true;
            // Word-boundary + phoneme-schedule synchronized lip & tongue animation with visual lead
            const vis = sampleSpeechScheduleInto(
              speechSynthRef.current,
              performance.now(),
              sensitivityRef.current,
              visemeScratch,
              visualLeadSec,
              verticalSensitivityRef.current,
              horizontalSensitivityRef.current
            );
            targetOpen = vis.openness;
            targetSpread = vis.spread;
            targetRound = vis.roundness;
            targetTongueLift = vis.tongueLift;
            targetTongueCurl = vis.tongueCurl;
            targetTongueBlade = vis.tongueBlade;
            targetTongueProtrusion = vis.tongueProtrusion;
            targetJawTeethGap = vis.teethGap ?? vis.openness * 0.8;
            targetTongueBack = vis.tongueBack ?? 0;
            targetTongueModel = vis.tongue ?? null;
            targetLipPress = vis.lipPress;
            targetLabiodental = vis.labiodental;
            targetSpeechRate = vis.speechRate;
            volumeDb = vis.volumeDb;
            peakHz = vis.peakHz;
            f0Hz = vis.f0Hz ?? 0;
          } else if (
            isLiveRef.current &&
            audioModeRef.current === 'microphone' &&
            analyser &&
            audioCtx
          ) {
            // Live microphone (145-3800Hz speech-filtered): strict vocal-only pitch VAD + adaptive noise floor
            analyser.getFloatTimeDomainData(timeData);
            analyser.getByteFrequencyData(freqData);

            let sumSq = 0;
            let zcr = 0;
            let prev = timeData[0] || 0;
            for (let i = 0; i < timeData.length; i++) {
              const s = timeData[i];
              sumSq += s * s;
              if ((s >= 0 && prev < 0) || (s < 0 && prev >= 0)) {
                zcr++;
              }
              prev = s;
            }
            const rms = Math.sqrt(sumSq / timeData.length);
            micRawRms = rms;
            const zcrHz = ((zcr / timeData.length) * audioCtx.sampleRate) / 2;

            if (cachedFftSr !== audioCtx.sampleRate || cachedFftBins !== freqData.length) {
              cachedFftSr = audioCtx.sampleRate;
              cachedFftBins = freqData.length;
              cachedBinHz = cachedFftSr / 2 / cachedFftBins;
              const maxBin = cachedFftBins - 1;
              const range = (hzLo: number, hzHi: number, strictLo = false) => {
                const i0 = Math.max(0, strictLo ? Math.floor(hzLo / cachedBinHz) + 1 : Math.ceil(hzLo / cachedBinHz));
                const i1 = Math.min(maxBin, Math.floor(hzHi / cachedBinHz));
                return i1 >= i0 ? [i0, i1, i1 - i0 + 1] as const : [0, -1, 0] as const;
              };
              [bSpeechLo, bSpeechHi, cSpeech] = range(140, 3600);
              const [nA0, nA1, nAc] = range(40, 140);
              const [nB0, nB1, nBc] = range(4800, 8000, true);
              // Note: nA1 is strictly < 140Hz and nB0 > 4800Hz so they don't intersect speech band
              bNonLoA = nA0; bNonHiA = Math.min(nA1, bSpeechLo - 1);
              bNonLoB = Math.max(nB0, bSpeechHi + 1); bNonHiB = nB1;
              cNon = Math.max(0, bNonHiA - bNonLoA + 1) + Math.max(0, bNonHiB - bNonLoB + 1);
              void nAc; void nBc;
              [bLowLo, bLowHi, cLow] = range(190, 540);
              [bMidLo, bMidHi, cMid] = range(540, 1800, true);
              [bHighLo, bHighHi, cHigh] = range(1800, 4400, true);
              [bF1Lo, bF1Hi, cF1] = range(520, 1020);
              [bF2bLo, bF2bHi, cF2b] = range(620, 1320);
              [bF2fLo, bF2fHi, cF2f] = range(1650, 2850);
              bMaxBinNeeded = Math.max(
                bSpeechHi,
                bNonHiA,
                bNonHiB,
                bLowHi,
                bMidHi,
                bHighHi,
                bF1Hi,
                bF2bHi,
                bF2fHi
              );
              if (micFreqPrefix.length < bMaxBinNeeded + 2) {
                micFreqPrefix = new Int32Array(bMaxBinNeeded + 2);
              }
            }

            const binHz = cachedBinHz;
            let maxVal = 0;
            let maxIdx = 0;
            let speechMaxVal = 0;
            let prefAcc = 0;
            micFreqPrefix[0] = 0;
            const prefixLim = Math.min(freqData.length - 1, bMaxBinNeeded);
            for (let i = 0; i <= prefixLim; i++) {
              const val = freqData[i];
              prefAcc += val;
              micFreqPrefix[i + 1] = prefAcc;
              if (val > maxVal) {
                maxVal = val;
                maxIdx = i;
              }
              if (i >= bSpeechLo && i <= bSpeechHi && val > speechMaxVal) {
                speechMaxVal = val;
              }
            }
            for (let i = prefixLim + 1; i < freqData.length; i++) {
              const val = freqData[i];
              if (val > maxVal) {
                maxVal = val;
                maxIdx = i;
              }
            }

            const sumBand = (lo: number, hi: number): number =>
              hi >= lo && lo >= 0 && hi + 1 < micFreqPrefix.length
                ? micFreqPrefix[hi + 1] - micFreqPrefix[lo]
                : 0;

            const speechBandSum = sumBand(bSpeechLo, bSpeechHi);
            const speechBandCount = cSpeech;
            const nonSpeechSum = sumBand(bNonLoA, bNonHiA) + sumBand(bNonLoB, bNonHiB);
            const nonSpeechCount = cNon;
            const lowSum = sumBand(bLowLo, bLowHi);
            const lowCount = cLow;
            const midSum = sumBand(bMidLo, bMidHi);
            const midCount = cMid;
            const highSum = sumBand(bHighLo, bHighHi);
            const highCount = cHigh;
            const f1OpenSum = sumBand(bF1Lo, bF1Hi);
            const f1OpenCount = cF1;
            const f2BackSum = sumBand(bF2bLo, bF2bHi);
            const f2BackCount = cF2b;
            const f2FrontSum = sumBand(bF2fLo, bF2fHi);
            const f2FrontCount = cF2f;

            const lowNorm = lowCount > 0 ? lowSum / lowCount / 255 : 0;
            const midNorm = midCount > 0 ? midSum / midCount / 255 : 0;
            const highNorm = highCount > 0 ? highSum / highCount / 255 : 0;
            const f1OpenNorm = f1OpenCount > 0 ? f1OpenSum / f1OpenCount / 255 : 0;
            const f2BackNorm = f2BackCount > 0 ? f2BackSum / f2BackCount / 255 : 0;
            const f2FrontNorm = f2FrontCount > 0 ? f2FrontSum / f2FrontCount / 255 : 0;
            const speechMean = speechBandCount > 0 ? speechBandSum / speechBandCount : 0;
            const nonSpeechMean = nonSpeechCount > 0 ? nonSpeechSum / nonSpeechCount : 0;

            // Pitch periodicity in human vocal range (85Hz..340Hz) + formant crest prominence
            let pitchCorr = 0;
            if (rms > 0.0022) {
              const minLag = Math.max(4, Math.floor(audioCtx.sampleRate / 340));
              const maxLag = Math.min(timeData.length - 16, Math.floor(audioCtx.sampleRate / 85));
              const lagStep = Math.max(1, Math.floor((maxLag - minLag) / 30));
              const stride = audioCtx.sampleRate >= 40000 ? 4 : 3;
              let bestLag = minLag;
              for (let lag = minLag; lag <= maxLag; lag += lagStep) {
                let dot = 0;
                let e0 = 0;
                let e1 = 0;
                const lim = timeData.length - lag;
                for (let j = 0; j < lim; j += stride) {
                  const a = timeData[j];
                  const b = timeData[j + lag];
                  dot += a * b;
                  e0 += a * a;
                  e1 += b * b;
                }
                const denom = Math.sqrt(e0 * e1);
                if (denom > 1e-7) {
                  const c = dot / denom;
                  if (c > pitchCorr) {
                    pitchCorr = c;
                    bestLag = lag;
                  }
                }
              }
              if (lagStep > 1 && pitchCorr > 0.16) {
                const refStep = Math.max(1, lagStep >> 1);
                const refLo = Math.max(minLag, bestLag - lagStep);
                const refHi = Math.min(maxLag, bestLag + lagStep);
                for (let lag = refLo; lag <= refHi; lag += refStep) {
                  let dot = 0;
                  let e0 = 0;
                  let e1 = 0;
                  const lim = timeData.length - lag;
                  for (let j = 0; j < lim; j += stride) {
                    const a = timeData[j];
                    const b = timeData[j + lag];
                    dot += a * b;
                    e0 += a * a;
                    e1 += b * b;
                  }
                  const denom = Math.sqrt(e0 * e1);
                  if (denom > 1e-7) {
                    const c = dot / denom;
                    if (c > pitchCorr) pitchCorr = c;
                  }
                }
              }
            }

            const formantCrest = speechMean > 1 ? speechMaxVal / speechMean : 0;
            const speechConcentration = speechMean / Math.max(2, speechMean + nonSpeechMean * 1.4);
            const pitchScore = Math.max(0, Math.min(1, (pitchCorr - 0.24) / 0.28));
            const crestScore = Math.max(0, Math.min(1, (formantCrest - 1.75) / 1.8));
            const bandScore = Math.max(0, Math.min(1, (speechConcentration - 0.38) / 0.34));
            const vocalConfidence = pitchScore * 0.56 + crestScore * 0.24 + bandScore * 0.20;

            // Adaptive background floor: slowly learns ambient noise/steady BGM when not speaking
            if (vocalConfidence < 0.30 || rms < micNoiseFloorRef.current * 1.25) {
              const alphaFloor = rms < micNoiseFloorRef.current ? 0.16 : 0.03;
              micNoiseFloorRef.current = Math.max(
                0.0025,
                Math.min(0.09, micNoiseFloorRef.current + (rms - micNoiseFloorRef.current) * alphaFloor)
              );
            }

            const effectiveMicFloor = Math.max(0.0032, micNoiseFloorRef.current * 1.30);
            const cleanVocalRms = Math.max(0, rms - effectiveMicFloor);

            if ((vocalConfidence >= 0.18 && cleanVocalRms > 0.0008) || cleanVocalRms > 0.006) {
              micVoicedHoldUntilRef.current = nowMs + 180;
            }
            const isVocalActive =
              (vocalConfidence >= 0.16 || nowMs <= micVoicedHoldUntilRef.current || cleanVocalRms > 0.006) &&
              cleanVocalRms > 0.0006;
            const micGateRate = isVocalActive ? 0.98 : 0.45;
            const micGateAlpha = 1 - Math.pow(1 - micGateRate, dtFrames);
            micVocalGateRef.current +=
              ((isVocalActive ? 1 : 0) - micVocalGateRef.current) * micGateAlpha;

            const micOnsetFlux = Math.max(0, cleanVocalRms - micPrevRmsRef.current);
            micPrevRmsRef.current = cleanVocalRms;
            const onsetPunch = Math.min(0.14, micOnsetFlux * 3.4);
            const f1OpenBoost = Math.max(0, Math.min(0.22, (f1OpenNorm - lowNorm * 0.45) * 0.38));
            const instMicOpen =
              Math.min(1, (Math.pow(cleanVocalRms * 7.2, 0.72) + onsetPunch) * (0.94 + f1OpenBoost)) *
              micVocalGateRef.current;
            const micEnvDamp = Math.max(
              0,
              Math.min(1, mouthDampingRef.current * 0.32 + smoothingRef.current * 0.14)
            );
            const micEnvDiff = instMicOpen - micOpenEnvRef.current;
            if (micEnvDamp <= 0.04) {
              micOpenEnvRef.current = instMicOpen;
            } else if (Math.abs(micEnvDiff) > 0.002 * micEnvDamp) {
              const micEnvRate =
                micEnvDiff > 0
                  ? 0.97 - micEnvDamp * 0.14
                  : 0.93 - micEnvDamp * 0.18;
              const micEnvAlpha = 1 - Math.pow(1 - micEnvRate, dtFrames);
              micOpenEnvRef.current += micEnvDiff * micEnvAlpha;
            }
            const baseMicOpen = micOpenEnvRef.current;
            const spreadMask = smoothstep01((baseMicOpen - 0.025) / 0.085);
            const micFormantDenom = Math.max(0.05, lowNorm + f1OpenNorm + f2BackNorm + f2FrontNorm);
            const rawSpreadEst =
              spreadMask > 0
                ? Math.max(
                    -0.92,
                    Math.min(
                      0.92,
                      ((f2FrontNorm - f2BackNorm * 0.55) / micFormantDenom) * 1.55 +
                        (highNorm - lowNorm * 0.40) * 0.78 +
                        (zcrHz - 1300) / 4200
                    )
                  ) * spreadMask
                : 0;
            const rawRoundEst =
              spreadMask > 0
                ? Math.max(
                    0,
                    Math.min(
                      1,
                      (((f2BackNorm * 0.96 + lowNorm * 0.52 - f2FrontNorm * 0.88 - f1OpenNorm * 0.26) /
                        micFormantDenom) -
                        0.10) *
                        2.42 *
                        (1 - Math.max(0, rawSpreadEst) * 1.35)
                    )
                  ) * spreadMask
                : 0;
            targetOpen = Math.max(
              0,
              Math.min(
                1,
                applyDynamicSensitivityCurve(baseMicOpen, sensitivityRef.current) *
                  Math.max(0, verticalSensitivityRef.current)
              )
            );
            const shapeOpen = Math.max(targetOpen, baseMicOpen * 0.72);
            const shapeFade = smoothstep01((shapeOpen - 0.025) / 0.095);
            const hMicSens = Math.max(0, horizontalSensitivityRef.current);
            targetSpread = applyHorizontalSpread(rawSpreadEst * shapeFade, hMicSens);
            targetRound = applyHorizontalRoundness(rawRoundEst * shapeFade, hMicSens);
            const micActiveFade = Math.min(1, Math.max(0, (targetOpen - 0.04) / 0.08));
            const micOpenAtten =
              targetOpen > 0.62 ? Math.max(0.22, 1 - (targetOpen - 0.62) * 1.65) : 1;
            const micVowelFloorSupp = Math.max(
              0.15,
              Math.min(1, 1 - Math.max(0, lowNorm - highNorm * 0.85 - 0.36) * 1.9)
            );
            const rawMicRetroflex =
              micActiveFade > 0
                ? Math.max(
                    0,
                    Math.min(
                      0.94,
                      (midNorm - lowNorm * 0.4 - 0.06) *
                        2.15 *
                        (1 - Math.max(0, targetSpread) * 1.5) *
                        (1 - targetRound * 0.5) *
                        micOpenAtten *
                        micActiveFade
                    )
                  )
                : 0;
            const rawMicPalatal =
              micActiveFade > 0
                ? Math.max(
                    0,
                    Math.min(
                      0.9,
                      (Math.max(0, highNorm - lowNorm * 0.28) * 1.05 +
                        Math.max(0, targetSpread) * 1.15) *
                        (1 - targetRound * 0.82) *
                        micOpenAtten *
                        micActiveFade
                    )
                  )
                : 0;
            const rawMicAlveolar =
              micActiveFade > 0
                ? Math.max(
                    0,
                    Math.min(
                      0.95,
                      (((zcrHz - 1020) / 1700) * (1 - targetRound * 0.78) +
                        highNorm * 0.45 +
                        midNorm * 0.25) *
                        micOpenAtten *
                        micVowelFloorSupp *
                        micActiveFade
                    )
                  )
                : 0;
            const micRetroWin = rawMicRetroflex > rawMicPalatal * 0.92 ? 1 : 0.38;
            const micPalWin = rawMicPalatal > rawMicRetroflex * 1.08 ? 1 : 0.42;
            const rawMicLift = Math.max(rawMicAlveolar, rawMicRetroflex * micRetroWin * 0.92);
            targetTongueCurl = Math.max(
              0,
              Math.min(1, (rawMicRetroflex * micRetroWin - 0.08) / 0.64)
            );
            targetTongueBlade = rawMicPalatal * micPalWin;
            targetTongueLift = Math.max(
              0,
              Math.min(1, (rawMicLift - 0.10) / 0.62)
            );
            targetTongueProtrusion = 0; // Never protrude tongue unprompted in raw mic mode
            targetJawTeethGap = targetOpen * 0.8;
            if (sensitivityRef.current > 0.05 && targetOpen < 0.085 && smoothOpenRef.current > 0.13) {
              micStopHoldRef.current = Math.min(2, micStopHoldRef.current + 1);
            } else {
              micStopHoldRef.current = 0;
            }
            const stopDropSlope = Math.max(0, Math.min(1, (micPrevOpenRef.current - targetOpen - 0.015) / 0.065));
            const stopLowGate = Math.max(0, Math.min(1, (0.115 - targetOpen) / 0.075));
            const stopHoldGate = micStopHoldRef.current > 0 ? Math.min(1, micStopHoldRef.current * 0.55) : 0;
            targetLipPress =
              sensitivityRef.current > 0.05 && smoothOpenRef.current > 0.12
                ? 0.74 * stopLowGate * Math.max(stopDropSlope, stopHoldGate)
                : 0;
            const labioOpenGate =
              Math.max(0, Math.min(1, (targetOpen - 0.03) / 0.04)) *
              Math.max(0, Math.min(1, (0.28 - targetOpen) / 0.10));
            const labioHighGate = Math.max(0, Math.min(1, (highNorm - 0.39) / 0.14));
            targetLabiodental = sensitivityRef.current > 0.05 ? 0.72 * labioOpenGate * labioHighGate : 0;
            const micFlux = Math.abs(targetOpen - micPrevOpenRef.current) / Math.max(0.01, dtMs / 1000);
            micPrevOpenRef.current = targetOpen;
            if (targetOpen > 0.05) {
              const instRate = Math.max(0.7, Math.min(1.75, micFlux / 3.4));
              const micRateAlpha = 1 - Math.pow(1 - 0.22, dtFrames);
              micRateRef.current += (instRate - micRateRef.current) * micRateAlpha;
            }
            targetSpeechRate = micRateRef.current;

            volumeDb =
              rms > 0.001 ? Math.max(-60, Math.round(20 * Math.log10(rms))) : -60;
            peakHz = maxVal > 18 ? Math.round(maxIdx * binHz) : 0;
          } else if (
            micActiveRef.current &&
            analyser &&
            audioCtx &&
            audioModeRef.current !== 'livecall' &&
            !document.hidden &&
            nowMs - lastMicTelemetryPush >= 42
          ) {
            analyser.getFloatTimeDomainData(timeData);
            let sumSq = 0;
            let count = 0;
            for (let i = 0; i < timeData.length; i += 4) {
              const s = timeData[i];
              sumSq += s * s;
              count++;
            }
            micRawRms = Math.sqrt(sumSq / Math.max(1, count));
          }

          // Velocity-adaptive One-Euro + slew-limited mouth smoothing:
          // - Tunable via Smoothing, Jaw Response (mouthResponse), and Anti-Jitter Damping (mouthDamping)
          // - Eliminates excess lag by default while preserving anti-ghosting protections
          const s = smoothingRef.current;
          const resp = Math.max(0.5, Math.min(2.5, mouthResponseRef.current));
          const damp = Math.max(0, Math.min(1, mouthDampingRef.current));
          const rateGain = Math.max(0.65, Math.min(1.85, targetSpeechRate));
          const dtSec = dtMs / 1000;
          const clampedVelDt = Math.max(0.008, Math.min(0.042, dtSec));
          smoothedVelDtSec += (clampedVelDt - smoothedVelDtSec) * 0.25;
          const trSpringScale = getParamValue('mouth.transition.springScale');
          const trLeadSec = getParamValue('mouth.transition.leadMs') / 1000;
          const trFastFollow = getParamValue('mouth.transition.fastFollow');
          const dynOpenMinCut = getParamValue('mouth.dynamics.openMinCut');
          const dynShapeMinCut = getParamValue('mouth.dynamics.shapeMinCut');
          const dynOpenBeta = getParamValue('mouth.dynamics.openBeta');
          const dynOpenMaxStep = getParamValue('mouth.dynamics.openMaxStep');
          const dynSoftCloseRatio = getParamValue('mouth.dynamics.softCloseRatio');
          const dynBilabialSnap = getParamValue('mouth.dynamics.bilabialSnap');
          const dynTongueSpeed = getParamValue('mouth.dynamics.tongueSpeed');
          const dynSpreadAtk = getParamValue('mouth.dynamics.spreadAttackOmega');
          const dynSpreadRel = getParamValue('mouth.dynamics.spreadReleaseOmega');
          const dynRoundAtk = getParamValue('mouth.dynamics.roundAttackOmega');
          const dynRoundRel = getParamValue('mouth.dynamics.roundReleaseOmega');
          const dynSpringVMax = getParamValue('mouth.dynamics.springVMax');
          const fastRateBoost = 1 + Math.max(0, rateGain - 1.0) * 0.65 * trFastFollow;
          const fastBrakeKeep = Math.max(0, 1 - trFastFollow * 0.75);
          const baseEffS = isPrecomputedSource ? s * 0.32 : s * 0.78;
          // Preserve baseline smoothing floor while relaxing cap at fast speech rates so rapid syllables track cleanly
          const effS = Math.max(
            0,
            baseEffS / Math.pow(Math.min(1.22 + 0.65 * trFastFollow, rateGain), 0.35)
          );
          const fastJitterMix = smoothstep01((rateGain - 1.14) / 0.52);
          const dtAlpha = (alpha60: number) =>
            1 - Math.pow(1 - Math.min(0.995, Math.max(0.02, alpha60)), dtFrames);
          const oneEuroAlpha = (cutoffHz: number) => {
            const r = 2 * Math.PI * cutoffHz * dtSec;
            return r / (r + 1);
          };

          // Coarticulatory lateral damping at fast speeds eases out as fastFollow rises
          // so rapid connected syllables keep full spread/round targets without mushing.
          const fastShapeDamp =
            1 -
            Math.min(0.08, Math.max(0, rateGain - 1.25) * 0.16) *
              (0.45 + 0.55 * damp) *
              Math.max(0, 1 - trFastFollow * 0.85);
          const adjTargetSpread = targetSpread * fastShapeDamp;
          const adjTargetRound = targetRound * fastShapeDamp;

          const baseDCutoff = isPrecomputedSource ? 21 : 19;
          const dAlpha = oneEuroAlpha(
            (baseDCutoff * (1 - fastJitterMix * 0.14 * fastBrakeKeep)) *
              Math.max(0.82, Math.min(1.45, resp)) *
              Math.min(1.45, fastRateBoost)
          );
          const reversalBoost = 1.35 - fastJitterMix * 0.22 * fastBrakeKeep;
          const velState = smoothVelRef.current;
          const prevTgt = smoothPrevTargetRef.current;
          const reversalVelScale =
            (isPrecomputedSource ? 1 - damp * 0.18 : 1 - damp * 0.22) *
            (1 - fastJitterMix * (0.16 + 0.10 * damp) * fastBrakeKeep);
          const fastVelDamp = 1 - fastJitterMix * (0.14 + 0.10 * damp) * fastBrakeKeep;

          const smoothGain = Math.max(
            0.52,
            (1.10 + (resp - 1.0) * 0.62) * (1 - effS * 0.58) * (1 - damp * 0.16)
          );
          const precompCutoffBoost = 1.0;
          const smooth01 = (e0: number, e1: number, x: number) => {
            const t = (x - e0) / (e1 - e0);
            const c = t <= 0 ? 0 : t >= 1 ? 1 : t;
            return c * c * (3 - 2 * c);
          };
          const openDiffClose = smoothOpenRef.current - targetOpen;
          const bilabCloseW =
            smooth01(0.28, 0.56, targetLipPress) * smooth01(0.0, 0.08, openDiffClose);
          const bilabReleaseW =
            smooth01(0.22, 0.46, smoothLipPressRef.current) *
            (1 - smooth01(0.22, 0.44, targetLipPress)) *
            smooth01(0.0, 0.08, -openDiffClose);
          const softCloseW =
            (1 - bilabCloseW) *
            smooth01(0.0, 0.08, openDiffClose) *
            (1 - smooth01(0.24, 0.48, targetLipPress));
          // Preserve velvety closing into real pauses, while keeping rapid connected-speech dips crisp
          const valleyCrispMix = Math.max(0, Math.min(1, (targetOpen - 0.04) / 0.13));
          const rateCrispMix = Math.max(0, Math.min(1, (rateGain - 0.95) / 0.30));
          const softCloseCut =
            (dynSoftCloseRatio + 0.18 * Math.max(valleyCrispMix * 0.72, rateCrispMix * 0.85)) *
            (1 - fastJitterMix * 0.12);
          const openClosingCutoffScale = 1.0 + (softCloseCut - 1.0) * softCloseW;
          // Gently raise min cutoff up to ~1.20x for crispness and plateau smoothly above it (never subtract below baseline)
          const minCutRateBump =
            Math.min(0.24, Math.max(0, rateGain - 1.0)) * 4.2;
          const openMinCut =
            ((isPrecomputedSource ? dynOpenMinCut : Math.max(8, dynOpenMinCut - 2.0)) + minCutRateBump) *
            smoothGain *
            precompCutoffBoost *
            fastRateBoost;
          const neutralOpenBeta = dynOpenBeta * fastVelDamp;
          const softCloseBeta = dynOpenBeta * (2.9 / 3.5) * fastVelDamp;
          const blendedOpenBetaBase =
            neutralOpenBeta +
            (softCloseBeta - neutralOpenBeta) * softCloseW +
            (4.3 * dynBilabialSnap - neutralOpenBeta) * bilabReleaseW +
            (4.9 * dynBilabialSnap - neutralOpenBeta) * bilabCloseW;
          const openBeta = blendedOpenBetaBase * resp;
          const cappedStepRate = Math.min(1.32 + 0.55 * trFastFollow, rateGain);
          const baseOpenStep = isPrecomputedSource ? dynOpenMaxStep : dynOpenMaxStep + 0.01;
          const softCloseStep = 0.19 + 0.045 * valleyCrispMix;
          const blendedOpenStepBase =
            baseOpenStep +
            (softCloseStep - baseOpenStep) * softCloseW +
            (0.32 * dynBilabialSnap - baseOpenStep) * bilabReleaseW +
            (0.34 * dynBilabialSnap - baseOpenStep) * bilabCloseW;
          const openMaxStep =
            (blendedOpenStepBase + 0.055 * cappedStepRate) *
            (0.68 + 0.44 * resp) *
            (1.06 - 0.16 * damp) *
            Math.min(1.6, fastRateBoost);
          const shapeMinCut =
            ((isPrecomputedSource ? dynShapeMinCut : Math.max(6, dynShapeMinCut - 1.0)) + minCutRateBump * 0.75) *
            smoothGain *
            precompCutoffBoost *
            fastRateBoost *
            (1.0 - 0.15 * softCloseW);

          // Anatomically staggered tongue responsiveness: tip (lift/protrusion) > curl > blade/dorsum
          const tongueUpW = smooth01(-0.04, 0.04, targetTongueLift - smoothTongueLiftRef.current);
          const tAlphaUp = Math.max(0.48, Math.min(0.94, (0.82 - effS * 0.22) * (0.88 + 0.12 * resp) * dynTongueSpeed));
          const tAlphaDn = Math.max(0.38, Math.min(0.88, (0.72 - effS * 0.22) * (0.88 + 0.12 * resp) * dynTongueSpeed));
          const tongueAlpha = dtAlpha(tAlphaDn + (tAlphaUp - tAlphaDn) * tongueUpW);
          const tongueProtAlpha = dtAlpha(
            Math.max(0.44, Math.min(0.90, (0.78 - effS * 0.20) * (0.88 + 0.12 * resp) * dynTongueSpeed))
          );
          const tongueCurlAlpha = dtAlpha(
            Math.max(0.40, Math.min(0.88, (0.74 - effS * 0.20) * (0.88 + 0.12 * resp) * dynTongueSpeed))
          );
          const tongueBladeAlpha = dtAlpha(
            Math.max(0.36, Math.min(0.84, (0.67 - effS * 0.20) * (0.88 + 0.12 * resp) * dynTongueSpeed))
          );
          const maxTongueStep = Math.min(0.4, 0.22 * rateGain * (0.65 + 0.38 * resp) * dynTongueSpeed * dtFrames);
          const dampLimited = (cur: number, target: number, alpha: number) =>
            cur + softClampStep((target - cur) * alpha, maxTongueStep);

          const before = {
            open: smoothOpenOutRef.current,
            lift: smoothTongueLiftRef.current,
            curl: smoothTongueCurlRef.current,
            blade: smoothTongueBladeRef.current,
            prot: smoothTongueProtrusionRef.current,
            gap: _smoothJawTeethGap,
            back: _smoothTongueBack,
            tongue: { ..._smoothTongue },
            press: smoothLipPressRef.current,
            labio: smoothLabiodentalRef.current,
          };

          if (isLiveRef.current) {
            // Only bypass muscular C1 smoothing when explicitly set to raw 0-smoothing / 0-damping / ultra-response;
            // otherwise keep a high-cutoff C1 filter so chunk/phoneme/word transitions stay fluid and unhurried.
            if (s <= 0.005 && damp <= 0.02 && resp >= 2.3) {
              smoothOpenRef.current = targetOpen;
              smoothOpenOutRef.current = targetOpen;
              smoothSpreadRef.current = adjTargetSpread;
              smoothRoundRef.current = adjTargetRound;
              smoothTongueLiftRef.current = targetTongueLift;
              smoothTongueCurlRef.current = targetTongueCurl;
              smoothTongueBladeRef.current = targetTongueBlade;
              smoothTongueProtrusionRef.current = targetTongueProtrusion;
              _smoothJawTeethGap = targetJawTeethGap;
              _smoothTongueBack = targetTongueBack;
              if (targetTongueModel) Object.assign(_smoothTongue, targetTongueModel);
              smoothLipPressRef.current = targetLipPress;
              smoothLabiodentalRef.current = targetLabiodental;
              velState.open = 0;
              velState.spread = 0;
              velState.round = 0;
              velState.lipPress = 0;
              velState.labiodental = 0;
              prevTgt.open = targetOpen;
              prevTgt.spread = adjTargetSpread;
              prevTgt.round = adjTargetRound;
              prevTgt.lipPress = targetLipPress;
              prevTgt.labiodental = targetLabiodental;
              _tongueVel.lift = 0;
              _tongueVel.curl = 0;
              _tongueVel.blade = 0;
              _tongueVel.prot = 0;
              _tongueVel.gap = 0;
              _tongueVel.back = 0;
              _tonguePrev.lift = targetTongueLift;
              _tonguePrev.curl = targetTongueCurl;
              _tonguePrev.blade = targetTongueBlade;
              _tonguePrev.prot = targetTongueProtrusion;
              _tonguePrev.gap = targetJawTeethGap;
              _tonguePrev.back = targetTongueBack;
            } else {
              stepOneEuroInto(
                smoothOpenRef.current,
                targetOpen,
                prevTgt.open,
                velState.open,
                smoothedVelDtSec,
                dtSec,
                dtFrames,
                dAlpha,
                reversalVelScale,
                openMinCut * openClosingCutoffScale,
                openBeta,
                openMaxStep,
                reversalBoost + (1.35 - reversalBoost) * bilabCloseW
              );
              smoothOpenRef.current = _oneEuroOut.next;
              velState.open = _oneEuroOut.vel;
              prevTgt.open = targetOpen;
              // Minimal stage-2 polish without double phase lag (smoothly blended into bilabial seal)
              const baseStage2 =
                ((isPrecomputedSource ? 0.995 : 0.97) - damp * 0.05) *
                (1 - fastJitterMix * 0.05);
              const softCloseStage2 =
                (0.92 + 0.05 * valleyCrispMix - damp * 0.07) *
                (1 - fastJitterMix * 0.05);
              const rawStage2 =
                baseStage2 +
                (softCloseStage2 - baseStage2) * softCloseW +
                (1.0 - baseStage2) * bilabCloseW;
              const openStage2Alpha = dtAlpha(Math.max(0.76, Math.min(1.0, rawStage2)));
              smoothOpenOutRef.current +=
                (smoothOpenRef.current - smoothOpenOutRef.current) * openStage2Alpha;

              // Horizontal channels use a critically-damped spring instead of
              // One-Euro: corner travel accelerates gradually, is speed-capped
              // softly, settles without overshoot, and carried velocity picks
              // up the next phoneme mid-stroke. Precomputed timelines are
              // already C2 spring-smoothed offline, so track them crisply
              // without stacking ~83ms of extra causal lag.
              const horizScale =
                (isPrecomputedSource ? 2.35 : 1.85) *
                trSpringScale *
                (0.78 + 0.34 * resp) *
                (1 - 0.16 * damp) *
                (1 - 0.18 * effS) *
                (0.94 + 0.18 * Math.min(rateGain, 1.85)) *
                fastRateBoost;
              const horizLeadSec = trLeadSec;
              _spreadSpring.x = smoothSpreadRef.current;
              _spreadSpring.v = velState.spread;
              _spreadSpringOpts.attackOmega = dynSpreadAtk;
              _spreadSpringOpts.releaseOmega = dynSpreadRel;
              _spreadSpringOpts.vMax = SPREAD_SPRING.vMax * dynSpringVMax;
              _spreadSpringOpts.omegaScale = horizScale * (1 + 1.1 * bilabCloseW * dynBilabialSnap);
              _spreadSpringOpts.targetVel = (adjTargetSpread - prevTgt.spread) / smoothedVelDtSec;
              _spreadSpringOpts.leadSec = horizLeadSec;
              stepHorizontalSpring(_spreadSpring, adjTargetSpread, dtSec, _spreadSpringOpts);
              smoothSpreadRef.current = _spreadSpring.x;
              velState.spread = _spreadSpring.v;
              prevTgt.spread = adjTargetSpread;

              _roundSpring.x = smoothRoundRef.current;
              _roundSpring.v = velState.round;
              _roundSpringOpts.attackOmega = dynRoundAtk;
              _roundSpringOpts.releaseOmega = dynRoundRel;
              _roundSpringOpts.vMax = ROUND_SPRING.vMax * dynSpringVMax;
              _roundSpringOpts.omegaScale = horizScale * (1 + 0.7 * bilabCloseW * dynBilabialSnap);
              _roundSpringOpts.targetVel = (adjTargetRound - prevTgt.round) / smoothedVelDtSec;
              _roundSpringOpts.leadSec = horizLeadSec;
              stepHorizontalSpring(_roundSpring, adjTargetRound, dtSec, _roundSpringOpts);
              smoothRoundRef.current = _roundSpring.x;
              velState.round = _roundSpring.v;
              prevTgt.round = adjTargetRound;

              const maxTongueOeStep = Math.min(0.42, (0.24 + 0.06 * rateGain) * (0.68 + 0.42 * resp));
              // Velocity-adaptive anatomically staggered tongue kinematics:
              // agile tip (d/t/n/l) > protrusion/curl (th, zh/ch/sh/r) > blade (j/q/x) > heavy dorsum/root (g/k/h/-ng)
              stepOneEuroInto(
                smoothTongueLiftRef.current,
                targetTongueLift,
                _tonguePrev.lift,
                _tongueVel.lift,
                smoothedVelDtSec,
                dtSec,
                dtFrames,
                dAlpha,
                reversalVelScale,
                shapeMinCut * 1.18,
                2.8 * resp,
                maxTongueOeStep * 1.08
              );
              smoothTongueLiftRef.current = _oneEuroOut.next;
              _tongueVel.lift = _oneEuroOut.vel;
              _tonguePrev.lift = targetTongueLift;

              stepOneEuroInto(
                smoothTongueCurlRef.current,
                targetTongueCurl,
                _tonguePrev.curl,
                _tongueVel.curl,
                smoothedVelDtSec,
                dtSec,
                dtFrames,
                dAlpha,
                reversalVelScale,
                shapeMinCut * 1.05,
                2.3 * resp,
                maxTongueOeStep * 0.96
              );
              smoothTongueCurlRef.current = _oneEuroOut.next;
              _tongueVel.curl = _oneEuroOut.vel;
              _tonguePrev.curl = targetTongueCurl;

              stepOneEuroInto(
                smoothTongueBladeRef.current,
                targetTongueBlade,
                _tonguePrev.blade,
                _tongueVel.blade,
                smoothedVelDtSec,
                dtSec,
                dtFrames,
                dAlpha,
                reversalVelScale,
                shapeMinCut * 0.94,
                1.9 * resp,
                maxTongueOeStep * 0.88
              );
              smoothTongueBladeRef.current = _oneEuroOut.next;
              _tongueVel.blade = _oneEuroOut.vel;
              _tonguePrev.blade = targetTongueBlade;

              stepOneEuroInto(
                smoothTongueProtrusionRef.current,
                targetTongueProtrusion,
                _tonguePrev.prot,
                _tongueVel.prot,
                smoothedVelDtSec,
                dtSec,
                dtFrames,
                dAlpha,
                reversalVelScale,
                shapeMinCut * 1.12,
                2.6 * resp,
                maxTongueOeStep * 1.02
              );
              smoothTongueProtrusionRef.current = _oneEuroOut.next;
              _tongueVel.prot = _oneEuroOut.vel;
              _tonguePrev.prot = targetTongueProtrusion;

              stepOneEuroInto(
                _smoothJawTeethGap,
                targetJawTeethGap,
                _tonguePrev.gap,
                _tongueVel.gap,
                smoothedVelDtSec,
                dtSec,
                dtFrames,
                dAlpha,
                reversalVelScale,
                openMinCut,
                3.0 * resp,
                openMaxStep
              );
              _smoothJawTeethGap = _oneEuroOut.next;
              _tongueVel.gap = _oneEuroOut.vel;
              _tonguePrev.gap = targetJawTeethGap;

              stepOneEuroInto(
                _smoothTongueBack,
                targetTongueBack,
                _tonguePrev.back,
                _tongueVel.back,
                smoothedVelDtSec,
                dtSec,
                dtFrames,
                dAlpha,
                reversalVelScale,
                shapeMinCut * 0.86,
                1.6 * resp,
                maxTongueOeStep * 0.82
              );
              _smoothTongueBack = _oneEuroOut.next;
              _tongueVel.back = _oneEuroOut.vel;
              _tonguePrev.back = targetTongueBack;
              {
                // Four-point tongue: tip articulator fastest, body slowest.
                const tm = targetTongueModel;
                _tongueTarget.tipUp = tm ? tm.tipUp : targetTongueLift;
                _tongueTarget.tipFront = tm ? tm.tipFront : 0.55 + targetTongueProtrusion * 0.45;
                _tongueTarget.bladeUp = tm ? tm.bladeUp : targetTongueBlade;
                _tongueTarget.bodyUp = tm ? tm.bodyUp : Math.max(targetTongueBack, targetTongueBlade * 0.75);
                _tongueTarget.bodyFront = tm ? tm.bodyFront : 0.5 + targetTongueBlade * 0.4 - targetTongueBack * 0.45;
                _tongueTarget.curl = tm ? tm.curl : targetTongueCurl;
                _tongueTarget.groove = tm ? tm.groove : 0;
                _tongueTarget.lateral = tm ? tm.lateral : 0;
                stepTongueSpring(_smoothTongue, _tongueSpringVel, _tongueTarget, dtSec,
                  dynTongueSpeed * (0.7 + 0.3 * resp) * Math.min(1.4, Math.max(1, rateGain)));
              }

              stepOneEuroInto(
                smoothLipPressRef.current,
                targetLipPress,
                prevTgt.lipPress,
                velState.lipPress,
                smoothedVelDtSec,
                dtSec,
                dtFrames,
                dAlpha,
                reversalVelScale,
                openMinCut * 1.22,
                3.6,
                0.48 + 0.1 * rateGain
              );
              smoothLipPressRef.current = _oneEuroOut.next;
              velState.lipPress = _oneEuroOut.vel;
              prevTgt.lipPress = targetLipPress;

              stepOneEuroInto(
                smoothLabiodentalRef.current,
                targetLabiodental,
                prevTgt.labiodental,
                velState.labiodental,
                smoothedVelDtSec,
                dtSec,
                dtFrames,
                dAlpha,
                reversalVelScale,
                openMinCut * 1.16,
                3.1,
                0.44 + 0.1 * rateGain
              );
              smoothLabiodentalRef.current = _oneEuroOut.next;
              velState.labiodental = _oneEuroOut.vel;
              prevTgt.labiodental = targetLabiodental;
            }
            if (isSmoothedSource) {
              // The timeline is already shaped with no lag. Replace the heavier
              // causal result with a light follow that tracks the user sliders.
              const tau = (0.004 + 0.016 * s + 0.008 * damp) / Math.max(0.5, resp);
              const go = (cur: number, target: number, k = 1) => lightFollow(cur, target, tau * k, dtSec);
              smoothOpenRef.current = smoothOpenOutRef.current = go(before.open, targetOpen);
              smoothTongueLiftRef.current = go(before.lift, targetTongueLift, 0.7);
              smoothTongueCurlRef.current = go(before.curl, targetTongueCurl);
              smoothTongueBladeRef.current = go(before.blade, targetTongueBlade);
              smoothTongueProtrusionRef.current = go(before.prot, targetTongueProtrusion);
              _smoothJawTeethGap = go(before.gap, targetJawTeethGap);
              _smoothTongueBack = go(before.back, targetTongueBack);
              if (targetTongueModel) {
                for (const key of Object.keys(_smoothTongue) as (keyof TongueArticulation)[]) {
                  _smoothTongue[key] = go(before.tongue[key], targetTongueModel[key], 0.8);
                  _tongueSpringVel[key] = 0;
                }
              }
              smoothLipPressRef.current = go(before.press, targetLipPress, 0.5);
              smoothLabiodentalRef.current = go(before.labio, targetLabiodental, 0.5);
            }
          } else if (oralDebugActiveRef.current) {
            if (oralDebugAutoCycleRef.current) {
              const p = sampleNaturalOralAutoCycleInto(
                nowMs,
                oralAutoCycleScratchRef.current
              );
              smoothOpenRef.current = p.openness;
              smoothOpenOutRef.current = p.openness;
              smoothSpreadRef.current = p.spread;
              smoothRoundRef.current = p.roundness;
              smoothTongueLiftRef.current = p.tongueLift;
              smoothTongueCurlRef.current = p.tongueCurl;
              smoothTongueBladeRef.current = p.tongueBlade;
              smoothTongueProtrusionRef.current = p.tongueProtrusion;
              smoothLipPressRef.current = p.lipPress;
              smoothLabiodentalRef.current = p.labiodental;
              _smoothJawTeethGap = p.teethGap ?? p.openness * 0.8;
            } else {
              const p = oralDebugParamsRef.current;
              smoothOpenRef.current = p.openness;
              smoothOpenOutRef.current = p.openness;
              smoothSpreadRef.current = p.spread;
              smoothRoundRef.current = p.roundness;
              smoothTongueLiftRef.current = p.tongueLift;
              smoothTongueCurlRef.current = p.tongueCurl;
              smoothTongueBladeRef.current = p.tongueBlade;
              smoothTongueProtrusionRef.current = p.tongueProtrusion;
              smoothLipPressRef.current = p.lipPress;
              smoothLabiodentalRef.current = p.labiodental;
              if (p.tongue) Object.assign(_smoothTongue, p.tongue);
              _smoothJawTeethGap = p.teethGap ?? p.openness * 0.8;
              _smoothTongueBack = p.tongueBack ?? 0;
            }
          } else {
            smoothOpenRef.current = 0;
            smoothOpenOutRef.current = 0;
            micOpenEnvRef.current = 0;
            micPrevRmsRef.current = 0;
            smoothSpreadRef.current = 0;
            smoothRoundRef.current = 0;
            smoothTongueLiftRef.current = 0.04;
            smoothTongueCurlRef.current = 0;
            smoothTongueBladeRef.current = 0;
            smoothTongueProtrusionRef.current = 0;
            _smoothJawTeethGap = 0;
            _smoothTongueBack = 0;
            Object.assign(_smoothTongue, REST_TONGUE);
            for (const key of Object.keys(_tongueSpringVel) as (keyof TongueArticulation)[]) _tongueSpringVel[key] = 0;
            smoothLipPressRef.current = 0;
            smoothLabiodentalRef.current = 0;
            velState.open = 0;
            velState.spread = 0;
            velState.round = 0;
            velState.lipPress = 0;
            velState.labiodental = 0;
            prevTgt.open = 0;
            prevTgt.spread = 0;
            prevTgt.round = 0;
            prevTgt.lipPress = 0;
            prevTgt.labiodental = 0;
            _tongueVel.lift = 0;
            _tongueVel.curl = 0;
            _tongueVel.blade = 0;
            _tongueVel.prot = 0;
            _tongueVel.gap = 0;
            _tongueVel.back = 0;
            _tonguePrev.lift = 0.04;
            _tonguePrev.curl = 0;
            _tonguePrev.blade = 0;
            _tonguePrev.prot = 0;
            _tonguePrev.gap = 0;
            _tonguePrev.back = 0;
          }

          const rig = rigParamsRef.current;
          const mouthSource = rig.selectMouthSource({
            isLive: isLiveRef.current,
            oralDebugActive: oralDebugActiveRef.current,
          });
          // One continuous-velocity motion for every speech source. Debug sliders
          // stay direct.
          const flowed = stepMouthFlow(_mouthFlow, {
            openness: smoothOpenOutRef.current,
            teethGap: _smoothJawTeethGap,
            spread: smoothSpreadRef.current,
            roundness: smoothRoundRef.current,
            lipPress: smoothLipPressRef.current,
            labiodental: smoothLabiodentalRef.current,
          }, dtMs / 1000, oralDebugActiveRef.current ? 0 : flowAmount);
          const composedMouth = rig.composeMouth(mouthSource, {
            openness: flowed.openness,
            spread: flowed.spread,
            roundness: flowed.roundness,
            tongueLift: smoothTongueLiftRef.current,
            tongueCurl: smoothTongueCurlRef.current,
            tongueBlade: smoothTongueBladeRef.current,
            tongueProtrusion: smoothTongueProtrusionRef.current,
            teethGap: flowed.teethGap,
            tongueBack: _smoothTongueBack,
            tongue: _smoothTongue,
            lipPress: flowed.lipPress,
            labiodental: flowed.labiodental,
          }, dtMs);
          let openness = composedMouth.openness;
          const spread = composedMouth.spread;
          const roundness = composedMouth.roundness;
          const tongueLift = composedMouth.tongueLift;
          const tongueCurl = composedMouth.tongueCurl;
          const tongueBlade = composedMouth.tongueBlade;
          const tongueProtrusion = composedMouth.tongueProtrusion;
          const jawTeethGap = composedMouth.teethGap;
          const tongueBack = composedMouth.tongueBack;
          const tongueModel = composedMouth.tongue;
          const lipPress = composedMouth.lipPress;
          const labiodental = composedMouth.labiodental;
          const timeSec = nowMs / 1000;

          // Physiological heartbeat simulation (S1 lub + S2 dub + speech arousal)
          const liveBreathPauseMs = Math.max(0, nowMs - lastVocalActivityMsRef.current);
          const heartbeat =
            isLiveRef.current && heartbeatEnabledRef.current
              ? computeHeartbeatState(
                  timeSec,
                  (getParamValue('heart.bpm') !== 72 ? getParamValue('heart.bpm') : heartbeatBpmRef.current),
                  openness,
                  liveBreathPauseMs,
                  breathStateRef.current,
                  {
                    arousal: rig.emotionOutput?.vad.a ?? 0,
                    speechAhead: agentAheadOpen > 0.05 || agentAheadDb > -44,
                    breathRate: getParamValue('breath.rate') * (rig.emotionChannels?.breathRateMul ?? 1),
                    breathDepth: getParamValue('breath.depth'),
                    heartVisibility: getParamValue('heart.visibility'),
                    cartoonHeart: getParamValue('heart.cartoon') >= 0.5,
                  }
                )
              : null;

          if (openness >= 0.06 || volumeDb >= -44) {
            lastVocalActivityMsRef.current = nowMs;
          }

          // Rig parameter layer: legacy producers (UI preset, AI tool, chat,
          // TTS, profile) write avatarExpressionRef directly; adopt any such
          // write as a typed intent so auto producers cannot stomp it.
          rig.adoptExternalExpression(
            avatarExpressionRef.current,
            autoExpressionRef.current,
            nowMs,
            targetEmotionIntensityRef.current
          );
          if (autoExpressionRef.current && rig.expressionState.source === 'manual') {
            // User re-enabled auto-expression: release the manual hold.
            rig.releaseExpression(nowMs);
          }

          // Contextual expression tracking across scripted TTS, audio file, live call, and live mic
          if (isLiveRef.current && autoExpressionRef.current) {
            if (
              activePlayback &&
              activePlayback.expressionSchedule &&
              activePlayback.expressionSchedule.cues.length > 0 &&
              activePlayback.timeline.duration > 0 &&
              audioCtx
            ) {
              const ctxLatency =
                (audioCtx as AudioContext & { outputLatency?: number }).outputLatency ||
                audioCtx.baseLatency ||
                0.015;
              const speakerLatency = Math.min(0.18, Math.max(0, ctxLatency));
              const rawPlayElapsed = Math.max(
                0,
                (audioCtx.currentTime - activePlayback.anchorAudioTime - speakerLatency) *
                  (activePlayback.playbackSpeed ?? 1) +
                  (activePlayback.anchorTimelineTime ?? 0) +
                  0.014
              );
              const dur = activePlayback.timeline.duration;
              const isCurrentlyLooping = Boolean(
                activeBufferSourceRef.current?.loop || activePlayback.wasLooped
              );
              const playElapsed =
                isCurrentlyLooping && dur > 0 ? rawPlayElapsed % dur : rawPlayElapsed;
              const progress01 = Math.min(0.9999, playElapsed / dur);
              rig.setExpressionIntent({
                id: sampleExpressionFromSchedule(
                  activePlayback.expressionSchedule,
                  progress01
                ),
                source: 'schedule',
                nowMs,
              });
            } else if (
              speechSynthRef.current.active &&
              speechExpressionScheduleRef.current &&
              speechExpressionScheduleRef.current.cues.length > 0 &&
              speechSynthRef.current.schedule
            ) {
              const synth = speechSynthRef.current;
              const synthSchedule = synth.schedule!;
              const totalWords = Math.max(1, synthSchedule.words.length);
              const curWord = synthSchedule.words[synth.currentWordIdx];
              const wordProg = curWord
                ? Math.min(
                    1,
                    Math.max(
                      0,
                      (nowMs - synth.wordStartMs) /
                        1000 /
                        Math.max(0.08, curWord.estDurationSec / synth.observedSpeedScale)
                    )
                  )
                : 0;
              const progress01 = synth.hasReceivedBoundary
                ? Math.min(0.9999, (synth.currentWordIdx + wordProg) / totalWords)
                : Math.min(
                    0.9999,
                    (((nowMs - synth.startMs) / 1000) * synth.observedSpeedScale) /
                      Math.max(0.5, synthSchedule.totalDurationSec)
                  );
              rig.setExpressionIntent({
                id: sampleExpressionFromSchedule(
                  speechExpressionScheduleRef.current,
                  progress01
                ),
                source: 'schedule',
                nowMs,
              });
            } else if (liveCallChunksRef.current.length === 0) {
              const silenceDurationSec = (nowMs - lastVocalActivityMsRef.current) / 1000;
              if (
                activePlayback ||
                audioModeRef.current === 'microphone'
              ) {
                const acousticExpr = inferAcousticExpression({
                  openness,
                  volumeDb,
                  peakHz,
                  speechRate: targetSpeechRate,
                  silenceDurationSec,
                });
                const minHoldMs = acousticExpr === 'neutral' ? 220 : 480;
                if (
                  acousticExpr !== rig.expressionState.id &&
                  nowMs - lastAcousticExprChangeMsRef.current > minHoldMs
                ) {
                  if (rig.setExpressionIntent({ id: acousticExpr, source: 'acoustic', nowMs })) {
                    lastAcousticExprChangeMsRef.current = nowMs;
                  }
                }
              } else if (
                audioModeRef.current !== 'livecall' &&
                silenceDurationSec > 1.35 &&
                rig.expressionState.id !== 'neutral'
              ) {
                // Silence neutral is a low-priority intent: it cannot erase
                // a held manual/explicit expression.
                if (rig.setExpressionIntent({ id: 'neutral', source: 'acoustic', nowMs })) {
                  lastAcousticExprChangeMsRef.current = nowMs;
                }
              }
            }
          }

          // Sentence-synced, manual pose-library, or live-acoustic posture & gesture pose
          let gestureState: GesturePoseState | null = null;
          if (isLiveRef.current && gesturesEnabledRef.current) {
            let targetGesture: GesturePoseState;
            if (manualGestureOverrideRef.current) {
              targetGesture = sampleLiveGesturePose(
                openness,
                spread,
                roundness,
                peakHz,
                timeSec,
                gestureIntensityRef.current,
                manualGestureOverrideRef.current
              );
            } else if (
              activePlayback &&
              activePlayback.gestureSchedule &&
              activePlayback.timeline.duration > 0 &&
              audioCtx
            ) {
              const ctxLatency =
                (audioCtx as AudioContext & { outputLatency?: number }).outputLatency ||
                audioCtx.baseLatency ||
                0.015;
              const speakerLatency = Math.min(0.18, Math.max(0, ctxLatency));
              const rawPlayElapsed = Math.max(
                0,
                (audioCtx.currentTime - activePlayback.anchorAudioTime - speakerLatency) *
                  (activePlayback.playbackSpeed ?? 1) +
                  (activePlayback.anchorTimelineTime ?? 0) +
                  0.014
              );
              const dur = activePlayback.timeline.duration;
              const isCurrentlyLooping = Boolean(
                activeBufferSourceRef.current?.loop || activePlayback.wasLooped
              );
              const playElapsed =
                isCurrentlyLooping && dur > 0 ? rawPlayElapsed % dur : rawPlayElapsed;
              const progress01 = Math.min(0.9999, playElapsed / dur);
              targetGesture = sampleGesturePoseFromSchedule(
                activePlayback.gestureSchedule,
                progress01,
                openness,
                timeSec,
                gestureIntensityRef.current
              );
            } else if (
              speechSynthRef.current.active &&
              speechGestureScheduleRef.current &&
              speechSynthRef.current.schedule
            ) {
              const synth = speechSynthRef.current;
              const synthSchedule = synth.schedule!;
              const totalWords = Math.max(1, synthSchedule.words.length);
              const curWord = synthSchedule.words[synth.currentWordIdx];
              const wordProg = curWord
                ? Math.min(
                    1,
                    Math.max(
                      0,
                      (nowMs - synth.wordStartMs) /
                        1000 /
                        Math.max(0.08, curWord.estDurationSec / synth.observedSpeedScale)
                    )
                  )
                : 0;
              const progress01 = synth.hasReceivedBoundary
                ? Math.min(0.9999, (synth.currentWordIdx + wordProg) / totalWords)
                : Math.min(
                    0.9999,
                    (((nowMs - synth.startMs) / 1000) * synth.observedSpeedScale) /
                      Math.max(0.5, synthSchedule.totalDurationSec)
                  );
              targetGesture = sampleGesturePoseFromSchedule(
                speechGestureScheduleRef.current,
                progress01,
                openness,
                timeSec,
                gestureIntensityRef.current
              );
            } else {
              targetGesture = sampleLiveGesturePose(
                openness,
                spread,
                roundness,
                peakHz,
                timeSec,
                gestureIntensityRef.current
              );
            }

            const gAlpha = dtAlpha(0.16);
            const gWaveAlpha = dtAlpha(0.38);
            const sg = smoothGestureRef.current;
            sg.intent = targetGesture.intent;
            sg.label = targetGesture.label;

            sg.leanX += (targetGesture.leanX - sg.leanX) * gAlpha;
            sg.leanY += (targetGesture.leanY - sg.leanY) * gAlpha;
            sg.tiltRad += (targetGesture.tiltRad - sg.tiltRad) * gAlpha;
            sg.poseScale += (targetGesture.poseScale - sg.poseScale) * gAlpha;
            sg.leftShoulderLift +=
              (targetGesture.leftShoulderLift - sg.leftShoulderLift) * gAlpha;
            sg.rightShoulderLift +=
              (targetGesture.rightShoulderLift - sg.rightShoulderLift) * gAlpha;
            sg.leftArmAngle += (targetGesture.leftArmAngle - sg.leftArmAngle) * gAlpha;
            sg.rightArmAngle += (targetGesture.rightArmAngle - sg.rightArmAngle) * gAlpha;
            sg.handWavePhase +=
              (targetGesture.handWavePhase - sg.handWavePhase) * gWaveAlpha;
            sg.browLift += (targetGesture.browLift - sg.browLift) * gAlpha;

            const tLwX = targetGesture.leftWristDelta?.x ?? 0;
            const tLwY = targetGesture.leftWristDelta?.y ?? 0;
            const tRwX = targetGesture.rightWristDelta?.x ?? 0;
            const tRwY = targetGesture.rightWristDelta?.y ?? 0;
            if (!sg.leftWristDelta) sg.leftWristDelta = { x: 0, y: 0 };
            if (!sg.rightWristDelta) sg.rightWristDelta = { x: 0, y: 0 };
            sg.leftWristDelta.x += (tLwX - sg.leftWristDelta.x) * gAlpha;
            sg.leftWristDelta.y += (tLwY - sg.leftWristDelta.y) * gAlpha;
            sg.rightWristDelta.x += (tRwX - sg.rightWristDelta.x) * gAlpha;
            sg.rightWristDelta.y += (tRwY - sg.rightWristDelta.y) * gAlpha;

            if (targetGesture.leftFingerCurls) {
              if (!sg.leftFingerCurls) {
                sg.leftFingerCurls = { ...targetGesture.leftFingerCurls };
              } else {
                sg.leftFingerCurls.thumb += (targetGesture.leftFingerCurls.thumb - sg.leftFingerCurls.thumb) * gAlpha;
                sg.leftFingerCurls.index += (targetGesture.leftFingerCurls.index - sg.leftFingerCurls.index) * gAlpha;
                sg.leftFingerCurls.middle += (targetGesture.leftFingerCurls.middle - sg.leftFingerCurls.middle) * gAlpha;
                sg.leftFingerCurls.ring += (targetGesture.leftFingerCurls.ring - sg.leftFingerCurls.ring) * gAlpha;
                sg.leftFingerCurls.pinky += (targetGesture.leftFingerCurls.pinky - sg.leftFingerCurls.pinky) * gAlpha;
              }
            }
            if (targetGesture.rightFingerCurls) {
              if (!sg.rightFingerCurls) {
                sg.rightFingerCurls = { ...targetGesture.rightFingerCurls };
              } else {
                sg.rightFingerCurls.thumb += (targetGesture.rightFingerCurls.thumb - sg.rightFingerCurls.thumb) * gAlpha;
                sg.rightFingerCurls.index += (targetGesture.rightFingerCurls.index - sg.rightFingerCurls.index) * gAlpha;
                sg.rightFingerCurls.middle += (targetGesture.rightFingerCurls.middle - sg.rightFingerCurls.middle) * gAlpha;
                sg.rightFingerCurls.ring += (targetGesture.rightFingerCurls.ring - sg.rightFingerCurls.ring) * gAlpha;
                sg.rightFingerCurls.pinky += (targetGesture.rightFingerCurls.pinky - sg.rightFingerCurls.pinky) * gAlpha;
              }
            }
            sg.leftHandPose = targetGesture.leftHandPose;
            sg.rightHandPose = targetGesture.rightHandPose;
            sg.leftHandInFront = targetGesture.leftHandInFront;
            sg.rightHandInFront = targetGesture.rightHandInFront;
            sg.countDigit = targetGesture.countDigit;

            gestureState = sg;
          }

          // Resolve exact frame-synced subtitle cue across all voice modes before ocular computation
          let frameSubtitleText = '';
          if (isLiveRef.current) {
            if (activePlayback && activePlayback.subtitleSchedule && audioCtx) {
              const ctxLatency =
                (audioCtx as AudioContext & { outputLatency?: number }).outputLatency ||
                audioCtx.baseLatency ||
                0.015;
              const speakerLatency = Math.min(0.18, Math.max(0, ctxLatency));
              const rawPlayElapsed = Math.max(
                0,
                (audioCtx.currentTime - activePlayback.anchorAudioTime - speakerLatency) *
                  (activePlayback.playbackSpeed ?? 1) +
                  (activePlayback.anchorTimelineTime ?? 0) +
                  0.014
              );
              const dur = activePlayback.timeline.duration;
              const isCurrentlyLooping = Boolean(
                activeBufferSourceRef.current?.loop || activePlayback.wasLooped
              );
              const playElapsed =
                isCurrentlyLooping && dur > 0 ? rawPlayElapsed % dur : rawPlayElapsed;
              frameSubtitleText = sampleSubtitleAt(
                activePlayback.subtitleSchedule,
                playElapsed
              );
            } else if (
              speechSynthRef.current.active &&
              speechSubtitleScheduleRef.current &&
              speechSynthRef.current.schedule
            ) {
              const synth = speechSynthRef.current;
              const synthSchedule = speechSynthRef.current.schedule;
              const speechSubSchedule = speechSubtitleScheduleRef.current;
              const totalWords = Math.max(1, synthSchedule.words.length);
              const curWord = synthSchedule.words[synth.currentWordIdx];
              const wordProg = curWord
                ? Math.min(
                    1,
                    Math.max(
                      0,
                      (nowMs - synth.wordStartMs) /
                        1000 /
                        Math.max(0.08, curWord.estDurationSec / synth.observedSpeedScale)
                    )
                  )
                : 0;
              const progress01 = synth.hasReceivedBoundary
                ? Math.min(0.9999, (synth.currentWordIdx + wordProg) / totalWords)
                : Math.min(
                    0.9999,
                    (((nowMs - synth.startMs) / 1000) * synth.observedSpeedScale) /
                      Math.max(0.5, synthSchedule.totalDurationSec)
                  );
              frameSubtitleText = sampleSubtitleAt(
                speechSubSchedule,
                progress01 * speechSubSchedule.durationSec
              );
            } else {
              if (
                audioModeRef.current === 'livecall' &&
                liveCallChunksRef.current.length === 0 &&
                liveCallTurnJustEndedRef.current &&
                audioCtx &&
                liveCallLastAudioEndTimeRef.current > 0 &&
                audioCtx.currentTime > liveCallLastAudioEndTimeRef.current + 1.8 &&
                activeSubtitleRef.current
              ) {
                activeSubtitleRef.current = '';
                setActiveSubtitle('');
              }
              frameSubtitleText = activeSubtitleRef.current;
            }
          }

          // Detect major prosodic vocal stress / phrase accent beats for co-speech eyebrow flicks
          // (spaced by a >=950ms refractory window so routine syllables don't keep brows moving).
          const openJump = openness - prevOpennessForEmphasisRef.current;
          prevOpennessForEmphasisRef.current = openness;
          if (
            isLiveRef.current &&
            ((openJump > 0.17 &&
              volumeDb > -20 &&
              openness > 0.36 &&
              nowMs > vocalEmphasisUntilMsRef.current + 950) ||
              (openness > 0.58 &&
                volumeDb > -15 &&
                nowMs > vocalEmphasisUntilMsRef.current + 1350))
          ) {
            vocalEmphasisUntilMsRef.current = nowMs + 240;
          }
          const isVocalEmphasis = isLiveRef.current && nowMs <= vocalEmphasisUntilMsRef.current;

          // Blend LLM emotion label & base intensity with live voice prosody (inferAcousticExpression + energy)
          const livePauseMs = isLiveRef.current
            ? Math.max(0, nowMs - lastVocalActivityMsRef.current)
            : 0;
          const silenceDurationSec = livePauseMs / 1000;
          const liveAcousticExpr =
            isLiveRef.current && openness > 0.045
              ? inferAcousticExpression({
                  openness,
                  volumeDb,
                  peakHz,
                  speechRate: targetSpeechRate,
                  silenceDurationSec,
                })
              : 'neutral';
          const vocalEnergy01 = Math.max(0, Math.min(1, (volumeDb + 42) / 28));
          const isHighEnergyVoice =
            liveAcousticExpr === 'excited' ||
            liveAcousticExpr === 'angry' ||
            liveAcousticExpr === 'surprise' ||
            liveAcousticExpr === 'shocked' ||
            liveAcousticExpr === 'joy' ||
            vocalEnergy01 > 0.65;
          const isLowEnergyVoice =
            openness > 0.05 &&
            (liveAcousticExpr === 'sad' ||
              liveAcousticExpr === 'bored' ||
              liveAcousticExpr === 'fatigued' ||
              vocalEnergy01 < 0.28);

          const baseTargetInt = targetEmotionIntensityRef.current;
          const voiceModulatedTargetInt =
            isLiveRef.current && openness > 0.05
              ? isHighEnergyVoice
                ? Math.min(1.0, baseTargetInt + 0.14 + (vocalEnergy01 - 0.5) * 0.22)
                : isLowEnergyVoice
                  ? Math.max(0.15, baseTargetInt * (0.72 + vocalEnergy01 * 0.35))
                  : baseTargetInt
              : baseTargetInt;

          // Continuous emotion system: prosody tints arousal, the VAD
          // engine applies attack/hold/decay + mood, planner delays mouth
          // corners behind brows/eyes. Channels arrive via the registry
          // evaluation pipeline (rig.updateEmotion), not direct writes.
          if (isLiveRef.current && openness > 0.045) {
            rig.submitProsody({
              energy01: vocalEnergy01,
              pitchNorm: f0Hz > 80 ? Math.max(-1, Math.min(1, (f0Hz - 165) / 150)) : 0,
              rateRatio: targetSpeechRate,
            }, nowMs);
          }
          rig.syncManualIntensity(targetEmotionIntensityRef.current, nowMs);
          const currentInt = avatarEmotionIntensityRef.current;
          const { output: emotionOutput, channels: emotionChannels, micro: microParams } = rig.updateEmotion(
            nowMs, dtMs,
            { speaking: isLiveRef.current && openness > 0.05, press: lipPress, roundness },
          );
          // Legacy producers still set a target intensity; blend it as a
          // gain so existing sliders/tool intensities keep their meaning.
          const intensityGain = Math.max(0.5, Math.min(1.5, voiceModulatedTargetInt / 0.6));
          const eyeIntensity = Math.min(1, Math.max(0.12, emotionChannels.eyeIntensity * intensityGain));
          const mouthIntensity = Math.min(1, Math.max(0.12, emotionChannels.mouthIntensity * intensityGain));
          const isIntensityRising = eyeIntensity > currentInt + 0.02;
          avatarEmotionIntensityRef.current = eyeIntensity;

          // Auto-return: timed explicit/text intents expire to neutral after
          // their hold window (3s); manual/schedule/acoustic channels and
          // mouth/gaze/head are untouched.
          if (isLiveRef.current && autoExpressionRef.current && rig.expireExpression(nowMs)) {
            setAvatarExpression('neutral');
            targetEmotionIntensityRef.current = 0.55;
            setAvatarEmotionIntensity(0.55);
            liveCallToolEmotionTurnRef.current = false;
          }
          const rigExpression = rig.expressionState.id;
          avatarExpressionRef.current = rigExpression;
          rig.lastMirroredExpression = rigExpression;

          // Duplex behaviour: two-channel features -> continuous state ->
          // additive offsets (manual/animation -> pose/ocular -> +behaviour
          // -> clamp). User channel only exists when the mic is analysed
          // locally; in Live Call the Gemini interrupted event remains the
          // barge-in path and listening stays neutral here.
          const userFeat = micRawRms >= 0 && micActiveRef.current
            ? _userFeatTracker.update(micRawRms, micNoiseFloorRef.current, nowMs, f0Hz > 0 ? f0Hz : null)
            : SILENT_FEAT;
          const behavior = rig.updateBehavior({
            nowMs,
            dt: dtMs / 1000,
            agent: agentFeature(openness, volumeDb, livePauseMs, f0Hz > 0 ? f0Hz : null, _agentFeat),
            agentAhead: agentFeature(agentAheadOpen, agentAheadDb, 0, null, _agentAheadFeat),
            user: userFeat,
            micPressed: micActiveRef.current && audioModeRef.current === 'microphone',
            typing: false,
            agentJustAsked: /[?？]\s*$/.test(frameSubtitleText) && livePauseMs < 2500,
          }, isLiveRef.current);
          const behaviorOffsets = behavior.offsets;
          if (behavior.state.speaking < 0.1 && behaviorOffsets.mouthPart > 0) {
            openness = Math.min(1, openness + behaviorOffsets.mouthPart);
          }
          // Choreography mouth channels: soft press only when not speaking
          // (engine already gates by speaking state; lip priority §5).
          const effLipPress = behaviorOffsets.lipPressSoft > 0 && behavior.state.speaking < 0.1
            ? Math.max(lipPress, behaviorOffsets.lipPressSoft * 0.9)
            : lipPress;
          if (behaviorOffsets.lipPressSoft > 0 && behavior.state.speaking < 0.1) {
            openness *= 1 - behaviorOffsets.lipPressSoft * 0.55;
          }
          if (behaviorOffsets.mouthDuck > 0) {
            // Yielding: mouth returns toward rest within ~150 ms.
            openness *= 1 - behaviorOffsets.mouthDuck * 0.85;
          }

          const effectiveOcularTransitionMs =
            emotionTransitionMsRef.current <= 5
              ? emotionTransitionMsRef.current
              : rigExpression === 'neutral' || !isIntensityRising
                ? 760
                : 190;

          const liveOcular = liveOcularSmootherRef.current.update(
            computeOcularTargetsInto(
              {
                timeSec,
                expression: rigExpression,
                gesture: gestureState,
                openness,
                spread,
                roundness,
                volumeDb,
                peakHz,
                f0Hz,
                speechRate: targetSpeechRate,
                spokenText: frameSubtitleText,
                pauseMs: livePauseMs,
                emphasis: isVocalEmphasis,
                isLive: isLiveRef.current,
                previewEmotionOnly: !isLiveRef.current,
                eyebrowRaise:
                  eyebrowRaiseRef.current +
                  (rigExpression !== 'neutral' ||
                  Boolean(landmarksRef.current.eyebrowConfig?.speechProsodyMotion)
                    ? emotionChannels.browRaise * 0.35
                    : 0) +
                  behaviorOffsets.browRaise,
                emotionArousal: emotionChannels.arousal,
                browLidCoupling: browLidCouplingRef.current,
                browSensitivity:
                  landmarksRef.current.eyebrowConfig?.deformationSensitivity ?? 1.0,
                speechProsodyMotion:
                  Boolean(landmarksRef.current.eyebrowConfig?.speechProsodyMotion),
                emotionIntensity: avatarEmotionIntensityRef.current,
                mouseTargetPx: null,
                eyeMotionConfig: landmarksRef.current.eyeMotionConfig,
              },
              ocularScratch
            ),
            dtFrames,
            false,
            effectiveOcularTransitionMs
          );

          let activeBodyMotion: BodyMotionConfig | null = null;
          if (bodyMotionEnabledRef.current) {
            bodyMotionObjRef.current.enabled = true;
            bodyMotionObjRef.current.mode = bodyMotionModeRef.current;
            bodyMotionObjRef.current.intensity =
              bodyMotionIntensityRef.current *
              (0.35 + 0.85 * avatarEmotionIntensityRef.current);
            activeBodyMotion = bodyMotionObjRef.current;
          }

          let evaluatedAnim: EvaluatedRigAnimation | null = null;
          if (activeAnimationIdRef.current) {
            const clip = characterAnimationsRef.current.find(
              (c) => c.id === activeAnimationIdRef.current
            );
            if (clip) {
              const elapsed = Math.max(0, timeSec - animationStartTimeRef.current);
              if (!clip.loop && !animationLoopModeRef.current && elapsed > clip.durationSec) {
                activeAnimationIdRef.current = null;
                setActiveAnimationId(null);
              } else {
                evaluatedAnim = sampleRigAnimationClip(clip, elapsed, 1.0);
              }
            }
          }
          evaluatedAnimationRef.current = evaluatedAnim;

          const freezeSwayNow = isEditingAnchorsNow && freezeAnchorSwayRef.current;

          // Photo blink replaces the synthetic eyelid blink: zero the blink in
          // the ocular state handed to the renderer (restoring eye openness) and
          // drive the closed-eye photo crossfade with the original blink amount,
          // so the two closures do not stack into a double blink.
          const photoBlinkActive = !!closedEyeCanvasRef.current;
          const blinkComposed = rig.composePhotoBlink(liveOcular, photoBlinkActive);
          let renderOcular = blinkComposed.ocular;
          if (renderOcular && isLiveRef.current) {
            const DEG = Math.PI / 180;
            // Layered head motion (head-motion plan) is the sole writer
            // of the daily pose: emotion base + semantic gesture + beat
            // + gaze (eye-lead) + physiology, daily-limited 12/8/6.
            // Behaviour choreography rides in as the gaze-layer pose
            // (pitchDeg + = down there, renderer pitch + = up).
            // Head-turn debug / animation clips add downstream in
            // headPose under the special 28/16/9 renderer box.
            const emphasisEdge = isVocalEmphasis && !_prevEmphasis;
            _prevEmphasis = isVocalEmphasis;
            const headPoseDeg = rig.updateHeadMotion({
              nowMs,
              dtMs,
              emotion: rigExpression,
              emotionIntensity: avatarEmotionIntensityRef.current,
              speaking: openness > 0.05,
              emphasisEdge,
              pauseMs: livePauseMs,
              text: frameSubtitleText,
              gazeX: behaviorOffsets.gazeX,
              gazeY: behaviorOffsets.gazeY,
              choreo: {
                yaw: behaviorOffsets.yawDeg,
                pitch: -(behaviorOffsets.pitchDeg + behaviorOffsets.leanIn * 1.5),
                roll: behaviorOffsets.rollDeg,
              },
              breathPhase: heartbeat ? heartbeat.breathPhase : null,
              special: false,
            });
            if (!_renderOcularScratch) _renderOcularScratch = { ...renderOcular };
            else Object.assign(_renderOcularScratch, renderOcular);
            const ro = _renderOcularScratch;
            ro.headYaw = headPoseDeg.yaw * DEG;
            ro.headPitch = headPoseDeg.pitch * DEG;
            ro.headTiltRad = headPoseDeg.roll * DEG;
            ro.eyeBallX = Math.max(-0.6, Math.min(0.6, ro.eyeBallX + behaviorOffsets.gazeX + headPoseDeg.gazeCompX));
            ro.eyeBallY = Math.max(-0.45, Math.min(0.45, ro.eyeBallY + behaviorOffsets.gazeY + headPoseDeg.gazeCompY));
            ro.gazeXNorm = Math.max(-0.6, Math.min(0.6, ro.gazeXNorm + behaviorOffsets.gazeX));
            ro.gazeYNorm = Math.max(-0.45, Math.min(0.45, ro.gazeYNorm - behaviorOffsets.gazeY));
            ro.eyeLOpen = Math.min(1.35, ro.eyeLOpen * (1 + behaviorOffsets.eyeWiden));
            ro.eyeROpen = Math.min(1.35, ro.eyeROpen * (1 + behaviorOffsets.eyeWiden));
            ro.blinkLeft = Math.max(ro.blinkLeft ?? 0, behaviorOffsets.blink);
            ro.blinkRight = Math.max(ro.blinkRight ?? 0, behaviorOffsets.blink);
            ro.browLY = (ro.browLY ?? 0) + behaviorOffsets.browRaiseL * 0.8;
            ro.browRY = (ro.browRY ?? 0) + behaviorOffsets.browRaiseR * 0.8;
            ro.browPeakLeft = (ro.browPeakLeft ?? 0) + behaviorOffsets.browRaiseL - behaviorOffsets.browInner * 0.5;
            ro.browPeakRight = (ro.browPeakRight ?? 0) + behaviorOffsets.browRaiseR - behaviorOffsets.browInner * 0.5;
            renderOcular = ro;
          }
          // Duchenne coupling: true-smile micro-expression raises eye smile.
          const choreoEyeSmile = Math.max(microParams.eyeSmile, behaviorOffsets.eyeSmile);
          if (renderOcular && choreoEyeSmile > 0.001) {
            renderOcular.eyeLSmile = Math.max(renderOcular.eyeLSmile ?? 0, choreoEyeSmile);
            renderOcular.eyeRSmile = Math.max(renderOcular.eyeRSmile ?? 0, choreoEyeSmile);
          }
          let effMicro = microParams;
          if (behaviorOffsets.cornerPull > 0.001) {
            if (!_effMicroScratch) _effMicroScratch = { ...microParams };
            else Object.assign(_effMicroScratch, microParams);
            _effMicroScratch.cornerPullL = Math.min(1, microParams.cornerPullL + behaviorOffsets.cornerPull);
            _effMicroScratch.cornerPullR = Math.min(1, microParams.cornerPullR + behaviorOffsets.cornerPull * 0.92);
            _effMicroScratch.cheekRaiseL = Math.min(1, microParams.cheekRaiseL + behaviorOffsets.cornerPull * 0.6);
            _effMicroScratch.cheekRaiseR = Math.min(1, microParams.cheekRaiseR + behaviorOffsets.cornerPull * 0.55);
            _effMicroScratch.eyeSmile = choreoEyeSmile;
            effMicro = _effMicroScratch;
          }
          const poseComposed = rig.composePose({
            freezeSway: freezeSwayNow,
            gesture: gestureState,
            headTurnDebug:
              headTurnDebugRef.current.enabled || headTurnDebugRef.current.autoSweep
                ? {
                    yaw: headTurnDebugRef.current.autoSweep
                      ? Math.sin(timeSec * 1.25 * 0.9) * 0.75
                      : headTurnDebugRef.current.yaw,
                    pitch: headTurnDebugRef.current.autoSweep
                      ? Math.sin(timeSec * 1.25 * 0.6) * 0.35
                      : headTurnDebugRef.current.pitch,
                    rollRad:
                      ((headTurnDebugRef.current.autoSweep
                        ? Math.sin(timeSec * 1.25 * 0.75) * 5
                        : headTurnDebugRef.current.rollDeg) *
                        Math.PI) /
                      180,
                  }
                : null,
            externalMotionDrive: externalDriveFrameRef.current,
            evaluatedAnimation: evaluatedAnim,
            bodyMotion: activeBodyMotion,
            heartbeat,
            heartbeatIntensity: heartbeatEnabledRef.current ? 1 : 0,
          });

          // Render directly onto primary canvas context (zero offscreen-buffer double copy overhead)
          const frameParams = {
            ctx,
            sourceCanvas: prepared.buffer,
            sourcePixels: prepared.pixels,
            width: CANVAS_SIZE,
            height: CANVAS_SIZE,
            landmarks: landmarksRef.current,
            mouthStyle: mouthStyleRef.current,
            openness,
            spread,
            roundness,
            tongueLift,
            tongueCurl,
            tongueBlade,
            tongueProtrusion,
            jawTeethGap,
            tongueBack,
            tongue: tongueModel,
            lipPress: effLipPress,
            labiodental,
            speechRate: targetSpeechRate,
            peakHz,
            timeSec,
            isLive: isLiveRef.current,
            eyelidColorLeft: prepared.eyelidColorLeft,
            eyelidColorRight: prepared.eyelidColorRight,
            skinLuminance: prepared.skinLuminance,
            heartbeat: poseComposed.heartbeat && behaviorOffsets.shoulderLift > 0.001
              ? (
                  _heartbeatScratch
                    ? Object.assign(_heartbeatScratch, poseComposed.heartbeat)
                    : (_heartbeatScratch = { ...poseComposed.heartbeat }),
                  (_heartbeatScratch.shoulderLevel = (poseComposed.heartbeat.shoulderLevel ?? 0) + behaviorOffsets.shoulderLift * 0.9),
                  _heartbeatScratch
                )
              : poseComposed.heartbeat,
            heartbeatIntensity: poseComposed.heartbeatIntensity,
            gesture: poseComposed.gesture,
            armRig: prepared.armRig,
            expression: rigExpression,
            ocular: renderOcular,
            closedEyeCanvas: closedEyeCanvasRef.current,
            photoBlinkLeft: blinkComposed.photoBlinkLeft,
            photoBlinkRight: blinkComposed.photoBlinkRight,
            eyebrowRaise: eyebrowRaiseRef.current,
            browLidCoupling: browLidCouplingRef.current,
            avatarScale: avatarScaleRef.current * (1 + behaviorOffsets.leanIn * 0.035),
            avatarOffsetY: avatarOffsetYRef.current - behaviorOffsets.shoulderLift * 5 - behaviorOffsets.leanIn * 3,
            backdropMode: backdropModeRef.current,
            teethBalance: teethBalanceRef.current,
            teethGap: teethGapRef.current,
            dentalConfig: dentalConfigRef.current,
            mouthExpressiveConfig: mouthExpressiveConfigRef.current,
            mouthResponse: mouthResponseRef.current,
            mouthDamping: mouthDampingRef.current,
            vfxMode: vfxModeRef.current,
            bodyRig: bodyRigRef.current,
            bodySegCache: bodySegCacheRef.current,
            externalMotionDrive: poseComposed.externalMotionDrive,
            evaluatedAnimation: poseComposed.evaluatedAnimation,
            showBodySkeletonOverlay: showBodySkeletonRef.current,
            bodyMotion: poseComposed.bodyMotion,
            isPrecomputedTimeline: isPrecomputedSource,
            temporalFilterApplied: true,
            mouseTargetPx: null,
            editingAnchors: editingAnchorsRef.current,
            previewSpeakingDeform: previewSpeakingDeformRef.current,
            previewEyeCustomization:
              previewEyeInEditorRef.current && placingEyeStepRef.current === 'idle',
            emotionIntensity: mouthIntensity,
            emotionCorner: emotionChannels.mouthCorner,
            micro: effMicro,
            blush: behaviorOffsets.blush * getParamValue('behavior.blush.strength'),
            blushAnimeLines: getParamValue('behavior.blush.animeLines') >= 0.5,
            customBgImage: customBgImgRef.current,
            isolateSubjectCutout: isolateSubjectCutoutRef.current,
            showMeshDeformOverlay: isEditingAnchorsNow && showAnchorMeshOverlayRef.current,
            faceRigWire: isEditingAnchorsNow && showAnchorMeshOverlayRef.current ? faceRigWireRef.current : null,
            headTurnDebug: poseComposed.headTurnDebug,
          };
          // Publish this exact frame for the 3D avatar face texture: it
          // re-renders these params (blink/mouth/brows/gaze/expression)
          // so the 3D face moves exactly like the portrait image.
          faceFrameRef.current = frameParams;
          renderLipSyncFrame(frameParams);
          lastStandbyBlinking =
            (renderOcular?.blinkLeft ?? 0) > 0.004 ||
            (renderOcular?.blinkRight ?? 0) > 0.004;
          canvasRenderSeqRef.current += 1;


          if (
            isLiveRef.current &&
            subtitlesEnabledRef.current &&
            frameSubtitleText.trim()
          ) {
            drawCanvasSubtitles(
              ctx,
              CANVAS_SIZE,
              CANVAS_SIZE,
              frameSubtitleText,
              subtitleStyleRef.current,
              50
            );
          }

          if (isPipActiveRef.current) {
            const mirrorCtx = pipMirrorCtxRef.current;
            if (mirrorCtx) {
              mirrorCtx.drawImage(canvas, 0, 0, CANVAS_SIZE, CANVAS_SIZE);
            }
            if (pipVideoTrackRef.current?.readyState === 'live') {
              try {
                pipVideoTrackRef.current.requestFrame?.();
              } catch {
                // Ignore if browser manages captureStream cadence automatically
              }
            }
          }

          if (
            micRawRms >= 0 &&
            !document.hidden &&
            nowMs - lastMicTelemetryPush >= 42
          ) {
            lastMicTelemetryPush = nowMs;
            const uiCache = liveUiCacheRef.current;
            const rMicDb =
              micRawRms > 0.0008
                ? Math.max(-60, Math.round(20 * Math.log10(micRawRms)))
                : -60;
            const rMicPct =
              micRawRms > 0.001
                ? Math.min(100, Math.round(Math.pow(micRawRms * 14, 0.7) * 100))
                : 0;
            if (uiCache.micPct !== rMicPct) {
              uiCache.micPct = rMicPct;
              if (stageMicMeterBarRef.current) {
                stageMicMeterBarRef.current.style.width = `${rMicPct}%`;
              }
            }
            if (uiCache.micDb !== rMicDb) {
              uiCache.micDb = rMicDb;
              if (stageMicDbRef.current) {
                stageMicDbRef.current.textContent = `${rMicDb} dB`;
              }
            }
          }

          if (!document.hidden && nowMs - lastTelemetryPush > 100) {
            lastTelemetryPush = nowMs;
            const uiCache = liveUiCacheRef.current;
            const rDb = Math.round(volumeDb);
            const rHz = Math.round(peakHz);
            const rPct = Math.round(openness * 100);
            if (uiCache.db !== rDb) {
              uiCache.db = rDb;
              if (telemetryDbRef.current) telemetryDbRef.current.textContent = `${rDb} dB`;
            }
            if (uiCache.hz !== rHz) {
              uiCache.hz = rHz;
              if (telemetryHzRef.current) telemetryHzRef.current.textContent = `${rHz} Hz`;
            }
            if (uiCache.pct !== rPct) {
              uiCache.pct = rPct;
              const pctStr = `${rPct}%`;
              if (telemetryOpenPctRef.current) telemetryOpenPctRef.current.textContent = pctStr;
              if (telemetryBarRef.current) telemetryBarRef.current.style.width = pctStr;
            }
            if (heartbeat && heartbeat.bpm !== uiCache.bpm) {
              uiCache.bpm = heartbeat.bpm;
              if (liveBpmTextRef.current && heartbeatEnabledRef.current) {
                liveBpmTextRef.current.textContent = `${heartbeat.bpm} BPM`;
              }
            }
            if (autoExpressionRef.current) {
              const currAutoExpr = rigExpression;
              setAvatarExpression((prev) => (prev === currAutoExpr ? prev : currAutoExpr));
            }
            const nextGestureText = gesturesEnabledRef.current
              ? isLiveRef.current
                ? gestureState?.label || 'Conversational · Natural Sway'
                : 'Sentence-synced'
              : 'Static';
            if (uiCache.gestureText !== nextGestureText) {
              uiCache.gestureText = nextGestureText;
              if (activeGestureLabelRef.current) {
                activeGestureLabelRef.current.textContent = nextGestureText;
              }
            }
          }
        }
      }
    };

    const tick = (nowMs: number) => {
      lastRafMs = nowMs;
      runTick(nowMs, false);
      rafId = requestAnimationFrame(tick);
    };

    let bgWorker: Worker | null = null;
    let bgWorkerUrl: string | null = null;
    let fallbackIntervalId: number | null = null;
    let workerRunning = false;

    const onBackgroundTick = () => {
      if (
        audioCtxRef.current?.state === 'suspended' &&
        (isLiveRef.current || isPipActiveRef.current || liveCallStatusRef.current !== 'idle')
      ) {
        void audioCtxRef.current.resume().catch(() => {});
      }
      const nowMs = performance.now();
      // Drive at 60Hz when tab is hidden or rAF is throttled/stalled (>24ms), avoiding rAF collision in foreground
      if ((document.hidden || nowMs - lastRafMs > 24) && nowMs - lastRenderedMs >= 11) {
        runTick(nowMs, true);
      }
    };

    const startBgTicker = () => {
      if (workerRunning) return;
      workerRunning = true;
      if (!bgWorker && typeof Worker !== 'undefined') {
        try {
          const code =
            'let t=0;self.onmessage=e=>{if(e.data==="start"&&!t){t=setInterval(()=>self.postMessage(1),14)}else if(e.data==="stop"&&t){clearInterval(t);t=0}};';
          bgWorkerUrl = URL.createObjectURL(
            new Blob([code], { type: 'application/javascript' })
          );
          bgWorker = new Worker(bgWorkerUrl);
          bgWorker.onmessage = onBackgroundTick;
        } catch {
          bgWorker = null;
        }
      }
      if (bgWorker) {
        bgWorker.postMessage('start');
      } else if (fallbackIntervalId === null) {
        fallbackIntervalId = window.setInterval(onBackgroundTick, 14);
      }
    };

    const stopBgTicker = () => {
      if (!workerRunning) return;
      workerRunning = false;
      if (bgWorker) {
        bgWorker.postMessage('stop');
      }
      if (fallbackIntervalId !== null) {
        window.clearInterval(fallbackIntervalId);
        fallbackIntervalId = null;
      }
    };

    const syncBgLoop = () => {
      if (
        audioCtxRef.current?.state === 'suspended' &&
        (isLiveRef.current || isPipActiveRef.current || liveCallStatusRef.current !== 'idle')
      ) {
        void audioCtxRef.current.resume().catch(() => {});
      }
      if (isPipActiveRef.current || document.hidden) {
        startBgTicker();
      } else {
        stopBgTicker();
      }
    };
    forceTickRef.current = runTick;
    syncBackgroundLoopRef.current = syncBgLoop;
    document.addEventListener('visibilitychange', syncBgLoop);
    syncBgLoop();

    rafId = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(rafId);
      document.removeEventListener('visibilitychange', syncBgLoop);
      forceTickRef.current = null;
      syncBackgroundLoopRef.current = null;
      stopBgTicker();
      if (bgWorker) {
        bgWorker.terminate();
        bgWorker = null;
      }
      if (bgWorkerUrl) {
        URL.revokeObjectURL(bgWorkerUrl);
        bgWorkerUrl = null;
      }
    };
  }, []);
  return {  };
}

export type AfterStageRenderLoop = AfterPortraitBufferAudioLogic & ReturnType<typeof useStageRenderLoop>;
