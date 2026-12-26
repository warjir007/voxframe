import test from 'node:test';
import assert from 'node:assert/strict';
import { refineMaskAlphaEdges } from './maskEdgeRefine';

const W = 120;
const H = 120;
const edgeX = (a: Uint8Array, y: number) => {
  for (let x = 0; x < W; x++) if (a[y * W + x] > 128) return x;
  return -1;
};

test('solid teeth sticking out of a straight cheek edge are removed', () => {
  const a = new Uint8Array(W * H);
  for (let y = 0; y < H; y++)
    for (let x = 60; x < W; x++) a[y * W + x] = 255;
  // 3px-wide, 6px-long solid teeth every 12 rows (segmentation staircase)
  for (let y0 = 12; y0 < H - 12; y0 += 12)
    for (let y = y0; y < y0 + 3; y++)
      for (let x = 54; x < 60; x++) a[y * W + x] = 255;
  const before = Array.from({ length: H }, (_, y) => edgeX(a, y));
  assert.equal(Math.min(...before.slice(6, H - 6)), 54);
  const r = refineMaskAlphaEdges(a, W, H, { radius: 3 });
  const after = Array.from({ length: H }, (_, y) => edgeX(r, y));
  const mid = after.slice(6, H - 6);
  // No row may stick out more than 1px past the straight edge.
  assert.ok(Math.min(...mid) >= 59, `min edge ${Math.min(...mid)}`);
  assert.ok(Math.max(...mid) <= 61, `max edge ${Math.max(...mid)}`);
});

test('straight edge does not shift and becomes a smooth AA ramp', () => {
  const a = new Uint8Array(W * H);
  for (let y = 0; y < H; y++)
    for (let x = 60; x < W; x++) a[y * W + x] = 255;
  const r = refineMaskAlphaEdges(a, W, H, { radius: 3 });
  const y = 60;
  assert.equal(edgeX(r, y), 60);
  const profile = Array.from({ length: 11 }, (_, i) => r[y * W + 55 + i]);
  for (let i = 1; i < profile.length; i++)
    assert.ok(profile[i] >= profile[i - 1], `non-monotonic ${profile}`);
  assert.ok(profile.some((v) => v > 20 && v < 235), `no AA ramp ${profile}`);
});

test('interior soft alpha and far exterior are byte-identical', () => {
  const a = new Uint8Array(W * H);
  for (let y = 0; y < H; y++)
    for (let x = 40; x < W; x++) a[y * W + x] = 180; // soft interior
  a[10 * W + 5] = 90; // far exterior speckle
  const r = refineMaskAlphaEdges(a, W, H, { radius: 3 });
  assert.equal(r[60 * W + 100], 180);
  assert.equal(r[10 * W + 5], 90);
  assert.equal(r[60 * W + 10], 0);
});

test('thin soft hair strand keeps partial alpha', () => {
  const a = new Uint8Array(W * H);
  for (let y = 0; y < H; y++)
    for (let x = 70; x < W; x++) a[y * W + x] = 255;
  for (let y = 20; y < 100; y++) a[y * W + 64] = 170; // 1px soft strand
  const r = refineMaskAlphaEdges(a, W, H, { radius: 3 });
  assert.ok(r[60 * W + 64] >= 60, `strand alpha ${r[60 * W + 64]}`);
});
