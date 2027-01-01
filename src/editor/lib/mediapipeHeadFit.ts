// Client-side MediaPipe FaceLandmarker + Multiclass ImageSegmenter integration.
// Detects 478 3D facial landmarks and head/hair/accessory segmentation directly
// on the normalized square portrait buffer to generate:
//   1. A best-fit rigid 3D head capsule (`HeadSphereConfig` with `shape: 'capsule'`),
//   2. Accurate 0..1000 face, eye, iris, brow, lip, jaw, hair, and throat anchors,
//   3. Automatic head tilt alignment & 3/4 yaw mouth-perspective estimation.
//
// `@mediapipe/tasks-vision` is loaded lazily on first click so initial app startup
// incurs zero bundle/network cost.

import type { FaceLandmarker, ImageSegmenter } from '@mediapipe/tasks-vision';
import {
  clampEyebrowConfig,
  cloneLandmarks,
  DEFAULT_EYE_CUSTOM_CONFIG,
  DEFAULT_EYEBROW_CONFIG,
  DEFAULT_FACEMESH_DEPTH,
  DEFAULT_HAIR_SWAY,
  resolveFullLandmarks,
} from '../../core/anchorStorage';
import type { EyebrowConfig, FaceLandmarks, HeadFaceMeshData, HeadSphereConfig, Point2D } from '../../core/types';
import {
  enhanceCanvasWithWasmUsm,
  enhancePixelsAdaptiveWithWasm,
  estimateImageEdgeCrispness,
} from './wasmImageEnhance';
import {
  enterBenignTfliteLogFilter,
  exitBenignTfliteLogFilter,
  withFilteredTfliteInfoSync,
} from './tfliteLogFilter';

export interface MediaPipeHighResSource {
  canvas: HTMLCanvasElement;
  sourceImage?: HTMLImageElement;
  crop?: { sx: number; sy: number; sw: number; sh: number };
}

export type MediaPipeSourceInput = HTMLCanvasElement | HTMLImageElement | MediaPipeHighResSource;

const MEDIAPIPE_WASM_URL =
  'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.5.0/wasm';
const FACE_LANDMARKER_MODEL_URL =
  'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/latest/face_landmarker.task';
const IMAGE_SEGMENTER_MODEL_URL =
  'https://storage.googleapis.com/mediapipe-models/image_segmenter/selfie_multiclass_256x256/float32/latest/selfie_multiclass_256x256.tflite';
// Dedicated 512x512 hair segmenter: soft per-pixel hair confidence, baked at
// calibration time only (zero per-frame inference). Fused with the multiclass
// mask so below-jaw hair is kept with soft edges instead of truncated binary.
const HAIR_SEGMENTER_MODEL_URL =
  'https://storage.googleapis.com/mediapipe-models/image_segmenter/hair_segmenter/float32/latest/hair_segmenter.tflite';

// MediaPipe multiclass selfie segmenter categories:
const SEG_HAIR = 1;
const SEG_BODY_SKIN = 2;
const SEG_FACE_SKIN = 3;
const SEG_CLOTHES = 4;
const SEG_OTHERS = 5;

const FACE_OVAL_INDICES = [
  10, 338, 297, 332, 284, 251, 389, 356, 454, 323, 361, 288,
  397, 365, 379, 378, 400, 377, 152, 148, 176, 149, 150, 136,
  172, 58, 132, 93, 234, 127, 162, 21, 54, 103, 67, 109,
];

interface NormPt3 {
  x: number;
  y: number;
  z: number;
}

interface CachedRuntime {
  faceLandmarker: FaceLandmarker;
  imageSegmenter: ImageSegmenter | null;
  hairSegmenter: ImageSegmenter | null;
}

let _runtimePromise: Promise<CachedRuntime> | null = null;
let _faceLandmarkerPromise: Promise<FaceLandmarker> | null = null;
let _visionPromise: Promise<typeof import('@mediapipe/tasks-vision')> | null = null;
let _filesetPromise: Promise<Awaited<ReturnType<typeof import('@mediapipe/tasks-vision').FilesetResolver.forVisionTasks>>> | null = null;

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

function round1(v: number): number {
  return Math.round(v * 10) / 10;
}

function round2(v: number): number {
  return Math.round(v * 100) / 100;
}

function toPt(p: NormPt3): Point2D {
  return {
    x: round1(clamp(p.x * 1000, 10, 990)),
    y: round1(clamp(p.y * 1000, 10, 990)),
  };
}

function avgNormPt(a: NormPt3 | undefined, b: NormPt3 | undefined, fallback?: NormPt3): NormPt3 {
  if (a && b) {
    return { x: (a.x + b.x) * 0.5, y: (a.y + b.y) * 0.5, z: (a.z + b.z) * 0.5 };
  }
  return a ?? b ?? fallback ?? { x: 0.5, y: 0.5, z: 0 };
}

function percentile(sorted: number[], p: number): number {
  if (sorted.length === 0) return 0;
  const idx = clamp(Math.floor((sorted.length - 1) * p), 0, sorted.length - 1);
  return sorted[idx];
}

async function getOrCreateVisionAndFileset(onProgress?: (msg: string) => void) {
  if (!_visionPromise) {
    _visionPromise = import('@mediapipe/tasks-vision').catch((err) => {
      _visionPromise = null;
      throw err;
    });
  }
  onProgress?.('正在加载 MediaPipe 视觉引擎...');
  const vision = await _visionPromise;
  if (!_filesetPromise) {
    _filesetPromise = vision.FilesetResolver.forVisionTasks(MEDIAPIPE_WASM_URL).catch((err) => {
      _filesetPromise = null;
      throw err;
    });
  }
  const fileset = await _filesetPromise;
  return { vision, fileset };
}

export async function getOrCreateFaceLandmarker(
  onProgress?: (msg: string) => void
): Promise<FaceLandmarker> {
  if (_faceLandmarkerPromise) return _faceLandmarkerPromise;

  _faceLandmarkerPromise = (async () => {
    enterBenignTfliteLogFilter();
    try {
      const { vision, fileset } = await getOrCreateVisionAndFileset(onProgress);

      onProgress?.('正在加载人脸 478 点 3D 模型...');
      const baseOpts = {
        runningMode: 'IMAGE' as const,
        numFaces: 1,
        outputFaceBlendshapes: false,
        outputFacialTransformationMatrixes: true,
        minFaceDetectionConfidence: 0.28,
        minFacePresenceConfidence: 0.28,
      };
      try {
        return await vision.FaceLandmarker.createFromOptions(fileset, {
          baseOptions: {
            modelAssetPath: FACE_LANDMARKER_MODEL_URL,
            delegate: 'GPU',
          },
          ...baseOpts,
        });
      } catch {
        return await vision.FaceLandmarker.createFromOptions(fileset, {
          baseOptions: {
            modelAssetPath: FACE_LANDMARKER_MODEL_URL,
            delegate: 'CPU',
          },
          ...baseOpts,
        });
      }
    } finally {
      exitBenignTfliteLogFilter();
    }
  })().catch((err) => {
    _faceLandmarkerPromise = null;
    throw err;
  });

  return _faceLandmarkerPromise;
}

async function getOrCreateRuntime(
  onProgress?: (msg: string) => void
): Promise<CachedRuntime> {
  if (_runtimePromise) return _runtimePromise;

  _runtimePromise = (async () => {
    enterBenignTfliteLogFilter();
    try {
      const faceLandmarker = await getOrCreateFaceLandmarker(onProgress);
      const { vision, fileset } = await getOrCreateVisionAndFileset(onProgress);

      onProgress?.('正在加载头发/头型分割模型...');
      let imageSegmenter: ImageSegmenter | null = null;
      try {
        imageSegmenter = await vision.ImageSegmenter.createFromOptions(fileset, {
          baseOptions: {
            modelAssetPath: IMAGE_SEGMENTER_MODEL_URL,
            delegate: 'GPU',
          },
          runningMode: 'IMAGE',
          outputCategoryMask: true,
          outputConfidenceMasks: false,
        });
      } catch {
        try {
          imageSegmenter = await vision.ImageSegmenter.createFromOptions(fileset, {
            baseOptions: {
              modelAssetPath: IMAGE_SEGMENTER_MODEL_URL,
              delegate: 'CPU',
            },
            runningMode: 'IMAGE',
            outputCategoryMask: true,
            outputConfidenceMasks: false,
          });
        } catch {
          // Gracefully fall back to 478-point landmark capsule fitting if segmentation CDN is blocked.
          imageSegmenter = null;
        }
      }

      let hairSegmenter: ImageSegmenter | null = null;
      try {
        hairSegmenter = await vision.ImageSegmenter.createFromOptions(fileset, {
          baseOptions: { modelAssetPath: HAIR_SEGMENTER_MODEL_URL, delegate: 'GPU' },
          runningMode: 'IMAGE',
          outputCategoryMask: false,
          outputConfidenceMasks: true,
        });
      } catch {
        try {
          hairSegmenter = await vision.ImageSegmenter.createFromOptions(fileset, {
            baseOptions: { modelAssetPath: HAIR_SEGMENTER_MODEL_URL, delegate: 'CPU' },
            runningMode: 'IMAGE',
            outputCategoryMask: false,
            outputConfidenceMasks: true,
          });
        } catch {
          hairSegmenter = null; // multiclass-only fallback, behaviour unchanged
        }
      }

      return { faceLandmarker, imageSegmenter, hairSegmenter };
    } finally {
      exitBenignTfliteLogFilter();
    }
  })().catch((err) => {
    _runtimePromise = null;
    throw err;
  });

  return _runtimePromise;
}

export interface MediaPipeHeadFitResult {
  detected: boolean;
  usedSegmentation: boolean;
  landmarks: FaceLandmarks;
  headSphere: HeadSphereConfig;
  headYawDeg: number;
  headTiltDeg: number;
  hairDetected: boolean;
  summary: string;
}

export interface MediaPipeEyeFitResult {
  detected: boolean;
  landmarks: FaceLandmarks;
  leftContourCount: number;
  rightContourCount: number;
  leftHiddenCount: number;
  rightHiddenCount: number;
  summary: string;
}

export interface MediaPipePupilFitResult {
  detected: boolean;
  landmarks: FaceLandmarks;
  leftCenter: Point2D;
  rightCenter: Point2D;
  leftRadiusNorm: number;
  rightRadiusNorm: number;
  summary: string;
}

export interface MediaPipeBrowFitResult {
  detected: boolean;
  landmarks: FaceLandmarks;
  leftPointCount: number;
  rightPointCount: number;
  estimatedThickness: number;
  estimatedColorHex: string;
  pixelRefinedCount: number;
  summary: string;
}


export interface MediaPipeMouthFitResult {
  detected: boolean;
  landmarks: FaceLandmarks;
  /** Distinct mouth anchors written (outer 20 + inner 20 = 40 when complete). */
  anchorCount: number;
  outerCount: number;
  innerCount: number;
  quality: 'good' | 'warn';
  qualityNotes: string[];
  summary: string;
}

interface ExtractedEyeSide {
  center: Point2D;
  inner: Point2D;
  outer: Point2D;
  top: Point2D;
  bottom: Point2D;
  upperQ1: Point2D;
  upperQ2: Point2D;
  lowerQ1: Point2D;
  lowerQ2: Point2D;
  upperExtra: Point2D[];
  lowerExtra: Point2D[];
  hiddenInner: Point2D;
  hiddenMid: Point2D;
  hiddenOuter: Point2D;
  hiddenExtra: Point2D[];
  irisTop: Point2D;
  irisBottom: Point2D;
  irisLeft: Point2D;
  irisRight: Point2D;
  eyeWidth: number;
  eyeRadiusNorm: number;
}

interface ExtractedEyesPair {
  left: ExtractedEyeSide;
  right: ExtractedEyeSide;
  swapEyes: boolean;
}

function extractPreciseEyeContours(rawLm: NormPt3[]): ExtractedEyesPair {
  // Detect mirrored photos robustly using eye-corner midpoints (and iris centers when available).
  const rightMid = avgNormPt(rawLm[33], rawLm[133], rawLm[468] ?? rawLm[159]);
  const leftMid = avgNormPt(rawLm[263], rawLm[362], rawLm[473] ?? rawLm[386]);
  const swapEyes = rightMid.x > leftMid.x;

  const buildSide = (spec: {
    centerIdx: number;
    cornerAIdx: number;
    cornerBIdx: number;
    topIdx: number;
    bottomIdx: number;
    upperQPair: [number, number];
    lowerQPair: [number, number];
    upperExtraIdx: number[];
    lowerExtraIdx: number[];
    creasePairs: {
      inner: [number, number];
      extraInner: [number, number];
      mid: [number, number];
      extraOuter: [number, number];
      outer: [number, number];
    };
    irisIndices: number[];
    fallbackTopIdx: number;
    fallbackBottomIdx: number;
  }): ExtractedEyeSide => {
    const center = toPt(rawLm[spec.centerIdx] ?? rawLm[spec.fallbackTopIdx]);
    const cornerA = toPt(rawLm[spec.cornerAIdx]);
    const cornerB = toPt(rawLm[spec.cornerBIdx]);
    // For viewer-left eye, outer is smaller x and inner is larger x; caller provides A/B so we resolve by distance to nose bridge (lm[168]).
    const noseBridge = toPt(rawLm[168] ?? rawLm[6]);
    const dA = Math.hypot(cornerA.x - noseBridge.x, cornerA.y - noseBridge.y);
    const dB = Math.hypot(cornerB.x - noseBridge.x, cornerB.y - noseBridge.y);
    const inner = dA <= dB ? cornerA : cornerB;
    const outer = dA <= dB ? cornerB : cornerA;

    const cdx = outer.x - inner.x;
    const cdy = outer.y - inner.y;
    const eyeWidth = Math.max(16, Math.hypot(cdx, cdy));
    const ux = cdx / eyeWidth;
    const uy = cdy / eyeWidth;

    let bottom = toPt(rawLm[spec.bottomIdx] ?? rawLm[spec.fallbackBottomIdx]);
    let top = toPt(rawLm[spec.topIdx] ?? rawLm[spec.fallbackTopIdx]);

    // Upward normal pointing from lower lid toward upper lid / brow (works for tilted faces).
    let nx = -uy;
    let ny = ux;
    const topDot = (top.x - inner.x) * nx + (top.y - inner.y) * ny;
    if (topDot < 0) {
      nx = -nx;
      ny = -ny;
    }

    // Guard against inverted upper/lower mid-lid points on tight blinks/squints.
    const lidSep = (top.x - bottom.x) * nx + (top.y - bottom.y) * ny;
    if (lidSep < 0) {
      const tmp = top;
      top = bottom;
      bottom = tmp;
    }

    const chordDist = (pt: Point2D) => (pt.x - inner.x) * ux + (pt.y - inner.y) * uy;
    const orderByChord = (a: Point2D, b: Point2D): [Point2D, Point2D] =>
      chordDist(a) <= chordDist(b) ? [a, b] : [b, a];

    const [upperQ1, upperQ2] = orderByChord(
      toPt(rawLm[spec.upperQPair[0]]),
      toPt(rawLm[spec.upperQPair[1]])
    );
    const [lowerQ1, lowerQ2] = orderByChord(
      toPt(rawLm[spec.lowerQPair[0]]),
      toPt(rawLm[spec.lowerQPair[1]])
    );

    const upperExtra = spec.upperExtraIdx
      .map((i) => rawLm[i])
      .filter(Boolean)
      .map(toPt)
      .sort((a, b) => chordDist(a) - chordDist(b));
    const lowerExtra = spec.lowerExtraIdx
      .map((i) => rawLm[i])
      .filter(Boolean)
      .map(toPt)
      .sort((a, b) => chordDist(a) - chordDist(b));

    // Build hidden upper eyelid dermis fold band by blending each lash-line point
    // halfway toward its anatomical supraorbital crease landmark, clamped to a clean
    // height band above the upper lid so eyebrows are never dragged down on blink.
    const buildCreasePt = (lidIdx: number, creaseIdx: number, minScale: number, maxScale: number): Point2D => {
      const lid = toPt(rawLm[lidIdx]);
      const cr = rawLm[creaseIdx] ? toPt(rawLm[creaseIdx]) : {
        x: round1(lid.x + nx * eyeWidth * 0.28),
        y: round1(lid.y + ny * eyeWidth * 0.28),
      };
      const blendT = 0.56;
      const bx = lid.x + (cr.x - lid.x) * blendT;
      const by = lid.y + (cr.y - lid.y) * blendT;
      const h = (bx - lid.x) * nx + (by - lid.y) * ny;
      const minH = eyeWidth * minScale;
      const maxH = eyeWidth * maxScale;
      const clampedH = clamp(h, minH, maxH);
      const delta = clampedH - h;
      return {
        x: round1(clamp(bx + nx * delta, 10, 990)),
        y: round1(clamp(by + ny * delta, 10, 990)),
      };
    };

    const hiddenInner = buildCreasePt(spec.creasePairs.inner[0], spec.creasePairs.inner[1], 0.14, 0.34);
    const hiddenExtraIn = buildCreasePt(spec.creasePairs.extraInner[0], spec.creasePairs.extraInner[1], 0.18, 0.38);
    const hiddenMid = buildCreasePt(spec.creasePairs.mid[0], spec.creasePairs.mid[1], 0.22, 0.42);
    const hiddenExtraOut = buildCreasePt(spec.creasePairs.extraOuter[0], spec.creasePairs.extraOuter[1], 0.18, 0.38);
    const hiddenOuter = buildCreasePt(spec.creasePairs.outer[0], spec.creasePairs.outer[1], 0.14, 0.34);

    // Iris bounds (4 perimeter landmarks 469..472 / 474..477; orient cleanly along eye axis with viewer-left/right canonicalized)
    const rxSign = ux >= 0 ? 1 : -1;
    const rxUx = ux * rxSign;
    const rxUy = uy * rxSign;
    const irisPts = spec.irisIndices.map((i) => rawLm[i])
      .filter((p) => p && Number.isFinite(p.x) && Number.isFinite(p.y)).map(toPt);
    const fallbackR = eyeWidth * 0.25;
    let irisBounds: { top: Point2D; bottom: Point2D; left: Point2D; right: Point2D };
    if (irisPts.length >= 4) {
      let minU = Infinity;
      let maxU = -Infinity;
      let minV = Infinity;
      let maxV = -Infinity;
      for (const p of irisPts) {
        const pu = (p.x - center.x) * rxUx + (p.y - center.y) * rxUy;
        const pv = (p.x - center.x) * nx + (p.y - center.y) * ny;
        if (pu < minU) minU = pu;
        if (pu > maxU) maxU = pu;
        if (pv < minV) minV = pv;
        if (pv > maxV) maxV = pv;
      }
      const rxRaw = Math.max(2.5, (maxU - minU) * 0.5);
      const ryRaw = Math.max(2.5, (maxV - minV) * 0.5);
      // In partial-blink/natural resting portraits upper lid may slightly cover top of the eyeball (iris disc);
      // keep horizontal radius accurate and preserve a near-circular whole-eyeball ring enclosing the inner pupil.
      const rx = clamp(rxRaw, eyeWidth * 0.14, eyeWidth * 0.44);
      const ry = clamp(Math.max(ryRaw, rx * 0.92), eyeWidth * 0.14, eyeWidth * 0.44);
      irisBounds = {
        top: { x: round1(clamp(center.x + nx * ry, 10, 990)), y: round1(clamp(center.y + ny * ry, 10, 990)) },
        bottom: { x: round1(clamp(center.x - nx * ry, 10, 990)), y: round1(clamp(center.y - ny * ry, 10, 990)) },
        left: { x: round1(clamp(center.x - rxUx * rx, 10, 990)), y: round1(clamp(center.y - rxUy * rx, 10, 990)) },
        right: { x: round1(clamp(center.x + rxUx * rx, 10, 990)), y: round1(clamp(center.y + rxUy * rx, 10, 990)) },
      };
    } else {
      irisBounds = {
        top: { x: round1(clamp(center.x + nx * fallbackR, 10, 990)), y: round1(clamp(center.y + ny * fallbackR, 10, 990)) },
        bottom: { x: round1(clamp(center.x - nx * fallbackR, 10, 990)), y: round1(clamp(center.y - ny * fallbackR, 10, 990)) },
        left: { x: round1(clamp(center.x - rxUx * fallbackR, 10, 990)), y: round1(clamp(center.y - rxUy * fallbackR, 10, 990)) },
        right: { x: round1(clamp(center.x + rxUx * fallbackR, 10, 990)), y: round1(clamp(center.y + rxUy * fallbackR, 10, 990)) },
      };
    }

    return {
      center,
      inner,
      outer,
      top,
      bottom,
      upperQ1,
      upperQ2,
      lowerQ1,
      lowerQ2,
      upperExtra,
      lowerExtra,
      hiddenInner,
      hiddenMid,
      hiddenOuter,
      hiddenExtra: [hiddenExtraIn, hiddenExtraOut],
      irisTop: irisBounds.top,
      irisBottom: irisBounds.bottom,
      irisLeft: irisBounds.left,
      irisRight: irisBounds.right,
      eyeWidth,
      eyeRadiusNorm: round2(clamp((eyeWidth * 0.62) / 1000, 0.02, 0.16)),
    };
  };

  // Canonical MediaPipe specs for subject's right eye (33..133) and left eye (362..263)
  const subjectRightSpec = {
    centerIdx: 468,
    cornerAIdx: 33,
    cornerBIdx: 133,
    topIdx: 159,
    bottomIdx: 145,
    upperQPair: [158, 160] as [number, number],
    lowerQPair: [153, 144] as [number, number],
    upperExtraIdx: [246, 161, 157, 173],
    lowerExtraIdx: [7, 163, 154, 155],
    creasePairs: {
      inner: [173, 190] as [number, number],
      extraInner: [157, 56] as [number, number],
      mid: [159, 27] as [number, number],
      extraOuter: [161, 30] as [number, number],
      outer: [246, 247] as [number, number],
    },
    irisIndices: [469, 470, 471, 472],
    fallbackTopIdx: 159,
    fallbackBottomIdx: 145,
  };

  const subjectLeftSpec = {
    centerIdx: 473,
    cornerAIdx: 263,
    cornerBIdx: 362,
    topIdx: 386,
    bottomIdx: 374,
    upperQPair: [385, 387] as [number, number],
    lowerQPair: [380, 373] as [number, number],
    upperExtraIdx: [398, 384, 388, 466],
    lowerExtraIdx: [382, 381, 390, 249],
    creasePairs: {
      inner: [398, 414] as [number, number],
      extraInner: [384, 286] as [number, number],
      mid: [386, 257] as [number, number],
      extraOuter: [388, 260] as [number, number],
      outer: [466, 467] as [number, number],
    },
    irisIndices: [474, 475, 476, 477],
    fallbackTopIdx: 386,
    fallbackBottomIdx: 374,
  };

  const left = buildSide(swapEyes ? subjectLeftSpec : subjectRightSpec);
  const right = buildSide(swapEyes ? subjectRightSpec : subjectLeftSpec);
  return { left, right, swapEyes };
}

interface PixelBufferView {
  data: Uint8ClampedArray;
  width: number;
  height: number;
  x0Norm?: number;
  y0Norm?: number;
  spanNorm?: number;
}

function readCanvasPixels(
  canvas: HTMLCanvasElement,
  x0Norm = 0,
  y0Norm = 0,
  spanNorm = 1000
): PixelBufferView | null {
  try {
    const ctx = canvas.getContext('2d', { willReadFrequently: true }) ?? canvas.getContext('2d');
    if (!ctx || canvas.width <= 0 || canvas.height <= 0) return null;
    const img = ctx.getImageData(0, 0, canvas.width, canvas.height);
    return { data: img.data, width: canvas.width, height: canvas.height, x0Norm, y0Norm, spanNorm };
  } catch {
    return null;
  }
}

