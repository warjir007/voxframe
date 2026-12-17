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
  Pause,
  PersonStanding,
  Play,
  Redo2,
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
  SectionHeader,
  SliderRow,
  ToggleChip,
  getAnchorDisplayLabel,
  resolveBodyJointPoint,
  resolveAnySelectedAnchorPoint,
  SCLERA_SWATCHES,
  LID_SWATCHES,
  IRIS_SWATCHES,
} from './shared';

/** Visual clarity / fade controls.
 *  Owns only this region's controls; state is lifted via AnchorEditorRegionProps. */
export const AnchorFadeStrip: React.FC<AnchorEditorRegionProps> = (props) => {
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
      {/* 3) Visual Clarity / Fade Strip */}
      <div className="rounded-xl border border-white/10 bg-slate-950/45 p-2.5 space-y-2">
        <SectionHeader
          title="视图清晰度"
          hint="淡化无关部分，专心看正在调的锚点"
          titleCls="text-slate-200"
        />
        <div className="flex flex-wrap items-center gap-1.5">
          <ToggleChip
            active={fadeMode === 'subject'}
            activeCls="bg-amber-400 text-slate-950 font-bold"
            idleCls="bg-white/10 text-amber-200 hover:bg-amber-500/20 active:bg-amber-500/25"
            onClick={() => onSetFadeMode(fadeMode === 'subject' ? 'off' : 'subject')}
            title="淡化人物底图，突出锚点（快捷键 H 循环切换）"
          >
            淡化主角
          </ToggleChip>
          <ToggleChip
            active={fadeMode === 'anchors'}
            activeCls="bg-cyan-400 text-slate-950 font-bold"
            idleCls="bg-white/10 text-cyan-200 hover:bg-cyan-500/20 active:bg-cyan-500/25"
            onClick={() => onSetFadeMode(fadeMode === 'anchors' ? 'off' : 'anchors')}
            title="淡化锚点标记，看清原图细节（快捷键 H 循环切换）"
          >
            淡化锚点
          </ToggleChip>
          <ToggleChip
            active={fadeEyes}
            activeCls="bg-sky-400 text-slate-950 font-bold"
            idleCls="bg-white/10 text-sky-200 hover:bg-sky-500/20 active:bg-sky-500/25"
            onClick={onToggleFadeEyes}
            title="单独淡化眼睛区域"
          >
            淡化眼睛
          </ToggleChip>
          <ToggleChip
            active={fadeMouth}
            activeCls="bg-rose-400 text-slate-950 font-bold"
            idleCls="bg-white/10 text-rose-200 hover:bg-rose-500/20 active:bg-rose-500/25"
            onClick={onToggleFadeMouth}
            title="单独淡化嘴巴区域"
          >
            淡化嘴巴
          </ToggleChip>
          <ToggleChip
            active={autoFocusAnchor}
            activeCls="bg-sky-500 text-white font-bold"
            onClick={onToggleAutoFocus}
            title="选中锚点时自动放大聚焦到该部位"
          >
            自动聚焦 {autoFocusAnchor ? '开' : '关'}
          </ToggleChip>
          {onToggleFreezeImageSway && (
            <ToggleChip
              active={freezeImageSway}
              activeCls="bg-amber-400 text-slate-950 font-bold"
              onClick={onToggleFreezeImageSway}
              title="编辑锚点时一键禁止图片摆动"
            >
              禁止摆动 {freezeImageSway ? '开' : '关'}
            </ToggleChip>
          )}
          {onToggleShowMeshOverlay && (
            <ToggleChip
              active={showMeshOverlay}
              activeCls="bg-cyan-400 text-slate-950 font-bold"
              idleCls="bg-white/10 text-cyan-200 hover:bg-cyan-500/20 active:bg-cyan-500/25"
              onClick={onToggleShowMeshOverlay}
              title="实时显示面部/眼睑/嘴唇/手臂形变网格"
            >
              <Grid3x3 className="h-3.5 w-3.5" />
              网格形变 {showMeshOverlay ? '开' : '关'}
            </ToggleChip>
          )}
          {onTogglePreviewSpeakingDeform && (
            <ToggleChip
              active={previewSpeakingDeform}
              activeCls="bg-emerald-400 text-slate-950 font-bold"
              idleCls="bg-white/10 text-emerald-200 hover:bg-emerald-500/20 active:bg-emerald-500/25"
              onClick={onTogglePreviewSpeakingDeform}
              title="开启实时说话/眨眼动态以便配合网格观察形变"
            >
              <Mic className="h-3.5 w-3.5" />
              动态测试 {previewSpeakingDeform ? '开' : '关'}
            </ToggleChip>
          )}
        </div>
        {fadeMode === 'subject' && (
          <SliderRow
            label="底图亮度"
            value={protagonistOpacity}
            min={0.1}
            max={0.9}
            step={0.05}
            onChange={onChangeProtagonistOpacity}
            editable
            unit="%"
            toDisplay={(v) => Math.round(v * 100)}
            fromDisplay={(n) => n / 100}
            valueCls="text-amber-200"
            sliderCls="accent-amber-400"
          />
        )}
        {fadeMode === 'anchors' && (
          <SliderRow
            label="锚点浓淡"
            value={anchorFadeOpacity}
            min={0.05}
            max={0.85}
            step={0.05}
            onChange={onChangeAnchorFadeOpacity}
            editable
            unit="%"
            toDisplay={(v) => Math.round(v * 100)}
            fromDisplay={(n) => n / 100}
            valueCls="text-cyan-200"
            sliderCls="accent-cyan-400"
          />
        )}
      </div>
    </>
  );
};
