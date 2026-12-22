// Frame stage: 2D neck articulation for the non-3D head path.
// See headArticulation2D.ts for the model and why it exists.

import type { BodyRigState, ExternalMotionDriveFrame, EvaluatedRigAnimation, FaceLandmarks } from '../../../core/types';
import type { OcularFrameState } from '../ocularExpression';
import type { CachedMouthGeometry } from './types';
import { resolveRawHeadDrive } from './headPose';
import {
  applyHeadArticulation2D,
  computeArticulationBand,
  computeArticulationPivot,
  createArticulationSmoother,
  hasOpaqueBackground,
  mapHeadDrive,
  smoothArticulation,
} from './headArticulation2D';

const _smoother = createArticulationSmoother();

/** Forget the smoothed pose (call when the timeline is replaced or the preview is torn down). */
export function resetHeadArticulation2D(): void {
  Object.assign(_smoother, createArticulationSmoother());
}

export interface HeadArticulationFrame {
  outCtx: CanvasRenderingContext2D;
  width: number;
  height: number;
  landmarks: FaceLandmarks;
  timeSec: number;
  editingAnchors: boolean;
  /** True when the 3D head layer already moves the head this frame. */
  use3DSphere: boolean;
  allowEyeOverlay: boolean;
  activeOcular: OcularFrameState | null;
  evaluatedAnimation: EvaluatedRigAnimation | null | undefined;
  externalMotionDrive: ExternalMotionDriveFrame | null | undefined;
  effIsLive: boolean;
  cg: CachedMouthGeometry;
  chin: CachedMouthGeometry['chin'];
  le: CachedMouthGeometry['le'];
  re: CachedMouthGeometry['re'];
  mouthCenterX: number;
  throat: CachedMouthGeometry['throat'];
  bodyRig: BodyRigState | null | undefined;
  perspEnabled: boolean;
  perspYawDeg: number;
  chinSpan: number;
  size: number;
  sourcePixels: ArrayLike<number> | null | undefined;
  /** 0 disables; 1 = calibrated strength; max 1.5. */
  gain: number;
}

/**
 * Bend the head about the neck by the ocular/animation head drive. Runs after the
 * subject is composited (so eyes, mouth and brows move with the head) and before
 * the front-of-torso arms. Does nothing when the 3D head layer is active, in the
 * editor, or when the drive is below visibility.
 */
export function renderHeadArticulation2D(f: HeadArticulationFrame): void {
  const hsEnabled = Boolean(f.landmarks.headSphere?.enabled);
  const active = !f.use3DSphere && !hsEnabled && !f.editingAnchors && f.allowEyeOverlay && f.gain > 0;

  // Keep the smoother's clock running even when idle, so re-enabling never eases from a stale pose.
  const drive = active
    ? resolveRawHeadDrive({
        activeOcular: f.activeOcular,
        evaluatedAnimation: f.evaluatedAnimation,
        externalMotionDrive: f.externalMotionDrive,
        effIsLive: f.effIsLive,
      })
    : { yaw: 0, pitch: 0, roll: 0 };
  const target = mapHeadDrive(
    drive,
    { eyeSpan: f.cg.eyeSpan, chinSpan: f.chinSpan, size: f.size },
    f.gain
  );
  const params = smoothArticulation(_smoother, target, f.timeSec);
  if (!active) return;

  const hs = f.landmarks.headSphere;
  const effYawDeg = f.perspEnabled
    ? f.perspYawDeg
    : Math.abs(f.cg.autoEstYawDeg) >= 22
      ? f.cg.autoEstYawDeg
      : 0;
  const pivot = computeArticulationPivot({
    width: f.width,
    height: f.height,
    le: f.le,
    re: f.re,
    chin: f.chin,
    mouthCenterX: f.mouthCenterX,
    throat: f.throat,
    rigNeckX: f.bodyRig?.anchors.neck ? f.bodyRig.anchors.neck.x : null,
    eyeSpan: f.cg.eyeSpan,
    profileYawDeg: effYawDeg,
    pivotXOverride: hs?.pivotX ?? null,
    pivotYOverride: hs?.pivotY ?? null,
  });
  const band = computeArticulationBand(pivot.y, f.chin.y, pivot.faceH, f.height);
  if (!band) return;

  applyHeadArticulation2D({
    ctx: f.outCtx,
    pivot,
    band,
    params,
    opaqueBackground: hasOpaqueBackground(f.sourcePixels, f.width, f.height),
  });
}
