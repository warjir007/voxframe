// Default armpit/upper-arm anchors and default rig construction.
// Split verbatim from ik.ts (behaviour-preserving modularization).
import { ArmSkeletonState, BodyRigState, FaceLandmarks, Point2D } from '../../../core/types';
import { resolveFullLandmarks } from '../../../core/anchorStorage';
import { clamp, roundSub } from './core';
import { getFingerCurlsForPose } from './fingers';
import { derivePoseHandKeypoints21 } from './ikHandKeypoints';

export function deriveDefaultArmpitPoint(
  arm: Pick<ArmSkeletonState, 'shoulder' | 'upperArmWidth'>,
  chestCenter: Point2D,
  otherShoulder?: Point2D
): Point2D {
  const shoulderSpan = otherShoulder
    ? Math.max(60, Math.hypot(otherShoulder.x - arm.shoulder.x, otherShoulder.y - arm.shoulder.y))
    : Math.max(120, Math.abs(chestCenter.x - arm.shoulder.x) * 2);
  const rUpper = Math.max(18, arm.upperArmWidth ?? 36);
  const isOnViewerLeft = arm.shoulder.x <= chestCenter.x;
  const inwardSign = isOnViewerLeft ? 1 : -1;
  const inwardRetract = clamp(shoulderSpan * 0.025, 2.0, 4.0);
  const rawX =
    arm.shoulder.x + inwardSign * (Math.max(rUpper * 0.64, shoulderSpan * 0.12) + inwardRetract);
  const x = isOnViewerLeft ? Math.min(chestCenter.x - 10, rawX) : Math.max(chestCenter.x + 10, rawX);
  const y = arm.shoulder.y + Math.max(rUpper * 0.84, shoulderSpan * 0.125);
  return {
    x: roundSub(clamp(x, 10, 990)),
    y: roundSub(clamp(y, 10, 990)),
  };
}

/**
 * Computes the default normalized (0..1000) upper shoulder-root edge anchor (`upperArmEdge`)
 * sitting on the upper border between the arm's starting end and the shoulder/neck slope,
 * protecting neck, collar, and trapezius pixels from deforming when the arm waves.
 */
export function deriveDefaultUpperArmEdgePoint(
  arm: Pick<ArmSkeletonState, 'shoulder' | 'upperArmWidth'>,
  neck: Point2D,
  chestCenter: Point2D,
  otherShoulder?: Point2D
): Point2D {
  const shoulderSpan = otherShoulder
    ? Math.max(60, Math.hypot(otherShoulder.x - arm.shoulder.x, otherShoulder.y - arm.shoulder.y))
    : Math.max(120, Math.abs(chestCenter.x - arm.shoulder.x) * 2);
  const rUpper = Math.max(18, arm.upperArmWidth ?? 36);
  const isOnViewerLeft = arm.shoulder.x <= chestCenter.x;
  const inwardSign = isOnViewerLeft ? 1 : -1;
  const rawX = arm.shoulder.x + inwardSign * Math.max(rUpper * 0.28, shoulderSpan * 0.055);
  const x = isOnViewerLeft
    ? Math.min(Math.max(arm.shoulder.x + 2, neck.x - 10), rawX)
    : Math.max(Math.min(arm.shoulder.x - 2, neck.x + 10), rawX);
  const rawY = arm.shoulder.y - Math.max(rUpper * 0.72, shoulderSpan * 0.09);
  const y = Math.min(arm.shoulder.y - 6, Math.max(neck.y - rUpper * 0.35, rawY));
  return {
    x: roundSub(clamp(x, 10, 990)),
    y: roundSub(clamp(y, 10, 990)),
  };
}

/**
 * Builds an anatomical fallback 2D body rig from facial landmarks when a portrait
 * is a tight headshot or before AI/CV parsing runs.
 */
