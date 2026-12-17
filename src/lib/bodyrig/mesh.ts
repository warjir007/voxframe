// Split from bodyRigEngine.ts (behaviour-preserving modularization): mesh responsibility.
import { SCALE, clamp, getLbsScratchCanvas, lerp, pointToPolySignedDist, prevProtectEmaMap, rgbDistPx, smoothstep } from './core';
import { detectThumbSideSign, getEnabledFingerIndices } from './fingers';
import { ArmLbsSegmentCache, ArmMeshGrid, BodySegRigCache, FingerStripMesh, HandSubMesh, Mat2D, SolvedArmPose } from './types';
import { deriveDefaultUpperArmEdgePoint, derivePoseHandKeypoints21, matFromPivotRot, matMulRotAround } from './ik';
import { ArmSkeletonState, BodyRigState, FaceLandmarks, Point2D } from '../../types';
import { resolveFullLandmarks } from '../anchorStorage';

export function pointToSegDist(
  px: number,
  py: number,
  ax: number,
  ay: number,
  bx: number,
  by: number
): { d: number; t: number } {
  const vx = bx - ax;
  const vy = by - ay;
  const lenSq = vx * vx + vy * vy;
  if (lenSq < 1e-4) return { d: Math.hypot(px - ax, py - ay), t: 0 };
  const t = clamp(((px - ax) * vx + (py - ay) * vy) / lenSq, 0, 1);
  const cx = ax + vx * t;
  const cy = ay + vy * t;
  return { d: Math.hypot(px - cx, py - cy), t };
}

/**
 * Builds a dense continuous 2D skinning mesh grid (26x34 vertices) over the arm ROI with C2-smooth
 * soft joint-distance weights (torso-armpit blend zone -> upperArm -> forearm -> hand).
 */
