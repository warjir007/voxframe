// Evaluating the live body pose from external drive frames.
// Split verbatim from ik.ts (behaviour-preserving modularization).
import { BodyRigState, EvaluatedRigAnimation, ExternalMotionDriveFrame, FingerCurls, GesturePoseState, HandJointAnglesDeg, Point2D, RigAnimationClip } from '../../../core/types';
import { clamp, roundSub } from './core';
import { getFingerCurlsForPose } from './fingers';
import { solveTwoBoneArmIK } from './ikSolver';
import { SolvedArmPose } from './types';

export function evaluateLiveBodyPose(
  rig: BodyRigState,
  gesture: GesturePoseState | null,
  externalDrive: ExternalMotionDriveFrame | null,
  isLive: boolean,
  evaluatedAnimation?: EvaluatedRigAnimation | null
): { left: SolvedArmPose; right: SolvedArmPose } {
  const { leftArm, rightArm } = rig.anchors;
  let effLeftArm = { ...leftArm };
  let effRightArm = { ...rightArm };

  // Child Of (Copy Transform) constraint linking shoulders & arms to main spine/chest bone
  const childOfWeight = typeof rig.childOfSpineWeight === 'number' ? rig.childOfSpineWeight : 1.0;
  if (childOfWeight > 0.01) {
    const animSpineX = evaluatedAnimation?.active ? evaluatedAnimation.spineLeanX : 0;
    const animSpineY = evaluatedAnimation?.active ? evaluatedAnimation.spineLeanY : 0;
    const animSpineTilt = evaluatedAnimation?.active ? evaluatedAnimation.spineTiltRad : 0;
    const animSpineScale = evaluatedAnimation?.active ? evaluatedAnimation.spineScale : 1.0;

    const extSpineX = externalDrive?.spineLeanX ?? 0;
    const extSpineY = externalDrive?.spineLeanY ?? 0;
    const extSpineTilt = externalDrive?.spineTiltDeg ? (externalDrive.spineTiltDeg * Math.PI) / 180 : 0;

    const totalSpineDx = animSpineX + extSpineX;
    const totalSpineDy = animSpineY + extSpineY;
    const totalSpineTilt = animSpineTilt + extSpineTilt;

    if (
      Math.abs(totalSpineDx) > 0.05 ||
      Math.abs(totalSpineDy) > 0.05 ||
      Math.abs(totalSpineTilt) > 0.001 ||
      Math.abs(animSpineScale - 1) > 0.001
    ) {
      const pelvis = rig.anchors.pelvis;
      const chest = rig.anchors.chestCenter;
      const pivotX = (pelvis.x + chest.x) * 0.5;
      const pivotY = (pelvis.y + chest.y) * 0.5;
      const cp = Math.cos(totalSpineTilt);
      const sp = Math.sin(totalSpineTilt);

      const transformChildPoint = (pt: Point2D): Point2D => {
        const dx = pt.x - pivotX;
        const dy = pt.y - pivotY;
        const rx = pivotX + (dx * cp - dy * sp) * animSpineScale + totalSpineDx;
        const ry = pivotY + (dx * sp + dy * cp) * animSpineScale + totalSpineDy;
        return {
          x: roundSub(pt.x * (1 - childOfWeight) + rx * childOfWeight),
          y: roundSub(pt.y * (1 - childOfWeight) + ry * childOfWeight),
        };
      };

      effLeftArm = {
        ...effLeftArm,
        shoulder: transformChildPoint(effLeftArm.shoulder),
        elbow: transformChildPoint(effLeftArm.elbow),
        wrist: transformChildPoint(effLeftArm.wrist),
      };
      effRightArm = {
        ...effRightArm,
        shoulder: transformChildPoint(effRightArm.shoulder),
        elbow: transformChildPoint(effRightArm.elbow),
        wrist: transformChildPoint(effRightArm.wrist),
      };
    }
  }

  // Base targets: rest position or dragged IK targets
  let leftTarget = rig.ikTargets?.leftWrist ? { ...rig.ikTargets.leftWrist } : { ...effLeftArm.wrist };
  let rightTarget = rig.ikTargets?.rightWrist ? { ...rig.ikTargets.rightWrist } : { ...effRightArm.wrist };

  let leftLiftNorm = 0;
  let rightLiftNorm = 0;
  let leftPose = leftArm.poseClass;
  let rightPose = rightArm.poseClass;
  let leftCurls: FingerCurls | undefined = undefined;
  let rightCurls: FingerCurls | undefined = undefined;
  let leftFingerJointAngles: HandJointAnglesDeg | undefined = undefined;
  let rightFingerJointAngles: HandJointAnglesDeg | undefined = undefined;
  let leftWave = 0;
  let rightWave = 0;
  let leftZ = leftArm.zLayer;
  let rightZ = rightArm.zLayer;
  let countDigit = 2;

  // 1. Blend in keyframed or procedural RigAnimationClip if active
  if (evaluatedAnimation?.active) {
    if (evaluatedAnimation.leftWristPos) {
      leftTarget = { ...evaluatedAnimation.leftWristPos };
    } else if (
      Math.abs(evaluatedAnimation.leftWristOffsetX) > 0.01 ||
      Math.abs(evaluatedAnimation.leftWristOffsetY) > 0.01
    ) {
      leftTarget = {
        x: clamp(leftTarget.x + evaluatedAnimation.leftWristOffsetX, 0, 1000),
        y: clamp(leftTarget.y + evaluatedAnimation.leftWristOffsetY, 0, 1000),
      };
    }
    leftLiftNorm += evaluatedAnimation.leftShoulderLift;
    leftWave += evaluatedAnimation.leftWristWaveRad;
    if (evaluatedAnimation.leftPose) leftPose = evaluatedAnimation.leftPose;
    if (evaluatedAnimation.leftFingerJointAngles) {
      leftFingerJointAngles = evaluatedAnimation.leftFingerJointAngles;
    }
    if (evaluatedAnimation.leftZLayer) leftZ = evaluatedAnimation.leftZLayer;

    if (evaluatedAnimation.rightWristPos) {
      rightTarget = { ...evaluatedAnimation.rightWristPos };
    } else if (
      Math.abs(evaluatedAnimation.rightWristOffsetX) > 0.01 ||
      Math.abs(evaluatedAnimation.rightWristOffsetY) > 0.01
    ) {
      rightTarget = {
        x: clamp(rightTarget.x + evaluatedAnimation.rightWristOffsetX, 0, 1000),
        y: clamp(rightTarget.y + evaluatedAnimation.rightWristOffsetY, 0, 1000),
      };
    }
    rightLiftNorm += evaluatedAnimation.rightShoulderLift;
    rightWave += evaluatedAnimation.rightWristWaveRad;
    if (evaluatedAnimation.rightPose) rightPose = evaluatedAnimation.rightPose;
    if (evaluatedAnimation.rightFingerJointAngles) {
      rightFingerJointAngles = evaluatedAnimation.rightFingerJointAngles;
    }
    if (evaluatedAnimation.rightZLayer) rightZ = evaluatedAnimation.rightZLayer;
  }

  if (isLive && gesture && !evaluatedAnimation?.active) {
    const hasPinnedLeft = Boolean(rig.ikTargets?.leftWrist);
    const hasPinnedRight = Boolean(rig.ikTargets?.rightWrist);

    if (!hasPinnedLeft) {
      leftLiftNorm = gesture.leftShoulderLift * 1.1;
      if (gesture.leftWristDelta) {
        leftTarget = {
          x: clamp(leftTarget.x + gesture.leftWristDelta.x, 0, 1000),
          y: clamp(leftTarget.y + gesture.leftWristDelta.y, 0, 1000),
        };
      } else if (Math.abs(gesture.leftArmAngle) > 0.005) {
        const dx = leftTarget.x - leftArm.shoulder.x;
        const dy = leftTarget.y - leftArm.shoulder.y;
        const ca = Math.cos(gesture.leftArmAngle);
        const sa = Math.sin(gesture.leftArmAngle);
        leftTarget = {
          x: clamp(leftArm.shoulder.x + dx * ca - dy * sa, 0, 1000),
          y: clamp(leftArm.shoulder.y + dx * sa + dy * ca, 0, 1000),
        };
      }
      leftPose = gesture.leftHandPose ?? leftPose;
      leftCurls = gesture.leftFingerCurls ?? leftCurls;
      leftWave = gesture.handWavePhase * 0.25;
      if (typeof gesture.leftHandInFront === 'boolean') {
        leftZ =
          gesture.leftHandInFront || leftTarget.y <= rig.anchors.neck.y + 12
            ? 'front-of-torso'
            : 'behind-torso';
      }
    }

    if (!hasPinnedRight) {
      rightLiftNorm = gesture.rightShoulderLift * 1.1;
      if (gesture.rightWristDelta) {
        rightTarget = {
          x: clamp(rightTarget.x + gesture.rightWristDelta.x, 0, 1000),
          y: clamp(rightTarget.y + gesture.rightWristDelta.y, 0, 1000),
        };
      } else if (Math.abs(gesture.rightArmAngle) > 0.005) {
        const dx = rightTarget.x - rightArm.shoulder.x;
        const dy = rightTarget.y - rightArm.shoulder.y;
        const ca = Math.cos(gesture.rightArmAngle);
        const sa = Math.sin(gesture.rightArmAngle);
        rightTarget = {
          x: clamp(rightArm.shoulder.x + dx * ca - dy * sa, 0, 1000),
          y: clamp(rightArm.shoulder.y + dx * sa + dy * ca, 0, 1000),
        };
      }
      rightPose = gesture.rightHandPose ?? rightPose;
      rightCurls = gesture.rightFingerCurls ?? rightCurls;
      rightWave = gesture.handWavePhase * 0.72;
      if (typeof gesture.rightHandInFront === 'boolean') {
        rightZ =
          gesture.rightHandInFront || rightTarget.y <= rig.anchors.neck.y + 12
            ? 'front-of-torso'
            : 'behind-torso';
      }
    }

    if (typeof gesture.countDigit === 'number') {
      countDigit = gesture.countDigit;
    }
  }

  // External keypoint/motion capture driver overrides
  if (externalDrive) {
    if (externalDrive.leftWrist) leftTarget = { ...externalDrive.leftWrist };
    if (externalDrive.rightWrist) rightTarget = { ...externalDrive.rightWrist };
    if (externalDrive.leftPose) leftPose = externalDrive.leftPose;
    if (externalDrive.rightPose) rightPose = externalDrive.rightPose;
    if (externalDrive.leftFingerCurls) {
      leftCurls = { ...getFingerCurlsForPose(leftPose), ...externalDrive.leftFingerCurls };
    }
    if (externalDrive.rightFingerCurls) {
      rightCurls = { ...getFingerCurlsForPose(rightPose), ...externalDrive.rightFingerCurls };
    }
    if (typeof externalDrive.leftHandInFront === 'boolean') {
      leftZ = externalDrive.leftHandInFront ? 'front-of-torso' : 'behind-torso';
    }
    if (typeof externalDrive.rightHandInFront === 'boolean') {
      rightZ = externalDrive.rightHandInFront ? 'front-of-torso' : 'behind-torso';
    }
  }

  return {
    left: solveTwoBoneArmIK(
      effLeftArm,
      leftTarget,
      leftLiftNorm,
      leftPose,
      leftCurls,
      leftWave,
      leftZ,
      countDigit,
      isLive && gesture ? null : leftFingerJointAngles
    ),
    right: solveTwoBoneArmIK(
      effRightArm,
      rightTarget,
      rightLiftNorm,
      rightPose,
      rightCurls,
      rightWave,
      rightZ,
      countDigit,
      isLive && gesture ? null : rightFingerJointAngles
    ),
  };
}

/**
 * Exports a clean, drivable 2D Rig JSON payload containing bone hierarchy, anchors,
 * skinning weights config, IK/FK controllers, semantic pose library, handedness, and visibility.
 */
