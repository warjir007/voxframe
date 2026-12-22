// Mobile slim top header shown while editing anchors.
// Split from App.tsx (behaviour-preserving modularization); JSX moved verbatim,
// former App locals arrive as props.
import { useState, type Dispatch, type SetStateAction } from 'react';
import { MobileSheet } from '../components/anchor-editor/MobileSheet';
import { type SubtitleStyle } from '../../player/api/subtitleEngine';
import { type VoiceTimbreSettings } from '../../core/voiceTimbre';
import {
  type AvatarExpression,
  type AvatarVfxMode,
  type BackdropMode,
  type BodyMotionMode,
  type BodyRigState,
  type DefaultLanguage,
  type DentalArchConfig,
  type EmotionOcularConfigMap,
  type FaceLandmarks,
  type MouthExpressiveConfig,
  type MouthPerspectiveConfig,
  type MouthStyle,
  type RigAnimationClip,
  type SubjectType,
  type VoiceOption,
} from '../../core/types';
import { preloadAnchorWorkbench } from '../lazyPanels';
import {
  Check,
  Grid3x3,
  Lock,
  Maximize2,
  Minimize2,
  Pause,
  Play,
  Redo2,
  Repeat,
  RotateCcw,
  Save,
  MoreHorizontal,
  Square,
  Undo2,
  Volume2,
} from 'lucide-react';

export interface MobileEditorHeaderProps {
  anchorSaveNotice: string | null;
  canRedoAnchor: boolean;
  canUndoAnchor: boolean;
  freezeAnchorSway: boolean;
  handleMobileTopHeaderClickCapture: (e: React.MouseEvent<HTMLDivElement>) => any;
  handleMobileTopHeaderPointerDown: (e: React.PointerEvent<HTMLDivElement>) => any;
  handlePlaySampleVoiceInEditor: () => any;
  handleRedoAnchor: () => any;
  handleResetToOrigin: () => any;
  handleSaveAnchorConfig: (customName?: string, tuningOverrides?: {
      subjectType?: SubjectType;
      speciesOrLabel?: string;
      mouthStyle?: MouthStyle;
      landmarks?: FaceLandmarks;
      sensitivity?: number;
      verticalSensitivity?: number;
      horizontalSensitivity?: number;
      smoothing?: number;
      mouthResponse?: number;
      mouthDamping?: number;
      teethBalance?: number;
      teethGap?: number;
      dentalConfig?: DentalArchConfig;
      mouthExpressiveConfig?: MouthExpressiveConfig;
      mouthPerspective?: MouthPerspectiveConfig;
      visualLeadFrames?: number;
      eyebrowRaise?: number;
      browLidCoupling?: number;
      emotionOcularMap?: EmotionOcularConfigMap;
      emotionTransitionMs?: number;
      autoExpression?: boolean;
      avatarExpression?: AvatarExpression;
      avatarEmotionIntensity?: number;
      vfxMode?: AvatarVfxMode;
      defaultLanguage?: DefaultLanguage;
      ttsVoice?: VoiceOption;
      ttsStyle?: string;
      browserPitch?: number;
      browserRate?: number;
      voiceTimbre?: VoiceTimbreSettings;
      heartbeatEnabled?: boolean;
      heartbeatBpm?: number;
      gesturesEnabled?: boolean;
      gestureIntensity?: number;
      bodyMotionEnabled?: boolean;
      bodyMotionMode?: BodyMotionMode;
      bodyMotionIntensity?: number;
      subtitlesEnabled?: boolean;
      subtitleStyle?: SubtitleStyle;
      bodyRig?: BodyRigState;
      animations?: RigAnimationClip[];
      activeAnimationId?: string | null;
      avatarScale?: number;
      avatarOffsetY?: number;
      backdropMode?: BackdropMode;
      customStageBgUrl?: string | null;
      isolateSubjectCutout?: boolean;
      savedPortraitId?: string;
      saveToCurrentProfile?: boolean;
    }) => any;
  handleToggleEditingAnchors: () => any;
  handleToggleFreezeAnchorSway: () => any;
  handleToggleShowAnchorMeshOverlay: () => any;
  handleUndoAnchor: () => any;
  isPlayingGeneratedAudio: boolean;
  loopAudio: boolean;
  mobileEditorExpandedStage: boolean;
  mobileTopHeaderDragRef: { current: HTMLDivElement | null | null };
  setLoopAudio: Dispatch<SetStateAction<boolean>>;
  setMobileEditorExpandedStage: Dispatch<SetStateAction<boolean>>;
  showAnchorMeshOverlay: boolean;
  isPhonemeEdgeMode?: boolean;
  onPhonemeQuickTest?: () => void;
}

