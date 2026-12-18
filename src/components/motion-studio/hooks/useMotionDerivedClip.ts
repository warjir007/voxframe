/** Current clip/keyframe derivation and the generated external-AI prompt. */
import React, { useMemo } from 'react';
import { buildExternalAiMotionPrompt } from '../../../lib/motionChoreographyPrompt';
import type { MotionStudioViewModel } from '../types';

export function useMotionDerivedClip(input: Pick<
    MotionStudioViewModel,
    'bodyRig' |
    'landmarks' |
    'mouthStyle' |
    'speciesOrLabel' |
    'subjectType' |
    'draftClips' |
    'selectedClipId' |
    'selectedKfIdx' |
    'userSentence' |
    'promptMode' |
    'promptTargetDuration' |
    'promptTargetLoop'
  >) {
  const {
    bodyRig,
    landmarks,
    mouthStyle,
    speciesOrLabel,
    subjectType,
    draftClips,
    selectedClipId,
    selectedKfIdx,
    userSentence,
    promptMode,
    promptTargetDuration,
    promptTargetLoop,
  } = input;
  const currentClip = useMemo(() => {
    return draftClips.find((c) => c.id === selectedClipId) ?? draftClips[0] ?? null;
  }, [draftClips, selectedClipId]);

  const safeKfIdx = useMemo(() => {
    if (!currentClip || currentClip.keyframes.length === 0) return 0;
    return Math.max(0, Math.min(selectedKfIdx, currentClip.keyframes.length - 1));
  }, [currentClip, selectedKfIdx]);

  const currentKf = useMemo(() => {
    if (!currentClip || currentClip.keyframes.length === 0) return null;
    return currentClip.keyframes[safeKfIdx] ?? currentClip.keyframes[0];
  }, [currentClip, safeKfIdx]);

  const generatedPrompt = useMemo(() => {
    const parsedDur =
      promptTargetDuration === 'auto' ? undefined : Number(promptTargetDuration);
    const parsedLoop =
      promptTargetLoop === 'auto' ? undefined : promptTargetLoop === 'true';
    return buildExternalAiMotionPrompt({
      bodyRig,
      speciesOrLabel,
      subjectType,
      mouthStyle,
      mouthPerspective: landmarks.mouthPerspective ?? null,
      userDescription: userSentence,
      mode: promptMode,
      currentClip: promptMode === 'refine-clip' ? currentClip : null,
      targetDurationSec: parsedDur,
      targetLoop: parsedLoop,
    });
  }, [
    bodyRig,
    speciesOrLabel,
    subjectType,
    mouthStyle,
    landmarks.mouthPerspective,
    userSentence,
    promptMode,
    currentClip,
    promptTargetDuration,
    promptTargetLoop,
  ]);

  return { currentClip, safeKfIdx, currentKf, generatedPrompt };
}
