// Behavioural tests for the parameter registry + evaluation pipeline
// (run: npx tsx this file). Covers clamp, priority arbitration, blend,
// constraints, layer resolution, migration and default equivalence with
// the previously hard-coded constants.
import assert from 'node:assert';
import {
  PARAM_DEFS, clampParam, migrateParams, paramDefault, resolveParams,
  validateParams,
} from './registry';
import { ParamEvaluator, applyConstraints, smoothToward } from './evaluate';

let passed = 0;
const check = (name: string, fn: () => void) => {
  fn();
  passed += 1;
  console.log(`ok - ${name}`);
};

check('defaults equal previously hard-coded constants', () => {
  assert.equal(paramDefault('render.lipReliefStrength'), 1.28); // LIP_3D_STRENGTH
  assert.equal(paramDefault('neck.band'), 0.14); // NECK_BAND
  assert.equal(paramDefault('head.yaw.limit'), 28);
  assert.equal(paramDefault('head.pitch.limit'), 16);
  assert.equal(paramDefault('head.roll.limit'), 9);
  assert.equal(paramDefault('mouth.decay.pauseMs'), 46);
  assert.equal(paramDefault('mouth.decay.fastMs'), 24);
  assert.equal(paramDefault('mouth.anticipation.openMs'), 26);
  assert.equal(paramDefault('mouth.anticipation.roundMs'), 70);
  assert.equal(paramDefault('mouth.transition.springScale'), 1.0);
  assert.equal(paramDefault('mouth.transition.leadMs'), 28);
  assert.equal(paramDefault('mouth.transition.dynSpeed'), 1.0);
  assert.equal(paramDefault('mouth.transition.overlapScale'), 0.78);
  assert.equal(paramDefault('mouth.transition.bridgeScale'), 1.0);
  assert.equal(paramDefault('mouth.transition.roundLeadMs'), 42);
  assert.equal(paramDefault('mouth.transition.fastFollow'), 1.0);
  for (const id of [
    'mouth.transition.springScale', 'mouth.transition.leadMs', 'mouth.transition.dynSpeed',
    'mouth.transition.overlapScale', 'mouth.transition.bridgeScale',
    'mouth.transition.roundLeadMs', 'mouth.transition.fastFollow',
  ]) {
    assert.notEqual(PARAM_DEFS.find((d) => d.id === id)?.wired, false, `${id} should be wired`);
  }
  const expectedNewParams: Array<[string, number]> = [
    ['mouth.perf.levelTolDeg', 0],
    ['mouth.perf.warpQuality', 1],
    ['mouth.perf.skipDiffPx', 0.045],
    ['mouth.perf.cavityQuant', 1.0],
    ['mouth.perf.cavityLiveHz', 2],
    ['mouth.perf.cavityDetail', 1],
    ['mouth.perf.creaseEnabled', 1],
    ['mouth.dynamics.openMinCut', 19.5],
    ['mouth.dynamics.shapeMinCut', 13.0],
    ['mouth.dynamics.openBeta', 3.5],
    ['mouth.dynamics.openMaxStep', 0.26],
    ['mouth.dynamics.softCloseRatio', 0.76],
    ['mouth.dynamics.bilabialSnap', 1.0],
    ['mouth.dynamics.tongueSpeed', 1.0],
    ['mouth.dynamics.spreadAttackOmega', 19],
    ['mouth.dynamics.spreadReleaseOmega', 15.5],
    ['mouth.dynamics.roundAttackOmega', 22],
    ['mouth.dynamics.roundReleaseOmega', 17.5],
    ['mouth.dynamics.springVMax', 1.0],
    ['mouth.dynamics.peakPreserve', 1.0],
    ['mouth.dynamics.accelLimit', 1.0],
  ];
  for (const [id, defVal] of expectedNewParams) {
    assert.equal(paramDefault(id), defVal, `${id} default`);
    assert.notEqual(PARAM_DEFS.find((d) => d.id === id)?.wired, false, `${id} should be wired`);
  }
  assert.equal(paramDefault('render.maskScreenLock'), 1); // projected-coordinate mask on
  assert.equal(paramDefault('mouth.jaw.open'), 0); // rest pose
});

check('registry ids are unique and defaults inside range', () => {
  const ids = new Set(PARAM_DEFS.map((d) => d.id));
  assert.equal(ids.size, PARAM_DEFS.length);
  for (const d of PARAM_DEFS) assert.ok(d.default >= d.min && d.default <= d.max, d.id);
});

