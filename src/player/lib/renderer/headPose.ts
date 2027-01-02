// Head pose driven by a true 3D rigid textured sphere (`./headSphere3D`).
//
// All legacy 2D pixel lattice head warping (`applyHeadPoseWarp` /
// `getHeadRigidHull` / fake 2D affine parallax) has been removed.
// This module resolves the smoothed, portrait-safe 3D rotation angles
// (yaw, pitch, roll), the 3D sphere/ellipsoid geometry enclosing the head and
// hair, and the cached head mask + background-without-head patch.

import { getThroatConfigFast } from '../../../core/anchorStorage';
import { getChinProtectMaskRaster } from './chinProtectMask';
import { smoothstep } from './math';
import { applyThroatMicroWarp } from './warp';
import { applyCombinedPoseBudget, computeHeadSafeLimits, softSaturateRange } from './headProxy';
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
  output?: CanvasRenderingContext2D;
  chestRoll?: number;
  chestLift?: number;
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
const poses = new WeakMap<CanvasRenderingContext2D, ReturnType<typeof createPortraitPose>>();

export function resolveRestingHeadSphereGeometry(
  frame: Pick<
    HeadPoseContext,
    | 'width'
    | 'height'
    | 'landmarks'
    | 'bodyRig'
    | 'cg'
    | 'chin'
    | 'le'
    | 'mouthCenterX'
    | 'perspEnabled'
    | 'perspYawDeg'
    | 're'
    | 'throat'
  >
): { sphere: HeadSphereGeometry; facePolyXY: Float32Array; facePolyCount: number; faceContourActiveFlag: boolean; faceRigidMarginPx: number; hairPolyXY: Float32Array; hairPolyCount: number; hairContourActiveFlag: boolean; faceHHead: number } {
  const {
    width,
    height,
    landmarks,
    bodyRig,
    cg,
    chin,
    le,
    mouthCenterX,
    perspEnabled,
    perspYawDeg,
    re,
    throat,
  } = frame;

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
  let neckPivotX = headCx - perspHeadSin * faceHHead * 0.28;
  // Default C1 / lower-jaw-angle skull-base hinge height (keeps chin from floating during pitch).
  const jawAngleY =
    landmarks.chinJawLeft && landmarks.chinJawRight
      ? ((landmarks.chinJawLeft.y + landmarks.chinJawRight.y) * 0.5 * height) / 1000
      : chin.y - faceHHead * 0.14;
  const desiredPivotY = chin.y * 0.45 + jawAngleY * 0.55;
  let neckPivotY = Math.max(
    eyeMidYHead + faceHHead * 0.45,
    Math.min(chin.y - 4, desiredPivotY)
  );
  if (bodyRig?.anchors.neck) {
    const rigNx = (bodyRig.anchors.neck.x / 1000) * width;
    neckPivotX = neckPivotX * (0.48 + 0.22 * absHeadSin) + rigNx * (0.52 - 0.22 * absHeadSin);
  } else if (throat) {
    neckPivotX = neckPivotX * (0.65 + 0.15 * absHeadSin) + throat.x * (0.35 - 0.15 * absHeadSin);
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

  return {
    sphere,
    facePolyXY,
    facePolyCount,
    faceContourActiveFlag,
    faceRigidMarginPx,
    hairPolyXY,
    hairPolyCount,
    hairContourActiveFlag,
    faceHHead,
  };
}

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
    editingAnchors,
    headTurnDebug,
    activeOcular,
    allowEyeOverlay,
    cg,
    chin,
    ctx,
    effIsLive,
    externalMotionDrive,
    evaluatedAnimation,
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

  const output = frame.output ?? ctx;
  let state = poses.get(output);
  if (!state || state.source !== sourceCanvas || !poseActiveInput || !sourcePixels) {
    state = createPortraitPose(sourceCanvas);
    poses.set(output, state);
  }
  const _headPoseLatch = state.latch;
  const follow = poseActiveInput && !htd && !editingAnchors;
  const sm = smoothHeadPose(
    state, follow ? frame.chestRoll ?? 0 : 0, follow ? frame.chestLift ?? 0 : 0,
    poseActiveInput ? rawHeadPitch : 0,
    poseActiveInput ? rawHeadYaw : 0,
    poseActiveInput ? rawHeadRoll : 0,
    timeSec
  );

  // Keep portrait-aware safe bounds so a single photo never rotates around
  // into missing backside geometry.
  const portraitYawDeg = Math.abs(cg.autoEstYawDeg) >= 8 ? cg.autoEstYawDeg : 0;
  const safe = computeHeadSafeLimits(portraitYawDeg);
  const satPitch = softSaturateRange(sm.pitch + (follow ? sm.nod : 0), safe.pitchMin, safe.pitchMax);
  const satYaw = softSaturateRange(sm.yaw, safe.yawMin, safe.yawMax);
  const satRoll = softSaturateRange(sm.roll + (follow ? sm.lean : 0), safe.rollMin, safe.rollMax);
  // Corner-of-the-box poses (all axes near limit) over-stretch the fusion;
  // ease the whole pose back to the combined ellipsoid budget.
  const budgeted = applyCombinedPoseBudget(satYaw, satPitch, satRoll);
  const headPitchC = budgeted.pitch;
  const headYawC = budgeted.yaw;
  const headRollC = budgeted.roll;

  // Hysteresis latch for the 2D<->3D composite switch. Speaking micro-motion
  // (beat nods, physiology noise <0.5 deg) crosses a single small threshold
  // back and forth near neutral, and each crossing swaps the whole head
  // composite path (base portrait vs 3D mesh + erased wedge), which reads
  // as head-edge flicker frame to frame. Enter 3D at a clearly nonzero pose,
  // leave only when the pose is essentially identity for a sustained beat;
  // while latched, near-identity poses still render through the mesh so the
  // silhouette/edge treatment never toggles.
  const poseMag = Math.max(Math.abs(headPitchC), Math.abs(headYawC), Math.abs(headRollC) * 1.5);
  if (!rigidHeadEnabled || !poseActiveInput || !sourcePixels) {
    _headPoseLatch.active = false;
    _headPoseLatch.quietSince = -1;
  } else if (!_headPoseLatch.active) {
    if (poseMag > 0.004) { _headPoseLatch.active = true; _headPoseLatch.quietSince = -1; }
  } else if (poseMag < 0.0006) {
    if (_headPoseLatch.quietSince < 0) _headPoseLatch.quietSince = timeSec;
    else if (timeSec - _headPoseLatch.quietSince > 0.6) {
      _headPoseLatch.active = false;
      _headPoseLatch.quietSince = -1;
    }
  } else {
    _headPoseLatch.quietSince = -1;
  }
  const hasHeadPose =
    rigidHeadEnabled && poseActiveInput && Boolean(sourcePixels) && _headPoseLatch.active;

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

  const {
    sphere,
    facePolyXY,
    facePolyCount,
    faceContourActiveFlag,
    faceRigidMarginPx,
    hairPolyXY,
    hairPolyCount,
    hairContourActiveFlag,
    faceHHead,
  } = resolveRestingHeadSphereGeometry(frame);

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

  const poseMag = pose.hasHeadPose
    ? Math.hypot(pose.yaw, pose.pitch) + Math.abs(pose.roll) * 0.7
    : 0;
  // Neck stays completely stationary on head turns: keep throat anchor unshifted and
  // fade out speech throat micro-motion immediately as soon as any rotation begins.
  const throatTurnFade = pose.hasHeadPose ? 1 - smoothstep(0.002, 0.025, poseMag) : 1;
  if (throatTurnFade <= 0.01) {
    return;
  }

  const eyeMidYHead = (le.y + re.y) * 0.5;
  const faceHHead = Math.max(36, chin.y - eyeMidYHead, cg.eyeSpan * 0.85);

  if (throatTurnFade < 0.999) {
    ctx.save();
    ctx.globalAlpha *= throatTurnFade;
  }
  applyThroatMicroWarp(
    ctx,
    sourcePixels,
    width,
    height,
    throat.x,
    throat.y,
    chin.y,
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
    timeSec,
    getChinProtectMaskRaster(landmarks)
  );
  if (throatTurnFade < 0.999) {
    ctx.restore();
  }
}

