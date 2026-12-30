import assert from 'node:assert/strict';
import { createLandmarkFit, DEFAULT_FEATURE_FRACS, sourceFeatures, type TargetSurface } from './landmarkFit';

function makeSyntheticVerts(faceTop = 200, chin = 760, halfW = 190): number[] {
  const verts = new Array(468 * 3).fill(500);
  for (let i = 0; i < 468; i++) {
    const a = (i / 468) * Math.PI * 2;
    verts[i * 3] = 500 + Math.cos(a) * halfW;
    verts[i * 3 + 1] = (faceTop + chin) * 0.5 + Math.sin(a) * ((chin - faceTop) * 0.5);
    verts[i * 3 + 2] = 0;
  }
  const set = (id: number, x: number, y: number, z = 0) => {
    verts[id * 3] = x;
    verts[id * 3 + 1] = y;
    verts[id * 3 + 2] = z;
  };
  const h = chin - faceTop;
  set(234, 500 - halfW, faceTop + h * 0.45);
  set(454, 500 + halfW, faceTop + h * 0.45);
  set(10, 500, faceTop);
  [70, 105, 107, 336, 334, 300].forEach((id) => set(id, 500, faceTop + h * 0.24));
  [33, 133, 362, 263].forEach((id) => set(id, 500, faceTop + h * 0.36));
  set(1, 500, faceTop + h * 0.56);
  [13, 14, 61, 291].forEach((id) => set(id, 500, faceTop + h * 0.74));
  set(152, 500, chin);
  return verts;
}

function makeTarget(width = 0.20, height = 0.26, custom?: Partial<TargetSurface>): TargetSurface {
  const minY = 1.40;
  const maxY = minY + height;
  const profileRows = Array.from({ length: 64 }, (_, i) => {
    const t = (i / 63) * 2 - 1;
    return (width * 0.5) * Math.sqrt(Math.max(0.06, 1 - t * t));
  });
  return {
    minY, maxY,
    centerX: 0, centerZ: 0,
    width, height,
    depth: width * 1.05,
    profileRows,
    featureWorldY: {
      top: minY + height * DEFAULT_FEATURE_FRACS.top,
      brow: minY + height * DEFAULT_FEATURE_FRACS.brow,
      eye: minY + height * DEFAULT_FEATURE_FRACS.eye,
      nose: minY + height * DEFAULT_FEATURE_FRACS.nose,
      mouth: minY + height * DEFAULT_FEATURE_FRACS.mouth,
      chin: minY + height * DEFAULT_FEATURE_FRACS.chin,
    },
    detected: [],
    ...custom,
  };
}

// 1. Strict identity preservation: X and Y scale identically across EVERY region.
{
  const verts = makeSyntheticVerts();
  const skewedTarget = makeTarget(0.20, 0.26, {
    featureWorldY: { top: 1.63, brow: 1.59, eye: 1.52, nose: 1.48, mouth: 1.45, chin: 1.405 },
    detected: ['nose', 'eye', 'brow', 'mouth'],
  });
  const fit = createLandmarkFit(verts, skewedTarget);
  assert.equal(fit.report.distortion, 0);

  const pL = fit.mapPoint(350, 400);
  const pR = fit.mapPoint(650, 400);
  const pTop = fit.mapPoint(500, 200);
  const pBot = fit.mapPoint(500, 760);
  const sx = (pR.x - pL.x) / (650 - 350);
  const sy = (pTop.y - pBot.y) / (760 - 200);
  assert.ok(Math.abs(sx - sy) < 1e-10, `aspect ratio altered: sx=${sx} sy=${sy}`);

  // Check internal vertical ratio (eye-to-mouth vs face height) matches source exactly.
  const src = sourceFeatures(verts);
  const mEye = fit.mapPoint(src.cx, src.y.eye);
  const mMouth = fit.mapPoint(src.cx, src.y.mouth);
  const mTop = fit.mapPoint(src.cx, src.y.top);
  const mChin = fit.mapPoint(src.cx, src.y.chin);
  const srcRatio = (src.y.mouth - src.y.eye) / (src.y.chin - src.y.top);
  const dstRatio = (mEye.y - mMouth.y) / (mTop.y - mChin.y);
  assert.ok(Math.abs(srcRatio - dstRatio) < 1e-10, `facial ratio altered: ${srcRatio} vs ${dstRatio}`);
}

// 2. Monotonicity: Y mapping strictly decreases (no folding).
{
  const fit = createLandmarkFit(makeSyntheticVerts(), makeTarget());
  let prevY = Infinity;
  for (let py = 120; py <= 840; py += 10) {
    const mapped = fit.mapPoint(500, py);
    assert.ok(mapped.y < prevY, `non-monotone at py=${py}`);
    prevY = mapped.y;
  }
}

// 3. Silhouette containment without pinching X differently from Y.
{
  const fit = createLandmarkFit(makeSyntheticVerts(220, 720, 260), makeTarget(0.18, 0.26));
  assert.ok(fit.report.contourPx < 1.0, `expected contour contained, got ${fit.report.contourPx}`);
  const pA = fit.mapPoint(400, 300);
  const pB = fit.mapPoint(600, 300);
  const pC = fit.mapPoint(500, 300);
  const pD = fit.mapPoint(500, 500);
  assert.ok(Math.abs((pB.x - pA.x) - (pC.y - pD.y)) < 1e-10, 'uniform scale violated under narrow silhouette');
}

console.log('landmarkFit.test.ts: PASS');