export function buildDefaultBodyRigFromFace(landmarks: FaceLandmarks): BodyRigState {
  const full = resolveFullLandmarks(landmarks);
  const eyeMidX = (full.leftEye.x + full.rightEye.x) * 0.5;
  const eyeMidY = (full.leftEye.y + full.rightEye.y) * 0.5;
  const eyeSpan = Math.max(70, Math.hypot(full.rightEye.x - full.leftEye.x, full.rightEye.y - full.leftEye.y));
  const chinY = full.chinBottom.y;

  const neck: Point2D = {
    x: roundSub(eyeMidX),
    y: roundSub(clamp(chinY + eyeSpan * 0.34, 240, 740)),
  };
  const chestCenter: Point2D = {
    x: roundSub(eyeMidX),
    y: roundSub(clamp(neck.y + eyeSpan * 0.72, 320, 810)),
  };
  const pelvis: Point2D = {
    x: roundSub(eyeMidX),
    y: roundSub(clamp(chestCenter.y + eyeSpan * 1.1, 480, 935)),
  };

  const shoulderY = roundSub(clamp(neck.y + eyeSpan * 0.24, 280, 760));
  const shoulderHalfW = clamp(eyeSpan * 1.15, 95, 240);

  const lShoulder: Point2D = { x: roundSub(eyeMidX - shoulderHalfW), y: shoulderY };
  const lElbow: Point2D = {
    x: roundSub(clamp(lShoulder.x - eyeSpan * 0.32, 60, 440)),
    y: roundSub(clamp(shoulderY + eyeSpan * 0.88, 360, 845)),
  };
  const lWrist: Point2D = {
    x: roundSub(clamp(lElbow.x + eyeSpan * 0.16, 70, 460)),
    y: roundSub(clamp(lElbow.y + eyeSpan * 0.68, 430, 905)),
  };

  const rShoulder: Point2D = { x: roundSub(eyeMidX + shoulderHalfW), y: shoulderY };
  const rElbow: Point2D = {
    x: roundSub(clamp(rShoulder.x + eyeSpan * 0.32, 560, 940)),
    y: roundSub(clamp(shoulderY + eyeSpan * 0.88, 360, 845)),
  };
  const rWrist: Point2D = {
    x: roundSub(clamp(rElbow.x - eyeSpan * 0.16, 540, 930)),
    y: roundSub(clamp(rElbow.y + eyeSpan * 0.68, 430, 905)),
  };

  const armW = clamp(eyeSpan * 0.3, 24, 62);
  const handR = clamp(eyeSpan * 0.26, 20, 52);

  const leftArm: ArmSkeletonState = {
    shoulder: lShoulder,
    armpit: deriveDefaultArmpitPoint({ shoulder: lShoulder, upperArmWidth: armW }, chestCenter, rShoulder),
    upperArmEdge: deriveDefaultUpperArmEdgePoint({ shoulder: lShoulder, upperArmWidth: armW }, neck, chestCenter, rShoulder),
    elbow: lElbow,
    wrist: lWrist,
    palmCenter: {
      x: roundSub(lWrist.x + (lWrist.x - lElbow.x) * 0.22),
      y: roundSub(lWrist.y + (lWrist.y - lElbow.y) * 0.22),
    },
    upperArmWidth: armW,
    forearmWidth: armW * 0.85,
    handRadius: handR,
    sleeveLengthRatio: 0.82,
    handedness: 'left',
    poseClass: 'neutral',
    occludedBy: 'none',
    confidence: 0.45,
    visible: false,
    zLayer: 'front-of-torso',
    fingerCurls: getFingerCurlsForPose('neutral'),
    handKeypoints: derivePoseHandKeypoints21(lWrist, lElbow, true, 'neutral', undefined, handR),
  };

  const rightArm: ArmSkeletonState = {
    shoulder: rShoulder,
    armpit: deriveDefaultArmpitPoint({ shoulder: rShoulder, upperArmWidth: armW }, chestCenter, lShoulder),
    upperArmEdge: deriveDefaultUpperArmEdgePoint({ shoulder: rShoulder, upperArmWidth: armW }, neck, chestCenter, lShoulder),
    elbow: rElbow,
    wrist: rWrist,
    palmCenter: {
      x: roundSub(rWrist.x + (rWrist.x - rElbow.x) * 0.22),
      y: roundSub(rWrist.y + (rWrist.y - rElbow.y) * 0.22),
    },
    upperArmWidth: armW,
    forearmWidth: armW * 0.85,
    handRadius: handR,
    sleeveLengthRatio: 0.82,
    handedness: 'right',
    poseClass: 'neutral',
    occludedBy: 'none',
    confidence: 0.45,
    visible: false,
    zLayer: 'front-of-torso',
    fingerCurls: getFingerCurlsForPose('neutral'),
    handKeypoints: derivePoseHandKeypoints21(rWrist, rElbow, false, 'neutral', undefined, handR),
  };

  const legThighW = clamp(eyeSpan * 0.35, 26, 68);
  const leftLeg = {
    hip: { x: roundSub(pelvis.x - eyeSpan * 0.35), y: roundSub(pelvis.y + 12) },
    knee: { x: roundSub(pelvis.x - eyeSpan * 0.40), y: roundSub(pelvis.y + eyeSpan * 0.95) },
    ankle: { x: roundSub(pelvis.x - eyeSpan * 0.42), y: roundSub(pelvis.y + eyeSpan * 1.85) },
    footCenter: { x: roundSub(pelvis.x - eyeSpan * 0.45), y: roundSub(pelvis.y + eyeSpan * 1.95) },
    thighWidth: legThighW,
    shinWidth: legThighW * 0.85,
    footRadius: legThighW * 0.75,
    side: 'left' as const,
    confidence: 0.45,
    visible: false,
    zLayer: 'front-of-torso' as const,
  };

  const rightLeg = {
    hip: { x: roundSub(pelvis.x + eyeSpan * 0.35), y: roundSub(pelvis.y + 12) },
    knee: { x: roundSub(pelvis.x + eyeSpan * 0.40), y: roundSub(pelvis.y + eyeSpan * 0.95) },
    ankle: { x: roundSub(pelvis.x + eyeSpan * 0.42), y: roundSub(pelvis.y + eyeSpan * 1.85) },
    footCenter: { x: roundSub(pelvis.x + eyeSpan * 0.45), y: roundSub(pelvis.y + eyeSpan * 1.95) },
    thighWidth: legThighW,
    shinWidth: legThighW * 0.85,
    footRadius: legThighW * 0.75,
    side: 'right' as const,
    confidence: 0.45,
    visible: false,
    zLayer: 'front-of-torso' as const,
  };

  return {
    detected: false,
    hasVisibleArms: false,
    source: 'geometric-fallback',
    overallConfidence: 0.45,
    skinningBlendWidth: 0.28,
    ikEnabled: true,
    bindingMode: 'unified-mesh',
    childOfSpineWeight: 1.0,
    partVisibility: {
      leftArm: true,
      rightArm: true,
      leftHand: true,
      rightHand: true,
    },
    anchors: {
      neck,
      chestCenter,
      pelvis,
      leftArm,
      rightArm,
      leftLeg,
      rightLeg,
    },
  };
}

/**
 * Validates and normalizes AI-detected body & 21-keypoint hand rig output,
 * enforcing anatomical bone ratios, handedness, confidence fallbacks, and clean topology.
 */
