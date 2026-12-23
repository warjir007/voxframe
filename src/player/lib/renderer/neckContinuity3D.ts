// True 3D Linear-Blend-Skinned (LBS) neck continuity layer & dynamic jaw-neck AO.
//
// Seamlessly integrated motion between the rotating 3D head mesh
// (`headFaceMesh3D` / `headSphere3D`) and the stationary portrait torso/collar:
//   - Upper neck (`w = 1.0`) follows a per-axis share (NECK_FOLLOW_*) of the pose,
//     rotating about the same pivot (`uPivot`), projection center (`uProjCenter`),
//     and perspective distance (`uInvCamDist`) as the head mesh. The head mesh is
//     drawn on top and its under-chin band fades out, so the neck silhouette is
//     not dragged 1:1 with the chin yet no crack shows at the seam. The top band
//     under the chin still follows the head fully (chinLock), otherwise the chin
//     outline baked into the neck texture shows as a ghost.
//   - Lower neck transitions via a single C1 smoothstep down to the effective
//     weight collar (max(collarY, chin+0.55*faceH)); the texture alpha fade at
//     the real collarY pins the shirt/collar motionless with zero distortion.
//   - Respects the exact MediaPipe / hand-refined neck silhouette below `chinY`
//     (zero hair/collar/wall bleed) while keeping a seamless submental skin cap
//     extended upward behind the chin so nodding up never exposes a bare gap.
//   - Per-row anatomical width sampling makes `nx` (-1..+1) hug the real curved
//     neck contour at every height rather than a fixed rectangle.
//   - Zero impact on lip-sync performance (single tiny 32×36 WebGL mesh; zero
//     per-frame allocation; exits immediately at rest pose).

import type { ChinProtectMaskRaster } from './chinProtectMask';
import { sampleChinProtectMask01 } from './chinProtectMask';
import type { DepthMapRaster } from './depthMap';
import { sampleDepthMap01 } from './depthMap';
import { smoothstep } from './math';
import type { HeadLayerCache, HeadSphereGeometry, NeckRegionMeta } from './headSphere3D';

export interface NeckContinuityParams {
  outCtx: CanvasRenderingContext2D;
  sourceCanvas: HTMLCanvasElement;
  layerCache: HeadLayerCache;
  sphere: HeadSphereGeometry;
  width: number;
  height: number;
  yaw: number;
  pitch: number;
  roll: number;
  isMiniature: boolean;
  effScale: number;
  chinProtectMask?: ChinProtectMaskRaster | null;
  depthMap?: DepthMapRaster | null;
  depthStrength?: number;
  /** Debug: render neck weight heatmap + mesh contour bands instead of skin. */
  debugWeights?: boolean;
}

/** Share of the head rotation the top of the neck follows (0 = still, 1 = rigid with head). */
const NECK_FOLLOW_YAW = 0.25;
const NECK_FOLLOW_PITCH = 0.4;
const NECK_FOLLOW_ROLL = 0.7;

const GRID_COLS = 32;
const GRID_ROWS = 36;
const FLOATS_PER_VERT = 5; // baseX, baseY, restZ, weight, nx (-1..1 along real row contour)

