// Two-bone arm IK solver.
// Split verbatim from ik.ts (behaviour-preserving modularization).
import { ArmSkeletonState, BodyRigState, FingerCurls, GesturePoseState, HandJointAnglesDeg, HandKeypoints21, HandPoseClass, Point2D } from '../../../core/types';
import { clamp, dist, hasActiveHandJointAngles } from './core';

// Round to sub-pixel precision without clamping into [0, 1000]: clamping an
// IK chain coordinate shortens the bone near frame edges and breaks skinning.
const roundCoord = (v: number) => Math.round(v * 100) / 100;
import { detectThumbSideSign, getFingerCurlsForPose, getFingerJointAnglesForPose, getFingerJointAnglesFromCurls } from './fingers';
import { applyHandJointAnglesToKeypoints } from './ikHandAngles';
import { derivePoseHandKeypoints21 } from './ikHandKeypoints';
import { SolvedArmPose } from './types';

/** Anatomical safety limits for 2D photo rigs (radians), relative to rest pose. */
export const ARM_JOINT_LIMITS = {
  shoulder: 1.9, // ±109° from rest upper-arm direction
  elbowFlex: 2.2, // ~126° natural flexion
  elbowHyperextend: 0.16, // ~9° past straight
  wristWave: 0.6, // ±34° wrist wave
} as const;

/**
 * Clamp relative shoulder/elbow/wrist angles to anatomically plausible ranges.
 * Rest pose (all zeros) is always identity; clamping is smooth and continuous so
 * a gesture target cannot snap the arm to the opposite bend or hyperextend it.
 */
