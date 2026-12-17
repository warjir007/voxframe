import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Check,
  Crosshair,
  Eye,
  FileUp,
  Glasses,
  Grid3x3,
  Hand,
  History,
  Lock,
  Mic,
  Pause,
  PersonStanding,
  Play,
  Redo2,
  Repeat,
  RotateCcw,
  RotateCw,
  Save,
  Search,
  Shield,
  Smile,
  Sparkles,
  Square,
  Undo2,
  Unlock,
  X,
} from 'lucide-react';
import {
  BASE_LIP_CONTOUR_ANCHORS,
  DEFAULT_PERSPECTIVE_OCCLUSION,
  DEFAULT_THROAT_CONFIG,
  DEFAULT_VISEME_TUNING_ENTRY,
  formatLipAnchorKeyString,
  getBrowAnchorCount,
  getCoincidentLipPairsSummary,
  getEyeContourAnchorCount,
  getEyeCustomConfig,
  getEyeIrisScale,
  getEyeNormalizedRadius,
  getHiddenLidAnchorCount,
  getMouthPerspectiveConfig,
  getThroatConfig,
  getTotalLipContourAnchorCount,
  MAX_BROW_ANCHORS_PER_BROW,
  MAX_EYE_CONTOUR_ANCHORS_PER_EYE,
  MAX_FACE_EXTRA,
  MAX_HAIR_EXTRA,
  MAX_HIDDEN_LID_ANCHORS_PER_EYE,
  MAX_IRIS_SCALE,
  MAX_LIP_CONTOUR_ANCHORS,
  MIN_IRIS_SCALE,
  resolveContourPointByKey,
  resolveFullLandmarks,
  VISEME_TUNING_IDS,
} from '../../lib/anchorStorage';
import {
  deriveDefaultArmpitPoint,
  deriveDefaultUpperArmEdgePoint,
} from '../../lib/bodyRigEngine';
import { ORAL_VISEME_PRESETS, type OralDebugPoseParams } from '../../lib/oralPresets';
import { ANCHOR_META, type AnchorOrganTab } from '../../lib/anchorTransforms';
import type {
  BodyRigState,
  DentalArchConfig,
  EyebrowStylePreset,
  EyeCustomConfig,
  EyePerspectiveOcclusion,
  FaceLandmarks,
  HandKeypoints21,
  MouthExpressiveConfig,
  Point2D,
  ThroatMotionConfig,
  VisemeTuningEntry,
  VisemeTuningId,
} from '../../types';
import { clampTongueShapeConfig } from '../../lib/dentalConfig';
import type { AnchorEditorRegionProps } from './types';
import {
  BODY_JOINT_LABELS,
  FOCUS_RING,
  getAnchorDisplayLabel,
  resolveBodyJointPoint,
  resolveAnySelectedAnchorPoint,
  SCLERA_SWATCHES,
  LID_SWATCHES,
  IRIS_SWATCHES,
} from './shared';

/** Sub-anchor selector chips （锚点选择） — shared by all regions.
 *  Owns only this region's controls; state is lifted via AnchorEditorRegionProps. */