export function MobileEditorHeader(props: MobileEditorHeaderProps) {
  const {
    anchorSaveNotice, canRedoAnchor, canUndoAnchor, freezeAnchorSway,
    handleMobileTopHeaderClickCapture, handleMobileTopHeaderPointerDown, handlePlaySampleVoiceInEditor, handleRedoAnchor,
    handleResetToOrigin, handleSaveAnchorConfig, handleToggleEditingAnchors, handleToggleFreezeAnchorSway,
    handleToggleShowAnchorMeshOverlay, handleUndoAnchor, isPlayingGeneratedAudio, loopAudio,
    mobileEditorExpandedStage, mobileTopHeaderDragRef, setLoopAudio, setMobileEditorExpandedStage,
    showAnchorMeshOverlay, isPhonemeEdgeMode, onPhonemeQuickTest,
  } = props;
  const [moreOpen, setMoreOpen] = useState(false);
  const sheetBtn = 'flex min-h-[40px] flex-col items-center justify-center gap-1 rounded-lg bg-white/8 px-1 py-1.5 text-[10.5px] font-semibold text-slate-200 cursor-pointer';
  return (
    <>

    <div
      ref={mobileTopHeaderDragRef}
      onPointerDown={handleMobileTopHeaderPointerDown}
      onClickCapture={handleMobileTopHeaderClickCapture}
      className="flex lg:hidden w-full h-9 shrink-0 items-center justify-between gap-1 border-b border-white/10 bg-slate-950 px-1.5 text-[10px] select-none"
    >
      <div className="flex items-center gap-1 shrink-0 py-0.5">
        <button
          type="button"
          onClick={handleToggleEditingAnchors}
          onPointerEnter={preloadAnchorWorkbench}
          onTouchStart={preloadAnchorWorkbench}
          onFocus={preloadAnchorWorkbench}
          className="inline-flex h-7 items-center gap-0.5 rounded-md bg-emerald-600 px-1.5 font-semibold text-white whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Check className="h-3 w-3" />
          完成
        </button>
        <button
          type="button"
          onClick={() => handleSaveAnchorConfig(undefined, { saveToCurrentProfile: true })}
          className={`inline-flex h-7 items-center gap-0.5 rounded-md px-1.5 font-semibold text-white whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
            anchorSaveNotice
              ? 'bg-emerald-600 ring-1 ring-emerald-300/60'
              : 'bg-blue-600'
          }`}
        >
          {anchorSaveNotice ? (
            <>
              <Check className="h-3 w-3" />
              已存
            </>
          ) : (
            <>
              <Save className="h-3 w-3" />
              保存
            </>
          )}
        </button>
        <button
          type="button"
          onClick={handleUndoAnchor}
          disabled={!canUndoAnchor}
          title="撤销当前操作 (Ctrl+Z)"
          aria-label="撤销"
          className="inline-flex h-7 items-center gap-0.5 rounded-md bg-white/10 px-1.5 font-medium text-slate-200 hover:bg-white/20 disabled:opacity-35 disabled:cursor-not-allowed whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Undo2 className="h-3 w-3" />
          <span className="hidden min-[380px]:inline">撤销</span>
        </button>
        <button
          type="button"
          onClick={handleRedoAnchor}
          disabled={!canRedoAnchor}
          title="重做操作 (Ctrl+Y / Shift+Ctrl+Z)"
          aria-label="重做"
          className="inline-flex h-7 items-center gap-0.5 rounded-md bg-white/10 px-1.5 font-medium text-slate-200 hover:bg-white/20 disabled:opacity-35 disabled:cursor-not-allowed whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Redo2 className="h-3 w-3" />
        </button>
        {isPhonemeEdgeMode && onPhonemeQuickTest && (
          <button
            type="button"
            onClick={onPhonemeQuickTest}
            title="语音测试当前音素口型效果"
            className={`inline-flex h-7 items-center gap-0.5 rounded-md px-1.5 font-semibold whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
              isPlayingGeneratedAudio
                ? 'bg-rose-500 text-white'
                : 'bg-sky-500 text-white hover:bg-sky-400'
            }`}
          >
            {isPlayingGeneratedAudio ? (
              <Square className="h-2.5 w-2.5 fill-current" />
            ) : (
              <Volume2 className="h-3 w-3" />
            )}
            <span>{isPlayingGeneratedAudio ? '停测' : '音素测试'}</span>
          </button>
        )}
      </div>

      <button
        type="button"
        onClick={() => setMoreOpen(true)}
        aria-label="更多工具"
        className="inline-flex h-7 w-8 shrink-0 items-center justify-center rounded-md bg-white/10 text-slate-200 cursor-pointer"
      >
        <MoreHorizontal className="h-4 w-4" />
      </button>
    </div>
    <MobileSheet open={moreOpen} title="编辑工具" onClose={() => setMoreOpen(false)}>
      <div className="grid grid-cols-4 gap-1.5 py-1">
        <button type="button" className={sheetBtn} onClick={() => { handleResetToOrigin(); setMoreOpen(false); }}>
          <RotateCcw className="h-4 w-4" />原点
        </button>
        <button type="button" className={sheetBtn} onClick={handlePlaySampleVoiceInEditor}>
          {isPlayingGeneratedAudio ? <Square className="h-4 w-4 fill-current" /> : <Play className="h-4 w-4 fill-current" />}
          {isPlayingGeneratedAudio ? '停止示例' : '示例语音'}
        </button>
        <button type="button" aria-pressed={loopAudio} className={sheetBtn + (loopAudio ? ' !bg-amber-400 !text-slate-950' : '')} onClick={() => setLoopAudio((v) => !v)}>
          <Repeat className="h-4 w-4" />循环
        </button>
        <button type="button" aria-pressed={freezeAnchorSway} className={sheetBtn + (freezeAnchorSway ? ' !bg-amber-400 !text-slate-950' : '')} onClick={handleToggleFreezeAnchorSway}>
          {freezeAnchorSway ? <Lock className="h-4 w-4" /> : <Pause className="h-4 w-4" />}
          {freezeAnchorSway ? '已禁摆' : '禁摆'}
        </button>
        <button type="button" aria-pressed={showAnchorMeshOverlay} className={sheetBtn + (showAnchorMeshOverlay ? ' !bg-blue-400 !text-slate-950' : '')} onClick={handleToggleShowAnchorMeshOverlay}>
          <Grid3x3 className="h-4 w-4" />网格
        </button>
        <button type="button" aria-pressed={mobileEditorExpandedStage} className={sheetBtn + (mobileEditorExpandedStage ? ' !bg-blue-500 !text-white' : '')} onClick={() => setMobileEditorExpandedStage((v) => !v)}>
          {mobileEditorExpandedStage ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}
          {mobileEditorExpandedStage ? '小窗' : '大窗'}
        </button>
      </div>
    </MobileSheet>
    </>
  );
}