function samplePixelBilinearRgb(
  pix: PixelBufferView,
  x1000: number,
  y1000: number
): [number, number, number] {
  const { data, width, height } = pix;
  const x0Norm = pix.x0Norm ?? 0;
  const y0Norm = pix.y0Norm ?? 0;
  const spanNorm = pix.spanNorm ?? 1000;
  const fx = clamp(((x1000 - x0Norm) / spanNorm) * width - 0.5, 0, width - 1);
  const fy = clamp(((y1000 - y0Norm) / spanNorm) * height - 0.5, 0, height - 1);
  const x0 = Math.floor(fx);
  const y0 = Math.floor(fy);
  const x1 = Math.min(width - 1, x0 + 1);
  const y1 = Math.min(height - 1, y0 + 1);
  const tx = fx - x0;
  const ty = fy - y0;
  const w00 = (1 - tx) * (1 - ty);
  const w10 = tx * (1 - ty);
  const w01 = (1 - tx) * ty;
  const w11 = tx * ty;
  const i00 = (y0 * width + x0) * 4;
  const i10 = (y0 * width + x1) * 4;
  const i01 = (y1 * width + x0) * 4;
  const i11 = (y1 * width + x1) * 4;
  return [
    data[i00] * w00 + data[i10] * w10 + data[i01] * w01 + data[i11] * w11,
    data[i00 + 1] * w00 + data[i10 + 1] * w10 + data[i01 + 1] * w01 + data[i11 + 1] * w11,
    data[i00 + 2] * w00 + data[i10 + 2] * w10 + data[i01 + 2] * w01 + data[i11 + 2] * w11,
  ];
}

interface EyeballApertureContour {
  inner: Point2D;
  outer: Point2D;
  top: Point2D;
  bottom: Point2D;
  upperQ1: Point2D;
  upperQ2: Point2D;
  lowerQ1: Point2D;
  lowerQ2: Point2D;
  upperExtra: Point2D[];
  lowerExtra: Point2D[];
  center: Point2D;
  irisLeft: Point2D;
  irisRight: Point2D;
  irisTop: Point2D;
  irisBottom: Point2D;
}

/**
 * Segment the entire eyeball ("除了眼白之外的，都是眼珠的整体") directly from
 * portrait pixels inside the eye aperture polygon:
 *   1. Samples clean eye-white (sclera) baseline color from high-whiteness pockets.
 *   2. Scores every interior pixel by luminance drop + chroma shift away from sclera
 *      (catches both dark pupils/irises AND bright colored blue/green/amber/anime irises).
 *   3. Fills interior specular highlight glints so catchlights never punch holes in the eyeball.
 *   4. Uses exact 4-case circle geometry to reconstruct true eyeball center & vertical extent
 *      even when the upper eyelid naturally overlaps the top arc of the eyeball.
 */
function refineEyeballBoundsFromPixels(
  pix: PixelBufferView,
  ap: EyeballApertureContour
): { center: Point2D; irisLeft: Point2D; irisRight: Point2D; irisTop: Point2D; irisBottom: Point2D } | null {
  const cdx = ap.outer.x - ap.inner.x;
  const cdy = ap.outer.y - ap.inner.y;
  const eyeWidth = Math.hypot(cdx, cdy);
  if (eyeWidth < 14) return null;

  const ux = cdx / eyeWidth;
  const uy = cdy / eyeWidth;
  let nx = -uy;
  let ny = ux;
  if ((ap.top.x - ap.inner.x) * nx + (ap.top.y - ap.inner.y) * ny < 0) {
    nx = -nx;
    ny = -ny;
  }

  const projU = (p: Point2D) => (p.x - ap.inner.x) * ux + (p.y - ap.inner.y) * uy;
  const projV = (p: Point2D) => (p.x - ap.inner.x) * nx + (p.y - ap.inner.y) * ny;

  const buildChain = (pts: Point2D[]) => {
    const mapped = pts
      .map((p) => ({ u: projU(p), v: projV(p) }))
      .sort((a, b) => a.u - b.u);
    const dedup: { u: number; v: number }[] = [];
    for (const item of mapped) {
      const last = dedup[dedup.length - 1];
      if (!last || item.u - last.u > 0.25) {
        dedup.push(item);
      } else {
        last.v = (last.v + item.v) * 0.5;
      }
    }
    return dedup;
  };

  const upChain = buildChain([ap.inner, ap.upperQ1, ap.top, ap.upperQ2, ...ap.upperExtra, ap.outer]);
  const loChain = buildChain([ap.inner, ap.lowerQ1, ap.bottom, ap.lowerQ2, ...ap.lowerExtra, ap.outer]);
  if (upChain.length < 2 || loChain.length < 2) return null;

  const evalChainV = (chain: { u: number; v: number }[], uVal: number): number => {
    if (uVal <= chain[0].u) return chain[0].v;
    const lastIdx = chain.length - 1;
    if (uVal >= chain[lastIdx].u) return chain[lastIdx].v;
    for (let i = 0; i < lastIdx; i++) {
      const a = chain[i];
      const b = chain[i + 1];
      if (uVal >= a.u && uVal <= b.u) {
        const span = b.u - a.u;
        const t = span > 1e-4 ? (uVal - a.u) / span : 0;
        return a.v + (b.v - a.v) * t;
      }
    }
    return chain[lastIdx].v;
  };

  const NU = 96;
  const NV = 29;
  const uStartFrac = 0.04;
  const uEndFrac = 0.96;
  const vStartFrac = 0.08;
  const vEndFrac = 0.92;

  const gridR = new Float32Array(NU * NV);
  const gridG = new Float32Array(NU * NV);
  const gridB = new Float32Array(NU * NV);
  const colVLo = new Float32Array(NU);
  const colVUp = new Float32Array(NU);
  const colValid = new Uint8Array(NU);

  let openSum = 0;
  let openCnt = 0;
  for (let iu = 0; iu < NU; iu++) {
    const uFrac = uStartFrac + ((uEndFrac - uStartFrac) * iu) / (NU - 1);
    const u = uFrac * eyeWidth;
    const vUp = evalChainV(upChain, u);
    const vLo = evalChainV(loChain, u);
    const span = vUp - vLo;
    colVUp[iu] = vUp;
    colVLo[iu] = vLo;
    if (span <= 1.2) {
      colValid[iu] = 0;
      continue;
    }
    colValid[iu] = 1;
    if (uFrac >= 0.25 && uFrac <= 0.75) {
      openSum += span;
      openCnt++;
    }
    for (let iv = 0; iv < NV; iv++) {
      const vFrac = vStartFrac + ((vEndFrac - vStartFrac) * iv) / (NV - 1);
      const v = vLo + span * vFrac;
      const sx = ap.inner.x + ux * u + nx * v;
      const sy = ap.inner.y + uy * u + ny * v;
      const [r, g, b] = samplePixelBilinearRgb(pix, sx, sy);
      const idx = iu * NV + iv;
      gridR[idx] = r;
      gridG[idx] = g;
      gridB[idx] = b;
    }
  }

  const meanOpenH = openCnt > 0 ? openSum / openCnt : 0;
  const meanOpenPx = meanOpenH * (pix.height / (pix.spanNorm ?? 1000));
  if (meanOpenPx < 3.5) return null;

  const mpU = clamp(projU(ap.center), eyeWidth * 0.14, eyeWidth * 0.86);
  const mpUFrac = mpU / eyeWidth;

  // Step 1: Estimate eye-white (sclera) color baseline from high-whiteness pockets in the lash-free corridor.
  interface WhitenessCandidate {
    whiteness: number;
    r: number;
    g: number;
    b: number;
    lateral: boolean;
  }
  const cands: WhitenessCandidate[] = [];
  for (let iu = 0; iu < NU; iu++) {
    if (!colValid[iu]) continue;
    const uFrac = uStartFrac + ((uEndFrac - uStartFrac) * iu) / (NU - 1);
    if (uFrac < 0.06 || uFrac > 0.94) continue;
    const isLateral = Math.abs(uFrac - mpUFrac) > 0.13;
    for (let iv = 4; iv <= NV - 5; iv++) {
      // Mid-corridor vFrac ~0.26..0.74 keeps well clear of upper/lower lash lines
      const idx = iu * NV + iv;
      const r = gridR[idx];
      const g = gridG[idx];
      const b = gridB[idx];
      const luma = 0.299 * r + 0.587 * g + 0.114 * b;
      const chroma = Math.max(r, g, b) - Math.min(r, g, b);
      // Slight caruncle guard near inner corner so pinkish inner-corner skin doesn't bias sclera tone
      const carunclePen = uFrac < 0.14 ? Math.max(0, r - g - 10) * 1.4 : 0;
      const whiteness = luma - 0.65 * chroma - carunclePen;
      cands.push({ whiteness, r, g, b, lateral: isLateral });
    }
  }
  if (cands.length < 16) return null;

  const lateralCands = cands.filter((c) => c.lateral);
  const pool = (lateralCands.length >= 20 ? lateralCands : cands).sort(
    (a, b) => a.whiteness - b.whiteness
  );
  // Exclude extreme top 4% specular glare catchlights so bright white glints never skew sclera baseline upward.
  const sclLo = Math.floor(pool.length * 0.68);
  const sclHi = Math.max(sclLo + 1, Math.min(pool.length, Math.ceil(pool.length * 0.90)));
  let sclR = 0;
  let sclG = 0;
  let sclB = 0;
  for (let i = sclLo; i < sclHi; i++) {
    sclR += pool[i].r;
    sclG += pool[i].g;
    sclB += pool[i].b;
  }
  const sclCnt = sclHi - sclLo;
  sclR /= sclCnt;
  sclG /= sclCnt;
  sclB /= sclCnt;
  const sclLuma = 0.299 * sclR + 0.587 * sclG + 0.114 * sclB;

  // Step 2: Score every sample against sclera baseline using luminance drop + pure chroma difference.
  const scores = new Float32Array(NU * NV);
  const midAllScores: number[] = [];
  const coreScores: number[] = [];
  for (let iu = 0; iu < NU; iu++) {
    if (!colValid[iu]) continue;
    const uFrac = uStartFrac + ((uEndFrac - uStartFrac) * iu) / (NU - 1);
    const inCoreBand = Math.abs(uFrac - mpUFrac) <= 0.15;
    for (let iv = 0; iv < NV; iv++) {
      const idx = iu * NV + iv;
      const r = gridR[idx];
      const g = gridG[idx];
      const b = gridB[idx];
      const luma = 0.299 * r + 0.587 * g + 0.114 * b;
      const darkDrop = Math.max(0, sclLuma - luma);
      const dr = r - sclR;
      const dg = g - sclG;
      const db = b - sclB;
      const lumaDiff = 0.299 * dr + 0.587 * dg + 0.114 * db;
      const chromaShift = Math.hypot(dr - lumaDiff, dg - lumaDiff, db - lumaDiff);
      const sc = darkDrop + 1.35 * Math.max(0, chromaShift - 7);
      scores[idx] = sc;
      if (iv >= 4 && iv <= NV - 5 && uFrac >= 0.08 && uFrac <= 0.92) {
        midAllScores.push(sc);
        if (inCoreBand) coreScores.push(sc);
      }
    }
  }
  if (midAllScores.length < 16) return null;

  midAllScores.sort((a, b) => a - b);
  coreScores.sort((a, b) => a - b);
  const scleraNoise = percentile(midAllScores, 0.20);
  const p85All = percentile(midAllScores, 0.85);
  const p78Core = coreScores.length >= 6 ? percentile(coreScores, 0.78) : p85All;
  const effectiveCore = Math.max(p78Core, p85All);
  const contrast = effectiveCore - scleraNoise;
  const minContrast = sclLuma < 120 ? 11 : 16;
  if (contrast < minContrast) return null;

  // Luminance-adaptive threshold biased toward sclera so dark/dim irises AND bright colored irises are both captured cleanly.
  const lumaScale = clamp(sclLuma / 190, 0.62, 1.08);
  const threshold = clamp(
    scleraNoise + Math.max(10 * lumaScale, contrast * 0.19),
    12 * lumaScale,
    38 * lumaScale
  );

  // Step 3: Horizontal column non-sclera fraction across lash-free middle band (vFrac ~0.26..0.74)
  const colFrac = new Float32Array(NU);
  const colActive = new Uint8Array(NU);
  const midStartIv = 4;
  const midEndIv = NV - 5;
  const midRowsCount = midEndIv - midStartIv + 1;

  for (let iu = 0; iu < NU; iu++) {
    if (!colValid[iu]) continue;
    const uFrac = uStartFrac + ((uEndFrac - uStartFrac) * iu) / (NU - 1);
    if (uFrac < 0.06 || uFrac > 0.94) continue;
    let nonScleraCnt = 0;
    for (let iv = midStartIv; iv <= midEndIv; iv++) {
      const idx = iu * NV + iv;
      let sc = scores[idx];
      // Trim reddish inner-corner caruncle bleed that isn't dark eyeball
      if (uFrac < 0.14) {
        const r = gridR[idx];
        const g = gridG[idx];
        const luma = 0.299 * r + 0.587 * g + 0.114 * gridB[idx];
        if (r - g > 14 && luma > sclLuma * 0.48 && sclLuma - luma < 45) {
          sc *= 0.45;
        }
      }
      if (sc >= threshold) nonScleraCnt++;
    }
    const frac = nonScleraCnt / midRowsCount;
    colFrac[iu] = frac;
    colActive[iu] = frac >= 0.42 ? 1 : 0;
  }

  // Fill 1..2 column specular highlight gaps inside the iris
  for (let pass = 0; pass < 2; pass++) {
    for (let iu = 2; iu < NU - 2; iu++) {
      if (!colActive[iu] && colActive[iu - 1] && (colActive[iu + 1] || colActive[iu + 2])) {
        colActive[iu] = 1;
      }
    }
  }

  // Pick contiguous run anchored nearest MediaPipe/prior center (or widest central run)
  interface ColRun {
    start: number;
    end: number;
    centerFrac: number;
    widthCols: number;
    distToMp: number;
    containsMp: boolean;
  }
  const runs: ColRun[] = [];
  let rStart = -1;
  for (let iu = 0; iu <= NU; iu++) {
    const on = iu < NU && colActive[iu] === 1;
    if (on && rStart < 0) {
      rStart = iu;
    } else if (!on && rStart >= 0) {
      const rEnd = iu - 1;
      const startFrac = uStartFrac + ((uEndFrac - uStartFrac) * rStart) / (NU - 1);
      const endFrac = uStartFrac + ((uEndFrac - uStartFrac) * rEnd) / (NU - 1);
      const centerFrac = (startFrac + endFrac) * 0.5;
      runs.push({
        start: rStart,
        end: rEnd,
        centerFrac,
        widthCols: rEnd - rStart + 1,
        distToMp: Math.abs(centerFrac - mpUFrac),
        containsMp: mpUFrac >= startFrac - 0.04 && mpUFrac <= endFrac + 0.04,
      });
      rStart = -1;
    }
  }
  if (runs.length === 0) return null;

  runs.sort((a, b) => {
    if (a.containsMp !== b.containsMp) return a.containsMp ? -1 : 1;
    if (a.widthCols !== b.widthCols && (a.distToMp < 0.22) === (b.distToMp < 0.22)) {
      return b.widthCols - a.widthCols;
    }
    return a.distToMp - b.distToMp;
  });
  const bestRun = runs[0];
  if (bestRun.widthCols < 3) return null;

  const colFracStep = (uEndFrac - uStartFrac) / (NU - 1);
  // Sub-column edge interpolation crossing 0.42
  let leftUFrac = uStartFrac + colFracStep * bestRun.start;
  if (bestRun.start > 0 && colValid[bestRun.start - 1]) {
    const fIn = colFrac[bestRun.start];
    const fOut = colFrac[bestRun.start - 1];
    const denom = fIn - fOut;
    if (denom > 0.05) {
      const t = clamp((0.42 - fOut) / denom, 0, 1);
      leftUFrac = uStartFrac + colFracStep * (bestRun.start - 1 + t);
    }
  }
  let rightUFrac = uStartFrac + colFracStep * bestRun.end;
  if (bestRun.end < NU - 1 && colValid[bestRun.end + 1]) {
    const fIn = colFrac[bestRun.end];
    const fOut = colFrac[bestRun.end + 1];
    const denom = fIn - fOut;
    if (denom > 0.05) {
      const t = clamp((0.42 - fOut) / denom, 0, 1);
      rightUFrac = uStartFrac + colFracStep * (bestRun.end + 1 - t);
    }
  }

  const uLeft = leftUFrac * eyeWidth;
  const uRight = rightUFrac * eyeWidth;
  const exactU = (uLeft + uRight) * 0.5;
  const exactRx = clamp((uRight - uLeft) * 0.5, eyeWidth * 0.12, eyeWidth * 0.48);

  // Step 4: Vertical extent & 4-case spherical reconstruction inside the detected eyeball core columns.
  const cMargin = Math.max(0, Math.floor((bestRun.end - bestRun.start) * 0.2));
  const cStart = bestRun.start + cMargin;
  const cEnd = Math.max(cStart, bestRun.end - cMargin);
  const cCols = cEnd - cStart + 1;
  const rowFrac = new Float32Array(NV);
  const rowActive = new Uint8Array(NV);

  for (let iv = 0; iv < NV; iv++) {
    let cnt = 0;
    for (let iu = cStart; iu <= cEnd; iu++) {
      if (scores[iu * NV + iv] >= threshold) cnt++;
    }
    rowFrac[iv] = cnt / cCols;
    rowActive[iv] = rowFrac[iv] >= 0.45 ? 1 : 0;
  }
  for (let iv = 1; iv < NV - 1; iv++) {
    if (!rowActive[iv] && rowActive[iv - 1] && rowActive[iv + 1]) rowActive[iv] = 1;
  }

  let vRunStart = -1;
  let vRunEnd = -1;
  let curVStart = -1;
  for (let iv = 0; iv <= NV; iv++) {
    const on = iv < NV && rowActive[iv] === 1;
    if (on && curVStart < 0) {
      curVStart = iv;
    } else if (!on && curVStart >= 0) {
      const curVEnd = iv - 1;
      if (curVEnd - curVStart >= vRunEnd - vRunStart) {
        vRunStart = curVStart;
        vRunEnd = curVEnd;
      }
      curVStart = -1;
    }
  }

  const vUpMid = evalChainV(upChain, exactU);
  const vLoMid = evalChainV(loChain, exactU);
  const openMid = Math.max(2, vUpMid - vLoMid);

  let exactRy = clamp(exactRx * 0.98, eyeWidth * 0.12, eyeWidth * 0.48);
  let exactV = (vLoMid + vUpMid) * 0.5;

  if (vRunStart >= 0 && vRunEnd >= vRunStart) {
    const rowStep = (vEndFrac - vStartFrac) / (NV - 1);
    let visBotFrac = vStartFrac + rowStep * vRunStart;
    if (vRunStart > 0) {
      const d = rowFrac[vRunStart] - rowFrac[vRunStart - 1];
      if (d > 0.05) {
        visBotFrac = vStartFrac + rowStep * (vRunStart - 1 + clamp((0.45 - rowFrac[vRunStart - 1]) / d, 0, 1));
      }
    }
    let visTopFrac = vStartFrac + rowStep * vRunEnd;
    if (vRunEnd < NV - 1) {
      const d = rowFrac[vRunEnd] - rowFrac[vRunEnd + 1];
      if (d > 0.05) {
        visTopFrac = vStartFrac + rowStep * (vRunEnd + 1 - clamp((0.45 - rowFrac[vRunEnd + 1]) / d, 0, 1));
      }
    }
    const vVisBot = vLoMid + openMid * visBotFrac;
    const vVisTop = vLoMid + openMid * visTopFrac;

    const botClear = visBotFrac > vStartFrac + rowStep * 0.8;
    const topClear = visTopFrac < vEndFrac - rowStep * 0.8;

    if (botClear && topClear) {
      exactV = (vVisTop + vVisBot) * 0.5;
      exactRy = clamp(Math.max((vVisTop - vVisBot) * 0.5, exactRx * 0.92), eyeWidth * 0.12, eyeWidth * 0.48);
    } else if (botClear && !topClear) {
      // Bottom rim of the eyeball sits cleanly above lower lid while top arc tucks behind upper eyelid
      exactV = clamp(vVisBot + exactRy, vLoMid + exactRy * 0.45, vUpMid + exactRy * 0.30);
    } else if (topClear && !botClear) {
      // Top rim sits cleanly below upper lid while bottom tucks behind lower eyelid
      exactV = clamp(vVisTop - exactRy, vLoMid - exactRy * 0.30, vUpMid - exactRy * 0.45);
    } else {
      // Both rims touch lids -> compute centroid of all widest eyeball chord rows (weighted slightly toward dark/saturated pupil core)
      let maxW = -1;
      const rowWidths = new Float32Array(NV);
      const rowCoreWeights = new Float32Array(NV);
      for (let iv = 2; iv <= NV - 3; iv++) {
        let w = 0;
        let coreSum = 0;
        for (let iu = Math.max(0, bestRun.start - 1); iu <= Math.min(NU - 1, bestRun.end + 1); iu++) {
          const sc = scores[iu * NV + iv];
          if (sc >= threshold) {
            w++;
            coreSum += sc;
          }
        }
        rowWidths[iv] = w;
        rowCoreWeights[iv] = coreSum;
        if (w > maxW) maxW = w;
      }
      let eqV = (vLoMid + vUpMid) * 0.5;
      if (maxW > 0) {
        const minAcceptW = Math.max(1, maxW - 1);
        let wSum = 0;
        let vWeighted = 0;
        for (let iv = 2; iv <= NV - 3; iv++) {
          const w = rowWidths[iv];
          if (w >= minAcceptW) {
            const weight = Math.pow(w / maxW, 2) * (1 + rowCoreWeights[iv] / Math.max(1, maxW * 80));
            const rv = vLoMid + openMid * (vStartFrac + rowStep * iv);
            vWeighted += rv * weight;
            wSum += weight;
          }
        }
        if (wSum > 0) {
          eqV = vWeighted / wSum;
        }
      }
      exactV = clamp(eqV, vLoMid + openMid * 0.22, vUpMid - openMid * 0.22);
      exactRy = clamp(Math.max(exactRx, (vVisTop - vVisBot) * 0.5), eyeWidth * 0.12, eyeWidth * 0.48);
    }
  }

  let cx = clamp(ap.inner.x + ux * exactU + nx * exactV, 10, 990);
  let cy = clamp(ap.inner.y + uy * exactU + ny * exactV, 10, 990);

  // Sanity guard: if thick dark eyeliner/mascara pulls the segmented center too far from MediaPipe's iris prior,
  // softly damp the shift so the eyeball never snaps into a corner.
  const jumpDist = Math.hypot(cx - ap.center.x, cy - ap.center.y);
  const maxJump = eyeWidth * 0.28;
  if (jumpDist > maxJump && jumpDist > 1e-3) {
    const keepT = maxJump / jumpDist;
    cx = ap.center.x + (cx - ap.center.x) * keepT;
    cy = ap.center.y + (cy - ap.center.y) * keepT;
  }
  cx = round1(clamp(cx, 10, 990));
  cy = round1(clamp(cy, 10, 990));

  // Canonicalize viewer-left -> viewer-right tangent so left-eye (ux < 0) never swaps irisLeft and irisRight!
  const hSign = ux >= 0 ? 1 : -1;
  const rxUx = ux * hSign;
  const rxUy = uy * hSign;

  const irisLeft: Point2D = {
    x: round1(clamp(cx - rxUx * exactRx, 10, 990)),
    y: round1(clamp(cy - rxUy * exactRx, 10, 990)),
  };
  const irisRight: Point2D = {
    x: round1(clamp(cx + rxUx * exactRx, 10, 990)),
    y: round1(clamp(cy + rxUy * exactRx, 10, 990)),
  };
  const irisTop: Point2D = {
    x: round1(clamp(cx + nx * exactRy, 10, 990)),
    y: round1(clamp(cy + ny * exactRy, 10, 990)),
  };
  const irisBottom: Point2D = {
    x: round1(clamp(cx - nx * exactRy, 10, 990)),
    y: round1(clamp(cy - ny * exactRy, 10, 990)),
  };
  const center: Point2D = {
    x: round1((irisLeft.x + irisRight.x + irisTop.x + irisBottom.x) * 0.25),
    y: round1((irisLeft.y + irisRight.y + irisTop.y + irisBottom.y) * 0.25),
  };

  return {
    center,
    irisLeft,
    irisRight,
    irisTop,
    irisBottom,
  };
}

