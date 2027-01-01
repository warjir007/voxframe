import assert from 'node:assert/strict';
import { MANDARIN_INITIAL_RULES } from './mandarin';
import { ARPABET_VISEMES, DIGRAPH_RULES, SINGLE_RULES } from './english';
import { pinyinToVisemes } from './timeline';
import { PRESET_ARPABET_EN_US, PRESET_PINYIN_ZH_CN } from '../../../core/phoneme/presets';
import { applyRoundSensitivity } from '../renderer/expressivePose';

// Mandarin retroflex/palatal consonants carry visible trumpet protrusion.
const zhExpected: Record<string, [number, number]> = {
  zh: [-0.20, 0.50], ch: [-0.22, 0.52], sh: [-0.24, 0.56], r: [-0.18, 0.48],
  j: [0.34, 0.14], q: [0.32, 0.16], x: [0.30, 0.18], y: [0.66, 0.06],
};
for (const [id, [spread, roundness]] of Object.entries(zhExpected)) {
  assert.equal(MANDARIN_INITIAL_RULES[id].spread, spread, `zh ${id} spread`);
  assert.equal(MANDARIN_INITIAL_RULES[id].roundness, roundness, `zh ${id} roundness`);
  const preset = PRESET_PINYIN_ZH_CN.phonemes.find((p) => p.id === id)!;
  assert.equal(preset.spread, spread, `preset zh ${id} spread sync`);
  assert.equal(preset.roundness, roundness, `preset zh ${id} roundness sync`);
}
// w already fully rounded; closure/labiodental consonants untouched.
assert.equal(MANDARIN_INITIAL_RULES.w.roundness, 0.92);
for (const id of ['b', 'p', 'm']) {
  assert.equal(MANDARIN_INITIAL_RULES[id].roundness, 0, `${id} closure stays unrounded`);
  assert.equal(MANDARIN_INITIAL_RULES[id].lipPress, 0.97, `${id} seal intact`);
}
assert.equal(MANDARIN_INITIAL_RULES.f.roundness, 0);
assert.equal(MANDARIN_INITIAL_RULES.f.labiodental, 0.96, 'f labiodental intact');

// Coarticulation: retroflex before rounded final, palatal before ü, apical -i.
const shu = pinyinToVisemes('shu');
assert.equal(shu[0].roundness, 0.66, 'sh before u anticipates rounder');
assert.equal(shu[0].spread, -0.34);
const ju = pinyinToVisemes('ju');
assert.equal(ju[0].roundness, 0.62, 'j before ü gathers forward');
assert.equal(ju[0].spread, -0.42);
const zhi = pinyinToVisemes('zhi');
assert.equal(zhi[0].roundness, 0.50, 'zh base roundness');
assert.equal(zhi[1].roundness, 0.46, 'apical -i keeps protrusion');
const bu = pinyinToVisemes('bu');
assert.equal(bu[0].openness, 0, 'b closure not opened by rounded follow');
assert.equal(bu[0].lipPress, 0.97, 'b seal priority over anticipatory rounding');

// English postalveolar/R/JH rounder, consistent across digraph/single/ARPAbet/preset.
const enExpected: Record<string, [number, number]> = {
  SH: [-0.28, 0.64], ZH: [-0.26, 0.60], CH: [-0.24, 0.58],
  JH: [-0.24, 0.54], R: [-0.26, 0.52], Y: [0.80, 0.06],
};
for (const [id, [spread, roundness]] of Object.entries(enExpected)) {
  assert.equal(ARPABET_VISEMES[id].spread, spread, `arpabet ${id} spread`);
  assert.equal(ARPABET_VISEMES[id].roundness, roundness, `arpabet ${id} roundness`);
  const preset = PRESET_ARPABET_EN_US.phonemes.find((p) => p.id === id)!;
  assert.equal(preset.spread, spread, `preset ${id} spread sync`);
  assert.equal(preset.roundness, roundness, `preset ${id} roundness sync`);
}
const digraph = Object.fromEntries(DIGRAPH_RULES);
assert.equal(digraph.sh.roundness, 0.64);
assert.equal(digraph.ch.roundness, 0.58);
assert.equal(digraph.zh.roundness, 0.60);
assert.equal(SINGLE_RULES.r.roundness, 0.52);
assert.equal(SINGLE_RULES.j.roundness, 0.54);
assert.equal(SINGLE_RULES.w.roundness, 0.96, 'w already fully rounded');
for (const id of ['P', 'B', 'M']) assert.equal(ARPABET_VISEMES[id].roundness, 0, `${id} closure unrounded`);
assert.equal(ARPABET_VISEMES.F.roundness, 0);
assert.equal(ARPABET_VISEMES.F.labiodental, 0.96, 'F labiodental intact');

// 圆拢敏感度 slider scales the new consonant values like vowels.
assert.ok(Math.abs(applyRoundSensitivity(0.56, 1) - 0.56) < 1e-9, 'sensitivity 1 = table value');
assert.ok(Math.abs(applyRoundSensitivity(0.56, 0.5) - 0.28) < 1e-9, 'sensitivity 0.5 halves');
assert.equal(applyRoundSensitivity(0.56, 0), 0, 'sensitivity 0 disables rounding');
assert.equal(applyRoundSensitivity(0.64, 2.5), 1.25, 'sensitivity cap 1.25');

console.log('consonant roundness checks passed');
