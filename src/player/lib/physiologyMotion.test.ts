// Physiology tests (run: npx tsx this file).
// Covers breath-heartbeat plan §五: phase continuity across heart-rate
// changes, 30-min rhythm stability, seeded reproducibility, resting
// chest displacement bound, breath rhythm shape.
import assert from 'node:assert';
import {
  breathLevelAt, computeHeartbeatState, createPhysiologyState,
} from './physiologyMotion';

let passed = 0;
const check = (name: string, fn: () => void) => {
  fn(); passed += 1; console.log(`ok - ${name}`);
};

const run = (
  state: ReturnType<typeof createPhysiologyState>,
  fromSec: number, toSec: number,
  bpm: number | ((t: number) => number),
  vocal = 0,
  opts = {},
) => {
  const dt = 1 / 60;
  let out = computeHeartbeatState(fromSec, typeof bpm === 'function' ? bpm(fromSec) : bpm, vocal, 0, state, opts);
  let maxPhaseStep = 0;
  let beats = 0;
  let prev = out.phase01;
  for (let t = fromSec + dt; t <= toSec; t += dt) {
    out = computeHeartbeatState(t, typeof bpm === 'function' ? bpm(t) : bpm, vocal, 0, state, opts);
    let step = out.phase01 - prev;
    if (step < -0.5) { step += 1; beats += 1; }
    maxPhaseStep = Math.max(maxPhaseStep, Math.abs(step));
    prev = out.phase01;
  }
  return { out, maxPhaseStep, beats };
};

check('phase continuous when heart rate jumps 70 -> 100 (no skipped beat)', () => {
  const state = createPhysiologyState(42);
  // Run long first: the old time/period formula jumped more the longer
  // the session ran. Integration must not.
  run(state, 0, 600, 70);
  const { maxPhaseStep } = run(state, 600, 620, (t) => (t < 605 ? 70 : 100));
  // One frame at 100bpm advances phase by ~0.028; a jump would be >> that.
  assert.ok(maxPhaseStep < 0.05, `max phase step ${maxPhaseStep}`);
});

check('hrSmooth rises in ~3s and falls in ~10s', () => {
  const state = createPhysiologyState(7);
  run(state, 0, 5, 70, 0, { arousal: 0 });
  const up = run(state, 5, 8, 70, 0, { arousal: 1 }); // target 86
  assert.ok((up.out.hrSmooth ?? 0) > 82, `rise hr ${up.out.hrSmooth}`);
  const down3 = run(state, 8, 11, 70, 0, { arousal: 0 });
  const down10 = run(state, 11, 18, 70, 0, { arousal: 0 });
  assert.ok((down3.out.hrSmooth ?? 99) > 74, `fall slow at 3s ${down3.out.hrSmooth}`);
  assert.ok(Math.abs((down10.out.hrSmooth ?? 99) - 70) < 1.5, `fall done ~10s ${down10.out.hrSmooth}`);
});

check('30 minutes: rhythm stable, beat count matches rate', () => {
  const state = createPhysiologyState(99);
  const { beats, maxPhaseStep } = run(state, 0, 1800, 72);
  assert.ok(Math.abs(beats - 72 * 30) < 72, `beats ${beats} vs ${72 * 30}`);
  assert.ok(maxPhaseStep < 0.05, `max step ${maxPhaseStep}`);
});

check('same seed exports frame-identical (offline fixed-step)', () => {
  const a: number[] = [];
  const b: number[] = [];
  for (let i = 0; i <= 600; i++) {
    a.push(computeHeartbeatState(i / 60, 72, 0, 0, undefined, { seed: 555 }).phase01);
  }
  for (let i = 0; i <= 600; i++) {
    b.push(computeHeartbeatState(i / 60, 72, 0, 0, undefined, { seed: 555 }).phase01);
  }
  assert.deepEqual(a, b);
});

check('resting chest displacement <= 0.5px, excited ~1px, cartoon exaggerated', () => {
  const rest = createPhysiologyState(3);
  let maxRest = 0;
  for (let t = 0; t < 10; t += 1 / 60) {
    maxRest = Math.max(maxRest, computeHeartbeatState(t, 72, 0, 0, rest).chestDispPx ?? 0);
  }
  assert.ok(maxRest <= 0.5, `rest chest ${maxRest}`);
  const excited = createPhysiologyState(3);
  let maxExcited = 0;
  for (let t = 0; t < 15; t += 1 / 60) {
    maxExcited = Math.max(maxExcited, computeHeartbeatState(t, 72, 0.8, 0, excited, { arousal: 1 }).chestDispPx ?? 0);
  }
  assert.ok(maxExcited > 0.7 && maxExcited <= 1.05, `excited chest ${maxExcited}`);
  const cartoon = createPhysiologyState(3);
  let maxCartoon = 0;
  for (let t = 0; t < 10; t += 1 / 60) {
    maxCartoon = Math.max(maxCartoon, computeHeartbeatState(t, 72, 0, 0, cartoon, { cartoonHeart: true }).chestDispPx ?? 0);
  }
  assert.ok(maxCartoon > 2, `cartoon chest ${maxCartoon}`);
});

check('breath waveform: inhale 40%, exhale 55%, end pause', () => {
  assert.equal(breathLevelAt(0), 0);
  assert.ok(breathLevelAt(0.2) > 0.4 && breathLevelAt(0.2) < 0.6);
  assert.equal(breathLevelAt(0.4), 1);
  assert.ok(breathLevelAt(0.7) > 0.3 && breathLevelAt(0.7) < 0.7);
  assert.equal(breathLevelAt(0.97), 0);
});

check('rest breathing 12-16/min with cycle jitter; pre-speech inhale fast', () => {
  const state = createPhysiologyState(11);
  let peaks = 0;
  let prev = 0;
  for (let t = 0; t < 120; t += 1 / 60) {
    const out = computeHeartbeatState(t, 72, 0, 0, state);
    const level = out.breathLevel ?? 0;
    if (prev < 0.9 && level >= 0.9) peaks += 1;
    prev = level;
  }
  assert.ok(peaks >= 22 && peaks <= 34, `breaths in 2min ${peaks}`);
  // Pre-speech inhale reaches near-full within 0.6 s.
  const s2 = createPhysiologyState(11);
  let level = 0;
  for (let t = 0; t < 0.6; t += 1 / 60) {
    level = computeHeartbeatState(t, 72, 0, 0, s2, { speechAhead: true }).breathLevel ?? 0;
  }
  assert.ok(level > 0.85, `pre-speech inhale level ${level}`);
});

check('RSA + RR variability keep instantaneous bpm near smooth rate', () => {
  const state = createPhysiologyState(21);
  let min = Infinity;
  let max = -Infinity;
  for (let t = 0; t < 60; t += 1 / 60) {
    const out = computeHeartbeatState(t, 72, 0, 0, state);
    min = Math.min(min, out.bpm);
    max = Math.max(max, out.bpm);
  }
  assert.ok(min >= 68 && max <= 76, `bpm range ${min}-${max}`);
});

console.log(`physiology: ${passed} passed`);
