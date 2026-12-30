import assert from 'node:assert/strict';
import type { FaceLandmarks } from '../core/types';
import {
  buildExternalAiHairPrompt,
  compileParametricHair,
  createDefaultHairRecipe,
  exportHairJson,
  extractSkullGeometrySpec,
  HAIR_SCHEMA_ID,
  parseHairParamFile,
  sanitizeHairRecipe,
} from './parametricHair';

// 1. Sanitizer clamps extreme/malformed external AI values safely and records warnings.
{
  const { recipe, warnings } = sanitizeHairRecipe({
    meta: { name: '狂野AI测试' },
    palette: { baseColor: '#f80', sheen: 99, highlightMix: -5, saltPepper: 2 },
    shape: { baseStyle: 'unknown-style', parting: 'left', crownVolume: 10, waveAmplitude: 99, clumpDensity: 50 },
    bangs: { style: 'air', length: 5, density: 200 },
    sides: { leftLength: 99, rightLength: -99 },
    back: { length: 99, density: 500 },
    extras: [{ type: 'high-bun', volume: 9 }, { type: 'magic-wings' }],
  });
  assert.equal(recipe.schema, HAIR_SCHEMA_ID);
  assert.equal(recipe.palette.baseColor, '#ff8800');
  assert.equal(recipe.palette.sheen, 1.4);
  assert.equal(recipe.palette.highlightMix, 0);
  assert.equal(recipe.palette.saltPepper, 0.65);
  assert.equal(recipe.shape.baseStyle, 'textured-crop');
  assert.equal(recipe.shape.crownVolume, 0.38);
  assert.equal(recipe.shape.clumpDensity, 5);
  assert.equal(recipe.bangs.density, 18);
  assert.equal(recipe.back.length, 2.5);
  assert.equal(recipe.zones?.leftSide.length, 2.4);
  assert.equal(recipe.zones?.rightSide.length, -0.35);
  assert.equal(recipe.extras?.length, 1);
  assert.ok(warnings.length >= 2);
}

// 2. Skull geometry extraction produces accurate world dimensions, aspect ratios, and landmark anchors.
{
  const mockLandmarks = {
    leftEye: { x: 200, y: 240 },
    rightEye: { x: 310, y: 240 },
    noseTip: { x: 255, y: 315 },
    upperLip: { x: 255, y: 365 },
    chinBottom: { x: 255, y: 430 },
    faceTop: { x: 255, y: 110 },
  } as unknown as FaceLandmarks;
  const spec = extractSkullGeometrySpec(
    { centerX: 0, centerZ: 0, minY: 1.44, maxY: 1.68, width: 0.20, height: 0.24, depth: 0.22 },
    mockLandmarks,
  );
  assert.equal(spec.worldUnits.width, 0.2);
  assert.equal(spec.worldUnits.height, 0.24);
  assert.equal(spec.worldUnits.depth, 0.22);
  assert.equal(spec.aspectRatios.widthToHeight, 0.833);
  assert.equal(spec.safeClearanceMinRadius, 1.045);
  assert.ok(spec.normalizedAnchors.hairlineY > spec.normalizedAnchors.browY);
  assert.ok(spec.normalizedAnchors.browY > spec.normalizedAnchors.eyeY);
  assert.ok(spec.normalizedAnchors.eyeY > spec.normalizedAnchors.noseTipY);
  assert.ok(spec.normalizedAnchors.noseTipY > spec.normalizedAnchors.mouthY);
  assert.ok(spec.normalizedAnchors.mouthY > spec.normalizedAnchors.chinBottomY);
}

