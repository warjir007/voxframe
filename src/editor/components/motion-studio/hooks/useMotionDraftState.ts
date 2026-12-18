/** Draft clips, selection, playback, prompt and paste state plus refs. */
import React, { useState, useEffect, useRef } from 'react';
import { MOTION_PROMPT_QUICK_IDEAS } from '../../../lib/motionChoreographyPrompt';
import type { RigAnimationClip } from '../../../../core/types';
import { cloneClip } from '../helpers';
import type { StudioTab, DragWristSide, MotionStudioViewModel } from '../types';

export function useMotionDraftState(input: Pick<MotionStudioViewModel, 'isOpen' | 'animations' | 'activeAnimationId'>) {
  const { isOpen, animations, activeAnimationId } = input;
  const [draftClips, setDraftClips] = useState<RigAnimationClip[]>(() =>
    animations.map(cloneClip)
  );
  const [selectedClipId, setSelectedClipId] = useState<string>(() => {
    if (activeAnimationId && animations.some((c) => c.id === activeAnimationId)) {
      return activeAnimationId;
    }
    return animations[0]?.id ?? '';
  });
  const [selectedKfIdx, setSelectedKfIdx] = useState<number>(0);
  const [activeTab, setActiveTab] = useState<StudioTab>('ai-prompt');

  // Playback state — clean character view by default (guides off) so beginners aren't confused by skeleton lines
  const [isPlaying, setIsPlaying] = useState<boolean>(true);
  const [playbackSpeed, setPlaybackSpeed] = useState<number>(1.0);
  const [playheadSec, setPlayheadSec] = useState<number>(0);
  const [showBones, setShowBones] = useState<boolean>(false);
  const [showGuideLegend, setShowGuideLegend] = useState<boolean>(false);
  const [dragWristSide, setDragWristSide] = useState<DragWristSide>('none');

  // External AI Prompt & JSON Paste state
  const [userSentence, setUserSentence] = useState<string>(
    MOTION_PROMPT_QUICK_IDEAS[0].sentence
  );
  const [promptMode, setPromptMode] = useState<'new-clip' | 'refine-clip'>('new-clip');
  const [promptTargetDuration, setPromptTargetDuration] = useState<string>('auto');
  const [promptTargetLoop, setPromptTargetLoop] = useState<'auto' | 'true' | 'false'>('auto');
  const [showRawPrompt, setShowRawPrompt] = useState<boolean>(false);
  const [copiedPrompt, setCopiedPrompt] = useState<boolean>(false);
  const [copiedClipJson, setCopiedClipJson] = useState<boolean>(false);
  const [pasteJsonText, setPasteJsonText] = useState<string>('');
  const [parseFeedback, setParseFeedback] = useState<{
    kind: 'success' | 'error';
    message: string;
    warnings?: string[];
  } | null>(null);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const jsonFileInputRef = useRef<HTMLInputElement | null>(null);
  const playheadRef = useRef<number>(0);
  const isPlayingRef = useRef<boolean>(isPlaying);
  const playbackSpeedRef = useRef<number>(playbackSpeed);
  const isPointerDraggingCanvasRef = useRef<boolean>(false);

  useEffect(() => {
    isPlayingRef.current = isPlaying;
  }, [isPlaying]);

  useEffect(() => {
    playbackSpeedRef.current = playbackSpeed;
  }, [playbackSpeed]);

  // Sync draft state when modal opens
  useEffect(() => {
    if (!isOpen) return;
    const copied = animations.map(cloneClip);
    setDraftClips(copied);
    const initialId =
      activeAnimationId && copied.some((c) => c.id === activeAnimationId)
        ? activeAnimationId
        : copied[0]?.id ?? '';
    setSelectedClipId(initialId);
    setSelectedKfIdx(0);
    playheadRef.current = 0;
    setPlayheadSec(0);
    setParseFeedback(null);
    setDragWristSide('none');
  }, [isOpen, animations, activeAnimationId]);

  return { draftClips, setDraftClips, selectedClipId, setSelectedClipId, selectedKfIdx, setSelectedKfIdx, activeTab, setActiveTab, isPlaying, setIsPlaying, playbackSpeed, setPlaybackSpeed, playheadSec, setPlayheadSec, showBones, setShowBones, showGuideLegend, setShowGuideLegend, dragWristSide, setDragWristSide, userSentence, setUserSentence, promptMode, setPromptMode, promptTargetDuration, setPromptTargetDuration, promptTargetLoop, setPromptTargetLoop, showRawPrompt, setShowRawPrompt, copiedPrompt, setCopiedPrompt, copiedClipJson, setCopiedClipJson, pasteJsonText, setPasteJsonText, parseFeedback, setParseFeedback, canvasRef, jsonFileInputRef, playheadRef, isPlayingRef, playbackSpeedRef, isPointerDraggingCanvasRef };
}
