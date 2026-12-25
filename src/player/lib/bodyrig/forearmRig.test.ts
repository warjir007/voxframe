import assert from 'node:assert';
import {
  applyPaintStrokes, checkForearmEligibility, clampForearmDeg, cutForearmLayers,
  forearmDegFromTarget, forearmSweepDeg, previewTargetFromNodeDrag, wristAfterForearm,
} from './forearmRig';

// Range clamp -15..+30
assert.equal(clampForearmDeg(60), 30);
assert.equal(clampForearmDeg(-40), -15);

// Drag target -> deg, clamped, wrist on arc (length preserved)
const elbow = { x: 700, y: 600 }, wrist = { x: 780, y: 760 };
const deg = forearmDegFromTarget('right', elbow, wrist, { x: 620, y: 700 });
assert.ok(deg > 0 && deg <= 30, `deg ${deg}`);
const w2 = wristAfterForearm('right', elbow, wrist, deg);
assert.ok(Math.abs(Math.hypot(w2.x - elbow.x, w2.y - elbow.y)
  - Math.hypot(wrist.x - elbow.x, wrist.y - elbow.y)) < 1e-6);

// Node drag preview: elbow/wrist/hand all constrained
for (const node of ['elbow', 'wrist', 'hand'] as const) {
  const r = previewTargetFromNodeDrag('right', elbow, wrist, node, { x: 200, y: 200 });
  assert.ok(r.deg >= -15 && r.deg <= 30);
}

// Sweep ease endpoints
assert.equal(forearmSweepDeg(0), 0);
assert.ok(Math.abs(forearmSweepDeg(550) - 30) < 0.01);
assert.ok(Math.abs(forearmSweepDeg(1100) + 15) < 0.01);
assert.ok(Math.abs(forearmSweepDeg(1650)) < 0.01);

// Eligibility
const base = { side: 'right' as const, elbow, wrist, visible: true, confidence: 0.9 };
assert.ok(checkForearmEligibility(base).ok);
assert.ok(!checkForearmEligibility({ ...base, visible: false }).ok);
assert.ok(!checkForearmEligibility({ ...base, faceBox: { x: 650, y: 550, w: 200, h: 200 } }).ok);
assert.ok(!checkForearmEligibility({ ...base, torsoSeg: { a: { x: 760, y: 400 }, b: { x: 760, y: 900 } } }).ok);

// Paint strokes add/erase
const mask = new Uint8ClampedArray(100 * 100);
applyPaintStrokes(mask, 100, 100, [{ x: 500, y: 500, r: 100, mode: 'add' }], { x: 0, y: 0, scale: 0.1 });
assert.equal(mask[50 * 100 + 50], 255);
applyPaintStrokes(mask, 100, 100, [{ x: 500, y: 500, r: 100, mode: 'erase' }], { x: 0, y: 0, scale: 0.1 });
assert.equal(mask[50 * 100 + 50], 0);

// Cut: fore+hand present, above-elbow excluded, rest composite = source in mask
const W = 200, H = 200;
const src = { data: new Uint8ClampedArray(W * H * 4), width: W, height: H };
const m = new Uint8ClampedArray(W * H);
for (let y = 40; y < 180; y++) for (let x = 90; x < 115; x++) {
  const i = y * W + x; m[i] = 255;
  src.data[i * 4] = 200; src.data[i * 4 + 3] = 255;
}
const cut = cutForearmLayers(src, m, { e: { x: 102, y: 90 }, w: { x: 102, y: 150 } }, { fore: 13, hand: 13 });
const alphaAt = (img: typeof cut.fore, x: number, y: number) => img.data[(y * W + x) * 4 + 3];
assert.ok(alphaAt(cut.fore, 102, 120) > 200, 'fore present');
assert.ok(alphaAt(cut.hand, 102, 170) > 200, 'hand present');
assert.equal(alphaAt(cut.fore, 102, 50), 0, 'above elbow static, not in fore layer');
assert.ok(alphaAt(cut.strip, 102, 90) > 0, 'soft strip at elbow');
console.log('forearmRig.test ok');
