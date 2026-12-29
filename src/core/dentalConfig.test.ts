import assert from 'node:assert/strict';
import {
  DEFAULT_GUM_SHAPE_CONFIG,
  clampDentalArchConfig,
  clampGumShapeConfig,
  computeDentalConfigHash,
  createDefaultDentalConfig,
  createDefaultGumShapeConfig,
  getGumShapeConfigFast,
} from './dentalConfig';
import type { GumShapeConfig } from './types';

// defaults keep offsetZ at 0 and gumConfig populated
{
  const cfg = createDefaultDentalConfig('lips');
  assert.equal(cfg.teethOffsetZ, 0);
  assert.equal(cfg.upper.every((t) => (t.offsetZ ?? 0) === 0), true);
  assert.equal(cfg.lower.every((t) => (t.offsetZ ?? 0) === 0), true);
  assert.deepEqual(cfg.gumConfig, DEFAULT_GUM_SHAPE_CONFIG);
}

// clamps arch teethOffsetZ, per-tooth offsetZ, and gumConfig bounds
{
  const base = createDefaultDentalConfig('lips');
  const clamped = clampDentalArchConfig(
    {
      ...base,
      teethOffsetZ: 99,
      upper: base.upper.map((t, i) => (i === 0 ? { ...t, offsetZ: -5 } : i === 1 ? { ...t, offsetZ: 5 } : t)),
      gumConfig: {
        show: false,
        heightScale: 10,
        papillaLength: -2,
        scallopDepth: 9,
        opacity: 2,
        sheenIntensity: -1,
        rootGlow: 8,
        frenulumStrength: -3,
        marginShadow: 7,
        vestibuleShadow: -0.5,
        stippleTexture: 4,
        offsetY: -9,
      },
    },
    'lips'
  );

  assert.equal(clamped.teethOffsetZ, 1.2);
  assert.equal(clamped.upper[0].offsetZ, -0.3);
  assert.equal(clamped.upper[1].offsetZ, 0.85);
  assert.deepEqual(clamped.gumConfig, {
    show: false,
    heightScale: 2.0,
    papillaLength: 0,
    scallopDepth: 2.0,
    opacity: 1.0,
    sheenIntensity: 0,
    rootGlow: 2.0,
    frenulumStrength: 0,
    marginShadow: 2.0,
    vestibuleShadow: 0,
    stippleTexture: 1.5,
    offsetY: -0.5,
  });
}

// getGumShapeConfigFast uses cached reference for zero-allocation rendering
{
  const cfg = createDefaultDentalConfig('lips');
  cfg.gumStyle = 'plump';
  cfg.gumConfig = undefined;
  const first = getGumShapeConfigFast(cfg);
  const second = getGumShapeConfigFast(cfg);
  assert.equal(first, second);
  assert.deepEqual(first, createDefaultGumShapeConfig('plump'));
}

// clampGumShapeConfig preserves style defaults on missing fields
{
  const min = clampGumShapeConfig({ heightScale: 0.9 }, 'minimal');
  assert.equal(min.heightScale, 0.9);
  assert.equal(min.opacity, 0.62);
  assert.equal(min.stippleTexture, 0);
}

// computeDentalConfigHash changes when teethOffsetZ, tooth offsetZ, or any gumConfig field changes
{
  const base = createDefaultDentalConfig('lips');
  const baseHash = computeDentalConfigHash(base);

  assert.notEqual(computeDentalConfigHash({ ...base, teethOffsetZ: 0.35 }), baseHash);

  const upperMoved = base.upper.map((t, i) => (i === 3 ? { ...t, offsetZ: 0.25 } : t));
  assert.notEqual(computeDentalConfigHash({ ...base, upper: upperMoved }), baseHash);

  const fields: Array<[keyof GumShapeConfig, GumShapeConfig[keyof GumShapeConfig]]> = [
    ['show', false],
    ['heightScale', 1.4],
    ['papillaLength', 0.4],
    ['scallopDepth', 1.6],
    ['opacity', 0.5],
    ['sheenIntensity', 0.2],
    ['rootGlow', 1.5],
    ['frenulumStrength', 0.2],
    ['marginShadow', 1.7],
    ['vestibuleShadow', 0.3],
    ['stippleTexture', 1.1],
    ['offsetY', 0.2],
  ];

  for (const [k, v] of fields) {
    const next = {
      ...base,
      gumConfig: { ...(base.gumConfig ?? DEFAULT_GUM_SHAPE_CONFIG), [k]: v },
    };
    assert.notEqual(computeDentalConfigHash(next), baseHash, `hash should change for gumConfig.${k}`);
  }
}

console.log('dentalConfig offsetZ & gumConfig checks passed');
