// Finishing overlays: mesh-deform debug overlays, head-affine restore,
// deferred front-of-torso arms, avatar VFX and body skeleton/wireframe.
// Moved verbatim from renderLipSyncFrame; behaviour unchanged.

import { renderBodyMeshWireframeOverlay } from '../bodyRigEngine';
import { buildFaceRigWire, type FaceRigDeformState, type FaceRigMesh } from '../faceRigMesh';
import { _meshBrowLeft, _meshBrowRight } from './eye';
import { drawBrowDeformMeshOverlay, drawEyeDeformMeshOverlay, drawMouthJawCheekDeformMesh, renderAvatarVfx, renderLiveBodySkeletonOverlay } from './vfx';
import type { CachedMouthGeometry, RenderFrameParams, SideArmPart } from './types';
import type { AvatarExpression, AvatarVfxMode, BodyRigState, EyebrowConfig, FaceLandmarks } from '../../../core/types';
import type { OcularFrameState } from '../ocularExpression';
import type { BodySegRigCache, evaluateLiveBodyPose } from '../bodyRigEngine';
import type { ApplyHeadAffine } from './headPose';
import type { RenderLbsSide } from './bodyComposite';

export interface FinishOverlaysContext {
  outCtx: CanvasRenderingContext2D;
  width: number;
  height: number;
  landmarks: FaceLandmarks;
  timeSec: number;
  isLive: boolean;
  skinLuminance: number;
  expression: AvatarExpression;
  browLidCoupling: number;
  vfxMode: AvatarVfxMode;
  bodyRig: BodyRigState | null | undefined;
  bodySegCache: BodySegRigCache | null | undefined;
  showBodySkeletonOverlay: boolean;
  editingAnchors: boolean;
  previewMaxEyelidClosure: boolean;
  showMeshDeformOverlay: boolean;
  faceRigWire: RenderFrameParams['faceRigWire'];
  activeOcular: OcularFrameState | null;
  applyHeadAffineToCtx: ApplyHeadAffine;
  browCfg: EyebrowConfig;
  cg: CachedMouthGeometry;
  chin: CachedMouthGeometry['chin'];
  ctx: CanvasRenderingContext2D;
  effExpression: AvatarExpression;
  effEyebrowRaise: number;
  effIsLive: boolean;
  effOcularInput: OcularFrameState | null | undefined;
  hasHeadPose: boolean;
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

/** Debug overlays, deferred arms, VFX and skeleton overlays; restores the head affine. */
export function renderFinishOverlays(frame: FinishOverlaysContext): void {
  const { outCtx, width, height, landmarks, timeSec, isLive, skinLuminance, expression, browLidCoupling, vfxMode, bodyRig, bodySegCache, showBodySkeletonOverlay, editingAnchors, previewMaxEyelidClosure, showMeshDeformOverlay, faceRigWire, activeOcular, applyHeadAffineToCtx, browCfg, cg, chin, ctx, effExpression, effEyebrowRaise, effIsLive, effOcularInput, hasHeadPose, hasManualIkOrExternal, le, leBot, leInner, leOuter, leTop, mouthCenterX, mouthCenterY, openness, pendingFallbackLeftAngle, pendingFallbackLeftLift, pendingFallbackLeftPart, pendingFallbackLeftWave, pendingFallbackRightAngle, pendingFallbackRightLift, pendingFallbackRightPart, pendingFallbackRightWave, re, reBot, reInner, reOuter, reTop, renderLbsSideRef, size, solvedBody } = frame;
  if (showMeshDeformOverlay) {
    drawMouthJawCheekDeformMesh(ctx, cg);
    drawEyeDeformMeshOverlay(
      ctx,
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
      ctx,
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
    drawBrowDeformMeshOverlay(ctx, cg, size, true, browCfg, _meshBrowLeft);
    drawBrowDeformMeshOverlay(ctx, cg, size, false, browCfg, _meshBrowRight);
    if (faceRigWire) {
      drawFaceRigWireOverlay(ctx, size, faceRigWire.mesh, faceRigWire.state);
    }
  }

  if (hasHeadPose) {
    ctx.restore();
  }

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

  if (hasHeadPose) {
    outCtx.save();
    applyHeadAffineToCtx(outCtx);
  }
  renderAvatarVfx(
    outCtx,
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
    skinLuminance
  );
  if (hasHeadPose) {
    outCtx.restore();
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
 * Visual-only overlay; never touches avatar pixels. Ports the local full-face-rig
 * branch's visualization to the modular renderer.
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