function refineEyeBoundsWithHighResCrop(
  src: ResolvedMediaPipeSource,
  ap: EyeballApertureContour
): { center: Point2D; irisLeft: Point2D; irisRight: Point2D; irisTop: Point2D; irisBottom: Point2D } | null {
  const minX = Math.min(ap.inner.x, ap.outer.x, ap.top.x, ap.bottom.x, ap.irisLeft.x, ap.irisRight.x);
  const maxX = Math.max(ap.inner.x, ap.outer.x, ap.top.x, ap.bottom.x, ap.irisLeft.x, ap.irisRight.x);
  const minY = Math.min(ap.inner.y, ap.outer.y, ap.top.y, ap.bottom.y, ap.irisTop.y, ap.irisBottom.y);
  const maxY = Math.max(ap.inner.y, ap.outer.y, ap.top.y, ap.bottom.y, ap.irisTop.y, ap.irisBottom.y);
  const spanX = Math.max(18, maxX - minX);
  const spanY = Math.max(12, maxY - minY);
  const sideNorm = clamp(Math.max(spanX * 1.75, spanY * 2.4) / 1000, 0.045, 0.42);
  const cxNorm = (minX + maxX) * 0.5 / 1000;
  const cyNorm = (minY + maxY) * 0.5 / 1000;
  const rx0 = clamp(cxNorm - sideNorm * 0.5, 0, Math.max(0, 1 - sideNorm));
  const ry0 = clamp(cyNorm - sideNorm * 0.5, 0, Math.max(0, 1 - sideNorm));

  const targetSize = clamp(Math.round(Math.max(src.effectiveOrigWidth * sideNorm, 320)), 320, 512);
  const sliceCanvas = src.cropNormalizedSquare(rx0, ry0, sideNorm, targetSize);
  const pix = readCanvasPixels(sliceCanvas, rx0 * 1000, ry0 * 1000, sideNorm * 1000);
  if (!pix) {
    const fallbackPix = readCanvasPixels(src.coarseCanvas);
    return fallbackPix ? refineEyeballBoundsFromPixels(fallbackPix, ap) : null;
  }
  enhancePixelsAdaptiveWithWasm(pix.data, pix.width, pix.height, 0.44, 1.13);
  return refineEyeballBoundsFromPixels(pix, ap);
}

function refineExtractedEyesFromSource(
  src: ResolvedMediaPipeSource,
  eyes: ExtractedEyesPair
): boolean {
  let refinedAny = false;
  for (const side of [eyes.left, eyes.right]) {
    const res = refineEyeBoundsWithHighResCrop(src, side);
    if (res) {
      side.center = res.center;
      side.irisLeft = res.irisLeft;
      side.irisRight = res.irisRight;
      side.irisTop = res.irisTop;
      side.irisBottom = res.irisBottom;
      refinedAny = true;
    }
  }
  return refinedAny;
}

function applyExtractedEyesToLandmarks(
  target: FaceLandmarks,
  eyes: ExtractedEyesPair,
  enableNativeLidMode: boolean
): void {
  const { left, right } = eyes;
  target.leftEye = left.center;
  target.leftEyeInner = left.inner;
  target.leftEyeOuter = left.outer;
  target.leftEyeTop = left.top;
  target.leftEyeBottom = left.bottom;
  target.leftUpperLidQ1 = left.upperQ1;
  target.leftUpperLidQ2 = left.upperQ2;
  target.leftLowerLidQ1 = left.lowerQ1;
  target.leftLowerLidQ2 = left.lowerQ2;
  target.leftUpperLidExtra = left.upperExtra;
  target.leftLowerLidExtra = left.lowerExtra;
  target.leftHiddenLidInner = left.hiddenInner;
  target.leftHiddenLid = left.hiddenMid;
  target.leftHiddenLidOuter = left.hiddenOuter;
  target.leftHiddenLidExtra = left.hiddenExtra;
  target.leftIrisTop = left.irisTop;
  target.leftIrisBottom = left.irisBottom;
  target.leftIrisLeft = left.irisLeft;
  target.leftIrisRight = left.irisRight;
  target.leftEyeRadius = left.eyeRadiusNorm;
  target.leftEyeContourActive = true;
  target.leftIrisContourActive = true;

  target.rightEye = right.center;
  target.rightEyeInner = right.inner;
  target.rightEyeOuter = right.outer;
  target.rightEyeTop = right.top;
  target.rightEyeBottom = right.bottom;
  target.rightUpperLidQ1 = right.upperQ1;
  target.rightUpperLidQ2 = right.upperQ2;
  target.rightLowerLidQ1 = right.lowerQ1;
  target.rightLowerLidQ2 = right.lowerQ2;
  target.rightUpperLidExtra = right.upperExtra;
  target.rightLowerLidExtra = right.lowerExtra;
  target.rightHiddenLidInner = right.hiddenInner;
  target.rightHiddenLid = right.hiddenMid;
  target.rightHiddenLidOuter = right.hiddenOuter;
  target.rightHiddenLidExtra = right.hiddenExtra;
  target.rightIrisTop = right.irisTop;
  target.rightIrisBottom = right.irisBottom;
  target.rightIrisLeft = right.irisLeft;
  target.rightIrisRight = right.irisRight;
  target.rightEyeRadius = right.eyeRadiusNorm;
  target.rightEyeContourActive = true;
  target.rightIrisContourActive = true;

  delete target.eyeIrisMaskDataUrl;
  delete target.eyeIrisMaskEnabled;

  if (enableNativeLidMode) {
    target.leftEyeConfig = {
      ...DEFAULT_EYE_CUSTOM_CONFIG,
      ...(target.leftEyeConfig ?? {}),
      eyeRenderMode: 'native-lid',
      pupilOffsetX: 0,
      pupilOffsetY: 0,
    };
    target.rightEyeConfig = {
      ...DEFAULT_EYE_CUSTOM_CONFIG,
      ...(target.rightEyeConfig ?? {}),
      eyeRenderMode: 'native-lid',
      pupilOffsetX: 0,
      pupilOffsetY: 0,
    };
  }
}

interface ExtractedBrowSide {
  inner: Point2D;
  midIn: Point2D;
  peak: Point2D;
  midOut: Point2D;
  tail: Point2D;
  extra: Point2D[];
  browWidth: number;
}

interface ExtractedBrowsPair {
  left: ExtractedBrowSide;
  right: ExtractedBrowSide;
  swapEyes: boolean;
  estimatedThickness: number;
  estimatedColorHex: string;
  pixelRefinedCount: number;
}

function rgbToHex(r: number, g: number, b: number): string {
  const toH = (v: number) => Math.round(clamp(v, 0, 255)).toString(16).padStart(2, '0');
  return `#${toH(r)}${toH(g)}${toH(b)}`;
}

function extractPreciseBrowContours(rawLm: NormPt3[], swapEyes: boolean): ExtractedBrowsPair {
  const noseBridge = toPt(rawLm[168] ?? rawLm[6]);
  const browMid = (upperIdx: number, lowerIdx: number): Point2D =>
    toPt(avgNormPt(rawLm[upperIdx], rawLm[lowerIdx]));

  const buildSide = (pairs: {
    inner: [number, number];
    midIn: [number, number];
    peak: [number, number];
    midOut: [number, number];
    tail: [number, number];
  }): ExtractedBrowSide => {
    let inner = browMid(pairs.inner[0], pairs.inner[1]);
    const midIn = browMid(pairs.midIn[0], pairs.midIn[1]);
    const peak = browMid(pairs.peak[0], pairs.peak[1]);
    const midOut = browMid(pairs.midOut[0], pairs.midOut[1]);
    let tail = browMid(pairs.tail[0], pairs.tail[1]);

    // Ensure inner is truly closest to the nasal root even on unusual face orientation
    const dIn = Math.hypot(inner.x - noseBridge.x, inner.y - noseBridge.y);
    const dTl = Math.hypot(tail.x - noseBridge.x, tail.y - noseBridge.y);
    if (dTl < dIn) {
      const tmp = inner;
      inner = tail;
      tail = tmp;
    }

    const dx = tail.x - inner.x;
    const dy = tail.y - inner.y;
    const browWidth = Math.max(16, Math.hypot(dx, dy));
    const ux = dx / browWidth;
    const uy = dy / browWidth;
    const projU = (p: Point2D) => (p.x - inner.x) * ux + (p.y - inner.y) * uy;
    const extra = [midIn, midOut].sort((a, b) => projU(a) - projU(b));

    return { inner, midIn: extra[0], peak, midOut: extra[1], tail, extra, browWidth };
  };

  // Subject right brow (viewer-left on unmirrored portrait) vs subject left brow
  const subjectRight = buildSide({
    inner: [107, 55],
    midIn: [66, 65],
    peak: [105, 52],
    midOut: [63, 53],
    tail: [70, 46],
  });
  const subjectLeft = buildSide({
    inner: [336, 285],
    midIn: [296, 295],
    peak: [334, 282],
    midOut: [293, 283],
    tail: [300, 276],
  });

  const left = swapEyes ? subjectLeft : subjectRight;
  const right = swapEyes ? subjectRight : subjectLeft;

  return {
    left,
    right,
    swapEyes,
    estimatedThickness: 1.0,
    estimatedColorHex: DEFAULT_EYEBROW_CONFIG.color,
    pixelRefinedCount: 0,
  };
}

/**
 * Lossless HD source-pixel eyebrow ridge refinement:
 * Samples along perpendicular brow normals inside a high-res brow crop, guards
 * strictly above the upper eye lid / lash line so lashes never pull brow points down,
 * estimates eyebrow hair thickness + color, and bounds shifts tightly so rest pose
 * stays 100% distortion-free.
 */
function refineExtractedBrowsFromSource(
  src: ResolvedMediaPipeSource,
  brows: ExtractedBrowsPair,
  eyes: ExtractedEyesPair
): void {
  const allPts = [
    brows.left.inner, brows.left.midIn, brows.left.peak, brows.left.midOut, brows.left.tail,
    brows.right.inner, brows.right.midIn, brows.right.peak, brows.right.midOut, brows.right.tail,
  ];
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const p of allPts) {
    if (p.x < minX) minX = p.x;
    if (p.x > maxX) maxX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.y > maxY) maxY = p.y;
  }
  const spanX = Math.max(40, maxX - minX);
  const spanY = Math.max(20, maxY - minY);
  const sideNorm = clamp(Math.max(spanX * 1.45, spanY * 3.0) / 1000, 0.14, 0.68);
  const cxNorm = ((minX + maxX) * 0.5) / 1000;
  const cyNorm = ((minY + maxY) * 0.5) / 1000;
  const rx0 = clamp(cxNorm - sideNorm * 0.5, 0, Math.max(0, 1 - sideNorm));
  const ry0 = clamp(cyNorm - sideNorm * 0.5, 0, Math.max(0, 1 - sideNorm));

  const targetSize = clamp(Math.round(Math.max(src.effectiveOrigWidth * sideNorm, 384)), 384, 640);
  const sliceCanvas = src.cropNormalizedSquare(rx0, ry0, sideNorm, targetSize);
  const pix =
    readCanvasPixels(sliceCanvas, rx0 * 1000, ry0 * 1000, sideNorm * 1000) ??
    readCanvasPixels(src.coarseCanvas);
  if (!pix) return;

  enhancePixelsAdaptiveWithWasm(pix.data, pix.width, pix.height, 0.36, 1.09);

  let refinedPts = 0;
  let thicknessAccum = 0;
  let thicknessSamples = 0;
  const hairRList: number[] = [];
  const hairGList: number[] = [];
  const hairBList: number[] = [];

  const refineSide = (side: ExtractedBrowSide, eye: ExtractedEyeSide) => {
    const dx = side.tail.x - side.inner.x;
    const dy = side.tail.y - side.inner.y;
    const span = Math.max(18, Math.hypot(dx, dy));
    const ux = dx / span;
    const uy = dy / span;
    // Perpendicular upward normal (from eye toward forehead)
    let nx = -uy;
    let ny = ux;
    if ((side.peak.x - eye.center.x) * nx + (side.peak.y - eye.center.y) * ny < 0) {
      nx = -nx;
      ny = -ny;
    }

    const eyeGap = Math.max(
      8,
      Math.hypot(side.peak.x - eye.top.x, side.peak.y - eye.top.y)
    );
    const searchHalf = clamp(Math.min(span * 0.17, eyeGap * 0.48), 4.5, 16);
    const maxShift = Math.min(span * 0.14, searchHalf * 0.85);
    const eyeGuardDist = Math.max(4.5, eye.eyeWidth * 0.14);

    // Estimate local forehead skin baseline slightly above the brow spline
    const skinLumas: number[] = [];
    const midPts = [side.inner, side.midIn, side.peak, side.midOut, side.tail];
    for (const pt of midPts) {
      for (const sOff of [searchHalf * 0.92, searchHalf * 1.25]) {
        const sx = pt.x + nx * sOff;
        const sy = pt.y + ny * sOff;
        const [r, g, b] = samplePixelBilinearRgb(pix, sx, sy);
        skinLumas.push(0.299 * r + 0.587 * g + 0.114 * b);
      }
    }
    skinLumas.sort((a, b) => a - b);
    const skinLuma = skinLumas.length > 0 ? percentile(skinLumas, 0.6) : 185;

    const refinePt = (pt: Point2D, weightPrior: number, isEnd: boolean): Point2D => {
      const steps = 17;
      let wSum = 0;
      let dWeighted = 0;
      let peakDarkness = 0;
      let darkCount = 0;
      let bestRgb: [number, number, number] | null = null;
      const effHalf = isEnd ? searchHalf * 0.78 : searchHalf;

      for (let i = 0; i < steps; i++) {
        const t = -1 + (2 * i) / (steps - 1);
        const offsetN = t * effHalf;
        const sx = pt.x + nx * offsetN;
        const sy = pt.y + ny * offsetN;

        // Guard strictly above the upper eyelid/lash contour
        const dToEyeTop = (sx - eye.top.x) * nx + (sy - eye.top.y) * ny;
        if (dToEyeTop < eyeGuardDist) continue;

        const [r, g, b] = samplePixelBilinearRgb(pix, sx, sy);
        const luma = 0.299 * r + 0.587 * g + 0.114 * b;
        // Eyebrow hair contrast against surrounding forehead skin (handles both dark & colored hair)
        const darkness = Math.max(0, skinLuma - luma - 8);
        if (darkness <= 3) continue;

        const prior = Math.exp(-0.5 * (t / weightPrior) * (t / weightPrior));
        const score = Math.pow(darkness, 1.35) * prior;
        wSum += score;
        dWeighted += offsetN * score;
        if (darkness > peakDarkness) {
          peakDarkness = darkness;
          bestRgb = [r, g, b];
        }
        if (darkness >= 18) {
          darkCount++;
        }
      }

      if (wSum > 22 && peakDarkness >= 14) {
        const shift = clamp(dWeighted / wSum, -maxShift, maxShift);
        refinedPts++;
        if (!isEnd) {
          const bandNorm = (darkCount / steps) * (effHalf * 2);
          thicknessAccum += bandNorm;
          thicknessSamples++;
        }
        if (bestRgb) {
          hairRList.push(bestRgb[0]);
          hairGList.push(bestRgb[1]);
          hairBList.push(bestRgb[2]);
        }
        return {
          x: round1(clamp(pt.x + nx * shift, 10, 990)),
          y: round1(clamp(pt.y + ny * shift, 10, 990)),
        };
      }
      return pt;
    };

    side.inner = refinePt(side.inner, 0.62, true);
    side.midIn = refinePt(side.midIn, 0.72, false);
    side.peak = refinePt(side.peak, 0.72, false);
    side.midOut = refinePt(side.midOut, 0.72, false);
    side.tail = refinePt(side.tail, 0.58, true);

    // Ensure clean head-local u-ordering for extra spline control points
    const ndx = side.tail.x - side.inner.x;
    const ndy = side.tail.y - side.inner.y;
    const nSpan = Math.max(16, Math.hypot(ndx, ndy));
    const nux = ndx / nSpan;
    const nuy = ndy / nSpan;
    const proj = (p: Point2D) => (p.x - side.inner.x) * nux + (p.y - side.inner.y) * nuy;
    side.extra = [side.midIn, side.midOut].sort((a, b) => proj(a) - proj(b));
    side.browWidth = nSpan;
  };

  refineSide(brows.left, eyes.left);
  refineSide(brows.right, eyes.right);

  brows.pixelRefinedCount = refinedPts;
  if (thicknessSamples > 0) {
    const avgBandPx = thicknessAccum / thicknessSamples;
    const avgEyeW = (eyes.left.eyeWidth + eyes.right.eyeWidth) * 0.5;
    const ratio = avgBandPx / Math.max(12, avgEyeW * 0.145);
    brows.estimatedThickness = round2(clamp(0.68 + (ratio - 0.85) * 0.55, 0.72, 1.48));
  }
  if (hairRList.length >= 2) {
    hairRList.sort((a, b) => a - b);
    hairGList.sort((a, b) => a - b);
    hairBList.sort((a, b) => a - b);
    brows.estimatedColorHex = rgbToHex(
      percentile(hairRList, 0.45),
      percentile(hairGList, 0.45),
      percentile(hairBList, 0.45)
    );
  }
}

function applyExtractedBrowsToLandmarks(
  target: FaceLandmarks,
  brows: ExtractedBrowsPair,
  enableMuscleLinkage = true
): void {
  target.leftBrow = brows.left.peak;
  target.leftBrowInner = brows.left.inner;
  target.leftBrowPeak = brows.left.peak;
  target.leftBrowTail = brows.left.tail;
  target.leftBrowExtra = brows.left.extra;

  target.rightBrow = brows.right.peak;
  target.rightBrowInner = brows.right.inner;
  target.rightBrowPeak = brows.right.peak;
  target.rightBrowTail = brows.right.tail;
  target.rightBrowExtra = brows.right.extra;

  const cur = target.eyebrowConfig ?? DEFAULT_EYEBROW_CONFIG;
  const keepStyle = cur.style ?? 'original';
  const nextPatch: Partial<EyebrowConfig> = {
    ...cur,
    style: keepStyle,
    overlayMode: cur.overlayMode === 'draw' ? 'draw' : keepStyle === 'original' ? 'warp' : cur.overlayMode,
    thickness: keepStyle === 'original' ? brows.estimatedThickness : cur.thickness,
    color:
      !cur.color || cur.color === DEFAULT_EYEBROW_CONFIG.color
        ? brows.estimatedColorHex
        : cur.color,
  };

  if (enableMuscleLinkage) {
    nextPatch.subBrowMuscleDeform = true;
    nextPatch.glabellaTightness = Math.max(0.95, cur.glabellaTightness ?? 1.0);
    nextPatch.periocularTension = Math.max(0.95, cur.periocularTension ?? 1.0);
    nextPatch.closureCoupling = Math.max(0.75, cur.closureCoupling ?? 0.75);
    nextPatch.deformationSensitivity = clamp(cur.deformationSensitivity ?? 1.0, 0.85, 2.5);
  }

  target.eyebrowConfig = clampEyebrowConfig(nextPatch);
}

interface BestFaceDetection {
  rawLm: NormPt3[];
  matrixData?: Float32Array | number[];
  usedContrast: boolean;
  usedPadding: boolean;
  usedRotationDeg: number;
  usedRoiRefine: boolean;
  usedEyeRoiRefine: boolean;
  usedWasmEnhance: boolean;
  faceSpanRatio: number;
  /** Set when the lite quality gate flags suspect geometry; detection is kept, only tagged. */
  lowConfidence?: string;
}

/**
 * Create a gently auto-contrasted copy of a canvas to rescue backlit, dim,
 * or low-contrast portraits without distorting skin geometry.
 */
function buildEnhancedContrastCanvas(src: HTMLCanvasElement): HTMLCanvasElement {
  const w = src.width;
  const h = src.height;
  const out = document.createElement('canvas');
  out.width = w;
  out.height = h;
  const ctx = out.getContext('2d', { willReadFrequently: true }) ?? out.getContext('2d');
  if (!ctx) return src;
  ctx.drawImage(src, 0, 0);
  try {
    const img = ctx.getImageData(0, 0, w, h);
    const d = img.data;
    const lumas: number[] = [];
    const step = Math.max(1, Math.floor((w * h) / 4096));
    for (let i = 0; i < d.length; i += 4 * step) {
      if (d[i + 3] < 40) continue;
      lumas.push(0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]);
    }
    if (lumas.length < 32) return src;
    lumas.sort((a, b) => a - b);
    const pLo = percentile(lumas, 0.03);
    const pHi = percentile(lumas, 0.97);
    const med = percentile(lumas, 0.5);
    const span = Math.max(40, pHi - pLo);
    const gamma = med < 95 ? 0.78 : med > 175 ? 1.15 : 0.94;
    const lut = new Uint8Array(256);
    for (let v = 0; v < 256; v++) {
      const stretched = clamp((v - pLo) / span, 0, 1);
      lut[v] = Math.round(clamp(Math.pow(stretched, gamma) * 255, 0, 255));
    }
    for (let i = 0; i < d.length; i += 4) {
      if (d[i + 3] < 10) continue;
      d[i] = lut[d[i]];
      d[i + 1] = lut[d[i + 1]];
      d[i + 2] = lut[d[i + 2]];
    }
    ctx.putImageData(img, 0, 0);
  } catch {
    ctx.filter = 'contrast(1.16) brightness(1.08)';
    ctx.drawImage(src, 0, 0);
    ctx.filter = 'none';
  }
  return out;
}

/**
 * Sample average border color so zoom-out padding blends smoothly with the background.
 */
function sampleBorderMeanColor(src: HTMLCanvasElement): string {
  try {
    const s = document.createElement('canvas');
    s.width = 16;
    s.height = 16;
    const sctx = s.getContext('2d', { willReadFrequently: true });
    if (!sctx) return '#1f2937';
    sctx.drawImage(src, 0, 0, 16, 16);
    const d = sctx.getImageData(0, 0, 16, 16).data;
    let r = 0;
    let g = 0;
    let b = 0;
    let n = 0;
    for (let y = 0; y < 16; y++) {
      for (let x = 0; x < 16; x++) {
        if (x === 0 || x === 15 || y === 0 || y === 15) {
          const i = (y * 16 + x) * 4;
          if (d[i + 3] > 20) {
            r += d[i];
            g += d[i + 1];
            b += d[i + 2];
            n++;
          }
        }
      }
    }
    if (n === 0) return '#1f2937';
    return `rgb(${Math.round(r / n)}, ${Math.round(g / n)}, ${Math.round(b / n)})`;
  } catch {
    return '#1f2937';
  }
}

/**
 * Create a border-padded zoom-out canvas (scale ~0.66) so extreme close-up portraits
 * whose faces fill >85% of the frame are detected reliably by MediaPipe.
 */
function buildPaddedCanvas(src: HTMLCanvasElement, scaleFactor = 0.66): {
  canvas: HTMLCanvasElement;
  mapBack: (lm: NormPt3[]) => NormPt3[];
} {
  const w = src.width;
  const h = src.height;
  const out = document.createElement('canvas');
  out.width = w;
  out.height = h;
  const ctx = out.getContext('2d');
  const dw = w * scaleFactor;
  const dh = h * scaleFactor;
  const ox = (w - dw) * 0.5;
  const oy = (h - dh) * 0.5;
  if (ctx) {
    ctx.fillStyle = sampleBorderMeanColor(src);
    ctx.fillRect(0, 0, w, h);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(src, ox, oy, dw, dh);
  }
  const oxNorm = ox / w;
  const oyNorm = oy / h;
  return {
    canvas: out,
    mapBack: (lm: NormPt3[]) =>
      lm.map((p) => ({
        x: (p.x - oxNorm) / scaleFactor,
        y: (p.y - oyNorm) / scaleFactor,
        z: p.z / scaleFactor,
      })),
  };
}

/**
 * Rotate canvas gently around its center to rescue strongly tilted portraits.
 */
