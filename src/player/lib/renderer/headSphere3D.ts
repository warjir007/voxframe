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
import { buildHairAnalysis } from './hairSystem3D';
import {
  getHairRegionMaskRaster,
  type HairRegionMaskRaster,
} from './hairRegionMask';
import { getNeckRegionMaskRaster } from './neckRegionMask';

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
  maskVersion?: number;
  headMaskPixels?: Uint8Array | null;
  wireOnly?: boolean;
}

export interface NeckRegionMeta {
  hasValidNeck: boolean;
  centerX: number;
  edgeL: number;
  edgeR: number;
  width: number;
  topY: number;
  collarY: number;
  chinY: number;
  faceH: number;
  featherX: number;
  /** Exact MediaPipe-detected neck silhouette canvas (when present, replaces rectangular gradient). */
  maskCanvas?: HTMLCanvasElement | null;
  maskVersion?: number;
}

export interface HeadLayerCache {
  maskCanvas: HTMLCanvasElement;
  eraseCanvas: HTMLCanvasElement;
  bgPatchCanvas: HTMLCanvasElement;
  decontamFringeCanvas: HTMLCanvasElement | null;
  hairFieldCanvas: HTMLCanvasElement | null;
  hairFieldVersion: number;
  hasTransparentBg: boolean;
  hasSemiTransparentBg: boolean;
  maskVersion: number;
  minY: number;
  maxY: number;
  neckMeta: NeckRegionMeta | null;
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
uniform vec2 uProjCenter;
uniform vec2 uViewport;
uniform mat3 uRot;
uniform float uInvCamDist;
uniform float uMaxDepth;
uniform float uCapsuleStraight;
uniform float uTiltCos;
uniform float uTiltSin;
uniform float uJawStrength;

varying vec2 vUv;
varying float vRim;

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

  vec3 local = unitShape * uRadii;
  vec2 unrotLocal = vec2(
    local.x * uTiltCos - local.y * uTiltSin,
    local.x * uTiltSin + local.y * uTiltCos
  );
  vec3 worldRest = uCenter + vec3(unrotLocal, local.z);
  vec3 rel = worldRest - uPivot;
  vec3 rotRel = uRot * rel;
  vec3 world = uPivot + rotRel;

