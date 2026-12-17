import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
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
} from '../lib/anchorStorage';
import {
  deriveDefaultArmpitPoint,
  deriveDefaultUpperArmEdgePoint,
} from '../lib/bodyRigEngine';
import { ORAL_VISEME_PRESETS, type OralDebugPoseParams } from '../lib/oralPresets';
import { ANCHOR_META, type AnchorOrganTab } from '../lib/anchorTransforms';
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
} from '../types';
import { clampTongueShapeConfig } from '../lib/dentalConfig';
import type { AnchorEditorPanelProps, AnchorEditorDerived } from './anchor-editor/types';
import {
  AnchorChips,
  AnchorNudgePad,
  AnchorFadeStrip,
  MouthRegion,
  FaceContourRegion,
  HairRegion,
  HeadTurnRegion,
  EyesRegion,
  BrowsRegion,
  ChinRegion,
  GlassesRegion,
  BodyRegion,
} from './anchor-editor';
import {
  BODY_JOINT_LABELS,
  getAnchorDisplayLabel,
  resolveAnySelectedAnchorPoint,
  resolveBodyJointPoint,
  useDragScroll,
} from './anchor-editor/shared';

export type { AnchorEditorPanelProps } from './anchor-editor/types';

/** Anchor editor shell: header, organ tabs, derived state, and composition
 *  of per-region sections from ./anchor-editor (one module per body part). */
