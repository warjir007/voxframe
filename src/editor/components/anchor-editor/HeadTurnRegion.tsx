import React, { useCallback, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Check,
  Crosshair,
  Eraser,
  Eye,
  FileUp,
  Glasses,
  Grid3x3,
  Hand,
  Loader2,
  Lock,
  Mic,
  Paintbrush,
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
  Wind,
} from 'lucide-react';
import {
  BASE_LIP_CONTOUR_ANCHORS,
  autoFitHeadSphereFromLandmarks,
  computeAnatomicalPivotFromLandmarks,
  DEFAULT_CAPSULE_STRAIGHT,
  DEFAULT_FACEMESH_DEPTH,
  DEFAULT_HAIR_SWAY,
  DEFAULT_HEAD_SPHERE_DEPTH,
  DEFAULT_HEAD_SPHERE_FEATHER,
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
  getAnchorDisplayLabel,
  resolveBodyJointPoint,
  resolveAnySelectedAnchorPoint,
  SCLERA_SWATCHES,
  LID_SWATCHES,
  IRIS_SWATCHES,
} from './shared';
import { SideViewsPanel } from './SideViewsPanel';

/** Head-turn debug studio (available across tabs).
 *  Owns only this region's controls; state is lifted via AnchorEditorRegionProps. */
