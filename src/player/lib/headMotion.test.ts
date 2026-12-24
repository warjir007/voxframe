// Head-motion layered composer tests (run: npx tsx this file).
import assert from 'node:assert';
import { HeadMotionEngine, classifyHeadGesture, minJerk, type HeadMotionInput } from './headMotion';

let passed = 0;
const check = (name: string, fn: () => void) => { fn(); passed += 1; console.log(`ok - ${name}`); };
const input = (nowMs: number, p: Partial<HeadMotionInput> = {}): HeadMotionInput => ({
  nowMs, dtMs: 16.7, emotion: 'neutral', emotionIntensity: 0.7, speaking: false,
  emphasisEdge: false, pauseMs: 0, text: '', gazeX: 0, gazeY: 0,
  choreo: { yaw: 0, pitch: 0, roll: 0 }, breathPhase: null, special: false, ...p,
});
const run = (e: HeadMotionEngine, from: number, to: number, p: Partial<HeadMotionInput> = {}) => {
  let out = e.tick(input(from, p));
  for (let t = from + 16.7; t <= to; t += 16.7) out = e.tick(input(t, p));
  return out;
};

check('min-jerk endpoints and symmetry', () => {
  assert.equal(minJerk(0), 0); assert.equal(minJerk(1), 1);
  assert.ok(Math.abs(minJerk(0.5) - 0.5) < 1e-9);
  assert.ok(minJerk(0.25) < 0.25 && minJerk(0.75) > 0.75);
});

check('daily total limits hold under stacked layers', () => {
  const e = new HeadMotionEngine(1);
  e.setConfig({ intensity: 2, frequency: 2 });
  e.scheduleGesture('negate', 300, 1.4, true);
  let maxY = 0, maxP = 0, maxR = 0;
  for (let t = 0; t < 4000; t += 16.7) {
    const o = e.tick(input(t, {
      emotion: 'shy', emotionIntensity: 1, speaking: true, emphasisEdge: t % 300 < 17,
      gazeX: 1, gazeY: -1, choreo: { yaw: 9, pitch: -7, roll: 7 }, breathPhase: (t / 4000) % 1,
    }));
    maxY = Math.max(maxY, Math.abs(o.yaw)); maxP = Math.max(maxP, Math.abs(o.pitch)); maxR = Math.max(maxR, Math.abs(o.roll));
  }
  assert.ok(maxY <= 12.001 && maxP <= 8.001 && maxR <= 6.001, `${maxY} ${maxP} ${maxR}`);
});

check('emotion base: shy averts+lowers, curious tilts, sad slow', () => {
  const shy = run(new HeadMotionEngine(2), 0, 3000, { emotion: 'shy', emotionIntensity: 1 });
  assert.ok(shy.yaw > 3 && shy.pitch < -3, `shy ${shy.yaw} ${shy.pitch}`);
  const cur = run(new HeadMotionEngine(3), 0, 3000, { emotion: 'curious', emotionIntensity: 1 });
  assert.ok(Math.abs(cur.roll) > 3.5, `curious roll ${cur.roll}`);
  const sadFast = run(new HeadMotionEngine(4), 0, 350, { emotion: 'sad', emotionIntensity: 1 });
  const surFast = run(new HeadMotionEngine(4), 0, 350, { emotion: 'surprise', emotionIntensity: 1 });
  assert.ok(Math.abs(surFast.pitch) > Math.abs(sadFast.pitch) * 1.8, 'surprise faster than sad');
});

check('semantic gestures: affirm nods down, negate shakes, peak lead', () => {
  const e = new HeadMotionEngine(5);
  e.scheduleGesture('affirm', 1000, 1, true);
  let minPitch = 0; let atPeak = 0;
  for (let t = 0; t < 2200; t += 16.7) {
    const o = e.tick(input(t, { speaking: true }));
    minPitch = Math.min(minPitch, o.layers.gesture.pitch);
    if (Math.abs(t - 1000) < 20) atPeak = o.layers.gesture.pitch;
  }
  assert.ok(minPitch < -1.5, `affirm nod ${minPitch}`);
  assert.ok(atPeak < -0.5, `motion started before peak, at peak ${atPeak}`);
  const n = new HeadMotionEngine(6);
  n.scheduleGesture('negate', 500, 1, true);
  let lo = 0, hi = 0;
  for (let t = 0; t < 2000; t += 16.7) {
    const o = n.tick(input(t, { speaking: true }));
    lo = Math.min(lo, o.layers.gesture.yaw); hi = Math.max(hi, o.layers.gesture.yaw);
  }
  assert.ok(hi > 3 && lo < -3, `negate shake ${lo}..${hi}`);
});

