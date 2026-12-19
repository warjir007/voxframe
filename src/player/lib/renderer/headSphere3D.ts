// True 3D rigid textured head-sphere renderer (WebGL).
//
// Replaces the legacy 2D pixel lattice warp (`applyHeadPoseWarp` / `getHeadRigidHull`).
// The complete animated head face (skin, mouth/teeth/tongue, brows, eyes/lids,
// photo blink, VFX) is rendered once in neutral head space onto an offscreen
// canvas, masked strictly to the head+hair contour (never dragging collar or
// shoulders), and mapped onto a real 3D rigid ellipsoid/sphere rotated around
// the cervical neck pivot with depth testing, backface culling, and smooth
// perspective projection.
//
// If WebGL is unavailable, falls back cleanly to a rigid affine rotation of the
// masked head layer around the neck pivot — still zero 2D lattice distortion.

import type { FaceLandmarks, HeadSphereConfig } from '../../../core/types';
import { smoothstep } from './math';

export interface HeadSphereGeometry {
  cx: number;
  cy: number;
  rx: number;
  ry: number;
  rz: number;
  pivotX: number;
  pivotY: number;
  pivotZ: number;
  capsuleStraight: number; // 0 = ellipsoid/sphere, 0.01..0.65 = rigid rounded capsule
  tiltRad: number;         // Rest-pose head axis tilt alignment in radians
  jawStrength: number;     // Chin/jaw depth relief 0..1 (0 = plain ellipsoid/capsule)
}

export interface HeadSphereRenderParams {
  outCtx: CanvasRenderingContext2D;
  headCanvas: HTMLCanvasElement;
  width: number;
  height: number;
  sphere: HeadSphereGeometry;
  yaw: number;
  pitch: number;
  roll: number;
  isMiniature: boolean;
  effScale: number;
  showWireframe: boolean;
  maskTexCanvas: HTMLCanvasElement;
  headMaskPixels?: Uint8Array | null;
  depthCanvas?: HTMLCanvasElement | null;
  backCanvas?: HTMLCanvasElement | null;
  depthScale?: number;
  relight?: number;
  ao?: { chinY01: number; noseY01: number } | null;
}

export interface HeadLayerCache {
  maskCanvas: HTMLCanvasElement;
  eraseCanvas: HTMLCanvasElement;
  bgPatchCanvas: HTMLCanvasElement;
  hasTransparentBg: boolean;
  minY: number;
  maxY: number;
  key: string;
  width: number;
  height: number;
}

export interface ComputeHeadSphereInput {
  width: number;
  height: number;
  headCx: number;
  eyeMidY: number;
  chinY: number;
  faceH: number;
  eyeSpan: number;
  mouthCenterX: number;
  perspSin: number;
  neckPivotX: number;
  neckPivotY: number;
  facePolyXY: Float32Array;
  facePolyCount: number;
  faceContourActive: boolean;
  faceRigidMarginPx: number;
  hairPolyXY: Float32Array;
  hairPolyCount: number;
  hairContourActive: boolean;
  headSphere?: HeadSphereConfig;
}

const SEG_LON = 48;
const SEG_LAT = 36;
const LON_MAX = Math.PI * 0.68; // ±122° wraps smoothly past side rims

const VERT_SRC = `
attribute vec3 aUnit;
attribute float aRim;
attribute vec2 aUvBase;

uniform vec3 uCenter;
uniform vec3 uRadii;
uniform vec3 uPivot;
uniform vec2 uViewport;
uniform mat3 uRot;
uniform float uInvCamDist;
uniform float uPerspBlend;
uniform float uMaxDepth;
uniform float uCapsuleStraight;
uniform float uTiltCos;
uniform float uTiltSin;
uniform float uJawStrength;
uniform sampler2D uDepthTex;
uniform float uDepthScale;

varying vec2 vUv;
varying float vRim;
varying vec2 vEquUv;
varying vec3 vN;
varying float vUnitZ;

void main() {
  vec3 unitShape = aUnit;
  float s = clamp(uCapsuleStraight, 0.0, 0.65);
  if (s > 0.001) {
    float signY = aUnit.y < 0.0 ? -1.0 : 1.0;
    float absY = clamp(abs(aUnit.y), 0.0, 1.0);
    float t = asin(absY) * 0.63661977237; // 2 / PI -> 0..1
    float cLat = max(0.0002, sqrt(max(0.0, 1.0 - absY * absY)));
    vec2 dirXZ = vec2(aUnit.x, aUnit.z) / cLat;
    float band = 0.34;
    float capY;
    float rMul;
    if (t <= band) {
      capY = signY * (t / band) * s;
      rMul = 1.0;
    } else {
      float u = (t - band) / (1.0 - band);
      float theta = u * 1.57079632679;
      capY = signY * (s + (1.0 - s) * sin(theta));
      rMul = cos(theta);
    }
    unitShape = vec3(dirXZ.x * rMul, capY, dirXZ.y * rMul);
  }

  if (uJawStrength > 0.001) {
    // Chin/jaw depth relief: bulges the lower-front surface outward (depth only,
    // rest-pose silhouette unchanged), so pitch/yaw foreshortening of the jaw
    // reads as a real head with a mandible instead of a smooth ellipsoid.
    float below = smoothstep(0.05, -0.55, unitShape.y);
    float front = max(0.0, unitShape.z);
    unitShape.z += uJawStrength * 0.24 * below * front * front;
  }

  // Equirectangular coords of the rest-pose sphere (front centre = u 0.5).
  float equU = atan(aUnit.x, aUnit.z) * 0.15915494 + 0.5;
  float equV = 0.5 - asin(clamp(aUnit.y, -1.0, 1.0)) * 0.31830988;
  vEquUv = vec2(equU, equV);
  vUnitZ = aUnit.z;
  // Depth relief (3D-photo style): bulge the front surface along the view
  // axis from a monocular depth map (Depth Anything V2). Front hemisphere
  // only, tapered to zero at the rim, so the silhouette never changes.
  if (uDepthScale > 0.001 && aUnit.z > 0.0) {
    float d = texture2D(uDepthTex, vec2(equU, equV)).r;
    unitShape.z += uDepthScale * 0.9 * max(0.0, d - 0.45) * aUnit.z;
  }

  vec3 local = unitShape * uRadii;
  vec2 unrotLocal = vec2(
    local.x * uTiltCos - local.y * uTiltSin,
    local.x * uTiltSin + local.y * uTiltCos
  );
  vec3 worldRest = uCenter + vec3(unrotLocal, local.z);
  vec3 rel = worldRest - uPivot;
  vec3 rotRel = uRot * rel;
  vec3 world = uPivot + rotRel;

  // Ellipsoid normal (approximate for relief/capsule) for cheap relighting.
  vec3 nLocal = normalize(unitShape / uRadii);
  vec3 nRest = vec3(
    nLocal.x * uTiltCos - nLocal.y * uTiltSin,
    nLocal.x * uTiltSin + nLocal.y * uTiltCos,
    nLocal.z
  );
  vN = uRot * nRest;

  float denom = max(0.35, 1.0 - world.z * uInvCamDist * uPerspBlend);
  float projX = uPivot.x + (world.x - uPivot.x) / denom;
  float projY = uPivot.y + (world.y - uPivot.y) / denom;

  float ndcX = (projX / uViewport.x) * 2.0 - 1.0;
  float ndcY = 1.0 - (projY / uViewport.y) * 2.0;
  float ndcZ = clamp(-world.z / uMaxDepth, -0.95, 0.95);

  gl_Position = vec4(ndcX, ndcY, ndcZ, 1.0);
  vUv = worldRest.xy / uViewport;
  vRim = aRim;
}
`;

