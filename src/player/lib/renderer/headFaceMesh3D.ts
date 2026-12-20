// True 3D MediaPipe 468-vertex anatomical Face Mesh + layered spring-damped hair renderer.
//
// Unlike a smooth sphere/capsule, this renderer drives the face using the real
// 3D depth relief of the nose bridge, eye sockets, cheekbones, lips, and jawline:
//   - Layer 1 (Back-head / Hair volume): Masked head+hair silhouette following
//     the skull with subtle spring-damped lag (`hairSway`) so hair trails naturally
//     behind turns while the collar and shoulders stay locked.
//   - Layer 2 (Real 468-pt 3D Face Mesh): WebGL depth-buffered anatomical mesh
//     rotated around the cervical neck pivot with soft feathered face-oval edge
//     blending so the protruding nose bridge genuinely occludes the far cheek.

import { DEFAULT_FACEMESH_DEPTH, DEFAULT_HAIR_SWAY } from '../../../core/anchors/headSphere';
import type { HeadFaceMeshData, HeadSphereConfig } from '../../../core/types';
import {
  FACE_MESH_EDGE_ALPHA,
  FACE_MESH_OVAL_INDICES,
  FACE_MESH_SKIN_TRIANGLE_COUNT,
  FACE_MESH_TRIANGLE_COUNT,
  FACE_MESH_TRIANGLES,
  FACE_MESH_VERTEX_COUNT,
} from './faceMeshTopology';
import { smoothstep } from './math';
import type { HeadSphereGeometry } from './headSphere3D';

export interface HeadFaceMeshRenderParams {
  outCtx: CanvasRenderingContext2D;
  headCanvas: HTMLCanvasElement;
  maskTexCanvas: HTMLCanvasElement;
  width: number;
  height: number;
  sphere: HeadSphereGeometry;
  headSphere: HeadSphereConfig;
  meshData: HeadFaceMeshData;
  yaw: number;
  pitch: number;
  roll: number;
  timeSec: number;
  isMiniature: boolean;
  effScale: number;
  showWireframe: boolean;
}

const VERT_SRC = `
attribute vec3 aRest;
attribute float aEdgeAlpha;

uniform vec3 uPivot;
uniform vec2 uViewport;
uniform mat3 uRot;
uniform float uInvCamDist;
uniform float uPerspBlend;
uniform float uMaxDepth;
uniform float uReliefScale;

varying vec2 vUv;
varying float vEdgeAlpha;
varying float vShade;

void main() {
  vec3 worldRest = vec3(aRest.xy, aRest.z * uReliefScale);
  vec3 rel = worldRest - uPivot;
  vec3 rotRel = uRot * rel;
  vec3 world = uPivot + rotRel;

  float denom = max(0.35, 1.0 - world.z * uInvCamDist * uPerspBlend);
  float projX = uPivot.x + (world.x - uPivot.x) / denom;
  float projY = uPivot.y + (world.y - uPivot.y) / denom;

  float ndcX = (projX / uViewport.x) * 2.0 - 1.0;
  float ndcY = 1.0 - (projY / uViewport.y) * 2.0;
  float ndcZ = clamp(-world.z / uMaxDepth, -0.95, 0.95);

  gl_Position = vec4(ndcX, ndcY, ndcZ, 1.0);
  vUv = aRest.xy / uViewport;
  vEdgeAlpha = aEdgeAlpha;

  // Very gentle depth-aware shading on turned far edges so cheekbones read solidly 3D.
  float turnDepth = clamp(rotRel.z / max(40.0, uMaxDepth * 0.28), -1.0, 1.0);
  vShade = 1.0 - max(0.0, -turnDepth) * 0.08 * uPerspBlend;
}
`;

const FRAG_SRC = `
precision mediump float;

uniform sampler2D uHeadTex;
uniform float uIsWire;

varying vec2 vUv;
varying float vEdgeAlpha;
varying float vShade;

void main() {
  if (uIsWire > 0.5) {
    gl_FragColor = vec4(0.18 * 0.55, 0.92 * 0.55, 0.78 * 0.55, 0.55);
    return;
  }
  vec2 uv = clamp(vUv, vec2(0.0), vec2(1.0));
  vec4 col = texture2D(uHeadTex, uv);
  float alpha = col.a * vEdgeAlpha;
  if (alpha < 0.004) discard;
  gl_FragColor = vec4(col.rgb * vShade * alpha, alpha);
}
`;

