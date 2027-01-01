import assert from 'node:assert/strict';
import { PERFORMANCE_CATALOG, PERFORMANCE_SECTIONS, searchPerformanceCatalog } from './catalog';

const ids = PERFORMANCE_CATALOG.map((e) => e.id);
assert.equal(new Set(ids).size, ids.length, 'catalog ids unique');
for (const s of PERFORMANCE_SECTIONS) {
  assert.ok(PERFORMANCE_CATALOG.some((e) => e.section === s.id), `section ${s.id} covered`);
}
for (const e of PERFORMANCE_CATALOG.filter((x) => x.section === 'advanced')) {
  assert.ok(e.focusId, `advanced ${e.id} has focusId`);
}
assert.equal(searchPerformanceCatalog('分层')[0]?.id, 'layering');
assert.equal(searchPerformanceCatalog('眉毛')[0]?.section, 'eyes');
assert.equal(searchPerformanceCatalog('手势')[0]?.section, 'motion');
assert.deepEqual(searchPerformanceCatalog(''), []);
console.log('performance catalog ok');
