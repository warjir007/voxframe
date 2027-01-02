// Autosave fingerprint + profile-embedded tuning tests
// (run: npx tsx this file).
import assert from 'node:assert';
import { profileParamsFingerprint } from './useProfileAutosaveLogic';
import {
  getCharacterOverridesSnapshot,
  replaceCharacterOverrides,
  setOverride,
} from '../../core/params/tuningStore';
import { sanitizeParamTuning, upsertAnchorConfig } from '../../core/anchors/storage';
const DEFAULT_MANUAL_LANDMARKS = {
  leftEye: { x: 430, y: 360 },
  rightEye: { x: 570, y: 360 },
  mouthLeft: { x: 452, y: 472 },
  upperLip: { x: 500, y: 465 },
  mouthRight: { x: 548, y: 472 },
  lowerLip: { x: 500, y: 484 },
  chinBottom: { x: 500, y: 548 },
};

let passed = 0;
const check = (name: string, fn: () => void) => {
  fn();
  passed += 1;
  console.log(`ok - ${name}`);
};

check('fingerprint is key-order independent', () => {
  assert.equal(
    profileParamsFingerprint({ a: 1, b: { c: 2, d: 3 } }),
    profileParamsFingerprint({ b: { d: 3, c: 2 }, a: 1 })
  );
});

check('fingerprint changes when any parameter changes', () => {
  const base = { sensitivity: 1, mouth: { round: 0.5 } };
  assert.notEqual(
    profileParamsFingerprint(base),
    profileParamsFingerprint({ ...base, sensitivity: 1.01 })
  );
  assert.notEqual(
    profileParamsFingerprint(base),
    profileParamsFingerprint({ sensitivity: 1, mouth: { round: 0.51 } })
  );
});

check('sanitizeParamTuning drops non-numbers and junk', () => {
  assert.deepEqual(
    sanitizeParamTuning({ a: 1, b: 'x', c: Number.NaN, d: null }),
    { a: 1 }
  );
  assert.equal(sanitizeParamTuning(null), undefined);
  assert.equal(sanitizeParamTuning([1, 2]), undefined);
});

check('tuning snapshot round-trips through replace (profile load)', () => {
  setOverride('character', 'render.lipReliefStrength', 1.5);
  const snapshot = getCharacterOverridesSnapshot();
  assert.equal(snapshot['render.lipReliefStrength'], 1.5);
  // Simulate loading another profile with different tuning.
  assert.equal(replaceCharacterOverrides({ 'render.lipReliefStrength': 0.9 }), true);
  assert.equal(getCharacterOverridesSnapshot()['render.lipReliefStrength'], 0.9);
  // Re-applying the same bag is a no-op (no autosave loop).
  assert.equal(replaceCharacterOverrides({ 'render.lipReliefStrength': 0.9 }), false);
  // Unknown ids are dropped, values clamped to the registry range.
  replaceCharacterOverrides({ 'nope.unknown': 3, 'render.lipReliefStrength': 999 });
  const after = getCharacterOverridesSnapshot();
  assert.equal(after['nope.unknown'], undefined);
  assert.ok(after['render.lipReliefStrength'] < 999);
  replaceCharacterOverrides({});
});

check('upsertAnchorConfig embeds paramTuning + speechPlaybackSpeed in profile', () => {
  const next = upsertAnchorConfig([], {
    name: 'Autosave Test',
    presetId: 'custom',
    speciesOrLabel: 'Human',
    mouthStyle: 'lips',
    landmarks: DEFAULT_MANUAL_LANDMARKS,
    paramTuning: { 'render.lipReliefStrength': 1.5, junk: 'x' as unknown as number },
    speechPlaybackSpeed: 0.5,
  });
  assert.equal(next[0].paramTuning?.['render.lipReliefStrength'], 1.5);
  assert.equal(next[0].paramTuning?.junk, undefined);
  assert.equal(next[0].speechPlaybackSpeed, 0.5);
});

console.log(`${passed} passed`);