const FRAG_SRC = `
precision mediump float;

uniform sampler2D uHeadTex;
uniform sampler2D uMaskTex;
uniform sampler2D uBackTex;
uniform float uIsWire;
uniform float uHasBack;
uniform float uRelight;
uniform vec4 uAoParams; // x: chin uv.y, y: nose uv.y

varying vec2 vUv;
varying float vRim;
varying vec2 vEquUv;
varying vec3 vN;
varying float vUnitZ;

void main() {
  if (uIsWire > 0.5) {
    gl_FragColor = vec4(0.18 * 0.52, 0.85 * 0.52, 0.98 * 0.52, 0.52);
    return;
  }
  vec2 uv = clamp(vUv, vec2(0.0), vec2(1.0));
  vec4 col = texture2D(uHeadTex, uv);
  // Back-of-head completion texture, sampled equirectangularly in the
  // wrapped zone beyond the photo rim (u shifted so the back view centres).
  if (uHasBack > 0.5) {
    float backW = smoothstep(0.10, -0.20, vUnitZ);
    if (backW > 0.001) {
      vec4 back = texture2D(uBackTex, vec2(fract(vEquUv.x - 0.5), clamp(vEquUv.y, 0.0, 1.0)));
      col.rgb = mix(col.rgb, back.rgb, backW * back.a);
      col.a = mix(col.a, 1.0, backW * back.a);
    }
  }
  // Crisp mask edge: removes the light halo left by the feathered 2D mask when
  // the head rotates, while keeping a smooth, non-aliased transition.
  float m = smoothstep(0.02, 0.45, texture2D(uMaskTex, uv).a);
  float alpha = col.a * m;
  // Cheap relight: world-space directional key + analytic AO (under-chin
  // core shadow, nose wings) so the rotating head stops reading as a sticker.
  if (uRelight > 0.001) {
    vec3 n = normalize(vN);
    vec3 L = normalize(vec3(-0.32, -0.62, 0.72));
    float diff = max(dot(n, L), 0.0);
    float ao = 1.0 - 0.38 * smoothstep(uAoParams.x - 0.035, uAoParams.x + 0.06, uv.y) * uRelight;
    float noseD = distance(vec2(uv.x * 1.6, uv.y), vec2(0.8, uAoParams.y));
    ao *= 1.0 - 0.22 * smoothstep(0.16, 0.0, noseD) * uRelight;
    float shade = mix(1.0, (0.66 + 0.46 * diff) * ao, uRelight);
    col.rgb = min(col.rgb * shade, vec3(1.0));
  }
  if (alpha < 0.004) discard;
  gl_FragColor = vec4(col.rgb * vRim * alpha, alpha);
}
`;

interface GlState {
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
  depthTex: WebGLTexture;
  backTex: WebGLTexture;
  lastDepthCanvas: HTMLCanvasElement | null;
  lastBackCanvas: HTMLCanvasElement | null;
  lastMaskCanvas: HTMLCanvasElement | null;
  lastMaskW: number;
  lastMaskH: number;
  lastHeadW: number;
  lastHeadH: number;
  locUnit: number;
  locRim: number;
  locUvBase: number;
  locCenter: WebGLUniformLocation | null;
  locRadii: WebGLUniformLocation | null;
  locPivot: WebGLUniformLocation | null;
  locViewport: WebGLUniformLocation | null;
  locRot: WebGLUniformLocation | null;
  locInvCamDist: WebGLUniformLocation | null;
  locPerspBlend: WebGLUniformLocation | null;
  locMaxDepth: WebGLUniformLocation | null;
  locCapsuleStraight: WebGLUniformLocation | null;
  locTiltCos: WebGLUniformLocation | null;
  locTiltSin: WebGLUniformLocation | null;
  locJawStrength: WebGLUniformLocation | null;
  locDepthTex: WebGLUniformLocation | null;
  locDepthScale: WebGLUniformLocation | null;
  locBackTex: WebGLUniformLocation | null;
  locHasBack: WebGLUniformLocation | null;
  locRelight: WebGLUniformLocation | null;
  locAoParams: WebGLUniformLocation | null;
  locHeadTex: WebGLUniformLocation | null;
  locMaskTex: WebGLUniformLocation | null;
  locIsWire: WebGLUniformLocation | null;
}

let _glState: GlState | null = null;
let _glUnavailable = false;
let _headCanvas: HTMLCanvasElement | null = null;
let _headCtx: CanvasRenderingContext2D | null = null;
let _layerCache: HeadLayerCache | null = null;
let _fallbackCanvas: HTMLCanvasElement | null = null;
let _fallbackCtx: CanvasRenderingContext2D | null = null;
let _segMaskUrl = '';
let _segMaskImg: HTMLImageElement | null = null;
let _segMaskReady = false;
let _segMaskVersion = 0;

// Decoded auxiliary canvases (depth map / back-of-head texture), keyed by URL.
const _auxCache = new Map<string, { canvas: HTMLCanvasElement; ready: boolean }>();

export function getDecodedAuxCanvas(url?: string | null): HTMLCanvasElement | null {
  if (!url) return null;
  let e = _auxCache.get(url);
  if (!e) {
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    e = { canvas, ready: false };
    _auxCache.set(url, e);
    const img = new Image();
    img.onload = () => {
      canvas.width = img.naturalWidth;
      canvas.height = img.naturalHeight;
      ctx?.drawImage(img, 0, 0);
      e!.ready = true;
    };
    img.src = url;
  }
  return e.ready ? e.canvas : null;
}

function getDecodedHairMaskImage(url?: string): { img: HTMLImageElement | null; version: number } {
  if (!url) {
    if (_segMaskUrl) {
      _segMaskUrl = '';
      _segMaskImg = null;
      _segMaskReady = false;
      _segMaskVersion++;
    }
    return { img: null, version: 0 };
  }
  if (url !== _segMaskUrl) {
    _segMaskUrl = url;
    _segMaskReady = false;
    const img = new Image();
    img.onload = () => {
      if (_segMaskUrl === url) {
        _segMaskReady = true;
        _segMaskVersion++;
      }
    };
    img.src = url;
    _segMaskImg = img;
  }
  return {
    img: _segMaskReady && _segMaskImg && _segMaskImg.naturalWidth > 0 ? _segMaskImg : null,
    version: _segMaskReady ? _segMaskVersion : 0,
  };
}

