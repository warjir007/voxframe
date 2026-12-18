// Head pose: neck-pivoted 2.5D head warp (with face/hair contour hulls
// from ./contour), throat micro-warp, and the head affine applied to
// subsequent face stages.
// Moved verbatim from renderLipSyncFrame; behaviour unchanged.
// NOTE: when a head pose is active this stage pushes ctx.save() + the head
// affine; the finishing-overlay stage restores it, as before.

import { getThroatConfigFast } from '../../../core/anchorStorage';
import { smoothstep } from './math';
import { drawHeadPoseLatticeOverlay } from './vfx';
import { applyHeadPoseWarp, applyThroatMicroWarp } from './warp';
import { computeHeadPoseTransform } from './headPoseTransform';
import {
  computeHeadProxyForeshorten,
  computeHeadSafeLimits,
  createHeadProxyGeometry,
  softSaturateRange,
} from './headProxy';
import type { CachedMouthGeometry, RenderFrameParams } from './types';
import type { BodyRigState, EvaluatedRigAnimation, ExternalMotionDriveFrame, FaceLandmarks, HeartbeatState } from '../../../core/types';
import type { OcularFrameState } from '../ocularExpression';
import { buildHeadContourPolygons } from './contour';

/** Applies the resolved head-pose affine to a canvas context. */
export type ApplyHeadAffine = (targetCtx: CanvasRenderingContext2D) => void;

export interface HeadPoseContext {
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
  showMeshDeformOverlay: boolean;
  activeOcular: OcularFrameState | null;
  allowEyeOverlay: boolean;
  cg: CachedMouthGeometry;
  chin: CachedMouthGeometry['chin'];
  ctx: CanvasRenderingContext2D;
  effIsLive: boolean;
  effScale: number;
  hasManualOralPose: boolean;
  isMiniature: boolean;
  labiodental: number;
  le: CachedMouthGeometry['le'];
  lipPress: number;
  mouthCenterX: number;
  mouthWidth: number;
  openness: number;
  perspEnabled: boolean;
  perspYawDeg: number;
  re: CachedMouthGeometry['re'];
  size: number;
  throat: CachedMouthGeometry['throat'];
}

export interface HeadPoseResult {
  hasHeadPose: boolean;
  applyHeadAffineToCtx: ApplyHeadAffine;
}

