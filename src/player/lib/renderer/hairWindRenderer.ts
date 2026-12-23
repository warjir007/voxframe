// Real-time GPU Wind Flutter Renderer for user-painted hair regions.
//
// Works seamlessly BOTH at rest pose (stationary portrait / talking avatar) AND
// inside 3D Mesh Mode (baked directly onto `headTexBuf` so wind-blown hair
// rotates coherently in 3D space with zero separation and zero lip-sync impact).
//
// Key realism features:
//   - Strictly scoped to the user-painted `hairRegionMask` (zero face, eye, or
//     mouth pixels are ever touched; `chinProtectMask` zeroes flex automatically).
//   - Automatic root-to-tip flexibility curve: roots near the scalp/face border
//     stay firmly anchored (zero bald gaps), mid-length billows smoothly, and
//     outer tips flutter freely. Painting softer brush opacity dials flex down.
//   - Multi-octave traveling wind field: slow sweeping gust envelope × medium
//     silk-like lock waves × fine wispy strand ripple propagating downwind and
//     along the strand orientation tangent.
//   - Clean baked under-layer (inner-hair shade inside volume + local wall color
//     around outer silhouette) hides upwind double-edges even at strong breeze.
//   - Subtle silky sheen highlight modulation riding the traveling wave crests.

import type { ChinProtectMaskRaster } from './chinProtectMask';
import { sampleChinProtectMask01 } from './chinProtectMask';
import {
  sampleHairRegionMask01,
  type HairRegionMaskRaster,
} from './hairRegionMask';
import { smoothstep } from './math';
import type { HairWindConfig } from '../../../core/types';

export interface HairWindRenderParams {
  outCtx: CanvasRenderingContext2D;
  sourceCanvas: HTMLCanvasElement;
  sourcePixels: Uint8ClampedArray | undefined;
  width: number;
  height: number;
  timeSec: number;
  hairMask: HairRegionMaskRaster;
  windConfig: Required<HairWindConfig>;
  chinProtectMask?: ChinProtectMaskRaster | null;
  eyeMidX: number;
  eyeMidY: number;
  chinY: number;
  faceH: number;
  isMiniature?: boolean;
  effScale?: number;
  /** Optional already-decontaminated fringe canvas to layer onto the hair texture. */
  decontamFringeCanvas?: HTMLCanvasElement | null;
  /** Optional Depth Anything V2 grayscale depth canvas to align 3D hair depth with headFaceMesh3D. */
  depthMapCanvas?: HTMLCanvasElement | null;
  depthMapVersion?: number;
  depthMapStrength?: number;
  /** Optional 3D head rotation transform so the independent hair layer follows head turns 1:1 with zero clipping or splitting. */
  head3D?: {
    pivotX: number;
    pivotY: number;
    pivotZ: number;
    projCx: number;
    projCy: number;
    rx: number;
    ry: number;
    rz: number;
    yaw: number;
    pitch: number;
    roll: number;
    invCamDist: number;
  } | null;
  /** When true, only paints the soft under-fill onto `outCtx` (used inside headTexBuf before 3D head pass). */
  underFillOnly?: boolean;
  /** When true, skips painting the under-fill onto `outCtx` (used when drawing the 3D-coupled hair overlay after 3D head pass). */
  skipUnderFill?: boolean;
}

const GRID_COLS = 28;
const GRID_ROWS = 28;
const FLOATS_PER_VERT = 5; // x, y, flexWeight, tangentX, tangentY

