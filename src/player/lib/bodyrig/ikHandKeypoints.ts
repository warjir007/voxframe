// Deriving 21-point hand keypoints for a pose.
// Split verbatim from ik.ts (behaviour-preserving modularization).
import { FingerCurls, HandKeypoints21, HandPoseClass, Point2D } from '../../../core/types';
import { clamp, roundSub } from './core';
import { getFingerCurlsForPose } from './fingers';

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
