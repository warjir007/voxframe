// Performance tab prop contract (split from PerformanceTab.tsx).
import { type Dispatch, type SetStateAction } from 'react';
import { type AnchorOrganTab } from '../../lib/anchorTransforms';
import {
  type AvatarExpression,
  type AvatarVfxMode,
  type BodyMotionMode,
  type BodyRigState,
  type EmotionOcularConfigMap,
  type ExternalMotionDriveFrame,
  type EyebrowConfig,
  type EyeMotionConfig,
  type EyeMotionPresetId,
  type FaceAnalysisResult,
  type FaceLandmarks,
  type GestureIntent,
  type MouthExpressiveConfig,
  type RigAnimationClip,
} from '../../../core/types';

export interface PerformanceTabProps {
  activeAnimationId: string | null;
  activeGestureLabelRef: { current: HTMLParagraphElement | null | null };
  analysis: FaceAnalysisResult;
  animationLoopMode: boolean;
  applyEmotionOcularJsonText: (rawText: string, mode?: 'merge' | 'replace') => any;
  autoExpression: boolean;
  avatarEmotionIntensityRef: { current: number };
  avatarExpression: AvatarExpression;
  avatarExpressionRef: { current: AvatarExpression };
  avatarScale: number;
  bodyMotionEnabled: boolean;
  bodyMotionIntensity: number;
  bodyMotionMode: BodyMotionMode;
  bodyRig: BodyRigState;
  bodyRigNotice: string | null;
  browLidCoupling: number;
  characterAnimations: RigAnimationClip[];
  configEmotionId: AvatarExpression;
  copiedRules: boolean;
  editingAnchors: boolean;
  emotionAiContext: string;
  emotionAiRule: string;
  emotionAiScope: 'core' | 'all';
  emotionAiSummary: string | null;
  emotionJsonError: string | null;
  emotionJsonFileInputRef: { current: HTMLInputElement | null | null };
  emotionJsonNotice: string | null;
  emotionJsonText: string;
  emotionOcularMap: EmotionOcularConfigMap;
  emotionTransitionMs: number;
  externalDriveError: string | null;
  externalDriveFrame: ExternalMotionDriveFrame | null;
  externalDriveJson: any;
  eyebrowRaise: number;
  gestureIntensity: number;
  gesturesEnabled: boolean;
  handleApplyExternalDriveJson: () => any;
  handleApplyEyeMotionPreset: (presetId: EyeMotionPresetId) => any;
  handleCopyPromptRules: () => any;
  handleDetectBodyRig: () => any;
  handleEmotionOcularJsonFile: (file: File) => any;
  handleExportBodyRigJson: () => any;
  handleExportEmotionOcularJson: () => any;
  handleGenerateEmotionOcularWithAi: () => any;
  handleResetEyeMotionConfig: () => any;
  handleUpdateEyeMotionConfig: (patch: Partial<EyeMotionConfig>) => any;
  handleUpdateEyebrowConfig: (patch: Partial<EyebrowConfig>) => any;
  heartbeatBpm: number;
  heartbeatEnabled: boolean;
  isDetectingBodyRig: boolean;
  isGeneratingEmotionJson: boolean;
  isLive: boolean;
  landmarks: FaceLandmarks;
  lastEmotionUpdateTimeRef: { current: number };
  liveBpmTextRef: { current: HTMLSpanElement | null | null };
  manualGestureOverride: GestureIntent | null;
  previewEmotionMappingOnStage: boolean;
  setActiveAnimationId: Dispatch<SetStateAction<string | null>>;
  setAnchorEditTarget: Dispatch<SetStateAction<'face' | 'body'>>;
  setAnchorOrganTab: Dispatch<SetStateAction<AnchorOrganTab>>;
  setBodyDragMode?: Dispatch<SetStateAction<'setup' | 'ik' | 'preview'>>;
  setShowBodyMuscleOverlay?: Dispatch<SetStateAction<boolean>>;
  setAnimationLoopMode: Dispatch<SetStateAction<boolean>>;
  setAutoExpression: Dispatch<SetStateAction<boolean>>;
  setAvatarEmotionIntensity: Dispatch<SetStateAction<number>>;
  setAvatarExpression: Dispatch<SetStateAction<AvatarExpression>>;
  setAvatarScale: Dispatch<SetStateAction<number>>;
  setAvatarScaleInput: Dispatch<SetStateAction<string>>;
  setBodyMotionEnabled: Dispatch<SetStateAction<boolean>>;
  setBodyMotionIntensity: Dispatch<SetStateAction<number>>;
  setBodyMotionMode: Dispatch<SetStateAction<BodyMotionMode>>;
  setBodyRig: Dispatch<SetStateAction<BodyRigState>>;
  setBrowLidCoupling: Dispatch<SetStateAction<number>>;
  setConfigEmotionId: Dispatch<SetStateAction<AvatarExpression>>;
  setEditingAnchors: Dispatch<SetStateAction<boolean>>;
  setEmotionAiContext: Dispatch<SetStateAction<string>>;
  setEmotionAiRule: Dispatch<SetStateAction<string>>;
  setEmotionAiScope: Dispatch<SetStateAction<'core' | 'all'>>;
  setEmotionJsonError: Dispatch<SetStateAction<string | null>>;
  setEmotionJsonNotice: Dispatch<SetStateAction<string | null>>;
  setEmotionJsonText: Dispatch<SetStateAction<string>>;
  setEmotionOcularMap: Dispatch<SetStateAction<EmotionOcularConfigMap>>;
  setEmotionTransitionMs: Dispatch<SetStateAction<number>>;
  setExternalDriveFrame: Dispatch<SetStateAction<ExternalMotionDriveFrame | null>>;
  setExternalDriveJson: Dispatch<SetStateAction<any>>;
  setEyebrowRaise: Dispatch<SetStateAction<number>>;
  setGestureIntensity: Dispatch<SetStateAction<number>>;
  setGesturesEnabled: Dispatch<SetStateAction<boolean>>;
  setHandAnchorStudioSide: Dispatch<SetStateAction<'left' | 'right'>>;
  setHeartbeatBpm: Dispatch<SetStateAction<number>>;
  setHeartbeatEnabled: Dispatch<SetStateAction<boolean>>;
  setManualGestureOverride: Dispatch<SetStateAction<GestureIntent | null>>;
  setPreviewEmotionMappingOnStage: Dispatch<SetStateAction<boolean>>;
  setSelectedAnchorKey: Dispatch<SetStateAction<string | null>>;
  setShowBodySkeleton: Dispatch<SetStateAction<boolean>>;
  setShowEmotionJsonAiPanel: Dispatch<SetStateAction<boolean>>;
  setShowEmotionRealismAdvanced: Dispatch<SetStateAction<boolean>>;
  setShowExternalDrivePanel: Dispatch<SetStateAction<boolean>>;
  setShowHandAnchorStudio: Dispatch<SetStateAction<boolean>>;
  setShowMotionStudio: Dispatch<SetStateAction<boolean>>;
  setShowPromptPreview: Dispatch<SetStateAction<boolean>>;
  setVfxMode: Dispatch<SetStateAction<AvatarVfxMode>>;
  showBodySkeleton: boolean;
  showEmotionJsonAiPanel: boolean;
  showEmotionRealismAdvanced: boolean;
  showExternalDrivePanel: boolean;
  showPromptPreview: boolean;
  standbyOcularVersionRef: { current: number };
  targetEmotionIntensityRef: { current: number };
  vfxMode: AvatarVfxMode;
  mouthExpressiveConfig?: MouthExpressiveConfig;
  portraitSrc?: string;
  onChangeMouthExpressiveConfig?: (next: MouthExpressiveConfig) => void;
  onOpenEmotionMouthAnchorEditor?: (emotionId: AvatarExpression) => void;
}

