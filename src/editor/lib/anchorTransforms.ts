import {
  clampEyeIrisScale,
  clampEyeNormalizedRadius,
  cloneLandmarks,
  DEFAULT_EYE_RADIUS_NORM,
  getEyeIrisScale,
  getEyeNormalizedRadius,
  resolveFullLandmarks,
} from '../../core/anchorStorage';
import { EYE_GEOMETRY_RATIOS } from '../../player/api/ocularExpression';
import type { FaceLandmarks, Point2D } from '../../core/types';

export type AnchorOrganTab = 'mouth' | 'eyes' | 'eyebrows' | 'face' | 'hair' | 'chin' | 'glasses' | 'body' | 'all';

export type LandmarkKey = Exclude<
  keyof Required<FaceLandmarks>,
  | 'sideViews'
  | 'leftEyeRadius'
  | 'rightEyeRadius'
  | 'leftIrisScale'
  | 'rightIrisScale'
  | 'leftEyeConfig'
  | 'rightEyeConfig'
  | 'syncBothEyes'
  | 'eyeMotionConfig'
  | 'eyebrowConfig'
  | 'glassesConfig'
  | 'mouthPerspective'
  | 'upperLipExtra'
  | 'lowerLipExtra'
  | 'upperInnerLipExtra'
  | 'lowerInnerLipExtra'
  | 'leftUpperLidExtra'
  | 'leftLowerLidExtra'
  | 'rightUpperLidExtra'
  | 'rightLowerLidExtra'
  | 'leftHiddenLidExtra'
  | 'rightHiddenLidExtra'
  | 'leftBrowExtra'
  | 'rightBrowExtra'
  | 'leftEyeContourActive'
  | 'rightEyeContourActive'
  | 'leftIrisContourActive'
  | 'rightIrisContourActive'
  | 'eyeIrisMaskDataUrl'
  | 'eyeIrisMaskEnabled'
  | 'hairExtra'
  | 'hairContourActive'
  | 'hairSwayIntensity'
  | 'hairRegionMaskDataUrl'
  | 'hairRegionMaskEnabled'
  | 'hairWindConfig'
  | 'neckRegionMaskDataUrl'
  | 'neckRegionMaskEnabled'
  | 'armRegionMaskDataUrl'
  | 'armRegionMaskEnabled'
  | 'depthMapDataUrl'
  | 'depthMapEnabled'
  | 'depthMapStrength'
  | 'faceExtra'
  | 'faceContourActive'
  | 'faceFeatherScale'
  | 'faceRigidMargin'
  | 'throatConfig'
  | 'nasolabialLeft'
  | 'nasolabialRight'
  | 'nasolabialConfig'
  | 'headSphere'
>;

export type EyeGroupTarget = 'both' | 'left' | 'right';

const MOUTH_GROUP_KEYS: LandmarkKey[] = [
  'mouthLeft',
  'mouthRight',
  'innerCornerLeft',
  'innerCornerRight',
  'upperLip',
  'lowerLip',
  'upperLipLeft',
  'upperLipRight',
  'lowerLipLeft',
  'lowerLipRight',
  'upperInnerLip',
  'lowerInnerLip',
  'mouthOpenCenter',
];

const LEFT_EYE_KEYS: LandmarkKey[] = [
  'leftEye',
  'leftEyeInner',
  'leftEyeOuter',
  'leftEyeTop',
  'leftEyeBottom',
  'leftUpperLidQ1',
  'leftUpperLidQ2',
  'leftLowerLidQ1',
  'leftLowerLidQ2',
  'leftHiddenLid',
  'leftHiddenLidInner',
  'leftHiddenLidOuter',
  'leftIrisTop',
  'leftIrisBottom',
  'leftIrisLeft',
  'leftIrisRight',
];
const LEFT_BROW_KEYS: LandmarkKey[] = [
  'leftBrow',
  'leftBrowInner',
  'leftBrowPeak',
  'leftBrowTail',
];
const RIGHT_EYE_KEYS: LandmarkKey[] = [
  'rightEye',
  'rightEyeInner',
  'rightEyeOuter',
  'rightEyeTop',
  'rightEyeBottom',
  'rightUpperLidQ1',
  'rightUpperLidQ2',
  'rightLowerLidQ1',
  'rightLowerLidQ2',
  'rightHiddenLid',
  'rightHiddenLidInner',
  'rightHiddenLidOuter',
  'rightIrisTop',
  'rightIrisBottom',
  'rightIrisLeft',
  'rightIrisRight',
];
const RIGHT_BROW_KEYS: LandmarkKey[] = [
  'rightBrow',
  'rightBrowInner',
  'rightBrowPeak',
  'rightBrowTail',
];

const CHIN_GROUP_KEYS: LandmarkKey[] = [
  'chinJawLeft',
  'chinLeft',
  'chinBottom',
  'chinRight',
  'chinJawRight',
];

const FACE_PERIMETER_KEYS: LandmarkKey[] = [
  'faceTop',
  'faceTempleLeft',
  'faceTempleRight',
  'faceCheekLeft',
  'faceCheekRight',
  'chinJawLeft',
  'chinLeft',
  'chinBottom',
  'chinRight',
  'chinJawRight',
];

export function translateFaceAnchors(
  snapshot: FaceLandmarks,
  rawDx: number,
  rawDy: number
): FaceLandmarks {
  const full = resolveFullLandmarks(snapshot);
  let minDx = -Infinity;
  let maxDx = Infinity;
  let minDy = -Infinity;
  let maxDy = Infinity;

  const expand = (pt: Point2D) => {
    minDx = Math.max(minDx, 10 - pt.x);
    maxDx = Math.min(maxDx, 990 - pt.x);
    minDy = Math.max(minDy, 10 - pt.y);
    maxDy = Math.min(maxDy, 990 - pt.y);
  };
  for (const key of FACE_PERIMETER_KEYS) {
    const pt = full[key];
    if (pt) expand(pt);
  }
  snapshot.faceExtra?.forEach(expand);

  const dx = Math.round(Math.max(minDx, Math.min(maxDx, rawDx)) * 100) / 100;
  const dy = Math.round(Math.max(minDy, Math.min(maxDy, rawDy)) * 100) / 100;
  const shift = (pt: Point2D): Point2D => ({
    x: Math.round((pt.x + dx) * 100) / 100,
    y: Math.round((pt.y + dy) * 100) / 100,
  });

  const base = cloneLandmarks(snapshot);
  base.faceContourActive = true;
  for (const key of FACE_PERIMETER_KEYS) {
    const pt = full[key];
    if (pt) {
      (base as unknown as Record<string, unknown>)[key] = shift(pt);
    }
  }
  if (snapshot.faceExtra?.length) {
    base.faceExtra = snapshot.faceExtra.map(shift);
  }
  return base;
}

