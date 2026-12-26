import assert from 'node:assert/strict';
import test from 'node:test';
import {
  circularSmoothRing,
  computeFaceOuterRings,
  OUTER_RING_FRACS,
  type OuterRingPoint3D,
  type OuterRingSphereMetrics,
} from './faceOuterRing';

function makePortraitOval72(
  cx = 360,
  cy = 317,
  rx = 101,
  ry = 133,
  tiltRad = 0
): OuterRingPoint3D[] {
  const n = 72;
  const cosT = Math.cos(tiltRad);
  const sinT = Math.sin(tiltRad);
  const pts: OuterRingPoint3D[] = [];
  for (let k = 0; k < n; k++) {
    // Clockwise from top crown (same winding convention as FACE_MESH_OVAL_LOOP)
    const ang = -Math.PI / 2 + (k / n) * Math.PI * 2;
    const lx = Math.cos(ang) * rx;
    const ly = Math.sin(ang) * ry;
    pts.push({
      x: cx + lx * cosT - ly * sinT,
      y: cy + lx * sinT + ly * cosT,
      z: 0,
    });
  }
  return pts;
}

function measureRingStats(pts: ReadonlyArray<{ x: number; y: number }>) {
  const n = pts.length;
  let maxStepPx = 0;
  let maxKinkDeg = 0;
  for (let k = 0; k < n; k++) {
    const p0 = pts[(k - 1 + n) % n];
    const p1 = pts[k];
    const p2 = pts[(k + 1) % n];
    const dx1 = p1.x - p0.x;
    const dy1 = p1.y - p0.y;
    const dx2 = p2.x - p1.x;
    const dy2 = p2.y - p1.y;
    const d1 = Math.hypot(dx1, dy1);
    const d2 = Math.hypot(dx2, dy2);
    if (d2 > maxStepPx) maxStepPx = d2;
    if (d1 > 1e-4 && d2 > 1e-4) {
      const dot = (dx1 * dx2 + dy1 * dy2) / (d1 * d2);
      const deg = (Math.acos(Math.max(-1, Math.min(1, dot))) * 180) / Math.PI;
      if (deg > maxKinkDeg) maxKinkDeg = deg;
    }
  }
  return { maxStepPx, maxKinkDeg };
}

