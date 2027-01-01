import test from 'node:test';
import assert from 'node:assert/strict';
import { applyRoundSensitivity } from './expressivePose';
import { clampMouthExpressiveConfig, DEFAULT_O_PUCKER_CONFIG } from '../../../core/anchors/mouthConfig';

test('圆拢敏感度 defaults to current behaviour for o/u and old profiles', () => {
  assert.equal(DEFAULT_O_PUCKER_CONFIG.roundSensitivity, 1);
  assert.ok(Math.abs(applyRoundSensitivity(0.92, undefined) - 0.92) < 1e-9);
  assert.ok(Math.abs(applyRoundSensitivity(0.98, 1) - 0.98) < 1e-9);
  assert.equal(clampMouthExpressiveConfig({ oPucker: {} }).oPucker.roundSensitivity, 1);
});

test('圆拢敏感度 scales o/u roundness and clamps', () => {
  assert.ok(Math.abs(applyRoundSensitivity(0.92, 0.5) - 0.46) < 1e-9);
  assert.ok(Math.abs(applyRoundSensitivity(0.5, 1.6) - 0.8) < 1e-9);
  assert.equal(applyRoundSensitivity(0.98, 2.5), 1.25);
  assert.equal(applyRoundSensitivity(0.98, 0), 0);
  assert.equal(clampMouthExpressiveConfig({ oPucker: { roundSensitivity: 9 } }).oPucker.roundSensitivity, 2.5);
});

import { oPuckerFactors } from './expressivePose';

test('O型嘟嘴 factors: defaults reproduce previous geometry', () => {
  const f = oPuckerFactors(DEFAULT_O_PUCKER_CONFIG);
  assert.equal(f.pinchWidthScale, 1);
  assert.ok(Math.abs(f.ringAspectScale - 1) < 1e-9);
  assert.equal(f.protrusionGain, 1.3);
  assert.equal(f.teethHide, 0.78);
});

test('O型嘟嘴 factors: every slider range is monotonic and unsaturated', () => {
  const base = { ...DEFAULT_O_PUCKER_CONFIG };
  const pinch = [0.4, 1.35, 2.2].map((v) => oPuckerFactors({ ...base, pinchStrength: v }).pinchWidthScale);
  assert.ok(pinch[0] > pinch[1] && pinch[1] > pinch[2], `pinch ${pinch}`);
  const ring = [0.4, 1.35, 2.2].map((v) => oPuckerFactors({ ...base, ringRoundness: v }).ringAspectScale);
  assert.ok(ring[0] < ring[1] && ring[1] < ring[2], `ring ${ring}`);
  const lip = [0, 1.3, 2.2].map((v) => oPuckerFactors({ ...base, lipProtrusion: v }).protrusionGain);
  assert.ok(lip[0] < lip[1] && lip[1] < lip[2], `lip ${lip}`);
  const teeth = [0, 0.78, 1].map((v) => oPuckerFactors({ ...base, teethRecession: v }).teethHide);
  assert.ok(teeth[0] < teeth[1] && teeth[1] < teeth[2], `teeth ${teeth}`);
  // 圆拢敏感度 at the mid-roundness preview pose stays visible to 2.5x
  assert.ok(applyRoundSensitivity(0.55, 0) < applyRoundSensitivity(0.55, 1));
  assert.ok(applyRoundSensitivity(0.55, 1) < applyRoundSensitivity(0.55, 2.5));
});
