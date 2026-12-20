/** Preview canvas rendering and playback loop effects. */
import React, { useEffect, useCallback } from 'react';
import { sampleRigAnimationClip } from '../../../../player/api/bodyRigEngine';
import { renderLipSyncFrame } from '../../../../player/api/lipSyncRenderer';
import { CANVAS_SIZE } from '../constants';
import type { MotionStudioViewModel } from '../types';

export function useMotionPreviewPlayback(input: Pick<
    MotionStudioViewModel,
    'isOpen' |
    'bodyRig' |
    'bodySegCache' |
    'sourceCanvas' |
    'sourcePixels' |
    'eyelidColorLeft' |
    'eyelidColorRight' |
    'skinLuminance' |
    'armRig' |
    'landmarks' |
    'mouthStyle' |
    'dentalConfig' |
    'mouthExpressiveConfig' |
    'avatarScale' |
    'avatarOffsetY' |
    'backdropMode' |
    'isPlaying' |
    'setIsPlaying' |
    'setPlayheadSec' |
    'showBones' |
    'canvasRef' |
    'playheadRef' |
    'isPlayingRef' |
    'playbackSpeedRef' |
    'currentClip'
  >) {
  const {
    isOpen,
    bodyRig,
    bodySegCache,
    sourceCanvas,
    sourcePixels,
    eyelidColorLeft,
    eyelidColorRight,
    skinLuminance,
    armRig,
    landmarks,
    mouthStyle,
    dentalConfig,
    mouthExpressiveConfig,
    avatarScale,
    avatarOffsetY,
    backdropMode,
    isPlaying,
    setIsPlaying,
    setPlayheadSec,
    showBones,
    canvasRef,
    playheadRef,
    isPlayingRef,
    playbackSpeedRef,
    currentClip,
  } = input;
  const drawFrameAt = useCallback(
    (timeSec: number) => {
      const canvas = canvasRef.current;
      if (!canvas || !sourceCanvas) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const evaluatedAnim = currentClip
        ? sampleRigAnimationClip(currentClip, timeSec, 1.0)
        : null;

      renderLipSyncFrame({
        ctx,
        sourceCanvas,
        sourcePixels,
        width: CANVAS_SIZE,
        height: CANVAS_SIZE,
        landmarks,
        mouthStyle,
        openness: 0,
        spread: 0,
        roundness: 0,
        timeSec,
        isLive: false,
        eyelidColorLeft,
        eyelidColorRight,
        skinLuminance,
        armRig,
        expression: 'neutral',
        avatarScale,
        avatarOffsetY,
        backdropMode,
        dentalConfig,
        mouthExpressiveConfig,
        bodyRig,
        bodySegCache,
        evaluatedAnimation: evaluatedAnim,
        showBodySkeletonOverlay: showBones,
        mouseTargetPx: null,
        editingAnchors: false,
      });
    },
    [
      sourceCanvas,
      sourcePixels,
      currentClip,
      landmarks,
      mouthStyle,
      eyelidColorLeft,
      eyelidColorRight,
      skinLuminance,
      armRig,
      avatarScale,
      avatarOffsetY,
      backdropMode,
      dentalConfig,
      mouthExpressiveConfig,
      bodyRig,
      bodySegCache,
      showBones,
    ]
  );

  useEffect(() => {
    if (!isOpen) return;
    drawFrameAt(playheadRef.current);
    if (!isPlaying || !currentClip) return;

    let rafId = 0;
    let lastTs = performance.now();
    const dur = Math.max(0.2, currentClip.durationSec);

    const tick = (now: number) => {
      if (document.hidden) {
        lastTs = now;
        if (isPlayingRef.current) {
          rafId = requestAnimationFrame(tick);
        }
        return;
      }
      const dt = Math.min(0.1, Math.max(0, (now - lastTs) / 1000));
      lastTs = now;
      let next = playheadRef.current + dt * playbackSpeedRef.current;
      if (next >= dur) {
        if (currentClip.loop) {
          next = next % dur;
        } else {
          next = dur;
          playheadRef.current = next;
          setPlayheadSec(next);
          drawFrameAt(next);
          setIsPlaying(false);
          return;
        }
      }
      playheadRef.current = next;
      setPlayheadSec(next);
      drawFrameAt(next);
      if (isPlayingRef.current) {
        rafId = requestAnimationFrame(tick);
      }
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [isOpen, isPlaying, currentClip, drawFrameAt]);

  useEffect(() => {
    if (!isOpen || isPlaying) return;
    drawFrameAt(playheadRef.current);
  }, [isOpen, isPlaying, drawFrameAt]);

}