export function scaleFaceAnchors(
  snapshot: FaceLandmarks,
  scaleFactor: number
): FaceLandmarks {
  const full = resolveFullLandmarks(snapshot);
  const cx = (full.leftEye.x + full.rightEye.x + full.chinBottom.x) / 3;
  const cy = (full.faceTop.y + full.chinBottom.y) * 0.5;
  const scalePt = (pt: Point2D): Point2D => ({
    x: Math.max(10, Math.min(990, Math.round((cx + (pt.x - cx) * scaleFactor) * 100) / 100)),
    y: Math.max(10, Math.min(990, Math.round((cy + (pt.y - cy) * scaleFactor) * 100) / 100)),
  });

  const base = cloneLandmarks(snapshot);
  base.faceContourActive = true;
  for (const key of FACE_PERIMETER_KEYS) {
    const pt = full[key];
    if (pt) {
      (base as unknown as Record<string, unknown>)[key] = scalePt(pt);
    }
  }
  if (snapshot.faceExtra?.length) {
    base.faceExtra = snapshot.faceExtra.map(scalePt);
  }
  return base;
}

export function translateMouthAnchors(
  snapshot: FaceLandmarks,
  rawDx: number,
  rawDy: number,
  includeJaw: boolean
): FaceLandmarks {
  const keysToMove: LandmarkKey[] = includeJaw
    ? [...MOUTH_GROUP_KEYS, ...CHIN_GROUP_KEYS]
    : MOUTH_GROUP_KEYS;

  let minDx = -Infinity;
  let maxDx = Infinity;
  let minDy = -Infinity;
  let maxDy = Infinity;

  const expandBounds = (pt: Point2D) => {
    minDx = Math.max(minDx, 10 - pt.x);
    maxDx = Math.min(maxDx, 990 - pt.x);
    minDy = Math.max(minDy, 10 - pt.y);
    maxDy = Math.min(maxDy, 990 - pt.y);
  };

  for (const key of keysToMove) {
    const pt = snapshot[key] as Point2D;
    if (pt) expandBounds(pt);
  }
  snapshot.upperLipExtra?.forEach(expandBounds);
  snapshot.lowerLipExtra?.forEach(expandBounds);
  snapshot.upperInnerLipExtra?.forEach(expandBounds);
  snapshot.lowerInnerLipExtra?.forEach(expandBounds);
  snapshot.nasolabialLeft?.forEach(expandBounds);
  snapshot.nasolabialRight?.forEach(expandBounds);
  if (snapshot.nasolabialAppleLeft) expandBounds(snapshot.nasolabialAppleLeft);
  if (snapshot.nasolabialAppleRight) expandBounds(snapshot.nasolabialAppleRight);

  const dx = Math.round(Math.max(minDx, Math.min(maxDx, rawDx)) * 100) / 100;
  const dy = Math.round(Math.max(minDy, Math.min(maxDy, rawDy)) * 100) / 100;

  const base = cloneLandmarks(snapshot);
  for (const key of keysToMove) {
    const pt = snapshot[key] as Point2D;
    if (pt) {
      (base as unknown as Record<string, unknown>)[key] = { x: pt.x + dx, y: pt.y + dy };
    }
  }
  if (snapshot.upperLipExtra?.length) {
    base.upperLipExtra = snapshot.upperLipExtra.map((pt) => ({ x: pt.x + dx, y: pt.y + dy }));
  }
  if (snapshot.lowerLipExtra?.length) {
    base.lowerLipExtra = snapshot.lowerLipExtra.map((pt) => ({ x: pt.x + dx, y: pt.y + dy }));
  }
  if (snapshot.upperInnerLipExtra?.length) {
    base.upperInnerLipExtra = snapshot.upperInnerLipExtra.map((pt) => ({ x: pt.x + dx, y: pt.y + dy }));
  }
  if (snapshot.lowerInnerLipExtra?.length) {
    base.lowerInnerLipExtra = snapshot.lowerInnerLipExtra.map((pt) => ({ x: pt.x + dx, y: pt.y + dy }));
  }
  if (snapshot.nasolabialLeft?.length) {
    base.nasolabialLeft = snapshot.nasolabialLeft.map((pt) => ({ x: pt.x + dx, y: pt.y + dy }));
  }
  if (snapshot.nasolabialRight?.length) {
    base.nasolabialRight = snapshot.nasolabialRight.map((pt) => ({ x: pt.x + dx, y: pt.y + dy }));
  }
  if (snapshot.nasolabialAppleLeft) {
    base.nasolabialAppleLeft = { x: snapshot.nasolabialAppleLeft.x + dx, y: snapshot.nasolabialAppleLeft.y + dy };
  }
  if (snapshot.nasolabialAppleRight) {
    base.nasolabialAppleRight = { x: snapshot.nasolabialAppleRight.x + dx, y: snapshot.nasolabialAppleRight.y + dy };
  }
  return base;
}

