// useAudioLiveRefs: audio/live-call/pip refs and playback timeline refs
// Split from App.tsx (behaviour-preserving modularization). Statements moved
// verbatim in original relative order; former App locals arrive via the typed
// AppContext (ctx). Forward references to later logic modules read ctx.* at
// call time, matching the original closure over later declarations.

import { type OralDebugPoseParams, DEFAULT_ORAL_DEBUG_POSE } from '../../core/oralPresets';
import { type PhonemeLibraryStore } from '../../core/phoneme';
import { type BodyRigState, type GestureIntent, type ExternalMotionDriveFrame, type DentalArchConfig, type MouthExpressiveConfig, type FaceLandmarks, type GesturePoseState } from '../../core/types';

export interface AnchorUndoSnapshot {
  landmarks: FaceLandmarks;
  bodyRig: BodyRigState;
  phonemeStore?: PhonemeLibraryStore;
  phonemeSelectedId?: string;
  mouthExpressiveConfig?: MouthExpressiveConfig;
}
import { type VoiceTimbreChain, type VoiceTimbreSettings } from '../../core/voiceTimbre';
import { type PrecomputedAudioTimeline } from '../../player/api/audioFeatures';
import { type BodySegRigCache } from '../../player/api/bodyRigEngine';
import { type ExpressionSchedule } from '../../player/api/expressionDetector';
import { type GestureSchedule } from '../../player/api/gestureEngine';
import { type PreparedPortrait, type RenderFrameParams } from '../../player/api/lipSyncRenderer';
import { OcularSmoother } from '../../player/api/ocularExpression';
import { RigParameterStore } from '../../player/api/rigParameterLayer';
import { type SpeechPlaybackTracker } from '../../player/api/phonemeVisemes';
import { type BreathPhaseState } from '../../player/api/physiologyMotion';
import { type SubtitleSchedule } from '../../player/api/subtitleEngine';
import { useRef, useState } from 'react';
import type { AfterBodyStageState } from './useBodyStageState';