// Zero-allocation mat3 uniform (column-major for WebGL).
const _rotMat3 = new Float32Array(9);

export function getHeadTextureCanvas(width: number, height: number): {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
} | null {
  if (!_headCanvas) {
    _headCanvas = document.createElement('canvas');
    _headCtx = _headCanvas.getContext('2d');
  }
  if (_headCanvas.width !== width || _headCanvas.height !== height) {
    _headCanvas.width = width;
    _headCanvas.height = height;
    _headCtx = _headCanvas.getContext('2d');
  }
  if (!_headCtx) return null;
  return { canvas: _headCanvas, ctx: _headCtx };
}

/** Compute rigid 3D sphere/ellipsoid bounds enclosing the head, ears, and hair. */
export function computeHeadSphereGeometry(i: ComputeHeadSphereInput): HeadSphereGeometry {
  const {
    width,
    height,
    eyeMidY,
    chinY,
    faceH,
    eyeSpan,
    mouthCenterX,
    perspSin,
    neckPivotX,
    neckPivotY,
    facePolyXY,
    facePolyCount,
    faceContourActive,
    faceRigidMarginPx,
    hairPolyXY,
    hairPolyCount,
    hairContourActive,
    headSphere,
  } = i;

  if (headSphere && headSphere.enabled) {
    const cx = (headSphere.cx / 1000) * width;
    const cy = (headSphere.cy / 1000) * height;
    const rx = Math.max(24, (headSphere.rx / 1000) * width);
    const ry = Math.max(24, (headSphere.ry / 1000) * height);
    const rz = Math.max(24, Math.min(rx, ry) * (headSphere.depthScale ?? 0.86));
    const pivotX =
      typeof headSphere.pivotX === 'number'
        ? (headSphere.pivotX / 1000) * width
        : neckPivotX;
    const pivotY =
      typeof headSphere.pivotY === 'number'
        ? (headSphere.pivotY / 1000) * height
        : neckPivotY;
    const capsuleStraight =
      headSphere.shape === 'capsule'
        ? Math.max(0, Math.min(0.65, headSphere.capsuleStraight ?? 0.28))
        : 0;
    const tiltRad =
      typeof headSphere.headTiltDeg === 'number' && Number.isFinite(headSphere.headTiltDeg)
        ? (Math.max(-35, Math.min(35, headSphere.headTiltDeg)) * Math.PI) / 180
        : 0;
    const jawStrength =
      typeof headSphere.jawStrength === 'number' && Number.isFinite(headSphere.jawStrength)
        ? Math.max(0, Math.min(1, headSphere.jawStrength))
        : 0;
    return {
      cx,
      cy,
      rx,
      ry,
      rz,
      pivotX,
      pivotY,
      pivotZ: -rz * 0.28,
      capsuleStraight,
      tiltRad,
      jawStrength,
    };
  }

  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  let usedContour = false;

  if (faceContourActive && facePolyCount >= 3) {
    for (let k = 0; k < facePolyCount; k++) {
      const px = facePolyXY[k * 2];
      const py = facePolyXY[k * 2 + 1];
      if (px < minX) minX = px;
      if (px > maxX) maxX = px;
      if (py < minY) minY = py;
      if (py > maxY) maxY = py;
    }
    usedContour = true;
  }
  if (hairContourActive && hairPolyCount >= 3) {
    for (let k = 0; k < hairPolyCount; k++) {
      const px = hairPolyXY[k * 2];
      const py = hairPolyXY[k * 2 + 1];
      if (px < minX) minX = px;
      if (px > maxX) maxX = px;
      if (py < minY) minY = py;
      if (py > maxY) maxY = py;
    }
    usedContour = true;
  }

  let cx: number;
  let cy: number;
  let rx: number;
  let ry: number;

  if (usedContour && Number.isFinite(minX) && maxX > minX + 16 && maxY > minY + 16) {
    const padX = Math.max(8, faceRigidMarginPx * 1.1 + eyeSpan * 0.22);
    const padTop = Math.max(10, hairContourActive ? faceRigidMarginPx * 0.9 + faceH * 0.08 : faceH * 0.42);
    const padBot = Math.max(4, faceH * 0.05);
    minX = Math.max(0, minX - padX);
    maxX = Math.min(width, maxX + padX);
    minY = Math.max(0, minY - padTop);
    maxY = Math.min(height, Math.min(chinY + faceH * 0.14, maxY + padBot));
    cx = (minX + maxX) * 0.5;
    cy = (minY + maxY) * 0.5;
    rx = Math.max(40, (maxX - minX) * 0.5);
    ry = Math.max(44, (maxY - minY) * 0.5);
  } else {
    const eyeMidX = mouthCenterX;
    const topY = Math.max(0, eyeMidY - faceH * 1.18);
    const botY = Math.min(height, chinY + faceH * 0.06);
    cx = (eyeMidX + i.headCx) * 0.5 - perspSin * faceH * 0.08;
    cy = (topY + botY) * 0.5;
    rx = Math.max(42, eyeSpan * 1.62);
    ry = Math.max(48, (botY - topY) * 0.5);
  }

  // Natural head depth proportional to width/height so rotation feels truly spherical
  // without extreme wide-angle bulging.
  const rz = Math.max(36, Math.min(rx, ry) * 0.86);

  return {
    cx,
    cy,
    rx,
    ry,
    rz,
    pivotX: neckPivotX,
    pivotY: neckPivotY,
    pivotZ: -rz * 0.28,
    capsuleStraight: 0,
    tiltRad: 0,
    jawStrength: 0,
  };
}

