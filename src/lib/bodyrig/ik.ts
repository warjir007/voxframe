// Split from bodyRigEngine.ts (behaviour-preserving modularization): ik responsibility.
import { FINGER_GROUP_ORDER, clamp, dist, hasActiveHandJointAngles, roundSub } from './core';
import { detectThumbSideSign, getDefaultEnabledFingersForCount, getFingerCurlsForPose, getFingerJointAnglesForPose, getFingerJointAnglesFromCurls } from './fingers';
import { Mat2D, SolvedArmPose } from './types';
import { R } from './state';
import { ArmSkeletonState, BodyRigBindingMode, BodyRigState, EvaluatedRigAnimation, ExternalMotionDriveFrame, FaceLandmarks, FingerCurls, FingerGroup, FingerJointAnglesDeg, GestureIntent, GesturePoseState, HandJointAnglesDeg, HandKeypoints21, HandPoseClass, LegSkeletonState, MouthStyle, Point2D, RigAnimationArmKeyframe, RigAnimationClip, SubjectType } from '../../types';
import { resolveFullLandmarks } from '../anchorStorage';

export function matFromPivotRot(
  oldPx: number,
  oldPy: number,
  newPx: number,
  newPy: number,
  angleRad: number
): Mat2D {
  const ca = Math.cos(angleRad);
  const sa = Math.sin(angleRad);
  const tx = newPx - (ca * oldPx - sa * oldPy);
  const ty = newPy - (sa * oldPx + ca * oldPy);
  return [ca, sa, -sa, ca, tx, ty];
}

export function matMulRotAround(
  m: Mat2D,
  jx: number,
  jy: number,
  thetaRad: number
): Mat2D {
  const ct = Math.cos(thetaRad);
  const st = Math.sin(thetaRad);
  // Local matrix L = Translate(jx, jy) * Rotate(theta) * Translate(-jx, -jy)
  // L = [ct, st, -st, ct, ltx, lty]
  const ltx = jx - (ct * jx - st * jy);
  const lty = jy - (st * jx + ct * jy);
  // M * L
  const a0 = m[0], b0 = m[1], c0 = m[2], d0 = m[3], tx0 = m[4], ty0 = m[5];
  return [
    a0 * ct + c0 * st,
    b0 * ct + d0 * st,
    a0 * -st + c0 * ct,
    b0 * -st + d0 * ct,
    a0 * ltx + c0 * lty + tx0,
    b0 * ltx + d0 * lty + ty0,
  ];
}

export function matApplyPt(m: Mat2D, pt: Point2D, roundCoords = true): Point2D {
  const x = m[0] * pt.x + m[2] * pt.y + m[4];
  const y = m[1] * pt.x + m[3] * pt.y + m[5];
  return roundCoords ? { x: roundSub(x), y: roundSub(y) } : { x, y };
}

