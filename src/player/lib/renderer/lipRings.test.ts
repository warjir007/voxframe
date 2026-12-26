import test from 'node:test';
import assert from 'node:assert/strict';
import { buildLipRings, lipRingPoint, LiveRingBins } from './lipRings';

test('rings meet at corners and stay nested', () => {
  const a = (...v: number[]) => Float32Array.from(v);
  const r = buildLipRings(-10, 10, a(0, -1, 2, -1, 0), a(1, 1, 1, 1, 1), a(0, -4, -3, -4, 0), a(1, 5, 0, 5, 1));
  assert.deepEqual(lipRingPoint(r, 'inner', 0), lipRingPoint(r, 'outer', 0));
  assert.deepEqual(lipRingPoint(r, 'inner', 0.5), lipRingPoint(r, 'outer', 0.5));
  for (let k = 0; k < 40; k++) {
    const s = k / 40;
    const [u, vi] = lipRingPoint(r, 'inner', s);
    const [uo, vo] = lipRingPoint(r, 'outer', s);
    assert.equal(u, uo);
    assert.ok(s <= 0.5 ? vo <= vi + 1e-6 : vo >= vi - 1e-6);
  }
});

test('live bins reproduce the recorded contour', () => {
  const bins = new LiveRingBins();
  assert.equal(bins.toRings(), null);
  for (let i = 0; i <= 64; i++) {
    const t = i / 64;
    const open = 6 * Math.sin(Math.PI * t);
    bins.add(t, -20 + 40 * t, -open - 3, -open, open, open + 4);
  }
  const rings = bins.toRings()!;
  assert.deepEqual(lipRingPoint(rings, 'inner', 0.25), [0, -6]);
  assert.deepEqual(lipRingPoint(rings, 'inner', 0.75), [0, 6]);
});
