// One-click high-precision automated skeleton detection, fusion, width calibration,
// and feathered arm-region boundary mask generation.
//
// Design principles:
//   - Strictly on-demand (zero cost during the 60fps lip-sync/render loop).
//   - Hybrid fusion: combines local MediaPipe PoseLandmarker + HandLandmarker +
//     multiclass ImageSegmenter with server-side Gemini Vision (/api/refine-hands
//     and /api/refine-hand-zoom).
//   - Graceful fallback: works smoothly with MediaPipe-only when Gemini quota/network
//     fails, or Gemini-only on stylized/non-human portraits where MediaPipe finds no pose.
//   - Pure math helpers are exported without DOM dependencies for deterministic unit tests.

import type { HandLandmarker, ImageSegmenter, PoseLandmarker } from '@mediapipe/tasks-vision';
import type {
  ArmSkeletonState,
  BodyRigState,
  FaceLandmarks,
  HandKeypoints21,
  LegSkeletonState,
  Point2D,
} from '../../core/types';
import {
  buildDefaultBodyRigFromFace,
  deriveDefaultArmpitPoint,
  deriveDefaultUpperArmEdgePoint,
  derivePoseHandKeypoints21,
  getFingerCurlsForPose,
  normalizeDetectedBodyRig,
} from '../../player/api/bodyRigEngine';
import {
  ARM_REGION_MASK_RES,
  primeArmRegionMaskCanvas,
} from '../../player/lib/renderer/armRegionMask';
import {
  enterBenignTfliteLogFilter,
  exitBenignTfliteLogFilter,
  withFilteredTfliteInfoSync,
} from './tfliteLogFilter';

const MEDIAPIPE_WASM_URL =
  'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.5.0/wasm';
const POSE_LANDMARKER_HEAVY_URL =
  'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_heavy/float16/latest/pose_landmarker_heavy.task';
const POSE_LANDMARKER_FULL_URL =
  'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_full/float16/latest/pose_landmarker_full.task';
const HAND_LANDMARKER_URL =
  'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/latest/hand_landmarker.task';
const IMAGE_SEGMENTER_MODEL_URL =
  'https://storage.googleapis.com/mediapipe-models/image_segmenter/selfie_multiclass_256x256/float32/latest/selfie_multiclass_256x256.tflite';

// MediaPipe multiclass selfie segmenter categories:
const SEG_BG = 0;
const SEG_HAIR = 1;
const SEG_BODY_SKIN = 2;
const SEG_FACE_SKIN = 3;
const SEG_CLOTHES = 4;

export interface RawLandmarkPt {
  x: number; // 0..1 normalized
  y: number; // 0..1 normalized
  z?: number;
  visibility?: number;
}

export interface DetectedPoseNormalized {
  neck: Point2D;
  chestCenter: Point2D;
  pelvis: Point2D;
  leftArm: {
    shoulder: Point2D;
    elbow: Point2D;
    wrist: Point2D;
    palmCenter: Point2D;
    confidence: number;
    visible: boolean;
  };
  rightArm: {
    shoulder: Point2D;
    elbow: Point2D;
    wrist: Point2D;
    palmCenter: Point2D;
    confidence: number;
    visible: boolean;
  };
  leftLeg?: LegSkeletonState;
  rightLeg?: LegSkeletonState;
  overallConfidence: number;
}

export type AutoRigSource = 'hybrid' | 'mediapipe' | 'gemini-vision' | 'fallback';

export interface AutoSkeletonRigResult {
  rig: BodyRigState;
  armRegionMaskDataUrl?: string;
  source: AutoRigSource;
  hasVisibleArms: boolean;
  hasLegs: boolean;
  hasArmMask: boolean;
  summaryText: string;
}

export interface AutoSkeletonRigOptions {
  squareCanvas: HTMLCanvasElement;
  landmarks: FaceLandmarks;
  speciesOrLabel?: string;
  highResImg?: HTMLImageElement | null;
  onProgress?: (statusText: string) => void;
}

const clamp = (v: number, lo: number, hi: number): number =>
  v < lo ? lo : v > hi ? hi : v;

const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;

const smoothstep = (e0: number, e1: number, x: number): number => {
  const t = clamp((x - e0) / (e1 - e0 || 1e-6), 0, 1);
  return t * t * (3 - 2 * t);
};

const round1 = (v: number): number => Math.round(v * 10) / 10;

const dist = (a: Point2D, b: Point2D): number => Math.hypot(a.x - b.x, a.y - b.y);

function ptTo1000(p: RawLandmarkPt): Point2D {
  return {
    x: round1(clamp(p.x * 1000, 0, 1000)),
    y: round1(clamp(p.y * 1000, 0, 1000)),
  };
}

function midPt(a: Point2D, b: Point2D, t = 0.5): Point2D {
  return {
    x: round1(lerp(a.x, b.x, t)),
    y: round1(lerp(a.y, b.y, t)),
  };
}

function pointToSegDist(
  px: number,
  py: number,
  ax: number,
  ay: number,
  bx: number,
  by: number
): { d: number; t: number } {
  const abx = bx - ax;
  const aby = by - ay;
  const lenSq = abx * abx + aby * aby;
  if (lenSq <= 1e-6) return { d: Math.hypot(px - ax, py - ay), t: 0 };
  const t = clamp(((px - ax) * abx + (py - ay) * aby) / lenSq, 0, 1);
  return { d: Math.hypot(px - (ax + abx * t), py - (ay + aby * t)), t };
}

function safeVis(p: RawLandmarkPt | undefined): number {
  if (!p || !Number.isFinite(p.x) || !Number.isFinite(p.y)) return 0;
  return typeof p.visibility === 'number' && Number.isFinite(p.visibility)
    ? clamp(p.visibility, 0, 1)
    : 0.75;
}

