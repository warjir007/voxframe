import assert from 'node:assert/strict';
import { ORAL_SECTIONS, searchOralSections } from './catalog';

assert.equal(new Set(ORAL_SECTIONS.map((s) => s.id)).size, ORAL_SECTIONS.length, 'section ids unique');
for (const tab of ['visemes', 'emotionMouth', 'phonemes', 'teeth', 'tongue', 'appearance'] as const) {
  assert.ok(ORAL_SECTIONS.some((s) => s.tab === tab), `tab ${tab} covered`);
}
assert.equal(searchOralSections('圆拢')[0]?.id, 'o-pucker');
assert.equal(searchOralSections('大笑')[0]?.id, 'big-laugh');
assert.ok(searchOralSections('舌头').some((s) => s.tab === 'tongue'));
assert.equal(searchOralSections('透视')[0]?.preview, 'xray');
assert.equal(searchOralSections('3d舌头')[0]?.id, 'tongue-3d');
assert.equal(searchOralSections('3d舌头')[0]?.preview, 'tongue3d');
assert.deepEqual(searchOralSections('不存在的东西xyz'), []);
assert.deepEqual(searchOralSections('  '), []);
console.log('catalog.test: ok');
