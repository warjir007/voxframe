// Drivable-rig export and animation-clip sampling.
// Split verbatim from ik.ts (behaviour-preserving modularization).
import { BodyRigState, EvaluatedRigAnimation, FingerJointAnglesDeg, GestureIntent, HandJointAnglesDeg, HandPoseClass, Point2D, RigAnimationArmKeyframe, RigAnimationClip } from '../../../core/types';
import { clamp } from './core';
import { getFingerCurlsForPose, getFingerJointAnglesForPose, getFingerJointAnglesFromCurls } from './fingers';

export function exportDrivableBodyRigJson(rig: BodyRigState): string {
  const payload = {
    schema: 'voxframe-2d-rig/v1',
    exportedAt: new Date().toISOString(),
    source: rig.source,
    overallConfidence: rig.overallConfidence,
    hierarchy: {
      spine: ['pelvis', 'chestCenter', 'neck'],
      leftChain: ['chestCenter', 'leftShoulder', 'leftElbow', 'leftWrist', 'leftPalm', 'leftFingers21'],
      rightChain: ['chestCenter', 'rightShoulder', 'rightElbow', 'rightWrist', 'rightPalm', 'rightFingers21'],
      leftLegChain: ['pelvis', 'leftHip', 'leftKnee', 'leftAnkle', 'leftFoot'],
      rightLegChain: ['pelvis', 'rightHip', 'rightKnee', 'rightAnkle', 'rightFoot'],
    },
    skinning: {
      bindingMode: rig.bindingMode ?? 'unified-mesh',
      childOfSpineWeight: rig.childOfSpineWeight ?? 1.0,
      blendWidth: rig.skinningBlendWidth,
      customWeights: rig.customSkinningWeights,
      method:
        rig.bindingMode === 'hierarchical-child-of'
          ? 'hierarchical-child-of-joint-caps'
          : 'polar-unified-mesh-lbs',
    },
    controllers: {
      ikEnabled: rig.ikEnabled,
      ikTargets: rig.ikTargets ?? {
        leftWrist: rig.anchors.leftArm.wrist,
        rightWrist: rig.anchors.rightArm.wrist,
      },
    },
    partVisibility: rig.partVisibility,
    anchors: rig.anchors,
    gesturePoseLibrary: [
      'neutral',
      'greeting',
      'invitation',
      'question',
      'emphasis',
      'thinking',
      'enumeration',
      'negation',
      'pointing',
      'size-degree',
      'excitement',
      'calm',
    ] satisfies GestureIntent[],
  };
  return JSON.stringify(payload, null, 2);
}

/**
 * Samples a keyframed RigAnimationClip at `timeSec` with smooth continuous interpolation
 * and returns evaluated spine, head, left arm, right arm, and micro-move offsets.
 */
