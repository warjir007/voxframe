import {
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  Check,
  ChevronDown,
  Download,
  Hand,
  Lock,
  Play,
  RefreshCw,
  Share2,
  SlidersHorizontal,
  Sparkles,
  Square,
} from 'lucide-react';
import { placeEyeAnchor, ANCHOR_META, type AnchorOrganTab } from './editor/lib/anchorTransforms';
import { DEFAULT_ORAL_DEBUG_POSE, sampleNaturalOralAutoCycleInto, sampleNaturalSpeechPreviewPoseInto, type OralDebugPoseParams } from './core/oralPresets';

import {
  buildAvatarProfileJson,
  parseAvatarProfileJson,
  type ParseAvatarProfileResult,
  type PortraitCropGeometry,
  buildLipSyncShapeJson,
  parseLipSyncShapeJson,
  isProbablyLipSyncShapeJson,
  loadCachedLipSyncShape,
  saveCachedLipSyncShape,
  applyMouthLandmarkSubset,
  LIPSYNC_SHAPE_FILENAME,
  type LipSyncShapeJson,
  type ParseLipSyncShapeResult,
} from './editor/lib/avatarProfile';
import {
  adaptDentalConfigForMouthStyle,
  clampDentalArchConfig,
  createDefaultDentalConfig,
} from './core/dentalConfig';
import {
  applyDynamicSensitivityCurve,
  buildAudioTimeline,
  createEmptyVisemeState,
  sampleTimelineAtInto,
  VISUAL_AUDIO_LEAD_FRAMES_25FPS,
  type PrecomputedAudioTimeline,
} from './player/api/audioFeatures';
import {
  applyPhonemesToAudioTimeline,
  buildSpeechVisemeSchedule,
  sampleSpeechScheduleInto,
  setRuntimePhonemeLibraryStore,
  type SpeechPlaybackTracker,
} from './player/api/phonemeVisemes';
import { loadPhonemeLibraryStore } from './core/phoneme';
import {
  computeSquareCoverCrop,
  preparePortraitBuffer,
  renderLipSyncFrame,
  sampleCleanEyelidColors,
  sampleLuminanceAt,
  type PreparedPortrait,
} from './player/api/lipSyncRenderer';
import {
  computeSegmentedVisemeTrack,
  encodeAudioBufferToWav,
  EXPORT_FPS,
  parsePcm16Wav,
} from './editor/lib/segmentedExport';
import {
  clampEyebrowConfig,
  clampMouthExpressiveConfig,
  clampMouthPerspectiveConfig,
  cloneLandmarks,
  createCompactThumbnail,
  DEFAULT_BIG_LAUGH_CONFIG,
  DEFAULT_EYE_RADIUS_NORM,
  DEFAULT_O_PUCKER_CONFIG,
  DEFAULT_SPEECH_SKIN_CONFIG,
  deriveThroatAnchor,
  estimateMouthPerspectiveFromLandmarks,
  clampGlassesConfig,
  getEyeNormalizedRadius,
  getCompatibleContourKeys,
  getContourMaxInsertable,
  getGlassesConfig,
  getLipAnchorPoint,
  getMouthPerspectiveConfig,
  insertHairExtraAnchor,
  insertMultipleAnchorsBetweenPoints,
  parseLipAnchorKeyString,
  persistDefaultAnchorId,
  removeAnchorConfig,
  removeHairExtraAnchor,
  resetHairAnchors,
  resolveFullLandmarks,
  upsertAnchorConfig,
} from './core/anchorStorage';
import {
  buildFaceRigMesh,
  createFaceRigDeformState,
  deformFaceRigMesh,
  type FaceRigDeformState,
  type FaceRigMesh,
} from './player/api/faceRigMesh';
import { computeHeartbeatState, type BreathPhaseState } from './player/api/physiologyMotion';
import {
  buildBodySegRigCache,
  buildCharacterDefaultAnimations,
  buildDefaultBodyRigFromFace,
  deriveDefaultUpperArmEdgePoint,
  derivePoseHandKeypoints21,
  exportDrivableBodyRigJson,
  getFingerCurlsForPose,
  getFingerJointAnglesForPose,
  normalizeDetectedBodyRig,
  sampleRigAnimationClip,
  type BodySegRigCache,
} from './player/api/bodyRigEngine';
import { buildGestureSchedule, sampleGesturePoseFromSchedule, sampleLiveGesturePose, type GestureSchedule } from './player/api/gestureEngine';
import {
  buildExpressionSchedule,
  classifyTextExpression,
  inferAcousticExpression,
  sampleExpressionFromSchedule,
  stripEmotionTags,
  type ExpressionSchedule,
} from './player/api/expressionDetector';
import {
  buildEmotionOcularPromptRules,
  computeOcularTargetsInto,
  createEmptyOcularFrameState,
  OcularSmoother,
  parseEmotionOcularImportJson,
  serializeEmotionOcularConfigJson,
  setCustomEmotionOcularMap,
} from './player/api/ocularExpression';
import {
  compressPortraitForStorage,
  loadSavedPortraits,
  removeSavedPortrait,
  upsertSavedPortrait,
} from './core/portraitStorage';
import {
  applyTimbreToAudioBuffer,
  createVoiceTimbreChain,
  DEFAULT_VOICE_TIMBRE,
  isNeutralTimbre,
  VOICE_TIMBRE_PRESETS,
  type VoiceTimbreChain,
  type VoiceTimbreSettings,
} from './core/voiceTimbre';
import {
  buildSrtFromSchedule,
  buildSubtitleScheduleFromCues,
  buildSubtitleScheduleFromText,
  drawCanvasSubtitles,
  formatLiveSubtitleWindow,
  sampleSubtitleAt,
  type SubtitleCue,
  type SubtitleSchedule,
  type SubtitleStyle,
} from './player/api/subtitleEngine';
import { AVATAR_PRESETS } from './core/presets';
import {
  type AudioInputMode,
  type AvatarChatMessage,
  type AvatarExpression,
  type AvatarVfxMode,
  type BackdropMode,
  type BodyMotionConfig,
  type BodyMotionMode,
  type BodyRigState,
  type DefaultLanguage,
  type DentalArchConfig,
  type EmotionOcularConfigMap,
  type EvaluatedRigAnimation,
  type ExternalMotionDriveFrame,
  type FaceAnalysisResult,
  type FaceLandmarks,
  type GestureIntent,
  type GesturePoseState,
  type HandPoseClass,
  type MouthExpressiveConfig,
  type MouthPerspectiveConfig,
  type MouthStyle,
  type Point2D,
  type PupilSymmetryMode,
  type RigAnimationClip,
  type SavedAnchorConfig,
  type SavedPortrait,
  type SearchSource,
  type SubjectType,
  type SyncExportResult,
  type VisemeTuningId,
  type VoiceOption,
} from './core/types';
import {
  CANVAS_SIZE,
  DEFAULT_LANGUAGE_OPTIONS,
  DEFAULT_SAMPLE_SCRIPTS,
  EMOTION_OCULAR_STORAGE_KEY,
  EMOTION_TRANSITION_STORAGE_KEY,
} from './core/options';
import { arrayBufferToBase64, base64ToArrayBuffer, downsampleFloat32To16kHz, float32ToPcm16Base64, pcm16Base64ToFloat32 } from './core/audioCodec';
import { fitClosedEyeAlignment, warpClosedEyeCanvas } from './editor/closedEyeAlign';
import { DEFAULT_MANUAL_LANDMARKS, cloneBodyRig, formatDuration, resolveInitialAnchorSetup, sanitizeEmotionOcularMap } from './editor/lib/defaults';
import {
  AnchorEditorPanel,
  AnchorOverlay,
  AvatarProfileStudioModal,
  AvatarStageQuickSwitcherModal,
  HandAnchorStudioModal,
  MotionChoreographyStudioModal,
  OralDebugStudio,
  preloadAnchorWorkbench,
} from './editor/lazyPanels';
import StickyPreview from './editor/components/StickyPreview';
import { pickVoiceForLanguage } from './core/helpers/voiceSelection';
import { loadHighResPortraitImage } from './core/helpers/portraitImage';
import { refineVisibleHandsOnSquareCanvas } from './editor/helpers/handRefinement';
import { handleDownloadFile } from './core/helpers/downloadFile';
import { useAnchorConfigHandlers } from './editor/hooks/useAnchorConfigHandlers';
import { useStagePointerHandlers } from './editor/hooks/useStagePointerHandlers';
import { StudioHeader } from './editor/panels/StudioHeader';
import { MobileEditorHeader } from './editor/panels/MobileEditorHeader';
import { AnchorCanvasHud } from './editor/panels/AnchorCanvasHud';
import { CleanModeControls } from './player/components/CleanModeControls';
import { StageTelemetry } from './player/components/StageTelemetry';
import { StageTransport } from './player/components/StageTransport';
import { WorkbenchSwitcher } from './editor/panels/WorkbenchSwitcher';
import { CastTab } from './editor/panels/CastTab';
import { VoiceTab } from './editor/panels/VoiceTab';
import {
  fetchElevenLabsStatus,
  isElevenLabsReady,
  loadElevenLabsSettings,
  loadVoiceProvider,
  saveElevenLabsSettings,
  saveVoiceProvider,
  synthesizeElevenLabs,
  type ElevenLabsSettings,
  type VoiceProvider,
} from './editor/lib/elevenlabs';
import { PerformanceTab } from './editor/panels/PerformanceTab';
import { ExportTab } from './editor/panels/ExportTab';
import { MeetSection } from './editor/panels/MeetSection';
import { MobileBottomNav } from './editor/panels/MobileBottomNav';
import { SetupAuthModal } from './editor/panels/SetupAuthModal';


export default function App() {
  const initialSetupRef = useRef<ReturnType<typeof resolveInitialAnchorSetup> | null>(
    null
  );
  if (!initialSetupRef.current) {
    initialSetupRef.current = resolveInitialAnchorSetup();
  }
  const initialSetup = initialSetupRef.current;
  const hasPresetDefaultAnchor = Boolean(
    initialSetup.defaultConfig &&
      AVATAR_PRESETS.some((p) => p.id === initialSetup.defaultConfig!.presetId)
  );

  // Portrait & facial landmarks state
  const [selectedPresetId, setSelectedPresetId] = useState<string>(
    initialSetup.preset.id
  );
  const [closedEyeName, setClosedEyeName] = useState<string>('');
  const [closedEyeAlignNote, setClosedEyeAlignNote] = useState<string>('');
  const closedEyeCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const closedEyeRawRef = useRef<HTMLCanvasElement | null>(null);
  const closedEyeLandmarksRef = useRef<FaceLandmarks | null>(null);
  const closedEyeAlignSeqRef = useRef(0);
  const closedEyeAlignNoteRef = useRef('');
  const [portraitSrc, setPortraitSrc] = useState<string>(
    initialSetup.preset.imageUrl
  );
  const [analysis, setAnalysis] = useState<FaceAnalysisResult>(() =>
    hasPresetDefaultAnchor && initialSetup.defaultConfig
      ? {
          ...initialSetup.preset.analysis,
          mouthStyle: initialSetup.defaultConfig.mouthStyle,
          speciesOrLabel:
            initialSetup.defaultConfig.speciesOrLabel ||
            initialSetup.preset.analysis.speciesOrLabel,
          landmarks: cloneLandmarks(initialSetup.defaultConfig.landmarks),
        }
      : initialSetup.preset.analysis
  );
  const [landmarks, setLandmarks] = useState<FaceLandmarks>(() =>
    hasPresetDefaultAnchor && initialSetup.defaultConfig
      ? cloneLandmarks(initialSetup.defaultConfig.landmarks)
      : initialSetup.preset.analysis.landmarks
  );
  const [isAnalyzingFace, setIsAnalyzingFace] = useState(false);
  const [analyzeError, setAnalyzeError] = useState<string | null>(null);
  const [autoDetectMouth, setAutoDetectMouth] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem('voxframe-auto-detect-mouth');
      if (saved === 'false') return false;
    } catch {
      // Ignore storage errors
    }
    return true;
  });
  const autoDetectMouthRef = useRef(autoDetectMouth);
  useEffect(() => {
    autoDetectMouthRef.current = autoDetectMouth;
  }, [autoDetectMouth]);
  const [editingAnchors, setEditingAnchors] = useState(false);
  // Warm anchor-workbench chunks during idle time so first open is instant;
  // they stay out of the initial bundle (on-demand loading).
  useEffect(() => {
    const ric = (window as any).requestIdleCallback as
      | ((cb: () => void, opts?: { timeout: number }) => number)
      | undefined;
    if (ric) {
      const id = ric(() => preloadAnchorWorkbench(), { timeout: 4000 });
      return () => (window as any).cancelIdleCallback?.(id);
    }
    const t = window.setTimeout(preloadAnchorWorkbench, 2500);
    return () => window.clearTimeout(t);
  }, []);
  // ---- Unified full-face binding mesh (Rig/Wire view) ----
  // `rest` is snapshotted from the landmarks at the moment anchor editing begins;
  // user anchor edits produce displacements relative to it, driving the wire overlay.
  const faceRigMeshRef = useRef<FaceRigMesh | null>(null);
  const faceRigStateRef = useRef<FaceRigDeformState | null>(null);
  const faceRigRestKeyRef = useRef<string>('');
  const faceRigBuiltForEditRef = useRef(false);
  const faceRigWireRef = useRef<{ mesh: FaceRigMesh; state: FaceRigDeformState } | null>(null);
  const [placingEyeStep, setPlacingEyeStep] = useState<'idle' | 'left' | 'right'>('idle');
  const [previewEyeInEditor, setPreviewEyeInEditor] = useState<boolean>(false);
  const [previewMaxClosure, setPreviewMaxClosure] = useState<boolean>(false);
  const [previewSpeakingDeform, setPreviewSpeakingDeform] = useState<boolean>(false);
  const previewSpeakingDeformRef = useRef(previewSpeakingDeform);
  previewSpeakingDeformRef.current = previewSpeakingDeform;
  const [showAnchorMeshOverlay, setShowAnchorMeshOverlay] = useState<boolean>(false);
  const showAnchorMeshOverlayRef = useRef(showAnchorMeshOverlay);
  showAnchorMeshOverlayRef.current = showAnchorMeshOverlay;

  // Preview speaking deform animation loop when editing anchors and previewSpeakingDeform is enabled
  useEffect(() => {
    if (!editingAnchors || !previewSpeakingDeform || isLiveRef.current) return;
    let rafId = 0;
    const loop = () => {
      if (!editingAnchorsRef.current || !previewSpeakingDeformRef.current || isLiveRef.current) return;
      if (document.hidden) {
        rafId = requestAnimationFrame(loop);
        return;
      }
      const prepared = bufferRef.current;
      if (prepared) {
        const canvas = canvasRef.current;
        const ctx = cachedCanvasCtxRef.current?.canvas === canvas ? cachedCanvasCtxRef.current.ctx : canvas?.getContext('2d') ?? null;
        if (canvas && ctx) {
          const t = Date.now() * 0.001;
          const pose = sampleNaturalSpeechPreviewPoseInto(
            t,
            previewSpeakingDeformScratchRef.current
          );
          renderLipSyncFrame({
            ctx,
            sourceCanvas: prepared.buffer,
            sourcePixels: prepared.pixels,
            width: CANVAS_SIZE,
            height: CANVAS_SIZE,
            landmarks: landmarksRef.current,
            mouthStyle: mouthStyleRef.current,
            openness: pose.openness,
            spread: pose.spread,
            roundness: pose.roundness,
            tongueLift: pose.tongueLift,
            tongueCurl: pose.tongueCurl,
            tongueBlade: pose.tongueBlade,
            tongueProtrusion: pose.tongueProtrusion,
            lipPress: pose.lipPress,
            labiodental: pose.labiodental,
            timeSec: t,
            isLive: true,
            eyelidColorLeft: prepared.eyelidColorLeft,
            eyelidColorRight: prepared.eyelidColorRight,
            skinLuminance: prepared.skinLuminance,
            armRig: prepared.armRig,
            teethBalance: teethBalanceRef.current,
            teethGap: teethGapRef.current,
            dentalConfig: dentalConfigRef.current,
            mouthExpressiveConfig: mouthExpressiveConfigRef.current,
            mouthResponse: mouthResponseRef.current,
            mouthDamping: mouthDampingRef.current,
            expression: avatarExpressionRef.current,
            ocular: liveOcularSmootherRef.current.getCurrentState() ?? undefined,
            eyebrowRaise: eyebrowRaiseRef.current,
            browLidCoupling: browLidCouplingRef.current,
            avatarScale: avatarScaleRef.current,
            avatarOffsetY: avatarOffsetYRef.current,
            backdropMode: backdropModeRef.current,
            vfxMode: vfxModeRef.current,
            bodyRig: bodyRigRef.current,
            bodySegCache: bodySegCacheRef.current,
            externalMotionDrive: freezeAnchorSwayRef.current ? null : externalDriveFrameRef.current,
            evaluatedAnimation: freezeAnchorSwayRef.current ? null : evaluatedAnimationRef.current,
            showBodySkeletonOverlay: showBodySkeletonRef.current,
            mouseTargetPx: null,
            editingAnchors: true,
            previewSpeakingDeform: true,
            previewEyeCustomization: false,
            previewMaxEyelidClosure: false,
            emotionIntensity: avatarEmotionIntensityRef.current,
            customBgImage: customBgImgRef.current,
            isolateSubjectCutout: isolateSubjectCutoutRef.current,
            showMeshDeformOverlay: showAnchorMeshOverlayRef.current,
            faceRigWire: showAnchorMeshOverlayRef.current ? faceRigWireRef.current : null,
            headTurnDebug: buildStandbyHeadTurnDebug(
              freezeAnchorSwayRef.current,
              t
            ),
          });
        }
      }
      rafId = requestAnimationFrame(loop);
    };
    rafId = requestAnimationFrame(loop);
    return () => {
      cancelAnimationFrame(rafId);
    };
  }, [editingAnchors, previewSpeakingDeform]);
  const [stageMode, setStageMode] = useState<'clean' | 'setup'>('clean');
  const [setupUnlocked, setSetupUnlocked] = useState(false);
  const [showSetupAuthModal, setShowSetupAuthModal] = useState(false);
  const [setupAuthAnswer, setSetupAuthAnswer] = useState('');
  const [setupAuthError, setSetupAuthError] = useState<string | null>(null);
  const [anchorFullscreen, setAnchorFullscreen] = useState(false);
  const [anchorOrganTab, setAnchorOrganTab] = useState<AnchorOrganTab>('mouth');
  const [anchorNudgeTarget, setAnchorNudgeTarget] = useState<
    'mouth' | 'eyes' | 'leftEye' | 'rightEye' | 'glasses'
  >('mouth');
  const [selectedAnchorKey, setSelectedAnchorKey] = useState<string | null>(null);
  const [isolateGlassesLayer, setIsolateGlassesLayer] = useState<boolean>(false);
  const [glassesSymmetric, setGlassesSymmetric] = useState<boolean>(true);
  const [irisScaleTarget, setIrisScaleTarget] = useState<'both' | 'left' | 'right'>('both');
  const [pupilSymmetry, setPupilSymmetry] = useState<PupilSymmetryMode>('parallel');
  const [nudgeMouthStep, setNudgeMouthStep] = useState<0.5 | 1 | 3 | 5 | 7>(1);
  const [syncJawWithMouth, setSyncJawWithMouth] = useState<boolean>(true);
  const [syncBrowWithEyes, setSyncBrowWithEyes] = useState<boolean>(true);
  const [showEyeRigAnchors, setShowEyeRigAnchors] = useState<boolean>(false);
  const [showDetailedLipAnchors, setShowDetailedLipAnchors] = useState<boolean>(false);
  const [insertLipPointMode, setInsertLipPointMode] = useState<boolean>(false);
  const [showFineEyeContour, setShowFineEyeContour] = useState<boolean>(false);
  const [insertEyePointMode, setInsertEyePointMode] = useState<boolean>(false);
  const [insertHiddenLidPointMode, setInsertHiddenLidPointMode] = useState<boolean>(false);
  const [previewBlinkHold, setPreviewBlinkHold] = useState<boolean>(false);
  const [showFineBrowContour, setShowFineBrowContour] = useState<boolean>(false);
  const [insertBrowPointMode, setInsertBrowPointMode] = useState<boolean>(false);
  const [insertFacePointMode, setInsertFacePointMode] = useState<boolean>(false);
  const [freezeAnchorSway, setFreezeAnchorSway] = useState<boolean>(false);
  const [mobileEditorExpandedStage, setMobileEditorExpandedStage] = useState<boolean>(false);
  const [anchorZoom, setAnchorZoom] = useState(1);
  const [anchorPan, setAnchorPan] = useState<{ x: number; y: number }>({
    x: 0,
    y: 0,
  });
  const [isPanningStage, setIsPanningStage] = useState(false);
  const [anchorCanvasTool, setAnchorCanvasTool] = useState<'edit' | 'pan' | 'box-zoom'>('edit');
  const [spacePanHeld, setSpacePanHeld] = useState(false);
  const [isPinchingStage, setIsPinchingStage] = useState(false);
  const [marqueeZoomRect, setMarqueeZoomRect] = useState<{
    left: number;
    top: number;
    width: number;
    height: number;
  } | null>(null);
  const [isDraggingFile, setIsDraggingFile] = useState(false);
  const [portraitGeometry, setPortraitGeometry] =
    useState<PortraitCropGeometry | null>(null);

  // Focus & Fade Protagonist / Fade Anchors (Character Backdrop) states
  const [autoFocusAnchor, setAutoFocusAnchor] = useState<boolean>(false);
  const [fadeMode, setFadeMode] = useState<'off' | 'subject' | 'anchors'>('off');
  const [protagonistOpacity, setProtagonistOpacity] = useState<number>(0.35);
  const [anchorFadeOpacity, setAnchorFadeOpacity] = useState<number>(0.25);
  const [fadeEyes, setFadeEyes] = useState<boolean>(false);
  const [fadeMouth, setFadeMouth] = useState<boolean>(false);
  const [anchorAutoFade, setAnchorAutoFade] = useState<boolean>(true);
  const [anchorAutoFadeDelayMs, setAnchorAutoFadeDelayMs] = useState<number>(1800);
  const [anchorPreviewHold, setAnchorPreviewHold] = useState<boolean>(false);
  const [showVisemeTuneInEditor, setShowVisemeTuneInEditor] = useState<boolean>(false);
  const [selectedVisemeInEditor, setSelectedVisemeInEditor] = useState<VisemeTuningId>('oh');
  const [showOcclusionInEditor, setShowOcclusionInEditor] = useState<boolean>(false);
  const [occlusionEditSide, setOcclusionEditSide] = useState<'left' | 'right'>('left');
  const [selectedBodyAnchorId, setSelectedBodyAnchorId] = useState<string | null>(null);
  const [anchorSelectionLocked, setAnchorSelectionLocked] = useState<boolean>(false);
  const [secondaryAnchorKey, setSecondaryAnchorKey] = useState<string | null>(null);
  const [pickingSecondaryMode, setPickingSecondaryMode] = useState<boolean>(false);
  const [multiInsertCount, setMultiInsertCount] = useState<number>(3);
  const [isDraggingAnchorOverlay, setIsDraggingAnchorOverlay] = useState<boolean>(false);


  // Video & lip-sync state
  const [isLive, setIsLive] = useState(false);
  const [sensitivity, setSensitivity] = useState<number>(() =>
    typeof initialSetup.defaultConfig?.sensitivity === 'number'
      ? initialSetup.defaultConfig.sensitivity
      : 1.25
  );
  const [sensitivityInput, setSensitivityInput] = useState<string>(() =>
    (typeof initialSetup.defaultConfig?.sensitivity === 'number'
      ? initialSetup.defaultConfig.sensitivity
      : 1.25
    ).toFixed(2)
  );
  const [verticalSensitivity, setVerticalSensitivity] = useState<number>(() =>
    typeof initialSetup.defaultConfig?.verticalSensitivity === 'number'
      ? initialSetup.defaultConfig.verticalSensitivity
      : 1.0
  );
  const [verticalSensitivityInput, setVerticalSensitivityInput] = useState<string>(() =>
    (typeof initialSetup.defaultConfig?.verticalSensitivity === 'number'
      ? initialSetup.defaultConfig.verticalSensitivity
      : 1.0
    ).toFixed(2)
  );
  const [horizontalSensitivity, setHorizontalSensitivity] = useState<number>(() =>
    typeof initialSetup.defaultConfig?.horizontalSensitivity === 'number'
      ? initialSetup.defaultConfig.horizontalSensitivity
      : 1.0
  );
  const [horizontalSensitivityInput, setHorizontalSensitivityInput] = useState<string>(() =>
    (typeof initialSetup.defaultConfig?.horizontalSensitivity === 'number'
      ? initialSetup.defaultConfig.horizontalSensitivity
      : 1.0
    ).toFixed(2)
  );
  const [teethBalance, setTeethBalance] = useState<number>(() =>
    typeof initialSetup.defaultConfig?.teethBalance === 'number'
      ? initialSetup.defaultConfig.teethBalance
      : 1.0
  );
  const [teethGap, setTeethGap] = useState<number>(() =>
    typeof initialSetup.defaultConfig?.teethGap === 'number'
      ? initialSetup.defaultConfig.teethGap
      : 1.0
  );
  const [smoothing, setSmoothing] = useState<number>(() =>
    typeof initialSetup.defaultConfig?.smoothing === 'number'
      ? initialSetup.defaultConfig.smoothing
      : 0.35
  );
  const [mouthResponse, setMouthResponse] = useState<number>(() =>
    typeof initialSetup.defaultConfig?.mouthResponse === 'number'
      ? initialSetup.defaultConfig.mouthResponse
      : 1.0
  );
  const [mouthDamping, setMouthDamping] = useState<number>(() =>
    typeof initialSetup.defaultConfig?.mouthDamping === 'number'
      ? initialSetup.defaultConfig.mouthDamping
      : 0.35
  );
  const [visualLeadFrames, setVisualLeadFrames] = useState<number>(() =>
    typeof initialSetup.defaultConfig?.visualLeadFrames === 'number'
      ? initialSetup.defaultConfig.visualLeadFrames
      : VISUAL_AUDIO_LEAD_FRAMES_25FPS
  );
  const [visualLeadInput, setVisualLeadInput] = useState<string>(() =>
    (typeof initialSetup.defaultConfig?.visualLeadFrames === 'number'
      ? initialSetup.defaultConfig.visualLeadFrames
      : VISUAL_AUDIO_LEAD_FRAMES_25FPS
    ).toFixed(2)
  );
  const [audioMode, setAudioMode] = useState<AudioInputMode>('microphone');
  const [micActive, setMicActive] = useState(false);
  const [micError, setMicError] = useState<string | null>(null);

  // Avatar scale / Dwarf mode (小矮人模式) & stage backdrop alignment
  const [avatarScale, setAvatarScale] = useState<number>(() =>
    typeof initialSetup.defaultConfig?.avatarScale === 'number'
      ? initialSetup.defaultConfig.avatarScale
      : 1.0
  );
  const [avatarScaleInput, setAvatarScaleInput] = useState<string>(() =>
    (typeof initialSetup.defaultConfig?.avatarScale === 'number'
      ? initialSetup.defaultConfig.avatarScale
      : 1.0
    ).toFixed(2)
  );
  const [avatarOffsetY, setAvatarOffsetY] = useState<number>(() =>
    typeof initialSetup.defaultConfig?.avatarOffsetY === 'number'
      ? initialSetup.defaultConfig.avatarOffsetY
      : 0
  );
  const [backdropMode, setBackdropMode] = useState<BackdropMode>(() =>
    (initialSetup.defaultConfig?.backdropMode as BackdropMode) ?? 'ambient-blur'
  );
  const [isolateSubjectCutout, setIsolateSubjectCutout] = useState<boolean>(() =>
    typeof initialSetup.defaultConfig?.isolateSubjectCutout === 'boolean'
      ? initialSetup.defaultConfig.isolateSubjectCutout
      : true
  );
  const [customBgVersion, setCustomBgVersion] = useState(0);
  const [showQuickSwitcherModal, setShowQuickSwitcherModal] = useState(false);

  // Default Language & TTS state
  const [defaultLanguage, setDefaultLanguage] = useState<DefaultLanguage>(() => {
    try {
      const saved = localStorage.getItem('voxframe-default-language') as DefaultLanguage | null;
      if (saved && DEFAULT_LANGUAGE_OPTIONS.some((o) => o.id === saved)) {
        return saved;
      }
    } catch {
      // Ignore storage errors
    }
    return 'auto';
  });
  const [ttsText, setTtsText] = useState(() => {
    try {
      const saved = localStorage.getItem('voxframe-default-language') as DefaultLanguage | null;
      if (saved && DEFAULT_SAMPLE_SCRIPTS[saved]) {
        return DEFAULT_SAMPLE_SCRIPTS[saved];
      }
    } catch {
      // Ignore storage errors
    }
    return DEFAULT_SAMPLE_SCRIPTS['en-US'];
  });
  const [ttsVoice, setTtsVoice] = useState<VoiceOption>(
    initialSetup.preset.analysis.suggestedVoice
  );
  const [ttsStyle, setTtsStyle] = useState('Friendly, articulate, conversational');
  // Voice provider: Gemini built-in TTS/live voice, or ElevenLabs with the
  // user's own API key (localStorage only, see editor/lib/elevenlabs.ts) or server key.
  const [voiceProvider, setVoiceProvider] = useState<VoiceProvider>(loadVoiceProvider);
  const [elevenLabsSettings, setElevenLabsSettings] = useState<ElevenLabsSettings>(
    loadElevenLabsSettings
  );
  const voiceProviderRef = useRef(voiceProvider);
  const elevenLabsSettingsRef = useRef(elevenLabsSettings);
  const elevenHasServerKeyRef = useRef(false);

  useEffect(() => {
    setRuntimePhonemeLibraryStore(loadPhonemeLibraryStore());
    void fetchElevenLabsStatus().then((status) => {
      if (status.hasServerKey) {
        elevenHasServerKeyRef.current = true;
      }
    });
  }, []);

  const handleVoiceProviderChange = (provider: VoiceProvider) => {
    voiceProviderRef.current = provider;
    setVoiceProvider(provider);
    saveVoiceProvider(provider);
  };
  const handleElevenLabsSettingsChange = (settings: ElevenLabsSettings) => {
    elevenLabsSettingsRef.current = settings;
    setElevenLabsSettings(settings);
    saveElevenLabsSettings(settings);
  };
  const useElevenLabsVoice = () =>
    voiceProviderRef.current === 'elevenlabs' &&
    isElevenLabsReady(elevenLabsSettingsRef.current, elevenHasServerKeyRef.current);
  const [isGeneratingTts, setIsGeneratingTts] = useState(false);
  const [ttsError, setTtsError] = useState<string | null>(null);
  const [isPlayingGeneratedAudio, setIsPlayingGeneratedAudio] = useState(false);
  const [loopAudio, setLoopAudio] = useState(false);
  const [browserVoices, setBrowserVoices] = useState<SpeechSynthesisVoice[]>([]);
  const [selectedBrowserVoiceUri, setSelectedBrowserVoiceUri] = useState<string>('');
  const [browserPitch, setBrowserPitch] = useState<number>(1.0);
  const [browserRate, setBrowserRate] = useState<number>(1.0);
  const [speechPlaybackSpeed, setSpeechPlaybackSpeed] = useState<0.25 | 0.5 | 1.0>(1.0);
  const speechPlaybackSpeedRef = useRef<0.25 | 0.5 | 1.0>(1.0);
  const [voiceTimbre, setVoiceTimbre] = useState<VoiceTimbreSettings>(() => {
    try {
      const raw = localStorage.getItem('voxframe-voice-timbre');
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<VoiceTimbreSettings>;
        if (typeof parsed.pitchSemitones === 'number') {
          return {
            preset: parsed.preset || 'custom',
            pitchSemitones: Math.max(-10, Math.min(10, parsed.pitchSemitones)),
            lowGainDb: Math.max(-12, Math.min(12, Number(parsed.lowGainDb) || 0)),
            midGainDb: Math.max(-12, Math.min(12, Number(parsed.midGainDb) || 0)),
            highGainDb: Math.max(-12, Math.min(12, Number(parsed.highGainDb) || 0)),
            robotMix: Math.max(0, Math.min(1, Number(parsed.robotMix) || 0)),
          };
        }
      }
    } catch {
      // Ignore storage errors
    }
    return DEFAULT_VOICE_TIMBRE;
  });

  useEffect(() => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    const updateVoices = () => {
      const voices = window.speechSynthesis.getVoices();
      setBrowserVoices(voices);
      if (voices.length > 0) {
        setSelectedBrowserVoiceUri((curr) => curr || pickVoiceForLanguage(voices, defaultLanguage));
      }
    };
    updateVoices();
    window.speechSynthesis.onvoiceschanged = updateVoices;
  }, [defaultLanguage, pickVoiceForLanguage]);

  const handleDefaultLanguageChange = (nextLang: DefaultLanguage) => {
    setDefaultLanguage(nextLang);
    try {
      localStorage.setItem('voxframe-default-language', nextLang);
    } catch {
      // Ignore storage errors
    }
    if (browserVoices.length > 0) {
      const matched = pickVoiceForLanguage(browserVoices, nextLang);
      if (matched) setSelectedBrowserVoiceUri(matched);
    }
    setTtsText((prev) => {
      const isBuiltInSample = Object.values(DEFAULT_SAMPLE_SCRIPTS).includes(prev.trim());
      return isBuiltInSample ? DEFAULT_SAMPLE_SCRIPTS[nextLang] : prev;
    });
  };

  const injectHesitationScript = useCallback(() => {
    const isZh = defaultLanguage === 'zh-CN' || /[\u4e00-\u9fff]/.test(ttsText);
    const isBuiltIn = Object.values(DEFAULT_SAMPLE_SCRIPTS).includes(ttsText.trim());
    if (!ttsText || ttsText.trim().length === 0 || isBuiltIn) {
      setTtsText(
        isZh
          ? '额……其实我……我当时真的不在场。嗯，怎么说呢……我去的时候，那个东西就已经不见了，真的不是我……'
          : 'Well... honestly, I... I was definitely in the office the whole time. Um, you know... I had no idea about that.'
      );
    } else {
      let modified = ttsText.trim();
      if (!modified.includes('...') && !modified.includes('……')) {
        if (isZh) {
          modified = '额……其实……' + modified.replace(/([，。])/g, '……嗯……');
        } else {
          modified = 'Well... honestly, ' + modified.replace(/([,.])/g, '... um, ');
        }
        setTtsText(modified);
      }
    }
    setTtsStyle(
      isZh
        ? '迟疑心虚、带有停顿与微颤语调、略显闪烁'
        : 'Hesitant, guarded, nervous deception with subtle pauses and vocal pitch strain'
    );
    const deceptivePreset = VOICE_TIMBRE_PRESETS.find((p) => p.id === 'deceptive');
    if (deceptivePreset) {
      setVoiceTimbre({
        preset: 'deceptive',
        ...deceptivePreset.settings,
      });
    }
    setAvatarExpression('thoughtful');
  }, [defaultLanguage, ttsText]);

  // Audio file upload state
  const [audioFileName, setAudioFileName] = useState<string | null>(null);
  const [audioFileUrl, setAudioFileUrl] = useState<string | null>(null);

  // Recording & PiP state
  const [isRecording, setIsRecording] = useState(false);
  const [recordingSec, setRecordingSec] = useState(0);
  const [recordedClipUrl, setRecordedClipUrl] = useState<string | null>(null);
  const [recordedClipMime, setRecordedClipMime] = useState<string>('video/mp4');
  const [recordedClipExt, setRecordedClipExt] = useState<'mp4' | 'webm'>('mp4');
  const [isConvertingRecording, setIsConvertingRecording] = useState(false);
  const [videoShareNotice, setVideoShareNotice] = useState<string | null>(null);
  const [isPipActive, setIsPipActive] = useState(false);

  // Expression & Subtitles state
  const [avatarExpression, setAvatarExpression] = useState<AvatarExpression>('neutral');
  const [avatarEmotionIntensity, setAvatarEmotionIntensity] = useState<number>(0.6);
  const [autoExpression, setAutoExpression] = useState(true);
  const [eyebrowRaise, setEyebrowRaise] = useState<number>(() =>
    typeof initialSetup.defaultConfig?.eyebrowRaise === 'number'
      ? initialSetup.defaultConfig.eyebrowRaise
      : 0
  );
  const [browLidCoupling, setBrowLidCoupling] = useState<number>(() =>
    typeof initialSetup.defaultConfig?.browLidCoupling === 'number'
      ? initialSetup.defaultConfig.browLidCoupling
      : 1.0
  );
  const [dentalConfig, setDentalConfig] = useState<DentalArchConfig>(() => {
    const initialMouthStyle =
      hasPresetDefaultAnchor && initialSetup.defaultConfig
        ? initialSetup.defaultConfig.mouthStyle
        : initialSetup.preset.analysis.mouthStyle;
    return initialSetup.defaultConfig?.dentalConfig
      ? clampDentalArchConfig(initialSetup.defaultConfig.dentalConfig, initialMouthStyle)
      : createDefaultDentalConfig(initialMouthStyle);
  });
  const [mouthExpressiveConfig, setMouthExpressiveConfig] = useState<MouthExpressiveConfig>(() =>
    initialSetup.defaultConfig?.mouthExpressiveConfig
      ? clampMouthExpressiveConfig(initialSetup.defaultConfig.mouthExpressiveConfig)
      : {
          bigLaugh: { ...DEFAULT_BIG_LAUGH_CONFIG },
          oPucker: { ...DEFAULT_O_PUCKER_CONFIG },
          speechSkin: { ...DEFAULT_SPEECH_SKIN_CONFIG },
        }
  );
  const [oralDebugActive, setOralDebugActive] = useState(false);
  const [oralDebugAutoCycle, setOralDebugAutoCycle] = useState(false);
  const [oralDebugParams, setOralDebugParams] = useState<OralDebugPoseParams>(
    DEFAULT_ORAL_DEBUG_POSE
  );
  const [emotionOcularMap, setEmotionOcularMap] = useState<EmotionOcularConfigMap>(() => {
    let loaded: EmotionOcularConfigMap = {};
    if (initialSetup.defaultConfig?.emotionOcularMap) {
      loaded = sanitizeEmotionOcularMap(initialSetup.defaultConfig.emotionOcularMap);
    } else {
      try {
        const raw = localStorage.getItem(EMOTION_OCULAR_STORAGE_KEY);
        if (raw) {
          loaded = sanitizeEmotionOcularMap(JSON.parse(raw));
        }
      } catch {
        // Ignore storage errors
      }
    }
    setCustomEmotionOcularMap(loaded);
    return loaded;
  });
  const [emotionTransitionMs, setEmotionTransitionMs] = useState<number>(() => {
    if (typeof initialSetup.defaultConfig?.emotionTransitionMs === 'number') {
      return Math.max(0, Math.min(1000, initialSetup.defaultConfig.emotionTransitionMs));
    }
    try {
      const raw = localStorage.getItem(EMOTION_TRANSITION_STORAGE_KEY);
      if (raw !== null) {
        const parsed = Number(raw);
        if (Number.isFinite(parsed)) {
          return Math.max(0, Math.min(1000, parsed));
        }
      }
    } catch {
      // Ignore storage errors
    }
    return 500;
  });
  const [configEmotionId, setConfigEmotionId] = useState<AvatarExpression>('happy');
  const [previewEmotionMappingOnStage, setPreviewEmotionMappingOnStage] = useState<boolean>(true);
  const [showEmotionJsonAiPanel, setShowEmotionJsonAiPanel] = useState<boolean>(false);
  const [showEmotionRealismAdvanced, setShowEmotionRealismAdvanced] = useState<boolean>(true);
  const [emotionJsonText, setEmotionJsonText] = useState<string>(() =>
    serializeEmotionOcularConfigJson({}, 320, true)
  );
  const [emotionJsonError, setEmotionJsonError] = useState<string | null>(null);
  const [emotionJsonNotice, setEmotionJsonNotice] = useState<string | null>(null);
  const [emotionAiContext, setEmotionAiContext] = useState<string>('');
  const [emotionAiRule, setEmotionAiRule] = useState<string>('');
  const [emotionAiScope, setEmotionAiScope] = useState<'core' | 'all'>('core');
  const [emotionAiSummary, setEmotionAiSummary] = useState<string | null>(null);
  const [isGeneratingEmotionJson, setIsGeneratingEmotionJson] = useState<boolean>(false);
  const [copiedRules, setCopiedRules] = useState<boolean>(false);
  const [showPromptPreview, setShowPromptPreview] = useState<boolean>(false);
  const emotionJsonFileInputRef = useRef<HTMLInputElement | null>(null);
  const [subtitlesEnabled, setSubtitlesEnabled] = useState(true);
  const [subtitleStyle, setSubtitleStyle] = useState<SubtitleStyle>('classic');
  const [activeSubtitle, setActiveSubtitle] = useState('');
  const [uploadedSubtitleSchedule, setUploadedSubtitleSchedule] =
    useState<SubtitleSchedule | null>(null);
  const [isTranscribingSubtitles, setIsTranscribingSubtitles] = useState(false);
  const [subtitleGenError, setSubtitleGenError] = useState<string | null>(null);

  // Live Audio Call & Type-to-Talk Chat with Avatar state
  const [liveCallStatus, setLiveCallStatus] = useState<'idle' | 'connecting' | 'connected'>('idle');
  const [liveCallMuted, setLiveCallMuted] = useState(false);
  const [liveCallError, setLiveCallError] = useState<string | null>(null);
  const [networkPingMs, setNetworkPingMs] = useState<number>(35);
  const [isNetworkDegraded, setIsNetworkDegraded] = useState<boolean>(false);
  const networkPingMsRef = useRef<number>(35);
  const isNetworkDegradedRef = useRef<boolean>(false);
  const [liveCallSearchingQuery, setLiveCallSearchingQuery] = useState<string | null>(null);
  const [liveCallSources, setLiveCallSources] = useState<SearchSource[]>([]);
  const [avatarSentences, setAvatarSentences] = useState<string[]>([]);
  const [liveCallTextInput, setLiveCallTextInput] = useState('');
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraFacing, setCameraFacing] = useState<'user' | 'environment'>('user');
  const [cameraError, setCameraError] = useState<string | null>(null);

  const [webSearchEnabled, setWebSearchEnabled] = useState(true);
  const [chatMessages, setChatMessages] = useState<AvatarChatMessage[]>([]);
  const [chatInput, setChatInput] = useState('');
  const [isChatThinking, setIsChatThinking] = useState(false);
  const [chatError, setChatError] = useState<string | null>(null);
  const [chatVoiceMode, setChatVoiceMode] = useState<'auto' | 'browser'>('auto');
  const chatScrollRef = useRef<HTMLDivElement | null>(null);
  const subtitleClearTimerRef = useRef<number | null>(null);

  // Deterministic 25fps CFR Export + 16kHz Mono + Segmented Overlap + Sync Check
  const [audioOffsetSec, setAudioOffsetSec] = useState(0);
  const [segmentFrames, setSegmentFrames] = useState(75);
  const [overlapFrames, setOverlapFrames] = useState(10);
  const [hasExportableAudio, setHasExportableAudio] = useState(false);
  const [isSyncExporting, setIsSyncExporting] = useState(false);
  const [syncExportProgress, setSyncExportProgress] = useState<string | null>(null);
  const [syncExportError, setSyncExportError] = useState<string | null>(null);
  const [syncExportResult, setSyncExportResult] = useState<SyncExportResult | null>(null);
  const [isCheckingSync, setIsCheckingSync] = useState(false);

  // Saved facial anchor profiles & saved uploaded portraits
  const [savedAnchors, setSavedAnchors] = useState<SavedAnchorConfig[]>(
    () => initialSetup.savedAnchors
  );
  const [defaultAnchorId, setDefaultAnchorId] = useState<string | null>(
    () => initialSetup.defaultAnchorId
  );
  const [activeAnchorConfigId, setActiveAnchorConfigId] = useState<string | null>(
    () => initialSetup.defaultConfig?.id ?? null
  );
  const activeAnchorConfig = savedAnchors.find((c) => c.id === activeAnchorConfigId);
  const [anchorConfigName, setAnchorConfigName] = useState('');
  const [anchorSaveNotice, setAnchorSaveNotice] = useState<string | null>(null);
  const [studioInspectorTab, setStudioInspectorTab] = useState<
    'voice' | 'cast' | 'oral' | 'performance' | 'export'
  >('voice');
  const [showSavedAnchors, setShowSavedAnchors] = useState(false);
  const [showVoiceTimbre, setShowVoiceTimbre] = useState(false);
  const [showAvatarProfileModal, setShowAvatarProfileModal] = useState(false);
  const [avatarProfileModalTab, setAvatarProfileModalTab] = useState<
    'overview' | 'prompt' | 'import'
  >('overview');
  const anchorImportInputRef = useRef<HTMLInputElement | null>(null);

  const [savedPortraits, setSavedPortraits] = useState<SavedPortrait[]>([]);
  const [activeSavedPortraitId, setActiveSavedPortraitId] = useState<string | null>(null);
  const [portraitSaveName, setPortraitSaveName] = useState('');
  const [portraitSaveNotice, setPortraitSaveNotice] = useState<string | null>(null);
  const [isSavingPortrait, setIsSavingPortrait] = useState(false);

  // Heartbeat & Sentence-Synced Gesture/Pose + Optional Body/Limb Motion state
  const [heartbeatEnabled, setHeartbeatEnabled] = useState(true);
  const [heartbeatBpm, setHeartbeatBpm] = useState(72);
  const [gesturesEnabled, setGesturesEnabled] = useState(true);
  const [gestureIntensity, setGestureIntensity] = useState(1.0);
  const [bodyMotionEnabled, setBodyMotionEnabled] = useState(false);
  const [bodyMotionMode, setBodyMotionMode] = useState<BodyMotionMode>('tentacles');
  const [bodyMotionIntensity, setBodyMotionIntensity] = useState(1.0);
  const [vfxMode, setVfxMode] = useState<AvatarVfxMode>('auto-emotion');

  // Custom stage background image & modal border transparency
  const [customStageBgUrl, setCustomStageBgUrl] = useState<string | null>(() => {
    if (initialSetup.defaultConfig?.customStageBgUrl !== undefined) {
      return initialSetup.defaultConfig.customStageBgUrl ?? null;
    }
    try {
      return localStorage.getItem('voxframe-custom-stage-bg');
    } catch {
      return null;
    }
  });
  const customBgImgRef = useRef<HTMLImageElement | null>(null);
  useEffect(() => {
    let cancelled = false;
    if (customStageBgUrl) {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => {
        if (cancelled) return;
        customBgImgRef.current = img;
        setCustomBgVersion((v) => v + 1);
      };
      img.onerror = () => {
        if (cancelled) return;
        customBgImgRef.current = null;
        setCustomBgVersion((v) => v + 1);
      };
      img.src = customStageBgUrl;
    } else {
      customBgImgRef.current = null;
      setCustomBgVersion((v) => v + 1);
    }
    return () => {
      cancelled = true;
    };
  }, [customStageBgUrl]);

  const [modalBorderTransparency, setModalBorderTransparency] = useState<number>(() => {
    try {
      const saved = localStorage.getItem('voxframe-modal-border-transparency');
      if (saved !== null) {
        const n = Number(saved);
        if (Number.isFinite(n)) return Math.max(0, Math.min(1, n));
      }
    } catch {}
    return 0.15;
  });
  useEffect(() => {
    const timer = window.setTimeout(() => {
      try {
        localStorage.setItem('voxframe-modal-border-transparency', String(modalBorderTransparency));
      } catch {}
    }, 200);
    return () => window.clearTimeout(timer);
  }, [modalBorderTransparency]);

  // Direct DOM refs for 10Hz live telemetry/BPM/gesture readouts (zero React tree re-renders during live lip sync)
  const telemetryDbRef = useRef<HTMLSpanElement | null>(null);
  const telemetryHzRef = useRef<HTMLSpanElement | null>(null);
  const telemetryOpenPctRef = useRef<HTMLSpanElement | null>(null);
  const telemetryBarRef = useRef<HTMLDivElement | null>(null);
  const stageMicMeterBarRef = useRef<HTMLDivElement | null>(null);
  const stageMicDbRef = useRef<HTMLSpanElement | null>(null);
  const liveBpmTextRef = useRef<HTMLSpanElement | null>(null);
  const activeGestureLabelRef = useRef<HTMLParagraphElement | null>(null);
  const liveUiCacheRef = useRef({
    db: -999,
    hz: -999,
    pct: -999,
    micPct: -999,
    micDb: -999,
    bpm: -999,
    gestureText: '',
  });
  useEffect(() => {
    if (liveBpmTextRef.current) {
      liveBpmTextRef.current.textContent = heartbeatEnabled ? `${heartbeatBpm} BPM` : 'Paused';
    }
    if (activeGestureLabelRef.current) {
      activeGestureLabelRef.current.textContent = gesturesEnabled
        ? isLive
          ? 'Conversational · Natural Sway'
          : 'Sentence-synced'
        : 'Static';
    }
  }, [isLive, heartbeatEnabled, heartbeatBpm, gesturesEnabled]);

  // 2D Body & 21-Keypoint Hand Rig + IK + Semantic Gesture Library + External Drive
  const [bodyRig, setBodyRig] = useState<BodyRigState>(() =>
    buildDefaultBodyRigFromFace(
      hasPresetDefaultAnchor && initialSetup.defaultConfig
        ? initialSetup.defaultConfig.landmarks
        : initialSetup.preset.analysis.landmarks
    )
  );
  const [isDetectingBodyRig, setIsDetectingBodyRig] = useState(false);
  const [bodyRigNotice, setBodyRigNotice] = useState<string | null>(null);
  const [anchorEditTarget, setAnchorEditTarget] = useState<'face' | 'body'>('face');
  const [bodyDragMode, setBodyDragMode] = useState<'setup' | 'ik'>('setup');
  const [headTurnDebug, setHeadTurnDebug] = useState({
    enabled: false,
    yaw: 0,
    pitch: 0,
    rollDeg: 0,
    autoSweep: false,
    hideOverlayOnSweep: false,
  });
  const headTurnDebugRef = useRef(headTurnDebug);
  headTurnDebugRef.current = headTurnDebug;

  const handleUpdateHeadTurnDebug = useCallback((patch: Partial<typeof headTurnDebug>) => {
    if (patch.autoSweep || patch.enabled) {
      freezeAnchorSwayRef.current = false;
      setFreezeAnchorSway(false);
    }
    setHeadTurnDebug((prev) => ({ ...prev, ...patch }));
    standbyOcularVersionRef.current += 1;
  }, []);

  // Build the head-turn debug payload for the static standby / anchor-edit render path.
  // The live animation loop has its own inline builder; without this, dragging the
  // yaw/pitch sliders while editing anchors produced no visible head motion because
  // the standby render never received headTurnDebug.
  const buildStandbyHeadTurnDebug = useCallback((freezeSway: boolean, tSec: number) => {
    const htd = headTurnDebugRef.current;
    if (freezeSway || (!htd.enabled && !htd.autoSweep)) return null;
    if (!htd.autoSweep) {
      return {
        yaw: htd.yaw,
        pitch: htd.pitch,
        rollRad: (htd.rollDeg * Math.PI) / 180,
      };
    }
    const w = tSec * 0.95;
    return {
      yaw: Math.sin(w) * 0.70 + Math.sin(2 * w + 0.5) * 0.10,
      pitch: Math.sin(w * 0.5 + 1.0) * 0.28 + Math.sin(w * 1.5 + 0.3) * 0.05,
      rollRad: ((Math.sin(w + 0.7) * 3.0 + Math.sin(2 * w) * 0.9) * Math.PI) / 180,
    };
  }, []);

  const handleAddHairAnchor = useCallback(() => {
    setLandmarks((prev) => {
      const next = insertHairExtraAnchor(prev);
      landmarksRef.current = next;
      standbyOcularVersionRef.current += 1;
      return next;
    });
  }, []);

  const handleRemoveHairAnchor = useCallback(() => {
    setLandmarks((prev) => {
      const next = removeHairExtraAnchor(prev, selectedAnchorKey);
      landmarksRef.current = next;
      standbyOcularVersionRef.current += 1;
      return next;
    });
  }, [selectedAnchorKey]);

  const handleResetHairAnchors = useCallback(() => {
    setLandmarks((prev) => {
      const next = resetHairAnchors(prev);
      landmarksRef.current = next;
      standbyOcularVersionRef.current += 1;
      return next;
    });
  }, []);

  const handleUpdateHairSway = useCallback((v: number) => {
    setLandmarks((prev) => {
      const next = cloneLandmarks(prev);
      next.hairSwayIntensity = Math.max(0, Math.min(1.5, v));
      landmarksRef.current = next;
      standbyOcularVersionRef.current += 1;
      return next;
    });
  }, []);

  const compatibleSecondaryKeys = useMemo(
    () => (selectedAnchorKey ? getCompatibleContourKeys(landmarks, selectedAnchorKey) : new Set<string>()),
    [landmarks, selectedAnchorKey]
  );

  const maxMultiInsertable = useMemo(
    () =>
      selectedAnchorKey && secondaryAnchorKey
        ? getContourMaxInsertable(landmarks, selectedAnchorKey, secondaryAnchorKey)
        : 0,
    [landmarks, selectedAnchorKey, secondaryAnchorKey]
  );

  useEffect(() => {
    if (!selectedAnchorKey) {
      setSecondaryAnchorKey(null);
      setPickingSecondaryMode(false);
      return;
    }
    if (secondaryAnchorKey && !compatibleSecondaryKeys.has(secondaryAnchorKey)) {
      setSecondaryAnchorKey(null);
    }
  }, [selectedAnchorKey, secondaryAnchorKey, compatibleSecondaryKeys]);

  const handleInsertMultipleBetweenPoints = useCallback(() => {
    if (!selectedAnchorKey || !secondaryAnchorKey) return;
    const { next, insertedKeys } = insertMultipleAnchorsBetweenPoints(
      landmarksRef.current,
      selectedAnchorKey,
      secondaryAnchorKey,
      multiInsertCount
    );
    if (insertedKeys.length === 0) return;
    if (insertedKeys.some((k) => k.startsWith('upperLipExtra:') || k.startsWith('lowerLipExtra:'))) {
      setShowDetailedLipAnchors(true);
    } else if (insertedKeys.some((k) => k.includes('LidExtra:'))) {
      setShowFineEyeContour(true);
    } else if (insertedKeys.some((k) => k.includes('BrowExtra:'))) {
      setShowFineBrowContour(true);
    }
    landmarksRef.current = next;
    standbyOcularVersionRef.current += 1;
    setLandmarks(next);
    setPickingSecondaryMode(false);
    setSecondaryAnchorKey(null);
    setSelectedAnchorKey(insertedKeys[0]);
  }, [selectedAnchorKey, secondaryAnchorKey, multiInsertCount]);
  const [showBodySkeleton, setShowBodySkeleton] = useState(false);
  const [showHandAnchorStudio, setShowHandAnchorStudio] = useState(false);
  const [showMotionStudio, setShowMotionStudio] = useState(false);
  const [handAnchorStudioSide, setHandAnchorStudioSide] = useState<'left' | 'right'>('right');
  const [manualGestureOverride, setManualGestureOverride] =
    useState<GestureIntent | null>(null);
  const [showExternalDrivePanel, setShowExternalDrivePanel] = useState(false);
  const [externalDriveFrame, setExternalDriveFrame] =
    useState<ExternalMotionDriveFrame | null>(null);
  const [externalDriveJson, setExternalDriveJson] = useState(() =>
    JSON.stringify(
      {
        intent: 'pointing',
        rightWrist: { x: 690, y: 520 },
        rightPose: 'pointing',
        rightHandInFront: true,
      },
      null,
      2
    )
  );
  const [externalDriveError, setExternalDriveError] = useState<string | null>(null);
  const [characterAnimations, setCharacterAnimations] = useState<RigAnimationClip[]>(() =>
    buildCharacterDefaultAnimations()
  );
  const [activeAnimationId, setActiveAnimationId] = useState<string | null>(null);
  const [animationLoopMode, setAnimationLoopMode] = useState<boolean>(true);
  const animationLoopModeRef = useRef<boolean>(animationLoopMode);
  const characterAnimationsRef = useRef<RigAnimationClip[]>(characterAnimations);
  const activeAnimationIdRef = useRef<string | null>(activeAnimationId);
  const animationStartTimeRef = useRef<number>(0);
  const evaluatedAnimationRef = useRef<EvaluatedRigAnimation | null>(null);

  // Refs for 60fps canvas & Web Audio pipeline
  const stageViewportRef = useRef<HTMLDivElement | null>(null);
  const stageInnerTransformRef = useRef<HTMLDivElement | null>(null);
  const zoomPctBadgeRef = useRef<HTMLSpanElement | null>(null);
  const marqueeBoxElRef = useRef<HTMLDivElement | null>(null);
  const marqueeRectRef = useRef<{
    left: number;
    top: number;
    width: number;
    height: number;
  } | null>(null);
  const isDraggingAnchorOverlayRef = useRef(false);
  const standbyDrawRafRef = useRef(0);
  const deferredBodySegTimerRef = useRef(0);
  const wheelCommitTimerRef = useRef(0);
  const anchorZoomRef = useRef(1);
  const anchorPanRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const anchorTouchPtsRef = useRef<Map<number, { clientX: number; clientY: number }>>(new Map());
  const pinchStartRef = useRef<{
    dist: number;
    zoom: number;
    ox: number;
    oy: number;
  } | null>(null);
  const marqueeStartRef = useRef<{
    clientX: number;
    clientY: number;
    pointerId: number;
    rect: DOMRect;
  } | null>(null);
  const panDragStartRef = useRef<{
    clientX: number;
    clientY: number;
    panX: number;
    panY: number;
  } | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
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
  const handleSelectPlaybackSpeed = useCallback((nextSpeed: 0.25 | 0.5 | 1.0) => {
    setSpeechPlaybackSpeed(nextSpeed);
    speechPlaybackSpeedRef.current = nextSpeed;
    const src = activeBufferSourceRef.current;
    const pb = playbackTimelineRef.current;
    const ctx = audioCtxRef.current;
    if (src && pb && ctx) {
      const ctxLatency =
        (ctx as AudioContext & { outputLatency?: number }).outputLatency ||
        ctx.baseLatency ||
        0.015;
      const speakerLatency = Math.min(0.12, Math.max(0, ctxLatency));
      const curPos =
        Math.max(
          0,
          (ctx.currentTime - pb.anchorAudioTime - speakerLatency) *
            (pb.playbackSpeed ?? 1) +
            (pb.anchorTimelineTime ?? 0)
        );
      pb.anchorAudioTime = ctx.currentTime - speakerLatency;
      pb.anchorTimelineTime = curPos;
      pb.playbackSpeed = nextSpeed;
      try {
        src.playbackRate.setValueAtTime(nextSpeed, ctx.currentTime);
      } catch {
        src.playbackRate.value = nextSpeed;
      }
    }
  }, []);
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
  const ttsClientCacheRef = useRef<Map<string, AudioBuffer>>(new Map());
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
  const undoAnchorStackRef = useRef<Array<{ landmarks: FaceLandmarks; bodyRig: BodyRigState }>>([]);
  const redoAnchorStackRef = useRef<Array<{ landmarks: FaceLandmarks; bodyRig: BodyRigState }>>([]);
  const initialAnchorLandmarksRef = useRef<FaceLandmarks | null>(null);
  const initialAnchorBodyRigRef = useRef<BodyRigState | null>(null);
  const dragStartSnapshotRef = useRef<{ landmarks: FaceLandmarks; bodyRig: BodyRigState } | null>(null);
  const lastNudgeTimeRef = useRef<number>(0);

  const pushUndoSnapshot = useCallback(
    (explicitSnapshot?: { landmarks: FaceLandmarks; bodyRig: BodyRigState }) => {
      const snap = explicitSnapshot ?? {
        landmarks: cloneLandmarks(landmarksRef.current),
        bodyRig: cloneBodyRig(bodyRigRef.current),
      };
      undoAnchorStackRef.current.push(snap);
      if (undoAnchorStackRef.current.length > 50) {
        undoAnchorStackRef.current.shift();
      }
      redoAnchorStackRef.current = [];
      setCanUndoAnchor(true);
      setCanRedoAnchor(false);
    },
    []
  );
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

  useEffect(() => {
    isLiveRef.current = isLive;
  }, [isLive]);

  useEffect(() => {
    editingAnchorsRef.current = editingAnchors;
  }, [editingAnchors]);

  useEffect(() => {
    freezeAnchorSwayRef.current = freezeAnchorSway;
    standbyOcularVersionRef.current += 1;
  }, [freezeAnchorSway]);

  useEffect(() => {
    showAnchorMeshOverlayRef.current = showAnchorMeshOverlay;
    standbyOcularVersionRef.current += 1;
  }, [showAnchorMeshOverlay]);

  useEffect(() => {
    placingEyeStepRef.current = placingEyeStep;
  }, [placingEyeStep]);

  useEffect(() => {
    previewEyeInEditorRef.current = previewEyeInEditor;
  }, [previewEyeInEditor]);

  useEffect(() => {
    previewMaxClosureRef.current = previewMaxClosure;
  }, [previewMaxClosure]);

  useEffect(() => {
    previewBlinkHoldRef.current = previewBlinkHold;
  }, [previewBlinkHold]);

  useEffect(() => {
    landmarksRef.current = landmarks;
  }, [landmarks]);

  // Keep the unified binding mesh in sync. The rest lattice is snapshotted at the
  // moment anchor editing begins (so displacements are relative to the pose the
  // user started from), and rebuilt per portrait. Each landmarks change recomputes
  // the anchor-driven vertex displacements for the Rig/Wire overlay.
  useEffect(() => {
    const restKey = portraitSrc.length + ':' + portraitSrc.slice(0, 64) + ':' + (editingAnchors ? 1 : 0);
    const needRebuild =
      !faceRigMeshRef.current ||
      faceRigRestKeyRef.current !== restKey ||
      (editingAnchors && faceRigBuiltForEditRef.current === false);
    if (needRebuild) {
      faceRigMeshRef.current = buildFaceRigMesh(landmarks, 25, 25, 0.24, 6);
      faceRigStateRef.current = createFaceRigDeformState(faceRigMeshRef.current);
      faceRigRestKeyRef.current = restKey;
      faceRigBuiltForEditRef.current = editingAnchors;
    }
    const mesh = faceRigMeshRef.current;
    const state = faceRigStateRef.current;
    if (mesh && state) {
      deformFaceRigMesh(mesh, landmarks, state);
      faceRigWireRef.current = { mesh, state };
    }
  }, [landmarks, portraitSrc, editingAnchors]);

  useEffect(() => {
    mouthStyleRef.current = analysis.mouthStyle;
    oralDebugVersionRef.current += 1;
  }, [analysis.mouthStyle]);

  useEffect(() => {
    sensitivityRef.current = sensitivity;
  }, [sensitivity]);

  useEffect(() => {
    verticalSensitivityRef.current = verticalSensitivity;
  }, [verticalSensitivity]);

  useEffect(() => {
    horizontalSensitivityRef.current = horizontalSensitivity;
  }, [horizontalSensitivity]);

  useEffect(() => {
    teethBalanceRef.current = teethBalance;
    oralDebugVersionRef.current += 1;
  }, [teethBalance]);

  useEffect(() => {
    teethGapRef.current = teethGap;
    oralDebugVersionRef.current += 1;
  }, [teethGap]);

  useEffect(() => {
    smoothingRef.current = smoothing;
  }, [smoothing]);

  useEffect(() => {
    mouthResponseRef.current = mouthResponse;
  }, [mouthResponse]);

  useEffect(() => {
    mouthDampingRef.current = mouthDamping;
  }, [mouthDamping]);

  useEffect(() => {
    visualLeadFramesRef.current = visualLeadFrames;
    setVisualLeadInput((prev) => {
      const parsed = Number(prev);
      return Number.isFinite(parsed) && Math.abs(parsed - visualLeadFrames) < 0.0005 && prev.trim() !== ''
        ? prev
        : visualLeadFrames.toFixed(2);
    });
  }, [visualLeadFrames]);

  useEffect(() => {
    heartbeatEnabledRef.current = heartbeatEnabled;
  }, [heartbeatEnabled]);

  useEffect(() => {
    heartbeatBpmRef.current = heartbeatBpm;
  }, [heartbeatBpm]);

  useEffect(() => {
    gesturesEnabledRef.current = gesturesEnabled;
  }, [gesturesEnabled]);

  useEffect(() => {
    gestureIntensityRef.current = gestureIntensity;
  }, [gestureIntensity]);

  useEffect(() => {
    bodyMotionEnabledRef.current = bodyMotionEnabled;
  }, [bodyMotionEnabled]);

  useEffect(() => {
    bodyMotionModeRef.current = bodyMotionMode;
  }, [bodyMotionMode]);

  useEffect(() => {
    bodyMotionIntensityRef.current = bodyMotionIntensity;
  }, [bodyMotionIntensity]);

  useEffect(() => {
    vfxModeRef.current = vfxMode;
  }, [vfxMode]);

  useEffect(() => {
    anchorZoomRef.current = anchorZoom;
  }, [anchorZoom]);

  useEffect(() => {
    anchorPanRef.current = anchorPan;
  }, [anchorPan]);

  useEffect(() => {
    bodyRigRef.current = bodyRig;
    if (!bufferRef.current) return;
    if (editingAnchors && isDraggingAnchorOverlay) return;
    const rebuildCache = () => {
      if (!bufferRef.current) return;
      bodySegCacheRef.current =
        buildBodySegRigCache(
          bufferRef.current.pixels,
          CANVAS_SIZE,
          bodyRig,
          landmarksRef.current
        ) ?? null;
    };
    if (!editingAnchors) {
      rebuildCache();
      return;
    }
    const timer = window.setTimeout(rebuildCache, 180);
    return () => window.clearTimeout(timer);
  }, [bodyRig, editingAnchors, isDraggingAnchorOverlay]);

  useEffect(() => {
    showBodySkeletonRef.current = showBodySkeleton;
  }, [showBodySkeleton]);

  useEffect(() => {
    manualGestureOverrideRef.current = manualGestureOverride;
  }, [manualGestureOverride]);

  useEffect(() => {
    externalDriveFrameRef.current = externalDriveFrame;
  }, [externalDriveFrame]);

  useEffect(() => {
    characterAnimationsRef.current = characterAnimations;
  }, [characterAnimations]);

  useEffect(() => {
    activeAnimationIdRef.current = activeAnimationId;
    animationStartTimeRef.current = performance.now() / 1000;
  }, [activeAnimationId]);

  useEffect(() => {
    animationLoopModeRef.current = animationLoopMode;
  }, [animationLoopMode]);

  useEffect(() => {
    loadSavedPortraits().then((portraits) => {
      setSavedPortraits(portraits);
      const defCfg = initialSetupRef.current?.defaultConfig;
      if (defCfg && defCfg.presetId === 'custom') {
        const matched = defCfg.savedPortraitId
          ? portraits.find((p) => p.id === defCfg.savedPortraitId)
          : portraits.find(
              (p) =>
                p.name.toLowerCase() === defCfg.name.toLowerCase() ||
                p.analysis.speciesOrLabel === defCfg.speciesOrLabel
            );
        if (matched) {
          setSelectedPresetId('custom');
          setActiveSavedPortraitId(matched.id);
          setPortraitSaveName(matched.name);
          setPortraitSrc(matched.imageDataUrl);
          const clonedLm = cloneLandmarks(defCfg.landmarks);
          if (defCfg.eyebrowConfig && !clonedLm.eyebrowConfig) {
            clonedLm.eyebrowConfig = clampEyebrowConfig(defCfg.eyebrowConfig);
          }
          setLandmarks(clonedLm);
          setAnalysis({
            ...matched.analysis,
            mouthStyle: defCfg.mouthStyle,
            speciesOrLabel: defCfg.speciesOrLabel || matched.analysis.speciesOrLabel,
            landmarks: clonedLm,
          });
          if (matched.analysis.suggestedVoice) {
            setTtsVoice(matched.analysis.suggestedVoice);
          }
        } else {
          const clonedLm = cloneLandmarks(defCfg.landmarks);
          if (defCfg.eyebrowConfig && !clonedLm.eyebrowConfig) {
            clonedLm.eyebrowConfig = clampEyebrowConfig(defCfg.eyebrowConfig);
          }
          setLandmarks(clonedLm);
          setAnalysis((prev) => ({
            ...prev,
            mouthStyle: defCfg.mouthStyle,
            speciesOrLabel: defCfg.speciesOrLabel || prev.speciesOrLabel,
            landmarks: clonedLm,
          }));
        }
        if (defCfg && defCfg.id) {
          setActiveAnchorConfigId(defCfg.id);
        }
        if (typeof defCfg?.sensitivity === 'number') {
          setSensitivity(defCfg.sensitivity);
          setSensitivityInput(defCfg.sensitivity.toFixed(2));
        }
        if (typeof defCfg?.verticalSensitivity === 'number') {
          setVerticalSensitivity(defCfg.verticalSensitivity);
          setVerticalSensitivityInput(defCfg.verticalSensitivity.toFixed(2));
        }
        if (typeof defCfg?.horizontalSensitivity === 'number') {
          setHorizontalSensitivity(defCfg.horizontalSensitivity);
          setHorizontalSensitivityInput(defCfg.horizontalSensitivity.toFixed(2));
        }
        if (typeof defCfg?.smoothing === 'number') setSmoothing(defCfg.smoothing);
        if (typeof defCfg?.mouthResponse === 'number') setMouthResponse(defCfg.mouthResponse);
        if (typeof defCfg?.mouthDamping === 'number') setMouthDamping(defCfg.mouthDamping);
        if (typeof defCfg?.visualLeadFrames === 'number') {
          setVisualLeadFrames(defCfg.visualLeadFrames);
          setVisualLeadInput(defCfg.visualLeadFrames.toFixed(2));
        }
        if (typeof defCfg?.teethBalance === 'number') setTeethBalance(defCfg.teethBalance);
        if (typeof defCfg?.teethGap === 'number') setTeethGap(defCfg.teethGap);
        if (typeof defCfg?.eyebrowRaise === 'number') setEyebrowRaise(defCfg.eyebrowRaise);
        if (typeof defCfg?.browLidCoupling === 'number') setBrowLidCoupling(defCfg.browLidCoupling);
        if (defCfg?.dentalConfig) {
          setDentalConfig(
            clampDentalArchConfig(
              defCfg.dentalConfig,
              defCfg.mouthStyle || analysis.mouthStyle
            )
          );
        } else if (defCfg?.mouthStyle) {
          setDentalConfig(createDefaultDentalConfig(defCfg.mouthStyle));
        }
        if (defCfg?.mouthExpressiveConfig) {
          setMouthExpressiveConfig(clampMouthExpressiveConfig(defCfg.mouthExpressiveConfig));
        }
        if (defCfg?.emotionOcularMap) {
          const clean = sanitizeEmotionOcularMap(defCfg.emotionOcularMap);
          setCustomEmotionOcularMap(clean);
          setEmotionOcularMap(clean);
        }
        if (typeof defCfg?.emotionTransitionMs === 'number') {
          setEmotionTransitionMs(Math.max(0, Math.min(1000, defCfg.emotionTransitionMs)));
        }
        if (typeof defCfg?.avatarScale === 'number') {
          setAvatarScale(defCfg.avatarScale);
          setAvatarScaleInput(defCfg.avatarScale.toFixed(2));
        }
        if (typeof defCfg?.avatarOffsetY === 'number') setAvatarOffsetY(defCfg.avatarOffsetY);
        if (defCfg?.backdropMode) setBackdropMode(defCfg.backdropMode);
        if (defCfg?.customStageBgUrl !== undefined) {
          setCustomStageBgUrl(defCfg.customStageBgUrl ?? null);
        }
        if (typeof defCfg?.isolateSubjectCutout === 'boolean') {
          setIsolateSubjectCutout(defCfg.isolateSubjectCutout);
          isolateSubjectCutoutRef.current = defCfg.isolateSubjectCutout;
        }
        if (typeof defCfg?.autoExpression === 'boolean') setAutoExpression(defCfg.autoExpression);
        if (defCfg?.avatarExpression) setAvatarExpression(defCfg.avatarExpression);
        if (typeof defCfg?.avatarEmotionIntensity === 'number') {
          setAvatarEmotionIntensity(defCfg.avatarEmotionIntensity);
        }
        if (defCfg?.vfxMode) setVfxMode(defCfg.vfxMode);
        if (defCfg?.defaultLanguage) setDefaultLanguage(defCfg.defaultLanguage);
        if (defCfg?.ttsVoice) setTtsVoice(defCfg.ttsVoice);
        if (defCfg?.ttsStyle) setTtsStyle(defCfg.ttsStyle);
        if (typeof defCfg?.browserPitch === 'number') setBrowserPitch(defCfg.browserPitch);
        if (typeof defCfg?.browserRate === 'number') setBrowserRate(defCfg.browserRate);
        if (defCfg?.voiceTimbre) setVoiceTimbre(defCfg.voiceTimbre);
        if (typeof defCfg?.heartbeatEnabled === 'boolean') setHeartbeatEnabled(defCfg.heartbeatEnabled);
        if (typeof defCfg?.heartbeatBpm === 'number') setHeartbeatBpm(defCfg.heartbeatBpm);
        if (typeof defCfg?.gesturesEnabled === 'boolean') setGesturesEnabled(defCfg.gesturesEnabled);
        if (typeof defCfg?.gestureIntensity === 'number') setGestureIntensity(defCfg.gestureIntensity);
        if (typeof defCfg?.bodyMotionEnabled === 'boolean') setBodyMotionEnabled(defCfg.bodyMotionEnabled);
        if (defCfg?.bodyMotionMode) setBodyMotionMode(defCfg.bodyMotionMode);
        if (typeof defCfg?.bodyMotionIntensity === 'number') setBodyMotionIntensity(defCfg.bodyMotionIntensity);
        if (typeof defCfg?.subtitlesEnabled === 'boolean') setSubtitlesEnabled(defCfg.subtitlesEnabled);
        if (defCfg?.subtitleStyle) setSubtitleStyle(defCfg.subtitleStyle);
        if (defCfg?.bodyRig) setBodyRig(defCfg.bodyRig);
      }
    });
  }, []);

  useEffect(() => {
    avatarExpressionRef.current = avatarExpression;
  }, [avatarExpression]);

  useEffect(() => {
    avatarEmotionIntensityRef.current = avatarEmotionIntensity;
  }, [avatarEmotionIntensity]);

  useEffect(() => {
    autoExpressionRef.current = autoExpression;
  }, [autoExpression]);

  useEffect(() => {
    eyebrowRaiseRef.current = eyebrowRaise;
    standbyOcularVersionRef.current += 1;
  }, [eyebrowRaise]);

  useEffect(() => {
    browLidCouplingRef.current = browLidCoupling;
    standbyOcularVersionRef.current += 1;
  }, [browLidCoupling]);

  useEffect(() => {
    dentalConfigRef.current = dentalConfig;
    oralDebugVersionRef.current += 1;
    standbyOcularVersionRef.current += 1;
  }, [dentalConfig]);

  useEffect(() => {
    mouthExpressiveConfigRef.current = mouthExpressiveConfig;
    oralDebugVersionRef.current += 1;
    standbyOcularVersionRef.current += 1;
  }, [mouthExpressiveConfig]);

  useEffect(() => {
    oralDebugActiveRef.current = oralDebugActive;
    oralDebugVersionRef.current += 1;
  }, [oralDebugActive]);

  useEffect(() => {
    oralDebugAutoCycleRef.current = oralDebugAutoCycle;
    oralDebugVersionRef.current += 1;
  }, [oralDebugAutoCycle]);

  useEffect(() => {
    oralDebugParamsRef.current = oralDebugParams;
    oralDebugVersionRef.current += 1;
  }, [oralDebugParams]);

  useEffect(() => {
    setCustomEmotionOcularMap(emotionOcularMap);
    standbyOcularVersionRef.current += 1;
    const timer = window.setTimeout(() => {
      try {
        localStorage.setItem(EMOTION_OCULAR_STORAGE_KEY, JSON.stringify(emotionOcularMap));
      } catch {
        // Ignore storage quota errors
      }
    }, 200);
    return () => window.clearTimeout(timer);
  }, [emotionOcularMap]);

  useEffect(() => {
    emotionTransitionMsRef.current = emotionTransitionMs;
    standbyOcularVersionRef.current += 1;
    const timer = window.setTimeout(() => {
      try {
        localStorage.setItem(EMOTION_TRANSITION_STORAGE_KEY, String(emotionTransitionMs));
      } catch {
        // Ignore storage errors
      }
    }, 200);
    return () => window.clearTimeout(timer);
  }, [emotionTransitionMs]);

  useEffect(() => {
    avatarEmotionIntensityRef.current = avatarEmotionIntensity;
    standbyOcularVersionRef.current += 1;
  }, [avatarEmotionIntensity]);

  useEffect(() => {
    avatarScaleRef.current = avatarScale;
  }, [avatarScale]);

  useEffect(() => {
    avatarOffsetYRef.current = avatarOffsetY;
  }, [avatarOffsetY]);

  useEffect(() => {
    backdropModeRef.current = backdropMode;
  }, [backdropMode]);

  useEffect(() => {
    isolateSubjectCutoutRef.current = isolateSubjectCutout;
  }, [isolateSubjectCutout]);

  useEffect(() => {
    subtitlesEnabledRef.current = subtitlesEnabled;
  }, [subtitlesEnabled]);

  useEffect(() => {
    subtitleStyleRef.current = subtitleStyle;
  }, [subtitleStyle]);

  useEffect(() => {
    activeSubtitleRef.current = activeSubtitle;
  }, [activeSubtitle]);

  useEffect(() => {
    defaultLanguageRef.current = defaultLanguage;
  }, [defaultLanguage]);

  // Real-time speech-to-subtitle capture when Live Microphone + Captions are active
  useEffect(() => {
    if (!isLive || !micActive || audioMode !== 'microphone' || !subtitlesEnabled) {
      if (liveMicSubtitleTimerRef.current !== null) {
        window.clearTimeout(liveMicSubtitleTimerRef.current);
        liveMicSubtitleTimerRef.current = null;
      }
      return;
    }

    type BrowserSpeechRec = {
      continuous: boolean;
      interimResults: boolean;
      lang: string;
      onresult: ((ev: {
        resultIndex: number;
        results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }>;
      }) => void) | null;
      onerror: (() => void) | null;
      onend: (() => void) | null;
      start: () => void;
      stop: () => void;
    };
    const win = window as unknown as {
      SpeechRecognition?: new () => BrowserSpeechRec;
      webkitSpeechRecognition?: new () => BrowserSpeechRec;
    };
    const RecCtor = win.SpeechRecognition || win.webkitSpeechRecognition;
    if (!RecCtor) return;

    let stopped = false;
    const rec = new RecCtor();
    rec.continuous = true;
    rec.interimResults = true;
    rec.lang =
      defaultLanguage !== 'auto'
        ? defaultLanguage
        : typeof navigator !== 'undefined' && navigator.language
          ? navigator.language
          : 'zh-CN';

    rec.onresult = (event) => {
      if (stopped) return;
      let latestText = '';
      for (let i = Math.max(0, event.resultIndex); i < event.results.length; i++) {
        const piece = event.results[i]?.[0]?.transcript || '';
        if (piece) latestText += (latestText ? ' ' : '') + piece;
      }
      const formatted = formatLiveSubtitleWindow(latestText);
      if (formatted) {
        activeSubtitleRef.current = formatted;
        setActiveSubtitle(formatted);
        if (liveMicSubtitleTimerRef.current !== null) {
          window.clearTimeout(liveMicSubtitleTimerRef.current);
        }
        liveMicSubtitleTimerRef.current = window.setTimeout(() => {
          activeSubtitleRef.current = '';
          setActiveSubtitle('');
        }, 2400);
      }
    };

    rec.onerror = () => {
      // Non-fatal: audio lip-sync keeps running cleanly even if browser STT pauses
    };

    rec.onend = () => {
      if (!stopped && isLiveRef.current && audioModeRef.current === 'microphone' && subtitlesEnabledRef.current) {
        try {
          rec.start();
        } catch {
          // Ignore restart race
        }
      }
    };

    try {
      rec.start();
    } catch {
      // Ignore permission/busy error
    }

    return () => {
      stopped = true;
      if (liveMicSubtitleTimerRef.current !== null) {
        window.clearTimeout(liveMicSubtitleTimerRef.current);
        liveMicSubtitleTimerRef.current = null;
      }
      try {
        rec.onend = null;
        rec.stop();
      } catch {
        // Ignore stop errors
      }
    };
  }, [isLive, micActive, audioMode, subtitlesEnabled, defaultLanguage]);

  useEffect(() => {
    loopAudioRef.current = loopAudio;
    if (activeBufferSourceRef.current) {
      activeBufferSourceRef.current.loop = loopAudio;
    }
    if (loopAudio && playbackTimelineRef.current) {
      playbackTimelineRef.current.wasLooped = true;
    }
  }, [loopAudio]);

  useEffect(() => {
    voiceTimbreRef.current = voiceTimbre;
    timbreChainRef.current?.update(voiceTimbre);
    const timer = window.setTimeout(() => {
      try {
        localStorage.setItem('voxframe-voice-timbre', JSON.stringify(voiceTimbre));
      } catch {
        // Ignore storage errors
      }
    }, 200);
    return () => window.clearTimeout(timer);
  }, [voiceTimbre]);

  useEffect(() => {
    audioModeRef.current = audioMode;
  }, [audioMode]);

  useEffect(() => {
    micActiveRef.current = micActive;
  }, [micActive]);

  useEffect(() => {
    liveCallStatusRef.current = liveCallStatus;
  }, [liveCallStatus]);

  useEffect(() => {
    liveCallMutedRef.current = liveCallMuted;
    if (liveCallRecordGainRef.current) {
      liveCallRecordGainRef.current.gain.value = liveCallMuted ? 0 : 1;
    }
  }, [liveCallMuted]);

  const handleLandmarksChange = useCallback((next: FaceLandmarks) => {
    const prev = landmarksRef.current;
    if (
      next.leftEyeConfig !== prev.leftEyeConfig ||
      next.rightEyeConfig !== prev.rightEyeConfig
    ) {
      previewEyeInEditorRef.current = true;
      setPreviewEyeInEditor(true);
    }
    landmarksRef.current = next;
    setLandmarks(next);
  }, []);

  // Load portrait into offscreen square buffer when portraitSrc changes, and resample eyelid/skin colors when anchors move
  const refreshPortraitBuffer = useCallback(
    (src: string, anchorLandmarks: FaceLandmarks) => {
      const updateSamplesAndDrawStandby = (
        prepared: PreparedPortrait,
        lm: FaceLandmarks,
        skipSlowColorResample = false
      ) => {
        if (!skipSlowColorResample) {
          const sampledLids = sampleCleanEyelidColors(prepared.buffer, lm, prepared.pixels);
          prepared.eyelidColorLeft = sampledLids.left;
          prepared.eyelidColorRight = sampledLids.right;
          prepared.skinLuminance = sampleLuminanceAt(
            prepared.buffer,
            (lm.mouthLeft.x + lm.mouthRight.x) * 0.5,
            Math.max(10, lm.upperLip.y - 32),
            prepared.pixels
          );
        }

        const canvas = canvasRef.current;
        const ctx =
          cachedCanvasCtxRef.current && cachedCanvasCtxRef.current.canvas === canvas
            ? cachedCanvasCtxRef.current.ctx
            : canvas?.getContext('2d') ?? null;
        if (canvas && ctx && cachedCanvasCtxRef.current?.canvas !== canvas) {
          cachedCanvasCtxRef.current = { canvas, ctx };
        }
        if (canvas && ctx && !isLiveRef.current) {
          const useOralPreview =
            oralDebugActiveRef.current &&
            !oralDebugAutoCycleRef.current;
          const dbg = oralDebugParamsRef.current;
          renderLipSyncFrame({
            ctx,
            sourceCanvas: prepared.buffer,
            sourcePixels: prepared.pixels,
            width: CANVAS_SIZE,
            height: CANVAS_SIZE,
            landmarks: landmarksRef.current,
            mouthStyle: mouthStyleRef.current,
            openness: useOralPreview ? dbg.openness : 0,
            spread: useOralPreview ? dbg.spread : 0,
            roundness: useOralPreview ? dbg.roundness : 0,
            tongueLift: useOralPreview ? dbg.tongueLift : 0.04,
            tongueCurl: useOralPreview ? dbg.tongueCurl : 0,
            tongueBlade: useOralPreview ? dbg.tongueBlade : 0,
            tongueProtrusion: useOralPreview ? dbg.tongueProtrusion : 0,
            lipPress: useOralPreview ? dbg.lipPress : 0,
            labiodental: useOralPreview ? dbg.labiodental : 0,
            timeSec: 0,
            isLive: false,
            eyelidColorLeft: prepared.eyelidColorLeft,
            eyelidColorRight: prepared.eyelidColorRight,
            skinLuminance: prepared.skinLuminance,
            armRig: prepared.armRig,
            teethBalance: teethBalanceRef.current,
            teethGap: teethGapRef.current,
            dentalConfig: dentalConfigRef.current,
            mouthExpressiveConfig: mouthExpressiveConfigRef.current,
            mouthResponse: mouthResponseRef.current,
            mouthDamping: mouthDampingRef.current,
            expression: avatarExpressionRef.current,
            ocular: editingAnchorsRef.current
              ? undefined
              : (liveOcularSmootherRef.current.getCurrentState() ?? undefined),
            eyebrowRaise: eyebrowRaiseRef.current,
            browLidCoupling: browLidCouplingRef.current,
            avatarScale: avatarScaleRef.current,
            avatarOffsetY: avatarOffsetYRef.current,
            backdropMode: backdropModeRef.current,
            vfxMode: vfxModeRef.current,
            bodyRig: bodyRigRef.current,
            bodySegCache: bodySegCacheRef.current,
            externalMotionDrive:
              editingAnchorsRef.current && freezeAnchorSwayRef.current
                ? null
                : externalDriveFrameRef.current,
            evaluatedAnimation:
              editingAnchorsRef.current && freezeAnchorSwayRef.current
                ? null
                : evaluatedAnimationRef.current,
            showBodySkeletonOverlay: showBodySkeletonRef.current,
            mouseTargetPx: null,
            editingAnchors: editingAnchorsRef.current,
            previewSpeakingDeform: previewSpeakingDeformRef.current,
            previewEyeCustomization:
              (previewEyeInEditorRef.current || previewBlinkHoldRef.current) && placingEyeStepRef.current === 'idle',
            previewMaxEyelidClosure: previewMaxClosureRef.current || previewBlinkHoldRef.current,
            emotionIntensity: avatarEmotionIntensityRef.current,
            customBgImage: customBgImgRef.current,
            isolateSubjectCutout: isolateSubjectCutoutRef.current,
            showMeshDeformOverlay: editingAnchorsRef.current && showAnchorMeshOverlayRef.current,
            faceRigWire: editingAnchorsRef.current && showAnchorMeshOverlayRef.current ? faceRigWireRef.current : null,
            headTurnDebug: buildStandbyHeadTurnDebug(
              editingAnchorsRef.current && freezeAnchorSwayRef.current,
              0
            ),
          });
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
        }
      };

      if (loadedPortraitSrcRef.current === src && bufferRef.current) {
        if (standbyDrawRafRef.current) {
          window.cancelAnimationFrame(standbyDrawRafRef.current);
        }
        standbyDrawRafRef.current = window.requestAnimationFrame(() => {
          standbyDrawRafRef.current = 0;
          const prepared = bufferRef.current;
          if (!prepared) return;
          const skipSlowResample =
            editingAnchorsRef.current && isDraggingAnchorOverlayRef.current;
          updateSamplesAndDrawStandby(prepared, landmarksRef.current, skipSlowResample);
        });
        return;
      }

      const loadToken = ++portraitLoadTokenRef.current;
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.decoding = 'async';
      img.onload = () => {
        if (portraitLoadTokenRef.current !== loadToken) return;
        const prepared = preparePortraitBuffer(img, CANVAS_SIZE);
        loadedPortraitSrcRef.current = src;
        bufferRef.current = prepared;
        setPortraitGeometry({
          naturalWidth: prepared.sourceWidth,
          naturalHeight: prepared.sourceHeight,
          crop: prepared.crop,
        });
        if (isLiveRef.current) {
          bodySegCacheRef.current =
            buildBodySegRigCache(
              prepared.pixels,
              CANVAS_SIZE,
              bodyRigRef.current,
              landmarksRef.current
            ) ?? null;
          updateSamplesAndDrawStandby(prepared, landmarksRef.current, false);
        } else {
          // Paint the initial standby frame immediately before deferring body segmentation setup
          updateSamplesAndDrawStandby(prepared, landmarksRef.current, false);
          if (deferredBodySegTimerRef.current) {
            window.clearTimeout(deferredBodySegTimerRef.current);
          }
          deferredBodySegTimerRef.current = window.setTimeout(() => {
            deferredBodySegTimerRef.current = 0;
            if (portraitLoadTokenRef.current !== loadToken || !bufferRef.current) return;
            bodySegCacheRef.current =
              buildBodySegRigCache(
                prepared.pixels,
                CANVAS_SIZE,
                bodyRigRef.current,
                landmarksRef.current
              ) ?? null;
          }, 0);
        }
      };
      img.src = src;
    },
    []
  );

  useEffect(() => {
    return () => {
      if (standbyDrawRafRef.current) {
        window.cancelAnimationFrame(standbyDrawRafRef.current);
        standbyDrawRafRef.current = 0;
      }
      if (deferredBodySegTimerRef.current) {
        window.clearTimeout(deferredBodySegTimerRef.current);
        deferredBodySegTimerRef.current = 0;
      }
      if (wheelCommitTimerRef.current) {
        window.clearTimeout(wheelCommitTimerRef.current);
        wheelCommitTimerRef.current = 0;
      }
    };
  }, []);

  // Redraw standby canvas preview once whenever portrait, landmarks, eye config, stature, body rig, or backdrop changes
  useEffect(() => {
    refreshPortraitBuffer(portraitSrc, landmarks);
  }, [
    portraitSrc,
    landmarks,
    avatarScale,
    avatarOffsetY,
    backdropMode,
    isolateSubjectCutout,
    customStageBgUrl,
    customBgVersion,
    editingAnchors,
    previewEyeInEditor,
    previewMaxClosure,
    previewSpeakingDeform,
    showAnchorMeshOverlay,
    placingEyeStep,
    bodyRig,
    showBodySkeleton,
    refreshPortraitBuffer,
  ]);

  // Ensure AudioContext + AnalyserNode + Recording & PiP Keepalive destinations exist
  const ensureAudioGraph = useCallback(async () => {
    if (!audioCtxRef.current) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext })
          .webkitAudioContext;
      const ctx = new AudioCtx();
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 1024;
      analyser.smoothingTimeConstant = 0.08;

      // Raw direct connection to analyser with zero pre-filtering
      const micRawInput = ctx.createGain();
      micRawInput.gain.value = 1;
      micRawInput.connect(analyser);

      // Silent 0-gain sink from analyser -> ctx.destination forces Chromium to pull
      // MediaStreamAudioSourceNode (mic) continuously with zero speaker feedback.
      const silentAnalyserSink = ctx.createGain();
      silentAnalyserSink.gain.value = 0;
      analyser.connect(silentAnalyserSink);
      silentAnalyserSink.connect(ctx.destination);

      const recordDest = ctx.createMediaStreamDestination();
      const pipKeepaliveDest = ctx.createMediaStreamDestination();
      const micRecordGain = ctx.createGain();
      micRecordGain.gain.value = 1;
      micRecordGain.connect(recordDest);

      // Inaudible -100dB keepalive ensures recordDest & pipKeepaliveDest always emit PCM frames
      // so MediaRecorder and mobile Picture-in-Picture keep AudioContext + mic active in background without echo.
      if (typeof ctx.createConstantSource === 'function') {
        const keepalive = ctx.createConstantSource();
        keepalive.offset.value = 1;
        const keepaliveGain = ctx.createGain();
        keepaliveGain.gain.value = 0.00001;
        keepalive.connect(keepaliveGain);
        keepaliveGain.connect(recordDest);
        keepaliveGain.connect(pipKeepaliveDest);
        keepalive.start();
        recordKeepaliveRef.current = keepalive;
      }

      const timbreChain = createVoiceTimbreChain(ctx);
      timbreChain.update(voiceTimbreRef.current);
      timbreChain.output.connect(ctx.destination);
      timbreChain.output.connect(recordDest);

      // Auto-resume if mobile OS interrupts/suspends AudioContext while Live, PiP, or Live Call is active
      ctx.onstatechange = () => {
        if (
          ctx.state === 'suspended' &&
          (isLiveRef.current || isPipActiveRef.current || liveCallStatusRef.current !== 'idle')
        ) {
          void ctx.resume().catch(() => {});
        }
      };

      audioCtxRef.current = ctx;
      analyserRef.current = analyser;
      micAnalysisInputRef.current = micRawInput;
      recordDestRef.current = recordDest;
      pipKeepaliveDestRef.current = pipKeepaliveDest;
      micRecordGainRef.current = micRecordGain;
      timbreChainRef.current = timbreChain;
    }

    if (audioCtxRef.current.state === 'suspended') {
      await audioCtxRef.current.resume();
    }

    return {
      ctx: audioCtxRef.current,
      analyser: analyserRef.current!,
      micAnalysisInput: micAnalysisInputRef.current!,
      recordDest: recordDestRef.current!,
      pipKeepaliveDest: pipKeepaliveDestRef.current!,
      micRecordGain: micRecordGainRef.current!,
      timbreInput: timbreChainRef.current!.input,
    };
  }, []);

  const stopMicrophone = useCallback(() => {
    if (micSourceRef.current) {
      micSourceRef.current.disconnect();
      micSourceRef.current = null;
    }
    if (micStreamRef.current) {
      micStreamRef.current.getTracks().forEach((t) => t.stop());
      micStreamRef.current = null;
    }
    micVoicedHoldUntilRef.current = 0;
    micVocalGateRef.current = 0;
    micActiveRef.current = false;
    liveUiCacheRef.current.micPct = -999;
    liveUiCacheRef.current.micDb = -999;
    if (stageMicMeterBarRef.current) {
      stageMicMeterBarRef.current.style.width = '0%';
    }
    if (stageMicDbRef.current) {
      stageMicDbRef.current.textContent = '-- dB';
    }
    setMicActive(false);
  }, []);

  const requestMicrophoneStream = async (): Promise<MediaStream> => {
    if (!navigator.mediaDevices?.getUserMedia) {
      throw new Error('Microphone API is not supported in this browser.');
    }
    return await navigator.mediaDevices.getUserMedia({
      audio: true,
      video: false,
    });
  };

  const startMicrophone = useCallback(async () => {
    setMicError(null);
    try {
      const { ctx, micAnalysisInput, micRecordGain } = await ensureAudioGraph();
      if (ctx.state === 'suspended') {
        await ctx.resume();
      }
      if (
        micSourceRef.current &&
        micStreamRef.current &&
        micStreamRef.current.getAudioTracks().some((t) => t.readyState === 'live')
      ) {
        micActiveRef.current = true;
        setMicActive(true);
        return true;
      }
      if (micSourceRef.current) {
        micSourceRef.current.disconnect();
        micSourceRef.current = null;
      }
      if (micStreamRef.current) {
        micStreamRef.current.getTracks().forEach((t) => t.stop());
        micStreamRef.current = null;
      }
      const stream = await requestMicrophoneStream();
      if (ctx.state === 'suspended') {
        await ctx.resume();
      }
      micNoiseFloorRef.current = 0.004;
      micVoicedHoldUntilRef.current = 0;
      micVocalGateRef.current = 0;
      const source = ctx.createMediaStreamSource(stream);
      // Route mic through 145-4800Hz speech filter for lip-sync analysis, and clean full-band to recorder
      source.connect(micAnalysisInput);
      source.connect(micRecordGain);
      micStreamRef.current = stream;
      micSourceRef.current = source;
      micActiveRef.current = true;
      setMicActive(true);
      return true;
    } catch (err: unknown) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Microphone access denied or audio hardware busy. You can still drive lip-sync using AI Script Voice or an Audio File.';
      setMicError(msg);
      micActiveRef.current = false;
      setMicActive(false);
      return false;
    }
  }, [ensureAudioGraph]);

  // 60fps Animation & Sample-Accurate Audio-Viseme Loop (with 30fps background Web Worker fallback for PiP)
  useEffect(() => {
    let rafId = 0;
    let lastTickMs = performance.now();
    let lastRenderedMs = 0;
    let lastRafMs = 0;
    let lastTelemetryPush = 0;
    let lastMicTelemetryPush = 0;
    const freqData = new Uint8Array(512);
    const timeData = new Float32Array(1024);
    const visemeScratch = createEmptyVisemeState();
    const ocularScratch = createEmptyOcularFrameState();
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
    let cachedBinHz = 0;

    const runTick = (nowMs: number, _fromBackground = false) => {
      // Guard against 120Hz/144Hz saturation without ever dropping 60Hz frames from rAF jitter
      const isLiveNow = isLiveRef.current;
      const isEditingAnchorsNow = editingAnchorsRef.current;
      const minFrameIntervalMs = isLiveNow || isPipActiveRef.current ? 10.5 : 27;
      if (nowMs - lastRenderedMs < minFrameIntervalMs) return;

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
      const hasStandbyAnim =
        prepared !== null &&
        (!isEditingAnchorsNow ||
          isOralAutoCycling ||
          isHeadSweeping ||
          (!freezeSwayNow && Boolean(activeAnimationIdRef.current)) ||
          isOcularSettling);

      if (
        !isLiveNow &&
        !hasStandbyAnim &&
        !wasLiveInTick &&
        lastStandbyEditingAnchors === isEditingAnchorsNow &&
        lastStandbyPrepared === prepared &&
        lastStandbyExpr === curExpr &&
        lastStandbyVfx === curVfx &&
        lastStandbyMouthStyle === curMouthStyle &&
        lastStandbyOcularVer === curOcularVer &&
        lastStandbyOralVer === curOralVer
      ) {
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
          let targetLipPress = 0;
          let targetLabiodental = 0;
          let targetSpeechRate = 1.0;
          let volumeDb = -60;
          let peakHz = 0;
          let f0Hz = 0;
          let micRawRms = -1;
          let isPrecomputedSource = false;

          const analyser = analyserRef.current;
          const audioCtx = audioCtxRef.current;
          const activePlayback = playbackTimelineRef.current;
          const visualLeadSec = Math.max(
            -0.4,
            Math.min(0.6, visualLeadFramesRef.current / 25)
          );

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
              targetLipPress = viseme.lipPress;
              targetLabiodental = viseme.labiodental;
              targetSpeechRate = viseme.speechRate;
              volumeDb = viseme.volumeDb;
              peakHz = viseme.peakHz;
              f0Hz = viseme.f0Hz ?? 0;
            }
          } else if (isLiveRef.current && liveCallChunksRef.current.length > 0 && audioCtx) {
            isPrecomputedSource = true;
            const ctxLatency =
              (audioCtx as AudioContext & { outputLatency?: number }).outputLatency ||
              audioCtx.baseLatency ||
              0.015;
            const speakerLatency = Math.min(0.12, Math.max(0, ctxLatency));
            const nowT = audioCtx.currentTime - speakerLatency + visualLeadSec;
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
              targetLipPress = viseme.lipPress;
              targetLabiodental = viseme.labiodental;
              targetSpeechRate = viseme.speechRate;
              volumeDb = viseme.volumeDb;
              peakHz = viseme.peakHz;
              f0Hz = viseme.f0Hz ?? 0;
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
            }

            const binHz = cachedBinHz;
            let maxVal = 0;
            let maxIdx = 0;
            for (let i = 0; i < freqData.length; i++) {
              const val = freqData[i];
              if (val > maxVal) {
                maxVal = val;
                maxIdx = i;
              }
            }

            let speechBandSum = 0;
            let speechMaxVal = 0;
            for (let i = bSpeechLo; i <= bSpeechHi; i++) {
              const val = freqData[i];
              speechBandSum += val;
              if (val > speechMaxVal) speechMaxVal = val;
            }
            const speechBandCount = cSpeech;

            let nonSpeechSum = 0;
            for (let i = bNonLoA; i <= bNonHiA; i++) nonSpeechSum += freqData[i];
            for (let i = bNonLoB; i <= bNonHiB; i++) nonSpeechSum += freqData[i];
            const nonSpeechCount = cNon;

            let lowSum = 0;
            for (let i = bLowLo; i <= bLowHi; i++) lowSum += freqData[i];
            const lowCount = cLow;

            let midSum = 0;
            for (let i = bMidLo; i <= bMidHi; i++) midSum += freqData[i];
            const midCount = cMid;

            let highSum = 0;
            for (let i = bHighLo; i <= bHighHi; i++) highSum += freqData[i];
            const highCount = cHigh;

            let f1OpenSum = 0;
            for (let i = bF1Lo; i <= bF1Hi; i++) f1OpenSum += freqData[i];
            const f1OpenCount = cF1;

            let f2BackSum = 0;
            for (let i = bF2bLo; i <= bF2bHi; i++) f2BackSum += freqData[i];
            const f2BackCount = cF2b;

            let f2FrontSum = 0;
            for (let i = bF2fLo; i <= bF2fHi; i++) f2FrontSum += freqData[i];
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
              const lagStep = Math.max(1, Math.floor((maxLag - minLag) / 48));
              for (let lag = minLag; lag <= maxLag; lag += lagStep) {
                let dot = 0;
                let e0 = 0;
                let e1 = 0;
                const lim = timeData.length - lag;
                for (let j = 0; j < lim; j += 3) {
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
            const spreadMask =
              baseMicOpen <= 0.025
                ? 0
                : baseMicOpen >= 0.11
                  ? 1
                  : (() => {
                      const t = (baseMicOpen - 0.025) / 0.085;
                      return t * t * (3 - 2 * t);
                    })();
            const micFormantDenom = Math.max(0.05, lowNorm + f1OpenNorm + f2BackNorm + f2FrontNorm);
            const rawSpreadEst =
              spreadMask > 0
                ? Math.max(
                    -0.32,
                    Math.min(
                      0.42,
                      ((f2FrontNorm - f2BackNorm * 0.65) / micFormantDenom) * 1.25 +
                        (highNorm - lowNorm * 0.45) * 0.65 +
                        (zcrHz - 1400) / 4800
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
            const shapeFade =
              shapeOpen <= 0.025
                ? 0
                : shapeOpen >= 0.12
                  ? 1
                  : (() => {
                      const t = (shapeOpen - 0.025) / 0.095;
                      return t * t * (3 - 2 * t);
                    })();
            const hMicSens = Math.max(0, horizontalSensitivityRef.current);
            targetSpread = Math.max(-1.25, Math.min(1.25, rawSpreadEst * shapeFade * hMicSens));
            targetRound = Math.max(0, Math.min(1.25, rawRoundEst * shapeFade * hMicSens));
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
          const baseEffS = isPrecomputedSource ? s * 0.32 : s * 0.78;
          const effS = Math.max(0, baseEffS / Math.pow(rateGain, 0.85));
          const dtAlpha = (alpha60: number) =>
            1 - Math.pow(1 - Math.min(0.995, Math.max(0.02, alpha60)), dtFrames);
          const oneEuroAlpha = (cutoffHz: number) => {
            const r = 2 * Math.PI * cutoffHz * dtSec;
            return r / (r + 1);
          };

          // Coarticulatory lateral damping at very fast speeds prevents violent left-right corner whipping
          // while preserving full vertical mouth openness and bilabial closures.
          const fastShapeDamp =
            1 - Math.min(0.2, Math.max(0, rateGain - 1.2) * 0.28) * (0.4 + 0.6 * damp);
          const adjTargetSpread = targetSpread * fastShapeDamp;
          const adjTargetRound = targetRound * fastShapeDamp;

          const dAlpha = oneEuroAlpha(
            (isPrecomputedSource ? 18 : 17) * Math.max(0.8, Math.min(1.5, resp))
          );
          const velState = smoothVelRef.current;
          const prevTgt = smoothPrevTargetRef.current;
          const reversalVelScale = isPrecomputedSource
            ? 1 - damp * 0.36
            : 1 - damp * 0.44;

          const stepOneEuro = (
            cur: number,
            target: number,
            prevTarget: number,
            prevVel: number,
            minCutoff: number,
            beta: number,
            maxStepPerFrame: number
          ): { next: number; vel: number } => {
            const rawVel = (target - prevTarget) / dtSec;
            const isReversing = rawVel * prevVel < -0.15;
            const filtVel = prevVel + dAlpha * (rawVel - prevVel);
            const effectiveVelMag = isReversing
              ? Math.abs(filtVel) * reversalVelScale
              : Math.abs(filtVel);
            const cutoff = minCutoff + beta * effectiveVelMag;
            const alpha = oneEuroAlpha(cutoff);
            let step = (target - cur) * alpha;
            const maxStep = maxStepPerFrame * dtFrames;
            if (Math.abs(step) > maxStep) {
              step = Math.sign(step) * maxStep;
            }
            return { next: cur + step, vel: filtVel };
          };

          const smoothGain = Math.max(
            0.48,
            (1.08 + (resp - 1.0) * 0.62) * (1 - effS * 0.64) * (1 - damp * 0.2)
          );
          const precompCutoffBoost = isPrecomputedSource ? 0.96 : 1.0;
          const isBilabialClose = targetLipPress > 0.45 && targetOpen < smoothOpenRef.current;
          const isSoftClosing =
            !isBilabialClose && targetOpen < smoothOpenRef.current && targetLipPress < 0.38;
          const openClosingCutoffScale = isSoftClosing ? 0.68 : 1.0;
          const openMinCut =
            ((isPrecomputedSource ? 13.5 : 12.5) + Math.max(0, rateGain - 1.0) * 3.8) *
            smoothGain *
            precompCutoffBoost;
          const openBeta = (isBilabialClose ? 4.2 : isSoftClosing ? 2.2 : 2.9) * resp;
          const openMaxStep =
            ((isBilabialClose
              ? 0.30
              : isSoftClosing
                ? 0.16
                : isPrecomputedSource
                  ? 0.22
                  : 0.23) +
              0.055 * Math.min(1.5, rateGain)) *
            (0.65 + 0.46 * resp) *
            (1.08 - 0.22 * damp);
          const shapeMinCut =
            ((isPrecomputedSource ? 10.5 : 9.5) + Math.max(0, rateGain - 1.0) * 2.8) *
            smoothGain *
            precompCutoffBoost *
            (isSoftClosing ? 0.76 : 1.0);
          const shapeMaxStep =
            ((isPrecomputedSource ? 0.17 : 0.16) + 0.055 * rateGain) * (0.65 + 0.42 * resp);
          const spreadMaxStep =
            ((isPrecomputedSource ? 0.24 : 0.22) + 0.075 * rateGain) * (0.65 + 0.42 * resp);

          const tongueAlpha = dtAlpha(
            targetTongueLift > smoothTongueLiftRef.current
              ? Math.max(0.42, Math.min(0.9, (0.76 - effS * 0.24) * (0.88 + 0.12 * resp)))
              : Math.max(0.32, Math.min(0.84, (0.64 - effS * 0.24) * (0.88 + 0.12 * resp)))
          );
          const tongueShapeAlpha = dtAlpha(
            Math.max(0.34, Math.min(0.84, (0.68 - effS * 0.22) * (0.88 + 0.12 * resp)))
          );
          const maxTongueStep = Math.min(0.4, 0.21 * rateGain * (0.65 + 0.38 * resp) * dtFrames);
          const dampLimited = (cur: number, target: number, alpha: number) => {
            const step = (target - cur) * alpha;
            if (Math.abs(step) > maxTongueStep) {
              return cur + Math.sign(step) * maxTongueStep;
            }
            return cur + step;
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
            } else {
              const openRes = stepOneEuro(
                smoothOpenRef.current,
                targetOpen,
                prevTgt.open,
                velState.open,
                openMinCut * openClosingCutoffScale,
                openBeta,
                openMaxStep
              );
              smoothOpenRef.current = openRes.next;
              velState.open = openRes.vel;
              prevTgt.open = targetOpen;
              // Critically-damped stage-2 polish with gentle soft fade when closing toward pauses
              const openStage2Alpha = dtAlpha(
                Math.max(
                  0.48,
                  Math.min(
                    0.94,
                    isBilabialClose
                      ? 0.92 - damp * 0.14
                      : isSoftClosing
                        ? 0.72 - damp * 0.2
                        : (isPrecomputedSource ? 0.86 : 0.84) - damp * 0.2
                  )
                )
              );
              smoothOpenOutRef.current +=
                (smoothOpenRef.current - smoothOpenOutRef.current) * openStage2Alpha;

              const cornerCutoffMul = isPrecomputedSource ? 1.0 : 0.82;
              const cornerBeta = isPrecomputedSource ? 1.75 : 1.15;
              const spreadRes = stepOneEuro(
                smoothSpreadRef.current,
                adjTargetSpread,
                prevTgt.spread,
                velState.spread,
                shapeMinCut * (isBilabialClose ? 1.15 : 0.9) * cornerCutoffMul,
                cornerBeta,
                spreadMaxStep
              );
              smoothSpreadRef.current = spreadRes.next;
              velState.spread = spreadRes.vel;
              prevTgt.spread = adjTargetSpread;

              const roundRes = stepOneEuro(
                smoothRoundRef.current,
                adjTargetRound,
                prevTgt.round,
                velState.round,
                shapeMinCut * cornerCutoffMul,
                cornerBeta,
                shapeMaxStep
              );
              smoothRoundRef.current = roundRes.next;
              velState.round = roundRes.vel;
              prevTgt.round = adjTargetRound;

              smoothTongueLiftRef.current = dampLimited(
                smoothTongueLiftRef.current,
                targetTongueLift,
                tongueAlpha
              );
              smoothTongueCurlRef.current = dampLimited(
                smoothTongueCurlRef.current,
                targetTongueCurl,
                tongueShapeAlpha
              );
              smoothTongueBladeRef.current = dampLimited(
                smoothTongueBladeRef.current,
                targetTongueBlade,
                tongueShapeAlpha
              );
              smoothTongueProtrusionRef.current = dampLimited(
                smoothTongueProtrusionRef.current,
                targetTongueProtrusion,
                tongueShapeAlpha
              );

              const lpRes = stepOneEuro(
                smoothLipPressRef.current,
                targetLipPress,
                prevTgt.lipPress,
                velState.lipPress,
                openMinCut * 1.15,
                3.0,
                0.44 + 0.1 * rateGain
              );
              smoothLipPressRef.current = lpRes.next;
              velState.lipPress = lpRes.vel;
              prevTgt.lipPress = targetLipPress;

              const labioRes = stepOneEuro(
                smoothLabiodentalRef.current,
                targetLabiodental,
                prevTgt.labiodental,
                velState.labiodental,
                openMinCut * 1.1,
                2.6,
                0.4 + 0.1 * rateGain
              );
              smoothLabiodentalRef.current = labioRes.next;
              velState.labiodental = labioRes.vel;
              prevTgt.labiodental = targetLabiodental;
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
          }

          const openness = smoothOpenOutRef.current;
          const spread = smoothSpreadRef.current;
          const roundness = smoothRoundRef.current;
          const tongueLift = smoothTongueLiftRef.current;
          const tongueCurl = smoothTongueCurlRef.current;
          const tongueBlade = smoothTongueBladeRef.current;
          const tongueProtrusion = smoothTongueProtrusionRef.current;
          const lipPress = smoothLipPressRef.current;
          const labiodental = smoothLabiodentalRef.current;
          const timeSec = nowMs / 1000;

          // Physiological heartbeat simulation (S1 lub + S2 dub + speech arousal)
          const liveBreathPauseMs = Math.max(0, nowMs - lastVocalActivityMsRef.current);
          const heartbeat =
            isLiveRef.current && heartbeatEnabledRef.current
              ? computeHeartbeatState(
                  timeSec,
                  heartbeatBpmRef.current,
                  openness,
                  liveBreathPauseMs,
                  breathStateRef.current
                )
              : null;

          if (openness >= 0.06 || volumeDb >= -44) {
            lastVocalActivityMsRef.current = nowMs;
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
              avatarExpressionRef.current = sampleExpressionFromSchedule(
                activePlayback.expressionSchedule,
                progress01
              );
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
              avatarExpressionRef.current = sampleExpressionFromSchedule(
                speechExpressionScheduleRef.current,
                progress01
              );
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
                  acousticExpr !== avatarExpressionRef.current &&
                  nowMs - lastAcousticExprChangeMsRef.current > minHoldMs
                ) {
                  avatarExpressionRef.current = acousticExpr;
                  lastAcousticExprChangeMsRef.current = nowMs;
                }
              } else if (
                audioModeRef.current !== 'livecall' &&
                silenceDurationSec > 1.35 &&
                avatarExpressionRef.current !== 'neutral'
              ) {
                avatarExpressionRef.current = 'neutral';
                lastAcousticExprChangeMsRef.current = nowMs;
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

          // Detect vocal stress/emphasis peaks for subtle brow-flick micro-move
          const openJump = openness - prevOpennessForEmphasisRef.current;
          prevOpennessForEmphasisRef.current = openness;
          if (
            isLiveRef.current &&
            ((openness > 0.38 && volumeDb > -22) ||
              (openJump > 0.085 && volumeDb > -28 && openness > 0.22))
          ) {
            vocalEmphasisUntilMsRef.current = Math.max(
              vocalEmphasisUntilMsRef.current,
              nowMs + 165
            );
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

          // Asymmetric timing envelope: fast onset (190 ms) and slow decay (760 ms)
          const currentInt = avatarEmotionIntensityRef.current;
          const isIntensityRising = voiceModulatedTargetInt > currentInt + 0.02;
          const envTauMs = isIntensityRising ? 190 : 760;
          const envAlpha = 1 - Math.exp(-Math.max(1, dtMs) / envTauMs);
          const smoothedInt = Math.min(
            1.0,
            Math.max(0.12, currentInt + (voiceModulatedTargetInt - currentInt) * envAlpha)
          );
          avatarEmotionIntensityRef.current = smoothedInt;

          // Auto-return to neutral after 3.0s (within 2-4s window) so expressions never get stuck
          if (
            isLiveRef.current &&
            autoExpressionRef.current &&
            avatarExpressionRef.current !== 'neutral' &&
            nowMs - lastEmotionUpdateTimeRef.current > 3000
          ) {
            avatarExpressionRef.current = 'neutral';
            setAvatarExpression('neutral');
            targetEmotionIntensityRef.current = 0.55;
            setAvatarEmotionIntensity(0.55);
            liveCallToolEmotionTurnRef.current = false;
          }

          const effectiveOcularTransitionMs =
            emotionTransitionMsRef.current <= 5
              ? emotionTransitionMsRef.current
              : avatarExpressionRef.current === 'neutral' || !isIntensityRising
                ? 760
                : 190;

          const liveOcular = liveOcularSmootherRef.current.update(
            computeOcularTargetsInto(
              {
                timeSec,
                expression: avatarExpressionRef.current,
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
                eyebrowRaise: eyebrowRaiseRef.current,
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
          const renderOcular = photoBlinkActive && liveOcular
            ? {
                ...liveOcular,
                blinkLeft: 0,
                blinkRight: 0,
                eyeLOpen: Math.min(1.35, liveOcular.eyeLOpen / Math.max(0.08, 1 - (liveOcular.blinkLeft ?? 0))),
                eyeROpen: Math.min(1.35, liveOcular.eyeROpen / Math.max(0.08, 1 - (liveOcular.blinkRight ?? 0))),
              }
            : liveOcular;

          // Render directly onto primary canvas context (zero offscreen-buffer double copy overhead)
          renderLipSyncFrame({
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
            lipPress,
            labiodental,
            speechRate: targetSpeechRate,
            peakHz,
            timeSec,
            isLive: isLiveRef.current,
            eyelidColorLeft: prepared.eyelidColorLeft,
            eyelidColorRight: prepared.eyelidColorRight,
            skinLuminance: prepared.skinLuminance,
            heartbeat: freezeSwayNow ? null : heartbeat,
            heartbeatIntensity: freezeSwayNow ? 0 : heartbeatEnabledRef.current ? 1 : 0,
            gesture: freezeSwayNow ? null : gestureState,
            armRig: prepared.armRig,
            expression: avatarExpressionRef.current,
            ocular: renderOcular,
            closedEyeCanvas: closedEyeCanvasRef.current,
            photoBlinkLeft: liveOcular?.blinkLeft ?? 0,
            photoBlinkRight: liveOcular?.blinkRight ?? 0,
            eyebrowRaise: eyebrowRaiseRef.current,
            browLidCoupling: browLidCouplingRef.current,
            avatarScale: avatarScaleRef.current,
            avatarOffsetY: avatarOffsetYRef.current,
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
            externalMotionDrive: freezeSwayNow ? null : externalDriveFrameRef.current,
            evaluatedAnimation: freezeSwayNow ? null : evaluatedAnim,
            showBodySkeletonOverlay: showBodySkeletonRef.current,
            bodyMotion: freezeSwayNow ? null : activeBodyMotion,
            isPrecomputedTimeline: isPrecomputedSource,
            temporalFilterApplied: true,
            mouseTargetPx: null,
            editingAnchors: editingAnchorsRef.current,
            previewSpeakingDeform: previewSpeakingDeformRef.current,
            previewEyeCustomization:
              previewEyeInEditorRef.current && placingEyeStepRef.current === 'idle',
            emotionIntensity: avatarEmotionIntensityRef.current,
            customBgImage: customBgImgRef.current,
            isolateSubjectCutout: isolateSubjectCutoutRef.current,
            showMeshDeformOverlay: isEditingAnchorsNow && showAnchorMeshOverlayRef.current,
            faceRigWire: isEditingAnchorsNow && showAnchorMeshOverlayRef.current ? faceRigWireRef.current : null,
            headTurnDebug:
              !freezeSwayNow &&
              (headTurnDebugRef.current.enabled || headTurnDebugRef.current.autoSweep)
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
          });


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
              const currAutoExpr = avatarExpressionRef.current;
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

  // Recording timer
  useEffect(() => {
    if (!isRecording) return;
    const id = window.setInterval(() => {
      setRecordingSec((s) => s + 1);
    }, 1000);
    return () => window.clearInterval(id);
  }, [isRecording]);

  const stopSpeechSynthesis = useCallback(() => {
    speechLoopAllowedRef.current = false;
    if (browserLoopTimerRef.current !== null) {
      window.clearTimeout(browserLoopTimerRef.current);
      browserLoopTimerRef.current = null;
    }
    speechSynthRef.current.active = false;
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
  }, []);

  const stopGeneratedAudioPlayback = useCallback(() => {
    stopSpeechSynthesis();
    if (subtitleClearTimerRef.current !== null) {
      window.clearTimeout(subtitleClearTimerRef.current);
      subtitleClearTimerRef.current = null;
    }
    if (activeBufferSourceRef.current) {
      try {
        activeBufferSourceRef.current.stop();
      } catch {
        // Ignore if already ended
      }
      activeBufferSourceRef.current = null;
    }
    playbackTimelineRef.current = null;
    setIsPlayingGeneratedAudio(false);
    if (audioModeRef.current !== 'livecall') {
      activeSubtitleRef.current = '';
      setActiveSubtitle('');
    }
  }, [stopSpeechSynthesis]);

  const captureCameraFrameBase64 = useCallback((): string | null => {
    const video = cameraVideoRef.current;
    if (!video || !cameraActiveRef.current || video.readyState < 2 || video.videoWidth <= 0) {
      return null;
    }
    const maxDim = 640;
    const scale = Math.min(1, maxDim / Math.max(video.videoWidth, video.videoHeight));
    const targetW = Math.max(2, Math.round(video.videoWidth * scale));
    const targetH = Math.max(2, Math.round(video.videoHeight * scale));
    let capCanvas = cameraCaptureCanvasRef.current;
    if (!capCanvas) {
      capCanvas = document.createElement('canvas');
      cameraCaptureCanvasRef.current = capCanvas;
    }
    if (capCanvas.width !== targetW) capCanvas.width = targetW;
    if (capCanvas.height !== targetH) capCanvas.height = targetH;
    const cctx = capCanvas.getContext('2d');
    if (!cctx) return null;
    cctx.drawImage(video, 0, 0, targetW, targetH);
    const dataUrl = capCanvas.toDataURL('image/jpeg', 0.72);
    const commaIdx = dataUrl.indexOf(',');
    return commaIdx >= 0 ? dataUrl.slice(commaIdx + 1) : null;
  }, []);

  const stopCameraStream = useCallback(() => {
    if (cameraStreamRef.current) {
      cameraStreamRef.current.getTracks().forEach((t) => t.stop());
      cameraStreamRef.current = null;
    }
    if (cameraVideoRef.current) {
      cameraVideoRef.current.srcObject = null;
    }
    cameraActiveRef.current = false;
    setCameraActive(false);
  }, []);

  const startCameraStream = useCallback(
    async (facingOverride?: 'user' | 'environment') => {
      setCameraError(null);
      const facing = facingOverride ?? cameraFacing;
      try {
        if (!navigator.mediaDevices?.getUserMedia) {
          throw new Error('Camera API is not supported in this browser.');
        }
        if (cameraStreamRef.current) {
          cameraStreamRef.current.getTracks().forEach((t) => t.stop());
          cameraStreamRef.current = null;
        }
        let stream: MediaStream;
        try {
          stream = await navigator.mediaDevices.getUserMedia({
            video: {
              facingMode: { ideal: facing },
              width: { ideal: 640 },
              height: { ideal: 480 },
            },
            audio: false,
          });
        } catch {
          stream = await navigator.mediaDevices.getUserMedia({
            video: true,
            audio: false,
          });
        }
        cameraStreamRef.current = stream;
        cameraActiveRef.current = true;
        setCameraFacing(facing);
        setCameraActive(true);
        if (cameraVideoRef.current) {
          cameraVideoRef.current.srcObject = stream;
          void cameraVideoRef.current.play().catch(() => {});
        }
        return true;
      } catch (err: unknown) {
        const msg =
          err instanceof Error
            ? err.message
            : 'Camera access denied or no camera detected.';
        setCameraError(msg);
        stopCameraStream();
        return false;
      }
    },
    [cameraFacing, stopCameraStream]
  );

  const toggleCameraStream = useCallback(async () => {
    if (cameraActiveRef.current) {
      stopCameraStream();
      return false;
    }
    return startCameraStream();
  }, [startCameraStream, stopCameraStream]);

  const flipCameraFacing = useCallback(async () => {
    const nextFacing = cameraFacing === 'user' ? 'environment' : 'user';
    setCameraFacing(nextFacing);
    if (cameraActiveRef.current) {
      await startCameraStream(nextFacing);
    }
  }, [cameraFacing, startCameraStream]);

  const stopLiveAudioCall = useCallback(() => {
    if (liveCallWsRef.current) {
      try {
        liveCallWsRef.current.onopen = null;
        liveCallWsRef.current.onmessage = null;
        liveCallWsRef.current.onerror = null;
        liveCallWsRef.current.onclose = null;
        liveCallWsRef.current.close();
      } catch {
        // Ignore close errors
      }
      liveCallWsRef.current = null;
    }

    for (const src of liveCallActiveSourcesRef.current) {
      try {
        src.stop();
      } catch {
        // Ignore already stopped
      }
    }
    liveCallActiveSourcesRef.current.clear();
    liveCallChunksRef.current = [];
    liveCallNextStartTimeRef.current = 0;
    liveCallPeakRmsRef.current = 0.06;
    elevenLiveBufferRef.current = '';
    elevenLiveQueueRef.current = [];
    elevenLiveAbortRef.current?.abort();
    elevenLiveAbortRef.current = null;

    if (liveCallWorkletNodeRef.current) {
      try {
        liveCallWorkletNodeRef.current.port.onmessage = null;
        liveCallWorkletNodeRef.current.disconnect();
      } catch {
        // Ignore
      }
      liveCallWorkletNodeRef.current = null;
    }

    if (liveCallProcessorRef.current) {
      try {
        liveCallProcessorRef.current.onaudioprocess = null;
        liveCallProcessorRef.current.disconnect();
      } catch {
        // Ignore
      }
      liveCallProcessorRef.current = null;
    }

    if (liveCallMicSourceRef.current) {
      try {
        liveCallMicSourceRef.current.disconnect();
      } catch {
        // Ignore
      }
      liveCallMicSourceRef.current = null;
    }

    if (liveCallMicSilentGainRef.current) {
      try {
        liveCallMicSilentGainRef.current.disconnect();
      } catch {
        // Ignore
      }
      liveCallMicSilentGainRef.current = null;
    }

    if (liveCallMicMeterBarRef.current) {
      liveCallMicMeterBarRef.current.style.width = '0%';
    }
    if (stageMicMeterBarRef.current) {
      stageMicMeterBarRef.current.style.width = '0%';
    }
    if (stageMicDbRef.current) {
      stageMicDbRef.current.textContent = '-- dB';
    }

    if (liveCallInputCtxRef.current) {
      if (liveCallInputCtxRef.current !== audioCtxRef.current) {
        liveCallInputCtxRef.current.close().catch(() => {});
      }
      liveCallInputCtxRef.current = null;
    }

    if (liveCallRecordSourceRef.current) {
      try {
        liveCallRecordSourceRef.current.disconnect();
      } catch {
        // Ignore
      }
      liveCallRecordSourceRef.current = null;
    }
    if (liveCallRecordGainRef.current) {
      try {
        liveCallRecordGainRef.current.disconnect();
      } catch {
        // Ignore
      }
      liveCallRecordGainRef.current = null;
    }
    if (liveCallSilentSinkRef.current) {
      try {
        liveCallSilentSinkRef.current.disconnect();
      } catch {
        // Ignore
      }
      liveCallSilentSinkRef.current = null;
    }

    if (liveCallMicStreamRef.current) {
      liveCallMicStreamRef.current.getTracks().forEach((t) => t.stop());
      liveCallMicStreamRef.current = null;
    }

    liveCallSentenceAccumRef.current = '';
    liveCallTurnJustEndedRef.current = false;
    liveCallLastAudioEndTimeRef.current = 0;
    setLiveCallSearchingQuery(null);
    setLiveCallStatus('idle');
    setLiveCallMuted(false);
    setIsNetworkDegraded(false);
    isNetworkDegradedRef.current = false;
  }, []);

  // --- ElevenLabs live re-voicing -------------------------------------------
  // Gemini Live cannot be re-voiced natively, so when ElevenLabs is selected
  // its native audio chunks are muted and the reply transcript is buffered
  // sentence-by-sentence, synthesized by ElevenLabs, and scheduled into the
  // same liveCallChunks lip-sync timeline as native audio.
  const cancelElevenLiveQueue = useCallback(() => {
    elevenLiveBufferRef.current = '';
    elevenLiveQueueRef.current = [];
    elevenLiveAbortRef.current?.abort();
    elevenLiveAbortRef.current = null;
  }, []);

  const processElevenLiveQueue = useCallback(async () => {
    if (elevenLiveBusyRef.current) return;
    elevenLiveBusyRef.current = true;
    try {
      while (elevenLiveQueueRef.current.length > 0) {
        const sentence = elevenLiveQueueRef.current.shift() as string;
        const controller = new AbortController();
        elevenLiveAbortRef.current = controller;
        try {
          const data = await synthesizeElevenLabs(
            elevenLabsSettingsRef.current,
            sentence,
            controller.signal
          );
          const binary = atob(data.audioBase64);
          const bytes = new Uint8Array(binary.length);
          for (let i = 0; i < binary.length; i++) {
            bytes[i] = binary.charCodeAt(i);
          }
          const { ctx, timbreInput } = await ensureAudioGraph();
          if (ctx.state === 'suspended') {
            await ctx.resume();
          }
          const audioBuffer = await ctx.decodeAudioData(bytes.buffer.slice(0));
          let timeline = buildAudioTimeline(audioBuffer, 120);
          timeline = applyPhonemesToAudioTimeline(timeline, sentence);
          const startTime = Math.max(
            ctx.currentTime,
            liveCallNextStartTimeRef.current
          );
          const endTime = startTime + audioBuffer.duration;
          liveCallNextStartTimeRef.current = endTime;
          liveCallLastAudioEndTimeRef.current = endTime;
          const source = ctx.createBufferSource();
          source.buffer = audioBuffer;
          source.connect(timbreInput);
          liveCallActiveSourcesRef.current.add(source);
          liveCallChunksRef.current.push({ startTime, endTime, timeline });
          source.onended = () => {
            liveCallActiveSourcesRef.current.delete(source);
          };
          source.start(startTime);
        } catch (err) {
          if (err instanceof DOMException && err.name === 'AbortError') {
            return;
          }
          // Fall back to Gemini native voice for the rest of the call.
          elevenLiveFailedRef.current = true;
          elevenLiveQueueRef.current = [];
          elevenLiveBufferRef.current = '';
          setLiveCallError(
            `${
              err instanceof Error ? err.message : 'ElevenLabs 合成失败。'
            } 本次通话已切回 Gemini 原生语音。`
          );
          return;
        } finally {
          if (elevenLiveAbortRef.current === controller) {
            elevenLiveAbortRef.current = null;
          }
        }
      }
    } finally {
      elevenLiveBusyRef.current = false;
    }
  }, [ensureAudioGraph]);

  const queueElevenLiveText = useCallback(
    (fragment: string, flush: boolean) => {
      elevenLiveBufferRef.current +=
        (elevenLiveBufferRef.current ? ' ' : '') + fragment;
      const buffer = elevenLiveBufferRef.current.trim();
      const endsSentence = /[。！？.!?…]["'”’）)]?$/.test(buffer);
      if (buffer && (flush || (endsSentence && buffer.length >= 4))) {
        elevenLiveQueueRef.current.push(buffer);
        elevenLiveBufferRef.current = '';
        void processElevenLiveQueue();
      }
    },
    [processElevenLiveQueue]
  );

  const startLiveAudioCall = async () => {
    stopMicrophone();
    stopGeneratedAudioPlayback();
    stopLiveAudioCall();

    setLiveCallError(null);
    setLiveCallSearchingQuery(null);
    setLiveCallSources([]);
    setAvatarSentences([]);
    activeSubtitleRef.current = '';
    setActiveSubtitle('');
    setLiveCallStatus('connecting');
    elevenLiveFailedRef.current = false;
    cancelElevenLiveQueue();

    try {
      const { ctx, timbreInput, recordDest } = await ensureAudioGraph();
      isLiveRef.current = true;
      setIsLive(true);

      const stream = await requestMicrophoneStream();
      liveCallMicStreamRef.current = stream;

      if (ctx.state === 'suspended') {
        await ctx.resume();
      }

      // Single AudioContext architecture: anchor mic capture to primary PiP-kept AudioContext
      // so mobile OS does not suspend mic capture when backgrounded or in Picture-in-Picture.
      const callRecordSource = ctx.createMediaStreamSource(stream);
      const callRecordGain = ctx.createGain();
      callRecordGain.gain.value = liveCallMutedRef.current ? 0 : 1;
      callRecordSource.connect(callRecordGain);
      callRecordGain.connect(recordDest);
      const callSilentSink = ctx.createGain();
      callSilentSink.gain.value = 0;
      callRecordSource.connect(callSilentSink);
      callSilentSink.connect(ctx.destination);
      liveCallRecordSourceRef.current = callRecordSource;
      liveCallRecordGainRef.current = callRecordGain;
      liveCallSilentSinkRef.current = callSilentSink;
      liveCallInputCtxRef.current = ctx;

      const handleCapturedSamples = (channelData: Float32Array, sampleRate: number) => {
        if (ctx.state === 'suspended') {
          void ctx.resume().catch(() => {});
        }
        const nowMs = performance.now();
        if (nowMs - liveCallMicRmsLastUpdateRef.current >= 45) {
          liveCallMicRmsLastUpdateRef.current = nowMs;
          if (liveCallMutedRef.current) {
            if (liveCallMicMeterBarRef.current) liveCallMicMeterBarRef.current.style.width = '0%';
            if (stageMicMeterBarRef.current) stageMicMeterBarRef.current.style.width = '0%';
            if (stageMicDbRef.current) stageMicDbRef.current.textContent = 'Muted';
          } else {
            let sumSq = 0;
            for (let i = 0; i < channelData.length; i += 4) {
              const s = channelData[i];
              sumSq += s * s;
            }
            const rms = Math.sqrt(sumSq / Math.max(1, Math.ceil(channelData.length / 4)));
            const pct = rms > 0.001 ? Math.min(100, Math.round(Math.pow(rms * 14, 0.7) * 100)) : 0;
            const rDb = rms > 0.0008 ? Math.max(-60, Math.round(20 * Math.log10(rms))) : -60;
            if (liveCallMicMeterBarRef.current) liveCallMicMeterBarRef.current.style.width = `${pct}%`;
            if (stageMicMeterBarRef.current) stageMicMeterBarRef.current.style.width = `${pct}%`;
            if (stageMicDbRef.current) stageMicDbRef.current.textContent = `${rDb} dB`;
          }
        }
        if (
          liveCallMutedRef.current ||
          !liveCallWsRef.current ||
          liveCallWsRef.current.readyState !== WebSocket.OPEN
        ) {
          return;
        }
        const resampled =
          sampleRate !== 16000
            ? downsampleFloat32To16kHz(channelData, sampleRate)
            : channelData;
        const audio = float32ToPcm16Base64(resampled);
        liveCallWsRef.current.send(JSON.stringify({ audio }));
      };

      let workletAttached = false;
      if (typeof AudioWorkletNode !== 'undefined' && ctx.audioWorklet) {
        try {
          if (liveCallWorkletLoadedCtxRef.current !== ctx) {
            const workletCode = `
              class VoxFrameLiveCallCapture extends AudioWorkletProcessor {
                constructor() {
                  super();
                  this._buf = new Float32Array(1536);
                  this._pos = 0;
                }
                process(inputs) {
                  const input = inputs[0];
                  if (input && input[0]) {
                    const ch = input[0];
                    for (let i = 0; i < ch.length; i++) {
                      this._buf[this._pos++] = ch[i];
                      if (this._pos >= this._buf.length) {
                        const out = this._buf.slice(0);
                        this.port.postMessage(out, [out.buffer]);
                        this._pos = 0;
                      }
                    }
                  }
                  return true;
                }
              }
              registerProcessor('voxframe-livecall-capture', VoxFrameLiveCallCapture);
            `;
            if (liveCallWorkletUrlRef.current) {
              URL.revokeObjectURL(liveCallWorkletUrlRef.current);
            }
            const blobUrl = URL.createObjectURL(
              new Blob([workletCode], { type: 'application/javascript' })
            );
            liveCallWorkletUrlRef.current = blobUrl;
            await ctx.audioWorklet.addModule(blobUrl);
            liveCallWorkletLoadedCtxRef.current = ctx;
          }
          const workletNode = new AudioWorkletNode(ctx, 'voxframe-livecall-capture', {
            numberOfInputs: 1,
            numberOfOutputs: 1,
            channelCount: 1,
          });
          workletNode.port.onmessage = (ev: MessageEvent<Float32Array>) => {
            if (ev.data && ev.data.length > 0) {
              handleCapturedSamples(ev.data, ctx.sampleRate);
            }
          };
          callRecordSource.connect(workletNode);
          workletNode.connect(callSilentSink);
          liveCallWorkletNodeRef.current = workletNode;
          workletAttached = true;
        } catch {
          workletAttached = false;
        }
      }

      if (!workletAttached) {
        const processor = ctx.createScriptProcessor(2048, 1, 1);
        callRecordSource.connect(processor);
        processor.connect(callSilentSink);
        processor.onaudioprocess = (ev) => {
          handleCapturedSamples(ev.inputBuffer.getChannelData(0), ctx.sampleRate);
        };
        liveCallProcessorRef.current = processor;
      }

      const wsProto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const params = new URLSearchParams({
        voiceName: ttsVoice,
        persona: analysis.speciesOrLabel || 'Portrait Avatar',
        style: ttsStyle,
        lang: defaultLanguage,
        webSearch: webSearchEnabled ? '1' : '0',
      });
      const ws = new WebSocket(`${wsProto}//${window.location.host}/api/live-call?${params.toString()}`);
      liveCallWsRef.current = ws;

      ws.onopen = () => {
        setLiveCallStatus('connecting');
        const pingInterval = window.setInterval(() => {
          if (!liveCallWsRef.current || liveCallWsRef.current.readyState !== WebSocket.OPEN) {
            window.clearInterval(pingInterval);
            return;
          }
          const t0 = performance.now();
          try {
            liveCallWsRef.current.send(JSON.stringify({ type: 'ping', t: t0 }));
          } catch {
            window.clearInterval(pingInterval);
          }
        }, 3000);
      };

      ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(event.data) as {
            type?: string;
            data?: string;
            text?: string;
            query?: string;
            sources?: SearchSource[];
            expression?: AvatarExpression;
            intensity?: number;
            fromTool?: boolean;
            error?: string;
            quotaExceeded?: boolean;
            t?: number;
          };

          if (msg.type === 'pong' && typeof msg.t === 'number') {
            const rtt = Math.round(performance.now() - msg.t);
            const clampedRtt = Math.max(10, Math.min(2500, rtt));
            setNetworkPingMs(clampedRtt);
            networkPingMsRef.current = clampedRtt;
            const degraded = clampedRtt > 480;
            setIsNetworkDegraded(degraded);
            isNetworkDegradedRef.current = degraded;
            return;
          }

          if (msg.type === 'ready') {
            setLiveCallStatus('connected');
            liveCallToolEmotionTurnRef.current = false;
            if (autoExpressionRef.current) {
              avatarExpressionRef.current = 'neutral';
              setAvatarExpression('neutral');
              targetEmotionIntensityRef.current = 0.6;
              setAvatarEmotionIntensity(0.6);
            }
            return;
          }

          if (msg.type === 'searching') {
            setLiveCallSearchingQuery(msg.query ? msg.query : null);
            return;
          }

          if (msg.type === 'sources') {
            setLiveCallSearchingQuery(null);
            if (Array.isArray(msg.sources) && msg.sources.length > 0) {
              setLiveCallSources(msg.sources);
            }
            return;
          }

          if ((msg.type === 'expression' || msg.type === 'emotion') && msg.expression) {
            if (autoExpressionRef.current) {
              const baseExpr = msg.expression as AvatarExpression;
              const rawInt =
                typeof msg.intensity === 'number' && Number.isFinite(msg.intensity)
                  ? Math.max(0, Math.min(1, msg.intensity))
                  : 0.6;
              if (msg.fromTool !== false) {
                liveCallToolEmotionTurnRef.current = true;
              }
              avatarExpressionRef.current = baseExpr;
              setAvatarExpression(baseExpr);
              targetEmotionIntensityRef.current = rawInt;
              setAvatarEmotionIntensity(rawInt);
              lastEmotionUpdateTimeRef.current = performance.now();
            }
            return;
          }

          if (msg.type === 'error') {
            setLiveCallError(msg.error || 'Live audio call error.');
            stopLiveAudioCall();
            return;
          }

          if (msg.type === 'interrupted') {
            for (const src of liveCallActiveSourcesRef.current) {
              try {
                src.stop();
              } catch {
                // Ignore
              }
            }
            liveCallActiveSourcesRef.current.clear();
            liveCallChunksRef.current = [];
            liveCallNextStartTimeRef.current = 0;
            liveCallPeakRmsRef.current = 0.06;
            cancelElevenLiveQueue();
            liveCallTurnJustEndedRef.current = true;
            liveCallToolEmotionTurnRef.current = false;
            setLiveCallSearchingQuery(null);
            return;
          }

          if (msg.type === 'turnComplete') {
            if (useElevenLabsVoice() && !elevenLiveFailedRef.current) {
              queueElevenLiveText('', true);
            }
            liveCallTurnJustEndedRef.current = true;
            liveCallToolEmotionTurnRef.current = false;
            liveCallPeakRmsRef.current = 0.06;
            setLiveCallSearchingQuery(null);
            return;
          }

          if (msg.type === 'sentence' && msg.text) {
            setLiveCallSearchingQuery(null);
            if (liveCallTurnJustEndedRef.current) {
              liveCallSentenceAccumRef.current = '';
              liveCallTurnJustEndedRef.current = false;
            }
            const isStartOfTurn = liveCallSentenceAccumRef.current.length === 0;
            liveCallSentenceAccumRef.current += msg.text;
            const nextText = liveCallSentenceAccumRef.current.trim();
            if (nextText) {
              if (autoExpressionRef.current && !liveCallToolEmotionTurnRef.current) {
                const fastExpr = classifyTextExpression(
                  nextText,
                  avatarExpressionRef.current
                );
                if (fastExpr !== avatarExpressionRef.current) {
                  avatarExpressionRef.current = fastExpr;
                  setAvatarExpression(fastExpr);
                  targetEmotionIntensityRef.current = fastExpr === 'neutral' ? 0.55 : 0.6;
                  setAvatarEmotionIntensity(targetEmotionIntensityRef.current);
                  lastEmotionUpdateTimeRef.current = performance.now();
                }
              }
              const formattedWindow = formatLiveSubtitleWindow(nextText);
              activeSubtitleRef.current = formattedWindow;
              setActiveSubtitle(formattedWindow);
              setAvatarSentences((prev) => {
                if (prev.length === 0 || isStartOfTurn) {
                  return [...prev.slice(-11), nextText];
                }
                const updated = [...prev];
                updated[updated.length - 1] = nextText;
                return updated;
              });
            }
            if (useElevenLabsVoice() && !elevenLiveFailedRef.current) {
              queueElevenLiveText(msg.text, false);
            }
            return;
          }

          if (msg.type === 'audio' && msg.data) {
            if (useElevenLabsVoice() && !elevenLiveFailedRef.current) {
              return; // ElevenLabs re-voices the reply; mute Gemini native audio.
            }
            if (ctx.state === 'suspended') {
              void ctx.resume();
            }
            const floatSamples = pcm16Base64ToFloat32(msg.data);
            if (floatSamples.length === 0) return;

            const audioBuffer = ctx.createBuffer(1, floatSamples.length, 24000);
            audioBuffer.getChannelData(0).set(floatSamples);

            let chunkPeakSq = 0;
            for (let si = 0; si < floatSamples.length; si += 4) {
              const s = floatSamples[si];
              const s2 = s * s;
              if (s2 > chunkPeakSq) chunkPeakSq = s2;
            }
            const chunkRmsEst = Math.sqrt(chunkPeakSq) * 0.65;
            if (chunkRmsEst > liveCallPeakRmsRef.current) {
              liveCallPeakRmsRef.current = liveCallPeakRmsRef.current * 0.45 + chunkRmsEst * 0.55;
            } else {
              liveCallPeakRmsRef.current = Math.max(0.045, liveCallPeakRmsRef.current * 0.96);
            }

            const timeline = buildAudioTimeline(audioBuffer, 120, {
              peakVocalRms: liveCallPeakRmsRef.current,
              noiseFloorRms: Math.max(0.004, liveCallPeakRmsRef.current * 0.032),
            });
            const startCushion = 0;
            const startTime = Math.max(
              ctx.currentTime + startCushion,
              liveCallNextStartTimeRef.current
            );
            const endTime = startTime + audioBuffer.duration;
            liveCallNextStartTimeRef.current = endTime;
            liveCallLastAudioEndTimeRef.current = endTime;

            const source = ctx.createBufferSource();
            source.buffer = audioBuffer;
            source.connect(timbreInput);

            liveCallActiveSourcesRef.current.add(source);
            liveCallChunksRef.current.push({ startTime, endTime, timeline });

            source.onended = () => {
              liveCallActiveSourcesRef.current.delete(source);
            };
            source.start(startTime);
          }
        } catch {
          // Ignore malformed message
        }
      };

      ws.onerror = () => {
        setLiveCallError('Could not maintain live audio call connection.');
      };

      ws.onclose = () => {
        if (liveCallWsRef.current === ws) {
          stopLiveAudioCall();
        }
      };
    } catch (err: unknown) {
      setLiveCallError(
        err instanceof Error
          ? err.message
          : 'Microphone access or audio call initialization failed.'
      );
      stopLiveAudioCall();
    }
  };

  // Bind camera stream to mounted <video> preview whenever camera turns on or mode switches
  useEffect(() => {
    cameraActiveRef.current = cameraActive;
    if (cameraActive && cameraVideoRef.current && cameraStreamRef.current) {
      if (cameraVideoRef.current.srcObject !== cameraStreamRef.current) {
        cameraVideoRef.current.srcObject = cameraStreamRef.current;
      }
      void cameraVideoRef.current.play().catch(() => {});
    }
  }, [cameraActive, audioMode]);

  // Stream live camera frames at 1 FPS during an active Live Call so avatar sees the world
  useEffect(() => {
    if (liveCallStatus !== 'connected' || !cameraActive) return;

    const sendCurrentFrame = () => {
      const ws = liveCallWsRef.current;
      if (!ws || ws.readyState !== WebSocket.OPEN) return;
      const base64 = captureCameraFrameBase64();
      if (!base64) return;
      ws.send(
        JSON.stringify({
          type: 'video',
          data: base64,
          mimeType: 'image/jpeg',
        })
      );
    };

    const initialTimer = window.setTimeout(sendCurrentFrame, 250);
    const intervalId = window.setInterval(sendCurrentFrame, 1000);
    return () => {
      window.clearTimeout(initialTimer);
      window.clearInterval(intervalId);
    };
  }, [liveCallStatus, cameraActive, captureCameraFrameBase64]);

  useEffect(() => {
    return () => {
      stopSpeechSynthesis();
      stopMicrophone();
      stopLiveAudioCall();
      stopCameraStream();
      if (pipStreamRef.current) {
        pipStreamRef.current.getTracks().forEach((t) => t.stop());
        pipStreamRef.current = null;
      }
      pipVideoTrackRef.current = null;
    };
  }, [stopSpeechSynthesis, stopMicrophone, stopLiveAudioCall, stopCameraStream]);

  const handleToggleLiveVideo = async () => {
    if (isLive) {
      if (isRecording) {
        stopRecording();
      }
      stopMicrophone();
      stopGeneratedAudioPlayback();
      stopLiveAudioCall();
      setIsLive(false);
      return;
    }

    await ensureAudioGraph();
    isLiveRef.current = true;
    setIsLive(true);
    if (audioModeRef.current === 'microphone') {
      await startMicrophone();
    }
  };

  const handleModeChange = async (mode: AudioInputMode) => {
    setAudioMode(mode);
    setMicError(null);
    if (mode !== 'livecall') {
      stopLiveAudioCall();
    }
    if (mode !== 'microphone') {
      stopMicrophone();
    } else {
      stopGeneratedAudioPlayback();
      setActiveSubtitle('');
      if (isLive) {
        await startMicrophone();
      }
    }
    if (mode === 'audiofile') {
      setActiveSubtitle('');
    }
  };

  const handleSendLiveCallText = () => {
    const clean = liveCallTextInput.trim().slice(0, 600);
    if (
      !clean ||
      liveCallStatus !== 'connected' ||
      !liveCallWsRef.current ||
      liveCallWsRef.current.readyState !== WebSocket.OPEN
    ) {
      return;
    }
    liveCallWsRef.current.send(JSON.stringify({ type: 'text', text: clean }));
    setLiveCallTextInput('');
  };

  // Two-stage coarse-to-fine landmark detection on an aligned 1:1 square portrait canvas
  const analyzeSquarePortraitCanvas = async (
    squareCanvas: HTMLCanvasElement,
    highResImg?: HTMLImageElement | null
  ) => {
    setIsAnalyzingFace(true);
    setAnalyzeError(null);
    try {
      const dataUrl = squareCanvas.toDataURL('image/jpeg', 0.92);
      const res = await fetch('/api/analyze-face', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ imageBase64: dataUrl, mimeType: 'image/jpeg' }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Could not detect facial landmarks.');
      }

      const stage1 = data as FaceAnalysisResult & {
        mouthBox?: { ymin: number; xmin: number; ymax: number; xmax: number };
      };
      if (stage1.mouthStyle === 'muzzle') {
        if (/cat|kitten|feline|tabby|neko|猫/i.test(stage1.speciesOrLabel || '')) {
          stage1.mouthStyle = 'cat';
        } else if (/rabbit|bunny|hare|hamster|兔|仓鼠/i.test(stage1.speciesOrLabel || '')) {
          stage1.mouthStyle = 'bunny';
        }
      }
      let finalLandmarks = stage1.landmarks;

      // Stage 2: Zoom onto the lower face & mouth region (512x512) for sub-pixel lip/chin precision
      try {
        const l = stage1.landmarks;
        const cx = stage1.mouthBox
          ? (stage1.mouthBox.xmin + stage1.mouthBox.xmax) * 0.5
          : (l.mouthLeft.x + l.mouthRight.x) * 0.5;
        const cy = stage1.mouthBox
          ? (stage1.mouthBox.ymin + stage1.mouthBox.ymax) * 0.5
          : (l.upperLip.y + l.lowerLip.y) * 0.5;
        const mouthW = Math.max(40, Math.abs(l.mouthRight.x - l.mouthLeft.x));
        const eyeDist = Math.hypot(
          l.rightEye.x - l.leftEye.x,
          l.rightEye.y - l.leftEye.y
        );
        const cropSpan = Math.min(
          620,
          Math.max(240, mouthW * 3.1, eyeDist * 1.9)
        );
        const cropLeft = Math.max(
          0,
          Math.min(1000 - cropSpan, cx - cropSpan * 0.5)
        );
        const cropTop = Math.max(
          0,
          Math.min(1000 - cropSpan, cy - cropSpan * 0.4)
        );

        const zoomCanvas = document.createElement('canvas');
        zoomCanvas.width = 512;
        zoomCanvas.height = 512;
        const zctx = zoomCanvas.getContext('2d');
        if (zctx) {
          const sx = (cropLeft / 1000) * squareCanvas.width;
          const sy = (cropTop / 1000) * squareCanvas.height;
          const sw = (cropSpan / 1000) * squareCanvas.width;
          const sh = (cropSpan / 1000) * squareCanvas.height;
          zctx.drawImage(squareCanvas, sx, sy, sw, sh, 0, 0, 512, 512);

          const zoomDataUrl = zoomCanvas.toDataURL('image/jpeg', 0.94);
          const stage1PerspEst = estimateMouthPerspectiveFromLandmarks(stage1.landmarks);
          const stage1Persp =
            stage1.landmarks.mouthPerspective ??
            (Math.abs(stage1PerspEst.yawDeg) >= 12
              ? {
                  enabled: true,
                  yawDeg: stage1PerspEst.yawDeg,
                  pitchDeg: stage1PerspEst.pitchDeg,
                }
              : null);
          const refineRes = await fetch('/api/refine-mouth', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              imageBase64: zoomDataUrl,
              mimeType: 'image/jpeg',
              mouthStyle: stage1.mouthStyle,
              speciesOrLabel: stage1.speciesOrLabel,
              mouthPerspective: stage1Persp,
            }),
          });

          if (refineRes.ok) {
            const refined = (await refineRes.json()) as {
              mouthLeft?: { x: number; y: number };
              mouthRight?: { x: number; y: number };
              innerCornerLeft?: { x: number; y: number };
              innerCornerRight?: { x: number; y: number };
              upperLip?: { x: number; y: number };
              lowerLip?: { x: number; y: number };
              upperLipLeft?: { x: number; y: number };
              upperLipRight?: { x: number; y: number };
              lowerLipLeft?: { x: number; y: number };
              lowerLipRight?: { x: number; y: number };
              upperInnerLip?: { x: number; y: number };
              lowerInnerLip?: { x: number; y: number };
              mouthOpenCenter?: { x: number; y: number };
              chinBottom?: { x: number; y: number };
            };
            const mapBack = (
              pt: { x: number; y: number } | undefined,
              fallback: { x: number; y: number }
            ) => {
              if (
                !pt ||
                !Number.isFinite(pt.x) ||
                !Number.isFinite(pt.y)
              ) {
                return fallback;
              }
              return {
                x: Math.max(
                  10,
                  Math.min(990, Math.round(cropLeft + (pt.x / 1000) * cropSpan))
                ),
                y: Math.max(
                  10,
                  Math.min(990, Math.round(cropTop + (pt.y / 1000) * cropSpan))
                ),
              };
            };
            const mapOptional = (pt: { x: number; y: number } | undefined) => {
              if (!pt || !Number.isFinite(pt.x) || !Number.isFinite(pt.y)) {
                return undefined;
              }
              return {
                x: Math.max(
                  10,
                  Math.min(990, Math.round(cropLeft + (pt.x / 1000) * cropSpan))
                ),
                y: Math.max(
                  10,
                  Math.min(990, Math.round(cropTop + (pt.y / 1000) * cropSpan))
                ),
              };
            };

            const mouthLeft = mapBack(refined.mouthLeft, l.mouthLeft);
            const mouthRight = mapBack(refined.mouthRight, l.mouthRight);
            if (mouthLeft.x > mouthRight.x) {
              const tx = mouthLeft.x;
              mouthLeft.x = mouthRight.x;
              mouthRight.x = tx;
            }
            const upperLip = mapBack(refined.upperLip, l.upperLip);
            const lowerLip = mapBack(refined.lowerLip, l.lowerLip);
            if (upperLip.y > lowerLip.y) {
              const ty = upperLip.y;
              upperLip.y = lowerLip.y;
              lowerLip.y = ty;
            }
            const chinBottom = mapBack(refined.chinBottom, l.chinBottom);
            if (chinBottom.y <= lowerLip.y + 8) {
              chinBottom.y = Math.min(980, lowerLip.y + 32);
            }

            const nextRefined = cloneLandmarks(l);
            nextRefined.mouthLeft = mouthLeft;
            nextRefined.mouthRight = mouthRight;
            nextRefined.upperLip = upperLip;
            nextRefined.lowerLip = lowerLip;
            nextRefined.chinBottom = chinBottom;
            const uLl = mapOptional(refined.upperLipLeft);
            const uLr = mapOptional(refined.upperLipRight);
            const lLl = mapOptional(refined.lowerLipLeft);
            const lLr = mapOptional(refined.lowerLipRight);
            const iCl = mapOptional(refined.innerCornerLeft);
            const iCr = mapOptional(refined.innerCornerRight);
            const uIl = mapOptional(refined.upperInnerLip);
            const lIl = mapOptional(refined.lowerInnerLip);
            const mOc = mapOptional(refined.mouthOpenCenter);
            if (uLl) nextRefined.upperLipLeft = uLl;
            else delete nextRefined.upperLipLeft;
            if (uLr) nextRefined.upperLipRight = uLr;
            else delete nextRefined.upperLipRight;
            if (lLl) nextRefined.lowerLipLeft = lLl;
            else delete nextRefined.lowerLipLeft;
            if (lLr) nextRefined.lowerLipRight = lLr;
            else delete nextRefined.lowerLipRight;
            if (iCl) nextRefined.innerCornerLeft = iCl;
            if (iCr) nextRefined.innerCornerRight = iCr;
            if (uIl) nextRefined.upperInnerLip = uIl;
            if (lIl) nextRefined.lowerInnerLip = lIl;
            if (mOc) nextRefined.mouthOpenCenter = mOc;

            finalLandmarks = nextRefined;
          }
        }
      } catch {
        // Keep Stage 1 landmarks if zoomed refinement fails
      }

      const finalResult: FaceAnalysisResult = {
        ...stage1,
        landmarks: finalLandmarks,
      };
      const nextDental = createDefaultDentalConfig(finalResult.mouthStyle);
      dentalConfigRef.current = nextDental;
      mouthStyleRef.current = finalResult.mouthStyle;
      oralDebugVersionRef.current += 1;
      standbyOcularVersionRef.current += 1;
      setAnalysis(finalResult);
      setDentalConfig(nextDental);
      setLandmarks(finalLandmarks);
      if (finalResult.suggestedVoice) {
        setTtsVoice(finalResult.suggestedVoice);
      }

      // Stage 3: Detect 2D Body Hierarchy & 21-Keypoint Hand Rig automatically (with Stage-2 zoomed hand refinement)
      try {
        const handsRes = await fetch('/api/refine-hands', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            imageBase64: dataUrl,
            mimeType: 'image/jpeg',
            speciesOrLabel: stage1.speciesOrLabel,
          }),
        });
        if (handsRes.ok) {
          const rawBody = await handsRes.json();
          const baseRig = normalizeDetectedBodyRig(rawBody, finalLandmarks);
          const refinedRig = await refineVisibleHandsOnSquareCanvas(
            squareCanvas,
            baseRig,
            stage1.speciesOrLabel,
            highResImg
          );
          setBodyRig(refinedRig);
        } else {
          setBodyRig(buildDefaultBodyRigFromFace(finalLandmarks));
        }
      } catch {
        setBodyRig(buildDefaultBodyRigFromFace(finalLandmarks));
      }
    } catch (err: unknown) {
      setAnalyzeError(
        err instanceof Error
          ? err.message
          : 'Auto-detection failed. Enable Edit Face Anchors to align mouth markers manually.'
      );
    } finally {
      setIsAnalyzingFace(false);
    }
  };

  const handleDetectBodyRig = async () => {
    const prepared = bufferRef.current;
    if (!prepared) return;
    setIsDetectingBodyRig(true);
    setBodyRigNotice(null);
    try {
      const dataUrl = prepared.buffer.toDataURL('image/jpeg', 0.92);
      const [res, highResImg] = await Promise.all([
        fetch('/api/refine-hands', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            imageBase64: dataUrl,
            mimeType: 'image/jpeg',
            speciesOrLabel: analysis.speciesOrLabel,
          }),
        }),
        loadHighResPortraitImage(portraitSrc),
      ]);
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Body & 21-keypoint hand detection failed.');
      }
      const baseRig = normalizeDetectedBodyRig(data, landmarksRef.current);
      const nextRig = await refineVisibleHandsOnSquareCanvas(
        prepared.buffer,
        baseRig,
        analysis.speciesOrLabel,
        highResImg
      );
      setBodyRig(nextRig);
      setBodyRigNotice(
        nextRig.hasVisibleArms
          ? `Detected 2D Rig (${Math.round(nextRig.overallConfidence * 100)}% conf)`
          : 'Headshot fallback rig active (drag anchors in Body Rig mode to customize)'
      );
    } catch (err: unknown) {
      setBodyRigNotice(
        err instanceof Error ? err.message : 'Body rig detection error.'
      );
    } finally {
      setIsDetectingBodyRig(false);
    }
  };

  const applyPresetHandPoseToRig = (pose: HandPoseClass) => {
    const nextCurls = getFingerCurlsForPose(pose);
    const nextJointAngles = getFingerJointAnglesForPose(pose);
    const leftArm = bodyRig.anchors.leftArm;
    const rightArm = bodyRig.anchors.rightArm;
    const leftViewerLeft = leftArm.wrist.x <= bodyRig.anchors.chestCenter.x;
    const rightViewerLeft = rightArm.wrist.x <= bodyRig.anchors.chestCenter.x;

    // Preserve calibrated rest bind-pose handKeypoints; lazily initialize neutral rest pose if absent
    const restLeftHk =
      leftArm.handKeypoints ??
      derivePoseHandKeypoints21(
        leftArm.wrist,
        leftArm.elbow,
        leftViewerLeft,
        'neutral',
        undefined,
        leftArm.handRadius ?? 30,
        leftArm.palmCenter
      );
    const restRightHk =
      rightArm.handKeypoints ??
      derivePoseHandKeypoints21(
        rightArm.wrist,
        rightArm.elbow,
        rightViewerLeft,
        'neutral',
        undefined,
        rightArm.handRadius ?? 30,
        rightArm.palmCenter
      );

    setBodyRig({
      ...bodyRig,
      source: 'manual',
      detected: true,
      hasVisibleArms: true,
      anchors: {
        ...bodyRig.anchors,
        leftArm: {
          ...leftArm,
          visible: true,
          poseClass: pose,
          fingerCurls: nextCurls,
          fingerJointAngles: nextJointAngles,
          handKeypoints: restLeftHk,
        },
        rightArm: {
          ...rightArm,
          visible: true,
          poseClass: pose,
          fingerCurls: nextCurls,
          fingerJointAngles: nextJointAngles,
          handKeypoints: restRightHk,
        },
      },
    });
    setBodyRigNotice(`已在舞台应用手部预设：${pose}`);
  };

  const handleExportBodyRigJson = () => {
    const json = exportDrivableBodyRigJson(bodyRig);
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${(analysis.speciesOrLabel || 'avatar').replace(/[^a-zA-Z0-9_-]+/g, '_')}-2d-rig.json`;
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    setBodyRigNotice('Exported 2D Rig JSON');
  };

  const handleApplyExternalDriveJson = () => {
    try {
      const parsed = JSON.parse(externalDriveJson) as ExternalMotionDriveFrame;
      setExternalDriveFrame(parsed);
      setExternalDriveError(null);
      if (parsed.intent) {
        setManualGestureOverride(parsed.intent);
      }
    } catch (err: unknown) {
      setExternalDriveError(
        err instanceof Error ? err.message : 'Invalid JSON drive frame.'
      );
    }
  };

  // Photo-blink: second photo with eyes fully closed; blink crossfades eye
  // regions to it. The closed photo is auto-aligned onto the open portrait:
  // detect its landmarks with the same endpoint as the main photo, fit a
  // similarity transform (eyes weighted), and warp once at upload. Any
  // failure falls back to the previous same-framing behaviour.
  const applyClosedEyeAlignment = (target: FaceLandmarks): boolean => {
    const raw = closedEyeRawRef.current;
    const src = closedEyeLandmarksRef.current;
    if (!raw || !src) return false;
    const t = fitClosedEyeAlignment(src, target);
    if (!t) return false;
    closedEyeCanvasRef.current = warpClosedEyeCanvas(raw, t);
    const note = `已自动对齐到睁眼图（缩放 ${t.scale.toFixed(2)}，旋转 ${(t.rotationRad * 180 / Math.PI).toFixed(1)}°，眼位残差 ${t.eyeResidual.toFixed(0)}）`;
    if (closedEyeAlignNoteRef.current !== note) {
      closedEyeAlignNoteRef.current = note;
      setClosedEyeAlignNote(note);
    }
    return true;
  };

  // Re-align if the main portrait's landmarks move (new main photo, anchor
  // edits, re-detection) so the blink patch never goes stale.
  useEffect(() => {
    if (closedEyeRawRef.current && closedEyeLandmarksRef.current) {
      applyClosedEyeAlignment(landmarks);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [landmarks]);

  const handleClosedEyeUpload = (file: File) => {
    if (!file.type.startsWith('image/')) return;
    const seq = ++closedEyeAlignSeqRef.current;
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = async () => {
        const raw = preparePortraitBuffer(img, CANVAS_SIZE).buffer;
        closedEyeRawRef.current = raw;
        closedEyeLandmarksRef.current = null;
        closedEyeCanvasRef.current = raw;
        setClosedEyeName(file.name);
        closedEyeAlignNoteRef.current = '正在检测闭眼图关键点并自动对齐…';
        setClosedEyeAlignNote(closedEyeAlignNoteRef.current);
        try {
          const res = await fetch('/api/analyze-face', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ imageBase64: raw.toDataURL('image/jpeg', 0.92), mimeType: 'image/jpeg' }),
          });
          const data = await res.json();
          if (!res.ok || !data?.landmarks) throw new Error(data?.error || 'landmark detection failed');
          if (seq !== closedEyeAlignSeqRef.current) return; // superseded by a newer upload
          closedEyeLandmarksRef.current = data.landmarks as FaceLandmarks;
          if (!applyClosedEyeAlignment(landmarksRef.current)) {
            closedEyeAlignNoteRef.current = '自动对齐未通过校验，已按同构图使用（两张照片尽量同角度同构图）';
            setClosedEyeAlignNote(closedEyeAlignNoteRef.current);
          }
        } catch {
          if (seq !== closedEyeAlignSeqRef.current) return;
          closedEyeAlignNoteRef.current = '自动对齐失败，已按同构图使用（两张照片尽量同角度同构图）';
          setClosedEyeAlignNote(closedEyeAlignNoteRef.current);
        }
      };
      img.src = reader.result as string;
    };
    reader.readAsDataURL(file);
  };

  const handlePhotoUpload = (file: File) => {
    if (!file.type.startsWith('image/')) {
      setAnalyzeError('Please upload a JPG, PNG, or WebP portrait image.');
      return;
    }

    const reader = new FileReader();
    reader.onload = async () => {
      const dataUrl = reader.result as string;
      const img = new Image();
      img.onload = async () => {
        // Produce the exact same 1:1 square cover-crop that preparePortraitBuffer renders
        const analyzeSize = 1024;
        const squareCanvas = document.createElement('canvas');
        squareCanvas.width = analyzeSize;
        squareCanvas.height = analyzeSize;
        const sctx = squareCanvas.getContext('2d');
        const { sx, sy, sw, sh } = computeSquareCoverCrop(
          img.naturalWidth,
          img.naturalHeight
        );
        if (sctx) {
          sctx.drawImage(img, sx, sy, sw, sh, 0, 0, analyzeSize, analyzeSize);
        }

        const cleanBaseName = file.name.replace(/\.[^.]+$/, '').trim();
        const wasCustom = selectedPresetId === 'custom';
        setSelectedPresetId('custom');
        setActiveSavedPortraitId(null);
        setActiveAnchorConfigId(null);
        setPortraitSaveName(cleanBaseName);
        setPortraitSrc(dataUrl);
        setAnalyzeError(null);

        if (autoDetectMouthRef.current) {
          await analyzeSquarePortraitCanvas(squareCanvas, img);
        } else {
          const manualLandmarks = wasCustom
            ? landmarksRef.current
            : {
                leftEye: { ...DEFAULT_MANUAL_LANDMARKS.leftEye },
                rightEye: { ...DEFAULT_MANUAL_LANDMARKS.rightEye },
                mouthLeft: { ...DEFAULT_MANUAL_LANDMARKS.mouthLeft },
                upperLip: { ...DEFAULT_MANUAL_LANDMARKS.upperLip },
                mouthRight: { ...DEFAULT_MANUAL_LANDMARKS.mouthRight },
                lowerLip: { ...DEFAULT_MANUAL_LANDMARKS.lowerLip },
                chinBottom: { ...DEFAULT_MANUAL_LANDMARKS.chinBottom },
              };
          setLandmarks(manualLandmarks);
          setAnalysis((prev) => ({
            detected: false,
            subjectType: prev.subjectType,
            speciesOrLabel: cleanBaseName || 'Custom Portrait (Manual Anchors)',
            mouthStyle: prev.mouthStyle,
            suggestedVoice: prev.suggestedVoice,
            confidence: 1,
            landmarks: manualLandmarks,
          }));
          setEditingAnchors(true);
        }
      };
      img.src = dataUrl;
    };
    reader.readAsDataURL(file);
  };

  const handleChangeMouthStyle = (nextStyle: MouthStyle) => {
    mouthStyleRef.current = nextStyle;
    const nextDental = adaptDentalConfigForMouthStyle(
      dentalConfigRef.current,
      nextStyle
    );
    dentalConfigRef.current = nextDental;
    oralDebugVersionRef.current += 1;
    standbyOcularVersionRef.current += 1;
    setAnalysis((prev) => ({
      ...prev,
      mouthStyle: nextStyle,
    }));
    setDentalConfig(nextDental);
  };

  const handleToggleAutoDetectMouth = () => {
    setAutoDetectMouth((prev) => {
      const next = !prev;
      try {
        localStorage.setItem('voxframe-auto-detect-mouth', String(next));
      } catch {
        // Ignore storage errors
      }
      return next;
    });
  };

  const handleSelectPreset = (presetId: string) => {
    const preset = AVATAR_PRESETS.find((p) => p.id === presetId);
    if (!preset) return;
    setSelectedPresetId(preset.id);
    setActiveSavedPortraitId(null);
    setActiveAnchorConfigId(null);
    setPortraitSaveName('');
    setPortraitSrc(preset.imageUrl);
    setAnalysis(preset.analysis);
    setLandmarks(preset.analysis.landmarks);
    setDentalConfig(createDefaultDentalConfig(preset.analysis.mouthStyle));
    setBodyRig(buildDefaultBodyRigFromFace(preset.analysis.landmarks));
    setBodyRigNotice(null);
    const defAnims = buildCharacterDefaultAnimations(
      preset.analysis.subjectType,
      preset.analysis.speciesOrLabel,
      preset.analysis.mouthStyle
    );
    setCharacterAnimations(defAnims);
    characterAnimationsRef.current = defAnims;
    setActiveAnimationId(null);
    activeAnimationIdRef.current = null;
    setTtsVoice(preset.analysis.suggestedVoice);
    setAnalyzeError(null);
  };

  const handleSaveUploadedPortrait = async () => {
    if (!portraitSrc || selectedPresetId !== 'custom') return;
    setIsSavingPortrait(true);
    try {
      const { imageDataUrl, thumbnailDataUrl } = await compressPortraitForStorage(
        portraitSrc,
        1024
      );
      const targetName =
        portraitSaveName.trim() ||
        analysis.speciesOrLabel ||
        'Uploaded Portrait';
      const updated = await upsertSavedPortrait(savedPortraits, {
        id: activeSavedPortraitId ?? undefined,
        name: targetName,
        imageDataUrl,
        thumbnailDataUrl,
        analysis: {
          ...analysis,
          landmarks: landmarksRef.current,
        },
      });
      setSavedPortraits(updated);
      const savedEntry = updated.find((p) => p.name === targetName) ?? updated[0];
      if (savedEntry) {
        setActiveSavedPortraitId(savedEntry.id);
      }
      setPortraitSaveNotice(`Saved "${targetName}"`);
      window.setTimeout(() => {
        setPortraitSaveNotice((curr) =>
          curr === `Saved "${targetName}"` ? null : curr
        );
      }, 2200);
    } finally {
      setIsSavingPortrait(false);
    }
  };

  const handleApplySavedPortrait = (item: SavedPortrait) => {
    setSelectedPresetId('custom');
    setActiveSavedPortraitId(item.id);
    setActiveAnchorConfigId(null);
    setPortraitSaveName(item.name);
    setPortraitSrc(item.imageDataUrl);
    setAnalysis(item.analysis);
    setLandmarks(item.analysis.landmarks);
    if (item.analysis.suggestedVoice) {
      setTtsVoice(item.analysis.suggestedVoice);
    }
    setAnalyzeError(null);
  };

  const handleDeleteSavedPortrait = async (id: string) => {
    const updated = await removeSavedPortrait(savedPortraits, id);
    setSavedPortraits(updated);
    if (activeSavedPortraitId === id) {
      setActiveSavedPortraitId(null);
    }
  };

  const handleDownloadCurrentPic = () => {
    if (!portraitSrc) return;
    const isPng = portraitSrc.startsWith('data:image/png');
    const ext = isPng ? 'png' : 'jpg';
    const base = (portraitSaveName.trim() || analysis.speciesOrLabel || 'voxframe-portrait')
      .replace(/[^a-zA-Z0-9\u4e00-\u9fff_-]+/g, '_')
      .slice(0, 48);
    const a = document.createElement('a');
    a.href = portraitSrc;
    a.download = `${base || 'portrait'}.${ext}`;
    a.click();
  };

  const handleSaveAnchorConfig = (
    customName?: string,
    tuningOverrides?: {
      subjectType?: SubjectType;
      speciesOrLabel?: string;
      mouthStyle?: MouthStyle;
      landmarks?: FaceLandmarks;
      sensitivity?: number;
      verticalSensitivity?: number;
      horizontalSensitivity?: number;
      smoothing?: number;
      mouthResponse?: number;
      mouthDamping?: number;
      teethBalance?: number;
      teethGap?: number;
      dentalConfig?: DentalArchConfig;
      mouthExpressiveConfig?: MouthExpressiveConfig;
      mouthPerspective?: MouthPerspectiveConfig;
      visualLeadFrames?: number;
      eyebrowRaise?: number;
      browLidCoupling?: number;
      emotionOcularMap?: EmotionOcularConfigMap;
      emotionTransitionMs?: number;
      autoExpression?: boolean;
      avatarExpression?: AvatarExpression;
      avatarEmotionIntensity?: number;
      vfxMode?: AvatarVfxMode;
      defaultLanguage?: DefaultLanguage;
      ttsVoice?: VoiceOption;
      ttsStyle?: string;
      browserPitch?: number;
      browserRate?: number;
      voiceTimbre?: VoiceTimbreSettings;
      heartbeatEnabled?: boolean;
      heartbeatBpm?: number;
      gesturesEnabled?: boolean;
      gestureIntensity?: number;
      bodyMotionEnabled?: boolean;
      bodyMotionMode?: BodyMotionMode;
      bodyMotionIntensity?: number;
      subtitlesEnabled?: boolean;
      subtitleStyle?: SubtitleStyle;
      bodyRig?: BodyRigState;
      animations?: RigAnimationClip[];
      activeAnimationId?: string | null;
      avatarScale?: number;
      avatarOffsetY?: number;
      backdropMode?: BackdropMode;
      customStageBgUrl?: string | null;
      isolateSubjectCutout?: boolean;
      savedPortraitId?: string;
      saveToCurrentProfile?: boolean;
    }
  ) => {
    const baseLabel =
      (selectedPresetId === 'custom'
        ? portraitSaveName.trim() ||
          savedPortraits.find((p) => p.id === activeSavedPortraitId)?.name ||
          analysis.speciesOrLabel
        : AVATAR_PRESETS.find((p) => p.id === selectedPresetId)?.name.split(' ')[0]) ||
      tuningOverrides?.speciesOrLabel ||
      analysis.speciesOrLabel ||
      'Portrait';
    const currentPortraitId =
      selectedPresetId === 'custom'
        ? (tuningOverrides?.savedPortraitId ?? activeSavedPortraitId ?? undefined)
        : undefined;
    const isDirectCurrentSave = Boolean(tuningOverrides?.saveToCurrentProfile && !customName);
    const matchedProfile =
      activeAnchorConfig &&
      activeAnchorConfig.presetId === selectedPresetId &&
      (selectedPresetId !== 'custom' ||
        !activeAnchorConfig.savedPortraitId ||
        activeAnchorConfig.savedPortraitId === currentPortraitId)
        ? activeAnchorConfig
        : isDirectCurrentSave
          ? savedAnchors.find(
              (c) =>
                c.presetId === selectedPresetId &&
                (selectedPresetId !== 'custom' ||
                  (currentPortraitId ? c.savedPortraitId === currentPortraitId : !c.savedPortraitId))
            )
          : undefined;
    const trimmedInputName = isDirectCurrentSave ? '' : (customName ?? anchorConfigName).trim();
    const targetName =
      trimmedInputName ||
      (matchedProfile ? matchedProfile.name : `${baseLabel} Avatar`);
    const targetId =
      matchedProfile &&
      (!trimmedInputName ||
        trimmedInputName.toLowerCase() === matchedProfile.name.toLowerCase())
        ? matchedProfile.id
        : undefined;

    const parsedSens = Number(sensitivityInput);
    const effectiveSensitivity =
      tuningOverrides?.sensitivity ??
      (sensitivityInput.trim() !== '' && Number.isFinite(parsedSens)
        ? Math.round(Math.max(0, Math.min(3.0, parsedSens)) * 100) / 100
        : sensitivity);

    const parsedVertSens = Number(verticalSensitivityInput);
    const effectiveVerticalSensitivity =
      tuningOverrides?.verticalSensitivity ??
      (verticalSensitivityInput.trim() !== '' && Number.isFinite(parsedVertSens)
        ? Math.round(Math.max(0, Math.min(2.5, parsedVertSens)) * 100) / 100
        : verticalSensitivity);

    const parsedHorizSens = Number(horizontalSensitivityInput);
    const effectiveHorizontalSensitivity =
      tuningOverrides?.horizontalSensitivity ??
      (horizontalSensitivityInput.trim() !== '' && Number.isFinite(parsedHorizSens)
        ? Math.round(Math.max(0, Math.min(2.5, parsedHorizSens)) * 100) / 100
        : horizontalSensitivity);

    const parsedLead = Number(visualLeadInput);
    const effectiveVisualLead =
      tuningOverrides?.visualLeadFrames ??
      (visualLeadInput.trim() !== '' && Number.isFinite(parsedLead)
        ? Math.round(Math.max(-10, Math.min(15, parsedLead)) * 100) / 100
        : visualLeadFrames);

    const parsedScale = Number(avatarScaleInput);
    const effectiveAvatarScale =
      tuningOverrides?.avatarScale ??
      (avatarScaleInput.trim() !== '' && Number.isFinite(parsedScale)
        ? Math.round(Math.max(0.35, Math.min(1.3, parsedScale)) * 100) / 100
        : avatarScale);

    setSensitivity(effectiveSensitivity);
    setSensitivityInput(effectiveSensitivity.toFixed(2));
    setVerticalSensitivity(effectiveVerticalSensitivity);
    setVerticalSensitivityInput(effectiveVerticalSensitivity.toFixed(2));
    setHorizontalSensitivity(effectiveHorizontalSensitivity);
    setHorizontalSensitivityInput(effectiveHorizontalSensitivity.toFixed(2));
    setVisualLeadFrames(effectiveVisualLead);
    setVisualLeadInput(effectiveVisualLead.toFixed(2));
    setAvatarScale(effectiveAvatarScale);
    setAvatarScaleInput(effectiveAvatarScale.toFixed(2));

    const thumb = bufferRef.current
      ? createCompactThumbnail(bufferRef.current.buffer)
      : undefined;

    const effectiveLandmarks = tuningOverrides?.landmarks ?? landmarks;
    const effectiveSubjectType = tuningOverrides?.subjectType ?? analysis.subjectType;
    const effectiveSpeciesOrLabel = tuningOverrides?.speciesOrLabel ?? analysis.speciesOrLabel;
    const effectiveMouthStyle = tuningOverrides?.mouthStyle ?? analysis.mouthStyle;

    const updated = upsertAnchorConfig(savedAnchors, {
      ...(targetId ? { id: targetId } : {}),
      name: targetName,
      presetId: selectedPresetId,
      savedPortraitId: currentPortraitId,
      subjectType: effectiveSubjectType,
      speciesOrLabel: effectiveSpeciesOrLabel,
      mouthStyle: effectiveMouthStyle,
      landmarks: effectiveLandmarks,
      sensitivity: effectiveSensitivity,
      verticalSensitivity: effectiveVerticalSensitivity,
      horizontalSensitivity: effectiveHorizontalSensitivity,
      smoothing: tuningOverrides?.smoothing ?? smoothing,
      mouthResponse: tuningOverrides?.mouthResponse ?? mouthResponse,
      mouthDamping: tuningOverrides?.mouthDamping ?? mouthDamping,
      teethBalance: tuningOverrides?.teethBalance ?? teethBalance,
      teethGap: tuningOverrides?.teethGap ?? teethGap,
      dentalConfig: tuningOverrides?.dentalConfig ?? dentalConfig,
      mouthExpressiveConfig: tuningOverrides?.mouthExpressiveConfig ?? mouthExpressiveConfig,
      mouthPerspective:
        tuningOverrides?.mouthPerspective ?? getMouthPerspectiveConfig(effectiveLandmarks),
      visualLeadFrames: effectiveVisualLead,
      eyebrowRaise: tuningOverrides?.eyebrowRaise ?? eyebrowRaise,
      browLidCoupling: tuningOverrides?.browLidCoupling ?? browLidCoupling,
      emotionOcularMap: tuningOverrides?.emotionOcularMap ?? emotionOcularMap,
      emotionTransitionMs: tuningOverrides?.emotionTransitionMs ?? emotionTransitionMs,
      autoExpression: tuningOverrides?.autoExpression ?? autoExpression,
      avatarExpression: tuningOverrides?.avatarExpression ?? avatarExpression,
      avatarEmotionIntensity: tuningOverrides?.avatarEmotionIntensity ?? avatarEmotionIntensity,
      vfxMode: tuningOverrides?.vfxMode ?? vfxMode,
      defaultLanguage: tuningOverrides?.defaultLanguage ?? defaultLanguage,
      ttsVoice: tuningOverrides?.ttsVoice ?? ttsVoice,
      ttsStyle: tuningOverrides?.ttsStyle ?? ttsStyle,
      browserPitch: tuningOverrides?.browserPitch ?? browserPitch,
      browserRate: tuningOverrides?.browserRate ?? browserRate,
      voiceTimbre: tuningOverrides?.voiceTimbre ?? voiceTimbre,
      heartbeatEnabled: tuningOverrides?.heartbeatEnabled ?? heartbeatEnabled,
      heartbeatBpm: tuningOverrides?.heartbeatBpm ?? heartbeatBpm,
      gesturesEnabled: tuningOverrides?.gesturesEnabled ?? gesturesEnabled,
      gestureIntensity: tuningOverrides?.gestureIntensity ?? gestureIntensity,
      bodyMotionEnabled: tuningOverrides?.bodyMotionEnabled ?? bodyMotionEnabled,
      bodyMotionMode: tuningOverrides?.bodyMotionMode ?? bodyMotionMode,
      bodyMotionIntensity: tuningOverrides?.bodyMotionIntensity ?? bodyMotionIntensity,
      subtitlesEnabled: tuningOverrides?.subtitlesEnabled ?? subtitlesEnabled,
      subtitleStyle: tuningOverrides?.subtitleStyle ?? subtitleStyle,
      bodyRig: tuningOverrides?.bodyRig ?? bodyRig,
      animations: tuningOverrides?.animations ?? characterAnimations,
      activeAnimationId: tuningOverrides?.activeAnimationId ?? activeAnimationId,
      avatarScale: effectiveAvatarScale,
      avatarOffsetY: tuningOverrides?.avatarOffsetY ?? avatarOffsetY,
      backdropMode: tuningOverrides?.backdropMode ?? backdropMode,
      customStageBgUrl:
        tuningOverrides?.customStageBgUrl !== undefined
          ? tuningOverrides.customStageBgUrl
          : customStageBgUrl,
      isolateSubjectCutout:
        tuningOverrides?.isolateSubjectCutout !== undefined
          ? tuningOverrides.isolateSubjectCutout
          : isolateSubjectCutout,
      thumbnailDataUrl: thumb,
    });
    setSavedAnchors(updated);
    if (updated.length > 0) {
      const savedItem = updated[0];
      setActiveAnchorConfigId(savedItem.id);
      setDefaultAnchorId(savedItem.id);
      persistDefaultAnchorId(savedItem.id);
    }
    if (selectedPresetId === 'custom' && currentPortraitId) {
      const matchedPortrait = savedPortraits.find((p) => p.id === currentPortraitId);
      if (matchedPortrait) {
        void upsertSavedPortrait(savedPortraits, {
          id: matchedPortrait.id,
          name: matchedPortrait.name,
          imageDataUrl: matchedPortrait.imageDataUrl,
          thumbnailDataUrl: matchedPortrait.thumbnailDataUrl,
          analysis: {
            ...matchedPortrait.analysis,
            subjectType: effectiveSubjectType,
            speciesOrLabel: effectiveSpeciesOrLabel,
            mouthStyle: effectiveMouthStyle,
            landmarks: effectiveLandmarks,
          },
        })
          .then((nextPortraits) => {
            setSavedPortraits(nextPortraits);
          })
          .catch(() => {});
      }
    }
    if (!anchorConfigName.trim()) {
      setAnchorConfigName('');
    }
    const noticeMsg = `已保存至「${targetName}」`;
    setAnchorSaveNotice(noticeMsg);
    window.setTimeout(() => {
      setAnchorSaveNotice((curr) => (curr === noticeMsg ? null : curr));
    }, 2400);
  };

  // Guarantee complete character profile persistence (including custom portrait image) for landing switcher
  const handleQuickSaveFullProfile = async (name: string) => {
    let resolvedPortraitId = activeSavedPortraitId ?? undefined;
    if (selectedPresetId === 'custom' && portraitSrc && !resolvedPortraitId) {
      try {
        const { imageDataUrl, thumbnailDataUrl } = await compressPortraitForStorage(
          portraitSrc,
          1024
        );
        const portraitLabel =
          name.trim() || portraitSaveName.trim() || analysis.speciesOrLabel || 'Uploaded Portrait';
        const updatedPortraits = await upsertSavedPortrait(savedPortraits, {
          name: portraitLabel,
          imageDataUrl,
          thumbnailDataUrl,
          analysis: {
            ...analysis,
            landmarks: landmarksRef.current,
          },
        });
        setSavedPortraits(updatedPortraits);
        const savedEntry =
          updatedPortraits.find((p) => p.name === portraitLabel) ?? updatedPortraits[0];
        if (savedEntry) {
          resolvedPortraitId = savedEntry.id;
          setActiveSavedPortraitId(savedEntry.id);
          setPortraitSaveName(savedEntry.name);
        }
      } catch {
        // Proceed saving anchor config even if portrait storage quota is tight
      }
    }
    handleSaveAnchorConfig(name, {
      savedPortraitId: resolvedPortraitId,
      backdropMode,
      customStageBgUrl,
      isolateSubjectCutout,
    });
  };

  const handleApplySavedAnchor = (
    config: SavedAnchorConfig,
    noticeText?: string
  ) => {
    if (config.presetId === 'custom') {
      const matchedPortrait = config.savedPortraitId
        ? savedPortraits.find((p) => p.id === config.savedPortraitId)
        : undefined;
      if (matchedPortrait) {
        setSelectedPresetId('custom');
        setActiveSavedPortraitId(matchedPortrait.id);
        setPortraitSaveName(matchedPortrait.name);
        setPortraitSrc(matchedPortrait.imageDataUrl);
        if (matchedPortrait.analysis.suggestedVoice && !config.ttsVoice) {
          setTtsVoice(matchedPortrait.analysis.suggestedVoice);
        }
      }
    } else {
      const matchingPreset = AVATAR_PRESETS.find((p) => p.id === config.presetId);
      if (matchingPreset && selectedPresetId !== matchingPreset.id) {
        setSelectedPresetId(matchingPreset.id);
        setActiveSavedPortraitId(null);
        setPortraitSaveName('');
        setPortraitSrc(matchingPreset.imageUrl);
        if (!config.ttsVoice) {
          setTtsVoice(matchingPreset.analysis.suggestedVoice);
        }
      }
    }
    const cloned = cloneLandmarks(config.landmarks);
    if (config.eyebrowConfig && !cloned.eyebrowConfig) {
      cloned.eyebrowConfig = clampEyebrowConfig(config.eyebrowConfig);
    }
    if (config.mouthPerspective && !cloned.mouthPerspective) {
      cloned.mouthPerspective = clampMouthPerspectiveConfig(config.mouthPerspective);
    }
    setLandmarks(cloned);
    standbyOcularVersionRef.current += 1;
    setAnalysis((prev) => ({
      ...prev,
      subjectType: config.subjectType ?? prev.subjectType,
      mouthStyle: config.mouthStyle,
      speciesOrLabel: config.speciesOrLabel || prev.speciesOrLabel,
      landmarks: cloned,
    }));
    if (typeof config.sensitivity === 'number') {
      setSensitivity(config.sensitivity);
      setSensitivityInput(config.sensitivity.toFixed(2));
    }
    const nextVertSens =
      typeof config.verticalSensitivity === 'number' ? config.verticalSensitivity : 1.0;
    setVerticalSensitivity(nextVertSens);
    setVerticalSensitivityInput(nextVertSens.toFixed(2));
    const nextHorizSens =
      typeof config.horizontalSensitivity === 'number' ? config.horizontalSensitivity : 1.0;
    setHorizontalSensitivity(nextHorizSens);
    setHorizontalSensitivityInput(nextHorizSens.toFixed(2));
    if (typeof config.smoothing === 'number') {
      setSmoothing(config.smoothing);
    }
    if (typeof config.mouthResponse === 'number') {
      setMouthResponse(config.mouthResponse);
    }
    if (typeof config.mouthDamping === 'number') {
      setMouthDamping(config.mouthDamping);
    }
    if (typeof config.teethBalance === 'number') {
      setTeethBalance(config.teethBalance);
    }
    if (typeof config.teethGap === 'number') {
      setTeethGap(config.teethGap);
    }
    if (config.dentalConfig) {
      setDentalConfig(clampDentalArchConfig(config.dentalConfig, config.mouthStyle));
    } else {
      setDentalConfig(createDefaultDentalConfig(config.mouthStyle));
    }
    if (config.mouthExpressiveConfig) {
      setMouthExpressiveConfig(clampMouthExpressiveConfig(config.mouthExpressiveConfig));
    } else {
      setMouthExpressiveConfig({
        bigLaugh: { ...DEFAULT_BIG_LAUGH_CONFIG },
        oPucker: { ...DEFAULT_O_PUCKER_CONFIG },
        speechSkin: { ...DEFAULT_SPEECH_SKIN_CONFIG },
      });
    }
    if (typeof config.visualLeadFrames === 'number') {
      setVisualLeadFrames(config.visualLeadFrames);
      setVisualLeadInput(config.visualLeadFrames.toFixed(2));
    }
    if (typeof config.eyebrowRaise === 'number') {
      setEyebrowRaise(config.eyebrowRaise);
    }
    if (typeof config.browLidCoupling === 'number') {
      setBrowLidCoupling(config.browLidCoupling);
    }
    if (config.emotionOcularMap) {
      const clean = sanitizeEmotionOcularMap(config.emotionOcularMap);
      setCustomEmotionOcularMap(clean);
      setEmotionOcularMap(clean);
    }
    if (typeof config.emotionTransitionMs === 'number') {
      setEmotionTransitionMs(Math.max(0, Math.min(1000, config.emotionTransitionMs)));
    }
    if (typeof config.autoExpression === 'boolean') setAutoExpression(config.autoExpression);
    if (config.avatarExpression) setAvatarExpression(config.avatarExpression);
    if (typeof config.avatarEmotionIntensity === 'number') {
      setAvatarEmotionIntensity(config.avatarEmotionIntensity);
    }
    if (config.vfxMode) setVfxMode(config.vfxMode);
    if (config.defaultLanguage) setDefaultLanguage(config.defaultLanguage);
    if (config.ttsVoice) setTtsVoice(config.ttsVoice);
    if (config.ttsStyle) setTtsStyle(config.ttsStyle);
    if (typeof config.browserPitch === 'number') setBrowserPitch(config.browserPitch);
    if (typeof config.browserRate === 'number') setBrowserRate(config.browserRate);
    if (config.voiceTimbre) setVoiceTimbre(config.voiceTimbre);
    if (typeof config.heartbeatEnabled === 'boolean') setHeartbeatEnabled(config.heartbeatEnabled);
    if (typeof config.heartbeatBpm === 'number') setHeartbeatBpm(config.heartbeatBpm);
    if (typeof config.gesturesEnabled === 'boolean') setGesturesEnabled(config.gesturesEnabled);
    if (typeof config.gestureIntensity === 'number') setGestureIntensity(config.gestureIntensity);
    if (typeof config.bodyMotionEnabled === 'boolean') setBodyMotionEnabled(config.bodyMotionEnabled);
    if (config.bodyMotionMode) setBodyMotionMode(config.bodyMotionMode);
    if (typeof config.bodyMotionIntensity === 'number') setBodyMotionIntensity(config.bodyMotionIntensity);
    if (typeof config.subtitlesEnabled === 'boolean') setSubtitlesEnabled(config.subtitlesEnabled);
    if (config.subtitleStyle) setSubtitleStyle(config.subtitleStyle);
    if (config.bodyRig) setBodyRig(config.bodyRig);
    if (config.animations && config.animations.length > 0) {
      setCharacterAnimations(config.animations);
      characterAnimationsRef.current = config.animations;
    }
    if (config.activeAnimationId !== undefined) {
      setActiveAnimationId(config.activeAnimationId);
      activeAnimationIdRef.current = config.activeAnimationId;
    }
    if (typeof config.avatarScale === 'number') {
      avatarScaleRef.current = config.avatarScale;
      setAvatarScale(config.avatarScale);
      setAvatarScaleInput(config.avatarScale.toFixed(2));
    }
    if (typeof config.avatarOffsetY === 'number') {
      avatarOffsetYRef.current = config.avatarOffsetY;
      setAvatarOffsetY(config.avatarOffsetY);
    }
    if (config.backdropMode) {
      backdropModeRef.current = config.backdropMode;
      setBackdropMode(config.backdropMode);
    }
    if (config.customStageBgUrl !== undefined) {
      const nextBg = config.customStageBgUrl ?? null;
      setCustomStageBgUrl(nextBg);
      try {
        if (nextBg) localStorage.setItem('voxframe-custom-stage-bg', nextBg);
        else localStorage.removeItem('voxframe-custom-stage-bg');
      } catch {
        // Ignore storage errors
      }
    }
    if (typeof config.isolateSubjectCutout === 'boolean') {
      isolateSubjectCutoutRef.current = config.isolateSubjectCutout;
      setIsolateSubjectCutout(config.isolateSubjectCutout);
    }
    setActiveAnchorConfigId(config.id);
    const msg = noticeText || `Loaded "${config.name}"`;
    setAnchorSaveNotice(msg);
    window.setTimeout(() => {
      setAnchorSaveNotice((curr) => (curr === msg ? null : curr));
    }, 2000);
  };

  const handleToggleDefaultAnchor = (config: SavedAnchorConfig) => {
    const nextId = defaultAnchorId === config.id ? null : config.id;
    setDefaultAnchorId(nextId);
    persistDefaultAnchorId(nextId);
    if (nextId) {
      handleApplySavedAnchor(config, `Set "${config.name}" as default`);
    } else {
      const msg = 'Cleared default avatar profile';
      setAnchorSaveNotice(msg);
      window.setTimeout(() => {
        setAnchorSaveNotice((curr) => (curr === msg ? null : curr));
      }, 2000);
    }
  };

  const handleDeleteSavedAnchor = (id: string) => {
    setSavedAnchors((prev) => removeAnchorConfig(prev, id));
    if (defaultAnchorId === id) {
      setDefaultAnchorId(null);
      persistDefaultAnchorId(null);
    }
  };


  const buildCurrentAvatarProfilePayload = (stripLargeBlobs = false) =>
    buildAvatarProfileJson(
      {
        name:
          anchorConfigName.trim() ||
          `${analysis.speciesOrLabel || 'Portrait'} Avatar`,
        presetId: selectedPresetId,
        subjectType: analysis.subjectType,
        speciesOrLabel: analysis.speciesOrLabel,
        mouthStyle: analysis.mouthStyle,
        landmarks,
        sensitivity,
        verticalSensitivity,
        horizontalSensitivity,
        smoothing,
        mouthResponse,
        mouthDamping,
        visualLeadFrames,
        teethBalance,
        teethGap,
        dentalConfig,
        mouthExpressiveConfig,
        eyebrowRaise,
        browLidCoupling,
        autoExpression,
        avatarExpression,
        avatarEmotionIntensity,
        emotionTransitionMs,
        emotionOcularMap,
        vfxMode,
        defaultLanguage,
        ttsVoice,
        ttsStyle,
        browserPitch,
        browserRate,
        voiceTimbre,
        avatarScale,
        avatarOffsetY,
        backdropMode,
        heartbeatEnabled,
        heartbeatBpm,
        gesturesEnabled,
        gestureIntensity,
        bodyMotionEnabled,
        bodyMotionMode,
        bodyMotionIntensity,
        subtitlesEnabled,
        subtitleStyle,
        bodyRig,
        animations: characterAnimations,
        activeAnimationId,
      },
      { stripLargeBlobs }
    );

  const handleExportAnchorJson = () => {
    const payload = buildCurrentAvatarProfilePayload(false);
    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'avatar.json';
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const applyParsedAvatarProfile = (
    res: Extract<ParseAvatarProfileResult, { ok: true }>,
    options?: { saveToLocalList?: boolean; customName?: string }
  ) => {
    const parsed = res.profile;
    const importedLm = cloneLandmarks(parsed.landmarks);
    if (parsed.eyebrowConfig && !importedLm.eyebrowConfig) {
      importedLm.eyebrowConfig = clampEyebrowConfig(parsed.eyebrowConfig);
    }
    if (parsed.glassesConfig && !importedLm.glassesConfig) {
      importedLm.glassesConfig = clampGlassesConfig(parsed.glassesConfig, importedLm);
    }
    if (parsed.mouthPerspective && !importedLm.mouthPerspective) {
      importedLm.mouthPerspective = clampMouthPerspectiveConfig(parsed.mouthPerspective);
    }

    // Immediate ref & state sync so current portrait updates cleanly on next frame
    landmarksRef.current = importedLm;
    setLandmarks(importedLm);
    standbyOcularVersionRef.current += 1;

    const nextMouthStyle = parsed.mouthStyle ?? analysis.mouthStyle;
    const nextSubjectType = parsed.subjectType ?? analysis.subjectType;
    const nextSpecies = parsed.speciesOrLabel ?? analysis.speciesOrLabel;
    mouthStyleRef.current = nextMouthStyle;
    oralDebugVersionRef.current += 1;

    setAnalysis((prev) => ({
      ...prev,
      subjectType: nextSubjectType,
      mouthStyle: nextMouthStyle,
      speciesOrLabel: nextSpecies,
      landmarks: importedLm,
    }));

    let nextDental = dentalConfig;
    if (parsed.dentalConfig) {
      nextDental = clampDentalArchConfig(parsed.dentalConfig, nextMouthStyle);
      dentalConfigRef.current = nextDental;
      setDentalConfig(nextDental);
    } else if (parsed.mouthStyle && parsed.mouthStyle !== analysis.mouthStyle) {
      nextDental = createDefaultDentalConfig(parsed.mouthStyle);
      dentalConfigRef.current = nextDental;
      setDentalConfig(nextDental);
    }

    if (typeof parsed.sensitivity === 'number') {
      sensitivityRef.current = parsed.sensitivity;
      setSensitivity(parsed.sensitivity);
      setSensitivityInput(parsed.sensitivity.toFixed(2));
    }
    if (typeof parsed.verticalSensitivity === 'number') {
      verticalSensitivityRef.current = parsed.verticalSensitivity;
      setVerticalSensitivity(parsed.verticalSensitivity);
      setVerticalSensitivityInput(parsed.verticalSensitivity.toFixed(2));
    }
    if (typeof parsed.horizontalSensitivity === 'number') {
      horizontalSensitivityRef.current = parsed.horizontalSensitivity;
      setHorizontalSensitivity(parsed.horizontalSensitivity);
      setHorizontalSensitivityInput(parsed.horizontalSensitivity.toFixed(2));
    }
    if (typeof parsed.smoothing === 'number') {
      smoothingRef.current = parsed.smoothing;
      setSmoothing(parsed.smoothing);
    }
    if (typeof parsed.mouthResponse === 'number') {
      mouthResponseRef.current = parsed.mouthResponse;
      setMouthResponse(parsed.mouthResponse);
    }
    if (typeof parsed.mouthDamping === 'number') {
      mouthDampingRef.current = parsed.mouthDamping;
      setMouthDamping(parsed.mouthDamping);
    }
    if (typeof parsed.teethBalance === 'number') {
      teethBalanceRef.current = parsed.teethBalance;
      setTeethBalance(parsed.teethBalance);
    }
    if (typeof parsed.teethGap === 'number') {
      teethGapRef.current = parsed.teethGap;
      setTeethGap(parsed.teethGap);
    }
    if (typeof parsed.visualLeadFrames === 'number') {
      visualLeadFramesRef.current = parsed.visualLeadFrames;
      setVisualLeadFrames(parsed.visualLeadFrames);
      setVisualLeadInput(parsed.visualLeadFrames.toFixed(2));
    }
    if (typeof parsed.eyebrowRaise === 'number') {
      eyebrowRaiseRef.current = parsed.eyebrowRaise;
      setEyebrowRaise(parsed.eyebrowRaise);
    }
    if (typeof parsed.browLidCoupling === 'number') {
      browLidCouplingRef.current = parsed.browLidCoupling;
      setBrowLidCoupling(parsed.browLidCoupling);
    }
    if (typeof parsed.avatarScale === 'number') {
      avatarScaleRef.current = parsed.avatarScale;
      setAvatarScale(parsed.avatarScale);
      setAvatarScaleInput(parsed.avatarScale.toFixed(2));
    }
    if (typeof parsed.avatarOffsetY === 'number') {
      avatarOffsetYRef.current = parsed.avatarOffsetY;
      setAvatarOffsetY(parsed.avatarOffsetY);
    }
    if (parsed.backdropMode) {
      backdropModeRef.current = parsed.backdropMode;
      setBackdropMode(parsed.backdropMode);
    }

    const cleanExpressive = parsed.mouthExpressiveConfig
      ? clampMouthExpressiveConfig(parsed.mouthExpressiveConfig)
      : undefined;
    if (cleanExpressive) {
      mouthExpressiveConfigRef.current = cleanExpressive;
      setMouthExpressiveConfig(cleanExpressive);
    }

    if (typeof parsed.autoExpression === 'boolean') {
      autoExpressionRef.current = parsed.autoExpression;
      setAutoExpression(parsed.autoExpression);
    }
    if (parsed.avatarExpression) {
      avatarExpressionRef.current = parsed.avatarExpression;
      setAvatarExpression(parsed.avatarExpression);
    }
    if (typeof parsed.avatarEmotionIntensity === 'number') {
      avatarEmotionIntensityRef.current = parsed.avatarEmotionIntensity;
      setAvatarEmotionIntensity(parsed.avatarEmotionIntensity);
    }
    if (typeof parsed.emotionTransitionMs === 'number') {
      emotionTransitionMsRef.current = parsed.emotionTransitionMs;
      setEmotionTransitionMs(parsed.emotionTransitionMs);
    }
    if (parsed.emotionOcularMap) {
      const cleanMap = sanitizeEmotionOcularMap(parsed.emotionOcularMap);
      setCustomEmotionOcularMap(cleanMap);
      setEmotionOcularMap(cleanMap);
    }
    if (parsed.vfxMode) {
      vfxModeRef.current = parsed.vfxMode;
      setVfxMode(parsed.vfxMode);
    }

    if (parsed.defaultLanguage) {
      defaultLanguageRef.current = parsed.defaultLanguage;
      setDefaultLanguage(parsed.defaultLanguage);
    }
    if (parsed.ttsVoice) setTtsVoice(parsed.ttsVoice);
    if (parsed.ttsStyle) setTtsStyle(parsed.ttsStyle);
    if (typeof parsed.browserPitch === 'number') setBrowserPitch(parsed.browserPitch);
    if (typeof parsed.browserRate === 'number') setBrowserRate(parsed.browserRate);
    if (parsed.voiceTimbre) {
      setVoiceTimbre(parsed.voiceTimbre);
      try {
        localStorage.setItem('voxframe-voice-timbre', JSON.stringify(parsed.voiceTimbre));
      } catch {
        // Ignore storage errors
      }
    }

    if (typeof parsed.heartbeatEnabled === 'boolean') {
      heartbeatEnabledRef.current = parsed.heartbeatEnabled;
      setHeartbeatEnabled(parsed.heartbeatEnabled);
    }
    if (typeof parsed.heartbeatBpm === 'number') {
      heartbeatBpmRef.current = parsed.heartbeatBpm;
      setHeartbeatBpm(parsed.heartbeatBpm);
    }
    if (typeof parsed.gesturesEnabled === 'boolean') {
      gesturesEnabledRef.current = parsed.gesturesEnabled;
      setGesturesEnabled(parsed.gesturesEnabled);
    }
    if (typeof parsed.gestureIntensity === 'number') {
      gestureIntensityRef.current = parsed.gestureIntensity;
      setGestureIntensity(parsed.gestureIntensity);
    }
    if (typeof parsed.bodyMotionEnabled === 'boolean') {
      bodyMotionEnabledRef.current = parsed.bodyMotionEnabled;
      setBodyMotionEnabled(parsed.bodyMotionEnabled);
    }
    if (parsed.bodyMotionMode) {
      bodyMotionModeRef.current = parsed.bodyMotionMode;
      setBodyMotionMode(parsed.bodyMotionMode);
    }
    if (typeof parsed.bodyMotionIntensity === 'number') {
      bodyMotionIntensityRef.current = parsed.bodyMotionIntensity;
      setBodyMotionIntensity(parsed.bodyMotionIntensity);
    }
    if (typeof parsed.subtitlesEnabled === 'boolean') {
      subtitlesEnabledRef.current = parsed.subtitlesEnabled;
      setSubtitlesEnabled(parsed.subtitlesEnabled);
    }
    if (parsed.subtitleStyle) {
      subtitleStyleRef.current = parsed.subtitleStyle;
      setSubtitleStyle(parsed.subtitleStyle);
    }

    const nextBodyRig = parsed.bodyRig ?? buildDefaultBodyRigFromFace(importedLm);
    bodyRigRef.current = nextBodyRig;
    bodySegCacheRef.current = null;
    setBodyRig(nextBodyRig);

    const nextAnimations =
      parsed.animations && parsed.animations.length > 0
        ? parsed.animations
        : buildCharacterDefaultAnimations(nextSubjectType, nextSpecies, nextMouthStyle);
    characterAnimationsRef.current = nextAnimations;
    setCharacterAnimations(nextAnimations);
    const nextActiveAnim = parsed.activeAnimationId ?? null;
    activeAnimationIdRef.current = nextActiveAnim;
    setActiveAnimationId(nextActiveAnim);

    const shouldSave = options?.saveToLocalList ?? true;
    if (shouldSave) {
      const importedName =
        options?.customName?.trim() ||
        parsed.name ||
        `${nextSpecies} Avatar`;
      handleSaveAnchorConfig(importedName, {
        subjectType: nextSubjectType,
        speciesOrLabel: nextSpecies,
        mouthStyle: nextMouthStyle,
        landmarks: importedLm,
        sensitivity: parsed.sensitivity,
        smoothing: parsed.smoothing,
        mouthResponse: parsed.mouthResponse,
        mouthDamping: parsed.mouthDamping,
        teethBalance: parsed.teethBalance,
        teethGap: parsed.teethGap,
        dentalConfig: nextDental,
        mouthExpressiveConfig: cleanExpressive,
        mouthPerspective: getMouthPerspectiveConfig(importedLm),
        visualLeadFrames: parsed.visualLeadFrames,
        eyebrowRaise: parsed.eyebrowRaise,
        browLidCoupling: parsed.browLidCoupling,
        emotionOcularMap: parsed.emotionOcularMap,
        emotionTransitionMs: parsed.emotionTransitionMs,
        autoExpression: parsed.autoExpression,
        avatarExpression: parsed.avatarExpression,
        avatarEmotionIntensity: parsed.avatarEmotionIntensity,
        vfxMode: parsed.vfxMode,
        defaultLanguage: parsed.defaultLanguage,
        ttsVoice: parsed.ttsVoice,
        ttsStyle: parsed.ttsStyle,
        browserPitch: parsed.browserPitch,
        browserRate: parsed.browserRate,
        voiceTimbre: parsed.voiceTimbre,
        heartbeatEnabled: parsed.heartbeatEnabled,
        heartbeatBpm: parsed.heartbeatBpm,
        gesturesEnabled: parsed.gesturesEnabled,
        gestureIntensity: parsed.gestureIntensity,
        bodyMotionEnabled: parsed.bodyMotionEnabled,
        bodyMotionMode: parsed.bodyMotionMode,
        bodyMotionIntensity: parsed.bodyMotionIntensity,
        subtitlesEnabled: parsed.subtitlesEnabled,
        subtitleStyle: parsed.subtitleStyle,
        bodyRig: nextBodyRig,
        animations: nextAnimations,
        activeAnimationId: nextActiveAnim,
        avatarScale: parsed.avatarScale,
        avatarOffsetY: parsed.avatarOffsetY,
        backdropMode: parsed.backdropMode,
      });
    } else {
      const msg = `Applied avatar.json (${res.appliedGroups.join(', ')})`;
      setAnchorSaveNotice(msg);
      window.setTimeout(() => {
        setAnchorSaveNotice((curr) => (curr === msg ? null : curr));
      }, 2400);
    }
  };

  const handleDownloadCroppedSquareImage = () => {
    const prepared = bufferRef.current;
    if (!prepared) return;
    const url = prepared.buffer.toDataURL('image/png');
    const a = document.createElement('a');
    a.href = url;
    a.download = `${(portraitSaveName || analysis.speciesOrLabel || 'avatar').replace(/[^a-zA-Z0-9_-]+/g, '_')}-1x1-crop.png`;
    a.click();
  };

  const buildCurrentLipSyncShapePayload = useCallback((): LipSyncShapeJson => {
    return buildLipSyncShapeJson({
      name:
        (typeof anchorConfigName === 'string' && anchorConfigName.trim()) ||
        `${analysis.speciesOrLabel || 'Avatar'} LipSync Shape`,
      presetId: selectedPresetId,
      mouthStyle: analysis.mouthStyle,
      landmarks,
      sensitivity,
      verticalSensitivity,
      horizontalSensitivity,
      smoothing,
      mouthResponse,
      mouthDamping,
      visualLeadFrames,
      teethBalance,
      teethGap,
      dentalConfig,
      mouthExpressiveConfig,
    });
  }, [
    anchorConfigName,
    analysis.speciesOrLabel,
    analysis.mouthStyle,
    selectedPresetId,
    landmarks,
    sensitivity,
    verticalSensitivity,
    horizontalSensitivity,
    smoothing,
    mouthResponse,
    mouthDamping,
    visualLeadFrames,
    teethBalance,
    teethGap,
    dentalConfig,
    mouthExpressiveConfig,
  ]);

  const handleDownloadLipSyncShapeJson = useCallback(() => {
    const payload = buildCurrentLipSyncShapePayload();
    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = LIPSYNC_SHAPE_FILENAME;
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    saveCachedLipSyncShape(payload);
    const notice = `已导出并保存 ${LIPSYNC_SHAPE_FILENAME}`;
    setAnchorSaveNotice(notice);
    window.setTimeout(() => setAnchorSaveNotice((c) => (c === notice ? null : c)), 2400);
  }, [buildCurrentLipSyncShapePayload]);

  const applyParsedLipSyncShape = useCallback(
    (res: Extract<ParseLipSyncShapeResult, { ok: true }>) => {
      const shape = res.shape;
      if (shape.mouthStyle && shape.mouthStyle !== analysis.mouthStyle) {
        handleChangeMouthStyle(shape.mouthStyle);
      }
      if (shape.mouthLandmarks) {
        setLandmarks((prev) => {
          const updated = applyMouthLandmarkSubset(prev, shape.mouthLandmarks!);
          landmarksRef.current = updated;
          standbyOcularVersionRef.current += 1;
          return updated;
        });
      }
      if (shape.mouthPerspective) {
        setLandmarks((prev) => {
          const updated = { ...prev, mouthPerspective: shape.mouthPerspective };
          landmarksRef.current = updated;
          return updated;
        });
      }
      if (shape.throatConfig) {
        setLandmarks((prev) => {
          const updated = { ...prev, throatConfig: shape.throatConfig };
          landmarksRef.current = updated;
          return updated;
        });
      }
      if (shape.lipSync) {
        const ls = shape.lipSync;
        if (typeof ls.sensitivity === 'number') {
          sensitivityRef.current = ls.sensitivity;
          setSensitivity(ls.sensitivity);
          setSensitivityInput(ls.sensitivity.toFixed(2));
        }
        if (typeof ls.verticalSensitivity === 'number') {
          verticalSensitivityRef.current = ls.verticalSensitivity;
          setVerticalSensitivity(ls.verticalSensitivity);
          setVerticalSensitivityInput(ls.verticalSensitivity.toFixed(2));
        }
        if (typeof ls.horizontalSensitivity === 'number') {
          horizontalSensitivityRef.current = ls.horizontalSensitivity;
          setHorizontalSensitivity(ls.horizontalSensitivity);
          setHorizontalSensitivityInput(ls.horizontalSensitivity.toFixed(2));
        }
        if (typeof ls.smoothing === 'number') {
          smoothingRef.current = ls.smoothing;
          setSmoothing(ls.smoothing);
        }
        if (typeof ls.mouthResponse === 'number') {
          mouthResponseRef.current = ls.mouthResponse;
          setMouthResponse(ls.mouthResponse);
        }
        if (typeof ls.mouthDamping === 'number') {
          mouthDampingRef.current = ls.mouthDamping;
          setMouthDamping(ls.mouthDamping);
        }
        if (typeof ls.visualLeadFrames === 'number') {
          visualLeadFramesRef.current = ls.visualLeadFrames;
          setVisualLeadFrames(ls.visualLeadFrames);
          setVisualLeadInput(ls.visualLeadFrames.toFixed(2));
        }
        if (typeof ls.teethBalance === 'number') {
          teethBalanceRef.current = ls.teethBalance;
          setTeethBalance(ls.teethBalance);
        }
        if (typeof ls.teethGap === 'number') {
          teethGapRef.current = ls.teethGap;
          setTeethGap(ls.teethGap);
        }
      }
      if (shape.dentalConfig) {
        dentalConfigRef.current = shape.dentalConfig;
        oralDebugVersionRef.current += 1;
        setDentalConfig(shape.dentalConfig);
      }
      if (shape.mouthExpressiveConfig) {
        mouthExpressiveConfigRef.current = shape.mouthExpressiveConfig;
        oralDebugVersionRef.current += 1;
        setMouthExpressiveConfig(shape.mouthExpressiveConfig);
      }
      saveCachedLipSyncShape(buildCurrentLipSyncShapePayload());
      const notice = `已应用 ${LIPSYNC_SHAPE_FILENAME}（${res.appliedGroups.join('、')}）`;
      setAnchorSaveNotice(notice);
      window.setTimeout(() => setAnchorSaveNotice((c) => (c === notice ? null : c)), 2600);
    },
    [analysis.mouthStyle, handleChangeMouthStyle, buildCurrentLipSyncShapePayload]
  );

  const handleResetLipSyncShapeToDefault = useCallback(() => {
    const defaultMouth = clampMouthExpressiveConfig({});
    const defaultDental = createDefaultDentalConfig(analysis.mouthStyle);
    mouthExpressiveConfigRef.current = defaultMouth;
    dentalConfigRef.current = defaultDental;
    oralDebugVersionRef.current += 1;
    standbyOcularVersionRef.current += 1;
    setMouthExpressiveConfig(defaultMouth);
    setDentalConfig(defaultDental);
    setLandmarks((prev) => {
      if (!prev.upperLipExtra && !prev.lowerLipExtra) return prev;
      const { upperLipExtra: _u, lowerLipExtra: _l, ...rest } = prev;
      landmarksRef.current = rest;
      return rest;
    });
    setAnchorSaveNotice('已将口型与齿列重置为标准预设');
    window.setTimeout(() => setAnchorSaveNotice((c) => (c?.includes('重置') ? null : c)), 2200);
  }, [analysis.mouthStyle]);

  // Debounced auto-save of current lipsyn_shape configuration to local storage
  useEffect(() => {
    const timer = window.setTimeout(() => {
      try {
        const payload = buildCurrentLipSyncShapePayload();
        saveCachedLipSyncShape(payload);
      } catch {
        // Ignore storage errors
      }
    }, 450);
    return () => window.clearTimeout(timer);
  }, [
    buildCurrentLipSyncShapePayload,
    mouthExpressiveConfig,
    dentalConfig,
    sensitivity,
    verticalSensitivity,
    horizontalSensitivity,
    smoothing,
    mouthResponse,
    mouthDamping,
    visualLeadFrames,
    teethBalance,
    teethGap,
    analysis.mouthStyle,
    landmarks,
  ]);

  const handleImportAnchorJson = async (file: File) => {
    try {
      const text = await file.text();
      if (isProbablyLipSyncShapeJson(text)) {
        const parsed = parseLipSyncShapeJson(text, {
          portraitGeometry,
          fallbackMouthStyle: analysis.mouthStyle,
        });
        if (!parsed.ok) {
          setAnalyzeError(parsed.error || 'Invalid lipsyn_shape.json file format.');
          return;
        }
        applyParsedLipSyncShape(parsed);
        return;
      }
      const parsed = parseAvatarProfileJson(text, { portraitGeometry });
      if (!parsed.ok) {
        // If avatar parse failed, check if it was actually a lipsyn_shape file without explicit schema
        const fallbackShape = parseLipSyncShapeJson(text, {
          portraitGeometry,
          fallbackMouthStyle: analysis.mouthStyle,
        });
        if (fallbackShape.ok && fallbackShape.appliedGroups.length > 0) {
          applyParsedLipSyncShape(fallbackShape);
          return;
        }
        setAnalyzeError(parsed.error || 'Invalid configuration file format.');
        return;
      }
      applyParsedAvatarProfile(parsed, {
        saveToLocalList: true,
        customName: parsed.profile.name || file.name.replace(/\.json$/i, '') || 'Imported Avatar',
      });
    } catch {
      setAnalyzeError('Could not read configuration file.');
    }
  };

  const handleReanalyzeCurrent = async () => {
    const prepared = bufferRef.current;
    if (!prepared) return;
    await analyzeSquarePortraitCanvas(prepared.buffer);
  };

  const applyEmotionOcularJsonText = (rawText: string, mode: 'merge' | 'replace' = 'replace') => {
    setEmotionJsonError(null);
    setEmotionJsonNotice(null);
    const parsed = parseEmotionOcularImportJson(rawText);
    if (!parsed.ok) {
      setEmotionJsonError(parsed.error || 'Failed to parse emotion mapping JSON.');
      return;
    }
    const nextTransition =
      typeof parsed.transitionMs === 'number' ? parsed.transitionMs : emotionTransitionMs;
    if (typeof parsed.transitionMs === 'number') {
      setEmotionTransitionMs(parsed.transitionMs);
    }
    setEmotionOcularMap((prev) => {
      const nextMap: EmotionOcularConfigMap =
        mode === 'replace' ? { ...parsed.map } : { ...prev, ...parsed.map };
      setCustomEmotionOcularMap(nextMap);
      standbyOcularVersionRef.current += 1;
      setEmotionJsonText(serializeEmotionOcularConfigJson(nextMap, nextTransition, true));
      return nextMap;
    });
    if (previewEmotionMappingOnStage) {
      const firstKey = Object.keys(parsed.map)[0] as AvatarExpression | undefined;
      if (firstKey) {
        setConfigEmotionId(firstKey);
        setAutoExpression(false);
        setAvatarExpression(firstKey);
        avatarExpressionRef.current = firstKey;
      }
    }
    const warnSuffix =
      parsed.warnings.length > 0 ? ` (${parsed.warnings.slice(0, 2).join('; ')})` : '';
    setEmotionJsonNotice(
      `Applied ${parsed.count} emotion mapping${parsed.count === 1 ? '' : 's'} (${mode})${warnSuffix}.`
    );
  };

  const handleEmotionOcularJsonFile = async (file: File) => {
    try {
      const text = await file.text();
      setEmotionJsonText(text);
      setShowEmotionJsonAiPanel(true);
      applyEmotionOcularJsonText(text, 'replace');
    } catch {
      setEmotionJsonError('Could not read the selected JSON file.');
    }
  };

  const handleExportEmotionOcularJson = () => {
    const payload = serializeEmotionOcularConfigJson(emotionOcularMap, emotionTransitionMs, true);
    const blob = new Blob([payload], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'voxframe-emotion-ocular-mapping.json';
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const handleGenerateEmotionOcularWithAi = async () => {
    const trimmedRule = emotionAiRule.trim();
    const trimmedContext = emotionAiContext.trim();
    if (!trimmedRule && !trimmedContext) {
      setEmotionJsonError(
        'Please supply a rule or character/scene context so AI can define the mappings.'
      );
      return;
    }
    setEmotionJsonError(null);
    setEmotionJsonNotice(null);
    setEmotionAiSummary(null);
    setIsGeneratingEmotionJson(true);
    try {
      const res = await fetch('/api/generate-emotion-ocular-json', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          rule: trimmedRule,
          context: trimmedContext,
          scope: emotionAiScope,
          subjectLabel: analysis.speciesOrLabel,
          currentMap: emotionOcularMap,
        }),
      });
      const data = (await res.json()) as {
        summary?: string;
        transitionMs?: number;
        emotionOcularMap?: EmotionOcularConfigMap;
        error?: string;
      };
      if (!res.ok) {
        setEmotionJsonError(data.error || 'AI generation failed.');
        return;
      }
      const nextTransition =
        typeof data.transitionMs === 'number'
          ? Math.max(0, Math.min(1000, Math.round(data.transitionMs)))
          : emotionTransitionMs;
      const sanitized = sanitizeEmotionOcularMap(data.emotionOcularMap);
      const count = Object.keys(sanitized).length;
      if (count === 0) {
        setEmotionJsonError('AI response did not contain valid emotion parameters.');
        return;
      }
      setEmotionTransitionMs(nextTransition);
      setEmotionOcularMap((prev) => {
        const nextMap: EmotionOcularConfigMap = { ...prev, ...sanitized };
        setCustomEmotionOcularMap(nextMap);
        standbyOcularVersionRef.current += 1;
        setEmotionJsonText(serializeEmotionOcularConfigJson(nextMap, nextTransition, true));
        return nextMap;
      });
      setEmotionAiSummary(data.summary || `Generated ${count} emotion definitions.`);
      setEmotionJsonNotice(`AI generated & applied ${count} emotion mappings.`);
      if (previewEmotionMappingOnStage) {
        const previewTarget: AvatarExpression = sanitized[configEmotionId]
          ? configEmotionId
          : ((Object.keys(sanitized)[0] as AvatarExpression | undefined) ?? 'neutral');
        setConfigEmotionId(previewTarget);
        setAutoExpression(false);
        setAvatarExpression(previewTarget);
        avatarExpressionRef.current = previewTarget;
      }
    } catch (err) {
      setEmotionJsonError(
        err instanceof Error ? err.message : 'Network error while generating emotion JSON.'
      );
    } finally {
      setIsGeneratingEmotionJson(false);
    }
  };

  const handleCopyPromptRules = async () => {
    const promptText = buildEmotionOcularPromptRules({
      scope: emotionAiScope,
      context: emotionAiContext,
      rule: emotionAiRule,
      subjectLabel: analysis.speciesOrLabel,
      subjectType: analysis.subjectType,
      mouthStyle: analysis.mouthStyle,
      mouthPerspective: landmarks.mouthPerspective ?? null,
      currentMap: emotionOcularMap,
      transitionMs: emotionTransitionMs,
    });
    setEmotionJsonError(null);
    let ok = false;
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      try {
        await navigator.clipboard.writeText(promptText);
        ok = true;
      } catch {
        ok = false;
      }
    }
    if (!ok) {
      try {
        const ta = document.createElement('textarea');
        ta.value = promptText;
        ta.style.position = 'fixed';
        ta.style.left = '-9999px';
        ta.style.top = '-9999px';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.focus();
        ta.select();
        ok = document.execCommand('copy');
        document.body.removeChild(ta);
      } catch {
        ok = false;
      }
    }
    if (ok) {
      setCopiedRules(true);
      setEmotionJsonNotice(
        'Copied eye control prompt rules to clipboard! You can paste this directly into ChatGPT, Claude, DeepSeek, or any LLM.'
      );
      window.setTimeout(() => setCopiedRules(false), 2400);
    } else {
      setShowPromptPreview(true);
      setEmotionJsonNotice('Select and copy the rule prompt text from the preview box below.');
    }
  };

  // Play an AudioBuffer through Speakers + Recorder with sample-accurate viseme & subtitle timeline
  const playAudioBufferWithLipSync = async (
    audioBuffer: AudioBuffer,
    scriptText?: string,
    expressionFallback: AvatarExpression = 'neutral',
    precomputedSubtitles?: SubtitleSchedule | null
  ) => {
    stopSpeechSynthesis();
    const { ctx, timbreInput } = await ensureAudioGraph();
    if (activeBufferSourceRef.current) {
      try {
        activeBufferSourceRef.current.stop();
      } catch {
        // Ignore already stopped
      }
    }

    let timeline = buildAudioTimeline(audioBuffer, 120);
    let gestureSchedule: GestureSchedule | undefined;
    let expressionSchedule: ExpressionSchedule | undefined;
    let subtitleSchedule: SubtitleSchedule | undefined =
      precomputedSubtitles || undefined;
    if (scriptText && scriptText.trim()) {
      const spokenClean = stripEmotionTags(scriptText) || scriptText;
      timeline = applyPhonemesToAudioTimeline(timeline, spokenClean);
      gestureSchedule = buildGestureSchedule(spokenClean);
      expressionSchedule = buildExpressionSchedule(scriptText, expressionFallback);
      if (!subtitleSchedule) {
        subtitleSchedule = buildSubtitleScheduleFromText(
          spokenClean,
          audioBuffer.duration,
          timeline
        );
      }
      if (autoExpressionRef.current && expressionSchedule.cues.length > 0) {
        const initExpr = expressionSchedule.cues[0].expression;
        avatarExpressionRef.current = initExpr;
        setAvatarExpression(initExpr);
      }
    }
    if (subtitleSchedule && latestAudioSourceRef.current) {
      latestAudioSourceRef.current.subtitleSchedule = subtitleSchedule;
    }
    const startCushion = 0;
    const startTime = ctx.currentTime + startCushion;
    const ctxLatency =
      (ctx as AudioContext & { outputLatency?: number }).outputLatency ||
      ctx.baseLatency ||
      0.015;
    const speakerLatencyMs = Math.round(Math.min(180, Math.max(0, ctxLatency * 1000)));

    const playbackSpeed = speechPlaybackSpeedRef.current;
    const source = ctx.createBufferSource();
    source.buffer = audioBuffer;
    source.playbackRate.value = playbackSpeed;
    source.loop = loopAudioRef.current;
    source.connect(timbreInput);
    activeBufferSourceRef.current = source;
    const currentTimeline = {
      timeline,
      startTime,
      anchorAudioTime: startTime,
      anchorTimelineTime: 0,
      playbackSpeed,
      gestureSchedule,
      expressionSchedule,
      subtitleSchedule,
      wasLooped: loopAudioRef.current,
    };
    playbackTimelineRef.current = currentTimeline;

    isLiveRef.current = true;
    setIsLive(true);
    setIsPlayingGeneratedAudio(true);

    source.onended = () => {
      if (activeBufferSourceRef.current === source) {
        activeBufferSourceRef.current = null;
        window.setTimeout(() => {
          if (playbackTimelineRef.current === currentTimeline) {
            playbackTimelineRef.current = null;
            setIsPlayingGeneratedAudio(false);
            if (!loopAudioRef.current) {
              subtitleClearTimerRef.current = window.setTimeout(() => {
                activeSubtitleRef.current = '';
                setActiveSubtitle('');
              }, 1800);
            }
          }
        }, speakerLatencyMs);
      }
    };
    source.start(startTime);
    return timeline;
  };

  // Fallback local Web Speech Synthesis driven by phoneme-word schedule & charIndex boundaries
  const speakWithBrowserFallback = (
    text: string,
    expressionFallback: AvatarExpression = 'neutral'
  ): boolean => {
    const clean = text.trim();
    const spokenClean = stripEmotionTags(clean) || clean;
    if (!clean) return false;
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
      return false;
    }

    if (activeBufferSourceRef.current) {
      try {
        activeBufferSourceRef.current.stop();
      } catch {
        // Ignore already stopped
      }
      activeBufferSourceRef.current = null;
    }
    playbackTimelineRef.current = null;

    if (browserLoopTimerRef.current !== null) {
      window.clearTimeout(browserLoopTimerRef.current);
      browserLoopTimerRef.current = null;
    }
    speechLoopAllowedRef.current = false;
    window.speechSynthesis.cancel();
    speechLoopAllowedRef.current = true;
    const schedule = buildSpeechVisemeSchedule(spokenClean);
    speechGestureScheduleRef.current = buildGestureSchedule(spokenClean);
    speechSubtitleScheduleRef.current = buildSubtitleScheduleFromText(
      spokenClean,
      schedule.totalDurationSec
    );
    const exprSchedule = buildExpressionSchedule(clean, expressionFallback);
    speechExpressionScheduleRef.current = exprSchedule;
    if (autoExpressionRef.current && exprSchedule.cues.length > 0) {
      const initExpr = exprSchedule.cues[0].expression;
      avatarExpressionRef.current = initExpr;
      setAvatarExpression(initExpr);
    }
    const utterance = new SpeechSynthesisUtterance(spokenClean);
    utterance.lang =
      defaultLanguage === 'auto'
        ? /[\u4e00-\u9fff]/.test(spokenClean)
          ? 'zh-CN'
          : 'en-US'
        : defaultLanguage;
    const effBrowserRate = Math.max(0.25, Math.min(2.0, browserRate * speechPlaybackSpeedRef.current));
    utterance.rate = effBrowserRate;
    const timbrePitchRatio = Math.pow(2, voiceTimbreRef.current.pitchSemitones / 12);
    utterance.pitch = Math.max(0.3, Math.min(2.0, browserPitch * timbrePitchRatio));

    if (selectedBrowserVoiceUri && browserVoices.length > 0) {
      const v = browserVoices.find((bv) => bv.voiceURI === selectedBrowserVoiceUri);
      if (v) utterance.voice = v;
    }

    const now = performance.now();
    speechSynthRef.current = {
      active: true,
      startMs: now,
      lastBoundaryMs: now,
      hasReceivedBoundary: false,
      currentWordIdx: 0,
      wordStartMs: now,
      observedSpeedScale: Math.max(0.22, Math.min(1.85, effBrowserRate)),
      schedule,
    };

    isLiveRef.current = true;
    setIsLive(true);
    setIsPlayingGeneratedAudio(true);

    utterance.onstart = () => {
      const t0 = performance.now();
      speechSynthRef.current.startMs = t0;
      speechSynthRef.current.wordStartMs = t0;
      speechSynthRef.current.lastBoundaryMs = t0;
    };

    utterance.onboundary = (event: SpeechSynthesisEvent) => {
      const tNow = performance.now();
      const wasFirstBoundary = !speechSynthRef.current.hasReceivedBoundary;
      speechSynthRef.current.lastBoundaryMs = tNow;
      speechSynthRef.current.hasReceivedBoundary = true;

      const words = schedule.words;
      if (typeof event.charIndex === 'number' && words.length > 0) {
        let matchedIdx = speechSynthRef.current.currentWordIdx;
        for (let i = 0; i < words.length; i++) {
          if (event.charIndex < words[i].charEnd) {
            matchedIdx = i;
            break;
          }
          if (i === words.length - 1) matchedIdx = i;
        }
        if (
          matchedIdx !== speechSynthRef.current.currentWordIdx ||
          wasFirstBoundary
        ) {
          speechSynthRef.current.currentWordIdx = matchedIdx;
          speechSynthRef.current.wordStartMs = tNow;
        }

        const elapsedSec = (tNow - speechSynthRef.current.startMs) / 1000;
        const expectedSec = words[matchedIdx].startSec;
        if (matchedIdx > 0 && elapsedSec > 0.22 && expectedSec > 0.22) {
          const measuredScale = Math.max(
            0.22,
            Math.min(1.85, expectedSec / elapsedSec)
          );
          speechSynthRef.current.observedSpeedScale =
            speechSynthRef.current.observedSpeedScale * 0.5 + measuredScale * 0.5;
        }
      } else {
        speechSynthRef.current.currentWordIdx = Math.min(
          Math.max(0, words.length - 1),
          speechSynthRef.current.currentWordIdx + 1
        );
        speechSynthRef.current.wordStartMs = tNow;
      }
    };

    utterance.onend = () => {
      speechSynthRef.current.active = false;
      if (loopAudioRef.current && speechLoopAllowedRef.current && isLiveRef.current) {
        browserLoopTimerRef.current = window.setTimeout(() => {
          if (loopAudioRef.current && speechLoopAllowedRef.current && isLiveRef.current) {
            speakWithBrowserFallback(clean);
          } else {
            setIsPlayingGeneratedAudio(false);
          }
        }, 120);
      } else {
        setIsPlayingGeneratedAudio(false);
        subtitleClearTimerRef.current = window.setTimeout(() => {
          activeSubtitleRef.current = '';
          setActiveSubtitle('');
        }, 1800);
      }
    };
    utterance.onerror = () => {
      speechSynthRef.current.active = false;
      speechLoopAllowedRef.current = false;
      setIsPlayingGeneratedAudio(false);
    };

    window.speechSynthesis.speak(utterance);
    return true;
  };

  // Shared text-to-avatar voice driver (Gemini TTS with client cache & browser fallback)
  const speakTextWithAvatar = async (
    text: string,
    options?: {
      browserOnly?: boolean;
      label?: string;
      expressionFallback?: AvatarExpression;
      onNotice?: (msg: string | null) => void;
    }
  ) => {
    const cleanText = text.trim();
    const spokenCleanText = stripEmotionTags(cleanText) || cleanText;
    if (!cleanText) return;
    const setNotice = options?.onNotice ?? setTtsError;
    const label = options?.label ?? 'AI Script Voice';
    const expressionFallback = options?.expressionFallback ?? 'neutral';
    setNotice(null);

    if (subtitleClearTimerRef.current !== null) {
      window.clearTimeout(subtitleClearTimerRef.current);
      subtitleClearTimerRef.current = null;
    }
    const initialSub = formatLiveSubtitleWindow(spokenCleanText);
    activeSubtitleRef.current = initialSub;
    setActiveSubtitle(initialSub);

    if (options?.browserOnly) {
      const ok = speakWithBrowserFallback(cleanText, expressionFallback);
      if (!ok) {
        setNotice('Browser speech synthesis is unavailable in this browser.');
      }
      return;
    }

    if (voiceProviderRef.current === 'elevenlabs' && !useElevenLabsVoice()) {
      const startedFallback = speakWithBrowserFallback(cleanText, expressionFallback);
      setNotice(
        startedFallback
          ? 'ElevenLabs 尚未配置完整（缺 API Key 或音色），已用浏览器语音兜底；请在声音设置补全，或切回 Gemini。'
          : 'ElevenLabs 尚未配置完整（缺 API Key 或音色），请在声音设置补全，或切回 Gemini。'
      );
      return;
    }

    if (useElevenLabsVoice()) {
      const settings = elevenLabsSettingsRef.current;
      const elevenCacheKey =
        `elevenlabs|${settings.voiceId}|${settings.modelId}|` +
        `${settings.stability}|${settings.similarityBoost}|${settings.style}|${spokenCleanText}`;
      const cachedEleven = ttsClientCacheRef.current.get(elevenCacheKey);
      if (cachedEleven) {
        latestAudioSourceRef.current = {
          base64: arrayBufferToBase64(encodeAudioBufferToWav(cachedEleven)),
          mimeType: 'audio/wav',
          scriptText: cleanText,
          label,
        };
        setHasExportableAudio(true);
        await playAudioBufferWithLipSync(cachedEleven, cleanText, expressionFallback);
        return;
      }
      try {
        const data = await synthesizeElevenLabs(settings, spokenCleanText);
        latestAudioSourceRef.current = {
          base64: data.audioBase64,
          mimeType: data.mimeType,
          scriptText: cleanText,
          label,
        };
        setHasExportableAudio(true);
        const binary = atob(data.audioBase64);
        const bytes = new Uint8Array(binary.length);
        for (let i = 0; i < binary.length; i++) {
          bytes[i] = binary.charCodeAt(i);
        }
        const { ctx } = await ensureAudioGraph();
        const decoded = await ctx.decodeAudioData(bytes.buffer.slice(0));
        if (ttsClientCacheRef.current.size >= 12) {
          const oldestKey = ttsClientCacheRef.current.keys().next().value;
          if (oldestKey) ttsClientCacheRef.current.delete(oldestKey);
        }
        ttsClientCacheRef.current.set(elevenCacheKey, decoded);
        await playAudioBufferWithLipSync(decoded, cleanText, expressionFallback);
      } catch (err) {
        const message =
          err instanceof Error ? err.message : 'ElevenLabs 合成失败。';
        const startedFallback = speakWithBrowserFallback(cleanText, expressionFallback);
        setNotice(
          startedFallback
            ? `${message} 已用浏览器语音兜底播放；也可在声音设置切回 Gemini。`
            : `${message} 可在声音设置切回 Gemini。`
        );
      }
      return;
    }

    const cacheKey = `${defaultLanguage}|${ttsVoice}|${ttsStyle.trim()}|${spokenCleanText}`;
    const cachedBuffer = ttsClientCacheRef.current.get(cacheKey);
    if (cachedBuffer) {
      const wavBuf = encodeAudioBufferToWav(cachedBuffer);
      latestAudioSourceRef.current = {
        base64: arrayBufferToBase64(wavBuf),
        mimeType: 'audio/wav',
        scriptText: cleanText,
        label,
      };
      setHasExportableAudio(true);
      await playAudioBufferWithLipSync(cachedBuffer, cleanText, expressionFallback);
      return;
    }

    const res = await fetch('/api/tts', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        text: spokenCleanText,
        voiceName: ttsVoice,
        style: ttsStyle,
        lang: defaultLanguage,
      }),
    });
    const data = await res.json();

    if (res.status === 429 || data.quotaExceeded) {
      const startedFallback = speakWithBrowserFallback(cleanText, expressionFallback);
      setNotice(
        startedFallback
          ? `${data.error || 'Free-tier quota reached for Gemini TTS. Select a billing-enabled API key in Settings > Secrets to increase your quota.'} Playing with local browser voice fallback.`
          : data.error ||
              'Free-tier quota reached for Gemini TTS. Select a billing-enabled API key in Settings > Secrets to increase your quota.'
      );
      return;
    }

    if (!res.ok) {
      throw new Error(data.error || 'Failed to synthesize voice.');
    }

    latestAudioSourceRef.current = {
      base64: data.audioBase64,
      mimeType: data.mimeType || 'audio/wav',
      scriptText: cleanText,
      label,
    };
    setHasExportableAudio(true);

    const binary = atob(data.audioBase64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }

    const { ctx } = await ensureAudioGraph();
    const decoded = await ctx.decodeAudioData(bytes.buffer.slice(0));
    if (ttsClientCacheRef.current.size >= 12) {
      const oldestKey = ttsClientCacheRef.current.keys().next().value;
      if (oldestKey) ttsClientCacheRef.current.delete(oldestKey);
    }
    ttsClientCacheRef.current.set(cacheKey, decoded);
    await playAudioBufferWithLipSync(decoded, cleanText, expressionFallback);
  };

  // Generate Gemini TTS speech and drive lip-sync (with local cache & browser fallback on 429 quota)
  const handleSpeakTts = async () => {
    const cleanText = ttsText.trim();
    if (!cleanText) return;
    setIsGeneratingTts(true);
    setTtsError(null);
    try {
      await speakTextWithAvatar(cleanText, {
        label: 'AI Script Voice',
        onNotice: setTtsError,
      });
    } catch (err: unknown) {
      setTtsError(
        err instanceof Error ? err.message : 'Unable to generate speech.'
      );
    } finally {
      setIsGeneratingTts(false);
    }
  };

  // ElevenLabs settings "试听": synthesize a sample and drive lip-sync.
  // Throws on failure so the settings UI can show the exact error.
  const handleTestElevenLabsVoice = async () => {
    const settings = elevenLabsSettingsRef.current;
    if (!isElevenLabsReady(settings)) {
      throw new Error('请先填写 ElevenLabs API Key 并选择音色。');
    }
    const sample =
      defaultLanguage.startsWith('zh') || defaultLanguage.startsWith('cmn')
        ? '你好，我是你的数字人，很高兴认识你。'
        : 'Hello, I am your digital avatar. Nice to meet you.';
    const data = await synthesizeElevenLabs(settings, sample);
    const binary = atob(data.audioBase64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    const { ctx } = await ensureAudioGraph();
    const decoded = await ctx.decodeAudioData(bytes.buffer.slice(0));
    await playAudioBufferWithLipSync(decoded, sample, 'happy');
  };

  // Multi-turn Type-to-Talk conversation with avatar (text -> Gemini reply -> spoken lip-sync)
  const handleSendChatMessage = async (overrideText?: string) => {
    const cleanText = (overrideText ?? chatInput).trim();
    if (!cleanText || isChatThinking) return;

    stopGeneratedAudioPlayback();
    setChatError(null);
    if (!overrideText) {
      setChatInput('');
    }

    const userMsg: AvatarChatMessage = {
      id: `u-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      role: 'user',
      text: cleanText,
      timestamp: Date.now(),
    };
    const priorHistory = chatMessages.slice(-12).map((m) => ({
      role: m.role,
      text: m.text,
    }));
    setChatMessages((prev) => [...prev, userMsg]);
    setIsChatThinking(true);
    isLiveRef.current = true;
    setIsLive(true);

    try {
      const cameraFrameBase64 = cameraActiveRef.current
        ? captureCameraFrameBase64()
        : null;
      const res = await fetch('/api/avatar-chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: cleanText,
          history: priorHistory,
          persona: analysis.speciesOrLabel || 'Portrait Avatar',
          style: ttsStyle,
          lang: defaultLanguage,
          webSearch: webSearchEnabled,
          ...(cameraFrameBase64
            ? { cameraFrameBase64, cameraMimeType: 'image/jpeg' }
            : {}),
        }),
      });
      const data = (await res.json()) as {
        reply?: string;
        expression?: AvatarExpression;
        sources?: SearchSource[];
        searchQueries?: string[];
        error?: string;
      };

      if (!res.ok || !data.reply) {
        throw new Error(data.error || 'Avatar could not generate a reply.');
      }

      const replyExpr = data.expression || 'neutral';
      if (autoExpressionRef.current) {
        avatarExpressionRef.current = replyExpr;
        setAvatarExpression(replyExpr);
      }

      const avatarMsg: AvatarChatMessage = {
        id: `a-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        role: 'avatar',
        text: data.reply,
        expression: replyExpr,
        sources: Array.isArray(data.sources) ? data.sources : [],
        searchQueries: Array.isArray(data.searchQueries) ? data.searchQueries : [],
        timestamp: Date.now(),
      };
      setChatMessages((prev) => [...prev, avatarMsg]);

      window.requestAnimationFrame(() => {
        if (chatScrollRef.current) {
          chatScrollRef.current.scrollTop = chatScrollRef.current.scrollHeight;
        }
      });

      await speakTextWithAvatar(data.reply, {
        browserOnly: chatVoiceMode === 'browser',
        label: 'Type-to-Talk Reply',
        expressionFallback: replyExpr,
        onNotice: setChatError,
      });
    } catch (err: unknown) {
      setChatError(
        err instanceof Error ? err.message : 'Unable to send message to avatar.'
      );
    } finally {
      setIsChatThinking(false);
    }
  };

  // Auto-transcribe uploaded speech audio into timed subtitle cues via Gemini 3.5 Transcribe
  const transcribeAudioForSubtitles = async (
    base64: string,
    mimeType: string,
    durationSec: number,
    cacheKey: string,
    timeline?: PrecomputedAudioTimeline
  ): Promise<SubtitleSchedule | null> => {
    const cached = audioSubtitleCacheRef.current.get(cacheKey);
    if (cached) {
      setUploadedSubtitleSchedule(cached);
      setSubtitleGenError(null);
      if (playbackTimelineRef.current) {
        playbackTimelineRef.current.subtitleSchedule = cached;
      }
      if (latestAudioSourceRef.current) {
        latestAudioSourceRef.current.subtitleSchedule = cached;
      }
      return cached;
    }

    setIsTranscribingSubtitles(true);
    setSubtitleGenError(null);
    try {
      const res = await fetch('/api/transcribe-subtitles', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          audioBase64: base64,
          mimeType,
          durationSec,
          lang: defaultLanguageRef.current,
        }),
      });
      const data = (await res.json()) as {
        cues?: SubtitleCue[];
        fullText?: string;
        error?: string;
      };
      if (!res.ok) {
        throw new Error(data.error || 'Failed to transcribe audio for subtitles.');
      }

      let schedule: SubtitleSchedule | null = null;
      if (Array.isArray(data.cues) && data.cues.length > 0) {
        schedule = buildSubtitleScheduleFromCues(data.cues, durationSec);
      } else if (data.fullText && data.fullText.trim()) {
        schedule = buildSubtitleScheduleFromText(
          data.fullText.trim(),
          durationSec,
          timeline
        );
      }

      if (schedule && schedule.cues.length > 0) {
        audioSubtitleCacheRef.current.set(cacheKey, schedule);
        setUploadedSubtitleSchedule(schedule);
        if (playbackTimelineRef.current) {
          playbackTimelineRef.current.subtitleSchedule = schedule;
        }
        if (latestAudioSourceRef.current) {
          latestAudioSourceRef.current.subtitleSchedule = schedule;
          latestAudioSourceRef.current.scriptText = schedule.sourceText;
        }
      } else {
        setUploadedSubtitleSchedule(null);
      }
      return schedule;
    } catch (err: unknown) {
      setSubtitleGenError(
        err instanceof Error ? err.message : 'Unable to generate audio captions.'
      );
      return null;
    } finally {
      setIsTranscribingSubtitles(false);
    }
  };

  // Upload & play custom audio file for lip-sync + auto-subtitles
  const handleAudioFileUpload = async (file: File) => {
    setAudioFileName(file.name);
    if (audioFileUrl) {
      URL.revokeObjectURL(audioFileUrl);
    }
    const url = URL.createObjectURL(file);
    setAudioFileUrl(url);
    const arrayBuffer = await file.arrayBuffer();
    const rawCopy = arrayBuffer.slice(0);
    const base64 = arrayBufferToBase64(rawCopy);
    const mime = file.type || 'audio/mpeg';
    const cacheKey = `${file.name}|${rawCopy.byteLength}`;
    const cachedSub = audioSubtitleCacheRef.current.get(cacheKey) ?? null;

    setUploadedSubtitleSchedule(cachedSub);
    setSubtitleGenError(null);
    latestAudioSourceRef.current = {
      base64,
      mimeType: mime,
      scriptText: cachedSub?.sourceText,
      subtitleSchedule: cachedSub ?? undefined,
      label: file.name,
    };
    setHasExportableAudio(true);

    const { ctx } = await ensureAudioGraph();
    const decoded = await ctx.decodeAudioData(arrayBuffer);
    const timeline = await playAudioBufferWithLipSync(
      decoded,
      undefined,
      'neutral',
      cachedSub
    );

    if (!cachedSub) {
      void transcribeAudioForSubtitles(
        base64,
        mime,
        decoded.duration,
        cacheKey,
        timeline
      );
    }
  };

  const handlePlayUploadedAudio = async () => {
    if (!audioFileUrl) return;
    const res = await fetch(audioFileUrl);
    const buf = await res.arrayBuffer();
    const rawCopy = buf.slice(0);
    const base64 = arrayBufferToBase64(rawCopy);
    const cacheKey = `${audioFileName || 'Audio Track'}|${rawCopy.byteLength}`;
    const existingSub =
      uploadedSubtitleSchedule ?? audioSubtitleCacheRef.current.get(cacheKey) ?? null;

    latestAudioSourceRef.current = {
      base64,
      mimeType: 'audio/mpeg',
      scriptText: existingSub?.sourceText,
      subtitleSchedule: existingSub ?? undefined,
      label: audioFileName || 'Audio Track',
    };
    setHasExportableAudio(true);

    const { ctx } = await ensureAudioGraph();
    const decoded = await ctx.decodeAudioData(buf);
    await playAudioBufferWithLipSync(decoded, undefined, 'neutral', existingSub);
  };

  const handleApplyEditedUploadedSubtitles = (editedText: string) => {
    const src = latestAudioSourceRef.current;
    const dur =
      uploadedSubtitleSchedule?.durationSec ||
      playbackTimelineRef.current?.timeline.duration ||
      5;
    const schedule = buildSubtitleScheduleFromText(
      editedText,
      dur,
      playbackTimelineRef.current?.timeline
    );
    setUploadedSubtitleSchedule(schedule);
    if (src) {
      src.subtitleSchedule = schedule;
      src.scriptText = schedule.sourceText;
    }
    if (playbackTimelineRef.current) {
      playbackTimelineRef.current.subtitleSchedule = schedule;
    }
  };

  const handleDownloadUploadedSrt = () => {
    const schedule =
      uploadedSubtitleSchedule ||
      latestAudioSourceRef.current?.subtitleSchedule ||
      playbackTimelineRef.current?.subtitleSchedule;
    if (!schedule || schedule.cues.length === 0) return;
    const srt = buildSrtFromSchedule(schedule);
    const blob = new Blob([srt], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${(audioFileName || 'voxframe-captions').replace(/\.[^.]+$/, '')}.srt`;
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const computeMouthRoiNorm = () => {
    const l = landmarksRef.current;
    const minX = Math.max(0, (l.mouthLeft.x - 45) / 1000);
    const maxX = Math.min(1, (l.mouthRight.x + 45) / 1000);
    const minY = Math.max(0, (l.upperLip.y - 30) / 1000);
    const maxY = Math.min(1, (l.lowerLip.y + 45) / 1000);
    return {
      x: minX,
      y: minY,
      w: Math.max(0.14, maxX - minX),
      h: Math.max(0.1, maxY - minY),
    };
  };

  // Deterministic 25fps CFR + 16kHz Mono + Frame-Aligned Overlapping Segment Export + Sync Check
  const handleExportSynced25fpsMp4 = async () => {
    const prepared = bufferRef.current;
    if (!prepared) {
      setSyncExportError('Portrait buffer is not ready yet.');
      return;
    }

    let audioSrc = latestAudioSourceRef.current;
    if (!audioSrc && audioMode === 'tts' && ttsText.trim()) {
      await handleSpeakTts();
      audioSrc = latestAudioSourceRef.current;
    }

    if (!audioSrc) {
      setSyncExportError(
        'Please upload an audio file or generate AI Script voice first before exporting 25fps synced MP4.'
      );
      return;
    }

    setIsSyncExporting(true);
    setSyncExportError(null);
    setSyncExportProgress('Converting audio to 16kHz mono WAV...');

    try {
      let exportAudioBase64 = audioSrc.base64;
      let exportAudioMime = audioSrc.mimeType;

      if (!isNeutralTimbre(voiceTimbreRef.current)) {
        setSyncExportProgress('Applying voice timbre & EQ effects...');
        const { ctx } = await ensureAudioGraph();
        const rawBuf = base64ToArrayBuffer(audioSrc.base64);
        const decoded = await ctx.decodeAudioData(rawBuf.slice(0));
        const processed = await applyTimbreToAudioBuffer(
          decoded,
          voiceTimbreRef.current
        );
        const wavBuf = encodeAudioBufferToWav(processed);
        exportAudioBase64 = arrayBufferToBase64(wavBuf);
        exportAudioMime = 'audio/wav';
      }

      const prepRes = await fetch('/api/sync-export/prepare-audio', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          audioBase64: exportAudioBase64,
          mimeType: exportAudioMime,
        }),
      });
      const prepData = await prepRes.json();
      if (!prepRes.ok) {
        throw new Error(prepData.error || 'Failed to prepare 16kHz mono audio.');
      }

      const {
        jobId,
        audio16kWavBase64,
        sampleRate,
        durationSec,
        targetFrames,
      } = prepData as {
        jobId: string;
        audio16kWavBase64: string;
        sampleRate: number;
        durationSec: number;
        targetFrames: number;
      };

      const wavBuf = base64ToArrayBuffer(audio16kWavBase64);
      const parsed = parsePcm16Wav(wavBuf);

      setSyncExportProgress(
        `Planning ${targetFrames} frames @ ${EXPORT_FPS}fps (round(${durationSec.toFixed(2)}s × 25))...`
      );

      const exportSpokenText = audioSrc.scriptText?.trim()
        ? stripEmotionTags(audioSrc.scriptText) || audioSrc.scriptText
        : undefined;
      const { segments, frames: visemeFrames } = computeSegmentedVisemeTrack({
        pcm16k: parsed.samples,
        sampleRate: parsed.sampleRate || sampleRate,
        durationSec,
        totalFrames: targetFrames,
        fps: EXPORT_FPS,
        visualLeadFrames: visualLeadFramesRef.current,
        sensitivity: sensitivityRef.current,
        verticalSensitivity: verticalSensitivityRef.current,
        horizontalSensitivity: horizontalSensitivityRef.current,
        smoothing: smoothingRef.current,
        scriptText: exportSpokenText,
        segmentFrames,
        overlapFrames,
      });

      const offCanvas = document.createElement('canvas');
      offCanvas.width = CANVAS_SIZE;
      offCanvas.height = CANVAS_SIZE;
      const offCtx = offCanvas.getContext('2d');
      if (!offCtx) {
        throw new Error('Could not initialize offscreen 2D canvas for export.');
      }

      const exportExpressionSchedule =
        autoExpressionRef.current && audioSrc.scriptText?.trim()
          ? buildExpressionSchedule(audioSrc.scriptText)
          : null;
      const exportSubtitleSchedule =
        subtitlesEnabledRef.current
          ? audioSrc.subtitleSchedule ||
            (exportSpokenText
              ? buildSubtitleScheduleFromText(exportSpokenText, durationSec)
              : null)
          : null;
      let lastExportVocalSec = 0;
      let lastExportExprChangeSec = -10;
      let exportAutoExpr: AvatarExpression = 'neutral';
      const exportOcularSmoother = new OcularSmoother();
      const exportOcularScratch = createEmptyOcularFrameState();
      const exportGestureSchedule =
        gesturesEnabledRef.current && exportSpokenText
          ? buildGestureSchedule(exportSpokenText)
          : null;
      const exportSmoothGesture: GesturePoseState = {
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
      };

      for (const seg of segments) {
        setSyncExportProgress(
          `Rendering segment ${seg.segmentIndex + 1}/${segments.length} (frames ${seg.coreStart}..${seg.coreEnd - 1}, window ${seg.winStart}..${seg.winEnd - 1})...`
        );
        const framesBase64: string[] = [];
        for (let k = seg.coreStart; k < seg.coreEnd; k++) {
          const v = visemeFrames[k];
          const frameTimeSec = k / EXPORT_FPS;
          const progress01 = k / Math.max(1, targetFrames);
          if (v.openness >= 0.06 || v.volumeDb >= -44) {
            lastExportVocalSec = frameTimeSec;
          }
          if (!exportExpressionSchedule && autoExpressionRef.current) {
            const candidate = inferAcousticExpression({
              openness: v.openness,
              volumeDb: v.volumeDb,
              peakHz: v.peakHz,
              speechRate: v.speechRate,
              silenceDurationSec: Math.max(0, frameTimeSec - lastExportVocalSec),
            });
            const holdSec = candidate === 'neutral' ? 0.22 : 0.48;
            if (
              candidate !== exportAutoExpr &&
              frameTimeSec - lastExportExprChangeSec > holdSec
            ) {
              exportAutoExpr = candidate;
              lastExportExprChangeSec = frameTimeSec;
            }
          }
          const frameExpression = exportExpressionSchedule
            ? sampleExpressionFromSchedule(exportExpressionSchedule, progress01)
            : autoExpressionRef.current
              ? exportAutoExpr
              : avatarExpressionRef.current;
          const hb = heartbeatEnabledRef.current
            ? computeHeartbeatState(
                frameTimeSec,
                heartbeatBpmRef.current,
                v.openness
              )
            : null;

          let frameGesture: GesturePoseState | null = null;
          if (gesturesEnabledRef.current) {
            const targetG = manualGestureOverrideRef.current
              ? sampleLiveGesturePose(
                  v.openness,
                  v.spread,
                  v.roundness,
                  v.peakHz,
                  frameTimeSec,
                  gestureIntensityRef.current,
                  manualGestureOverrideRef.current
                )
              : exportGestureSchedule
                ? sampleGesturePoseFromSchedule(
                    exportGestureSchedule,
                    progress01,
                    v.openness,
                    frameTimeSec,
                    gestureIntensityRef.current
                  )
                : sampleLiveGesturePose(
                    v.openness,
                    v.spread,
                    v.roundness,
                    v.peakHz,
                    frameTimeSec,
                    gestureIntensityRef.current
                  );
            exportSmoothGesture.intent = targetG.intent;
            exportSmoothGesture.label = targetG.label;
            exportSmoothGesture.leanX += (targetG.leanX - exportSmoothGesture.leanX) * 0.34;
            exportSmoothGesture.leanY += (targetG.leanY - exportSmoothGesture.leanY) * 0.34;
            exportSmoothGesture.tiltRad += (targetG.tiltRad - exportSmoothGesture.tiltRad) * 0.34;
            exportSmoothGesture.poseScale +=
              (targetG.poseScale - exportSmoothGesture.poseScale) * 0.34;
            exportSmoothGesture.leftShoulderLift +=
              (targetG.leftShoulderLift - exportSmoothGesture.leftShoulderLift) * 0.34;
            exportSmoothGesture.rightShoulderLift +=
              (targetG.rightShoulderLift - exportSmoothGesture.rightShoulderLift) * 0.34;
            exportSmoothGesture.leftArmAngle +=
              (targetG.leftArmAngle - exportSmoothGesture.leftArmAngle) * 0.34;
            exportSmoothGesture.rightArmAngle +=
              (targetG.rightArmAngle - exportSmoothGesture.rightArmAngle) * 0.34;
            exportSmoothGesture.handWavePhase +=
              (targetG.handWavePhase - exportSmoothGesture.handWavePhase) * 0.58;
            exportSmoothGesture.browLift +=
              (targetG.browLift - exportSmoothGesture.browLift) * 0.34;
            const eLw = targetG.leftWristDelta ?? { x: 0, y: 0 };
            const eRw = targetG.rightWristDelta ?? { x: 0, y: 0 };
            const curELw = exportSmoothGesture.leftWristDelta ?? { x: 0, y: 0 };
            const curERw = exportSmoothGesture.rightWristDelta ?? { x: 0, y: 0 };
            exportSmoothGesture.leftWristDelta = {
              x: curELw.x + (eLw.x - curELw.x) * 0.34,
              y: curELw.y + (eLw.y - curELw.y) * 0.34,
            };
            exportSmoothGesture.rightWristDelta = {
              x: curERw.x + (eRw.x - curERw.x) * 0.34,
              y: curERw.y + (eRw.y - curERw.y) * 0.34,
            };
            exportSmoothGesture.leftHandPose = targetG.leftHandPose;
            exportSmoothGesture.rightHandPose = targetG.rightHandPose;
            exportSmoothGesture.leftFingerCurls = targetG.leftFingerCurls;
            exportSmoothGesture.rightFingerCurls = targetG.rightFingerCurls;
            exportSmoothGesture.leftHandInFront = targetG.leftHandInFront;
            exportSmoothGesture.rightHandInFront = targetG.rightHandInFront;
            exportSmoothGesture.countDigit = targetG.countDigit;
            frameGesture = { ...exportSmoothGesture };
          }

          const subLine = exportSubtitleSchedule
            ? sampleSubtitleAt(exportSubtitleSchedule, frameTimeSec)
            : '';

          const exportPauseMs = Math.max(0, (frameTimeSec - lastExportVocalSec) * 1000);
          const frameOcular = exportOcularSmoother.update(
            computeOcularTargetsInto(
              {
                timeSec: frameTimeSec,
                expression: frameExpression,
                gesture: frameGesture,
                openness: v.openness,
                spread: v.spread,
                roundness: v.roundness,
                volumeDb: v.volumeDb,
                peakHz: v.peakHz,
                f0Hz: v.f0Hz ?? 0,
                speechRate: v.speechRate,
                spokenText: subLine,
                pauseMs: exportPauseMs,
                isLive: true,
                eyebrowRaise: eyebrowRaiseRef.current,
                browLidCoupling: browLidCouplingRef.current,
                browSensitivity:
                  landmarksRef.current.eyebrowConfig?.deformationSensitivity ?? 1.0,
                speechProsodyMotion:
                  Boolean(landmarksRef.current.eyebrowConfig?.speechProsodyMotion),
                eyeMotionConfig: landmarksRef.current.eyeMotionConfig,
              },
              exportOcularScratch
            ),
            60 / EXPORT_FPS,
            false,
            emotionTransitionMsRef.current
          );

          renderLipSyncFrame({
            ctx: offCtx,
            sourceCanvas: prepared.buffer,
            sourcePixels: prepared.pixels,
            width: CANVAS_SIZE,
            height: CANVAS_SIZE,
            landmarks: landmarksRef.current,
            mouthStyle: mouthStyleRef.current,
            openness: v.openness,
            spread: v.spread,
            roundness: v.roundness,
            tongueLift: v.tongueLift,
            tongueCurl: v.tongueCurl,
            tongueBlade: v.tongueBlade,
            tongueProtrusion: v.tongueProtrusion,
            lipPress: v.lipPress,
            labiodental: v.labiodental,
            speechRate: v.speechRate,
            peakHz: v.peakHz,
            timeSec: frameTimeSec,
            isLive: true,
            eyelidColorLeft: prepared.eyelidColorLeft,
            eyelidColorRight: prepared.eyelidColorRight,
            skinLuminance: prepared.skinLuminance,
            heartbeat: hb,
            heartbeatIntensity: heartbeatEnabledRef.current ? 1 : 0,
            gesture: frameGesture,
            armRig: prepared.armRig,
            expression: frameExpression,
            ocular: frameOcular,
            eyebrowRaise: eyebrowRaiseRef.current,
            browLidCoupling: browLidCouplingRef.current,
            avatarScale: avatarScaleRef.current,
            avatarOffsetY: avatarOffsetYRef.current,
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
            externalMotionDrive: externalDriveFrameRef.current,
            evaluatedAnimation: evaluatedAnimationRef.current,
            showBodySkeletonOverlay: showBodySkeletonRef.current,
            isPrecomputedTimeline: true,
            editingAnchors: false,
            bodyMotion: bodyMotionEnabledRef.current
              ? {
                  enabled: true,
                  mode: bodyMotionModeRef.current,
                  intensity: bodyMotionIntensityRef.current,
                }
              : null,
            customBgImage: customBgImgRef.current,
            isolateSubjectCutout: isolateSubjectCutoutRef.current,
          });
          if (subtitlesEnabledRef.current && subLine) {
            drawCanvasSubtitles(
              offCtx,
              CANVAS_SIZE,
              CANVAS_SIZE,
              subLine,
              subtitleStyleRef.current,
              34
            );
          }
          framesBase64.push(offCanvas.toDataURL('image/jpeg', 0.9));
        }

        const segRes = await fetch('/api/sync-export/segment', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            jobId,
            coreStart: seg.coreStart,
            coreEnd: seg.coreEnd,
            framesBase64,
          }),
        });
        const segData = await segRes.json();
        if (!segRes.ok) {
          throw new Error(segData.error || `Failed uploading segment ${seg.segmentIndex + 1}.`);
        }

        await new Promise((resolve) => setTimeout(resolve, 0));
      }

      setSyncExportProgress(
        `Muxing ${targetFrames} frames @ 25fps CFR (offset ${audioOffsetSec >= 0 ? '+' : ''}${audioOffsetSec.toFixed(2)}s) & running Sync check...`
      );

      const finRes = await fetch('/api/sync-export/finalize', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          jobId,
          targetFrames,
          audioOffsetSec,
          mouthRoi: computeMouthRoiNorm(),
        }),
      });
      const finData = await finRes.json();
      if (!finRes.ok) {
        throw new Error(finData.error || 'Failed to finalize 25fps MP4.');
      }

      setSyncExportResult({
        jobId,
        videoUrl: finData.videoUrl,
        durationSec,
        totalFrames: targetFrames,
        segmentCount: segments.length,
        syncReport: finData.syncReport,
      });
    } catch (err: unknown) {
      setSyncExportError(
        err instanceof Error ? err.message : 'Deterministic 25fps export failed.'
      );
    } finally {
      setIsSyncExporting(false);
      setSyncExportProgress(null);
    }
  };

  // Re-mux an already-rendered 25fps frame sequence with a new audioOffsetSec without re-rendering
  const handleReMuxWithOffset = async () => {
    if (!syncExportResult) return;
    setIsSyncExporting(true);
    setSyncExportError(null);
    setSyncExportProgress(
      `Re-muxing 25fps CFR MP4 with audio offset ${audioOffsetSec >= 0 ? '+' : ''}${audioOffsetSec.toFixed(2)}s...`
    );
    try {
      const res = await fetch('/api/sync-export/finalize', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          jobId: syncExportResult.jobId,
          targetFrames: syncExportResult.totalFrames,
          audioOffsetSec,
          mouthRoi: computeMouthRoiNorm(),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Failed to re-mux video with offset.');
      }
      setSyncExportResult((prev) =>
        prev
          ? {
              ...prev,
              videoUrl: data.videoUrl,
              syncReport: data.syncReport,
            }
          : null
      );
    } catch (err: unknown) {
      setSyncExportError(
        err instanceof Error ? err.message : 'Re-mux failed.'
      );
    } finally {
      setIsSyncExporting(false);
      setSyncExportProgress(null);
    }
  };

  // Re-run Sync Check on the current exported MP4
  const handleRunSyncCheck = async () => {
    if (!syncExportResult) return;
    setIsCheckingSync(true);
    setSyncExportError(null);
    try {
      const res = await fetch('/api/sync-export/check-sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ jobId: syncExportResult.jobId }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Sync check failed.');
      }
      setSyncExportResult((prev) =>
        prev ? { ...prev, syncReport: data.syncReport } : null
      );
    } catch (err: unknown) {
      setSyncExportError(
        err instanceof Error ? err.message : 'Sync check failed.'
      );
    } finally {
      setIsCheckingSync(false);
    }
  };

  // Record canvas + audio stream and automatically convert to universal H.264/AAC MP4
  const startRecording = async () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    setVideoShareNotice(null);
    const { ctx, recordDest } = await ensureAudioGraph();
    if (ctx.state === 'suspended') {
      await ctx.resume();
    }
    if (!isLiveRef.current) {
      await handleToggleLiveVideo();
    } else if (
      audioModeRef.current === 'microphone' &&
      (!micStreamRef.current ||
        !micStreamRef.current.getAudioTracks().some((t) => t.readyState === 'live'))
    ) {
      await startMicrophone();
    }

    const canvasStream = canvas.captureStream(30);
    const combined = new MediaStream([
      ...canvasStream.getVideoTracks(),
      ...recordDest.stream.getAudioTracks(),
    ]);

    const mimeCandidates = [
      'video/webm;codecs=vp9,opus',
      'video/webm;codecs=vp8,opus',
      'video/webm',
      'video/mp4',
    ];
    const mimeType =
      mimeCandidates.find((m) => MediaRecorder.isTypeSupported(m)) || '';

    recordedChunksRef.current = [];
    const recorder = new MediaRecorder(
      combined,
      mimeType
        ? { mimeType, videoBitsPerSecond: 5000000, audioBitsPerSecond: 128000 }
        : { videoBitsPerSecond: 5000000, audioBitsPerSecond: 128000 }
    );

    recorder.ondataavailable = (e) => {
      if (e.data && e.data.size > 0) {
        recordedChunksRef.current.push(e.data);
      }
    };

    recorder.onstop = async () => {
      const rawType = mimeType || 'video/webm';
      const rawBlob = new Blob(recordedChunksRef.current, { type: rawType });
      setIsRecording(false);
      setIsConvertingRecording(true);
      setVideoShareNotice(null);

      try {
        const res = await fetch('/api/convert-recording-mp4', {
          method: 'POST',
          headers: { 'Content-Type': rawBlob.type || 'video/webm' },
          body: rawBlob,
        });
        if (!res.ok) {
          throw new Error('MP4 transcode failed');
        }
        const mp4Blob = await res.blob();
        const mp4Url = URL.createObjectURL(mp4Blob);
        setRecordedClipUrl((prev) => {
          if (prev) URL.revokeObjectURL(prev);
          return mp4Url;
        });
        setRecordedClipMime('video/mp4');
        setRecordedClipExt('mp4');
      } catch {
        const fallbackUrl = URL.createObjectURL(rawBlob);
        setRecordedClipUrl((prev) => {
          if (prev) URL.revokeObjectURL(prev);
          return fallbackUrl;
        });
        const isNativeMp4 = rawType.includes('mp4');
        setRecordedClipMime(isNativeMp4 ? 'video/mp4' : 'video/webm');
        setRecordedClipExt(isNativeMp4 ? 'mp4' : 'webm');
        setVideoShareNotice('MP4 转码暂不可用，已保存原始录制文件');
      } finally {
        setIsConvertingRecording(false);
      }
    };

    mediaRecorderRef.current = recorder;
    setRecordingSec(0);
    setIsRecording(true);
    recorder.start(250);
  };

  const stopRecording = () => {
    if (
      mediaRecorderRef.current &&
      mediaRecorderRef.current.state !== 'inactive'
    ) {
      mediaRecorderRef.current.stop();
    }
    setIsRecording(false);
  };

  const handleShareVideo = async (
    url: string,
    filename: string,
    mimeType = 'video/mp4'
  ) => {
    setVideoShareNotice(null);
    try {
      const res = await fetch(url);
      const blob = await res.blob();
      const fileType = blob.type && blob.type !== 'application/octet-stream' ? blob.type : mimeType;
      const file = new File([blob], filename, { type: fileType });
      if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
        const canShareFiles =
          typeof navigator.canShare === 'function'
            ? navigator.canShare({ files: [file] })
            : true;
        if (canShareFiles) {
          try {
            await navigator.share({
              title: 'VoxFrame Avatar Video',
              files: [file],
            });
            setVideoShareNotice('已打开系统分享面板');
            return;
          } catch (shareErr) {
            if (shareErr instanceof DOMException && shareErr.name === 'AbortError') {
              return;
            }
            // Fall back to direct MP4 save below
          }
        }
      }
      await handleDownloadFile(url, filename);
      setVideoShareNotice('已下载视频文件，可直接发送给好友或转发');
    } catch {
      await handleDownloadFile(url, filename);
      setVideoShareNotice('已下载视频文件，可直接转发');
    }
  };

  const cleanupPipStream = useCallback(() => {
    const pipWin = pipWindowRef.current;
    if (pipMirrorRafRef.current !== null) {
      try {
        pipWin?.cancelAnimationFrame?.(pipMirrorRafRef.current);
      } catch {
        // ignore
      }
      try {
        window.cancelAnimationFrame(pipMirrorRafRef.current);
      } catch {
        // ignore
      }
      pipMirrorRafRef.current = null;
    }
    if (pipWin && !pipWin.closed) {
      try {
        pipWin.close();
      } catch {
        // ignore
      }
    }
    pipWindowRef.current = null;
    pipMirrorCanvasRef.current = null;
    pipMirrorCtxRef.current = null;

    if (pipStreamRef.current) {
      pipStreamRef.current.getTracks().forEach((t) => t.stop());
      pipStreamRef.current = null;
    }
    pipVideoTrackRef.current = null;
    if (pipVideoRef.current) {
      pipVideoRef.current.srcObject = null;
    }
  }, []);

  // Picture-in-Picture pop-out: prefer Document PiP mirrored canvas, with 60fps Video PiP + silent Audio keepalive & iOS Safari fallback
  const handleTogglePip = async () => {
    const videoEl = pipVideoRef.current;
    const canvas = canvasRef.current;
    if (!videoEl || !canvas) return;

    type SafariPipVideo = HTMLVideoElement & {
      webkitPresentationMode?: 'inline' | 'picture-in-picture' | 'fullscreen';
      webkitSupportsPresentationMode?: (mode: 'inline' | 'picture-in-picture' | 'fullscreen') => boolean;
      webkitSetPresentationMode?: (mode: 'inline' | 'picture-in-picture' | 'fullscreen') => void;
    };
    const safariVideoEl = videoEl as SafariPipVideo;

    if (pipWindowRef.current && !pipWindowRef.current.closed) {
      cleanupPipStream();
      isPipActiveRef.current = false;
      setIsPipActive(false);
      syncBackgroundLoopRef.current?.();
      return;
    }

    if (document.pictureInPictureElement) {
      await document.exitPictureInPicture();
      cleanupPipStream();
      isPipActiveRef.current = false;
      setIsPipActive(false);
      syncBackgroundLoopRef.current?.();
      return;
    }

    if (safariVideoEl.webkitPresentationMode === 'picture-in-picture') {
      safariVideoEl.webkitSetPresentationMode?.('inline');
      cleanupPipStream();
      isPipActiveRef.current = false;
      setIsPipActive(false);
      syncBackgroundLoopRef.current?.();
      return;
    }

    const shouldStartLive = !isLiveRef.current;
    if (shouldStartLive) {
      isLiveRef.current = true;
      setIsLive(true);
    }

    try {
      cleanupPipStream();

      // Resume AudioContext synchronously inside tap gesture and start mic/Live Call without blocking PiP gesture token
      const { pipKeepaliveDest, recordDest } = await ensureAudioGraph();
      if (shouldStartLive) {
        if (audioModeRef.current === 'livecall') {
          if (liveCallStatusRef.current === 'idle') {
            void startLiveAudioCall();
          }
        } else if (audioModeRef.current === 'microphone') {
          void startMicrophone();
        }
      }

      const docPipApi = (
        window as unknown as {
          documentPictureInPicture?: {
            requestWindow: (opts?: { width?: number; height?: number }) => Promise<Window>;
          };
        }
      ).documentPictureInPicture;

      if (docPipApi && typeof docPipApi.requestWindow === 'function') {
        try {
          const pipWin = await docPipApi.requestWindow({ width: 420, height: 420 });
          const doc = pipWin.document;
          const pipBg = backdropModeRef.current === 'transparent' ? 'transparent' : '#020617';
          doc.title = 'VoxFrame Stage · Pop-Out';
          doc.documentElement.style.cssText = `margin:0;padding:0;width:100%;height:100%;background:${pipBg};`;
          doc.body.style.cssText =
            `margin:0;padding:0;width:100%;height:100%;overflow:hidden;background:${pipBg};display:flex;align-items:center;justify-content:center;`;
          const mirrorCanvas = doc.createElement('canvas');
          mirrorCanvas.width = CANVAS_SIZE;
          mirrorCanvas.height = CANVAS_SIZE;
          mirrorCanvas.style.cssText = 'width:100%;height:100%;object-fit:contain;display:block;';
          doc.body.appendChild(mirrorCanvas);

          const mirrorCtx = mirrorCanvas.getContext('2d');
          if (mirrorCtx) {
            mirrorCtx.drawImage(canvas, 0, 0, CANVAS_SIZE, CANVAS_SIZE);
          }

          pipWindowRef.current = pipWin;
          pipMirrorCanvasRef.current = mirrorCanvas;
          pipMirrorCtxRef.current = mirrorCtx;
          isPipActiveRef.current = true;
          setIsPipActive(true);
          syncBackgroundLoopRef.current?.();

          const drivePip = () => {
            if (!pipWindowRef.current || pipWindowRef.current.closed) return;
            forceTickRef.current?.(performance.now(), true);
            if (pipMirrorCtxRef.current && canvasRef.current) {
              pipMirrorCtxRef.current.clearRect(0, 0, CANVAS_SIZE, CANVAS_SIZE);
              pipMirrorCtxRef.current.drawImage(canvasRef.current, 0, 0, CANVAS_SIZE, CANVAS_SIZE);
            }
            pipMirrorRafRef.current = pipWin.requestAnimationFrame(drivePip);
          };
          pipMirrorRafRef.current = pipWin.requestAnimationFrame(drivePip);

          pipWin.addEventListener('pagehide', () => {
            pipWindowRef.current = null;
            pipMirrorCanvasRef.current = null;
            pipMirrorCtxRef.current = null;
            pipMirrorRafRef.current = null;
            isPipActiveRef.current = false;
            setIsPipActive(false);
            syncBackgroundLoopRef.current?.();
          });
          return;
        } catch {
          // Fall back to standard HTMLVideoElement Picture-in-Picture below
        }
      }

      const canvasStream = canvas.captureStream(60);
      const tracks: MediaStreamTrack[] = [...canvasStream.getVideoTracks()];
      const keepAudioTrack =
        pipKeepaliveDest?.stream?.getAudioTracks?.()[0] ??
        recordDest?.stream?.getAudioTracks?.()[0];
      if (keepAudioTrack) {
        tracks.push(keepAudioTrack.clone());
      }
      const stream = new MediaStream(tracks);
      const videoTrack =
        (stream.getVideoTracks()[0] as (MediaStreamTrack & { requestFrame?: () => void }) | undefined) ??
        null;
      if (videoTrack && 'contentHint' in videoTrack) {
        try {
          videoTrack.contentHint = 'motion';
        } catch {
          // Ignore if read-only on current browser
        }
      }
      pipStreamRef.current = stream;
      pipVideoTrackRef.current = videoTrack;

      videoEl.autoplay = true;
      // Non-muted at 0.01 volume with ultra-quiet -100dB keepalive track prevents mobile OS from suspending WebAudio/mic in PiP
      videoEl.muted = false;
      videoEl.volume = 0.01;
      videoEl.playsInline = true;
      videoEl.playbackRate = 1.0;
      videoEl.srcObject = stream;

      try {
        videoTrack?.requestFrame?.();
      } catch {
        // Ignore if unsupported
      }

      if (videoEl.readyState < 1) {
        await new Promise<void>((resolve) => {
          let settled = false;
          const finish = () => {
            if (settled) return;
            settled = true;
            videoEl.removeEventListener('loadedmetadata', finish);
            window.clearTimeout(timer);
            resolve();
          };
          const timer = window.setTimeout(finish, 400);
          videoEl.addEventListener('loadedmetadata', finish);
          try {
            videoTrack?.requestFrame?.();
          } catch {
            // Ignore
          }
        });
      }

      try {
        await videoEl.play();
      } catch {
        videoEl.muted = true;
        await videoEl.play();
      }

      if (typeof videoEl.requestPictureInPicture === 'function') {
        await videoEl.requestPictureInPicture();
        videoEl.onleavepictureinpicture = () => {
          cleanupPipStream();
          isPipActiveRef.current = false;
          setIsPipActive(false);
          syncBackgroundLoopRef.current?.();
        };
      } else if (safariVideoEl.webkitSupportsPresentationMode?.('picture-in-picture')) {
        safariVideoEl.webkitSetPresentationMode?.('picture-in-picture');
        const onSafariModeChange = () => {
          if (safariVideoEl.webkitPresentationMode !== 'picture-in-picture') {
            safariVideoEl.removeEventListener('webkitpresentationmodechanged', onSafariModeChange);
            cleanupPipStream();
            isPipActiveRef.current = false;
            setIsPipActive(false);
            syncBackgroundLoopRef.current?.();
          }
        };
        safariVideoEl.addEventListener('webkitpresentationmodechanged', onSafariModeChange);
      } else {
        throw new Error('Picture-in-Picture is not supported by this browser.');
      }

      isPipActiveRef.current = true;
      setIsPipActive(true);
      syncBackgroundLoopRef.current?.();
    } catch (err) {
      console.error('PiP error:', err);
      cleanupPipStream();
      isPipActiveRef.current = false;
      setIsPipActive(false);
      syncBackgroundLoopRef.current?.();
    }
  };

  // Clamp pan offset within zoomed image boundaries
  const clampPan = useCallback(
    (panX: number, panY: number, zoom: number) => {
      if (zoom <= 1) return { x: 0, y: 0 };
      const size = stageViewportRef.current?.clientWidth || 560;
      const maxPan = ((zoom - 1) * size) / 2;
      return {
        x: Math.max(-maxPan, Math.min(maxPan, panX)),
        y: Math.max(-maxPan, Math.min(maxPan, panY)),
      };
    },
    []
  );

  const applyStageTransformDom = useCallback((panX: number, panY: number, zoomVal: number, disableTransition = false) => {
    const el = stageInnerTransformRef.current;
    if (el) {
      if (disableTransition) {
        el.style.transition = 'none';
      }
      el.style.transform = `translate3d(${panX.toFixed(2)}px, ${panY.toFixed(2)}px, 0) scale(${zoomVal})`;
    }
    if (zoomPctBadgeRef.current) {
      zoomPctBadgeRef.current.textContent = `${Math.round(zoomVal * 100)}%`;
    }
  }, []);

  const updateAnchorZoom = useCallback(
    (nextZoom: number, focusPoint?: { x: number; y: number }) => {
      if (wheelCommitTimerRef.current) {
        window.clearTimeout(wheelCommitTimerRef.current);
        wheelCommitTimerRef.current = 0;
      }
      // Main image zoom range: shrink to 0.5x, enlarge to max 3x.
      const clampedZoom = Math.max(0.5, Math.min(3, Number(nextZoom.toFixed(2))));
      anchorZoomRef.current = clampedZoom;
      setAnchorZoom(clampedZoom);
      if (clampedZoom <= 1) {
        const zero = { x: 0, y: 0 };
        anchorPanRef.current = zero;
        setAnchorPan(zero);
        applyStageTransformDom(0, 0, clampedZoom);
        return;
      }
      const size = stageViewportRef.current?.clientWidth || 560;
      if (focusPoint) {
        const targetPanX = -clampedZoom * ((focusPoint.x - 500) / 1000) * size;
        const targetPanY = -clampedZoom * ((focusPoint.y - 500) / 1000) * size;
        const nextPan = clampPan(targetPanX, targetPanY, clampedZoom);
        anchorPanRef.current = nextPan;
        setAnchorPan(nextPan);
        applyStageTransformDom(nextPan.x, nextPan.y, clampedZoom);
      } else {
        setAnchorPan((prev) => {
          const nextPan = clampPan(prev.x, prev.y, clampedZoom);
          anchorPanRef.current = nextPan;
          applyStageTransformDom(nextPan.x, nextPan.y, clampedZoom);
          return nextPan;
        });
      }
    },
    [clampPan, applyStageTransformDom]
  );

  const zoomAtViewportClientPoint = useCallback(
    (nextZoom: number, clientX: number, clientY: number, deferReactCommit = false) => {
      const el = stageViewportRef.current;
      if (!el) {
        updateAnchorZoom(nextZoom);
        return;
      }
      const rect = el.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) {
        updateAnchorZoom(nextZoom);
        return;
      }
      const cx = clientX - (rect.left + rect.width / 2);
      const cy = clientY - (rect.top + rect.height / 2);
      const oldZoom = anchorZoomRef.current;
      const oldPan = anchorPanRef.current;
      const ox = (cx - oldPan.x) / oldZoom;
      const oy = (cy - oldPan.y) / oldZoom;
      const clampedZoom = Math.max(0.5, Math.min(3, Number(nextZoom.toFixed(2))));
      const nextPan =
        clampedZoom <= 1
          ? { x: 0, y: 0 }
          : clampPan(cx - clampedZoom * ox, cy - clampedZoom * oy, clampedZoom);
      anchorZoomRef.current = clampedZoom;
      anchorPanRef.current = nextPan;
      applyStageTransformDom(nextPan.x, nextPan.y, clampedZoom, deferReactCommit);
      if (deferReactCommit) {
        if (wheelCommitTimerRef.current) {
          window.clearTimeout(wheelCommitTimerRef.current);
        }
        wheelCommitTimerRef.current = window.setTimeout(() => {
          wheelCommitTimerRef.current = 0;
          if (stageInnerTransformRef.current) {
            stageInnerTransformRef.current.style.transition = '';
          }
          setAnchorZoom(anchorZoomRef.current);
          setAnchorPan(anchorPanRef.current);
        }, 90);
      } else {
        setAnchorZoom(clampedZoom);
        setAnchorPan(nextPan);
      }
    },
    [clampPan, updateAnchorZoom, applyStageTransformDom]
  );

  const handleBackdropDoubleClick = useCallback(
    (pt: { x: number; y: number }) => {
      if (!editingAnchors || placingEyeStep !== 'idle') return;
      if (anchorZoomRef.current >= 2.2) {
        updateAnchorZoom(1);
      } else {
        updateAnchorZoom(2.8, pt);
      }
    },
    [editingAnchors, placingEyeStep, updateAnchorZoom]
  );

  const handleFocusActiveTarget = useCallback((overrideTarget?: string | null) => {
    const target = overrideTarget !== undefined ? overrideTarget : selectedAnchorKey;
    if (anchorEditTarget === 'body' && (selectedBodyAnchorId || overrideTarget)) {
      const bId = overrideTarget || selectedBodyAnchorId;
      if (bId) {
        let pt: Point2D | undefined;
        if (bId === 'neck') pt = bodyRig.anchors.neck;
        else if (bId === 'chest') pt = bodyRig.anchors.chestCenter;
        else if (bId === 'pelvis') pt = bodyRig.anchors.pelvis;
        else if (bId === 'l-shoulder') pt = bodyRig.anchors.leftArm.shoulder;
        else if (bId === 'r-shoulder') pt = bodyRig.anchors.rightArm.shoulder;
        else if (bId === 'l-shoulder-top')
          pt =
            bodyRig.anchors.leftArm.upperArmEdge ??
            deriveDefaultUpperArmEdgePoint(
              bodyRig.anchors.leftArm,
              bodyRig.anchors.neck,
              bodyRig.anchors.chestCenter,
              bodyRig.anchors.rightArm.shoulder
            );
        else if (bId === 'r-shoulder-top')
          pt =
            bodyRig.anchors.rightArm.upperArmEdge ??
            deriveDefaultUpperArmEdgePoint(
              bodyRig.anchors.rightArm,
              bodyRig.anchors.neck,
              bodyRig.anchors.chestCenter,
              bodyRig.anchors.leftArm.shoulder
            );
        else if (bId === 'l-armpit') pt = bodyRig.anchors.leftArm.armpit ?? bodyRig.anchors.leftArm.shoulder;
        else if (bId === 'r-armpit') pt = bodyRig.anchors.rightArm.armpit ?? bodyRig.anchors.rightArm.shoulder;
        else if (bId === 'l-elbow') pt = bodyRig.anchors.leftArm.elbow;
        else if (bId === 'r-elbow') pt = bodyRig.anchors.rightArm.elbow;
        else if (bId === 'l-wrist') pt = bodyRig.anchors.leftArm.wrist;
        else if (bId === 'r-wrist') pt = bodyRig.anchors.rightArm.wrist;
        else if (bId === 'l-palm') pt = bodyRig.anchors.leftArm.palmCenter ?? bodyRig.anchors.leftArm.wrist;
        else if (bId === 'r-palm') pt = bodyRig.anchors.rightArm.palmCenter ?? bodyRig.anchors.rightArm.wrist;
        else if (bId === 'ik-left') pt = bodyRig.ikTargets?.leftWrist ?? bodyRig.anchors.leftArm.wrist;
        else if (bId === 'ik-right') pt = bodyRig.ikTargets?.rightWrist ?? bodyRig.anchors.rightArm.wrist;
        else if (bId === 'l-hip') pt = bodyRig.anchors.leftLeg?.hip;
        else if (bId === 'r-hip') pt = bodyRig.anchors.rightLeg?.hip;
        else if (bId === 'l-knee') pt = bodyRig.anchors.leftLeg?.knee;
        else if (bId === 'r-knee') pt = bodyRig.anchors.rightLeg?.knee;
        else if (bId === 'l-ankle') pt = bodyRig.anchors.leftLeg?.ankle;
        else if (bId === 'r-ankle') pt = bodyRig.anchors.rightLeg?.ankle;
        else if (bId === 'l-foot') pt = bodyRig.anchors.leftLeg?.footCenter ?? bodyRig.anchors.leftLeg?.ankle;
        else if (bId === 'r-foot') pt = bodyRig.anchors.rightLeg?.footCenter ?? bodyRig.anchors.rightLeg?.ankle;
        else if (bId.startsWith('leftArm-') || bId.startsWith('rightArm-')) {
          const isLeft = bId.startsWith('leftArm-');
          const kpKey = bId.slice(isLeft ? 'leftArm-'.length : 'rightArm-'.length);
          const arm = isLeft ? bodyRig.anchors.leftArm : bodyRig.anchors.rightArm;
          const hk = arm.handKeypoints as Record<string, Point2D> | undefined;
          if (hk && hk[kpKey]) {
            pt = hk[kpKey];
          }
        }
        if (pt) {
          updateAnchorZoom(3, pt);
          return;
        }
      }
    }
    if (target) {
      const fullFocus = resolveFullLandmarks(landmarks);
      const lipRef = parseLipAnchorKeyString(target);
      let pt: Point2D | undefined;
      if (lipRef) {
        pt = getLipAnchorPoint(fullFocus, lipRef) ?? undefined;
      } else if (target.startsWith('leftEyeEdge:') || target.startsWith('rightEyeEdge:')) {
        const side: 'left' | 'right' = target.startsWith('leftEyeEdge:') ? 'left' : 'right';
        const dir = target.split(':')[1];
        const c = side === 'left' ? fullFocus.leftEye : fullFocus.rightEye;
        const rPx = getEyeNormalizedRadius(fullFocus, side) * 1000;
        const dx = dir === 'right' ? 1 : dir === 'left' ? -1 : 0;
        const dy = dir === 'bottom' ? 1 : dir === 'top' ? -1 : 0;
        pt = { x: c.x + dx * rPx, y: c.y + dy * rPx };
      } else if (target.includes(':')) {
        const [arrKey, idxRaw] = target.split(':');
        const idx = Number(idxRaw);
        const arr = (fullFocus as unknown as Record<string, unknown>)[arrKey];
        if (Array.isArray(arr) && Number.isInteger(idx) && idx >= 0 && idx < arr.length) {
          pt = arr[idx] as Point2D;
        }
      } else {
        pt = ((fullFocus as unknown as Record<string, unknown>)[target] ??
          (landmarks as unknown as Record<string, unknown>)[target]) as Point2D | undefined;
      }
      if (pt && typeof pt.x === 'number') {
        updateAnchorZoom(3, pt);
        return;
      }
    }
    if (anchorOrganTab === 'mouth') {
      const mx = (landmarks.mouthLeft.x + landmarks.mouthRight.x) / 2;
      const my = (landmarks.upperLip.y + landmarks.lowerLip.y) / 2;
      updateAnchorZoom(2.8, { x: mx, y: my });
    } else if (anchorOrganTab === 'eyes') {
      const ex = (landmarks.leftEye.x + landmarks.rightEye.x) / 2;
      const ey = (landmarks.leftEye.y + landmarks.rightEye.y) / 2;
      updateAnchorZoom(2.8, { x: ex, y: ey });
    } else if (anchorOrganTab === 'eyebrows') {
      const lb = landmarks.leftBrow ?? { x: 420, y: 310 };
      const rb = landmarks.rightBrow ?? { x: 580, y: 310 };
      const bx = (lb.x + rb.x) / 2;
      const by = (lb.y + rb.y) / 2;
      updateAnchorZoom(2.8, { x: bx, y: by });
    } else if (anchorOrganTab === 'chin') {
      const fullChinLm = resolveFullLandmarks(landmarks);
      const focusPt =
        selectedAnchorKey === 'throat'
          ? deriveThroatAnchor(landmarks)
          : selectedAnchorKey === 'chinJawLeft'
            ? fullChinLm.chinJawLeft
            : selectedAnchorKey === 'chinLeft'
              ? fullChinLm.chinLeft
              : selectedAnchorKey === 'chinRight'
                ? fullChinLm.chinRight
                : selectedAnchorKey === 'chinJawRight'
                  ? fullChinLm.chinJawRight
                  : landmarks.chinBottom;
      updateAnchorZoom(3.0, focusPt);
    } else if (anchorOrganTab === 'face') {
      const fullFaceLm = resolveFullLandmarks(landmarks);
      const fx = (fullFaceLm.faceCheekLeft.x + fullFaceLm.faceCheekRight.x) / 2;
      const fy = (fullFaceLm.faceTop.y + fullFaceLm.chinBottom.y) / 2;
      updateAnchorZoom(1.9, { x: fx, y: fy });
    } else if (anchorOrganTab === 'glasses') {
      const gCfg = getGlassesConfig(landmarks);
      updateAnchorZoom(2.8, { x: (gCfg.left.cx + gCfg.right.cx) / 2, y: (gCfg.left.cy + gCfg.right.cy) / 2 });
    } else if (anchorOrganTab === 'body') {
      updateAnchorZoom(2.2, bodyRig.anchors.chestCenter);
    } else {
      updateAnchorZoom(2.6, { x: 500, y: 500 });
    }
  }, [selectedAnchorKey, anchorEditTarget, selectedBodyAnchorId, bodyRig, landmarks, anchorOrganTab, updateAnchorZoom]);

  const stopAllPerformances = () => {
    setIsLive(false);
    stopGeneratedAudioPlayback();
    stopLiveAudioCall();
    stopMicrophone();
  };

  const handleToggleEditingAnchors = () => {
    setEditingAnchors((prev) => {
      const next = !prev;
      setAnchorEditTarget(anchorOrganTab === 'body' ? 'body' : 'face');
      setPlacingEyeStep('idle');
      if (next) {
        initialAnchorLandmarksRef.current = cloneLandmarks(landmarksRef.current);
        initialAnchorBodyRigRef.current = cloneBodyRig(bodyRigRef.current);
        undoAnchorStackRef.current = [];
        redoAnchorStackRef.current = [];
        setCanUndoAnchor(false);
        setCanRedoAnchor(false);
      } else {
        undoAnchorStackRef.current = [];
        redoAnchorStackRef.current = [];
        setCanUndoAnchor(false);
        setCanRedoAnchor(false);
        setAnchorFullscreen(false);
        setInsertLipPointMode(false);
        setInsertEyePointMode(false);
        setInsertBrowPointMode(false);
        setInsertFacePointMode(false);
        setAnchorSelectionLocked(false);
        setPickingSecondaryMode(false);
        setSecondaryAnchorKey(null);
        setMobileEditorExpandedStage(false);
        setAnchorZoom(1);
        setAnchorPan({ x: 0, y: 0 });
        setAnchorCanvasTool('edit');
        setSpacePanHeld(false);
        setIsPinchingStage(false);
        setMarqueeZoomRect(null);
        marqueeRectRef.current = null;
        anchorZoomRef.current = 1;
        anchorPanRef.current = { x: 0, y: 0 };
        if (wheelCommitTimerRef.current) {
          window.clearTimeout(wheelCommitTimerRef.current);
          wheelCommitTimerRef.current = 0;
        }
        if (stageInnerTransformRef.current) {
          stageInnerTransformRef.current.style.transition = '';
        }
        applyStageTransformDom(0, 0, 1);
        anchorTouchPtsRef.current.clear();
        pinchStartRef.current = null;
        marqueeStartRef.current = null;
      }
      return next;
    });
  };

  const handleStartPlaceEyes = () => {
    setEditingAnchors(true);
    setAnchorEditTarget('face');
    setAnchorNudgeTarget('eyes');
    setPlacingEyeStep((prev) => (prev === 'idle' ? 'left' : 'idle'));
  };

  const handleStartPlaceLeftEye = () => {
    setEditingAnchors(true);
    setAnchorEditTarget('face');
    setAnchorNudgeTarget('eyes');
    setPlacingEyeStep('left');
  };

  const handleStartPlaceRightEye = () => {
    setEditingAnchors(true);
    setAnchorEditTarget('face');
    setAnchorNudgeTarget('eyes');
    setPlacingEyeStep('right');
  };

  const handleUndoAnchor = useCallback(() => {
    const stack = undoAnchorStackRef.current;
    if (stack.length === 0) return;
    const prevSnapshot = stack.pop()!;

    redoAnchorStackRef.current.push({
      landmarks: cloneLandmarks(landmarksRef.current),
      bodyRig: cloneBodyRig(bodyRigRef.current),
    });

    landmarksRef.current = prevSnapshot.landmarks;
    bodyRigRef.current = prevSnapshot.bodyRig;
    standbyOcularVersionRef.current += 1;
    setLandmarks(prevSnapshot.landmarks);
    setBodyRig(prevSnapshot.bodyRig);
    setCanUndoAnchor(stack.length > 0);
    setCanRedoAnchor(true);

    if (bufferRef.current && loadedPortraitSrcRef.current) {
      refreshPortraitBuffer(loadedPortraitSrcRef.current, prevSnapshot.landmarks);
    }
    setAnchorSaveNotice('已撤销上一步操作');
    window.setTimeout(() => setAnchorSaveNotice((c) => (c === '已撤销上一步操作' ? null : c)), 1400);
  }, [refreshPortraitBuffer]);

  const handleRedoAnchor = useCallback(() => {
    const stack = redoAnchorStackRef.current;
    if (stack.length === 0) return;
    const nextSnapshot = stack.pop()!;

    undoAnchorStackRef.current.push({
      landmarks: cloneLandmarks(landmarksRef.current),
      bodyRig: cloneBodyRig(bodyRigRef.current),
    });

    landmarksRef.current = nextSnapshot.landmarks;
    bodyRigRef.current = nextSnapshot.bodyRig;
    standbyOcularVersionRef.current += 1;
    setLandmarks(nextSnapshot.landmarks);
    setBodyRig(nextSnapshot.bodyRig);
    setCanUndoAnchor(true);
    setCanRedoAnchor(stack.length > 0);

    if (bufferRef.current && loadedPortraitSrcRef.current) {
      refreshPortraitBuffer(loadedPortraitSrcRef.current, nextSnapshot.landmarks);
    }
    setAnchorSaveNotice('已重做操作');
    window.setTimeout(() => setAnchorSaveNotice((c) => (c === '已重做操作' ? null : c)), 1400);
  }, [refreshPortraitBuffer]);

  const handleResetViewportToOrigin = useCallback(() => {
    if (wheelCommitTimerRef.current) {
      window.clearTimeout(wheelCommitTimerRef.current);
      wheelCommitTimerRef.current = 0;
    }
    anchorZoomRef.current = 1;
    anchorPanRef.current = { x: 0, y: 0 };
    setAnchorZoom(1);
    setAnchorPan({ x: 0, y: 0 });
    if (stageInnerTransformRef.current) {
      stageInnerTransformRef.current.style.transition = 'transform 0.22s cubic-bezier(0.16, 1, 0.3, 1)';
    }
    applyStageTransformDom(0, 0, 1);
    window.setTimeout(() => {
      if (stageInnerTransformRef.current) {
        stageInnerTransformRef.current.style.transition = '';
      }
    }, 240);
    setAnchorSaveNotice('视角已回到原点 (100%)');
    window.setTimeout(() => setAnchorSaveNotice((c) => (c === '视角已回到原点 (100%)' ? null : c)), 1200);
  }, [applyStageTransformDom]);

  const handleResetToOrigin = useCallback(() => {
    pushUndoSnapshot();

    const preset = AVATAR_PRESETS.find((p) => p.id === selectedPresetId);
    let targetLandmarks: FaceLandmarks;
    let targetBodyRig: BodyRigState;

    if (preset && selectedPresetId !== 'custom') {
      targetLandmarks = cloneLandmarks(preset.analysis.landmarks);
      targetBodyRig = buildDefaultBodyRigFromFace(targetLandmarks);
      setAnalysis(preset.analysis);
    } else if (initialAnchorLandmarksRef.current && initialAnchorBodyRigRef.current) {
      targetLandmarks = cloneLandmarks(initialAnchorLandmarksRef.current);
      targetBodyRig = cloneBodyRig(initialAnchorBodyRigRef.current);
    } else {
      targetLandmarks = cloneLandmarks(analysis.landmarks);
      targetBodyRig = buildDefaultBodyRigFromFace(targetLandmarks);
    }

    landmarksRef.current = targetLandmarks;
    bodyRigRef.current = targetBodyRig;
    standbyOcularVersionRef.current += 1;
    setLandmarks(targetLandmarks);
    setBodyRig(targetBodyRig);

    if (wheelCommitTimerRef.current) {
      window.clearTimeout(wheelCommitTimerRef.current);
      wheelCommitTimerRef.current = 0;
    }
    anchorZoomRef.current = 1;
    anchorPanRef.current = { x: 0, y: 0 };
    setAnchorZoom(1);
    setAnchorPan({ x: 0, y: 0 });
    applyStageTransformDom(0, 0, 1);

    if (bufferRef.current && loadedPortraitSrcRef.current) {
      refreshPortraitBuffer(loadedPortraitSrcRef.current, targetLandmarks);
    }
    setAnchorSaveNotice('已重置锚点与视角回到初始原点');
    window.setTimeout(() => setAnchorSaveNotice((curr) => (curr === '已重置锚点与视角回到初始原点' ? null : curr)), 1800);
  }, [selectedPresetId, analysis, pushUndoSnapshot, applyStageTransformDom, refreshPortraitBuffer]);

  const handleResetPresetAnchors = handleResetToOrigin;

  const handleResetSelectedAnchorToOrigin = useCallback(() => {
    const initLm = initialAnchorLandmarksRef.current;
    const initRig = initialAnchorBodyRigRef.current;
    if (!initLm && !initRig) return;

    if (anchorOrganTab === 'body' && selectedBodyAnchorId && initRig) {
      pushUndoSnapshot();
      const bId = selectedBodyAnchorId;
      setBodyRig((prev) => {
        const next = cloneBodyRig(prev);
        if (bId === 'neck') next.anchors.neck = { ...initRig.anchors.neck };
        else if (bId === 'chest') next.anchors.chestCenter = { ...initRig.anchors.chestCenter };
        else if (bId === 'pelvis') next.anchors.pelvis = { ...initRig.anchors.pelvis };
        else if (bId === 'l-shoulder') next.anchors.leftArm.shoulder = { ...initRig.anchors.leftArm.shoulder };
        else if (bId === 'r-shoulder') next.anchors.rightArm.shoulder = { ...initRig.anchors.rightArm.shoulder };
        else if (bId === 'l-shoulder-top' && initRig.anchors.leftArm.upperArmEdge) next.anchors.leftArm.upperArmEdge = { ...initRig.anchors.leftArm.upperArmEdge };
        else if (bId === 'r-shoulder-top' && initRig.anchors.rightArm.upperArmEdge) next.anchors.rightArm.upperArmEdge = { ...initRig.anchors.rightArm.upperArmEdge };
        else if (bId === 'l-armpit' && initRig.anchors.leftArm.armpit) next.anchors.leftArm.armpit = { ...initRig.anchors.leftArm.armpit };
        else if (bId === 'r-armpit' && initRig.anchors.rightArm.armpit) next.anchors.rightArm.armpit = { ...initRig.anchors.rightArm.armpit };
        else if (bId === 'l-elbow') next.anchors.leftArm.elbow = { ...initRig.anchors.leftArm.elbow };
        else if (bId === 'r-elbow') next.anchors.rightArm.elbow = { ...initRig.anchors.rightArm.elbow };
        else if (bId === 'l-wrist') next.anchors.leftArm.wrist = { ...initRig.anchors.leftArm.wrist };
        else if (bId === 'r-wrist') next.anchors.rightArm.wrist = { ...initRig.anchors.rightArm.wrist };
        else if (bId === 'l-palm') next.anchors.leftArm.palmCenter = initRig.anchors.leftArm.palmCenter ? { ...initRig.anchors.leftArm.palmCenter } : undefined;
        else if (bId === 'r-palm') next.anchors.rightArm.palmCenter = initRig.anchors.rightArm.palmCenter ? { ...initRig.anchors.rightArm.palmCenter } : undefined;
        else if (bId === 'l-hip' && initRig.anchors.leftLeg?.hip && next.anchors.leftLeg) next.anchors.leftLeg.hip = { ...initRig.anchors.leftLeg.hip };
        else if (bId === 'r-hip' && initRig.anchors.rightLeg?.hip && next.anchors.rightLeg) next.anchors.rightLeg.hip = { ...initRig.anchors.rightLeg.hip };
        else if (bId === 'l-knee' && initRig.anchors.leftLeg?.knee && next.anchors.leftLeg) next.anchors.leftLeg.knee = { ...initRig.anchors.leftLeg.knee };
        else if (bId === 'r-knee' && initRig.anchors.rightLeg?.knee && next.anchors.rightLeg) next.anchors.rightLeg.knee = { ...initRig.anchors.rightLeg.knee };
        else if (bId === 'l-ankle' && initRig.anchors.leftLeg?.ankle && next.anchors.leftLeg) next.anchors.leftLeg.ankle = { ...initRig.anchors.leftLeg.ankle };
        else if (bId === 'r-ankle' && initRig.anchors.rightLeg?.ankle && next.anchors.rightLeg) next.anchors.rightLeg.ankle = { ...initRig.anchors.rightLeg.ankle };
        bodyRigRef.current = next;
        return next;
      });
      setAnchorSaveNotice('已恢复选中身体关节至初始原位');
      window.setTimeout(() => setAnchorSaveNotice((c) => (c === '已恢复选中身体关节至初始原位' ? null : c)), 1800);
      return;
    }

    if (selectedAnchorKey && initLm) {
      pushUndoSnapshot();
      setLandmarks((prev) => {
        const next = cloneLandmarks(prev);
        const target = selectedAnchorKey;
        if (target in initLm) {
          (next as unknown as Record<string, unknown>)[target] = {
            ...((initLm as unknown as Record<string, unknown>)[target] as Point2D),
          };
        } else if (target === 'throat') {
          next.throat = deriveThroatAnchor(initLm);
        }
        landmarksRef.current = next;
        standbyOcularVersionRef.current += 1;
        return next;
      });
      setAnchorSaveNotice('已恢复选中锚点至初始原位');
      window.setTimeout(() => setAnchorSaveNotice((c) => (c === '已恢复选中锚点至初始原位' ? null : c)), 1800);
    }
  }, [anchorOrganTab, selectedBodyAnchorId, selectedAnchorKey, pushUndoSnapshot]);

  const handleResetBodyRigToFace = useCallback(() => {
    pushUndoSnapshot();
    setBodyRig(buildDefaultBodyRigFromFace(landmarksRef.current));
  }, [pushUndoSnapshot]);

  const handlePlaceEyeClick = useCallback(
    (side: 'left' | 'right', pt: { x: number; y: number }) => {
      pushUndoSnapshot();
      setLandmarks((prev) => {
        const updated = placeEyeAnchor(prev, side, pt, DEFAULT_EYE_RADIUS_NORM);
        landmarksRef.current = updated;
        return updated;
      });
      if (side === 'left') {
        setPlacingEyeStep('right');
      } else {
        setPlacingEyeStep('idle');
      }
    },
    []
  );

  const handleToggleAnchorFullscreen = useCallback(() => {
    const prevWidth = stageViewportRef.current?.clientWidth || 560;
    setAnchorFullscreen((prev) => !prev);
    requestAnimationFrame(() => {
      const nextWidth = stageViewportRef.current?.clientWidth || prevWidth;
      if (nextWidth > 0 && prevWidth > 0 && Math.abs(nextWidth - prevWidth) > 4) {
        const ratio = nextWidth / prevWidth;
        setAnchorPan((p) => clampPan(p.x * ratio, p.y * ratio, anchorZoom));
      } else {
        setAnchorPan((p) => clampPan(p.x, p.y, anchorZoom));
      }
    });
  }, [anchorZoom, clampPan]);

  const handleOpenFullscreenAnchorEditor = () => {
    const prevWidth = stageViewportRef.current?.clientWidth || 560;
    setAnchorEditTarget('face');
    setEditingAnchors(true);
    setAnchorFullscreen(true);
    requestAnimationFrame(() => {
      const nextWidth = stageViewportRef.current?.clientWidth || prevWidth;
      if (nextWidth > 0 && prevWidth > 0 && Math.abs(nextWidth - prevWidth) > 4) {
        const ratio = nextWidth / prevWidth;
        setAnchorPan((p) => clampPan(p.x * ratio, p.y * ratio, anchorZoom));
      }
    });
  };

  const mobileTopHeaderDragRef = useRef<HTMLDivElement | null>(null);
  const mobileTopHeaderIsDownRef = useRef(false);
  const mobileTopHeaderStartXRef = useRef(0);
  const mobileTopHeaderScrollLeftRef = useRef(0);
  const mobileTopHeaderHasMovedRef = useRef(false);

  const handleMobileTopHeaderPointerDown = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    const el = mobileTopHeaderDragRef.current;
    if (!el) return;
    mobileTopHeaderIsDownRef.current = true;
    mobileTopHeaderStartXRef.current = e.clientX;
    mobileTopHeaderScrollLeftRef.current = el.scrollLeft;
    mobileTopHeaderHasMovedRef.current = false;

    const onMove = (ev: PointerEvent) => {
      if (!mobileTopHeaderIsDownRef.current || !mobileTopHeaderDragRef.current) return;
      const dx = ev.clientX - mobileTopHeaderStartXRef.current;
      if (!mobileTopHeaderHasMovedRef.current && Math.abs(dx) > 4) {
        mobileTopHeaderHasMovedRef.current = true;
        if (mobileTopHeaderDragRef.current) mobileTopHeaderDragRef.current.style.cursor = 'grabbing';
      }
      if (mobileTopHeaderHasMovedRef.current && mobileTopHeaderDragRef.current) {
        mobileTopHeaderDragRef.current.scrollLeft = mobileTopHeaderScrollLeftRef.current - dx;
      }
    };

    const onUp = () => {
      mobileTopHeaderIsDownRef.current = false;
      if (mobileTopHeaderDragRef.current) mobileTopHeaderDragRef.current.style.cursor = '';
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
      setTimeout(() => {
        mobileTopHeaderHasMovedRef.current = false;
      }, 60);
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  }, []);

  const handleMobileTopHeaderClickCapture = useCallback((e: React.MouseEvent<HTMLDivElement>) => {
    if (mobileTopHeaderHasMovedRef.current) {
      e.stopPropagation();
      e.preventDefault();
      mobileTopHeaderHasMovedRef.current = false;
    }
  }, []);

  const handleFocusMouthZoom = () => {
    const mouthCenterX = (landmarks.mouthLeft.x + landmarks.mouthRight.x) / 2;
    const mouthCenterY = (landmarks.upperLip.y + landmarks.lowerLip.y) / 2;
    updateAnchorZoom(2.6, { x: mouthCenterX, y: mouthCenterY });
  };

  const handleFocusEyesZoom = () => {
    const eyesCenterX = (landmarks.leftEye.x + landmarks.rightEye.x) / 2;
    const eyesCenterY = (landmarks.leftEye.y + landmarks.rightEye.y) / 2;
    updateAnchorZoom(2.6, { x: eyesCenterX, y: eyesCenterY });
  };

  const handleFocusBrowsZoom = () => {
    const lb = landmarks.leftBrow ?? { x: 420, y: 310 };
    const rb = landmarks.rightBrow ?? { x: 580, y: 310 };
    updateAnchorZoom(2.6, { x: (lb.x + rb.x) / 2, y: (lb.y + rb.y) / 2 });
  };

  const {
    handleScaleMouth, handleInsertFacePoint, handlePanelAddFaceAnchor,
    handleRemoveFaceAnchor, handleResetFaceAnchors, handleScaleFace,
    handleUpdateFaceWarpParams, handleUpdateHeadSphere, handleToggleMouthPerspective, handleUpdateMouthPerspective,
    handleAutoEstimateMouthPerspective, handleUpdateThroatConfig, handleAddLipAnchorPair,
    handleAddSingleLipAnchor, handleAddPresetOuterLipAnchors, handleResetOuterLipAnchors,
    handleRemoveLipAnchorPair, handleAlignLipSingleLine, handleSeparateCoincidentLips,
    handleAddEyeContourAnchor, handleRemoveEyeContourAnchor, handleAddHiddenLidAnchor,
    handleRemoveHiddenLidAnchor, handleResetEyeFineContour, handleAddBrowContourAnchor,
    handleRemoveBrowContourAnchor, handlePlaySampleVoiceInEditor, handleNudgeSelectedAnchors,
    handleScaleEyes, handleScaleIris, handleSetIrisScale,
    handleSetEyeRadius, handleUpdateEyeCustomConfig, handleUpdateEyePerspectiveOcclusion,
    handleAutoAdaptEyeOcclusionFromPerspective, handleToggleSyncBothEyes, handleUpdateEyeMaskShape,
    handleApplyEyeMaskPreset, handleUpdateSymmetricPupilPosition, handleChangePupilSymmetry,
    handleResetEyeCustomization, handleUpdateEyebrowConfig, handleApplyEyebrowPreset,
    handleResetEyebrowConfig, handleUpdateEyeMotionConfig, handleApplyEyeMotionPreset,
    handleResetEyeMotionConfig, handleUpdateGlassesConfig, handleApplyGlassesPreset,
    handleResetGlassesConfig, handleRotateSelectedAnchors,
  } = useAnchorConfigHandlers({
    anchorEditTarget, anchorNudgeTarget, anchorOrganTab,
    bodyRigRef, chatVoiceMode, isPlayingGeneratedAudio,
    landmarksRef, lastNudgeTimeRef, previewEyeInEditorRef,
    pupilSymmetry, pushUndoSnapshot, selectedAnchorKey,
    selectedBodyAnchorId, setAnalyzeError, setAnchorSaveNotice,
    setBodyRig, setIrisScaleTarget, setLandmarks,
    setOcclusionEditSide, setPreviewEyeInEditor, setPupilSymmetry,
    setSelectedAnchorKey, setShowDetailedLipAnchors, setShowEyeRigAnchors,
    setShowFineBrowContour, setShowFineEyeContour, showDetailedLipAnchors,
    speakTextWithAvatar, standbyOcularVersionRef, stopGeneratedAudioPlayback,
    syncBrowWithEyes, syncJawWithMouth, ttsText,
  });

  const [mediaPipeFitting, setMediaPipeFitting] = useState(false);
  const [mediaPipeStatus, setMediaPipeStatus] = useState<string | null>(null);
  const [mediaPipeEyeFitting, setMediaPipeEyeFitting] = useState(false);
  const [mediaPipeEyeStatus, setMediaPipeEyeStatus] = useState<string | null>(null);

  const handleAutoFitHeadCapsuleMediaPipe = useCallback(async () => {
    if (mediaPipeFitting) return;
    const srcCanvas = bufferRef.current?.buffer;
    if (!srcCanvas) {
      setMediaPipeStatus('请先加载或上传头像图片');
      return;
    }
    setMediaPipeFitting(true);
    setMediaPipeStatus('正在启动 MediaPipe...');
    try {
      const { detectHeadCapsuleWithMediaPipe } = await import('./editor/lib/mediapipeHeadFit');
      const result = await detectHeadCapsuleWithMediaPipe(
        srcCanvas,
        landmarksRef.current,
        (msg) => setMediaPipeStatus(msg)
      );
      pushUndoSnapshot();
      landmarksRef.current = result.landmarks;
      standbyOcularVersionRef.current += 1;
      setLandmarks(result.landmarks);
      setMediaPipeStatus(result.summary);
      setAnchorSaveNotice?.(result.summary);
    } catch (err) {
      const message =
        err instanceof Error && err.message
          ? err.message
          : 'MediaPipe 检测失败，请重试或手动调整胶囊锚点';
      setMediaPipeStatus(message);
    } finally {
      setMediaPipeFitting(false);
    }
  }, [mediaPipeFitting, pushUndoSnapshot, setAnchorSaveNotice, setLandmarks]);

  const handleAutoDetectEyesMediaPipe = useCallback(async () => {
    if (mediaPipeEyeFitting) return;
    const srcCanvas = bufferRef.current?.buffer;
    if (!srcCanvas) {
      setMediaPipeEyeStatus('请先加载或上传头像图片');
      return;
    }
    setMediaPipeEyeFitting(true);
    setMediaPipeEyeStatus('正在启动 MediaPipe 眼部检测...');
    try {
      const { detectEyeContoursWithMediaPipe } = await import('./editor/lib/mediapipeHeadFit');
      const result = await detectEyeContoursWithMediaPipe(
        srcCanvas,
        landmarksRef.current,
        (msg) => setMediaPipeEyeStatus(msg)
      );
      pushUndoSnapshot();
      landmarksRef.current = result.landmarks;
      standbyOcularVersionRef.current += 1;
      setLandmarks(result.landmarks);
      setShowFineEyeContour(true);
      setMediaPipeEyeStatus(result.summary);
      setAnchorSaveNotice?.(result.summary);
    } catch (err) {
      const message =
        err instanceof Error && err.message
          ? err.message
          : 'MediaPipe 眼部识别失败，请重试或手动调整眼眶锚点';
      setMediaPipeEyeStatus(message);
    } finally {
      setMediaPipeEyeFitting(false);
    }
  }, [mediaPipeEyeFitting, pushUndoSnapshot, setAnchorSaveNotice, setLandmarks, setShowFineEyeContour]);

  useEffect(() => {
    if (!editingAnchors) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }
      if ((e.ctrlKey || e.metaKey) && (e.key === 'z' || e.key === 'Z')) {
        e.preventDefault();
        if (e.shiftKey) {
          handleRedoAnchor();
        } else {
          handleUndoAnchor();
        }
        return;
      }
      if ((e.ctrlKey || e.metaKey) && (e.key === 'y' || e.key === 'Y')) {
        e.preventDefault();
        handleRedoAnchor();
        return;
      }
      if (e.key === '0' && !e.ctrlKey && !e.metaKey && !e.altKey) {
        e.preventDefault();
        handleResetViewportToOrigin();
        return;
      }
      if (e.key === 'Escape' && anchorFullscreen) {
        e.preventDefault();
        handleToggleAnchorFullscreen();
        return;
      }
      if ((e.key === 'f' || e.key === 'F') && !e.ctrlKey && !e.metaKey && !e.altKey) {
        e.preventDefault();
        handleToggleAnchorFullscreen();
        return;
      }
      if ((e.key === 'g' || e.key === 'G') && !e.ctrlKey && !e.metaKey && !e.altKey) {
        e.preventDefault();
        handleFocusActiveTarget();
        return;
      }
      if ((e.key === 'h' || e.key === 'H') && !e.ctrlKey && !e.metaKey && !e.altKey) {
        e.preventDefault();
        setFadeMode((m) => (m === 'off' ? 'subject' : m === 'subject' ? 'anchors' : 'off'));
        return;
      }
      if (e.code === 'Space' || e.key === ' ') {
        e.preventDefault();
        if (!e.repeat) setSpacePanHeld(true);
        return;
      }
      const step = e.shiftKey ? Math.max(7, nudgeMouthStep) : nudgeMouthStep;
      if (e.key === 'ArrowUp') {
        e.preventDefault();
        handleNudgeSelectedAnchors(0, -step, e.repeat);
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        handleNudgeSelectedAnchors(0, step, e.repeat);
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        handleNudgeSelectedAnchors(-step, 0, e.repeat);
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        handleNudgeSelectedAnchors(step, 0, e.repeat);
      } else if (e.key === '[') {
        e.preventDefault();
        handleRotateSelectedAnchors(-step);
      } else if (e.key === ']') {
        e.preventDefault();
        handleRotateSelectedAnchors(step);
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'Space' || e.key === ' ') {
        setSpacePanHeld(false);
      }
    };
    const onBlur = () => setSpacePanHeld(false);
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
    };
  }, [
    editingAnchors,
    anchorFullscreen,
    nudgeMouthStep,
    handleNudgeSelectedAnchors,
    handleRotateSelectedAnchors,
    handleToggleAnchorFullscreen,
  ]);

  useEffect(() => {
    if (!editingAnchors || !anchorFullscreen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [editingAnchors, anchorFullscreen]);

  useEffect(() => {
    const el = stageViewportRef.current;
    if (!el || !editingAnchors) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const curZoom = anchorZoomRef.current;
      const factor = e.ctrlKey
        ? Math.exp(-e.deltaY * 0.012)
        : e.deltaY < 0
          ? 1.18
          : 1 / 1.18;
      const rawNext = curZoom * factor;
      const nextZoom = Math.max(0.5, Math.min(3, rawNext));
      zoomAtViewportClientPoint(nextZoom, e.clientX, e.clientY, true);
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => {
      el.removeEventListener('wheel', onWheel);
      if (wheelCommitTimerRef.current) {
        window.clearTimeout(wheelCommitTimerRef.current);
        wheelCommitTimerRef.current = 0;
      }
    };
  }, [editingAnchors, zoomAtViewportClientPoint]);

  const {
    handleStagePointerDownCapture, handleStagePointerMoveCapture, handleStagePointerUpCapture,
    handleStagePointerDown, handleStagePointerMove, handleStagePointerUp,
    handleStagePointerLeave,
  } = useStagePointerHandlers({
    anchorCanvasTool, anchorPanRef, anchorTouchPtsRef,
    anchorZoomRef, applyStageTransformDom, clampPan,
    editingAnchors, isPinchingStage, marqueeBoxElRef,
    marqueeRectRef, marqueeStartRef, panDragStartRef,
    pinchStartRef, placingEyeStep, setAnchorPan,
    setAnchorZoom, setIsPanningStage, setIsPinchingStage,
    setMarqueeZoomRect, spacePanHeld, stageInnerTransformRef,
    stageViewportRef, updateAnchorZoom, zoomAtViewportClientPoint,
  });

  const handleOpenAvatarSetup = () => {
    if (setupUnlocked) {
      setStageMode('setup');
      return;
    }
    setSetupAuthAnswer('');
    setSetupAuthError(null);
    setShowSetupAuthModal(true);
  };

  const handleSubmitSetupAuth = (e: React.FormEvent) => {
    e.preventDefault();
    if (setupAuthAnswer.trim().toLowerCase() === 'xiashuai') {
      setSetupUnlocked(true);
      setShowSetupAuthModal(false);
      setSetupAuthAnswer('');
      setSetupAuthError(null);
      setStageMode('setup');
      return;
    }
    setSetupAuthError('Incorrect answer. Please try again.');
  };

  const handleReturnToCleanFullscreen = () => {
    if (anchorFullscreen) setAnchorFullscreen(false);
    if (editingAnchors) {
      setEditingAnchors(false);
      setInsertLipPointMode(false);
      setInsertEyePointMode(false);
      setInsertBrowPointMode(false);
      setMobileEditorExpandedStage(false);
      setAnchorZoom(1);
      setAnchorPan({ x: 0, y: 0 });
      setAnchorCanvasTool('edit');
      setSpacePanHeld(false);
      setIsPinchingStage(false);
      setMarqueeZoomRect(null);
      marqueeRectRef.current = null;
      anchorZoomRef.current = 1;
      anchorPanRef.current = { x: 0, y: 0 };
      if (wheelCommitTimerRef.current) {
        window.clearTimeout(wheelCommitTimerRef.current);
        wheelCommitTimerRef.current = 0;
      }
      if (stageInnerTransformRef.current) {
        stageInnerTransformRef.current.style.transition = '';
      }
      applyStageTransformDom(0, 0, 1);
      anchorTouchPtsRef.current.clear();
    }
    setStageMode('clean');
  };

  // Stable callback refs & memoized handlers so AnchorOverlay & AnchorEditorPanel skip redundant re-renders
  const editorActionRefs = useRef({
    handleFocusActiveTarget,
    handleFocusMouthZoom,
    handleFocusEyesZoom,
    handleFocusBrowsZoom,
    handleSaveAnchorConfig,
    handleResetPresetAnchors,
    handleResetToOrigin,
    handleResetSelectedAnchorToOrigin,
    handleResetViewportToOrigin,
    handleUndo: handleUndoAnchor,
    handleRedo: handleRedoAnchor,
    handlePlaySampleVoiceInEditor,
    handleToggleEditingAnchors,
    handleUpdateGlassesConfig,
    selectedAnchorKey,
    selectedBodyAnchorId,
    anchorSelectionLocked,
    pickingSecondaryMode,
    anchorOrganTab,
    autoFocusAnchor,
  });
  editorActionRefs.current = {
    handleFocusActiveTarget,
    handleFocusMouthZoom,
    handleFocusEyesZoom,
    handleFocusBrowsZoom,
    handleSaveAnchorConfig,
    handleResetPresetAnchors,
    handleResetToOrigin,
    handleResetSelectedAnchorToOrigin,
    handleResetViewportToOrigin,
    handleUndo: handleUndoAnchor,
    handleRedo: handleRedoAnchor,
    handlePlaySampleVoiceInEditor,
    handleToggleEditingAnchors,
    handleUpdateGlassesConfig,
    selectedAnchorKey,
    selectedBodyAnchorId,
    anchorSelectionLocked,
    pickingSecondaryMode,
    anchorOrganTab,
    autoFocusAnchor,
  };

  const handleOverlayDragStateChange = useCallback((dragging: boolean) => {
    const wasDragging = isDraggingAnchorOverlayRef.current;
    isDraggingAnchorOverlayRef.current = dragging;
    setIsDraggingAnchorOverlay(dragging);
    if (!wasDragging && dragging) {
      dragStartSnapshotRef.current = {
        landmarks: cloneLandmarks(landmarksRef.current),
        bodyRig: cloneBodyRig(bodyRigRef.current),
      };
    } else if (wasDragging && !dragging) {
      const snap = dragStartSnapshotRef.current;
      dragStartSnapshotRef.current = null;
      if (snap) {
        const lmChanged = JSON.stringify(snap.landmarks) !== JSON.stringify(landmarksRef.current);
        const rigChanged = JSON.stringify(snap.bodyRig) !== JSON.stringify(bodyRigRef.current);
        if (lmChanged || rigChanged) {
          pushUndoSnapshot(snap);
        }
      }
      if (bufferRef.current && loadedPortraitSrcRef.current) {
        refreshPortraitBuffer(loadedPortraitSrcRef.current, landmarksRef.current);
      }
    }
  }, [pushUndoSnapshot, refreshPortraitBuffer]);

  const handleOverlayFocusPoint = useCallback(
    (pt: Point2D, zoomLevel = 3.0) => updateAnchorZoom(zoomLevel, pt),
    [updateAnchorZoom]
  );

  const handleOverlayPickSecondaryKey = useCallback((key: string) => {
    setSecondaryAnchorKey(key);
    setPickingSecondaryMode(false);
  }, []);

  const handleOverlaySelectAnchorKey = useCallback((key: string | null) => {
    const refs = editorActionRefs.current;
    if (refs.anchorSelectionLocked && refs.selectedAnchorKey && !refs.pickingSecondaryMode && key !== null) {
      return;
    }
    if (!key) setAnchorSelectionLocked(false);
    setSelectedAnchorKey(key);
    if (key) {
      const baseKey = key.includes(':') ? key.split(':')[0] : key;
      const item = ANCHOR_META.find((m) => m.key === baseKey || m.key === key);
      let organ: AnchorOrganTab | undefined = item?.organ;
      if (!organ) {
        if (
          baseKey === 'leftEyeEdge' ||
          baseKey === 'rightEyeEdge' ||
          baseKey.startsWith('leftUpperLid') ||
          baseKey.startsWith('leftLowerLid') ||
          baseKey.startsWith('rightUpperLid') ||
          baseKey.startsWith('rightLowerLid')
        ) {
          organ = 'eyes';
        } else if (baseKey.startsWith('leftBrow') || baseKey.startsWith('rightBrow')) {
          organ = 'eyebrows';
        } else if (baseKey.startsWith('upperLip') || baseKey.startsWith('lowerLip')) {
          organ = 'mouth';
        } else if (baseKey.startsWith('hair')) {
          organ = 'hair';
        } else if (baseKey.startsWith('face')) {
          organ = 'face';
        }
      }
      if (
        organ &&
        refs.anchorOrganTab !== 'all' &&
        refs.anchorOrganTab !== organ
      ) {
        setAnchorOrganTab(organ);
      }
      if (refs.autoFocusAnchor) {
        refs.handleFocusActiveTarget(key);
      }
    }
  }, []);

  const handleOverlaySelectBodyAnchor = useCallback((id: string | null) => {
    const refs = editorActionRefs.current;
    if (refs.anchorSelectionLocked && refs.selectedBodyAnchorId && id !== null) {
      return;
    }
    if (!id) setAnchorSelectionLocked(false);
    setSelectedBodyAnchorId(id);
    if (id) {
      setAnchorEditTarget('body');
      if (refs.autoFocusAnchor) {
        refs.handleFocusActiveTarget(id);
      }
    }
  }, []);

  const handlePanelSelectOrganTab = useCallback((tab: AnchorOrganTab) => {
    const curSelectedKey = editorActionRefs.current.selectedAnchorKey;
    setAnchorOrganTab(tab);
    if (tab !== 'face') setInsertFacePointMode(false);
    setAnchorSelectionLocked(false);
    setPickingSecondaryMode(false);
    setSecondaryAnchorKey(null);
    if (tab === 'body') {
      setAnchorEditTarget('body');
      setSelectedAnchorKey(null);
    } else {
      setAnchorEditTarget('face');
      setSelectedBodyAnchorId(null);
    }
    if (curSelectedKey) {
      const baseKey = curSelectedKey.includes(':') ? curSelectedKey.split(':')[0] : curSelectedKey;
      const m = ANCHOR_META.find((item) => item.key === baseKey || item.key === curSelectedKey);
      const extraOrgan = baseKey.startsWith('hair')
        ? 'hair'
        : baseKey.startsWith('face')
          ? 'face'
          : baseKey.startsWith('leftBrow') || baseKey.startsWith('rightBrow')
            ? 'eyebrows'
            : baseKey.startsWith('upperLip') || baseKey.startsWith('lowerLip')
              ? 'mouth'
              : baseKey.startsWith('left') || baseKey.startsWith('right')
                ? 'eyes'
                : null;
      const selOrgan = m?.organ ?? extraOrgan;
      if (selOrgan && tab !== 'all' && selOrgan !== tab) {
        setSelectedAnchorKey(null);
      }
    }
    if (tab === 'mouth') setAnchorNudgeTarget('mouth');
    else if (tab === 'glasses') setAnchorNudgeTarget('glasses');
    else if (tab === 'eyes') setAnchorNudgeTarget('eyes');
  }, []);

  const handlePanelSelectAnchorKey = useCallback((key: string | null) => {
    if (!key) {
      setAnchorSelectionLocked(false);
      setSecondaryAnchorKey(null);
      setPickingSecondaryMode(false);
    }
    setSelectedAnchorKey(key);
  }, []);

  const handlePanelSelectBodyAnchorId = useCallback((id: string | null) => {
    if (!id) setAnchorSelectionLocked(false);
    setSelectedBodyAnchorId(id);
  }, []);

  const handlePanelAddLipPair = useCallback(() => handleAddLipAnchorPair(), [handleAddLipAnchorPair]);
  const handlePanelAddEyeAnchor = useCallback(
    (side: 'left' | 'right') => handleAddEyeContourAnchor(side),
    [handleAddEyeContourAnchor]
  );
  const handlePanelAddBrowAnchor = useCallback(
    (side: 'left' | 'right') => handleAddBrowContourAnchor(side),
    [handleAddBrowContourAnchor]
  );
  const handleToggleAutoFocus = useCallback(() => setAutoFocusAnchor((v) => !v), []);
  const handleToggleFreezeAnchorSway = useCallback(() => {
    setFreezeAnchorSway((prev) => {
      const next = !prev;
      freezeAnchorSwayRef.current = next;
      if (next) {
        setHeadTurnDebug((htd) =>
          htd.autoSweep || htd.enabled || htd.yaw !== 0 || htd.pitch !== 0 || htd.rollDeg !== 0
            ? { ...htd, enabled: false, yaw: 0, pitch: 0, rollDeg: 0, autoSweep: false }
            : htd
        );
      }
      standbyOcularVersionRef.current += 1;
      return next;
    });
  }, []);
  const handleToggleShowAnchorMeshOverlay = useCallback(() => {
    setShowAnchorMeshOverlay((prev) => {
      const next = !prev;
      showAnchorMeshOverlayRef.current = next;
      standbyOcularVersionRef.current += 1;
      return next;
    });
  }, []);
  const handleTogglePreviewSpeakingDeform = useCallback(() => {
    setPreviewSpeakingDeform((prev) => {
      const next = !prev;
      previewSpeakingDeformRef.current = next;
      standbyOcularVersionRef.current += 1;
      return next;
    });
  }, []);
  const handleToggleFadeEyes = useCallback(() => setFadeEyes((v) => !v), []);
  const handleToggleFadeMouth = useCallback(() => setFadeMouth((v) => !v), []);
  const handleToggleSyncJawWithMouth = useCallback(() => setSyncJawWithMouth((v) => !v), []);
  const handleToggleDetailedLipAnchors = useCallback(
    () =>
      setShowDetailedLipAnchors((v) => {
        const next = !v;
        if (!next) setInsertLipPointMode(false);
        return next;
      }),
    []
  );
  const handleToggleInsertLipPointMode = useCallback(() => {
    setInsertLipPointMode((v) => {
      const next = !v;
      if (next) setShowDetailedLipAnchors(true);
      return next;
    });
  }, []);
  const handleToggleInsertFacePointMode = useCallback(() => setInsertFacePointMode((v) => !v), []);
  const handleToggleVisemeTuneInEditor = useCallback(() => setShowVisemeTuneInEditor((v) => !v), []);
  const handleToggleSyncBrowWithEyes = useCallback(() => setSyncBrowWithEyes((v) => !v), []);
  const handleToggleEyeRigAnchors = useCallback(() => setShowEyeRigAnchors((v) => !v), []);
  const handleToggleFineEyeContour = useCallback(
    () =>
      setShowFineEyeContour((v) => {
        const next = !v;
        if (!next) {
          setInsertEyePointMode(false);
          setInsertHiddenLidPointMode(false);
        }
        return next;
      }),
    []
  );
  const handleToggleInsertEyePointMode = useCallback(() => setInsertEyePointMode((v) => !v), []);
  const handleToggleInsertHiddenLidPointMode = useCallback(
    () => setInsertHiddenLidPointMode((v) => !v),
    []
  );
  const handleHoldPreviewBlink = useCallback((active: boolean) => {
    previewBlinkHoldRef.current = active;
    setPreviewBlinkHold(active);
  }, []);
  const handleToggleOcclusionInEditor = useCallback(() => setShowOcclusionInEditor((v) => !v), []);
  const handleToggleFineBrowContour = useCallback(
    () =>
      setShowFineBrowContour((v) => {
        const next = !v;
        if (!next) setInsertBrowPointMode(false);
        return next;
      }),
    []
  );
  const handleToggleInsertBrowPointMode = useCallback(() => setInsertBrowPointMode((v) => !v), []);
  const handleToggleGlassesSymmetric = useCallback(() => setGlassesSymmetric((v) => !v), []);
  const handleToggleIsolateGlassesLayer = useCallback(() => {
    setIsolateGlassesLayer((v) => {
      const next = !v;
      if (next) {
        editorActionRefs.current.handleUpdateGlassesConfig({ enabled: true });
      }
      return next;
    });
  }, []);
  const handleResetBodyIk = useCallback(
    () => setBodyRig((prev) => ({ ...prev, ikTargets: undefined })),
    []
  );
  const handleOpenHandStudioFromPanel = useCallback(() => {
    setHandAnchorStudioSide('right');
    setShowHandAnchorStudio(true);
  }, []);
  const handleToggleSelectionLocked = useCallback(() => setAnchorSelectionLocked((v) => !v), []);
  const handleSelectSecondaryAnchorFromPanel = useCallback((key: string | null) => {
    setSecondaryAnchorKey(key);
    setPickingSecondaryMode(false);
  }, []);
  const handleTogglePickingSecondary = useCallback(() => setPickingSecondaryMode((v) => !v), []);
  const handleToggleLoopAudio = useCallback(() => setLoopAudio((v) => !v), []);
  const handleSaveAnchorFromPanel = useCallback(
    () =>
      editorActionRefs.current.handleSaveAnchorConfig(undefined, {
        saveToCurrentProfile: true,
      }),
    []
  );
  const handleResetPresetFromPanel = useCallback(
    () => editorActionRefs.current.handleResetPresetAnchors(),
    []
  );
  const handleResetToOriginFromPanel = useCallback(
    () => editorActionRefs.current.handleResetToOrigin(),
    []
  );
  const handleResetSelectedAnchorFromPanel = useCallback(
    () => editorActionRefs.current.handleResetSelectedAnchorToOrigin(),
    []
  );
  const handleUndoFromPanel = useCallback(
    () => editorActionRefs.current.handleUndo(),
    []
  );
  const handleRedoFromPanel = useCallback(
    () => editorActionRefs.current.handleRedo(),
    []
  );
  const handlePlaySampleFromPanel = useCallback(
    () => editorActionRefs.current.handlePlaySampleVoiceInEditor(),
    []
  );
  const handleDoneEditingFromPanel = useCallback(
    () => editorActionRefs.current.handleToggleEditingAnchors(),
    []
  );
  const handleFocusMouthZoomStable = useCallback(
    () => editorActionRefs.current.handleFocusMouthZoom(),
    []
  );
  const handleFocusEyesZoomStable = useCallback(
    () => editorActionRefs.current.handleFocusEyesZoom(),
    []
  );
  const handleFocusBrowsZoomStable = useCallback(
    () => editorActionRefs.current.handleFocusBrowsZoom(),
    []
  );
  const handleStartPlaceEyesStable = useCallback(() => {
    setEditingAnchors(true);
    setAnchorEditTarget('face');
    setAnchorNudgeTarget('eyes');
    setPlacingEyeStep((prev) => (prev === 'idle' ? 'left' : 'idle'));
  }, []);
  const handleStartPlaceLeftEyeStable = useCallback(() => {
    setEditingAnchors(true);
    setAnchorEditTarget('face');
    setAnchorNudgeTarget('eyes');
    setPlacingEyeStep('left');
  }, []);
  const handleStartPlaceRightEyeStable = useCallback(() => {
    setEditingAnchors(true);
    setAnchorEditTarget('face');
    setAnchorNudgeTarget('eyes');
    setPlacingEyeStep('right');
  }, []);

  const handleChangeMouthExpressiveConfig = useCallback(
    (action: React.SetStateAction<MouthExpressiveConfig>) => {
      const next =
        typeof action === 'function'
          ? action(mouthExpressiveConfigRef.current)
          : action;
      mouthExpressiveConfigRef.current = next;
      oralDebugVersionRef.current += 1;
      standbyOcularVersionRef.current += 1;
      setMouthExpressiveConfig(next);
    },
    []
  );

  const handleToggleOralDebugActive = useCallback((active: boolean) => {
    oralDebugActiveRef.current = active;
    oralDebugVersionRef.current += 1;
    setOralDebugActive(active);
  }, []);

  const handleToggleOralDebugAutoCycle = useCallback((auto: boolean) => {
    oralDebugAutoCycleRef.current = auto;
    oralDebugVersionRef.current += 1;
    setOralDebugAutoCycle(auto);
  }, []);

  const handleChangeOralParams = useCallback((next: OralDebugPoseParams) => {
    oralDebugParamsRef.current = next;
    oralDebugVersionRef.current += 1;
    setOralDebugParams(next);
  }, []);

  return (
    <div className="min-h-screen bg-slate-50/80 text-slate-900">
      <h1 className="sr-only">VoxFrame — Lip-Sync Avatar Studio</h1>
      {/* Top Studio Bar (Setup Mode only) */}
      {stageMode === 'setup' && (
      <StudioHeader
        analysis={analysis}
        handleReturnToCleanFullscreen={handleReturnToCleanFullscreen}
        handleToggleLiveVideo={handleToggleLiveVideo}
        isLive={isLive}
        isLiveRef={isLiveRef}
        setOralDebugActive={setOralDebugActive}
        setStudioInspectorTab={setStudioInspectorTab}
        studioInspectorTab={studioInspectorTab}
      />
      )}

      <main
        className={
          stageMode === 'clean'
            ? ''
            : 'mx-auto max-w-[1440px] px-3 pt-3 pb-24 sm:px-6 sm:py-5 lg:pb-8'
        }
      >
        {/* Primary 2-Column Studio Workspace (Setup) or Fullscreen Stage (Clean) */}
        <section
          id="studio"
          className={
            stageMode === 'clean'
              ? ''
              : 'grid grid-cols-1 items-start gap-4 sm:gap-5 lg:grid-cols-12'
          }
        >
          {/* Left Column: Live Broadcast Stage (Fullscreen in Clean Mode, Sticky Left Column in Setup Mode) */}
          <div
            className={
              stageMode === 'clean'
                ? 'fixed inset-0 z-30 flex flex-col items-center justify-between overflow-hidden bg-slate-950 px-3 py-3 text-white sm:px-6 sm:py-5'
                : 'flex flex-col rounded-xl border border-slate-200/90 bg-white p-3 sm:p-4 lg:col-span-5 lg:sticky lg:top-[68px]'
            }
          >
            {stageMode === 'clean' && (
              <div className="flex w-full max-w-[1280px] shrink-0 items-center justify-between gap-3">
                <div className="flex min-w-0 items-center gap-2.5">
                  <span className="text-sm font-bold tracking-tight text-white whitespace-nowrap">
                    VoxFrame
                  </span>
                  <span aria-hidden="true" className="text-white/25">
                    ·
                  </span>
                  <span className="truncate text-xs font-medium text-slate-300">
                    {analysis.speciesOrLabel}
                  </span>
                  <span
                    className={`h-2 w-2 shrink-0 rounded-full ${
                      isLive ? 'bg-emerald-400' : 'bg-slate-500'
                    }`}
                  />
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => setShowQuickSwitcherModal(true)}
                    className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-emerald-400/30 bg-emerald-500/15 px-3 py-1.5 text-xs font-semibold text-emerald-100 transition-colors hover:bg-emerald-500/25 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Sparkles className="h-3.5 w-3.5 text-emerald-300" />
                    <span>切换人物 / 背景</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleOpenAvatarSetup}
                    className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-white/15 bg-white/10 px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-white/20 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    {setupUnlocked ? (
                      <SlidersHorizontal className="h-3.5 w-3.5 text-sky-300" />
                    ) : (
                      <Lock className="h-3.5 w-3.5 text-amber-300" />
                    )}
                    <span>Avatar Setup</span>
                  </button>
                </div>
              </div>
            )}

            <div
              className={
                stageMode === 'setup' && editingAnchors
                  ? 'fixed inset-0 z-50 h-[100dvh] w-full bg-slate-950 text-white flex flex-col lg:grid lg:grid-cols-[minmax(0,1.15fr)_minmax(390px,460px)] overflow-hidden'
                  : 'flex flex-col items-center'
              }
            >
              <div
                className={
                  stageMode === 'setup' && editingAnchors
                    ? 'flex min-h-0 flex-col items-center justify-center bg-slate-950 shrink-0 lg:h-full lg:p-4'
                    : 'contents'
                }
              >
                {/* Mobile Slim Top Header while editing anchors */}
                {stageMode === 'setup' && editingAnchors && (
                  <MobileEditorHeader
                    anchorSaveNotice={anchorSaveNotice}
                    canRedoAnchor={canRedoAnchor}
                    canUndoAnchor={canUndoAnchor}
                    freezeAnchorSway={freezeAnchorSway}
                    handleMobileTopHeaderClickCapture={handleMobileTopHeaderClickCapture}
                    handleMobileTopHeaderPointerDown={handleMobileTopHeaderPointerDown}
                    handlePlaySampleVoiceInEditor={handlePlaySampleVoiceInEditor}
                    handleRedoAnchor={handleRedoAnchor}
                    handleResetToOrigin={handleResetToOrigin}
                    handleSaveAnchorConfig={handleSaveAnchorConfig}
                    handleToggleEditingAnchors={handleToggleEditingAnchors}
                    handleToggleFreezeAnchorSway={handleToggleFreezeAnchorSway}
                    handleToggleShowAnchorMeshOverlay={handleToggleShowAnchorMeshOverlay}
                    handleUndoAnchor={handleUndoAnchor}
                    isPlayingGeneratedAudio={isPlayingGeneratedAudio}
                    loopAudio={loopAudio}
                    mobileEditorExpandedStage={mobileEditorExpandedStage}
                    mobileTopHeaderDragRef={mobileTopHeaderDragRef}
                    setLoopAudio={setLoopAudio}
                    setMobileEditorExpandedStage={setMobileEditorExpandedStage}
                    showAnchorMeshOverlay={showAnchorMeshOverlay}
                  />
                )}

              <div
                ref={stageViewportRef}
                onPointerDownCapture={handleStagePointerDownCapture}
                onPointerMoveCapture={handleStagePointerMoveCapture}
                onPointerUpCapture={handleStagePointerUpCapture}
                onPointerCancelCapture={handleStagePointerUpCapture}
                onPointerDown={handleStagePointerDown}
                onPointerMove={handleStagePointerMove}
                onPointerUp={handleStagePointerUp}
                onPointerCancel={handleStagePointerUp}
                onPointerLeave={handleStagePointerLeave}
                onDoubleClick={(e) => {
                  if (!editingAnchors || placingEyeStep !== 'idle') return;
                  if (anchorCanvasTool === 'pan' || spacePanHeld) {
                    const nextZoom = anchorZoomRef.current >= 2.2 ? 1 : 2.8;
                    zoomAtViewportClientPoint(nextZoom, e.clientX, e.clientY);
                  }
                }}
                className={`relative mx-auto aspect-square overflow-hidden ${
                  editingAnchors ? 'touch-none' : ''
                } ${
                  backdropMode === 'transparent'
                    ? stageMode === 'clean'
                      ? 'bg-transparent'
                      : 'bg-transparent [background-image:linear-gradient(45deg,rgba(255,255,255,0.06)_25%,transparent_25%),linear-gradient(-45deg,rgba(255,255,255,0.06)_25%,transparent_25%),linear-gradient(45deg,transparent_75%,rgba(255,255,255,0.06)_75%),linear-gradient(-45deg,transparent_75%,rgba(255,255,255,0.06)_75%)] [background-size:24px_24px] [background-position:0_0,0_12px,12px_-12px,-12px_0px]'
                    : 'bg-slate-950'
                } ${
                  stageMode === 'clean'
                    ? backdropMode === 'transparent'
                      ? 'h-[min(calc(100vw-24px),calc(100dvh-144px))] w-[min(calc(100vw-24px),calc(100dvh-144px))] sm:h-[min(calc(100vw-48px),calc(100dvh-152px))] sm:w-[min(calc(100vw-48px),calc(100dvh-152px))] rounded-2xl'
                      : 'h-[min(calc(100vw-24px),calc(100dvh-144px))] w-[min(calc(100vw-24px),calc(100dvh-144px))] sm:h-[min(calc(100vw-48px),calc(100dvh-152px))] sm:w-[min(calc(100vw-48px),calc(100dvh-152px))] rounded-2xl shadow-2xl ring-1 ring-white/10'
                    : editingAnchors
                      ? `${
                          mobileEditorExpandedStage
                            ? 'w-[min(calc(100vw-16px),52dvh)] h-[min(calc(100vw-16px),52dvh)]'
                            : 'w-[min(calc(100vw-16px),37dvh)] h-[min(calc(100vw-16px),37dvh)]'
                        } my-1 rounded-xl shadow-2xl ring-1 ring-white/10 lg:my-0 lg:w-[min(calc(100vw-500px),calc(100dvh-48px))] lg:h-[min(calc(100vw-500px),calc(100dvh-48px))]`
                      : 'w-full max-w-[min(100%,380px)] sm:max-w-[min(100%,480px)] lg:max-w-[min(100%,calc(100vh-285px))] rounded-lg'
                } ${
                  editingAnchors && placingEyeStep === 'idle'
                    ? anchorCanvasTool === 'box-zoom'
                      ? 'cursor-zoom-in'
                      : anchorCanvasTool === 'pan' || spacePanHeld || anchorZoom > 1
                        ? isPanningStage
                          ? 'cursor-grabbing'
                          : 'cursor-grab'
                        : ''
                    : ''
                }`}
                style={customStageBgUrl && backdropMode !== 'transparent' ? { backgroundImage: `url(${customStageBgUrl})`, backgroundSize: 'cover', backgroundPosition: 'center' } : undefined}
              >
                <div
                  ref={stageInnerTransformRef}
                  className="relative aspect-square h-full w-full will-change-transform"
                  style={{
                    transform: `translate3d(${anchorPan.x}px, ${anchorPan.y}px, 0) scale(${anchorZoom})`,
                    transformOrigin: 'center center',
                    transition:
                      !isPanningStage && !isPinchingStage && !isDraggingAnchorOverlay
                        ? 'transform 180ms cubic-bezier(0.16, 1, 0.3, 1)'
                        : 'none',
                  }}
                >
                  <canvas
                    ref={canvasRef}
                    width={CANVAS_SIZE}
                    height={CANVAS_SIZE}
                    className="block h-full w-full"
                    style={{
                      opacity: editingAnchors && fadeMode === 'subject' ? protagonistOpacity : 1,
                      filter:
                        editingAnchors && fadeMode === 'subject'
                          ? `saturate(${Math.max(0.4, protagonistOpacity * 1.2)}) brightness(${Math.min(1, 0.75 + protagonistOpacity * 0.25)})`
                          : editingAnchors && fadeMode === 'anchors'
                            ? `contrast(${(1.06 + (1 - anchorFadeOpacity) * 0.08).toFixed(2)}) brightness(${(0.96 - (1 - anchorFadeOpacity) * 0.08).toFixed(2)}) saturate(1.06)`
                            : undefined,
                      transition: 'opacity 150ms ease-out, filter 150ms ease-out',
                    }}
                  />

                  {editingAnchors && (
                    <Suspense fallback={null}>
                      <AnchorOverlay
                        landmarks={landmarks}
                        zoom={anchorZoom}
                        detailedLipAnchors={showDetailedLipAnchors}
                        insertLipPointMode={insertLipPointMode && showDetailedLipAnchors}
                        onInsertLipPoint={handleAddLipAnchorPair}
                        fineEyeContour={showFineEyeContour}
                        insertEyePointMode={insertEyePointMode && showFineEyeContour}
                        insertHiddenLidPointMode={insertHiddenLidPointMode}
                        onInsertEyePoint={handleAddEyeContourAnchor}
                        onInsertHiddenLidPoint={handleAddHiddenLidAnchor}
                        fineBrowContour={showFineBrowContour}
                        insertBrowPointMode={insertBrowPointMode && showFineBrowContour}
                        onInsertBrowPoint={handleAddBrowContourAnchor}
                        insertFacePointMode={insertFacePointMode && anchorOrganTab === 'face'}
                        onInsertFacePoint={handleInsertFacePoint}
                        eyeRigAnchors={showEyeRigAnchors}
                        syncJawWithMouth={syncJawWithMouth}
                        syncBrowWithEyes={syncBrowWithEyes}
                        onChange={handleLandmarksChange}
                        editTarget={anchorEditTarget}
                        bodyRig={bodyRig}
                        bodyDragMode={bodyDragMode}
                        show21HandKeypoints={true}
                        onBodyRigChange={setBodyRig}
                        placingEyeStep={placingEyeStep}
                        onPlaceEyeClick={handlePlaceEyeClick}
                        pupilSymmetry={pupilSymmetry}
                        isolateGlasses={isolateGlassesLayer}
                        glassesSymmetric={glassesSymmetric}
                        activeOrganTab={anchorOrganTab}
                        activeEyeTarget={anchorNudgeTarget === 'leftEye' ? 'left' : anchorNudgeTarget === 'rightEye' ? 'right' : 'both'}
                        activePartOpacity={fadeMode === 'anchors' ? anchorFadeOpacity : 1}
                        fadeEyes={fadeEyes}
                        fadeMouth={fadeMouth}
                        autoFadeEnabled={anchorAutoFade}
                        autoFadeDelayMs={anchorAutoFadeDelayMs}
                        previewHold={anchorPreviewHold}
                        selectedAnchorKey={selectedAnchorKey}
                        selectionLocked={anchorSelectionLocked}
                        secondaryAnchorKey={secondaryAnchorKey}
                        pickingSecondaryMode={pickingSecondaryMode}
                        compatibleSecondaryKeys={compatibleSecondaryKeys}
                        onPickSecondaryAnchorKey={handleOverlayPickSecondaryKey}
                        onSelectAnchorKey={handleOverlaySelectAnchorKey}
                        selectedBodyAnchorId={selectedBodyAnchorId}
                        onSelectBodyAnchor={handleOverlaySelectBodyAnchor}
                        onFocusPoint={handleOverlayFocusPoint}
                        onDragStateChange={handleOverlayDragStateChange}
                        suppressDrag={isPinchingStage || spacePanHeld || anchorCanvasTool !== 'edit'}
                        onBackdropDoubleClick={handleBackdropDoubleClick}
                      />
                    </Suspense>
                  )}
                </div>

                {editingAnchors && marqueeZoomRect && (
                  <div
                    ref={marqueeBoxElRef}
                    className="pointer-events-none absolute z-30 border-2 border-dashed border-cyan-400 bg-cyan-400/15 shadow-[0_0_0_1px_rgba(15,23,42,0.55)]"
                    style={{
                      left: marqueeZoomRect.left,
                      top: marqueeZoomRect.top,
                      width: marqueeZoomRect.width,
                      height: marqueeZoomRect.height,
                    }}
                  />
                )}

                {/* Hidden video element used as PiP fallback to stream synced canvas */}
                <video
                  ref={pipVideoRef}
                  autoPlay
                  muted
                  playsInline
                  className="pointer-events-none fixed bottom-1 right-1 z-0 h-10 w-10 opacity-[0.02]"
                />

                {isAnalyzingFace && (
                  <div className="absolute inset-0 flex flex-col items-center justify-center bg-slate-950/65 text-white backdrop-blur-[2px]">
                    <RefreshCw className="h-7 w-7 animate-spin text-blue-400" />
                    <p className="mt-3 text-sm font-medium">
                      Detecting mouth, jaw, and eye landmarks...
                    </p>
                  </div>
                )}

                {/* Minimal Bottom-Corner Floating Canvas HUD while editing anchors */}
                {stageMode === 'setup' && editingAnchors && (
                  <AnchorCanvasHud
                    anchorCanvasTool={anchorCanvasTool}
                    anchorZoom={anchorZoom}
                    canUndoAnchor={canUndoAnchor}
                    freezeAnchorSway={freezeAnchorSway}
                    handleFocusActiveTarget={handleFocusActiveTarget}
                    handleResetViewportToOrigin={handleResetViewportToOrigin}
                    handleToggleFreezeAnchorSway={handleToggleFreezeAnchorSway}
                    handleToggleShowAnchorMeshOverlay={handleToggleShowAnchorMeshOverlay}
                    handleUndoAnchor={handleUndoAnchor}
                    setAnchorCanvasTool={setAnchorCanvasTool}
                    showAnchorMeshOverlay={showAnchorMeshOverlay}
                    spacePanHeld={spacePanHeld}
                    updateAnchorZoom={updateAnchorZoom}
                    zoomPctBadgeRef={zoomPctBadgeRef}
                  />
                )}

                {/* Bottom Scrim Status Bar inside Video Frame (hidden while editing anchors) */}
                {!editingAnchors && (
                  <div className="pointer-events-none absolute inset-x-0 bottom-0 flex items-center justify-between bg-gradient-to-t from-black/80 via-black/40 to-transparent px-4 py-3 text-xs text-white">
                    <div className="flex items-center gap-2 font-medium">
                      <span className={isLive ? 'text-emerald-400' : 'text-slate-300'}>
                        {isLive ? 'Live Video' : 'Standby'}
                      </span>
                      <span aria-hidden="true" className="text-white/40">
                        ·
                      </span>
                      <span className="text-slate-200">
                        {audioMode === 'microphone'
                          ? micActive
                            ? 'Mic Active'
                            : 'Mic Off'
                          : audioMode === 'livecall'
                            ? liveCallStatus === 'connected'
                              ? liveCallMuted
                                ? 'Call Connected (Muted)'
                                : 'Live Call Active'
                              : liveCallStatus === 'connecting'
                                ? 'Connecting Call...'
                                : 'Live Call Ready'
                            : audioMode === 'typetotalk'
                              ? isChatThinking
                                ? 'Avatar Thinking...'
                                : isPlayingGeneratedAudio
                                  ? 'Avatar Replying'
                                  : 'Type to Talk'
                              : audioMode === 'tts'
                                ? isPlayingGeneratedAudio
                                  ? 'AI Voice Speaking'
                                  : 'AI Script Voice'
                                : 'Audio Track'}
                      </span>
                    </div>

                    {isRecording && (
                      <div className="font-mono tabular-nums font-semibold text-red-400">
                        REC {formatDuration(recordingSec)}
                      </div>
                    )}
                  </div>
                )}

                {/* Mobile Save Notice Banner while editing anchors */}
                {editingAnchors && anchorSaveNotice && (
                  <div className="pointer-events-none lg:hidden absolute top-2 left-1/2 -translate-x-1/2 z-30 inline-flex items-center gap-1.5 rounded-md bg-emerald-600/95 px-3 py-1 text-[11px] font-semibold text-white shadow-lg border border-emerald-300/40 whitespace-nowrap">
                    <Check className="h-3.5 w-3.5 shrink-0" />
                    <span>{anchorSaveNotice}</span>
                  </div>
                )}

                {/* Network Monitor & Degradation Status Bar (hidden while editing anchors) */}
                {!editingAnchors && (
                  <div className="pointer-events-none absolute inset-x-0 top-0 flex items-center justify-between bg-gradient-to-b from-black/80 via-black/40 to-transparent px-4 py-2.5 text-[11px] text-white">
                    <div className="flex items-center gap-2 font-medium">
                      <span
                        className={`inline-block h-2 w-2 rounded-full ${
                          networkPingMs < 200
                            ? 'bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.8)]'
                            : networkPingMs < 500
                              ? 'bg-amber-400 shadow-[0_0_8px_rgba(251,191,36,0.8)]'
                              : 'bg-rose-500 shadow-[0_0_8px_rgba(244,63,94,0.9)] animate-pulse'
                        }`}
                      />
                      <span className="font-mono tabular-nums text-slate-200">
                        RTT {networkPingMs}ms
                      </span>
                      {isNetworkDegraded && (
                        <span className="rounded bg-rose-500/30 px-1.5 py-0.5 text-[10px] font-semibold text-rose-200">
                          Poor Network · Slow Stream
                        </span>
                      )}
                    </div>
                    <div className="font-mono tabular-nums text-slate-300">
                      {networkPingMs < 200 ? '🟢 Excellent' : networkPingMs < 500 ? '🟡 Fair' : '🔴 Lagging (zZZ)'}
                    </div>
                  </div>
                )}
              </div>
              </div>

              {/* Mobile-First + Desktop Split Workbench Panel (Portrait always stays pinned!) */}
              {stageMode === 'setup' && editingAnchors && (
                <div
                  onPointerDown={(e) => e.stopPropagation()}
                  className="flex-1 min-h-0 w-full overflow-hidden border-t border-white/10 bg-slate-900 lg:h-full lg:border-t-0 lg:border-l"
                >
                  <Suspense
                    fallback={
                      <div aria-busy="true" className="flex h-full flex-col gap-2.5 bg-slate-900 p-3">
                        <div className="h-11 animate-pulse rounded-xl bg-white/5 motion-reduce:animate-none" />
                        <div className="h-11 animate-pulse rounded-xl bg-white/5 motion-reduce:animate-none" />
                        <div className="h-11 animate-pulse rounded-xl bg-white/5 motion-reduce:animate-none" />
                        <div className="text-center text-xs text-slate-400">正在加载锚点工作台...</div>
                      </div>
                    }
                  >
                    <AnchorEditorPanel
                      landmarks={landmarks}
                      anchorOrganTab={anchorOrganTab}
                      onSelectOrganTab={handlePanelSelectOrganTab}
                      anchorNudgeTarget={anchorNudgeTarget}
                      onChangeNudgeTarget={setAnchorNudgeTarget}
                      selectedAnchorKey={selectedAnchorKey}
                      onSelectAnchorKey={handlePanelSelectAnchorKey}
                      nudgeStep={nudgeMouthStep}
                      onSetNudgeStep={setNudgeMouthStep}
                      onNudgeSelected={handleNudgeSelectedAnchors}
                      onRotateSelected={handleRotateSelectedAnchors}
                      onFocusActiveTarget={handleFocusActiveTarget}
                      onFocusMouthZoom={handleFocusMouthZoomStable}
                      onFocusEyesZoom={handleFocusEyesZoomStable}
                      onFocusBrowsZoom={handleFocusBrowsZoomStable}
                      autoFocusAnchor={autoFocusAnchor}
                      onToggleAutoFocus={handleToggleAutoFocus}
                      fadeMode={fadeMode}
                      onSetFadeMode={setFadeMode}
                      protagonistOpacity={protagonistOpacity}
                      onChangeProtagonistOpacity={setProtagonistOpacity}
                      anchorFadeOpacity={anchorFadeOpacity}
                      onChangeAnchorFadeOpacity={setAnchorFadeOpacity}
                      fadeEyes={fadeEyes}
                      onToggleFadeEyes={handleToggleFadeEyes}
                      fadeMouth={fadeMouth}
                      onToggleFadeMouth={handleToggleFadeMouth}
                      anchorAutoFade={anchorAutoFade}
                      onToggleAnchorAutoFade={() => setAnchorAutoFade((v) => !v)}
                      anchorAutoFadeDelayMs={anchorAutoFadeDelayMs}
                      onSetAnchorAutoFadeDelayMs={setAnchorAutoFadeDelayMs}
                      anchorPreviewHold={anchorPreviewHold}
                      onSetAnchorPreviewHold={setAnchorPreviewHold}
                      syncJawWithMouth={syncJawWithMouth}
                      onToggleSyncJawWithMouth={handleToggleSyncJawWithMouth}
                      onScaleMouth={handleScaleMouth}
                      showDetailedLipAnchors={showDetailedLipAnchors}
                      onToggleDetailedLipAnchors={handleToggleDetailedLipAnchors}
                      insertLipPointMode={insertLipPointMode}
                      onToggleInsertLipPointMode={handleToggleInsertLipPointMode}
                      onAddLipAnchorPair={handlePanelAddLipPair}
                      onRemoveLipAnchorPair={handleRemoveLipAnchorPair}
                      onAlignLipSingleLine={handleAlignLipSingleLine}
                      onSeparateCoincidentLips={handleSeparateCoincidentLips}
                      onAddSingleLipAnchor={handleAddSingleLipAnchor}
                      onAddPresetOuterLipAnchors={handleAddPresetOuterLipAnchors}
                      onResetOuterLipContour={handleResetOuterLipAnchors}
                      onToggleMouthPerspective={handleToggleMouthPerspective}
                      onUpdateMouthPerspective={handleUpdateMouthPerspective}
                      onAutoEstimateMouthPerspective={handleAutoEstimateMouthPerspective}
                      showVisemeTuneInEditor={showVisemeTuneInEditor}
                      onToggleVisemeTuneInEditor={handleToggleVisemeTuneInEditor}
                      selectedVisemeInEditor={selectedVisemeInEditor}
                      onSelectVisemeInEditor={setSelectedVisemeInEditor}
                      mouthExpressiveConfig={mouthExpressiveConfig}
                      onUpdateMouthExpressiveConfig={handleChangeMouthExpressiveConfig}
                      oralDebugActive={oralDebugActive}
                      onSetOralDebugActive={handleToggleOralDebugActive}
                      onSetOralDebugAutoCycle={handleToggleOralDebugAutoCycle}
                      onSetOralDebugParams={handleChangeOralParams}
                      dentalConfig={dentalConfig}
                      onUpdateDentalConfig={setDentalConfig}
                      onUpdateThroatConfig={handleUpdateThroatConfig}
                      syncBrowWithEyes={syncBrowWithEyes}
                      onToggleSyncBrowWithEyes={handleToggleSyncBrowWithEyes}
                      onScaleEyes={handleScaleEyes}
                      onScaleIris={handleScaleIris}
                      onSetIrisScale={handleSetIrisScale}
                      onSetEyeRadius={handleSetEyeRadius}
                      showEyeRigAnchors={showEyeRigAnchors}
                      onToggleEyeRigAnchors={handleToggleEyeRigAnchors}
                      placingEyeStep={placingEyeStep}
                      onStartPlaceEyes={handleStartPlaceEyesStable}
                      onStartPlaceLeftEye={handleStartPlaceLeftEyeStable}
                      onStartPlaceRightEye={handleStartPlaceRightEyeStable}
                      showFineEyeContour={showFineEyeContour}
                      onToggleFineEyeContour={handleToggleFineEyeContour}
                      insertEyePointMode={insertEyePointMode}
                      onToggleInsertEyePointMode={handleToggleInsertEyePointMode}
                      insertHiddenLidPointMode={insertHiddenLidPointMode}
                      onToggleInsertHiddenLidPointMode={handleToggleInsertHiddenLidPointMode}
                      onAddEyeContourAnchor={handlePanelAddEyeAnchor}
                      onRemoveEyeContourAnchor={handleRemoveEyeContourAnchor}
                      onAddHiddenLidAnchor={handleAddHiddenLidAnchor}
                      onRemoveHiddenLidAnchor={handleRemoveHiddenLidAnchor}
                      previewBlinkHold={previewBlinkHold}
                      onHoldPreviewBlink={handleHoldPreviewBlink}
                      onResetEyeFineContour={handleResetEyeFineContour}
                      onUpdateEyeCustomConfig={handleUpdateEyeCustomConfig}
                      onToggleSyncBothEyes={handleToggleSyncBothEyes}
                      showOcclusionInEditor={showOcclusionInEditor}
                      onToggleOcclusionInEditor={handleToggleOcclusionInEditor}
                      occlusionEditSide={occlusionEditSide}
                      onChangeOcclusionEditSide={setOcclusionEditSide}
                      onUpdateEyePerspectiveOcclusion={handleUpdateEyePerspectiveOcclusion}
                      onAutoAdaptEyeOcclusionFromPerspective={
                        handleAutoAdaptEyeOcclusionFromPerspective
                      }
                      eyebrowRaise={eyebrowRaise}
                      onChangeEyebrowRaise={setEyebrowRaise}
                      onApplyEyebrowPreset={handleApplyEyebrowPreset}
                      showFineBrowContour={showFineBrowContour}
                      onToggleFineBrowContour={handleToggleFineBrowContour}
                      insertBrowPointMode={insertBrowPointMode}
                      onToggleInsertBrowPointMode={handleToggleInsertBrowPointMode}
                      onAddBrowContourAnchor={handlePanelAddBrowAnchor}
                      onRemoveBrowContourAnchor={handleRemoveBrowContourAnchor}
                      glassesSymmetric={glassesSymmetric}
                      onToggleGlassesSymmetric={handleToggleGlassesSymmetric}
                      isolateGlassesLayer={isolateGlassesLayer}
                      onToggleIsolateGlassesLayer={handleToggleIsolateGlassesLayer}
                      bodyRig={bodyRig}
                      bodyDragMode={bodyDragMode}
                      onSetBodyDragMode={setBodyDragMode}
                      onResetBodyIk={handleResetBodyIk}
                      onResetBodyRigToFace={handleResetBodyRigToFace}
                      onOpenHandStudio={handleOpenHandStudioFromPanel}
                      selectedBodyAnchorId={selectedBodyAnchorId}
                      onSelectBodyAnchorId={handlePanelSelectBodyAnchorId}
                      selectionLocked={anchorSelectionLocked}
                      onToggleSelectionLocked={handleToggleSelectionLocked}
                      secondaryAnchorKey={secondaryAnchorKey}
                      onSelectSecondaryAnchorKey={handleSelectSecondaryAnchorFromPanel}
                      pickingSecondaryMode={pickingSecondaryMode}
                      onTogglePickingSecondaryMode={handleTogglePickingSecondary}
                      multiInsertCount={multiInsertCount}
                      onChangeMultiInsertCount={setMultiInsertCount}
                      onInsertMultipleBetweenPoints={handleInsertMultipleBetweenPoints}
                      compatibleSecondaryKeys={compatibleSecondaryKeys}
                      maxMultiInsertable={maxMultiInsertable}
                      onAddHairAnchor={handleAddHairAnchor}
                      onRemoveHairAnchor={handleRemoveHairAnchor}
                      onResetHairAnchors={handleResetHairAnchors}
                      onUpdateHairSway={handleUpdateHairSway}
                      insertFacePointMode={insertFacePointMode}
                      onToggleInsertFacePointMode={handleToggleInsertFacePointMode}
                      onAddFaceAnchor={handlePanelAddFaceAnchor}
                      onRemoveFaceAnchor={handleRemoveFaceAnchor}
                      onResetFaceAnchors={handleResetFaceAnchors}
                      onScaleFace={handleScaleFace}
                      onUpdateFaceWarpParams={handleUpdateFaceWarpParams}
                      onUpdateHeadSphere={handleUpdateHeadSphere}
                      onAutoFitHeadCapsuleMediaPipe={handleAutoFitHeadCapsuleMediaPipe}
                      mediaPipeFitting={mediaPipeFitting}
                      mediaPipeStatus={mediaPipeStatus}
                      onAutoDetectEyesMediaPipe={handleAutoDetectEyesMediaPipe}
                      mediaPipeEyeFitting={mediaPipeEyeFitting}
                      mediaPipeEyeStatus={mediaPipeEyeStatus}
                      headTurnDebug={headTurnDebug}
                      onUpdateHeadTurnDebug={handleUpdateHeadTurnDebug}
                      freezeImageSway={freezeAnchorSway}
                      onToggleFreezeImageSway={handleToggleFreezeAnchorSway}
                      showMeshOverlay={showAnchorMeshOverlay}
                      onToggleShowMeshOverlay={handleToggleShowAnchorMeshOverlay}
                      previewSpeakingDeform={previewSpeakingDeform}
                      onTogglePreviewSpeakingDeform={handleTogglePreviewSpeakingDeform}
                      isLive={isLive}
                      liveCallStatus={liveCallStatus}
                      isPlayingGeneratedAudio={isPlayingGeneratedAudio}
                      loopAudio={loopAudio}
                      onPlayStopSampleVoice={handlePlaySampleFromPanel}
                      onToggleLoopAudio={handleToggleLoopAudio}
                      onSaveAnchorConfig={handleSaveAnchorFromPanel}
                      anchorSaveNotice={anchorSaveNotice}
                      selectedPresetId={selectedPresetId}
                      onResetPresetAnchors={handleResetToOriginFromPanel}
                      onResetToOrigin={handleResetToOriginFromPanel}
                      onResetSelectedAnchorToOrigin={handleResetSelectedAnchorFromPanel}
                      canUndo={canUndoAnchor}
                      canRedo={canRedoAnchor}
                      onUndo={handleUndoFromPanel}
                      onRedo={handleRedoFromPanel}
                      onDoneEditing={handleDoneEditingFromPanel}
                    />
                  </Suspense>
                </div>
              )}
            </div>

            {stageMode === 'clean' && (
              <CleanModeControls
                audioMode={audioMode}
                handleToggleLiveVideo={handleToggleLiveVideo}
                handleTogglePip={handleTogglePip}
                isLive={isLive}
                isPipActive={isPipActive}
                liveCallError={liveCallError}
                liveCallMuted={liveCallMuted}
                liveCallStatus={liveCallStatus}
                micActive={micActive}
                micError={micError}
                setAudioMode={setAudioMode}
                setLiveCallMuted={setLiveCallMuted}
                stageMicMeterBarRef={stageMicMeterBarRef}
                startLiveAudioCall={startLiveAudioCall}
                startMicrophone={startMicrophone}
                stopLiveAudioCall={stopLiveAudioCall}
                stopMicrophone={stopMicrophone}
              />
            )}

            {/* Live Signal, Mic Input Meter & Mouth Aperture Telemetry (Setup Mode only) */}
            {stageMode === 'setup' && (
            <>
            <StageTelemetry
              audioMode={audioMode}
              liveCallMuted={liveCallMuted}
              liveCallStatus={liveCallStatus}
              micActive={micActive}
              micError={micError}
              setAudioMode={setAudioMode}
              setLiveCallMuted={setLiveCallMuted}
              stageMicDbRef={stageMicDbRef}
              stageMicMeterBarRef={stageMicMeterBarRef}
              startMicrophone={startMicrophone}
              stopMicrophone={stopMicrophone}
              telemetryBarRef={telemetryBarRef}
              telemetryDbRef={telemetryDbRef}
              telemetryHzRef={telemetryHzRef}
              telemetryOpenPctRef={telemetryOpenPctRef}
            />

            {/* Stage Transport & Rig Controls */}
            <StageTransport
              anchorFullscreen={anchorFullscreen}
              avatarScale={avatarScale}
              editingAnchors={editingAnchors}
              handleOpenFullscreenAnchorEditor={handleOpenFullscreenAnchorEditor}
              handleToggleAnchorFullscreen={handleToggleAnchorFullscreen}
              handleToggleEditingAnchors={handleToggleEditingAnchors}
              handleTogglePip={handleTogglePip}
              isPipActive={isPipActive}
              isRecording={isRecording}
              previewSpeakingDeform={previewSpeakingDeform}
              setAvatarOffsetY={setAvatarOffsetY}
              setAvatarScale={setAvatarScale}
              setAvatarScaleInput={setAvatarScaleInput}
              setHandAnchorStudioSide={setHandAnchorStudioSide}
              setPreviewSpeakingDeform={setPreviewSpeakingDeform}
              setShowHandAnchorStudio={setShowHandAnchorStudio}
              setShowMotionStudio={setShowMotionStudio}
              setSubtitleStyle={setSubtitleStyle}
              setSubtitlesEnabled={setSubtitlesEnabled}
              showHandAnchorStudio={showHandAnchorStudio}
              showMotionStudio={showMotionStudio}
              startRecording={startRecording}
              stopRecording={stopRecording}
              subtitleStyle={subtitleStyle}
              subtitlesEnabled={subtitlesEnabled}
            />

            {/* Compact Quick Speech Test + Expandable Hand Poses */}
            <details className="group mt-3 border-t border-slate-100 pt-2.5">
              <summary className="flex list-none items-center justify-between gap-2 cursor-pointer [&::-webkit-details-marker]:hidden">
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={(e) => {
                      e.preventDefault();
                      stopGeneratedAudioPlayback();
                      const testText = ttsText.trim() || `Hello! This is a live performance test for ${analysis.speciesOrLabel || 'my avatar'}.`;
                      void speakTextWithAvatar(testText, {
                        browserOnly: chatVoiceMode === 'browser',
                        label: 'Performance Quick Test',
                        onNotice: setAnalyzeError,
                      }).catch(() => {});
                    }}
                    className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-700 cursor-pointer whitespace-nowrap"
                  >
                    <Play className="h-3 w-3 fill-current" />
                    {isPlayingGeneratedAudio ? 'Replay Test' : 'Test Speech'}
                  </button>
                  {isPlayingGeneratedAudio && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.preventDefault();
                        stopGeneratedAudioPlayback();
                      }}
                      className="inline-flex min-h-[36px] items-center gap-1 rounded-lg border border-red-200 bg-white px-2.5 py-1.5 text-xs font-medium text-red-700 hover:bg-red-50 cursor-pointer whitespace-nowrap"
                    >
                      <Square className="h-3 w-3 fill-current" />
                      Stop
                    </button>
                  )}
                </div>

                <span className="inline-flex min-h-[36px] items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 whitespace-nowrap">
                  <Hand className="h-3.5 w-3.5 text-slate-500" />
                  Quick Poses
                  <ChevronDown className="h-3.5 w-3.5 text-slate-400 transition-transform duration-150 group-open:rotate-180" />
                </span>
              </summary>

              <div className="mt-2.5 grid grid-cols-4 gap-1.5">
                {[
                  { id: 'open-palm' as HandPoseClass, label: 'Open', zh: '张开' },
                  { id: 'fist' as HandPoseClass, label: 'Fist', zh: '握拳' },
                  { id: 'victory' as HandPoseClass, label: 'Victory', zh: 'V手势' },
                  { id: 'thumbs-up' as HandPoseClass, label: 'Thumbs', zh: '点赞' },
                  { id: 'ok' as HandPoseClass, label: 'OK', zh: 'OK' },
                  { id: 'rock' as HandPoseClass, label: 'Rock', zh: '摇滚' },
                  { id: 'gun' as HandPoseClass, label: 'Gun', zh: '手枪' },
                  { id: 'spread' as HandPoseClass, label: 'Spread', zh: '大张开' },
                ].map((hp) => (
                  <button
                    key={hp.id}
                    type="button"
                    onClick={() => applyPresetHandPoseToRig(hp.id)}
                    className="min-h-[36px] rounded-md border border-slate-200 bg-slate-50/70 px-2 py-1 text-[11px] font-medium text-slate-700 hover:border-blue-400 hover:bg-blue-50 transition-colors cursor-pointer whitespace-nowrap text-center"
                  >
                    {hp.zh}
                  </button>
                ))}
              </div>
            </details>

            {(isConvertingRecording || recordedClipUrl) && (
              <div className="mt-3 space-y-2 border-t border-slate-100 pt-3">
                {isConvertingRecording ? (
                  <div className="flex items-center gap-2 text-xs font-medium text-blue-700">
                    <RefreshCw className="h-3.5 w-3.5 animate-spin" />
                    <span>Converting recorded clip to universal MP4 ({formatDuration(recordingSec)})...</span>
                  </div>
                ) : (
                  recordedClipUrl && (
                    <div className="flex flex-wrap items-center justify-between gap-2.5">
                      <div className="text-xs font-medium text-slate-700 tabular-nums">
                        {recordedClipExt.toUpperCase()} ready · {formatDuration(recordingSec)}
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            handleShareVideo(
                              recordedClipUrl,
                              `voxframe-${selectedPresetId}.${recordedClipExt}`,
                              recordedClipMime
                            )
                          }
                          className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-700 whitespace-nowrap cursor-pointer"
                        >
                          <Share2 className="h-3.5 w-3.5" />
                          一键分享视频
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            handleDownloadFile(
                              recordedClipUrl,
                              `voxframe-${selectedPresetId}.${recordedClipExt}`
                            )
                          }
                          className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-800 whitespace-nowrap cursor-pointer"
                        >
                          <Download className="h-3.5 w-3.5" />
                          Download {recordedClipExt.toUpperCase()}
                        </button>
                      </div>
                    </div>
                  )
                )}
                {videoShareNotice && (
                  <p className="text-[11px] font-medium text-emerald-700">{videoShareNotice}</p>
                )}
              </div>
            )}
            </>
            )}
          </div>

          {/* Right Column: Unified Domain-First Studio Workbench (7 cols, Setup Mode only) */}
          {stageMode === 'setup' && (
          <div id="studio-workbench" className="lg:col-span-7 scroll-mt-14">
            <div className="overflow-hidden rounded-xl border border-slate-200/90 bg-white">
              {/* Workbench Workspace Switcher */}
              <WorkbenchSwitcher
                avatarExpression={avatarExpression}
                avatarScale={avatarScale}
                eyebrowRaise={eyebrowRaise}
                isLiveRef={isLiveRef}
                setOralDebugActive={setOralDebugActive}
                setStudioInspectorTab={setStudioInspectorTab}
                studioInspectorTab={studioInspectorTab}
              />


            {/* 校准 Tab: 素材与人像 / 口型动力学 / 眼眉镜 / 角色档案 */}
            {studioInspectorTab === 'cast' && (
              <CastTab
                activeAnchorConfig={activeAnchorConfig}
                activeSavedPortraitId={activeSavedPortraitId}
                analysis={analysis}
                analyzeError={analyzeError}
                anchorConfigName={anchorConfigName}
                anchorImportInputRef={anchorImportInputRef}
                anchorSaveNotice={anchorSaveNotice}
                autoDetectMouth={autoDetectMouth}
                bufferRef={bufferRef}
                closedEyeAlignNote={closedEyeAlignNote}
                closedEyeName={closedEyeName}
                defaultAnchorId={defaultAnchorId}
                glassesSymmetric={glassesSymmetric}
                handleApplyEyeMaskPreset={handleApplyEyeMaskPreset}
                handleApplyEyebrowPreset={handleApplyEyebrowPreset}
                handleApplyGlassesPreset={handleApplyGlassesPreset}
                handleApplySavedAnchor={handleApplySavedAnchor}
                handleApplySavedPortrait={handleApplySavedPortrait}
                handleAutoAdaptEyeOcclusionFromPerspective={handleAutoAdaptEyeOcclusionFromPerspective}
                handleAutoEstimateMouthPerspective={handleAutoEstimateMouthPerspective}
                handleChangeMouthStyle={handleChangeMouthStyle}
                handleChangePupilSymmetry={handleChangePupilSymmetry}
                handleClosedEyeUpload={handleClosedEyeUpload}
                handleDeleteSavedAnchor={handleDeleteSavedAnchor}
                handleDeleteSavedPortrait={handleDeleteSavedPortrait}
                handleDownloadCurrentPic={handleDownloadCurrentPic}
                handleExportAnchorJson={handleExportAnchorJson}
                handleImportAnchorJson={handleImportAnchorJson}
                handlePhotoUpload={handlePhotoUpload}
                handleReanalyzeCurrent={handleReanalyzeCurrent}
                handleResetEyeCustomization={handleResetEyeCustomization}
                handleResetEyebrowConfig={handleResetEyebrowConfig}
                handleResetGlassesConfig={handleResetGlassesConfig}
                handleSaveAnchorConfig={handleSaveAnchorConfig}
                handleSaveUploadedPortrait={handleSaveUploadedPortrait}
                handleSelectPreset={handleSelectPreset}
                handleSetIrisScale={handleSetIrisScale}
                handleToggleAutoDetectMouth={handleToggleAutoDetectMouth}
                handleToggleDefaultAnchor={handleToggleDefaultAnchor}
                handleToggleMouthPerspective={handleToggleMouthPerspective}
                handleToggleSyncBothEyes={handleToggleSyncBothEyes}
                handleUpdateEyeCustomConfig={handleUpdateEyeCustomConfig}
                handleUpdateEyeMaskShape={handleUpdateEyeMaskShape}
                handleUpdateEyePerspectiveOcclusion={handleUpdateEyePerspectiveOcclusion}
                handleUpdateEyebrowConfig={handleUpdateEyebrowConfig}
                handleUpdateGlassesConfig={handleUpdateGlassesConfig}
                handleUpdateMouthPerspective={handleUpdateMouthPerspective}
                handleUpdateSymmetricPupilPosition={handleUpdateSymmetricPupilPosition}
                horizontalSensitivity={horizontalSensitivity}
                horizontalSensitivityInput={horizontalSensitivityInput}
                irisScaleTarget={irisScaleTarget}
                isAnalyzingFace={isAnalyzingFace}
                isDraggingFile={isDraggingFile}
                isLiveRef={isLiveRef}
                isSavingPortrait={isSavingPortrait}
                isolateGlassesLayer={isolateGlassesLayer}
                landmarks={landmarks}
                landmarksRef={landmarksRef}
                mouthDamping={mouthDamping}
                mouthResponse={mouthResponse}
                occlusionEditSide={occlusionEditSide}
                portraitSaveName={portraitSaveName}
                portraitSaveNotice={portraitSaveNotice}
                previewEyeInEditor={previewEyeInEditor}
                previewMaxClosureRef={previewMaxClosureRef}
                pupilSymmetry={pupilSymmetry}
                savedAnchors={savedAnchors}
                savedPortraits={savedPortraits}
                selectedPresetId={selectedPresetId}
                sensitivity={sensitivity}
                sensitivityInput={sensitivityInput}
                setAnchorConfigName={setAnchorConfigName}
                setAvatarOffsetY={setAvatarOffsetY}
                setAvatarProfileModalTab={setAvatarProfileModalTab}
                setAvatarScale={setAvatarScale}
                setAvatarScaleInput={setAvatarScaleInput}
                setBackdropMode={setBackdropMode}
                setEditingAnchors={setEditingAnchors}
                setEyebrowRaise={setEyebrowRaise}
                setGlassesSymmetric={setGlassesSymmetric}
                setHorizontalSensitivity={setHorizontalSensitivity}
                setHorizontalSensitivityInput={setHorizontalSensitivityInput}
                setIrisScaleTarget={setIrisScaleTarget}
                setIsDraggingFile={setIsDraggingFile}
                setIsolateGlassesLayer={setIsolateGlassesLayer}
                setLandmarks={setLandmarks}
                setMouthDamping={setMouthDamping}
                setMouthResponse={setMouthResponse}
                setOcclusionEditSide={setOcclusionEditSide}
                setOralDebugActive={setOralDebugActive}
                setPortraitSaveName={setPortraitSaveName}
                setPreviewEyeInEditor={setPreviewEyeInEditor}
                setPreviewMaxClosure={setPreviewMaxClosure}
                setSensitivity={setSensitivity}
                setSensitivityInput={setSensitivityInput}
                setShowAvatarProfileModal={setShowAvatarProfileModal}
                setShowSavedAnchors={setShowSavedAnchors}
                setSmoothing={setSmoothing}
                setStudioInspectorTab={setStudioInspectorTab}
                setTeethBalance={setTeethBalance}
                setTeethGap={setTeethGap}
                setVerticalSensitivity={setVerticalSensitivity}
                setVerticalSensitivityInput={setVerticalSensitivityInput}
                setVisualLeadFrames={setVisualLeadFrames}
                setVisualLeadInput={setVisualLeadInput}
                showSavedAnchors={showSavedAnchors}
                smoothing={smoothing}
                standbyOcularVersionRef={standbyOcularVersionRef}
                verticalSensitivity={verticalSensitivity}
                verticalSensitivityInput={verticalSensitivityInput}
                visualLeadFrames={visualLeadFrames}
                visualLeadInput={visualLeadInput}
              />
            )}

            {/* 口齿舌头 Tab: 嘴型与预览 / 音素微调 / 牙齿 / 口腔外观与舌头 / 表达专项 / 调试姿态 */}
            {studioInspectorTab === 'oral' && (
              <Suspense fallback={null}>
                <OralDebugStudio
                  mouthStyle={analysis.mouthStyle}
                  onChangeMouthStyle={handleChangeMouthStyle}
                  teethBalance={teethBalance}
                  onChangeTeethBalance={setTeethBalance}
                  teethGap={teethGap}
                  onChangeTeethGap={setTeethGap}
                  dentalConfig={dentalConfig}
                  onChangeDentalConfig={(next: DentalArchConfig) => {
                    dentalConfigRef.current = next;
                    oralDebugVersionRef.current += 1;
                    standbyOcularVersionRef.current += 1;
                    setDentalConfig(next);
                  }}
                  mouthExpressiveConfig={mouthExpressiveConfig}
                  onChangeMouthExpressiveConfig={handleChangeMouthExpressiveConfig}
                  oralDebugActive={oralDebugActive}
                  onToggleOralDebugActive={handleToggleOralDebugActive}
                  oralDebugAutoCycle={oralDebugAutoCycle}
                  onToggleOralDebugAutoCycle={handleToggleOralDebugAutoCycle}
                  oralParams={oralDebugParams}
                  onChangeOralParams={handleChangeOralParams}
                  isLive={isLive}
                  sourceCanvasRef={canvasRef}
                  landmarks={landmarks}
                  onSpeakSampleText={(text: string) => {
                    stopGeneratedAudioPlayback();
                    void speakTextWithAvatar(text, {
                      browserOnly: chatVoiceMode === 'browser',
                      label: '音素口型试听',
                      onNotice: setAnalyzeError,
                    }).catch(() => {
                      speakWithBrowserFallback(text);
                    });
                  }}
                  portraitGeometry={portraitGeometry}
                  buildCurrentLipSyncShape={buildCurrentLipSyncShapePayload}
                  onDownloadLipSyncShapeJson={handleDownloadLipSyncShapeJson}
                  onApplyLipSyncShape={applyParsedLipSyncShape}
                  onResetLipSyncShapeToDefault={handleResetLipSyncShapeToDefault}
                />
              </Suspense>
            )}

            {/* Voice & Audio Tab: Speech Source, Live Call, Chat, AI Script, Audio File & EQ */}
            {studioInspectorTab === 'voice' && (
              <VoiceTab
                analysis={analysis}
                audioFileName={audioFileName}
                audioFileUrl={audioFileUrl}
                audioMode={audioMode}
                avatarSentences={avatarSentences}
                browserPitch={browserPitch}
                browserRate={browserRate}
                browserVoices={browserVoices}
                cameraActive={cameraActive}
                cameraError={cameraError}
                cameraFacing={cameraFacing}
                cameraVideoRef={cameraVideoRef}
                chatError={chatError}
                chatInput={chatInput}
                chatMessages={chatMessages}
                chatScrollRef={chatScrollRef}
                chatVoiceMode={chatVoiceMode}
                defaultLanguage={defaultLanguage}
                flipCameraFacing={flipCameraFacing}
                handleApplyEditedUploadedSubtitles={handleApplyEditedUploadedSubtitles}
                handleAudioFileUpload={handleAudioFileUpload}
                handleDefaultLanguageChange={handleDefaultLanguageChange}
                handleDownloadUploadedSrt={handleDownloadUploadedSrt}
                handleModeChange={handleModeChange}
                handlePlayUploadedAudio={handlePlayUploadedAudio}
                handleSelectPlaybackSpeed={handleSelectPlaybackSpeed}
                handleSendChatMessage={handleSendChatMessage}
                handleSendLiveCallText={handleSendLiveCallText}
                handleSpeakTts={handleSpeakTts}
                injectHesitationScript={injectHesitationScript}
                isChatThinking={isChatThinking}
                isGeneratingTts={isGeneratingTts}
                isPlayingGeneratedAudio={isPlayingGeneratedAudio}
                isTranscribingSubtitles={isTranscribingSubtitles}
                latestAudioSourceRef={latestAudioSourceRef}
                liveCallError={liveCallError}
                liveCallMicMeterBarRef={liveCallMicMeterBarRef}
                liveCallMuted={liveCallMuted}
                liveCallSearchingQuery={liveCallSearchingQuery}
                liveCallSources={liveCallSources}
                liveCallStatus={liveCallStatus}
                liveCallTextInput={liveCallTextInput}
                loopAudio={loopAudio}
                micActive={micActive}
                micError={micError}
                playbackTimelineRef={playbackTimelineRef}
                selectedBrowserVoiceUri={selectedBrowserVoiceUri}
                setBrowserPitch={setBrowserPitch}
                setBrowserRate={setBrowserRate}
                setChatError={setChatError}
                setChatInput={setChatInput}
                setChatMessages={setChatMessages}
                setChatVoiceMode={setChatVoiceMode}
                setLiveCallMuted={setLiveCallMuted}
                setLiveCallTextInput={setLiveCallTextInput}
                setLoopAudio={setLoopAudio}
                setSelectedBrowserVoiceUri={setSelectedBrowserVoiceUri}
                setShowVoiceTimbre={setShowVoiceTimbre}
                setTtsError={setTtsError}
                setTtsStyle={setTtsStyle}
                setTtsText={setTtsText}
                setTtsVoice={setTtsVoice}
                setVoiceTimbre={setVoiceTimbre}
                setWebSearchEnabled={setWebSearchEnabled}
                showVoiceTimbre={showVoiceTimbre}
                speakTextWithAvatar={speakTextWithAvatar}
                speakWithBrowserFallback={speakWithBrowserFallback}
                speechPlaybackSpeed={speechPlaybackSpeed}
                startLiveAudioCall={startLiveAudioCall}
                startMicrophone={startMicrophone}
                stopCameraStream={stopCameraStream}
                stopGeneratedAudioPlayback={stopGeneratedAudioPlayback}
                stopLiveAudioCall={stopLiveAudioCall}
                stopMicrophone={stopMicrophone}
                subtitleGenError={subtitleGenError}
                toggleCameraStream={toggleCameraStream}
                transcribeAudioForSubtitles={transcribeAudioForSubtitles}
                ttsError={ttsError}
                ttsStyle={ttsStyle}
                ttsText={ttsText}
                ttsVoice={ttsVoice}
                uploadedSubtitleSchedule={uploadedSubtitleSchedule}
                voiceTimbre={voiceTimbre}
                webSearchEnabled={webSearchEnabled}
                voiceProvider={voiceProvider}
                onVoiceProviderChange={handleVoiceProviderChange}
                elevenLabsSettings={elevenLabsSettings}
                onElevenLabsSettingsChange={handleElevenLabsSettingsChange}
                onTestElevenLabsVoice={handleTestElevenLabsVoice}
              />
            )}

            {/* 表演 Tab: 表情与眼神 / 特效与舞台 / 身体骨骼与动作 */}
            {studioInspectorTab === 'performance' && (
              <PerformanceTab
                activeAnimationId={activeAnimationId}
                activeGestureLabelRef={activeGestureLabelRef}
                analysis={analysis}
                animationLoopMode={animationLoopMode}
                applyEmotionOcularJsonText={applyEmotionOcularJsonText}
                autoExpression={autoExpression}
                avatarEmotionIntensityRef={avatarEmotionIntensityRef}
                avatarExpression={avatarExpression}
                avatarExpressionRef={avatarExpressionRef}
                avatarScale={avatarScale}
                bodyMotionEnabled={bodyMotionEnabled}
                bodyMotionIntensity={bodyMotionIntensity}
                bodyMotionMode={bodyMotionMode}
                bodyRig={bodyRig}
                bodyRigNotice={bodyRigNotice}
                browLidCoupling={browLidCoupling}
                characterAnimations={characterAnimations}
                chatVoiceMode={chatVoiceMode}
                configEmotionId={configEmotionId}
                copiedRules={copiedRules}
                customStageBgUrl={customStageBgUrl}
                editingAnchors={editingAnchors}
                emotionAiContext={emotionAiContext}
                emotionAiRule={emotionAiRule}
                emotionAiScope={emotionAiScope}
                emotionAiSummary={emotionAiSummary}
                emotionJsonError={emotionJsonError}
                emotionJsonFileInputRef={emotionJsonFileInputRef}
                emotionJsonNotice={emotionJsonNotice}
                emotionJsonText={emotionJsonText}
                emotionOcularMap={emotionOcularMap}
                emotionTransitionMs={emotionTransitionMs}
                externalDriveError={externalDriveError}
                externalDriveFrame={externalDriveFrame}
                externalDriveJson={externalDriveJson}
                eyebrowRaise={eyebrowRaise}
                gestureIntensity={gestureIntensity}
                gesturesEnabled={gesturesEnabled}
                handleApplyExternalDriveJson={handleApplyExternalDriveJson}
                handleApplyEyeMotionPreset={handleApplyEyeMotionPreset}
                handleCopyPromptRules={handleCopyPromptRules}
                handleDetectBodyRig={handleDetectBodyRig}
                handleEmotionOcularJsonFile={handleEmotionOcularJsonFile}
                handleExportBodyRigJson={handleExportBodyRigJson}
                handleExportEmotionOcularJson={handleExportEmotionOcularJson}
                handleGenerateEmotionOcularWithAi={handleGenerateEmotionOcularWithAi}
                handleResetEyeMotionConfig={handleResetEyeMotionConfig}
                handleUpdateEyeMotionConfig={handleUpdateEyeMotionConfig}
                handleUpdateEyebrowConfig={handleUpdateEyebrowConfig}
                heartbeatBpm={heartbeatBpm}
                heartbeatEnabled={heartbeatEnabled}
                isDetectingBodyRig={isDetectingBodyRig}
                isGeneratingEmotionJson={isGeneratingEmotionJson}
                isLive={isLive}
                isPlayingGeneratedAudio={isPlayingGeneratedAudio}
                landmarks={landmarks}
                lastEmotionUpdateTimeRef={lastEmotionUpdateTimeRef}
                liveBpmTextRef={liveBpmTextRef}
                manualGestureOverride={manualGestureOverride}
                modalBorderTransparency={modalBorderTransparency}
                previewEmotionMappingOnStage={previewEmotionMappingOnStage}
                setActiveAnimationId={setActiveAnimationId}
                setAnalyzeError={setAnalyzeError}
                setAnchorEditTarget={setAnchorEditTarget}
                setAnchorOrganTab={setAnchorOrganTab}
                setAnimationLoopMode={setAnimationLoopMode}
                setAutoExpression={setAutoExpression}
                setAvatarEmotionIntensity={setAvatarEmotionIntensity}
                setAvatarExpression={setAvatarExpression}
                setAvatarScale={setAvatarScale}
                setAvatarScaleInput={setAvatarScaleInput}
                setBodyMotionEnabled={setBodyMotionEnabled}
                setBodyMotionIntensity={setBodyMotionIntensity}
                setBodyMotionMode={setBodyMotionMode}
                setBodyRig={setBodyRig}
                setBrowLidCoupling={setBrowLidCoupling}
                setConfigEmotionId={setConfigEmotionId}
                setCustomStageBgUrl={setCustomStageBgUrl}
                setEditingAnchors={setEditingAnchors}
                setEmotionAiContext={setEmotionAiContext}
                setEmotionAiRule={setEmotionAiRule}
                setEmotionAiScope={setEmotionAiScope}
                setEmotionJsonError={setEmotionJsonError}
                setEmotionJsonNotice={setEmotionJsonNotice}
                setEmotionJsonText={setEmotionJsonText}
                setEmotionOcularMap={setEmotionOcularMap}
                setEmotionTransitionMs={setEmotionTransitionMs}
                setExternalDriveFrame={setExternalDriveFrame}
                setExternalDriveJson={setExternalDriveJson}
                setEyebrowRaise={setEyebrowRaise}
                setGestureIntensity={setGestureIntensity}
                setGesturesEnabled={setGesturesEnabled}
                setHandAnchorStudioSide={setHandAnchorStudioSide}
                setHeartbeatBpm={setHeartbeatBpm}
                setHeartbeatEnabled={setHeartbeatEnabled}
                setManualGestureOverride={setManualGestureOverride}
                setModalBorderTransparency={setModalBorderTransparency}
                setPreviewEmotionMappingOnStage={setPreviewEmotionMappingOnStage}
                setSelectedAnchorKey={setSelectedAnchorKey}
                setShowBodySkeleton={setShowBodySkeleton}
                setShowEmotionJsonAiPanel={setShowEmotionJsonAiPanel}
                setShowEmotionRealismAdvanced={setShowEmotionRealismAdvanced}
                setShowExternalDrivePanel={setShowExternalDrivePanel}
                setShowHandAnchorStudio={setShowHandAnchorStudio}
                setShowMotionStudio={setShowMotionStudio}
                setShowPromptPreview={setShowPromptPreview}
                setVfxMode={setVfxMode}
                showBodySkeleton={showBodySkeleton}
                showEmotionJsonAiPanel={showEmotionJsonAiPanel}
                showEmotionRealismAdvanced={showEmotionRealismAdvanced}
                showExternalDrivePanel={showExternalDrivePanel}
                showPromptPreview={showPromptPreview}
                speakTextWithAvatar={speakTextWithAvatar}
                standbyOcularVersionRef={standbyOcularVersionRef}
                stopGeneratedAudioPlayback={stopGeneratedAudioPlayback}
                targetEmotionIntensityRef={targetEmotionIntensityRef}
                ttsText={ttsText}
                vfxMode={vfxMode}
              />
              )}

              {/* Export Tab: 25fps CFR Synced MP4 Export & Sync Check */}
              {studioInspectorTab === 'export' && (
                <ExportTab
                  audioMode={audioMode}
                  audioOffsetSec={audioOffsetSec}
                  handleDownloadFile={handleDownloadFile}
                  handleExportSynced25fpsMp4={handleExportSynced25fpsMp4}
                  handleReMuxWithOffset={handleReMuxWithOffset}
                  handleRunSyncCheck={handleRunSyncCheck}
                  handleShareVideo={handleShareVideo}
                  hasExportableAudio={hasExportableAudio}
                  isCheckingSync={isCheckingSync}
                  isSyncExporting={isSyncExporting}
                  overlapFrames={overlapFrames}
                  segmentFrames={segmentFrames}
                  selectedPresetId={selectedPresetId}
                  setAudioOffsetSec={setAudioOffsetSec}
                  setOverlapFrames={setOverlapFrames}
                  setSegmentFrames={setSegmentFrames}
                  syncExportError={syncExportError}
                  syncExportProgress={syncExportProgress}
                  syncExportResult={syncExportResult}
                  ttsText={ttsText}
                />
              )}
            </div>
          </div>
          )}
        </section>

        {/* Google Meet Broadcast Workspace & Guide (Setup Mode only) */}
        {stageMode === 'setup' && (
        <MeetSection
          handleTogglePip={handleTogglePip}
          isLive={isLive}
          isPipActive={isPipActive}
        />
        )}
      </main>

      {/* Fixed Mobile Bottom Thumb-Zone Navigation Bar (Setup Mode only) */}
      {stageMode === 'setup' && (
      <MobileBottomNav
        isLiveRef={isLiveRef}
        setOralDebugActive={setOralDebugActive}
        setStudioInspectorTab={setStudioInspectorTab}
        studioInspectorTab={studioInspectorTab}
      />
      )}
      {showSetupAuthModal && (
        <SetupAuthModal
          handleSubmitSetupAuth={handleSubmitSetupAuth}
          setSetupAuthAnswer={setSetupAuthAnswer}
          setSetupAuthError={setSetupAuthError}
          setShowSetupAuthModal={setShowSetupAuthModal}
          setupAuthAnswer={setupAuthAnswer}
          setupAuthError={setupAuthError}
        />
      )}
      {showAvatarProfileModal && (
        <Suspense fallback={null}>
          <AvatarProfileStudioModal
            isOpen={showAvatarProfileModal}
            onClose={() => setShowAvatarProfileModal(false)}
            initialTab={avatarProfileModalTab}
            currentProfile={buildCurrentAvatarProfilePayload(false)}
            promptBaselineProfile={buildCurrentAvatarProfilePayload(true)}
            portraitGeometry={portraitGeometry}
            onDownloadCroppedSquareImage={handleDownloadCroppedSquareImage}
            onExportAvatarJson={handleExportAnchorJson}
            onApplyParsedProfile={(res, opts) => {
              applyParsedAvatarProfile(res, opts);
            }}
            modalBorderTransparency={modalBorderTransparency}
          />
        </Suspense>
      )}
      {showHandAnchorStudio && (
        <Suspense fallback={null}>
          <HandAnchorStudioModal
            isOpen={showHandAnchorStudio}
            onClose={() => setShowHandAnchorStudio(false)}
            initialSide={handAnchorStudioSide}
            bodyRig={bodyRig}
            landmarks={landmarks}
            sourceCanvas={bufferRef.current?.buffer}
            portraitSrc={portraitSrc}
            speciesOrLabel={analysis.speciesOrLabel}
            onChangeBodyRig={setBodyRig}
            fadeMode={fadeMode}
            fadeProtagonist={fadeMode === 'subject'}
            protagonistOpacity={protagonistOpacity}
            anchorOpacity={anchorFadeOpacity}
            onSetFadeMode={setFadeMode}
            onToggleFadeProtagonist={() =>
              setFadeMode((m) => (m === 'subject' ? 'off' : 'subject'))
            }
            onChangeProtagonistOpacity={setProtagonistOpacity}
            onChangeAnchorOpacity={setAnchorFadeOpacity}
            modalBorderTransparency={modalBorderTransparency}
          />
        </Suspense>
      )}
      {showMotionStudio && (
        <Suspense fallback={null}>
          <MotionChoreographyStudioModal
            isOpen={showMotionStudio}
            onClose={() => setShowMotionStudio(false)}
            bodyRig={bodyRig}
            bodySegCache={bodySegCacheRef.current}
            sourceCanvas={bufferRef.current?.buffer}
            sourcePixels={bufferRef.current?.pixels}
            eyelidColorLeft={bufferRef.current?.eyelidColorLeft}
            eyelidColorRight={bufferRef.current?.eyelidColorRight}
            skinLuminance={bufferRef.current?.skinLuminance}
            armRig={bufferRef.current?.armRig}
            landmarks={landmarks}
            mouthStyle={analysis.mouthStyle}
            dentalConfig={dentalConfig}
            mouthExpressiveConfig={mouthExpressiveConfig}
            avatarScale={avatarScale}
            avatarOffsetY={avatarOffsetY}
            backdropMode={backdropMode}
            speciesOrLabel={analysis.speciesOrLabel}
            subjectType={analysis.subjectType}
            animations={characterAnimations}
            activeAnimationId={activeAnimationId}
            onUpdateAnimations={setCharacterAnimations}
            onSelectActiveAnimation={setActiveAnimationId}
            modalBorderTransparency={modalBorderTransparency}
          />
        </Suspense>
      )}
      {showQuickSwitcherModal && (
        <Suspense fallback={null}>
          <AvatarStageQuickSwitcherModal
            isOpen={showQuickSwitcherModal}
            onClose={() => setShowQuickSwitcherModal(false)}
            presets={AVATAR_PRESETS}
            selectedPresetId={selectedPresetId}
            savedAnchors={savedAnchors}
            activeAnchorConfigId={activeAnchorConfigId}
            savedPortraits={savedPortraits}
            activeSavedPortraitId={activeSavedPortraitId}
            currentPortraitSrc={portraitSrc}
            currentSpeciesOrLabel={analysis.speciesOrLabel}
            onSelectPreset={handleSelectPreset}
            onSelectSavedAnchor={(cfg) => handleApplySavedAnchor(cfg)}
            onSelectSavedPortrait={handleApplySavedPortrait}
            onSaveCurrentProfile={handleQuickSaveFullProfile}
            onUploadPortraitFile={handlePhotoUpload}
            backdropMode={backdropMode}
            onSelectBackdropMode={setBackdropMode}
            isolateSubjectCutout={isolateSubjectCutout}
            onToggleIsolateSubjectCutout={setIsolateSubjectCutout}
            customStageBgUrl={customStageBgUrl}
            onSetCustomStageBgUrl={(url) => {
              setCustomStageBgUrl(url);
              try {
                if (url) localStorage.setItem('voxframe-custom-stage-bg', url);
                else localStorage.removeItem('voxframe-custom-stage-bg');
              } catch {
                // Ignore storage errors
              }
            }}
            modalBorderTransparency={modalBorderTransparency}
          />
        </Suspense>
      )}

      {/* Always-visible live mirror of the real render canvas while tuning any parameter */}
      <StickyPreview sourceCanvasRef={canvasRef} landmarks={landmarks} />
    </div>
  );
}