const VERT_SRC = `
attribute vec2 aBasePos;
attribute float aFlex;
attribute vec2 aTangent;

uniform vec2 uViewport;
uniform float uTime;
uniform float uStrength;
uniform float uSpeed;
uniform vec2 uWindDir;
uniform float uGustiness;
uniform float uFaceH;
uniform float uUse3D;
uniform vec3 uPivot;
uniform vec2 uProjCenter;
uniform vec3 uRadii;
uniform mat3 uRot;
uniform float uInvCamDist;
uniform sampler2D uDepthTex;
uniform float uHasDepthTex;
uniform float uDepthStrength;

varying vec2 vUv;
varying float vFlex;
varying float vSheen;

void main() {
  float f = aFlex;
  vec2 pos = aBasePos;

  if (f > 0.002 && uStrength > 0.002) {
    float t = uTime * uSpeed;
    vec2 pNorm = aBasePos / max(32.0, uFaceH);
    vec2 windPerp = vec2(-uWindDir.y, uWindDir.x);

    // 1. Slow organic sweeping gust envelope (never robotic sine loop).
    float gustWave = 0.55 + 0.45 * (
      sin(t * 0.92 + dot(pNorm, uWindDir) * 0.65) * 0.62 +
      sin(t * 1.63 + dot(pNorm, windPerp) * 0.85 + 1.4) * 0.38
    );
    float gust = mix(0.85, max(0.18, gustWave), uGustiness);

    // 2. Medium traveling silk wave flowing down the hair locks & downwind.
    float travelPhase = t * 3.1 - dot(pNorm, uWindDir) * 2.4 - pNorm.y * 2.8;
    float billow = sin(travelPhase) * 0.68 + sin(travelPhase * 1.73 + 1.1) * 0.32;

    // 3. Fine wispy high-frequency tip flutter for lively curls & loose strands.
    float flutterPhase = t * 6.4 - dot(pNorm, windPerp) * 4.1 - pNorm.y * 3.5;
    float flutter = sin(flutterPhase) * 0.6 + cos(flutterPhase * 1.41 + 0.7) * 0.4;

    // Base amplitude proportional to portrait face height so any resolution matches.
    float ampPx = uFaceH * 0.052 * uStrength;

    // Combine gentle downwind lift + traveling lock wave + delicate feathery flutter.
    vec2 windDisp =
      uWindDir * ((0.38 * gust + 0.62 * billow * gust) * ampPx) +
      windPerp * ((flutter * 0.34 * gust + sin(travelPhase * 0.85) * 0.16) * ampPx);

    // Bias displacement mildly along the local hair strand tangent so locks sweep
    // gracefully along their grain rather than shearing sideways into jelly.
    vec2 T = normalize(aTangent + vec2(0.0, 0.0001));
    float along = dot(windDisp, T);
    vec2 vAlong = T * along;
    vec2 vAcross = windDisp - vAlong;
    vec2 oriented = vAlong * 1.10 + vAcross * 0.82;

    // Tiny buoyant upward lift on strong gusts so hair feels weightless & airy.
    float liftY = -abs(billow) * gust * ampPx * 0.16 * max(0.2, abs(uWindDir.x));
    pos += (oriented + vec2(0.0, liftY)) * f;

    // Subtle silky specular shimmer riding the traveling wave crest.
    vSheen = 1.0 + clamp(billow * gust * 0.042 * f * min(1.3, uStrength), -0.04, 0.05);
  } else {
    vSheen = 1.0;
  }

  vec2 finalPos = pos;
  if (uUse3D > 0.5) {
    // Match the 3D head mesh skull depth curve so the independent hair layer follows
    // head rotation seamlessly in 3D without ever splitting or clipping at the mask edge!
    vec2 relEll = (pos - uProjCenter) / max(vec2(16.0), uRadii.xy);
    float r2 = dot(relEll, relEll);
    float zCurve = (1.0 - min(1.25, r2)) * 0.52 - 0.18;
    float restZ = zCurve * uRadii.z;
    if (uHasDepthTex > 0.5) {
      vec2 dUv = clamp(aBasePos / uViewport, vec2(0.0), vec2(1.0));
      float dVal = texture2D(uDepthTex, dUv).r;
      restZ += (dVal - 0.52) * uRadii.z * 0.36 * uDepthStrength;
    }
    vec3 worldRest = vec3(pos, restZ);
    vec3 world = uPivot + (uRot * (worldRest - uPivot));
    float dz = world.z - worldRest.z;
    float denom = max(0.45, 1.0 - dz * uInvCamDist);
    finalPos = uProjCenter + (world.xy - uProjCenter) / denom;
  }

  float ndcX = (finalPos.x / uViewport.x) * 2.0 - 1.0;
  float ndcY = 1.0 - (finalPos.y / uViewport.y) * 2.0;
  gl_Position = vec4(ndcX, ndcY, 0.0, 1.0);

  vUv = aBasePos / uViewport;
  vFlex = f;
}
`;