interface FaceMeshGlState {
  canvas: HTMLCanvasElement;
  gl: WebGLRenderingContext;
  program: WebGLProgram;
  vbo: WebGLBuffer;
  ibo: WebGLBuffer;
  wireIbo: WebGLBuffer;
  triIndexCount: number;
  wireIndexCount: number;
  headTex: WebGLTexture;
  lastHeadW: number;
  lastHeadH: number;
  lastMeshRef: number[] | null;
  lastMeshW: number;
  lastMeshH: number;
  locRest: number;
  locEdgeAlpha: number;
  locPivot: WebGLUniformLocation | null;
  locViewport: WebGLUniformLocation | null;
  locRot: WebGLUniformLocation | null;
  locInvCamDist: WebGLUniformLocation | null;
  locPerspBlend: WebGLUniformLocation | null;
  locMaxDepth: WebGLUniformLocation | null;
  locReliefScale: WebGLUniformLocation | null;
  locHeadTex: WebGLUniformLocation | null;
  locIsWire: WebGLUniformLocation | null;
}

let _glState: FaceMeshGlState | null = null;
let _glUnavailable = false;
let _hairScratchCanvas: HTMLCanvasElement | null = null;
let _hairScratchCtx: CanvasRenderingContext2D | null = null;
let _faceCutoutRef: number[] | null = null;
let _faceCutoutW = 0;
let _faceCutoutH = 0;
let _faceCutoutPts: Array<{ x: number; y: number }> = [];
let _faceCutoutBlur = 4;
const _rotMat3 = new Float32Array(9);
// One midpoint-subdivision pass: 468 base verts + one vert per unique edge
// (~1833 total), 4x triangles. Smoother jaw/cheek silhouette and finer depth
// interpolation when pitching/yawing, at negligible GPU cost.
const MAX_REFINED_VERTS = 2048;
const _vertScratch = new Float32Array(MAX_REFINED_VERTS * 4);
const _triScratch = new Uint16Array(FACE_MESH_TRIANGLE_COUNT * 4 * 3);
const _baseZ = new Float32Array(FACE_MESH_VERTEX_COUNT);
let _refinedTris: Uint16Array | null = null;
let _refinedMidpoints: Array<[number, number, number]> | null = null; // [a, b, midId]
let _adjacency: number[][] | null = null;

function buildRefinedTopology(): void {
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
}

function getInsetFaceCutoutPolygon(
  meshData: HeadFaceMeshData,
  width: number,
  height: number
): { pts: Array<{ x: number; y: number }>; blurPx: number } {
  if (
    _faceCutoutRef === meshData.verts &&
    _faceCutoutW === width &&
    _faceCutoutH === height &&
    _faceCutoutPts.length >= 3
  ) {
    return { pts: _faceCutoutPts, blurPx: _faceCutoutBlur };
  }
  const src = meshData.verts;
  const sx = width / 1000;
  const sy = height / 1000;
  let cx = 0;
  let cy = 0;
  const raw: Array<{ x: number; y: number }> = [];
  for (let i = 0; i < FACE_MESH_OVAL_INDICES.length; i++) {
    const o = FACE_MESH_OVAL_INDICES[i] * 3;
    const x = src[o] * sx;
    const y = src[o + 1] * sy;
    raw.push({ x, y });
    cx += x;
    cy += y;
  }
  if (raw.length >= 3) {
    cx /= raw.length;
    cy /= raw.length;
    let minX = Infinity;
    let maxX = -Infinity;
    // Retain a wide annulus of original photo around the cutout so the mesh
    // rim feather always blends into skin/hair, never into the hollow
    // interior (which revealed the light background patch as white patches
    // beside the jaw when pitching). Widest at the jaw, narrower at crown.
    let ryApprox = 1;
    for (const p of raw) ryApprox = Math.max(ryApprox, Math.abs(p.y - cy));
    const sorted = raw
      .map((p) => {
        const t = Math.max(-1, Math.min(1, (p.y - cy) / ryApprox));
        const inset = 0.82 - 0.06 * Math.max(0, t);
        const ix = cx + (p.x - cx) * inset;
        const iy = cy + (p.y - cy) * inset;
        if (ix < minX) minX = ix;
        if (ix > maxX) maxX = ix;
        return { x: ix, y: iy, a: Math.atan2(p.y - cy, p.x - cx) };
      })
      .sort((u, v) => u.a - v.a)
      .map(({ x, y }) => ({ x, y }));
    _faceCutoutPts = sorted;
    _faceCutoutBlur = Math.max(3, Math.min(10, Math.round((maxX - minX) * 0.045)));
  } else {
    _faceCutoutPts = [];
    _faceCutoutBlur = 4;
  }
  _faceCutoutRef = meshData.verts;
  _faceCutoutW = width;
  _faceCutoutH = height;
  return { pts: _faceCutoutPts, blurPx: _faceCutoutBlur };
}

// Spring-damped secondary motion state for the hair/back-head layer.
const _hairLag = {
  yaw: 0,
  pitch: 0,
  roll: 0,
  t: -1,
  init: false,
};

function compileShader(gl: WebGLRenderingContext, type: number, src: string): WebGLShader | null {
  const s = gl.createShader(type);
  if (!s) return null;
  gl.shaderSource(s, src);
  gl.compileShader(s);
  if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
    gl.deleteShader(s);
    return null;
  }
  return s;
}

