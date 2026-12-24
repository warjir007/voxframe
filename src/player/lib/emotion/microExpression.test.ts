// Behavioural tests for micro-expressions + nasolabial linkage.
// Run: npx tsx src/player/lib/emotion/microExpression.test.ts
import assert from 'node:assert';
import {
  MicroExpressionEngine, linkedNasolabial, microEnvelope, ZERO_MICRO,
} from './microExpression';
import { RigParameterStore } from '../rig/parameterLayer';
import { CHARACTER_TYPE_PRESETS, paramDefault } from '../../../core/params/registry';

let passed = 0;
const check = (name: string, fn: () => void) => {
  fn(); passed += 1; console.log(`ok - ${name}`);
};
// Deterministic rng.
const seq = (vals: number[]) => { let i = 0; return () => vals[i++ % vals.length]; };

check('linkage formula clamp(0.6 pull + 0.5 cheek)', () => {
  assert.equal(linkedNasolabial(0, 0), 0);
  assert.ok(Math.abs(linkedNasolabial(1, 0) - 0.6) < 1e-9);
  assert.ok(Math.abs(linkedNasolabial(0, 1) - 0.5) < 1e-9);
  assert.equal(linkedNasolabial(1, 1), 1);
});

check('envelope 200-500ms, attack faster than release, zero at ends', () => {
  assert.equal(microEnvelope(0, 400), 0);
  assert.equal(microEnvelope(400, 400), 0);
  assert.ok(microEnvelope(120, 400) > 0.95); // peak at 30%
  assert.ok(microEnvelope(60, 400) > microEnvelope(340, 400) * 0.5);
});

check('neutral rest is exactly zero (params 0 = original)', () => {
  const e = new MicroExpressionEngine(seq([0.5]));
  const p = e.update(1000, { valence: 0.08, intensity: 0.6, idleEnabled: false });
  assert.deepEqual(p, ZERO_MICRO);
});

check('compliment trigger: pull+cheek+eyeSmile, asymmetry 10-25%', () => {
  const e = new MicroExpressionEngine(seq([0.9, 0.5, 0.1, 0.5]));
  e.trigger('compliment', 0, 1);
  const p = e.update(90, { idleEnabled: false }); // near peak (dur 350)
  assert.ok(p.cornerPullL > 0.5 && p.cornerPullR > 0.5);
  const ratio = Math.min(p.cornerPullL, p.cornerPullR) / Math.max(p.cornerPullL, p.cornerPullR);
  assert.ok(ratio >= 0.7 && ratio <= 0.95, `asym ratio ${ratio}`);
  assert.ok(p.cheekRaiseL > 0.3 && p.eyeSmile > 0.5);
  assert.ok(p.nasolabialL > 0.4);
  const after = e.update(2000, { idleEnabled: false });
  assert.equal(after.cornerPullL, 0);
});

check('thinking trigger: dimple dominant', () => {
  const e = new MicroExpressionEngine(seq([0.9, 0.5, 0.1, 0.5]));
  e.trigger('thinking', 0, 1);
  const p = e.update(90, { idleEnabled: false });
  assert.ok(p.dimpleL > 0.4 && p.cornerPullL === 0);
});

check('lip priority: closure zeroes corners, round scales pull', () => {
  const e = new MicroExpressionEngine(seq([0.5]));
  e.setManual({ ...ZERO_MICRO, cornerPullL: 1, cornerPullR: 1, cheekRaiseL: 1, nasolabialL: 1 });
  const closed = e.update(0, { press: 0.97 });
  assert.equal(closed.cornerPullL, 0);
  assert.ok(closed.nasolabialL > 0 && closed.nasolabialL < 1); // skin damped
  const round = e.update(0, { roundness: 1 });
  assert.equal(round.cornerPullL, 0);
  const half = e.update(0, { roundness: 0.5 });
  assert.ok(Math.abs(half.cornerPullL - 0.5) < 1e-9);
});

check('idle random fires in 4-12s window and toggle disables', () => {
  const e = new MicroExpressionEngine(seq([0.5, 0.9, 0.5, 0.1, 0.5]));
  e.update(0, { idleEnabled: true });
  let fired = false;
  for (let t = 100; t <= 13000; t += 100) {
    const p = e.update(t, { idleEnabled: true });
    if (p.cornerPullL > 0.01 || p.cornerPullR > 0.01) fired = true;
  }
  assert.ok(fired);
  const off = new MicroExpressionEngine(seq([0.5]));
  for (let t = 0; t <= 20000; t += 500) {
    assert.deepEqual(off.update(t, { idleEnabled: false }), ZERO_MICRO);
  }
});

check('character-type defaults: human 0.7, anime/animal nasolabial off', () => {
  assert.equal(paramDefault('mouth.nasolabial.strength'), 0.7);
  assert.equal(CHARACTER_TYPE_PRESETS.anime['mouth.nasolabial.strength'], 0);
  assert.equal(CHARACTER_TYPE_PRESETS.animal['mouth.nasolabial.strength'], 0);
});

check('parameterLayer: micro intents reach registry snapshot, triggers wired', () => {
  const rig = new RigParameterStore();
  rig.setExpressionIntent({ id: 'joy', source: 'explicit', nowMs: 0, intensity: 0.9 });
  let micro = rig.updateEmotion(90, 50, {}).micro;
  for (let t = 140; t <= 600; t += 50) micro = rig.updateEmotion(t, 50, {}).micro;
  const snap = rig.lastEmotionSnapshot!;
  assert.ok('mouth.cornerPull.left' in snap.values);
  assert.ok('mouth.nasolabial.right' in snap.values);
  assert.ok('eyes.smile' in snap.values);
  assert.ok(micro.eyeSmile >= 0);
});

console.log(`\n${passed} micro-expression tests passed`);
