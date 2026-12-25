import assert from 'node:assert/strict';
import {
  buildArmRegionMaskRasterFromSkeleton,
  buildFallbackRigFromMediaPipePose,
  fusePoseAndVisionBodyRig,
  measureBoneRadiusFromMask,
  parseMediaPipePoseLandmarks,
  type RawLandmarkPt,
} from './autoSkeletonRig';
import { buildDefaultBodyRigFromFace } from '../../player/api/bodyRigEngine';
import type { FaceLandmarks } from '../../core/types';

const TEST_LANDMARKS: FaceLandmarks = {
  leftEye: { x: 430, y: 210 },
  rightEye: { x: 570, y: 210 },
  mouthLeft: { x: 460, y: 310 },
  mouthRight: { x: 540, y: 310 },
  upperLip: { x: 500, y: 300 },
  lowerLip: { x: 500, y: 320 },
  chinBottom: { x: 500, y: 375 },
};

function makeSyntheticPose(): RawLandmarkPt[] {
  const pts: RawLandmarkPt[] = Array.from({ length: 33 }, () => ({
    x: 0.5,
    y: 0.5,
    visibility: 0.1,
  }));
  // Nose
  pts[0] = { x: 0.5, y: 0.2, visibility: 0.98 };
  // Subject LEFT shoulder/elbow/wrist (viewer RIGHT on front-facing portrait)
  pts[11] = { x: 0.64, y: 0.36, visibility: 0.96 };
  pts[13] = { x: 0.72, y: 0.52, visibility: 0.92 };
  pts[15] = { x: 0.74, y: 0.68, visibility: 0.89 };
  pts[17] = { x: 0.76, y: 0.72, visibility: 0.8 };
  pts[19] = { x: 0.72, y: 0.73, visibility: 0.8 };
  pts[21] = { x: 0.71, y: 0.70, visibility: 0.78 };
  // Subject RIGHT shoulder/elbow/wrist (viewer LEFT)
  pts[12] = { x: 0.36, y: 0.36, visibility: 0.96 };
  pts[14] = { x: 0.28, y: 0.52, visibility: 0.92 };
  pts[16] = { x: 0.26, y: 0.68, visibility: 0.89 };
  pts[18] = { x: 0.24, y: 0.72, visibility: 0.8 };
  pts[20] = { x: 0.28, y: 0.73, visibility: 0.8 };
  pts[22] = { x: 0.29, y: 0.70, visibility: 0.78 };
  // Hips, knees, ankles
  pts[23] = { x: 0.59, y: 0.66, visibility: 0.9 };
  pts[24] = { x: 0.41, y: 0.66, visibility: 0.9 };
  pts[25] = { x: 0.60, y: 0.82, visibility: 0.85 };
  pts[26] = { x: 0.40, y: 0.82, visibility: 0.85 };
  pts[27] = { x: 0.61, y: 0.95, visibility: 0.82 };
  pts[28] = { x: 0.39, y: 0.95, visibility: 0.82 };
  pts[31] = { x: 0.62, y: 0.98, visibility: 0.75 };
  pts[32] = { x: 0.38, y: 0.98, visibility: 0.75 };
  return pts;
}

// 1) Parse viewer-oriented pose (leftArm MUST be viewer left X < rightArm X)
const pose = parseMediaPipePoseLandmarks(makeSyntheticPose());
assert(pose, 'pose should parse');
assert(pose.leftArm.shoulder.x < pose.rightArm.shoulder.x, 'leftArm must map to viewer left');
assert(pose.leftArm.visible && pose.rightArm.visible, 'both arms should be visible');
assert(pose.leftLeg?.visible && pose.rightLeg?.visible, 'both legs should be visible');
assert(pose.overallConfidence > 0.8, 'confidence should be high');

// 2) Fallback rig from MediaPipe pose
const mpRig = buildFallbackRigFromMediaPipePose(pose, TEST_LANDMARKS);
assert(mpRig.hasVisibleArms, 'mp fallback rig should have visible arms');
assert(mpRig.anchors.leftArm.handKeypoints, 'left hand keypoints should exist');
assert(mpRig.anchors.leftLeg?.visible, 'left leg should propagate');

// 3) Hybrid fusion preserves Gemini semantic widths/fingerCount while sharpening joint coords & legs
const visionRig = buildDefaultBodyRigFromFace(TEST_LANDMARKS);
visionRig.hasVisibleArms = true;
visionRig.anchors.leftArm.visible = true;
visionRig.anchors.leftArm.confidence = 0.85;
visionRig.anchors.leftArm.upperArmWidth = 42;
visionRig.anchors.leftArm.fingerCount = 4;
const fused = fusePoseAndVisionBodyRig(visionRig, pose);
assert.equal(fused.anchors.leftArm.fingerCount, 4, 'should preserve Gemini fingerCount');
assert.equal(fused.anchors.leftArm.upperArmWidth, 42, 'should preserve Gemini upperArmWidth');
assert(fused.anchors.leftLeg?.visible, 'should attach MediaPipe legs');

// 4) Silhouette cross-section width measurement on a vertical synthetic sleeve strip
const W = 100;
const H = 100;
const fg = new Uint8Array(W * H);
for (let y = 20; y <= 80; y++) {
  for (let x = 26; x <= 34; x++) {
    // 9% wide strip -> radius ~40 in 0..1000
    fg[y * W + x] = 255;
  }
}
const measuredR = measureBoneRadiusFromMask(
  fg,
  W,
  H,
  { x: 300, y: 200 },
  { x: 300, y: 800 },
  30
);
assert(measuredR > 32 && measuredR < 48, `expected radius near 36-40, got ${measuredR}`);

// 5) Arm region mask generation covers arm pixels while keeping chest center clear
const mask = buildArmRegionMaskRasterFromSkeleton({ rig: mpRig, outSize: 128 });
assert(mask.hasArm, 'auto arm mask must contain solid arm pixels');
const chestIdx =
  (Math.round((mpRig.anchors.chestCenter.y / 1000) * 127) * 128 +
    Math.round((mpRig.anchors.chestCenter.x / 1000) * 127)) *
  4;
assert(mask.data[chestIdx + 3] < 20, 'chest center must remain unprotected by arm mask');
const elbowIdx =
  (Math.round((mpRig.anchors.leftArm.elbow.y / 1000) * 127) * 128 +
    Math.round((mpRig.anchors.leftArm.elbow.x / 1000) * 127)) *
  4;
assert(mask.data[elbowIdx + 3] > 200, 'left elbow core must be strongly included in arm mask');

console.log('autoSkeletonRig.test.ts passed!');
