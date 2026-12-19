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
  cloneLandmarks,
  DEFAULT_EYE_CUSTOM_CONFIG,
  DEFAULT_FACEMESH_DEPTH,
  DEFAULT_HAIR_SWAY,
} from '../../core/anchorStorage';
import type { FaceLandmarks, HeadFaceMeshData, HeadSphereConfig, Point2D } from '../../core/types';

const MEDIAPIPE_WASM_URL =
  'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.5.0/wasm';
const FACE_LANDMARKER_MODEL_URL =
  'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/latest/face_landmarker.task';
const IMAGE_SEGMENTER_MODEL_URL =
  'https://storage.googleapis.com/mediapipe-models/image_segmenter/selfie_multiclass_256x256/float32/latest/selfie_multiclass_256x256.tflite';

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
}

let _runtimePromise: Promise<CachedRuntime> | null = null;
let _faceLandmarkerPromise: Promise<FaceLandmarker> | null = null;
let _tfliteFilterDepth = 0;
let _origConsoleError: typeof console.error | null = null;

function isBenignTfliteInfoLog(args: unknown[]): boolean {
  if (args.length === 0 || args.length > 2) return false;
  return args.some(
    (arg) =>
      typeof arg === 'string' &&
      /^INFO:\s+Created TensorFlow Lite XNNPACK delegate\b/i.test(arg.trim())
  );
}

function enterBenignTfliteLogFilter(): void {
  if (_tfliteFilterDepth === 0) {
    const prevError = console.error;
    _origConsoleError = prevError;
    console.error = (...args: unknown[]) => {
      if (isBenignTfliteInfoLog(args)) {
        return;
      }
      prevError.apply(console, args);
    };
  }
  _tfliteFilterDepth += 1;
}

function exitBenignTfliteLogFilter(): void {
  _tfliteFilterDepth = Math.max(0, _tfliteFilterDepth - 1);
  if (_tfliteFilterDepth === 0 && _origConsoleError) {
    console.error = _origConsoleError;
    _origConsoleError = null;
  }
}

function withFilteredTfliteInfoSync<T>(fn: () => T): T {
  enterBenignTfliteLogFilter();
  try {
    return fn();
  } finally {
    exitBenignTfliteLogFilter();
  }
}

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

function percentile(sorted: number[], p: number): number {
  if (sorted.length === 0) return 0;
  const idx = clamp(Math.floor((sorted.length - 1) * p), 0, sorted.length - 1);
  return sorted[idx];
}

