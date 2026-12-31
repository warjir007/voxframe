import assert from 'node:assert/strict';
import { refineDepth } from './sideDepth.ts';

const truth: number[] = [], rough: number[] = [];
for (let i = 0; i < 468; i++) {
  const x = 300 + ((i * 37) % 400), y = 250 + ((i * 91) % 500);
  const z = 90 * Math.cos((x - 500) / 150);
  truth.push(x, y, z);
  rough.push(x, y, z * 0.6);
}
const yaw = Math.PI / 4;
const points: number[] = [];
for (let i = 0; i < 468; i++) {
  points.push(
    (truth[i * 3] * Math.cos(yaw) + truth[i * 3 + 2] * Math.sin(yaw)) / 1000 + 0.1,
    truth[i * 3 + 1] / 1000,
  );
}
const out = refineDepth(rough, [{ slot: 'left45', dataUrl: '', points, yawDeg: 45, aiGenerated: false }]);

// Depth is only known up to a constant offset: compare after removing the mean error.
const error = (v: number[]) => {
  const d = truth.filter((_, i) => i % 3 === 2).map((z, i) => v[i * 3 + 2] - z);
  const mean = d.reduce((a, b) => a + b, 0) / d.length;
  return Math.sqrt(d.reduce((a, b) => a + (b - mean) ** 2, 0) / d.length);
};
assert.ok(error(out) < error(rough) * 0.5, `${error(out)} vs ${error(rough)}`);
assert.deepEqual(refineDepth(rough, []), rough);
console.log('sideDepth.test.ts: PASS', error(rough).toFixed(1), '->', error(out).toFixed(1));
