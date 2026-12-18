/**
 * faceRigMesh.ts — Unified full-face binding mesh (2D mesh-constrained warp).
 *
 * This is the 2D analogue of the "mesh-constrained Gaussian splatting" rig shown
 * in HumanOrbit Expression Studio: a single lattice spans the whole face and every
 * anchor (handle) is bound to nearby vertices with smooth radial weights. Moving one
 * anchor drags its neighbourhood, so skin + organ anchors stay coherent instead of
 * each region warping independently.
 *
 * Design constraints:
 *  - Pure computation, no DOM / Canvas dependency -> trivially unit-testable.
 *  - All coordinates use the VoxFrame normalized 0..1000 landmark space.
 *  - Identity by construction: when current anchors == rest anchors, every vertex
 *    displacement is exactly zero, so enabling the layer never changes the image.
 */

import type { FaceLandmarks, Point2D } from '../../core/types';

/** A handle = one landmark anchor that can drive the mesh. */
export interface FaceRigHandle {
  key: string;
  x: number;
  y: number;
}

/** Immutable-ish mesh definition; weights are precomputed once per rest pose. */
export interface FaceRigMesh {
  cols: number;
  rows: number;
  /** Rest vertex positions, normalized 0..1000, layout row-major. */
  restVx: Float32Array;
  restVy: Float32Array;
  /** Handle rest positions. */
  handleX: Float32Array;
  handleY: Float32Array;
  handleKeys: string[];
  /** Row-major [vertex * handleCount + handle] normalized radial weights (rows sum to 1). */
  weights: Float32Array;
  handleCount: number;
  /** Bounding box of the lattice in 0..1000 space. */
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

/** Mutable output of a deform pass, reused across frames (zero allocations). */
export interface FaceRigDeformState {
  vx: Float32Array;
  vy: Float32Array;
  dx: Float32Array;
  dy: Float32Array;
  curX: Float32Array;
  curY: Float32Array;
}

const EPS = 1e-6;

/** Handle specification: landmark field name + human label group. */
const HANDLE_KEYS: readonly string[] = [
  'leftEyeInner', 'leftEyeOuter', 'leftEyeTop', 'leftEyeBottom',
  'rightEyeInner', 'rightEyeOuter', 'rightEyeTop', 'rightEyeBottom',
  'leftBrowInner', 'leftBrow', 'leftBrowTail',
  'rightBrowInner', 'rightBrow', 'rightBrowTail',
  'mouthLeft', 'mouthRight', 'upperLip', 'lowerLip',
  'innerCornerLeft', 'innerCornerRight',
  'chinLeft', 'chinJawLeft', 'chinBottom', 'chinJawRight', 'chinRight',
  'faceTop', 'faceTempleLeft', 'faceTempleRight', 'faceCheekLeft', 'faceCheekRight',
  'hairTop', 'hairLeft', 'hairRight', 'hairTipLeft', 'hairTipRight',
  'throat',
];

/** Read a handle position by landmark key without throwing on missing fields. */
function readHandle(lm: FaceLandmarks, key: string): Point2D | null {
  const p = (lm as unknown as Record<string, unknown>)[key];
  if (!p || typeof p !== 'object') return null;
  const x = (p as Point2D).x;
  const y = (p as Point2D).y;
  if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
  return { x, y };
}

/** Collect all usable handles from a landmark set. */
export function collectFaceRigHandles(lm: FaceLandmarks): FaceRigHandle[] {
  const out: FaceRigHandle[] = [];
  for (const key of HANDLE_KEYS) {
    const p = readHandle(lm, key);
    if (p) out.push({ key, x: p.x, y: p.y });
  }
  return out;
}

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

/**
 * Build a fresh binding mesh from a rest landmark set.
 * @param rest      rest pose landmarks (the anchors as marked on the source portrait)
 * @param cols      lattice columns (>=3)
 * @param rows      lattice rows (>=3)
 * @param sigmaFrac radial falloff as a fraction of face width/height (default 0.30)
 */
export function buildFaceRigMesh(
  rest: FaceLandmarks,
  cols = 25,
  rows = 25,
  sigmaFrac = 0.24,
  topK = 6,
): FaceRigMesh {
  const c = Math.max(3, Math.floor(cols));
  const r = Math.max(3, Math.floor(rows));
  const handles = collectFaceRigHandles(rest);
  const hc = handles.length;
  const k = Math.max(1, Math.min(hc || 1, Math.floor(topK)));

  // Lattice bounds from head/face silhouette anchors, with sane fallbacks.
  const hairTop = readHandle(rest, 'hairTop') ?? readHandle(rest, 'faceTop') ?? { x: 500, y: 120 };
  const hairLeft = readHandle(rest, 'hairLeft') ?? readHandle(rest, 'faceTempleLeft') ?? { x: 260, y: 380 };
  const hairRight = readHandle(rest, 'hairRight') ?? readHandle(rest, 'faceTempleRight') ?? { x: 740, y: 380 };
  const chinBottom = readHandle(rest, 'chinBottom') ?? { x: 500, y: 860 };
  let rawMinX = Math.min(hairLeft.x, hairRight.x);
  let rawMaxX = Math.max(hairLeft.x, hairRight.x);
  let rawMinY = hairTop.y;
  let rawMaxY = chinBottom.y;
  for (let i = 0; i < hc; i++) {
    const hx = handles[i].x;
    const hy = handles[i].y;
    if (hx < rawMinX) rawMinX = hx;
    if (hx > rawMaxX) rawMaxX = hx;
    if (hy < rawMinY) rawMinY = hy;
    if (hy > rawMaxY) rawMaxY = hy;
  }
  const padX = Math.max(40, (rawMaxX - rawMinX) * 0.14);
  const padY = Math.max(40, (rawMaxY - rawMinY) * 0.10);
  const minX = Math.max(0, rawMinX - padX);
  const maxX = Math.min(1000, rawMaxX + padX);
  const minY = Math.max(0, rawMinY - padY);
  const maxY = Math.min(1000, rawMaxY + padY);

  const faceW = Math.max(80, maxX - minX);
  const faceH = Math.max(80, maxY - minY);
  const sigmaX = Math.max(24, faceW * sigmaFrac);
  const sigmaY = Math.max(24, faceH * sigmaFrac);
  const inv2sx2 = 1 / (2 * sigmaX * sigmaX);
  const inv2sy2 = 1 / (2 * sigmaY * sigmaY);
  // Beyond 2.6 sigma the radial weight is negligible; cut for locality + speed.
  const cut2 = 2.6 * 2.6;

  const vcount = c * r;
  const restVx = new Float32Array(vcount);
  const restVy = new Float32Array(vcount);
  const handleX = new Float32Array(hc);
  const handleY = new Float32Array(hc);
  const handleKeys: string[] = [];
  const weights = new Float32Array(vcount * Math.max(1, hc));

  for (let i = 0; i < hc; i++) {
    handleX[i] = handles[i].x;
    handleY[i] = handles[i].y;
    handleKeys.push(handles[i].key);
  }

  // Scratch for top-K selection (reused per vertex).
  const rawW = new Float32Array(hc);
  const topIdx = new Int32Array(hc);
  const topW = new Float32Array(hc);

  for (let iy = 0; iy < r; iy++) {
    const ty = iy / (r - 1);
    const y = minY + ty * (maxY - minY);
    for (let ix = 0; ix < c; ix++) {
      const tx = ix / (c - 1);
      const x = minX + tx * (maxX - minX);
      const vi = iy * c + ix;
      restVx[vi] = x;
      restVy[vi] = y;

      if (hc === 0) continue;

      const base = vi * hc;
      for (let hi = 0; hi < hc; hi++) {
        const ddx = x - handleX[hi];
        const ddy = y - handleY[hi];
        const m = ddx * ddx * inv2sx2 + ddy * ddy * inv2sy2;
        let w = m > cut2 ? 0 : Math.exp(-m);
        if (w < 1e-4) w = 0;
        rawW[hi] = w;
      }

      // Keep only the K strongest handles so a single anchor drags its
      // neighbourhood strongly, instead of its influence being diluted across
      // ~29 anchors. This is what gives the "pull one point, skin follows" feel.
      for (let hi = 0; hi < hc; hi++) { topIdx[hi] = hi; topW[hi] = rawW[hi]; }
      let kept = 0;
      for (let a = 0; a < k; a++) {
        let best = a;
        for (let b = a + 1; b < hc; b++) {
          if (topW[b] > topW[best]) best = b;
        }
        if (best !== a) {
          const ti = topIdx[a]; topIdx[a] = topIdx[best]; topIdx[best] = ti;
          const tw = topW[a]; topW[a] = topW[best]; topW[best] = tw;
        }
        if (topW[a] > 0) kept++;
      }

      // Zero the whole weight row first.
      for (let hi = 0; hi < hc; hi++) weights[base + hi] = 0;

      if (kept > 0) {
        let wsum = 0;
        for (let a = 0; a < k; a++) wsum += topW[a];
        const inv = 1 / Math.max(EPS, wsum);
        for (let a = 0; a < k; a++) weights[base + topIdx[a]] = topW[a] * inv;
      } else {
        // No handle nearby: bind fully to the single closest handle.
        let best = 0;
        let bestD = Infinity;
        for (let hi = 0; hi < hc; hi++) {
          const ddx = x - handleX[hi];
          const ddy = y - handleY[hi];
          const d = ddx * ddx + ddy * ddy;
          if (d < bestD) { bestD = d; best = hi; }
        }
        weights[base + best] = 1;
      }
    }
  }

  return {
    cols: c, rows: r, restVx, restVy, handleX, handleY, handleKeys,
    weights, handleCount: hc, minX, minY, maxX, maxY,
  };
}

/** Allocate a reusable deform state matching a mesh. */
export function createFaceRigDeformState(mesh: FaceRigMesh): FaceRigDeformState {
  const n = mesh.restVx.length;
  return {
    vx: new Float32Array(n),
    vy: new Float32Array(n),
    dx: new Float32Array(n),
    dy: new Float32Array(n),
    curX: new Float32Array(mesh.handleCount),
    curY: new Float32Array(mesh.handleCount),
  };
}

/**
 * Compute vertex displacement from rest -> current anchor positions.
 * Writes into `state` and returns it. When anchors are unchanged this yields
 * exact zeros (identity), so the layer is safe to leave enabled.
 */
export function deformFaceRigMesh(
  mesh: FaceRigMesh,
  current: FaceLandmarks,
  state: FaceRigDeformState,
): FaceRigDeformState {
  const hc = mesh.handleCount;
  const vcount = mesh.restVx.length;
  if (state.curX.length < hc) state.curX = new Float32Array(hc);
  if (state.curY.length < hc) state.curY = new Float32Array(hc);
  const curX = state.curX;
  const curY = state.curY;
  for (let hi = 0; hi < hc; hi++) {
    const p = readHandle(current, mesh.handleKeys[hi]);
    curX[hi] = p ? p.x : mesh.handleX[hi];
    curY[hi] = p ? p.y : mesh.handleY[hi];
  }

  for (let vi = 0; vi < vcount; vi++) {
    let dx = 0;
    let dy = 0;
    if (hc > 0) {
      const base = vi * hc;
      for (let hi = 0; hi < hc; hi++) {
        const w = weightsAt(mesh.weights, base, hi);
        if (w === 0) continue;
        dx += w * (curX[hi] - mesh.handleX[hi]);
        dy += w * (curY[hi] - mesh.handleY[hi]);
      }
    }
    state.dx[vi] = dx;
    state.dy[vi] = dy;
    state.vx[vi] = mesh.restVx[vi] + dx;
    state.vy[vi] = mesh.restVy[vi] + dy;
  }
  return state;
}

function weightsAt(weights: Float32Array, base: number, hi: number): number {
  return weights[base + hi];
}

/**
 * Sample the displacement field at a normalized point using the lattice cell.
 * Returns [dx, dy] in normalized 0..1000 units. Used by the render warp.
 */
export function sampleFaceRigDisplacement(
  mesh: FaceRigMesh,
  state: FaceRigDeformState,
  x: number,
  y: number,
  out: [number, number],
): [number, number] {
  const { cols, rows, minX, minY, maxX, maxY } = mesh;
  if (x < minX || x > maxX || y < minY || y > maxY) {
    out[0] = 0; out[1] = 0;
    return out;
  }
  const gx = clamp01((x - minX) / Math.max(EPS, maxX - minX)) * (cols - 1);
  const gy = clamp01((y - minY) / Math.max(EPS, maxY - minY)) * (rows - 1);
  const x0 = Math.floor(gx);
  const y0 = Math.floor(gy);
  const x1 = Math.min(cols - 1, x0 + 1);
  const y1 = Math.min(rows - 1, y0 + 1);
  const fx = gx - x0;
  const fy = gy - y0;
  const i00 = y0 * cols + x0;
  const i10 = y0 * cols + x1;
  const i01 = y1 * cols + x0;
  const i11 = y1 * cols + x1;
  const w00 = (1 - fx) * (1 - fy);
  const w10 = fx * (1 - fy);
  const w01 = (1 - fx) * fy;
  const w11 = fx * fy;
  out[0] = state.dx[i00] * w00 + state.dx[i10] * w10 + state.dx[i01] * w01 + state.dx[i11] * w11;
  out[1] = state.dy[i00] * w00 + state.dy[i10] * w10 + state.dy[i01] * w01 + state.dy[i11] * w11;
  return out;
}

export interface FaceRigWireSegment {
  ax: number; ay: number;
  bx: number; by: number;
  active: boolean;
}

/**
 * Build wireframe segments (deformed) for visualization. `stride` thins the lattice.
 */
export function buildFaceRigWire(
  mesh: FaceRigMesh,
  state: FaceRigDeformState,
  stride = 2,
): FaceRigWireSegment[] {
  const { cols, rows } = mesh;
  const s = Math.max(1, Math.floor(stride));
  const segs: FaceRigWireSegment[] = [];
  const activeAt = (vi: number) =>
    Math.abs(state.dx[vi]) + Math.abs(state.dy[vi]) > 0.25;

  for (let iy = 0; iy < rows; iy += s) {
    for (let ix = 0; ix < cols - s; ix += s) {
      const a = iy * cols + ix;
      const b = iy * cols + ix + s;
      segs.push({
        ax: state.vx[a], ay: state.vy[a],
        bx: state.vx[b], by: state.vy[b],
        active: activeAt(a) || activeAt(b),
      });
    }
  }
  for (let ix = 0; ix < cols; ix += s) {
    for (let iy = 0; iy < rows - s; iy += s) {
      const a = iy * cols + ix;
      const b = (iy + s) * cols + ix;
      segs.push({
        ax: state.vx[a], ay: state.vy[a],
        bx: state.vx[b], by: state.vy[b],
        active: activeAt(a) || activeAt(b),
      });
    }
  }
  return segs;
}
