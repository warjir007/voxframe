// Mouth-only one-click multi-anchor extraction (pure geometry), split
// out of mediapipeHeadFit.ts. MediaPipe lip topology (478-pt
// FaceLandmarker): outer/inner upper/lower rings map to the named
// anchors plus the *Extra arrays the renderer and anchor overlay
// already consume/drag — 40 distinct anchors total. The async
// detection entry (detectMouthWithMediaPipe) stays in
// mediapipeHeadFit.ts with the runtime it drives.

import { cloneLandmarks } from '../../core/anchorStorage';
import type { FaceLandmarks, Point2D } from '../../core/types';
import { avgNormPt, clampMp as clamp, round1, round2, toPt, type NormPt3 } from './mediapipeGeom';

export const MOUTH_OUTER_UPPER_IDX = [61, 185, 40, 39, 37, 0, 267, 269, 270, 409, 291];
export const MOUTH_OUTER_LOWER_IDX = [61, 146, 91, 181, 84, 17, 314, 405, 321, 375, 291];
export const MOUTH_INNER_UPPER_IDX = [78, 191, 80, 81, 82, 13, 312, 311, 310, 415, 308];
export const MOUTH_INNER_LOWER_IDX = [78, 95, 88, 178, 87, 14, 317, 402, 318, 324, 308];

export interface ExtractedMouthAnchors {
  mouthLeft: Point2D; mouthRight: Point2D;
  innerCornerLeft: Point2D; innerCornerRight: Point2D;
  upperLip: Point2D; lowerLip: Point2D;
  upperLipLeft: Point2D; upperLipRight: Point2D;
  lowerLipLeft: Point2D; lowerLipRight: Point2D;
  upperLipExtra: Point2D[]; lowerLipExtra: Point2D[];
  upperInnerLip: Point2D; lowerInnerLip: Point2D;
  upperInnerLipExtra: Point2D[]; lowerInnerLipExtra: Point2D[];
  mouthOpenCenter: Point2D;
  anchorCount: number;
  qualityNotes: string[];
}

