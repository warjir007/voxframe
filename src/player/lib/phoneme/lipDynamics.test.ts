import test from 'node:test';
import assert from 'node:assert/strict';
import { applyLipDynamics, softClamp } from './lipDynamics';

import { _emptyPhVis, interpArticulationInto } from './core';
import type { PhonemeViseme } from './types';

const frame = (openness: number, lipPress = 0, spread = 0, roundness = 0) => ({
  openness,
  spread,
  roundness,
  lipPress,
  labiodental: 0,
});

const mkVis = (partial: Partial<PhonemeViseme>): PhonemeViseme => ({
  ..._emptyPhVis,
  ...partial,
});

test('limits jumps without lag, keeps closures and range', () => {
  const src = [...Array(30).fill(0), ...Array(30).fill(1)].map((v) => frame(v));
  src[45] = frame(0, 0.95);
  const out = applyLipDynamics(src, 125);
  assert.ok(out[30].openness - out[29].openness < 0.5);
  assert.ok(out[29].openness > 0 && out[30].openness < 1);
  assert.equal(out[45].openness, 0);
  assert.ok(out.every((f) => f.openness >= 0 && f.openness <= 1.05));
  assert.ok(softClamp(3) <= 1.05);
});

test('round<->spread transitions vary continuously across threshold boundaries', () => {
  const targetI = mkVis({ openness: 0.30, spread: 0.78, roundness: 0.0 });
  const outA = mkVis({});
  const outB = mkVis({});
  // Previously hard-switched at roundness = 0.42
  let maxJump = 0;
  for (let r = 0.38; r <= 0.46; r += 0.005) {
    interpArticulationInto(mkVis({ openness: 0.44, roundness: r, spread: -0.1 }), targetI, 0.35, outA);
    interpArticulationInto(mkVis({ openness: 0.44, roundness: r + 0.005, spread: -0.1 }), targetI, 0.35, outB);
    maxJump = Math.max(
      maxJump,
      Math.abs(outB.openness - outA.openness),
      Math.abs(outB.spread - outA.spread),
      Math.abs(outB.roundness - outA.roundness)
    );
  }
  assert.ok(maxJump < 0.015, `expected continuous threshold transition, got jump ${maxJump}`);
});

test('O->I decouples early rounding from spread retraction and stays smooth', () => {
  const oVis = mkVis({ openness: 0.46, roundness: 0.85, spread: -0.25 });
  const iVis = mkVis({ openness: 0.28, roundness: 0.0, spread: 0.80 });
  const out = mkVis({});
  let prevOpen = oVis.openness;
  let prevSpread = oVis.spread;
  let prevRound = oVis.roundness;
  let maxStep = 0;
  for (let k = 1; k <= 100; k++) {
    interpArticulationInto(oVis, iVis, k / 100, out);
    maxStep = Math.max(
      maxStep,
      Math.abs(out.openness - prevOpen),
      Math.abs(out.spread - prevSpread),
      Math.abs(out.roundness - prevRound)
    );
    prevOpen = out.openness;
    prevSpread = out.spread;
    prevRound = out.roundness;
  }
  assert.ok(maxStep < 0.045, `expected smooth O->I stroke, got max step ${maxStep}`);
  interpArticulationInto(oVis, iVis, 0.45, out);
  const roundProgress = (oVis.roundness - out.roundness) / (oVis.roundness - iVis.roundness);
  const spreadProgress = (out.spread - oVis.spread) / (iVis.spread - oVis.spread);
  assert.ok(roundProgress > spreadProgress + 0.2, `O->I unrounding (${roundProgress.toFixed(2)}) should lead spread (${spreadProgress.toFixed(2)})`);
  assert.ok(out.roundness < 0.42, 'O->I should unround early');
  assert.ok(out.spread < 0.15, 'O->I should delay spread retraction');
});

test('bilabial release stays C1/C2 continuous without abrupt takeoff pop', () => {
  const bVis = mkVis({ openness: 0.0, lipPress: 0.95 });
  const aVis = mkVis({ openness: 0.88, spread: 0.12 });
  const out = mkVis({});
  interpArticulationInto(bVis, aVis, 0.02, out);
  assert.ok(out.openness < 0.02, `expected gentle takeoff at u=0.02, got ${out.openness}`);
  interpArticulationInto(bVis, aVis, 0.5, out);
  assert.ok(out.openness > 0.52, `expected crisp mid-release at u=0.5, got ${out.openness}`);
});