const VERT_SRC = `
attribute vec3 aRest;
attribute float aWeight;
attribute float aNx;

uniform vec2 uViewport;
uniform vec3 uPivot;
uniform vec2 uProjCenter;
uniform mat3 uRot;
uniform float uInvCamDist;
uniform float uYaw;
uniform float uPitch;
uniform float uRoll;

varying vec2 vUv;
varying float vWeight;
varying float vNx;
varying float vShade;

void main() {
  float w = aWeight;
  float nx = aNx;

  // Lower outer silhouette tapers gently ONLY in the lower half (w < 0.72) so the neck
  // rotates cleanly in place without detaching from shoulders or smearing the background.
  float lowerZone = 1.0 - smoothstep(0.42, 0.88, w);
  // Lock the outer columns completely so shoulders beside the neck never move.
  // Only the hidden top band (w near 1) stays free.
  float lowerEdgePin = smoothstep(0.55, 0.92, abs(nx)) * (1.0 - smoothstep(0.82, 0.98, w));
  float effW = clamp(w * (1.0 - lowerEdgePin), 0.0, 1.0);

  // Weighted-angle rotation (neck-head-fix doc §3/§4): scale the ANGLES by the
  // skinning weight instead of linearly interpolating rest/head positions.
  // Position lerp (classic LBS) cuts the chord of the rotation arc, thinning
  // and folding the mid-neck; rotating by w*angle keeps every neck cross
  // section on its arc so neck width is preserved.
  // effW=0 is the rest pose (collar locked).
  // Per-axis follow ratios: the neck only takes a share of the head pose, so
  // the mid/upper neck silhouette is not dragged along with the chin. The head
  // mesh is drawn on top, so the two layers need not match 1:1 at the seam.
  // The top band (under the chin) still follows the head fully, otherwise the
  // chin outline baked into the neck texture shows as a ghost.
  float chinLock = smoothstep(0.78, 1.0, effW);
  float wy = uYaw * effW * mix(${NECK_FOLLOW_YAW.toFixed(2)}, 1.0, chinLock);
  float wp = uPitch * effW * mix(${NECK_FOLLOW_PITCH.toFixed(2)}, 1.0, chinLock);
  float wr = uRoll * effW * mix(${NECK_FOLLOW_ROLL.toFixed(2)}, 1.0, chinLock);
  float cy = cos(wy); float sy = sin(wy);
  float cp = cos(wp); float sp = sin(wp);
  float cr = cos(wr); float sr = sin(wr);
  // Same R = Rz(roll) * Rx(pitch) * Ry(yaw) convention as fillRotMat3 (column-major).
  mat3 rotW = mat3(
    cr * cy - sr * sp * sy, sr * cy + cr * sp * sy, -cp * sy,
    -sr * cp,               cr * cp,                sp,
    cr * sy + sr * sp * cy, sr * sy - cr * sp * cy, cp * cy
  );
  vec3 worldRest = aRest;
  vec3 rel = worldRest - uPivot;
  vec3 world = uPivot + (rotW * rel);
  float dz = world.z - worldRest.z;
  float denom = max(0.45, 1.0 - dz * uInvCamDist);
  vec2 pos = uProjCenter + (world.xy - uProjCenter) / denom;

  float ndcX = (pos.x / uViewport.x) * 2.0 - 1.0;
  float ndcY = 1.0 - (pos.y / uViewport.y) * 2.0;
  gl_Position = vec4(ndcX, ndcY, 0.0, 1.0);

  vUv = aRest.xy / uViewport;
  vWeight = effW;
  vNx = nx;

  // Subtle cylindrical sternocleidomastoid depth shading matching the rotating head,
  // fading cleanly to 1.0 at rest pose and at the pinned collar line.
  float turnMag = smoothstep(0.0, 0.28, abs(uYaw) + abs(uPitch));
  float yawShade = -sin(uYaw) * nx * 0.065 * effW;
  // Nod-down darkens the throat; nod-up stretches/exposes it, so brighten up to +3%.
  float pitchShade = (-max(0.0, -uPitch) * 0.08 + clamp(uPitch / 0.28, 0.0, 1.0) * 0.03) * effW;
  float sideFeather = 1.0 - smoothstep(0.75, 1.0, abs(nx)) * 0.6;
  vShade = clamp(1.0 + (yawShade + pitchShade) * turnMag * sideFeather, 0.84, 1.06);
}
`;

const FRAG_SRC = `
precision mediump float;

uniform sampler2D uNeckTex;
uniform float uPoseAlpha;
uniform float uDebugWeights;

varying vec2 vUv;
varying float vWeight;
varying float vNx;
varying float vShade;

void main() {
  vec2 uv = clamp(vUv, vec2(0.0), vec2(1.0));
  vec4 col = texture2D(uNeckTex, uv);
  float alpha = col.a * uPoseAlpha;
  if (alpha < 0.004) discard;
  if (uDebugWeights > 0.5) {
    // Weight heatmap (blue root 0 -> green mid -> red top 1) with mesh
    // contour bands: horizontal every 0.1 weight, vertical every 0.125 nx.
    float wgt = clamp(vWeight, 0.0, 1.0);
    vec3 heat = wgt < 0.5
      ? mix(vec3(0.1, 0.2, 0.9), vec3(0.1, 0.85, 0.3), wgt * 2.0)
      : mix(vec3(0.1, 0.85, 0.3), vec3(0.95, 0.15, 0.1), (wgt - 0.5) * 2.0);
    float bandH = smoothstep(0.46, 0.5, abs(fract(wgt * 10.0) - 0.5));
    float bandV = smoothstep(0.46, 0.5, abs(fract((vNx * 0.5 + 0.5) * 16.0) - 0.5));
    heat = mix(heat, vec3(1.0), max(bandH, bandV) * 0.55);
    gl_FragColor = vec4(heat * alpha, alpha);
    return;
  }
  gl_FragColor = vec4(col.rgb * vShade * alpha, alpha);
}
`;

