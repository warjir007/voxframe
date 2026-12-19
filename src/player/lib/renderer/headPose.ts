// Head pose driven by a true 3D rigid textured sphere (`./headSphere3D`).
//
// All legacy 2D pixel lattice head warping (`applyHeadPoseWarp` /
// `getHeadRigidHull` / fake 2D affine parallax) has been removed.
// This module resolves the smoothed, portrait-safe 3D rotation angles
// (yaw, pitch, roll), the 3D sphere/ellipsoid geometry enclosing the head and
// hair, and the cached head mask + background-without-head patch.

import { getThroatConfigFast } from '../../../core/anchorStorage';
import { smoothstep } from './math';
import { applyThroatMicroWarp } from './warp';
import { computeHeadSafeLimits, softSaturateRange } from './headProxy';
import { buildHeadContourPolygons } from './contour';
import {
  clearBaseHeadRegion,
  computeHeadSphereGeometry,
  getHeadLayerCache,
  type HeadLayerCache,
  type HeadSphereGeometry,
} from './headSphere3D';
import type { CachedMouthGeometry, RenderFrameParams } from './types';
import type { BodyRigState, EvaluatedRigAnimation, ExternalMotionDriveFrame, FaceLandmarks, HeartbeatState } from '../../../core/types';
import type { OcularFrameState } from '../ocularExpression';

/** Kept as a no-op signature for callers that previously pushed a 2D head affine. */
export type ApplyHeadAffine = (targetCtx: CanvasRenderingContext2D) => void;

export interface HeadPoseContext {
  sourceCanvas: HTMLCanvasElement;
  sourcePixels: Uint8ClampedArray | undefined;
  width: number;
  height: number;
  landmarks: FaceLandmarks;
  peakHz: number;
  timeSec: number;
  isLive: boolean;
  heartbeat: HeartbeatState | null | undefined;
  bodyRig: BodyRigState | null | undefined;
  externalMotionDrive: ExternalMotionDriveFrame | null | undefined;
  evaluatedAnimation: EvaluatedRigAnimation | null;
  editingAnchors: boolean;
  headTurnDebug: RenderFrameParams['headTurnDebug'];
  activeOcular: OcularFrameState | null;
  allowEyeOverlay: boolean;
  cg: CachedMouthGeometry;
  chin: CachedMouthGeometry['chin'];
  ctx: CanvasRenderingContext2D;
  effIsLive: boolean;
  hasManualOralPose: boolean;
  labiodental: number;
  le: CachedMouthGeometry['le'];
  lipPress: number;
  mouthCenterX: number;
  mouthWidth: number;
  openness: number;
  perspEnabled: boolean;
  perspYawDeg: number;
  re: CachedMouthGeometry['re'];
  throat: CachedMouthGeometry['throat'];
}

export interface HeadPoseResolved {
  hasHeadPose: boolean;
  yaw: number;
  pitch: number;
  roll: number;
  sphere: HeadSphereGeometry | null;
  layerCache: HeadLayerCache | null;
  applyHeadAffineToCtx: ApplyHeadAffine;
}

const NOOP_AFFINE: ApplyHeadAffine = () => {};

/**
 * Resolve the smoothed 3D rigid head rotation & sphere geometry for this frame.
 * When active (`hasHeadPose === true`), also clears/inpaints the static rest-pose
 * head region on the base canvas so turning never exposes a ghost double head.
 */
