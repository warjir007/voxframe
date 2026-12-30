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
  ShieldCheck,
  ShieldOff,
  Smile,
  Sparkles,
  Square,
  Trash2,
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
  SliderRow,
  getAnchorDisplayLabel,
  resolveBodyJointPoint,
  resolveAnySelectedAnchorPoint,
  SCLERA_SWATCHES,
  LID_SWATCHES,
  IRIS_SWATCHES,
} from './shared';

/** 下巴/喉咙 Chin & throat region controls.
 *  Owns only this region's controls; state is lifted via AnchorEditorRegionProps. */
export const ChinRegion: React.FC<AnchorEditorRegionProps> = (props) => {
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
    editingChinProtectMask = false,
    onToggleEditingChinProtectMask,
    onAutoDetectNeckMediaPipe,
    mediaPipeNeckFitting = false,
    mediaPipeNeckStatus = null,
    editingNeckRegionMask = false,
    onToggleEditingNeckRegionMask,
    onLandmarksChange,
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
        {anchorOrganTab === 'chin' &&
          (() => {
            const throatCfg = getThroatConfig(landmarks);
            const hasChinMask = Boolean(throatCfg.chinProtectMaskDataUrl);
            const chinMaskActive = throatCfg.chinProtectMaskEnabled !== false;
            const hasNeckMask = Boolean(landmarks.neckRegionMaskDataUrl);
            const neckMaskActive = landmarks.neckRegionMaskEnabled !== false;
            return (
              <div className="space-y-2.5">
                {/* MediaPipe Auto Neck Region Recognition */}
                {onAutoDetectNeckMediaPipe && (
                  <div className="rounded-xl border border-teal-400/35 bg-gradient-to-br from-teal-500/12 via-slate-950/70 to-slate-950/60 p-2.5 space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <Sparkles className="h-3.5 w-3.5 shrink-0 text-teal-300" />
                        <span className="text-[11.5px] font-bold text-teal-100 truncate">
                          MediaPipe 自动识别颈部区域
                        </span>
                        {hasNeckMask && (
                          <span
                            className={`rounded px-1.5 py-0.5 text-[9.5px] font-semibold ${
                              neckMaskActive
                                ? 'bg-teal-400/20 text-teal-200 border border-teal-400/35'
                                : 'bg-white/10 text-slate-400'
                            }`}
                          >
                            {neckMaskActive ? '已贴合' : '已暂停'}
                          </span>
                        )}
                      </div>
                      {hasNeckMask && onLandmarksChange && (
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() =>
                              onLandmarksChange({
                                ...landmarks,
                                neckRegionMaskEnabled: !neckMaskActive,
                              })
                            }
                            aria-pressed={neckMaskActive}
                            className={`inline-flex min-h-[30px] items-center gap-1 rounded-md px-2 py-0.5 text-[10.5px] font-semibold cursor-pointer ${
                              neckMaskActive
                                ? 'bg-emerald-500/25 text-emerald-200 border border-emerald-400/40'
                                : 'bg-white/10 text-slate-300 hover:bg-white/20'
                            }`}
                          >
                            <span>{neckMaskActive ? '启用中' : '已关闭'}</span>
                          </button>
                          <button
                            type="button"
                            title="清除颈部掩码"
                            onClick={() => {
                              const next = { ...landmarks };
                              delete next.neckRegionMaskDataUrl;
                              delete next.neckRegionMaskEnabled;
                              onLandmarksChange(next);
                            }}
                            className="inline-flex min-h-[30px] items-center justify-center rounded-md bg-white/10 px-2 text-slate-300 hover:bg-rose-500/25 hover:text-rose-200 cursor-pointer"
                          >
                            <Trash2 className="h-3 w-3" />
                          </button>
                        </div>
                      )}
                    </div>

                    <p className="text-[10.5px] leading-snug text-slate-300/90">
                      自动提取下颌线至衣领之间的真实颈部轮廓，转头、点头、歪头时颈部随下颌平滑扭转衔接，衣领与背景保持静止不扭曲、不割裂，不影响口型同步。
                    </p>

                    {editingNeckRegionMask && onToggleEditingNeckRegionMask ? (
                      <button
                        type="button"
                        onClick={() => onToggleEditingNeckRegionMask(false)}
                        aria-pressed={true}
                        className="flex w-full min-h-[38px] items-center justify-center gap-1.5 rounded-lg border border-teal-300 bg-teal-400 px-3 py-1.5 text-[11px] font-bold text-slate-950 shadow-sm cursor-pointer transition-colors"
                      >
                        <Check className="h-3.5 w-3.5 shrink-0" />
                        <span>正在涂抹颈部区域（点此完成）</span>
                      </button>
                    ) : (
                      <div className={onToggleEditingNeckRegionMask ? 'grid grid-cols-2 gap-1.5' : ''}>
                        <button
                          type="button"
                          disabled={mediaPipeNeckFitting}
                          onClick={() => {
                            void onAutoDetectNeckMediaPipe();
                          }}
                          className="flex w-full min-h-[38px] items-center justify-center gap-1 rounded-lg border border-teal-400/50 bg-teal-500/20 px-2.5 py-1.5 text-[11px] font-bold text-teal-100 hover:bg-teal-500/30 disabled:cursor-wait disabled:opacity-65 cursor-pointer transition-colors"
                        >
                          {mediaPipeNeckFitting ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin shrink-0" />
                          ) : (
                            <Sparkles className="h-3.5 w-3.5 shrink-0 text-teal-300" />
                          )}
                          <span>
                            {mediaPipeNeckFitting
                              ? '识别中...'
                              : hasNeckMask
                                ? '重新识别颈部'
                                : 'MediaPipe 识别'}
                          </span>
                        </button>
                        {onToggleEditingNeckRegionMask && (
                          <button
                            type="button"
                            onClick={() => onToggleEditingNeckRegionMask(true, 'brush')}
                            className="flex w-full min-h-[38px] items-center justify-center gap-1 rounded-lg border border-cyan-400/45 bg-cyan-500/15 px-2.5 py-1.5 text-[11px] font-bold text-cyan-100 hover:bg-cyan-500/25 cursor-pointer transition-colors"
                          >
                            <Paintbrush className="h-3.5 w-3.5 shrink-0 text-cyan-300" />
                            <span>{hasNeckMask ? '涂抹精修颈部' : '手动涂抹颈部'}</span>
                          </button>
                        )}
                      </div>
                    )}

                    {mediaPipeNeckStatus && (
                      <p className="text-[10px] leading-snug text-teal-200/90">
                        {mediaPipeNeckStatus}
                      </p>
                    )}
                  </div>
                )}

                {/* Painted Chin Anti-Distortion Protection Region */}
                {onToggleEditingChinProtectMask && (
                  <div className="rounded-xl border border-amber-400/35 bg-gradient-to-br from-amber-500/12 via-slate-950/70 to-slate-950/60 p-2.5 space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <Shield className="h-3.5 w-3.5 shrink-0 text-amber-300" />
                        <span className="text-[11.5px] font-bold text-amber-100 truncate">
                          下巴像素防扭曲保护区
                        </span>
                        {hasChinMask && (
                          <span
                            className={`rounded px-1.5 py-0.5 text-[9.5px] font-semibold ${
                              chinMaskActive
                                ? 'bg-amber-400/20 text-amber-200 border border-amber-400/35'
                                : 'bg-white/10 text-slate-400'
                            }`}
                          >
                            {chinMaskActive ? '锁定生效中' : '已暂停'}
                          </span>
                        )}
                      </div>
                      {hasChinMask && (
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() =>
                              onUpdateThroatConfig?.({
                                chinProtectMaskEnabled: !chinMaskActive,
                              })
                            }
                            aria-pressed={chinMaskActive}
                            className={`inline-flex min-h-[30px] items-center gap-1 rounded-md px-2 py-0.5 text-[10.5px] font-semibold cursor-pointer ${
                              chinMaskActive
                                ? 'bg-emerald-500/25 text-emerald-200 border border-emerald-400/40'
                                : 'bg-white/10 text-slate-300 hover:bg-white/20'
                            }`}
                          >
                            {chinMaskActive ? (
                              <ShieldCheck className="h-3 w-3" />
                            ) : (
                              <ShieldOff className="h-3 w-3" />
                            )}
                            <span>{chinMaskActive ? '开启中' : '已关闭'}</span>
                          </button>
                        </div>
                      )}
                    </div>

                    <p className="text-[10.5px] leading-snug text-slate-300/90">
                      在画面上涂抹需要绝对锁定的下巴、下颌线或衣领区域；说话张嘴、喉咙微动或启用 3D 网格时，保护区内像素将保持静止不被扭曲。
                    </p>

                    {editingChinProtectMask ? (
                      <button
                        type="button"
                        onClick={() => onToggleEditingChinProtectMask(false)}
                        aria-pressed={true}
                        className="flex w-full min-h-[38px] items-center justify-center gap-1.5 rounded-lg border border-amber-300 bg-amber-400 px-3 py-1.5 text-[11px] font-bold text-slate-950 shadow-sm cursor-pointer transition-colors"
                      >
                        <Check className="h-3.5 w-3.5 shrink-0" />
                        <span>正在涂抹下巴保护区（点此完成）</span>
                      </button>
                    ) : (
                      <div className={`grid gap-1.5 ${hasChinMask ? 'grid-cols-2' : 'grid-cols-1'}`}>
                        <button
                          type="button"
                          onClick={() => onToggleEditingChinProtectMask(true, 'brush')}
                          className="flex min-h-[38px] items-center justify-center gap-1.5 rounded-lg border border-amber-400/50 bg-amber-500/20 px-2.5 py-1.5 text-[11px] font-bold text-amber-100 hover:bg-amber-500/30 cursor-pointer transition-colors"
                        >
                          <Paintbrush className="h-3.5 w-3.5 shrink-0 text-amber-300" />
                          <span>{hasChinMask ? '继续涂抹保护区' : '涂抹定义下巴保护区'}</span>
                        </button>
                        {hasChinMask && (
                          <button
                            type="button"
                            onClick={() => onToggleEditingChinProtectMask(true, 'eraser')}
                            className="flex min-h-[38px] items-center justify-center gap-1.5 rounded-lg border border-rose-400/45 bg-rose-500/15 px-2.5 py-1.5 text-[11px] font-semibold text-rose-100 hover:bg-rose-500/25 cursor-pointer transition-colors"
                          >
                            <Eraser className="h-3.5 w-3.5 shrink-0 text-rose-300" />
                            <span>擦除修改保护区</span>
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                )}

                <div className="rounded-xl border border-purple-500/25 bg-slate-950/55 p-2.5 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-slate-300 text-[11px]">
                      张嘴颌骨开合基准 · 拖拽紫点调下巴或青绿点定位喉结
                    </span>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => onUpdateThroatConfig?.({ enabled: !throatCfg.enabled })}
                        aria-pressed={throatCfg.enabled}
                        className={`min-h-[44px] sm:min-h-[38px] rounded-lg px-2.5 py-1 text-[11px] font-semibold cursor-pointer ${
                          throatCfg.enabled ? 'bg-teal-500 text-slate-950 font-bold' : 'bg-white/10 text-slate-300'
                        }`}
                      >
                        喉咙微动 {throatCfg.enabled ? '开' : '关'}
                      </button>
                    </div>
                  </div>

                  {throatCfg.enabled && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1.5 border-t border-white/10">
                      <SliderRow
                        label="喉咙微动幅度"
                        value={throatCfg.intensity}
                        min={0}
                        max={2.0}
                        step={0.05}
                        onChange={(v) => onUpdateThroatConfig?.({ intensity: v })}
                        editable
                        valueCls="text-teal-300"
                        sliderCls="accent-teal-400"
                      />
                      <SliderRow
                        label="影响半径范围"
                        value={throatCfg.radiusScale}
                        min={0.5}
                        max={1.8}
                        step={0.05}
                        onChange={(v) => onUpdateThroatConfig?.({ radiusScale: v })}
                        editable
                        valueCls="text-teal-300"
                        sliderCls="accent-teal-400"
                      />
                      <SliderRow
                        label="舌骨/颌底牵引"
                        value={throatCfg.submentalPull}
                        min={0}
                        max={1.5}
                        step={0.05}
                        onChange={(v) => onUpdateThroatConfig?.({ submentalPull: v })}
                        editable
                        valueCls="text-teal-300"
                        sliderCls="accent-teal-400"
                      />
                      <SliderRow
                        label="音高随动升降"
                        value={throatCfg.pitchFollow}
                        min={0}
                        max={1.5}
                        step={0.05}
                        onChange={(v) => onUpdateThroatConfig?.({ pitchFollow: v })}
                        editable
                        valueCls="text-teal-300"
                        sliderCls="accent-teal-400"
                      />
                      <SliderRow
                        label="3D 喉结凸起度"
                        value={throatCfg.adamsApple ?? 1.0}
                        min={0}
                        max={2.5}
                        step={0.05}
                        onChange={(v) => onUpdateThroatConfig?.({ adamsApple: v })}
                        editable
                        valueCls="text-teal-300"
                        sliderCls="accent-teal-400"
                      />
                      <SliderRow
                        label="3D 颈前平坦占比"
                        value={throatCfg.neckFrontFlatRatio ?? DEFAULT_THROAT_CONFIG.neckFrontFlatRatio ?? 0.33}
                        min={0}
                        max={0.8}
                        step={0.01}
                        onChange={(v) => onUpdateThroatConfig?.({ neckFrontFlatRatio: v })}
                        editable
                        valueCls="text-teal-300"
                        sliderCls="accent-teal-400"
                      />
                      <div className="sm:col-span-2 flex items-center justify-between pt-0.5">
                        <span className="text-[10px] text-slate-400">
                          随音高、舌根发声与张口联动，青绿点可拖至颈部喉结处
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            onUpdateThroatConfig?.({
                              enabled: DEFAULT_THROAT_CONFIG.enabled,
                              intensity: DEFAULT_THROAT_CONFIG.intensity,
                              radiusScale: DEFAULT_THROAT_CONFIG.radiusScale,
                              submentalPull: DEFAULT_THROAT_CONFIG.submentalPull,
                              pitchFollow: DEFAULT_THROAT_CONFIG.pitchFollow,
                              adamsApple: DEFAULT_THROAT_CONFIG.adamsApple,
                              neckFrontFlatRatio: DEFAULT_THROAT_CONFIG.neckFrontFlatRatio,
                            })
                          }
                          className="min-h-[44px] sm:min-h-[38px] rounded-md bg-white/10 hover:bg-white/20 px-2 py-0.5 text-[10.5px] text-slate-200 cursor-pointer"
                        >
                          重置喉咙参数
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            );
          })()}
    </>
  );
};
