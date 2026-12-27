// Anatomical IK limits + cumulative-angle continuity tests (npx tsx this file).
// Guards against the two "snap / break" failure modes in single-photo rigging:
// extreme gesture targets hyperextending the elbow, and cumulative bone angles
// wrapping discontinuously at +/-pi inside dual-quaternion skinning.
import assert from 'node:assert';
import { ARM_JOINT_LIMITS, clampAnatomicalArmAngles, solveTwoBoneArmIK } from './ikSolver';
import { deformDualQuaternion } from './rigV2';
import type { ArmSkeletonState } from '../../../core/types';

let passed = 0;
const check = (name: string, fn: () => void) => { fn(); passed++; console.log(`ok - ${name}`); };

const restArm: ArmSkeletonState = {
  handedness: 'right',
  shoulder: { x: 700, y: 300 },
  elbow: { x: 770, y: 460 },
  wrist: { x: 740, y: 640 },
  palmCenter: { x: 745, y: 680 },
  visible: true,
  confidence: 0.9,
  poseClass: 'neutral',
  zLayer: 'front-of-torso',
} as ArmSkeletonState;

const relAngle = (a: { x: number; y: number }, b: { x: number; y: number }, c: { x: number; y: number }) => {
  const u = { x: b.x - a.x, y: b.y - a.y };
  const v = { x: c.x - b.x, y: c.y - b.y };
  const cross = u.x * v.y - u.y * v.x;
  const dot = u.x * v.x + u.y * v.y;
  return Math.atan2(cross, dot);
};

check('rest target reproduces rest pose (identity)', () => {
  const solved = solveTwoBoneArmIK(restArm, restArm.wrist);
  assert.ok(Math.hypot(solved.wrist.x - restArm.wrist.x, solved.wrist.y - restArm.wrist.y) < 0.5);
  assert.ok(Math.hypot(solved.elbow.x - restArm.elbow.x, solved.elbow.y - restArm.elbow.y) < 0.5);
  assert.ok(Math.abs(solved.upperRotRad) < 1e-6);
  assert.ok(Math.abs(solved.forearmRotRad) < 1e-6);
});

check('extreme gesture target cannot hyperextend the elbow', () => {
  const solved = solveTwoBoneArmIK(restArm, { x: 900, y: 120 }, 0, 'neutral', undefined, 0);
  const elbowRel = relAngle(restArm.shoulder, solved.elbow, solved.wrist)
    - relAngle(restArm.shoulder, restArm.elbow, restArm.wrist);
  assert.ok(elbowRel <= ARM_JOINT_LIMITS.elbowFlex + 0.02, `elbowRel ${elbowRel}`);
  assert.ok(elbowRel >= -ARM_JOINT_LIMITS.elbowHyperextend - 0.02, `elbowRel ${elbowRel}`);
  assert.ok(Math.abs(solved.upperRotRad) <= ARM_JOINT_LIMITS.shoulder + 0.02);
});

check('extreme wrist wave is clamped', () => {
  const solved = solveTwoBoneArmIK(restArm, restArm.wrist, 0, 'neutral', undefined, 2.5);
  const delta = solved.wristRotRad - solved.forearmRotRad;
  assert.ok(Math.abs(delta) <= ARM_JOINT_LIMITS.wristWave + 0.02, `delta ${delta}`);
});

check('limiting keeps bone lengths (no stretching)', () => {
  const solved = solveTwoBoneArmIK(restArm, { x: 100, y: 100 }, 0, 'waving', undefined, 0.4);
  const l1 = Math.hypot(restArm.elbow.x - restArm.shoulder.x, restArm.elbow.y - restArm.shoulder.y);
  const l2 = Math.hypot(restArm.wrist.x - restArm.elbow.x, restArm.wrist.y - restArm.elbow.y);
  assert.ok(Math.abs(Math.hypot(solved.elbow.x - solved.shoulder.x, solved.elbow.y - solved.shoulder.y) - l1) < 0.5);
  assert.ok(Math.abs(Math.hypot(solved.wrist.x - solved.elbow.x, solved.wrist.y - solved.elbow.y) - l2) < 0.5);
});

check('clampAnatomicalArmAngles is continuous at zero and preserves rest', () => {
  const c = clampAnatomicalArmAngles(0, 0, 1, 0);
  assert.equal(c.shoulderDelta, 0);
  assert.equal(c.elbowRel, 0);
  assert.equal(c.wristWave, 0);
});

check('dual-quaternion deformation is continuous across cumulative +/-pi boundary', () => {
  const n = 1;
  const rest = new Float32Array([10, 20]);
  const weights = new Float32Array([0, 0, 0, 1]); // 100% hand bone (cumulative angle)
  const outA = new Float32Array(2);
  const outB = new Float32Array(2);
  const pivot = { x: 0, y: 0 };
  const make = (angle: number) => [
    { angle: 0, oldPivot: pivot, newPivot: pivot },
    { angle: 0, oldPivot: pivot, newPivot: pivot },
    { angle: 0, oldPivot: pivot, newPivot: pivot },
    { angle, oldPivot: pivot, newPivot: pivot },
  ];
  deformDualQuaternion(rest, weights, n, make(Math.PI - 0.001), outA);
  deformDualQuaternion(rest, weights, n, make(Math.PI + 0.001), outB);
  assert.ok(Math.hypot(outA[0] - outB[0], outA[1] - outB[1]) < 0.05,
    `jump ${Math.hypot(outA[0] - outB[0], outA[1] - outB[1])}`);
});

console.log(`${passed} passed`);
