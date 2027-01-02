import { test } from 'node:test';
import assert from 'node:assert/strict';
import { findHeadBox } from './backShell.ts';

test('findHeadBox stops at the neck and ignores the shoulders', () => {
  const w = 200, h = 300, fg = new Uint8Array(w * h);
  const fill = (x0: number, x1: number, y0: number, y1: number) => {
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) fg[y * w + x] = 1;
  };
  fill(60, 140, 20, 120); // head
  fill(80, 120, 120, 150); // neck
  fill(10, 190, 150, 300); // shoulders
  const box = findHeadBox(fg, w, h)!;
  assert.deepEqual([box.x0, box.x1, box.y0], [60, 139, 20]);
  assert.ok(box.y1 >= 120 && box.y1 < 150);
});

import { shellGeometry, foregroundMask } from './backShell.ts';

// Synthetic patterned back photo: wide hair (bw>front), long below chin, with
// feature landmarks (bun top-right of centre, ear left) at known photo coords.
function patternedPhoto() {
  const W = 400, H = 480, fg = new Uint8Array(W * H);
  const box = { x0: 50, x1: 349, y0: 40, y1: 399 }; // 300 wide, 360 tall
  for (let y = box.y0; y <= box.y1; y++) for (let x = box.x0; x <= box.x1; x++) {
    const nx = (x - 199.5) / 150, ny = (y - 219.5) / 180;
    if (nx * nx + ny * ny <= 1) fg[y * W + x] = 1;
  }
  return { rgba: new Uint8ClampedArray(W * H * 4), width: W, height: H, fg, box };
}
function frontCore() {
  // Front silhouette narrower than back hair: rx=80, ry=110 around (360,360).
  const rim = Array.from({ length: 128 }, (_, a) => {
    const t = (a / 128) * Math.PI * 2;
    return 1 / Math.hypot(Math.cos(t) / 80, Math.sin(t) / 110);
  });
  return { rim, rimZ: rim.map(() => -20), cx: 360, cy: 360, rz: 90, size: 720 };
}

test('planar UV preserves photo feature proportions (similarity, no radial warp)', () => {
  const photo = patternedPhoto(), core = frontCore();
  const g = shellGeometry(core, photo);
  // Recover photo px for every vertex; mapping head->photo must be uniform scale:
  // |dPhoto| / |dHead| identical for horizontal and vertical neighbour pairs.
  const ratios: number[] = [];
  const stride = g.angles + 1;
  for (const [v1, v2] of [[10 * stride + 0, 10 * stride + 32], [10 * stride + 32, 10 * stride + 64],
    [5 * stride + 16, 20 * stride + 16], [8 * stride + 8, 24 * stride + 40]] as const) {
    const dh = Math.hypot(g.pos[v2 * 3] - g.pos[v1 * 3], g.pos[v2 * 3 + 1] - g.pos[v1 * 3 + 1]);
    const dp = Math.hypot((g.uvBack[v2 * 2] - g.uvBack[v1 * 2]) * photo.width,
      (g.uvBack[v2 * 2 + 1] - g.uvBack[v1 * 2 + 1]) * photo.height);
    ratios.push(dp / dh);
  }
  for (const r of ratios) assert.ok(Math.abs(r - ratios[0]) < 1e-6, `ratio ${r} vs ${ratios[0]}`);
  // Geometric-mean fit: mismatch split between width expansion and height.
  assert.ok(Math.abs(g.fitScale - Math.sqrt((300 / 160) * (360 / 220))) < 1e-9);
  // Centre vertex samples the box centre (feature at centre stays at centre).
  const c = g.rings * stride;
  assert.ok(Math.abs(g.uvBack[c * 2] * photo.width - 199.5) < 0.01);
  assert.ok(Math.abs(g.uvBack[c * 2 + 1] * photo.height - 219.5) < 0.01);
});

test('shell expands toward back silhouette: wide/long hair not clipped by front outline', () => {
  const photo = patternedPhoto(), core = frontCore();
  const g = shellGeometry(core, photo);
  const stride = g.angles + 1;
  const maxRadius = (angleIdx: number) => Math.max(...Array.from({ length: g.rings + 1 }, (_, k) => {
    const v = k * stride + angleIdx;
    return Math.hypot(g.pos[v * 3] - core.cx, g.pos[v * 3 + 1] - core.cy);
  }));
  // Side (angle 0): back hair wider than front rim 80 -> outline expands >5%.
  assert.ok(maxRadius(0) > 80 * 1.03, `side radius ${maxRadius(0)}`);
  // Foreground alpha cuts photo background (diagonal corner of the box).
  assert.ok(g.fgAlpha.some((a) => a < 0.2));
  assert.ok(g.fgAlpha.slice(0, 2 * stride).every((a) => a === 1)); // weld rings opaque
  // Every UV samples foreground (edge-extended), never photo background.
  for (let v = 0; v < g.uvBack.length / 2; v++) {
    const px = Math.round(g.uvBack[v * 2] * photo.width), py = Math.round(g.uvBack[v * 2 + 1] * photo.height);
    assert.equal(photo.fg[py * photo.width + px], 1, `vertex ${v} uv in background`);
  }
  // Weld ring k=0 still exactly on the front rim (no seam gap).
  const v0 = 0;
  assert.ok(Math.abs(Math.hypot(g.pos[v0] - core.cx, g.pos[v0 + 1] - core.cy) - core.rim[0]) < 1e-6);
  // Seam blend is gone beyond ring 2 (edge features not washed out).
  assert.ok(g.blend.slice(3 * stride).every((b) => b === 0));
});

