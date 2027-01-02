import test from 'node:test';
import assert from 'node:assert/strict';
import { stepTongueSpring } from './tongueMotion';
import { REST_TONGUE } from './tongueModel';

test('tongue springs ease in, settle without overshoot, and the tip leads the body', () => {
  const pose = { ...REST_TONGUE };
  const velocity = {};
  const target = { ...REST_TONGUE, tipUp: 1, bodyUp: 1 };
  const tip = [pose.tipUp];
  const body = [pose.bodyUp];
  for (let i = 0; i < 40; i++) {
    stepTongueSpring(pose, velocity, target, 1 / 120);
    tip.push(pose.tipUp);
    body.push(pose.bodyUp);
  }
  assert.ok(tip[2] - tip[1] > tip[1] - tip[0], 'starts gently');
  assert.ok(Math.max(...tip) <= 1 && tip.at(-1)! > 0.99);
  const half = (v: number[]) => v.findIndex((x) => x >= (v[0] + 1) / 2);
  assert.ok(half(tip) < half(body));
});
