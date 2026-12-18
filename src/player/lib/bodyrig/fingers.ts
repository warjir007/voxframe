// Split from bodyRigEngine.ts (behaviour-preserving modularization): fingers responsibility.
import { FINGER_GROUP_ORDER, clamp } from './core';
import { R } from './state';
import { ArmSkeletonState, FingerCurls, FingerGroup, FingerJointAnglesDeg, HandJointAnglesDeg, HandKeypoints21, HandPoseClass, Point2D } from '../../../core/types';

export function getDefaultEnabledFingersForCount(count: number): Record<FingerGroup, boolean> {
  const c = Math.max(0, Math.min(5, Math.round(count)));
  switch (c) {
    case 0:
      return { thumb: false, index: false, middle: false, ring: false, pinky: false };
    case 1:
      return { thumb: false, index: true, middle: false, ring: false, pinky: false };
    case 2:
      return { thumb: true, index: true, middle: false, ring: false, pinky: false };
    case 3:
      return { thumb: true, index: true, middle: true, ring: false, pinky: false };
    case 4:
      return { thumb: true, index: true, middle: true, ring: true, pinky: false };
    default:
      return { thumb: true, index: true, middle: true, ring: true, pinky: true };
  }
}

export function getEnabledFingersMap(
  arm?: Pick<ArmSkeletonState, 'enabledFingers' | 'fingerCount'>
): Record<FingerGroup, boolean> {
  if (arm?.enabledFingers && typeof arm.enabledFingers === 'object') {
    const fallback =
      typeof arm.fingerCount === 'number'
        ? getDefaultEnabledFingersForCount(arm.fingerCount)
        : getDefaultEnabledFingersForCount(5);
    return {
      thumb:
        typeof arm.enabledFingers.thumb === 'boolean'
          ? arm.enabledFingers.thumb
          : fallback.thumb,
      index:
        typeof arm.enabledFingers.index === 'boolean'
          ? arm.enabledFingers.index
          : fallback.index,
      middle:
        typeof arm.enabledFingers.middle === 'boolean'
          ? arm.enabledFingers.middle
          : fallback.middle,
      ring:
        typeof arm.enabledFingers.ring === 'boolean'
          ? arm.enabledFingers.ring
          : fallback.ring,
      pinky:
        typeof arm.enabledFingers.pinky === 'boolean'
          ? arm.enabledFingers.pinky
          : fallback.pinky,
    };
  }
  if (typeof arm?.fingerCount === 'number' && Number.isFinite(arm.fingerCount)) {
    return getDefaultEnabledFingersForCount(arm.fingerCount);
  }
  return { thumb: true, index: true, middle: true, ring: true, pinky: true };
}

export function getEnabledFingerIndices(
  arm?: Pick<ArmSkeletonState, 'enabledFingers' | 'fingerCount'>
): Array<0 | 1 | 2 | 3 | 4> {
  const map = getEnabledFingersMap(arm);
  const res: Array<0 | 1 | 2 | 3 | 4> = [];
  FINGER_GROUP_ORDER.forEach((fg, idx) => {
    if (map[fg]) res.push(idx as 0 | 1 | 2 | 3 | 4);
  });
  return res;
}

/**
 * Returns canonical finger curl profiles (0 = extended, 1 = curled) for each hand pose class.
 */
export function getFingerCurlsForPose(
  poseClass: HandPoseClass,
  countDigit = 2
): FingerCurls {
  switch (poseClass) {
    case 'fist':
      return { thumb: 0.85, index: 0.96, middle: 0.96, ring: 0.96, pinky: 0.96 };
    case 'pointing':
      return { thumb: 0.72, index: 0.04, middle: 0.92, ring: 0.94, pinky: 0.95 };
    case 'counting': {
      const d = Math.max(1, Math.min(4, Math.round(countDigit)));
      return {
        thumb: d >= 4 ? 0.1 : 0.78,
        index: 0.04,
        middle: d >= 2 ? 0.05 : 0.9,
        ring: d >= 3 ? 0.06 : 0.92,
        pinky: d >= 4 ? 0.08 : 0.94,
      };
    }
    case 'victory':
      return { thumb: 0.78, index: 0.05, middle: 0.06, ring: 0.94, pinky: 0.95 };
    case 'thumbs-up':
      return { thumb: 0.02, index: 0.92, middle: 0.94, ring: 0.95, pinky: 0.96 };
    case 'ok':
      return { thumb: 0.48, index: 0.52, middle: 0.08, ring: 0.06, pinky: 0.05 };
    case 'rock':
      return { thumb: 0.35, index: 0.06, middle: 0.92, ring: 0.94, pinky: 0.08 };
    case 'gun':
      return { thumb: 0.08, index: 0.05, middle: 0.92, ring: 0.94, pinky: 0.95 };
    case 'spread':
      return { thumb: 0.02, index: 0.02, middle: 0.02, ring: 0.02, pinky: 0.02 };
    case 'pinch':
      return { thumb: 0.55, index: 0.62, middle: 0.35, ring: 0.42, pinky: 0.48 };
    case 'chin-touch':
      return { thumb: 0.25, index: 0.28, middle: 0.48, ring: 0.64, pinky: 0.72 };
    case 'palm-up':
      return { thumb: 0.08, index: 0.12, middle: 0.14, ring: 0.18, pinky: 0.22 };
    case 'waving':
      return { thumb: 0.1, index: 0.06, middle: 0.06, ring: 0.08, pinky: 0.1 };
    case 'open-palm':
      return { thumb: 0.06, index: 0.08, middle: 0.08, ring: 0.1, pinky: 0.14 };
    case 'neutral':
    default:
      return { thumb: 0.22, index: 0.26, middle: 0.28, ring: 0.32, pinky: 0.36 };
  }
}

