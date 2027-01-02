// Split from avatarProfile.ts (behaviour-preserving modularization): types responsibility.
import { AVATAR_PROFILE_SCHEMA } from './core';
import { AvatarExpression, AvatarVfxMode, BackdropMode, BodyMotionMode, BodyRigState, DefaultLanguage, DentalArchConfig, EmotionOcularConfigMap, EyeCustomConfig, EyeMotionConfig, EyebrowConfig, FaceLandmarks, GlassesFrameConfig, MouthExpressiveConfig, MouthPerspectiveConfig, MouthStyle, RigAnimationClip, SubjectType, ThroatMotionConfig, VoiceOption, VoiceTimbreProfile } from '../../../core/types';

export type SubtitleStyleOption = 'classic' | 'cinema' | 'minimal';

export type AvatarCoordSpace = 'square-crop' | 'full-image';

export interface PortraitCropGeometry {
  naturalWidth: number;
  naturalHeight: number;
  crop: {
    sx: number;
    sy: number;
    sw: number;
    sh: number;
  };
}

export interface AvatarProfileJson {
  $schema: typeof AVATAR_PROFILE_SCHEMA;
  version: 2;
  coordSpace?: AvatarCoordSpace;
  name: string;
  exportedAt: string;
  presetId?: string;
  identity: {
    subjectType: SubjectType;
    speciesOrLabel: string;
    mouthStyle: MouthStyle;
  };
  landmarks: FaceLandmarks;
  lipSync: {
    sensitivity: number;
    verticalSensitivity?: number;
    horizontalSensitivity?: number;
    smoothing: number;
    mouthResponse: number;
    mouthDamping: number;
    visualLeadFrames: number;
    teethBalance: number;
    teethGap: number;
  };
  oral: {
    dentalConfig: DentalArchConfig;
    mouthExpressiveConfig: MouthExpressiveConfig;
    mouthPerspective: MouthPerspectiveConfig;
    throatConfig?: ThroatMotionConfig;
  };
  eyesAndBrows: {
    leftEyeRadius: number;
    rightEyeRadius: number;
    leftIrisScale: number;
    rightIrisScale: number;
    syncBothEyes: boolean;
    eyebrowRaise: number;
    browLidCoupling: number;
    leftEyeConfig?: EyeCustomConfig;
    rightEyeConfig?: EyeCustomConfig;
    eyebrowConfig: EyebrowConfig;
    eyeMotionConfig?: EyeMotionConfig;
    glassesConfig: GlassesFrameConfig;
  };
  expression: {
    autoExpression: boolean;
    defaultExpression: AvatarExpression;
    emotionIntensity: number;
    emotionTransitionMs: number;
    vfxMode: AvatarVfxMode;
    emotionOcularMap: EmotionOcularConfigMap;
  };
  voice: {
    defaultLanguage: DefaultLanguage;
    ttsVoice: VoiceOption;
    ttsStyle: string;
    browserPitch: number;
    browserRate: number;
    voiceTimbre: VoiceTimbreProfile;
  };
  stageAndBody: {
    avatarScale: number;
    avatarOffsetY: number;
    backdropMode: BackdropMode;
    heartbeatEnabled: boolean;
    heartbeatBpm: number;
    gesturesEnabled: boolean;
    gestureIntensity: number;
    bodyMotionEnabled: boolean;
    bodyMotionMode: BodyMotionMode;
    bodyMotionIntensity: number;
    subtitlesEnabled: boolean;
    subtitleStyle: SubtitleStyleOption;
    bodyRig?: BodyRigState;
    animations?: RigAnimationClip[];
    activeAnimationId?: string;
  };
  tuning?: {
    paramTuning?: Record<string, number>;
    speechPlaybackSpeed?: number;
  };
}