async function getOrCreateFaceLandmarker(
  onProgress?: (msg: string) => void
): Promise<FaceLandmarker> {
  if (_faceLandmarkerPromise) return _faceLandmarkerPromise;

  _faceLandmarkerPromise = (async () => {
    enterBenignTfliteLogFilter();
    try {
      onProgress?.('正在加载 MediaPipe 视觉引擎...');
      const vision = await import('@mediapipe/tasks-vision');
      const fileset = await vision.FilesetResolver.forVisionTasks(MEDIAPIPE_WASM_URL);

      onProgress?.('正在加载人脸 478 点 3D 模型...');
      try {
        return await vision.FaceLandmarker.createFromOptions(fileset, {
          baseOptions: {
            modelAssetPath: FACE_LANDMARKER_MODEL_URL,
            delegate: 'GPU',
          },
          runningMode: 'IMAGE',
          numFaces: 1,
          outputFaceBlendshapes: false,
          outputFacialTransformationMatrixes: true,
          minFaceDetectionConfidence: 0.35,
          minFacePresenceConfidence: 0.35,
        });
      } catch {
        return await vision.FaceLandmarker.createFromOptions(fileset, {
          baseOptions: {
            modelAssetPath: FACE_LANDMARKER_MODEL_URL,
            delegate: 'CPU',
          },
          runningMode: 'IMAGE',
          numFaces: 1,
          outputFaceBlendshapes: false,
          outputFacialTransformationMatrixes: true,
          minFaceDetectionConfidence: 0.35,
          minFacePresenceConfidence: 0.35,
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
      const vision = await import('@mediapipe/tasks-vision');
      const fileset = await vision.FilesetResolver.forVisionTasks(MEDIAPIPE_WASM_URL);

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

      return { faceLandmarker, imageSegmenter };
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
  // Detect mirrored photos via iris horizontal positions.
  const irisA = rawLm[468] ?? rawLm[159];
  const irisB = rawLm[473] ?? rawLm[386];
  const swapEyes = irisA.x > irisB.x;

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

    const bottom = toPt(rawLm[spec.bottomIdx] ?? rawLm[spec.fallbackBottomIdx]);
    const top = toPt(rawLm[spec.topIdx] ?? rawLm[spec.fallbackTopIdx]);

    // Upward normal pointing from lower lid toward upper lid / brow (works for tilted faces).
    let nx = -uy;
    let ny = ux;
    const topDot = (top.x - inner.x) * nx + (top.y - inner.y) * ny;
    if (topDot < 0) {
      nx = -nx;
      ny = -ny;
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

    // Iris bounds (4 perimeter landmarks when present)
    const irisPts = spec.irisIndices.map((i) => rawLm[i]).filter(Boolean).map(toPt);
    const fallbackR = eyeWidth * 0.26;
    const irisBounds = irisPts.length >= 4
      ? {
          top: { x: round1(center.x), y: round1(Math.min(...irisPts.map((p) => p.y))) },
          bottom: { x: round1(center.x), y: round1(Math.max(...irisPts.map((p) => p.y))) },
          left: { x: round1(Math.min(...irisPts.map((p) => p.x))), y: round1(center.y) },
          right: { x: round1(Math.max(...irisPts.map((p) => p.x))), y: round1(center.y) },
        }
      : {
          top: { x: center.x, y: round1(center.y - fallbackR) },
          bottom: { x: center.x, y: round1(center.y + fallbackR) },
          left: { x: round1(center.x - fallbackR), y: center.y },
          right: { x: round1(center.x + fallbackR), y: center.y },
        };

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

  if (enableNativeLidMode) {
    target.leftEyeConfig = {
      ...DEFAULT_EYE_CUSTOM_CONFIG,
      ...(target.leftEyeConfig ?? {}),
      eyeRenderMode: 'native-lid',
    };
    target.rightEyeConfig = {
      ...DEFAULT_EYE_CUSTOM_CONFIG,
      ...(target.rightEyeConfig ?? {}),
      eyeRenderMode: 'native-lid',
    };
  }
}

/**
 * Fast eyes-only MediaPipe detection: extracts full 16-point eye contours,
 * 5-point upper eyelid dermis creases, and iris bounds for both eyes, and
 * enables `native-lid` mode without modifying head/mouth/brow/body anchors.
 */
export async function detectEyeContoursWithMediaPipe(
  source: HTMLCanvasElement | HTMLImageElement,
  baseLandmarks: FaceLandmarks,
  onProgress?: (msg: string) => void
): Promise<MediaPipeEyeFitResult> {
  const canvas = prepareSourceCanvas(source);
  const faceLandmarker = await getOrCreateFaceLandmarker(onProgress);

  onProgress?.('正在识别双眼 16 点轮廓与上眼睑折痕...');
  const faceRes = withFilteredTfliteInfoSync(() => faceLandmarker.detect(canvas));
  const rawLm = faceRes.faceLandmarks?.[0];

  if (!rawLm || rawLm.length < 468) {
    throw new Error('未检测到清晰的双眼轮廓（卡通/动物头像请手动微调眼眶锚点）');
  }

  const eyes = extractPreciseEyeContours(rawLm);
  const updated = cloneLandmarks(baseLandmarks);
  applyExtractedEyesToLandmarks(updated, eyes, true);

  const leftContourCount = 8 + eyes.left.upperExtra.length + eyes.left.lowerExtra.length;
  const rightContourCount = 8 + eyes.right.upperExtra.length + eyes.right.lowerExtra.length;
  const leftHiddenCount = 3 + eyes.left.hiddenExtra.length;
  const rightHiddenCount = 3 + eyes.right.hiddenExtra.length;

  return {
    detected: true,
    landmarks: updated,
    leftContourCount,
    rightContourCount,
    leftHiddenCount,
    rightHiddenCount,
    summary: `已识别双眼轮廓（左 ${leftContourCount} 点 / 右 ${rightContourCount} 点 + 上眼睑各 ${leftHiddenCount} 点）· 已切换原眼直驱眨眼`,
  };
}

/**
 * Extract yaw degrees from MediaPipe 4x4 column-major facial transformation matrix
 * when available, falling back to nose-tip vs cheek horizontal asymmetry.
 */
function estimateHeadYawDeg(
  lm: NormPt3[],
  matrixData?: Float32Array | number[]
): number {
  if (matrixData && matrixData.length >= 16) {
    // Column-major 4x4 rotation matrix: forward Z axis column is [m8, m9, m10]
    const zx = matrixData[8];
    const zz = matrixData[10];
    const yawRad = Math.atan2(zx, zz);
    const deg = (yawRad * 180) / Math.PI;
    if (Number.isFinite(deg)) {
      return round1(clamp(deg, -65, 65));
    }
  }
  const nose = lm[1];
  const cheekL = lm[234];
  const cheekR = lm[454];
  if (!nose || !cheekL || !cheekR) return 0;
  const span = Math.max(1e-4, Math.hypot(cheekR.x - cheekL.x, cheekR.y - cheekL.y));
  const midX = (cheekL.x + cheekR.x) * 0.5;
  const ratio = clamp((nose.x - midX) / (span * 0.5), -0.95, 0.95);
  return round1((Math.asin(ratio) * 180) / Math.PI);
}

/**
 * Build a temporary square HTMLCanvasElement from any image source if needed,
 * matching the 0..1000 landmark coordinate space.
 */
function prepareSourceCanvas(source: HTMLCanvasElement | HTMLImageElement): HTMLCanvasElement {
  if (source instanceof HTMLCanvasElement) {
    return source;
  }
  const size = Math.max(256, Math.min(1024, Math.max(source.naturalWidth || 512, source.naturalHeight || 512)));
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  if (ctx) {
    const nw = source.naturalWidth || size;
    const nh = source.naturalHeight || size;
    const scale = Math.max(size / nw, size / nh);
    const dw = nw * scale;
    const dh = nh * scale;
    ctx.drawImage(source, (size - dw) * 0.5, (size - dh) * 0.5, dw, dh);
  }
  return c;
}

/**
 * Run MediaPipe FaceLandmarker + multiclass ImageSegmenter on the portrait buffer
 * and return both precise facial anchors and the tightest rigid 3D head capsule.
 */
export async function detectHeadCapsuleWithMediaPipe(
  source: HTMLCanvasElement | HTMLImageElement,
  baseLandmarks: FaceLandmarks,
  onProgress?: (msg: string) => void
): Promise<MediaPipeHeadFitResult> {
  const canvas = prepareSourceCanvas(source);
  const { faceLandmarker, imageSegmenter } = await getOrCreateRuntime(onProgress);

  onProgress?.('正在分析面部 3D 关键点与头型...');
  const faceRes = withFilteredTfliteInfoSync(() => faceLandmarker.detect(canvas));
  const rawLm = faceRes.faceLandmarks?.[0];

  if (!rawLm || rawLm.length < 468) {
    throw new Error('未检测到清晰的人脸（卡通/动物头像请继续使用手动球体锚点贴合）');
  }

  // Extract viewer-left vs viewer-right 16-pt eye contours, upper lid creases & iris bounds.
  const extractedEyes = extractPreciseEyeContours(rawLm);
  const { swapEyes } = extractedEyes;
  const vLeftCenter = extractedEyes.left.center;
  const vRightCenter = extractedEyes.right.center;
  const eyeIdx = (rightSideIdx: number, leftSideIdx: number) =>
    swapEyes ? leftSideIdx : rightSideIdx;

  // Eyebrows (viewer-left vs viewer-right)
  const vLeftBrowInner = toPt(rawLm[eyeIdx(107, 336)]);
  const vLeftBrowPeak = toPt(rawLm[eyeIdx(105, 334)]);
  const vLeftBrowTail = toPt(rawLm[eyeIdx(70, 300)]);
  const vRightBrowInner = toPt(rawLm[eyeIdx(336, 107)]);
  const vRightBrowPeak = toPt(rawLm[eyeIdx(334, 105)]);
  const vRightBrowTail = toPt(rawLm[eyeIdx(300, 70)]);

  // Mouth outer & inner lips (swap left/right corners if mirrored)
  const mCornerA = toPt(rawLm[61]);
  const mCornerB = toPt(rawLm[291]);
  const mouthLeft = mCornerA.x <= mCornerB.x ? mCornerA : mCornerB;
  const mouthRight = mCornerA.x <= mCornerB.x ? mCornerB : mCornerA;
  const miCornerA = toPt(rawLm[78]);
  const miCornerB = toPt(rawLm[308]);
  const innerCornerLeft = miCornerA.x <= miCornerB.x ? miCornerA : miCornerB;
  const innerCornerRight = miCornerA.x <= miCornerB.x ? miCornerB : miCornerA;

  const upperLip = toPt(rawLm[0]);
  const lowerLip = toPt(rawLm[17]);
  const ulA = toPt(rawLm[37]);
  const ulB = toPt(rawLm[267]);
  const [upperLipLeft, upperLipRight] = ulA.x <= ulB.x ? [ulA, ulB] : [ulB, ulA];
  const llA = toPt(rawLm[84]);
  const llB = toPt(rawLm[314]);
  const [lowerLipLeft, lowerLipRight] = llA.x <= llB.x ? [llA, llB] : [llB, llA];
  const upperInnerLip = toPt(rawLm[13]);
  const lowerInnerLip = toPt(rawLm[14]);
  const mouthOpenCenter: Point2D = {
    x: round1((upperInnerLip.x + lowerInnerLip.x) * 0.5),
    y: round1((upperInnerLip.y + lowerInnerLip.y) * 0.5),
  };

  // Chin, jaw & face oval (ordered viewer-left / viewer-right)
  const chinBottom = toPt(rawLm[152]);
  const clA = toPt(rawLm[149]);
  const clB = toPt(rawLm[378]);
  const [chinLeft, chinRight] = clA.x <= clB.x ? [clA, clB] : [clB, clA];
  const jlA = toPt(rawLm[172]);
  const jlB = toPt(rawLm[397]);
  const [chinJawLeft, chinJawRight] = jlA.x <= jlB.x ? [jlA, jlB] : [jlB, jlA];

  const faceTop = toPt(rawLm[10]);
  const ftA = toPt(rawLm[54]);
  const ftB = toPt(rawLm[284]);
  const [faceTempleLeft, faceTempleRight] = ftA.x <= ftB.x ? [ftA, ftB] : [ftB, ftA];
  const fcA = toPt(rawLm[234]);
  const fcB = toPt(rawLm[454]);
  const [faceCheekLeft, faceCheekRight] = fcA.x <= fcB.x ? [fcA, fcB] : [fcB, fcA];

  // Eye-axis head roll angle (tilt) so the rigid capsule hugs tilted heads.
  const eyeMidX = (vLeftCenter.x + vRightCenter.x) * 0.5;
  const eyeMidY = (vLeftCenter.y + vRightCenter.y) * 0.5;
  const rawTiltDeg =
    (Math.atan2(vRightCenter.y - vLeftCenter.y, vRightCenter.x - vLeftCenter.x) * 180) / Math.PI;
  const headTiltDeg = Math.abs(rawTiltDeg) < 2.2 ? 0 : round1(clamp(rawTiltDeg, -28, 28));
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

  const eyeSpan = Math.max(40, Math.hypot(vRightCenter.x - vLeftCenter.x, vRightCenter.y - vLeftCenter.y));
  const chinLocal = toLocal(chinBottom.x, chinBottom.y);
  const faceH = Math.max(60, chinLocal.v, eyeSpan * 0.9);

  // Collect head-local coordinates from the 36-point MediaPipe face oval first.
  const ovalU: number[] = [];
  const ovalV: number[] = [];
  let minFaceZ = Infinity;
  let maxFaceZ = -Infinity;
  for (const idx of FACE_OVAL_INDICES) {
    const p = rawLm[idx];
    if (!p) continue;
    const loc = toLocal(p.x * 1000, p.y * 1000);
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
  let capUMin = faceUMin - faceWidth * 0.12;
  let capUMax = faceUMax + faceWidth * 0.12;
  let capVMin = faceVMin - faceH * 0.36;
  let capVMax = faceVMax + faceH * 0.04;

  // Optional hair anchor coordinates refined from ImageSegmenter.
  let hairTopPt: Point2D = fromLocal(0, capVMin + 8);
  let hairLeftPt: Point2D = fromLocal(capUMin + 8, faceVMin * 0.35);
  let hairRightPt: Point2D = fromLocal(capUMax - 8, faceVMin * 0.35);
  let hairDetected = false;
  let usedSegmentation = false;
  let collarTopV = faceVMax + faceH * 0.24;
  let hairMaskDataUrl: string | undefined;

  // Run multiclass ImageSegmenter to hug actual hair crown, volume, ears & accessories
  // while strictly excluding clothes/shoulders below the jawline!
  if (imageSegmenter) {
    onProgress?.('正在分割头发与头部轮廓生成最匹配刚性胶囊...');
    const segRes = withFilteredTfliteInfoSync(() => imageSegmenter.segment(canvas));
    try {
      const mask = segRes.categoryMask;
      if (mask) {
        const mw = mask.width;
        const mh = mask.height;
        const data = mask.getAsUint8Array();
        const headU: number[] = [];
        const headV: number[] = [];
        const hairU: number[] = [];
        const hairV: number[] = [];
        const clothesV: number[] = [];

        const stride = mw > 320 ? 2 : 1;
        const hairFloorV = faceVMax + faceH * 0.11; // strictly exclude chest-draped long hair
        const hairMaxHalfW = faceWidth * 1.18;
        const accFloorV = faceVMax + faceH * 0.03;

        // Build compact 256x256 alpha mask canvas so the 3D Face Mesh hair/back-head
        // layer hugs the exact hair, ears, face & accessories with zero collar/shoulders.
        const segOutSize = 256;
        const segCanvas = document.createElement('canvas');
        segCanvas.width = segOutSize;
        segCanvas.height = segOutSize;
        const segCtx = segCanvas.getContext('2d');
        const segImg = segCtx ? segCtx.createImageData(segOutSize, segOutSize) : null;
        const segOutData = segImg?.data ?? null;

        for (let y = 0; y < mh; y += stride) {
          const py = ((y + 0.5) / mh) * 1000;
          for (let x = 0; x < mw; x += stride) {
            const cat = data[y * mw + x];
            if (cat === 0) continue;
            const px = ((x + 0.5) / mw) * 1000;
            const loc = toLocal(px, py);
            let keepInHeadMask = false;

            if (cat === SEG_CLOTHES) {
              if (Math.abs(loc.u) < faceWidth * 0.65 && loc.v > faceVMax - faceH * 0.05) {
                clothesV.push(loc.v);
              }
              continue;
            }
            if (Math.abs(loc.u) > hairMaxHalfW) continue;

            if (cat === SEG_FACE_SKIN) {
              if (loc.v <= faceVMax + faceH * 0.06) {
                headU.push(loc.u);
                headV.push(loc.v);
                keepInHeadMask = true;
              }
            } else if (cat === SEG_HAIR) {
              if (loc.v <= hairFloorV) {
                headU.push(loc.u);
                headV.push(loc.v);
                hairU.push(loc.u);
                hairV.push(loc.v);
                keepInHeadMask = true;
              }
            } else if (cat === SEG_BODY_SKIN) {
              // Ears/temples sit above the chin; ignore the neck column below the jaw.
              if (loc.v <= faceVMax - faceH * 0.06 && Math.abs(loc.u) <= faceWidth * 0.85) {
                headU.push(loc.u);
                headV.push(loc.v);
                keepInHeadMask = true;
              }
            } else if (cat === SEG_OTHERS) {
              // Glasses, hats, headphones, headbands adjacent to the head.
              if (loc.v <= accFloorV && loc.v >= faceVMin - faceH * 0.95) {
                headU.push(loc.u);
                headV.push(loc.v);
                keepInHeadMask = true;
              }
            }

            if (keepInHeadMask && segOutData) {
              const ox = Math.min(segOutSize - 1, Math.floor((x / mw) * segOutSize));
              const oy = Math.min(segOutSize - 1, Math.floor((y / mh) * segOutSize));
              const op = (oy * segOutSize + ox) * 4;
              segOutData[op] = 255;
              segOutData[op + 1] = 255;
              segOutData[op + 2] = 255;
              segOutData[op + 3] = 255;
            }
          }
        }

        if (segCtx && segImg && headU.length >= 60) {
          segCtx.putImageData(segImg, 0, 0);
          // Smooth tiny stair-steps from 256px category grid cleanly once at detect time.
          const smoothCanvas = document.createElement('canvas');
          smoothCanvas.width = segOutSize;
          smoothCanvas.height = segOutSize;
          const smCtx = smoothCanvas.getContext('2d');
          if (smCtx) {
            smCtx.filter = 'blur(1.4px)';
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

          const segUMin = percentile(headU, 0.006);
          const segUMax = percentile(headU, 0.994);
          const segVMin = percentile(headV, 0.006);
          const segVMax = percentile(headV, 0.992);

          // Union with MediaPipe face oval so no ear/cheek/chin ever gets clipped.
          const padSide = faceWidth * 0.04;
          const padTop = faceH * 0.05;
          capUMin = Math.min(faceUMin - faceWidth * 0.06, segUMin - padSide);
          capUMax = Math.max(faceUMax + faceWidth * 0.06, segUMax + padSide);
          capVMin = Math.min(faceVMin - faceH * 0.14, segVMin - padTop);
          capVMax = Math.max(faceVMax + faceH * 0.02, Math.min(faceVMax + faceH * 0.10, segVMax + faceH * 0.02));
        }

        if (hairU.length >= 25) {
          hairDetected = true;
          hairU.sort((a, b) => a - b);
          hairV.sort((a, b) => a - b);
          const hMinU = percentile(hairU, 0.02);
          const hMaxU = percentile(hairU, 0.98);
          const hMinV = percentile(hairV, 0.02);
          hairTopPt = fromLocal((hMinU + hMaxU) * 0.5, hMinV);
          hairLeftPt = fromLocal(hMinU, Math.min(0, hMinV * 0.3));
          hairRightPt = fromLocal(hMaxU, Math.min(0, hMinV * 0.3));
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
  // round/chibi heads stay near-spherical; oval/tall hair heads gain a straighter rigid shaft.
  const aspect = ry / Math.max(1, rx);
  const capsuleStraight = round2(clamp((aspect - 0.96) * 0.72, 0.06, 0.44));

  // Estimate 3D depth radius ratio from MediaPipe's normalized Z-span of the face oval.
  const faceZSpan = Number.isFinite(minFaceZ) && Number.isFinite(maxFaceZ)
    ? Math.max(0.01, (maxFaceZ - minFaceZ) * 1000)
    : faceWidth * 0.45;
  const depthScale = round2(clamp((faceZSpan / Math.max(40, faceWidth)) * 1.55, 0.74, 1.08));

  // Cervical neck pivot: right below chin, strictly above the collar/clothes line.
  const headYawDeg = estimateHeadYawDeg(
    rawLm,
    faceRes.facialTransformationMatrixes?.[0]?.data
  );
  const yawSin = Math.sin((headYawDeg * Math.PI) / 180);
  const desiredPivotV = Math.min(collarTopV - faceH * 0.04, faceVMax + faceH * 0.14);
  const pivotV = Math.max(faceVMax + 6, desiredPivotV);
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
    // MediaPipe z is negative closer to camera -> invert so nose tip is positive (+Z).
    meshVerts[o + 2] = round1(clamp((zRef - p.z) * 1000, -120, 180));
  }
  const meshData: HeadFaceMeshData = {
    verts: meshVerts,
    ...(hairMaskDataUrl ? { hairMaskDataUrl } : {}),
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

  // Build updated precise FaceLandmarks preserving user's unrelated customization configs.
  const updated = cloneLandmarks(baseLandmarks);
  applyExtractedEyesToLandmarks(updated, extractedEyes, false);

  updated.leftBrow = vLeftBrowPeak;
  updated.leftBrowInner = vLeftBrowInner;
  updated.leftBrowPeak = vLeftBrowPeak;
  updated.leftBrowTail = vLeftBrowTail;
  updated.rightBrow = vRightBrowPeak;
  updated.rightBrowInner = vRightBrowInner;
  updated.rightBrowPeak = vRightBrowPeak;
  updated.rightBrowTail = vRightBrowTail;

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
  updated.upperInnerLip = upperInnerLip;
  updated.lowerInnerLip = lowerInnerLip;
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
  updated.faceContourActive = true;

  if (hairDetected) {
    updated.hairTop = hairTopPt;
    updated.hairLeft = hairLeftPt;
    updated.hairRight = hairRightPt;
    updated.hairContourActive = true;
  }

  updated.throat = throatPt;
  updated.headSphere = headSphere;

  if (Math.abs(headYawDeg) >= 12) {
    updated.mouthPerspective = {
      enabled: true,
      yawDeg: round1(clamp(headYawDeg, -60, 60)),
      pitchDeg: updated.mouthPerspective?.pitchDeg ?? 0,
      jawFollowChin: updated.mouthPerspective?.jawFollowChin ?? 0.85,
      teethTongueSync: updated.mouthPerspective?.teethTongueSync ?? 0.85,
      farSideDampen: updated.mouthPerspective?.farSideDampen ?? 0.72,
    };
  }

  const parts = [
    '已生成 468 点真实 3D 人脸网格',
    hairMaskDataUrl ? (hairDetected ? '含分层头发随动遮罩' : '含头型分层遮罩') : '已保留轮廓联动',
  ];
  if (Math.abs(headTiltDeg) >= 2.2) {
    parts.push(`倾角 ${headTiltDeg > 0 ? '+' : ''}${headTiltDeg}°`);
  }
  if (Math.abs(headYawDeg) >= 12) {
    parts.push(`侧脸 ${headYawDeg > 0 ? '+' : ''}${headYawDeg}°`);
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
