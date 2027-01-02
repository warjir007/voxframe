import {
  cloneLandmarks,
  deriveNasolabialAnchors,
  clearDerivedInnerLipAnchors,
  getEyeCustomConfig,
  type LipAnchorRef,
  resolveFullLandmarks,
  setLipAnchorPointInPlace,
} from '../../../../core/anchorStorage';
import { type LandmarkKey } from '../../../lib/anchorTransforms';
import { type Point2D } from '../../../../core/types';
import type {
  ContourExtraField,
  LatestOverlayProps,
} from './types';
import { isMovableLipContourKey } from './geometry';

/** Pure landmark-edit application: given the latest props snapshot and a
 *  dragged point, clone landmarks, materialize/clear derived contour
 *  anchors exactly as the overlay always has, and emit via onChange. */

export function applySingleLandmarkEdit(
  latest: LatestOverlayProps,
  key: LandmarkKey,
  pt: Point2D,
  coincidentPartner?: LipAnchorRef | null
) {
    const {
      landmarks: curLm,
      detailedLipAnchors: showDetailedLips,
      fineEyeContour: isFineEye,
      onChange: emit,
    } = latest;
    const curFull = resolveFullLandmarks(curLm);
    const next = cloneLandmarks(curLm);
    (next as unknown as Record<string, unknown>)[key] = pt;

    const isMainMouthAnchor =
      key === 'mouthLeft' ||
      key === 'mouthRight' ||
      key === 'upperLip' ||
      key === 'lowerLip';

    const isLeftEyeContourKey =
      key === 'leftEyeInner' ||
      key === 'leftEyeBottom' ||
      key === 'leftUpperLidQ1' ||
      key === 'leftUpperLidQ2' ||
      key === 'leftLowerLidQ1' ||
      key === 'leftLowerLidQ2';
    const isRightEyeContourKey =
      key === 'rightEyeInner' ||
      key === 'rightEyeBottom' ||
      key === 'rightUpperLidQ1' ||
      key === 'rightUpperLidQ2' ||
      key === 'rightLowerLidQ1' ||
      key === 'rightLowerLidQ2';
    const isLeftIrisContourKey =
      key === 'leftIrisTop' ||
      key === 'leftIrisBottom' ||
      key === 'leftIrisLeft' ||
      key === 'leftIrisRight';
    const isRightIrisContourKey =
      key === 'rightIrisTop' ||
      key === 'rightIrisBottom' ||
      key === 'rightIrisLeft' ||
      key === 'rightIrisRight';

    if (isMainMouthAnchor) {
      clearDerivedInnerLipAnchors(next);
      if (!showDetailedLips) {
        delete next.upperLipLeft;
        delete next.upperLipRight;
        delete next.lowerLipLeft;
        delete next.lowerLipRight;
      } else {
        next.upperLipLeft = next.upperLipLeft ?? curFull.upperLipLeft;
        next.upperLipRight = next.upperLipRight ?? curFull.upperLipRight;
        next.lowerLipLeft = next.lowerLipLeft ?? curFull.lowerLipLeft;
        next.lowerLipRight = next.lowerLipRight ?? curFull.lowerLipRight;
      }
    } else if (isMovableLipContourKey(key)) {
      clearDerivedInnerLipAnchors(next);
    } else if (key === 'leftEyeOuter' || key === 'leftEyeTop') {
      next.leftEyeOuter = key === 'leftEyeOuter' ? pt : curFull.leftEyeOuter;
      next.leftEyeTop = key === 'leftEyeTop' ? pt : curFull.leftEyeTop;
      if (isFineEye || curLm.leftEyeContourActive) {
        next.leftEyeContourActive = true;
        next.leftEyeInner = next.leftEyeInner ?? { ...curFull.leftEyeInner };
        next.leftEyeBottom = next.leftEyeBottom ?? { ...curFull.leftEyeBottom };
        next.leftUpperLidQ1 = next.leftUpperLidQ1 ?? { ...curFull.leftUpperLidQ1 };
        next.leftUpperLidQ2 = next.leftUpperLidQ2 ?? { ...curFull.leftUpperLidQ2 };
        next.leftLowerLidQ1 = next.leftLowerLidQ1 ?? { ...curFull.leftLowerLidQ1 };
        next.leftLowerLidQ2 = next.leftLowerLidQ2 ?? { ...curFull.leftLowerLidQ2 };
      } else {
        delete next.leftEyeInner;
        delete next.leftEyeBottom;
        delete next.leftUpperLidQ1;
        delete next.leftUpperLidQ2;
        delete next.leftLowerLidQ1;
        delete next.leftLowerLidQ2;
      }
    } else if (key === 'rightEyeOuter' || key === 'rightEyeTop') {
      next.rightEyeOuter = key === 'rightEyeOuter' ? pt : curFull.rightEyeOuter;
      next.rightEyeTop = key === 'rightEyeTop' ? pt : curFull.rightEyeTop;
      if (isFineEye || curLm.rightEyeContourActive) {
        next.rightEyeContourActive = true;
        next.rightEyeInner = next.rightEyeInner ?? { ...curFull.rightEyeInner };
        next.rightEyeBottom = next.rightEyeBottom ?? { ...curFull.rightEyeBottom };
        next.rightUpperLidQ1 = next.rightUpperLidQ1 ?? { ...curFull.rightUpperLidQ1 };
        next.rightUpperLidQ2 = next.rightUpperLidQ2 ?? { ...curFull.rightUpperLidQ2 };
        next.rightLowerLidQ1 = next.rightLowerLidQ1 ?? { ...curFull.rightLowerLidQ1 };
        next.rightLowerLidQ2 = next.rightLowerLidQ2 ?? { ...curFull.rightLowerLidQ2 };
      } else {
        delete next.rightEyeInner;
        delete next.rightEyeBottom;
        delete next.rightUpperLidQ1;
        delete next.rightUpperLidQ2;
        delete next.rightLowerLidQ1;
        delete next.rightLowerLidQ2;
      }
    } else if (isLeftEyeContourKey) {
      next.leftEyeContourActive = true;
      next.leftEyeInner = next.leftEyeInner ?? { ...curFull.leftEyeInner };
      next.leftEyeOuter = next.leftEyeOuter ?? { ...curFull.leftEyeOuter };
      next.leftEyeTop = next.leftEyeTop ?? { ...curFull.leftEyeTop };
      next.leftEyeBottom = next.leftEyeBottom ?? { ...curFull.leftEyeBottom };
      next.leftUpperLidQ1 = next.leftUpperLidQ1 ?? { ...curFull.leftUpperLidQ1 };
      next.leftUpperLidQ2 = next.leftUpperLidQ2 ?? { ...curFull.leftUpperLidQ2 };
      next.leftLowerLidQ1 = next.leftLowerLidQ1 ?? { ...curFull.leftLowerLidQ1 };
      next.leftLowerLidQ2 = next.leftLowerLidQ2 ?? { ...curFull.leftLowerLidQ2 };
      next[key] = pt;
    } else if (isRightEyeContourKey) {
      next.rightEyeContourActive = true;
      next.rightEyeInner = next.rightEyeInner ?? { ...curFull.rightEyeInner };
      next.rightEyeOuter = next.rightEyeOuter ?? { ...curFull.rightEyeOuter };
      next.rightEyeTop = next.rightEyeTop ?? { ...curFull.rightEyeTop };
      next.rightEyeBottom = next.rightEyeBottom ?? { ...curFull.rightEyeBottom };
      next.rightUpperLidQ1 = next.rightUpperLidQ1 ?? { ...curFull.rightUpperLidQ1 };
      next.rightUpperLidQ2 = next.rightUpperLidQ2 ?? { ...curFull.rightUpperLidQ2 };
      next.rightLowerLidQ1 = next.rightLowerLidQ1 ?? { ...curFull.rightLowerLidQ1 };
      next.rightLowerLidQ2 = next.rightLowerLidQ2 ?? { ...curFull.rightLowerLidQ2 };
      next[key] = pt;
    } else if (isLeftIrisContourKey) {
      next.leftIrisContourActive = true;
      next.leftIrisTop = next.leftIrisTop ?? { ...curFull.leftIrisTop };
      next.leftIrisBottom = next.leftIrisBottom ?? { ...curFull.leftIrisBottom };
      next.leftIrisLeft = next.leftIrisLeft ?? { ...curFull.leftIrisLeft };
      next.leftIrisRight = next.leftIrisRight ?? { ...curFull.leftIrisRight };
      next[key] = pt;
      if (getEyeCustomConfig(next, 'left').eyeRenderMode === 'native-lid') {
        const round1 = (v: number) => Math.max(10, Math.min(990, Math.round(v * 10) / 10));
        next.leftEye = {
          x: round1((next.leftIrisLeft.x + next.leftIrisRight.x + next.leftIrisTop.x + next.leftIrisBottom.x) * 0.25),
          y: round1((next.leftIrisLeft.y + next.leftIrisRight.y + next.leftIrisTop.y + next.leftIrisBottom.y) * 0.25),
        };
      }
    } else if (isRightIrisContourKey) {
      next.rightIrisContourActive = true;
      next.rightIrisTop = next.rightIrisTop ?? { ...curFull.rightIrisTop };
      next.rightIrisBottom = next.rightIrisBottom ?? { ...curFull.rightIrisBottom };
      next.rightIrisLeft = next.rightIrisLeft ?? { ...curFull.rightIrisLeft };
      next.rightIrisRight = next.rightIrisRight ?? { ...curFull.rightIrisRight };
      next[key] = pt;
      if (getEyeCustomConfig(next, 'right').eyeRenderMode === 'native-lid') {
        const round1 = (v: number) => Math.max(10, Math.min(990, Math.round(v * 10) / 10));
        next.rightEye = {
          x: round1((next.rightIrisLeft.x + next.rightIrisRight.x + next.rightIrisTop.x + next.rightIrisBottom.x) * 0.25),
          y: round1((next.rightIrisLeft.y + next.rightIrisRight.y + next.rightIrisTop.y + next.rightIrisBottom.y) * 0.25),
        };
      }
    } else if (
      key === 'leftEye' &&
      (curLm.leftIrisContourActive ||
        Boolean(curLm.leftIrisTop || curLm.leftIrisBottom || curLm.leftIrisLeft || curLm.leftIrisRight))
    ) {
      const dx = pt.x - curFull.leftEye.x;
      const dy = pt.y - curFull.leftEye.y;
      const shiftClamped = (p: Point2D): Point2D => ({
        x: Math.max(10, Math.min(990, Math.round((p.x + dx) * 10) / 10)),
        y: Math.max(10, Math.min(990, Math.round((p.y + dy) * 10) / 10)),
      });
      next.leftIrisTop = shiftClamped(curFull.leftIrisTop);
      next.leftIrisBottom = shiftClamped(curFull.leftIrisBottom);
      next.leftIrisLeft = shiftClamped(curFull.leftIrisLeft);
      next.leftIrisRight = shiftClamped(curFull.leftIrisRight);
    } else if (
      key === 'rightEye' &&
      (curLm.rightIrisContourActive ||
        Boolean(curLm.rightIrisTop || curLm.rightIrisBottom || curLm.rightIrisLeft || curLm.rightIrisRight))
    ) {
      const dx = pt.x - curFull.rightEye.x;
      const dy = pt.y - curFull.rightEye.y;
      const shiftClamped = (p: Point2D): Point2D => ({
        x: Math.max(10, Math.min(990, Math.round((p.x + dx) * 10) / 10)),
        y: Math.max(10, Math.min(990, Math.round((p.y + dy) * 10) / 10)),
      });
      next.rightIrisTop = shiftClamped(curFull.rightIrisTop);
      next.rightIrisBottom = shiftClamped(curFull.rightIrisBottom);
      next.rightIrisLeft = shiftClamped(curFull.rightIrisLeft);
      next.rightIrisRight = shiftClamped(curFull.rightIrisRight);
    } else if (key === 'leftBrow' || key === 'rightBrow') {
      next[key] = pt;
    } else if (key === 'leftBrowInner' || key === 'leftBrowPeak' || key === 'leftBrowTail') {
      next.leftBrowInner = next.leftBrowInner ?? { ...curFull.leftBrowInner };
      next.leftBrowPeak = next.leftBrowPeak ?? { ...curFull.leftBrowPeak };
      next.leftBrowTail = next.leftBrowTail ?? { ...curFull.leftBrowTail };
      next[key] = pt;
    } else if (key === 'rightBrowInner' || key === 'rightBrowPeak' || key === 'rightBrowTail') {
      next.rightBrowInner = next.rightBrowInner ?? { ...curFull.rightBrowInner };
      next.rightBrowPeak = next.rightBrowPeak ?? { ...curFull.rightBrowPeak };
      next.rightBrowTail = next.rightBrowTail ?? { ...curFull.rightBrowTail };
      next[key] = pt;
    } else if (
      key === 'faceTop' ||
      key === 'faceTempleLeft' ||
      key === 'faceTempleRight' ||
      key === 'faceCheekLeft' ||
      key === 'faceCheekRight'
    ) {
      next.faceContourActive = true;
      next.faceTop = next.faceTop ?? { ...curFull.faceTop };
      next.faceTempleLeft = next.faceTempleLeft ?? { ...curFull.faceTempleLeft };
      next.faceTempleRight = next.faceTempleRight ?? { ...curFull.faceTempleRight };
      next.faceCheekLeft = next.faceCheekLeft ?? { ...curFull.faceCheekLeft };
      next.faceCheekRight = next.faceCheekRight ?? { ...curFull.faceCheekRight };
      next[key] = pt;
    }

    emit(next);
}

