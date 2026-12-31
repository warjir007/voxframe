import * as THREE from 'three';
import type { FaceLandmarks, Point2D } from '../core/types';
import {
  FACE_MESH_OVAL_LOOP,
  FACE_MESH_TRIANGLES,
  FACE_MESH_VERTEX_COUNT,
} from '../player/lib/renderer/faceMeshTopology';
import {
  createLandmarkFit,
  DEFAULT_FEATURE_FRACS,
  type FeatureYs,
  type FitReport,
  type LandmarkFit,
  type TargetSurface,
} from './landmarkFit';

export interface FaceFit { scale: number; x: number; y: number; z: number; relief: number }
export const DEFAULT_FIT: FaceFit = { scale: 1, x: 0, y: 0, z: 0, relief: 0.35 };

export interface BuiltFaceMesh {
  mesh: THREE.Mesh;
  /** Drive the 3D jaw Z-recession during speech (0..1), matching headFaceMesh3D.ts. */
  setJawOpen: (openness: number) => void;
  /** Landmark-to-3D-head reprojection accuracy report. */
  fitReport: FitReport;
  /** Measured 3D head silhouette and feature heights used for registration. */
  targetSurface: TargetSurface;
  /** Full landmark mapping used to build the face mesh (for texture projection). */
  landmarkFit: LandmarkFit;
}

const HAIR_NAME_RE = /(^|[_\-\s])(hair|bangs|fringe|ponytail|braid|reconstructedhair|hair-cap|scalp[_\-\s]?hair|wig)([_\-\s]|$|\d)/i;

/** True if an object is a hair cap or reconstructed hairstyle mesh (excluded from face projection). */
export function isHairMesh(obj: THREE.Object3D): boolean {
  let cur: THREE.Object3D | null = obj;
  while (cur) {
    if (cur.userData?.generatedHair === true) return true;
    if (cur.name && HAIR_NAME_RE.test(cur.name)) return true;
    cur = cur.parent;
  }
  return false;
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
  vEdgeAlpha = aEdgeAlpha;
}
`;

const FACE_FRAG_SRC = `
precision mediump float;

uniform sampler2D uHeadTex;
uniform float uIsWire;

varying vec2 vUv;
varying float vEdgeAlpha;
varying float vShade;

