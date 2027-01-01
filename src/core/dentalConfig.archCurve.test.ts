import assert from 'node:assert/strict';
import test from 'node:test';
import {
  ARCH_CURVE_PRESETS,
  DEFAULT_ARCH_CURVE_CONFIG,
  clampArchCurveConfig,
  clampDentalArchConfig,
  computeDentalConfigHash,
  createDefaultDentalConfig,
  evalArchDepthRatio,
  getArchCurveConfigFast,
  isArchCurveDefault,
} from './dentalConfig';

test('evalArchDepthRatio preserves exact cosine identity at archPower = 0 and shapes square/tapered curves', () => {
  for (const phi of [0, 0.25, 0.55, 0.9, 1.34]) {
    assert.ok(
      Math.abs(evalArchDepthRatio(phi, 0) - (1 - Math.cos(phi))) < 1e-12,
      `identity mismatch at phi=${phi}`
    );
  }
  const midPhi = 0.65;
  const natural = evalArchDepthRatio(midPhi, 0);
  const square = evalArchDepthRatio(midPhi, -0.5);
  const tapered = evalArchDepthRatio(midPhi, 0.5);
  assert.ok(square < natural, 'negative archPower yields flatter/square anterior depth');
  assert.ok(tapered > natural, 'positive archPower yields deeper/tapered anterior V-arch');
  assert.equal(evalArchDepthRatio(0, -0.5), 0);
  assert.equal(evalArchDepthRatio(0, 0.5), 0);
});

test('clampArchCurveConfig clamps out-of-range and non-finite inputs cleanly', () => {
  const clamped = clampArchCurveConfig({
    widthScale: 9,
    depthScale: -1,
    curveSpan: Number.NaN,
    smileCurveY: 10,
    depthLift: -5,
    archPower: 2,
    offsetY: -3,
    pitchTilt: 5,
    spacingScale: 0.1,
  });
  assert.equal(clamped.widthScale, 1.45);
  assert.equal(clamped.depthScale, 0.30);
  assert.equal(clamped.curveSpan, DEFAULT_ARCH_CURVE_CONFIG.curveSpan);
  assert.equal(clamped.smileCurveY, 2.0);
  assert.equal(clamped.depthLift, 0.0);
  assert.equal(clamped.archPower, 0.80);
  assert.equal(clamped.offsetY, -0.80);
  assert.equal(clamped.pitchTilt, 1.0);
  assert.equal(clamped.spacingScale, 0.55);
  assert.equal(isArchCurveDefault(DEFAULT_ARCH_CURVE_CONFIG), true);
  assert.equal(isArchCurveDefault(clamped), false);
});

test('getArchCurveConfigFast respects linked vs independent upper/lower curves', () => {
  const base = createDefaultDentalConfig('lips');
  assert.equal(getArchCurveConfigFast(base, 'upper'), DEFAULT_ARCH_CURVE_CONFIG);
  assert.equal(getArchCurveConfigFast(base, 'lower'), DEFAULT_ARCH_CURVE_CONFIG);

  const smilePreset = ARCH_CURVE_PRESETS.find((p) => p.id === 'smile-arc')!.curve;
  const flatPreset = ARCH_CURVE_PRESETS.find((p) => p.id === 'flat')!.curve;

  const linked = { ...base, archLinked: true, upperArchCurve: smilePreset, lowerArchCurve: flatPreset };
  assert.deepEqual(getArchCurveConfigFast(linked, 'upper'), smilePreset);
  assert.deepEqual(getArchCurveConfigFast(linked, 'lower'), smilePreset);

  const unlinked = { ...base, archLinked: false, upperArchCurve: smilePreset, lowerArchCurve: flatPreset };
  assert.deepEqual(getArchCurveConfigFast(unlinked, 'upper'), smilePreset);
  assert.deepEqual(getArchCurveConfigFast(unlinked, 'lower'), flatPreset);
});

