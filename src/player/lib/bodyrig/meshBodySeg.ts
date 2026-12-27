// Body-segment rig cache construction (single interdependent builder).
// Split verbatim from mesh.ts (behaviour-preserving modularization).
import { ArmSkeletonState, BodyRigState, FaceLandmarks, Point2D } from '../../../core/types';
import { resolveFullLandmarks } from '../../../core/anchorStorage';
import { SCALE, clamp, lerp, pointToPolySignedDist, prevProtectEmaMap, rgbDistPx, smoothstep } from './core';
import { detectThumbSideSign, getEnabledFingerIndices } from './fingers';
import { deriveDefaultUpperArmEdgePoint } from './ikDefaultRig';
import { derivePoseHandKeypoints21 } from './ikHandKeypoints';
import { buildArmMeshGrid, pointToSegDist } from './meshArmGrid';
import { buildHandSubMeshAndPalmCutout } from './meshHand';
import { ArmLbsSegmentCache, BodySegRigCache } from './types';
import { cutArmLayers, inpaintBodyPatch, LAYERED_ARM_LIMITS } from './layeredArm';
import { applyPaintStrokes, cutForearmLayers, FOREARM_SAFE_RANGE } from './forearmRig';
import { armForegroundGate, buildSemanticArmMaskRoi, fillEnclosedArmMaskHoles } from './armMaskGate';
import { getArmRegionMaskRaster } from '../renderer/armRegionMask';

// Uploaded body-patch fallback images, keyed by data URL (loaded async;
// until ready the local inpaint patch is used).
const uploadedPatchCache = new Map<string, HTMLImageElement>();
function uploadedPatchImage(dataUrl: string): HTMLImageElement | undefined {
  if (!dataUrl) return undefined;
  let img = uploadedPatchCache.get(dataUrl);
  if (!img) {
    img = new Image();
    img.src = dataUrl;
    uploadedPatchCache.set(dataUrl, img);
  }
  return img.complete && img.naturalWidth > 0 ? img : undefined;
}