function buildRotatedCanvas(src: HTMLCanvasElement, angleDeg: number): {
  canvas: HTMLCanvasElement;
  mapBack: (lm: NormPt3[]) => NormPt3[];
} {
  const w = src.width;
  const h = src.height;
  const rad = (angleDeg * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const out = document.createElement('canvas');
  out.width = w;
  out.height = h;
  const ctx = out.getContext('2d');
  if (ctx) {
    ctx.fillStyle = sampleBorderMeanColor(src);
    ctx.fillRect(0, 0, w, h);
    ctx.translate(w * 0.5, h * 0.5);
    ctx.rotate(rad);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(src, -w * 0.5, -h * 0.5, w, h);
  }
  // Canvas rotation is in pixels, not normalized coordinates.
  return {
    canvas: out,
    mapBack: (lm: NormPt3[]) =>
      lm.map((p) => {
        const dx = (p.x - 0.5) * w;
        const dy = (p.y - 0.5) * h;
        return {
          x: 0.5 + (dx * cos + dy * sin) / w,
          y: 0.5 + (-dx * sin + dy * cos) / h,
          z: p.z,
        };
      }),
  };
}

function computeNormalizedFaceBounds(lm: NormPt3[]): {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  cx: number;
  cy: number;
  span: number;
  eyeMidX: number;
  eyeMidY: number;
  eyeSpan: number;
} {
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  const count = Math.min(468, lm.length);
  for (let i = 0; i < count; i++) {
    const p = lm[i];
    if (p.x < minX) minX = p.x;
    if (p.x > maxX) maxX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.y > maxY) maxY = p.y;
  }
  const eR = avgNormPt(lm[33], lm[133], lm[468] ?? lm[159]);
  const eL = avgNormPt(lm[263], lm[362], lm[473] ?? lm[386]);
  return {
    minX,
    maxX,
    minY,
    maxY,
    cx: (minX + maxX) * 0.5,
    cy: (minY + maxY) * 0.5,
    span: Math.max(maxX - minX, maxY - minY, 0.01),
    eyeMidX: (eR.x + eL.x) * 0.5,
    eyeMidY: (eR.y + eL.y) * 0.5,
    eyeSpan: Math.max(0.01, Math.hypot(eL.x - eR.x, eL.y - eR.y)),
  };
}

const EYE_BRIDGE_CONTEXT_INDICES = [
  // Both eyes (corners, lids, irises) + brow & upper-mid nose bridge for geometric reference
  33, 133, 159, 145, 246, 161, 160, 158, 157, 173, 7, 163, 144, 153, 154, 155,
  263, 362, 386, 374, 398, 384, 385, 387, 388, 466, 382, 381, 380, 373, 390, 249,
  468, 469, 470, 471, 472, 473, 474, 475, 476, 477,
  70, 105, 107, 300, 334, 336, 168, 6,
];

const EYE_LIFT_LANDMARK_INDICES = [
  33, 133, 159, 145, 158, 160, 153, 144, 246, 161, 157, 173, 7, 163, 154, 155,
  263, 362, 386, 374, 385, 387, 380, 373, 398, 384, 388, 466, 382, 381, 390, 249,
  190, 56, 27, 30, 247, 414, 286, 257, 260, 467,
  468, 469, 470, 471, 472, 473, 474, 475, 476, 477,
];

function computeEyeContextBox(lm: NormPt3[]): {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  cx: number;
  cy: number;
  span: number;
} {
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const idx of EYE_BRIDGE_CONTEXT_INDICES) {
    const p = lm[idx];
    if (!p) continue;
    if (p.x < minX) minX = p.x;
    if (p.x > maxX) maxX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.y > maxY) maxY = p.y;
  }
  if (!Number.isFinite(minX)) {
    return { minX: 0.25, maxX: 0.75, minY: 0.25, maxY: 0.55, cx: 0.5, cy: 0.4, span: 0.5 };
  }
  return {
    minX,
    maxX,
    minY,
    maxY,
    cx: (minX + maxX) * 0.5,
    cy: (minY + maxY) * 0.5,
    span: Math.max(maxX - minX, maxY - minY, 0.02),
  };
}

/**
 * Multi-pass coarse detection (up to 1024px) + lossless high-resolution Head Crop
 * + expanded Eye/Brow/Nose-Bridge ROI Crop with WebAssembly USM sharpening and exact
 * affine coordinate inverse mapping.
 */
function detectBestFaceLandmarks(
  src: ResolvedMediaPipeSource,
  faceLandmarker: FaceLandmarker,
  onProgress?: (msg: string) => void
): BestFaceDetection | null {
  const tryDetect = (target: HTMLCanvasElement) => {
    const result = withFilteredTfliteInfoSync(() => faceLandmarker.detect(target));
    const points = result.faceLandmarks?.[0];
    if (points && (points.length < 468 || !points.every((p) =>
      p && Number.isFinite(p.x) && Number.isFinite(p.y) && Number.isFinite(p.z)))) {
      return { ...result, faceLandmarks: [] as typeof result.faceLandmarks };
    }
    return result;
  };

  const canvas = src.coarseCanvas;
  let usedContrast = false;
  let usedPadding = false;
  let usedRotationDeg = 0;
  let rawLm: NormPt3[] | undefined;
  let matrixData: Float32Array | number[] | undefined;
  let contrastCanvas: HTMLCanvasElement | null = null;

  // Step 1: Full-image coarse localization (up to 1024px preview canvas for speed).
  const res1 = tryDetect(canvas);
  if (res1.faceLandmarks?.[0] && res1.faceLandmarks[0].length >= 468) {
    rawLm = res1.faceLandmarks[0];
    matrixData = res1.facialTransformationMatrixes?.[0]?.data;
  }

  if (!rawLm) {
    onProgress?.('暗光/低对比度增强重检中...');
    contrastCanvas = buildEnhancedContrastCanvas(canvas);
    const res2 = tryDetect(contrastCanvas);
    if (res2.faceLandmarks?.[0] && res2.faceLandmarks[0].length >= 468) {
      rawLm = res2.faceLandmarks[0];
      matrixData = res2.facialTransformationMatrixes?.[0]?.data;
      usedContrast = true;
    }
  }

  if (!rawLm) {
    onProgress?.('近景特写扩展视野重检中...');
    const srcForPad = contrastCanvas ?? canvas;
    const padded = buildPaddedCanvas(srcForPad, 0.66);
    const res3 = tryDetect(padded.canvas);
    if (res3.faceLandmarks?.[0] && res3.faceLandmarks[0].length >= 468) {
      rawLm = padded.mapBack(res3.faceLandmarks[0]);
      matrixData = res3.facialTransformationMatrixes?.[0]?.data;
      usedPadding = true;
      usedContrast = srcForPad === contrastCanvas;
    }
  }

  if (!rawLm) {
    for (const deg of [-22, 22]) {
      onProgress?.(`倾角自适应 (${deg > 0 ? '+' : ''}${deg}°) 重检中...`);
      const rotated = buildRotatedCanvas(canvas, deg);
      const res4 = tryDetect(rotated.canvas);
      if (res4.faceLandmarks?.[0] && res4.faceLandmarks[0].length >= 468) {
        rawLm = rotated.mapBack(res4.faceLandmarks[0]);
        matrixData = res4.facialTransformationMatrixes?.[0]?.data;
        usedRotationDeg = deg;
        break;
      }
    }
  }

  if (!rawLm || rawLm.length < 468) return null;

  const baseBounds = computeNormalizedFaceBounds(rawLm);
  let usedRoiRefine = false;
  let usedEyeRoiRefine = false;
  let usedWasmEnhance = false;

  // Step 2A: Lossless Full-Head Crop (head fills ~85% of a high-res square canvas from original photo
  // + adaptive WebAssembly USM sharpening & local contrast enhancement) whenever face < 82% OR higher-res photo exists.
  const headSideNorm = clamp(baseBounds.span * 1.46, 0.18, 0.96);
  const canGainHeadResolution =
    baseBounds.span < 0.80 || src.effectiveOrigWidth * headSideNorm > canvas.width * 0.85;

  if (canGainHeadResolution && baseBounds.span >= 0.05) {
    const halfNorm = headSideNorm * 0.5;
    const roiX0Norm = clamp(baseBounds.cx - halfNorm, 0, Math.max(0, 1 - headSideNorm));
    const roiY0Norm = clamp(baseBounds.cy - halfNorm * 1.05, 0, Math.max(0, 1 - headSideNorm));
    // Cap upsampling at 1.25x native pixels: beyond that the landmarker only
    // sees interpolated blur (and USM amplifies it). Floor 384 keeps the model
    // input large enough on small photos. ROI mapping is normalized, so the
    // canvas size does not affect coordinate inverse mapping.
    const headNativePx = (usedContrast ? canvas.width : src.effectiveOrigWidth) * headSideNorm;
    const headRoiTarget = clamp(Math.round(Math.max(headNativePx, 720)), 640, 1024);
    const headRoiSize = clamp(Math.round(Math.min(headRoiTarget, headNativePx * 1.25)), 384, 1024);

    const headRawCanvas = usedContrast
      ? (() => {
          const c = document.createElement('canvas');
          c.width = headRoiSize;
          c.height = headRoiSize;
          const cctx = c.getContext('2d');
          const cSrc = contrastCanvas ?? canvas;
          if (cctx) {
            cctx.imageSmoothingEnabled = true;
            cctx.imageSmoothingQuality = 'high';
            cctx.drawImage(
              cSrc,
              roiX0Norm * cSrc.width,
              roiY0Norm * cSrc.height,
              headSideNorm * cSrc.width,
              headSideNorm * cSrc.height,
              0,
              0,
              headRoiSize,
              headRoiSize
            );
          }
          return c;
        })()
      : src.cropNormalizedSquare(roiX0Norm, roiY0Norm, headSideNorm, headRoiSize);

    onProgress?.('正在原图无损裁剪头部 ROI 并执行 Wasm 锐化精修...');
    // Measure edge crispness of raw head slice to tune adaptive USM sharpening gently
    let headSharpAmount = 0.36;
    let headContrast = 1.10;
    try {
      const hCtx = headRawCanvas.getContext('2d', { willReadFrequently: true });
      if (hCtx) {
        const sample = hCtx.getImageData(0, 0, headRoiSize, headRoiSize).data;
        const crisp = estimateImageEdgeCrispness(sample, headRoiSize, headRoiSize);
        if (crisp < 8) {
          headSharpAmount = 0.54;
          headContrast = 1.16;
        } else if (crisp > 18) {
          headSharpAmount = 0.24;
          headContrast = 1.06;
        }
      }
    } catch {
      // keep defaults
    }

    const sharpHeadCanvas = document.createElement('canvas');
    sharpHeadCanvas.width = headRoiSize;
    sharpHeadCanvas.height = headRoiSize;
    const sCtx = sharpHeadCanvas.getContext('2d');
    let headDetectTarget = headRawCanvas;
    if (sCtx) {
      sCtx.drawImage(headRawCanvas, 0, 0);
      const { usedWasm } = enhanceCanvasWithWasmUsm(sharpHeadCanvas, {
        sharpAmount: headSharpAmount,
        localContrast: headContrast,
        noiseThreshold: 2,
      });
      usedWasmEnhance = usedWasmEnhance || usedWasm;
      headDetectTarget = sharpHeadCanvas;
    }

    let roiRes = tryDetect(headDetectTarget);
    if (!roiRes.faceLandmarks?.[0] && headDetectTarget !== headRawCanvas) {
      roiRes = tryDetect(headRawCanvas);
    }

    const roiLm = roiRes.faceLandmarks?.[0];
    if (roiLm && roiLm.length >= 468) {
      const mapped = roiLm.map((p) => ({
        x: roiX0Norm + p.x * headSideNorm,
        y: roiY0Norm + p.y * headSideNorm,
        z: p.z * headSideNorm,
      }));
      const refinedBounds = computeNormalizedFaceBounds(mapped);
      const centerShift = Math.hypot(
        refinedBounds.eyeMidX - baseBounds.eyeMidX,
        refinedBounds.eyeMidY - baseBounds.eyeMidY
      );
      const eyeSpanRatio = refinedBounds.eyeSpan / baseBounds.eyeSpan;
      if (centerShift < baseBounds.span * 0.20 && eyeSpanRatio >= 0.78 && eyeSpanRatio <= 1.28) {
        rawLm = mapped;
        if (roiRes.facialTransformationMatrixes?.[0]?.data) {
          matrixData = roiRes.facialTransformationMatrixes[0].data;
        }
        usedRoiRefine = true;
      }
    }
  }

  // Step 2B: Focused Eye+Brow+Nose-Bridge Expanded Crop (1.85x expansion of eye bounds)
  // directly from lossless high-res photo + Wasm USM for razor-sharp iris centers 468/473.
  const headBounds = computeNormalizedFaceBounds(rawLm);
  const eyeBox = computeEyeContextBox(rawLm);
  const eyeSideNorm = clamp(Math.max(eyeBox.span * 1.72, headBounds.span * 0.78), 0.14, 0.88);
  if (eyeSideNorm < headSideNorm * 0.92 && src.effectiveOrigWidth * eyeSideNorm >= 180) {
    const halfEye = eyeSideNorm * 0.5;
    const eyeX0 = clamp(eyeBox.cx - halfEye, 0, Math.max(0, 1 - eyeSideNorm));
    const eyeY0 = clamp(eyeBox.cy - halfEye * 0.84, 0, Math.max(0, 1 - eyeSideNorm));
    // Same 1.25x native upsample cap as the head ROI (floor 384).
    const eyeNativePx = src.effectiveOrigWidth * eyeSideNorm;
    const eyeRoiTarget = clamp(Math.round(Math.max(eyeNativePx, 640)), 512, 832);
    const eyeRoiSize = clamp(Math.round(Math.min(eyeRoiTarget, eyeNativePx * 1.25)), 384, 832);
    const eyeCanvas = src.cropNormalizedSquare(eyeX0, eyeY0, eyeSideNorm, eyeRoiSize);
    const { usedWasm } = enhanceCanvasWithWasmUsm(eyeCanvas, {
      sharpAmount: 0.50,
      localContrast: 1.15,
      noiseThreshold: 2,
    });
    usedWasmEnhance = usedWasmEnhance || usedWasm;

    const eyeRes = tryDetect(eyeCanvas);
    const eyeLm = eyeRes.faceLandmarks?.[0];
    if (eyeLm && eyeLm.length >= 478) {
      const mappedEye = eyeLm.map((p) => ({
        x: eyeX0 + p.x * eyeSideNorm,
        y: eyeY0 + p.y * eyeSideNorm,
        z: p.z * eyeSideNorm,
      }));
      const b2 = computeNormalizedFaceBounds(mappedEye);
      const midShift = Math.hypot(b2.eyeMidX - headBounds.eyeMidX, b2.eyeMidY - headBounds.eyeMidY);
      const spanRatio = b2.eyeSpan / headBounds.eyeSpan;
      const irisLShift =
        rawLm[468] && mappedEye[468]
          ? Math.hypot(mappedEye[468].x - rawLm[468].x, mappedEye[468].y - rawLm[468].y)
          : 0;
      const irisRShift =
        rawLm[473] && mappedEye[473]
          ? Math.hypot(mappedEye[473].x - rawLm[473].x, mappedEye[473].y - rawLm[473].y)
          : 0;

      if (
        midShift < headBounds.eyeSpan * 0.12 &&
        spanRatio >= 0.88 &&
        spanRatio <= 1.13 &&
        irisLShift < headBounds.eyeSpan * 0.18 &&
        irisRShift < headBounds.eyeSpan * 0.18
      ) {
        const merged = rawLm.slice();
        for (const idx of EYE_LIFT_LANDMARK_INDICES) {
          if (mappedEye[idx]) merged[idx] = mappedEye[idx];
        }
        rawLm = merged;
        usedEyeRoiRefine = true;
      }
    }
  }

  // Lite quality gate: flag (never reject) suspect geometry so summaries can
  // warn instead of silently baking a bad fit. Finite coords + inter-eye
  // distance vs face width in a plausible anatomical band.
  let lowConfidence: string | undefined;
  {
    const finalBounds = computeNormalizedFaceBounds(rawLm);
    const faceWidthNorm = finalBounds.maxX - finalBounds.minX;
    const eyeRatio = faceWidthNorm > 0 ? finalBounds.eyeSpan / faceWidthNorm : 0;
    const allFinite = rawLm
      .slice(0, 468)
      .every((p) => p && Number.isFinite(p.x) && Number.isFinite(p.y));
    if (!allFinite) {
      lowConfidence = '关键点坐标异常';
    } else if (!(eyeRatio >= 0.25 && eyeRatio <= 0.6)) {
      lowConfidence = `眼距/脸宽比 ${round2(eyeRatio)} 异常`;
    }
  }

  return {
    rawLm,
    matrixData,
    usedContrast,
    usedPadding,
    usedRotationDeg,
    usedRoiRefine,
    usedEyeRoiRefine,
    usedWasmEnhance,
    faceSpanRatio: round2(baseBounds.span),
    ...(lowConfidence ? { lowConfidence } : {}),
  };
}

/**
 * Fast eyes-only MediaPipe detection: extracts full 16-point eye contours,
 * 5-point upper eyelid dermis creases, and iris bounds for both eyes, and
 * enables `native-lid` mode without modifying head/mouth/brow/body anchors.
 */
export async function detectEyeContoursWithMediaPipe(
  source: MediaPipeSourceInput,
  baseLandmarks: FaceLandmarks,
  onProgress?: (msg: string) => void
): Promise<MediaPipeEyeFitResult> {
  const srcInfo = resolveMediaPipeSource(source);
  const faceLandmarker = await getOrCreateFaceLandmarker(onProgress);

  onProgress?.('正在两阶段高清裁剪并识别双眼 16 点轮廓与眼珠边界...');
  const best = detectBestFaceLandmarks(srcInfo, faceLandmarker, onProgress);

  if (!best) {
    throw new Error('未检测到清晰的双眼轮廓（卡通/动物头像请手动微调眼眶锚点）');
  }

  const eyes = extractPreciseEyeContours(best.rawLm);
  refineExtractedEyesFromSource(srcInfo, eyes);
  const updated = cloneLandmarks(baseLandmarks);
  applyExtractedEyesToLandmarks(updated, eyes, true);

  const leftContourCount = 8 + eyes.left.upperExtra.length + eyes.left.lowerExtra.length;
  const rightContourCount = 8 + eyes.right.upperExtra.length + eyes.right.lowerExtra.length;
  const leftHiddenCount = 3 + eyes.left.hiddenExtra.length;
  const rightHiddenCount = 3 + eyes.right.hiddenExtra.length;
  const tags: string[] = [];
  if (best.usedEyeRoiRefine) tags.push('眼部超清局部裁剪');
  else if (best.usedRoiRefine) tags.push('原图头部 ROI 精修');
  if (best.usedWasmEnhance) tags.push('Wasm 锐化');
  if (best.usedContrast) tags.push('暗光增强');
  const refineNote = tags.length > 0 ? ` · ${tags.join(' + ')}` : '';

  return {
    detected: true,
    landmarks: updated,
    leftContourCount,
    rightContourCount,
    leftHiddenCount,
    rightHiddenCount,
    summary: `已精准锁定双眼轮廓（左 ${leftContourCount} 点 / 右 ${rightContourCount} 点）及眼珠整体边界${refineNote} · 原眼直驱眨眼与视线已就绪`,
  };
}

/**
 * Eyebrow-only MediaPipe detection + HD source-pixel brow ridge refinement:
 * Extracts accurate 5-point brow splines (inner, midIn, peak, midOut, tail)
 * for both eyebrows without touching mouth/eye/head/body anchors, and
 * automatically activates realistic eyebrow-linked muscle micro-movement
 * (`speechProsodyMotion`, `subBrowMuscleDeform`, periocular/glabella tension).
 */
export async function detectBrowsWithMediaPipe(
  source: MediaPipeSourceInput,
  baseLandmarks: FaceLandmarks,
  onProgress?: (msg: string) => void
): Promise<MediaPipeBrowFitResult> {
  const srcInfo = resolveMediaPipeSource(source);
  const faceLandmarker = await getOrCreateFaceLandmarker(onProgress);

  onProgress?.('正在定位 478 点关键点并高精度扫描双眉轮廓...');
  const best = detectBestFaceLandmarks(srcInfo, faceLandmarker, onProgress);

  if (!best) {
    throw new Error('未检测到清晰的双眉轮廓（卡通/动物头像请手动微调眉形锚点）');
  }

  const eyes = extractPreciseEyeContours(best.rawLm);
  const brows = extractPreciseBrowContours(best.rawLm, eyes.swapEyes);
  onProgress?.('正在高清像素精修眉脊曲线并启用眉肌联动微动...');
  refineExtractedBrowsFromSource(srcInfo, brows, eyes);

  const updated = cloneLandmarks(baseLandmarks);
  applyExtractedBrowsToLandmarks(updated, brows, true);

  const leftPointCount = 3 + brows.left.extra.length;
  const rightPointCount = 3 + brows.right.extra.length;
  const tags: string[] = [];
  if (best.usedEyeRoiRefine) tags.push('眼眉超清 ROI 精修');
  else if (best.usedRoiRefine) tags.push('原图头部 ROI 精修');
  if (brows.pixelRefinedCount > 0) tags.push(`像素精修 ${brows.pixelRefinedCount}/10 点`);
  if (best.usedWasmEnhance) tags.push('Wasm 锐化');
  const note = tags.length > 0 ? ` · ${tags.join(' + ')}` : '';

  return {
    detected: true,
    landmarks: updated,
    leftPointCount,
    rightPointCount,
    estimatedThickness: brows.estimatedThickness,
    estimatedColorHex: brows.estimatedColorHex,
    pixelRefinedCount: brows.pixelRefinedCount,
    summary: `MediaPipe 已精准识别双眉（左 ${leftPointCount} 点 / 右 ${rightPointCount} 点）并已启用眉肌联动与眼神呼吸微动${note}`,
  };
}


// ---------------------------------------------------------------------------
// Mouth-only one-click multi-anchor fit.
// MediaPipe lip topology (478-pt FaceLandmarker):
//   outer upper 61-185-40-39-37-0-267-269-270-409-291
//   outer lower 61-146-91-181-84-17-314-405-321-375-291
//   inner upper 78-191-80-81-82-13-312-311-310-415-308
//   inner lower 78-95-88-178-87-14-317-402-318-324-308
// Corners/inner-corners/midpoints map to the named anchors, the remaining
// 6+6 outer and 8+8 inner points map to the *Extra arrays the renderer and
// anchor overlay already consume/drag. 40 distinct anchors total.
// ---------------------------------------------------------------------------
export const MOUTH_OUTER_UPPER_IDX = [61, 185, 40, 39, 37, 0, 267, 269, 270, 409, 291];
export const MOUTH_OUTER_LOWER_IDX = [61, 146, 91, 181, 84, 17, 314, 405, 321, 375, 291];
export const MOUTH_INNER_UPPER_IDX = [78, 191, 80, 81, 82, 13, 312, 311, 310, 415, 308];
export const MOUTH_INNER_LOWER_IDX = [78, 95, 88, 178, 87, 14, 317, 402, 318, 324, 308];

/**
 * Refine the outer vermilion border from real pixels.
 *
 * MediaPipe places the outer lip contour on a generic face-model guess. The
 * real lip edge is where the skin turns into vermilion, so we walk outwards
 * along the lip normal and look for the strongest red/green contrast (the
 * vermilion against the surrounding skin) inside a bounded search window.
 *
 * Only the outer contour moves: the inner wet line stays where the landmark
 * model put it, otherwise the lip would lose its thickness.
 */
function refineOuterLipEdges(
  raw: NormPt3[],
  pix: PixelBufferView
): NormPt3[] {
  const result = raw.slice();
  const step = 2;
  // Local normal per landmark pair: from the inner wet line towards the
  // outer vermilion border. Upper lip points up, lower lip points down.
  const normalOf = (outer: NormPt3, inner: NormPt3, sign: number) => {
    const dx = outer.x - inner.x;
    const dy = outer.y - inner.y;
    const span = Math.hypot(dx, dy) || 1;
    return { nx: (dx / span) * sign, ny: (dy / span) * sign };
  };
  for (const [outer, inner, sign] of [
    [MOUTH_OUTER_UPPER_IDX, MOUTH_INNER_UPPER_IDX, 1],
    [MOUTH_OUTER_LOWER_IDX, MOUTH_INNER_LOWER_IDX, 1],
  ] as const) {
    const shifts: number[] = [];
    for (let i = 0; i < outer.length; i++) {
      if (i === 0 || i === outer.length - 1) { shifts[i] = 0; continue; }
      const p = raw[outer[i]], q = raw[inner[i]];
      const { nx, ny } = normalOf(p, q, sign);
      // Lip thickness along the local normal, in 0..1000 units.
      const thickness = Math.abs((p.x - q.x) * nx + (p.y - q.y) * ny) * 1000;
      const limit = Math.min(35, thickness * 0.38);
      if (limit < step) { shifts[i] = 0; continue; }
      const sample = (s: number) =>
        samplePixelBilinearRgb(pix, p.x * 1000 + nx * s, p.y * 1000 + ny * s);
      let best = 12, shift = 0;
      for (let k = -Math.floor(limit / step); k <= Math.floor(limit / step); k++) {
        const s = k * step;
        const [ri, gi, bi] = sample(s - step);
        const [ro, go, bo] = sample(s + step);
        const redness = (ri - gi) - (ro - go);
        const brightness = (ro + 2 * go + bo - ri - 2 * gi - bi) / 4;
        const score = (redness + 0.45 * brightness) * (1 - 0.35 * (s / limit) ** 2);
        if (score > best && redness > 4) { best = score; shift = s; }
      }
      shifts[i] = shift;
    }
    for (let i = 1; i < outer.length - 1; i++) {
      const s = shifts[i];
      if (!s) continue;
      // Require the neighbouring points to agree in direction, otherwise the
      // border is noisy and we keep the landmark model position.
      if (s * shifts[i - 1] <= 0 && s * shifts[i + 1] <= 0) continue;
      const p = raw[outer[i]];
      const { nx, ny } = normalOf(p, raw[inner[i]], sign);
      const adjust = Math.sign(s) * 0.0008;
      result[outer[i]] = { ...p, x: p.x + nx * adjust, y: p.y + ny * adjust };
    }
  }
  return result;
}

