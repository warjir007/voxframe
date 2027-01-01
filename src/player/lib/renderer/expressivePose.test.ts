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
