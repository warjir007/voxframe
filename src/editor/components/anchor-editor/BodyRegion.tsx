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
  MUSCLE_BONE_PALETTE,
  resolveBodyJointMuscleTarget,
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
    hoveredBodyAnchorId = null,
    showBodyMuscleOverlay = true,
    onToggleBodyMuscleOverlay,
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
        {anchorOrganTab === 'body' && (() => {
          const activeJointId = hoveredBodyAnchorId ?? selectedBodyAnchorId;
          const activeMuscleTarget = resolveBodyJointMuscleTarget(activeJointId);
          const legendEntries: Array<{
            bone: 'torso' | 'upper' | 'forearm' | 'hand';
            selectId: string;
            altSelectId?: string;
            shortTitle: string;
          }> = [
            { bone: 'torso', selectId: 'chest', shortTitle: '躯干锁定区' },
            { bone: 'upper', selectId: 'l-shoulder', altSelectId: 'r-shoulder', shortTitle: '肩·上臂肌群' },
            { bone: 'forearm', selectId: 'l-elbow', altSelectId: 'r-elbow', shortTitle: '肘·前臂肌群' },
            { bone: 'hand', selectId: 'ik-left', altSelectId: 'ik-right', shortTitle: '腕·手掌指群' },
          ];
          return (
          <div className="rounded-xl border border-rose-500/25 bg-slate-950/55 p-2.5 space-y-2.5">
            <SectionHeader
              title="身体骨骼与肌肉绑定"
              hint="拖节点实时变形预览；点击/悬停关节点可高亮查看该关节直接驱动的肌肉范围"
              titleCls="text-rose-300"
            />
            <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => onSetBodyDragMode('preview')}
              aria-pressed={bodyDragMode === 'preview'}
              title="绑定完成后拖拉肘/腕/手节点，实时变形肉身并受限位约束（不改静息锚点）"
              className={`min-h-[44px] sm:min-h-[38px] rounded-lg px-3 py-1 text-[11px] font-semibold cursor-pointer ${
                bodyDragMode === 'preview' ? 'bg-emerald-500 text-white' : 'bg-white/10 text-slate-300'
              }`}
            >
              拖节点预览动作
            </button>
            <button
              type="button"
              onClick={() => onSetBodyDragMode('ik')}
              aria-pressed={bodyDragMode === 'ik'}
              title="拖动腕部或肘部，保持真实臂长并按人体关节角度实时求解"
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
              title="逐个拖动关节点重新校准骨骼初始锚点"
              className={`min-h-[44px] sm:min-h-[38px] rounded-lg px-3 py-1 text-[11px] font-semibold cursor-pointer ${
                bodyDragMode === 'setup' ? 'bg-violet-500 text-white' : 'bg-white/10 text-slate-300'
              }`}
            >
              骨骼校准
            </button>
            {onToggleBodyMuscleOverlay && (
              <button
                type="button"
                onClick={onToggleBodyMuscleOverlay}
                aria-pressed={showBodyMuscleOverlay}
                title="在画布上彩色高亮显示各关节绑定的肌肉权重网格与躯干保护边界"
                className={`min-h-[44px] sm:min-h-[38px] inline-flex items-center gap-1 rounded-lg px-3 py-1 text-[11px] font-semibold cursor-pointer ${
                  showBodyMuscleOverlay
                    ? 'bg-cyan-500/25 border border-cyan-400/50 text-cyan-100'
                    : 'bg-white/10 text-slate-300'
                }`}
              >
                <Eye className="h-3.5 w-3.5" />
                肌肉绑定可视化 {showBodyMuscleOverlay ? '开' : '关'}
              </button>
            )}
            {bodyRig.ikTargets && (
              <button
                type="button"
                onClick={onResetBodyIk}
                className="min-h-[44px] sm:min-h-[38px] rounded-lg bg-white/10 px-3 py-1 text-[11px] text-slate-200 cursor-pointer"
              >
                重置预览/IK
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
            </div>

            {showBodyMuscleOverlay && (
              <div className="rounded-lg border border-white/10 bg-slate-900/75 p-2 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-1.5">
                  <span className="text-[11px] font-semibold text-slate-200">
                    关节 → 绑定肌肉分区图例（点选高亮）
                  </span>
                  {selectedBodyAnchorId && (
                    <button
                      type="button"
                      onClick={() => onSelectBodyAnchorId?.(null)}
                      className="rounded-md border border-white/15 bg-white/5 px-2 py-1 text-[10.5px] text-slate-300 hover:bg-white/10 cursor-pointer"
                    >
                      显示全部肌群
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                  {legendEntries.map((item) => {
                    const pal = MUSCLE_BONE_PALETTE[item.bone];
                    const isFocused = activeMuscleTarget?.bone === item.bone;
                    return (
                      <button
                        key={item.bone}
                        type="button"
                        onClick={() => {
                          const nextId =
                            item.altSelectId && selectedBodyAnchorId === item.selectId
                              ? item.altSelectId
                              : item.selectId;
                          onSelectBodyAnchorId?.(nextId);
                        }}
                        aria-pressed={isFocused}
                        className={`min-h-[40px] sm:min-h-[34px] flex items-center gap-1.5 rounded-lg border px-2 py-1 text-left text-[11px] font-medium transition-colors cursor-pointer ${
                          isFocused
                            ? 'border-white/50 bg-white/15 text-white'
                            : 'border-white/10 bg-white/5 text-slate-300 hover:bg-white/10'
                        }`}
                      >
                        <span
                          className="h-2.5 w-2.5 shrink-0 rounded-sm"
                          style={{ backgroundColor: pal.hex }}
                        />
                        <span className="truncate">{item.shortTitle}</span>
                      </button>
                    );
                  })}
                </div>

                <div className="rounded-md border border-white/10 bg-black/30 px-2.5 py-1.5 text-[11px] leading-snug">
                  {activeMuscleTarget ? (
                    <div className="flex items-start gap-2">
                      <span
                        className="mt-1 h-2.5 w-2.5 shrink-0 rounded-full"
                        style={{ backgroundColor: activeMuscleTarget.color }}
                      />
                      <div className="min-w-0">
                        <div className="font-semibold text-white">{activeMuscleTarget.labelZh}</div>
                        <div className="text-[10.5px] text-slate-300">{activeMuscleTarget.descZh}</div>
                      </div>
                    </div>
                  ) : (
                    <div className="text-slate-300">
                      {bodyDragMode === 'preview'
                        ? '已开启肌肉实时联动：直接拖动「肘 / 腕 / 手」圆点即可看到绑定肌肉随骨骼真实变形；点肩/腋点可调过渡区。'
                        : '悬停或点选画布任意关节，对应绑定的肌肉网格会高亮并展示羽化过渡范围。'}
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
          );
        })()}
    </>
  );
};
