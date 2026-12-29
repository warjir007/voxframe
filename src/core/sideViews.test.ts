import test from 'node:test';
import assert from 'node:assert/strict';
import { checkSideView, pickSideViews, type SideView } from './sideViews';

const points = (noseX: number) => {
  const p = new Array(936).fill(0.5);
  const set = (i: number, x: number, y: number) => { p[i * 2] = x; p[i * 2 + 1] = y; };
  set(234, 0.2, 0.5); set(454, 0.8, 0.5); set(1, noseX, 0.55);
  set(33, 0.4, 0.4); set(263, 0.6, 0.4); set(13, 0.5, 0.65); set(152, 0.5, 0.8);
  return p;
};
const front = Array.from({ length: 468 }, (_, i) => [0, points(0.5)[i * 2 + 1], 0]).flat();

test('validates direction, angle and proportions, then assigns sides', () => {
  assert.deepEqual(checkSideView('right45', points(0.65), 42, front), []);
  assert.equal(checkSideView('left45', points(0.65), 10, front).length, 2);
  const v = (noseX: number, yawDeg: number): SideView => ({ slot: 'left45', dataUrl: '', points: points(noseX), yawDeg, aiGenerated: false });
  const picked = pickSideViews([v(0.7, 90), v(0.65, 45), v(0.35, 45)]);
  assert.equal(picked.left?.yawDeg, 45);
  assert.equal(picked.right?.points[2], 0.35);
});