const FRAG_SRC = `
precision mediump float;

uniform sampler2D uHairTex;
uniform sampler2D uMaskTex;

varying vec2 vUv;
varying float vFlex;
varying float vSheen;

void main() {
  vec2 uv = clamp(vUv, vec2(0.0), vec2(1.0));
  vec4 col = texture2D(uHairTex, uv);
  float m = smoothstep(0.02, 0.72, texture2D(uMaskTex, uv).a);
  float alpha = col.a * m;
  if (alpha < 0.004) discard;
  gl_FragColor = vec4(col.rgb * vSheen * alpha, alpha);
}
`;

interface HairWindGlState {
  canvas: HTMLCanvasElement;
  gl: WebGLRenderingContext;
  program: WebGLProgram;
  vbo: WebGLBuffer;
  ibo: WebGLBuffer;
  triIndexCount: number;
  hairTex: WebGLTexture;
  maskTex: WebGLTexture;
  depthTex: WebGLTexture;
  hasVertexTexSupport: boolean;
  lastCacheKey: string;
  lastDepthCanvas: HTMLCanvasElement | null;
  lastDepthVersion: number;
  locBasePos: number;
  locFlex: number;
  locTangent: number;
  locViewport: WebGLUniformLocation | null;
  locTime: WebGLUniformLocation | null;
  locStrength: WebGLUniformLocation | null;
  locSpeed: WebGLUniformLocation | null;
  locWindDir: WebGLUniformLocation | null;
  locGustiness: WebGLUniformLocation | null;
  locFaceH: WebGLUniformLocation | null;
  locUse3D: WebGLUniformLocation | null;
  locPivot: WebGLUniformLocation | null;
  locProjCenter: WebGLUniformLocation | null;
  locRadii: WebGLUniformLocation | null;
  locRot: WebGLUniformLocation | null;
  locInvCamDist: WebGLUniformLocation | null;
  locHairTex: WebGLUniformLocation | null;
  locMaskTex: WebGLUniformLocation | null;
  locDepthTex: WebGLUniformLocation | null;
  locHasDepthTex: WebGLUniformLocation | null;
  locDepthStrength: WebGLUniformLocation | null;
}

const _windRotMat3 = new Float32Array(9);

