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
  BODY_JOINT_LABELS,
  getAnchorDisplayLabel,
  resolveBodyJointPoint,
  resolveAnySelectedAnchorPoint,
  SCLERA_SWATCHES,
  LID_SWATCHES,
  IRIS_SWATCHES,
} from './shared';

/** 眉毛 Eyebrows region controls.
 *  Owns only this region's controls; state is lifted via AnchorEditorRegionProps. */
export const BrowsRegion: React.FC<AnchorEditorRegionProps> = (props) => {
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
        {(anchorOrganTab === 'eyebrows' || anchorOrganTab === 'all') && (
          <div className="rounded-xl border border-indigo-500/30 bg-slate-950/55 p-2.5 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-bold text-indigo-300">
                精细眉形控制 (左 {leftBrowCnt}/{MAX_BROW_ANCHORS_PER_BROW} · 右 {rightBrowCnt}/{MAX_BROW_ANCHORS_PER_BROW})
              </span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={onToggleFineBrowContour}
                  aria-pressed={showFineBrowContour}
                  className={`min-h-[44px] sm:min-h-[38px] rounded-lg px-2.5 py-1 text-[11px] font-semibold cursor-pointer ${
                    showFineBrowContour ? 'bg-indigo-500 text-white' : 'bg-white/10 text-indigo-200'
                  }`}
                >
                  精细眉形 {showFineBrowContour ? '开' : '关'}
                </button>
                <button
                  type="button"
                  onClick={onFocusBrowsZoom}
                  className="min-h-[44px] sm:min-h-[38px] rounded-lg bg-white/10 px-2.5 py-1 text-[11px] text-slate-200 cursor-pointer"
                >
                  对焦眉毛
                </button>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {(['left', 'right'] as const).map((side) => (
                <button
                  key={side}
                  type="button"
                  onClick={() => setBrowEditSide(side)}
                  aria-pressed={browEditSide === side}
                  className={`min-h-[44px] sm:min-h-[38px] rounded-lg px-2.5 py-1 text-[11px] font-semibold cursor-pointer ${
                    browEditSide === side ? 'bg-indigo-400 text-slate-950 font-bold' : 'bg-white/10 text-slate-300'
                  }`}
                >
                  {side === 'left' ? '左眉加减点' : '右眉加减点'}
                </button>
              ))}
              <button
                type="button"
                onClick={() => onAddBrowContourAnchor(browEditSide)}
                disabled={(browEditSide === 'left' ? leftBrowCnt : rightBrowCnt) >= MAX_BROW_ANCHORS_PER_BROW}
                className="min-h-[44px] sm:min-h-[38px] rounded-lg bg-emerald-500/25 px-2.5 py-1 text-[11px] font-semibold text-emerald-200 disabled:opacity-40 cursor-pointer"
              >
                +加点
              </button>
              <button
                type="button"
                onClick={() => onRemoveBrowContourAnchor(browEditSide)}
                disabled={
                  browEditSide === 'left'
                    ? (landmarks.leftBrowExtra?.length ?? 0) === 0
                    : (landmarks.rightBrowExtra?.length ?? 0) === 0
                }
                className="min-h-[44px] sm:min-h-[38px] rounded-lg bg-white/10 px-2.5 py-1 text-[11px] font-semibold text-slate-200 disabled:opacity-40 cursor-pointer"
              >
                -减点
              </button>
              <button
                type="button"
                onClick={onToggleInsertBrowPointMode}
                aria-pressed={insertBrowPointMode}
                title="开启后点击眉线任意位置插入锚点"
                className={`min-h-[44px] sm:min-h-[38px] rounded-lg px-2.5 py-1 text-[11px] font-semibold cursor-pointer ${
                  insertBrowPointMode ? 'bg-amber-400 text-slate-950 font-bold' : 'bg-white/10 text-indigo-200'
                }`}
              >
                点线加点
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-1.5 border-t border-white/10 pt-2">
              <span className="text-[10.5px] text-slate-400">眉毛高低 (Raise):</span>
              <button
                type="button"
                onClick={() => onChangeEyebrowRaise(Math.max(-1, Math.round((eyebrowRaise - 0.05) * 100) / 100))}
                aria-label="眉毛降低 5%"
                title="眉毛降低 5%（与表演页眉毛高低同一参数，-100%..+100%）"
                className="min-h-[44px] sm:min-h-[38px] rounded-lg bg-white/10 px-2.5 font-mono cursor-pointer"
              >
                -5%
              </button>
              <span className="font-mono text-cyan-300 font-bold min-w-6 text-center">
                {Math.abs(eyebrowRaise) <= 0.005 ? '自动' : `${eyebrowRaise > 0 ? '+' : ''}${Math.round(eyebrowRaise * 100)}%`}
              </span>
              <button
                type="button"
                onClick={() => onChangeEyebrowRaise(Math.min(1, Math.round((eyebrowRaise + 0.05) * 100) / 100))}
                aria-label="眉毛抬高 5%"
                title="眉毛抬高 5%（与表演页眉毛高低同一参数，-100%..+100%）"
                className="min-h-[44px] sm:min-h-[38px] rounded-lg bg-white/10 px-2.5 font-mono cursor-pointer"
              >
                +5%
              </button>
              <button
                type="button"
                onClick={() => onChangeEyebrowRaise(0)}
                className="min-h-[44px] sm:min-h-[38px] rounded-lg bg-white/10 px-2.5 text-[10.5px] text-slate-300 cursor-pointer"
              >
                归零
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[10.5px] text-slate-400">预设:</span>
              {(
                [
                  { id: 'natural', label: '自然' },
                  { id: 'arched', label: '挑眉' },
                  { id: 'straight', label: '平眉' },
                  { id: 'thick', label: '浓眉' },
                  { id: 'worried', label: '八字' },
                ] as const
              ).map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => onApplyEyebrowPreset(preset.id)}
                  className="min-h-[44px] sm:min-h-[38px] rounded-lg bg-indigo-500/20 hover:bg-indigo-500/40 text-indigo-200 px-2.5 py-1 text-[11px] font-medium cursor-pointer"
                >
                  {preset.label}
                </button>
              ))}
            </div>
          </div>
        )}
    </>
  );
};
