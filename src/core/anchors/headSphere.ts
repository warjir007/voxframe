// Pure helpers for user-fitted 3D head-sphere anchors (0..1000 normalized space).
import type { FaceLandmarks, HeadSphereConfig, Point2D } from '../types';

export const DEFAULT_HEAD_SPHERE_DEPTH = 0.86;
export const DEFAULT_HEAD_SPHERE_FEATHER = 5;
export const DEFAULT_CAPSULE_STRAIGHT = 0.28;
export const DEFAULT_FACEMESH_DEPTH = 1.0;
export const DEFAULT_HAIR_SWAY = 0.55;

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

function round1(v: number): number {
  return Math.round(v * 10) / 10;
}

export function clampHeadSphereConfig(raw: unknown): HeadSphereConfig | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const o = raw as Partial<HeadSphereConfig>;
  if (
    typeof o.cx !== 'number' || !Number.isFinite(o.cx) ||
    typeof o.cy !== 'number' || !Number.isFinite(o.cy) ||
    typeof o.rx !== 'number' || !Number.isFinite(o.rx) ||
    typeof o.ry !== 'number' || !Number.isFinite(o.ry)
  ) {
    return undefined;
  }
  const cx = round1(clamp(o.cx, 0, 1000));
  const cy = round1(clamp(o.cy, 0, 1000));
  const rx = round1(clamp(o.rx, 24, 520));
  const ry = round1(clamp(o.ry, 24, 520));
  const depthScale =
    typeof o.depthScale === 'number' && Number.isFinite(o.depthScale)
      ? Math.round(clamp(o.depthScale, 0.4, 1.4) * 100) / 100
      : DEFAULT_HEAD_SPHERE_DEPTH;
  const featherPx =
    typeof o.featherPx === 'number' && Number.isFinite(o.featherPx)
      ? Math.round(clamp(o.featherPx, 0, 18))
      : DEFAULT_HEAD_SPHERE_FEATHER;
  const out: HeadSphereConfig = {
    enabled: o.enabled === true,
    cx,
    cy,
    rx,
    ry,
    depthScale,
    featherPx,
    maskMode: o.maskMode === 'contour' ? 'contour' : 'sphere',
  };
  if (o.shape === 'capsule' || o.shape === 'sphere' || o.shape === 'facemesh') {
    out.shape = o.shape;
  }
  if (typeof o.capsuleStraight === 'number' && Number.isFinite(o.capsuleStraight)) {
    out.capsuleStraight = Math.round(clamp(o.capsuleStraight, 0, 0.65) * 100) / 100;
  }
  if (typeof o.chinDrop === 'number' && Number.isFinite(o.chinDrop)) {
    out.chinDrop = Math.round(clamp(o.chinDrop, 0, 10) * 10) / 10;
  }
  if (typeof o.headTiltDeg === 'number' && Number.isFinite(o.headTiltDeg)) {
    out.headTiltDeg = round1(clamp(o.headTiltDeg, -35, 35));
  }
  if (typeof o.meshDepthScale === 'number' && Number.isFinite(o.meshDepthScale)) {
    out.meshDepthScale = Math.round(clamp(o.meshDepthScale, 0.3, 1.8) * 100) / 100;
  }
  if (typeof o.hairSway === 'number' && Number.isFinite(o.hairSway)) {
    out.hairSway = Math.round(clamp(o.hairSway, 0, 1.5) * 100) / 100;
  }
  if (
    o.meshData &&
    typeof o.meshData === 'object' &&
    Array.isArray(o.meshData.verts) &&
    o.meshData.verts.length === 468 * 3
  ) {
    let allFinite = true;
    for (let i = 0; i < o.meshData.verts.length; i++) {
      const n = o.meshData.verts[i];
      if (typeof n !== 'number' || !Number.isFinite(n)) {
        allFinite = false;
        break;
      }
    }
    if (allFinite) {
      out.meshData = {
        verts: o.meshData.verts.slice(),
        ...(typeof o.meshData.hairMaskDataUrl === 'string' &&
        o.meshData.hairMaskDataUrl.startsWith('data:image/')
          ? { hairMaskDataUrl: o.meshData.hairMaskDataUrl }
          : {}),
        ...(typeof o.meshData.autoHairMaskDataUrl === 'string' &&
        o.meshData.autoHairMaskDataUrl.startsWith('data:image/')
          ? { autoHairMaskDataUrl: o.meshData.autoHairMaskDataUrl }
          : {}),
        ...(o.meshData.manualMaskEdited === true ? { manualMaskEdited: true } : {}),
      };
    }
  }
  if (o.autoSource === 'mediapipe' || o.autoSource === 'contour' || o.autoSource === 'manual') {
    out.autoSource = o.autoSource;
  }
  if (typeof o.pivotX === 'number' && Number.isFinite(o.pivotX)) {
    out.pivotX = round1(clamp(o.pivotX, 0, 1000));
  }
  if (typeof o.pivotY === 'number' && Number.isFinite(o.pivotY)) {
    out.pivotY = round1(clamp(o.pivotY, 0, 1000));
  }
  return out;
}

/**
 * Compute the anatomically natural 3D rotation center in 0..1000 space:
 * aligned horizontally with the head/cervical axis and vertically at the
 * skull-base / C1 / lower-jaw junction (`chinBottom.y - faceH * 0.10`),
 * so nodding (仰头/低头) tucks the chin naturally instead of swinging from the collar.
 */
