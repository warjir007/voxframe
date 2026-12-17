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

/** 嘴巴 Mouth/lips region controls.
 *  Owns only this region's controls; state is lifted via AnchorEditorRegionProps. */
export const MouthRegion: React.FC<AnchorEditorRegionProps> = (props) => {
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
        {(anchorOrganTab === 'mouth' || anchorOrganTab === 'all') && (
          <div className="space-y-2.5">
            <div className="rounded-xl border border-emerald-500/25 bg-slate-950/55 p-2.5 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-[11px] font-bold text-emerald-300">嘴巴形态与整体调节</span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={onToggleSyncJawWithMouth}
                    className={`min-h-[32px] rounded-lg px-2 py-1 text-[11px] font-semibold whitespace-nowrap shrink-0 cursor-pointer ${
                      syncJawWithMouth ? 'bg-violet-500 text-white' : 'bg-white/10 text-slate-300'
                    }`}
                  >
                    +下巴联动 {syncJawWithMouth ? '开' : '关'}
                  </button>
                  <button
                    type="button"
                    onClick={onFocusMouthZoom}
                    className="min-h-[32px] rounded-lg bg-white/10 px-2 py-1 text-[11px] text-slate-200 hover:bg-white/20 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    对焦嘴部
                  </button>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[10.5px] text-slate-400">缩放:</span>
                {[
                  { label: '-10%', factor: 0.9 },
                  { label: '-5%', factor: 0.95 },
                  { label: '+5%', factor: 1.05 },
                  { label: '+10%', factor: 1.1 },
                ].map((s) => (
                  <button
                    key={s.label}
                    type="button"
                    onClick={() => onScaleMouth(s.factor)}
                    className="min-h-[34px] rounded-lg bg-emerald-500/20 px-2.5 py-1 font-mono text-[11px] font-semibold text-emerald-200 hover:bg-emerald-500/40 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    {s.label}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => onRotateSelected(-nudgeStep)}
                  className="min-h-[34px] inline-flex items-center gap-1 rounded-lg bg-white/10 px-2.5 py-1 font-mono text-[11px] hover:bg-white/20 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <RotateCcw className="h-3 w-3" />-{nudgeStep}°
                </button>
                <button
                  type="button"
                  onClick={() => onRotateSelected(nudgeStep)}
                  className="min-h-[34px] inline-flex items-center gap-1 rounded-lg bg-white/10 px-2.5 py-1 font-mono text-[11px] hover:bg-white/20 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <RotateCw className="h-3 w-3" />+{nudgeStep}°
                </button>
              </div>

              {/* 嘴唇外沿线锚点 (Outer Lip Border Contours) */}
              {(() => {
                const coincidentSummary = getCoincidentLipPairsSummary(fullLm);
                const coincidentCount = coincidentSummary.coincidentUpperKeys.size;
                const upperExtraCount = landmarks.upperLipExtra?.length ?? 0;
                const lowerExtraCount = landmarks.lowerLipExtra?.length ?? 0;
                const extraCount = upperExtraCount + lowerExtraCount;
                const lipCount = BASE_LIP_CONTOUR_ANCHORS + extraCount;
                const canAddLip = lipCount < MAX_LIP_CONTOUR_ANCHORS;
                const canRemoveLip = extraCount > 0;

                return (
                  <div className="rounded-xl border border-teal-500/30 bg-teal-950/20 p-2.5 space-y-2">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-1.5">
                        <span className="text-xs font-bold text-teal-300">
                          嘴唇外沿线锚点
                        </span>
                        <span className="rounded bg-teal-500/20 px-1.5 py-0.5 text-[10px] font-mono text-teal-300">
                          {lipCount}/{MAX_LIP_CONTOUR_ANCHORS} 点
                        </span>
                        {extraCount > 0 && (
                          <span className="text-[10px] text-slate-400">
                            (上+{upperExtraCount} / 下+{lowerExtraCount})
                          </span>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={onToggleDetailedLipAnchors}
                        className={`rounded px-2 py-0.5 text-[10px] font-semibold transition-colors cursor-pointer ${
                          showDetailedLipAnchors
                            ? 'bg-teal-500 text-white'
                            : 'bg-white/10 text-slate-300 hover:bg-white/20'
                        }`}
                      >
                        {showDetailedLipAnchors ? '精细外沿已开' : '显示精细外沿'}
                      </button>
                    </div>

                    <div className="text-[11px] text-slate-300 leading-snug">
                      外沿线决定说话时嘴唇唇峰、唇红缘与唇瓣张合轮廓。点击按钮或开启“沿线加点”可在唇弓上高精度插入控制锚点。
                    </div>

                    {/* Action buttons */}
                    <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                      <button
                        type="button"
                        onClick={onAddLipAnchorPair}
                        disabled={!canAddLip}
                        className="min-h-[32px] rounded-lg bg-teal-500/25 hover:bg-teal-500/40 border border-teal-500/40 px-2.5 py-1 text-[11px] font-semibold text-teal-200 disabled:opacity-40 whitespace-nowrap shrink-0 cursor-pointer transition-colors"
                        title="成对添加上唇与下唇对应外沿锚点"
                      >
                        +添加外沿点对
                      </button>

                      {onAddSingleLipAnchor && (
                        <>
                          <button
                            type="button"
                            onClick={() => onAddSingleLipAnchor('upper')}
                            disabled={!canAddLip}
                            className="min-h-[32px] rounded-lg bg-cyan-500/20 hover:bg-cyan-500/35 border border-cyan-500/30 px-2.5 py-1 text-[11px] font-semibold text-cyan-200 disabled:opacity-40 whitespace-nowrap shrink-0 cursor-pointer transition-colors"
                            title="仅在上唇外沿线（丘比特弓/唇峰）增加1个锚点"
                          >
                            +上唇外沿
                          </button>
                          <button
                            type="button"
                            onClick={() => onAddSingleLipAnchor('lower')}
                            disabled={!canAddLip}
                            className="min-h-[32px] rounded-lg bg-pink-500/20 hover:bg-pink-500/35 border border-pink-500/30 px-2.5 py-1 text-[11px] font-semibold text-pink-200 disabled:opacity-40 whitespace-nowrap shrink-0 cursor-pointer transition-colors"
                            title="仅在下唇外沿线下缘弧度增加1个锚点"
                          >
                            +下唇外沿
                          </button>
                        </>
                      )}

                      {onAddPresetOuterLipAnchors && canAddLip && (
                        <>
                          <button
                            type="button"
                            onClick={() => onAddPresetOuterLipAnchors(2)}
                            disabled={lipCount + 2 > MAX_LIP_CONTOUR_ANCHORS}
                            className="min-h-[32px] rounded-lg bg-white/10 hover:bg-white/15 px-2 py-1 text-[10px] font-medium text-slate-300 disabled:opacity-40 whitespace-nowrap shrink-0 cursor-pointer"
                            title="快速预设：增加2个外沿点（丘比特弓左右峰）"
                          >
                            +2点预设
                          </button>
                          <button
                            type="button"
                            onClick={() => onAddPresetOuterLipAnchors(4)}
                            disabled={lipCount + 4 > MAX_LIP_CONTOUR_ANCHORS}
                            className="min-h-[32px] rounded-lg bg-white/10 hover:bg-white/15 px-2 py-1 text-[10px] font-medium text-slate-300 disabled:opacity-40 whitespace-nowrap shrink-0 cursor-pointer"
                            title="快速预设：增加4个外沿点（高精细唇形）"
                          >
                            +4点精细
                          </button>
                        </>
                      )}

                      <button
                        type="button"
                        onClick={onToggleInsertLipPointMode}
                        disabled={!canAddLip}
                        className={`min-h-[32px] rounded-lg px-2.5 py-1 text-[11px] font-semibold whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-40 transition-colors ${
                          insertLipPointMode
                            ? 'bg-sky-500 text-white shadow-sm ring-1 ring-sky-300'
                            : 'bg-white/10 text-sky-200 hover:bg-sky-500/20'
                        }`}
                        title="开启后在画布唇线任意位置点击即可精准插入外沿锚点"
                      >
                        {insertLipPointMode ? '点击外沿线插入中...' : '沿外沿线点击加点'}
                      </button>

                      <button
                        type="button"
                        onClick={onRemoveLipAnchorPair}
                        disabled={!canRemoveLip}
                        className="min-h-[32px] rounded-lg bg-white/10 hover:bg-white/15 px-2.5 py-1 text-[11px] font-semibold text-slate-200 disabled:opacity-40 whitespace-nowrap shrink-0 cursor-pointer"
                        title="删除最近添加的一个外沿锚点"
                      >
                        -减外沿点
                      </button>

                      {onResetOuterLipContour && canRemoveLip && (
                        <button
                          type="button"
                          onClick={onResetOuterLipContour}
                          className="min-h-[32px] rounded-lg bg-red-500/15 hover:bg-red-500/25 border border-red-500/25 px-2 py-1 text-[10px] font-medium text-red-300 whitespace-nowrap shrink-0 cursor-pointer transition-colors"
                          title="清空所有后加的额外外沿点，恢复基础唇形"
                        >
                          重置外沿
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={onAlignLipSingleLine}
                        className={`min-h-[32px] rounded-lg px-2 py-1 text-[10px] font-medium whitespace-nowrap shrink-0 cursor-pointer ${
                          coincidentCount > 0
                            ? 'bg-amber-400 text-slate-950 font-bold'
                            : 'bg-white/10 text-amber-200 hover:bg-amber-500/20'
                        }`}
                        title="闭口状态时上下唇线完全重合为单线"
                      >
                        一键闭口重合
                      </button>

                      {coincidentCount > 0 && (
                        <button
                          type="button"
                          onClick={onSeparateCoincidentLips}
                          className="min-h-[32px] rounded-lg bg-pink-500/20 hover:bg-pink-500/30 px-2 py-1 text-[10px] font-medium text-pink-200 whitespace-nowrap shrink-0 cursor-pointer"
                        >
                          微分离
                        </button>
                      )}
                    </div>
                  </div>
                );
              })()}

              <div className="flex flex-wrap items-center gap-1.5 border-t border-white/10 pt-2">
                <button
                  type="button"
                  onClick={onToggleMouthPerspective}
                  className={`min-h-[36px] rounded-lg px-2.5 py-1 text-[11px] font-semibold whitespace-nowrap shrink-0 cursor-pointer ${
                    landmarks.mouthPerspective?.enabled
                      ? 'bg-cyan-400 text-slate-950 font-bold'
                      : 'bg-white/10 text-slate-200'
                  }`}
                >
                  侧颜透视 {landmarks.mouthPerspective?.enabled ? '开' : '关'}
                </button>
                <button
                  type="button"
                  onClick={onToggleVisemeTuneInEditor}
                  className={`min-h-[36px] rounded-lg px-2.5 py-1 text-[11px] font-semibold whitespace-nowrap shrink-0 cursor-pointer ${
                    showVisemeTuneInEditor
                      ? 'bg-indigo-500 text-white font-bold'
                      : 'bg-white/10 text-indigo-200'
                  }`}
                >
                  音素微调 {showVisemeTuneInEditor ? '开' : '关'}
                </button>
              </div>
            </div>

            {props.dentalConfig && props.onUpdateDentalConfig && (() => {
              const tc = clampTongueShapeConfig(
                props.dentalConfig.tongueConfig,
                props.dentalConfig.tongueStyle || 'anatomical'
              );
              const updateRestHeight = (nextHeight: number) => {
                const clamped = Math.max(-0.65, Math.min(0.65, nextHeight));
                props.onUpdateDentalConfig!((prev) => ({
                  ...prev,
                  tongueConfig: {
                    ...clampTongueShapeConfig(prev.tongueConfig, prev.tongueStyle || 'anatomical'),
                    restHeight: clamped,
                  },
                }));
              };
              return (
                <div className="rounded-xl border border-rose-500/35 bg-rose-950/30 p-2.5 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-1.5">
                    <span className="font-bold text-rose-200">
                      舌位单独控制 ({tc.restHeight >= 0 ? '+' : ''}
                      {Math.round(tc.restHeight * 100)}%)
                    </span>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          const nextActive = !oralDebugActive;
                          onSetOralDebugActive(nextActive);
                          if (nextActive) {
                            onSetOralDebugAutoCycle(false);
                            const openPreset = ORAL_VISEME_PRESETS.find((p) => p.id === 'aa');
                            if (openPreset) onSetOralDebugParams({ ...openPreset.pose });
                          }
                        }}
                        className={`min-h-[30px] rounded-lg px-2 py-0.5 text-[10.5px] font-semibold cursor-pointer ${
                          oralDebugActive
                            ? 'bg-emerald-400 text-slate-950 font-bold'
                            : 'bg-white/10 text-emerald-200'
                        }`}
                      >
                        {oralDebugActive ? '张口预览中' : '张口预览'}
                      </button>
                      <button
                        type="button"
                        onClick={() => updateRestHeight(0)}
                        className="min-h-[30px] rounded-lg bg-white/10 px-2 py-0.5 text-[10.5px] text-slate-300 cursor-pointer"
                      >
                        归零
                      </button>
                    </div>
                  </div>
                  <label className="flex flex-col gap-0.5">
                    <span className="flex justify-between text-[10px] text-slate-300">
                      <span>舌位高低 (Tongue Height，仅控制舌头图层，不影响上下牙位置)</span>
                      <span className="font-mono text-rose-300">
                        {tc.restHeight >= 0 ? '+' : ''}
                        {Math.round(tc.restHeight * 100)}%
                      </span>
                    </span>
                    <input
                      type="range"
                      min={-0.65}
                      max={0.65}
                      step={0.02}
                      value={tc.restHeight}
                      onChange={(e) => updateRestHeight(Number(e.target.value))}
                      className="accent-rose-400 h-1.5 cursor-pointer"
                    />
                  </label>
                </div>
              );
            })()}

            {landmarks.mouthPerspective?.enabled && (() => {
              const persp = getMouthPerspectiveConfig(landmarks);
              return (
                <div className="rounded-xl border border-cyan-500/35 bg-cyan-950/35 p-2.5 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-bold text-cyan-300">
                      侧颜透视 ({persp.yawDeg > 0 ? `+${persp.yawDeg}` : persp.yawDeg}°)
                    </span>
                    <button
                      type="button"
                      onClick={onAutoEstimateMouthPerspective}
                      className="min-h-[30px] rounded-lg bg-cyan-500/25 px-2.5 py-1 text-[10.5px] font-semibold text-cyan-200 whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      自动测算角度
                    </button>
                  </div>
                  <div className="flex flex-wrap gap-1">
                    {[
                      { label: '-90°', yaw: -90 },
                      { label: '-45°', yaw: -45 },
                      { label: '0°', yaw: 0 },
                      { label: '+45°', yaw: 45 },
                      { label: '+90°', yaw: 90 },
                    ].map((preset) => (
                      <button
                        key={preset.yaw}
                        type="button"
                        onClick={() => onUpdateMouthPerspective({ enabled: true, yawDeg: preset.yaw })}
                        className={`min-h-[30px] rounded px-2 py-0.5 font-mono text-[10.5px] cursor-pointer ${
                          Math.round(persp.yawDeg) === preset.yaw
                            ? 'bg-cyan-400 text-slate-950 font-bold'
                            : 'bg-white/10 text-slate-200'
                        }`}
                      >
                        {preset.label}
                      </button>
                    ))}
                  </div>
                  <div className="grid grid-cols-2 gap-2.5">
                    <label className="flex flex-col gap-0.5">
                      <span className="flex justify-between text-[10px] text-slate-300">
                        <span>偏航 Yaw</span>
                        <span className="font-mono text-cyan-300">{persp.yawDeg}°</span>
                      </span>
                      <input
                        type="range"
                        min={-90}
                        max={90}
                        step={1}
                        value={persp.yawDeg}
                        onChange={(e) =>
                          onUpdateMouthPerspective({ enabled: true, yawDeg: Number(e.target.value) })
                        }
                        className="accent-cyan-400 h-1.5 cursor-pointer"
                      />
                    </label>
                    <label className="flex flex-col gap-0.5">
                      <span className="flex justify-between text-[10px] text-slate-300">
                        <span>俯仰 Pitch</span>
                        <span className="font-mono text-cyan-300">{persp.pitchDeg}°</span>
                      </span>
                      <input
                        type="range"
                        min={-35}
                        max={35}
                        step={1}
                        value={persp.pitchDeg}
                        onChange={(e) =>
                          onUpdateMouthPerspective({ enabled: true, pitchDeg: Number(e.target.value) })
                        }
                        className="accent-cyan-400 h-1.5 cursor-pointer"
                      />
                    </label>
                    <label className="flex flex-col gap-0.5">
                      <span className="flex justify-between text-[10px] text-slate-300">
                        <span>下巴轨迹</span>
                        <span className="font-mono text-cyan-300">{Math.round(persp.jawFollowChin * 100)}%</span>
                      </span>
                      <input
                        type="range"
                        min={0}
                        max={1}
                        step={0.05}
                        value={persp.jawFollowChin}
                        onChange={(e) =>
                          onUpdateMouthPerspective({ enabled: true, jawFollowChin: Number(e.target.value) })
                        }
                        className="accent-cyan-400 h-1.5 cursor-pointer"
                      />
                    </label>
                    <label className="flex flex-col gap-0.5">
                      <span className="flex justify-between text-[10px] text-slate-300">
                        <span>齿舌转角</span>
                        <span className="font-mono text-cyan-300">{Math.round(persp.teethTongueSync * 100)}%</span>
                      </span>
                      <input
                        type="range"
                        min={0}
                        max={1}
                        step={0.05}
                        value={persp.teethTongueSync}
                        onChange={(e) =>
                          onUpdateMouthPerspective({ enabled: true, teethTongueSync: Number(e.target.value) })
                        }
                        className="accent-cyan-400 h-1.5 cursor-pointer"
                      />
                    </label>
                  </div>
                </div>
              );
            })()}

            {showVisemeTuneInEditor && (() => {
              const curVt: VisemeTuningEntry = {
                ...DEFAULT_VISEME_TUNING_ENTRY,
                ...(mouthExpressiveConfig.visemeTuning?.[selectedVisemeInEditor] ?? {}),
              };
              const updateVt = (patch: Partial<VisemeTuningEntry>) => {
                onUpdateMouthExpressiveConfig((prev) => ({
                  ...prev,
                  visemeTuning: {
                    ...(prev.visemeTuning ?? {}),
                    [selectedVisemeInEditor]: {
                      ...DEFAULT_VISEME_TUNING_ENTRY,
                      ...(prev.visemeTuning?.[selectedVisemeInEditor] ?? {}),
                      ...patch,
                    },
                  },
                }));
              };
              const resetVt = () => {
                onUpdateMouthExpressiveConfig((prev) => {
                  const nextMap = { ...(prev.visemeTuning ?? {}) };
                  delete nextMap[selectedVisemeInEditor];
                  return {
                    ...prev,
                    visemeTuning: Object.keys(nextMap).length > 0 ? nextMap : undefined,
                  };
                });
              };
              return (
                <div className="rounded-xl border border-indigo-500/40 bg-indigo-950/40 p-2.5 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-1.5">
                    <span className="font-bold text-indigo-300">音素口型微调</span>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          const nextActive = !oralDebugActive;
                          onSetOralDebugActive(nextActive);
                          if (nextActive) {
                            onSetOralDebugAutoCycle(false);
                            const matched = ORAL_VISEME_PRESETS.find((p) => p.id === selectedVisemeInEditor);
                            if (matched) onSetOralDebugParams({ ...matched.pose });
                          }
                        }}
                        className={`min-h-[30px] rounded-lg px-2 py-0.5 text-[10.5px] font-semibold cursor-pointer ${
                          oralDebugActive ? 'bg-emerald-400 text-slate-950 font-bold' : 'bg-white/10 text-emerald-200'
                        }`}
                      >
                        {oralDebugActive ? '静态预览中' : '静态预览'}
                      </button>
                      <button
                        type="button"
                        onClick={resetVt}
                        className="min-h-[30px] rounded-lg bg-white/10 px-2 py-0.5 text-[10.5px] text-slate-300 cursor-pointer"
                      >
                        重置
                      </button>
                    </div>
                  </div>
                  <div className="flex items-center gap-1 overflow-x-auto no-scrollbar pb-0.5">
                    {VISEME_TUNING_IDS.map((vid) => {
                      const presetMeta = ORAL_VISEME_PRESETS.find((p) => p.id === vid);
                      const ve = mouthExpressiveConfig.visemeTuning?.[vid];
                      const isDirty = Boolean(
                        ve &&
                          (Math.abs(ve.opennessScale - 1) > 0.005 ||
                            Math.abs(ve.widthScale - 1) > 0.005 ||
                            Math.abs(ve.roundnessOffset) > 0.005 ||
                            Math.abs(ve.tongueLiftOffset) > 0.005 ||
                            Math.abs(ve.tongueCurlOffset ?? 0) > 0.005 ||
                            Math.abs(ve.tongueBladeOffset ?? 0) > 0.005 ||
                            Math.abs(ve.tongueProtrusionOffset ?? 0) > 0.005)
                      );
                      return (
                        <button
                          key={vid}
                          type="button"
                          onClick={() => {
                            onSelectVisemeInEditor(vid);
                            if (oralDebugActive && presetMeta) {
                              onSetOralDebugAutoCycle(false);
                              onSetOralDebugParams({ ...presetMeta.pose });
                            }
                          }}
                          className={`min-h-[30px] rounded-lg px-2 py-0.5 text-[10.5px] font-semibold whitespace-nowrap shrink-0 cursor-pointer ${
                            selectedVisemeInEditor === vid
                              ? 'bg-indigo-400 text-slate-950'
                              : isDirty
                                ? 'bg-indigo-500/35 text-indigo-100 ring-1 ring-indigo-400/50'
                                : 'bg-white/10 text-slate-200'
                          }`}
                        >
                          {presetMeta?.label ?? vid.toUpperCase()}
                          {isDirty ? ' *' : ''}
                        </button>
                      );
                    })}
                  </div>
                  <div className="grid grid-cols-2 gap-2.5">
                    <label className="flex flex-col gap-0.5">
                      <span className="flex justify-between text-[10px] text-slate-300">
                        <span>张口幅度</span>
                        <span className="font-mono text-indigo-300">{Math.round(curVt.opennessScale * 100)}%</span>
                      </span>
                      <input
                        type="range"
                        min={0.5}
                        max={1.75}
                        step={0.02}
                        value={curVt.opennessScale}
                        onChange={(e) => updateVt({ opennessScale: Number(e.target.value) })}
                        className="accent-indigo-400 h-1.5 cursor-pointer"
                      />
                    </label>
                    <label className="flex flex-col gap-0.5">
                      <span className="flex justify-between text-[10px] text-slate-300">
                        <span>唇宽展合</span>
                        <span className="font-mono text-indigo-300">{Math.round(curVt.widthScale * 100)}%</span>
                      </span>
                      <input
                        type="range"
                        min={0.55}
                        max={1.65}
                        step={0.02}
                        value={curVt.widthScale}
                        onChange={(e) => updateVt({ widthScale: Number(e.target.value) })}
                        className="accent-indigo-400 h-1.5 cursor-pointer"
                      />
                    </label>
                    <label className="flex flex-col gap-0.5">
                      <span className="flex justify-between text-[10px] text-slate-300">
                        <span>圆拢度</span>
                        <span className="font-mono text-indigo-300">{Math.round(curVt.roundnessOffset * 100)}%</span>
                      </span>
                      <input
                        type="range"
                        min={-0.45}
                        max={0.55}
                        step={0.02}
                        value={curVt.roundnessOffset}
                        onChange={(e) => updateVt({ roundnessOffset: Number(e.target.value) })}
                        className="accent-indigo-400 h-1.5 cursor-pointer"
                      />
                    </label>
                    <label className="flex flex-col gap-0.5">
                      <span className="flex justify-between text-[10px] text-slate-300">
                        <span>舌尖抬升</span>
                        <span className="font-mono text-indigo-300">{curVt.tongueLiftOffset >= 0 ? '+' : ''}{Math.round(curVt.tongueLiftOffset * 100)}%</span>
                      </span>
                      <input
                        type="range"
                        min={-0.6}
                        max={0.75}
                        step={0.02}
                        value={curVt.tongueLiftOffset}
                        onChange={(e) => updateVt({ tongueLiftOffset: Number(e.target.value) })}
                        className="accent-indigo-400 h-1.5 cursor-pointer"
                      />
                    </label>
                    <label className="flex flex-col gap-0.5">
                      <span className="flex justify-between text-[10px] text-slate-300">
                        <span>卷舌曲度</span>
                        <span className="font-mono text-indigo-300">{(curVt.tongueCurlOffset ?? 0) >= 0 ? '+' : ''}{Math.round((curVt.tongueCurlOffset ?? 0) * 100)}%</span>
                      </span>
                      <input
                        type="range"
                        min={-0.6}
                        max={0.75}
                        step={0.02}
                        value={curVt.tongueCurlOffset ?? 0}
                        onChange={(e) => updateVt({ tongueCurlOffset: Number(e.target.value) })}
                        className="accent-indigo-400 h-1.5 cursor-pointer"
                      />
                    </label>
                    <label className="flex flex-col gap-0.5">
                      <span className="flex justify-between text-[10px] text-slate-300">
                        <span>舌面贴腭</span>
                        <span className="font-mono text-indigo-300">{(curVt.tongueBladeOffset ?? 0) >= 0 ? '+' : ''}{Math.round((curVt.tongueBladeOffset ?? 0) * 100)}%</span>
                      </span>
                      <input
                        type="range"
                        min={-0.6}
                        max={0.75}
                        step={0.02}
                        value={curVt.tongueBladeOffset ?? 0}
                        onChange={(e) => updateVt({ tongueBladeOffset: Number(e.target.value) })}
                        className="accent-indigo-400 h-1.5 cursor-pointer"
                      />
                    </label>
                    <label className="flex flex-col gap-0.5 col-span-2">
                      <span className="flex justify-between text-[10px] text-slate-300">
                        <span>吐舌伸出</span>
                        <span className="font-mono text-indigo-300">{(curVt.tongueProtrusionOffset ?? 0) >= 0 ? '+' : ''}{Math.round((curVt.tongueProtrusionOffset ?? 0) * 100)}%</span>
                      </span>
                      <input
                        type="range"
                        min={-0.6}
                        max={0.75}
                        step={0.02}
                        value={curVt.tongueProtrusionOffset ?? 0}
                        onChange={(e) => updateVt({ tongueProtrusionOffset: Number(e.target.value) })}
                        className="accent-indigo-400 h-1.5 cursor-pointer"
                      />
                    </label>
                  </div>
                </div>
              );
            })()}
          </div>
        )}
    </>
  );
};
