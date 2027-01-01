// 校准 tab, reorganized into logical sections: 素材与人像 (portrait +
// landmarks) -> 口型动力学 (lip kinematics, canonical sensitivity entry)
// -> 眼眉镜 (eye/brow/glasses) -> 角色档案 (profiles). Duplicates removed:
// mouth-style chips (canonical in 口齿舌头), side-profile perspective panel
// (incomplete copy; full version incl. jaw trajectory lives in the anchor
// editor MouthRegion), second Detect Mouth, second Save-to-Profile.
// Split from App.tsx (behaviour-preserving modularization); JSX moved verbatim,
// former App locals arrive as props.
import { type Dispatch, type SetStateAction } from 'react';
import { VISUAL_AUDIO_LEAD_FRAMES_25FPS } from '../../player/api/audioFeatures';
import { type PreparedPortrait } from '../../player/api/lipSyncRenderer';
import { AVATAR_PRESETS } from '../../core/presets';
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
  type EyebrowConfig,
  type EyebrowStylePreset,
  type EyeCustomConfig,
  type EyeMaskPreset,
  type EyeMaskShape,
  type EyePerspectiveOcclusion,
  type FaceAnalysisResult,
  type FaceLandmarks,
  type GlassesFrameConfig,
  type GlassesFrameShapePreset,
  type MouthExpressiveConfig,
  type MouthPerspectiveConfig,
  type MouthStyle,
  type PupilSymmetryMode,
  type RigAnimationClip,
  type SavedAnchorConfig,
  type SavedPortrait,
  type SubjectType,
  type VoiceOption,
} from '../../core/types';
import {
  Check,
  ChevronDown,
  Download,
  FileDown,
  FileUp,
  ImagePlus,
  Maximize2,
  RefreshCw,
  Save,
  Sparkles,
  Star,
  Trash2,
  Undo2,
} from 'lucide-react';
import { EyeCustomizationPanel } from './EyeCustomizationPanel';
import {
  type PortraitFitFillMode,
  type PortraitVerticalAlign,
  type FitPortraitOptions,
} from '../../core/helpers/fullPortraitFitter';

export interface CastTabProps {
  activeAnchorConfig: any;
  activeSavedPortraitId: string | null;
  analysis: FaceAnalysisResult;
  analyzeError: string | null;
  anchorConfigName: string;
  anchorImportInputRef: { current: HTMLInputElement | null | null };
  anchorSaveNotice: string | null;
  autoDetectMouth: boolean;
  avatarOffsetY: number;
  avatarScale: number;
  backdropMode: BackdropMode;
  bufferRef: { current: PreparedPortrait | null | null };
  closedEyeAlignNote: string;
  closedEyeName: string;
  defaultAnchorId: string | null;
  glassesSymmetric: boolean;
  handleApplyEyeMaskPreset: (preset: Exclude<EyeMaskPreset, 'custom'>, side?: 'both' | 'left' | 'right') => any;
  handleApplyEyebrowPreset: (presetId: EyebrowStylePreset) => any;
  handleApplyGlassesPreset: (presetId: GlassesFrameShapePreset) => any;
  handleApplySavedAnchor: (config: SavedAnchorConfig, noticeText?: string) => any;
  handleApplySavedPortrait: (item: SavedPortrait) => any;
  handleAutoAdaptEyeOcclusionFromPerspective: () => any;
  handleAutoEstimateMouthPerspective: () => any;
  handleChangeMouthStyle: (nextStyle: MouthStyle) => any;
  handleChangePupilSymmetry: (nextMode: PupilSymmetryMode, referenceSide?: 'left' | 'right') => any;
  handleClosedEyeUpload: (file: File) => any;
  handleDeleteSavedAnchor: (id: string) => any;
  handleDeleteSavedPortrait: (id: string) => any;
  handleDownloadCurrentPic: () => any;
  handleExportAnchorJson: () => any;
  handleFitCompletePersonPortrait?: (overrideOptions?: Partial<FitPortraitOptions>) => any;
  handleImportAnchorJson: (file: File) => any;
  handlePhotoUpload: (file: File) => any;
  handleReplaceCurrentPhoto?: (file: File) => any;
  handleReanalyzeCurrent: () => any;
  handleResetEyeCustomization: (side?: 'both' | 'left' | 'right') => any;
  handleResetEyebrowConfig: () => any;
  handleResetGlassesConfig: () => any;
  handleRestoreOriginalPortrait?: () => any;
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
  handleSaveUploadedPortrait: () => any;
  handleSelectPreset: (presetId: string) => any;
  handleSetIrisScale: (nextScale: number, side?: 'both' | 'left' | 'right') => any;
  handleToggleAutoDetectMouth: () => any;
  handleToggleDefaultAnchor: (config: SavedAnchorConfig) => any;
  handleToggleMouthPerspective: () => any;
  handleToggleSyncBothEyes: (nextSync: boolean, sourceSide?: 'left' | 'right') => any;
  handleUpdateEyeCustomConfig: (updater: (prev: EyeCustomConfig) => EyeCustomConfig, side?: 'both' | 'left' | 'right') => any;
  handleUpdateEyeMaskShape: (patch: Partial<EyeMaskShape>, side?: 'both' | 'left' | 'right') => any;
  handleUpdateEyePerspectiveOcclusion: (side: 'left' | 'right', patch: Partial<EyePerspectiveOcclusion>) => any;
  handleUpdateEyebrowConfig: (patch: Partial<EyebrowConfig>) => any;
  handleUpdateGlassesConfig: (patch: Partial<GlassesFrameConfig>) => any;
  handleUpdateMouthPerspective: (patch: Partial<NonNullable<FaceLandmarks['mouthPerspective']>>) => any;
  handleUpdateSymmetricPupilPosition: (sourceSide: 'left' | 'right', offsetX: number, offsetY: number) => any;
  horizontalSensitivity: number;
  horizontalSensitivityInput: string;
  irisScaleTarget: 'both' | 'left' | 'right';
  isAnalyzingFace: boolean;
  isDraggingFile: boolean;
  isFittedPortraitApplied?: boolean;
  isLiveRef: { current: boolean };
  isSavingPortrait: boolean;
  isolateGlassesLayer: boolean;
  landmarks: FaceLandmarks;
  landmarksRef: { current: FaceLandmarks };
  mouthDamping: number;
  mouthResponse: number;
  occlusionEditSide: 'left' | 'right';
  portraitFitFillMode?: PortraitFitFillMode;
  portraitFitNotice?: string | null;
  portraitFitScale?: number;
  portraitFitVerticalAlign?: PortraitVerticalAlign;
  portraitSaveName: string;
  portraitSaveNotice: string | null;
  previewEyeInEditor: boolean;
  previewMaxClosureRef: { current: boolean };
  pupilSymmetry: PupilSymmetryMode;
  rawUploadedPortraitSrc?: string | null;
  savedAnchors: SavedAnchorConfig[];
  savedPortraits: SavedPortrait[];
  selectedPresetId: string;
  sensitivity: number;
  sensitivityInput: string;
  setAnchorConfigName: Dispatch<SetStateAction<string>>;
  setAvatarOffsetY: Dispatch<SetStateAction<number>>;
  setAvatarProfileModalTab: Dispatch<SetStateAction<'overview' | 'prompt' | 'import'>>;
  setAvatarScale: Dispatch<SetStateAction<number>>;
  setAvatarScaleInput: Dispatch<SetStateAction<string>>;
  setBackdropMode: Dispatch<SetStateAction<BackdropMode>>;
  setEditingAnchors: Dispatch<SetStateAction<boolean>>;
  setEyebrowRaise: Dispatch<SetStateAction<number>>;
  setGlassesSymmetric: Dispatch<SetStateAction<boolean>>;
  setHorizontalSensitivity: Dispatch<SetStateAction<number>>;
  setHorizontalSensitivityInput: Dispatch<SetStateAction<string>>;
  setIrisScaleTarget: Dispatch<SetStateAction<'both' | 'left' | 'right'>>;
  setIsDraggingFile: Dispatch<SetStateAction<boolean>>;
  setIsolateGlassesLayer: Dispatch<SetStateAction<boolean>>;
  setLandmarks: Dispatch<SetStateAction<FaceLandmarks>>;
  setMouthDamping: Dispatch<SetStateAction<number>>;
  setMouthResponse: Dispatch<SetStateAction<number>>;
  setOcclusionEditSide: Dispatch<SetStateAction<'left' | 'right'>>;
  setOralDebugActive: Dispatch<SetStateAction<boolean>>;
  setPortraitFitFillMode?: Dispatch<SetStateAction<PortraitFitFillMode>>;
  setPortraitFitScale?: Dispatch<SetStateAction<number>>;
  setPortraitFitVerticalAlign?: Dispatch<SetStateAction<PortraitVerticalAlign>>;
  setPortraitSaveName: Dispatch<SetStateAction<string>>;
  setPreviewEyeInEditor: Dispatch<SetStateAction<boolean>>;
  setPreviewMaxClosure: Dispatch<SetStateAction<boolean>>;
  setSensitivity: Dispatch<SetStateAction<number>>;
  setSensitivityInput: Dispatch<SetStateAction<string>>;
  setShowAvatarProfileModal: Dispatch<SetStateAction<boolean>>;
  setShowSavedAnchors: Dispatch<SetStateAction<boolean>>;
  setSmoothing: Dispatch<SetStateAction<number>>;
  setStudioInspectorTab: Dispatch<SetStateAction<'voice' | 'cast' | 'oral' | 'performance' | 'export'>>;
  setTeethBalance: Dispatch<SetStateAction<number>>;
  setTeethGap: Dispatch<SetStateAction<number>>;
  setVerticalSensitivity: Dispatch<SetStateAction<number>>;
  setVerticalSensitivityInput: Dispatch<SetStateAction<string>>;
  setVisualLeadFrames: Dispatch<SetStateAction<number>>;
  setVisualLeadInput: Dispatch<SetStateAction<string>>;
  showSavedAnchors: boolean;
  smoothing: number;
  standbyOcularVersionRef: { current: number };
  verticalSensitivity: number;
  verticalSensitivityInput: string;
  visualLeadFrames: number;
  visualLeadInput: string;
}

