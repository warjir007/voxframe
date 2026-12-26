import test from 'node:test';
import assert from 'node:assert/strict';
import { buildLipRings, lipRingPoint } from './lipRings';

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
