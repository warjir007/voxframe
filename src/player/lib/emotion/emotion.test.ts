// Behavioural tests for the emotion system (run: npx tsx this file).
// Covers plan §7: decay/hysteresis, priority, missing-source fallback,
// appraisal-not-mirroring, reversal through neutral, mood accumulation,
// planner timing (brows/eyes before mouth corners), closure guard.
import assert from 'node:assert';
import { EmotionEngine } from './state';
import { EmotionPlanner } from './planner';
import {
  appraiseLabel, appraiseMarker, appraiseProsody, appraiseUserState,
  extractEmotionMarkerFromText, fuseEvents, parseEmotionMarker,
} from './appraisal';
import { RigParameterStore } from '../rig/parameterLayer';

let passed = 0;
const check = (name: string, fn: () => void) => {
  fn(); passed += 1; console.log(`ok - ${name}`);
};

const run = (engine: EmotionEngine, fromMs: number, toMs: number, stepMs = 50) => {
  let out = engine.update(fromMs, stepMs);
  for (let t = fromMs + stepMs; t <= toMs; t += stepMs) out = engine.update(t, stepMs);
  return out;
};

check('marker parsing validates and rejects junk', () => {
  const m = parseEmotionMarker({ emotion: 'concern', intensity: 0.4, v: -0.2, a: 0.3, d: 0.1, span: [0, 18], reason: '用户提到加班', confidence: 0.8 });
  assert.ok(m); assert.equal(m.emotion, 'thoughtful'); assert.equal(m.confidence, 0.8);
  assert.equal(parseEmotionMarker({ emotion: 'nope' }), null);
  assert.equal(parseEmotionMarker(null), null);
  const embedded = extractEmotionMarkerFromText('好的 {"emotion":"happy","intensity":0.7} 没问题');
  assert.equal(embedded?.emotion, 'happy');
});

check('attack is fast, decay is slow (surprise vs sad dynamics)', () => {
  const fast = new EmotionEngine();
  fast.submit(appraiseLabel('surprise', 0.9, 'llm', 0));
  const fastOut = run(fast, 0, 400);
  assert.ok(fastOut.vad.a > 0.45, `surprise arousal ${fastOut.vad.a}`);
  const slow = new EmotionEngine();
  slow.submit(appraiseLabel('sad', 0.9, 'llm', 0));
  const slowOut = run(slow, 0, 400);
  assert.ok(Math.abs(slowOut.vad.v) < Math.abs(fastOut.vad.a), 'sad attacks slower');
  // After the event expires, state decays back toward baseline over seconds.
  const decayed = run(fast, 450, 12000);
  assert.ok(Math.abs(decayed.vad.a) < 0.25, `decayed arousal ${decayed.vad.a}`);
  assert.equal(decayed.label, 'neutral');
});

check('manual locks out llm/prosody until released', () => {
  const e = new EmotionEngine();
  e.submit(appraiseLabel('happy', 0.8, 'manual', 0));
  e.submit(appraiseLabel('angry', 1, 'llm', 100));
  e.submit(appraiseProsody({ energy01: 1, nowMs: 100 }));
  const out = run(e, 100, 2000);
  assert.equal(out.label, 'happy');
  assert.ok(out.vad.v > 0.3);
  e.releaseManual(2100);
  e.submit(appraiseLabel('sad', 0.9, 'llm', 2100));
  const out2 = run(e, 2100, 5000);
  assert.ok(out2.vad.v < 0, `after release v=${out2.vad.v}`);
});

check('confidence-weighted fusion falls back to mood', () => {
  const mood = { v: 0.4, a: 0.1, d: 0 };
  const weak = appraiseMarker({ emotion: 'angry', intensity: 1, confidence: 0.1 }, 'llm', 0);
  const fused = fuseEvents([weak], mood)!;
  assert.ok(fused.target.v > -0.2, `weak marker should not stomp mood: ${fused.target.v}`);
  const strong = appraiseMarker({ emotion: 'angry', intensity: 1, confidence: 0.95 }, 'llm', 0);
  const fused2 = fuseEvents([strong], mood)!;
  assert.ok(fused2.target.v < -0.4);
  assert.equal(fuseEvents([], mood), null);
});

check('appraisal responds instead of mirroring the user', () => {
  const angry = appraiseUserState('angry', 0.9, 0);
  assert.notEqual(angry.label, 'angry');
  assert.ok(angry.target.v > -0.3, 'concern, not counter-anger');
  const sad = appraiseUserState('sad', 0.9, 0);
  assert.equal(sad.label, 'trust');
});

check('prosody moves arousal only, weak confidence', () => {
  const loud = appraiseProsody({ energy01: 0.95, pitchNorm: 0.6, rateRatio: 1.3, nowMs: 0 });
  assert.ok(loud.target.a > 0.5);
  assert.equal(loud.target.v, 0);
  assert.ok(loud.confidence <= 0.4);
  const quiet = appraiseProsody({ energy01: 0.05, nowMs: 0 });
  assert.ok(quiet.target.a < -0.3);
});

