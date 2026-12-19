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
  CollapsibleSection,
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
    anchorAutoFade,
    onToggleAnchorAutoFade,
    anchorAutoFadeDelayMs,
    onSetAnchorAutoFadeDelayMs,
    anchorPreviewHold,
    onSetAnchorPreviewHold,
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
  const moreViewActive =
    fadeEyes ||
    fadeMouth ||
    autoFocusAnchor ||
    freezeImageSway ||
    showMeshOverlay ||
    previewSpeakingDeform;
  return (
    <>
      {/* 3) Visual Clarity / Fade Strip */}
      <div className="rounded-lg sm:rounded-xl border border-white/10 bg-slate-950/45 p-1.5 sm:p-2.5 space-y-1 sm:space-y-1.5 sm:space-y-2">
        <SectionHeader
          title="视图清晰度"
          hint="淡化无关部分，专心看正在调的锚点"
          titleCls="text-slate-200"
        />
        <div className="flex flex-wrap items-center gap-1 sm:gap-1.5">
          <ToggleChip
            active={fadeMode === 'subject'}
            activeCls="bg-amber-400 text-slate-950 font-bold"
            onClick={() => onSetFadeMode(fadeMode === 'subject' ? 'off' : 'subject')}
            title="淡化人物底图，突出锚点（快捷键 H 循环切换）"
          >
            淡化主角
          </ToggleChip>
          <ToggleChip
            active={fadeMode === 'anchors'}
            activeCls="bg-sky-500 text-white font-bold"
            onClick={() => onSetFadeMode(fadeMode === 'anchors' ? 'off' : 'anchors')}
            title="淡化锚点标记，看清原图细节（快捷键 H 循环切换）"
          >
            淡化锚点
          </ToggleChip>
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
            valueCls="text-sky-200"
            sliderCls="accent-sky-400"
          />
        )}
        <div className="flex flex-wrap items-center gap-1.5">
          <ToggleChip
            active={anchorAutoFade}
            activeCls="bg-sky-500 text-white font-bold"
            onClick={onToggleAnchorAutoFade}
            title="停手后锚点自动淡化预览效果，触摸/拖拽/按键立即恢复；选中锚点保持清晰"
          >
            自动淡化 {anchorAutoFade ? '开' : '关'}
          </ToggleChip>
          {anchorAutoFade &&
            [1000, 1800, 3000].map((ms) => (
              <ToggleChip
                key={ms}
                active={anchorAutoFadeDelayMs === ms}
                activeCls="bg-sky-500 text-white font-bold"
                onClick={() => onSetAnchorAutoFadeDelayMs(ms)}
                title={`停手 ${(ms / 1000).toFixed(1)} 秒后淡化`}
              >
                {(ms / 1000).toFixed(1)}s
              </ToggleChip>
            ))}
          <button
            type="button"
            aria-pressed={anchorPreviewHold}
            className={`min-h-[30px] sm:min-h-[36px] rounded-full px-2.5 sm:px-3 text-[10.5px] sm:text-xs font-semibold touch-none select-none ${
              anchorPreviewHold ? 'bg-emerald-400 text-slate-950' : 'bg-white/10 text-slate-200'
            }`}
            title="按住隐藏全部锚点看干净预览，松开恢复"
            onPointerDown={(e) => { e.preventDefault(); onSetAnchorPreviewHold(true); }}
            onPointerUp={() => onSetAnchorPreviewHold(false)}
            onPointerLeave={() => onSetAnchorPreviewHold(false)}
            onPointerCancel={() => onSetAnchorPreviewHold(false)}
            onContextMenu={(e) => e.preventDefault()}
          >
            按住预览
          </button>
        </div>
        <CollapsibleSection
          title="更多视图选项"
          forceOpen={moreViewActive}
          className="border-t border-white/10 pt-1"
        >
          <div className="flex flex-wrap items-center gap-1.5">
          <ToggleChip
            active={fadeEyes}
            activeCls="bg-sky-500 text-white font-bold"
            onClick={onToggleFadeEyes}
            title="单独淡化眼睛区域"
          >
            淡化眼睛
          </ToggleChip>
          <ToggleChip
            active={fadeMouth}
            activeCls="bg-sky-500 text-white font-bold"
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
              activeCls="bg-sky-500 text-white font-bold"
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
              activeCls="bg-amber-400 text-slate-950 font-bold"
              onClick={onTogglePreviewSpeakingDeform}
              title="开启实时说话/眨眼动态以便配合网格观察形变"
            >
              <Mic className="h-3.5 w-3.5" />
              动态测试 {previewSpeakingDeform ? '开' : '关'}
            </ToggleChip>
          )}
          </div>
        </CollapsibleSection>
      </div>
    </>
  );
};
