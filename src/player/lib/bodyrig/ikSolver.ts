// Two-bone arm IK solver.
// Split verbatim from ik.ts (behaviour-preserving modularization).
import { ArmSkeletonState, BodyRigState, FingerCurls, GesturePoseState, HandJointAnglesDeg, HandKeypoints21, HandPoseClass, Point2D } from '../../../core/types';
import { clamp, dist, hasActiveHandJointAngles, roundSub } from './core';
import { detectThumbSideSign, getFingerCurlsForPose, getFingerJointAnglesForPose, getFingerJointAnglesFromCurls } from './fingers';
import { applyHandJointAnglesToKeypoints } from './ikHandAngles';
import { derivePoseHandKeypoints21 } from './ikHandKeypoints';
import { SolvedArmPose } from './types';

export function solveTwoBoneArmIK(
  restArm: ArmSkeletonState,
  targetWrist: Point2D,
  shoulderLiftNormY = 0,
  poseOverride?: HandPoseClass,
  curlsOverride?: FingerCurls,
  wristWaveRad = 0,
  zLayerOverride?: 'front-of-torso' | 'behind-torso',
  countDigit = 2,
  fingerJointAnglesOverride?: Partial<HandJointAnglesDeg> | null
): SolvedArmPose {
  const s: Point2D = {
    x: restArm.shoulder.x,
    y: clamp(restArm.shoulder.y - shoulderLiftNormY, 10, 990),
  };

  const l1 = Math.max(20, dist(restArm.shoulder, restArm.elbow));
  const l2 = Math.max(18, dist(restArm.elbow, restArm.wrist));

  // Determine natural anatomical elbow bend sign from rest skeleton
  const v1x = restArm.elbow.x - restArm.shoulder.x;
  const v1y = restArm.elbow.y - restArm.shoulder.y;
  const v2x = restArm.wrist.x - restArm.elbow.x;
  const v2y = restArm.wrist.y - restArm.elbow.y;
  const restCross = v1x * v2y - v1y * v2x;
  const defaultBendSign = restArm.handedness === 'left' ? -1 : 1;
  const bendSign = Math.abs(restCross) > 120 ? (restCross >= 0 ? 1 : -1) : defaultBendSign;

  const dx = targetWrist.x - s.x;
  const dy = targetWrist.y - s.y;
  const rawDist = Math.max(1, Math.hypot(dx, dy));
  const minReach = Math.abs(l1 - l2) + 4;
  const maxReach = (l1 + l2) * 0.996;
  const reach = clamp(rawDist, minReach, maxReach);

  const clampedWrist: Point2D = {
    x: roundSub(s.x + (dx / rawDist) * reach),
    y: roundSub(s.y + (dy / rawDist) * reach),
  };

  const baseAngle = Math.atan2(clampedWrist.y - s.y, clampedWrist.x - s.x);
  const cosAlpha = clamp(
    (l1 * l1 + reach * reach - l2 * l2) / (2 * l1 * reach),
    -1,
    1
  );
  const alpha = Math.acos(cosAlpha);
  const upperAngle = baseAngle + bendSign * alpha;

  const elbow: Point2D = {
    x: roundSub(s.x + Math.cos(upperAngle) * l1),
    y: roundSub(s.y + Math.sin(upperAngle) * l1),
  };

  const restUpperAngle = Math.atan2(v1y, v1x);
  const restForearmAngle = Math.atan2(v2y, v2x);
  const newForearmAngle = Math.atan2(clampedWrist.y - elbow.y, clampedWrist.x - elbow.x);

  const normalizeAngle = (a: number) => {
    while (a > Math.PI) a -= Math.PI * 2;
    while (a < -Math.PI) a += Math.PI * 2;
    return a;
  };

  const upperRotRad = normalizeAngle(upperAngle - restUpperAngle);
  const forearmRotRad = normalizeAngle(newForearmAngle - restForearmAngle);
  const wristRotRad = normalizeAngle(forearmRotRad + wristWaveRad);

  const restHandOffsetX = (restArm.palmCenter?.x ?? restArm.wrist.x) - restArm.wrist.x;
  const restHandOffsetY = (restArm.palmCenter?.y ?? restArm.wrist.y) - restArm.wrist.y;
  const cosW = Math.cos(wristRotRad);
  const sinW = Math.sin(wristRotRad);
  const palmCenter: Point2D = {
    x: roundSub(clampedWrist.x + restHandOffsetX * cosW - restHandOffsetY * sinW),
    y: roundSub(clampedWrist.y + restHandOffsetX * sinW + restHandOffsetY * cosW),
  };

  const poseClass = poseOverride ?? restArm.poseClass;
  const fingerCurls = curlsOverride ?? restArm.fingerCurls ?? getFingerCurlsForPose(poseClass, countDigit);
  const baseJointAngles: HandJointAnglesDeg =
    poseOverride && poseOverride !== restArm.poseClass
      ? getFingerJointAnglesForPose(poseOverride, countDigit)
      : curlsOverride
        ? getFingerJointAnglesFromCurls(curlsOverride)
        : restArm.fingerJointAngles ?? getFingerJointAnglesForPose(poseClass, countDigit);
  const fingerJointAngles: HandJointAnglesDeg = fingerJointAnglesOverride
    ? {
        thumb: fingerJointAnglesOverride.thumb ?? baseJointAngles.thumb,
        index: fingerJointAnglesOverride.index ?? baseJointAngles.index,
        middle: fingerJointAnglesOverride.middle ?? baseJointAngles.middle,
        ring: fingerJointAnglesOverride.ring ?? baseJointAngles.ring,
        pinky: fingerJointAnglesOverride.pinky ?? baseJointAngles.pinky,
      }
    : baseJointAngles;

  const restHk: HandKeypoints21 =
    restArm.handKeypoints ??
    derivePoseHandKeypoints21(
      restArm.wrist,
      restArm.elbow,
      restArm.handedness === 'left',
      'neutral',
      undefined,
      restArm.handRadius ?? 28,
      restArm.palmCenter
    );

  const thumbSideSign = detectThumbSideSign(
    restArm.wrist,
    restHk,
    restArm.handedness === 'left',
    restArm.palmCenter
  );

  const handKeypoints = applyHandJointAnglesToKeypoints(
    restHk,
    clampedWrist,
    wristRotRad,
    fingerJointAngles,
    thumbSideSign
  );

  let handPoseDisplacement = 0;
  if (hasActiveHandJointAngles(fingerJointAngles) || (poseClass !== 'neutral' && poseClass !== 'open-palm')) {
    handPoseDisplacement = 14.0;
  } else if (curlsOverride) {
    handPoseDisplacement = 9.0;
  }

  const displacementMag =
    Math.abs(shoulderLiftNormY) +
    dist(restArm.elbow, elbow) +
    dist(restArm.wrist, clampedWrist) +
    Math.abs(wristWaveRad) * 45 +
    handPoseDisplacement;

  return {
    shoulder: s,
    elbow,
    wrist: clampedWrist,
    palmCenter,
    upperRotRad,
    forearmRotRad,
    wristRotRad,
    poseClass,
    fingerCurls,
    fingerJointAngles,
    handKeypoints,
    zLayer: zLayerOverride ?? restArm.zLayer ?? 'front-of-torso',
    displacementMag,
  };
}

/**
 * Evaluates live left & right solved 2-bone IK arm poses from BodyRigState, GesturePoseState,
 * optional manual IK wrist targets, optional external keypoint/motion drive frame, and optional animation clip.
 */
