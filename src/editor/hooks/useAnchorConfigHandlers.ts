// Anchor configuration handlers: mouth/face/lip/eye/brow/glasses edits, nudge and rotate.
// Split from App.tsx (behaviour-preserving modularization); handler bodies moved
// verbatim, former App locals arrive via the deps object. useCallback dependency
// arrays are unchanged, so handler identity semantics are preserved.
import { type Dispatch, type SetStateAction, useCallback } from 'react';
import {
  addPresetOuterLipAnchors,
  alignLipAnchorsToSingleLine,
  applySymmetricPupilPosition,
  clampEyebrowConfig,
  clampEyeCustomConfig,
  clampEyeMotionConfig,
  clampGlassesConfig,
  clampMouthPerspectiveConfig,
  clampThroatConfig,
  clearDerivedInnerLipAnchors,
  clampVisemeEdgeAnchors,
  cloneLandmarks,
  DEFAULT_EYE_CUSTOM_CONFIG,
  DEFAULT_EYE_MOTION_CONFIG,
  DEFAULT_EYEBROW_CONFIG,
  DEFAULT_MOUTH_PERSPECTIVE_CONFIG,
  DEFAULT_PERSPECTIVE_OCCLUSION,
  DEFAULT_THROAT_CONFIG,
  DEFAULT_VISEME_TUNING_ENTRY,
  deriveDefaultGlassesConfig,
  EYE_MASK_PRESETS,
  EYE_MOTION_PRESETS,
  EYEBROW_STYLE_PRESETS,
  estimateMouthPerspectiveFromLandmarks,
  findMirrorExtraEdgeAnchor,
  getEyebrowConfig,
  getEyeCustomConfig,
  getEyeMotionConfig,
  getEyeNormalizedRadius,
  getGlassesConfig,
  getLipAnchorPoint,
  getMouthPerspectiveConfig,
  getThroatConfig,
  GLASSES_SHAPE_PRESETS,
  insertBrowExtraAnchor,
  insertEyeLidExtraAnchor,
  insertFaceExtraAnchor,
  insertHiddenLidExtraAnchor,
  insertLipContourAnchorPair,
  insertLipContourAnchorSingle,
  parseLipAnchorKeyString,
  removeBrowExtraAnchor,
  removeEyeLidExtraAnchor,
  removeFaceExtraAnchor,
  removeHiddenLidExtraAnchor,
  removeLipContourAnchorPair,
  resetEyeFineContour,
  resetFaceContourAnchors,
  resetOuterLipContour,
  resolveFullLandmarks,
  separateCoincidentLipAnchors,
  setLipAnchorPointInPlace,
  syncEyeConfigsConsistent,
  syncSymmetricPupils,
  VISEME_EDGE_ANCHOR_MIRROR,
} from '../../core/anchorStorage';
import {
  type AnchorOrganTab,
  rotateEyeAnchors,
  rotateMouthAnchors,
  scaleEyeAnchors,
  scaleFaceAnchors,
  scaleIrisAnchors,
  scaleMouthAnchors,
  setIrisScaleAnchors,
  syncEyeCircleSubAnchors,
  translateEyeAnchors,
  translateFaceAnchors,
  translateMouthAnchors,
} from '../lib/anchorTransforms';
import {
  deriveDefaultArmpitPoint,
  deriveDefaultUpperArmEdgePoint,
  derivePoseHandKeypoints21,
} from '../../player/api/bodyRigEngine';
import {
  type AvatarExpression,
  type BodyRigState,
  type EyebrowConfig,
  type EyebrowStylePreset,
  type EyeCustomConfig,
  type EyeMaskPreset,
  type EyeMaskShape,
  type EyeMotionConfig,
  type EyeMotionPresetId,
  type EyePerspectiveOcclusion,
  type FaceLandmarks,
  type GlassesFrameConfig,
  type GlassesFrameShapePreset,
  type MouthExpressiveConfig,
  type Point2D,
  type PupilSymmetryMode,
  type ThroatMotionConfig,
  type VisemeEdgeAnchors,
  type VisemeTuningId,
} from '../../core/types';
import { getOrCreateLanguageLibrary } from '../../core/phoneme';
import type { AnchorUndoSnapshot } from '../../app/state/useAudioLiveRefs';
import {
  getSharedPhonemeSnapshot,
  type MouthEdgeEditMode,
  updateSharedPhonemeEdgeAnchors,
} from './useSharedPhonemeLibrary';

