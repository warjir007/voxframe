import assert from 'node:assert/strict';
import { applyAiPhonemeAnchorPatch, extractAiPhonemeAnchorPatch } from './aiAnchors';
import { createDefaultPhonemeStore } from './storage';

const store = createDefaultPhonemeStore();
const zh = store.languages['zh-CN']!;
assert.ok(zh.phonemes.length > 10, 'zh library exists');
const target = zh.phonemes.find((p) => p.id === 'a') ?? zh.phonemes[0];

// 1. Apply anchors + scalars, clamped
const r1 = applyAiPhonemeAnchorPatch(store, {
  language: 'zh-CN',
  phonemes: [
    {
      id: target.id,
      openness: 5,
      jawDrop: 9,
      cornerLift: -2,
      edgeAnchors: { ll: { du: 2, dv: 0.1 }, ml: { du: -0.04, dv: 0.02 } },
    },
    { id: 'no_such_phoneme', openness: 0.5 },
  ],
});
assert.deepEqual(r1.applied, [target.id]);
assert.deepEqual(r1.skipped, ['no_such_phoneme']);
const patched = r1.store.languages['zh-CN']!.phonemes.find((p) => p.id === target.id)!;
assert.equal(patched.openness, 1, 'openness clamped');
assert.equal(patched.jawDrop, 1.5, 'jawDrop clamped');
assert.equal(patched.cornerLift, -0.5, 'cornerLift clamped');
assert.equal(patched.edgeAnchors?.ll?.du, 0.38, 'anchor du clamped');
assert.equal(patched.edgeAnchors?.ll?.dv, 0.1);
assert.ok(r1.appliedJson.includes(target.id), 'applied JSON shown');
// original store untouched (pure): keeps its default contour, not the patch
assert.equal(
  store.languages['zh-CN']!.phonemes.find((p) => p.id === target.id)?.edgeAnchors?.ll?.du,
  target.edgeAnchors?.ll?.du
);
assert.notEqual(target.edgeAnchors?.ll?.du, 0.38);

// 2. Reset one phoneme's anchors
const r2 = applyAiPhonemeAnchorPatch(r1.store, {
  language: 'zh-CN',
  phonemes: [{ id: target.id, edgeAnchors: null }],
});
assert.equal(
  r2.store.languages['zh-CN']!.phonemes.find((p) => p.id === target.id)?.edgeAnchors,
  undefined
);

// 3. Alias/symbol lookup + unknown language falls back to active
const r3 = applyAiPhonemeAnchorPatch(store, {
  language: 'xx-YY',
  phonemes: [{ id: target.symbol, edgeAnchors: { ul: { du: 0, dv: -0.05 } } }],
});
assert.deepEqual(r3.applied, [target.id]);

// 4. Extract patch from chat text
const patch = extractAiPhonemeAnchorPatch(
  '好的\n```json\n{"language":"zh-CN","phonemes":[{"id":"a"}]}\n```'
) as { phonemes: unknown[] } | null;
assert.equal(patch?.phonemes.length, 1);
assert.equal(extractAiPhonemeAnchorPatch('no json here'), null);

console.log('aiAnchors.test: all passed');
