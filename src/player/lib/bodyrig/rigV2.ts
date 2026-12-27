// RigV2: contour Delaunay mesh + geodesic weights + dual-quaternion skinning.
// Fixes the tearing causes in the legacy path: fixed rectangular grid shared
// with the torso, Euclidean/Gaussian weights crossing gaps, linear position
// blending collapsing at large angles, and flipped triangles being dropped.
import { clamp, pointToPolySignedDist } from './core';

export interface Pt { x: number; y: number }

export interface RigV2 {
  version: 2;
  joints: Record<string, Pt>;
  partMaskDataUrl: string;
  weightOverrideDataUrl?: string;
  limits: Record<string, [number, number]>;
}

/** Sparse weight override in image coordinates; survives mesh rebuilds. */
export interface WeightOverride {
  x: number; y: number; radius: number;
  mode: 'arm' | 'torso' | 'softer' | 'stiffer';
  strength: number; // 0..1
}

export interface ContourMesh {
  vertexCount: number;
  restCoords: Float32Array;   // canvas px
  weights: Float32Array;      // [torso, upper, forearm, hand] per vertex, max 4 bones
  indices: Uint32Array;
  triangles: number[];        // active triangle indices (centroid inside part)
  limits: { shoulder: [number, number]; elbow: [number, number]; wrist: [number, number] };
}

// ---------- Delaunay (Bowyer–Watson) ----------
interface Tri { a: number; b: number; c: number }

function circumcircleContains(
  ax: number, ay: number, bx: number, by: number, cx: number, cy: number,
  px: number, py: number
): boolean {
  const d = 2 * (ax * (by - cy) + bx * (cy - ay) + cx * (ay - by));
  if (Math.abs(d) < 1e-9) return false;
  const ux = ((ax * ax + ay * ay) * (by - cy) + (bx * bx + by * by) * (cy - ay) + (cx * cx + cy * cy) * (ay - by)) / d;
  const uy = ((ax * ax + ay * ay) * (cx - bx) + (bx * bx + by * by) * (ax - cx) + (cx * cx + cy * cy) * (bx - ax)) / d;
  const r2 = (ax - ux) ** 2 + (ay - uy) ** 2;
  return (px - ux) ** 2 + (py - uy) ** 2 < r2 - 1e-9;
}

export function delaunay(points: Pt[]): Tri[] {
  if (points.length < 3) return [];
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const p of points) {
    minX = Math.min(minX, p.x); minY = Math.min(minY, p.y);
    maxX = Math.max(maxX, p.x); maxY = Math.max(maxY, p.y);
  }
  const d = Math.max(maxX - minX, maxY - minY, 1) * 20;
  const mx = (minX + maxX) / 2, my = (minY + maxY) / 2;
  const pts = [...points,
    { x: mx - d, y: my - d }, { x: mx, y: my + d }, { x: mx + d, y: my - d }];
  const n = points.length;
  let tris: Tri[] = [{ a: n, b: n + 1, c: n + 2 }];
  for (let i = 0; i < n; i++) {
    const p = pts[i];
    const bad: Tri[] = [];
    const keep: Tri[] = [];
    for (const t of tris) {
      const A = pts[t.a], B = pts[t.b], C = pts[t.c];
      if (circumcircleContains(A.x, A.y, B.x, B.y, C.x, C.y, p.x, p.y)) bad.push(t);
      else keep.push(t);
    }
    const edgeCount = new Map<string, [number, number, number]>();
    for (const t of bad) {
      for (const [u, v] of [[t.a, t.b], [t.b, t.c], [t.c, t.a]] as const) {
        const key = u < v ? `${u}_${v}` : `${v}_${u}`;
        const e = edgeCount.get(key);
        if (e) e[2]++; else edgeCount.set(key, [u, v, 1]);
      }
    }
    tris = keep;
    for (const [u, v, count] of edgeCount.values()) {
      if (count === 1) tris.push({ a: u, b: v, c: i });
    }
  }
  return tris.filter((t) => t.a < n && t.b < n && t.c < n);
}

// ---------- mesh construction ----------
export interface ContourMeshOptions {
  shoulder: Pt; elbow: Pt; wrist: Pt; tip: Pt;
  rUpper: number; rFore: number; rHand: number;
  torsoPoly?: Pt[];
  chestX?: number;
  targetVerts?: number;      // 1000..2500
  overrides?: WeightOverride[];
  lockedMask?: Uint8ClampedArray; // fixed zone, same size as mask
}