export function buildBodySegRigCache(
  pixels: Uint8ClampedArray,
  size: number,
  rig: BodyRigState,
  landmarks: FaceLandmarks
): BodySegRigCache | undefined {
  if (!rig.hasVisibleArms) return undefined;

  const fullLm = resolveFullLandmarks(landmarks);
  const toPx = (pt: Point2D) => ({
    x: (pt.x / SCALE) * size,
    y: (pt.y / SCALE) * size,
  });

  // Smoothed 3x5 boundary sampler so noise or 1px hair strands never create horizontal scanline stripes
  const sampleSmoothEdgeRgba = (cx: number, cy: number): [number, number, number, number] => {
    let sr = 0;
    let sg = 0;
    let sb = 0;
    let sa = 0;
    let cnt = 0;
    for (let dy = -2; dy <= 2; dy++) {
      const iy = clamp(Math.round(cy + dy), 0, size - 1);
      for (let dx = -1; dx <= 1; dx++) {
        const ix = clamp(Math.round(cx + dx), 0, size - 1);
        const i = (iy * size + ix) * 4;
        sr += pixels[i];
        sg += pixels[i + 1];
        sb += pixels[i + 2];
        sa += pixels[i + 3];
        cnt++;
      }
    }
    return [sr / cnt, sg / cnt, sb / cnt, sa / cnt];
  };

  const neckPx = toPx(rig.anchors.neck);
  const chestPx = toPx(rig.anchors.chestCenter);
  const pelvisPx = toPx(rig.anchors.pelvis);
  const lShPx = toPx(rig.anchors.leftArm.shoulder);
  const rShPx = toPx(rig.anchors.rightArm.shoulder);
  const torsoHalfW = Math.max(42, Math.abs(rShPx.x - lShPx.x) * 0.39);

  // Build torso + head occlusion mask so behind-torso arms clip naturally behind body/face core
  const torsoHeadMaskCanvas = document.createElement('canvas');
  torsoHeadMaskCanvas.width = size;
  torsoHeadMaskCanvas.height = size;
  const tCtx = torsoHeadMaskCanvas.getContext('2d');
  if (tCtx) {
    const eyeMidX = ((fullLm.leftEye.x + fullLm.rightEye.x) * 0.5 / SCALE) * size;
    const eyeMidY = ((fullLm.leftEye.y + fullLm.rightEye.y) * 0.5 / SCALE) * size;
    const eyeSpanPx = Math.max(
      40,
      Math.hypot(
        ((fullLm.rightEye.x - fullLm.leftEye.x) / SCALE) * size,
        ((fullLm.rightEye.y - fullLm.leftEye.y) / SCALE) * size
      )
    );

    tCtx.fillStyle = '#ffffff';
    // Core head ellipse (slightly tightened so raised behind-torso arms remain visible around outer hair/ears)
    tCtx.beginPath();
    tCtx.ellipse(eyeMidX, eyeMidY + eyeSpanPx * 0.14, eyeSpanPx * 0.94, eyeSpanPx * 1.15, 0, 0, Math.PI * 2);
    tCtx.fill();
    // Torso core ellipse
    tCtx.beginPath();
    tCtx.ellipse(
      neckPx.x,
      (neckPx.y + pelvisPx.y) * 0.5,
      torsoHalfW,
      Math.max(64, (pelvisPx.y - neckPx.y) * 0.54),
      0,
      0,
      Math.PI * 2
    );
    tCtx.fill();
  }

  const buildSingleArmCache = (arm: ArmSkeletonState): ArmLbsSegmentCache | undefined => {
    if (!arm.visible || arm.confidence < 0.32) return undefined;

    const sPx = toPx(arm.shoulder);
    const ePx = toPx(arm.elbow);
    const wPx = toPx(arm.wrist);
    const pPx = toPx(arm.palmCenter ?? arm.wrist);

    const rUpper = Math.max(18, ((arm.upperArmWidth ?? 36) / SCALE) * size);
    const rFore = Math.max(16, ((arm.forearmWidth ?? 30) / SCALE) * size);
    const rHand = Math.max(16, ((arm.handRadius ?? 30) / SCALE) * size);
    const rFinger = clamp(rHand * 0.30, 5, 42);

    // Compute tight fingertip span from handKeypoints when available so hand erase/cutout never overshoots below the palm
    const wpDx = pPx.x - wPx.x;
    const wpDy = pPx.y - wPx.y;
    const wpLen = Math.hypot(wpDx, wpDy);
    const axisRefDx = wpLen >= 4 ? wpDx : wPx.x - ePx.x;
    const axisRefDy = wpLen >= 4 ? wpDy : wPx.y - ePx.y;
    const axisRefLen = Math.max(1, Math.hypot(axisRefDx, axisRefDy));
    const axisUx = axisRefDx / axisRefLen;
    const axisUy = axisRefDy / axisRefLen;
    let tipSpan =
      wpLen >= 4
        ? Math.max(wpLen * 1.38, Math.min(rHand * 1.25, wpLen + rHand * 0.48))
        : rHand * 1.25;

    const enabledFingerIndices = getEnabledFingerIndices(arm);
    const fingerSegsPx: Array<[number, number, number, number]> = [];
    let hkMinX = wPx.x;
    let hkMaxX = wPx.x;
    let hkMinY = wPx.y;
    let hkMaxY = wPx.y;
    let handMaxExtentPx = rHand * 1.4;
    if (arm.handKeypoints && enabledFingerIndices.length > 0) {
      const hk = arm.handKeypoints;
      const allTips = [hk.thumbTip, hk.indexTip, hk.middleTip, hk.ringTip, hk.pinkyTip];
      let maxHkSpan = 0;
      for (const fi of enabledFingerIndices) {
        const tp = allTips[fi];
        if (!tp) continue;
        const tpPx = toPx(tp);
        const proj = (tpPx.x - wPx.x) * axisUx + (tpPx.y - wPx.y) * axisUy;
        if (proj > maxHkSpan) maxHkSpan = proj;
      }
      if (maxHkSpan > 4) {
        tipSpan = clamp(maxHkSpan, Math.max(wpLen * 1.15, rHand * 0.85), Math.max(rHand * 1.65, maxHkSpan));
      }
      const chains: Array<[Point2D, Point2D, Point2D, Point2D]> = [
        [hk.thumbMcp, hk.thumbPip, hk.thumbDip, hk.thumbTip],
        [hk.indexMcp, hk.indexPip, hk.indexDip, hk.indexTip],
        [hk.middleMcp, hk.middlePip, hk.middleDip, hk.middleTip],
        [hk.ringMcp, hk.ringPip, hk.ringDip, hk.ringTip],
        [hk.pinkyMcp, hk.pinkyPip, hk.pinkyDip, hk.pinkyTip],
      ];
      const mcpPts: Array<{ x: number; y: number }> = [];
      for (const fi of enabledFingerIndices) {
        const ch = chains[fi];
        const p0 = wPx;
        const p1 = toPx(ch[0]);
        const p2 = toPx(ch[1]);
        const p3 = toPx(ch[2]);
        const p4 = toPx(ch[3]);
        mcpPts.push(p1);
        fingerSegsPx.push(
          [p0.x, p0.y, p1.x, p1.y],
          [p1.x, p1.y, p2.x, p2.y],
          [p2.x, p2.y, p3.x, p3.y],
          [p3.x, p3.y, p4.x, p4.y]
        );
        for (const p of [p1, p2, p3, p4]) {
          if (p.x < hkMinX) hkMinX = p.x;
          if (p.x > hkMaxX) hkMaxX = p.x;
          if (p.y < hkMinY) hkMinY = p.y;
          if (p.y > hkMaxY) hkMaxY = p.y;
          const distFromPalm = Math.hypot(p.x - pPx.x, p.y - pPx.y) + rFinger * 1.25;
          if (distFromPalm > handMaxExtentPx) handMaxExtentPx = distFromPalm;
        }
      }
      // Include transverse metacarpal palm arch across active digits so palm edges never clip
      for (let m = 0; m + 1 < mcpPts.length; m++) {
        fingerSegsPx.push([mcpPts[m].x, mcpPts[m].y, mcpPts[m + 1].x, mcpPts[m + 1].y]);
      }
    }
    const tipPx = {
      x: wPx.x + axisUx * tipSpan,
      y: wPx.y + axisUy * tipSpan,
    };

    const maxR = Math.max(rUpper, rFore, rHand) * 2.35;
    const handMargin = Math.max(rHand * 1.35, rFinger * 2.5);

    const minX = Math.max(0, Math.floor(Math.min(sPx.x - maxR, ePx.x - maxR, wPx.x - maxR, pPx.x - maxR, tipPx.x - maxR, hkMinX - handMargin)));
    const maxX = Math.min(size, Math.ceil(Math.max(sPx.x + maxR, ePx.x + maxR, wPx.x + maxR, pPx.x + maxR, tipPx.x + maxR, hkMaxX + handMargin)));
    const minY = Math.max(0, Math.floor(Math.min(sPx.y - maxR, ePx.y - maxR, wPx.y - maxR, pPx.y - maxR, tipPx.y - maxR, hkMinY - handMargin)));
    const maxY = Math.min(size, Math.ceil(Math.max(sPx.y + maxR, ePx.y + maxR, wPx.y + maxR, pPx.y + maxR, tipPx.y + maxR, hkMaxY + handMargin)));

    const roiW = Math.max(8, maxX - minX);
    const roiH = Math.max(8, maxY - minY);

    // Semantic arm-region mask (user-painted / MediaPipe) replaces the fragile
    // colour-distance matte when present. It is still clipped by the capsule
    // envelope and torso-protection mask below so it can never grab the torso.
    const armRegionRaster = getArmRegionMaskRaster(landmarks);
    const semanticRoi = armRegionRaster
      ? buildSemanticArmMaskRoi(
          armRegionRaster.alpha, armRegionRaster.width, armRegionRaster.height,
          size, minX, minY, roiW, roiH
        )
      : null;
    const bgPatchCanvas = document.createElement('canvas');
    bgPatchCanvas.width = roiW;
    bgPatchCanvas.height = roiH;
    const bgCtx = bgPatchCanvas.getContext('2d');

    const armCutoutCanvas = document.createElement('canvas');
    armCutoutCanvas.width = roiW;
    armCutoutCanvas.height = roiH;
    const armCtx = armCutoutCanvas.getContext('2d');

    if (!bgCtx || !armCtx) return undefined;

    const bgImg = bgCtx.createImageData(roiW, roiH);
    const armImg = armCtx.createImageData(roiW, roiH);
    const bgEraseCanvas = document.createElement('canvas');
    bgEraseCanvas.width = roiW;
    bgEraseCanvas.height = roiH;
    const bgEraseCtx = bgEraseCanvas.getContext('2d');
    const bgEraseImg = bgEraseCtx ? bgEraseCtx.createImageData(roiW, roiH) : null;
    let hasTransparentBg = false;

    const totalPx = roiW * roiH;
    // v2 forearm wizard paint strokes must be able to add missing forearm/hand
    // coverage even when the semantic mask (or colour matte) missed it.
    const paintAddRoi = new Uint8ClampedArray(totalPx);
    let paintAddActive = false;
    if (
      rig.bindingMode === 'layered-rigid' &&
      (rig.armLayers?.side ?? 'right') === arm.handedness &&
      rig.armLayers?.version === 2 &&
      rig.armLayers.paintStrokes?.length
    ) {
      applyPaintStrokes(
        paintAddRoi, roiW, roiH,
        rig.armLayers.paintStrokes.filter((s) => s.mode === 'add'),
        { x: minX, y: minY, scale: size / SCALE }
      );
      paintAddActive = true;
    }
    const semanticActive = Boolean(semanticRoi) || paintAddActive;
    const wUpper = new Float32Array(totalPx);
    const wForearm = new Float32Array(totalPx);
    const wHand = new Float32Array(totalPx);
    const alphaMask = new Uint8ClampedArray(totalPx);
    const rawEraseNorm = new Float32Array(totalPx);
    const rawEraseBase = new Float32Array(totalPx);
    const armLimbMask = new Float32Array(totalPx);
    const armInnerMask = new Float32Array(totalPx);
    const upperZoneMask = new Float32Array(totalPx);
    const armExcludeEffBuf = new Float32Array(totalPx);
    const rawTorsoBuf = new Float32Array(totalPx);
    const closedTorsoBuf = new Float32Array(totalPx);
    const bridgeUnionBuf = new Float32Array(totalPx);
    const bridgeZoneMask = new Float32Array(totalPx);
    const shoulderBlendBuf = new Float32Array(totalPx);
    const featherMask = new Float32Array(totalPx);
    const chestProtectMask = new Float32Array(totalPx);

    // Determine geometric side relative to chestCenter (handles both viewer-left and anatomical-left rigs!)
    const isOnViewerLeft = arm.shoulder.x <= rig.anchors.chestCenter.x;
    const outerEdgeX = isOnViewerLeft ? Math.max(2, minX - 4) : Math.min(size - 3, maxX + 4);

    // Steps 1, 2 & 6: Torso outer-contour polygon:
    // - Armpit retracted 2-4px inward at upper chest
    // - Waist & hip expanded outward by 2-4px + adaptive proximity widening when arm is close to torso
    // - Smooth 3-point interpolation (shoulder/armpit -> waist -> hip)
    const shoulderSpan = Math.max(60, Math.hypot(rShPx.x - lShPx.x, rShPx.y - lShPx.y));
    const torsoH = Math.max(58, pelvisPx.y - neckPx.y);
    const polyInwardSign = isOnViewerLeft ? 1 : -1;
    const polyOutwardDir = -polyInwardSign;
    const inwardRetract = clamp(shoulderSpan * 0.025, 2.0, 4.0);
    const waistOutExpand = clamp(shoulderSpan * 0.025, 2.0, 4.0);
    const shoulderFeatherW = clamp(shoulderSpan * 0.04, 3.0, 8.0);
    const waistFeatherW = clamp(shoulderSpan * 0.055, 6.0, 10.0);

    const clampTorsoSideX = (x: number) =>
      polyInwardSign > 0
        ? Math.min(chestPx.x - 10, x)
        : Math.max(chestPx.x + 10, x);

    const defaultCollarX = clampTorsoSideX(
      sPx.x + polyInwardSign * (Math.max(rUpper * 0.56, shoulderSpan * 0.11) + inwardRetract)
    );
    const defaultArmpitX = clampTorsoSideX(
      sPx.x + polyInwardSign * (Math.max(rUpper * 0.64, shoulderSpan * 0.12) + inwardRetract)
    );
    const defaultArmpitY = sPx.y + Math.max(rUpper * 0.84, shoulderSpan * 0.125);
    const customArmpitPx = arm.armpit ? toPx(arm.armpit) : null;
    const armpitX = customArmpitPx ? clampTorsoSideX(customArmpitPx.x) : defaultArmpitX;
    const armpitY = customArmpitPx
      ? clamp(
          customArmpitPx.y,
          Math.max(neckPx.y + 4, sPx.y - rUpper * 0.5),
          Math.max(pelvisPx.y - 6, sPx.y + torsoH * 0.88)
        )
      : defaultArmpitY;
    const armpitPt = { x: armpitX, y: armpitY };
    const collarX = clampTorsoSideX(defaultCollarX + (armpitX - defaultArmpitX) * 0.55);

    const otherArmShoulderNorm = isOnViewerLeft
      ? rig.anchors.rightArm.shoulder
      : rig.anchors.leftArm.shoulder;
    const defaultUpperEdgePx = toPx(
      deriveDefaultUpperArmEdgePoint(arm, rig.anchors.neck, rig.anchors.chestCenter, otherArmShoulderNorm)
    );
    const customUpperEdgePx = arm.upperArmEdge ? toPx(arm.upperArmEdge) : null;
    const shoulderTopX = customUpperEdgePx
      ? clamp(
          customUpperEdgePx.x,
          polyInwardSign > 0 ? Math.max(4, sPx.x - rUpper * 2.2) : chestPx.x + 8,
          polyInwardSign > 0 ? chestPx.x - 8 : Math.min(size - 4, sPx.x + rUpper * 2.2)
        )
      : defaultUpperEdgePx.x;
    const shoulderTopY = customUpperEdgePx
      ? clamp(
          customUpperEdgePx.y,
          Math.max(4, Math.min(neckPx.y - rUpper * 1.4, sPx.y - rUpper * 2.4)),
          armpitY - 6
        )
      : Math.min(armpitY - 6, defaultUpperEdgePx.y);
    const shoulderTopPt = { x: shoulderTopX, y: shoulderTopY };

    let rawTopNx = shoulderTopPt.x - sPx.x;
    let rawTopNy = shoulderTopPt.y - sPx.y;
    if (Math.hypot(rawTopNx, rawTopNy) < 6) {
      rawTopNx = polyInwardSign * 0.3;
      rawTopNy = -0.95;
    }
    const topNormLen = Math.hypot(rawTopNx, rawTopNy) || 1;
    const topGuardNx = rawTopNx / topNormLen;
    const topGuardNy = rawTopNy / topNormLen;

    const matchingLeg = [rig.anchors.leftLeg, rig.anchors.rightLeg].find(
      (leg) =>
        leg &&
        leg.visible &&
        (isOnViewerLeft ? leg.hip.x <= rig.anchors.chestCenter.x : leg.hip.x > rig.anchors.chestCenter.x)
    );
    const matchingLegOuterOffset = matchingLeg
      ? ((matchingLeg.thighWidth ?? 38) / SCALE) * size * 0.55 + waistOutExpand
      : 0;
    const baseHipX = matchingLeg
      ? toPx(matchingLeg.hip).x + polyOutwardDir * matchingLegOuterOffset
      : chestPx.x + polyOutwardDir * (Math.max(24, Math.abs(chestPx.x - armpitX) * 0.98) + waistOutExpand);
    const hipX = clampTorsoSideX(baseHipX);
    const hipY = Math.max(pelvisPx.y + rFore * 0.35, chestPx.y + torsoH * 0.54);

    const waistY = (armpitY + hipY) * 0.5;
    // Sample arm axis X near waist height for proximity-adaptive waist widening
    const armSegsRef: Array<[{ x: number; y: number }, { x: number; y: number }]> = [
      [sPx, ePx],
      [ePx, wPx],
      [wPx, tipPx],
    ];
    let armAtWaistX = ePx.x;
    for (const [sa, sb] of armSegsRef) {
      const yMin = Math.min(sa.y, sb.y);
      const yMax = Math.max(sa.y, sb.y);
      if (waistY >= yMin && waistY <= yMax) {
        const t = Math.abs(sb.y - sa.y) > 0.5 ? (waistY - sa.y) / (sb.y - sa.y) : 0.5;
        armAtWaistX = sa.x + (sb.x - sa.x) * clamp(t, 0, 1);
        break;
      }
    }
    const baseMidWaistX = (armpitX + hipX) * 0.5;
    const armWaistGap = Math.abs(armAtWaistX - baseMidWaistX);
    const proximityWiden =
      (1 - smoothstep(rFore * 0.75, rFore * 2.35, armWaistGap)) * clamp(rFore * 0.28, 2.0, 7.0);
    const expandedWaistX = clampTorsoSideX(
      baseMidWaistX + polyOutwardDir * (waistOutExpand + proximityWiden)
    );
    const waistPt = { x: expandedWaistX, y: waistY };

    // Smooth quadratic shoulder/armpit -> waist -> hip curve points so waist never pinches
    const qCurvePt = (
      p0: { x: number; y: number },
      p1: { x: number; y: number },
      p2: { x: number; y: number },
      t: number
    ) => {
      const u = 1 - t;
      return {
        x: u * u * p0.x + 2 * u * t * p1.x + t * t * p2.x,
        y: u * u * p0.y + 2 * u * t * p1.y + t * t * p2.y,
      };
    };
    const upperWaistPt = qCurvePt(armpitPt, waistPt, { x: hipX, y: hipY }, 0.34);
    const lowerWaistPt = qCurvePt(armpitPt, waistPt, { x: hipX, y: hipY }, 0.68);

    // Full-torso half-space polygon extending past opposite side so chest, neck, shoulder slope, and opposite breast are always 100% protected
    const farOppositeX = chestPx.x + polyInwardSign * size;
    const neckEdgeX =
      polyInwardSign > 0
        ? Math.max(shoulderTopX + 2, collarX + 2, neckPx.x - Math.max(6, rUpper * 0.18))
        : Math.min(shoulderTopX - 2, collarX - 2, neckPx.x + Math.max(6, rUpper * 0.18));
    const neckSlopeTopY = Math.min(
      neckPx.y - rUpper * 0.25,
      shoulderTopPt.y - Math.max(4, rUpper * 0.18)
    );
    const torsoPoly: Array<{ x: number; y: number }> = [
      { x: farOppositeX, y: -20 },
      { x: neckEdgeX, y: -20 },
      { x: neckEdgeX, y: neckSlopeTopY },
      shoulderTopPt,
      armpitPt,
      upperWaistPt,
      waistPt,
      lowerWaistPt,
      { x: hipX, y: hipY },
      { x: hipX, y: size + 20 },
      { x: farOppositeX, y: size + 20 },
    ];

    const foreInsideTorso =
      pointToPolySignedDist(ePx.x, ePx.y, torsoPoly) < -rFore * 0.25 ||
      pointToPolySignedDist(wPx.x, wPx.y, torsoPoly) < -rFore * 0.25;
    const handTol = arm.zLayer === 'behind-torso' ? -rHand * 0.25 : 0;
    const handInsideTorso =
      pointToPolySignedDist(wPx.x, wPx.y, torsoPoly) < handTol ||
      pointToPolySignedDist(pPx.x, pPx.y, torsoPoly) < handTol ||
      pointToPolySignedDist(tipPx.x, tipPx.y, torsoPoly) < handTol;

    // Vertical taper boundary for arm exclusion: 1.0 above armpit, smoothly decaying to 0.0 into waist
    const waistTransitionBotY = armpitY + Math.max(26, (hipY - armpitY) * 0.44);
    const blendW = clamp(rig.skinningBlendWidth, 0.12, 0.45);
    const cw = rig.customSkinningWeights;
    const shFalloff = clamp(cw?.shoulderAnchorFalloff ?? 0.22, 0.05, 0.60);
    const elFalloff = clamp(cw?.elbowFalloff ?? blendW, 0.08, 0.70);
    const wrFalloff = clamp(cw?.wristFalloff ?? blendW * 1.15, 0.08, 0.70);
    const torsoBlend = clamp(cw?.torsoRootBlend ?? 0.65, 0.0, 1.0);

    // Safe global background reference sampled at upper/lower outer corners so arm touching canvas border never zeroes fgConfidence
    const bgCornerTop = sampleSmoothEdgeRgba(isOnViewerLeft ? 2 : size - 3, Math.max(2, minY + 4));
    const bgCornerVeryTop = sampleSmoothEdgeRgba(isOnViewerLeft ? 2 : size - 3, 2);
    const bgCornerOuter = sampleSmoothEdgeRgba(outerEdgeX, Math.max(2, Math.min(size - 3, Math.round(sPx.y))));
    const bgRef =
      bgCornerOuter[3] < 128
        ? bgCornerOuter
        : minX <= 4 || maxX >= size - 4
          ? (minY <= 4 ? bgCornerVeryTop : bgCornerTop)
          : bgCornerOuter;

    const rowOutR = new Float32Array(roiH);
    const rowOutG = new Float32Array(roiH);
    const rowOutB = new Float32Array(roiH);
    const rowOutA = new Float32Array(roiH);
    const outerEdgeOnClippedBorder = (isOnViewerLeft && minX <= 4) || (!isOnViewerLeft && maxX >= size - 4);

    for (let ly = 0; ly < roiH; ly++) {
      const gy = minY + ly;
      const [rawEr, rawEg, rawEb, rawEa] = sampleSmoothEdgeRgba(outerEdgeX, gy);
      // If outerEdgeX touches the clipped arm/sleeve/hand/torso on a clipped row, keep bgRef instead of eating the hand/forearm
      const edgeInsideClippedLimb =
        outerEdgeOnClippedBorder &&
        (pointToSegDist(outerEdgeX, gy, sPx.x, sPx.y, ePx.x, ePx.y).d <= rUpper * 1.3 ||
          pointToSegDist(outerEdgeX, gy, ePx.x, ePx.y, wPx.x, wPx.y).d <= rFore * 1.3 ||
          pointToSegDist(outerEdgeX, gy, wPx.x, wPx.y, tipPx.x, tipPx.y).d <= rHand * 1.25);
      const devBg = Math.hypot(rawEr - bgRef[0], rawEg - bgRef[1], rawEb - bgRef[2]);
      const useFallbackBg = (edgeInsideClippedLimb || devBg > 70) && bgRef[3] >= 128 && rawEa >= 128;
      rowOutR[ly] = useFallbackBg ? bgRef[0] : rawEr;
      rowOutG[ly] = useFallbackBg ? bgRef[1] : rawEg;
      rowOutB[ly] = useFallbackBg ? bgRef[2] : rawEb;
      rowOutA[ly] = useFallbackBg ? bgRef[3] : rawEa;
    }

    // Exterior background flood-fill from ROI outer border so enclosed pale skin / white sleeves / cuffs
    // inside the lower arm outline are NEVER punched transparent by colDist thresholding!
    const isExteriorBg = new Uint8Array(totalPx);
    const bfsQueue = new Int32Array(totalPx);
    let qHead = 0;
    let qTail = 0;
    const isBgMatchAt = (lx: number, ly: number): boolean => {
      const srcIdx = ((minY + ly) * size + (minX + lx)) * 4;
      const ea = rowOutA[ly];
      if (ea < 128) return pixels[srcIdx + 3] < 140;
      const er = rowOutR[ly];
      const eg = rowOutG[ly];
      const eb = rowOutB[ly];
      const d = rgbDistPx(pixels, srcIdx, er, eg, eb);
      // Use strict tolerance on black/dark & pure-white backgrounds so outlines and white sleeves stay foreground
      const tol = er + eg + eb < 48 ? 8 : er + eg + eb > 690 ? 10 : 18;
      return d <= tol;
    };
    const isEdgeSeedInsideLimb = (lx: number, ly: number): boolean => {
      const onClippedEdge =
        (minX === 0 && lx === 0) ||
        (maxX === size && lx === roiW - 1) ||
        (minY === 0 && ly === 0) ||
        (maxY === size && ly === roiH - 1);
      if (!onClippedEdge) return false;
      const gx = minX + lx;
      const gy = minY + ly;
      if (
        pointToSegDist(gx, gy, sPx.x, sPx.y, ePx.x, ePx.y).d <= rUpper * 1.3 ||
        pointToSegDist(gx, gy, ePx.x, ePx.y, wPx.x, wPx.y).d <= rFore * 1.3 ||
        pointToSegDist(gx, gy, wPx.x, wPx.y, tipPx.x, tipPx.y).d <= rHand * 1.25
      ) {
        return true;
      }
      if (fingerSegsPx.length > 0 && gx >= hkMinX - rFinger * 1.8 && gx <= hkMaxX + rFinger * 1.8 && gy >= hkMinY - rFinger * 1.8 && gy <= hkMaxY + rFinger * 1.8) {
        for (let fi = 0; fi < fingerSegsPx.length; fi++) {
          const seg = fingerSegsPx[fi];
          if (pointToSegDist(gx, gy, seg[0], seg[1], seg[2], seg[3]).d <= rFinger * 1.65) {
            return true;
          }
        }
      }
      return false;
    };
    const trySeedBg = (lx: number, ly: number) => {
      const idx = ly * roiW + lx;
      if (isExteriorBg[idx]) return;
      if (isEdgeSeedInsideLimb(lx, ly)) return;
      if (isBgMatchAt(lx, ly)) {
        isExteriorBg[idx] = 1;
        bfsQueue[qTail++] = idx;
      }
    };
    for (let lx = 0; lx < roiW; lx++) {
      trySeedBg(lx, 0);
      trySeedBg(lx, roiH - 1);
    }
    for (let ly = 0; ly < roiH; ly++) {
      trySeedBg(0, ly);
      trySeedBg(roiW - 1, ly);
    }
    while (qHead < qTail) {
      const cur = bfsQueue[qHead++];
      const cx = cur % roiW;
      const cy = (cur / roiW) | 0;
      if (cx > 0) trySeedBg(cx - 1, cy);
      if (cx + 1 < roiW) trySeedBg(cx + 1, cy);
      if (cy > 0) trySeedBg(cx, cy - 1);
      if (cy + 1 < roiH) trySeedBg(cx, cy + 1);
    }

    // Per-row scanline body/waist edge detection: detects exact waist/armpit wall or arm-to-body attachment
    const inwardSign = isOnViewerLeft ? 1 : -1;
    const rowArmAxisLx = new Float32Array(roiH);
    const rowBodyWallLx = new Float32Array(roiH);
    const rowMergedWithBody = new Uint8Array(roiH);
    const torsoCoreGx = neckPx.x;

    const armSegs: Array<[{ x: number; y: number }, { x: number; y: number }]> = [
      [sPx, ePx],
      [ePx, wPx],
      [wPx, tipPx],
    ];
    for (let ly = 0; ly < roiH; ly++) {
      const gy = minY + ly;
      let bestX = sPx.x;
      let bestDy = 1e9;
      let bestDistToTorso = 1e9;
      for (const [a, b] of armSegs) {
        const yMin = Math.min(a.y, b.y);
        const yMax = Math.max(a.y, b.y);
        if (gy >= yMin && gy <= yMax) {
          let candX: number;
          if (Math.abs(b.y - a.y) > 0.5) {
            const t = (gy - a.y) / (b.y - a.y);
            candX = a.x + (b.x - a.x) * clamp(t, 0, 1);
          } else {
            candX = Math.abs(a.x - torsoCoreGx) <= Math.abs(b.x - torsoCoreGx) ? a.x : b.x;
          }
          const distToTorso = Math.abs(candX - torsoCoreGx);
          if (bestDy > 0 || distToTorso < bestDistToTorso) {
            bestX = candX;
            bestDy = 0;
            bestDistToTorso = distToTorso;
          }
          continue;
        }
        const dy = Math.min(Math.abs(gy - yMin), Math.abs(gy - yMax));
        const endX = Math.abs(gy - a.y) <= Math.abs(gy - b.y) ? a.x : b.x;
        const distToTorso = Math.abs(endX - torsoCoreGx);
        // Within upper-arm thickness ties (e.g. horizontal T-pose shoulder vs fingertip), prefer innermost joint toward torso
        if (bestDy > 0 && (dy < bestDy - 4 || (Math.abs(dy - bestDy) <= 6 && distToTorso < bestDistToTorso))) {
          bestDy = dy;
          bestX = endX;
          bestDistToTorso = distToTorso;
        }
      }
      // Also consider finger bone segments on row ly so scanning inward never mistakes a gap between spread fingers for the torso wall!
      for (const seg of fingerSegsPx) {
        const yMin = Math.min(seg[1], seg[3]);
        const yMax = Math.max(seg[1], seg[3]);
        if (gy >= yMin - rFinger && gy <= yMax + rFinger) {
          let candX: number;
          if (Math.abs(seg[3] - seg[1]) > 0.5) {
            const t = clamp((gy - seg[1]) / (seg[3] - seg[1]), 0, 1);
            candX = seg[0] + (seg[2] - seg[0]) * t;
          } else {
            candX = Math.abs(seg[0] - torsoCoreGx) <= Math.abs(seg[2] - torsoCoreGx) ? seg[0] : seg[2];
          }
          // Prefer the innermost finger X (closest to torsoCoreGx) so inter-finger gaps stay outward of the scan start
          if (Math.abs(candX - torsoCoreGx) < Math.abs(bestX - torsoCoreGx)) {
            bestX = candX;
            bestDy = 0;
            bestDistToTorso = Math.abs(candX - torsoCoreGx);
          }
        }
      }
      const axisLx = clamp(Math.round(bestX - minX), 0, roiW - 1);
      rowArmAxisLx[ly] = axisLx;

      const inTorsoY = gy >= neckPx.y - rUpper * 0.65 && gy <= Math.max(pelvisPx.y + rFore * 1.4, tipPx.y);
      if (!inTorsoY) {
        rowBodyWallLx[ly] = isOnViewerLeft ? roiW + 999 : -999;
        continue;
      }

      // Scan inward from arm bone axis toward torso midline; >=2 exterior-connected bg pixels mark a real gap
      let sawBgGap = false;
      let bgGapRun = 0;
      let bodyWallFound = -1;
      const maxTorsoStopLx = clamp(Math.round(torsoCoreGx - minX), 0, roiW - 1);
      if (inwardSign > 0) {
        for (let sx = axisLx; sx <= maxTorsoStopLx; sx++) {
          if (isExteriorBg[ly * roiW + sx] === 1) {
            bgGapRun++;
            if (bgGapRun >= 2) sawBgGap = true;
          } else {
            bgGapRun = 0;
            if (sawBgGap) {
              bodyWallFound = sx;
              break;
            }
          }
        }
        if (!sawBgGap) {
          rowMergedWithBody[ly] = 1;
          rowBodyWallLx[ly] = axisLx;
        } else {
          rowBodyWallLx[ly] = bodyWallFound >= 0 ? bodyWallFound : Math.min(roiW - 1, maxTorsoStopLx);
        }
      } else {
        for (let sx = axisLx; sx >= maxTorsoStopLx; sx--) {
          if (isExteriorBg[ly * roiW + sx] === 1) {
            bgGapRun++;
            if (bgGapRun >= 2) sawBgGap = true;
          } else {
            bgGapRun = 0;
            if (sawBgGap) {
              bodyWallFound = sx;
              break;
            }
          }
        }
        if (!sawBgGap) {
          rowMergedWithBody[ly] = 1;
          rowBodyWallLx[ly] = axisLx;
        } else {
          rowBodyWallLx[ly] = bodyWallFound >= 0 ? bodyWallFound : Math.max(0, maxTorsoStopLx);
        }
      }
    }

    const shoulderArmpitSpan = Math.max(
      rUpper * 0.95,
      Math.hypot(armpitPt.x - sPx.x, armpitPt.y - sPx.y)
    );
    const topGuardReachPx = Math.max(rUpper * 2.35, shoulderArmpitSpan * 1.55);
    const hndAxisDx = tipPx.x - wPx.x;
    const hndAxisDy = tipPx.y - wPx.y;
    const hndAxisLen = Math.max(1, Math.hypot(hndAxisDx, hndAxisDy));
    const hndUx = hndAxisDx / hndAxisLen;
    const hndUy = hndAxisDy / hndAxisLen;

    // Pass 1: Unified Shoulder-Armpit Blend Zone + Clean Arm Matte + Edge Color Decontamination
    for (let ly = 0; ly < roiH; ly++) {
      const gy = minY + ly;
      const er = rowOutR[ly];
      const eg = rowOutG[ly];
      const eb = rowOutB[ly];
      const ea = rowOutA[ly];
      const isEdgeTransparent = ea < 128;

      for (let lx = 0; lx < roiW; lx++) {
        const gx = minX + lx;
        const pIdx = ly * roiW + lx;
        const outIdx = pIdx * 4;
        const srcIdx = (gy * size + gx) * 4;
        const srcAlphaNorm = pixels[srcIdx + 3] / 255;

        const dUp = pointToSegDist(gx, gy, sPx.x, sPx.y, ePx.x, ePx.y);
        const dFore = pointToSegDist(gx, gy, ePx.x, ePx.y, wPx.x, wPx.y);
        const dHnd = pointToSegDist(gx, gy, wPx.x, wPx.y, tipPx.x, tipPx.y);

        const upProjX = sPx.x + (ePx.x - sPx.x) * dUp.t;
        const upProjY = sPx.y + (ePx.y - sPx.y) * dUp.t;
        const foreProjX = ePx.x + (wPx.x - ePx.x) * dFore.t;
        const foreProjY = ePx.y + (wPx.y - ePx.y) * dFore.t;
        const hndProjX = wPx.x + (tipPx.x - wPx.x) * dHnd.t;
        const hndProjY = wPx.y + (tipPx.y - wPx.y) * dHnd.t;
        const inwardFromShoulder = (gx - sPx.x) * inwardSign;
        const intoDetectedBodyWall = (lx - rowBodyWallLx[ly]) * inwardSign;
        const inTorsoBandY =
          gy >= neckPx.y - rUpper * 0.65 &&
          gy <= Math.max(pelvisPx.y + rFore * 1.4, tipPx.y);

        const hProjAlong = (gx - wPx.x) * hndUx + (gy - wPx.y) * hndUy;
        const hPastTip = Math.max(0, hProjAlong - hndAxisLen);
        const hBeforeWrist = Math.max(0, -hProjAlong);
        const hLatDist = Math.abs(-(gx - wPx.x) * hndUy + (gy - wPx.y) * hndUx);
        const effHandDist = Math.hypot(hLatDist, hPastTip * 2.2, hBeforeWrist);

        // Exact 5-digit finger bone + palm arch distance so splayed/curled pinky & thumb never clip outside palm circle
        let fingerCov = 0;
        let fingerEraseCov = 0;
        if (
          fingerSegsPx.length > 0 &&
          gx >= hkMinX - rFinger * 1.8 &&
          gx <= hkMaxX + rFinger * 1.8 &&
          gy >= hkMinY - rFinger * 1.8 &&
          gy <= hkMaxY + rFinger * 1.8
        ) {
          let minFd = 1e9;
          for (let fi = 0; fi < fingerSegsPx.length; fi++) {
            const seg = fingerSegsPx[fi];
            const d = pointToSegDist(gx, gy, seg[0], seg[1], seg[2], seg[3]).d;
            if (d < minFd) minFd = d;
          }
          fingerCov = 1 - smoothstep(rFinger * 0.92, rFinger * 1.65, minFd);
          fingerEraseCov = 1 - smoothstep(rFinger * 0.80, rFinger * 1.45, minFd);
        }

        // Air-gap barrier: if a verified >=2px air gap separates arm from torso wall, NEVER cross onto torso—
        // but NEVER mistake spread fingers/palm pixels for the torso wall!
        const isHandOrFingerPixel = fingerCov > 0.04 || effHandDist <= rHand * 1.18;
        const airGapTorsoGuard =
          !isHandOrFingerPixel &&
          inTorsoBandY &&
          rowMergedWithBody[ly] === 0 &&
          intoDetectedBodyWall >= -1
            ? 0.0
            : 1.0;

        // Point 1: Smooth Shoulder <-> Armpit Connection Blend Zone (no hard binary boundaries!)
        const dShoulderArmpit = pointToSegDist(gx, gy, sPx.x, sPx.y, armpitPt.x, armpitPt.y).d;
        const shoulderBlendZone =
          (1 - smoothstep(shoulderArmpitSpan * 0.30, shoulderArmpitSpan * 1.55, dShoulderArmpit)) *
          (1 - smoothstep(0.45, 0.85, dUp.t));
        shoulderBlendBuf[pIdx] = shoulderBlendZone;
        bridgeZoneMask[pIdx] =
          1 - smoothstep(shoulderArmpitSpan * 0.45, shoulderArmpitSpan * 1.75, dShoulderArmpit);

        // Explicit arm capsule masks (full arm + inner side)
        const armUpperCut = smoothstep(0.03, 0.14, dUp.t);
        const armUpVal = (1 - smoothstep(rUpper * 0.85, rUpper * 1.15, dUp.d)) * armUpperCut;
        const armFoVal = 1 - smoothstep(rFore * 0.85, rFore * 1.12, dFore.d);
        const armHnVal = Math.max(1 - smoothstep(rHand * 0.76, rHand * 1.06, effHandDist), fingerCov);
        const armMaskVal = Math.max(armUpVal, armFoVal, armHnVal) * airGapTorsoGuard;
        armLimbMask[pIdx] = armMaskVal;

        const useUp = dUp.d <= dFore.d && dUp.d <= dHnd.d;
        const useFore = !useUp && dFore.d <= dHnd.d;
        const nearProjX = useUp ? upProjX : useFore ? foreProjX : hndProjX;
        const nearProjY = useUp ? upProjY : useFore ? foreProjY : hndProjY;
        const toChestX = chestPx.x - nearProjX;
        const toChestY = chestPx.y - nearProjY;
        const toChestLen = Math.hypot(toChestX, toChestY) || 1;
        const nearestSegInward = ((gx - nearProjX) * toChestX + (gy - nearProjY) * toChestY) / toChestLen;
        const innerSideGate = smoothstep(-2.0, 3.0, nearestSegInward);
        armInnerMask[pIdx] = clamp(armMaskVal * innerSideGate, 0, 1);

        // Continuous vertical taper from above-armpit (1.0) to below-armpit waist (0.0)
        const upperZoneHeightW = 1 - smoothstep(armpitY - rUpper * 0.12, waistTransitionBotY, gy);
        upperZoneMask[pIdx] = upperZoneHeightW;
        const upperBoneFactor = 1 - smoothstep(0.65, 1.0, dUp.t);
        const armUpperExcludeEff = armUpVal * upperZoneHeightW * upperBoneFactor;
        armExcludeEffBuf[pIdx] = armUpperExcludeEff;

        // Torso, chest, & upper-shoulder/neck protection mask (1.0 inside chest/neck/shoulder slope, 0.0 outside)
        const sdTorso = pointToPolySignedDist(gx, gy, torsoPoly);
        const featherW = gy <= waistTransitionBotY ? shoulderFeatherW : waistFeatherW;
        let polyProtect = 1 - smoothstep(-featherW, 2.0, sdTorso);
        if (inTorsoBandY && rowMergedWithBody[ly] === 0 && intoDetectedBodyWall < -1.5) {
          polyProtect = 0.0;
        }
        const signedAboveTop =
          (gx - shoulderTopPt.x) * topGuardNx + (gy - shoulderTopPt.y) * topGuardNy;
        const dShoulderCap = Math.hypot(gx - sPx.x, gy - sPx.y);
        const topSideRamp = smoothstep(-shoulderFeatherW * 0.45, shoulderFeatherW * 0.75, signedAboveTop);
        const topRootGate =
          (1 - smoothstep(0.14, 0.42, dUp.t)) *
          (1 - smoothstep(topGuardReachPx * 0.62, topGuardReachPx, dShoulderCap));
        const notDistalLimb =
          dFore.d > rFore * 0.85 && effHandDist > rHand * 0.85 && fingerCov <= 0.08 ? 1 : 0;
        const topEdgeProtect = topSideRamp * topRootGate * notDistalLimb;
        const torsoProtect = Math.max(polyProtect, topEdgeProtect);
        rawTorsoBuf[pIdx] = torsoProtect;
        chestProtectMask[pIdx] = torsoProtect;
        featherMask[pIdx] = torsoProtect > 0.02 && torsoProtect < 0.98 ? 0.5 : 1.0;

        // Clean full-arm cutout: clip upper-arm cap against torso/chest boundary so chest/breasts are never grabbed
        const upperTorsoCut = 1 - smoothstep(0.18, 0.92, torsoProtect);
        const foreTorsoCut = foreInsideTorso ? 1.0 : 1 - smoothstep(0.25, 0.95, torsoProtect);
        const handTorsoCut = handInsideTorso ? 1.0 : 1 - smoothstep(0.25, 0.95, torsoProtect);

        const innerCutoutFade =
          inwardFromShoulder > rUpper * 0.95
            ? 1 - smoothstep(rUpper * 0.95, rUpper * 1.55, inwardFromShoulder)
            : 1.0;
        const capUp = (1 - smoothstep(rUpper * 0.95, rUpper * 1.55, dUp.d)) * innerCutoutFade * upperTorsoCut;
        const capFore = (1 - smoothstep(rFore * 0.88, rFore * 1.42, dFore.d)) * foreTorsoCut;
        const capHnd = Math.max(1 - smoothstep(rHand * 0.82, rHand * 1.22, effHandDist), fingerCov) * handTorsoCut;
        const isUpperSoft = 1 - smoothstep(0.0, rUpper * 0.85, Math.max(0, dUp.d - dFore.d));
        const capsuleEnv = Math.max(capUp, capFore, capHnd) * airGapTorsoGuard;

        // Background erase footprint stays strictly outside protected torso/chest and preserves shoulder socket root
        const socketInnerWeight = smoothstep(-rUpper * 0.55, -rUpper * 0.05, inwardFromShoulder);
        const socketEraseFade = lerp(
          smoothstep(0.03, 0.12, dUp.t),
          smoothstep(0.08, 0.22, dUp.t),
          socketInnerWeight
        );
        const inwardDUp = inwardFromShoulder > 0 ? dUp.d * 1.28 : dUp.d;
        const eCapUp = (1 - smoothstep(rUpper * 0.88, rUpper * 1.45, inwardDUp)) * socketEraseFade;
        const eCapFore = 1 - smoothstep(rFore * 0.92, rFore * 1.48, dFore.d);
        const eCapHnd = Math.max(1 - smoothstep(rHand * 0.72, rHand * 1.08, effHandDist), fingerEraseCov);
        const eraseTorsoGuard = 1 - smoothstep(0.12, 0.88, torsoProtect);
        const eraseCapsuleEnv = Math.max(eCapUp, eCapFore, eCapHnd) * airGapTorsoGuard * eraseTorsoGuard;

        const isDarkBg = er + eg + eb < 48;
        let fgConfidence: number;
        let eraseConfidence: number;
        if (isEdgeTransparent) {
          fgConfidence = smoothstep(24, 165, pixels[srcIdx + 3]);
          eraseConfidence = smoothstep(20, 140, pixels[srcIdx + 3]);
        } else if (!isExteriorBg[pIdx]) {
          // Enclosed inside arm/hand outline (protects pale skin, dark cloth, white sleeves, and cuffs 100%)
          fgConfidence = 1.0;
          eraseConfidence = 1.0;
        } else {
          const colDist = rgbDistPx(pixels, srcIdx, er, eg, eb);
          fgConfidence = isDarkBg
            ? smoothstep(3, 14, colDist)
            : smoothstep(14, 42, colDist);
          eraseConfidence = isDarkBg
            ? smoothstep(3, 14, colDist)
            : smoothstep(12, 36, colDist);
        }

        // Clean cutout alpha: semantic arm mask (when present) is authoritative so
        // gradients / shadows / same-colour sleeves never punch holes or leak background.
        const semantic01 = Math.max(
          semanticRoi ? semanticRoi[pIdx] : 0,
          paintAddRoi[pIdx] / 255
        );
        const fgGate = armForegroundGate(semantic01, fgConfidence, semanticActive);
        const eraseGate = armForegroundGate(semantic01, eraseConfidence, semanticActive);
        const limbAlpha = clamp(capsuleEnv * fgGate * srcAlphaNorm, 0, 1);
        const rawEraseVal = clamp(eraseCapsuleEnv * eraseGate * srcAlphaNorm, 0, 1);
        rawEraseBase[pIdx] = rawEraseVal;
        rawEraseNorm[pIdx] = rawEraseVal;
        alphaMask[pIdx] = Math.round(limbAlpha * 255);

        // Color decontamination on semi-transparent light-background edge pixels (skip on dark backgrounds)
        let outR = pixels[srcIdx];
        let outG = pixels[srcIdx + 1];
        let outB = pixels[srcIdx + 2];
        if (
          !isEdgeTransparent &&
          er + eg + eb >= 90 &&
          isExteriorBg[pIdx] &&
          limbAlpha > 0.02 &&
          (limbAlpha < 0.92 || fgGate < 0.94)
        ) {
          const effA = Math.max(0.32, Math.min(limbAlpha, fgGate));
          outR = clamp(Math.round(er + (outR - er) / effA), 0, 255);
          outG = clamp(Math.round(eg + (outG - eg) / effA), 0, 255);
          outB = clamp(Math.round(eb + (outB - eb) / effA), 0, 255);
        }
        armImg.data[outIdx] = outR;
        armImg.data[outIdx + 1] = outG;
        armImg.data[outIdx + 2] = outB;
        armImg.data[outIdx + 3] = alphaMask[pIdx];

        const rootAttach = lerp(
          1.0,
          smoothstep(0.0, shFalloff, dUp.t + (1 - capUp) * 0.35),
          torsoBlend * isUpperSoft
        );
        const radU = Math.exp(-Math.pow(dUp.d / Math.max(18, rUpper * 1.25), 2) * 1.25);
        const radF = Math.exp(-Math.pow(dFore.d / Math.max(16, rFore * 1.25), 2) * 1.25);
        const radH = Math.max(fingerCov, Math.exp(-Math.pow(dHnd.d / Math.max(18, rHand * 1.45), 2) * 1.1));
        const uScore = radU * (1 - 0.5 * smoothstep(1 - elFalloff, 1, dUp.t)) + 1e-6;
        const fScore =
          radF *
            (0.5 + 0.5 * smoothstep(0, elFalloff, dFore.t)) *
            (0.5 + 0.5 * (1 - smoothstep(1 - wrFalloff, 1, dFore.t))) +
          1e-6;
        const hScore = radH * (0.5 + 0.5 * smoothstep(0, wrFalloff, dHnd.t)) + 1e-6;
        const wSum = uScore + fScore + hScore;

        wUpper[pIdx] = (uScore / wSum) * rootAttach;
        wForearm[pIdx] = (fScore / wSum) * rootAttach;
        wHand[pIdx] = (hScore / wSum) * rootAttach;
      }
    }

    // Point 4 & 5: Separable Shoulder-to-Armpit Bridge Closing (kernel radius 3-5% of shoulderSpan)
    // Seals narrow gaps in (arm U torso) union strictly in the shoulder->armpit bridge band
    const bridgeR = clamp(Math.round(shoulderSpan * 0.04), 2, 7);
    const unionRaw = new Float32Array(totalPx);
    for (let pIdx = 0; pIdx < totalPx; pIdx++) {
      unionRaw[pIdx] = Math.max(rawTorsoBuf[pIdx], armLimbMask[pIdx]);
    }
    const bridgeHDilate = new Float32Array(totalPx);
    const bridgeDilate = new Float32Array(totalPx);
    const bridgeHErode = new Float32Array(totalPx);
    for (let ly = 0; ly < roiH; ly++) {
      const rowBase = ly * roiW;
      for (let lx = 0; lx < roiW; lx++) {
        const pIdx = rowBase + lx;
        if (bridgeZoneMask[pIdx] < 0.05) {
          bridgeHDilate[pIdx] = unionRaw[pIdx];
          continue;
        }
        const x0 = Math.max(0, lx - bridgeR);
        const x1 = Math.min(roiW - 1, lx + bridgeR);
        let mx = 0;
        for (let nx = x0; nx <= x1; nx++) {
          const v = unionRaw[rowBase + nx];
          if (v > mx) mx = v;
        }
        bridgeHDilate[pIdx] = mx;
      }
    }
    for (let ly = 0; ly < roiH; ly++) {
      const y0 = Math.max(0, ly - bridgeR);
      const y1 = Math.min(roiH - 1, ly + bridgeR);
      for (let lx = 0; lx < roiW; lx++) {
        const pIdx = ly * roiW + lx;
        if (bridgeZoneMask[pIdx] < 0.05) {
          bridgeDilate[pIdx] = bridgeHDilate[pIdx];
          continue;
        }
        let mx = 0;
        for (let ny = y0; ny <= y1; ny++) {
          const v = bridgeHDilate[ny * roiW + lx];
          if (v > mx) mx = v;
        }
        bridgeDilate[pIdx] = mx;
      }
    }
    for (let ly = 0; ly < roiH; ly++) {
      const rowBase = ly * roiW;
      for (let lx = 0; lx < roiW; lx++) {
        const pIdx = rowBase + lx;
        if (bridgeZoneMask[pIdx] < 0.05) {
          bridgeHErode[pIdx] = unionRaw[pIdx];
          continue;
        }
        const x0 = Math.max(0, lx - bridgeR);
        const x1 = Math.min(roiW - 1, lx + bridgeR);
        let mn = 1;
        for (let nx = x0; nx <= x1; nx++) {
          const v = bridgeDilate[rowBase + nx];
          if (v < mn) mn = v;
        }
        bridgeHErode[pIdx] = mn;
      }
    }
    for (let ly = 0; ly < roiH; ly++) {
      const y0 = Math.max(0, ly - bridgeR);
      const y1 = Math.min(roiH - 1, ly + bridgeR);
      for (let lx = 0; lx < roiW; lx++) {
        const pIdx = ly * roiW + lx;
        const bz = bridgeZoneMask[pIdx];
        if (bz < 0.05) {
          bridgeUnionBuf[pIdx] = unionRaw[pIdx];
          continue;
        }
        let mn = 1;
        for (let ny = y0; ny <= y1; ny++) {
          const v = bridgeHErode[ny * roiW + lx];
          if (v < mn) mn = v;
        }
        bridgeUnionBuf[pIdx] = lerp(unionRaw[pIdx], mn, bz);
        // Unify bridged shoulder seam back into rawEraseNorm ONLY outside protected torso & shoulder socket
        if (
          rawEraseNorm[pIdx] < 0.95 &&
          mn > 0.35 &&
          isExteriorBg[pIdx] === 0 &&
          chestProtectMask[pIdx] < 0.15
        ) {
          rawEraseNorm[pIdx] = Math.max(rawEraseNorm[pIdx], mn * bz * 0.92 * (1 - chestProtectMask[pIdx]));
        }
      }
    }

    prevProtectEmaMap.delete(arm.handedness);

    // Fill enclosed pinholes left by colour-distance matting so the skin mesh
    // has no missing triangles (which appear as tears once the arm moves).
    alphaMask.set(fillEnclosedArmMaskHoles(alphaMask, roiW, roiH));
    const eraseBin = new Uint8ClampedArray(totalPx);
    for (let i = 0; i < totalPx; i++) eraseBin[i] = Math.round(rawEraseNorm[i] * 255);
    const eraseRepaired = fillEnclosedArmMaskHoles(eraseBin, roiW, roiH, 5);
    for (let i = 0; i < totalPx; i++) {
      if (eraseRepaired[i] === 255 && eraseBin[i] <= 5) {
        rawEraseNorm[i] = 1;
        rawEraseBase[i] = 1;
      }
    }

    // Pass 2a: Tightly dilate rest-arm footprint (2px anti-ghost rim) while strictly respecting torso/chest protection mask
    const dilatedMask = new Float32Array(totalPx);
    for (let ly = 0; ly < roiH; ly++) {
      const y0 = Math.max(0, ly - 2);
      const y1 = Math.min(roiH - 1, ly + 2);
      const edgeT = minY > 0 ? smoothstep(0, 4, ly) : 1;
      const edgeB = maxY < size ? smoothstep(0, 4, roiH - 1 - ly) : 1;
      for (let lx = 0; lx < roiW; lx++) {
        const pIdx = ly * roiW + lx;
        const protectFade = 1 - smoothstep(0.12, 0.88, chestProtectMask[pIdx]);
        if (protectFade <= 0.002) {
          dilatedMask[pIdx] = 0;
          continue;
        }
        const x0 = Math.max(0, lx - 2);
        const x1 = Math.min(roiW - 1, lx + 2);
        let maxFg = rawEraseNorm[pIdx];
        for (let ny = y0; ny <= y1; ny++) {
          const rowBase = ny * roiW;
          for (let nx = x0; nx <= x1; nx++) {
            const val = rawEraseNorm[rowBase + nx];
            if (val > maxFg) maxFg = val;
          }
        }
        const solidFootprint = smoothstep(0.08, 0.36, maxFg);
        const edgeL = minX > 0 ? smoothstep(0, 4, lx) : 1;
        const edgeR = maxX < size ? smoothstep(0, 4, roiW - 1 - lx) : 1;
        const baseErase = solidFootprint * edgeL * edgeR * edgeT * edgeB;
        const upperInnerPriority = baseErase * armInnerMask[pIdx] * upperZoneMask[pIdx];
        dilatedMask[pIdx] = clamp(Math.max(upperInnerPriority, baseErase) * protectFade, 0, 1);
      }
    }

    // Step 5b: Morphological connected-component check strictly where torso/waist isn't protected
    // Recover any connected remnant arm chunks without punching into the protected waist!
    const areaThreshold = Math.max(16, Math.round(Math.min(rUpper, rFore) * 0.75));
    const ccVisited = new Uint8Array(totalPx);
    const ccQueue = new Int32Array(totalPx);
    const compPixels = new Int32Array(totalPx);
    for (let p = 0; p < totalPx; p++) {
      if (
        ccVisited[p] ||
        armLimbMask[p] < 0.35 ||
        dilatedMask[p] >= 0.35 ||
        rawEraseBase[p] < 0.25 ||
        chestProtectMask[p] >= 0.25
      ) {
        continue;
      }
      let head = 0;
      let tail = 0;
      ccVisited[p] = 1;
      ccQueue[tail++] = p;
      while (head < tail) {
        const cur = ccQueue[head++];
        compPixels[head - 1] = cur;
        const cx = cur % roiW;
        const cy = (cur / roiW) | 0;
        const tryPush = (nx: number, ny: number) => {
          if (nx < 0 || nx >= roiW || ny < 0 || ny >= roiH) return;
          const np = ny * roiW + nx;
          if (
            !ccVisited[np] &&
            armLimbMask[np] >= 0.35 &&
            dilatedMask[np] < 0.35 &&
            rawEraseBase[np] >= 0.22 &&
            chestProtectMask[np] < 0.25
          ) {
            ccVisited[np] = 1;
            ccQueue[tail++] = np;
          }
        };
        tryPush(cx - 1, cy);
        tryPush(cx + 1, cy);
        tryPush(cx, cy - 1);
        tryPush(cx, cy + 1);
      }
      if (tail >= areaThreshold) {
        for (let k = 0; k < tail; k++) {
          const idx = compPixels[k];
          const protectFade = 1 - smoothstep(0.12, 0.88, chestProtectMask[idx]);
          dilatedMask[idx] = Math.max(dilatedMask[idx], clamp(armLimbMask[idx], 0.75, 1.0) * protectFade);
        }
      }
    }

    // Pass 2b: Bidirectional clean exterior-background scanline inpainting
    // Strictly samples verified exterior background outside dilatedMask so torso/clothing colors NEVER bleed into the arm patch!
    const sampleCleanExterior = (lx: number, ly: number): [number, number, number, number] => {
      let sr = 0;
      let sg = 0;
      let sb = 0;
      let sa = 0;
      let cnt = 0;
      for (let dy = -2; dy <= 2; dy++) {
        const ny = ly + dy;
        if (ny < 0 || ny >= roiH) continue;
        const nIdx = ny * roiW + lx;
        if (isExteriorBg[nIdx] === 1 && dilatedMask[nIdx] < 0.02) {
          const sIdx = ((minY + ny) * size + (minX + lx)) * 4;
          sr += pixels[sIdx];
          sg += pixels[sIdx + 1];
          sb += pixels[sIdx + 2];
          sa += pixels[sIdx + 3];
          cnt++;
        }
      }
      if (cnt > 0) return [sr / cnt, sg / cnt, sb / cnt, sa / cnt];
      const sIdx = ((minY + ly) * size + (minX + lx)) * 4;
      return [pixels[sIdx], pixels[sIdx + 1], pixels[sIdx + 2], pixels[sIdx + 3]];
    };

    for (let ly = 0; ly < roiH; ly++) {
      const er = rowOutR[ly];
      const eg = rowOutG[ly];
      const eb = rowOutB[ly];
      const ea = rowOutA[ly];

      for (let lx = 0; lx < roiW; lx++) {
        const pIdx = ly * roiW + lx;
        const inpaintAlpha = dilatedMask[pIdx];
        if (inpaintAlpha <= 0.002) continue;
        const outIdx = pIdx * 4;

        let foundL = -1;
        for (let sx = lx - 1; sx >= 0; sx--) {
          const sIdx = ly * roiW + sx;
          if (isExteriorBg[sIdx] === 1 && dilatedMask[sIdx] < 0.02) {
            foundL = sx;
            break;
          }
          // Stop if we hit unrelated non-arm body geometry outside the arm mask
          if (isExteriorBg[sIdx] === 0 && dilatedMask[sIdx] < 0.02) break;
        }

        let foundR = -1;
        for (let sx = lx + 1; sx < roiW; sx++) {
          const sIdx = ly * roiW + sx;
          if (isExteriorBg[sIdx] === 1 && dilatedMask[sIdx] < 0.02) {
            foundR = sx;
            break;
          }
          // Stop if we hit torso/hair/clothing so inner torso color is NEVER sampled
          if (isExteriorBg[sIdx] === 0 && dilatedMask[sIdx] < 0.02) break;
        }

        let foundU = -1;
        for (let sy = ly - 1; sy >= 0; sy--) {
          const sIdx = sy * roiW + lx;
          if (isExteriorBg[sIdx] === 1 && dilatedMask[sIdx] < 0.02) {
            foundU = sy;
            break;
          }
          if (isExteriorBg[sIdx] === 0 && dilatedMask[sIdx] < 0.02) break;
        }

        let foundD = -1;
        for (let sy = ly + 1; sy < roiH; sy++) {
          const sIdx = sy * roiW + lx;
          if (isExteriorBg[sIdx] === 1 && dilatedMask[sIdx] < 0.02) {
            foundD = sy;
            break;
          }
          if (isExteriorBg[sIdx] === 0 && dilatedMask[sIdx] < 0.02) break;
        }

        let sr = 0;
        let sg = 0;
        let sb = 0;
        let sa = 0;
        let wSum = 0;

        if (foundL >= 0) {
          const d = lx - foundL;
          const w = 1 / (d * d + 4);
          const c = sampleCleanExterior(foundL, ly);
          sr += c[0] * w;
          sg += c[1] * w;
          sb += c[2] * w;
          sa += (c[3] / 255) * w;
          wSum += w;
        }
        if (foundR >= 0) {
          const d = foundR - lx;
          const w = 1 / (d * d + 4);
          const c = sampleCleanExterior(foundR, ly);
          sr += c[0] * w;
          sg += c[1] * w;
          sb += c[2] * w;
          sa += (c[3] / 255) * w;
          wSum += w;
        }
        if (foundU >= 0) {
          const d = ly - foundU;
          const w = 1 / (d * d + 4);
          const c = sampleCleanExterior(lx, foundU);
          sr += c[0] * w;
          sg += c[1] * w;
          sb += c[2] * w;
          sa += (c[3] / 255) * w;
          wSum += w;
        }
        if (foundD >= 0) {
          const d = foundD - ly;
          const w = 1 / (d * d + 4);
          const c = sampleCleanExterior(lx, foundD);
          sr += c[0] * w;
          sg += c[1] * w;
          sb += c[2] * w;
          sa += (c[3] / 255) * w;
          wSum += w;
        }

        let ir = er;
        let ig = eg;
        let ib = eb;
        let ia = ea / 255;

        if (wSum > 0) {
          ir = sr / wSum;
          ig = sg / wSum;
          ib = sb / wSum;
          ia = sa / wSum;
        } else if (
          rowMergedWithBody[ly] === 0 ||
          chestProtectMask[pIdx] < 0.35
        ) {
          ir = er;
          ig = eg;
          ib = eb;
          ia = ea / 255;
        } else {
          continue;
        }

        if ((bgRef[3] < 200 || ea < 200) && ia < 0.90) {
          hasTransparentBg = true;
          if (bgEraseImg) {
            // Erase 100% of inpaintAlpha via destination-out ONLY when portrait background is genuinely transparent
            bgEraseImg.data[outIdx + 3] = Math.round(inpaintAlpha * 255);
          }
        }
        bgImg.data[outIdx] = clamp(Math.round(ir), 0, 255);
        bgImg.data[outIdx + 1] = clamp(Math.round(ig), 0, 255);
        bgImg.data[outIdx + 2] = clamp(Math.round(ib), 0, 255);
        bgImg.data[outIdx + 3] = Math.round(inpaintAlpha * ia * 255);
      }
    }

    bgCtx.putImageData(bgImg, 0, 0);
    armCtx.putImageData(armImg, 0, 0);
    if (hasTransparentBg && bgEraseCtx && bgEraseImg) {
      bgEraseCtx.putImageData(bgEraseImg, 0, 0);
    }

    // Step 5b: Pre-render diagnostic mask visualization canvas (Blue=Protect, Yellow=Feather, Green=ArmMask)
    const debugMaskCanvas = document.createElement('canvas');
    debugMaskCanvas.width = roiW;
    debugMaskCanvas.height = roiH;
    const dbgCtx = debugMaskCanvas.getContext('2d');
    if (dbgCtx) {
      const dbgImg = dbgCtx.createImageData(roiW, roiH);
      for (let pIdx = 0; pIdx < totalPx; pIdx++) {
        const outIdx = pIdx * 4;
        const pVal = chestProtectMask[pIdx];
        const fVal = featherMask[pIdx];
        const aVal = armLimbMask[pIdx];
        if (pVal > 0.45) {
          dbgImg.data[outIdx] = 59;
          dbgImg.data[outIdx + 1] = 130;
          dbgImg.data[outIdx + 2] = 246;
          dbgImg.data[outIdx + 3] = 105;
        } else if (fVal > 0.05 && fVal < 0.95) {
          dbgImg.data[outIdx] = 250;
          dbgImg.data[outIdx + 1] = 204;
          dbgImg.data[outIdx + 2] = 21;
          dbgImg.data[outIdx + 3] = 130;
        } else if (aVal > 0.45) {
          dbgImg.data[outIdx] = 16;
          dbgImg.data[outIdx + 1] = 185;
          dbgImg.data[outIdx + 2] = 129;
          dbgImg.data[outIdx + 3] = 95;
        }
      }
      dbgCtx.putImageData(dbgImg, 0, 0);
    }

    const meshGrid = buildArmMeshGrid(
      roiW,
      roiH,
      minX,
      minY,
      sPx,
      ePx,
      wPx,
      tipPx,
      rUpper,
      rFore,
      rHand,
      blendW,
      alphaMask,
      cw,
      chestPx.x,
      armpitPt,
      torsoPoly,
      foreInsideTorso,
      handInsideTorso,
      rowMergedWithBody,
      rowBodyWallLx,
      shoulderTopPt,
      topGuardNx,
      topGuardNy,
      topGuardReachPx,
      shoulderFeatherW,
      { enabled: rig.bindingMode === 'rig-v2', overrides: rig.rigV2?.weightOverrides }
    );

    const effectiveRestHk =
      arm.handKeypoints ??
      derivePoseHandKeypoints21(
        arm.wrist,
        arm.elbow,
        arm.handedness === 'left',
        'neutral',
        undefined,
        arm.handRadius ?? 30,
        arm.palmCenter
      );

    const restHandKeypointsPx: Array<{ x: number; y: number }> = [
      wPx,
      toPx(effectiveRestHk.thumbMcp),
      toPx(effectiveRestHk.thumbPip),
      toPx(effectiveRestHk.thumbDip),
      toPx(effectiveRestHk.thumbTip),
      toPx(effectiveRestHk.indexMcp),
      toPx(effectiveRestHk.indexPip),
      toPx(effectiveRestHk.indexDip),
      toPx(effectiveRestHk.indexTip),
      toPx(effectiveRestHk.middleMcp),
      toPx(effectiveRestHk.middlePip),
      toPx(effectiveRestHk.middleDip),
      toPx(effectiveRestHk.middleTip),
      toPx(effectiveRestHk.ringMcp),
      toPx(effectiveRestHk.ringPip),
      toPx(effectiveRestHk.ringDip),
      toPx(effectiveRestHk.ringTip),
      toPx(effectiveRestHk.pinkyMcp),
      toPx(effectiveRestHk.pinkyPip),
      toPx(effectiveRestHk.pinkyDip),
      toPx(effectiveRestHk.pinkyTip),
    ];

    const thumbSideSign = detectThumbSideSign(
      arm.wrist,
      effectiveRestHk,
      arm.handedness === 'left',
      arm.palmCenter
    );

    const { armPalmCutoutCanvas, handSubMesh } = buildHandSubMeshAndPalmCutout(
      armImg,
      minX,
      minY,
      roiW,
      roiH,
      restHandKeypointsPx,
      rHand,
      rFinger,
      thumbSideSign,
      enabledFingerIndices
    );

    // Layered rigid prototype: cut upper/fore/hand layers with joint caps
    // for the configured single arm; other side stays static in this mode.
    let layered: ArmLbsSegmentCache['layered'];
    let effectiveBgPatch = bgPatchCanvas;
    if (rig.bindingMode === 'layered-rigid' && (rig.armLayers?.side ?? 'right') === arm.handedness) {
      const off = (p: { x: number; y: number }) => ({ x: p.x - minX, y: p.y - minY });
      const cut = cutArmLayers(
        { data: armImg.data, width: roiW, height: roiH },
        alphaMask,
        { s: off(sPx), e: off(ePx), w: off(wPx), tip: off(tipPx) },
        { upper: rUpper, fore: rFore, hand: rHand },
      );
      const toCanvas = (img: { data: Uint8ClampedArray; width: number; height: number }) => {
        const c = document.createElement('canvas');
        c.width = roiW; c.height = roiH;
        c.getContext('2d')?.putImageData(new ImageData(img.data as Uint8ClampedArray<ArrayBuffer>, roiW, roiH), 0, 0);
        return c;
      };
      layered = {
        upper: toCanvas(cut.upper), fore: toCanvas(cut.fore), hand: toCanvas(cut.hand),
        joints: { s: sPx, e: ePx, w: wPx },
        limits: rig.armLayers?.limits ?? LAYERED_ARM_LIMITS,
        capRadii: cut.capRadii,
      };
      if (rig.armLayers?.version === 2) {
        // Forearm-only v2: paint strokes refine mask, cut fore/hand/strip.
        const mask2 = new Uint8ClampedArray(alphaMask);
        applyPaintStrokes(mask2, roiW, roiH, rig.armLayers.paintStrokes ?? [],
          { x: minX, y: minY, scale: size / SCALE });
        const fc = cutForearmLayers(
          { data: armImg.data, width: roiW, height: roiH }, mask2,
          { e: off(ePx), w: off(wPx) }, { fore: rFore, hand: rHand });
        // Background behind forearm only: upper arm stays static photo, so
        // the patch must not erase it. Uploaded patch still overrides below.
        const foreMask = new Uint8ClampedArray(roiW * roiH);
        const ee = off(ePx), ww = off(wPx);
        const fdx = ww.x - ee.x, fdy = ww.y - ee.y, fl2 = fdx * fdx + fdy * fdy || 1;
        for (let y = 0; y < roiH; y++) for (let x = 0; x < roiW; x++) {
          const i = y * roiW + x;
          const t = ((x - ee.x) * fdx + (y - ee.y) * fdy) / fl2;
          if (mask2[i] >= 8 && (t >= -0.05 || Math.hypot(x - ee.x, y - ee.y) < rFore * 1.05)) foreMask[i] = 255;
        }
        effectiveBgPatch = toCanvas(inpaintBodyPatch(
          { data: armImg.data, width: roiW, height: roiH }, foreMask));
        layered.v2 = {
          fore: toCanvas(fc.fore), hand: toCanvas(fc.hand), strip: toCanvas(fc.strip),
          elbow: ePx,
          safeRange: rig.armLayers.safeRange ?? FOREARM_SAFE_RANGE,
          softStrip: !!rig.armLayers.softStrip,
        };
      }
      const uploaded = uploadedPatchImage(rig.armLayers?.bodyPatch ?? '');
      if (uploaded) {
        const c = document.createElement('canvas');
        c.width = roiW; c.height = roiH;
        // Uploaded patch is a full-frame image; crop the arm ROI from it.
        c.getContext('2d')?.drawImage(uploaded, minX, minY, roiW, roiH, 0, 0, roiW, roiH);
        effectiveBgPatch = c;
      }
    }

    return {
      handedness: arm.handedness,
      roiX: minX,
      roiY: minY,
      roiW,
      roiH,
      shoulderPx: sPx,
      elbowPx: ePx,
      wristPx: wPx,
      palmPx: pPx,
      upperArmRadiusPx: rUpper,
      handClipRadiusPx: Math.max(handMaxExtentPx * 1.28, rHand * 1.5, 72),
      outwardDirX: polyOutwardDir,
      bgPatchCanvas: effectiveBgPatch,
      bgEraseCanvas: layered?.v2 ? undefined : hasTransparentBg && bgEraseCtx ? bgEraseCanvas : undefined,
      armCutoutCanvas,
      armPalmCutoutCanvas,
      handSubMesh,
      debugMaskCanvas,
      torsoPolyPx: torsoPoly,
      armpitPx: armpitPt,
      upperArmEdgePx: shoulderTopPt,
      wUpper,
      wForearm,
      wHand,
      alphaMask,
      meshGrid,
      restHandKeypointsPx,
      layered,
    };
  };

  const leftArm = rig.partVisibility.leftArm ? buildSingleArmCache(rig.anchors.leftArm) : undefined;
  const rightArm = rig.partVisibility.rightArm ? buildSingleArmCache(rig.anchors.rightArm) : undefined;

  if (!leftArm && !rightArm) return undefined;

  return {
    size,
    bindingMode: rig.bindingMode === 'hierarchical-child-of' ? 'hierarchical-child-of' : rig.bindingMode === 'rig-v2' ? 'rig-v2' : rig.bindingMode === 'layered-rigid' ? 'layered-rigid' : 'unified-mesh',
    torsoHeadMaskCanvas,
    leftArm,
    rightArm,
  };
}

/**
 * Erases/inpaints the static rest-pose arm footprint BEFORE any moving arms or head warp are drawn,
 * preventing background inpaint patches from painting white stripes over the torso or other layers.
 */
