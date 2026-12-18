/** Whole-pose presets and quick wrist-snap actions. */
import React, { useCallback } from 'react';
import type { HandPoseClass } from '../../../../core/types';
import { createEmptyKeyframe } from '../helpers';
import type { MotionStudioViewModel } from '../types';

export function useMotionPoseActions(input: Pick<MotionStudioViewModel, 'bodyRig' | 'setIsPlaying' | 'updateCurrentKeyframe'>) {
  const { bodyRig, setIsPlaying, updateCurrentKeyframe } = input;
  const handleApplyWholePosePreset = useCallback(
    (preset: 'reset' | 'wave' | 'think' | 'ok' | 'bow' | 'hips') => {
      setIsPlaying(false);
      updateCurrentKeyframe((kf) => {
        if (preset === 'reset') {
          return {
            ...createEmptyKeyframe(kf.t),
          };
        }
        if (preset === 'wave') {
          return {
            ...kf,
            spine: { leanX: 2.5, leanY: -2, tiltDeg: 1.5, scale: 1.015 },
            head: { yaw: -0.05, pitch: 0.04, rollDeg: 4 },
            rightArm: {
              ...kf.rightArm,
              wristPos: undefined,
              wristOffset: { x: 38, y: -96 },
              shoulderLift: 7,
              wristWaveDeg: 14,
              poseClass: 'waving',
              zLayer: 'front-of-torso',
            },
            browLift: 0.45,
          };
        }
        if (preset === 'think') {
          return {
            ...kf,
            spine: { leanX: 4, leanY: -1, tiltDeg: -2, scale: 1.01 },
            head: { yaw: 0.12, pitch: -0.08, rollDeg: -5 },
            rightArm: {
              ...kf.rightArm,
              wristPos: undefined,
              wristOffset: { x: -48, y: -115 },
              shoulderLift: 5,
              wristWaveDeg: 0,
              poseClass: 'chin-touch',
              zLayer: 'front-of-torso',
            },
            browLift: 0.3,
          };
        }
        if (preset === 'ok') {
          return {
            ...kf,
            spine: { leanX: 0, leanY: -3, tiltDeg: 0, scale: 1.025 },
            head: { yaw: 0, pitch: 0.08, rollDeg: 2 },
            rightArm: {
              ...kf.rightArm,
              wristPos: undefined,
              wristOffset: { x: -16, y: -72 },
              shoulderLift: 4,
              wristWaveDeg: 0,
              poseClass: 'ok',
              zLayer: 'front-of-torso',
            },
            leftArm: {
              ...kf.leftArm,
              wristPos: undefined,
              wristOffset: { x: -24, y: -32 },
              shoulderLift: 3,
              wristWaveDeg: -6,
              poseClass: 'open-palm',
              zLayer: 'front-of-torso',
            },
            browLift: 0.55,
          };
        }
        if (preset === 'bow') {
          return {
            ...kf,
            spine: { leanX: 0, leanY: 6.5, tiltDeg: 0, scale: 1.025 },
            head: { yaw: 0, pitch: -0.22, rollDeg: 0 },
            leftArm: {
              ...kf.leftArm,
              wristPos: undefined,
              wristOffset: { x: 30, y: -44 },
              shoulderLift: 2,
              poseClass: 'open-palm',
              zLayer: 'front-of-torso',
            },
            rightArm: {
              ...kf.rightArm,
              wristPos: undefined,
              wristOffset: { x: -30, y: -44 },
              shoulderLift: 2,
              poseClass: 'open-palm',
              zLayer: 'front-of-torso',
            },
            browLift: 0.2,
          };
        }
        // 'hips'
        return {
          ...kf,
          spine: { leanX: -3, leanY: -1, tiltDeg: -2, scale: 1.01 },
          head: { yaw: 0.08, pitch: 0.08, rollDeg: 4.5 },
          leftArm: {
            ...kf.leftArm,
            wristPos: undefined,
            wristOffset: { x: -22, y: -16 },
            shoulderLift: 3,
            poseClass: 'fist',
            zLayer: 'front-of-torso',
          },
          rightArm: {
            ...kf.rightArm,
            wristPos: undefined,
            wristOffset: { x: 22, y: -16 },
            shoulderLift: 3,
            poseClass: 'fist',
            zLayer: 'front-of-torso',
          },
          browLift: 0.35,
        };
      });
    },
    [updateCurrentKeyframe]
  );

  const handleQuickWristSnap = useCallback(
    (side: 'left' | 'right', preset: 'rest' | 'chest' | 'chin' | 'wave' | 'hip') => {
      if (!bodyRig) return;
      const { chestCenter, neck, pelvis, leftArm, rightArm } = bodyRig.anchors;
      const restWrist = side === 'left' ? leftArm.wrist : rightArm.wrist;
      const sideSign = side === 'left' ? -1 : 1;

      let targetX = restWrist.x;
      let targetY = restWrist.y;
      let poseClass: HandPoseClass | undefined;

      if (preset === 'chest') {
        targetX = chestCenter.x + sideSign * 26;
        targetY = chestCenter.y + 8;
        poseClass = 'open-palm';
      } else if (preset === 'chin') {
        targetX = neck.x + sideSign * 14;
        targetY = neck.y - 22;
        poseClass = 'chin-touch';
      } else if (preset === 'wave') {
        targetX = restWrist.x + sideSign * 42;
        targetY = neck.y - 35;
        poseClass = 'waving';
      } else if (preset === 'hip') {
        targetX = pelvis.x + sideSign * 78;
        targetY = pelvis.y - 12;
        poseClass = 'fist';
      } else {
        poseClass = 'neutral';
      }

      setIsPlaying(false);
      updateCurrentKeyframe((kf) => {
        const key = side === 'left' ? 'leftArm' : 'rightArm';
        const prevArm = kf[key] ?? {};
        return {
          ...kf,
          [key]: {
            ...prevArm,
            wristPos: undefined,
            wristOffset: {
              x: Math.round(targetX - restWrist.x),
              y: Math.round(targetY - restWrist.y),
            },
            ...(poseClass ? { poseClass } : {}),
          },
        };
      });
    },
    [bodyRig, updateCurrentKeyframe]
  );

  return { handleApplyWholePosePreset, handleQuickWristSnap };
}