export const AnchorEditorPanel: React.FC<AnchorEditorPanelProps> = React.memo((props) => {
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

  const [eyeEditSide, setEyeEditSide] = useState<'left' | 'right'>('left');
  const [browEditSide, setBrowEditSide] = useState<'left' | 'right'>('left');

  const fullLm = useMemo(() => resolveFullLandmarks(landmarks), [landmarks]);
  const lipPairSummary = useMemo(() => getCoincidentLipPairsSummary(fullLm), [fullLm]);
  const effectiveEyeSide: 'both' | 'left' | 'right' =
    landmarks.syncBothEyes !== false
      ? 'both'
      : anchorNudgeTarget === 'leftEye'
        ? 'left'
        : anchorNudgeTarget === 'rightEye'
          ? 'right'
          : 'both';
  const activeEyeCfg = getEyeCustomConfig(
    landmarks,
    effectiveEyeSide === 'right' ? 'right' : 'left'
  );
  const isNativeLid = (activeEyeCfg.eyeRenderMode ?? 'overlay') === 'native-lid';

  const selectedPt = selectedAnchorKey ? resolveAnySelectedAnchorPoint(landmarks, selectedAnchorKey) : undefined;
  const selectedMeta = selectedAnchorKey
    ? ANCHOR_META.find((m) => m.key === selectedAnchorKey)
    : undefined;
  const selectedBodyPt =
    anchorOrganTab === 'body' && selectedBodyAnchorId
      ? resolveBodyJointPoint(bodyRig, selectedBodyAnchorId)
      : undefined;

  const organTabs: Array<{
    id: AnchorOrganTab;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    activeCls: string;
    idleIconCls: string;
  }> = [
    { id: 'mouth', label: '嘴巴', icon: Smile, activeCls: 'bg-emerald-500 text-white shadow-sm shadow-emerald-500/30', idleIconCls: 'text-emerald-400' },
    { id: 'eyes', label: '眼睛', icon: Eye, activeCls: 'bg-sky-500 text-white shadow-sm shadow-sky-500/30', idleIconCls: 'text-sky-400' },
    { id: 'eyebrows', label: '眉毛', icon: Sparkles, activeCls: 'bg-indigo-500 text-white shadow-sm shadow-indigo-500/30', idleIconCls: 'text-indigo-400' },
    { id: 'face', label: '脸部轮廓', icon: Shield, activeCls: 'bg-cyan-500 text-slate-950 font-bold shadow-sm shadow-cyan-500/30', idleIconCls: 'text-cyan-400' },
    { id: 'hair', label: '头发', icon: Sparkles, activeCls: 'bg-pink-500 text-white shadow-sm shadow-pink-500/30', idleIconCls: 'text-pink-400' },
    { id: 'chin', label: '下巴/喉咙', icon: PersonStanding, activeCls: 'bg-purple-500 text-white shadow-sm shadow-purple-500/30', idleIconCls: 'text-purple-400' },
    { id: 'glasses', label: '眼镜', icon: Glasses, activeCls: 'bg-amber-500 text-slate-950 font-bold shadow-sm shadow-amber-500/30', idleIconCls: 'text-amber-400' },
    { id: 'body', label: '身体', icon: Hand, activeCls: 'bg-rose-500 text-white shadow-sm shadow-rose-500/30', idleIconCls: 'text-rose-400' },
    { id: 'all', label: '全部', icon: Crosshair, activeCls: 'bg-white/25 text-white', idleIconCls: 'text-slate-300' },
  ];

  const scleraHex = activeEyeCfg.scleraColor ?? 'auto';
  const lidHex = activeEyeCfg.eyelidColor ?? 'auto';
  const irisHex = activeEyeCfg.irisColor ?? 'auto';
  const scleraPickerVal =
    scleraHex !== 'auto' && /^#[0-9a-fA-F]{6}$/.test(scleraHex) ? scleraHex : '#ffffff';
  const lidPickerVal =
    lidHex !== 'auto' && /^#[0-9a-fA-F]{6}$/.test(lidHex) ? lidHex : '#e4b398';
  const irisPickerVal =
    irisHex !== 'auto' && /^#[0-9a-fA-F]{6}$/.test(irisHex) ? irisHex : '#3d2419';

  const leftEyeCnt = getEyeContourAnchorCount(landmarks, 'left');
  const rightEyeCnt = getEyeContourAnchorCount(landmarks, 'right');
  const leftHiddenLidCnt = getHiddenLidAnchorCount(landmarks, 'left');
  const rightHiddenLidCnt = getHiddenLidAnchorCount(landmarks, 'right');
  const leftBrowCnt = getBrowAnchorCount(landmarks, 'left');
  const rightBrowCnt = getBrowAnchorCount(landmarks, 'right');

  const eyeSizeSide: 'both' | 'left' | 'right' =
    landmarks.syncBothEyes !== false
      ? 'both'
      : anchorNudgeTarget === 'leftEye'
        ? 'left'
        : anchorNudgeTarget === 'rightEye'
          ? 'right'
          : 'both';
  const eyeRadiusNorm =
    anchorNudgeTarget === 'leftEye'
      ? getEyeNormalizedRadius(landmarks, 'left')
      : anchorNudgeTarget === 'rightEye'
        ? getEyeNormalizedRadius(landmarks, 'right')
        : (getEyeNormalizedRadius(landmarks, 'left') + getEyeNormalizedRadius(landmarks, 'right')) * 0.5;
  const irisScaleVal =
    anchorNudgeTarget === 'leftEye'
      ? getEyeIrisScale(landmarks, 'left')
      : anchorNudgeTarget === 'rightEye'
        ? getEyeIrisScale(landmarks, 'right')
        : (getEyeIrisScale(landmarks, 'left') + getEyeIrisScale(landmarks, 'right')) * 0.5;

  const desktopHeaderDrag = useDragScroll<HTMLDivElement>();
  const organTabsDrag = useDragScroll<HTMLDivElement>();
  const subAnchorChipsDrag = useDragScroll<HTMLDivElement>();

  // Keep the active organ tab visible in the horizontally scrolling tab bar.
  useEffect(() => {
    const bar = organTabsDrag.ref.current;
    const el = bar?.querySelector<HTMLElement>(`[data-organ-tab="${anchorOrganTab}"]`);
    if (!bar || !el) return;
    const left = el.offsetLeft - bar.clientWidth / 2 + el.clientWidth / 2;
    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    bar.scrollTo({ left: Math.max(0, left), behavior: reduceMotion ? 'auto' : 'smooth' });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [anchorOrganTab]);

  const activeTabLabel = organTabs.find((t) => t.id === anchorOrganTab)?.label ?? '';
  const selectedSummary =
    anchorOrganTab === 'body' && selectedBodyAnchorId
      ? {
          label: BODY_JOINT_LABELS[selectedBodyAnchorId] || selectedBodyAnchorId,
          pt: selectedBodyPt,
          clear: () => onSelectBodyAnchorId?.(null),
        }
      : selectedAnchorKey
        ? {
            label: selectedMeta?.zh || getAnchorDisplayLabel(selectedAnchorKey),
            pt: selectedPt,
            clear: () => onSelectAnchorKey(null),
          }
        : null;

  const derived: AnchorEditorDerived = {
    fullLm, lipPairSummary, effectiveEyeSide, activeEyeCfg, isNativeLid,
    selectedPt, selectedMeta, selectedBodyPt,
    scleraHex, lidHex, irisHex, scleraPickerVal, lidPickerVal, irisPickerVal,
    leftEyeCnt, rightEyeCnt, leftHiddenLidCnt, rightHiddenLidCnt,
    leftBrowCnt, rightBrowCnt, eyeSizeSide, eyeRadiusNorm, irisScaleVal,
    eyeEditSide, setEyeEditSide, browEditSide, setBrowEditSide, subAnchorChipsDrag,
  };

  return (
    <div
      onPointerDown={(e) => e.stopPropagation()}
      className="anchor-editor-panel flex h-full min-h-0 flex-col bg-slate-900 text-xs text-slate-100"
    >
      <style>{`
        .anchor-editor-panel { -webkit-tap-highlight-color: transparent; }
        .anchor-editor-panel button:focus-visible,
        .anchor-editor-panel input:focus-visible,
        .anchor-editor-panel [tabindex]:focus-visible {
          outline: 2px solid #38bdf8; outline-offset: 2px;
        }
        .anchor-editor-panel input[type='range'] { min-height: 32px; }
        .anchor-editor-panel input[type='range']::-webkit-slider-runnable-track {
          background-color: rgba(255,255,255,0.18);
        }
        .anchor-editor-panel input[type='range']::-moz-range-track {
          background-color: rgba(255,255,255,0.18);
        }
        @media (pointer: coarse) {
          .anchor-editor-panel input[type='range'] { min-height: 40px; }
          .anchor-editor-panel input[type='range']::-webkit-slider-thumb {
            height: 26px; width: 26px; margin-top: -10px;
          }
          .anchor-editor-panel input[type='range']::-moz-range-thumb {
            height: 26px; width: 26px;
          }
        }
        .anchor-editor-scroll { scrollbar-width: thin; scrollbar-color: rgba(255,255,255,0.25) transparent; }
        .anchor-editor-scroll::-webkit-scrollbar { width: 6px; height: 6px; }
        .anchor-editor-scroll::-webkit-scrollbar-thumb { background: rgba(255,255,255,0.22); border-radius: 9999px; }
      `}</style>
      {/* Desktop Header Bar (mobile uses top studio bar above the portrait stage) */}
      <div
        ref={desktopHeaderDrag.ref}
        onPointerDown={desktopHeaderDrag.onPointerDown}
        onClickCapture={desktopHeaderDrag.onClickCapture}
        className="hidden lg:flex items-center justify-between gap-2 border-b border-white/10 bg-slate-950/90 px-3.5 py-2.5 shrink-0 overflow-x-auto no-scrollbar cursor-grab select-none"
      >
        <div className="flex items-center gap-2 shrink-0">
          <span className="text-sm font-bold tracking-tight text-white whitespace-nowrap">
            锚点精调工作台
          </span>
          {(isLive || liveCallStatus !== 'idle') && (
            <span className="inline-flex items-center gap-1 rounded bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-300 whitespace-nowrap">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
              LIVE
            </span>
          )}
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={onPlayStopSampleVoice}
            title={isPlayingGeneratedAudio ? '停止示例语音' : '播放示例语音预览口型'}
            className={`inline-flex min-h-[44px] sm:min-h-[38px] items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-semibold whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
              isPlayingGeneratedAudio
                ? 'bg-rose-500 text-white hover:bg-rose-600'
                : 'bg-emerald-500 text-slate-950 hover:bg-emerald-400'
            }`}
          >
            {isPlayingGeneratedAudio ? (
              <Square className="h-3 w-3 fill-current" />
            ) : (
              <Play className="h-3 w-3 fill-current" />
            )}
            <span>{isPlayingGeneratedAudio ? '停止示例' : '示例语音'}</span>
          </button>
          <button
            type="button"
            onClick={onToggleLoopAudio}
            title="循环播放示例语音"
            aria-pressed={loopAudio}
            className={`inline-flex min-h-[44px] sm:min-h-[38px] items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-semibold whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
              loopAudio ? 'bg-amber-400 text-slate-950' : 'bg-white/10 text-slate-200 hover:bg-white/20'
            }`}
          >
            <Repeat className="h-3 w-3" />
            <span>循环</span>
          </button>
          {onToggleFreezeImageSway && (
            <button
              type="button"
              onClick={onToggleFreezeImageSway}
              aria-pressed={freezeImageSway}
              title="在锚点编辑时一键禁止图片摆动（不影响口型预览）"
              className={`inline-flex min-h-[44px] sm:min-h-[38px] items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-semibold whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                freezeImageSway
                  ? 'bg-amber-400 text-slate-950 font-bold ring-1 ring-amber-200/70'
                  : 'bg-white/10 text-slate-200 hover:bg-white/20'
              }`}
            >
              {freezeImageSway ? <Lock className="h-3 w-3" /> : <Pause className="h-3 w-3" />}
              <span>{freezeImageSway ? '已禁摆动' : '禁止摆动'}</span>
            </button>
          )}
          {onToggleShowMeshOverlay && (
            <button
              type="button"
              onClick={onToggleShowMeshOverlay}
              aria-pressed={showMeshOverlay}
              title="在编辑锚点时实时显示面部/眼睑/嘴唇/手臂网格形变"
              className={`inline-flex min-h-[44px] sm:min-h-[38px] items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-semibold whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                showMeshOverlay
                  ? 'bg-cyan-400 text-slate-950 font-bold ring-1 ring-cyan-200/70'
                  : 'bg-white/10 text-slate-200 hover:bg-white/20'
              }`}
            >
              <Grid3x3 className="h-3 w-3" />
              <span>网格形变</span>
            </button>
          )}
          {onTogglePreviewSpeakingDeform && (
            <button
              type="button"
              onClick={onTogglePreviewSpeakingDeform}
              aria-pressed={previewSpeakingDeform}
              title="循环驱动说话口型与眨眼动作，配合网格形变实时检验锚点效果"
              className={`inline-flex min-h-[44px] sm:min-h-[38px] items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-semibold whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                previewSpeakingDeform
                  ? 'bg-emerald-400 text-slate-950 font-bold ring-1 ring-emerald-200/70'
                  : 'bg-white/10 text-slate-200 hover:bg-white/20'
              }`}
            >
              <Mic className="h-3 w-3" />
              <span>{previewSpeakingDeform ? '停口型测试' : '口型测试'}</span>
            </button>
          )}
          {onImportAvatarJson && (
            <button
              type="button"
              onClick={onImportAvatarJson}
              title="从本地导入 avatar.json 配置文件并应用到当前角色"
              className="inline-flex min-h-[44px] sm:min-h-[38px] items-center gap-1 rounded-lg bg-white/10 px-2.5 py-1 text-[11px] font-semibold text-slate-200 hover:bg-white/20 whitespace-nowrap shrink-0 cursor-pointer transition-colors"
            >
              <FileUp className="h-3 w-3" />
              <span>导入Json</span>
            </button>
          )}
          <button
            type="button"
            onClick={onUndo}
            disabled={!canUndo}
            title="撤销当前操作 (Ctrl+Z)"
            className="inline-flex min-h-[44px] sm:min-h-[38px] items-center gap-1 rounded-lg bg-white/10 px-2 py-1 text-[11px] font-semibold text-slate-200 hover:bg-white/20 disabled:opacity-35 disabled:cursor-not-allowed whitespace-nowrap shrink-0 cursor-pointer transition-colors"
          >
            <Undo2 className="h-3 w-3" />
            <span>撤销</span>
          </button>
          <button
            type="button"
            onClick={onRedo}
            disabled={!canRedo}
            title="重做操作 (Ctrl+Y / Shift+Ctrl+Z)"
            className="inline-flex min-h-[44px] sm:min-h-[38px] items-center gap-1 rounded-lg bg-white/10 px-2 py-1 text-[11px] font-semibold text-slate-200 hover:bg-white/20 disabled:opacity-35 disabled:cursor-not-allowed whitespace-nowrap shrink-0 cursor-pointer transition-colors"
          >
            <Redo2 className="h-3 w-3" />
            <span>重做</span>
          </button>
          <button
            type="button"
            onClick={onResetToOrigin || onResetPresetAnchors}
            title="重置锚点与视角回到初始原点"
            className="inline-flex min-h-[44px] sm:min-h-[38px] items-center gap-1 rounded-lg bg-white/10 px-2 py-1 text-[11px] font-semibold text-slate-200 hover:bg-white/20 whitespace-nowrap shrink-0 cursor-pointer transition-colors"
          >
            <RotateCcw className="h-3 w-3" />
            <span>重置原点</span>
          </button>
          <button
            type="button"
            onClick={props.onSaveAnchorConfig}
            title="保存当前锚点配置"
            className={`inline-flex min-h-[44px] sm:min-h-[38px] items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-semibold text-white whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
              props.anchorSaveNotice
                ? 'bg-emerald-600 hover:bg-emerald-500 ring-1 ring-emerald-300/60'
                : 'bg-blue-600 hover:bg-blue-500'
            }`}
          >
            {props.anchorSaveNotice ? (
              <>
                <Check className="h-3.5 w-3.5" />
                <span>已保存</span>
              </>
            ) : (
              <>
                <Save className="h-3 w-3" />
                <span>保存</span>
              </>
            )}
          </button>
          <button
            type="button"
            onClick={onDoneEditing}
            title="完成锚点编辑"
            className="inline-flex min-h-[44px] sm:min-h-[38px] items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-emerald-500 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Check className="h-3.5 w-3.5" />
            <span>完成</span>
          </button>
        </div>
      </div>

      {props.anchorSaveNotice && (
        <div className="flex items-center justify-between gap-2 border-b border-emerald-500/30 bg-emerald-500/15 px-3 py-1.5 text-[11px] font-semibold text-emerald-200 shrink-0">
          <span className="inline-flex items-center gap-1.5 truncate">
            <Check className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
            <span className="truncate">{props.anchorSaveNotice}</span>
          </span>
        </div>
      )}

      {/* Sticky Organ Navigation Tabs (Thumb-friendly >=42px horizontal strip) */}
      <div
        ref={organTabsDrag.ref}
        onPointerDown={organTabsDrag.onPointerDown}
        onClickCapture={organTabsDrag.onClickCapture}
        role="tablist"
        aria-label="编辑部位"
        style={{
          paddingLeft: 'max(0.625rem, env(safe-area-inset-left))',
          paddingRight: 'max(0.625rem, env(safe-area-inset-right))',
        }}
        className="flex items-center gap-1.5 overflow-x-auto no-scrollbar border-b border-white/10 bg-slate-950/70 py-2 shrink-0 cursor-grab select-none touch-pan-x overscroll-x-contain"
      >
        {organTabs.map((tab) => {
          const active = anchorOrganTab === tab.id;
          const Icon = tab.icon;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={active}
              data-organ-tab={tab.id}
              title={`编辑${tab.label}锚点`}
              onClick={() => onSelectOrganTab(tab.id)}
              className={`inline-flex min-h-[44px] sm:min-h-[38px] items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-[12.5px] font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer touch-manipulation active:scale-[0.98] ${
                active
                  ? `${tab.activeCls} ring-1 ring-white/50`
                  : 'bg-white/5 text-slate-300 hover:bg-white/10 hover:text-white active:bg-white/15'
              }`}
            >
              <Icon className={`h-3.5 w-3.5 ${active ? 'opacity-100' : tab.idleIconCls}`} />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* Always-visible selected-anchor summary (stays put while the
          controls below scroll; primary actions live in the app top bar
          on mobile and the header above on desktop). */}
      <div
        aria-live="polite"
        style={{
          paddingLeft: 'max(0.75rem, env(safe-area-inset-left))',
          paddingRight: 'max(0.75rem, env(safe-area-inset-right))',
        }}
        className="flex min-h-[40px] shrink-0 items-center gap-2 border-b border-white/10 bg-slate-950/50 py-1 text-[11.5px]"
      >
        {canUndo && (
          <span
            title="本轮已有修改，可用撤销回退"
            className="h-2 w-2 shrink-0 rounded-full bg-amber-400"
          />
        )}
        {selectedSummary ? (
          <>
            <Crosshair className="h-3.5 w-3.5 shrink-0 text-sky-400" />
            <span className="min-w-0 truncate font-bold text-sky-200">{selectedSummary.label}</span>
            {selectionLocked && (
              <span className="inline-flex shrink-0 items-center gap-0.5 rounded bg-amber-400/20 px-1.5 py-0.5 text-[10px] font-bold text-amber-300">
                <Lock className="h-3 w-3" />
                已锁定
              </span>
            )}
            {selectedSummary.pt && (
              <span className="shrink-0 font-mono text-[11px] tabular-nums text-slate-400">
                x {selectedSummary.pt.x.toFixed(1)} · y {selectedSummary.pt.y.toFixed(1)}
              </span>
            )}
            <button
              type="button"
              onClick={selectedSummary.clear}
              className="ml-auto inline-flex min-h-[36px] shrink-0 items-center rounded-lg bg-white/10 px-2.5 font-semibold text-slate-200 hover:bg-white/20 active:bg-white/25 cursor-pointer touch-manipulation"
            >
              取消选择
            </button>
          </>
        ) : (
          <>
            <span className="min-w-0 truncate text-slate-300">
              当前：<span className="font-bold text-slate-100">{activeTabLabel}整体</span>
              <span className="text-slate-500"> · 点选下方锚点可精细微调</span>
            </span>
            <span className="ml-auto shrink-0 font-mono text-[11px] tabular-nums text-slate-400">
              步长 {nudgeStep}px
            </span>
          </>
        )}
      </div>

      {/* Independently Scrollable Workbench Content */}
      <div
        role="region"
        aria-label="锚点编辑控件"
        style={{
          paddingLeft: 'max(0.75rem, env(safe-area-inset-left))',
          paddingRight: 'max(0.75rem, env(safe-area-inset-right))',
          paddingBottom: 'calc(1.5rem + env(safe-area-inset-bottom))',
        }}
        className="anchor-editor-scroll flex-1 min-h-0 overflow-y-auto overscroll-contain py-2.5 space-y-2.5"
      >
        {/* 1) Sub-Anchor Selector Chips */}
        <AnchorChips {...props} {...derived} />
        {/* 2) Precision D-Pad & Selected Anchor Status */}
        <AnchorNudgePad {...props} {...derived} />
        {/* 3) Visual Clarity / Fade Strip */}
        <AnchorFadeStrip {...props} {...derived} />
        {/* 4) Organ-Specific Controls — one module per body part （不同部位） */}
        <MouthRegion {...props} {...derived} />
        <FaceContourRegion {...props} {...derived} />
        <HairRegion {...props} {...derived} />
        <HeadTurnRegion {...props} {...derived} />
        <EyesRegion {...props} {...derived} />
        <BrowsRegion {...props} {...derived} />
        <ChinRegion {...props} {...derived} />
        <GlassesRegion {...props} {...derived} />
        <BodyRegion {...props} {...derived} />
      </div>
    </div>
  );
});
