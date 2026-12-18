/** Pure clip/keyframe construction helpers. */
import { sampleRigAnimationClip } from '../../../player/api/bodyRigEngine';
import type { RigAnimationClip, RigAnimationKeyframe } from '../../../core/types';

export function cloneClip(clip: RigAnimationClip): RigAnimationClip {
  return JSON.parse(JSON.stringify(clip)) as RigAnimationClip;
}

export function createEmptyKeyframe(t: number): RigAnimationKeyframe {
  return {
    t: Math.round(Math.max(0, Math.min(1, t)) * 100) / 100,
    spine: { leanX: 0, leanY: 0, tiltDeg: 0, scale: 1.0 },
    head: { yaw: 0, pitch: 0, rollDeg: 0 },
    leftArm: {
      wristOffset: { x: 0, y: 0 },
      shoulderLift: 0,
      wristWaveDeg: 0,
      poseClass: 'neutral',
      zLayer: 'front-of-torso',
    },
    rightArm: {
      wristOffset: { x: 0, y: 0 },
      shoulderLift: 0,
      wristWaveDeg: 0,
      poseClass: 'neutral',
      zLayer: 'front-of-torso',
    },
    browLift: 0,
    bodyMotionPulse: 1.0,
  };
}

export function createSampledKeyframeAt(clip: RigAnimationClip, t: number): RigAnimationKeyframe {
  const clampedT = Math.round(Math.max(0, Math.min(1, t)) * 100) / 100;
  const evalState = sampleRigAnimationClip(clip, clampedT * Math.max(0.1, clip.durationSec), 1.0);
  return {
    t: clampedT,
    spine: {
      leanX: Math.round(evalState.spineLeanX * 10) / 10,
      leanY: Math.round(evalState.spineLeanY * 10) / 10,
      tiltDeg: Math.round(((evalState.spineTiltRad * 180) / Math.PI) * 10) / 10,
      scale: Math.round(evalState.spineScale * 100) / 100,
    },
    head: {
      yaw: Math.round(evalState.headYaw * 100) / 100,
      pitch: Math.round(evalState.headPitch * 100) / 100,
      rollDeg: Math.round(((evalState.headRollRad * 180) / Math.PI) * 10) / 10,
    },
    leftArm: {
      wristOffset: {
        x: Math.round(evalState.leftWristOffsetX * 10) / 10,
        y: Math.round(evalState.leftWristOffsetY * 10) / 10,
      },
      ...(evalState.leftWristPos ? { wristPos: { ...evalState.leftWristPos } } : {}),
      shoulderLift: Math.round(evalState.leftShoulderLift * 10) / 10,
      wristWaveDeg: Math.round(((evalState.leftWristWaveRad * 180) / Math.PI) * 10) / 10,
      poseClass: evalState.leftPose ?? 'neutral',
      zLayer: evalState.leftZLayer ?? 'front-of-torso',
    },
    rightArm: {
      wristOffset: {
        x: Math.round(evalState.rightWristOffsetX * 10) / 10,
        y: Math.round(evalState.rightWristOffsetY * 10) / 10,
      },
      ...(evalState.rightWristPos ? { wristPos: { ...evalState.rightWristPos } } : {}),
      shoulderLift: Math.round(evalState.rightShoulderLift * 10) / 10,
      wristWaveDeg: Math.round(((evalState.rightWristWaveRad * 180) / Math.PI) * 10) / 10,
      poseClass: evalState.rightPose ?? 'neutral',
      zLayer: evalState.rightZLayer ?? 'front-of-torso',
    },
    browLift: Math.round(evalState.browLift * 100) / 100,
    bodyMotionPulse: Math.round(evalState.bodyMotionPulse * 100) / 100,
  };
}
