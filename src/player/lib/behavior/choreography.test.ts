// Curious/shy choreography tests (run: npx tsx this file).
import assert from 'node:assert';
import { BehaviorEngine } from './engine';
import { ChoreographyPlayer } from './choreography';
import { ZERO_OFFSETS, type AudioFeat, type BehaviorInput, type BehaviorOffsets } from './types';

let passed = 0;
const check = (name: string, fn: () => void) => { fn(); passed += 1; console.log(`ok - ${name}`); };
const feat = (voiced: boolean): AudioFeat =>
  ({ rms: voiced ? 0.05 : 0, pitch: voiced ? 150 : null, voiced, pauseMs: 0, onset: false });
const input = (nowMs: number, agent = feat(false), user = feat(false)): BehaviorInput => ({
  nowMs, dt: 1 / 60, agent, agentAhead: null, user,
  micPressed: false, typing: false, agentJustAsked: false,
});
const sampleAt = (p: ChoreographyPlayer, t: number): BehaviorOffsets => {
  const out = { ...ZERO_OFFSETS };
  p.apply(t, out);
  return out;
};

check('curious timeline: blink, asymmetric brow, tilt+lean, mouth part, release', () => {
  const p = new ChoreographyPlayer(7);
  const h = p.play('curious', 0, { intensity: 1, side: 'left' })!;
  assert.equal(h.short, false);
  assert.ok(sampleAt(p, 70).blink > 0.5, 'blink at 0ms');
  const brow = sampleAt(p, 300);
  assert.ok(brow.browRaiseL > brow.browRaiseR * 1.8, `asym brow ${brow.browRaiseL}/${brow.browRaiseR}`);
  assert.ok(brow.eyeWiden > 0.05, 'eye widen');
  const hold = sampleAt(p, 700);
  assert.ok(Math.abs(hold.rollDeg) > 3, `tilt ${hold.rollDeg}`);
  assert.ok(hold.leanIn > 0.5, `leanIn ${hold.leanIn}`);
  assert.ok(hold.mouthPart > 0.03, `mouthPart ${hold.mouthPart}`);
  const end = sampleAt(p, 6000);
  assert.equal(end.leanIn + end.rollDeg + end.browRaiseL, 0);
  assert.equal(h.done, true);
});

check('curious variants: puzzled browInner, surprised corner+eyeSmile', () => {
  const p1 = new ChoreographyPlayer(3);
  p1.play('curious', 0, { intensity: 1, variant: 'puzzled' });
  assert.ok(sampleAt(p1, 400).browInner > 0.1);
  const p2 = new ChoreographyPlayer(3);
  p2.play('curious', 0, { intensity: 1, variant: 'surprised' });
  const o = sampleAt(p2, 700);
  assert.ok(o.cornerPull > 0.05 && o.eyeSmile > 0.05 && o.eyeWiden > 0.1);
});

check('shy timeline: double blink, gaze avert+peek, head down, blush slow decay', () => {
  const p = new ChoreographyPlayer(11);
  p.play('shy', 0, { intensity: 1, side: 'right' });
  assert.ok(sampleAt(p, 230).blink > 0.5 && sampleAt(p, 430).blink > 0.5, 'double blink');
  const avert = sampleAt(p, 900);
  assert.ok(avert.gazeX > 0.2 && avert.gazeY < -0.15, `avert ${avert.gazeX}/${avert.gazeY}`);
  assert.ok(avert.pitchDeg > 3 && avert.yawDeg > 3 && avert.shoulderLift > 0.3);
  assert.ok(avert.lipPressSoft > 0.08 && avert.cornerPull > 0.1);
  const peek = sampleAt(p, 1700);
  assert.ok(Math.abs(peek.gazeX) < Math.abs(avert.gazeX) * 0.4, 'peek back');
  const blushPeak = sampleAt(p, 2800).blush;
  assert.ok(blushPeak > 0.35, `blush ${blushPeak}`);
  const late = sampleAt(p, 5000);
  assert.ok(late.blush > 0.05 && late.blush < blushPeak, 'blush decays slowest');
  assert.ok(Math.abs(late.pitchDeg) < 0.5, 'head returned before blush');
  assert.equal(sampleAt(p, 8100).blush, 0);
});