export function useAudioLiveRefs(appCtx: AfterBodyStageState) {
  const { analysis, landmarks, editingAnchors, placingEyeStep, previewEyeInEditor, previewMaxClosure, previewBlinkHold, freezeAnchorSway, isLive, sensitivity, verticalSensitivity, horizontalSensitivity, teethBalance, teethGap, smoothing, mouthResponse, mouthDamping, visualLeadFrames, audioMode, avatarScale, avatarOffsetY, backdropMode, isolateSubjectCutout, defaultLanguage, loopAudio, voiceTimbre, avatarExpression, avatarEmotionIntensity, autoExpression, eyebrowRaise, browLidCoupling, dentalConfig, mouthExpressiveConfig, oralDebugActive, oralDebugAutoCycle, oralDebugParams, emotionTransitionMs, subtitlesEnabled, subtitleStyle, activeSubtitle, liveCallStatus, liveCallMuted, cameraActive, heartbeatEnabled, heartbeatBpm, gesturesEnabled, gestureIntensity, bodyMotionEnabled, bodyMotionMode, bodyMotionIntensity, vfxMode, bodyRig, showBodySkeleton, manualGestureOverride, externalDriveFrame } = appCtx;

  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const canvasRenderSeqRef = useRef(0);

  // Latest main-stage frame params, published by useStageRenderLoop every
  // render so the 3D avatar face mirrors the portrait exactly (blink,
  // mouth, brows, gaze, expression — same frame, not just open/spread).
  const faceFrameRef = useRef<RenderFrameParams | null>(null);

  const pipVideoRef = useRef<HTMLVideoElement | null>(null);

  const pipStreamRef = useRef<MediaStream | null>(null);

  const pipVideoTrackRef = useRef<(MediaStreamTrack & { requestFrame?: () => void }) | null>(null);

  const pipWindowRef = useRef<Window | null>(null);

  const pipMirrorCanvasRef = useRef<HTMLCanvasElement | null>(null);

  const pipMirrorCtxRef = useRef<CanvasRenderingContext2D | null>(null);

  const pipMirrorRafRef = useRef<number | null>(null);

  const forceTickRef = useRef<((nowMs: number, fromBg?: boolean) => void) | null>(null);

  const isPipActiveRef = useRef(false);

  const syncBackgroundLoopRef = useRef<(() => void) | null>(null);

  const bufferRef = useRef<PreparedPortrait | null>(null);

  const loadedPortraitSrcRef = useRef<string | null>(null);

  const portraitLoadTokenRef = useRef(0);

  const audioCtxRef = useRef<AudioContext | null>(null);

  const analyserRef = useRef<AnalyserNode | null>(null);

  const micAnalysisInputRef = useRef<AudioNode | null>(null);

  const recordDestRef = useRef<MediaStreamAudioDestinationNode | null>(null);

  const pipKeepaliveDestRef = useRef<MediaStreamAudioDestinationNode | null>(null);

  const micRecordGainRef = useRef<GainNode | null>(null);

  const recordKeepaliveRef = useRef<ConstantSourceNode | null>(null);

  const timbreChainRef = useRef<VoiceTimbreChain | null>(null);

  const voiceTimbreRef = useRef<VoiceTimbreSettings>(voiceTimbre);

  const micStreamRef = useRef<MediaStream | null>(null);

  const micSourceRef = useRef<MediaStreamAudioSourceNode | null>(null);

  const micActiveRef = useRef(false);

  const micNoiseFloorRef = useRef(0.004);

  const micVoicedHoldUntilRef = useRef(0);

  const micVocalGateRef = useRef(0);

  const activeBufferSourceRef = useRef<AudioBufferSourceNode | null>(null);

  const playbackTimelineRef = useRef<{
    timeline: PrecomputedAudioTimeline;
    startTime: number;
    anchorAudioTime: number;
    anchorTimelineTime: number;
    playbackSpeed: number;
    gestureSchedule?: GestureSchedule;
    expressionSchedule?: ExpressionSchedule;
    subtitleSchedule?: SubtitleSchedule;
    wasLooped?: boolean;
  } | null>(null);

  const loopAudioRef = useRef(loopAudio);

  const browserLoopTimerRef = useRef<number | null>(null);

  const speechLoopAllowedRef = useRef(false);

  const speechSynthRef = useRef<SpeechPlaybackTracker>({
    active: false,
    startMs: 0,
    lastBoundaryMs: 0,
    hasReceivedBoundary: false,
    currentWordIdx: 0,
    wordStartMs: 0,
    observedSpeedScale: 1,
    schedule: null,
  });

  const speechGestureScheduleRef = useRef<GestureSchedule | null>(null);

  const speechExpressionScheduleRef = useRef<ExpressionSchedule | null>(null);

  const speechSubtitleScheduleRef = useRef<SubtitleSchedule | null>(null);

  const subtitlesEnabledRef = useRef(subtitlesEnabled);

  const subtitleStyleRef = useRef(subtitleStyle);

  const activeSubtitleRef = useRef(activeSubtitle);

  const audioSubtitleCacheRef = useRef<Map<string, SubtitleSchedule>>(new Map());

  const defaultLanguageRef = useRef(defaultLanguage);

  const liveMicSubtitleTimerRef = useRef<number | null>(null);

  const ttsClientCacheRef = useRef<Map<string, { audioBuffer: AudioBuffer; audioBase64: string; mimeType: string }>>(new Map());

  const latestAudioSourceRef = useRef<{
    base64: string;
    mimeType: string;
    scriptText?: string;
    subtitleSchedule?: SubtitleSchedule;
    label: string;
  } | null>(null);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);

  const recordedChunksRef = useRef<Blob[]>([]);

  // Live Audio Call refs
  const audioModeRef = useRef(audioMode);

  const liveCallStatusRef = useRef(liveCallStatus);

  const liveCallMutedRef = useRef(liveCallMuted);

  const liveCallWsRef = useRef<WebSocket | null>(null);

  const liveCallInputCtxRef = useRef<AudioContext | null>(null);

  const liveCallMicStreamRef = useRef<MediaStream | null>(null);

  const liveCallRecordSourceRef = useRef<MediaStreamAudioSourceNode | null>(null);

  const liveCallRecordGainRef = useRef<GainNode | null>(null);

  const liveCallSilentSinkRef = useRef<GainNode | null>(null);

  const liveCallMicSourceRef = useRef<MediaStreamAudioSourceNode | null>(null);

  const liveCallMicSilentGainRef = useRef<GainNode | null>(null);

  const liveCallProcessorRef = useRef<ScriptProcessorNode | null>(null);

  const liveCallWorkletNodeRef = useRef<AudioWorkletNode | null>(null);

  const liveCallWorkletUrlRef = useRef<string | null>(null);

  const liveCallWorkletLoadedCtxRef = useRef<AudioContext | null>(null);

  const liveCallMicMeterBarRef = useRef<HTMLDivElement | null>(null);

  const liveCallMicRmsLastUpdateRef = useRef(0);

  const liveCallUserMicRmsRef = useRef(-1);

  const liveCallNextStartTimeRef = useRef(0);

  const liveCallLastAudioEndTimeRef = useRef(0);

  const liveCallActiveSourcesRef = useRef<Set<AudioBufferSourceNode>>(new Set());

  const liveCallChunksRef = useRef<
    Array<{
      startTime: number;
      endTime: number;
      timeline: PrecomputedAudioTimeline;
    }>
  >([]);

  const liveCallPeakRmsRef = useRef(0.06);

  const liveCallSentenceAccumRef = useRef('');

  const liveCallTurnJustEndedRef = useRef(false);

  // ElevenLabs live re-voicing: Gemini Live still listens/reasons, but its
  // native audio is muted and reply sentences are synthesized by ElevenLabs.
  const elevenLiveBufferRef = useRef('');

  const elevenLiveQueueRef = useRef<string[]>([]);

  const elevenLiveBusyRef = useRef(false);

  const elevenLiveAbortRef = useRef<AbortController | null>(null);

  const elevenLiveFailedRef = useRef(false);

  // Bumped on every cancel/stop so a synthesis that finishes decoding
  // after a barge-in or hangup can tell it is stale and stay silent.
  const elevenLiveGenRef = useRef(0);

  // Live Camera Vision refs (1 FPS to Live Call + snapshots for Type-to-Talk)
  const cameraActiveRef = useRef(cameraActive);

  const cameraStreamRef = useRef<MediaStream | null>(null);

  const cameraVideoRef = useRef<HTMLVideoElement | null>(null);

  const cameraCaptureCanvasRef = useRef<HTMLCanvasElement | null>(null);

  // Live animation refs to avoid restarting RAF loop on slider tweaks
  const isLiveRef = useRef(isLive);

  const editingAnchorsRef = useRef(editingAnchors);

  const freezeAnchorSwayRef = useRef(freezeAnchorSway);

  const placingEyeStepRef = useRef<'idle' | 'left' | 'right'>(placingEyeStep);

  const previewEyeInEditorRef = useRef(previewEyeInEditor);

  const previewMaxClosureRef = useRef(previewMaxClosure);

  const previewBlinkHoldRef = useRef(previewBlinkHold);

  const landmarksRef = useRef(landmarks);

  const mouthStyleRef = useRef(analysis.mouthStyle);

  const sensitivityRef = useRef(sensitivity);

  const verticalSensitivityRef = useRef(verticalSensitivity);

  const horizontalSensitivityRef = useRef(horizontalSensitivity);

  const teethBalanceRef = useRef(teethBalance);

  const teethGapRef = useRef(teethGap);

  const smoothingRef = useRef(smoothing);

  const mouthResponseRef = useRef(mouthResponse);

  const mouthDampingRef = useRef(mouthDamping);

  const visualLeadFramesRef = useRef(visualLeadFrames);

  const heartbeatEnabledRef = useRef(heartbeatEnabled);

  const heartbeatBpmRef = useRef(heartbeatBpm);

  const gesturesEnabledRef = useRef(gesturesEnabled);

  const gestureIntensityRef = useRef(gestureIntensity);

  const bodyMotionEnabledRef = useRef(bodyMotionEnabled);

  const bodyMotionModeRef = useRef(bodyMotionMode);

  const bodyMotionIntensityRef = useRef(bodyMotionIntensity);

  const vfxModeRef = useRef(vfxMode);

  const bodyRigRef = useRef<BodyRigState>(bodyRig);

  const bodySegCacheRef = useRef<BodySegRigCache | null>(null);

  const showBodySkeletonRef = useRef(showBodySkeleton);

  const manualGestureOverrideRef = useRef<GestureIntent | null>(manualGestureOverride);

  const externalDriveFrameRef = useRef<ExternalMotionDriveFrame | null>(externalDriveFrame);

  const avatarExpressionRef = useRef(avatarExpression);

  const avatarEmotionIntensityRef = useRef(avatarEmotionIntensity);

  const targetEmotionIntensityRef = useRef<number>(0.6);

  const lastEmotionUpdateTimeRef = useRef<number>(performance.now());

  const liveCallToolEmotionTurnRef = useRef<boolean>(false);

  const prevOpennessForEmphasisRef = useRef<number>(0);

  const vocalEmphasisUntilMsRef = useRef<number>(0);

  const autoExpressionRef = useRef(autoExpression);

  const eyebrowRaiseRef = useRef(eyebrowRaise);

  const browLidCouplingRef = useRef(browLidCoupling);

  const emotionTransitionMsRef = useRef(emotionTransitionMs);

  const standbyOcularVersionRef = useRef(0);

  const dentalConfigRef = useRef<DentalArchConfig>(dentalConfig);

  const mouthExpressiveConfigRef = useRef<MouthExpressiveConfig>(mouthExpressiveConfig);

  const oralDebugActiveRef = useRef(oralDebugActive);

  const oralDebugAutoCycleRef = useRef(oralDebugAutoCycle);

  const oralDebugParamsRef = useRef<OralDebugPoseParams>(oralDebugParams);

  const oralDebugVersionRef = useRef(0);

  const avatarScaleRef = useRef(avatarScale);

  const avatarOffsetYRef = useRef(avatarOffsetY);

  const backdropModeRef = useRef(backdropMode);

  const isolateSubjectCutoutRef = useRef(isolateSubjectCutout);

  // Undo / Redo & Origin snapshot state for anchor editing
  const [canUndoAnchor, setCanUndoAnchor] = useState<boolean>(false);

  const [canRedoAnchor, setCanRedoAnchor] = useState<boolean>(false);

  const undoAnchorStackRef = useRef<AnchorUndoSnapshot[]>([]);

  const redoAnchorStackRef = useRef<AnchorUndoSnapshot[]>([]);

  const initialAnchorLandmarksRef = useRef<FaceLandmarks | null>(null);

  const initialAnchorBodyRigRef = useRef<BodyRigState | null>(null);

  const dragStartSnapshotRef = useRef<AnchorUndoSnapshot | null>(null);

  const lastNudgeTimeRef = useRef<number>(0);

  const smoothOpenRef = useRef(0);

  const smoothOpenOutRef = useRef(0);

  const smoothSpreadRef = useRef(0);

  const smoothRoundRef = useRef(0);

  const smoothTongueLiftRef = useRef(0.04);

  const smoothTongueCurlRef = useRef(0);

  const smoothTongueBladeRef = useRef(0);

  const smoothTongueProtrusionRef = useRef(0);

  const smoothLipPressRef = useRef(0);

  const smoothLabiodentalRef = useRef(0);

  const previewSpeakingDeformScratchRef = useRef<OralDebugPoseParams>({
    ...DEFAULT_ORAL_DEBUG_POSE,
  });

  const oralAutoCycleScratchRef = useRef<OralDebugPoseParams>({
    ...DEFAULT_ORAL_DEBUG_POSE,
  });

  const smoothVelRef = useRef({
    open: 0,
    spread: 0,
    round: 0,
    lipPress: 0,
    labiodental: 0,
  });

  const smoothPrevTargetRef = useRef({
    open: 0,
    spread: 0,
    round: 0,
    lipPress: 0,
    labiodental: 0,
  });

  const micStopHoldRef = useRef(0);

  const micPrevOpenRef = useRef(0);

  const micPrevRmsRef = useRef(0);

  const micOpenEnvRef = useRef(0);

  const micRateRef = useRef(1.0);

  const lastVocalActivityMsRef = useRef(0);

  const breathStateRef = useRef<BreathPhaseState>({ phase: 0, lastTimeSec: 0 });

  const lastAcousticExprChangeMsRef = useRef(0);

  const cachedCanvasCtxRef = useRef<{
    canvas: HTMLCanvasElement;
    ctx: CanvasRenderingContext2D;
  } | null>(null);

  const bodyMotionObjRef = useRef({
    enabled: true,
    mode: bodyMotionMode,
    intensity: bodyMotionIntensity,
  });

  const liveOcularSmootherRef = useRef<OcularSmoother>(new OcularSmoother());

  // Disentangled rig parameter layer (single-writer channels; see rig/parameterLayer.ts)
  const rigParamsRef = useRef<RigParameterStore>(new RigParameterStore());

  const smoothGestureRef = useRef<GesturePoseState>({
    intent: 'neutral',
    label: 'Conversational · Natural Sway',
    leanX: 0,
    leanY: 0,
    tiltRad: 0,
    poseScale: 1,
    leftShoulderLift: 0,
    rightShoulderLift: 0,
    leftArmAngle: 0,
    rightArmAngle: 0,
    handWavePhase: 0,
    browLift: 0,
    leftWristDelta: { x: 0, y: 0 },
    rightWristDelta: { x: 0, y: 0 },
    leftHandPose: 'neutral',
    rightHandPose: 'neutral',
    leftHandInFront: true,
    rightHandInFront: true,
    countDigit: 5,
  });
  return { canvasRef, canvasRenderSeqRef, faceFrameRef, pipVideoRef, pipStreamRef, pipVideoTrackRef, pipWindowRef, pipMirrorCanvasRef, pipMirrorCtxRef, pipMirrorRafRef, forceTickRef, isPipActiveRef, syncBackgroundLoopRef, bufferRef, loadedPortraitSrcRef, portraitLoadTokenRef, audioCtxRef, analyserRef, micAnalysisInputRef, recordDestRef, pipKeepaliveDestRef, micRecordGainRef, recordKeepaliveRef, timbreChainRef, voiceTimbreRef, micStreamRef, micSourceRef, micActiveRef, micNoiseFloorRef, micVoicedHoldUntilRef, micVocalGateRef, activeBufferSourceRef, playbackTimelineRef, loopAudioRef, browserLoopTimerRef, speechLoopAllowedRef, speechSynthRef, speechGestureScheduleRef, speechExpressionScheduleRef, speechSubtitleScheduleRef, subtitlesEnabledRef, subtitleStyleRef, activeSubtitleRef, audioSubtitleCacheRef, defaultLanguageRef, liveMicSubtitleTimerRef, ttsClientCacheRef, latestAudioSourceRef, mediaRecorderRef, recordedChunksRef, audioModeRef, liveCallStatusRef, liveCallMutedRef, liveCallWsRef, liveCallInputCtxRef, liveCallMicStreamRef, liveCallRecordSourceRef, liveCallRecordGainRef, liveCallSilentSinkRef, liveCallMicSourceRef, liveCallMicSilentGainRef, liveCallProcessorRef, liveCallWorkletNodeRef, liveCallWorkletUrlRef, liveCallWorkletLoadedCtxRef, liveCallMicMeterBarRef, liveCallMicRmsLastUpdateRef, liveCallUserMicRmsRef, liveCallNextStartTimeRef, liveCallLastAudioEndTimeRef, liveCallActiveSourcesRef, liveCallChunksRef, liveCallPeakRmsRef, liveCallSentenceAccumRef, liveCallTurnJustEndedRef, elevenLiveBufferRef, elevenLiveQueueRef, elevenLiveBusyRef, elevenLiveAbortRef, elevenLiveFailedRef, elevenLiveGenRef, cameraActiveRef, cameraStreamRef, cameraVideoRef, cameraCaptureCanvasRef, isLiveRef, editingAnchorsRef, freezeAnchorSwayRef, placingEyeStepRef, previewEyeInEditorRef, previewMaxClosureRef, previewBlinkHoldRef, landmarksRef, mouthStyleRef, sensitivityRef, verticalSensitivityRef, horizontalSensitivityRef, teethBalanceRef, teethGapRef, smoothingRef, mouthResponseRef, mouthDampingRef, visualLeadFramesRef, heartbeatEnabledRef, heartbeatBpmRef, gesturesEnabledRef, gestureIntensityRef, bodyMotionEnabledRef, bodyMotionModeRef, bodyMotionIntensityRef, vfxModeRef, bodyRigRef, bodySegCacheRef, showBodySkeletonRef, manualGestureOverrideRef, externalDriveFrameRef, avatarExpressionRef, avatarEmotionIntensityRef, targetEmotionIntensityRef, lastEmotionUpdateTimeRef, liveCallToolEmotionTurnRef, prevOpennessForEmphasisRef, vocalEmphasisUntilMsRef, autoExpressionRef, eyebrowRaiseRef, browLidCouplingRef, emotionTransitionMsRef, standbyOcularVersionRef, dentalConfigRef, mouthExpressiveConfigRef, oralDebugActiveRef, oralDebugAutoCycleRef, oralDebugParamsRef, oralDebugVersionRef, avatarScaleRef, avatarOffsetYRef, backdropModeRef, isolateSubjectCutoutRef, canUndoAnchor, setCanUndoAnchor, canRedoAnchor, setCanRedoAnchor, undoAnchorStackRef, redoAnchorStackRef, initialAnchorLandmarksRef, initialAnchorBodyRigRef, dragStartSnapshotRef, lastNudgeTimeRef, smoothOpenRef, smoothOpenOutRef, smoothSpreadRef, smoothRoundRef, smoothTongueLiftRef, smoothTongueCurlRef, smoothTongueBladeRef, smoothTongueProtrusionRef, smoothLipPressRef, smoothLabiodentalRef, previewSpeakingDeformScratchRef, oralAutoCycleScratchRef, smoothVelRef, smoothPrevTargetRef, micStopHoldRef, micPrevOpenRef, micPrevRmsRef, micOpenEnvRef, micRateRef, lastVocalActivityMsRef, breathStateRef, lastAcousticExprChangeMsRef, cachedCanvasCtxRef, bodyMotionObjRef, liveOcularSmootherRef, smoothGestureRef, rigParamsRef };
}

export type AfterAudioLiveRefs = AfterBodyStageState & ReturnType<typeof useAudioLiveRefs>;
