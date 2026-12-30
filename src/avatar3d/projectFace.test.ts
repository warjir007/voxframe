import { test } from 'node:test';
import assert from 'node:assert/strict';
import { rasterizeWarp } from './projectFace.ts';

test('rasterizeWarp interpolates uv and alpha inside the triangle only', () => {
  const t = rasterizeWarp([0, 0, 1, 0, 0, 1], [0, 0, 1, 0, 0, 1], [1, 1, 1], [0, 1, 2], 8);
  const at = (x: number, y: number) => [...t.slice((y * 8 + x) * 4, (y * 8 + x) * 4 + 4)];
  assert.deepEqual(at(1, 2), [1.5 / 8, 2.5 / 8, 1, 1]);
  assert.deepEqual(at(7, 7), [0, 0, 0, 0]);
});
