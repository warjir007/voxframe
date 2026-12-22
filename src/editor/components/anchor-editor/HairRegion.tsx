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
  cloneLandmarks,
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
import { getHairWindConfig } from '../../../player/lib/renderer/hairRegionMask';
import type { AnchorEditorRegionProps } from './types';
import {
  BODY_JOINT_LABELS,
  SliderRow,
  getAnchorDisplayLabel,
  resolveBodyJointPoint,
  resolveAnySelectedAnchorPoint,
  SCLERA_SWATCHES,
  LID_SWATCHES,
  IRIS_SWATCHES,
} from './shared';

/** 头发 Hair / hairline region controls.
 *  Owns only this region's controls; state is lifted via AnchorEditorRegionProps. */
export const HairRegion: React.FC<AnchorEditorRegionProps> = (props) => {
  const {
    landmarks,
    anchorOrganTab,
    onSelectOrganTab,
    anchorNudgeTarget,
    onChangeNudgeTarget,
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
    editingHairRegionMask = false,
    onToggleEditingHairRegionMask,
    onAutoDetectHairMediaPipe,
    mediaPipeHairFitting = false,
    mediaPipeHairStatus = null,
    onLandmarksChange,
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
        {(anchorOrganTab === 'hair' || anchorOrganTab === 'all') && (
          <div className="space-y-2.5">
            <div className="rounded-xl border border-pink-500/30 bg-slate-950/55 p-2.5 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-bold text-pink-300">
                  头发轮廓与发际线精调 ({fullLm.hairExtra.length}/{MAX_HAIR_EXTRA})
                </span>
                <button
                  type="button"
                  onClick={onResetHairAnchors}
                  className="min-h-[44px] sm:min-h-[38px] rounded-lg bg-white/10 px-2.5 py-1 text-[11px] text-slate-200 hover:bg-white/20 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  重置头发锚点
                </button>
              </div>
              <div className="flex flex-wrap items-center gap-1.5 border-t border-white/10 pt-2">
                <button
                  type="button"
                  onClick={onAddHairAnchor}
                  disabled={fullLm.hairExtra.length >= MAX_HAIR_EXTRA}
                  className="min-h-[44px] sm:min-h-[38px] rounded-lg bg-pink-500/25 px-2.5 py-1 text-[11px] font-semibold text-pink-200 disabled:opacity-40 cursor-pointer"
                >
                  + 加发际边缘点
                </button>
                <button
                  type="button"
                  onClick={onRemoveHairAnchor}
                  disabled={fullLm.hairExtra.length === 0}
                  className="min-h-[44px] sm:min-h-[38px] rounded-lg bg-white/10 px-2.5 py-1 text-[11px] font-semibold text-slate-200 disabled:opacity-40 cursor-pointer"
                >
                  - 减点
                </button>
              </div>
              <div className="border-t border-white/10 pt-2">
                <SliderRow
                  label="头发摆动强度"
                  value={landmarks.hairSwayIntensity ?? 0.45}
                  min={0}
                  max={1.5}
                  step={0.05}
                  onChange={(v) => onUpdateHairSway?.(v)}
                  editable
                  unit="%"
                  toDisplay={(v) => Math.round(v * 100)}
                  fromDisplay={(n) => n / 100}
                  valueCls="text-pink-200"
                  sliderCls="accent-pink-400"
                />
              </div>

              {/* Painted Hair Region & Wind Flutter Simulation */}
              {(() => {
                const windCfg = getHairWindConfig(landmarks);
                const hasHairMask = Boolean(landmarks.hairRegionMaskDataUrl);
                const maskEnabled = landmarks.hairRegionMaskEnabled !== false;
                const updateWind = (patch: Partial<typeof windCfg>) => {
                  if (!onLandmarksChange) return;
                  const next = cloneLandmarks(landmarks);
                  next.hairWindConfig = { ...windCfg, ...patch };
                  onLandmarksChange(next);
                };
                return (
                  <div className="space-y-2 border-t border-pink-400/25 pt-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-1.5">
                      <span className="inline-flex items-center gap-1.5 text-[11px] font-bold text-pink-200">
                        <Wind className="h-3.5 w-3.5 text-pink-400" />
                        <span>头发微风飘动（手绘区域）</span>
                      </span>
                      {hasHairMask && (
                        <button
                          type="button"
                          onClick={() => updateWind({ enabled: !windCfg.enabled })}
                          className={`min-h-[28px] rounded-md px-2 py-0.5 text-[10.5px] font-semibold cursor-pointer ${
                            windCfg.enabled
                              ? 'bg-sky-400/25 text-sky-200 border border-sky-400/45'
                              : 'bg-white/10 text-slate-400'
                          }`}
                        >
                          {windCfg.enabled ? '微风已开' : '微风已关'}
                        </button>
                      )}
                    </div>

                    {onAutoDetectHairMediaPipe && (
                      <div className="space-y-1">
                        <button
                          type="button"
                          disabled={mediaPipeHairFitting}
                          onClick={() => {
                            void onAutoDetectHairMediaPipe();
                          }}
                          className="flex w-full min-h-[38px] items-center justify-center gap-1.5 rounded-lg border border-emerald-300/50 bg-gradient-to-r from-emerald-500/25 to-teal-500/20 px-3 py-1.5 text-[11px] font-bold text-emerald-100 hover:from-emerald-500/35 hover:to-teal-500/30 disabled:cursor-wait disabled:opacity-65 cursor-pointer transition-colors"
                        >
                          {mediaPipeHairFitting ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin shrink-0" />
                          ) : (
                            <Sparkles className="h-3.5 w-3.5 shrink-0 text-emerald-300" />
                          )}
                          <span>
                            {mediaPipeHairFitting
                              ? mediaPipeHairStatus || 'MediaPipe 正在识别头发...'
                              : 'MediaPipe 一键识别头发区域'}
                          </span>
                        </button>
                        {!mediaPipeHairFitting && mediaPipeHairStatus && (
                          <p className="text-[10px] leading-snug text-emerald-200/90">
                            {mediaPipeHairStatus}
                          </p>
                        )}
                      </div>
                    )}

                    {onToggleEditingHairRegionMask && (
                      editingHairRegionMask ? (
                        <button
                          type="button"
                          onClick={() => onToggleEditingHairRegionMask(false)}
                          aria-pressed={true}
                          className="flex w-full min-h-[38px] items-center justify-center gap-1.5 rounded-lg border border-pink-300 bg-pink-500 px-3 py-1.5 text-[11px] font-bold text-white shadow-sm cursor-pointer transition-colors"
                        >
                          <Check className="h-3.5 w-3.5 shrink-0" />
                          <span>正在涂抹头发区域（点此完成）</span>
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => onToggleEditingHairRegionMask(true, 'brush')}
                          className="flex w-full min-h-[38px] items-center justify-center gap-1.5 rounded-lg border border-pink-400/50 bg-gradient-to-r from-pink-500/25 to-fuchsia-500/20 px-3 py-1.5 text-[11px] font-bold text-pink-100 hover:from-pink-500/35 hover:to-fuchsia-500/30 cursor-pointer transition-colors"
                        >
                          <Paintbrush className="h-3.5 w-3.5 shrink-0 text-pink-300" />
                          <span>
                            {hasHairMask ? '手动补涂 / 微调头发区域' : '涂抹头发区域（随风飘扬）'}
                            {hasHairMask ? (maskEnabled ? ' · 已定义' : ' · 已暂停') : ''}
                          </span>
                        </button>
                      )
                    )}

                    <p className="text-[10px] leading-relaxed text-slate-300/90">
                      识别或涂抹后，头发将自动并入统一整体并随转头柔和微动（不会被 3D 网格割裂）；开启微风后发根锚定、发梢自然飘扬，不影响口型性能。
                    </p>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-0.5">
                      <SliderRow
                        label="风力强度"
                        value={windCfg.strength}
                        min={0}
                        max={1.8}
                        step={0.05}
                        onChange={(v) => updateWind({ enabled: true, strength: v })}
                        editable
                        unit="%"
                        toDisplay={(v) => Math.round(v * 100)}
                        fromDisplay={(n) => n / 100}
                        valueCls="text-sky-200"
                        sliderCls="accent-sky-400"
                      />
                      <SliderRow
                        label="风速 / 波动"
                        value={windCfg.speed}
                        min={0.3}
                        max={2.2}
                        step={0.05}
                        onChange={(v) => updateWind({ speed: v })}
                        editable
                        unit="x"
                        toDisplay={(v) => Number(v.toFixed(2))}
                        fromDisplay={(n) => n}
                        valueCls="text-pink-200"
                        sliderCls="accent-pink-400"
                      />
                      <SliderRow
                        label="风向角度"
                        value={windCfg.directionDeg}
                        min={-180}
                        max={180}
                        step={5}
                        onChange={(v) => updateWind({ directionDeg: v })}
                        editable
                        unit="°"
                        valueCls="text-cyan-200"
                        sliderCls="accent-cyan-400"
                      />
                      <SliderRow
                        label="阵风变化"
                        value={windCfg.gustiness}
                        min={0}
                        max={1}
                        step={0.05}
                        onChange={(v) => updateWind({ gustiness: v })}
                        editable
                        unit="%"
                        toDisplay={(v) => Math.round(v * 100)}
                        fromDisplay={(n) => n / 100}
                        valueCls="text-violet-200"
                        sliderCls="accent-violet-400"
                      />
                    </div>
                  </div>
                );
              })()}
            </div>
          </div>
        )}
    </>
  );
};