function segDist(px: number, py: number, a: Pt, b: Pt): number {
  const vx = b.x - a.x, vy = b.y - a.y;
  const lenSq = vx * vx + vy * vy;
  const t = lenSq < 1e-6 ? 0 : clamp(((px - a.x) * vx + (py - a.y) * vy) / lenSq, 0, 1);
  return Math.hypot(px - (a.x + vx * t), py - (a.y + vy * t));
}

export function buildContourArmMesh(
  mask: Uint8ClampedArray, roiW: number, roiH: number,
  minX: number, minY: number, opts: ContourMeshOptions
): ContourMesh | null {
  const target = clamp(opts.targetVerts ?? 1600, 1000, 2500);
  const capR = opts.rUpper * 1.25;
  const inCap = (gx: number, gy: number) =>
    Math.hypot(gx - opts.shoulder.x, gy - opts.shoulder.y) <= capR;
  const inMask = (lx: number, ly: number) => {
    const ix = Math.round(lx), iy = Math.round(ly);
    if (ix < 0 || iy < 0 || ix >= roiW || iy >= roiH) return false;
    return mask[iy * roiW + ix] > 6;
  };
  let area = 0;
  for (let i = 0; i < mask.length; i += 4) if (mask[i] > 6) area += 4;
  if (area < 400) return null;
  const step = Math.max(4, Math.sqrt(area / target));

  const pts: Pt[] = [];
  const seen = new Set<string>();
  const minDist = step * 0.42;
  const addPt = (gx: number, gy: number, force = false) => {
    const key = `${Math.round(gx / minDist)}_${Math.round(gy / minDist)}`;
    if (!force && seen.has(key)) return;
    seen.add(key);
    pts.push({ x: gx, y: gy });
  };
  // interior scatter (jittered grid, deterministic)
  let seed = 1234567;
  const rand = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; };
  for (let ly = step / 2; ly < roiH; ly += step) {
    for (let lx = step / 2; lx < roiW; lx += step) {
      const jx = lx + (rand() - 0.5) * step * 0.5;
      const jy = ly + (rand() - 0.5) * step * 0.5;
      if (inMask(jx, jy) || inCap(minX + jx, minY + jy)) addPt(minX + jx, minY + jy);
    }
  }
  // contour points
  const cStep = Math.max(2, Math.round(step / 1.6));
  for (let ly = 0; ly < roiH; ly += cStep) {
    for (let lx = 0; lx < roiW; lx += cStep) {
      if (!inMask(lx, ly)) continue;
      if (!inMask(lx - cStep, ly) || !inMask(lx + cStep, ly) ||
          !inMask(lx, ly - cStep) || !inMask(lx, ly + cStep)) {
        addPt(minX + lx, minY + ly);
      }
    }
  }
  // shoulder cap ring (extends into torso so rotation never opens a seam)
  for (let k = 0; k < 20; k++) {
    const a = (k / 20) * Math.PI * 2;
    addPt(opts.shoulder.x + Math.cos(a) * capR, opts.shoulder.y + Math.sin(a) * capR, true);
    addPt(opts.shoulder.x + Math.cos(a) * capR * 0.62, opts.shoulder.y + Math.sin(a) * capR * 0.62, true);
  }
  // joint densification 2–3x around shoulder/elbow/wrist
  for (const j of [opts.shoulder, opts.elbow, opts.wrist]) {
    for (const rr of [step * 0.7, step * 1.4, step * 2.2]) {
      const count = Math.max(6, Math.round((Math.PI * 2 * rr) / (step * 0.55)));
      for (let k = 0; k < count; k++) {
        const a = (k / count) * Math.PI * 2;
        const gx = j.x + Math.cos(a) * rr, gy = j.y + Math.sin(a) * rr;
        if (inMask(gx - minX, gy - minY) || inCap(gx, gy)) addPt(gx, gy);
      }
    }
    addPt(j.x, j.y, true);
  }
  if (pts.length < 40) return null;

  const allTris = delaunay(pts);
  // Only drop truly degenerate triangles. Aggressive max-edge / sliver filters
  // punched holes in the arm silhouette (especially at elbows, cuffs and
  // fingers) that became visible tears under deformation; relaxation and
  // joint limits prevent flips instead of throwing geometry away.
  const maxEdge = step * 4.2;
  const tris: Tri[] = [];
  for (const t of allTris) {
    const A = pts[t.a], B = pts[t.b], C = pts[t.c];
    const cx = (A.x + B.x + C.x) / 3, cy = (A.y + B.y + C.y) / 3;
    if (!inMask(cx - minX, cy - minY) && !inCap(cx, cy)) continue;
    const e = Math.max(
      Math.hypot(A.x - B.x, A.y - B.y),
      Math.hypot(B.x - C.x, B.y - C.y),
      Math.hypot(C.x - A.x, C.y - A.y));
    if (e > maxEdge) continue;
    const eMin = Math.min(
      Math.hypot(A.x - B.x, A.y - B.y),
      Math.hypot(B.x - C.x, B.y - C.y),
      Math.hypot(C.x - A.x, C.y - A.y));
    if (eMin < step * 0.12) continue; // extreme contour sliver only
    const det = (B.x - A.x) * (C.y - A.y) - (C.x - A.x) * (B.y - A.y);
    if (Math.abs(det) < 1e-4) continue; // degenerate only
    // orient CCW in screen coords (positive det) to match render convention
    tris.push(det >= 0 ? t : { a: t.a, b: t.c, c: t.b });
  }
  if (tris.length < 30) return null;

  // compact used vertices
  const remap = new Int32Array(pts.length).fill(-1);
  const used: Pt[] = [];
  for (const t of tris) for (const vi of [t.a, t.b, t.c]) {
    if (remap[vi] < 0) { remap[vi] = used.length; used.push(pts[vi]); }
  }
  const n = used.length;
  const indices = new Uint32Array(tris.length * 3);
  tris.forEach((t, i) => {
    indices[i * 3] = remap[t.a]; indices[i * 3 + 1] = remap[t.b]; indices[i * 3 + 2] = remap[t.c];
  });
  const restCoords = new Float32Array(n * 2);
  used.forEach((p, i) => { restCoords[i * 2] = p.x; restCoords[i * 2 + 1] = p.y; });

  // adjacency
  const adj: Array<Array<[number, number]>> = Array.from({ length: n }, () => []);
  const edgeSeen = new Set<string>();
  for (let i = 0; i < tris.length; i++) {
    const tri = [indices[i * 3], indices[i * 3 + 1], indices[i * 3 + 2]];
    for (const [u, v] of [[tri[0], tri[1]], [tri[1], tri[2]], [tri[2], tri[0]]] as const) {
      const key = u < v ? `${u}_${v}` : `${v}_${u}`;
      if (edgeSeen.has(key)) continue;
      edgeSeen.add(key);
      const len = Math.hypot(used[u].x - used[v].x, used[u].y - used[v].y);
      adj[u].push([v, len]); adj[v].push([u, len]);
    }
  }

  // geodesic distances: Dijkstra over the mesh graph, seeded near each bone
  const bones: Array<[Pt, Pt, number]> = [
    // torso seed segment: vertical line through chest side of shoulder cap
    [{ x: opts.shoulder.x + (opts.chestX !== undefined ? Math.sign(opts.chestX - opts.shoulder.x) * capR * 0.9 : capR * 0.9), y: opts.shoulder.y - capR },
     { x: opts.shoulder.x + (opts.chestX !== undefined ? Math.sign(opts.chestX - opts.shoulder.x) * capR * 0.9 : capR * 0.9), y: opts.shoulder.y + capR * 1.6 },
     opts.rUpper],
    [opts.shoulder, opts.elbow, opts.rUpper],
    [opts.elbow, opts.wrist, opts.rFore],
    [opts.wrist, opts.tip, opts.rHand],
  ];
  const weights = new Float32Array(n * 4);
  const locked = new Uint8Array(n);
  for (let b = 0; b < 4; b++) {
    const [ba, bb, radius] = bones[b];
    const dist = new Float64Array(n).fill(Infinity);
    // simple binary heap
    const heap: Array<[number, number]> = [];
    const push = (d: number, v: number) => {
      heap.push([d, v]);
      let i = heap.length - 1;
      while (i > 0) { const p = (i - 1) >> 1; if (heap[p][0] <= heap[i][0]) break; [heap[p], heap[i]] = [heap[i], heap[p]]; i = p; }
    };
    const pop = (): [number, number] => {
      const top = heap[0]; const last = heap.pop()!;
      if (heap.length) {
        heap[0] = last; let i = 0;
        for (;;) {
          const l = i * 2 + 1, r = l + 1; let m = i;
          if (l < heap.length && heap[l][0] < heap[m][0]) m = l;
          if (r < heap.length && heap[r][0] < heap[m][0]) m = r;
          if (m === i) break; [heap[m], heap[i]] = [heap[i], heap[m]]; i = m;
        }
      }
      return top;
    };
    for (let i = 0; i < n; i++) {
      const d = segDist(used[i].x, used[i].y, ba, bb);
      if (d < radius * 0.75) { dist[i] = d; push(d, i); }
    }
    while (heap.length) {
      const [d, v] = pop();
      if (d > dist[v] + 1e-9) continue;
      for (const [to, len] of adj[v]) {
        const nd = d + len;
        if (nd < dist[to]) { dist[to] = nd; push(nd, to); }
      }
    }
    const falloff = Math.max(16, radius * 1.7);
    for (let i = 0; i < n; i++) {
      const d = dist[i];
      weights[i * 4 + b] = Number.isFinite(d) ? Math.exp(-((d / falloff) ** 2) * 1.15) + 1e-6 : 1e-6;
    }
  }
  // Axial gating: each bone only influences its own chain span (torso only
  // the shoulder cap), so weight gradients never shear along the limb.
  const projT = (p: Pt, a: Pt, b: Pt) => {
    const vx = b.x - a.x, vy = b.y - a.y;
    const lenSq = vx * vx + vy * vy;
    return lenSq < 1e-6 ? 0 : ((p.x - a.x) * vx + (p.y - a.y) * vy) / lenSq;
  };
  const win = (t: number, lo: number, hi: number, soft: number) => {
    const a = clamp((t - lo) / soft, 0, 1);
    const b = clamp((hi - t) / soft, 0, 1);
    const sm = (v: number) => v * v * (3 - 2 * v);
    return sm(a) * sm(b);
  };
  for (let i = 0; i < n; i++) {
    const p = used[i];
    const dShoulder = Math.hypot(p.x - opts.shoulder.x, p.y - opts.shoulder.y);
    weights[i * 4] *= Math.exp(-((dShoulder / (capR * 0.95)) ** 2));
    weights[i * 4 + 1] *= 0.15 + 0.85 * win(projT(p, opts.shoulder, opts.elbow), -0.35, 1.25, 0.45);
    weights[i * 4 + 2] *= 0.1 + 0.9 * win(projT(p, opts.elbow, opts.wrist), -0.3, 1.2, 0.45);
    weights[i * 4 + 3] *= 0.1 + 0.9 * win(projT(p, opts.wrist, opts.tip), -0.35, 1.3, 0.5);
  }
  // torso lock: deep inside torso polygon or user fixed zone -> torso only
  for (let i = 0; i < n; i++) {
    const p = used[i];
    let lock = false;
    if (opts.torsoPoly && opts.torsoPoly.length >= 3) {
      if (pointToPolySignedDist(p.x, p.y, opts.torsoPoly) < -opts.rUpper * 0.55) lock = true;
    }
    if (opts.lockedMask) {
      const lx = Math.round(p.x - minX), ly = Math.round(p.y - minY);
      if (lx >= 0 && ly >= 0 && lx < roiW && ly < roiH && opts.lockedMask[ly * roiW + lx] > 6) lock = true;
    }
    if (lock) {
      locked[i] = 1;
      weights[i * 4] = 1; weights[i * 4 + 1] = 0; weights[i * 4 + 2] = 0; weights[i * 4 + 3] = 0;
    }
  }
  normalizeWeights(weights, n);
  // Laplacian smoothing 3x, locked vertices excluded
  for (let iter = 0; iter < 8; iter++) {
    const prev = new Float32Array(weights);
    for (let i = 0; i < n; i++) {
      if (locked[i] || adj[i].length === 0) continue;
      for (let b = 0; b < 4; b++) {
        let sum = 0;
        for (const [to] of adj[i]) sum += prev[to * 4 + b];
        weights[i * 4 + b] = prev[i * 4 + b] * 0.55 + (sum / adj[i].length) * 0.45;
      }
    }
    normalizeWeights(weights, n);
    for (let i = 0; i < n; i++) if (locked[i]) {
      weights[i * 4] = 1; weights[i * 4 + 1] = 0; weights[i * 4 + 2] = 0; weights[i * 4 + 3] = 0;
    }
  }
  if (opts.overrides?.length) applyWeightOverrides(weights, restCoords, n, opts.overrides);

  const mesh: ContourMesh = {
    vertexCount: n, restCoords, weights, indices,
    triangles: tris.map((_, i) => i),
    limits: { shoulder: [-2.9, 2.9], elbow: [-2.6, 2.6], wrist: [-1.6, 1.6] },
  };
  mesh.limits = scanJointLimits(mesh, opts);
  return mesh;
}

