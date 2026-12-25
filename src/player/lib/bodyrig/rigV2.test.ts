// RigV2 contour mesh / geodesic weights / DQ skinning tests (npx tsx this file).
import assert from 'node:assert';
import {
  buildContourArmMesh, deformDualQuaternion, relaxDeformed, countFlipped,
  rigHealthCheck, applyWeightOverrides, type ContourMeshOptions,
} from './rigV2';

let passed = 0;
const check = (name: string, fn: () => void) => { fn(); passed++; console.log(`ok - ${name}`); };

const W = 400, H = 520;
const mask = new Uint8ClampedArray(W * H);
for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
  if (x > 105 && x < 160 && y > 90 && y < 450) mask[y * W + x] = 255;
}
const opts: ContourMeshOptions = {
  shoulder: { x: 150, y: 110 }, elbow: { x: 128, y: 260 },
  wrist: { x: 122, y: 390 }, tip: { x: 120, y: 445 },
  rUpper: 26, rFore: 22, rHand: 24, chestX: 235,
  torsoPoly: [{ x: 170, y: 70 }, { x: 310, y: 70 }, { x: 320, y: 500 }, { x: 160, y: 500 }],
};
const mesh = buildContourArmMesh(mask, W, H, 0, 0, opts)!;
const bones = (s: number, e: number, w: number) => {
  const rot = (p: { x: number; y: number }, piv: { x: number; y: number }, a: number) => {
    const dx = p.x - piv.x, dy = p.y - piv.y, c = Math.cos(a), sn = Math.sin(a);
    return { x: piv.x + dx * c - dy * sn, y: piv.y + dx * sn + dy * c };
  };
  const eN = rot(opts.elbow, opts.shoulder, s);
  const w0 = rot(opts.wrist, opts.elbow, s + e);
  const wN = { x: w0.x + eN.x - opts.elbow.x, y: w0.y + eN.y - opts.elbow.y };
  return [
    { angle: 0, oldPivot: opts.shoulder, newPivot: opts.shoulder },
    { angle: s, oldPivot: opts.shoulder, newPivot: opts.shoulder },
    { angle: s + e, oldPivot: opts.elbow, newPivot: eN },
    { angle: s + e + w, oldPivot: opts.wrist, newPivot: wN },
  ];
};
const def = new Float32Array(mesh.vertexCount * 2);

check('contour mesh vertex count in 1000..2500', () => {
  assert.ok(mesh.vertexCount >= 1000 && mesh.vertexCount <= 2500, `${mesh.vertexCount}`);
});
check('weights normalized, max 4 bones', () => {
  for (let i = 0; i < mesh.vertexCount; i++) {
    const s = mesh.weights[i * 4] + mesh.weights[i * 4 + 1] + mesh.weights[i * 4 + 2] + mesh.weights[i * 4 + 3];
    assert.ok(Math.abs(s - 1) < 1e-4);
  }
});
check('rest pose is identity', () => {
  deformDualQuaternion(mesh.restCoords, mesh.weights, mesh.vertexCount, bones(0, 0, 0), def);
  let max = 0;
  for (let i = 0; i < def.length; i++) max = Math.max(max, Math.abs(def[i] - mesh.restCoords[i]));
  assert.ok(max < 1e-3, `${max}`);
});
check('raise 90deg: flipped near zero (legacy dropped 155/1111)', () => {
  deformDualQuaternion(mesh.restCoords, mesh.weights, mesh.vertexCount, bones(-Math.PI / 2, 0, 0), def);
  relaxDeformed(mesh.restCoords, def, mesh.indices, mesh.triangles, 3, mesh.weights);
  const flipped = countFlipped(mesh.restCoords, def, mesh.indices, mesh.triangles);
  assert.ok(flipped <= mesh.triangles.length * 0.002, `${flipped}/${mesh.triangles.length}`);
});
check('torso locked vertices do not move', () => {
  deformDualQuaternion(mesh.restCoords, mesh.weights, mesh.vertexCount, bones(-1.57, 0.5, 0), def);
  for (let i = 0; i < mesh.vertexCount; i++) {
    if (mesh.weights[i * 4] > 0.99) {
      assert.ok(Math.hypot(def[i * 2] - mesh.restCoords[i * 2], def[i * 2 + 1] - mesh.restCoords[i * 2 + 1]) < 0.5);
    }
  }
});
check('sparse override survives and shifts weight to torso', () => {
  const w = new Float32Array(mesh.weights);
  const before = w[1 * 4];
  applyWeightOverrides(w, mesh.restCoords, mesh.vertexCount,
    [{ x: mesh.restCoords[2], y: mesh.restCoords[3], radius: 80, mode: 'torso', strength: 1 }]);
  assert.ok(w[1 * 4] >= before);
});
check('health check poses have no holes (flipped small, torso drift <0.5px)', () => {
  for (const row of rigHealthCheck(mesh, opts)) {
    assert.ok(row.flipped <= 3, `${row.name} flipped ${row.flipped}`);
    assert.ok(row.torsoDriftPx < 0.5, `${row.name} drift ${row.torsoDriftPx}`);
  }
});
console.log(`${passed} passed`);
