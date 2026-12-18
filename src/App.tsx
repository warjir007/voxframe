import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowUp,
  AudioLines,
  Captions,
  Check,
  CheckCircle2,
  ChevronDown,
  Code2,
  Copy,
  Crosshair,
  Download,
  ExternalLink,
  Eye,
  Glasses,
  Shield,
  FileAudio,
  FileDown,
  FileUp,
  Film,
  Globe,
  Grid3x3,
  Hand,
  HeartPulse,
  ImagePlus,
  Lock,
  Maximize2,
  MessageSquare,
  Mic,
  MicOff,
  Minimize2,
  PersonStanding,
  PhoneCall,
  PhoneOff,
  PictureInPicture2,
  Play,
  Pause,
  Redo2,
  RefreshCw,
  Repeat,
  RotateCcw,
  Save,
  Search,
  Send,
  Share2,
  SlidersHorizontal,
  Sparkles,
  Square,
  Star,
  Trash2,
  Undo2,
  Upload,
  Video,
  VideoOff,
  Volume2,
  Waves,
  X,
  ZoomIn,
  ZoomOut,
  Smile,
} from 'lucide-react';
import {
  placeEyeAnchor,
  rotateEyeAnchors,
  rotateMouthAnchors,
  scaleEyeAnchors,
  scaleFaceAnchors,
  scaleIrisAnchors,
  setIrisScaleAnchors,
  syncEyeCircleSubAnchors,
  translateEyeAnchors,
  translateFaceAnchors,
  translateMouthAnchors,
  scaleMouthAnchors,
  ANCHOR_META,
  type AnchorOrganTab,
} from './lib/anchorTransforms';
import {
  DEFAULT_ORAL_DEBUG_POSE,
  MOUTH_STYLE_OPTIONS,
  ORAL_VISEME_PRESETS,
  sampleNaturalOralAutoCycleInto,
  sampleNaturalSpeechPreviewPoseInto,
  type OralDebugPoseParams,
} from './lib/oralPresets';

import {
  buildAvatarProfileJson,
  parseAvatarProfileJson,
  type ParseAvatarProfileResult,
  type PortraitCropGeometry,
} from './lib/avatarProfile';
import {
  adaptDentalConfigForMouthStyle,
  clampDentalArchConfig,
  createDefaultDentalConfig,
} from './lib/dentalConfig';
import {
  applyDynamicSensitivityCurve,
  buildAudioTimeline,
  createEmptyVisemeState,
  sampleTimelineAtInto,
  VISUAL_AUDIO_LEAD_FRAMES_25FPS,
  type PrecomputedAudioTimeline,
} from './lib/audioFeatures';
import {
  applyPhonemesToAudioTimeline,
  buildSpeechVisemeSchedule,
  sampleSpeechScheduleInto,
  type SpeechPlaybackTracker,
} from './lib/phonemeVisemes';
import {
  computeSquareCoverCrop,
  preparePortraitBuffer,
  renderLipSyncFrame,
  sampleCleanEyelidColors,
  sampleLuminanceAt,
  type PreparedPortrait,
} from './lib/lipSyncRenderer';
import {
  computeSegmentedVisemeTrack,
  encodeAudioBufferToWav,
  EXPORT_FPS,
  parsePcm16Wav,
} from './lib/segmentedExport';
import {
  alignLipAnchorsToSingleLine,
  applySymmetricPupilPosition,
  clampEyebrowConfig,
  clampEyeCustomConfig,
  clampMouthExpressiveConfig,
  clampMouthPerspectiveConfig,
  clearDerivedInnerLipAnchors,
  cloneLandmarks,
  createCompactThumbnail,
  DEFAULT_BIG_LAUGH_CONFIG,
  DEFAULT_EYE_CUSTOM_CONFIG,
  DEFAULT_EYE_RADIUS_NORM,
  DEFAULT_EYEBROW_CONFIG,
  DEFAULT_EYELASH_CONFIG,
  DEFAULT_MOUTH_EXPRESSIVE_CONFIG,
  DEFAULT_MOUTH_PERSPECTIVE_CONFIG,
  DEFAULT_O_PUCKER_CONFIG,
  DEFAULT_PERSPECTIVE_OCCLUSION,
  DEFAULT_THROAT_CONFIG,
  deriveThroatAnchor,
  estimateMouthPerspectiveFromLandmarks,
  EYE_MASK_PRESETS,
  EYEBROW_STYLE_PRESETS,
  EYELASH_STYLE_PRESETS,
  GLASSES_SHAPE_PRESETS,
  clampGlassesConfig,
  clampThroatConfig,
  clampEyeMotionConfig,
  DEFAULT_EYE_MOTION_CONFIG,
  EYE_MOTION_PRESETS,
  deriveDefaultGlassesConfig,
  getEyebrowConfig,
  getEyeCustomConfig,
  getEyeMotionConfig,
  getEyeIrisScale,
  getEyeNormalizedRadius,
  getCompatibleContourKeys,
  getContourMaxInsertable,
  getGlassesConfig,
  getLipAnchorPoint,
  getMouthPerspectiveConfig,
  getThroatConfig,
  insertBrowExtraAnchor,
  insertEyeLidExtraAnchor,
  insertFaceExtraAnchor,
  insertHairExtraAnchor,
  insertHiddenLidExtraAnchor,
  insertLipContourAnchorPair,
  insertLipContourAnchorSingle,
  addPresetOuterLipAnchors,
  resetOuterLipContour,
  insertMultipleAnchorsBetweenPoints,
  loadDefaultAnchorId,
  loadSavedAnchorConfigs,
  MAX_IRIS_SCALE,
  MIN_IRIS_SCALE,
  parseLipAnchorKeyString,
  persistDefaultAnchorId,
  removeAnchorConfig,
  removeBrowExtraAnchor,
  removeEyeLidExtraAnchor,
  removeFaceExtraAnchor,
  removeHairExtraAnchor,
  removeHiddenLidExtraAnchor,
  removeLipContourAnchorPair,
  resetEyeFineContour,
  resetFaceContourAnchors,
  resetHairAnchors,
  resolveFullLandmarks,
  separateCoincidentLipAnchors,
  setLipAnchorPointInPlace,
  syncEyeConfigsConsistent,
  syncSymmetricPupils,
  upsertAnchorConfig,
} from './lib/anchorStorage';
import {
  buildFaceRigMesh,
  createFaceRigDeformState,
  deformFaceRigMesh,
  type FaceRigDeformState,
  type FaceRigMesh,
} from './lib/faceRigMesh';
import { computeHeartbeatState } from './lib/physiologyMotion';
import {
  buildBodySegRigCache,
  buildCharacterDefaultAnimations,
  buildDefaultBodyRigFromFace,
  deriveDefaultArmpitPoint,
  deriveDefaultUpperArmEdgePoint,
  derivePoseHandKeypoints21,
  exportDrivableBodyRigJson,
  getFingerCurlsForPose,
  getFingerJointAnglesForPose,
  normalizeDetectedBodyRig,
  sampleRigAnimationClip,
  type BodySegRigCache,
} from './lib/bodyRigEngine';
import {
  buildGestureSchedule,
  INTENT_LABELS,
  sampleGesturePoseFromSchedule,
  sampleLiveGesturePose,
  type GestureSchedule,
} from './lib/gestureEngine';
import {
  buildExpressionSchedule,
  classifyTextExpression,
  inferAcousticExpression,
  sampleExpressionFromSchedule,
  stripEmotionTags,
  type ExpressionSchedule,
} from './lib/expressionDetector';
import {
  buildEmotionOcularPromptRules,
  clampEmotionOcularMapping,
  computeOcularTargetsInto,
  createEmptyOcularFrameState,
  DEFAULT_EMOTION_OCULAR_MAP,
  OcularSmoother,
  parseEmotionOcularImportJson,
  serializeEmotionOcularConfigJson,
  setCustomEmotionOcularMap,
} from './lib/ocularExpression';
import {
  compressPortraitForStorage,
  loadSavedPortraits,
  removeSavedPortrait,
  upsertSavedPortrait,
} from './lib/portraitStorage';
import {
  applyTimbreToAudioBuffer,
  createVoiceTimbreChain,
  DEFAULT_VOICE_TIMBRE,
  isNeutralTimbre,
  VOICE_TIMBRE_PRESETS,
  type VoiceTimbreChain,
  type VoiceTimbrePreset,
  type VoiceTimbreSettings,
} from './lib/voiceTimbre';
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
} from './lib/subtitleEngine';
import { AVATAR_PRESETS } from './lib/presets';
import type {
  AudioInputMode,
  AvatarChatMessage,
  AvatarExpression,
  AvatarVfxMode,
  BackdropMode,
  BodyMotionConfig,
  BodyMotionMode,
  BodyRigState,
  DefaultLanguage,
  DentalArchConfig,
  EmotionOcularConfigMap,
  EmotionOcularMapping,
  EvaluatedRigAnimation,
  ExternalMotionDriveFrame,
  EyebrowConfig,
  EyebrowRenderMode,
  EyebrowStylePreset,
  EyeCustomConfig,
  EyelashConfig,
  EyelashStyle,
  EyeMaskPreset,
  EyeMaskShape,
  EyeMotionConfig,
  EyeMotionPresetId,
  EyePerspectiveOcclusion,
  FaceAnalysisResult,
  FaceLandmarks,
  GlassesFrameConfig,
  GlassesFrameShapePreset,
  GestureIntent,
  GesturePoseState,
  HandPoseClass,
  MouthExpressiveConfig,
  MouthPerspectiveConfig,
  MouthStyle,
  Point2D,
  PupilSymmetryMode,
  RigAnimationClip,
  SavedAnchorConfig,
  SavedPortrait,
  SearchSource,
  SubjectType,
  SyncExportResult,
  ThroatMotionConfig,
  VisemeTuningEntry,
  VisemeTuningId,
  VoiceOption,
} from './types';
import { ALL_EXPRESSION_OPTIONS, CANVAS_SIZE, CORE_EMOTION_OPTIONS, DEFAULT_LANGUAGE_OPTIONS, DEFAULT_SAMPLE_SCRIPTS, EMOTION_OCULAR_STORAGE_KEY, EMOTION_TRANSITION_STORAGE_KEY, VOICE_OPTIONS } from './app/options';
import { arrayBufferToBase64, base64ToArrayBuffer, downsampleFloat32To16kHz, float32ToPcm16Base64, pcm16Base64ToFloat32 } from './app/audioCodec';
import { fitClosedEyeAlignment, warpClosedEyeCanvas } from './app/closedEyeAlign';
import { DEFAULT_MANUAL_LANDMARKS, cloneBodyRig, formatDuration, resolveInitialAnchorSetup, sanitizeEmotionOcularMap } from './app/defaults';
import { AnchorEditorPanel, AnchorOverlay, AvatarProfileStudioModal, AvatarStageQuickSwitcherModal, HandAnchorStudioModal, MeetPanel, MotionChoreographyStudioModal, OralDebugStudio, preloadAnchorWorkbench } from './app/lazyPanels';
import StickyPreview from './components/StickyPreview';



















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

  const pickVoiceForLanguage = useCallback(
    (voices: SpeechSynthesisVoice[], lang: DefaultLanguage) => {
      if (voices.length === 0) return '';
      if (lang !== 'auto') {
        const prefix = lang.split('-')[0].toLowerCase();
        const exact = voices.find((v) => v.lang.toLowerCase() === lang.toLowerCase());
        if (exact) return exact.voiceURI;
        const partial = voices.find((v) => v.lang.toLowerCase().startsWith(prefix));
        if (partial) return partial.voiceURI;
      }
      const def =
        voices.find((v) => v.lang.startsWith('en') || v.lang.startsWith('zh')) ||
        voices[0];
      return def ? def.voiceURI : '';
    },
    []
  );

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
    try {
      localStorage.setItem('voxframe-modal-border-transparency', String(modalBorderTransparency));
    } catch {}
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
    try {
      localStorage.setItem(EMOTION_OCULAR_STORAGE_KEY, JSON.stringify(emotionOcularMap));
    } catch {
      // Ignore storage quota errors
    }
  }, [emotionOcularMap]);

  useEffect(() => {
    emotionTransitionMsRef.current = emotionTransitionMs;
    standbyOcularVersionRef.current += 1;
    try {
      localStorage.setItem(EMOTION_TRANSITION_STORAGE_KEY, String(emotionTransitionMs));
    } catch {
      // Ignore storage errors
    }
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
    try {
      localStorage.setItem('voxframe-voice-timbre', JSON.stringify(voiceTimbre));
    } catch {
      // Ignore storage errors
    }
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
          const heartbeat =
            isLiveRef.current && heartbeatEnabledRef.current
              ? computeHeartbeatState(timeSec, heartbeatBpmRef.current, openness)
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
            liveCallTurnJustEndedRef.current = true;
            liveCallToolEmotionTurnRef.current = false;
            setLiveCallSearchingQuery(null);
            return;
          }

          if (msg.type === 'turnComplete') {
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
            return;
          }

          if (msg.type === 'audio' && msg.data) {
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

  const loadHighResPortraitImage = async (
    src: string
  ): Promise<HTMLImageElement | null> => {
    if (!src) return null;
    return await new Promise((resolve) => {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () =>
        resolve(img.naturalWidth > 0 && img.naturalHeight > 0 ? img : null);
      img.onerror = () => resolve(null);
      img.src = src;
    });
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

  const refineVisibleHandsOnSquareCanvas = async (
    squareCanvas: HTMLCanvasElement,
    rig: BodyRigState,
    speciesLabel?: string,
    highResImg?: HTMLImageElement | null
  ): Promise<BodyRigState> => {
    if (!rig.hasVisibleArms) return rig;

    const validPoseSet = new Set<HandPoseClass>([
      'neutral',
      'open-palm',
      'fist',
      'pointing',
      'counting',
      'palm-up',
      'waving',
      'chin-touch',
      'pinch',
      'victory',
      'thumbs-up',
      'ok',
      'rock',
      'gun',
      'spread',
    ]);

    const nativeCoverCrop =
      highResImg && highResImg.naturalWidth > 0 && highResImg.naturalHeight > 0
        ? computeSquareCoverCrop(highResImg.naturalWidth, highResImg.naturalHeight)
        : null;
    const useNativeHighRes =
      nativeCoverCrop !== null &&
      highResImg != null &&
      nativeCoverCrop.sw > squareCanvas.width;

    const refineSide = async (
      sideKey: 'leftArm' | 'rightArm'
    ): Promise<BodyRigState['anchors']['leftArm']> => {
      const arm = rig.anchors[sideKey];
      if (!arm.visible && arm.confidence < 0.35) return arm;
      try {
        const palm = arm.palmCenter ?? arm.wrist;
        const handR = Math.max(16, Math.min(135, arm.handRadius ?? 30));
        const foreApproach = {
          x: arm.wrist.x + (arm.elbow.x - arm.wrist.x) * 0.48,
          y: arm.wrist.y + (arm.elbow.y - arm.wrist.y) * 0.48,
        };
        const boxPts: Array<{ x: number; y: number }> = [
          arm.wrist,
          palm,
          foreApproach,
          ...(arm.handKeypoints
            ? [
                arm.handKeypoints.thumbMcp,
                arm.handKeypoints.thumbTip,
                arm.handKeypoints.indexMcp,
                arm.handKeypoints.indexTip,
                arm.handKeypoints.middleTip,
                arm.handKeypoints.ringTip,
                arm.handKeypoints.pinkyMcp,
                arm.handKeypoints.pinkyTip,
              ]
            : []),
        ];
        let bMinX = 1000;
        let bMaxX = 0;
        let bMinY = 1000;
        let bMaxY = 0;
        for (const bp of boxPts) {
          if (bp.x < bMinX) bMinX = bp.x;
          if (bp.x > bMaxX) bMaxX = bp.x;
          if (bp.y < bMinY) bMinY = bp.y;
          if (bp.y > bMaxY) bMaxY = bp.y;
        }
        const cx = (bMinX + bMaxX) * 0.5;
        const cy = (bMinY + bMaxY) * 0.5;
        const unionSpan = Math.max(bMaxX - bMinX, bMaxY - bMinY);
        const cropSpan = Math.max(
          250,
          Math.min(760, Math.max(unionSpan * 1.95, handR * 7.0))
        );
        const cropLeft = Math.max(0, Math.min(1000 - cropSpan, cx - cropSpan * 0.5));
        const cropTop = Math.max(0, Math.min(1000 - cropSpan, cy - cropSpan * 0.5));

        const elbowHint = {
          x: Math.round(((arm.elbow.x - cropLeft) / cropSpan) * 1000),
          y: Math.round(((arm.elbow.y - cropTop) / cropSpan) * 1000),
        };
        const truncHints: string[] = [];
        if (cropLeft <= 1) truncHints.push('left edge (crop left border IS photo left border)');
        else if (bMinX < 65) truncHints.push('left edge');
        if (cropLeft + cropSpan >= 999) {
          truncHints.push('right edge (crop right border IS photo right border)');
        } else if (bMaxX > 935) {
          truncHints.push('right edge');
        }
        if (cropTop <= 1) truncHints.push('top edge (crop top border IS photo top border)');
        else if (bMinY < 65) truncHints.push('top edge');
        if (cropTop + cropSpan >= 999) {
          truncHints.push('bottom edge (crop bottom border IS photo bottom border)');
        } else if (bMaxY > 935) {
          truncHints.push('bottom edge');
        }

        const ZOOM_SIZE = 768;
        const zoomCanvas = document.createElement('canvas');
        zoomCanvas.width = ZOOM_SIZE;
        zoomCanvas.height = ZOOM_SIZE;
        const zctx = zoomCanvas.getContext('2d');
        if (!zctx) return arm;
        zctx.imageSmoothingEnabled = true;
        zctx.imageSmoothingQuality = 'high';
        if (useNativeHighRes && nativeCoverCrop && highResImg) {
          zctx.drawImage(
            highResImg,
            nativeCoverCrop.sx + (cropLeft / 1000) * nativeCoverCrop.sw,
            nativeCoverCrop.sy + (cropTop / 1000) * nativeCoverCrop.sh,
            (cropSpan / 1000) * nativeCoverCrop.sw,
            (cropSpan / 1000) * nativeCoverCrop.sh,
            0,
            0,
            ZOOM_SIZE,
            ZOOM_SIZE
          );
        } else {
          zctx.drawImage(
            squareCanvas,
            (cropLeft / 1000) * squareCanvas.width,
            (cropTop / 1000) * squareCanvas.height,
            (cropSpan / 1000) * squareCanvas.width,
            (cropSpan / 1000) * squareCanvas.height,
            0,
            0,
            ZOOM_SIZE,
            ZOOM_SIZE
          );
        }

        const isViewerLeft = arm.wrist.x <= rig.anchors.chestCenter.x;
        const res = await fetch('/api/refine-hand-zoom', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            imageBase64: zoomCanvas.toDataURL('image/jpeg', 0.96),
            mimeType: 'image/jpeg',
            sideLabel: sideKey === 'leftArm' ? 'left' : 'right',
            viewerSideLabel: isViewerLeft
              ? 'viewer LEFT side of the image'
              : 'viewer RIGHT side of the image',
            speciesOrLabel: speciesLabel,
            elbowHint,
            edgeTruncatedHint: truncHints.length > 0 ? truncHints.join(', ') : undefined,
          }),
        });
        if (!res.ok) return arm;
        const data = (await res.json()) as {
          wrist?: { x: number; y: number };
          palmCenter?: { x: number; y: number };
          handRadius?: number;
          poseClass?: HandPoseClass;
          confidence?: number;
          handKeypoints?: BodyRigState['anchors']['leftArm']['handKeypoints'];
        };
        const mapBack = (
          pt: { x: number; y: number } | undefined,
          fb: { x: number; y: number }
        ) =>
          pt && Number.isFinite(pt.x) && Number.isFinite(pt.y)
            ? {
                x: Math.max(0, Math.min(1000, Math.round(cropLeft + (pt.x / 1000) * cropSpan))),
                y: Math.max(0, Math.min(1000, Math.round(cropTop + (pt.y / 1000) * cropSpan))),
              }
            : fb;

        const hkWrist = data.handKeypoints?.wrist ? mapBack(data.handKeypoints.wrist, arm.wrist) : null;
        const mainWrist = mapBack(data.wrist, hkWrist ?? arm.wrist);
        const nextWrist =
          hkWrist && Math.hypot(mainWrist.x - hkWrist.x, mainWrist.y - hkWrist.y) <= 18
            ? {
                x: Math.round((mainWrist.x + hkWrist.x) * 0.5),
                y: Math.round((mainWrist.y + hkWrist.y) * 0.5),
              }
            : mainWrist;
        const nextPalm = mapBack(data.palmCenter, palm);
        const nextRadius =
          typeof data.handRadius === 'number' && Number.isFinite(data.handRadius)
            ? Math.max(14, Math.min(135, Math.round((data.handRadius / 1000) * cropSpan)))
            : Math.max(14, Math.min(135, arm.handRadius ?? 30));
        const nextPose: HandPoseClass =
          data.poseClass && validPoseSet.has(data.poseClass) ? data.poseClass : arm.poseClass;
        const nextCurls = getFingerCurlsForPose(nextPose);
        const rawHk = data.handKeypoints;
        const fbHk = arm.handKeypoints;
        let nextHk =
          rawHk && fbHk
            ? {
                wrist: nextWrist,
                thumbMcp: mapBack(rawHk.thumbMcp, fbHk.thumbMcp),
                thumbPip: mapBack(rawHk.thumbPip, fbHk.thumbPip),
                thumbDip: mapBack(rawHk.thumbDip, fbHk.thumbDip),
                thumbTip: mapBack(rawHk.thumbTip, fbHk.thumbTip),
                indexMcp: mapBack(rawHk.indexMcp, fbHk.indexMcp),
                indexPip: mapBack(rawHk.indexPip, fbHk.indexPip),
                indexDip: mapBack(rawHk.indexDip, fbHk.indexDip),
                indexTip: mapBack(rawHk.indexTip, fbHk.indexTip),
                middleMcp: mapBack(rawHk.middleMcp, fbHk.middleMcp),
                middlePip: mapBack(rawHk.middlePip, fbHk.middlePip),
                middleDip: mapBack(rawHk.middleDip, fbHk.middleDip),
                middleTip: mapBack(rawHk.middleTip, fbHk.middleTip),
                ringMcp: mapBack(rawHk.ringMcp, fbHk.ringMcp),
                ringPip: mapBack(rawHk.ringPip, fbHk.ringPip),
                ringDip: mapBack(rawHk.ringDip, fbHk.ringDip),
                ringTip: mapBack(rawHk.ringTip, fbHk.ringTip),
                pinkyMcp: mapBack(rawHk.pinkyMcp, fbHk.pinkyMcp),
                pinkyPip: mapBack(rawHk.pinkyPip, fbHk.pinkyPip),
                pinkyDip: mapBack(rawHk.pinkyDip, fbHk.pinkyDip),
                pinkyTip: mapBack(rawHk.pinkyTip, fbHk.pinkyTip),
              }
            : fbHk;

        // Collapsed-pinky guard: if AI stacked pinky directly onto ring, offset along ulnar knuckle arch
        if (nextHk) {
          const ringTipDist = Math.hypot(
            nextHk.pinkyTip.x - nextHk.ringTip.x,
            nextHk.pinkyTip.y - nextHk.ringTip.y
          );
          const ringMcpDist = Math.hypot(
            nextHk.pinkyMcp.x - nextHk.ringMcp.x,
            nextHk.pinkyMcp.y - nextHk.ringMcp.y
          );
          const ulnarDx = nextHk.ringMcp.x - nextHk.middleMcp.x;
          const ulnarDy = nextHk.ringMcp.y - nextHk.middleMcp.y;
          const ulnarLen = Math.hypot(ulnarDx, ulnarDy);
          if (
            ringTipDist < Math.max(4, nextRadius * 0.14) &&
            ringMcpDist < Math.max(4, nextRadius * 0.16) &&
            ulnarLen >= 2
          ) {
            const ux = ulnarDx / ulnarLen;
            const uy = ulnarDy / ulnarLen;
            const step = Math.max(4, Math.min(ulnarLen * 0.85, nextRadius * 0.34));
            const clamp01000 = (val: number) => Math.max(0, Math.min(1000, Math.round(val)));
            nextHk = {
              ...nextHk,
              pinkyMcp: {
                x: clamp01000(nextHk.ringMcp.x + ux * step),
                y: clamp01000(nextHk.ringMcp.y + uy * step),
              },
              pinkyPip: {
                x: clamp01000(nextHk.ringPip.x + ux * step * 0.95),
                y: clamp01000(nextHk.ringPip.y + uy * step * 0.95),
              },
              pinkyDip: {
                x: clamp01000(nextHk.ringDip.x + ux * step * 0.9),
                y: clamp01000(nextHk.ringDip.y + uy * step * 0.9),
              },
              pinkyTip: {
                x: clamp01000(nextHk.ringDip.x + ux * step * 0.92),
                y: clamp01000(nextHk.ringDip.y + uy * step * 0.92),
              },
            };
          }
        }

        return {
          ...arm,
          visible: true,
          confidence:
            typeof data.confidence === 'number' && Number.isFinite(data.confidence)
              ? Math.max(arm.confidence, Math.min(1, data.confidence))
              : arm.confidence,
          wrist: nextWrist,
          palmCenter: nextPalm,
          handRadius: nextRadius,
          poseClass: nextPose,
          fingerCurls: nextCurls,
          handKeypoints: nextHk,
        };
      } catch {
        return arm;
      }
    };

    const [nextLeft, nextRight] = await Promise.all([
      refineSide('leftArm'),
      refineSide('rightArm'),
    ]);
    return {
      ...rig,
      anchors: {
        ...rig.anchors,
        leftArm: nextLeft,
        rightArm: nextRight,
      },
    };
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
    URL.revokeObjectURL(url);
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
    URL.revokeObjectURL(url);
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

  const handleImportAnchorJson = async (file: File) => {
    try {
      const text = await file.text();
      const parsed = parseAvatarProfileJson(text, { portraitGeometry });
      if (!parsed.ok) {
        setAnalyzeError(parsed.error || 'Invalid avatar.json file format.');
        return;
      }
      applyParsedAvatarProfile(parsed, {
        saveToLocalList: true,
        customName: parsed.profile.name || file.name.replace(/\.json$/i, '') || 'Imported Avatar',
      });
    } catch {
      setAnalyzeError('Could not read avatar.json configuration file.');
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
    URL.revokeObjectURL(url);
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

  const handleDownloadFile = async (url: string, filename: string) => {
    try {
      const res = await fetch(url);
      const blob = await res.blob();
      const blobUrl = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = blobUrl;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(() => URL.revokeObjectURL(blobUrl), 1000);
    } catch {
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      a.target = '_blank';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
    }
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
      const clampedZoom = Math.max(1, Math.min(6, Number(nextZoom.toFixed(2))));
      anchorZoomRef.current = clampedZoom;
      setAnchorZoom(clampedZoom);
      if (clampedZoom <= 1) {
        const zero = { x: 0, y: 0 };
        anchorPanRef.current = zero;
        setAnchorPan(zero);
        applyStageTransformDom(0, 0, 1);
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
      const clampedZoom = Math.max(1, Math.min(6, Number(nextZoom.toFixed(2))));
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
          updateAnchorZoom(3.2, pt);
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
        updateAnchorZoom(3.2, pt);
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

  const handleScaleMouth = useCallback(
    (factor: number) => {
      pushUndoSnapshot();
      setLandmarks((prev) => {
        const next = scaleMouthAnchors(prev, factor, syncJawWithMouth);
        landmarksRef.current = next;
        standbyOcularVersionRef.current += 1;
        return next;
      });
    },
    [syncJawWithMouth, pushUndoSnapshot]
  );

  const handleInsertFacePoint = useCallback(
    (clickPt?: Point2D) => {
      pushUndoSnapshot();
      setLandmarks((prev) => {
        const next = insertFaceExtraAnchor(prev, clickPt);
        landmarksRef.current = next;
        standbyOcularVersionRef.current += 1;
        return next;
      });
    },
    [pushUndoSnapshot]
  );

  const handlePanelAddFaceAnchor = useCallback(() => {
    handleInsertFacePoint();
  }, [handleInsertFacePoint]);

  const handleRemoveFaceAnchor = useCallback(() => {
    pushUndoSnapshot();
    setLandmarks((prev) => {
      const next = removeFaceExtraAnchor(prev, selectedAnchorKey);
      landmarksRef.current = next;
      standbyOcularVersionRef.current += 1;
      return next;
    });
    if (selectedAnchorKey?.startsWith('faceExtra:')) {
      setSelectedAnchorKey(null);
    }
  }, [selectedAnchorKey, pushUndoSnapshot]);

  const handleResetFaceAnchors = useCallback(() => {
    pushUndoSnapshot();
    setLandmarks((prev) => {
      const next = resetFaceContourAnchors(prev);
      landmarksRef.current = next;
      standbyOcularVersionRef.current += 1;
      return next;
    });
  }, [pushUndoSnapshot]);

  const handleScaleFace = useCallback(
    (factor: number) => {
      pushUndoSnapshot();
      setLandmarks((prev) => {
        const next = scaleFaceAnchors(prev, factor);
        landmarksRef.current = next;
        standbyOcularVersionRef.current += 1;
        return next;
      });
    },
    [pushUndoSnapshot]
  );

  const handleUpdateFaceWarpParams = useCallback(
    (patch: { faceFeatherScale?: number; faceRigidMargin?: number }) => {
      setLandmarks((prev) => {
        const next = cloneLandmarks(prev);
        if (typeof patch.faceFeatherScale === 'number') {
          next.faceFeatherScale = Math.max(0.4, Math.min(2.2, patch.faceFeatherScale));
        }
        if (typeof patch.faceRigidMargin === 'number') {
          next.faceRigidMargin = Math.max(0, Math.min(60, Math.round(patch.faceRigidMargin)));
        }
        next.faceContourActive = true;
        landmarksRef.current = next;
        standbyOcularVersionRef.current += 1;
        return next;
      });
    },
    []
  );

  const handleToggleMouthPerspective = useCallback(() => {
    setLandmarks((prev) => {
      const next = cloneLandmarks(prev);
      const cur = prev.mouthPerspective;
      if (cur?.enabled) {
        next.mouthPerspective = clampMouthPerspectiveConfig({ ...cur, enabled: false });
      } else if (cur) {
        next.mouthPerspective = clampMouthPerspectiveConfig({ ...cur, enabled: true });
      } else {
        const est = estimateMouthPerspectiveFromLandmarks(prev);
        next.mouthPerspective = clampMouthPerspectiveConfig({
          ...DEFAULT_MOUTH_PERSPECTIVE_CONFIG,
          enabled: true,
          yawDeg: est.yawDeg,
          pitchDeg: est.pitchDeg,
        });
      }
      landmarksRef.current = next;
      standbyOcularVersionRef.current += 1;
      return next;
    });
  }, []);

  const handleUpdateMouthPerspective = useCallback(
    (patch: Partial<NonNullable<FaceLandmarks['mouthPerspective']>>) => {
      setLandmarks((prev) => {
        const next = cloneLandmarks(prev);
        const base = getMouthPerspectiveConfig(prev);
        next.mouthPerspective = clampMouthPerspectiveConfig({ ...base, ...patch });
        landmarksRef.current = next;
        standbyOcularVersionRef.current += 1;
        return next;
      });
    },
    []
  );

  const handleAutoEstimateMouthPerspective = useCallback(() => {
    setLandmarks((prev) => {
      const next = cloneLandmarks(prev);
      const base = getMouthPerspectiveConfig(prev);
      const est = estimateMouthPerspectiveFromLandmarks(prev);
      next.mouthPerspective = clampMouthPerspectiveConfig({
        ...base,
        enabled: true,
        yawDeg: est.yawDeg,
        pitchDeg: est.pitchDeg,
      });
      landmarksRef.current = next;
      standbyOcularVersionRef.current += 1;
      return next;
    });
  }, []);

  const handleUpdateThroatConfig = useCallback(
    (patch: Partial<ThroatMotionConfig>, reset?: boolean) => {
      setLandmarks((prev) => {
        const next = cloneLandmarks(prev);
        const base = getThroatConfig(prev);
        next.throatConfig = clampThroatConfig(
          reset ? DEFAULT_THROAT_CONFIG : { ...base, ...patch }
        );
        landmarksRef.current = next;
        standbyOcularVersionRef.current += 1;
        return next;
      });
    },
    []
  );

  const handleAddLipAnchorPair = useCallback((clickPt?: Point2D) => {
    pushUndoSnapshot();
    setShowDetailedLipAnchors(true);
    setLandmarks((prev) => {
      const next = insertLipContourAnchorPair(prev, clickPt);
      landmarksRef.current = next;
      standbyOcularVersionRef.current += 1;
      return next;
    });
    setAnchorSaveNotice('已添加嘴唇外沿线锚点');
    window.setTimeout(() => setAnchorSaveNotice((c) => (c === '已添加嘴唇外沿线锚点' ? null : c)), 1400);
  }, [pushUndoSnapshot]);

  const handleAddSingleLipAnchor = useCallback((side: 'upper' | 'lower') => {
    pushUndoSnapshot();
    setShowDetailedLipAnchors(true);
    setLandmarks((prev) => {
      const next = insertLipContourAnchorSingle(prev, side);
      landmarksRef.current = next;
      standbyOcularVersionRef.current += 1;
      return next;
    });
    setAnchorSaveNotice(`已在${side === 'upper' ? '上唇' : '下唇'}外沿线添加锚点`);
    window.setTimeout(() => setAnchorSaveNotice((c) => (c?.includes('外沿线添加锚点') ? null : c)), 1500);
  }, [pushUndoSnapshot]);

  const handleAddPresetOuterLipAnchors = useCallback((count: 2 | 4 | 6) => {
    pushUndoSnapshot();
    setShowDetailedLipAnchors(true);
    setLandmarks((prev) => {
      const next = addPresetOuterLipAnchors(prev, count);
      landmarksRef.current = next;
      standbyOcularVersionRef.current += 1;
      return next;
    });
    setAnchorSaveNotice(`已添加 ${count} 个嘴唇外沿线锚点`);
    window.setTimeout(() => setAnchorSaveNotice((c) => (c?.includes('嘴唇外沿线锚点') ? null : c)), 1600);
  }, [pushUndoSnapshot]);

  const handleResetOuterLipAnchors = useCallback(() => {
    pushUndoSnapshot();
    setLandmarks((prev) => {
      const next = resetOuterLipContour(prev);
      landmarksRef.current = next;
      standbyOcularVersionRef.current += 1;
      return next;
    });
    setAnchorSaveNotice('已重置嘴唇外沿线锚点');
    window.setTimeout(() => setAnchorSaveNotice((c) => (c === '已重置嘴唇外沿线锚点' ? null : c)), 1500);
  }, [pushUndoSnapshot]);

  const handleRemoveLipAnchorPair = useCallback(() => {
    pushUndoSnapshot();
    setLandmarks((prev) => {
      const next = removeLipContourAnchorPair(prev, selectedAnchorKey);
      landmarksRef.current = next;
      standbyOcularVersionRef.current += 1;
      return next;
    });
    if (
      selectedAnchorKey?.startsWith('upperLipExtra:') ||
      selectedAnchorKey?.startsWith('lowerLipExtra:')
    ) {
      setSelectedAnchorKey(null);
    }
  }, [selectedAnchorKey, pushUndoSnapshot]);

  const handleAlignLipSingleLine = useCallback(() => {
    pushUndoSnapshot();
    setShowDetailedLipAnchors(true);
    setLandmarks((prev) => {
      const next = alignLipAnchorsToSingleLine(prev);
      landmarksRef.current = next;
      standbyOcularVersionRef.current += 1;
      return next;
    });
  }, [pushUndoSnapshot]);

  const handleSeparateCoincidentLips = useCallback(() => {
    pushUndoSnapshot();
    setShowDetailedLipAnchors(true);
    setLandmarks((prev) => {
      const next = separateCoincidentLipAnchors(prev, 4);
      landmarksRef.current = next;
      standbyOcularVersionRef.current += 1;
      return next;
    });
  }, [pushUndoSnapshot]);

  const handleAddEyeContourAnchor = useCallback(
    (side: 'left' | 'right', lidHint?: 'upper' | 'lower', clickPt?: Point2D) => {
      pushUndoSnapshot();
      setShowFineEyeContour(true);
      setLandmarks((prev) => {
        const next = insertEyeLidExtraAnchor(prev, side, lidHint, clickPt);
        landmarksRef.current = next;
        standbyOcularVersionRef.current += 1;
        return next;
      });
    },
    [pushUndoSnapshot]
  );

  const handleRemoveEyeContourAnchor = useCallback(
    (side: 'left' | 'right') => {
      pushUndoSnapshot();
      setLandmarks((prev) => {
        const next = removeEyeLidExtraAnchor(prev, side, selectedAnchorKey);
        landmarksRef.current = next;
        standbyOcularVersionRef.current += 1;
        return next;
      });
      const uPrefix = side === 'left' ? 'leftUpperLidExtra:' : 'rightUpperLidExtra:';
      const lPrefix = side === 'left' ? 'leftLowerLidExtra:' : 'rightLowerLidExtra:';
      if (selectedAnchorKey?.startsWith(uPrefix) || selectedAnchorKey?.startsWith(lPrefix)) {
        setSelectedAnchorKey(null);
      }
    },
    [selectedAnchorKey, pushUndoSnapshot]
  );

  const handleAddHiddenLidAnchor = useCallback(
    (side: 'left' | 'right', clickPt?: Point2D) => {
      pushUndoSnapshot();
      setShowFineEyeContour(true);
      setLandmarks((prev) => {
        const next = insertHiddenLidExtraAnchor(prev, side, clickPt);
        landmarksRef.current = next;
        standbyOcularVersionRef.current += 1;
        return next;
      });
    },
    [pushUndoSnapshot]
  );

  const handleRemoveHiddenLidAnchor = useCallback(
    (side: 'left' | 'right') => {
      pushUndoSnapshot();
      setLandmarks((prev) => {
        const next = removeHiddenLidExtraAnchor(prev, side, selectedAnchorKey);
        landmarksRef.current = next;
        standbyOcularVersionRef.current += 1;
        return next;
      });
      const hPrefix = side === 'left' ? 'leftHiddenLidExtra:' : 'rightHiddenLidExtra:';
      if (selectedAnchorKey?.startsWith(hPrefix)) {
        setSelectedAnchorKey(null);
      }
    },
    [selectedAnchorKey, pushUndoSnapshot]
  );

  const handleResetEyeFineContour = useCallback((side: 'left' | 'right' | 'both') => {
    pushUndoSnapshot();
    setLandmarks((prev) => {
      let next = prev;
      if (side === 'left' || side === 'both') next = resetEyeFineContour(next, 'left');
      if (side === 'right' || side === 'both') next = resetEyeFineContour(next, 'right');
      landmarksRef.current = next;
      standbyOcularVersionRef.current += 1;
      return next;
    });
    setSelectedAnchorKey(null);
  }, [pushUndoSnapshot]);

  const handleAddBrowContourAnchor = useCallback((side: 'left' | 'right', clickPt?: Point2D) => {
    pushUndoSnapshot();
    setShowFineBrowContour(true);
    setLandmarks((prev) => {
      const next = insertBrowExtraAnchor(prev, side, clickPt);
      landmarksRef.current = next;
      standbyOcularVersionRef.current += 1;
      return next;
    });
  }, [pushUndoSnapshot]);

  const handleRemoveBrowContourAnchor = useCallback(
    (side: 'left' | 'right') => {
      pushUndoSnapshot();
      setLandmarks((prev) => {
        const next = removeBrowExtraAnchor(prev, side, selectedAnchorKey);
        landmarksRef.current = next;
        standbyOcularVersionRef.current += 1;
        return next;
      });
      const prefix = side === 'left' ? 'leftBrowExtra:' : 'rightBrowExtra:';
      if (selectedAnchorKey?.startsWith(prefix)) {
        setSelectedAnchorKey(null);
      }
    },
    [selectedAnchorKey, pushUndoSnapshot]
  );

  const handlePlaySampleVoiceInEditor = () => {
    if (isPlayingGeneratedAudio) {
      stopGeneratedAudioPlayback();
      return;
    }
    const sampleText =
      ttsText.trim() ||
      '你好，我现在正在做全方位口型与透视测试：啊、喔、呜、一、诶、谢谢大家！';
    void speakTextWithAvatar(sampleText, {
      browserOnly: chatVoiceMode === 'browser',
      label: 'Anchor Editor Sample Voice',
      onNotice: setAnalyzeError,
    }).catch(() => {});
  };

  const handleNudgeSelectedAnchors = useCallback(
    (dx: number, dy: number, isKeyRepeat = false) => {
      const now = Date.now();
      if (!isKeyRepeat && now - lastNudgeTimeRef.current > 400) {
        pushUndoSnapshot();
      }
      lastNudgeTimeRef.current = now;

      const clampCoord = (v: number) => Math.max(10, Math.min(990, Math.round(v * 100) / 100));
      const shiftPt = (p: Point2D): Point2D => ({ x: clampCoord(p.x + dx), y: clampCoord(p.y + dy) });

      if (anchorOrganTab === 'body' || (anchorEditTarget === 'body' && selectedBodyAnchorId)) {
        const activeBodyId = selectedBodyAnchorId;
        if (!activeBodyId) return;
        setBodyRig((prevRig) => {
          const curA = prevRig.anchors;
          const nextRig: BodyRigState = {
            ...prevRig,
            anchors: {
              ...curA,
              neck: { ...curA.neck },
              chestCenter: { ...curA.chestCenter },
              pelvis: { ...curA.pelvis },
              leftArm: {
                ...curA.leftArm,
                shoulder: { ...curA.leftArm.shoulder },
                elbow: { ...curA.leftArm.elbow },
                wrist: { ...curA.leftArm.wrist },
                ...(curA.leftArm.upperArmEdge ? { upperArmEdge: { ...curA.leftArm.upperArmEdge } } : {}),
                ...(curA.leftArm.armpit ? { armpit: { ...curA.leftArm.armpit } } : {}),
                ...(curA.leftArm.palmCenter ? { palmCenter: { ...curA.leftArm.palmCenter } } : {}),
                ...(curA.leftArm.handKeypoints
                  ? {
                      handKeypoints: Object.fromEntries(
                        Object.entries(curA.leftArm.handKeypoints).map(([k, v]) => [k, { ...v }])
                      ) as unknown as BodyRigState['anchors']['leftArm']['handKeypoints'],
                    }
                  : {}),
              },
              rightArm: {
                ...curA.rightArm,
                shoulder: { ...curA.rightArm.shoulder },
                elbow: { ...curA.rightArm.elbow },
                wrist: { ...curA.rightArm.wrist },
                ...(curA.rightArm.upperArmEdge ? { upperArmEdge: { ...curA.rightArm.upperArmEdge } } : {}),
                ...(curA.rightArm.armpit ? { armpit: { ...curA.rightArm.armpit } } : {}),
                ...(curA.rightArm.palmCenter ? { palmCenter: { ...curA.rightArm.palmCenter } } : {}),
                ...(curA.rightArm.handKeypoints
                  ? {
                      handKeypoints: Object.fromEntries(
                        Object.entries(curA.rightArm.handKeypoints).map(([k, v]) => [k, { ...v }])
                      ) as unknown as BodyRigState['anchors']['rightArm']['handKeypoints'],
                    }
                  : {}),
              },
              ...(curA.leftLeg
                ? {
                    leftLeg: {
                      ...curA.leftLeg,
                      hip: { ...curA.leftLeg.hip },
                      knee: { ...curA.leftLeg.knee },
                      ankle: { ...curA.leftLeg.ankle },
                      ...(curA.leftLeg.footCenter ? { footCenter: { ...curA.leftLeg.footCenter } } : {}),
                    },
                  }
                : {}),
              ...(curA.rightLeg
                ? {
                    rightLeg: {
                      ...curA.rightLeg,
                      hip: { ...curA.rightLeg.hip },
                      knee: { ...curA.rightLeg.knee },
                      ankle: { ...curA.rightLeg.ankle },
                      ...(curA.rightLeg.footCenter ? { footCenter: { ...curA.rightLeg.footCenter } } : {}),
                    },
                  }
                : {}),
            },
            ...(prevRig.ikTargets
              ? {
                  ikTargets: {
                    ...(prevRig.ikTargets.leftWrist ? { leftWrist: { ...prevRig.ikTargets.leftWrist } } : {}),
                    ...(prevRig.ikTargets.rightWrist ? { rightWrist: { ...prevRig.ikTargets.rightWrist } } : {}),
                  },
                }
              : {}),
          };

          const bId = activeBodyId;
          const na = nextRig.anchors;
          if (bId === 'neck') na.neck = shiftPt(na.neck);
          else if (bId === 'chest') na.chestCenter = shiftPt(na.chestCenter);
          else if (bId === 'pelvis') na.pelvis = shiftPt(na.pelvis);
          else if (bId === 'l-shoulder') na.leftArm.shoulder = shiftPt(na.leftArm.shoulder);
          else if (bId === 'r-shoulder') na.rightArm.shoulder = shiftPt(na.rightArm.shoulder);
          else if (bId === 'l-shoulder-top') {
            const base =
              na.leftArm.upperArmEdge ??
              deriveDefaultUpperArmEdgePoint(na.leftArm, na.neck, na.chestCenter, na.rightArm.shoulder);
            na.leftArm.upperArmEdge = shiftPt(base);
          } else if (bId === 'r-shoulder-top') {
            const base =
              na.rightArm.upperArmEdge ??
              deriveDefaultUpperArmEdgePoint(na.rightArm, na.neck, na.chestCenter, na.leftArm.shoulder);
            na.rightArm.upperArmEdge = shiftPt(base);
          } else if (bId === 'l-armpit') {
            const base =
              na.leftArm.armpit ?? deriveDefaultArmpitPoint(na.leftArm, na.chestCenter, na.rightArm.shoulder);
            na.leftArm.armpit = shiftPt(base);
          } else if (bId === 'r-armpit') {
            const base =
              na.rightArm.armpit ?? deriveDefaultArmpitPoint(na.rightArm, na.chestCenter, na.leftArm.shoulder);
            na.rightArm.armpit = shiftPt(base);
          } else if (bId === 'l-elbow') na.leftArm.elbow = shiftPt(na.leftArm.elbow);
          else if (bId === 'r-elbow') na.rightArm.elbow = shiftPt(na.rightArm.elbow);
          else if (bId === 'l-wrist') na.leftArm.wrist = shiftPt(na.leftArm.wrist);
          else if (bId === 'r-wrist') na.rightArm.wrist = shiftPt(na.rightArm.wrist);
          else if (bId === 'l-palm') {
            na.leftArm.palmCenter = shiftPt(na.leftArm.palmCenter ?? na.leftArm.wrist);
          } else if (bId === 'r-palm') {
            na.rightArm.palmCenter = shiftPt(na.rightArm.palmCenter ?? na.rightArm.wrist);
          } else if (bId === 'ik-left') {
            const base = nextRig.ikTargets?.leftWrist ?? na.leftArm.wrist;
            nextRig.ikTargets = { ...(nextRig.ikTargets ?? {}), leftWrist: shiftPt(base) };
          } else if (bId === 'ik-right') {
            const base = nextRig.ikTargets?.rightWrist ?? na.rightArm.wrist;
            nextRig.ikTargets = { ...(nextRig.ikTargets ?? {}), rightWrist: shiftPt(base) };
          } else if (bId === 'l-hip' && na.leftLeg) na.leftLeg.hip = shiftPt(na.leftLeg.hip);
          else if (bId === 'l-knee' && na.leftLeg) na.leftLeg.knee = shiftPt(na.leftLeg.knee);
          else if (bId === 'l-ankle' && na.leftLeg) na.leftLeg.ankle = shiftPt(na.leftLeg.ankle);
          else if (bId === 'l-foot' && na.leftLeg) {
            na.leftLeg.footCenter = shiftPt(na.leftLeg.footCenter ?? na.leftLeg.ankle);
          } else if (bId === 'r-hip' && na.rightLeg) na.rightLeg.hip = shiftPt(na.rightLeg.hip);
          else if (bId === 'r-knee' && na.rightLeg) na.rightLeg.knee = shiftPt(na.rightLeg.knee);
          else if (bId === 'r-ankle' && na.rightLeg) na.rightLeg.ankle = shiftPt(na.rightLeg.ankle);
          else if (bId === 'r-foot' && na.rightLeg) {
            na.rightLeg.footCenter = shiftPt(na.rightLeg.footCenter ?? na.rightLeg.ankle);
          } else if (bId.startsWith('leftArm-') || bId.startsWith('rightArm-')) {
            const isLeft = bId.startsWith('leftArm-');
            const kpKey = bId.slice(isLeft ? 'leftArm-'.length : 'rightArm-'.length);
            const arm = isLeft ? na.leftArm : na.rightArm;
            const ensured =
              arm.handKeypoints ??
              derivePoseHandKeypoints21(
                arm.wrist,
                arm.elbow,
                isLeft,
                arm.poseClass,
                arm.fingerCurls,
                undefined,
                arm.palmCenter
              );
            const rec = ensured as unknown as Record<string, Point2D>;
            if (rec[kpKey]) {
              arm.handKeypoints = {
                ...ensured,
                [kpKey]: shiftPt(rec[kpKey]),
              };
            }
          }

          bodyRigRef.current = nextRig;
          return nextRig;
        });
        return;
      }

      if (selectedAnchorKey) {
        setLandmarks((prev) => {
          const fullCur = resolveFullLandmarks(prev);
          const lipRef = parseLipAnchorKeyString(selectedAnchorKey);
          if (lipRef) {
            const curPt = getLipAnchorPoint(fullCur, lipRef);
            if (!curPt) return prev;
            const next = cloneLandmarks(prev);
            const newPt = shiftPt(curPt);
            setLipAnchorPointInPlace(next, lipRef, newPt);
            clearDerivedInnerLipAnchors(next);
            if (
              !showDetailedLipAnchors &&
              lipRef.kind === 'key' &&
              (lipRef.key === 'upperLip' || lipRef.key === 'lowerLip') &&
              !next.upperLipExtra?.length &&
              !next.lowerLipExtra?.length
            ) {
              delete next.upperLipLeft;
              delete next.upperLipRight;
              delete next.lowerLipLeft;
              delete next.lowerLipRight;
            }
            landmarksRef.current = next;
            standbyOcularVersionRef.current += 1;
            return next;
          }

          if (selectedAnchorKey.startsWith('leftEyeEdge:') || selectedAnchorKey.startsWith('rightEyeEdge:')) {
            const side: 'left' | 'right' = selectedAnchorKey.startsWith('leftEyeEdge:') ? 'left' : 'right';
            const dir = selectedAnchorKey.split(':')[1];
            const deltaPx = dir === 'right' ? dx : dir === 'left' ? -dx : dir === 'bottom' ? dy : -dy;
            const curRadiusNorm = getEyeNormalizedRadius(prev, side);
            const nextRadiusNorm = Math.max(0.025, Math.min(0.135, curRadiusNorm + deltaPx / 1000));
            const next = cloneLandmarks(prev);
            const center = side === 'left' ? next.leftEye : next.rightEye;
            syncEyeCircleSubAnchors(next, side, center, nextRadiusNorm);
            if (next.syncBothEyes !== false) {
              const otherSide: 'left' | 'right' = side === 'left' ? 'right' : 'left';
              const otherCenter = otherSide === 'left' ? next.leftEye : next.rightEye;
              syncEyeCircleSubAnchors(next, otherSide, otherCenter, nextRadiusNorm);
            }
            landmarksRef.current = next;
            standbyOcularVersionRef.current += 1;
            return next;
          }

          if (selectedAnchorKey.includes(':')) {
            const [arrName, idxRaw] = selectedAnchorKey.split(':');
            const idx = Number(idxRaw);
            const curArr = (prev as unknown as Record<string, unknown>)[arrName];
            if (Array.isArray(curArr) && Number.isInteger(idx) && idx >= 0 && idx < curArr.length) {
              const curPt = curArr[idx] as Point2D;
              const next = cloneLandmarks(prev);
              const nextArr = [...curArr];
              nextArr[idx] = shiftPt(curPt);
              (next as unknown as Record<string, unknown>)[arrName] = nextArr;
              if (arrName.startsWith('leftUpperLid') || arrName.startsWith('leftLowerLid') || arrName.startsWith('leftHiddenLid')) {
                next.leftEyeContourActive = true;
              } else if (arrName.startsWith('rightUpperLid') || arrName.startsWith('rightLowerLid') || arrName.startsWith('rightHiddenLid')) {
                next.rightEyeContourActive = true;
              } else if (arrName === 'hairExtra') {
                next.hairContourActive = true;
              } else if (arrName === 'faceExtra') {
                next.faceContourActive = true;
              }
              landmarksRef.current = next;
              standbyOcularVersionRef.current += 1;
              return next;
            }
          }

          const curPt =
            (fullCur as unknown as Record<string, Point2D | undefined>)[selectedAnchorKey] ||
            (prev as unknown as Record<string, Point2D | undefined>)[selectedAnchorKey];
          if (!curPt || typeof curPt.x !== 'number') return prev;
          const next = cloneLandmarks(prev);
          (next as unknown as Record<string, Point2D>)[selectedAnchorKey] = shiftPt(curPt);

          if (['mouthLeft', 'mouthRight'].includes(selectedAnchorKey)) {
            clearDerivedInnerLipAnchors(next);
            if (!showDetailedLipAnchors) {
              delete next.upperLipLeft;
              delete next.upperLipRight;
              delete next.lowerLipLeft;
              delete next.lowerLipRight;
            }
          } else if (
            [
              'leftEyeInner',
              'leftEyeOuter',
              'leftEyeTop',
              'leftEyeBottom',
              'leftUpperLidQ1',
              'leftUpperLidQ2',
              'leftLowerLidQ1',
              'leftLowerLidQ2',
            ].includes(selectedAnchorKey)
          ) {
            next.leftEyeContourActive = true;
            next.leftEyeInner = next.leftEyeInner ?? { ...fullCur.leftEyeInner };
            next.leftEyeOuter = next.leftEyeOuter ?? { ...fullCur.leftEyeOuter };
            next.leftEyeTop = next.leftEyeTop ?? { ...fullCur.leftEyeTop };
            next.leftEyeBottom = next.leftEyeBottom ?? { ...fullCur.leftEyeBottom };
            next.leftUpperLidQ1 = next.leftUpperLidQ1 ?? { ...fullCur.leftUpperLidQ1 };
            next.leftUpperLidQ2 = next.leftUpperLidQ2 ?? { ...fullCur.leftUpperLidQ2 };
            next.leftLowerLidQ1 = next.leftLowerLidQ1 ?? { ...fullCur.leftLowerLidQ1 };
            next.leftLowerLidQ2 = next.leftLowerLidQ2 ?? { ...fullCur.leftLowerLidQ2 };
          } else if (
            [
              'leftHiddenLidInner',
              'leftHiddenLid',
              'leftHiddenLidOuter',
            ].includes(selectedAnchorKey)
          ) {
            next.leftEyeContourActive = true;
            next.leftHiddenLidInner = next.leftHiddenLidInner ?? { ...fullCur.leftHiddenLidInner };
            next.leftHiddenLid = next.leftHiddenLid ?? { ...fullCur.leftHiddenLid };
            next.leftHiddenLidOuter = next.leftHiddenLidOuter ?? { ...fullCur.leftHiddenLidOuter };
          } else if (
            [
              'rightEyeInner',
              'rightEyeOuter',
              'rightEyeTop',
              'rightEyeBottom',
              'rightUpperLidQ1',
              'rightUpperLidQ2',
              'rightLowerLidQ1',
              'rightLowerLidQ2',
            ].includes(selectedAnchorKey)
          ) {
            next.rightEyeContourActive = true;
            next.rightEyeInner = next.rightEyeInner ?? { ...fullCur.rightEyeInner };
            next.rightEyeOuter = next.rightEyeOuter ?? { ...fullCur.rightEyeOuter };
            next.rightEyeTop = next.rightEyeTop ?? { ...fullCur.rightEyeTop };
            next.rightEyeBottom = next.rightEyeBottom ?? { ...fullCur.rightEyeBottom };
            next.rightUpperLidQ1 = next.rightUpperLidQ1 ?? { ...fullCur.rightUpperLidQ1 };
            next.rightUpperLidQ2 = next.rightUpperLidQ2 ?? { ...fullCur.rightUpperLidQ2 };
            next.rightLowerLidQ1 = next.rightLowerLidQ1 ?? { ...fullCur.rightLowerLidQ1 };
            next.rightLowerLidQ2 = next.rightLowerLidQ2 ?? { ...fullCur.rightLowerLidQ2 };
          } else if (
            [
              'rightHiddenLidInner',
              'rightHiddenLid',
              'rightHiddenLidOuter',
            ].includes(selectedAnchorKey)
          ) {
            next.rightEyeContourActive = true;
            next.rightHiddenLidInner = next.rightHiddenLidInner ?? { ...fullCur.rightHiddenLidInner };
            next.rightHiddenLid = next.rightHiddenLid ?? { ...fullCur.rightHiddenLid };
            next.rightHiddenLidOuter = next.rightHiddenLidOuter ?? { ...fullCur.rightHiddenLidOuter };
          } else if (
            ['leftIrisLeft', 'leftIrisRight', 'leftIrisTop', 'leftIrisBottom'].includes(selectedAnchorKey)
          ) {
            next.leftIrisContourActive = true;
            next.leftIrisLeft = next.leftIrisLeft ?? { ...fullCur.leftIrisLeft };
            next.leftIrisRight = next.leftIrisRight ?? { ...fullCur.leftIrisRight };
            next.leftIrisTop = next.leftIrisTop ?? { ...fullCur.leftIrisTop };
            next.leftIrisBottom = next.leftIrisBottom ?? { ...fullCur.leftIrisBottom };
          } else if (
            ['rightIrisLeft', 'rightIrisRight', 'rightIrisTop', 'rightIrisBottom'].includes(selectedAnchorKey)
          ) {
            next.rightIrisContourActive = true;
            next.rightIrisLeft = next.rightIrisLeft ?? { ...fullCur.rightIrisLeft };
            next.rightIrisRight = next.rightIrisRight ?? { ...fullCur.rightIrisRight };
            next.rightIrisTop = next.rightIrisTop ?? { ...fullCur.rightIrisTop };
            next.rightIrisBottom = next.rightIrisBottom ?? { ...fullCur.rightIrisBottom };
          } else if (selectedAnchorKey.startsWith('hair')) {
            next.hairContourActive = true;
          } else if (selectedAnchorKey.startsWith('face')) {
            next.faceContourActive = true;
          }
          landmarksRef.current = next;
          standbyOcularVersionRef.current += 1;
          return next;
        });
        return;
      }

      if (anchorOrganTab === 'hair') return;

      setLandmarks((prev) => {
        if (anchorOrganTab === 'face') {
          const next = translateFaceAnchors(prev, dx, dy);
          landmarksRef.current = next;
          standbyOcularVersionRef.current += 1;
          return next;
        }
        if (anchorOrganTab === 'mouth' || anchorNudgeTarget === 'mouth') {
          const next = translateMouthAnchors(prev, dx, dy, syncJawWithMouth);
          landmarksRef.current = next;
          standbyOcularVersionRef.current += 1;
          return next;
        }
        if (anchorOrganTab === 'chin') {
          const next = cloneLandmarks(prev);
          const chinKeys = ['chinJawLeft', 'chinLeft', 'chinBottom', 'chinRight', 'chinJawRight'] as const;
          for (const ck of chinKeys) {
            const curPt = prev[ck];
            if (curPt) {
              next[ck] = {
                x: clampCoord(curPt.x + dx),
                y: clampCoord(curPt.y + dy),
              };
            }
          }
          landmarksRef.current = next;
          standbyOcularVersionRef.current += 1;
          return next;
        }
        if (anchorOrganTab === 'glasses' || anchorNudgeTarget === 'glasses') {
          const cur = getGlassesConfig(prev);
          const next = cloneLandmarks(prev);
          next.glassesConfig = clampGlassesConfig(
            {
              ...cur,
              enabled: true,
              left: { ...cur.left, cx: cur.left.cx + dx, cy: cur.left.cy + dy },
              right: { ...cur.right, cx: cur.right.cx + dx, cy: cur.right.cy + dy },
            },
            next
          );
          landmarksRef.current = next;
          standbyOcularVersionRef.current += 1;
          return next;
        }
        const eyeTarget =
          anchorNudgeTarget === 'leftEye'
            ? 'left'
            : anchorNudgeTarget === 'rightEye'
              ? 'right'
              : 'both';
        const next = translateEyeAnchors(prev, dx, dy, eyeTarget, syncBrowWithEyes);
        landmarksRef.current = next;
        standbyOcularVersionRef.current += 1;
        return next;
      });
    },
    [
      anchorEditTarget,
      selectedAnchorKey,
      selectedBodyAnchorId,
      anchorOrganTab,
      anchorNudgeTarget,
      syncJawWithMouth,
      syncBrowWithEyes,
      showDetailedLipAnchors,
    ]
  );

  const handleScaleEyes = useCallback(
    (factor: number) => {
      pushUndoSnapshot();
      setLandmarks((prev) => {
        if (anchorNudgeTarget === 'glasses') {
          const cur = getGlassesConfig(prev);
          const next = cloneLandmarks(prev);
          next.glassesConfig = clampGlassesConfig(
            {
              ...cur,
              enabled: true,
              left: {
                ...cur.left,
                rx: Math.max(15, Math.min(240, Math.round(cur.left.rx * factor))),
                ry: Math.max(12, Math.min(200, Math.round(cur.left.ry * factor))),
              },
              right: {
                ...cur.right,
                rx: Math.max(15, Math.min(240, Math.round(cur.right.rx * factor))),
                ry: Math.max(12, Math.min(200, Math.round(cur.right.ry * factor))),
              },
            },
            next
          );
          landmarksRef.current = next;
          standbyOcularVersionRef.current += 1;
          return next;
        }
        const eyeTarget =
          anchorNudgeTarget === 'leftEye'
            ? 'left'
            : anchorNudgeTarget === 'rightEye'
              ? 'right'
              : 'both';
        const next = scaleEyeAnchors(prev, factor, eyeTarget);
        landmarksRef.current = next;
        standbyOcularVersionRef.current += 1;
        return next;
      });
    },
    [anchorNudgeTarget, pushUndoSnapshot]
  );

  const handleScaleIris = useCallback(
    (factor: number) => {
      pushUndoSnapshot();
      setLandmarks((prev) => {
        const eyeTarget =
          anchorNudgeTarget === 'leftEye'
            ? 'left'
            : anchorNudgeTarget === 'rightEye'
              ? 'right'
              : 'both';
        const next = scaleIrisAnchors(prev, factor, eyeTarget);
        landmarksRef.current = next;
        standbyOcularVersionRef.current += 1;
        return next;
      });
    },
    [anchorNudgeTarget, pushUndoSnapshot]
  );

  const handleSetIrisScale = useCallback(
    (nextScale: number, side: 'both' | 'left' | 'right' = 'both') => {
      pushUndoSnapshot();
      previewEyeInEditorRef.current = true;
      setPreviewEyeInEditor(true);
      setLandmarks((prev) => {
        const effSide = prev.syncBothEyes !== false ? 'both' : side;
        const next = setIrisScaleAnchors(prev, nextScale, effSide);
        landmarksRef.current = next;
        standbyOcularVersionRef.current += 1;
        return next;
      });
    },
    [pushUndoSnapshot]
  );

  const handleSetEyeRadius = useCallback(
    (nextRadiusNorm: number, side: 'both' | 'left' | 'right' = 'both') => {
      const clampedR = Math.max(0.025, Math.min(0.135, nextRadiusNorm));
      previewEyeInEditorRef.current = true;
      setPreviewEyeInEditor(true);
      setLandmarks((prev) => {
        const next = cloneLandmarks(prev);
        const effSide = prev.syncBothEyes !== false ? 'both' : side;
        if (effSide === 'both' || effSide === 'left') {
          syncEyeCircleSubAnchors(next, 'left', next.leftEye, clampedR);
        }
        if (effSide === 'both' || effSide === 'right') {
          syncEyeCircleSubAnchors(next, 'right', next.rightEye, clampedR);
        }
        landmarksRef.current = next;
        standbyOcularVersionRef.current += 1;
        return next;
      });
    },
    []
  );

  const handleUpdateEyeCustomConfig = useCallback(
    (
      updater: (prev: EyeCustomConfig) => EyeCustomConfig,
      side: 'both' | 'left' | 'right' = 'both'
    ) => {
      previewEyeInEditorRef.current = true;
      setPreviewEyeInEditor(true);
      setLandmarks((prev) => {
        const next = cloneLandmarks(prev);
        const effSide = next.syncBothEyes !== false ? 'both' : side;
        if (effSide === 'both') {
          const refSide: 'left' | 'right' = side === 'right' ? 'right' : 'left';
          const updated = clampEyeCustomConfig(updater(getEyeCustomConfig(next, refSide)));
          const leftCur = getEyeCustomConfig(next, 'left');
          const rightCur = getEyeCustomConfig(next, 'right');
          next.leftEyeConfig =
            refSide === 'left'
              ? clampEyeCustomConfig({
                  ...updated,
                  ...(leftCur.perspectiveOcclusion ? { perspectiveOcclusion: leftCur.perspectiveOcclusion } : {}),
                })
              : clampEyeCustomConfig({
                  ...updated,
                  mask: { ...updated.mask },
                  ...(updated.lashConfig ? { lashConfig: { ...updated.lashConfig } } : {}),
                  ...(leftCur.perspectiveOcclusion ? { perspectiveOcclusion: leftCur.perspectiveOcclusion } : {}),
                  pupilOffsetX: leftCur.pupilOffsetX,
                  pupilOffsetY: updated.pupilOffsetY,
                });
          next.rightEyeConfig =
            refSide === 'right'
              ? clampEyeCustomConfig({
                  ...updated,
                  ...(rightCur.perspectiveOcclusion ? { perspectiveOcclusion: rightCur.perspectiveOcclusion } : {}),
                })
              : clampEyeCustomConfig({
                  ...updated,
                  mask: { ...updated.mask },
                  ...(updated.lashConfig ? { lashConfig: { ...updated.lashConfig } } : {}),
                  ...(rightCur.perspectiveOcclusion ? { perspectiveOcclusion: rightCur.perspectiveOcclusion } : {}),
                  pupilOffsetX: rightCur.pupilOffsetX,
                  pupilOffsetY: updated.pupilOffsetY,
                });
        } else if (effSide === 'left') {
          next.leftEyeConfig = clampEyeCustomConfig(updater(getEyeCustomConfig(next, 'left')));
        } else if (effSide === 'right') {
          next.rightEyeConfig = clampEyeCustomConfig(updater(getEyeCustomConfig(next, 'right')));
        }
        landmarksRef.current = next;
        standbyOcularVersionRef.current += 1;
        return next;
      });
    },
    []
  );

  const handleUpdateEyePerspectiveOcclusion = useCallback(
    (side: 'left' | 'right', patch: Partial<EyePerspectiveOcclusion>) => {
      previewEyeInEditorRef.current = true;
      setPreviewEyeInEditor(true);
      setLandmarks((prev) => {
        const next = cloneLandmarks(prev);
        const key = side === 'left' ? 'leftEyeConfig' : 'rightEyeConfig';
        const curCfg = getEyeCustomConfig(next, side);
        const curOcc = curCfg.perspectiveOcclusion ?? { ...DEFAULT_PERSPECTIVE_OCCLUSION };
        next[key] = clampEyeCustomConfig({
          ...curCfg,
          perspectiveOcclusion: {
            ...curOcc,
            ...patch,
          },
        });
        landmarksRef.current = next;
        standbyOcularVersionRef.current += 1;
        return next;
      });
    },
    []
  );

  const handleAutoAdaptEyeOcclusionFromPerspective = useCallback(() => {
    previewEyeInEditorRef.current = true;
    setPreviewEyeInEditor(true);
    setShowEyeRigAnchors(true);
    setLandmarks((prev) => {
      const next = cloneLandmarks(prev);
      const persp = getMouthPerspectiveConfig(next);
      const est = estimateMouthPerspectiveFromLandmarks(next);
      const yawDeg = persp.enabled ? persp.yawDeg : est.yawDeg;
      const absYaw = Math.abs(yawDeg);
      const leftCur = getEyeCustomConfig(next, 'left');
      const rightCur = getEyeCustomConfig(next, 'right');

      if (absYaw < 14) {
        next.leftEyeConfig = clampEyeCustomConfig({
          ...leftCur,
          perspectiveOcclusion: {
            ...(leftCur.perspectiveOcclusion ?? DEFAULT_PERSPECTIVE_OCCLUSION),
            enabled: false,
          },
        });
        next.rightEyeConfig = clampEyeCustomConfig({
          ...rightCur,
          perspectiveOcclusion: {
            ...(rightCur.perspectiveOcclusion ?? DEFAULT_PERSPECTIVE_OCCLUSION),
            enabled: false,
          },
        });
      } else {
        const farSide: 'left' | 'right' = yawDeg < 0 ? 'left' : 'right';
        const nearSide: 'left' | 'right' = farSide === 'left' ? 'right' : 'left';
        const inset = Math.round(Math.min(0.72, Math.max(0.18, (absYaw - 12) / 90)) * 100) / 100;
        const farAngle = farSide === 'left' ? -10 : 10;
        const farCur = farSide === 'left' ? leftCur : rightCur;
        const nearCur = nearSide === 'left' ? leftCur : rightCur;
        next[farSide === 'left' ? 'leftEyeConfig' : 'rightEyeConfig'] = clampEyeCustomConfig({
          ...farCur,
          perspectiveOcclusion: {
            enabled: true,
            side: 'inner',
            inset,
            angleDeg: farAngle,
            curvature: 0.14,
          },
        });
        next[nearSide === 'left' ? 'leftEyeConfig' : 'rightEyeConfig'] = clampEyeCustomConfig({
          ...nearCur,
          perspectiveOcclusion: {
            ...(nearCur.perspectiveOcclusion ?? DEFAULT_PERSPECTIVE_OCCLUSION),
            enabled: false,
          },
        });
        setOcclusionEditSide(farSide);
      }
      landmarksRef.current = next;
      standbyOcularVersionRef.current += 1;
      return next;
    });
  }, []);

  const handleToggleSyncBothEyes = useCallback(
    (nextSync: boolean, sourceSide: 'left' | 'right' = 'left') => {
      previewEyeInEditorRef.current = true;
      setPreviewEyeInEditor(true);
      if (nextSync) {
        setIrisScaleTarget('both');
        setLandmarks((prev) => {
          const next = syncEyeConfigsConsistent(prev, sourceSide, pupilSymmetry);
          landmarksRef.current = next;
          standbyOcularVersionRef.current += 1;
          return next;
        });
      } else {
        setLandmarks((prev) => {
          const next = cloneLandmarks(prev);
          next.syncBothEyes = false;
          landmarksRef.current = next;
          standbyOcularVersionRef.current += 1;
          return next;
        });
      }
    },
    [pupilSymmetry]
  );

  const handleUpdateEyeMaskShape = useCallback(
    (patch: Partial<EyeMaskShape>, side: 'both' | 'left' | 'right' = 'both') => {
      handleUpdateEyeCustomConfig(
        (cur) => ({
          ...cur,
          maskPreset: 'custom',
          mask: { ...cur.mask, ...patch },
        }),
        side
      );
    },
    [handleUpdateEyeCustomConfig]
  );

  const handleApplyEyeMaskPreset = useCallback(
    (preset: Exclude<EyeMaskPreset, 'custom'>, side: 'both' | 'left' | 'right' = 'both') => {
      handleUpdateEyeCustomConfig(
        (cur) => ({
          ...cur,
          maskPreset: preset,
          mask: { ...EYE_MASK_PRESETS[preset] },
        }),
        side
      );
    },
    [handleUpdateEyeCustomConfig]
  );

  const handleUpdateSymmetricPupilPosition = useCallback(
    (sourceSide: 'left' | 'right', offsetX: number, offsetY: number) => {
      previewEyeInEditorRef.current = true;
      setPreviewEyeInEditor(true);
      setLandmarks((prev) => {
        const next = applySymmetricPupilPosition(
          prev,
          sourceSide,
          offsetX,
          offsetY,
          pupilSymmetry
        );
        landmarksRef.current = next;
        return next;
      });
    },
    [pupilSymmetry]
  );

  const handleChangePupilSymmetry = useCallback(
    (nextMode: PupilSymmetryMode, referenceSide: 'left' | 'right' = 'left') => {
      setPupilSymmetry(nextMode);
      previewEyeInEditorRef.current = true;
      setPreviewEyeInEditor(true);
      setLandmarks((prev) => {
        const next = syncSymmetricPupils(prev, referenceSide, nextMode);
        landmarksRef.current = next;
        return next;
      });
    },
    []
  );

  const handleResetEyeCustomization = useCallback(
    (side: 'both' | 'left' | 'right' = 'both') => {
      setLandmarks((prev) => {
        const next = cloneLandmarks(prev);
        const fresh = (): EyeCustomConfig => ({
          ...DEFAULT_EYE_CUSTOM_CONFIG,
          mask: { ...EYE_MASK_PRESETS.circle },
        });
        if (side === 'both') {
          next.leftEyeConfig = fresh();
          next.rightEyeConfig = fresh();
        } else if (side === 'left') {
          const rightCur = getEyeCustomConfig(next, 'right');
          const keptX =
            pupilSymmetry === 'mirror' ? -rightCur.pupilOffsetX : rightCur.pupilOffsetX;
          next.leftEyeConfig = {
            ...fresh(),
            pupilOffsetX: keptX === 0 ? 0 : keptX,
            pupilOffsetY: rightCur.pupilOffsetY,
          };
        } else {
          const leftCur = getEyeCustomConfig(next, 'left');
          const keptX =
            pupilSymmetry === 'mirror' ? -leftCur.pupilOffsetX : leftCur.pupilOffsetX;
          next.rightEyeConfig = {
            ...fresh(),
            pupilOffsetX: keptX === 0 ? 0 : keptX,
            pupilOffsetY: leftCur.pupilOffsetY,
          };
        }
        landmarksRef.current = next;
        standbyOcularVersionRef.current += 1;
        return next;
      });
    },
    [pupilSymmetry]
  );

  const handleUpdateEyebrowConfig = useCallback(
    (patch: Partial<EyebrowConfig>) => {
      previewEyeInEditorRef.current = true;
      setPreviewEyeInEditor(true);
      setLandmarks((prev) => {
        const next = cloneLandmarks(prev);
        const cur = getEyebrowConfig(next);
        next.eyebrowConfig = clampEyebrowConfig({ ...cur, ...patch });
        landmarksRef.current = next;
        standbyOcularVersionRef.current += 1;
        return next;
      });
    },
    []
  );

  const handleApplyEyebrowPreset = useCallback((presetId: EyebrowStylePreset) => {
    previewEyeInEditorRef.current = true;
    setPreviewEyeInEditor(true);
    setLandmarks((prev) => {
      const next = cloneLandmarks(prev);
      const cur = getEyebrowConfig(next);
      const preset = EYEBROW_STYLE_PRESETS[presetId];
      next.eyebrowConfig = clampEyebrowConfig({
        ...cur,
        ...preset,
      });
      landmarksRef.current = next;
      standbyOcularVersionRef.current += 1;
      return next;
    });
  }, []);

  const handleResetEyebrowConfig = useCallback(() => {
    setLandmarks((prev) => {
      const next = cloneLandmarks(prev);
      next.eyebrowConfig = { ...DEFAULT_EYEBROW_CONFIG };
      landmarksRef.current = next;
      standbyOcularVersionRef.current += 1;
      return next;
    });
  }, []);

  const handleUpdateEyeMotionConfig = useCallback(
    (patch: Partial<EyeMotionConfig>) => {
      setLandmarks((prev) => {
        const next = cloneLandmarks(prev);
        const cur = getEyeMotionConfig(next);
        next.eyeMotionConfig = clampEyeMotionConfig({ ...cur, ...patch });
        landmarksRef.current = next;
        standbyOcularVersionRef.current += 1;
        return next;
      });
    },
    []
  );

  const handleApplyEyeMotionPreset = useCallback((presetId: EyeMotionPresetId) => {
    setLandmarks((prev) => {
      const next = cloneLandmarks(prev);
      const preset = EYE_MOTION_PRESETS[presetId] ?? DEFAULT_EYE_MOTION_CONFIG;
      next.eyeMotionConfig = clampEyeMotionConfig(preset);
      landmarksRef.current = next;
      standbyOcularVersionRef.current += 1;
      return next;
    });
  }, []);

  const handleResetEyeMotionConfig = useCallback(() => {
    setLandmarks((prev) => {
      const next = cloneLandmarks(prev);
      next.eyeMotionConfig = { ...DEFAULT_EYE_MOTION_CONFIG };
      landmarksRef.current = next;
      standbyOcularVersionRef.current += 1;
      return next;
    });
  }, []);

  const handleUpdateGlassesConfig = useCallback(
    (patch: Partial<GlassesFrameConfig>) => {
      setLandmarks((prev) => {
        const next = cloneLandmarks(prev);
        const cur = getGlassesConfig(next);
        next.glassesConfig = clampGlassesConfig({ ...cur, ...patch }, next);
        landmarksRef.current = next;
        standbyOcularVersionRef.current += 1;
        return next;
      });
    },
    []
  );

  const handleApplyGlassesPreset = useCallback((presetId: GlassesFrameShapePreset) => {
    setLandmarks((prev) => {
      const next = cloneLandmarks(prev);
      const cur = getGlassesConfig(next);
      const presetData = GLASSES_SHAPE_PRESETS[presetId];
      next.glassesConfig = clampGlassesConfig(
        {
          ...cur,
          enabled: true,
          preset: presetId,
          ...presetData,
        },
        next
      );
      landmarksRef.current = next;
      standbyOcularVersionRef.current += 1;
      return next;
    });
  }, []);

  const handleResetGlassesConfig = useCallback(() => {
    setLandmarks((prev) => {
      const next = cloneLandmarks(prev);
      next.glassesConfig = deriveDefaultGlassesConfig(next, false);
      landmarksRef.current = next;
      standbyOcularVersionRef.current += 1;
      return next;
    });
  }, []);

  const handleRotateSelectedAnchors = useCallback(
    (deltaDeg: number) => {
      pushUndoSnapshot();
      const angleRad = (deltaDeg * Math.PI) / 180;
      setLandmarks((prev) => {
        if (anchorOrganTab === 'mouth' || anchorNudgeTarget === 'mouth') {
          const next = rotateMouthAnchors(prev, angleRad, syncJawWithMouth);
          landmarksRef.current = next;
          standbyOcularVersionRef.current += 1;
          return next;
        }
        if (anchorOrganTab === 'glasses' || anchorNudgeTarget === 'glasses') {
          const cur = getGlassesConfig(prev);
          const next = cloneLandmarks(prev);
          next.glassesConfig = clampGlassesConfig(
            {
              ...cur,
              enabled: true,
              left: { ...cur.left, tiltDeg: Math.round((cur.left.tiltDeg + deltaDeg) * 10) / 10 },
              right: { ...cur.right, tiltDeg: Math.round((cur.right.tiltDeg - deltaDeg) * 10) / 10 },
            },
            next
          );
          landmarksRef.current = next;
          standbyOcularVersionRef.current += 1;
          return next;
        }
        const eyeTarget =
          anchorNudgeTarget === 'leftEye'
            ? 'left'
            : anchorNudgeTarget === 'rightEye'
              ? 'right'
              : 'both';
        const next = rotateEyeAnchors(prev, angleRad, eyeTarget, syncBrowWithEyes);
        landmarksRef.current = next;
        standbyOcularVersionRef.current += 1;
        return next;
      });
    },
    [anchorOrganTab, anchorNudgeTarget, syncJawWithMouth, syncBrowWithEyes, pushUndoSnapshot]
  );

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
      const nextZoom = rawNext < 1.04 && factor < 1 ? 1 : rawNext;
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

  const handleStagePointerDownCapture = (e: React.PointerEvent) => {
    if (!editingAnchors || placingEyeStep !== 'idle') return;
    if (e.pointerType !== 'touch') return;
    anchorTouchPtsRef.current.set(e.pointerId, {
      clientX: e.clientX,
      clientY: e.clientY,
    });
    if (anchorTouchPtsRef.current.size >= 2) {
      e.stopPropagation();
      e.preventDefault();
      panDragStartRef.current = null;
      setIsPanningStage(false);
      marqueeStartRef.current = null;
      marqueeRectRef.current = null;
      setMarqueeZoomRect(null);
      const pts = Array.from(anchorTouchPtsRef.current.values());
      const p1 = pts[0];
      const p2 = pts[1];
      const dist = Math.max(8, Math.hypot(p2.clientX - p1.clientX, p2.clientY - p1.clientY));
      const midX = (p1.clientX + p2.clientX) * 0.5;
      const midY = (p1.clientY + p2.clientY) * 0.5;
      const el = stageViewportRef.current;
      if (el) {
        const rect = el.getBoundingClientRect();
        const cx = midX - (rect.left + rect.width / 2);
        const cy = midY - (rect.top + rect.height / 2);
        const curZoom = anchorZoomRef.current;
        const curPan = anchorPanRef.current;
        pinchStartRef.current = {
          dist,
          zoom: curZoom,
          ox: (cx - curPan.x) / curZoom,
          oy: (cy - curPan.y) / curZoom,
        };
        setIsPinchingStage(true);
      }
    }
  };

  const handleStagePointerMoveCapture = (e: React.PointerEvent) => {
    if (!editingAnchors || e.pointerType !== 'touch') return;
    if (!anchorTouchPtsRef.current.has(e.pointerId)) return;
    anchorTouchPtsRef.current.set(e.pointerId, {
      clientX: e.clientX,
      clientY: e.clientY,
    });
    const pinch = pinchStartRef.current;
    if (!pinch || anchorTouchPtsRef.current.size < 2) return;
    e.stopPropagation();
    e.preventDefault();
    const pts = Array.from(anchorTouchPtsRef.current.values());
    const p1 = pts[0];
    const p2 = pts[1];
    const dist = Math.max(8, Math.hypot(p2.clientX - p1.clientX, p2.clientY - p1.clientY));
    const midX = (p1.clientX + p2.clientX) * 0.5;
    const midY = (p1.clientY + p2.clientY) * 0.5;
    const el = stageViewportRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const cx = midX - (rect.left + rect.width / 2);
    const cy = midY - (rect.top + rect.height / 2);
    const nextZoom = Math.max(
      1,
      Math.min(6, Number((pinch.zoom * (dist / pinch.dist)).toFixed(2)))
    );
    const nextPan =
      nextZoom <= 1
        ? { x: 0, y: 0 }
        : clampPan(cx - nextZoom * pinch.ox, cy - nextZoom * pinch.oy, nextZoom);
    anchorZoomRef.current = nextZoom;
    anchorPanRef.current = nextPan;
    applyStageTransformDom(nextPan.x, nextPan.y, nextZoom, true);
  };

  const handleStagePointerUpCapture = (e: React.PointerEvent) => {
    if (e.pointerType !== 'touch') return;
    anchorTouchPtsRef.current.delete(e.pointerId);
    if (anchorTouchPtsRef.current.size < 2) {
      if (pinchStartRef.current) {
        pinchStartRef.current = null;
        if (stageInnerTransformRef.current) {
          stageInnerTransformRef.current.style.transition = '';
        }
        setAnchorZoom(anchorZoomRef.current);
        setAnchorPan(anchorPanRef.current);
      }
      setIsPinchingStage(false);
    }
  };

  const handleStagePointerDown = (e: React.PointerEvent) => {
    if (!editingAnchors || placingEyeStep !== 'idle') return;
    if (anchorTouchPtsRef.current.size >= 2 || isPinchingStage) return;

    const wantsBoxZoom =
      e.button === 0 &&
      (anchorCanvasTool === 'box-zoom' || (e.shiftKey && anchorCanvasTool === 'edit'));
    if (wantsBoxZoom) {
      const rect = e.currentTarget.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      e.preventDefault();
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
      marqueeStartRef.current = {
        clientX: e.clientX,
        clientY: e.clientY,
        pointerId: e.pointerId,
        rect,
      };
      const initRect = {
        left: Math.max(0, Math.min(rect.width, e.clientX - rect.left)),
        top: Math.max(0, Math.min(rect.height, e.clientY - rect.top)),
        width: 0,
        height: 0,
      };
      marqueeRectRef.current = initRect;
      setMarqueeZoomRect(initRect);
      return;
    }

    const wantsPan =
      e.button === 1 || anchorCanvasTool === 'pan' || spacePanHeld || anchorZoomRef.current > 1;
    if (!wantsPan || anchorZoomRef.current <= 1) return;
    e.preventDefault();
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    panDragStartRef.current = {
      clientX: e.clientX,
      clientY: e.clientY,
      panX: anchorPanRef.current.x,
      panY: anchorPanRef.current.y,
    };
    setIsPanningStage(true);
  };

  const handleStagePointerMove = (e: React.PointerEvent) => {
    const marquee = marqueeStartRef.current;
    if (marquee && e.pointerId === marquee.pointerId) {
      const { rect } = marquee;
      const x1 = Math.max(0, Math.min(rect.width, marquee.clientX - rect.left));
      const y1 = Math.max(0, Math.min(rect.height, marquee.clientY - rect.top));
      const x2 = Math.max(0, Math.min(rect.width, e.clientX - rect.left));
      const y2 = Math.max(0, Math.min(rect.height, e.clientY - rect.top));
      const nextBox = {
        left: Math.min(x1, x2),
        top: Math.min(y1, y2),
        width: Math.abs(x2 - x1),
        height: Math.abs(y2 - y1),
      };
      marqueeRectRef.current = nextBox;
      const boxEl = marqueeBoxElRef.current;
      if (boxEl) {
        boxEl.style.left = `${nextBox.left}px`;
        boxEl.style.top = `${nextBox.top}px`;
        boxEl.style.width = `${nextBox.width}px`;
        boxEl.style.height = `${nextBox.height}px`;
      }
      return;
    }

    const start = panDragStartRef.current;
    if (!start) return;
    const dx = e.clientX - start.clientX;
    const dy = e.clientY - start.clientY;
    const nextPan = clampPan(start.panX + dx, start.panY + dy, anchorZoomRef.current);
    anchorPanRef.current = nextPan;
    applyStageTransformDom(nextPan.x, nextPan.y, anchorZoomRef.current, true);
  };

  const handleStagePointerUp = (e: React.PointerEvent) => {
    const marquee = marqueeStartRef.current;
    if (marquee && e.pointerId === marquee.pointerId) {
      try {
        (e.currentTarget as HTMLElement).releasePointerCapture(e.pointerId);
      } catch {
        // Ignore if already released
      }
      const { rect } = marquee;
      const x1 = Math.max(0, Math.min(rect.width, marquee.clientX - rect.left));
      const y1 = Math.max(0, Math.min(rect.height, marquee.clientY - rect.top));
      const x2 = Math.max(0, Math.min(rect.width, e.clientX - rect.left));
      const y2 = Math.max(0, Math.min(rect.height, e.clientY - rect.top));
      const boxW = Math.abs(x2 - x1);
      const boxH = Math.abs(y2 - y1);
      marqueeStartRef.current = null;
      marqueeRectRef.current = null;
      setMarqueeZoomRect(null);

      if (boxW >= 14 && boxH >= 14) {
        const boxMidX = (x1 + x2) * 0.5;
        const boxMidY = (y1 + y2) * 0.5;
        const curZoom = anchorZoomRef.current;
        const curPan = anchorPanRef.current;
        const cx = boxMidX - rect.width * 0.5;
        const cy = boxMidY - rect.height * 0.5;
        const imgNormX = ((cx - curPan.x) / curZoom / rect.width + 0.5) * 1000;
        const imgNormY = ((cy - curPan.y) / curZoom / rect.height + 0.5) * 1000;
        const scaleMult = Math.min(rect.width / boxW, rect.height / boxH);
        const targetZoom = Math.max(1.3, Math.min(6, curZoom * scaleMult));
        updateAnchorZoom(targetZoom, {
          x: Math.max(0, Math.min(1000, imgNormX)),
          y: Math.max(0, Math.min(1000, imgNormY)),
        });
      } else {
        const curZoom = anchorZoomRef.current;
        const nextZoom = e.altKey
          ? curZoom <= 1.25
            ? 1
            : curZoom - 0.85
          : curZoom < 1.3
            ? 2.4
            : curZoom + 0.9;
        zoomAtViewportClientPoint(nextZoom, e.clientX, e.clientY);
      }
      return;
    }

    if (!panDragStartRef.current) return;
    try {
      (e.currentTarget as HTMLElement).releasePointerCapture(e.pointerId);
    } catch {
      // Ignore if already released
    }
    panDragStartRef.current = null;
    if (stageInnerTransformRef.current) {
      stageInnerTransformRef.current.style.transition = '';
    }
    setAnchorPan(anchorPanRef.current);
    setIsPanningStage(false);
  };

  const handleStagePointerLeave = () => {
    // Mouse tracking removed for extreme lip-sync performance
  };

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
        refs.anchorOrganTab !== organ &&
        !(refs.anchorOrganTab === 'face' && organ === 'chin')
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
      if (m && tab !== 'all' && m.organ !== tab && !(tab === 'face' && m.organ === 'chin')) {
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

  return (
    <div className="min-h-screen bg-slate-50/80 text-slate-900">
      <h1 className="sr-only">VoxFrame — Lip-Sync Avatar Studio</h1>
      {/* Top Studio Bar (Setup Mode only) */}
      {stageMode === 'setup' && (
      <header className="sticky top-0 z-30 border-b border-slate-200/90 bg-white/95 backdrop-blur-md">
        <div className="mx-auto flex h-12 sm:h-14 max-w-[1440px] items-center justify-between gap-3 sm:gap-6 px-3 sm:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <a
              href="#studio"
              onClick={() => setStudioInspectorTab('voice')}
              className="text-base font-bold tracking-tight text-slate-950 whitespace-nowrap shrink-0"
            >
              VoxFrame
            </a>
            <span className="hidden md:inline-block h-4 w-px bg-slate-200 shrink-0" />
            <button
              type="button"
              onClick={() => {
                setStudioInspectorTab('cast');
                document.getElementById('studio-workbench')?.scrollIntoView({ behavior: 'smooth' });
              }}
              title="Switch portrait or calibrate face anchors"
              className="hidden md:inline-flex min-w-0 items-center gap-1.5 text-xs text-slate-500 transition-colors hover:text-slate-900 cursor-pointer"
            >
              <span className="truncate max-w-[140px] font-medium text-slate-800">
                {analysis.speciesOrLabel}
              </span>
              <span aria-hidden="true">·</span>
              <span className="capitalize whitespace-nowrap">{analysis.mouthStyle}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums whitespace-nowrap">
                {analysis.detected ? `${Math.round(analysis.confidence * 100)}%` : 'Manual'}
              </span>
            </button>
          </div>

          <nav className="hidden lg:flex items-center gap-6 text-sm font-medium text-slate-500">
            {(
              [
                { id: 'voice', label: 'Voice' },
                { id: 'cast', label: 'Cast & Rig' },
                { id: 'oral', label: 'Oral & Teeth' },
                { id: 'performance', label: 'Performance' },
                { id: 'export', label: 'Export' },
              ] as const
            ).map((item) => {
              const active = studioInspectorTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setStudioInspectorTab(item.id);
                    if (item.id === 'oral' && !isLiveRef.current) {
                      setOralDebugActive(true);
                    }
                    document.getElementById('studio-workbench')?.scrollIntoView({ behavior: 'smooth' });
                  }}
                  className={`relative py-1 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    active ? 'text-slate-950 font-semibold' : 'hover:text-slate-900'
                  }`}
                >
                  {item.label}
                  {active && (
                    <span className="absolute inset-x-0 -bottom-[15px] h-0.5 bg-blue-600" />
                  )}
                </button>
              );
            })}
            <a
              href="#meet"
              className="py-1 transition-colors hover:text-slate-900 whitespace-nowrap shrink-0"
            >
              Google Meet
            </a>
          </nav>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleReturnToCleanFullscreen}
              title="Return to clean fullscreen avatar view"
              className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Maximize2 className="h-3.5 w-3.5 text-slate-600" />
              <span className="hidden sm:inline">Clean View</span>
            </button>

            <label
              htmlFor="header-default-lang"
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50/70 px-2 py-1.5 text-xs font-medium text-slate-700 min-h-[36px]"
              title="Default Language for Speech & Live Call"
            >
              <Globe className="h-3.5 w-3.5 text-slate-500 shrink-0" />
              <select
                id="header-default-lang"
                value={defaultLanguage}
                onChange={(e) =>
                  handleDefaultLanguageChange(e.target.value as DefaultLanguage)
                }
                className="max-w-[90px] sm:max-w-none truncate bg-transparent text-xs font-semibold text-slate-900 focus:outline-none cursor-pointer"
              >
                {DEFAULT_LANGUAGE_OPTIONS.map((opt) => (
                  <option key={opt.id} value={opt.id}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </label>

            <button
              type="button"
              onClick={handleToggleLiveVideo}
              className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-lg px-3 sm:px-3.5 py-1.5 text-xs sm:text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 whitespace-nowrap shrink-0 cursor-pointer ${
                isLive
                  ? 'bg-red-600 text-white hover:bg-red-700 focus-visible:outline-red-600'
                  : 'bg-blue-600 text-white hover:bg-blue-700 focus-visible:outline-blue-600'
              }`}
            >
              {isLive ? (
                <>
                  <VideoOff className="h-4 w-4" />
                  <span>Stop<span className="hidden sm:inline"> Video</span></span>
                </>
              ) : (
                <>
                  <Video className="h-4 w-4" />
                  <span>Start<span className="hidden sm:inline"> Video</span></span>
                </>
              )}
            </button>
          </div>
        </div>
      </header>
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
                  <div
                    ref={mobileTopHeaderDragRef}
                    onPointerDown={handleMobileTopHeaderPointerDown}
                    onClickCapture={handleMobileTopHeaderClickCapture}
                    className="flex lg:hidden w-full h-11 shrink-0 items-center justify-between gap-2 border-b border-white/10 bg-slate-950 px-2 text-[11px] overflow-x-auto no-scrollbar cursor-grab select-none"
                  >
                    <div className="flex items-center gap-1 shrink-0 py-0.5">
                      <button
                        type="button"
                        onClick={handleToggleEditingAnchors}
                    onPointerEnter={preloadAnchorWorkbench}
                    onTouchStart={preloadAnchorWorkbench}
                    onFocus={preloadAnchorWorkbench}
                        className="inline-flex h-8 items-center gap-1 rounded-md bg-emerald-600 px-2 font-semibold text-white whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        <Check className="h-3.5 w-3.5" />
                        完成
                      </button>
                      <button
                        type="button"
                        onClick={() => handleSaveAnchorConfig(undefined, { saveToCurrentProfile: true })}
                        className={`inline-flex h-8 items-center gap-1 rounded-md px-2 font-semibold text-white whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                          anchorSaveNotice
                            ? 'bg-emerald-600 ring-1 ring-emerald-300/60'
                            : 'bg-blue-600'
                        }`}
                      >
                        {anchorSaveNotice ? (
                          <>
                            <Check className="h-3.5 w-3.5" />
                            已保存
                          </>
                        ) : (
                          <>
                            <Save className="h-3.5 w-3.5" />
                            保存
                          </>
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={handleUndoAnchor}
                        disabled={!canUndoAnchor}
                        title="撤销当前操作 (Ctrl+Z)"
                        className="inline-flex h-8 items-center gap-1 rounded-md bg-white/10 px-2 font-medium text-slate-200 hover:bg-white/20 disabled:opacity-35 disabled:cursor-not-allowed whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        <Undo2 className="h-3.5 w-3.5" />
                        撤销
                      </button>
                      <button
                        type="button"
                        onClick={handleRedoAnchor}
                        disabled={!canRedoAnchor}
                        title="重做操作 (Ctrl+Y / Shift+Ctrl+Z)"
                        className="inline-flex h-8 items-center gap-0.5 rounded-md bg-white/10 px-1.5 font-medium text-slate-200 hover:bg-white/20 disabled:opacity-35 disabled:cursor-not-allowed whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        <Redo2 className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={handleResetToOrigin}
                        title="重置锚点与视角回到初始原点"
                        className="inline-flex h-8 items-center gap-1 rounded-md bg-white/10 px-2 font-medium text-slate-200 hover:bg-white/20 whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        <RotateCcw className="h-3.5 w-3.5" />
                        原点
                      </button>
                    </div>

                    <div className="flex items-center gap-1 shrink-0 py-0.5">
                      <button
                        type="button"
                        onClick={handlePlaySampleVoiceInEditor}
                        className={`inline-flex h-8 items-center gap-1 rounded-md px-2 font-semibold cursor-pointer whitespace-nowrap shrink-0 ${
                          isPlayingGeneratedAudio
                            ? 'bg-rose-500 text-white'
                            : 'bg-emerald-500 text-slate-950'
                        }`}
                      >
                        {isPlayingGeneratedAudio ? (
                          <Square className="h-3 w-3 fill-current" />
                        ) : (
                          <Play className="h-3 w-3 fill-current" />
                        )}
                        {isPlayingGeneratedAudio ? '停止' : '示例'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setLoopAudio((v) => !v)}
                        aria-pressed={loopAudio}
                        className={`inline-flex h-8 items-center gap-0.5 rounded-md px-2 font-semibold cursor-pointer whitespace-nowrap shrink-0 ${
                          loopAudio
                            ? 'bg-amber-400 text-slate-950'
                            : 'bg-white/10 text-slate-300'
                        }`}
                      >
                        <Repeat className="h-3 w-3" />
                        循环
                      </button>
                      <button
                        type="button"
                        onClick={handleToggleFreezeAnchorSway}
                        aria-pressed={freezeAnchorSway}
                        title="一键禁止图片摆动"
                        className={`inline-flex h-8 items-center gap-0.5 rounded-md px-2 font-semibold cursor-pointer whitespace-nowrap shrink-0 ${
                          freezeAnchorSway
                            ? 'bg-amber-400 text-slate-950'
                            : 'bg-white/10 text-slate-200'
                        }`}
                      >
                        {freezeAnchorSway ? (
                          <Lock className="h-3 w-3" />
                        ) : (
                          <Pause className="h-3 w-3" />
                        )}
                        {freezeAnchorSway ? '已静止' : '禁摆'}
                      </button>
                      <button
                        type="button"
                        onClick={handleToggleShowAnchorMeshOverlay}
                        aria-pressed={showAnchorMeshOverlay}
                        title="编辑锚点时实时查看面部/口型/眼睑/身体网格形变"
                        className={`inline-flex h-8 items-center gap-0.5 rounded-md px-2 font-semibold cursor-pointer whitespace-nowrap shrink-0 ${
                          showAnchorMeshOverlay
                            ? 'bg-cyan-400 text-slate-950'
                            : 'bg-white/10 text-slate-200'
                        }`}
                      >
                        <Grid3x3 className="h-3 w-3" />
                        网格
                      </button>
                      <button
                        type="button"
                        onClick={() => setMobileEditorExpandedStage((v) => !v)}
                        aria-pressed={mobileEditorExpandedStage}
                        title={mobileEditorExpandedStage ? '切换紧凑人物窗口' : '放大人物窗口'}
                        className={`inline-flex h-8 items-center gap-0.5 rounded-md px-2 font-medium cursor-pointer whitespace-nowrap shrink-0 ${
                          mobileEditorExpandedStage
                            ? 'bg-sky-500 text-white'
                            : 'bg-white/10 text-slate-200'
                        }`}
                      >
                        {mobileEditorExpandedStage ? (
                          <Minimize2 className="h-3 w-3" />
                        ) : (
                          <Maximize2 className="h-3 w-3" />
                        )}
                        {mobileEditorExpandedStage ? '收起' : '大窗'}
                      </button>
                    </div>
                  </div>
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
                            ? 'w-[min(calc(100vw-16px),58dvh)] h-[min(calc(100vw-16px),58dvh)]'
                            : 'w-[min(calc(100vw-16px),43dvh)] h-[min(calc(100vw-16px),43dvh)]'
                        } my-1.5 rounded-xl shadow-2xl ring-1 ring-white/10 lg:my-0 lg:w-[min(calc(100vw-500px),calc(100dvh-48px))] lg:h-[min(calc(100vw-500px),calc(100dvh-48px))]`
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
                  <div
                    onPointerDown={(e) => e.stopPropagation()}
                    className="absolute inset-x-1.5 bottom-1.5 z-20 flex items-center justify-between gap-1.5 pointer-events-none"
                  >
                    <div className="pointer-events-auto flex items-center gap-0.5 rounded-lg border border-white/15 bg-slate-950/85 p-0.5 text-[10.5px] text-white backdrop-blur-md shadow-lg">
                      <button
                        type="button"
                        onClick={() => setAnchorCanvasTool('edit')}
                        aria-pressed={anchorCanvasTool === 'edit' && !spacePanHeld}
                        className={`rounded px-1.5 py-1 font-medium cursor-pointer ${
                          anchorCanvasTool === 'edit' && !spacePanHeld
                            ? 'bg-emerald-500 text-slate-950 font-bold'
                            : 'text-slate-300 hover:bg-white/10'
                        }`}
                      >
                        编辑
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setAnchorCanvasTool((p) => (p === 'pan' ? 'edit' : 'pan'))
                        }
                        aria-pressed={anchorCanvasTool === 'pan' || spacePanHeld}
                        className={`inline-flex items-center gap-0.5 rounded px-1.5 py-1 font-medium cursor-pointer ${
                          anchorCanvasTool === 'pan' || spacePanHeld
                            ? 'bg-amber-500 text-slate-950 font-bold'
                            : 'text-slate-300 hover:bg-white/10'
                        }`}
                      >
                        <Hand className="h-3 w-3" />
                        抓手
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setAnchorCanvasTool((p) => (p === 'box-zoom' ? 'edit' : 'box-zoom'))
                        }
                        aria-pressed={anchorCanvasTool === 'box-zoom'}
                        className={`inline-flex items-center gap-0.5 rounded px-1.5 py-1 font-medium cursor-pointer ${
                          anchorCanvasTool === 'box-zoom'
                            ? 'bg-cyan-400 text-slate-950 font-bold'
                            : 'text-cyan-200 hover:bg-white/10'
                        }`}
                      >
                        <Search className="h-3 w-3" />
                        框选
                      </button>
                      <button
                        type="button"
                        onClick={handleToggleFreezeAnchorSway}
                        aria-pressed={freezeAnchorSway}
                        title="一键禁止图片摆动（锁定静止画面，不影响口型预览）"
                        className={`inline-flex items-center gap-0.5 rounded px-1.5 py-1 font-medium cursor-pointer ${
                          freezeAnchorSway
                            ? 'bg-amber-400 text-slate-950 font-bold'
                            : 'text-slate-200 hover:bg-white/10'
                        }`}
                      >
                        {freezeAnchorSway ? (
                          <Lock className="h-3 w-3" />
                        ) : (
                          <Pause className="h-3 w-3" />
                        )}
                        {freezeAnchorSway ? '已禁摆动' : '禁止摆动'}
                      </button>
                      <button
                        type="button"
                        onClick={handleToggleShowAnchorMeshOverlay}
                        aria-pressed={showAnchorMeshOverlay}
                        title="实时显示面部/眼睑/口型/手臂网格形变"
                        className={`inline-flex items-center gap-0.5 rounded px-1.5 py-1 font-medium cursor-pointer ${
                          showAnchorMeshOverlay
                            ? 'bg-cyan-400 text-slate-950 font-bold'
                            : 'text-slate-200 hover:bg-white/10'
                        }`}
                      >
                        <Grid3x3 className="h-3 w-3" />
                        网格形变
                      </button>
                    </div>

                    <div className="pointer-events-auto flex items-center gap-0.5 rounded-lg border border-white/15 bg-slate-950/85 p-0.5 text-[10.5px] text-white backdrop-blur-md shadow-lg">
                      <button
                        type="button"
                        onClick={() => updateAnchorZoom(anchorZoom - 0.5)}
                        disabled={anchorZoom <= 1}
                        aria-label="Zoom Out"
                        className="rounded p-1 text-slate-200 hover:bg-white/10 disabled:opacity-35 cursor-pointer"
                      >
                        <ZoomOut className="h-3.5 w-3.5" />
                      </button>
                      <span
                        ref={zoomPctBadgeRef}
                        className="min-w-[36px] text-center font-mono tabular-nums text-[10.5px] text-slate-200"
                      >
                        {Math.round(anchorZoom * 100)}%
                      </span>
                      <button
                        type="button"
                        onClick={() => updateAnchorZoom(anchorZoom + 0.5)}
                        disabled={anchorZoom >= 6}
                        aria-label="Zoom In"
                        className="rounded p-1 text-slate-200 hover:bg-white/10 disabled:opacity-35 cursor-pointer"
                      >
                        <ZoomIn className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={handleResetViewportToOrigin}
                        title="重置视角回到原点 (100% 居中，快捷键 0)"
                        className="inline-flex items-center gap-0.5 rounded px-1.5 py-1 font-semibold text-slate-200 hover:bg-white/10 cursor-pointer"
                      >
                        <RotateCcw className="h-3 w-3" />
                        原点
                      </button>
                      <button
                        type="button"
                        onClick={handleUndoAnchor}
                        disabled={!canUndoAnchor}
                        title="撤销当前操作 (Ctrl+Z)"
                        className="inline-flex items-center gap-0.5 rounded px-1.5 py-1 text-slate-200 hover:bg-white/10 disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer"
                      >
                        <Undo2 className="h-3 w-3" />
                        撤销
                      </button>
                      <button
                        type="button"
                        onClick={() => handleFocusActiveTarget()}
                        title="聚焦当前锚点 (G)"
                        className="inline-flex items-center gap-0.5 rounded bg-sky-500/30 px-1.5 py-1 font-semibold text-sky-200 hover:bg-sky-500/45 cursor-pointer"
                      >
                        <Crosshair className="h-3 w-3" />
                        聚焦
                      </button>
                    </div>
                  </div>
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
                      onUpdateMouthExpressiveConfig={setMouthExpressiveConfig}
                      oralDebugActive={oralDebugActive}
                      onSetOralDebugActive={setOralDebugActive}
                      onSetOralDebugAutoCycle={setOralDebugAutoCycle}
                      onSetOralDebugParams={setOralDebugParams}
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
              <div className="flex w-full max-w-[680px] shrink-0 flex-col items-center gap-1.5">
                {(micError || liveCallError) && (
                  <p className="text-center text-[11px] font-medium text-rose-400">
                    {micError || liveCallError}
                  </p>
                )}
                <div className="flex flex-wrap items-center justify-center gap-2 rounded-xl border border-white/10 bg-slate-900/85 px-3 py-2 backdrop-blur-md shadow-xl">
                  <button
                    type="button"
                    onClick={handleToggleLiveVideo}
                    className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                      isLive
                        ? 'bg-red-600 text-white hover:bg-red-700'
                        : 'bg-blue-600 text-white hover:bg-blue-700'
                    }`}
                  >
                    {isLive ? (
                      <>
                        <VideoOff className="h-3.5 w-3.5" />
                        <span>Stop</span>
                      </>
                    ) : (
                      <>
                        <Video className="h-3.5 w-3.5" />
                        <span>Start Video</span>
                      </>
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      if (audioMode === 'livecall' && liveCallStatus !== 'idle') {
                        setLiveCallMuted((m) => !m);
                      } else if (micActive) {
                        stopMicrophone();
                      } else {
                        setAudioMode('microphone');
                        void startMicrophone();
                      }
                    }}
                    className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                      audioMode === 'livecall' && liveCallStatus !== 'idle'
                        ? !liveCallMuted
                          ? 'border-emerald-400/40 bg-emerald-500/20 text-emerald-200'
                          : 'border-white/15 bg-white/10 text-slate-300'
                        : micActive
                          ? 'border-emerald-400/40 bg-emerald-500/20 text-emerald-200'
                          : 'border-white/15 bg-white/5 text-slate-200 hover:bg-white/15'
                    }`}
                  >
                    {(audioMode === 'livecall' && liveCallStatus !== 'idle'
                      ? !liveCallMuted
                      : micActive) ? (
                      <Mic className="h-3.5 w-3.5" />
                    ) : (
                      <MicOff className="h-3.5 w-3.5" />
                    )}
                    <span>
                      {audioMode === 'livecall' && liveCallStatus !== 'idle'
                        ? liveCallMuted
                          ? 'Muted'
                          : 'Mic On'
                        : micActive
                          ? 'Mic On'
                          : 'Mic'}
                    </span>
                    <span className="h-1.5 w-8 overflow-hidden rounded-full bg-white/15">
                      <span
                        ref={stageMicMeterBarRef}
                        className="block h-full rounded-full bg-emerald-400 transition-[width] duration-75"
                        style={{ width: '0%' }}
                      />
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      if (audioMode === 'livecall' && liveCallStatus !== 'idle') {
                        stopLiveAudioCall();
                      } else {
                        setAudioMode('livecall');
                        void startLiveAudioCall();
                      }
                    }}
                    className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                      audioMode === 'livecall' && liveCallStatus !== 'idle'
                        ? 'border-rose-400/40 bg-rose-500/25 text-rose-200 hover:bg-rose-500/35'
                        : 'border-white/15 bg-white/5 text-slate-200 hover:bg-white/15'
                    }`}
                  >
                    {audioMode === 'livecall' && liveCallStatus !== 'idle' ? (
                      <>
                        <PhoneOff className="h-3.5 w-3.5" />
                        <span>End Call</span>
                      </>
                    ) : (
                      <>
                        <PhoneCall className="h-3.5 w-3.5" />
                        <span>Live Call</span>
                      </>
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={handleTogglePip}
                    className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                      isPipActive
                        ? 'border-sky-400/40 bg-sky-500/25 text-sky-200'
                        : 'border-white/15 bg-white/5 text-slate-200 hover:bg-white/15'
                    }`}
                  >
                    <PictureInPicture2 className="h-3.5 w-3.5" />
                    <span>{isPipActive ? 'Close Pop-Out' : 'Pop Out'}</span>
                  </button>
                </div>
              </div>
            )}

            {/* Live Signal, Mic Input Meter & Mouth Aperture Telemetry (Setup Mode only) */}
            {stageMode === 'setup' && (
            <>
            <div className="mt-3.5 space-y-2.5 border-t border-slate-100 pt-3">
              <div>
                <div className="flex items-center justify-between gap-2 text-xs">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="font-medium text-slate-600">Mic Input</span>
                    <button
                      type="button"
                      onClick={() => {
                        if (audioMode === 'livecall') {
                          if (liveCallStatus === 'idle') {
                            setAudioMode('microphone');
                            void startMicrophone();
                          } else {
                            setLiveCallMuted((m) => !m);
                          }
                        } else if (micActive) {
                          stopMicrophone();
                        } else {
                          setAudioMode('microphone');
                          void startMicrophone();
                        }
                      }}
                      className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-medium transition-colors whitespace-nowrap cursor-pointer ${
                        audioMode === 'livecall'
                          ? liveCallStatus !== 'idle' && !liveCallMuted
                            ? 'border-emerald-300 bg-emerald-50 text-emerald-700'
                            : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                          : micActive
                            ? 'border-emerald-300 bg-emerald-50 text-emerald-700'
                            : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                      }`}
                    >
                      {audioMode === 'livecall' ? (
                        liveCallStatus !== 'idle' && !liveCallMuted ? (
                          <>
                            <Mic className="h-3 w-3" />
                            Call Mic On
                          </>
                        ) : (
                          <>
                            <MicOff className="h-3 w-3" />
                            {liveCallStatus === 'idle' ? 'Test Mic' : 'Muted'}
                          </>
                        )
                      ) : micActive ? (
                        <>
                          <Mic className="h-3 w-3" />
                          Listening
                        </>
                      ) : (
                        <>
                          <MicOff className="h-3 w-3" />
                          Test Mic
                        </>
                      )}
                    </button>
                  </div>
                  <span
                    ref={stageMicDbRef}
                    className="font-mono text-[11px] tabular-nums text-slate-600"
                  >
                    {audioMode === 'livecall'
                      ? liveCallStatus === 'idle'
                        ? '-- dB'
                        : liveCallMuted
                          ? 'Muted'
                          : '-60 dB'
                      : micActive
                        ? '-60 dB'
                        : '-- dB'}
                  </span>
                </div>
                <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
                  <div
                    ref={stageMicMeterBarRef}
                    className="h-full rounded-full bg-emerald-500 transition-[width] duration-75"
                    style={{ width: '0%' }}
                  />
                </div>
                {micError && (
                  <p className="mt-1 text-[11px] font-medium text-red-600">{micError}</p>
                )}
              </div>

              <div>
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium text-slate-600">Mouth Aperture</span>
                  <div className="flex items-center gap-2 font-mono text-[11px] tabular-nums text-slate-500">
                    <span ref={telemetryDbRef}>-60 dB</span>
                    <span aria-hidden="true">·</span>
                    <span ref={telemetryHzRef}>0 Hz</span>
                    <span aria-hidden="true">·</span>
                    <span ref={telemetryOpenPctRef} className="font-semibold text-slate-900">
                      0%
                    </span>
                  </div>
                </div>
                <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
                  <div
                    ref={telemetryBarRef}
                    className="h-full rounded-full bg-blue-600"
                    style={{ width: '0%' }}
                  />
                </div>
              </div>
            </div>

            {/* Stage Transport & Rig Controls */}
            <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3">
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={isRecording ? stopRecording : startRecording}
                  className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    isRecording
                      ? 'border-red-300 bg-red-50 text-red-700 hover:bg-red-100'
                      : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  <span
                    className={`h-2 w-2 rounded-full ${
                      isRecording ? 'bg-red-600' : 'bg-slate-400'
                    }`}
                  />
                  {isRecording ? 'Stop Rec' : 'Record'}
                </button>

                <button
                  type="button"
                  onClick={handleTogglePip}
                  className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    isPipActive
                      ? 'border-blue-300 bg-blue-50 text-blue-700'
                      : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  <PictureInPicture2 className="h-3.5 w-3.5" />
                  {isPipActive ? 'Close Pop-Out' : 'Pop Out'}
                </button>

                <button
                  type="button"
                  onClick={() => {
                    if (avatarScale < 0.9) {
                      setAvatarScale(1.0);
                      setAvatarScaleInput('1.00');
                      setAvatarOffsetY(0);
                    } else {
                      setAvatarScale(0.65);
                      setAvatarScaleInput('0.65');
                      setAvatarOffsetY(0);
                    }
                  }}
                  title="Toggle Dwarf Mode (小矮人模式: 缩小人物至 65% 身形并贴地站立)"
                  className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    avatarScale < 0.9
                      ? 'border-indigo-300 bg-indigo-50 text-indigo-700 font-semibold'
                      : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  <PersonStanding className="h-3.5 w-3.5 text-indigo-600" />
                  <span>{avatarScale < 0.9 ? `Dwarf ${Math.round(avatarScale * 100)}%` : 'Dwarf'}</span>
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <div className="inline-flex items-center">
                  <button
                    type="button"
                    onClick={handleToggleEditingAnchors}
                    className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-l-lg border px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      editingAnchors
                        ? 'border-blue-600 bg-blue-50 text-blue-700'
                        : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <SlidersHorizontal className="h-3.5 w-3.5" />
                    {editingAnchors ? 'Done' : 'Edit Anchors'}
                  </button>
                  <button
                    type="button"
                    onClick={
                      editingAnchors
                        ? handleToggleAnchorFullscreen
                        : handleOpenFullscreenAnchorEditor
                    }
                    title="Edit anchors in full screen (F)"
                    aria-label="Edit anchors in full screen"
                    className={`inline-flex min-h-[38px] items-center justify-center rounded-r-lg border border-l-0 px-2.5 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                      editingAnchors && anchorFullscreen
                        ? 'border-blue-600 bg-blue-600 text-white'
                        : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                    }`}
                  >
                    {editingAnchors && anchorFullscreen ? (
                      <Minimize2 className="h-3.5 w-3.5" />
                    ) : (
                      <Maximize2 className="h-3.5 w-3.5" />
                    )}
                  </button>
                </div>

                {editingAnchors && (
                  <button
                    type="button"
                    onClick={() => setPreviewSpeakingDeform(!previewSpeakingDeform)}
                    title="在编辑锚点时实时预览说话时的网络形变与口型动态"
                    className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      previewSpeakingDeform
                        ? 'border-emerald-600 bg-emerald-50 text-emerald-700 font-semibold'
                        : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <Mic className="h-3.5 w-3.5 text-emerald-600" />
                    <span>{previewSpeakingDeform ? 'Previewing Speech' : 'Preview Speech'}</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => {
                    setHandAnchorStudioSide('right');
                    setShowHandAnchorStudio(true);
                  }}
                  title="Open dedicated 21-point Hand Anchor Configuration Studio"
                  className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    showHandAnchorStudio
                      ? 'border-blue-600 bg-blue-50 text-blue-700'
                      : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  <Hand className="h-3.5 w-3.5 text-blue-600" />
                  <span>Hands<span className="hidden sm:inline"> 21-Pt</span></span>
                </button>

                <button
                  type="button"
                  onClick={() => setShowMotionStudio(true)}
                  title="打开动作编排与外部 AI Prompt 调试台"
                  className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    showMotionStudio
                      ? 'border-blue-600 bg-blue-50 text-blue-700'
                      : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  <Film className="h-3.5 w-3.5 text-indigo-600" />
                  <span>Motion<span className="hidden sm:inline"> Studio</span></span>
                </button>

                <div className="inline-flex items-center">
                  <button
                    type="button"
                    onClick={() => setSubtitlesEnabled((v) => !v)}
                    className={`inline-flex min-h-[38px] items-center gap-1.5 border px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      subtitlesEnabled
                        ? 'rounded-l-lg border-blue-300 bg-blue-50 text-blue-700'
                        : 'rounded-lg border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <Captions className="h-3.5 w-3.5" />
                    Captions
                  </button>
                  {subtitlesEnabled && (
                    <select
                      aria-label="Subtitle style"
                      value={subtitleStyle}
                      onChange={(e) =>
                        setSubtitleStyle(e.target.value as SubtitleStyle)
                      }
                      title="Subtitle visual style"
                      className="min-h-[38px] rounded-r-lg border border-l-0 border-blue-300 bg-blue-50/70 px-1.5 py-1.5 text-xs font-medium text-blue-800 focus:outline-none cursor-pointer"
                    >
                      <option value="classic">Classic</option>
                      <option value="cinema">Cinema</option>
                      <option value="minimal">Bold Gold</option>
                    </select>
                  )}
                </div>
              </div>
            </div>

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
              <div className="flex items-center justify-between gap-2 border-b border-slate-200/90 bg-slate-50/60 px-3 pt-2 sm:px-5">
                <div className="flex items-center gap-1 overflow-x-auto no-scrollbar">
                  {(
                    [
                      { id: 'voice', label: 'Voice & Audio', icon: AudioLines },
                      { id: 'cast', label: 'Cast & Calibration', icon: ImagePlus },
                      { id: 'oral', label: '口型与齿舌', icon: SlidersHorizontal },
                      { id: 'performance', label: 'Performance & Rig', icon: Smile },
                      { id: 'export', label: '25fps Export', icon: Film },
                    ] as const
                  ).map((tab) => {
                    const Icon = tab.icon;
                    const active = studioInspectorTab === tab.id;
                    return (
                      <button
                        key={tab.id}
                        type="button"
                        onClick={() => {
                          setStudioInspectorTab(tab.id);
                          if (tab.id === 'oral' && !isLiveRef.current) {
                            setOralDebugActive(true);
                          }
                        }}
                        className={`inline-flex min-h-[40px] items-center gap-1.5 border-b-2 px-3 py-2 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                          active
                            ? 'border-blue-600 text-slate-950 font-semibold'
                            : 'border-transparent text-slate-500 hover:text-slate-800'
                        }`}
                      >
                        <Icon
                          className={`h-3.5 w-3.5 ${
                            active ? 'text-blue-600' : 'text-slate-400'
                          }`}
                        />
                        {tab.label}
                      </button>
                    );
                  })}
                </div>

                <button
                  type="button"
                  onClick={() => document.getElementById('studio')?.scrollIntoView({ behavior: 'smooth' })}
                  className="lg:hidden inline-flex shrink-0 items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium text-blue-600 hover:bg-blue-50 whitespace-nowrap"
                >
                  <ArrowUp className="h-3 w-3" />
                  Stage
                </button>

                <div className="hidden pb-2 text-[11px] text-slate-500 lg:flex items-center gap-1.5">
                  <span className="capitalize font-medium text-slate-700">
                    {avatarExpression}
                  </span>
                  {Math.abs(eyebrowRaise) > 0.005 && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums">
                        Brow {eyebrowRaise > 0 ? '+' : ''}
                        {Math.round(eyebrowRaise * 100)}%
                      </span>
                    </>
                  )}
                  {avatarScale < 0.99 && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono font-medium text-indigo-700 tabular-nums">
                        Dwarf {Math.round(avatarScale * 100)}%
                      </span>
                    </>
                  )}
                </div>
              </div>


            {/* Cast & Calibration Tab: Portraits, AI Landmarks, Mouth Calibration & Profiles */}
            {studioInspectorTab === 'cast' && (
              <div id="presets" className="divide-y divide-slate-100 p-5">
                {/* Group A: Portrait Source & AI Landmark Detection */}
                <div className="pb-5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h2 className="text-sm font-semibold text-slate-900">
                        Portrait Source &amp; Landmarks
                      </h2>
                      <p className="text-[11px] text-slate-500">
                        Upload any human or animal portrait, or choose a studio sample below
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={handleToggleAutoDetectMouth}
                        aria-pressed={autoDetectMouth}
                        title="Toggle automatic mouth & face detection when uploading a photo"
                        className={`rounded-md px-2.5 py-1 text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
                          autoDetectMouth
                            ? 'bg-emerald-600 text-white hover:bg-emerald-700'
                            : 'border border-slate-200 bg-white text-slate-600 hover:bg-slate-100'
                        }`}
                      >
                        Auto-Detect {autoDetectMouth ? 'On' : 'Off'}
                      </button>
                      <button
                        type="button"
                        onClick={handleReanalyzeCurrent}
                        disabled={isAnalyzingFace}
                        className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-blue-600 transition-colors hover:bg-blue-50/60 disabled:opacity-50 whitespace-nowrap cursor-pointer"
                      >
                        <RefreshCw
                          className={`h-3 w-3 ${isAnalyzingFace ? 'animate-spin' : ''}`}
                        />
                        Detect Mouth
                      </button>
                    </div>
                  </div>

              {/* Upload Dropzone */}
              <label
                onDragOver={(e) => {
                  e.preventDefault();
                  setIsDraggingFile(true);
                }}
                onDragLeave={() => setIsDraggingFile(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setIsDraggingFile(false);
                  const file = e.dataTransfer.files?.[0];
                  if (file) handlePhotoUpload(file);
                }}
                className={`mt-3 flex cursor-pointer items-center gap-3.5 rounded-lg border border-dashed p-3.5 transition-colors ${
                  isDraggingFile
                    ? 'border-blue-600 bg-blue-50/70'
                    : 'border-slate-300 bg-slate-50 hover:border-slate-400 hover:bg-slate-100/70'
                }`}
              >
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  className="sr-only"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) handlePhotoUpload(file);
                    e.target.value = '';
                  }}
                />
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-white text-slate-700 shadow-xs ring-1 ring-slate-200">
                  <ImagePlus className="h-5 w-5" />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium text-slate-900">
                    Upload human or animal photo
                  </p>
                  <p className="truncate text-xs text-slate-500">
                    {autoDetectMouth
                      ? 'JPG, PNG, or WebP · Auto-detects mouth & eyes on upload'
                      : 'JPG, PNG, or WebP · Manual anchors mode (auto-detect off)'}
                  </p>
                </div>
                <span className="rounded-md bg-white px-2.5 py-1 text-xs font-medium text-slate-700 ring-1 ring-slate-200 whitespace-nowrap">
                  Browse
                </span>
              </label>
              <label className="mt-2 flex cursor-pointer items-center gap-3.5 rounded-lg border border-dashed border-slate-300 bg-slate-50 p-3.5 transition-colors hover:border-slate-400 hover:bg-slate-100/70">
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  className="sr-only"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) handleClosedEyeUpload(file);
                    e.target.value = '';
                  }}
                />
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium text-slate-900">闭眼照片（眨眼用）</p>
                  <p className="truncate text-xs text-slate-500">
                    {closedEyeName
                      ? `已启用照片眨眼：${closedEyeName}${closedEyeAlignNote ? ` · ${closedEyeAlignNote}` : ''}`
                      : '上传完全闭眼的照片（构图略有差异会自动对齐），眨眼时与睁眼主照片过渡'}
                  </p>
                </div>
                <span className="rounded-md bg-white px-2.5 py-1 text-xs font-medium text-slate-700 ring-1 ring-slate-200 whitespace-nowrap">
                  Browse
                </span>
              </label>

              {!analysis.detected &&
                selectedPresetId === 'custom' &&
                !isAnalyzingFace &&
                !analyzeError && (
                  <p className="mt-2.5 text-xs text-slate-600">
                    Manual mode active — drag markers on the portrait to align the mouth, or click{' '}
                    <button
                      type="button"
                      onClick={handleReanalyzeCurrent}
                      className="font-medium text-blue-600 hover:underline"
                    >
                      Detect Mouth
                    </button>{' '}
                    anytime.
                  </p>
                )}

              {selectedPresetId === 'custom' && (
                <div className="mt-3 pt-3 border-t border-slate-100">
                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      type="text"
                      value={portraitSaveName}
                      onChange={(e) => setPortraitSaveName(e.target.value)}
                      placeholder="Name photo (e.g. Octopus)"
                      className="min-w-0 flex-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={handleSaveUploadedPortrait}
                      disabled={isSavingPortrait}
                      className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-medium text-white transition-colors hover:bg-blue-700 disabled:opacity-50 whitespace-nowrap cursor-pointer"
                    >
                      <Save className="h-3.5 w-3.5" />
                      {isSavingPortrait
                        ? 'Saving...'
                        : activeSavedPortraitId
                          ? 'Update Saved'
                          : 'Save Photo'}
                    </button>
                    <button
                      type="button"
                      onClick={handleDownloadCurrentPic}
                      title="Download uploaded picture file"
                      className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 whitespace-nowrap cursor-pointer"
                    >
                      <Download className="h-3.5 w-3.5" />
                      Download
                    </button>
                  </div>
                  {portraitSaveNotice && (
                    <p className="mt-1.5 inline-flex items-center gap-1 text-[11px] font-medium text-emerald-700">
                      <Check className="h-3 w-3" />
                      {portraitSaveNotice}
                    </p>
                  )}
                </div>
              )}

              {analyzeError && (
                <p className="mt-2.5 text-xs font-medium text-red-600">
                  {analyzeError}
                </p>
              )}

                </div>

                {/* Group B: Sample Faces & Saved Portraits */}
                <div className="py-5 space-y-4">
                  <div>
                    <p className="text-xs font-semibold text-slate-800">
                      Quick Sample Faces
                    </p>
                <div className="mt-2 grid grid-cols-3 sm:grid-cols-5 gap-2">
                  {AVATAR_PRESETS.map((preset) => {
                    const active = selectedPresetId === preset.id;
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => handleSelectPreset(preset.id)}
                        className={`group flex flex-col overflow-hidden rounded-lg border text-left transition-colors ${
                          active
                            ? 'border-blue-600 ring-1 ring-blue-600'
                            : 'border-slate-200 hover:border-slate-300'
                        }`}
                      >
                        <div className="aspect-square w-full overflow-hidden bg-slate-100">
                          <img
                            src={preset.imageUrl}
                            alt={preset.name}
                            referrerPolicy="no-referrer"
                            className="h-full w-full object-cover transition-transform duration-200 group-hover:scale-[1.03]"
                          />
                        </div>
                        <span className="truncate px-1.5 py-1 text-[11px] font-medium text-slate-700">
                          {preset.name.split(' ')[0]}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Saved Uploaded Photos */}
              {savedPortraits.length > 0 && (
                <div className="mt-4 border-t border-slate-100 pt-3.5">
                  <div className="flex items-center justify-between">
                    <p className="text-xs font-medium text-slate-500">
                      Saved Uploaded Photos ({savedPortraits.length})
                    </p>
                  </div>
                  <div className="mt-2 grid grid-cols-3 gap-2 sm:grid-cols-5">
                    {savedPortraits.map((item) => {
                      const active =
                        selectedPresetId === 'custom' &&
                        activeSavedPortraitId === item.id;
                      return (
                        <div
                          key={item.id}
                          className={`group relative flex flex-col overflow-hidden rounded-lg border transition-colors ${
                            active
                              ? 'border-blue-600 ring-1 ring-blue-600'
                              : 'border-slate-200 hover:border-slate-300'
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() => handleApplySavedPortrait(item)}
                            className="flex flex-1 flex-col text-left cursor-pointer"
                            title={`Load ${item.name}`}
                          >
                            <div className="aspect-square w-full overflow-hidden bg-slate-100">
                              <img
                                src={item.thumbnailDataUrl || item.imageDataUrl}
                                alt={item.name}
                                className="h-full w-full object-cover transition-transform duration-200 group-hover:scale-[1.03]"
                              />
                            </div>
                            <span className="truncate px-1.5 py-1 text-[11px] font-medium text-slate-700">
                              {item.name}
                            </span>
                          </button>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleDeleteSavedPortrait(item.id);
                            }}
                            title={`Delete ${item.name}`}
                            aria-label={`Delete ${item.name}`}
                            className="absolute top-1 right-1 flex h-7 w-7 items-center justify-center rounded-md bg-slate-950/75 text-white opacity-100 sm:opacity-0 transition-opacity sm:group-hover:opacity-100 hover:bg-red-600 cursor-pointer"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

                </div>

                {/* Group C: Lip & Teeth Kinematics */}
                <div className="py-5 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-col gap-0.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="text-sm font-semibold text-slate-900">
                          Mouth &amp; Lip Kinematics
                        </h3>
                        <span className="text-[11px] text-slate-400">·</span>
                        <span className="text-[11px] font-medium text-blue-700">
                          {activeAnchorConfig ? activeAnchorConfig.name : 'Custom Profile'}
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-500">
                        Articulation sensitivity, response speed, anti-jitter damping, audio lead, teeth, eyebrows, and stature/dwarf settings saved to active archive profile
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setSensitivity(1.25);
                          setSensitivityInput('1.25');
                          setVerticalSensitivity(1.0);
                          setVerticalSensitivityInput('1.00');
                          setHorizontalSensitivity(1.0);
                          setHorizontalSensitivityInput('1.00');
                          setSmoothing(0.25);
                          setMouthResponse(1.25);
                          setMouthDamping(0.25);
                          setVisualLeadFrames(VISUAL_AUDIO_LEAD_FRAMES_25FPS);
                          setVisualLeadInput(VISUAL_AUDIO_LEAD_FRAMES_25FPS.toFixed(2));
                          setTeethBalance(1.0);
                          setTeethGap(1.0);
                          setEyebrowRaise(0);
                          setAvatarScale(1.0);
                          setAvatarScaleInput('1.00');
                          setAvatarOffsetY(0);
                          setBackdropMode('ambient-blur');
                        }}
                        className="rounded-md border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-600 hover:bg-slate-50 cursor-pointer whitespace-nowrap"
                      >
                        Reset Defaults
                      </button>
                      <button
                        type="button"
                        onClick={() => handleSaveAnchorConfig()}
                        className="inline-flex items-center gap-1 rounded-md bg-slate-900 px-2.5 py-1 text-[11px] font-medium text-white hover:bg-slate-800 cursor-pointer whitespace-nowrap"
                      >
                        <Save className="h-3 w-3" />
                        Save to Profile
                      </button>
                    </div>
                  </div>

                  <div className="rounded-lg border border-slate-200 bg-slate-50/70 px-3 py-2.5 space-y-1.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-slate-800">
                        嘴型结构模式（支持猫咪 / 犬狐 / 兔兔 / 鸟喙等动物嘴型）
                      </span>
                      <span className="text-[11px] text-slate-500">
                        {MOUTH_STYLE_OPTIONS.find((o) => o.id === analysis.mouthStyle)?.zh ?? analysis.mouthStyle}
                      </span>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {MOUTH_STYLE_OPTIONS.map((opt) => {
                        const active = analysis.mouthStyle === opt.id;
                        const isAnimal = opt.group === '动物';
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => handleChangeMouthStyle(opt.id)}
                            className={`inline-flex items-center gap-1 rounded-md border px-2 py-1 text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
                              active
                                ? 'border-blue-600 bg-blue-600 text-white'
                                : isAnimal
                                  ? 'border-amber-200 bg-amber-50/60 text-amber-900 hover:border-amber-300 hover:bg-amber-100/70'
                                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100'
                            }`}
                          >
                            <span>{opt.zh}</span>
                            <span className={`text-[10px] ${active ? 'text-blue-100' : 'text-slate-400'}`}>
                              {opt.label}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Optional Side-Profile / Off-Axis Lip-Sync */}
                  {(() => {
                    const persp = getMouthPerspectiveConfig(landmarks);
                    const isSideEnabled = Boolean(landmarks.mouthPerspective?.enabled);
                    return (
                      <div className="rounded-lg border border-slate-200 bg-slate-50/70 px-3 py-2.5 space-y-2">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <span className="text-xs font-semibold text-slate-800">
                              侧面对口型（可选 · 支持 3/4 斜角与 ±90° 正侧面）
                            </span>
                            {isSideEnabled && (
                              <span className="font-mono text-[11px] font-medium text-cyan-700">
                                Yaw {persp.yawDeg > 0 ? `+${persp.yawDeg}` : persp.yawDeg}° · Pitch{' '}
                                {persp.pitchDeg > 0 ? `+${persp.pitchDeg}` : persp.pitchDeg}°
                              </span>
                            )}
                          </div>
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={handleAutoEstimateMouthPerspective}
                              title="根据当前脸部与嘴巴锚点自动识别侧脸方向与角度"
                              className="rounded-md border border-cyan-200 bg-cyan-50 px-2 py-1 text-[11px] font-medium text-cyan-800 hover:bg-cyan-100 transition-colors cursor-pointer whitespace-nowrap"
                            >
                              自动识别角度
                            </button>
                            <button
                              type="button"
                              onClick={handleToggleMouthPerspective}
                              aria-pressed={isSideEnabled}
                              className={`rounded-md border px-2.5 py-1 text-[11px] font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                                isSideEnabled
                                  ? 'border-cyan-600 bg-cyan-600 text-white hover:bg-cyan-700'
                                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100'
                              }`}
                            >
                              {isSideEnabled ? '已开启侧面同步' : '关闭（正面对口型）'}
                            </button>
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleUpdateMouthPerspective({ enabled: false })}
                            className={`rounded-md border px-2 py-1 text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
                              !isSideEnabled
                                ? 'border-slate-700 bg-slate-800 text-white'
                                : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-100'
                            }`}
                          >
                            正面默认
                          </button>
                          {(
                            [
                              { label: '-90° 正左侧脸', yaw: -90 },
                              { label: '-45° 左侧斜', yaw: -45 },
                              { label: '+45° 右侧斜', yaw: 45 },
                              { label: '+90° 正右侧脸', yaw: 90 },
                            ] as const
                          ).map((preset) => {
                            const active = isSideEnabled && Math.round(persp.yawDeg) === preset.yaw;
                            return (
                              <button
                                key={preset.yaw}
                                type="button"
                                onClick={() =>
                                  handleUpdateMouthPerspective({ enabled: true, yawDeg: preset.yaw })
                                }
                                className={`rounded-md border px-2 py-1 font-mono text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
                                  active
                                    ? 'border-cyan-600 bg-cyan-600 text-white'
                                    : 'border-slate-200 bg-white text-slate-700 hover:border-cyan-300 hover:bg-cyan-50'
                                }`}
                              >
                                {preset.label}
                              </button>
                            );
                          })}
                        </div>

                        {isSideEnabled && (
                          <div className="grid grid-cols-1 gap-x-4 gap-y-2 pt-1 border-t border-slate-200/80 sm:grid-cols-3">
                            <label className="flex flex-col gap-1">
                              <span className="flex justify-between text-[11px] text-slate-600">
                                <span>朝向角度 Yaw</span>
                                <span className="font-mono font-semibold text-cyan-700">
                                  {persp.yawDeg > 0 ? `+${persp.yawDeg}` : persp.yawDeg}°
                                </span>
                              </span>
                              <input
                                type="range"
                                min={-90}
                                max={90}
                                step={1}
                                value={persp.yawDeg}
                                onChange={(e) =>
                                  handleUpdateMouthPerspective({
                                    enabled: true,
                                    yawDeg: Number(e.target.value),
                                  })
                                }
                                className="h-1.5 w-full accent-cyan-600 cursor-pointer"
                              />
                            </label>

                            <label className="flex flex-col gap-1">
                              <span className="flex justify-between text-[11px] text-slate-600">
                                <span>俯仰视角 Pitch</span>
                                <span className="font-mono font-semibold text-cyan-700">
                                  {persp.pitchDeg > 0 ? `+${persp.pitchDeg}` : persp.pitchDeg}°
                                </span>
                              </span>
                              <input
                                type="range"
                                min={-35}
                                max={35}
                                step={1}
                                value={persp.pitchDeg}
                                onChange={(e) =>
                                  handleUpdateMouthPerspective({
                                    enabled: true,
                                    pitchDeg: Number(e.target.value),
                                  })
                                }
                                className="h-1.5 w-full accent-cyan-600 cursor-pointer"
                              />
                            </label>

                            <label className="flex flex-col gap-1">
                              <span className="flex justify-between text-[11px] text-slate-600">
                                <span>齿舌 3D 转角同步</span>
                                <span className="font-mono font-semibold text-cyan-700">
                                  {Math.round(persp.teethTongueSync * 100)}%
                                </span>
                              </span>
                              <input
                                type="range"
                                min={0}
                                max={1}
                                step={0.05}
                                value={persp.teethTongueSync}
                                onChange={(e) =>
                                  handleUpdateMouthPerspective({
                                    enabled: true,
                                    teethTongueSync: Number(e.target.value),
                                  })
                                }
                                className="h-1.5 w-full accent-cyan-600 cursor-pointer"
                              />
                            </label>
                          </div>
                        )}
                      </div>
                    );
                  })()}

                  <div className="grid grid-cols-1 gap-x-5 gap-y-3.5 sm:grid-cols-3">
                    <div>
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <label
                          htmlFor="jaw-sensitivity"
                          title="Direct lip & jaw opening sensitivity multiplier"
                          className="font-medium text-slate-700"
                        >
                          Lip Sensitivity
                        </label>
                        <div className="flex items-center gap-1">
                          <input
                            id="jaw-sensitivity-number"
                            type="number"
                            min={0}
                            max={3.0}
                            step={0.05}
                            value={sensitivityInput}
                            aria-label="Lip Sensitivity multiplier"
                            onChange={(e) => {
                              const raw = e.target.value;
                              setSensitivityInput(raw);
                              if (raw.trim() === '' || raw === '.' || raw === '-.') {
                                return;
                              }
                              const num = Number(raw);
                              if (Number.isFinite(num)) {
                                const clamped = Math.round(Math.max(0, Math.min(3.0, num)) * 100) / 100;
                                setSensitivity(clamped);
                              }
                            }}
                            onBlur={() => {
                              const num = Number(sensitivityInput);
                              const next = Number.isFinite(num)
                                ? Math.round(Math.max(0, Math.min(3.0, num)) * 100) / 100
                                : sensitivity;
                              setSensitivity(next);
                              setSensitivityInput(next.toFixed(2));
                            }}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                (e.currentTarget as HTMLInputElement).blur();
                              }
                            }}
                            className="w-16 rounded border border-slate-200 bg-white px-1.5 py-0.5 text-right font-mono text-[11px] tabular-nums text-slate-900 focus:border-blue-600 focus:outline-none"
                          />
                          <span className="font-mono text-[11px] text-slate-500">x</span>
                        </div>
                      </div>
                      <input
                        id="jaw-sensitivity"
                        type="range"
                        min={0}
                        max={2.2}
                        step={0.05}
                        value={sensitivity}
                        onChange={(e) => {
                          const next = Math.round(Number(e.target.value) * 100) / 100;
                          setSensitivity(next);
                          setSensitivityInput(next.toFixed(2));
                        }}
                        title="Master lip & jaw sensitivity multiplier"
                        className="mt-2 h-1.5 w-full cursor-pointer"
                      />
                    </div>

                    <div>
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <label
                          htmlFor="vertical-jaw-sensitivity"
                          title="Vertical jaw drop & mouth aperture opening sensitivity (纵向敏感度)"
                          className="font-medium text-slate-700"
                        >
                          纵向敏感度 Vertical
                        </label>
                        <div className="flex items-center gap-1">
                          <input
                            id="vertical-jaw-sensitivity-number"
                            type="number"
                            min={0}
                            max={2.5}
                            step={0.05}
                            value={verticalSensitivityInput}
                            aria-label="Vertical lip-sync sensitivity multiplier"
                            onChange={(e) => {
                              const raw = e.target.value;
                              setVerticalSensitivityInput(raw);
                              if (raw.trim() === '' || raw === '.' || raw === '-.') {
                                return;
                              }
                              const num = Number(raw);
                              if (Number.isFinite(num)) {
                                const clamped = Math.round(Math.max(0, Math.min(2.5, num)) * 100) / 100;
                                setVerticalSensitivity(clamped);
                              }
                            }}
                            onBlur={() => {
                              const num = Number(verticalSensitivityInput);
                              const next = Number.isFinite(num)
                                ? Math.round(Math.max(0, Math.min(2.5, num)) * 100) / 100
                                : verticalSensitivity;
                              setVerticalSensitivity(next);
                              setVerticalSensitivityInput(next.toFixed(2));
                            }}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                (e.currentTarget as HTMLInputElement).blur();
                              }
                            }}
                            className="w-16 rounded border border-slate-200 bg-white px-1.5 py-0.5 text-right font-mono text-[11px] tabular-nums text-slate-900 focus:border-blue-600 focus:outline-none"
                          />
                          <span className="font-mono text-[11px] text-slate-500">x</span>
                        </div>
                      </div>
                      <input
                        id="vertical-jaw-sensitivity"
                        type="range"
                        min={0}
                        max={2.5}
                        step={0.05}
                        value={verticalSensitivity}
                        onChange={(e) => {
                          const next = Math.round(Number(e.target.value) * 100) / 100;
                          setVerticalSensitivity(next);
                          setVerticalSensitivityInput(next.toFixed(2));
                        }}
                        title="Vertical jaw drop & mouth opening sensitivity (纵向敏感度)"
                        className="mt-2 h-1.5 w-full cursor-pointer"
                      />
                    </div>

                    <div>
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <label
                          htmlFor="horizontal-lip-sensitivity"
                          title="Horizontal corner spread, smile stretch & O-pucker width sensitivity (横向敏感度)"
                          className="font-medium text-slate-700"
                        >
                          横向敏感度 Horizontal
                        </label>
                        <div className="flex items-center gap-1">
                          <input
                            id="horizontal-lip-sensitivity-number"
                            type="number"
                            min={0}
                            max={2.5}
                            step={0.05}
                            value={horizontalSensitivityInput}
                            aria-label="Horizontal lip-sync sensitivity multiplier"
                            onChange={(e) => {
                              const raw = e.target.value;
                              setHorizontalSensitivityInput(raw);
                              if (raw.trim() === '' || raw === '.' || raw === '-.') {
                                return;
                              }
                              const num = Number(raw);
                              if (Number.isFinite(num)) {
                                const clamped = Math.round(Math.max(0, Math.min(2.5, num)) * 100) / 100;
                                setHorizontalSensitivity(clamped);
                              }
                            }}
                            onBlur={() => {
                              const num = Number(horizontalSensitivityInput);
                              const next = Number.isFinite(num)
                                ? Math.round(Math.max(0, Math.min(2.5, num)) * 100) / 100
                                : horizontalSensitivity;
                              setHorizontalSensitivity(next);
                              setHorizontalSensitivityInput(next.toFixed(2));
                            }}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                (e.currentTarget as HTMLInputElement).blur();
                              }
                            }}
                            className="w-16 rounded border border-slate-200 bg-white px-1.5 py-0.5 text-right font-mono text-[11px] tabular-nums text-slate-900 focus:border-blue-600 focus:outline-none"
                          />
                          <span className="font-mono text-[11px] text-slate-500">x</span>
                        </div>
                      </div>
                      <input
                        id="horizontal-lip-sensitivity"
                        type="range"
                        min={0}
                        max={2.5}
                        step={0.05}
                        value={horizontalSensitivity}
                        onChange={(e) => {
                          const next = Math.round(Number(e.target.value) * 100) / 100;
                          setHorizontalSensitivity(next);
                          setHorizontalSensitivityInput(next.toFixed(2));
                        }}
                        title="Horizontal lip corner spread & O-pucker width sensitivity (横向敏感度)"
                        className="mt-2 h-1.5 w-full cursor-pointer"
                      />
                    </div>

                    <div>
                      <div className="flex items-center justify-between text-xs">
                        <label
                          htmlFor="mouth-response"
                          title="Jaw & lip tracking speed — raise for zero-lag snappy speech transitions, lower for heavier inertia"
                          className="font-medium text-slate-700"
                        >
                          Jaw Response
                        </label>
                        <span className="font-mono tabular-nums text-slate-900">
                          {mouthResponse.toFixed(2)}x
                        </span>
                      </div>
                      <input
                        id="mouth-response"
                        type="range"
                        min={0.5}
                        max={2.5}
                        step={0.05}
                        value={mouthResponse}
                        onChange={(e) => setMouthResponse(Number(e.target.value))}
                        title="Jaw & lip tracking speed — raise for zero-lag snappy transitions"
                        className="mt-2 h-1.5 w-full cursor-pointer"
                      />
                    </div>

                    <div>
                      <div className="flex items-center justify-between text-xs">
                        <label
                          htmlFor="mouth-damping"
                          title="Anti-jitter & C1 turnaround damping — 0% disables extra corner/mic-envelope delay; raise to smooth fast wide chatter"
                          className="font-medium text-slate-700"
                        >
                          Anti-Jitter Damping
                        </label>
                        <span className="font-mono tabular-nums text-slate-900">
                          {Math.round(mouthDamping * 100)}%
                        </span>
                      </div>
                      <input
                        id="mouth-damping"
                        type="range"
                        min={0}
                        max={1}
                        step={0.05}
                        value={mouthDamping}
                        onChange={(e) => setMouthDamping(Number(e.target.value))}
                        title="Anti-jitter & C1 turnaround damping — 0% for lowest lag, raise to tame rapid jitter"
                        className="mt-2 h-1.5 w-full cursor-pointer"
                      />
                    </div>

                    <div>
                      <div className="flex items-center justify-between text-xs">
                        <label
                          htmlFor="mouth-smoothing"
                          title="Filter smoothing strength — 0% passes direct curves cleanly; raise to blend noisy mic audio"
                          className="font-medium text-slate-700"
                        >
                          Smoothing
                        </label>
                        <span className="font-mono tabular-nums text-slate-900">
                          {Math.round(smoothing * 100)}%
                        </span>
                      </div>
                      <input
                        id="mouth-smoothing"
                        type="range"
                        min={0}
                        max={0.85}
                        step={0.05}
                        value={smoothing}
                        onChange={(e) => setSmoothing(Number(e.target.value))}
                        className="mt-2 h-1.5 w-full cursor-pointer"
                      />
                    </div>

                    <div>
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <label
                          htmlFor="visual-lead-frames"
                          title="Shifts mouth keyframes relative to audio at 25fps (+ = mouth leads audio, - = mouth delays; 0.05f = 2ms)"
                          className="font-medium text-slate-700"
                        >
                          Audio Lead
                        </label>
                        <div className="flex items-center gap-1">
                          <span className="font-mono text-[10px] tabular-nums text-slate-400">
                            ({Math.round(visualLeadFrames * 40) >= 0 ? '+' : ''}
                            {Math.round(visualLeadFrames * 40)}ms)
                          </span>
                          <input
                            id="visual-lead-number"
                            type="number"
                            min={-10}
                            max={15}
                            step={0.05}
                            value={visualLeadInput}
                            aria-label="Audio Lead in frames (25fps)"
                            onChange={(e) => {
                              const raw = e.target.value;
                              setVisualLeadInput(raw);
                              if (raw.trim() === '' || raw === '-' || raw === '.' || raw === '-.') {
                                return;
                              }
                              const num = Number(raw);
                              if (Number.isFinite(num)) {
                                const clamped = Math.round(Math.max(-10, Math.min(15, num)) * 100) / 100;
                                setVisualLeadFrames(clamped);
                              }
                            }}
                            onBlur={() => {
                              const num = Number(visualLeadInput);
                              const next = Number.isFinite(num)
                                ? Math.round(Math.max(-10, Math.min(15, num)) * 100) / 100
                                : visualLeadFrames;
                              setVisualLeadFrames(next);
                              setVisualLeadInput(next.toFixed(2));
                            }}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                (e.currentTarget as HTMLInputElement).blur();
                              }
                            }}
                            className="w-16 rounded border border-slate-200 bg-white px-1.5 py-0.5 text-right font-mono text-[11px] tabular-nums text-slate-900 focus:border-blue-600 focus:outline-none"
                          />
                          <span className="font-mono text-[11px] text-slate-500">f</span>
                        </div>
                      </div>
                      <input
                        id="visual-lead-frames"
                        type="range"
                        min={-10}
                        max={15}
                        step={0.05}
                        value={visualLeadFrames}
                        onChange={(e) => {
                          const next = Math.round(Number(e.target.value) * 100) / 100;
                          setVisualLeadFrames(next);
                          setVisualLeadInput(next.toFixed(2));
                        }}
                        className="mt-2 h-1.5 w-full cursor-pointer"
                      />
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3">
                    <span className="text-[11px] text-slate-500">
                      Teeth layout, gums, tongue, Big Laugh &amp; O-Pucker settings
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setStudioInspectorTab('oral');
                        if (!isLiveRef.current) setOralDebugActive(true);
                      }}
                      className="inline-flex items-center gap-1 text-xs font-semibold text-blue-600 hover:text-blue-700 hover:underline whitespace-nowrap cursor-pointer"
                    >
                      Open Oral &amp; Teeth →
                    </button>
                  </div>

                  {/* Independent Eye Shape Mask, Eyelid Closure (0-100%) & Pupil/Iris Customization */}
                  {(() => {
                    const syncBothEyes = landmarks.syncBothEyes !== false;
                    const effectiveTarget: 'both' | 'left' | 'right' = syncBothEyes
                      ? 'both'
                      : irisScaleTarget;
                    const leftEyeCfg = getEyeCustomConfig(landmarks, 'left');
                    const rightEyeCfg = getEyeCustomConfig(landmarks, 'right');
                    const activeCfg = effectiveTarget === 'right' ? rightEyeCfg : leftEyeCfg;
                    const pupilRefSide: 'left' | 'right' =
                      effectiveTarget === 'right' ? 'right' : 'left';
                    const avgClosure =
                      effectiveTarget === 'right'
                        ? rightEyeCfg.eyelidClosure
                        : effectiveTarget === 'left'
                          ? leftEyeCfg.eyelidClosure
                          : (leftEyeCfg.eyelidClosure + rightEyeCfg.eyelidClosure) * 0.5;
                    const avgMaxClosure =
                      effectiveTarget === 'right'
                        ? rightEyeCfg.maxEyelidClosure
                        : effectiveTarget === 'left'
                          ? leftEyeCfg.maxEyelidClosure
                          : (leftEyeCfg.maxEyelidClosure + rightEyeCfg.maxEyelidClosure) * 0.5;
                    const displayPupilX =
                      pupilRefSide === 'right'
                        ? rightEyeCfg.pupilOffsetX
                        : leftEyeCfg.pupilOffsetX;
                    const displayPupilY =
                      pupilRefSide === 'right'
                        ? rightEyeCfg.pupilOffsetY
                        : leftEyeCfg.pupilOffsetY;
                    const activePreset: EyeMaskPreset =
                      effectiveTarget === 'both'
                        ? leftEyeCfg.maskPreset === rightEyeCfg.maskPreset
                          ? leftEyeCfg.maskPreset
                          : 'custom'
                        : activeCfg.maskPreset;

                    const cssToHex = (css?: string, fallback = '#d8b49e'): string => {
                      if (!css) return fallback;
                      const trim = css.trim();
                      if (/^#[0-9a-fA-F]{6}$/.test(trim)) return trim.toLowerCase();
                      const m = trim.match(/(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/);
                      if (!m) return fallback;
                      const to2 = (n: number) =>
                        Math.max(0, Math.min(255, Math.round(n)))
                          .toString(16)
                          .padStart(2, '0');
                      return `#${to2(Number(m[1]))}${to2(Number(m[2]))}${to2(Number(m[3]))}`;
                    };
                    const autoSampledLidHex = cssToHex(
                      effectiveTarget === 'right'
                        ? bufferRef.current?.eyelidColorRight
                        : bufferRef.current?.eyelidColorLeft,
                      '#d8b49e'
                    );
                    const currentLidColorValue = activeCfg.eyelidColor ?? 'auto';
                    const lidPickerHex =
                      currentLidColorValue !== 'auto' && /^#[0-9a-fA-F]{6}$/.test(currentLidColorValue)
                        ? currentLidColorValue
                        : autoSampledLidHex;
                    const currentIrisColorValue = activeCfg.irisColor ?? 'auto';
                    const irisPickerHex =
                      currentIrisColorValue !== 'auto' && /^#[0-9a-fA-F]{6}$/.test(currentIrisColorValue)
                        ? currentIrisColorValue
                        : '#3d2419';
                    const currentLidShadow = activeCfg.eyelidShadow ?? 1.0;

                    const applyPadPointer = (e: React.PointerEvent<HTMLDivElement>) => {
                      const rect = e.currentTarget.getBoundingClientRect();
                      if (rect.width <= 0 || rect.height <= 0) return;
                      let nx = ((e.clientX - rect.left) / rect.width) * 2 - 1;
                      let ny = -(((e.clientY - rect.top) / rect.height) * 2 - 1);
                      const mag = Math.hypot(nx, ny);
                      if (mag > 1) {
                        nx /= mag;
                        ny /= mag;
                      }
                      if (Math.hypot(nx, ny) < 0.06) {
                        nx = 0;
                        ny = 0;
                      }
                      handleUpdateSymmetricPupilPosition(
                        pupilRefSide,
                        Math.round(nx * 100) / 100,
                        Math.round(ny * 100) / 100
                      );
                    };

                    return (
                      <div className="border-t border-slate-100 pt-4 space-y-4">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div>
                            <h4 className="text-xs font-semibold text-slate-900">
                              Eye Shape Mask, Eyelid Color &amp; Pupil Position
                            </h4>
                            <p className="text-[11px] text-slate-500">
                              自定义眼帘颜色、瞳孔与眼型，可开启「保持双眼一致」避免左右色差或单眼变黑
                            </p>
                          </div>

                          {/* Eye Rendering & Blink Mode Selection */}
                          <div className="w-full flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50 p-2.5">
                            <div>
                              <span className="text-xs font-semibold text-slate-800">眼睛渲染模式</span>
                              <p className="text-[10.5px] text-slate-500">
                                {activeCfg.eyeRenderMode === 'native-lid'
                                  ? '当前：原眼直驱眨眼（完全保留原图眼睛，不加任何假眼球）'
                                  : '当前：覆盖重绘眼球（合成虚拟巩膜与虹膜）'}
                              </p>
                            </div>
                            <div className="inline-flex rounded-md border border-slate-300 bg-white p-0.5 text-[11px]">
                              <button
                                type="button"
                                onClick={() =>
                                  handleUpdateEyeCustomConfig(
                                    (cur) => ({ ...cur, eyeRenderMode: 'native-lid' }),
                                    effectiveTarget
                                  )
                                }
                                className={`rounded px-2.5 py-1 font-semibold transition-colors cursor-pointer ${
                                  activeCfg.eyeRenderMode === 'native-lid'
                                    ? 'bg-emerald-600 text-white'
                                    : 'text-slate-700 hover:bg-slate-100'
                                }`}
                              >
                                原眼直驱 (保留原图)
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  handleUpdateEyeCustomConfig(
                                    (cur) => ({ ...cur, eyeRenderMode: 'overlay' }),
                                    effectiveTarget
                                  )
                                }
                                className={`rounded px-2.5 py-1 font-semibold transition-colors cursor-pointer ${
                                  activeCfg.eyeRenderMode !== 'native-lid'
                                    ? 'bg-purple-600 text-white'
                                    : 'text-slate-700 hover:bg-slate-100'
                                }`}
                              >
                                覆盖重绘眼球
                              </button>
                            </div>
                          </div>

                          <div className="flex flex-wrap items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() =>
                                handleToggleSyncBothEyes(
                                  !syncBothEyes,
                                  irisScaleTarget === 'right' ? 'right' : 'left'
                                )
                              }
                              aria-pressed={syncBothEyes}
                              className={`rounded-md border px-2 py-1 text-[10px] font-semibold transition-colors cursor-pointer ${
                                syncBothEyes
                                  ? 'border-cyan-600 bg-cyan-600 text-white'
                                  : 'border-amber-300 bg-amber-50 text-amber-800 hover:bg-amber-100'
                              }`}
                            >
                              {syncBothEyes ? '双眼样式一致 · 已锁定' : '左右独立编辑中'}
                            </button>
                            {!syncBothEyes && (
                              <button
                                type="button"
                                onClick={() =>
                                  handleToggleSyncBothEyes(
                                    true,
                                    irisScaleTarget === 'right' ? 'right' : 'left'
                                  )
                                }
                                className="rounded-md border border-cyan-200 bg-cyan-50 px-2 py-1 text-[10px] font-medium text-cyan-700 hover:bg-cyan-100 cursor-pointer"
                              >
                                一键同步双眼
                              </button>
                            )}
                            {!syncBothEyes && (
                              <div className="inline-flex rounded-md border border-slate-200 bg-slate-50 p-0.5 text-[10px]">
                                {(
                                  [
                                    { id: 'both', label: 'Both' },
                                    { id: 'left', label: 'Left' },
                                    { id: 'right', label: 'Right' },
                                  ] as const
                                ).map((opt) => (
                                  <button
                                    key={opt.id}
                                    type="button"
                                    onClick={() => setIrisScaleTarget(opt.id)}
                                    className={`rounded px-2 py-0.5 font-medium transition-colors cursor-pointer ${
                                      irisScaleTarget === opt.id
                                        ? 'bg-cyan-600 text-white'
                                        : 'text-slate-600 hover:bg-white'
                                    }`}
                                  >
                                    {opt.label}
                                  </button>
                                ))}
                              </div>
                            )}
                            <button
                              type="button"
                              onClick={() => setPreviewEyeInEditor((v) => !v)}
                              aria-pressed={previewEyeInEditor}
                              className={`rounded-md border px-2 py-1 text-[10px] font-medium transition-colors cursor-pointer ${
                                previewEyeInEditor
                                  ? 'border-emerald-300 bg-emerald-50 text-emerald-700'
                                  : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                              }`}
                            >
                              Preview {previewEyeInEditor ? 'On' : 'Off'}
                            </button>
                            <button
                              type="button"
                              onClick={() => handleResetEyeCustomization(effectiveTarget)}
                              className="rounded-md border border-slate-200 bg-white px-2 py-1 text-[10px] font-medium text-slate-600 hover:bg-slate-50 cursor-pointer"
                            >
                              Reset
                            </button>
                          </div>
                        </div>

                        {/* 1) Initial & Max Eyelid Closure (0-100%) */}
                        <div className="grid gap-x-4 gap-y-2.5 sm:grid-cols-2">
                          <div>
                            <div className="flex items-center justify-between text-xs">
                              <label
                                htmlFor="initial-eyelid-closure"
                                className="font-medium text-slate-700"
                              >
                                Initial Eyelid Closure
                              </label>
                              <span className="font-mono tabular-nums text-slate-900">
                                {effectiveTarget === 'left'
                                  ? `${Math.round(leftEyeCfg.eyelidClosure * 100)}%`
                                  : effectiveTarget === 'right'
                                    ? `${Math.round(rightEyeCfg.eyelidClosure * 100)}%`
                                    : Math.round(leftEyeCfg.eyelidClosure * 100) ===
                                        Math.round(rightEyeCfg.eyelidClosure * 100)
                                      ? `${Math.round(leftEyeCfg.eyelidClosure * 100)}%`
                                      : `L ${Math.round(leftEyeCfg.eyelidClosure * 100)}% · R ${Math.round(rightEyeCfg.eyelidClosure * 100)}%`}
                              </span>
                            </div>
                            <input
                              id="initial-eyelid-closure"
                              type="range"
                              min={0}
                              max={100}
                              step={1}
                              value={Math.round(avgClosure * 100)}
                              onChange={(e) => {
                                const nextCl = Number(e.target.value) / 100;
                                handleUpdateEyeCustomConfig(
                                  (cur) => ({
                                    ...cur,
                                    eyelidClosure: nextCl,
                                    maxEyelidClosure: Math.max(cur.maxEyelidClosure, nextCl),
                                  }),
                                  effectiveTarget
                                );
                              }}
                              className="mt-1.5 h-1.5 w-full cursor-pointer accent-emerald-600"
                            />
                          </div>

                          <div>
                            <div className="flex items-center justify-between text-xs">
                              <label
                                htmlFor="max-eyelid-closure"
                                className="font-medium text-slate-700"
                              >
                                Max Eyelid Closure
                              </label>
                              <span className="font-mono tabular-nums text-slate-900">
                                {effectiveTarget === 'left'
                                  ? `${Math.round(leftEyeCfg.maxEyelidClosure * 100)}%`
                                  : effectiveTarget === 'right'
                                    ? `${Math.round(rightEyeCfg.maxEyelidClosure * 100)}%`
                                    : Math.round(leftEyeCfg.maxEyelidClosure * 100) ===
                                        Math.round(rightEyeCfg.maxEyelidClosure * 100)
                                      ? `${Math.round(leftEyeCfg.maxEyelidClosure * 100)}%`
                                      : `L ${Math.round(leftEyeCfg.maxEyelidClosure * 100)}% · R ${Math.round(rightEyeCfg.maxEyelidClosure * 100)}%`}
                              </span>
                            </div>
                            <input
                              id="max-eyelid-closure"
                              type="range"
                              min={0}
                              max={100}
                              step={1}
                              value={Math.round(avgMaxClosure * 100)}
                              onPointerDown={() => {
                                previewMaxClosureRef.current = true;
                                setPreviewMaxClosure(true);
                              }}
                              onPointerUp={() => {
                                previewMaxClosureRef.current = false;
                                setPreviewMaxClosure(false);
                              }}
                              onPointerCancel={() => {
                                previewMaxClosureRef.current = false;
                                setPreviewMaxClosure(false);
                              }}
                              onBlur={() => {
                                previewMaxClosureRef.current = false;
                                setPreviewMaxClosure(false);
                              }}
                              onChange={(e) => {
                                const nextMax = Number(e.target.value) / 100;
                                handleUpdateEyeCustomConfig(
                                  (cur) => ({
                                    ...cur,
                                    eyelidClosure: Math.min(cur.eyelidClosure, nextMax),
                                    maxEyelidClosure: nextMax,
                                  }),
                                  effectiveTarget
                                );
                              }}
                              className="mt-1.5 h-1.5 w-full cursor-pointer accent-amber-600"
                            />
                          </div>
                        </div>

                        {/* Animation Character Eye Style + Eyelid Color & Iris Customization */}
                        <div className="rounded-lg border border-purple-200 bg-purple-50/40 p-3 space-y-3">
                          <div className="flex items-center justify-between text-xs">
                            <span className="font-semibold text-slate-800 flex items-center gap-1.5">
                              <Sparkles className="h-3.5 w-3.5 text-purple-600" />
                              Animation Eye Style &amp; Color (眼睛与眼帘样式自定义)
                            </span>
                            <span className="text-[11px] font-medium text-purple-700 capitalize">
                              {activeCfg.eyeStyle ?? 'standard'}
                            </span>
                          </div>
                          <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                            {(
                              [
                                { id: 'standard', zh: '写实/自然' },
                                { id: 'anime', zh: '动漫炫光' },
                                { id: 'chibi', zh: 'Q版大眼' },
                                { id: 'cartoon', zh: '美漫向量' },
                              ] as const
                            ).map((st) => (
                              <button
                                key={st.id}
                                type="button"
                                onClick={() => {
                                  handleUpdateEyeCustomConfig(
                                    (cur) => ({ ...cur, eyeStyle: st.id }),
                                    effectiveTarget
                                  );
                                }}
                                className={`rounded-md border px-2 py-1.5 text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
                                  (activeCfg.eyeStyle ?? 'standard') === st.id
                                    ? 'border-purple-600 bg-purple-600 text-white shadow-xs'
                                    : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                                }`}
                              >
                                {st.zh}
                              </button>
                            ))}
                          </div>

                          {/* Eyelid Color + Eyelid Crease Shadow */}
                          <div className="border-t border-purple-200/70 pt-2.5 space-y-2">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <span className="text-[11px] font-semibold text-slate-700">
                                Eyelid Color (眼帘颜色 / 眼皮底色)
                              </span>
                              <div className="flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() =>
                                    handleUpdateEyeCustomConfig(
                                      (cur) => ({ ...cur, eyelidColor: 'auto' }),
                                      effectiveTarget
                                    )
                                  }
                                  className={`rounded border px-2 py-0.5 text-[10.5px] font-medium cursor-pointer ${
                                    currentLidColorValue === 'auto'
                                      ? 'border-purple-600 bg-purple-600 text-white'
                                      : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                                  }`}
                                >
                                  自动肤色 (Auto)
                                </button>
                                <input
                                  type="color"
                                  aria-label="Custom eyelid color"
                                  value={lidPickerHex}
                                  onChange={(e) =>
                                    handleUpdateEyeCustomConfig(
                                      (cur) => ({ ...cur, eyelidColor: e.target.value }),
                                      effectiveTarget
                                    )
                                  }
                                  className="h-6 w-7 cursor-pointer rounded border border-slate-300 bg-white p-0.5"
                                />
                              </div>
                            </div>

                            <div className="flex flex-wrap items-center gap-1.5">
                              {[
                                { hex: '#f1d4c4', label: '浅米肤 Porcelain' },
                                { hex: '#e4b398', label: '暖蜜桃 Warm Peach' },
                                { hex: '#cf9b7c', label: '自然小麦 Honey Tan' },
                                { hex: '#d89ca6', label: '柔粉眼影 Rose Pink' },
                                { hex: '#bfa9ce', label: '淡紫眼影 Lavender' },
                                { hex: '#b86e5c', label: '赤陶棕 Terracotta' },
                                { hex: '#754b3e', label: '深棕可可 Cocoa' },
                              ].map((sw) => (
                                <button
                                  key={sw.hex}
                                  type="button"
                                  title={sw.label}
                                  onClick={() =>
                                    handleUpdateEyeCustomConfig(
                                      (cur) => ({ ...cur, eyelidColor: sw.hex }),
                                      effectiveTarget
                                    )
                                  }
                                  className={`h-5 w-5 rounded-full border cursor-pointer transition-transform hover:scale-110 ${
                                    currentLidColorValue.toLowerCase() === sw.hex
                                      ? 'ring-2 ring-purple-600 ring-offset-1 border-white'
                                      : 'border-slate-300'
                                  }`}
                                  style={{ backgroundColor: sw.hex }}
                                />
                              ))}
                              <span className="ml-1 text-[10px] font-mono text-slate-500">
                                {currentLidColorValue === 'auto'
                                  ? `Auto (${autoSampledLidHex})`
                                  : currentLidColorValue.toUpperCase()}
                              </span>
                            </div>

                            <div>
                              <div className="flex items-center justify-between text-[11px]">
                                <label htmlFor="eyelid-shadow-depth" className="font-medium text-slate-700">
                                  Eyelid Crease Shadow (眼帘上缘阴影深浅)
                                </label>
                                <span className="font-mono tabular-nums text-slate-900">
                                  {Math.round(currentLidShadow * 100)}%
                                </span>
                              </div>
                              <input
                                id="eyelid-shadow-depth"
                                type="range"
                                min={0}
                                max={1.5}
                                step={0.05}
                                value={currentLidShadow}
                                onChange={(e) =>
                                  handleUpdateEyeCustomConfig(
                                    (cur) => ({ ...cur, eyelidShadow: Number(e.target.value) }),
                                    effectiveTarget
                                  )
                                }
                                className="mt-1 h-1.5 w-full cursor-pointer accent-purple-600"
                              />
                            </div>
                          </div>

                          {/* Sclera / Eyeball Base Color (眼球底色) */}
                          <div className="border-t border-purple-200/70 pt-2.5 space-y-2">
                            {(() => {
                              const currentScleraColorValue = activeCfg.scleraColor ?? 'auto';
                              const scleraPickerHex =
                                currentScleraColorValue !== 'auto' &&
                                /^#[0-9a-fA-F]{6}$/.test(currentScleraColorValue)
                                  ? currentScleraColorValue
                                  : '#faf7f2';
                              return (
                                <>
                                  <div className="flex flex-wrap items-center justify-between gap-2">
                                    <span className="text-[11px] font-semibold text-slate-700">
                                      Eyeball Base Color (眼球底色 / 眼白颜色)
                                    </span>
                                    <div className="flex items-center gap-1.5">
                                      <button
                                        type="button"
                                        onClick={() =>
                                          handleUpdateEyeCustomConfig(
                                            (cur) => ({ ...cur, scleraColor: 'auto' }),
                                            effectiveTarget
                                          )
                                        }
                                        className={`rounded border px-2 py-0.5 text-[10.5px] font-medium cursor-pointer ${
                                          currentScleraColorValue === 'auto'
                                            ? 'border-purple-600 bg-purple-600 text-white'
                                            : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                                        }`}
                                      >
                                        默认自然白 (Auto)
                                      </button>
                                      <input
                                        type="color"
                                        aria-label="Custom eyeball sclera base color"
                                        value={scleraPickerHex}
                                        onChange={(e) =>
                                          handleUpdateEyeCustomConfig(
                                            (cur) => ({ ...cur, scleraColor: e.target.value }),
                                            effectiveTarget
                                          )
                                        }
                                        className="h-6 w-7 cursor-pointer rounded border border-slate-300 bg-white p-0.5"
                                      />
                                    </div>
                                  </div>
                                  <div className="flex flex-wrap items-center gap-1.5">
                                    {[
                                      { hex: '#ffffff', label: '纯白 Pure' },
                                      { hex: '#faf4ea', label: '暖象牙 Ivory' },
                                      { hex: '#e6eef8', label: '冷蓝白 Cool' },
                                      { hex: '#f8d7da', label: '微粉 Blush' },
                                      { hex: '#fef08a', label: '金瞳 Gold' },
                                      { hex: '#171923', label: '暗黑 Abyss' },
                                    ].map((sw) => (
                                      <button
                                        key={sw.hex}
                                        type="button"
                                        title={sw.label}
                                        onClick={() =>
                                          handleUpdateEyeCustomConfig(
                                            (cur) => ({ ...cur, scleraColor: sw.hex }),
                                            effectiveTarget
                                          )
                                        }
                                        className={`h-5 w-5 rounded-full border cursor-pointer transition-transform hover:scale-110 ${
                                          currentScleraColorValue.toLowerCase() === sw.hex
                                            ? 'ring-2 ring-purple-600 ring-offset-1 border-white'
                                            : 'border-slate-300'
                                        }`}
                                        style={{ backgroundColor: sw.hex }}
                                      />
                                    ))}
                                    <span className="ml-1 text-[10px] font-mono text-slate-500">
                                      {currentScleraColorValue === 'auto'
                                        ? 'Auto'
                                        : currentScleraColorValue.toUpperCase()}
                                    </span>
                                  </div>
                                </>
                              );
                            })()}
                          </div>

                          {/* Iris / Pupil Color */}
                          <div className="border-t border-purple-200/70 pt-2.5 space-y-2">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <span className="text-[11px] font-semibold text-slate-700">
                                Iris Color (虹膜/瞳孔颜色)
                              </span>
                              <div className="flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() =>
                                    handleUpdateEyeCustomConfig(
                                      (cur) => ({ ...cur, irisColor: 'auto' }),
                                      effectiveTarget
                                    )
                                  }
                                  className={`rounded border px-2 py-0.5 text-[10.5px] font-medium cursor-pointer ${
                                    currentIrisColorValue === 'auto'
                                      ? 'border-purple-600 bg-purple-600 text-white'
                                      : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                                  }`}
                                >
                                  自动识别 (Auto)
                                </button>
                                <input
                                  type="color"
                                  aria-label="Custom iris color"
                                  value={irisPickerHex}
                                  onChange={(e) =>
                                    handleUpdateEyeCustomConfig(
                                      (cur) => ({ ...cur, irisColor: e.target.value }),
                                      effectiveTarget
                                    )
                                  }
                                  className="h-6 w-7 cursor-pointer rounded border border-slate-300 bg-white p-0.5"
                                />
                              </div>
                            </div>
                            <div className="flex flex-wrap items-center gap-1.5">
                              {[
                                { hex: '#3d2419', label: '深咖 Espresso' },
                                { hex: '#8b5a2b', label: '琥珀棕 Amber' },
                                { hex: '#2c60a3', label: '海蓝 Sapphire' },
                                { hex: '#2c7858', label: '翡翠绿 Jade' },
                                { hex: '#6f489e', label: '紫罗兰 Violet' },
                                { hex: '#9e2b3e', label: '绯红 Ruby' },
                              ].map((sw) => (
                                <button
                                  key={sw.hex}
                                  type="button"
                                  title={sw.label}
                                  onClick={() =>
                                    handleUpdateEyeCustomConfig(
                                      (cur) => ({ ...cur, irisColor: sw.hex }),
                                      effectiveTarget
                                    )
                                  }
                                  className={`h-5 w-5 rounded-full border cursor-pointer transition-transform hover:scale-110 ${
                                    currentIrisColorValue.toLowerCase() === sw.hex
                                      ? 'ring-2 ring-purple-600 ring-offset-1 border-white'
                                      : 'border-slate-300'
                                  }`}
                                  style={{ backgroundColor: sw.hex }}
                                />
                              ))}
                              <span className="ml-1 text-[10px] font-mono text-slate-500">
                                {currentIrisColorValue === 'auto'
                                  ? 'Auto'
                                  : currentIrisColorValue.toUpperCase()}
                              </span>
                            </div>
                          </div>
                        </div>

                        {/* 2) Editable Eye Shape Mask Presets */}
                        <div>
                          <div className="flex items-center justify-between text-xs mb-1.5">
                            <span className="font-medium text-slate-700">
                              Eye Shape Mask Preset
                            </span>
                            <span className="text-[11px] font-medium text-slate-500 capitalize">
                              {activePreset}
                            </span>
                          </div>
                          <div className="grid grid-cols-3 sm:grid-cols-6 gap-1.5">
                            {(
                              [
                                { id: 'circle', label: 'Circle' },
                                { id: 'almond', label: 'Almond' },
                                { id: 'cat', label: 'Cat / Fox' },
                                { id: 'droopy', label: 'Droopy' },
                                { id: 'anime', label: 'Anime' },
                                { id: 'narrow', label: 'Narrow' },
                              ] as const
                            ).map((preset) => (
                              <button
                                key={preset.id}
                                type="button"
                                onClick={() =>
                                  handleApplyEyeMaskPreset(preset.id, effectiveTarget)
                                }
                                className={`rounded-md border px-2 py-1.5 text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
                                  activePreset === preset.id
                                    ? 'border-emerald-600 bg-emerald-600 text-white'
                                    : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                                }`}
                              >
                                {preset.label}
                              </button>
                            ))}
                          </div>
                        </div>

                        {/* 3) Initial Pupil / Iris Position (Symmetric L/R) & Eyeball Size */}
                        <div className="space-y-2.5 pt-1">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="text-xs font-medium text-slate-700">
                              Initial Pupil / Iris Position (L/R Symmetric)
                            </span>
                            <div className="inline-flex rounded-md border border-slate-200 bg-slate-50 p-0.5 text-[10px]">
                              {(
                                [
                                  { id: 'parallel', label: 'Parallel Gaze' },
                                  { id: 'mirror', label: 'Mirror X' },
                                ] as const
                              ).map((mode) => (
                                <button
                                  key={mode.id}
                                  type="button"
                                  onClick={() =>
                                    handleChangePupilSymmetry(mode.id, pupilRefSide)
                                  }
                                  className={`rounded px-2 py-0.5 font-medium transition-colors cursor-pointer ${
                                    pupilSymmetry === mode.id
                                      ? 'bg-cyan-600 text-white'
                                      : 'text-slate-600 hover:bg-white'
                                  }`}
                                >
                                  {mode.label}
                                </button>
                              ))}
                            </div>
                          </div>
                        <div className="grid gap-4 sm:grid-cols-[104px_1fr] items-center">
                          <div className="flex flex-col items-center gap-1.5">
                            <div
                              role="slider"
                              tabIndex={0}
                              aria-label="Initial Pupil Position 2D Pad"
                              aria-valuetext={`X ${Math.round(displayPupilX * 100)}%, Y ${Math.round(displayPupilY * 100)}%`}
                              onPointerDown={(e) => {
                                e.currentTarget.setPointerCapture(e.pointerId);
                                applyPadPointer(e);
                              }}
                              onPointerMove={(e) => {
                                if (e.buttons !== 1) return;
                                applyPadPointer(e);
                              }}
                              className="relative h-24 w-24 rounded-full border border-slate-300 bg-slate-100/80 cursor-crosshair touch-none select-none overflow-hidden"
                            >
                              <div className="pointer-events-none absolute inset-x-0 top-1/2 h-px bg-slate-300/80" />
                              <div className="pointer-events-none absolute inset-y-0 left-1/2 w-px bg-slate-300/80" />
                              <div
                                className="pointer-events-none absolute h-3.5 w-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white bg-cyan-600 shadow-sm"
                                style={{
                                  left: `${(displayPupilX * 0.42 + 0.5) * 100}%`,
                                  top: `${(-displayPupilY * 0.42 + 0.5) * 100}%`,
                                }}
                              />
                            </div>
                            <button
                              type="button"
                              onClick={() =>
                                handleUpdateSymmetricPupilPosition(pupilRefSide, 0, 0)
                              }
                              className="rounded border border-slate-200 bg-white px-2 py-0.5 text-[10px] font-medium text-slate-600 hover:bg-slate-50 cursor-pointer"
                            >
                              Center Pupil
                            </button>
                          </div>

                          <div className="space-y-2.5">
                            <div>
                              <div className="flex items-center justify-between text-xs">
                                <label
                                  htmlFor="pupil-pos-x"
                                  className="font-medium text-slate-700"
                                >
                                  Pupil Horizontal Offset
                                </label>
                                <span className="font-mono tabular-nums text-slate-900">
                                  {Math.round(displayPupilX * 100)}%
                                </span>
                              </div>
                              <input
                                id="pupil-pos-x"
                                type="range"
                                min={-100}
                                max={100}
                                step={1}
                                value={Math.round(displayPupilX * 100)}
                                onChange={(e) => {
                                  const nextX = Number(e.target.value) / 100;
                                  handleUpdateSymmetricPupilPosition(
                                    pupilRefSide,
                                    nextX,
                                    displayPupilY
                                  );
                                }}
                                className="mt-1 h-1.5 w-full cursor-pointer accent-cyan-600"
                              />
                            </div>

                            <div>
                              <div className="flex items-center justify-between text-xs">
                                <label
                                  htmlFor="pupil-pos-y"
                                  className="font-medium text-slate-700"
                                >
                                  Pupil Vertical Offset
                                </label>
                                <span className="font-mono tabular-nums text-slate-900">
                                  {Math.round(displayPupilY * 100)}%
                                </span>
                              </div>
                              <input
                                id="pupil-pos-y"
                                type="range"
                                min={-100}
                                max={100}
                                step={1}
                                value={Math.round(displayPupilY * 100)}
                                onChange={(e) => {
                                  const nextY = Number(e.target.value) / 100;
                                  handleUpdateSymmetricPupilPosition(
                                    pupilRefSide,
                                    displayPupilX,
                                    nextY
                                  );
                                }}
                                className="mt-1 h-1.5 w-full cursor-pointer accent-cyan-600"
                              />
                            </div>

                            <div>
                              <div className="flex items-center justify-between text-xs">
                                <label
                                  htmlFor="eyeball-iris-scale"
                                  className="font-medium text-slate-700"
                                >
                                  Eyeball / Iris Size
                                </label>
                                <span className="font-mono tabular-nums text-slate-900">
                                  {effectiveTarget === 'left'
                                    ? `${Math.round(getEyeIrisScale(landmarks, 'left') * 100)}%`
                                    : effectiveTarget === 'right'
                                      ? `${Math.round(getEyeIrisScale(landmarks, 'right') * 100)}%`
                                      : Math.round(getEyeIrisScale(landmarks, 'left') * 100) ===
                                          Math.round(getEyeIrisScale(landmarks, 'right') * 100)
                                        ? `${Math.round(getEyeIrisScale(landmarks, 'left') * 100)}%`
                                        : `L ${Math.round(getEyeIrisScale(landmarks, 'left') * 100)}% · R ${Math.round(getEyeIrisScale(landmarks, 'right') * 100)}%`}
                                </span>
                              </div>
                              <input
                                id="eyeball-iris-scale"
                                type="range"
                                min={MIN_IRIS_SCALE}
                                max={MAX_IRIS_SCALE}
                                step={0.01}
                                value={
                                  effectiveTarget === 'right'
                                    ? getEyeIrisScale(landmarks, 'right')
                                    : effectiveTarget === 'left'
                                      ? getEyeIrisScale(landmarks, 'left')
                                      : (getEyeIrisScale(landmarks, 'left') +
                                          getEyeIrisScale(landmarks, 'right')) *
                                        0.5
                                }
                                onChange={(e) =>
                                  handleSetIrisScale(Number(e.target.value), effectiveTarget)
                                }
                                className="mt-1 h-1.5 w-full cursor-pointer accent-cyan-600"
                              />
                            </div>
                          </div>
                        </div>
                        </div>

                        {/* 4) Mask Aperture & Natural Edge Softness Sliders */}
                        <div className="grid gap-x-4 gap-y-2.5 sm:grid-cols-2 pt-1">
                          <div>
                            <div className="flex items-center justify-between text-xs">
                              <label htmlFor="eye-mask-width" className="font-medium text-slate-700">
                                Mask Width
                              </label>
                              <span className="font-mono tabular-nums text-slate-900">
                                {Math.round(activeCfg.mask.widthScale * 100)}%
                              </span>
                            </div>
                            <input
                              id="eye-mask-width"
                              type="range"
                              min={0.55}
                              max={1.25}
                              step={0.01}
                              value={activeCfg.mask.widthScale}
                              onChange={(e) =>
                                handleUpdateEyeMaskShape(
                                  { widthScale: Number(e.target.value) },
                                  effectiveTarget
                                )
                              }
                              className="mt-1 h-1.5 w-full cursor-pointer accent-emerald-600"
                            />
                          </div>

                          <div>
                            <div className="flex items-center justify-between text-xs">
                              <label htmlFor="eye-mask-height" className="font-medium text-slate-700">
                                Mask Height
                              </label>
                              <span className="font-mono tabular-nums text-slate-900">
                                {Math.round(activeCfg.mask.heightScale * 100)}%
                              </span>
                            </div>
                            <input
                              id="eye-mask-height"
                              type="range"
                              min={0.18}
                              max={1.15}
                              step={0.01}
                              value={activeCfg.mask.heightScale}
                              onChange={(e) =>
                                handleUpdateEyeMaskShape(
                                  { heightScale: Number(e.target.value) },
                                  effectiveTarget
                                )
                              }
                              className="mt-1 h-1.5 w-full cursor-pointer accent-emerald-600"
                            />
                          </div>

                          <div>
                            <div className="flex items-center justify-between text-xs">
                              <label htmlFor="eye-mask-upper-arch" className="font-medium text-slate-700">
                                Upper Lid Arch
                              </label>
                              <span className="font-mono tabular-nums text-slate-900">
                                {Math.round(activeCfg.mask.upperArch * 100)}%
                              </span>
                            </div>
                            <input
                              id="eye-mask-upper-arch"
                              type="range"
                              min={-0.25}
                              max={1.0}
                              step={0.01}
                              value={activeCfg.mask.upperArch}
                              onChange={(e) =>
                                handleUpdateEyeMaskShape(
                                  { upperArch: Number(e.target.value) },
                                  effectiveTarget
                                )
                              }
                              className="mt-1 h-1.5 w-full cursor-pointer accent-emerald-600"
                            />
                          </div>

                          <div>
                            <div className="flex items-center justify-between text-xs">
                              <label htmlFor="eye-mask-lower-arch" className="font-medium text-slate-700">
                                Lower Lid Arch
                              </label>
                              <span className="font-mono tabular-nums text-slate-900">
                                {Math.round(activeCfg.mask.lowerArch * 100)}%
                              </span>
                            </div>
                            <input
                              id="eye-mask-lower-arch"
                              type="range"
                              min={-0.25}
                              max={1.0}
                              step={0.01}
                              value={activeCfg.mask.lowerArch}
                              onChange={(e) =>
                                handleUpdateEyeMaskShape(
                                  { lowerArch: Number(e.target.value) },
                                  effectiveTarget
                                )
                              }
                              className="mt-1 h-1.5 w-full cursor-pointer accent-emerald-600"
                            />
                          </div>

                          <div>
                            <div className="flex items-center justify-between text-xs">
                              <label htmlFor="eye-mask-upper-peak" className="font-medium text-slate-700">
                                Upper Apex Skew
                              </label>
                              <span className="font-mono tabular-nums text-slate-900">
                                {Math.round(activeCfg.mask.upperPeakX * 100)}%
                              </span>
                            </div>
                            <input
                              id="eye-mask-upper-peak"
                              type="range"
                              min={-0.45}
                              max={0.45}
                              step={0.01}
                              value={activeCfg.mask.upperPeakX}
                              onChange={(e) =>
                                handleUpdateEyeMaskShape(
                                  { upperPeakX: Number(e.target.value) },
                                  effectiveTarget
                                )
                              }
                              className="mt-1 h-1.5 w-full cursor-pointer accent-emerald-600"
                            />
                          </div>

                          <div>
                            <div className="flex items-center justify-between text-xs">
                              <label htmlFor="eye-mask-lower-peak" className="font-medium text-slate-700">
                                Lower Trough Skew
                              </label>
                              <span className="font-mono tabular-nums text-slate-900">
                                {Math.round(activeCfg.mask.lowerPeakX * 100)}%
                              </span>
                            </div>
                            <input
                              id="eye-mask-lower-peak"
                              type="range"
                              min={-0.45}
                              max={0.45}
                              step={0.01}
                              value={activeCfg.mask.lowerPeakX}
                              onChange={(e) =>
                                handleUpdateEyeMaskShape(
                                  { lowerPeakX: Number(e.target.value) },
                                  effectiveTarget
                                )
                              }
                              className="mt-1 h-1.5 w-full cursor-pointer accent-emerald-600"
                            />
                          </div>

                          <div>
                            <div className="flex items-center justify-between text-xs">
                              <label htmlFor="eye-mask-tilt" className="font-medium text-slate-700">
                                Mask Slant Tilt
                              </label>
                              <span className="font-mono tabular-nums text-slate-900">
                                {activeCfg.mask.tiltDeg > 0
                                  ? `+${activeCfg.mask.tiltDeg}°`
                                  : `${activeCfg.mask.tiltDeg}°`}
                              </span>
                            </div>
                            <input
                              id="eye-mask-tilt"
                              type="range"
                              min={-35}
                              max={35}
                              step={1}
                              value={activeCfg.mask.tiltDeg}
                              onChange={(e) =>
                                handleUpdateEyeMaskShape(
                                  { tiltDeg: Number(e.target.value) },
                                  effectiveTarget
                                )
                              }
                              className="mt-1 h-1.5 w-full cursor-pointer accent-emerald-600"
                            />
                          </div>

                          <div>
                            <div className="flex items-center justify-between text-xs">
                              <label htmlFor="eye-mask-inner-lift" className="font-medium text-slate-700">
                                Inner Corner Lift
                              </label>
                              <span className="font-mono tabular-nums text-slate-900">
                                {Math.round(activeCfg.mask.innerLift * 100)}%
                              </span>
                            </div>
                            <input
                              id="eye-mask-inner-lift"
                              type="range"
                              min={-0.45}
                              max={0.45}
                              step={0.01}
                              value={activeCfg.mask.innerLift}
                              onChange={(e) =>
                                handleUpdateEyeMaskShape(
                                  { innerLift: Number(e.target.value) },
                                  effectiveTarget
                                )
                              }
                              className="mt-1 h-1.5 w-full cursor-pointer accent-emerald-600"
                            />
                          </div>

                          <div>
                            <div className="flex items-center justify-between text-xs">
                              <label htmlFor="eye-mask-outer-lift" className="font-medium text-slate-700">
                                Outer Corner Lift
                              </label>
                              <span className="font-mono tabular-nums text-slate-900">
                                {Math.round(activeCfg.mask.outerLift * 100)}%
                              </span>
                            </div>
                            <input
                              id="eye-mask-outer-lift"
                              type="range"
                              min={-0.45}
                              max={0.45}
                              step={0.01}
                              value={activeCfg.mask.outerLift}
                              onChange={(e) =>
                                handleUpdateEyeMaskShape(
                                  { outerLift: Number(e.target.value) },
                                  effectiveTarget
                                )
                              }
                              className="mt-1 h-1.5 w-full cursor-pointer accent-emerald-600"
                            />
                          </div>

                          <div>
                            <div className="flex items-center justify-between text-xs">
                              <label htmlFor="eye-mask-feather" className="font-medium text-slate-700">
                                Edge Feather Blend
                              </label>
                              <span className="font-mono tabular-nums text-slate-900">
                                {Math.round(activeCfg.mask.feather * 100)}%
                              </span>
                            </div>
                            <input
                              id="eye-mask-feather"
                              type="range"
                              min={0}
                              max={1}
                              step={0.01}
                              value={activeCfg.mask.feather}
                              onChange={(e) =>
                                handleUpdateEyeMaskShape(
                                  { feather: Number(e.target.value) },
                                  effectiveTarget
                                )
                              }
                              className="mt-1 h-1.5 w-full cursor-pointer accent-emerald-600"
                            />
                          </div>
                        </div>

                        {/* 4b) 3/4 & Side-View Eye Perspective Occlusion Mask */}
                        {(() => {
                          const occSide: 'left' | 'right' =
                            effectiveTarget === 'right' ? 'right' : occlusionEditSide;
                          const targetOccCfg =
                            occSide === 'left' ? leftEyeCfg : rightEyeCfg;
                          const occ =
                            targetOccCfg.perspectiveOcclusion ?? DEFAULT_PERSPECTIVE_OCCLUSION;
                          return (
                            <div className="border-t border-slate-100 pt-3 space-y-2.5">
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <div>
                                  <span className="text-xs font-medium text-slate-800">
                                    3/4 Perspective Occlusion Mask (侧颜眼睛透视遮罩层)
                                  </span>
                                  <p className="text-[11px] text-slate-500">
                                    Hide the nasal/outer eye portion occluded by the nose bridge or head contour in 3/4 views.
                                  </p>
                                </div>
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <button
                                    type="button"
                                    onClick={handleAutoAdaptEyeOcclusionFromPerspective}
                                    className="rounded-md border border-cyan-300 bg-cyan-50 px-2 py-1 text-[10.5px] font-medium text-cyan-800 hover:bg-cyan-100 cursor-pointer whitespace-nowrap"
                                  >
                                    Auto-Fit from Yaw
                                  </button>
                                  <div className="inline-flex rounded-md border border-slate-200 bg-slate-50 p-0.5 text-[10px]">
                                    {(['left', 'right'] as const).map((s) => (
                                      <button
                                        key={s}
                                        type="button"
                                        onClick={() => setOcclusionEditSide(s)}
                                        className={`rounded px-2 py-0.5 font-medium cursor-pointer ${
                                          occSide === s
                                            ? 'bg-rose-600 text-white'
                                            : 'text-slate-600 hover:bg-white'
                                        }`}
                                      >
                                        {s === 'left' ? 'Left 眼' : 'Right 眼'}
                                      </button>
                                    ))}
                                  </div>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      handleUpdateEyePerspectiveOcclusion(occSide, {
                                        enabled: !occ.enabled,
                                        inset: !occ.enabled && occ.inset < 0.08 ? 0.32 : occ.inset,
                                      })
                                    }
                                    aria-pressed={occ.enabled}
                                    className={`rounded-md border px-2.5 py-1 text-[11px] font-semibold transition-colors cursor-pointer ${
                                      occ.enabled
                                        ? 'border-rose-600 bg-rose-600 text-white'
                                        : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                                    }`}
                                  >
                                    {occ.enabled ? 'Occluded · 已启用' : 'Off · 未遮挡'}
                                  </button>
                                </div>
                              </div>

                              {occ.enabled && (
                                <div className="rounded-lg border border-rose-200/80 bg-rose-50/40 p-2.5 space-y-2.5">
                                  <div className="flex flex-wrap items-center justify-between gap-2">
                                    <div className="inline-flex rounded-md border border-slate-200 bg-white p-0.5 text-[10.5px]">
                                      {(['inner', 'outer'] as const).map((sd) => (
                                        <button
                                          key={sd}
                                          type="button"
                                          onClick={() =>
                                            handleUpdateEyePerspectiveOcclusion(occSide, { side: sd })
                                          }
                                          className={`rounded px-2 py-0.5 font-medium cursor-pointer ${
                                            (occ.side ?? 'inner') === sd
                                              ? 'bg-rose-600 text-white'
                                              : 'text-slate-600 hover:bg-slate-50'
                                          }`}
                                        >
                                          {sd === 'inner' ? 'Inner / Nose Bridge (内眼角)' : 'Outer Rim (外眼角)'}
                                        </button>
                                      ))}
                                    </div>
                                    <span className="text-[10.5px] text-rose-700 font-medium">
                                      Depth {Math.round(occ.inset * 100)}% · {occ.angleDeg}°
                                    </span>
                                  </div>

                                  <div className="grid gap-x-4 gap-y-2 sm:grid-cols-3">
                                    <div>
                                      <div className="flex items-center justify-between text-[11px]">
                                        <label htmlFor="eye-occ-inset" className="font-medium text-slate-700">
                                          Occlusion Depth
                                        </label>
                                        <span className="font-mono tabular-nums text-slate-900">
                                          {Math.round(occ.inset * 100)}%
                                        </span>
                                      </div>
                                      <input
                                        id="eye-occ-inset"
                                        type="range"
                                        min={0}
                                        max={0.85}
                                        step={0.01}
                                        value={occ.inset}
                                        onChange={(e) =>
                                          handleUpdateEyePerspectiveOcclusion(occSide, {
                                            inset: Number(e.target.value),
                                          })
                                        }
                                        className="mt-1 h-1.5 w-full cursor-pointer accent-rose-600"
                                      />
                                    </div>

                                    <div>
                                      <div className="flex items-center justify-between text-[11px]">
                                        <label htmlFor="eye-occ-angle" className="font-medium text-slate-700">
                                          Contour Slant
                                        </label>
                                        <span className="font-mono tabular-nums text-slate-900">
                                          {occ.angleDeg > 0 ? `+${occ.angleDeg}°` : `${occ.angleDeg}°`}
                                        </span>
                                      </div>
                                      <input
                                        id="eye-occ-angle"
                                        type="range"
                                        min={-45}
                                        max={45}
                                        step={1}
                                        value={occ.angleDeg}
                                        onChange={(e) =>
                                          handleUpdateEyePerspectiveOcclusion(occSide, {
                                            angleDeg: Number(e.target.value),
                                          })
                                        }
                                        className="mt-1 h-1.5 w-full cursor-pointer accent-rose-600"
                                      />
                                    </div>

                                    <div>
                                      <div className="flex items-center justify-between text-[11px]">
                                        <label htmlFor="eye-occ-curv" className="font-medium text-slate-700">
                                          Bridge Curve
                                        </label>
                                        <span className="font-mono tabular-nums text-slate-900">
                                          {Math.round(occ.curvature * 100)}%
                                        </span>
                                      </div>
                                      <input
                                        id="eye-occ-curv"
                                        type="range"
                                        min={-0.5}
                                        max={0.5}
                                        step={0.02}
                                        value={occ.curvature}
                                        onChange={(e) =>
                                          handleUpdateEyePerspectiveOcclusion(occSide, {
                                            curvature: Number(e.target.value),
                                          })
                                        }
                                        className="mt-1 h-1.5 w-full cursor-pointer accent-rose-600"
                                      />
                                    </div>
                                  </div>
                                </div>
                              )}
                            </div>
                          );
                        })()}

                        {/* 5) Optional Eyelash Customization (Both / Left / Right) */}
                        {(() => {
                          const lashCfg: EyelashConfig =
                            activeCfg.lashConfig ?? DEFAULT_EYELASH_CONFIG;
                          const updateLash = (patch: Partial<EyelashConfig>) => {
                            handleUpdateEyeCustomConfig(
                              (cur) => ({
                                ...cur,
                                lashConfig: {
                                  ...(cur.lashConfig ?? DEFAULT_EYELASH_CONFIG),
                                  ...patch,
                                },
                              }),
                              effectiveTarget
                            );
                          };
                          const applyLashPreset = (style: EyelashStyle) => {
                            const preset = EYELASH_STYLE_PRESETS[style];
                            updateLash({
                              ...preset,
                              enabled: true,
                              style,
                            });
                          };
                          return (
                            <div className="border-t border-slate-100 pt-3 space-y-2.5">
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <div>
                                  <span className="text-xs font-medium text-slate-800">
                                    Optional Eyelashes (可选睫毛控制)
                                  </span>
                                  <p className="text-[11px] text-slate-500">
                                    Add tapered anatomical or stylized lashes that follow eye mask &amp; blinks.
                                  </p>
                                </div>
                                <button
                                  type="button"
                                  onClick={() => updateLash({ enabled: !lashCfg.enabled })}
                                  aria-pressed={lashCfg.enabled}
                                  className={`rounded-md border px-2.5 py-1 text-[11px] font-semibold transition-colors cursor-pointer ${
                                    lashCfg.enabled
                                      ? 'border-fuchsia-600 bg-fuchsia-600 text-white'
                                      : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                                  }`}
                                >
                                  {lashCfg.enabled ? 'Lashes On · 已启用' : 'Lashes Off · 未启用'}
                                </button>
                              </div>

                              {lashCfg.enabled && (
                                <div className="space-y-2.5 rounded-lg border border-slate-200/80 bg-slate-50/70 p-2.5">
                                  {/* Style Presets */}
                                  <div className="grid grid-cols-3 sm:grid-cols-5 gap-1.5">
                                    {(
                                      [
                                        { id: 'natural', label: 'Natural 自然' },
                                        { id: 'wispy', label: 'Wispy 轻盈' },
                                        { id: 'anime', label: 'Anime 二次元' },
                                        { id: 'dramatic', label: 'Dramatic 浓密' },
                                        { id: 'lower-accent', label: 'Accent 下睫' },
                                      ] as const
                                    ).map((st) => (
                                      <button
                                        key={st.id}
                                        type="button"
                                        onClick={() => applyLashPreset(st.id)}
                                        className={`rounded-md border px-1.5 py-1 text-[10.5px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
                                          lashCfg.style === st.id
                                            ? 'border-fuchsia-600 bg-fuchsia-600 text-white'
                                            : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100'
                                        }`}
                                      >
                                        {st.label}
                                      </button>
                                    ))}
                                  </div>

                                  <div className="grid gap-x-4 gap-y-2 sm:grid-cols-2">
                                    <div>
                                      <div className="flex items-center justify-between text-[11px]">
                                        <label htmlFor="lash-length" className="font-medium text-slate-700">
                                          Length (长度)
                                        </label>
                                        <span className="font-mono tabular-nums text-slate-900">
                                          {Math.round(lashCfg.length * 100)}%
                                        </span>
                                      </div>
                                      <input
                                        id="lash-length"
                                        type="range"
                                        min={0.3}
                                        max={2.0}
                                        step={0.05}
                                        value={lashCfg.length}
                                        onChange={(e) => updateLash({ length: Number(e.target.value) })}
                                        className="mt-1 h-1.5 w-full cursor-pointer accent-fuchsia-600"
                                      />
                                    </div>

                                    <div>
                                      <div className="flex items-center justify-between text-[11px]">
                                        <label htmlFor="lash-density" className="font-medium text-slate-700">
                                          Density (根数密度)
                                        </label>
                                        <span className="font-mono tabular-nums text-slate-900">
                                          {lashCfg.density}
                                        </span>
                                      </div>
                                      <input
                                        id="lash-density"
                                        type="range"
                                        min={4}
                                        max={32}
                                        step={1}
                                        value={lashCfg.density}
                                        onChange={(e) => updateLash({ density: Number(e.target.value) })}
                                        className="mt-1 h-1.5 w-full cursor-pointer accent-fuchsia-600"
                                      />
                                    </div>

                                    <div>
                                      <div className="flex items-center justify-between text-[11px]">
                                        <label htmlFor="lash-thickness" className="font-medium text-slate-700">
                                          Thickness (粗细)
                                        </label>
                                        <span className="font-mono tabular-nums text-slate-900">
                                          {Math.round(lashCfg.thickness * 100)}%
                                        </span>
                                      </div>
                                      <input
                                        id="lash-thickness"
                                        type="range"
                                        min={0.4}
                                        max={2.2}
                                        step={0.05}
                                        value={lashCfg.thickness}
                                        onChange={(e) => updateLash({ thickness: Number(e.target.value) })}
                                        className="mt-1 h-1.5 w-full cursor-pointer accent-fuchsia-600"
                                      />
                                    </div>

                                    <div>
                                      <div className="flex items-center justify-between text-[11px]">
                                        <label htmlFor="lash-curl" className="font-medium text-slate-700">
                                          Curl Lift (卷翘弧度)
                                        </label>
                                        <span className="font-mono tabular-nums text-slate-900">
                                          {Math.round(lashCfg.curl * 100)}%
                                        </span>
                                      </div>
                                      <input
                                        id="lash-curl"
                                        type="range"
                                        min={0}
                                        max={1}
                                        step={0.02}
                                        value={lashCfg.curl}
                                        onChange={(e) => updateLash({ curl: Number(e.target.value) })}
                                        className="mt-1 h-1.5 w-full cursor-pointer accent-fuchsia-600"
                                      />
                                    </div>

                                    <div>
                                      <div className="flex items-center justify-between text-[11px]">
                                        <label htmlFor="lash-flare" className="font-medium text-slate-700">
                                          Outer Wing Flare (眼尾飞翘)
                                        </label>
                                        <span className="font-mono tabular-nums text-slate-900">
                                          {Math.round(lashCfg.outerFlare * 100)}%
                                        </span>
                                      </div>
                                      <input
                                        id="lash-flare"
                                        type="range"
                                        min={0}
                                        max={1}
                                        step={0.02}
                                        value={lashCfg.outerFlare}
                                        onChange={(e) => updateLash({ outerFlare: Number(e.target.value) })}
                                        className="mt-1 h-1.5 w-full cursor-pointer accent-fuchsia-600"
                                      />
                                    </div>

                                    <div>
                                      <div className="flex items-center justify-between text-[11px]">
                                        <label htmlFor="lash-opacity" className="font-medium text-slate-700">
                                          Opacity (浓密透明度)
                                        </label>
                                        <span className="font-mono tabular-nums text-slate-900">
                                          {Math.round(lashCfg.opacity * 100)}%
                                        </span>
                                      </div>
                                      <input
                                        id="lash-opacity"
                                        type="range"
                                        min={0.15}
                                        max={1}
                                        step={0.02}
                                        value={lashCfg.opacity}
                                        onChange={(e) => updateLash({ opacity: Number(e.target.value) })}
                                        className="mt-1 h-1.5 w-full cursor-pointer accent-fuchsia-600"
                                      />
                                    </div>
                                  </div>

                                  {/* Color & Lower Lashes row */}
                                  <div className="flex flex-wrap items-center justify-between gap-2.5 border-t border-slate-200/70 pt-2">
                                    <div className="flex items-center gap-1.5">
                                      <span className="text-[11px] font-medium text-slate-700">Color</span>
                                      <input
                                        type="color"
                                        aria-label="Eyelash color"
                                        value={lashCfg.color}
                                        onChange={(e) => updateLash({ color: e.target.value })}
                                        className="h-6 w-7 cursor-pointer rounded border border-slate-300 bg-white p-0.5"
                                      />
                                      {[
                                        { hex: '#181016', label: 'Ink Black' },
                                        { hex: '#2d1b18', label: 'Espresso Brown' },
                                        { hex: '#4a2518', label: 'Warm Auburn' },
                                        { hex: '#1e2436', label: 'Deep Indigo' },
                                      ].map((sw) => (
                                        <button
                                          key={sw.hex}
                                          type="button"
                                          title={sw.label}
                                          onClick={() => updateLash({ color: sw.hex })}
                                          className={`h-4 w-4 rounded-full border cursor-pointer ${
                                            lashCfg.color.toLowerCase() === sw.hex
                                              ? 'ring-2 ring-fuchsia-500 ring-offset-1 border-white'
                                              : 'border-slate-300'
                                          }`}
                                          style={{ backgroundColor: sw.hex }}
                                        />
                                      ))}
                                    </div>

                                    <div className="flex items-center gap-2">
                                      <button
                                        type="button"
                                        onClick={() => updateLash({ lowerLashes: !lashCfg.lowerLashes })}
                                        className={`rounded border px-2 py-0.5 text-[10.5px] font-medium cursor-pointer ${
                                          lashCfg.lowerLashes
                                            ? 'border-fuchsia-500 bg-fuchsia-50 text-fuchsia-700'
                                            : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-100'
                                        }`}
                                      >
                                        Lower Lashes {lashCfg.lowerLashes ? 'On' : 'Off'}
                                      </button>
                                      {lashCfg.lowerLashes && (
                                        <div className="flex items-center gap-1.5">
                                          <input
                                            type="range"
                                            aria-label="Lower eyelash length"
                                            min={0.2}
                                            max={1.5}
                                            step={0.05}
                                            value={lashCfg.lowerLength}
                                            onChange={(e) =>
                                              updateLash({ lowerLength: Number(e.target.value) })
                                            }
                                            className="w-20 h-1.5 cursor-pointer accent-fuchsia-600"
                                          />
                                          <span className="font-mono text-[10px] tabular-nums text-slate-700 w-8">
                                            {Math.round(lashCfg.lowerLength * 100)}%
                                          </span>
                                        </div>
                                      )}
                                    </div>
                                  </div>
                                </div>
                              )}
                            </div>
                          );
                        })()}

                        {/* 5) Eyebrow Shape, Style, Sensitivity & Eyelid-Closure Linkage */}
                        {(() => {
                          const browCfg = getEyebrowConfig(landmarks);
                          const updateBrow = (patch: Partial<EyebrowConfig>) => {
                            handleUpdateEyebrowConfig(patch);
                          };
                          const browPresetList: Array<{
                            id: EyebrowStylePreset;
                            label: string;
                            zh: string;
                          }> = [
                            { id: 'original', label: 'Original', zh: '原图' },
                            { id: 'natural', label: 'Natural', zh: '自然' },
                            { id: 'arched', label: 'Arched', zh: '挑峰' },
                            { id: 'straight', label: 'Straight', zh: '一字' },
                            { id: 'thick', label: 'Thick', zh: '浓密' },
                            { id: 'slanted', label: 'Slanted', zh: '剑眉' },
                            { id: 'worried', label: 'Worried', zh: '垂尾' },
                            { id: 'thin', label: 'Thin', zh: '细弯' },
                          ];
                          return (
                            <div className="space-y-3 rounded-lg border border-slate-200 bg-slate-50/60 p-3">
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <div>
                                  <span className="text-xs font-semibold text-slate-800">
                                    Eyebrow Shape, Style &amp; Linkage (眉毛形状样式 · 敏感度与闭合联动)
                                  </span>
                                  <p className="text-[11px] text-slate-500">
                                    Customize eyebrow preset, deformation sensitivity &amp; eyelid-closure follow-down
                                  </p>
                                </div>
                                <div className="flex items-center gap-1.5">
                                  <span className="text-[10.5px] font-medium text-slate-500 capitalize">
                                    {browCfg.style} · {browCfg.overlayMode}
                                  </span>
                                  <button
                                    type="button"
                                    onClick={handleResetEyebrowConfig}
                                    className="rounded border border-slate-200 bg-white px-2 py-0.5 text-[10.5px] font-medium text-slate-600 hover:bg-slate-100 cursor-pointer"
                                  >
                                    Reset Brow
                                  </button>
                                </div>
                              </div>

                              {/* Render Mode & Presets */}
                              <div className="space-y-2">
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                  <span className="text-[11px] font-medium text-slate-700">
                                    Render Mode (渲染模式)
                                  </span>
                                  <div className="inline-flex rounded-md border border-slate-200 bg-white p-0.5 text-[10.5px]">
                                    {(
                                      [
                                        { id: 'warp', label: 'Warp 原图变形' },
                                        { id: 'blend', label: 'Blend 融合塑形' },
                                        { id: 'draw', label: 'Draw 重绘眉形' },
                                      ] as Array<{ id: EyebrowRenderMode; label: string }>
                                    ).map((m) => (
                                      <button
                                        key={m.id}
                                        type="button"
                                        onClick={() => updateBrow({ overlayMode: m.id })}
                                        className={`rounded px-2 py-0.5 font-medium transition-colors cursor-pointer ${
                                          browCfg.overlayMode === m.id
                                            ? 'bg-purple-600 text-white'
                                            : 'text-slate-600 hover:bg-slate-50'
                                        }`}
                                      >
                                        {m.label}
                                      </button>
                                    ))}
                                  </div>
                                </div>

                                <div className="grid grid-cols-4 sm:grid-cols-8 gap-1.5">
                                  {browPresetList.map((preset) => (
                                    <button
                                      key={preset.id}
                                      type="button"
                                      onClick={() => handleApplyEyebrowPreset(preset.id)}
                                      className={`rounded-md border px-1.5 py-1.5 text-[10.5px] font-medium leading-tight transition-colors cursor-pointer ${
                                        browCfg.style === preset.id
                                          ? 'border-purple-600 bg-purple-600 text-white'
                                          : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100'
                                      }`}
                                    >
                                      <span className="block truncate">{preset.zh}</span>
                                      <span className="block truncate text-[9.5px] opacity-75">{preset.label}</span>
                                    </button>
                                  ))}
                                </div>
                              </div>

                              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200/70 pt-2 text-[11px]">
                                <span className="text-slate-500">
                                  Motion sensitivity, blink coupling &amp; forehead wrinkles
                                </span>
                                <button
                                  type="button"
                                  onClick={() => setStudioInspectorTab('performance')}
                                  className="font-semibold text-purple-700 hover:underline whitespace-nowrap cursor-pointer"
                                >
                                  Tune in Performance →
                                </button>
                              </div>

                              {/* 6 Geometry Sliders */}
                              <div className="grid gap-x-4 gap-y-2.5 sm:grid-cols-3">
                                <div>
                                  <div className="flex items-center justify-between text-[11px]">
                                    <label htmlFor="brow-thickness" className="font-medium text-slate-700">
                                      Thickness (粗细)
                                    </label>
                                    <span className="font-mono tabular-nums text-slate-900">
                                      {Math.round(browCfg.thickness * 100)}%
                                    </span>
                                  </div>
                                  <input
                                    id="brow-thickness"
                                    type="range"
                                    min={0.4}
                                    max={2.2}
                                    step={0.05}
                                    value={browCfg.thickness}
                                    onChange={(e) => updateBrow({ thickness: Number(e.target.value) })}
                                    className="mt-1 h-1.5 w-full cursor-pointer accent-purple-600"
                                  />
                                </div>

                                <div>
                                  <div className="flex items-center justify-between text-[11px]">
                                    <label htmlFor="brow-arch" className="font-medium text-slate-700">
                                      Arch Height (眉峰弧度)
                                    </label>
                                    <span className="font-mono tabular-nums text-slate-900">
                                      {browCfg.archHeight > 0 ? '+' : ''}
                                      {Math.round(browCfg.archHeight * 100)}%
                                    </span>
                                  </div>
                                  <input
                                    id="brow-arch"
                                    type="range"
                                    min={-0.6}
                                    max={1.0}
                                    step={0.02}
                                    value={browCfg.archHeight}
                                    onChange={(e) => updateBrow({ archHeight: Number(e.target.value) })}
                                    className="mt-1 h-1.5 w-full cursor-pointer accent-purple-600"
                                  />
                                </div>

                                <div>
                                  <div className="flex items-center justify-between text-[11px]">
                                    <label htmlFor="brow-tail-slope" className="font-medium text-slate-700">
                                      Tail Slope (眉尾斜度)
                                    </label>
                                    <span className="font-mono tabular-nums text-slate-900">
                                      {browCfg.tailSlope > 0 ? '+' : ''}
                                      {Math.round(browCfg.tailSlope * 100)}%
                                    </span>
                                  </div>
                                  <input
                                    id="brow-tail-slope"
                                    type="range"
                                    min={-0.8}
                                    max={0.8}
                                    step={0.02}
                                    value={browCfg.tailSlope}
                                    onChange={(e) => updateBrow({ tailSlope: Number(e.target.value) })}
                                    className="mt-1 h-1.5 w-full cursor-pointer accent-purple-600"
                                  />
                                </div>

                                <div>
                                  <div className="flex items-center justify-between text-[11px]">
                                    <label htmlFor="brow-inner-tilt" className="font-medium text-slate-700">
                                      Inner Tilt (眉头斜度)
                                    </label>
                                    <span className="font-mono tabular-nums text-slate-900">
                                      {browCfg.innerTilt > 0 ? '+' : ''}
                                      {Math.round(browCfg.innerTilt * 100)}%
                                    </span>
                                  </div>
                                  <input
                                    id="brow-inner-tilt"
                                    type="range"
                                    min={-0.6}
                                    max={0.6}
                                    step={0.02}
                                    value={browCfg.innerTilt}
                                    onChange={(e) => updateBrow({ innerTilt: Number(e.target.value) })}
                                    className="mt-1 h-1.5 w-full cursor-pointer accent-purple-600"
                                  />
                                </div>

                                <div>
                                  <div className="flex items-center justify-between text-[11px]">
                                    <label htmlFor="brow-length" className="font-medium text-slate-700">
                                      Length (眉长)
                                    </label>
                                    <span className="font-mono tabular-nums text-slate-900">
                                      {Math.round(browCfg.lengthScale * 100)}%
                                    </span>
                                  </div>
                                  <input
                                    id="brow-length"
                                    type="range"
                                    min={0.7}
                                    max={1.35}
                                    step={0.02}
                                    value={browCfg.lengthScale}
                                    onChange={(e) => updateBrow({ lengthScale: Number(e.target.value) })}
                                    className="mt-1 h-1.5 w-full cursor-pointer accent-purple-600"
                                  />
                                </div>

                                <div>
                                  <div className="flex items-center justify-between text-[11px]">
                                    <label htmlFor="brow-voffset" className="font-medium text-slate-700">
                                      Base Height (基础高低)
                                    </label>
                                    <span className="font-mono tabular-nums text-slate-900">
                                      {browCfg.verticalOffset > 0 ? '+' : ''}
                                      {Math.round(browCfg.verticalOffset * 100)}%
                                    </span>
                                  </div>
                                  <input
                                    id="brow-voffset"
                                    type="range"
                                    min={-0.5}
                                    max={0.5}
                                    step={0.02}
                                    value={browCfg.verticalOffset}
                                    onChange={(e) => updateBrow({ verticalOffset: Number(e.target.value) })}
                                    className="mt-1 h-1.5 w-full cursor-pointer accent-purple-600"
                                  />
                                </div>
                              </div>

                              {/* Color & Opacity row */}
                              <div className="flex flex-wrap items-center justify-between gap-2.5 border-t border-slate-200/70 pt-2">
                                <div className="flex items-center gap-1.5">
                                  <span className="text-[11px] font-medium text-slate-700">Color</span>
                                  <input
                                    type="color"
                                    aria-label="Eyebrow color"
                                    value={browCfg.color}
                                    onChange={(e) => updateBrow({ color: e.target.value })}
                                    className="h-6 w-7 cursor-pointer rounded border border-slate-300 bg-white p-0.5"
                                  />
                                  {[
                                    { hex: '#2a1d1a', label: 'Espresso' },
                                    { hex: '#141418', label: 'Charcoal Black' },
                                    { hex: '#5c3b28', label: 'Chestnut Brown' },
                                    { hex: '#8a6642', label: 'Warm Blonde' },
                                    { hex: '#473642', label: 'Cool Ash' },
                                  ].map((sw) => (
                                    <button
                                      key={sw.hex}
                                      type="button"
                                      title={sw.label}
                                      onClick={() => updateBrow({ color: sw.hex })}
                                      className={`h-4 w-4 rounded-full border cursor-pointer ${
                                        browCfg.color.toLowerCase() === sw.hex
                                          ? 'ring-2 ring-purple-500 ring-offset-1 border-white'
                                          : 'border-slate-300'
                                      }`}
                                      style={{ backgroundColor: sw.hex }}
                                    />
                                  ))}
                                  {browCfg.overlayMode === 'warp' && (
                                    <span className="ml-1 text-[10px] text-slate-400">
                                      (Applies in Blend/Draw mode)
                                    </span>
                                  )}
                                </div>

                                <div className="flex items-center gap-2 min-w-[160px]">
                                  <label htmlFor="brow-opacity" className="text-[11px] font-medium text-slate-700">
                                    Opacity (浓淡)
                                  </label>
                                  <input
                                    id="brow-opacity"
                                    type="range"
                                    min={0.15}
                                    max={1.0}
                                    step={0.02}
                                    value={browCfg.opacity}
                                    onChange={(e) => updateBrow({ opacity: Number(e.target.value) })}
                                    className="w-24 h-1.5 cursor-pointer accent-purple-600"
                                  />
                                  <span className="font-mono text-[10.5px] tabular-nums text-slate-800 w-9 text-right">
                                    {Math.round(browCfg.opacity * 100)}%
                                  </span>
                                </div>
                              </div>
                            </div>
                          );
                        })()}

                        {/* 6) Glasses Frame Anchor & Protection (眼镜框锚定与防形变保护) */}
                        {(() => {
                          const glassesCfg = getGlassesConfig(landmarks);
                          const updateGlasses = (patch: Partial<GlassesFrameConfig>) => {
                            handleUpdateGlassesConfig(patch);
                          };
                          const glassesPresetList: Array<{
                            id: GlassesFrameShapePreset;
                            label: string;
                            zh: string;
                          }> = [
                            { id: 'rectangular', label: 'Rect', zh: '方框' },
                            { id: 'round', label: 'Round', zh: '圆框' },
                            { id: 'oval', label: 'Oval', zh: '椭圆' },
                            { id: 'square', label: 'Square', zh: '方形' },
                            { id: 'cat-eye', label: 'Cat-eye', zh: '猫眼' },
                            { id: 'half-rim', label: 'Half-rim', zh: '半框' },
                          ];
                          return (
                            <div className="mt-3 space-y-3 rounded-lg border border-amber-200/90 bg-amber-50/30 p-3 shadow-xs">
                              {/* Header & Isolation Toggle */}
                              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-amber-200/70 pb-2.5">
                                <div>
                                  <div className="flex items-center gap-2">
                                    <span className="text-xs font-semibold text-slate-800 flex items-center gap-1.5">
                                      <Glasses className="h-3.5 w-3.5 text-amber-600" />
                                      Glasses Frame Anchor &amp; Protection (眼镜框锚定与防形变保护)
                                    </span>
                                    <button
                                      type="button"
                                      onClick={() => updateGlasses({ enabled: !glassesCfg.enabled })}
                                      className={`rounded px-2 py-0.5 text-[10.5px] font-semibold transition-colors cursor-pointer ${
                                        glassesCfg.enabled
                                          ? 'bg-amber-600 text-white shadow-xs'
                                          : 'border border-slate-300 bg-white text-slate-700 hover:bg-slate-100'
                                      }`}
                                    >
                                      {glassesCfg.enabled ? 'Protection Active 开启保护' : 'Disabled 关闭'}
                                    </button>
                                  </div>
                                  <p className="text-[11px] text-slate-500 mt-0.5">
                                    Defines protected glasses frame rim, bridge &amp; temples to ignore eyebrow/eye deformation &amp; prevent warping
                                  </p>
                                </div>
                                <div className="flex items-center gap-1.5">
                                  {/* Visualization Mode: Isolate Glasses & Protection Mask */}
                                  <button
                                    type="button"
                                    onClick={() => {
                                      const next = !isolateGlassesLayer;
                                      setIsolateGlassesLayer(next);
                                      if (next) {
                                        setEditingAnchors(true);
                                        updateGlasses({ enabled: true });
                                      }
                                    }}
                                    className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-[11px] font-semibold transition-all cursor-pointer ${
                                      isolateGlassesLayer
                                        ? 'bg-amber-600 text-white shadow-sm ring-2 ring-amber-400'
                                        : 'border border-amber-300 bg-amber-100/70 text-amber-900 hover:bg-amber-200/80'
                                    }`}
                                    title="Isolate glasses frame layer and preview the deformation freeze protection mask"
                                  >
                                    <Shield className="h-3.5 w-3.5" />
                                    {isolateGlassesLayer ? 'Isolating Frame & Mask (隔离校准中)' : 'Isolate Glasses (仅看镜框与保护区)'}
                                  </button>
                                  <button
                                    type="button"
                                    onClick={handleResetGlassesConfig}
                                    className="rounded border border-slate-200 bg-white px-2 py-1 text-[10.5px] font-medium text-slate-600 hover:bg-slate-100 cursor-pointer"
                                  >
                                    Reset
                                  </button>
                                </div>
                              </div>

                              {glassesCfg.enabled && (
                                <>
                                  {/* Shape Presets & Symmetry Controls */}
                                  <div className="flex flex-wrap items-center justify-between gap-2">
                                    <div className="flex items-center gap-2">
                                      <span className="text-[11px] font-medium text-slate-700">
                                        Frame Preset (预设):
                                      </span>
                                      <div className="flex flex-wrap items-center gap-1">
                                        {glassesPresetList.map((preset) => (
                                          <button
                                            key={preset.id}
                                            type="button"
                                            onClick={() => handleApplyGlassesPreset(preset.id)}
                                            className={`rounded border px-2 py-0.5 text-[10.5px] font-medium transition-colors cursor-pointer ${
                                              glassesCfg.preset === preset.id
                                                ? 'border-amber-600 bg-amber-600 text-white shadow-xs'
                                                : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100'
                                            }`}
                                          >
                                            {preset.zh} {preset.label}
                                          </button>
                                        ))}
                                      </div>
                                    </div>

                                    {/* Symmetry Toggle */}
                                    <label className="flex items-center gap-1.5 cursor-pointer text-[11px] font-medium text-slate-700 bg-white px-2 py-0.5 rounded border border-slate-200 select-none">
                                      <input
                                        type="checkbox"
                                        checked={glassesSymmetric}
                                        onChange={(e) => setGlassesSymmetric(e.target.checked)}
                                        className="h-3.5 w-3.5 rounded border-slate-300 text-amber-600 focus:ring-amber-500 cursor-pointer"
                                      />
                                      <span>Symmetric L/R (左右长宽联动)</span>
                                    </label>
                                  </div>

                                  {/* Primary Dimension Sliders (Width, Height, Protection Radius) */}
                                  <div className="grid gap-x-4 gap-y-2.5 sm:grid-cols-3 bg-white/70 rounded-md p-2.5 border border-amber-200/60">
                                    {/* Lens Width Radius (rx) */}
                                    <div>
                                      <div className="flex items-center justify-between text-[11px]">
                                        <label htmlFor="glasses-width-rx" className="font-medium text-slate-700 flex items-center gap-1">
                                          <span className="inline-block h-2 w-2 rounded-xs bg-sky-500" />
                                          Lens Width 半宽 (rx)
                                        </label>
                                        <span className="font-mono tabular-nums text-slate-900 font-semibold">
                                          {Math.round(glassesCfg.left.rx)}px{' '}
                                          <span className="text-[9.5px] font-normal text-slate-500">
                                            (全宽 {Math.round(glassesCfg.left.rx * 2)})
                                          </span>
                                        </span>
                                      </div>
                                      <input
                                        id="glasses-width-rx"
                                        type="range"
                                        min={20}
                                        max={180}
                                        step={1}
                                        value={glassesCfg.left.rx}
                                        onChange={(e) => {
                                          const nextRx = Number(e.target.value);
                                          if (glassesSymmetric) {
                                            updateGlasses({
                                              left: { ...glassesCfg.left, rx: nextRx },
                                              right: { ...glassesCfg.right, rx: nextRx },
                                            });
                                          } else {
                                            updateGlasses({
                                              left: { ...glassesCfg.left, rx: nextRx },
                                            });
                                          }
                                        }}
                                        className="mt-1 h-1.5 w-full cursor-pointer accent-sky-600"
                                      />
                                    </div>

                                    {/* Lens Height Radius (ry) */}
                                    <div>
                                      <div className="flex items-center justify-between text-[11px]">
                                        <label htmlFor="glasses-height-ry" className="font-medium text-slate-700 flex items-center gap-1">
                                          <span className="inline-block h-2 w-2 rounded-xs bg-emerald-500" />
                                          Lens Height 半高 (ry)
                                        </label>
                                        <span className="font-mono tabular-nums text-slate-900 font-semibold">
                                          {Math.round(glassesCfg.left.ry)}px{' '}
                                          <span className="text-[9.5px] font-normal text-slate-500">
                                            (全高 {Math.round(glassesCfg.left.ry * 2)})
                                          </span>
                                        </span>
                                      </div>
                                      <input
                                        id="glasses-height-ry"
                                        type="range"
                                        min={15}
                                        max={140}
                                        step={1}
                                        value={glassesCfg.left.ry}
                                        onChange={(e) => {
                                          const nextRy = Number(e.target.value);
                                          if (glassesSymmetric) {
                                            updateGlasses({
                                              left: { ...glassesCfg.left, ry: nextRy },
                                              right: { ...glassesCfg.right, ry: nextRy },
                                            });
                                          } else {
                                            updateGlasses({
                                              left: { ...glassesCfg.left, ry: nextRy },
                                            });
                                          }
                                        }}
                                        className="mt-1 h-1.5 w-full cursor-pointer accent-emerald-600"
                                      />
                                    </div>

                                    {/* Protection Rim Radius (rimThickness) */}
                                    <div>
                                      <div className="flex items-center justify-between text-[11px]">
                                        <label htmlFor="glasses-rim" className="font-medium text-slate-700 flex items-center gap-1">
                                          <span className="inline-block h-2 w-2 rounded-xs bg-amber-500" />
                                          Protection Margin 保护半径
                                        </label>
                                        <span className="font-mono tabular-nums text-amber-800 font-bold">
                                          +{Math.round(glassesCfg.rimThickness)}px
                                        </span>
                                      </div>
                                      <input
                                        id="glasses-rim"
                                        type="range"
                                        min={4}
                                        max={44}
                                        step={1}
                                        value={glassesCfg.rimThickness}
                                        onChange={(e) => updateGlasses({ rimThickness: Number(e.target.value) })}
                                        className="mt-1 h-1.5 w-full cursor-pointer accent-amber-600"
                                      />
                                    </div>
                                  </div>

                                  {/* Secondary Frame Structure (Corner radius, Bridge, Temples, Half-Rim) */}
                                  <div className="grid gap-x-4 gap-y-2.5 sm:grid-cols-4 bg-white/50 rounded-md p-2.5 border border-slate-200">
                                    <div>
                                      <div className="flex items-center justify-between text-[11px]">
                                        <label htmlFor="glasses-corner" className="font-medium text-slate-700">
                                          Corner Rounding (圆角曲率)
                                        </label>
                                        <span className="font-mono tabular-nums text-slate-900">
                                          {glassesCfg.left.cornerRadius.toFixed(2)}
                                        </span>
                                      </div>
                                      <input
                                        id="glasses-corner"
                                        type="range"
                                        min={0.15}
                                        max={1.0}
                                        step={0.05}
                                        value={glassesCfg.left.cornerRadius}
                                        onChange={(e) => {
                                          const nextCr = Number(e.target.value);
                                          updateGlasses({
                                            left: { ...glassesCfg.left, cornerRadius: nextCr },
                                            right: { ...glassesCfg.right, cornerRadius: nextCr },
                                          });
                                        }}
                                        className="mt-1 h-1.5 w-full cursor-pointer accent-amber-600"
                                      />
                                    </div>

                                    <div>
                                      <div className="flex items-center justify-between text-[11px]">
                                        <label htmlFor="glasses-bridge" className="font-medium text-slate-700">
                                          Bridge Width (鼻梁条保护跨度)
                                        </label>
                                        <span className="font-mono tabular-nums text-slate-900">
                                          {Math.round(glassesCfg.bridgeWidth)}px
                                        </span>
                                      </div>
                                      <input
                                        id="glasses-bridge"
                                        type="range"
                                        min={0}
                                        max={28}
                                        step={1}
                                        value={glassesCfg.bridgeWidth}
                                        onChange={(e) => updateGlasses({ bridgeWidth: Number(e.target.value) })}
                                        className="mt-1 h-1.5 w-full cursor-pointer accent-amber-600"
                                      />
                                    </div>

                                    <div>
                                      <div className="flex items-center justify-between text-[11px]">
                                        <label htmlFor="glasses-temple" className="font-medium text-slate-700">
                                          Temples (镜腿外延保护)
                                        </label>
                                        <span className="font-mono tabular-nums text-slate-900">
                                          {Math.round(glassesCfg.templeLength)}px
                                        </span>
                                      </div>
                                      <input
                                        id="glasses-temple"
                                        type="range"
                                        min={0}
                                        max={70}
                                        step={2}
                                        value={glassesCfg.templeLength}
                                        onChange={(e) => updateGlasses({ templeLength: Number(e.target.value) })}
                                        className="mt-1 h-1.5 w-full cursor-pointer accent-amber-600"
                                      />
                                    </div>

                                    <div className="flex flex-col justify-center">
                                      <label className="flex items-center gap-1.5 cursor-pointer text-[11px] font-medium text-slate-700 select-none">
                                        <input
                                          type="checkbox"
                                          checked={glassesCfg.halfRimTopOnly}
                                          onChange={(e) => updateGlasses({ halfRimTopOnly: e.target.checked })}
                                          className="h-3.5 w-3.5 rounded border-slate-300 text-amber-600 focus:ring-amber-500 cursor-pointer"
                                        />
                                        <span>Half-Rim Top-Only (仅保护上半框)</span>
                                      </label>
                                      <span className="text-[10px] text-slate-400 mt-0.5">
                                        Protects browline rim only, allows lower lid motion
                                      </span>
                                    </div>
                                  </div>

                                  {/* Asymmetric Individual Lens Fine-Tuning Drawer */}
                                  {!glassesSymmetric && (
                                    <div className="grid gap-3 sm:grid-cols-2 rounded-md border border-amber-200 bg-amber-50/50 p-2.5">
                                      <div className="space-y-1.5">
                                        <span className="text-[11px] font-bold text-amber-900">Left Lens (左侧镜片)</span>
                                        <div className="grid grid-cols-2 gap-2 text-[10.5px]">
                                          <div>
                                            <span className="text-slate-600">Width rx: {glassesCfg.left.rx}px</span>
                                            <input
                                              type="range"
                                              min={20}
                                              max={180}
                                              value={glassesCfg.left.rx}
                                              onChange={(e) =>
                                                updateGlasses({ left: { ...glassesCfg.left, rx: Number(e.target.value) } })
                                              }
                                              className="h-1 w-full accent-sky-600 cursor-pointer"
                                            />
                                          </div>
                                          <div>
                                            <span className="text-slate-600">Height ry: {glassesCfg.left.ry}px</span>
                                            <input
                                              type="range"
                                              min={15}
                                              max={140}
                                              value={glassesCfg.left.ry}
                                              onChange={(e) =>
                                                updateGlasses({ left: { ...glassesCfg.left, ry: Number(e.target.value) } })
                                              }
                                              className="h-1 w-full accent-emerald-600 cursor-pointer"
                                            />
                                          </div>
                                        </div>
                                      </div>

                                      <div className="space-y-1.5">
                                        <span className="text-[11px] font-bold text-amber-900">Right Lens (右侧镜片)</span>
                                        <div className="grid grid-cols-2 gap-2 text-[10.5px]">
                                          <div>
                                            <span className="text-slate-600">Width rx: {glassesCfg.right.rx}px</span>
                                            <input
                                              type="range"
                                              min={20}
                                              max={180}
                                              value={glassesCfg.right.rx}
                                              onChange={(e) =>
                                                updateGlasses({ right: { ...glassesCfg.right, rx: Number(e.target.value) } })
                                              }
                                              className="h-1 w-full accent-sky-600 cursor-pointer"
                                            />
                                          </div>
                                          <div>
                                            <span className="text-slate-600">Height ry: {glassesCfg.right.ry}px</span>
                                            <input
                                              type="range"
                                              min={15}
                                              max={140}
                                              value={glassesCfg.right.ry}
                                              onChange={(e) =>
                                                updateGlasses({ right: { ...glassesCfg.right, ry: Number(e.target.value) } })
                                              }
                                              className="h-1 w-full accent-emerald-600 cursor-pointer"
                                            />
                                          </div>
                                        </div>
                                      </div>
                                    </div>
                                  )}

                                  {/* Quick Actions & Canvas Tooltips */}
                                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-amber-200/60">
                                    <div className="flex items-center gap-2">
                                      <button
                                        type="button"
                                        onClick={() => {
                                          setLandmarks((prev) => {
                                            const next = cloneLandmarks(prev);
                                            next.glassesConfig = deriveDefaultGlassesConfig(next, true);
                                            landmarksRef.current = next;
                                            standbyOcularVersionRef.current += 1;
                                            return next;
                                          });
                                        }}
                                        className="rounded border border-amber-300 bg-amber-100/80 px-2.5 py-1 text-[11px] font-semibold text-amber-900 hover:bg-amber-200 cursor-pointer"
                                      >
                                        Auto-Align to Eyes (自动对齐双眼)
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => {
                                          setIsolateGlassesLayer(true);
                                          setEditingAnchors(true);
                                        }}
                                        className="rounded border border-slate-300 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100 cursor-pointer"
                                      >
                                        Enter Calibration Canvas (进入校准画布)
                                      </button>
                                    </div>
                                    <span className="text-[10.5px] text-amber-800 font-medium">
                                      💡 Canvas handles: Center (move) · W (width rx) · H (height ry) · Rim (protect radius)
                                    </span>
                                  </div>
                                </>
                              )}
                            </div>
                          );
                        })()}
                      </div>
                    );
                  })()}
                </div>

                {/* Group D: Avatar Profiles (avatar.json) */}
                <div className="pt-5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => setShowSavedAnchors((v) => !v)}
                    aria-expanded={showSavedAnchors}
                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-800 hover:text-blue-600 transition-colors cursor-pointer"
                  >
                    <ChevronDown
                      className={`h-3.5 w-3.5 text-slate-500 transition-transform duration-150 ${
                        showSavedAnchors ? 'rotate-180' : ''
                      }`}
                    />
                    <span>Avatar Profiles (avatar.json)</span>
                    <span className="font-normal text-slate-400 tabular-nums">
                      ({savedAnchors.length})
                    </span>
                  </button>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {anchorSaveNotice && (
                      <span className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-700">
                        <Check className="h-3 w-3" />
                        {anchorSaveNotice}
                      </span>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setAvatarProfileModalTab('overview');
                        setShowAvatarProfileModal(true);
                      }}
                      title="Open Avatar Profile Studio (Overview, AI Prompt, Paste & Apply JSON)"
                      className="inline-flex min-h-[34px] items-center gap-1.5 rounded-md border border-indigo-200 bg-indigo-50 px-2.5 py-1 text-[11px] font-medium text-indigo-700 hover:bg-indigo-100 whitespace-nowrap cursor-pointer"
                    >
                      <Sparkles className="h-3 w-3" />
                      <span>Profile &amp; AI Studio</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleExportAnchorJson}
                      title="下载完整 avatar.json"
                      className="inline-flex min-h-[34px] items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-600 hover:bg-slate-50 whitespace-nowrap cursor-pointer"
                    >
                      <FileDown className="h-3 w-3" />
                      Export
                    </button>
                    <button
                      type="button"
                      onClick={() => anchorImportInputRef.current?.click()}
                      title="从文件导入 avatar.json 并应用到当前图片"
                      className="inline-flex min-h-[34px] items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-600 hover:bg-slate-50 whitespace-nowrap cursor-pointer"
                    >
                      <FileUp className="h-3 w-3" />
                      Import
                    </button>
                    <input
                      ref={anchorImportInputRef}
                      type="file"
                      accept="application/json,.json"
                      className="sr-only"
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (file) handleImportAnchorJson(file);
                        e.target.value = '';
                      }}
                    />
                  </div>
                </div>

                <div className="mt-2.5 flex items-center gap-2">
                  <input
                    type="text"
                    value={anchorConfigName}
                    onChange={(e) => setAnchorConfigName(e.target.value)}
                    placeholder={`Profile name (e.g. ${analysis.speciesOrLabel.split(' ')[0]} Avatar)`}
                    className="min-w-0 flex-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      handleSaveAnchorConfig();
                      setShowSavedAnchors(true);
                    }}
                    className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-medium text-white transition-colors hover:bg-slate-800 whitespace-nowrap cursor-pointer"
                  >
                    <Save className="h-3.5 w-3.5" />
                    Save Profile
                  </button>
                </div>

                {showSavedAnchors && (
                  savedAnchors.length > 0 ? (
                    <ul className="mt-2.5 max-h-44 divide-y divide-slate-100 overflow-y-auto rounded-lg border border-slate-200 bg-slate-50/40">
                      {savedAnchors.map((cfg) => {
                        const isDefault = defaultAnchorId === cfg.id;
                        return (
                          <li
                            key={cfg.id}
                            className={`flex items-center justify-between gap-2 px-2.5 py-2 transition-colors ${
                              isDefault ? 'bg-amber-50/50' : 'hover:bg-slate-50'
                            }`}
                          >
                            <div className="flex min-w-0 items-center gap-2">
                              {cfg.thumbnailDataUrl && (
                                <img
                                  src={cfg.thumbnailDataUrl}
                                  alt={cfg.name}
                                  className="h-7 w-7 shrink-0 rounded object-cover ring-1 ring-slate-200"
                                />
                              )}
                              <div className="min-w-0">
                                <div className="flex items-center gap-1.5">
                                  <p className="truncate text-xs font-medium text-slate-800">
                                    {cfg.name}
                                  </p>
                                  {isDefault && (
                                    <span className="shrink-0 text-[10px] font-semibold text-amber-700">
                                      · Default
                                    </span>
                                  )}
                                </div>
                                <p className="truncate text-[11px] text-slate-500">
                                  <span className="capitalize">{cfg.mouthStyle}</span>
                                  {typeof cfg.sensitivity === 'number' && (
                                    <>
                                      <span aria-hidden="true"> · </span>
                                      <span className="tabular-nums" title="Lip Sensitivity (Master / Vertical / Horizontal)">
                                        Lip {cfg.sensitivity.toFixed(2)}x
                                        {(typeof cfg.verticalSensitivity === 'number' || typeof cfg.horizontalSensitivity === 'number')
                                          ? ` (V ${(cfg.verticalSensitivity ?? 1).toFixed(2)}/H ${(cfg.horizontalSensitivity ?? 1).toFixed(2)})`
                                          : ''}
                                      </span>
                                    </>
                                  )}
                                  {typeof cfg.mouthResponse === 'number' && (
                                    <>
                                      <span aria-hidden="true"> · </span>
                                      <span className="tabular-nums" title="Jaw Response Speed">
                                        Resp {cfg.mouthResponse.toFixed(2)}x
                                      </span>
                                    </>
                                  )}
                                  {typeof cfg.mouthDamping === 'number' && (
                                    <>
                                      <span aria-hidden="true"> · </span>
                                      <span className="tabular-nums" title="Anti-Jitter Damping">
                                        Damp {Math.round(cfg.mouthDamping * 100)}%
                                      </span>
                                    </>
                                  )}
                                  {typeof cfg.smoothing === 'number' && (
                                    <>
                                      <span aria-hidden="true"> · </span>
                                      <span className="tabular-nums" title="Mouth Smoothing">
                                        Smooth {Math.round(cfg.smoothing * 100)}%
                                      </span>
                                    </>
                                  )}
                                  {typeof cfg.visualLeadFrames === 'number' && (
                                    <>
                                      <span aria-hidden="true"> · </span>
                                      <span className="tabular-nums" title="Audio Lead (25fps frames)">
                                        Lead {cfg.visualLeadFrames.toFixed(2)}f
                                      </span>
                                    </>
                                  )}
                                  {typeof cfg.teethBalance === 'number' && (
                                    <>
                                      <span aria-hidden="true"> · </span>
                                      <span className="tabular-nums" title="Teeth Size / Balance">
                                        Teeth {cfg.teethBalance.toFixed(2)}x
                                      </span>
                                    </>
                                  )}
                                  {typeof cfg.teethGap === 'number' && (
                                    <>
                                      <span aria-hidden="true"> · </span>
                                      <span className="tabular-nums" title="Teeth Gap / Spacing">
                                        Gap {cfg.teethGap.toFixed(2)}x
                                      </span>
                                    </>
                                  )}
                                  {typeof cfg.avatarScale === 'number' && cfg.avatarScale < 0.99 && (
                                    <>
                                      <span aria-hidden="true"> · </span>
                                      <span className="font-semibold text-indigo-700 tabular-nums" title="Avatar Stature / Dwarf scale">
                                        Dwarf {Math.round(cfg.avatarScale * 100)}%
                                      </span>
                                    </>
                                  )}
                                  <span aria-hidden="true"> · </span>
                                  <span className="tabular-nums">
                                    {new Date(cfg.updatedAt).toLocaleDateString()}
                                  </span>
                                </p>
                              </div>
                            </div>
                            <div className="flex shrink-0 items-center gap-1">
                              <button
                                type="button"
                                onClick={() => handleToggleDefaultAnchor(cfg)}
                                title={
                                  isDefault
                                    ? 'Default anchor profile (click to unset)'
                                    : 'Make default anchor profile on startup'
                                }
                                aria-pressed={isDefault}
                                className={`inline-flex items-center gap-1 rounded-md border px-2 py-1 text-[11px] font-medium transition-colors whitespace-nowrap cursor-pointer ${
                                  isDefault
                                    ? 'border-amber-300 bg-amber-100 text-amber-900 hover:bg-amber-200/70'
                                    : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-100'
                                }`}
                              >
                                <Star
                                  className={`h-3 w-3 ${
                                    isDefault
                                      ? 'fill-amber-500 text-amber-600'
                                      : 'text-slate-400'
                                  }`}
                                />
                                {isDefault ? 'Default' : 'Set Default'}
                              </button>
                              <button
                                type="button"
                                onClick={() => handleApplySavedAnchor(cfg)}
                                className="rounded-md border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100 whitespace-nowrap cursor-pointer"
                              >
                                Apply
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDeleteSavedAnchor(cfg.id)}
                                title="Delete saved anchor config"
                                aria-label={`Delete ${cfg.name}`}
                                className="rounded-md p-1 text-slate-400 transition-colors hover:bg-red-50 hover:text-red-600 cursor-pointer"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </li>
                        );
                      })}
                    </ul>
                  ) : (
                    <p className="mt-2 text-[11px] text-slate-500">
                      Adjust anchors on any portrait and click Save Anchors to reuse them anytime.
                    </p>
                  )
                )}
                </div>
              </div>
            )}

            {/* Dedicated Oral, Per-Tooth & Tongue Debug Workbench */}
            {studioInspectorTab === 'oral' && (
              <Suspense fallback={null}>
                <OralDebugStudio
                  mouthStyle={analysis.mouthStyle}
                  onChangeMouthStyle={handleChangeMouthStyle}
                  teethBalance={teethBalance}
                  onChangeTeethBalance={setTeethBalance}
                  teethGap={teethGap}
                  onChangeTeethGap={setTeethGap}
                  sensitivity={sensitivity}
                  onChangeSensitivity={(val: number) => {
                    setSensitivity(val);
                    setSensitivityInput(val.toFixed(2));
                  }}
                  verticalSensitivity={verticalSensitivity}
                  onChangeVerticalSensitivity={(val: number) => {
                    setVerticalSensitivity(val);
                    setVerticalSensitivityInput(val.toFixed(2));
                  }}
                  horizontalSensitivity={horizontalSensitivity}
                  onChangeHorizontalSensitivity={(val: number) => {
                    setHorizontalSensitivity(val);
                    setHorizontalSensitivityInput(val.toFixed(2));
                  }}
                  mouthResponse={mouthResponse}
                  onChangeMouthResponse={setMouthResponse}
                  mouthDamping={mouthDamping}
                  onChangeMouthDamping={setMouthDamping}
                  smoothing={smoothing}
                  onChangeSmoothing={setSmoothing}
                  dentalConfig={dentalConfig}
                  onChangeDentalConfig={(next: DentalArchConfig) => {
                    dentalConfigRef.current = next;
                    oralDebugVersionRef.current += 1;
                    standbyOcularVersionRef.current += 1;
                    setDentalConfig(next);
                  }}
                  mouthExpressiveConfig={mouthExpressiveConfig}
                  onChangeMouthExpressiveConfig={setMouthExpressiveConfig}
                  oralDebugActive={oralDebugActive}
                  onToggleOralDebugActive={setOralDebugActive}
                  oralDebugAutoCycle={oralDebugAutoCycle}
                  onToggleOralDebugAutoCycle={setOralDebugAutoCycle}
                  oralParams={oralDebugParams}
                  onChangeOralParams={setOralDebugParams}
                  isLive={isLive}
                />
              </Suspense>
            )}

            {/* Voice & Audio Tab: Speech Source, Live Call, Chat, AI Script, Audio File & EQ */}
            {studioInspectorTab === 'voice' && (
              <div className="p-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="text-sm font-semibold text-slate-900">
                      Speech &amp; Audio Input
                    </h2>
                    <p className="text-[11px] text-slate-500">
                      Select how your avatar hears, speaks, or converses in real time
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    {(audioMode === 'tts' || audioMode === 'audiofile') && (
                      <button
                        type="button"
                        onClick={() => setLoopAudio((v) => !v)}
                        aria-pressed={loopAudio}
                        title="Loop AI-generated or uploaded audio"
                        className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                          loopAudio
                            ? 'bg-blue-600 text-white hover:bg-blue-700'
                            : 'border border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                        }`}
                      >
                        <Repeat className="h-3 w-3" />
                        {loopAudio ? 'Loop On' : 'Loop Off'}
                      </button>
                    )}
                  </div>
                </div>

              {/* Audio Mode Segmented Control */}
              <div className="mt-3 flex items-center gap-1 overflow-x-auto no-scrollbar rounded-lg bg-slate-100 p-1 sm:grid sm:grid-cols-5">
                <button
                  type="button"
                  onClick={() => handleModeChange('microphone')}
                  className={`flex min-h-[38px] shrink-0 items-center justify-center gap-1.5 rounded-md px-3 sm:px-2 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                    audioMode === 'microphone'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Mic className="h-3.5 w-3.5 shrink-0" />
                  Live Mic
                </button>
                <button
                  type="button"
                  onClick={() => handleModeChange('livecall')}
                  className={`flex min-h-[38px] shrink-0 items-center justify-center gap-1.5 rounded-md px-3 sm:px-2 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                    audioMode === 'livecall'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <PhoneCall className="h-3.5 w-3.5 shrink-0" />
                  Live Call
                </button>
                <button
                  type="button"
                  onClick={() => handleModeChange('typetotalk')}
                  className={`flex min-h-[38px] shrink-0 items-center justify-center gap-1.5 rounded-md px-3 sm:px-2 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                    audioMode === 'typetotalk'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <MessageSquare className="h-3.5 w-3.5 shrink-0" />
                  Type to Talk
                </button>
                <button
                  type="button"
                  onClick={() => handleModeChange('tts')}
                  className={`flex min-h-[38px] shrink-0 items-center justify-center gap-1.5 rounded-md px-3 sm:px-2 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                    audioMode === 'tts'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Volume2 className="h-3.5 w-3.5 shrink-0" />
                  AI Script
                </button>
                <button
                  type="button"
                  onClick={() => handleModeChange('audiofile')}
                  className={`flex min-h-[38px] shrink-0 items-center justify-center gap-1.5 rounded-md px-3 sm:px-2 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                    audioMode === 'audiofile'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <FileAudio className="h-3.5 w-3.5 shrink-0" />
                  Audio File
                </button>
              </div>

              {/* Mode-Specific Controls */}
              {audioMode === 'microphone' && (
                <div className="mt-4 space-y-3">
                  <p className="text-xs leading-relaxed text-slate-600">
                    Speak into your microphone while live video is running. Your voice frequencies modulate jaw drop and mouth width in real time.
                  </p>
                  <div className="flex items-center gap-2.5">
                    <button
                      type="button"
                      onClick={() =>
                        micActive ? stopMicrophone() : startMicrophone()
                      }
                      className={`inline-flex items-center gap-2 rounded-lg border px-3.5 py-2 text-xs font-medium transition-colors whitespace-nowrap ${
                        micActive
                          ? 'border-emerald-300 bg-emerald-50 text-emerald-800'
                          : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      {micActive ? (
                        <>
                          <Mic className="h-3.5 w-3.5" />
                          Microphone Listening (Click to Mute)
                        </>
                      ) : (
                        <>
                          <MicOff className="h-3.5 w-3.5" />
                          Enable Microphone
                        </>
                      )}
                    </button>
                  </div>
                  {micError && (
                    <p className="text-xs font-medium text-red-600">
                      {micError}
                    </p>
                  )}
                </div>
              )}

              {audioMode === 'livecall' && (
                <div className="mt-4 space-y-3">
                  <p className="text-xs leading-relaxed text-slate-600">
                    Start a real-time voice or video call with your avatar. Turn on the camera so the avatar can see you and the world around you while talking naturally.
                  </p>

                  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                    <div>
                      <label
                        htmlFor="livecall-lang"
                        className="block text-xs font-medium text-slate-700"
                      >
                        Default Language
                      </label>
                      <select
                        id="livecall-lang"
                        disabled={liveCallStatus !== 'idle'}
                        value={defaultLanguage}
                        onChange={(e) =>
                          handleDefaultLanguageChange(e.target.value as DefaultLanguage)
                        }
                        className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs text-slate-900 focus:border-blue-600 focus:outline-none disabled:opacity-60"
                      >
                        {DEFAULT_LANGUAGE_OPTIONS.map((opt) => (
                          <option key={opt.id} value={opt.id}>
                            {opt.label}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label
                        htmlFor="livecall-voice"
                        className="block text-xs font-medium text-slate-700"
                      >
                        Avatar Voice
                      </label>
                      <select
                        id="livecall-voice"
                        disabled={liveCallStatus !== 'idle'}
                        value={ttsVoice}
                        onChange={(e) =>
                          setTtsVoice(e.target.value as VoiceOption)
                        }
                        className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs text-slate-900 focus:border-blue-600 focus:outline-none disabled:opacity-60"
                      >
                        {VOICE_OPTIONS.map((v) => (
                          <option key={v.id} value={v.id}>
                            {v.label}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label
                        htmlFor="livecall-style"
                        className="block text-xs font-medium text-slate-700"
                      >
                        Speaking Style
                      </label>
                      <input
                        id="livecall-style"
                        type="text"
                        disabled={liveCallStatus !== 'idle'}
                        value={ttsStyle}
                        onChange={(e) => setTtsStyle(e.target.value)}
                        className="mt-1 w-full rounded-lg border border-slate-200 px-2.5 py-2 text-xs text-slate-900 focus:border-blue-600 focus:outline-none disabled:opacity-60"
                      />
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {liveCallStatus === 'idle' ? (
                      <button
                        type="button"
                        onClick={startLiveAudioCall}
                        className="inline-flex flex-1 items-center justify-center gap-2 rounded-lg bg-emerald-600 px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-emerald-700 cursor-pointer whitespace-nowrap"
                      >
                        {cameraActive ? (
                          <Video className="h-4 w-4" />
                        ) : (
                          <PhoneCall className="h-4 w-4" />
                        )}
                        {cameraActive ? 'Start Video Call' : 'Start Audio Call'}
                      </button>
                    ) : (
                      <>
                        <button
                          type="button"
                          onClick={stopLiveAudioCall}
                          className="inline-flex flex-1 items-center justify-center gap-2 rounded-lg bg-red-600 px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-red-700 cursor-pointer whitespace-nowrap"
                        >
                          <PhoneOff className="h-4 w-4" />
                          {liveCallStatus === 'connecting'
                            ? 'Cancel Call...'
                            : cameraActive
                              ? 'End Video Call'
                              : 'End Audio Call'}
                        </button>
                        <button
                          type="button"
                          onClick={() => setLiveCallMuted((m) => !m)}
                          className={`inline-flex items-center justify-center gap-1.5 rounded-lg border px-3.5 py-2.5 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                            liveCallMuted
                              ? 'border-amber-300 bg-amber-50 text-amber-800'
                              : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                          }`}
                        >
                          {liveCallMuted ? (
                            <>
                              <MicOff className="h-3.5 w-3.5" />
                              Muted
                            </>
                          ) : (
                            <>
                              <Mic className="h-3.5 w-3.5" />
                              Mic Live
                            </>
                          )}
                        </button>
                      </>
                    )}

                    <button
                      type="button"
                      disabled={liveCallStatus !== 'idle'}
                      onClick={() => setWebSearchEnabled((v) => !v)}
                      title="Allow avatar to look up latest real-world knowledge via Google Search"
                      className={`inline-flex items-center justify-center gap-1.5 rounded-lg border px-3 py-2.5 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap disabled:opacity-60 ${
                        webSearchEnabled
                          ? 'border-sky-300 bg-sky-50 text-sky-800 hover:bg-sky-100'
                          : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                      }`}
                    >
                      <Search className="h-3.5 w-3.5" />
                      {webSearchEnabled ? 'Web Search On' : 'Web Search Off'}
                    </button>

                    <button
                      type="button"
                      onClick={() => void toggleCameraStream()}
                      className={`inline-flex items-center justify-center gap-1.5 rounded-lg border px-3.5 py-2.5 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                        cameraActive
                          ? 'border-blue-300 bg-blue-50 text-blue-800 hover:bg-blue-100'
                          : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      {cameraActive ? (
                        <>
                          <Video className="h-3.5 w-3.5" />
                          Camera On
                        </>
                      ) : (
                        <>
                          <VideoOff className="h-3.5 w-3.5" />
                          Open Camera
                        </>
                      )}
                    </button>
                  </div>

                  {liveCallStatus !== 'idle' && (
                    <div className="flex items-center justify-between gap-3 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2">
                      <span className="text-[11px] font-medium text-slate-700">
                        {liveCallStatus === 'connecting'
                          ? 'Connecting live voice session...'
                          : liveCallMuted
                            ? 'Microphone muted'
                            : 'Mic Input Level'}
                      </span>
                      <div className="h-2 w-28 overflow-hidden rounded-full bg-slate-200">
                        <div
                          ref={liveCallMicMeterBarRef}
                          className={`h-full rounded-full transition-[width] duration-75 ${
                            liveCallMuted ? 'bg-amber-400' : 'bg-emerald-500'
                          }`}
                          style={{ width: '0%' }}
                        />
                      </div>
                    </div>
                  )}

                  {cameraActive && (
                    <div className="relative overflow-hidden rounded-lg border border-slate-200 bg-slate-950">
                      <video
                        ref={cameraVideoRef}
                        autoPlay
                        playsInline
                        muted
                        className={`h-40 w-full object-cover ${
                          cameraFacing === 'user' ? 'scale-x-[-1]' : ''
                        }`}
                      />
                      <div className="pointer-events-none absolute inset-x-0 top-0 flex items-center justify-between bg-gradient-to-b from-black/60 to-transparent px-2.5 py-2">
                        <span className="inline-flex items-center gap-1.5 rounded bg-black/55 px-2 py-0.5 text-[11px] font-medium text-white backdrop-blur-xs">
                          <span
                            className={`h-2 w-2 rounded-full ${
                              liveCallStatus === 'connected'
                                ? 'bg-emerald-400'
                                : 'bg-sky-400'
                            }`}
                          />
                          {liveCallStatus === 'connected'
                            ? 'Avatar Seeing Live Camera (1 FPS)'
                            : 'Camera Ready for Video Call'}
                        </span>
                        <div className="pointer-events-auto flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => void flipCameraFacing()}
                            title="Switch front/rear camera"
                            className="inline-flex items-center gap-1 rounded bg-black/55 px-2 py-1 text-[11px] font-medium text-white transition-colors hover:bg-black/75 cursor-pointer"
                          >
                            <RefreshCw className="h-3 w-3" />
                            Flip
                          </button>
                          <button
                            type="button"
                            onClick={stopCameraStream}
                            title="Turn off camera"
                            className="inline-flex items-center gap-1 rounded bg-black/55 px-2 py-1 text-[11px] font-medium text-white transition-colors hover:bg-red-600/80 cursor-pointer"
                          >
                            <VideoOff className="h-3 w-3" />
                            Off
                          </button>
                        </div>
                      </div>
                    </div>
                  )}

                  {cameraError && (
                    <p className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-700">
                      {cameraError}
                    </p>
                  )}

                  {liveCallStatus === 'connected' && (
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        handleSendLiveCallText();
                      }}
                      className="flex items-center gap-2"
                    >
                      <input
                        type="text"
                        value={liveCallTextInput}
                        onChange={(e) => setLiveCallTextInput(e.target.value)}
                        placeholder="Type a message to the avatar during this call..."
                        className="min-w-0 flex-1 rounded-lg border border-slate-200 px-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none"
                      />
                      <button
                        type="submit"
                        disabled={!liveCallTextInput.trim()}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-2 text-xs font-medium text-white transition-colors hover:bg-slate-800 disabled:opacity-45 cursor-pointer whitespace-nowrap"
                      >
                        <Send className="h-3.5 w-3.5" />
                        Send
                      </button>
                    </form>
                  )}

                  {liveCallError && (
                    <p
                      className={`rounded-lg px-3 py-2 text-xs leading-relaxed font-medium ${
                        liveCallError.includes('quota')
                          ? 'border border-amber-200 bg-amber-50 text-amber-900'
                          : 'border border-red-200 bg-red-50 text-red-700'
                      }`}
                    >
                      {liveCallError}
                    </p>
                  )}

                  {liveCallSearchingQuery && (
                    <div className="inline-flex items-center gap-2 rounded-lg border border-sky-200 bg-sky-50 px-3 py-1.5 text-xs font-medium text-sky-800">
                      <Search className="h-3.5 w-3.5" />
                      Searching Google for latest info: {liveCallSearchingQuery}
                    </div>
                  )}

                  {avatarSentences.length > 0 && (
                    <div className="border-t border-slate-100 pt-3">
                      <div className="mb-2 text-xs font-semibold text-slate-700">
                        Live Avatar Transcript
                      </div>
                      <div className="max-h-36 space-y-1.5 overflow-y-auto pr-1">
                        {avatarSentences.map((sentence, idx) => (
                          <p
                            key={`${idx}-${sentence.slice(0, 12)}`}
                            className="rounded-md bg-slate-50 px-2.5 py-1.5 text-xs leading-relaxed text-slate-800"
                          >
                            {sentence}
                          </p>
                        ))}
                      </div>
                    </div>
                  )}

                  {liveCallSources.length > 0 && (
                    <div className="border-t border-slate-100 pt-3">
                      <div className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold text-sky-800">
                        <Globe className="h-3.5 w-3.5" />
                        Web Search Sources
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {liveCallSources.map((src) => (
                          <a
                            key={src.uri}
                            href={src.uri}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex max-w-[230px] items-center gap-1 truncate rounded-md border border-sky-200 bg-sky-50/40 px-2 py-1 text-[11px] font-medium text-sky-700 transition-colors hover:bg-sky-50 hover:text-sky-900"
                          >
                            <ExternalLink className="h-2.5 w-2.5 shrink-0" />
                            <span className="truncate">{src.title}</span>
                          </a>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {audioMode === 'typetotalk' && (
                <div className="mt-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-xs leading-relaxed text-slate-600">
                      Type a message and{' '}
                      <span className="font-medium text-slate-800">
                        {analysis.speciesOrLabel || 'the avatar'}
                      </span>{' '}
                      will reply out loud with lip-sync, eye gaze, and facial expressions.
                    </p>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setWebSearchEnabled((v) => !v)}
                        title="Let avatar look up real-time news, facts, and latest knowledge via Google Search"
                        className={`inline-flex items-center gap-1 rounded-md border px-2 py-1 text-[11px] font-medium transition-colors cursor-pointer ${
                          webSearchEnabled
                            ? 'border-sky-300 bg-sky-50 text-sky-800 hover:bg-sky-100'
                            : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                        }`}
                      >
                        <Search className="h-3 w-3" />
                        {webSearchEnabled ? 'Search On' : 'Search Off'}
                      </button>
                      <button
                        type="button"
                        onClick={() => void toggleCameraStream()}
                        className={`inline-flex items-center gap-1 rounded-md border px-2 py-1 text-[11px] font-medium transition-colors cursor-pointer ${
                          cameraActive
                            ? 'border-blue-300 bg-blue-50 text-blue-800 hover:bg-blue-100'
                            : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                        }`}
                      >
                        {cameraActive ? (
                          <>
                            <Video className="h-3 w-3" />
                            Camera On
                          </>
                        ) : (
                          <>
                            <VideoOff className="h-3 w-3" />
                            Camera
                          </>
                        )}
                      </button>
                      <div className="inline-flex rounded-md border border-slate-200 bg-slate-50 p-0.5 text-[11px]">
                        <button
                          type="button"
                          onClick={() => setChatVoiceMode('auto')}
                          className={`rounded px-2 py-1 font-medium transition-colors ${
                            chatVoiceMode === 'auto'
                              ? 'bg-white text-slate-900 shadow-2xs'
                              : 'text-slate-600 hover:text-slate-900'
                          }`}
                        >
                          Gemini Voice
                        </button>
                        <button
                          type="button"
                          onClick={() => setChatVoiceMode('browser')}
                          className={`rounded px-2 py-1 font-medium transition-colors ${
                            chatVoiceMode === 'browser'
                              ? 'bg-white text-slate-900 shadow-2xs'
                              : 'text-slate-600 hover:text-slate-900'
                          }`}
                        >
                          Browser Voice
                        </button>
                      </div>
                      {chatMessages.length > 0 && (
                        <button
                          type="button"
                          onClick={() => {
                            stopGeneratedAudioPlayback();
                            setChatMessages([]);
                            setChatError(null);
                          }}
                          title="Clear conversation"
                          className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-600 transition-colors hover:bg-slate-50 hover:text-slate-900"
                        >
                          <Trash2 className="h-3 w-3" />
                          Clear
                        </button>
                      )}
                    </div>
                  </div>

                  {cameraActive && (
                    <div className="relative overflow-hidden rounded-lg border border-slate-200 bg-slate-950">
                      <video
                        ref={cameraVideoRef}
                        autoPlay
                        playsInline
                        muted
                        className={`h-36 w-full object-cover ${
                          cameraFacing === 'user' ? 'scale-x-[-1]' : ''
                        }`}
                      />
                      <div className="pointer-events-none absolute inset-x-0 top-0 flex items-center justify-between bg-gradient-to-b from-black/60 to-transparent px-2.5 py-2">
                        <span className="inline-flex items-center gap-1.5 rounded bg-black/55 px-2 py-0.5 text-[11px] font-medium text-white">
                          <span className="h-2 w-2 rounded-full bg-emerald-400" />
                          Camera Snapshot Attached on Send
                        </span>
                        <div className="pointer-events-auto flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => void flipCameraFacing()}
                            title="Switch front/rear camera"
                            className="inline-flex items-center gap-1 rounded bg-black/55 px-2 py-1 text-[11px] font-medium text-white transition-colors hover:bg-black/75 cursor-pointer"
                          >
                            <RefreshCw className="h-3 w-3" />
                            Flip
                          </button>
                          <button
                            type="button"
                            onClick={stopCameraStream}
                            title="Turn off camera"
                            className="inline-flex items-center gap-1 rounded bg-black/55 px-2 py-1 text-[11px] font-medium text-white transition-colors hover:bg-red-600/80 cursor-pointer"
                          >
                            <VideoOff className="h-3 w-3" />
                            Off
                          </button>
                        </div>
                      </div>
                    </div>
                  )}

                  {cameraError && (
                    <p className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-700">
                      {cameraError}
                    </p>
                  )}

                  {/* Voice & Language quick selectors */}
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    <div>
                      <label
                        htmlFor="chat-voice"
                        className="block text-xs font-medium text-slate-700"
                      >
                        Avatar Voice
                      </label>
                      <select
                        id="chat-voice"
                        value={ttsVoice}
                        onChange={(e) => setTtsVoice(e.target.value as VoiceOption)}
                        className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
                      >
                        {VOICE_OPTIONS.map((v) => (
                          <option key={v.id} value={v.id}>
                            {v.label}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label
                        htmlFor="chat-style"
                        className="block text-xs font-medium text-slate-700"
                      >
                        Personality / Style
                      </label>
                      <input
                        id="chat-style"
                        type="text"
                        value={ttsStyle}
                        onChange={(e) => setTtsStyle(e.target.value)}
                        placeholder="Friendly, witty, curious..."
                        className="mt-1 w-full rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
                      />
                    </div>
                  </div>

                  {/* Conversation History */}
                  <div
                    ref={chatScrollRef}
                    className="max-h-52 min-h-[120px] space-y-2 overflow-y-auto rounded-lg border border-slate-200 bg-slate-50/70 p-3"
                  >
                    {chatMessages.length === 0 ? (
                      <div className="flex flex-col items-start gap-2">
                        <p className="text-xs text-slate-500">
                          Start a conversation below or try a quick prompt:
                        </p>
                        <div className="flex flex-wrap gap-1.5">
                          {(cameraActive
                            ? [
                                'What do you see in front of the camera right now?',
                                '看看我摄像头画面里有什么？',
                                'How is the lighting and background around me?',
                              ]
                            : webSearchEnabled
                              ? [
                                  'Hi! Introduce yourself.',
                                  "What's the latest AI and tech news today?",
                                  '今天有哪些最新热点新闻？',
                                  'What is the weather in Tokyo right now?',
                                ]
                              : [
                                  'Hi! Introduce yourself.',
                                  'What are you thinking about right now?',
                                  'Tell me something surprising!',
                                  '你好！介绍一下你自己吧。',
                                ]
                          ).map((prompt) => (
                            <button
                              key={prompt}
                              type="button"
                              onClick={() => handleSendChatMessage(prompt)}
                              disabled={isChatThinking}
                              className="rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 transition-colors hover:border-blue-300 hover:bg-blue-50/60 hover:text-blue-700 disabled:opacity-50"
                            >
                              {prompt}
                            </button>
                          ))}
                        </div>
                      </div>
                    ) : (
                      chatMessages.map((msg) => (
                        <div
                          key={msg.id}
                          className={`flex ${
                            msg.role === 'user' ? 'justify-end' : 'justify-start'
                          }`}
                        >
                          <div
                            className={`max-w-[85%] rounded-lg px-3 py-2 text-xs leading-relaxed ${
                              msg.role === 'user'
                                ? 'bg-slate-900 text-white'
                                : 'border border-slate-200 bg-white text-slate-800 shadow-2xs'
                            }`}
                          >
                            <div className="mb-0.5 flex items-center justify-between gap-2 text-[11px] font-medium opacity-75">
                              <span>
                                {msg.role === 'user'
                                  ? 'You'
                                  : analysis.speciesOrLabel || 'Avatar'}
                              </span>
                              {msg.role === 'avatar' && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    stopGeneratedAudioPlayback();
                                    void speakTextWithAvatar(msg.text, {
                                      browserOnly: chatVoiceMode === 'browser',
                                      label: 'Type-to-Talk Reply',
                                      onNotice: setChatError,
                                    }).catch((err: unknown) => {
                                      setChatError(
                                        err instanceof Error
                                          ? err.message
                                          : 'Could not replay avatar reply.'
                                      );
                                    });
                                  }}
                                  title="Replay spoken reply"
                                  className="inline-flex items-center gap-0.5 text-[10px] text-blue-600 hover:text-blue-700"
                                >
                                  <Volume2 className="h-3 w-3" />
                                  Replay
                                </button>
                              )}
                            </div>
                            <p>{msg.text}</p>
                            {msg.role === 'avatar' &&
                              msg.sources &&
                              msg.sources.length > 0 && (
                                <div className="mt-2 border-t border-slate-100 pt-1.5">
                                  <div className="mb-1 flex items-center gap-1 text-[11px] font-medium text-sky-700">
                                    <Globe className="h-2.5 w-2.5" />
                                    Sources
                                  </div>
                                  <div className="flex flex-wrap gap-1">
                                    {msg.sources.map((src) => (
                                      <a
                                        key={src.uri}
                                        href={src.uri}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className="inline-flex max-w-[200px] items-center gap-1 truncate rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 text-[10px] font-medium text-sky-700 transition-colors hover:border-sky-300 hover:bg-sky-50"
                                      >
                                        <ExternalLink className="h-2.5 w-2.5 shrink-0" />
                                        <span className="truncate">{src.title}</span>
                                      </a>
                                    ))}
                                  </div>
                                </div>
                              )}
                          </div>
                        </div>
                      ))
                    )}
                    {isChatThinking && (
                      <div className="flex justify-start">
                        <div className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-500 shadow-2xs">
                          <RefreshCw className="h-3 w-3 animate-spin text-blue-600" />
                          {webSearchEnabled
                            ? 'Searching web & thinking...'
                            : 'Thinking of a reply...'}
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Message Composer */}
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      void handleSendChatMessage();
                    }}
                    className="flex items-center gap-2"
                  >
                    <input
                      type="text"
                      value={chatInput}
                      onChange={(e) => setChatInput(e.target.value)}
                      placeholder="Type what you want to say to the avatar..."
                      className="min-w-0 flex-1 rounded-lg border border-slate-200 px-3 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none"
                    />
                    <button
                      type="submit"
                      disabled={isChatThinking || !chatInput.trim()}
                      className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-slate-900 px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-slate-800 disabled:opacity-50 cursor-pointer whitespace-nowrap"
                    >
                      <Send className="h-4 w-4" />
                      {isChatThinking ? 'Thinking...' : 'Send'}
                    </button>
                    {isPlayingGeneratedAudio && (
                      <button
                        type="button"
                        onClick={stopGeneratedAudioPlayback}
                        className="inline-flex items-center justify-center gap-1 rounded-lg border border-red-200 bg-red-50 px-3 py-2.5 text-xs font-medium text-red-700 transition-colors hover:bg-red-100 whitespace-nowrap"
                      >
                        <Square className="h-3 w-3 fill-current" />
                        Stop
                      </button>
                    )}
                  </form>

                  {chatError && (
                    <p
                      className={`rounded-lg px-3 py-2 text-xs leading-relaxed font-medium ${
                        chatError.includes('quota')
                          ? 'border border-amber-200 bg-amber-50 text-amber-900'
                          : 'border border-red-200 bg-red-50 text-red-700'
                      }`}
                    >
                      {chatError}
                    </p>
                  )}
                </div>
              )}

              {audioMode === 'tts' && (
                <div className="mt-4 space-y-3">
                  <div>
                    <div className="flex flex-wrap items-center justify-between gap-1.5">
                      <label
                        htmlFor="tts-script"
                        className="block text-xs font-medium text-slate-700"
                      >
                        Script to Speak
                      </label>
                      <div className="flex flex-wrap items-center gap-1">
                        {(['妈妈', '啊哦', '衣服', '我不怕'] as const).map((phrase) => (
                          <button
                            key={phrase}
                            type="button"
                            onClick={() => setTtsText(phrase)}
                            className="rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 text-[10px] font-medium text-slate-700 transition-colors hover:bg-slate-100 cursor-pointer"
                            title={`Test viseme & transitions: ${phrase}`}
                          >
                            {phrase}
                          </button>
                        ))}
                        <button
                          type="button"
                          onClick={injectHesitationScript}
                          className="inline-flex items-center gap-1 rounded-md border border-amber-300 bg-amber-50 px-2 py-0.5 text-[11px] font-medium text-amber-900 transition-colors hover:bg-amber-100 cursor-pointer shadow-2xs"
                          title="Inject pauses, hesitations, and vocal tone changes characteristic of convincing lying or guarded speech"
                        >
                          <Sparkles className="h-3 w-3 text-amber-600" />
                          Inject Hesitations (撒谎/迟疑停顿)
                        </button>
                      </div>
                    </div>
                    <textarea
                      id="tts-script"
                      rows={3}
                      value={ttsText}
                      onChange={(e) => setTtsText(e.target.value)}
                      placeholder="Type what you want your avatar to say..."
                      className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
                    />
                  </div>

                  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                    <div>
                      <label
                        htmlFor="tts-voice"
                        className="block text-xs font-medium text-slate-700"
                      >
                        Voice Persona
                      </label>
                      <select
                        id="tts-voice"
                        value={ttsVoice}
                        onChange={(e) =>
                          setTtsVoice(e.target.value as VoiceOption)
                        }
                        className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
                      >
                        {VOICE_OPTIONS.map((v) => (
                          <option key={v.id} value={v.id}>
                            {v.label}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <div className="flex items-center justify-between">
                        <label
                          htmlFor="tts-style"
                          className="block text-xs font-medium text-slate-700"
                        >
                          Delivery Style
                        </label>
                        <span className="text-[10px] text-slate-400">Tone &amp; Inflection</span>
                      </div>
                      <input
                        id="tts-style"
                        type="text"
                        value={ttsStyle}
                        onChange={(e) => setTtsStyle(e.target.value)}
                        className="mt-1 w-full rounded-lg border border-slate-200 px-2.5 py-2 text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
                      />
                      <div className="mt-1.5 flex flex-wrap gap-1">
                        <button
                          type="button"
                          onClick={() =>
                            setTtsStyle(
                              'Hesitant, guarded, nervous deception with subtle pauses and vocal pitch strain'
                            )
                          }
                          className="rounded border border-amber-200 bg-amber-50/80 px-1.5 py-0.5 text-[10px] font-medium text-amber-800 hover:bg-amber-100 cursor-pointer"
                        >
                          Hesitant / Deceptive (撒谎迟疑)
                        </button>
                        <button
                          type="button"
                          onClick={() => setTtsStyle('Friendly, articulate, conversational')}
                          className="rounded border border-slate-200 bg-white px-1.5 py-0.5 text-[10px] text-slate-600 hover:bg-slate-100 cursor-pointer"
                        >
                          Friendly
                        </button>
                        <button
                          type="button"
                          onClick={() => setTtsStyle('Confident, steady, authoritative')}
                          className="rounded border border-slate-200 bg-white px-1.5 py-0.5 text-[10px] text-slate-600 hover:bg-slate-100 cursor-pointer"
                        >
                          Confident
                        </button>
                      </div>
                    </div>
                  </div>

                  {browserVoices.length > 0 && (
                    <div className="space-y-2.5">
                      <div>
                        <label
                          htmlFor="browser-voice-select"
                          className="block text-xs font-medium text-slate-700"
                        >
                          Browser Voice (Local TTS)
                        </label>
                        <select
                          id="browser-voice-select"
                          value={selectedBrowserVoiceUri}
                          onChange={(e) => setSelectedBrowserVoiceUri(e.target.value)}
                          className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
                        >
                          {browserVoices.map((bv) => (
                            <option key={bv.voiceURI} value={bv.voiceURI}>
                              {bv.name} ({bv.lang})
                            </option>
                          ))}
                        </select>
                      </div>

                      <div className="grid grid-cols-1 gap-4 pt-1 sm:grid-cols-2">
                        <div>
                          <div className="flex items-center justify-between text-xs">
                            <label htmlFor="browser-pitch" className="font-medium text-slate-700">
                              Local Pitch
                            </label>
                            <span className="font-mono tabular-nums text-slate-900">
                              {browserPitch.toFixed(1)}x
                            </span>
                          </div>
                          <input
                            id="browser-pitch"
                            type="range"
                            min={0.5}
                            max={2.0}
                            step={0.1}
                            value={browserPitch}
                            onChange={(e) => setBrowserPitch(Number(e.target.value))}
                            className="mt-2 h-1.5 w-full cursor-pointer"
                          />
                        </div>

                        <div>
                          <div className="flex items-center justify-between text-xs">
                            <label htmlFor="browser-rate" className="font-medium text-slate-700">
                              Local Speed
                            </label>
                            <span className="font-mono tabular-nums text-slate-900">
                              {browserRate.toFixed(2)}x
                            </span>
                          </div>
                          <input
                            id="browser-rate"
                            type="range"
                            min={0.25}
                            max={2.0}
                            step={0.05}
                            value={browserRate}
                            onChange={(e) => setBrowserRate(Number(e.target.value))}
                            className="mt-2 h-1.5 w-full cursor-pointer"
                          />
                        </div>
                      </div>
                    </div>
                  )}

                  <div className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50/70 px-2.5 py-1.5 text-xs">
                    <span className="font-medium text-slate-600">Playback Speed (慢放验收)</span>
                    <div className="flex items-center gap-1">
                      {([1.0, 0.5, 0.25] as const).map((spd) => (
                        <button
                          key={spd}
                          type="button"
                          onClick={() => handleSelectPlaybackSpeed(spd)}
                          className={`rounded px-2 py-0.5 text-[11px] font-medium transition-colors cursor-pointer ${
                            speechPlaybackSpeed === spd
                              ? 'bg-slate-900 text-white'
                              : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-100'
                          }`}
                        >
                          {spd === 0.25 ? '0.25x' : `${spd.toFixed(spd === 1 ? 0 : 1)}x`}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="flex flex-col gap-2 sm:flex-row">
                    <button
                      type="button"
                      onClick={handleSpeakTts}
                      disabled={isGeneratingTts || !ttsText.trim()}
                      className="inline-flex flex-1 items-center justify-center gap-2 rounded-lg bg-slate-900 px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-slate-800 disabled:opacity-50 whitespace-nowrap"
                    >
                      <AudioLines className="h-4 w-4" />
                      {isGeneratingTts
                        ? 'Synthesizing Voice...'
                        : 'Speak & Lip-Sync'}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setTtsError(null);
                        const ok = speakWithBrowserFallback(ttsText);
                        if (!ok) {
                          setTtsError(
                            'Browser speech synthesis is unavailable in this browser.'
                          );
                        }
                      }}
                      disabled={!ttsText.trim()}
                      className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap"
                    >
                      <Volume2 className="h-3.5 w-3.5" />
                      Browser Voice
                    </button>
                    {isPlayingGeneratedAudio && (
                      <button
                        type="button"
                        onClick={stopGeneratedAudioPlayback}
                        className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-red-200 bg-red-50 px-3 py-2.5 text-xs font-medium text-red-700 transition-colors hover:bg-red-100 whitespace-nowrap"
                      >
                        <Square className="h-3 w-3 fill-current" />
                        Stop
                      </button>
                    )}
                  </div>

                  {ttsError && (
                    <p
                      className={`rounded-lg px-3 py-2 text-xs leading-relaxed font-medium ${
                        ttsError.includes('quota')
                          ? 'border border-amber-200 bg-amber-50 text-amber-900'
                          : 'border border-red-200 bg-red-50 text-red-700'
                      }`}
                    >
                      {ttsError}
                    </p>
                  )}
                </div>
              )}

              {audioMode === 'audiofile' && (
                <div className="mt-4 space-y-3">
                  <label className="flex cursor-pointer items-center justify-between gap-3 rounded-lg border border-dashed border-slate-300 bg-slate-50 px-3.5 py-3 hover:border-slate-400">
                    <input
                      type="file"
                      accept="audio/*"
                      className="sr-only"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f) handleAudioFileUpload(f);
                        e.target.value = '';
                      }}
                    />
                    <div className="flex items-center gap-2.5 min-w-0">
                      <Upload className="h-4 w-4 shrink-0 text-slate-600" />
                      <span className="truncate text-xs font-medium text-slate-700">
                        {audioFileName || 'Choose WAV, MP3, or M4A audio file'}
                      </span>
                    </div>
                    <span className="text-xs font-medium text-blue-600 whitespace-nowrap">
                      Select
                    </span>
                  </label>

                  {audioFileUrl && (
                    <div className="space-y-2.5">
                      <div className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50/70 px-2.5 py-1.5 text-xs">
                        <span className="font-medium text-slate-600">Playback Speed (慢放验收)</span>
                        <div className="flex items-center gap-1">
                          {([1.0, 0.5, 0.25] as const).map((spd) => (
                            <button
                              key={spd}
                              type="button"
                              onClick={() => handleSelectPlaybackSpeed(spd)}
                              className={`rounded px-2 py-0.5 text-[11px] font-medium transition-colors cursor-pointer ${
                                speechPlaybackSpeed === spd
                                  ? 'bg-slate-900 text-white'
                                  : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-100'
                              }`}
                            >
                              {spd === 0.25 ? '0.25x' : `${spd.toFixed(spd === 1 ? 0 : 1)}x`}
                            </button>
                          ))}
                        </div>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={handlePlayUploadedAudio}
                          className="inline-flex flex-1 items-center justify-center gap-2 rounded-lg bg-slate-900 px-4 py-2 text-xs font-medium text-white hover:bg-slate-800 whitespace-nowrap"
                        >
                          <Play className="h-3.5 w-3.5" />
                          Replay Audio with Lip Sync
                        </button>
                        {isPlayingGeneratedAudio && (
                          <button
                            type="button"
                            onClick={stopGeneratedAudioPlayback}
                            className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-700 transition-colors hover:bg-red-100 whitespace-nowrap"
                          >
                            <Square className="h-3 w-3 fill-current" />
                            Stop
                          </button>
                        )}
                      </div>

                      <div className="border-t border-slate-100 pt-3 text-xs">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="flex items-center gap-1.5 font-medium text-slate-700">
                            <Captions className="h-3.5 w-3.5 text-blue-600" />
                            {isTranscribingSubtitles
                              ? 'Generating AI timed subtitles...'
                              : uploadedSubtitleSchedule &&
                                  uploadedSubtitleSchedule.cues.length > 0
                                ? `Auto Subtitles Ready (${uploadedSubtitleSchedule.cues.length} cues)`
                                : 'Auto Subtitles'}
                          </span>
                          <div className="flex items-center gap-1.5">
                            {uploadedSubtitleSchedule &&
                              uploadedSubtitleSchedule.cues.length > 0 && (
                                <button
                                  type="button"
                                  onClick={handleDownloadUploadedSrt}
                                  className="inline-flex items-center gap-1 rounded border border-slate-200 bg-white px-2 py-0.5 text-[11px] font-medium text-slate-700 hover:bg-slate-100"
                                >
                                  <Download className="h-3 w-3" />
                                  .SRT
                                </button>
                              )}
                            {latestAudioSourceRef.current && !isTranscribingSubtitles && (
                              <button
                                type="button"
                                onClick={() => {
                                  const src = latestAudioSourceRef.current;
                                  if (!src) return;
                                  const dur =
                                    uploadedSubtitleSchedule?.durationSec ||
                                    playbackTimelineRef.current?.timeline.duration ||
                                    5;
                                  const cacheKey = `${audioFileName || src.label}|regen-${Date.now()}`;
                                  void transcribeAudioForSubtitles(
                                    src.base64,
                                    src.mimeType,
                                    dur,
                                    cacheKey,
                                    playbackTimelineRef.current?.timeline
                                  );
                                }}
                                className="inline-flex items-center gap-1 rounded border border-slate-200 bg-white px-2 py-0.5 text-[11px] font-medium text-slate-700 hover:bg-slate-100"
                              >
                                <RefreshCw className="h-3 w-3" />
                                Regenerate
                              </button>
                            )}
                          </div>
                        </div>
                        {subtitleGenError && (
                          <p className="mt-1.5 text-[11px] text-amber-700">
                            {subtitleGenError}
                          </p>
                        )}
                        <textarea
                          rows={2}
                          value={uploadedSubtitleSchedule?.sourceText || ''}
                          onChange={(e) =>
                            handleApplyEditedUploadedSubtitles(e.target.value)
                          }
                          placeholder={
                            isTranscribingSubtitles
                              ? 'Transcribing speech into timed captions...'
                              : 'Auto-transcribed captions appear here (or type/paste custom subtitles)...'
                          }
                          className="mt-2 w-full rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] text-slate-800 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none"
                        />
                      </div>
                    </div>
                  )}
                </div>
              )}
              {/* Collapsible Voice Timbre & EQ Studio */}
              {audioMode !== 'microphone' && (
                <div className="mt-4 border-t border-slate-100 pt-3.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => setShowVoiceTimbre((v) => !v)}
                      aria-expanded={showVoiceTimbre}
                      className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-800 hover:text-blue-600 transition-colors cursor-pointer"
                    >
                      <ChevronDown
                        className={`h-3.5 w-3.5 text-slate-500 transition-transform duration-150 ${
                          showVoiceTimbre ? 'rotate-180' : ''
                        }`}
                      />
                      <span>Voice Timbre &amp; EQ</span>
                      <span className="font-normal text-slate-500">
                        ·{' '}
                        {VOICE_TIMBRE_PRESETS.find((p) => p.id === voiceTimbre.preset)
                          ?.shortLabel ?? 'Custom'}
                      </span>
                    </button>
                    {!isNeutralTimbre(voiceTimbre) && (
                      <button
                        type="button"
                        onClick={() => setVoiceTimbre(DEFAULT_VOICE_TIMBRE)}
                        className="rounded-md border border-slate-200 bg-white px-2 py-0.5 text-[11px] font-medium text-slate-600 transition-colors hover:bg-slate-100 cursor-pointer"
                      >
                        Reset
                      </button>
                    )}
                  </div>

                  {showVoiceTimbre && (
                    <div className="mt-3 space-y-3">
                      <div className="flex flex-wrap gap-1.5">
                        {VOICE_TIMBRE_PRESETS.map((preset: VoiceTimbrePreset) => {
                          const active = voiceTimbre.preset === preset.id;
                          return (
                            <button
                              key={preset.id}
                              type="button"
                              onClick={() =>
                                setVoiceTimbre({
                                  preset: preset.id,
                                  ...preset.settings,
                                })
                              }
                              title={preset.label}
                              className={`rounded-md px-2.5 py-1 text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
                                active
                                  ? 'bg-blue-600 text-white shadow-2xs'
                                  : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-100'
                              }`}
                            >
                              {preset.label}
                            </button>
                          );
                        })}
                      </div>

                      <div className="grid grid-cols-2 gap-x-4 gap-y-3 sm:grid-cols-3">
                        <div>
                          <div className="flex items-center justify-between text-[11px]">
                            <label htmlFor="timbre-pitch" className="font-medium text-slate-700">
                              Pitch
                            </label>
                            <span className="font-mono tabular-nums text-slate-900">
                              {voiceTimbre.pitchSemitones >= 0 ? '+' : ''}
                              {voiceTimbre.pitchSemitones.toFixed(1)} st
                            </span>
                          </div>
                          <input
                            id="timbre-pitch"
                            type="range"
                            min={-10}
                            max={10}
                            step={0.5}
                            value={voiceTimbre.pitchSemitones}
                            onChange={(e) =>
                              setVoiceTimbre((prev) => ({
                                ...prev,
                                preset: 'custom',
                                pitchSemitones: Number(e.target.value),
                              }))
                            }
                            className="mt-1.5 h-1.5 w-full cursor-pointer"
                          />
                        </div>

                        <div>
                          <div className="flex items-center justify-between text-[11px]">
                            <label htmlFor="timbre-low" className="font-medium text-slate-700">
                              Low EQ
                            </label>
                            <span className="font-mono tabular-nums text-slate-900">
                              {voiceTimbre.lowGainDb >= 0 ? '+' : ''}
                              {voiceTimbre.lowGainDb.toFixed(1)} dB
                            </span>
                          </div>
                          <input
                            id="timbre-low"
                            type="range"
                            min={-12}
                            max={12}
                            step={0.5}
                            value={voiceTimbre.lowGainDb}
                            onChange={(e) =>
                              setVoiceTimbre((prev) => ({
                                ...prev,
                                preset: 'custom',
                                lowGainDb: Number(e.target.value),
                              }))
                            }
                            className="mt-1.5 h-1.5 w-full cursor-pointer"
                          />
                        </div>

                        <div>
                          <div className="flex items-center justify-between text-[11px]">
                            <label htmlFor="timbre-mid" className="font-medium text-slate-700">
                              Mid EQ
                            </label>
                            <span className="font-mono tabular-nums text-slate-900">
                              {voiceTimbre.midGainDb >= 0 ? '+' : ''}
                              {voiceTimbre.midGainDb.toFixed(1)} dB
                            </span>
                          </div>
                          <input
                            id="timbre-mid"
                            type="range"
                            min={-12}
                            max={12}
                            step={0.5}
                            value={voiceTimbre.midGainDb}
                            onChange={(e) =>
                              setVoiceTimbre((prev) => ({
                                ...prev,
                                preset: 'custom',
                                midGainDb: Number(e.target.value),
                              }))
                            }
                            className="mt-1.5 h-1.5 w-full cursor-pointer"
                          />
                        </div>

                        <div>
                          <div className="flex items-center justify-between text-[11px]">
                            <label htmlFor="timbre-high" className="font-medium text-slate-700">
                              High EQ
                            </label>
                            <span className="font-mono tabular-nums text-slate-900">
                              {voiceTimbre.highGainDb >= 0 ? '+' : ''}
                              {voiceTimbre.highGainDb.toFixed(1)} dB
                            </span>
                          </div>
                          <input
                            id="timbre-high"
                            type="range"
                            min={-12}
                            max={12}
                            step={0.5}
                            value={voiceTimbre.highGainDb}
                            onChange={(e) =>
                              setVoiceTimbre((prev) => ({
                                ...prev,
                                preset: 'custom',
                                highGainDb: Number(e.target.value),
                              }))
                            }
                            className="mt-1.5 h-1.5 w-full cursor-pointer"
                          />
                        </div>

                        <div className="col-span-2 sm:col-span-2">
                          <div className="flex items-center justify-between text-[11px]">
                            <label htmlFor="timbre-robot" className="font-medium text-slate-700">
                              Mecha Mod
                            </label>
                            <span className="font-mono tabular-nums text-slate-900">
                              {Math.round(voiceTimbre.robotMix * 100)}%
                            </span>
                          </div>
                          <input
                            id="timbre-robot"
                            type="range"
                            min={0}
                            max={1}
                            step={0.05}
                            value={voiceTimbre.robotMix}
                            onChange={(e) =>
                              setVoiceTimbre((prev) => ({
                                ...prev,
                                preset: 'custom',
                                robotMix: Number(e.target.value),
                              }))
                            }
                            className="mt-1.5 h-1.5 w-full cursor-pointer"
                          />
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              )}
              </div>
            )}

            {/* Performance & Rig Tab: Expressions, Eyebrow Raise, VFX, Physiology, 2D Body IK & Limb Motion */}
            {studioInspectorTab === 'performance' && (
              <div className="divide-y divide-slate-100 p-4 sm:p-5">
                {/* Group A: Facial Expression & Eyebrow Raise */}
                <div className="pb-5">
                    <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
                      <span className="flex items-center gap-1.5 text-xs font-semibold text-slate-800">
                        <Smile className="h-3.5 w-3.5 text-blue-600" />
                        Facial Expression
                      </span>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            stopGeneratedAudioPlayback();
                            const testText = ttsText.trim() || `Hello! This is a live performance test for ${analysis.speciesOrLabel || 'my avatar'}.`;
                            void speakTextWithAvatar(testText, {
                              browserOnly: chatVoiceMode === 'browser',
                              label: 'Performance Test',
                              onNotice: setAnalyzeError,
                            }).catch(() => {});
                          }}
                          className="inline-flex items-center gap-1 rounded-md bg-blue-600 px-2.5 py-1 text-[11px] font-medium text-white hover:bg-blue-700 cursor-pointer whitespace-nowrap"
                        >
                          <Play className="h-3 w-3 fill-current" />
                          {isPlayingGeneratedAudio ? 'Replay' : 'Test Voice'}
                        </button>
                        {isPlayingGeneratedAudio && (
                          <button
                            type="button"
                            onClick={stopGeneratedAudioPlayback}
                            className="inline-flex items-center gap-1 rounded-md border border-red-200 bg-white px-2 py-1 text-[11px] font-medium text-red-700 hover:bg-red-50 cursor-pointer whitespace-nowrap"
                          >
                            <Square className="h-3 w-3 fill-current" />
                            Stop
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => setAutoExpression((prev) => !prev)}
                          className={`rounded-md px-2.5 py-1 text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
                            autoExpression
                              ? 'bg-emerald-600 text-white'
                              : 'border border-slate-200 bg-white text-slate-600 hover:bg-slate-100'
                          }`}
                          title="Automatically adapt facial expression to dialogue emotion"
                        >
                          Auto {autoExpression ? 'On' : 'Off'}
                        </button>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4 lg:grid-cols-4">
                      {(() => {
                        const combinedExpressionOptions = [
                          ...ALL_EXPRESSION_OPTIONS,
                          ...Object.keys(emotionOcularMap)
                            .filter((k) => !ALL_EXPRESSION_OPTIONS.some((o) => o.id === k))
                            .map((k) => ({ id: k as AvatarExpression, label: k.charAt(0).toUpperCase() + k.slice(1), zh: undefined as string | undefined })),
                        ];
                        return combinedExpressionOptions.map((expr) => (
                          <button
                            key={expr.id}
                            type="button"
                            onClick={() => {
                              setAutoExpression(false);
                              setAvatarExpression(expr.id);
                              avatarExpressionRef.current = expr.id;
                              targetEmotionIntensityRef.current = 0.85;
                              avatarEmotionIntensityRef.current = 0.85;
                              setAvatarEmotionIntensity(0.85);
                              lastEmotionUpdateTimeRef.current = performance.now();
                              setConfigEmotionId(expr.id);
                            }}
                            className={`rounded-lg px-2.5 py-1.5 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                              avatarExpression === expr.id
                                ? 'bg-blue-600 text-white'
                                : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                            }`}
                          >
                            {expr.label}
                            {expr.zh ? ` ${expr.zh}` : ''}
                          </button>
                        ));
                      })()}
                    </div>

                    {/* Emotion -> Pupil Offset & Eyelid Closure Independent Mapping */}
                    {(() => {
                      const combinedExpressionOptions = [
                        ...ALL_EXPRESSION_OPTIONS,
                        ...Object.keys(emotionOcularMap)
                          .filter((k) => !ALL_EXPRESSION_OPTIONS.some((o) => o.id === k))
                          .map((k) => ({ id: k as AvatarExpression, label: k.charAt(0).toUpperCase() + k.slice(1), zh: undefined as string | undefined })),
                      ];
                      const activeCfgMeta =
                        combinedExpressionOptions.find((e) => e.id === configEmotionId) ??
                        combinedExpressionOptions[0];
                      const activeDef = DEFAULT_EMOTION_OCULAR_MAP[configEmotionId] ?? DEFAULT_EMOTION_OCULAR_MAP.neutral;
                      const activeVal = emotionOcularMap[configEmotionId] ?? activeDef;
                      const isCustomized = Boolean(
                        emotionOcularMap[configEmotionId] &&
                          (Math.abs(activeVal.pupilX - activeDef.pupilX) > 0.005 ||
                            Math.abs(activeVal.pupilY - activeDef.pupilY) > 0.005 ||
                            Math.abs(activeVal.eyelidClosure - activeDef.eyelidClosure) > 0.005 ||
                            Math.abs((activeVal.pupilDilation ?? 1.0) - (activeDef.pupilDilation ?? 1.0)) > 0.005 ||
                            Math.abs((activeVal.squint ?? 0.0) - (activeDef.squint ?? 0.0)) > 0.005 ||
                            Math.abs((activeVal.browHeight ?? 0.0) - (activeDef.browHeight ?? 0.0)) > 0.005 ||
                            Math.abs((activeVal.browArch ?? 0.0) - (activeDef.browArch ?? 0.0)) > 0.005 ||
                            Math.abs((activeVal.browTilt ?? 0.0) - (activeDef.browTilt ?? 0.0)) > 0.005 ||
                            Math.abs((activeVal.browPinch ?? 0.0) - (activeDef.browPinch ?? 0.0)) > 0.005 ||
                            Math.abs((activeVal.saccadeAmp ?? 1.0) - (activeDef.saccadeAmp ?? 1.0)) > 0.005 ||
                            Math.abs((activeVal.blinkCadence ?? 1.0) - (activeDef.blinkCadence ?? 1.0)) > 0.005 ||
                            Math.abs((activeVal.catchlight ?? 1.0) - (activeDef.catchlight ?? 1.0)) > 0.005)
                      );

                      const updateMapping = (patch: Partial<EmotionOcularMapping>) => {
                        if (previewEmotionMappingOnStage) {
                          setAutoExpression(false);
                          setAvatarExpression(configEmotionId);
                          avatarExpressionRef.current = configEmotionId;
                        }
                        setEmotionOcularMap((prev) => {
                          const defFallback =
                            DEFAULT_EMOTION_OCULAR_MAP[configEmotionId] ?? DEFAULT_EMOTION_OCULAR_MAP.neutral;
                          const base = prev[configEmotionId] ?? defFallback;
                          const nextEntry = clampEmotionOcularMapping(
                            { ...base, ...patch },
                            defFallback
                          );
                          const nextMap: EmotionOcularConfigMap = {
                            ...prev,
                            [configEmotionId]: nextEntry,
                          };
                          setCustomEmotionOcularMap(nextMap);
                          standbyOcularVersionRef.current += 1;
                          return nextMap;
                        });
                      };

                      const applyMappingPadPointer = (
                        e: React.PointerEvent<HTMLDivElement>
                      ) => {
                        const rect = e.currentTarget.getBoundingClientRect();
                        const nx = ((e.clientX - rect.left) / Math.max(1, rect.width) - 0.5) * 2.3;
                        const ny = -((e.clientY - rect.top) / Math.max(1, rect.height) - 0.5) * 2.3;
                        updateMapping({
                          pupilX: Math.max(-1, Math.min(1, nx)),
                          pupilY: Math.max(-1, Math.min(1, ny)),
                        });
                      };

                      return (
                        <div className="mt-4 rounded-xl border border-slate-200 bg-slate-50/75 p-3.5 space-y-3">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div>
                              <div className="flex items-center gap-1.5">
                                <Eye className="h-3.5 w-3.5 text-cyan-600" />
                                <span className="text-xs font-semibold text-slate-800">
                                  Emotion → Pupil &amp; Eyelid Mapping (情绪眼部映射)
                                </span>
                              </div>
                              <p className="text-[11px] text-slate-500">
                                Configure independent pupil gaze offset &amp; eyelid closure per emotion with smooth interpolation
                              </p>
                            </div>
                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => setPreviewEmotionMappingOnStage((p) => !p)}
                                className={`rounded-md px-2 py-1 text-[10px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
                                  previewEmotionMappingOnStage
                                    ? 'bg-cyan-600 text-white'
                                    : 'border border-slate-200 bg-white text-slate-600 hover:bg-slate-100'
                                }`}
                                title="Auto-switch avatar to the selected emotion while configuring for real-time preview"
                              >
                                Live Preview {previewEmotionMappingOnStage ? 'On' : 'Off'}
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setCustomEmotionOcularMap({});
                                  setEmotionOcularMap({});
                                  setEmotionTransitionMs(320);
                                  standbyOcularVersionRef.current += 1;
                                }}
                                className="rounded-md border border-slate-200 bg-white px-2 py-1 text-[10px] font-medium text-slate-600 hover:bg-slate-100 cursor-pointer whitespace-nowrap"
                                title="Reset all emotion-ocular mappings and transition speed to defaults"
                              >
                                Reset All
                              </button>
                            </div>
                          </div>

                          {/* Core Emotions Quick Config Tabs + Full Selector */}
                          <div className="flex flex-wrap items-center gap-1.5">
                            {CORE_EMOTION_OPTIONS.map((emo) => {
                              const selected = configEmotionId === emo.id;
                              const hasCustom = Boolean(emotionOcularMap[emo.id]);
                              return (
                                <button
                                  key={emo.id}
                                  type="button"
                                  onClick={() => {
                                    setConfigEmotionId(emo.id);
                                    if (previewEmotionMappingOnStage) {
                                      setAutoExpression(false);
                                      setAvatarExpression(emo.id);
                                    }
                                  }}
                                  className={`rounded-md px-2 py-1 text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
                                    selected
                                      ? 'bg-slate-900 text-white'
                                      : hasCustom
                                        ? 'border border-cyan-300 bg-cyan-50 text-cyan-800 hover:bg-cyan-100'
                                        : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-100'
                                  }`}
                                >
                                  {emo.zh} {emo.label}
                                </button>
                              );
                            })}
                            <select
                              aria-label="Select any emotion to configure"
                              value={configEmotionId}
                              onChange={(e) => {
                                const nextId = e.target.value as AvatarExpression;
                                setConfigEmotionId(nextId);
                                if (previewEmotionMappingOnStage) {
                                  setAutoExpression(false);
                                  setAvatarExpression(nextId);
                                }
                              }}
                              className="ml-auto rounded-md border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 cursor-pointer"
                            >
                              {(() => {
                                const combinedExpressionOptions = [
                                  ...ALL_EXPRESSION_OPTIONS,
                                  ...Object.keys(emotionOcularMap)
                                    .filter((k) => !ALL_EXPRESSION_OPTIONS.some((o) => o.id === k))
                                    .map((k) => ({ id: k as AvatarExpression, label: k.charAt(0).toUpperCase() + k.slice(1), zh: undefined as string | undefined })),
                                ];
                                return combinedExpressionOptions.map((opt) => (
                                  <option key={opt.id} value={opt.id}>
                                    {opt.label}
                                    {opt.zh ? ` (${opt.zh})` : ''}
                                  </option>
                                ));
                              })()}
                            </select>
                          </div>

                          {/* Active Emotion Pupil 2D Pad + Offset Sliders + Eyelid Closure */}
                          <div className="rounded-lg border border-slate-200/90 bg-white p-3 space-y-3">
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-[11px] font-semibold text-slate-800">
                                Editing: {activeCfgMeta.label}
                                {activeCfgMeta.zh ? ` (${activeCfgMeta.zh})` : ''}
                              </span>
                              <div className="flex items-center gap-2">
                                {isCustomized && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setEmotionOcularMap((prev) => {
                                        const next = { ...prev };
                                        delete next[configEmotionId];
                                        setCustomEmotionOcularMap(next);
                                        standbyOcularVersionRef.current += 1;
                                        return next;
                                      });
                                    }}
                                    className="rounded border border-slate-200 bg-slate-50 px-2 py-0.5 text-[10px] font-medium text-slate-600 hover:bg-slate-100 cursor-pointer"
                                  >
                                    Reset {activeCfgMeta.label}
                                  </button>
                                )}
                              </div>
                            </div>

                            <div className="grid gap-3.5 sm:grid-cols-[96px_1fr] items-center">
                              <div className="flex flex-col items-center gap-1.5">
                                <div
                                  role="slider"
                                  tabIndex={0}
                                  aria-label="Emotion Pupil Offset 2D Pad"
                                  aria-valuetext={`X ${Math.round(activeVal.pupilX * 100)}%, Y ${Math.round(activeVal.pupilY * 100)}%`}
                                  onPointerDown={(e) => {
                                    e.currentTarget.setPointerCapture(e.pointerId);
                                    applyMappingPadPointer(e);
                                  }}
                                  onPointerMove={(e) => {
                                    if (e.buttons !== 1) return;
                                    applyMappingPadPointer(e);
                                  }}
                                  className="relative h-22 w-22 rounded-full border border-slate-300 bg-slate-100/80 cursor-crosshair touch-none select-none overflow-hidden"
                                >
                                  <div className="pointer-events-none absolute inset-x-0 top-1/2 h-px bg-slate-300/80" />
                                  <div className="pointer-events-none absolute inset-y-0 left-1/2 w-px bg-slate-300/80" />
                                  <div
                                    className="pointer-events-none absolute h-3.5 w-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white bg-cyan-600 shadow-sm"
                                    style={{
                                      left: `${(activeVal.pupilX * 0.42 + 0.5) * 100}%`,
                                      top: `${(-activeVal.pupilY * 0.42 + 0.5) * 100}%`,
                                    }}
                                  />
                                </div>
                                <button
                                  type="button"
                                  onClick={() => updateMapping({ pupilX: 0, pupilY: 0 })}
                                  className="rounded border border-slate-200 bg-white px-2 py-0.5 text-[10px] font-medium text-slate-600 hover:bg-slate-50 cursor-pointer"
                                >
                                  Center (归中)
                                </button>
                              </div>

                              <div className="space-y-2">
                                <div>
                                  <div className="flex items-center justify-between text-[11px]">
                                    <label
                                      htmlFor="emotion-pupil-x"
                                      className="font-medium text-slate-700"
                                    >
                                      Pupil Horizontal (眼珠水平偏移)
                                    </label>
                                    <span className="font-mono tabular-nums text-slate-900">
                                      {activeVal.pupilX > 0 ? '+' : ''}
                                      {Math.round(activeVal.pupilX * 100)}%
                                    </span>
                                  </div>
                                  <input
                                    id="emotion-pupil-x"
                                    type="range"
                                    min={-100}
                                    max={100}
                                    step={1}
                                    value={Math.round(activeVal.pupilX * 100)}
                                    onChange={(e) =>
                                      updateMapping({ pupilX: Number(e.target.value) / 100 })
                                    }
                                    className="mt-1 h-1.5 w-full cursor-pointer accent-cyan-600"
                                  />
                                </div>

                                <div>
                                  <div className="flex items-center justify-between text-[11px]">
                                    <label
                                      htmlFor="emotion-pupil-y"
                                      className="font-medium text-slate-700"
                                    >
                                      Pupil Vertical (眼珠垂直偏移)
                                    </label>
                                    <span className="font-mono tabular-nums text-slate-900">
                                      {activeVal.pupilY > 0 ? '+' : ''}
                                      {Math.round(activeVal.pupilY * 100)}%
                                    </span>
                                  </div>
                                  <input
                                    id="emotion-pupil-y"
                                    type="range"
                                    min={-100}
                                    max={100}
                                    step={1}
                                    value={Math.round(activeVal.pupilY * 100)}
                                    onChange={(e) =>
                                      updateMapping({ pupilY: Number(e.target.value) / 100 })
                                    }
                                    className="mt-1 h-1.5 w-full cursor-pointer accent-cyan-600"
                                  />
                                </div>

                                <div>
                                  <div className="flex items-center justify-between text-[11px]">
                                    <label
                                      htmlFor="emotion-eyelid-closure"
                                      className="font-medium text-slate-700"
                                    >
                                      Eyelid Closure (眼睑闭合度)
                                    </label>
                                    <span className="font-mono tabular-nums text-slate-900">
                                      {activeVal.eyelidClosure < -0.005
                                        ? `Wide ${Math.round(activeVal.eyelidClosure * 100)}%`
                                        : `${Math.round(activeVal.eyelidClosure * 100)}%`}
                                    </span>
                                  </div>
                                  <input
                                    id="emotion-eyelid-closure"
                                    type="range"
                                    min={-35}
                                    max={100}
                                    step={1}
                                    value={Math.round(activeVal.eyelidClosure * 100)}
                                    onChange={(e) =>
                                      updateMapping({ eyelidClosure: Number(e.target.value) / 100 })
                                    }
                                    className="mt-1 h-1.5 w-full cursor-pointer accent-emerald-600"
                                  />
                                </div>
                              </div>
                            </div>

                            {/* Biometric Realism & Dynamics (生理微动与真实感高级控制) */}
                            <div className="mt-2.5 rounded-lg border border-slate-200/90 bg-slate-50/70 p-2.5 space-y-2.5">
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <button
                                  type="button"
                                  onClick={() => setShowEmotionRealismAdvanced((p) => !p)}
                                  className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-slate-800 hover:text-slate-900 cursor-pointer"
                                >
                                  <Sparkles className="h-3.5 w-3.5 text-amber-500" />
                                  <span>Biometric Realism Controls (生理真实感高级微动)</span>
                                  <ChevronDown
                                    className={`h-3.5 w-3.5 text-slate-400 transition-transform ${
                                      showEmotionRealismAdvanced ? 'rotate-180' : ''
                                    }`}
                                  />
                                </button>
                                <div className="flex items-center gap-1.5">
                                  <button
                                    type="button"
                                    onClick={() =>
                                      updateMapping({
                                        pupilDilation: activeDef.pupilDilation ?? 1.0,
                                        squint: activeDef.squint ?? 0.0,
                                        browHeight: activeDef.browHeight ?? 0.0,
                                        browArch: activeDef.browArch ?? 0.0,
                                        browTilt: activeDef.browTilt ?? 0.0,
                                        browPinch: activeDef.browPinch ?? 0.0,
                                        saccadeAmp: activeDef.saccadeAmp ?? 1.0,
                                        blinkCadence: activeDef.blinkCadence ?? 1.0,
                                        catchlight: activeDef.catchlight ?? 1.0,
                                      })
                                    }
                                    className="rounded border border-slate-200 bg-white px-2 py-0.5 text-[10px] font-medium text-slate-600 hover:bg-slate-100 cursor-pointer"
                                    title="Reset realism dynamics for active emotion to defaults"
                                  >
                                    Reset Realism
                                  </button>
                                </div>
                              </div>
                              <p className="text-[10px] text-slate-500">
                                Autonomous physiological ocular parameters: pupil sympathetic dilation, Duchenne squint, brow height coupling, micro-saccades, blink cadence, and corneal tear glisten.
                              </p>

                              {showEmotionRealismAdvanced && (
                                <div className="grid gap-2.5 pt-1 sm:grid-cols-2">
                                  {/* 1. Pupil Dilation */}
                                  <div className="rounded-md border border-slate-200/80 bg-white p-2 shadow-xs">
                                    <div className="flex items-center justify-between text-[11px]">
                                      <label
                                        htmlFor="emotion-pupil-dilation"
                                        className="font-medium text-slate-700"
                                        title="Sympathetic nervous system pupil scaling (dilated in surprise/joy, constricted in glare/anger)"
                                      >
                                        Pupil Dilation (瞳孔缩放)
                                      </label>
                                      <span className="font-mono tabular-nums text-slate-900">
                                        {Math.round((activeVal.pupilDilation ?? 1.0) * 100)}%
                                        {(activeVal.pupilDilation ?? 1.0) > 1.05
                                          ? ' ✦'
                                          : (activeVal.pupilDilation ?? 1.0) < 0.95
                                            ? ' ⬝'
                                            : ''}
                                      </span>
                                    </div>
                                    <input
                                      id="emotion-pupil-dilation"
                                      type="range"
                                      min={60}
                                      max={140}
                                      step={1}
                                      value={Math.round((activeVal.pupilDilation ?? 1.0) * 100)}
                                      onChange={(e) =>
                                        updateMapping({ pupilDilation: Number(e.target.value) / 100 })
                                      }
                                      className="mt-1 h-1.5 w-full cursor-pointer accent-amber-500"
                                    />
                                    <div className="mt-0.5 flex justify-between text-[9px] text-slate-400">
                                      <span>60% Constrict</span>
                                      <span>100% Normal</span>
                                      <span>140% Dilate</span>
                                    </div>
                                  </div>

                                  {/* 2. Duchenne Squint */}
                                  <div className="rounded-md border border-slate-200/80 bg-white p-2 shadow-xs">
                                    <div className="flex items-center justify-between text-[11px]">
                                      <label
                                        htmlFor="emotion-squint"
                                        className="font-medium text-slate-700"
                                        title="Duchenne orbicularis oculi contraction lifting the lower lid into a warm smiling eye crinkle"
                                      >
                                        Duchenne Squint (卧蚕眯眼)
                                      </label>
                                      <span className="font-mono tabular-nums text-slate-900">
                                        {Math.round((activeVal.squint ?? 0.0) * 100)}%
                                      </span>
                                    </div>
                                    <input
                                      id="emotion-squint"
                                      type="range"
                                      min={0}
                                      max={100}
                                      step={1}
                                      value={Math.round((activeVal.squint ?? 0.0) * 100)}
                                      onChange={(e) =>
                                        updateMapping({ squint: Number(e.target.value) / 100 })
                                      }
                                      className="mt-1 h-1.5 w-full cursor-pointer accent-emerald-500"
                                    />
                                    <div className="mt-0.5 flex justify-between text-[9px] text-slate-400">
                                      <span>0% Relaxed</span>
                                      <span>50% Crescent</span>
                                      <span>100% Squeeze</span>
                                    </div>
                                  </div>

                                  {/* 3. Eyebrow Coupling */}
                                  <div className="rounded-md border border-slate-200/80 bg-white p-2 shadow-xs">
                                    <div className="flex items-center justify-between text-[11px]">
                                      <label
                                        htmlFor="emotion-brow-height"
                                        className="font-medium text-slate-700"
                                        title="Emotional eyebrow height coupling (raised in surprise/curiosity, furrowed in anger/sadness)"
                                      >
                                        Brow Coupling (眉毛联动)
                                      </label>
                                      <span className="font-mono tabular-nums text-slate-900">
                                        {(activeVal.browHeight ?? 0) > 0 ? '+' : ''}
                                        {Math.round((activeVal.browHeight ?? 0.0) * 100)}%
                                      </span>
                                    </div>
                                    <input
                                      id="emotion-brow-height"
                                      type="range"
                                      min={-100}
                                      max={100}
                                      step={1}
                                      value={Math.round((activeVal.browHeight ?? 0.0) * 100)}
                                      onChange={(e) =>
                                        updateMapping({ browHeight: Number(e.target.value) / 100 })
                                      }
                                      className="mt-1 h-1.5 w-full cursor-pointer accent-purple-500"
                                    />
                                    <div className="mt-0.5 flex justify-between text-[9px] text-slate-400">
                                      <span>-100% Furrow</span>
                                      <span>0 Normal</span>
                                      <span>+100% Lift</span>
                                    </div>
                                    <div className="mt-2 border-t border-slate-100 pt-1.5">
                                      <div className="flex items-center justify-between text-[10px]">
                                        <label
                                          htmlFor="emotion-brow-lid-coupling"
                                          className="font-medium text-slate-600"
                                          title="Override how strongly eyebrow lift/furrow moves the upper eyelid & brow hood for this emotion"
                                        >
                                          Brow-Lid Link (眉睑肌肉联动)
                                        </label>
                                        <div className="flex items-center gap-1.5">
                                          <span className="font-mono tabular-nums text-slate-800">
                                            {typeof activeVal.browLidCoupling === 'number'
                                              ? `${Math.round(activeVal.browLidCoupling * 100)}%`
                                              : `Global (${Math.round(browLidCoupling * 100)}%)`}
                                          </span>
                                          {typeof activeVal.browLidCoupling === 'number' && (
                                            <button
                                              type="button"
                                              onClick={() => updateMapping({ browLidCoupling: undefined })}
                                              className="text-[9.5px] text-purple-600 hover:underline cursor-pointer"
                                            >
                                              Auto
                                            </button>
                                          )}
                                        </div>
                                      </div>
                                      <input
                                        id="emotion-brow-lid-coupling"
                                        type="range"
                                        min={0}
                                        max={200}
                                        step={5}
                                        value={Math.round(
                                          (activeVal.browLidCoupling ?? browLidCoupling) * 100
                                        )}
                                        onChange={(e) =>
                                          updateMapping({ browLidCoupling: Number(e.target.value) / 100 })
                                        }
                                        className="mt-1 h-1.5 w-full cursor-pointer accent-purple-600"
                                      />
                                    </div>

                                    {/* Per-Emotion Eyebrow Shape Deformation (Arch, Slant/Tilt, Glabella Pinch) */}
                                    <div className="mt-2 grid grid-cols-1 sm:grid-cols-3 gap-2.5 border-t border-slate-100 pt-2">
                                      <div>
                                        <div className="flex items-center justify-between text-[9.5px]">
                                          <label htmlFor="emotion-brow-arch" className="font-medium text-slate-600">
                                            Arch 眉峰
                                          </label>
                                          <span className="font-mono tabular-nums text-slate-800">
                                            {(activeVal.browArch ?? 0) > 0 ? '+' : ''}
                                            {Math.round((activeVal.browArch ?? 0) * 100)}%
                                          </span>
                                        </div>
                                        <input
                                          id="emotion-brow-arch"
                                          type="range"
                                          min={-100}
                                          max={100}
                                          step={2}
                                          value={Math.round((activeVal.browArch ?? 0) * 100)}
                                          onChange={(e) =>
                                            updateMapping({ browArch: Number(e.target.value) / 100 })
                                          }
                                          className="mt-0.5 h-1.5 w-full cursor-pointer accent-purple-500"
                                        />
                                      </div>

                                      <div>
                                        <div className="flex items-center justify-between text-[9.5px]">
                                          <label htmlFor="emotion-brow-tilt" className="font-medium text-slate-600">
                                            Slant 斜度
                                          </label>
                                          <span className="font-mono tabular-nums text-slate-800">
                                            {(activeVal.browTilt ?? 0) > 0 ? '+' : ''}
                                            {Math.round((activeVal.browTilt ?? 0) * 100)}%
                                          </span>
                                        </div>
                                        <input
                                          id="emotion-brow-tilt"
                                          type="range"
                                          min={-100}
                                          max={100}
                                          step={2}
                                          value={Math.round((activeVal.browTilt ?? 0) * 100)}
                                          onChange={(e) =>
                                            updateMapping({ browTilt: Number(e.target.value) / 100 })
                                          }
                                          className="mt-0.5 h-1.5 w-full cursor-pointer accent-purple-500"
                                          title="Negative = oblique sad brow; Positive = fierce V-brow"
                                        />
                                      </div>

                                      <div>
                                        <div className="flex items-center justify-between text-[9.5px]">
                                          <label htmlFor="emotion-brow-pinch" className="font-medium text-slate-600">
                                            Pinch 紧皱
                                          </label>
                                          <span className="font-mono tabular-nums text-slate-800">
                                            {Math.round((activeVal.browPinch ?? 0) * 100)}%
                                          </span>
                                        </div>
                                        <input
                                          id="emotion-brow-pinch"
                                          type="range"
                                          min={0}
                                          max={100}
                                          step={2}
                                          value={Math.round((activeVal.browPinch ?? 0) * 100)}
                                          onChange={(e) =>
                                            updateMapping({ browPinch: Number(e.target.value) / 100 })
                                          }
                                          className="mt-0.5 h-1.5 w-full cursor-pointer accent-purple-500"
                                        />
                                      </div>
                                    </div>
                                  </div>

                                  {/* 4. Micro-Saccade Jitter */}
                                  <div className="rounded-md border border-slate-200/80 bg-white p-2 shadow-xs">
                                    <div className="flex items-center justify-between text-[11px]">
                                      <label
                                        htmlFor="emotion-saccade-amp"
                                        className="font-medium text-slate-700"
                                        title="Physiological gaze tremor & exploratory micro-saccades (0.2x locked glare, 1.8x restless scan)"
                                      >
                                        Micro-Saccades (微扫视动态)
                                      </label>
                                      <span className="font-mono tabular-nums text-slate-900">
                                        {(activeVal.saccadeAmp ?? 1.0).toFixed(2)}x
                                      </span>
                                    </div>
                                    <input
                                      id="emotion-saccade-amp"
                                      type="range"
                                      min={0}
                                      max={250}
                                      step={5}
                                      value={Math.round((activeVal.saccadeAmp ?? 1.0) * 100)}
                                      onChange={(e) =>
                                        updateMapping({ saccadeAmp: Number(e.target.value) / 100 })
                                      }
                                      className="mt-1 h-1.5 w-full cursor-pointer accent-sky-500"
                                    />
                                    <div className="mt-0.5 flex justify-between text-[9px] text-slate-400">
                                      <span>0.0x Fixed Stare</span>
                                      <span>1.0x Baseline</span>
                                      <span>2.5x Restless</span>
                                    </div>
                                  </div>

                                  {/* 5. Blink Cadence */}
                                  <div className="rounded-md border border-slate-200/80 bg-white p-2 shadow-xs">
                                    <div className="flex items-center justify-between text-[11px]">
                                      <label
                                        htmlFor="emotion-blink-cadence"
                                        className="font-medium text-slate-700"
                                        title="Spontaneous blink cadence multiplier (suppressed in shock/freeze, rapid flutter in fatigue/anxiety)"
                                      >
                                        Blink Cadence (眨眼频度)
                                      </label>
                                      <span className="font-mono tabular-nums text-slate-900">
                                        {(activeVal.blinkCadence ?? 1.0).toFixed(2)}x
                                      </span>
                                    </div>
                                    <input
                                      id="emotion-blink-cadence"
                                      type="range"
                                      min={20}
                                      max={300}
                                      step={5}
                                      value={Math.round((activeVal.blinkCadence ?? 1.0) * 100)}
                                      onChange={(e) =>
                                        updateMapping({ blinkCadence: Number(e.target.value) / 100 })
                                      }
                                      className="mt-1 h-1.5 w-full cursor-pointer accent-indigo-500"
                                    />
                                    <div className="mt-0.5 flex justify-between text-[9px] text-slate-400">
                                      <span>0.2x Inhibited</span>
                                      <span>1.0x Normal</span>
                                      <span>3.0x Flutter</span>
                                    </div>
                                  </div>

                                  {/* 6. Catchlight & Glisten */}
                                  <div className="rounded-md border border-slate-200/80 bg-white p-2 shadow-xs">
                                    <div className="flex items-center justify-between text-[11px]">
                                      <label
                                        htmlFor="emotion-catchlight"
                                        className="font-medium text-slate-700"
                                        title="Corneal specular sparkle & tear-film glisten multiplier (tearful sadness/sparkling joy vs dry fatigue)"
                                      >
                                        Catchlight &amp; Glisten (眼神光水润)
                                      </label>
                                      <span className="font-mono tabular-nums text-slate-900">
                                        {Math.round((activeVal.catchlight ?? 1.0) * 100)}%
                                      </span>
                                    </div>
                                    <input
                                      id="emotion-catchlight"
                                      type="range"
                                      min={40}
                                      max={200}
                                      step={5}
                                      value={Math.round((activeVal.catchlight ?? 1.0) * 100)}
                                      onChange={(e) =>
                                        updateMapping({ catchlight: Number(e.target.value) / 100 })
                                      }
                                      className="mt-1 h-1.5 w-full cursor-pointer accent-cyan-500"
                                    />
                                    <div className="mt-0.5 flex justify-between text-[9px] text-slate-400">
                                      <span>40% Dull</span>
                                      <span>100% Clear</span>
                                      <span>200% Glistening</span>
                                    </div>
                                  </div>
                                </div>
                              )}
                            </div>
                          </div>

                          {/* Smooth Transition Interpolation Duration */}
                          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                            <div>
                              <label
                                htmlFor="emotion-transition-ms"
                                className="text-[11px] font-medium text-slate-800 whitespace-nowrap"
                              >
                                Transition Smoothness (切换平滑插值)
                              </label>
                              <p className="text-[10px] text-slate-500">
                                Smooth exponential blend duration when switching emotions
                              </p>
                            </div>
                            <div className="flex flex-1 min-w-[170px] max-w-xs items-center gap-2.5">
                              <input
                                id="emotion-transition-ms"
                                type="range"
                                min={0}
                                max={900}
                                step={20}
                                value={emotionTransitionMs}
                                onChange={(e) => setEmotionTransitionMs(Number(e.target.value))}
                                className="h-1.5 flex-1 cursor-pointer accent-blue-600"
                              />
                              <span className="w-14 text-right font-mono text-[11px] tabular-nums text-slate-700">
                                {emotionTransitionMs <= 5 ? 'Instant' : `${emotionTransitionMs}ms`}
                              </span>
                            </div>
                          </div>

                          {/* JSON Import/Export & AI Rule-Driven Definition Drawer */}
                          <div className="border-t border-slate-200/80 pt-2.5">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <button
                                type="button"
                                onClick={() => {
                                  setShowEmotionJsonAiPanel((prev) => {
                                    const next = !prev;
                                    if (next) {
                                      setEmotionJsonText(
                                        serializeEmotionOcularConfigJson(
                                          emotionOcularMap,
                                          emotionTransitionMs,
                                          true
                                        )
                                      );
                                    }
                                    return next;
                                  });
                                }}
                                className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100 cursor-pointer"
                              >
                                <Code2 className="h-3.5 w-3.5 text-indigo-600" />
                                <span>
                                  JSON Import &amp; AI Rule Assistant (JSON 导入 / AI 辅助定义)
                                </span>
                                <ChevronDown
                                  className={`h-3.5 w-3.5 text-slate-500 transition-transform ${
                                    showEmotionJsonAiPanel ? 'rotate-180' : ''
                                  }`}
                                />
                              </button>
                              <div className="flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => void handleCopyPromptRules()}
                                  className={`inline-flex items-center gap-1 rounded-md border px-2 py-1 text-[10px] font-medium transition-colors cursor-pointer ${
                                    copiedRules
                                      ? 'border-emerald-400 bg-emerald-50 text-emerald-700'
                                      : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100'
                                  }`}
                                  title="Copy formatted prompt rules and parameter definitions to clipboard for other LLMs"
                                >
                                  {copiedRules ? (
                                    <Check className="h-3 w-3 text-emerald-600" />
                                  ) : (
                                    <Copy className="h-3 w-3 text-indigo-600" />
                                  )}
                                  <span>{copiedRules ? 'Copied' : 'Copy Rules'}</span>
                                </button>
                                <input
                                  ref={emotionJsonFileInputRef}
                                  type="file"
                                  accept=".json,application/json"
                                  className="hidden"
                                  onChange={(e) => {
                                    const f = e.target.files?.[0];
                                    if (f) {
                                      void handleEmotionOcularJsonFile(f);
                                    }
                                    e.currentTarget.value = '';
                                  }}
                                />
                                <button
                                  type="button"
                                  onClick={() => emotionJsonFileInputRef.current?.click()}
                                  className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-1 text-[10px] font-medium text-slate-700 hover:bg-slate-100 cursor-pointer"
                                  title="Import emotion eyeball & eyelid closure definitions from a JSON file"
                                >
                                  <FileUp className="h-3 w-3 text-emerald-600" />
                                  Import JSON
                                </button>
                                <button
                                  type="button"
                                  onClick={handleExportEmotionOcularJson}
                                  className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-1 text-[10px] font-medium text-slate-700 hover:bg-slate-100 cursor-pointer"
                                  title="Export current emotion eyeball & eyelid closure JSON"
                                >
                                  <FileDown className="h-3 w-3 text-blue-600" />
                                  Export JSON
                                </button>
                              </div>
                            </div>

                            {showEmotionJsonAiPanel && (
                              <div className="mt-3 space-y-3 rounded-lg border border-slate-200 bg-white p-3">
                                {/* AI Rule + Context Definition Assistant */}
                                <div className="space-y-2 rounded-lg border border-indigo-100 bg-indigo-50/50 p-2.5">
                                  <div className="flex flex-wrap items-center justify-between gap-2">
                                    <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-indigo-950">
                                      <Sparkles className="h-3.5 w-3.5 text-indigo-600" />
                                      AI Rule &amp; Context Generator (输入规则与语境由 AI 生成参数)
                                    </span>
                                    <div className="inline-flex rounded-md border border-indigo-200 bg-white p-0.5 text-[10px]">
                                      <button
                                        type="button"
                                        onClick={() => setEmotionAiScope('core')}
                                        className={`rounded px-2 py-0.5 font-medium cursor-pointer ${
                                          emotionAiScope === 'core'
                                            ? 'bg-indigo-600 text-white'
                                            : 'text-slate-600 hover:bg-slate-50'
                                        }`}
                                      >
                                        Core 6
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => setEmotionAiScope('all')}
                                        className={`rounded px-2 py-0.5 font-medium cursor-pointer ${
                                          emotionAiScope === 'all'
                                            ? 'bg-indigo-600 text-white'
                                            : 'text-slate-600 hover:bg-slate-50'
                                        }`}
                                      >
                                        All 24
                                      </button>
                                    </div>
                                  </div>

                                  <div className="flex flex-wrap items-center gap-1">
                                    <span className="text-[10px] text-slate-500">Presets:</span>
                                    {[
                                      {
                                        label: 'Shy Streamer',
                                        ctx: 'Friendly anime VTuber chatting on stream; slightly shy and expressive.',
                                        rule: 'neutral centered at 0 closure; happy has warm +35% Duchenne squint, dilated pupil (1.18x) and 130% catchlight; sad averts gaze down-left (-0.18, -0.32) with 38% closure and 140% tear glisten; surprise widens -28% with 1.28x pupil and 1.5x saccades; fatigued droops 52% with slow blink cadence.',
                                      },
                                      {
                                        label: 'Tired Detective',
                                        ctx: 'Exhausted noir detective working a midnight interrogation case.',
                                        rule: 'Keep baseline heavy-lidded feel: neutral has 14% closure; fatigued >= 60% closure looking down with 65% dull catchlight and 1.6x blink cadence; angry locks center gaze with 0.3x fixed stare, -50% furrowed brows, and 0.78x constricted pupils.',
                                      },
                                      {
                                        label: 'Sharp Anchor',
                                        ctx: 'Crisp studio news presenter maintaining steady camera eye contact.',
                                        rule: 'Restrict |pupilX| <= 0.12 and |pupilY| <= 0.14 across all emotions; confident has 1.15x catchlight and steady 0.85x blink cadence; surprise widens -20% with 1.22x pupil; angry narrows 22% with 0.45x saccade lock.',
                                      },
                                    ].map((ex) => (
                                      <button
                                        key={ex.label}
                                        type="button"
                                        onClick={() => {
                                          setEmotionAiContext(ex.ctx);
                                          setEmotionAiRule(ex.rule);
                                        }}
                                        className="rounded border border-indigo-200 bg-white px-1.5 py-0.5 text-[10px] font-medium text-indigo-700 hover:bg-indigo-50 cursor-pointer"
                                      >
                                        {ex.label}
                                      </button>
                                    ))}
                                  </div>

                                  <div className="space-y-1.5">
                                    <input
                                      type="text"
                                      value={emotionAiContext}
                                      onChange={(e) => setEmotionAiContext(e.target.value)}
                                      placeholder="Context / Persona (e.g., Tired late-night streamer, tsundere character, calm news host...)"
                                      className="w-full rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] text-slate-800 placeholder:text-slate-400 focus:border-indigo-400 focus:outline-none"
                                    />
                                    <textarea
                                      rows={2}
                                      value={emotionAiRule}
                                      onChange={(e) => setEmotionAiRule(e.target.value)}
                                      placeholder="Mapping Rules (e.g., happy pupilY +0.18 & closure 0.25; sad looks down-left; fatigued closure >= 0.55; keep neutral centered)"
                                      className="w-full rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] text-slate-800 placeholder:text-slate-400 focus:border-indigo-400 focus:outline-none"
                                    />
                                  </div>

                                  <div className="flex flex-wrap items-center justify-between gap-2">
                                    <div className="flex items-center gap-2">
                                      <button
                                        type="button"
                                        onClick={() => void handleCopyPromptRules()}
                                        className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-[11px] font-semibold border transition-colors cursor-pointer ${
                                          copiedRules
                                            ? 'border-emerald-500 bg-emerald-50 text-emerald-700'
                                            : 'border-indigo-300 bg-white text-indigo-700 hover:bg-indigo-100/70'
                                        }`}
                                        title="Copy complete parameter rules and schema specification to clipboard to supply to ChatGPT, Claude, DeepSeek, or other LLMs"
                                      >
                                        {copiedRules ? (
                                          <>
                                            <Check className="h-3.5 w-3.5 text-emerald-600" />
                                            <span>Copied Prompt Rules! (已复制规则)</span>
                                          </>
                                        ) : (
                                          <>
                                            <Copy className="h-3.5 w-3.5 text-indigo-600" />
                                            <span>Copy Rules for External LLM (复制提示词)</span>
                                          </>
                                        )}
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => setShowPromptPreview((p) => !p)}
                                        className="text-[10px] text-indigo-600 hover:text-indigo-800 underline cursor-pointer"
                                      >
                                        {showPromptPreview ? 'Hide Prompt Spec' : 'Preview Prompt Spec'}
                                      </button>
                                    </div>
                                    <button
                                      type="button"
                                      disabled={isGeneratingEmotionJson}
                                      onClick={() => void handleGenerateEmotionOcularWithAi()}
                                      className="inline-flex items-center gap-1.5 rounded-md bg-indigo-600 px-3 py-1 text-[11px] font-semibold text-white hover:bg-indigo-700 disabled:opacity-50 cursor-pointer"
                                    >
                                      <Sparkles className="h-3 w-3" />
                                      {isGeneratingEmotionJson
                                        ? 'Generating...'
                                        : 'Generate JSON with AI'}
                                    </button>
                                  </div>

                                  {showPromptPreview && (
                                    <div className="space-y-1.5 rounded-md border border-indigo-200 bg-white p-2.5">
                                      <div className="flex items-center justify-between text-[10px] text-slate-500">
                                        <span className="font-semibold text-slate-700">
                                          Full LLM Prompt &amp; Parameter Rules Specification:
                                        </span>
                                        <button
                                          type="button"
                                          onClick={() => void handleCopyPromptRules()}
                                          className="font-medium text-indigo-600 hover:underline cursor-pointer"
                                        >
                                          {copiedRules ? 'Copied!' : 'Copy to Clipboard'}
                                        </button>
                                      </div>
                                      <textarea
                                        readOnly
                                        rows={8}
                                        value={buildEmotionOcularPromptRules({
                                          scope: emotionAiScope,
                                          context: emotionAiContext,
                                          rule: emotionAiRule,
                                          subjectLabel: analysis.speciesOrLabel,
                                          subjectType: analysis.subjectType,
                                          mouthStyle: analysis.mouthStyle,
                                          mouthPerspective: landmarks.mouthPerspective ?? null,
                                          currentMap: emotionOcularMap,
                                          transitionMs: emotionTransitionMs,
                                        })}
                                        className="w-full rounded border border-slate-200 bg-slate-50 p-2 font-mono text-[10px] leading-relaxed text-slate-800 select-all focus:outline-none"
                                      />
                                      <p className="text-[10px] text-slate-400">
                                        Tip: Paste this prompt into any AI model (ChatGPT, Claude, DeepSeek, etc.). When it responds with JSON, paste the JSON into the editor below or import the file.
                                      </p>
                                    </div>
                                  )}

                                  {emotionAiSummary && (
                                    <p className="rounded bg-white/90 px-2 py-1 text-[10px] text-indigo-900 border border-indigo-100">
                                      {emotionAiSummary}
                                    </p>
                                  )}
                                </div>

                                {/* Direct JSON Editor & Import Actions */}
                                <div className="space-y-1.5">
                                  <div className="flex flex-wrap items-center justify-between gap-2">
                                    <span className="text-[11px] font-semibold text-slate-700">
                                      JSON Definition Editor (pupilX/Y: -1..1, eyelidClosure: -0.35..1)
                                    </span>
                                    <div className="flex items-center gap-1.5">
                                      <button
                                        type="button"
                                        onClick={() => void handleCopyPromptRules()}
                                        className="rounded border border-indigo-200 bg-indigo-50/80 px-2 py-0.5 text-[10px] font-medium text-indigo-700 hover:bg-indigo-100 cursor-pointer"
                                        title="Copy formatted prompt rules and coordinate guide to supply to any external LLM"
                                      >
                                        {copiedRules ? 'Copied Prompt Rules' : 'Copy Prompt Rules'}
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => {
                                          setEmotionJsonError(null);
                                          setEmotionJsonNotice('Loaded current mappings into editor.');
                                          setEmotionJsonText(
                                            serializeEmotionOcularConfigJson(
                                              emotionOcularMap,
                                              emotionTransitionMs,
                                              true
                                            )
                                          );
                                        }}
                                        className="rounded border border-slate-200 bg-slate-50 px-2 py-0.5 text-[10px] font-medium text-slate-600 hover:bg-slate-100 cursor-pointer"
                                      >
                                        Load Current JSON
                                      </button>
                                    </div>
                                  </div>

                                  <textarea
                                    rows={7}
                                    spellCheck={false}
                                    value={emotionJsonText}
                                    onChange={(e) => setEmotionJsonText(e.target.value)}
                                    className="w-full rounded-md border border-slate-200 bg-slate-950 p-2.5 font-mono text-[10.5px] leading-relaxed text-emerald-300 focus:border-cyan-500 focus:outline-none"
                                  />

                                  <div className="flex flex-wrap items-center justify-between gap-2">
                                    <div className="flex items-center gap-1.5">
                                      <button
                                        type="button"
                                        onClick={() =>
                                          applyEmotionOcularJsonText(emotionJsonText, 'merge')
                                        }
                                        className="rounded-md bg-cyan-600 px-2.5 py-1 text-[11px] font-medium text-white hover:bg-cyan-700 cursor-pointer"
                                      >
                                        Apply JSON (Merge)
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() =>
                                          applyEmotionOcularJsonText(emotionJsonText, 'replace')
                                        }
                                        className="rounded-md border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100 cursor-pointer"
                                      >
                                        Replace All
                                      </button>
                                    </div>
                                    <span className="text-[10px] text-slate-400">
                                      Supports normalized (-1..1) or % (-100..100) values
                                    </span>
                                  </div>

                                  {emotionJsonError && (
                                    <p className="rounded-md border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-[11px] text-rose-700">
                                      {emotionJsonError}
                                    </p>
                                  )}
                                  {emotionJsonNotice && !emotionJsonError && (
                                    <p className="rounded-md border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 text-[11px] text-emerald-700">
                                      {emotionJsonNotice}
                                    </p>
                                  )}
                                </div>
                              </div>
                            )}
                          </div>
                        </div>
                      );
                    })()}

                    <div className="mt-3.5 space-y-3 border-t border-slate-100 pt-3.5">
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <div>
                          <label
                            htmlFor="eyebrow-raise"
                            className="text-xs font-medium text-slate-800 whitespace-nowrap"
                          >
                            Eyebrow Height (眉毛高低)
                          </label>
                          <p className="text-[11px] text-slate-500">
                            -100% furrow ↔ Auto ↔ +100% lift · coupled with upper eyelid
                          </p>
                        </div>
                        <div className="flex flex-1 min-w-[190px] max-w-xs items-center gap-2.5">
                          <input
                            id="eyebrow-raise"
                            type="range"
                            min={-1}
                            max={1}
                            step={0.05}
                            value={eyebrowRaise}
                            onChange={(e) => setEyebrowRaise(Number(e.target.value))}
                            className="h-1.5 flex-1 cursor-pointer accent-purple-600"
                            title="Manually override eyebrow height (-1 = furrow down, 0 = auto emotion height, +1 = lift up)"
                          />
                          <span className="w-12 text-right font-mono text-xs tabular-nums text-slate-700">
                            {Math.abs(eyebrowRaise) <= 0.005
                              ? 'Auto'
                              : `${eyebrowRaise > 0 ? '+' : ''}${Math.round(eyebrowRaise * 100)}%`}
                          </span>
                          {Math.abs(eyebrowRaise) > 0.005 && (
                            <button
                              type="button"
                              onClick={() => setEyebrowRaise(0)}
                              className="rounded-md border border-slate-200 bg-white px-2 py-0.5 text-[11px] font-medium text-slate-600 hover:bg-slate-100 cursor-pointer whitespace-nowrap"
                              title="Return brow height to automatic emotion control"
                            >
                              Reset
                            </button>
                          )}
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <div>
                          <label
                            htmlFor="brow-lid-coupling"
                            className="text-xs font-medium text-slate-800 whitespace-nowrap"
                          >
                            Brow-Lid Muscle Coupling (眉眼肌肉联动)
                          </label>
                          <p className="text-[11px] text-slate-500">
                            Supraorbital &amp; upper eyelid linkage intensity
                          </p>
                        </div>
                        <div className="flex flex-1 min-w-[190px] max-w-xs items-center gap-2.5">
                          <input
                            id="brow-lid-coupling"
                            type="range"
                            min={0}
                            max={2}
                            step={0.05}
                            value={browLidCoupling}
                            onChange={(e) => setBrowLidCoupling(Number(e.target.value))}
                            className="h-1.5 flex-1 cursor-pointer accent-purple-600"
                            title="Controls how strongly eyebrow lift & furrow move upper eyelid crease, aperture, and squint"
                          />
                          <span className="w-12 text-right font-mono text-xs tabular-nums text-slate-700">
                            {Math.round(browLidCoupling * 100)}%
                          </span>
                          {Math.abs(browLidCoupling - 1.0) > 0.02 && (
                            <button
                              type="button"
                              onClick={() => setBrowLidCoupling(1.0)}
                              className="rounded-md border border-slate-200 bg-white px-2 py-0.5 text-[11px] font-medium text-slate-600 hover:bg-slate-100 cursor-pointer whitespace-nowrap"
                              title="Reset brow-eyelid linkage strength to natural 100%"
                            >
                              Reset
                            </button>
                          )}
                        </div>
                      </div>

                      {(() => {
                        const browCfgPerf = getEyebrowConfig(landmarks);
                        return (
                          <>
                            <div className="flex flex-wrap items-center justify-between gap-3">
                              <div>
                                <label
                                  htmlFor="perf-brow-sensitivity"
                                  className="text-xs font-medium text-slate-800 whitespace-nowrap"
                                >
                                  Brow Deformation Sensitivity (眉毛形变敏感度)
                                </label>
                                <p className="text-[11px] text-slate-500">
                                  Scales emotion &amp; manual eyebrow arch/tilt amplitude
                                </p>
                              </div>
                              <div className="flex flex-1 min-w-[190px] max-w-xs items-center gap-2.5">
                                <input
                                  id="perf-brow-sensitivity"
                                  type="range"
                                  min={0.2}
                                  max={2.5}
                                  step={0.05}
                                  value={browCfgPerf.deformationSensitivity}
                                  onChange={(e) =>
                                    handleUpdateEyebrowConfig({
                                      deformationSensitivity: Number(e.target.value),
                                    })
                                  }
                                  className="h-1.5 flex-1 cursor-pointer accent-purple-600"
                                />
                                <span className="w-12 text-right font-mono text-xs tabular-nums text-slate-700">
                                  {Math.round(browCfgPerf.deformationSensitivity * 100)}%
                                </span>
                                {Math.abs(browCfgPerf.deformationSensitivity - 1.0) > 0.02 && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      handleUpdateEyebrowConfig({ deformationSensitivity: 1.0 })
                                    }
                                    className="rounded-md border border-slate-200 bg-white px-2 py-0.5 text-[11px] font-medium text-slate-600 hover:bg-slate-100 cursor-pointer whitespace-nowrap"
                                  >
                                    Reset
                                  </button>
                                )}
                              </div>
                            </div>

                            <div className="flex flex-wrap items-center justify-between gap-3">
                              <div>
                                <label
                                  htmlFor="perf-brow-closure-coupling"
                                  className="text-xs font-medium text-slate-800 whitespace-nowrap"
                                >
                                  Closure → Brow Coupling (眼帘闭合联动眉毛)
                                </label>
                                <p className="text-[11px] text-slate-500">
                                  Follow-down strength during blinks &amp; eyelid closure
                                </p>
                              </div>
                              <div className="flex flex-1 min-w-[190px] max-w-xs items-center gap-2.5">
                                <input
                                  id="perf-brow-closure-coupling"
                                  type="range"
                                  min={0}
                                  max={2.0}
                                  step={0.05}
                                  value={browCfgPerf.closureCoupling}
                                  onChange={(e) =>
                                    handleUpdateEyebrowConfig({
                                      closureCoupling: Number(e.target.value),
                                    })
                                  }
                                  className="h-1.5 flex-1 cursor-pointer accent-purple-600"
                                />
                                <span className="w-12 text-right font-mono text-xs tabular-nums text-slate-700">
                                  {Math.round(browCfgPerf.closureCoupling * 100)}%
                                </span>
                                {Math.abs(
                                  browCfgPerf.closureCoupling - DEFAULT_EYEBROW_CONFIG.closureCoupling
                                ) > 0.02 && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      handleUpdateEyebrowConfig({
                                        closureCoupling: DEFAULT_EYEBROW_CONFIG.closureCoupling,
                                      })
                                    }
                                    className="rounded-md border border-slate-200 bg-white px-2 py-0.5 text-[11px] font-medium text-slate-600 hover:bg-slate-100 cursor-pointer whitespace-nowrap"
                                  >
                                    Reset
                                  </button>
                                )}
                              </div>
                            </div>

                            <div className="flex flex-wrap items-center justify-between gap-3">
                              <div>
                                <label
                                  htmlFor="perf-glabella-tightness"
                                  className="text-xs font-medium text-slate-800 whitespace-nowrap"
                                >
                                  Glabella &amp; Nasal Root Tightness (眉心/鼻顶收紧褶皱紧度)
                                </label>
                                <p className="text-[11px] text-slate-500">
                                  Procerus &amp; corrugator nasal-bridge skin tightening and subtle creases when angry/furrowed
                                </p>
                              </div>
                              <div className="flex flex-1 min-w-[190px] max-w-xs items-center gap-2.5">
                                <input
                                  id="perf-glabella-tightness"
                                  type="range"
                                  min={0}
                                  max={2.0}
                                  step={0.05}
                                  value={browCfgPerf.glabellaTightness ?? 1.0}
                                  onChange={(e) =>
                                    handleUpdateEyebrowConfig({
                                      glabellaTightness: Number(e.target.value),
                                    })
                                  }
                                  className="h-1.5 flex-1 cursor-pointer accent-purple-600"
                                  title="Controls how strongly procerus & corrugator tighten skin above the nasal root and form micro-creases"
                                />
                                <span className="w-12 text-right font-mono text-xs tabular-nums text-slate-700">
                                  {Math.round((browCfgPerf.glabellaTightness ?? 1.0) * 100)}%
                                </span>
                                {Math.abs(
                                  (browCfgPerf.glabellaTightness ?? 1.0) -
                                    (DEFAULT_EYEBROW_CONFIG.glabellaTightness ?? 1.0)
                                ) > 0.02 && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      handleUpdateEyebrowConfig({
                                        glabellaTightness: DEFAULT_EYEBROW_CONFIG.glabellaTightness ?? 1.0,
                                      })
                                    }
                                    className="rounded-md border border-slate-200 bg-white px-2 py-0.5 text-[11px] font-medium text-slate-600 hover:bg-slate-100 cursor-pointer whitespace-nowrap"
                                  >
                                    Reset
                                  </button>
                                )}
                              </div>
                            </div>

                            <div className="flex flex-wrap items-center justify-between gap-3">
                              <div>
                                <label
                                  htmlFor="perf-periocular-tension"
                                  className="text-xs font-medium text-slate-800 whitespace-nowrap"
                                >
                                  Periocular Orbicularis Tension (眼周轮匝肌联动紧度)
                                </label>
                                <p className="text-[11px] text-slate-500">
                                  Outer-corner compression, Duchenne lower-lid cushion &amp; upper orbital hood linkage
                                </p>
                              </div>
                              <div className="flex flex-1 min-w-[190px] max-w-xs items-center gap-2.5">
                                <input
                                  id="perf-periocular-tension"
                                  type="range"
                                  min={0}
                                  max={2.0}
                                  step={0.05}
                                  value={browCfgPerf.periocularTension ?? 1.0}
                                  onChange={(e) =>
                                    handleUpdateEyebrowConfig({
                                      periocularTension: Number(e.target.value),
                                    })
                                  }
                                  className="h-1.5 flex-1 cursor-pointer accent-purple-600"
                                  title="Controls orbicularis oculi lateral canthus compression, lower-lid smile bulge, and supraorbital hood linkage"
                                />
                                <span className="w-12 text-right font-mono text-xs tabular-nums text-slate-700">
                                  {Math.round((browCfgPerf.periocularTension ?? 1.0) * 100)}%
                                </span>
                                {Math.abs(
                                  (browCfgPerf.periocularTension ?? 1.0) -
                                    (DEFAULT_EYEBROW_CONFIG.periocularTension ?? 1.0)
                                ) > 0.02 && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      handleUpdateEyebrowConfig({
                                        periocularTension: DEFAULT_EYEBROW_CONFIG.periocularTension ?? 1.0,
                                      })
                                    }
                                    className="rounded-md border border-slate-200 bg-white px-2 py-0.5 text-[11px] font-medium text-slate-600 hover:bg-slate-100 cursor-pointer whitespace-nowrap"
                                  >
                                    Reset
                                  </button>
                                )}
                              </div>
                            </div>

                            <div className="flex flex-wrap items-center justify-between gap-3">
                              <div>
                                <div className="text-xs font-medium text-slate-800 whitespace-nowrap">
                                  Speech Eyebrow Motion (说话眉毛肌肉微动)
                                </div>
                                <p className="text-[11px] text-slate-500">
                                  Dynamic frontalis bounce &amp; prosody wave while talking (disabled by default to avoid blinking conflict)
                                </p>
                              </div>
                              <button
                                type="button"
                                onClick={() =>
                                  handleUpdateEyebrowConfig({
                                    speechProsodyMotion: !browCfgPerf.speechProsodyMotion,
                                  })
                                }
                                className={`rounded-md border px-3 py-1 text-xs font-medium transition-colors cursor-pointer ${
                                  Boolean(browCfgPerf.speechProsodyMotion)
                                    ? 'border-purple-600 bg-purple-600 text-white'
                                    : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-100'
                                }`}
                              >
                                {Boolean(browCfgPerf.speechProsodyMotion) ? 'Enabled' : 'Disabled (默认禁止)'}
                              </button>
                            </div>

                            <div className="flex flex-wrap items-center justify-between gap-3">
                              <div>
                                <div className="text-xs font-medium text-slate-800 whitespace-nowrap">
                                  Sub-Brow &amp; Lid Muscle Warp (眉下眼帘肌肉微动形变)
                                </div>
                                <p className="text-[11px] text-slate-500">
                                  Optional tissue stretch &amp; lid contour micro-deformation when brows &amp; eyelids link
                                </p>
                              </div>
                              <button
                                type="button"
                                onClick={() =>
                                  handleUpdateEyebrowConfig({
                                    subBrowMuscleDeform: !browCfgPerf.subBrowMuscleDeform,
                                  })
                                }
                                className={`rounded-md border px-3 py-1 text-xs font-medium transition-colors cursor-pointer ${
                                  Boolean(browCfgPerf.subBrowMuscleDeform)
                                    ? 'border-purple-600 bg-purple-600 text-white'
                                    : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-100'
                                }`}
                              >
                                {Boolean(browCfgPerf.subBrowMuscleDeform) ? 'Enabled' : 'Disabled'}
                              </button>
                            </div>

                            <div className="flex flex-wrap items-center justify-between gap-3">
                              <div>
                                <div className="text-xs font-medium text-slate-800 whitespace-nowrap">
                                  Forehead Emotion Wrinkles (额头情绪褶皱)
                                </div>
                                <p className="text-[11px] text-slate-500">
                                  Optional forehead &amp; glabella creases during surprise, anger, worry, or sadness
                                </p>
                              </div>
                              <div className="flex flex-wrap items-center gap-2.5">
                                {browCfgPerf.foreheadWrinkles && (
                                  <div className="flex items-center gap-2">
                                    <label
                                      htmlFor="perf-forehead-wrinkle-intensity"
                                      className="text-[11px] font-medium text-slate-600 whitespace-nowrap"
                                    >
                                      Depth
                                    </label>
                                    <input
                                      id="perf-forehead-wrinkle-intensity"
                                      type="range"
                                      min={0.2}
                                      max={2.0}
                                      step={0.05}
                                      value={browCfgPerf.foreheadWrinkleIntensity ?? 1.0}
                                      onChange={(e) =>
                                        handleUpdateEyebrowConfig({
                                          foreheadWrinkleIntensity: Number(e.target.value),
                                        })
                                      }
                                      className="h-1.5 w-24 cursor-pointer accent-purple-600"
                                    />
                                    <span className="w-10 text-right font-mono text-xs tabular-nums text-slate-700">
                                      {Math.round((browCfgPerf.foreheadWrinkleIntensity ?? 1.0) * 100)}%
                                    </span>
                                  </div>
                                )}
                                <button
                                  type="button"
                                  onClick={() =>
                                    handleUpdateEyebrowConfig({
                                      foreheadWrinkles: !browCfgPerf.foreheadWrinkles,
                                    })
                                  }
                                  className={`rounded-md border px-3 py-1 text-xs font-medium transition-colors cursor-pointer ${
                                    browCfgPerf.foreheadWrinkles
                                      ? 'border-purple-600 bg-purple-600 text-white'
                                      : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-100'
                                  }`}
                                >
                                  {browCfgPerf.foreheadWrinkles ? 'Enabled' : 'Disabled'}
                                </button>
                              </div>
                            </div>

                            {/* Eye & Gaze Dynamics card */}
                            <div className="mt-4 border-t border-slate-100 pt-4">
                              <div className="flex flex-wrap items-center justify-between gap-3 mb-2.5">
                                <div>
                                  <div className="flex items-center gap-2">
                                    <span className="text-xs font-semibold text-slate-800">
                                      Eye &amp; Gaze Dynamics (眼神与眼球运动规律)
                                    </span>
                                    <span className="rounded bg-purple-50 px-1.5 py-0.5 text-[10px] font-medium text-purple-700">
                                      {getEyeMotionConfig(landmarks).preset}
                                    </span>
                                  </div>
                                  <p className="text-[11px] text-slate-500">
                                    Parametric saccades, VOR head stabilization, pupil reactivity, tear glisten &amp; gaze wandering
                                  </p>
                                </div>
                                <div className="flex items-center gap-2">
                                  <button
                                    type="button"
                                    onClick={handleResetEyeMotionConfig}
                                    className="rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-600 hover:bg-slate-100 cursor-pointer"
                                  >
                                    Reset
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      const cur = getEyeMotionConfig(landmarks);
                                      handleUpdateEyeMotionConfig({ enabled: !cur.enabled });
                                    }}
                                    className={`rounded-md border px-3 py-1 text-xs font-medium transition-colors cursor-pointer ${
                                      getEyeMotionConfig(landmarks).enabled !== false
                                        ? 'border-purple-600 bg-purple-600 text-white'
                                        : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-100'
                                    }`}
                                  >
                                    {getEyeMotionConfig(landmarks).enabled !== false ? 'Enabled' : 'Disabled'}
                                  </button>
                                </div>
                              </div>

                              {/* Presets Row */}
                              <div className="grid grid-cols-3 sm:grid-cols-6 gap-1.5 mb-3">
                                {[
                                  { id: 'natural' as const, label: '自然灵动' },
                                  { id: 'lively' as const, label: '活泼灵动' },
                                  { id: 'calm' as const, label: '沉稳温润' },
                                  { id: 'focused' as const, label: '锐利专注' },
                                  { id: 'shy' as const, label: '害羞闪躲' },
                                  { id: 'minimal' as const, label: '极简锁定' },
                                ].map((p) => {
                                  const cfg = getEyeMotionConfig(landmarks);
                                  const isActive = cfg.preset === p.id;
                                  return (
                                    <button
                                      key={p.id}
                                      type="button"
                                      onClick={() => handleApplyEyeMotionPreset(p.id)}
                                      className={`rounded px-1.5 py-1 text-center text-[11px] font-medium transition-colors cursor-pointer ${
                                        isActive
                                          ? 'bg-purple-600 text-white shadow-xs'
                                          : 'bg-slate-50 text-slate-700 hover:bg-slate-100 border border-slate-200/80'
                                      }`}
                                    >
                                      {p.label}
                                    </button>
                                  );
                                })}
                              </div>

                              {/* Sliders Grid */}
                              {getEyeMotionConfig(landmarks).enabled !== false && (
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-2.5 bg-slate-50/70 p-3 rounded-lg border border-slate-100">
                                  {[
                                    { key: 'saccadeIntensity' as const, label: '跳动幅度 (Saccade)', min: 0, max: 2.2, step: 0.05 },
                                    { key: 'saccadeFrequency' as const, label: '探索频率 (Cadence)', min: 0.25, max: 2.5, step: 0.05 },
                                    { key: 'saccadeSpeed' as const, label: '跳动速度 (Snap)', min: 0.4, max: 2.0, step: 0.05 },
                                    { key: 'gazeWanderRange' as const, label: '漫游范围 (Wander)', min: 0, max: 2.0, step: 0.05 },
                                    { key: 'eyeContactLock' as const, label: '视线对视锁定 (Lock)', min: 0, max: 1.5, step: 0.05 },
                                    { key: 'vorStabilization' as const, label: '前庭眼反射 VOR', min: 0, max: 1.5, step: 0.05 },
                                    { key: 'eyelidGazeFollow' as const, label: '眼睑随视线起伏', min: 0, max: 1.5, step: 0.05 },
                                    { key: 'pupilReactivity' as const, label: '瞳孔光反射与 hippus', min: 0, max: 2.0, step: 0.05 },
                                    { key: 'catchlightLiveliness' as const, label: '高光及泪膜水光', min: 0, max: 2.0, step: 0.05 },
                                    { key: 'blinkRate' as const, label: '眨眼频率 (Blink)', min: 0.2, max: 2.5, step: 0.05 },
                                  ].map((slider) => {
                                    const cfg = getEyeMotionConfig(landmarks);
                                    const val = cfg[slider.key];
                                    return (
                                      <div key={slider.key} className="flex items-center justify-between gap-2">
                                        <label className="text-[11px] font-medium text-slate-600 truncate">
                                          {slider.label}
                                        </label>
                                        <div className="flex items-center gap-2">
                                          <input
                                            type="range"
                                            min={slider.min}
                                            max={slider.max}
                                            step={slider.step}
                                            value={val}
                                            onChange={(e) =>
                                              handleUpdateEyeMotionConfig({
                                                [slider.key]: Number(e.target.value),
                                                preset: 'natural',
                                              })
                                            }
                                            className="h-1.5 w-24 sm:w-28 cursor-pointer accent-purple-600"
                                          />
                                          <span className="w-10 text-right font-mono text-[11px] tabular-nums text-slate-700">
                                            {Math.round(val * 100)}%
                                          </span>
                                        </div>
                                      </div>
                                    );
                                  })}
                                </div>
                              )}
                            </div>
                          </>
                        );
                      })()}
                    </div>

                    <div className="mt-3.5 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-3.5">
                      <div>
                        <div className="flex items-center gap-1.5">
                          <label
                            htmlFor="performance-avatar-scale"
                            className="text-xs font-medium text-slate-800 whitespace-nowrap"
                          >
                            Dwarf &amp; Stature (身形缩放)
                          </label>
                          {avatarScale < 0.99 && (
                            <span className="rounded bg-indigo-50 px-1.5 py-0.5 text-[10px] font-semibold text-indigo-700">
                              Dwarf ({Math.round(avatarScale * 100)}%)
                            </span>
                          )}
                        </div>
                        <p className="text-[11px] text-slate-500">
                          Scale avatar into miniature dwarf proportions
                        </p>
                      </div>
                      <div className="flex flex-1 min-w-[200px] sm:min-w-[220px] max-w-sm flex-col gap-2">
                        <div className="grid grid-cols-2 sm:flex sm:items-center gap-1.5">
                          {[
                            { s: 1.0, l: '100%' },
                            { s: 0.65, l: '65% 矮人' },
                            { s: 0.45, l: '45% 袖珍' },
                            { s: 1.15, l: '115% 特写' },
                          ].map((p) => (
                            <button
                              key={p.s}
                              type="button"
                              onClick={() => {
                                setAvatarScale(p.s);
                                setAvatarScaleInput(p.s.toFixed(2));
                              }}
                              className={`flex-1 min-h-[32px] sm:min-h-0 rounded px-1.5 py-1 sm:py-0.5 text-center text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
                                Math.abs(avatarScale - p.s) < 0.02
                                  ? 'bg-indigo-600 text-white'
                                  : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                              }`}
                            >
                              {p.l}
                            </button>
                          ))}
                        </div>
                        <div className="flex items-center gap-2">
                          <input
                            id="performance-avatar-scale"
                            type="range"
                            min={0.35}
                            max={1.3}
                            step={0.05}
                            value={avatarScale}
                            onChange={(e) => {
                              const s = Math.round(Number(e.target.value) * 100) / 100;
                              setAvatarScale(s);
                              setAvatarScaleInput(s.toFixed(2));
                            }}
                            className="h-1.5 flex-1 cursor-pointer accent-indigo-600"
                            title="Scale avatar down into dwarf or enlarge"
                          />
                          <span className="w-12 text-right font-mono text-xs tabular-nums text-slate-700">
                            {Math.round(avatarScale * 100)}%
                          </span>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Group B: Scene VFX Overlay */}
                  <div className="py-5">
                    <div className="mb-2.5 flex items-center justify-between gap-2">
                      <span className="flex items-center gap-1.5 text-xs font-semibold text-slate-800">
                        <Sparkles className="h-3.5 w-3.5 text-blue-600" />
                        Special Effects (VFX)
                      </span>
                      <span className="text-[11px] font-medium text-slate-500">
                        {vfxMode === 'auto-emotion'
                          ? `Auto (${avatarExpression})`
                          : vfxMode}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5 text-xs">
                      {(
                        [
                          { id: 'none', label: 'None' },
                          { id: 'auto-emotion', label: 'Auto Match' },
                          { id: 'hearts', label: 'Hearts' },
                          { id: 'blush-glow', label: 'Blush' },
                          { id: 'anger-vein', label: 'Anger Vein' },
                          { id: 'teardrops', label: 'Teardrops' },
                          { id: 'sweatdrop', label: 'Sweatdrop' },
                          { id: 'shock-bolts', label: 'Shock Bolts' },
                          { id: 'thought-bulb', label: 'Idea Bulb' },
                          { id: 'stars-aura', label: 'Stars Aura' },
                          { id: 'fire', label: 'Fire Breath' },
                          { id: 'rolling-eyes', label: 'Roll Eyes' },
                          { id: 'laser-eyes', label: 'Laser Eyes' },
                          { id: 'sparkles', label: 'Sparkles' },
                        ] as const
                      ).map((vfx) => (
                        <button
                          key={vfx.id}
                          type="button"
                          onClick={() => setVfxMode(vfx.id)}
                          className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                            vfxMode === vfx.id
                              ? vfx.id === 'auto-emotion'
                                ? 'bg-emerald-600 text-white'
                                : 'bg-blue-600 text-white'
                              : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                          }`}
                        >
                          {vfx.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Group C1: Custom Stage Background & Modal Border Transparency */}
                  <div className="border-t border-slate-100 py-5 space-y-4">
                    <div>
                      <span className="text-xs font-semibold text-slate-800">
                        舞台自定义背景图片 (Custom Stage Background)
                      </span>
                      <p className="text-[11px] text-slate-500">
                        上传任意图片作为实时舞台背景（支持任何场景壁纸）
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <label className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer shadow-xs">
                        <Upload className="h-3.5 w-3.5 text-blue-600" />
                        <span>选择背景图片</span>
                        <input
                          type="file"
                          accept="image/*"
                          className="hidden"
                          onChange={(e) => {
                            const file = e.target.files?.[0];
                            if (file) {
                              const reader = new FileReader();
                              reader.onload = (ev) => {
                                const url = ev.target?.result as string;
                                if (url) {
                                  setCustomStageBgUrl(url);
                                  try {
                                    localStorage.setItem('voxframe-custom-stage-bg', url);
                                  } catch {}
                                }
                              };
                              reader.readAsDataURL(file);
                            }
                          }}
                        />
                      </label>
                      {customStageBgUrl && (
                        <button
                          type="button"
                          onClick={() => {
                            setCustomStageBgUrl(null);
                            try {
                              localStorage.removeItem('voxframe-custom-stage-bg');
                            } catch {}
                          }}
                          className="inline-flex items-center gap-1 rounded-md border border-red-200 bg-red-50 px-2.5 py-1.5 text-xs font-medium text-red-700 hover:bg-red-100 cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          <span>移除背景</span>
                        </button>
                      )}
                      {customStageBgUrl && (
                        <span className="text-[11px] font-medium text-emerald-600">
                          ✓ 已应用自定义背景
                        </span>
                      )}
                    </div>

                    <div className="pt-2">
                      <div className="flex items-center justify-between gap-2 mb-1.5">
                        <span className="text-xs font-semibold text-slate-800">
                          弹窗边框透明度 (Pop-up Window Border Transparency)
                        </span>
                        <span className="font-mono text-xs tabular-nums text-slate-600">
                          {Math.round(modalBorderTransparency * 100)}%
                        </span>
                      </div>
                      <div className="flex items-center gap-3">
                        <input
                          type="range"
                          min={0}
                          max={1}
                          step={0.05}
                          value={modalBorderTransparency}
                          onChange={(e) => setModalBorderTransparency(Number(e.target.value))}
                          className="h-1.5 flex-1 cursor-pointer accent-blue-600"
                        />
                        <div className="flex items-center gap-1">
                          {[
                            { v: 0.0, l: '实线' },
                            { v: 0.2, l: '微透' },
                            { v: 0.5, l: '半透' },
                            { v: 1.0, l: '全透' },
                          ].map((p) => (
                            <button
                              key={p.v}
                              type="button"
                              onClick={() => setModalBorderTransparency(p.v)}
                              className={`rounded px-2 py-0.5 text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
                                Math.abs(modalBorderTransparency - p.v) < 0.05
                                  ? 'bg-blue-600 text-white'
                                  : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                              }`}
                            >
                              {p.l}
                            </button>
                          ))}
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Group C: Heartbeat & Speech Gestures */}
                  <div className="grid grid-cols-1 gap-4 py-5 sm:grid-cols-2">
                    <div className="space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => setHeartbeatEnabled((v) => !v)}
                          className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                            heartbeatEnabled
                              ? 'bg-slate-900 text-white hover:bg-slate-800'
                              : 'border border-slate-200 bg-white text-slate-600 hover:bg-slate-100'
                          }`}
                        >
                          <HeartPulse className="h-3.5 w-3.5" />
                          Heartbeat {heartbeatEnabled ? 'On' : 'Off'}
                        </button>
                        <span
                          ref={liveBpmTextRef}
                          className="font-mono text-xs tabular-nums text-slate-600"
                        >
                          {heartbeatEnabled ? `${heartbeatBpm} BPM` : 'Paused'}
                        </span>
                      </div>
                      <input
                        aria-label="Heartbeat BPM"
                        type="range"
                        min={20}
                        max={115}
                        step={1}
                        disabled={!heartbeatEnabled}
                        value={heartbeatBpm}
                        onChange={(e) => setHeartbeatBpm(Number(e.target.value))}
                        className="h-1.5 w-full cursor-pointer disabled:opacity-40"
                      />
                    </div>

                    <div className="space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => setGesturesEnabled((v) => !v)}
                          className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                            gesturesEnabled
                              ? 'bg-slate-900 text-white hover:bg-slate-800'
                              : 'border border-slate-200 bg-white text-slate-600 hover:bg-slate-100'
                          }`}
                        >
                          <PersonStanding className="h-3.5 w-3.5" />
                          Pose &amp; Gestures {gesturesEnabled ? 'On' : 'Off'}
                        </button>
                        <span className="font-mono text-xs tabular-nums text-slate-600">
                          {gestureIntensity.toFixed(1)}x
                        </span>
                      </div>
                      <input
                        aria-label="Gesture Intensity"
                        type="range"
                        min={0.4}
                        max={1.6}
                        step={0.1}
                        disabled={!gesturesEnabled}
                        value={gestureIntensity}
                        onChange={(e) => setGestureIntensity(Number(e.target.value))}
                        className="h-1.5 w-full cursor-pointer disabled:opacity-40"
                      />
                      <p ref={activeGestureLabelRef} className="truncate text-[11px] text-slate-500">
                        {gesturesEnabled
                          ? isLive
                            ? 'Conversational · Natural Sway'
                            : 'Sentence-synced'
                          : 'Static'}
                      </p>
                    </div>
                  </div>

                  {/* 2D Body Rig, 21-Keypoint Hands & Semantic Gestures */}
                  <div className="py-5 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2 text-xs">
                        <Hand className="h-4 w-4 text-blue-600" />
                        <span className="font-semibold text-slate-800">
                          2D Body Rig &amp; 21-Pt Hands
                        </span>
                        <span className="font-mono text-[11px] text-slate-500">
                          ·{' '}
                          {bodyRig.source === 'gemini-vision'
                            ? `${Math.round(bodyRig.overallConfidence * 100)}% AI Rig`
                            : bodyRig.source === 'manual'
                              ? 'Manual Rig'
                              : 'Auto Fallback'}
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5">
                        <button
                          type="button"
                          onClick={handleDetectBodyRig}
                          disabled={isDetectingBodyRig}
                          className="inline-flex items-center gap-1.5 rounded-md bg-blue-600 px-2.5 py-1 text-[11px] font-medium text-white transition-colors hover:bg-blue-700 disabled:opacity-50 cursor-pointer whitespace-nowrap"
                        >
                          <RefreshCw
                            className={`h-3 w-3 ${isDetectingBodyRig ? 'animate-spin' : ''}`}
                          />
                          {isDetectingBodyRig ? 'Detecting Rig...' : 'Detect Body & Hands'}
                        </button>

                        <button
                          type="button"
                          onClick={() => {
                            setAnchorOrganTab('body');
                            setAnchorEditTarget('body');
                            setSelectedAnchorKey(null);
                            if (!editingAnchors) {
                              setEditingAnchors(true);
                            }
                          }}
                          className="rounded-md border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100 cursor-pointer whitespace-nowrap"
                        >
                          Edit IK Rig
                        </button>

                        <button
                          type="button"
                          onClick={() => {
                            setHandAnchorStudioSide('right');
                            setShowHandAnchorStudio(true);
                          }}
                          className="inline-flex items-center gap-1 rounded-md border border-blue-200 bg-blue-50 px-2.5 py-1 text-[11px] font-medium text-blue-700 hover:bg-blue-100 cursor-pointer whitespace-nowrap"
                        >
                          <Hand className="h-3 w-3" />
                          Hand Studio 手部锚点
                        </button>

                        <button
                          type="button"
                          onClick={() => setShowMotionStudio(true)}
                          className="inline-flex items-center gap-1 rounded-md border border-indigo-200 bg-indigo-50 px-2.5 py-1 text-[11px] font-medium text-indigo-700 hover:bg-indigo-100 cursor-pointer whitespace-nowrap"
                        >
                          <Film className="h-3 w-3" />
                          Motion Studio 动作编排
                        </button>

                        <button
                          type="button"
                          onClick={() => setShowBodySkeleton((v) => !v)}
                          className={`rounded-md px-2.5 py-1 text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
                            showBodySkeleton
                              ? 'bg-slate-900 text-white'
                              : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-100'
                          }`}
                        >
                          Bones {showBodySkeleton ? 'On' : 'Off'}
                        </button>

                        <button
                          type="button"
                          onClick={handleExportBodyRigJson}
                          className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100 cursor-pointer whitespace-nowrap"
                        >
                          <Download className="h-3 w-3" />
                          Export JSON
                        </button>
                      </div>
                    </div>

                    {bodyRigNotice && (
                      <p className="text-[11px] font-medium text-blue-700">
                        {bodyRigNotice}
                      </p>
                    )}

                    <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-medium text-slate-500">Parts:</span>
                        {(
                          [
                            { key: 'leftArm', label: 'L Arm' },
                            { key: 'leftHand', label: 'L Hand' },
                            { key: 'rightArm', label: 'R Arm' },
                            { key: 'rightHand', label: 'R Hand' },
                          ] as const
                        ).map((p) => {
                          const active = bodyRig.partVisibility[p.key];
                          return (
                            <button
                              key={p.key}
                              type="button"
                              onClick={() =>
                                setBodyRig((prev) => ({
                                  ...prev,
                                  partVisibility: {
                                    ...prev.partVisibility,
                                    [p.key]: !active,
                                  },
                                }))
                              }
                              className={`rounded-md px-2 py-0.5 font-medium transition-colors cursor-pointer ${
                                active
                                  ? 'bg-slate-800 text-white'
                                  : 'border border-slate-200 bg-white text-slate-400'
                              }`}
                            >
                              {p.label}
                            </button>
                          );
                        })}

                        {(
                          [
                            { key: 'leftLeg', label: 'L Leg' },
                            { key: 'rightLeg', label: 'R Leg' },
                          ] as const
                        ).map((legItem) => {
                          const curLeg = bodyRig.anchors[legItem.key];
                          const legActive = Boolean(curLeg?.visible);
                          return (
                            <button
                              key={legItem.key}
                              type="button"
                              onClick={() =>
                                setBodyRig((prev) => {
                                  const existing = prev.anchors[legItem.key];
                                  const fbLeg =
                                    existing ??
                                    buildDefaultBodyRigFromFace(landmarks).anchors[legItem.key];
                                  if (!fbLeg) return prev;
                                  return {
                                    ...prev,
                                    anchors: {
                                      ...prev.anchors,
                                      [legItem.key]: {
                                        ...fbLeg,
                                        visible: !legActive,
                                        confidence: Math.max(0.75, fbLeg.confidence),
                                      },
                                    },
                                  };
                                })
                              }
                              className={`rounded-md px-2 py-0.5 font-medium transition-colors cursor-pointer ${
                                legActive
                                  ? 'bg-emerald-700 text-white'
                                  : 'border border-slate-200 bg-white text-slate-400'
                              }`}
                            >
                              {legItem.label}
                            </button>
                          );
                        })}

                        <button
                          type="button"
                          onClick={() =>
                            setBodyRig((prev) => ({
                              ...prev,
                              anchors: {
                                ...prev.anchors,
                                leftArm: {
                                  ...prev.anchors.leftArm,
                                  zLayer:
                                    prev.anchors.leftArm.zLayer === 'behind-torso'
                                      ? 'front-of-torso'
                                      : 'behind-torso',
                                },
                              },
                            }))
                          }
                          className="rounded-md border border-slate-200 bg-white px-2 py-0.5 font-medium text-slate-600 hover:bg-slate-100 cursor-pointer"
                        >
                          L Depth: {bodyRig.anchors.leftArm.zLayer === 'behind-torso' ? 'Back' : 'Front'}
                        </button>

                        <button
                          type="button"
                          onClick={() =>
                            setBodyRig((prev) => ({
                              ...prev,
                              anchors: {
                                ...prev.anchors,
                                rightArm: {
                                  ...prev.anchors.rightArm,
                                  zLayer:
                                    prev.anchors.rightArm.zLayer === 'behind-torso'
                                      ? 'front-of-torso'
                                      : 'behind-torso',
                                },
                              },
                            }))
                          }
                          className="rounded-md border border-slate-200 bg-white px-2 py-0.5 font-medium text-slate-600 hover:bg-slate-100 cursor-pointer"
                        >
                          R Depth: {bodyRig.anchors.rightArm.zLayer === 'behind-torso' ? 'Back' : 'Front'}
                        </button>
                      </div>

                      <button
                        type="button"
                        onClick={() => setShowExternalDrivePanel((v) => !v)}
                        className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 font-medium transition-colors cursor-pointer ${
                          externalDriveFrame || showExternalDrivePanel
                            ? 'bg-blue-600 text-white'
                            : 'border border-slate-200 bg-white text-slate-600 hover:bg-slate-100'
                        }`}
                      >
                        <Code2 className="h-3 w-3" />
                        External Motion JSON
                      </button>
                    </div>

                    {/* Bone Binding Mode & Custom Skinning Weights */}
                    <div className="rounded-lg border border-slate-200/80 bg-slate-50/80 p-2.5 space-y-2 text-[11px]">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5">
                          <span className="font-medium text-slate-600">Binding Mode:</span>
                          {(
                            [
                              { id: 'unified-mesh', label: 'Unified Mesh (合并蒙皮)' },
                              { id: 'hierarchical-child-of', label: 'Child Of Spine (子级约束)' },
                            ] as const
                          ).map((m) => {
                            const active = (bodyRig.bindingMode ?? 'unified-mesh') === m.id;
                            return (
                              <button
                                key={m.id}
                                type="button"
                                onClick={() =>
                                  setBodyRig((prev) => ({
                                    ...prev,
                                    bindingMode: m.id,
                                  }))
                                }
                                className={`rounded-md px-2 py-0.5 font-medium transition-colors cursor-pointer ${
                                  active
                                    ? 'bg-slate-900 text-white'
                                    : 'border border-slate-200 bg-white text-slate-600 hover:bg-slate-100'
                                }`}
                              >
                                {m.label}
                              </button>
                            );
                          })}
                        </div>

                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() =>
                              setBodyRig((prev) => ({
                                ...prev,
                                anchors: {
                                  ...prev.anchors,
                                  leftArm: {
                                    ...prev.anchors.leftArm,
                                    upperArmEdge: deriveDefaultUpperArmEdgePoint(
                                      prev.anchors.leftArm,
                                      prev.anchors.neck,
                                      prev.anchors.chestCenter,
                                      prev.anchors.rightArm.shoulder
                                    ),
                                    armpit: deriveDefaultArmpitPoint(
                                      prev.anchors.leftArm,
                                      prev.anchors.chestCenter,
                                      prev.anchors.rightArm.shoulder
                                    ),
                                  },
                                  rightArm: {
                                    ...prev.anchors.rightArm,
                                    upperArmEdge: deriveDefaultUpperArmEdgePoint(
                                      prev.anchors.rightArm,
                                      prev.anchors.neck,
                                      prev.anchors.chestCenter,
                                      prev.anchors.leftArm.shoulder
                                    ),
                                    armpit: deriveDefaultArmpitPoint(
                                      prev.anchors.rightArm,
                                      prev.anchors.chestCenter,
                                      prev.anchors.leftArm.shoulder
                                    ),
                                  },
                                },
                              }))
                            }
                            className="rounded-md border border-slate-200 bg-white px-2 py-0.5 font-medium text-amber-700 hover:bg-amber-50 cursor-pointer"
                          >
                            Reset Shoulder Edges
                          </button>

                          <button
                            type="button"
                            onClick={() =>
                              setBodyRig((prev) => ({
                                ...prev,
                                bindingMode: 'unified-mesh',
                                childOfSpineWeight: 1.0,
                                skinningBlendWidth: 0.28,
                                customSkinningWeights: {
                                  shoulderAnchorFalloff: 0.22,
                                  elbowFalloff: 0.28,
                                  wristFalloff: 0.32,
                                  torsoRootBlend: 0.65,
                                },
                              }))
                            }
                            className="rounded-md border border-slate-200 bg-white px-2 py-0.5 font-medium text-slate-500 hover:bg-slate-100 cursor-pointer"
                          >
                            Reset Weights
                          </button>
                        </div>
                      </div>

                      <div className="grid grid-cols-2 sm:grid-cols-3 gap-x-3 gap-y-1.5">
                        <label className="space-y-0.5">
                          <div className="flex justify-between text-[10px] text-slate-600">
                            <span>Child-Of Spine</span>
                            <span className="font-mono">
                              {(bodyRig.childOfSpineWeight ?? 1.0).toFixed(2)}
                            </span>
                          </div>
                          <input
                            type="range"
                            min={0}
                            max={1}
                            step={0.05}
                            value={bodyRig.childOfSpineWeight ?? 1.0}
                            onChange={(e) =>
                              setBodyRig((prev) => ({
                                ...prev,
                                childOfSpineWeight: Number(e.target.value),
                              }))
                            }
                            className="h-1 w-full cursor-pointer"
                          />
                        </label>

                        <label className="space-y-0.5">
                          <div className="flex justify-between text-[10px] text-slate-600">
                            <span>Torso Root Blend</span>
                            <span className="font-mono">
                              {(bodyRig.customSkinningWeights?.torsoRootBlend ?? 0.65).toFixed(2)}
                            </span>
                          </div>
                          <input
                            type="range"
                            min={0}
                            max={1}
                            step={0.05}
                            value={bodyRig.customSkinningWeights?.torsoRootBlend ?? 0.65}
                            onChange={(e) => {
                              const val = Number(e.target.value);
                              setBodyRig((prev) => ({
                                ...prev,
                                customSkinningWeights: {
                                  ...prev.customSkinningWeights,
                                  torsoRootBlend: val,
                                },
                              }));
                            }}
                            className="h-1 w-full cursor-pointer"
                          />
                        </label>

                        <label className="space-y-0.5">
                          <div className="flex justify-between text-[10px] text-slate-600">
                            <span>Shoulder Falloff</span>
                            <span className="font-mono">
                              {(bodyRig.customSkinningWeights?.shoulderAnchorFalloff ?? 0.22).toFixed(2)}
                            </span>
                          </div>
                          <input
                            type="range"
                            min={0.05}
                            max={0.6}
                            step={0.02}
                            value={bodyRig.customSkinningWeights?.shoulderAnchorFalloff ?? 0.22}
                            onChange={(e) => {
                              const val = Number(e.target.value);
                              setBodyRig((prev) => ({
                                ...prev,
                                customSkinningWeights: {
                                  ...prev.customSkinningWeights,
                                  shoulderAnchorFalloff: val,
                                },
                              }));
                            }}
                            className="h-1 w-full cursor-pointer"
                          />
                        </label>

                        <label className="space-y-0.5">
                          <div className="flex justify-between text-[10px] text-slate-600">
                            <span>Elbow Falloff</span>
                            <span className="font-mono">
                              {(
                                bodyRig.customSkinningWeights?.elbowFalloff ??
                                bodyRig.skinningBlendWidth
                              ).toFixed(2)}
                            </span>
                          </div>
                          <input
                            type="range"
                            min={0.08}
                            max={0.7}
                            step={0.02}
                            value={
                              bodyRig.customSkinningWeights?.elbowFalloff ??
                              bodyRig.skinningBlendWidth
                            }
                            onChange={(e) => {
                              const val = Number(e.target.value);
                              setBodyRig((prev) => ({
                                ...prev,
                                skinningBlendWidth: Math.max(0.1, Math.min(0.5, val)),
                                customSkinningWeights: {
                                  ...prev.customSkinningWeights,
                                  elbowFalloff: val,
                                },
                              }));
                            }}
                            className="h-1 w-full cursor-pointer"
                          />
                        </label>

                        <label className="space-y-0.5">
                          <div className="flex justify-between text-[10px] text-slate-600">
                            <span>Wrist Falloff</span>
                            <span className="font-mono">
                              {(
                                bodyRig.customSkinningWeights?.wristFalloff ??
                                bodyRig.skinningBlendWidth * 1.15
                              ).toFixed(2)}
                            </span>
                          </div>
                          <input
                            type="range"
                            min={0.08}
                            max={0.7}
                            step={0.02}
                            value={
                              bodyRig.customSkinningWeights?.wristFalloff ??
                              bodyRig.skinningBlendWidth * 1.15
                            }
                            onChange={(e) => {
                              const val = Number(e.target.value);
                              setBodyRig((prev) => ({
                                ...prev,
                                customSkinningWeights: {
                                  ...prev.customSkinningWeights,
                                  wristFalloff: val,
                                },
                              }));
                            }}
                            className="h-1 w-full cursor-pointer"
                          />
                        </label>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setManualGestureOverride(null)}
                        className={`rounded-md px-2 py-1 text-[11px] font-medium transition-colors cursor-pointer ${
                          manualGestureOverride === null
                            ? 'bg-emerald-600 text-white'
                            : 'border border-slate-200 bg-white text-slate-600 hover:bg-slate-100'
                        }`}
                      >
                        Auto Speech-Synced
                      </button>
                      {(
                        [
                          { id: 'emphasis', label: 'Emphasis' },
                          { id: 'enumeration', label: 'Counting' },
                          { id: 'question', label: 'Question' },
                          { id: 'negation', label: 'Negation' },
                          { id: 'pointing', label: 'Pointing' },
                          { id: 'thinking', label: 'Chin-Touch' },
                          { id: 'invitation', label: 'Invitation' },
                          { id: 'size-degree', label: 'Size/Degree' },
                          { id: 'excitement', label: 'Excitement' },
                          { id: 'calm', label: 'Calm' },
                        ] as const
                      ).map((g) => (
                        <button
                          key={g.id}
                          type="button"
                          onClick={() => {
                            setGesturesEnabled(true);
                            setManualGestureOverride(g.id);
                          }}
                          title={INTENT_LABELS[g.id]}
                          className={`rounded-md px-2 py-1 text-[11px] font-medium transition-colors cursor-pointer ${
                            manualGestureOverride === g.id
                              ? 'bg-blue-600 text-white'
                              : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-100'
                          }`}
                        >
                          {g.label}
                        </button>
                      ))}
                    </div>

                    {/* Character Animation Player & Quick-Trigger */}
                    <div className="rounded-lg border border-slate-200/80 bg-slate-50/80 p-3 space-y-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5 text-xs">
                          <Play className="h-3.5 w-3.5 text-indigo-600" />
                          <span className="font-semibold text-slate-800">Character Rig Animations</span>
                          <span className="rounded bg-indigo-100 px-1.5 py-0.5 text-[10px] font-medium text-indigo-700">
                            {characterAnimations.length} Clips
                          </span>
                        </div>
                        <div className="flex items-center gap-1.5 text-[11px]">
                          <button
                            type="button"
                            onClick={() => setShowMotionStudio(true)}
                            className="inline-flex items-center gap-1 rounded border border-indigo-200 bg-indigo-50 px-2 py-0.5 font-medium text-indigo-700 hover:bg-indigo-100 cursor-pointer whitespace-nowrap"
                          >
                            <Sparkles className="h-3 w-3" />
                            动作编排 & AI Prompt 调试台
                          </button>
                          <button
                            type="button"
                            onClick={() => setAnimationLoopMode((v) => !v)}
                            className={`rounded px-2 py-0.5 font-medium transition-colors cursor-pointer ${
                              animationLoopMode ? 'bg-indigo-600 text-white' : 'border border-slate-200 bg-white text-slate-600'
                            }`}
                          >
                            Loop: {animationLoopMode ? 'On' : 'Once'}
                          </button>
                          {activeAnimationId && (
                            <button
                              type="button"
                              onClick={() => setActiveAnimationId(null)}
                              className="rounded border border-red-200 bg-red-50 px-2 py-0.5 font-medium text-red-600 hover:bg-red-100 cursor-pointer"
                            >
                              Stop
                            </button>
                          )}
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5">
                        {characterAnimations.map((anim) => {
                          const isPlaying = activeAnimationId === anim.id;
                          return (
                            <button
                              key={anim.id}
                              type="button"
                              onClick={() => {
                                if (isPlaying) {
                                  setActiveAnimationId(null);
                                } else {
                                  setActiveAnimationId(anim.id);
                                }
                              }}
                              title={`${anim.name} (${anim.durationSec.toFixed(1)}s, ${anim.keyframes.length} kfs)`}
                              className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-[11px] font-medium transition-colors cursor-pointer ${
                                isPlaying
                                  ? 'bg-indigo-600 text-white shadow-sm ring-1 ring-indigo-400'
                                  : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-100'
                              }`}
                            >
                              {isPlaying ? <Pause className="h-2.5 w-2.5 fill-current" /> : <Play className="h-2.5 w-2.5 fill-current" />}
                              {anim.name}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    {showExternalDrivePanel && (
                      <div className="rounded-lg bg-slate-50 p-3">
                        <div className="mb-1.5 flex items-center justify-between gap-2">
                          <span className="text-[11px] font-semibold text-slate-700">
                            External Keypoint / Motion Script Drive (0..1000 coords)
                          </span>
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={handleApplyExternalDriveJson}
                              className="rounded-md bg-blue-600 px-2.5 py-0.5 text-[11px] font-medium text-white hover:bg-blue-700 cursor-pointer"
                            >
                              Apply Drive
                            </button>
                            {externalDriveFrame && (
                              <button
                                type="button"
                                onClick={() => {
                                  setExternalDriveFrame(null);
                                  setManualGestureOverride(null);
                                }}
                                className="rounded-md border border-slate-200 bg-white px-2 py-0.5 text-[11px] font-medium text-slate-600 hover:bg-slate-100 cursor-pointer"
                              >
                                Clear
                              </button>
                            )}
                          </div>
                        </div>
                        <textarea
                          value={externalDriveJson}
                          onChange={(e) => setExternalDriveJson(e.target.value)}
                          rows={4}
                          className="w-full rounded-md border border-slate-200 bg-white p-2 font-mono text-[11px] text-slate-800 focus:border-blue-600 focus:outline-none"
                        />
                        {externalDriveError && (
                          <p className="mt-1 text-[11px] text-red-600">{externalDriveError}</p>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Limb / Tentacle / Body Motion */}
                  <div className="flex flex-wrap items-center justify-between gap-3 pt-5">
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setBodyMotionEnabled((v) => !v)}
                        aria-pressed={bodyMotionEnabled}
                        className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                          bodyMotionEnabled
                            ? 'bg-blue-600 text-white hover:bg-blue-700'
                            : 'border border-slate-200 bg-white text-slate-600 hover:bg-slate-100'
                        }`}
                      >
                        <Waves className="h-3.5 w-3.5" />
                        Limb Motion {bodyMotionEnabled ? 'On' : 'Off'}
                      </button>

                      <div className="flex items-center rounded-md border border-slate-200 bg-slate-50 p-0.5 text-[11px]">
                        {(
                          [
                            { id: 'tentacles', label: 'Tentacles' },
                            { id: 'sway', label: 'Sway' },
                            { id: 'bounce', label: 'Bounce' },
                          ] as const
                        ).map((m) => (
                          <button
                            key={m.id}
                            type="button"
                            onClick={() => {
                              setBodyMotionMode(m.id);
                              if (!bodyMotionEnabled) setBodyMotionEnabled(true);
                            }}
                            className={`rounded px-2 py-0.5 font-medium transition-colors cursor-pointer whitespace-nowrap ${
                              bodyMotionMode === m.id && bodyMotionEnabled
                                ? 'bg-white text-slate-900 shadow-2xs'
                                : 'text-slate-600 hover:text-slate-900'
                            }`}
                          >
                            {m.label}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      <span className="text-[11px] font-medium text-slate-500">Intensity</span>
                      <input
                        aria-label="Limb Motion Intensity"
                        type="range"
                        min={0.4}
                        max={1.6}
                        step={0.1}
                        disabled={!bodyMotionEnabled}
                        value={bodyMotionIntensity}
                        onChange={(e) => setBodyMotionIntensity(Number(e.target.value))}
                        className="h-1.5 w-24 cursor-pointer disabled:opacity-40"
                      />
                      <span className="w-8 text-right font-mono text-[11px] tabular-nums text-slate-600">
                        {bodyMotionIntensity.toFixed(1)}x
                      </span>
                    </div>
                  </div>
                </div>
              )}

              {/* Export Tab: 25fps CFR Synced MP4 Export & Sync Check */}
              {studioInspectorTab === 'export' && (
                <div className="p-5 space-y-5">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <h3 className="flex items-center gap-2 text-xs font-semibold text-slate-900">
                        <Film className="h-4 w-4 text-blue-600" />
                        25fps CFR Synced Export &amp; Sync Check
                      </h3>
                      <p className="mt-0.5 text-[11px] text-slate-500">
                        16kHz mono audio · frame count = round(duration × 25) · overlapped segments
                      </p>
                    </div>

                    <button
                      type="button"
                      onClick={handleExportSynced25fpsMp4}
                      disabled={
                        isSyncExporting ||
                        (!hasExportableAudio && !(audioMode === 'tts' && ttsText.trim()))
                      }
                      className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-medium text-white transition-colors hover:bg-blue-700 disabled:opacity-50 whitespace-nowrap cursor-pointer"
                    >
                      <Film className="h-3.5 w-3.5" />
                      {isSyncExporting ? 'Exporting 25fps MP4...' : 'Export 25fps MP4'}
                    </button>
                  </div>

                  <div className="grid grid-cols-1 gap-4 border-t border-slate-100 pt-3.5 sm:grid-cols-3">
                    <div>
                      <div className="flex items-center justify-between text-xs">
                        <label
                          htmlFor="audio-offset-sec"
                          className="font-medium text-slate-700"
                        >
                          Audio Offset
                        </label>
                        <span className="font-mono tabular-nums text-slate-900">
                          {audioOffsetSec >= 0 ? '+' : ''}
                          {audioOffsetSec.toFixed(2)}s
                        </span>
                      </div>
                      <input
                        id="audio-offset-sec"
                        type="range"
                        min={-0.5}
                        max={0.5}
                        step={0.01}
                        value={audioOffsetSec}
                        onChange={(e) => setAudioOffsetSec(Number(e.target.value))}
                        className="mt-2 h-1.5 w-full cursor-pointer"
                      />
                    </div>

                    <div>
                      <div className="flex items-center justify-between text-xs">
                        <label
                          htmlFor="segment-frames"
                          className="font-medium text-slate-700"
                        >
                          Segment Frames
                        </label>
                        <span className="font-mono tabular-nums text-slate-900">
                          {segmentFrames}f ({(segmentFrames / 25).toFixed(1)}s)
                        </span>
                      </div>
                      <input
                        id="segment-frames"
                        type="range"
                        min={25}
                        max={150}
                        step={25}
                        value={segmentFrames}
                        onChange={(e) => setSegmentFrames(Number(e.target.value))}
                        className="mt-2 h-1.5 w-full cursor-pointer"
                      />
                    </div>

                    <div>
                      <div className="flex items-center justify-between text-xs">
                        <label
                          htmlFor="overlap-frames"
                          className="font-medium text-slate-700"
                        >
                          Overlap Frames
                        </label>
                        <span className="font-mono tabular-nums text-slate-900">
                          {overlapFrames}f
                        </span>
                      </div>
                      <input
                        id="overlap-frames"
                        type="range"
                        min={0}
                        max={25}
                        step={5}
                        value={overlapFrames}
                        onChange={(e) => setOverlapFrames(Number(e.target.value))}
                        className="mt-2 h-1.5 w-full cursor-pointer"
                      />
                    </div>
                  </div>

                  {syncExportProgress && (
                    <p className="text-xs font-medium text-blue-700">
                      {syncExportProgress}
                    </p>
                  )}

                  {syncExportError && (
                    <p className="text-xs font-medium text-red-600">
                      {syncExportError}
                    </p>
                  )}

                  {syncExportResult && (
                    <div className="space-y-3 border-t border-slate-100 pt-4">
                      <video
                        key={syncExportResult.videoUrl}
                        src={syncExportResult.videoUrl}
                        controls
                        className="aspect-square w-full max-w-[260px] rounded-lg border border-slate-200 bg-black"
                      />

                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            handleShareVideo(
                              syncExportResult.videoUrl,
                              `voxframe-25fps-${selectedPresetId}.mp4`,
                              'video/mp4'
                            )
                          }
                          className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-700 whitespace-nowrap cursor-pointer"
                        >
                          <Share2 className="h-3.5 w-3.5" />
                          一键分享 MP4
                        </button>

                        <button
                          type="button"
                          onClick={() => handleDownloadFile(syncExportResult.videoUrl, `voxframe-25fps-${selectedPresetId}.mp4`)}
                          className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-800 whitespace-nowrap cursor-pointer"
                        >
                          <Download className="h-3.5 w-3.5" />
                          Download 25fps MP4
                        </button>

                        <button
                          type="button"
                          onClick={handleReMuxWithOffset}
                          disabled={isSyncExporting}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap cursor-pointer"
                        >
                          <RefreshCw className="h-3.5 w-3.5" />
                          Apply Offset ({audioOffsetSec >= 0 ? '+' : ''}
                          {audioOffsetSec.toFixed(2)}s)
                        </button>

                        <button
                          type="button"
                          onClick={handleRunSyncCheck}
                          disabled={isCheckingSync}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap cursor-pointer"
                        >
                          <RefreshCw
                            className={`h-3.5 w-3.5 ${isCheckingSync ? 'animate-spin' : ''}`}
                          />
                          Re-Check Sync Score
                        </button>
                      </div>

                      <div
                        className={`rounded-lg border p-3 text-xs ${
                          syncExportResult.syncReport.passed
                            ? 'border-emerald-200 bg-emerald-50/70 text-emerald-950'
                            : 'border-amber-200 bg-amber-50/70 text-amber-950'
                        }`}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-1.5 font-semibold">
                            {syncExportResult.syncReport.passed ? (
                              <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                            ) : (
                              <AlertTriangle className="h-4 w-4 text-amber-600" />
                            )}
                            <span>
                              {syncExportResult.syncReport.engine === 'syncnet-cli'
                                ? 'SyncNet Verification'
                                : 'Post-Mux A/V Sync Check (16kHz × 25fps Cross-Correlation)'}
                            </span>
                          </div>
                          <span className="font-mono font-semibold tabular-nums">
                            Confidence {syncExportResult.syncReport.confidenceScore.toFixed(2)} / 10
                          </span>
                        </div>

                        <div className="mt-2 grid grid-cols-2 gap-x-4 gap-y-1 font-mono text-[11px] tabular-nums sm:grid-cols-4">
                          <div>
                            FPS: {syncExportResult.syncReport.fps} CFR (
                            {syncExportResult.syncReport.isCfr25 ? 'OK' : 'Mismatch'})
                          </div>
                          <div>
                            Audio: {syncExportResult.syncReport.audioSampleRate}Hz /{' '}
                            {syncExportResult.syncReport.audioChannels}ch
                          </div>
                          <div>
                            Frames: {syncExportResult.syncReport.actualVideoFrames} /{' '}
                            {syncExportResult.syncReport.expectedVideoFrames}
                          </div>
                          <div>
                            Est. Offset:{' '}
                            {syncExportResult.syncReport.estimatedOffsetMs >= 0 ? '+' : ''}
                            {syncExportResult.syncReport.estimatedOffsetMs}ms (
                            {syncExportResult.syncReport.estimatedOffsetFrames}f)
                          </div>
                        </div>

                        <p className="mt-1.5 text-[11px] opacity-90">
                          {syncExportResult.syncReport.message}
                        </p>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
          )}
        </section>

        {/* Google Meet Broadcast Workspace & Guide (Setup Mode only) */}
        {stageMode === 'setup' && (
        <section
          id="meet"
          className="mt-8 grid grid-cols-1 items-stretch gap-5 lg:grid-cols-12"
        >
          <div className="lg:col-span-8">
            <Suspense fallback={null}>
              <MeetPanel
                isAvatarLive={isLive}
                onTogglePip={handleTogglePip}
                isPipActive={isPipActive}
              />
            </Suspense>
          </div>

          <div
            id="workflow"
            className="h-full rounded-xl border border-slate-200/90 bg-white p-6 lg:col-span-4"
          >
            <h2 className="text-base font-semibold text-slate-900">
              Broadcast in Google Meet
            </h2>
            <p className="mt-1 text-xs leading-relaxed text-slate-500">
              Present your animated human or animal avatar live in any meeting.
            </p>

            <ol className="mt-5 divide-y divide-slate-100 text-sm">
              <li className="pb-4">
                <div className="flex items-baseline gap-2.5">
                  <span className="font-mono text-xs font-semibold tabular-nums text-blue-600">
                    01
                  </span>
                  <h3 className="text-xs font-semibold text-slate-900">
                    Calibrate &amp; Start Video
                  </h3>
                </div>
                <p className="mt-1 pl-6 text-xs leading-relaxed text-slate-600">
                  Verify mouth and jaw anchors under Cast &amp; Calibration, then click Start Video to run live blinking, breathing, and lip sync.
                </p>
              </li>
              <li className="py-4">
                <div className="flex items-baseline gap-2.5">
                  <span className="font-mono text-xs font-semibold tabular-nums text-blue-600">
                    02
                  </span>
                  <h3 className="text-xs font-semibold text-slate-900">
                    Launch Your Meet Space
                  </h3>
                </div>
                <p className="mt-1 pl-6 text-xs leading-relaxed text-slate-600">
                  Sign in with Google, create a Google Meet room, and open the meeting link in a new browser tab.
                </p>
              </li>
              <li className="pt-4">
                <div className="flex items-baseline gap-2.5">
                  <span className="font-mono text-xs font-semibold tabular-nums text-blue-600">
                    03
                  </span>
                  <h3 className="text-xs font-semibold text-slate-900">
                    Share or Pop Out Avatar
                  </h3>
                </div>
                <p className="mt-1 pl-6 text-xs leading-relaxed text-slate-600">
                  Click Pop Out to float your live avatar video window, or use Google Meet&apos;s Present Tab option to broadcast the stage directly.
                </p>
              </li>
            </ol>
          </div>
        </section>
        )}
      </main>

      {/* Fixed Mobile Bottom Thumb-Zone Navigation Bar (Setup Mode only) */}
      {stageMode === 'setup' && (
      <nav
        aria-label="Mobile studio navigation"
        className="lg:hidden fixed inset-x-0 bottom-0 z-40 border-t border-slate-200/90 bg-white/95 backdrop-blur-md pb-[env(safe-area-inset-bottom)]"
      >
        <div className="grid h-14 grid-cols-5 items-center">
          {(
            [
              { id: 'voice', label: 'Voice', icon: AudioLines },
              { id: 'cast', label: 'Cast', icon: ImagePlus },
              { id: 'oral', label: 'Oral', icon: SlidersHorizontal },
              { id: 'performance', label: 'Motion', icon: Smile },
              { id: 'export', label: 'Export', icon: Film },
            ] as const
          ).map((item) => {
            const Icon = item.icon;
            const active = studioInspectorTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setStudioInspectorTab(item.id);
                  if (item.id === 'oral' && !isLiveRef.current) {
                    setOralDebugActive(true);
                  }
                  document
                    .getElementById('studio-workbench')
                    ?.scrollIntoView({ behavior: 'smooth' });
                }}
                className={`relative flex h-full min-h-[48px] flex-col items-center justify-center gap-0.5 text-[10.5px] font-medium transition-colors cursor-pointer ${
                  active ? 'text-blue-600 font-semibold' : 'text-slate-500'
                }`}
              >
                {active && (
                  <span className="absolute top-0 inset-x-4 h-0.5 rounded-full bg-blue-600" />
                )}
                <Icon className="h-[18px] w-[18px]" />
                <span className="tracking-tight leading-none">{item.label}</span>
              </button>
            );
          })}
        </div>
      </nav>
      )}
      {showSetupAuthModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-labelledby="setup-auth-title"
          onClick={() => setShowSetupAuthModal(false)}
        >
          <form
            onSubmit={handleSubmitSetupAuth}
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                e.preventDefault();
                setShowSetupAuthModal(false);
              }
            }}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm rounded-2xl border border-slate-200 bg-white p-5 text-slate-900 shadow-2xl"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-blue-600">
                  <Shield className="h-4.5 w-4.5" />
                </div>
                <div>
                  <h2 id="setup-auth-title" className="text-sm font-semibold text-slate-900">
                    Avatar Setup Verification
                  </h2>
                  <p className="text-xs text-slate-500">
                    Answer the security question to unlock configuration
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowSetupAuthModal(false)}
                aria-label="Close verification dialog"
                className="flex h-7 w-7 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-4 space-y-2.5">
              <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2.5">
                <span className="block text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                  Security Question
                </span>
                <p className="mt-0.5 text-sm font-semibold text-slate-900">
                  Where is my hometown?
                </p>
              </div>

              <div>
                <label
                  htmlFor="setup-auth-answer"
                  className="block text-xs font-medium text-slate-700"
                >
                  Your Answer
                </label>
                <input
                  id="setup-auth-answer"
                  type="text"
                  autoFocus
                  autoComplete="off"
                  value={setupAuthAnswer}
                  onChange={(e) => {
                    setSetupAuthAnswer(e.target.value);
                    if (setupAuthError) setSetupAuthError(null);
                  }}
                  placeholder="Enter answer..."
                  className={`mt-1 w-full rounded-lg border px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none ${
                    setupAuthError
                      ? 'border-red-400 bg-red-50/40 focus:border-red-500'
                      : 'border-slate-300 bg-white focus:border-blue-500'
                  }`}
                />
                {setupAuthError && (
                  <p className="mt-1.5 text-xs font-medium text-red-600">{setupAuthError}</p>
                )}
              </div>
            </div>

            <div className="mt-5 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowSetupAuthModal(false)}
                className="min-h-[36px] rounded-lg border border-slate-200 bg-white px-3.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="min-h-[36px] rounded-lg bg-blue-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-blue-700 cursor-pointer"
              >
                Unlock Setup
              </button>
            </div>
          </form>
        </div>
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