// 3. Parametric v2 compiler builds valid finite strands for every zone, style, highlight & extra attachment.
{
  const def = createDefaultHairRecipe('#33241c', 'male');
  def.finish = { mode: 'matte', rootAO: 0.75, strandContrast: 0.4 };
  def.fade = { type: 'high', blendHeight: 0.2, baseLength: 0.03 };
  def.zones!.top.sweepAzimuthDeg = 135;
  def.zones!.top.sweepPitch = 0.45;
  def.zones!.front.style = 'comma';
  def.zones!.front.commaCurve = 0.8;
  def.zones!.front.splitRatio = 0.4;
  def.palette.highlightStyle = 'money-piece';
  def.palette.highlightColor = '#b9935a';
  def.palette.highlightMix = 0.35;
  def.palette.saltPepper = 0.12;
  def.profileCurve = {
    lengthMultipliers: [1, 1.1, 0.9, 1.2, 1.4, 1.2, 0.9, 1.1],
    flareMultipliers: [1, 1.0, 1.05, 1.1, 1.2, 1.1, 1.05, 1.0],
  };
  def.extras = [
    { type: 'ponytail', length: 1.5 },
    { type: 'high-bun', volume: 1.1 },
    { type: 'man-bun', volume: 0.9 },
    { type: 'top-knot', volume: 0.85 },
    { type: 'twintails', length: 1.2 },
    { type: 'braid-left', length: 1.1 },
    { type: 'braid-right', length: 1.1 },
    { type: 'ahoge' },
  ];
  const groom = compileParametricHair(def);
  assert.ok(groom.strands.length > 80, `expected rich compiled strands, got ${groom.strands.length}`);
  assert.ok(groom.sheen <= 0.4, 'male matte default should keep sheen low');
  for (const s of groom.strands) {
    for (const p of s.points) {
      assert.ok(Number.isFinite(p[0]) && Number.isFinite(p[1]) && Number.isFinite(p[2]));
    }
  }

  // Test wolf-cut, hime-cut, and inner highlights compile cleanly.
  const hime = createDefaultHairRecipe('#1f1916', 'female');
  hime.shape.baseStyle = 'hime-cut';
  hime.palette.highlightStyle = 'inner';
  hime.palette.highlightColor = '#6b8afd';
  hime.palette.highlightMix = 0.4;
  assert.ok(compileParametricHair(hime).strands.length > 50);

  const wolf = createDefaultHairRecipe('#2a201b', 'unisex');
  wolf.shape.baseStyle = 'wolf-cut';
  assert.ok(compileParametricHair(wolf).strands.length > 50);
}

// 4. Backwards-compatible v1 markdown code-fence + trailing-comma AI output parses cleanly & upgrades to v2.
{
  const fenced = [
    '好的，根据照片我为你生成了发型参数：',
    '```json',
    '{',
    '  "schema": "avatar3d.hair.v1",',
    '  "meta": { "name": "法式波波头", },',
    '  "palette": { "baseColor": "#2c1f1a", "sheen": 0.42, },',
    '  "shape": { "baseStyle": "bob", "parting": "center", "endCurl": -0.22, },',
    '  "bangs": { "style": "air", "length": 0.55, },',
    '  "sides": { "leftLength": 0.45, "rightLength": 0.45, },',
    '  "back": { "length": 0.20, },',
    '}',
    '```',
  ].join('\n');

  const parsed = parseHairParamFile(fenced);
  assert.equal(parsed.kind, 'parametric');
  assert.equal(parsed.recipe?.schema, HAIR_SCHEMA_ID);
  assert.equal(parsed.recipe?.meta?.name, '法式波波头');
  assert.equal(parsed.recipe?.shape.baseStyle, 'bob');
  assert.equal(parsed.recipe?.zones?.front.style, 'air');
  assert.equal(parsed.recipe?.zones?.back.length, 0.2);

  // Round-trip parametric export (v2)
  const exportedParam = exportHairJson(parsed.groom, parsed.recipe);
  const reParsed = parseHairParamFile(exportedParam);
  assert.equal(reParsed.kind, 'parametric');
  assert.equal(reParsed.recipe?.schema, HAIR_SCHEMA_ID);
  assert.equal(reParsed.groom.strands.length, parsed.groom.strands.length);

  // Round-trip raw groom export
  const exportedGroom = exportHairJson(parsed.groom, null);
  const reParsedGroom = parseHairParamFile(exportedGroom);
  assert.equal(reParsedGroom.kind, 'groom');
  assert.equal(reParsedGroom.groom.strands.length, parsed.groom.strands.length);
}

// 5. External AI prompt embeds live skull geometry, v2 schema ID, and lip-sync/no-distortion constraints.
{
  const skull = extractSkullGeometrySpec(
    { centerX: 0, centerZ: 0, minY: 1.4, maxY: 1.66, width: 0.195, height: 0.26, depth: 0.208 },
    null,
  );
  const prompt = buildExternalAiHairPrompt(skull);
  assert.ok(prompt.includes('avatar3d.hair.v2'));
  assert.ok(prompt.includes('0.195'));
  assert.ok(prompt.includes('0.26'));
  assert.ok(prompt.includes('0.208'));
  assert.ok(prompt.includes('safeClearanceMinRadius'));
  assert.ok(prompt.includes('口型同步'));
  assert.ok(prompt.includes('畸变'));
}

console.log('parametricHair.test.ts: PASS');