export function CastTab(props: CastTabProps) {
  const {
    activeAnchorConfig, activeSavedPortraitId, analysis, analyzeError,
    anchorConfigName, anchorImportInputRef, anchorSaveNotice, autoDetectMouth,
    avatarOffsetY, avatarScale, backdropMode,
    bufferRef, closedEyeAlignNote, closedEyeName, defaultAnchorId,
    glassesSymmetric, handleApplyEyeMaskPreset, handleApplyEyebrowPreset, handleApplyGlassesPreset,
    handleApplySavedAnchor, handleApplySavedPortrait, handleAutoAdaptEyeOcclusionFromPerspective, handleAutoEstimateMouthPerspective,
    handleChangeMouthStyle, handleChangePupilSymmetry, handleClosedEyeUpload, handleDeleteSavedAnchor,
    handleDeleteSavedPortrait, handleDownloadCurrentPic, handleExportAnchorJson,
    handleFitCompletePersonPortrait, handleImportAnchorJson,
    handlePhotoUpload, handleReplaceCurrentPhoto, handleReanalyzeCurrent, handleResetEyeCustomization, handleResetEyebrowConfig,
    handleResetGlassesConfig, handleRestoreOriginalPortrait, handleSaveAnchorConfig, handleSaveUploadedPortrait, handleSelectPreset,
    handleSetIrisScale, handleToggleAutoDetectMouth, handleToggleDefaultAnchor, handleToggleMouthPerspective,
    handleToggleSyncBothEyes, handleUpdateEyeCustomConfig, handleUpdateEyeMaskShape, handleUpdateEyePerspectiveOcclusion,
    handleUpdateEyebrowConfig, handleUpdateGlassesConfig, handleUpdateMouthPerspective, handleUpdateSymmetricPupilPosition,
    horizontalSensitivity, horizontalSensitivityInput, irisScaleTarget, isAnalyzingFace,
    isDraggingFile, isFittedPortraitApplied, isLiveRef, isSavingPortrait, isolateGlassesLayer,
    landmarks, landmarksRef, mouthDamping, mouthResponse,
    occlusionEditSide, portraitFitFillMode, portraitFitNotice, portraitFitScale, portraitFitVerticalAlign,
    portraitSaveName, portraitSaveNotice, previewEyeInEditor,
    previewMaxClosureRef, pupilSymmetry, rawUploadedPortraitSrc, savedAnchors, savedPortraits,
    selectedPresetId, sensitivity, sensitivityInput, setAnchorConfigName,
    setAvatarOffsetY, setAvatarProfileModalTab, setAvatarScale, setAvatarScaleInput,
    setBackdropMode, setEditingAnchors, setEyebrowRaise, setGlassesSymmetric,
    setHorizontalSensitivity, setHorizontalSensitivityInput, setIrisScaleTarget, setIsDraggingFile,
    setIsolateGlassesLayer, setLandmarks, setMouthDamping, setMouthResponse,
    setOcclusionEditSide, setOralDebugActive, setPortraitFitFillMode, setPortraitFitScale,
    setPortraitFitVerticalAlign, setPortraitSaveName, setPreviewEyeInEditor,
    setPreviewMaxClosure, setSensitivity, setSensitivityInput, setShowAvatarProfileModal,
    setShowSavedAnchors, setSmoothing, setStudioInspectorTab, setTeethBalance,
    setTeethGap, setVerticalSensitivity, setVerticalSensitivityInput, setVisualLeadFrames,
    setVisualLeadInput, showSavedAnchors, smoothing, standbyOcularVersionRef,
    verticalSensitivity, verticalSensitivityInput, visualLeadFrames, visualLeadInput,
  } = props;
  return (
    <div id="presets" className="divide-y divide-slate-100 p-5">
      {/* Group A: Portrait Source & AI Landmark Detection */}
      <div className="pb-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">
              素材与人像
            </h2>
            <p className="text-[11px] text-slate-500">
              上传人像或动物照片，或从下方选择样例；锚点在锚点编辑器里校准
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleToggleAutoDetectMouth}
              aria-pressed={autoDetectMouth}
              title="Toggle automatic mouth & face detection when uploading a photo"
              className={`rounded-md px-2.5 py-1 text-[11px] font-medium transition-colors min-h-[44px] sm:min-h-[36px] cursor-pointer whitespace-nowrap ${
                autoDetectMouth
                  ? 'bg-emerald-600 text-white hover:bg-emerald-700'
                  : 'border border-slate-200 bg-white text-slate-600 hover:bg-slate-100'
              }`}
            >
              自动检测 {autoDetectMouth ? '开' : '关'}
            </button>
            <button
              type="button"
              onClick={handleReanalyzeCurrent}
              disabled={isAnalyzingFace}
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-blue-600 transition-colors hover:bg-blue-50/60 disabled:opacity-50 whitespace-nowrap min-h-[44px] sm:min-h-[36px] cursor-pointer"
            >
              <RefreshCw
                className={`h-3 w-3 ${isAnalyzingFace ? 'animate-spin' : ''}`}
              />
              检测嘴部
            </button>
          </div>
        </div>

    {/* Upload Dropzone */}
    <label
      onDragOver={(e) => {
        e.preventDefault();
        setIsDraggingFile(true);
      }}
      onDragLeave={() => setIsDraggingFile(false)}
      onDrop={(e) => {
        e.preventDefault();
        setIsDraggingFile(false);
        const file = e.dataTransfer.files?.[0];
        if (file) handlePhotoUpload(file);
      }}
      className={`mt-3 flex cursor-pointer items-center gap-3.5 rounded-lg border border-dashed p-3.5 transition-colors ${
        isDraggingFile
          ? 'border-blue-600 bg-blue-50/70'
          : 'border-slate-300 bg-slate-50 hover:border-slate-400 hover:bg-slate-100/70'
      }`}
    >
      <input
        type="file"
        accept="image/png,image/jpeg,image/webp"
        className="sr-only"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) handlePhotoUpload(file);
          e.target.value = '';
        }}
      />
      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-white text-slate-700 shadow-xs ring-1 ring-slate-200">
        <ImagePlus className="h-5 w-5" />
      </div>
      <div className="min-w-0 flex-1">
        <p className="text-sm font-medium text-slate-900">
          Upload human or animal photo
        </p>
        <p className="truncate text-xs text-slate-500">
          {autoDetectMouth
            ? 'JPG, PNG, or WebP · Auto-detects mouth & eyes on upload'
            : 'JPG, PNG, or WebP · Manual anchors mode (auto-detect off)'}
        </p>
      </div>
      <span className="rounded-md bg-white px-2.5 py-1 text-xs font-medium text-slate-700 ring-1 ring-slate-200 whitespace-nowrap">
        Browse
      </span>
    </label>
    {handleReplaceCurrentPhoto && (
      <label
        onDragOver={(e) => {
          e.preventDefault();
          setIsDraggingFile(true);
        }}
        onDragLeave={() => setIsDraggingFile(false)}
        onDrop={(e) => {
          e.preventDefault();
          setIsDraggingFile(false);
          const file = e.dataTransfer.files?.[0];
          if (file) handleReplaceCurrentPhoto(file);
        }}
        className="mt-2 flex cursor-pointer items-center gap-3.5 rounded-lg border border-dashed border-emerald-300 bg-emerald-50/50 p-3.5 transition-colors hover:border-emerald-400 hover:bg-emerald-50"
      >
        <input
          type="file"
          accept="image/png,image/jpeg,image/webp"
          className="sr-only"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) handleReplaceCurrentPhoto(file);
            e.target.value = '';
          }}
        />
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-white text-emerald-700 shadow-xs ring-1 ring-emerald-200">
          <FileUp className="h-5 w-5" />
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-medium text-slate-900">
            上传覆盖当前照片（保留全部配置）
          </p>
          <p className="truncate text-xs text-slate-500">
            直接替换当前底图，将当前全部锚点、口型、音素、音色、骨骼与舞台设置完整应用到新照片
          </p>
        </div>
        <span className="rounded-md bg-emerald-600 px-2.5 py-1 text-xs font-medium text-white shadow-xs whitespace-nowrap">
          覆盖替换
        </span>
      </label>
    )}
    {portraitFitNotice?.startsWith('已覆盖当前照片') && (
      <div className="mt-2 flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 text-[11px] font-medium text-emerald-800">
        <Check className="h-3.5 w-3.5 shrink-0 text-emerald-600" />
        <span>{portraitFitNotice}</span>
      </div>
    )}
    <label className="mt-2 flex cursor-pointer items-center gap-3.5 rounded-lg border border-dashed border-slate-300 bg-slate-50 p-3.5 transition-colors hover:border-slate-400 hover:bg-slate-100/70">
      <input
        type="file"
        accept="image/png,image/jpeg,image/webp"
        className="sr-only"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) handleClosedEyeUpload(file);
          e.target.value = '';
        }}
      />
      <div className="min-w-0 flex-1">
        <p className="text-sm font-medium text-slate-900">闭眼照片（眨眼用）</p>
        <p className="truncate text-xs text-slate-500">
          {closedEyeName
            ? `已启用照片眨眼：${closedEyeName}${closedEyeAlignNote ? ` · ${closedEyeAlignNote}` : ''}`
            : '上传完全闭眼的照片（构图略有差异会自动对齐），眨眼时与睁眼主照片过渡'}
        </p>
      </div>
      <span className="rounded-md bg-white px-2.5 py-1 text-xs font-medium text-slate-700 ring-1 ring-slate-200 whitespace-nowrap">
        Browse
      </span>
    </label>

    {/* 一键完整人像适配与缩放 (Full Subject Fit & Scale) */}
    {selectedPresetId === 'custom' && (
      <div className="mt-3.5 rounded-xl border border-blue-200/90 bg-gradient-to-b from-blue-50/60 via-white to-slate-50/70 p-3.5 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-blue-600 text-white shadow-xs">
              <Maximize2 className="h-4 w-4" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-xs font-semibold text-slate-900">
                  一键完整人像适配与缩放
                </h3>
                {isFittedPortraitApplied ? (
                  <span className="inline-flex items-center gap-0.5 rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-semibold text-emerald-800">
                    <Check className="h-3 w-3 text-emerald-600" /> 已使用处理后图片
                  </span>
                ) : (
                  <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-medium text-amber-800">
                    原始正方裁剪中
                  </span>
                )}
              </div>
              <p className="text-[11px] text-slate-500">
                完整展示整个人物（消除头顶或全身裁剪），按比例自适应缩放并智能填充背景，后续口型与动作全面使用此处理后的图片
              </p>
            </div>
          </div>

          {isFittedPortraitApplied && handleRestoreOriginalPortrait && (
            <button
              type="button"
              onClick={handleRestoreOriginalPortrait}
              disabled={isAnalyzingFace}
              className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-600 hover:bg-slate-50 disabled:opacity-50 cursor-pointer min-h-[32px]"
              title="恢复为原始未适配图片"
            >
              <Undo2 className="h-3 w-3" />
              恢复原图
            </button>
          )}
        </div>

        {/* 一键完成按钮 (Primary One-Click Button) */}
        <div className="mt-3">
          <button
            type="button"
            onClick={() => handleFitCompletePersonPortrait?.()}
            disabled={isAnalyzingFace}
            className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-gradient-to-r from-blue-600 via-indigo-600 to-blue-700 px-4 py-2 text-xs font-semibold text-white shadow-xs transition-all hover:from-blue-700 hover:to-indigo-800 disabled:opacity-50 cursor-pointer min-h-[40px]"
          >
            <Sparkles className="h-4 w-4" />
            {isFittedPortraitApplied
              ? `重新应用完整人物适配 (${Math.round((portraitFitScale ?? 0.88) * 100)}% 比例缩放)`
              : `一键完整显示整个人物 (${Math.round((portraitFitScale ?? 0.88) * 100)}% 比例居中缩放)`}
          </button>
        </div>

        {/* 参数微调 (Fine Tuning Controls) */}
        <div className="mt-3 grid grid-cols-1 gap-3 border-t border-slate-200/60 pt-3 sm:grid-cols-3">
          {/* 1. 缩放比例 */}
          <div>
            <div className="flex items-center justify-between text-xs">
              <label className="font-medium text-slate-700">缩放比例 (Scale)</label>
              <span className="font-mono text-[11px] font-semibold text-blue-700 tabular-nums">
                {Math.round((portraitFitScale ?? 0.88) * 100)}%
              </span>
            </div>
            <input
              type="range"
              min={0.5}
              max={1.0}
              step={0.02}
              value={portraitFitScale ?? 0.88}
              onChange={(e) => {
                const val = Number(e.target.value);
                setPortraitFitScale?.(val);
              }}
              className="mt-1.5 h-1.5 w-full cursor-pointer accent-blue-600"
            />
            <div className="mt-1 flex items-center justify-between gap-1">
              {[
                { label: '75%', val: 0.75 },
                { label: '80%', val: 0.8 },
                { label: '88% (荐)', val: 0.88 },
                { label: '95%', val: 0.95 },
                { label: '100%', val: 1.0 },
              ].map((chip) => (
                <button
                  key={chip.val}
                  type="button"
                  onClick={() => {
                    setPortraitFitScale?.(chip.val);
                    if (isFittedPortraitApplied) {
                      handleFitCompletePersonPortrait?.({ scaleRatio: chip.val });
                    }
                  }}
                  className={`rounded px-1.5 py-0.5 text-[10px] font-mono transition-colors cursor-pointer ${
                    Math.abs((portraitFitScale ?? 0.88) - chip.val) < 0.015
                      ? 'bg-blue-600 text-white font-semibold'
                      : 'border border-slate-200 bg-white text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  {chip.label}
                </button>
              ))}
            </div>
          </div>

          {/* 2. 垂直展示对齐 */}
          <div>
            <label className="text-xs font-medium text-slate-700 block mb-1">
              垂直展示位置 (Alignment)
            </label>
            <div className="grid grid-cols-3 gap-1">
              {[
                { id: 'top', label: '偏上' },
                { id: 'center', label: '居中 (荐)' },
                { id: 'bottom', label: '靠下站立' },
              ].map((pos) => {
                const active = (portraitFitVerticalAlign ?? 'center') === pos.id;
                return (
                  <button
                    key={pos.id}
                    type="button"
                    onClick={() => {
                      setPortraitFitVerticalAlign?.(pos.id as any);
                      if (isFittedPortraitApplied) {
                        handleFitCompletePersonPortrait?.({ verticalAlign: pos.id as any });
                      }
                    }}
                    className={`rounded border py-1.5 px-1 text-center text-[11px] font-medium transition-colors cursor-pointer min-h-[30px] ${
                      active
                        ? 'border-blue-600 bg-blue-600 text-white font-semibold shadow-xs'
                        : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    {pos.label}
                  </button>
                );
              })}
            </div>
            <p className="mt-1 text-[10px] text-slate-400">
              半身照推荐居中，全身站姿照推荐靠下
            </p>
          </div>

          {/* 3. 边框背景填充 */}
          <div>
            <label className="text-xs font-medium text-slate-700 block mb-1">
              边缘背景填充 (Background)
            </label>
            <div className="grid grid-cols-2 gap-1">
              {[
                { id: 'ambient-blur', label: '智能环境模糊' },
                { id: 'studio-dark', label: '沉浸演播暗色' },
                { id: 'solid-dark', label: '纯黑背景' },
                { id: 'solid-white', label: '极简纯白' },
              ].map((bg) => {
                const active = (portraitFitFillMode ?? 'ambient-blur') === bg.id;
                return (
                  <button
                    key={bg.id}
                    type="button"
                    onClick={() => {
                      setPortraitFitFillMode?.(bg.id as any);
                      if (isFittedPortraitApplied) {
                        handleFitCompletePersonPortrait?.({ fillMode: bg.id as any });
                      }
                    }}
                    className={`rounded border py-1 px-1.5 text-left text-[10px] font-medium transition-colors cursor-pointer truncate ${
                      active
                        ? 'border-blue-600 bg-blue-50 text-blue-900 font-semibold ring-1 ring-blue-600'
                        : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    {bg.label}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Fit notice */}
        {portraitFitNotice && !portraitFitNotice.startsWith('已覆盖当前照片') && (
          <div className="mt-2.5 flex items-center gap-1.5 rounded-lg bg-emerald-50 border border-emerald-200/80 px-2.5 py-1.5 text-[11px] font-medium text-emerald-800">
            <Check className="h-3.5 w-3.5 text-emerald-600 shrink-0" />
            <span>{portraitFitNotice}</span>
          </div>
        )}
      </div>
    )}

    {!analysis.detected &&
      selectedPresetId === 'custom' &&
      !isAnalyzingFace &&
      !analyzeError && (
        <p className="mt-2.5 text-xs text-slate-600">
手动模式：拖动人像上的标记对齐嘴部，或点上方「检测嘴部」重新自动检测。
        </p>
      )}

    {selectedPresetId === 'custom' && (
      <div className="mt-3 pt-3 border-t border-slate-100">
        <div className="flex flex-wrap items-center gap-2">
          <input
            type="text"
            value={portraitSaveName}
            onChange={(e) => setPortraitSaveName(e.target.value)}
            placeholder="Name photo (e.g. Octopus)"
            className="min-w-0 flex-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
          />
          <button
            type="button"
            onClick={handleSaveUploadedPortrait}
            disabled={isSavingPortrait}
            className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-medium text-white transition-colors hover:bg-blue-700 disabled:opacity-50 whitespace-nowrap min-h-[44px] sm:min-h-[36px] cursor-pointer"
          >
            <Save className="h-3.5 w-3.5" />
            {isSavingPortrait
              ? 'Saving...'
              : activeSavedPortraitId
                ? 'Update Saved'
                : 'Save Photo'}
          </button>
          <button
            type="button"
            onClick={handleDownloadCurrentPic}
            title="Download uploaded picture file"
            className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 whitespace-nowrap min-h-[44px] sm:min-h-[36px] cursor-pointer"
          >
            <Download className="h-3.5 w-3.5" />
            Download
          </button>
        </div>
        {portraitSaveNotice && (
          <p className="mt-1.5 inline-flex items-center gap-1 text-[11px] font-medium text-emerald-700">
            <Check className="h-3 w-3" />
            {portraitSaveNotice}
          </p>
        )}
      </div>
    )}

    {analyzeError && (
      <p className="mt-2.5 text-xs font-medium text-red-600">
        {analyzeError}
      </p>
    )}

      </div>

      {/* Group B: Sample Faces & Saved Portraits */}
      <div className="py-5 space-y-4">
        <div>
          <p className="text-xs font-semibold text-slate-800">
            样例人像
          </p>
      <div className="mt-2 grid grid-cols-3 sm:grid-cols-5 gap-2">
        {AVATAR_PRESETS.map((preset) => {
          const active = selectedPresetId === preset.id;
          return (
            <button
              key={preset.id}
              type="button"
              onClick={() => handleSelectPreset(preset.id)}
              className={`group flex flex-col overflow-hidden rounded-lg border text-left transition-colors ${
                active
                  ? 'border-blue-600 ring-1 ring-blue-600'
                  : 'border-slate-200 hover:border-slate-300'
              }`}
            >
              <div className="aspect-square w-full overflow-hidden bg-slate-100">
                <img
                  src={preset.imageUrl}
                  alt={preset.name}
                  referrerPolicy="no-referrer"
                  className="h-full w-full object-cover transition-transform duration-200 group-hover:scale-[1.03]"
                />
              </div>
              <span className="truncate px-1.5 py-1 text-[11px] font-medium text-slate-700">
                {preset.name.split(' ')[0]}
              </span>
            </button>
          );
        })}
      </div>
    </div>

    {/* Saved Uploaded Photos */}
    {savedPortraits.length > 0 && (
      <div className="mt-4 border-t border-slate-100 pt-3.5">
        <div className="flex items-center justify-between">
          <p className="text-xs font-medium text-slate-500">
            Saved Uploaded Photos ({savedPortraits.length})
          </p>
        </div>
        <div className="mt-2 grid grid-cols-3 gap-2 sm:grid-cols-5">
          {savedPortraits.map((item) => {
            const active =
              selectedPresetId === 'custom' &&
              activeSavedPortraitId === item.id;
            return (
              <div
                key={item.id}
                className={`group relative flex flex-col overflow-hidden rounded-lg border transition-colors ${
                  active
                    ? 'border-blue-600 ring-1 ring-blue-600'
                    : 'border-slate-200 hover:border-slate-300'
                }`}
              >
                <button
                  type="button"
                  onClick={() => handleApplySavedPortrait(item)}
                  className="flex flex-1 flex-col text-left cursor-pointer"
                  title={`Load ${item.name}`}
                >
                  <div className="aspect-square w-full overflow-hidden bg-slate-100">
                    <img
                      src={item.thumbnailDataUrl || item.imageDataUrl}
                      alt={item.name}
                      className="h-full w-full object-cover transition-transform duration-200 group-hover:scale-[1.03]"
                    />
                  </div>
                  <span className="truncate px-1.5 py-1 text-[11px] font-medium text-slate-700">
                    {item.name}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    handleDeleteSavedPortrait(item.id);
                  }}
                  title={`Delete ${item.name}`}
                  aria-label={`Delete ${item.name}`}
                  className="absolute top-1 right-1 flex h-11 w-11 sm:h-7 sm:w-7 items-center justify-center rounded-md bg-slate-950/75 text-white opacity-100 sm:opacity-0 transition-opacity sm:group-hover:opacity-100 hover:bg-red-600 cursor-pointer"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            );
          })}
        </div>
      </div>
    )}

      </div>

      {/* Group B2: Stage Standing Height & Backdrop Settings */}
      <div className="py-5 space-y-4 border-t border-slate-100">
        <div className="flex flex-col gap-0.5">
          <h3 className="text-sm font-semibold text-slate-900">
            舞台高度与背景 (Stage Standing Height & Backdrop)
          </h3>
          <p className="text-[11px] text-slate-500">
            调节人物在舞台上站立的垂直高度、身材比例缩放以及舞台背景模式
          </p>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          {/* Avatar Standing Vertical Height (avatarOffsetY) */}
          <div>
            <div className="flex items-center justify-between gap-2 text-xs">
              <label htmlFor="avatar-offset-y" className="font-medium text-slate-700">
                舞台站立高度 (Standing Height)
              </label>
              <div className="flex items-center gap-1.5">
                <span className="font-mono text-[11px] tabular-nums text-slate-900 font-semibold">
                  {(avatarOffsetY ?? 0) > 0 ? `+${avatarOffsetY}` : (avatarOffsetY ?? 0)} px
                </span>
                <button
                  type="button"
                  onClick={() => setAvatarOffsetY(0)}
                  className="rounded border border-slate-200 bg-white px-1.5 py-0.5 text-[10px] font-medium text-slate-600 hover:bg-slate-100 cursor-pointer"
                >
                  重置
                </button>
              </div>
            </div>
            <input
              id="avatar-offset-y"
              type="range"
              min={-120}
              max={120}
              step={2}
              value={avatarOffsetY ?? 0}
              onChange={(e) => setAvatarOffsetY(Number(e.target.value))}
              className="mt-2 h-1.5 w-full cursor-pointer accent-blue-600"
            />
            <div className="mt-1 flex justify-between text-[10px] text-slate-400 font-mono">
              <span>靠上 (-120px)</span>
              <span>居中 (0)</span>
              <span>靠下 (+120px)</span>
            </div>
          </div>

          {/* Avatar Scale / Stature */}
          <div>
            <div className="flex items-center justify-between gap-2 text-xs">
              <label htmlFor="avatar-scale-range" className="font-medium text-slate-700">
                人物身材缩放 (Stature Scale)
              </label>
              <span className="font-mono text-[11px] tabular-nums text-slate-900 font-semibold">
                {Math.round((avatarScale ?? 1.0) * 100)}%
              </span>
            </div>
            <input
              id="avatar-scale-range"
              type="range"
              min={0.4}
              max={1.3}
              step={0.05}
              value={avatarScale ?? 1.0}
              onChange={(e) => {
                const val = Number(e.target.value);
                setAvatarScale(val);
                setAvatarScaleInput(val.toFixed(2));
              }}
              className="mt-2 h-1.5 w-full cursor-pointer accent-blue-600"
            />
            <div className="mt-1 flex justify-between text-[10px] text-slate-400 font-mono">
              <span>微缩 (40%)</span>
              <span>标准 (100%)</span>
              <span>特写 (130%)</span>
            </div>
          </div>
        </div>

        {/* Backdrop Mode Selector */}
        <div className="pt-2">
          <label className="text-xs font-medium text-slate-700 block mb-1.5">
            舞台背景样式 (Backdrop Mode)
          </label>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            {[
              { id: 'stage-gradient', label: '舞台渐变', desc: '优雅暗色演播室' },
              { id: 'ambient-blur', label: '环境模糊', desc: '毛玻璃光晕' },
              { id: 'solid-dark', label: '纯黑背景', desc: '沉浸专业视效' },
              { id: 'transparent', label: '透明网格', desc: '棋盘格透明底' },
            ].map((mode) => {
              const active = (backdropMode ?? 'stage-gradient') === mode.id;
              return (
                <button
                  key={mode.id}
                  type="button"
                  onClick={() => setBackdropMode(mode.id as BackdropMode)}
                  className={`flex flex-col items-start rounded-lg border p-2 text-left transition-colors cursor-pointer min-h-[44px] ${
                    active
                      ? 'border-blue-600 bg-blue-50/60 ring-1 ring-blue-600 text-blue-950 font-semibold'
                      : 'border-slate-200 bg-white hover:border-slate-300 text-slate-700'
                  }`}
                >
                  <span className="text-xs">{mode.label}</span>
                  <span className="text-[10px] text-slate-400 truncate w-full mt-0.5">{mode.desc}</span>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Group C: Lip & Teeth Kinematics */}
      <div className="py-5 space-y-4">
        <div className="sticky top-12 sm:top-14 z-10 -mx-1 flex flex-wrap items-center justify-between gap-2 bg-white/95 px-1 py-2 backdrop-blur">
          <div className="flex flex-col gap-0.5">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-sm font-semibold text-slate-900">
                口型动力学
              </h3>
              <span className="text-[11px] text-slate-400">·</span>
              <span className="text-[11px] font-medium text-blue-700">
                {activeAnchorConfig ? activeAnchorConfig.name : 'Custom Profile'}
              </span>
            </div>
            <p className="text-[11px] text-slate-500">
              灵敏度、响应速度、抗抖阻尼与音频提前的唯一入口（口齿舌头页不再重复）；侧脸透视在锚点编辑器嘴巴部位调
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setSensitivity(1.25);
                setSensitivityInput('1.25');
                setVerticalSensitivity(1.0);
                setVerticalSensitivityInput('1.00');
                setHorizontalSensitivity(1.0);
                setHorizontalSensitivityInput('1.00');
                setSmoothing(0.25);
                setMouthResponse(1.25);
                setMouthDamping(0.25);
                setVisualLeadFrames(VISUAL_AUDIO_LEAD_FRAMES_25FPS);
                setVisualLeadInput(VISUAL_AUDIO_LEAD_FRAMES_25FPS.toFixed(2));
              }}
              className="rounded-md border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-600 hover:bg-slate-50 min-h-[44px] sm:min-h-[36px] cursor-pointer whitespace-nowrap"
            >
              恢复动力学默认
            </button>
          </div>
        </div>


        <div className="grid grid-cols-1 gap-x-5 gap-y-3.5 sm:grid-cols-2">
          <div>
            <div className="flex items-center justify-between gap-2 text-xs">
              <label
                htmlFor="jaw-sensitivity"
                title="Direct lip & jaw opening sensitivity multiplier"
                className="font-medium text-slate-700"
              >
                Lip Sensitivity
              </label>
              <div className="flex items-center gap-1">
                <input
                  id="jaw-sensitivity-number"
                  type="number"
                  min={0}
                  max={3.0}
                  step={0.05}
                  value={sensitivityInput}
                  aria-label="Lip Sensitivity multiplier"
                  onChange={(e) => {
                    const raw = e.target.value;
                    setSensitivityInput(raw);
                    if (raw.trim() === '' || raw === '.' || raw === '-.') {
                      return;
                    }
                    const num = Number(raw);
                    if (Number.isFinite(num)) {
                      const clamped = Math.round(Math.max(0, Math.min(3.0, num)) * 100) / 100;
                      setSensitivity(clamped);
                    }
                  }}
                  onBlur={() => {
                    const num = Number(sensitivityInput);
                    const next = Number.isFinite(num)
                      ? Math.round(Math.max(0, Math.min(3.0, num)) * 100) / 100
                      : sensitivity;
                    setSensitivity(next);
                    setSensitivityInput(next.toFixed(2));
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      (e.currentTarget as HTMLInputElement).blur();
                    }
                  }}
                  className="w-16 rounded border border-slate-200 bg-white min-h-[44px] sm:min-h-[32px] px-1.5 py-0.5 text-right font-mono text-[11px] tabular-nums text-slate-900 focus:border-blue-600 focus:outline-none"
                />
                <span className="font-mono text-[11px] text-slate-500">x</span>
              </div>
            </div>
            <input
              id="jaw-sensitivity"
              type="range"
              min={0}
              max={2.2}
              step={0.05}
              value={sensitivity}
              onChange={(e) => {
                const next = Math.round(Number(e.target.value) * 100) / 100;
                setSensitivity(next);
                setSensitivityInput(next.toFixed(2));
              }}
              title="Master lip & jaw sensitivity multiplier"
              className="mt-2 h-1.5 w-full cursor-pointer"
            />
          </div>

          <div>
            <div className="flex items-center justify-between gap-2 text-xs">
              <label
                htmlFor="vertical-jaw-sensitivity"
                title="Vertical jaw drop & mouth aperture opening sensitivity (纵向敏感度)"
                className="font-medium text-slate-700"
              >
                纵向敏感度 Vertical
              </label>
              <div className="flex items-center gap-1">
                <input
                  id="vertical-jaw-sensitivity-number"
                  type="number"
                  min={0}
                  max={2.5}
                  step={0.05}
                  value={verticalSensitivityInput}
                  aria-label="Vertical lip-sync sensitivity multiplier"
                  onChange={(e) => {
                    const raw = e.target.value;
                    setVerticalSensitivityInput(raw);
                    if (raw.trim() === '' || raw === '.' || raw === '-.') {
                      return;
                    }
                    const num = Number(raw);
                    if (Number.isFinite(num)) {
                      const clamped = Math.round(Math.max(0, Math.min(2.5, num)) * 100) / 100;
                      setVerticalSensitivity(clamped);
                    }
                  }}
                  onBlur={() => {
                    const num = Number(verticalSensitivityInput);
                    const next = Number.isFinite(num)
                      ? Math.round(Math.max(0, Math.min(2.5, num)) * 100) / 100
                      : verticalSensitivity;
                    setVerticalSensitivity(next);
                    setVerticalSensitivityInput(next.toFixed(2));
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      (e.currentTarget as HTMLInputElement).blur();
                    }
                  }}
                  className="w-16 rounded border border-slate-200 bg-white min-h-[44px] sm:min-h-[32px] px-1.5 py-0.5 text-right font-mono text-[11px] tabular-nums text-slate-900 focus:border-blue-600 focus:outline-none"
                />
                <span className="font-mono text-[11px] text-slate-500">x</span>
              </div>
            </div>
            <input
              id="vertical-jaw-sensitivity"
              type="range"
              min={0}
              max={2.5}
              step={0.05}
              value={verticalSensitivity}
              onChange={(e) => {
                const next = Math.round(Number(e.target.value) * 100) / 100;
                setVerticalSensitivity(next);
                setVerticalSensitivityInput(next.toFixed(2));
              }}
              title="Vertical jaw drop & mouth opening sensitivity (纵向敏感度)"
              className="mt-2 h-1.5 w-full cursor-pointer"
            />
          </div>

          <div>
            <div className="flex items-center justify-between gap-2 text-xs">
              <label
                htmlFor="horizontal-lip-sensitivity"
                title="Horizontal corner spread, smile stretch & O-pucker width sensitivity (横向敏感度)"
                className="font-medium text-slate-700"
              >
                横向敏感度 Horizontal
              </label>
              <div className="flex items-center gap-1">
                <input
                  id="horizontal-lip-sensitivity-number"
                  type="number"
                  min={0}
                  max={2.5}
                  step={0.05}
                  value={horizontalSensitivityInput}
                  aria-label="Horizontal lip-sync sensitivity multiplier"
                  onChange={(e) => {
                    const raw = e.target.value;
                    setHorizontalSensitivityInput(raw);
                    if (raw.trim() === '' || raw === '.' || raw === '-.') {
                      return;
                    }
                    const num = Number(raw);
                    if (Number.isFinite(num)) {
                      const clamped = Math.round(Math.max(0, Math.min(2.5, num)) * 100) / 100;
                      setHorizontalSensitivity(clamped);
                    }
                  }}
                  onBlur={() => {
                    const num = Number(horizontalSensitivityInput);
                    const next = Number.isFinite(num)
                      ? Math.round(Math.max(0, Math.min(2.5, num)) * 100) / 100
                      : horizontalSensitivity;
                    setHorizontalSensitivity(next);
                    setHorizontalSensitivityInput(next.toFixed(2));
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      (e.currentTarget as HTMLInputElement).blur();
                    }
                  }}
                  className="w-16 rounded border border-slate-200 bg-white min-h-[44px] sm:min-h-[32px] px-1.5 py-0.5 text-right font-mono text-[11px] tabular-nums text-slate-900 focus:border-blue-600 focus:outline-none"
                />
                <span className="font-mono text-[11px] text-slate-500">x</span>
              </div>
            </div>
            <input
              id="horizontal-lip-sensitivity"
              type="range"
              min={0}
              max={2.5}
              step={0.05}
              value={horizontalSensitivity}
              onChange={(e) => {
                const next = Math.round(Number(e.target.value) * 100) / 100;
                setHorizontalSensitivity(next);
                setHorizontalSensitivityInput(next.toFixed(2));
              }}
              title="Horizontal lip corner spread & O-pucker width sensitivity (横向敏感度)"
              className="mt-2 h-1.5 w-full cursor-pointer"
            />
            <p className="mt-1 text-[11px] text-slate-500">1.00x 为自然档（推荐）；曲线已柔和，调大只缓增、不再横向拉扯脸颊</p>
          </div>

          <div>
            <div className="flex items-center justify-between text-xs">
              <label
                htmlFor="mouth-response"
                title="Jaw & lip tracking speed — raise for zero-lag snappy speech transitions, lower for heavier inertia"
                className="font-medium text-slate-700"
              >
                Jaw Response
              </label>
              <span className="font-mono tabular-nums text-slate-900">
                {mouthResponse.toFixed(2)}x
              </span>
            </div>
            <input
              id="mouth-response"
              type="range"
              min={0.5}
              max={2.5}
              step={0.05}
              value={mouthResponse}
              onChange={(e) => setMouthResponse(Number(e.target.value))}
              title="Jaw & lip tracking speed — raise for zero-lag snappy transitions"
              className="mt-2 h-1.5 w-full cursor-pointer"
            />
          </div>

          <div>
            <div className="flex items-center justify-between text-xs">
              <label
                htmlFor="mouth-damping"
                title="Anti-jitter & C1 turnaround damping — 0% disables extra corner/mic-envelope delay; raise to smooth fast wide chatter"
                className="font-medium text-slate-700"
              >
                Anti-Jitter Damping
              </label>
              <span className="font-mono tabular-nums text-slate-900">
                {Math.round(mouthDamping * 100)}%
              </span>
            </div>
            <input
              id="mouth-damping"
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={mouthDamping}
              onChange={(e) => setMouthDamping(Number(e.target.value))}
              title="Anti-jitter & C1 turnaround damping — 0% for lowest lag, raise to tame rapid jitter"
              className="mt-2 h-1.5 w-full cursor-pointer"
            />
          </div>

          <div>
            <div className="flex items-center justify-between text-xs">
              <label
                htmlFor="mouth-smoothing"
                title="Filter smoothing strength — 0% passes direct curves cleanly; raise to blend noisy mic audio"
                className="font-medium text-slate-700"
              >
                Smoothing
              </label>
              <span className="font-mono tabular-nums text-slate-900">
                {Math.round(smoothing * 100)}%
              </span>
            </div>
            <input
              id="mouth-smoothing"
              type="range"
              min={0}
              max={0.85}
              step={0.05}
              value={smoothing}
              onChange={(e) => setSmoothing(Number(e.target.value))}
              className="mt-2 h-1.5 w-full cursor-pointer"
            />
          </div>

          <div>
            <div className="flex items-center justify-between gap-2 text-xs">
              <label
                htmlFor="visual-lead-frames"
                title="Shifts mouth keyframes relative to audio at 25fps (+ = mouth leads audio, - = mouth delays; 0.05f = 2ms)"
                className="font-medium text-slate-700"
              >
                Audio Lead
              </label>
              <div className="flex items-center gap-1">
                <span className="font-mono text-[10px] tabular-nums text-slate-400">
                  ({Math.round(visualLeadFrames * 40) >= 0 ? '+' : ''}
                  {Math.round(visualLeadFrames * 40)}ms)
                </span>
                <input
                  id="visual-lead-number"
                  type="number"
                  min={-10}
                  max={15}
                  step={0.05}
                  value={visualLeadInput}
                  aria-label="Audio Lead in frames (25fps)"
                  onChange={(e) => {
                    const raw = e.target.value;
                    setVisualLeadInput(raw);
                    if (raw.trim() === '' || raw === '-' || raw === '.' || raw === '-.') {
                      return;
                    }
                    const num = Number(raw);
                    if (Number.isFinite(num)) {
                      const clamped = Math.round(Math.max(-10, Math.min(15, num)) * 100) / 100;
                      setVisualLeadFrames(clamped);
                    }
                  }}
                  onBlur={() => {
                    const num = Number(visualLeadInput);
                    const next = Number.isFinite(num)
                      ? Math.round(Math.max(-10, Math.min(15, num)) * 100) / 100
                      : visualLeadFrames;
                    setVisualLeadFrames(next);
                    setVisualLeadInput(next.toFixed(2));
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      (e.currentTarget as HTMLInputElement).blur();
                    }
                  }}
                  className="w-16 rounded border border-slate-200 bg-white min-h-[44px] sm:min-h-[32px] px-1.5 py-0.5 text-right font-mono text-[11px] tabular-nums text-slate-900 focus:border-blue-600 focus:outline-none"
                />
                <span className="font-mono text-[11px] text-slate-500">f</span>
              </div>
            </div>
            <input
              id="visual-lead-frames"
              type="range"
              min={-10}
              max={15}
              step={0.05}
              value={visualLeadFrames}
              onChange={(e) => {
                const next = Math.round(Number(e.target.value) * 100) / 100;
                setVisualLeadFrames(next);
                setVisualLeadInput(next.toFixed(2));
              }}
              className="mt-2 h-1.5 w-full cursor-pointer"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3">
          <span className="text-[11px] text-slate-500">
            牙齿、牙龈、舌头与大笑/O 型嘟嘴在口齿舌头页调
          </span>
          <button
            type="button"
            onClick={() => {
              setStudioInspectorTab('oral');
              if (!isLiveRef.current) setOralDebugActive(true);
            }}
            className="inline-flex items-center gap-1 text-xs font-semibold text-blue-600 hover:text-blue-700 hover:underline whitespace-nowrap cursor-pointer"
          >
            去口齿舌头 →
          </button>
        </div>

      </div>

      {/* 眼眉镜: eye shape/eyelid/pupil, brows, glasses (own section;
          previously nested inside 口型动力学) */}
      <div className="py-5 space-y-4">
        <div>
          <h3 className="text-sm font-semibold text-slate-900">眼眉镜</h3>
          <p className="text-[11px] text-slate-500">眼型、眼睑、瞳孔、睫毛、眉毛与眼镜框保护的参数入口；轮廓锚点在锚点编辑器里拖</p>
        </div>
        <EyeCustomizationPanel
    bufferRef={bufferRef}
    glassesSymmetric={glassesSymmetric}
    handleApplyEyeMaskPreset={handleApplyEyeMaskPreset}
    handleApplyEyebrowPreset={handleApplyEyebrowPreset}
    handleApplyGlassesPreset={handleApplyGlassesPreset}
    handleAutoAdaptEyeOcclusionFromPerspective={handleAutoAdaptEyeOcclusionFromPerspective}
    handleChangePupilSymmetry={handleChangePupilSymmetry}
    handleResetEyeCustomization={handleResetEyeCustomization}
    handleResetEyebrowConfig={handleResetEyebrowConfig}
    handleResetGlassesConfig={handleResetGlassesConfig}
    handleSetIrisScale={handleSetIrisScale}
    handleToggleSyncBothEyes={handleToggleSyncBothEyes}
    handleUpdateEyeCustomConfig={handleUpdateEyeCustomConfig}
    handleUpdateEyeMaskShape={handleUpdateEyeMaskShape}
    handleUpdateEyePerspectiveOcclusion={handleUpdateEyePerspectiveOcclusion}
    handleUpdateEyebrowConfig={handleUpdateEyebrowConfig}
    handleUpdateGlassesConfig={handleUpdateGlassesConfig}
    handleUpdateSymmetricPupilPosition={handleUpdateSymmetricPupilPosition}
    irisScaleTarget={irisScaleTarget}
    isolateGlassesLayer={isolateGlassesLayer}
    landmarks={landmarks}
    landmarksRef={landmarksRef}
    occlusionEditSide={occlusionEditSide}
    previewEyeInEditor={previewEyeInEditor}
    previewMaxClosureRef={previewMaxClosureRef}
    pupilSymmetry={pupilSymmetry}
    setEditingAnchors={setEditingAnchors}
    setGlassesSymmetric={setGlassesSymmetric}
    setIrisScaleTarget={setIrisScaleTarget}
    setIsolateGlassesLayer={setIsolateGlassesLayer}
    setLandmarks={setLandmarks}
    setOcclusionEditSide={setOcclusionEditSide}
    setPreviewEyeInEditor={setPreviewEyeInEditor}
    setPreviewMaxClosure={setPreviewMaxClosure}
    setStudioInspectorTab={setStudioInspectorTab}
    standbyOcularVersionRef={standbyOcularVersionRef}
    />
      </div>

      {/* Group D: 角色档案 */}
      <div className="pt-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => setShowSavedAnchors((v) => !v)}
          aria-expanded={showSavedAnchors}
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-800 hover:text-blue-600 transition-colors cursor-pointer"
        >
          <ChevronDown
            className={`h-3.5 w-3.5 text-slate-500 transition-transform duration-150 ${
              showSavedAnchors ? 'rotate-180' : ''
            }`}
          />
          <span>Avatar Profiles (avatar.json)</span>
          <span className="font-normal text-slate-400 tabular-nums">
            ({savedAnchors.length})
          </span>
        </button>
        <div className="flex flex-wrap items-center gap-1.5">
          {anchorSaveNotice && (
            <span className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-700">
              <Check className="h-3 w-3" />
              {anchorSaveNotice}
            </span>
          )}
          <button
            type="button"
            onClick={() => {
              setAvatarProfileModalTab('overview');
              setShowAvatarProfileModal(true);
            }}
            title="Open Avatar Profile Studio (Overview, AI Prompt, Paste & Apply JSON)"
            className="inline-flex min-h-[44px] sm:min-h-[36px] items-center gap-1.5 rounded-md border border-blue-200 bg-blue-50 px-2.5 py-1 text-[11px] font-medium text-blue-700 hover:bg-blue-100 whitespace-nowrap cursor-pointer"
          >
            <Sparkles className="h-3 w-3" />
            <span>Profile &amp; AI Studio</span>
          </button>
          <button
            type="button"
            onClick={handleExportAnchorJson}
            title="下载完整 avatar.json"
            className="inline-flex min-h-[44px] sm:min-h-[36px] items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-600 hover:bg-slate-50 whitespace-nowrap cursor-pointer"
          >
            <FileDown className="h-3 w-3" />
            Export
          </button>
          <button
            type="button"
            onClick={() => anchorImportInputRef.current?.click()}
            title="从文件导入 avatar.json 并应用到当前图片"
            className="inline-flex min-h-[44px] sm:min-h-[36px] items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-600 hover:bg-slate-50 whitespace-nowrap cursor-pointer"
          >
            <FileUp className="h-3 w-3" />
            Import
          </button>
          <input
            ref={anchorImportInputRef}
            type="file"
            accept="application/json,.json"
            className="sr-only"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) handleImportAnchorJson(file);
              e.target.value = '';
            }}
          />
        </div>
      </div>

      <div className="mt-2.5 flex items-center gap-2">
        <input
          type="text"
          value={anchorConfigName}
          onChange={(e) => setAnchorConfigName(e.target.value)}
          placeholder={`Profile name (e.g. ${analysis.speciesOrLabel.split(' ')[0]} Avatar)`}
          className="min-w-0 flex-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
        />
        <button
          type="button"
          onClick={() => {
            handleSaveAnchorConfig();
            setShowSavedAnchors(true);
          }}
          className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-medium text-white transition-colors hover:bg-slate-800 whitespace-nowrap min-h-[44px] sm:min-h-[36px] cursor-pointer"
        >
          <Save className="h-3.5 w-3.5" />
          Save Profile
        </button>
      </div>

      {showSavedAnchors && (
        savedAnchors.length > 0 ? (
          <ul className="mt-2.5 max-h-44 divide-y divide-slate-100 overflow-y-auto rounded-lg border border-slate-200 bg-slate-50/40">
            {savedAnchors.map((cfg) => {
              const isDefault = defaultAnchorId === cfg.id;
              return (
                <li
                  key={cfg.id}
                  className={`flex items-center justify-between gap-2 px-2.5 py-2 transition-colors ${
                    isDefault ? 'bg-amber-50/50' : 'hover:bg-slate-50'
                  }`}
                >
                  <div className="flex min-w-0 items-center gap-2">
                    {cfg.thumbnailDataUrl && (
                      <img
                        src={cfg.thumbnailDataUrl}
                        alt={cfg.name}
                        className="h-7 w-7 shrink-0 rounded object-cover ring-1 ring-slate-200"
                      />
                    )}
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <p className="truncate text-xs font-medium text-slate-800">
                          {cfg.name}
                        </p>
                        {isDefault && (
                          <span className="shrink-0 text-[10px] font-semibold text-amber-700">
                            · Default
                          </span>
                        )}
                      </div>
                      <p className="truncate text-[11px] text-slate-500">
                        <span className="capitalize">{cfg.mouthStyle}</span>
                        {typeof cfg.sensitivity === 'number' && (
                          <>
                            <span aria-hidden="true"> · </span>
                            <span className="tabular-nums" title="Lip Sensitivity (Master / Vertical / Horizontal)">
                              Lip {cfg.sensitivity.toFixed(2)}x
                              {(typeof cfg.verticalSensitivity === 'number' || typeof cfg.horizontalSensitivity === 'number')
                                ? ` (V ${(cfg.verticalSensitivity ?? 1).toFixed(2)}/H ${(cfg.horizontalSensitivity ?? 1).toFixed(2)})`
                                : ''}
                            </span>
                          </>
                        )}
                        {typeof cfg.mouthResponse === 'number' && (
                          <>
                            <span aria-hidden="true"> · </span>
                            <span className="tabular-nums" title="Jaw Response Speed">
                              Resp {cfg.mouthResponse.toFixed(2)}x
                            </span>
                          </>
                        )}
                        {typeof cfg.mouthDamping === 'number' && (
                          <>
                            <span aria-hidden="true"> · </span>
                            <span className="tabular-nums" title="Anti-Jitter Damping">
                              Damp {Math.round(cfg.mouthDamping * 100)}%
                            </span>
                          </>
                        )}
                        {typeof cfg.smoothing === 'number' && (
                          <>
                            <span aria-hidden="true"> · </span>
                            <span className="tabular-nums" title="Mouth Smoothing">
                              Smooth {Math.round(cfg.smoothing * 100)}%
                            </span>
                          </>
                        )}
                        {typeof cfg.visualLeadFrames === 'number' && (
                          <>
                            <span aria-hidden="true"> · </span>
                            <span className="tabular-nums" title="Audio Lead (25fps frames)">
                              Lead {cfg.visualLeadFrames.toFixed(2)}f
                            </span>
                          </>
                        )}
                        {typeof cfg.teethBalance === 'number' && (
                          <>
                            <span aria-hidden="true"> · </span>
                            <span className="tabular-nums" title="Teeth Size / Balance">
                              Teeth {cfg.teethBalance.toFixed(2)}x
                            </span>
                          </>
                        )}
                        {typeof cfg.teethGap === 'number' && (
                          <>
                            <span aria-hidden="true"> · </span>
                            <span className="tabular-nums" title="Teeth Gap / Spacing">
                              Gap {cfg.teethGap.toFixed(2)}x
                            </span>
                          </>
                        )}
                        {typeof cfg.avatarScale === 'number' && cfg.avatarScale < 0.99 && (
                          <>
                            <span aria-hidden="true"> · </span>
                            <span className="font-semibold text-blue-700 tabular-nums" title="Avatar Stature / Dwarf scale">
                              Dwarf {Math.round(cfg.avatarScale * 100)}%
                            </span>
                          </>
                        )}
                        <span aria-hidden="true"> · </span>
                        <span className="tabular-nums">
                          {new Date(cfg.updatedAt).toLocaleDateString()}
                        </span>
                      </p>
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-1">
                    <button
                      type="button"
                      onClick={() => handleToggleDefaultAnchor(cfg)}
                      title={
                        isDefault
                          ? 'Default anchor profile (click to unset)'
                          : 'Make default anchor profile on startup'
                      }
                      aria-pressed={isDefault}
                      className={`inline-flex items-center gap-1 rounded-md border px-2 py-1 text-[11px] font-medium transition-colors whitespace-nowrap min-h-[44px] sm:min-h-[36px] cursor-pointer ${
                        isDefault
                          ? 'border-amber-300 bg-amber-100 text-amber-900 hover:bg-amber-200/70'
                          : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-100'
                      }`}
                    >
                      <Star
                        className={`h-3 w-3 ${
                          isDefault
                            ? 'fill-amber-500 text-amber-600'
                            : 'text-slate-400'
                        }`}
                      />
                      {isDefault ? 'Default' : 'Set Default'}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleApplySavedAnchor(cfg)}
                      className="rounded-md border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100 whitespace-nowrap min-h-[44px] sm:min-h-[36px] cursor-pointer"
                    >
                      Apply
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteSavedAnchor(cfg.id)}
                      title="Delete saved anchor config"
                      aria-label={`Delete ${cfg.name}`}
                      className="rounded-md p-1 text-slate-400 transition-colors hover:bg-red-50 hover:text-red-600 cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="mt-2 text-[11px] text-slate-500">
            Adjust anchors on any portrait and click Save Anchors to reuse them anytime.
          </p>
        )
      )}
      </div>
    </div>
  );
}
