/** Pure hand-geometry helpers (clamping, palm/keypoint resolution). */
import { derivePoseHandKeypoints21 } from '../../../player/api/bodyRigEngine';
import type { ArmSkeletonState, FingerGroup, HandKeypoints21, Point2D } from '../../../core/types';
import { FINGER_META } from './constants';
import type { HandPointId } from './types';

export function clampCoord(v: number): number {
  return Math.max(0, Math.min(1000, Math.round(v)));
}

export function clampRange(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

export function resolvePalmCenter(arm: ArmSkeletonState): Point2D {
  if (arm.palmCenter) return arm.palmCenter;
  const fDx = arm.wrist.x - arm.elbow.x;
  const fDy = arm.wrist.y - arm.elbow.y;
  const fLen = Math.max(12, Math.hypot(fDx, fDy));
  const handR = arm.handRadius ?? 30;
  return {
    x: clampCoord(arm.wrist.x + (fDx / fLen) * handR * 0.72),
    y: clampCoord(arm.wrist.y + (fDy / fLen) * handR * 0.72),
  };
}

export function resolveArmHandKeypoints(arm: ArmSkeletonState, isLeft: boolean): HandKeypoints21 {
  if (arm.handKeypoints) {
    return {
      ...arm.handKeypoints,
      wrist: { ...arm.wrist },
    };
  }
  const palm = resolvePalmCenter(arm);
  return derivePoseHandKeypoints21(
    arm.wrist,
    arm.elbow,
    isLeft,
    arm.poseClass,
    arm.fingerCurls,
    arm.handRadius ?? 30,
    palm
  );
}

export function getAllKeypointIds(
  fingerFilter: 'all' | FingerGroup,
  enabledMap?: Record<FingerGroup, boolean>
): HandPointId[] {
  if (fingerFilter === 'all') {
    const activeMetas = enabledMap ? FINGER_META.filter((f) => enabledMap[f.id]) : FINGER_META;
    return ['wrist', 'palmCenter', ...activeMetas.flatMap((f) => f.keys)];
  }
  const meta = FINGER_META.find((f) => f.id === fingerFilter);
  return meta ? [...meta.keys] : ['wrist', 'palmCenter'];
}