/**
 * Refine the mouth landmarks against the original pixels, then hand the
 * refined set to the anchor extractor. Falls back to the raw landmarks when
 * the source crop is unavailable or too small to sample.
 */
function refineMouthFromSource(src: ResolvedMediaPipeSource, raw: NormPt3[]): NormPt3[] {
  const a = raw[61], b = raw[291];
  const width = Math.hypot(b.x - a.x, b.y - a.y);
  if (width * src.effectiveOrigWidth < 48) return raw;
  const side = Math.min(1, width * 1.6);
  const x = clamp((a.x + b.x - side) / 2, 0, 1 - side);
  const y = clamp((a.y + b.y - side) / 2, 0, 1 - side);
  const crop = src.cropNormalizedSquare(x, y, side, Math.min(512, Math.round(side * src.effectiveOrigWidth)));
  const pixels = readCanvasPixels(crop, x * 1000, y * 1000, side * 1000);
  return pixels ? refineOuterLipEdges(raw, pixels) : raw;
}

export interface ExtractedMouthAnchors {
  mouthLeft: Point2D; mouthRight: Point2D;
  innerCornerLeft: Point2D; innerCornerRight: Point2D;
  upperLip: Point2D; lowerLip: Point2D;
  upperLipLeft: Point2D; upperLipRight: Point2D;
  lowerLipLeft: Point2D; lowerLipRight: Point2D;
  upperLipExtra: Point2D[]; lowerLipExtra: Point2D[];
  upperInnerLip: Point2D; lowerInnerLip: Point2D;
  upperInnerLipExtra: Point2D[]; lowerInnerLipExtra: Point2D[];
  mouthOpenCenter: Point2D;
  anchorCount: number;
  qualityNotes: string[];
}

/** Pure mapping raw MediaPipe landmarks -> mouth multi-anchor set (0..1000). */
export function extractMouthAnchorsFromRaw(rawLm: NormPt3[]): ExtractedMouthAnchors {
  const need = [...MOUTH_OUTER_UPPER_IDX, ...MOUTH_OUTER_LOWER_IDX,
    ...MOUTH_INNER_UPPER_IDX, ...MOUTH_INNER_LOWER_IDX];
  for (const idx of need) {
    const p = rawLm[idx];
    if (!p || !Number.isFinite(p.x) || !Number.isFinite(p.y)) {
      throw new Error('嘴巴关键点不完整，请换一张正面清晰的照片重试');
    }
  }
  // Head-local u axis from the eye line so left/right ordering survives tilt
  // and mirrored photos.
  const eyeL = avgNormPt(rawLm[33], rawLm[133], rawLm[468]);
  const eyeR = avgNormPt(rawLm[263], rawLm[362], rawLm[473]);
  let tilt = Math.atan2(eyeR.y - eyeL.y, eyeR.x - eyeL.x);
  // Normalize axis direction viewer-left -> viewer-right (mirrored photos
  // flip the raw eye-index axis by ~180deg; anchors are viewer-sided).
  if (tilt > Math.PI / 2) tilt -= Math.PI;
  if (tilt < -Math.PI / 2) tilt += Math.PI;
  const cosT = Math.cos(tilt), sinT = Math.sin(tilt);
  const uOf = (pt: Point2D) => pt.x * cosT + pt.y * sinT;
  const vOf = (pt: Point2D) => -pt.x * sinT + pt.y * cosT;
  const orderPair = (a: Point2D, b: Point2D): [Point2D, Point2D] =>
    uOf(a) <= uOf(b) ? [a, b] : [b, a];
  const sorted = (idxs: number[]) =>
    idxs.map((i) => toPt(rawLm[i])).sort((a, b) => uOf(a) - uOf(b));

  const [mouthLeft, mouthRight] = orderPair(toPt(rawLm[61]), toPt(rawLm[291]));
  const [innerCornerLeft, innerCornerRight] = orderPair(toPt(rawLm[78]), toPt(rawLm[308]));
  const upperLip = toPt(rawLm[0]);
  const lowerLip = toPt(rawLm[17]);
  const [upperLipLeft, upperLipRight] = orderPair(toPt(rawLm[37]), toPt(rawLm[267]));
  const [lowerLipLeft, lowerLipRight] = orderPair(toPt(rawLm[84]), toPt(rawLm[314]));
  const upperLipExtra = sorted([185, 40, 39, 269, 270, 409]);
  const lowerLipExtra = sorted([146, 91, 181, 405, 321, 375]);
  const upperInnerLipExtra = sorted([191, 80, 81, 82, 312, 311, 310, 415]);
  const lowerInnerLipExtra = sorted([95, 88, 178, 87, 317, 402, 318, 324]);

  let upperInnerLip = toPt(rawLm[13]);
  let lowerInnerLip = toPt(rawLm[14]);
  if (vOf(upperInnerLip) > vOf(lowerInnerLip)) {
    const mid = {
      x: round1((upperInnerLip.x + lowerInnerLip.x) * 0.5),
      y: round1((upperInnerLip.y + lowerInnerLip.y) * 0.5),
    };
    upperInnerLip = mid;
    lowerInnerLip = { ...mid };
  }
  const mouthOpenCenter = {
    x: round1((upperInnerLip.x + lowerInnerLip.x) * 0.5),
    y: round1((upperInnerLip.y + lowerInnerLip.y) * 0.5),
  };

  // Quality gate: flag, never silently bake suspect geometry.
  const qualityNotes: string[] = [];
  const mouthW = Math.hypot(mouthRight.x - mouthLeft.x, mouthRight.y - mouthLeft.y);
  const eyeSpan = Math.hypot((eyeR.x - eyeL.x) * 1000, (eyeR.y - eyeL.y) * 1000);
  if (mouthW < 24) qualityNotes.push('嘴巴在画面中太小，锚点精度有限');
  if (eyeSpan > 0 && (mouthW / eyeSpan < 0.45 || mouthW / eyeSpan > 1.6)) {
    qualityNotes.push(`嘴宽/眼距比 ${round2(mouthW / eyeSpan)} 异常，请检查锚点`);
  }
  const innerW = Math.hypot(innerCornerRight.x - innerCornerLeft.x, innerCornerRight.y - innerCornerLeft.y);
  if (mouthW > 0 && innerW / mouthW > 0.98) qualityNotes.push('内唇宽度接近外唇，可能张口过大或识别偏差');
  const midU = uOf(upperLip);
  const cornerMidU = (uOf(mouthLeft) + uOf(mouthRight)) * 0.5;
  if (mouthW > 0 && Math.abs(midU - cornerMidU) / mouthW > 0.22) {
    qualityNotes.push('唇峰明显偏离嘴角中点（侧脸或歪头），请逐点核对');
  }
  const outerTopV = Math.min(vOf(upperLip), vOf(mouthLeft), vOf(mouthRight));
  const outerBotV = Math.max(vOf(lowerLip), vOf(mouthLeft), vOf(mouthRight));
  const innerPts = [upperInnerLip, lowerInnerLip, ...upperInnerLipExtra, ...lowerInnerLipExtra];
  if (innerPts.some((pt) => vOf(pt) < outerTopV - mouthW * 0.08 || vOf(pt) > outerBotV + mouthW * 0.08)) {
    qualityNotes.push('部分内唇点落在外唇范围外，请拖动修正');
  }

  const anchorCount =
    2 + 2 + 2 + 4 + upperLipExtra.length + lowerLipExtra.length +
    2 + upperInnerLipExtra.length + lowerInnerLipExtra.length; // + derived mouthOpenCenter, not counted
  return {
    mouthLeft, mouthRight, innerCornerLeft, innerCornerRight,
    upperLip, lowerLip, upperLipLeft, upperLipRight, lowerLipLeft, lowerLipRight,
    upperLipExtra, lowerLipExtra, upperInnerLip, lowerInnerLip,
    upperInnerLipExtra, lowerInnerLipExtra, mouthOpenCenter,
    anchorCount, qualityNotes,
  };
}

export function applyMouthAnchorsToLandmarks(
  base: FaceLandmarks,
  m: ExtractedMouthAnchors
): FaceLandmarks {
  const updated = cloneLandmarks(base);
  updated.mouthLeft = m.mouthLeft;
  updated.mouthRight = m.mouthRight;
  updated.innerCornerLeft = m.innerCornerLeft;
  updated.innerCornerRight = m.innerCornerRight;
  updated.upperLip = m.upperLip;
  updated.lowerLip = m.lowerLip;
  updated.upperLipLeft = m.upperLipLeft;
  updated.upperLipRight = m.upperLipRight;
  updated.lowerLipLeft = m.lowerLipLeft;
  updated.lowerLipRight = m.lowerLipRight;
  updated.upperLipExtra = m.upperLipExtra;
  updated.lowerLipExtra = m.lowerLipExtra;
  updated.upperInnerLip = m.upperInnerLip;
  updated.lowerInnerLip = m.lowerInnerLip;
  updated.upperInnerLipExtra = m.upperInnerLipExtra;
  updated.lowerInnerLipExtra = m.lowerInnerLipExtra;
  updated.mouthOpenCenter = m.mouthOpenCenter;
  return updated;
}

/**
 * Mouth-only one-click MediaPipe fit: writes the full 40-anchor mouth set
 * (outer vermilion border + inner wet line) without touching eyes/brows/
 * head/body anchors. Undo is the caller's pushUndoSnapshot.
 */
export async function detectMouthWithMediaPipe(
  source: MediaPipeSourceInput,
  baseLandmarks: FaceLandmarks,
  onProgress?: (msg: string) => void
): Promise<MediaPipeMouthFitResult> {
  const srcInfo = resolveMediaPipeSource(source);
  const faceLandmarker = await getOrCreateFaceLandmarker(onProgress);
  onProgress?.('正在识别嘴巴全部锚点（外唇 20 点 + 内唇 20 点）...');
  const best = detectBestFaceLandmarks(srcInfo, faceLandmarker, onProgress);
  if (!best) {
    throw new Error('未检测到清晰的人脸嘴巴（卡通/动物头像请手动拖动嘴巴锚点；多人照片请裁剪到单人）');
  }
  const mouth = extractMouthAnchorsFromRaw(refineMouthFromSource(srcInfo, best.rawLm));
  const qualityNotes = [...mouth.qualityNotes];
  if (best.lowConfidence) qualityNotes.push(`人脸置信度偏低：${best.lowConfidence}`);
  const updated = applyMouthAnchorsToLandmarks(baseLandmarks, mouth);
  const tags: string[] = [];
  if (best.usedRoiRefine) tags.push('原图头部 ROI 精修');
  if (best.usedWasmEnhance) tags.push('Wasm 锐化');
  if (best.usedContrast) tags.push('暗光增强');
  const note = tags.length ? ` · ${tags.join(' + ')}` : '';
  const warn = qualityNotes.length ? ` · ⚠ ${qualityNotes.join('；')}` : '';
  return {
    detected: true,
    landmarks: updated,
    anchorCount: mouth.anchorCount,
    outerCount: 20,
    innerCount: 20,
    quality: qualityNotes.length ? 'warn' : 'good',
    qualityNotes,
    summary: `MediaPipe 已一键锚定整个嘴巴 ${mouth.anchorCount} 点（外唇唇红缘/丘比特弓 20 点 + 内唇湿线 20 点）${note}${warn} · 已放大到嘴部，可逐点拖动微调，撤销可恢复`,
  };
}

/**
 * Whole-eyeball detection: uses eye aperture contours + direct non-sclera pixel
 * segmentation ("除了眼白之外的，都是眼珠的整体") so colored iris + inner pupil
 * move rigidly together inside the true eye-white socket.
 * Falls back cleanly to existing manual eye contours when MediaPipe cannot detect
 * a stylized/anime face.
 */
export async function detectPupilsWithMediaPipe(
  source: MediaPipeSourceInput,
  baseLandmarks: FaceLandmarks,
  onProgress?: (msg: string) => void
): Promise<MediaPipePupilFitResult> {
  const srcInfo = resolveMediaPipeSource(source);
  const fullBase = resolveFullLandmarks(baseLandmarks);

  let best: BestFaceDetection | null = null;
  try {
    const faceLandmarker = await getOrCreateFaceLandmarker(onProgress);
    onProgress?.('正在原图局部高精裁剪并执行眼珠识别...');
    best = detectBestFaceLandmarks(srcInfo, faceLandmarker, onProgress);
  } catch {
    best = null;
  }
  const rawLm = best?.rawLm;

  const hasExistingContours = Boolean(
    baseLandmarks.leftEyeContourActive && baseLandmarks.rightEyeContourActive
  );

  if ((!rawLm || rawLm.length < 468) && !hasExistingContours) {
    throw new Error('未检测到清晰的眼珠轮廓（请先用绿线勾勒眼眶，或确保双眼睁开清晰）');
  }

  const updated = cloneLandmarks(baseLandmarks);

  let leftAp: EyeballApertureContour;
  let rightAp: EyeballApertureContour;

  if (rawLm && rawLm.length >= 468) {
    const eyes = extractPreciseEyeContours(rawLm);
    // If the user already carefully placed/adjusted green eye contours on THIS eye, honor those exact apertures;
    // otherwise use the freshly detected MediaPipe eye apertures.
    const reuseLeft =
      baseLandmarks.leftEyeContourActive &&
      Math.hypot(
        (fullBase.leftEyeInner.x + fullBase.leftEyeOuter.x) * 0.5 -
          (eyes.left.inner.x + eyes.left.outer.x) * 0.5,
        (fullBase.leftEyeInner.y + fullBase.leftEyeOuter.y) * 0.5 -
          (eyes.left.inner.y + eyes.left.outer.y) * 0.5
      ) <
        eyes.left.eyeWidth * 0.35;
    const reuseRight =
      baseLandmarks.rightEyeContourActive &&
      Math.hypot(
        (fullBase.rightEyeInner.x + fullBase.rightEyeOuter.x) * 0.5 -
          (eyes.right.inner.x + eyes.right.outer.x) * 0.5,
        (fullBase.rightEyeInner.y + fullBase.rightEyeOuter.y) * 0.5 -
          (eyes.right.inner.y + eyes.right.outer.y) * 0.5
      ) <
        eyes.right.eyeWidth * 0.35;

    leftAp = reuseLeft
      ? {
          inner: fullBase.leftEyeInner,
          outer: fullBase.leftEyeOuter,
          top: fullBase.leftEyeTop,
          bottom: fullBase.leftEyeBottom,
          upperQ1: fullBase.leftUpperLidQ1,
          upperQ2: fullBase.leftUpperLidQ2,
          lowerQ1: fullBase.leftLowerLidQ1,
          lowerQ2: fullBase.leftLowerLidQ2,
          upperExtra: fullBase.leftUpperLidExtra,
          lowerExtra: fullBase.leftLowerLidExtra,
          center: eyes.left.center,
          irisLeft: eyes.left.irisLeft,
          irisRight: eyes.left.irisRight,
          irisTop: eyes.left.irisTop,
          irisBottom: eyes.left.irisBottom,
        }
      : eyes.left;

    rightAp = reuseRight
      ? {
          inner: fullBase.rightEyeInner,
          outer: fullBase.rightEyeOuter,
          top: fullBase.rightEyeTop,
          bottom: fullBase.rightEyeBottom,
          upperQ1: fullBase.rightUpperLidQ1,
          upperQ2: fullBase.rightUpperLidQ2,
          lowerQ1: fullBase.rightLowerLidQ1,
          lowerQ2: fullBase.rightLowerLidQ2,
          upperExtra: fullBase.rightUpperLidExtra,
          lowerExtra: fullBase.rightLowerLidExtra,
          center: eyes.right.center,
          irisLeft: eyes.right.irisLeft,
          irisRight: eyes.right.irisRight,
          irisTop: eyes.right.irisTop,
          irisBottom: eyes.right.irisBottom,
        }
      : eyes.right;
  } else {
    leftAp = {
      inner: fullBase.leftEyeInner,
      outer: fullBase.leftEyeOuter,
      top: fullBase.leftEyeTop,
      bottom: fullBase.leftEyeBottom,
      upperQ1: fullBase.leftUpperLidQ1,
      upperQ2: fullBase.leftUpperLidQ2,
      lowerQ1: fullBase.leftLowerLidQ1,
      lowerQ2: fullBase.leftLowerLidQ2,
      upperExtra: fullBase.leftUpperLidExtra,
      lowerExtra: fullBase.leftLowerLidExtra,
      center: fullBase.leftEye,
      irisLeft: fullBase.leftIrisLeft,
      irisRight: fullBase.leftIrisRight,
      irisTop: fullBase.leftIrisTop,
      irisBottom: fullBase.leftIrisBottom,
    };
    rightAp = {
      inner: fullBase.rightEyeInner,
      outer: fullBase.rightEyeOuter,
      top: fullBase.rightEyeTop,
      bottom: fullBase.rightEyeBottom,
      upperQ1: fullBase.rightUpperLidQ1,
      upperQ2: fullBase.rightUpperLidQ2,
      lowerQ1: fullBase.rightLowerLidQ1,
      lowerQ2: fullBase.rightLowerLidQ2,
      upperExtra: fullBase.rightUpperLidExtra,
      lowerExtra: fullBase.rightLowerLidExtra,
      center: fullBase.rightEye,
      irisLeft: fullBase.rightIrisLeft,
      irisRight: fullBase.rightIrisRight,
      irisTop: fullBase.rightIrisTop,
      irisBottom: fullBase.rightIrisBottom,
    };
  }

  onProgress?.('正在从高清原图切片逐眼执行 Wasm 锐化与亚像素虹膜分割...');
  const leftRefined = refineEyeBoundsWithHighResCrop(srcInfo, leftAp);
  const rightRefined = refineEyeBoundsWithHighResCrop(srcInfo, rightAp);

  const leftRes = leftRefined ?? {
    center: leftAp.center,
    irisLeft: leftAp.irisLeft,
    irisRight: leftAp.irisRight,
    irisTop: leftAp.irisTop,
    irisBottom: leftAp.irisBottom,
  };
  const rightRes = rightRefined ?? {
    center: rightAp.center,
    irisLeft: rightAp.irisLeft,
    irisRight: rightAp.irisRight,
    irisTop: rightAp.irisTop,
    irisBottom: rightAp.irisBottom,
  };

  delete updated.eyeIrisMaskDataUrl;
  delete updated.eyeIrisMaskEnabled;

  updated.leftEye = leftRes.center;
  updated.leftIrisTop = leftRes.irisTop;
  updated.leftIrisBottom = leftRes.irisBottom;
  updated.leftIrisLeft = leftRes.irisLeft;
  updated.leftIrisRight = leftRes.irisRight;
  updated.leftIrisContourActive = true;
  updated.leftEyeConfig = {
    ...DEFAULT_EYE_CUSTOM_CONFIG,
    ...(updated.leftEyeConfig ?? {}),
    eyeRenderMode: 'native-lid',
    pupilOffsetX: 0,
    pupilOffsetY: 0,
  };

  updated.rightEye = rightRes.center;
  updated.rightIrisTop = rightRes.irisTop;
  updated.rightIrisBottom = rightRes.irisBottom;
  updated.rightIrisLeft = rightRes.irisLeft;
  updated.rightIrisRight = rightRes.irisRight;
  updated.rightIrisContourActive = true;
  updated.rightEyeConfig = {
    ...DEFAULT_EYE_CUSTOM_CONFIG,
    ...(updated.rightEyeConfig ?? {}),
    eyeRenderMode: 'native-lid',
    pupilOffsetX: 0,
    pupilOffsetY: 0,
  };

  const leftRx = Math.hypot(leftRes.irisRight.x - leftRes.irisLeft.x, leftRes.irisRight.y - leftRes.irisLeft.y) * 0.5;
  const rightRx = Math.hypot(rightRes.irisRight.x - rightRes.irisLeft.x, rightRes.irisRight.y - rightRes.irisLeft.y) * 0.5;
  const refineTags: string[] = [];
  if (best?.usedEyeRoiRefine) refineTags.push('眼部超清 ROI');
  else if (best?.usedRoiRefine) refineTags.push('头部 ROI 精修');
  if (best?.usedWasmEnhance) refineTags.push('Wasm 锐化');
  const refineNote = refineTags.length > 0 ? ` · ${refineTags.join(' + ')}` : '';

  return {
    detected: true,
    landmarks: updated,
    leftCenter: leftRes.center,
    rightCenter: rightRes.center,
    leftRadiusNorm: round2(leftRx / 1000),
    rightRadiusNorm: round2(rightRx / 1000),
    summary: `已通过原图高清切片精准框定眼珠（左 (${leftRes.center.x}, ${leftRes.center.y}) · 右 (${rightRes.center.x}, ${rightRes.center.y})）${refineNote}`,
  };
}

/**
 * Extract accurate yaw & pitch degrees from MediaPipe 4x4 column-major facial
 * transformation matrix when available, cross-checked against nose/cheek/chin geometry.
 * Convention (matches mouthConfig.ts):
 *   yawDeg:   - = facing viewer-left, + = facing viewer-right
 *   pitchDeg: - = looking down,       + = looking up
 */
function estimateHeadPoseDeg(
  lm: NormPt3[],
  matrixData?: Float32Array | number[]
): { yawDeg: number; pitchDeg: number } {
  // Geometric yaw fallback from nose tip vs cheek chord
  let geoYawDeg = 0;
  const nose = lm[1];
  const cheekL = lm[234];
  const cheekR = lm[454];
  if (nose && cheekL && cheekR) {
    const span = Math.max(1e-4, Math.hypot(cheekR.x - cheekL.x, cheekR.y - cheekL.y));
    const midX = (cheekL.x + cheekR.x) * 0.5;
    const ratio = clamp((nose.x - midX) / (span * 0.5), -0.95, 0.95);
    geoYawDeg = (Math.asin(ratio) * 180) / Math.PI;
  }

  // Geometric pitch fallback from nose/mouth/chin proportion
  let geoPitchDeg = 0;
  const fore = lm[10];
  const chin = lm[152];
  if (nose && fore && chin) {
    const upper = Math.max(1e-4, Math.hypot(nose.x - fore.x, nose.y - fore.y));
    const lower = Math.max(1e-4, Math.hypot(chin.x - nose.x, chin.y - nose.y));
    const ratio = lower / upper; // neutral ~0.78; looking up makes lower visually larger
    geoPitchDeg = clamp((ratio - 0.80) * 42, -32, 32);
  }

  if (matrixData && matrixData.length >= 16) {
    // Column-major 4x4 rotation matrix: forward Z axis column is [m8, m9, m10]
    const zx = matrixData[8];
    const zy = matrixData[9];
    const zz = matrixData[10];
    const rawMatYaw = (Math.atan2(zx, zz) * 180) / Math.PI;
    const rawMatPitch = (Math.atan2(zy, Math.hypot(zx, zz)) * 180) / Math.PI;

    let yawDeg = geoYawDeg;
    if (Number.isFinite(rawMatYaw)) {
      // Cross-check matrix yaw sign against nose asymmetry (blend gently if wildly inconsistent)
      const sameSign = rawMatYaw * geoYawDeg >= -12 || Math.abs(geoYawDeg) < 4;
      yawDeg = sameSign ? rawMatYaw : rawMatYaw * 0.35 + geoYawDeg * 0.65;
    }

    let pitchDeg = geoPitchDeg;
    if (Number.isFinite(rawMatPitch)) {
      pitchDeg = rawMatPitch * 0.85 + geoPitchDeg * 0.15;
    }

    return {
      yawDeg: round1(clamp(yawDeg, -65, 65)),
      pitchDeg: Math.abs(pitchDeg) < 2.5 ? 0 : round1(clamp(pitchDeg, -35, 35)),
    };
  }

  return {
    yawDeg: round1(clamp(geoYawDeg, -65, 65)),
    pitchDeg: Math.abs(geoPitchDeg) < 3 ? 0 : round1(clamp(geoPitchDeg, -35, 35)),
  };
}