export function buildArmMeshGrid(
  roiW: number,
  roiH: number,
  minX: number,
  minY: number,
  sPx: { x: number; y: number },
  ePx: { x: number; y: number },
  wPx: { x: number; y: number },
  tipPx: { x: number; y: number },
  rUpper: number,
  rFore: number,
  rHand: number,
  blendW: number,
  alphaMask: Uint8ClampedArray,
  customWeights?: BodyRigState['customSkinningWeights'],
  chestX?: number,
  armpitPx?: { x: number; y: number },
  torsoPolyPx?: Array<{ x: number; y: number }>,
  foreInsideTorso = false,
  handInsideTorso = false,
  rowMergedWithBody?: Uint8Array,
  rowBodyWallLx?: Float32Array,
  upperArmEdgePx?: { x: number; y: number },
  topGuardNx = 0,
  topGuardNy = -1,
  topGuardReachPx = 42,
  topGuardFeatherPx = 8
): ArmMeshGrid {
  const cols = 30;
  const rows = 40;
  const vertexCount = cols * rows;
  const uvs = new Float32Array(vertexCount * 2);
  const restCoords = new Float32Array(vertexCount * 2);
  const weights = new Float32Array(vertexCount * 4);
  const armpitFollowWeights = new Float32Array(vertexCount);
  const deformedCoords = new Float32Array(vertexCount * 2);

  const shoulderAnchorFalloff = clamp(customWeights?.shoulderAnchorFalloff ?? 0.24, 0.08, 0.65);
  const elbowFalloff = clamp(customWeights?.elbowFalloff ?? blendW, 0.10, 0.72);
  const wristFalloff = clamp(customWeights?.wristFalloff ?? blendW * 1.15, 0.10, 0.72);
  const torsoRootBlend = clamp(customWeights?.torsoRootBlend ?? 0.68, 0.0, 1.0);
  const inwardSign = chestX !== undefined ? (sPx.x <= chestX ? 1 : -1) : 0;

  const effRUp = Math.max(18, rUpper * 1.32);
  const effRFore = Math.max(16, rFore * 1.32);
  const effRHnd = Math.max(18, rHand * 1.50);

  void armpitPx;
  const axialShoulderReach = Math.max(0.28, shoulderAnchorFalloff * 1.45);
  const cellStep = Math.max(roiW / Math.max(1, cols - 1), roiH / Math.max(1, rows - 1));
  const meshTorsoFeather = Math.max(rUpper * 0.55, cellStep * 1.85, 16.0);

  for (let r = 0; r < rows; r++) {
    const ty = r / (rows - 1);
    const gy = minY + ty * roiH;
    const lyClamped = Math.min(roiH - 1, Math.max(0, Math.round(ty * (roiH - 1))));
    const v = ty * roiH;
    for (let c = 0; c < cols; c++) {
      const tx = c / (cols - 1);
      const gx = minX + tx * roiW;
      const lxClamped = Math.min(roiW - 1, Math.max(0, Math.round(tx * (roiW - 1))));
      const u = tx * roiW;
      const vIdx = r * cols + c;

      uvs[vIdx * 2] = u;
      uvs[vIdx * 2 + 1] = v;
      restCoords[vIdx * 2] = gx;
      restCoords[vIdx * 2 + 1] = gy;

      const dUp = pointToSegDist(gx, gy, sPx.x, sPx.y, ePx.x, ePx.y);
      const dFore = pointToSegDist(gx, gy, ePx.x, ePx.y, wPx.x, wPx.y);
      const dHnd = pointToSegDist(gx, gy, wPx.x, wPx.y, tipPx.x, tipPx.y);

      // Smooth Gaussian radial falloff + continuous 0.5 crossover at elbow and wrist (zero singularities)
      const radUp = Math.exp(-Math.pow(dUp.d / effRUp, 2) * 1.2);
      const radFore = Math.exp(-Math.pow(dFore.d / effRFore, 2) * 1.2);
      const radHnd = Math.exp(-Math.pow(dHnd.d / effRHnd, 2) * 1.08);

      const axialUp = 1 - 0.5 * smoothstep(1 - elbowFalloff, 1, dUp.t);
      const axialFore =
        (0.5 + 0.5 * smoothstep(0, elbowFalloff, dFore.t)) *
        (0.5 + 0.5 * (1 - smoothstep(1 - wristFalloff, 1, dFore.t)));
      const axialHnd = 0.5 + 0.5 * smoothstep(0, wristFalloff, dHnd.t);

      const uScore = radUp * axialUp + 1e-6;
      const fScore = radFore * axialFore + 1e-6;
      const hScore = radHnd * axialHnd + 1e-6;
      const limbSum = uScore + fScore + hScore;

      // Full-torso & chest interior lock: vertices inside collar->armpit->waist->chest stay 100% anchored
      // (unless a forearm/hand bone is intentionally positioned in front of the torso).
      let vTorsoPoly = 0;
      if (torsoPolyPx && torsoPolyPx.length >= 3) {
        const sdTorso = pointToPolySignedDist(gx, gy, torsoPolyPx);
        vTorsoPoly = 1 - smoothstep(-2.0, meshTorsoFeather, sdTorso);
        if (
          rowMergedWithBody &&
          rowBodyWallLx &&
          inwardSign !== 0 &&
          rowMergedWithBody[lyClamped] === 0 &&
          (lxClamped - rowBodyWallLx[lyClamped]) * inwardSign < -1.5
        ) {
          vTorsoPoly = 0;
        }
        if (foreInsideTorso || handInsideTorso) {
          const foreHandShare = (fScore + hScore) / limbSum;
          vTorsoPoly *= 1 - smoothstep(0.42, 0.78, foreHandShare);
        }
      }
      if (upperArmEdgePx && dFore.d > rFore * 0.85 && dHnd.d > rHand * 0.85) {
        const signedAboveTop = (gx - upperArmEdgePx.x) * topGuardNx + (gy - upperArmEdgePx.y) * topGuardNy;
        const dShoulderCap = Math.hypot(gx - sPx.x, gy - sPx.y);
        const topSideRamp = smoothstep(-topGuardFeatherPx * 0.45, topGuardFeatherPx * 0.75, signedAboveTop);
        const topRootGate =
          (1 - smoothstep(0.14, 0.42, dUp.t)) *
          (1 - smoothstep(topGuardReachPx * 0.62, topGuardReachPx, dShoulderCap));
        vTorsoPoly = Math.max(vTorsoPoly, topSideRamp * topRootGate);
      }

      // Smooth axial shoulder-socket root blend along upper arm (rotation-invariant for T-pose & A-pose)
      const inwardFromShoulder = (gx - sPx.x) * inwardSign;
      const upperDomainBlend = 1 - smoothstep(0.05, 0.38, dFore.t);
      const axialDecay = (1 - smoothstep(0.02, axialShoulderReach, dUp.t)) * upperDomainBlend;
      const outerShoulderCapReach =
        inwardFromShoulder >= 0
          ? 1.0
          : 1 - smoothstep(rUpper * 0.95, rUpper * 2.25, dUp.d);
      const axialRootBlend = axialDecay * outerShoulderCapReach * torsoRootBlend;
      const torsoWeightRaw = clamp(Math.max(vTorsoPoly, axialRootBlend), 0, 1.0);

      armpitFollowWeights[vIdx] = 0;

      const limbScale = 1 - torsoWeightRaw;
      weights[vIdx * 4] = torsoWeightRaw;                     // wTorso
      weights[vIdx * 4 + 1] = (uScore / limbSum) * limbScale; // wUpper
      weights[vIdx * 4 + 2] = (fScore / limbSum) * limbScale; // wForearm
      weights[vIdx * 4 + 3] = (hScore / limbSum) * limbScale; // wHand
    }
  }

  const quadCount = (cols - 1) * (rows - 1);
  const totalTriangles = quadCount * 2;
  const indices = new Uint16Array(totalTriangles * 3);
  const activeTriangles: number[] = [];

  const sampleAlpha = (u: number, v: number) => {
    const iu = Math.min(roiW - 1, Math.max(0, Math.round(u)));
    const iv = Math.min(roiH - 1, Math.max(0, Math.round(v)));
    return alphaMask[iv * roiW + iu] > 6;
  };

  let triIdx = 0;
  for (let r = 0; r < rows - 1; r++) {
    for (let c = 0; c < cols - 1; c++) {
      const i0 = r * cols + c;
      const i1 = r * cols + (c + 1);
      const i2 = (r + 1) * cols + c;
      const i3 = (r + 1) * cols + (c + 1);

      // Check corners + edge midpoints + centroid so thin fingers, sleeves, and armpit folds are never dropped
      const isTriVisible = (a: number, b: number, d: number) => {
        const ua = uvs[a * 2], va = uvs[a * 2 + 1];
        const ub = uvs[b * 2], vb = uvs[b * 2 + 1];
        const ud = uvs[d * 2], vd = uvs[d * 2 + 1];
        return (
          sampleAlpha(ua, va) ||
          sampleAlpha(ub, vb) ||
          sampleAlpha(ud, vd) ||
          sampleAlpha((ua + ub) * 0.5, (va + vb) * 0.5) ||
          sampleAlpha((ub + ud) * 0.5, (vb + vd) * 0.5) ||
          sampleAlpha((ud + ua) * 0.5, (vd + va) * 0.5) ||
          sampleAlpha((ua + ub + ud) / 3, (va + vb + vd) / 3)
        );
      };

      indices[triIdx * 3] = i0;
      indices[triIdx * 3 + 1] = i1;
      indices[triIdx * 3 + 2] = i2;
      if (isTriVisible(i0, i1, i2)) {
        activeTriangles.push(triIdx);
      }
      triIdx++;

      indices[triIdx * 3] = i1;
      indices[triIdx * 3 + 1] = i3;
      indices[triIdx * 3 + 2] = i2;
      if (isTriVisible(i1, i3, i2)) {
        activeTriangles.push(triIdx);
      }
      triIdx++;
    }
  }

  return {
    cols,
    rows,
    roiX: minX,
    roiY: minY,
    roiW,
    roiH,
    vertexCount,
    uvs,
    restCoords,
    weights,
    armpitFollowWeights,
    indices,
    activeTriangles,
    deformedCoords,
  };
}

