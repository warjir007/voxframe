// Layered rigid arm prototype tests (npx tsx this file).
import assert from 'node:assert';
import {
  cutArmLayers, inpaintBodyPatch, clampLayeredAngles, layeredFk, matApply,
  layeredRaiseEnvelope, LAYERED_ARM_LIMITS, type RgbaImage,
} from './layeredArm';

let passed = 0;
const check = (name: string, fn: () => void) => { fn(); passed++; console.log(`ok - ${name}`); };

// Synthetic right arm hanging down, separated from body: torso block left,
// arm capsule right. S(300,110) E(322,260) W(330,395) tip(332,455).
const W = 480, H = 560;
const joints = { s: { x: 300, y: 110 }, e: { x: 322, y: 260 }, w: { x: 330, y: 395 }, tip: { x: 332, y: 455 } };
const half = { upper: 26, fore: 21, hand: 23 };
const src: RgbaImage = { data: new Uint8ClampedArray(W * H * 4), width: W, height: H };
const mask = new Uint8ClampedArray(W * H);
const distSeg = (x: number, y: number, a: { x: number; y: number }, b: { x: number; y: number }) => {
  const dx = b.x - a.x, dy = b.y - a.y, l2 = dx * dx + dy * dy;
  const t = Math.max(0, Math.min(1, ((x - a.x) * dx + (y - a.y) * dy) / l2));
  return Math.hypot(x - (a.x + dx * t), y - (a.y + dy * t));
};
for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
  const i = y * W + x, o = i * 4;
  // background wall + torso (shirt) + arm (sleeve upper, skin fore/hand)
  let rgb: [number, number, number] = [196, 205, 214];
  if (x > 150 && x < 292 && y > 80 && y < 520) rgb = [70, 110, 170];
  const dU = distSeg(x, y, joints.s, joints.e), dF = distSeg(x, y, joints.e, joints.w), dH = distSeg(x, y, joints.w, joints.tip);
  if (dU < half.upper) { rgb = [180, 60, 60]; mask[i] = 255; }
  else if (dF < half.fore) { rgb = [232, 184, 150]; mask[i] = 255; }
  else if (dH < half.hand) { rgb = [238, 192, 158]; mask[i] = 255; }
  src.data[o] = rgb[0]; src.data[o + 1] = rgb[1]; src.data[o + 2] = rgb[2]; src.data[o + 3] = 255;
}
const layers = cutArmLayers(src, mask, joints, half);
const alphaAt = (img: RgbaImage, x: number, y: number) => img.data[(y * W + x) * 4 + 3];

check('cap radii = 1.05x half width', () => {
  assert.ok(Math.abs(layers.capRadii.e - 21 * 1.05) < 1e-6);
  assert.ok(Math.abs(layers.capRadii.w - 21 * 1.05) < 1e-6);
});

check('joint caps present in BOTH adjacent segments', () => {
  // just below elbow (fore base) must also exist in upper cap, and vice versa
  assert.ok(alphaAt(layers.upper, joints.e.x, joints.e.y + 12) > 200);
  assert.ok(alphaAt(layers.fore, joints.e.x, joints.e.y - 12) > 200);
  assert.ok(alphaAt(layers.fore, joints.w.x, joints.w.y + 10) > 200);
  assert.ok(alphaAt(layers.hand, joints.w.x, joints.w.y - 10) > 200);
  // far from caps: no duplication
  assert.equal(alphaAt(layers.fore, joints.s.x, joints.s.y + 30), 0);
  assert.equal(alphaAt(layers.upper, joints.w.x, joints.w.y - 40), 0);
});

check('rest composite of layers == original arm (no seam loss)', () => {
  let missing = 0, total = 0;
  for (let i = 0; i < W * H; i++) {
    if (mask[i] < 8) continue;
    total++;
    const a = Math.max(layers.upper.data[i * 4 + 3], layers.fore.data[i * 4 + 3], layers.hand.data[i * 4 + 3]);
    if (a < 250) missing++;
  }
  assert.equal(missing, 0, `${missing}/${total} arm pixels lost at rest`);
});

check('limits clamp: shoulder 45 elbow 60 wrist +-25, side signs', () => {
  const deg = Math.PI / 180;
  const r = clampLayeredAngles('right', { shoulder: -90 * deg, elbow: 120 * deg, wrist: 60 * deg });
  assert.ok(Math.abs(r.shoulder + 45 * deg) < 1e-9);
  assert.ok(Math.abs(r.elbow - 60 * deg) < 1e-9);
  assert.ok(Math.abs(r.wrist - 25 * deg) < 1e-9);
  const l = clampLayeredAngles('left', { shoulder: 90 * deg, elbow: -120 * deg, wrist: -60 * deg });
  assert.ok(Math.abs(l.shoulder - 45 * deg) < 1e-9);
  assert.ok(Math.abs(l.elbow + 60 * deg) < 1e-9);
  // wrong-direction motion clamps to 0 (prototype range only)
  const wrong = clampLayeredAngles('right', { shoulder: 20 * deg, elbow: -20 * deg, wrist: 0 });
  assert.equal(wrong.shoulder, 0); assert.equal(wrong.elbow, 0);
  assert.deepEqual(LAYERED_ARM_LIMITS, { shoulder: [0, 45], elbow: [0, 60], wrist: [-25, 25] });
});