/**
 * Scanline rasterize the 36-point face oval polygon into a binary mask buffer
 * so shadowed cheeks, beards, sunglasses, or lenses never leave holes in the 3D head mask.
 */
function rasterizePolygonIntoMask(
  mask: Uint8Array,
  size: number,
  polyNorm: Point2D[]
): void {
  const n = polyNorm.length;
  if (n < 3) return;
  let minY = size - 1;
  let maxY = 0;
  const px = new Float32Array(n);
  const py = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    px[i] = (polyNorm[i].x / 1000) * size;
    py[i] = (polyNorm[i].y / 1000) * size;
    if (py[i] < minY) minY = Math.floor(py[i]);
    if (py[i] > maxY) maxY = Math.ceil(py[i]);
  }
  minY = Math.max(0, minY);
  maxY = Math.min(size - 1, maxY);
  const xs: number[] = [];
  for (let y = minY; y <= maxY; y++) {
    const sy = y + 0.5;
    xs.length = 0;
    for (let i = 0, j = n - 1; i < n; j = i++) {
      const y0 = py[i];
      const y1 = py[j];
      if ((y0 <= sy && y1 > sy) || (y1 <= sy && y0 > sy)) {
        const t = (sy - y0) / (y1 - y0);
        xs.push(px[i] + t * (px[j] - px[i]));
      }
    }
    xs.sort((a, b) => a - b);
    for (let k = 0; k + 1 < xs.length; k += 2) {
      const xStart = Math.max(0, Math.floor(xs[k]));
      const xEnd = Math.min(size - 1, Math.ceil(xs[k + 1]));
      const row = y * size;
      for (let x = xStart; x <= xEnd; x++) {
        mask[row + x] = 1;
      }
    }
  }
}

/**
 * Keep only candidate head/hair/accessory mask pixels connected to the core face oval
 * (removes stray background hands, second people, or noise speckles).
 */
function filterConnectedToSeeds(
  allowed: Uint8Array,
  seed: Uint8Array,
  size: number
): Uint8Array {
  const total = size * size;
  const visited = new Uint8Array(total);
  const queue = new Int32Array(total);
  let head = 0;
  let tail = 0;
  for (let i = 0; i < total; i++) {
    if (seed[i]) {
      visited[i] = 1;
      queue[tail++] = i;
    }
  }
  while (head < tail) {
    const idx = queue[head++];
    const x = idx % size;
    const y = (idx - x) / size;
    if (x > 0) {
      const n = idx - 1;
      if (!visited[n] && allowed[n]) { visited[n] = 1; queue[tail++] = n; }
    }
    if (x + 1 < size) {
      const n = idx + 1;
      if (!visited[n] && allowed[n]) { visited[n] = 1; queue[tail++] = n; }
    }
    if (y > 0) {
      const n = idx - size;
      if (!visited[n] && allowed[n]) { visited[n] = 1; queue[tail++] = n; }
    }
    if (y + 1 < size) {
      const n = idx + size;
      if (!visited[n] && allowed[n]) { visited[n] = 1; queue[tail++] = n; }
    }
  }
  return visited;
}

/**
 * Single fast 3x3 morphological closing (dilate then erode) to seal tiny pinholes
 * between hair strands, glasses frames, and ears.
 */
function morphClose3x3(src: Uint8Array, size: number): Uint8Array {
  const total = size * size;
  const dil = new Uint8Array(total);
  for (let y = 0; y < size; y++) {
    const row = y * size;
    for (let x = 0; x < size; x++) {
      let on = 0;
      for (let dy = -1; dy <= 1 && !on; dy++) {
        const ny = y + dy;
        if (ny < 0 || ny >= size) continue;
        const nrow = ny * size;
        for (let dx = -1; dx <= 1; dx++) {
          const nx = x + dx;
          if (nx >= 0 && nx < size && src[nrow + nx]) {
            on = 1;
            break;
          }
        }
      }
      dil[row + x] = on;
    }
  }
  const out = new Uint8Array(total);
  for (let y = 0; y < size; y++) {
    const row = y * size;
    for (let x = 0; x < size; x++) {
      let all = 1;
      for (let dy = -1; dy <= 1 && all; dy++) {
        const ny = y + dy;
        if (ny < 0 || ny >= size) { all = 0; break; }
        const nrow = ny * size;
        for (let dx = -1; dx <= 1; dx++) {
          const nx = x + dx;
          if (nx < 0 || nx >= size || !dil[nrow + nx]) {
            all = 0;
            break;
          }
        }
      }
      out[row + x] = all;
    }
  }
  return out;
}

/**
 * Remove 1px staircase teeth / fill 1px notches left by nearest-neighbour
 * upsampling the 256px category mask to the 512px bake grid. A set pixel
 * with <=2 set neighbours is a tooth tip; an unset pixel with >=7 set
 * neighbours is a notch. Two passes; genuine hair strands (long, >=3
 * neighbours along their length) survive.
 */
function despikeMask(src: Uint8Array, size: number): Uint8Array {
  let cur = src;
  for (let pass = 0; pass < 2; pass++) {
    const out = new Uint8Array(cur);
    for (let y = 0; y < size; y++) {
      const row = y * size;
      for (let x = 0; x < size; x++) {
        let n = 0;
        for (let dy = -1; dy <= 1; dy++) {
          const ny = y + dy;
          if (ny < 0 || ny >= size) continue;
          const nrow = ny * size;
          for (let dx = -1; dx <= 1; dx++) {
            if (dx === 0 && dy === 0) continue;
            const nx = x + dx;
            if (nx >= 0 && nx < size && cur[nrow + nx]) n++;
          }
        }
        const idx = row + x;
        if (cur[idx] && n <= 2) out[idx] = 0;
        else if (!cur[idx] && n >= 7) out[idx] = 1;
      }
    }
    cur = out;
  }
  return cur;
}

interface ResolvedMediaPipeSource {
  coarseCanvas: HTMLCanvasElement;
  effectiveOrigWidth: number;
  cropNormalizedSquare: (
    rx0: number,
    ry0: number,
    sideNorm: number,
    targetSize: number
  ) => HTMLCanvasElement;
}

/**
 * Resolve input (preview canvas, HTMLImageElement, or { canvas, sourceImage, crop })
 * into a Stage-1 canvas (<=1024px) plus a lossless high-resolution normalized ROI
 * cropper that reads directly from original unscaled pixels when available.
 */
function resolveMediaPipeSource(source: MediaPipeSourceInput): ResolvedMediaPipeSource {
  if (source instanceof HTMLCanvasElement) {
    const borderColor = sampleBorderMeanColor(source);
    return {
      coarseCanvas: source,
      effectiveOrigWidth: source.width,
      cropNormalizedSquare: (rx0, ry0, sideNorm, targetSize) => {
        const out = document.createElement('canvas');
        out.width = targetSize;
        out.height = targetSize;
        const ctx = out.getContext('2d');
        if (!ctx) return source;
        ctx.fillStyle = borderColor;
        ctx.fillRect(0, 0, targetSize, targetSize);
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';
        const ix0 = Math.max(0, rx0);
        const iy0 = Math.max(0, ry0);
        const ix1 = Math.min(1, rx0 + sideNorm);
        const iy1 = Math.min(1, ry0 + sideNorm);
        if (ix1 > ix0 && iy1 > iy0) {
          const dx = ((ix0 - rx0) / sideNorm) * targetSize;
          const dy = ((iy0 - ry0) / sideNorm) * targetSize;
          const dw = ((ix1 - ix0) / sideNorm) * targetSize;
          const dh = ((iy1 - iy0) / sideNorm) * targetSize;
          ctx.drawImage(
            source,
            ix0 * source.width,
            iy0 * source.height,
            (ix1 - ix0) * source.width,
            (iy1 - iy0) * source.height,
            dx,
            dy,
            dw,
            dh
          );
        }
        return out;
      },
    };
  }

  let baseCanvas: HTMLCanvasElement;
  let srcImg: HTMLImageElement | undefined;
  let crop: { sx: number; sy: number; sw: number; sh: number };

  if (source instanceof HTMLImageElement) {
    const nw = source.naturalWidth || 512;
    const nh = source.naturalHeight || 512;
    const side = Math.min(nw, nh);
    crop = {
      sx: nw > nh ? (nw - side) * 0.5 : 0,
      sy: nh > nw ? Math.max(0, (nh - side) * 0.25) : 0,
      sw: side,
      sh: side,
    };
    srcImg = source;
    const coarseSize = clamp(Math.round(side), 256, 1024);
    baseCanvas = document.createElement('canvas');
    baseCanvas.width = coarseSize;
    baseCanvas.height = coarseSize;
    const ctx = baseCanvas.getContext('2d');
    if (ctx) {
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(source, crop.sx, crop.sy, crop.sw, crop.sh, 0, 0, coarseSize, coarseSize);
    }
  } else {
    srcImg = source.sourceImage;
    const nw = srcImg?.naturalWidth || source.canvas.width;
    const nh = srcImg?.naturalHeight || source.canvas.height;
    const fallbackSide = Math.min(nw, nh);
    crop = source.crop ?? {
      sx: nw > nh ? (nw - fallbackSide) * 0.5 : 0,
      sy: nh > nw ? Math.max(0, (nh - fallbackSide) * 0.25) : 0,
      sw: fallbackSide,
      sh: fallbackSide,
    };
    if (srcImg && crop.sw > source.canvas.width * 1.08) {
      const coarseSize = clamp(Math.round(crop.sw), source.canvas.width, 1024);
      baseCanvas = document.createElement('canvas');
      baseCanvas.width = coarseSize;
      baseCanvas.height = coarseSize;
      const ctx = baseCanvas.getContext('2d');
      if (ctx) {
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(srcImg, crop.sx, crop.sy, crop.sw, crop.sh, 0, 0, coarseSize, coarseSize);
      } else {
        baseCanvas = source.canvas;
      }
    } else {
      baseCanvas = source.canvas;
    }
  }

  const borderColor = sampleBorderMeanColor(baseCanvas);
  const effectiveOrigWidth = srcImg ? Math.max(baseCanvas.width, crop.sw) : baseCanvas.width;

  return {
    coarseCanvas: baseCanvas,
    effectiveOrigWidth,
    cropNormalizedSquare: (rx0, ry0, sideNorm, targetSize) => {
      const out = document.createElement('canvas');
      out.width = targetSize;
      out.height = targetSize;
      const ctx = out.getContext('2d');
      if (!ctx) return baseCanvas;
      ctx.fillStyle = borderColor;
      ctx.fillRect(0, 0, targetSize, targetSize);
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      const ix0 = Math.max(0, rx0);
      const iy0 = Math.max(0, ry0);
      const ix1 = Math.min(1, rx0 + sideNorm);
      const iy1 = Math.min(1, ry0 + sideNorm);
      if (ix1 > ix0 && iy1 > iy0) {
        const dx = ((ix0 - rx0) / sideNorm) * targetSize;
        const dy = ((iy0 - ry0) / sideNorm) * targetSize;
        const dw = ((ix1 - ix0) / sideNorm) * targetSize;
        const dh = ((iy1 - iy0) / sideNorm) * targetSize;
        if (srcImg && (srcImg.naturalWidth || 0) > 0) {
          ctx.drawImage(
            srcImg,
            crop.sx + ix0 * crop.sw,
            crop.sy + iy0 * crop.sh,
            (ix1 - ix0) * crop.sw,
            (iy1 - iy0) * crop.sh,
            dx,
            dy,
            dw,
            dh
          );
        } else {
          ctx.drawImage(
            baseCanvas,
            ix0 * baseCanvas.width,
            iy0 * baseCanvas.height,
            (ix1 - ix0) * baseCanvas.width,
            (iy1 - iy0) * baseCanvas.height,
            dx,
            dy,
            dw,
            dh
          );
        }
      }
      return out;
    },
  };
}

/**
 * Run multi-pass MediaPipe FaceLandmarker + lossless ROI zoom refinement + Wasm USM
 * + multiclass ImageSegmenter on the portrait buffer and return high-precision anchors.
 */