export function sampleRigAnimationClip(
  clip: RigAnimationClip,
  timeSec: number,
  blendWeight = 1.0
): EvaluatedRigAnimation {
  const empty: EvaluatedRigAnimation = {
    active: false,
    clipId: clip.id,
    spineLeanX: 0,
    spineLeanY: 0,
    spineTiltRad: 0,
    spineScale: 1.0,
    headYaw: 0,
    headPitch: 0,
    headRollRad: 0,
    leftWristOffsetX: 0,
    leftWristOffsetY: 0,
    leftWristPos: null,
    leftShoulderLift: 0,
    leftWristWaveRad: 0,
    rightWristOffsetX: 0,
    rightWristOffsetY: 0,
    rightWristPos: null,
    rightShoulderLift: 0,
    rightWristWaveRad: 0,
    browLift: 0,
    bodyMotionPulse: 1.0,
  };

  const rawKfs = clip.keyframes;
  if (!rawKfs || rawKfs.length === 0) return empty;

  let isSorted = true;
  for (let i = 1; i < rawKfs.length; i++) {
    if (rawKfs[i].t < rawKfs[i - 1].t) {
      isSorted = false;
      break;
    }
  }
  const kfs = isSorted ? rawKfs : [...rawKfs].sort((a, b) => a.t - b.t);

  const dur = Math.max(0.1, clip.durationSec);
  let p = clip.loop
    ? (((timeSec % dur) + dur) % dur) / dur
    : Math.min(1.0, Math.max(0.0, timeSec / dur));
  if (!Number.isFinite(p) || p < 0) p = 0;

  // Find surrounding keyframes cleanly including boundary clamps
  let kfA = kfs[0];
  let kfB = kfs[kfs.length - 1];
  if (p <= kfs[0].t) {
    kfA = kfs[0];
    kfB = kfs[0];
  } else if (p >= kfs[kfs.length - 1].t) {
    kfA = kfs[kfs.length - 1];
    kfB = kfs[kfs.length - 1];
  } else {
    for (let i = 0; i < kfs.length - 1; i++) {
      if (p >= kfs[i].t && p <= kfs[i + 1].t) {
        kfA = kfs[i];
        kfB = kfs[i + 1];
        break;
      }
    }
  }

  const span = Math.max(0.0001, kfB.t - kfA.t);
  const rawT = kfA === kfB ? 0 : clamp((p - kfA.t) / span, 0, 1);
  // Smooth cubic Hermite interpolation curve
  const smoothT = rawT * rawT * (3 - 2 * rawT);
  const w = clamp(blendWeight, 0, 2.0);

  const lerpVal = (a: number | undefined, b: number | undefined, def = 0): number => {
    const va = typeof a === 'number' ? a : def;
    const vb = typeof b === 'number' ? b : def;
    return va + (vb - va) * smoothT;
  };

  const resolveArmFingerAngles = (
    armA?: RigAnimationArmKeyframe,
    armB?: RigAnimationArmKeyframe
  ): HandJointAnglesDeg | undefined => {
    const hasSpec = Boolean(
      armA?.poseClass ||
        armB?.poseClass ||
        armA?.fingerCurls ||
        armB?.fingerCurls ||
        armA?.fingerJointAngles ||
        armB?.fingerJointAngles
    );
    if (!hasSpec) return undefined;

    const toAngles = (
      arm?: RigAnimationArmKeyframe,
      fallbackPose: HandPoseClass = 'neutral'
    ): HandJointAnglesDeg => {
      const base = arm?.fingerCurls
        ? getFingerJointAnglesFromCurls({
            ...getFingerCurlsForPose(arm.poseClass ?? fallbackPose),
            ...arm.fingerCurls,
          })
        : getFingerJointAnglesForPose(arm?.poseClass ?? fallbackPose);
      if (!arm?.fingerJointAngles) return base;
      return {
        thumb: arm.fingerJointAngles.thumb ?? base.thumb,
        index: arm.fingerJointAngles.index ?? base.index,
        middle: arm.fingerJointAngles.middle ?? base.middle,
        ring: arm.fingerJointAngles.ring ?? base.ring,
        pinky: arm.fingerJointAngles.pinky ?? base.pinky,
      };
    };

    const a = toAngles(armA, armB?.poseClass ?? 'neutral');
    const b = toAngles(armB, armA?.poseClass ?? 'neutral');
    const lerpFinger = (fa: FingerJointAnglesDeg, fb: FingerJointAnglesDeg): FingerJointAnglesDeg => ({
      mcp: Number((fa.mcp + (fb.mcp - fa.mcp) * smoothT).toFixed(1)),
      pip: Number((fa.pip + (fb.pip - fa.pip) * smoothT).toFixed(1)),
      dip: Number((fa.dip + (fb.dip - fa.dip) * smoothT).toFixed(1)),
    });
    return {
      thumb: lerpFinger(a.thumb, b.thumb),
      index: lerpFinger(a.index, b.index),
      middle: lerpFinger(a.middle, b.middle),
      ring: lerpFinger(a.ring, b.ring),
      pinky: lerpFinger(a.pinky, b.pinky),
    };
  };

  const degToRad = Math.PI / 180;

  const spineLeanX = lerpVal(kfA.spine?.leanX, kfB.spine?.leanX, 0) * w;
  const spineLeanY = lerpVal(kfA.spine?.leanY, kfB.spine?.leanY, 0) * w;
  const spineTiltDeg = lerpVal(kfA.spine?.tiltDeg, kfB.spine?.tiltDeg, 0);
  const spineTiltRad = spineTiltDeg * degToRad * w;
  const spineScaleBase = lerpVal(kfA.spine?.scale, kfB.spine?.scale, 1.0);
  const spineScale = 1.0 + (spineScaleBase - 1.0) * w;

  const headYaw = lerpVal(kfA.head?.yaw, kfB.head?.yaw, 0) * w;
  const headPitch = lerpVal(kfA.head?.pitch, kfB.head?.pitch, 0) * w;
  const headRollDeg = lerpVal(kfA.head?.rollDeg, kfB.head?.rollDeg, 0);
  const headRollRad = headRollDeg * degToRad * w;

  const leftWristOffsetX = lerpVal(kfA.leftArm?.wristOffset?.x, kfB.leftArm?.wristOffset?.x, 0) * w;
  const leftWristOffsetY = lerpVal(kfA.leftArm?.wristOffset?.y, kfB.leftArm?.wristOffset?.y, 0) * w;
  let leftWristPos: Point2D | null = null;
  if (kfA.leftArm?.wristPos && kfB.leftArm?.wristPos) {
    leftWristPos = {
      x: Math.round(kfA.leftArm.wristPos.x + (kfB.leftArm.wristPos.x - kfA.leftArm.wristPos.x) * smoothT),
      y: Math.round(kfA.leftArm.wristPos.y + (kfB.leftArm.wristPos.y - kfA.leftArm.wristPos.y) * smoothT),
    };
  } else if (kfB.leftArm?.wristPos && smoothT > 0.5) {
    leftWristPos = { ...kfB.leftArm.wristPos };
  } else if (kfA.leftArm?.wristPos) {
    leftWristPos = { ...kfA.leftArm.wristPos };
  }

  const leftShoulderLift = lerpVal(kfA.leftArm?.shoulderLift, kfB.leftArm?.shoulderLift, 0) * w;
  const leftWristWaveDeg = lerpVal(kfA.leftArm?.wristWaveDeg, kfB.leftArm?.wristWaveDeg, 0);
  const leftWristWaveRad = leftWristWaveDeg * degToRad * w;
  const leftPose = smoothT > 0.5 ? kfB.leftArm?.poseClass ?? kfA.leftArm?.poseClass : kfA.leftArm?.poseClass;
  const leftFingerJointAngles = resolveArmFingerAngles(kfA.leftArm, kfB.leftArm);
  const leftZLayer = smoothT > 0.5 ? kfB.leftArm?.zLayer ?? kfA.leftArm?.zLayer : kfA.leftArm?.zLayer;

  const rightWristOffsetX = lerpVal(kfA.rightArm?.wristOffset?.x, kfB.rightArm?.wristOffset?.x, 0) * w;
  const rightWristOffsetY = lerpVal(kfA.rightArm?.wristOffset?.y, kfB.rightArm?.wristOffset?.y, 0) * w;
  let rightWristPos: Point2D | null = null;
  if (kfA.rightArm?.wristPos && kfB.rightArm?.wristPos) {
    rightWristPos = {
      x: Math.round(kfA.rightArm.wristPos.x + (kfB.rightArm.wristPos.x - kfA.rightArm.wristPos.x) * smoothT),
      y: Math.round(kfA.rightArm.wristPos.y + (kfB.rightArm.wristPos.y - kfA.rightArm.wristPos.y) * smoothT),
    };
  } else if (kfB.rightArm?.wristPos && smoothT > 0.5) {
    rightWristPos = { ...kfB.rightArm.wristPos };
  } else if (kfA.rightArm?.wristPos) {
    rightWristPos = { ...kfA.rightArm.wristPos };
  }

  const rightShoulderLift = lerpVal(kfA.rightArm?.shoulderLift, kfB.rightArm?.shoulderLift, 0) * w;
  const rightWristWaveDeg = lerpVal(kfA.rightArm?.wristWaveDeg, kfB.rightArm?.wristWaveDeg, 0);
  const rightWristWaveRad = rightWristWaveDeg * degToRad * w;
  const rightPose = smoothT > 0.5 ? kfB.rightArm?.poseClass ?? kfA.rightArm?.poseClass : kfA.rightArm?.poseClass;
  const rightFingerJointAngles = resolveArmFingerAngles(kfA.rightArm, kfB.rightArm);
  const rightZLayer = smoothT > 0.5 ? kfB.rightArm?.zLayer ?? kfA.rightArm?.zLayer : kfA.rightArm?.zLayer;

  const browLift = lerpVal(kfA.browLift, kfB.browLift, 0) * w;
  const bodyMotionPulse = lerpVal(kfA.bodyMotionPulse, kfB.bodyMotionPulse, 1.0);

  return {
    active: true,
    clipId: clip.id,
    spineLeanX,
    spineLeanY,
    spineTiltRad,
    spineScale,
    headYaw,
    headPitch,
    headRollRad,
    leftWristOffsetX,
    leftWristOffsetY,
    leftWristPos,
    leftShoulderLift,
    leftWristWaveRad,
    leftPose,
    leftFingerJointAngles,
    leftZLayer,
    rightWristOffsetX,
    rightWristOffsetY,
    rightWristPos,
    rightShoulderLift,
    rightWristWaveRad,
    rightPose,
    rightFingerJointAngles,
    rightZLayer,
    browLift,
    bodyMotionPulse,
  };
}

/**
 * Builds a suite of natural, expressive animation clips tailored to the character's
 * identity (human, anime girl, warrior, chibi creature, mascot, elegant host).
 */
