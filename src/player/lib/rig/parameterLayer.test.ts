// Behavioural tests for the rig parameter layer (run: npx tsx this file).
// Covers the conflict cases that motivated decoupling: expression persisting
// during speech, blink not resetting expression, explicit intents not being
// stomped by schedule/acoustic/silence, expiry restoring only its own channel.
import assert from 'node:assert';
import { RigParameterStore, REST_MOUTH } from './parameterLayer';

let passed = 0;
const check = (name: string, fn: () => void) => {
  fn();
  passed += 1;
  console.log(`ok - ${name}`);
};

check('explicit expression is not stomped by schedule/acoustic/silence during hold', () => {
  const rig = new RigParameterStore();
  assert.equal(rig.setExpressionIntent({ id: 'happy', source: 'explicit', nowMs: 0 }), true);
  assert.equal(rig.setExpressionIntent({ id: 'sad', source: 'schedule', nowMs: 500 }), false);
  assert.equal(rig.setExpressionIntent({ id: 'angry', source: 'acoustic', nowMs: 600 }), false);
  assert.equal(rig.setExpressionIntent({ id: 'neutral', source: 'acoustic', nowMs: 700 }), false);
  assert.equal(rig.expressionState.id, 'happy');
});

check('schedule resumes after explicit hold expires; expiry only touches expression', () => {
  const rig = new RigParameterStore();
  rig.setExpressionIntent({ id: 'joy', source: 'explicit', nowMs: 0 });
  const mouth = rig.composeMouth('speech', { ...REST_MOUTH, openness: 0.7 });
  assert.equal(rig.expireExpression(2999), false);
  assert.equal(rig.expireExpression(3000), true);
  assert.equal(rig.expressionState.id, 'neutral');
  assert.equal(mouth.openness, 0.7); // mouth channel untouched by expiry
  assert.equal(rig.setExpressionIntent({ id: 'sad', source: 'schedule', nowMs: 3001 }), true);
  assert.equal(rig.expressionState.id, 'sad');
});

check('manual preset holds indefinitely and beats everything until released', () => {
  const rig = new RigParameterStore();
  rig.setExpressionIntent({ id: 'surprise', source: 'manual', nowMs: 0 });
  assert.equal(rig.setExpressionIntent({ id: 'neutral', source: 'schedule', nowMs: 999999 }), false);
  assert.equal(rig.expireExpression(999999), false);
  assert.equal(rig.expressionState.id, 'surprise');
  rig.releaseExpression(1000000);
  assert.equal(rig.setExpressionIntent({ id: 'happy', source: 'acoustic', nowMs: 1000001 }), true);
});

check('expression persists during speech; speech mouth does not reset it', () => {
  const rig = new RigParameterStore();
  rig.setExpressionIntent({ id: 'happy', source: 'explicit', nowMs: 0 });
  const src = rig.selectMouthSource({ isLive: true, oralDebugActive: true });
  assert.equal(src, 'speech'); // speech wins over oral-debug while live
  const mouth = rig.composeMouth(src, { ...REST_MOUTH, openness: 0.8, spread: 0.2 });
  assert.equal(mouth.openness, 0.8);
  assert.equal(rig.expressionState.id, 'happy');
});

check('oral-debug owns mouth only when not live; idle is rest and keeps expression', () => {
  const rig = new RigParameterStore();
  rig.setExpressionIntent({ id: 'sad', source: 'manual', nowMs: 0 });
  assert.equal(rig.selectMouthSource({ isLive: false, oralDebugActive: true }), 'oral-debug');
  assert.equal(rig.selectMouthSource({ isLive: false, oralDebugActive: false }), 'idle');
  const mouth = rig.composeMouth('idle', { ...REST_MOUTH, openness: 0.9 });
  assert.deepEqual(mouth, REST_MOUTH);
  assert.equal(rig.expressionState.id, 'sad');
});

check('blink composition preserves expression eye state, no double closure', () => {
  const rig = new RigParameterStore();
  const ocular = { blinkLeft: 0.5, blinkRight: 0.5, eyeLOpen: 0.4, eyeROpen: 0.4, eyeLSmile: 0.8 };
  const out = rig.composePhotoBlink(ocular, true);
  assert.equal(out.photoBlinkLeft, 0.5);
  assert.equal(out.ocular?.blinkLeft, 0);
  assert.equal(out.ocular?.eyeLOpen, 0.8); // openness restored, smile kept
  assert.equal((out.ocular as typeof ocular)?.eyeLSmile, 0.8);
  const passthrough = rig.composePhotoBlink(ocular, false);
  assert.equal(passthrough.ocular, ocular);
});

