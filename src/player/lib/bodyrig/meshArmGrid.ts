// Arm mesh grid construction.
// Split verbatim from mesh.ts (behaviour-preserving modularization).
import { BodyRigState } from '../../../core/types';
import { clamp, pointToPolySignedDist, smoothstep } from './core';
import { ArmMeshGrid } from './types';
import { buildContourArmMesh, type WeightOverride } from './rigV2';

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
 * Only fully opaque interior triangles may be expanded by 0.9px to hide
 * HTML5 canvas anti-alias seams. Expanding feathered boundary triangles makes
 * adjacent triangles double-composite their alpha, producing dark mesh lines
 * that look like tears along the arm contour.
 */
export function buildTriangleExpandFlags(
  uvs: Float32Array,
  indices: ArrayLike<number>,
  triCount: number,
  alphaMask: Uint8ClampedArray,
  roiW: number,
  roiH: number
): Uint8Array {
  const flags = new Uint8Array(triCount);
  const sample = (u: number, v: number) => {
    const x = Math.min(roiW - 1, Math.max(0, Math.round(u)));
    const y = Math.min(roiH - 1, Math.max(0, Math.round(v)));
    return alphaMask[y * roiW + x];
  };
  for (let t = 0; t < triCount; t++) {
    const i0 = indices[t * 3], i1 = indices[t * 3 + 1], i2 = indices[t * 3 + 2];
    const u0 = uvs[i0 * 2], v0 = uvs[i0 * 2 + 1];
    const u1 = uvs[i1 * 2], v1 = uvs[i1 * 2 + 1];
    const u2 = uvs[i2 * 2], v2 = uvs[i2 * 2 + 1];
    flags[t] = (
      sample(u0, v0) >= 250 && sample(u1, v1) >= 250 && sample(u2, v2) >= 250 &&
      sample((u0 + u1) * 0.5, (v0 + v1) * 0.5) >= 250 &&
      sample((u1 + u2) * 0.5, (v1 + v2) * 0.5) >= 250 &&
      sample((u2 + u0) * 0.5, (v2 + v0) * 0.5) >= 250
    ) ? 1 : 0;
  }
  return flags;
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
  topGuardFeatherPx = 8,
  rigV2?: { enabled: boolean; overrides?: WeightOverride[] }
): ArmMeshGrid {
  if (rigV2?.enabled) {
    const contour = buildContourArmMesh(alphaMask, roiW, roiH, minX, minY, {
      shoulder: sPx, elbow: ePx, wrist: wPx, tip: tipPx,
      rUpper, rFore, rHand, torsoPoly: torsoPolyPx, chestX,
      overrides: rigV2.overrides,
    });
    if (contour) {
      const uvs = new Float32Array(contour.vertexCount * 2);
      for (let i = 0; i < contour.vertexCount; i++) {
        uvs[i * 2] = contour.restCoords[i * 2] - minX;
        uvs[i * 2 + 1] = contour.restCoords[i * 2 + 1] - minY;
      }
      return {
        cols: 0, rows: 0, roiX: minX, roiY: minY, roiW, roiH,
        vertexCount: contour.vertexCount, uvs,
        restCoords: contour.restCoords, weights: contour.weights,
        armpitFollowWeights: new Float32Array(contour.vertexCount),
        indices: new Uint16Array(contour.indices),
        activeTriangles: contour.triangles,
        triExpand: buildTriangleExpandFlags(uvs, contour.indices, contour.indices.length / 3, alphaMask, roiW, roiH),
        deformedCoords: new Float32Array(contour.vertexCount * 2),
        rigV2: true, limits: contour.limits,
      };
    }
    // fall through to legacy grid if mask too small
  }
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
    triExpand: buildTriangleExpandFlags(uvs, indices, totalTriangles, alphaMask, roiW, roiH),
    deformedCoords,
  };
}
