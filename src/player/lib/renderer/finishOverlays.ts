// Finishing overlays: face mesh-deform debug overlays, face-attached VFX,
// deferred front-of-torso arms, and body skeleton/wireframe.
// When the 3D head sphere is active, `renderFaceDebugAndVfx` runs on the
// neutral head texture canvas so VFX and face wireframes rotate rigidly on
// the 3D sphere; `renderBodyOverlays` runs on outCtx after the sphere pass so
// raised arms/hands properly occlude the 3D head.

import { renderBodyMeshWireframeOverlay, renderBodyMuscleBindingOverlay } from '../bodyRigEngine';
import { buildFaceRigWire, type FaceRigDeformState, type FaceRigMesh } from '../faceRigMesh';
import { _meshBrowLeft, _meshBrowRight } from './eye';
import { drawBrowDeformMeshOverlay, drawEyeDeformMeshOverlay, drawMouthJawCheekDeformMesh, renderAvatarVfx, renderLiveBodySkeletonOverlay } from './vfx';
import type { CachedMouthGeometry, RenderFrameParams, SideArmPart } from './types';
import type { AvatarExpression, AvatarVfxMode, BodyRigState, EyebrowConfig, FaceLandmarks } from '../../../core/types';
import type { OcularFrameState } from '../ocularExpression';
import type { BodySegRigCache, evaluateLiveBodyPose } from '../bodyRigEngine';
import type { RenderLbsSide } from './bodyComposite';

export interface FinishOverlaysContext {
  outCtx: CanvasRenderingContext2D;
  faceCtx: CanvasRenderingContext2D;
  width: number;
  height: number;
  landmarks: FaceLandmarks;
  timeSec: number;
  isLive: boolean;
  skinLuminance: number;
  expression: AvatarExpression;
  browLidCoupling: number;
  vfxMode: AvatarVfxMode;
  blush?: number;
  blushAnimeLines?: boolean;
  bodyRig: BodyRigState | null | undefined;
  bodySegCache: BodySegRigCache | null | undefined;
  showBodySkeletonOverlay: boolean;
  editingAnchors: boolean;
  previewMaxEyelidClosure: boolean;
  showMeshDeformOverlay: boolean;
  showBodyMuscleOverlay?: boolean;
  activeBodyJointId?: string | null;
  faceRigWire: RenderFrameParams['faceRigWire'];
  activeOcular: OcularFrameState | null;
  browCfg: EyebrowConfig;
  cg: CachedMouthGeometry;
  chin: CachedMouthGeometry['chin'];
  effExpression: AvatarExpression;
  effEyebrowRaise: number;
  effIsLive: boolean;
  effOcularInput: OcularFrameState | null | undefined;
  hasManualIkOrExternal: boolean;
  le: CachedMouthGeometry['le'];
  leBot: CachedMouthGeometry['leBot'];
  leInner: CachedMouthGeometry['leInner'];
  leOuter: CachedMouthGeometry['leOuter'];
  leTop: CachedMouthGeometry['leTop'];
  mouthCenterX: number;
  mouthCenterY: number;
  openness: number;
  pendingFallbackLeftAngle: number;
  pendingFallbackLeftLift: number;
  pendingFallbackLeftPart: SideArmPart | null;
  pendingFallbackLeftWave: number;
  pendingFallbackRightAngle: number;
  pendingFallbackRightLift: number;
  pendingFallbackRightPart: SideArmPart | null;
  pendingFallbackRightWave: number;
  re: CachedMouthGeometry['re'];
  reBot: CachedMouthGeometry['reBot'];
  reInner: CachedMouthGeometry['reInner'];
  reOuter: CachedMouthGeometry['reOuter'];
  reTop: CachedMouthGeometry['reTop'];
  renderLbsSideRef: RenderLbsSide | null;
  size: number;
  solvedBody: ReturnType<typeof evaluateLiveBodyPose> | null;
}

/** Draw face-attached wireframe debug overlays and face VFX onto `faceCtx` (baked onto the 3D head sphere when rotated). */
export function renderFaceDebugAndVfx(frame: FinishOverlaysContext): void {
  const {
    faceCtx,
    width,
    height,
    landmarks,
    timeSec,
    skinLuminance,
    expression,
    browLidCoupling,
    vfxMode,
    editingAnchors,
    previewMaxEyelidClosure,
    showMeshDeformOverlay,
    faceRigWire,
    activeOcular,
    browCfg,
    cg,
    chin,
    effExpression,
    effEyebrowRaise,
    effIsLive,
    effOcularInput,
    le,
    leBot,
    leInner,
    leOuter,
    leTop,
    mouthCenterX,
    mouthCenterY,
    openness,
    re,
    reBot,
    reInner,
    reOuter,
    reTop,
    size,
  } = frame;

  if (showMeshDeformOverlay) {
    drawMouthJawCheekDeformMesh(faceCtx, cg);
    drawEyeDeformMeshOverlay(
      faceCtx,
      landmarks,
      cg,
      'left',
      width,
      height,
      size,
      activeOcular,
      effIsLive,
      editingAnchors,
      effExpression,
      effOcularInput,
      effEyebrowRaise,
      previewMaxEyelidClosure,
      browCfg,
      browLidCoupling
    );
    drawEyeDeformMeshOverlay(
      faceCtx,
      landmarks,
      cg,
      'right',
      width,
      height,
      size,
      activeOcular,
      effIsLive,
      editingAnchors,
      effExpression,
      effOcularInput,
      effEyebrowRaise,
      previewMaxEyelidClosure,
      browCfg,
      browLidCoupling
    );
    drawBrowDeformMeshOverlay(faceCtx, cg, size, true, browCfg, _meshBrowLeft);
    drawBrowDeformMeshOverlay(faceCtx, cg, size, false, browCfg, _meshBrowRight);
    if (faceRigWire) {
      drawFaceRigWireOverlay(faceCtx, size, faceRigWire.mesh, faceRigWire.state);
    }
  }

  renderAvatarVfx(
    faceCtx,
    vfxMode,
    expression,
    timeSec,
    mouthCenterX,
    mouthCenterY,
    le,
    re,
    chin,
    openness,
    { leInner, leOuter, leTop, leBot, reInner, reOuter, reTop, reBot },
    skinLuminance,
    frame.blush ?? 0,
    frame.blushAnimeLines ?? false,
    frame.activeOcular?.headYaw ?? 0
  );
}