function buildMaskKey(
  sourceCanvas: HTMLCanvasElement,
  width: number,
  height: number,
  landmarks: FaceLandmarks,
  sphere: HeadSphereGeometry,
  faceContourActive: boolean,
  hairContourActive: boolean,
  facePolyCount: number,
  hairPolyCount: number,
  faceRigidMarginPx: number
): string {
  const srcTag = sourceCanvas.width * 10000 + sourceCanvas.height;
  const hs = landmarks.headSphere;
  const segMaskInfo = getDecodedHairMaskImage(hs?.meshData?.hairMaskDataUrl);
  const hsKey = hs?.enabled
    ? `HS:${hs.shape ?? 'sphere'}:SM${segMaskInfo.version}:${Math.round((hs.capsuleStraight ?? 0) * 100)}:${Math.round(hs.headTiltDeg ?? 0)}:${Math.round(hs.cx)}:${Math.round(hs.cy)}:${Math.round(hs.rx)}:${Math.round(hs.ry)}:${hs.featherPx ?? 5}:${hs.maskMode ?? 'sphere'}`
    : 'HS:auto';
  return [
    srcTag,
    width,
    height,
    hsKey,
    Math.round(sphere.cx),
    Math.round(sphere.cy),
    Math.round(sphere.rx),
    Math.round(sphere.ry),
    faceContourActive ? 1 : 0,
    hairContourActive ? 1 : 0,
    facePolyCount,
    hairPolyCount,
    Math.round(faceRigidMarginPx),
    Math.round(landmarks.chinBottom.x),
    Math.round(landmarks.chinBottom.y),
    Math.round(landmarks.leftEye.x),
    Math.round(landmarks.rightEye.x),
    Math.round(landmarks.faceTop?.y ?? 0),
    Math.round(landmarks.hairTop?.y ?? 0),
  ].join('|');
}

/**
 * Trace a rigid rounded capsule (matching the WebGL vertex shader C1 profile)
 * or pure ellipse when `capsuleStraight <= 0.001`, rotated by `tiltRad`.
 */
function traceCapsuleOrEllipse(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  capsuleStraight: number,
  tiltRad: number
): void {
  ctx.beginPath();
  if (capsuleStraight <= 0.001) {
    ctx.ellipse(cx, cy, rx, ry, tiltRad, 0, Math.PI * 2);
    ctx.closePath();
    return;
  }
  const s = Math.max(0, Math.min(0.65, capsuleStraight));
  const halfShaft = ry * s;
  const capRy = Math.max(2, ry * (1 - s));
  const cosT = Math.cos(tiltRad);
  const sinT = Math.sin(tiltRad);
  const tx = (lx: number, ly: number) => cx + lx * cosT - ly * sinT;
  const ty = (lx: number, ly: number) => cy + lx * sinT + ly * cosT;

  const arcSteps = 20;
  // Bottom dome: angle 0 -> PI around (0, +halfShaft)
  for (let i = 0; i <= arcSteps; i++) {
    const a = (i / arcSteps) * Math.PI;
    const lx = Math.cos(a) * rx;
    const ly = halfShaft + Math.sin(a) * capRy;
    if (i === 0) ctx.moveTo(tx(lx, ly), ty(lx, ly));
    else ctx.lineTo(tx(lx, ly), ty(lx, ly));
  }
  // Top dome: angle PI -> 2*PI around (0, -halfShaft)
  for (let i = 0; i <= arcSteps; i++) {
    const a = Math.PI + (i / arcSteps) * Math.PI;
    const lx = Math.cos(a) * rx;
    const ly = -halfShaft + Math.sin(a) * capRy;
    ctx.lineTo(tx(lx, ly), ty(lx, ly));
  }
  ctx.closePath();
}