export function translateEyeAnchors(
  snapshot: FaceLandmarks,
  rawDx: number,
  rawDy: number,
  target: EyeGroupTarget,
  includeBrows: boolean
): FaceLandmarks {
  const full = resolveFullLandmarks(snapshot);
  const moveLeft = target === 'both' || target === 'left';
  const moveRight = target === 'both' || target === 'right';

  const keysToMove: LandmarkKey[] = [];
  if (moveLeft) {
    keysToMove.push(...LEFT_EYE_KEYS);
    if (includeBrows) keysToMove.push(...LEFT_BROW_KEYS);
  }
  if (moveRight) {
    keysToMove.push(...RIGHT_EYE_KEYS);
    if (includeBrows) keysToMove.push(...RIGHT_BROW_KEYS);
  }

  let minDx = -Infinity;
  let maxDx = Infinity;
  let minDy = -Infinity;
  let maxDy = Infinity;

  for (const key of keysToMove) {
    const pt = (full as Record<string, unknown>)[key] as Point2D;
    if (pt) {
      minDx = Math.max(minDx, 10 - pt.x);
      maxDx = Math.min(maxDx, 990 - pt.x);
      minDy = Math.max(minDy, 10 - pt.y);
      maxDy = Math.min(maxDy, 990 - pt.y);
    }
  }

  const dx = Math.round(Math.max(minDx, Math.min(maxDx, rawDx)) * 100) / 100;
  const dy = Math.round(Math.max(minDy, Math.min(maxDy, rawDy)) * 100) / 100;

  const shift = (pt: Point2D): Point2D => ({
    x: Math.round((pt.x + dx) * 100) / 100,
    y: Math.round((pt.y + dy) * 100) / 100,
  });
  const base = cloneLandmarks(snapshot);

  for (const key of keysToMove) {
    const hadKey = Boolean(snapshot[key]);
    const isCore =
      key === 'leftEye' ||
      key === 'rightEye' ||
      key === 'leftEyeOuter' ||
      key === 'leftEyeTop' ||
      key === 'rightEyeOuter' ||
      key === 'rightEyeTop' ||
      key === 'leftBrow' ||
      key === 'rightBrow';
    if (hadKey || isCore) {
      const srcPt = (full as Record<string, unknown>)[key] as Point2D;
      if (srcPt) {
        (base as unknown as Record<string, unknown>)[key] = shift(srcPt);
      }
    }
  }
  if (moveLeft) {
    if (snapshot.leftUpperLidExtra?.length) base.leftUpperLidExtra = snapshot.leftUpperLidExtra.map(shift);
    if (snapshot.leftLowerLidExtra?.length) base.leftLowerLidExtra = snapshot.leftLowerLidExtra.map(shift);
    if (snapshot.leftHiddenLidExtra?.length) base.leftHiddenLidExtra = snapshot.leftHiddenLidExtra.map(shift);
    if (includeBrows && snapshot.leftBrowExtra?.length) base.leftBrowExtra = snapshot.leftBrowExtra.map(shift);
  }
  if (moveRight) {
    if (snapshot.rightUpperLidExtra?.length) base.rightUpperLidExtra = snapshot.rightUpperLidExtra.map(shift);
    if (snapshot.rightLowerLidExtra?.length) base.rightLowerLidExtra = snapshot.rightLowerLidExtra.map(shift);
    if (snapshot.rightHiddenLidExtra?.length) base.rightHiddenLidExtra = snapshot.rightHiddenLidExtra.map(shift);
    if (includeBrows && snapshot.rightBrowExtra?.length) base.rightBrowExtra = snapshot.rightBrowExtra.map(shift);
  }
  return base;
}

export function syncEyeCircleSubAnchors(
  next: FaceLandmarks,
  side: 'left' | 'right',
  center: Point2D,
  radiusNorm: number
): void {
  const clampedR = clampEyeNormalizedRadius(radiusNorm);
  const curIrisScale = getEyeIrisScale(next, side);
  const rPx = Math.round(clampedR * 1000 * 100) / 100;
  const irisRPx = Math.min(
    rPx * 0.92,
    Math.round(rPx * EYE_GEOMETRY_RATIOS.irisRatio * curIrisScale * 100) / 100
  );
  const clampC = (v: number) => Math.max(10, Math.min(990, Math.round(v * 100) / 100));

  if (side === 'left') {
    next.leftEye = { x: clampC(center.x), y: clampC(center.y) };
    next.leftEyeRadius = clampedR;
    next.leftEyeOuter = { x: clampC(center.x - rPx), y: clampC(center.y) };
    next.leftEyeInner = { x: clampC(center.x + rPx), y: clampC(center.y) };
    next.leftEyeTop = { x: clampC(center.x), y: clampC(center.y - rPx * 0.72) };
    next.leftEyeBottom = { x: clampC(center.x), y: clampC(center.y + rPx * 0.72) };
    next.leftIrisLeft = { x: clampC(center.x - irisRPx), y: clampC(center.y) };
    next.leftIrisRight = { x: clampC(center.x + irisRPx), y: clampC(center.y) };
    next.leftIrisTop = { x: clampC(center.x), y: clampC(center.y - irisRPx) };
    next.leftIrisBottom = { x: clampC(center.x), y: clampC(center.y + irisRPx) };
    delete next.leftUpperLidQ1;
    delete next.leftUpperLidQ2;
    delete next.leftLowerLidQ1;
    delete next.leftLowerLidQ2;
  } else {
    next.rightEye = { x: clampC(center.x), y: clampC(center.y) };
    next.rightEyeRadius = clampedR;
    next.rightEyeInner = { x: clampC(center.x - rPx), y: clampC(center.y) };
    next.rightEyeOuter = { x: clampC(center.x + rPx), y: clampC(center.y) };
    next.rightEyeTop = { x: clampC(center.x), y: clampC(center.y - rPx * 0.72) };
    next.rightEyeBottom = { x: clampC(center.x), y: clampC(center.y + rPx * 0.72) };
    next.rightIrisLeft = { x: clampC(center.x - irisRPx), y: clampC(center.y) };
    next.rightIrisRight = { x: clampC(center.x + irisRPx), y: clampC(center.y) };
    next.rightIrisTop = { x: clampC(center.x), y: clampC(center.y - irisRPx) };
    next.rightIrisBottom = { x: clampC(center.x), y: clampC(center.y + irisRPx) };
    delete next.rightUpperLidQ1;
    delete next.rightUpperLidQ2;
    delete next.rightLowerLidQ1;
    delete next.rightLowerLidQ2;
  }
}

export function placeEyeAnchor(
  snapshot: FaceLandmarks,
  side: 'left' | 'right',
  pt: Point2D,
  radiusNorm = DEFAULT_EYE_RADIUS_NORM
): FaceLandmarks {
  const next = cloneLandmarks(snapshot);
  syncEyeCircleSubAnchors(next, side, pt, radiusNorm);
  return next;
}