interface NeckGlState {
  canvas: HTMLCanvasElement;
  gl: WebGLRenderingContext;
  program: WebGLProgram;
  vbo: WebGLBuffer;
  ibo: WebGLBuffer;
  triIndexCount: number;
  neckTex: WebGLTexture;
  lastTexKey: string;
  locRest: number;
  locWeight: number;
  locNx: number;
  locViewport: WebGLUniformLocation | null;
  locPivot: WebGLUniformLocation | null;
  locProjCenter: WebGLUniformLocation | null;
  locRot: WebGLUniformLocation | null;
  locInvCamDist: WebGLUniformLocation | null;
  locYaw: WebGLUniformLocation | null;
  locPitch: WebGLUniformLocation | null;
  locRoll: WebGLUniformLocation | null;
  locDebugWeights: WebGLUniformLocation | null;
  locNeckTex: WebGLUniformLocation | null;
  locPoseAlpha: WebGLUniformLocation | null;
}

let _glState: NeckGlState | null = null;
let _glUnavailable = false;

// Offscreen cached composite of stationary neck + extended submental skin bridge.
let _neckTexCanvas: HTMLCanvasElement | null = null;
let _neckTexCtx: CanvasRenderingContext2D | null = null;
let _neckMaskAlphaCanvas: HTMLCanvasElement | null = null;
let _neckMaskAlphaCtx: CanvasRenderingContext2D | null = null;
let _rowCenterX: Float32Array | null = null;
let _rowHalfW: Float32Array | null = null;
let _shadowCanvas: HTMLCanvasElement | null = null;
let _shadowCtx: CanvasRenderingContext2D | null = null;
let _cachedCompositeKey = '';
let _cachedPlugTopY = 0;
let _cachedCollarY = 0;

const _vertScratch = new Float32Array((GRID_COLS + 1) * (GRID_ROWS + 1) * FLOATS_PER_VERT);
const _rotMat3 = new Float32Array(9);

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

function initNeckGl(width: number, height: number): NeckGlState | null {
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
  gl.bufferData(gl.ARRAY_BUFFER, _vertScratch.byteLength, gl.DYNAMIC_DRAW);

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

  const neckTex = gl.createTexture()!;
  gl.bindTexture(gl.TEXTURE_2D, neckTex);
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
    triIndexCount: indices.length,
    neckTex,
    lastTexKey: '',
    locRest: gl.getAttribLocation(program, 'aRest'),
    locWeight: gl.getAttribLocation(program, 'aWeight'),
    locNx: gl.getAttribLocation(program, 'aNx'),
    locViewport: gl.getUniformLocation(program, 'uViewport'),
    locPivot: gl.getUniformLocation(program, 'uPivot'),
    locProjCenter: gl.getUniformLocation(program, 'uProjCenter'),
    locRot: gl.getUniformLocation(program, 'uRot'),
    locInvCamDist: gl.getUniformLocation(program, 'uInvCamDist'),
    locYaw: gl.getUniformLocation(program, 'uYaw'),
    locPitch: gl.getUniformLocation(program, 'uPitch'),
    locRoll: gl.getUniformLocation(program, 'uRoll'),
    locDebugWeights: gl.getUniformLocation(program, 'uDebugWeights'),
    locNeckTex: gl.getUniformLocation(program, 'uNeckTex'),
    locPoseAlpha: gl.getUniformLocation(program, 'uPoseAlpha'),
  };
  return _glState;
}

/** Exact same R = Rz(roll) * Rx(pitch) * Ry(yaw) used by headFaceMesh3D & headSphere3D. */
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

/**
 * Compute exact screen-space displacement of the neck-top jawline anchor under
 * the same 3D rigid head rotation & rest-pose-relative perspective projection.
 */
function computeProjectedJawPoint(
  sphere: HeadSphereGeometry,
  neck: NeckRegionMeta,
  yaw: number,
  pitch: number,
  roll: number,
  width: number,
  height: number
): { x: number; y: number; dx: number; dy: number } {
  fillRotMat3(yaw, pitch, roll, _rotMat3);
  const jawZ = Math.max(sphere.pivotZ + sphere.rz * 0.28, Math.min(sphere.rz * 0.16, sphere.pivotZ + sphere.rz * 0.42));
  const relX = neck.centerX - sphere.pivotX;
  const relY = neck.chinY - sphere.pivotY;
  const relZ = jawZ - sphere.pivotZ;

  const rotX = _rotMat3[0] * relX + _rotMat3[3] * relY + _rotMat3[6] * relZ;
  const rotY = _rotMat3[1] * relX + _rotMat3[4] * relY + _rotMat3[7] * relZ;
  const rotZ = _rotMat3[2] * relX + _rotMat3[5] * relY + _rotMat3[8] * relZ;

  const worldX = sphere.pivotX + rotX;
  const worldY = sphere.pivotY + rotY;
  const worldZ = sphere.pivotZ + rotZ;

  const invCamDist = 1.0 / (Math.max(width, height) * 3.0);
  const dz = worldZ - jawZ;
  const denom = Math.max(0.45, 1.0 - dz * invCamDist);
  const projX = sphere.cx + (worldX - sphere.cx) / denom;
  const projY = sphere.cy + (worldY - sphere.cy) / denom;

  return {
    x: projX,
    y: projY,
    dx: projX - neck.centerX,
    dy: projY - neck.chinY,
  };
}

