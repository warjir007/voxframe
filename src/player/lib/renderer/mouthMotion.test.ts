import test from 'node:test';
import assert from 'node:assert/strict';
import {
  incisorGapPx,
  lipVolumeScale,
  mandibleOpenFrac,
  projectTmjArc2D,
  tongueClearance,
  tongueVisibilityFromGap,
} from './mouthMotion';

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

test('falls back smoothly to jawDrop when teethGap is unset (-1) and blends smoothly via trackWeight', () => {
  const width = 100;
  const overlap = 2.8;
  assert.equal(incisorGapPx(width, 0, -1, overlap), -overlap);
  const legacyMid = incisorGapPx(width, 20, -1, overlap);
  assert.ok(legacyMid > 10, `expected legacy jaw-tracked gap > 10px, got ${legacyMid}`);
  const crossHalf = incisorGapPx(width, 20, 0, overlap, 0.5);
  assert.ok(crossHalf > -overlap && crossHalf < legacyMid, 'expected smooth crossfade between tracked bite and legacy jaw');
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

test('projectTmjArc2D yields monotonic arc recession, foreshortening, and width convergence', () => {
  const rest = projectTmjArc2D(0);
  assert.equal(rest.thetaRad, 0);
  assert.equal(rest.cosTheta, 1);
  assert.equal(rest.recessNorm, 0);
  assert.equal(rest.widthScale, 1);

  const mid = projectTmjArc2D(0.5);
  const wide = projectTmjArc2D(1.0);
  assert.ok(wide.thetaRad > mid.thetaRad && mid.thetaRad > 0);
  assert.ok(wide.recessNorm > mid.recessNorm && mid.recessNorm > 0);
  assert.ok(wide.cosTheta < mid.cosTheta && mid.cosTheta < 1);
  assert.ok(wide.widthScale < mid.widthScale && mid.widthScale < 1);
});

test('lipVolumeScale obeys 1/sqrt(w) soft-tissue volume conservation for spread vs pucker', () => {
  assert.equal(lipVolumeScale(1.0), 1.0);
  const spreadThin = lipVolumeScale(1.32); // "一" stretch
  const puckerThick = lipVolumeScale(0.68); // "乌" pucker
  assert.ok(spreadThin < 0.90 && spreadThin > 0.75, `expected spread thinning ~0.87, got ${spreadThin}`);
  assert.ok(puckerThick > 1.15 && puckerThick < 1.30, `expected pucker thickening ~1.21, got ${puckerThick}`);
});

test('tongueVisibilityFromGap uses Smoothstep gap threshold without flicker', () => {
  assert.equal(tongueVisibilityFromGap(-3.0, 100, 0.5, 0, true), 0);
  assert.equal(tongueVisibilityFromGap(10, 100, 0.02, 0, true), 0);
  const mid = tongueVisibilityFromGap(1.5, 100, 0.4, 0, true);
  const wide = tongueVisibilityFromGap(6.0, 100, 0.7, 0, true);
  assert.ok(mid > 0 && mid < 1, `expected smooth partial visibility, got ${mid}`);
  assert.equal(wide, 1);
  // Roundness slightly occludes tongue without collapsing visibility
  assert.ok(tongueVisibilityFromGap(6.0, 100, 0.7, 0.8, true) < 1);
});