export function scaleEyeAnchors(
  snapshot: FaceLandmarks,
  scaleFactor: number,
  target: EyeGroupTarget
): FaceLandmarks {
  const full = resolveFullLandmarks(snapshot);
  const scaleLeft = target === 'both' || target === 'left';
  const scaleRight = target === 'both' || target === 'right';

  const scalePtAround = (center: Point2D, pt: Point2D, minDist: number, maxDist: number): Point2D => {
    const dx = pt.x - center.x;
    const dy = pt.y - center.y;
    const currentDist = Math.hypot(dx, dy);
    if (currentDist < 0.5) return { ...pt };
    const nextDist = Math.max(minDist, Math.min(maxDist, currentDist * scaleFactor));
    const ratio = nextDist / currentDist;
    return {
      x: Math.max(10, Math.min(990, Math.round((center.x + dx * ratio) * 100) / 100)),
      y: Math.max(10, Math.min(990, Math.round((center.y + dy * ratio) * 100) / 100)),
    };
  };

  const base = cloneLandmarks(snapshot);
  if (scaleLeft) {
    base.leftEyeRadius = clampEyeNormalizedRadius(getEyeNormalizedRadius(snapshot, 'left') * scaleFactor);
    base.leftEyeOuter = scalePtAround(full.leftEye, full.leftEyeOuter, 6, 160);
    base.leftEyeTop = scalePtAround(full.leftEye, full.leftEyeTop, 4, 140);
    if (snapshot.leftEyeInner) base.leftEyeInner = scalePtAround(full.leftEye, full.leftEyeInner, 6, 160);
    if (snapshot.leftEyeBottom) base.leftEyeBottom = scalePtAround(full.leftEye, full.leftEyeBottom, 4, 140);
    if (snapshot.leftUpperLidQ1) base.leftUpperLidQ1 = scalePtAround(full.leftEye, full.leftUpperLidQ1, 4, 160);
    if (snapshot.leftUpperLidQ2) base.leftUpperLidQ2 = scalePtAround(full.leftEye, full.leftUpperLidQ2, 4, 160);
    if (snapshot.leftLowerLidQ1) base.leftLowerLidQ1 = scalePtAround(full.leftEye, full.leftLowerLidQ1, 4, 160);
    if (snapshot.leftLowerLidQ2) base.leftLowerLidQ2 = scalePtAround(full.leftEye, full.leftLowerLidQ2, 4, 160);
    if (snapshot.leftUpperLidExtra?.length) base.leftUpperLidExtra = snapshot.leftUpperLidExtra.map((p) => scalePtAround(full.leftEye, p, 4, 160));
    if (snapshot.leftLowerLidExtra?.length) base.leftLowerLidExtra = snapshot.leftLowerLidExtra.map((p) => scalePtAround(full.leftEye, p, 4, 160));
    if (snapshot.leftHiddenLid) base.leftHiddenLid = scalePtAround(full.leftEye, full.leftHiddenLid, 4, 180);
    if (snapshot.leftHiddenLidInner) base.leftHiddenLidInner = scalePtAround(full.leftEye, full.leftHiddenLidInner, 4, 180);
    if (snapshot.leftHiddenLidOuter) base.leftHiddenLidOuter = scalePtAround(full.leftEye, full.leftHiddenLidOuter, 4, 180);
    if (snapshot.leftHiddenLidExtra?.length) base.leftHiddenLidExtra = snapshot.leftHiddenLidExtra.map((p) => scalePtAround(full.leftEye, p, 4, 180));
    if (snapshot.leftIrisTop) base.leftIrisTop = scalePtAround(full.leftEye, full.leftIrisTop, 3, 90);
    if (snapshot.leftIrisBottom) base.leftIrisBottom = scalePtAround(full.leftEye, full.leftIrisBottom, 3, 90);
    if (snapshot.leftIrisLeft) base.leftIrisLeft = scalePtAround(full.leftEye, full.leftIrisLeft, 3, 90);
    if (snapshot.leftIrisRight) base.leftIrisRight = scalePtAround(full.leftEye, full.leftIrisRight, 3, 90);
  }
  if (scaleRight) {
    base.rightEyeRadius = clampEyeNormalizedRadius(getEyeNormalizedRadius(snapshot, 'right') * scaleFactor);
    base.rightEyeOuter = scalePtAround(full.rightEye, full.rightEyeOuter, 6, 160);
    base.rightEyeTop = scalePtAround(full.rightEye, full.rightEyeTop, 4, 140);
    if (snapshot.rightEyeInner) base.rightEyeInner = scalePtAround(full.rightEye, full.rightEyeInner, 6, 160);
    if (snapshot.rightEyeBottom) base.rightEyeBottom = scalePtAround(full.rightEye, full.rightEyeBottom, 4, 140);
    if (snapshot.rightUpperLidQ1) base.rightUpperLidQ1 = scalePtAround(full.rightEye, full.rightUpperLidQ1, 4, 160);
    if (snapshot.rightUpperLidQ2) base.rightUpperLidQ2 = scalePtAround(full.rightEye, full.rightUpperLidQ2, 4, 160);
    if (snapshot.rightLowerLidQ1) base.rightLowerLidQ1 = scalePtAround(full.rightEye, full.rightLowerLidQ1, 4, 160);
    if (snapshot.rightLowerLidQ2) base.rightLowerLidQ2 = scalePtAround(full.rightEye, full.rightLowerLidQ2, 4, 160);
    if (snapshot.rightUpperLidExtra?.length) base.rightUpperLidExtra = snapshot.rightUpperLidExtra.map((p) => scalePtAround(full.rightEye, p, 4, 160));
    if (snapshot.rightLowerLidExtra?.length) base.rightLowerLidExtra = snapshot.rightLowerLidExtra.map((p) => scalePtAround(full.rightEye, p, 4, 160));
    if (snapshot.rightHiddenLid) base.rightHiddenLid = scalePtAround(full.rightEye, full.rightHiddenLid, 4, 180);
    if (snapshot.rightHiddenLidInner) base.rightHiddenLidInner = scalePtAround(full.rightEye, full.rightHiddenLidInner, 4, 180);
    if (snapshot.rightHiddenLidOuter) base.rightHiddenLidOuter = scalePtAround(full.rightEye, full.rightHiddenLidOuter, 4, 180);
    if (snapshot.rightHiddenLidExtra?.length) base.rightHiddenLidExtra = snapshot.rightHiddenLidExtra.map((p) => scalePtAround(full.rightEye, p, 4, 180));
    if (snapshot.rightIrisTop) base.rightIrisTop = scalePtAround(full.rightEye, full.rightIrisTop, 3, 90);
    if (snapshot.rightIrisBottom) base.rightIrisBottom = scalePtAround(full.rightEye, full.rightIrisBottom, 3, 90);
    if (snapshot.rightIrisLeft) base.rightIrisLeft = scalePtAround(full.rightEye, full.rightIrisLeft, 3, 90);
    if (snapshot.rightIrisRight) base.rightIrisRight = scalePtAround(full.rightEye, full.rightIrisRight, 3, 90);
  }
  return base;
}

