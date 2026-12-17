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

/** Sub-anchor selector chips （锚点选择） — shared by all regions.
 *  Owns only this region's controls; state is lifted via AnchorEditorRegionProps. */
export const AnchorChips: React.FC<AnchorEditorRegionProps> = (props) => {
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
        {/* 1) Sub-Anchor Selector Chips */}
        <div className="rounded-xl border border-white/10 bg-slate-950/55 p-2">
          <div className="flex items-center justify-between gap-2 pb-1.5">
            <span className="text-[11px] font-semibold text-slate-300 whitespace-nowrap">
              锚点选择
            </span>
            <div className="flex items-center gap-1">
              {([0.5, 1, 3, 5, 7] as const).map((stepVal) => (
                <button
                  key={stepVal}
                  type="button"
                  onClick={() => onSetNudgeStep(stepVal)}
                  title={`移动步长: ${stepVal}px${stepVal === 7 ? ' (x7)' : ''}`}
                  className={`min-h-[28px] rounded px-2 py-0.5 font-mono text-[10.5px] font-semibold whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                    nudgeStep === stepVal
                      ? 'bg-sky-500 text-white shadow-sm ring-1 ring-sky-300'
                      : 'bg-white/10 text-slate-300 hover:bg-white/15'
                  }`}
                >
                  {stepVal === 7 ? '7px (x7)' : `${stepVal}px`}
                </button>
              ))}
            </div>
          </div>

          <div
            ref={subAnchorChipsDrag.ref}
            onPointerDown={subAnchorChipsDrag.onPointerDown}
            onClickCapture={subAnchorChipsDrag.onClickCapture}
            className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5 cursor-grab select-none"
          >
            {anchorOrganTab === 'mouth' && (
              <>
                <button
                  type="button"
                  onClick={() => onSelectAnchorKey(null)}
                  className={`min-h-[34px] rounded-lg px-2.5 py-1 text-[11px] font-semibold whitespace-nowrap shrink-0 cursor-pointer ${
                    selectedAnchorKey === null
                      ? 'bg-emerald-500 text-white'
                      : 'bg-white/10 text-slate-300 hover:bg-white/15'
                  }`}
                >
                  嘴巴整体
                </button>
                {(() => {
                  const baseItems: Array<{ key: string; label: string; partnerKey?: string }> = [
                    { key: 'mouthLeft', label: '左嘴角' },
                    { key: 'mouthRight', label: '右嘴角' },
                    {
                      key: 'upperLip',
                      label: lipPairSummary.coincidentUpperKeys.has('upperLip') ? '外沿中·合' : '上外沿·中',
                      partnerKey: lipPairSummary.pairMap.get('upperLip')
                        ? formatLipAnchorKeyString(lipPairSummary.pairMap.get('upperLip')!)
                        : undefined,
                    },
                    ...(!lipPairSummary.hiddenCoincidentLowerKeys.has('lowerLip')
                      ? [{ key: 'lowerLip', label: '下外沿·中' }]
                      : []),
                    ...(showDetailedLipAnchors
                      ? [
                          {
                            key: 'upperLipLeft',
                            label: lipPairSummary.coincidentUpperKeys.has('upperLipLeft') ? '上外左·合' : '上外沿·左',
                            partnerKey: lipPairSummary.pairMap.get('upperLipLeft')
                              ? formatLipAnchorKeyString(lipPairSummary.pairMap.get('upperLipLeft')!)
                              : undefined,
                          },
                          {
                            key: 'upperLipRight',
                            label: lipPairSummary.coincidentUpperKeys.has('upperLipRight') ? '上外右·合' : '上外沿·右',
                            partnerKey: lipPairSummary.pairMap.get('upperLipRight')
                              ? formatLipAnchorKeyString(lipPairSummary.pairMap.get('upperLipRight')!)
                              : undefined,
                          },
                          ...(!lipPairSummary.hiddenCoincidentLowerKeys.has('lowerLipLeft')
                            ? [{ key: 'lowerLipLeft', label: '下外沿·左' }]
                            : []),
                          ...(!lipPairSummary.hiddenCoincidentLowerKeys.has('lowerLipRight')
                            ? [{ key: 'lowerLipRight', label: '下外沿·右' }]
                            : []),
                          ...fullLm.upperLipExtra.map((_, idx) => {
                            const k = `upperLipExtra:${idx}`;
                            const p = lipPairSummary.pairMap.get(k);
                            return {
                              key: k,
                              label: lipPairSummary.coincidentUpperKeys.has(k) ? `上外+${idx + 1}·合` : `上外+${idx + 1}`,
                              partnerKey: p ? formatLipAnchorKeyString(p) : undefined,
                            };
                          }),
                          ...fullLm.lowerLipExtra.flatMap((_, idx) => {
                            const k = `lowerLipExtra:${idx}`;
                            if (lipPairSummary.hiddenCoincidentLowerKeys.has(k)) return [];
                            return [{ key: k, label: `下外+${idx + 1}` }];
                          }),
                        ]
                      : []),
                    { key: 'chinJawLeft', label: '下颌·左' },
                    { key: 'chinLeft', label: '下巴·左' },
                    { key: 'chinBottom', label: '下巴' },
                    { key: 'chinRight', label: '下巴·右' },
                    { key: 'chinJawRight', label: '下颌·右' },
                  ];
                  return baseItems.map((item) => {
                    const active =
                      selectedAnchorKey === item.key ||
                      (item.partnerKey !== undefined && selectedAnchorKey === item.partnerKey);
                    return (
                      <button
                        key={item.key}
                        type="button"
                        onClick={() => onSelectAnchorKey(item.key)}
                        className={`min-h-[34px] rounded-lg px-2.5 py-1 text-[11px] font-medium whitespace-nowrap shrink-0 cursor-pointer ${
                          active
                            ? 'bg-sky-500 text-white font-bold'
                            : item.label.includes('·合')
                              ? 'bg-amber-500/20 text-amber-200'
                              : 'bg-white/10 text-slate-300 hover:bg-white/15'
                        }`}
                      >
                        {item.label}
                      </button>
                    );
                  });
                })()}
              </>
            )}

            {anchorOrganTab === 'eyes' && (
              <>
                <button
                  type="button"
                  onClick={() => {
                    onSelectAnchorKey(null);
                    onChangeNudgeTarget('eyes');
                  }}
                  className={`min-h-[34px] rounded-lg px-2.5 py-1 text-[11px] font-semibold whitespace-nowrap shrink-0 cursor-pointer ${
                    selectedAnchorKey === null && anchorNudgeTarget === 'eyes'
                      ? 'bg-sky-500 text-white'
                      : 'bg-white/10 text-slate-300'
                  }`}
                >
                  双眼整体
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onSelectAnchorKey(null);
                    onChangeNudgeTarget('leftEye');
                    setEyeEditSide('left');
                  }}
                  className={`min-h-[34px] rounded-lg px-2.5 py-1 text-[11px] font-semibold whitespace-nowrap shrink-0 cursor-pointer ${
                    selectedAnchorKey === null && anchorNudgeTarget === 'leftEye'
                      ? 'bg-purple-500 text-white'
                      : 'bg-white/10 text-slate-300'
                  }`}
                >
                  左眼整体
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onSelectAnchorKey(null);
                    onChangeNudgeTarget('rightEye');
                    setEyeEditSide('right');
                  }}
                  className={`min-h-[34px] rounded-lg px-2.5 py-1 text-[11px] font-semibold whitespace-nowrap shrink-0 cursor-pointer ${
                    selectedAnchorKey === null && anchorNudgeTarget === 'rightEye'
                      ? 'bg-purple-500 text-white'
                      : 'bg-white/10 text-slate-300'
                  }`}
                >
                  右眼整体
                </button>
                {[
                  { key: 'leftEye', label: '左眼球中心' },
                  { key: 'rightEye', label: '右眼球中心' },
                  ...(showFineEyeContour
                    ? [
                        { key: 'leftEyeOuter', label: '左眼外角' },
                        { key: 'leftEyeInner', label: '左眼内角' },
                        { key: 'leftEyeTop', label: '左眼上缘' },
                        { key: 'leftEyeBottom', label: '左眼下缘' },
                        { key: 'leftUpperLidQ1', label: 'L上Q1' },
                        { key: 'leftUpperLidQ2', label: 'L上Q2' },
                        { key: 'leftLowerLidQ1', label: 'L下Q1' },
                        { key: 'leftLowerLidQ2', label: 'L下Q2' },
                        { key: 'leftIrisTop', label: 'L虹膜上' },
                        { key: 'leftIrisBottom', label: 'L虹膜下' },
                        { key: 'leftIrisLeft', label: 'L虹膜左' },
                        { key: 'leftIrisRight', label: 'L虹膜右' },
                        ...(landmarks.leftUpperLidExtra ?? []).map((_, idx) => ({
                          key: `leftUpperLidExtra:${idx}`,
                          label: `L上+${idx + 1}`,
                        })),
                        ...(landmarks.leftLowerLidExtra ?? []).map((_, idx) => ({
                          key: `leftLowerLidExtra:${idx}`,
                          label: `L下+${idx + 1}`,
                        })),
                        { key: 'leftHiddenLidInner', label: 'L眼睑内' },
                        { key: 'leftHiddenLid', label: 'L眼睑中' },
                        { key: 'leftHiddenLidOuter', label: 'L眼睑外' },
                        ...(landmarks.leftHiddenLidExtra ?? []).map((_, idx) => ({
                          key: `leftHiddenLidExtra:${idx}`,
                          label: `L睑+${idx + 1}`,
                        })),
                        { key: 'rightEyeInner', label: '右眼内角' },
                        { key: 'rightEyeOuter', label: '右眼外角' },
                        { key: 'rightEyeTop', label: '右眼上缘' },
                        { key: 'rightEyeBottom', label: '右眼下缘' },
                        { key: 'rightUpperLidQ1', label: 'R上Q1' },
                        { key: 'rightUpperLidQ2', label: 'R上Q2' },
                        { key: 'rightLowerLidQ1', label: 'R下Q1' },
                        { key: 'rightLowerLidQ2', label: 'R下Q2' },
                        { key: 'rightIrisTop', label: 'R虹膜上' },
                        { key: 'rightIrisBottom', label: 'R虹膜下' },
                        { key: 'rightIrisLeft', label: 'R虹膜左' },
                        { key: 'rightIrisRight', label: 'R虹膜右' },
                        ...(landmarks.rightUpperLidExtra ?? []).map((_, idx) => ({
                          key: `rightUpperLidExtra:${idx}`,
                          label: `R上+${idx + 1}`,
                        })),
                        ...(landmarks.rightLowerLidExtra ?? []).map((_, idx) => ({
                          key: `rightLowerLidExtra:${idx}`,
                          label: `R下+${idx + 1}`,
                        })),
                        { key: 'rightHiddenLidInner', label: 'R眼睑内' },
                        { key: 'rightHiddenLid', label: 'R眼睑中' },
                        { key: 'rightHiddenLidOuter', label: 'R眼睑外' },
                        ...(landmarks.rightHiddenLidExtra ?? []).map((_, idx) => ({
                          key: `rightHiddenLidExtra:${idx}`,
                          label: `R睑+${idx + 1}`,
                        })),
                      ]
                    : []),
                ].map((item) => (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() => onSelectAnchorKey(item.key)}
                    className={`min-h-[34px] rounded-lg px-2.5 py-1 text-[11px] font-medium whitespace-nowrap shrink-0 cursor-pointer ${
                      selectedAnchorKey === item.key
                        ? 'bg-sky-500 text-white font-bold'
                        : 'bg-white/10 text-slate-300 hover:bg-white/15'
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
              </>
            )}

            {anchorOrganTab === 'eyebrows' && (
              <>
                <button
                  type="button"
                  onClick={() => onSelectAnchorKey(null)}
                  className={`min-h-[34px] rounded-lg px-2.5 py-1 text-[11px] font-semibold whitespace-nowrap shrink-0 cursor-pointer ${
                    selectedAnchorKey === null ? 'bg-indigo-500 text-white' : 'bg-white/10 text-slate-300'
                  }`}
                >
                  双眉整体
                </button>
                {[
                  { key: 'leftBrowInner', label: '左眉头' },
                  { key: 'leftBrowPeak', label: '左眉峰' },
                  { key: 'leftBrowTail', label: '左眉尾' },
                  ...(landmarks.leftBrowExtra ?? []).map((_, idx) => ({
                    key: `leftBrowExtra:${idx}`,
                    label: `左眉+${idx + 1}`,
                  })),
                  { key: 'rightBrowInner', label: '右眉头' },
                  { key: 'rightBrowPeak', label: '右眉峰' },
                  { key: 'rightBrowTail', label: '右眉尾' },
                  ...(landmarks.rightBrowExtra ?? []).map((_, idx) => ({
                    key: `rightBrowExtra:${idx}`,
                    label: `右眉+${idx + 1}`,
                  })),
                ].map((item) => (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() => onSelectAnchorKey(item.key)}
                    className={`min-h-[34px] rounded-lg px-2.5 py-1 text-[11px] font-medium whitespace-nowrap shrink-0 cursor-pointer ${
                      selectedAnchorKey === item.key
                        ? 'bg-indigo-500 text-white font-bold'
                        : 'bg-white/10 text-slate-300 hover:bg-white/15'
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
              </>
            )}

            {anchorOrganTab === 'chin' && (
              <>
                {[
                  { key: 'chinJawLeft', label: '左下颌角' },
                  { key: 'chinLeft', label: '左下巴侧' },
                  { key: 'chinBottom', label: '下巴底端 (主驱动)' },
                  { key: 'chinRight', label: '右下巴侧' },
                  { key: 'chinJawRight', label: '右下颌角' },
                ].map((item) => (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() => onSelectAnchorKey(item.key)}
                    className={`min-h-[34px] rounded-lg px-2.5 py-1 text-[11px] font-bold whitespace-nowrap shrink-0 cursor-pointer ${
                      selectedAnchorKey === item.key
                        ? 'bg-purple-500 text-white'
                        : 'bg-white/10 text-slate-300 hover:bg-white/15'
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => onSelectAnchorKey('throat')}
                  className={`min-h-[34px] rounded-lg px-3 py-1 text-[11px] font-bold whitespace-nowrap shrink-0 cursor-pointer ${
                    selectedAnchorKey === 'throat'
                      ? 'bg-teal-500 text-slate-950'
                      : 'bg-white/10 text-slate-200 hover:bg-white/15'
                  }`}
                >
                  喉咙/喉结 (说话微动)
                </button>
              </>
            )}

            {anchorOrganTab === 'glasses' && (
              <button
                type="button"
                onClick={() => {
                  onSelectAnchorKey(null);
                  onChangeNudgeTarget('glasses');
                }}
                className="min-h-[34px] rounded-lg bg-amber-500 px-3 py-1 text-[11px] font-bold text-slate-950 whitespace-nowrap shrink-0 cursor-pointer"
              >
                眼镜保护框 (双镜)
              </button>
            )}

            {anchorOrganTab === 'hair' && (
              <>
                {[
                  { key: 'hairTop', label: '头顶发旋' },
                  { key: 'hairLeft', label: '左发际' },
                  { key: 'hairRight', label: '右发际' },
                  { key: 'hairBangLeft', label: '左刘海' },
                  { key: 'hairBangCenter', label: '中刘海' },
                  { key: 'hairBangRight', label: '右刘海' },
                  { key: 'hairTipLeft', label: '左发梢' },
                  { key: 'hairTipRight', label: '右发梢' },
                  ...fullLm.hairExtra.map((_, idx) => ({
                    key: `hairExtra:${idx}`,
                    label: `发缘+${idx + 1}`,
                  })),
                ].map((item) => (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() => onSelectAnchorKey(item.key)}
                    className={`min-h-[34px] rounded-lg px-2.5 py-1 text-[11px] font-medium whitespace-nowrap shrink-0 cursor-pointer ${
                      selectedAnchorKey === item.key
                        ? 'bg-pink-500 text-white font-bold'
                        : 'bg-white/10 text-pink-200 hover:bg-white/15'
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
              </>
            )}

            {anchorOrganTab === 'face' && (
              <>
                <button
                  type="button"
                  onClick={() => onSelectAnchorKey(null)}
                  className={`min-h-[34px] rounded-lg px-2.5 py-1 text-[11px] font-semibold whitespace-nowrap shrink-0 cursor-pointer ${
                    selectedAnchorKey === null
                      ? 'bg-cyan-500 text-slate-950 font-bold'
                      : 'bg-white/10 text-slate-300 hover:bg-white/15'
                  }`}
                >
                  脸部整体
                </button>
                {[
                  { key: 'faceTop', label: '额顶' },
                  { key: 'faceTempleLeft', label: '左太阳穴' },
                  { key: 'faceTempleRight', label: '右太阳穴' },
                  { key: 'faceCheekLeft', label: '左脸颊' },
                  { key: 'faceCheekRight', label: '右脸颊' },
                  { key: 'chinJawLeft', label: '左下颌角' },
                  { key: 'chinLeft', label: '左下巴侧' },
                  { key: 'chinBottom', label: '下巴底' },
                  { key: 'chinRight', label: '右下巴侧' },
                  { key: 'chinJawRight', label: '右下颌角' },
                  ...fullLm.faceExtra.map((_, idx) => ({
                    key: `faceExtra:${idx}`,
                    label: `脸廓+${idx + 1}`,
                  })),
                ].map((item) => (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() => onSelectAnchorKey(item.key)}
                    className={`min-h-[34px] rounded-lg px-2.5 py-1 text-[11px] font-medium whitespace-nowrap shrink-0 cursor-pointer ${
                      selectedAnchorKey === item.key
                        ? 'bg-cyan-400 text-slate-950 font-bold'
                        : 'bg-white/10 text-cyan-200 hover:bg-white/15'
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
              </>
            )}

            {anchorOrganTab === 'body' && (() => {
              const bodyJointItems: Array<{ id: string; label: string }> = [
                { id: 'neck', label: 'Neck 颈' },
                { id: 'chest', label: 'Chest 胸' },
                { id: 'pelvis', label: 'Pelvis 骨盆' },
              ];
              if (bodyRig.partVisibility.leftArm) {
                bodyJointItems.push(
                  { id: 'l-shoulder-top', label: 'L上肩' },
                  { id: 'l-shoulder', label: 'L肩' },
                  { id: 'l-armpit', label: 'L腋下' },
                  { id: 'l-elbow', label: 'L肘' },
                  bodyDragMode === 'ik'
                    ? { id: 'ik-left', label: 'L IK腕' }
                    : { id: 'l-wrist', label: 'L腕' },
                );
                if (bodyDragMode !== 'ik') {
                  bodyJointItems.push({ id: 'l-palm', label: 'L手掌' });
                }
              }
              if (bodyRig.partVisibility.rightArm) {
                bodyJointItems.push(
                  { id: 'r-shoulder-top', label: 'R上肩' },
                  { id: 'r-shoulder', label: 'R肩' },
                  { id: 'r-armpit', label: 'R腋下' },
                  { id: 'r-elbow', label: 'R肘' },
                  bodyDragMode === 'ik'
                    ? { id: 'ik-right', label: 'R IK腕' }
                    : { id: 'r-wrist', label: 'R腕' },
                );
                if (bodyDragMode !== 'ik') {
                  bodyJointItems.push({ id: 'r-palm', label: 'R手掌' });
                }
              }
              if (bodyRig.anchors.leftLeg?.visible) {
                bodyJointItems.push(
                  { id: 'l-hip', label: 'L髋' },
                  { id: 'l-knee', label: 'L膝' },
                  { id: 'l-ankle', label: 'L踝' },
                  { id: 'l-foot', label: 'L脚' },
                );
              }
              if (bodyRig.anchors.rightLeg?.visible) {
                bodyJointItems.push(
                  { id: 'r-hip', label: 'R髋' },
                  { id: 'r-knee', label: 'R膝' },
                  { id: 'r-ankle', label: 'R踝' },
                  { id: 'r-foot', label: 'R脚' },
                );
              }
              return (
                <>
                  {bodyJointItems.map((item) => {
                    const active = selectedBodyAnchorId === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => onSelectBodyAnchorId?.(item.id)}
                        className={`min-h-[34px] rounded-lg px-2.5 py-1 text-[11px] font-semibold whitespace-nowrap shrink-0 cursor-pointer ${
                          active
                            ? 'bg-sky-500 text-white font-bold shadow-sm shadow-sky-500/30'
                            : 'bg-white/10 text-slate-300 hover:bg-white/15'
                        }`}
                      >
                        {item.label}
                      </button>
                    );
                  })}
                </>
              );
            })()}

            {anchorOrganTab === 'all' && (
              <>
                <button
                  type="button"
                  onClick={() => onSelectAnchorKey(null)}
                  className={`min-h-[34px] rounded-lg px-2.5 py-1 text-[11px] font-semibold whitespace-nowrap shrink-0 cursor-pointer ${
                    selectedAnchorKey === null ? 'bg-white/25 text-white' : 'bg-white/10 text-slate-300'
                  }`}
                >
                  全局模式
                </button>
                {ANCHOR_META.map((item) => (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() => onSelectAnchorKey(item.key)}
                    className={`min-h-[32px] rounded-lg px-2 py-1 text-[10.5px] font-medium whitespace-nowrap shrink-0 cursor-pointer ${
                      selectedAnchorKey === item.key
                        ? 'bg-sky-500 text-white font-bold'
                        : 'bg-white/10 text-slate-300 hover:bg-white/15'
                    }`}
                  >
                    {item.zh}
                  </button>
                ))}
              </>
            )}
          </div>
        </div>
    </>
  );
};
