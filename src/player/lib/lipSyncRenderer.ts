// Lip-sync frame renderer (composition root).
//
// Modularization (SOLID / high cohesion, low coupling): implementation is
// split by single responsibility under ./renderer/ —
//   types          : type contracts between renderer modules
//   state          : shared mutable caches/scratch (explicit R object)
//   math           : pure curve/sampling helpers
//   eye            : eye/brow/iris sprites + eyelid colours
//   mouth          : mouth geometry, teeth, tongue, temporal predictor
//   warp           : head/body/throat warps, side-arm rig
//   portrait       : portrait preparation (public API)
//   vfx            : avatar VFX + debug overlays
// Frame stages (each takes an explicit typed context object, moved verbatim
// from the former monolithic renderLipSyncFrame; behaviour unchanged):
//   expressivePose : idle/emotion oral blend + temporal predictor
//   frameSetup     : cutout, brow/ocular activation, heartbeat scalars
//   bodyPose       : sway/breathing + grounded transform scalars
//   mouthGeometry  : cached landmark geometry bundle (cg)
//   backdrop       : miniature stage backdrop prepare/composite
//   bodyComposite  : global transform, base portrait, body/arms
//   contour        : face/hair contour polygons for the head warp
//   headPose       : head/throat warp + head affine for face stages
//   mouthStage     : mouth mesh warp + oral cavity + cheek flush
//   browStage      : brow shaping + supraorbital ROI warp
//   eyeStage       : eyeball/eyelid overlay
//   finishOverlays : debug overlays, deferred arms, VFX, skeleton
//   photoBlink     : closed-eye photo crossfade
// This file only orchestrates one frame (renderLipSyncFrame) and re-exports
// the original public API, so existing imports keep working unchanged.
// Canvas state-stack pairing is preserved across stages: bodyComposite
// pushes the global body transform (restored below after photoBlink) and
// headPose pushes the head affine (restored in finishOverlays).
import { RenderFrameParams } from './renderer/types';
import { getMouthExpressiveConfigFast } from '../../core/anchorStorage';
import { getTongueShapeConfigFast } from '../../core/dentalConfig';
import { resolveExpressiveOralPose } from './renderer/expressivePose';
import { prepareFrame } from './renderer/frameSetup';
import { resolveBodySway, resolveBodyTransformScalars } from './renderer/bodyPose';
import { resolveMouthGeometry } from './renderer/mouthGeometry';
import { compositeBackdropBehind, prepareBackdrop } from './renderer/backdrop';
import { renderBodyComposite } from './renderer/bodyComposite';
import { resolveHeadPose, resolveRestingHeadSphereGeometry, renderThroatMicroLayer } from './renderer/headPose';
import { getHeadTextureCanvas, renderHeadSphere3D, type HeadDirtyRect } from './renderer/headSphere3D';
import { renderHeadFaceMesh3D } from './renderer/headFaceMesh3D';
import { prepareJawBridge, renderJawContactShadow, renderNeckTransitionLayer } from './renderer/neckContinuity3D';
import { getChinProtectMaskRaster } from './renderer/chinProtectMask';
import { getDepthMapRaster, getDepthMapStrength } from './renderer/depthMap';
import { getHairRegionMaskRaster, getHairWindConfig } from './renderer/hairRegionMask';
import { renderHairWindLayer } from './renderer/hairWindRenderer';
import { renderMouthStage } from './renderer/mouthStage';
import { renderBrowStage } from './renderer/browStage';
import { renderEyeStage } from './renderer/eyeStage';
import { renderBodyFinishOverlays, renderFaceDebugAndVfx } from './renderer/finishOverlays';
import { renderPhotoBlink } from './renderer/photoBlink';

import { _liveMouthEdgeContour, type LiveMouthEdgeContour } from './renderer/mouth';

export { computeSquareCoverCrop, getSubjectCutoutCanvas, getSubjectCutoutData, preparePortraitBuffer, sampleCleanEyelidColors, sampleColorAt, sampleLuminanceAt } from './renderer/portrait';
export type { ArmGestureRig, PreparedPortrait, RenderFrameParams, SideArmPart } from './renderer/types';
export type { LiveMouthEdgeContour };