  // Measure perspective depth shift relative to rest pose so pose=0 has denom=1.0
  // (zero pop at small angles) and project toward the skull center rather than chin/neck.
  float dz = world.z - worldRest.z;
  float denom = max(0.45, 1.0 - dz * uInvCamDist);
  float projX = uProjCenter.x + (world.x - uProjCenter.x) / denom;
  float projY = uProjCenter.y + (world.y - uProjCenter.y) / denom;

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
uniform float uIsWire;

varying vec2 vUv;
varying float vRim;

void main() {
  if (uIsWire > 0.5) {
    gl_FragColor = vec4(0.18 * 0.62, 0.88 * 0.62, 0.98 * 0.62, 0.62);
    return;
  }
  vec2 uv = clamp(vUv, vec2(0.0), vec2(1.0));
  vec4 col = texture2D(uHeadTex, uv);
  // Preserve refined semi-transparent wispy hair strand alpha (background colour
  // is already decontaminated on the fringe overlay, eliminating both halos and blur).
  float m = smoothstep(0.03, 0.82, texture2D(uMaskTex, uv).a);
  float alpha = col.a * m;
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
  lastMaskCanvas: HTMLCanvasElement | null;
  lastMaskVersion: number;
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
  locProjCenter: WebGLUniformLocation | null;
  locViewport: WebGLUniformLocation | null;
  locRot: WebGLUniformLocation | null;
  locInvCamDist: WebGLUniformLocation | null;
  locMaxDepth: WebGLUniformLocation | null;
  locCapsuleStraight: WebGLUniformLocation | null;
  locTiltCos: WebGLUniformLocation | null;
  locTiltSin: WebGLUniformLocation | null;
  locJawStrength: WebGLUniformLocation | null;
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
let _segMaskCanvas: HTMLCanvasElement | null = null;
let _segMaskReady = false;
let _segMaskVersion = 0;
let _maskRebuildSeq = 0;
let _hairUnionCanvas: HTMLCanvasElement | null = null;
let _hairUnionVersion = -1;
const _sourceCanvasIds = new WeakMap<HTMLCanvasElement, number>();
let _nextSourceCanvasId = 1;

function getSourceCanvasId(canvas: HTMLCanvasElement): number {
  let id = _sourceCanvasIds.get(canvas);
  if (id === undefined) {
    id = _nextSourceCanvasId++;
    _sourceCanvasIds.set(canvas, id);
  }
  return id;
}

function getHairUnionCanvas(raster: HairRegionMaskRaster): HTMLCanvasElement | null {
  if (!raster || raster.width <= 0 || raster.height <= 0) return null;
  if (!_hairUnionCanvas) {
    _hairUnionCanvas = document.createElement('canvas');
  }
  if (
    _hairUnionCanvas.width !== raster.width ||
    _hairUnionCanvas.height !== raster.height
  ) {
    _hairUnionCanvas.width = raster.width;
    _hairUnionCanvas.height = raster.height;
    _hairUnionVersion = -1;
  }
  if (_hairUnionVersion !== raster.version) {
    const uCtx = _hairUnionCanvas.getContext('2d');
    if (!uCtx) return null;
    const img = uCtx.createImageData(raster.width, raster.height);
    const d = img.data;
    const a = raster.alpha;
    const total = raster.width * raster.height;
    for (let i = 0; i < total; i++) {
      const av = a[i];
      if (av === 0) continue;
      const o = i * 4;
      d[o] = 255;
      d[o + 1] = 255;
      d[o + 2] = 255;
      d[o + 3] = av;
    }
    uCtx.putImageData(img, 0, 0);
    _hairUnionVersion = raster.version;
  }
  return _hairUnionCanvas;
}

/**
 * Synchronously prime the head segmentation mask cache with a live offscreen canvas
 * (used by the manual brush fine-tuning painter so strokes reflect immediately with zero decode flicker).
 */
export function primeHeadMaskImage(url: string | undefined, sourceCanvas?: HTMLCanvasElement | null): void {
  if (!url || !sourceCanvas || sourceCanvas.width <= 0 || sourceCanvas.height <= 0) {
    if (!url && _segMaskUrl) {
      _segMaskUrl = '';
      _segMaskImg = null;
      _segMaskCanvas = null;
      _segMaskReady = false;
      _segMaskVersion++;
    }
    return;
  }
  if (!_segMaskCanvas) {
    _segMaskCanvas = document.createElement('canvas');
  }
  if (_segMaskCanvas.width !== sourceCanvas.width || _segMaskCanvas.height !== sourceCanvas.height) {
    _segMaskCanvas.width = sourceCanvas.width;
    _segMaskCanvas.height = sourceCanvas.height;
  }
  const cCtx = _segMaskCanvas.getContext('2d');
  if (!cCtx) return;
  cCtx.clearRect(0, 0, _segMaskCanvas.width, _segMaskCanvas.height);
  cCtx.drawImage(sourceCanvas, 0, 0);
  _segMaskUrl = url;
  _segMaskImg = null;
  _segMaskReady = true;
  _segMaskVersion++;
}

function getDecodedHairMaskImage(url?: string): {
  img: HTMLImageElement | HTMLCanvasElement | null;
  version: number;
} {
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
    _segMaskImg = null;
    const img = new Image();
    img.onload = () => {
      if (_segMaskUrl === url && !_segMaskReady) {
        _segMaskReady = true;
        _segMaskVersion++;
      }
    };
    img.src = url;
    _segMaskImg = img;
    if (img.complete && img.naturalWidth > 0) {
      _segMaskReady = true;
      _segMaskVersion++;
    }
  }
  if (_segMaskReady && _segMaskImg && _segMaskImg.naturalWidth > 0) {
    return { img: _segMaskImg, version: _segMaskVersion };
  }
  if (_segMaskReady && !_segMaskImg && _segMaskCanvas && _segMaskCanvas.width > 0) {
    return { img: _segMaskCanvas, version: _segMaskVersion };
  }
  return { img: null, version: 0 };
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
    const pivotZFactor = headSphere.shape === 'facemesh' ? -0.36 : -0.42;
    return {
      cx,
      cy,
      rx,
      ry,
      rz,
      pivotX,
      pivotY,
      pivotZ: rz * pivotZFactor,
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
    pivotZ: -rz * 0.42,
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
  const srcId = getSourceCanvasId(sourceCanvas);
  const srcTag = `${srcId}:${sourceCanvas.width}x${sourceCanvas.height}`;
  const hs = landmarks.headSphere;
  const segMaskInfo = getDecodedHairMaskImage(hs?.meshData?.hairMaskDataUrl);
  const isManualSegMask = Boolean(
    hs?.meshData?.manualMaskEdited ||
      (hs?.meshData?.autoHairMaskDataUrl &&
        hs?.meshData?.hairMaskDataUrl &&
        hs.meshData.autoHairMaskDataUrl !== hs.meshData.hairMaskDataUrl)
  );
  const hairRaster = getHairRegionMaskRaster(landmarks);
  const neckRaster = getNeckRegionMaskRaster(landmarks);
  const hsKey = hs?.enabled
    ? `HS:${hs.shape ?? 'sphere'}:SM${segMaskInfo.version}:HM${hairRaster?.version ?? 0}:NM${neckRaster?.version ?? 0}:M${isManualSegMask ? 1 : 0}:${Math.round((hs.capsuleStraight ?? 0) * 100)}:${Math.round(hs.headTiltDeg ?? 0)}:${Math.round(hs.cx)}:${Math.round(hs.cy)}:${Math.round(hs.rx)}:${Math.round(hs.ry)}:${hs.featherPx ?? 5}:${hs.maskMode ?? 'sphere'}`
    : `HS:auto:HM${hairRaster?.version ?? 0}:NM${neckRaster?.version ?? 0}`;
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
/**
 * 2-D harmonic ("membrane") fill of the wall colour behind the head.
 *
 * The old per-row fill linearly interpolated left-exterior -> right-exterior
 * colour. Beside the jaw those exterior samples are usually HAIR, so the whole
 * row (including the neck gap) was painted hair-brown: when the head yawed or
 * pitched this showed up as horizontal brown streaks under the chin, and the
 * 1-D gradient never matched the real wall in the vertical direction, leaving a
 * faint disc outline where the patch met the photo.
 *
 * Here only wall-like exterior pixels (close to the wall reference sampled above
 * the head) are Dirichlet constraints; hair/skin/clothing cells are free and the
 * erased region is solved by relaxation on a 1/4-resolution lattice, then
 * bilinearly upsampled. Rim colours therefore join the surrounding wall in both
 * directions. Runs only when the cache is rebuilt (never per frame).
 * Returns null when the backdrop is not a plain wall (caller keeps the old fill).
 */
interface WallBackdrop {
  rgb: Uint8ClampedArray;
  x0: number;
  y0: number;
  bw: number;
  bh: number;
}
function buildWallDiffusionBackdrop(
  sourcePixels: Uint8ClampedArray,
  eData: Uint8ClampedArray,
  width: number,
  height: number,
  minY: number,
  maxY: number,
  wallR: number,
  wallG: number,
  wallB: number,
  tol: number
): WallBackdrop | null {
  let xMin = width;
  let xMax = -1;
  for (let y = minY; y <= maxY; y++) {
    const rowOff = y * width;
    for (let x = 0; x < width; x++) {
      if (eData[(rowOff + x) * 4 + 3] > 4) {
        if (x < xMin) xMin = x;
        break;
      }
    }
    for (let x = width - 1; x >= 0; x--) {
      if (eData[(rowOff + x) * 4 + 3] > 4) {
        if (x > xMax) xMax = x;
        break;
      }
    }
  }
  if (xMax < xMin) return null;
  const margin = 28;
  const x0 = Math.max(0, xMin - margin);
  const x1 = Math.min(width - 1, xMax + margin);
  const y0 = Math.max(0, minY - margin);
  const y1 = Math.min(height - 1, maxY + margin);
  const bw = x1 - x0 + 1;
  const bh = y1 - y0 + 1;
  const S = 4;
  const cw = Math.ceil(bw / S);
  const ch = Math.ceil(bh / S);
  const val = new Float32Array(cw * ch * 3);
  const fixed = new Uint8Array(cw * ch);
  const cand = new Uint8Array(cw * ch);
  const dirty = new Uint8Array(cw * ch);
  const tol2 = tol * tol;
  let nFixed = 0;
  for (let cy = 0; cy < ch; cy++) {
    for (let cx = 0; cx < cw; cx++) {
      let inR = 0;
      let ext = 0;
      let wall = 0;
      let sr = 0;
      let sg = 0;
      let sb = 0;
      const px0 = x0 + cx * S;
      const py0 = y0 + cy * S;
      for (let dy = 0; dy < S; dy += 2) {
        const py = py0 + dy;
        if (py > y1) break;
        for (let dx = 0; dx < S; dx += 2) {
          const px = px0 + dx;
          if (px > x1) break;
          const p = (py * width + px) * 4;
          if (eData[p + 3] > 4) {
            inR++;
            continue;
          }
          ext++;
          const dr = sourcePixels[p] - wallR;
          const dg = sourcePixels[p + 1] - wallG;
          const db = sourcePixels[p + 2] - wallB;
          if (sourcePixels[p + 3] >= 250 && dr * dr + dg * dg + db * db <= tol2) {
            wall++;
            sr += sourcePixels[p];
            sg += sourcePixels[p + 1];
            sb += sourcePixels[p + 2];
          }
        }
      }
      const ci = cy * cw + cx;
      // A cell touching hair/skin/clothing is "dirty": its wall pixels are
      // anti-aliased blends and contact shadow, noticeably warmer/darker than the
      // true wall, so they must not pin the fill (they showed as tan blades).
      if (ext > wall) dirty[ci] = 1;
      if (inR === 0 && wall >= 2 && wall === ext) {
        cand[ci] = 1;
        val[ci * 3] = sr / wall;
        val[ci * 3 + 1] = sg / wall;
        val[ci * 3 + 2] = sb / wall;
      } else {
        val[ci * 3] = wallR;
        val[ci * 3 + 1] = wallG;
        val[ci * 3 + 2] = wallB;
      }
    }
  }
  // Keep only candidates at least 2 cells (~8px) away from any dirty cell.
  const guard = 2;
  for (let cy = 0; cy < ch; cy++) {
    for (let cx = 0; cx < cw; cx++) {
      const ci = cy * cw + cx;
      if (!cand[ci]) continue;
      let clean = true;
      for (let dy = -guard; dy <= guard && clean; dy++) {
        const yy = cy + dy;
        if (yy < 0 || yy >= ch) continue;
        for (let dx = -guard; dx <= guard; dx++) {
          const xx = cx + dx;
          if (xx < 0 || xx >= cw) continue;
          if (dirty[yy * cw + xx]) {
            clean = false;
            break;
          }
        }
      }
      if (clean) {
        fixed[ci] = 1;
        nFixed++;
      } else {
        val[ci * 3] = wallR;
        val[ci * 3 + 1] = wallG;
        val[ci * 3 + 2] = wallB;
      }
    }
  }
  if (nFixed < 12) return null;
  const omega = 1.7;
  for (let it = 0; it < 160; it++) {
    let maxDelta = 0;
    for (let cy = 0; cy < ch; cy++) {
      for (let cx = 0; cx < cw; cx++) {
        const ci = cy * cw + cx;
        if (fixed[ci]) continue;
        const l = cx > 0 ? ci - 1 : ci;
        const r = cx < cw - 1 ? ci + 1 : ci;
        const u = cy > 0 ? ci - cw : ci;
        const d = cy < ch - 1 ? ci + cw : ci;
        for (let c = 0; c < 3; c++) {
          const avg = (val[l * 3 + c] + val[r * 3 + c] + val[u * 3 + c] + val[d * 3 + c]) * 0.25;
          const nv = val[ci * 3 + c] + omega * (avg - val[ci * 3 + c]);
          const dl = Math.abs(nv - val[ci * 3 + c]);
          if (dl > maxDelta) maxDelta = dl;
          val[ci * 3 + c] = nv;
        }
      }
    }
    if (maxDelta < 0.05) break;
  }
  const rgb = new Uint8ClampedArray(bw * bh * 3);
  for (let y = 0; y < bh; y++) {
    const fy = Math.max(0, Math.min(ch - 1, (y + 0.5) / S - 0.5));
    const iy = Math.min(ch - 2 >= 0 ? ch - 2 : 0, Math.floor(fy));
    const ty = fy - iy;
    const iy2 = Math.min(ch - 1, iy + 1);
    for (let x = 0; x < bw; x++) {
      const fx = Math.max(0, Math.min(cw - 1, (x + 0.5) / S - 0.5));
      const ix = Math.min(cw - 2 >= 0 ? cw - 2 : 0, Math.floor(fx));
      const tx = fx - ix;
      const ix2 = Math.min(cw - 1, ix + 1);
      const o = (y * bw + x) * 3;
      for (let c = 0; c < 3; c++) {
        const a = val[(iy * cw + ix) * 3 + c] * (1 - tx) + val[(iy * cw + ix2) * 3 + c] * tx;
        const b = val[(iy2 * cw + ix) * 3 + c] * (1 - tx) + val[(iy2 * cw + ix2) * 3 + c] * tx;
        rgb[o + c] = a * (1 - ty) + b * ty;
      }
    }
  }
  return { rgb, x0, y0, bw, bh };
}

/**
 * Guarded wall-colour estimate: median of two side patches above the head,
 * sampled outside the hair zone (|dx| > 1.05rx) over many pixels instead of
 * one pixel per side. Wide hair or a head touching the top edge used to put
 * hair colour into the single-pixel sample, after which the wall carve /
 * mask extension treated hair as wall. Returns null when the patches are
 * not a consistent plain wall (busy background, hair in both patches).
 */
export function sampleGuardedWallColor(
  sourcePixels: Uint8ClampedArray,
  width: number,
  height: number,
  sphere: HeadSphereGeometry
): { r: number; g: number; b: number } | null {
  const sy = Math.max(2, Math.min(height - 3, Math.floor(sphere.cy - sphere.ry) - 10));
  const medians: { r: number; g: number; b: number }[] = [];
  for (const side of [-1, 1]) {
    const rs: number[] = []; const gs: number[] = []; const bs: number[] = [];
    for (let dy = -8; dy <= 8; dy += 2) {
      const y = Math.max(0, Math.min(height - 1, sy + dy));
      for (let t = 1.08; t <= 1.5; t += 0.07) {
        const x = Math.round(sphere.cx + side * sphere.rx * t);
        if (x < 2 || x > width - 3) continue;
        const i = (y * width + x) * 4;
        if (sourcePixels[i + 3] < 250) continue;
        rs.push(sourcePixels[i]); gs.push(sourcePixels[i + 1]); bs.push(sourcePixels[i + 2]);
      }
    }
    if (rs.length < 12) return null;
    const med = (a: number[]) => { const b = [...a].sort((x, y) => x - y); return b[b.length >> 1]; };
    const m = { r: med(rs), g: med(gs), b: med(bs) };
    // Dispersion guard: a patch straddling hair/wall has a wide spread.
    let far = 0;
    for (let k = 0; k < rs.length; k++) {
      const d = Math.hypot(rs[k] - m.r, gs[k] - m.g, bs[k] - m.b);
      if (d > 36) far++;
    }
    if (far > rs.length * 0.35) return null;
    medians.push(m);
  }
  const [l, r] = medians;
  if (Math.hypot(l.r - r.r, l.g - r.g, l.b - r.b) >= 48) return null;
  return { r: (l.r + r.r) * 0.5, g: (l.g + r.g) * 0.5, b: (l.b + r.b) * 0.5 };
}

/**
 * Three-segment hair motion, base-layer side: scalp hair rides the moving
 * head layer, mid hair beside the jaw is partially retained, and lower hair
 * hanging beside the jaw/neck stays static in the base layer. The erase disc
 * is wider than the moving layer's jaw arc (chinSafeDrop clamp), so without
 * retention the uncovered band was wall-filled — a wall-colour crescent
 * cutting through the hair in every non-rest pose. Retention subtracts that
 * band from the erase mask where the source pixel is not wall-like and the
 * moving layer does not fully cover it; the rotating copy overlaps the
 * retained strands and the remainder reads as hair hanging behind the head.
 * Centre neck/chin column is excluded so no static chin ghost appears.
 */
function retainStaticLowerHair(
  eCtx: CanvasRenderingContext2D,
  mCtx: CanvasRenderingContext2D,
  sourcePixels: Uint8ClampedArray,
  width: number,
  height: number,
  sphere: HeadSphereGeometry,
  chinY: number,
  faceH: number
): void {
  const wall = sampleGuardedWallColor(sourcePixels, width, height, sphere);
  const eImg = eCtx.getImageData(0, 0, width, height);
  const mData = mCtx.getImageData(0, 0, width, height).data;
  const ed = eImg.data;
  const bandTop = Math.max(0, Math.floor(chinY - faceH * 0.62));
  const bandBot = Math.min(height - 1, Math.ceil(chinY + faceH * 0.95));
  // Lateral ramp: no retention inside 0.32*rx (chin/neck column, no static
  // ghost), smooth ramp out to full retention by 0.55*rx. The erase band at
  // the jaw sides sits at/near the disc rim (>= ~0.6*rx), so full-strength
  // coverage there is preserved and the wall crescent stays covered.
  const lateralMin = sphere.rx * 0.32;
  const lateralFull = sphere.rx * 0.55;
  const smooth = (t: number) => { const c = Math.max(0, Math.min(1, t)); return c * c * (3 - 2 * c); };
  let touched = false;
  for (let y = bandTop; y <= bandBot; y++) {
    // Segment weight (three-segment partition): mid hair beside the jaw is
    // mostly moving-layer (0.45 retained at chin-0.28*faceH), ramping to
    // fully static lower hair by chin+0.35*faceH.
    const segW = 0.45 + 0.55 * smooth((y - (chinY - faceH * 0.28)) / Math.max(1, faceH * 0.63));
    const topFade = smooth((y - bandTop) / Math.max(1, faceH * 0.3));
    const rowW = segW * topFade;
    if (rowW <= 0.01) continue;
    for (let x = 0; x < width; x++) {
      const latDist = Math.abs(x - sphere.cx);
      if (latDist < lateralMin) continue;
      const latW = smooth((latDist - lateralMin) / Math.max(1, lateralFull - lateralMin));
      const i = y * width + x;
      const p = i * 4;
      const ea = ed[p + 3];
      if (ea <= 12) continue;
      const ma = mData[p + 3];
      // Below the jaw line even mask-covered hair gets a static copy: at
      // extreme poses the moving layer vacates part of its rest footprint,
      // and without the copy that band wall-fills as an arc over the hair.
      const belowJaw = y > chinY - faceH * 0.12;
      if (ma >= 235 && !belowJaw) continue;
      if (sourcePixels[p + 3] < 200) continue;
      if (wall) {
        const dr = sourcePixels[p] - wall.r;
        const dg = sourcePixels[p + 1] - wall.g;
        const db = sourcePixels[p + 2] - wall.b;
        if (dr * dr + dg * dg + db * db <= 44 * 44) continue; // wall-like: erase normally
      } else {
        const lum = 0.2126 * sourcePixels[p] + 0.7152 * sourcePixels[p + 1] + 0.0722 * sourcePixels[p + 2];
        if (lum > 185) continue; // no wall estimate: only retain clearly non-bright strands
      }
      // Where the moving mask does not cover (ma low) retention stays at
      // full rowW so the erase band never wall-fills; where it does cover
      // (ma >= 235) below the jaw, retain only the segW share as the static
      // copy for poses that vacate the rest footprint (no flat 0.72 floor).
      const uncovered = Math.max(belowJaw ? Math.min(1, segW + 0.22) : 0, Math.min(1, (235 - ma) / 110));
      // Partition share (segW) applies only where the moving layer covers;
      // where it does not cover (ma low) retention must stay near-full or
      // the erase rim wall-fills as a grey arc through the hair.
      const keep = topFade * uncovered * latW;
      if (keep <= 0.02) continue;
      ed[p + 3] = Math.round(ea * (1 - keep));
      touched = true;
    }
  }
  if (touched) eCtx.putImageData(eImg, 0, 0);
}

/**
 * Remove plain-wall pixels from the moving head mask.
 *
 * Without a segmentation mask the head layer is an egg/ellipse that also contains
 * the wall between the hair and the ellipse edge. That wall rides along with the
 * rotation, so yawing/pitching drags a faint disc (with a darkened rim) across
 * the background. We flood-fill inward from the mask border through pixels that
 * match the wall colour sampled above the head; whatever is reached is wall that
 * connects to the outside and is carved out. Hair, skin and anything enclosed by
 * them is never reached, so it stays in the head layer. A thin fringe of
 * near-wall blend pixels is removed too so no light halo rotates with the hair.
 * Only used for a uniform opaque wall and when there is no segmentation mask.
 */
function carveWallFromHeadMask(
  mCtx: CanvasRenderingContext2D,
  scratchCtx: CanvasRenderingContext2D,
  scratchCanvas: HTMLCanvasElement,
  maskCanvas: HTMLCanvasElement,
  sourcePixels: Uint8ClampedArray,
  width: number,
  height: number,
  sphere: HeadSphereGeometry
): void {
  const wall = sampleGuardedWallColor(sourcePixels, width, height, sphere);
  if (!wall) return;
  const wr = wall.r;
  const wg = wall.g;
  const wb = wall.b;
  const core2 = 28 * 28;
  const fringe2 = 44 * 44;
  const dist2 = (i: number) => {
    const dr = sourcePixels[i * 4] - wr;
    const dg = sourcePixels[i * 4 + 1] - wg;
    const db = sourcePixels[i * 4 + 2] - wb;
    return dr * dr + dg * dg + db * db;
  };

  const img = mCtx.getImageData(0, 0, width, height);
  const md = img.data;
  const n = width * height;
  const removed = new Uint8Array(n);
  const queue = new Int32Array(n);
  let qh = 0;
  let qt = 0;
  const inMask = (i: number) => md[i * 4 + 3] > 12;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = y * width + x;
      if (!inMask(i) || dist2(i) > core2) continue;
      const border =
        x === 0 || y === 0 || x === width - 1 || y === height - 1 ||
        !inMask(i - 1) || !inMask(i + 1) || !inMask(i - width) || !inMask(i + width);
      if (border && !removed[i]) {
        removed[i] = 1;
        queue[qt++] = i;
      }
    }
  }
  if (qt === 0) return;
  while (qh < qt) {
    const i = queue[qh++];
    const x = i % width;
    const y = (i / width) | 0;
    if (x > 0) { const j = i - 1; if (!removed[j] && inMask(j) && dist2(j) <= core2) { removed[j] = 1; queue[qt++] = j; } }
    if (x < width - 1) { const j = i + 1; if (!removed[j] && inMask(j) && dist2(j) <= core2) { removed[j] = 1; queue[qt++] = j; } }
    if (y > 0) { const j = i - width; if (!removed[j] && inMask(j) && dist2(j) <= core2) { removed[j] = 1; queue[qt++] = j; } }
    if (y < height - 1) { const j = i + width; if (!removed[j] && inMask(j) && dist2(j) <= core2) { removed[j] = 1; queue[qt++] = j; } }
  }
  // Two-pixel fringe of near-wall blend pixels hugging the removed region.
  const wave = new Int32Array(qt);
  for (let k = 0; k < qt; k++) wave[k] = queue[k];
  let frontier = wave;
  for (let pass = 0; pass < 2; pass++) {
    const next: number[] = [];
    for (let k = 0; k < frontier.length; k++) {
      const i = frontier[k];
      const x = i % width;
      const y = (i / width) | 0;
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const nx = x + dx;
          const ny = y + dy;
          if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
          const j = ny * width + nx;
          if (removed[j] || !inMask(j) || dist2(j) > fringe2) continue;
          removed[j] = 1;
          next.push(j);
        }
      }
    }
    frontier = Int32Array.from(next);
  }
  for (let i = 0; i < n; i++) {
    if (removed[i]) md[i * 4 + 3] = 0;
  }
  mCtx.putImageData(img, 0, 0);
  // Anti-alias the carved edge by ~1px (hair silhouette), without growing the mask.
  scratchCtx.clearRect(0, 0, width, height);
  scratchCtx.save();
  scratchCtx.filter = 'blur(0.8px)';
  scratchCtx.drawImage(maskCanvas, 0, 0, width, height);
  scratchCtx.restore();
  mCtx.save();
  mCtx.globalCompositeOperation = 'copy';
  mCtx.drawImage(scratchCanvas, 0, 0, width, height);
  mCtx.restore();
}

