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

import { bigLaughFactors, laughBiasSoftCap } from './expressivePose';
import { DEFAULT_BIG_LAUGH_CONFIG } from '../../../core/anchors/mouthConfig';

test('大笑 factors: defaults reproduce previous geometry', () => {
  const f = bigLaughFactors(DEFAULT_BIG_LAUGH_CONFIG);
  assert.equal(f.widthGain, 1.35);
  assert.equal(f.cornerGain, 1.35);
  assert.equal(f.teethGain, 1.3);
  assert.equal(f.cheekGain, 1.25);
  // default 情绪联动 0.70 joy bias stays under the old cap, unchanged
  assert.ok(Math.abs(laughBiasSoftCap(0.72 * 0.7 * 1.15) - 0.72 * 0.7 * 1.15) < 1e-9);
});

test('大笑 factors: every slider range is monotonic and unsaturated', () => {
  const base = { ...DEFAULT_BIG_LAUGH_CONFIG };
  const width = [0.7, 1.35, 1.6, 2.2].map((v) => bigLaughFactors({ ...base, widthBoost: v }).widthGain);
  assert.ok(width[0] < width[1] && width[1] < width[2] && width[2] < width[3], `width ${width}`);
  const corner = [0, 1.35, 1.6, 2.5].map((v) => bigLaughFactors({ ...base, cornerLift: v }).cornerGain);
  assert.ok(corner[0] < corner[1] && corner[1] < corner[2] && corner[2] < corner[3], `corner ${corner}`);
  const teeth = [0, 1.3, 1.5, 2.2].map((v) => bigLaughFactors({ ...base, upperTeethReveal: v }).teethGain);
  assert.ok(teeth[0] < teeth[1] && teeth[1] < teeth[2] && teeth[2] < teeth[3], `teeth ${teeth}`);
  const cheek = [0, 1.25, 2.2].map((v) => bigLaughFactors({ ...base, cheekLift: v }).cheekGain);
  assert.ok(cheek[0] < cheek[1] && cheek[1] < cheek[2], `cheek ${cheek}`);
  // 情绪联动 joy bias: old hard cap 1.05 hit at coupling ~1.27, now rising to 1.5
  const bias = [0, 0.7, 1.27, 1.5].map((c) => laughBiasSoftCap(0.72 * c * 1.15));
  assert.ok(bias[0] < bias[1] && bias[1] < bias[2] && bias[2] < bias[3], `bias ${bias}`);
  // 待机大笑幅度 idle bias is identity across 0..1
  assert.equal(laughBiasSoftCap(0), 0);
  assert.equal(laughBiasSoftCap(1), 1);
});

import { cornerMusclePullFactors, muscleCouplingFactors, stepCheekSoftTissueInto, stepJawSilhouette } from './mouthTemporal';
import { DEFAULT_SPEECH_SKIN_CONFIG } from '../../../core/anchors/mouthConfig';

test('横纵肌肉关联敏感度: default 1 is gentler than previous behaviour', () => {
  assert.equal(DEFAULT_SPEECH_SKIN_CONFIG.muscleCouplingSensitivity, 1);
  const f = muscleCouplingFactors(undefined);
  assert.equal(f.sensitivity, 1);
  assert.ok(Math.abs(f.gain - 0.65) < 1e-9);
  assert.ok(Math.abs(f.rateScale - 0.72) < 1e-9);
  assert.ok(Math.abs(f.tauScale - 1 / 0.72) < 1e-9);
  // old profiles without the field default to 1; out-of-range clamps 0..2
  assert.equal(clampMouthExpressiveConfig({ speechSkin: {} }).speechSkin.muscleCouplingSensitivity, 1);
  assert.equal(clampMouthExpressiveConfig({ speechSkin: { muscleCouplingSensitivity: 9 } }).speechSkin.muscleCouplingSensitivity, 2);
  assert.equal(clampMouthExpressiveConfig({ speechSkin: { muscleCouplingSensitivity: -1 } }).speechSkin.muscleCouplingSensitivity, 0);
});

test('横纵肌肉关联敏感度: gain and rate monotonic across 0..2', () => {
  const rows = [0, 0.5, 1, 1.5, 2].map((s) => muscleCouplingFactors(s));
  assert.equal(rows[0].gain, 0);
  for (let i = 1; i < rows.length; i++) {
    assert.ok(rows[i].gain > rows[i - 1].gain, `gain ${rows.map((r) => r.gain)}`);
    assert.ok(rows[i].rateScale > rows[i - 1].rateScale, `rate ${rows.map((r) => r.rateScale)}`);
  }
  assert.ok(Math.abs(rows[4].gain - 1.3) < 1e-9);
  assert.ok(Math.abs(rows[4].rateScale - 1.12) < 1e-9);
});

test('横纵肌肉关联敏感度: cheek soft-tissue step is slower at default, faster at 2', () => {
  const spreadAfter100ms = (sens: number) => {
    const ctx = {} as CanvasRenderingContext2D;
    stepCheekSoftTissueInto(ctx, 0, true, false, 0, 0, 0, 0, 0, 0, sens);
    return stepCheekSoftTissueInto(ctx, 0.1, true, false, 0.38, 0.55, 0.15, 5, 0, 0.6, sens).spread;
  };
  const oldRate = 0.55 * (1 - Math.exp(-11.8 * 0.1));
  const gentle = spreadAfter100ms(1);
  const strong = spreadAfter100ms(2);
  assert.ok(Math.abs(gentle - 0.55 * (1 - Math.exp(-11.8 * 0.72 * 0.1))) < 1e-9);
  assert.ok(gentle < oldRate && oldRate < strong, `${gentle} ${oldRate} ${strong}`);
});

test('横纵肌肉关联敏感度: jaw silhouette tau stretches at default', () => {
  const dropAfter100ms = (sens: number) => {
    const ctx = {} as CanvasRenderingContext2D;
    stepJawSilhouette(ctx, 0, true, 0, sens);
    return stepJawSilhouette(ctx, 0.1, true, 10, sens);
  };
  const gentle = dropAfter100ms(1);
  const strong = dropAfter100ms(2);
  assert.ok(Math.abs(gentle - 10 * (1 - Math.exp(-0.1 / (0.036 / 0.72)))) < 1e-9);
  assert.ok(gentle < strong && strong < 10, `${gentle} ${strong}`);
});

test('嘴角内拉肌肉强度: default, clamping, and monotonic factors across 0..2', () => {
  assert.equal(DEFAULT_SPEECH_SKIN_CONFIG.cornerMusclePull, 1);
  assert.equal(clampMouthExpressiveConfig({ speechSkin: {} }).speechSkin.cornerMusclePull, 1);
  assert.equal(clampMouthExpressiveConfig({ speechSkin: { cornerMusclePull: 9 } }).speechSkin.cornerMusclePull, 2);
  assert.equal(clampMouthExpressiveConfig({ speechSkin: { cornerMusclePull: -1 } }).speechSkin.cornerMusclePull, 0);

  const fUndef = cornerMusclePullFactors(undefined);
  assert.equal(fUndef.pull, 1);
  assert.equal(fUndef.inwardCheekScale, 0.5);

  const f0 = cornerMusclePullFactors(0);
  const f1 = cornerMusclePullFactors(1);
  const f2 = cornerMusclePullFactors(2);
  assert.equal(f0.inwardCheekScale, 0);
  assert.equal(f1.inwardCheekScale, 0.5);
  assert.equal(f2.inwardCheekScale, 1);
  assert.ok(f0.inwardCheekScale < f1.inwardCheekScale && f1.inwardCheekScale < f2.inwardCheekScale);
});
