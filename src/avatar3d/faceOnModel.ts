import * as THREE from 'three';
import type { FaceLandmarks, Point2D } from '../core/types';
import {
  sampleDepthMap01,
  type DepthMapRaster,
} from '../player/lib/renderer/depthMap';
import {
  FACE_MESH_OVAL_LOOP,
  FACE_MESH_TRIANGLES,
  FACE_MESH_VERTEX_COUNT,
} from '../player/lib/renderer/faceMeshTopology';

export interface FaceFit { scale: number; x: number; y: number; z: number; relief: number }
export const DEFAULT_FIT: FaceFit = { scale: 1, x: 0, y: 0, z: 0, relief: 0.35 };

export interface BuiltFaceMesh {
  mesh: THREE.Mesh;
  /** Drive the 3D jaw Z-recession during speech (0..1), matching headFaceMesh3D.ts. */
  setJawOpen: (openness: number) => void;
}

export function findBone(root: THREE.Object3D, re: RegExp): THREE.Object3D | null {
  let hit: THREE.Object3D | null = null;
  root.traverse((o) => { if (!hit && (o as THREE.Bone).isBone && re.test(o.name)) hit = o; });
  return hit;
}

export const findHead = (root: THREE.Object3D) =>
  findBone(root, /head(?!.*(top|end|nub))/i) ?? findBone(root, /neck/i);

/** World-space box of the vertices driven by the head bone; top slice of the model as fallback. */
export function headBox(root: THREE.Object3D, head: THREE.Object3D | null): THREE.Box3 {
  const box = new THREE.Box3();
  const v = new THREE.Vector3();
  const under = new Set<THREE.Object3D>();
  head?.traverse((o) => under.add(o));
  root.updateMatrixWorld(true);
  root.traverse((o) => {
    const mesh = o as THREE.SkinnedMesh;
    if (!mesh.isSkinnedMesh) return;
    const { skinIndex, skinWeight, position } = mesh.geometry.attributes;
    for (let i = 0; i < position.count; i++) {
      let w = 0;
      for (let k = 0; k < 4; k++) {
        if (under.has(mesh.skeleton.bones[skinIndex.getComponent(i, k)])) w += skinWeight.getComponent(i, k);
      }
      if (w > 0.6) box.expandByPoint(mesh.getVertexPosition(i, v).applyMatrix4(mesh.matrixWorld));
    }
  });
  if (!box.isEmpty()) return box;
  const all = new THREE.Box3().setFromObject(root);
  const h = all.max.y - all.min.y;
  return new THREE.Box3(
    new THREE.Vector3(-h * 0.06, all.max.y - h * 0.13, all.min.z),
    new THREE.Vector3(h * 0.06, all.max.y, all.max.z),
  );
}

// --- Cached refined topology (same 4x midpoint subdivision & 72-vert boundary loop as headFaceMesh3D.ts) ---
let _refinedTris: Uint16Array | null = null;
let _refinedMidpoints: Array<[number, number, number]> | null = null;
let _adjacency: number[][] | null = null;
let _boundaryLoop72: Uint16Array | null = null;

function ensureRefinedTopology(): void {
  if (_refinedTris) return;
  const edgeMid = new Map<number, number>();
  const midpoints: Array<[number, number, number]> = [];
  const adj: number[][] = Array.from({ length: FACE_MESH_VERTEX_COUNT }, () => []);
  const adjSeen = new Set<number>();

  const midId = (a: number, b: number): number => {
    const u = a < b ? a : b;
    const v = a < b ? b : a;
    const key = u * 512 + v;
    let id = edgeMid.get(key);
    if (id === undefined) {
      id = FACE_MESH_VERTEX_COUNT + midpoints.length;
      edgeMid.set(key, id);
      midpoints.push([u, v, id]);
    }
    if (!adjSeen.has(key)) {
      adjSeen.add(key);
      adj[u].push(v);
      adj[v].push(u);
    }
    return id;
  };

  const tris: number[] = [];
  for (let i = 0; i < FACE_MESH_TRIANGLES.length; i += 3) {
    const a = FACE_MESH_TRIANGLES[i];
    const b = FACE_MESH_TRIANGLES[i + 1];
    const c = FACE_MESH_TRIANGLES[i + 2];
    const ab = midId(a, b);
    const bc = midId(b, c);
    const ca = midId(c, a);
    tris.push(a, ab, ca, ab, b, bc, ca, bc, c, ab, bc, ca);
  }
  _refinedTris = new Uint16Array(tris);
  _refinedMidpoints = midpoints;
  _adjacency = adj;

  const bLoop: number[] = [];
  for (let k = 0; k < FACE_MESH_OVAL_LOOP.length; k++) {
    const a = FACE_MESH_OVAL_LOOP[k];
    const b = FACE_MESH_OVAL_LOOP[(k + 1) % FACE_MESH_OVAL_LOOP.length];
    const u = a < b ? a : b;
    const v = a < b ? b : a;
    const m = edgeMid.get(u * 512 + v);
    bLoop.push(a);
    if (m !== undefined) bLoop.push(m);
  }
  _boundaryLoop72 = new Uint16Array(bLoop);
}