export function buildHandSubMeshAndPalmCutout(
  armImg: ImageData,
  roiX: number,
  roiY: number,
  roiW: number,
  roiH: number,
  restJointsPx: Array<{ x: number; y: number }>,
  rHand: number,
  rFinger: number,
  thumbSideSign: 1 | -1,
  enabledFingerIndices: Array<0 | 1 | 2 | 3 | 4> = [0, 1, 2, 3, 4]
): { armPalmCutoutCanvas: HTMLCanvasElement; handSubMesh: HandSubMesh } {
  const palmCutoutCanvas = document.createElement('canvas');
  palmCutoutCanvas.width = roiW;
  palmCutoutCanvas.height = roiH;
  const pCtx = palmCutoutCanvas.getContext('2d');
  const palmData = new Uint8ClampedArray(armImg.data);

  if (enabledFingerIndices.length === 0) {
    if (pCtx) {
      pCtx.putImageData(new ImageData(palmData, roiW, roiH), 0, 0);
    }
    return {
      armPalmCutoutCanvas: palmCutoutCanvas,
      handSubMesh: {
        thumbSideSign,
        restJointsPx,
        fingerStrips: [],
      },
    };
  }

  const wPt = restJointsPx[0];
  type Seg = { ax: number; ay: number; bx: number; by: number; lenSq: number; sStart: number; sEnd: number };
  const fingerSegsByIdx: Array<Seg[] | null> = [null, null, null, null, null];

  for (const f of enabledFingerIndices) {
    const base = 1 + f * 4;
    const mcp = restJointsPx[base];
    const pip = restJointsPx[base + 1];
    const dip = restJointsPx[base + 2];
    const tip = restJointsPx[base + 3];
    const d1x = pip.x - mcp.x;
    const d1y = pip.y - mcp.y;
    const d1L = Math.hypot(d1x, d1y) || 1;
    const rootExt = clamp(Math.hypot(mcp.x - wPt.x, mcp.y - wPt.y) * 0.44, rFinger * 1.35, rHand * 0.72);
    const rootPt = {
      x: mcp.x - (d1x / d1L) * rootExt,
      y: mcp.y - (d1y / d1L) * rootExt,
    };
    const d3x = tip.x - dip.x;
    const d3y = tip.y - dip.y;
    const d3L = Math.hypot(d3x, d3y) || 1;
    const padPt = {
      x: tip.x + (d3x / d3L) * (rFinger * 0.85),
      y: tip.y + (d3y / d3L) * (rFinger * 0.85),
    };

    const mkSeg = (a: { x: number; y: number }, b: { x: number; y: number }, sStart: number, sEnd: number): Seg => ({
      ax: a.x,
      ay: a.y,
      bx: b.x,
      by: b.y,
      lenSq: Math.max(1, (b.x - a.x) ** 2 + (b.y - a.y) ** 2),
      sStart,
      sEnd,
    });
    fingerSegsByIdx[f] = [
      mkSeg(rootPt, mcp, -0.65, 0.0),
      mkSeg(mcp, pip, 0.0, 1.0),
      mkSeg(pip, dip, 1.0, 2.0),
      mkSeg(dip, padPt, 2.0, 3.22),
    ];
  }

  // Bounding box around enabled finger joints for fast O(1) skip on arm/forearm pixels
  let fMinX = Infinity, fMaxX = -Infinity, fMinY = Infinity, fMaxY = -Infinity;
  for (const f of enabledFingerIndices) {
    const base = 1 + f * 4;
    for (let k = 0; k < 4; k++) {
      const p = restJointsPx[base + k];
      if (p.x < fMinX) fMinX = p.x;
      if (p.x > fMaxX) fMaxX = p.x;
      if (p.y < fMinY) fMinY = p.y;
      if (p.y > fMaxY) fMaxY = p.y;
    }
  }
  const margin = rFinger * 2.4 + 8;
  const bx0 = Math.max(0, Math.floor(fMinX - margin - roiX));
  const bx1 = Math.min(roiW - 1, Math.ceil(fMaxX + margin - roiX));
  const by0 = Math.max(0, Math.floor(fMinY - margin - roiY));
  const by1 = Math.min(roiH - 1, Math.ceil(fMaxY + margin - roiY));

  const closestOnSegs = (gx: number, gy: number, segs: Seg[], startIdx: number) => {
    let bestD = Infinity;
    let bestS = 0;
    for (let k = startIdx; k < segs.length; k++) {
      const s = segs[k];
      const t = clamp(((gx - s.ax) * (s.bx - s.ax) + (gy - s.ay) * (s.by - s.ay)) / s.lenSq, 0, 1);
      const px = s.ax + t * (s.bx - s.ax);
      const py = s.ay + t * (s.by - s.ay);
      const d = Math.hypot(gx - px, gy - py);
      if (d < bestD) {
        bestD = d;
        bestS = s.sStart + t * (s.sEnd - s.sStart);
      }
    }
    return { d: bestD, s: bestS };
  };

  // Erase protruding finger blades from armPalmCutoutCanvas while preserving rigid palm up to MCP
  const fingerKillR = Math.max(6, rFinger * 1.48);
  for (let ly = by0; ly <= by1; ly++) {
    const gy = roiY + ly;
    for (let lx = bx0; lx <= bx1; lx++) {
      const idx = (ly * roiW + lx) * 4;
      const a = palmData[idx + 3];
      if (a === 0) continue;
      const gx = roiX + lx;

      let minD = Infinity;
      let minS = 0;
      let nearF = 0;
      for (const f of enabledFingerIndices) {
        const segs = fingerSegsByIdx[f];
        if (!segs) continue;
        const res = closestOnSegs(gx, gy, segs, 1);
        if (res.d < minD) {
          minD = res.d;
          minS = res.s;
          nearF = f;
        }
      }
      if (minD <= fingerKillR) {
        const sStart = nearF === 0 ? 0.36 : 0.08;
        const sEnd = nearF === 0 ? 0.72 : 0.36;
        if (minS > sStart) {
          const erase = smoothstep(sStart, sEnd, minS) * (1 - smoothstep(fingerKillR * 0.72, fingerKillR, minD));
          palmData[idx + 3] = Math.round(a * (1 - erase));
        }
      }
    }
  }
  if (pCtx) {
    pCtx.putImageData(new ImageData(palmData, roiW, roiH), 0, 0);
  }

  // Build isolated high-density finger strip sub-meshes for enabled digits only
  const fingerStrips: FingerStripMesh[] = [];
  const cols = 7;
  const rows = 20;
  const vertexCount = cols * rows;

  for (const f of enabledFingerIndices) {
    const segs = fingerSegsByIdx[f];
    if (!segs) continue;
    const pRoot = { x: segs[0].ax, y: segs[0].ay };
    const pMcp = { x: segs[1].ax, y: segs[1].ay };
    const pPip = { x: segs[2].ax, y: segs[2].ay };
    const pDip = { x: segs[3].ax, y: segs[3].ay };
    const pPad = { x: segs[3].bx, y: segs[3].by };

    const halfWBase = Math.max(7, rFinger * (f === 0 ? 1.58 : 1.42));
    let sMinX = Infinity, sMaxX = -Infinity, sMinY = Infinity, sMaxY = -Infinity;
    for (const pt of [pRoot, pMcp, pPip, pDip, pPad]) {
      if (pt.x < sMinX) sMinX = pt.x;
      if (pt.x > sMaxX) sMaxX = pt.x;
      if (pt.y < sMinY) sMinY = pt.y;
      if (pt.y > sMaxY) sMaxY = pt.y;
    }
    const padPx = Math.ceil(halfWBase * 1.4 + 4);
    const fx0 = Math.max(roiX, Math.floor(sMinX - padPx));
    const fy0 = Math.max(roiY, Math.floor(sMinY - padPx));
    const fx1 = Math.min(roiX + roiW, Math.ceil(sMaxX + padPx));
    const fy1 = Math.min(roiY + roiH, Math.ceil(sMaxY + padPx));
    const fw = Math.max(2, fx1 - fx0);
    const fh = Math.max(2, fy1 - fy0);

    const fingerCanvas = document.createElement('canvas');
    fingerCanvas.width = fw;
    fingerCanvas.height = fh;
    const fCtx = fingerCanvas.getContext('2d');
    const fImgData = new Uint8ClampedArray(fw * fh * 4);
    const fAlpha = new Uint8ClampedArray(fw * fh);

    for (let ly = 0; ly < fh; ly++) {
      const srcY = fy0 - roiY + ly;
      const gy = fy0 + ly;
      for (let lx = 0; lx < fw; lx++) {
        const srcX = fx0 - roiX + lx;
        const srcIdx = (srcY * roiW + srcX) * 4;
        const srcA = armImg.data[srcIdx + 3];
        if (srcA === 0) continue;

        const gx = fx0 + lx;
        const thisRes = closestOnSegs(gx, gy, segs, 0);
        if (thisRes.d > halfWBase * 1.25) continue;

        let minOtherD = Infinity;
        for (const g of enabledFingerIndices) {
          if (g === f) continue;
          const oSegs = fingerSegsByIdx[g];
          if (!oSegs) continue;
          const oRes = closestOnSegs(gx, gy, oSegs, 1);
          if (oRes.d < minOtherD) minOtherD = oRes.d;
        }

        // Smooth palm-root fade so root blends invisibly into rigid palm without a hard seam
        const rootFade = thisRes.s < -0.1 ? smoothstep(-0.65, -0.1, thisRes.s) : 1.0;
        // Lateral Voronoi isolation past MCP so neighboring fingers never pull each other
        const voronoiMask =
          thisRes.s >= (f === 0 ? 0.35 : 0.08)
            ? 1 - smoothstep(-1.0, 2.5, thisRes.d - minOtherD)
            : 1.0;
        const lateralMask = 1 - smoothstep(halfWBase * 0.85, halfWBase * 1.25, thisRes.d);
        const effA = Math.round(srcA * rootFade * voronoiMask * lateralMask);

        const outIdx = (ly * fw + lx) * 4;
        fImgData[outIdx] = armImg.data[srcIdx];
        fImgData[outIdx + 1] = armImg.data[srcIdx + 1];
        fImgData[outIdx + 2] = armImg.data[srcIdx + 2];
        fImgData[outIdx + 3] = effA;
        fAlpha[ly * fw + lx] = effA;
      }
    }
    if (fCtx) {
      fCtx.putImageData(new ImageData(fImgData, fw, fh), 0, 0);
    }

    // Build smoothed spine sampler along s in [-0.65, 3.22]
    const spineSegDirs = segs.map((sg) => {
      const dx = sg.bx - sg.ax;
      const dy = sg.by - sg.ay;
      const L = Math.hypot(dx, dy) || 1;
      return { ux: dx / L, uy: dy / L };
    });

    const sampleSpine = (sVal: number) => {
      let segIdx = 0;
      if (sVal < 0) segIdx = 0;
      else if (sVal < 1) segIdx = 1;
      else if (sVal < 2) segIdx = 2;
      else segIdx = 3;
      const sg = segs[segIdx];
      const t = clamp((sVal - sg.sStart) / Math.max(0.001, sg.sEnd - sg.sStart), 0, 1);
      const cx = sg.ax + t * (sg.bx - sg.ax);
      const cy = sg.ay + t * (sg.by - sg.ay);

      // Smooth tangent across segment boundary to avoid sharp normal kinks
      let tx = spineSegDirs[segIdx].ux;
      let ty = spineSegDirs[segIdx].uy;
      if (t < 0.25 && segIdx > 0) {
        const w = 0.5 + (t / 0.25) * 0.5;
        tx = tx * w + spineSegDirs[segIdx - 1].ux * (1 - w);
        ty = ty * w + spineSegDirs[segIdx - 1].uy * (1 - w);
      } else if (t > 0.75 && segIdx < 3) {
        const w = 0.5 + ((1 - t) / 0.25) * 0.5;
        tx = tx * w + spineSegDirs[segIdx + 1].ux * (1 - w);
        ty = ty * w + spineSegDirs[segIdx + 1].uy * (1 - w);
      }
      const tL = Math.hypot(tx, ty) || 1;
      return { cx, cy, nx: -ty / tL, ny: tx / tL };
    };

    const restCoords = new Float32Array(vertexCount * 2);
    const uvs = new Float32Array(vertexCount * 2);
    const boneIndices = new Uint8Array(vertexCount * 3);
    const boneWeights = new Float32Array(vertexCount * 3);
    const deformedCoords = new Float32Array(vertexCount * 2);

    for (let r = 0; r < rows; r++) {
      const vFrac = r / (rows - 1);
      const sVal = -0.65 + vFrac * (3.22 - -0.65);
      const sp = sampleSpine(sVal);
      const widthScale = sVal < 0 ? 1.12 : sVal > 2.4 ? 1.0 - 0.12 * ((sVal - 2.4) / 0.82) : 1.0;
      const hw = halfWBase * widthScale;

      // Exact 3-bone weights per vertex (0=Wrist, 1=MCP, 2=PIP, 3=DIP) with 0.5/0.5 joint crossover
      let b0 = 0, b1 = 1, b2 = 2;
      let w0 = 1, w1 = 0, w2 = 0;
      if (sVal < 0) {
        const t = smoothstep(-0.65, 0, sVal);
        b0 = 0; b1 = 1; b2 = 2;
        w0 = 1.0 - 0.5 * t;
        w1 = 0.5 * t;
        w2 = 0.0;
      } else if (sVal < 0.5) {
        const t = sVal / 0.5;
        b0 = 0; b1 = 1; b2 = 2;
        w0 = 0.5 * (1 - t);
        w1 = 0.5 + 0.35 * t;
        w2 = 0.15 * t;
      } else if (sVal < 1.0) {
        const t = (sVal - 0.5) / 0.5;
        b0 = 0; b1 = 1; b2 = 2;
        w0 = 0.0;
        w1 = 0.85 - 0.35 * t;
        w2 = 0.15 + 0.35 * t;
      } else if (sVal < 1.5) {
        const t = (sVal - 1.0) / 0.5;
        b0 = 1; b1 = 2; b2 = 3;
        w0 = 0.5 * (1 - t);
        w1 = 0.5 + 0.35 * t;
        w2 = 0.15 * t;
      } else if (sVal < 2.0) {
        const t = (sVal - 1.5) / 0.5;
        b0 = 1; b1 = 2; b2 = 3;
        w0 = 0.0;
        w1 = 0.85 - 0.35 * t;
        w2 = 0.15 + 0.35 * t;
      } else {
        const t = clamp((sVal - 2.0) / 1.0, 0, 1);
        b0 = 1; b1 = 2; b2 = 3;
        w0 = 0.04 * t;
        w1 = 0.50 - 0.28 * t;
        w2 = 0.50 + 0.24 * t;
      }

      for (let c = 0; c < cols; c++) {
        const lat = (c / (cols - 1) - 0.5) * 2.0;
        const vIdx = r * cols + c;
        const rx = sp.cx + sp.nx * lat * hw;
        const ry = sp.cy + sp.ny * lat * hw;

        restCoords[vIdx * 2] = rx;
        restCoords[vIdx * 2 + 1] = ry;
        uvs[vIdx * 2] = rx - fx0;
        uvs[vIdx * 2 + 1] = ry - fy0;

        boneIndices[vIdx * 3] = b0;
        boneIndices[vIdx * 3 + 1] = b1;
        boneIndices[vIdx * 3 + 2] = b2;
        boneWeights[vIdx * 3] = w0;
        boneWeights[vIdx * 3 + 1] = w1;
        boneWeights[vIdx * 3 + 2] = w2;
      }
    }

    const quadCount = (cols - 1) * (rows - 1);
    const indices = new Uint16Array(quadCount * 6);
    const activeTriangles: number[] = [];
    const sampleFingerAlpha = (u: number, v: number) => {
      const iu = clamp(Math.round(u), 0, fw - 1);
      const iv = clamp(Math.round(v), 0, fh - 1);
      return fAlpha[iv * fw + iu] > 4;
    };

    let tIdx = 0;
    for (let r = 0; r < rows - 1; r++) {
      for (let c = 0; c < cols - 1; c++) {
        const i0 = r * cols + c;
        const i1 = i0 + 1;
        const i2 = (r + 1) * cols + c;
        const i3 = i2 + 1;

        const isVis = (a: number, b: number, d: number) => {
          const ua = uvs[a * 2], va = uvs[a * 2 + 1];
          const ub = uvs[b * 2], vb = uvs[b * 2 + 1];
          const ud = uvs[d * 2], vd = uvs[d * 2 + 1];
          return (
            sampleFingerAlpha(ua, va) ||
            sampleFingerAlpha(ub, vb) ||
            sampleFingerAlpha(ud, vd) ||
            sampleFingerAlpha((ua + ub + ud) / 3, (va + vb + vd) / 3)
          );
        };

        indices[tIdx * 3] = i0;
        indices[tIdx * 3 + 1] = i1;
        indices[tIdx * 3 + 2] = i2;
        if (isVis(i0, i1, i2)) activeTriangles.push(tIdx);
        tIdx++;

        indices[tIdx * 3] = i1;
        indices[tIdx * 3 + 1] = i3;
        indices[tIdx * 3 + 2] = i2;
        if (isVis(i1, i3, i2)) activeTriangles.push(tIdx);
        tIdx++;
      }
    }

    fingerStrips.push({
      fingerIndex: f as 0 | 1 | 2 | 3 | 4,
      isThumb: f === 0,
      cols,
      rows,
      vertexCount,
      restCoords,
      uvs,
      boneIndices,
      boneWeights,
      indices,
      activeTriangles,
      deformedCoords,
      fingerCutoutCanvas: fingerCanvas,
      cutoutOriginX: fx0,
      cutoutOriginY: fy0,
    });
  }

  return {
    armPalmCutoutCanvas: palmCutoutCanvas,
    handSubMesh: {
      thumbSideSign,
      restJointsPx,
      fingerStrips,
    },
  };
}