export function setIrisScaleAnchors(
  snapshot: FaceLandmarks,
  targetScale: number,
  target: EyeGroupTarget
): FaceLandmarks {
  const nextScale = clampEyeIrisScale(targetScale);
  const base = cloneLandmarks(snapshot);
  const clampC = (v: number) => Math.max(10, Math.min(990, Math.round(v * 100) / 100));

  const applySide = (side: 'left' | 'right') => {
    const center = side === 'left' ? base.leftEye : base.rightEye;
    const rPx = getEyeNormalizedRadius(base, side) * 1000;
    const irisRPx = Math.max(
      1.5,
      Math.min(rPx * 0.92, rPx * EYE_GEOMETRY_RATIOS.irisRatio * nextScale)
    );
    if (side === 'left') {
      base.leftIrisScale = nextScale;
      base.leftIrisLeft = { x: clampC(center.x - irisRPx), y: clampC(center.y) };
      base.leftIrisRight = { x: clampC(center.x + irisRPx), y: clampC(center.y) };
      base.leftIrisTop = { x: clampC(center.x), y: clampC(center.y - irisRPx) };
      base.leftIrisBottom = { x: clampC(center.x), y: clampC(center.y + irisRPx) };
    } else {
      base.rightIrisScale = nextScale;
      base.rightIrisLeft = { x: clampC(center.x - irisRPx), y: clampC(center.y) };
      base.rightIrisRight = { x: clampC(center.x + irisRPx), y: clampC(center.y) };
      base.rightIrisTop = { x: clampC(center.x), y: clampC(center.y - irisRPx) };
      base.rightIrisBottom = { x: clampC(center.x), y: clampC(center.y + irisRPx) };
    }
  };

  if (target === 'both' || target === 'left') applySide('left');
  if (target === 'both' || target === 'right') applySide('right');
  return base;
}

export function scaleIrisAnchors(
  snapshot: FaceLandmarks,
  scaleFactor: number,
  target: EyeGroupTarget
): FaceLandmarks {
  let out = cloneLandmarks(snapshot);
  if (target === 'both' || target === 'left') {
    out = setIrisScaleAnchors(out, getEyeIrisScale(out, 'left') * scaleFactor, 'left');
  }
  if (target === 'both' || target === 'right') {
    out = setIrisScaleAnchors(out, getEyeIrisScale(out, 'right') * scaleFactor, 'right');
  }
  return out;
}

export function normalizeAngleDelta(rad: number): number {
  let a = rad;
  while (a > Math.PI) a -= Math.PI * 2;
  while (a <= -Math.PI) a += Math.PI * 2;
  return a;
}

function rotatePointAround(
  pt: Point2D,
  center: Point2D,
  cosA: number,
  sinA: number
): Point2D {
  const dx = pt.x - center.x;
  const dy = pt.y - center.y;
  return {
    x: Math.max(
      10,
      Math.min(990, Math.round((center.x + dx * cosA - dy * sinA) * 100) / 100)
    ),
    y: Math.max(
      10,
      Math.min(990, Math.round((center.y + dx * sinA + dy * cosA) * 100) / 100)
    ),
  };
}

export function getMouthRotationCenter(snapshot: FaceLandmarks): Point2D {
  return {
    x: (snapshot.mouthLeft.x + snapshot.mouthRight.x) * 0.5,
    y: (snapshot.upperLip.y + snapshot.lowerLip.y) * 0.5,
  };
}

export function rotateMouthAnchors(
  snapshot: FaceLandmarks,
  angleRad: number,
  includeJaw: boolean,
  pivot?: Point2D
): FaceLandmarks {
  if (!Number.isFinite(angleRad) || Math.abs(angleRad) < 1e-6) {
    return cloneLandmarks(snapshot);
  }
  const center = pivot ?? getMouthRotationCenter(snapshot);
  const cosA = Math.cos(angleRad);
  const sinA = Math.sin(angleRad);
  const keysToRotate: LandmarkKey[] = includeJaw
    ? [...MOUTH_GROUP_KEYS, ...CHIN_GROUP_KEYS]
    : MOUTH_GROUP_KEYS;

  const base = cloneLandmarks(snapshot);
  for (const key of keysToRotate) {
    const pt = snapshot[key] as Point2D;
    if (pt) {
      (base as unknown as Record<string, unknown>)[key] = rotatePointAround(pt, center, cosA, sinA);
    }
  }
  if (snapshot.upperLipExtra?.length) {
    base.upperLipExtra = snapshot.upperLipExtra.map((pt) => rotatePointAround(pt, center, cosA, sinA));
  }
  if (snapshot.lowerLipExtra?.length) {
    base.lowerLipExtra = snapshot.lowerLipExtra.map((pt) => rotatePointAround(pt, center, cosA, sinA));
  }
  if (snapshot.upperInnerLipExtra?.length) {
    base.upperInnerLipExtra = snapshot.upperInnerLipExtra.map((pt) => rotatePointAround(pt, center, cosA, sinA));
  }
  if (snapshot.lowerInnerLipExtra?.length) {
    base.lowerInnerLipExtra = snapshot.lowerInnerLipExtra.map((pt) => rotatePointAround(pt, center, cosA, sinA));
  }
  if (snapshot.nasolabialLeft?.length) {
    base.nasolabialLeft = snapshot.nasolabialLeft.map((pt) => rotatePointAround(pt, center, cosA, sinA));
  }
  if (snapshot.nasolabialRight?.length) {
    base.nasolabialRight = snapshot.nasolabialRight.map((pt) => rotatePointAround(pt, center, cosA, sinA));
  }
  if (snapshot.nasolabialAppleLeft) {
    base.nasolabialAppleLeft = rotatePointAround(snapshot.nasolabialAppleLeft, center, cosA, sinA);
  }
  if (snapshot.nasolabialAppleRight) {
    base.nasolabialAppleRight = rotatePointAround(snapshot.nasolabialAppleRight, center, cosA, sinA);
  }
  return base;
}

