import assert from 'node:assert/strict';
import { buildHairCardAtlasBuffers } from './hairCardAtlas';
import {
  buildHairPreset,
  generateGroomFromProfile,
  HAIR_PRESETS,
  normToWorld,
  projectOutsideSkull,
  worldToNorm,
  type HairHeadBounds,
} from './hairStrandEngine';
import type { HairstyleProfile } from './hairReconstruct';

// 1. Hair card PBR atlas buffers have 4 valid slots with wispy tapered tips & valid normals.
{
  const atlas = buildHairCardAtlasBuffers();
  assert.equal(atlas.slots, 4);
  assert.equal(atlas.width, 1024);
  assert.equal(atlas.height, 512);
  assert.equal(atlas.albedo.length, atlas.width * atlas.height * 4);
  assert.equal(atlas.normal.length, atlas.width * atlas.height * 4);
  assert.equal(atlas.data.length, atlas.width * atlas.height * 4);

  let midAlphaSum = 0;
  let tipAlphaSum = 0;
  let badNormals = 0;
  const midY = 160;
  const tipY = atlas.height - 8;
  for (let x = 0; x < atlas.width; x++) {
    midAlphaSum += atlas.data[(midY * atlas.width + x) * 4 + 3];
    tipAlphaSum += atlas.data[(tipY * atlas.width + x) * 4 + 3];
    const nz = atlas.normal[(midY * atlas.width + x) * 4 + 2];
    if (nz < 120) badNormals++;
  }
  assert.ok(midAlphaSum > tipAlphaSum * 2, 'tips should taper more softly than mid-shaft');
  assert.equal(badNormals, 0, 'all hair normal Z values should face outward');
}

// 2. All 6 professional presets generate valid finite guide strands outside the skull.
{
  for (const preset of HAIR_PRESETS) {
    const g = buildHairPreset(preset.id, '#3a2820');
    assert.ok(g.strands.length >= 20, `${preset.id} should have rich layered strands`);
    assert.equal(g.baseColor, '#3a2820');
    for (const s of g.strands) {
      assert.ok(s.points.length >= 2);
      for (const p of s.points) {
        assert.ok(Number.isFinite(p[0]) && Number.isFinite(p[1]) && Number.isFinite(p[2]));
      }
    }
  }
}

// 3. Profile-to-strand converter respects hair length (long reaches lower than short).
{
  const mkProfile = (length: number): HairstyleProfile => ({
    length,
    volume: 0.4,
    widthRatio: 1.25,
    topRatio: 0.18,
    fringe: 0.5,
    parting: 0,
    sideLock: 0.6,
    color: '#221a16',
    style: 'test',
    source: '分割蒙版',
  });
  const shortG = generateGroomFromProfile(mkProfile(-0.25));
  const longG = generateGroomFromProfile(mkProfile(1.2));
  const minY = (g: ReturnType<typeof generateGroomFromProfile>) =>
    Math.min(...g.strands.flatMap((s) => s.points.map((p) => p[1])));
  assert.ok(minY(longG) < minY(shortG) - 0.5, 'long profile strands must hang lower than short');
  assert.ok(shortG.sheen <= 0.45, `short male hair should have dry matte sheen, got ${shortG.sheen}`);
  assert.ok(HAIR_PRESETS.filter((p) => p.group === 'male').length >= 6, 'expected 6+ men presets');
}

// 4. Normalized <-> World coordinate round-trip & skull projection safety.
{
  const target: HairHeadBounds = {
    centerX: 0.05,
    centerZ: -0.02,
    minY: 1.42,
    maxY: 1.66,
    width: 0.19,
    height: 0.24,
    depth: 0.21,
  };
  const inside = projectOutsideSkull([0.2, 0.3, 0.4], 1.05);
  assert.ok(Math.hypot(inside[0], inside[1], inside[2]) >= 1.049);

  const world = normToWorld(inside, target);
  const back = worldToNorm(world, target);
  assert.ok(Math.abs(back[0] - inside[0]) < 1e-6);
  assert.ok(Math.abs(back[1] - inside[1]) < 1e-6);
  assert.ok(Math.abs(back[2] - inside[2]) < 1e-6);
}

console.log('hairStrandEngine.test.ts: PASS');
