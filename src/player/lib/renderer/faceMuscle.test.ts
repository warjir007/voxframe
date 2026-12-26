import test from 'node:test';
import assert from 'node:assert/strict';
import { createFaceMuscleState, stepFaceMuscle } from './faceMuscle';

test('zero at rest, trails the jaw, reacts to closure and settles', () => {
  const s = createFaceMuscleState();
  let t = 0;
  const run = (n: number, open: number, press: number) => {
    let out = stepFaceMuscle(s, (t += 1 / 60), open, press, 0, 0);
    for (let i = 1; i < n; i++) out = stepFaceMuscle(s, (t += 1 / 60), open, press, 0, 0);
    return out;
  };
  assert.deepEqual(run(30, 0, 0), { jawLag: 0, mentalis: 0, puff: 0 });
  assert.ok(run(1, 0.8, 0).jawLag < 0);
  assert.ok(Math.abs(run(90, 0.8, 0).jawLag) < 0.005);
  const closed = run(12, 0, 1);
  assert.ok(closed.mentalis > 0.8 && closed.puff > 0.8);
  assert.ok(run(90, 0, 0).puff < 0.01);
});