/**
 * Rebuild the cached composite neck texture + true anatomical contour mask +
 * per-row neck width table. Only runs when `maskVersion`, `neck.maskVersion`,
 * or canvas size changes — zero per-frame allocation!
 */
function ensureNeckCompositeCache(
  sourceCanvas: HTMLCanvasElement,
  layerCache: HeadLayerCache,
  neck: NeckRegionMeta,
  width: number,
  height: number
): boolean {
  const key = `${layerCache.maskVersion}:NM${neck.maskVersion ?? 0}:${width}x${height}:${Math.round(neck.edgeL)}:${Math.round(neck.edgeR)}:${Math.round(neck.collarY)}`;
  if (key === _cachedCompositeKey && _neckTexCanvas && _neckMaskAlphaCanvas && _rowCenterX && _rowHalfW) {
    return true;
  }

  if (!_neckTexCanvas) {
    _neckTexCanvas = document.createElement('canvas');
    _neckTexCtx = _neckTexCanvas.getContext('2d');
  }
  if (!_neckMaskAlphaCanvas) {
    _neckMaskAlphaCanvas = document.createElement('canvas');
    _neckMaskAlphaCtx = _neckMaskAlphaCanvas.getContext('2d', { willReadFrequently: true });
  }
  if (_neckTexCanvas.width !== width || _neckTexCanvas.height !== height) {
    _neckTexCanvas.width = width;
    _neckTexCanvas.height = height;
    _neckTexCtx = _neckTexCanvas.getContext('2d');
  }
  if (_neckMaskAlphaCanvas.width !== width || _neckMaskAlphaCanvas.height !== height) {
    _neckMaskAlphaCanvas.width = width;
    _neckMaskAlphaCanvas.height = height;
    _neckMaskAlphaCtx = _neckMaskAlphaCanvas.getContext('2d', { willReadFrequently: true });
  }
  if (!_neckTexCtx || !_neckMaskAlphaCtx) return false;

  const tCtx = _neckTexCtx;
  const mCtx = _neckMaskAlphaCtx;

  // Extend the concealed submental skin bridge generously UP behind the chin so
  // nodding up 30° or turning sideways 35° NEVER exposes a horizontal crack or wall slit!
  const plugTopY = Math.max(0, Math.round(neck.chinY - neck.faceH * 0.36));
  const softX = Math.max(5, Math.min(18, Math.round(neck.featherX * 0.9)));
  const x0 = Math.max(0, Math.floor(neck.edgeL - softX));
  const x1 = Math.min(width, Math.ceil(neck.edgeR + softX));
  const y0 = plugTopY;
  const y1 = Math.min(height, Math.ceil(neck.collarY));
  if (x1 <= x0 + 6 || y1 <= y0 + 8) return false;

  // 1. Compose clean stationary neck + extended submental mirror plug (from bgPatchCanvas).
  //    Using sourceCanvas below chinY keeps real skin grain/creases razor-sharp, while
  //    bgPatchCanvas seamlessly bridges above chinY without ever grabbing teeth/lips/hair.
  tCtx.clearRect(0, 0, width, height);
  tCtx.save();
  tCtx.drawImage(sourceCanvas, 0, 0, width, height);
  tCtx.globalCompositeOperation = 'destination-out';
  tCtx.drawImage(layerCache.eraseCanvas, 0, 0, width, height);
  tCtx.globalCompositeOperation = 'source-over';
  tCtx.drawImage(layerCache.bgPatchCanvas, 0, 0, width, height);
  tCtx.restore();

  // Note: `sourceCanvas` (minus `eraseCanvas`) + `bgPatchCanvas` already form a smooth
  // C1-feathered transition across the chin line with zero hard horizontal seam edge!

  // 2. Build true feathered neck silhouette mask:
  //    - Below chinY: strictly obeys MediaPipe/refined `neck.maskCanvas` (or column fallback)
  //      so hair, earrings, collar, shirt, and background stay 100% locked!
  //    - Above chinY: unions a smooth tapered submental skin dome so even a tightly trimmed
  //      neck mask NEVER leaves a crack or opening beneath the jaw on head turns or nods!
  mCtx.clearRect(0, 0, width, height);
  const wSpan = Math.max(1, x1 - x0);
  const collarFadeH = Math.max(10, Math.round((y1 - y0) * 0.22));
  const bridgeSplitY = Math.min(y1 - 4, Math.max(y0 + 4, Math.round(neck.chinY + neck.faceH * 0.02)));

  if (neck.maskCanvas) {
    mCtx.save();
    mCtx.beginPath();
    mCtx.rect(x0, y0, wSpan, y1 - y0);
    mCtx.clip();
    mCtx.drawImage(neck.maskCanvas, 0, 0, width, height);
    mCtx.restore();

    // Soft submental cap above `bridgeSplitY` so jaw turns/tilts never uncover a gap.
    const capH = Math.max(8, bridgeSplitY - y0);
    const capHalfW = Math.max(12, neck.width * 0.48);
    const capCx = neck.centerX;
    mCtx.save();
    mCtx.globalCompositeOperation = 'source-over';
    const capGrad = mCtx.createLinearGradient(capCx - capHalfW, 0, capCx + capHalfW, 0);
    const capEdge = Math.min(0.28, softX / Math.max(1, capHalfW * 2));
    capGrad.addColorStop(0, 'rgba(255,255,255,0)');
    capGrad.addColorStop(capEdge, 'rgba(255,255,255,1)');
    capGrad.addColorStop(1 - capEdge, 'rgba(255,255,255,1)');
    capGrad.addColorStop(1, 'rgba(255,255,255,0)');
    mCtx.fillStyle = capGrad;
    mCtx.beginPath();
    mCtx.ellipse(capCx, bridgeSplitY, capHalfW, capH, 0, Math.PI, Math.PI * 2);
    mCtx.fill();
    mCtx.restore();
  } else {
    const hGrad = mCtx.createLinearGradient(x0, 0, x1, 0);
    const fStop = Math.min(0.4, softX / wSpan);
    hGrad.addColorStop(0, 'rgba(255,255,255,0)');
    hGrad.addColorStop(fStop, 'rgba(255,255,255,1)');
    hGrad.addColorStop(1 - fStop, 'rgba(255,255,255,1)');
    hGrad.addColorStop(1, 'rgba(255,255,255,0)');
    mCtx.save();
    mCtx.fillStyle = hGrad;
    mCtx.fillRect(x0, y0, wSpan, y1 - y0);
    mCtx.restore();
  }

  // Softly fade top of concealed submental plug & bottom collar edge (keeps collar 100% locked).
  mCtx.save();
  mCtx.globalCompositeOperation = 'destination-in';
  const vGrad = mCtx.createLinearGradient(0, y0, 0, y1);
  vGrad.addColorStop(0, 'rgba(255,255,255,0)');
  vGrad.addColorStop(Math.min(0.22, 12 / Math.max(12, y1 - y0)), 'rgba(255,255,255,1)');
  vGrad.addColorStop(Math.max(0.58, 1 - collarFadeH / Math.max(12, y1 - y0)), 'rgba(255,255,255,1)');
  vGrad.addColorStop(1, 'rgba(255,255,255,0)');
  mCtx.fillStyle = vGrad;
  mCtx.fillRect(x0, y0, wSpan, y1 - y0);
  mCtx.restore();

  // Intersect neck mask with actual opaque neck texture alpha so transparent cutouts stay crisp.
  mCtx.save();
  mCtx.globalCompositeOperation = 'destination-in';
  mCtx.drawImage(_neckTexCanvas, 0, 0, width, height);
  mCtx.restore();

  // Precompute per-row centerX & halfW from the real silhouette alpha for natural cylindrical LBS.
  const rCx = new Float32Array(GRID_ROWS + 1);
  const rHw = new Float32Array(GRID_ROWS + 1);
  const fallbackCx = neck.centerX;
  const fallbackHw = Math.max(12, (neck.edgeR - neck.edgeL) * 0.5);
  try {
    const mData = mCtx.getImageData(0, 0, width, height).data;
    for (let r = 0; r <= GRID_ROWS; r++) {
      const py = Math.max(0, Math.min(height - 1, Math.round(y0 + (y1 - y0) * (r / GRID_ROWS))));
      const rowOff = py * width;
      let minX = width;
      let maxX = -1;
      for (let x = x0; x < x1; x++) {
        if (mData[(rowOff + x) * 4 + 3] >= 48) {
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
        }
      }
      if (maxX > minX + 8) {
        rCx[r] = (minX + maxX) * 0.5;
        rHw[r] = Math.max(10, (maxX - minX) * 0.5);
      } else {
        rCx[r] = fallbackCx;
        rHw[r] = fallbackHw;
      }
    }
  } catch {
    rCx.fill(fallbackCx);
    rHw.fill(fallbackHw);
  }
  _rowCenterX = rCx;
  _rowHalfW = rHw;

  // Apply silhouette mask onto the composite neck texture.
  tCtx.save();
  tCtx.globalCompositeOperation = 'destination-in';
  tCtx.drawImage(_neckMaskAlphaCanvas, 0, 0, width, height);
  tCtx.restore();

  _cachedPlugTopY = y0;
  _cachedCollarY = y1;
  _cachedCompositeKey = key;
  return true;
}

