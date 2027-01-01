import test from 'node:test';
import assert from 'node:assert/strict';
import { stepHorizontalSpring, SPREAD_SPRING, ROUND_SPRING, type HorizontalSpringOpts } from './horizontalSpring';
import { applyLipDynamics } from './phoneme/lipDynamics';

const FPS = 60;
function runSpring(targets: number[], opts: HorizontalSpringOpts = SPREAD_SPRING) {
  const st = { x: targets[0], v: 0 };
  const out: number[] = [];
  for (const t of targets) {
    stepHorizontalSpring(st, t, 1 / FPS, opts);
    out.push(st.x);
  }
  return out;
}
function peakVel(x: number[], fps = FPS) {
  return Math.max(...x.slice(1).map((v, i) => Math.abs(v - x[i]) * fps));
}
function peakJerk(x: number[], fps = FPS) {
  const vel = x.slice(1).map((v, i) => (v - x[i]) * fps);
  const acc = vel.slice(1).map((v, i) => (v - vel[i]) * fps);
  return Math.max(...acc.slice(1).map((v, i) => Math.abs(v - acc[i]) * fps));
}

test('spread step is an S-curve: gradual onset, bounded speed, no overshoot', () => {
  const targets = [...Array(10).fill(0), ...Array(50).fill(0.6)];
  const x = runSpring(targets);
  // First frame after the step moves only a small fraction (no snap).
  assert.ok(x[10] < 0.06, `onset too abrupt: ${x[10]}`);
  assert.ok(peakVel(x) < 4.0, `peak velocity too high: ${peakVel(x)}`);
  assert.ok(Math.max(...x) <= 0.6 + 1e-9, 'overshoot');
  // Reaches most of the stroke within ~150ms and settles.
  assert.ok(x[19] > 0.45, `too slow at 150ms: ${x[19]}`);
  assert.ok(Math.abs(x[59] - 0.6) < 0.01, `not settled: ${x[59]}`);
});

test('release settles slower than attack (asymmetric)', () => {
  const attack = runSpring([...Array(10).fill(0), ...Array(50).fill(0.6)]);
  const release = runSpring([...Array(10).fill(0.6), ...Array(50).fill(0)]);
  const attackProgress = attack[16] / 0.6; // 100ms in
  const releaseProgress = 1 - release[16] / 0.6;
  assert.ok(releaseProgress < attackProgress, `release ${releaseProgress} !< attack ${attackProgress}`);
});

test('roundness leads spread toward pucker', () => {
  const targets = [...Array(10).fill(0), ...Array(50).fill(0.8)];
  const spread = runSpring(targets, SPREAD_SPRING);
  const round = runSpring(targets, ROUND_SPRING);
  assert.ok(round[15] > spread[15] + 0.03, `round ${round[15]} should lead spread ${spread[15]}`);
});

test('mid-stroke reversal carries momentum without jitter or overshoot', () => {
  // o -> i -> o phoneme flips every 130ms
  // Targets ramp over ~80ms as coarticulation produces them (not steps).
  const tg = [-0.5, 0.55, -0.5, 0.55, 0];
  const targets: number[] = [];
  for (let sIdx = 0; sIdx < tg.length; sIdx++) {
    for (let i = 0; i < 8; i++) {
      const u = Math.min(1, i / 5);
      const sm = u * u * (3 - 2 * u);
      const prev = sIdx ? tg[sIdx - 1] : tg[0];
      targets.push(prev + (tg[sIdx] - prev) * sm);
    }
  }
  const x = runSpring(targets);
  assert.ok(Math.max(...x) <= 0.55 + 1e-9 && Math.min(...x) >= -0.5 - 1e-9, 'overshoot on reversal');
  assert.ok(peakJerk(x) < 9000, `jerk too high: ${peakJerk(x)}`);
});

test('offline lip dynamics: horizontal stroke is slower and lower-jerk, closure pinned', () => {
  const fps = 120;
  const src = [...Array(60).fill(0), ...Array(60).fill(0.6)].map((v) => ({
    openness: 0.4, spread: v, roundness: 0, lipPress: 0, labiodental: 0,
  }));
  const out = applyLipDynamics(src.map((f) => ({ ...f })), fps);
  const x = out.map((f) => f.spread);
  assert.ok(peakVel(x, fps) < 3.6, `offline peak velocity ${peakVel(x, fps)}`);
  assert.ok(peakJerk(x, fps) < 6000, `offline jerk ${peakJerk(x, fps)}`);
  assert.ok(x[74] > 0.5 && x[74] < 0.6, `stroke should be ~90% at +120ms, got ${x[74]}`);
  // Bilabial closure still seals instantly.
  const seal = Array.from({ length: 40 }, (_, i) => ({
    openness: i >= 18 && i <= 22 ? 0 : 0.65, spread: 0.4, roundness: 0,
    lipPress: i >= 18 && i <= 22 ? 0.96 : 0, labiodental: 0,
  }));
  const sealOut = applyLipDynamics(seal, fps);
  assert.equal(sealOut[20].openness, 0);
  assert.ok(sealOut[20].lipPress > 0.85);
});