export function scaleMouthAnchors(
  snapshot: FaceLandmarks,
  scaleFactor: number,
  includeJaw: boolean
): FaceLandmarks {
  const center = getMouthRotationCenter(snapshot);
  const keysToScale: LandmarkKey[] = includeJaw
    ? [...MOUTH_GROUP_KEYS, ...CHIN_GROUP_KEYS]
    : MOUTH_GROUP_KEYS;
  const scalePt = (pt: Point2D): Point2D => {
    const dx = pt.x - center.x;
    const dy = pt.y - center.y;
    return {
      x: Math.max(10, Math.min(990, Math.round((center.x + dx * scaleFactor) * 100) / 100)),
      y: Math.max(10, Math.min(990, Math.round((center.y + dy * scaleFactor) * 100) / 100)),
    };
  };
  const base = cloneLandmarks(snapshot);
  for (const key of keysToScale) {
    const pt = snapshot[key] as Point2D;
    if (!pt) continue;
    (base as unknown as Record<string, unknown>)[key] = scalePt(pt);
  }
  if (snapshot.upperLipExtra?.length) {
    base.upperLipExtra = snapshot.upperLipExtra.map(scalePt);
  }
  if (snapshot.lowerLipExtra?.length) {
    base.lowerLipExtra = snapshot.lowerLipExtra.map(scalePt);
  }
  if (snapshot.upperInnerLipExtra?.length) {
    base.upperInnerLipExtra = snapshot.upperInnerLipExtra.map(scalePt);
  }
  if (snapshot.lowerInnerLipExtra?.length) {
    base.lowerInnerLipExtra = snapshot.lowerInnerLipExtra.map(scalePt);
  }
  if (snapshot.nasolabialLeft?.length) {
    base.nasolabialLeft = snapshot.nasolabialLeft.map(scalePt);
  }
  if (snapshot.nasolabialRight?.length) {
    base.nasolabialRight = snapshot.nasolabialRight.map(scalePt);
  }
  if (snapshot.nasolabialAppleLeft) {
    base.nasolabialAppleLeft = scalePt(snapshot.nasolabialAppleLeft);
  }
  if (snapshot.nasolabialAppleRight) {
    base.nasolabialAppleRight = scalePt(snapshot.nasolabialAppleRight);
  }
  delete base.innerCornerLeft;
  delete base.innerCornerRight;
  delete base.upperInnerLip;
  delete base.lowerInnerLip;
  delete base.mouthOpenCenter;
  return base;
}

export function getEyeRotationCenter(
  snapshot: FaceLandmarks,
  target: EyeGroupTarget
): Point2D {
  if (target === 'left') return { ...snapshot.leftEye };
  if (target === 'right') return { ...snapshot.rightEye };
  return {
    x: (snapshot.leftEye.x + snapshot.rightEye.x) * 0.5,
    y: (snapshot.leftEye.y + snapshot.rightEye.y) * 0.5,
  };
}

export function rotateEyeAnchors(
  snapshot: FaceLandmarks,
  angleRad: number,
  target: EyeGroupTarget,
  includeBrows: boolean,
  pivot?: Point2D
): FaceLandmarks {
  if (!Number.isFinite(angleRad) || Math.abs(angleRad) < 1e-6) {
    return cloneLandmarks(snapshot);
  }
  const full = resolveFullLandmarks(snapshot);
  const center = pivot ?? getEyeRotationCenter(snapshot, target);
  const cosA = Math.cos(angleRad);
  const sinA = Math.sin(angleRad);
  const moveLeft = target === 'both' || target === 'left';
  const moveRight = target === 'both' || target === 'right';

  const keysToRotate: LandmarkKey[] = [];
  if (moveLeft) {
    keysToRotate.push(...LEFT_EYE_KEYS);
    if (includeBrows) keysToRotate.push(...LEFT_BROW_KEYS);
  }
  if (moveRight) {
    keysToRotate.push(...RIGHT_EYE_KEYS);
    if (includeBrows) keysToRotate.push(...RIGHT_BROW_KEYS);
  }

  const base = cloneLandmarks(snapshot);
  for (const key of keysToRotate) {
    const hadKey = Boolean(snapshot[key]);
    const isCore =
      key === 'leftEye' ||
      key === 'rightEye' ||
      key === 'leftEyeOuter' ||
      key === 'leftEyeTop' ||
      key === 'rightEyeOuter' ||
      key === 'rightEyeTop' ||
      (includeBrows &&
        (key === 'leftBrow' ||
          key === 'leftBrowInner' ||
          key === 'leftBrowPeak' ||
          key === 'leftBrowTail' ||
          key === 'rightBrow' ||
          key === 'rightBrowInner' ||
          key === 'rightBrowPeak' ||
          key === 'rightBrowTail'));
    if (hadKey || isCore) {
      const srcPt = (full as Record<string, unknown>)[key] as Point2D;
      if (srcPt) {
        (base as unknown as Record<string, unknown>)[key] = rotatePointAround(srcPt, center, cosA, sinA);
      }
    }
  }
  if (moveLeft) {
    if (snapshot.leftUpperLidExtra?.length) base.leftUpperLidExtra = snapshot.leftUpperLidExtra.map((p) => rotatePointAround(p, center, cosA, sinA));
    if (snapshot.leftLowerLidExtra?.length) base.leftLowerLidExtra = snapshot.leftLowerLidExtra.map((p) => rotatePointAround(p, center, cosA, sinA));
    if (snapshot.leftHiddenLidExtra?.length) base.leftHiddenLidExtra = snapshot.leftHiddenLidExtra.map((p) => rotatePointAround(p, center, cosA, sinA));
    if (includeBrows && snapshot.leftBrowExtra?.length) base.leftBrowExtra = snapshot.leftBrowExtra.map((p) => rotatePointAround(p, center, cosA, sinA));
  }
  if (moveRight) {
    if (snapshot.rightUpperLidExtra?.length) base.rightUpperLidExtra = snapshot.rightUpperLidExtra.map((p) => rotatePointAround(p, center, cosA, sinA));
    if (snapshot.rightLowerLidExtra?.length) base.rightLowerLidExtra = snapshot.rightLowerLidExtra.map((p) => rotatePointAround(p, center, cosA, sinA));
    if (snapshot.rightHiddenLidExtra?.length) base.rightHiddenLidExtra = snapshot.rightHiddenLidExtra.map((p) => rotatePointAround(p, center, cosA, sinA));
    if (includeBrows && snapshot.rightBrowExtra?.length) base.rightBrowExtra = snapshot.rightBrowExtra.map((p) => rotatePointAround(p, center, cosA, sinA));
  }
  return base;
}