test('clampDentalArchConfig omits default curves and preserves non-default curves', () => {
  const base = createDefaultDentalConfig('lips');
  const withDefaults = clampDentalArchConfig(
    {
      ...base,
      archLinked: true,
      upperArchCurve: { ...DEFAULT_ARCH_CURVE_CONFIG },
      lowerArchCurve: { ...DEFAULT_ARCH_CURVE_CONFIG },
    },
    'lips'
  );
  assert.equal(withDefaults.upperArchCurve, undefined);
  assert.equal(withDefaults.lowerArchCurve, undefined);

  const customCurve = { ...DEFAULT_ARCH_CURVE_CONFIG, widthScale: 1.18, smileCurveY: 1.5 };
  const withCustom = clampDentalArchConfig(
    {
      ...base,
      archLinked: false,
      upperArchCurve: customCurve,
      lowerArchCurve: { ...DEFAULT_ARCH_CURVE_CONFIG, depthScale: 0.72 },
    },
    'lips'
  );
  assert.equal(withCustom.archLinked, false);
  assert.equal(withCustom.upperArchCurve?.widthScale, 1.18);
  assert.equal(withCustom.lowerArchCurve?.depthScale, 0.72);
});

test('computeDentalConfigHash changes on archLinked and arch curve edits while staying stable for defaults', () => {
  const base = createDefaultDentalConfig('lips');
  const baseHash = computeDentalConfigHash(base);
  const explicitDefaultHash = computeDentalConfigHash({
    ...base,
    archLinked: true,
    upperArchCurve: { ...DEFAULT_ARCH_CURVE_CONFIG },
  });
  assert.equal(baseHash, explicitDefaultHash);

  const changedWidthHash = computeDentalConfigHash({
    ...base,
    upperArchCurve: { ...DEFAULT_ARCH_CURVE_CONFIG, widthScale: 1.12 },
  });
  assert.notEqual(baseHash, changedWidthHash);

  const unlinkedHash = computeDentalConfigHash({
    ...base,
    archLinked: false,
  });
  assert.notEqual(baseHash, unlinkedHash);

  const lowerEditedHash = computeDentalConfigHash({
    ...base,
    archLinked: false,
    lowerArchCurve: { ...DEFAULT_ARCH_CURVE_CONFIG, spacingScale: 0.85 },
  });
  assert.notEqual(unlinkedHash, lowerEditedHash);

  // When linked, lowerArchCurve is ignored so hash stays identical
  const linkedIgnoredLowerHash = computeDentalConfigHash({
    ...base,
    archLinked: true,
    lowerArchCurve: { ...DEFAULT_ARCH_CURVE_CONFIG, spacingScale: 0.85 },
  });
  assert.equal(baseHash, linkedIgnoredLowerHash);
});

import {
  symmetrizeToothRow,
  alignAndSymmetrizeDentalArches,
  getBaseToothWeights,
} from './dentalConfig';

test('symmetrizeToothRow mirrors left half to right half with negated offsetX and tiltDeg', () => {
  const base = createDefaultDentalConfig('lips');
  const skewed = base.upper.map((t, i) =>
    i === 1
      ? { ...t, type: 'fang' as const, heightScale: 1.6, offsetX: -0.15, tiltDeg: -8, offsetZ: 0.2 }
      : i === 6
        ? { ...t, type: 'normal' as const, heightScale: 0.9, offsetX: 0.25, tiltDeg: 14, offsetZ: 0.0 }
        : t
  );
  const sym = symmetrizeToothRow(skewed);
  assert.equal(sym.length, 8);
  assert.equal(sym[6].type, 'fang');
  assert.equal(sym[6].heightScale, 1.6);
  assert.equal(sym[6].offsetX, 0.15);
  assert.equal(sym[6].tiltDeg, 8);
  assert.equal(sym[6].offsetZ, 0.2);

  // Odd row center tooth gets centered X and 0 tilt
  const oddRow = [
    ...skewed.slice(0, 4),
    { ...skewed[4], offsetX: 0.12, tiltDeg: -5 },
    ...skewed.slice(4, 8),
  ];
  const symOdd = symmetrizeToothRow(oddRow);
  assert.equal(symOdd.length, 9);
  assert.equal(symOdd[4].id, 'M1');
  assert.equal(symOdd[4].offsetX, 0);
  assert.equal(symOdd[4].tiltDeg, 0);
});