function normalizeWeights(weights: Float32Array, n: number) {
  for (let i = 0; i < n; i++) {
    let s = 0;
    for (let b = 0; b < 4; b++) s += weights[i * 4 + b];
    if (s <= 1e-9) { weights[i * 4] = 1; continue; }
    for (let b = 0; b < 4; b++) weights[i * 4 + b] /= s;
  }
}

export function applyWeightOverrides(
  weights: Float32Array, restCoords: Float32Array, n: number, overrides: WeightOverride[]
) {
  for (const o of overrides) {
    for (let i = 0; i < n; i++) {
      const d = Math.hypot(restCoords[i * 2] - o.x, restCoords[i * 2 + 1] - o.y);
      if (d > o.radius) continue;
      const k = o.strength * (0.5 + 0.5 * Math.cos((d / o.radius) * Math.PI));
      const w = [weights[i * 4], weights[i * 4 + 1], weights[i * 4 + 2], weights[i * 4 + 3]];
      if (o.mode === 'torso') { w[0] += (1 - w[0]) * k; }
      else if (o.mode === 'arm') {
        const limb = Math.max(1e-6, w[1] + w[2] + w[3]);
        const target = w[0] * (1 - k);
        const scale = (1 - target) / limb;
        w[1] *= scale; w[2] *= scale; w[3] *= scale; w[0] = target;
      } else if (o.mode === 'softer') {
        for (let b = 0; b < 4; b++) w[b] += (0.25 - w[b]) * k * 0.7;
      } else { // stiffer: sharpen toward max bone
        const m = Math.max(...w);
        for (let b = 0; b < 4; b++) w[b] = w[b] === m ? w[b] + (1 - w[b]) * k : w[b] * (1 - k);
      }
      const s = w[0] + w[1] + w[2] + w[3] || 1;
      for (let b = 0; b < 4; b++) weights[i * 4 + b] = w[b] / s;
    }
  }
}