/** Warp the head/throat and, when active, leave the head affine pushed on ctx. */
export function renderHeadPose(frame: HeadPoseContext): HeadPoseResult {
  const { sourcePixels, width, height, landmarks, peakHz, timeSec, isLive, heartbeat, bodyRig, externalMotionDrive, evaluatedAnimation, editingAnchors, headTurnDebug, showMeshDeformOverlay, activeOcular, allowEyeOverlay, cg, chin, ctx, effIsLive, effScale, hasManualOralPose, isMiniature, labiodental, le, lipPress, mouthCenterX, mouthWidth, openness, perspEnabled, perspYawDeg, re, size, throat } = frame;
  // 1d. Neck-pivoted 2.5D Head Pose Warp (pitch up/down, yaw turn, roll tilt)
  const animHeadPitch = evaluatedAnimation?.active ? evaluatedAnimation.headPitch : 0;
  const animHeadYaw = evaluatedAnimation?.active ? evaluatedAnimation.headYaw : 0;
  const animHeadRoll = evaluatedAnimation?.active ? evaluatedAnimation.headRollRad : 0;
  const htd = headTurnDebug;
  const htdPitch = htd ? htd.pitch * 1.05 : 0; // wider nod travel (was 0.75)
  const htdYaw = htd ? htd.yaw * 0.85 : 0;
  const htdRoll = htd ? htd.rollRad : 0;
  const rawHeadPitch = (activeOcular ? (activeOcular.headPitch ?? 0) : 0) + animHeadPitch + htdPitch;
  const rawHeadYaw = (activeOcular ? (activeOcular.headYaw ?? 0) : 0) + animHeadYaw + htdYaw;
  const rawHeadRoll =
    (activeOcular ? (activeOcular.headTiltRad ?? 0) : 0) +
    animHeadRoll +
    (effIsLive && externalMotionDrive?.headTiltRad ? externalMotionDrive.headTiltRad : 0) +
    htdRoll;
  // An explicit head-turn debug pose (yaw/pitch/roll sliders) must drive the
  // head warp even while editing anchors, where allowEyeOverlay is otherwise
  // false. Without this the head-turn sliders appeared to do nothing in the
  // anchor editor.
  const htdActive = Boolean(htd && (htd.yaw !== 0 || htd.pitch !== 0 || htd.rollRad !== 0));
  const hasHeadPose =
    (!editingAnchors || htdActive) &&
    (allowEyeOverlay || htdActive) &&
    (Math.abs(rawHeadPitch) > 0.002 ||
      Math.abs(rawHeadYaw) > 0.002 ||
      Math.abs(rawHeadRoll) > 0.0008 ||
      htdActive);

  const eyeMidXHead = (le.x + re.x) * 0.5;
  const eyeMidYHead = (le.y + re.y) * 0.5;
  const faceHHead = Math.max(36, chin.y - eyeMidYHead, cg.eyeSpan * 0.85);
  const effHeadProfileYawDeg = perspEnabled
    ? perspYawDeg
    : Math.abs(cg.autoEstYawDeg) >= 22
      ? cg.autoEstYawDeg
      : 0;
  const hasProfileYaw = Math.abs(effHeadProfileYawDeg) > 1;
  const perspHeadYawRad = hasProfileYaw ? (effHeadProfileYawDeg * Math.PI) / 180 : 0;
  const perspHeadSin = hasProfileYaw ? Math.sin(perspHeadYawRad) : 0;
  const perspHeadCos = hasProfileYaw ? Math.cos(perspHeadYawRad) : 1;
  const absHeadSin = Math.abs(perspHeadSin);
  const absHeadCos = Math.abs(perspHeadCos);

  const headCx = (eyeMidXHead + mouthCenterX) * 0.5 - perspHeadSin * faceHHead * 0.22;
  const headCy = eyeMidYHead + faceHHead * 0.36;
  const maxNeckPivotDrop = Math.max(8, faceHHead * (0.10 + 0.11 * absHeadSin));
  let neckPivotX = headCx - perspHeadSin * faceHHead * 0.44;
  let neckPivotY = Math.min(height * 0.94, chin.y + maxNeckPivotDrop * 0.78);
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
  // Temporal smoothing (critically-damped style, tau~55ms): pose sources can
  // step between frames (gesture switches, debug sliders, landmark jitter);
  // unsmoothed steps read as the head tearing/popping. Same-timestamp calls
  // (preview + main) reuse the state instead of double-stepping.
  const sm = smoothHeadPose(rawHeadPitch, rawHeadYaw, rawHeadRoll, timeSec);
  // Portrait-aware safe range from the 3D head proxy. The source photo only
  // has valid geometry inside a small rotation envelope; beyond it the warp
  // would have to invent the far side. Frontal portraits get ~±28° yaw, a 3/4
  // portrait a little more room in its existing direction (total yaw capped at
  // ~44° from frontal) and can always turn back towards frontal. 0 stays in
  // range, so the photo remains the neutral pose. Soft (tanh) saturation keeps
  // the derivative continuous at the edge instead of creasing.
  const portraitYawDeg =
    Math.abs(cg.autoEstYawDeg) >= 8 ? cg.autoEstYawDeg : 0;
  const safe = computeHeadSafeLimits(portraitYawDeg);
  const headPitchC = softSaturateRange(sm.pitch, safe.pitchMin, safe.pitchMax);
  const headYawC = softSaturateRange(sm.yaw, safe.yawMin, safe.yawMax);
  const headRollC = softSaturateRange(sm.roll, safe.rollMin, safe.rollMax);
  // Ellipsoid proxy: supplies silhouette foreshortening for the 2D affine.
  const headProxy = createHeadProxyGeometry({
    headCx,
    headCy,
    eyeSpan: cg.eyeSpan,
    faceH: faceHHead,
  });
  const proxyScale = computeHeadProxyForeshorten(headProxy, headYawC, headPitchC);
  const { headTx, headTy, headSx, headSy, headRot, silFracX, silFracY } = computeHeadPoseTransform({
    yaw: headYawC,
    pitch: headPitchC,
    roll: headRollC,
    eyeSpan: cg.eyeSpan,
    chinSpan: cg.chinSpan,
    size,
    hasProfileYaw,
    perspHeadSin,
    absHeadSin,
    absHeadCos,
    proxyScaleX: proxyScale.scaleX,
    proxyScaleY: proxyScale.scaleY,
  });

  if (hasHeadPose && sourcePixels) {
    const {
      facePolyXY,
      facePolyCount,
      faceContourActiveFlag,
      faceRigidMarginPx,
      faceFeatherScale,
      hairPolyXY,
      hairPolyCount,
      hairContourActiveFlag,
    } = buildHeadContourPolygons({ cg, landmarks, width, height });

    if (isMiniature) {
      const cornerR = Math.max(16, Math.round(36 * effScale));
      ctx.save();
      ctx.beginPath();
      ctx.roundRect(0, 0, width, height, cornerR);
      ctx.clip();
    }
    applyHeadPoseWarp(
      ctx,
      sourcePixels,
      width,
      height,
      headCx,
      headCy,
      neckPivotX,
      neckPivotY,
      cg.eyeSpan,
      mouthWidth,
      chin.y,
      faceHHead,
      headTx,
      headTy,
      headSx,
      headSy,
      headRot,
      perspHeadSin,
      headYawC,
      headPitchC,
      facePolyXY,
      facePolyCount,
      faceContourActiveFlag,
      faceRigidMarginPx,
      faceFeatherScale,
      hairPolyXY,
      hairPolyCount,
      hairContourActiveFlag,
      silFracX,
      silFracY
    );
    if (showMeshDeformOverlay) {
      drawHeadPoseLatticeOverlay(ctx, width, height, 12);
    }
    if (isMiniature) {
      ctx.restore();
    }
  }

  // 1e. Subtle Larynx / Throat Micro-Movement (in stationary neck space before head affine)
  const throatCfg = getThroatConfigFast(landmarks);
  if (throatCfg.enabled && throatCfg.intensity > 0.004 && sourcePixels && (!editingAnchors || isLive || hasManualOralPose)) {
    const throatNeckFollow = hasHeadPose
      ? 1 - smoothstep(chin.y, chin.y + faceHHead * 0.28, throat.y)
      : 0;
    const effThroatX = throat.x + headTx * throatNeckFollow * 0.35;
    const effThroatY = throat.y + headTy * throatNeckFollow * 0.35;
    applyThroatMicroWarp(
      ctx,
      sourcePixels,
      width,
      height,
      effThroatX,
      effThroatY,
      chin.y + (hasHeadPose ? headTy * 0.55 : 0),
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

  const applyHeadAffineToCtx = (targetCtx: CanvasRenderingContext2D) => {
    targetCtx.translate(neckPivotX + headTx, neckPivotY + headTy);
    targetCtx.rotate(headRot);
    targetCtx.scale(headSx, headSy);
    targetCtx.translate(-neckPivotX, -neckPivotY);
  };

  if (hasHeadPose) {
    ctx.save();
    applyHeadAffineToCtx(ctx);
  }
  return { hasHeadPose, applyHeadAffineToCtx };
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
  if (dt < -0.0005 || dt > 0.5) { // rewind / loop / seek / tab switch: snap, don't freeze or swoop across the gap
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
