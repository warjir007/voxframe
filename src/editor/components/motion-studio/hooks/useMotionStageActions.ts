/** Canvas wrist dragging, apply/export/copy and arm-mirror actions. */
import React, { useCallback } from 'react';
import type { RigAnimationArmKeyframe } from '../../../../core/types';
import type { MotionStudioViewModel } from '../types';

export function useMotionStageActions(input: Pick<
    MotionStudioViewModel,
    'onClose' |
    'bodyRig' |
    'onUpdateAnimations' |
    'onSelectActiveAnimation' |
    'draftClips' |
    'setIsPlaying' |
    'setPlayheadSec' |
    'dragWristSide' |
    'setCopiedClipJson' |
    'canvasRef' |
    'playheadRef' |
    'currentClip' |
    'currentKf' |
    'updateCurrentKeyframe'
  >) {
  const {
    onClose,
    bodyRig,
    onUpdateAnimations,
    onSelectActiveAnimation,
    draftClips,
    setIsPlaying,
    setPlayheadSec,
    dragWristSide,
    setCopiedClipJson,
    canvasRef,
    playheadRef,
    currentClip,
    currentKf,
    updateCurrentKeyframe,
  } = input;
  const handleCanvasPointer = useCallback(
    (e: React.PointerEvent<HTMLCanvasElement>) => {
      if (dragWristSide === 'none' || !bodyRig || !currentClip || !currentKf) return;
      const canvas = canvasRef.current;
      if (!canvas) return;
      const rect = canvas.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      const cx = Math.max(0, Math.min(1000, ((e.clientX - rect.left) / rect.width) * 1000));
      const cy = Math.max(0, Math.min(1000, ((e.clientY - rect.top) / rect.height) * 1000));

      const restWrist =
        dragWristSide === 'left'
          ? bodyRig.anchors.leftArm.wrist
          : bodyRig.anchors.rightArm.wrist;

      const offsetX = Math.round(cx - restWrist.x);
      const offsetY = Math.round(cy - restWrist.y);

      setIsPlaying(false);
      playheadRef.current = currentKf.t * currentClip.durationSec;
      setPlayheadSec(playheadRef.current);

      updateCurrentKeyframe((kf) => {
        const key = dragWristSide === 'left' ? 'leftArm' : 'rightArm';
        const prevArm: RigAnimationArmKeyframe = kf[key] ?? {};
        return {
          ...kf,
          [key]: {
            ...prevArm,
            wristPos: undefined,
            wristOffset: { x: offsetX, y: offsetY },
          },
        };
      });
    },
    [dragWristSide, bodyRig, currentClip, currentKf, updateCurrentKeyframe]
  );

  const handleApplyAndPlayOnStage = useCallback(() => {
    if (!currentClip) return;
    onUpdateAnimations(draftClips);
    onSelectActiveAnimation(currentClip.id);
    onClose();
  }, [currentClip, draftClips, onUpdateAnimations, onSelectActiveAnimation, onClose]);

  const handleExportClipJson = useCallback(() => {
    if (!currentClip) return;
    const json = JSON.stringify(currentClip, null, 2);
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${currentClip.id}.motion.json`;
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }, [currentClip]);

  const handleCopyClipJson = useCallback(async () => {
    if (!currentClip) return;
    try {
      await navigator.clipboard.writeText(JSON.stringify(currentClip, null, 2));
      setCopiedClipJson(true);
      setTimeout(() => setCopiedClipJson(false), 1600);
    } catch {
      setCopiedClipJson(false);
    }
  }, [currentClip]);

  const handleMirrorArmsOnKeyframe = useCallback(() => {
    updateCurrentKeyframe((kf) => {
      const l = kf.leftArm;
      const r = kf.rightArm;
      const flipArm = (a?: RigAnimationArmKeyframe): RigAnimationArmKeyframe | undefined => {
        if (!a) return undefined;
        return {
          ...a,
          ...(a.wristOffset
            ? { wristOffset: { x: -a.wristOffset.x, y: a.wristOffset.y } }
            : {}),
          wristWaveDeg: typeof a.wristWaveDeg === 'number' ? -a.wristWaveDeg : undefined,
        };
      };
      return {
        ...kf,
        leftArm: flipArm(r),
        rightArm: flipArm(l),
      };
    });
  }, [updateCurrentKeyframe]);

  return { handleCanvasPointer, handleApplyAndPlayOnStage, handleExportClipJson, handleCopyClipJson, handleMirrorArmsOnKeyframe };
}