/**
 * Returns canonical 2D planar joint rotation angles (degrees) for each finger's MCP -> PIP -> DIP chain.
 * Positive angles bend four fingers toward the thumb side and bend the thumb toward the palm center.
 */
export function getFingerJointAnglesForPose(
  poseClass: HandPoseClass,
  countDigit = 2
): HandJointAnglesDeg {
  const z = (): FingerJointAnglesDeg => ({ mcp: 0, pip: 0, dip: 0 });
  switch (poseClass) {
    case 'fist':
      return {
        thumb: { mcp: 26, pip: 38, dip: 26 },
        index: { mcp: 24, pip: 48, dip: 38 },
        middle: { mcp: 28, pip: 52, dip: 42 },
        ring: { mcp: 32, pip: 54, dip: 44 },
        pinky: { mcp: 36, pip: 56, dip: 46 },
      };
    case 'ok':
      return {
        thumb: { mcp: 22, pip: 36, dip: 24 },
        index: { mcp: 26, pip: 46, dip: 36 },
        middle: { mcp: -6, pip: -4, dip: 0 },
        ring: { mcp: -12, pip: -6, dip: -2 },
        pinky: { mcp: -18, pip: -8, dip: -4 },
      };
    case 'victory':
      return {
        thumb: { mcp: 24, pip: 34, dip: 22 },
        index: { mcp: 12, pip: 4, dip: 0 },
        middle: { mcp: -12, pip: -4, dip: 0 },
        ring: { mcp: 30, pip: 50, dip: 40 },
        pinky: { mcp: 34, pip: 52, dip: 42 },
      };
    case 'thumbs-up':
      return {
        thumb: { mcp: -16, pip: -8, dip: -4 },
        index: { mcp: 28, pip: 50, dip: 40 },
        middle: { mcp: 30, pip: 52, dip: 42 },
        ring: { mcp: 34, pip: 54, dip: 44 },
        pinky: { mcp: 38, pip: 56, dip: 46 },
      };
    case 'pointing':
      return {
        thumb: { mcp: 22, pip: 30, dip: 20 },
        index: z(),
        middle: { mcp: 28, pip: 50, dip: 40 },
        ring: { mcp: 32, pip: 52, dip: 42 },
        pinky: { mcp: 36, pip: 54, dip: 44 },
      };
    case 'counting': {
      const d = Math.max(1, Math.min(4, Math.round(countDigit)));
      return {
        thumb: d >= 4 ? { mcp: -6, pip: -4, dip: 0 } : { mcp: 22, pip: 30, dip: 20 },
        index: { mcp: 4, pip: 0, dip: 0 },
        middle: d >= 2 ? { mcp: -6, pip: 0, dip: 0 } : { mcp: 28, pip: 50, dip: 40 },
        ring: d >= 3 ? { mcp: -10, pip: -4, dip: 0 } : { mcp: 32, pip: 52, dip: 42 },
        pinky: d >= 4 ? { mcp: -16, pip: -6, dip: 0 } : { mcp: 36, pip: 54, dip: 44 },
      };
    }
    case 'rock':
      return {
        thumb: { mcp: 16, pip: 22, dip: 14 },
        index: { mcp: 8, pip: 0, dip: 0 },
        middle: { mcp: 28, pip: 50, dip: 40 },
        ring: { mcp: 32, pip: 52, dip: 42 },
        pinky: { mcp: -14, pip: -4, dip: 0 },
      };
    case 'gun':
      return {
        thumb: { mcp: -12, pip: -6, dip: 0 },
        index: z(),
        middle: { mcp: 28, pip: 50, dip: 40 },
        ring: { mcp: 32, pip: 52, dip: 42 },
        pinky: { mcp: 36, pip: 54, dip: 44 },
      };
    case 'spread':
      return {
        thumb: { mcp: -14, pip: -8, dip: -4 },
        index: { mcp: 12, pip: 4, dip: 0 },
        middle: z(),
        ring: { mcp: -10, pip: -4, dip: 0 },
        pinky: { mcp: -18, pip: -6, dip: -2 },
      };
    case 'pinch':
      return {
        thumb: { mcp: 18, pip: 28, dip: 20 },
        index: { mcp: 20, pip: 34, dip: 28 },
        middle: { mcp: 14, pip: 22, dip: 16 },
        ring: { mcp: 18, pip: 26, dip: 20 },
        pinky: { mcp: 22, pip: 30, dip: 22 },
      };
    case 'chin-touch':
      return {
        thumb: { mcp: 8, pip: 12, dip: 8 },
        index: { mcp: 8, pip: 14, dip: 10 },
        middle: { mcp: 16, pip: 26, dip: 20 },
        ring: { mcp: 22, pip: 34, dip: 26 },
        pinky: { mcp: 26, pip: 38, dip: 30 },
      };
    case 'palm-up':
    case 'waving':
    case 'open-palm':
      return {
        thumb: { mcp: -8, pip: -4, dip: 0 },
        index: { mcp: 6, pip: 0, dip: 0 },
        middle: z(),
        ring: { mcp: -6, pip: 0, dip: 0 },
        pinky: { mcp: -12, pip: -4, dip: 0 },
      };
    case 'neutral':
    default:
      return { thumb: z(), index: z(), middle: z(), ring: z(), pinky: z() };
  }
}

