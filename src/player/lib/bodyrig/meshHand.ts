// Hand sub-mesh and palm cutout construction.
// Split verbatim from mesh.ts (behaviour-preserving modularization).
import { clamp, smoothstep } from './core';
import { FingerStripMesh, HandSubMesh } from './types';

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
