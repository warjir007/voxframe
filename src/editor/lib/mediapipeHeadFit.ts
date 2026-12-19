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

async function getOrCreateRuntime(
  onProgress?: (msg: string) => void
): Promise<CachedRuntime> {
  if (_runtimePromise) return _runtimePromise;

  _runtimePromise = (async () => {
    enterBenignTfliteLogFilter();
    try {
      onProgress?.('正在加载 MediaPipe 视觉引擎...');
      const vision = await import('@mediapipe/tasks-vision');
      const fileset = await vision.FilesetResolver.forVisionTasks(MEDIAPIPE_WASM_URL);

    onProgress?.('正在加载人脸 478 点 3D 模型...');
    let faceLandmarker: FaceLandmarker;
    try {
      faceLandmarker = await vision.FaceLandmarker.createFromOptions(fileset, {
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
      faceLandmarker = await vision.FaceLandmarker.createFromOptions(fileset, {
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

  // Extract viewer-left vs viewer-right eyes safely (works for mirrored or front photos).
  const irisA = rawLm[468] ?? rawLm[159];
  const irisB = rawLm[473] ?? rawLm[386];
  const swapEyes = irisA.x > irisB.x;

  // Helper returning landmark index swapped if photo is mirrored.
  const eyeIdx = (rightSideIdx: number, leftSideIdx: number) =>
    swapEyes ? leftSideIdx : rightSideIdx;

  // Viewer-left eye (subject right eye in standard unmirrored photo)
  const vLeftCenter = toPt(rawLm[eyeIdx(468, 473)] ?? rawLm[eyeIdx(159, 386)]);
  const vLeftCornerA = toPt(rawLm[eyeIdx(33, 263)]);
  const vLeftCornerB = toPt(rawLm[eyeIdx(133, 362)]);
  const vLeftOuter = vLeftCornerA.x <= vLeftCornerB.x ? vLeftCornerA : vLeftCornerB;
  const vLeftInner = vLeftCornerA.x <= vLeftCornerB.x ? vLeftCornerB : vLeftCornerA;
  const vLeftTop = toPt(rawLm[eyeIdx(159, 386)]);
  const vLeftBottom = toPt(rawLm[eyeIdx(145, 374)]);
  const vLeftUq1Raw = toPt(rawLm[eyeIdx(158, 385)]);
  const vLeftUq2Raw = toPt(rawLm[eyeIdx(160, 387)]);
  const vLeftLq1Raw = toPt(rawLm[eyeIdx(153, 380)]);
  const vLeftLq2Raw = toPt(rawLm[eyeIdx(144, 373)]);
  const [vLeftUpperQ1, vLeftUpperQ2] =
    Math.abs(vLeftUq1Raw.x - vLeftInner.x) <= Math.abs(vLeftUq2Raw.x - vLeftInner.x)
      ? [vLeftUq1Raw, vLeftUq2Raw]
      : [vLeftUq2Raw, vLeftUq1Raw];
  const [vLeftLowerQ1, vLeftLowerQ2] =
    Math.abs(vLeftLq1Raw.x - vLeftInner.x) <= Math.abs(vLeftLq2Raw.x - vLeftInner.x)
      ? [vLeftLq1Raw, vLeftLq2Raw]
      : [vLeftLq2Raw, vLeftLq1Raw];

  // Viewer-right eye (subject left eye in standard unmirrored photo)
  const vRightCenter = toPt(rawLm[eyeIdx(473, 468)] ?? rawLm[eyeIdx(386, 159)]);
  const vRightCornerA = toPt(rawLm[eyeIdx(263, 33)]);
  const vRightCornerB = toPt(rawLm[eyeIdx(362, 133)]);
  const vRightInner = vRightCornerA.x <= vRightCornerB.x ? vRightCornerA : vRightCornerB;
  const vRightOuter = vRightCornerA.x <= vRightCornerB.x ? vRightCornerB : vRightCornerA;
  const vRightTop = toPt(rawLm[eyeIdx(386, 159)]);
  const vRightBottom = toPt(rawLm[eyeIdx(374, 145)]);
  const vRightUq1Raw = toPt(rawLm[eyeIdx(385, 158)]);
  const vRightUq2Raw = toPt(rawLm[eyeIdx(387, 160)]);
  const vRightLq1Raw = toPt(rawLm[eyeIdx(380, 153)]);
  const vRightLq2Raw = toPt(rawLm[eyeIdx(373, 144)]);
  const [vRightUpperQ1, vRightUpperQ2] =
    Math.abs(vRightUq1Raw.x - vRightInner.x) <= Math.abs(vRightUq2Raw.x - vRightInner.x)
      ? [vRightUq1Raw, vRightUq2Raw]
      : [vRightUq2Raw, vRightUq1Raw];
  const [vRightLowerQ1, vRightLowerQ2] =
    Math.abs(vRightLq1Raw.x - vRightInner.x) <= Math.abs(vRightLq2Raw.x - vRightInner.x)
      ? [vRightLq1Raw, vRightLq2Raw]
      : [vRightLq2Raw, vRightLq1Raw];

  // Iris oval bounds (469..472 and 474..477) when present
  const buildIrisBounds = (indices: number[], center: Point2D, fallbackR: number) => {
    const pts = indices.map((i) => rawLm[i]).filter(Boolean).map(toPt);
    if (pts.length < 4) {
      return {
        top: { x: center.x, y: round1(center.y - fallbackR) },
        bottom: { x: center.x, y: round1(center.y + fallbackR) },
        left: { x: round1(center.x - fallbackR), y: center.y },
        right: { x: round1(center.x + fallbackR), y: center.y },
        radiusPxNorm: fallbackR,
      };
    }
    const minX = Math.min(...pts.map((p) => p.x));
    const maxX = Math.max(...pts.map((p) => p.x));
    const minY = Math.min(...pts.map((p) => p.y));
    const maxY = Math.max(...pts.map((p) => p.y));
    return {
      top: { x: round1(center.x), y: round1(minY) },
      bottom: { x: round1(center.x), y: round1(maxY) },
      left: { x: round1(minX), y: round1(center.y) },
      right: { x: round1(maxX), y: round1(center.y) },
      radiusPxNorm: Math.max(8, (maxX - minX + (maxY - minY)) * 0.25),
    };
  };

  const leftEyeW = Math.max(16, Math.hypot(vLeftOuter.x - vLeftInner.x, vLeftOuter.y - vLeftInner.y));
  const rightEyeW = Math.max(16, Math.hypot(vRightOuter.x - vRightInner.x, vRightOuter.y - vRightInner.y));
  const leftIris = buildIrisBounds(
    swapEyes ? [474, 475, 476, 477] : [469, 470, 471, 472],
    vLeftCenter,
    leftEyeW * 0.26
  );
  const rightIris = buildIrisBounds(
    swapEyes ? [469, 470, 471, 472] : [474, 475, 476, 477],
    vRightCenter,
    rightEyeW * 0.26
  );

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
  updated.leftEye = vLeftCenter;
  updated.leftEyeInner = vLeftInner;
  updated.leftEyeOuter = vLeftOuter;
  updated.leftEyeTop = vLeftTop;
  updated.leftEyeBottom = vLeftBottom;
  updated.leftUpperLidQ1 = vLeftUpperQ1;
  updated.leftUpperLidQ2 = vLeftUpperQ2;
  updated.leftLowerLidQ1 = vLeftLowerQ1;
  updated.leftLowerLidQ2 = vLeftLowerQ2;
  updated.leftIrisTop = leftIris.top;
  updated.leftIrisBottom = leftIris.bottom;
  updated.leftIrisLeft = leftIris.left;
  updated.leftIrisRight = leftIris.right;
  updated.leftEyeRadius = round2(clamp((leftEyeW * 0.62) / 1000, 0.02, 0.16));
  updated.leftEyeContourActive = true;
  updated.leftIrisContourActive = true;

  updated.rightEye = vRightCenter;
  updated.rightEyeInner = vRightInner;
  updated.rightEyeOuter = vRightOuter;
  updated.rightEyeTop = vRightTop;
  updated.rightEyeBottom = vRightBottom;
  updated.rightUpperLidQ1 = vRightUpperQ1;
  updated.rightUpperLidQ2 = vRightUpperQ2;
  updated.rightLowerLidQ1 = vRightLowerQ1;
  updated.rightLowerLidQ2 = vRightLowerQ2;
  updated.rightIrisTop = rightIris.top;
  updated.rightIrisBottom = rightIris.bottom;
  updated.rightIrisLeft = rightIris.left;
  updated.rightIrisRight = rightIris.right;
  updated.rightEyeRadius = round2(clamp((rightEyeW * 0.62) / 1000, 0.02, 0.16));
  updated.rightEyeContourActive = true;
  updated.rightIrisContourActive = true;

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
