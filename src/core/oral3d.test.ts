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

  test('upper palate/gum and lower floor/gum are connected, no floating arch', () => {
    // Min vertex distance between two mesh kinds; welded/overlapping
    // surfaces come within a vertex spacing, a floating arch leaves a gap.
    const minDist = (meshes: ReturnType<typeof buildOral3D>, a: string, b: string) => {
      const pa = meshes.filter((m) => m.kind === a).flatMap((m) => [...Array(m.vertices.length / 8)].map((_, i) => [m.vertices[i * 8], m.vertices[i * 8 + 1], m.vertices[i * 8 + 2]]));
      const pb = meshes.filter((m) => m.kind === b).flatMap((m) => [...Array(m.vertices.length / 8)].map((_, i) => [m.vertices[i * 8], m.vertices[i * 8 + 1], m.vertices[i * 8 + 2]]));
      let best = Infinity;
      for (const p of pa) for (const q of pb) {
        const d = Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
        if (d < best) best = d;
      }
      return best;
    };
    for (const jaw of [0, 0.5, 1]) {
      const meshes = buildOral3D({ ...DEFAULT_ORAL_3D, full: true }, jaw);
      assert.ok(minDist(meshes, 'palate', 'gum-upper') < 0.03, `palate-gum gap at jaw ${jaw}`);
      assert.ok(minDist(meshes, 'floor', 'gum-lower') < 0.03, `floor-gum gap at jaw ${jaw}`);
      assert.ok(minDist(meshes, 'teeth-upper', 'gum-upper') < 0.03, `upper teeth-gum gap at jaw ${jaw}`);
    }
    // Upper arch is fixed to the skull: identical geometry at any jaw openness.
    const closed = buildOral3D({ ...DEFAULT_ORAL_3D, full: true }, 0).find((m) => m.kind === 'gum-upper')!;
    const open = buildOral3D({ ...DEFAULT_ORAL_3D, full: true }, 1).find((m) => m.kind === 'gum-upper')!;
    assert.deepEqual([...open.vertices], [...closed.vertices]);
  });

  test('tooth width/height/length scale independently and clamp', () => {
    const c = clampOral3D({ toothWidth: 9, toothHeight: 0.1, toothLength: 1.4 });
    assert.equal(c.toothWidth, 1.5);
    assert.equal(c.toothHeight, 0.6);
    assert.equal(c.toothLength, 1.4);
    assert.equal(clampOral3D({}).toothWidth, 1);
    const extent = (cfg: typeof DEFAULT_ORAL_3D, axis: number) => {
      const m = buildOral3D({ ...cfg, full: true, gums: false, cavity: false }, 0)
        .find((x) => x.kind === 'teeth-upper')!;
      let lo = Infinity, hi = -Infinity;
      for (let i = axis; i < m.vertices.length; i += 8) { lo = Math.min(lo, m.vertices[i]); hi = Math.max(hi, m.vertices[i]); }
      return hi - lo;
    };
    const base = [0, 1, 2].map((a) => extent(DEFAULT_ORAL_3D, a));
    assert.ok(extent({ ...DEFAULT_ORAL_3D, toothWidth: 1.4 }, 0) > base[0] * 1.15, 'width widens arch');
    assert.ok(extent({ ...DEFAULT_ORAL_3D, toothHeight: 1.4 }, 1) > base[1] * 1.25, 'height raises crown');
    assert.ok(extent({ ...DEFAULT_ORAL_3D, toothLength: 1.4 }, 2) > base[2] * 1.02, 'length deepens teeth');
    // Height alone must not widen the arch.
    assert.ok(Math.abs(extent({ ...DEFAULT_ORAL_3D, toothHeight: 1.4 }, 0) - base[0]) < 1e-6);
  });