check('pose freeze gates motion channels together, leaves expression/mouth', () => {
  const rig = new RigParameterStore();
  rig.setExpressionIntent({ id: 'happy', source: 'manual', nowMs: 0 });
  const pose = rig.composePose({
    freezeSway: true,
    gesture: { label: 'wave' },
    headTurnDebug: { yaw: 0.3 },
    externalMotionDrive: { x: 1 },
    evaluatedAnimation: { y: 2 },
    bodyMotion: { z: 3 },
    heartbeat: { bpm: 70 },
    heartbeatIntensity: 1,
  });
  assert.equal(pose.gesture, null);
  assert.equal(pose.headTurnDebug, null);
  assert.equal(pose.heartbeatIntensity, 0);
  assert.equal(rig.expressionState.id, 'happy');
});

check('legacy external writes adopt as manual (auto off) / explicit (auto on)', () => {
  const rig = new RigParameterStore();
  rig.lastMirroredExpression = 'neutral';
  assert.equal(rig.adoptExternalExpression('neutral', false, 0), false); // no change
  assert.equal(rig.adoptExternalExpression('joy', false, 0), true);
  assert.equal(rig.expressionState.source, 'manual');
  const rig2 = new RigParameterStore();
  rig2.adoptExternalExpression('joy', true, 0);
  assert.equal(rig2.expressionState.source, 'explicit');
  assert.equal(rig2.expireExpression(3000), true);
});

check('preset switch while speaking changes expression only, mouth stays speech', () => {
  const rig = new RigParameterStore();
  rig.selectMouthSource({ isLive: true, oralDebugActive: false });
  rig.setExpressionIntent({ id: 'angry', source: 'manual', nowMs: 100 });
  assert.equal(rig.currentMouthSource, 'speech');
  assert.equal(rig.expressionState.id, 'angry');
});

check('producer switch frame equivalence: composed mouth equals producer input', () => {
  const rig = new RigParameterStore();
  // Deterministic sweep incl. closure, labiodental, round, tongue extremes.
  for (let i = 0; i < 240; i++) {
    const ph = i / 240 * Math.PI * 4;
    const input = {
      openness: Math.max(0, Math.sin(ph)) * 0.9,
      spread: Math.sin(ph * 0.7) * 0.8,
      roundness: Math.max(0, Math.cos(ph)) * 0.95,
      tongueLift: 0.04 + Math.max(0, Math.sin(ph * 1.3)) * 0.9,
      tongueCurl: Math.max(0, Math.sin(ph * 0.5)) * 0.85,
      tongueBlade: Math.max(0, Math.cos(ph * 0.9)) * 0.9,
      tongueProtrusion: i % 60 === 0 ? 1 : 0,
      teethGap: Math.max(0, Math.sin(ph)) * 0.7,
      tongueBack: Math.max(0, Math.cos(ph * 1.1)) * 0.9,
      tongue: {
        tipUp: Math.abs(Math.sin(ph)), tipFront: Math.abs(Math.cos(ph * 0.6)),
        bladeUp: Math.abs(Math.sin(ph * 0.8)), bodyUp: Math.abs(Math.cos(ph * 0.4)),
        bodyFront: 0.5 + Math.sin(ph * 0.3) * 0.5, curl: Math.abs(Math.sin(ph * 0.5)),
        groove: i % 40 === 0 ? 0.9 : 0, lateral: i % 50 === 0 ? 0.9 : 0,
      },
      lipPress: i % 80 < 4 ? 0.97 : 0,
      labiodental: i % 90 < 4 ? 0.96 : 0,
    };
    if (input.lipPress > 0.9) input.openness = 0; // timeline closure frames
    const out = rig.composeMouth('speech', input, 16.667);
    assert.deepEqual(out, input, `frame ${i}`);
  }
  assert.equal(rig.lastMouthSnapshot?.sources['mouth.jaw.open'], 'speech');
});

check('press transition frames are not rescaled by the constraint guard', () => {
  const rig = new RigParameterStore();
  const out = rig.composeMouth('speech', { ...REST_MOUTH, openness: 0.12, lipPress: 0.6 }, 16.667);
  assert.equal(out.openness, 0.12);
  const bad = rig.composeMouth('speech', { ...REST_MOUTH, openness: 0.8, lipPress: 0.97 }, 16.667);
  assert.ok(bad.openness < 0.03); // inconsistent state still guarded
});

console.log(`\n${passed} parameter-layer checks passed`);