/**
 * Evaluates the 21-keypoint hand hierarchy using true parent-child 2D transforms:
 * T₀ = Wrist, T₁ = T₀ · R(J_mcp, θ₁), T₂ = T₁ · R(J_pip, θ₂), T₃ = T₂ · R(J_dip, θ₃).
 */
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
export function derivePoseHandKeypoints21(
  wrist: Point2D,
  elbow: Point2D,
  isLeft: boolean,
  poseClass: HandPoseClass = 'open-palm',
  curls?: FingerCurls,
  handRadius = 32,
  palmCenter?: Point2D
): HandKeypoints21 {
  const pDx = palmCenter ? palmCenter.x - wrist.x : 0;
  const pDy = palmCenter ? palmCenter.y - wrist.y : 0;
  const pLen = Math.hypot(pDx, pDy);
  const fDx = pLen >= 4 ? pDx : wrist.x - elbow.x;
  const fDy = pLen >= 4 ? pDy : wrist.y - elbow.y;
  const fLen = Math.max(12, Math.hypot(fDx, fDy));
  const ux = fDx / fLen;
  const uy = fDy / fLen;
  // Perpendicular vector pointing toward thumb side vs pinky side
  const sideSign = isLeft ? 1 : -1;
  const px = -uy * sideSign;
  const py = ux * sideSign;

  const c = curls ?? getFingerCurlsForPose(poseClass);
  const spreadGain =
    poseClass === 'spread' || poseClass === 'open-palm' || poseClass === 'waving' || poseClass === 'palm-up'
      ? 1.25
      : poseClass === 'fist'
        ? 0.55
        : 1.0;

  const palmLen = clamp(handRadius * 1.15, 14, 150);
  const fingerBaseLen = palmLen * 0.95;

  // Forward kinematic bone chain: invariant segment lengths, progressive rotational curling
  const buildChain = (
    lateralFrac: number,
    distalFrac: number,
    splayAngle: number,
    lenScale: number,
    curl: number,
    isThumb = false
  ) => {
    const k = clamp(curl, 0, 1);
    const mcp: Point2D = {
      x: roundSub(wrist.x + ux * palmLen * distalFrac + px * palmLen * lateralFrac),
      y: roundSub(wrist.y + uy * palmLen * distalFrac + py * palmLen * lateralFrac),
    };

    const totalLen = fingerBaseLen * lenScale;
    const l1 = totalLen * (isThumb ? 0.40 : 0.44);
    const l2 = totalLen * (isThumb ? 0.32 : 0.33);
    const l3 = totalLen * (isThumb ? 0.28 : 0.23);

    // Initial direction pointing outward with splay
    const baseDirX = ux * Math.cos(splayAngle) + px * Math.sin(splayAngle);
    const baseDirY = uy * Math.cos(splayAngle) + py * Math.sin(splayAngle);

    // Inward curling vector toward palm midline/wrist
    const inwardRot = isThumb ? k * 1.25 : k * 1.72;
    const curlX = -ux * 0.72 - px * (lateralFrac >= 0 ? 0.38 : -0.38);
    const curlY = -uy * 0.72 - py * (lateralFrac >= 0 ? 0.38 : -0.38);
    const cLen = Math.hypot(curlX, curlY) || 1;
    const nCurlX = curlX / cLen;
    const nCurlY = curlY / cLen;

    // Bone 1: MCP -> PIP (Rotates around MCP)
    const a1 = inwardRot * 0.36;
    const d1x = baseDirX * Math.cos(a1) + nCurlX * Math.sin(a1);
    const d1y = baseDirY * Math.cos(a1) + nCurlY * Math.sin(a1);
    const len1 = Math.hypot(d1x, d1y) || 1;
    const u1x = d1x / len1;
    const u1y = d1y / len1;
    const pip: Point2D = {
      x: roundSub(mcp.x + u1x * l1),
      y: roundSub(mcp.y + u1y * l1),
    };

    // Bone 2: PIP -> DIP (Child of Bone 1, rotates relative to Bone 1)
    const a2 = inwardRot * 0.42;
    const d2x = u1x * Math.cos(a2) + nCurlX * Math.sin(a2);
    const d2y = u1y * Math.cos(a2) + nCurlY * Math.sin(a2);
    const len2 = Math.hypot(d2x, d2y) || 1;
    const u2x = d2x / len2;
    const u2y = d2y / len2;
    const dip: Point2D = {
      x: roundSub(pip.x + u2x * l2),
      y: roundSub(pip.y + u2y * l2),
    };

    // Bone 3: DIP -> Tip (Child of Bone 2, rotates relative to Bone 2)
    const a3 = inwardRot * 0.34;
    const d3x = u2x * Math.cos(a3) + nCurlX * Math.sin(a3);
    const d3y = u2y * Math.cos(a3) + nCurlY * Math.sin(a3);
    const len3 = Math.hypot(d3x, d3y) || 1;
    const u3x = d3x / len3;
    const u3y = d3y / len3;
    const tip: Point2D = {
      x: roundSub(dip.x + u3x * l3),
      y: roundSub(dip.y + u3y * l3),
    };

    return { mcp, pip, dip, tip };
  };

  // 1. OK Gesture: index and thumb tips meet at a shared contact point to form a clean circular "O" loop;
  // middle, ring, and pinky extend upright with natural splay
  if (poseClass === 'ok') {
    const contactPt: Point2D = {
      x: roundSub(wrist.x + ux * palmLen * 0.88 + px * palmLen * 0.36),
      y: roundSub(wrist.y + uy * palmLen * 0.88 + py * palmLen * 0.36),
    };

    const thumbMcp: Point2D = {
      x: roundSub(wrist.x + ux * palmLen * 0.45 + px * palmLen * 0.48),
      y: roundSub(wrist.y + uy * palmLen * 0.45 + py * palmLen * 0.48),
    };
    const thumbPip: Point2D = {
      x: roundSub((thumbMcp.x + contactPt.x) * 0.5 + px * palmLen * 0.16 + ux * palmLen * 0.05),
      y: roundSub((thumbMcp.y + contactPt.y) * 0.5 + py * palmLen * 0.16 + uy * palmLen * 0.05),
    };
    const thumbDip: Point2D = {
      x: roundSub((thumbPip.x + contactPt.x) * 0.5 + px * palmLen * 0.07),
      y: roundSub((thumbPip.y + contactPt.y) * 0.5 + py * palmLen * 0.07),
    };

    const indexMcp: Point2D = {
      x: roundSub(wrist.x + ux * palmLen * 0.92 + px * palmLen * 0.26),
      y: roundSub(wrist.y + uy * palmLen * 0.92 + py * palmLen * 0.26),
    };
    const indexPip: Point2D = {
      x: roundSub((indexMcp.x + contactPt.x) * 0.5 + ux * palmLen * 0.22 + px * palmLen * 0.12),
      y: roundSub((indexMcp.y + contactPt.y) * 0.5 + uy * palmLen * 0.22 + py * palmLen * 0.12),
    };
    const indexDip: Point2D = {
      x: roundSub((indexPip.x + contactPt.x) * 0.5 + ux * palmLen * 0.10 + px * palmLen * 0.04),
      y: roundSub((indexPip.y + contactPt.y) * 0.5 + uy * palmLen * 0.10 + py * palmLen * 0.04),
    };

    const middle = buildChain(0.02, 0.98, 0.02, 1.05, c.middle);
    const ring = buildChain(-0.24 * spreadGain, 0.92, -0.16 * spreadGain, 0.96, c.ring);
    const pinky = buildChain(-0.50 * spreadGain, 0.84, -0.32 * spreadGain, 0.82, c.pinky);

    return {
      wrist: { x: roundSub(wrist.x), y: roundSub(wrist.y) },
      thumbMcp,
      thumbPip,
      thumbDip,
      thumbTip: { ...contactPt },
      indexMcp,
      indexPip,
      indexDip,
      indexTip: { ...contactPt },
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

  // 2. Fist / Handshake: all 4 fingers curl tightly into the palm; thumb wraps smoothly over index/middle PIP
  if (poseClass === 'fist') {
    const index = buildChain(0.24, 0.86, 0.08, 0.88, 0.96);
    const middle = buildChain(0.02, 0.90, 0.0, 0.92, 0.96);
    const ring = buildChain(-0.20, 0.86, -0.08, 0.88, 0.96);
    const pinky = buildChain(-0.42, 0.80, -0.16, 0.78, 0.96);

    const thumbMcp: Point2D = {
      x: roundSub(wrist.x + ux * palmLen * 0.44 + px * palmLen * 0.42),
      y: roundSub(wrist.y + uy * palmLen * 0.44 + py * palmLen * 0.42),
    };
    const thumbPip: Point2D = {
      x: roundSub(thumbMcp.x + ux * palmLen * 0.30 - px * palmLen * 0.08),
      y: roundSub(thumbMcp.y + uy * palmLen * 0.30 - py * palmLen * 0.08),
    };
    const thumbDip: Point2D = {
      x: roundSub(index.pip.x + px * palmLen * 0.04),
      y: roundSub(index.pip.y + py * palmLen * 0.04),
    };
    const thumbTip: Point2D = {
      x: roundSub((index.pip.x + middle.pip.x) * 0.5 - ux * palmLen * 0.06),
      y: roundSub((index.pip.y + middle.pip.y) * 0.5 - uy * palmLen * 0.06),
    };

    return {
      wrist: { x: roundSub(wrist.x), y: roundSub(wrist.y) },
      thumbMcp,
      thumbPip,
      thumbDip,
      thumbTip,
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

  // 3. Victory / Peace: index & middle extend in a sharp "V", ring & pinky curled, thumb folded over ring
  if (poseClass === 'victory') {
    const index = buildChain(0.24, 0.95, 0.22, 1.02, 0.04);
    const middle = buildChain(-0.04, 0.98, -0.16, 1.06, 0.05);
    const ring = buildChain(-0.25, 0.86, -0.12, 0.88, 0.95);
    const pinky = buildChain(-0.46, 0.80, -0.22, 0.78, 0.96);

    const thumbMcp: Point2D = {
      x: roundSub(wrist.x + ux * palmLen * 0.44 + px * palmLen * 0.42),
      y: roundSub(wrist.y + uy * palmLen * 0.44 + py * palmLen * 0.42),
    };
    const thumbPip: Point2D = {
      x: roundSub(thumbMcp.x + ux * palmLen * 0.26 - px * palmLen * 0.12),
      y: roundSub(thumbMcp.y + uy * palmLen * 0.26 - py * palmLen * 0.12),
    };
    const thumbDip: Point2D = {
      x: roundSub(thumbPip.x - px * palmLen * 0.18 + ux * palmLen * 0.04),
      y: roundSub(thumbPip.y - py * palmLen * 0.18 + uy * palmLen * 0.04),
    };
    const thumbTip: Point2D = {
      x: roundSub(ring.mcp.x + ux * palmLen * 0.08),
      y: roundSub(ring.mcp.y + uy * palmLen * 0.08),
    };

    return {
      wrist: { x: roundSub(wrist.x), y: roundSub(wrist.y) },
      thumbMcp,
      thumbPip,
      thumbDip,
      thumbTip,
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

  // 4. Thumbs-up: thumb extended straight outward/upward, four fingers curled in a fist
  if (poseClass === 'thumbs-up') {
    const thumbMcp: Point2D = {
      x: roundSub(wrist.x + ux * palmLen * 0.44 + px * palmLen * 0.46),
      y: roundSub(wrist.y + uy * palmLen * 0.44 + py * palmLen * 0.46),
    };
    const thDirX = px * 0.85 + ux * 0.52;
    const thDirY = py * 0.85 + uy * 0.52;
    const thLen = Math.hypot(thDirX, thDirY) || 1;
    const nThX = thDirX / thLen;
    const nThY = thDirY / thLen;

    const thumbPip: Point2D = {
      x: roundSub(thumbMcp.x + nThX * palmLen * 0.38),
      y: roundSub(thumbMcp.y + nThY * palmLen * 0.38),
    };
    const thumbDip: Point2D = {
      x: roundSub(thumbPip.x + nThX * palmLen * 0.32),
      y: roundSub(thumbPip.y + nThY * palmLen * 0.32),
    };
    const thumbTip: Point2D = {
      x: roundSub(thumbDip.x + nThX * palmLen * 0.28),
      y: roundSub(thumbDip.y + nThY * palmLen * 0.28),
    };

    const index = buildChain(0.24, 0.86, 0.08, 0.88, 0.95);
    const middle = buildChain(0.02, 0.90, 0.0, 0.92, 0.95);
    const ring = buildChain(-0.20, 0.86, -0.08, 0.88, 0.95);
    const pinky = buildChain(-0.42, 0.80, -0.16, 0.78, 0.96);

    return {
      wrist: { x: roundSub(wrist.x), y: roundSub(wrist.y) },
      thumbMcp,
      thumbPip,
      thumbDip,
      thumbTip,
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

  // General anatomical pose using forward kinematics
  const thumb = buildChain(0.52 * spreadGain, 0.44, 0.58 * spreadGain, 0.82, c.thumb, true);
  const index = buildChain(0.28 * spreadGain, 0.94, 0.16 * spreadGain, 0.98, c.index);
  const middle = buildChain(0.02, 0.98, 0.0, 1.06, c.middle);
  const ring = buildChain(-0.25 * spreadGain, 0.93, -0.14 * spreadGain, 0.96, c.ring);
  const pinky = buildChain(-0.52 * spreadGain, 0.85, -0.28 * spreadGain, 0.82, c.pinky);

  return {
    wrist: { x: roundSub(wrist.x), y: roundSub(wrist.y) },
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
 * Computes the default normalized (0..1000) armpit crease anchor inside the shoulder
 * toward the torso midline so the torso protection polygon sits at the armpit rather
 * than the arm center axis.
 */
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
    bindingMode: raw.bindingMode === 'hierarchical-child-of' ? 'hierarchical-child-of' : 'unified-mesh',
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
export function buildCharacterDefaultAnimations(
  subjectType: SubjectType = 'stylized',
  speciesOrLabel = '',
  mouthStyle: MouthStyle = 'anime'
): RigAnimationClip[] {
  const isChibi = mouthStyle === 'chibi' || /chibi|q版|cute|dwarf|cat|dog/i.test(speciesOrLabel);
  const isWarrior = /warrior|soldier|knight|robot|combat|hero/i.test(speciesOrLabel);

  const idleClip: RigAnimationClip = {
    id: 'idle-breathe',
    name: 'Natural Breathing Sway',
    category: 'idle',
    description: 'Gentle rhythmic chest expansion, subtle head micro-sway and relaxed limb settle.',
    durationSec: 3.6,
    loop: true,
    keyframes: [
      {
        t: 0.0,
        spine: { leanX: 0, leanY: 0, tiltDeg: 0, scale: 1.0 },
        head: { yaw: 0, pitch: 0, rollDeg: 0 },
        leftArm: { wristOffset: { x: 0, y: 0 }, shoulderLift: 0, poseClass: 'neutral' },
        rightArm: { wristOffset: { x: 0, y: 0 }, shoulderLift: 0, poseClass: 'neutral' },
        browLift: 0,
      },
      {
        t: 0.5,
        spine: { leanX: 2.2, leanY: -2.8, tiltDeg: 0.8, scale: 1.018 },
        head: { yaw: 0.04, pitch: -0.03, rollDeg: 0.6 },
        leftArm: { wristOffset: { x: -2, y: -4 }, shoulderLift: 1.2, poseClass: 'neutral' },
        rightArm: { wristOffset: { x: 2, y: -4 }, shoulderLift: 1.5, poseClass: 'neutral' },
        browLift: 0.1,
      },
      {
        t: 1.0,
        spine: { leanX: 0, leanY: 0, tiltDeg: 0, scale: 1.0 },
        head: { yaw: 0, pitch: 0, rollDeg: 0 },
        leftArm: { wristOffset: { x: 0, y: 0 }, shoulderLift: 0, poseClass: 'neutral' },
        rightArm: { wristOffset: { x: 0, y: 0 }, shoulderLift: 0, poseClass: 'neutral' },
        browLift: 0,
      },
    ],
  };

  const greetingClip: RigAnimationClip = {
    id: 'warm-greeting',
    name: 'Warm Greeting Wave',
    category: 'greeting',
    description: 'Right hand raises into a warm welcoming wave, gentle head nod and cheerful smile posture.',
    durationSec: 2.8,
    loop: false,
    keyframes: [
      {
        t: 0.0,
        spine: { leanX: 0, leanY: 0, tiltDeg: 0, scale: 1.0 },
        head: { yaw: 0, pitch: 0, rollDeg: 0 },
        rightArm: { wristOffset: { x: 0, y: 0 }, shoulderLift: 0, poseClass: 'neutral', zLayer: 'front-of-torso' },
        browLift: 0,
      },
      {
        t: 0.25,
        spine: { leanX: 2.5, leanY: -1.5, tiltDeg: 1.2, scale: 1.015 },
        head: { yaw: -0.06, pitch: -0.05, rollDeg: 1.5 },
        rightArm: { wristOffset: { x: 30, y: -85 }, shoulderLift: 6, wristWaveDeg: 12, poseClass: 'waving', zLayer: 'front-of-torso' },
        browLift: 0.45,
      },
      {
        t: 0.5,
        spine: { leanX: 2.0, leanY: -2.0, tiltDeg: 1.0, scale: 1.018 },
        head: { yaw: -0.04, pitch: 0.04, rollDeg: -1.0 },
        rightArm: { wristOffset: { x: 40, y: -105 }, shoulderLift: 7.5, wristWaveDeg: -14, poseClass: 'waving', zLayer: 'front-of-torso' },
        browLift: 0.5,
      },
      {
        t: 0.75,
        spine: { leanX: 1.5, leanY: -1.0, tiltDeg: 0.5, scale: 1.012 },
        head: { yaw: -0.02, pitch: -0.02, rollDeg: 0.8 },
        rightArm: { wristOffset: { x: 32, y: -80 }, shoulderLift: 5, wristWaveDeg: 10, poseClass: 'open-palm', zLayer: 'front-of-torso' },
        browLift: 0.35,
      },
      {
        t: 1.0,
        spine: { leanX: 0, leanY: 0, tiltDeg: 0, scale: 1.0 },
        head: { yaw: 0, pitch: 0, rollDeg: 0 },
        rightArm: { wristOffset: { x: 0, y: 0 }, shoulderLift: 0, wristWaveDeg: 0, poseClass: 'neutral', zLayer: 'front-of-torso' },
        browLift: 0,
      },
    ],
  };

  const thinkingClip: RigAnimationClip = {
    id: 'thinking-pose',
    name: 'Thoughtful Chin-Touch',
    category: 'action',
    description: 'Inward arm movement touching the chin with a curious head tilt and contemplative gaze.',
    durationSec: 3.4,
    loop: false,
    keyframes: [
      {
        t: 0.0,
        spine: { leanX: 0, leanY: 0, tiltDeg: 0, scale: 1.0 },
        head: { yaw: 0, pitch: 0, rollDeg: 0 },
        rightArm: { wristOffset: { x: 0, y: 0 }, shoulderLift: 0, poseClass: 'neutral' },
        browLift: 0,
      },
      {
        t: 0.3,
        spine: { leanX: 4.5, leanY: -1.2, tiltDeg: -2.2, scale: 1.01 },
        head: { yaw: 0.12, pitch: -0.08, rollDeg: -3.5 },
        rightArm: { wristOffset: { x: -48, y: -115 }, shoulderLift: 5.5, poseClass: 'chin-touch', zLayer: 'front-of-torso' },
        browLift: 0.32,
      },
      {
        t: 0.7,
        spine: { leanX: 5.0, leanY: -1.0, tiltDeg: -2.0, scale: 1.01 },
        head: { yaw: 0.14, pitch: -0.06, rollDeg: -3.0 },
        rightArm: { wristOffset: { x: -50, y: -118 }, shoulderLift: 5.5, poseClass: 'chin-touch', zLayer: 'front-of-torso' },
        browLift: 0.28,
      },
      {
        t: 1.0,
        spine: { leanX: 0, leanY: 0, tiltDeg: 0, scale: 1.0 },
        head: { yaw: 0, pitch: 0, rollDeg: 0 },
        rightArm: { wristOffset: { x: 0, y: 0 }, shoulderLift: 0, poseClass: 'neutral' },
        browLift: 0,
      },
    ],
  };

  const cheerClip: RigAnimationClip = {
    id: 'cheer-praise',
    name: 'Joyful Cheer & Dual Palms',
    category: 'emotion',
    description: 'Enthusiastic dual arm lift with open palms, chest expansion, and expressive brow lift.',
    durationSec: 2.6,
    loop: false,
    keyframes: [
      {
        t: 0.0,
        spine: { leanX: 0, leanY: 0, tiltDeg: 0, scale: 1.0 },
        head: { yaw: 0, pitch: 0, rollDeg: 0 },
        leftArm: { wristOffset: { x: 0, y: 0 }, shoulderLift: 0, poseClass: 'neutral' },
        rightArm: { wristOffset: { x: 0, y: 0 }, shoulderLift: 0, poseClass: 'neutral' },
        browLift: 0,
      },
      {
        t: 0.35,
        spine: { leanX: 0, leanY: -3.8, tiltDeg: 0, scale: 1.035 },
        head: { yaw: 0, pitch: 0.12, rollDeg: 0 },
        leftArm: { wristOffset: { x: -36, y: -78 }, shoulderLift: 6.5, poseClass: 'open-palm', zLayer: 'front-of-torso' },
        rightArm: { wristOffset: { x: 36, y: -78 }, shoulderLift: 6.5, poseClass: 'open-palm', zLayer: 'front-of-torso' },
        browLift: 0.75,
      },
      {
        t: 0.7,
        spine: { leanX: 0, leanY: -2.0, tiltDeg: 0, scale: 1.025 },
        head: { yaw: 0, pitch: 0.06, rollDeg: 0 },
        leftArm: { wristOffset: { x: -30, y: -64 }, shoulderLift: 5.0, poseClass: 'open-palm', zLayer: 'front-of-torso' },
        rightArm: { wristOffset: { x: 30, y: -64 }, shoulderLift: 5.0, poseClass: 'open-palm', zLayer: 'front-of-torso' },
        browLift: 0.6,
      },
      {
        t: 1.0,
        spine: { leanX: 0, leanY: 0, tiltDeg: 0, scale: 1.0 },
        head: { yaw: 0, pitch: 0, rollDeg: 0 },
        leftArm: { wristOffset: { x: 0, y: 0 }, shoulderLift: 0, poseClass: 'neutral' },
        rightArm: { wristOffset: { x: 0, y: 0 }, shoulderLift: 0, poseClass: 'neutral' },
        browLift: 0,
      },
    ],
  };

  const bowClip: RigAnimationClip = {
    id: 'respectful-bow',
    name: 'Respectful Bow & Gratitude',
    category: 'greeting',
    description: 'Polite posture lean forward with palms gathered inward and a dignified head nod.',
    durationSec: 2.8,
    loop: false,
    keyframes: [
      {
        t: 0.0,
        spine: { leanX: 0, leanY: 0, tiltDeg: 0, scale: 1.0 },
        head: { yaw: 0, pitch: 0, rollDeg: 0 },
        leftArm: { wristOffset: { x: 0, y: 0 }, shoulderLift: 0, poseClass: 'neutral' },
        rightArm: { wristOffset: { x: 0, y: 0 }, shoulderLift: 0, poseClass: 'neutral' },
        browLift: 0,
      },
      {
        t: 0.45,
        spine: { leanX: 0, leanY: 6.2, tiltDeg: 0, scale: 1.025 },
        head: { yaw: 0, pitch: -0.22, rollDeg: 0 },
        leftArm: { wristOffset: { x: 32, y: -48 }, shoulderLift: 2.5, poseClass: 'open-palm', zLayer: 'front-of-torso' },
        rightArm: { wristOffset: { x: -32, y: -48 }, shoulderLift: 2.5, poseClass: 'open-palm', zLayer: 'front-of-torso' },
        browLift: 0.25,
      },
      {
        t: 0.75,
        spine: { leanX: 0, leanY: 4.0, tiltDeg: 0, scale: 1.018 },
        head: { yaw: 0, pitch: -0.12, rollDeg: 0 },
        leftArm: { wristOffset: { x: 26, y: -38 }, shoulderLift: 1.8, poseClass: 'open-palm', zLayer: 'front-of-torso' },
        rightArm: { wristOffset: { x: -26, y: -38 }, shoulderLift: 1.8, poseClass: 'open-palm', zLayer: 'front-of-torso' },
        browLift: 0.15,
      },
      {
        t: 1.0,
        spine: { leanX: 0, leanY: 0, tiltDeg: 0, scale: 1.0 },
        head: { yaw: 0, pitch: 0, rollDeg: 0 },
        leftArm: { wristOffset: { x: 0, y: 0 }, shoulderLift: 0, poseClass: 'neutral' },
        rightArm: { wristOffset: { x: 0, y: 0 }, shoulderLift: 0, poseClass: 'neutral' },
        browLift: 0,
      },
    ],
  };

  const chibiBounceClip: RigAnimationClip = {
    id: 'chibi-bounce',
    name: 'Playful Chibi Bounce',
    category: 'dance',
    description: 'Bouncy energetic cadence with alternating shoulder sways, playful head bob, and rhythmic cheer.',
    durationSec: 1.8,
    loop: true,
    keyframes: [
      {
        t: 0.0,
        spine: { leanX: -3.5, leanY: 0, tiltDeg: -2.0, scale: 1.0 },
        head: { yaw: -0.06, pitch: 0, rollDeg: -2.5 },
        leftArm: { wristOffset: { x: -12, y: -24 }, shoulderLift: 4, poseClass: 'open-palm' },
        rightArm: { wristOffset: { x: 8, y: -10 }, shoulderLift: 1, poseClass: 'neutral' },
        browLift: 0.3,
        bodyMotionPulse: 1.3,
      },
      {
        t: 0.25,
        spine: { leanX: 0, leanY: -4.5, tiltDeg: 0, scale: 1.03 },
        head: { yaw: 0, pitch: 0.14, rollDeg: 0 },
        leftArm: { wristOffset: { x: -18, y: -36 }, shoulderLift: 5.5, poseClass: 'open-palm' },
        rightArm: { wristOffset: { x: 18, y: -36 }, shoulderLift: 5.5, poseClass: 'open-palm' },
        browLift: 0.65,
        bodyMotionPulse: 1.5,
      },
      {
        t: 0.5,
        spine: { leanX: 3.5, leanY: 0, tiltDeg: 2.0, scale: 1.0 },
        head: { yaw: 0.06, pitch: 0, rollDeg: 2.5 },
        leftArm: { wristOffset: { x: -8, y: -10 }, shoulderLift: 1, poseClass: 'neutral' },
        rightArm: { wristOffset: { x: 12, y: -24 }, shoulderLift: 4, poseClass: 'open-palm' },
        browLift: 0.3,
        bodyMotionPulse: 1.3,
      },
      {
        t: 0.75,
        spine: { leanX: 0, leanY: -4.5, tiltDeg: 0, scale: 1.03 },
        head: { yaw: 0, pitch: 0.14, rollDeg: 0 },
        leftArm: { wristOffset: { x: -18, y: -36 }, shoulderLift: 5.5, poseClass: 'open-palm' },
        rightArm: { wristOffset: { x: 18, y: -36 }, shoulderLift: 5.5, poseClass: 'open-palm' },
        browLift: 0.65,
        bodyMotionPulse: 1.5,
      },
      {
        t: 1.0,
        spine: { leanX: -3.5, leanY: 0, tiltDeg: -2.0, scale: 1.0 },
        head: { yaw: -0.06, pitch: 0, rollDeg: -2.5 },
        leftArm: { wristOffset: { x: -12, y: -24 }, shoulderLift: 4, poseClass: 'open-palm' },
        rightArm: { wristOffset: { x: 8, y: -10 }, shoulderLift: 1, poseClass: 'neutral' },
        browLift: 0.3,
        bodyMotionPulse: 1.3,
      },
    ],
  };

  if (isChibi) {
    return [idleClip, chibiBounceClip, greetingClip, cheerClip, bowClip];
  }
  if (isWarrior) {
    return [idleClip, cheerClip, greetingClip, thinkingClip, bowClip];
  }
  return [idleClip, greetingClip, thinkingClip, cheerClip, bowClip, chibiBounceClip];
}

/**
 * Remaps full BodyRigState anchors, bone lengths, capsule widths, and 21-keypoint hands
 * from uncropped rectangular photo coordinates into the active 1:1 square crop space.
 */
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
