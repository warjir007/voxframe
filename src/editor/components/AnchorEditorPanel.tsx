import React, { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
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
  Hand,
  Lock,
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
  Volume2,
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
  VISEME_EDGE_ANCHOR_LABELS,
  VISEME_TUNING_IDS,
} from '../../core/anchorStorage';
import {
  deriveDefaultArmpitPoint,
  deriveDefaultUpperArmEdgePoint,
} from '../../player/api/bodyRigEngine';
import { ORAL_VISEME_PRESETS, type OralDebugPoseParams } from '../../core/oralPresets';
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
} from '../../core/types';
import { clampTongueShapeConfig } from '../../core/dentalConfig';
import type { AnchorEditorPanelProps, AnchorEditorDerived } from './anchor-editor/types';
import { AnchorChips, AnchorNudgePad, AnchorFadeStrip } from './anchor-editor';
import { AnchorBeginnerPanel } from './anchor-editor/AnchorBeginnerPanel';
import { MobileSheet } from './anchor-editor/MobileSheet';
import { PhonemeAnchorWorkspace } from './anchor-editor/PhonemeAnchorWorkspace';
import {
  flushSharedPhonemeStore,
  useSharedPhonemeLibrary,
} from '../hooks/useSharedPhonemeLibrary';
import { ChevronDown } from 'lucide-react';
import {
  MouthRegion,
  FaceContourRegion,
  HairRegion,
  HeadTurnRegion,
  EyesRegion,
  BrowsRegion,
  ChinRegion,
  GlassesRegion,
  BodyRegion,
  RegionSkeleton,
  preloadAnchorRegion,
} from './anchor-editor/lazyRegions';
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

  const [regionSheetOpen, setRegionSheetOpen] = useState(false);
  const [eyeEditSide, setEyeEditSide] = useState<'left' | 'right'>('left');
  const [browEditSide, setBrowEditSide] = useState<'left' | 'right'>('left');

  // Beginner-first UI by default; the full existing workbench lives behind
  // "专业模式". The choice is remembered across sessions.
  const [uiMode, setUiMode] = useState<'simple' | 'pro'>(() => {
    try {
      return window.localStorage.getItem('voxframe-anchor-ui-mode') === 'pro' ? 'pro' : 'simple';
    } catch {
      return 'simple';
    }
  });
  useEffect(() => {
    try {
      window.localStorage.setItem('voxframe-anchor-ui-mode', uiMode);
    } catch {
      // Ignore private-mode / quota failures
    }
  }, [uiMode]);

  useEffect(() => {
    if (props.mouthEdgeEditMode && props.mouthEdgeEditMode !== 'off') {
      setUiMode('pro');
    }
  }, [props.mouthEdgeEditMode]);

  const sharedPhoneme = useSharedPhonemeLibrary();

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
  }> = [
    { id: 'mouth', label: '嘴巴', icon: Smile },
    { id: 'eyes', label: '眼睛', icon: Eye },
    { id: 'eyebrows', label: '眉毛', icon: Sparkles },
    { id: 'face', label: '脸部轮廓', icon: Shield },
    { id: 'hair', label: '头发', icon: Sparkles },
    { id: 'chin', label: '下巴/喉咙', icon: PersonStanding },
    { id: 'glasses', label: '眼镜', icon: Glasses },
    { id: 'body', label: '身体', icon: Hand },
    { id: 'all', label: '全部', icon: Crosshair },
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
  const subAnchorChipsDrag = useDragScroll<HTMLDivElement>();

  const activeTabLabel = organTabs.find((t) => t.id === anchorOrganTab)?.label ?? '';
  const isPhonemeWorkspace =
    (anchorOrganTab === 'mouth' || anchorOrganTab === 'all') &&
    props.mouthEdgeEditMode === 'phoneme';
  const isEdgeSculptActive =
    (anchorOrganTab === 'mouth' || anchorOrganTab === 'all') &&
    Boolean(props.mouthEdgeEditMode && props.mouthEdgeEditMode !== 'off');
  const activeEdgeSummaryLabel = (() => {
    if (!isEdgeSculptActive) return null;
    const t = sharedPhoneme.selectedEdgeTarget;
    const ptName =
      t.kind === 'canon'
        ? VISEME_EDGE_ANCHOR_LABELS[t.key]
        : `自定义唇边点`;
    if (props.mouthEdgeEditMode === 'phoneme') {
      const sym = sharedPhoneme.selectedEntry?.symbol ?? '音素';
      return `音素「${sym}」· ${ptName}`;
    }
    return `音素微调 · ${ptName}`;
  })();
  const selectedSummary =
    activeEdgeSummaryLabel
      ? {
          label: activeEdgeSummaryLabel,
          clear: () => sharedPhoneme.setSelectedEdgeTarget({ kind: 'canon', key: 'ul' }),
        }
      : anchorOrganTab === 'body' && selectedBodyAnchorId
        ? {
            label: BODY_JOINT_LABELS[selectedBodyAnchorId] || selectedBodyAnchorId,
            clear: () => onSelectBodyAnchorId?.(null),
          }
        : selectedAnchorKey
          ? {
              label: selectedMeta?.zh || getAnchorDisplayLabel(selectedAnchorKey),
              clear: () => onSelectAnchorKey(null),
            }
          : null;

  const handleHeaderPhonemeTest = () => {
    flushSharedPhonemeStore();
    if (isPlayingGeneratedAudio) {
      props.onStopPhonemeTestAudio?.();
      if (!props.onStopPhonemeTestAudio) onPlayStopSampleVoice();
      return;
    }
    const entry = sharedPhoneme.selectedEntry;
    const langSample =
      entry && entry.examples.length > 0
        ? entry.examples.join('，')
        : sharedPhoneme.testSentence.trim() ||
          '你好，我现在正在做音素口型测试！';
    if (props.onSpeakPhonemeTestText) {
      props.onSpeakPhonemeTestText(langSample);
    } else {
      onPlayStopSampleVoice();
    }
  };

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
          .anchor-editor-panel input[type='range'] { min-height: 28px; }
          .anchor-editor-panel input[type='range']::-webkit-slider-thumb {
            height: 18px; width: 18px; margin-top: -6px;
          }
          .anchor-editor-panel input[type='range']::-moz-range-thumb {
            height: 18px; width: 18px;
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
            {isPhonemeWorkspace ? '音素口型锚点精调' : '锚点精调工作台'}
          </span>
          {isPhonemeWorkspace && sharedPhoneme.selectedEntry && (
            <span className="inline-flex items-center gap-1 rounded bg-teal-400/20 border border-teal-400/40 px-1.5 py-0.5 font-mono text-[10.5px] font-bold text-teal-200 whitespace-nowrap">
              {sharedPhoneme.selectedEntry.symbol}
            </span>
          )}
          {(isLive || liveCallStatus !== 'idle') && (
            <span className="inline-flex items-center gap-1 rounded bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-300 whitespace-nowrap">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
              LIVE
            </span>
          )}
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          {isPhonemeWorkspace ? (
            <>
              <button
                type="button"
                disabled={isLive}
                onClick={handleHeaderPhonemeTest}
                title={isPlayingGeneratedAudio ? '停止当前音素语音测试' : '朗读当前音素例词或测试句，检验唇边锚点与口型效果'}
                className={`inline-flex min-h-[38px] items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-semibold whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-40 transition-colors ${
                  isPlayingGeneratedAudio
                    ? 'bg-rose-500 text-white hover:bg-rose-600'
                    : 'bg-sky-500 text-white hover:bg-sky-400'
                }`}
              >
                {isPlayingGeneratedAudio ? (
                  <Square className="h-3 w-3 fill-current" />
                ) : (
                  <Volume2 className="h-3.5 w-3.5" />
                )}
                <span>{isPlayingGeneratedAudio ? '停止测试' : '音素测试'}</span>
              </button>
              <button
                type="button"
                onClick={onToggleLoopAudio}
                title="循环播放测试语音"
                aria-pressed={loopAudio}
                className={`inline-flex min-h-[38px] items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-semibold whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                  loopAudio ? 'bg-amber-400 text-slate-950' : 'bg-white/10 text-slate-200 hover:bg-white/20'
                }`}
              >
                <Repeat className="h-3 w-3" />
                <span>循环</span>
              </button>
              <button
                type="button"
                onClick={() => props.onSetMouthEdgeEditMode?.('off')}
                title="返回常规面部/全身锚点精调工作台"
                className="inline-flex min-h-[38px] items-center gap-1 rounded-lg bg-white/10 px-2 py-1 text-[11px] font-semibold text-slate-200 hover:bg-white/20 whitespace-nowrap shrink-0 cursor-pointer transition-colors"
              >
                <Crosshair className="h-3 w-3" />
                <span>全身锚点</span>
              </button>
            </>
          ) : uiMode === 'pro' && (
            <>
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
            </>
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
          {!isPhonemeWorkspace && uiMode === 'pro' && (
            <button
              type="button"
              onClick={onResetToOrigin || onResetPresetAnchors}
              title="重置锚点与视角回到初始原点"
              className="inline-flex min-h-[44px] sm:min-h-[38px] items-center gap-1 rounded-lg bg-white/10 px-2 py-1 text-[11px] font-semibold text-slate-200 hover:bg-white/20 whitespace-nowrap shrink-0 cursor-pointer transition-colors"
            >
              <RotateCcw className="h-3 w-3" />
              <span>重置原点</span>
            </button>
          )}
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

      {!isPhonemeWorkspace && (
        <>
          {/* Beginner / Professional mode switch (visible on every screen size) */}
          <div
            style={{
              paddingLeft: 'max(0.5rem, env(safe-area-inset-left))',
              paddingRight: 'max(0.5rem, env(safe-area-inset-right))',
            }}
            className="flex items-center justify-between gap-1.5 border-b border-white/10 bg-slate-950/80 py-1 sm:py-2 shrink-0"
          >
            <div className="flex items-center gap-1 sm:gap-1.5">
              <span className="hidden sm:inline text-[10.5px] text-slate-400">界面</span>
              <button
                type="button"
                onClick={() => setUiMode('simple')}
                aria-pressed={uiMode === 'simple'}
                className={`min-h-[28px] sm:min-h-[36px] rounded-md sm:rounded-lg px-2 sm:px-3 text-[10.5px] sm:text-[11.5px] font-semibold cursor-pointer touch-manipulation ${
                  uiMode === 'simple'
                    ? 'bg-sky-500 text-white shadow-sm shadow-sky-500/30'
                    : 'bg-white/10 text-slate-300 hover:bg-white/20'
                }`}
              >
                新手模式
              </button>
              <button
                type="button"
                onClick={() => setUiMode('pro')}
                aria-pressed={uiMode === 'pro'}
                className={`min-h-[28px] sm:min-h-[36px] rounded-md sm:rounded-lg px-2 sm:px-3 text-[10.5px] sm:text-[11.5px] font-semibold cursor-pointer touch-manipulation ${
                  uiMode === 'pro'
                    ? 'bg-sky-500 text-white shadow-sm shadow-sky-500/30'
                    : 'bg-white/10 text-slate-300 hover:bg-white/20'
                }`}
              >
                专业模式
              </button>
            </div>
            <span className="hidden sm:block min-w-0 truncate text-right text-[10.5px] text-slate-500">
              {uiMode === 'simple' ? '常用操作，一步步来' : '按部位编辑锚点'}
            </span>
            <button
              type="button"
              onClick={() => setRegionSheetOpen(true)}
              aria-haspopup="dialog"
              className="ml-auto inline-flex min-h-[28px] shrink-0 items-center gap-1 rounded-md bg-sky-500/20 px-2 text-[11px] font-bold text-sky-200 cursor-pointer touch-manipulation sm:hidden"
            >
              {activeTabLabel}
              <ChevronDown className="h-3 w-3" />
            </button>
          </div>
          <MobileSheet open={regionSheetOpen} title="选择编辑部位" onClose={() => setRegionSheetOpen(false)}>
            <div className="grid grid-cols-3 gap-1.5 py-1" role="tablist" aria-label="编辑部位">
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
                    onClick={() => { onSelectOrganTab(tab.id); setRegionSheetOpen(false); }}
                    onTouchStart={() => preloadAnchorRegion(tab.id)}
                    className={`flex min-h-[44px] flex-col items-center justify-center gap-0.5 rounded-lg border px-1 py-1.5 text-[11px] font-semibold cursor-pointer touch-manipulation ${active ? 'border-sky-300/70 bg-sky-500 text-white' : 'border-white/10 bg-white/5 text-slate-200'}`}
                  >
                    <Icon className="h-3.5 w-3.5 shrink-0" />
                    {tab.label}
                  </button>
                );
              })}
            </div>
          </MobileSheet>

          {uiMode === 'simple' && (
            <div
              style={{ paddingLeft: 'max(0.5rem, env(safe-area-inset-left))' }}
              className="hidden sm:block shrink-0 pt-2 text-[10.5px] font-medium text-slate-400"
            >
              ① 先选你想改的部位
            </div>
          )}

          {/* Organ tabs as a compact 5-col wrapped grid */}
          <div
            role="tablist"
            aria-label="编辑部位"
            style={{
              paddingLeft: 'max(0.5rem, env(safe-area-inset-left))',
              paddingRight: 'max(0.5rem, env(safe-area-inset-right))',
            }}
            className="hidden sm:grid grid-cols-5 gap-1.5 border-b border-white/10 bg-slate-950/70 py-2 shrink-0"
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
                  onPointerEnter={() => preloadAnchorRegion(tab.id)}
                  onTouchStart={() => preloadAnchorRegion(tab.id)}
                  onFocus={() => preloadAnchorRegion(tab.id)}
                  className={`flex min-h-[36px] sm:min-h-[46px] w-full flex-col items-center justify-center gap-0.5 rounded-lg sm:rounded-xl border px-0.5 py-1 sm:px-1.5 sm:py-1.5 text-center text-[9.5px] sm:text-[11.5px] font-semibold leading-tight transition-colors cursor-pointer touch-manipulation active:scale-[0.98] ${
                    active
                      ? 'border-sky-300/70 bg-sky-500 text-white shadow-sm shadow-sky-500/30'
                      : 'border-white/10 bg-white/5 text-slate-300 hover:bg-white/10 hover:text-white active:bg-white/15'
                  }`}
                >
                  <Icon className={`h-3 w-3 sm:h-3.5 sm:w-3.5 shrink-0 ${active ? 'opacity-100' : 'text-slate-400'}`} />
                  <span className="truncate max-w-full">{tab.label}</span>
                </button>
              );
            })}
          </div>
        </>
      )}

      {isPhonemeWorkspace ? (
        <div
          aria-live="polite"
          style={{
            paddingLeft: 'max(0.5rem, env(safe-area-inset-left))',
            paddingRight: 'max(0.5rem, env(safe-area-inset-right))',
          }}
          className="flex min-h-[32px] sm:min-h-[38px] shrink-0 items-center justify-between gap-2 border-b border-teal-500/25 bg-teal-950/35 py-1 text-[10.5px] sm:text-[11.5px]"
        >
          <div className="flex min-w-0 items-center gap-1.5">
            {canUndo && (
              <span
                title="本轮已有修改，可用撤销回退"
                className="h-2 w-2 shrink-0 rounded-full bg-amber-400"
              />
            )}
            <Crosshair className="h-3.5 w-3.5 shrink-0 text-teal-300" />
            <span className="min-w-0 truncate font-bold text-teal-100">
              {activeEdgeSummaryLabel ?? '音素唇边锚点'}
            </span>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={handleHeaderPhonemeTest}
              disabled={isLive}
              className="inline-flex min-h-[26px] items-center gap-1 rounded-md bg-sky-500/25 px-2 text-[10px] font-semibold text-sky-200 hover:bg-sky-500/40 cursor-pointer lg:hidden disabled:opacity-40"
            >
              <Volume2 className="h-3 w-3" />
              {isPlayingGeneratedAudio ? '停止' : '音素测试'}
            </button>
            <button
              type="button"
              onClick={() => props.onSetMouthEdgeEditMode?.('off')}
              className="inline-flex min-h-[26px] items-center rounded-md bg-white/10 px-2 text-[10px] font-semibold text-slate-300 hover:bg-white/20 cursor-pointer"
            >
              切换全身锚点
            </button>
          </div>
        </div>
      ) : uiMode === 'pro' && (
      <>
      {/* Always-visible selected-anchor summary (stays put while the
          controls below scroll; primary actions live in the app top bar
          on mobile and the header above on desktop). */}
      <div
        aria-live="polite"
        style={{
          paddingLeft: 'max(0.5rem, env(safe-area-inset-left))',
          paddingRight: 'max(0.5rem, env(safe-area-inset-right))',
        }}
        className="flex min-h-[30px] sm:min-h-[40px] shrink-0 items-center gap-1.5 sm:gap-2 border-b border-white/10 bg-slate-950/50 py-0.5 sm:py-1 text-[10.5px] sm:text-[11.5px]"
      >
        {canUndo && (
          <span
            title="本轮已有修改，可用撤销回退"
            className="h-1.5 w-1.5 sm:h-2 sm:w-2 shrink-0 rounded-full bg-amber-400"
          />
        )}
        {selectedSummary ? (
          <>
            <Crosshair className="h-3 w-3 sm:h-3.5 sm:w-3.5 shrink-0 text-sky-400" />
            <span className="min-w-0 truncate font-bold text-sky-200">{selectedSummary.label}</span>
            {selectionLocked && (
              <span className="inline-flex shrink-0 items-center gap-0.5 rounded bg-amber-400/20 px-1.5 py-0.5 text-[9.5px] sm:text-[10px] font-bold text-amber-300">
                <Lock className="h-2.5 w-2.5 sm:h-3 sm:w-3" />
                已锁定
              </span>
            )}
            <button
              type="button"
              onClick={selectedSummary.clear}
              className="ml-auto inline-flex min-h-[24px] sm:min-h-[34px] shrink-0 items-center rounded-md sm:rounded-lg bg-white/10 px-2 sm:px-2.5 text-[10px] sm:text-[11px] font-semibold text-slate-200 hover:bg-white/20 active:bg-white/25 cursor-pointer touch-manipulation"
            >
              取消选择
            </button>
          </>
        ) : (
          <>
            <span className="min-w-0 truncate text-slate-300">
              当前：<span className="font-bold text-slate-100">{activeTabLabel}整体</span>
              <span className="hidden sm:inline text-slate-500"> · 点选下方锚点可精细微调</span>
            </span>
          </>
        )}
      </div>
      </>
      )}

      {/* Independently Scrollable Workbench Content */}
      <div
        role="region"
        aria-label={isPhonemeWorkspace ? '音素口型锚点编辑控件' : '锚点编辑控件'}
        style={{
          paddingLeft: 'max(0.5rem, env(safe-area-inset-left))',
          paddingRight: 'max(0.5rem, env(safe-area-inset-right))',
          paddingBottom: 'calc(1.25rem + env(safe-area-inset-bottom))',
        }}
        className="anchor-editor-scroll flex-1 min-h-0 overflow-y-auto overscroll-contain py-1.5 sm:py-2.5 space-y-2 sm:space-y-2.5"
      >
        {isPhonemeWorkspace ? (
          <PhonemeAnchorWorkspace {...props} {...derived} />
        ) : uiMode === 'simple' ? (
          <AnchorBeginnerPanel {...props} {...derived} />
        ) : (
        <>
        {/* 1) Sub-Anchor Selector Chips */}
        <AnchorChips {...props} {...derived} />
        {/* 2) Precision D-Pad & Selected Anchor Status */}
        <AnchorNudgePad {...props} {...derived} />
        {/* 3) Visual Clarity / Fade Strip */}
        <AnchorFadeStrip {...props} {...derived} />
        {/* 4) Organ-Specific Controls — one module per body part （不同部位） */}
        {/* Only the active region mounts (and its chunk loads on demand);
            'all' mounts the five regions that render under it. */}
        <Suspense fallback={<RegionSkeleton />}>
          {(anchorOrganTab === 'mouth' || anchorOrganTab === 'all') && (
            <MouthRegion {...props} {...derived} />
          )}
          {(anchorOrganTab === 'face' || anchorOrganTab === 'all') && (
            <FaceContourRegion {...props} {...derived} />
          )}
          {(anchorOrganTab === 'hair' || anchorOrganTab === 'all') && (
            <HairRegion {...props} {...derived} />
          )}
          <HeadTurnRegion {...props} {...derived} />
          {(anchorOrganTab === 'eyes' || anchorOrganTab === 'all') && (
            <EyesRegion {...props} {...derived} />
          )}
          {(anchorOrganTab === 'eyebrows' || anchorOrganTab === 'all') && (
            <BrowsRegion {...props} {...derived} />
          )}
          {anchorOrganTab === 'chin' && <ChinRegion {...props} {...derived} />}
          {anchorOrganTab === 'glasses' && <GlassesRegion {...props} {...derived} />}
          {anchorOrganTab === 'body' && <BodyRegion {...props} {...derived} />}
        </Suspense>
        </>
        )}
      </div>
    </div>
  );
});