// ---------- dual-quaternion deformation ----------
export interface BoneTransform { angle: number; oldPivot: Pt; newPivot: Pt }

export function deformDualQuaternion(
  restCoords: Float32Array, weights: Float32Array, n: number,
  bones: BoneTransform[], out: Float32Array
) {
  // per-bone dual quaternions (2D): q=(qw,qz), qd=(dw,dz)
  const qs = bones.map((b) => {
    // Do NOT wrap cumulative bone angles to [-pi, pi]: the chain angle can
    // legitimately exceed 180 degrees, and wrapping makes the skinning jump
    // discontinuously by a large angle as a bone crosses the +/-pi boundary.
    const half = b.angle / 2;
    const qw = Math.cos(half), qz = Math.sin(half);
    const c = Math.cos(b.angle), s = Math.sin(b.angle);
    const tx = b.newPivot.x - (b.oldPivot.x * c - b.oldPivot.y * s);
    const ty = b.newPivot.y - (b.oldPivot.x * s + b.oldPivot.y * c);
    // qd = 0.5 * t_quat * q with q=(qw,0,0,qz), t_quat=(0,tx,ty,0)
    const dualW = 0;
    const dualX = 0.5 * (tx * qw + ty * qz);
    const dualY = 0.5 * (ty * qw - tx * qz);
    const dualZ = 0;
    return { qw, qz, dualW, dualX, dualY, dualZ };
  });
  for (let i = 0; i < n; i++) {
    const rx = restCoords[i * 2], ry = restCoords[i * 2 + 1];
    let ref = 0, refW = -1;
    for (let b = 0; b < 4; b++) if (weights[i * 4 + b] > refW) { refW = weights[i * 4 + b]; ref = b; }
    let qw = 0, qz = 0, dw = 0, dx = 0, dy = 0, dz = 0;
    for (let b = 0; b < 4; b++) {
      const w = weights[i * 4 + b];
      if (w < 1e-6) continue;
      const q = qs[b];
      const sign = (q.qw * qs[ref].qw + q.qz * qs[ref].qz) < 0 ? -1 : 1;
      qw += w * sign * q.qw; qz += w * sign * q.qz;
      dw += w * sign * q.dualW; dx += w * sign * q.dualX;
      dy += w * sign * q.dualY; dz += w * sign * q.dualZ;
    }
    const len = Math.hypot(qw, qz) || 1;
    qw /= len; qz /= len; dw /= len; dx /= len; dy /= len; dz /= len;
    // orthogonalize dual part: qd -= q * dot(q,qd)
    const dot = qw * dw + qz * dz;
    dw -= qw * dot; dz -= qz * dot;
    // rotation
    const c = qw * qw - qz * qz;
    const s = 2 * qw * qz;
    // translation t = 2 * qd * conj(q)  (x,y components)
    const tX = 2 * (dx * qw - dy * qz);
    const tY = 2 * (dy * qw + dx * qz);
    out[i * 2] = rx * c - ry * s + tX;
    out[i * 2 + 1] = rx * s + ry * c + tY;
  }
}