const _headTexSyncMeta = {
  canvas: null as HTMLCanvasElement | null,
  sourceCanvas: null as HTMLCanvasElement | null,
  fringeCanvas: null as HTMLCanvasElement | null,
  width: 0,
  height: 0,
  x: 0,
  y: 0,
  w: 0,
  h: 0,
  hasFullOverlay: false,
};
const _headDirtyRectScratch: HeadDirtyRect = { x: 0, y: 0, w: 0, h: 0 };
const _lastHeadTexSnapshot: {
  canvas: HTMLCanvasElement | null;
  sourceCanvas: HTMLCanvasElement | null;
  width: number;
  height: number;
  rect: HeadDirtyRect | null;
  seq: number;
  timeSec: number;
} = {
  canvas: null,
  sourceCanvas: null,
  width: 0,
  height: 0,
  rect: null,
  seq: 0,
  timeSec: -1,
};

/** Latest neutral-space head texture rendered by the main stage (valid when 3D head pose was active). */
export function getLastRenderedHeadTexture() {
  return _lastHeadTexSnapshot;
}

export function getLiveMouthEdgeContour(): LiveMouthEdgeContour {
  return _liveMouthEdgeContour;
}

/**
 * Renders a single 60fps lip-synced frame onto the main video canvas using
 * crisp bicubic 2D mouth-aligned mesh warping + seamless anti-aliased oral cavity
 * compositing, driven by a true 3D rigid textured head sphere for head rotation.
 */