export const AnchorChips: React.FC<AnchorEditorRegionProps> = (props) => {
  const {
    landmarks,
    anchorOrganTab,
    onSelectOrganTab,
    anchorNudgeTarget,
    onChangeNudgeTarget,
    selectedAnchorKey,
    onSelectAnchorKey,
    nudgeStep,
    onSetNudgeStep,
    onNudgeSelected,
    onRotateSelected,
    onFocusActiveTarget,
    onFocusMouthZoom,
    onFocusEyesZoom,
    onFocusBrowsZoom,
    autoFocusAnchor,
    onToggleAutoFocus,
    fadeMode,
    onSetFadeMode,
    protagonistOpacity,
    onChangeProtagonistOpacity,
    anchorFadeOpacity,
    onChangeAnchorFadeOpacity,
    fadeEyes,
    onToggleFadeEyes,
    fadeMouth,
    onToggleFadeMouth,
    syncJawWithMouth,
    onToggleSyncJawWithMouth,
    onScaleMouth,
    showDetailedLipAnchors,
    onToggleDetailedLipAnchors,
    insertLipPointMode,
    onToggleInsertLipPointMode,
    onAddLipAnchorPair,
    onRemoveLipAnchorPair,
    onAlignLipSingleLine,
    onSeparateCoincidentLips,
    onAddSingleLipAnchor,
    onAddPresetOuterLipAnchors,
    onResetOuterLipContour,
    onToggleMouthPerspective,
    onUpdateMouthPerspective,
    onAutoEstimateMouthPerspective,
    showVisemeTuneInEditor,
    onToggleVisemeTuneInEditor,
    selectedVisemeInEditor,
    onSelectVisemeInEditor,
    mouthExpressiveConfig,
    onUpdateMouthExpressiveConfig,
    oralDebugActive,
    onSetOralDebugActive,
    onSetOralDebugAutoCycle,
    onSetOralDebugParams,
    onUpdateThroatConfig,
    syncBrowWithEyes,
    onToggleSyncBrowWithEyes,
    onScaleEyes,
    onScaleIris,
    onSetIrisScale,
    onSetEyeRadius,
    showEyeRigAnchors,
    onToggleEyeRigAnchors,
    placingEyeStep,
    onStartPlaceEyes,
    onStartPlaceLeftEye,
    onStartPlaceRightEye,
    showFineEyeContour,
    onToggleFineEyeContour,
    insertEyePointMode,
    onToggleInsertEyePointMode,
    insertHiddenLidPointMode = false,
    onToggleInsertHiddenLidPointMode,
    onAddEyeContourAnchor,
    onRemoveEyeContourAnchor,
    onAddHiddenLidAnchor,
    onRemoveHiddenLidAnchor,
    previewBlinkHold = false,
    onHoldPreviewBlink,
    onResetEyeFineContour,
    onUpdateEyeCustomConfig,
    onToggleSyncBothEyes,
    showOcclusionInEditor,
    onToggleOcclusionInEditor,
    occlusionEditSide,
    onChangeOcclusionEditSide,
    onUpdateEyePerspectiveOcclusion,
    onAutoAdaptEyeOcclusionFromPerspective,
    eyebrowRaise,
    onChangeEyebrowRaise,
    onApplyEyebrowPreset,
    showFineBrowContour,
    onToggleFineBrowContour,
    insertBrowPointMode,
    onToggleInsertBrowPointMode,
    onAddBrowContourAnchor,
    onRemoveBrowContourAnchor,
    glassesSymmetric,
    onToggleGlassesSymmetric,
    isolateGlassesLayer,
    onToggleIsolateGlassesLayer,
    bodyRig,
    bodyDragMode,
    onSetBodyDragMode,
    onResetBodyIk,
    onResetBodyRigToFace,
    onOpenHandStudio,
    selectedBodyAnchorId = null,
    onSelectBodyAnchorId,
    selectionLocked = false,
    onToggleSelectionLocked,
    secondaryAnchorKey = null,
    onSelectSecondaryAnchorKey,
    pickingSecondaryMode = false,
    onTogglePickingSecondaryMode,
    multiInsertCount = 3,
    onChangeMultiInsertCount,
    onInsertMultipleBetweenPoints,
    compatibleSecondaryKeys,
    maxMultiInsertable = 0,
    onAddHairAnchor,
    onRemoveHairAnchor,
    onResetHairAnchors,
    onUpdateHairSway,
    insertFacePointMode = false,
    onToggleInsertFacePointMode,
    onAddFaceAnchor,
    onRemoveFaceAnchor,
    onResetFaceAnchors,
    onScaleFace,
    onUpdateFaceWarpParams,
    headTurnDebug,
    onUpdateHeadTurnDebug,
    freezeImageSway = false,
    onToggleFreezeImageSway,
    showMeshOverlay = false,
    onToggleShowMeshOverlay,
    previewSpeakingDeform = false,
    onTogglePreviewSpeakingDeform,
    onImportAvatarJson,
    isLive,
    liveCallStatus,
    isPlayingGeneratedAudio,
    loopAudio,
    onPlayStopSampleVoice,
    onToggleLoopAudio,
    onSaveAnchorConfig,
    selectedPresetId,
    onResetPresetAnchors,
    onResetToOrigin,
    onResetSelectedAnchorToOrigin,
    canUndo = false,
    canRedo = false,
    onUndo,
    onRedo,
    onDoneEditing,
  } = props;
  const {
    fullLm, lipPairSummary, effectiveEyeSide, activeEyeCfg, isNativeLid,
    selectedPt, selectedMeta, selectedBodyPt,
    scleraHex, lidHex, irisHex, scleraPickerVal, lidPickerVal, irisPickerVal,
    leftEyeCnt, rightEyeCnt, leftHiddenLidCnt, rightHiddenLidCnt,
    leftBrowCnt, rightBrowCnt, eyeSizeSide, eyeRadiusNorm, irisScaleVal,
    eyeEditSide, setEyeEditSide, browEditSide, setBrowEditSide, subAnchorChipsDrag,
  } = props;
  /* ---- Chip list (data-driven so it can be searched / wrapped) ----
   * Items, labels, colours and callbacks are exactly the per-tab sets the
   * panel has always offered; only presentation changed: wrapping layout
   * instead of a single horizontal strip, optional search filter for long
   * lists, recently-selected shortcuts, and a clear empty state. */
  type ChipItem = {
    id: string;
    label: string;
    active: boolean;
    activeCls: string;
    idleCls?: string;
    onSelect: () => void;
    /** Concrete anchor key (or `body:<id>`) recorded into 最近选择. */
    recentKey?: string;
  };
  const IDLE = 'bg-white/10 text-slate-300 hover:bg-white/15 active:bg-white/20';
  const anchorChip = (
    key: string,
    label: string,
    activeCls: string,
    idleCls?: string,
    activeOverride?: boolean
  ): ChipItem => ({
    id: key,
    label,
    active: activeOverride ?? selectedAnchorKey === key,
    activeCls,
    idleCls,
    onSelect: () => onSelectAnchorKey(key),
    recentKey: key,
  });

  const items: ChipItem[] = (() => {
    if (anchorOrganTab === 'mouth') {
      const baseItems: Array<{ key: string; label: string; partnerKey?: string }> = [
        { key: 'mouthLeft', label: '左嘴角' },
        { key: 'mouthRight', label: '右嘴角' },
        {
          key: 'upperLip',
          label: lipPairSummary.coincidentUpperKeys.has('upperLip') ? '外沿中·合' : '上外沿·中',
          partnerKey: lipPairSummary.pairMap.get('upperLip')
            ? formatLipAnchorKeyString(lipPairSummary.pairMap.get('upperLip')!)
            : undefined,
        },
        ...(!lipPairSummary.hiddenCoincidentLowerKeys.has('lowerLip')
          ? [{ key: 'lowerLip', label: '下外沿·中' }]
          : []),
        ...(showDetailedLipAnchors
          ? [
              {
                key: 'upperLipLeft',
                label: lipPairSummary.coincidentUpperKeys.has('upperLipLeft') ? '上外左·合' : '上外沿·左',
                partnerKey: lipPairSummary.pairMap.get('upperLipLeft')
                  ? formatLipAnchorKeyString(lipPairSummary.pairMap.get('upperLipLeft')!)
                  : undefined,
              },
              {
                key: 'upperLipRight',
                label: lipPairSummary.coincidentUpperKeys.has('upperLipRight') ? '上外右·合' : '上外沿·右',
                partnerKey: lipPairSummary.pairMap.get('upperLipRight')
                  ? formatLipAnchorKeyString(lipPairSummary.pairMap.get('upperLipRight')!)
                  : undefined,
              },
              ...(!lipPairSummary.hiddenCoincidentLowerKeys.has('lowerLipLeft')
                ? [{ key: 'lowerLipLeft', label: '下外沿·左' }]
                : []),
              ...(!lipPairSummary.hiddenCoincidentLowerKeys.has('lowerLipRight')
                ? [{ key: 'lowerLipRight', label: '下外沿·右' }]
                : []),
              ...fullLm.upperLipExtra.map((_, idx) => {
                const k = `upperLipExtra:${idx}`;
                const p = lipPairSummary.pairMap.get(k);
                return {
                  key: k,
                  label: lipPairSummary.coincidentUpperKeys.has(k) ? `上外+${idx + 1}·合` : `上外+${idx + 1}`,
                  partnerKey: p ? formatLipAnchorKeyString(p) : undefined,
                };
              }),
              ...fullLm.lowerLipExtra.flatMap((_, idx) => {
                const k = `lowerLipExtra:${idx}`;
                if (lipPairSummary.hiddenCoincidentLowerKeys.has(k)) return [];
                return [{ key: k, label: `下外+${idx + 1}` }];
              }),
            ]
          : []),
        { key: 'chinJawLeft', label: '下颌·左' },
        { key: 'chinLeft', label: '下巴·左' },
        { key: 'chinBottom', label: '下巴' },
        { key: 'chinRight', label: '下巴·右' },
        { key: 'chinJawRight', label: '下颌·右' },
      ];
      return [
        {
          id: '__mouth_overall__',
          label: '嘴巴整体',
          active: selectedAnchorKey === null,
          activeCls: 'bg-emerald-500 text-white font-bold',
          onSelect: () => onSelectAnchorKey(null),
        },
        ...baseItems.map((item) =>
          anchorChip(
            item.key,
            item.label,
            'bg-sky-500 text-white font-bold',
            item.label.includes('·合') ? 'bg-amber-500/20 text-amber-200 hover:bg-amber-500/30' : IDLE,
            selectedAnchorKey === item.key ||
              (item.partnerKey !== undefined && selectedAnchorKey === item.partnerKey)
          )
        ),
      ];
    }
    if (anchorOrganTab === 'eyes') {
      const eyeItems = [
        { key: 'leftEye', label: '左眼球中心' },
        { key: 'rightEye', label: '右眼球中心' },
        ...(showFineEyeContour
          ? [
              { key: 'leftEyeOuter', label: '左眼外角' },
              { key: 'leftEyeInner', label: '左眼内角' },
              { key: 'leftEyeTop', label: '左眼上缘' },
              { key: 'leftEyeBottom', label: '左眼下缘' },
              { key: 'leftUpperLidQ1', label: 'L上Q1' },
              { key: 'leftUpperLidQ2', label: 'L上Q2' },
              { key: 'leftLowerLidQ1', label: 'L下Q1' },
              { key: 'leftLowerLidQ2', label: 'L下Q2' },
              { key: 'leftIrisTop', label: 'L虹膜上' },
              { key: 'leftIrisBottom', label: 'L虹膜下' },
              { key: 'leftIrisLeft', label: 'L虹膜左' },
              { key: 'leftIrisRight', label: 'L虹膜右' },
              ...(landmarks.leftUpperLidExtra ?? []).map((_, idx) => ({
                key: `leftUpperLidExtra:${idx}`,
                label: `L上+${idx + 1}`,
              })),
              ...(landmarks.leftLowerLidExtra ?? []).map((_, idx) => ({
                key: `leftLowerLidExtra:${idx}`,
                label: `L下+${idx + 1}`,
              })),
              { key: 'leftHiddenLidInner', label: 'L眼睑内' },
              { key: 'leftHiddenLid', label: 'L眼睑中' },
              { key: 'leftHiddenLidOuter', label: 'L眼睑外' },
              ...(landmarks.leftHiddenLidExtra ?? []).map((_, idx) => ({
                key: `leftHiddenLidExtra:${idx}`,
                label: `L睑+${idx + 1}`,
              })),
              { key: 'rightEyeInner', label: '右眼内角' },
              { key: 'rightEyeOuter', label: '右眼外角' },
              { key: 'rightEyeTop', label: '右眼上缘' },
              { key: 'rightEyeBottom', label: '右眼下缘' },
              { key: 'rightUpperLidQ1', label: 'R上Q1' },
              { key: 'rightUpperLidQ2', label: 'R上Q2' },
              { key: 'rightLowerLidQ1', label: 'R下Q1' },
              { key: 'rightLowerLidQ2', label: 'R下Q2' },
              { key: 'rightIrisTop', label: 'R虹膜上' },
              { key: 'rightIrisBottom', label: 'R虹膜下' },
              { key: 'rightIrisLeft', label: 'R虹膜左' },
              { key: 'rightIrisRight', label: 'R虹膜右' },
              ...(landmarks.rightUpperLidExtra ?? []).map((_, idx) => ({
                key: `rightUpperLidExtra:${idx}`,
                label: `R上+${idx + 1}`,
              })),
              ...(landmarks.rightLowerLidExtra ?? []).map((_, idx) => ({
                key: `rightLowerLidExtra:${idx}`,
                label: `R下+${idx + 1}`,
              })),
              { key: 'rightHiddenLidInner', label: 'R眼睑内' },
              { key: 'rightHiddenLid', label: 'R眼睑中' },
              { key: 'rightHiddenLidOuter', label: 'R眼睑外' },
              ...(landmarks.rightHiddenLidExtra ?? []).map((_, idx) => ({
                key: `rightHiddenLidExtra:${idx}`,
                label: `R睑+${idx + 1}`,
              })),
            ]
          : []),
      ];
      return [
        {
          id: '__eyes_overall__',
          label: '双眼整体',
          active: selectedAnchorKey === null && anchorNudgeTarget === 'eyes',
          activeCls: 'bg-sky-500 text-white font-bold',
          onSelect: () => {
            onSelectAnchorKey(null);
            onChangeNudgeTarget('eyes');
          },
        },
        {
          id: '__left_eye_overall__',
          label: '左眼整体',
          active: selectedAnchorKey === null && anchorNudgeTarget === 'leftEye',
          activeCls: 'bg-purple-500 text-white font-bold',
          onSelect: () => {
            onSelectAnchorKey(null);
            onChangeNudgeTarget('leftEye');
            setEyeEditSide('left');
          },
        },
        {
          id: '__right_eye_overall__',
          label: '右眼整体',
          active: selectedAnchorKey === null && anchorNudgeTarget === 'rightEye',
          activeCls: 'bg-purple-500 text-white font-bold',
          onSelect: () => {
            onSelectAnchorKey(null);
            onChangeNudgeTarget('rightEye');
            setEyeEditSide('right');
          },
        },
        ...eyeItems.map((item) => anchorChip(item.key, item.label, 'bg-sky-500 text-white font-bold')),
      ];
    }
    if (anchorOrganTab === 'eyebrows') {
      return [
        {
          id: '__brows_overall__',
          label: '双眉整体',
          active: selectedAnchorKey === null,
          activeCls: 'bg-indigo-500 text-white font-bold',
          onSelect: () => onSelectAnchorKey(null),
        },
        ...[
          { key: 'leftBrowInner', label: '左眉头' },
          { key: 'leftBrowPeak', label: '左眉峰' },
          { key: 'leftBrowTail', label: '左眉尾' },
          ...(landmarks.leftBrowExtra ?? []).map((_, idx) => ({
            key: `leftBrowExtra:${idx}`,
            label: `左眉+${idx + 1}`,
          })),
          { key: 'rightBrowInner', label: '右眉头' },
          { key: 'rightBrowPeak', label: '右眉峰' },
          { key: 'rightBrowTail', label: '右眉尾' },
          ...(landmarks.rightBrowExtra ?? []).map((_, idx) => ({
            key: `rightBrowExtra:${idx}`,
            label: `右眉+${idx + 1}`,
          })),
        ].map((item) => anchorChip(item.key, item.label, 'bg-indigo-500 text-white font-bold')),
      ];
    }
    if (anchorOrganTab === 'chin') {
      return [
        ...[
          { key: 'chinJawLeft', label: '左下颌角' },
          { key: 'chinLeft', label: '左下巴侧' },
          { key: 'chinBottom', label: '下巴底端 (主驱动)' },
          { key: 'chinRight', label: '右下巴侧' },
          { key: 'chinJawRight', label: '右下颌角' },
        ].map((item) => anchorChip(item.key, item.label, 'bg-purple-500 text-white font-bold')),
        anchorChip('throat', '喉咙/喉结 (说话微动)', 'bg-teal-500 text-slate-950 font-bold'),
      ];
    }
    if (anchorOrganTab === 'glasses') {
      return [
        {
          id: '__glasses_overall__',
          label: '眼镜保护框 (双镜)',
          active: true,
          activeCls: 'bg-amber-500 text-slate-950 font-bold',
          onSelect: () => {
            onSelectAnchorKey(null);
            onChangeNudgeTarget('glasses');
          },
        },
      ];
    }
    if (anchorOrganTab === 'hair') {
      return [
        { key: 'hairTop', label: '头顶发旋' },
        { key: 'hairLeft', label: '左发际' },
        { key: 'hairRight', label: '右发际' },
        { key: 'hairBangLeft', label: '左刘海' },
        { key: 'hairBangCenter', label: '中刘海' },
        { key: 'hairBangRight', label: '右刘海' },
        { key: 'hairTipLeft', label: '左发梢' },
        { key: 'hairTipRight', label: '右发梢' },
        ...fullLm.hairExtra.map((_, idx) => ({
          key: `hairExtra:${idx}`,
          label: `发缘+${idx + 1}`,
        })),
      ].map((item) =>
        anchorChip(item.key, item.label, 'bg-pink-500 text-white font-bold', 'bg-white/10 text-pink-200 hover:bg-white/15 active:bg-white/20')
      );
    }
    if (anchorOrganTab === 'face') {
      return [
        {
          id: '__face_overall__',
          label: '脸部整体',
          active: selectedAnchorKey === null,
          activeCls: 'bg-cyan-500 text-slate-950 font-bold',
          onSelect: () => onSelectAnchorKey(null),
        },
        ...[
          { key: 'faceTop', label: '额顶' },
          { key: 'faceTempleLeft', label: '左太阳穴' },
          { key: 'faceTempleRight', label: '右太阳穴' },
          { key: 'faceCheekLeft', label: '左脸颊' },
          { key: 'faceCheekRight', label: '右脸颊' },
          { key: 'chinJawLeft', label: '左下颌角' },
          { key: 'chinLeft', label: '左下巴侧' },
          { key: 'chinBottom', label: '下巴底' },
          { key: 'chinRight', label: '右下巴侧' },
          { key: 'chinJawRight', label: '右下颌角' },
          ...fullLm.faceExtra.map((_, idx) => ({
            key: `faceExtra:${idx}`,
            label: `脸廓+${idx + 1}`,
          })),
        ].map((item) =>
          anchorChip(item.key, item.label, 'bg-cyan-400 text-slate-950 font-bold', 'bg-white/10 text-cyan-200 hover:bg-white/15 active:bg-white/20')
        ),
      ];
    }
    if (anchorOrganTab === 'body') {
      const bodyJointItems: Array<{ id: string; label: string }> = [
        { id: 'neck', label: 'Neck 颈' },
        { id: 'chest', label: 'Chest 胸' },
        { id: 'pelvis', label: 'Pelvis 骨盆' },
      ];
      if (bodyRig.partVisibility.leftArm) {
        bodyJointItems.push(
          { id: 'l-shoulder-top', label: 'L上肩' },
          { id: 'l-shoulder', label: 'L肩' },
          { id: 'l-armpit', label: 'L腋下' },
          { id: 'l-elbow', label: 'L肘' },
          bodyDragMode === 'ik' ? { id: 'ik-left', label: 'L IK腕' } : { id: 'l-wrist', label: 'L腕' }
        );
        if (bodyDragMode !== 'ik') bodyJointItems.push({ id: 'l-palm', label: 'L手掌' });
      }
      if (bodyRig.partVisibility.rightArm) {
        bodyJointItems.push(
          { id: 'r-shoulder-top', label: 'R上肩' },
          { id: 'r-shoulder', label: 'R肩' },
          { id: 'r-armpit', label: 'R腋下' },
          { id: 'r-elbow', label: 'R肘' },
          bodyDragMode === 'ik' ? { id: 'ik-right', label: 'R IK腕' } : { id: 'r-wrist', label: 'R腕' }
        );
        if (bodyDragMode !== 'ik') bodyJointItems.push({ id: 'r-palm', label: 'R手掌' });
      }
      if (bodyRig.anchors.leftLeg?.visible) {
        bodyJointItems.push(
          { id: 'l-hip', label: 'L髋' },
          { id: 'l-knee', label: 'L膝' },
          { id: 'l-ankle', label: 'L踝' },
          { id: 'l-foot', label: 'L脚' }
        );
      }
      if (bodyRig.anchors.rightLeg?.visible) {
        bodyJointItems.push(
          { id: 'r-hip', label: 'R髋' },
          { id: 'r-knee', label: 'R膝' },
          { id: 'r-ankle', label: 'R踝' },
          { id: 'r-foot', label: 'R脚' }
        );
      }
      return bodyJointItems.map((item) => ({
        id: item.id,
        label: item.label,
        active: selectedBodyAnchorId === item.id,
        activeCls: 'bg-sky-500 text-white font-bold shadow-sm shadow-sky-500/30',
        onSelect: () => onSelectBodyAnchorId?.(item.id),
        recentKey: `body:${item.id}`,
      }));
    }
    // 'all'
    return [
      {
        id: '__all_overall__',
        label: '全局模式',
        active: selectedAnchorKey === null,
        activeCls: 'bg-white/25 text-white font-bold',
        onSelect: () => onSelectAnchorKey(null),
      },
      ...ANCHOR_META.map((item) => anchorChip(item.key, item.zh, 'bg-sky-500 text-white font-bold')),
    ];
  })();

  const [query, setQuery] = useState('');
  const [recents, setRecents] = useState<Array<{ tab: string; key: string; label: string }>>([]);
  useEffect(() => {
    setQuery('');
  }, [anchorOrganTab]);

  const showSearch = items.length > 12;
  const normalizedQuery = query.trim().toLowerCase();
  const visibleItems = normalizedQuery
    ? items.filter(
        (item) =>
          item.label.toLowerCase().includes(normalizedQuery) ||
          item.id.toLowerCase().includes(normalizedQuery)
      )
    : items;
  const currentRecentKey =
    anchorOrganTab === 'body'
      ? selectedBodyAnchorId
        ? `body:${selectedBodyAnchorId}`
        : null
      : selectedAnchorKey;
  const tabRecents = recents
    .filter((r) => r.tab === anchorOrganTab && r.key !== currentRecentKey)
    .slice(0, 6);

  const pick = (item: ChipItem) => {
    item.onSelect();
    if (item.recentKey) {
      const entry = { tab: anchorOrganTab, key: item.recentKey, label: item.label };
      setRecents((prev) =>
        [entry, ...prev.filter((r) => !(r.tab === entry.tab && r.key === entry.key))].slice(0, 18)
      );
    }
  };
  const pickRecent = (key: string) => {
    if (key.startsWith('body:')) onSelectBodyAnchorId?.(key.slice('body:'.length));
    else onSelectAnchorKey(key);
  };

  // Keep the selected chip visible inside the wrapping scroll area.
  const chipsBoxRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    const box = chipsBoxRef.current;
    const el = box?.querySelector<HTMLElement>('[data-chip-active="true"]');
    if (!box || !el) return;
    const top = el.offsetTop;
    const bottom = top + el.offsetHeight;
    if (top < box.scrollTop || bottom > box.scrollTop + box.clientHeight) {
      box.scrollTop = Math.max(0, top - box.clientHeight / 2 + el.offsetHeight / 2);
    }
  }, [anchorOrganTab, selectedAnchorKey, selectedBodyAnchorId, normalizedQuery]);

  return (
    <>
      {/* 1) Sub-Anchor Selector Chips */}
      <div className="rounded-xl border border-white/10 bg-slate-950/55 p-2.5 space-y-2">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[12px] font-bold text-slate-200">
            锚点选择
            <span className="ml-1.5 font-mono text-[10.5px] font-medium tabular-nums text-slate-500">
              {normalizedQuery ? `${visibleItems.length} / ${items.length}` : `${items.length} 个`}
            </span>
          </span>
          <span className="text-[10.5px] text-slate-500">也可直接点画面中的锚点</span>
        </div>

        {/* Nudge step: full-width segmented control, finger-sized */}
        <div className="flex items-center gap-2">
          <span className="shrink-0 text-[11px] font-medium text-slate-400" title="方向键与微调按钮每次移动的距离">
            步长
          </span>
          <div className="grid flex-1 grid-cols-5 gap-1" role="group" aria-label="微调步长">
            {([0.5, 1, 3, 5, 7] as const).map((stepVal) => (
              <button
                key={stepVal}
                type="button"
                onClick={() => onSetNudgeStep(stepVal)}
                aria-pressed={nudgeStep === stepVal}
                title={`移动步长: ${stepVal}px${stepVal === 7 ? ' (x7)' : ''}`}
                className={`min-h-[44px] sm:min-h-[36px] rounded-lg px-1 font-mono text-[11.5px] font-semibold whitespace-nowrap cursor-pointer touch-manipulation select-none transition-colors active:scale-[0.97] ${FOCUS_RING} ${
                  nudgeStep === stepVal
                    ? 'bg-sky-500 text-white shadow-sm ring-1 ring-sky-300'
                    : 'bg-white/10 text-slate-300 hover:bg-white/15 active:bg-white/20'
                }`}
              >
                {stepVal === 7 ? '7px (x7)' : `${stepVal}px`}
              </button>
            ))}
          </div>
        </div>

        {showSearch && (
          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="搜索锚点，如：左眼 / 虹膜 / lip"
              aria-label="搜索锚点"
              className={`min-h-[44px] sm:min-h-[38px] w-full rounded-lg border border-white/10 bg-white/5 pl-9 pr-11 text-[12.5px] text-slate-100 placeholder:text-slate-500 ${FOCUS_RING}`}
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery('')}
                aria-label="清除搜索"
                title="清除搜索"
                className={`absolute right-1 top-1/2 flex h-10 w-10 sm:h-8 sm:w-8 -translate-y-1/2 items-center justify-center rounded-lg text-slate-400 hover:bg-white/10 hover:text-white cursor-pointer touch-manipulation ${FOCUS_RING}`}
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>
        )}

        {!normalizedQuery && tabRecents.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="inline-flex items-center gap-1 text-[10.5px] font-medium text-slate-500">
              <History className="h-3.5 w-3.5" />
              最近
            </span>
            {tabRecents.map((r) => (
              <button
                key={r.key}
                type="button"
                onClick={() => pickRecent(r.key)}
                title={`重新选择 ${r.label}`}
                className={`inline-flex min-h-[40px] sm:min-h-[32px] items-center rounded-full border border-white/15 bg-white/5 px-3 text-[11px] font-medium text-slate-300 hover:bg-white/10 active:bg-white/15 cursor-pointer touch-manipulation ${FOCUS_RING}`}
              >
                {r.label}
              </button>
            ))}
          </div>
        )}

        {visibleItems.length === 0 ? (
          <div className="flex flex-col items-center gap-2 rounded-lg border border-dashed border-white/15 px-3 py-5 text-center">
            <span className="text-[12px] text-slate-400">
              没有匹配「{query.trim()}」的锚点
            </span>
            <button
              type="button"
              onClick={() => setQuery('')}
              className={`inline-flex min-h-[44px] sm:min-h-[36px] items-center rounded-lg bg-sky-500/20 px-4 text-[11.5px] font-semibold text-sky-200 hover:bg-sky-500/30 cursor-pointer touch-manipulation ${FOCUS_RING}`}
            >
              清除搜索，显示全部
            </button>
          </div>
        ) : (
          <div
            ref={chipsBoxRef}
            className="anchor-editor-scroll relative flex max-h-[176px] sm:max-h-[196px] flex-wrap content-start gap-1.5 overflow-y-auto overscroll-contain pr-0.5"
          >
            {visibleItems.map((item) => (
              <button
                key={item.id}
                type="button"
                data-chip-active={item.active ? 'true' : undefined}
                aria-pressed={item.active}
                title={item.id.startsWith('__') ? item.label : `${item.label} (${item.id})`}
                onClick={() => pick(item)}
                className={`inline-flex min-h-[44px] sm:min-h-[36px] items-center gap-1 rounded-lg px-3 py-1.5 text-[11.5px] font-medium whitespace-nowrap cursor-pointer touch-manipulation select-none transition-colors active:scale-[0.97] ${FOCUS_RING} ${
                  item.active ? `${item.activeCls} ring-1 ring-white/60` : item.idleCls ?? IDLE
                }`}
              >
                {item.active && <Check className="h-3.5 w-3.5 shrink-0" />}
                {item.label}
              </button>
            ))}
          </div>
        )}
      </div>
    </>
  );
};