/**
 * Populate the 32×36 Linear-Blend-Skinned neck vertex buffer.
 *   - `w = 1.0` strictly from concealed plug down to `chinY + 0.02 * faceH`
 *     the shader then scales each pose axis by NECK_FOLLOW_* (the chin band still follows fully).
 *   - Single C1 smoothstep transition down to `w = 0.0` at the effective
 *     weight collar max(collarY, chin+0.55*faceH); alpha fade at the real
 *     collarY keeps clothing distortion at zero.
 *   - `restZ` blends smoothly from mandible underside curvature into torso plane.
 */
function buildNeckMeshVerts(
  sphere: HeadSphereGeometry,
  neck: NeckRegionMeta,
  width: number,
  height: number,
  chinProtectMask?: ChinProtectMaskRaster | null,
  depthMap?: DepthMapRaster | null,
  depthStrength = 1
): void {
  const padX = Math.max(6, Math.round(neck.featherX * 0.9));
  const x0 = Math.max(0, neck.edgeL - padX);
  const x1 = Math.min(width, neck.edgeR + padX);
  const y0 = _cachedPlugTopY;
  const y1 = _cachedCollarY;

  const hasProtect = Boolean(chinProtectMask && chinProtectMask.width > 0 && chinProtectMask.height > 0);
  const pScaleX = hasProtect ? chinProtectMask!.width / width : 0;
  const pScaleY = hasProtect ? chinProtectMask!.height / height : 0;

  const effDepthStr = depthMap && depthStrength > 0.004 ? Math.max(0, Math.min(1.8, depthStrength)) : 0;
  const neckMidD =
    effDepthStr > 0 && depthMap
      ? sampleDepthMap01(depthMap, neck.centerX, (neck.chinY + y1) * 0.5, width, height)
      : 0.5;
  const depthZScale = sphere.rz * 0.28 * effDepthStr;

  const wTopY = neck.chinY + neck.faceH * 0.02;
  // Weight-transition collar floor: stretch the LBS weight ramp over at least
  // chin+0.55*faceH even when the detected collar is shallow, so the shear
  // gradient (max slope 1.5/span) stays gentle. The texture alpha fade still
  // pins at the real collarY (y1), so the collar itself never moves visibly.
  const wCollarY = Math.max(y1, neck.chinY + neck.faceH * 0.55);
  const jawFrontZ = Math.max(
    sphere.pivotZ + sphere.rz * 0.28,
    Math.min(sphere.rz * 0.16, sphere.pivotZ + sphere.rz * 0.44)
  );
  const torsoZ = sphere.pivotZ;

  let vp = 0;
  for (let r = 0; r <= GRID_ROWS; r++) {
    const tv = r / GRID_ROWS;
    const py = y0 + (y1 - y0) * tv;
    // 1.0 strictly across chin/submental seam -> single C1 smoothstep ramp ->
    // 0.0 at the effective weight collar. (No second smoothstep: composing
    // smoothstep(smoothstep) steepened the mid-neck gradient ~1.5x.)
    const baseW = 1 - smoothstep(wTopY, wCollarY, py);

    const rowCx = _rowCenterX ? _rowCenterX[r] : neck.centerX;
    const rowHw = _rowHalfW ? _rowHalfW[r] : Math.max(10, (neck.edgeR - neck.edgeL) * 0.5);

    for (let c = 0; c <= GRID_COLS; c++) {
      const tu = c / GRID_COLS;
      const px = x0 + (x1 - x0) * tu;
      const nx = Math.max(-1, Math.min(1, (px - rowCx) / rowHw));

      // Cylindrical cross-section depth matching mandible underside -> flat torso base.
      const cylDepth = Math.sqrt(Math.max(0.0, 1 - nx * nx * 0.85));
      let restZ = torsoZ + (jawFrontZ - torsoZ) * cylDepth * (0.28 + 0.72 * baseW);

      // Blend gently clamped real Depth Anything V2 cervical relief into restZ
      // so real chin-to-throat depth step guides perspective without mesh inversion.
      if (effDepthStr > 0 && depthMap) {
        const dHere = sampleDepthMap01(depthMap, px, py, width, height);
        const relD = Math.max(-0.26, Math.min(0.30, dHere - neckMidD));
        const edgeFade = 1 - smoothstep(0.75, 1.0, Math.abs(nx)) * 0.65;
        restZ += relD * depthZScale * (0.35 + 0.65 * baseW) * edgeFade;
      }

      let w = baseW;
      if (hasProtect && w > 0.001) {
        const protect = sampleChinProtectMask01(
          chinProtectMask!.alpha,
          chinProtectMask!.width,
          chinProtectMask!.height,
          px,
          py,
          pScaleX,
          pScaleY
        );
        w *= 1 - protect;
      }
      if (hasProtect) {
        // Fusion floor: above the chin the neck must track the head almost
        // rigidly or the seam shears open, so the protect mask may only shave
        // 15% there; the floor tapers out below the chin where pinning the
        // painted region is safe.
        const floorW = 0.85 * (1 - smoothstep(neck.chinY, neck.chinY + neck.faceH * 0.18, py));
        if (w < floorW) w = floorW;
      }

      _vertScratch[vp++] = px;
      _vertScratch[vp++] = py;
      _vertScratch[vp++] = restZ;
      _vertScratch[vp++] = w;
      _vertScratch[vp++] = nx;
    }
  }
}