function traceContourHull(
  ctx: CanvasRenderingContext2D,
  sphere: HeadSphereGeometry,
  facePolyXY: Float32Array,
  facePolyCount: number,
  faceContourActive: boolean,
  faceRigidMarginPx: number,
  hairPolyXY: Float32Array,
  hairPolyCount: number,
  hairContourActive: boolean,
  chinY: number,
  faceH: number,
  scaleInset: number
): void {
  const pad = Math.max(-8, (faceRigidMarginPx + 4) - scaleInset);
  if ((faceContourActive && facePolyCount >= 3) || (hairContourActive && hairPolyCount >= 3)) {
    // Combine active face/hair contour points radially around sphere center so
    // the head mask stays strictly convex-smooth and never grabs collars/shoulders.
    const countA = faceContourActive && facePolyCount >= 3 ? facePolyCount : 0;
    const countB = hairContourActive && hairPolyCount >= 3 ? hairPolyCount : 0;
    const total = countA + countB;
    const pts: Array<{ x: number; y: number; a: number }> = [];
    const maxJawY = chinY + Math.max(4, faceH * 0.06) - scaleInset * 0.6;
    for (let i = 0; i < countA; i++) {
      const px = facePolyXY[i * 2];
      const py = Math.min(maxJawY, facePolyXY[i * 2 + 1]);
      const dx = px - sphere.cx;
      const dy = py - sphere.cy;
      const len = Math.max(1, Math.hypot(dx, dy));
      pts.push({
        x: px + (dx / len) * pad,
        y: Math.min(maxJawY, py + (dy / len) * pad),
        a: Math.atan2(dy, dx),
      });
    }
    for (let i = 0; i < countB; i++) {
      const px = hairPolyXY[i * 2];
      const py = Math.min(maxJawY, hairPolyXY[i * 2 + 1]);
      const dx = px - sphere.cx;
      const dy = py - sphere.cy;
      const len = Math.max(1, Math.hypot(dx, dy));
      pts.push({
        x: px + (dx / len) * pad,
        y: Math.min(maxJawY, py + (dy / len) * pad),
        a: Math.atan2(dy, dx),
      });
    }
    // If the user enabled a face contour without a separate hair contour, add
    // soft upper-crown dome points so the top of the hair rotates on the 3D sphere.
    if (countA >= 3 && countB === 0) {
      const crownRx = Math.max(20, sphere.rx - scaleInset * 0.8);
      const crownRy = Math.max(20, sphere.ry - scaleInset * 0.8);
      for (let k = 0; k <= 8; k++) {
        const ang = Math.PI + (k / 8) * Math.PI;
        const cxPt = sphere.cx + Math.cos(ang) * crownRx * 0.94;
        const cyPt = Math.max(0, sphere.cy + Math.sin(ang) * crownRy * 0.96);
        pts.push({
          x: cxPt,
          y: cyPt,
          a: Math.atan2(cyPt - sphere.cy, cxPt - sphere.cx),
        });
      }
    }
    if (total >= 3) {
      pts.sort((u, v) => u.a - v.a);
      ctx.beginPath();
      const first = pts[0];
      const last = pts[pts.length - 1];
      ctx.moveTo((last.x + first.x) * 0.5, (last.y + first.y) * 0.5);
      for (let i = 0; i < pts.length; i++) {
        const cur = pts[i];
        const nxt = pts[(i + 1) % pts.length];
        ctx.quadraticCurveTo(cur.x, cur.y, (cur.x + nxt.x) * 0.5, (cur.y + nxt.y) * 0.5);
      }
      ctx.closePath();
      return;
    }
  }

  // Anatomical egg/head oval: generous crown/hair width at top, tight jaw taper
  // ending strictly at the chin so shoulders and shirt collars never attach to the sphere.
  const rx = Math.max(24, sphere.rx - scaleInset);
  const ry = Math.max(28, sphere.ry - scaleInset);
  const cx = sphere.cx;
  const cy = sphere.cy;
  const jawMaxY = Math.min(cy + ry, chinY + Math.max(4, faceH * 0.05) - scaleInset * 0.6);
  const topY = cy - ry;
  const steps = 48;
  ctx.beginPath();
  for (let i = 0; i <= steps; i++) {
    const t = (i / steps) * Math.PI * 2;
    const s = Math.sin(t);
    const c = Math.cos(t);
    // Slightly fuller upper cranium, gently tapered jawline below mid-face.
    const widthFactor = s > 0 ? 1 - 0.16 * s * s : 1 + 0.02 * Math.abs(s);
    const x = cx + c * rx * widthFactor;
    const rawY = cy + s * ry;
    const y = s > 0 ? Math.min(jawMaxY, rawY) : Math.max(topY, rawY);
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
}

/**
 * Build/retrieve the cached head cutout mask, erase mask, and seamless
 * background-without-head inpaint patch (only rebuilt on portrait/anchor change).
 */
export function getHeadLayerCache(
  sourceCanvas: HTMLCanvasElement,
  sourcePixels: Uint8ClampedArray,
  width: number,
  height: number,
  landmarks: FaceLandmarks,
  sphere: HeadSphereGeometry,
  chinY: number,
  faceH: number,
  facePolyXY: Float32Array,
  facePolyCount: number,
  faceContourActive: boolean,
  faceRigidMarginPx: number,
  hairPolyXY: Float32Array,
  hairPolyCount: number,
  hairContourActive: boolean
): HeadLayerCache {
  const key = buildMaskKey(
    sourceCanvas,
    width,
    height,
    landmarks,
    sphere,
    faceContourActive,
    hairContourActive,
    facePolyCount,
    hairPolyCount,
    faceRigidMarginPx
  );
  if (
    _layerCache &&
    _layerCache.key === key &&
    _layerCache.width === width &&
    _layerCache.height === height
  ) {
    return _layerCache;
  }

  const maskCanvas = _layerCache?.maskCanvas ?? document.createElement('canvas');
  const eraseCanvas = _layerCache?.eraseCanvas ?? document.createElement('canvas');
  const bgPatchCanvas = _layerCache?.bgPatchCanvas ?? document.createElement('canvas');
  maskCanvas.width = width;
  maskCanvas.height = height;
  eraseCanvas.width = width;
  eraseCanvas.height = height;
  bgPatchCanvas.width = width;
  bgPatchCanvas.height = height;

  const mCtx = maskCanvas.getContext('2d');
  const eCtx = eraseCanvas.getContext('2d');
  const bCtx = bgPatchCanvas.getContext('2d');
  if (!mCtx || !eCtx || !bCtx) {
    return {
      maskCanvas,
      eraseCanvas,
      bgPatchCanvas,
      hasTransparentBg: false,
      minY: 0,
      maxY: height,
      key,
      width,
      height,
    };
  }

  // Detect transparent/cutout portrait quickly along upper border.
  let transpCount = 0;
  const sampleStep = 8;
  for (let x = 0; x < width; x += sampleStep) {
    if (sourcePixels[(2 * width + x) * 4 + 3] < 64) transpCount++;
  }
  const hasTransparentBg = transpCount > (width / sampleStep) * 0.35;

  // 1. Crisp soft-edged head mask (uses MediaPipe hair/head PNG mask when present!).
  const hs = landmarks.headSphere;
  const useWholeSphereMask = Boolean(hs?.enabled && (hs.maskMode ?? 'sphere') === 'sphere');
  const segMaskImg = hs?.enabled ? getDecodedHairMaskImage(hs.meshData?.hairMaskDataUrl).img : null;
  const useSegMask = Boolean(segMaskImg && (hs?.shape === 'facemesh' || (hs?.maskMode ?? 'sphere') === 'sphere'));
  const featherPx = hs?.enabled && typeof hs.featherPx === 'number'
    ? Math.max(0, Math.min(18, Math.round(hs.featherPx)))
    : Math.max(3, Math.min(8, Math.round(sphere.rx * 0.045)));
  mCtx.clearRect(0, 0, width, height);
  mCtx.save();
  if (featherPx > 0) mCtx.filter = `blur(${featherPx}px)`;
  mCtx.fillStyle = '#fff';
  if (useSegMask && segMaskImg) {
    mCtx.drawImage(segMaskImg, 0, 0, width, height);
  } else if (useWholeSphereMask) {
    traceCapsuleOrEllipse(
      mCtx,
      sphere.cx,
      sphere.cy,
      Math.max(12, sphere.rx - featherPx * 0.6),
      Math.max(12, sphere.ry - featherPx * 0.6),
      sphere.capsuleStraight,
      sphere.tiltRad
    );
    mCtx.fill();
  } else {
    traceContourHull(
      mCtx,
      sphere,
      facePolyXY,
      facePolyCount,
      faceContourActive,
      faceRigidMarginPx,
      hairPolyXY,
      hairPolyCount,
      hairContourActive,
      chinY,
      faceH,
      featherPx * 0.6
    );
    mCtx.fill();
  }
  mCtx.restore();

  // Respect existing transparent cutout alpha outside hair/ears.
  if (hasTransparentBg) {
    mCtx.save();
    mCtx.globalCompositeOperation = 'destination-in';
    mCtx.drawImage(sourceCanvas, 0, 0, width, height);
    mCtx.restore();
  }

  // 2. Base-layer erase mask: slightly dilated around crown/ears/hair so NO original
  //    static head rim, stray hair wisps, or shadow ghosts linger behind the 3D head,
  //    while keeping the stationary neck/collar strictly protected below the chin.
  const eraseDilate = Math.max(5, Math.round(Math.max(featherPx * 1.1, sphere.rx * 0.048)));
  eCtx.clearRect(0, 0, width, height);
  eCtx.save();
  eCtx.fillStyle = '#fff';
  if (useSegMask && segMaskImg) {
    // Multi-offset radial dilation covers hair tips and 256px mask softening edges.
    for (let k = 0; k < 8; k++) {
      const ang = (k / 8) * Math.PI * 2;
      eCtx.drawImage(
        segMaskImg,
        Math.cos(ang) * eraseDilate,
        Math.sin(ang) * eraseDilate,
        width,
        height
      );
    }
    eCtx.drawImage(segMaskImg, 0, 0, width, height);
    // Union with the user-fitted capsule/ellipse so missed hair/ears/hats are also cleared.
    traceCapsuleOrEllipse(
      eCtx,
      sphere.cx,
      sphere.cy,
      Math.max(12, sphere.rx + 2),
      Math.max(12, sphere.ry + 2),
      sphere.capsuleStraight,
      sphere.tiltRad
    );
    eCtx.fill();
  } else if (useWholeSphereMask) {
    const eraseOut = Math.max(2, Math.round(featherPx * 0.6));
    traceCapsuleOrEllipse(
      eCtx,
      sphere.cx,
      sphere.cy,
      Math.max(12, sphere.rx + eraseOut),
      Math.max(12, sphere.ry + eraseOut),
      sphere.capsuleStraight,
      sphere.tiltRad
    );
    eCtx.fill();
  } else {
    traceContourHull(
      eCtx,
      sphere,
      facePolyXY,
      facePolyCount,
      faceContourActive,
      faceRigidMarginPx,
      hairPolyXY,
      hairPolyCount,
      hairContourActive,
      chinY,
      faceH,
      -Math.max(2, featherPx * 0.5)
    );
    eCtx.fill();
  }
  eCtx.restore();

  // Protect stationary neck/collar zone right below chin from being erased.
  const neckGuardTop = Math.max(0, chinY - Math.max(2, faceH * 0.03));
  const neckGuardBot = Math.min(height, chinY + Math.max(10, faceH * 0.14));
  if (neckGuardBot > neckGuardTop) {
    eCtx.save();
    eCtx.globalCompositeOperation = 'destination-out';
    const neckProtectGrad = eCtx.createLinearGradient(0, neckGuardTop, 0, neckGuardBot);
    neckProtectGrad.addColorStop(0, 'rgba(0,0,0,0)');
    neckProtectGrad.addColorStop(1, 'rgba(0,0,0,1)');
    eCtx.fillStyle = neckProtectGrad;
    eCtx.fillRect(0, neckGuardTop, width, height - neckGuardTop);
    eCtx.restore();
  }

  // Softly feather the erase edge after dilation (kept solid inside the core).
  const eraseBlur = Math.max(2, Math.min(6, Math.round(featherPx * 0.75)));
  const eScratch = bCtx; // reuse bgPatchCanvas temporarily to blur without shrinking core
  eScratch.clearRect(0, 0, width, height);
  eScratch.save();
  eScratch.filter = `blur(${eraseBlur}px)`;
  eScratch.drawImage(eraseCanvas, 0, 0, width, height);
  eScratch.restore();
  eCtx.clearRect(0, 0, width, height);
  eCtx.drawImage(bgPatchCanvas, 0, 0, width, height);

  // 3. Build seamless opaque background patch behind the head so turning reveals
  //    clean background pixels instead of a static ghost face.
  const eData = eCtx.getImageData(0, 0, width, height).data;
  let minY = height;
  let maxY = 0;
  for (let y = 0; y < height; y++) {
    const rowOff = y * width;
    for (let x = 0; x < width; x += 2) {
      if (eData[(rowOff + x) * 4 + 3] > 12) {
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
        break;
      }
    }
  }
  if (minY > maxY) {
    const vertHalfExt =
      Math.abs(sphere.ry * Math.cos(sphere.tiltRad)) +
      Math.abs(sphere.rx * Math.sin(sphere.tiltRad));
    minY = Math.max(0, Math.floor(sphere.cy - vertHalfExt - 6));
    maxY = Math.min(height - 1, Math.ceil(sphere.cy + vertHalfExt + 6));
  }

  bCtx.clearRect(0, 0, width, height);
  if (!hasTransparentBg) {
    const outImg = bCtx.createImageData(width, height);
    const out = outImg.data;
    const padSample = Math.max(12, Math.round(sphere.rx * 0.1));
    const topY = Math.max(0, minY - Math.max(4, Math.round(eraseBlur * 1.2)));

    for (let y = minY; y <= maxY; y++) {
      let xL = -1;
      let xR = -1;
      const rowOff = y * width;
      for (let x = 0; x < width; x++) {
        if (eData[(rowOff + x) * 4 + 3] > 12) {
          xL = x;
          break;
        }
      }
      if (xL < 0) continue;
      for (let x = width - 1; x >= xL; x--) {
        if (eData[(rowOff + x) * 4 + 3] > 12) {
          xR = x;
          break;
        }
      }
      const sLx = Math.max(0, xL - padSample);
      const sRx = Math.min(width - 1, xR + padSample);
      // Sample small 3-row x 4-col clean strip outside left & right edges.
      let lR = 0, lG = 0, lB = 0, lC = 0;
      let rR = 0, rG = 0, rB = 0, rC = 0;
      for (let dy = -2; dy <= 2; dy += 2) {
        const sy = Math.max(0, Math.min(height - 1, y + dy));
        const sRow = sy * width;
        for (let k = 0; k < 4; k++) {
          const lx = Math.max(0, sLx - k);
          const rx = Math.min(width - 1, sRx + k);
          const lp = (sRow + lx) * 4;
          const rp = (sRow + rx) * 4;
          lR += sourcePixels[lp]; lG += sourcePixels[lp + 1]; lB += sourcePixels[lp + 2]; lC++;
          rR += sourcePixels[rp]; rG += sourcePixels[rp + 1]; rB += sourcePixels[rp + 2]; rC++;
        }
      }
      lR /= lC; lG /= lC; lB /= lC;
      rR /= rC; rG /= rC; rB /= rC;
      const span = Math.max(1, xR - xL);
      const crownT = y < sphere.cy ? smoothstep(minY, Math.max(minY + 14, sphere.cy - sphere.ry * 0.42), y) : 1;

      for (let x = xL; x <= xR; x++) {
        const p = (rowOff + x) * 4;
        const rawA = eData[p + 3];
        if (rawA <= 4) continue;
        const t = (x - xL) / span;
        let rr = lR + (rR - lR) * t;
        let gg = lG + (rG - lG) * t;
        let bb = lB + (rB - lB) * t;
        if (crownT < 1) {
          const tp = (topY * width + x) * 4;
          rr = sourcePixels[tp] * (1 - crownT) + rr * crownT;
          gg = sourcePixels[tp + 1] * (1 - crownT) + gg * crownT;
          bb = sourcePixels[tp + 2] * (1 - crownT) + bb * crownT;
        }
        // Solidify the core so blurred mask fringes never leak old head pixels.
        const outA = rawA >= 160 ? 255 : Math.min(255, Math.round(rawA * 1.55));
        out[p] = rr | 0;
        out[p + 1] = gg | 0;
        out[p + 2] = bb | 0;
        out[p + 3] = outA;
      }
    }
    bCtx.putImageData(outImg, 0, 0);
  }

  _layerCache = {
    maskCanvas,
    eraseCanvas,
    bgPatchCanvas,
    hasTransparentBg,
    minY,
    maxY,
    key,
    width,
    height,
  };
  return _layerCache;
}

/** Paint/erase the static rest-pose head on the base layer before compositing the 3D sphere. */
export function clearBaseHeadRegion(
  outCtx: CanvasRenderingContext2D,
  cache: HeadLayerCache,
  width: number,
  height: number
): void {
  if (cache.hasTransparentBg) {
    outCtx.save();
    outCtx.globalCompositeOperation = 'destination-out';
    outCtx.drawImage(cache.eraseCanvas, 0, 0, width, height);
    outCtx.restore();
  } else {
    outCtx.drawImage(cache.bgPatchCanvas, 0, 0, width, height);
  }
}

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

function initWebGL(width: number, height: number): GlState | null {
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

  // Build indexed unit-sphere mesh (6 floats per vertex: unitX, unitY, unitZ, rimShade, uvBaseX, uvBaseY).
  const stride = 6;
  const vertCount = (SEG_LAT + 1) * (SEG_LON + 1);
  const verts = new Float32Array(vertCount * stride);
  let vp = 0;
  for (let ilat = 0; ilat <= SEG_LAT; ilat++) {
    const lat = ((ilat / SEG_LAT) - 0.5) * Math.PI * 0.996;
    const cLat = Math.cos(lat);
    const sLat = Math.sin(lat);
    for (let ilon = 0; ilon <= SEG_LON; ilon++) {
      const lon = ((ilon / SEG_LON) * 2 - 1) * LON_MAX;
      const nx = cLat * Math.sin(lon);
      const ny = sLat;
      const nz = cLat * Math.cos(lon);
      let uvX = nx;
      let uvY = ny;
      if (nz < 0) {
        const r = Math.max(1e-5, Math.hypot(nx, ny));
        uvX = nx / r;
        uvY = ny / r;
      }
      // Subtle 3D ambient rim shading only on the wrapped side edge behind the silhouette.
      const rim = nz >= 0.14 ? 1.0 : 0.84 + 0.16 * smoothstep(-0.55, 0.14, nz);
      verts[vp++] = nx;
      verts[vp++] = ny;
      verts[vp++] = nz;
      verts[vp++] = rim;
      verts[vp++] = uvX;
      verts[vp++] = uvY;
    }
  }

  const rowStride = SEG_LON + 1;
  const triIdx = new Uint16Array(SEG_LAT * SEG_LON * 6);
  let tp = 0;
  for (let ilat = 0; ilat < SEG_LAT; ilat++) {
    for (let ilon = 0; ilon < SEG_LON; ilon++) {
      const i00 = ilat * rowStride + ilon;
      const i10 = i00 + 1;
      const i01 = i00 + rowStride;
      const i11 = i01 + 1;
      // CCW front-facing in GL NDC (canvas +Y down flips to GL -Y).
      triIdx[tp++] = i00;
      triIdx[tp++] = i01;
      triIdx[tp++] = i10;
      triIdx[tp++] = i10;
      triIdx[tp++] = i01;
      triIdx[tp++] = i11;
    }
  }

  // Sparse latitude/longitude wireframe for optional debug overlay.
  const wireList: number[] = [];
  for (let ilat = 0; ilat <= SEG_LAT; ilat += 4) {
    for (let ilon = 0; ilon < SEG_LON; ilon++) {
      const a = ilat * rowStride + ilon;
      wireList.push(a, a + 1);
    }
  }
  for (let ilon = 0; ilon <= SEG_LON; ilon += 4) {
    for (let ilat = 0; ilat < SEG_LAT; ilat++) {
      const a = ilat * rowStride + ilon;
      wireList.push(a, a + rowStride);
    }
  }
  const wireIdx = new Uint16Array(wireList);

  const vbo = gl.createBuffer()!;
  gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
  gl.bufferData(gl.ARRAY_BUFFER, verts, gl.STATIC_DRAW);

  const ibo = gl.createBuffer()!;
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ibo);
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, triIdx, gl.STATIC_DRAW);

  const wireIbo = gl.createBuffer()!;
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, wireIbo);
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, wireIdx, gl.STATIC_DRAW);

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
  const depthTex = makeTex();
  const backTex = makeTex();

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
    triIndexCount: triIdx.length,
    wireIndexCount: wireIdx.length,
    headTex,
    maskTex,
    depthTex,
    backTex,
    lastDepthCanvas: null,
    lastBackCanvas: null,
    lastMaskCanvas: null,
    lastMaskW: 0,
    lastMaskH: 0,
    lastHeadW: 0,
    lastHeadH: 0,
    locUnit: gl.getAttribLocation(program, 'aUnit'),
    locRim: gl.getAttribLocation(program, 'aRim'),
    locUvBase: gl.getAttribLocation(program, 'aUvBase'),
    locCenter: gl.getUniformLocation(program, 'uCenter'),
    locRadii: gl.getUniformLocation(program, 'uRadii'),
    locPivot: gl.getUniformLocation(program, 'uPivot'),
    locViewport: gl.getUniformLocation(program, 'uViewport'),
    locRot: gl.getUniformLocation(program, 'uRot'),
    locInvCamDist: gl.getUniformLocation(program, 'uInvCamDist'),
    locPerspBlend: gl.getUniformLocation(program, 'uPerspBlend'),
    locMaxDepth: gl.getUniformLocation(program, 'uMaxDepth'),
    locCapsuleStraight: gl.getUniformLocation(program, 'uCapsuleStraight'),
    locTiltCos: gl.getUniformLocation(program, 'uTiltCos'),
    locTiltSin: gl.getUniformLocation(program, 'uTiltSin'),
    locJawStrength: gl.getUniformLocation(program, 'uJawStrength'),
    locDepthTex: gl.getUniformLocation(program, 'uDepthTex'),
    locDepthScale: gl.getUniformLocation(program, 'uDepthScale'),
    locBackTex: gl.getUniformLocation(program, 'uBackTex'),
    locHasBack: gl.getUniformLocation(program, 'uHasBack'),
    locRelight: gl.getUniformLocation(program, 'uRelight'),
    locAoParams: gl.getUniformLocation(program, 'uAoParams'),
    locHeadTex: gl.getUniformLocation(program, 'uHeadTex'),
    locMaskTex: gl.getUniformLocation(program, 'uMaskTex'),
    locIsWire: gl.getUniformLocation(program, 'uIsWire'),
  };
  return _glState;
}

