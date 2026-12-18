// Stage transport and rig controls (record, PiP, scale, anchor editing, subtitles).
// Split from App.tsx (behaviour-preserving modularization); JSX moved verbatim,
// former App locals arrive as props.
import { type Dispatch, type SetStateAction } from 'react';
import { type SubtitleStyle } from '../../lib/subtitleEngine';
import {
  Captions,
  Film,
  Hand,
  Maximize2,
  Mic,
  Minimize2,
  PersonStanding,
  PictureInPicture2,
  SlidersHorizontal,
} from 'lucide-react';

export interface StageTransportProps {
  anchorFullscreen: boolean;
  avatarScale: number;
  editingAnchors: boolean;
  handleOpenFullscreenAnchorEditor: () => any;
  handleToggleAnchorFullscreen: () => any;
  handleToggleEditingAnchors: () => any;
  handleTogglePip: () => any;
  isPipActive: boolean;
  isRecording: boolean;
  previewSpeakingDeform: boolean;
  setAvatarOffsetY: Dispatch<SetStateAction<number>>;
  setAvatarScale: Dispatch<SetStateAction<number>>;
  setAvatarScaleInput: Dispatch<SetStateAction<string>>;
  setHandAnchorStudioSide: Dispatch<SetStateAction<'left' | 'right'>>;
  setPreviewSpeakingDeform: Dispatch<SetStateAction<boolean>>;
  setShowHandAnchorStudio: Dispatch<SetStateAction<boolean>>;
  setShowMotionStudio: Dispatch<SetStateAction<boolean>>;
  setSubtitleStyle: Dispatch<SetStateAction<SubtitleStyle>>;
  setSubtitlesEnabled: Dispatch<SetStateAction<boolean>>;
  showHandAnchorStudio: boolean;
  showMotionStudio: boolean;
  startRecording: () => any;
  stopRecording: () => any;
  subtitleStyle: SubtitleStyle;
  subtitlesEnabled: boolean;
}