export function curlToFingerJointAngles(curl: number, isThumb: boolean): FingerJointAnglesDeg {
  const k = clamp(curl, 0, 1);
  if (isThumb) {
    return {
      mcp: Math.round(k * 26),
      pip: Math.round(k * 38),
      dip: Math.round(k * 26),
    };
  }
  return {
    mcp: Math.round(k * 32),
    pip: Math.round(k * 54),
    dip: Math.round(k * 42),
  };
}

export function getFingerJointAnglesFromCurls(curls: FingerCurls): HandJointAnglesDeg {
  return {
    thumb: curlToFingerJointAngles(curls.thumb, true),
    index: curlToFingerJointAngles(curls.index, false),
    middle: curlToFingerJointAngles(curls.middle, false),
    ring: curlToFingerJointAngles(curls.ring, false),
    pinky: curlToFingerJointAngles(curls.pinky, false),
  };
}

/**
 * Automatically detects the 2D screen-space thumb-side sign (+1 or -1) from wrist-to-thumb
 * relative to the forward palm axis (wrist -> middleMcp / palmCenter).
 * Ensures four fingers bend toward the thumb side and thumb bends toward the palm center.
 */
export function detectThumbSideSign(
  wrist: Point2D,
  hk: Pick<HandKeypoints21, 'thumbMcp' | 'thumbTip' | 'middleMcp' | 'pinkyMcp'>,
  fallbackIsLeft: boolean,
  palmCenter?: Point2D
): 1 | -1 {
  const fDx = hk.middleMcp.x - wrist.x || (palmCenter ? palmCenter.x - wrist.x : 0);
  const fDy = hk.middleMcp.y - wrist.y || (palmCenter ? palmCenter.y - wrist.y : -1);
  const fLen = Math.hypot(fDx, fDy);
  if (fLen < 2) return fallbackIsLeft ? 1 : -1;
  const ux = fDx / fLen;
  const uy = fDy / fLen;
  // +90 deg CCW in screen coords: pRaw = (-uy, ux)
  const pRawX = -uy;
  const pRawY = ux;

  const tDx = (hk.thumbMcp.x - wrist.x) + (hk.thumbTip.x - wrist.x) * 0.5;
  const tDy = (hk.thumbMcp.y - wrist.y) + (hk.thumbTip.y - wrist.y) * 0.5;
  const dotThumb = tDx * pRawX + tDy * pRawY;
  if (Math.abs(dotThumb) > 1.0) {
    return dotThumb >= 0 ? 1 : -1;
  }

  const pDx = hk.pinkyMcp.x - wrist.x;
  const pDy = hk.pinkyMcp.y - wrist.y;
  const dotPinky = pDx * pRawX + pDy * pRawY;
  if (Math.abs(dotPinky) > 1.0) {
    return dotPinky < 0 ? 1 : -1;
  }
  return fallbackIsLeft ? 1 : -1;
}