check('clamp limits to range, non-finite falls back to default', () => {
  assert.equal(clampParam('mouth.jaw.open', 2), 1);
  assert.equal(clampParam('mouth.spread', -5), -1);
  assert.equal(clampParam('mouth.jaw.open', Number.NaN), 0);
});

check('layer resolution: default -> type -> character -> runtime', () => {
  const v = resolveParams({
    characterType: 'anime',
    character: { 'head.yaw.limit': 30 },
    runtime: { 'mouth.jaw.open': 0.8 },
  });
  assert.equal(v['head.yaw.limit'], 30); // character beats type preset 34
  assert.equal(v['head.pitch.limit'], 20); // type preset
  assert.equal(v['mouth.jaw.open'], 0.8);
  assert.equal(v['neck.band'], 0.14); // untouched default
  assert.equal(resolveParams()['head.yaw.limit'], 28); // human = identity
});

check('priority arbitration: higher priority intent wins', () => {
  const ev = new ParamEvaluator();
  const snap = ev.evaluate([
    { id: 'mouth.jaw.open', value: 0.2, priority: 10, source: 'acoustic' },
    { id: 'mouth.jaw.open', value: 0.9, priority: 40, source: 'speech' },
  ], 1000); // long dt: smoothing settles
  assert.ok(Math.abs(snap.values['mouth.jaw.open'] - 0.9) < 0.001);
  assert.equal(snap.sources['mouth.jaw.open'], 'speech');
});

check('add blend combines intents over base (brows)', () => {
  const ev = new ParamEvaluator();
  const snap = ev.evaluate([
    { id: 'brows.raise', value: 0.3, priority: 1, source: 'expression' },
    { id: 'brows.raise', value: 0.2, priority: 1, source: 'prosody' },
  ], 16);
  assert.ok(Math.abs(snap.values['brows.raise'] - 0.5) < 1e-9);
});

check('press constraint forces jaw closed', () => {
  const values = { 'mouth.press': 0.97, 'mouth.jaw.open': 0.8 };
  applyConstraints(values);
  assert.ok(values['mouth.jaw.open'] < 0.03);
  const ev = new ParamEvaluator();
  const snap = ev.evaluate([
    { id: 'mouth.press', value: 1, priority: 40, source: 'speech' },
    { id: 'mouth.jaw.open', value: 0.8, priority: 40, source: 'speech' },
  ], 1000);
  assert.ok(snap.values['mouth.jaw.open'] < 0.001);
});

check('pose budget scales combined extremes, leaves small poses alone', () => {
  const small = { 'head.yaw': 5, 'head.pitch': 3, 'head.roll': 2 };
  applyConstraints(small);
  assert.deepEqual(small, { 'head.yaw': 5, 'head.pitch': 3, 'head.roll': 2 });
  const big = { 'head.yaw': 28, 'head.pitch': 16, 'head.roll': 9 };
  applyConstraints(big);
  const budget = (big['head.yaw'] / 28) ** 2 + (big['head.pitch'] / 16) ** 2 + (big['head.roll'] / 9) ** 2;
  assert.ok(Math.abs(budget - 1.44) < 1e-9);
});

check('smoothing is frame-rate independent', () => {
  const oneStep = smoothToward(0, 1, 100, 50, 50);
  let v = 0;
  for (let i = 0; i < 10; i++) v = smoothToward(v, 1, 10, 50, 50);
  assert.ok(Math.abs(oneStep - v) < 1e-9);
});

check('snapshot object is reused across frames', () => {
  const ev = new ParamEvaluator();
  const a = ev.evaluate([], 16);
  const b = ev.evaluate([], 16);
  assert.equal(a, b);
  assert.equal(b.frame, 2);
  assert.equal(b.values['mouth.jaw.open'], 0); // rest stays rest
});

check('migration maps legacy names, clamps, preserves unknown', () => {
  const m = migrateParams({ openness: 0.5, lipPress: 2, neckBand: 0.2, customField: 'x' });
  assert.equal(m.paramsVersion, 1);
  assert.equal(m.values['mouth.jaw.open'], 0.5);
  assert.equal(m.values['mouth.press'], 1); // clamped
  assert.equal(m.values['neck.band'], 0.2);
  assert.equal(m.unknown.customField, 'x');
  assert.ok(m.warnings.length >= 2);
  assert.deepEqual(migrateParams(null).values, {});
});

check('validation warns on unknown and out-of-range', () => {
  const w = validateParams({ 'mouth.jaw.open': 5, 'nope.x': 1 });
  assert.equal(w.length, 2);
});

console.log(`\n${passed} checks passed`);
