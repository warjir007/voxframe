import test from 'node:test';
import assert from 'node:assert/strict';
import { incisorGapPx, mandibleOpenFrac, tongueClearance } from './mouthMotion';

test('allows clenched biting contact (gap=0) even when soft lips are parted (jawDrop>0)', () => {
  const width = 100;
  const overlap = 2.8;
  const biteClosedLips = incisorGapPx(width, 0, 0, overlap);
  const bitePartedLips = incisorGapPx(width, 20, 0, overlap);
  const biteWideLips = incisorGapPx(width, 36, 0, overlap);

  assert.equal(biteClosedLips, -overlap);
  assert.equal(bitePartedLips, -overlap);
  assert.equal(biteWideLips, -overlap);
  assert.equal(mandibleOpenFrac(bitePartedLips, width), 0);
  assert.equal(tongueClearance(bitePartedLips, width), 0);
});

test('keeps sibilants (s/z/c) near occlusal contact while increasing monotonically with teethGap', () => {
  const width = 100;
  const overlap = 2.8;
  const jawDrop = 20;

  let prev = incisorGapPx(width, jawDrop, 0, overlap);
  for (let g = 0.05; g <= 1.0 + 1e-9; g += 0.05) {
    const cur = incisorGapPx(width, jawDrop, g, overlap);
    assert.ok(cur >= prev - 1e-6, `non-monotonic at g=${g.toFixed(2)}: ${cur} < ${prev}`);
    prev = cur;
  }

  // Sibilant s/z/c (gap = 0.05) stays tight near Class I contact
  const sibilant = incisorGapPx(width, 8, 0.05, overlap);
  assert.ok(sibilant <= 0.5, `expected sibilant near contact <= 0.5px, got ${sibilant}`);

  // Wide vowel /a/ (gap = 0.85) opens cleanly
  const openA = incisorGapPx(width, 36, 0.85, overlap);
  assert.ok(openA > 15, `expected wide vowel > 15px, got ${openA}`);
  assert.ok(mandibleOpenFrac(openA, width) > 0.75);
  assert.equal(tongueClearance(openA, width), 1);
});

test('falls back smoothly to jawDrop when teethGap is unset (-1) for legacy callers', () => {
  const width = 100;
  const overlap = 2.8;
  assert.equal(incisorGapPx(width, 0, -1, overlap), -overlap);
  const mid = incisorGapPx(width, 20, -1, overlap);
  assert.ok(mid > 10, `expected legacy jaw-tracked gap > 10px, got ${mid}`);
});

test('never crashes past Class I overbite overlap for custom zero-overbite vs normal arches', () => {
  const width = 100;
  assert.equal(incisorGapPx(width, 15, 0, 0), 0);
  assert.equal(incisorGapPx(width, 15, 0, 3.2), -3.2);
  assert.equal(mandibleOpenFrac(0, width), 0);
  assert.equal(mandibleOpenFrac(-4, width), 0);
  assert.equal(mandibleOpenFrac(40, width), 1);
  assert.equal(mandibleOpenFrac(10, 0), 0);
});
