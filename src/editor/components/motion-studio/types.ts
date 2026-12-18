/** Props contract and shared types for the motion choreography studio. */
import React from 'react';
import type { BodySegRigCache } from '../../../player/api/bodyRigEngine';
import type { ArmGestureRig } from '../../../player/api/lipSyncRenderer';
import type { BackdropMode, BodyRigState, DentalArchConfig, FaceLandmarks, MouthExpressiveConfig, MouthStyle, RigAnimationClip, RigAnimationKeyframe, SubjectType } from '../../../core/types';

export interface MotionChoreographyStudioModalProps {
  isOpen: boolean;
  onClose: () => void;
  bodyRig: BodyRigState | null;
  bodySegCache: BodySegRigCache | null;
  sourceCanvas?: HTMLCanvasElement | null;
  sourcePixels?: Uint8ClampedArray;
  eyelidColorLeft?: string;
  eyelidColorRight?: string;
  skinLuminance?: number;
  armRig?: ArmGestureRig;
  landmarks: FaceLandmarks;
  mouthStyle: MouthStyle;
  dentalConfig?: DentalArchConfig | null;
  mouthExpressiveConfig?: MouthExpressiveConfig | null;
  avatarScale?: number;
  avatarOffsetY?: number;
  backdropMode?: BackdropMode;
  speciesOrLabel?: string;
  subjectType?: SubjectType;
  animations: RigAnimationClip[];
  activeAnimationId: string | null;
  onUpdateAnimations: (nextClips: RigAnimationClip[]) => void;
  onSelectActiveAnimation: (clipId: string | null) => void;
  modalBorderTransparency?: number;
}

export type StudioTab = 'ai-prompt' | 'inspector' | 'library';
export type DragWristSide = 'none' | 'left' | 'right';

export interface ParseFeedback {
  kind: 'success' | 'error';
  message: string;
  warnings?: string[];
}

/**
 * Every value the studio composition can hand to a panel or hook.
 * Consumers declare `Pick<MotionStudioViewModel, ...>` so each one
 * depends only on the slice it actually uses. Inspector panels narrow
 * currentClip/currentKf to non-null, matching the shell's render guard.
 */
