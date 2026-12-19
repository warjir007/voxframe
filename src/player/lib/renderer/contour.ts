// Face/hair contour polygons for the head-pose warp: rigid face hull and
// hair outline in canvas px, written into the shared R scratch buffers.
// Moved verbatim from renderLipSyncFrame; behaviour unchanged.

import { Point2D } from '../../../core/types';
import { R } from './state';
import type { CachedMouthGeometry } from './types';
import type { FaceLandmarks } from '../../../core/types';

export interface HeadContourContext {
  cg: CachedMouthGeometry;
  landmarks: FaceLandmarks;
  width: number;
  height: number;
}

export interface HeadContourResult {
  facePolyXY: Float32Array;
  facePolyCount: number;
  faceContourActiveFlag: boolean;
  faceRigidMarginPx: number;
  faceFeatherScale: number;
  hairPolyXY: Float32Array;
  hairPolyCount: number;
  hairContourActiveFlag: boolean;
}

/** Build the sorted face-contour polygon and hair-contour polygon for the 3D head sphere mask. */
export function buildHeadContourPolygons(frame: HeadContourContext): HeadContourResult {
  const { cg, landmarks, width, height } = frame;
  const faceFull = cg.fullLm;
  const facePolyXY = R.headFacePolyXY;
  const facePolyAng = R.headFacePolyAng;
  const normToPxX = width / 1000;
  const normToPxY = height / 1000;
  let facePolyCount = 0;

  const pushFacePt = (pt: Point2D | undefined) => {
    if (!pt || facePolyCount >= 64) return;
    facePolyXY[facePolyCount * 2] = pt.x * normToPxX;
    facePolyXY[facePolyCount * 2 + 1] = pt.y * normToPxY;
    facePolyCount++;
  };
  pushFacePt(faceFull.faceTop);
  pushFacePt(faceFull.faceTempleRight);
  pushFacePt(faceFull.faceCheekRight);
  pushFacePt(faceFull.chinJawRight);
  pushFacePt(faceFull.chinRight);
  pushFacePt(faceFull.chinBottom);
  pushFacePt(faceFull.chinLeft);
  pushFacePt(faceFull.chinJawLeft);
  pushFacePt(faceFull.faceCheekLeft);
  pushFacePt(faceFull.faceTempleLeft);
  const faceExArr = landmarks.faceExtra;
  if (faceExArr && faceExArr.length > 0) {
    for (let i = 0; i < faceExArr.length && facePolyCount < 64; i++) {
      pushFacePt(faceExArr[i]);
    }
  }
  const corePolyCount = facePolyCount - (faceExArr ? Math.min(faceExArr.length, Math.max(0, facePolyCount - 3)) : 0);
  if (facePolyCount >= 3) {
    let cxPoly = 0;
    let cyPoly = 0;
    const centerCount = corePolyCount >= 3 ? corePolyCount : facePolyCount;
    for (let i = 0; i < centerCount; i++) {
      cxPoly += facePolyXY[i * 2];
      cyPoly += facePolyXY[i * 2 + 1];
    }
    cxPoly /= centerCount;
    cyPoly /= centerCount;
    for (let i = 0; i < facePolyCount; i++) {
      facePolyAng[i] = Math.atan2(facePolyXY[i * 2 + 1] - cyPoly, facePolyXY[i * 2] - cxPoly);
    }
    for (let i = 1; i < facePolyCount; i++) {
      const keyA = facePolyAng[i];
      const keyX = facePolyXY[i * 2];
      const keyY = facePolyXY[i * 2 + 1];
      let j = i - 1;
      while (j >= 0 && facePolyAng[j] > keyA) {
        facePolyAng[j + 1] = facePolyAng[j];
        facePolyXY[(j + 1) * 2] = facePolyXY[j * 2];
        facePolyXY[(j + 1) * 2 + 1] = facePolyXY[j * 2 + 1];
        j--;
      }
      facePolyAng[j + 1] = keyA;
      facePolyXY[(j + 1) * 2] = keyX;
      facePolyXY[(j + 1) * 2 + 1] = keyY;
    }
  }

  const faceContourActiveFlag = Boolean(faceFull.faceContourActive);
  const faceRigidMarginPx = (faceFull.faceRigidMargin ?? 8) * Math.min(normToPxX, normToPxY);
  const faceFeatherScale = faceFull.faceFeatherScale ?? 1.0;

  const hairContourActiveFlag = Boolean(faceFull.hairContourActive);
  let hairPolyCount = 0;
  const hairPolyXY = R.headHairPolyXY;
  if (hairContourActiveFlag) {
    const pushHairPt = (pt: Point2D | undefined) => {
      if (!pt || hairPolyCount >= 32) return;
      hairPolyXY[hairPolyCount * 2] = pt.x * normToPxX;
      hairPolyXY[hairPolyCount * 2 + 1] = pt.y * normToPxY;
      hairPolyCount++;
    };
    pushHairPt(faceFull.hairTipLeft);
    pushHairPt(faceFull.hairLeft);
    pushHairPt(faceFull.hairTop);
    pushHairPt(faceFull.hairRight);
    pushHairPt(faceFull.hairTipRight);
    if (faceFull.hairExtra && faceFull.hairExtra.length > 0) {
      for (let i = 0; i < faceFull.hairExtra.length && hairPolyCount < 32; i++) {
        pushHairPt(faceFull.hairExtra[i]);
      }
    }
  }
  return { facePolyXY, facePolyCount, faceContourActiveFlag, faceRigidMarginPx, faceFeatherScale, hairPolyXY, hairPolyCount, hairContourActiveFlag };
}
