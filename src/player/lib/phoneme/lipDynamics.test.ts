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