export async function detectHeadCapsuleWithMediaPipe(
  source: MediaPipeSourceInput,
  baseLandmarks: FaceLandmarks,
  onProgress?: (msg: string) => void
): Promise<MediaPipeHeadFitResult> {
  const srcInfo = resolveMediaPipeSource(source);
  const canvas = srcInfo.coarseCanvas;
  const { faceLandmarker, imageSegmenter, hairSegmenter } = await getOrCreateRuntime(onProgress);

  onProgress?.('正在多通道分析面部 478 点 3D 关键点与高精度眼部...');
  const best = detectBestFaceLandmarks(srcInfo, faceLandmarker, onProgress);

  if (!best) {
    throw new Error('未检测到清晰的人脸（卡通/动物头像请继续使用手动球体锚点贴合）');
  }

  const rawLm = refineMouthFromSource(srcInfo, best.rawLm);

  // Extract viewer-left vs viewer-right 16-pt eye contours, upper lid creases & lossless HD pixel-refined eyeball bounds.
  const extractedEyes = extractPreciseEyeContours(rawLm);
  refineExtractedEyesFromSource(srcInfo, extractedEyes);
  const { swapEyes } = extractedEyes;
  // Looking sideways must not change the skull's pivot or roll.
  const a = toPt(avgNormPt(rawLm[33], rawLm[133]));
  const b = toPt(avgNormPt(rawLm[263], rawLm[362]));
  const [vLeftCenter, vRightCenter] = swapEyes ? [b, a] : [a, b];

  // Eye-axis head roll angle (tilt) first so ALL paired anchors order cleanly in head-local u frame.
  const eyeMidX = (vLeftCenter.x + vRightCenter.x) * 0.5;
  const eyeMidY = (vLeftCenter.y + vRightCenter.y) * 0.5;
  const rawTiltDeg =
    (Math.atan2(vRightCenter.y - vLeftCenter.y, vRightCenter.x - vLeftCenter.x) * 180) / Math.PI;
  const headTiltDeg = round1(clamp(rawTiltDeg, -28, 28));
  const tiltRad = (headTiltDeg * Math.PI) / 180;
  const cosT = Math.cos(tiltRad);
  const sinT = Math.sin(tiltRad);

  // Transform 0..1000 image point into head-local (u right, v down) frame centered at eyeMid.
  const toLocal = (px: number, py: number) => {
    const dx = px - eyeMidX;
    const dy = py - eyeMidY;
    return {
      u: dx * cosT + dy * sinT,
      v: -dx * sinT + dy * cosT,
    };
  };
  const fromLocal = (u: number, v: number): Point2D => ({
    x: round1(clamp(eyeMidX + u * cosT - v * sinT, 0, 1000)),
    y: round1(clamp(eyeMidY + u * sinT + v * cosT, 0, 1000)),
  });
  const orderPairLocalU = (a: Point2D, b: Point2D): [Point2D, Point2D] =>
    toLocal(a.x, a.y).u <= toLocal(b.x, b.y).u ? [a, b] : [b, a];

  // Eyebrows: true anatomical centerline + HD source-pixel ridge refinement (5 pts/brow = 10 pts total!)
  const extractedBrows = extractPreciseBrowContours(rawLm, swapEyes);
  refineExtractedBrowsFromSource(srcInfo, extractedBrows, extractedEyes);
  const vLeftBrow = extractedBrows.left;
  const vRightBrow = extractedBrows.right;
  const vLeftBrowExtra = vLeftBrow.extra;
  const vRightBrowExtra = vRightBrow.extra;

  // Full 20-point outer lip contour + inner wet-line (head-local ordered!)
  const [mouthLeft, mouthRight] = orderPairLocalU(toPt(rawLm[61]), toPt(rawLm[291]));
  const [innerCornerLeft, innerCornerRight] = orderPairLocalU(toPt(rawLm[78]), toPt(rawLm[308]));
  const upperLip = toPt(rawLm[0]);
  const lowerLip = toPt(rawLm[17]);
  const [upperLipLeft, upperLipRight] = orderPairLocalU(toPt(rawLm[37]), toPt(rawLm[267]));
  const [lowerLipLeft, lowerLipRight] = orderPairLocalU(toPt(rawLm[84]), toPt(rawLm[314]));

  const upperLipExtra: Point2D[] = [185, 40, 39, 269, 270, 409]
    .map((idx) => rawLm[idx])
    .filter(Boolean)
    .map(toPt)
    .sort((a, b) => toLocal(a.x, a.y).u - toLocal(b.x, b.y).u);
  const lowerLipExtra: Point2D[] = [146, 91, 181, 405, 321, 375]
    .map((idx) => rawLm[idx])
    .filter(Boolean)
    .map(toPt)
    .sort((a, b) => toLocal(a.x, a.y).u - toLocal(b.x, b.y).u);

  let upperInnerLip = toPt(rawLm[13]);
  let lowerInnerLip = toPt(rawLm[14]);
  if (toLocal(upperInnerLip.x, upperInnerLip.y).v > toLocal(lowerInnerLip.x, lowerInnerLip.y).v) {
    const mid: Point2D = {
      x: round1((upperInnerLip.x + lowerInnerLip.x) * 0.5),
      y: round1((upperInnerLip.y + lowerInnerLip.y) * 0.5),
    };
    upperInnerLip = mid;
    lowerInnerLip = mid;
  }
  const mouthOpenCenter: Point2D = {
    x: round1((upperInnerLip.x + lowerInnerLip.x) * 0.5),
    y: round1((upperInnerLip.y + lowerInnerLip.y) * 0.5),
  };
  const upperInnerLipExtra: Point2D[] = [191, 80, 81, 82, 312, 311, 310, 415]
    .map((idx) => rawLm[idx]).filter(Boolean).map(toPt)
    .sort((a, b) => toLocal(a.x, a.y).u - toLocal(b.x, b.y).u);
  const lowerInnerLipExtra: Point2D[] = [95, 88, 178, 87, 317, 402, 318, 324]
    .map((idx) => rawLm[idx]).filter(Boolean).map(toPt)
    .sort((a, b) => toLocal(a.x, a.y).u - toLocal(b.x, b.y).u);

  // Chin, jaw & full 22-point face oval contour (base 10 + 12 intermediate oval landmarks)
  const chinBottom = toPt(rawLm[152]);
  const [chinLeft, chinRight] = orderPairLocalU(toPt(rawLm[149]), toPt(rawLm[378]));
  const [chinJawLeft, chinJawRight] = orderPairLocalU(toPt(rawLm[172]), toPt(rawLm[397]));

  const faceTop = toPt(rawLm[10]);
  const [faceTempleLeft, faceTempleRight] = orderPairLocalU(toPt(rawLm[54]), toPt(rawLm[284]));
  const [faceCheekLeft, faceCheekRight] = orderPairLocalU(toPt(rawLm[234]), toPt(rawLm[454]));
  const faceExtraIndices = [338, 297, 389, 323, 365, 400, 176, 136, 93, 162, 103, 109];
  const faceExtra: Point2D[] = faceExtraIndices
    .map((idx) => rawLm[idx])
    .filter(Boolean)
    .map(toPt);

  const eyeSpan = Math.max(40, Math.hypot(vRightCenter.x - vLeftCenter.x, vRightCenter.y - vLeftCenter.y));
  const chinLocal = toLocal(chinBottom.x, chinBottom.y);
  const faceH = Math.max(60, chinLocal.v, eyeSpan * 0.9);

  // Collect head-local coordinates from the 36-point MediaPipe face oval first.
  const ovalPtsNorm: Point2D[] = [];
  const ovalU: number[] = [];
  const ovalV: number[] = [];
  let minFaceZ = Infinity;
  let maxFaceZ = -Infinity;
  for (const idx of FACE_OVAL_INDICES) {
    const p = rawLm[idx];
    if (!p) continue;
    const pt = { x: p.x * 1000, y: p.y * 1000 };
    ovalPtsNorm.push(pt);
    const loc = toLocal(pt.x, pt.y);
    ovalU.push(loc.u);
    ovalV.push(loc.v);
    if (p.z < minFaceZ) minFaceZ = p.z;
    if (p.z > maxFaceZ) maxFaceZ = p.z;
  }
  const faceUMin = ovalU.length ? Math.min(...ovalU) : -eyeSpan * 0.92;
  const faceUMax = ovalU.length ? Math.max(...ovalU) : eyeSpan * 0.92;
  const faceVMin = ovalV.length ? Math.min(...ovalV) : -faceH * 0.78;
  const faceVMax = ovalV.length ? Math.max(...ovalV) : faceH;
  const faceWidth = Math.max(eyeSpan * 1.4, faceUMax - faceUMin);

  // Start capsule bounds with generous anatomical allowance for ears & hair crown.
  let capUMin = faceUMin - faceWidth * 0.14;
  let capUMax = faceUMax + faceWidth * 0.14;
  let capVMin = faceVMin - faceH * 0.42;
  let capVMax = faceVMax + faceH * 0.04;

  // Hairline, bang, tip & outer crown silhouette anchors refined from connected ImageSegmenter mask.
  let hairTopPt: Point2D = fromLocal(0, capVMin + 8);
  let hairLeftPt: Point2D = fromLocal(capUMin + 8, faceVMin * 0.35);
  let hairRightPt: Point2D = fromLocal(capUMax - 8, faceVMin * 0.35);
  let hairBangLeftPt: Point2D | undefined;
  let hairBangCenterPt: Point2D | undefined;
  let hairBangRightPt: Point2D | undefined;
  let hairTipLeftPt: Point2D | undefined;
  let hairTipRightPt: Point2D | undefined;
  let hairExtraPts: Point2D[] = [];
  let hairDetected = false;
  let usedSegmentation = false;
  let collarTopV = faceVMax + faceH * 0.24;
  let hairMaskDataUrl: string | undefined;

  // Run multiclass ImageSegmenter with inverse mapping + face-oval seed filling + BFS
  // connected-component filtering + 3x3 morphological close so background noise never
  // inflates the head capsule or pokes holes in the 3D mask!
  if (imageSegmenter) {
    onProgress?.('正在高精度分割头发与头部轮廓（去噪连通域 + 防空洞闭运算）...');
    const segRes = withFilteredTfliteInfoSync(() => imageSegmenter.segment(canvas));
    try {
      const mask = segRes.categoryMask;
      if (mask) {
        const mw = mask.width;
        const mh = mask.height;
        const data = mask.getAsUint8Array();
        // 512 grid matches the HairSegmenter confidence resolution so soft
        // hair edges survive the bake (calibration-time only; mask PNG is
        // still a plain alpha data URL, backward compatible).
        const segOutSize = 512;
        const totalOut = segOutSize * segOutSize;
        const allowedMask = new Uint8Array(totalOut);
        const hairMask = new Uint8Array(totalOut);
        const seedMask = new Uint8Array(totalOut);
        const clothesOrNeckMask = new Uint8Array(totalOut);
        const clothesV: number[] = [];

        const hairFloorV = faceVMax + faceH * 0.02;
        // Below-jaw side hair is retained (static lower segment), not truncated:
        // it enters the mask laterally so the renderer can keep it in the base
        // layer instead of wall-filling the jaw-side crescent.
        const hairRetainFloorV = faceVMax + faceH * 0.95;
        const hairMaxHalfW = faceWidth * 1.38;
        // HairSegmenter 512 confidence (calibration-time bake, optional).
        let hairProb: Float32Array | null = null;
        let hairProbW = 0;
        let hairProbH = 0;
        if (hairSegmenter) {
          try {
            const hairRes = withFilteredTfliteInfoSync(() => hairSegmenter.segment(canvas));
            try {
              const conf = hairRes.confidenceMasks;
              const hairConf = conf && conf.length > 1 ? conf[1] : conf?.[0];
              if (hairConf) {
                hairProbW = hairConf.width;
                hairProbH = hairConf.height;
                hairProb = hairConf.getAsFloat32Array();
              }
            } finally {
              hairRes.close?.();
            }
          } catch {
            hairProb = null;
          }
        }
        const hairAlpha = new Uint8Array(totalOut);
        const accFloorV = faceVMax + faceH * 0.025;

        // Fill MediaPipe's exact 36-pt face oval into seedMask so shadowed cheeks, beards,
        // or glasses lenses stay 100% solid AND anchor the connected-component filter.
        rasterizePolygonIntoMask(seedMask, segOutSize, ovalPtsNorm);

        // Inverse mapping: sample nearest source pixel for every output mask pixel (zero gaps at any resolution).
        for (let oy = 0; oy < segOutSize; oy++) {
          const sy = Math.min(mh - 1, Math.floor(((oy + 0.5) / segOutSize) * mh));
          const py = ((oy + 0.5) / segOutSize) * 1000;
          const rowOut = oy * segOutSize;
          const rowSrc = sy * mw;
          for (let ox = 0; ox < segOutSize; ox++) {
            const sx = Math.min(mw - 1, Math.floor(((ox + 0.5) / segOutSize) * mw));
            const cat = data[rowSrc + sx];
            const outIdx = rowOut + ox;
            if (seedMask[outIdx]) {
              allowedMask[outIdx] = 1;
            }
            if (cat === 0) continue;

            const px = ((ox + 0.5) / segOutSize) * 1000;
            const loc = toLocal(px, py);

            if (cat === SEG_CLOTHES) {
              clothesOrNeckMask[outIdx] = 1;
              if (Math.abs(loc.u) < faceWidth * 0.65 && loc.v > faceVMax - faceH * 0.05) {
                clothesV.push(loc.v);
              }
              continue;
            }
            if (Math.abs(loc.u) > hairMaxHalfW) continue;

            if (cat === SEG_FACE_SKIN) {
              if (loc.v <= faceVMax + faceH * 0.02) {
                allowedMask[outIdx] = 1;
              } else {
                clothesOrNeckMask[outIdx] = 1;
              }
            } else if (cat === SEG_HAIR) {
              if (
                loc.v <= hairFloorV ||
                (loc.v <= hairRetainFloorV && Math.abs(loc.u) > faceWidth * 0.44)
              ) {
                allowedMask[outIdx] = 1;
                hairMask[outIdx] = 1;
                // hairAlpha stays 0 here: 0 means "no confidence sample" and
                // renders fully opaque; the HairSegmenter fusion below fills
                // in true soft alpha where it has an opinion.
              }
            } else if (cat === SEG_BODY_SKIN) {
              if (loc.v <= faceVMax - faceH * 0.02 && Math.abs(loc.u) <= faceWidth * 0.92) {
                allowedMask[outIdx] = 1;
              } else {
                clothesOrNeckMask[outIdx] = 1;
              }
            } else if (cat === SEG_OTHERS) {
              if (
                Math.abs(loc.u) <= faceWidth * 1.15 &&
                loc.v <= accFloorV &&
                loc.v >= faceVMin - faceH * 0.95
              ) {
                allowedMask[outIdx] = 1;
              }
            }
          }
        }

        // Fuse HairSegmenter confidence: strong hair probability adds hair the
        // multiclass missed (incl. below-jaw strands); soft probability is
        // kept as true alpha for the baked mask edge. Bilinear sampling so
        // the 512 confidence map does not alias against the output grid.
        if (hairProb && hairProbW > 0 && hairProbH > 0) {
          const sampleHairProb = (ox: number, oy: number): number => {
            const fx = clamp(((ox + 0.5) / segOutSize) * hairProbW - 0.5, 0, hairProbW - 1);
            const fy = clamp(((oy + 0.5) / segOutSize) * hairProbH - 0.5, 0, hairProbH - 1);
            const x0 = Math.floor(fx);
            const y0 = Math.floor(fy);
            const x1 = Math.min(hairProbW - 1, x0 + 1);
            const y1 = Math.min(hairProbH - 1, y0 + 1);
            const tx = fx - x0;
            const ty = fy - y0;
            const top = hairProb[y0 * hairProbW + x0] * (1 - tx) + hairProb[y0 * hairProbW + x1] * tx;
            const bot = hairProb[y1 * hairProbW + x0] * (1 - tx) + hairProb[y1 * hairProbW + x1] * tx;
            return top * (1 - ty) + bot * ty;
          };
          for (let oy = 0; oy < segOutSize; oy++) {
            const py2 = ((oy + 0.5) / segOutSize) * 1000;
            for (let ox = 0; ox < segOutSize; ox++) {
              const prob = sampleHairProb(ox, oy);
              if (prob < 0.32) continue;
              const outIdx = oy * segOutSize + ox;
              if (clothesOrNeckMask[outIdx]) continue;
              const px2 = ((ox + 0.5) / segOutSize) * 1000;
              const loc2 = toLocal(px2, py2);
              if (Math.abs(loc2.u) > hairMaxHalfW) continue;
              if (loc2.v > hairRetainFloorV) continue;
              if (loc2.v > hairFloorV && Math.abs(loc2.u) <= faceWidth * 0.44) continue;
              // Soft alpha ramp: prob 0.25 -> 0, 0.75 -> opaque.
              const softAlpha = Math.round(clamp((prob - 0.25) / 0.5, 0, 1) * 255);
              hairAlpha[outIdx] = Math.max(hairAlpha[outIdx], softAlpha);
              if (prob >= 0.55) {
                allowedMask[outIdx] = 1;
                hairMask[outIdx] = 1;
              }
            }
          }
        }

        // Remove disconnected background blobs & seal tiny pinholes cleanly.
        const connectedMask = filterConnectedToSeeds(allowedMask, seedMask, segOutSize);
        const finalMask = despikeMask(morphClose3x3(connectedMask, segOutSize), segOutSize);

        const headU: number[] = [];
        const headV: number[] = [];
        const hairU: number[] = [];
        const hairV: number[] = [];
        const hairBoundaryPts: { u: number; v: number; ang: number; r: number }[] = [];
        // Bang/tip anchor candidates: resolved by percentile below so one
        // stray strand/noise pixel cannot drag an anchor to an extreme.
        const bangLeftPts: { u: number; v: number }[] = [];
        const bangCenterPts: { u: number; v: number }[] = [];
        const bangRightPts: { u: number; v: number }[] = [];
        const tipLeftPts: { u: number; v: number }[] = [];
        const tipRightPts: { u: number; v: number }[] = [];

        const segCanvas = document.createElement('canvas');
        segCanvas.width = segOutSize;
        segCanvas.height = segOutSize;
        const segCtx = segCanvas.getContext('2d');
        const segImg = segCtx ? segCtx.createImageData(segOutSize, segOutSize) : null;
        const segOutData = segImg?.data ?? null;

        const headCoreV = faceVMin * 0.35;
        // Soft-alpha fringe outside the geometry mask: only written when it
        // hugs the connected final mask (<=1px at any prob, <=2px when
        // prob >= ~0.4 i.e. alpha >= 77), so disconnected soft noise that
        // the connected-component filter removed cannot flood back in.
        const nearFinalMask = (ox: number, oy: number, radius: number): boolean => {
          for (let dy = -radius; dy <= radius; dy++) {
            const yy = oy + dy;
            if (yy < 0 || yy >= segOutSize) continue;
            for (let dx = -radius; dx <= radius; dx++) {
              const xx = ox + dx;
              if (xx < 0 || xx >= segOutSize) continue;
              if (finalMask[yy * segOutSize + xx]) return true;
            }
          }
          return false;
        };
        for (let oy = 0; oy < segOutSize; oy++) {
          const py = ((oy + 0.5) / segOutSize) * 1000;
          const rowOut = oy * segOutSize;
          for (let ox = 0; ox < segOutSize; ox++) {
            const idx = rowOut + ox;
            if (!finalMask[idx]) {
              if (
                segOutData &&
                hairAlpha[idx] > 0 &&
                (nearFinalMask(ox, oy, 1) || (hairAlpha[idx] >= 77 && nearFinalMask(ox, oy, 2)))
              ) {
                const op = idx * 4;
                segOutData[op] = 255;
                segOutData[op + 1] = 255;
                segOutData[op + 2] = 255;
                segOutData[op + 3] = hairAlpha[idx];
              }
              continue;
            }

            if (segOutData) {
              const op = idx * 4;
              segOutData[op] = 255;
              segOutData[op + 1] = 255;
              segOutData[op + 2] = 255;
              // True soft alpha for hair with a confidence sample; opaque
              // for solid geometry / multiclass-only hair (hairAlpha 0).
              segOutData[op + 3] = hairMask[idx] && hairAlpha[idx] > 0 ? hairAlpha[idx] : 255;
            }

            // Stride 2 for fast quantile & hair hull extraction while keeping full 512px mask output.
            if ((ox & 1) === 0 && (oy & 1) === 0) {
              const px = ((ox + 0.5) / segOutSize) * 1000;
              const loc = toLocal(px, py);
              headU.push(loc.u);
              // Retained below-jaw hair must not inflate the head capsule bounds.
              headV.push(Math.min(loc.v, hairFloorV + faceH * 0.1));

              if (hairMask[idx]) {
                hairU.push(loc.u);
                hairV.push(loc.v);

                // Forehead bangs descending above eye line (v < -eyeSpan * 0.12)
                if (loc.v < -eyeSpan * 0.12 && loc.v >= faceVMin - faceH * 0.45) {
                  if (loc.u >= -faceWidth * 0.44 && loc.u < -faceWidth * 0.14) {
                    bangLeftPts.push({ u: loc.u, v: loc.v });
                  } else if (Math.abs(loc.u) <= faceWidth * 0.14) {
                    bangCenterPts.push({ u: loc.u, v: loc.v });
                  } else if (loc.u > faceWidth * 0.14 && loc.u <= faceWidth * 0.44) {
                    bangRightPts.push({ u: loc.u, v: loc.v });
                  }
                }

                // Side hair / sideburn tips near or below cheek level
                if (loc.u < -faceWidth * 0.38) {
                  tipLeftPts.push({ u: loc.u, v: loc.v });
                } else if (loc.u > faceWidth * 0.38) {
                  tipRightPts.push({ u: loc.u, v: loc.v });
                }

                const du = loc.u;
                const dv = loc.v - headCoreV;
                if (dv < faceH * 0.4) {
                  hairBoundaryPts.push({
                    u: loc.u,
                    v: loc.v,
                    ang: Math.atan2(dv, du),
                    r: Math.hypot(du, dv),
                  });
                }
              }
            }
          }
        }

        if (segCtx && segImg && headU.length >= 60) {
          segCtx.putImageData(segImg, 0, 0);
          const smoothCanvas = document.createElement('canvas');
          smoothCanvas.width = segOutSize;
          smoothCanvas.height = segOutSize;
          const smCtx = smoothCanvas.getContext('2d');
          if (smCtx) {
            smCtx.filter = 'blur(1.2px)';
            smCtx.drawImage(segCanvas, 0, 0);
            hairMaskDataUrl = smoothCanvas.toDataURL('image/png');
          } else {
            hairMaskDataUrl = segCanvas.toDataURL('image/png');
          }
        }

        if (headU.length >= 60) {
          usedSegmentation = true;
          headU.sort((a, b) => a - b);
          headV.sort((a, b) => a - b);

          const segUMin = percentile(headU, 0.002);
          const segUMax = percentile(headU, 0.998);
          const segVMin = percentile(headV, 0.002);
          const segVMax = percentile(headV, 0.996);

          // Union with MediaPipe face oval so no ear/cheek/hair/chin ever gets clipped.
          const padSide = faceWidth * 0.06;
          const padTop = faceH * 0.07;
          capUMin = Math.min(faceUMin - faceWidth * 0.09, segUMin - padSide);
          capUMax = Math.max(faceUMax + faceWidth * 0.09, segUMax + padSide);
          capVMin = Math.min(faceVMin - faceH * 0.22, segVMin - padTop);
          capVMax = Math.max(
            faceVMax + faceH * 0.015,
            Math.min(faceVMax + faceH * 0.05, segVMax + faceH * 0.02)
          );
        }

        if (hairU.length >= 25) {
          hairDetected = true;
          hairU.sort((a, b) => a - b);
          hairV.sort((a, b) => a - b);
          const hMinU = percentile(hairU, 0.015);
          const hMaxU = percentile(hairU, 0.985);
          const hMinV = percentile(hairV, 0.015);
          hairTopPt = fromLocal((hMinU + hMaxU) * 0.5, hMinV);
          hairLeftPt = fromLocal(hMinU, Math.min(0, hMinV * 0.3));
          hairRightPt = fromLocal(hMaxU, Math.min(0, hMinV * 0.3));

          // Percentile anchors: v at ~90th percentile of the band, u the
          // median u of the top decile — robust to single stray pixels.
          const percentileAnchor = (
            pts: { u: number; v: number }[]
          ): { u: number; v: number } | null => {
            if (pts.length === 0) return null;
            const byV = [...pts].sort((a, b) => a.v - b.v);
            const v90 = percentile(byV.map((p) => p.v), 0.9);
            const topCount = Math.max(1, Math.ceil(byV.length * 0.1));
            const topUs = byV.slice(byV.length - topCount).map((p) => p.u).sort((a, b) => a - b);
            return { u: percentile(topUs, 0.5), v: v90 };
          };
          const bangLeft = percentileAnchor(bangLeftPts);
          const bangCenter = percentileAnchor(bangCenterPts);
          const bangRight = percentileAnchor(bangRightPts);
          const tipLeft = percentileAnchor(tipLeftPts);
          const tipRight = percentileAnchor(tipRightPts);
          if (bangLeft) hairBangLeftPt = fromLocal(bangLeft.u, bangLeft.v);
          if (bangCenter) hairBangCenterPt = fromLocal(bangCenter.u, bangCenter.v);
          if (bangRight) hairBangRightPt = fromLocal(bangRight.u, bangRight.v);
          if (tipLeft) hairTipLeftPt = fromLocal(tipLeft.u, Math.min(hairRetainFloorV, tipLeft.v));
          if (tipRight) hairTipRightPt = fromLocal(tipRight.u, Math.min(hairRetainFloorV, tipRight.v));

          // Sample up to 8 outer upper-crown/side silhouette points across angular bins (-170°..-10°).
          // Per bin: ~95th percentile radius, representative point = median
          // u/v of the top decile by radius (not the single farthest pixel).
          if (hairBoundaryPts.length >= 30) {
            const numBins = 8;
            const binPts: { u: number; v: number; r: number }[][] = Array.from(
              { length: numBins },
              () => []
            );
            for (const bp of hairBoundaryPts) {
              const deg = (bp.ang * 180) / Math.PI;
              if (deg > -10 || deg < -170) continue;
              const binIdx = Math.min(numBins - 1, Math.max(0, Math.floor(((deg + 170) / 160) * numBins)));
              binPts[binIdx].push(bp);
            }
            hairExtraPts = binPts
              .filter((pts) => pts.length > 0)
              .map((pts) => {
                const byR = [...pts].sort((a, b) => a.r - b.r);
                const topCount = Math.max(1, Math.ceil(byR.length * 0.1));
                const top = byR.slice(byR.length - topCount);
                const medU = percentile(top.map((p) => p.u).sort((a, b) => a - b), 0.5);
                const medV = percentile(top.map((p) => p.v).sort((a, b) => a - b), 0.5);
                return fromLocal(medU, medV);
              });
          }
        }

        if (clothesV.length >= 12) {
          clothesV.sort((a, b) => a - b);
          collarTopV = Math.max(faceVMax + faceH * 0.04, percentile(clothesV, 0.05));
        }
      }
    } finally {
      segRes.close();
    }
  }

  // Clamp capsule local coordinates to portrait bounds safely.
  const centerU = (capUMin + capUMax) * 0.5;
  const centerV = (capVMin + capVMax) * 0.5;
  const centerPt = fromLocal(centerU, centerV);
  const rx = round1(clamp((capUMax - capUMin) * 0.5, 42, 490));
  const ry = round1(clamp((capVMax - capVMin) * 0.5, 48, 490));

  // Best-fit capsule straight shaft ratio driven by head height-to-width ratio:
  const aspect = ry / Math.max(1, rx);
  const capsuleStraight = round2(clamp((aspect - 0.96) * 0.72, 0.06, 0.44));

  // Estimate 3D depth radius ratio from MediaPipe's normalized Z-span of the face oval.
  const faceZSpan = Number.isFinite(minFaceZ) && Number.isFinite(maxFaceZ)
    ? Math.max(0.01, (maxFaceZ - minFaceZ) * 1000)
    : faceWidth * 0.45;
  const depthScale = round2(clamp((faceZSpan / Math.max(40, faceWidth)) * 1.55, 0.74, 1.08));

  // Full 3D head pose (yaw & pitch) from 4x4 transformation matrix cross-checked with geometry.
  const { yawDeg: headYawDeg, pitchDeg: headPitchDeg } = estimateHeadPoseDeg(rawLm, best.matrixData);
  const yawSin = Math.sin((headYawDeg * Math.PI) / 180);
  const jawMidLocalV = (toLocal(chinJawLeft.x, chinJawLeft.y).v + toLocal(chinJawRight.x, chinJawRight.y).v) * 0.5;
  const desiredPivotV = Math.min(collarTopV - faceH * 0.14, faceVMax * 0.45 + jawMidLocalV * 0.55);
  const pivotV = clamp(desiredPivotV, faceH * 0.42, faceVMax - 4);
  const pivotU = -yawSin * faceWidth * 0.16;
  const pivotPt = fromLocal(pivotU, pivotV);

  const throatPt = fromLocal(pivotU * 0.6, Math.min(collarTopV, faceVMax + faceH * 0.22));

  // Build compact 468-vertex 3D facial relief mesh (+Z protrudes toward viewer from face-oval rim).
  let ovalZSum = 0;
  let ovalZCount = 0;
  for (const idx of FACE_OVAL_INDICES) {
    const p = rawLm[idx];
    if (p) {
      ovalZSum += p.z;
      ovalZCount++;
    }
  }
  const zRef = ovalZCount > 0 ? ovalZSum / ovalZCount : 0;
  const meshVerts: number[] = new Array(468 * 3);
  for (let i = 0; i < 468; i++) {
    const p = rawLm[i];
    const o = i * 3;
    meshVerts[o] = round1(clamp(p.x * 1000, 0, 1000));
    meshVerts[o + 1] = round1(clamp(p.y * 1000, 0, 1000));
    meshVerts[o + 2] = round1(clamp((zRef - p.z) * 1000, -120, 180));
  }
  const meshData: HeadFaceMeshData = {
    verts: meshVerts,
    ...(hairMaskDataUrl
      ? { hairMaskDataUrl, autoHairMaskDataUrl: hairMaskDataUrl }
      : {}),
  };

  const headSphere: HeadSphereConfig = {
    enabled: true,
    cx: round1(clamp(centerPt.x, 0, 1000)),
    cy: round1(clamp(centerPt.y, 0, 1000)),
    rx,
    ry,
    depthScale,
    pivotX: round1(clamp(pivotPt.x, 0, 1000)),
    pivotY: round1(clamp(pivotPt.y, 0, 1000)),
    featherPx: 4,
    maskMode: 'sphere',
    shape: 'facemesh',
    capsuleStraight,
    headTiltDeg,
    meshDepthScale: DEFAULT_FACEMESH_DEPTH,
    hairSway: DEFAULT_HAIR_SWAY,
    meshData,
    autoSource: 'mediapipe',
  };

  // Build complete FaceLandmarks preserving user's unrelated customization configs.
  const updated = cloneLandmarks(baseLandmarks);
  applyExtractedEyesToLandmarks(updated, extractedEyes, false);
  applyExtractedBrowsToLandmarks(updated, extractedBrows, true);

  updated.mouthLeft = mouthLeft;
  updated.mouthRight = mouthRight;
  updated.innerCornerLeft = innerCornerLeft;
  updated.innerCornerRight = innerCornerRight;
  updated.upperLip = upperLip;
  updated.lowerLip = lowerLip;
  updated.upperLipLeft = upperLipLeft;
  updated.upperLipRight = upperLipRight;
  updated.lowerLipLeft = lowerLipLeft;
  updated.lowerLipRight = lowerLipRight;
  updated.upperLipExtra = upperLipExtra;
  updated.lowerLipExtra = lowerLipExtra;
  updated.upperInnerLip = upperInnerLip;
  updated.lowerInnerLip = lowerInnerLip;
  updated.upperInnerLipExtra = upperInnerLipExtra;
  updated.lowerInnerLipExtra = lowerInnerLipExtra;
  updated.mouthOpenCenter = mouthOpenCenter;

  updated.chinBottom = chinBottom;
  updated.chinLeft = chinLeft;
  updated.chinRight = chinRight;
  updated.chinJawLeft = chinJawLeft;
  updated.chinJawRight = chinJawRight;
  updated.faceTop = faceTop;
  updated.faceTempleLeft = faceTempleLeft;
  updated.faceTempleRight = faceTempleRight;
  updated.faceCheekLeft = faceCheekLeft;
  updated.faceCheekRight = faceCheekRight;
  updated.faceExtra = faceExtra;
  updated.faceContourActive = true;

  if (hairDetected) {
    updated.hairTop = hairTopPt;
    updated.hairLeft = hairLeftPt;
    updated.hairRight = hairRightPt;
    if (hairBangLeftPt) updated.hairBangLeft = hairBangLeftPt;
    if (hairBangCenterPt) updated.hairBangCenter = hairBangCenterPt;
    if (hairBangRightPt) updated.hairBangRight = hairBangRightPt;
    if (hairTipLeftPt) updated.hairTipLeft = hairTipLeftPt;
    if (hairTipRightPt) updated.hairTipRight = hairTipRightPt;
    if (hairExtraPts.length > 0) updated.hairExtra = hairExtraPts;
    updated.hairContourActive = true;
  }

  updated.throat = throatPt;
  updated.headSphere = headSphere;

  if (Math.abs(headYawDeg) >= 10 || Math.abs(headPitchDeg) >= 10) {
    updated.mouthPerspective = {
      enabled: true,
      yawDeg: round1(clamp(headYawDeg, -60, 60)),
      pitchDeg: round1(clamp(headPitchDeg, -35, 35)),
      jawFollowChin: updated.mouthPerspective?.jawFollowChin ?? 0.85,
      teethTongueSync: updated.mouthPerspective?.teethTongueSync ?? 0.85,
      farSideDampen: updated.mouthPerspective?.farSideDampen ?? 0.72,
    };
  }

  const lipTotal = 8 + upperLipExtra.length + lowerLipExtra.length;
  const faceTotal = 10 + faceExtra.length;
  const parts = [
    '已生成 468 点 3D 网格',
    `完整轮廓（唇 ${lipTotal} 点 / 脸廓 ${faceTotal} 点 / 眉 ${(3 + vLeftBrowExtra.length) + (3 + vRightBrowExtra.length)} 点）`,
    hairMaskDataUrl ? (hairDetected ? '含去噪头发随动遮罩' : '含去噪头型遮罩') : '已保留轮廓联动',
  ];
  if (best.usedRoiRefine) {
    parts.push('ROI 放大精修');
  } else if (best.usedContrast) {
    parts.push('暗光增强');
  } else if (best.usedPadding) {
    parts.push('特写扩展识别');
  } else if (best.usedRotationDeg !== 0) {
    parts.push(`倾角自校正 ${best.usedRotationDeg > 0 ? '+' : ''}${best.usedRotationDeg}°`);
  }
  if (Math.abs(headTiltDeg) >= 2.2) {
    parts.push(`倾角 ${headTiltDeg > 0 ? '+' : ''}${headTiltDeg}°`);
  }
  if (Math.abs(headYawDeg) >= 10) {
    parts.push(`侧脸 ${headYawDeg > 0 ? '+' : ''}${headYawDeg}°`);
  }
  if (Math.abs(headPitchDeg) >= 10) {
    parts.push(`俯仰 ${headPitchDeg > 0 ? '+' : ''}${headPitchDeg}°`);
  }
  if (best.lowConfidence) {
    parts.push(`低置信度（${best.lowConfidence}，建议检查锚点）`);
  }

  return {
    detected: true,
    usedSegmentation,
    landmarks: updated,
    headSphere,
    headYawDeg,
    headTiltDeg,
    hairDetected,
    summary: parts.join(' · '),
  };
}

export interface MediaPipeHairRegionResult {
  detected: boolean;
  hairMaskDataUrl: string;
  coveragePct: number;
  summary: string;
}

/**
 * Run MediaPipe's multiclass selfie ImageSegmenter (`SEG_HAIR === 1`) to extract
 * a clean, cohesive, face-safe hair-only alpha mask (512×512 PNG data URL).
 *
 * Unlike the 3D head mask (which includes face skin and accessories), this extracts
 * ONLY hair — preserving full length (long hair, bangs, curls, ponytails), sealing
 * tiny pinholes via 3×3 morphological closing, catching nearby matching-tone stray
 * wisps along the hair border, and strictly protecting the face/eyes/mouth core.
 */