test('alignAndSymmetrizeDentalArches equalizes count, bilateral symmetry, angular slot proportions, and linked arch curve', () => {
  const base = createDefaultDentalConfig('lips');
  const skewed = {
    ...base,
    archLinked: false,
    upperArchCurve: { ...DEFAULT_ARCH_CURVE_CONFIG, widthScale: 1.15, smileCurveY: 1.4 },
    lowerArchCurve: { ...DEFAULT_ARCH_CURVE_CONFIG, widthScale: 0.85, smileCurveY: -0.4 },
    upper: base.upper.map((t, i) =>
      i === 2 ? { ...t, widthScale: 1.12, offsetX: -0.1, tiltDeg: -6, offsetZ: 0.15 } : t
    ),
    lower: base.lower.slice(0, 6),
  };

  const aligned = alignAndSymmetrizeDentalArches(skewed, 'upper', 'lips');
  assert.equal(aligned.upper.length, 8);
  assert.equal(aligned.lower.length, 8);
  assert.equal(aligned.archLinked, true);
  assert.deepEqual(aligned.upperArchCurve, skewed.upperArchCurve);
  assert.equal(aligned.lowerArchCurve, undefined);

  const neg = (v: number) => (v === 0 ? 0 : -v);
  // Both rows strictly bilateral-symmetric
  for (let i = 0; i < 4; i++) {
    const uL = aligned.upper[i];
    const uR = aligned.upper[7 - i];
    assert.equal(uR.offsetX, neg(uL.offsetX));
    assert.equal(uR.tiltDeg, neg(uL.tiltDeg));
    const lL = aligned.lower[i];
    const lR = aligned.lower[7 - i];
    assert.equal(lR.offsetX, neg(lL.offsetX));
    assert.equal(lR.tiltDeg, neg(lL.tiltDeg));
  }

  // Opposite row copies X/Z alignment and opposes root-pivoted tilt
  assert.equal(aligned.lower[2].offsetX, aligned.upper[2].offsetX);
  assert.equal(aligned.lower[2].offsetZ, aligned.upper[2].offsetZ);
  assert.equal(aligned.lower[2].tiltDeg, neg(aligned.upper[2].tiltDeg));

  // Normalized effective angular weights align incisors between upper & lower in lips style
  const uW = getBaseToothWeights('upper', 'lips');
  const lW = getBaseToothWeights('lower', 'lips');
  const uIdx = Math.round((3 / 7) * (uW.length - 1));
  const lIdx = Math.round((3 / 7) * (lW.length - 1));
  const effU = uW[uIdx] * aligned.upper[3].widthScale;
  const effL = lW[lIdx] * aligned.lower[3].widthScale;
  assert.ok(Math.abs(effU - effL) < 0.05, `expected aligned angular widths, got ${effU} vs ${effL}`);
});

test('clampDentalArchConfig and computeDentalConfigHash handle toothRelief cleanly', () => {
  const def = createDefaultDentalConfig('lips');
  const clampedDefault = clampDentalArchConfig({ ...def, toothRelief: 1.0 }, 'lips');
  assert.equal(clampedDefault.toothRelief, undefined);

  const clampedHi = clampDentalArchConfig({ ...def, toothRelief: 4.5 }, 'lips');
  assert.equal(clampedHi.toothRelief, 1.8);

  const clampedFlat = clampDentalArchConfig({ ...def, toothRelief: -1.0 }, 'lips');
  assert.equal(clampedFlat.toothRelief, 0);

  assert.notEqual(
    computeDentalConfigHash(clampedDefault),
    computeDentalConfigHash(clampedHi)
  );
  assert.notEqual(
    computeDentalConfigHash(clampedDefault),
    computeDentalConfigHash(clampedFlat)
  );
});