export function createPortraitPose(source: HTMLCanvasElement) {
  return { source, pitch: 0, yaw: 0, roll: 0, t: NaN, chest: 0, lift: 0, lean: 0, nod: 0,
    latch: { active: false, quietSince: -1 } };
}

export function smoothHeadPose(s: ReturnType<typeof createPortraitPose>, chest: number, lift: number,
  pitch: number, yaw: number, roll: number, timeSec: number) {
  const dt = timeSec - s.t;
  if (!Number.isFinite(dt) || dt < 0 || dt > 0.5) {
    s.pitch = pitch; s.yaw = yaw; s.roll = roll; s.t = timeSec;
    s.chest = chest; s.lift = lift; s.lean = s.nod = 0;
    s.latch.active = false; s.latch.quietSince = -1;
    return s;
  }
  if (Math.abs(dt) <= 0.0005) return s; // same frame, another render target
  // The canvas already carries the torso. Only its transient lag belongs on the skull.
  const b = 1 - Math.exp(-dt / 0.105);
  s.chest += (chest - s.chest) * b;
  s.lift += (lift - s.lift) * b;
  s.lean = Math.max(-0.035, Math.min(0.035, (s.chest - chest) * 0.7));
  s.nod = Math.max(-0.024, Math.min(0.024, (lift - s.lift) * 1.6));
  const a = 1 - Math.exp(-dt / 0.055);
  s.pitch += (pitch - s.pitch) * a;
  s.yaw += (yaw - s.yaw) * a;
  s.roll += (roll - s.roll) * a;
  s.t = timeSec;
  return s;
}