export function resolveHeadPose(frame: HeadPoseContext): HeadPoseResolved {
  const {
    sourceCanvas,
    sourcePixels,
    width,
    height,
    landmarks,
    timeSec,
    bodyRig,
    externalMotionDrive,
    evaluatedAnimation,
    editingAnchors,
    headTurnDebug,
    activeOcular,
    allowEyeOverlay,
    cg,
    chin,
    ctx,
    effIsLive,
    le,
    mouthCenterX,
    perspEnabled,
    perspYawDeg,
    re,
    throat,
  } = frame;

  const animHeadPitch = evaluatedAnimation?.active ? evaluatedAnimation.headPitch : 0;
  const animHeadYaw = evaluatedAnimation?.active ? evaluatedAnimation.headYaw : 0;
  const animHeadRoll = evaluatedAnimation?.active ? evaluatedAnimation.headRollRad : 0;
  const htd = headTurnDebug;
  const htdPitch = htd ? htd.pitch * 1.05 : 0;
  const htdYaw = htd ? htd.yaw * 0.92 : 0;
  const htdRoll = htd ? htd.rollRad : 0;
  const rawHeadPitch = (activeOcular ? (activeOcular.headPitch ?? 0) : 0) + animHeadPitch + htdPitch;
  const rawHeadYaw = (activeOcular ? (activeOcular.headYaw ?? 0) : 0) + animHeadYaw + htdYaw;
  const rawHeadRoll =
    (activeOcular ? (activeOcular.headTiltRad ?? 0) : 0) +
    animHeadRoll +
    (effIsLive && externalMotionDrive?.headTiltRad ? externalMotionDrive.headTiltRad : 0) +
    htdRoll;

  const rigidHeadEnabled = Boolean(landmarks.headSphere?.enabled);
  const htdActive = Boolean(htd && (htd.yaw !== 0 || htd.pitch !== 0 || htd.rollRad !== 0));
  const poseActiveInput =
    rigidHeadEnabled &&
    (!editingAnchors || htdActive) &&
    (allowEyeOverlay || htdActive);

  // Temporal smoothing (critically-damped style, tau~55ms).
  const sm = smoothHeadPose(
    poseActiveInput ? rawHeadPitch : 0,
    poseActiveInput ? rawHeadYaw : 0,
    poseActiveInput ? rawHeadRoll : 0,
    timeSec
  );

  // Keep portrait-aware safe bounds so a single photo never rotates around
  // into missing backside geometry.
  const portraitYawDeg = Math.abs(cg.autoEstYawDeg) >= 8 ? cg.autoEstYawDeg : 0;
  // A generated back-of-head texture relaxes the single-photo geometry limit.
  const hasCompletedBack = Boolean(
    landmarks.headSphere?.enabled && landmarks.headSphere.meshData?.completedHeadDataUrl
  );
  const safe = computeHeadSafeLimits(portraitYawDeg, { completedBack: hasCompletedBack });
  const headPitchC = softSaturateRange(sm.pitch, safe.pitchMin, safe.pitchMax);
  const headYawC = softSaturateRange(sm.yaw, safe.yawMin, safe.yawMax);
  const headRollC = softSaturateRange(sm.roll, safe.rollMin, safe.rollMax);

  const hasHeadPose =
    rigidHeadEnabled &&
    poseActiveInput &&
    Boolean(sourcePixels) &&
    (Math.abs(headPitchC) > 0.0012 ||
      Math.abs(headYawC) > 0.0012 ||
      Math.abs(headRollC) > 0.0008);

  if (!hasHeadPose || !sourcePixels) {
    return {
      hasHeadPose: false,
      yaw: 0,
      pitch: 0,
      roll: 0,
      sphere: null,
      layerCache: null,
      applyHeadAffineToCtx: NOOP_AFFINE,
    };
  }

  const eyeMidXHead = (le.x + re.x) * 0.5;
  const eyeMidYHead = (le.y + re.y) * 0.5;
  const faceHHead = Math.max(36, chin.y - eyeMidYHead, cg.eyeSpan * 0.85);
  const effHeadProfileYawDeg = perspEnabled
    ? perspYawDeg
    : Math.abs(cg.autoEstYawDeg) >= 22
      ? cg.autoEstYawDeg
      : 0;
  const hasProfileYaw = Math.abs(effHeadProfileYawDeg) > 1;
  const perspHeadSin = hasProfileYaw ? Math.sin((effHeadProfileYawDeg * Math.PI) / 180) : 0;
  const absHeadSin = Math.abs(perspHeadSin);

  const headCx = (eyeMidXHead + mouthCenterX) * 0.5 - perspHeadSin * faceHHead * 0.14;
  const maxNeckPivotDrop = Math.max(8, faceHHead * (0.12 + 0.10 * absHeadSin));
  let neckPivotX = headCx - perspHeadSin * faceHHead * 0.36;
  let neckPivotY = Math.min(height * 0.94, chin.y + maxNeckPivotDrop * 0.72);
  if (bodyRig?.anchors.neck) {
    const rigNx = (bodyRig.anchors.neck.x / 1000) * width;
    const rigNy = (bodyRig.anchors.neck.y / 1000) * height;
    if (rigNy >= eyeMidYHead - faceHHead * 0.15 && rigNy <= chin.y + faceHHead * 1.15) {
      neckPivotX = neckPivotX * (0.42 + 0.22 * absHeadSin) + rigNx * (0.58 - 0.22 * absHeadSin);
      neckPivotY = Math.max(chin.y + 4, Math.min(chin.y + maxNeckPivotDrop, rigNy));
    }
  } else if (throat) {
    neckPivotX = neckPivotX * (0.65 + 0.15 * absHeadSin) + throat.x * (0.35 - 0.15 * absHeadSin);
    neckPivotY = Math.max(chin.y + 4, Math.min(chin.y + maxNeckPivotDrop, throat.y * 0.55 + chin.y * 0.45));
  }

  const {
    facePolyXY,
    facePolyCount,
    faceContourActiveFlag,
    faceRigidMarginPx,
    hairPolyXY,
    hairPolyCount,
    hairContourActiveFlag,
  } = buildHeadContourPolygons({ cg, landmarks, width, height });

  const sphere = computeHeadSphereGeometry({
    width,
    height,
    headCx,
    eyeMidY: eyeMidYHead,
    chinY: chin.y,
    faceH: faceHHead,
    eyeSpan: cg.eyeSpan,
    mouthCenterX,
    perspSin: perspHeadSin,
    neckPivotX,
    neckPivotY,
    facePolyXY,
    facePolyCount,
    faceContourActive: faceContourActiveFlag,
    faceRigidMarginPx,
    hairPolyXY,
    hairPolyCount,
    hairContourActive: hairContourActiveFlag,
    headSphere: landmarks.headSphere,
  });

  const layerCache = getHeadLayerCache(
    sourceCanvas,
    sourcePixels,
    width,
    height,
    landmarks,
    sphere,
    chin.y,
    faceHHead,
    facePolyXY,
    facePolyCount,
    faceContourActiveFlag,
    faceRigidMarginPx,
    hairPolyXY,
    hairPolyCount,
    hairContourActiveFlag
  );

  // Remove/inpaint the stationary rest-pose head from the base layer so turning
  // the 3D sphere never exposes a duplicate static head behind it.
  clearBaseHeadRegion(ctx, layerCache, width, height);

  return {
    hasHeadPose: true,
    yaw: headYawC,
    pitch: headPitchC,
    roll: headRollC,
    sphere,
    layerCache,
    applyHeadAffineToCtx: NOOP_AFFINE,
  };
}

