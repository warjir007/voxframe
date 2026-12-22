// Tests for the 2D neck articulation maths (run: npx tsx this file).
// The canvas post-pass is covered by scripts/headArticulation2DCheck.ts (needs node-canvas).
import assert from 'node:assert';
import {
  ARTICULATION_LIMITS,
  articulationWeight,
  computeArticulationBand,
  computeArticulationPivot,
  createArticulationSmoother,
  hasOpaqueBackground,
  mapHeadDrive,
  matApply,
  matInvert,
  matMul,
  rigidAbout,
  smoothArticulation,
  softLimit,
  type Mat,
} from './headArticulation2D';
import { resolveRestingHeadSphereGeometry } from './headPose';

let passed = 0;
const check = (name: string, fn: () => void) => {
  fn();
  passed += 1;
  console.log(`ok - ${name}`);
};
const near = (a: number, b: number, eps = 1e-6, msg = '') =>
  assert.ok(Math.abs(a - b) <= eps, `${msg} expected ${b}, got ${a}`);

check('matMul/matInvert round-trip and apply order', () => {
  const a: Mat = [1.2, 0.1, -0.3, 0.9, 40, -12];
  const inv = matInvert(a)!;
  const id = matMul(a, inv);
  [1, 0, 0, 1, 0, 0].forEach((v, i) => near(id[i], v, 1e-9, `id[${i}]`));
  // m*n applies n first
  const t: Mat = [1, 0, 0, 1, 10, 0];
  const s: Mat = [2, 0, 0, 2, 0, 0];
  const p = matApply(matMul(t, s), 1, 1); // scale then translate
  near(p.x, 12); near(p.y, 2);
  assert.equal(matInvert([0, 0, 0, 0, 1, 1]), null);
});

check('rigidAbout keeps the pivot fixed and rotates clockwise on screen', () => {
  const m = rigidAbout(0, 0, 0.3, 500, 700);
  const p = matApply(m, 500, 700);
  near(p.x, 500, 1e-9); near(p.y, 700, 1e-9);
  // A point above the pivot swings toward +x for positive rotation (head tilts to the right).
  const q = matApply(rigidAbout(0, 0, 0.1, 500, 700), 500, 500);
  assert.ok(q.x > 500, 'a point above the pivot swings right for positive rotation');
  near(Math.hypot(q.x - 500, q.y - 700), 200, 1e-6, 'rigid: distance to pivot preserved');
  // translation is applied after rotation
  const r = matApply(rigidAbout(7, -3, 0, 500, 700), 100, 100);
  near(r.x, 107); near(r.y, 97);
});

check('softLimit: linear near zero, bounded, odd', () => {
  near(softLimit(0.001, 10), 0.001, 1e-6);
  assert.ok(Math.abs(softLimit(1e6, 10)) <= 10);
  near(softLimit(-3, 10), -softLimit(3, 10), 1e-12);
  assert.equal(softLimit(5, 0), 0);
});

const geom = { eyeSpan: 120, chinSpan: 200, size: 1000 };

check('mapHeadDrive: zero drive gives zero motion; gain 0 disables', () => {
  const z = mapHeadDrive({ yaw: 0, pitch: 0, roll: 0 }, geom, 1);
  near(z.tx, 0); near(z.ty, 0); near(z.rot, 0);
  const off = mapHeadDrive({ yaw: 0.4, pitch: 0.3, roll: 0.05 }, geom, 0);
  assert.deepEqual(off, { tx: 0, ty: 0, rot: 0 });
});

check('mapHeadDrive: sign conventions match the 3D path (yaw+ right, pitch+ up, roll+ clockwise)', () => {
  const y = mapHeadDrive({ yaw: 0.2, pitch: 0, roll: 0 }, geom, 1);
  const p = mapHeadDrive({ yaw: 0, pitch: 0.2, roll: 0 }, geom, 1);
  const r = mapHeadDrive({ yaw: 0, pitch: 0, roll: 0.05 }, geom, 1);
  assert.ok(y.tx > 0, 'yaw+ slides right');
  assert.ok(p.ty < 0, 'pitch+ (nod up) moves the head up on screen');
  assert.ok(r.rot > 0, 'roll+ rotates clockwise');
});

check('mapHeadDrive: bounded for extreme drives, monotonic for moderate ones', () => {
  const big = mapHeadDrive({ yaw: 9, pitch: -9, roll: 9 }, geom, 1.5);
  const lim = geom.size * ARTICULATION_LIMITS.shiftFrac;
  assert.ok(Math.abs(big.tx) <= lim + 1e-9 && Math.abs(big.ty) <= lim + 1e-9);
  assert.ok(Math.abs(big.rot) <= ARTICULATION_LIMITS.maxRot + 1e-9);
  let prev = -Infinity;
  for (let yaw = -0.5; yaw <= 0.5; yaw += 0.05) {
    const v = mapHeadDrive({ yaw, pitch: 0, roll: 0 }, geom, 1).tx;
    assert.ok(v >= prev - 1e-12, 'tx monotonic in yaw');
    prev = v;
  }
});