function initFaceMeshGl(width: number, height: number): FaceMeshGlState | null {
  if (_glUnavailable) return null;
  if (_glState) {
    if (_glState.gl.isContextLost()) {
      _glState = null;
    } else {
      if (_glState.canvas.width !== width || _glState.canvas.height !== height) {
        _glState.canvas.width = width;
        _glState.canvas.height = height;
        _glState.gl.viewport(0, 0, width, height);
      }
      return _glState;
    }
  }

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const gl = canvas.getContext('webgl', {
    alpha: true,
    premultipliedAlpha: true,
    antialias: true,
    depth: true,
    stencil: false,
    preserveDrawingBuffer: false,
  });
  if (!gl) {
    _glUnavailable = true;
    return null;
  }

  canvas.addEventListener('webglcontextlost', (e) => {
    e.preventDefault();
    _glState = null;
  });
  canvas.addEventListener('webglcontextrestored', () => {
    _glState = null;
  });

  const vs = compileShader(gl, gl.VERTEX_SHADER, VERT_SRC);
  const fs = compileShader(gl, gl.FRAGMENT_SHADER, FRAG_SRC);
  if (!vs || !fs) {
    if (vs) gl.deleteShader(vs);
    if (fs) gl.deleteShader(fs);
    _glUnavailable = true;
    return null;
  }

  const program = gl.createProgram();
  if (!program) {
    gl.deleteShader(vs);
    gl.deleteShader(fs);
    _glUnavailable = true;
    return null;
  }
  gl.attachShader(program, vs);
  gl.attachShader(program, fs);
  gl.linkProgram(program);
  gl.deleteShader(vs);
  gl.deleteShader(fs);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    gl.deleteProgram(program);
    _glUnavailable = true;
    return null;
  }

  const vbo = gl.createBuffer()!;
  gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
  gl.bufferData(gl.ARRAY_BUFFER, _vertScratch.byteLength, gl.DYNAMIC_DRAW);

  const ibo = gl.createBuffer()!;
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ibo);
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, FACE_MESH_TRIANGLES, gl.STATIC_DRAW);

  // Build deduplicated wireframe edge index buffer once from skin triangles.
  const edgeSet = new Set<number>();
  const wireList: number[] = [];
  const wireTriEnd = Math.min(FACE_MESH_TRIANGLES.length, FACE_MESH_SKIN_TRIANGLE_COUNT * 3);
  for (let i = 0; i < wireTriEnd; i += 3) {
    const a = FACE_MESH_TRIANGLES[i];
    const b = FACE_MESH_TRIANGLES[i + 1];
    const c = FACE_MESH_TRIANGLES[i + 2];
    const pairs: Array<[number, number]> = [[a, b], [b, c], [c, a]];
    for (let k = 0; k < 3; k++) {
      const u = pairs[k][0] < pairs[k][1] ? pairs[k][0] : pairs[k][1];
      const v = pairs[k][0] < pairs[k][1] ? pairs[k][1] : pairs[k][0];
      const key = u * 512 + v;
      if (!edgeSet.has(key)) {
        edgeSet.add(key);
        wireList.push(u, v);
      }
    }
  }
  const wireIdx = new Uint16Array(wireList);
  const wireIbo = gl.createBuffer()!;
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, wireIbo);
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, wireIdx, gl.STATIC_DRAW);

  const headTex = gl.createTexture()!;
  gl.bindTexture(gl.TEXTURE_2D, headTex);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);

  gl.useProgram(program);
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, 0);
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, 0);
  gl.viewport(0, 0, width, height);

  _glState = {
    canvas,
    gl,
    program,
    vbo,
    ibo,
    wireIbo,
    triIndexCount: FACE_MESH_TRIANGLES.length,
    wireIndexCount: wireIdx.length,
    headTex,
    lastHeadW: 0,
    lastHeadH: 0,
    lastMeshRef: null,
    lastMeshW: 0,
    lastMeshH: 0,
    locRest: gl.getAttribLocation(program, 'aRest'),
    locEdgeAlpha: gl.getAttribLocation(program, 'aEdgeAlpha'),
    locPivot: gl.getUniformLocation(program, 'uPivot'),
    locViewport: gl.getUniformLocation(program, 'uViewport'),
    locRot: gl.getUniformLocation(program, 'uRot'),
    locInvCamDist: gl.getUniformLocation(program, 'uInvCamDist'),
    locPerspBlend: gl.getUniformLocation(program, 'uPerspBlend'),
    locMaxDepth: gl.getUniformLocation(program, 'uMaxDepth'),
    locReliefScale: gl.getUniformLocation(program, 'uReliefScale'),
    locHeadTex: gl.getUniformLocation(program, 'uHeadTex'),
    locIsWire: gl.getUniformLocation(program, 'uIsWire'),
  };
  return _glState;
}