function fillWindRotMat3(yaw: number, pitch: number, roll: number, out: Float32Array): void {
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

interface HairWindCache {
  key: string;
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
  hasPixels: boolean;
  /** Clean painted hair RGBA texture (with optional fringe color decontamination applied). */
  hairTexCanvas: HTMLCanvasElement;
  /** Refined feathered alpha mask of the painted hair region. */
  hairMaskCanvas: HTMLCanvasElement;
  /** Feathered clean under-layer (local wall near edges + dark inner-hair in core) to prevent upwind ghosting. */
  underFillCanvas: HTMLCanvasElement;
  verts: Float32Array;
}

let _glState: HairWindGlState | null = null;
let _glUnavailable = false;
let _windCache: HairWindCache | null = null;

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

function initWindGl(width: number, height: number): HairWindGlState | null {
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
    depth: false,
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
  gl.bufferData(
    gl.ARRAY_BUFFER,
    (GRID_COLS + 1) * (GRID_ROWS + 1) * FLOATS_PER_VERT * 4,
    gl.DYNAMIC_DRAW
  );

  const rowStride = GRID_COLS + 1;
  const indices = new Uint16Array(GRID_COLS * GRID_ROWS * 6);
  let ptr = 0;
  for (let r = 0; r < GRID_ROWS; r++) {
    for (let c = 0; c < GRID_COLS; c++) {
      const i00 = r * rowStride + c;
      const i10 = i00 + 1;
      const i01 = i00 + rowStride;
      const i11 = i01 + 1;
      indices[ptr++] = i00;
      indices[ptr++] = i01;
      indices[ptr++] = i10;
      indices[ptr++] = i10;
      indices[ptr++] = i01;
      indices[ptr++] = i11;
    }
  }
  const ibo = gl.createBuffer()!;
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ibo);
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, indices, gl.STATIC_DRAW);

  const makeTex = (): WebGLTexture => {
    const t = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    return t;
  };

  gl.useProgram(program);
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, 0);
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, 0);
  gl.viewport(0, 0, width, height);

  const maxVtf = Number(gl.getParameter(gl.MAX_VERTEX_TEXTURE_IMAGE_UNITS) || 0);
  const hasVertexTexSupport = maxVtf >= 1;

  _glState = {
    canvas,
    gl,
    program,
    vbo,
    ibo,
    triIndexCount: indices.length,
    hairTex: makeTex(),
    maskTex: makeTex(),
    depthTex: makeTex(),
    hasVertexTexSupport,
    lastCacheKey: '',
    lastDepthCanvas: null,
    lastDepthVersion: -1,
    locBasePos: gl.getAttribLocation(program, 'aBasePos'),
    locFlex: gl.getAttribLocation(program, 'aFlex'),
    locTangent: gl.getAttribLocation(program, 'aTangent'),
    locViewport: gl.getUniformLocation(program, 'uViewport'),
    locTime: gl.getUniformLocation(program, 'uTime'),
    locStrength: gl.getUniformLocation(program, 'uStrength'),
    locSpeed: gl.getUniformLocation(program, 'uSpeed'),
    locWindDir: gl.getUniformLocation(program, 'uWindDir'),
    locGustiness: gl.getUniformLocation(program, 'uGustiness'),
    locFaceH: gl.getUniformLocation(program, 'uFaceH'),
    locUse3D: gl.getUniformLocation(program, 'uUse3D'),
    locPivot: gl.getUniformLocation(program, 'uPivot'),
    locProjCenter: gl.getUniformLocation(program, 'uProjCenter'),
    locRadii: gl.getUniformLocation(program, 'uRadii'),
    locRot: gl.getUniformLocation(program, 'uRot'),
    locInvCamDist: gl.getUniformLocation(program, 'uInvCamDist'),
    locHairTex: gl.getUniformLocation(program, 'uHairTex'),
    locMaskTex: gl.getUniformLocation(program, 'uMaskTex'),
    locDepthTex: gl.getUniformLocation(program, 'uDepthTex'),
    locHasDepthTex: gl.getUniformLocation(program, 'uHasDepthTex'),
    locDepthStrength: gl.getUniformLocation(program, 'uDepthStrength'),
  };
  return _glState;
}

function ensureCanvas(c: HTMLCanvasElement | null, w: number, h: number): HTMLCanvasElement {
  const out = c ?? document.createElement('canvas');
  if (out.width !== w || out.height !== h) {
    out.width = w;
    out.height = h;
  }
  return out;
}

const _windSourceCanvasIds = new WeakMap<HTMLCanvasElement, number>();
let _nextWindSourceCanvasId = 1;

function getWindSourceCanvasId(canvas: HTMLCanvasElement): number {
  let id = _windSourceCanvasIds.get(canvas);
  if (id === undefined) {
    id = _nextWindSourceCanvasId++;
    _windSourceCanvasIds.set(canvas, id);
  }
  return id;
}

/**
 * Rebuild cached hair wind mesh, feathered mask, clean hair texture, and soft
 * under-fill patch ONLY when the painted mask, portrait size, source canvas, or chin mask changes.
 */
