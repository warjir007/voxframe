// Semantic arm-mask gate tests (npx tsx this file).
import assert from 'node:assert';
import { armForegroundGate, buildSemanticArmMaskRoi, fillEnclosedArmMaskHoles } from './armMaskGate';

let passed = 0;
const check = (name: string, fn: () => void) => { fn(); passed++; console.log(`ok - ${name}`); };

check('falls back to colour confidence when no semantic mask is active', () => {
  assert.equal(armForegroundGate(1, 0.2, false), 0.2);
  assert.equal(armForegroundGate(0, 0.9, false), 0.9);
});

check('semantic solid interior is foreground even when background colour matches sleeve', () => {
  assert.equal(armForegroundGate(1, 0, true), 1);
  assert.equal(armForegroundGate(0.6, 0, true), 1);
});

check('semantic exterior is zero even when colour distance matched background', () => {
  assert.equal(armForegroundGate(0, 1, true), 0);
  assert.equal(armForegroundGate(0.02, 1, true), 0);
});

check('bilinear ROI sampling maps portrait-normalised mask into canvas pixels', () => {
  // 4x4 mask: leftmost column solid (alpha 255), rest empty.
  const mask = new Uint8Array(16);
  for (let y = 0; y < 4; y++) mask[y * 4] = 255;
  const roi = buildSemanticArmMaskRoi(mask, 4, 4, 100, 0, 0, 100, 100)!;
  assert.ok(roi.length === 10000);
  assert.equal(roi[50 * 100 + 1], 1); // canvas x=1 -> clamped into solid column
  assert.ok(Math.abs(roi[50 * 100 + 25] - 0.5) < 0.03); // canvas x=25 -> mask x=0.5 (midpoint)
  assert.equal(roi[50 * 100 + 50], 0); // canvas x=50 -> exterior
  // ROI offset: canvas x=25..35 maps around mask x=0.5..0.9, so it sees the falloff.
  const offset = buildSemanticArmMaskRoi(mask, 4, 4, 100, 25, 25, 10, 10)!;
  assert.ok(offset[5 * 10 + 1] < 0.8 && offset[5 * 10 + 1] > 0);
  assert.ok(offset[5 * 10 + 8] < 0.25);
});

check('bilinear sampling uses edge clamping outside mask bounds', () => {
  const mask = new Uint8Array([255, 0, 255, 0]);
  const roi = buildSemanticArmMaskRoi(mask, 2, 2, 100, 0, 0, 4, 4)!;
  assert.ok(roi[0] >= 0 && roi[0] <= 1);
  assert.ok(Number.isFinite(roi[15]));
});

check('fillEnclosedArmMaskHoles repairs interior pinholes without changing outer silhouette', () => {
  const w = 7, h = 7;
  const mask = new Uint8ClampedArray(w * h);
  for (let y = 1; y <= 5; y++) for (let x = 1; x <= 5; x++) mask[y * w + x] = 255;
  mask[3 * w + 3] = 0; // interior pinhole
  const out = fillEnclosedArmMaskHoles(mask, w, h);
  assert.equal(out[3 * w + 3], 255);
  assert.equal(out[0], 0); // exterior unchanged
  assert.equal(out[3 * w + 6], 0); // exterior unchanged
});

check('fillEnclosedArmMaskHoles leaves a channel to the border open', () => {
  const w = 5, h = 5;
  const mask = new Uint8ClampedArray(w * h);
  for (let y = 1; y <= 3; y++) for (let x = 1; x <= 3; x++) mask[y * w + x] = 255;
  mask[1 * w + 2] = 0; // opens to top border through (2,0)
  const out = fillEnclosedArmMaskHoles(mask, w, h);
  assert.equal(out[1 * w + 2], 0);
  assert.equal(out[2 * w + 2], 255);
});

console.log(`${passed} passed`);
