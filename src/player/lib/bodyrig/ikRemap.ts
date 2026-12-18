// Remapping a body rig from full-image coordinates.
// Split verbatim from ik.ts (behaviour-preserving modularization).
import { ArmSkeletonState, BodyRigState, HandKeypoints21, LegSkeletonState, Point2D } from '../../../core/types';
import { roundSub } from './core';

export function remapBodyRigFromFullImage(
  rig: BodyRigState,
  geom: { naturalWidth: number; naturalHeight: number; crop: { sx: number; sy: number; sw: number; sh: number } }
): BodyRigState {
  const remapPt = (p: Point2D): Point2D => {
    const px = (p.x / 1000) * geom.naturalWidth;
    const py = (p.y / 1000) * geom.naturalHeight;
    return {
      x: roundSub(((px - geom.crop.sx) / Math.max(1, geom.crop.sw)) * 1000),
      y: roundSub(((py - geom.crop.sy) / Math.max(1, geom.crop.sh)) * 1000),
    };
  };

  const scaleFactor = geom.naturalWidth / Math.max(1, geom.crop.sw);

  const remapArm = (arm: ArmSkeletonState): ArmSkeletonState => {
    const s = remapPt(arm.shoulder);
    const armpit = arm.armpit ? remapPt(arm.armpit) : undefined;
    const upperArmEdge = arm.upperArmEdge ? remapPt(arm.upperArmEdge) : undefined;
    const e = remapPt(arm.elbow);
    const w = remapPt(arm.wrist);
    const palm = arm.palmCenter ? remapPt(arm.palmCenter) : undefined;

    let hk: HandKeypoints21 | undefined;
    if (arm.handKeypoints) {
      const srcHk = arm.handKeypoints;
      hk = {
        wrist: remapPt(srcHk.wrist),
        thumbMcp: remapPt(srcHk.thumbMcp),
        thumbPip: remapPt(srcHk.thumbPip),
        thumbDip: remapPt(srcHk.thumbDip),
        thumbTip: remapPt(srcHk.thumbTip),
        indexMcp: remapPt(srcHk.indexMcp),
        indexPip: remapPt(srcHk.indexPip),
        indexDip: remapPt(srcHk.indexDip),
        indexTip: remapPt(srcHk.indexTip),
        middleMcp: remapPt(srcHk.middleMcp),
        middlePip: remapPt(srcHk.middlePip),
        middleDip: remapPt(srcHk.middleDip),
        middleTip: remapPt(srcHk.middleTip),
        ringMcp: remapPt(srcHk.ringMcp),
        ringPip: remapPt(srcHk.ringPip),
        ringDip: remapPt(srcHk.ringDip),
        ringTip: remapPt(srcHk.ringTip),
        pinkyMcp: remapPt(srcHk.pinkyMcp),
        pinkyPip: remapPt(srcHk.pinkyPip),
        pinkyDip: remapPt(srcHk.pinkyDip),
        pinkyTip: remapPt(srcHk.pinkyTip),
      };
    }

    return {
      ...arm,
      shoulder: s,
      ...(armpit ? { armpit } : {}),
      ...(upperArmEdge ? { upperArmEdge } : {}),
      elbow: e,
      wrist: w,
      palmCenter: palm,
      upperArmWidth: typeof arm.upperArmWidth === 'number' ? Math.round(arm.upperArmWidth * scaleFactor) : arm.upperArmWidth,
      forearmWidth: typeof arm.forearmWidth === 'number' ? Math.round(arm.forearmWidth * scaleFactor) : arm.forearmWidth,
      handRadius: typeof arm.handRadius === 'number' ? Math.round(arm.handRadius * scaleFactor) : arm.handRadius,
      handKeypoints: hk,
    };
  };

  const remapLeg = (leg: LegSkeletonState | undefined): LegSkeletonState | undefined => {
    if (!leg) return undefined;
    return {
      ...leg,
      hip: remapPt(leg.hip),
      knee: remapPt(leg.knee),
      ankle: remapPt(leg.ankle),
      footCenter: leg.footCenter ? remapPt(leg.footCenter) : undefined,
      thighWidth: typeof leg.thighWidth === 'number' ? Math.round(leg.thighWidth * scaleFactor) : leg.thighWidth,
      shinWidth: typeof leg.shinWidth === 'number' ? Math.round(leg.shinWidth * scaleFactor) : leg.shinWidth,
      footRadius: typeof leg.footRadius === 'number' ? Math.round(leg.footRadius * scaleFactor) : leg.footRadius,
    };
  };

  let nextIkTargets = rig.ikTargets;
  if (rig.ikTargets) {
    nextIkTargets = {
      ...(rig.ikTargets.leftWrist ? { leftWrist: remapPt(rig.ikTargets.leftWrist) } : {}),
      ...(rig.ikTargets.rightWrist ? { rightWrist: remapPt(rig.ikTargets.rightWrist) } : {}),
    };
  }

  return {
    ...rig,
    anchors: {
      neck: remapPt(rig.anchors.neck),
      chestCenter: remapPt(rig.anchors.chestCenter),
      pelvis: remapPt(rig.anchors.pelvis),
      leftArm: remapArm(rig.anchors.leftArm),
      rightArm: remapArm(rig.anchors.rightArm),
      ...(rig.anchors.leftLeg ? { leftLeg: remapLeg(rig.anchors.leftLeg) } : {}),
      ...(rig.anchors.rightLeg ? { rightLeg: remapLeg(rig.anchors.rightLeg) } : {}),
    },
    ikTargets: nextIkTargets,
  };
}
