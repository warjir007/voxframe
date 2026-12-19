// Mobile slim top header shown while editing anchors.
// Split from App.tsx (behaviour-preserving modularization); JSX moved verbatim,
// former App locals arrive as props.
import { type Dispatch, type SetStateAction } from 'react';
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
  Square,
  Undo2,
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
}

export function MobileEditorHeader(props: MobileEditorHeaderProps) {
  const {
    anchorSaveNotice, canRedoAnchor, canUndoAnchor, freezeAnchorSway,
    handleMobileTopHeaderClickCapture, handleMobileTopHeaderPointerDown, handlePlaySampleVoiceInEditor, handleRedoAnchor,
    handleResetToOrigin, handleSaveAnchorConfig, handleToggleEditingAnchors, handleToggleFreezeAnchorSway,
    handleToggleShowAnchorMeshOverlay, handleUndoAnchor, isPlayingGeneratedAudio, loopAudio,
    mobileEditorExpandedStage, mobileTopHeaderDragRef, setLoopAudio, setMobileEditorExpandedStage,
    showAnchorMeshOverlay,
  } = props;
  return (
    <div
      ref={mobileTopHeaderDragRef}
      onPointerDown={handleMobileTopHeaderPointerDown}
      onClickCapture={handleMobileTopHeaderClickCapture}
      className="flex lg:hidden w-full h-9 shrink-0 items-center justify-between gap-1.5 border-b border-white/10 bg-slate-950 px-1.5 text-[10px] overflow-x-auto no-scrollbar cursor-grab select-none"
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
        <button
          type="button"
          onClick={handleResetToOrigin}
          title="重置锚点与视角回到初始原点"
          aria-label="重置原点"
          className="inline-flex h-7 items-center gap-0.5 rounded-md bg-white/10 px-1.5 font-medium text-slate-200 hover:bg-white/20 whitespace-nowrap shrink-0 cursor-pointer"
        >
          <RotateCcw className="h-3 w-3" />
          <span className="hidden min-[420px]:inline">原点</span>
        </button>
      </div>

      <div className="flex items-center gap-1 shrink-0 py-0.5">
        <button
          type="button"
          onClick={handlePlaySampleVoiceInEditor}
          className={`inline-flex h-7 items-center gap-0.5 rounded-md px-1.5 font-semibold cursor-pointer whitespace-nowrap shrink-0 ${
            isPlayingGeneratedAudio
              ? 'bg-rose-500 text-white'
              : 'bg-emerald-500 text-slate-950'
          }`}
        >
          {isPlayingGeneratedAudio ? (
            <Square className="h-2.5 w-2.5 fill-current" />
          ) : (
            <Play className="h-2.5 w-2.5 fill-current" />
          )}
          {isPlayingGeneratedAudio ? '停' : '示例'}
        </button>
        <button
          type="button"
          onClick={() => setLoopAudio((v) => !v)}
          aria-pressed={loopAudio}
          title="循环播放"
          aria-label="循环"
          className={`inline-flex h-7 items-center gap-0.5 rounded-md px-1.5 font-semibold cursor-pointer whitespace-nowrap shrink-0 ${
            loopAudio
              ? 'bg-amber-400 text-slate-950'
              : 'bg-white/10 text-slate-300'
          }`}
        >
          <Repeat className="h-2.5 w-2.5" />
          <span className="hidden min-[420px]:inline">循环</span>
        </button>
        <button
          type="button"
          onClick={handleToggleFreezeAnchorSway}
          aria-pressed={freezeAnchorSway}
          title="一键禁止图片摆动"
          aria-label="禁摆"
          className={`inline-flex h-7 items-center gap-0.5 rounded-md px-1.5 font-semibold cursor-pointer whitespace-nowrap shrink-0 ${
            freezeAnchorSway
              ? 'bg-amber-400 text-slate-950'
              : 'bg-white/10 text-slate-200'
          }`}
        >
          {freezeAnchorSway ? (
            <Lock className="h-2.5 w-2.5" />
          ) : (
            <Pause className="h-2.5 w-2.5" />
          )}
          {freezeAnchorSway ? '静止' : '禁摆'}
        </button>
        <button
          type="button"
          onClick={handleToggleShowAnchorMeshOverlay}
          aria-pressed={showAnchorMeshOverlay}
          title="编辑锚点时实时查看面部/口型/眼睑/身体网格形变"
          aria-label="网格"
          className={`inline-flex h-7 items-center gap-0.5 rounded-md px-1.5 font-semibold cursor-pointer whitespace-nowrap shrink-0 ${
            showAnchorMeshOverlay
              ? 'bg-blue-400 text-slate-950'
              : 'bg-white/10 text-slate-200'
          }`}
        >
          <Grid3x3 className="h-2.5 w-2.5" />
          网格
        </button>
        <button
          type="button"
          onClick={() => setMobileEditorExpandedStage((v) => !v)}
          aria-pressed={mobileEditorExpandedStage}
          title={mobileEditorExpandedStage ? '切换紧凑人物窗口' : '放大人物窗口'}
          className={`inline-flex h-7 items-center gap-0.5 rounded-md px-1.5 font-medium cursor-pointer whitespace-nowrap shrink-0 ${
            mobileEditorExpandedStage
              ? 'bg-blue-500 text-white'
              : 'bg-white/10 text-slate-200'
          }`}
        >
          {mobileEditorExpandedStage ? (
            <Minimize2 className="h-2.5 w-2.5" />
          ) : (
            <Maximize2 className="h-2.5 w-2.5" />
          )}
          {mobileEditorExpandedStage ? '收起' : '大窗'}
        </button>
      </div>
    </div>
  );
}