// Edge lists depend only on the static mesh topology; scratch buffers depend
// only on vertex count. Reusing both removes per-frame allocations (string-keyed
// Map + Float32Array copies) from the 60fps skinning hot path.
const relaxEdgeCache = new WeakMap<object, Array<[number, number, number]>>();
const relaxScratchCache = new Map<number, { anchor: Float32Array; before: Float32Array }>();

/** ARAP-ish local relaxation: edge-length projection, stronger on flipped tris. Never drops triangles. */
export function relaxDeformed(
  restCoords: Float32Array, def: Float32Array, indices: ArrayLike<number>,
  triangles: number[], iterations = 4, weights?: Float32Array
): { flipped: number } {
  let edgeList = relaxEdgeCache.get(indices);
  if (!edgeList) {
    const edges = new Map<string, [number, number, number]>();
    for (const t of triangles) {
      const tri = [indices[t * 3], indices[t * 3 + 1], indices[t * 3 + 2]];
      for (const [u, v] of [[tri[0], tri[1]], [tri[1], tri[2]], [tri[2], tri[0]]] as const) {
        const key = u < v ? `${u}_${v}` : `${v}_${u}`;
        if (!edges.has(key)) {
          edges.set(key, [u, v, Math.hypot(
            restCoords[u * 2] - restCoords[v * 2], restCoords[u * 2 + 1] - restCoords[v * 2 + 1])]);
        }
      }
    }
    edgeList = [...edges.values()];
    relaxEdgeCache.set(indices, edgeList);
  }
  let scratch = relaxScratchCache.get(def.length);
  if (!scratch) {
    scratch = { anchor: new Float32Array(def.length), before: new Float32Array(def.length) };
    relaxScratchCache.set(def.length, scratch);
  }
  scratch.anchor.set(def);
  scratch.before.set(def);
  const { anchor, before } = scratch;
  const flipsBefore = countFlipped(restCoords, def, indices, triangles);
  const movable = (i: number) => !weights || weights[i * 4] < 0.99;
  // Position-based dynamics: edge-length constraints (ARAP flavour) with a
  // weak anchor back to the dual-quaternion pose. Torso-locked verts pinned.
  for (let iter = 0; iter < iterations * 3; iter++) {
    for (const [u, v, restLen] of edgeList) {
      const dx = def[v * 2] - def[u * 2];
      const dy = def[v * 2 + 1] - def[u * 2 + 1];
      const len = Math.hypot(dx, dy);
      if (len < 1e-6) continue;
      const diff = (len - restLen) / len;
      if (Math.abs(diff) < 0.01) continue;
      const mu = movable(u) ? 1 : 0;
      const mv = movable(v) ? 1 : 0;
      if (!mu && !mv) continue;
      const corr = diff * 0.5 / (mu + mv);
      def[u * 2] += dx * corr * mu; def[u * 2 + 1] += dy * corr * mu;
      def[v * 2] -= dx * corr * mv; def[v * 2 + 1] -= dy * corr * mv;
    }
    for (let i = 0; i < def.length / 2; i++) {
      if (!movable(i)) continue;
      def[i * 2] += (anchor[i * 2] - def[i * 2]) * 0.04;
      def[i * 2 + 1] += (anchor[i * 2 + 1] - def[i * 2 + 1]) * 0.04;
    }
  }
  // Unfold pass: flipped triangles are pulled toward their rest shape
  // rigidly fitted to the deformed centroid/rotation. Never dropped.
  for (let pass = 0; pass < 10; pass++) {
    let any = false;
    for (const t of triangles) {
      const idx = [indices[t * 3], indices[t * 3 + 1], indices[t * 3 + 2]];
      const det = (def[idx[1] * 2] - def[idx[0] * 2]) * (def[idx[2] * 2 + 1] - def[idx[0] * 2 + 1]) -
        (def[idx[2] * 2] - def[idx[0] * 2]) * (def[idx[1] * 2 + 1] - def[idx[0] * 2 + 1]);
      const detRest = (restCoords[idx[1] * 2] - restCoords[idx[0] * 2]) * (restCoords[idx[2] * 2 + 1] - restCoords[idx[0] * 2 + 1]) -
        (restCoords[idx[2] * 2] - restCoords[idx[0] * 2]) * (restCoords[idx[1] * 2 + 1] - restCoords[idx[0] * 2 + 1]);
      if (det * detRest > 0) continue;
      any = true;
      const rcx = (restCoords[idx[0] * 2] + restCoords[idx[1] * 2] + restCoords[idx[2] * 2]) / 3;
      const rcy = (restCoords[idx[0] * 2 + 1] + restCoords[idx[1] * 2 + 1] + restCoords[idx[2] * 2 + 1]) / 3;
      const dcx = (def[idx[0] * 2] + def[idx[1] * 2] + def[idx[2] * 2]) / 3;
      const dcy = (def[idx[0] * 2 + 1] + def[idx[1] * 2 + 1] + def[idx[2] * 2 + 1]) / 3;
      // rotation from rest edge 0->1 to deformed edge 0->1
      const rex = restCoords[idx[1] * 2] - restCoords[idx[0] * 2];
      const rey = restCoords[idx[1] * 2 + 1] - restCoords[idx[0] * 2 + 1];
      const dex = def[idx[1] * 2] - def[idx[0] * 2];
      const dey = def[idx[1] * 2 + 1] - def[idx[0] * 2 + 1];
      const ang = Math.atan2(dey, dex) - Math.atan2(rey, rex);
      const c = Math.cos(ang), sn = Math.sin(ang);
      for (const vi of idx) {
        if (!movable(vi)) continue;
        const lx = restCoords[vi * 2] - rcx, ly = restCoords[vi * 2 + 1] - rcy;
        const tx = dcx + lx * c - ly * sn;
        const ty = dcy + lx * sn + ly * c;
        def[vi * 2] += (tx - def[vi * 2]) * 0.55;
        def[vi * 2 + 1] += (ty - def[vi * 2 + 1]) * 0.55;
      }
    }
    if (!any) break;
  }
  let flipped = countFlipped(restCoords, def, indices, triangles);
  if (flipped > flipsBefore) { def.set(before); flipped = flipsBefore; }
  return { flipped };
}

