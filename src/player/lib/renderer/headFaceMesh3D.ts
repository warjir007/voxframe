// True 3D MediaPipe 468-vertex anatomical Face Mesh + full-head cranium/temple/ear/crown
// dome extension renderer (single unified WebGL 3D pass — zero duplicate ghost layers).
//
// Features:
//   - Seamless 3-ring outer dome wrapping forehead up to crown hair, temples, ears,
//     and jawline up to the fitted HeadSphere envelope (zero T-junctions against
//     the subdivided 468-pt facial relief mesh).
//   - Unified hardware depth-buffered 3D WebGL mesh rotated around a single clear
//     anatomical pivot (`uPivot`) with perspective centered on the skull (`uProjCenter`),
//     plus optional subtle 3D inertial flex on the upper crown hair tips (`uHairRot`).

import { DEFAULT_FACEMESH_DEPTH, DEFAULT_HAIR_SWAY } from '../../../core/anchors/headSphere';
import { getParamValue } from '../../../core/params/tuningStore';
import type { HeadFaceMeshData, HeadSphereConfig } from '../../../core/types';
import {
  FACE_MESH_OVAL_LOOP,
  FACE_MESH_SKIN_TRIANGLE_COUNT,
  FACE_MESH_TRIANGLE_COUNT,
  FACE_MESH_TRIANGLES,
  FACE_MESH_VERTEX_COUNT,
} from './faceMeshTopology';
import { drawHeadPivotCrosshair, type HeadSphereGeometry } from './headSphere3D';
import { stepHairSpring, type HairSpringState } from './hairSystem3D';

export interface HeadFaceMeshRenderParams {
  outCtx: CanvasRenderingContext2D;
  headCanvas: HTMLCanvasElement;
  maskTexCanvas: HTMLCanvasElement;
  maskVersion?: number;
  hairFieldCanvas?: HTMLCanvasElement | null;
  hairFieldVersion?: number;
  depthMapCanvas?: HTMLCanvasElement | null;
  depthMapVersion?: number;
  depthMapStrength?: number;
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
  wireOnly?: boolean;
  /** Rest-pose portrait + neck bounds: when given, a neck is welded to the jaw line. */
  neck?: { source: HTMLCanvasElement; edgeL: number; edgeR: number; collarY: number; faceH: number } | null;
}

const VERT_SRC = `
attribute vec3 aRest;
attribute float aEdgeAlpha;
attribute float aOuterMix;
attribute float aFollow; // 1 = rigid with head, 0 = locked to the photo (neck only)

uniform vec3 uPivot;
uniform vec2 uProjCenter;
uniform vec2 uViewport;
uniform mat3 uRot;
uniform mat3 uHairRot;
uniform mat3 uHairHangRot;
uniform sampler2D uHairFieldTex;
uniform float uHasHairField;
uniform float uHairVolDepth;
uniform sampler2D uDepthTex;
uniform float uHasDepthTex;
uniform float uDepthStrength;
uniform float uDepthVolScale;
uniform float uInvCamDist;
uniform float uMaxDepth;
uniform float uReliefScale;
uniform float uPoseMag;
uniform float uHairSwayWeight;
uniform float uCrownCutY;
uniform float uJawHangY;
uniform float uNeckCenterX;
uniform float uJawHalfW;

varying vec2 vUv;
varying float vEdgeAlpha;
varying float vOuterMix;
varying float vShade;
varying float vHairVol;

void main() {
  vec2 restUv = clamp(aRest.xy / uViewport, vec2(0.0), vec2(1.0));

  // Sample packed 96×96 hair solver field (R=tangentX, G=tangentY, B=coherence, A=volumeDepth).
  float hairCoh = 0.0;
  float hairVol = 0.0;
  vec2 strandT = vec2(0.0, 1.0);
  if (uHasHairField > 0.5) {
    vec4 hf = texture2D(uHairFieldTex, restUv);
    vec2 rawT = hf.rg * 2.0 - 1.0;
    float tLen = length(rawT);
    if (tLen > 0.05) strandT = rawT / tLen;
    hairCoh = hf.b;
    hairVol = hf.a;
  }

  // Optional browser-side Depth Anything V2 map (0 = far, 1 = near).
  // Strictly masked to outer head/hair/temple/ear dome (smoothstep(0.12, 0.92, aOuterMix))
  // so inner 468-pt face & mouth mesh Z stays 100.00% untouched (zero lip-sync impact).
  float depthOuterMask = smoothstep(0.12, 0.92, aOuterMix);
  float depthVal = 0.52;
  float depthOffset = 0.0;
  if (uHasDepthTex > 0.5 && depthOuterMask > 0.001) {
    depthVal = texture2D(uDepthTex, restUv).r;
    depthOffset = (depthVal - 0.52) * uDepthVolScale * depthOuterMask;
  }

  // Layer 3 — Volumetric hair thickness + real depth map offset (rest-pose-relative so pose=0 has zero distortion).
  float volOffset = hairVol * smoothstep(0.18, 0.90, aOuterMix) * uHairVolDepth + depthOffset;
  vec3 worldRest = vec3(aRest.xy, aRest.z * uReliefScale + volOffset);
  vec3 rel = worldRest - uPivot;
  vec3 rigidRel = uRot * rel;

  // Unified hair micro-motion: the ENTIRE hair region follows the rotating 3D head
  // cohesively as ONE undivided mass with only subtle damped inertial follow-through
  // (zero sharp seam or tearing between crown, temples, and lower side hair!).
  float unifiedHairBand = smoothstep(0.36, 0.96, aOuterMix) * uHairSwayWeight;
  vec3 midLagDelta = (uHairRot * rel) - rigidRel;

  // Strand-orientation-aware damping: gently bias micro-sway along locks without shearing.
  if (uHasHairField > 0.5 && hairCoh > 0.05 && unifiedHairBand > 0.001) {
    float along = dot(midLagDelta.xy, strandT);
    vec2 vAlong = strandT * along;
    vec2 vAcross = midLagDelta.xy - vAlong;
    midLagDelta.xy = vAlong * 1.12 + vAcross * mix(1.0, 0.58, hairCoh);
  }
  vec3 rotRel = unifiedHairBand > 0.001 ? rigidRel + midLagDelta * unifiedHairBand : rigidRel;

  float lateralDist = abs(aRest.x - uNeckCenterX);
  float hangBand = smoothstep(0.50, 1.0, aOuterMix) *
    smoothstep(uJawHangY - 46.0, uJawHangY + 52.0, aRest.y) *
    smoothstep(uJawHalfW * 0.78, uJawHalfW * 1.28, lateralDist) *
    (0.45 * uHairSwayWeight);
  if (hangBand > 0.001) {
    vec3 hangDelta = (uHairHangRot * rel) - rotRel;
    if (uHasHairField > 0.5 && hairCoh > 0.05) {
      float alongH = dot(hangDelta.xy, strandT);
      vec2 vAlongH = strandT * alongH;
      vec2 vAcrossH = hangDelta.xy - vAlongH;
      hangDelta.xy = vAlongH * 1.10 + vAcrossH * mix(1.0, 0.62, hairCoh);
    }
    rotRel += hangDelta * hangBand;
  }
  vec3 world = mix(worldRest, uPivot + rotRel, aFollow);

  // Perspective based purely on rotation-induced depth displacement (dz) around
  // the skull center (uProjCenter) so pose=0 has zero jump and pitch never stretches
  // artificially away from the chin/neck.
  float dz = world.z - worldRest.z;
  float denom = max(0.45, 1.0 - dz * uInvCamDist);
  float projX = uProjCenter.x + (world.x - uProjCenter.x) / denom;
  float projY = uProjCenter.y + (world.y - uProjCenter.y) / denom;

  float ndcX = (projX / uViewport.x) * 2.0 - 1.0;
  float ndcY = 1.0 - (projY / uViewport.y) * 2.0;
  float ndcZ = clamp(-world.z / uMaxDepth, -0.95, 0.95);

  gl_Position = vec4(ndcX, ndcY, ndcZ, 1.0);
  vUv = restUv;
  vEdgeAlpha = aEdgeAlpha;
  vOuterMix = aOuterMix;
  vHairVol = hairVol;

  float turnWeight = smoothstep(0.0, 0.25, uPoseMag);
  float turnDepth = clamp(rotRel.z / max(40.0, uMaxDepth * 0.28), -1.0, 1.0);
  // Subtle depth cue + volumetric outer-hair layer separation & Depth Anything contrast on turns.
  float volLift = (hairVol - 0.35) * 0.055 * smoothstep(0.25, 0.95, aOuterMix) * turnWeight;
  float depthLift = uHasDepthTex > 0.5
    ? (depthVal - 0.50) * 0.048 * depthOuterMask * turnWeight * min(1.5, uDepthStrength)
    : 0.0;
  vShade = clamp(1.0 - max(0.0, -turnDepth) * 0.065 * turnWeight + volLift + depthLift, 0.86, 1.07);
}
`;