function fillRotMat3(yaw: number, pitch: number, roll: number, out: Float32Array): void {
  const cy = Math.cos(yaw);
  const sy = Math.sin(yaw);
  const cp = Math.cos(pitch);
  const sp = Math.sin(pitch);
  const cr = Math.cos(roll);
  const sr = Math.sin(roll);
  out[0] = cr * cy - sr * sp * sy;
  out[1] = sr * cy + cr * sp * sy;
  out[2] = -cp * sy;
  out[3] = -sr * cp;
  out[4] = cr * cp;
  out[5] = sp;
  out[6] = cr * sy + sr * sp * cy;
  out[7] = sr * sy - cr * sp * cy;
  out[8] = cp * cy;
}

function updateHairLag(
  yaw: number,
  pitch: number,
  roll: number,
  timeSec: number,
  hairSway: number
) {
  const s = _hairLag;
  if (!s.init || !Number.isFinite(timeSec)) {
    s.yaw = yaw; s.pitch = pitch; s.roll = roll; s.t = timeSec; s.init = true;
    return s;
  }
  const dt = timeSec - s.t;
  if (Math.abs(dt) <= 0.0005) return s;
  if (dt < -0.0005 || dt > 0.5 || hairSway <= 0.01) {
    s.yaw = yaw; s.pitch = pitch; s.roll = roll; s.t = timeSec;
    return s;
  }
  const tau = 0.055 + hairSway * 0.14;
  const a = 1 - Math.exp(-dt / tau);
  s.yaw += (yaw - s.yaw) * a;
  s.pitch += (pitch - s.pitch) * a;
  s.roll += (roll - s.roll) * a;
  s.t = timeSec;
  return s;
}

function uploadMeshGeometry(
  state: FaceMeshGlState,
  meshData: HeadFaceMeshData,
  width: number,
  height: number
): void {
  const { gl } = state;
  const src = meshData.verts;
  const sx = width / 1000;
  const sy = height / 1000;
  const sz = (width + height) * 0.5 / 1000;
  buildRefinedTopology();

  // Rim alpha remap: the authored 0 / 0.72 feather made the whole jaw rim a
  // wide translucent band; whatever sat underneath showed through (white
  // patches beside the jaw on light backgrounds when pitching). Keep a
  // short feather for seam blending, but mostly opaque.
  const remapAlpha = (a: number) => (a <= 0 ? 0.42 : a < 1 ? 0.9 : 1);

  for (let i = 0; i < FACE_MESH_VERTEX_COUNT; i++) {
    const o = i * 3;
    _vertScratch[i * 4] = src[o] * sx;
    _vertScratch[i * 4 + 1] = src[o + 1] * sy;
    _baseZ[i] = src[o + 2] * sz;
    _vertScratch[i * 4 + 3] = remapAlpha(FACE_MESH_EDGE_ALPHA[i]);
  }
  // Gentle depth Laplacian on interior verts only: removes MediaPipe depth
  // noise faceting on cheeks/jaw without moving the silhouette or features.
  const adj = _adjacency!;
  for (let i = 0; i < FACE_MESH_VERTEX_COUNT; i++) {
    let z = _baseZ[i];
    if (FACE_MESH_EDGE_ALPHA[i] >= 1 && adj[i].length > 0) {
      let sum = 0;
      for (const j of adj[i]) sum += _baseZ[j];
      z += 0.18 * (sum / adj[i].length - z);
    }
    _vertScratch[i * 4 + 2] = z;
  }
  // Midpoint verts: position/alpha averaged (UV derives from rest XY in the
  // shader, so texture mapping stays exact; no swimming).
  for (const [a, b, id] of _refinedMidpoints!) {
    _vertScratch[id * 4] = (_vertScratch[a * 4] + _vertScratch[b * 4]) * 0.5;
    _vertScratch[id * 4 + 1] = (_vertScratch[a * 4 + 1] + _vertScratch[b * 4 + 1]) * 0.5;
    _vertScratch[id * 4 + 2] = (_vertScratch[a * 4 + 2] + _vertScratch[b * 4 + 2]) * 0.5;
    _vertScratch[id * 4 + 3] = (_vertScratch[a * 4 + 3] + _vertScratch[b * 4 + 3]) * 0.5;
  }
  gl.bindBuffer(gl.ARRAY_BUFFER, state.vbo);
  gl.bufferSubData(gl.ARRAY_BUFFER, 0, _vertScratch);

  // Normalize triangle winding so every front-facing triangle is CCW in WebGL NDC
  // (canvas +Y down flips to GL -Y, so CCW in GL corresponds to negative 2D signed area).
  const refined = _refinedTris!;
  for (let i = 0; i < refined.length; i += 3) {
    const a = refined[i];
    const b = refined[i + 1];
    const c = refined[i + 2];
    const ax = _vertScratch[a * 4];
    const ay = _vertScratch[a * 4 + 1];
    const bx = _vertScratch[b * 4];
    const by = _vertScratch[b * 4 + 1];
    const cx = _vertScratch[c * 4];
    const cy = _vertScratch[c * 4 + 1];
    const area = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
    _triScratch[i] = a;
    if (area > 0) {
      _triScratch[i + 1] = c;
      _triScratch[i + 2] = b;
    } else {
      _triScratch[i + 1] = b;
      _triScratch[i + 2] = c;
    }
  }
  state.triIndexCount = refined.length;
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, state.ibo);
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, _triScratch.subarray(0, refined.length), gl.STATIC_DRAW);

  state.lastMeshRef = meshData.verts;
  state.lastMeshW = width;
  state.lastMeshH = height;
}

