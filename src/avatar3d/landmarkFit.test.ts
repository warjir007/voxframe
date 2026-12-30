import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createLandmarkFit, legacyFitErrorPx, sourceFeatures, type TargetAnchors } from './landmarkFit.ts';

/** Synthetic portrait landmarks: oval + feature rows at known positions. */
function syntheticVerts(): number[] {
  const v = new Array(468 * 3).fill(0);
  const set = (id: number, x: number, y: number) => { v[id * 3] = x; v[id * 3 + 1] = y; };
  set(10, 500, 200); set(152, 500, 800);
  set(234, 320, 500); set(454, 680, 500);
  for (const id of [70, 105, 107, 336, 334, 300]) set(id, 500, 360);
  for (const id of [33, 133, 159, 145, 362, 263, 386, 374]) set(id, 500, 420);
  set(33, 400, 420); set(263, 600, 420);
  set(1, 500, 560);
  for (const id of [13, 14, 61, 291]) set(id, 500, 660);
  set(61, 430, 660); set(291, 570, 660);
  // oval contour points on an ellipse
  const oval = [338, 297, 332, 284, 251, 389, 356, 323, 361, 288, 397, 365, 379, 378,
    400, 377, 148, 176, 149, 150, 136, 172, 58, 132, 93, 127, 162, 21, 54, 103, 67, 109];
  oval.forEach((id, i) => {
    const a = (i / oval.length) * Math.PI * 2;
    set(id, 500 + Math.cos(a) * 180, 500 + Math.sin(a) * 300);
  });
  return v;
}

const target: TargetAnchors = {
  cx: 0.02, topY: 1.62, browY: 1.50, eyeY: 1.45, noseY: 1.34, mouthY: 1.26, chinY: 1.14,
  cheekHalfW: 0.11,
  widthProfile: Array.from({ length: 25 }, (_, i) => {
    const y = 1.10 + i * 0.025;
    const t = (y - 1.38) / 0.30;
    return { y, halfW: 0.11 * Math.sqrt(Math.max(0.05, 1 - t * t)) };
  }),
  detected: { brow: true, eyes: true, nose: true, mouth: false },
  confidence: 0.9,
};

test('sourceFeatures reads named landmark rows', () => {
  const s = sourceFeatures(syntheticVerts());
  assert.equal(s.cx, 500);
  assert.equal(s.cheekHalfW, 180);
  assert.equal(s.eyeY, 420);
  assert.equal(s.chinY, 800);
});

test('feature rows land exactly on target anchors', () => {
  const fit = createLandmarkFit(syntheticVerts(), target, { scale: 1, x: 0, y: 0, boxW: 0.3, boxH: 0.5 });
  assert.ok(Math.abs(fit.map(500, 420)[1] - target.eyeY) < 1e-9);
  assert.ok(Math.abs(fit.map(500, 560)[1] - target.noseY) < 1e-9);
  assert.ok(Math.abs(fit.map(500, 800)[1] - target.chinY) < 1e-9);
  assert.ok(fit.report.featurePx < 0.01);
});

test('cheeks register inside the silhouette, not beyond it', () => {
  const fit = createLandmarkFit(syntheticVerts(), target, { scale: 1, x: 0, y: 0, boxW: 0.3, boxH: 0.5 });
  const [lx] = fit.map(320, 500);
  const [rx] = fit.map(680, 500);
  assert.ok(Math.abs(rx - target.cx) <= target.cheekHalfW);
  assert.ok(Math.abs((rx + lx) / 2 - target.cx) < 1e-9);
});

test('crossed detected rows are made monotone (no texture fold)', () => {
  const bad = { ...target, noseY: target.eyeY + 0.05, mouthY: target.eyeY + 0.02 };
  const fit = createLandmarkFit(syntheticVerts(), bad, { scale: 1, x: 0, y: 0, boxW: 0.3, boxH: 0.5 });
  let prev = Infinity;
  for (let y = 200; y <= 800; y += 25) {
    const ty = fit.map(500, y)[1];
    assert.ok(ty < prev, `y=${y} folded`);
    prev = ty;
  }
});

test('landmark fit beats the legacy box fit on the same anchors', () => {
  const verts = syntheticVerts();
  const fit = createLandmarkFit(verts, target, { scale: 1, x: 0, y: 0, boxW: 0.3, boxH: 0.5 });
  const legacy = legacyFitErrorPx(verts, target, { cx: 0, cy: 1.42, w: 0.31, h: 0.6 });
  assert.ok(fit.report.meanPx < legacy.meanPx, `${fit.report.meanPx} !< ${legacy.meanPx}`);
});
