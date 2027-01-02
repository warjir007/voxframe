import { test } from 'node:test';
import assert from 'node:assert/strict';
import { findHeadBox } from './backShell.ts';

test('findHeadBox stops at the neck and ignores the shoulders', () => {
  const w = 200, h = 300, fg = new Uint8Array(w * h);
  const fill = (x0: number, x1: number, y0: number, y1: number) => {
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) fg[y * w + x] = 1;
  };
  fill(60, 140, 20, 120); // head
  fill(80, 120, 120, 150); // neck
  fill(10, 190, 150, 300); // shoulders
  const box = findHeadBox(fg, w, h)!;
  assert.deepEqual([box.x0, box.x1, box.y0], [60, 139, 20]);
  assert.ok(box.y1 >= 120 && box.y1 < 150);
});