// --- Skin underlay -------------------------------------------------------
// A skin-toned copy of the projected face oval drawn under the hair layer
// and mesh. Any residual gap at the jaw/forehead rim (feather band, hair
// annulus mismatch during pitch) then reveals skin/neck tones instead of
// the light background patch — the white patches beside the jaw.
let _underlayRef: number[] | null = null;
let _underlayW = 0;
let _underlayH = 0;
let _underlayTop: [number, number, number] = [214, 178, 152];
let _underlayBottom: [number, number, number] = [196, 156, 128];
const rgba = (c: [number, number, number], a: number, k = 1) =>
  `rgba(${Math.round(c[0] * k)},${Math.round(c[1] * k)},${Math.round(c[2] * k)},${a})`;
let _ovalRest: Array<{ x: number; y: number; z: number }> = [];
let _ovalCx = 0;
let _ovalCy = 0;

function refreshUnderlayCache(
  headCanvas: HTMLCanvasElement,
  meshData: HeadFaceMeshData,
  width: number,
  height: number
): void {
  if (_underlayRef === meshData.verts && _underlayW === width && _underlayH === height) return;
  _underlayRef = meshData.verts;
  _underlayW = width;
  _underlayH = height;
  const src = meshData.verts;
  const sx = width / 1000;
  const sy = height / 1000;
  const sz = (width + height) * 0.5 / 1000;
  _ovalRest = [];
  _ovalCx = 0;
  _ovalCy = 0;
  for (const idx of FACE_MESH_OVAL_INDICES) {
    const o = idx * 3;
    const pt = { x: src[o] * sx, y: src[o + 1] * sy, z: src[o + 2] * sz };
    _ovalRest.push(pt);
    _ovalCx += pt.x;
    _ovalCy += pt.y;
  }
  _ovalCx /= _ovalRest.length;
  _ovalCy /= _ovalRest.length;
  _ovalRest.sort(
    (a, b) => Math.atan2(a.y - _ovalCy, a.x - _ovalCx) - Math.atan2(b.y - _ovalCy, b.x - _ovalCx)
  );
  // Sample skin tones from just inside the jaw and forehead of the photo.
  try {
    const ctx = headCanvas.getContext('2d');
    if (!ctx) return;
    const sample = (fx: number, fy: number) => {
      const x = Math.max(0, Math.min(width - 1, Math.round(fx)));
      const y = Math.max(0, Math.min(height - 1, Math.round(fy)));
      const d = ctx.getImageData(x, y, 1, 1).data;
      return [d[0], d[1], d[2]] as const;
    };
    const mix = (pts: Array<readonly [number, number, number]>, k: number) => {
      const usable = pts.filter(([r, g, b]) => !(r > 242 && g > 242 && b > 242));
      const list = usable.length ? usable : pts;
      const r = list.reduce((a, c) => a + c[0], 0) / list.length;
      const g = list.reduce((a, c) => a + c[1], 0) / list.length;
      const b = list.reduce((a, c) => a + c[2], 0) / list.length;
      return [r * k, g * k, b * k] as [number, number, number];
    };
    const jawPts = _ovalRest
      .filter((pt) => pt.y > _ovalCy)
      .map((pt) => sample(_ovalCx + (pt.x - _ovalCx) * 0.82, _ovalCy + (pt.y - _ovalCy) * 0.82));
    const browPts = _ovalRest
      .filter((pt) => pt.y < _ovalCy)
      .map((pt) => sample(_ovalCx + (pt.x - _ovalCx) * 0.8, _ovalCy + (pt.y - _ovalCy) * 0.8));
    if (jawPts.length) _underlayBottom = mix(jawPts, 0.94);
    if (browPts.length) _underlayTop = mix(browPts, 0.97);
  } catch {
    // Keep defaults; underlay still prevents white show-through.
  }
}

