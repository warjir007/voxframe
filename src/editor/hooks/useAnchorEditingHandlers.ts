// useAnchorEditingHandlers: anchor editing session, undo/redo and eye-placement handlers
// Split from App.tsx (behaviour-preserving modularization). Statements moved
// verbatim in original relative order; former App locals arrive via the typed
// AppContext (ctx). Forward references to later logic modules read ctx.* at
// call time, matching the original closure over later declarations.

import { cloneLandmarks, deriveThroatAnchor, DEFAULT_EYE_RADIUS_NORM, VISEME_EDGE_ANCHOR_MIRROR, findMirrorExtraEdgeAnchor, clampVisemeEdgeAnchors } from '../../core/anchorStorage';
import { getOrCreateLanguageLibrary } from '../../core/phoneme';
import { type OralDebugPoseParams } from '../../core/oralPresets';
import { AVATAR_PRESETS } from '../../core/presets';
import { type FaceLandmarks, type BodyRigState, type Point2D, type VisemeEdgeAnchors } from '../../core/types';
import { buildDefaultBodyRigFromFace } from '../../player/api/bodyRigEngine';
import { setPreviewPhonemeEdgeAnchors } from '../../player/api/phonemeVisemes';
import { placeEyeAnchor } from '../lib/anchorTransforms';
import { cloneBodyRig } from '../lib/defaults';
import { useAnchorConfigHandlers } from './useAnchorConfigHandlers';
import {
  clonePhonemeLibraryStore,
  commitSharedPhonemeStore,
  flushSharedPhonemeStore,
  getSharedPhonemeSnapshot,
  selectSharedPhonemeEntryAndPreview,
  updateSharedPhonemeEdgeAnchors,
} from './useSharedPhonemeLibrary';
import { useCallback } from 'react';
import type { AfterRecordingStageHandlers } from '../../app/logic/useRecordingStageHandlers';