function ensureWindCache(params: HairWindRenderParams): HairWindCache | null {
  const {
    sourceCanvas,
    sourcePixels,
    width,
    height,
    hairMask,
    chinProtectMask,
    eyeMidX,
    eyeMidY,
    chinY,
    faceH,
    decontamFringeCanvas,
  } = params;

  const srcId = getWindSourceCanvasId(sourceCanvas);
  const protTag = chinProtectMask ? `${chinProtectMask.width}x${chinProtectMask.height}:${chinProtectMask.alpha[0]}` : '0';
  const key = `S${srcId}:${sourceCanvas.width}x${sourceCanvas.height}:${width}x${height}:HM${hairMask.version}:CP${protTag}:DF${decontamFringeCanvas ? 1 : 0}`;
  if (_windCache && _windCache.key === key) {
    return _windCache.hasPixels ? _windCache : null;
  }

  const hairTexCanvas = ensureCanvas(_windCache?.hairTexCanvas ?? null, width, height);
  const hairMaskCanvas = ensureCanvas(_windCache?.hairMaskCanvas ?? null, width, height);
  const underFillCanvas = ensureCanvas(_windCache?.underFillCanvas ?? null, width, height);
  const tCtx = hairTexCanvas.getContext('2d');
  const mCtx = hairMaskCanvas.getContext('2d');
  const uCtx = underFillCanvas.getContext('2d');
  if (!tCtx || !mCtx || !uCtx) return null;

  // 1. Copy portrait + optional decontaminated fringe RGB into hair texture canvas.
  tCtx.clearRect(0, 0, width, height);
  tCtx.drawImage(sourceCanvas, 0, 0, width, height);
  if (decontamFringeCanvas) {
    tCtx.drawImage(decontamFringeCanvas, 0, 0, width, height);
  }

  // 2. Build full-resolution feathered painted hair mask & find tight bounding box.
  const mw = hairMask.width;
  const mh = hairMask.height;
  const mAlpha = hairMask.alpha;
  let bMinX = mw;
  let bMinY = mh;
  let bMaxX = -1;
  let bMaxY = -1;

  for (let y = 0; y < mh; y++) {
    const r = y * mw;
    for (let x = 0; x < mw; x++) {
      if (mAlpha[r + x] > 10) {
        if (x < bMinX) bMinX = x;
        if (x > bMaxX) bMaxX = x;
        if (y < bMinY) bMinY = y;
        if (y > bMaxY) bMaxY = y;
      }
    }
  }

  if (bMaxX < bMinX || bMaxY < bMinY) {
    _windCache = {
      key,
      minX: 0,
      minY: 0,
      maxX: 0,
      maxY: 0,
      hasPixels: false,
      hairTexCanvas,
      hairMaskCanvas,
      underFillCanvas,
      verts: new Float32Array((GRID_COLS + 1) * (GRID_ROWS + 1) * FLOATS_PER_VERT),
    };
    return null;
  }

  // Rasterize mask directly onto canvas (then gently blur for soft silky edges).
  const tmpMask = ensureCanvas(null, mw, mh);
  const tmpCtx = tmpMask.getContext('2d');
  if (tmpCtx) {
    const img = tmpCtx.createImageData(mw, mh);
    const d = img.data;
    for (let i = 0; i < mw * mh; i++) {
      const a = mAlpha[i];
      const o = i * 4;
      d[o] = 255;
      d[o + 1] = 255;
      d[o + 2] = 255;
      d[o + 3] = a;
    }
    tmpCtx.putImageData(img, 0, 0);
  }
  mCtx.clearRect(0, 0, width, height);
  mCtx.save();
  try {
    mCtx.filter = 'blur(1.5px)';
  } catch {
    // Ignore unsupported filter
  }
  mCtx.drawImage(tmpMask, 0, 0, width, height);
  mCtx.restore();

  const sx = width / mw;
  const sy = height / mh;
  const pad = Math.max(12, Math.round(faceH * 0.14));
  const minX = Math.max(0, Math.floor(bMinX * sx) - pad);
  const minY = Math.max(0, Math.floor(bMinY * sy) - pad);
  const maxX = Math.min(width, Math.ceil((bMaxX + 1) * sx) + pad);
  const maxY = Math.min(height, Math.ceil((bMaxY + 1) * sy) + pad);

  // 3. Build soft under-fill patch (local exterior background color along the outer
  //    painted fringe + slightly darkened interior hair tone inside the hair core)
  //    so strong wind never leaves an obvious double-hair ghost on the upwind edge.
  uCtx.clearRect(0, 0, width, height);
  if (sourcePixels) {
    // Estimate robust exterior bg color right outside the painted bbox & interior hair color.
    let bgR = 0, bgG = 0, bgB = 0, bgC = 0;
    let hrR = 0, hrG = 0, hrB = 0, hrC = 0;
    const hScaleX = mw / width;
    const hScaleY = mh / height;
    const step = Math.max(2, Math.round(Math.max(maxX - minX, maxY - minY) / 48));

    for (let y = minY; y < maxY; y += step) {
      const ro = y * width;
      for (let x = minX; x < maxX; x += step) {
        const a01 = sampleHairRegionMask01(mAlpha, mw, mh, x, y, hScaleX, hScaleY);
        const sp = (ro + x) * 4;
        if (sourcePixels[sp + 3] < 180) continue;
        if (a01 < 0.05) {
          bgR += sourcePixels[sp];
          bgG += sourcePixels[sp + 1];
          bgB += sourcePixels[sp + 2];
          bgC++;
        } else if (a01 > 0.85) {
          hrR += sourcePixels[sp];
          hrG += sourcePixels[sp + 1];
          hrB += sourcePixels[sp + 2];
          hrC++;
        }
      }
    }

    const fR = hrC > 0 ? Math.round(hrR / hrC * 0.78) : 38;
    const fG = hrC > 0 ? Math.round(hrG / hrC * 0.78) : 32;
    const fB = hrC > 0 ? Math.round(hrB / hrC * 0.78) : 30;
    const bR = bgC > 0 ? Math.round(bgR / bgC) : fR;
    const bG = bgC > 0 ? Math.round(bgG / bgC) : fG;
    const bB = bgC > 0 ? Math.round(bgB / bgC) : fB;

    const uImg = uCtx.createImageData(width, height);
    const ud = uImg.data;
    const faceRx = Math.max(18, faceH * 0.56);
    const faceRy = Math.max(22, faceH * 0.68);
    const faceCy = eyeMidY + faceH * 0.34;
    const topPinY = eyeMidY - faceH * 0.88;

    for (let y = minY; y < maxY; y++) {
      const ro = y * width;
      for (let x = minX; x < maxX; x++) {
        const a01 = sampleHairRegionMask01(mAlpha, mw, mh, x, y, hScaleX, hScaleY);
        if (a01 <= 0.14) continue;
        // Fade under-fill out near scalp/root & face core so roots stay untouched.
        const distFace = Math.hypot((x - eyeMidX) / faceRx, (y - faceCy) / faceRy);
        const rootFade = Math.max(
          smoothstep(1.02, 1.48, distFace),
          smoothstep(topPinY, chinY, y) * 0.55
        );
        const flexGate = smoothstep(0.28, 0.78, a01) * smoothstep(0.18, 0.65, rootFade);
        if (flexGate <= 0.02) continue;
        const innerBlend = smoothstep(0.32, 0.88, a01) * 0.72;
        const p = (ro + x) * 4;
        ud[p] = Math.round(bR * (1 - innerBlend) + fR * innerBlend);
        ud[p + 1] = Math.round(bG * (1 - innerBlend) + fG * innerBlend);
        ud[p + 2] = Math.round(bB * (1 - innerBlend) + fB * innerBlend);
        ud[p + 3] = Math.round(255 * Math.min(0.82, flexGate * 0.82));
      }
    }
    uCtx.putImageData(uImg, 0, 0);
  }

  // 4. Build 28×28 weighted vertex mesh covering the hair bounding box.
  const verts = _windCache?.verts ?? new Float32Array((GRID_COLS + 1) * (GRID_ROWS + 1) * FLOATS_PER_VERT);
  const hScaleX = mw / width;
  const hScaleY = mh / height;
  const hasProtect = Boolean(chinProtectMask && chinProtectMask.width > 0 && chinProtectMask.height > 0);
  const pScaleX = hasProtect ? chinProtectMask!.width / width : 0;
  const pScaleY = hasProtect ? chinProtectMask!.height / height : 0;

  const scalpAnchorY = eyeMidY - faceH * 0.55;
  const faceRx = Math.max(18, faceH * 0.56);
  const faceRy = Math.max(22, faceH * 0.68);
  const faceCy = eyeMidY + faceH * 0.34;

  let vp = 0;
  for (let r = 0; r <= GRID_ROWS; r++) {
    const py = minY + ((maxY - minY) * r) / GRID_ROWS;
    for (let c = 0; c <= GRID_COLS; c++) {
      const px = minX + ((maxX - minX) * c) / GRID_COLS;
      const mask01 = sampleHairRegionMask01(mAlpha, mw, mh, px, py, hScaleX, hScaleY);

      let flex = 0;
      let tx = 0;
      let ty = 1;
      if (mask01 > 0.01) {
        // Vertical root-to-tip flexibility: roots near crown/scalp stay anchored,
        // lower hanging hair & bangs tips swing freely.
        const vertFree = smoothstep(scalpAnchorY, Math.max(scalpAnchorY + 24, chinY + faceH * 0.38), py);
        // Radial clearance from skull center lets outer crown wisps flutter delicately too.
        const radFace = Math.hypot((px - eyeMidX) / faceRx, (py - faceCy) / faceRy);
        const outerFree = smoothstep(0.95, 1.65, radFace);

        // Ease-in curve gives stiff roots and lively supple tips.
        const geoFlex = Math.max(vertFree * 0.92 + outerFree * 0.35, outerFree * 0.72);
        const clampedGeo = Math.min(1, geoFlex);
        flex = mask01 * (clampedGeo * clampedGeo * (1.6 - 0.6 * clampedGeo));

        // Respect painted chin protection mask strictly (zero distortion on chin/collar!).
        if (hasProtect) {
          const prot = sampleChinProtectMask01(
            chinProtectMask!.alpha,
            chinProtectMask!.width,
            chinProtectMask!.height,
            px,
            py,
            pScaleX,
            pScaleY
          );
          flex *= 1 - prot;
        }

        // Approximate outward-downward strand drape tangent directly from skull center.
        const dx = (px - eyeMidX) * 0.35;
        const dy = Math.max(faceH * 0.25, py - scalpAnchorY);
        const len = Math.max(1e-4, Math.hypot(dx, dy));
        tx = dx / len;
        ty = dy / len;
      }

      verts[vp++] = px;
      verts[vp++] = py;
      verts[vp++] = flex;
      verts[vp++] = tx;
      verts[vp++] = ty;
    }
  }

  _windCache = {
    key,
    minX,
    minY,
    maxX,
    maxY,
    hasPixels: true,
    hairTexCanvas,
    hairMaskCanvas,
    underFillCanvas,
    verts,
  };
  return _windCache;
}