export function StageTransport(props: StageTransportProps) {
  const {
    anchorFullscreen, avatarScale, editingAnchors, handleOpenFullscreenAnchorEditor,
    handleToggleAnchorFullscreen, handleToggleEditingAnchors, handleTogglePip, isPipActive,
    isRecording, previewSpeakingDeform, setAvatarOffsetY, setAvatarScale,
    setAvatarScaleInput, setHandAnchorStudioSide, setPreviewSpeakingDeform, setShowHandAnchorStudio,
    setShowMotionStudio, setSubtitleStyle, setSubtitlesEnabled, showHandAnchorStudio,
    showMotionStudio, startRecording, stopRecording, subtitleStyle,
    subtitlesEnabled,
  } = props;
  return (
    <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3">
      <div className="flex flex-wrap items-center gap-1.5">
        <button
          type="button"
          onClick={isRecording ? stopRecording : startRecording}
          className={`inline-flex min-h-[44px] sm:min-h-[36px] items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
            isRecording
              ? 'border-red-300 bg-red-50 text-red-700 hover:bg-red-100'
              : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
          }`}
        >
          <span
            className={`h-2 w-2 rounded-full ${
              isRecording ? 'bg-red-600' : 'bg-slate-400'
            }`}
          />
          {isRecording ? 'Stop Rec' : 'Record'}
        </button>

        <button
          type="button"
          onClick={handleTogglePip}
          className={`inline-flex min-h-[44px] sm:min-h-[36px] items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
            isPipActive
              ? 'border-blue-300 bg-blue-50 text-blue-700'
              : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
          }`}
        >
          <PictureInPicture2 className="h-3.5 w-3.5" />
          {isPipActive ? 'Close Pop-Out' : 'Pop Out'}
        </button>

        <button
          type="button"
          onClick={() => {
            if (avatarScale < 0.9) {
              setAvatarScale(1.0);
              setAvatarScaleInput('1.00');
              setAvatarOffsetY(0);
            } else {
              setAvatarScale(0.65);
              setAvatarScaleInput('0.65');
              setAvatarOffsetY(0);
            }
          }}
          title="Toggle Dwarf Mode (小矮人模式: 缩小人物至 65% 身形并贴地站立)"
          className={`inline-flex min-h-[44px] sm:min-h-[36px] items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
            avatarScale < 0.9
              ? 'border-blue-300 bg-blue-50 text-blue-700 font-semibold'
              : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
          }`}
        >
          <PersonStanding className="h-3.5 w-3.5 text-blue-600" />
          <span>{avatarScale < 0.9 ? `Dwarf ${Math.round(avatarScale * 100)}%` : 'Dwarf'}</span>
        </button>
      </div>

      <div className="flex flex-wrap items-center gap-1.5">
        <div className="inline-flex items-center">
          <button
            type="button"
            onClick={handleToggleEditingAnchors}
            className={`inline-flex min-h-[44px] sm:min-h-[36px] items-center gap-1.5 rounded-l-lg border px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              editingAnchors
                ? 'border-blue-600 bg-blue-50 text-blue-700'
                : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
            }`}
          >
            <SlidersHorizontal className="h-3.5 w-3.5" />
            {editingAnchors ? 'Done' : 'Edit Anchors'}
          </button>
          <button
            type="button"
            onClick={
              editingAnchors
                ? handleToggleAnchorFullscreen
                : handleOpenFullscreenAnchorEditor
            }
            title="Edit anchors in full screen (F)"
            aria-label="Edit anchors in full screen"
            className={`inline-flex min-h-[44px] sm:min-h-[36px] items-center justify-center rounded-r-lg border border-l-0 px-2.5 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
              editingAnchors && anchorFullscreen
                ? 'border-blue-600 bg-blue-600 text-white'
                : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50 hover:text-slate-900'
            }`}
          >
            {editingAnchors && anchorFullscreen ? (
              <Minimize2 className="h-3.5 w-3.5" />
            ) : (
              <Maximize2 className="h-3.5 w-3.5" />
            )}
          </button>
        </div>

        {editingAnchors && (
          <button
            type="button"
            onClick={() => setPreviewSpeakingDeform(!previewSpeakingDeform)}
            title="在编辑锚点时实时预览说话时的网络形变与口型动态"
            className={`inline-flex min-h-[44px] sm:min-h-[36px] items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              previewSpeakingDeform
                ? 'border-emerald-600 bg-emerald-50 text-emerald-700 font-semibold'
                : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
            }`}
          >
            <Mic className="h-3.5 w-3.5 text-emerald-600" />
            <span>{previewSpeakingDeform ? 'Previewing Speech' : 'Preview Speech'}</span>
          </button>
        )}

        <button
          type="button"
          onClick={() => {
            setHandAnchorStudioSide('right');
            setShowHandAnchorStudio(true);
          }}
          title="Open dedicated 21-point Hand Anchor Configuration Studio"
          className={`inline-flex min-h-[44px] sm:min-h-[36px] items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
            showHandAnchorStudio
              ? 'border-blue-600 bg-blue-50 text-blue-700'
              : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
          }`}
        >
          <Hand className="h-3.5 w-3.5 text-blue-600" />
          <span>Hands<span className="hidden sm:inline"> 21-Pt</span></span>
        </button>

        <button
          type="button"
          onClick={() => setShowMotionStudio(true)}
          title="打开动作编排与外部 AI Prompt 调试台"
          className={`inline-flex min-h-[44px] sm:min-h-[36px] items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
            showMotionStudio
              ? 'border-blue-600 bg-blue-50 text-blue-700'
              : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
          }`}
        >
          <Film className="h-3.5 w-3.5 text-blue-600" />
          <span>Motion<span className="hidden sm:inline"> Studio</span></span>
        </button>

        <div className="inline-flex items-center">
          <button
            type="button"
            onClick={() => setSubtitlesEnabled((v) => !v)}
            className={`inline-flex min-h-[44px] sm:min-h-[36px] items-center gap-1.5 border px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              subtitlesEnabled
                ? 'rounded-l-lg border-blue-300 bg-blue-50 text-blue-700'
                : 'rounded-lg border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
            }`}
          >
            <Captions className="h-3.5 w-3.5" />
            Captions
          </button>
          {subtitlesEnabled && (
            <select
              aria-label="Subtitle style"
              value={subtitleStyle}
              onChange={(e) =>
                setSubtitleStyle(e.target.value as SubtitleStyle)
              }
              title="Subtitle visual style"
              className="min-h-[44px] sm:min-h-[36px] rounded-r-lg border border-l-0 border-blue-300 bg-blue-50/70 px-1.5 py-1.5 text-xs font-medium text-blue-800 focus:outline-none cursor-pointer"
            >
              <option value="classic">Classic</option>
              <option value="cinema">Cinema</option>
              <option value="minimal">Bold Gold</option>
            </select>
          )}
        </div>
      </div>
    </div>
  );
}