/** Subtle larynx / throat micro-movement in stationary neck space below the 3D head sphere. */
export function renderThroatMicroLayer(
  frame: HeadPoseContext,
  pose: HeadPoseResolved
): void {
  const {
    sourcePixels,
    width,
    height,
    landmarks,
    peakHz,
    timeSec,
    isLive,
    heartbeat,
    editingAnchors,
    cg,
    chin,
    ctx,
    hasManualOralPose,
    labiodental,
    le,
    lipPress,
    mouthWidth,
    openness,
    re,
    throat,
  } = frame;

  const throatCfg = getThroatConfigFast(landmarks);
  if (
    !throatCfg.enabled ||
    throatCfg.intensity <= 0.004 ||
    !sourcePixels ||
    (editingAnchors && !isLive && !hasManualOralPose)
  ) {
    return;
  }

  const eyeMidYHead = (le.y + re.y) * 0.5;
  const faceHHead = Math.max(36, chin.y - eyeMidYHead, cg.eyeSpan * 0.85);
  const throatFollow = pose.hasHeadPose
    ? 1 - smoothstep(chin.y, chin.y + faceHHead * 0.28, throat.y)
    : 0;
  const followX = pose.hasHeadPose && pose.sphere ? Math.sin(pose.yaw) * pose.sphere.rz * 0.14 * throatFollow : 0;
  const followY = pose.hasHeadPose && pose.sphere ? -Math.sin(pose.pitch) * pose.sphere.rz * 0.14 * throatFollow : 0;

  applyThroatMicroWarp(
    ctx,
    sourcePixels,
    width,
    height,
    throat.x + followX,
    throat.y + followY,
    chin.y + followY,
    faceHHead,
    mouthWidth,
    throatCfg.intensity,
    throatCfg.radiusScale,
    throatCfg.submentalPull,
    throatCfg.pitchFollow,
    openness,
    lipPress,
    labiodental,
    peakHz,
    heartbeat ? heartbeat.breathPhase : Math.sin(timeSec * 1.38),
    timeSec
  );
}