/**
 * Render the wind-blown painted hair region seamlessly onto `outCtx`.
 * Zero-cost early return when no hair mask exists or wind is disabled/zero.
 */
export function renderHairWindLayer(params: HairWindRenderParams): void {
  const {
    outCtx,
    width,
    height,
    timeSec,
    windConfig,
    faceH,
    isMiniature = false,
    effScale = 1,
    head3D = null,
    underFillOnly = false,
    skipUnderFill = false,
    depthMapCanvas = null,
    depthMapVersion = 0,
    depthMapStrength = 1,
  } = params;

  if (!windConfig.enabled || windConfig.strength <= 0.004) return;

  const cache = ensureWindCache(params);
  if (!cache || !cache.hasPixels) return;

  if (underFillOnly) {
    const underAlpha = Math.min(0.85, windConfig.strength * 0.68);
    if (underAlpha > 0.02) {
      outCtx.save();
      outCtx.globalAlpha = underAlpha;
      outCtx.drawImage(cache.underFillCanvas, 0, 0, width, height);
      outCtx.restore();
    }
    return;
  }

  const state = initWindGl(width, height);
  if (!state) return;

  const { gl } = state;
  gl.useProgram(state.program);

  if (state.lastCacheKey !== cache.key) {
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, state.hairTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, cache.hairTexCanvas);

    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, state.maskTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, cache.hairMaskCanvas);

    gl.bindBuffer(gl.ARRAY_BUFFER, state.vbo);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, cache.verts);
    state.lastCacheKey = cache.key;
  } else {
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, state.hairTex);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, state.maskTex);
    gl.bindBuffer(gl.ARRAY_BUFFER, state.vbo);
  }

  const rad = (windConfig.directionDeg * Math.PI) / 180;
  const dirX = Math.cos(rad);
  const dirY = Math.sin(rad);

  gl.uniform1i(state.locHairTex, 0);
  gl.uniform1i(state.locMaskTex, 1);
  gl.uniform2f(state.locViewport, width, height);
  gl.uniform1f(state.locTime, Number.isFinite(timeSec) ? timeSec : 0);
  gl.uniform1f(state.locStrength, windConfig.strength);
  gl.uniform1f(state.locSpeed, windConfig.speed);
  gl.uniform2f(state.locWindDir, dirX, dirY);
  gl.uniform1f(state.locGustiness, windConfig.gustiness);
  gl.uniform1f(state.locFaceH, Math.max(36, faceH));
  if (head3D) {
    fillWindRotMat3(head3D.yaw, head3D.pitch, head3D.roll, _windRotMat3);
    gl.uniform1f(state.locUse3D, 1.0);
    gl.uniform3f(state.locPivot, head3D.pivotX, head3D.pivotY, head3D.pivotZ);
    gl.uniform2f(state.locProjCenter, head3D.projCx, head3D.projCy);
    gl.uniform3f(state.locRadii, head3D.rx, head3D.ry, head3D.rz);
    gl.uniformMatrix3fv(state.locRot, false, _windRotMat3);
    gl.uniform1f(state.locInvCamDist, head3D.invCamDist);

    const effDepthStrength = Math.max(0, Math.min(1.8, depthMapStrength));
    if (state.hasVertexTexSupport && depthMapCanvas && effDepthStrength > 0.004) {
      gl.activeTexture(gl.TEXTURE2);
      gl.bindTexture(gl.TEXTURE_2D, state.depthTex);
      if (
        state.lastDepthCanvas !== depthMapCanvas ||
        state.lastDepthVersion !== depthMapVersion
      ) {
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, depthMapCanvas);
        state.lastDepthCanvas = depthMapCanvas;
        state.lastDepthVersion = depthMapVersion;
      }
      gl.uniform1i(state.locDepthTex, 2);
      gl.uniform1f(state.locHasDepthTex, 1.0);
      gl.uniform1f(state.locDepthStrength, effDepthStrength);
    } else {
      gl.uniform1f(state.locHasDepthTex, 0.0);
      gl.uniform1f(state.locDepthStrength, 0.0);
    }
  } else {
    gl.uniform1f(state.locUse3D, 0.0);
    gl.uniform1f(state.locHasDepthTex, 0.0);
    gl.uniform1f(state.locDepthStrength, 0.0);
  }

  const strideBytes = FLOATS_PER_VERT * 4;
  if (state.locBasePos >= 0) {
    gl.enableVertexAttribArray(state.locBasePos);
    gl.vertexAttribPointer(state.locBasePos, 2, gl.FLOAT, false, strideBytes, 0);
  }
  if (state.locFlex >= 0) {
    gl.enableVertexAttribArray(state.locFlex);
    gl.vertexAttribPointer(state.locFlex, 1, gl.FLOAT, false, strideBytes, 2 * 4);
  }
  if (state.locTangent >= 0) {
    gl.enableVertexAttribArray(state.locTangent);
    gl.vertexAttribPointer(state.locTangent, 2, gl.FLOAT, false, strideBytes, 3 * 4);
  }

  gl.clearColor(0, 0, 0, 0);
  gl.clear(gl.COLOR_BUFFER_BIT);
  gl.disable(gl.DEPTH_TEST);
  gl.disable(gl.CULL_FACE);
  gl.enable(gl.BLEND);
  gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, state.ibo);
  gl.drawElements(gl.TRIANGLES, state.triIndexCount, gl.UNSIGNED_SHORT, 0);

  outCtx.save();
  if (isMiniature) {
    outCtx.beginPath();
    outCtx.roundRect(0, 0, width, height, Math.max(16, Math.round(36 * effScale)));
    outCtx.clip();
  }
  // Lay down soft inner-hair / wall under-fill proportionally to wind strength
  // so upwind hair border never shows a hard double-edge ghost.
  if (!skipUnderFill) {
    const underAlpha = Math.min(0.85, windConfig.strength * 0.68);
    if (underAlpha > 0.02) {
      outCtx.save();
      outCtx.globalAlpha = underAlpha;
      outCtx.drawImage(cache.underFillCanvas, 0, 0, width, height);
      outCtx.restore();
    }
  }
  outCtx.drawImage(state.canvas, 0, 0, width, height);
  outCtx.restore();
}