function inFrame(p: RawLandmarkPt | undefined, margin = 0.08): boolean {
  if (!p || !Number.isFinite(p.x) || !Number.isFinite(p.y)) return false;
  return p.x >= -margin && p.x <= 1 + margin && p.y >= -margin && p.y <= 1 + margin;
}

/**
 * Converts MediaPipe's 33 pose landmarks into viewer-oriented (leftArm = viewer left)
 * normalized 0..1000 body, arm, and leg coordinates.
 */
export function parseMediaPipePoseLandmarks(
  raw: RawLandmarkPt[] | undefined
): DetectedPoseNormalized | null {
  if (!raw || raw.length < 25) return null;
  const sA = raw[11];
  const sB = raw[12];
  if (!sA || !sB) return null;
  const sAVis = safeVis(sA);
  const sBVis = safeVis(sB);
  if (sAVis < 0.25 && sBVis < 0.25) return null;

  // Sort strictly by viewer X so leftArm is always viewer LEFT side of the image
  const aIsViewerLeft = sA.x <= sB.x;
  const pickIdx = (idxLeftSubject: number, idxRightSubject: number, viewerLeft: boolean) =>
    viewerLeft ? (aIsViewerLeft ? idxLeftSubject : idxRightSubject) : (aIsViewerLeft ? idxRightSubject : idxLeftSubject);

  const buildArm = (viewerLeft: boolean) => {
    const sh = raw[pickIdx(11, 12, viewerLeft)];
    const el = raw[pickIdx(13, 14, viewerLeft)];
    const wr = raw[pickIdx(15, 16, viewerLeft)];
    const pinky = raw[pickIdx(17, 18, viewerLeft)];
    const index = raw[pickIdx(19, 20, viewerLeft)];
    const thumb = raw[pickIdx(21, 22, viewerLeft)];

    const shVis = safeVis(sh);
    const elVis = safeVis(el);
    const wrVis = safeVis(wr);
    const armConf = clamp(shVis * 0.4 + elVis * 0.35 + wrVis * 0.25, 0, 1);

    const shoulder = ptTo1000(sh);
    const elbow = ptTo1000(el);
    const wrist = ptTo1000(wr);

    let palmCenter: Point2D;
    if (pinky && index && safeVis(pinky) > 0.25 && safeVis(index) > 0.25) {
      const p1 = ptTo1000(pinky);
      const p2 = ptTo1000(index);
      const knuckleMid = midPt(p1, p2, 0.5);
      palmCenter =
        thumb && safeVis(thumb) > 0.25
          ? midPt(midPt(wrist, knuckleMid, 0.58), ptTo1000(thumb), 0.14)
          : midPt(wrist, knuckleMid, 0.55);
    } else {
      const dx = wrist.x - elbow.x;
      const dy = wrist.y - elbow.y;
      const len = Math.max(12, Math.hypot(dx, dy));
      palmCenter = {
        x: round1(clamp(wrist.x + (dx / len) * 26, 0, 1000)),
        y: round1(clamp(wrist.y + (dy / len) * 26, 0, 1000)),
      };
    }

    const visible =
      shVis >= 0.35 &&
      inFrame(sh, 0.12) &&
      (elVis >= 0.28 || wrVis >= 0.28) &&
      (inFrame(el, 0.22) || inFrame(wr, 0.22));

    return { shoulder, elbow, wrist, palmCenter, confidence: armConf, visible };
  };

  const leftArm = buildArm(true);
  const rightArm = buildArm(false);

  const hA = raw[23];
  const hB = raw[24];
  const lHipRaw = raw[pickIdx(23, 24, true)];
  const rHipRaw = raw[pickIdx(23, 24, false)];
  const hipVis = Math.max(safeVis(hA), safeVis(hB));
  const shoulderMid = midPt(leftArm.shoulder, rightArm.shoulder, 0.5);
  const shoulderSpan = Math.max(60, dist(leftArm.shoulder, rightArm.shoulder));

  const pelvis: Point2D =
    hA && hB && hipVis >= 0.25
      ? midPt(ptTo1000(hA), ptTo1000(hB), 0.5)
      : {
          x: shoulderMid.x,
          y: round1(clamp(shoulderMid.y + shoulderSpan * 1.45, 200, 990)),
        };

  const noseRaw = raw[0];
  const neck: Point2D =
    noseRaw && safeVis(noseRaw) > 0.3
      ? {
          x: round1(lerp(shoulderMid.x, noseRaw.x * 1000, 0.18)),
          y: round1(lerp(shoulderMid.y, noseRaw.y * 1000, 0.24)),
        }
      : {
          x: shoulderMid.x,
          y: round1(clamp(shoulderMid.y - shoulderSpan * 0.18, 40, 920)),
        };
  const chestCenter = midPt(shoulderMid, pelvis, 0.34);

  const buildLeg = (viewerLeft: boolean): LegSkeletonState | undefined => {
    const hipRaw = viewerLeft ? lHipRaw : rHipRaw;
    const kneeRaw = raw[pickIdx(25, 26, viewerLeft)];
    const ankleRaw = raw[pickIdx(27, 28, viewerLeft)];
    const footRaw = raw[pickIdx(31, 32, viewerLeft)];
    const hv = safeVis(hipRaw);
    const kv = safeVis(kneeRaw);
    const av = safeVis(ankleRaw);
    const legVisible = hv >= 0.38 && kv >= 0.32 && inFrame(hipRaw, 0.08) && inFrame(kneeRaw, 0.18);
    if (!legVisible) return undefined;
    const hip = ptTo1000(hipRaw);
    const knee = ptTo1000(kneeRaw);
    const ankle =
      ankleRaw && av >= 0.25
        ? ptTo1000(ankleRaw)
        : {
            x: knee.x,
            y: round1(clamp(knee.y + dist(hip, knee) * 0.92, 0, 1000)),
          };
    const footCenter =
      footRaw && safeVis(footRaw) >= 0.25
        ? ptTo1000(footRaw)
        : { x: ankle.x, y: round1(clamp(ankle.y + 22, 0, 1000)) };
    const legW = clamp(shoulderSpan * 0.24, 24, 72);
    return {
      hip,
      knee,
      ankle,
      footCenter,
      thighWidth: round1(legW),
      shinWidth: round1(legW * 0.78),
      footRadius: round1(legW * 0.72),
      side: viewerLeft ? 'left' : 'right',
      confidence: round1(clamp(hv * 0.4 + kv * 0.35 + av * 0.25, 0, 1)),
      visible: true,
      zLayer: 'front-of-torso',
    };
  };

  const leftLeg = buildLeg(true);
  const rightLeg = buildLeg(false);

  const armConfAvg = (leftArm.confidence + rightArm.confidence) * 0.5;
  return {
    neck,
    chestCenter,
    pelvis,
    leftArm,
    rightArm,
    leftLeg,
    rightLeg,
    overallConfidence: clamp(Math.max(sAVis, sBVis) * 0.45 + armConfAvg * 0.55, 0, 1),
  };
}