export const HeadTurnRegion: React.FC<AnchorEditorRegionProps> = (props) => {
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
    onUpdateHeadSphere,
    onAutoFitHeadCapsuleMediaPipe,
    mediaPipeFitting = false,
    mediaPipeStatus = null,
    editingHeadMask = false,
    onToggleEditingHeadMask,
    editingChinProtectMask = false,
    onToggleEditingChinProtectMask,
    editingHairRegionMask = false,
    onToggleEditingHairRegionMask,
    onAutoDetectHairMediaPipe,
    mediaPipeHairFitting = false,
    onAutoDetectNeckMediaPipe,
    mediaPipeNeckFitting = false,
    mediaPipeNeckStatus = null,
    editingNeckRegionMask = false,
    onToggleEditingNeckRegionMask,
    onEstimateDepthAnything,
    depthAnythingRunning = false,
    depthAnythingStatus = null,
    onLandmarksChange,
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
        {/* Head-Turn Debug Studio Card (available across editor tabs) */}
        {headTurnDebug && (() => {
          const hs = landmarks.headSphere;
          const hsEnabled = Boolean(hs?.enabled);
          const hsMode = hs?.maskMode ?? 'sphere';
          const hsShape = hs?.shape ?? 'sphere';
          const hsStraight = hs?.capsuleStraight ?? DEFAULT_CAPSULE_STRAIGHT;
          const hsTilt = hs?.headTiltDeg ?? 0;
          const hsDepth = hs?.depthScale ?? DEFAULT_HEAD_SPHERE_DEPTH;
          const hsFeather = hs?.featherPx ?? DEFAULT_HEAD_SPHERE_FEATHER;
          const hsMeshDepth = hs?.meshDepthScale ?? DEFAULT_FACEMESH_DEPTH;
          const hsHairSway = hs?.hairSway ?? DEFAULT_HAIR_SWAY;
          const hasMeshData = Boolean(hs?.meshData?.verts?.length);
          const ensureSphere = () => hs ?? autoFitHeadSphereFromLandmarks(landmarks);
          return (
          <CollapsibleSection
            title={
              !hsEnabled
                ? '转头与 3D 头部驱动（可选 · 未启用）'
                : headTurnDebug.autoSweep
                  ? '转头与 3D 头部驱动 · 自动摆动中'
                  : hsShape === 'facemesh'
                    ? '转头与 3D 人脸网格 · 已启用'
                    : '转头与 3D 刚性球体 · 已启用'
            }
            forceOpen={headTurnDebug.enabled || hsEnabled}
            className="rounded-xl border border-violet-500/35 bg-violet-950/35 p-2.5 mt-3"
            titleCls="text-violet-300"
          >
            {!hsEnabled && (
              <p className="mb-2 rounded-lg border border-white/10 bg-slate-950/55 px-2.5 py-2 text-[10.5px] leading-relaxed text-slate-300">
                当前默认关闭：头部保持原图静态且不会产生 3D 贴图变形，仅五官、口型与喉咙正常工作。如需头部转动，请主动开启下方「3D 刚性球体 / 胶囊」或使用 MediaPipe 一键识别。
              </p>
            )}
            <div className={hsEnabled ? '' : 'opacity-50 pointer-events-none select-none'}>
              <div className="flex flex-wrap items-center justify-end gap-2">
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={!hsEnabled}
                    onClick={() => onUpdateHeadTurnDebug?.({ autoSweep: !headTurnDebug.autoSweep })}
                    aria-pressed={headTurnDebug.autoSweep}
                    className={`min-h-[44px] sm:min-h-[38px] rounded-lg px-2.5 py-0.5 text-[10.5px] font-semibold cursor-pointer ${
                      headTurnDebug.autoSweep ? 'bg-emerald-400 text-slate-950 font-bold' : 'bg-white/10 text-emerald-200'
                    }`}
                  >
                    自动转头摆动 (Auto) {headTurnDebug.autoSweep ? '开' : '关'}
                  </button>
                  <button
                    type="button"
                    disabled={!hsEnabled}
                    onClick={() => onUpdateHeadTurnDebug?.({ yaw: 0, pitch: 0, rollDeg: 0, autoSweep: false })}
                    className="min-h-[44px] sm:min-h-[38px] rounded-lg bg-white/10 px-2 py-0.5 text-[10.5px] text-slate-300 cursor-pointer"
                  >
                    归位正视
                  </button>
                </div>
              </div>
              <div className="flex flex-wrap gap-1 mt-1.5">
                {[
                  { label: '正视', yaw: 0, pitch: 0, roll: 0 },
                  { label: '左转', yaw: -0.75, pitch: 0, roll: -3 },
                  { label: '右转', yaw: 0.75, pitch: 0, roll: 3 },
                  { label: '仰头', yaw: 0, pitch: 0.9, roll: 0 },
                  { label: '低头', yaw: 0, pitch: -0.9, roll: 0 },
                ].map((p) => (
                  <button
                    key={p.label}
                    type="button"
                    disabled={!hsEnabled}
                    onClick={() => onUpdateHeadTurnDebug?.({ yaw: p.yaw, pitch: p.pitch, rollDeg: p.roll, enabled: true })}
                    className="min-h-[44px] sm:min-h-[38px] rounded px-2 py-0.5 font-mono text-[10.5px] bg-white/10 text-violet-200 hover:bg-violet-500/20 cursor-pointer"
                  >
                    {p.label}
                  </button>
                ))}
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 mt-2">
                <SliderRow
                  label="左右转头"
                  value={headTurnDebug.yaw}
                  min={-0.95}
                  max={0.95}
                  step={0.05}
                  onChange={(v) => onUpdateHeadTurnDebug?.({ enabled: true, yaw: v })}
                  editable
                  unit="%"
                        toDisplay={(v) => Math.round(v * 100)}
                        fromDisplay={(n) => n / 100}
                  valueCls="text-violet-300"
                  sliderCls="accent-violet-400"
                />
                <SliderRow
                  label="抬头低头"
                  value={headTurnDebug.pitch}
                  min={-1.15}
                  max={1.15}
                  step={0.05}
                  onChange={(v) => onUpdateHeadTurnDebug?.({ enabled: true, pitch: v })}
                  editable
                  unit="%"
                        toDisplay={(v) => Math.round(v * 100)}
                        fromDisplay={(n) => n / 100}
                  valueCls="text-violet-300"
                  sliderCls="accent-violet-400"
                />
                <SliderRow
                  label="歪头 Roll"
                  value={headTurnDebug.rollDeg}
                  min={-15}
                  max={15}
                  step={1}
                  onChange={(v) => onUpdateHeadTurnDebug?.({ enabled: true, rollDeg: v })}
                  editable
                  unit="°"
                  valueCls="text-violet-300"
                  sliderCls="accent-violet-400"
                />
              </div>
            </div>

            {/* 3D Head Sphere / Rigid Capsule Anchor Fitting Controls */}
            {onUpdateHeadSphere && (
                <div className="mt-2.5 space-y-2 rounded-lg border border-cyan-400/25 bg-slate-950/55 p-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-1.5">
                    <span className="text-[11px] font-bold text-cyan-200">
                      {hsShape === 'facemesh'
                        ? '3D 人脸网格（分层）'
                        : hsShape === 'capsule'
                          ? '3D 刚性胶囊'
                          : '3D 刚性球体'}
                      （可选）
                      {hsEnabled
                        ? hs?.autoSource === 'mediapipe'
                          ? ' · MediaPipe 已贴合'
                          : ' · 已开启'
                        : ' · 默认关闭'}
                    </span>
                    <div className="flex flex-wrap items-center gap-1">
                      <button
                        type="button"
                        onClick={() => {
                          if (hsEnabled && hs) {
                            onUpdateHeadSphere({ ...hs, enabled: false });
                            onUpdateHeadTurnDebug?.({ yaw: 0, pitch: 0, rollDeg: 0, autoSweep: false, enabled: false });
                          } else {
                            onUpdateHeadSphere({ ...ensureSphere(), enabled: true });
                          }
                        }}
                        aria-pressed={hsEnabled}
                        className={`min-h-[34px] rounded-lg px-2.5 py-0.5 text-[10.5px] font-semibold cursor-pointer ${
                          hsEnabled
                            ? 'bg-cyan-500 text-slate-950 font-bold'
                            : 'bg-white/10 text-cyan-200 hover:bg-cyan-500/25'
                        }`}
                      >
                        {hsEnabled ? '关闭 3D 转头' : '开启 3D 转头'}
                      </button>
                      <button
                        type="button"
                        onClick={() => onUpdateHeadSphere(autoFitHeadSphereFromLandmarks(landmarks))}
                        className="min-h-[34px] rounded-lg bg-white/10 px-2.5 py-0.5 text-[10.5px] font-semibold text-violet-200 hover:bg-violet-500/20 cursor-pointer"
                      >
                        按轮廓贴合
                      </button>
                      {hs && (
                        <button
                          type="button"
                          onClick={() => {
                            onUpdateHeadSphere(undefined);
                            onUpdateHeadTurnDebug?.({ yaw: 0, pitch: 0, rollDeg: 0, autoSweep: false, enabled: false });
                          }}
                          className="min-h-[34px] rounded-lg bg-white/10 px-2 py-0.5 text-[10px] text-slate-300 hover:bg-white/20 cursor-pointer"
                        >
                          重置
                        </button>
                      )}
                    </div>
                  </div>

                  {onAutoFitHeadCapsuleMediaPipe && (
                    <div className="space-y-1">
                      <button
                        type="button"
                        disabled={mediaPipeFitting}
                        onClick={() => onAutoFitHeadCapsuleMediaPipe()}
                        className="flex w-full min-h-[38px] items-center justify-center gap-1.5 rounded-lg border border-emerald-300/45 bg-gradient-to-r from-emerald-500/25 to-cyan-500/20 px-3 py-1.5 text-[11px] font-bold text-emerald-100 hover:from-emerald-500/35 hover:to-cyan-500/30 disabled:cursor-wait disabled:opacity-65 cursor-pointer transition-colors"
                      >
                        {mediaPipeFitting ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin shrink-0" />
                        ) : (
                          <Sparkles className="h-3.5 w-3.5 shrink-0 text-emerald-300" />
                        )}
                        <span>
                          {mediaPipeFitting
                            ? mediaPipeStatus || 'MediaPipe 正在检测 3D 网格...'
                            : 'MediaPipe 一键生成 3D 人脸网格（最逼真）'}
                        </span>
                      </button>
                      {!mediaPipeFitting && mediaPipeStatus && (
                        <p className="text-[10px] leading-snug text-cyan-200/90">
                          {mediaPipeStatus}
                        </p>
                      )}
                    </div>
                  )}

                  {hsEnabled && hs?.meshData && onToggleEditingHeadMask && (
                    editingHeadMask ? (
                      <button
                        type="button"
                        onClick={() => onToggleEditingHeadMask(false)}
                        aria-pressed={true}
                        className="flex w-full min-h-[36px] items-center justify-center gap-1.5 rounded-lg border border-emerald-300 bg-emerald-400 px-3 py-1.5 text-[11px] font-bold text-slate-950 shadow-sm cursor-pointer transition-colors"
                      >
                        <Check className="h-3.5 w-3.5 shrink-0" />
                        <span>正在微调 3D 网格覆盖（点此完成）</span>
                      </button>
                    ) : (
                      <div className="grid grid-cols-2 gap-1.5">
                        <button
                          type="button"
                          onClick={() => onToggleEditingHeadMask(true, 'brush')}
                          className="flex min-h-[36px] items-center justify-center gap-1.5 rounded-lg border border-emerald-400/45 bg-emerald-500/15 px-2.5 py-1.5 text-[11px] font-semibold text-emerald-100 hover:bg-emerald-500/25 cursor-pointer transition-colors"
                        >
                          <Paintbrush className="h-3.5 w-3.5 shrink-0 text-emerald-300" />
                          <span>
                            补涂遗漏
                            {(hs.meshData.manualMaskEdited ||
                              (hs.meshData.autoHairMaskDataUrl &&
                                hs.meshData.hairMaskDataUrl &&
                                hs.meshData.autoHairMaskDataUrl !== hs.meshData.hairMaskDataUrl))
                              ? ' · 已调'
                              : ''}
                          </span>
                        </button>
                        <button
                          type="button"
                          onClick={() => onToggleEditingHeadMask(true, 'eraser')}
                          className="flex min-h-[36px] items-center justify-center gap-1.5 rounded-lg border border-rose-400/45 bg-rose-500/15 px-2.5 py-1.5 text-[11px] font-semibold text-rose-100 hover:bg-rose-500/25 cursor-pointer transition-colors"
                        >
                          <Eraser className="h-3.5 w-3.5 shrink-0 text-rose-300" />
                          <span>擦除多余覆盖</span>
                        </button>
                      </div>
                    )
                  )}

                  {hsEnabled && (onAutoDetectNeckMediaPipe || onToggleEditingNeckRegionMask) && (
                    editingNeckRegionMask && onToggleEditingNeckRegionMask ? (
                      <button
                        type="button"
                        onClick={() => onToggleEditingNeckRegionMask(false)}
                        aria-pressed={true}
                        className="flex w-full min-h-[36px] items-center justify-center gap-1.5 rounded-lg border border-teal-300 bg-teal-400 px-3 py-1.5 text-[11px] font-bold text-slate-950 shadow-sm cursor-pointer transition-colors"
                      >
                        <Check className="h-3.5 w-3.5 shrink-0" />
                        <span>正在涂抹颈部区域（点此完成）</span>
                      </button>
                    ) : (
                      <div className={onAutoDetectNeckMediaPipe && onToggleEditingNeckRegionMask ? 'grid grid-cols-2 gap-1.5' : ''}>
                        {onAutoDetectNeckMediaPipe && (
                          <button
                            type="button"
                            disabled={mediaPipeNeckFitting}
                            onClick={() => {
                              void onAutoDetectNeckMediaPipe();
                            }}
                            className="flex w-full min-h-[36px] items-center justify-center gap-1 rounded-lg border border-teal-400/45 bg-teal-500/15 px-2 py-1.5 text-[11px] font-semibold text-teal-100 hover:bg-teal-500/25 disabled:cursor-wait disabled:opacity-65 cursor-pointer transition-colors"
                          >
                            {mediaPipeNeckFitting ? (
                              <Loader2 className="h-3.5 w-3.5 animate-spin shrink-0" />
                            ) : (
                              <Sparkles className="h-3.5 w-3.5 shrink-0 text-teal-300" />
                            )}
                            <span>
                              {mediaPipeNeckFitting ? '识别中...' : '识别颈部'}
                              {landmarks.neckRegionMaskDataUrl ? ' · 已识' : ''}
                            </span>
                          </button>
                        )}
                        {onToggleEditingNeckRegionMask && (
                          <button
                            type="button"
                            onClick={() => onToggleEditingNeckRegionMask(true, 'brush')}
                            className="flex w-full min-h-[36px] items-center justify-center gap-1 rounded-lg border border-cyan-400/45 bg-cyan-500/15 px-2 py-1.5 text-[11px] font-semibold text-cyan-100 hover:bg-cyan-500/25 cursor-pointer transition-colors"
                          >
                            <Sparkles className="h-3.5 w-3.5 shrink-0 text-cyan-300" />
                            <span>
                              {landmarks.neckRegionMaskDataUrl ? '精修颈部' : '涂抹颈部'}
                            </span>
                          </button>
                        )}
                      </div>
                    )
                  )}

                  {hsEnabled && onToggleEditingChinProtectMask && (
                    editingChinProtectMask ? (
                      <button
                        type="button"
                        onClick={() => onToggleEditingChinProtectMask(false)}
                        aria-pressed={true}
                        className="flex w-full min-h-[36px] items-center justify-center gap-1.5 rounded-lg border border-amber-300 bg-amber-400 px-3 py-1.5 text-[11px] font-bold text-slate-950 shadow-sm cursor-pointer transition-colors"
                      >
                        <Check className="h-3.5 w-3.5 shrink-0" />
                        <span>正在涂抹下巴保护区（点此完成）</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => onToggleEditingChinProtectMask(true, 'brush')}
                        className="flex w-full min-h-[36px] items-center justify-center gap-1.5 rounded-lg border border-amber-400/45 bg-amber-500/15 px-2.5 py-1.5 text-[11px] font-semibold text-amber-100 hover:bg-amber-500/25 cursor-pointer transition-colors"
                      >
                        <Shield className="h-3.5 w-3.5 shrink-0 text-amber-300" />
                        <span>
                          涂抹下巴防扭曲保护区
                          {getThroatConfig(landmarks).chinProtectMaskDataUrl ? ' · 已定义' : ''}
                        </span>
                      </button>
                    )
                  )}

                  {hsEnabled && mediaPipeNeckStatus && (
                    <p className="text-[10px] leading-snug text-teal-200/90">
                      {mediaPipeNeckStatus}
                    </p>
                  )}

                  {hsEnabled && onEstimateDepthAnything && (() => {
                    const hasDepthMap = Boolean(landmarks.depthMapDataUrl);
                    const depthEnabled = hasDepthMap && landmarks.depthMapEnabled !== false;
                    const depthStrengthVal =
                      typeof landmarks.depthMapStrength === 'number' && Number.isFinite(landmarks.depthMapStrength)
                        ? Math.max(0, Math.min(1.8, landmarks.depthMapStrength))
                        : 1.0;
                    return (
                      <div className="space-y-1.5 rounded-lg border border-indigo-400/35 bg-indigo-950/25 p-2">
                        <div className="flex flex-wrap items-center justify-between gap-1.5">
                          <span className="text-[10.5px] font-bold text-indigo-200">
                            Depth Anything V2 深度增强
                            {hasDepthMap ? (depthEnabled ? ' · 已启用' : ' · 已暂停') : ''}
                          </span>
                          {hasDepthMap && onLandmarksChange && (
                            <div className="flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() =>
                                  onLandmarksChange({
                                    ...landmarks,
                                    depthMapEnabled: !depthEnabled,
                                  })
                                }
                                aria-pressed={depthEnabled}
                                className={`min-h-[28px] rounded px-2 py-0.5 text-[10px] font-semibold cursor-pointer transition-colors ${
                                  depthEnabled
                                    ? 'bg-indigo-400 text-slate-950 font-bold'
                                    : 'bg-white/10 text-slate-300 hover:bg-white/20'
                                }`}
                              >
                                {depthEnabled ? '暂停' : '启用'}
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  const next = { ...landmarks };
                                  delete next.depthMapDataUrl;
                                  delete next.depthMapEnabled;
                                  onLandmarksChange(next);
                                }}
                                className="min-h-[28px] rounded bg-white/10 px-2 py-0.5 text-[10px] text-rose-200 hover:bg-rose-500/20 cursor-pointer transition-colors"
                              >
                                清除
                              </button>
                            </div>
                          )}
                        </div>
                        <button
                          type="button"
                          disabled={depthAnythingRunning}
                          onClick={() => {
                            void onEstimateDepthAnything();
                          }}
                          className="flex w-full min-h-[36px] items-center justify-center gap-1.5 rounded-lg border border-indigo-300/45 bg-gradient-to-r from-indigo-500/25 to-violet-500/20 px-2.5 py-1.5 text-[11px] font-semibold text-indigo-100 hover:from-indigo-500/35 hover:to-violet-500/30 disabled:cursor-wait disabled:opacity-65 cursor-pointer transition-colors"
                        >
                          {depthAnythingRunning ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin shrink-0" />
                          ) : (
                            <Sparkles className="h-3.5 w-3.5 shrink-0 text-indigo-300" />
                          )}
                          <span>
                            {depthAnythingRunning
                              ? depthAnythingStatus || '正在本地生成深度图...'
                              : hasDepthMap
                                ? '重新生成深度图（WebGPU / WASM）'
                                : '一键生成真实深度图（本地推理）'}
                          </span>
                        </button>
                        {!depthAnythingRunning && depthAnythingStatus && (
                          <p className="text-[10px] leading-snug text-indigo-200/90">
                            {depthAnythingStatus}
                          </p>
                        )}
                        {onLandmarksChange && hsShape === 'facemesh' && (
                          <SideViewsPanel landmarks={landmarks} onChange={onLandmarksChange} />
                        )}
                        {hasDepthMap && onLandmarksChange && (
                          <div className={depthEnabled ? 'pt-0.5' : 'pt-0.5 opacity-50 pointer-events-none'}>
                            <SliderRow
                              label="深度视差强度"
                              value={depthStrengthVal}
                              min={0}
                              max={1.8}
                              step={0.05}
                              onChange={(v) =>
                                onLandmarksChange({
                                  ...landmarks,
                                  depthMapStrength: v,
                                })
                              }
                              toDisplay={(v) => Math.round(v * 100)}
                              fromDisplay={(n) => n / 100}
                              unit="%"
                              valueCls="text-indigo-200"
                              sliderCls="accent-indigo-400"
                            />
                          </div>
                        )}
                      </div>
                    );
                  })()}

                  {onToggleEditingHairRegionMask && (
                    editingHairRegionMask ? (
                      <button
                        type="button"
                        onClick={() => onToggleEditingHairRegionMask(false)}
                        aria-pressed={true}
                        className="flex w-full min-h-[36px] items-center justify-center gap-1.5 rounded-lg border border-pink-300 bg-pink-500 px-3 py-1.5 text-[11px] font-bold text-white shadow-sm cursor-pointer transition-colors"
                      >
                        <Check className="h-3.5 w-3.5 shrink-0" />
                        <span>正在涂抹头发区域（点此完成）</span>
                      </button>
                    ) : (
                      <div className={onAutoDetectHairMediaPipe ? 'grid grid-cols-2 gap-1.5' : ''}>
                        {onAutoDetectHairMediaPipe && (
                          <button
                            type="button"
                            disabled={mediaPipeHairFitting}
                            onClick={() => {
                              void onAutoDetectHairMediaPipe();
                            }}
                            className="flex w-full min-h-[36px] items-center justify-center gap-1 rounded-lg border border-emerald-400/45 bg-emerald-500/15 px-2 py-1.5 text-[11px] font-semibold text-emerald-100 hover:bg-emerald-500/25 disabled:cursor-wait disabled:opacity-65 cursor-pointer transition-colors"
                          >
                            {mediaPipeHairFitting ? (
                              <Loader2 className="h-3.5 w-3.5 animate-spin shrink-0" />
                            ) : (
                              <Sparkles className="h-3.5 w-3.5 shrink-0 text-emerald-300" />
                            )}
                            <span>{mediaPipeHairFitting ? '识别中...' : '识别头发'}</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => onToggleEditingHairRegionMask(true, 'brush')}
                          className="flex w-full min-h-[36px] items-center justify-center gap-1 rounded-lg border border-pink-400/45 bg-pink-500/15 px-2 py-1.5 text-[11px] font-semibold text-pink-100 hover:bg-pink-500/25 cursor-pointer transition-colors"
                        >
                          <Wind className="h-3.5 w-3.5 shrink-0 text-pink-300" />
                          <span>
                            {onAutoDetectHairMediaPipe ? '补涂头发' : '涂抹头发区域'}
                            {landmarks.hairRegionMaskDataUrl ? ' · 已定义' : ''}
                          </span>
                        </button>
                      </div>
                    )
                  )}

                  <p className="text-[10px] leading-relaxed text-slate-300/90">
                    拖动画面上的「头顶 / 下巴 / 左缘 / 右缘 / 中心」覆盖完整头部、耳朵与头发；绿色「旋转中心」靶心即抬头低头与左右转头的 3D 轴心（建议放在耳根/下颌角附近）。
                  </p>

                  {hsEnabled && hs && (() => {
                    const fallbackPivot = computeAnatomicalPivotFromLandmarks(landmarks);
                    const curPivotX = typeof hs.pivotX === 'number' ? hs.pivotX : fallbackPivot.x;
                    const curPivotY = typeof hs.pivotY === 'number' ? hs.pivotY : fallbackPivot.y;
                    return (
                      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-emerald-400/25 bg-emerald-950/25 px-2.5 py-1.5">
                        <span className="font-mono text-[10px] text-emerald-200">
                          旋转中心: X {Math.round(curPivotX)} · Y {Math.round(curPivotY)}
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            const p = computeAnatomicalPivotFromLandmarks(landmarks);
                            onUpdateHeadSphere({ ...hs, pivotX: p.x, pivotY: p.y });
                          }}
                          className="min-h-[28px] rounded bg-emerald-500/20 px-2 py-0.5 text-[10px] font-semibold text-emerald-200 hover:bg-emerald-500/35 cursor-pointer"
                        >
                          对齐耳根/颅底轴心
                        </button>
                      </div>
                    );
                  })()}

                  {hsEnabled && hs && (
                    <div className="space-y-2 border-t border-white/10 pt-2">
                      <div className="flex flex-wrap items-center justify-between gap-1.5">
                        <div className="flex flex-wrap items-center gap-1">
                          <span className="text-[10.5px] text-slate-300">模式：</span>
                          <button
                            type="button"
                            onClick={() =>
                              onUpdateHeadSphere({
                                ...hs,
                                shape: 'facemesh',
                                meshDepthScale: hs.meshDepthScale ?? DEFAULT_FACEMESH_DEPTH,
                                hairSway: hs.hairSway ?? DEFAULT_HAIR_SWAY,
                              })
                            }
                            aria-pressed={hsShape === 'facemesh'}
                            className={`min-h-[30px] rounded px-2 py-0.5 text-[10.5px] cursor-pointer ${
                              hsShape === 'facemesh'
                                ? 'bg-emerald-400 text-slate-950 font-bold'
                                : 'bg-white/10 text-slate-200 hover:bg-white/20'
                            }`}
                          >
                            3D 人脸网格
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              onUpdateHeadSphere({
                                ...hs,
                                shape: 'capsule',
                                capsuleStraight: hs.capsuleStraight ?? DEFAULT_CAPSULE_STRAIGHT,
                              })
                            }
                            aria-pressed={hsShape === 'capsule'}
                            className={`min-h-[30px] rounded px-2 py-0.5 text-[10.5px] cursor-pointer ${
                              hsShape === 'capsule'
                                ? 'bg-cyan-400 text-slate-950 font-bold'
                                : 'bg-white/10 text-slate-200 hover:bg-white/20'
                            }`}
                          >
                            刚性胶囊
                          </button>
                          <button
                            type="button"
                            onClick={() => onUpdateHeadSphere({ ...hs, shape: 'sphere' })}
                            aria-pressed={hsShape === 'sphere'}
                            className={`min-h-[30px] rounded px-2 py-0.5 text-[10.5px] cursor-pointer ${
                              hsShape === 'sphere'
                                ? 'bg-violet-400 text-slate-950 font-bold'
                                : 'bg-white/10 text-slate-200 hover:bg-white/20'
                            }`}
                          >
                            椭球体
                          </button>
                        </div>
                        {hsShape !== 'facemesh' && (
                          <div className="flex flex-wrap items-center gap-1">
                            <span className="text-[10.5px] text-slate-300">裁剪：</span>
                            <button
                              type="button"
                              onClick={() => onUpdateHeadSphere({ ...hs, maskMode: 'sphere' })}
                              aria-pressed={hsMode === 'sphere'}
                              className={`min-h-[30px] rounded px-2 py-0.5 text-[10.5px] cursor-pointer ${
                                hsMode === 'sphere'
                                  ? 'bg-cyan-400 text-slate-950 font-bold'
                                  : 'bg-white/10 text-slate-200 hover:bg-white/20'
                              }`}
                            >
                              整壳覆盖
                            </button>
                            <button
                              type="button"
                              onClick={() => onUpdateHeadSphere({ ...hs, maskMode: 'contour' })}
                              aria-pressed={hsMode === 'contour'}
                              className={`min-h-[30px] rounded px-2 py-0.5 text-[10.5px] cursor-pointer ${
                                hsMode === 'contour'
                                  ? 'bg-violet-400 text-slate-950 font-bold'
                                  : 'bg-white/10 text-slate-200 hover:bg-white/20'
                              }`}
                            >
                              仅轮廓内
                            </button>
                          </div>
                        )}
                      </div>
                      {hsShape === 'facemesh' && !hasMeshData && (
                        <p className="rounded bg-amber-500/15 px-2 py-1.5 text-[10px] text-amber-200">
                          还没有 468 点网格数据，请先点上方「MediaPipe 一键生成 3D 人脸网格」（未生成前暂由胶囊兜底）。
                        </p>
                      )}
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        {hsShape === 'facemesh' && (
                          <>
                            <SliderRow
                              label="面部立体起伏"
                              value={hsMeshDepth}
                              min={0.3}
                              max={1.8}
                              step={0.05}
                              onChange={(v) => onUpdateHeadSphere({ ...hs, meshDepthScale: v })}
                              toDisplay={(v) => Math.round(v * 100)}
                              fromDisplay={(n) => n / 100}
                              unit="%"
                              valueCls="text-emerald-300"
                              sliderCls="accent-emerald-400"
                            />
                            <SliderRow
                              label="头发随动阻尼"
                              value={hsHairSway}
                              min={0}
                              max={1.5}
                              step={0.05}
                              onChange={(v) => onUpdateHeadSphere({ ...hs, hairSway: v })}
                              toDisplay={(v) => Math.round(v * 100)}
                              fromDisplay={(n) => n / 100}
                              unit="%"
                              valueCls="text-emerald-300"
                              sliderCls="accent-emerald-400"
                            />
                          </>
                        )}
                        {hsShape === 'capsule' && (
                          <SliderRow
                            label="胶囊直段"
                            value={hsStraight}
                            min={0}
                            max={0.6}
                            step={0.02}
                            onChange={(v) => onUpdateHeadSphere({ ...hs, capsuleStraight: v })}
                            toDisplay={(v) => Math.round(v * 100)}
                            fromDisplay={(n) => n / 100}
                            unit="%"
                            valueCls="text-cyan-300"
                            sliderCls="accent-cyan-400"
                          />
                        )}
                        <SliderRow
                          label="头轴倾角"
                          value={hsTilt}
                          min={-30}
                          max={30}
                          step={0.5}
                          onChange={(v) => onUpdateHeadSphere({ ...hs, headTiltDeg: v })}
                          unit="°"
                          valueCls="text-cyan-300"
                          sliderCls="accent-cyan-400"
                        />
                        {hsShape === 'facemesh' && (
                          <SliderRow
                            label="下巴下方延伸"
                            value={hs?.chinDrop ?? 0}
                            min={0}
                            max={10}
                            step={0.5}
                            onChange={(v) => onUpdateHeadSphere({ ...hs, chinDrop: v })}
                            unit="%"
                            valueCls="text-violet-300"
                            sliderCls="accent-violet-400"
                          />
                        )}
                        {hsShape !== 'facemesh' && (
                          <SliderRow
                            label="3D 深度"
                            value={hsDepth}
                            min={0.4}
                            max={1.4}
                            step={0.02}
                            onChange={(v) => onUpdateHeadSphere({ ...hs, depthScale: v })}
                            valueCls="text-violet-300"
                            sliderCls="accent-violet-400"
                          />
                        )}
                        <SliderRow
                          label="边缘羽化"
                          value={hsFeather}
                          min={0}
                          max={16}
                          step={1}
                          onChange={(v) => onUpdateHeadSphere({ ...hs, featherPx: v })}
                          unit="px"
                          valueCls="text-violet-300"
                          sliderCls="accent-violet-400"
                        />
                      </div>
                    </div>
                  )}
                </div>
            )}
          </CollapsibleSection>
          );
        })()}
    </>
  );
};
