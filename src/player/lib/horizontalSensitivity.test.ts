import assert from 'node:assert/strict';
import { applyHorizontalRoundness, applyHorizontalSpread } from './audioFeatures';

const near = (actual: number, expected: number, label: string) =>
  assert.ok(Math.abs(actual - expected) < 0.01, `${label}: ${actual} != ${expected}`);

// 1.0 is the natural档, not a linear multiplier: i/ea spread vowels used to
// pass through untouched at slider 1.0 and stretch mouth width ~20-24%.
near(applyHorizontalSpread(0.75, 1), 0.51, 'i spread @1');
near(applyHorizontalSpread(0.9, 1), 0.61, 'ea spread @1');
near(applyHorizontalSpread(0.45, 1), 0.31, 's spread @1');
// Negative spread / roundness soften less so o/u/zh/ch/sh stay round.
near(applyHorizontalSpread(-0.7, 1), -0.57, 'w spread @1');
near(applyHorizontalRoundness(0.92, 1), 0.81, 'o roundness @1');
near(applyHorizontalRoundness(0.56, 1), 0.49, 'sh roundness @1');

// Full slider range kept, diminishing returns (old linear hit the 1.25 clamp
// already at slider 1.5 for i).
assert.equal(applyHorizontalSpread(0.75, 0), 0);
assert.ok(applyHorizontalSpread(0.75, 0.5) < applyHorizontalSpread(0.75, 1));
assert.ok(applyHorizontalSpread(0.75, 1) < applyHorizontalSpread(0.75, 1.5));
assert.ok(applyHorizontalSpread(0.75, 1.5) < applyHorizontalSpread(0.75, 2.5));
near(applyHorizontalSpread(0.75, 1.5), 0.68, 'i spread @1.5');

// Extremes bounded by soft caps, still monotone (no hard-clamp plateau).
assert.ok(applyHorizontalSpread(0.9, 2.5) <= 0.9);
near(applyHorizontalSpread(0.9, 2.5), 0.88, 'ea spread @2.5');
assert.ok(applyHorizontalSpread(-1, 2.5) >= -0.9);
assert.ok(applyHorizontalRoundness(0.98, 2.5) <= 1.05);
near(applyHorizontalRoundness(0.98, 2.5), 1.05, 'oo roundness @2.5');
assert.ok(applyHorizontalSpread(0.9, 2) < applyHorizontalSpread(0.9, 2.5));

// Invalid input is safe.
assert.equal(applyHorizontalSpread(Number.NaN, 1), 0);
near(applyHorizontalSpread(0.75, Number.NaN), 0.51, 'NaN sensitivity defaults natural');
assert.equal(applyHorizontalRoundness(-0.5, 1), 0);
assert.equal(applyHorizontalRoundness(0.92, 0), 0);

console.log('horizontal sensitivity checks passed');