export function clampAnatomicalArmAngles(
  shoulderDelta: number,
  elbowRel: number,
  flexSign: number,
  wristWave: number,
  limits = ARM_JOINT_LIMITS
): { shoulderDelta: number; elbowRel: number; wristWave: number } {
  return {
    shoulderDelta: clamp(shoulderDelta, -limits.shoulder, limits.shoulder),
    elbowRel: clamp(
      elbowRel,
      -limits.elbowHyperextend * flexSign,
      limits.elbowFlex * flexSign
    ),
    wristWave: clamp(wristWave, -limits.wristWave, limits.wristWave),
  };
}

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
  // restCross = (shoulder->elbow) x (elbow->wrist). Its sign is the natural
  // flexion direction; the law-of-cosines elbow offset goes to the *opposite*
  // side of the shoulder->wrist line (cross(s->w, s->e) = -restCross). Using
  // +restCross here mirrored the elbow on most portraits and made the arm
  // snap to the wrong bend as soon as binding activated.
  const restCross = v1x * v2y - v1y * v2x;
  const flexSign =
    Math.abs(restCross) > 120
      ? restCross >= 0
        ? 1
        : -1
      : restArm.handedness === 'left'
        ? -1
        : 1;
  const bendSign = -flexSign;

  const dx = targetWrist.x - s.x;
  const dy = targetWrist.y - s.y;
  const rawDist = Math.max(1, Math.hypot(dx, dy));
  const minReach = Math.abs(l1 - l2) + 4;
  const maxReach = (l1 + l2) * 0.996;
  const reach = clamp(rawDist, minReach, maxReach);

  let clampedWrist: Point2D = {
    x: roundCoord(s.x + (dx / rawDist) * reach),
    y: roundCoord(s.y + (dy / rawDist) * reach),
  };

  const baseAngle = Math.atan2(clampedWrist.y - s.y, clampedWrist.x - s.x);
  const cosAlpha = clamp(
    (l1 * l1 + reach * reach - l2 * l2) / (2 * l1 * reach),
    -1,
    1
  );
  const alpha = Math.acos(cosAlpha);
  const upperAngle = baseAngle + bendSign * alpha;

  let elbow: Point2D = {
    x: roundCoord(s.x + Math.cos(upperAngle) * l1),
    y: roundCoord(s.y + Math.sin(upperAngle) * l1),
  };

  const restUpperAngle = Math.atan2(v1y, v1x);
  const restForearmAngle = Math.atan2(v2y, v2x);
  const newForearmAngle = Math.atan2(clampedWrist.y - elbow.y, clampedWrist.x - elbow.x);

  const normalizeAngle = (a: number) => {
    while (a > Math.PI) a -= Math.PI * 2;
    while (a < -Math.PI) a += Math.PI * 2;
    return a;
  };

  // Anatomical limits: clamp relative joint angles before skinning so large
  // gesture targets cannot hyperextend the elbow or flip the arm to the wrong side.
  const restElbowRel = normalizeAngle(restForearmAngle - restUpperAngle);
  const shoulderDelta = normalizeAngle(upperAngle - restUpperAngle);
  const elbowRel = normalizeAngle(normalizeAngle(newForearmAngle - upperAngle) - restElbowRel);
  const safe = clampAnatomicalArmAngles(shoulderDelta, elbowRel, flexSign, wristWaveRad);
  const effUpperAngle = restUpperAngle + safe.shoulderDelta;
  elbow = {
    x: roundCoord(s.x + Math.cos(effUpperAngle) * l1),
    y: roundCoord(s.y + Math.sin(effUpperAngle) * l1),
  };
  const effForearmAngle = effUpperAngle + restElbowRel + safe.elbowRel;
  clampedWrist = {
    x: roundCoord(elbow.x + Math.cos(effForearmAngle) * l2),
    y: roundCoord(elbow.y + Math.sin(effForearmAngle) * l2),
  };

  const upperRotRad = safe.shoulderDelta;
  const forearmRotRad = normalizeAngle(effForearmAngle - restForearmAngle);
  const wristRotRad = normalizeAngle(forearmRotRad + safe.wristWave);

  const restHandOffsetX = (restArm.palmCenter?.x ?? restArm.wrist.x) - restArm.wrist.x;
  const restHandOffsetY = (restArm.palmCenter?.y ?? restArm.wrist.y) - restArm.wrist.y;
  const cosW = Math.cos(wristRotRad);
  const sinW = Math.sin(wristRotRad);
  const palmCenter: Point2D = {
    x: roundCoord(clampedWrist.x + restHandOffsetX * cosW - restHandOffsetY * sinW),
    y: roundCoord(clampedWrist.y + restHandOffsetX * sinW + restHandOffsetY * cosW),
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
 * Derives an anatomically constrained IK wrist target when the user drags an
 * arm node ('elbow' | 'wrist' | 'hand') during preview or IK mode, preserving
 * exact rest bone lengths (l1, l2) without stretching or flipping distortion.
 */
export function derivePreviewWristTargetFromDrag(
  restArm: ArmSkeletonState,
  currentTargetWrist: Point2D | undefined,
  node: 'elbow' | 'wrist' | 'hand',
  movedPt: Point2D
): Point2D {
  const s = restArm.shoulder;
  const l1 = Math.max(20, dist(s, restArm.elbow));
  const l2 = Math.max(18, dist(restArm.elbow, restArm.wrist));
  const curPose = solveTwoBoneArmIK(
    restArm,
    currentTargetWrist ?? restArm.wrist,
    0,
    restArm.poseClass,
    restArm.fingerCurls,
    0,
    restArm.zLayer
  );

  const normalizeAngle = (a: number) => {
    while (a > Math.PI) a -= Math.PI * 2;
    while (a < -Math.PI) a += Math.PI * 2;
    return a;
  };

  if (node === 'elbow') {
    const v1x = restArm.elbow.x - s.x;
    const v1y = restArm.elbow.y - s.y;
    const v2x = restArm.wrist.x - restArm.elbow.x;
    const v2y = restArm.wrist.y - restArm.elbow.y;
    const restCross = v1x * v2y - v1y * v2x;
    const flexSign =
      Math.abs(restCross) > 120
        ? restCross >= 0
          ? 1
          : -1
        : restArm.handedness === 'left'
          ? -1
          : 1;

    const restUpperAngle = Math.atan2(v1y, v1x);
    const dx = movedPt.x - s.x;
    const dy = movedPt.y - s.y;
    const dragUpperAngle =
      Math.hypot(dx, dy) >= 2
        ? Math.atan2(dy, dx)
        : Math.atan2(curPose.elbow.y - s.y, curPose.elbow.x - s.x);

    const shoulderDelta = clamp(
      normalizeAngle(dragUpperAngle - restUpperAngle),
      -ARM_JOINT_LIMITS.shoulder,
      ARM_JOINT_LIMITS.shoulder
    );
    const effUpperAngle = restUpperAngle + shoulderDelta;
    const newElbow = {
      x: s.x + Math.cos(effUpperAngle) * l1,
      y: s.y + Math.sin(effUpperAngle) * l1,
    };

    // Preserve the current natural forearm bend relative to upper arm (keeping
    // flexion on the anatomical flexSign side so 2-bone IK reconstructs newElbow).
    const curUpperAngle = Math.atan2(curPose.elbow.y - s.y, curPose.elbow.x - s.x);
    const curForearmAngle = Math.atan2(
      curPose.wrist.y - curPose.elbow.y,
      curPose.wrist.x - curPose.elbow.x
    );
    const curBend = normalizeAngle(curForearmAngle - curUpperAngle);
    const absBend = clamp(Math.abs(curBend), 0.22, ARM_JOINT_LIMITS.elbowFlex);
    const effForearmAngle = effUpperAngle + absBend * flexSign;

    const candidateWrist: Point2D = {
      x: roundCoord(newElbow.x + Math.cos(effForearmAngle) * l2),
      y: roundCoord(newElbow.y + Math.sin(effForearmAngle) * l2),
    };
    return solveTwoBoneArmIK(
      restArm,
      candidateWrist,
      0,
      restArm.poseClass,
      restArm.fingerCurls,
      0,
      restArm.zLayer
    ).wrist;
  }

  let desiredWrist = movedPt;
  if (node === 'hand') {
    const offX = curPose.palmCenter.x - curPose.wrist.x;
    const offY = curPose.palmCenter.y - curPose.wrist.y;
    desiredWrist = {
      x: movedPt.x - offX,
      y: movedPt.y - offY,
    };
  }

  const wdx = desiredWrist.x - s.x;
  const wdy = desiredWrist.y - s.y;
  const rawDist = Math.max(1, Math.hypot(wdx, wdy));
  const minReach = Math.abs(l1 - l2) + 4;
  const maxReach = (l1 + l2) * 0.996;
  const reach = clamp(rawDist, minReach, maxReach);
  const radiallyClamped: Point2D = {
    x: roundCoord(s.x + (wdx / rawDist) * reach),
    y: roundCoord(s.y + (wdy / rawDist) * reach),
  };

  return solveTwoBoneArmIK(
    restArm,
    radiallyClamped,
    0,
    restArm.poseClass,
    restArm.fingerCurls,
    0,
    restArm.zLayer
  ).wrist;
}

/**
 * Evaluates live left & right solved 2-bone IK arm poses from BodyRigState, GesturePoseState,
 * optional manual IK wrist targets, optional external keypoint/motion drive frame, and optional animation clip.
 */