export async function detectHairRegionWithMediaPipe(
  source: MediaPipeSourceInput,
  baseLandmarks: FaceLandmarks,
  onProgress?: (msg: string) => void
): Promise<MediaPipeHairRegionResult> {
  const srcInfo = resolveMediaPipeSource(source);
  const canvas = srcInfo.coarseCanvas;
  const { imageSegmenter } = await getOrCreateRuntime(onProgress);

  if (!imageSegmenter) {
    throw new Error('头发分割模型加载失败（可能网络受限），请先手动涂抹头发区域');
  }

  onProgress?.('正在用 MediaPipe 识别完整头发区域...');
  const segRes = withFilteredTfliteInfoSync(() => imageSegmenter.segment(canvas));
  const segSize = 256;
  const outSize = 512;
  const total = segSize * segSize;
  const rawHair = new Uint8Array(total);
  const blocked = new Uint8Array(total);

  try {
    const mask = segRes.categoryMask;
    if (!mask) {
      throw new Error('未获取到头发分割掩码，请重试或手动涂抹');
    }
    const mw = mask.width;
    const mh = mask.height;
    const data = mask.getAsUint8Array();

    // Inverse-map category mask into 256×256 working grid (zero gaps).
    for (let oy = 0; oy < segSize; oy++) {
      const sy = Math.min(mh - 1, Math.floor(((oy + 0.5) / segSize) * mh));
      const rowOut = oy * segSize;
      const rowSrc = sy * mw;
      for (let ox = 0; ox < segSize; ox++) {
        const sx = Math.min(mw - 1, Math.floor(((ox + 0.5) / segSize) * mw));
        const cat = data[rowSrc + sx];
        const idx = rowOut + ox;
        if (cat === SEG_HAIR) {
          rawHair[idx] = 1;
        } else if (cat === SEG_FACE_SKIN || cat === SEG_CLOTHES) {
          blocked[idx] = 1;
        }
      }
    }
  } finally {
    segRes.close();
  }

  // Seal pinholes between strands & curls so the hair forms one cohesive whole.
  const closedHair = despikeMask(morphClose3x3(rawHair, segSize), segSize);

  // Strict face-core guard from current landmarks (zero impact on eyes/brows/mouth/lips).
  const fullLm = resolveFullLandmarks(baseLandmarks);
  const eyeMidX = (fullLm.leftEye.x + fullLm.rightEye.x) * 0.5;
  const eyeMidY = (fullLm.leftEye.y + fullLm.rightEye.y) * 0.5;
  const eyeSpan = Math.max(
    40,
    Math.hypot(fullLm.rightEye.x - fullLm.leftEye.x, fullLm.rightEye.y - fullLm.leftEye.y)
  );
  const faceH = Math.max(80, fullLm.chinBottom.y - eyeMidY, eyeSpan * 1.15);
  const coreCx = ((eyeMidX) / 1000) * segSize;
  const coreCy = ((eyeMidY + faceH * 0.34) / 1000) * segSize;
  const coreRx = Math.max(10, (faceH * 0.46 / 1000) * segSize);
  const coreRy = Math.max(12, (faceH * 0.54 / 1000) * segSize);
  const invCoreRx2 = 1 / (coreRx * coreRx);
  const invCoreRy2 = 1 / (coreRy * coreRy);

  // Remove isolated tiny background speckles (keep components >= 32 px).
  const cleanedHair = new Uint8Array(total);
  const visited = new Uint8Array(total);
  const queue = new Int32Array(total);
  const comp: number[] = [];
  for (let i = 0; i < total; i++) {
    if (!closedHair[i] || visited[i]) continue;
    comp.length = 0;
    let head = 0;
    let tail = 0;
    queue[tail++] = i;
    visited[i] = 1;
    while (head < tail) {
      const cur = queue[head++];
      comp.push(cur);
      const x = cur % segSize;
      const y = (cur - x) / segSize;
      if (x > 0 && closedHair[cur - 1] && !visited[cur - 1]) {
        visited[cur - 1] = 1;
        queue[tail++] = cur - 1;
      }
      if (x + 1 < segSize && closedHair[cur + 1] && !visited[cur + 1]) {
        visited[cur + 1] = 1;
        queue[tail++] = cur + 1;
      }
      if (y > 0 && closedHair[cur - segSize] && !visited[cur - segSize]) {
        visited[cur - segSize] = 1;
        queue[tail++] = cur - segSize;
      }
      if (y + 1 < segSize && closedHair[cur + segSize] && !visited[cur + segSize]) {
        visited[cur + segSize] = 1;
        queue[tail++] = cur + segSize;
      }
    }
    if (comp.length >= 32) {
      for (let k = 0; k < comp.length; k++) {
        cleanedHair[comp[k]] = 1;
      }
    }
  }

  // Sample average hair RGB from the portrait and gently recover adjacent matching-tone
  // wisps missed right outside MediaPipe's 256×256 boundary (never touches face/clothes!).
  const workCanvas = document.createElement('canvas');
  workCanvas.width = segSize;
  workCanvas.height = segSize;
  const wCtx = workCanvas.getContext('2d', { willReadFrequently: true });
  const finalHair = new Uint8Array(cleanedHair);
  let hairCount = 0;

  if (wCtx) {
    wCtx.drawImage(canvas, 0, 0, segSize, segSize);
    const pxData = wCtx.getImageData(0, 0, segSize, segSize).data;
    let sumR = 0;
    let sumG = 0;
    let sumB = 0;
    let sumCnt = 0;
    for (let i = 0; i < total; i++) {
      if (!cleanedHair[i]) continue;
      hairCount++;
      const p = i * 4;
      if (pxData[p + 3] < 200) continue;
      sumR += pxData[p];
      sumG += pxData[p + 1];
      sumB += pxData[p + 2];
      sumCnt++;
    }

    if (sumCnt >= 24) {
      const avgR = sumR / sumCnt;
      const avgG = sumG / sumCnt;
      const avgB = sumB / sumCnt;
      const colorThresh2 = 54 * 54;
      // Two gentle expansion passes strictly along the hair rim for cohesive stray wisps.
      let frontier = new Uint8Array(cleanedHair);
      for (let pass = 0; pass < 2; pass++) {
        const nextFrontier = new Uint8Array(total);
        for (let y = 1; y < segSize - 1; y++) {
          const row = y * segSize;
          for (let x = 1; x < segSize - 1; x++) {
            const idx = row + x;
            if (finalHair[idx] || blocked[idx]) continue;
            // Must touch an existing hair pixel.
            if (
              !frontier[idx - 1] &&
              !frontier[idx + 1] &&
              !frontier[idx - segSize] &&
              !frontier[idx + segSize]
            ) {
              continue;
            }
            const dx = x - coreCx;
            const dy = y - coreCy;
            if (dx * dx * invCoreRx2 + dy * dy * invCoreRy2 < 1.0) continue;
            const p = idx * 4;
            if (pxData[p + 3] < 160) continue;
            const dr = pxData[p] - avgR;
            const dg = pxData[p + 1] - avgG;
            const db = pxData[p + 2] - avgB;
            if (dr * dr + dg * dg + db * db <= colorThresh2) {
              finalHair[idx] = 1;
              nextFrontier[idx] = 1;
              hairCount++;
            }
          }
        }
        frontier = nextFrontier;
      }
    }
  } else {
    for (let i = 0; i < total; i++) {
      if (finalHair[i]) hairCount++;
    }
  }

  // Strictly carve out the inner face/eyes/mouth oval so lip-sync stays 100% untouched.
  for (let y = 0; y < segSize; y++) {
    const row = y * segSize;
    const dy = y - coreCy;
    for (let x = 0; x < segSize; x++) {
      const idx = row + x;
      if (!finalHair[idx]) continue;
      const dx = x - coreCx;
      if (dx * dx * invCoreRx2 + dy * dy * invCoreRy2 < 0.88) {
        finalHair[idx] = 0;
        hairCount = Math.max(0, hairCount - 1);
      }
    }
  }

  if (hairCount < 45) {
    throw new Error('未识别到明显的头发区域（可能戴帽/短发或背景相近），请直接用画笔涂抹');
  }

  const mask256 = document.createElement('canvas');
  mask256.width = segSize;
  mask256.height = segSize;
  const m256Ctx = mask256.getContext('2d');
  if (!m256Ctx) {
    throw new Error('无法创建头发遮罩画布');
  }
  const mImg = m256Ctx.createImageData(segSize, segSize);
  const md = mImg.data;
  for (let i = 0; i < total; i++) {
    if (!finalHair[i]) continue;
    const o = i * 4;
    md[o] = 236;
    md[o + 1] = 72;
    md[o + 2] = 153;
    md[o + 3] = 255;
  }
  m256Ctx.putImageData(mImg, 0, 0);

  const outCanvas = document.createElement('canvas');
  outCanvas.width = outSize;
  outCanvas.height = outSize;
  const oCtx = outCanvas.getContext('2d');
  if (!oCtx) {
    throw new Error('无法输出头发遮罩画布');
  }
  oCtx.save();
  try {
    oCtx.filter = 'blur(1.6px)';
  } catch {
    // Ignore if filter unsupported
  }
  oCtx.drawImage(mask256, 0, 0, outSize, outSize);
  oCtx.restore();

  const coveragePct = Math.round((hairCount / total) * 1000) / 10;
  return {
    detected: true,
    hairMaskDataUrl: outCanvas.toDataURL('image/png'),
    coveragePct,
    summary: `MediaPipe 已识别完整头发区域（覆盖约 ${coveragePct}%，已自动避开五官并补齐边缘碎发）`,
  };
}

export interface MediaPipeNeckRegionResult {
  detected: boolean;
  neckMaskDataUrl: string;
  topYNorm: number;
  collarYNorm: number;
  widthNorm: number;
  coveragePct: number;
  summary: string;
}

/**
 * Run MediaPipe's multiclass selfie ImageSegmenter (`SEG_BODY_SKIN === 2`) to extract
 * a clean, anatomical neck-only alpha mask (512×512 PNG data URL).
 *
 * Strictly scoped below the lower mandible line and above the clothing/collar line:
 *   - Never touches lips, mouth, teeth, tongue, eyes, or cheeks (zero lip-sync impact).
 *   - Strictly excludes hair (`SEG_HAIR`), clothes (`SEG_CLOTHES`), and background.
 *   - Keeps only the main cervical component anchored to the chin-throat axis so
 *     arms, hands, or chest skin never pull into the neck region.
 *   - Seals tiny shadow/necklace gaps via 3×3 morphological closing + gentle feathering.
 */
export async function detectNeckRegionWithMediaPipe(
  source: MediaPipeSourceInput,
  baseLandmarks: FaceLandmarks,
  onProgress?: (msg: string) => void
): Promise<MediaPipeNeckRegionResult> {
  const srcInfo = resolveMediaPipeSource(source);
  const canvas = srcInfo.coarseCanvas;
  const { imageSegmenter } = await getOrCreateRuntime(onProgress);

  if (!imageSegmenter) {
    throw new Error('颈部分割模型加载失败（可能网络受限），请稍后重试');
  }

  onProgress?.('正在用 MediaPipe 识别颈部区域...');
  const segRes = withFilteredTfliteInfoSync(() => imageSegmenter.segment(canvas));
  const segSize = 256;
  const outSize = 512;
  const total = segSize * segSize;
  const catGrid = new Uint8Array(total);

  try {
    const mask = segRes.categoryMask;
    if (!mask) {
      throw new Error('未获取到颈部分割掩码，请重试');
    }
    const mw = mask.width;
    const mh = mask.height;
    const data = mask.getAsUint8Array();

    for (let oy = 0; oy < segSize; oy++) {
      const sy = Math.min(mh - 1, Math.floor(((oy + 0.5) / segSize) * mh));
      const rowOut = oy * segSize;
      const rowSrc = sy * mw;
      for (let ox = 0; ox < segSize; ox++) {
        const sx = Math.min(mw - 1, Math.floor(((ox + 0.5) / segSize) * mw));
        catGrid[rowOut + ox] = data[rowSrc + sx];
      }
    }
  } finally {
    segRes.close();
  }

  // Derive anatomical neck search corridor from current landmarks (0..1000 -> 0..segSize).
  const fullLm = resolveFullLandmarks(baseLandmarks);
  const toGrid = (v: number) => (v / 1000) * segSize;
  const eyeMidX = (fullLm.leftEye.x + fullLm.rightEye.x) * 0.5;
  const eyeMidY = (fullLm.leftEye.y + fullLm.rightEye.y) * 0.5;
  const eyeSpan = Math.max(
    40,
    Math.hypot(fullLm.rightEye.x - fullLm.leftEye.x, fullLm.rightEye.y - fullLm.leftEye.y)
  );
  const faceH = Math.max(80, fullLm.chinBottom.y - eyeMidY, eyeSpan * 1.15);
  const jawSpan = Math.max(
    eyeSpan * 0.9,
    Math.hypot(fullLm.chinJawRight.x - fullLm.chinJawLeft.x, fullLm.chinJawRight.y - fullLm.chinJawLeft.y)
  );
  const chinY = fullLm.chinBottom.y;
  const lipSafeY = Math.max(fullLm.lowerLip.y + faceH * 0.08, chinY - faceH * 0.14);
  const neckCxNorm = fullLm.chinBottom.x * 0.52 + fullLm.throat.x * 0.48;
  const neckCxG = toGrid(neckCxNorm);
  const chinYG = toGrid(chinY);
  const lipSafeYG = toGrid(lipSafeY);
  const faceHG = toGrid(faceH);
  const halfJawG = toGrid(jawSpan * 0.5);

  // Tight horizontal window strictly around the cervical column (prevents shoulders/arms leaking in).
  const maxNeckHalfWG = clamp(halfJawG * 1.05, faceHG * 0.34, faceHG * 0.68);
  const winX0 = Math.max(0, Math.floor(neckCxG - maxNeckHalfWG));
  const winX1 = Math.min(segSize - 1, Math.ceil(neckCxG + maxNeckHalfWG));
  const winY0 = Math.max(0, Math.floor(lipSafeYG));
  const searchMaxY = Math.min(
    segSize - 1,
    Math.ceil(Math.max(toGrid(fullLm.throat.y) + faceHG * 0.52, chinYG + faceHG * 0.92))
  );

  // Detect the collar / shirt top line along the central neck column so clothes never warp.
  const coreSpan = Math.max(3, Math.round(maxNeckHalfWG * 0.52));
  const coreX0 = Math.max(0, Math.floor(neckCxG - coreSpan));
  const coreX1 = Math.min(segSize - 1, Math.ceil(neckCxG + coreSpan));
  const minCollarYG = Math.min(searchMaxY, Math.round(chinYG + faceHG * 0.16));
  let collarYG = searchMaxY;
  let clothesRun = 0;

  for (let y = minCollarYG; y <= searchMaxY; y++) {
    const row = y * segSize;
    let clothesHits = 0;
    let skinHits = 0;
    let validCols = 0;
    for (let x = coreX0; x <= coreX1; x++) {
      const cat = catGrid[row + x];
      validCols++;
      if (cat === SEG_CLOTHES) clothesHits++;
      else if (cat === SEG_BODY_SKIN) skinHits++;
    }
    if (validCols > 0 && clothesHits / validCols >= 0.45 && skinHits / validCols <= 0.35) {
      clothesRun++;
      if (clothesRun >= 2) {
        collarYG = Math.max(minCollarYG, y - 1);
        break;
      }
    } else {
      clothesRun = 0;
    }
  }

  // Build raw anatomical neck mask:
  //   - Below chinY: strictly `SEG_BODY_SKIN` (never `SEG_HAIR`, `SEG_CLOTHES`, or bg).
  //   - Submental chin-to-neck seam (`lipSafeYG .. chinYG + 0.04*faceH`): allow `SEG_BODY_SKIN`
  //     plus `SEG_FACE_SKIN` strictly outside the mouth/lip guard & inside the curved jaw arc.
  const rawNeck = new Uint8Array(total);
  const blocked = new Uint8Array(total);
  const jawEdgeLeftG = toGrid(Math.min(fullLm.chinJawLeft.x, fullLm.chinLeft.x));
  const jawEdgeRightG = toGrid(Math.max(fullLm.chinJawRight.x, fullLm.chinRight.x));
  const jawBridgeMaxY = chinYG + faceHG * 0.05;

  for (let y = winY0; y <= collarYG; y++) {
    const row = y * segSize;
    const isSubmentalBand = y <= jawBridgeMaxY;
    for (let x = winX0; x <= winX1; x++) {
      const idx = row + x;
      const cat = catGrid[idx];
      if (cat === SEG_HAIR || cat === SEG_CLOTHES) {
        blocked[idx] = 1;
        continue;
      }
      if (cat === SEG_BODY_SKIN) {
        rawNeck[idx] = 1;
      } else if (
        isSubmentalBand &&
        cat === SEG_FACE_SKIN &&
        y >= chinYG - faceHG * 0.09 &&
        x >= jawEdgeLeftG - faceHG * 0.06 &&
        x <= jawEdgeRightG + faceHG * 0.06
      ) {
        // Gentle curved mandible underside exclusion so cheeks stay untouched.
        const nx = (x - neckCxG) / Math.max(6, maxNeckHalfWG);
        const minSubY = chinYG - faceHG * 0.09 * Math.max(0, 1 - nx * nx * 1.15);
        if (y >= minSubY) {
          rawNeck[idx] = 1;
        }
      }
    }
  }

  // Seal tiny shadow/necklace/crease pinholes inside the neck column.
  const closedNeck = morphClose3x3(rawNeck, segSize);
  for (let i = 0; i < total; i++) {
    if (blocked[i]) closedNeck[i] = 0;
  }

  // Also close narrow horizontal shadow creases inside each row (<= 10px, never crossing clothes/hair).
  for (let y = Math.max(winY0, Math.floor(chinYG - faceHG * 0.04)); y <= collarYG; y++) {
    const row = y * segSize;
    let firstX = -1;
    let lastX = -1;
    for (let x = winX0; x <= winX1; x++) {
      if (closedNeck[row + x]) {
        if (firstX < 0) firstX = x;
        lastX = x;
      }
    }
    if (firstX >= 0 && lastX > firstX + 1) {
      let gapStart = -1;
      for (let x = firstX + 1; x < lastX; x++) {
        const idx = row + x;
        if (!closedNeck[idx] && !blocked[idx]) {
          if (gapStart < 0) gapStart = x;
        } else {
          if (gapStart >= 0 && x - gapStart <= 12) {
            for (let gx = gapStart; gx < x; gx++) closedNeck[row + gx] = 1;
          }
          gapStart = -1;
        }
      }
    }
  }

  // Keep only the main cervical connected component anchored closest to (neckCxG, chinYG + 0.22*faceHG).
  const targetXG = neckCxG;
  const targetYG = Math.min(collarYG, chinYG + faceHG * 0.22);
  const visited = new Uint8Array(total);
  const queue = new Int32Array(total);
  let bestComp: number[] = [];
  let bestScore = -1;

  for (let i = 0; i < total; i++) {
    if (!closedNeck[i] || visited[i]) continue;
    const comp: number[] = [];
    let head = 0;
    let tail = 0;
    let sumX = 0;
    let sumY = 0;
    queue[tail++] = i;
    visited[i] = 1;
    while (head < tail) {
      const cur = queue[head++];
      comp.push(cur);
      const x = cur % segSize;
      const y = (cur - x) / segSize;
      sumX += x;
      sumY += y;
      if (x > 0 && closedNeck[cur - 1] && !visited[cur - 1]) {
        visited[cur - 1] = 1;
        queue[tail++] = cur - 1;
      }
      if (x + 1 < segSize && closedNeck[cur + 1] && !visited[cur + 1]) {
        visited[cur + 1] = 1;
        queue[tail++] = cur + 1;
      }
      if (y > 0 && closedNeck[cur - segSize] && !visited[cur - segSize]) {
        visited[cur - segSize] = 1;
        queue[tail++] = cur - segSize;
      }
      if (y + 1 < segSize && closedNeck[cur + segSize] && !visited[cur + segSize]) {
        visited[cur + segSize] = 1;
        queue[tail++] = cur + segSize;
      }
    }
    if (comp.length < 32) continue;
    const cx = sumX / comp.length;
    const cy = sumY / comp.length;
    const dist = Math.hypot((cx - targetXG) / Math.max(8, maxNeckHalfWG), (cy - targetYG) / Math.max(8, faceHG));
    const score = comp.length / (1 + dist * 2.4);
    if (score > bestScore) {
      bestScore = score;
      bestComp = comp;
    }
  }

  // Fallback for portraits where MediaPipe tags the shadowed neck as FACE_SKIN or OTHERS right under chin.
  if (bestComp.length < 36) {
    throw new Error('未识别到清晰的裸露颈部区域（可能为高领/围巾/长发遮挡），系统将继续保持默认颈部平滑衔接');
  }

  // Compute refined anatomical neck bounds & ensure gentle upward taper under chin for zero slit.
  const finalNeck = new Uint8Array(total);
  let minNX = segSize;
  let maxNX = 0;
  let minNY = segSize;
  let maxNY = 0;
  for (let k = 0; k < bestComp.length; k++) {
    const idx = bestComp[k];
    finalNeck[idx] = 1;
    const x = idx % segSize;
    const y = (idx - x) / segSize;
    if (x < minNX) minNX = x;
    if (x > maxNX) maxNX = x;
    if (y < minNY) minNY = y;
    if (y > maxNY) maxNY = y;
  }

  // Subtle upward submental collar cap (adds 3..5 rows of matching-width skin anchor directly
  // behind the chin bottom so tilting the head up never flashes a horizontal gap).
  const topSampleY = Math.min(segSize - 1, minNY + 1);
  let capL = segSize;
  let capR = -1;
  for (let x = winX0; x <= winX1; x++) {
    if (finalNeck[topSampleY * segSize + x]) {
      if (x < capL) capL = x;
      if (x > capR) capR = x;
    }
  }
  const bridgeTopY = Math.max(winY0, Math.floor(chinYG - faceHG * 0.12));
  if (capR > capL + 4 && minNY > bridgeTopY) {
    const padRows = Math.min(minNY - bridgeTopY, Math.max(4, Math.round(faceHG * 0.14)));
    for (let dy = 1; dy <= padRows; dy++) {
      const y = minNY - dy;
      if (y < bridgeTopY) break;
      const taper = Math.round((dy / Math.max(1, padRows)) * Math.max(1, (capR - capL) * 0.08));
      const row = y * segSize;
      for (let x = capL + taper; x <= capR - taper; x++) {
        if (!blocked[row + x]) {
          finalNeck[row + x] = 1;
        }
      }
    }
    minNY = Math.max(bridgeTopY, minNY - padRows);
  }

  const mask256 = document.createElement('canvas');
  mask256.width = segSize;
  mask256.height = segSize;
  const m256Ctx = mask256.getContext('2d');
  if (!m256Ctx) {
    throw new Error('无法创建颈部遮罩画布');
  }
  const mImg = m256Ctx.createImageData(segSize, segSize);
  const md = mImg.data;
  let neckCount = 0;
  for (let i = 0; i < total; i++) {
    if (!finalNeck[i]) continue;
    neckCount++;
    const o = i * 4;
    md[o] = 45;
    md[o + 1] = 212;
    md[o + 2] = 191;
    md[o + 3] = 255;
  }
  m256Ctx.putImageData(mImg, 0, 0);

  const outCanvas = document.createElement('canvas');
  outCanvas.width = outSize;
  outCanvas.height = outSize;
  const oCtx = outCanvas.getContext('2d');
  if (!oCtx) {
    throw new Error('无法输出颈部遮罩画布');
  }
  oCtx.save();
  try {
    oCtx.filter = 'blur(1.4px)';
  } catch {
    // Ignore if filter unsupported
  }
  oCtx.drawImage(mask256, 0, 0, outSize, outSize);
  oCtx.restore();

  const coveragePct = Math.round((neckCount / total) * 1000) / 10;
  return {
    detected: true,
    neckMaskDataUrl: outCanvas.toDataURL('image/png'),
    topYNorm: minNY / segSize,
    collarYNorm: (maxNY + 1) / segSize,
    widthNorm: (maxNX - minNX + 1) / segSize,
    coveragePct,
    summary: `MediaPipe 已识别颈部轮廓（覆盖约 ${coveragePct}%，已自动贴合下颌线并锁定衣领边界）`,
  };
}