/** Compose R = Rz(roll) * Rx(pitch) * Ry(yaw) into column-major mat3 `_rotMat3`. */
function fillHeadRotMat3(yaw: number, pitch: number, roll: number, out: Float32Array): void {
  const cy = Math.cos(yaw);
  const sy = Math.sin(yaw);
  const cp = Math.cos(pitch);
  const sp = Math.sin(pitch);
  const cr = Math.cos(roll);
  const sr = Math.sin(roll);

  // Canvas coordinates (+X right, +Y down, +Z toward viewer):
  //   Ry(+yaw): (x,y,z) -> (cy*x + sy*z, y, -sy*x + cy*z)   [+Z turns right]
  //   Rx(+pitch): (x,y,z) -> (x, cp*y - sp*z, sp*y + cp*z) [+Z nods up]
  //   Rz(+roll): (x,y,z) -> (cr*x - sr*y, sr*x + cr*y, z)  [clockwise]
  // Column 0 (R * e_x)
  out[0] = cr * cy - sr * sp * sy;
  out[1] = sr * cy + cr * sp * sy;
  out[2] = -cp * sy;
  // Column 1 (R * e_y)
  out[3] = -sr * cp;
  out[4] = cr * cp;
  out[5] = sp;
  // Column 2 (R * e_z)
  out[6] = cr * sy + sr * sp * cy;
  out[7] = sr * sy - cr * sp * cy;
  out[8] = cp * cy;
}