/**
 * Converts MediaPipe's 21 hand landmarks (0..1) into HandKeypoints21 (0..1000).
 */
export function convertMediaPipeHand21(lm: RawLandmarkPt[]): HandKeypoints21 | null {
  if (!lm || lm.length < 21) return null;
  const p = (i: number) => ptTo1000(lm[i]);
  return {
    wrist: p(0),
    thumbMcp: p(1),
    thumbPip: p(2),
    thumbDip: p(3),
    thumbTip: p(4),
    indexMcp: p(5),
    indexPip: p(6),
    indexDip: p(7),
    indexTip: p(8),
    middleMcp: p(9),
    middlePip: p(10),
    middleDip: p(11),
    middleTip: p(12),
    ringMcp: p(13),
    ringPip: p(14),
    ringDip: p(15),
    ringTip: p(16),
    pinkyMcp: p(17),
    pinkyPip: p(18),
    pinkyDip: p(19),
    pinkyTip: p(20),
  };
}

/**
 * Builds a complete, anatomically grounded BodyRigState from MediaPipe pose +
 * optional 21-point hand landmarks when Gemini is unavailable or skipped.
 */
export function buildFallbackRigFromMediaPipePose(
  pose: DetectedPoseNormalized,
  landmarks: FaceLandmarks,
  leftHand21?: HandKeypoints21 | null,
  rightHand21?: HandKeypoints21 | null
): BodyRigState {
  const base = buildDefaultBodyRigFromFace(landmarks);
  const shoulderSpan = Math.max(70, dist(pose.leftArm.shoulder, pose.rightArm.shoulder));
  const defUpperW = clamp(shoulderSpan * 0.19, 20, 74);
  const defForeW = clamp(shoulderSpan * 0.15, 16, 62);
  const defHandR = clamp(shoulderSpan * 0.16, 18, 68);

  const buildArm = (
    side: 'left' | 'right',
    pArm: DetectedPoseNormalized['leftArm'],
    otherShoulder: Point2D,
    mpHand: HandKeypoints21 | null | undefined
  ): ArmSkeletonState => {
    const isLeft = side === 'left';
    const handR = mpHand
      ? clamp(
          Math.max(
            dist(mpHand.wrist, mpHand.middleTip) * 0.62,
            dist(mpHand.indexMcp, mpHand.pinkyMcp) * 1.15
          ),
          16,
          120
        )
      : defHandR;
    const wrist = mpHand ? mpHand.wrist : pArm.wrist;
    const palmCenter = mpHand
      ? midPt(mpHand.wrist, midPt(mpHand.indexMcp, mpHand.pinkyMcp, 0.5), 0.62)
      : pArm.palmCenter;
    const hk =
      mpHand ??
      derivePoseHandKeypoints21(wrist, pArm.elbow, isLeft, 'neutral', undefined, handR, palmCenter);
    return {
      shoulder: pArm.shoulder,
      armpit: deriveDefaultArmpitPoint(
        { shoulder: pArm.shoulder, upperArmWidth: defUpperW },
        pose.chestCenter,
        otherShoulder
      ),
      upperArmEdge: deriveDefaultUpperArmEdgePoint(
        { shoulder: pArm.shoulder, upperArmWidth: defUpperW },
        pose.neck,
        pose.chestCenter,
        otherShoulder
      ),
      elbow: pArm.elbow,
      wrist,
      palmCenter,
      upperArmWidth: round1(defUpperW),
      forearmWidth: round1(defForeW),
      handRadius: round1(handR),
      sleeveLengthRatio: 0.78,
      handedness: side,
      poseClass: 'neutral',
      occludedBy: 'none',
      confidence: round1(pArm.confidence),
      visible: pArm.visible,
      zLayer: 'front-of-torso',
      fingerCount: 5,
      fingerCurls: getFingerCurlsForPose('neutral'),
      handKeypoints: hk,
    };
  };

  const leftArm = buildArm('left', pose.leftArm, pose.rightArm.shoulder, leftHand21);
  const rightArm = buildArm('right', pose.rightArm, pose.leftArm.shoulder, rightHand21);
  const hasVisibleArms = leftArm.visible || rightArm.visible;

  return {
    ...base,
    detected: true,
    hasVisibleArms,
    source: 'gemini-vision', // compatible with existing UI/profile schema; UI shows actual source badge
    overallConfidence: round1(pose.overallConfidence),
    anchors: {
      neck: pose.neck,
      chestCenter: pose.chestCenter,
      pelvis: pose.pelvis,
      leftArm,
      rightArm,
      leftLeg: pose.leftLeg ?? base.anchors.leftLeg,
      rightLeg: pose.rightLeg ?? base.anchors.rightLeg,
    },
  };
}