export function countFlipped(
  restCoords: Float32Array, def: Float32Array, indices: ArrayLike<number>, triangles: number[]
): number {
  let flipped = 0;
  for (const t of triangles) {
    const [i0, i1, i2] = [indices[t * 3], indices[t * 3 + 1], indices[t * 3 + 2]];
    const det = (def[i1 * 2] - def[i0 * 2]) * (def[i2 * 2 + 1] - def[i0 * 2 + 1]) -
      (def[i2 * 2] - def[i0 * 2]) * (def[i1 * 2 + 1] - def[i0 * 2 + 1]);
    const detRest = (restCoords[i1 * 2] - restCoords[i0 * 2]) * (restCoords[i2 * 2 + 1] - restCoords[i0 * 2 + 1]) -
      (restCoords[i2 * 2] - restCoords[i0 * 2]) * (restCoords[i1 * 2 + 1] - restCoords[i0 * 2 + 1]);
    if (det * detRest <= 0) flipped++;
  }
  return flipped;
}

function poseBones(opts: ContourMeshOptions, shoulder: number, elbow: number, wrist: number): BoneTransform[] {
  const rotPt = (p: Pt, pivot: Pt, a: number): Pt => {
    const dx = p.x - pivot.x, dy = p.y - pivot.y;
    const c = Math.cos(a), s = Math.sin(a);
    return { x: pivot.x + dx * c - dy * s, y: pivot.y + dx * s + dy * c };
  };
  const eNew = rotPt(opts.elbow, opts.shoulder, shoulder);
  const wNew = rotPt(opts.wrist, opts.elbow, shoulder + elbow);
  // wrist new position: rotate around elbow then translate by elbow motion
  const wMoved = { x: wNew.x + (eNew.x - opts.elbow.x), y: wNew.y + (eNew.y - opts.elbow.y) };
  return [
    { angle: 0, oldPivot: opts.shoulder, newPivot: opts.shoulder },
    { angle: shoulder, oldPivot: opts.shoulder, newPivot: opts.shoulder },
    { angle: shoulder + elbow, oldPivot: opts.elbow, newPivot: eNew },
    { angle: shoulder + elbow + wrist, oldPivot: opts.wrist, newPivot: wMoved },
  ];
}

