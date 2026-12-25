// AppShell: the studio layout JSX (formerly App return)
// Split from App.tsx (behaviour-preserving modularization). Statements moved
// verbatim in original relative order; former App locals arrive via the typed
// AppContext (ctx). Forward references to later logic modules read ctx.* at
// call time, matching the original closure over later declarations.

import { handleDownloadFile } from '../core/helpers/downloadFile';
import { CANVAS_SIZE } from '../core/options';
import { AVATAR_PRESETS } from '../core/presets';
import { type AvatarExpression, type HandPoseClass, type DentalArchConfig } from '../core/types';
import type { OralStudioFocusRequest } from '../editor/components/oral-studio/types';
import {
  AnchorOverlay,
  AnchorEditorPanel,
  OralDebugStudio,
  AvatarProfileStudioModal,
  HandAnchorStudioModal,
  MotionChoreographyStudioModal,
  AvatarStageQuickSwitcherModal,
  CastTab,
  VoiceTab,
  PerformanceTab,
  ExportTab,
  MeetSection,
  StudioHeader,
  MobileBottomNav,
  MobileEditorHeader,
  AnchorCanvasHud,
  WorkbenchSwitcher,
  SetupAuthModal,
  StageTelemetry,
  StageTransport,
  GlobalSearchModal,
  StickyPreview,
  StageMouthEdgeBridge,
  HeadMeshMaskPainter,
  ChinProtectMaskPainter,
  HairRegionMaskPainter,
  NeckRegionMaskPainter,
  EyeIrisMaskPainter,
  ArmRegionMaskPainter,
} from '../editor/lazyPanels';
import { formatDuration } from '../editor/lib/defaults';
import { cloneLandmarks, DEFAULT_EYE_CUSTOM_CONFIG } from '../core/anchorStorage';
import { getOrCreateLanguageLibrary } from '../core/phoneme';
import { flushSharedPhonemeStore, getSharedPhonemeSnapshot } from '../editor/hooks/useSharedPhonemeLibrary';
import { samplePortraitScleraHexPair } from '../player/lib/renderer/eyeScleraSampler';
import { CleanModeControls } from '../player/components/CleanModeControls';
import { Sparkles, SlidersHorizontal, Lock, RefreshCw, Check, Play, Square, Hand, ChevronDown, Share2, Download } from 'lucide-react';
import { Suspense, useCallback, useState, useEffect } from 'react';
import type { AppContext } from './appContext';

