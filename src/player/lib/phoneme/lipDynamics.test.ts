import test from 'node:test';
import assert from 'node:assert/strict';
import { applyLipDynamics, softClamp } from './lipDynamics';

const frame = (openness: number, lipPress = 0) => ({ openness, spread: 0, roundness: 0, lipPress, labiodental: 0 });

test('limits jumps without lag, keeps closures and range', () => {
  const src = [...Array(30).fill(0), ...Array(30).fill(1)].map((v) => frame(v));
  src[45] = frame(0, 0.95);
  const out = applyLipDynamics(src, 125);
  assert.ok(out[30].openness - out[29].openness < 0.5);
  assert.ok(out[29].openness > 0 && out[30].openness < 1);
  assert.equal(out[45].openness, 0);
  assert.ok(out.every((f) => f.openness >= 0 && f.openness <= 1.05));
  assert.ok(softClamp(3) <= 1.05);
});