export interface AvatarProfileBuildInput {
  name: string;
  presetId?: string;
  subjectType: SubjectType;
  speciesOrLabel: string;
  mouthStyle: MouthStyle;
  landmarks: FaceLandmarks;
  sensitivity: number;
  verticalSensitivity?: number;
  horizontalSensitivity?: number;
  smoothing: number;
  mouthResponse: number;
  mouthDamping: number;
  visualLeadFrames: number;
  teethBalance: number;
  teethGap: number;
  dentalConfig: DentalArchConfig;
  mouthExpressiveConfig: MouthExpressiveConfig;
  eyebrowRaise: number;
  browLidCoupling: number;
  autoExpression: boolean;
  avatarExpression: AvatarExpression;
  avatarEmotionIntensity: number;
  emotionTransitionMs: number;
  emotionOcularMap: EmotionOcularConfigMap;
  vfxMode: AvatarVfxMode;
  defaultLanguage: DefaultLanguage;
  ttsVoice: VoiceOption;
  ttsStyle: string;
  browserPitch: number;
  browserRate: number;
  voiceTimbre: VoiceTimbreProfile;
  avatarScale: number;
  avatarOffsetY: number;
  backdropMode: BackdropMode;
  heartbeatEnabled: boolean;
  heartbeatBpm: number;
  gesturesEnabled: boolean;
  gestureIntensity: number;
  bodyMotionEnabled: boolean;
  bodyMotionMode: BodyMotionMode;
  bodyMotionIntensity: number;
  subtitlesEnabled: boolean;
  subtitleStyle: SubtitleStyleOption;
  bodyRig?: BodyRigState;
  animations?: RigAnimationClip[];
  activeAnimationId?: string | null;
  paramTuning?: Record<string, number>;
  speechPlaybackSpeed?: number;
}

export interface ParsedAvatarProfile {
  name?: string;
  presetId?: string;
  subjectType?: SubjectType;
  speciesOrLabel?: string;
  mouthStyle?: MouthStyle;
  landmarks: FaceLandmarks;
  sensitivity?: number;
  verticalSensitivity?: number;
  horizontalSensitivity?: number;
  smoothing?: number;
  mouthResponse?: number;
  mouthDamping?: number;
  visualLeadFrames?: number;
  teethBalance?: number;
  teethGap?: number;
  dentalConfig?: DentalArchConfig;
  mouthExpressiveConfig?: MouthExpressiveConfig;
  mouthPerspective?: MouthPerspectiveConfig;
  eyebrowRaise?: number;
  browLidCoupling?: number;
  eyebrowConfig?: EyebrowConfig;
  glassesConfig?: GlassesFrameConfig;
  autoExpression?: boolean;
  avatarExpression?: AvatarExpression;
  avatarEmotionIntensity?: number;
  emotionTransitionMs?: number;
  emotionOcularMap?: EmotionOcularConfigMap;
  vfxMode?: AvatarVfxMode;
  defaultLanguage?: DefaultLanguage;
  ttsVoice?: VoiceOption;
  ttsStyle?: string;
  browserPitch?: number;
  browserRate?: number;
  voiceTimbre?: VoiceTimbreProfile;
  avatarScale?: number;
  avatarOffsetY?: number;
  backdropMode?: BackdropMode;
  heartbeatEnabled?: boolean;
  heartbeatBpm?: number;
  gesturesEnabled?: boolean;
  gestureIntensity?: number;
  bodyMotionEnabled?: boolean;
  bodyMotionMode?: BodyMotionMode;
  bodyMotionIntensity?: number;
  subtitlesEnabled?: boolean;
  subtitleStyle?: SubtitleStyleOption;
  bodyRig?: BodyRigState;
  animations?: RigAnimationClip[];
  activeAnimationId?: string | null;
  paramTuning?: Record<string, number>;
  speechPlaybackSpeed?: number;
}

export type ParseAvatarProfileResult =
  | {
      ok: true;
      profile: ParsedAvatarProfile;
      appliedGroups: string[];
      warnings: string[];
    }
  | {
      ok: false;
      error: string;
    };