export interface UseAnchorConfigHandlersDeps {
  anchorEditTarget: 'face' | 'body';
  anchorNudgeTarget: 'mouth' | 'eyes' | 'leftEye' | 'rightEye' | 'glasses';
  anchorOrganTab: AnchorOrganTab;
  bodyRigRef: { current: BodyRigState };
  chatVoiceMode: 'auto' | 'browser';
  isPlayingGeneratedAudio: boolean;
  landmarksRef: { current: FaceLandmarks };
  lastNudgeTimeRef: { current: number };
  mouthEdgeEditMode: MouthEdgeEditMode;
  mouthExpressiveConfigRef: { current: MouthExpressiveConfig };
  oralDebugVersionRef: { current: number };
  previewEyeInEditorRef: { current: boolean };
  pupilSymmetry: PupilSymmetryMode;
  pushUndoSnapshot: (explicitSnapshot?: AnchorUndoSnapshot) => any;
  selectedAnchorKey: string | null;
  selectedBodyAnchorId: string | null;
  selectedVisemeInEditor: VisemeTuningId;
  setAnalyzeError: Dispatch<SetStateAction<string | null>>;
  setAnchorSaveNotice: Dispatch<SetStateAction<string | null>>;
  setBodyRig: Dispatch<SetStateAction<BodyRigState>>;
  setIrisScaleTarget: Dispatch<SetStateAction<'both' | 'left' | 'right'>>;
  setLandmarks: Dispatch<SetStateAction<FaceLandmarks>>;
  setMouthExpressiveConfig: Dispatch<SetStateAction<MouthExpressiveConfig>>;
  setOcclusionEditSide: Dispatch<SetStateAction<'left' | 'right'>>;
  setPreviewEyeInEditor: Dispatch<SetStateAction<boolean>>;
  setPupilSymmetry: Dispatch<SetStateAction<PupilSymmetryMode>>;
  setSelectedAnchorKey: Dispatch<SetStateAction<string | null>>;
  setShowDetailedLipAnchors: Dispatch<SetStateAction<boolean>>;
  setShowEyeRigAnchors: Dispatch<SetStateAction<boolean>>;
  setShowFineBrowContour: Dispatch<SetStateAction<boolean>>;
  setShowFineEyeContour: Dispatch<SetStateAction<boolean>>;
  showDetailedLipAnchors: boolean;
  speakTextWithAvatar: (text: string, options?: {
      browserOnly?: boolean;
      label?: string;
      expressionFallback?: AvatarExpression;
      onNotice?: (msg: string | null) => void;
    }) => any;
  standbyOcularVersionRef: { current: number };
  stopGeneratedAudioPlayback: () => any;
  syncBrowWithEyes: boolean;
  syncJawWithMouth: boolean;
  ttsText: any;
}