/** Pre-scan safe joint ranges: largest |angle| with zero flipped triangles after relaxation. */
export function scanJointLimits(mesh: ContourMesh, opts: ContourMeshOptions): ContourMesh['limits'] {
  const def = new Float32Array(mesh.vertexCount * 2);
  const test = (s: number, e: number, w: number) => {
    deformDualQuaternion(mesh.restCoords, mesh.weights, mesh.vertexCount, poseBones(opts, s, e, w), def);
    relaxDeformed(mesh.restCoords, def, mesh.indices, mesh.triangles, 3, mesh.weights);
    return countFlipped(mesh.restCoords, def, mesh.indices, mesh.triangles) === 0;
  };
  const scan = (fn: (a: number) => boolean, max: number): number => {
    let lo = 0, hi = max;
    if (fn(hi)) return hi;
    for (let i = 0; i < 7; i++) {
      const mid = (lo + hi) / 2;
      if (fn(mid)) lo = mid; else hi = mid;
    }
    return lo;
  };
  return {
    shoulder: [-scan((a) => test(-a, 0, 0), 2.9), scan((a) => test(a, 0, 0), 2.9)],
    elbow: [-scan((a) => test(0, -a, 0), 2.6), scan((a) => test(0, a, 0), 2.6)],
    wrist: [-scan((a) => test(0, 0, -a), 1.6), scan((a) => test(0, 0, a), 1.6)],
  };
}

