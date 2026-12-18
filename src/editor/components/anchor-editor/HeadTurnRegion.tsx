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
  CollapsibleSection,
  SliderRow,
  getAnchorDisplayLabel,
  resolveBodyJointPoint,
  resolveAnySelectedAnchorPoint,
  SCLERA_SWATCHES,
  LID_SWATCHES,
  IRIS_SWATCHES,
} from './shared';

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
        {headTurnDebug && (
          <CollapsibleSection
            title={
              headTurnDebug.autoSweep
                ? '转头与三维视角调试 · 自动摆动中'
                : headTurnDebug.enabled
                  ? '转头与三维视角调试 · 已启用'
                  : '转头与三维视角调试'
            }
            forceOpen={headTurnDebug.enabled}
            className="rounded-xl border border-violet-500/35 bg-violet-950/35 p-2.5 mt-3"
            titleCls="text-violet-300"
          >
            <div className="flex flex-wrap items-center justify-end gap-2">
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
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
                  onClick={() => onUpdateHeadTurnDebug?.({ yaw: 0, pitch: 0, rollDeg: 0, autoSweep: false })}
                  className="min-h-[44px] sm:min-h-[38px] rounded-lg bg-white/10 px-2 py-0.5 text-[10.5px] text-slate-300 cursor-pointer"
                >
                  归位正视
                </button>
              </div>
            </div>
            <div className="flex flex-wrap gap-1">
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
                  onClick={() => onUpdateHeadTurnDebug?.({ yaw: p.yaw, pitch: p.pitch, rollDeg: p.roll, enabled: true })}
                  className="min-h-[44px] sm:min-h-[38px] rounded px-2 py-0.5 font-mono text-[10.5px] bg-white/10 text-violet-200 hover:bg-violet-500/20 cursor-pointer"
                >
                  {p.label}
                </button>
              ))}
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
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
          </CollapsibleSection>
        )}
    </>
  );
};