export interface AnchorMetaItem {
  key: LandmarkKey;
  label: string;
  zh: string;
  color: string;
  sub?: boolean;
  group: 'eye' | 'eyeRig' | 'fineEye' | 'hiddenLid' | 'fineIris' | 'fineBrow' | 'mouth' | 'mouthSub' | 'chinSub' | 'faceSub';
  organ: 'mouth' | 'eyes' | 'eyebrows' | 'face' | 'hair' | 'chin';
}

export const ANCHOR_META: AnchorMetaItem[] = [
  { key: 'leftEye', label: 'L Eye', zh: '左眼球中心', color: '#a855f7', group: 'eye', organ: 'eyes' },
  { key: 'leftEyeOuter', label: 'L-W', zh: '左外眼角', color: '#22d3ee', sub: true, group: 'fineEye', organ: 'eyes' },
  { key: 'leftEyeInner', label: 'L-In', zh: '左内眼角', color: '#22d3ee', sub: true, group: 'fineEye', organ: 'eyes' },
  { key: 'leftEyeTop', label: 'L-H', zh: '左上眼睑', color: '#22d3ee', sub: true, group: 'fineEye', organ: 'eyes' },
  { key: 'leftEyeBottom', label: 'L-B', zh: '左下眼睑', color: '#22d3ee', sub: true, group: 'fineEye', organ: 'eyes' },
  { key: 'leftUpperLidQ1', label: 'L-UQ1', zh: '左上睑内', color: '#34d399', sub: true, group: 'fineEye', organ: 'eyes' },
  { key: 'leftUpperLidQ2', label: 'L-UQ2', zh: '左上睑外', color: '#34d399', sub: true, group: 'fineEye', organ: 'eyes' },
  { key: 'leftLowerLidQ1', label: 'L-LQ1', zh: '左下睑内', color: '#2dd4bf', sub: true, group: 'fineEye', organ: 'eyes' },
  { key: 'leftLowerLidQ2', label: 'L-LQ2', zh: '左下睑外', color: '#2dd4bf', sub: true, group: 'fineEye', organ: 'eyes' },
  { key: 'leftHiddenLidInner', label: 'L-HIn', zh: '左隐藏眼睑内', color: '#fbbf24', sub: true, group: 'hiddenLid', organ: 'eyes' },
  { key: 'leftHiddenLid', label: 'L-Hid', zh: '左隐藏眼睑峰', color: '#fbbf24', sub: true, group: 'hiddenLid', organ: 'eyes' },
  { key: 'leftHiddenLidOuter', label: 'L-HOut', zh: '左隐藏眼睑外', color: '#fbbf24', sub: true, group: 'hiddenLid', organ: 'eyes' },
  { key: 'leftIrisTop', label: 'L-IT', zh: '左眼珠上', color: '#06b6d4', sub: true, group: 'fineIris', organ: 'eyes' },
  { key: 'leftIrisBottom', label: 'L-IB', zh: '左眼珠下', color: '#06b6d4', sub: true, group: 'fineIris', organ: 'eyes' },
  { key: 'leftIrisLeft', label: 'L-IL', zh: '左眼珠左', color: '#06b6d4', sub: true, group: 'fineIris', organ: 'eyes' },
  { key: 'leftIrisRight', label: 'L-IR', zh: '左眼珠右', color: '#06b6d4', sub: true, group: 'fineIris', organ: 'eyes' },
  { key: 'leftBrow', label: 'L Brow', zh: '左眉主峰', color: '#818cf8', sub: true, group: 'eyeRig', organ: 'eyebrows' },
  { key: 'leftBrowInner', label: 'LB-In', zh: '左眉头', color: '#818cf8', sub: true, group: 'fineBrow', organ: 'eyebrows' },
  { key: 'leftBrowPeak', label: 'LB-Pk', zh: '左眉峰', color: '#a5b4fc', sub: true, group: 'fineBrow', organ: 'eyebrows' },
  { key: 'leftBrowTail', label: 'LB-Tl', zh: '左眉尾', color: '#818cf8', sub: true, group: 'fineBrow', organ: 'eyebrows' },
  { key: 'rightEye', label: 'R Eye', zh: '右眼球中心', color: '#a855f7', group: 'eye', organ: 'eyes' },
  { key: 'rightEyeOuter', label: 'R-W', zh: '右外眼角', color: '#22d3ee', sub: true, group: 'fineEye', organ: 'eyes' },
  { key: 'rightEyeInner', label: 'R-In', zh: '右内眼角', color: '#22d3ee', sub: true, group: 'fineEye', organ: 'eyes' },
  { key: 'rightEyeTop', label: 'R-H', zh: '右上眼睑', color: '#22d3ee', sub: true, group: 'fineEye', organ: 'eyes' },
  { key: 'rightEyeBottom', label: 'R-B', zh: '右下眼睑', color: '#22d3ee', sub: true, group: 'fineEye', organ: 'eyes' },
  { key: 'rightUpperLidQ1', label: 'R-UQ1', zh: '右上睑内', color: '#34d399', sub: true, group: 'fineEye', organ: 'eyes' },
  { key: 'rightUpperLidQ2', label: 'R-UQ2', zh: '右上睑外', color: '#34d399', sub: true, group: 'fineEye', organ: 'eyes' },
  { key: 'rightLowerLidQ1', label: 'R-LQ1', zh: '右下睑内', color: '#2dd4bf', sub: true, group: 'fineEye', organ: 'eyes' },
  { key: 'rightLowerLidQ2', label: 'R-LQ2', zh: '右下睑外', color: '#2dd4bf', sub: true, group: 'fineEye', organ: 'eyes' },
  { key: 'rightHiddenLidInner', label: 'R-HIn', zh: '右隐藏眼睑内', color: '#fbbf24', sub: true, group: 'hiddenLid', organ: 'eyes' },
  { key: 'rightHiddenLid', label: 'R-Hid', zh: '右隐藏眼睑峰', color: '#fbbf24', sub: true, group: 'hiddenLid', organ: 'eyes' },
  { key: 'rightHiddenLidOuter', label: 'R-HOut', zh: '右隐藏眼睑外', color: '#fbbf24', sub: true, group: 'hiddenLid', organ: 'eyes' },
  { key: 'rightIrisTop', label: 'R-IT', zh: '右眼珠上', color: '#06b6d4', sub: true, group: 'fineIris', organ: 'eyes' },
  { key: 'rightIrisBottom', label: 'R-IB', zh: '右眼珠下', color: '#06b6d4', sub: true, group: 'fineIris', organ: 'eyes' },
  { key: 'rightIrisLeft', label: 'R-IL', zh: '右眼珠左', color: '#06b6d4', sub: true, group: 'fineIris', organ: 'eyes' },
  { key: 'rightIrisRight', label: 'R-IR', zh: '右眼珠右', color: '#06b6d4', sub: true, group: 'fineIris', organ: 'eyes' },
  { key: 'rightBrow', label: 'R Brow', zh: '右眉主峰', color: '#818cf8', sub: true, group: 'eyeRig', organ: 'eyebrows' },
  { key: 'rightBrowInner', label: 'RB-In', zh: '右眉头', color: '#818cf8', sub: true, group: 'fineBrow', organ: 'eyebrows' },
  { key: 'rightBrowPeak', label: 'RB-Pk', zh: '右眉峰', color: '#a5b4fc', sub: true, group: 'fineBrow', organ: 'eyebrows' },
  { key: 'rightBrowTail', label: 'RB-Tl', zh: '右眉尾', color: '#818cf8', sub: true, group: 'fineBrow', organ: 'eyebrows' },
  { key: 'mouthLeft', label: 'M Left', zh: '左嘴角', color: '#fbbf24', group: 'mouth', organ: 'mouth' },
  { key: 'upperLipLeft', label: 'UL-L', zh: '左上唇', color: '#2dd4bf', sub: true, group: 'mouthSub', organ: 'mouth' },
  { key: 'upperLip', label: 'Upper', zh: '上唇中点', color: '#34d399', group: 'mouth', organ: 'mouth' },
  { key: 'upperLipRight', label: 'UL-R', zh: '右上唇', color: '#2dd4bf', sub: true, group: 'mouthSub', organ: 'mouth' },
  { key: 'mouthRight', label: 'M Right', zh: '右嘴角', color: '#fbbf24', group: 'mouth', organ: 'mouth' },
  { key: 'lowerLipRight', label: 'LL-R', zh: '右下唇', color: '#f472b6', sub: true, group: 'mouthSub', organ: 'mouth' },
  { key: 'lowerLip', label: 'Lower', zh: '下唇中点', color: '#fb7185', group: 'mouth', organ: 'mouth' },
  { key: 'lowerLipLeft', label: 'LL-L', zh: '左下唇', color: '#f472b6', sub: true, group: 'mouthSub', organ: 'mouth' },
  { key: 'chinJawLeft', label: 'Jaw-L', zh: '左下颌角', color: '#c084fc', sub: true, group: 'chinSub', organ: 'chin' },
  { key: 'chinLeft', label: 'Chin-L', zh: '左下巴侧', color: '#c084fc', sub: true, group: 'chinSub', organ: 'chin' },
  { key: 'chinBottom', label: 'Jaw', zh: '下巴底端', color: '#a78bfa', group: 'mouth', organ: 'chin' },
  { key: 'chinRight', label: 'Chin-R', zh: '右下巴侧', color: '#c084fc', sub: true, group: 'chinSub', organ: 'chin' },
  { key: 'chinJawRight', label: 'Jaw-R', zh: '右下颌角', color: '#c084fc', sub: true, group: 'chinSub', organ: 'chin' },
  { key: 'throat', label: 'Throat', zh: '喉咙/喉结', color: '#2dd4bf', group: 'mouth', organ: 'chin' },
  { key: 'hairTop', label: 'Hair Top', zh: '头顶发旋', color: '#f472b6', group: 'mouth', organ: 'hair' },
  { key: 'hairLeft', label: 'Hair L', zh: '左发际外缘', color: '#f472b6', group: 'mouth', organ: 'hair' },
  { key: 'hairRight', label: 'Hair R', zh: '右发际外缘', color: '#f472b6', group: 'mouth', organ: 'hair' },
  { key: 'hairBangLeft', label: 'Bang L', zh: '左刘海起点', color: '#fb7185', group: 'mouth', organ: 'hair' },
  { key: 'hairBangCenter', label: 'Bang C', zh: '中刘海尖', color: '#fb7185', group: 'mouth', organ: 'hair' },
  { key: 'hairBangRight', label: 'Bang R', zh: '右刘海终点', color: '#fb7185', group: 'mouth', organ: 'hair' },
  { key: 'hairTipLeft', label: 'Tip L', zh: '左侧发梢', color: '#f43f5e', group: 'mouth', organ: 'hair' },
  { key: 'hairTipRight', label: 'Tip R', zh: '右侧发梢', color: '#f43f5e', group: 'mouth', organ: 'hair' },
  { key: 'faceTop', label: 'Face Top', zh: '额顶中点', color: '#38bdf8', group: 'faceSub', organ: 'face' },
  { key: 'faceTempleLeft', label: 'Temple L', zh: '左太阳穴', color: '#38bdf8', group: 'faceSub', organ: 'face' },
  { key: 'faceTempleRight', label: 'Temple R', zh: '右太阳穴', color: '#38bdf8', group: 'faceSub', organ: 'face' },
  { key: 'faceCheekLeft', label: 'Cheek L', zh: '左脸颊', color: '#0ea5e9', group: 'faceSub', organ: 'face' },
  { key: 'faceCheekRight', label: 'Cheek R', zh: '右脸颊', color: '#0ea5e9', group: 'faceSub', organ: 'face' },
];
