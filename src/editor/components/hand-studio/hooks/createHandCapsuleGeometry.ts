/**
 * Capsule-envelope geometry and hit radii for the open studio.
 * Plain factory (not a hook): the original component computed these after
 * its `if (!isOpen) return null;` guard, and that ordering is preserved.
 */
import type { Point2D } from '../../../../core/types';
import { clampRange } from '../helpers';
import type { HandStudioViewModel } from '../types';

export function createHandCapsuleGeometry(input: Pick<
    HandStudioViewModel,
    'bodyRig' |
    'selectedPoint' |
    'zoom' |
    'squareSizePx' |
    'handVisKey' |
    'arm' |
    'isLeft' |
    'handKeypoints' |
    'palmCenter' |
    'handRadius' |
    'enabledFingerMeta' |
    'getPointValue'
  >) {
  const {
    bodyRig,
    selectedPoint,
    zoom,
    squareSizePx,
    handVisKey,
    arm,
    isLeft,
    handKeypoints,
    palmCenter,
    handRadius,
    enabledFingerMeta,
    getPointValue,
  } = input;
  const isHandVisible = bodyRig.partVisibility[handVisKey] && arm.visible;

  // Exact hand capsule envelope preview (matching bodyRigEngine.ts buildSingleArmCache)
  const wpDx = palmCenter.x - arm.wrist.x;
  const wpDy = palmCenter.y - arm.wrist.y;
  const wpLen = Math.hypot(wpDx, wpDy);
  const axisRefDx = wpLen >= 4 ? wpDx : arm.wrist.x - arm.elbow.x;
  const axisRefDy = wpLen >= 4 ? wpDy : arm.wrist.y - arm.elbow.y;
  const axisRefLen = Math.max(1, Math.hypot(axisRefDx, axisRefDy));
  const axisUx = axisRefDx / axisRefLen;
  const axisUy = axisRefDy / axisRefLen;
  let tipSpan =
    wpLen >= 4
      ? Math.max(wpLen * 1.38, Math.min(handRadius * 1.25, wpLen + handRadius * 0.48))
      : handRadius * 1.25;
  const tipPts = enabledFingerMeta.map((f) => handKeypoints[f.keys[3]]);
  let maxHkSpan = 0;
  for (const tp of tipPts) {
    const proj = (tp.x - arm.wrist.x) * axisUx + (tp.y - arm.wrist.y) * axisUy;
    if (proj > maxHkSpan) maxHkSpan = proj;
  }
  if (maxHkSpan > 4) {
    tipSpan = clampRange(maxHkSpan, Math.max(wpLen * 1.15, handRadius * 0.85), Math.max(handRadius * 1.65, maxHkSpan));
  }
  const tipPx: Point2D = {
    x: arm.wrist.x + axisUx * tipSpan,
    y: arm.wrist.y + axisUy * tipSpan,
  };
  const handAxisAngleDeg = (Math.atan2(axisUy, axisUx) * 180) / Math.PI;
  const capsuleCenter: Point2D = {
    x: (arm.wrist.x + tipPx.x) * 0.5,
    y: (arm.wrist.y + tipPx.y) * 0.5,
  };
  const capsuleHalfLen = tipSpan * 0.5 + handRadius * 0.52;

  const invScale = 1 / Math.max(1, Math.pow(zoom, 0.72));
  // >=44px-equivalent invisible hit radius (stage units) for hand points.
  const handHitR = (baseUnits: number) =>
    Math.max(
      baseUnits * invScale,
      Math.min(56, 22000 / Math.max(220, squareSizePx * Math.max(zoom, 0.5)), baseUnits * 2.6)
    );
  const selectedCoord = getPointValue(selectedPoint);
  const handThemeColor = isLeft ? '#22d3ee' : '#fb923c';
  return { isHandVisible, axisUx, axisUy, handAxisAngleDeg, capsuleCenter, capsuleHalfLen, invScale, handHitR, selectedCoord, handThemeColor };
}
