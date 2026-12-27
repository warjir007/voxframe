// Arm rest-footprint inpainting and skinned arm/hand rendering.
// Split verbatim from mesh.ts (behaviour-preserving modularization).
import { SCALE, clamp, getLbsScratchCanvas, lerp } from './core';
import { matFromPivotRot, matMulRotAround } from './ikMatrix';
import { ArmLbsSegmentCache, BodySegRigCache, Mat2D, SolvedArmPose } from './types';
import { deformDualQuaternion, relaxDeformed, clampToLimits } from './rigV2';
import { clampLayeredAngles, drawLayeredArm } from './layeredArm';
import { drawForearm, forearmDegFromTarget } from './forearmRig';

export function inpaintArmRestFootprint(
  ctx: CanvasRenderingContext2D,
  sideCache: ArmLbsSegmentCache
): void {
  if (sideCache.bgEraseCanvas) {
    ctx.save();
    ctx.globalCompositeOperation = 'destination-out';
    ctx.drawImage(sideCache.bgEraseCanvas, sideCache.roiX, sideCache.roiY);
    ctx.restore();
  }
  ctx.drawImage(sideCache.bgPatchCanvas, sideCache.roiX, sideCache.roiY);
}

/**
 * Renders an articulated 2D arm + hand onto `ctx` using either Polar/Unwrapped Unified Mesh LBS
 * (zero collapse at 180deg + zero triangle seam stripes) or Hierarchical Child-Of Joint Caps.
 */