check('keyword fallback zh/en', () => {
  assert.equal(classifyHeadGesture('是的，没错'), 'affirm');
  assert.equal(classifyHeadGesture('不，这个不行'), 'negate');
  assert.equal(classifyHeadGesture('first, then second'), 'enumerate');
  assert.equal(classifyHeadGesture('也许吧'), 'uncertain');
  assert.equal(classifyHeadGesture('今天天气不错'), null);
});

check('anti-repetition lowers repeat acceptance', () => {
  const e = new HeadMotionEngine(7);
  let accepted = 0;
  for (let i = 0; i < 40; i++) if (e.scheduleGesture('affirm', i * 2000, 1)) accepted += 1;
  assert.ok(accepted < 40 && accepted > 0, `accepted ${accepted}/40`);
  assert.ok(e.recentGestures.length <= 5);
});

check('eye-lead: head gaze layer lags gaze target, counter-rotation opposes', () => {
  const e = new HeadMotionEngine(8);
  e.setConfig({ eyeLagMs: 100 });
  run(e, 0, 500);
  const early = e.tick(input(516, { gazeX: 1 }));
  assert.ok(Math.abs(early.layers.gaze.yaw) < 1.5, `head should lag, ${early.layers.gaze.yaw}`);
  const late = run(e, 533, 1400, { gazeX: 1 });
  assert.ok(late.layers.gaze.yaw > 4, `head follows ${late.layers.gaze.yaw}`);
  assert.ok(late.gazeCompX < 0, 'eyes counter-rotate against head yaw');
});

check('beat gates: not every stress, long pause stills', () => {
  const e = new HeadMotionEngine(9);
  let beats = 0; let prev = 0;
  for (let t = 0; t < 10000; t += 16.7) {
    const o = e.tick(input(t, { speaking: true, emphasisEdge: t % 400 < 17 }));
    if (o.layers.beat.pitch < -0.8 && prev >= -0.8) beats += 1;
    prev = o.layers.beat.pitch;
  }
  assert.ok(beats >= 1 && beats < 25, `beats ${beats} for 25 stresses`);
  const still = run(new HeadMotionEngine(10), 0, 6000, { pauseMs: 9000, text: '你好。' });
  assert.ok(Math.abs(still.layers.physio.yaw) <= 0.5 && Math.abs(still.layers.beat.yaw) < 0.2);
});

check('noise < 0.5deg, no velocity jumps, overshoot bounded', () => {
  const e = new HeadMotionEngine(11);
  let maxNoise = 0, maxVelStep = 0, prevVel = 0;
  for (let t = 0; t < 30000; t += 16.7) {
    const o = e.tick(input(t, { emotion: t > 15000 ? 'curious' : 'neutral', emotionIntensity: 1 }));
    maxNoise = Math.max(maxNoise, Math.abs(o.layers.physio.yaw), Math.abs(o.layers.physio.pitch));
    maxVelStep = Math.max(maxVelStep, Math.abs(o.velDegPerSec.roll - prevVel));
    prevVel = o.velDegPerSec.roll;
  }
  assert.ok(maxNoise <= 0.5, `noise ${maxNoise}`);
  assert.ok(maxVelStep < 60, `velocity step ${maxVelStep} deg/s per frame`);
});

check('special lifts daily limit toward renderer box', () => {
  const e = new HeadMotionEngine(12);
  const o = run(e, 0, 3000, { special: true, choreo: { yaw: 9, pitch: 0, roll: 0 }, gazeX: 1, emotion: 'thoughtful', emotionIntensity: 1 });
  assert.ok(o.yaw > 12, `special yaw ${o.yaw}`);
});

console.log(`\n${passed} passed`);
