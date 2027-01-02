// useEditorPortraitState: editor-owned portrait/landmark/anchor-editing state
// Split from App.tsx (behaviour-preserving modularization). Statements moved
// verbatim in original relative order; former App locals arrive via the typed
// AppContext (ctx). Forward references to later logic modules read ctx.* at
// call time, matching the original closure over later declarations.

import { cloneLandmarks } from '../../core/anchorStorage';
import { AVATAR_PRESETS } from '../../core/presets';
import { type FaceLandmarks, type FaceAnalysisResult, type PupilSymmetryMode, type VisemeTuningId } from '../../core/types';
import { type AnchorOrganTab } from '../../editor/lib/anchorTransforms';
import { type PortraitCropGeometry } from '../../editor/lib/avatarProfile';
import { resolveInitialAnchorSetup } from '../../editor/lib/defaults';
import { type FaceRigMesh, type FaceRigDeformState } from '../../player/api/faceRigMesh';
import { type PortraitFitFillMode, type PortraitVerticalAlign } from '../../core/helpers/fullPortraitFitter';
import { isSetupUnlockedInitially } from '../../core/setupAuthGate';
import { useRef, useState } from 'react';

export function useEditorPortraitState(appCtx: object) {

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

  const [rawUploadedPortraitSrc, setRawUploadedPortraitSrc] = useState<string | null>(null);

  const [isFittedPortraitApplied, setIsFittedPortraitApplied] = useState<boolean>(false);

  const [portraitFitScale, setPortraitFitScale] = useState<number>(0.88);

  const [portraitFitFillMode, setPortraitFitFillMode] = useState<PortraitFitFillMode>('ambient-blur');

  const [portraitFitVerticalAlign, setPortraitFitVerticalAlign] = useState<PortraitVerticalAlign>('center');

  const [portraitFitNotice, setPortraitFitNotice] = useState<string | null>(null);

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

  const [editingAnchors, setEditingAnchors] = useState(false);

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

  const [showAnchorMeshOverlay, setShowAnchorMeshOverlay] = useState<boolean>(false);

  const showAnchorMeshOverlayRef = useRef(showAnchorMeshOverlay);

  const [stageMode, setStageMode] = useState<'clean' | 'setup'>('clean');

  const [setupUnlocked, setSetupUnlocked] = useState(isSetupUnlockedInitially);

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

  const [mouthEdgeEditMode, setMouthEdgeEditMode] = useState<'off' | 'phoneme' | 'viseme'>('off');

  const [showOcclusionInEditor, setShowOcclusionInEditor] = useState<boolean>(false);

  const [occlusionEditSide, setOcclusionEditSide] = useState<'left' | 'right'>('left');

  const [selectedBodyAnchorId, setSelectedBodyAnchorId] = useState<string | null>(null);

  const [anchorSelectionLocked, setAnchorSelectionLocked] = useState<boolean>(false);

  const [secondaryAnchorKey, setSecondaryAnchorKey] = useState<string | null>(null);

  const [pickingSecondaryMode, setPickingSecondaryMode] = useState<boolean>(false);

  const [multiInsertCount, setMultiInsertCount] = useState<number>(3);

  const [isDraggingAnchorOverlay, setIsDraggingAnchorOverlay] = useState<boolean>(false);
  return { initialSetupRef, initialSetup, hasPresetDefaultAnchor, selectedPresetId, setSelectedPresetId, closedEyeName, setClosedEyeName, closedEyeAlignNote, setClosedEyeAlignNote, closedEyeCanvasRef, closedEyeRawRef, closedEyeLandmarksRef, closedEyeAlignSeqRef, closedEyeAlignNoteRef, portraitSrc, setPortraitSrc, rawUploadedPortraitSrc, setRawUploadedPortraitSrc, isFittedPortraitApplied, setIsFittedPortraitApplied, portraitFitScale, setPortraitFitScale, portraitFitFillMode, setPortraitFitFillMode, portraitFitVerticalAlign, setPortraitFitVerticalAlign, portraitFitNotice, setPortraitFitNotice, analysis, setAnalysis, landmarks, setLandmarks, isAnalyzingFace, setIsAnalyzingFace, analyzeError, setAnalyzeError, autoDetectMouth, setAutoDetectMouth, autoDetectMouthRef, editingAnchors, setEditingAnchors, faceRigMeshRef, faceRigStateRef, faceRigRestKeyRef, faceRigBuiltForEditRef, faceRigWireRef, placingEyeStep, setPlacingEyeStep, previewEyeInEditor, setPreviewEyeInEditor, previewMaxClosure, setPreviewMaxClosure, previewSpeakingDeform, setPreviewSpeakingDeform, previewSpeakingDeformRef, showAnchorMeshOverlay, setShowAnchorMeshOverlay, showAnchorMeshOverlayRef, stageMode, setStageMode, setupUnlocked, setSetupUnlocked, showSetupAuthModal, setShowSetupAuthModal, setupAuthAnswer, setSetupAuthAnswer, setupAuthError, setSetupAuthError, anchorFullscreen, setAnchorFullscreen, anchorOrganTab, setAnchorOrganTab, anchorNudgeTarget, setAnchorNudgeTarget, selectedAnchorKey, setSelectedAnchorKey, isolateGlassesLayer, setIsolateGlassesLayer, glassesSymmetric, setGlassesSymmetric, irisScaleTarget, setIrisScaleTarget, pupilSymmetry, setPupilSymmetry, nudgeMouthStep, setNudgeMouthStep, syncJawWithMouth, setSyncJawWithMouth, syncBrowWithEyes, setSyncBrowWithEyes, showEyeRigAnchors, setShowEyeRigAnchors, showDetailedLipAnchors, setShowDetailedLipAnchors, insertLipPointMode, setInsertLipPointMode, showFineEyeContour, setShowFineEyeContour, insertEyePointMode, setInsertEyePointMode, insertHiddenLidPointMode, setInsertHiddenLidPointMode, previewBlinkHold, setPreviewBlinkHold, showFineBrowContour, setShowFineBrowContour, insertBrowPointMode, setInsertBrowPointMode, insertFacePointMode, setInsertFacePointMode, freezeAnchorSway, setFreezeAnchorSway, mobileEditorExpandedStage, setMobileEditorExpandedStage, anchorZoom, setAnchorZoom, anchorPan, setAnchorPan, isPanningStage, setIsPanningStage, anchorCanvasTool, setAnchorCanvasTool, spacePanHeld, setSpacePanHeld, isPinchingStage, setIsPinchingStage, marqueeZoomRect, setMarqueeZoomRect, isDraggingFile, setIsDraggingFile, portraitGeometry, setPortraitGeometry, autoFocusAnchor, setAutoFocusAnchor, fadeMode, setFadeMode, protagonistOpacity, setProtagonistOpacity, anchorFadeOpacity, setAnchorFadeOpacity, fadeEyes, setFadeEyes, fadeMouth, setFadeMouth, anchorAutoFade, setAnchorAutoFade, anchorAutoFadeDelayMs, setAnchorAutoFadeDelayMs, anchorPreviewHold, setAnchorPreviewHold, showVisemeTuneInEditor, setShowVisemeTuneInEditor, selectedVisemeInEditor, setSelectedVisemeInEditor, mouthEdgeEditMode, setMouthEdgeEditMode, showOcclusionInEditor, setShowOcclusionInEditor, occlusionEditSide, setOcclusionEditSide, selectedBodyAnchorId, setSelectedBodyAnchorId, anchorSelectionLocked, setAnchorSelectionLocked, secondaryAnchorKey, setSecondaryAnchorKey, pickingSecondaryMode, setPickingSecondaryMode, multiInsertCount, setMultiInsertCount, isDraggingAnchorOverlay, setIsDraggingAnchorOverlay };
}

export type AfterEditorPortraitState = ReturnType<typeof useEditorPortraitState>;
