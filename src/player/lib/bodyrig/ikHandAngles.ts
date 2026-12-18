// Applying finger joint angles to hand keypoints.
// Split verbatim from ik.ts (behaviour-preserving modularization).
import { FingerJointAnglesDeg, HandJointAnglesDeg, HandKeypoints21, Point2D } from '../../../core/types';
import { roundSub } from './core';
import { matApplyPt, matFromPivotRot, matMulRotAround } from './ikMatrix';

export function applyHandJointAnglesToKeypoints(
  restHk: HandKeypoints21,
  wristLive: Point2D,
  wristRotRad: number,
  angles: HandJointAnglesDeg,
  thumbSideSign: 1 | -1
): HandKeypoints21 {
  const t0 = matFromPivotRot(
    restHk.wrist.x,
    restHk.wrist.y,
    wristLive.x,
    wristLive.y,
    wristRotRad
  );
  const DEG2RAD = Math.PI / 180;

  const evalFinger = (
    mcp: Point2D,
    pip: Point2D,
    dip: Point2D,
    tip: Point2D,
    ang: FingerJointAnglesDeg,
    isThumb: boolean
  ) => {
    const dirSign = isThumb ? -thumbSideSign : thumbSideSign;
    const t1 = matMulRotAround(t0, mcp.x, mcp.y, dirSign * ang.mcp * DEG2RAD);
    const t2 = matMulRotAround(t1, pip.x, pip.y, dirSign * ang.pip * DEG2RAD);
    const t3 = matMulRotAround(t2, dip.x, dip.y, dirSign * ang.dip * DEG2RAD);
    return {
      mcp: matApplyPt(t0, mcp),
      pip: matApplyPt(t1, pip),
      dip: matApplyPt(t2, dip),
      tip: matApplyPt(t3, tip),
    };
  };

  const thumb = evalFinger(restHk.thumbMcp, restHk.thumbPip, restHk.thumbDip, restHk.thumbTip, angles.thumb, true);
  const index = evalFinger(restHk.indexMcp, restHk.indexPip, restHk.indexDip, restHk.indexTip, angles.index, false);
  const middle = evalFinger(restHk.middleMcp, restHk.middlePip, restHk.middleDip, restHk.middleTip, angles.middle, false);
  const ring = evalFinger(restHk.ringMcp, restHk.ringPip, restHk.ringDip, restHk.ringTip, angles.ring, false);
  const pinky = evalFinger(restHk.pinkyMcp, restHk.pinkyPip, restHk.pinkyDip, restHk.pinkyTip, angles.pinky, false);

  return {
    wrist: { x: roundSub(wristLive.x), y: roundSub(wristLive.y) },
    thumbMcp: thumb.mcp,
    thumbPip: thumb.pip,
    thumbDip: thumb.dip,
    thumbTip: thumb.tip,
    indexMcp: index.mcp,
    indexPip: index.pip,
    indexDip: index.dip,
    indexTip: index.tip,
    middleMcp: middle.mcp,
    middlePip: middle.pip,
    middleDip: middle.dip,
    middleTip: middle.tip,
    ringMcp: ring.mcp,
    ringPip: ring.pip,
    ringDip: ring.dip,
    ringTip: ring.tip,
    pinkyMcp: pinky.mcp,
    pinkyPip: pinky.pip,
    pinkyDip: pinky.dip,
    pinkyTip: pinky.tip,
  };
}

/**
 * Generates an anatomically constrained 21-keypoint hand hierarchy (Wrist -> MCP -> PIP -> DIP -> Tip)
 * aligned along the forearm bone vector and modulated by per-finger forward kinematics, curl & spread.
 * Invariant segment lengths and continuous joint chaining prevent fractured, zigzagging, or severed fingers.
 */