export function clampToLimits(
  angles: { shoulder: number; elbow: number; wrist: number },
  limits: ContourMesh['limits']
) {
  return {
    shoulder: clamp(angles.shoulder, limits.shoulder[0], limits.shoulder[1]),
    elbow: clamp(angles.elbow, limits.elbow[0], limits.elbow[1]),
    wrist: clamp(angles.wrist, limits.wrist[0], limits.wrist[1]),
  };
}

/** Health check for wizard step 5: scan poses, report flipped/stretch/torso drift. */
export function rigHealthCheck(mesh: ContourMesh, opts: ContourMeshOptions) {
  const poses: Array<[string, number, number, number]> = [
    ['抬手', -1.57, 0, 0], ['举高', -2.6, 0.3, 0], ['弯肘', -0.6, 2.1, 0],
    ['挥手', -2.4, 0.5, 0.8], ['叉腰', 0.5, 1.9, 0], ['下垂', 0.2, 0.2, 0],
  ];
  const def = new Float32Array(mesh.vertexCount * 2);
  return poses.map(([name, s, e, w]) => {
    const clamped = clampToLimits({ shoulder: s, elbow: e, wrist: w }, mesh.limits);
    deformDualQuaternion(mesh.restCoords, mesh.weights, mesh.vertexCount,
      poseBones(opts, clamped.shoulder, clamped.elbow, clamped.wrist), def);
    relaxDeformed(mesh.restCoords, def, mesh.indices, mesh.triangles, 4, mesh.weights);
    let torsoDrift = 0;
    for (let i = 0; i < mesh.vertexCount; i++) {
      if (mesh.weights[i * 4] > 0.99) {
        torsoDrift = Math.max(torsoDrift, Math.hypot(
          def[i * 2] - mesh.restCoords[i * 2], def[i * 2 + 1] - mesh.restCoords[i * 2 + 1]));
      }
    }
    return {
      name,
      flipped: countFlipped(mesh.restCoords, def, mesh.indices, mesh.triangles),
      torsoDriftPx: +torsoDrift.toFixed(2),
      clamped: clamped.shoulder !== s || clamped.elbow !== e || clamped.wrist !== w,
    };
  });
}

export function migrateToRigV2(
  joints: Record<string, Pt>, partMaskDataUrl: string,
  limits: Record<string, [number, number]> = {}
): RigV2 {
  return { version: 2, joints, partMaskDataUrl, limits };
}
