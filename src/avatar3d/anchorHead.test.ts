import assert from 'node:assert/strict';
import { anchorPoseBudget, headCropRect } from './anchorHead';

// Rest pose passes through untouched (rest = original portrait).
assert.deepEqual(anchorPoseBudget({ yaw: 0, pitch: 0, roll: 0 }, 0), { yaw: 0, pitch: 0, roll: 0 });

// Small daily pose is not shrunk by the budget.
const daily = anchorPoseBudget({ yaw: 0.21, pitch: 0.14, roll: 0.05 }, 0);
assert.ok(Math.abs(daily.yaw - 0.21) < 1e-9 && Math.abs(daily.pitch - 0.14) < 1e-9);

// Extreme combined pose eases back inside the anchor editor's limits
// (yaw 28deg / pitch 16deg / roll 9deg), direction preserved.
const extreme = anchorPoseBudget({ yaw: 1.2, pitch: 0.9, roll: 0.6 }, 0);
assert.ok(extreme.yaw <= 28 * Math.PI / 180 + 1e-9, `yaw ${extreme.yaw}`);
assert.ok(extreme.pitch <= 16 * Math.PI / 180 + 1e-9, `pitch ${extreme.pitch}`);
assert.ok(extreme.roll <= 9 * Math.PI / 180 + 1e-9, `roll ${extreme.roll}`);
assert.ok(extreme.yaw > 0 && extreme.pitch > 0 && extreme.roll > 0);

// Crop covers the sphere envelope with headroom, clamped to the canvas.
const crop = headCropRect({ cx: 360, cy: 300, rx: 120, ry: 150 }, 720);
assert.ok(crop.x < 360 - 120 && crop.x + crop.w > 360 + 120);
assert.ok(crop.y < 300 - 150 && crop.y + crop.h > 300 + 150);
const edge = headCropRect({ cx: 60, cy: 60, rx: 120, ry: 150 }, 720);
assert.equal(edge.x, 0);
assert.equal(edge.y, 0);
assert.ok(edge.x + edge.w <= 720 && edge.y + edge.h <= 720);

console.log('anchorHead.test.ts: PASS');
