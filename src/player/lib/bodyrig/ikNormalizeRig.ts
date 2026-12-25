// Normalizing a detected body rig.
// Split verbatim from ik.ts (behaviour-preserving modularization).
import { ArmSkeletonState, BodyRigBindingMode, BodyRigState, FaceLandmarks, FingerGroup, HandKeypoints21, HandPoseClass, LegSkeletonState, Point2D } from '../../../core/types';
import { FINGER_GROUP_ORDER, clamp, dist, roundSub } from './core';
import { getDefaultEnabledFingersForCount, getFingerCurlsForPose } from './fingers';
import { buildDefaultBodyRigFromFace, deriveDefaultArmpitPoint, deriveDefaultUpperArmEdgePoint } from './ikDefaultRig';
import { derivePoseHandKeypoints21 } from './ikHandKeypoints';

export function normalizeDetectedBodyRig(
  raw: Partial<{
    hasVisibleArms: boolean;
    overallConfidence: number;
    neck: Point2D;
    chestCenter: Point2D;
    pelvis: Point2D;
    leftArm: Partial<ArmSkeletonState>;
    rightArm: Partial<ArmSkeletonState>;
    leftLeg: Partial<LegSkeletonState>;
    rightLeg: Partial<LegSkeletonState>;
    bindingMode: BodyRigBindingMode;
    childOfSpineWeight: number;
    skinningBlendWidth: number;
    customSkinningWeights: BodyRigState['customSkinningWeights'];
    armLayers: BodyRigState['armLayers'];
    rigV2: BodyRigState['rigV2'];
  }>,
  landmarks: FaceLandmarks
): BodyRigState {
  const fallback = buildDefaultBodyRigFromFace(landmarks);
  const fAnc = fallback.anchors;

  const safePt = (pt: Point2D | undefined, fb: Point2D): Point2D =>
    pt && Number.isFinite(pt.x) && Number.isFinite(pt.y)
      ? { x: roundSub(pt.x), y: roundSub(pt.y) }
      : { ...fb };

  const normalizeArm = (
    rawArm: Partial<ArmSkeletonState> | undefined,
    fbArm: ArmSkeletonState,
    handedness: 'left' | 'right'
  ): ArmSkeletonState => {
    const conf = typeof rawArm?.confidence === 'number' ? clamp(rawArm.confidence, 0, 1) : fbArm.confidence;
    const useFallback = conf < 0.3 || !rawArm?.shoulder || !rawArm?.elbow || !rawArm?.wrist;
    const shoulder = useFallback ? fbArm.shoulder : safePt(rawArm.shoulder, fbArm.shoulder);
    let elbow = useFallback ? fbArm.elbow : safePt(rawArm.elbow, fbArm.elbow);
    let wrist = useFallback ? fbArm.wrist : safePt(rawArm.wrist, fbArm.wrist);

    // Enforce minimum bone length so joints never collapse or invert
    if (dist(shoulder, elbow) < 22) {
      elbow = {
        x: roundSub(shoulder.x + (handedness === 'left' ? -30 : 30)),
        y: roundSub(shoulder.y + 70),
      };
    }
    if (dist(elbow, wrist) < 20) {
      wrist = {
        x: roundSub(elbow.x + (handedness === 'left' ? 16 : -16)),
        y: roundSub(elbow.y + 68),
      };
    }

    const poseClass: HandPoseClass =
      rawArm?.poseClass &&
      [
        'open-palm',
        'fist',
        'pointing',
        'counting',
        'palm-up',
        'waving',
        'chin-touch',
        'pinch',
        'neutral',
      ].includes(rawArm.poseClass)
        ? rawArm.poseClass
        : 'neutral';

    const handRadius = clamp(rawArm?.handRadius ?? fbArm.handRadius ?? 28, 14, 135);
    const upperArmWidth = clamp(rawArm?.upperArmWidth ?? fbArm.upperArmWidth ?? 34, 18, 95);
    const forearmWidth = clamp(rawArm?.forearmWidth ?? fbArm.forearmWidth ?? 28, 14, 85);
    const sleeveLengthRatio = clamp(rawArm?.sleeveLengthRatio ?? fbArm.sleeveLengthRatio ?? 0.8, 0, 1);

    const fingerCurls = getFingerCurlsForPose(poseClass);
    const provisionalPalm = rawArm?.palmCenter
      ? safePt(rawArm.palmCenter, wrist)
      : {
          x: roundSub(wrist.x + ((wrist.x - elbow.x) / Math.max(12, dist(elbow, wrist))) * handRadius * 0.72),
          y: roundSub(wrist.y + ((wrist.y - elbow.y) / Math.max(12, dist(elbow, wrist))) * handRadius * 0.72),
        };
    const fallbackHk = derivePoseHandKeypoints21(
      wrist,
      elbow,
      handedness === 'left',
      poseClass,
      fingerCurls,
      handRadius,
      provisionalPalm
    );
    const rawHk = rawArm?.handKeypoints;
    const handKeypoints: HandKeypoints21 =
      rawHk && !useFallback
        ? {
            wrist: { ...wrist },
            thumbMcp: safePt(rawHk.thumbMcp, fallbackHk.thumbMcp),
            thumbPip: safePt(rawHk.thumbPip, fallbackHk.thumbPip),
            thumbDip: safePt(rawHk.thumbDip, fallbackHk.thumbDip),
            thumbTip: safePt(rawHk.thumbTip, fallbackHk.thumbTip),
            indexMcp: safePt(rawHk.indexMcp, fallbackHk.indexMcp),
            indexPip: safePt(rawHk.indexPip, fallbackHk.indexPip),
            indexDip: safePt(rawHk.indexDip, fallbackHk.indexDip),
            indexTip: safePt(rawHk.indexTip, fallbackHk.indexTip),
            middleMcp: safePt(rawHk.middleMcp, fallbackHk.middleMcp),
            middlePip: safePt(rawHk.middlePip, fallbackHk.middlePip),
            middleDip: safePt(rawHk.middleDip, fallbackHk.middleDip),
            middleTip: safePt(rawHk.middleTip, fallbackHk.middleTip),
            ringMcp: safePt(rawHk.ringMcp, fallbackHk.ringMcp),
            ringPip: safePt(rawHk.ringPip, fallbackHk.ringPip),
            ringDip: safePt(rawHk.ringDip, fallbackHk.ringDip),
            ringTip: safePt(rawHk.ringTip, fallbackHk.ringTip),
            pinkyMcp: safePt(rawHk.pinkyMcp, fallbackHk.pinkyMcp),
            pinkyPip: safePt(rawHk.pinkyPip, fallbackHk.pinkyPip),
            pinkyDip: safePt(rawHk.pinkyDip, fallbackHk.pinkyDip),
            pinkyTip: safePt(rawHk.pinkyTip, fallbackHk.pinkyTip),
          }
        : fallbackHk;

    const palmCenter = rawArm?.palmCenter
      ? safePt(rawArm.palmCenter, wrist)
      : rawHk && !useFallback
        ? {
            x: roundSub((wrist.x + (handKeypoints.indexMcp.x + handKeypoints.middleMcp.x + handKeypoints.ringMcp.x) / 3) * 0.5),
            y: roundSub((wrist.y + (handKeypoints.indexMcp.y + handKeypoints.middleMcp.y + handKeypoints.ringMcp.y) / 3) * 0.5),
          }
        : provisionalPalm;

    const occludedBy =
      rawArm?.occludedBy &&
      ['none', 'torso', 'desk', 'clothing', 'crossed-hand'].includes(rawArm.occludedBy)
        ? rawArm.occludedBy
        : 'none';

    const zLayer =
      rawArm?.zLayer === 'behind-torso' || rawArm?.zLayer === 'front-of-torso'
        ? rawArm.zLayer
        : occludedBy === 'torso'
          ? 'behind-torso'
          : 'front-of-torso';

    const customArmpit =
      rawArm?.armpit && Number.isFinite(rawArm.armpit.x) && Number.isFinite(rawArm.armpit.y)
        ? { x: roundSub(rawArm.armpit.x), y: roundSub(rawArm.armpit.y) }
        : undefined;
    const customUpperArmEdge =
      rawArm?.upperArmEdge && Number.isFinite(rawArm.upperArmEdge.x) && Number.isFinite(rawArm.upperArmEdge.y)
        ? { x: roundSub(rawArm.upperArmEdge.x), y: roundSub(rawArm.upperArmEdge.y) }
        : undefined;

    const rawEnabledFingers = rawArm?.enabledFingers;
    const rawFingerCount =
      typeof rawArm?.fingerCount === 'number' && Number.isFinite(rawArm.fingerCount)
        ? clamp(Math.round(rawArm.fingerCount), 0, 5)
        : undefined;
    let normalizedEnabledFingers: Partial<Record<FingerGroup, boolean>> | undefined;
    if (rawEnabledFingers && typeof rawEnabledFingers === 'object') {
      normalizedEnabledFingers = {
        thumb: typeof rawEnabledFingers.thumb === 'boolean' ? rawEnabledFingers.thumb : true,
        index: typeof rawEnabledFingers.index === 'boolean' ? rawEnabledFingers.index : true,
        middle: typeof rawEnabledFingers.middle === 'boolean' ? rawEnabledFingers.middle : true,
        ring: typeof rawEnabledFingers.ring === 'boolean' ? rawEnabledFingers.ring : true,
        pinky: typeof rawEnabledFingers.pinky === 'boolean' ? rawEnabledFingers.pinky : true,
      };
    } else if (rawFingerCount !== undefined && rawFingerCount < 5) {
      normalizedEnabledFingers = getDefaultEnabledFingersForCount(rawFingerCount);
    }
    const effectiveFingerCount = normalizedEnabledFingers
      ? FINGER_GROUP_ORDER.filter((fg) => normalizedEnabledFingers![fg] !== false).length
      : rawFingerCount;

    return {
      shoulder,
      ...(customArmpit ? { armpit: customArmpit } : {}),
      ...(customUpperArmEdge ? { upperArmEdge: customUpperArmEdge } : {}),
      elbow,
      wrist,
      palmCenter,
      upperArmWidth,
      forearmWidth,
      handRadius,
      sleeveLengthRatio,
      handedness,
      poseClass,
      occludedBy,
      confidence: Math.round(conf * 100) / 100,
      visible: typeof rawArm?.visible === 'boolean' ? rawArm.visible : conf > 0.45,
      zLayer,
      ...(effectiveFingerCount !== undefined && effectiveFingerCount < 5
        ? { fingerCount: effectiveFingerCount }
        : {}),
      ...(normalizedEnabledFingers && effectiveFingerCount !== undefined && effectiveFingerCount < 5
        ? { enabledFingers: normalizedEnabledFingers }
        : {}),
      fingerCurls,
      handKeypoints,
    };
  };

  const normalizeLeg = (
    rawLeg: Partial<LegSkeletonState> | undefined,
    fbLeg: LegSkeletonState,
    side: 'left' | 'right'
  ): LegSkeletonState => {
    const conf = typeof rawLeg?.confidence === 'number' ? clamp(rawLeg.confidence, 0, 1) : fbLeg.confidence;
    const useFb = !rawLeg?.hip || !rawLeg?.knee || !rawLeg?.ankle;
    const hip = useFb ? fbLeg.hip : safePt(rawLeg.hip, fbLeg.hip);
    let knee = useFb ? fbLeg.knee : safePt(rawLeg.knee, fbLeg.knee);
    let ankle = useFb ? fbLeg.ankle : safePt(rawLeg.ankle, fbLeg.ankle);
    if (dist(hip, knee) < 18) {
      knee = { x: hip.x, y: roundSub(hip.y + 56) };
    }
    if (dist(knee, ankle) < 18) {
      ankle = { x: knee.x, y: roundSub(knee.y + 56) };
    }
    const footCenter = rawLeg?.footCenter
      ? safePt(rawLeg.footCenter, ankle)
      : { x: roundSub(ankle.x + (side === 'left' ? -8 : 8)), y: roundSub(ankle.y + 18) };
    return {
      hip,
      knee,
      ankle,
      footCenter,
      thighWidth: clamp(rawLeg?.thighWidth ?? fbLeg.thighWidth ?? 38, 16, 85),
      shinWidth: clamp(rawLeg?.shinWidth ?? fbLeg.shinWidth ?? 32, 12, 75),
      footRadius: clamp(rawLeg?.footRadius ?? fbLeg.footRadius ?? 28, 12, 65),
      side,
      confidence: Math.round(conf * 100) / 100,
      visible: typeof rawLeg?.visible === 'boolean' ? rawLeg.visible : (!useFb && conf > 0.45),
      zLayer: rawLeg?.zLayer === 'behind-torso' ? 'behind-torso' : 'front-of-torso',
    };
  };

  let leftArm = normalizeArm(raw.leftArm, fAnc.leftArm, 'left');
  let rightArm = normalizeArm(raw.rightArm, fAnc.rightArm, 'right');

  // Guard against swapped left/right shoulder labels in frontal non-crossed portraits
  if (
    leftArm.shoulder.x > rightArm.shoulder.x + 30 &&
    leftArm.occludedBy !== 'crossed-hand' &&
    rightArm.occludedBy !== 'crossed-hand'
  ) {
    const tmp = leftArm;
    leftArm = { ...rightArm, handedness: 'left' };
    rightArm = { ...tmp, handedness: 'right' };
  }

  const leftLeg = normalizeLeg(raw.leftLeg, fAnc.leftLeg!, 'left');
  const rightLeg = normalizeLeg(raw.rightLeg, fAnc.rightLeg!, 'right');

  const neck = safePt(raw.neck, fAnc.neck);
  const chestCenter = safePt(raw.chestCenter, fAnc.chestCenter);
  const pelvis = safePt(raw.pelvis, fAnc.pelvis);

  if (!leftArm.armpit) {
    leftArm = { ...leftArm, armpit: deriveDefaultArmpitPoint(leftArm, chestCenter, rightArm.shoulder) };
  }
  if (!leftArm.upperArmEdge) {
    leftArm = { ...leftArm, upperArmEdge: deriveDefaultUpperArmEdgePoint(leftArm, neck, chestCenter, rightArm.shoulder) };
  }
  if (!rightArm.armpit) {
    rightArm = { ...rightArm, armpit: deriveDefaultArmpitPoint(rightArm, chestCenter, leftArm.shoulder) };
  }
  if (!rightArm.upperArmEdge) {
    rightArm = { ...rightArm, upperArmEdge: deriveDefaultUpperArmEdgePoint(rightArm, neck, chestCenter, leftArm.shoulder) };
  }

  const hasArms = Boolean(raw.hasVisibleArms ?? (leftArm.visible || rightArm.visible));

  const rawCw = raw.customSkinningWeights;
  const customSkinningWeights =
    rawCw && typeof rawCw === 'object'
      ? {
          ...(typeof rawCw.shoulderAnchorFalloff === 'number'
            ? { shoulderAnchorFalloff: clamp(rawCw.shoulderAnchorFalloff, 0.05, 0.6) }
            : {}),
          ...(typeof rawCw.elbowFalloff === 'number'
            ? { elbowFalloff: clamp(rawCw.elbowFalloff, 0.08, 0.7) }
            : {}),
          ...(typeof rawCw.wristFalloff === 'number'
            ? { wristFalloff: clamp(rawCw.wristFalloff, 0.08, 0.7) }
            : {}),
          ...(typeof rawCw.torsoRootBlend === 'number'
            ? { torsoRootBlend: clamp(rawCw.torsoRootBlend, 0, 1) }
            : {}),
        }
      : undefined;

  return {
    detected: true,
    hasVisibleArms: hasArms,
    source: 'gemini-vision',
    overallConfidence:
      typeof raw.overallConfidence === 'number'
        ? Math.round(clamp(raw.overallConfidence, 0, 1) * 100) / 100
        : Math.round(((leftArm.confidence + rightArm.confidence) * 0.5) * 100) / 100,
    skinningBlendWidth:
      typeof raw.skinningBlendWidth === 'number' && Number.isFinite(raw.skinningBlendWidth)
        ? clamp(raw.skinningBlendWidth, 0.1, 0.5)
        : 0.28,
    ikEnabled: true,
    bindingMode: raw.bindingMode === 'hierarchical-child-of' || raw.bindingMode === 'rig-v2' || raw.bindingMode === 'layered-rigid' ? raw.bindingMode : 'unified-mesh',
    ...(raw.armLayers ? { armLayers: raw.armLayers } : {}),
    childOfSpineWeight:
      typeof raw.childOfSpineWeight === 'number' && Number.isFinite(raw.childOfSpineWeight)
        ? clamp(raw.childOfSpineWeight, 0, 1)
        : 1.0,
    ...(customSkinningWeights && Object.keys(customSkinningWeights).length > 0
      ? { customSkinningWeights }
      : {}),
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
 * Analytical 2-Bone IK Solver with joint-inversion prevention and bone-length preservation.
 */