/**
 * Fuses Gemini Vision BodyRigState (semantic armpit/cuff/widths/fingerCount)
 * with MediaPipe PoseLandmarker (crisp geometric shoulder/elbow/wrist/legs).
 */
export function fusePoseAndVisionBodyRig(
  visionRig: BodyRigState,
  pose: DetectedPoseNormalized,
  leftHand21?: HandKeypoints21 | null,
  rightHand21?: HandKeypoints21 | null
): BodyRigState {
  const blendPt = (v: Point2D, m: Point2D, mpWeight: number): Point2D => ({
    x: round1(lerp(v.x, m.x, mpWeight)),
    y: round1(lerp(v.y, m.y, mpWeight)),
  });

  const neck = blendPt(visionRig.anchors.neck, pose.neck, 0.45);
  const chestCenter = blendPt(visionRig.anchors.chestCenter, pose.chestCenter, 0.42);
  const pelvis = blendPt(visionRig.anchors.pelvis, pose.pelvis, pose.leftLeg || pose.rightLeg ? 0.58 : 0.35);

  const fuseArm = (
    vArm: ArmSkeletonState,
    mArm: DetectedPoseNormalized['leftArm'],
    otherSh: Point2D,
    mpHand?: HandKeypoints21 | null
  ): ArmSkeletonState => {
    const mpStrong = mArm.visible && mArm.confidence >= 0.45;
    const wSh = mpStrong ? 0.55 : mArm.confidence >= 0.3 ? 0.3 : 0;
    const wEl = mpStrong ? 0.58 : mArm.confidence >= 0.3 ? 0.32 : 0;
    const wWr = mpStrong ? 0.45 : 0;

    // Guard against mis-paired/wildly divergent outliers (>180 units)
    const shDist = dist(vArm.shoulder, mArm.shoulder);
    const elDist = dist(vArm.elbow, mArm.elbow);
    const wrDist = dist(vArm.wrist, mArm.wrist);

    const shoulder = shDist <= 180 ? blendPt(vArm.shoulder, mArm.shoulder, wSh) : vArm.shoulder;
    const elbow = elDist <= 220 ? blendPt(vArm.elbow, mArm.elbow, wEl) : vArm.elbow;
    const wrist = wrDist <= 180 ? blendPt(vArm.wrist, mArm.wrist, wWr) : vArm.wrist;

    const armpit = vArm.armpit
      ? blendPt(
          vArm.armpit,
          deriveDefaultArmpitPoint({ shoulder, upperArmWidth: vArm.upperArmWidth }, chestCenter, otherSh),
          0.2
        )
      : deriveDefaultArmpitPoint({ shoulder, upperArmWidth: vArm.upperArmWidth }, chestCenter, otherSh);

    const upperArmEdge = vArm.upperArmEdge
      ? blendPt(
          vArm.upperArmEdge,
          deriveDefaultUpperArmEdgePoint({ shoulder, upperArmWidth: vArm.upperArmWidth }, neck, chestCenter, otherSh),
          0.2
        )
      : deriveDefaultUpperArmEdgePoint({ shoulder, upperArmWidth: vArm.upperArmWidth }, neck, chestCenter, otherSh);

    // Use MediaPipe HandLandmarker 21 points when Gemini lacked detailed keypoints or character has 5 digits
    const useMpHand =
      mpHand &&
      (vArm.fingerCount === undefined || vArm.fingerCount === 5) &&
      dist(mpHand.wrist, wrist) <= Math.max(48, (vArm.handRadius ?? 30) * 1.6);

    const handKeypoints = useMpHand ? mpHand : vArm.handKeypoints;
    const confidence = clamp(Math.max(vArm.confidence, mArm.confidence * 0.92), 0, 1);

    return {
      ...vArm,
      shoulder,
      armpit,
      upperArmEdge,
      elbow,
      wrist,
      palmCenter:
        useMpHand && mpHand
          ? midPt(mpHand.wrist, midPt(mpHand.indexMcp, mpHand.pinkyMcp, 0.5), 0.62)
          : vArm.palmCenter,
      handKeypoints,
      visible: vArm.visible || mArm.visible,
      confidence: round1(confidence),
    };
  };

  const leftArm = fuseArm(
    visionRig.anchors.leftArm,
    pose.leftArm,
    pose.rightArm.shoulder,
    leftHand21
  );
  const rightArm = fuseArm(
    visionRig.anchors.rightArm,
    pose.rightArm,
    pose.leftArm.shoulder,
    rightHand21
  );

  return {
    ...visionRig,
    detected: true,
    hasVisibleArms: leftArm.visible || rightArm.visible,
    overallConfidence: round1(clamp(Math.max(visionRig.overallConfidence, pose.overallConfidence), 0, 1)),
    anchors: {
      neck,
      chestCenter,
      pelvis,
      leftArm,
      rightArm,
      leftLeg: pose.leftLeg ?? visionRig.anchors.leftLeg,
      rightLeg: pose.rightLeg ?? visionRig.anchors.rightLeg,
    },
  };
}

/**
 * Measures perpendicular arm silhouette radius in 0..1000 space from a foreground
 * binary/alpha mask (`fgMask[y * w + x] > 0` means arm/clothes/body foreground).
 */
