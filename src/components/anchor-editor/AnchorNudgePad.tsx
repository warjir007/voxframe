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
  FOCUS_RING,
  Kbd,
  usePressRepeat,
  getAnchorDisplayLabel,
  resolveBodyJointPoint,
  resolveAnySelectedAnchorPoint,
  SCLERA_SWATCHES,
  LID_SWATCHES,
  IRIS_SWATCHES,
} from './shared';

/** Precision D-pad, selected-anchor status and multi-anchor insertion.
 *  Owns only this region's controls; state is lifted via AnchorEditorRegionProps. */
export const AnchorNudgePad: React.FC<AnchorEditorRegionProps> = (props) => {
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
  // Direction pad + X/Y steppers: tap once or press-and-hold to repeat.
  // (Keyboard arrows are handled globally by App while editing anchors —
  // Shift = coarse step — so no duplicate key handler is registered here,
  // which would double-nudge. Hints are shown under the pad instead.)
  const nudgeUp = usePressRepeat(() => onNudgeSelected(0, -nudgeStep));
  const nudgeDown = usePressRepeat(() => onNudgeSelected(0, nudgeStep));
  const nudgeLeft = usePressRepeat(() => onNudgeSelected(-nudgeStep, 0));
  const nudgeRight = usePressRepeat(() => onNudgeSelected(nudgeStep, 0));

  return (
    <>
        {/* 2) Precision D-Pad & Selected Anchor Status */}
        <div className="flex items-center justify-between gap-3 rounded-xl border border-white/10 bg-slate-950/65 p-2.5">
          <div className="grid grid-cols-3 gap-1 shrink-0">
            <span />
            <button
              type="button"
              {...nudgeUp}
              aria-label="向上微调"
              title={`向上微调 ${nudgeStep}px（长按连续 · 方向键 ↑ · Shift 粗调）`}
              className={`flex h-11 w-11 sm:h-10 sm:w-10 items-center justify-center rounded-xl bg-white/10 text-white hover:bg-sky-500 active:bg-sky-500 active:scale-95 cursor-pointer touch-manipulation select-none ${FOCUS_RING}`}
            >
              <ArrowUp className="h-4 w-4" />
            </button>
            <span />
            <button
              type="button"
              {...nudgeLeft}
              aria-label="向左微调"
              title={`向左微调 ${nudgeStep}px（长按连续 · 方向键 ← · Shift 粗调）`}
              className={`flex h-11 w-11 sm:h-10 sm:w-10 items-center justify-center rounded-xl bg-white/10 text-white hover:bg-sky-500 active:bg-sky-500 active:scale-95 cursor-pointer touch-manipulation select-none ${FOCUS_RING}`}
            >
              <ArrowLeft className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => onFocusActiveTarget()}
              title="聚焦选中目标 (G)"
              aria-label="聚焦"
              className={`flex h-11 w-11 sm:h-10 sm:w-10 items-center justify-center rounded-xl bg-sky-500/25 text-sky-300 hover:bg-sky-500/45 active:scale-95 cursor-pointer touch-manipulation select-none ${FOCUS_RING}`}
            >
              <Crosshair className="h-4 w-4" />
            </button>
            <button
              type="button"
              {...nudgeRight}
              aria-label="向右微调"
              title={`向右微调 ${nudgeStep}px（长按连续 · 方向键 → · Shift 粗调）`}
              className={`flex h-11 w-11 sm:h-10 sm:w-10 items-center justify-center rounded-xl bg-white/10 text-white hover:bg-sky-500 active:bg-sky-500 active:scale-95 cursor-pointer touch-manipulation select-none ${FOCUS_RING}`}
            >
              <ArrowRight className="h-4 w-4" />
            </button>
            <span />
            <button
              type="button"
              {...nudgeDown}
              aria-label="向下微调"
              title={`向下微调 ${nudgeStep}px（长按连续 · 方向键 ↓ · Shift 粗调）`}
              className={`flex h-11 w-11 sm:h-10 sm:w-10 items-center justify-center rounded-xl bg-white/10 text-white hover:bg-sky-500 active:bg-sky-500 active:scale-95 cursor-pointer touch-manipulation select-none ${FOCUS_RING}`}
            >
              <ArrowDown className="h-4 w-4" />
            </button>
            <span />
          </div>

          <div className="flex-1 min-w-0">
            {anchorOrganTab === 'body' ? (
              selectedBodyAnchorId ? (
                <div
                  className={`rounded-lg border p-2 space-y-1.5 ${
                    selectionLocked
                      ? 'border-amber-400/60 bg-amber-950/35'
                      : 'border-sky-500/35 bg-sky-950/50'
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-1.5">
                    <span className="font-bold text-sky-300 truncate">
                      {BODY_JOINT_LABELS[selectedBodyAnchorId] || selectedBodyAnchorId}
                    </span>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => onToggleSelectionLocked?.()}
                        aria-pressed={selectionLocked}
                        className={`inline-flex min-h-[40px] sm:min-h-[34px] items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-semibold cursor-pointer touch-manipulation ${FOCUS_RING} ${
                          selectionLocked
                            ? 'bg-amber-400 text-slate-950 font-bold'
                            : 'bg-white/10 text-slate-200 hover:bg-white/20'
                        }`}
                      >
                        {selectionLocked ? <Lock className="h-3 w-3" /> : <Unlock className="h-3 w-3" />}
                        <span>{selectionLocked ? '已锁定单点' : '锁定单点'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => onSelectBodyAnchorId?.(null)}
                        className={`inline-flex min-h-[40px] sm:min-h-[34px] items-center rounded-lg bg-white/10 px-2.5 text-[11px] font-semibold text-sky-200 hover:bg-white/20 shrink-0 cursor-pointer touch-manipulation ${FOCUS_RING}`}
                      >
                        取消单选
                      </button>
                      {onResetSelectedAnchorToOrigin && (
                        <button
                          type="button"
                          onClick={onResetSelectedAnchorToOrigin}
                          title="恢复该关节点至初始原点坐标"
                          className={`inline-flex min-h-[40px] sm:min-h-[34px] items-center gap-1 rounded-lg bg-amber-500/15 px-2.5 text-[11px] font-semibold text-amber-200 hover:bg-amber-500/25 shrink-0 cursor-pointer touch-manipulation ${FOCUS_RING}`}
                        >
                          <RotateCcw className="h-2.5 w-2.5" />
                          <span>恢复原位</span>
                        </button>
                      )}
                    </div>
                  </div>
                  {selectedBodyPt && (
                    <div className="grid grid-cols-1 min-[560px]:grid-cols-2 gap-1.5 font-mono text-[11px]">
                      <div className="flex items-center justify-between rounded bg-white/5 px-1.5 py-1">
                        <span className="text-slate-400">X</span>
                        <span className="font-bold text-white">{selectedBodyPt.x.toFixed(1)}</span>
                        <div className="flex items-center gap-0.5">
                          <button
                            type="button"
                            {...nudgeLeft} aria-label="X 减小"
                            className={`h-11 w-11 sm:h-9 sm:w-9 rounded-lg bg-white/10 hover:bg-sky-500 active:bg-sky-500 text-[15px] font-bold flex items-center justify-center cursor-pointer touch-manipulation select-none ${FOCUS_RING}`}
                          >
                            -
                          </button>
                          <button
                            type="button"
                            {...nudgeRight} aria-label="X 增大"
                            className={`h-11 w-11 sm:h-9 sm:w-9 rounded-lg bg-white/10 hover:bg-sky-500 active:bg-sky-500 text-[15px] font-bold flex items-center justify-center cursor-pointer touch-manipulation select-none ${FOCUS_RING}`}
                          >
                            +
                          </button>
                        </div>
                      </div>
                      <div className="flex items-center justify-between rounded bg-white/5 px-1.5 py-1">
                        <span className="text-slate-400">Y</span>
                        <span className="font-bold text-white">{selectedBodyPt.y.toFixed(1)}</span>
                        <div className="flex items-center gap-0.5">
                          <button
                            type="button"
                            {...nudgeUp} aria-label="Y 减小"
                            className={`h-11 w-11 sm:h-9 sm:w-9 rounded-lg bg-white/10 hover:bg-sky-500 active:bg-sky-500 text-[15px] font-bold flex items-center justify-center cursor-pointer touch-manipulation select-none ${FOCUS_RING}`}
                          >
                            -
                          </button>
                          <button
                            type="button"
                            {...nudgeDown} aria-label="Y 增大"
                            className={`h-11 w-11 sm:h-9 sm:w-9 rounded-lg bg-white/10 hover:bg-sky-500 active:bg-sky-500 text-[15px] font-bold flex items-center justify-center cursor-pointer touch-manipulation select-none ${FOCUS_RING}`}
                          >
                            +
                          </button>
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              ) : (
                <div className="space-y-1 pl-1">
                  <div className="text-[10.5px] text-slate-400">当前身体关节未选中</div>
                  <div className="text-xs font-bold text-rose-300">
                    请先点击上方关节按钮或画面关节点
                  </div>
                  <div className="text-[10px] text-slate-400">
                    选中单个关节点后，方向键将仅移动该点，可开启「锁定单点」防止误切选中
                  </div>
                </div>
              )
            ) : selectedAnchorKey ? (
              <div
                className={`rounded-lg border p-2 space-y-1.5 ${
                  selectionLocked
                    ? 'border-amber-400/60 bg-amber-950/35'
                    : 'border-sky-500/35 bg-sky-950/50'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-1.5">
                  <span className="font-bold text-sky-300 truncate">
                    {selectedMeta?.zh || getAnchorDisplayLabel(selectedAnchorKey)}
                  </span>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => onToggleSelectionLocked?.()}
                      aria-pressed={selectionLocked}
                      className={`inline-flex min-h-[40px] sm:min-h-[34px] items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-semibold cursor-pointer touch-manipulation ${FOCUS_RING} ${
                        selectionLocked
                          ? 'bg-amber-400 text-slate-950 font-bold'
                          : 'bg-white/10 text-slate-200 hover:bg-white/20'
                      }`}
                    >
                      {selectionLocked ? <Lock className="h-3 w-3" /> : <Unlock className="h-3 w-3" />}
                      <span>{selectionLocked ? '已锁定单点' : '锁定单点'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onSelectAnchorKey(null)}
                      className={`inline-flex min-h-[40px] sm:min-h-[34px] items-center rounded-lg bg-white/10 px-2.5 text-[11px] font-semibold text-sky-200 hover:bg-white/20 shrink-0 cursor-pointer touch-manipulation ${FOCUS_RING}`}
                    >
                      取消单选
                    </button>
                    {onResetSelectedAnchorToOrigin && (
                      <button
                        type="button"
                        onClick={onResetSelectedAnchorToOrigin}
                        title="恢复该锚点至初始原点坐标"
                        className={`inline-flex min-h-[40px] sm:min-h-[34px] items-center gap-1 rounded-lg bg-amber-500/15 px-2.5 text-[11px] font-semibold text-amber-200 hover:bg-amber-500/25 shrink-0 cursor-pointer touch-manipulation ${FOCUS_RING}`}
                      >
                        <RotateCcw className="h-2.5 w-2.5" />
                        <span>恢复原位</span>
                      </button>
                    )}
                  </div>
                </div>
                {selectedPt && (
                  <div className="grid grid-cols-1 min-[560px]:grid-cols-2 gap-1.5 font-mono text-[11px]">
                    <div className="flex items-center justify-between rounded bg-white/5 px-1.5 py-1">
                      <span className="text-slate-400">X</span>
                      <span className="font-bold text-white">{selectedPt.x.toFixed(1)}</span>
                      <div className="flex items-center gap-0.5">
                        <button
                          type="button"
                          {...nudgeLeft} aria-label="X 减小"
                          className={`h-11 w-11 sm:h-9 sm:w-9 rounded-lg bg-white/10 hover:bg-sky-500 active:bg-sky-500 text-[15px] font-bold flex items-center justify-center cursor-pointer touch-manipulation select-none ${FOCUS_RING}`}
                        >
                          -
                        </button>
                        <button
                          type="button"
                          {...nudgeRight} aria-label="X 增大"
                          className={`h-11 w-11 sm:h-9 sm:w-9 rounded-lg bg-white/10 hover:bg-sky-500 active:bg-sky-500 text-[15px] font-bold flex items-center justify-center cursor-pointer touch-manipulation select-none ${FOCUS_RING}`}
                        >
                          +
                        </button>
                      </div>
                    </div>
                    <div className="flex items-center justify-between rounded bg-white/5 px-1.5 py-1">
                      <span className="text-slate-400">Y</span>
                      <span className="font-bold text-white">{selectedPt.y.toFixed(1)}</span>
                      <div className="flex items-center gap-0.5">
                        <button
                          type="button"
                          {...nudgeUp} aria-label="Y 减小"
                          className={`h-11 w-11 sm:h-9 sm:w-9 rounded-lg bg-white/10 hover:bg-sky-500 active:bg-sky-500 text-[15px] font-bold flex items-center justify-center cursor-pointer touch-manipulation select-none ${FOCUS_RING}`}
                        >
                          -
                        </button>
                        <button
                          type="button"
                          {...nudgeDown} aria-label="Y 增大"
                          className={`h-11 w-11 sm:h-9 sm:w-9 rounded-lg bg-white/10 hover:bg-sky-500 active:bg-sky-500 text-[15px] font-bold flex items-center justify-center cursor-pointer touch-manipulation select-none ${FOCUS_RING}`}
                        >
                          +
                        </button>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <div className="space-y-1 pl-1">
                <div className="text-[10.5px] text-slate-400">当前整体微调目标</div>
                <div className="text-xs font-bold text-emerald-300">
                  {anchorOrganTab === 'mouth'
                    ? '嘴巴整体 (+下巴联动)'
                    : anchorOrganTab === 'eyes'
                      ? anchorNudgeTarget === 'leftEye'
                        ? '左眼整体'
                        : anchorNudgeTarget === 'rightEye'
                          ? '右眼整体'
                          : '双眼整体'
                      : anchorOrganTab === 'eyebrows'
                        ? '双眉整体'
                        : anchorOrganTab === 'face'
                          ? '脸部轮廓整体 (防撕裂区)'
                          : anchorOrganTab === 'hair'
                            ? '头发锚点 (请先点选锚点)'
                            : anchorOrganTab === 'chin'
                              ? '下巴底端'
                              : anchorOrganTab === 'glasses'
                                ? '眼镜框整体'
                                : '当前部位整体'}
                </div>
                <div className="text-[10px] text-slate-400">
                  点击方向键或直接拖拽画布内彩色控制点
                </div>
              </div>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 px-1 text-[10.5px] text-slate-500">
          <span>长按方向键连续微调</span>
          <span className="hidden sm:inline-flex items-center gap-1">
            <Kbd>↑↓←→</Kbd> 微调
            <Kbd>Shift</Kbd> 粗调
            <Kbd>[</Kbd>
            <Kbd>]</Kbd> 旋转
            <Kbd>G</Kbd> 聚焦
            <Kbd>H</Kbd> 淡化切换
          </span>
        </div>

        {/* 2.5) Two-Point Multi-Anchor Batch Insertion Card */}
        {(anchorOrganTab === 'mouth' ||
          anchorOrganTab === 'eyes' ||
          anchorOrganTab === 'eyebrows' ||
          anchorOrganTab === 'face' ||
          anchorOrganTab === 'hair' ||
          anchorOrganTab === 'all') && (
          <div className="rounded-xl border border-emerald-500/30 bg-emerald-950/25 p-2.5 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-[11px] font-bold text-emerald-300">
                两点间批量加点 (A — B)
              </span>
              {selectedAnchorKey && (
                <button
                  type="button"
                  onClick={() => onTogglePickingSecondaryMode?.()}
                  className={`min-h-[44px] sm:min-h-[38px] rounded-lg px-2.5 py-0.5 text-[10.5px] font-semibold cursor-pointer ${
                    pickingSecondaryMode
                      ? 'bg-emerald-400 text-slate-950 font-bold'
                      : 'bg-white/10 text-emerald-200 hover:bg-emerald-500/20'
                  }`}
                >
                  {pickingSecondaryMode ? '请在画面点选终点 B' : '选终点 B'}
                </button>
              )}
            </div>

            <div className="grid grid-cols-2 gap-1.5 text-[10.5px]">
              <div className="flex items-center justify-between rounded-lg bg-white/5 px-2 py-1.5 border border-sky-500/30">
                <span className="font-mono font-bold text-sky-300 mr-1">[A]</span>
                <span className="truncate text-white">
                  {selectedAnchorKey ? getAnchorDisplayLabel(selectedAnchorKey) : '先选起点'}
                </span>
              </div>
              <div className="flex items-center justify-between rounded-lg bg-white/5 px-2 py-1.5 border border-emerald-500/30">
                <span className="font-mono font-bold text-emerald-300 mr-1">[B]</span>
                <span className="truncate text-white">
                  {secondaryAnchorKey ? getAnchorDisplayLabel(secondaryAnchorKey) : '未选终点'}
                </span>
                {secondaryAnchorKey && (
                  <button
                    type="button"
                    onClick={() => onSelectSecondaryAnchorKey?.(null)}
                    className={`ml-1 inline-flex min-h-[36px] items-center rounded-md bg-white/10 px-2 text-[10.5px] font-semibold text-slate-300 hover:bg-white/20 hover:text-white cursor-pointer touch-manipulation shrink-0 ${FOCUS_RING}`}
                  >
                    清除
                  </button>
                )}
              </div>
            </div>

            {selectedAnchorKey && compatibleSecondaryKeys && compatibleSecondaryKeys.size > 0 && (
              <div className="flex items-center gap-1 overflow-x-auto no-scrollbar pb-0.5">
                <span className="text-[10px] text-slate-400 shrink-0">同轮廓点 B:</span>
                {Array.from(compatibleSecondaryKeys).map((candKey) => (
                  <button
                    key={candKey}
                    type="button"
                    onClick={() => onSelectSecondaryAnchorKey?.(candKey)}
                    className={`min-h-[44px] sm:min-h-[38px] rounded px-2 py-0.5 text-[10.5px] font-medium whitespace-nowrap shrink-0 cursor-pointer ${
                      secondaryAnchorKey === candKey
                        ? 'bg-emerald-500 text-slate-950 font-bold'
                        : 'bg-white/10 text-emerald-200 hover:bg-emerald-500/20'
                    }`}
                  >
                    {getAnchorDisplayLabel(candKey)}
                  </button>
                ))}
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1">
                <span className="text-[10px] text-slate-400 mr-0.5">点数:</span>
                {[1, 2, 3, 4, 5, 6].map((cnt) => (
                  <button
                    key={cnt}
                    type="button"
                    disabled={Boolean(selectedAnchorKey && secondaryAnchorKey && cnt > maxMultiInsertable)}
                    onClick={() => onChangeMultiInsertCount?.(cnt)}
                    className={`min-h-[44px] sm:min-h-[38px] min-w-[44px] sm:min-w-[36px] rounded font-mono text-[11px] font-semibold cursor-pointer disabled:opacity-35 ${
                      multiInsertCount === cnt
                        ? 'bg-emerald-400 text-slate-950 font-bold'
                        : 'bg-white/10 text-slate-200 hover:bg-white/20'
                    }`}
                  >
                    {cnt}
                  </button>
                ))}
              </div>
              <button
                type="button"
                disabled={!selectedAnchorKey || !secondaryAnchorKey || maxMultiInsertable <= 0}
                onClick={() => onInsertMultipleBetweenPoints?.()}
                className="min-h-[44px] sm:min-h-[38px] rounded-lg bg-emerald-500 px-3 py-1 text-[11px] font-bold text-slate-950 hover:bg-emerald-400 disabled:opacity-40 whitespace-nowrap shrink-0 cursor-pointer"
              >
                插入 {Math.min(multiInsertCount, Math.max(1, maxMultiInsertable || multiInsertCount))} 个新锚点
              </button>
            </div>
          </div>
        )}
    </>
  );
};