function drawSkinUnderlay(
  outCtx: CanvasRenderingContext2D,
  headCanvas: HTMLCanvasElement,
  meshData: HeadFaceMeshData,
  sphere: HeadSphereGeometry,
  yaw: number,
  pitch: number,
  roll: number,
  reliefScale: number,
  width: number,
  height: number,
  isMiniature: boolean,
  effScale: number
): void {
  refreshUnderlayCache(headCanvas, meshData, width, height);
  if (_ovalRest.length < 3) return;
  const rot = new Float32Array(9);
  fillRotMat3(yaw, pitch, roll, rot);
  const pivotX = sphere.pivotX;
  const pivotY = sphere.pivotY;
  const pivotZ = -sphere.rz * 0.42;
  const invCamDist = 1.0 / (Math.max(width, height) * 2.35);
  const poseMag = Math.hypot(yaw, pitch);
  const perspBlend = smoothstep(0.0, 0.045, poseMag);
  const project = (x: number, y: number, z: number) => {
    const rx = x - pivotX;
    const ry = y - pivotY;
    const rz = z * reliefScale - pivotZ;
    const wx = pivotX + rot[0] * rx + rot[3] * ry + rot[6] * rz;
    const wy = pivotY + rot[1] * rx + rot[4] * ry + rot[7] * rz;
    const wz = pivotZ + rot[2] * rx + rot[5] * ry + rot[8] * rz;
    const denom = Math.max(0.35, 1.0 - wz * invCamDist * perspBlend);
    return {
      x: pivotX + (wx - pivotX) / denom,
      y: pivotY + (wy - pivotY) / denom,
    };
  };
  const center = project(_ovalCx, _ovalCy, 0);
  const pts = _ovalRest.map((pt) => {
    const q = project(pt.x, pt.y, pt.z);
    // Slight expansion so the underlay always extends past the mesh rim.
    return {
      x: center.x + (q.x - center.x) * 1.025,
      y: center.y + (q.y - center.y) * 1.025 + (q.y > center.y ? 3 : 0),
    };
  });
  let minY = Infinity;
  let maxY = -Infinity;
  for (const q of pts) {
    if (q.y < minY) minY = q.y;
    if (q.y > maxY) maxY = q.y;
  }
  outCtx.save();
  if (isMiniature) {
    outCtx.beginPath();
    outCtx.roundRect(0, 0, width, height, Math.max(16, Math.round(36 * effScale)));
    outCtx.clip();
  }
  outCtx.filter = 'blur(6px)';
  // Neck skirt: when pitching down (chin rises) the oval underlay rises with
  // the mesh and would expose the background beside the jaw/neck junction.
  // Anchor a skin trapezoid from the jaw arc down to a near-stationary neck
  // base so that junction is always skin-toned.
  let rxFace = 1;
  let ryFace = 1;
  for (const pt of _ovalRest) {
    rxFace = Math.max(rxFace, Math.abs(pt.x - _ovalCx));
    ryFace = Math.max(ryFace, Math.abs(pt.y - _ovalCy));
  }
  const jawL = project(_ovalCx - rxFace * 0.92, _ovalCy + ryFace * 0.45, 0);
  const jawR = project(_ovalCx + rxFace * 0.92, _ovalCy + ryFace * 0.45, 0);
  const neckBaseY = _ovalCy + ryFace * 1.38;
  const neckL = { x: _ovalCx - rxFace * 0.4 + (center.x - _ovalCx) * 0.2, y: neckBaseY };
  const neckR = { x: _ovalCx + rxFace * 0.4 + (center.x - _ovalCx) * 0.2, y: neckBaseY };
  const neckGrad = outCtx.createLinearGradient(0, Math.min(jawL.y, jawR.y), 0, neckBaseY);
  neckGrad.addColorStop(0, rgba(_underlayBottom, 0.96, 0.9));
  neckGrad.addColorStop(0.55, rgba(_underlayBottom, 0.85, 0.84));
  neckGrad.addColorStop(1, rgba(_underlayBottom, 0, 0.8));
  outCtx.fillStyle = neckGrad;
  outCtx.beginPath();
  outCtx.moveTo(jawL.x, jawL.y);
  outCtx.lineTo(jawR.x, jawR.y);
  outCtx.lineTo(neckR.x, neckR.y);
  outCtx.lineTo(neckL.x, neckL.y);
  outCtx.closePath();
  outCtx.fill();
  // Crown skirt: pitching down drops the mesh forehead away from the
  // hairline; anchor a fading skin trapezoid up to the stationary crown.
  const browL = project(_ovalCx - rxFace * 0.85, _ovalCy - ryFace * 0.55, 0);
  const browR = project(_ovalCx + rxFace * 0.85, _ovalCy - ryFace * 0.55, 0);
  const crownY = _ovalCy - ryFace * 1.3;
  const crownGrad = outCtx.createLinearGradient(0, crownY, 0, Math.max(browL.y, browR.y));
  crownGrad.addColorStop(0, rgba(_underlayTop, 0, 0.85));
  crownGrad.addColorStop(0.5, rgba(_underlayTop, 0.8, 0.92));
  crownGrad.addColorStop(1, rgba(_underlayTop, 0.96, 0.97));
  outCtx.fillStyle = crownGrad;
  outCtx.beginPath();
  outCtx.moveTo(browL.x, browL.y);
  outCtx.lineTo(browR.x, browR.y);
  outCtx.lineTo(_ovalCx + rxFace * 0.55 + (center.x - _ovalCx) * 0.2, crownY);
  outCtx.lineTo(_ovalCx - rxFace * 0.55 + (center.x - _ovalCx) * 0.2, crownY);
  outCtx.closePath();
  outCtx.fill();
  const grad = outCtx.createLinearGradient(0, minY, 0, maxY);
  grad.addColorStop(0, rgba(_underlayTop, 1));
  grad.addColorStop(1, rgba(_underlayBottom, 1, 0.92));
  outCtx.fillStyle = grad;
  outCtx.beginPath();
  outCtx.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < pts.length; i++) outCtx.lineTo(pts[i].x, pts[i].y);
  outCtx.closePath();
  outCtx.fill();
  outCtx.restore();
}