/** Ring distance from the face outline, used to gently weight relief near the perimeter. */
let _baseRingDist: number[] | null = null;
function getBaseEdgeRings(): number[] {
  if (_baseRingDist) return _baseRingDist;
  const ring = new Array<number>(FACE_MESH_VERTEX_COUNT).fill(9);
  FACE_MESH_OVAL_LOOP.forEach((i) => { ring[i] = 0; });
  for (let r = 1; r <= 3; r++) {
    for (let t = 0; t < FACE_MESH_TRIANGLES.length; t += 3) {
      const a = FACE_MESH_TRIANGLES[t];
      const b = FACE_MESH_TRIANGLES[t + 1];
      const c = FACE_MESH_TRIANGLES[t + 2];
      if (ring[a] === r - 1 || ring[b] === r - 1 || ring[c] === r - 1) {
        if (ring[a] > r) ring[a] = r;
        if (ring[b] > r) ring[b] = r;
        if (ring[c] > r) ring[c] = r;
      }
    }
  }
  _baseRingDist = ring;
  return ring;
}

const FACE_VERT_SRC = `
attribute float aEdgeAlpha;
attribute float aOuterMix;
attribute vec3 aTone;
varying vec3 vTone;

uniform float uJawOpen;
uniform vec4 uJaw; // mouthY, chinY, mouthX, halfMouthWidth (in portrait 0..1000 space)
uniform float uJawDepthScale;

varying vec2 vUv;
varying float vEdgeAlpha;
varying float vShade;

void main() {
  vec3 posed = position;

  // Speech jaw depth recession matching headFaceMesh3D.ts: at openness=0 this is
  // strictly zero so rest pose stays pixel-identical to the source portrait.
  float jawH = max(1.0, uJaw.y - uJaw.x);
  float jawBand = smoothstep(uJaw.x, uJaw.x + jawH * 0.35, uv.y * 1000.0) *
    (1.0 - smoothstep(uJaw.y, uJaw.y + jawH * 0.45, uv.y * 1000.0));
  float jawSide = 1.0 - smoothstep(uJaw.w, uJaw.w * 2.2, abs(uv.x * 1000.0 - uJaw.z));
  posed.z -= uJawOpen * jawH * uJawDepthScale * jawBand * jawSide * (1.0 - smoothstep(0.0, 0.65, aOuterMix));

  vec4 mvPos = modelViewMatrix * vec4(posed, 1.0);
  gl_Position = projectionMatrix * mvPos;

  vec3 viewNormal = normalize(normalMatrix * normal);
  vec3 viewDir = normalize(-mvPos.xyz);
  float ndv = abs(dot(viewNormal, viewDir));
  // Gentle grazing falloff blends the cheeks/temples smoothly into the 3D head shell.
  vShade = clamp(0.90 + 0.12 * smoothstep(0.08, 0.72, ndv), 0.88, 1.02);

  vUv = uv;
  vTone = aTone;
  vEdgeAlpha = aEdgeAlpha;
}
`;

const FACE_FRAG_SRC = `
precision mediump float;

uniform sampler2D uHeadTex;

varying vec2 vUv;
varying float vEdgeAlpha;
varying float vShade;
varying vec3 vTone;

void main() {
  vec4 col = texture2D(uHeadTex, clamp(vUv, vec2(0.0), vec2(1.0)));
  float alpha = col.a * vEdgeAlpha;
  if (alpha < 0.015) discard;
  gl_FragColor = vec4(clamp(col.rgb * vShade + vTone, 0.0, 1.0), alpha);
}
`;

const INNER_LIP_PAIRS: ReadonlyArray<[number, number]> = [
  [13, 14], [82, 87], [81, 178], [80, 88], [191, 95],
  [312, 317], [311, 402], [310, 318], [415, 324],
];