export function renderLipSyncFrame({
  ctx: outCtx,
  sourceCanvas,
  sourcePixels,
  width,
  height,
  landmarks,
  mouthStyle,
  openness: rawOpenness,
  spread: rawSpread,
  roundness: rawRoundness = 0,
  tongueLift: rawTongueLift = 0.15,
  tongueCurl: rawTongueCurl = 0,
  tongueBlade: rawTongueBlade = 0,
  tongueProtrusion: rawTongueProtrusion = 0,
  jawTeethGap = -1,
  tongueBack = 0,
  tongue,
  lipPress: rawLipPress = 0,
  labiodental: rawLabiodental = 0,
  speechRate = 1.0,
  peakHz = 0,
  timeSec,
  isLive,
  eyelidColorLeft,
  eyelidColorRight,
  skinLuminance = 0.65,
  heartbeat,
  heartbeatIntensity = 1,
  gesture,
  armRig,
  expression = 'neutral',
  bodyMotion,
  ocular,
  eyebrowRaise = 0,
  browLidCoupling = 1.0,
  teethBalance = 1.0,
  teethGap = 1.0,
  dentalConfig = null,
  mouthExpressiveConfig = null,
  mouthResponse = 1.0,
  mouthDamping = 0.35,
  vfxMode = 'none',
  bodyRig,
  bodySegCache,
  externalMotionDrive,
  evaluatedAnimation = null,
  showBodySkeletonOverlay = false,
  isPrecomputedTimeline = false,
  temporalFilterApplied = false,
  avatarScale = 1.0,
  avatarOffsetY = 0,
  backdropMode = 'ambient-blur',
  mouseTargetPx = null,
  editingAnchors = false,
  previewSpeakingDeform = false,
  previewEyeCustomization = false,
  previewMaxEyelidClosure = false,
  emotionIntensity = 0.6,
  emotionCorner = 0,
  micro = null,
  blush = 0,
  blushAnimeLines = false,
  customBgImage = null,
  isolateSubjectCutout = true,
  headTurnDebug = null,
  showMeshDeformOverlay = false,
  showBodyMuscleOverlay = false,
  activeBodyJointId = null,
  faceRigWire = null,
  closedEyeCanvas = null,
  photoBlinkLeft,
  photoBlinkRight,
  faceOnly = false,
  faceOnlyRect = null,
}: RenderFrameParams): void {
  const effIsLive = isLive;
  const effEmotionIntensity = typeof emotionIntensity === 'number' ? emotionIntensity : 0.6;
  const expressiveCfg = getMouthExpressiveConfigFast(mouthExpressiveConfig);
  const tongueCfg = getTongueShapeConfigFast(dentalConfig);


  // Expressive oral pose + temporal prediction
  const { hasManualOralPose, suppressMotion, openness, spread, roundness, widthScale, lipPress, labiodental, tongueLift, tongueCurl, tongueBlade, tongueProtrusion, hfCrispness, edgeOffsets, hasEdgeAnchors, activeEdgeVisemes, activeEdgeVisemeCount, hasExtraEdgeAnchors } = resolveExpressiveOralPose({ outCtx, rawOpenness, rawSpread, rawRoundness, rawTongueLift, rawTongueCurl, rawTongueBlade, rawTongueProtrusion, rawLipPress, rawLabiodental, speechRate, timeSec, isLive, expression, mouthResponse, mouthDamping, isPrecomputedTimeline, temporalFilterApplied, editingAnchors, previewSpeakingDeform, effEmotionIntensity, effIsLive, expressiveCfg, tongueCfg });

  // Frame setup (may replace source with the subject cutout)
  const frameSetup = prepareFrame({ outCtx, sourceCanvas, sourcePixels, width, height, landmarks, speechRate, timeSec, isLive, heartbeat, heartbeatIntensity, gesture, expression, ocular, eyebrowRaise, browLidCoupling, dentalConfig, backdropMode, editingAnchors, previewEyeCustomization, customBgImage, isolateSubjectCutout, effEmotionIntensity, effIsLive, openness, suppressMotion });
  sourceCanvas = frameSetup.sourceCanvas;
  sourcePixels = frameSetup.sourcePixels;
  const { size, rawSourceCanvas, hasCustomBg, allowEyeOverlay, browCfg, hasCustomBrow, dentalHash, effExpression, effEyebrowRaise, effOcularInput, activeOcular, ctx, hbActive, hbPulse, hbLub } = frameSetup;

  // Body sway / breathing / perspective scalars
  const { breatheY, speechBob, ambientSwayX, microTilt, poseLeanX, poseLeanY, poseTilt, poseScale, bodyFloatX, bodyFloatY, bodyFloatTilt, bodyScaleX, bodyScaleY, perspCfg, perspEnabled, perspYawDeg, perspPitchDeg, perspJawFollow, perspFarDampen } = resolveBodySway({ landmarks, timeSec, heartbeat, gesture, bodyMotion, effIsLive, openness });

  // Cached mouth/face geometry
  const { cg, ml, mr, ul, ll, chin, throat, le, re, leInner, leOuter, leTop, leBot, lb, reInner, reOuter, reTop, reBot, rb, mouthCenterX, mouthCenterY, mouthWidth, halfW, chinSpan, theta, cosT, sinT } = resolveMouthGeometry({ width, landmarks, mouthStyle, perspEnabled, perspFarDampen, perspJawFollow, perspPitchDeg, perspYawDeg, size });

  // Grounded global-transform scalars
  const { scale, offY, isMiniature, isMacroCloseUp, isBounceMode, footPivotY, animSpineY, totalSwayX, totalTilt, groundedShearX, effScale } = resolveBodyTransformScalars({ height, landmarks, isLive, bodyMotion, evaluatedAnimation, avatarScale, avatarOffsetY, editingAnchors, ambientSwayX, bodyFloatTilt, bodyFloatX, microTilt, perspEnabled, perspYawDeg, poseLeanX, poseScale, poseTilt });

  // Cached miniature backdrop (composited at end of frame)
  if (!faceOnly) {
    prepareBackdrop({ width, height, backdropMode, hasCustomBg, isMiniature, rawSourceCanvas });
  }

  // 1. Base portrait + body/arms (pushes global body transform)
  const bodyOut = faceOnly
    ? {
        solvedBody: null,
        hasManualIkOrExternal: false,
        renderLbsSideRef: null,
        pendingFallbackLeftPart: null,
        pendingFallbackLeftAngle: 0,
        pendingFallbackLeftLift: 0,
        pendingFallbackLeftWave: 0,
        pendingFallbackRightPart: null,
        pendingFallbackRightAngle: 0,
        pendingFallbackRightLift: 0,
        pendingFallbackRightWave: 0,
      }
    : renderBodyComposite({ outCtx, sourceCanvas, sourcePixels, width, height, timeSec, isLive, gesture, armRig, bodyMotion, bodyRig, bodySegCache, externalMotionDrive, evaluatedAnimation, editingAnchors, animSpineY, bodyFloatY, bodyScaleX, bodyScaleY, breatheY, chin, chinSpan, ctx, effScale, footPivotY, groundedShearX, hbActive, hbPulse, heartbeat, isBounceMode, isMacroCloseUp, isMiniature, le, mouthCenterX, mouthWidth, offY, openness, poseLeanY, re, speechBob, totalSwayX, totalTilt });
  const { solvedBody, hasManualIkOrExternal, renderLbsSideRef, pendingFallbackLeftPart, pendingFallbackLeftAngle, pendingFallbackLeftLift, pendingFallbackLeftWave, pendingFallbackRightPart, pendingFallbackRightAngle, pendingFallbackRightLift, pendingFallbackRightWave } = bodyOut;

  // 1d. True 3D head-sphere pose resolution (clears/inpaints rest head on base layer when rotated)
  const headPoseFrameCtx = { sourceCanvas, sourcePixels, width, height, landmarks, peakHz, timeSec, isLive, heartbeat, bodyRig, externalMotionDrive, evaluatedAnimation, editingAnchors, headTurnDebug, activeOcular, allowEyeOverlay, cg, chin, ctx, effIsLive, hasManualOralPose, labiodental, le, lipPress, mouthCenterX, mouthWidth, openness, perspEnabled, perspYawDeg, re, throat };
  const headPose = faceOnly
    ? {
        hasHeadPose: false,
        yaw: 0,
        pitch: 0,
        roll: 0,
        sphere: null,
        layerCache: null,
        applyHeadAffineToCtx: () => {},
      }
    : resolveHeadPose({
        ...headPoseFrameCtx, output: outCtx,
        chestRoll: isMacroCloseUp ? totalTilt + totalSwayX / height : -Math.atan(groundedShearX),
        chestLift: (breatheY + speechBob + animSpineY + (isBounceMode || isMacroCloseUp ? bodyFloatY : 0)) / height,
      });

  // 1d-2. The neck bends in torso space; its base stays on the collar.
  // One neck layer beneath the head; the mesh's optional second neck stays off.
  // Prefer the fitted jaw strip; never stack two animated necks.
  const neckPose = headPose.hasHeadPose && headPose.sphere && headPose.layerCache
    ? { outCtx: ctx, sourceCanvas, layerCache: headPose.layerCache, sphere: headPose.sphere,
        width, height, yaw: headPose.yaw, pitch: headPose.pitch, roll: headPose.roll, isMiniature, effScale }
    : null;
  const head = landmarks.headSphere;
  const bridge = neckPose && head?.enabled && head.shape === 'facemesh' && head.meshData
    ? prepareJawBridge(neckPose) : null;
  if (neckPose && !bridge) renderNeckTransitionLayer(neckPose);
  const depthMap = faceOnly ? null : getDepthMapRaster(landmarks);
  const depthStrength = depthMap ? getDepthMapStrength(landmarks) : 0;

  // 1e. Subtle larynx / throat micro-movement in stationary neck space below the 3D head sphere
  if (!faceOnly) {
    renderThroatMicroLayer(headPoseFrameCtx, headPose);
  }

  // 1f. Dynamic jaw-neck ambient occlusion contact shadow beneath the rotating 3D head
  if (neckPose) renderJawContactShadow(neckPose);

  // When head pose is active, render all neutral-space facial stages (mouth,
  // brows, eyes, photo blink, face VFX) into an offscreen head texture canvas
  // and map the entire animated head onto the true 3D rigid sphere.
  const headTexBuf =
    !faceOnly && headPose.hasHeadPose && headPose.sphere && headPose.layerCache
      ? getHeadTextureCanvas(width, height)
      : null;
  const use3DSphere = Boolean(headTexBuf && headPose.sphere && headPose.layerCache);
  const faceCtx = use3DSphere ? headTexBuf!.ctx : ctx;
  const paintedHairMask = faceOnly ? null : getHairRegionMaskRaster(landmarks);
  const hairWindCfg = paintedHairMask ? getHairWindConfig(landmarks) : null;
  const windActive = Boolean(paintedHairMask && hairWindCfg && hairWindCfg.enabled && hairWindCfg.strength > 0.004);
  const hasFullFaceOverlay =
    windActive ||
    vfxMode !== 'none' ||
    showMeshDeformOverlay ||
    (mouthStyle === 'lips' && blush > 0.01);

  let activeHeadDirtyRect: HeadDirtyRect | null = null;
  if ((use3DSphere && headTexBuf) || faceOnly) {
    const hCtx = use3DSphere && headTexBuf ? headTexBuf.ctx : ctx;
    hCtx.setTransform(1, 0, 0, 1, 0, 0);
    const eyeSpanPre = cg.eyeSpan;
    const foreheadPad = browCfg.foreheadWrinkles ? eyeSpanPre * 1.15 : eyeSpanPre * 0.78;
    const fdx0 = Math.max(
      0,
      Math.floor(Math.min(mouthCenterX - cg.cheekLatCheekW - 28, le.x - eyeSpanPre * 0.72, lb.x - eyeSpanPre * 0.62))
    );
    const fdx1 = Math.min(
      width,
      Math.ceil(Math.max(mouthCenterX + cg.cheekLatCheekW + 28, re.x + eyeSpanPre * 0.72, rb.x + eyeSpanPre * 0.62))
    );
    const fdy0 = Math.max(
      0,
      Math.floor(Math.min(leTop.y, reTop.y, lb.y, rb.y) - foreheadPad)
    );
    const fdy1 = Math.min(
      height,
      Math.ceil(
        Math.max(
          chin.y + cg.maxJawDrop + cg.submentalTaperSpan + 26,
          mouthCenterY + cg.chinMaxRestV + cg.maxJawDrop + cg.submentalTaperSpan + 18,
          leBot.y + eyeSpanPre * 0.45,
          reBot.y + eyeSpanPre * 0.45
        )
      )
    );
    const fdw = Math.max(0, fdx1 - fdx0);
    const fdh = Math.max(0, fdy1 - fdy0);
    if (faceOnly) {
      if (faceOnlyRect) {
        faceOnlyRect.x = fdx0;
        faceOnlyRect.y = fdy0;
        faceOnlyRect.w = fdw;
        faceOnlyRect.h = fdh;
      }
      if (fdw > 0 && fdh > 0) {
        hCtx.clearRect(fdx0, fdy0, fdw, fdh);
        hCtx.drawImage(sourceCanvas, fdx0, fdy0, fdw, fdh, fdx0, fdy0, fdw, fdh);
      } else {
        hCtx.clearRect(0, 0, width, height);
        hCtx.drawImage(sourceCanvas, 0, 0, width, height);
      }
    } else if (headTexBuf) {
      const fringeCanvas = headPose.layerCache?.decontamFringeCanvas ?? null;
      const sync = _headTexSyncMeta;
      const canSubRefresh =
        !hasFullFaceOverlay &&
        !sync.hasFullOverlay &&
        fdw > 0 &&
        fdh > 0 &&
        fdw * fdh < width * height * 0.68 &&
        sync.canvas === headTexBuf.canvas &&
        sync.sourceCanvas === sourceCanvas &&
        sync.fringeCanvas === fringeCanvas &&
        sync.width === width &&
        sync.height === height &&
        sync.x === fdx0 &&
        sync.y === fdy0 &&
        sync.w === fdw &&
        sync.h === fdh;

      if (canSubRefresh) {
        hCtx.clearRect(fdx0, fdy0, fdw, fdh);
        hCtx.drawImage(sourceCanvas, fdx0, fdy0, fdw, fdh, fdx0, fdy0, fdw, fdh);
        if (fringeCanvas) {
          hCtx.drawImage(fringeCanvas, fdx0, fdy0, fdw, fdh, fdx0, fdy0, fdw, fdh);
        }
        _headDirtyRectScratch.x = fdx0;
        _headDirtyRectScratch.y = fdy0;
        _headDirtyRectScratch.w = fdw;
        _headDirtyRectScratch.h = fdh;
        activeHeadDirtyRect = _headDirtyRectScratch;
      } else {
        hCtx.clearRect(0, 0, width, height);
        hCtx.drawImage(sourceCanvas, 0, 0, width, height);
        // Strip background colour bleed on semi-transparent wispy hair fringes
        // (0 alpha on face/eyes/mouth/neck so lip-sync stays 100% untouched).
        if (fringeCanvas) {
          hCtx.drawImage(fringeCanvas, 0, 0, width, height);
        }
        sync.canvas = headTexBuf.canvas;
        sync.sourceCanvas = sourceCanvas;
        sync.fringeCanvas = fringeCanvas;
        sync.width = width;
        sync.height = height;
        sync.x = fdx0;
        sync.y = fdy0;
        sync.w = fdw;
        sync.h = fdh;
      }
      sync.hasFullOverlay = hasFullFaceOverlay;
    }
  }

  // 2. Mouth mesh warp + oral cavity + cheek flush
  const { eyeSpan } = renderMouthStage({ sourcePixels, width, height, landmarks, mouthStyle, timeSec, isLive, skinLuminance, teethBalance, teethGap, dentalConfig, editingAnchors, showMeshDeformOverlay, activeOcular, cg, chin, chinSpan, cosT, ctx: faceCtx, dentalHash, effIsLive, expressiveCfg, halfW, hasHeadPose: use3DSphere || Boolean(landmarks.headSphere?.enabled), hbLub, hfCrispness, labiodental, le, lipPress, ll, ml, mouthCenterX, mouthCenterY, mouthWidth, mr, openness, perspCfg, perspEnabled, perspFarDampen, perspPitchDeg, perspYawDeg, re, roundness, widthScale, sinT, size, spread, theta, tongueBlade, tongueCurl, tongueLift, tongueProtrusion, jawTeethGap, tongueBack, tongue, ul, edgeOffsets, hasEdgeAnchors, activeEdgeVisemes, activeEdgeVisemeCount, hasExtraEdgeAnchors, emotionCorner, micro });

  // 2c. Brow shaping + supraorbital warp
  renderBrowStage({ sourcePixels, width, height, landmarks, mouthStyle, isLive, expression, ocular, eyebrowRaise, browLidCoupling, editingAnchors, previewMaxEyelidClosure, showMeshDeformOverlay, activeOcular, allowEyeOverlay, browCfg, cg, ctx: faceCtx, effIsLive, eyeSpan, hasCustomBrow, le, leTop, re, reTop, size });

  // 3. Eyeball & eyelid overlay
  renderEyeStage({ sourcePixels, width, height, landmarks, mouthStyle, eyelidColorLeft, eyelidColorRight, browLidCoupling, editingAnchors, previewMaxEyelidClosure, activeOcular, allowEyeOverlay, browCfg, cg, ctx: faceCtx, effExpression, effEyebrowRaise, effIsLive, effOcularInput, perspEnabled, perspYawDeg, size });

  // 4. Photo blink (baked onto the 3D head texture when rotated)
  renderPhotoBlink({ outCtx: faceCtx, width, height, landmarks, ocular, editingAnchors, closedEyeCanvas, photoBlinkLeft, photoBlinkRight, applyHeadAffineToCtx: headPose.applyHeadAffineToCtx, hasHeadPose: false });

  // 4b. User-painted / MediaPipe hair wind flutter (zero lip-sync impact).
  //     - In rest pose (2D): renders directly onto ctx right after photoBlink.
  //     - In 3D mode: lays clean under-fill inside headTexBuf BEFORE the 3D head mesh,
  //       then renders the independent unified hair layer AFTER the 3D head mesh with
  //       exact matching 3D head rotation so fluttering tips NEVER clip or split!
  const windEyeMidX = (le.x + re.x) * 0.5;
  const windEyeMidY = (le.y + re.y) * 0.5;
  const windFaceH = Math.max(36, chin.y - windEyeMidY, cg.eyeSpan * 0.85);
  if (windActive && paintedHairMask && hairWindCfg) {
    renderHairWindLayer({
      outCtx: use3DSphere ? faceCtx : ctx,
      sourceCanvas,
      sourcePixels,
      width,
      height,
      timeSec,
      hairMask: paintedHairMask,
      windConfig: hairWindCfg,
      chinProtectMask: getChinProtectMaskRaster(landmarks),
      eyeMidX: windEyeMidX,
      eyeMidY: windEyeMidY,
      chinY: chin.y,
      faceH: windFaceH,
      isMiniature: use3DSphere ? false : isMiniature,
      effScale,
      decontamFringeCanvas: headPose.layerCache?.decontamFringeCanvas ?? null,
      underFillOnly: use3DSphere,
    });
  }

  // 5. Face-attached wireframe debug + face VFX (also baked onto the 3D head sphere when rotated)
  const overlayCtx = { outCtx, faceCtx, width, height, landmarks, timeSec, isLive, skinLuminance, expression, browLidCoupling, vfxMode, blush: mouthStyle === 'lips' ? blush : 0, blushAnimeLines, bodyRig, bodySegCache, showBodySkeletonOverlay, editingAnchors, previewMaxEyelidClosure, showMeshDeformOverlay, showBodyMuscleOverlay: !effIsLive && editingAnchors && showBodyMuscleOverlay, activeBodyJointId: !effIsLive && editingAnchors ? activeBodyJointId : null, faceRigWire, activeOcular, browCfg, cg, chin, effExpression, effEyebrowRaise, effIsLive, effOcularInput, hasManualIkOrExternal, le, leBot, leInner, leOuter, leTop, mouthCenterX, mouthCenterY, openness, pendingFallbackLeftAngle, pendingFallbackLeftLift, pendingFallbackLeftPart, pendingFallbackLeftWave, pendingFallbackRightAngle, pendingFallbackRightLift, pendingFallbackRightPart, pendingFallbackRightWave, re, reBot, reInner, reOuter, reTop, renderLbsSideRef, size, solvedBody };
  renderFaceDebugAndVfx(overlayCtx);

  if (faceOnly) {
    return;
  }

  // Record the latest neutral-space head texture for zero-copy reuse by the 3D avatar panel.
  if (use3DSphere && headTexBuf) {
    _lastHeadTexSnapshot.canvas = headTexBuf.canvas;
    _lastHeadTexSnapshot.sourceCanvas = sourceCanvas;
    _lastHeadTexSnapshot.width = width;
    _lastHeadTexSnapshot.height = height;
    _lastHeadTexSnapshot.rect = activeHeadDirtyRect
      ? { x: activeHeadDirtyRect.x, y: activeHeadDirtyRect.y, w: activeHeadDirtyRect.w, h: activeHeadDirtyRect.h }
      : null;
    _lastHeadTexSnapshot.timeSec = timeSec;
    _lastHeadTexSnapshot.seq += 1;
  }

  // 6. Composite the true 3D head layer onto outCtx:
  //    - 'facemesh' + saved 468-pt vertices => real anatomical 3D relief mesh + spring-damped hair parallax
  //    - 'capsule' / 'sphere' => true 3D rigid capsule/ellipsoid
  if (use3DSphere && headTexBuf && headPose.sphere && headPose.layerCache) {
    const hs = landmarks.headSphere;
    if (hs?.enabled && hs.shape === 'facemesh' && hs.meshData) {
      renderHeadFaceMesh3D({
        outCtx,
        headCanvas: headTexBuf.canvas,
        dirtyRect: activeHeadDirtyRect,
        maskTexCanvas: headPose.layerCache.maskCanvas,
        maskVersion: headPose.layerCache.maskVersion,
        hairFieldCanvas: headPose.layerCache.hairFieldCanvas,
        hairFieldVersion: headPose.layerCache.hairFieldVersion,
        depthMapCanvas: depthMap?.canvas ?? null,
        depthMapVersion: depthMap?.version ?? 0,
        depthMapStrength: depthStrength,
        width,
        height,
        sphere: headPose.sphere,
        headSphere: hs,
        meshData: hs.meshData,
        jawOpen: openness,
        yaw: headPose.yaw,
        pitch: headPose.pitch,
        roll: headPose.roll,
        timeSec,
        isMiniature,
        effScale,
        showWireframe: showMeshDeformOverlay,
        neck: bridge,
      });
    } else {
      renderHeadSphere3D({
        outCtx,
        headCanvas: headTexBuf.canvas,
        dirtyRect: activeHeadDirtyRect,
        width,
        height,
        sphere: headPose.sphere,
        yaw: headPose.yaw,
        pitch: headPose.pitch,
        roll: headPose.roll,
        isMiniature,
        effScale,
        showWireframe: showMeshDeformOverlay,
        maskTexCanvas: headPose.layerCache.maskCanvas,
        maskVersion: headPose.layerCache.maskVersion,
      });
    }
  } else if (showMeshDeformOverlay && landmarks.headSphere?.enabled) {
    const hs = landmarks.headSphere;
    const { sphere: restSphere } = resolveRestingHeadSphereGeometry({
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
    });
    if (hs.shape === 'facemesh' && hs.meshData) {
      renderHeadFaceMesh3D({
        outCtx,
        headCanvas: sourceCanvas,
        maskTexCanvas: sourceCanvas,
        width,
        height,
        sphere: restSphere,
        headSphere: hs,
        meshData: hs.meshData,
        yaw: 0,
        pitch: 0,
        roll: 0,
        timeSec,
        isMiniature,
        effScale,
        showWireframe: true,
        wireOnly: true,
      });
    } else {
      renderHeadSphere3D({
        outCtx,
        headCanvas: sourceCanvas,
        width,
        height,
        sphere: restSphere,
        yaw: 0,
        pitch: 0,
        roll: 0,
        isMiniature,
        effScale,
        showWireframe: true,
        maskTexCanvas: sourceCanvas,
        wireOnly: true,
      });
    }
  }

  // 6b. Unified independent wind-blown hair overlay in 3D mode (exact matching 3D head rotation
  //     so hair follows head turns as ONE cohesive piece with zero clipping at head-mask edges!).
  if (use3DSphere && windActive && paintedHairMask && hairWindCfg && headPose.sphere) {
    renderHairWindLayer({
      outCtx,
      sourceCanvas,
      sourcePixels,
      width,
      height,
      timeSec,
      hairMask: paintedHairMask,
      windConfig: hairWindCfg,
      chinProtectMask: getChinProtectMaskRaster(landmarks),
      eyeMidX: windEyeMidX,
      eyeMidY: windEyeMidY,
      chinY: chin.y,
      faceH: windFaceH,
      isMiniature,
      effScale,
      decontamFringeCanvas: headPose.layerCache?.decontamFringeCanvas ?? null,
      depthMapCanvas: depthMap?.canvas ?? null,
      depthMapVersion: depthMap?.version ?? 0,
      depthMapStrength: depthStrength,
      skipUnderFill: true,
      head3D: {
        pivotX: headPose.sphere.pivotX,
        pivotY: headPose.sphere.pivotY,
        pivotZ: headPose.sphere.pivotZ,
        projCx: headPose.sphere.cx,
        projCy: headPose.sphere.cy,
        rx: headPose.sphere.rx,
        ry: headPose.sphere.ry,
        rz: headPose.sphere.rz,
        yaw: headPose.yaw,
        pitch: headPose.pitch,
        roll: headPose.roll,
        invCamDist: 1.0 / (Math.max(width, height) * 3.0),
      },
    });
  }

  // 7. Front-of-torso arms, body wireframe & skeleton (drawn after the 3D head sphere)
  renderBodyFinishOverlays(overlayCtx);

  outCtx.restore();

  // Backdrop/shadow/custom wallpaper strictly behind the character
  compositeBackdropBehind({ outCtx, width, height, backdropMode, customBgImage, hasCustomBg, isMiniature, offY, scale });
}