export function measureBoneRadiusFromMask(
  fgMask: Uint8Array,
  maskW: number,
  maskH: number,
  a: Point2D,
  b: Point2D,
  fallbackRadius1000: number
): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len = Math.hypot(dx, dy);
  if (len < 16) return fallbackRadius1000;
  const nx = -dy / len;
  const ny = dx / len;
  const maxProbe = clamp(fallbackRadius1000 * 1.65, 22, 105);

  const samples: number[] = [];
  for (const t of [0.38, 0.54, 0.70]) {
    const cx = a.x + dx * t;
    const cy = a.y + dy * t;
    const sampleFg = (px1000: number, py1000: number): boolean => {
      const ix = clamp(Math.round((px1000 / 1000) * (maskW - 1)), 0, maskW - 1);
      const iy = clamp(Math.round((py1000 / 1000) * (maskH - 1)), 0, maskH - 1);
      return fgMask[iy * maskW + ix] > 127;
    };
    if (!sampleFg(cx, cy)) continue;

    let posR = 0;
    let negR = 0;
    for (let r = 2; r <= maxProbe; r += 2) {
      if (sampleFg(cx + nx * r, cy + ny * r)) posR = r;
      else break;
    }
    for (let r = 2; r <= maxProbe; r += 2) {
      if (sampleFg(cx - nx * r, cy - ny * r)) negR = r;
      else break;
    }
    // Use the narrower side when the opposite side runs into the torso/background merge
    const minSide = Math.min(posR, negR);
    const maxSide = Math.max(posR, negR);
    if (minSide >= 6) {
      const est = maxSide <= minSide * 1.8 ? (posR + negR) * 0.5 : minSide * 1.1;
      samples.push(est);
    }
  }
  if (samples.length === 0) return fallbackRadius1000;
  samples.sort((u, v) => u - v);
  const median = samples[Math.floor(samples.length / 2)];
  // Blend gently so noisy masks never distort healthy anatomy
  return round1(clamp(lerp(fallbackRadius1000, median, 0.65), 14, 96));
}

export interface AutoArmMaskParams {
  rig: BodyRigState;
  outSize?: number;
  /** Optional foreground mask (`> 127` = person clothes/body/skin, excluding background & face/hair) */
  fgMask?: Uint8Array | null;
  fgWidth?: number;
  fgHeight?: number;
}

/**
 * Generates a high-precision, soft-feathered RGBA arm-boundary mask (matching
 * `ARM_REGION_MASK_RES = 512`) strictly covering visible arms & hands while
 * keeping the central torso/chest/neck/collar cleanly protected.
 */
