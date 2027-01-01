import assert from 'node:assert/strict';
import { ANCHOR_CATALOG, ANCHOR_REGIONS, searchAnchorCatalog } from './catalog';

assert.equal(new Set(ANCHOR_REGIONS.map((r) => r.id)).size, ANCHOR_REGIONS.length, 'region ids unique');
assert.equal(ANCHOR_REGIONS.length, 9, 'nine organ regions');
assert.equal(new Set(ANCHOR_CATALOG.map((s) => s.id)).size, ANCHOR_CATALOG.length, 'catalog ids unique');
for (const entry of ANCHOR_CATALOG) {
  assert.ok(ANCHOR_REGIONS.some((r) => r.id === entry.region), `${entry.id} region exists`);
}
assert.equal(searchAnchorCatalog('嘴巴')[0]?.region, 'mouth');
assert.equal(searchAnchorCatalog('眼镜')[0]?.region, 'glasses');
assert.equal(searchAnchorCatalog('转头')[0]?.id, 'head-turn');
assert.ok(searchAnchorCatalog('骨骼').length > 0);
assert.deepEqual(searchAnchorCatalog('不存在的东西xyz'), []);
assert.deepEqual(searchAnchorCatalog('  '), []);
console.log('anchor catalog.test: ok');