export function useAnchorConfigHandlers(deps: UseAnchorConfigHandlersDeps) {
  const {
    anchorEditTarget, anchorNudgeTarget, anchorOrganTab, bodyRigRef,
    chatVoiceMode, isPlayingGeneratedAudio, landmarksRef, lastNudgeTimeRef,
    mouthEdgeEditMode, mouthExpressiveConfigRef, oralDebugVersionRef,
    previewEyeInEditorRef, pupilSymmetry, pushUndoSnapshot, selectedAnchorKey,
    selectedBodyAnchorId, selectedVisemeInEditor, setAnalyzeError, setAnchorSaveNotice, setBodyRig,
    setIrisScaleTarget, setLandmarks, setMouthExpressiveConfig, setOcclusionEditSide, setPreviewEyeInEditor,
    setPupilSymmetry, setSelectedAnchorKey, setShowDetailedLipAnchors, setShowEyeRigAnchors,
    setShowFineBrowContour, setShowFineEyeContour, showDetailedLipAnchors, speakTextWithAvatar,
    standbyOcularVersionRef, stopGeneratedAudioPlayback, syncBrowWithEyes, syncJawWithMouth,
    ttsText,
  } = deps;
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

  const handleUpdateHeadSphere = useCallback(
    (patch: import('../../core/types').HeadSphereConfig | undefined) => {
      pushUndoSnapshot();
      setLandmarks((prev) => {
        const next = cloneLandmarks(prev);
        if (patch) {
          next.headSphere = patch;
        } else {
          delete next.headSphere;
        }
        landmarksRef.current = next;
        standbyOcularVersionRef.current += 1;
        return next;
      });
    },
    [pushUndoSnapshot]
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

      if ((anchorOrganTab === 'mouth' || anchorOrganTab === 'all') && mouthEdgeEditMode !== 'off') {
        const snap = getSharedPhonemeSnapshot();
        const target = snap.selectedEdgeTarget;
        const sym = snap.edgeSymmetry;
        const dDu = dx * 0.01;
        const dDv = dy * 0.01;
        const clampEdgeDelta = (v: number) => Math.max(-0.38, Math.min(0.38, v));

        const applyEdgeNudge = (curEdges: VisemeEdgeAnchors | undefined): VisemeEdgeAnchors | undefined => {
          const extraList = curEdges?.extraPoints ?? [];
          if (target.kind === 'extra') {
            const curPt = extraList.find((p) => p.id === target.id);
            if (!curPt) return curEdges;
            const nextDu = clampEdgeDelta(curPt.du + dDu);
            const nextDv = clampEdgeDelta(curPt.dv + dDv);
            const mirrorPt = sym ? findMirrorExtraEdgeAnchor(extraList, curPt) : undefined;
            const nextList = extraList.map((pt) => {
              if (pt.id === curPt.id) return { ...pt, du: nextDu, dv: nextDv };
              if (mirrorPt && pt.id === mirrorPt.id) return { ...pt, du: -nextDu, dv: nextDv };
              return pt;
            });
            return clampVisemeEdgeAnchors({
              ...(curEdges ?? {}),
              extraPoints: nextList,
            });
          }
          const cKey = target.key;
          const curOff = curEdges?.[cKey];
          const nextDu = clampEdgeDelta((curOff?.du ?? 0) + dDu);
          const nextDv = clampEdgeDelta((curOff?.dv ?? 0) + dDv);
          const draft: VisemeEdgeAnchors = {
            ...(curEdges ?? {}),
            [cKey]: { du: nextDu, dv: nextDv },
          };
          if (sym) {
            const mKey = VISEME_EDGE_ANCHOR_MIRROR[cKey];
            if (mKey !== cKey) {
              draft[mKey] = { du: -nextDu, dv: nextDv };
            }
          }
          return clampVisemeEdgeAnchors(draft);
        };

        if (mouthEdgeEditMode === 'phoneme') {
          const activeLib = getOrCreateLanguageLibrary(snap.store, snap.store.activeLanguage);
          const activeEntry =
            activeLib.phonemes.find((p) => p.id === snap.selectedId) ?? activeLib.phonemes[0];
          if (!activeEntry) return;
          const nextEdges = applyEdgeNudge(activeEntry.edgeAnchors);
          updateSharedPhonemeEdgeAnchors(activeEntry.id, nextEdges, false);
          return;
        }

        if (mouthEdgeEditMode === 'viseme') {
          const curConfig = mouthExpressiveConfigRef.current;
          const prevEntry = {
            ...DEFAULT_VISEME_TUNING_ENTRY,
            ...(curConfig.visemeTuning?.[selectedVisemeInEditor] ?? {}),
          };
          const nextEdges = applyEdgeNudge(prevEntry.edgeAnchors);
          const nextConfig: MouthExpressiveConfig = {
            ...curConfig,
            visemeTuning: {
              ...(curConfig.visemeTuning ?? {}),
              [selectedVisemeInEditor]: {
                ...prevEntry,
                edgeAnchors: nextEdges,
              },
            },
          };
          mouthExpressiveConfigRef.current = nextConfig;
          oralDebugVersionRef.current += 1;
          standbyOcularVersionRef.current += 1;
          setMouthExpressiveConfig(nextConfig);
          return;
        }
      }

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
            if (getEyeCustomConfig(next, 'left').eyeRenderMode === 'native-lid') {
              next.leftEye = {
                x: clampCoord((next.leftIrisLeft.x + next.leftIrisRight.x + next.leftIrisTop.x + next.leftIrisBottom.x) * 0.25),
                y: clampCoord((next.leftIrisLeft.y + next.leftIrisRight.y + next.leftIrisTop.y + next.leftIrisBottom.y) * 0.25),
              };
            }
          } else if (
            ['rightIrisLeft', 'rightIrisRight', 'rightIrisTop', 'rightIrisBottom'].includes(selectedAnchorKey)
          ) {
            next.rightIrisContourActive = true;
            next.rightIrisLeft = next.rightIrisLeft ?? { ...fullCur.rightIrisLeft };
            next.rightIrisRight = next.rightIrisRight ?? { ...fullCur.rightIrisRight };
            next.rightIrisTop = next.rightIrisTop ?? { ...fullCur.rightIrisTop };
            next.rightIrisBottom = next.rightIrisBottom ?? { ...fullCur.rightIrisBottom };
            if (getEyeCustomConfig(next, 'right').eyeRenderMode === 'native-lid') {
              next.rightEye = {
                x: clampCoord((next.rightIrisLeft.x + next.rightIrisRight.x + next.rightIrisTop.x + next.rightIrisBottom.x) * 0.25),
                y: clampCoord((next.rightIrisLeft.y + next.rightIrisRight.y + next.rightIrisTop.y + next.rightIrisBottom.y) * 0.25),
              };
            }
          } else if (
            selectedAnchorKey === 'leftEye' &&
            (prev.leftIrisContourActive ||
              Boolean(prev.leftIrisLeft || prev.leftIrisRight || prev.leftIrisTop || prev.leftIrisBottom))
          ) {
            next.leftIrisLeft = shiftPt(fullCur.leftIrisLeft);
            next.leftIrisRight = shiftPt(fullCur.leftIrisRight);
            next.leftIrisTop = shiftPt(fullCur.leftIrisTop);
            next.leftIrisBottom = shiftPt(fullCur.leftIrisBottom);
          } else if (
            selectedAnchorKey === 'rightEye' &&
            (prev.rightIrisContourActive ||
              Boolean(prev.rightIrisLeft || prev.rightIrisRight || prev.rightIrisTop || prev.rightIrisBottom))
          ) {
            next.rightIrisLeft = shiftPt(fullCur.rightIrisLeft);
            next.rightIrisRight = shiftPt(fullCur.rightIrisRight);
            next.rightIrisTop = shiftPt(fullCur.rightIrisTop);
            next.rightIrisBottom = shiftPt(fullCur.rightIrisBottom);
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
  return {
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
  };
}
