import test from 'node:test';
import assert from 'node:assert/strict';
import {
  _lowerRevealScratch,
  computeLowerTeethExposure,
  computeLowerTeethExposureInto,
} from './mouthLowerReveal';

test('fully hides lower teeth for bilabial seal (M/B/P) and labiodental tuck (F/V)', () => {
  const mbp = computeLowerTeethExposure(0.02, 0, 0, 0.95, 0, 0);
  assert.equal(mbp.exposure, 0);
  assert.equal(mbp.lipCover, 1);

  const fv = computeLowerTeethExposure(0.18, 0.1, 0, 0, 0.9, 0.08);
  assert.equal(fv.exposure, 0);
  assert.equal(fv.lipCover, 1);
  assert.ok(fv.recessFrac > 0.5, `expected recessFrac > 0.5, got ${fv.recessFrac}`);
});

test('recedes lower teeth heavily behind tightly rounded OO/U while keeping a hint on O/OH', () => {
  const oo = computeLowerTeethExposure(0.28, -0.45, 0.95, 0, 0, 0.25);
  assert.ok(oo.exposure < 0.12, `expected OO < 0.12, got ${oo.exposure}`);

  const oh = computeLowerTeethExposure(0.58, -0.25, 0.72, 0, 0, 0.48);
  assert.ok(oh.exposure > 0.12 && oh.exposure < 0.45, `expected OH in (0.12, 0.45), got ${oh.exposure}`);
  assert.ok(oh.exposure > oo.exposure, 'expected OH > OO');
});

test('keeps lower incisal edge peeking subtly on flared SH/CH/ZH instead of wiping it out', () => {
  const sh = computeLowerTeethExposure(0.22, -0.05, 0.56, 0, 0, 0.12);
  assert.ok(sh.exposure > 0.35 && sh.exposure < 0.75, `expected SH in (0.35, 0.75), got ${sh.exposure}`);
});

test('prominently exposes crisp lower incisors on S/Z, EE/IY, and EH/AE', () => {
  const sz = computeLowerTeethExposure(0.16, 0.48, 0, 0, 0, 0.05);
  assert.ok(sz.exposure > 0.68, `expected S/Z > 0.68, got ${sz.exposure}`);
  assert.ok(sz.lightGain > 0.85, `expected S/Z lightGain > 0.85, got ${sz.lightGain}`);
  assert.ok(sz.upperShadowGain < 0.85, `expected S/Z upperShadowGain < 0.85, got ${sz.upperShadowGain}`);

  const ee = computeLowerTeethExposure(0.19, 0.65, 0, 0, 0, 0.10);
  assert.ok(ee.exposure > 0.72, `expected EE > 0.72, got ${ee.exposure}`);

  const eh = computeLowerTeethExposure(0.48, 0.42, 0, 0, 0, 0.35);
  assert.ok(eh.exposure > 0.78, `expected EH > 0.78, got ${eh.exposure}`);
});

test('frames lower arch naturally on AA/AH, T/D/N/L, and TH', () => {
  const aa = computeLowerTeethExposure(0.74, 0.04, 0.06, 0, 0, 0.65);
  assert.ok(aa.exposure > 0.68 && aa.exposure < 0.95, `expected AA in (0.68, 0.95), got ${aa.exposure}`);

  const dtnl = computeLowerTeethExposure(0.28, 0.14, 0.02, 0, 0, 0.18);
  assert.ok(dtnl.exposure > 0.42 && dtnl.exposure < 0.88, `expected T/D/N/L in (0.42, 0.88), got ${dtnl.exposure}`);

  const th = computeLowerTeethExposure(0.24, 0.16, 0.0, 0, 0, 0.16);
  assert.ok(th.exposure > 0.38 && th.exposure < 0.85, `expected TH in (0.38, 0.85), got ${th.exposure}`);
});

test('falls back cleanly when jawTeethGap is unset (-1) and handles extreme/NaN inputs', () => {
  const szLive = computeLowerTeethExposure(0.16, 0.48, 0, 0, 0, -1);
  assert.ok(szLive.exposure > 0.65, `expected live S/Z > 0.65, got ${szLive.exposure}`);

  const out = computeLowerTeethExposureInto(NaN, Infinity, -5, 2, -1, NaN, _lowerRevealScratch);
  assert.ok(Number.isFinite(out.exposure));
  assert.ok(Number.isFinite(out.lipCover));
  assert.ok(Number.isFinite(out.recessFrac));
  assert.ok(Number.isFinite(out.lightGain));
  assert.ok(Number.isFinite(out.upperShadowGain));
  assert.equal(out.exposure, 0);
  assert.equal(out.lipCover, 1);
});

test('increases monotonically with openness on unrounded neutral speech', () => {
  let prev = computeLowerTeethExposure(0.0, 0, 0, 0, 0, -1).exposure;
  for (let o = 0.05; o <= 0.85; o += 0.05) {
    const cur = computeLowerTeethExposure(o, 0, 0, 0, 0, -1).exposure;
    assert.ok(cur >= prev - 1e-6, `non-monotonic at o=${o}: ${cur} < ${prev}`);
    prev = cur;
  }
});

test('exposes lower incisors clearly on clenched biting (jawTeethGap=0) even with neutral spread', () => {
  const bite = computeLowerTeethExposure(0.24, 0, 0, 0, 0, 0);
  assert.ok(bite.exposure > 0.65, `expected clenched bite exposure > 0.65, got ${bite.exposure}`);
  const sealedBite = computeLowerTeethExposure(0.24, 0, 0, 0.95, 0, 0);
  assert.equal(sealedBite.exposure, 0);
});
