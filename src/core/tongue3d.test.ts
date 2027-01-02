import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildTongue, clampTongue3D, DEFAULT_TONGUE_3D } from './tongue3d.ts';

const rest = { lift: 0, curl: 0, blade: 0, back: 0, protrude: 0 };
const maxOf = (v: Float32Array, axis: number) => {
  let m = -Infinity;
  for (let i = axis; i < v.length; i += 8) m = Math.max(m, v[i]);
  return m;
};

test('config is clamped and geometry follows the pose', () => {
  assert.equal(clampTongue3D({ width: 99, color: 'red' }).width, 1.5);
  assert.equal(clampTongue3D({ color: 'red' }).color, DEFAULT_TONGUE_3D.color);
  const a = buildTongue(DEFAULT_TONGUE_3D, rest).vertices;
  assert.ok(a.every(Number.isFinite));
  assert.ok(maxOf(buildTongue(DEFAULT_TONGUE_3D, { ...rest, lift: 1 }).vertices, 1) > maxOf(a, 1));
  assert.ok(maxOf(buildTongue(DEFAULT_TONGUE_3D, { ...rest, protrude: 1 }).vertices, 2) > maxOf(a, 2));
});
