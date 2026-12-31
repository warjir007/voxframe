import assert from 'node:assert/strict';
import {
  effectiveFaceFitMode, faceFitModeNote, hasAnchorMesh, parseFaceFitMode,
} from './faceFitMode';

const verts = new Array(468 * 3).fill(0);

assert.equal(parseFaceFitMode('anchor-mesh'), 'anchor-mesh');
assert.equal(parseFaceFitMode('projection'), 'projection');
assert.equal(parseFaceFitMode(null), 'projection');
assert.equal(parseFaceFitMode('bogus'), 'projection');

assert.equal(hasAnchorMesh(verts), true);
assert.equal(hasAnchorMesh(undefined), false);
assert.equal(hasAnchorMesh([1, 2, 3]), false);
const bad = verts.slice(); bad[10] = Number.NaN;
assert.equal(hasAnchorMesh(bad), false);

assert.equal(effectiveFaceFitMode('anchor-mesh', verts), 'anchor-mesh');
assert.equal(effectiveFaceFitMode('anchor-mesh', undefined), 'projection');
assert.equal(effectiveFaceFitMode('projection', verts), 'projection');

assert.ok(faceFitModeNote('anchor-mesh', verts).includes('锚点编辑渲染器'));
assert.ok(faceFitModeNote('anchor-mesh', verts).includes('2.5D'));
assert.ok(faceFitModeNote('projection', verts).includes('地标投影'));
assert.ok(faceFitModeNote('anchor-mesh', undefined).includes('MediaPipe'));

console.log('faceFitMode.test.ts: PASS');