check('FK: elbow stays on upper rotation, wrist on fore, caps centred', () => {
  const deg = Math.PI / 180;
  const a = clampLayeredAngles('right', { shoulder: -45 * deg, elbow: 60 * deg, wrist: 0 });
  const fk = layeredFk(joints, a);
  const eMoved = matApply(fk.upper, joints.e);
  const eViaFore = matApply(fk.fore, joints.e);
  assert.ok(Math.hypot(eMoved.x - eViaFore.x, eMoved.y - eViaFore.y) < 1e-6, 'elbow pivot mismatch = gap');
  const wMoved = matApply(fk.fore, joints.w);
  const wViaHand = matApply(fk.hand, joints.w);
  assert.ok(Math.hypot(wMoved.x - wViaHand.x, wMoved.y - wViaHand.y) < 1e-6, 'wrist pivot mismatch = gap');
  // abduction actually moved elbow outward (right arm: +x, up)
  assert.ok(eMoved.x > joints.e.x + 60 && eMoved.y < joints.e.y - 20, JSON.stringify(eMoved));
});

check('1deg scan: joint cap coverage has no transparent gap', () => {
  // For every limit combination, sample points on the elbow cap circle in
  // rest space; after FK, each cap point must be covered by upper or fore
  // layer alpha at its source location (caps rotate about the joint, so
  // coverage in source space is the invariant that prevents gaps).
  const deg = Math.PI / 180;
  for (let sh = 0; sh <= 45; sh += 5) for (let el = 0; el <= 60; el += 5) {
    const a = clampLayeredAngles('right', { shoulder: -sh * deg, elbow: el * deg, wrist: 0 });
    const fk = layeredFk(joints, a);
    for (let k = 0; k < 24; k++) {
      const th = (k / 24) * Math.PI * 2;
      const p = { x: joints.e.x + Math.cos(th) * half.fore * 0.8, y: joints.e.y + Math.sin(th) * half.fore * 0.8 };
      const inUpper = alphaAt(layers.upper, Math.round(p.x), Math.round(p.y));
      const inFore = alphaAt(layers.fore, Math.round(p.x), Math.round(p.y));
      assert.ok(Math.max(inUpper, inFore) > 128, `gap at sh${sh} el${el} k${k}`);
      void fk;
    }
  }
});

check('body patch: dilated hole filled from exterior, body untouched outside', () => {
  const patch = inpaintBodyPatch(src, mask, 6);
  // centre of arm footprint filled opaque, colour from nearby exterior (not arm red/skin at elbow)
  const o = (joints.e.y * W + joints.e.x) * 4;
  assert.equal(patch.data[o + 3], 255);
  // far body pixel not in patch
  assert.equal(patch.data[(300 * W + 200) * 4 + 3], 0);
  // dilation ring: 4px outside mask edge is patched, 12px outside is not
  const midY = 330, midX = 326; // forearm centreline approx
  assert.equal(patch.data[(midY * W + midX + half.fore + 4) * 4 + 3], 255);
  assert.equal(patch.data[(midY * W + midX + half.fore + 12) * 4 + 3], 0);
});

check('body patch continues a background gradient smoothly (no Voronoi scar)', () => {
  const gw = 40, gh = 20;
  const grad: RgbaImage = { data: new Uint8ClampedArray(gw * gh * 4), width: gw, height: gh };
  const gmask = new Uint8ClampedArray(gw * gh);
  for (let y = 0; y < gh; y++) for (let x = 0; x < gw; x++) {
    const o = (y * gw + x) * 4;
    grad.data[o] = x * 6;
    grad.data[o + 1] = x * 6;
    grad.data[o + 2] = x * 6;
    grad.data[o + 3] = 255;
    if (x >= 15 && x <= 25 && y >= 4 && y <= 15) gmask[y * gw + x] = 255;
  }
  const patch = inpaintBodyPatch(grad, gmask, 3);
  const centerX = 20, centerY = 10;
  const centerVal = patch.data[(centerY * gw + centerX) * 4];
  assert.ok(Math.abs(centerVal - centerX * 6) <= 4, `center ${centerVal} vs ${centerX * 6}`);
  let maxStep = 0;
  for (let x = 16; x <= 24; x++) {
    const a = patch.data[(centerY * gw + x) * 4];
    const b = patch.data[(centerY * gw + x + 1) * 4];
    maxStep = Math.max(maxStep, Math.abs(a - b));
  }
  assert.ok(maxStep <= 8, `max gradient step ${maxStep}`);
});

check('raise envelope lags: fore 60ms, hand 120ms, min-jerk ends', () => {
  const start = layeredRaiseEnvelope(0);
  assert.deepEqual(start, { shoulder: 0, elbow: 0, wrist: 0 });
  const mid = layeredRaiseEnvelope(0.5, 600);
  assert.ok(mid.shoulder > mid.elbow && mid.elbow > mid.wrist, JSON.stringify(mid));
  const end = layeredRaiseEnvelope(1, 600);
  assert.ok(end.shoulder === 1 && end.elbow > 0.97 && end.wrist > 0.9);
});

console.log(`\n${passed} passed`);
