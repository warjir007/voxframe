// Body composite: global body transform, base portrait, limb/heartbeat
// warps, and rigged arms (LBS skinning + shoulder-lift fallback).
// Moved verbatim from renderLipSyncFrame; behaviour unchanged.
// NOTE: this stage pushes the global body transform with outCtx.save();
// the caller restores it after the photo-blink stage, as before.

import { evaluateLiveBodyPose, hasActiveHandJointAngles, inpaintArmRestFootprint, renderSkinnedArmAndHand } from '../bodyRigEngine';
import { SideArmPart } from './types';
import { applyBodyMotionWarp, applyChestBreathWarp } from './warp';
import type { ArmGestureRig, CachedMouthGeometry } from './types';
import type { BodyMotionConfig, BodyRigState, EvaluatedRigAnimation, ExternalMotionDriveFrame, GesturePoseState, HeartbeatState } from '../../../core/types';
import type { BodySegRigCache } from '../bodyRigEngine';

/** Deferred front-of-torso arm renderer produced by the body composite. */
export type RenderLbsSide = (
  targetCtx: CanvasRenderingContext2D,
  side: 'left' | 'right',
  layerFilter: 'behind-torso' | 'front-of-torso'
) => void;

export interface BodyCompositeContext {
  outCtx: CanvasRenderingContext2D;
  sourceCanvas: HTMLCanvasElement;
  sourcePixels: Uint8ClampedArray | undefined;
  width: number;
  height: number;
  timeSec: number;
  isLive: boolean;
  gesture: GesturePoseState | null | undefined;
  armRig: ArmGestureRig | undefined;
  bodyMotion: BodyMotionConfig | null | undefined;
  bodyRig: BodyRigState | null | undefined;
  bodySegCache: BodySegRigCache | null | undefined;
  externalMotionDrive: ExternalMotionDriveFrame | null | undefined;
  evaluatedAnimation: EvaluatedRigAnimation | null;
  editingAnchors: boolean;
  animSpineY: number;
  bodyFloatY: number;
  bodyScaleX: number;
  bodyScaleY: number;
  breatheY: number;
  chin: CachedMouthGeometry['chin'];
  chinSpan: number;
  ctx: CanvasRenderingContext2D;
  effScale: number;
  footPivotY: number;
  groundedShearX: number;
  hbActive: number;
  hbPulse: number;
  heartbeat: HeartbeatState | null | undefined;
  isBounceMode: boolean | undefined;
  isMacroCloseUp: boolean;
  isMiniature: boolean;
  le: CachedMouthGeometry['le'];
  mouthCenterX: number;
  mouthWidth: number;
  offY: number;
  openness: number;
  poseLeanY: number;
  re: CachedMouthGeometry['re'];
  speechBob: number;
  totalSwayX: number;
  totalTilt: number;
}

export interface BodyCompositeResult {
  solvedBody: ReturnType<typeof evaluateLiveBodyPose> | null;
  hasManualIkOrExternal: boolean;
  renderLbsSideRef: RenderLbsSide | null;
  pendingFallbackLeftPart: SideArmPart | null;
  pendingFallbackLeftAngle: number;
  pendingFallbackLeftLift: number;
  pendingFallbackLeftWave: number;
  pendingFallbackRightPart: SideArmPart | null;
  pendingFallbackRightAngle: number;
  pendingFallbackRightLift: number;
  pendingFallbackRightWave: number;
}

