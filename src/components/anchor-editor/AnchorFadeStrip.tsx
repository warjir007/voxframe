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
        <div className="rounded-xl border border-white/10 bg-slate-950/45 p-2 space-y-2">
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => onSetFadeMode(fadeMode === 'subject' ? 'off' : 'subject')}
              aria-pressed={fadeMode === 'subject'}
              className={`min-h-[34px] rounded-lg px-2.5 py-1 text-[11px] font-semibold whitespace-nowrap shrink-0 cursor-pointer ${
                fadeMode === 'subject' ? 'bg-amber-400 text-slate-950' : 'bg-white/10 text-amber-200 hover:bg-amber-500/20'
              }`}
            >
              淡化主角
            </button>
            <button
              type="button"
              onClick={() => onSetFadeMode(fadeMode === 'anchors' ? 'off' : 'anchors')}
              aria-pressed={fadeMode === 'anchors'}
              className={`min-h-[34px] rounded-lg px-2.5 py-1 text-[11px] font-semibold whitespace-nowrap shrink-0 cursor-pointer ${
                fadeMode === 'anchors' ? 'bg-cyan-400 text-slate-950' : 'bg-white/10 text-cyan-200 hover:bg-cyan-500/20'
              }`}
            >
              淡化锚点
            </button>
            <button
              type="button"
              onClick={onToggleFadeEyes}
              aria-pressed={fadeEyes}
              className={`min-h-[34px] rounded-lg px-2.5 py-1 text-[11px] font-semibold whitespace-nowrap shrink-0 cursor-pointer ${
                fadeEyes ? 'bg-sky-400 text-slate-950' : 'bg-white/10 text-sky-200 hover:bg-sky-500/20'
              }`}
            >
              淡化眼睛
            </button>
            <button
              type="button"
              onClick={onToggleFadeMouth}
              aria-pressed={fadeMouth}
              className={`min-h-[34px] rounded-lg px-2.5 py-1 text-[11px] font-semibold whitespace-nowrap shrink-0 cursor-pointer ${
                fadeMouth ? 'bg-rose-400 text-slate-950' : 'bg-white/10 text-rose-200 hover:bg-rose-500/20'
              }`}
            >
              淡化嘴巴
            </button>
            <button
              type="button"
              onClick={onToggleAutoFocus}
              aria-pressed={autoFocusAnchor}
              className={`min-h-[34px] rounded-lg px-2.5 py-1 text-[11px] font-semibold whitespace-nowrap shrink-0 cursor-pointer ${
                autoFocusAnchor ? 'bg-sky-500 text-white' : 'bg-white/10 text-slate-300 hover:bg-white/15'
              }`}
            >
              自动聚焦 {autoFocusAnchor ? '开' : '关'}
            </button>
            {onToggleFreezeImageSway && (
              <button
                type="button"
                onClick={onToggleFreezeImageSway}
                aria-pressed={freezeImageSway}
                title="编辑锚点时一键禁止图片摆动"
                className={`min-h-[34px] rounded-lg px-2.5 py-1 text-[11px] font-semibold whitespace-nowrap shrink-0 cursor-pointer ${
                  freezeImageSway
                    ? 'bg-amber-400 text-slate-950 font-bold'
                    : 'bg-white/10 text-slate-300 hover:bg-white/15'
                }`}
              >
                禁止摆动 {freezeImageSway ? '开' : '关'}
              </button>
            )}
            {onToggleShowMeshOverlay && (
              <button
                type="button"
                onClick={onToggleShowMeshOverlay}
                aria-pressed={showMeshOverlay}
                title="实时显示面部/眼睑/嘴唇/手臂形变网格"
                className={`inline-flex min-h-[34px] items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-semibold whitespace-nowrap shrink-0 cursor-pointer ${
                  showMeshOverlay
                    ? 'bg-cyan-400 text-slate-950 font-bold'
                    : 'bg-white/10 text-cyan-200 hover:bg-cyan-500/20'
                }`}
              >
                <Grid3x3 className="h-3 w-3" />
                网格形变 {showMeshOverlay ? '开' : '关'}
              </button>
            )}
            {onTogglePreviewSpeakingDeform && (
              <button
                type="button"
                onClick={onTogglePreviewSpeakingDeform}
                aria-pressed={previewSpeakingDeform}
                title="开启实时说话/眨眼动态以便配合网格观察形变"
                className={`inline-flex min-h-[34px] items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-semibold whitespace-nowrap shrink-0 cursor-pointer ${
                  previewSpeakingDeform
                    ? 'bg-emerald-400 text-slate-950 font-bold'
                    : 'bg-white/10 text-emerald-200 hover:bg-emerald-500/20'
                }`}
              >
                <Mic className="h-3 w-3" />
                动态测试 {previewSpeakingDeform ? '开' : '关'}
              </button>
            )}
          </div>
          {fadeMode === 'subject' && (
            <div className="flex items-center gap-2 px-1">
              <span className="text-[10.5px] text-amber-200 whitespace-nowrap">底图亮度</span>
              <input
                type="range"
                min={0.1}
                max={0.9}
                step={0.05}
                value={protagonistOpacity}
                onChange={(e) => onChangeProtagonistOpacity(Number(e.target.value))}
                className="flex-1 h-1.5 accent-amber-400 cursor-pointer"
              />
              <span className="font-mono text-[10.5px] text-amber-200 tabular-nums">
                {Math.round(protagonistOpacity * 100)}%
              </span>
            </div>
          )}
          {fadeMode === 'anchors' && (
            <div className="flex items-center gap-2 px-1">
              <span className="text-[10.5px] text-cyan-200 whitespace-nowrap">锚点浓淡</span>
              <input
                type="range"
                min={0.05}
                max={0.85}
                step={0.05}
                value={anchorFadeOpacity}
                onChange={(e) => onChangeAnchorFadeOpacity(Number(e.target.value))}
                className="flex-1 h-1.5 accent-cyan-400 cursor-pointer"
              />
              <span className="font-mono text-[10.5px] text-cyan-200 tabular-nums">
                {Math.round(anchorFadeOpacity * 100)}%
              </span>
            </div>
          )}
        </div>
    </>
  );
};
