/** Clip/keyframe CRUD, scrubbing and keyframe navigation actions. */
import React, { useCallback } from 'react';
import type { RigAnimationClip, RigAnimationKeyframe } from '../../../../core/types';
import { createEmptyKeyframe, createSampledKeyframeAt } from '../helpers';
import type { MotionStudioViewModel } from '../types';

export function useMotionClipActions(input: Pick<
    MotionStudioViewModel,
    'onUpdateAnimations' |
    'draftClips' |
    'setDraftClips' |
    'setSelectedClipId' |
    'setSelectedKfIdx' |
    'setActiveTab' |
    'setIsPlaying' |
    'setPlayheadSec' |
    'playheadRef' |
    'currentClip' |
    'safeKfIdx' |
    'currentKf'
  >) {
  const {
    onUpdateAnimations,
    draftClips,
    setDraftClips,
    setSelectedClipId,
    setSelectedKfIdx,
    setActiveTab,
    setIsPlaying,
    setPlayheadSec,
    playheadRef,
    currentClip,
    safeKfIdx,
    currentKf,
  } = input;
  const commitDraftClips = useCallback(
    (nextClips: RigAnimationClip[]) => {
      setDraftClips(nextClips);
      onUpdateAnimations(nextClips);
    },
    [onUpdateAnimations]
  );

  const updateCurrentClip = useCallback(
    (updater: (clip: RigAnimationClip) => RigAnimationClip) => {
      if (!currentClip) return;
      const nextClips = draftClips.map((c) =>
        c.id === currentClip.id ? updater(c) : c
      );
      commitDraftClips(nextClips);
    },
    [currentClip, draftClips, commitDraftClips]
  );

  const updateCurrentKeyframe = useCallback(
    (updater: (kf: RigAnimationKeyframe) => RigAnimationKeyframe) => {
      updateCurrentClip((clip) => {
        const nextKfs = clip.keyframes.map((k, idx) =>
          idx === safeKfIdx ? updater(k) : k
        );
        nextKfs.sort((a, b) => a.t - b.t);
        return { ...clip, keyframes: nextKfs };
      });
    },
    [updateCurrentClip, safeKfIdx]
  );

  const jumpToKeyframe = useCallback(
    (idx: number) => {
      if (!currentClip || !currentClip.keyframes[idx]) return;
      setIsPlaying(false);
      setSelectedKfIdx(idx);
      const tSec = currentClip.keyframes[idx].t * currentClip.durationSec;
      playheadRef.current = tSec;
      setPlayheadSec(tSec);
    },
    [currentClip]
  );

  const handleScrubSec = useCallback(
    (sec: number) => {
      if (!currentClip) return;
      const clamped = Math.max(0, Math.min(currentClip.durationSec, sec));
      setIsPlaying(false);
      playheadRef.current = clamped;
      setPlayheadSec(clamped);
    },
    [currentClip]
  );

  const handleInsertKeyframeAtPlayhead = useCallback(() => {
    if (!currentClip) return;
    const dur = Math.max(0.1, currentClip.durationSec);
    const normT = Math.round(Math.max(0, Math.min(1, playheadRef.current / dur)) * 100) / 100;
    const sampled = createSampledKeyframeAt(currentClip, normT);
    const nextKfs = [...currentClip.keyframes, sampled].sort((a, b) => a.t - b.t);
    const newIdx = nextKfs.findIndex((k) => k === sampled);
    updateCurrentClip((c) => ({ ...c, keyframes: nextKfs }));
    setSelectedKfIdx(Math.max(0, newIdx));
    setIsPlaying(false);
    setActiveTab('inspector');
  }, [currentClip, updateCurrentClip]);

  const handleDuplicateKeyframe = useCallback(() => {
    if (!currentClip || !currentKf) return;
    const copy: RigAnimationKeyframe = JSON.parse(JSON.stringify(currentKf));
    copy.t = Math.min(1, Math.round((currentKf.t + 0.08) * 100) / 100);
    const nextKfs = [...currentClip.keyframes, copy].sort((a, b) => a.t - b.t);
    const newIdx = nextKfs.findIndex((k) => k === copy);
    updateCurrentClip((c) => ({ ...c, keyframes: nextKfs }));
    setSelectedKfIdx(Math.max(0, newIdx));
  }, [currentClip, currentKf, updateCurrentClip]);

  const handleDeleteKeyframe = useCallback(() => {
    if (!currentClip || currentClip.keyframes.length <= 2) return;
    const nextKfs = currentClip.keyframes.filter((_, idx) => idx !== safeKfIdx);
    updateCurrentClip((c) => ({ ...c, keyframes: nextKfs }));
    setSelectedKfIdx(Math.max(0, safeKfIdx - 1));
  }, [currentClip, safeKfIdx, updateCurrentClip]);

  const handleCreateNewClip = useCallback(() => {
    const newId = `custom-motion-${Date.now()}`;
    const newClip: RigAnimationClip = {
      id: newId,
      name: `新编排动作 ${draftClips.length + 1}`,
      category: 'custom',
      description: '从 0 到 1 自动补间的自定义动作片段。',
      durationSec: 2.6,
      loop: false,
      keyframes: [
        createEmptyKeyframe(0.0),
        {
          ...createEmptyKeyframe(0.45),
          spine: { leanX: 2, leanY: -3, tiltDeg: 1.5, scale: 1.02 },
          head: { yaw: 0, pitch: -0.05, rollDeg: 2.5 },
          rightArm: {
            wristOffset: { x: 25, y: -90 },
            shoulderLift: 5,
            wristWaveDeg: 12,
            poseClass: 'waving',
            zLayer: 'front-of-torso',
          },
          browLift: 0.35,
        },
        createEmptyKeyframe(1.0),
      ],
    };
    const next = [...draftClips, newClip];
    commitDraftClips(next);
    setSelectedClipId(newId);
    setSelectedKfIdx(1);
    playheadRef.current = newClip.durationSec * 0.45;
    setPlayheadSec(newClip.durationSec * 0.45);
    setIsPlaying(false);
    setActiveTab('inspector');
  }, [draftClips, commitDraftClips]);

  return { commitDraftClips, updateCurrentClip, updateCurrentKeyframe, jumpToKeyframe, handleScrubSec, handleInsertKeyframeAtPlayhead, handleDuplicateKeyframe, handleDeleteKeyframe, handleCreateNewClip };
}