export function computeAnatomicalPivotFromLandmarks(lm: FaceLandmarks): Point2D {
  const eyeMidX = (lm.leftEye.x + lm.rightEye.x) * 0.5;
  const eyeMidY = (lm.leftEye.y + lm.rightEye.y) * 0.5;
  const mouthMidX = (lm.mouthLeft.x + lm.mouthRight.x) * 0.5;
  const eyeSpan = Math.max(
    40,
    Math.hypot(lm.rightEye.x - lm.leftEye.x, lm.rightEye.y - lm.leftEye.y)
  );
  const faceH = Math.max(50, lm.chinBottom.y - eyeMidY, eyeSpan * 0.85);
  const perspYaw = lm.mouthPerspective?.enabled ? lm.mouthPerspective.yawDeg ?? 0 : 0;
  const yawSin = Math.abs(perspYaw) >= 6 ? Math.sin((perspYaw * Math.PI) / 180) : 0;
  const rawPivotX = (eyeMidX + mouthMidX) * 0.5 - yawSin * eyeSpan * 0.24;
  const jawAngleY =
    lm.chinJawLeft && lm.chinJawRight
      ? (lm.chinJawLeft.y + lm.chinJawRight.y) * 0.5
      : lm.chinBottom.y - faceH * 0.14;
  const desiredY = lm.chinBottom.y * 0.45 + jawAngleY * 0.55;
  const rawPivotY = clamp(desiredY, eyeMidY + faceH * 0.45, lm.chinBottom.y - 4);
  return {
    x: round1(clamp(rawPivotX, 0, 1000)),
    y: round1(clamp(rawPivotY, 0, 980)),
  };
}

/**
 * Derive a generous default 3D head sphere (0..1000 coords) covering the full
 * face, ears, crown, and hair anchors so nothing clips when the user activates
 * manual 3D sphere fitting.
 */
export function autoFitHeadSphereFromLandmarks(lm: FaceLandmarks): HeadSphereConfig {
  const eyeMidX = (lm.leftEye.x + lm.rightEye.x) * 0.5;
  const eyeMidY = (lm.leftEye.y + lm.rightEye.y) * 0.5;
  const eyeSpan = Math.max(40, Math.hypot(lm.rightEye.x - lm.leftEye.x, lm.rightEye.y - lm.leftEye.y));
  const faceH = Math.max(50, lm.chinBottom.y - eyeMidY, eyeSpan * 0.85);

  let minX = Math.min(lm.leftEye.x, lm.rightEye.x, lm.mouthLeft.x, lm.mouthRight.x) - eyeSpan * 0.98;
  let maxX = Math.max(lm.leftEye.x, lm.rightEye.x, lm.mouthLeft.x, lm.mouthRight.x) + eyeSpan * 0.98;
  let minY = eyeMidY - faceH * 1.32;
  let maxY = lm.chinBottom.y + faceH * 0.08;

  const includePt = (p?: Point2D | null, padX = 0, padTop = 0, padBot = 0) => {
    if (!p || !Number.isFinite(p.x) || !Number.isFinite(p.y)) return;
    if (p.x - padX < minX) minX = p.x - padX;
    if (p.x + padX > maxX) maxX = p.x + padX;
    if (p.y - padTop < minY) minY = p.y - padTop;
    if (p.y + padBot > maxY) maxY = p.y + padBot;
  };

  // Expand to wrap any placed face/hair contour points.
  const margin = Math.max(14, lm.faceRigidMargin ?? 14);
  includePt(lm.faceTop, margin, margin * 1.2, 0);
  includePt(lm.faceTempleLeft, margin * 1.2, 0, 0);
  includePt(lm.faceTempleRight, margin * 1.2, 0, 0);
  includePt(lm.faceCheekLeft, margin * 1.2, 0, 0);
  includePt(lm.faceCheekRight, margin * 1.2, 0, 0);
  includePt(lm.chinJawLeft, margin, 0, 0);
  includePt(lm.chinJawRight, margin, 0, 0);
  includePt(lm.chinBottom, 0, 0, 10);
  if (lm.faceExtra) {
    for (const p of lm.faceExtra) includePt(p, margin, 0, 0);
  }
  includePt(lm.hairTop, margin, margin * 1.5, 0);
  includePt(lm.hairLeft, margin * 1.5, 0, 0);
  includePt(lm.hairRight, margin * 1.5, 0, 0);
  includePt(lm.hairTipLeft, margin, 0, 0);
  includePt(lm.hairTipRight, margin, 0, 0);
  if (lm.hairExtra) {
    for (const p of lm.hairExtra) includePt(p, margin, 0, 0);
  }

  minX = clamp(minX, 0, 960);
  maxX = clamp(maxX, minX + 60, 1000);
  minY = clamp(minY, 0, 940);
  maxY = clamp(maxY, minY + 70, 1000);

  const cx = round1((minX + maxX) * 0.5);
  const cy = round1((minY + maxY) * 0.5);
  const rx = round1(clamp((maxX - minX) * 0.5, 36, 495));
  const ry = round1(clamp((maxY - minY) * 0.5, 42, 495));

  const pivot = computeAnatomicalPivotFromLandmarks(lm);

  return {
    enabled: true,
    cx,
    cy,
    rx,
    ry,
    depthScale: DEFAULT_HEAD_SPHERE_DEPTH,
    pivotX: pivot.x,
    pivotY: pivot.y,
    featherPx: DEFAULT_HEAD_SPHERE_FEATHER,
    maskMode: 'sphere',
  };
}
