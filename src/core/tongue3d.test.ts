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

test('GNM-style regions: root bulk, blade width, lateral margin, frenulum', () => {
  const base = buildTongue(DEFAULT_TONGUE_3D, rest).vertices;
  const rooty = buildTongue({ ...DEFAULT_TONGUE_3D, root: 1.6 }, rest).vertices;
  // Root rows (s<0.3) get wider/thicker; tip unchanged-ish.
  let rootGain = 0;
  for (let v = 0; v < base.length; v += 8) if (base[v + 6] < 0.3) rootGain = Math.max(rootGain, Math.abs(rooty[v]) - Math.abs(base[v]));
  assert.ok(rootGain > 0.02);
  const wide = buildTongue({ ...DEFAULT_TONGUE_3D, bladeWidth: 1.4 }, rest).vertices;
  assert.ok(maxOf(wide, 0) > maxOf(base, 0));
  const lat = buildTongue({ ...DEFAULT_TONGUE_3D, lateral: 1 }, rest).vertices;
  assert.ok(maxOf(lat, 1) > maxOf(base, 1));
  const fren = buildTongue({ ...DEFAULT_TONGUE_3D, frenulum: 1 }, rest).vertices;
  // Frenulum ridge lowers the anterior underside midline (s 0.45-0.85).
  let frenGain = 0;
  for (let v = 0; v < base.length; v += 8) if (base[v + 6] > 0.45 && base[v + 6] < 0.85) frenGain = Math.max(frenGain, base[v + 1] - fren[v + 1]);
  assert.ok(frenGain > 0.01);
  // Blade raise grooves + narrows the blade region (sibilant).
  const blade = buildTongue(DEFAULT_TONGUE_3D, { ...rest, blade: 1 }).vertices;
  let narrow = 0;
  for (let v = 0; v < base.length; v += 8) if (base[v + 6] > 0.6) narrow = Math.max(narrow, Math.abs(base[v]) - Math.abs(blade[v]));
  assert.ok(narrow > 0.02);
  assert.equal(clampTongue3D({ root: 99 }).root, 1.6);
  assert.equal(clampTongue3D({}).frenulum, DEFAULT_TONGUE_3D.frenulum);
});