/** Draw the base portrait and body/arms under the global body transform (left pushed on the canvas state stack). */
export function renderBodyComposite(frame: BodyCompositeContext): BodyCompositeResult {
  const { outCtx, sourceCanvas, sourcePixels, width, height, timeSec, isLive, gesture, armRig, bodyMotion, bodyRig, bodySegCache, externalMotionDrive, evaluatedAnimation, editingAnchors, animSpineY, bodyFloatY, bodyScaleX, bodyScaleY, breatheY, chin, chinSpan, ctx, effScale, footPivotY, groundedShearX, hbActive, hbPulse, heartbeat, isBounceMode, isMacroCloseUp, isMiniature, le, mouthCenterX, mouthWidth, offY, openness, poseLeanY, re, speechBob, totalSwayX, totalTilt } = frame;
  const applyGlobalBodyTransform = (targetCtx: CanvasRenderingContext2D) => {
    const pivotX = width * 0.5;
    const effPivotY = footPivotY;

    if (isMacroCloseUp) {
      targetCtx.translate(
        pivotX + totalSwayX,
        effPivotY + breatheY + speechBob + poseLeanY + bodyFloatY + animSpineY + offY
      );
      targetCtx.rotate(totalTilt);
      targetCtx.scale(effScale * bodyScaleX, effScale * bodyScaleY);
      targetCtx.translate(-pivotX, -effPivotY);
      return;
    }

    // Grounded standing / miniature transform:
    // Anchor feet at (pivotX, effPivotY + offY) and apply lateral shear so upper body & head sway
    // left/right while feet remain planted on the ground without lifting or sliding.
    const verticalBounceY = isBounceMode ? bodyFloatY : 0;
    const breatheScaleY =
      1 -
      (breatheY + speechBob + (isBounceMode ? 0 : (poseLeanY + bodyFloatY + animSpineY) * 0.35)) /
        Math.max(240, effPivotY);

    targetCtx.translate(pivotX, effPivotY + verticalBounceY + animSpineY + offY);
    targetCtx.transform(1, 0, groundedShearX, 1, 0, 0);
    targetCtx.scale(effScale * bodyScaleX, effScale * bodyScaleY * breatheScaleY);
    targetCtx.translate(-pivotX, -effPivotY);
  };

  outCtx.save();
  if (!editingAnchors) {
    applyGlobalBodyTransform(outCtx);
  }

  // 1. Draw base portrait frame (already subject-isolated when transparent or custom bg is active)
  if (isMiniature) {
    const cornerR = Math.max(16, Math.round(36 * effScale));
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(0, 0, width, height, cornerR);
    ctx.clip();
    ctx.drawImage(sourceCanvas, 0, 0, width, height);
    ctx.restore();
  } else {
    ctx.drawImage(sourceCanvas, 0, 0, width, height);
  }

  // 1a. Optional limb / tentacle / appendage harmonic motion warp
  if (isLive && bodyMotion?.enabled && sourcePixels) {
    applyBodyMotionWarp(
      ctx,
      sourcePixels,
      width,
      height,
      le,
      re,
      chin,
      mouthWidth,
      openness,
      timeSec,
      bodyMotion
    );
  }

  // 1b. Breathing + heartbeat mesh-local displacement. The old
  // translucent scaled overlay (0.72 alpha ellipse) ghosted and showed
  // its boundary; the warp resamples source pixels with a smooth weight
  // field instead (breath-heartbeat plan §二).
  if (isLive && hbActive > 0.02 && heartbeat && sourcePixels) {
    applyChestBreathWarp(ctx, sourcePixels, width, height, chin, chinSpan, mouthCenterX, {
      breathLevel: (heartbeat.breathLevel ?? 0) * hbActive,
      shoulderLevel: (heartbeat.shoulderLevel ?? heartbeat.breathLevel ?? 0) * hbActive,
      chestDispPx: (heartbeat.chestDispPx ?? hbPulse * 0.45) * hbActive,
      neckPulse: (heartbeat.neckPulse ?? hbPulse * 0.35) * hbActive,
      deepBreath: Boolean(heartbeat.deepBreath),
    });
  }

  // 1c. 2D Rigged Arms (2-Bone IK + LBS Skinning + Z-Layering) & Shoulder Lift Fallback
  const solvedBody = bodyRig
    ? evaluateLiveBodyPose(
        bodyRig,
        gesture ?? null,
        externalMotionDrive ?? null,
        isLive,
        evaluatedAnimation ?? null
      )
    : null;
  const hasManualHandPose = Boolean(
    (bodyRig?.anchors?.leftArm?.visible &&
      ((bodyRig?.anchors?.leftArm?.poseClass &&
        bodyRig?.anchors?.leftArm?.poseClass !== 'neutral' &&
        bodyRig?.anchors?.leftArm?.poseClass !== 'open-palm') ||
        hasActiveHandJointAngles(bodyRig?.anchors?.leftArm?.fingerJointAngles))) ||
      (bodyRig?.anchors?.rightArm?.visible &&
        ((bodyRig?.anchors?.rightArm?.poseClass &&
          bodyRig?.anchors?.rightArm?.poseClass !== 'neutral' &&
          bodyRig?.anchors?.rightArm?.poseClass !== 'open-palm') ||
          hasActiveHandJointAngles(bodyRig?.anchors?.rightArm?.fingerJointAngles)))
  );
  const hasManualIkOrExternal = Boolean(
    bodyRig?.ikTargets?.leftWrist ||
      bodyRig?.ikTargets?.rightWrist ||
      hasManualHandPose ||
      externalMotionDrive ||
      evaluatedAnimation?.active
  );

  let lbsRenderedLeft = false;
  let lbsRenderedRight = false;
  let renderLbsSideRef:
    | ((
        targetCtx: CanvasRenderingContext2D,
        side: 'left' | 'right',
        layerFilter: 'behind-torso' | 'front-of-torso'
      ) => void)
    | null = null;

  if (bodyRig && bodySegCache && solvedBody) {
    const canAnimateBody = isLive || hasManualIkOrExternal;
    const hasLbsCover = (side: 'left' | 'right'): boolean => {
      const sideCache = side === 'left' ? bodySegCache.leftArm : bodySegCache.rightArm;
      if (!sideCache) return false;
      const armVis =
        side === 'left' ? bodyRig.partVisibility.leftArm : bodyRig.partVisibility.rightArm;
      if (!armVis) return true;
      const solved = side === 'left' ? solvedBody.left : solvedBody.right;
      const isForearmV2 = bodyRig.bindingMode === 'layered-rigid' && bodyRig.armLayers?.version === 2
        && (bodyRig.armLayers?.side ?? 'right') === side;
      return isForearmV2 || (canAnimateBody && solved.displacementMag > 0.2);
    };
    lbsRenderedLeft = hasLbsCover('left');
    lbsRenderedRight = hasLbsCover('right');

    const renderLbsSide = (
      targetCtx: CanvasRenderingContext2D,
      side: 'left' | 'right',
      layerFilter: 'behind-torso' | 'front-of-torso'
    ) => {
      const sideCache = side === 'left' ? bodySegCache.leftArm : bodySegCache.rightArm;
      const solved = side === 'left' ? solvedBody.left : solvedBody.right;
      const armVis =
        side === 'left'
          ? bodyRig.partVisibility.leftArm
          : bodyRig.partVisibility.rightArm;
      const handVis =
        side === 'left'
          ? bodyRig.partVisibility.leftHand
          : bodyRig.partVisibility.rightHand;

      if (!sideCache || !armVis) return;

      const isForearmV2 = bodyRig.bindingMode === 'layered-rigid' && bodyRig.armLayers?.version === 2
        && (bodyRig.armLayers?.side ?? 'right') === side;
      if (!isForearmV2 && (!canAnimateBody || solved.displacementMag <= 0.2)) {
        return;
      }

      if (solved.zLayer === layerFilter) {
        renderSkinnedArmAndHand(targetCtx, bodySegCache, sideCache, solved, handVis);
      }
    };

    // Erase/inpaint static rest-pose arm footprint ONCE at the base layer BEFORE behind-torso arms or head turn
    for (const side of ['left', 'right'] as const) {
      const sideCache = side === 'left' ? bodySegCache.leftArm : bodySegCache.rightArm;
      if (!sideCache) continue;
      const armVis =
        side === 'left' ? bodyRig.partVisibility.leftArm : bodyRig.partVisibility.rightArm;
      const solved = side === 'left' ? solvedBody.left : solvedBody.right;
      const isForearmV2 = bodyRig.bindingMode === 'layered-rigid' && bodyRig.armLayers?.version === 2
        && (bodyRig.armLayers?.side ?? 'right') === side;
      if (!armVis || isForearmV2 || (canAnimateBody && solved.displacementMag > 0.2)) {
        inpaintArmRestFootprint(ctx, sideCache);
      }
    }

    renderLbsSideRef = renderLbsSide;
    // Depth-ordered composite: behind-torso arms now; front-of-torso arms after head turn
    renderLbsSide(ctx, 'left', 'behind-torso');
    renderLbsSide(ctx, 'right', 'behind-torso');
  }

  let pendingFallbackLeftPart: SideArmPart | null = null;
  let pendingFallbackLeftAngle = 0;
  let pendingFallbackLeftLift = 0;
  let pendingFallbackLeftWave = 0;
  let pendingFallbackRightPart: SideArmPart | null = null;
  let pendingFallbackRightAngle = 0;
  let pendingFallbackRightLift = 0;
  let pendingFallbackRightWave = 0;

  if (isLive && gesture) {
    const leftLift = gesture.leftShoulderLift;
    const rightLift = gesture.rightShoulderLift;

    // Subtle shoulder elevation for close-up & half-body portraits when no detached arm rig covers that side
    const drawShoulderLift = (isLeft: boolean, liftPx: number) => {
      if (Math.abs(liftPx) < 0.25) return;
      const sx = isLeft ? width * 0.24 : width * 0.76;
      const sy = Math.min(height * 0.88, chin.y + Math.max(42, (height - chin.y) * 0.45));
      const rx = width * 0.18;
      const ry = Math.max(44, (height - chin.y) * 0.36);

      ctx.save();
      ctx.beginPath();
      ctx.ellipse(sx, sy, rx, ry, 0, 0, Math.PI * 2);
      ctx.clip();
      ctx.globalAlpha = 0.78;
      ctx.translate(0, -liftPx * 0.75);
      ctx.drawImage(sourceCanvas, 0, 0, width, height);
      ctx.restore();
    };

    const hasSegLeft = Boolean(bodyRig?.partVisibility.leftArm && bodySegCache?.leftArm);
    const hasSegRight = Boolean(bodyRig?.partVisibility.rightArm && bodySegCache?.rightArm);
    if (!lbsRenderedLeft && !hasSegLeft && !armRig?.left) drawShoulderLift(true, leftLift);
    if (!lbsRenderedRight && !hasSegRight && !armRig?.right) drawShoulderLift(false, rightLift);

    // Inpaint background behind static side arms before head warp; draw rotated cutout in front after head warp
    const inpaintFallbackArmBg = (part: SideArmPart | undefined) => {
      if (!part) return;
      if (part.isTransparentBg) {
        ctx.save();
        ctx.globalCompositeOperation = 'destination-out';
        ctx.drawImage(part.bgPatchCanvas, part.boxX, part.boxY);
        ctx.restore();
      } else {
        ctx.drawImage(part.bgPatchCanvas, part.boxX, part.boxY);
      }
    };

    if (!lbsRenderedLeft && !hasSegLeft && armRig?.left) {
      inpaintFallbackArmBg(armRig.left);
      pendingFallbackLeftPart = armRig.left;
      pendingFallbackLeftAngle = gesture.leftArmAngle;
      pendingFallbackLeftLift = leftLift;
      pendingFallbackLeftWave = gesture.handWavePhase;
    }
    if (!lbsRenderedRight && !hasSegRight && armRig?.right) {
      inpaintFallbackArmBg(armRig.right);
      pendingFallbackRightPart = armRig.right;
      pendingFallbackRightAngle = gesture.rightArmAngle;
      pendingFallbackRightLift = rightLift;
      pendingFallbackRightWave = gesture.handWavePhase;
    }
  }

  return { solvedBody, hasManualIkOrExternal, renderLbsSideRef, pendingFallbackLeftPart, pendingFallbackLeftAngle, pendingFallbackLeftLift, pendingFallbackLeftWave, pendingFallbackRightPart, pendingFallbackRightAngle, pendingFallbackRightLift, pendingFallbackRightWave };
}
