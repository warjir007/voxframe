import React, { useCallback, useMemo, useRef, useState } from 'react';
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
  Lock,
  Mic,
  Paintbrush,
  Pause,
  PersonStanding,
  Play,
  Redo2,
  RefreshCw,
  Repeat,
  RotateCcw,
  RotateCw,
  Save,
  Shield,
  Smile,
  Sparkles,
  Square,
  Undo2,
  Unlock,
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
} from '../../../core/anchorStorage';
import {
  deriveDefaultArmpitPoint,
  deriveDefaultUpperArmEdgePoint,
} from '../../../player/api/bodyRigEngine';
import { ORAL_VISEME_PRESETS, type OralDebugPoseParams } from '../../../core/oralPresets';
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
} from '../../../core/types';
import { clampTongueShapeConfig } from '../../../core/dentalConfig';
import type { AnchorEditorRegionProps } from './types';
import {
  BODY_JOINT_LABELS,
  SectionHeader,
  getAnchorDisplayLabel,
  resolveBodyJointPoint,
  resolveAnySelectedAnchorPoint,
  SCLERA_SWATCHES,
  LID_SWATCHES,
  IRIS_SWATCHES,
} from './shared';

/** 身体 Body / hands region controls.
 *  Owns only this region's controls; state is lifted via AnchorEditorRegionProps. */
export const BodyRegion: React.FC<AnchorEditorRegionProps> = (props) => {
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
  return (
    <>
        {anchorOrganTab === 'body' && (
          <div className="rounded-xl border border-rose-500/25 bg-slate-950/55 p-2.5 space-y-2">
            <SectionHeader
              title="身体骨骼与 IK"
              hint="一键自动融合识别全身骨骼、21 关节手部与手臂边界遮罩；也可手动微调"
              titleCls="text-rose-300"
            />
            {props.onAutoDetectBodyRig && (
              <div className="space-y-1.5">
                <button
                  type="button"
                  onClick={props.onAutoDetectBodyRig}
                  disabled={Boolean(props.isDetectingBodyRig)}
                  title="自动融合 Gemini 视觉与本地 MediaPipe 骨骼、手部 21 关节及分割遮罩，并一键绑定"
                  className="w-full min-h-[44px] sm:min-h-[40px] inline-flex items-center justify-center gap-2 rounded-lg bg-gradient-to-r from-rose-500 to-amber-500 px-3 py-1.5 text-[12px] font-bold text-white shadow-sm shadow-rose-500/25 hover:from-rose-400 hover:to-amber-400 disabled:opacity-60 disabled:cursor-wait cursor-pointer transition-all"
                >
                  {props.isDetectingBodyRig ? (
                    <RefreshCw className="h-3.5 w-3.5 animate-spin shrink-0" />
                  ) : (
                    <Sparkles className="h-3.5 w-3.5 shrink-0" />
                  )}
                  <span>
                    {props.isDetectingBodyRig
                      ? '正在高精度识别并绑定骨骼…'
                      : '一键自动识别并绑定骨骼'}
                  </span>
                </button>
                {props.bodyRigNotice && (
                  <p className="rounded-md bg-white/5 border border-white/10 px-2.5 py-1.5 text-[11px] leading-snug text-sky-200">
                    {props.bodyRigNotice}
                  </p>
                )}
              </div>
            )}
            <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => onSetBodyDragMode('ik')}
              aria-pressed={bodyDragMode === 'ik'}
              title="拖动腕部目标，肘部自动弯曲求解"
              className={`min-h-[44px] sm:min-h-[38px] rounded-lg px-3 py-1 text-[11px] font-semibold cursor-pointer ${
                bodyDragMode === 'ik' ? 'bg-rose-500 text-white' : 'bg-white/10 text-slate-300'
              }`}
            >
              IK 动力学
            </button>
            <button
              type="button"
              onClick={() => onSetBodyDragMode('setup')}
              aria-pressed={bodyDragMode === 'setup'}
              title="逐个拖动关节点摆放骨骼"
              className={`min-h-[44px] sm:min-h-[38px] rounded-lg px-3 py-1 text-[11px] font-semibold cursor-pointer ${
                bodyDragMode === 'setup' ? 'bg-violet-500 text-white' : 'bg-white/10 text-slate-300'
              }`}
            >
              骨骼安装
            </button>
            {bodyRig.ikTargets && (
              <button
                type="button"
                onClick={onResetBodyIk}
                className="min-h-[44px] sm:min-h-[38px] rounded-lg bg-white/10 px-3 py-1 text-[11px] text-slate-200 cursor-pointer"
              >
                重置 IK
              </button>
            )}
            <button
              type="button"
              onClick={onResetBodyRigToFace}
              className="min-h-[44px] sm:min-h-[38px] rounded-lg bg-white/10 px-3 py-1 text-[11px] text-slate-200 cursor-pointer"
            >
              重置身体骨骼
            </button>
            <button
              type="button"
              onClick={onOpenHandStudio}
              className="min-h-[44px] sm:min-h-[38px] inline-flex items-center gap-1 rounded-lg bg-blue-500/25 px-3 py-1 text-[11px] font-semibold text-blue-200 cursor-pointer"
            >
              <Hand className="h-3.5 w-3.5" />
              Hand Studio 手部精调
            </button>
            <button
              type="button"
              onClick={() => props.onToggleEditingArmRegionMask?.(true, 'brush')}
              className="min-h-[44px] sm:min-h-[38px] inline-flex items-center gap-1 rounded-lg bg-blue-500/35 px-3 py-1 text-[11px] font-semibold text-blue-100 cursor-pointer"
              title="通过涂抹的方式来实现手臂的骨骼绑定，让系统知道手臂的边界在哪里"
            >
              <Paintbrush className="h-3.5 w-3.5" />
              <span>{props.landmarks.armRegionMaskDataUrl ? '精修手臂边界' : '涂抹手臂边界'}</span>
              {props.landmarks.armRegionMaskDataUrl ? ' · 已设' : ''}
            </button>
            </div>
          </div>
        )}
    </>
  );
};
