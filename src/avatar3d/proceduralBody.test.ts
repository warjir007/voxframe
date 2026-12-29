import test from 'node:test';
import assert from 'node:assert/strict';
import { deriveProportions, samplePatch } from './proceduralBody';
import type { BodyRigState, FaceLandmarks } from '../core/types';

const lm = (eyeD: number): FaceLandmarks => ({
  leftEye: { x: 500 - eyeD / 2, y: 400 }, rightEye: { x: 500 + eyeD / 2, y: 400 },
  mouthLeft: { x: 460, y: 520 }, mouthRight: { x: 540, y: 520 },
  upperLip: { x: 500, y: 510 }, lowerLip: { x: 500, y: 535 },
} as FaceLandmarks);

const rig = (shoulderHalf: number, torsoLen: number): BodyRigState => {
  const arm = (s: number) => ({
    shoulder: { x: 500 + s * shoulderHalf, y: 620 },
    elbow: { x: 500 + s * (shoulderHalf + 40), y: 800 },
    wrist: { x: 500 + s * (shoulderHalf + 60), y: 960 },
    upperArmWidth: 34, handedness: s < 0 ? 'left' as const : 'right' as const,
    poseClass: 'open-palm' as const, confidence: 0.9, visible: true,
  });
  const leg = (s: number) => ({
    hip: { x: 500 + s * 55, y: 620 + torsoLen },
    knee: { x: 500 + s * 60, y: 620 + torsoLen + 230 },
    ankle: { x: 500 + s * 62, y: 620 + torsoLen + 450 },
    thighWidth: 52, side: s < 0 ? 'left' as const : 'right' as const,
    confidence: 0.9, visible: true, zLayer: 'front-of-torso' as const,
  });
  return {
    detected: true, hasVisibleArms: true, source: 'manual', overallConfidence: 0.9,
    anchors: {
      neck: { x: 500, y: 620 }, chestCenter: { x: 500, y: 720 },
      pelvis: { x: 500, y: 620 + torsoLen },
      leftArm: arm(-1), rightArm: arm(1), leftLeg: leg(-1), rightLeg: leg(1),
    },
    skinningBlendWidth: 0.25, ikEnabled: true,
    partVisibility: { leftArm: true, rightArm: true, leftHand: true, rightHand: true },
  } as BodyRigState;
};

test('no body anchors: estimated standard proportions, sane head count', () => {
  const p = deriveProportions(lm(90), null);
  assert.equal(p.estimated, true);
  assert.ok(p.headsTall > 6.5 && p.headsTall < 8.5, `headsTall ${p.headsTall}`);
  assert.ok(Math.abs(p.totalHeight - 1.7) < 1e-9);
  assert.ok(p.shoulderW > p.hipW && p.thigh > 0 && p.shin > 0);
});

test('photo anchors drive proportions: broader shoulders and longer torso show up', () => {
  const narrow = deriveProportions(lm(45), rig(110, 260));
  const broad = deriveProportions(lm(45), rig(190, 380));
  assert.equal(broad.estimated, false);
  assert.ok(broad.shoulderW > narrow.shoulderW * 1.25,
    `shoulder ${narrow.shoulderW} -> ${broad.shoulderW}`);
  assert.ok(broad.torso > narrow.torso * 1.15, `torso ${narrow.torso} -> ${broad.torso}`);
});

test('wild anchor values are clamped, never NaN or negative', () => {
  const p = deriveProportions(lm(90), rig(900, 3000));
  for (const v of Object.values(p)) {
    if (typeof v === 'number') assert.ok(Number.isFinite(v) && v > 0, `bad ${v}`);
  }
  assert.ok(p.shoulderW < 0.85 && p.torso < 0.95);
});

test('samplePatch averages a colour patch in 0..1000 space', () => {
  const w = 100, h = 100, data = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < w * h; i++) { data[i * 4] = 200; data[i * 4 + 1] = 100; data[i * 4 + 2] = 50; data[i * 4 + 3] = 255; }
  assert.equal(samplePatch(data, w, h, { x: 500, y: 500 }), '#c86432');
});