check('valence reversal passes through neutral', () => {
  const e = new EmotionEngine();
  e.submit(appraiseLabel('joy', 1, 'llm', 0));
  run(e, 0, 1500);
  e.submit(appraiseLabel('angry', 1, 'llm', 1500));
  let minAbsV = Number.POSITIVE_INFINITY;
  let crossed = false;
  for (let t = 1550; t <= 6000; t += 50) {
    const out = e.update(t, 50);
    if (out.vad.v < 0) crossed = true;
    if (!crossed) minAbsV = Math.min(minAbsV, Math.abs(out.vad.v));
    else minAbsV = Math.min(minAbsV, Math.abs(out.vad.v));
  }
  assert.ok(crossed, 'eventually flips');
  assert.ok(minAbsV < 0.2, `passes near neutral (min |v| ${minAbsV})`);
});

check('label hysteresis prevents flicker at boundaries', () => {
  const e = new EmotionEngine();
  e.submit(appraiseLabel('happy', 0.55, 'llm', 0));
  const labels = new Set<string>();
  for (let t = 0; t <= 3000; t += 50) {
    // Alternate weak competing tints around the boundary.
    if (t % 500 === 0) {
      e.submit(appraiseLabel(t % 1000 === 0 ? 'amused' : 'happy', 0.5, 'text', t));
    }
    labels.add(e.update(t, 50).label);
  }
  assert.ok(labels.size <= 3, `labels seen: ${[...labels].join(',')}`);
});

check('mood accumulates slowly and tints later reactions', () => {
  const e = new EmotionEngine();
  for (let i = 0; i < 6; i += 1) {
    e.submit(appraiseLabel('joy', 0.9, 'llm', i * 10000));
    run(e, i * 10000, i * 10000 + 9000, 250);
  }
  const out = e.update(60000, 250);
  assert.ok(out.mood.v > 0.05, `mood v ${out.mood.v}`);
  assert.ok(out.mood.v < 0.45, 'mood gain is bounded');
});

check('planner: eyes lead, mouth corners lag, closure zeroes corner', () => {
  const e = new EmotionEngine();
  const planner = new EmotionPlanner();
  e.submit(appraiseLabel('joy', 0.95, 'llm', 0));
  let eyeAt100 = 0; let mouthAt100 = 0; let cornerLater = 0;
  for (let t = 0; t <= 1500; t += 25) {
    const out = e.update(t, 25);
    const ch = planner.plan(out, t, 25, false, 0);
    if (t === 100) { eyeAt100 = ch.eyeIntensity; mouthAt100 = ch.mouthIntensity; }
    if (t === 1200) cornerLater = ch.mouthCorner;
  }
  assert.ok(eyeAt100 >= mouthAt100, `eye ${eyeAt100} vs mouth ${mouthAt100} at 100ms`);
  assert.ok(cornerLater > 0.05, `corner lift ${cornerLater}`);
  // Bilabial press: corner channel must vanish (closure preserved).
  const out = e.update(1600, 25);
  let ch = planner.plan(out, 1600, 25, true, 0.95);
  for (let t = 1625; t <= 2400; t += 25) ch = planner.plan(e.update(t, 25), t, 25, true, 0.95);
  assert.ok(Math.abs(ch.mouthCorner) < 0.01, `corner under press ${ch.mouthCorner}`);
  // Breath/blink follow arousal.
  assert.ok(ch.blinkRateMul > 1 && ch.breathRateMul > 1);
});

check('parameterLayer: emotion channels flow through registry snapshot', () => {
  const rig = new RigParameterStore();
  rig.setExpressionIntent({ id: 'joy', source: 'explicit', nowMs: 0, intensity: 0.9 });
  let channels = rig.updateEmotion(0, 16).channels;
  for (let t = 50; t <= 1500; t += 50) channels = rig.updateEmotion(t, 50).channels;
  const snap = rig.lastEmotionSnapshot!;
  assert.ok(snap.values['emotion.v'] > 0.25, `snapshot v ${snap.values['emotion.v']}`);
  assert.equal(snap.sources['emotion.v'], 'emotion');
  assert.ok(snap.values['expression.intensity'] > 0.4);
  assert.ok(channels.mouthCorner > 0);
  // Manual intent locks the engine through the same slot.
  rig.setExpressionIntent({ id: 'sad', source: 'manual', nowMs: 2000, intensity: 0.8 });
  rig.submitEmotionMarker({ emotion: 'joy', intensity: 1, confidence: 1 }, 2100);
  const out = rig.updateEmotion(3000, 50).output;
  assert.equal(out.label, 'sad');
  assert.equal(out.manualLock, true);
});

console.log(`\n${passed} emotion tests passed`);