check('smoothArticulation: converges, no overshoot, idempotent per time, snaps on jumps', () => {
  const s = createArticulationSmoother();
  const target = { tx: 10, ty: -6, rot: 0.04 };
  smoothArticulation(s, { tx: 0, ty: 0, rot: 0 }, 0);
  let prev = 0;
  let t = 0;
  for (let i = 0; i < 90; i++) {
    t += 1 / 60;
    const v = smoothArticulation(s, target, t);
    assert.ok(v.tx >= prev - 1e-12 && v.tx <= target.tx + 1e-9, 'monotone, no overshoot');
    prev = v.tx;
  }
  near(prev, 10, 0.01, 'converged');
  const a = smoothArticulation(s, { tx: 99, ty: 0, rot: 0 }, t); // same time, other render target
  near(a.tx, prev, 1e-12, 'same-time call must not advance state');
  const back = smoothArticulation(s, { tx: 3, ty: 1, rot: 0 }, t - 5); // rewind
  near(back.tx, 3, 1e-12, 'rewind snaps');
  const gap = smoothArticulation(s, { tx: -4, ty: 0, rot: 0 }, (t - 5) + 2); // long gap
  near(gap.tx, -4, 1e-12, 'long gap snaps');
});

check('articulationWeight: 1 above, 0 below, smooth and monotone in the band', () => {
  const band = { top: 600, bottom: 800 };
  assert.equal(articulationWeight(100, band), 1);
  assert.equal(articulationWeight(900, band), 0);
  let prev = 1;
  for (let y = 600; y <= 800; y += 4) {
    const w = articulationWeight(y, band);
    assert.ok(w <= prev + 1e-12 && w >= 0 && w <= 1);
    prev = w;
  }
  // zero slope at both ends (no visible kink where the neck meets head/torso)
  assert.ok(Math.abs(articulationWeight(600.5, band) - 1) < 1e-4);
  assert.ok(articulationWeight(799.5, band) < 1e-4);
  near(articulationWeight(700, band), 0.5, 1e-9);
});

check('computeArticulationBand: ordered, inside the canvas, null when degenerate', () => {
  const b = computeArticulationBand(600, 620, 180, 1000)!;
  assert.ok(b.top >= 620 && b.bottom > b.top && b.bottom <= 1000);
  assert.equal(computeArticulationBand(600, 990, 180, 1000), null);
});

check('hasOpaqueBackground distinguishes cutouts from photos', () => {
  const w = 64, h = 64;
  const opaque = new Uint8ClampedArray(w * h * 4).fill(255);
  const cut = new Uint8ClampedArray(w * h * 4); // fully transparent border
  assert.equal(hasOpaqueBackground(opaque, w, h), true);
  assert.equal(hasOpaqueBackground(cut, w, h), false);
  assert.equal(hasOpaqueBackground(null, w, h), false);
});

check('pivot equals the 3D path pivot (frontal, throat, rig neck, profile yaw, user override)', () => {
  const width = 1000, height = 1000;
  const le = { x: 400, y: 380 }, re = { x: 600, y: 380 };
  const chin = { x: 505, y: 620 };
  const mouthCenterX = 503;
  const throat = { x: 508, y: 700 };
  const eyeSpan = 200;
  // The contour builder only needs an (empty) landmark set; the pivot itself ignores it.
  const cg = { eyeSpan, autoEstYawDeg: 0, fullLm: {} } as never;
  const mk = (over: Record<string, unknown> = {}) => ({
    width, height, landmarks: { headSphere: undefined } as never, bodyRig: null, cg, chin, le,
    mouthCenterX, perspEnabled: false, perspYawDeg: 0, re, throat, ...over,
  });
  const cases: Array<[string, Record<string, unknown>, Record<string, unknown>]> = [
    ['frontal+throat', {}, {}],
    ['no throat', { throat: null }, { throat: null }],
    ['rig neck', { bodyRig: { anchors: { neck: { x: 520, y: 690 } } } }, { rigNeckX: 520 }],
    ['profile yaw', { perspEnabled: true, perspYawDeg: 30 }, { profileYawDeg: 30 }],
  ];
  for (const [name, frameOver, mine] of cases) {
    const ref = resolveRestingHeadSphereGeometry(mk(frameOver) as never);
    const got = computeArticulationPivot({
      width, height, le, re, chin, mouthCenterX,
      throat: (mine.throat === null ? null : throat), eyeSpan, ...(mine as object),
    });
    near(got.x, ref.sphere.pivotX, 1e-6, `${name} x`);
    near(got.y, ref.sphere.pivotY, 1e-6, `${name} y`);
    near(got.faceH, ref.faceHHead, 1e-9, `${name} faceH`);
  }
  const o = computeArticulationPivot({ width, height, le, re, chin, mouthCenterX, eyeSpan, pivotXOverride: 400, pivotYOverride: 700 });
  near(o.x, 400); near(o.y, 700);
});

console.log(`\n${passed} checks passed`);