const FRAG_SRC = `
precision mediump float;

uniform sampler2D uHeadTex;
uniform sampler2D uMaskTex;
uniform sampler2D uNeckMask;
uniform float uIsNeck;
uniform float uIsWire;

varying vec2 vUv;
varying float vEdgeAlpha;
varying float vOuterMix;
varying float vShade;
varying float vHairVol;

void main() {
  if (uIsWire > 0.5) {
    gl_FragColor = vec4(0.18 * 0.65, 0.92 * 0.65, 0.80 * 0.65, 0.65);
    return;
  }
  vec2 uv = clamp(vUv, vec2(0.0), vec2(1.0));
  vec4 col = texture2D(uHeadTex, uv);
  // Preserve soft wispy semi-transparent hair strand alpha (fringe RGB is already
  // background-decontaminated, eliminating both bright halos and mushy blur).
  float maskAlpha = smoothstep(0.02, 0.86, texture2D(uMaskTex, uv).a);
  float alpha = col.a * mix(1.0, maskAlpha, vOuterMix) * vEdgeAlpha;
  if (uIsNeck > 0.5) alpha *= texture2D(uNeckMask, uv).a;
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
  maskTex: WebGLTexture;
  hairFieldTex: WebGLTexture;
  depthTex: WebGLTexture;
  hasVertexTexSupport: boolean;
  lastHeadW: number;
  lastHeadH: number;
  lastMaskCanvas: HTMLCanvasElement | null;
  lastMaskVersion: number;
  lastMaskW: number;
  lastMaskH: number;
  lastHairFieldCanvas: HTMLCanvasElement | null;
  lastHairFieldVersion: number;
  lastDepthCanvas: HTMLCanvasElement | null;
  lastDepthVersion: number;
  lastMeshRef: number[] | null;
  lastMeshW: number;
  lastMeshH: number;
  lastSphereKey: string;
  locRest: number;
  locEdgeAlpha: number;
  locOuterMix: number;
  locPivot: WebGLUniformLocation | null;
  locProjCenter: WebGLUniformLocation | null;
  locViewport: WebGLUniformLocation | null;
  locRot: WebGLUniformLocation | null;
  locHairRot: WebGLUniformLocation | null;
  locHairHangRot: WebGLUniformLocation | null;
  locHairFieldTex: WebGLUniformLocation | null;
  locHasHairField: WebGLUniformLocation | null;
  locHairVolDepth: WebGLUniformLocation | null;
  locDepthTex: WebGLUniformLocation | null;
  locHasDepthTex: WebGLUniformLocation | null;
  locDepthStrength: WebGLUniformLocation | null;
  locDepthVolScale: WebGLUniformLocation | null;
  locInvCamDist: WebGLUniformLocation | null;
  locMaxDepth: WebGLUniformLocation | null;
  locReliefScale: WebGLUniformLocation | null;
  locPoseMag: WebGLUniformLocation | null;
  locHairSwayWeight: WebGLUniformLocation | null;
  locCrownCutY: WebGLUniformLocation | null;
  locJawHangY: WebGLUniformLocation | null;
  locNeckCenterX: WebGLUniformLocation | null;
  locJawHalfW: WebGLUniformLocation | null;
  locHeadTex: WebGLUniformLocation | null;
  locMaskTex: WebGLUniformLocation | null;
  locNeckMask: WebGLUniformLocation | null;
  locIsNeck: WebGLUniformLocation | null;
  locIsWire: WebGLUniformLocation | null;
}

const OUTER_RING_FRACS = [0.34, 0.68, 1.0] as const;
const OUTER_RING_MIX_SEG = [0.55, 0.92, 1.0] as const;
const OUTER_RING_MIX_ELLIPSE = [0.68, 0.94, 1.0] as const;
const OUTER_RING_ALPHA_SEG = [1.0, 1.0, 1.0] as const;
const OUTER_RING_ALPHA_ELLIPSE = [1.0, 0.96, 0.78] as const;

let _glState: FaceMeshGlState | null = null;
let _glUnavailable = false;
const _rotMat3 = new Float32Array(9);
const _hairRotMat3 = new Float32Array(9);
const _hairHangRotMat3 = new Float32Array(9);

// 468 base verts + ~1365 midpoint verts + (72 * 3) outer skull/crown/ear dome verts = ~2049 verts
const FLOATS_PER_VERT = 5; // x, y, z, edgeAlpha, outerMix
const MAX_REFINED_VERTS = 2560;
const _vertScratch = new Float32Array(MAX_REFINED_VERTS * FLOATS_PER_VERT);
const _triScratch = new Uint16Array((FACE_MESH_TRIANGLE_COUNT * 4 + 450) * 3);
const _wireScratch = new Uint16Array(16384);
const _baseZ = new Float32Array(FACE_MESH_VERTEX_COUNT);

const NECK_ROWS = 10;
/** Height of the flexible strip under the jaw, as a fraction of face height. */
const neckBand = () => getParamValue('neck.band'); // registry neck.band
const NECK_FLOATS = 6; // x, y, z, edgeAlpha, outerMix (always 0), follow
/** Jaw-line vertices (x, y, z) from the last head upload; the neck top row reuses them exactly. */
let _jawVerts: number[][] = [];

interface NeckBuffers {
  vbo: WebGLBuffer; ibo: WebGLBuffer; wire: WebGLBuffer; tex: WebGLTexture; maskTex: WebGLTexture;
  cacheKey: string; cacheSource: HTMLCanvasElement | null;
}
const _neckBuffers = new WeakMap<WebGLRenderingContext, NeckBuffers>();

/**
 * Build the welded-neck alpha mask + edge-colour-dilated texture once per
 * character/size (plan A+B). No body-skin segmentation reaches this layer, so
 * boundaries come from a per-row skin scan: median colour near the neck centre,
 * scan outward until 3 consecutive pixels differ by RGB distance > 45, then
 * median-filter boundaries across rows. Mask shrinks 2px and feathers 4px
 * inward only. Dilation copies edge colour 8px outward so linear sampling at
 * the silhouette never mixes in background (white edge).
 */
function buildNeckMaskAndTexture(
  neck: NonNullable<HeadFaceMeshRenderParams['neck']>
): { mask: HTMLCanvasElement; dilated: HTMLCanvasElement } | null {
  const src = neck.source;
  const w = src.width;
  const h = src.height;
  if (!w || !h) return null;
  const sctx = src.getContext('2d', { willReadFrequently: true });
  if (!sctx) return null;
  let img: ImageData;
  try { img = sctx.getImageData(0, 0, w, h); } catch { return null; }
  const px = img.data;
  const cx = (neck.edgeL + neck.edgeR) / 2;
  const yTop = Math.max(0, Math.floor(neck.collarY - neck.faceH * 0.55));
  const yBot = Math.min(h - 1, Math.ceil(neck.collarY + 2));
  const scanL = Math.max(0, Math.floor(neck.edgeL - (neck.edgeR - neck.edgeL) * 0.6));
  const scanR = Math.min(w - 1, Math.ceil(neck.edgeR + (neck.edgeR - neck.edgeL) * 0.6));
  const dist = (i: number, r: number, g: number, b: number) => {
    const dr = px[i] - r, dg = px[i + 1] - g, db = px[i + 2] - b;
    return Math.sqrt(dr * dr + dg * dg + db * db);
  };
  const rows = yBot - yTop + 1;
  const boundL = new Float32Array(rows);
  const boundR = new Float32Array(rows);
  for (let ry = 0; ry < rows; ry++) {
    const y = yTop + ry;
    // Median skin colour near centre.
    const rs: number[] = [], gs: number[] = [], bs: number[] = [];
    for (let x = Math.max(0, Math.round(cx) - 3); x <= Math.min(w - 1, Math.round(cx) + 3); x++) {
      const i = (y * w + x) * 4;
      rs.push(px[i]); gs.push(px[i + 1]); bs.push(px[i + 2]);
    }
    const med = (a: number[]) => a.sort((m, n) => m - n)[a.length >> 1];
    const mr = med(rs), mg = med(gs), mb = med(bs);
    let bl = scanL, run = 0;
    for (let x = Math.round(cx); x >= scanL; x--) {
      if (dist((y * w + x) * 4, mr, mg, mb) > 45) { if (++run >= 3) { bl = x + 3; break; } }
      else run = 0;
      bl = x;
    }
    let br = scanR; run = 0;
    for (let x = Math.round(cx); x <= scanR; x++) {
      if (dist((y * w + x) * 4, mr, mg, mb) > 45) { if (++run >= 3) { br = x - 3; break; } }
      else run = 0;
      br = x;
    }
    boundL[ry] = bl; boundR[ry] = br;
  }
  // Median-filter boundaries across neighbouring rows.
  const filt = (a: Float32Array) => {
    const out = new Float32Array(a.length);
    for (let i = 0; i < a.length; i++) {
      const win: number[] = [];
      for (let k = -2; k <= 2; k++) win.push(a[Math.max(0, Math.min(a.length - 1, i + k))]);
      out[i] = win.sort((m, n) => m - n)[2];
    }
    return out;
  };
  const fL = filt(boundL), fR = filt(boundR);

  const mask = document.createElement('canvas');
  mask.width = w; mask.height = h;
  const mctx = mask.getContext('2d')!;
  const mImg = mctx.createImageData(w, h);
  const md = mImg.data;
  for (let i = 3; i < md.length; i += 4) md[i] = 255; // alpha 1 outside band
  const SHRINK = 2;
  const FEATHER = Math.max(1, Math.min(24, neck.faceH * getParamValue('render.featherWidth')));
  for (let ry = 0; ry < rows; ry++) {
    const y = yTop + ry;
    for (let x = scanL; x <= scanR; x++) {
      const inside = Math.min(x - fL[ry], fR[ry] - x);
      const a = Math.max(0, Math.min(1, (inside - SHRINK) / FEATHER));
      md[(y * w + x) * 4 + 3] = Math.round(a * 255);
    }
  }
  mctx.putImageData(mImg, 0, 0);

  // Edge-colour dilation (plan B): extend boundary colour 8px outward per row.
  const dilated = document.createElement('canvas');
  dilated.width = w; dilated.height = h;
  const dctx = dilated.getContext('2d')!;
  dctx.drawImage(src, 0, 0);
  const dImg = dctx.getImageData(0, 0, w, h);
  const dd = dImg.data;
  const DILATE = 8;
  for (let ry = 0; ry < rows; ry++) {
    const y = yTop + ry;
    const xl = Math.max(0, Math.round(fL[ry]) + SHRINK);
    const xr = Math.min(w - 1, Math.round(fR[ry]) - SHRINK);
    if (xr <= xl) continue;
    const il = (y * w + xl) * 4, ir = (y * w + xr) * 4;
    for (let x = Math.max(0, xl - DILATE); x < xl; x++) {
      const i = (y * w + x) * 4;
      dd[i] = px[il]; dd[i + 1] = px[il + 1]; dd[i + 2] = px[il + 2]; dd[i + 3] = 255;
    }
    for (let x = xr + 1; x <= Math.min(w - 1, xr + DILATE); x++) {
      const i = (y * w + x) * 4;
      dd[i] = px[ir]; dd[i + 1] = px[ir + 1]; dd[i + 2] = px[ir + 2]; dd[i + 3] = 255;
    }
  }
  dctx.putImageData(dImg, 0, 0);
  return { mask, dilated };
}

function drawWeldedNeck(
  state: FaceMeshGlState,
  neck: NonNullable<HeadFaceMeshRenderParams['neck']>,
  sphere: HeadSphereGeometry,
  wireframe: boolean,
  yaw: number,
  pitch: number,
  roll: number
): void {
  const { gl } = state;
  const cols = _jawVerts.length;
  if (cols < 3) return;
  let buf = _neckBuffers.get(gl);
  if (!buf) {
    buf = {
      vbo: gl.createBuffer()!, ibo: gl.createBuffer()!, wire: gl.createBuffer()!,
      tex: gl.createTexture()!, maskTex: gl.createTexture()!, cacheKey: '', cacheSource: null,
    };
    _neckBuffers.set(gl, buf);
    for (const [unit, tex] of [[gl.TEXTURE4, buf.tex], [gl.TEXTURE5, buf.maskTex]] as const) {
      gl.activeTexture(unit);
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    }
  }
  const smooth = (t: number) => { const c = Math.max(0, Math.min(1, t)); return c * c * (3 - 2 * c); };
  // Plan D: no pad beyond the neck silhouette; columns clamp inside the edges.
  const pad = 0;
  const neckCx = (neck.edgeL + neck.edgeR) / 2;
  const neckHalf = Math.max(1, (neck.edgeR - neck.edgeL) / 2);
  const x0 = _jawVerts[0][0];
  const span = Math.max(1, _jawVerts[cols - 1][0] - x0);
  const verts = new Float32Array((NECK_ROWS + 1) * cols * NECK_FLOATS);
  let vp = 0;
  const ay = Math.abs(yaw), ap = Math.abs(pitch), ar = Math.abs(roll);
  const aSum = ay + ap + ar;
  const fYaw = getParamValue('neck.follow.yaw');
  const fPitch = getParamValue('neck.follow.pitch');
  const fRoll = getParamValue('neck.follow.roll');
  const baseAxisW = aSum > 1e-4 ? (ay * 0.25 + ap * 0.4 + ar * 0.7) / aSum : 0.435;
  const targetAxisW = aSum > 1e-4 ? (ay * fYaw + ap * fPitch + ar * fRoll) / aSum : (fYaw * 0.35 + fPitch * 0.35 + fRoll * 0.3);
  const neckFollowScale = Math.max(0, Math.min(1.6, baseAxisW > 1e-4 ? targetAxisW / baseAxisW : 1));
  for (let r = 0; r <= NECK_ROWS; r++) {
    const t = r / NECK_ROWS;
    for (let c = 0; c < cols; c++) {
      const [jx, jy, jz] = _jawVerts[c];
      const side = c === 0 || c === cols - 1;
      const targetX = neck.edgeL - pad + (neck.edgeR - neck.edgeL + 2 * pad) * ((jx - x0) / span);
      const bottomY = Math.max(jy + 4, Math.min(neck.collarY, jy + neck.faceH * neckBand()));
      verts[vp++] = jx + (targetX - jx) * smooth(t * 2.5);
      verts[vp++] = jy + (bottomY - jy) * t;
      verts[vp++] = jz + (sphere.pivotZ - jz) * smooth(t);
      verts[vp++] = r === 0 ? 1 : side || r === NECK_ROWS ? 0 : 1;
      verts[vp++] = 0;
      // Plan C: side contour stays locked, only the centre under the chin
      // transitions; top row (r=0) follows fully so it never detaches.
      const restX = jx + (targetX - jx) * smooth(t * 2.5);
      const nx = Math.abs(restX - neckCx) / neckHalf;
      const sideLock = 1 - smooth((nx - 0.6) / 0.35);
      const baseFollow = (1 - smooth(t)) * (r === 0 ? 1 : 1 - smooth(t * 3) * (1 - sideLock));
      verts[vp++] = r === 0 ? 1 : Math.max(0, Math.min(1, baseFollow * neckFollowScale));
    }
  }
  const tris: number[] = [];
  const lines: number[] = [];
  for (let r = 0; r < NECK_ROWS; r++) {
    for (let c = 0; c < cols - 1; c++) {
      const a = r * cols + c;
      tris.push(a, a + 1, a + cols + 1, a, a + cols + 1, a + cols);
      lines.push(a, a + 1, a, a + cols);
    }
  }

  gl.bindBuffer(gl.ARRAY_BUFFER, buf.vbo);
  gl.bufferData(gl.ARRAY_BUFFER, verts, gl.DYNAMIC_DRAW);
  const stride = NECK_FLOATS * 4;
  const followLoc = gl.getAttribLocation(state.program, 'aFollow');
  if (state.locRest >= 0) gl.vertexAttribPointer(state.locRest, 3, gl.FLOAT, false, stride, 0);
  if (state.locEdgeAlpha >= 0) gl.vertexAttribPointer(state.locEdgeAlpha, 1, gl.FLOAT, false, stride, 3 * 4);
  if (state.locOuterMix >= 0) gl.vertexAttribPointer(state.locOuterMix, 1, gl.FLOAT, false, stride, 4 * 4);
  if (followLoc >= 0) {
    gl.enableVertexAttribArray(followLoc);
    gl.vertexAttribPointer(followLoc, 1, gl.FLOAT, false, stride, 5 * 4);
  }

  // Mask + dilated texture generated once per character/size, not per frame.
  const featherKey = getParamValue('render.featherWidth').toFixed(3);
  const cacheKey = `${neck.source.width}x${neck.source.height}:${neck.edgeL.toFixed(1)}:${neck.edgeR.toFixed(1)}:${neck.collarY.toFixed(1)}:${neck.faceH.toFixed(1)}:${featherKey}`;
  if (buf.cacheKey !== cacheKey || buf.cacheSource !== neck.source) {
    const built = buildNeckMaskAndTexture(neck);
    gl.activeTexture(gl.TEXTURE4);
    gl.bindTexture(gl.TEXTURE_2D, buf.tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, built ? built.dilated : neck.source);
    gl.activeTexture(gl.TEXTURE5);
    gl.bindTexture(gl.TEXTURE_2D, buf.maskTex);
    if (built) {
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, built.mask);
    } else {
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([0, 0, 0, 255]));
    }
    buf.cacheKey = cacheKey;
    buf.cacheSource = neck.source;
  }
  gl.activeTexture(gl.TEXTURE4);
  gl.bindTexture(gl.TEXTURE_2D, buf.tex);
  gl.activeTexture(gl.TEXTURE5);
  gl.bindTexture(gl.TEXTURE_2D, buf.maskTex);
  gl.uniform1i(state.locHeadTex, 4);
  gl.uniform1i(state.locNeckMask, 5);
  gl.uniform1f(state.locIsNeck, 1.0);
  gl.uniform1f(state.locIsWire, 0.0);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, buf.ibo);
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(tris), gl.DYNAMIC_DRAW);
  gl.drawElements(gl.TRIANGLES, tris.length, gl.UNSIGNED_SHORT, 0);
  if (wireframe) {
    gl.depthFunc(gl.LEQUAL);
    gl.uniform1f(state.locIsWire, 1.0);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, buf.wire);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(lines), gl.DYNAMIC_DRAW);
    gl.drawElements(gl.LINES, lines.length, gl.UNSIGNED_SHORT, 0);
    gl.depthFunc(gl.LESS);
  }

  // Restore head bindings: rigid follow and the head texture.
  if (followLoc >= 0) {
    gl.disableVertexAttribArray(followLoc);
    gl.vertexAttrib1f(followLoc, 1);
  }
  gl.uniform1i(state.locHeadTex, 0);
  gl.uniform1f(state.locIsNeck, 0.0);
}
let _refinedTris: Uint16Array | null = null;
let _refinedMidpoints: Array<[number, number, number]> | null = null; // [a, b, midId]
let _adjacency: number[][] | null = null;
let _innerWirePairs: Uint16Array | null = null;
let _boundaryLoop72: Uint16Array | null = null;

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

  // Deduplicated inner facial anatomy wireframe segments (0..467).
  const wireEdgeSet = new Set<number>();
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
      if (!wireEdgeSet.has(key)) {
        wireEdgeSet.add(key);
        wireList.push(u, v);
      }
    }
  }
  _innerWirePairs = new Uint16Array(wireList);

  // Exact 72-vertex subdivided boundary loop along FACE_MESH_OVAL_LOOP (zero T-junctions).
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

/**
 * Ray-intersect from interior local point `(ou, ov)` along direction `(du, dv)`
 * against the outer capsule/ellipse silhouette `(rx, ry, capsuleStraight)`.
 */
function rayIntersectCapsuleLocal(
  ou: number,
  ov: number,
  du: number,
  dv: number,
  rx: number,
  ry: number,
  capsuleStraight: number
): number {
  const safeRx = Math.max(12, rx);
  const safeRy = Math.max(12, ry);
  const s = Math.max(0, Math.min(0.65, capsuleStraight));

  // First solve exact analytical ray-ellipse intersection as base / starting radius.
  const invRx2 = 1 / (safeRx * safeRx);
  const invRy2 = 1 / (safeRy * safeRy);
  const a = du * du * invRx2 + dv * dv * invRy2;
  const b = 2 * (ou * du * invRx2 + ov * dv * invRy2);
  const c = ou * ou * invRx2 + ov * ov * invRy2 - 1;
  if (a <= 1e-8) return 1.05;
  const disc = Math.max(0, b * b - 4 * a * c);
  let tHit = (-b + Math.sqrt(disc)) / (2 * a);
  if (!Number.isFinite(tHit) || tHit < 1.0) tHit = 1.05;

  if (s <= 0.005) return tHit;

  // Evaluate signed capsule inside/outside metric f(u, v) <= 0 for C1 capsule.
  const halfShaft = safeRy * s;
  const capRy = Math.max(4, safeRy * (1 - s));
  const evalCapF = (u: number, v: number): number => {
    const av = Math.abs(v);
    if (av <= halfShaft) {
      return (u / safeRx) * (u / safeRx) - 1;
    }
    const dvCap = (av - halfShaft) / capRy;
    return (u / safeRx) * (u / safeRx) + dvCap * dvCap - 1;
  };

  let lo = Math.max(1.0, tHit * 0.72);
  let hi = Math.max(lo + 0.05, tHit * 1.38);
  while (evalCapF(ou + hi * du, ov + hi * dv) < 0 && hi < 6.0) {
    hi *= 1.25;
  }
  for (let iter = 0; iter < 7; iter++) {
    const mid = (lo + hi) * 0.5;
    if (evalCapF(ou + mid * du, ov + mid * dv) <= 0) lo = mid;
    else hi = mid;
  }
  return (lo + hi) * 0.5;
}

// 2nd-order spring-damper physics states for mid-length hair and lower shoulder-drape tips.
const _hairMidSpring: HairSpringState = {
  yaw: 0, pitch: 0, roll: 0, vy: 0, vp: 0, vr: 0, t: -1, init: false,
};
const _hairDrapeSpring: HairSpringState = {
  yaw: 0, pitch: 0, roll: 0, vy: 0, vp: 0, vr: 0, t: -1, init: false,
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

  buildRefinedTopology();

  const vbo = gl.createBuffer()!;
  gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
  gl.bufferData(gl.ARRAY_BUFFER, _vertScratch.byteLength, gl.DYNAMIC_DRAW);

  const ibo = gl.createBuffer()!;
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ibo);
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, FACE_MESH_TRIANGLES, gl.STATIC_DRAW);

  const wireIbo = gl.createBuffer()!;
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, wireIbo);
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, _innerWirePairs!, gl.STATIC_DRAW);

  const makeTex = (): WebGLTexture => {
    const t = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    return t;
  };

  const headTex = makeTex();
  const maskTex = makeTex();
  const hairFieldTex = makeTex();
  const depthTex = makeTex();
  const maxVtf = Number(gl.getParameter(gl.MAX_VERTEX_TEXTURE_IMAGE_UNITS) || 0);
  const hasVertexTexSupport = maxVtf >= 1;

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
    wireIndexCount: _innerWirePairs!.length,
    headTex,
    maskTex,
    hairFieldTex,
    depthTex,
    hasVertexTexSupport,
    lastHeadW: 0,
    lastHeadH: 0,
    lastMaskCanvas: null,
    lastMaskVersion: -1,
    lastMaskW: 0,
    lastMaskH: 0,
    lastHairFieldCanvas: null,
    lastHairFieldVersion: -1,
    lastDepthCanvas: null,
    lastDepthVersion: -1,
    lastMeshRef: null,
    lastMeshW: 0,
    lastMeshH: 0,
    lastSphereKey: '',
    locRest: gl.getAttribLocation(program, 'aRest'),
    locEdgeAlpha: gl.getAttribLocation(program, 'aEdgeAlpha'),
    locOuterMix: gl.getAttribLocation(program, 'aOuterMix'),
    locPivot: gl.getUniformLocation(program, 'uPivot'),
    locProjCenter: gl.getUniformLocation(program, 'uProjCenter'),
    locViewport: gl.getUniformLocation(program, 'uViewport'),
    locRot: gl.getUniformLocation(program, 'uRot'),
    locHairRot: gl.getUniformLocation(program, 'uHairRot'),
    locHairHangRot: gl.getUniformLocation(program, 'uHairHangRot'),
    locHairFieldTex: gl.getUniformLocation(program, 'uHairFieldTex'),
    locHasHairField: gl.getUniformLocation(program, 'uHasHairField'),
    locHairVolDepth: gl.getUniformLocation(program, 'uHairVolDepth'),
    locDepthTex: gl.getUniformLocation(program, 'uDepthTex'),
    locHasDepthTex: gl.getUniformLocation(program, 'uHasDepthTex'),
    locDepthStrength: gl.getUniformLocation(program, 'uDepthStrength'),
    locDepthVolScale: gl.getUniformLocation(program, 'uDepthVolScale'),
    locInvCamDist: gl.getUniformLocation(program, 'uInvCamDist'),
    locMaxDepth: gl.getUniformLocation(program, 'uMaxDepth'),
    locReliefScale: gl.getUniformLocation(program, 'uReliefScale'),
    locPoseMag: gl.getUniformLocation(program, 'uPoseMag'),
    locHairSwayWeight: gl.getUniformLocation(program, 'uHairSwayWeight'),
    locCrownCutY: gl.getUniformLocation(program, 'uCrownCutY'),
    locJawHangY: gl.getUniformLocation(program, 'uJawHangY'),
    locNeckCenterX: gl.getUniformLocation(program, 'uNeckCenterX'),
    locJawHalfW: gl.getUniformLocation(program, 'uJawHalfW'),
    locHeadTex: gl.getUniformLocation(program, 'uHeadTex'),
    locMaskTex: gl.getUniformLocation(program, 'uMaskTex'),
    locNeckMask: gl.getUniformLocation(program, 'uNeckMask'),
    locIsNeck: gl.getUniformLocation(program, 'uIsNeck'),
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

function updateHairSprings(
  yaw: number,
  pitch: number,
  roll: number,
  timeSec: number,
  hairSway: number
) {
  const active = hairSway > 0.01;
  const damping = getParamValue('hair.sway.damping');
  const zetaScale = Math.max(0.25, Math.min(2.0, 0.5 + damping));
  // Mid-length hair: responsive damped spring (crisp inertia + gentle follow-through).
  const omegaMid = 15.5 - Math.min(4.5, hairSway * 3.0);
  const zetaMid = Math.max(0.18, Math.min(1.2, (0.68 - Math.min(0.14, hairSway * 0.08)) * zetaScale));
  stepHairSpring(_hairMidSpring, yaw, pitch, roll, timeSec, omegaMid, zetaMid, active);

  // Lower shoulder-drape tips: softer spring, lags slightly behind mid-length hair.
  const omegaDrape = 10.5 - Math.min(3.5, hairSway * 2.2);
  const zetaDrape = Math.max(0.18, Math.min(1.2, (0.56 - Math.min(0.14, hairSway * 0.09)) * zetaScale));
  stepHairSpring(_hairDrapeSpring, yaw, pitch, roll, timeSec, omegaDrape, zetaDrape, active);

  return {
    mid: _hairMidSpring,
    drape: _hairDrapeSpring,
  };
}

function uploadMeshGeometry(
  state: FaceMeshGlState,
  meshData: HeadFaceMeshData,
  sphere: HeadSphereGeometry,
  headSphere: HeadSphereConfig,
  width: number,
  height: number,
  sphereKey: string
): void {
  const { gl } = state;
  const src = meshData.verts;
  const sx = width / 1000;
  const sy = height / 1000;
  const sz = ((width + height) * 0.5) / 1000;
  buildRefinedTopology();

  const innerCount = FACE_MESH_VERTEX_COUNT + _refinedMidpoints!.length;
  for (let i = 0; i < FACE_MESH_VERTEX_COUNT; i++) {
    const o = i * 3;
    const v = i * FLOATS_PER_VERT;
    _vertScratch[v] = src[o] * sx;
    _vertScratch[v + 1] = src[o + 1] * sy;
    _baseZ[i] = src[o + 2] * sz;
    // Inner face oval + skin are 100% solid (outer rings provide seamless skull/hair transition).
    _vertScratch[v + 3] = 1.0;
    _vertScratch[v + 4] = 0.0;
  }
  // Gentle depth Laplacian on interior verts to reduce MediaPipe Z faceting noise,
  // plus soft opposing-pair cohesion along the inner mouth slit so closed lips never
  // fold or self-clip when turning the head.
  const adj = _adjacency!;
  for (let i = 0; i < FACE_MESH_VERTEX_COUNT; i++) {
    let z = _baseZ[i];
    if (adj[i].length > 0) {
      let sum = 0;
      for (const j of adj[i]) sum += _baseZ[j];
      z += 0.16 * (sum / adj[i].length - z);
    }
    _vertScratch[i * FLOATS_PER_VERT + 2] = z;
  }
  const innerLipPairs: ReadonlyArray<[number, number]> = [
    [13, 14], [82, 87], [81, 178], [80, 88], [191, 95],
    [312, 317], [311, 402], [310, 318], [415, 324],
  ];
  for (let p = 0; p < innerLipPairs.length; p++) {
    const a = innerLipPairs[p][0];
    const b = innerLipPairs[p][1];
    const ao = a * FLOATS_PER_VERT;
    const bo = b * FLOATS_PER_VERT;
    const distSq =
      (_vertScratch[ao] - _vertScratch[bo]) * (_vertScratch[ao] - _vertScratch[bo]) +
      (_vertScratch[ao + 1] - _vertScratch[bo + 1]) * (_vertScratch[ao + 1] - _vertScratch[bo + 1]);
    if (distSq < 25) {
      const midZ = (_vertScratch[ao + 2] + _vertScratch[bo + 2]) * 0.5;
      _vertScratch[ao + 2] = _vertScratch[ao + 2] * 0.55 + midZ * 0.45;
      _vertScratch[bo + 2] = _vertScratch[bo + 2] * 0.55 + midZ * 0.45;
    }
  }
  for (const [a, b, id] of _refinedMidpoints!) {
    const v = id * FLOATS_PER_VERT;
    const va = a * FLOATS_PER_VERT;
    const vb = b * FLOATS_PER_VERT;
    _vertScratch[v] = (_vertScratch[va] + _vertScratch[vb]) * 0.5;
    _vertScratch[v + 1] = (_vertScratch[va + 1] + _vertScratch[vb + 1]) * 0.5;
    _vertScratch[v + 2] = (_vertScratch[va + 2] + _vertScratch[vb + 2]) * 0.5;
    _vertScratch[v + 3] = 1.0;
    _vertScratch[v + 4] = 0.0;
  }

  // --- Full-Head Cranium / Forehead / Temples / Ears / Jaw Extension Rings ---
  const bLoop = _boundaryLoop72!;
  const ringCount = bLoop.length;
  let ovalCx = 0;
  let ovalCy = 0;
  for (let k = 0; k < ringCount; k++) {
    const vi = bLoop[k] * FLOATS_PER_VERT;
    ovalCx += _vertScratch[vi];
    ovalCy += _vertScratch[vi + 1];
  }
  ovalCx /= Math.max(1, ringCount);
  ovalCy /= Math.max(1, ringCount);

  const cosT = Math.cos(sphere.tiltRad);
  const sinT = Math.sin(sphere.tiltRad);
  const toLocal = (px: number, py: number) => {
    const dx = px - sphere.cx;
    const dy = py - sphere.cy;
    return {
      u: dx * cosT + dy * sinT,
      v: -dx * sinT + dy * cosT,
    };
  };
  const fromLocal = (u: number, v: number) => ({
    x: sphere.cx + u * cosT - v * sinT,
    y: sphere.cy + u * sinT + v * cosT,
  });

  const ovalLocalCenter = toLocal(ovalCx, ovalCy);
  const hasSegMask = Boolean(headSphere.meshData?.hairMaskDataUrl);
  // Generous outer dome reach ensures full unified hair (crown, side hair, long tips)
  // stays enclosed inside the single 3D mesh with zero clipping or seam splits.
  const outerScale = hasSegMask ? 1.48 : 1.24;
  const outerRx = sphere.rx * outerScale;
  const outerRy = sphere.ry * outerScale;
  const ringAlphas = hasSegMask ? OUTER_RING_ALPHA_SEG : OUTER_RING_ALPHA_ELLIPSE;
  const ringMix = hasSegMask ? OUTER_RING_MIX_SEG : OUTER_RING_MIX_ELLIPSE;
  const chinSafeDrop = Math.max(2, sphere.ry * ((headSphere.chinDrop ?? 0) / 100));

  const jawSet = new Set<number>();
  for (let k = 0; k < ringCount; k++) {
    const off = bLoop[k] * FLOATS_PER_VERT;
    const loc = toLocal(_vertScratch[off], _vertScratch[off + 1]);
    if (loc.v - ovalLocalCenter.v > sphere.ry * 0.18 && Math.abs(loc.u - ovalLocalCenter.u) < sphere.rx * 0.56) {
      jawSet.add(k);
    }
  }
  _jawVerts = [...jawSet]
    .map((k) => {
      const off = bLoop[k] * FLOATS_PER_VERT;
      return [_vertScratch[off], _vertScratch[off + 1], _vertScratch[off + 2]];
    })
    .sort((a, b) => a[0] - b[0]);

  const ringBaseIds: number[] = [
    innerCount,
    innerCount + ringCount,
    innerCount + ringCount * 2,
  ];

  for (let k = 0; k < ringCount; k++) {
    const bIdx = bLoop[k];
    const bOff = bIdx * FLOATS_PER_VERT;
    const bx = _vertScratch[bOff];
    const by = _vertScratch[bOff + 1];
    const bz = _vertScratch[bOff + 2];

    const locB = toLocal(bx, by);
    const du = locB.u - ovalLocalCenter.u;
    const dv = locB.v - ovalLocalCenter.v;
    let tHit = rayIntersectCapsuleLocal(
      ovalLocalCenter.u,
      ovalLocalCenter.v,
      du,
      dv,
      outerRx,
      outerRy,
      sphere.capsuleStraight
    );
    tHit = Math.max(1.03, tHit);

    let outU = ovalLocalCenter.u + tHit * du;
    let outV = ovalLocalCenter.v + tHit * dv;

    // On the central neck/chin column and flanking collar zone below the jawline,
    // clamp vertical extension onto neck/clothes; only far-lateral hanging hair
    // (outside collar/neck reach) may extend downward when seg mask is active.
    const isCentralNeckCol = Math.abs(outU - ovalLocalCenter.u) < sphere.rx * 0.56;
    const isCollarZone = Math.abs(outU - ovalLocalCenter.u) < sphere.rx * 0.88;
    if (dv > sphere.ry * 0.16 && isCollarZone) {
      const chinLimitV = locB.v + (isCentralNeckCol ? Math.min(chinSafeDrop, Math.max(2, sphere.ry * 0.02)) : chinSafeDrop + Math.max(3, sphere.ry * 0.03));
      if (outV > chinLimitV) {
        outV = chinLimitV;
      }
    }

    // Without a hand/auto hair mask, stop the side rings at jaw level too,
    // otherwise the head mesh carries shoulder pixels along when turning.
    if (!hasSegMask && dv > sphere.ry * 0.18 && !isCentralNeckCol) {
      outV = Math.min(outV, Math.max(locB.v, sphere.ry * 0.75) + chinSafeDrop);
    }

    const outPt = fromLocal(outU, outV);
    const outX = Math.max(0, Math.min(width, outPt.x));
    const outY = Math.max(0, Math.min(height, outPt.y));
    // Cranium/temple spherical curvature: wraps smoothly backward from the face oval
    // plane on top/sides, while easing the lower-central mandible underside softly into
    // the cervical neck cylinder depth so turns/nods never create a sharp cliff or tear.
    const topWeight = locB.v < ovalLocalCenter.v ? 1.0 : 0.82;
    let outZ = Math.min(bz - sphere.rz * 0.14 * topWeight, -sphere.rz * 0.48 * topWeight);
    if (dv > sphere.ry * 0.16 && isCentralNeckCol) {
      const colFrac = Math.abs(outU - ovalLocalCenter.u) / Math.max(1, sphere.rx * 0.56);
      const jawEase = Math.max(0, 1 - colFrac * colFrac);
      const cervicalZ = Math.max(sphere.pivotZ + sphere.rz * 0.24, bz - sphere.rz * 0.09);
      outZ = outZ + (cervicalZ - outZ) * (jawEase * 0.82);
    }

    const isBelowJaw = dv > sphere.ry * 0.12;
    for (let r = 0; r < OUTER_RING_FRACS.length; r++) {
      const f = OUTER_RING_FRACS[r];
      const zCurve = Math.pow(f, 1.32);
      const vid = ringBaseIds[r] + k;
      const vo = vid * FLOATS_PER_VERT;
      _vertScratch[vo] = bx + (outX - bx) * f;
      _vertScratch[vo + 1] = by + (outY - by) * f;
      _vertScratch[vo + 2] = bz + (outZ - bz) * zCurve;
      // Lower jaw-side segment: strictly gate with uMaskTex (outerMix=1.0) and taper edge
      // alpha so neck skin and surrounding collars NEVER bleed into the turning head mesh.
      const jawSeg = dv > sphere.ry * 0.16 && !isCentralNeckCol;
      const underChin = dv > sphere.ry * 0.16 && isCentralNeckCol;
      const edgeMix = underChin
        ? Math.pow(Math.min(1, Math.abs(outU - ovalLocalCenter.u) / Math.max(1, sphere.rx * 0.56)), 2)
        : 0;
      const sideFade = isCollarZone ? [0.42, 0.08, 0.0][r] : [0.85, 0.5, 0.14][r];
      const chinFade = [0.25, 0.0, 0.0][r];
      const jawFade = underChin
        ? chinFade + (sideFade - chinFade) * edgeMix
        : jawSeg ? sideFade : 1.0;
      _vertScratch[vo + 3] = ringAlphas[r] * jawFade;
      _vertScratch[vo + 4] = isBelowJaw ? 1.0 : ringMix[r];
    }
  }

  const totalVerts = innerCount + ringCount * OUTER_RING_FRACS.length;
  gl.bindBuffer(gl.ARRAY_BUFFER, state.vbo);
  gl.bufferSubData(gl.ARRAY_BUFFER, 0, _vertScratch.subarray(0, totalVerts * FLOATS_PER_VERT));

  // Inner subdivided triangles + outer skull dome quads (2 tris each), all winding-normalized.
  const refined = _refinedTris!;
  let triPtr = 0;
  const pushTri = (a: number, b: number, c: number) => {
    const ax = _vertScratch[a * FLOATS_PER_VERT];
    const ay = _vertScratch[a * FLOATS_PER_VERT + 1];
    const bx = _vertScratch[b * FLOATS_PER_VERT];
    const by = _vertScratch[b * FLOATS_PER_VERT + 1];
    const cx = _vertScratch[c * FLOATS_PER_VERT];
    const cy = _vertScratch[c * FLOATS_PER_VERT + 1];
    const area = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
    _triScratch[triPtr++] = a;
    if (area > 0) {
      _triScratch[triPtr++] = c;
      _triScratch[triPtr++] = b;
    } else {
      _triScratch[triPtr++] = b;
      _triScratch[triPtr++] = c;
    }
  };

  for (let i = 0; i < refined.length; i += 3) {
    pushTri(refined[i], refined[i + 1], refined[i + 2]);
  }
  for (let k = 0; k < ringCount; k++) {
    const kNext = (k + 1) % ringCount;
    // The welded neck replaces the head skirt under the chin.
    if (jawSet.has(k) && jawSet.has(kNext)) continue;
    // Strip 0: boundary oval loop -> Ring 1
    const a0 = bLoop[k];
    const b0 = bLoop[kNext];
    const a1 = ringBaseIds[0] + k;
    const b1 = ringBaseIds[0] + kNext;
    pushTri(a0, a1, b1);
    pushTri(a0, b1, b0);

    // Strip 1: Ring 1 -> Ring 2; Strip 2: Ring 2 -> Ring 3
    for (let r = 0; r < OUTER_RING_FRACS.length - 1; r++) {
      const i0 = ringBaseIds[r] + k;
      const j0 = ringBaseIds[r] + kNext;
      const i1 = ringBaseIds[r + 1] + k;
      const j1 = ringBaseIds[r + 1] + kNext;
      pushTri(i0, i1, j1);
      pushTri(i0, j1, j0);
    }
  }

  state.triIndexCount = triPtr;
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, state.ibo);
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, _triScratch.subarray(0, triPtr), gl.STATIC_DRAW);

  // Full-head wireframe buffer: inner facial wireframe + outer skull/crown/temple radial & ring lines.
  const innerPairs = _innerWirePairs!;
  let wPtr = 0;
  for (let i = 0; i < innerPairs.length; i++) {
    _wireScratch[wPtr++] = innerPairs[i];
  }
  for (let k = 0; k < ringCount; k++) {
    const kNext = (k + 1) % ringCount;
    const bA = bLoop[k];
    const bB = bLoop[kNext];
    _wireScratch[wPtr++] = bA;
    _wireScratch[wPtr++] = bB;
    for (let r = 0; r < OUTER_RING_FRACS.length; r++) {
      const cur = ringBaseIds[r] + k;
      const nxt = ringBaseIds[r] + kNext;
      const prev = r === 0 ? bA : ringBaseIds[r - 1] + k;
      // Circumferential skull ring line
      _wireScratch[wPtr++] = cur;
      _wireScratch[wPtr++] = nxt;
      // Radial meridian spoke every 2 steps (36 spokes across forehead/temples/ears)
      if ((k & 1) === 0) {
        _wireScratch[wPtr++] = prev;
        _wireScratch[wPtr++] = cur;
      }
    }
  }
  state.wireIndexCount = wPtr;
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, state.wireIbo);
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, _wireScratch.subarray(0, wPtr), gl.STATIC_DRAW);

  state.lastMeshRef = meshData.verts;
  state.lastMeshW = width;
  state.lastMeshH = height;
  state.lastSphereKey = sphereKey;
}

/**
 * Render the unified full-head 3D Face Mesh (468-pt face + 3-ring cranium/ear/hair dome)
 * in a single hardware depth-buffered WebGL pass — zero duplicate 2D ghost layer.
 */
export function renderHeadFaceMesh3D(params: HeadFaceMeshRenderParams): void {
  const {
    outCtx,
    headCanvas,
    maskTexCanvas,
    maskVersion = 0,
    hairFieldCanvas = null,
    hairFieldVersion = 0,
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
    wireOnly = false,
    neck = null,
    depthMapCanvas = null,
    depthMapVersion = 0,
    depthMapStrength = 1,
  } = params;

  const hairSway = Math.max(0, Math.min(2.2, (headSphere.hairSway ?? DEFAULT_HAIR_SWAY) * getParamValue('hair.sway.amplitude')));
  const reliefScale = Math.max(0.3, Math.min(2.2, (headSphere.meshDepthScale ?? DEFAULT_FACEMESH_DEPTH) * getParamValue('head.reliefScale')));
  const invCamDist = 1.0 / (Math.max(width, height) * 3.0);

  // Real WebGL depth-buffered full-head 3D mesh (face + cranium + ears + hair).
  const state = initFaceMeshGl(width, height);
  if (!state) {
    if (showWireframe || wireOnly) {
      drawHeadPivotCrosshair(outCtx, sphere.pivotX, sphere.pivotY, Math.max(8, sphere.rx * 0.065));
    }
    return;
  }

  const sphereKey = [
    Math.round(sphere.cx),
    Math.round(sphere.cy),
    Math.round(sphere.rx),
    Math.round(sphere.ry),
    Math.round(sphere.rz),
    Math.round(sphere.capsuleStraight * 100),
    Math.round(sphere.tiltRad * 1000),
    headSphere.meshData?.hairMaskDataUrl ? 1 : 0,
    headSphere.chinDrop ?? 0,
  ].join(':');

  if (
    state.lastMeshRef !== meshData.verts ||
    state.lastMeshW !== width ||
    state.lastMeshH !== height ||
    state.lastSphereKey !== sphereKey
  ) {
    uploadMeshGeometry(state, meshData, sphere, headSphere, width, height, sphereKey);
  }

  const { gl } = state;
  gl.useProgram(state.program);

  if (!wireOnly) {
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

    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, state.maskTex);
    if (
      state.lastMaskCanvas !== maskTexCanvas ||
      state.lastMaskVersion !== maskVersion ||
      state.lastMaskW !== width ||
      state.lastMaskH !== height
    ) {
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, maskTexCanvas);
      state.lastMaskCanvas = maskTexCanvas;
      state.lastMaskVersion = maskVersion;
      state.lastMaskW = width;
      state.lastMaskH = height;
    }
    gl.uniform1i(state.locMaskTex, 1);

    if (state.hasVertexTexSupport && hairFieldCanvas) {
      gl.activeTexture(gl.TEXTURE2);
      gl.bindTexture(gl.TEXTURE_2D, state.hairFieldTex);
      if (
        state.lastHairFieldCanvas !== hairFieldCanvas ||
        state.lastHairFieldVersion !== hairFieldVersion
      ) {
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, hairFieldCanvas);
        state.lastHairFieldCanvas = hairFieldCanvas;
        state.lastHairFieldVersion = hairFieldVersion;
      }
      gl.uniform1i(state.locHairFieldTex, 2);
      gl.uniform1f(state.locHasHairField, 1.0);
    } else {
      gl.uniform1f(state.locHasHairField, 0.0);
    }

    const effDepthStrength = Math.max(0, Math.min(1.8, depthMapStrength));
    if (state.hasVertexTexSupport && depthMapCanvas && effDepthStrength > 0.004) {
      gl.activeTexture(gl.TEXTURE3);
      gl.bindTexture(gl.TEXTURE_2D, state.depthTex);
      if (
        state.lastDepthCanvas !== depthMapCanvas ||
        state.lastDepthVersion !== depthMapVersion
      ) {
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, depthMapCanvas);
        state.lastDepthCanvas = depthMapCanvas;
        state.lastDepthVersion = depthMapVersion;
      }
      gl.uniform1i(state.locDepthTex, 3);
      gl.uniform1f(state.locHasDepthTex, 1.0);
      gl.uniform1f(state.locDepthStrength, effDepthStrength);
      gl.uniform1f(state.locDepthVolScale, sphere.rz * 0.42 * effDepthStrength);
    } else {
      gl.uniform1f(state.locHasDepthTex, 0.0);
      gl.uniform1f(state.locDepthStrength, 0.0);
      gl.uniform1f(state.locDepthVolScale, 0.0);
    }
  } else {
    gl.uniform1f(state.locHasHairField, 0.0);
    gl.uniform1f(state.locHasDepthTex, 0.0);
    gl.uniform1f(state.locDepthStrength, 0.0);
    gl.uniform1f(state.locDepthVolScale, 0.0);
  }

  fillRotMat3(yaw, pitch, roll, _rotMat3);
  const clampLag = (cur: number, target: number, maxDiff: number) =>
    cur + Math.max(-maxDiff, Math.min(maxDiff, target - cur));

  if (wireOnly) {
    fillRotMat3(yaw, pitch, roll, _hairRotMat3);
    fillRotMat3(yaw, pitch, roll, _hairHangRotMat3);
  } else {
    const springs = updateHairSprings(yaw, pitch, roll, timeSec, hairSway);
    // Cohesive hair follow: hair tracks head rotation smoothly as ONE whole with only
    // subtle damped secondary micro-motion (never splits or shears away from the skull!).
    const hairYaw = clampLag(yaw, yaw * 0.84 + springs.mid.yaw * 0.16, 0.036);
    const hairPitch = clampLag(pitch, pitch * 0.86 + springs.mid.pitch * 0.14, 0.028);
    const hairRoll = clampLag(roll, roll * 0.82 + springs.mid.roll * 0.18, 0.038);
    fillRotMat3(hairYaw, hairPitch, hairRoll, _hairRotMat3);

    // Lower lateral hair tips keep high head-follow cohesion (~86%+) plus a soft extra
    // damped spring lag so tips breathe naturally without tearing from upper hair!
    const drapeYaw = clampLag(yaw * 0.90, yaw * 0.72 + springs.drape.yaw * 0.24, 0.044);
    const drapePitch = clampLag(pitch * 0.90, pitch * 0.74 + springs.drape.pitch * 0.22, 0.034);
    const drapeRoll = clampLag(roll * 0.90, roll * 0.72 + springs.drape.roll * 0.24, 0.046);
    fillRotMat3(drapeYaw, drapePitch, drapeRoll, _hairHangRotMat3);
  }

  const poseMag = Math.hypot(yaw, pitch);
  const maxDepth = Math.max(sphere.rx, sphere.ry, sphere.rz) * 4.2;

  gl.uniform3f(state.locPivot, sphere.pivotX, sphere.pivotY, sphere.pivotZ);
  gl.uniform2f(state.locProjCenter, sphere.cx, sphere.cy);
  gl.uniform2f(state.locViewport, width, height);
  gl.uniformMatrix3fv(state.locRot, false, _rotMat3);
  gl.uniformMatrix3fv(state.locHairRot, false, _hairRotMat3);
  gl.uniformMatrix3fv(state.locHairHangRot, false, _hairHangRotMat3);
  gl.uniform1f(state.locHairVolDepth, wireOnly ? 0 : sphere.rz * 0.15);
  gl.uniform1f(state.locInvCamDist, invCamDist);
  gl.uniform1f(state.locMaxDepth, maxDepth);
  gl.uniform1f(state.locReliefScale, reliefScale);
  gl.uniform1f(state.locPoseMag, poseMag);
  gl.uniform1f(state.locHairSwayWeight, wireOnly ? 0 : Math.min(1, hairSway) * getParamValue('hair.layerWeight'));
  gl.uniform1f(state.locCrownCutY, sphere.cy - sphere.ry * 0.15);
  gl.uniform1f(state.locJawHangY, sphere.pivotY + sphere.ry * 0.04);
  gl.uniform1f(state.locNeckCenterX, sphere.pivotX);
  gl.uniform1f(state.locJawHalfW, Math.max(24, sphere.rx * 0.52));

  gl.bindBuffer(gl.ARRAY_BUFFER, state.vbo);
  const strideBytes = FLOATS_PER_VERT * 4;
  if (state.locRest >= 0) {
    gl.enableVertexAttribArray(state.locRest);
    gl.vertexAttribPointer(state.locRest, 3, gl.FLOAT, false, strideBytes, 0);
  }
  if (state.locEdgeAlpha >= 0) {
    gl.enableVertexAttribArray(state.locEdgeAlpha);
    gl.vertexAttribPointer(state.locEdgeAlpha, 1, gl.FLOAT, false, strideBytes, 3 * 4);
  }
  if (state.locOuterMix >= 0) {
    gl.enableVertexAttribArray(state.locOuterMix);
    gl.vertexAttribPointer(state.locOuterMix, 1, gl.FLOAT, false, strideBytes, 4 * 4);
  }

  gl.clearColor(0, 0, 0, 0);
  gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
  gl.enable(gl.DEPTH_TEST);
  gl.depthFunc(gl.LESS);
  // Open single-shell face mesh relies on DEPTH_TEST rather than CULL_FACE so thin
  // closed-lip inner mouth triangles and steep turned temple/cheek triangles never vanish.
  gl.disable(gl.CULL_FACE);
  gl.enable(gl.BLEND);
  gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

  const followLoc = gl.getAttribLocation(state.program, 'aFollow');
  if (followLoc >= 0) {
    gl.disableVertexAttribArray(followLoc);
    gl.vertexAttrib1f(followLoc, 1);
  }
  if (neck && !wireOnly) {
    drawWeldedNeck(state, neck, sphere, showWireframe, yaw, pitch, roll);
    // Re-point the shared attributes back at the head mesh.
    gl.bindBuffer(gl.ARRAY_BUFFER, state.vbo);
    if (state.locRest >= 0) gl.vertexAttribPointer(state.locRest, 3, gl.FLOAT, false, strideBytes, 0);
    if (state.locEdgeAlpha >= 0) gl.vertexAttribPointer(state.locEdgeAlpha, 1, gl.FLOAT, false, strideBytes, 3 * 4);
    if (state.locOuterMix >= 0) gl.vertexAttribPointer(state.locOuterMix, 1, gl.FLOAT, false, strideBytes, 4 * 4);
  }

  if (!wireOnly) {
    gl.uniform1f(state.locIsWire, 0.0);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, state.ibo);
    gl.drawElements(gl.TRIANGLES, state.triIndexCount, gl.UNSIGNED_SHORT, 0);
  }

  if (showWireframe || wireOnly) {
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
  if (showWireframe || wireOnly) {
    drawHeadPivotCrosshair(outCtx, sphere.pivotX, sphere.pivotY, Math.max(8, sphere.rx * 0.065));
  }
  outCtx.restore();
}