export interface MotionStudioViewModel {
  isOpen: MotionChoreographyStudioModalProps['isOpen'];
  onClose: MotionChoreographyStudioModalProps['onClose'];
  bodyRig: MotionChoreographyStudioModalProps['bodyRig'];
  bodySegCache: MotionChoreographyStudioModalProps['bodySegCache'];
  sourceCanvas: MotionChoreographyStudioModalProps['sourceCanvas'];
  sourcePixels: MotionChoreographyStudioModalProps['sourcePixels'];
  eyelidColorLeft: string;
  eyelidColorRight: string;
  skinLuminance: number;
  armRig: MotionChoreographyStudioModalProps['armRig'];
  landmarks: MotionChoreographyStudioModalProps['landmarks'];
  mouthStyle: MotionChoreographyStudioModalProps['mouthStyle'];
  dentalConfig: DentalArchConfig | null;
  mouthExpressiveConfig: MouthExpressiveConfig | null;
  avatarScale: number;
  avatarOffsetY: number;
  backdropMode: BackdropMode;
  speciesOrLabel: string;
  subjectType: MotionChoreographyStudioModalProps['subjectType'];
  animations: MotionChoreographyStudioModalProps['animations'];
  activeAnimationId: MotionChoreographyStudioModalProps['activeAnimationId'];
  onUpdateAnimations: MotionChoreographyStudioModalProps['onUpdateAnimations'];
  onSelectActiveAnimation: MotionChoreographyStudioModalProps['onSelectActiveAnimation'];
  modalBorderTransparency: MotionChoreographyStudioModalProps['modalBorderTransparency'];
  draftClips: RigAnimationClip[];
  setDraftClips: React.Dispatch<React.SetStateAction<RigAnimationClip[]>>;
  selectedClipId: string;
  setSelectedClipId: React.Dispatch<React.SetStateAction<string>>;
  selectedKfIdx: number;
  setSelectedKfIdx: React.Dispatch<React.SetStateAction<number>>;
  activeTab: StudioTab;
  setActiveTab: React.Dispatch<React.SetStateAction<StudioTab>>;
  isPlaying: boolean;
  setIsPlaying: React.Dispatch<React.SetStateAction<boolean>>;
  playbackSpeed: number;
  setPlaybackSpeed: React.Dispatch<React.SetStateAction<number>>;
  playheadSec: number;
  setPlayheadSec: React.Dispatch<React.SetStateAction<number>>;
  showBones: boolean;
  setShowBones: React.Dispatch<React.SetStateAction<boolean>>;
  showGuideLegend: boolean;
  setShowGuideLegend: React.Dispatch<React.SetStateAction<boolean>>;
  dragWristSide: DragWristSide;
  setDragWristSide: React.Dispatch<React.SetStateAction<DragWristSide>>;
  userSentence: string;
  setUserSentence: React.Dispatch<React.SetStateAction<string>>;
  promptMode: 'new-clip' | 'refine-clip';
  setPromptMode: React.Dispatch<React.SetStateAction<'new-clip' | 'refine-clip'>>;
  promptTargetDuration: string;
  setPromptTargetDuration: React.Dispatch<React.SetStateAction<string>>;
  promptTargetLoop: 'auto' | 'true' | 'false';
  setPromptTargetLoop: React.Dispatch<React.SetStateAction<'auto' | 'true' | 'false'>>;
  showRawPrompt: boolean;
  setShowRawPrompt: React.Dispatch<React.SetStateAction<boolean>>;
  copiedPrompt: boolean;
  setCopiedPrompt: React.Dispatch<React.SetStateAction<boolean>>;
  copiedClipJson: boolean;
  setCopiedClipJson: React.Dispatch<React.SetStateAction<boolean>>;
  pasteJsonText: string;
  setPasteJsonText: React.Dispatch<React.SetStateAction<string>>;
  parseFeedback: ParseFeedback | null;
  setParseFeedback: React.Dispatch<React.SetStateAction<ParseFeedback | null>>;
  canvasRef: React.RefObject<HTMLCanvasElement | null>;
  jsonFileInputRef: React.RefObject<HTMLInputElement | null>;
  playheadRef: React.RefObject<number>;
  isPlayingRef: React.RefObject<boolean>;
  playbackSpeedRef: React.RefObject<number>;
  isPointerDraggingCanvasRef: React.RefObject<boolean>;
  currentClip: RigAnimationClip | null;
  safeKfIdx: number;
  currentKf: RigAnimationKeyframe | null;
  generatedPrompt: string;
  drawFrameAt: (timeSec: number) => void;
  commitDraftClips: (nextClips: RigAnimationClip[]) => void;
  updateCurrentClip: (updater: (clip: RigAnimationClip) => RigAnimationClip) => void;
  updateCurrentKeyframe: (updater: (kf: RigAnimationKeyframe) => RigAnimationKeyframe) => void;
  jumpToKeyframe: (idx: number) => void;
  handleScrubSec: (sec: number) => void;
  handleInsertKeyframeAtPlayhead: () => void;
  handleDuplicateKeyframe: () => void;
  handleDeleteKeyframe: () => void;
  handleCreateNewClip: () => void;
  handleCopyPrompt: () => Promise<void>;
  handleParseAndImportJson: () => void;
  handleUploadJsonFile: (e: React.ChangeEvent<HTMLInputElement>) => void;
  handleCanvasPointer: (e: React.PointerEvent<HTMLCanvasElement>) => void;
  handleApplyAndPlayOnStage: () => void;
  handleExportClipJson: () => void;
  handleCopyClipJson: () => Promise<void>;
  handleMirrorArmsOnKeyframe: () => void;
  handleApplyWholePosePreset: (preset: 'reset' | 'wave' | 'think' | 'ok' | 'bow' | 'hips') => void;
  handleQuickWristSnap: (side: 'left' | 'right', preset: 'rest' | 'chest' | 'chin' | 'wave' | 'hip') => void;
  durationSec: number;
  playProgress01: number;
}