/**
 * Render the layered real 3D Face Mesh:
 *   1. Masked back-head & hair layer with damped follow-through sway on `outCtx`,
 *   2. Real 468-vertex WebGL 3D relief Face Mesh with depth occlusion on top.
 */
export function renderHeadFaceMesh3D(params: HeadFaceMeshRenderParams): void {
  const {
    outCtx,
    headCanvas,
    maskTexCanvas,
    width,
    height,
    sphere,
    headSphere,
    meshData,
    yaw,
    pitch,
    roll,
    timeSec,
    isMiniature,
    effScale,
    showWireframe,
  } = params;

  const hairSway = Math.max(0, Math.min(1.5, headSphere.hairSway ?? DEFAULT_HAIR_SWAY));
  const reliefScale = Math.max(0.3, Math.min(1.8, headSphere.meshDepthScale ?? DEFAULT_FACEMESH_DEPTH));
  const lag = updateHairLag(yaw, pitch, roll, timeSec, hairSway);

  // Layer 0: skin underlay (jaw/forehead gap insurance, see drawSkinUnderlay).
  drawSkinUnderlay(outCtx, headCanvas, meshData, sphere, yaw, pitch, roll, reliefScale, width, height, isMiniature, effScale);

  // Layer 1: Masked hair & back-head volume layer with subtle parallax & damped lag.
  if (!_hairScratchCanvas) {
    _hairScratchCanvas = document.createElement('canvas');
    _hairScratchCtx = _hairScratchCanvas.getContext('2d');
  }
  if (_hairScratchCanvas.width !== width || _hairScratchCanvas.height !== height) {
    _hairScratchCanvas.width = width;
    _hairScratchCanvas.height = height;
    _hairScratchCtx = _hairScratchCanvas.getContext('2d');
  }
  if (_hairScratchCtx) {
    _hairScratchCtx.clearRect(0, 0, width, height);
    _hairScratchCtx.globalCompositeOperation = 'source-over';
    _hairScratchCtx.drawImage(headCanvas, 0, 0, width, height);
    _hairScratchCtx.globalCompositeOperation = 'destination-in';
    _hairScratchCtx.drawImage(maskTexCanvas, 0, 0, width, height);

    // Erase the interior facial features (eyes/brows/nose/mouth) from the back hair/head
    // layer so a duplicate 2D face can never peek out behind the turned 3D Face Mesh.
    const cutout = getInsetFaceCutoutPolygon(meshData, width, height);
    if (cutout.pts.length >= 3) {
      _hairScratchCtx.save();
      _hairScratchCtx.globalCompositeOperation = 'destination-out';
      _hairScratchCtx.filter = `blur(${cutout.blurPx}px)`;
      _hairScratchCtx.fillStyle = '#000';
      _hairScratchCtx.beginPath();
      _hairScratchCtx.moveTo(cutout.pts[0].x, cutout.pts[0].y);
      for (let i = 1; i < cutout.pts.length; i++) {
        _hairScratchCtx.lineTo(cutout.pts[i].x, cutout.pts[i].y);
      }
      _hairScratchCtx.closePath();
      _hairScratchCtx.fill();
      _hairScratchCtx.restore();
    }
    _hairScratchCtx.globalCompositeOperation = 'source-over';

    // Clamp spring-damped hair inertia relative to the 3D skull so it feels organic
    // without ever splitting away from the Face Mesh seam.
    const clampLag = (cur: number, target: number, maxDiff: number) =>
      cur + Math.max(-maxDiff, Math.min(maxDiff, target - cur));
    const hairYaw = clampLag(yaw, yaw * 0.86 + lag.yaw * 0.14, 0.08);
    const hairPitch = clampLag(pitch, pitch * 0.92 + lag.pitch * 0.08, 0.07);
    const hairRoll = clampLag(roll, roll * 0.8 + lag.roll * 0.2, 0.07);

    // True back-of-head parallax matching the WebGL cervical pivot depth (-0.42 * rz).
    const pivotDepth = Math.abs(sphere.rz * 0.42);
    const shiftX = Math.sin(hairYaw) * pivotDepth * 0.42;
    // Same direction as the mesh jaw travel (pitch+ drops the chin);
    // the previous opposite sign opened the white gap beside the jaw.
    const shiftY = Math.sin(hairPitch) * pivotDepth * 0.55;
    const scaleX = Math.max(0.88, Math.cos(hairYaw * 0.58));
    const scaleY = Math.max(0.9, Math.cos(hairPitch * 0.52));

    outCtx.save();
    if (isMiniature) {
      outCtx.beginPath();
      outCtx.roundRect(0, 0, width, height, Math.max(16, Math.round(36 * effScale)));
      outCtx.clip();
    }
    outCtx.translate(sphere.pivotX + shiftX, sphere.pivotY + shiftY);
    outCtx.rotate(hairRoll);
    outCtx.scale(scaleX, scaleY);
    outCtx.translate(-sphere.pivotX, -sphere.pivotY);
    outCtx.drawImage(_hairScratchCanvas, 0, 0, width, height);
    outCtx.restore();
  }

  // Layer 2: Real WebGL depth-buffered 468-vertex 3D facial relief mesh.
  const state = initFaceMeshGl(width, height);
  if (!state) return;

  if (
    state.lastMeshRef !== meshData.verts ||
    state.lastMeshW !== width ||
    state.lastMeshH !== height
  ) {
    uploadMeshGeometry(state, meshData, width, height);
  }

  const { gl } = state;
  gl.useProgram(state.program);

  gl.activeTexture(gl.TEXTURE0);
  gl.bindTexture(gl.TEXTURE_2D, state.headTex);
  if (state.lastHeadW !== width || state.lastHeadH !== height) {
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, headCanvas);
    state.lastHeadW = width;
    state.lastHeadH = height;
  } else {
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RGBA, gl.UNSIGNED_BYTE, headCanvas);
  }
  gl.uniform1i(state.locHeadTex, 0);

  fillRotMat3(yaw, pitch, roll, _rotMat3);
  const poseMag = Math.hypot(yaw, pitch);
  const perspBlend = smoothstep(0.0, 0.045, poseMag);
  const invCamDist = 1.0 / (Math.max(width, height) * 2.35);
  const maxDepth = Math.max(sphere.rx, sphere.ry, sphere.rz) * 4.2;

  gl.uniform3f(state.locPivot, sphere.pivotX, sphere.pivotY, -sphere.rz * 0.42);
  gl.uniform2f(state.locViewport, width, height);
  gl.uniformMatrix3fv(state.locRot, false, _rotMat3);
  gl.uniform1f(state.locInvCamDist, invCamDist);
  gl.uniform1f(state.locPerspBlend, perspBlend);
  gl.uniform1f(state.locMaxDepth, maxDepth);
  gl.uniform1f(state.locReliefScale, reliefScale);

  gl.bindBuffer(gl.ARRAY_BUFFER, state.vbo);
  const strideBytes = 4 * 4;
  if (state.locRest >= 0) {
    gl.enableVertexAttribArray(state.locRest);
    gl.vertexAttribPointer(state.locRest, 3, gl.FLOAT, false, strideBytes, 0);
  }
  if (state.locEdgeAlpha >= 0) {
    gl.enableVertexAttribArray(state.locEdgeAlpha);
    gl.vertexAttribPointer(state.locEdgeAlpha, 1, gl.FLOAT, false, strideBytes, 3 * 4);
  }

  gl.clearColor(0, 0, 0, 0);
  gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
  gl.enable(gl.DEPTH_TEST);
  gl.depthFunc(gl.LESS);
  gl.enable(gl.CULL_FACE);
  gl.cullFace(gl.BACK);
  gl.enable(gl.BLEND);
  gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

  gl.uniform1f(state.locIsWire, 0.0);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, state.ibo);
  gl.drawElements(gl.TRIANGLES, state.triIndexCount, gl.UNSIGNED_SHORT, 0);

  if (showWireframe) {
    gl.depthFunc(gl.LEQUAL);
    gl.uniform1f(state.locIsWire, 1.0);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, state.wireIbo);
    gl.drawElements(gl.LINES, state.wireIndexCount, gl.UNSIGNED_SHORT, 0);
  }

  outCtx.save();
  if (isMiniature) {
    const cornerR = Math.max(16, Math.round(36 * effScale));
    outCtx.beginPath();
    outCtx.roundRect(0, 0, width, height, cornerR);
    outCtx.clip();
  }
  outCtx.drawImage(state.canvas, 0, 0, width, height);
  outCtx.restore();
}