export function renderSkinnedArmAndHand(
  ctx: CanvasRenderingContext2D,
  cache: BodySegRigCache,
  sideCache: ArmLbsSegmentCache,
  solved: SolvedArmPose,
  showHand: boolean
): void {
  const size = cache.size;
  const sNew = { x: (solved.shoulder.x / SCALE) * size, y: (solved.shoulder.y / SCALE) * size };
  const eNew = { x: (solved.elbow.x / SCALE) * size, y: (solved.elbow.y / SCALE) * size };
  const wNew = { x: (solved.wrist.x / SCALE) * size, y: (solved.wrist.y / SCALE) * size };

  const sOld = sideCache.shoulderPx;
  const eOld = sideCache.elbowPx;
  const wOld = sideCache.wristPx;

  const transformPt = (
    px: number,
    py: number,
    pivotOld: { x: number; y: number },
    pivotNew: { x: number; y: number },
    ang: number
  ) => {
    const dx = px - pivotOld.x;
    const dy = py - pivotOld.y;
    const c = Math.cos(ang);
    const s = Math.sin(ang);
    return {
      x: pivotNew.x + dx * c - dy * s,
      y: pivotNew.y + dx * s + dy * c,
    };
  };

  const scratch = getLbsScratchCanvas(size, size);
  const sCtx = scratch.getContext('2d');
  if (!sCtx) return;
  sCtx.clearRect(0, 0, size, size);

  if (cache.bindingMode === 'layered-rigid') {
    // Rigid transparent layers, FK only. Non-prototype side stays at rest
    // (original cutout) so the body never moves and nothing tears.
    if (sideCache.layered?.v2) {
      // v2: upper arm/shoulder static in base photo; fore+hand rigid about
      // elbow within safe range, wrist still. Angle from solved wrist arc.
      const v2 = sideCache.layered.v2;
      const deg = forearmDegFromTarget(sideCache.handedness, v2.elbow, sideCache.wristPx, wNew, v2.safeRange);
      drawForearm(sCtx, { fore: v2.fore, hand: v2.hand, strip: v2.strip, elbow: v2.elbow,
        origin: { x: sideCache.roiX, y: sideCache.roiY } },
        sideCache.handedness, deg, { showHand, softStrip: v2.softStrip, range: v2.safeRange });
    } else if (sideCache.layered) {
      const angles = clampLayeredAngles(sideCache.handedness, {
        shoulder: solved.upperRotRad,
        elbow: solved.forearmRotRad - solved.upperRotRad,
        wrist: solved.wristRotRad - solved.forearmRotRad,
      }, sideCache.layered.limits);
      drawLayeredArm(sCtx, {
        upper: sideCache.layered.upper, fore: sideCache.layered.fore, hand: sideCache.layered.hand,
        joints: sideCache.layered.joints,
        origin: { x: sideCache.roiX, y: sideCache.roiY },
      }, angles, {
        showHand,
        shoulderTranslate: { x: sNew.x - sOld.x, y: sNew.y - sOld.y },
      });
    } else {
      sCtx.drawImage(sideCache.armCutoutCanvas, sideCache.roiX, sideCache.roiY);
    }
  } else if ((cache.bindingMode === 'unified-mesh' || cache.bindingMode === 'rig-v2') && sideCache.meshGrid) {
    const mg = sideCache.meshGrid;
    const vCount = mg.vertexCount;
    const defCoords = mg.deformedCoords;
    const restCoords = mg.restCoords;
    const wts = mg.weights;
    const afWts = mg.armpitFollowWeights;

    const sOldX = sOld.x;
    const sOldY = sOld.y;
    const eOldX = eOld.x;
    const eOldY = eOld.y;
    const wOldX = wOld.x;
    const wOldY = wOld.y;

    const sNewX = sNew.x;
    const sNewY = sNew.y;
    const eNewX = eNew.x;
    const eNewY = eNew.y;
    const wNewX = wNew.x;
    const wNewY = wNew.y;

    const upperRot = solved.upperRotRad;
    const foreRot = solved.forearmRotRad;
    const handRot = solved.wristRotRad;

    const cu = Math.cos(upperRot);
    const su = Math.sin(upperRot);
    const cf = Math.cos(foreRot);
    const sf = Math.sin(foreRot);
    const ch = Math.cos(handRot);
    const sh = Math.sin(handRot);

    // Point 3: Analytical armpit crease follow along upper-arm elevation (0.001ms per frame, 0 lip-sync hit)
    const restUpperLen = Math.max(12, Math.hypot(eOldX - sOldX, eOldY - sOldY));
    const liveUpperLen = Math.max(12, Math.hypot(eNewX - sNewX, eNewY - sNewY));
    const armLiftUp = clamp((eOldY - sOldY) / restUpperLen - (eNewY - sNewY) / liveUpperLen, -0.45, 1.35);
    const armpitFollowDx = sideCache.outwardDirX * armLiftUp * sideCache.upperArmRadiusPx * 0.14;
    const armpitFollowDy = -armLiftUp * sideCache.upperArmRadiusPx * 0.28;

    if (mg.rigV2) {
      // Dual-quaternion angle blending (no collapse) + ARAP relax + joint
      // limits from pre-scan. Triangles are never dropped below.
      const rel = clampToLimits(
        { shoulder: upperRot, elbow: foreRot - upperRot, wrist: handRot - foreRot },
        mg.limits ?? { shoulder: [-2.9, 2.9], elbow: [-2.6, 2.6], wrist: [-1.6, 1.6] });
      const sA = rel.shoulder, fA = sA + rel.elbow, hA = fA + rel.wrist;
      deformDualQuaternion(restCoords, wts, vCount, [
        { angle: 0, oldPivot: sOld, newPivot: sOld },
        { angle: sA, oldPivot: sOld, newPivot: sNew },
        { angle: fA, oldPivot: eOld, newPivot: eNew },
        { angle: hA, oldPivot: wOld, newPivot: wNew },
      ], defCoords);
      relaxDeformed(restCoords, defCoords, mg.indices, mg.activeTriangles, 3, wts);
    } else {
    // Exact pivot-preserving 2D skinning for upper arm -> forearm -> rigid palm (T0 = wrist)
    for (let i = 0; i < vCount; i++) {
      const rx = restCoords[i * 2];
      const ry = restCoords[i * 2 + 1];

      const wt = wts[i * 4];     // wTorso
      const wu = wts[i * 4 + 1]; // wUpper
      const wf = wts[i * 4 + 2]; // wForearm
      const wh = wts[i * 4 + 3]; // wHand

      if (wt >= 0.999) {
        defCoords[i * 2] = rx;
        defCoords[i * 2 + 1] = ry;
        continue;
      }

      const udx = rx - sOldX;
      const udy = ry - sOldY;
      const fdx = rx - eOldX;
      const fdy = ry - eOldY;
      const hdx = rx - wOldX;
      const hdy = ry - wOldY;

      const fx = eNewX + fdx * cf - fdy * sf;
      const fy = eNewY + fdx * sf + fdy * cf;
      // Palm mesh is strictly driven by wrist bone transform T0
      const hx = wNewX + hdx * ch - hdy * sh;
      const hy = wNewY + hdx * sh + hdy * ch;

      let px: number;
      let py: number;

      if (wt <= 0.001) {
        const ux = sNewX + udx * cu - udy * su;
        const uy = sNewY + udx * su + udy * cu;
        const afw = afWts[i];
        px = wu * ux + wf * fx + wh * hx + armpitFollowDx * afw;
        py = wu * uy + wf * fy + wh * hy + armpitFollowDy * afw;
      } else {
        const limbW = Math.max(1e-4, 1 - wt);
        const uShare = wu / limbW;
        const blendAngle = upperRot * limbW;
        const cb = Math.cos(blendAngle);
        const sb = Math.sin(blendAngle);
        const pivX = sOldX + (sNewX - sOldX) * limbW;
        const pivY = sOldY + (sNewY - sOldY) * limbW;
        const sxRot = pivX + udx * cb - udy * sb;
        const syRot = pivY + udx * sb + udy * cb;

        if (uShare >= 0.999) {
          px = sxRot;
          py = syRot;
        } else {
          const restLimbW = Math.max(1e-4, wf + wh);
          const limbFx = (wf * fx + wh * hx) / restLimbW;
          const limbFy = (wf * fy + wh * hy) / restLimbW;
          const flx = wt * rx + limbW * limbFx;
          const fly = wt * ry + limbW * limbFy;
          px = sxRot * uShare + flx * (1 - uShare);
          py = syRot * uShare + fly * (1 - uShare);
        }
      }

      // Subtle joint-only anti-pinch compensation at elbow/wrist bends (torso seam remains untouched)
      const elbowMix = wu * wf * 4;
      const wristMix = wf * wh * 4;
      const jointMix = elbowMix + wristMix;
      if (jointMix > 0.02 && wt < 0.25) {
        const limbW = Math.max(1e-4, wu + wf + wh);
        const limbCos = (wu * cu + wf * cf + wh * ch) / limbW;
        const limbSin = (wu * su + wf * sf + wh * sh) / limbW;
        const spinorLen = Math.hypot(limbCos, limbSin);
        if (spinorLen < 0.995) {
          const pivotX = (elbowMix * eNewX + wristMix * wNewX) / jointMix;
          const pivotY = (elbowMix * eNewY + wristMix * wNewY) / jointMix;
          const scaleComp = lerp(
            1.0,
            clamp(1.0 / Math.max(0.56, spinorLen), 1.0, 1.36),
            (1 - wt * 4) * clamp(jointMix, 0, 1)
          );
          px = pivotX + (px - pivotX) * scaleComp;
          py = pivotY + (py - pivotY) * scaleComp;
        }
      }

      defCoords[i * 2] = px;
      defCoords[i * 2 + 1] = py;
    }

    }
    const armBaseCanvas =
      sideCache.handSubMesh && sideCache.armPalmCutoutCanvas
        ? sideCache.armPalmCutoutCanvas
        : sideCache.armCutoutCanvas;

    sCtx.save();
    const uvs = mg.uvs;
    const indices = mg.indices;
    const activeTris = mg.activeTriangles;

    for (const triIdx of activeTris) {
      const i0 = indices[triIdx * 3];
      const i1 = indices[triIdx * 3 + 1];
      const i2 = indices[triIdx * 3 + 2];

      const x0 = defCoords[i0 * 2];
      const y0 = defCoords[i0 * 2 + 1];
      const x1 = defCoords[i1 * 2];
      const y1 = defCoords[i1 * 2 + 1];
      const x2 = defCoords[i2 * 2];
      const y2 = defCoords[i2 * 2 + 1];

      // Never drop triangles (that left holes); deformation relax + joint
      // limits keep flips near zero, and a flipped tri still paints texture.

      const u0 = uvs[i0 * 2];
      const v0 = uvs[i0 * 2 + 1];
      const u1 = uvs[i1 * 2];
      const v1 = uvs[i1 * 2 + 1];
      const u2 = uvs[i2 * 2];
      const v2 = uvs[i2 * 2 + 1];

      // Expand only fully opaque interior triangles by 0.9px to hide HTML5
      // anti-alias seams. Expanding feathered boundary triangles double-composites
      // alpha and creates visible dark mesh lines along the arm contour.
      let tx0 = x0, ty0 = y0, tx1 = x1, ty1 = y1, tx2 = x2, ty2 = y2;
      if (mg.triExpand?.[triIdx]) {
        const cx = (x0 + x1 + x2) / 3;
        const cy = (y0 + y1 + y2) / 3;
        const expandX = (px: number, py: number) => {
          const dx = px - cx;
          const dy = py - cy;
          const len = Math.hypot(dx, dy) || 1;
          return px + (dx / len) * 0.9;
        };
        const expandY = (px: number, py: number) => {
          const dx = px - cx;
          const dy = py - cy;
          const len = Math.hypot(dx, dy) || 1;
          return py + (dy / len) * 0.9;
        };
        tx0 = expandX(x0, y0); ty0 = expandY(x0, y0);
        tx1 = expandX(x1, y1); ty1 = expandY(x1, y1);
        tx2 = expandX(x2, y2); ty2 = expandY(x2, y2);
      }

      sCtx.save();
      sCtx.beginPath();
      sCtx.moveTo(tx0, ty0);
      sCtx.lineTo(tx1, ty1);
      sCtx.lineTo(tx2, ty2);
      sCtx.closePath();
      sCtx.clip();

      const det = (u1 - u0) * (v2 - v0) - (u2 - u0) * (v1 - v0);
      if (Math.abs(det) > 0.001) {
        const ma = ((x1 - x0) * (v2 - v0) - (x2 - x0) * (v1 - v0)) / det;
        const mb = ((x2 - x0) * (u1 - u0) - (x1 - x0) * (u2 - u0)) / det;
        const mc = ((y1 - y0) * (v2 - v0) - (y2 - y0) * (v1 - v0)) / det;
        const md = ((y2 - y0) * (u1 - u0) - (y1 - y0) * (u2 - u0)) / det;
        const me = x0 - ma * u0 - mb * v0;
        const mf = y0 - mc * u0 - md * v0;

        sCtx.transform(ma, mc, mb, md, me, mf);
        sCtx.drawImage(armBaseCanvas, 0, 0);
      }
      sCtx.restore();
    }
    sCtx.restore();
  } else {
    const armBaseCanvas =
      sideCache.handSubMesh && sideCache.armPalmCutoutCanvas
        ? sideCache.armPalmCutoutCanvas
        : sideCache.armCutoutCanvas;

    // Hierarchical Child-Of Joint-Cap Composite Mode
    const drawBoneSegment = (
      pivotOld: { x: number; y: number },
      pivotNew: { x: number; y: number },
      angle: number,
      clipBuild: (c: CanvasRenderingContext2D) => void
    ) => {
      sCtx.save();
      clipBuild(sCtx);
      sCtx.translate(pivotNew.x, pivotNew.y);
      sCtx.rotate(angle);
      sCtx.drawImage(
        armBaseCanvas,
        sideCache.roiX - pivotOld.x,
        sideCache.roiY - pivotOld.y
      );
      sCtx.restore();
    };

    const upperSpan = Math.max(24, Math.hypot(eNew.x - sNew.x, eNew.y - sNew.y));
    const foreSpan = Math.max(20, Math.hypot(wNew.x - eNew.x, wNew.y - eNew.y));
    const upperClipR = Math.max(upperSpan * 0.82, sideCache.upperArmRadiusPx * 2.2, 64);
    const foreClipR = Math.max(foreSpan * 0.85, sideCache.upperArmRadiusPx * 2.1, 60);
    const handClipR = Math.max(sideCache.handClipRadiusPx ?? 72, foreSpan * 0.9, 72);

    drawBoneSegment(sOld, sNew, solved.upperRotRad, (c) => {
      c.beginPath();
      c.ellipse(
        (sNew.x + eNew.x) * 0.5,
        (sNew.y + eNew.y) * 0.5,
        upperClipR,
        upperClipR,
        0,
        0,
        Math.PI * 2
      );
      c.clip();
    });

    drawBoneSegment(eOld, eNew, solved.forearmRotRad, (c) => {
      c.beginPath();
      c.ellipse(
        (eNew.x + wNew.x) * 0.5,
        (eNew.y + wNew.y) * 0.5,
        foreClipR,
        foreClipR,
        0,
        0,
        Math.PI * 2
      );
      c.clip();
    });

    if (showHand) {
      const palmNew = transformPt(sideCache.palmPx.x, sideCache.palmPx.y, wOld, wNew, solved.wristRotRad);
      drawBoneSegment(wOld, wNew, solved.wristRotRad, (c) => {
        c.beginPath();
        c.arc(palmNew.x, palmNew.y, handClipR, 0, Math.PI * 2);
        c.clip();
      });
    }
  }

  // Independent high-density 5-finger sub-meshes driven by hierarchical parent-child transforms
  // T0 (Wrist) -> T1 = T0*R(MCP, θ1) -> T2 = T1*R(PIP, θ2) -> T3 = T2*R(DIP, θ3), v' = Σ w_k * T_k * v
  if (showHand && sideCache.handSubMesh && cache.bindingMode !== 'layered-rigid') {
    const hsm = sideCache.handSubMesh;
    const t0 = matFromPivotRot(wOld.x, wOld.y, wNew.x, wNew.y, solved.wristRotRad);
    const anglesMap = solved.fingerJointAngles;
    const angleList = [
      anglesMap.thumb,
      anglesMap.index,
      anglesMap.middle,
      anglesMap.ring,
      anglesMap.pinky,
    ];
    const DEG2RAD = Math.PI / 180;

    sCtx.save();
    for (const strip of hsm.fingerStrips) {
      const ang = angleList[strip.fingerIndex];
      const dirSign = strip.isThumb ? -hsm.thumbSideSign : hsm.thumbSideSign;
      const base = 1 + strip.fingerIndex * 4;
      const mcp = hsm.restJointsPx[base];
      const pip = hsm.restJointsPx[base + 1];
      const dip = hsm.restJointsPx[base + 2];

      const t1 = matMulRotAround(t0, mcp.x, mcp.y, dirSign * ang.mcp * DEG2RAD);
      const t2 = matMulRotAround(t1, pip.x, pip.y, dirSign * ang.pip * DEG2RAD);
      const t3 = matMulRotAround(t2, dip.x, dip.y, dirSign * ang.dip * DEG2RAD);
      const mats: [Mat2D, Mat2D, Mat2D, Mat2D] = [t0, t1, t2, t3];

      const vCnt = strip.vertexCount;
      const rCoords = strip.restCoords;
      const dCoords = strip.deformedCoords;
      const bIdx = strip.boneIndices;
      const bWts = strip.boneWeights;

      for (let vi = 0; vi < vCnt; vi++) {
        const vx = rCoords[vi * 2];
        const vy = rCoords[vi * 2 + 1];
        const m0 = mats[bIdx[vi * 3]];
        const m1 = mats[bIdx[vi * 3 + 1]];
        const m2 = mats[bIdx[vi * 3 + 2]];
        const w0 = bWts[vi * 3];
        const w1 = bWts[vi * 3 + 1];
        const w2 = bWts[vi * 3 + 2];

        dCoords[vi * 2] =
          w0 * (m0[0] * vx + m0[2] * vy + m0[4]) +
          w1 * (m1[0] * vx + m1[2] * vy + m1[4]) +
          w2 * (m2[0] * vx + m2[2] * vy + m2[4]);
        dCoords[vi * 2 + 1] =
          w0 * (m0[1] * vx + m0[3] * vy + m0[5]) +
          w1 * (m1[1] * vx + m1[3] * vy + m1[5]) +
          w2 * (m2[1] * vx + m2[3] * vy + m2[5]);
      }

      const fUvs = strip.uvs;
      const fInd = strip.indices;
      const fActive = strip.activeTriangles;
      const fCanvas = strip.fingerCutoutCanvas;

      for (const triIdx of fActive) {
        const i0 = fInd[triIdx * 3];
        const i1 = fInd[triIdx * 3 + 1];
        const i2 = fInd[triIdx * 3 + 2];

        const x0 = dCoords[i0 * 2];
        const y0 = dCoords[i0 * 2 + 1];
        const x1 = dCoords[i1 * 2];
        const y1 = dCoords[i1 * 2 + 1];
        const x2 = dCoords[i2 * 2];
        const y2 = dCoords[i2 * 2 + 1];

        const rx0 = rCoords[i0 * 2];
        const ry0 = rCoords[i0 * 2 + 1];
        const rx1 = rCoords[i1 * 2];
        const ry1 = rCoords[i1 * 2 + 1];
        const rx2 = rCoords[i2 * 2];
        const ry2 = rCoords[i2 * 2 + 1];

        const detRest = (rx1 - rx0) * (ry2 - ry0) - (rx2 - rx0) * (ry1 - ry0);
        const detDef = (x1 - x0) * (y2 - y0) - (x2 - x0) * (y1 - y0);
        void detDef; void detRest; // never drop finger triangles either

        const u0 = fUvs[i0 * 2];
        const v0 = fUvs[i0 * 2 + 1];
        const u1 = fUvs[i1 * 2];
        const v1 = fUvs[i1 * 2 + 1];
        const u2 = fUvs[i2 * 2];
        const v2 = fUvs[i2 * 2 + 1];

        const cx = (x0 + x1 + x2) / 3;
        const cy = (y0 + y1 + y2) / 3;
        const ex0 = x0 + ((x0 - cx) / (Math.hypot(x0 - cx, y0 - cy) || 1)) * 0.7;
        const ey0 = y0 + ((y0 - cy) / (Math.hypot(x0 - cx, y0 - cy) || 1)) * 0.7;
        const ex1 = x1 + ((x1 - cx) / (Math.hypot(x1 - cx, y1 - cy) || 1)) * 0.7;
        const ey1 = y1 + ((y1 - cy) / (Math.hypot(x1 - cx, y1 - cy) || 1)) * 0.7;
        const ex2 = x2 + ((x2 - cx) / (Math.hypot(x2 - cx, y2 - cy) || 1)) * 0.7;
        const ey2 = y2 + ((y2 - cy) / (Math.hypot(x2 - cx, y2 - cy) || 1)) * 0.7;

        const det = (u1 - u0) * (v2 - v0) - (u2 - u0) * (v1 - v0);
        if (Math.abs(det) <= 0.001) continue;

        const ma = ((x1 - x0) * (v2 - v0) - (x2 - x0) * (v1 - v0)) / det;
        const mb = ((x2 - x0) * (u1 - u0) - (x1 - x0) * (u2 - u0)) / det;
        const mc = ((y1 - y0) * (v2 - v0) - (y2 - y0) * (v1 - v0)) / det;
        const md = ((y2 - y0) * (u1 - u0) - (y1 - y0) * (u2 - u0)) / det;
        const me = x0 - ma * u0 - mb * v0;
        const mf = y0 - mc * u0 - md * v0;

        sCtx.save();
        sCtx.beginPath();
        sCtx.moveTo(ex0, ey0);
        sCtx.lineTo(ex1, ey1);
        sCtx.lineTo(ex2, ey2);
        sCtx.closePath();
        sCtx.clip();
        sCtx.transform(ma, mc, mb, md, me, mf);
        sCtx.drawImage(fCanvas, 0, 0);
        sCtx.restore();
      }
    }
    sCtx.restore();
  }

  // Enforce 2D z-order depth clipping ONLY if arm is explicitly placed behind torso
  if (solved.zLayer === 'behind-torso') {
    sCtx.save();
    sCtx.globalCompositeOperation = 'destination-out';
    sCtx.drawImage(cache.torsoHeadMaskCanvas, 0, 0);
    sCtx.restore();
  }

  ctx.drawImage(scratch, 0, 0);
}

/**
 * Draws the live 2D LBS triangle skinning mesh (upper arm, forearm, palm & finger strips)
 * using zero per-frame heap allocations for real-time anchor-editing inspection.
 */