export function buildArmRegionMaskRasterFromSkeleton(
  params: AutoArmMaskParams
): { data: Uint8ClampedArray; width: number; height: number; hasArm: boolean } {
  const size = params.outSize ?? ARM_REGION_MASK_RES;
  const out = new Uint8ClampedArray(size * size * 4);
  const { rig, fgMask, fgWidth = 0, fgHeight = 0 } = params;
  const hasFg = Boolean(fgMask && fgWidth > 0 && fgHeight > 0);
  const invSize1000 = 1000 / size;

  const arms = [rig.anchors.leftArm, rig.anchors.rightArm].filter(
    (a) => a.visible && a.confidence >= 0.3
  );
  if (arms.length === 0) {
    return { data: out, width: size, height: size, hasArm: false };
  }

  const chest = rig.anchors.chestCenter;
  const neck = rig.anchors.neck;
  const shSpan = Math.max(
    80,
    dist(rig.anchors.leftArm.shoulder, rig.anchors.rightArm.shoulder)
  );

  // Build per-arm bone geometry in 0..1000 space
  const armInfos = arms.map((arm) => {
    const rUp = clamp(arm.upperArmWidth ?? 36, 16, 95);
    const rFore = clamp(arm.forearmWidth ?? 30, 14, 85);
    const rHand = clamp(arm.handRadius ?? 30, 14, 95);
    const pCenter = arm.palmCenter ?? arm.wrist;
    const isViewerLeft = arm.shoulder.x <= chest.x;
    const armpit =
      arm.armpit ?? deriveDefaultArmpitPoint({ shoulder: arm.shoulder, upperArmWidth: rUp }, chest);
    const upperEdge =
      arm.upperArmEdge ??
      deriveDefaultUpperArmEdgePoint({ shoulder: arm.shoulder, upperArmWidth: rUp }, neck, chest);
    const fingerSegs: Array<[number, number, number, number]> = [];
    const hk = arm.handKeypoints;
    if (hk) {
      const chains: Array<Array<Point2D>> = [
        [hk.thumbMcp, hk.thumbPip, hk.thumbDip, hk.thumbTip],
        [hk.indexMcp, hk.indexPip, hk.indexDip, hk.indexTip],
        [hk.middleMcp, hk.middlePip, hk.middleDip, hk.middleTip],
        [hk.ringMcp, hk.ringPip, hk.ringDip, hk.ringTip],
        [hk.pinkyMcp, hk.pinkyPip, hk.pinkyDip, hk.pinkyTip],
      ];
      for (const ch of chains) {
        for (let i = 0; i < ch.length - 1; i++) {
          fingerSegs.push([ch[i].x, ch[i].y, ch[i + 1].x, ch[i + 1].y]);
        }
      }
    }
    const maxR = Math.max(rUp, rFore, rHand) * 1.45;
    let minX = Math.min(arm.shoulder.x, arm.elbow.x, arm.wrist.x, pCenter.x, armpit.x, upperEdge.x) - maxR;
    let maxX = Math.max(arm.shoulder.x, arm.elbow.x, arm.wrist.x, pCenter.x, armpit.x, upperEdge.x) + maxR;
    let minY = Math.min(arm.shoulder.y, arm.elbow.y, arm.wrist.y, pCenter.y, armpit.y, upperEdge.y) - maxR;
    let maxY = Math.max(arm.shoulder.y, arm.elbow.y, arm.wrist.y, pCenter.y, armpit.y, upperEdge.y) + maxR;
    for (const seg of fingerSegs) {
      minX = Math.min(minX, seg[0] - rHand * 0.45, seg[2] - rHand * 0.45);
      maxX = Math.max(maxX, seg[0] + rHand * 0.45, seg[2] + rHand * 0.45);
      minY = Math.min(minY, seg[1] - rHand * 0.45, seg[3] - rHand * 0.45);
      maxY = Math.max(maxY, seg[1] + rHand * 0.45, seg[3] + rHand * 0.45);
    }
    return {
      arm,
      rUp,
      rFore,
      rHand,
      rFinger: clamp(rHand * 0.3, 6, 30),
      pCenter,
      isViewerLeft,
      inwardSign: isViewerLeft ? 1 : -1,
      armpit,
      upperEdge,
      fingerSegs,
      pxMinX: clamp(Math.floor((minX / 1000) * size), 0, size - 1),
      pxMaxX: clamp(Math.ceil((maxX / 1000) * size), 0, size - 1),
      pxMinY: clamp(Math.floor((minY / 1000) * size), 0, size - 1),
      pxMaxY: clamp(Math.ceil((maxY / 1000) * size), 0, size - 1),
    };
  });

  // Compute central torso exclusion wall using shoulder-to-armpit inner edge
  const torsoHalfW = clamp(shSpan * 0.34, 34, 210);
  let solidPixels = 0;

  for (const info of armInfos) {
    const { arm, rUp, rFore, rHand, rFinger, pCenter, inwardSign, fingerSegs } = info;
    for (let py = info.pxMinY; py <= info.pxMaxY; py++) {
      const y = (py + 0.5) * invSize1000;
      const rowOff = py * size;
      for (let px = info.pxMinX; px <= info.pxMaxX; px++) {
        const x = (px + 0.5) * invSize1000;

        const dUp = pointToSegDist(x, y, arm.shoulder.x, arm.shoulder.y, arm.elbow.x, arm.elbow.y);
        const dFo = pointToSegDist(x, y, arm.elbow.x, arm.elbow.y, arm.wrist.x, arm.wrist.y);
        const dHa = pointToSegDist(x, y, arm.wrist.x, arm.wrist.y, pCenter.x, pCenter.y);

        const covUp = 1 - smoothstep(rUp * 0.92, rUp * 1.28, dUp.d);
        const covFo = 1 - smoothstep(rFore * 0.88, rFore * 1.24, dFo.d);
        const covHa = 1 - smoothstep(rHand * 0.82, rHand * 1.22, dHa.d);

        let covFing = 0;
        if (fingerSegs.length > 0 && dHa.d <= rHand * 2.1) {
          let minFd = 1e9;
          for (let i = 0; i < fingerSegs.length; i++) {
            const s = fingerSegs[i];
            const d = pointToSegDist(x, y, s[0], s[1], s[2], s[3]).d;
            if (d < minFd) minFd = d;
          }
          covFing = 1 - smoothstep(rFinger * 0.9, rFinger * 1.48, minFd);
        }

        let cov = Math.max(covUp, covFo, covHa, covFing);
        if (cov <= 0.01) continue;

        // Protect neck/chest core strictly inside armpit line for upper arm (don't clip hands waving in front of chest)
        const isDistalHand = covHa > 0.25 || covFing > 0.2;
        if (!isDistalHand) {
          const medialFromShoulder = (x - arm.shoulder.x) * inwardSign;
          const distFromChestX = Math.abs(x - chest.x);
          const torsoGuard =
            y < rig.anchors.pelvis.y && distFromChestX < torsoHalfW && medialFromShoulder > rUp * 0.45
              ? smoothstep(torsoHalfW * 0.62, torsoHalfW * 1.02, distFromChestX)
              : 1;
          cov *= torsoGuard;
        }

        // Intersect gently with person segmentation mask when available so empty background is excluded
        if (hasFg && fgMask) {
          const fx = clamp(Math.floor((x / 1000) * fgWidth), 0, fgWidth - 1);
          const fy = clamp(Math.floor((y / 1000) * fgHeight), 0, fgHeight - 1);
          const fgVal = fgMask[fy * fgWidth + fx] / 255;
          // Keep soft floor inside bone core (0.35) so tiny segmentation holes don't punch gaps inside the arm
          const coreProtect = 1 - smoothstep(rUp * 0.55, rUp * 0.92, Math.min(dUp.d, dFo.d));
          cov *= Math.max(fgVal, coreProtect * 0.9);
        }

        if (cov <= 0.01) continue;
        const aByte = Math.round(clamp(cov, 0, 1) * 255);
        const idx = (rowOff + px) * 4;
        if (aByte > out[idx + 3]) {
          // Blue-tinted visual mask matching ArmRegionMaskPainter convention
          out[idx] = 59;
          out[idx + 1] = 130;
          out[idx + 2] = 246;
          out[idx + 3] = aByte;
          if (aByte >= 36) solidPixels++;
        }
      }
    }
  }

  return { data: out, width: size, height: size, hasArm: solidPixels >= 36 };
}

// ---------------------------------------------------------------------------
// Lazy MediaPipe runtime cache (PoseLandmarker + HandLandmarker + ImageSegmenter)
// ---------------------------------------------------------------------------

interface CachedAutoRigRuntime {
  poseLandmarker: PoseLandmarker | null;
  handLandmarker: HandLandmarker | null;
  imageSegmenter: ImageSegmenter | null;
}

let _runtimePromise: Promise<CachedAutoRigRuntime> | null = null;