/**
 * Render the 3D LBS-skinned neck continuity layer on top of the base portrait
 * (beneath the larynx micro-pulse, jaw AO shadow, and rotating 3D head mesh).
 */
export function renderNeckTransitionLayer(params: NeckContinuityParams): void {
  const {
    outCtx,
    sourceCanvas,
    layerCache,
    sphere,
    width,
    height,
    yaw,
    pitch,
    roll,
    isMiniature,
    effScale,
    chinProtectMask,
    depthMap,
    depthStrength = 1,
    debugWeights = false,
  } = params;

  const neck = layerCache.neckMeta;
  if (!neck || !neck.hasValidNeck || neck.width < 10) return;

  const poseMag = Math.hypot(yaw, pitch) + Math.abs(roll) * 0.7;
  if (poseMag < 0.0012 && !debugWeights) return;

  const state = initNeckGl(width, height);
  if (!state) return;

  if (!ensureNeckCompositeCache(sourceCanvas, layerCache, neck, width, height) || !_neckTexCanvas) {
    return;
  }

  fillRotMat3(yaw, pitch, roll, _rotMat3);
  buildNeckMeshVerts(sphere, neck, width, height, chinProtectMask, depthMap, depthStrength);

  const { gl } = state;
  gl.useProgram(state.program);

  gl.bindBuffer(gl.ARRAY_BUFFER, state.vbo);
  gl.bufferSubData(gl.ARRAY_BUFFER, 0, _vertScratch);

  if (state.lastTexKey !== _cachedCompositeKey) {
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, state.neckTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, _neckTexCanvas);
    state.lastTexKey = _cachedCompositeKey;
  } else {
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, state.neckTex);
  }
  gl.uniform1i(state.locNeckTex, 0);

  // Ramp in quickly & smoothly from the very first fraction of a degree so there is
  // never a lag frame or sudden seam pop between chin and neck.
  const poseAlpha = debugWeights ? 1 : smoothstep(0.0012, 0.02, poseMag);
  const invCamDist = 1.0 / (Math.max(width, height) * 3.0);

  gl.uniform2f(state.locViewport, width, height);
  gl.uniform3f(state.locPivot, sphere.pivotX, sphere.pivotY, sphere.pivotZ);
  gl.uniform2f(state.locProjCenter, sphere.cx, sphere.cy);
  gl.uniformMatrix3fv(state.locRot, false, _rotMat3);
  gl.uniform1f(state.locInvCamDist, invCamDist);
  gl.uniform1f(state.locYaw, yaw);
  gl.uniform1f(state.locPitch, pitch);
  gl.uniform1f(state.locRoll, roll);
  gl.uniform1f(state.locDebugWeights, debugWeights ? 1 : 0);
  gl.uniform1f(state.locPoseAlpha, poseAlpha);

  const strideBytes = FLOATS_PER_VERT * 4;
  if (state.locRest >= 0) {
    gl.enableVertexAttribArray(state.locRest);
    gl.vertexAttribPointer(state.locRest, 3, gl.FLOAT, false, strideBytes, 0);
  }
  if (state.locWeight >= 0) {
    gl.enableVertexAttribArray(state.locWeight);
    gl.vertexAttribPointer(state.locWeight, 1, gl.FLOAT, false, strideBytes, 3 * 4);
  }
  if (state.locNx >= 0) {
    gl.enableVertexAttribArray(state.locNx);
    gl.vertexAttribPointer(state.locNx, 1, gl.FLOAT, false, strideBytes, 4 * 4);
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
  outCtx.drawImage(state.canvas, 0, 0, width, height);
  outCtx.restore();
}

