import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildOral3D, clampOral3D, DEFAULT_ORAL_3D, lowerIncisorY } from './oral3d.ts';
import { clampDentalArchConfig, computeDentalConfigHash } from './dentalConfig.ts';

  test('clamp defaults old profiles to full off and bounds sliders', () => {
    assert.equal(clampOral3D(undefined).full, false);
    const c = clampOral3D({ full: true, toothSize: 9, gumColor: 'red', teeth: false });
    assert.equal(c.full, true);
    assert.equal(c.toothSize, 1.3);
    assert.equal(c.gumColor, DEFAULT_ORAL_3D.gumColor);
    assert.equal(c.teeth, false);
  });
  test('builds teeth, gums and cavity meshes with finite geometry', () => {
    const meshes = buildOral3D({ ...DEFAULT_ORAL_3D, full: true }, 0.5);
    const kinds = meshes.map((m) => m.kind);
    assert.ok(kinds.includes('teeth-upper'));
    assert.ok(kinds.includes('teeth-lower'));
    assert.ok(kinds.includes('gum-upper'));
    assert.ok(kinds.includes('gum-lower'));
    assert.ok(kinds.includes('palate'));
    assert.ok(kinds.includes('throat'));
    for (const m of meshes) {
      assert.ok(m.indices.length > 0);
      for (const v of m.vertices) assert.ok(Number.isFinite(v));
      const n = m.vertices.length / 8;
      for (const i of m.indices) assert.ok(i < n);
    }
  });
  test('sub-toggles remove their meshes', () => {
    const meshes = buildOral3D({ ...DEFAULT_ORAL_3D, full: true, teeth: false, cavity: false }, 0);
    assert.ok(meshes.every((m) => m.kind.startsWith('gum')));
  });
  test('jaw opening lowers the lower incisors monotonically', () => {
    const ys = [0, 0.25, 0.5, 0.75, 1].map((j) => lowerIncisorY(DEFAULT_ORAL_3D, j));
    for (let i = 1; i < ys.length; i++) assert.ok(ys[i] < ys[i - 1]);
  });
  test('oral3d survives dental clamp and changes the hash', () => {
    const base = clampDentalArchConfig({});
    const withOral = clampDentalArchConfig({ oral3d: { full: true, toothSize: 1.2 } });
    assert.equal(withOral.oral3d?.full, true);
    assert.equal(withOral.oral3d?.toothSize, 1.2);
    assert.notEqual(computeDentalConfigHash(withOral), computeDentalConfigHash(base));
  });
