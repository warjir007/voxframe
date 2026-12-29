import assert from 'node:assert';
import { testSpeechMouth } from './mouthDrive';

// 6 seconds at 60fps: mouth must visibly open and close like syllables,
// never NaN or out of range.
let max = 0, min = 1, moves = 0, prev = 0;
for (let i = 0; i < 360; i++) {
  const m = testSpeechMouth(i / 60);
  for (const v of [m.openness, m.spread, m.roundness]) {
    assert(Number.isFinite(v) && v >= 0 && v <= 1, `range ${v}`);
  }
  max = Math.max(max, m.openness);
  min = Math.min(min, m.openness);
  if (Math.abs(m.openness - prev) > 0.05) moves++;
  prev = m.openness;
}
assert(max > 0.55, `opens enough: ${max}`);
assert(min < 0.05, `closes between syllables: ${min}`);
assert(moves > 15, `keeps moving: ${moves}`);
console.log('testSpeechMouth ok', { max: +max.toFixed(2), min: +min.toFixed(2), moves });
