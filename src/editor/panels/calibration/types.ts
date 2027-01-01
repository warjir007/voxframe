// 校准板块共享类型：CastTabProps 为组装层契约，各分区只 Pick 自己领域的那部分（窄 props）。
// former App locals arrive as props.
import { type Dispatch, type SetStateAction } from 'react';
import { type PreparedPortrait } from '../../../player/api/lipSyncRenderer';
import { type SubtitleStyle } from '../../../player/api/subtitleEngine';
import { type VoiceTimbreSettings } from '../../../core/voiceTimbre';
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
} from '../../../core/types';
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
import {
  type PortraitFitFillMode,
  type PortraitVerticalAlign,
  type FitPortraitOptions,
} from '../../../core/helpers/fullPortraitFitter';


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