export function AppShell({ ctx }: { ctx: AppContext }) {
  const { selectedPresetId, closedEyeName, closedEyeAlignNote, portraitSrc, rawUploadedPortraitSrc, isFittedPortraitApplied, portraitFitScale, setPortraitFitScale, portraitFitFillMode, setPortraitFitFillMode, portraitFitVerticalAlign, setPortraitFitVerticalAlign, portraitFitNotice, handleFitCompletePersonPortrait, handleRestoreOriginalPortrait, analysis, landmarks, setLandmarks, isAnalyzingFace, analyzeError, setAnalyzeError, autoDetectMouth, editingAnchors, setEditingAnchors, placingEyeStep, previewEyeInEditor, setPreviewEyeInEditor, setPreviewMaxClosure, previewSpeakingDeform, setPreviewSpeakingDeform, showAnchorMeshOverlay, stageMode, setupUnlocked, showSetupAuthModal, setShowSetupAuthModal, setupAuthAnswer, setSetupAuthAnswer, setupAuthError, setSetupAuthError, anchorFullscreen, anchorOrganTab, setAnchorOrganTab, anchorNudgeTarget, setAnchorNudgeTarget, selectedAnchorKey, setSelectedAnchorKey, isolateGlassesLayer, setIsolateGlassesLayer, glassesSymmetric, setGlassesSymmetric, irisScaleTarget, setIrisScaleTarget, pupilSymmetry, nudgeMouthStep, setNudgeMouthStep, syncJawWithMouth, syncBrowWithEyes, showEyeRigAnchors, showDetailedLipAnchors, insertLipPointMode, showFineEyeContour, insertEyePointMode, insertHiddenLidPointMode, previewBlinkHold, showFineBrowContour, insertBrowPointMode, insertFacePointMode, freezeAnchorSway, mobileEditorExpandedStage, setMobileEditorExpandedStage, anchorZoom, anchorPan, isPanningStage, anchorCanvasTool, setAnchorCanvasTool, spacePanHeld, isPinchingStage, marqueeZoomRect, isDraggingFile, setIsDraggingFile, portraitGeometry, autoFocusAnchor, fadeMode, setFadeMode, protagonistOpacity, setProtagonistOpacity, anchorFadeOpacity, setAnchorFadeOpacity, fadeEyes, fadeMouth, anchorAutoFade, setAnchorAutoFade, anchorAutoFadeDelayMs, setAnchorAutoFadeDelayMs, anchorPreviewHold, setAnchorPreviewHold, showVisemeTuneInEditor, selectedVisemeInEditor, setSelectedVisemeInEditor, showOcclusionInEditor, occlusionEditSide, setOcclusionEditSide, selectedBodyAnchorId, anchorSelectionLocked, secondaryAnchorKey, pickingSecondaryMode, multiInsertCount, setMultiInsertCount, isDraggingAnchorOverlay, isLive, sensitivity, setSensitivity, sensitivityInput, setSensitivityInput, verticalSensitivity, setVerticalSensitivity, verticalSensitivityInput, setVerticalSensitivityInput, horizontalSensitivity, setHorizontalSensitivity, horizontalSensitivityInput, setHorizontalSensitivityInput, teethBalance, setTeethBalance, teethGap, setTeethGap, smoothing, setSmoothing, mouthResponse, setMouthResponse, mouthDamping, setMouthDamping, visualLeadFrames, setVisualLeadFrames, visualLeadInput, setVisualLeadInput, audioMode, setAudioMode, micActive, micError, avatarScale, setAvatarScale, avatarScaleInput, setAvatarScaleInput, avatarOffsetY, setAvatarOffsetY, backdropMode, setBackdropMode, isolateSubjectCutout, setIsolateSubjectCutout, showQuickSwitcherModal, setShowQuickSwitcherModal, defaultLanguage, ttsText, setTtsText, ttsVoice, setTtsVoice, ttsStyle, setTtsStyle, voiceProvider, elevenLabsSettings, handleVoiceProviderChange, handleElevenLabsSettingsChange, isGeneratingTts, ttsError, setTtsError, isPlayingGeneratedAudio, loopAudio, setLoopAudio, browserVoices, selectedBrowserVoiceUri, setSelectedBrowserVoiceUri, browserPitch, setBrowserPitch, browserRate, setBrowserRate, speechPlaybackSpeed, voiceTimbre, setVoiceTimbre, handleDefaultLanguageChange, injectHesitationScript, audioFileName, audioFileUrl, isRecording, recordingSec, recordedClipUrl, recordedClipMime, recordedClipExt, isConvertingRecording, videoShareNotice, isPipActive, avatarExpression, setAvatarExpression, setAvatarEmotionIntensity, autoExpression, setAutoExpression, eyebrowRaise, setEyebrowRaise, browLidCoupling, setBrowLidCoupling, dentalConfig, setDentalConfig, mouthExpressiveConfig, oralDebugActive, setOralDebugActive, oralDebugAutoCycle, oralDebugParams, emotionOcularMap, setEmotionOcularMap, emotionTransitionMs, setEmotionTransitionMs, configEmotionId, setConfigEmotionId, previewEmotionMappingOnStage, setPreviewEmotionMappingOnStage, showEmotionJsonAiPanel, setShowEmotionJsonAiPanel, showEmotionRealismAdvanced, setShowEmotionRealismAdvanced, emotionJsonText, setEmotionJsonText, emotionJsonError, setEmotionJsonError, emotionJsonNotice, setEmotionJsonNotice, emotionAiContext, setEmotionAiContext, emotionAiRule, setEmotionAiRule, emotionAiScope, setEmotionAiScope, emotionAiSummary, isGeneratingEmotionJson, copiedRules, showPromptPreview, setShowPromptPreview, emotionJsonFileInputRef, subtitlesEnabled, setSubtitlesEnabled, subtitleStyle, setSubtitleStyle, uploadedSubtitleSchedule, isTranscribingSubtitles, subtitleGenError, liveCallStatus, liveCallMuted, setLiveCallMuted, liveCallError, networkPingMs, isNetworkDegraded, liveCallSearchingQuery, liveCallSources, avatarSentences, liveCallTextInput, setLiveCallTextInput, cameraActive, cameraFacing, cameraError, webSearchEnabled, setWebSearchEnabled, chatMessages, setChatMessages, chatInput, setChatInput, isChatThinking, chatError, setChatError, chatVoiceMode, setChatVoiceMode, chatScrollRef, audioOffsetSec, setAudioOffsetSec, segmentFrames, setSegmentFrames, overlapFrames, setOverlapFrames, hasExportableAudio, isSyncExporting, syncExportProgress, syncExportError, syncExportResult, isCheckingSync, savedAnchors, defaultAnchorId, activeAnchorConfigId, activeAnchorConfig, anchorConfigName, setAnchorConfigName, anchorSaveNotice, studioInspectorTab, setStudioInspectorTab, showSavedAnchors, setShowSavedAnchors, showVoiceTimbre, setShowVoiceTimbre, showAvatarProfileModal, setShowAvatarProfileModal, avatarProfileModalTab, setAvatarProfileModalTab, anchorImportInputRef, savedPortraits, activeSavedPortraitId, portraitSaveName, setPortraitSaveName, portraitSaveNotice, isSavingPortrait, heartbeatEnabled, setHeartbeatEnabled, heartbeatBpm, setHeartbeatBpm, gesturesEnabled, setGesturesEnabled, gestureIntensity, setGestureIntensity, bodyMotionEnabled, setBodyMotionEnabled, bodyMotionMode, setBodyMotionMode, bodyMotionIntensity, setBodyMotionIntensity, vfxMode, setVfxMode, customStageBgUrl, setCustomStageBgUrl, modalBorderTransparency, setModalBorderTransparency, telemetryDbRef, telemetryHzRef, telemetryOpenPctRef, telemetryBarRef, stageMicMeterBarRef, stageMicDbRef, liveBpmTextRef, activeGestureLabelRef, bodyRig, setBodyRig, isDetectingBodyRig, bodyRigNotice, anchorEditTarget, setAnchorEditTarget, bodyDragMode, setBodyDragMode, headTurnDebug, handleUpdateHeadTurnDebug, handleAddHairAnchor, handleRemoveHairAnchor, handleResetHairAnchors, handleUpdateHairSway, compatibleSecondaryKeys, maxMultiInsertable, handleInsertMultipleBetweenPoints, showBodySkeleton, setShowBodySkeleton, showHandAnchorStudio, setShowHandAnchorStudio, showMotionStudio, setShowMotionStudio, handAnchorStudioSide, setHandAnchorStudioSide, manualGestureOverride, setManualGestureOverride, showExternalDrivePanel, setShowExternalDrivePanel, externalDriveFrame, setExternalDriveFrame, externalDriveJson, setExternalDriveJson, externalDriveError, characterAnimations, setCharacterAnimations, activeAnimationId, setActiveAnimationId, animationLoopMode, setAnimationLoopMode, stageViewportRef, stageInnerTransformRef, zoomPctBadgeRef, marqueeBoxElRef, anchorZoomRef, canvasRef, canvasRenderSeqRef, pipVideoRef, bufferRef, playbackTimelineRef, handleSelectPlaybackSpeed, latestAudioSourceRef, liveCallMicMeterBarRef, cameraVideoRef, isLiveRef, previewMaxClosureRef, landmarksRef, bodySegCacheRef, avatarExpressionRef, avatarEmotionIntensityRef, targetEmotionIntensityRef, lastEmotionUpdateTimeRef, standbyOcularVersionRef, dentalConfigRef, oralDebugVersionRef, canUndoAnchor, canRedoAnchor, pushUndoSnapshot, handleLandmarksChange, stopMicrophone, startMicrophone, stopGeneratedAudioPlayback, stopCameraStream, toggleCameraStream, flipCameraFacing, stopLiveAudioCall, startLiveAudioCall, handleToggleLiveVideo, handleModeChange, handleSendLiveCallText, handleDetectBodyRig, applyPresetHandPoseToRig, handleExportBodyRigJson, handleApplyExternalDriveJson, handleClosedEyeUpload, handlePhotoUpload, handleReplaceCurrentPhoto, handleChangeMouthStyle, handleToggleAutoDetectMouth, handleSelectPreset, handleSaveUploadedPortrait, handleApplySavedPortrait, handleDeleteSavedPortrait, handleDownloadCurrentPic, handleSaveAnchorConfig, handleQuickSaveFullProfile, handleApplySavedAnchor, handleToggleDefaultAnchor, handleDeleteSavedAnchor, buildCurrentAvatarProfilePayload, handleExportAnchorJson, applyParsedAvatarProfile, handleDownloadCroppedSquareImage, buildCurrentLipSyncShapePayload, handleDownloadLipSyncShapeJson, applyParsedLipSyncShape, handleResetLipSyncShapeToDefault, handleImportAnchorJson, handleReanalyzeCurrent, applyEmotionOcularJsonText, handleEmotionOcularJsonFile, handleExportEmotionOcularJson, handleGenerateEmotionOcularWithAi, handleCopyPromptRules, speakWithBrowserFallback, speakTextWithAvatar, handleSpeakTts, handleTestElevenLabsVoice, handleSendChatMessage, transcribeAudioForSubtitles, handleAudioFileUpload, handlePlayUploadedAudio, handleApplyEditedUploadedSubtitles, handleDownloadUploadedSrt, handleExportSynced25fpsMp4, handleReMuxWithOffset, handleRunSyncCheck, startRecording, stopRecording, handleShareVideo, handleTogglePip, updateAnchorZoom, zoomAtViewportClientPoint, handleBackdropDoubleClick, handleFocusActiveTarget, handleToggleEditingAnchors, handleUndoAnchor, handleRedoAnchor, handleResetViewportToOrigin, handleResetToOrigin, handleResetBodyRigToFace, handlePlaceEyeClick, handleToggleAnchorFullscreen, handleOpenFullscreenAnchorEditor, handleOpenPhonemeAnchorFullscreen, mouthEdgeEditMode, setMouthEdgeEditMode, mobileTopHeaderDragRef, handleMobileTopHeaderPointerDown, handleMobileTopHeaderClickCapture, handleScaleMouth, handleInsertFacePoint, handlePanelAddFaceAnchor, handleRemoveFaceAnchor, handleResetFaceAnchors, handleScaleFace, handleUpdateFaceWarpParams, handleUpdateHeadSphere, handleToggleMouthPerspective, handleUpdateMouthPerspective, handleAutoEstimateMouthPerspective, handleUpdateThroatConfig, handleAddLipAnchorPair, handleAddSingleLipAnchor, handleAddPresetOuterLipAnchors, handleResetOuterLipAnchors, handleRemoveLipAnchorPair, handleAlignLipSingleLine, handleSeparateCoincidentLips, handleAddEyeContourAnchor, handleRemoveEyeContourAnchor, handleAddHiddenLidAnchor, handleRemoveHiddenLidAnchor, handleResetEyeFineContour, handleAddBrowContourAnchor, handleRemoveBrowContourAnchor, handlePlaySampleVoiceInEditor, handleNudgeSelectedAnchors, handleScaleEyes, handleScaleIris, handleSetIrisScale, handleSetEyeRadius, handleUpdateEyeCustomConfig, handleUpdateEyePerspectiveOcclusion, handleAutoAdaptEyeOcclusionFromPerspective, handleToggleSyncBothEyes, handleUpdateEyeMaskShape, handleApplyEyeMaskPreset, handleUpdateSymmetricPupilPosition, handleChangePupilSymmetry, handleResetEyeCustomization, handleUpdateEyebrowConfig, handleApplyEyebrowPreset, handleResetEyebrowConfig, handleUpdateEyeMotionConfig, handleApplyEyeMotionPreset, handleResetEyeMotionConfig, handleUpdateGlassesConfig, handleApplyGlassesPreset, handleResetGlassesConfig, handleRotateSelectedAnchors, mediaPipeFitting, mediaPipeStatus, mediaPipeEyeFitting, mediaPipeEyeStatus, mediaPipeBrowFitting, mediaPipeBrowStatus, handleAutoFitHeadCapsuleMediaPipe, handleAutoDetectEyesMediaPipe, handleAutoDetectPupilsMediaPipe, handleAutoDetectBrowsMediaPipe, handleStagePointerDownCapture, handleStagePointerMoveCapture, handleStagePointerUpCapture, handleStagePointerDown, handleStagePointerMove, handleStagePointerUp, handleStagePointerLeave, handleOpenAvatarSetup, handleSubmitSetupAuth, handleReturnToCleanFullscreen, handleOverlayDragStateChange, handleOverlayFocusPoint, handleOverlayPickSecondaryKey, handleOverlaySelectAnchorKey, handleOverlaySelectBodyAnchor, handlePanelSelectOrganTab, handlePanelSelectAnchorKey, handlePanelSelectBodyAnchorId, handlePanelAddLipPair, handlePanelAddEyeAnchor, handlePanelAddBrowAnchor, handleToggleAutoFocus, handleToggleFreezeAnchorSway, handleToggleShowAnchorMeshOverlay, handleTogglePreviewSpeakingDeform, handleToggleFadeEyes, handleToggleFadeMouth, handleToggleSyncJawWithMouth, handleToggleDetailedLipAnchors, handleToggleInsertLipPointMode, handleToggleInsertFacePointMode, handleToggleVisemeTuneInEditor, handleToggleSyncBrowWithEyes, handleToggleEyeRigAnchors, handleToggleFineEyeContour, handleToggleInsertEyePointMode, handleToggleInsertHiddenLidPointMode, handleHoldPreviewBlink, handleToggleOcclusionInEditor, handleToggleFineBrowContour, handleToggleInsertBrowPointMode, handleToggleGlassesSymmetric, handleToggleIsolateGlassesLayer, handleResetBodyIk, handleOpenHandStudioFromPanel, handleToggleSelectionLocked, handleSelectSecondaryAnchorFromPanel, handleTogglePickingSecondary, handleToggleLoopAudio, handleSaveAnchorFromPanel, handleResetToOriginFromPanel, handleResetSelectedAnchorFromPanel, handleUndoFromPanel, handleRedoFromPanel, handlePlaySampleFromPanel, handleDoneEditingFromPanel, handleFocusMouthZoomStable, handleFocusEyesZoomStable, handleFocusBrowsZoomStable, handleStartPlaceEyesStable, handleStartPlaceLeftEyeStable, handleStartPlaceRightEyeStable, handleChangeMouthExpressiveConfig, handleToggleOralDebugActive, handleToggleOralDebugAutoCycle, handleChangeOralParams } = ctx;
  const [oralStudioFocusRequest, setOralStudioFocusRequest] = useState<OralStudioFocusRequest | null>(null);
  const [isGlobalSearchOpen, setIsGlobalSearchOpen] = useState(false);
  const [editingHeadMask, setEditingHeadMask] = useState(false);
  const [headMaskTool, setHeadMaskTool] = useState<'brush' | 'eraser'>('brush');
  const [headMaskDockEl, setHeadMaskDockEl] = useState<HTMLDivElement | null>(null);
  const [editingChinProtectMask, setEditingChinProtectMask] = useState(false);
  const [chinProtectTool, setChinProtectTool] = useState<'brush' | 'eraser'>('brush');
  const [chinProtectDockEl, setChinProtectDockEl] = useState<HTMLDivElement | null>(null);
  const [editingHairRegionMask, setEditingHairRegionMask] = useState(false);
  const [hairRegionTool, setHairRegionTool] = useState<'brush' | 'eraser'>('brush');
  const [hairRegionDockEl, setHairRegionDockEl] = useState<HTMLDivElement | null>(null);
  const [mediaPipeHairFitting, setMediaPipeHairFitting] = useState(false);
  const [mediaPipeHairStatus, setMediaPipeHairStatus] = useState<string | null>(null);
  const [mediaPipeNeckFitting, setMediaPipeNeckFitting] = useState(false);
  const [mediaPipeNeckStatus, setMediaPipeNeckStatus] = useState<string | null>(null);
  const [depthAnythingRunning, setDepthAnythingRunning] = useState(false);
  const [depthAnythingStatus, setDepthAnythingStatus] = useState<string | null>(null);
  const [editingNeckRegionMask, setEditingNeckRegionMask] = useState(false);
  const [neckRegionTool, setNeckRegionTool] = useState<'brush' | 'eraser'>('brush');
  const [neckRegionDockEl, setNeckRegionDockEl] = useState<HTMLDivElement | null>(null);
  const [editingEyeIrisMask, setEditingEyeIrisMask] = useState(false);
  const [eyeIrisTool, setEyeIrisTool] = useState<'brush' | 'eraser'>('brush');
  const [eyeIrisDockEl, setEyeIrisDockEl] = useState<HTMLDivElement | null>(null);
  const [editingArmRegionMask, setEditingArmRegionMask] = useState(false);
  const [armRegionTool, setArmRegionTool] = useState<'brush' | 'eraser'>('brush');
  const [armRegionDockEl, setArmRegionDockEl] = useState<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!editingAnchors || !landmarks.headSphere?.enabled || !landmarks.headSphere?.meshData) {
      setEditingHeadMask(false);
    }
  }, [editingAnchors, landmarks.headSphere?.enabled, landmarks.headSphere?.meshData]);

  useEffect(() => {
    if (!editingAnchors) {
      setEditingChinProtectMask(false);
      setEditingHairRegionMask(false);
      setEditingNeckRegionMask(false);
      setEditingEyeIrisMask(false);
      setEditingArmRegionMask(false);
    }
  }, [editingAnchors]);

  useEffect(() => {
    if (mouthEdgeEditMode !== 'off') {
      setEditingHeadMask(false);
      setEditingChinProtectMask(false);
      setEditingHairRegionMask(false);
      setEditingNeckRegionMask(false);
      setEditingEyeIrisMask(false);
    }
  }, [mouthEdgeEditMode]);

  const handleToggleEditingHeadMask = useCallback((force?: boolean, initialTool?: 'brush' | 'eraser') => {
    const next = typeof force === 'boolean' ? force : !editingHeadMask;
    if (initialTool) {
      setHeadMaskTool(initialTool);
    }
    setEditingHeadMask(next);
    if (next) {
      setEditingChinProtectMask(false);
      setEditingHairRegionMask(false);
      setEditingNeckRegionMask(false);
      setEditingEyeIrisMask(false);
      // Snap head turn preview back to rest pose so painted coordinates match portrait 1:1
      handleUpdateHeadTurnDebug?.({ yaw: 0, pitch: 0, rollDeg: 0, autoSweep: false, enabled: true });
    }
  }, [editingHeadMask, handleUpdateHeadTurnDebug]);

  const handleToggleEditingChinProtectMask = useCallback((force?: boolean, initialTool?: 'brush' | 'eraser') => {
    const next = typeof force === 'boolean' ? force : !editingChinProtectMask;
    if (initialTool) {
      setChinProtectTool(initialTool);
    }
    setEditingChinProtectMask(next);
    if (next) {
      setEditingHeadMask(false);
      setEditingHairRegionMask(false);
      setEditingNeckRegionMask(false);
      setEditingEyeIrisMask(false);
      // Keep rest head pose aligned with portrait coordinates while brushing
      handleUpdateHeadTurnDebug?.({ yaw: 0, pitch: 0, rollDeg: 0, autoSweep: false });
    }
  }, [editingChinProtectMask, handleUpdateHeadTurnDebug]);

  const handleToggleEditingHairRegionMask = useCallback((force?: boolean, initialTool?: 'brush' | 'eraser') => {
    const next = typeof force === 'boolean' ? force : !editingHairRegionMask;
    if (initialTool) {
      setHairRegionTool(initialTool);
    }
    setEditingHairRegionMask(next);
    if (next) {
      setEditingHeadMask(false);
      setEditingChinProtectMask(false);
      setEditingNeckRegionMask(false);
      setEditingEyeIrisMask(false);
      // Keep rest head pose aligned with portrait coordinates while brushing hair
      handleUpdateHeadTurnDebug?.({ yaw: 0, pitch: 0, rollDeg: 0, autoSweep: false });
    }
  }, [editingHairRegionMask, handleUpdateHeadTurnDebug]);

  const handleAutoDetectHairMediaPipe = useCallback(async (): Promise<string | null> => {
    if (mediaPipeHairFitting) return null;
    const prep = bufferRef.current;
    if (!prep?.buffer) {
      setMediaPipeHairStatus('请先加载或上传头像图片');
      return null;
    }
    const mpSource = prep.sourceImage
      ? { canvas: prep.buffer, sourceImage: prep.sourceImage, crop: prep.crop }
      : prep.buffer;
    setMediaPipeHairFitting(true);
    setMediaPipeHairStatus('正在启动 MediaPipe 头发分割...');
    try {
      const { detectHairRegionWithMediaPipe } = await import('../editor/lib/mediapipeHeadFit');
      const result = await detectHairRegionWithMediaPipe(
        mpSource,
        landmarksRef.current,
        (msg) => setMediaPipeHairStatus(msg)
      );
      const nextLm = cloneLandmarks(landmarksRef.current);
      nextLm.hairRegionMaskDataUrl = result.hairMaskDataUrl;
      nextLm.hairRegionMaskEnabled = true;
      nextLm.hairWindConfig = {
        enabled: nextLm.hairWindConfig?.enabled !== false,
        strength: nextLm.hairWindConfig?.strength ?? 0.65,
        speed: nextLm.hairWindConfig?.speed ?? 1.0,
        directionDeg: nextLm.hairWindConfig?.directionDeg ?? 18,
        gustiness: nextLm.hairWindConfig?.gustiness ?? 0.6,
      };
      handleLandmarksChange(nextLm);
      setMediaPipeHairStatus(result.summary);
      return result.hairMaskDataUrl;
    } catch (err) {
      const msg =
        err instanceof Error && err.message
          ? err.message
          : 'MediaPipe 头发识别失败，请尝试手动涂抹';
      setMediaPipeHairStatus(msg);
      return null;
    } finally {
      setMediaPipeHairFitting(false);
    }
  }, [bufferRef, handleLandmarksChange, landmarksRef, mediaPipeHairFitting]);

  const handleAutoDetectNeckMediaPipe = useCallback(async (): Promise<string | null> => {
    if (mediaPipeNeckFitting) return null;
    const prep = bufferRef.current;
    if (!prep?.buffer) {
      setMediaPipeNeckStatus('请先加载或上传头像图片');
      return null;
    }
    const mpSource = prep.sourceImage
      ? { canvas: prep.buffer, sourceImage: prep.sourceImage, crop: prep.crop }
      : prep.buffer;
    setMediaPipeNeckFitting(true);
    setMediaPipeNeckStatus('正在启动 MediaPipe 颈部分割...');
    try {
      const { detectNeckRegionWithMediaPipe } = await import('../editor/lib/mediapipeHeadFit');
      const result = await detectNeckRegionWithMediaPipe(
        mpSource,
        landmarksRef.current,
        (msg) => setMediaPipeNeckStatus(msg)
      );
      const nextLm = cloneLandmarks(landmarksRef.current);
      nextLm.neckRegionMaskDataUrl = result.neckMaskDataUrl;
      nextLm.neckRegionMaskEnabled = true;
      handleLandmarksChange(nextLm);
      setMediaPipeNeckStatus(result.summary);
      return result.neckMaskDataUrl;
    } catch (err) {
      const msg =
        err instanceof Error && err.message
          ? err.message
          : 'MediaPipe 颈部识别失败，请稍后重试';
      setMediaPipeNeckStatus(msg);
      return null;
    } finally {
      setMediaPipeNeckFitting(false);
    }
  }, [bufferRef, handleLandmarksChange, landmarksRef, mediaPipeNeckFitting]);

  const handleEstimateDepthAnything = useCallback(async (): Promise<string | null> => {
    if (depthAnythingRunning) return null;
    const prep = bufferRef.current;
    if (!prep?.buffer) {
      setDepthAnythingStatus('请先加载或上传头像图片');
      return null;
    }
    setDepthAnythingRunning(true);
    setDepthAnythingStatus('正在加载浏览器端 Depth Anything V2...');
    try {
      const { estimatePortraitDepthWithDepthAnything } = await import(
        '../editor/lib/depthAnythingBrowser'
      );
      const result = await estimatePortraitDepthWithDepthAnything(prep.buffer, (msg) =>
        setDepthAnythingStatus(msg)
      );
      const nextLm = cloneLandmarks(landmarksRef.current);
      nextLm.depthMapDataUrl = result.depthMapDataUrl;
      nextLm.depthMapEnabled = true;
      if (typeof nextLm.depthMapStrength !== 'number' || !Number.isFinite(nextLm.depthMapStrength)) {
        nextLm.depthMapStrength = 1.0;
      }
      handleLandmarksChange(nextLm);
      setDepthAnythingStatus(result.summary);
      return result.depthMapDataUrl;
    } catch (err) {
      const msg =
        err instanceof Error && err.message
          ? err.message
          : 'Depth Anything V2 推理失败，请稍后重试';
      setDepthAnythingStatus(msg);
      return null;
    } finally {
      setDepthAnythingRunning(false);
    }
  }, [bufferRef, depthAnythingRunning, handleLandmarksChange, landmarksRef]);

  const handleToggleEditingNeckRegionMask = useCallback((force?: boolean, initialTool?: 'brush' | 'eraser') => {
    const next = typeof force === 'boolean' ? force : !editingNeckRegionMask;
    if (initialTool) {
      setNeckRegionTool(initialTool);
    }
    setEditingNeckRegionMask(next);
    if (next) {
      setEditingHeadMask(false);
      setEditingChinProtectMask(false);
      setEditingHairRegionMask(false);
      setEditingEyeIrisMask(false);
      // Keep rest head pose aligned with portrait coordinates while brushing neck
      handleUpdateHeadTurnDebug?.({ yaw: 0, pitch: 0, rollDeg: 0, autoSweep: false });
    }
  }, [editingNeckRegionMask, handleUpdateHeadTurnDebug]);

  const handleToggleEditingArmRegionMask = useCallback((force?: boolean, initialTool?: 'brush' | 'eraser') => {
    const next = typeof force === 'boolean' ? force : !editingArmRegionMask;
    if (initialTool) {
      setArmRegionTool(initialTool);
    }
    setEditingArmRegionMask(next);
    if (next) {
      setEditingHeadMask(false);
      setEditingChinProtectMask(false);
      setEditingHairRegionMask(false);
      setEditingNeckRegionMask(false);
      setEditingEyeIrisMask(false);
      handleUpdateHeadTurnDebug?.({ yaw: 0, pitch: 0, rollDeg: 0, autoSweep: false });
    }
  }, [editingArmRegionMask, handleUpdateHeadTurnDebug]);

  const handleToggleEditingEyeIrisMask = useCallback((force?: boolean, initialTool?: 'brush' | 'eraser') => {
    const next = typeof force === 'boolean' ? force : !editingEyeIrisMask;
    if (initialTool) {
      setEyeIrisTool(initialTool);
    }
    setEditingEyeIrisMask(next);
    if (next) {
      setEditingHeadMask(false);
      setEditingChinProtectMask(false);
      setEditingHairRegionMask(false);
      setEditingNeckRegionMask(false);
      // Keep rest head pose aligned with portrait coordinates and zoom onto eyes cleanly
      handleUpdateHeadTurnDebug?.({ yaw: 0, pitch: 0, rollDeg: 0, autoSweep: false });
      const curLm = landmarksRef.current;
      if (
        curLm.leftEyeConfig?.eyeRenderMode !== 'native-lid' ||
        curLm.rightEyeConfig?.eyeRenderMode !== 'native-lid'
      ) {
        const nextLm = cloneLandmarks(curLm);
        nextLm.leftEyeConfig = {
          ...DEFAULT_EYE_CUSTOM_CONFIG,
          ...(nextLm.leftEyeConfig ?? {}),
          eyeRenderMode: 'native-lid',
        };
        nextLm.rightEyeConfig = {
          ...DEFAULT_EYE_CUSTOM_CONFIG,
          ...(nextLm.rightEyeConfig ?? {}),
          eyeRenderMode: 'native-lid',
        };
        handleLandmarksChange(nextLm);
      }
      handleFocusEyesZoomStable?.();
    }
  }, [
    editingEyeIrisMask,
    handleFocusEyesZoomStable,
    handleLandmarksChange,
    handleUpdateHeadTurnDebug,
    landmarksRef,
  ]);

  const handleUnifyScleraColor = useCallback((
    enable?: boolean,
    side: 'both' | 'left' | 'right' = 'both'
  ) => {
    const curLm = landmarksRef.current;
    const isSynced = curLm.syncBothEyes !== false;
    const applySide: 'both' | 'left' | 'right' = isSynced ? 'both' : side;
    const leftCur = curLm.leftEyeConfig ?? DEFAULT_EYE_CUSTOM_CONFIG;
    const rightCur = curLm.rightEyeConfig ?? DEFAULT_EYE_CUSTOM_CONFIG;
    const currentEnabled =
      applySide === 'right' ? Boolean(rightCur.scleraUniform) : Boolean(leftCur.scleraUniform);
    const nextEnabled = typeof enable === 'boolean' ? enable : !currentEnabled;

    const nextLm = cloneLandmarks(curLm);
    if (!nextEnabled) {
      if (applySide === 'both' || applySide === 'left') {
        nextLm.leftEyeConfig = {
          ...DEFAULT_EYE_CUSTOM_CONFIG,
          ...leftCur,
          scleraColor: 'auto',
          scleraUniform: false,
        };
      }
      if (applySide === 'both' || applySide === 'right') {
        nextLm.rightEyeConfig = {
          ...DEFAULT_EYE_CUSTOM_CONFIG,
          ...rightCur,
          scleraColor: 'auto',
          scleraUniform: false,
        };
      }
      handleLandmarksChange(nextLm);
      return;
    }

    const prep = bufferRef.current;
    const sampled =
      prep?.pixels && prep.buffer
        ? samplePortraitScleraHexPair(
            prep.pixels,
            prep.buffer.width,
            prep.buffer.height,
            curLm
          )
        : null;

    const leftColor = sampled
      ? isSynced
        ? sampled.unifiedHex
        : sampled.leftHex
      : leftCur.scleraColor && /^#[0-9a-fA-F]{6}$/.test(leftCur.scleraColor)
        ? leftCur.scleraColor
        : 'auto';
    const rightColor = sampled
      ? isSynced
        ? sampled.unifiedHex
        : sampled.rightHex
      : rightCur.scleraColor && /^#[0-9a-fA-F]{6}$/.test(rightCur.scleraColor)
        ? rightCur.scleraColor
        : 'auto';

    if (applySide === 'both' || applySide === 'left') {
      nextLm.leftEyeConfig = {
        ...DEFAULT_EYE_CUSTOM_CONFIG,
        ...leftCur,
        eyeRenderMode: 'native-lid',
        scleraColor: leftColor,
        scleraUniform: true,
      };
    }
    if (applySide === 'both' || applySide === 'right') {
      nextLm.rightEyeConfig = {
        ...DEFAULT_EYE_CUSTOM_CONFIG,
        ...rightCur,
        eyeRenderMode: 'native-lid',
        scleraColor: rightColor,
        scleraUniform: true,
      };
    }
    setPreviewEyeInEditor(true);
    handleLandmarksChange(nextLm);
  }, [bufferRef, handleLandmarksChange, landmarksRef, setPreviewEyeInEditor]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setIsGlobalSearchOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);
  const handlePreviewExpressionFromOral = useCallback((expr: AvatarExpression) => {
    setAutoExpression(false);
    setAvatarExpression(expr);
    avatarExpressionRef.current = expr;
    const effInt = Math.max(0.85, avatarEmotionIntensityRef.current || 1.0);
    targetEmotionIntensityRef.current = effInt;
    avatarEmotionIntensityRef.current = effInt;
    setAvatarEmotionIntensity(effInt);
    lastEmotionUpdateTimeRef.current = performance.now();
    setConfigEmotionId(expr);
  }, [setAutoExpression, setAvatarExpression, avatarExpressionRef, avatarEmotionIntensityRef, targetEmotionIntensityRef, setAvatarEmotionIntensity, lastEmotionUpdateTimeRef, setConfigEmotionId]);
  const handleOpenEmotionMouthAnchorEditor = useCallback((emotionId: AvatarExpression) => {
    setOralStudioFocusRequest({ tab: 'emotionMouth', emotionId, nonce: Date.now() });
    setStudioInspectorTab('oral');
    handlePreviewExpressionFromOral(emotionId);
  }, [setStudioInspectorTab, handlePreviewExpressionFromOral]);
  return (
    <div className="min-h-screen bg-slate-50/80 text-slate-900">
      <h1 className="sr-only">VoxFrame — Lip-Sync Avatar Studio</h1>
      {/* Top Studio Bar (Setup Mode only) */}
      {stageMode === 'setup' && (
      <Suspense fallback={null}>
        <StudioHeader
          analysis={analysis}
          handleReturnToCleanFullscreen={handleReturnToCleanFullscreen}
          handleToggleLiveVideo={handleToggleLiveVideo}
          isLive={isLive}
          isLiveRef={isLiveRef}
          setOralDebugActive={setOralDebugActive}
          setStudioInspectorTab={setStudioInspectorTab}
          studioInspectorTab={studioInspectorTab}
          onOpenGlobalSearch={() => setIsGlobalSearchOpen(true)}
        />
      </Suspense>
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
                  <Suspense fallback={null}>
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
                      isPhonemeEdgeMode={mouthEdgeEditMode === 'phoneme'}
                      onPhonemeQuickTest={() => {
                        if (isPlayingGeneratedAudio) {
                          stopGeneratedAudioPlayback();
                          return;
                        }
                        flushSharedPhonemeStore();
                        const snap = getSharedPhonemeSnapshot();
                        const activeLib = getOrCreateLanguageLibrary(
                          snap.store,
                          snap.store.activeLanguage
                        );
                        const entry =
                          activeLib.phonemes.find((p) => p.id === snap.selectedId) ??
                          activeLib.phonemes[0] ??
                          null;
                        const testText =
                          (entry && entry.examples.length > 0
                            ? entry.examples.join('，')
                            : snap.testSentence.trim()) ||
                          '你好，我现在正在做音素口型测试！';
                        void speakTextWithAvatar(testText, {
                          browserOnly: chatVoiceMode === 'browser',
                          label: '音素口型测试',
                          onNotice: setAnalyzeError,
                        }).catch(() => {
                          speakWithBrowserFallback(testText);
                        });
                      }}
                    />
                  </Suspense>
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

                  {editingAnchors && !((anchorOrganTab === 'mouth' || anchorOrganTab === 'all') && mouthEdgeEditMode !== 'off') && !editingChinProtectMask && !editingHairRegionMask && !editingNeckRegionMask && !editingEyeIrisMask && !(editingHeadMask && landmarks.headSphere?.enabled && landmarks.headSphere?.meshData) && (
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

                  {editingAnchors &&
                    (anchorOrganTab === 'mouth' || anchorOrganTab === 'all') &&
                    mouthEdgeEditMode !== 'off' &&
                    !editingChinProtectMask &&
                    !editingHairRegionMask &&
                    !editingNeckRegionMask &&
                    !editingEyeIrisMask &&
                    !(editingHeadMask && landmarks.headSphere?.enabled && landmarks.headSphere?.meshData) && (
                      <Suspense fallback={null}>
                        <StageMouthEdgeBridge
                          zoom={anchorZoom}
                          mouthEdgeEditMode={mouthEdgeEditMode}
                          mouthExpressiveConfig={mouthExpressiveConfig}
                          selectedVisemeInEditor={selectedVisemeInEditor}
                          onChangeMouthExpressiveConfig={handleChangeMouthExpressiveConfig}
                          onBeforeEdit={pushUndoSnapshot}
                          onDragStateChange={handleOverlayDragStateChange}
                          suppressDrag={
                            isPinchingStage || spacePanHeld || anchorCanvasTool !== 'edit'
                          }
                          activePartOpacity={fadeMode === 'anchors' ? anchorFadeOpacity : 1}
                          previewHold={anchorPreviewHold}
                          onBackdropDoubleClick={handleBackdropDoubleClick}
                        />
                      </Suspense>
                    )}

                  {editingAnchors && editingHeadMask && landmarks.headSphere?.enabled && landmarks.headSphere?.meshData && (
                    <Suspense fallback={null}>
                      <HeadMeshMaskPainter
                        landmarks={landmarks}
                        headSphere={landmarks.headSphere}
                        zoom={anchorZoom}
                        dockContainer={headMaskDockEl}
                        suppressPaint={isPinchingStage || spacePanHeld || anchorCanvasTool !== 'edit'}
                        initialTool={headMaskTool}
                        onUpdateHeadSphere={(next) => handleUpdateHeadSphere(next)}
                        onClose={() => setEditingHeadMask(false)}
                      />
                    </Suspense>
                  )}

                  {editingAnchors && editingChinProtectMask && (
                    <Suspense fallback={null}>
                      <ChinProtectMaskPainter
                        landmarks={landmarks}
                        zoom={anchorZoom}
                        dockContainer={chinProtectDockEl}
                        suppressPaint={isPinchingStage || spacePanHeld || anchorCanvasTool !== 'edit'}
                        initialTool={chinProtectTool}
                        previewSpeakingDeform={previewSpeakingDeform}
                        onTogglePreviewSpeakingDeform={handleTogglePreviewSpeakingDeform}
                        onUpdateThroatConfig={(patch) => handleUpdateThroatConfig(patch)}
                        onClose={() => setEditingChinProtectMask(false)}
                      />
                    </Suspense>
                  )}

                  {editingAnchors && editingHairRegionMask && (
                    <Suspense fallback={null}>
                      <HairRegionMaskPainter
                        landmarks={landmarks}
                        zoom={anchorZoom}
                        dockContainer={hairRegionDockEl}
                        suppressPaint={isPinchingStage || spacePanHeld || anchorCanvasTool !== 'edit'}
                        initialTool={hairRegionTool}
                        onUpdateHairRegion={(patch) => {
                          const nextLm = cloneLandmarks(landmarksRef.current);
                          if ('hairRegionMaskDataUrl' in patch) {
                            if (patch.hairRegionMaskDataUrl) {
                              nextLm.hairRegionMaskDataUrl = patch.hairRegionMaskDataUrl;
                            } else {
                              delete nextLm.hairRegionMaskDataUrl;
                            }
                          }
                          if ('hairRegionMaskEnabled' in patch) {
                            if (typeof patch.hairRegionMaskEnabled === 'boolean') {
                              nextLm.hairRegionMaskEnabled = patch.hairRegionMaskEnabled;
                            } else {
                              delete nextLm.hairRegionMaskEnabled;
                            }
                          }
                          if ('hairWindConfig' in patch && patch.hairWindConfig) {
                            nextLm.hairWindConfig = patch.hairWindConfig;
                          }
                          handleLandmarksChange(nextLm);
                        }}
                        onAutoDetectHairMediaPipe={handleAutoDetectHairMediaPipe}
                        mediaPipeHairFitting={mediaPipeHairFitting}
                        mediaPipeHairStatus={mediaPipeHairStatus}
                        onClose={() => setEditingHairRegionMask(false)}
                      />
                    </Suspense>
                  )}

                  {editingAnchors && editingNeckRegionMask && (
                    <Suspense fallback={null}>
                      <NeckRegionMaskPainter
                        landmarks={landmarks}
                        zoom={anchorZoom}
                        dockContainer={neckRegionDockEl}
                        suppressPaint={isPinchingStage || spacePanHeld || anchorCanvasTool !== 'edit'}
                        initialTool={neckRegionTool}
                        onUpdateNeckRegion={(patch) => {
                          const nextLm = cloneLandmarks(landmarksRef.current);
                          if ('neckRegionMaskDataUrl' in patch) {
                            if (patch.neckRegionMaskDataUrl) {
                              nextLm.neckRegionMaskDataUrl = patch.neckRegionMaskDataUrl;
                            } else {
                              delete nextLm.neckRegionMaskDataUrl;
                            }
                          }
                          if ('neckRegionMaskEnabled' in patch) {
                            if (typeof patch.neckRegionMaskEnabled === 'boolean') {
                              nextLm.neckRegionMaskEnabled = patch.neckRegionMaskEnabled;
                            } else {
                              delete nextLm.neckRegionMaskEnabled;
                            }
                          }
                          handleLandmarksChange(nextLm);
                        }}
                        onAutoDetectNeckMediaPipe={handleAutoDetectNeckMediaPipe}
                        mediaPipeNeckFitting={mediaPipeNeckFitting}
                        mediaPipeNeckStatus={mediaPipeNeckStatus}
                        onClose={() => setEditingNeckRegionMask(false)}
                      />
                    </Suspense>
                  )}

                  {editingAnchors && editingArmRegionMask && (
                    <Suspense fallback={null}>
                      <ArmRegionMaskPainter
                        landmarks={landmarks}
                        zoom={anchorZoom}
                        dockContainer={armRegionDockEl}
                        suppressPaint={isPinchingStage || spacePanHeld || anchorCanvasTool !== 'edit'}
                        initialTool={armRegionTool}
                        onUpdateArmRegion={(patch) => {
                          const nextLm = cloneLandmarks(landmarksRef.current);
                          if ('armRegionMaskDataUrl' in patch) {
                            if (patch.armRegionMaskDataUrl) {
                              nextLm.armRegionMaskDataUrl = patch.armRegionMaskDataUrl;
                            } else {
                              delete nextLm.armRegionMaskDataUrl;
                            }
                          }
                          if ('armRegionMaskEnabled' in patch) {
                            if (typeof patch.armRegionMaskEnabled === 'boolean') {
                              nextLm.armRegionMaskEnabled = patch.armRegionMaskEnabled;
                            } else {
                              delete nextLm.armRegionMaskEnabled;
                            }
                          }
                          handleLandmarksChange(nextLm);
                        }}
                        onClose={() => setEditingArmRegionMask(false)}
                      />
                    </Suspense>
                  )}

                  {editingAnchors && editingEyeIrisMask && (
                    <Suspense fallback={null}>
                      <EyeIrisMaskPainter
                        landmarks={landmarks}
                        zoom={anchorZoom}
                        dockContainer={eyeIrisDockEl}
                        suppressPaint={isPinchingStage || spacePanHeld || anchorCanvasTool !== 'edit'}
                        initialTool={eyeIrisTool}
                        onFocusEyesZoom={handleFocusEyesZoomStable}
                        onUpdateSymmetricPupilPosition={handleUpdateSymmetricPupilPosition}
                        onUpdateIrisMask={(patch) => {
                          const nextLm = cloneLandmarks(landmarksRef.current);
                          if ('eyeIrisMaskDataUrl' in patch) {
                            if (patch.eyeIrisMaskDataUrl) {
                              nextLm.eyeIrisMaskDataUrl = patch.eyeIrisMaskDataUrl;
                            } else {
                              delete nextLm.eyeIrisMaskDataUrl;
                            }
                          }
                          if ('eyeIrisMaskEnabled' in patch) {
                            if (typeof patch.eyeIrisMaskEnabled === 'boolean') {
                              nextLm.eyeIrisMaskEnabled = patch.eyeIrisMaskEnabled;
                            } else {
                              delete nextLm.eyeIrisMaskEnabled;
                            }
                          }
                          handleLandmarksChange(nextLm);
                        }}
                        onUnifyScleraBase={(enable) => handleUnifyScleraColor(enable, 'both')}
                        onClose={() => setEditingEyeIrisMask(false)}
                      />
                    </Suspense>
                  )}
                </div>

                {editingAnchors && editingHeadMask && landmarks.headSphere?.enabled && landmarks.headSphere?.meshData && (
                  <div
                    ref={setHeadMaskDockEl}
                    className="pointer-events-none absolute inset-0 z-40"
                  />
                )}

                {editingAnchors && editingChinProtectMask && (
                  <div
                    ref={setChinProtectDockEl}
                    className="pointer-events-none absolute inset-0 z-40"
                  />
                )}

                {editingAnchors && editingHairRegionMask && (
                  <div
                    ref={setHairRegionDockEl}
                    className="pointer-events-none absolute inset-0 z-40"
                  />
                )}

                {editingAnchors && editingNeckRegionMask && (
                  <div
                    ref={setNeckRegionDockEl}
                    className="pointer-events-none absolute inset-0 z-40"
                  />
                )}

                {editingAnchors && editingEyeIrisMask && (
                  <div
                    ref={setEyeIrisDockEl}
                    className="pointer-events-none absolute inset-0 z-40"
                  />
                )}

                {editingAnchors && editingArmRegionMask && (
                  <div
                    ref={setArmRegionDockEl}
                    className="pointer-events-none absolute inset-0 z-40"
                  />
                )}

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
                {stageMode === 'setup' && editingAnchors && !editingHeadMask && !editingChinProtectMask && !editingHairRegionMask && !editingNeckRegionMask && !editingEyeIrisMask && (
                  <Suspense fallback={null}>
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
                  </Suspense>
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
                      mouthEdgeEditMode={mouthEdgeEditMode}
                      onSetMouthEdgeEditMode={setMouthEdgeEditMode}
                      onPushUndoSnapshot={pushUndoSnapshot}
                      onSpeakPhonemeTestText={(text) => {
                        flushSharedPhonemeStore();
                        stopGeneratedAudioPlayback();
                        void speakTextWithAvatar(text, {
                          browserOnly: chatVoiceMode === 'browser',
                          label: '音素口型测试',
                          onNotice: setAnalyzeError,
                        }).catch(() => {
                          speakWithBrowserFallback(text);
                        });
                      }}
                      onStopPhonemeTestAudio={stopGeneratedAudioPlayback}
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
                      onUpdateEyebrowConfig={handleUpdateEyebrowConfig}
                      onAutoDetectBrowsMediaPipe={handleAutoDetectBrowsMediaPipe}
                      mediaPipeBrowFitting={mediaPipeBrowFitting}
                      mediaPipeBrowStatus={mediaPipeBrowStatus}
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
                      onAutoDetectBodyRig={handleDetectBodyRig}
                      isDetectingBodyRig={isDetectingBodyRig}
                      bodyRigNotice={bodyRigNotice}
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
                      editingHeadMask={editingHeadMask}
                      onToggleEditingHeadMask={handleToggleEditingHeadMask}
                      editingChinProtectMask={editingChinProtectMask}
                      onToggleEditingChinProtectMask={handleToggleEditingChinProtectMask}
                      editingHairRegionMask={editingHairRegionMask}
                      onToggleEditingHairRegionMask={handleToggleEditingHairRegionMask}
                      onAutoDetectHairMediaPipe={handleAutoDetectHairMediaPipe}
                      mediaPipeHairFitting={mediaPipeHairFitting}
                      mediaPipeHairStatus={mediaPipeHairStatus}
                      onAutoDetectNeckMediaPipe={handleAutoDetectNeckMediaPipe}
                      mediaPipeNeckFitting={mediaPipeNeckFitting}
                      mediaPipeNeckStatus={mediaPipeNeckStatus}
                      editingNeckRegionMask={editingNeckRegionMask}
                      onToggleEditingNeckRegionMask={handleToggleEditingNeckRegionMask}
                      editingArmRegionMask={editingArmRegionMask}
                      onToggleEditingArmRegionMask={handleToggleEditingArmRegionMask}
                      onEstimateDepthAnything={handleEstimateDepthAnything}
                      depthAnythingRunning={depthAnythingRunning}
                      depthAnythingStatus={depthAnythingStatus}
                      editingEyeIrisMask={editingEyeIrisMask}
                      onToggleEditingEyeIrisMask={handleToggleEditingEyeIrisMask}
                      onAutoDetectEyesMediaPipe={handleAutoDetectEyesMediaPipe}
                      onAutoDetectPupilsMediaPipe={handleAutoDetectPupilsMediaPipe}
                      onUpdateSymmetricPupilPosition={handleUpdateSymmetricPupilPosition}
                      pupilSymmetry={pupilSymmetry}
                      onChangePupilSymmetry={handleChangePupilSymmetry}
                      onLandmarksChange={handleLandmarksChange}
                      onSamplePortraitHexAt={(clientX, clientY) => {
                        const c = canvasRef.current;
                        const prep = bufferRef.current;
                        if (!c || !prep?.buffer) return null;
                        const rect = c.getBoundingClientRect();
                        if (rect.width <= 0 || rect.height <= 0) return null;
                        const nx = (clientX - rect.left) / rect.width;
                        const ny = (clientY - rect.top) / rect.height;
                        if (nx < 0 || nx > 1 || ny < 0 || ny > 1) return null;
                        const bw = prep.buffer.width;
                        const bh = prep.buffer.height;
                        const px = Math.max(0, Math.min(bw - 1, Math.round(nx * (bw - 1))));
                        const py = Math.max(0, Math.min(bh - 1, Math.round(ny * (bh - 1))));
                        const idx = (py * bw + px) * 4;
                        const r = prep.pixels[idx];
                        const g = prep.pixels[idx + 1];
                        const b = prep.pixels[idx + 2];
                        if (r === undefined || g === undefined || b === undefined) return null;
                        const toHex = (n: number) => n.toString(16).padStart(2, '0');
                        return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
                      }}
                      onUnifyScleraColor={handleUnifyScleraColor}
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
            <Suspense fallback={null}>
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
            </Suspense>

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
            <Suspense fallback={<div className="h-96 rounded-xl border border-slate-200/90 bg-white/80" />}>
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
                avatarOffsetY={avatarOffsetY}
                avatarScale={avatarScale}
                backdropMode={backdropMode}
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
                handleFitCompletePersonPortrait={handleFitCompletePersonPortrait}
                handleImportAnchorJson={handleImportAnchorJson}
                handlePhotoUpload={handlePhotoUpload}
                handleReplaceCurrentPhoto={handleReplaceCurrentPhoto}
                handleReanalyzeCurrent={handleReanalyzeCurrent}
                handleResetEyeCustomization={handleResetEyeCustomization}
                handleResetEyebrowConfig={handleResetEyebrowConfig}
                handleResetGlassesConfig={handleResetGlassesConfig}
                handleRestoreOriginalPortrait={handleRestoreOriginalPortrait}
                handleSaveAnchorConfig={handleSaveAnchorConfig}
                handleSaveUploadedPortrait={handleSaveUploadedPortrait}
                handleSelectPreset={handleSelectPreset}
                isFittedPortraitApplied={isFittedPortraitApplied}
                portraitFitFillMode={portraitFitFillMode}
                portraitFitNotice={portraitFitNotice}
                portraitFitScale={portraitFitScale}
                portraitFitVerticalAlign={portraitFitVerticalAlign}
                rawUploadedPortraitSrc={rawUploadedPortraitSrc}
                setPortraitFitFillMode={setPortraitFitFillMode}
                setPortraitFitScale={setPortraitFitScale}
                setPortraitFitVerticalAlign={setPortraitFitVerticalAlign}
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
                  avatarExpression={avatarExpression}
                  emotionOcularMap={emotionOcularMap}
                  onPreviewExpression={handlePreviewExpressionFromOral}
                  focusRequest={oralStudioFocusRequest}
                  onOpenPhonemeAnchorFullscreen={handleOpenPhonemeAnchorFullscreen}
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
                configEmotionId={configEmotionId}
                copiedRules={copiedRules}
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
                landmarks={landmarks}
                lastEmotionUpdateTimeRef={lastEmotionUpdateTimeRef}
                liveBpmTextRef={liveBpmTextRef}
                manualGestureOverride={manualGestureOverride}
                previewEmotionMappingOnStage={previewEmotionMappingOnStage}
                setActiveAnimationId={setActiveAnimationId}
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
                standbyOcularVersionRef={standbyOcularVersionRef}
                targetEmotionIntensityRef={targetEmotionIntensityRef}
                vfxMode={vfxMode}
                mouthExpressiveConfig={mouthExpressiveConfig}
                onChangeMouthExpressiveConfig={handleChangeMouthExpressiveConfig}
                onOpenEmotionMouthAnchorEditor={handleOpenEmotionMouthAnchorEditor}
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
            </Suspense>
          </div>
          )}
        </section>

        {/* Google Meet Broadcast Workspace & Guide (Setup Mode only) */}
        {stageMode === 'setup' && (
        <Suspense fallback={null}>
          <MeetSection
            handleTogglePip={handleTogglePip}
            isLive={isLive}
            isPipActive={isPipActive}
          />
        </Suspense>
        )}
      </main>

      {/* Fixed Mobile Bottom Thumb-Zone Navigation Bar (Setup Mode only) */}
      {stageMode === 'setup' && (
      <Suspense fallback={null}>
        <MobileBottomNav
          isLiveRef={isLiveRef}
          setOralDebugActive={setOralDebugActive}
          setStudioInspectorTab={setStudioInspectorTab}
          studioInspectorTab={studioInspectorTab}
        />
      </Suspense>
      )}
      {showSetupAuthModal && (
        <Suspense fallback={null}>
          <SetupAuthModal
            handleSubmitSetupAuth={handleSubmitSetupAuth}
            setSetupAuthAnswer={setSetupAuthAnswer}
            setSetupAuthError={setSetupAuthError}
            setShowSetupAuthModal={setShowSetupAuthModal}
            setupAuthAnswer={setupAuthAnswer}
            setupAuthError={setupAuthError}
          />
        </Suspense>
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
            onReplacePortraitFile={handleReplaceCurrentPhoto}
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

      {isGlobalSearchOpen && (
        <Suspense fallback={null}>
          <GlobalSearchModal
            isOpen={isGlobalSearchOpen}
            onClose={() => setIsGlobalSearchOpen(false)}
            setStudioInspectorTab={setStudioInspectorTab}
            handleReturnToCleanFullscreen={handleReturnToCleanFullscreen}
            handleToggleLiveVideo={handleToggleLiveVideo}
            isLive={isLive}
            handleChangeMouthStyle={handleChangeMouthStyle}
            setOralDebugActive={setOralDebugActive}
            setShowQuickSwitcherModal={setShowQuickSwitcherModal}
            setShowAvatarProfileModal={setShowAvatarProfileModal}
          />
        </Suspense>
      )}

      {/* Live mirror of the real render canvas while tuning parameters in setup mode */}
      {stageMode !== 'clean' && (
        <Suspense fallback={null}>
          <StickyPreview
            sourceCanvasRef={canvasRef}
            renderSeqRef={canvasRenderSeqRef}
            landmarks={landmarks}
          />
        </Suspense>
      )}
    </div>
  );
}
