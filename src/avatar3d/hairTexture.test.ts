import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fitLine } from './hairTexture.ts';

test('fitLine recovers a linear mapping', () => {
  const [k, b] = fitLine([0, 1, 2], [1, 3, 5]);
  assert.ok(Math.abs(k - 2) < 1e-9 && Math.abs(b - 1) < 1e-9);
});