async function getAutoRigMediaPipeRuntime(): Promise<CachedAutoRigRuntime> {
  if (_runtimePromise) return _runtimePromise;
  _runtimePromise = (async () => {
    enterBenignTfliteLogFilter();
    try {
      const vision = await import('@mediapipe/tasks-vision');
      const fileset = await vision.FilesetResolver.forVisionTasks(MEDIAPIPE_WASM_URL);

      let poseLandmarker: PoseLandmarker | null = null;
      try {
        poseLandmarker = await vision.PoseLandmarker.createFromOptions(fileset, {
          baseOptions: { modelAssetPath: POSE_LANDMARKER_HEAVY_URL, delegate: 'GPU' },
          runningMode: 'IMAGE',
          numPoses: 1,
          minPoseDetectionConfidence: 0.35,
          minPosePresenceConfidence: 0.35,
        });
      } catch {
        try {
          poseLandmarker = await vision.PoseLandmarker.createFromOptions(fileset, {
            baseOptions: { modelAssetPath: POSE_LANDMARKER_FULL_URL },
            runningMode: 'IMAGE',
            numPoses: 1,
            minPoseDetectionConfidence: 0.35,
            minPosePresenceConfidence: 0.35,
          });
        } catch {
          poseLandmarker = null;
        }
      }

      let handLandmarker: HandLandmarker | null = null;
      try {
        handLandmarker = await vision.HandLandmarker.createFromOptions(fileset, {
          baseOptions: { modelAssetPath: HAND_LANDMARKER_URL },
          runningMode: 'IMAGE',
          numHands: 2,
          minHandDetectionConfidence: 0.35,
          minHandPresenceConfidence: 0.35,
        });
      } catch {
        handLandmarker = null;
      }

      let imageSegmenter: ImageSegmenter | null = null;
      try {
        imageSegmenter = await vision.ImageSegmenter.createFromOptions(fileset, {
          baseOptions: { modelAssetPath: IMAGE_SEGMENTER_MODEL_URL },
          runningMode: 'IMAGE',
          outputCategoryMask: true,
          outputConfidenceMasks: false,
        });
      } catch {
        imageSegmenter = null;
      }

      return { poseLandmarker, handLandmarker, imageSegmenter };
    } finally {
      exitBenignTfliteLogFilter();
    }
  })();
  return _runtimePromise;
}

function buildPersonForegroundMaskFromCategoryMask(
  catData: Uint8Array,
  width: number,
  height: number
): Uint8Array {
  const out = new Uint8Array(width * height);
  for (let i = 0; i < width * height; i++) {
    const c = catData[i];
    // Include clothes + body skin (and non-background fallback) while excluding background & hair/face-skin
    if (c === SEG_BODY_SKIN || c === SEG_CLOTHES) {
      out[i] = 255;
    } else if (c !== SEG_BG && c !== SEG_HAIR && c !== SEG_FACE_SKIN) {
      out[i] = 180;
    }
  }
  return out;
}

function matchDetectedHandsToArms(
  hands: RawLandmarkPt[][],
  leftWrist: Point2D,
  rightWrist: Point2D
): { leftHand21: HandKeypoints21 | null; rightHand21: HandKeypoints21 | null } {
  let leftHand21: HandKeypoints21 | null = null;
  let rightHand21: HandKeypoints21 | null = null;
  let bestL = 1e9;
  let bestR = 1e9;
  for (const h of hands) {
    const hk = convertMediaPipeHand21(h);
    if (!hk) continue;
    const dL = dist(hk.wrist, leftWrist);
    const dR = dist(hk.wrist, rightWrist);
    if (dL <= dR && dL < bestL) {
      bestL = dL;
      leftHand21 = hk;
    } else if (dR < bestR) {
      bestR = dR;
      rightHand21 = hk;
    }
  }
  return { leftHand21, rightHand21 };
}

function encodeArmMaskToDataUrl(raster: {
  data: Uint8ClampedArray;
  width: number;
  height: number;
  hasArm: boolean;
}): string | undefined {
  if (!raster.hasArm || typeof document === 'undefined') return undefined;
  const canvas = document.createElement('canvas');
  canvas.width = raster.width;
  canvas.height = raster.height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return undefined;
  const imgData = new ImageData(new Uint8ClampedArray(raster.data), raster.width, raster.height);
  ctx.putImageData(imgData, 0, 0);
  const url = canvas.toDataURL('image/png');
  primeArmRegionMaskCanvas(url, canvas);
  return url;
}

/**
 * Main one-click automated high-precision skeleton detection and binding pipeline.
 */