/** Deferred front-of-torso arms, body wireframe, and body skeleton (drawn after the 3D head sphere). */
export function renderBodyFinishOverlays(frame: FinishOverlaysContext): void {
  const {
    outCtx,
    isLive,
    bodyRig,
    bodySegCache,
    showBodySkeletonOverlay,
    showMeshDeformOverlay,
    hasManualIkOrExternal,
    pendingFallbackLeftAngle,
    pendingFallbackLeftLift,
    pendingFallbackLeftPart,
    pendingFallbackLeftWave,
    pendingFallbackRightAngle,
    pendingFallbackRightLift,
    pendingFallbackRightPart,
    pendingFallbackRightWave,
    renderLbsSideRef,
    size,
    solvedBody,
  } = frame;

  if (renderLbsSideRef) {
    renderLbsSideRef(outCtx, 'left', 'front-of-torso');
    renderLbsSideRef(outCtx, 'right', 'front-of-torso');
  }

  if (pendingFallbackLeftPart) {
    outCtx.save();
    outCtx.translate(pendingFallbackLeftPart.pivotX, pendingFallbackLeftPart.pivotY - pendingFallbackLeftLift * 0.55);
    outCtx.rotate(pendingFallbackLeftAngle + pendingFallbackLeftWave * 0.28);
    outCtx.transform(1, -pendingFallbackLeftWave * 0.16, 0, 1, 0, 0);
    outCtx.drawImage(
      pendingFallbackLeftPart.armCutoutCanvas,
      pendingFallbackLeftPart.boxX - pendingFallbackLeftPart.pivotX,
      pendingFallbackLeftPart.boxY - pendingFallbackLeftPart.pivotY
    );
    outCtx.restore();
  }
  if (pendingFallbackRightPart) {
    outCtx.save();
    outCtx.translate(pendingFallbackRightPart.pivotX, pendingFallbackRightPart.pivotY - pendingFallbackRightLift * 0.55);
    outCtx.rotate(pendingFallbackRightAngle + pendingFallbackRightWave * 0.72);
    outCtx.transform(1, pendingFallbackRightWave * 0.32, 0, 1, 0, 0);
    outCtx.drawImage(
      pendingFallbackRightPart.armCutoutCanvas,
      pendingFallbackRightPart.boxX - pendingFallbackRightPart.pivotX,
      pendingFallbackRightPart.boxY - pendingFallbackRightPart.pivotY
    );
    outCtx.restore();
  }

  if (!isLive && frame.editingAnchors && frame.showBodyMuscleOverlay && bodyRig && bodySegCache && solvedBody) {
    renderBodyMuscleBindingOverlay(
      outCtx,
      bodyRig,
      solvedBody,
      bodySegCache,
      hasManualIkOrExternal,
      frame.activeBodyJointId ?? null
    );
  }

  if (showMeshDeformOverlay && bodyRig && bodySegCache && solvedBody) {
    renderBodyMeshWireframeOverlay(outCtx, bodyRig, solvedBody, bodySegCache, isLive || hasManualIkOrExternal);
  }

  if (showBodySkeletonOverlay && bodyRig && solvedBody) {
    renderLiveBodySkeletonOverlay(outCtx, size, bodyRig, solvedBody, bodySegCache ?? null);
  }
}

/**
 * Draw the unified full-face binding rig as a wireframe: faint rest lattice,
 * bright moved segments where anchors pulled the skin, and yellow handle dots.
 */
function drawFaceRigWireOverlay(
  ctx: CanvasRenderingContext2D,
  size: number,
  mesh: FaceRigMesh,
  state: FaceRigDeformState,
): void {
  const scale = size / 1000;
  const segs = buildFaceRigWire(mesh, state, 2);
  ctx.save();
  ctx.lineWidth = Math.max(0.7, size * 0.0016);
  ctx.lineCap = 'round';
  ctx.strokeStyle = 'rgba(56, 189, 248, 0.13)';
  ctx.beginPath();
  for (let i = 0; i < segs.length; i++) {
    const s = segs[i];
    if (s.active) continue;
    ctx.moveTo(s.ax * scale, s.ay * scale);
    ctx.lineTo(s.bx * scale, s.by * scale);
  }
  ctx.stroke();
  ctx.strokeStyle = 'rgba(34, 211, 238, 0.72)';
  ctx.beginPath();
  for (let i = 0; i < segs.length; i++) {
    const s = segs[i];
    if (!s.active) continue;
    ctx.moveTo(s.ax * scale, s.ay * scale);
    ctx.lineTo(s.bx * scale, s.by * scale);
  }
  ctx.stroke();
  ctx.fillStyle = 'rgba(250, 204, 21, 0.9)';
  for (let hi = 0; hi < mesh.handleCount; hi++) {
    const x = mesh.handleX[hi] * scale;
    const y = mesh.handleY[hi] * scale;
    ctx.beginPath();
    ctx.arc(x, y, Math.max(1.6, size * 0.0035), 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}