/**
 * The base-layer erase region is wider than the head mask (it must swallow the
 * static rim so no ghost outline lingers). Hair and skin inside that ring were
 * therefore erased from the base but never drawn by the head layer, so even at
 * REST the photo lost a crescent of hair along the jaw (replaced by the fill).
 * Let the head layer carry every erased pixel that is not plain wall: the rest
 * pose then reproduces the photo, and the pixels rotate with the head.
 */
function extendMaskOverErasedContent(
  mCtx: CanvasRenderingContext2D,
  eData: Uint8ClampedArray,
  sourcePixels: Uint8ClampedArray,
  width: number,
  height: number,
  sphere: HeadSphereGeometry,
  chinY: number,
  faceH: number
): void {
  const wall = sampleGuardedWallColor(sourcePixels, width, height, sphere);
  if (!wall) return;
  const wr = wall.r;
  const wg = wall.g;
  const wb = wall.b;
  const wall2 = 44 * 44;
  const img = mCtx.getImageData(0, 0, width, height);
  const md = img.data;
  let touched = false;
  const maxExtY = chinY + Math.max(2, faceH * 0.02);
  const n = width * height;
  for (let i = 0; i < n; i++) {
    const y = Math.floor(i / width);
    if (y > maxExtY) continue;
    const ea = eData[i * 4 + 3];
    if (ea <= 12) continue;
    const want = Math.min(255, ea * 4);
    if (md[i * 4 + 3] >= want) continue;
    const p = i * 4;
    const dr = sourcePixels[p] - wr;
    const dg = sourcePixels[p + 1] - wg;
    const db = sourcePixels[p + 2] - wb;
    if (dr * dr + dg * dg + db * db <= wall2) continue;
    md[p] = 255;
    md[p + 1] = 255;
    md[p + 2] = 255;
    // Cover the soft erase ramp fully: a half-transparent head pixel over a
    // half-erased base lets the fill show through as a thin light hairline.
    md[p + 3] = want;
    touched = true;
  }
  if (touched) mCtx.putImageData(img, 0, 0);
}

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
      decontamFringeCanvas: null,
      hairFieldCanvas: null,
      hairFieldVersion: 0,
      hasTransparentBg: false,
      hasSemiTransparentBg: false,
      maskVersion: _maskRebuildSeq,
      minY: 0,
      maxY: height,
      neckMeta: null,
      key,
      width,
      height,
    };
  }

  // Detect transparent or semi-transparent cutout portrait across upper/side borders & corners.
  let transpCount = 0;
  let semiTranspCount = 0;
  let borderSamples = 0;
  const sampleStep = 8;
  for (let x = 0; x < width; x += sampleStep) {
    const a = sourcePixels[(2 * width + x) * 4 + 3];
    if (a < 64) transpCount++;
    if (a < 245) semiTranspCount++;
    borderSamples++;
  }
  for (let y = 0; y < Math.round(height * 0.6); y += sampleStep) {
    const aL = sourcePixels[(y * width + 2) * 4 + 3];
    const aR = sourcePixels[(y * width + Math.max(0, width - 3)) * 4 + 3];
    if (aL < 64) transpCount++;
    if (aR < 64) transpCount++;
    if (aL < 245) semiTranspCount++;
    if (aR < 245) semiTranspCount++;
    borderSamples += 2;
  }
  const hasTransparentBg = transpCount > borderSamples * 0.25;
  const hasSemiTransparentBg = !hasTransparentBg && semiTranspCount > borderSamples * 0.2;

  const neckRasterForLayer = getNeckRegionMaskRaster(landmarks);
  const neckCx =
    typeof landmarks.throat?.x === 'number'
      ? (landmarks.chinBottom.x * 0.45 + landmarks.throat.x * 0.55) * (width / 1000)
      : landmarks.chinBottom.x * (width / 1000);
  const mouthW = Math.max(
    20,
    Math.hypot(landmarks.mouthRight.x - landmarks.mouthLeft.x, landmarks.mouthRight.y - landmarks.mouthLeft.y) *
      (width / 1000)
  );
  const maxNeckHalfW = Math.min(sphere.rx * 0.56, Math.max(24, faceH * 0.44, mouthW * 0.92));
  let effNeckLeft = neckCx - maxNeckHalfW;
  let effNeckRight = neckCx + maxNeckHalfW;
  if (neckRasterForLayer) {
    const rEdgeL = Math.max(0, Math.floor((neckRasterForLayer.minX / neckRasterForLayer.width) * width));
    const rEdgeR = Math.min(width - 1, Math.ceil(((neckRasterForLayer.maxX + 1) / neckRasterForLayer.width) * width));
    if (rEdgeR - rEdgeL >= 8) {
      effNeckLeft = Math.min(effNeckLeft, rEdgeL);
      effNeckRight = Math.max(effNeckRight, rEdgeR);
    }
  }

  // 1. Crisp head mask (uses MediaPipe hair/head PNG mask when present!).
  const hs = landmarks.headSphere;
  const useWholeSphereMask = Boolean(hs?.enabled && (hs.maskMode ?? 'sphere') === 'sphere');
  const segMaskImg = hs?.enabled ? getDecodedHairMaskImage(hs.meshData?.hairMaskDataUrl).img : null;
  const useSegMask = Boolean(segMaskImg && (hs?.shape === 'facemesh' || (hs?.maskMode ?? 'sphere') === 'sphere'));
  const isManualSegMask = Boolean(
    hs?.meshData?.manualMaskEdited ||
      (hs?.meshData?.autoHairMaskDataUrl &&
        hs?.meshData?.hairMaskDataUrl &&
        hs.meshData.autoHairMaskDataUrl !== hs.meshData.hairMaskDataUrl)
  );
  const featherPx = hs?.enabled && typeof hs.featherPx === 'number'
    ? Math.max(0, Math.min(18, Math.round(hs.featherPx)))
    : Math.max(3, Math.min(8, Math.round(sphere.rx * 0.045)));
  // Keep segmentation mask edge crisp (segMaskImg at 256px/512px already has smooth feather) so no frosted halo bleeds onto Layer 1/2.
  const maskBlurPx = useSegMask && segMaskImg ? 0 : featherPx;
  mCtx.clearRect(0, 0, width, height);
  mCtx.save();
  if (maskBlurPx > 0) mCtx.filter = `blur(${maskBlurPx}px)`;
  mCtx.fillStyle = '#fff';
  if (useSegMask && segMaskImg) {
    mCtx.drawImage(segMaskImg, 0, 0, width, height);
    // Only union automatic face/hair contours when the user has NOT manually brushed/erased the mask;
    // once manually edited, respect every erased pixel strictly so over-covered areas stay static.
    if (!isManualSegMask) {
      if (faceContourActive && facePolyCount >= 3) {
        const maxJawY = chinY + Math.max(5, faceH * 0.055);
        mCtx.beginPath();
        const fxLast = facePolyXY[(facePolyCount - 1) * 2];
        const fyLast = Math.min(maxJawY, facePolyXY[(facePolyCount - 1) * 2 + 1]);
        const fxFirst = facePolyXY[0];
        const fyFirst = Math.min(maxJawY, facePolyXY[1]);
        mCtx.moveTo((fxLast + fxFirst) * 0.5, (fyLast + fyFirst) * 0.5);
        for (let i = 0; i < facePolyCount; i++) {
          const cxP = facePolyXY[i * 2];
          const cyP = Math.min(maxJawY, facePolyXY[i * 2 + 1]);
          const nxt = (i + 1) % facePolyCount;
          const nxP = facePolyXY[nxt * 2];
          const nyP = Math.min(maxJawY, facePolyXY[nxt * 2 + 1]);
          mCtx.quadraticCurveTo(cxP, cyP, (cxP + nxP) * 0.5, (cyP + nyP) * 0.5);
        }
        mCtx.closePath();
        mCtx.fill();
        mCtx.strokeStyle = '#fff';
        mCtx.lineWidth = 3;
        mCtx.lineJoin = 'round';
        mCtx.stroke();
      }
      if (hairContourActive && landmarks.hairExtra && landmarks.hairExtra.length > 0 && facePolyCount >= 3) {
        traceContourHull(
          mCtx,
          sphere,
          facePolyXY,
          facePolyCount,
          true,
          faceRigidMarginPx,
          hairPolyXY,
          hairPolyCount,
          true,
          chinY,
          faceH,
          0
        );
        mCtx.fill();
      }
    }
  } else if (useWholeSphereMask) {
    traceCapsuleOrEllipse(
      mCtx,
      sphere.cx,
      sphere.cy,
      Math.max(12, sphere.rx - maskBlurPx * 0.6),
      Math.max(12, sphere.ry - maskBlurPx * 0.6),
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
      maskBlurPx * 0.6
    );
    mCtx.fill();
  }
  mCtx.restore();

  // In capsule/sphere mode without a segmentation cutout, clip the lower sphere/capsule
  // pole cleanly along the jawline so the rotating head mesh never scoops up neck or collar pixels.
  if (!useSegMask && useWholeSphereMask) {
    const jawFloorTop = Math.max(0, Math.min(height - 2, chinY - Math.max(2, faceH * 0.025)));
    const jawFloorBot = Math.min(height, Math.max(jawFloorTop + 4, chinY + Math.max(6, faceH * 0.045)));
    mCtx.save();
    mCtx.globalCompositeOperation = 'destination-out';
    const jawFloorGrad = mCtx.createLinearGradient(0, jawFloorTop, 0, jawFloorBot);
    jawFloorGrad.addColorStop(0, 'rgba(0,0,0,0)');
    jawFloorGrad.addColorStop(1, 'rgba(0,0,0,1)');
    mCtx.fillStyle = jawFloorGrad;
    mCtx.fillRect(0, jawFloorTop, width, height - jawFloorTop);
    mCtx.restore();
  }

  // Always union the unified hair-region mask (MediaPipe + user brush) into the moving
  // 3D head layer so hair NEVER gets clipped off or split between moving head and static wall!
  const hairRasterForLayer = getHairRegionMaskRaster(landmarks);
  const hairUnionCanvas = hairRasterForLayer ? getHairUnionCanvas(hairRasterForLayer) : null;
  if (hairUnionCanvas) {
    mCtx.save();
    mCtx.globalCompositeOperation = 'source-over';
    mCtx.drawImage(hairUnionCanvas, 0, 0, width, height);
    mCtx.restore();
  }

  // Respect existing transparent/semi-transparent cutout alpha outside hair/ears.
  if (hasTransparentBg || hasSemiTransparentBg) {
    mCtx.save();
    mCtx.globalCompositeOperation = 'destination-in';
    mCtx.drawImage(sourceCanvas, 0, 0, width, height);
    mCtx.restore();
  }

  // Carve wall pixels out of the moving head layer (plain opaque wall, no seg mask).
  if (!useSegMask && !hasTransparentBg && !hasSemiTransparentBg) {
    carveWallFromHeadMask(mCtx, bCtx, bgPatchCanvas, maskCanvas, sourcePixels, width, height, sphere);
  }

  // Strictly exclude the stationary neck & surrounding collar column below chinY from
  // the rotating 3D head mask so neck and collar pixels never stick or rotate with the head.
  {
    const collarCutTop = Math.max(0, Math.min(height - 2, Math.round(chinY - Math.max(1, faceH * 0.01))));
    const collarCutFull = Math.min(height, Math.max(collarCutTop + 4, Math.round(chinY + Math.max(7, faceH * 0.045))));
    const collarPad = Math.max(14, Math.round(faceH * 0.16));
    const collarFeather = Math.max(8, Math.round(faceH * 0.08));
    const colLOuter = Math.max(0, effNeckLeft - collarPad - collarFeather);
    const colLInner = Math.max(colLOuter, effNeckLeft - collarPad);
    const colRInner = Math.min(width, effNeckRight + collarPad);
    const colROuter = Math.min(width, effNeckRight + collarPad + collarFeather);
    bCtx.clearRect(0, 0, width, height);
    bCtx.save();
    const vCollar = bCtx.createLinearGradient(0, collarCutTop, 0, collarCutFull);
    vCollar.addColorStop(0, 'rgba(0,0,0,0)');
    vCollar.addColorStop(1, 'rgba(0,0,0,1)');
    bCtx.fillStyle = vCollar;
    bCtx.fillRect(0, collarCutTop, width, height - collarCutTop);
    bCtx.globalCompositeOperation = 'destination-in';
    const hCollar = bCtx.createLinearGradient(0, 0, width, 0);
    const s0 = Math.max(0, Math.min(1, colLOuter / width));
    const s1 = Math.max(s0, Math.min(1, colLInner / width));
    const s2 = Math.max(s1, Math.min(1, colRInner / width));
    const s3 = Math.max(s2, Math.min(1, colROuter / width));
    hCollar.addColorStop(0, 'rgba(0,0,0,0)');
    hCollar.addColorStop(s0, 'rgba(0,0,0,0)');
    hCollar.addColorStop(s1, 'rgba(0,0,0,1)');
    hCollar.addColorStop(s2, 'rgba(0,0,0,1)');
    hCollar.addColorStop(s3, 'rgba(0,0,0,0)');
    hCollar.addColorStop(1, 'rgba(0,0,0,0)');
    bCtx.fillStyle = hCollar;
    bCtx.fillRect(0, collarCutTop, width, height - collarCutTop);
    if (neckRasterForLayer) {
      bCtx.globalCompositeOperation = 'source-over';
      bCtx.beginPath();
      const nrTop = Math.max(0, Math.min(height - 1, Math.round(chinY + Math.max(2, faceH * 0.01))));
      bCtx.rect(0, nrTop, width, height - nrTop);
      bCtx.clip();
      bCtx.drawImage(neckRasterForLayer.canvas, 0, 0, width, height);
    }
    bCtx.restore();

    mCtx.save();
    mCtx.globalCompositeOperation = 'destination-out';
    mCtx.drawImage(bgPatchCanvas, 0, 0, width, height);
    mCtx.restore();
    bCtx.clearRect(0, 0, width, height);
  }

  // 2. Base-layer erase mask: dilated around maskCanvas & anatomical face contour so NO original
  //    static head rim, stray hair wisps, chin shadow, or ghost outlines linger behind the 3D head,
  //    while keeping stationary behind-head glass orbs & collar untouched.
  // Use tighter base-layer dilation when user manually erased borders so collar/glasses/background stay intact.
  const eraseDilate = isManualSegMask
    ? Math.max(2, Math.round(sphere.rx * 0.012))
    : Math.max(3, Math.round(Math.max(maskBlurPx * 1.15, sphere.rx * 0.025)));
  eCtx.clearRect(0, 0, width, height);
  eCtx.save();
  eCtx.fillStyle = '#fff';
  if (useSegMask && segMaskImg) {
    // Multi-offset radial dilation covers hair tips and mask softening edges.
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
    // Only union with the tight anatomical face/head hull for unedited auto masks;
    // when manually edited/erased, keep erased areas strictly preserved on the base portrait!
    if (!isManualSegMask) {
      if (faceContourActive && facePolyCount >= 3) {
        traceContourHull(
          eCtx,
          sphere,
          facePolyXY,
          facePolyCount,
          true,
          faceRigidMarginPx,
          hairPolyXY,
          hairPolyCount,
          hairContourActive,
          chinY,
          faceH,
          -4
        );
        eCtx.fill();
      } else {
        const eyeMidX = (landmarks.leftEye.x + landmarks.rightEye.x) * 0.5 * (width / 1000);
        const eyeMidY = (landmarks.leftEye.y + landmarks.rightEye.y) * 0.5 * (height / 1000);
        const faceRx = Math.max(22, Math.min(sphere.rx * 0.9, faceH * 0.74));
        const faceRy = Math.max(26, Math.min(sphere.ry * 0.92, faceH * 0.9));
        eCtx.beginPath();
        eCtx.ellipse(eyeMidX, (eyeMidY + chinY) * 0.5, faceRx, faceRy, sphere.tiltRad, 0, Math.PI * 2);
        eCtx.fill();
      }
    }
  } else if (useWholeSphereMask) {
    const eraseOut = Math.max(5, Math.round(maskBlurPx * 1.25));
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
      -Math.max(4, maskBlurPx * 1.1)
    );
    eCtx.fill();
  }
  // Guarantee every pixel present on the moving 3D head mask (+2px cardinal pad) is erased on base layer.
  eCtx.drawImage(maskCanvas, 0, 0, width, height);
  eCtx.drawImage(maskCanvas, 2, 0, width, height);
  eCtx.drawImage(maskCanvas, -2, 0, width, height);
  eCtx.drawImage(maskCanvas, 0, 2, width, height);
  eCtx.drawImage(maskCanvas, 0, -2, width, height);
  if (hairUnionCanvas) {
    // Erase slightly wider around the unified hair layer so zero static duplicate rim shows on turns.
    eCtx.drawImage(hairUnionCanvas, 3, 0, width, height);
    eCtx.drawImage(hairUnionCanvas, -3, 0, width, height);
    eCtx.drawImage(hairUnionCanvas, 0, 3, width, height);
    eCtx.drawImage(hairUnionCanvas, 0, -3, width, height);
  }
  eCtx.restore();

  // Protect stationary neck/collar zone smoothly right below the chin so high collars stay crisp.
  const neckGuardTop = Math.min(height - 1, Math.max(0, Math.round(chinY + Math.max(1, faceH * 0.015))));
  const neckGuardBot = Math.min(height, Math.round(chinY + Math.max(8, faceH * 0.07)));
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
  // When MediaPipe/refined neck mask is present, preserve the exact curved neck silhouette
  // below the chin so side-hair erase dilation never bites into the neck edges.
  if (neckRasterForLayer) {
    const neckCutTop = Math.max(0, Math.min(height - 1, Math.round(chinY + Math.max(2, faceH * 0.02))));
    eCtx.save();
    eCtx.beginPath();
    eCtx.rect(0, neckCutTop, width, height - neckCutTop);
    eCtx.clip();
    eCtx.globalCompositeOperation = 'destination-out';
    eCtx.drawImage(neckRasterForLayer.canvas, 0, 0, width, height);
    eCtx.restore();
  }

  // Only keep static lower-lateral hair on the base portrait when NO unified hair-region
  // mask is defined. Once the user extracts/paints hair (via MediaPipe or brush), the
  // entire hair region moves cohesively as ONE undivided unit with zero horizontal splitting!
  if (!isManualSegMask && !hairUnionCanvas) {
    const sideMouthW = Math.max(
      20,
      Math.hypot(
        landmarks.mouthRight.x - landmarks.mouthLeft.x,
        landmarks.mouthRight.y - landmarks.mouthLeft.y
      ) *
        (width / 1000)
    );
    const sideNeckCx =
      typeof landmarks.throat?.x === 'number'
        ? (landmarks.chinBottom.x * 0.45 + landmarks.throat.x * 0.55) * (width / 1000)
        : landmarks.chinBottom.x * (width / 1000);
    const sideJawHalfW = Math.max(sideMouthW * 0.88, Math.min(sphere.rx * 0.64, faceH * 0.54));
    const sideFeatherW = Math.max(12, Math.round(faceH * 0.16));
    const hairKeepTopY = Math.min(height - 1, Math.max(0, chinY - faceH * 0.16));
    const hairKeepFullY = Math.min(height, chinY + Math.max(8, faceH * 0.08));
    if (hairKeepFullY > hairKeepTopY + 2) {
      bCtx.clearRect(0, 0, width, height);
      bCtx.save();
      const vKeep = bCtx.createLinearGradient(0, hairKeepTopY, 0, hairKeepFullY);
      vKeep.addColorStop(0, 'rgba(0,0,0,0)');
      vKeep.addColorStop(1, 'rgba(0,0,0,1)');
      bCtx.fillStyle = vKeep;
      bCtx.fillRect(0, hairKeepTopY, width, height - hairKeepTopY);

      // Multiply by lateral clearance outside the central jaw/neck column.
      bCtx.globalCompositeOperation = 'destination-in';
      const hKeep = bCtx.createLinearGradient(0, 0, width, 0);
      const stop0 = Math.max(0, Math.min(1, (sideNeckCx - sideJawHalfW - sideFeatherW) / width));
      const stop1 = Math.max(stop0, Math.min(1, (sideNeckCx - sideJawHalfW) / width));
      const stop2 = Math.max(stop1, Math.min(1, (sideNeckCx + sideJawHalfW) / width));
      const stop3 = Math.max(stop2, Math.min(1, (sideNeckCx + sideJawHalfW + sideFeatherW) / width));
      hKeep.addColorStop(0, 'rgba(0,0,0,1)');
      hKeep.addColorStop(stop0, 'rgba(0,0,0,1)');
      hKeep.addColorStop(stop1, 'rgba(0,0,0,0)');
      hKeep.addColorStop(stop2, 'rgba(0,0,0,0)');
      hKeep.addColorStop(stop3, 'rgba(0,0,0,1)');
      hKeep.addColorStop(1, 'rgba(0,0,0,1)');
      bCtx.fillStyle = hKeep;
      bCtx.fillRect(0, hairKeepTopY, width, height - hairKeepTopY);
      bCtx.restore();

      eCtx.save();
      eCtx.globalCompositeOperation = 'destination-out';
      eCtx.drawImage(bgPatchCanvas, 0, 0, width, height);
      eCtx.restore();
    }
  }

  // Lightly feather only the dilated exterior rim (core stays 100% opaque).
  const eraseBlur = Math.max(1, Math.min(2.5, Math.round(maskBlurPx * 0.45)));
  const eScratch = bCtx; // reuse bgPatchCanvas temporarily to blur without shrinking core
  eScratch.clearRect(0, 0, width, height);
  eScratch.save();
  eScratch.filter = `blur(${eraseBlur}px)`;
  eScratch.drawImage(eraseCanvas, 0, 0, width, height);
  eScratch.restore();
  eCtx.clearRect(0, 0, width, height);
  eCtx.drawImage(bgPatchCanvas, 0, 0, width, height);

  // Three-segment hair: retain mid/lower hair beside the jaw in the base
  // layer where the moving layer cannot cover the erase disc (wall crescent).
  // Respect a manual seg mask / unified hair-region mask exactly like the
  // side-hair keep above: user-painted hair moves as one unit, and erased
  // pixels stay erased — retention must not resurrect them on the base layer.
  // Static lower hair retention is disabled so turning does not ghost ears/shoulders.

  // 3. Build seamless background patch behind the head so turning reveals
  //    clean background pixels without projecting frosted/skin colors or leaving static ghosts.
  // The 2D egg used for the erase mask can be larger than the rest-pose silhouette
  // of the 3D ellipsoid/capsule. Pixels erased outside that silhouette are never
  // redrawn by the mesh, so at REST a crescent of hair/skin along the jaw simply
  // vanished (replaced by the fill). Never erase beyond what the mesh can redraw.
  if (!useSegMask && hs?.shape !== 'facemesh') {
    eCtx.save();
    eCtx.globalCompositeOperation = 'destination-in';
    eCtx.fillStyle = '#fff';
    traceCapsuleOrEllipse(
      eCtx,
      sphere.cx,
      sphere.cy,
      Math.max(12, sphere.rx - 1.5),
      Math.max(12, sphere.ry - 1.5),
      sphere.capsuleStraight,
      sphere.tiltRad
    );
    eCtx.fill();
    eCtx.restore();
  }
  const eData = eCtx.getImageData(0, 0, width, height).data;
  if (!useSegMask && !hasTransparentBg && !hasSemiTransparentBg) {
    extendMaskOverErasedContent(mCtx, eData, sourcePixels, width, height, sphere, chinY, faceH);
  }
  // Multi-layer hair analysis (runs ONCE per portrait/mask rebuild):
  // refines wispy edge alpha, decontaminates background bleed, and builds the
  // 96×96 volumetric thickness + 2D structure-tensor strand-orientation texture.
  const eyeMidYHair = ((landmarks.leftEye.y + landmarks.rightEye.y) * 0.5 * height) / 1000;
  const hairAnalysis = buildHairAnalysis({
    sourcePixels,
    maskCanvas,
    width,
    height,
    sphereCx: sphere.cx,
    sphereCy: sphere.cy,
    sphereRx: sphere.rx,
    sphereRy: sphere.ry,
    chinY,
    eyeMidY: eyeMidYHair,
    faceH,
    hasTransparentBg,
    paintedHairMask: getHairRegionMaskRaster(landmarks),
    prevDecontamCanvas: _layerCache?.decontamFringeCanvas ?? null,
    prevFieldCanvas: _layerCache?.hairFieldCanvas ?? null,
  });
  let minY = height;
  let maxY = 0;
  let semiInsideCount = 0;
  let clearInsideCount = 0;
  let totalInsideCount = 0;
  for (let y = 0; y < height; y++) {
    const rowOff = y * width;
    for (let x = 0; x < width; x += 2) {
      if (eData[(rowOff + x) * 4 + 3] > 12) {
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
        totalInsideCount++;
        const sa = sourcePixels[(rowOff + x) * 4 + 3];
        if (sa < 245) semiInsideCount++;
        if (sa < 64) clearInsideCount++;
      }
    }
  }
  const effTransparentBg =
    hasTransparentBg || (totalInsideCount > 20 && clearInsideCount > totalInsideCount * 0.35);
  let hasSemiOrTranspPerimeter =
    !effTransparentBg &&
    (hasSemiTransparentBg || (totalInsideCount > 20 && semiInsideCount > totalInsideCount * 0.12));
  if (minY > maxY) {
    const vertHalfExt =
      Math.abs(sphere.ry * Math.cos(sphere.tiltRad)) +
      Math.abs(sphere.rx * Math.sin(sphere.tiltRad));
    minY = Math.max(0, Math.floor(sphere.cy - vertHalfExt - 6));
    maxY = Math.min(height - 1, Math.ceil(sphere.cy + vertHalfExt + 6));
  }

  bCtx.clearRect(0, 0, width, height);

  // Detect stationary neck column directly below the erased chin contour so the
  // submental region uses real nearby neck/collar pixels from just below the neck
  // while leaving intact pixels below `neckGuardBot` untouched.
  const nx0 = Math.max(0, Math.floor(neckCx - maxNeckHalfW));
  const nx1 = Math.min(width - 1, Math.ceil(neckCx + maxNeckHalfW));
  const yBelowCol = new Int16Array(width);
  yBelowCol.fill(-1);
  const neckScanStart = Math.max(minY, Math.round(chinY - faceH * 0.12));
  const neckScanEnd = Math.min(height - 2, Math.ceil(maxY + 12));
  for (let x = nx0; x <= nx1; x++) {
    for (let y = neckScanStart; y <= neckScanEnd; y++) {
      if (eData[(y * width + x) * 4 + 3] <= 12) {
        yBelowCol[x] = y;
        break;
      }
    }
  }

  const probeCleanExteriorAtY = (yRow: number, startX: number, dir: -1 | 1) => {
    const sy = Math.max(0, Math.min(height - 1, Math.round(yRow)));
    const rowOff = sy * width;
    for (let step = 0; step < Math.round(sphere.rx * 0.8); step += 2) {
      const x = Math.max(0, Math.min(width - 1, Math.round(startX + dir * step)));
      if (eData[(rowOff + x) * 4 + 3] <= 16) {
        const p = (rowOff + x) * 4;
        return { r: sourcePixels[p], g: sourcePixels[p + 1], b: sourcePixels[p + 2], a: sourcePixels[p + 3] };
      }
    }
    return { r: 0, g: 0, b: 0, a: 0 };
  };
  const chinRefY = Math.min(height - 2, Math.round(chinY + Math.max(4, faceH * 0.04)));
  const chinBgL = probeCleanExteriorAtY(chinRefY, neckCx - sphere.rx * 0.72, -1);
  const chinBgR = probeCleanExteriorAtY(chinRefY, neckCx + sphere.rx * 0.72, 1);

  const cxInt = Math.max(nx0, Math.min(nx1, Math.round(neckCx)));
  let neckEdgeL = cxInt;
  let neckEdgeR = cxInt;
  let coreNeckR = 0, coreNeckG = 0, coreNeckB = 0, coreNeckA = 0, coreNeckC = 0;
  for (let dx = -3; dx <= 3; dx++) {
    const x = Math.max(nx0, Math.min(nx1, cxInt + dx));
    const yb = yBelowCol[x];
    if (yb >= 0) {
      const yp = Math.min(height - 1, yb + 2);
      const p = (yp * width + x) * 4;
      if (sourcePixels[p + 3] >= 150) {
        coreNeckR += sourcePixels[p];
        coreNeckG += sourcePixels[p + 1];
        coreNeckB += sourcePixels[p + 2];
        coreNeckA += sourcePixels[p + 3];
        coreNeckC++;
      }
    }
  }
  if (coreNeckC > 0) {
    coreNeckR /= coreNeckC;
    coreNeckG /= coreNeckC;
    coreNeckB /= coreNeckC;
    coreNeckA /= coreNeckC;
    for (let x = cxInt; x >= nx0; x--) {
      const yb = yBelowCol[x];
      if (yb < 0) break;
      const yp = Math.min(height - 1, yb + 2);
      const p = (yp * width + x) * 4;
      const a = sourcePixels[p + 3];
      if (a < 150) break;
      if (Math.abs(x - neckCx) > mouthW * 0.45 && chinBgL.a >= 150) {
        const dBg = Math.hypot(sourcePixels[p] - chinBgL.r, sourcePixels[p + 1] - chinBgL.g, sourcePixels[p + 2] - chinBgL.b);
        const dCore = Math.hypot(sourcePixels[p] - coreNeckR, sourcePixels[p + 1] - coreNeckG, sourcePixels[p + 2] - coreNeckB);
        if (dBg < 24 && dCore > 24) break;
      }
      neckEdgeL = x;
    }
    for (let x = cxInt; x <= nx1; x++) {
      const yb = yBelowCol[x];
      if (yb < 0) break;
      const yp = Math.min(height - 1, yb + 2);
      const p = (yp * width + x) * 4;
      const a = sourcePixels[p + 3];
      if (a < 150) break;
      if (Math.abs(x - neckCx) > mouthW * 0.45 && chinBgR.a >= 150) {
        const dBg = Math.hypot(sourcePixels[p] - chinBgR.r, sourcePixels[p + 1] - chinBgR.g, sourcePixels[p + 2] - chinBgR.b);
        const dCore = Math.hypot(sourcePixels[p] - coreNeckR, sourcePixels[p + 1] - coreNeckG, sourcePixels[p + 2] - coreNeckB);
        if (dBg < 24 && dCore > 24) break;
      }
      neckEdgeR = x;
    }
  }
  if (neckRasterForLayer) {
    // Use true MediaPipe anatomical neck silhouette bounds instead of fragile color probing.
    const rEdgeL = Math.max(0, Math.floor((neckRasterForLayer.minX / neckRasterForLayer.width) * width));
    const rEdgeR = Math.min(width - 1, Math.ceil(((neckRasterForLayer.maxX + 1) / neckRasterForLayer.width) * width));
    if (rEdgeR - rEdgeL >= 8) {
      neckEdgeL = rEdgeL;
      neckEdgeR = rEdgeR;
      coreNeckC = Math.max(coreNeckC, 1);
    }
  }
  const hasValidNeck = (Boolean(neckRasterForLayer) && neckEdgeR - neckEdgeL >= 8) || (coreNeckC > 0 && neckEdgeR - neckEdgeL >= 8);
  const neckFillTopY = Math.max(minY, Math.round(chinY - faceH * 0.36));
  const neckFullBlendY = Math.max(neckFillTopY + 6, Math.round(chinY - faceH * 0.08));

  // Mirror-continue the real neck upward instead of smearing the single row just
  // below the cut. Vertical extrusion turned the neck plug into a flat block with
  // visible vertical streaks and no skin grain; reflecting the pixels directly
  // under the chin keeps texture and the natural neck shading. Reflection depth
  // stops where the colour leaves the neck (collar, hair, sweater) so clothing is
  // never mirrored up behind the head.
  const mirrorDepthCol = new Int16Array(width).fill(-1);
  const neckMirrorDepth = (cxS: number, yAnchor: number, refR: number, refG: number, refB: number): number => {
    const cached = mirrorDepthCol[cxS];
    if (cached >= 0) return cached;
    const maxD = Math.max(8, Math.round(faceH * 0.55));
    let d = 0;
    for (let k = 1; k <= maxD; k++) {
      const yy = yAnchor + k;
      if (yy >= height - 1) break;
      const sp = (yy * width + cxS) * 4;
      if (sourcePixels[sp + 3] < 150) break;
      if (Math.hypot(sourcePixels[sp] - refR, sourcePixels[sp + 1] - refG, sourcePixels[sp + 2] - refB) > 42) break;
      d = k;
    }
    mirrorDepthCol[cxS] = d;
    return d;
  };
  const sampleNeckBelowAt = (x: number, y: number): [number, number, number, number] | null => {
    const cxS = Math.max(neckEdgeL, Math.min(neckEdgeR, x));
    let yb = yBelowCol[cxS];
    if (yb < 0) yb = yBelowCol[cxInt];
    if (yb < 0) return null;
    const yAnchor = Math.min(height - 1, yb + 2);
    const refP = (yAnchor * width + cxS) * 4;
    const refR = sourcePixels[refP];
    const refG = sourcePixels[refP + 1];
    const refB = sourcePixels[refP + 2];
    const refA = sourcePixels[refP + 3];
    if (refA < 120) return null;
    const depth = neckMirrorDepth(cxS, yAnchor, refR, refG, refB);
    let sr = refR;
    let sg = refG;
    let sb = refB;
    let sa = refA;
    if (depth >= 4) {
      // Ping-pong reflection of the rows under the cut: dist 1,2,3.. -> 1..depth..1..
      const dist = Math.max(1, yb - y);
      const period = depth * 2;
      let off = dist % period;
      if (off > depth) off = period - off;
      const yy = Math.min(height - 1, yAnchor + Math.max(1, off));
      // Light 3-tap horizontal average keeps grain but hides single-pixel seams.
      let aR = 0, aG = 0, aB = 0, aA = 0, aC = 0;
      for (let dx = -1; dx <= 1; dx++) {
        const sx = Math.max(nx0, Math.min(nx1, cxS + dx));
        const sp = (yy * width + sx) * 4;
        if (sourcePixels[sp + 3] < 150) continue;
        if (Math.hypot(sourcePixels[sp] - refR, sourcePixels[sp + 1] - refG, sourcePixels[sp + 2] - refB) > 48) continue;
        aR += sourcePixels[sp];
        aG += sourcePixels[sp + 1];
        aB += sourcePixels[sp + 2];
        aA += sourcePixels[sp + 3];
        aC++;
      }
      if (aC > 0) {
        sr = aR / aC;
        sg = aG / aC;
        sb = aB / aC;
        sa = aA / aC;
      }
    }
    const midShadow =
      1 -
      0.06 *
        smoothstep(neckFillTopY, Math.max(neckFillTopY + 2, yb - 4), y) *
        (1 - smoothstep(Math.max(neckFillTopY + 2, yb - 8), yb, y));
    return [sr * midShadow, sg * midShadow, sb * midShadow, sa];
  };
  // Horizontal feather of the neck plug scales with neck width (was a fixed 7px,
  // which read as a hard vertical edge at the sides of the neck).
  const neckFeatherPx = Math.max(8, Math.min(22, Math.round((neckEdgeR - neckEdgeL) * 0.1)));

  if (!effTransparentBg) {
    // Estimate central face skin RGB so jaw/ear/neck samples can never smear skin across background.
    const faceSampleX = Math.max(4, Math.min(width - 5, Math.round((landmarks.leftEye.x + landmarks.rightEye.x) * 0.5 * (width / 1000))));
    const faceSampleY = Math.max(4, Math.min(height - 5, Math.round(((landmarks.leftEye.y + landmarks.rightEye.y) * 0.5 * 0.45 + landmarks.upperLip.y * 0.55) * (height / 1000))));
    let skinR = 0, skinG = 0, skinB = 0, skinC = 0;
    for (let dy = -4; dy <= 4; dy += 2) {
      for (let dx = -4; dx <= 4; dx += 2) {
        const sp = ((faceSampleY + dy) * width + (faceSampleX + dx)) * 4;
        if (sourcePixels[sp + 3] > 200) {
          skinR += sourcePixels[sp];
          skinG += sourcePixels[sp + 1];
          skinB += sourcePixels[sp + 2];
          skinC++;
        }
      }
    }
    if (skinC > 0) {
      skinR /= skinC;
      skinG /= skinC;
      skinB /= skinC;
    }

    const cornerSampleY = Math.max(2, minY - Math.max(10, Math.round(eraseBlur * 2)));
    const cornerL = (cornerSampleY * width + Math.max(4, Math.round(sphere.cx - sphere.rx * 1.25))) * 4;
    const cornerR = (cornerSampleY * width + Math.min(width - 5, Math.round(sphere.cx + sphere.rx * 1.25))) * 4;
    const extBgDiffersFromSkin =
      skinC > 0 &&
      Math.hypot((sourcePixels[cornerL] + sourcePixels[cornerR]) * 0.5 - skinR, (sourcePixels[cornerL + 1] + sourcePixels[cornerR + 1]) * 0.5 - skinG, (sourcePixels[cornerL + 2] + sourcePixels[cornerR + 2]) * 0.5 - skinB) > 42;

    const outImg = bCtx.createImageData(width, height);
    const out = outImg.data;
    const padSample = Math.max(6, Math.round(sphere.rx * 0.065));
    const topY = Math.max(0, minY - Math.max(8, Math.round(eraseBlur * 2.0)));

    let cleanPrevL: [number, number, number, number] | null = null;
    let cleanPrevR: [number, number, number, number] | null = null;
    let hasTranslucentPatchRow = false;

    // Plain-wall backdrops get a 2-D harmonic fill (no hair-coloured streaks, no
    // disc outline); anything busier keeps the legacy row-gradient fill below.
    const cornerWallDiff = Math.hypot(
      sourcePixels[cornerL] - sourcePixels[cornerR],
      sourcePixels[cornerL + 1] - sourcePixels[cornerR + 1],
      sourcePixels[cornerL + 2] - sourcePixels[cornerR + 2]
    );
    const wallDiffused =
      sourcePixels[cornerL + 3] >= 250 && sourcePixels[cornerR + 3] >= 250 && cornerWallDiff < 48
        ? buildWallDiffusionBackdrop(
            sourcePixels,
            eData,
            width,
            height,
            minY,
            maxY,
            (sourcePixels[cornerL] + sourcePixels[cornerR]) * 0.5,
            (sourcePixels[cornerL + 1] + sourcePixels[cornerR + 1]) * 0.5,
            (sourcePixels[cornerL + 2] + sourcePixels[cornerR + 2]) * 0.5,
            38
          )
        : null;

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
      // Sample clean 3-row x 5-col exterior strips outside erased silhouette (including alpha).
      let lR = 0, lG = 0, lB = 0, lA = 0, lC = 0;
      let rR = 0, rG = 0, rB = 0, rA = 0, rC = 0;
      for (let dy = -2; dy <= 2; dy += 2) {
        const sy = Math.max(0, Math.min(height - 1, y + dy));
        const sRow = sy * width;
        for (let k = 0; k < 5; k++) {
          const lx = Math.max(0, sLx - k);
          const rx = Math.min(width - 1, sRx + k);
          if (eData[(sRow + lx) * 4 + 3] <= 20) {
            const lp = (sRow + lx) * 4;
            lR += sourcePixels[lp]; lG += sourcePixels[lp + 1]; lB += sourcePixels[lp + 2]; lA += sourcePixels[lp + 3]; lC++;
          }
          if (eData[(sRow + rx) * 4 + 3] <= 20) {
            const rp = (sRow + rx) * 4;
            rR += sourcePixels[rp]; rG += sourcePixels[rp + 1]; rB += sourcePixels[rp + 2]; rA += sourcePixels[rp + 3]; rC++;
          }
        }
      }
      if (lC > 0) {
        lR /= lC; lG /= lC; lB /= lC; lA /= lC;
        if (extBgDiffersFromSkin && cleanPrevL && Math.hypot(lR - skinR, lG - skinG, lB - skinB) < 28 && y > sphere.cy) {
          lR = cleanPrevL[0]; lG = cleanPrevL[1]; lB = cleanPrevL[2]; lA = cleanPrevL[3];
        } else {
          cleanPrevL = [lR, lG, lB, lA];
        }
      } else if (cleanPrevL) {
        [lR, lG, lB, lA] = cleanPrevL;
      } else {
        const lp = (rowOff + sLx) * 4;
        lR = sourcePixels[lp]; lG = sourcePixels[lp + 1]; lB = sourcePixels[lp + 2]; lA = sourcePixels[lp + 3];
      }

      if (rC > 0) {
        rR /= rC; rG /= rC; rB /= rC; rA /= rC;
        if (extBgDiffersFromSkin && cleanPrevR && Math.hypot(rR - skinR, rG - skinG, rB - skinB) < 28 && y > sphere.cy) {
          rR = cleanPrevR[0]; rG = cleanPrevR[1]; rB = cleanPrevR[2]; rA = cleanPrevR[3];
        } else {
          cleanPrevR = [rR, rG, rB, rA];
        }
      } else if (cleanPrevR) {
        [rR, rG, rB, rA] = cleanPrevR;
      } else {
        const rp = (rowOff + sRx) * 4;
        rR = sourcePixels[rp]; rG = sourcePixels[rp + 1]; rB = sourcePixels[rp + 2]; rA = sourcePixels[rp + 3];
      }

      if (lA < 250 || rA < 250) {
        hasTranslucentPatchRow = true;
      }

      const span = Math.max(1, xR - xL);
      const crownT = y < sphere.cy ? smoothstep(minY, Math.max(minY + 14, sphere.cy - sphere.ry * 0.42), y) : 1;
      const vNeckW = hasValidNeck && y >= neckFillTopY ? smoothstep(neckFillTopY, neckFullBlendY, y) : 0;

      for (let x = xL; x <= xR; x++) {
        const p = (rowOff + x) * 4;
        const rawA = eData[p + 3];
        if (rawA <= 4) continue;
        const t = (x - xL) / span;
        let rr = lR + (rR - lR) * t;
        let gg = lG + (rG - lG) * t;
        let bb = lB + (rB - lB) * t;
        let aa = lA + (rA - lA) * t;
        if (wallDiffused) {
          const bx = x - wallDiffused.x0;
          const by = y - wallDiffused.y0;
          if (bx >= 0 && by >= 0 && bx < wallDiffused.bw && by < wallDiffused.bh) {
            const wo = (by * wallDiffused.bw + bx) * 3;
            rr = wallDiffused.rgb[wo];
            gg = wallDiffused.rgb[wo + 1];
            bb = wallDiffused.rgb[wo + 2];
            aa = 255;
          }
        }
        if (crownT < 1 && !wallDiffused) {
          let tR = 0, tG = 0, tB = 0, tA = 0, tC = 0;
          for (let dx = -2; dx <= 2; dx += 2) {
            const tx = Math.max(0, Math.min(width - 1, x + dx));
            const tp = (topY * width + tx) * 4;
            tR += sourcePixels[tp]; tG += sourcePixels[tp + 1]; tB += sourcePixels[tp + 2]; tA += sourcePixels[tp + 3]; tC++;
          }
          tR /= tC; tG /= tC; tB /= tC; tA /= tC;
          if (tA < 250) hasTranslucentPatchRow = true;
          rr = tR * (1 - crownT) + rr * crownT;
          gg = tG * (1 - crownT) + gg * crownT;
          bb = tB * (1 - crownT) + bb * crownT;
          aa = tA * (1 - crownT) + aa * crownT;
        }
        if (vNeckW > 0.001 && x >= neckEdgeL - 3 && x <= neckEdgeR + 3) {
          const hNeckW = Math.min(
            smoothstep(neckEdgeL - 3, neckEdgeL + neckFeatherPx, x),
            1 - smoothstep(neckEdgeR - neckFeatherPx, neckEdgeR + 3, x)
          );
          const neckMix = hNeckW * vNeckW;
          if (neckMix > 0.001) {
            const nCol = sampleNeckBelowAt(x, y);
            if (nCol) {
              rr = rr * (1 - neckMix) + nCol[0] * neckMix;
              gg = gg * (1 - neckMix) + nCol[1] * neckMix;
              bb = bb * (1 - neckMix) + nCol[2] * neckMix;
              aa = aa * (1 - neckMix) + nCol[3] * neckMix;
            }
          }
        } else if (
          hairAnalysis.hasHairRegion &&
          y >= neckFillTopY &&
          y <= chinY + faceH * 0.14
        ) {
          // Baked inner-hair seam fill strictly inside the narrow jaw-to-hair tuck
          // just outside the neck edges so turning/nodding never flashes bright wall slivers.
          const distOutL = neckEdgeL - x;
          const distOutR = x - neckEdgeR;
          const seamBandW = Math.max(8, Math.round(faceH * 0.11));
          const inSeamBand =
            (distOutL >= 0 && distOutL <= seamBandW) ||
            (distOutR >= 0 && distOutR <= seamBandW);
          if (inSeamBand) {
            const dEdge = distOutL >= 0 ? distOutL : distOutR;
            const seamH = 1 - smoothstep(0, seamBandW, dEdge);
            const seamV =
              smoothstep(neckFillTopY, chinY - faceH * 0.08, y) *
              (1 - smoothstep(chinY + faceH * 0.02, chinY + faceH * 0.14, y));
            const seamW = seamH * seamV * 0.58;
            if (seamW > 0.01) {
              rr = rr * (1 - seamW) + hairAnalysis.innerHairRgb[0] * seamW;
              gg = gg * (1 - seamW) + hairAnalysis.innerHairRgb[1] * seamW;
              bb = bb * (1 - seamW) + hairAnalysis.innerHairRgb[2] * seamW;
            }
          }
        }
        // Keep original neck & lower portrait pixels intact proportionally below neckGuardTop.
        const eraseWeight =
          y >= neckGuardTop
            ? rawA / 255
            : rawA >= 96
              ? 1
              : Math.min(1, (rawA / 96) * 1.15);
        const outA = Math.round(aa * eraseWeight);
        out[p] = rr | 0;
        out[p + 1] = gg | 0;
        out[p + 2] = bb | 0;
        out[p + 3] = outA;
      }
    }
    if (hasTranslucentPatchRow) {
      hasSemiOrTranspPerimeter = true;
    }
    bCtx.putImageData(outImg, 0, 0);
  } else if (hasValidNeck) {
    // Transparent-background portraits still fill strictly behind the chin inside the neck column
    // using real nearby neck pixels from right below, keeping all background/collar intact.
    const outImg = bCtx.createImageData(width, height);
    const out = outImg.data;
    for (let y = Math.max(minY, neckFillTopY); y <= maxY; y++) {
      const vNeckW = smoothstep(neckFillTopY, neckFullBlendY, y);
      if (vNeckW <= 0.001) continue;
      const rowOff = y * width;
      for (let x = Math.max(0, neckEdgeL - 2); x <= Math.min(width - 1, neckEdgeR + 2); x++) {
        const p = (rowOff + x) * 4;
        const rawA = eData[p + 3];
        if (rawA <= 4) continue;
        const hNeckW = Math.min(
          smoothstep(neckEdgeL - 2, neckEdgeL + neckFeatherPx, x),
          1 - smoothstep(neckEdgeR - neckFeatherPx, neckEdgeR + 2, x)
        );
        const neckMix = hNeckW * vNeckW * (rawA / 255);
        if (neckMix <= 0.01) continue;
        const nCol = sampleNeckBelowAt(x, y);
        if (!nCol) continue;
        out[p] = nCol[0] | 0;
        out[p + 1] = nCol[1] | 0;
        out[p + 2] = nCol[2] | 0;
        out[p + 3] = Math.round(nCol[3] * neckMix);
      }
    }
    bCtx.putImageData(outImg, 0, 0);
  }

  // Detect the bottom of the continuous neck skin (`collarY`) so the weighted neck
  // transition layer pins strictly at 0 displacement where the shirt/collar begins.
  let neckMeta: NeckRegionMeta | null = null;
  if (hasValidNeck) {
    const minCollarY = Math.min(height - 1, Math.round(chinY + Math.max(20, faceH * 0.24)));
    const maxCollarY = Math.min(height - 1, Math.round(chinY + Math.max(36, faceH * 0.68)));
    const sampleSpanHalf = Math.max(3, Math.round((neckEdgeR - neckEdgeL) * 0.22));
    const sStartX = Math.max(neckEdgeL, Math.round(neckCx - sampleSpanHalf));
    const sEndX = Math.min(neckEdgeR, Math.round(neckCx + sampleSpanHalf));
    let startY = Math.max(0, Math.min(height - 2, Math.round(chinY + Math.max(4, faceH * 0.05))));
    if (yBelowCol[cxInt] >= 0) {
      startY = Math.max(startY, Math.min(height - 2, yBelowCol[cxInt] + 3));
    }
    let refR = 0, refG = 0, refB = 0, refC = 0;
    for (let ry = startY; ry <= Math.min(height - 1, startY + 3); ry++) {
      const ro = ry * width;
      for (let rx = sStartX; rx <= sEndX; rx += 2) {
        const sp = (ro + rx) * 4;
        if (sourcePixels[sp + 3] >= 160) {
          refR += sourcePixels[sp];
          refG += sourcePixels[sp + 1];
          refB += sourcePixels[sp + 2];
          refC++;
        }
      }
    }
    let collarY = maxCollarY;
    if (neckRasterForLayer) {
      collarY = Math.max(
        minCollarY,
        Math.min(
          // Same cap the colour-probe path uses: a neck mask running to the
          // bottom of frame must not drag the LBS pin into the torso.
          maxCollarY,
          Math.round(((neckRasterForLayer.maxY + 1) / neckRasterForLayer.height) * height)
        )
      );
    } else if (refC > 0) {
      refR /= refC;
      refG /= refC;
      refB /= refC;
      let runBreak = 0;
      for (let ry = Math.max(startY + 2, minCollarY - 6); ry <= maxCollarY; ry += 2) {
        const ro = ry * width;
        let rowR = 0, rowG = 0, rowB = 0, rowC = 0;
        for (let rx = sStartX; rx <= sEndX; rx += 2) {
          const sp = (ro + rx) * 4;
          if (sourcePixels[sp + 3] >= 160) {
            rowR += sourcePixels[sp];
            rowG += sourcePixels[sp + 1];
            rowB += sourcePixels[sp + 2];
            rowC++;
          }
        }
        if (rowC === 0) {
          runBreak++;
        } else {
          const d = Math.hypot(rowR / rowC - refR, rowG / rowC - refG, rowB / rowC - refB);
          if (d > 42) runBreak++;
          else runBreak = 0;
        }
        if (runBreak >= 2) {
          collarY = Math.max(minCollarY, ry - 4);
          break;
        }
      }
    }
    neckMeta = {
      hasValidNeck: true,
      centerX: (neckEdgeL + neckEdgeR) * 0.5,
      edgeL: neckEdgeL,
      edgeR: neckEdgeR,
      width: neckEdgeR - neckEdgeL,
      topY: neckRasterForLayer
        ? Math.min(chinY, (neckRasterForLayer.minY / neckRasterForLayer.height) * height)
        : chinY,
      collarY,
      chinY,
      faceH,
      featherX: neckFeatherPx,
      maskCanvas: neckRasterForLayer ? neckRasterForLayer.canvas : null,
      maskVersion: neckRasterForLayer ? neckRasterForLayer.version : 0,
    };
  }

  _maskRebuildSeq++;
  _layerCache = {
    maskCanvas,
    eraseCanvas,
    bgPatchCanvas,
    decontamFringeCanvas: hairAnalysis.decontamFringeCanvas,
    hairFieldCanvas: hairAnalysis.hairFieldCanvas,
    hairFieldVersion: hairAnalysis.version,
    hasTransparentBg: effTransparentBg,
    hasSemiTransparentBg: hasSemiOrTranspPerimeter,
    maskVersion: _maskRebuildSeq,
    minY,
    maxY,
    neckMeta,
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
    outCtx.globalCompositeOperation = 'source-over';
    outCtx.drawImage(cache.bgPatchCanvas, 0, 0, width, height);
    outCtx.restore();
  } else if (cache.hasSemiTransparentBg) {
    outCtx.save();
    outCtx.globalCompositeOperation = 'destination-out';
    outCtx.drawImage(cache.eraseCanvas, 0, 0, width, height);
    outCtx.globalCompositeOperation = 'source-over';
    outCtx.drawImage(cache.bgPatchCanvas, 0, 0, width, height);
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
    lastMaskCanvas: null,
    lastMaskVersion: -1,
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
    locProjCenter: gl.getUniformLocation(program, 'uProjCenter'),
    locViewport: gl.getUniformLocation(program, 'uViewport'),
    locRot: gl.getUniformLocation(program, 'uRot'),
    locInvCamDist: gl.getUniformLocation(program, 'uInvCamDist'),
    locMaxDepth: gl.getUniformLocation(program, 'uMaxDepth'),
    locCapsuleStraight: gl.getUniformLocation(program, 'uCapsuleStraight'),
    locTiltCos: gl.getUniformLocation(program, 'uTiltCos'),
    locTiltSin: gl.getUniformLocation(program, 'uTiltSin'),
    locJawStrength: gl.getUniformLocation(program, 'uJawStrength'),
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

/** Draw a crisp on-canvas crosshair reticle marking the live 3D head rotation center. */
export function drawHeadPivotCrosshair(
  outCtx: CanvasRenderingContext2D,
  pivotX: number,
  pivotY: number,
  sizePx: number
): void {
  const r = Math.max(7, Math.min(18, sizePx));
  outCtx.save();
  outCtx.strokeStyle = 'rgba(16, 185, 129, 0.95)';
  outCtx.fillStyle = 'rgba(6, 78, 59, 0.85)';
  outCtx.lineWidth = 1.8;
  outCtx.beginPath();
  outCtx.arc(pivotX, pivotY, r * 0.55, 0, Math.PI * 2);
  outCtx.fill();
  outCtx.stroke();

  outCtx.beginPath();
  outCtx.moveTo(pivotX - r, pivotY);
  outCtx.lineTo(pivotX + r, pivotY);
  outCtx.moveTo(pivotX, pivotY - r);
  outCtx.lineTo(pivotX, pivotY + r);
  outCtx.stroke();

  outCtx.fillStyle = '#a7f3d0';
  outCtx.beginPath();
  outCtx.arc(pivotX, pivotY, 2.2, 0, Math.PI * 2);
  outCtx.fill();

  outCtx.font = 'bold 10px system-ui, sans-serif';
  outCtx.textAlign = 'center';
  outCtx.textBaseline = 'top';
  outCtx.strokeStyle = 'rgba(15, 23, 42, 0.9)';
  outCtx.lineWidth = 3;
  outCtx.strokeText('旋转中心', pivotX, pivotY + r + 3);
  outCtx.fillText('旋转中心', pivotX, pivotY + r + 3);
  outCtx.restore();
}

/**
 * Render the animated head canvas texture onto the true 3D rigid sphere rotated
 * around the anatomical rotation pivot, then composite onto `outCtx`.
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
    maskVersion = 0,
    wireOnly = false,
  } = params;

  const state = initWebGL(width, height);
  if (!state) {
    if (wireOnly) {
      if (showWireframe) drawHeadPivotCrosshair(outCtx, sphere.pivotX, sphere.pivotY, sphere.rx * 0.06);
      return;
    }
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
      const pivotDepth = Math.abs(sphere.pivotZ);
      outCtx.translate(
        sphere.pivotX + Math.sin(yaw) * pivotDepth,
        sphere.pivotY - Math.sin(pitch) * pivotDepth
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

  if (!wireOnly) {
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

    // Upload cached head mask texture whenever mask canvas or version changes.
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
  }

  fillHeadRotMat3(yaw, pitch, roll, _rotMat3);
  const invCamDist = 1.0 / (Math.max(width, height) * 3.0);
  const maxDepth = Math.max(sphere.rx, sphere.ry, sphere.rz) * 4.2;

  gl.uniform3f(state.locCenter, sphere.cx, sphere.cy, 0);
  gl.uniform3f(state.locRadii, sphere.rx, sphere.ry, sphere.rz);
  gl.uniform3f(state.locPivot, sphere.pivotX, sphere.pivotY, sphere.pivotZ);
  gl.uniform2f(state.locProjCenter, sphere.cx, sphere.cy);
  gl.uniform2f(state.locViewport, width, height);
  gl.uniformMatrix3fv(state.locRot, false, _rotMat3);
  gl.uniform1f(state.locInvCamDist, invCamDist);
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