test('lipPress and labiodental spring-smooth flanks while preserving firm seal peaks', () => {
  const src = Array.from({ length: 60 }, (_, i) => ({
    openness: i >= 24 && i <= 28 ? 0 : 0.65,
    spread: 0,
    roundness: 0,
    lipPress: i >= 24 && i <= 28 ? 0.96 : 0,
    labiodental: i >= 40 && i <= 44 ? 0.92 : 0,
  }));
  const out = applyLipDynamics(src, 125);
  assert.equal(out[26].openness, 0);
  assert.ok(out[23].lipPress > 0.05 && out[23].lipPress < 0.9, `expected smoothed lipPress entry, got ${out[23].lipPress}`);
  assert.ok(out[26].lipPress > 0.85, `expected firm bilabial peak, got ${out[26].lipPress}`);
  assert.ok(out[39].labiodental > 0.05 && out[39].labiodental < 0.9, `expected smoothed labiodental entry, got ${out[39].labiodental}`);
  assert.ok(out[42].labiodental > 0.8, `expected firm labiodental peak, got ${out[42].labiodental}`);
});

test('closure hold weight transitions continuously around light consonants (0.28..0.60)', () => {
  const runAt = (press: number) => {
    const src = Array.from({ length: 20 }, (_, i) => frame(i === 10 ? 0.12 : 0.6, i === 10 ? press : 0));
    return applyLipDynamics(src, 125)[10].openness;
  };
  let prev = runAt(0.26);
  let maxJump = 0;
  for (let p = 0.265; p <= 0.62; p += 0.005) {
    const cur = runAt(p);
    maxJump = Math.max(maxJump, Math.abs(cur - prev));
    prev = cur;
  }
  assert.ok(maxJump < 0.015, `expected continuous closure-hold ramp, got max jump ${maxJump}`);
});

test('fast connected speech retains spread and roundness peaks better with fastFollow enabled', async () => {
  const { setOverride, clearOverrides } = await import('../../../core/params/tuningStore');
  const fps = 60;
  // Simulate rapid connected syllables flipping -0.5 -> +0.85 -> -0.5 every ~120ms (7 frames) at 1.6x rate
  const src = Array.from({ length: 49 }, (_, i) => {
    const phase = (i % 14) / 14;
    const wave = Math.sin(phase * Math.PI * 2);
    return {
      openness: 0.45,
      spread: wave >= 0 ? 0.85 * wave : 0.55 * wave,
      roundness: wave < 0 ? 0.9 * (-wave) : 0,
      lipPress: 0,
      labiodental: 0,
      speechRate: 1.6,
    };
  });
  try {
    setOverride('global', 'mouth.transition.fastFollow', 0);
    const slow = applyLipDynamics(src.map((f) => ({ ...f })), fps);
    setOverride('global', 'mouth.transition.fastFollow', 1);
    const fast = applyLipDynamics(src.map((f) => ({ ...f })), fps);
    const slowPeakSp = Math.max(...slow.map((f) => f.spread));
    const fastPeakSp = Math.max(...fast.map((f) => f.spread));
    const slowPeakRd = Math.max(...slow.map((f) => f.roundness));
    const fastPeakRd = Math.max(...fast.map((f) => f.roundness));
    assert.ok(fastPeakSp > slowPeakSp + 0.12, `expected fast spread peak (${fastPeakSp.toFixed(3)}) >> slow (${slowPeakSp.toFixed(3)})`);
    assert.ok(fastPeakRd > slowPeakRd + 0.10, `expected fast round peak (${fastPeakRd.toFixed(3)}) >> slow (${slowPeakRd.toFixed(3)})`);
  } finally {
    clearOverrides('global');
  }
});

const mouthFrame = (openness: number, lipPress = 0) => ({ openness, spread: 0, roundness: 0, lipPress, labiodental: 0 });

test('a transition has no mid-way stall and stays on time', () => {
  const out = applyLipDynamics([...Array(60).fill(0), ...Array(60).fill(0.6)].map((v) => mouthFrame(v)), 120);
  const speed = out.slice(1).map((f, i) => f.openness - out[i].openness);
  const peak = speed.indexOf(Math.max(...speed));
  for (let i = 1; i < speed.length; i++) {
    assert.ok((i <= peak ? speed[i - 1] - speed[i] : speed[i] - speed[i - 1]) < 0.002, `stall at ${i}`);
  }
  assert.ok(Math.abs(peak - 59) <= 1, `off centre: ${peak}`);
});

test('lips close fully, over more than one frame', () => {
  const out = applyLipDynamics(
    [...Array(40).fill(0), ...Array(10).fill(1), ...Array(40).fill(0)].map((p) => mouthFrame(p ? 0 : 0.6, p)),
    120
  );
  assert.ok(Math.min(...out.map((f) => f.openness)) < 0.01);
  assert.equal(Math.max(...out.map((f) => f.lipPress)), 1);
  for (let i = 1; i < out.length; i++) assert.ok(Math.abs(out[i].openness - out[i - 1].openness) < 0.25, `snap at ${i}`);
});
