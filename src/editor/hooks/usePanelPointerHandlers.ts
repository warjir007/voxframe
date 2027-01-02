// usePanelPointerHandlers: stage pointer, panel selection and editor toggle handlers
// Split from App.tsx (behaviour-preserving modularization). Statements moved
// verbatim in original relative order; former App locals arrive via the typed
// AppContext (ctx). Forward references to later logic modules read ctx.* at
// call time, matching the original closure over later declarations.

import { cloneLandmarks } from '../../core/anchorStorage';
import { type OralDebugPoseParams } from '../../core/oralPresets';
import { type Point2D, type MouthExpressiveConfig } from '../../core/types';
import { ANCHOR_META, type AnchorOrganTab } from '../lib/anchorTransforms';
import { cloneBodyRig } from '../lib/defaults';
import { useStagePointerHandlers } from './useStagePointerHandlers';
import { useEffect, useRef, useCallback } from 'react';
import { flushSharedPhonemeStore } from './useSharedPhonemeLibrary';
import type { AfterAnchorEditingHandlers } from './useAnchorEditingHandlers';
import { canEnterAvatarSetup } from '../../core/setupAuthGate';

export function usePanelPointerHandlers(appCtx: AfterAnchorEditingHandlers) {
  const { editingAnchors, setEditingAnchors, placingEyeStep, setPlacingEyeStep, setPreviewSpeakingDeform, previewSpeakingDeformRef, setShowAnchorMeshOverlay, showAnchorMeshOverlayRef, setStageMode, setupUnlocked, setSetupUnlocked, setShowSetupAuthModal, setupAuthAnswer, setSetupAuthAnswer, setSetupAuthError, anchorFullscreen, setAnchorFullscreen, anchorOrganTab, setAnchorOrganTab, setAnchorNudgeTarget, selectedAnchorKey, setSelectedAnchorKey, setIsolateGlassesLayer, setGlassesSymmetric, nudgeMouthStep, setSyncJawWithMouth, setSyncBrowWithEyes, setShowEyeRigAnchors, setShowDetailedLipAnchors, setInsertLipPointMode, setShowFineEyeContour, setInsertEyePointMode, setInsertHiddenLidPointMode, setPreviewBlinkHold, setShowFineBrowContour, setInsertBrowPointMode, setInsertFacePointMode, setFreezeAnchorSway, setMobileEditorExpandedStage, setAnchorZoom, setAnchorPan, setIsPanningStage, anchorCanvasTool, setAnchorCanvasTool, spacePanHeld, setSpacePanHeld, isPinchingStage, setIsPinchingStage, setMarqueeZoomRect, autoFocusAnchor, setAutoFocusAnchor, setFadeMode, setFadeEyes, setFadeMouth, setShowVisemeTuneInEditor, setMouthEdgeEditMode, setShowOcclusionInEditor, selectedBodyAnchorId, setSelectedBodyAnchorId, anchorSelectionLocked, setAnchorSelectionLocked, setSecondaryAnchorKey, pickingSecondaryMode, setPickingSecondaryMode, setIsDraggingAnchorOverlay, setLoopAudio, setMouthExpressiveConfig, setOralDebugActive, setOralDebugAutoCycle, setOralDebugParams, setBodyRig, setAnchorEditTarget, setHeadTurnDebug, setShowHandAnchorStudio, setHandAnchorStudioSide, stageViewportRef, stageInnerTransformRef, marqueeBoxElRef, marqueeRectRef, isDraggingAnchorOverlayRef, wheelCommitTimerRef, anchorZoomRef, anchorPanRef, anchorTouchPtsRef, pinchStartRef, marqueeStartRef, panDragStartRef, bufferRef, loadedPortraitSrcRef, freezeAnchorSwayRef, previewBlinkHoldRef, landmarksRef, bodyRigRef, standbyOcularVersionRef, mouthExpressiveConfigRef, oralDebugActiveRef, oralDebugAutoCycleRef, oralDebugParamsRef, oralDebugVersionRef, dragStartSnapshotRef, pushUndoSnapshot, refreshPortraitBuffer, handleSaveAnchorConfig, clampPan, applyStageTransformDom, updateAnchorZoom, zoomAtViewportClientPoint, handleFocusActiveTarget, handleToggleEditingAnchors, handleUndoAnchor, handleRedoAnchor, handleResetViewportToOrigin, handleResetToOrigin, handleResetPresetAnchors, handleResetSelectedAnchorToOrigin, handleToggleAnchorFullscreen, handleFocusMouthZoom, handleFocusEyesZoom, handleFocusBrowsZoom, handleAddLipAnchorPair, handleAddEyeContourAnchor, handleAddBrowContourAnchor, handlePlaySampleVoiceInEditor, handleNudgeSelectedAnchors, handleUpdateGlassesConfig, handleRotateSelectedAnchors } = appCtx;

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
    if (canEnterAvatarSetup(setupUnlocked)) {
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
      flushSharedPhonemeStore();
      setMouthEdgeEditMode('off');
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

  const handleToggleVisemeTuneInEditor = useCallback(() => {
    setShowVisemeTuneInEditor((v) => {
      const next = !v;
      setMouthEdgeEditMode((curr) =>
        next ? 'viseme' : curr === 'viseme' ? 'off' : curr
      );
      return next;
    });
  }, []);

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
  return { handleStagePointerDownCapture, handleStagePointerMoveCapture, handleStagePointerUpCapture, handleStagePointerDown, handleStagePointerMove, handleStagePointerUp, handleStagePointerLeave, handleOpenAvatarSetup, handleSubmitSetupAuth, handleReturnToCleanFullscreen, editorActionRefs, handleOverlayDragStateChange, handleOverlayFocusPoint, handleOverlayPickSecondaryKey, handleOverlaySelectAnchorKey, handleOverlaySelectBodyAnchor, handlePanelSelectOrganTab, handlePanelSelectAnchorKey, handlePanelSelectBodyAnchorId, handlePanelAddLipPair, handlePanelAddEyeAnchor, handlePanelAddBrowAnchor, handleToggleAutoFocus, handleToggleFreezeAnchorSway, handleToggleShowAnchorMeshOverlay, handleTogglePreviewSpeakingDeform, handleToggleFadeEyes, handleToggleFadeMouth, handleToggleSyncJawWithMouth, handleToggleDetailedLipAnchors, handleToggleInsertLipPointMode, handleToggleInsertFacePointMode, handleToggleVisemeTuneInEditor, handleToggleSyncBrowWithEyes, handleToggleEyeRigAnchors, handleToggleFineEyeContour, handleToggleInsertEyePointMode, handleToggleInsertHiddenLidPointMode, handleHoldPreviewBlink, handleToggleOcclusionInEditor, handleToggleFineBrowContour, handleToggleInsertBrowPointMode, handleToggleGlassesSymmetric, handleToggleIsolateGlassesLayer, handleResetBodyIk, handleOpenHandStudioFromPanel, handleToggleSelectionLocked, handleSelectSecondaryAnchorFromPanel, handleTogglePickingSecondary, handleToggleLoopAudio, handleSaveAnchorFromPanel, handleResetPresetFromPanel, handleResetToOriginFromPanel, handleResetSelectedAnchorFromPanel, handleUndoFromPanel, handleRedoFromPanel, handlePlaySampleFromPanel, handleDoneEditingFromPanel, handleFocusMouthZoomStable, handleFocusEyesZoomStable, handleFocusBrowsZoomStable, handleStartPlaceEyesStable, handleStartPlaceLeftEyeStable, handleStartPlaceRightEyeStable, handleChangeMouthExpressiveConfig, handleToggleOralDebugActive, handleToggleOralDebugAutoCycle, handleChangeOralParams };
}

export type AfterPanelPointerHandlers = AfterAnchorEditingHandlers & ReturnType<typeof usePanelPointerHandlers>;