void main() {
  if (uIsWire > 0.5) {
    gl_FragColor = vec4(0.18, 0.92, 0.80, 0.85);
    return;
  }
  vec4 col = texture2D(uHeadTex, clamp(vUv, vec2(0.0), vec2(1.0)));
  float alpha = col.a * vEdgeAlpha;
  if (alpha < 0.015) discard;
  gl_FragColor = vec4(col.rgb * vShade, alpha);
}
`;

const INNER_LIP_PAIRS: ReadonlyArray<[number, number]> = [
  [13, 14], [82, 87], [81, 178], [80, 88], [191, 95],
  [312, 317], [311, 402], [310, 318], [415, 324],
];

const PROFILE_ROWS = 96;

/**
 * Sample the actual 3D head mesh (excluding hair, neck & ground discs) to extract
 * tight bounds, symmetric silhouette half-widths, and centreline front-Z relief.
 */
export function analyzeHeadSurface(
  root: THREE.Object3D,
  head: THREE.Object3D | null,
  box: THREE.Box3,
): TargetSurface {
  root.updateMatrixWorld(true);
  const under = new Set<THREE.Object3D>();
  head?.traverse((o) => under.add(o));

  const fallbackSize = box.getSize(new THREE.Vector3());
  const fallbackMid = box.getCenter(new THREE.Vector3());

  const pts: Array<{ x: number; y: number; z: number }> = [];
  const v = new THREE.Vector3();
  root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh || !m.visible || isHairMesh(m) || m.name === 'neck') return;
    if (m.geometry instanceof THREE.CircleGeometry || m.geometry instanceof THREE.PlaneGeometry) return;
    const skinned = o as THREE.SkinnedMesh;
    const pos = m.geometry.attributes.position;
    if (!pos) return;

    if (skinned.isSkinnedMesh && under.size > 0 && m.geometry.attributes.skinIndex && m.geometry.attributes.skinWeight) {
      const si = m.geometry.attributes.skinIndex;
      const sw = m.geometry.attributes.skinWeight;
      const bones = skinned.skeleton.bones;
      for (let i = 0; i < pos.count; i++) {
        let w = 0;
        for (let k = 0; k < 4; k++) {
          const b = bones[si.getComponent(i, k)];
          if (b && under.has(b)) w += sw.getComponent(i, k);
        }
        if (w > 0.55) {
          skinned.getVertexPosition(i, v).applyMatrix4(m.matrixWorld);
          pts.push({ x: v.x, y: v.y, z: v.z });
        }
      }
      return;
    }

    let inHeadTree = false;
    let cur: THREE.Object3D | null = m;
    while (cur) {
      if (under.has(cur)) { inHeadTree = true; break; }
      cur = cur.parent;
    }
    const step = pos.count > 4000 ? Math.ceil(pos.count / 4000) : 1;
    for (let i = 0; i < pos.count; i += step) {
      v.fromBufferAttribute(pos, i).applyMatrix4(m.matrixWorld);
      if (inHeadTree || box.containsPoint(v)) {
        pts.push({ x: v.x, y: v.y, z: v.z });
      }
    }
  });

  if (pts.length < 24) {
    const minY = box.min.y;
    const maxY = box.max.y;
    const h = Math.max(1e-4, maxY - minY);
    const rx = Math.max(1e-4, fallbackSize.x * 0.45);
    const profileRows = Array.from({ length: PROFILE_ROWS }, (_, i) => {
      const t = (i / (PROFILE_ROWS - 1)) * 2 - 1;
      return rx * Math.sqrt(Math.max(0.08, 1 - t * t));
    });
    const featureWorldY: FeatureYs = {
      top: minY + h * DEFAULT_FEATURE_FRACS.top,
      brow: minY + h * DEFAULT_FEATURE_FRACS.brow,
      eye: minY + h * DEFAULT_FEATURE_FRACS.eye,
      nose: minY + h * DEFAULT_FEATURE_FRACS.nose,
      mouth: minY + h * DEFAULT_FEATURE_FRACS.mouth,
      chin: minY + h * DEFAULT_FEATURE_FRACS.chin,
    };
    return {
      minY, maxY,
      centerX: fallbackMid.x,
      centerZ: fallbackMid.z,
      width: fallbackSize.x,
      height: h,
      depth: fallbackSize.z,
      profileRows,
      featureWorldY,
      detected: [],
    };
  }

  let minX = Infinity, maxX = -Infinity;
  let minY = Infinity, maxY = -Infinity;
  let minZ = Infinity, maxZ = -Infinity;
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i];
    if (p.x < minX) minX = p.x; if (p.x > maxX) maxX = p.x;
    if (p.y < minY) minY = p.y; if (p.y > maxY) maxY = p.y;
    if (p.z < minZ) minZ = p.z; if (p.z > maxZ) maxZ = p.z;
  }
  const centerX = (minX + maxX) * 0.5;
  const centerZ = (minZ + maxZ) * 0.5;
  const width = Math.max(1e-4, maxX - minX);
  const height = Math.max(1e-4, maxY - minY);
  const depth = Math.max(1e-4, maxZ - minZ);

  const rowHalfW: number[][] = Array.from({ length: PROFILE_ROWS }, () => []);
  const rowFrontZ = new Float32Array(PROFILE_ROWS).fill(-Infinity);
  const centreBand = width * 0.16;

  for (let i = 0; i < pts.length; i++) {
    const p = pts[i];
    const row = Math.max(0, Math.min(PROFILE_ROWS - 1, Math.round(((p.y - minY) / height) * (PROFILE_ROWS - 1))));
    const dx = Math.abs(p.x - centerX);
    if (p.z > centerZ - depth * 0.18) {
      rowHalfW[row].push(dx);
    }
    if (dx <= centreBand && p.z > rowFrontZ[row]) {
      rowFrontZ[row] = p.z;
    }
  }

  const rawProfile = new Float32Array(PROFILE_ROWS);
  for (let r = 0; r < PROFILE_ROWS; r++) {
    const arr = rowHalfW[r];
    if (arr.length > 0) {
      arr.sort((a, b) => a - b);
      rawProfile[r] = arr[Math.min(arr.length - 1, Math.floor(arr.length * 0.95))];
    }
  }
  let lastValid = -1;
  for (let r = 0; r < PROFILE_ROWS; r++) {
    if (rawProfile[r] > 0) {
      if (lastValid >= 0 && r - lastValid > 1) {
        for (let k = lastValid + 1; k < r; k++) {
          const t = (k - lastValid) / (r - lastValid);
          rawProfile[k] = rawProfile[lastValid] * (1 - t) + rawProfile[r] * t;
        }
      } else if (lastValid === -1) {
        for (let k = 0; k < r; k++) rawProfile[k] = rawProfile[r];
      }
      lastValid = r;
    }
  }
  if (lastValid >= 0 && lastValid < PROFILE_ROWS - 1) {
    for (let k = lastValid + 1; k < PROFILE_ROWS; k++) rawProfile[k] = rawProfile[lastValid];
  }
  const profileRows = new Array<number>(PROFILE_ROWS);
  for (let r = 0; r < PROFILE_ROWS; r++) {
    let sum = 0, cnt = 0;
    for (let d = -2; d <= 2; d++) {
      const k = r + d;
      if (k >= 0 && k < PROFILE_ROWS) { sum += rawProfile[k]; cnt++; }
    }
    profileRows[r] = Math.max(width * 0.08, cnt > 0 ? sum / cnt : width * 0.4);
  }

  const zInterp = new Float32Array(PROFILE_ROWS);
  let zValid = -1;
  for (let r = 0; r < PROFILE_ROWS; r++) {
    if (Number.isFinite(rowFrontZ[r])) {
      zInterp[r] = rowFrontZ[r];
      if (zValid >= 0 && r - zValid > 1) {
        for (let k = zValid + 1; k < r; k++) {
          const t = (k - zValid) / (r - zValid);
          zInterp[k] = zInterp[zValid] * (1 - t) + zInterp[r] * t;
        }
      } else if (zValid === -1) {
        for (let k = 0; k < r; k++) zInterp[k] = zInterp[r];
      }
      zValid = r;
    }
  }
  if (zValid >= 0 && zValid < PROFILE_ROWS - 1) {
    for (let k = zValid + 1; k < PROFILE_ROWS; k++) zInterp[k] = zInterp[zValid];
  }

  const featureWorldY: FeatureYs = {
    top: minY + height * DEFAULT_FEATURE_FRACS.top,
    brow: minY + height * DEFAULT_FEATURE_FRACS.brow,
    eye: minY + height * DEFAULT_FEATURE_FRACS.eye,
    nose: minY + height * DEFAULT_FEATURE_FRACS.nose,
    mouth: minY + height * DEFAULT_FEATURE_FRACS.mouth,
    chin: minY + height * DEFAULT_FEATURE_FRACS.chin,
  };
  const detected: string[] = [];

  if (zValid > 0) {
    const rToY = (r: number) => minY + (r / (PROFILE_ROWS - 1)) * height;
    const findMax = (f0: number, f1: number) => {
      const a = Math.max(0, Math.floor(f0 * (PROFILE_ROWS - 1)));
      const b = Math.min(PROFILE_ROWS - 1, Math.ceil(f1 * (PROFILE_ROWS - 1)));
      let best = a, val = -Infinity;
      for (let r = a; r <= b; r++) if (zInterp[r] > val) { val = zInterp[r]; best = r; }
      return { r: best, z: val };
    };
    const findMin = (f0: number, f1: number) => {
      const a = Math.max(0, Math.floor(f0 * (PROFILE_ROWS - 1)));
      const b = Math.min(PROFILE_ROWS - 1, Math.ceil(f1 * (PROFILE_ROWS - 1)));
      let best = a, val = Infinity;
      for (let r = a; r <= b; r++) if (zInterp[r] < val) { val = zInterp[r]; best = r; }
      return { r: best, z: val };
    };

    const noseCand = findMax(0.26, 0.56);
    const upperRef = findMax(0.56, 0.80);
    const chinRef = findMax(0.04, 0.22);
    const baseline = Math.max(upperRef.z, chinRef.z);
    if (noseCand.z - baseline > depth * 0.055) {
      featureWorldY.nose = rToY(noseCand.r);
      detected.push('nose');
      const eyeCand = findMin(0.45, Math.min(0.68, noseCand.r / (PROFILE_ROWS - 1) + 0.19));
      if (noseCand.z - eyeCand.z > depth * 0.035 && eyeCand.r > noseCand.r + 3) {
        featureWorldY.eye = rToY(eyeCand.r);
        detected.push('eye');
        const browCand = findMax(eyeCand.r / (PROFILE_ROWS - 1) + 0.04, 0.80);
        if (browCand.z - eyeCand.z > depth * 0.015) {
          featureWorldY.brow = rToY(browCand.r);
          detected.push('brow');
        }
      }
      const mouthCand = findMin(0.14, Math.max(0.16, noseCand.r / (PROFILE_ROWS - 1) - 0.05));
      if (noseCand.z - mouthCand.z > depth * 0.04 && mouthCand.r < noseCand.r - 3) {
        featureWorldY.mouth = rToY(mouthCand.r);
        detected.push('mouth');
      }
    }
  }

  return {
    minY, maxY,
    centerX, centerZ,
    width, height, depth,
    profileRows,
    featureWorldY,
    detected,
  };
}

const smoothstep01 = (x: number) => {
  const t = Math.max(0, Math.min(1, x));
  return t * t * (3 - 2 * t);
};

/**
 * Build the refined 3D Face Mesh anchored onto the model's head via landmark registration.
 * Eliminates protruding angular edges by excluding hair from raycasts, wrapping missed
 * perimeter rays onto a smooth head ellipsoid (never a flat cliff ledge), fading surface
 * standoff to zero at the rim, smoothing boundary Z, and softening outer skirt feathering.
 */
export function buildFace(
  verts: number[],
  texture: THREE.Texture,
  root: THREE.Object3D,
  box: THREE.Box3,
  fit: FaceFit,
  head: THREE.Object3D | null = null,
): BuiltFaceMesh {
  ensureRefinedTopology();
  const baseRings = getBaseEdgeRings();
  const midpoints = _refinedMidpoints!;
  const adj = _adjacency!;
  const bLoop = _boundaryLoop72!;
  const refinedTris = _refinedTris!;

  const targetSurface = analyzeHeadSurface(root, head, box);
  const landmarkFit = createLandmarkFit(verts, targetSurface, {
    scale: fit.scale,
    x: fit.x,
    y: fit.y,
  });
  const k = landmarkFit.nominalScale;
  const size = new THREE.Vector3(targetSurface.width, targetSurface.height, targetSurface.depth);
  const midZ = targetSurface.centerZ;
  const midY = (targetSurface.minY + targetSurface.maxY) * 0.5;
  const rx = Math.max(1e-4, targetSurface.width * 0.5);
  const ry = Math.max(1e-4, targetSurface.height * 0.5);
  const rz = Math.max(1e-4, targetSurface.depth * 0.5);

  const targets: THREE.Object3D[] = [];
  root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh || !m.visible || isHairMesh(m) || m.name === 'neck') return;
    if (m.geometry instanceof THREE.CircleGeometry || m.geometry instanceof THREE.PlaneGeometry) return;
    targets.push(o);
  });
  const ray = new THREE.Raycaster();
  const rayOrigin = new THREE.Vector3();
  const back = new THREE.Vector3(0, 0, -1);
  // Subtle standoff used only inside the face centre; smoothly fades to 0 at the rim.
  const eps = size.z * 0.005;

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

  // 2. Project base 468 vertices onto the model's head surface.
  const innerCount = FACE_MESH_VERTEX_COUNT + midpoints.length;
  const ringCount = bLoop.length;
  const totalVerts = innerCount + ringCount;

  const pos = new Float32Array(totalVerts * 3);
  const uv = new Float32Array(totalVerts * 2);
  const edgeAlpha = new Float32Array(totalVerts);
  const outerMix = new Float32Array(totalVerts);

  // Smooth ellipsoid fallback wraps missed/grazing rays snugly around the head curve
  // instead of snapping forward to a flat protruding cliff ledge.
  const ellipsoidZ = (x: number, y: number): number => {
    const nx = (x - targetSurface.centerX) / rx;
    const ny = (y - midY) / ry;
    const r2 = nx * nx + ny * ny;
    return midZ + rz * Math.sqrt(Math.max(0.02, 1 - Math.min(0.98, r2)));
  };

  const projectPoint = (vx: number, vy: number, vz: number, innerWeight: number, outIdx: number) => {
    const mapped = landmarkFit.mapPoint(vx, vy);
    const x = mapped.x;
    const y = mapped.y;
    rayOrigin.set(x, y, midZ + size.z * 1.5);
    ray.set(rayOrigin, back);
    const hit = ray.intersectObjects(targets, false)[0];
    const ellZ = ellipsoidZ(x, y);
    // Reject grazing rear hits or sudden jumps far beyond the smooth skull contour.
    const maxAllowed = ellZ + size.z * 0.14;
    const surface = hit && hit.point.z > midZ - size.z * 0.05 && hit.point.z < maxAllowed
      ? hit.point.z
      : ellZ;
    const rimLift = eps * innerWeight;
    const relief = Math.max(0, vz) * k * fit.relief * innerWeight;
    pos[outIdx * 3] = x;
    pos[outIdx * 3 + 1] = y;
    pos[outIdx * 3 + 2] = surface + rimLift + relief + fit.z * size.z;
    // flipY = false UV space (0,0 = top-left of portrait), matching headFaceMesh3D.ts.
    uv[outIdx * 2] = vx / 1000;
    uv[outIdx * 2 + 1] = vy / 1000;
  };

  for (let i = 0; i < FACE_MESH_VERTEX_COUNT; i++) {
    const ring = baseRings[i];
    const innerWeight = smoothstep01(ring / 3);
    projectPoint(verts[i * 3], verts[i * 3 + 1], smoothZ[i], innerWeight, i);
    // Wide multi-ring feathering removes faceted polygon rim corners.
    edgeAlpha[i] = ring === 0 ? 0.42 : ring === 1 ? 0.82 : ring === 2 ? 0.96 : 1.0;
    outerMix[i] = ring === 0 ? 0.45 : ring === 1 ? 0.12 : 0.0;
  }

  // Smooth outer ring Z across neighbours so no jagged corner spikes survive near the rim.
  const tmpZ = new Float32Array(FACE_MESH_VERTEX_COUNT);
  for (let pass = 0; pass < 2; pass++) {
    for (let i = 0; i < FACE_MESH_VERTEX_COUNT; i++) tmpZ[i] = pos[i * 3 + 2];
    for (let i = 0; i < FACE_MESH_VERTEX_COUNT; i++) {
      if (baseRings[i] > 2) continue;
      const nbrs = adj[i];
      if (!nbrs.length) continue;
      let sum = 0;
      for (let n = 0; n < nbrs.length; n++) sum += tmpZ[nbrs[n]];
      const blend = baseRings[i] === 0 ? 0.55 : baseRings[i] === 1 ? 0.35 : 0.18;
      pos[i * 3 + 2] = tmpZ[i] * (1 - blend) + (sum / nbrs.length) * blend;
    }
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
    const expand = 0.025;
    const sx = (bu + du * expand) * 1000;
    const sy = (bv + dv * expand) * 1000;
    const outId = innerCount + r;
    projectPoint(sx, sy, 0, 0, outId);
    // Tuck outer skirt flush against/slightly behind the rim so it never flares out.
    pos[outId * 3 + 2] = Math.min(pos[outId * 3 + 2], pos[bi * 3 + 2]) - eps * 0.8;
    edgeAlpha[outId] = 0.0;
    outerMix[outId] = 1.0;
  }
  // Smooth the outer skirt Z loop cyclically for a completely rounded perimeter.
  const skirtZ = new Float32Array(ringCount);
  for (let pass = 0; pass < 2; pass++) {
    for (let r = 0; r < ringCount; r++) skirtZ[r] = pos[(innerCount + r) * 3 + 2];
    for (let r = 0; r < ringCount; r++) {
      const prev = skirtZ[(r - 1 + ringCount) % ringCount];
      const next = skirtZ[(r + 1) % ringCount];
      pos[(innerCount + r) * 3 + 2] = prev * 0.25 + skirtZ[r] * 0.5 + next * 0.25;
    }
  }

  // Tighten edge alpha on the outermost inner ring (ring == 0 / oval loop) for crisp jawline clipping.
  for (let i = 0; i < FACE_MESH_VERTEX_COUNT; i++) {
    if (baseRings[i] === 0) {
      // Check if vertex is along the lower jaw / chin (y > chinY - delta)
      const py = verts[i * 3 + 1];
      const chinY = verts[152 * 3 + 1];
      const lipY = verts[13 * 3 + 1];
      if (py > lipY + (chinY - lipY) * 0.45) {
        edgeAlpha[i] = Math.min(edgeAlpha[i], 0.15);
      }
    }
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
      uIsWire: { value: 0 },
    },
    vertexShader: FACE_VERT_SRC,
    fragmentShader: FACE_FRAG_SRC,
    transparent: true,
    depthTest: true,
    depthWrite: false,
    side: THREE.FrontSide,
    toneMapped: false,
  });

  const mesh = new THREE.Mesh(g, mat);
  mesh.renderOrder = 2;

  return {
    mesh,
    setJawOpen: (openness: number) => {
      jawOpenUniform.value = Math.max(0, Math.min(1, openness || 0));
    },
    fitReport: landmarkFit.report,
    targetSurface,
    landmarkFit,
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