/**
 * Segments each detected arm & hand into smooth C1 Linear-Blend-Skinned (LBS) bone weights
 * (`shoulder -> elbow -> wrist -> hand`) + clean background inpainting + torso protection mask.
 */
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

        // Clean cutout alpha: strictly exclude exterior background pixels so moving arm carries ZERO white halo!
        const limbAlpha = clamp(capsuleEnv * fgConfidence * srcAlphaNorm, 0, 1);
        const rawEraseVal = clamp(eraseCapsuleEnv * eraseConfidence * srcAlphaNorm, 0, 1);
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
          (limbAlpha < 0.92 || fgConfidence < 0.94)
        ) {
          const effA = Math.max(0.32, Math.min(limbAlpha, fgConfidence));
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
      shoulderFeatherW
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
      bgPatchCanvas,
      bgEraseCanvas: hasTransparentBg && bgEraseCtx ? bgEraseCanvas : undefined,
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
    };
  };

  const leftArm = rig.partVisibility.leftArm ? buildSingleArmCache(rig.anchors.leftArm) : undefined;
  const rightArm = rig.partVisibility.rightArm ? buildSingleArmCache(rig.anchors.rightArm) : undefined;

  if (!leftArm && !rightArm) return undefined;

  return {
    size,
    bindingMode: rig.bindingMode === 'hierarchical-child-of' ? 'hierarchical-child-of' : 'unified-mesh',
    torsoHeadMaskCanvas,
    leftArm,
    rightArm,
  };
}