/**
 * Build the refined 3D Face Mesh shrink-wrapped onto the model's head (world space).
 * Uses the same topology refinement, Laplacian Z smoothing, lip-seam cohesion,
 * 72-vertex outer feather skirt, and GLSL speech jaw recession as headFaceMesh3D.ts.
 * Expects `texture.flipY = false` so UVs match portrait pixel coordinates 1:1
 * for direct zero-flip `gl.texSubImage2D` dirty-rect uploads.
 */
export function buildFace(
  verts: number[],
  texture: THREE.Texture,
  root: THREE.Object3D,
  box: THREE.Box3,
  fit: FaceFit,
  depthRaster?: DepthMapRaster | null,
): BuiltFaceMesh {
  ensureRefinedTopology();
  const baseRings = getBaseEdgeRings();
  const midpoints = _refinedMidpoints!;
  const adj = _adjacency!;
  const bLoop = _boundaryLoop72!;
  const refinedTris = _refinedTris!;

  const size = box.getSize(new THREE.Vector3());
  const mid = box.getCenter(new THREE.Vector3());
  const left = 234 * 3;
  const right = 454 * 3;
  const top = 10 * 3 + 1;
  const chin = 152 * 3 + 1;
  const k = (size.x * 0.78 * fit.scale) / Math.max(1e-3, Math.abs(verts[right] - verts[left]));
  const cx = (verts[left] + verts[right]) / 2;
  const cy = (verts[top] + verts[chin]) / 2;

  const targets: THREE.Object3D[] = [];
  root.traverse((o) => { if ((o as THREE.Mesh).isMesh) targets.push(o); });
  const ray = new THREE.Raycaster();
  const rayOrigin = new THREE.Vector3();
  const back = new THREE.Vector3(0, 0, -1);
  const eps = size.z * 0.012;

  // 1. Smooth base 468 Z values with Laplacian filter + inner-lip cohesion (same as headFaceMesh3D.ts).
  const baseZ = new Float32Array(FACE_MESH_VERTEX_COUNT);
  const smoothZ = new Float32Array(FACE_MESH_VERTEX_COUNT);
  for (let i = 0; i < FACE_MESH_VERTEX_COUNT; i++) {
    baseZ[i] = verts[i * 3 + 2];
  }
  for (let i = 0; i < FACE_MESH_VERTEX_COUNT; i++) {
    let z = baseZ[i];
    const nbrs = adj[i];
    if (nbrs.length > 0) {
      let sum = 0;
      for (let n = 0; n < nbrs.length; n++) sum += baseZ[nbrs[n]];
      z += 0.16 * (sum / nbrs.length - z);
    }
    smoothZ[i] = z;
  }
  for (let p = 0; p < INNER_LIP_PAIRS.length; p++) {
    const a = INNER_LIP_PAIRS[p][0];
    const b = INNER_LIP_PAIRS[p][1];
    const dx = verts[a * 3] - verts[b * 3];
    const dy = verts[a * 3 + 1] - verts[b * 3 + 1];
    if (dx * dx + dy * dy < 36) {
      const midZ = (smoothZ[a] + smoothZ[b]) * 0.5;
      smoothZ[a] = smoothZ[a] * 0.55 + midZ * 0.45;
      smoothZ[b] = smoothZ[b] * 0.55 + midZ * 0.45;
    }
  }

  // 2. Project base 468 vertices onto the model's head surface with depth map relief.
  const innerCount = FACE_MESH_VERTEX_COUNT + midpoints.length;
  const ringCount = bLoop.length;
  const totalVerts = innerCount + ringCount;

  const pos = new Float32Array(totalVerts * 3);
  const uv = new Float32Array(totalVerts * 2);
  const edgeAlpha = new Float32Array(totalVerts);
  const outerMix = new Float32Array(totalVerts);

  const projectPoint = (vx: number, vy: number, vz: number, innerWeight: number, outIdx: number) => {
    const x = mid.x + (vx - cx) * k + fit.x * size.x;
    const y = mid.y - size.y * 0.08 - (vy - cy) * k + fit.y * size.y;
    rayOrigin.set(x, y, box.max.z + size.z);
    ray.set(rayOrigin, back);
    const hit = ray.intersectObjects(targets, false)[0];
    const surface = hit && hit.point.z > mid.z ? hit.point.z : mid.z + size.z * 0.3;

    let depthOffset = 0;
    if (depthRaster) {
      const d = sampleDepthMap01(depthRaster, vx, vy, 1000, 1000);
      depthOffset = (d - 0.46) * size.z * 0.52 * fit.relief * innerWeight;
    }

    const landmarkRelief = Math.max(0, vz) * k * fit.relief * innerWeight;
    const relief = depthRaster ? depthOffset * 0.72 + landmarkRelief * 0.38 : landmarkRelief;

    pos[outIdx * 3] = x;
    pos[outIdx * 3 + 1] = y;
    pos[outIdx * 3 + 2] = surface + eps + relief + fit.z * size.z;
    // flipY = false UV space (0,0 = top-left of portrait), matching headFaceMesh3D.ts.
    uv[outIdx * 2] = vx / 1000;
    uv[outIdx * 2 + 1] = vy / 1000;
  };

  for (let i = 0; i < FACE_MESH_VERTEX_COUNT; i++) {
    const ring = baseRings[i];
    const innerWeight = Math.min(1, ring / 3);
    projectPoint(verts[i * 3], verts[i * 3 + 1], smoothZ[i], innerWeight, i);
    // Keep inner face solid; feather softly right at the oval rim + outer skirt.
    edgeAlpha[i] = ring === 0 ? 0.45 : ring === 1 ? 0.85 : 1.0;
    outerMix[i] = ring === 0 ? 0.25 : 0.0;
  }

  // 3. Interpolate midpoint vertices onto the smooth head surface (4x mesh density).
  for (let m = 0; m < midpoints.length; m++) {
    const [a, b, id] = midpoints[m];
    const mx = (verts[a * 3] + verts[b * 3]) * 0.5;
    const my = (verts[a * 3 + 1] + verts[b * 3 + 1]) * 0.5;
    const mz = (smoothZ[a] + smoothZ[b]) * 0.5;
    const ringAvg = (Math.min(3, baseRings[a]) + Math.min(3, baseRings[b])) * 0.5;
    const innerWeight = Math.min(1, ringAvg / 3);
    // Midpoints smoothly blend positions + Z from the already-projected endpoints
    // (avoids 1,365 extra raycasts while conforming seamlessly to curved skulls!).
    pos[id * 3] = (pos[a * 3] + pos[b * 3]) * 0.5;
    pos[id * 3 + 1] = (pos[a * 3 + 1] + pos[b * 3 + 1]) * 0.5;
    pos[id * 3 + 2] = (pos[a * 3 + 2] + pos[b * 3 + 2]) * 0.5 + Math.max(0, mz) * k * fit.relief * 0.04 * innerWeight;
    uv[id * 2] = mx / 1000;
    uv[id * 2 + 1] = my / 1000;
    edgeAlpha[id] = (edgeAlpha[a] + edgeAlpha[b]) * 0.5;
    outerMix[id] = (outerMix[a] + outerMix[b]) * 0.5;
  }

  // 4. Add 72-vertex outer feather skirt along the subdivided oval loop (zero T-junctions).
  let ox = 0;
  let oy = 0;
  for (let r = 0; r < ringCount; r++) {
    const bi = bLoop[r];
    ox += uv[bi * 2];
    oy += uv[bi * 2 + 1];
  }
  ox /= ringCount;
  oy /= ringCount;
  for (let r = 0; r < ringCount; r++) {
    const bi = bLoop[r];
    const bu = uv[bi * 2];
    const bv = uv[bi * 2 + 1];
    const du = bu - ox;
    const dv = bv - oy;
    const expand = 0.065;
    const sx = (bu + du * expand) * 1000;
    const sy = (bv + dv * expand) * 1000;
    const outId = innerCount + r;
    projectPoint(sx, sy, 0, 0, outId);
    // Tuck outer skirt slightly behind rim for seamless feathering into the 3D head.
    pos[outId * 3 + 2] -= eps * 0.35;
    edgeAlpha[outId] = 0.0;
    outerMix[outId] = 1.0;
  }

  // 5. Winding-normalized triangle indices (inner subdivided + outer feather skirt).
  const indices: number[] = [];
  const pushTri = (a: number, b: number, c: number) => {
    const ax = pos[a * 3], ay = pos[a * 3 + 1];
    const bx = pos[b * 3], by = pos[b * 3 + 1];
    const cx = pos[c * 3], cy = pos[c * 3 + 1];
    const area = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
    if (area < 0) {
      indices.push(a, c, b);
    } else {
      indices.push(a, b, c);
    }
  };

  for (let i = 0; i < refinedTris.length; i += 3) {
    pushTri(refinedTris[i], refinedTris[i + 1], refinedTris[i + 2]);
  }
  for (let r = 0; r < ringCount; r++) {
    const rNext = (r + 1) % ringCount;
    const a0 = bLoop[r];
    const b0 = bLoop[rNext];
    const a1 = innerCount + r;
    const b1 = innerCount + rNext;
    pushTri(a0, a1, b1);
    pushTri(a0, b1, b0);
  }

  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  g.setAttribute('aEdgeAlpha', new THREE.BufferAttribute(edgeAlpha, 1));
  g.setAttribute('aOuterMix', new THREE.BufferAttribute(outerMix, 1));
  g.setAttribute('aTone', new THREE.BufferAttribute(new Float32Array(totalVerts * 3), 3));
  g.setIndex(indices);
  g.computeVertexNormals();

  // MediaPipe ids: 13 upper inner lip, 152 chin, 61 / 291 mouth corners (0..1000 space).
  const jawUniform = new THREE.Vector4(
    verts[13 * 3 + 1],
    verts[152 * 3 + 1],
    (verts[61 * 3] + verts[291 * 3]) * 0.5,
    Math.abs(verts[291 * 3] - verts[61 * 3]) * 0.5,
  );
  const jawOpenUniform = { value: 0 };

  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uHeadTex: { value: texture },
      uJawOpen: jawOpenUniform,
      uJaw: { value: jawUniform },
      uJawDepthScale: { value: 0.22 * k },
    },
    vertexShader: FACE_VERT_SRC,
    fragmentShader: FACE_FRAG_SRC,
    transparent: true,
    depthTest: true,
    depthWrite: true,
    side: THREE.DoubleSide,
    toneMapped: false,
  });

  const mesh = new THREE.Mesh(g, mat);
  mesh.renderOrder = 2;

  return {
    mesh,
    setJawOpen: (openness: number) => {
      jawOpenUniform.value = Math.max(0, Math.min(1, openness || 0));
    },
  };
}

