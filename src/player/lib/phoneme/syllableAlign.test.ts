import test from 'node:test';
import assert from 'node:assert/strict';
import { findSyllableSegments } from './syllableAlign';

test('splits bursts at valleys and refuses to invent boundaries', () => {
  const hump = (n: number) => Array.from({ length: n }, (_, i) => Math.max(0.1, Math.sin((Math.PI * (i + 0.5)) / n)));
  const env = [0, 0, ...hump(30), ...hump(20), 0, 0, 0, ...hump(25)];
  const segs = findSyllableSegments(env, 125, 3)!;
  assert.equal(segs.length, 3);
  assert.ok(Math.abs(segs[1].start - 32) <= 2);
  assert.equal(findSyllableSegments(new Array(100).fill(0.8), 125, 4), null);
});