export function useAnchorEditingHandlers(appCtx: AfterRecordingStageHandlers) {
  const { selectedPresetId, analysis, setAnalysis, landmarks, setLandmarks, setAnalyzeError, setEditingAnchors, setPlacingEyeStep, setPreviewEyeInEditor, setAnchorFullscreen, anchorOrganTab, setAnchorOrganTab, anchorNudgeTarget, setAnchorNudgeTarget, selectedAnchorKey, setSelectedAnchorKey, setIrisScaleTarget, pupilSymmetry, setPupilSymmetry, syncJawWithMouth, syncBrowWithEyes, setShowEyeRigAnchors, showDetailedLipAnchors, setShowDetailedLipAnchors, setInsertLipPointMode, setShowFineEyeContour, setInsertEyePointMode, setShowFineBrowContour, setInsertBrowPointMode, setInsertFacePointMode, setMobileEditorExpandedStage, anchorZoom, setAnchorZoom, setAnchorPan, setAnchorCanvasTool, setSpacePanHeld, setIsPinchingStage, setMarqueeZoomRect, setOcclusionEditSide, selectedBodyAnchorId, setAnchorSelectionLocked, setSecondaryAnchorKey, setPickingSecondaryMode, isLive, setIsLive, ttsText, isPlayingGeneratedAudio, chatVoiceMode, setAnchorSaveNotice, setBodyRig, anchorEditTarget, setAnchorEditTarget, stageViewportRef, stageInnerTransformRef, marqueeRectRef, wheelCommitTimerRef, anchorZoomRef, anchorPanRef, anchorTouchPtsRef, pinchStartRef, marqueeStartRef, bufferRef, loadedPortraitSrcRef, previewEyeInEditorRef, landmarksRef, bodyRigRef, standbyOcularVersionRef, setCanUndoAnchor, setCanRedoAnchor, undoAnchorStackRef, redoAnchorStackRef, initialAnchorLandmarksRef, initialAnchorBodyRigRef, lastNudgeTimeRef, pushUndoSnapshot, refreshPortraitBuffer, stopMicrophone, stopGeneratedAudioPlayback, stopLiveAudioCall, speakTextWithAvatar, clampPan, applyStageTransformDom, updateAnchorZoom, mobileTopHeaderDragRef, mobileTopHeaderIsDownRef, mobileTopHeaderStartXRef, mobileTopHeaderScrollLeftRef, mobileTopHeaderHasMovedRef, mediaPipeFitting, setMediaPipeFitting, setMediaPipeStatus, mediaPipeEyeFitting, setMediaPipeEyeFitting, setMediaPipeEyeStatus, mediaPipeMouthFitting, setMediaPipeMouthFitting, setMediaPipeMouthStatus, mouthEdgeEditMode, setMouthEdgeEditMode, mouthExpressiveConfigRef, setMouthExpressiveConfig, selectedVisemeInEditor, setShowVisemeTuneInEditor, oralDebugActiveRef, setOralDebugActive, oralDebugAutoCycleRef, setOralDebugAutoCycle, oralDebugParamsRef, setOralDebugParams, oralDebugVersionRef } = appCtx;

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
        flushSharedPhonemeStore();
        setMouthEdgeEditMode('off');
        if (!oralDebugActiveRef.current) {
          setPreviewPhonemeEdgeAnchors(null, false);
        }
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

    const curPh = getSharedPhonemeSnapshot();
    redoAnchorStackRef.current.push({
      landmarks: cloneLandmarks(landmarksRef.current),
      bodyRig: cloneBodyRig(bodyRigRef.current),
      phonemeStore: clonePhonemeLibraryStore(curPh.store),
      phonemeSelectedId: curPh.selectedId,
      mouthExpressiveConfig: mouthExpressiveConfigRef.current
        ? {
            ...mouthExpressiveConfigRef.current,
            ...(mouthExpressiveConfigRef.current.visemeTuning
              ? { visemeTuning: { ...mouthExpressiveConfigRef.current.visemeTuning } }
              : {}),
          }
        : undefined,
    });

    landmarksRef.current = prevSnapshot.landmarks;
    bodyRigRef.current = prevSnapshot.bodyRig;
    standbyOcularVersionRef.current += 1;
    setLandmarks(prevSnapshot.landmarks);
    setBodyRig(prevSnapshot.bodyRig);

    if (prevSnapshot.phonemeStore) {
      commitSharedPhonemeStore(clonePhonemeLibraryStore(prevSnapshot.phonemeStore), {
        immediate: false,
        selectedId: prevSnapshot.phonemeSelectedId,
      });
      if (mouthEdgeEditMode === 'phoneme') {
        const lib = getOrCreateLanguageLibrary(
          prevSnapshot.phonemeStore,
          prevSnapshot.phonemeStore.activeLanguage
        );
        const restoredEntry =
          lib.phonemes.find((p) => p.id === (prevSnapshot.phonemeSelectedId ?? curPh.selectedId)) ??
          lib.phonemes[0];
        setPreviewPhonemeEdgeAnchors(restoredEntry?.edgeAnchors ?? null, true);
      }
    }
    if (prevSnapshot.mouthExpressiveConfig) {
      mouthExpressiveConfigRef.current = prevSnapshot.mouthExpressiveConfig;
      oralDebugVersionRef.current += 1;
      setMouthExpressiveConfig(prevSnapshot.mouthExpressiveConfig);
    }

    setCanUndoAnchor(stack.length > 0);
    setCanRedoAnchor(true);

    if (bufferRef.current && loadedPortraitSrcRef.current) {
      refreshPortraitBuffer(loadedPortraitSrcRef.current, prevSnapshot.landmarks);
    }
    setAnchorSaveNotice('已撤销上一步操作');
    window.setTimeout(() => setAnchorSaveNotice((c) => (c === '已撤销上一步操作' ? null : c)), 1400);
  }, [mouthEdgeEditMode, refreshPortraitBuffer]);

  const handleRedoAnchor = useCallback(() => {
    const stack = redoAnchorStackRef.current;
    if (stack.length === 0) return;
    const nextSnapshot = stack.pop()!;

    const curPh = getSharedPhonemeSnapshot();
    undoAnchorStackRef.current.push({
      landmarks: cloneLandmarks(landmarksRef.current),
      bodyRig: cloneBodyRig(bodyRigRef.current),
      phonemeStore: clonePhonemeLibraryStore(curPh.store),
      phonemeSelectedId: curPh.selectedId,
      mouthExpressiveConfig: mouthExpressiveConfigRef.current
        ? {
            ...mouthExpressiveConfigRef.current,
            ...(mouthExpressiveConfigRef.current.visemeTuning
              ? { visemeTuning: { ...mouthExpressiveConfigRef.current.visemeTuning } }
              : {}),
          }
        : undefined,
    });

    landmarksRef.current = nextSnapshot.landmarks;
    bodyRigRef.current = nextSnapshot.bodyRig;
    standbyOcularVersionRef.current += 1;
    setLandmarks(nextSnapshot.landmarks);
    setBodyRig(nextSnapshot.bodyRig);

    if (nextSnapshot.phonemeStore) {
      commitSharedPhonemeStore(clonePhonemeLibraryStore(nextSnapshot.phonemeStore), {
        immediate: false,
        selectedId: nextSnapshot.phonemeSelectedId,
      });
      if (mouthEdgeEditMode === 'phoneme') {
        const lib = getOrCreateLanguageLibrary(
          nextSnapshot.phonemeStore,
          nextSnapshot.phonemeStore.activeLanguage
        );
        const restoredEntry =
          lib.phonemes.find((p) => p.id === (nextSnapshot.phonemeSelectedId ?? curPh.selectedId)) ??
          lib.phonemes[0];
        setPreviewPhonemeEdgeAnchors(restoredEntry?.edgeAnchors ?? null, true);
      }
    }
    if (nextSnapshot.mouthExpressiveConfig) {
      mouthExpressiveConfigRef.current = nextSnapshot.mouthExpressiveConfig;
      oralDebugVersionRef.current += 1;
      setMouthExpressiveConfig(nextSnapshot.mouthExpressiveConfig);
    }

    setCanUndoAnchor(true);
    setCanRedoAnchor(stack.length > 0);

    if (bufferRef.current && loadedPortraitSrcRef.current) {
      refreshPortraitBuffer(loadedPortraitSrcRef.current, nextSnapshot.landmarks);
    }
    setAnchorSaveNotice('已重做操作');
    window.setTimeout(() => setAnchorSaveNotice((c) => (c === '已重做操作' ? null : c)), 1400);
  }, [mouthEdgeEditMode, refreshPortraitBuffer]);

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
    if ((anchorOrganTab === 'mouth' || anchorOrganTab === 'all') && mouthEdgeEditMode === 'phoneme') {
      const snap = getSharedPhonemeSnapshot();
      const lib = getOrCreateLanguageLibrary(snap.store, snap.store.activeLanguage);
      const entry = lib.phonemes.find((p) => p.id === snap.selectedId) ?? lib.phonemes[0];
      if (!entry) return;
      pushUndoSnapshot();
      const target = snap.selectedEdgeTarget;
      const sym = snap.edgeSymmetry;
      const curEdges = entry.edgeAnchors;
      if (target.kind === 'extra') {
        const extraList = curEdges?.extraPoints ?? [];
        const curPt = extraList.find((p) => p.id === target.id);
        const mirrorPt = curPt && sym ? findMirrorExtraEdgeAnchor(extraList, curPt) : undefined;
        const nextList = extraList.map((pt) =>
          pt.id === target.id || (mirrorPt && pt.id === mirrorPt.id)
            ? { ...pt, du: 0, dv: 0 }
            : pt
        );
        updateSharedPhonemeEdgeAnchors(
          entry.id,
          clampVisemeEdgeAnchors({ ...(curEdges ?? {}), extraPoints: nextList }),
          false
        );
      } else {
        const draft: VisemeEdgeAnchors = { ...(curEdges ?? {}) };
        delete draft[target.key];
        if (sym) {
          const mKey = VISEME_EDGE_ANCHOR_MIRROR[target.key];
          delete draft[mKey];
        }
        updateSharedPhonemeEdgeAnchors(entry.id, clampVisemeEdgeAnchors(draft), false);
      }
      setAnchorSaveNotice('已归零选中唇边锚点');
      window.setTimeout(() => setAnchorSaveNotice((c) => (c === '已归零选中唇边锚点' ? null : c)), 1800);
      return;
    }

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
  }, [anchorOrganTab, mouthEdgeEditMode, selectedBodyAnchorId, selectedAnchorKey, pushUndoSnapshot]);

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
    const lm = landmarksRef.current;
    const mouthCenterX = (lm.mouthLeft.x + lm.mouthRight.x) / 2;
    const mouthCenterY = (lm.upperLip.y + lm.lowerLip.y) / 2;
    updateAnchorZoom(2.6, { x: mouthCenterX, y: mouthCenterY });
  };

  const handleOpenPhonemeAnchorFullscreen = useCallback(
    (entryId?: string, poseOverride?: OralDebugPoseParams) => {
      const snap = getSharedPhonemeSnapshot();
      const targetId = entryId ?? snap.selectedId;
      const entry = targetId ? selectSharedPhonemeEntryAndPreview(targetId) : null;

      if (!isLive) {
        oralDebugActiveRef.current = true;
        oralDebugAutoCycleRef.current = false;
        setOralDebugActive(true);
        setOralDebugAutoCycle(false);
        const nextPose: OralDebugPoseParams | null = poseOverride
          ? { ...poseOverride }
          : entry
            ? {
                openness: entry.openness,
                spread: entry.spread,
                roundness: entry.roundness,
                lipPress: entry.lipPress,
                labiodental: entry.labiodental,
                tongueLift: entry.tongueLift,
                tongueCurl: entry.tongueCurl,
                tongueBlade: entry.tongueBlade,
                tongueProtrusion: entry.tongueProtrusion,
              }
            : null;
        if (nextPose) {
          oralDebugParamsRef.current = nextPose;
          setOralDebugParams(nextPose);
        }
        oralDebugVersionRef.current += 1;
      }

      initialAnchorLandmarksRef.current = cloneLandmarks(landmarksRef.current);
      initialAnchorBodyRigRef.current = cloneBodyRig(bodyRigRef.current);
      undoAnchorStackRef.current = [];
      redoAnchorStackRef.current = [];
      setCanUndoAnchor(false);
      setCanRedoAnchor(false);

      setPlacingEyeStep('idle');
      setShowVisemeTuneInEditor(false);
      setAnchorEditTarget('face');
      setAnchorOrganTab('mouth');
      setAnchorNudgeTarget('mouth');
      setSelectedAnchorKey(null);
      setMouthEdgeEditMode('phoneme');
      setEditingAnchors(true);
      setAnchorFullscreen(true);

      requestAnimationFrame(() => {
        requestAnimationFrame(() => {
          const lm = landmarksRef.current;
          const mouthCenterX = (lm.mouthLeft.x + lm.mouthRight.x) / 2;
          const mouthCenterY = (lm.upperLip.y + lm.lowerLip.y) / 2;
          updateAnchorZoom(2.6, { x: mouthCenterX, y: mouthCenterY });
        });
      });
    },
    [isLive, updateAnchorZoom]
  );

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
    landmarksRef, lastNudgeTimeRef, mouthEdgeEditMode,
    mouthExpressiveConfigRef, oralDebugVersionRef, previewEyeInEditorRef,
    pupilSymmetry, pushUndoSnapshot, selectedAnchorKey,
    selectedBodyAnchorId, selectedVisemeInEditor, setAnalyzeError, setAnchorSaveNotice,
    setBodyRig, setIrisScaleTarget, setLandmarks, setMouthExpressiveConfig,
    setOcclusionEditSide, setPreviewEyeInEditor, setPupilSymmetry,
    setSelectedAnchorKey, setShowDetailedLipAnchors, setShowEyeRigAnchors,
    setShowFineBrowContour, setShowFineEyeContour, showDetailedLipAnchors,
    speakTextWithAvatar, standbyOcularVersionRef, stopGeneratedAudioPlayback,
    syncBrowWithEyes, syncJawWithMouth, ttsText,
  });

  const handleAutoFitHeadCapsuleMediaPipe = useCallback(async () => {
    if (mediaPipeFitting) return;
    const prep = bufferRef.current;
    if (!prep?.buffer) {
      setMediaPipeStatus('请先加载或上传头像图片');
      return;
    }
    const mpSource = prep.sourceImage
      ? { canvas: prep.buffer, sourceImage: prep.sourceImage, crop: prep.crop }
      : prep.buffer;
    setMediaPipeFitting(true);
    setMediaPipeStatus('正在启动 MediaPipe...');
    try {
      const { detectHeadCapsuleWithMediaPipe } = await import('../lib/mediapipeHeadFit');
      const result = await detectHeadCapsuleWithMediaPipe(
        mpSource,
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
    const prep = bufferRef.current;
    if (!prep?.buffer) {
      setMediaPipeEyeStatus('请先加载或上传头像图片');
      return;
    }
    const mpSource = prep.sourceImage
      ? { canvas: prep.buffer, sourceImage: prep.sourceImage, crop: prep.crop }
      : prep.buffer;
    setMediaPipeEyeFitting(true);
    setMediaPipeEyeStatus('正在启动 MediaPipe 眼部检测...');
    try {
      const { detectEyeContoursWithMediaPipe } = await import('../lib/mediapipeHeadFit');
      const result = await detectEyeContoursWithMediaPipe(
        mpSource,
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

  const handleAutoDetectPupilsMediaPipe = useCallback(async () => {
    if (mediaPipeEyeFitting) return;
    const prep = bufferRef.current;
    if (!prep?.buffer) {
      setMediaPipeEyeStatus('请先加载或上传头像图片');
      return;
    }
    const mpSource = prep.sourceImage
      ? { canvas: prep.buffer, sourceImage: prep.sourceImage, crop: prep.crop }
      : prep.buffer;
    setMediaPipeEyeFitting(true);
    setMediaPipeEyeStatus('正在启动 MediaPipe 高清局部裁剪眼珠识别...');
    try {
      const { detectPupilsWithMediaPipe } = await import('../lib/mediapipeHeadFit');
      const result = await detectPupilsWithMediaPipe(
        mpSource,
        landmarksRef.current,
        (msg) => setMediaPipeEyeStatus(msg)
      );
      pushUndoSnapshot();
      landmarksRef.current = result.landmarks;
      standbyOcularVersionRef.current += 1;
      previewEyeInEditorRef.current = true;
      setPreviewEyeInEditor(true);
      setLandmarks(result.landmarks);
      setMediaPipeEyeStatus(result.summary);
      setAnchorSaveNotice?.(result.summary);
    } catch (err) {
      const message =
        err instanceof Error && err.message
          ? err.message
          : 'MediaPipe 眼珠识别失败，请确保双眼睁开或手动拖动青色眼珠外圈锚点';
      setMediaPipeEyeStatus(message);
    } finally {
      setMediaPipeEyeFitting(false);
    }
  }, [mediaPipeEyeFitting, pushUndoSnapshot, setAnchorSaveNotice, setLandmarks, setPreviewEyeInEditor]);

  const handleAutoDetectMouthMediaPipe = useCallback(async () => {
    if (mediaPipeMouthFitting) return;
    const prep = bufferRef.current;
    if (!prep?.buffer) {
      setMediaPipeMouthStatus('请先加载或上传头像图片');
      return;
    }
    const mpSource = prep.sourceImage
      ? { canvas: prep.buffer, sourceImage: prep.sourceImage, crop: prep.crop }
      : prep.buffer;
    setMediaPipeMouthFitting(true);
    setMediaPipeMouthStatus('正在启动 MediaPipe 嘴巴识别...');
    try {
      const { detectMouthWithMediaPipe } = await import('../lib/mediapipeHeadFit');
      const result = await detectMouthWithMediaPipe(
        mpSource,
        landmarksRef.current,
        (msg) => setMediaPipeMouthStatus(msg)
      );
      pushUndoSnapshot();
      landmarksRef.current = result.landmarks;
      standbyOcularVersionRef.current += 1;
      setLandmarks(result.landmarks);
      setShowDetailedLipAnchors(true);
      setMediaPipeMouthStatus(result.summary);
      setAnchorSaveNotice?.(result.summary);
      // Zoom to the mouth so every anchor can be checked/dragged immediately.
      const lm = result.landmarks;
      updateAnchorZoom(2.6, {
        x: (lm.mouthLeft.x + lm.mouthRight.x) / 2,
        y: (lm.upperLip.y + lm.lowerLip.y) / 2,
      });
    } catch (err) {
      const message =
        err instanceof Error && err.message
          ? err.message
          : 'MediaPipe 嘴巴识别失败，请重试或手动调整嘴巴锚点';
      setMediaPipeMouthStatus(message);
    } finally {
      setMediaPipeMouthFitting(false);
    }
  }, [mediaPipeMouthFitting, pushUndoSnapshot, setAnchorSaveNotice, setLandmarks, setShowDetailedLipAnchors]);

  return { stopAllPerformances, handleToggleEditingAnchors, handleStartPlaceEyes, handleStartPlaceLeftEye, handleStartPlaceRightEye, handleUndoAnchor, handleRedoAnchor, handleResetViewportToOrigin, handleResetToOrigin, handleResetPresetAnchors, handleResetSelectedAnchorToOrigin, handleResetBodyRigToFace, handlePlaceEyeClick, handleToggleAnchorFullscreen, handleOpenFullscreenAnchorEditor, handleOpenPhonemeAnchorFullscreen, handleMobileTopHeaderPointerDown, handleMobileTopHeaderClickCapture, handleFocusMouthZoom, handleFocusEyesZoom, handleFocusBrowsZoom, handleScaleMouth, handleInsertFacePoint, handlePanelAddFaceAnchor, handleRemoveFaceAnchor, handleResetFaceAnchors, handleScaleFace, handleUpdateFaceWarpParams, handleUpdateHeadSphere, handleToggleMouthPerspective, handleUpdateMouthPerspective, handleAutoEstimateMouthPerspective, handleUpdateThroatConfig, handleAddLipAnchorPair, handleAddSingleLipAnchor, handleAddPresetOuterLipAnchors, handleResetOuterLipAnchors, handleRemoveLipAnchorPair, handleAlignLipSingleLine, handleSeparateCoincidentLips, handleAddEyeContourAnchor, handleRemoveEyeContourAnchor, handleAddHiddenLidAnchor, handleRemoveHiddenLidAnchor, handleResetEyeFineContour, handleAddBrowContourAnchor, handleRemoveBrowContourAnchor, handlePlaySampleVoiceInEditor, handleNudgeSelectedAnchors, handleScaleEyes, handleScaleIris, handleSetIrisScale, handleSetEyeRadius, handleUpdateEyeCustomConfig, handleUpdateEyePerspectiveOcclusion, handleAutoAdaptEyeOcclusionFromPerspective, handleToggleSyncBothEyes, handleUpdateEyeMaskShape, handleApplyEyeMaskPreset, handleUpdateSymmetricPupilPosition, handleChangePupilSymmetry, handleResetEyeCustomization, handleUpdateEyebrowConfig, handleApplyEyebrowPreset, handleResetEyebrowConfig, handleUpdateEyeMotionConfig, handleApplyEyeMotionPreset, handleResetEyeMotionConfig, handleUpdateGlassesConfig, handleApplyGlassesPreset, handleResetGlassesConfig, handleRotateSelectedAnchors, handleAutoFitHeadCapsuleMediaPipe, handleAutoDetectEyesMediaPipe, handleAutoDetectPupilsMediaPipe, handleAutoDetectMouthMediaPipe };
}

export type AfterAnchorEditingHandlers = AfterRecordingStageHandlers & ReturnType<typeof useAnchorEditingHandlers>;
