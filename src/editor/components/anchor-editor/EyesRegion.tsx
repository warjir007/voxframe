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
  CollapsibleSection,
  SliderRow,
  FOCUS_RING,
  getAnchorDisplayLabel,
  resolveBodyJointPoint,
  resolveAnySelectedAnchorPoint,
  SCLERA_SWATCHES,
  LID_SWATCHES,
  IRIS_SWATCHES,
} from './shared';

/** 眼睛 Eyes region controls (lid, iris, sclera, occlusion).
 *  Owns only this region's controls; state is lifted via AnchorEditorRegionProps. */
export const EyesRegion: React.FC<AnchorEditorRegionProps> = (props) => {
  const {
    landmarks,
    anchorOrganTab,
    onSelectOrganTab,
    anchorNudgeTarget,
    onChangeNudgeTarget,
    selectedAnchorKey,
    onSelectAnchorKey,
    onSetNudgeStep,
    onNudgeSelected,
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
  onAutoDetectEyesMediaPipe,
  mediaPipeEyeFitting = false,
  mediaPipeEyeStatus = null,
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
        {(anchorOrganTab === 'eyes' || anchorOrganTab === 'all') && (
          <div className="space-y-2.5">
            {/* Card 0: Eye Blink & Render Mode Selector */}
            <div className="rounded-xl border border-indigo-500/40 bg-slate-950/70 p-3 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-bold text-indigo-300">眼睛驱动与眨眼方案</span>
                <span className="rounded bg-indigo-500/20 px-2 py-0.5 text-[10px] font-semibold text-indigo-200">
                  {isNativeLid ? '原眼保留 · 无假眼球' : '合成眼球 · 覆盖重绘'}
                </span>
              </div>

              {onAutoDetectEyesMediaPipe && (
                <div className="rounded-lg border border-cyan-400/35 bg-cyan-950/30 p-2 space-y-1.5">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      disabled={mediaPipeEyeFitting}
                      onClick={() => onAutoDetectEyesMediaPipe()}
                      className={`inline-flex flex-1 min-h-[38px] sm:min-h-[34px] items-center justify-center gap-1.5 rounded-lg bg-gradient-to-r from-cyan-500 to-emerald-500 px-3 py-1.5 text-[11px] font-bold text-slate-950 shadow-sm transition-opacity hover:opacity-95 disabled:opacity-60 cursor-pointer touch-manipulation ${FOCUS_RING}`}
                    >
                      <Sparkles className="h-3.5 w-3.5 shrink-0" />
                      <span className="truncate">
                        {mediaPipeEyeFitting
                          ? '正在识别双眼轮廓...'
                          : 'MediaPipe 一键识别眼部轮廓'}
                      </span>
                    </button>
                    <button
                      type="button"
                      onPointerDown={() => onHoldPreviewBlink?.(true)}
                      onPointerUp={() => onHoldPreviewBlink?.(false)}
                      onPointerLeave={() => onHoldPreviewBlink?.(false)}
                      onPointerCancel={() => onHoldPreviewBlink?.(false)}
                      className={`inline-flex min-h-[38px] sm:min-h-[34px] shrink-0 items-center justify-center rounded-lg px-2.5 py-1.5 text-[10.5px] font-bold select-none cursor-pointer touch-manipulation transition-colors ${FOCUS_RING} ${
                        previewBlinkHold
                          ? 'bg-amber-400 text-slate-950'
                          : 'bg-white/10 text-emerald-200 hover:bg-white/15'
                      }`}
                    >
                      {previewBlinkHold ? '闭合中...' : '按住测试眨眼'}
                    </button>
                  </div>
                  <p className="text-[10px] leading-snug text-cyan-100/85">
                    {mediaPipeEyeStatus ||
                      '自动定位双眼各 16 个精准眼眶点 + 5 个上眼睑真皮折痕点，并开启原眼直驱精准眨眼。'}
                  </p>
                </div>
              )}

              {/* Mode switch buttons */}
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  aria-pressed={isNativeLid}
                  onClick={() =>
                    onUpdateEyeCustomConfig(
                      (cur) => ({ ...cur, eyeRenderMode: 'native-lid' }),
                      effectiveEyeSide
                    )
                  }
                  className={`flex min-h-[44px] flex-col items-start gap-1 rounded-lg border p-3 text-left transition-colors cursor-pointer touch-manipulation ${FOCUS_RING} ${
                    isNativeLid
                      ? 'border-emerald-500/80 bg-emerald-950/45 text-white ring-1 ring-emerald-500/50'
                      : 'border-white/10 bg-white/5 text-slate-300 hover:bg-white/10'
                  }`}
                >
                  <div className="flex items-center gap-1.5 text-xs font-bold text-emerald-400">
                    <span>原眼直驱眨眼</span>
                    <span className="text-[9px] px-1 py-0.2 rounded bg-emerald-500/20 text-emerald-200">推荐</span>
                  </div>
                  <p className="text-[10px] text-slate-300 leading-tight">
                    100%保留原图眼睛不遮挡。只在原眼和上眼睑加锚点实现逼真眨眼。
                  </p>
                </button>

                <button
                  type="button"
                  aria-pressed={!isNativeLid}
                  onClick={() =>
                    onUpdateEyeCustomConfig(
                      (cur) => ({ ...cur, eyeRenderMode: 'overlay' }),
                      effectiveEyeSide
                    )
                  }
                  className={`flex min-h-[44px] flex-col items-start gap-1 rounded-lg border p-3 text-left transition-colors cursor-pointer touch-manipulation ${FOCUS_RING} ${
                    !isNativeLid
                      ? 'border-purple-500/80 bg-purple-950/45 text-white ring-1 ring-purple-500/50'
                      : 'border-white/10 bg-white/5 text-slate-300 hover:bg-white/10'
                  }`}
                >
                  <div className="flex items-center gap-1.5 text-xs font-bold text-purple-400">
                    <span>覆盖重绘眼球</span>
                  </div>
                  <p className="text-[10px] text-slate-300 leading-tight">
                    覆盖虚拟巩膜与虹膜，支持独立眼球变色与瞳孔大范围转动。
                  </p>
                </button>
              </div>

              {/* Native Lid Mode Dedicated Toolbar */}
              {isNativeLid && (
                <div className="space-y-2 rounded-lg border border-emerald-500/30 bg-emerald-950/25 p-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-1.5 text-[11px]">
                    <span className="font-semibold text-emerald-300">
                      原眼眨眼锚点 (当前: {effectiveEyeSide === 'right' ? '右眼' : '左眼'})
                    </span>
                    {/* Hold to test blink button */}
                    <button
                      type="button"
                      onPointerDown={() => onHoldPreviewBlink?.(true)}
                      onPointerUp={() => onHoldPreviewBlink?.(false)}
                      onPointerLeave={() => onHoldPreviewBlink?.(false)}
                      className={`min-h-[44px] sm:min-h-[38px] rounded-md px-2.5 py-0.5 text-[10.5px] font-bold select-none cursor-pointer transition-colors ${
                        previewBlinkHold
                          ? 'bg-amber-400 text-slate-950 shadow-md'
                          : 'bg-emerald-500 text-slate-950 hover:bg-emerald-400'
                      }`}
                    >
                      {previewBlinkHold ? '正在测试眨眼闭合...' : '按住测试眨眼'}
                    </button>
                  </div>

                  {/* Dual anchor controllers: 1. 可见眼球轮廓 / 2. 不可见眼睑部位 */}
                  <div className="space-y-2 pt-1 border-t border-emerald-500/20">
                    {/* Sub-panel 1: 可见眼球轮廓 */}
                    <div className="flex flex-wrap items-center justify-between gap-1 text-[10.5px]">
                      <span className="font-medium text-slate-200">
                        1. 可见眼球轮廓 ({effectiveEyeSide === 'right' ? rightEyeCnt : leftEyeCnt}/{MAX_EYE_CONTOUR_ANCHORS_PER_EYE})
                      </span>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => onAddEyeContourAnchor(effectiveEyeSide === 'right' ? 'right' : 'left')}
                          className={`inline-flex min-h-[44px] sm:min-h-[36px] items-center rounded-lg bg-emerald-500/25 px-3 py-1 text-[11px] font-semibold text-emerald-200 hover:bg-emerald-500/35 cursor-pointer touch-manipulation ${FOCUS_RING}`}
                        >
                          +加眼眶点
                        </button>
                        <button
                          type="button"
                          onClick={() => onRemoveEyeContourAnchor(effectiveEyeSide === 'right' ? 'right' : 'left')}
                          className={`inline-flex min-h-[44px] sm:min-h-[36px] items-center rounded-lg bg-white/10 px-3 py-1 text-[11px] font-semibold text-slate-200 hover:bg-white/15 cursor-pointer touch-manipulation ${FOCUS_RING}`}
                        >
                          -减点
                        </button>
                        <button
                          type="button"
                          onClick={onToggleInsertEyePointMode}
                          className={`inline-flex min-h-[44px] sm:min-h-[36px] items-center rounded-lg px-3 py-1 text-[11px] font-semibold cursor-pointer touch-manipulation ${FOCUS_RING} ${
                            insertEyePointMode ? 'bg-amber-400 text-slate-950' : 'bg-white/10 text-cyan-200'
                          }`}
                        >
                          点线加点
                        </button>
                        <button
                          type="button"
                          onClick={() => onResetEyeFineContour(effectiveEyeSide === 'right' ? 'right' : 'left')}
                          className={`inline-flex min-h-[44px] sm:min-h-[36px] items-center rounded-lg bg-white/10 px-3 py-1 text-[11px] font-semibold text-slate-300 hover:bg-white/15 cursor-pointer touch-manipulation ${FOCUS_RING}`}
                        >
                          重置轮廓
                        </button>
                      </div>
                    </div>

                    {/* Sub-panel 2: 不可见眼睑部位 (上眼睑真皮) */}
                    <div className="flex flex-wrap items-center justify-between gap-1 text-[10.5px]">
                      <span className="font-medium text-amber-300">
                        2. 不可见眼睑部位 ({effectiveEyeSide === 'right' ? rightHiddenLidCnt : leftHiddenLidCnt}/{MAX_HIDDEN_LID_ANCHORS_PER_EYE})
                      </span>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => onAddHiddenLidAnchor?.(effectiveEyeSide === 'right' ? 'right' : 'left')}
                          className={`inline-flex min-h-[44px] sm:min-h-[36px] items-center rounded-lg bg-amber-500/25 px-3 py-1 text-[11px] font-semibold text-amber-200 hover:bg-amber-500/35 cursor-pointer touch-manipulation ${FOCUS_RING}`}
                        >
                          +加眼睑点
                        </button>
                        <button
                          type="button"
                          onClick={() => onRemoveHiddenLidAnchor?.(effectiveEyeSide === 'right' ? 'right' : 'left')}
                          className={`inline-flex min-h-[44px] sm:min-h-[36px] items-center rounded-lg bg-white/10 px-3 py-1 text-[11px] font-semibold text-slate-200 hover:bg-white/15 cursor-pointer touch-manipulation ${FOCUS_RING}`}
                        >
                          -减眼睑点
                        </button>
                        <button
                          type="button"
                          onClick={onToggleInsertHiddenLidPointMode}
                          className={`inline-flex min-h-[44px] sm:min-h-[36px] items-center rounded-lg px-3 py-1 text-[11px] font-semibold cursor-pointer touch-manipulation ${FOCUS_RING} ${
                            insertHiddenLidPointMode ? 'bg-amber-400 text-slate-950' : 'bg-white/10 text-amber-200'
                          }`}
                        >
                          点线加眼睑点
                        </button>
                      </div>
                    </div>
                  </div>

                  <p className="text-[10px] text-slate-300 leading-relaxed">
                    提示：绿色线是可见眼眶轮廓，橙色虚线是隐藏上眼睑皮褶基准线。眨眼时，系统提取两线之间的真皮平滑覆盖原眼并闭合。
                  </p>
                </div>
              )}
            </div>

            {/* Card 1: Eyeball Placement & Sliders (shown when overlay mode is selected) */}
            {!isNativeLid && (
              <div className="rounded-xl border border-sky-500/35 bg-slate-950/60 p-3 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-bold text-sky-300">新手眼部定位与大小</span>
                  <button
                    type="button"
                    onClick={() =>
                      onToggleSyncBothEyes(
                        !(landmarks.syncBothEyes !== false),
                        effectiveEyeSide === 'right' ? 'right' : 'left'
                      )
                    }
                    className={`min-h-[44px] sm:min-h-[38px] rounded-lg px-2.5 py-0.5 text-[10.5px] font-semibold whitespace-nowrap shrink-0 cursor-pointer ${
                      landmarks.syncBothEyes !== false
                        ? 'bg-cyan-500 text-white'
                        : 'bg-amber-500/25 text-amber-200'
                    }`}
                  >
                    {landmarks.syncBothEyes !== false ? '双眼同步' : '左右独立'}
                  </button>
                </div>

                <p className="text-[11px] leading-relaxed text-slate-300">
                  拖动画面眼球圆心即可定位，拖动边缘小点或滑动下方滑块即可调大小。
                </p>

                {/* Step 1: Placement & Focus */}
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={onStartPlaceEyes}
                    className={`min-h-[44px] sm:min-h-[38px] rounded-lg px-2.5 py-1 text-[11px] font-semibold cursor-pointer ${
                      placingEyeStep !== 'idle'
                        ? 'bg-purple-500 text-white'
                        : 'bg-purple-500/25 text-purple-200 hover:bg-purple-500/35'
                    }`}
                  >
                    {placingEyeStep === 'left'
                      ? '点画面左眼 (1/2)'
                      : placingEyeStep === 'right'
                        ? '点画面右眼 (2/2)'
                        : '点画面定双眼'}
                  </button>
                  <button
                    type="button"
                    onClick={onStartPlaceLeftEye}
                    className={`min-h-[44px] sm:min-h-[38px] rounded-lg px-2.5 py-1 text-[11px] font-semibold cursor-pointer ${
                      placingEyeStep === 'left'
                        ? 'bg-amber-400 text-slate-950 font-bold'
                        : 'bg-white/10 text-slate-200 hover:bg-white/15'
                    }`}
                  >
                    定左眼
                  </button>
                  <button
                    type="button"
                    onClick={onStartPlaceRightEye}
                    className={`min-h-[44px] sm:min-h-[38px] rounded-lg px-2.5 py-1 text-[11px] font-semibold cursor-pointer ${
                      placingEyeStep === 'right'
                        ? 'bg-amber-400 text-slate-950 font-bold'
                        : 'bg-white/10 text-slate-200 hover:bg-white/15'
                    }`}
                  >
                    定右眼
                  </button>
                  <button
                    type="button"
                    onClick={onFocusEyesZoom}
                    className="min-h-[44px] sm:min-h-[38px] rounded-lg bg-white/10 px-2.5 py-1 text-[11px] text-slate-200 hover:bg-white/15 cursor-pointer"
                  >
                    放大对焦
                  </button>
                </div>

                {/* Target Eye Scope Selector */}
                <div className="flex flex-wrap items-center gap-1.5 border-t border-white/10 pt-2">
                  <span className="text-[10.5px] text-slate-400 mr-0.5">调整对象:</span>
                  {(
                    [
                      { id: 'eyes', label: '双眼' },
                      { id: 'leftEye', label: '左眼' },
                      { id: 'rightEye', label: '右眼' },
                    ] as const
                  ).map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        onSelectAnchorKey(null);
                        onChangeNudgeTarget(item.id);
                        if (item.id === 'leftEye') setEyeEditSide('left');
                        if (item.id === 'rightEye') setEyeEditSide('right');
                      }}
                      className={`min-h-[44px] sm:min-h-[38px] rounded-lg px-2.5 py-0.5 text-[11px] font-semibold cursor-pointer ${
                        anchorNudgeTarget === item.id
                          ? 'bg-sky-500 text-white'
                          : 'bg-white/10 text-slate-300 hover:bg-white/15'
                      }`}
                    >
                      {item.label}
                    </button>
                  ))}
                </div>

                {/* Step 2: Intuitive Beginner Sliders */}
                <div className="space-y-2.5 border-t border-white/10 pt-2">
                  <SliderRow
                    label="眼球大小 (圈半径)"
                    value={eyeRadiusNorm}
                    min={0.025}
                    max={0.135}
                    step={0.001}
                    onChange={(val) => {
                      if (onSetEyeRadius) {
                        onSetEyeRadius(val, eyeSizeSide);
                      } else if (eyeRadiusNorm > 0.001) {
                        onScaleEyes(val / eyeRadiusNorm);
                      }
                    }}
                    editable
                    unit="%"
                    toDisplay={(v) => Math.round(v * 1000) / 10}
                    fromDisplay={(n) => n / 100}
                    valueCls="text-sky-300"
                    sliderCls="accent-sky-400"
                    headerExtra={
                      <>
                        <button
                          type="button"
                          onClick={() => onScaleEyes(0.92)}
                          title="眼球缩小 8%"
                          className={`inline-flex min-h-[40px] sm:min-h-[32px] items-center rounded-md bg-white/10 px-2 font-mono text-[10.5px] text-sky-200 hover:bg-white/20 cursor-pointer touch-manipulation ${FOCUS_RING}`}
                        >
                          -8%
                        </button>
                        <button
                          type="button"
                          onClick={() => onScaleEyes(1.08)}
                          title="眼球放大 8%"
                          className={`inline-flex min-h-[40px] sm:min-h-[32px] items-center rounded-md bg-white/10 px-2 font-mono text-[10.5px] text-sky-200 hover:bg-white/20 cursor-pointer touch-manipulation ${FOCUS_RING}`}
                        >
                          +8%
                        </button>
                      </>
                    }
                  />

                  <SliderRow
                    label="黑眼珠大小 (虹膜比例)"
                    value={irisScaleVal}
                    min={MIN_IRIS_SCALE}
                    max={MAX_IRIS_SCALE}
                    step={0.01}
                    onChange={(v) => onSetIrisScale(v, eyeSizeSide)}
                    editable
                    unit="%"
                    toDisplay={(v) => Math.round(v * 100)}
                    fromDisplay={(n) => n / 100}
                    valueCls="text-cyan-300"
                    sliderCls="accent-cyan-400"
                    headerExtra={
                      <button
                        type="button"
                        onClick={() => onSetIrisScale(1.0, eyeSizeSide)}
                        title="虹膜比例恢复为 100%"
                        className={`inline-flex min-h-[40px] sm:min-h-[32px] items-center rounded-md bg-white/10 px-2 text-[10.5px] text-cyan-200 hover:bg-white/20 cursor-pointer touch-manipulation ${FOCUS_RING}`}
                      >
                        恢复默认
                      </button>
                    }
                  />

                  <SliderRow
                    label="自然睁闭眼幅度"
                    value={activeEyeCfg.eyelidClosure}
                    min={0}
                    max={0.85}
                    step={0.01}
                    onChange={(v) =>
                      onUpdateEyeCustomConfig(
                        (cur) => ({ ...cur, eyelidClosure: v }),
                        effectiveEyeSide
                      )
                    }
                    editable
                    unit="%"
                    toDisplay={(v) => Math.round(v * 100)}
                    fromDisplay={(n) => n / 100}
                    valueCls="text-purple-300"
                    sliderCls="accent-purple-400"
                  />
                </div>

                {/* Eyebrow link (rotation lives in AnchorNudgePad) */}
                <div className="flex flex-wrap items-center gap-1.5 border-t border-white/10 pt-2">
                  <button
                    type="button"
                    onClick={onToggleSyncBrowWithEyes}
                    aria-pressed={syncBrowWithEyes}
                    className={`min-h-[44px] sm:min-h-[38px] rounded-lg px-2.5 py-1 text-[11px] font-semibold cursor-pointer ${
                      syncBrowWithEyes ? 'bg-indigo-500 text-white' : 'bg-white/10 text-slate-300'
                    }`}
                  >
                    拖动时连带眉毛 {syncBrowWithEyes ? '开' : '关'}
                  </button>
                </div>
              </div>
            )}

            {/* Card 2: Opt-in Advanced Anchors & Occlusion (hidden by default for beginners) */}
            <div className="rounded-xl border border-white/10 bg-slate-950/55 p-2.5 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-bold text-slate-200">进阶精细调节（按需激活）</span>
                <span className="text-[10px] text-slate-400">默认隐藏复杂锚点</span>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={onToggleFineEyeContour}
                  aria-pressed={showFineEyeContour}
                  className={`min-h-[44px] sm:min-h-[38px] rounded-lg px-2.5 py-1 text-[11px] font-semibold whitespace-nowrap shrink-0 cursor-pointer ${
                    showFineEyeContour
                      ? 'bg-sky-500 text-white'
                      : 'bg-white/10 text-sky-200 hover:bg-white/15'
                  }`}
                >
                  精细眼眶锚点 {showFineEyeContour ? '已开启' : '激活'}
                </button>
                <button
                  type="button"
                  onClick={onToggleEyeRigAnchors}
                  aria-pressed={showEyeRigAnchors}
                  className={`min-h-[44px] sm:min-h-[38px] rounded-lg px-2.5 py-1 text-[11px] font-semibold whitespace-nowrap shrink-0 cursor-pointer ${
                    showEyeRigAnchors
                      ? 'bg-emerald-500 text-slate-950 font-bold'
                      : 'bg-white/10 text-emerald-200 hover:bg-white/15'
                  }`}
                >
                  高级眼部控制杆 {showEyeRigAnchors ? '已开启' : '激活'}
                </button>
                <button
                  type="button"
                  onClick={onToggleOcclusionInEditor}
                  aria-pressed={showOcclusionInEditor}
                  className={`min-h-[44px] sm:min-h-[38px] rounded-lg px-2.5 py-1 text-[11px] font-semibold whitespace-nowrap shrink-0 cursor-pointer ${
                    showOcclusionInEditor ||
                    landmarks.leftEyeConfig?.perspectiveOcclusion?.enabled ||
                    landmarks.rightEyeConfig?.perspectiveOcclusion?.enabled
                      ? 'bg-rose-500 text-white font-bold'
                      : 'bg-white/10 text-rose-200 hover:bg-white/15'
                  }`}
                >
                  3/4 侧脸遮罩 {showOcclusionInEditor ? '收起' : '编辑'}
                </button>
              </div>

              {showEyeRigAnchors && (
                <div className="rounded-lg border border-emerald-500/30 bg-emerald-950/25 px-2.5 py-2 text-[10.5px] text-emerald-200 space-y-1">
                  <div className="font-semibold text-emerald-300">已激活高级眼部控制杆</div>
                  <p className="text-slate-300">
                    画面上已显示：绿松石瞳孔偏移点、绿色眼皮遮罩菱形、橙/青色半径杆与双眼倾斜旋转杆。
                  </p>
                </div>
              )}

              {/* In native-lid mode the dedicated toolbar in Card 0 already
                  offers the same add/remove/insert controls, so this
                  sub-panel only shows in overlay mode. */}
              {showFineEyeContour && !isNativeLid && (
                <div className="rounded-lg border border-sky-500/30 bg-sky-950/25 p-2 space-y-2">
                  <div className="flex items-center justify-between gap-2 text-[10.5px]">
                    <span className="font-semibold text-sky-300">
                      精细眼眶锚点 (左 {leftEyeCnt}/{MAX_EYE_CONTOUR_ANCHORS_PER_EYE} · 右 {rightEyeCnt}/
                      {MAX_EYE_CONTOUR_ANCHORS_PER_EYE})
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {(['left', 'right'] as const).map((side) => (
                      <button
                        key={side}
                        type="button"
                        onClick={() => setEyeEditSide(side)}
                        className={`min-h-[44px] sm:min-h-[38px] rounded-lg px-2.5 py-1 text-[11px] font-semibold whitespace-nowrap shrink-0 cursor-pointer ${
                          eyeEditSide === side
                            ? 'bg-cyan-400 text-slate-950 font-bold'
                            : 'bg-white/10 text-slate-300'
                        }`}
                      >
                        {side === 'left' ? '左眼点' : '右眼点'}
                      </button>
                    ))}
                    <button
                      type="button"
                      onClick={() => onAddEyeContourAnchor(eyeEditSide)}
                      disabled={
                        (eyeEditSide === 'left' ? leftEyeCnt : rightEyeCnt) >=
                        MAX_EYE_CONTOUR_ANCHORS_PER_EYE
                      }
                      className="min-h-[44px] sm:min-h-[38px] rounded-lg bg-emerald-500/25 px-2.5 py-1 text-[11px] font-semibold text-emerald-200 disabled:opacity-40 whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      +加点
                    </button>
                    <button
                      type="button"
                      onClick={() => onRemoveEyeContourAnchor(eyeEditSide)}
                      disabled={
                        eyeEditSide === 'left'
                          ? (landmarks.leftUpperLidExtra?.length ?? 0) +
                              (landmarks.leftLowerLidExtra?.length ?? 0) ===
                            0
                          : (landmarks.rightUpperLidExtra?.length ?? 0) +
                              (landmarks.rightLowerLidExtra?.length ?? 0) ===
                            0
                      }
                      className="min-h-[44px] sm:min-h-[38px] rounded-lg bg-white/10 px-2.5 py-1 text-[11px] font-semibold text-slate-200 disabled:opacity-40 whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      -减点
                    </button>
                    <button
                      type="button"
                      onClick={onToggleInsertEyePointMode}
                      aria-pressed={insertEyePointMode}
                      title="开启后点击眼眶线任意位置插入锚点"
                      className={`min-h-[44px] sm:min-h-[38px] rounded-lg px-2.5 py-1 text-[11px] font-semibold whitespace-nowrap shrink-0 cursor-pointer ${
                        insertEyePointMode
                          ? 'bg-amber-400 text-slate-950 font-bold'
                          : 'bg-white/10 text-cyan-200'
                      }`}
                    >
                      点线加点
                    </button>
                    <button
                      type="button"
                      onClick={() => onResetEyeFineContour(eyeEditSide)}
                      className="min-h-[44px] sm:min-h-[38px] rounded-lg bg-white/10 px-2.5 py-1 text-[11px] text-slate-300 hover:bg-white/20 whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      重置轮廓
                    </button>
                  </div>
                  <p className="text-[10.5px] text-slate-400">
                    点击选中某个点后会高亮显示并淡化其他点，可用方向键或拖拽微调。
                  </p>
                </div>
              )}

              {showOcclusionInEditor &&
                (() => {
                  const occSideCfg = getEyeCustomConfig(landmarks, occlusionEditSide);
                  const occ = occSideCfg.perspectiveOcclusion ?? DEFAULT_PERSPECTIVE_OCCLUSION;
                  return (
                    <CollapsibleSection
                      title="3/4 视角透视遮罩层"
                      className="rounded-xl border border-rose-500/40 bg-rose-950/35 p-2.5"
                      titleCls="text-rose-300"
                    >
                      <div className="flex flex-wrap items-center justify-end gap-2">
                        <button
                          type="button"
                          onClick={onAutoAdaptEyeOcclusionFromPerspective}
                          className="min-h-[44px] sm:min-h-[38px] rounded-lg bg-cyan-500/30 px-2.5 py-0.5 text-[10.5px] font-semibold text-cyan-200 cursor-pointer"
                        >
                          按侧颜角自动适配
                        </button>
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        {(['left', 'right'] as const).map((s) => (
                          <button
                            key={s}
                            type="button"
                            onClick={() => onChangeOcclusionEditSide(s)}
                            className={`min-h-[44px] sm:min-h-[38px] rounded-lg px-2.5 py-1 text-[10.5px] font-semibold cursor-pointer ${
                              occlusionEditSide === s
                                ? 'bg-rose-400 text-slate-950 font-bold'
                                : 'bg-white/10 text-slate-200'
                            }`}
                          >
                            {s === 'left' ? '左眼' : '右眼'}
                            {getEyeCustomConfig(landmarks, s).perspectiveOcclusion?.enabled ? ' · 开' : ''}
                          </button>
                        ))}
                        <button
                          type="button"
                          onClick={() =>
                            onUpdateEyePerspectiveOcclusion(occlusionEditSide, {
                              enabled: !occ.enabled,
                              inset: !occ.enabled && occ.inset < 0.08 ? 0.32 : occ.inset,
                            })
                          }
                          className={`min-h-[44px] sm:min-h-[38px] rounded-lg px-2.5 py-1 text-[10.5px] font-bold cursor-pointer ${
                            occ.enabled ? 'bg-emerald-400 text-slate-950' : 'bg-white/10 text-slate-300'
                          }`}
                        >
                          {occ.enabled ? '已启用' : '启用此眼遮罩'}
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            onUpdateEyePerspectiveOcclusion(occlusionEditSide, {
                              side: occ.side === 'outer' ? 'inner' : 'outer',
                            })
                          }
                          className="min-h-[44px] sm:min-h-[38px] rounded-lg bg-white/10 px-2.5 py-1 text-[10.5px] text-slate-200 cursor-pointer"
                        >
                          遮挡侧: {occ.side === 'outer' ? '外眼角' : '内眼角'}
                        </button>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                        <SliderRow
                          label="深度 Inset"
                          value={occ.inset}
                          min={0}
                          max={0.85}
                          step={0.01}
                          onChange={(v) =>
                            onUpdateEyePerspectiveOcclusion(occlusionEditSide, {
                              enabled: true,
                              inset: v,
                            })
                          }
                          editable
                          unit="%"
                          toDisplay={(v) => Math.round(v * 100)}
                          fromDisplay={(n) => n / 100}
                          valueCls="text-rose-300"
                          sliderCls="accent-rose-400"
                        />
                        <SliderRow
                          label="倾角 Angle"
                          value={occ.angleDeg}
                          min={-45}
                          max={45}
                          step={1}
                          onChange={(v) =>
                            onUpdateEyePerspectiveOcclusion(occlusionEditSide, {
                              enabled: true,
                              angleDeg: v,
                            })
                          }
                          editable
                          unit="°"
                          valueCls="text-rose-300"
                          sliderCls="accent-rose-400"
                        />
                        <SliderRow
                          label="弧度 Curvature"
                          value={occ.curvature}
                          min={-0.5}
                          max={0.5}
                          step={0.02}
                          onChange={(v) =>
                            onUpdateEyePerspectiveOcclusion(occlusionEditSide, {
                              enabled: true,
                              curvature: v,
                            })
                          }
                          editable
                          unit="%"
                          toDisplay={(v) => Math.round(v * 100)}
                          fromDisplay={(n) => n / 100}
                          valueCls="text-rose-300"
                          sliderCls="accent-rose-400"
                        />
                      </div>
                    </CollapsibleSection>
                  );
                })()}
            </div>

            {/* Card 3: Eyeball Base Color (Sclera), Eyelid Color & Iris Color (only in overlay mode) */}
            {!isNativeLid && (
              <div className="rounded-xl border border-purple-500/35 bg-slate-950/60 p-2.5 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-purple-300">眼球底色 (巩膜) · 眼帘 · 虹膜色彩</span>
                </div>

                {/* Sclera Base Color */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-semibold text-slate-200">眼球底色 (Sclera 眼白底色)</span>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() =>
                          onUpdateEyeCustomConfig((cur) => ({ ...cur, scleraColor: 'auto' }), effectiveEyeSide)
                        }
                        className={`min-h-[44px] sm:min-h-[38px] rounded px-2 py-0.5 text-[10.5px] font-semibold cursor-pointer ${
                          scleraHex === 'auto' ? 'bg-purple-500 text-white' : 'bg-white/10 text-slate-300'
                        }`}
                      >
                        自动自然白
                      </button>
                      <input
                        type="color"
                        aria-label="自定义眼球底色"
                        value={scleraPickerVal}
                        onChange={(e) =>
                          onUpdateEyeCustomConfig(
                            (cur) => ({ ...cur, scleraColor: e.target.value }),
                            effectiveEyeSide
                          )
                        }
                        className={`h-11 w-12 sm:h-9 sm:w-10 cursor-pointer touch-manipulation rounded-lg border border-white/20 bg-slate-900 p-0.5 ${FOCUS_RING}`}
                      />
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {SCLERA_SWATCHES.map((sw) => (
                      <button
                        key={sw.hex}
                        type="button"
                        title={sw.label}
                        aria-label={sw.label}
                        onClick={() =>
                          onUpdateEyeCustomConfig(
                            (cur) => ({ ...cur, scleraColor: sw.hex }),
                            effectiveEyeSide
                          )
                        }
                        className={`h-10 w-10 sm:h-8 sm:w-8 rounded-full border cursor-pointer touch-manipulation transition-transform hover:scale-110 active:scale-95 ${FOCUS_RING} ${
                          scleraHex.toLowerCase() === sw.hex
                            ? 'ring-2 ring-purple-400 ring-offset-2 ring-offset-slate-950 border-white'
                            : 'border-white/30'
                        }`}
                        style={{ backgroundColor: sw.hex }}
                      />
                    ))}
                    <span className="font-mono text-[10px] text-slate-400">
                      {scleraHex === 'auto' ? 'Auto' : scleraHex.toUpperCase()}
                    </span>
                  </div>
                </div>

                {/* Eyelid Color */}
                <div className="space-y-1.5 border-t border-white/10 pt-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-semibold text-slate-200">眼帘底色 (Eyelid)</span>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() =>
                          onUpdateEyeCustomConfig((cur) => ({ ...cur, eyelidColor: 'auto' }), effectiveEyeSide)
                        }
                        className={`min-h-[44px] sm:min-h-[38px] rounded px-2 py-0.5 text-[10.5px] font-semibold cursor-pointer ${
                          lidHex === 'auto' ? 'bg-purple-500 text-white' : 'bg-white/10 text-slate-300'
                        }`}
                      >
                        自动肤色
                      </button>
                      <input
                        type="color"
                        aria-label="自定义眼帘底色"
                        value={lidPickerVal}
                        onChange={(e) =>
                          onUpdateEyeCustomConfig(
                            (cur) => ({ ...cur, eyelidColor: e.target.value }),
                            effectiveEyeSide
                          )
                        }
                        className={`h-11 w-12 sm:h-9 sm:w-10 cursor-pointer touch-manipulation rounded-lg border border-white/20 bg-slate-900 p-0.5 ${FOCUS_RING}`}
                      />
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {LID_SWATCHES.map((sw) => (
                      <button
                        key={sw.hex}
                        type="button"
                        title={sw.label}
                        aria-label={sw.label}
                        onClick={() =>
                          onUpdateEyeCustomConfig(
                            (cur) => ({ ...cur, eyelidColor: sw.hex }),
                            effectiveEyeSide
                          )
                        }
                        className={`h-10 w-10 sm:h-8 sm:w-8 rounded-full border cursor-pointer touch-manipulation transition-transform hover:scale-110 active:scale-95 ${FOCUS_RING} ${
                          lidHex.toLowerCase() === sw.hex
                            ? 'ring-2 ring-purple-400 ring-offset-2 ring-offset-slate-950 border-white'
                            : 'border-white/30'
                        }`}
                        style={{ backgroundColor: sw.hex }}
                      />
                    ))}
                  </div>
                </div>

                {/* Iris Color */}
                <div className="space-y-1.5 border-t border-white/10 pt-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-semibold text-slate-200">虹膜颜色 (Iris)</span>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() =>
                          onUpdateEyeCustomConfig((cur) => ({ ...cur, irisColor: 'auto' }), effectiveEyeSide)
                        }
                        className={`min-h-[44px] sm:min-h-[38px] rounded px-2 py-0.5 text-[10.5px] font-semibold cursor-pointer ${
                          irisHex === 'auto' ? 'bg-purple-500 text-white' : 'bg-white/10 text-slate-300'
                        }`}
                      >
                        自动识别
                      </button>
                      <input
                        type="color"
                        aria-label="自定义虹膜颜色"
                        value={irisPickerVal}
                        onChange={(e) =>
                          onUpdateEyeCustomConfig(
                            (cur) => ({ ...cur, irisColor: e.target.value }),
                            effectiveEyeSide
                          )
                        }
                        className={`h-11 w-12 sm:h-9 sm:w-10 cursor-pointer touch-manipulation rounded-lg border border-white/20 bg-slate-900 p-0.5 ${FOCUS_RING}`}
                      />
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {IRIS_SWATCHES.map((sw) => (
                      <button
                        key={sw.hex}
                        type="button"
                        title={sw.label}
                        aria-label={sw.label}
                        onClick={() =>
                          onUpdateEyeCustomConfig((cur) => ({ ...cur, irisColor: sw.hex }), effectiveEyeSide)
                        }
                        className={`h-10 w-10 sm:h-8 sm:w-8 rounded-full border cursor-pointer touch-manipulation transition-transform hover:scale-110 active:scale-95 ${FOCUS_RING} ${
                          irisHex.toLowerCase() === sw.hex
                            ? 'ring-2 ring-purple-400 ring-offset-2 ring-offset-slate-950 border-white'
                            : 'border-white/30'
                        }`}
                        style={{ backgroundColor: sw.hex }}
                      />
                    ))}
                  </div>
                </div>
              </div>
            )}
          </div>
        )}
    </>
  );
};