export function getOrCreateDefaultFaceVerts(landmarks: FaceLandmarks): number[] {
  if (landmarks.headSphere?.meshData?.verts && landmarks.headSphere.meshData.verts.length === 468 * 3) {
    return landmarks.headSphere.meshData.verts;
  }
  const verts = new Array(468 * 3);
  const le = landmarks.leftEye ?? { x: 350, y: 400 };
  const re = landmarks.rightEye ?? { x: 650, y: 400 };
  const mouthL = landmarks.mouthLeft ?? { x: 400, y: 650 };
  const mouthR = landmarks.mouthRight ?? { x: 600, y: 650 };
  const upper = landmarks.upperLip ?? { x: 500, y: 620 };
  const lower = landmarks.lowerLip ?? { x: 500, y: 680 };
  const chin = landmarks.chinBottom ?? { x: 500, y: 850 };
  const top = landmarks.faceTop ?? { x: 500, y: 150 };
  const cx = (le.x + re.x) * 0.5;
  const cy = (le.y + mouthL.y) * 0.5;
  const faceW = Math.max(100, Math.abs(re.x - le.x) * 2.2);
  const faceH = Math.max(100, Math.abs(chin.y - top.y));

  for (let i = 0; i < 468; i++) {
    const angle = (i / 468) * Math.PI * 2;
    const r = (faceW * 0.4) * (0.8 + 0.2 * Math.cos(angle));
    const x = cx + r * Math.cos(angle);
    const y = cy + r * Math.sin(angle);
    const dx = (x - cx) / (faceW * 0.5);
    const dy = (y - cy) / (faceH * 0.5);
    const z = Math.max(0, 120 * (1 - dx * dx - dy * dy * 0.7));
    verts[i * 3] = Math.round(x * 10) / 10;
    verts[i * 3 + 1] = Math.round(y * 10) / 10;
    verts[i * 3 + 2] = Math.round(z * 10) / 10;
  }

  const setPt = (idx: number, pt: Point2D | undefined, depth: number) => {
    if (!pt) return;
    verts[idx * 3] = pt.x;
    verts[idx * 3 + 1] = pt.y;
    verts[idx * 3 + 2] = depth;
  };

  setPt(33, landmarks.leftEyeOuter, 40);
  setPt(133, landmarks.leftEyeInner, 50);
  setPt(362, landmarks.rightEyeInner, 50);
  setPt(263, landmarks.rightEyeOuter, 40);
  setPt(61, mouthL, 30);
  setPt(291, mouthR, 30);
  setPt(13, upper, 35);
  setPt(14, lower, 25);
  setPt(152, chin, 10);
  setPt(10, top, 60);

  return verts;
}