/**
 * Render a soft anatomically contoured mandible AO contact shadow onto the neck
 * right beneath the rotating 3D head mesh. Clipped to the smoothed neck silhouette
 * so it never spills onto bright walls or transparent cutout backgrounds.
 */
export function renderJawContactShadow(params: NeckContinuityParams): void {
  const {
    outCtx,
    sourceCanvas,
    layerCache,
    sphere,
    width,
    height,
    yaw,
    pitch,
    roll,
    isMiniature,
    effScale,
    depthMap,
    depthStrength = 1,
  } = params;

  const neck = layerCache.neckMeta;
  if (!neck || !neck.hasValidNeck || neck.width < 10) return;

  const poseMag = Math.hypot(yaw, pitch) + Math.abs(roll) * 0.7;
  if (poseMag < 0.008) return;

  if (!ensureNeckCompositeCache(sourceCanvas, layerCache, neck, width, height) || !_neckMaskAlphaCanvas) {
    return;
  }

  if (!_shadowCanvas) {
    _shadowCanvas = document.createElement('canvas');
    _shadowCtx = _shadowCanvas.getContext('2d');
  }
  if (_shadowCanvas.width !== width || _shadowCanvas.height !== height) {
    _shadowCanvas.width = width;
    _shadowCanvas.height = height;
    _shadowCtx = _shadowCanvas.getContext('2d');
  }
  const sCtx = _shadowCtx;
  if (!sCtx) return;

  const jawProj = computeProjectedJawPoint(sphere, neck, yaw, pitch, roll, width, height);

  const poseFade = smoothstep(0.008, 0.14, poseMag);
  const nodDown = Math.max(0, Math.min(1, -pitch / 0.28));
  const nodUp = Math.max(0, Math.min(1, pitch / 0.28));
  const yawAmt = Math.min(1, Math.abs(yaw) / 0.45);
  let depthAoMod = 1.0;
  if (depthMap && depthStrength > 0.004) {
    const chinD = sampleDepthMap01(depthMap, neck.centerX, neck.chinY - neck.faceH * 0.04, width, height);
    const throatD = sampleDepthMap01(depthMap, neck.centerX, neck.chinY + neck.faceH * 0.14, width, height);
    const depthStep = Math.max(-0.18, Math.min(0.42, chinD - throatD));
    depthAoMod = Math.max(0.76, Math.min(1.38, 1.0 + (depthStep - 0.08) * 0.85 * Math.min(1.4, depthStrength)));
  }
  const aoAlpha = Math.min(
    0.20,
    poseFade * (0.08 + nodDown * 0.11 + yawAmt * 0.04 - nodUp * 0.03) * depthAoMod
  );
  if (aoAlpha <= 0.005) return;

  const shadowCx = jawProj.x * 0.84 + neck.centerX * 0.16 - Math.sin(yaw) * neck.width * 0.05;
  const shadowCy = jawProj.y + Math.max(2, neck.faceH * (0.025 - nodDown * 0.01 + nodUp * 0.02));
  const rx = Math.max(14, neck.width * (0.60 + nodUp * 0.06));
  const ry = Math.max(10, neck.faceH * (0.13 + nodDown * 0.035 - nodUp * 0.02));

  sCtx.clearRect(0, 0, width, height);
  sCtx.save();
  sCtx.translate(shadowCx, shadowCy);
  sCtx.rotate(roll * 0.78);
  sCtx.scale(rx, ry);
  const grad = sCtx.createRadialGradient(0, -0.08, 0.05, 0, 0, 1.0);
  grad.addColorStop(0, `rgba(28, 16, 12, ${aoAlpha.toFixed(4)})`);
  grad.addColorStop(0.45, `rgba(34, 20, 16, ${(aoAlpha * 0.50).toFixed(4)})`);
  grad.addColorStop(0.8, `rgba(38, 24, 18, ${(aoAlpha * 0.14).toFixed(4)})`);
  grad.addColorStop(1, 'rgba(38, 24, 18, 0)');
  sCtx.fillStyle = grad;
  sCtx.beginPath();
  sCtx.arc(0, 0, 1.0, 0, Math.PI * 2);
  sCtx.fill();
  sCtx.restore();

  // Clip strictly to the neck silhouette mask so no shadow ever spills onto the wall/background.
  sCtx.save();
  sCtx.globalCompositeOperation = 'destination-in';
  sCtx.drawImage(_neckMaskAlphaCanvas, 0, 0, width, height);
  sCtx.restore();

  outCtx.save();
  if (isMiniature) {
    outCtx.beginPath();
    outCtx.roundRect(0, 0, width, height, Math.max(16, Math.round(36 * effScale)));
    outCtx.clip();
  }
  outCtx.drawImage(_shadowCanvas, 0, 0, width, height);
  outCtx.restore();
}
