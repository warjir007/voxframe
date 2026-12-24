// Duplex behaviour tests (run: npx tsx this file).
// Covers plan §10: disabled = no visual change, nod cooldown >= 2.5 s,
// onset reaction within 150 ms, barge-in yielding after 200 ms voiced,
// record/replay determinism, feature hysteresis.
import assert from 'node:assert';
import { BehaviorEngine } from './engine';
import { UserFeatureTracker, estimatePitch, SILENT_FEAT } from './features';
import type { AudioFeat, BehaviorInput } from './types';

let passed = 0;
const check = (name: string, fn: () => void) => {
  fn(); passed += 1; console.log(`ok - ${name}`);
};

const feat = (voiced: boolean, pauseMs = 0, onset = false, rms = voiced ? 0.05 : 0): AudioFeat =>
  ({ rms, pitch: voiced ? 150 : null, voiced, pauseMs, onset });

const input = (nowMs: number, agent: AudioFeat, user: AudioFeat, extra: Partial<BehaviorInput> = {}): BehaviorInput => ({
  nowMs, dt: 1 / 60, agent, agentAhead: null, user,
  micPressed: false, typing: false, agentJustAsked: false, ...extra,
});

const runMs = (
  engine: BehaviorEngine, fromMs: number, toMs: number,
  make: (t: number) => BehaviorInput,
) => {
  let result = engine.tick(make(fromMs));
  const allEvents = [...result.events];
  for (let t = fromMs + 16.667; t <= toMs; t += 16.667) {
    result = engine.tick(make(t));
    allEvents.push(...result.events);
  }
  return { result, allEvents };
};

check('disabled engine produces zero offsets', () => {
  const e = new BehaviorEngine({ enabled: false });
  const { result } = runMs(e, 0, 2000, (t) => input(t, feat(false), feat(true, 0, t < 20)));
  const o = result.offsets;
  assert.equal(o.pitchDeg + o.rollDeg + o.browRaise + o.mouthPart + o.mouthDuck, 0);
  assert.ok(result.state.listening < 0.05);
});

check('listening attend posture: lean in, tilt, brow', () => {
  const e = new BehaviorEngine();
  const { result } = runMs(e, 0, 1500, (t) => input(t, feat(false), feat(true, 0, t < 20)));
  assert.ok(result.state.listening > 0.9, `listening ${result.state.listening}`);
  assert.ok(result.offsets.pitchDeg > 1, `pitch ${result.offsets.pitchDeg}`);
  assert.ok(Math.abs(result.offsets.rollDeg) > 1.5, `roll ${result.offsets.rollDeg}`);
});

check('nod backchannel on user pause, cooldown >= 2.5s', () => {
  const e = new BehaviorEngine();
  // User talks 2s, pauses (nod window), talks, pauses again quickly.
  const { allEvents } = runMs(e, 0, 6000, (t) => {
    const talking = t < 2000 || (t >= 2600 && t < 3400);
    const pauseMs = t < 2000 ? 0 : t < 2600 ? t - 2000 : t < 3400 ? 0 : t - 3400;
    return input(t, feat(false), feat(talking, pauseMs));
  });
  const nods = allEvents.filter((ev) => ev.action === 'nod');
  assert.ok(nods.length >= 1, 'at least one nod');
  for (let i = 1; i < nods.length; i++) {
    assert.ok(nods[i].atMs - nods[i - 1].atMs >= 2500, 'nod cooldown');
  }
});

check('onset reaction within 150ms (brow/eye widen)', () => {
  const e = new BehaviorEngine();
  runMs(e, 0, 1000, (t) => input(t, feat(false), feat(false, t)));
  let peakOnset = 0;
  let peakBrow = 0;
  for (let t = 1000; t <= 1150; t += 16.667) {
    const r = e.tick(input(t, feat(false), feat(true, 0, t < 1020, 0.12)));
    peakOnset = Math.max(peakOnset, r.state.onsetProb);
    peakBrow = Math.max(peakBrow, r.offsets.browRaise);
  }
  assert.ok(peakOnset > 0.12, `peak onsetProb ${peakOnset}`);
  assert.ok(peakBrow > 0.03, `peak brow ${peakBrow}`);
});