/** Pure mapping raw MediaPipe landmarks -> mouth multi-anchor set (0..1000). */
export function extractMouthAnchorsFromRaw(rawLm: NormPt3[]): ExtractedMouthAnchors {
  const need = [...MOUTH_OUTER_UPPER_IDX, ...MOUTH_INNER_LOWER_IDX];
  for (const idx of need) {
    const p = rawLm[idx];
    if (!p || !Number.isFinite(p.x) || !Number.isFinite(p.y)) {
      throw new Error('嘴巴关键点不完整，请换一张正面清晰的照片重试');
    }
  }
  // Head-local u axis from the eye line so left/right ordering survives tilt
  // and mirrored photos.
  const eyeL = avgNormPt(rawLm[33], rawLm[133], rawLm[468]);
  const eyeR = avgNormPt(rawLm[263], rawLm[362], rawLm[473]);
  let tilt = Math.atan2(eyeR.y - eyeL.y, eyeR.x - eyeL.x);
  // Normalize axis direction viewer-left -> viewer-right (mirrored photos
  // flip the raw eye-index axis by ~180deg; anchors are viewer-sided).
  if (tilt > Math.PI / 2) tilt -= Math.PI;
  if (tilt < -Math.PI / 2) tilt += Math.PI;
  const cosT = Math.cos(tilt), sinT = Math.sin(tilt);
  const uOf = (pt: Point2D) => pt.x * cosT + pt.y * sinT;
  const vOf = (pt: Point2D) => -pt.x * sinT + pt.y * cosT;
  const orderPair = (a: Point2D, b: Point2D): [Point2D, Point2D] =>
    uOf(a) <= uOf(b) ? [a, b] : [b, a];
  const sorted = (idxs: number[]) =>
    idxs.map((i) => toPt(rawLm[i])).sort((a, b) => uOf(a) - uOf(b));

  const [mouthLeft, mouthRight] = orderPair(toPt(rawLm[61]), toPt(rawLm[291]));
  const [innerCornerLeft, innerCornerRight] = orderPair(toPt(rawLm[78]), toPt(rawLm[308]));
  const upperLip = toPt(rawLm[0]);
  const lowerLip = toPt(rawLm[17]);
  const [upperLipLeft, upperLipRight] = orderPair(toPt(rawLm[37]), toPt(rawLm[267]));
  const [lowerLipLeft, lowerLipRight] = orderPair(toPt(rawLm[84]), toPt(rawLm[314]));
  const upperLipExtra = sorted([185, 40, 39, 269, 270, 409]);
  const lowerLipExtra = sorted([146, 91, 181, 405, 321, 375]);
  const upperInnerLipExtra = sorted([191, 80, 81, 82, 312, 311, 310, 415]);
  const lowerInnerLipExtra = sorted([95, 88, 178, 87, 317, 402, 318, 324]);

  let upperInnerLip = toPt(rawLm[13]);
  let lowerInnerLip = toPt(rawLm[14]);
  if (vOf(upperInnerLip) > vOf(lowerInnerLip)) {
    const mid = {
      x: round1((upperInnerLip.x + lowerInnerLip.x) * 0.5),
      y: round1((upperInnerLip.y + lowerInnerLip.y) * 0.5),
    };
    upperInnerLip = mid;
    lowerInnerLip = { ...mid };
  }
  const mouthOpenCenter = {
    x: round1((upperInnerLip.x + lowerInnerLip.x) * 0.5),
    y: round1((upperInnerLip.y + lowerInnerLip.y) * 0.5),
  };

  // Quality gate: flag, never silently bake suspect geometry.
  const qualityNotes: string[] = [];
  const mouthW = Math.hypot(mouthRight.x - mouthLeft.x, mouthRight.y - mouthLeft.y);
  const eyeSpan = Math.hypot((eyeR.x - eyeL.x) * 1000, (eyeR.y - eyeL.y) * 1000);
  if (mouthW < 24) qualityNotes.push('嘴巴在画面中太小，锚点精度有限');
  if (eyeSpan > 0 && (mouthW / eyeSpan < 0.45 || mouthW / eyeSpan > 1.6)) {
    qualityNotes.push(`嘴宽/眼距比 ${round2(mouthW / eyeSpan)} 异常，请检查锚点`);
  }
  const innerW = Math.hypot(innerCornerRight.x - innerCornerLeft.x, innerCornerRight.y - innerCornerLeft.y);
  if (mouthW > 0 && innerW / mouthW > 0.98) qualityNotes.push('内唇宽度接近外唇，可能张口过大或识别偏差');
  const midU = uOf(upperLip);
  const cornerMidU = (uOf(mouthLeft) + uOf(mouthRight)) * 0.5;
  if (mouthW > 0 && Math.abs(midU - cornerMidU) / mouthW > 0.22) {
    qualityNotes.push('唇峰明显偏离嘴角中点（侧脸或歪头），请逐点核对');
  }
  const outerTopV = Math.min(vOf(upperLip), vOf(mouthLeft), vOf(mouthRight));
  const outerBotV = Math.max(vOf(lowerLip), vOf(mouthLeft), vOf(mouthRight));
  const innerPts = [upperInnerLip, lowerInnerLip, ...upperInnerLipExtra, ...lowerInnerLipExtra];
  if (innerPts.some((pt) => vOf(pt) < outerTopV - mouthW * 0.08 || vOf(pt) > outerBotV + mouthW * 0.08)) {
    qualityNotes.push('部分内唇点落在外唇范围外，请拖动修正');
  }

  const anchorCount =
    2 + 2 + 2 + 4 + upperLipExtra.length + lowerLipExtra.length +
    2 + upperInnerLipExtra.length + lowerInnerLipExtra.length; // + derived mouthOpenCenter, not counted
  return {
    mouthLeft, mouthRight, innerCornerLeft, innerCornerRight,
    upperLip, lowerLip, upperLipLeft, upperLipRight, lowerLipLeft, lowerLipRight,
    upperLipExtra, lowerLipExtra, upperInnerLip, lowerInnerLip,
    upperInnerLipExtra, lowerInnerLipExtra, mouthOpenCenter,
    anchorCount, qualityNotes,
  };
}

export function applyMouthAnchorsToLandmarks(
  base: FaceLandmarks,
  m: ExtractedMouthAnchors
): FaceLandmarks {
  const updated = cloneLandmarks(base);
  updated.mouthLeft = m.mouthLeft;
  updated.mouthRight = m.mouthRight;
  updated.innerCornerLeft = m.innerCornerLeft;
  updated.innerCornerRight = m.innerCornerRight;
  updated.upperLip = m.upperLip;
  updated.lowerLip = m.lowerLip;
  updated.upperLipLeft = m.upperLipLeft;
  updated.upperLipRight = m.upperLipRight;
  updated.lowerLipLeft = m.lowerLipLeft;
  updated.lowerLipRight = m.lowerLipRight;
  updated.upperLipExtra = m.upperLipExtra;
  updated.lowerLipExtra = m.lowerLipExtra;
  updated.upperInnerLip = m.upperInnerLip;
  updated.lowerInnerLip = m.lowerInnerLip;
  updated.upperInnerLipExtra = m.upperInnerLipExtra;
  updated.lowerInnerLipExtra = m.lowerInnerLipExtra;
  updated.mouthOpenCenter = m.mouthOpenCenter;
  return updated;
}
