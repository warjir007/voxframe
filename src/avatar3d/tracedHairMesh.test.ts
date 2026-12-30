import assert from 'node:assert/strict';
import { computeHairHeightField } from './tracedHairMesh';

// 1. Empty mask returns hasHair = false without NaNs.
{
  const field = computeHairHeightField(new Uint8ClampedArray(64 * 64), 64, 64, 32);
  assert.equal(field.hasHair, false);
  for (let i = 0; i < field.height.length; i++) {
    assert.ok(Number.isFinite(field.height[i]));
    assert.equal(field.height[i], 0);
  }
}

// 2. Filled circular mask builds smooth dome height higher in interior than rim.
{
  const w = 64, h = 64;
  const mask = new Uint8ClampedArray(w * h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const dx = x - 32;
      const dy = y - 24;
      if (dx * dx + dy * dy <= 16 * 16) mask[y * w + x] = 255;
    }
  }
  const field = computeHairHeightField(mask, w, h, 32);
  assert.equal(field.hasHair, true);
  assert.ok(field.bounds.x0 > 0.1 && field.bounds.x1 < 0.9);
  assert.ok(field.bounds.y0 > 0.05 && field.bounds.y1 < 0.75);

  const centerH = field.height[12 * 32 + 16];
  const rimH = field.height[12 * 32 + 23];
  assert.ok(centerH > rimH, `expected interior dome (${centerH}) taller than rim (${rimH})`);
  assert.ok(centerH > 0.7, `expected solid dome centre, got ${centerH}`);
}

console.log('tracedHairMesh.test.ts: PASS');