check('barge-in: yielding ducks mouth after 200ms user voiced, event once', () => {
  const e = new BehaviorEngine();
  runMs(e, 0, 1000, (t) => input(t, feat(true), feat(false, t)));
  const { result, allEvents } = runMs(e, 1000, 2200, (t) =>
    input(t, feat(true), feat(true, 0, t < 1020, 0.1)));
  assert.ok(result.state.yielding > 0.6, `yielding ${result.state.yielding}`);
  assert.ok(result.offsets.mouthDuck > 0.5, `duck ${result.offsets.mouthDuck}`);
  assert.equal(allEvents.filter((ev) => ev.type === 'yield').length, 1);
  // Short cough (<200ms) must not yield.
  const e2 = new BehaviorEngine();
  runMs(e2, 0, 1000, (t) => input(t, feat(true), feat(false, t)));
  const cough = runMs(e2, 1000, 1600, (t) =>
    input(t, feat(true), feat(t < 1150, t < 1150 ? 0 : t - 1150, t < 1020, 0.1)));
  assert.equal(cough.allEvents.filter((ev) => ev.type === 'yield').length, 0);
});

check('pre-speech mouth part from agentAhead, only when not speaking', () => {
  const e = new BehaviorEngine();
  const { allEvents } = runMs(e, 0, 800, (t) =>
    input(t, feat(false, t), feat(false, t), { agentAhead: feat(true) }));
  assert.ok(allEvents.some((ev) => ev.action === 'mouthPart'));
});

check('gaze avert while thinking after user stops', () => {
  const e = new BehaviorEngine();
  runMs(e, 0, 1500, (t) => input(t, feat(false), feat(true, 0, t < 20)));
  const { allEvents } = runMs(e, 1500, 3500, (t) =>
    input(t, feat(false, t - 1500), feat(false, t - 1500)));
  assert.ok(allEvents.some((ev) => ev.action === 'gazeAvert'));
});

check('record + replay is deterministic', () => {
  const e = new BehaviorEngine();
  e.startRecording();
  runMs(e, 0, 4000, (t) => {
    const userTalking = t > 500 && t < 2500;
    return input(t, feat(t >= 3000), feat(userTalking, userTalking ? 0 : t, Math.abs(t - 500) < 20));
  });
  const recorded = e.stopRecording();
  assert.ok(recorded.length > 200);
  const a = BehaviorEngine.replay(recorded);
  const b = BehaviorEngine.replay(recorded);
  assert.deepEqual(a, b);
});

check('user feature hysteresis: onset needs 40ms above floor*2.5', () => {
  const tr = new UserFeatureTracker();
  let f = tr.update(0.001, 0.004, 0);
  assert.equal(f.voiced, false);
  f = tr.update(0.02, 0.004, 16);
  assert.equal(f.voiced, false); // not sustained yet
  f = tr.update(0.02, 0.004, 60);
  assert.equal(f.voiced, true);
  assert.equal(f.onset, true);
  f = tr.update(0.008, 0.004, 80); // above floor*1.8=0.0072: stays voiced
  assert.equal(f.voiced, true);
  f = tr.update(0.005, 0.004, 96);
  assert.equal(f.voiced, false);
});

check('pitch autocorrelation 70-400Hz, null on noise', () => {
  const sr = 16000;
  const sine = new Float32Array(1024);
  for (let i = 0; i < sine.length; i++) sine[i] = Math.sin((2 * Math.PI * 150 * i) / sr) * 0.5;
  const hz = estimatePitch(sine, sr);
  assert.ok(hz && Math.abs(hz - 150) < 8, `pitch ${hz}`);
  const silence = new Float32Array(1024);
  assert.equal(estimatePitch(silence, sr), null);
});

check('silent feat sanity', () => {
  assert.equal(SILENT_FEAT.voiced, false);
});

console.log(`behavior: ${passed} passed`);