/**
 * Render the animated head canvas texture onto the true 3D rigid sphere rotated
 * around the cervical neck pivot, then composite onto `outCtx`.
 */
export function renderHeadSphere3D(params: HeadSphereRenderParams): void {
  const {
    outCtx,
    headCanvas,
    width,
    height,
    sphere,
    yaw,
    pitch,
    roll,
    isMiniature,
    effScale,
    showWireframe,
    maskTexCanvas,
    depthCanvas,
    backCanvas,
    depthScale,
    relight,
    ao,
  } = params;

  const state = initWebGL(width, height);
  if (!state) {
    // Rare WebGL-unavailable fallback: rigid affine rotation of the masked head layer (no 2D warp).
    if (!_fallbackCanvas) {
      _fallbackCanvas = document.createElement('canvas');
      _fallbackCtx = _fallbackCanvas.getContext('2d');
    }
    if (_fallbackCanvas.width !== width || _fallbackCanvas.height !== height) {
      _fallbackCanvas.width = width;
      _fallbackCanvas.height = height;
      _fallbackCtx = _fallbackCanvas.getContext('2d');
    }
    if (_fallbackCtx) {
      _fallbackCtx.clearRect(0, 0, width, height);
      _fallbackCtx.globalCompositeOperation = 'source-over';
      _fallbackCtx.drawImage(headCanvas, 0, 0, width, height);
      _fallbackCtx.globalCompositeOperation = 'destination-in';
      _fallbackCtx.drawImage(maskTexCanvas, 0, 0, width, height);
      _fallbackCtx.globalCompositeOperation = 'source-over';
      outCtx.save();
      if (isMiniature) {
        outCtx.beginPath();
        outCtx.roundRect(0, 0, width, height, Math.max(16, Math.round(36 * effScale)));
        outCtx.clip();
      }
      outCtx.translate(
        sphere.pivotX + Math.sin(yaw) * sphere.rz * 0.45,
        sphere.pivotY - Math.sin(pitch) * sphere.rz * 0.45
      );
      outCtx.rotate(roll);
      outCtx.translate(-sphere.pivotX, -sphere.pivotY);
      outCtx.drawImage(_fallbackCanvas, 0, 0, width, height);
      outCtx.restore();
    }
    return;
  }

  const { gl } = state;
  gl.useProgram(state.program);

  // Upload animated head texture (fast sub-image update after first frame).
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

  // Upload cached head mask texture only when mask changes.
  gl.activeTexture(gl.TEXTURE1);
  gl.bindTexture(gl.TEXTURE_2D, state.maskTex);
  if (
    state.lastMaskCanvas !== maskTexCanvas ||
    state.lastMaskW !== width ||
    state.lastMaskH !== height
  ) {
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, maskTexCanvas);
    state.lastMaskCanvas = maskTexCanvas;
    state.lastMaskW = width;
    state.lastMaskH = height;
  }
  gl.uniform1i(state.locMaskTex, 1);

  // Auxiliary textures: monocular depth relief + back-of-head completion.
  gl.activeTexture(gl.TEXTURE2);
  gl.bindTexture(gl.TEXTURE_2D, state.depthTex);
  if (depthCanvas && state.lastDepthCanvas !== depthCanvas) {
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, depthCanvas);
    state.lastDepthCanvas = depthCanvas;
  }
  gl.uniform1i(state.locDepthTex, 2);
  gl.uniform1f(state.locDepthScale, depthCanvas ? Math.max(0, Math.min(1.2, depthScale ?? 0.5)) : 0);

  gl.activeTexture(gl.TEXTURE3);
  gl.bindTexture(gl.TEXTURE_2D, state.backTex);
  if (backCanvas && state.lastBackCanvas !== backCanvas) {
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, backCanvas);
    state.lastBackCanvas = backCanvas;
  }
  gl.uniform1i(state.locBackTex, 3);
  gl.uniform1f(state.locHasBack, backCanvas ? 1 : 0);
  gl.uniform1f(state.locRelight, Math.max(0, Math.min(1, relight ?? 0)));
  gl.uniform4f(state.locAoParams, ao?.chinY01 ?? 1.2, ao?.noseY01 ?? -0.2, 0, 0);

  fillHeadRotMat3(yaw, pitch, roll, _rotMat3);
  const poseMag = Math.hypot(yaw, pitch);
  const perspBlend = Math.min(1.0, poseMag / 0.045);
  const invCamDist = 1.0 / (Math.max(width, height) * 2.4);
  const maxDepth = Math.max(sphere.rx, sphere.ry, sphere.rz) * 4.0;

  gl.uniform3f(state.locCenter, sphere.cx, sphere.cy, 0);
  gl.uniform3f(state.locRadii, sphere.rx, sphere.ry, sphere.rz);
  gl.uniform3f(state.locPivot, sphere.pivotX, sphere.pivotY, sphere.pivotZ);
  gl.uniform2f(state.locViewport, width, height);
  gl.uniformMatrix3fv(state.locRot, false, _rotMat3);
  gl.uniform1f(state.locInvCamDist, invCamDist);
  gl.uniform1f(state.locPerspBlend, perspBlend);
  gl.uniform1f(state.locMaxDepth, maxDepth);
  gl.uniform1f(state.locCapsuleStraight, sphere.capsuleStraight);
  gl.uniform1f(state.locTiltCos, Math.cos(sphere.tiltRad));
  gl.uniform1f(state.locTiltSin, Math.sin(sphere.tiltRad));
  gl.uniform1f(state.locJawStrength, Number.isFinite(sphere.jawStrength) ? sphere.jawStrength : 0);

  gl.bindBuffer(gl.ARRAY_BUFFER, state.vbo);
  const strideBytes = 6 * 4;
  if (state.locUnit >= 0) {
    gl.enableVertexAttribArray(state.locUnit);
    gl.vertexAttribPointer(state.locUnit, 3, gl.FLOAT, false, strideBytes, 0);
  }
  if (state.locRim >= 0) {
    gl.enableVertexAttribArray(state.locRim);
    gl.vertexAttribPointer(state.locRim, 1, gl.FLOAT, false, strideBytes, 3 * 4);
  }
  if (state.locUvBase >= 0) {
    gl.enableVertexAttribArray(state.locUvBase);
    gl.vertexAttribPointer(state.locUvBase, 2, gl.FLOAT, false, strideBytes, 4 * 4);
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