test('align scale/shift moves features predictably', () => {
  const photo = patternedPhoto(), core = frontCore();
  const base = shellGeometry(core, photo);
  const zoom = shellGeometry(core, photo, { scale: 1.25, dx: 0.1, dy: -0.05 });
  const stride = base.angles + 1, v = 12 * stride + 20;
  // Zooming in samples a smaller photo span for the same head span.
  const span = (g: typeof base) => Math.hypot(
    (g.uvBack[(v + 20) * 2] - g.uvBack[v * 2]) * photo.width,
    (g.uvBack[(v + 20) * 2 + 1] - g.uvBack[v * 2 + 1]) * photo.height);
  assert.ok(Math.abs(span(zoom) / span(base) - 1 / 1.25) < 1e-6);
});

test('findHeadBox keeps long hair and wide lower rows', () => {
  const w = 200, h = 320, fg = new Uint8Array(w * h);
  const fill = (x0: number, x1: number, y0: number, y1: number) => {
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) fg[y * w + x] = 1;
  };
  fill(65, 135, 20, 110);   // skull 70 wide
  fill(55, 145, 110, 215);  // long hair 90 wide, no neck narrowing
  fill(10, 190, 215, 320);  // shoulders
  const box = findHeadBox(fg, w, h)!;
  assert.ok(box.y1 > 180 && box.y1 < 215, `y1=${box.y1} keeps hair, stops before shoulders`);
  assert.deepEqual([box.x0, box.x1], [55, 144]); // wide lower hair rows included
});

test('foregroundMask drops disconnected background noise', () => {
  const w = 100, h = 100, rgba = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < w * h; i++) { rgba.set([240, 240, 240, 255], i * 4); }
  const paint = (x0: number, x1: number, y0: number, y1: number) => {
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) rgba.set([30, 20, 15, 255], (y * w + x) * 4);
  };
  paint(35, 65, 20, 80); // head
  paint(85, 95, 5, 15);  // noise blob
  const fg = foregroundMask(rgba, w, h);
  assert.equal(fg[50 * w + 50], 1);
  assert.equal(fg[10 * w + 90], 0);
});

import { unifiedShellGeometry, meshTopologyStats } from './backShell.ts';

test('unified shell: bridge stitches front boundary to back rim, interior fill is watertight', () => {
  const photo = patternedPhoto(), core = frontCore();
  // Front mesh outer ring: narrower than the mask rim, in front of it (z=-5 vs rimZ=-20).
  const boundary = Array.from({ length: 72 }, (_, k) => {
    const t = (k / 72) * Math.PI * 2;
    const r = 1 / Math.hypot(Math.cos(t) / 68, Math.sin(t) / 96);
    return { x: core.cx + Math.cos(t) * r, y: core.cy + Math.sin(t) * r, z: -5 };
  });
  const g = unifiedShellGeometry(core, photo, { scale: 1, dx: 0, dy: 0 }, boundary);
  const stride = g.angles + 1;

  // Bridge ring 0 is coincident with the front boundary (angle 0 -> +x point).
  const b0 = g.bridgeStart;
  assert.ok(Math.abs(g.pos[b0 * 3] - (core.cx + 68)) < 1.5, `bridge front x ${g.pos[b0 * 3]}`);
  assert.ok(Math.abs(g.pos[b0 * 3 + 2] - -5) < 0.01);
  assert.equal(g.blend[b0], 1); // front texture at the stitch
  // Last bridge ring approaches the back rim and blends to back texture.
  const blast = g.bridgeStart + (g.bridgeRings - 1) * stride;
  assert.ok(g.blend[blast] < 0.2);
  assert.ok(g.pos[blast * 3] > core.cx + 72, 'bridge reaches toward rim radius 80');
  // Mid-band bulges outward beyond the straight lerp (side volume).
  const mid = g.bridgeStart + 3 * stride;
  const lerpX = core.cx + 68 + (80 - 68) * 0.5;
  assert.ok(g.pos[mid * 3] > lerpX, `mid bridge x ${g.pos[mid * 3]} > lerp ${lerpX}`);

  // Interior fill alone: closed manifold, no boundary/non-manifold edges.
  assert.equal(g.fillTopology.boundaryEdges, 0, JSON.stringify(g.fillTopology));
  assert.equal(g.fillTopology.nonManifoldEdges, 0);
  assert.ok(g.fill.slice(g.fillStart).every((f) => f === 1));
  assert.ok(g.fill.slice(0, g.fillStart).every((f) => f === 0));

  // Whole back assembly: only boundary edges are the front stitch ring
  // (128 edges shared with the front mesh), no other holes.
  assert.equal(g.topology.nonManifoldEdges, 0, JSON.stringify(g.topology));
  assert.equal(g.topology.boundaryEdges, g.angles, JSON.stringify(g.topology));

  // Back shell alone (old behaviour) had the full rim as boundary: the gap.
  const shellOnly = shellGeometry(core, photo);
  const old = meshTopologyStats(shellOnly.pos, shellOnly.index);
  assert.ok(old.boundaryEdges >= g.angles, `old boundary ${old.boundaryEdges}`);
});
