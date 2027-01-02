import test from 'node:test';
import assert from 'node:assert/strict';
import { createMouthFlow, stepMouthFlow, type FlowPose } from './mouthFlow';

const pose = (openness: number, lipPress = 0): FlowPose =>
  ({ openness, teethGap: openness, spread: 0, roundness: 0, lipPress, labiodental: 0 });
const run = (targets: FlowPose[], amount = 1) => {
  const flow = createMouthFlow();
  return targets.map((t) => ({ ...stepMouthFlow(flow, t, 1 / 60, amount) }));
};

test('a jump eases in and out with bounded speed and no overshoot', () => {
  const out = run(Array(30).fill(pose(1))).map((p) => p.openness);
  const steps = out.map((v, i) => v - (out[i - 1] ?? 0));
  assert.ok(Math.max(...steps) < 0.14);
  assert.ok(steps[1] > steps[0]);
  assert.ok(Math.max(...out) <= 1 && out.at(-1)! > 0.97);
});

test('a lip closure between vowels still seals', () => {
  const out = run([...Array(20).fill(pose(0.7)), ...Array(6).fill(pose(0, 1)), ...Array(20).fill(pose(0.7))]);
  assert.ok(Math.min(...out.slice(20, 30).map((p) => p.openness)) < 0.05);
});

test('amount 0 passes targets straight through', () => {
  assert.equal(run([pose(0.8)], 0)[0].openness, 0.8);
});
