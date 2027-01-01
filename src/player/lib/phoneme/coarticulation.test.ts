import assert from 'node:assert/strict';
import {
  applyPhonemesToAudioTimeline,
  buildSpeechVisemeSchedule,
  pinyinToVisemes,
  sampleScheduleScalarAtSec,
} from './timeline';

const empty = () => ({
  openness: 0, spread: 0, roundness: 0, tongueLift: 0, tongueCurl: 0,
  tongueBlade: 0, tongueProtrusion: 0, lipPress: 0, labiodental: 0, weight: 1,
}) as never;

// O-pucker targets are unmistakable where phonetics require them.
assert.ok(Math.max(...pinyinToVisemes('o').map((v) => v.roundness)) >= 0.88, 'o puckers');
assert.ok(Math.max(...pinyinToVisemes('hao').map((v) => v.roundness)) >= 0.85, 'ao tail puckers');
assert.ok(Math.max(...pinyinToVisemes('hou').map((v) => v.roundness)) >= 0.88, 'ou puckers');
assert.ok(Math.max(...pinyinToVisemes('duo').map((v) => v.roundness)) >= 0.88, 'uo puckers');
assert.ok(pinyinToVisemes('wo')[0].roundness >= 0.9, 'w onset puckers');

// Continuous coarticulation: mid-utterance the mouth never returns to idle
// openness between syllables, and rounding peaks stay obvious.
for (const text of ['我爱你', '好朋友', '哥哥喝水']) {
  const s = buildSpeechVisemeSchedule(text);
  let minOpen = Infinity;
  let maxRound = 0;
  for (let t = 0.06; t < s.totalDurationSec - 0.1; t += 1 / 120) {
    const o = sampleScheduleScalarAtSec(s, t, 1, empty());
    // Bilabial closures legitimately reach 0; 好朋友 has 朋 p-closure.
    if (o.lipPress < 0.5) minOpen = Math.min(minOpen, o.openness);
    maxRound = Math.max(maxRound, o.roundness);
  }
  assert.ok(minOpen > 0.1, `${text} no idle dip (min ${minOpen.toFixed(3)})`);
  assert.ok(maxRound >= 0.85, `${text} pucker peak ${maxRound.toFixed(3)}`);
}

// Audio-fused timeline: acoustic valleys between syllables carry the phoneme
// shape instead of collapsing to idle; pucker peak survives fusion.
const fps = 60;
const frames = Array.from({ length: fps * 2 }, (_, i) => {
  const ph = (i / fps) % 0.28;
  const env = Math.max(0, Math.sin(Math.PI * Math.min(1, ph / 0.24)));
  return {
    openness: 0.65 * env, spread: 0, roundness: 0, tongueLift: 0.04, tongueCurl: 0,
    tongueBlade: 0, tongueProtrusion: 0, lipPress: 0, labiodental: 0, speechRate: 1,
    stress: 0.5, soundSensitivity: 1, volumeDb: -20, peakHz: 500,
  };
});
const out = applyPhonemesToAudioTimeline({ fps, frames } as never, '我爱你哥哥喝水');
let maxRound = 0;
let minOpen = Infinity;
out.frames.forEach((f, i) => {
  maxRound = Math.max(maxRound, f.roundness);
  if (i > 10 && i < out.frames.length - 10 && f.lipPress < 0.5) {
    minOpen = Math.min(minOpen, f.openness);
  }
});
assert.ok(maxRound >= 0.64, `audio fusion pucker peak ${maxRound.toFixed(3)}`);
assert.ok(minOpen > 0.04, `audio fusion no idle collapse (min ${minOpen.toFixed(3)})`);

// Closure protection: b still seals fully before a rounded vowel.
const bu = pinyinToVisemes('bu');
assert.equal(bu[0].openness, 0);
assert.equal(bu[0].lipPress, 0.97);

console.log('coarticulation checks passed');