function cross2D(ax: number, ay: number, bx: number, by: number, cx: number, cy: number): number {
  return (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
}

test('circularSmoothRing wraps smoothly around cyclic boundaries and preserves bounds', () => {
  const step = Array.from({ length: 72 }, (_, i) => (i >= 18 && i < 54 ? 1 : 0));
  const smoothed = circularSmoothRing(step, 6);
  assert.equal(smoothed.length, 72);
  let maxDiff = 0;
  for (let i = 0; i < 72; i++) {
    assert.ok(smoothed[i] >= 0 && smoothed[i] <= 1);
    const d = Math.abs(smoothed[i] - smoothed[(i + 1) % 72]);
    if (d > maxDiff) maxDiff = d;
  }
  assert.ok(maxDiff < 0.23, `expected smooth jump across cyclic step, got ${maxDiff}`);
});

test('segmented mode eliminates 0.86 alpha jump, 102px cheek step, and sharp cheek kinks', () => {
  const bPts = makePortraitOval72(360, 317, 101, 133, 0);
  const sphere: OuterRingSphereMetrics = {
    cx: 360,
    cy: 300,
    rx: 145,
    ry: 195,
    rz: 145,
    pivotZ: -60,
    capsuleStraight: 0.16,
    tiltRad: 0,
  };
  const res = computeFaceOuterRings({
    boundaryPoints: bPts,
    sphere,
    chinDrop: 0,
    hasSegMask: true,
    manualMaskEdited: false,
    width: 720,
    height: 720,
  });

  assert.equal(res.rings.length, OUTER_RING_FRACS.length);
  for (let r = 0; r < res.rings.length; r++) {
    assert.equal(res.rings[r].length, bPts.length);
  }

  let maxAlphaJump = 0;
  let maxMixJump = 0;
  for (let r = 0; r < res.rings.length; r++) {
    for (let k = 0; k < bPts.length; k++) {
      const cur = res.rings[r][k];
      const nxt = res.rings[r][(k + 1) % bPts.length];
      assert.ok(Number.isFinite(cur.x) && Number.isFinite(cur.y) && Number.isFinite(cur.z));
      assert.ok(cur.x >= 0 && cur.x <= 720 && cur.y >= 0 && cur.y <= 720);
      assert.ok(cur.edgeAlpha >= 0 && cur.edgeAlpha <= 1);
      assert.ok(cur.outerMix >= 0 && cur.outerMix <= 1);
      if (r < res.rings.length - 1) {
        assert.ok(cur.edgeAlpha + 1e-6 >= res.rings[r + 1][k].edgeAlpha);
      }
      maxAlphaJump = Math.max(maxAlphaJump, Math.abs(cur.edgeAlpha - nxt.edgeAlpha));
      maxMixJump = Math.max(maxMixJump, Math.abs(cur.outerMix - nxt.outerMix));
    }
  }

  const outerStats = measureRingStats(res.rings[2]);
  assert.ok(maxAlphaJump < 0.16, `expected max adjacent edgeAlpha jump < 0.16, got ${maxAlphaJump}`);
  assert.ok(maxMixJump < 0.12, `expected max adjacent outerMix jump < 0.12, got ${maxMixJump}`);
  assert.ok(outerStats.maxStepPx < 36, `expected smooth outer contour steps < 36px, got ${outerStats.maxStepPx}`);
  assert.ok(outerStats.maxKinkDeg < 35, `expected smooth outer contour angles < 35deg, got ${outerStats.maxKinkDeg}`);

  // Verify zero inverted / crossed radial quads along all three outer strips
  for (let k = 0; k < bPts.length; k++) {
    const kNext = (k + 1) % bPts.length;
    for (let r = 0; r < res.rings.length; r++) {
      const i0 = r === 0 ? bPts[k] : res.rings[r - 1][k];
      const j0 = r === 0 ? bPts[kNext] : res.rings[r - 1][kNext];
      const i1 = res.rings[r][k];
      const j1 = res.rings[r][kNext];
      const a1 = cross2D(i0.x, i0.y, i1.x, i1.y, j1.x, j1.y);
      const a2 = cross2D(i0.x, i0.y, j1.x, j1.y, j0.x, j0.y);
      // In Y-down coordinates with clockwise loop, (i0 -> i1 -> j1) has consistent positive area
      assert.ok(a1 > 0 && a2 > 0, `folded quad at ring ${r}, k=${k}: a1=${a1}, a2=${a2}`);
    }
  }

  // Verify under-chin center vertices stay tightly bounded (never extend down onto collar)
  const chinVertex = bPts[36]; // bottom center
  const chinOuter = res.rings[2][36];
  assert.ok(
    chinOuter.y - chinVertex.y <= 14,
    `chin center should stay tight against jaw, got drop=${chinOuter.y - chinVertex.y}`
  );
  assert.equal(res.jawMask[36], true);
});

test('manualMaskEdited and ellipse fallback modes remain smooth with rotated head tilt', () => {
  const tiltRad = 0.22;
  const bPts = makePortraitOval72(360, 317, 101, 133, tiltRad);
  const sphere: OuterRingSphereMetrics = {
    cx: 360,
    cy: 300,
    rx: 145,
    ry: 195,
    rz: 145,
    pivotZ: -60,
    capsuleStraight: 0.2,
    tiltRad,
  };

  for (const [hasSegMask, manualMaskEdited] of [
    [true, true],
    [false, false],
  ] as const) {
    const res = computeFaceOuterRings({
      boundaryPoints: bPts,
      sphere,
      chinDrop: 4,
      hasSegMask,
      manualMaskEdited,
      width: 720,
      height: 720,
    });

    let maxAlphaJump = 0;
    for (let r = 0; r < res.rings.length; r++) {
      for (let k = 0; k < bPts.length; k++) {
        maxAlphaJump = Math.max(
          maxAlphaJump,
          Math.abs(res.rings[r][k].edgeAlpha - res.rings[r][(k + 1) % bPts.length].edgeAlpha)
        );
      }
    }
    const stats = measureRingStats(res.rings[2]);
    assert.ok(maxAlphaJump < 0.16, `mode seg=${hasSegMask}/manual=${manualMaskEdited} alpha jump=${maxAlphaJump}`);
    assert.ok(stats.maxStepPx < 36, `mode seg=${hasSegMask}/manual=${manualMaskEdited} maxStepPx=${stats.maxStepPx}`);
    assert.ok(stats.maxKinkDeg < 38, `mode seg=${hasSegMask}/manual=${manualMaskEdited} maxKinkDeg=${stats.maxKinkDeg}`);
  }
});