export function applyExtraLipAnchorEdit(
  latest: LatestOverlayProps,
  side: 'upper' | 'lower',
  index: number,
  pt: Point2D
) {
    const { landmarks: curLm, onChange: emit } = latest;
    const next = cloneLandmarks(curLm);
    setLipAnchorPointInPlace(next, { kind: 'extra', side, index }, pt);
    clearDerivedInnerLipAnchors(next);
    emit(next);
}

export function applyContourExtraEdit(
  latest: LatestOverlayProps,
  field: ContourExtraField,
  index: number,
  pt: Point2D
) {
    const { landmarks: curLm, onChange: emit } = latest;
    const next = cloneLandmarks(curLm);
    let arr = Array.isArray(next[field]) ? [...next[field]!] : [];
    if ((field === 'nasolabialLeft' || field === 'nasolabialRight') && arr.length < 2) {
      arr = [...deriveNasolabialAnchors(next)[field]];
    }
    if (index >= 0 && index < arr.length) {
      arr[index] = {
        x: Math.max(10, Math.min(990, Math.round(pt.x * 10) / 10)),
        y: Math.max(10, Math.min(990, Math.round(pt.y * 10) / 10)),
      };
      next[field] = arr;
      if (field === 'leftUpperLidExtra' || field === 'leftLowerLidExtra' || field === 'leftHiddenLidExtra') {
        next.leftEyeContourActive = true;
      } else if (field === 'rightUpperLidExtra' || field === 'rightLowerLidExtra' || field === 'rightHiddenLidExtra') {
        next.rightEyeContourActive = true;
      } else if (field === 'hairExtra') {
        next.hairContourActive = true;
      } else if (field === 'faceExtra') {
        next.faceContourActive = true;
      }
      emit(next);
    }
}