check('repeat within 20s plays short version (gaze+corner only)', () => {
  const p = new ChoreographyPlayer(5);
  p.play('shy', 0, { intensity: 1 });
  sampleAt(p, 9000);
  const h = p.play('shy', 10000, { intensity: 1 })!;
  assert.equal(h.short, true);
  const o = sampleAt(p, 10600);
  assert.ok(o.cornerPull > 0.03);
  assert.equal(o.pitchDeg, 0);
  assert.equal(sampleAt(p, 11600).cornerPull, 0);
});

check('curious->shy transition blends 400ms, cancel exits smoothly', () => {
  const p = new ChoreographyPlayer(9);
  p.play('curious', 0, { intensity: 1, side: 'left' });
  const before = sampleAt(p, 700);
  const h = p.play('shy', 700, { intensity: 1, side: 'left' })!;
  const mid = sampleAt(p, 900);
  assert.ok(mid.leanIn < before.leanIn && mid.leanIn > -0.3, `blend lean ${mid.leanIn}`);
  h.cancel();
  const exiting = sampleAt(p, 1000);
  assert.ok(Math.abs(exiting.gazeX) >= 0);
  sampleAt(p, 1400);
  assert.equal(h.done, true);
  assert.equal(sampleAt(p, 1500).blush, 0);
});

check('shy gated for child/serious context; triggers map correctly', () => {
  const p = new ChoreographyPlayer(13);
  p.setContext({ childUser: true });
  assert.equal(p.play('shy', 0), null);
  assert.equal(p.trigger('compliment', 0), null);
  assert.ok(p.trigger('new-topic', 0));
  p.setContext({ seriousTopic: true });
  assert.equal(p.trigger('playful-joke', 5000), null);
  p.setContext({});
  assert.ok(p.trigger('self-mistake', 6000));
});

check('0.25x speed stretches timeline 4x', () => {
  const p = new ChoreographyPlayer(17);
  p.play('curious', 0, { intensity: 1, speed: 0.25 });
  assert.ok(sampleAt(p, 280).blink > 0.5, 'blink at 70ms*4');
  assert.ok(sampleAt(p, 2800).leanIn > 0.3, 'still holding at 700ms*4');
});

check('engine: speech gates lipPressSoft/cornerPull, head within limits', () => {
  const e = new BehaviorEngine();
  e.play('shy', 0, { intensity: 1 });
  let r = e.tick(input(0));
  for (let t = 16; t <= 1200; t += 16.667) r = e.tick(input(t));
  assert.ok(r.offsets.lipPressSoft > 0.03, `silent press ${r.offsets.lipPressSoft}`);
  assert.ok(r.offsets.blush > 0.02);
  assert.ok(Math.abs(r.offsets.yawDeg) <= 10 && r.offsets.pitchDeg <= 8 && Math.abs(r.offsets.rollDeg) <= 8);
  const e2 = new BehaviorEngine();
  e2.play('shy', 0, { intensity: 1 });
  let r2 = e2.tick(input(0, feat(true)));
  for (let t = 16; t <= 2000; t += 16.667) r2 = e2.tick(input(t, feat(true)));
  assert.ok(r2.state.speaking > 0.5);
  assert.ok(r2.offsets.lipPressSoft < r.offsets.lipPressSoft * 0.5,
    `speaking press gated ${r2.offsets.lipPressSoft} vs ${r.offsets.lipPressSoft}`);
});

check('engine disabled / shy disabled returns null, zero choreography', () => {
  const e = new BehaviorEngine({ shyEnabled: false });
  assert.equal(e.play('shy', 0), null);
  assert.ok(e.play('curious', 0));
  const e2 = new BehaviorEngine({ enabled: false });
  assert.equal(e2.play('curious', 0), null);
});

console.log(`choreography.test: ${passed} passed`);