const _poseSmooth = { pitch: 0, yaw: 0, roll: 0, t: -1, init: false };
function smoothHeadPose(pitch: number, yaw: number, roll: number, timeSec: number) {
  const s = _poseSmooth;
  if (!s.init || !Number.isFinite(timeSec)) {
    s.pitch = pitch; s.yaw = yaw; s.roll = roll; s.t = timeSec; s.init = true;
    return s;
  }
  const dt = timeSec - s.t;
  if (Math.abs(dt) <= 0.0005) return s; // same frame, another render target
  if (dt < -0.0005 || dt > 0.5) { // rewind / loop / seek / tab switch: snap
    s.pitch = pitch; s.yaw = yaw; s.roll = roll; s.t = timeSec;
    return s;
  }
  const a = 1 - Math.exp(-dt / 0.055);
  s.pitch += (pitch - s.pitch) * a;
  s.yaw += (yaw - s.yaw) * a;
  s.roll += (roll - s.roll) * a;
  s.t = timeSec;
  return s;
}

/**
 * Skinned neck band: the strip between the jaw and the collar follows a
 * fraction of the head rotation, fading to zero at the collar, so the rotating
 * 3D head and the stationary body never show a hard seam. Config-gated via
 * `headSphere.neckBandStrength` (0..1, default 0.55; 0 disables).
 */
export function renderNeckBandLayer(frame: HeadPoseContext, pose: HeadPoseResolved): void {
  const { ctx, sourcePixels, width, height, chin, le, re, cg, landmarks } = frame;
  if (!pose.hasHeadPose || !pose.sphere || !sourcePixels) return;
  const hs = landmarks.headSphere;
  const strength = hs?.enabled ? Math.max(0, Math.min(1, hs.neckBandStrength ?? 0.55)) : 0;
  if (strength <= 0.01) return;

  const faceH = Math.max(36, chin.y - (le.y + re.y) * 0.5, cg.eyeSpan * 0.85);
  const bandTop = chin.y - faceH * 0.05;
  const bandBot = Math.min(height - 2, chin.y + faceH * 0.34);
  if (bandBot <= bandTop + 2) return;

  const shiftX = Math.sin(pose.yaw) * pose.sphere.rz * 0.5;
  const shiftY = -Math.sin(pose.pitch) * pose.sphere.rz * 0.35;
  if (Math.abs(shiftX) < 0.3 && Math.abs(shiftY) < 0.3) return;

  const top = Math.max(0, Math.floor(bandTop));
  const bandH = Math.min(height - top, Math.ceil(bandBot) + 1 - top);
  if (bandH <= 1) return;

  const img = ctx.getImageData(0, top, width, bandH);
  const dst = img.data;
  const neckCx = pose.sphere.pivotX;
  const neckHalfW = Math.max(18, faceH * 0.5);
  const src = sourcePixels;
  for (let ry = 0; ry < bandH; ry++) {
    const ay = top + ry;
    const t = Math.max(0, Math.min(1, (ay - bandTop) / (bandBot - bandTop)));
    const g = t * t * (3 - 2 * t); // 0 at the jaw (full follow) -> 1 at the collar (static)
    const follow = (1 - g) * strength;
    const dx = shiftX * follow;
    const dy = shiftY * follow;
    const rowOff = ry * width;
    for (let x = 0; x < width; x++) {
      const corr = 1 - smoothstep(neckHalfW * 0.8, neckHalfW * 1.3, Math.abs(x - neckCx));
      const w = corr * follow * (1 - smoothstep(0.9, 1.0, t));
      if (w <= 0.004) continue;
      const pxy = (rowOff + x) * 4;
      const sx = Math.max(0, Math.min(width - 1, Math.round(x - dx)));
      const sy = Math.max(0, Math.min(height - 1, Math.round(ay - dy)));
      const sp = (sy * width + sx) * 4;
      dst[pxy] += (src[sp] - dst[pxy]) * w;
      dst[pxy + 1] += (src[sp + 1] - dst[pxy + 1]) * w;
      dst[pxy + 2] += (src[sp + 2] - dst[pxy + 2]) * w;
    }
  }
  ctx.putImageData(img, 0, top);
}