/**
 * Erases/inpaints the static rest-pose arm footprint BEFORE any moving arms or head warp are drawn,
 * preventing background inpaint patches from painting white stripes over the torso or other layers.
 */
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

  if (cache.bindingMode === 'unified-mesh' && sideCache.meshGrid) {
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

      // Cull inverted/collapsed triangles under large T-pose/armpit rotations so broken faces never paint
      const detDef = (x1 - x0) * (y2 - y0) - (x2 - x0) * (y1 - y0);
      if (detDef <= 0.25) continue;

      const u0 = uvs[i0 * 2];
      const v0 = uvs[i0 * 2 + 1];
      const u1 = uvs[i1 * 2];
      const v1 = uvs[i1 * 2 + 1];
      const u2 = uvs[i2 * 2];
      const v2 = uvs[i2 * 2 + 1];

      // Expand clip triangle by 0.9px from centroid to completely eliminate HTML5 anti-alias triangle seams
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

      sCtx.save();
      sCtx.beginPath();
      sCtx.moveTo(expandX(x0, y0), expandY(x0, y0));
      sCtx.lineTo(expandX(x1, y1), expandY(x1, y1));
      sCtx.lineTo(expandX(x2, y2), expandY(x2, y2));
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
  if (showHand && sideCache.handSubMesh) {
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
        if (Math.abs(detDef) <= 0.12 || detDef * detRest <= 0) continue;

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
export function renderBodyMeshWireframeOverlay(
  ctx: CanvasRenderingContext2D,
  bodyRig: BodyRigState,
  solvedBody: { left: SolvedArmPose; right: SolvedArmPose },
  cache: BodySegRigCache,
  canAnimateBody: boolean
): void {
  const drawSide = (side: 'left' | 'right') => {
    const sideCache = side === 'left' ? cache.leftArm : cache.rightArm;
    if (!sideCache) return;
    const armVis =
      side === 'left' ? bodyRig.partVisibility.leftArm : bodyRig.partVisibility.rightArm;
    if (!armVis) return;
    const handVis =
      side === 'left' ? bodyRig.partVisibility.leftHand : bodyRig.partVisibility.rightHand;
    const solved = side === 'left' ? solvedBody.left : solvedBody.right;
    const useDeformed = canAnimateBody && solved.displacementMag > 0.2;

    if (cache.bindingMode === 'unified-mesh' && sideCache.meshGrid) {
      const mg = sideCache.meshGrid;
      const coords = useDeformed ? mg.deformedCoords : mg.restCoords;
      const indices = mg.indices;
      const activeTris = mg.activeTriangles;
      ctx.save();
      ctx.strokeStyle = 'rgba(251, 113, 133, 0.56)';
      ctx.lineWidth = 0.85;
      ctx.beginPath();
      for (let t = 0; t < activeTris.length; t++) {
        const triIdx = activeTris[t];
        const i0 = indices[triIdx * 3];
        const i1 = indices[triIdx * 3 + 1];
        const i2 = indices[triIdx * 3 + 2];
        const x0 = coords[i0 * 2];
        const y0 = coords[i0 * 2 + 1];
        const x1 = coords[i1 * 2];
        const y1 = coords[i1 * 2 + 1];
        const x2 = coords[i2 * 2];
        const y2 = coords[i2 * 2 + 1];
        ctx.moveTo(x0, y0);
        ctx.lineTo(x1, y1);
        ctx.lineTo(x2, y2);
        ctx.lineTo(x0, y0);
      }
      ctx.stroke();
      ctx.restore();
    }

    if (handVis && sideCache.handSubMesh && sideCache.handSubMesh.fingerStrips.length > 0) {
      const strips = sideCache.handSubMesh.fingerStrips;
      ctx.save();
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.68)';
      ctx.lineWidth = 0.85;
      ctx.beginPath();
      for (let si = 0; si < strips.length; si++) {
        const strip = strips[si];
        const coords = useDeformed ? strip.deformedCoords : strip.restCoords;
        const indices = strip.indices;
        const activeTris = strip.activeTriangles;
        for (let t = 0; t < activeTris.length; t++) {
          const triIdx = activeTris[t];
          const i0 = indices[triIdx * 3];
          const i1 = indices[triIdx * 3 + 1];
          const i2 = indices[triIdx * 3 + 2];
          const x0 = coords[i0 * 2];
          const y0 = coords[i0 * 2 + 1];
          const x1 = coords[i1 * 2];
          const y1 = coords[i1 * 2 + 1];
          const x2 = coords[i2 * 2];
          const y2 = coords[i2 * 2 + 1];
          ctx.moveTo(x0, y0);
          ctx.lineTo(x1, y1);
          ctx.lineTo(x2, y2);
          ctx.lineTo(x0, y0);
        }
      }
      ctx.stroke();
      ctx.restore();
    }
  };

  drawSide('left');
  drawSide('right');
}
