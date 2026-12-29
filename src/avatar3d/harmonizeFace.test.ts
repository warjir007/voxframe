import { test } from 'node:test';
import assert from 'node:assert/strict';
import { solveTone } from './harmonizeFace.ts';

test('solveTone fills the interior from the fixed rim', () => {
  // square rim (0-3) around one centre vertex (4)
  const index = [0, 1, 4, 1, 2, 4, 2, 3, 4, 3, 0, 4];
  const rim = new Map<number, [number, number, number]>([0, 1, 2, 3].map((i) => [i, [0.1, 0, -0.1]]));
  const out = solveTone(5, index, rim);
  assert.ok(Math.abs(out[12] - 0.1) < 1e-6);
  assert.ok(Math.abs(out[14] + 0.1) < 1e-6);
});