export async function detectAndBindSkeletonAuto(
  options: AutoSkeletonRigOptions
): Promise<AutoSkeletonRigResult> {
  const { squareCanvas, landmarks, speciesOrLabel, highResImg, onProgress } = options;

  onProgress?.('正在并行运行全身骨骼、手部 21 关节与轮廓分割识别…');
  const dataUrl = squareCanvas.toDataURL('image/jpeg', 0.92);

  // Run server-side Gemini Vision AND local MediaPipe Pose/Hand/Segmenter in parallel
  const geminiTask = (async (): Promise<BodyRigState | null> => {
    try {
      const res = await fetch('/api/refine-hands', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          imageBase64: dataUrl,
          mimeType: 'image/jpeg',
          speciesOrLabel,
        }),
      });
      if (!res.ok) return null;
      const raw = await res.json();
      return normalizeDetectedBodyRig(raw, landmarks);
    } catch {
      return null;
    }
  })();

  const mpTask = (async (): Promise<{
    pose: DetectedPoseNormalized | null;
    hands: RawLandmarkPt[][];
    fgMask: Uint8Array | null;
    fgWidth: number;
    fgHeight: number;
  }> => {
    try {
      const rt = await getAutoRigMediaPipeRuntime();
      let pose: DetectedPoseNormalized | null = null;
      let hands: RawLandmarkPt[][] = [];
      let fgMask: Uint8Array | null = null;
      let fgWidth = 0;
      let fgHeight = 0;

      if (rt.poseLandmarker) {
        const res = withFilteredTfliteInfoSync(() =>
          rt.poseLandmarker!.detect(squareCanvas)
        );
        if (res.landmarks && res.landmarks.length > 0) {
          pose = parseMediaPipePoseLandmarks(res.landmarks[0]);
        }
      }
      if (rt.handLandmarker) {
        const hRes = withFilteredTfliteInfoSync(() =>
          rt.handLandmarker!.detect(squareCanvas)
        );
        if (hRes.landmarks && hRes.landmarks.length > 0) {
          hands = hRes.landmarks;
        }
      }
      if (rt.imageSegmenter) {
        const sRes = withFilteredTfliteInfoSync(() =>
          rt.imageSegmenter!.segment(squareCanvas)
        );
        const mask = sRes.categoryMask;
        if (mask) {
          fgWidth = mask.width;
          fgHeight = mask.height;
          fgMask = buildPersonForegroundMaskFromCategoryMask(
            mask.getAsUint8Array(),
            fgWidth,
            fgHeight
          );
          mask.close();
        }
      }
      return { pose, hands, fgMask, fgWidth, fgHeight };
    } catch {
      return { pose: null, hands: [], fgMask: null, fgWidth: 0, fgHeight: 0 };
    }
  })();

  const [visionRig, mpOut] = await Promise.all([geminiTask, mpTask]);
  const { pose, hands, fgMask, fgWidth, fgHeight } = mpOut;

  let rig: BodyRigState;
  let source: AutoRigSource;

  if (visionRig && pose) {
    const matched = matchDetectedHandsToArms(
      hands,
      pose.leftArm.wrist,
      pose.rightArm.wrist
    );
    rig = fusePoseAndVisionBodyRig(
      visionRig,
      pose,
      matched.leftHand21,
      matched.rightHand21
    );
    source = 'hybrid';
  } else if (visionRig) {
    rig = visionRig;
    source = 'gemini-vision';
  } else if (pose) {
    const matched = matchDetectedHandsToArms(
      hands,
      pose.leftArm.wrist,
      pose.rightArm.wrist
    );
    rig = buildFallbackRigFromMediaPipePose(
      pose,
      landmarks,
      matched.leftHand21,
      matched.rightHand21
    );
    source = 'mediapipe';
  } else {
    rig = buildDefaultBodyRigFromFace(landmarks);
    source = 'fallback';
  }

  // Stage 2: Zoomed 768x768 hand refinement for visible arms when AI route is available
  if (rig.hasVisibleArms && (source === 'hybrid' || source === 'gemini-vision')) {
    onProgress?.('正在放大精修手部 21 关节与指节数量…');
    const { refineVisibleHandsOnSquareCanvas } = await import('../helpers/handRefinement');
    rig = await refineVisibleHandsOnSquareCanvas(
      squareCanvas,
      rig,
      speciesOrLabel,
      highResImg
    );
  }

  // Stage 3: Refine arm capsule widths from segmentation mask for distortion-free binding
  if (rig.hasVisibleArms && fgMask && fgWidth > 0 && fgHeight > 0) {
    const calibrateArm = (arm: ArmSkeletonState): ArmSkeletonState => {
      if (!arm.visible) return arm;
      const upW = measureBoneRadiusFromMask(
        fgMask,
        fgWidth,
        fgHeight,
        arm.shoulder,
        arm.elbow,
        arm.upperArmWidth ?? 36
      );
      const foW = measureBoneRadiusFromMask(
        fgMask,
        fgWidth,
        fgHeight,
        arm.elbow,
        arm.wrist,
        arm.forearmWidth ?? 30
      );
      return { ...arm, upperArmWidth: upW, forearmWidth: foW };
    };
    rig = {
      ...rig,
      anchors: {
        ...rig.anchors,
        leftArm: calibrateArm(rig.anchors.leftArm),
        rightArm: calibrateArm(rig.anchors.rightArm),
      },
    };
  }

  // Stage 4: Auto-generate feathered high-precision arm boundary mask and prime cache
  let armRegionMaskDataUrl: string | undefined;
  if (rig.hasVisibleArms) {
    onProgress?.('正在生成高精度手臂边界遮罩并绑定骨骼…');
    const maskRaster = buildArmRegionMaskRasterFromSkeleton({
      rig,
      fgMask,
      fgWidth,
      fgHeight,
    });
    armRegionMaskDataUrl = encodeArmMaskToDataUrl(maskRaster);
  }

  const hasLegs = Boolean(rig.anchors.leftLeg?.visible || rig.anchors.rightLeg?.visible);
  const hasArmMask = Boolean(armRegionMaskDataUrl);
  const confPct = Math.round(rig.overallConfidence * 100);
  const srcLabel =
    source === 'hybrid'
      ? 'AI+MediaPipe 融合'
      : source === 'mediapipe'
        ? 'MediaPipe 本地'
        : source === 'gemini-vision'
          ? 'Gemini 视觉'
          : '面部推算回退';
  const parts: string[] = [];
  if (rig.hasVisibleArms) parts.push('双臂与手部');
  if (hasLegs) parts.push('腿部');
  if (hasArmMask) parts.push('边界遮罩');
  const summaryText =
    source === 'fallback'
      ? '未检测到明显手臂，已生成面部比例回退骨骼（可在骨骼安装模式手动调整）'
      : `已完成一键骨骼绑定（${srcLabel} · ${confPct}% · ${parts.join('/')}）`;

  return {
    rig,
    armRegionMaskDataUrl,
    source,
    hasVisibleArms: rig.hasVisibleArms,
    hasLegs,
    hasArmMask,
    summaryText,
  };
}
