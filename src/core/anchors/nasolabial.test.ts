import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyNasolabialCheekMesh,
  clampNasolabialConfig,
  deriveNasolabialAnchors,
  nasolabialSpeechDrive,
  sanitizeNasolabialApple,
  sanitizeNasolabialPoints,
  DEFAULT_NASOLABIAL_CONFIG,
} from './nasolabial';
import { cloneLandmarks } from './core';
import { makeNasoAnchorPath, samplePerioralCreaseShade } from '../../player/lib/renderer/mouthSkin';
import type { FaceLandmarks } from '../types';

const lm: FaceLandmarks = {
  leftEye: { x: 420, y: 420 },
  rightEye: { x: 580, y: 420 },
  mouthLeft: { x: 430, y: 620 },
  mouthRight: { x: 570, y: 620 },
  upperLip: { x: 500, y: 600 },
  lowerLip: { x: 500, y: 645 },
  chinBottom: { x: 500, y: 720 },
};

test('auto-place: 5 pts per side, nose wing above/inner, corner lateral', () => {
  const { nasolabialLeft, nasolabialRight } = deriveNasolabialAnchors(lm);
  assert.equal(nasolabialLeft.length, 5);
  assert.equal(nasolabialRight.length, 5);
  // mouth width 140, centre (500, 622.5): top pt x=500-0.34*140=452.4, y=622.5-0.55*140=545.5
  assert.ok(Math.abs(nasolabialLeft[0].x - 452.4) < 0.2);
  assert.ok(Math.abs(nasolabialLeft[0].y - 545.5) < 0.2);
  assert.ok(Math.abs(nasolabialRight[4].x - (500 + 0.62 * 140)) < 0.2);
  // monotonic descent nose -> corner
  for (let i = 1; i < 5; i++) assert.ok(nasolabialLeft[i].y > nasolabialLeft[i - 1].y);
});

test('config defaults off (old profiles unchanged) and clamps', () => {
  assert.equal(DEFAULT_NASOLABIAL_CONFIG.enabled, false);
  assert.equal(clampNasolabialConfig(undefined).enabled, false);
  assert.equal(clampNasolabialConfig({ depth: 9 }).depth, 2);
  assert.equal(clampNasolabialConfig({ width: 0 }).width, 0.4);
});

test('drive: speech spread/open deepens, round relaxes, off = 0', () => {
  const cfg = { ...DEFAULT_NASOLABIAL_CONFIG, enabled: true };
  const rest = nasolabialSpeechDrive({ openness: 0, spread: 0, roundness: 0, config: cfg });
  const speech = nasolabialSpeechDrive({ openness: 0.4, spread: 0.6, roundness: 0, cheekLift: 0.5, config: cfg });
  const pucker = nasolabialSpeechDrive({ openness: 0.3, spread: -0.2, roundness: 0.9, config: cfg });
  assert.ok(rest > 0 && rest < 0.2, `rest faint ${rest}`);
  assert.ok(speech > rest * 3, `speech ${speech} >> rest ${rest}`);
  assert.ok(pucker < speech, 'round/pucker relaxes fold');
  assert.equal(nasolabialSpeechDrive({ openness: 1, spread: 1, roundness: 0, config: DEFAULT_NASOLABIAL_CONFIG }), 0);
  const deep = nasolabialSpeechDrive({ openness: 0.4, spread: 0.6, roundness: 0, config: { ...cfg, depth: 2 } });
  assert.ok(deep > speech, 'depth slider monotonic');
});

test('anchors persist through cloneLandmarks (profile autosave path)', () => {
  const { nasolabialLeft, nasolabialRight } = deriveNasolabialAnchors(lm);
  const cloned = cloneLandmarks({
    ...lm,
    nasolabialLeft,
    nasolabialRight,
    nasolabialConfig: { enabled: true, depth: 1.4, width: 1.2, sensitivity: 1.1, restDepth: 0.3 },
  });
  assert.deepEqual(cloned.nasolabialLeft, nasolabialLeft);
  assert.deepEqual(cloned.nasolabialRight, nasolabialRight);
  assert.equal(cloned.nasolabialConfig?.depth, 1.4);
  assert.deepEqual(sanitizeNasolabialPoints([{ x: 'a' }]), []);
});

test('anchored path shades along the dragged line, not the legacy line', () => {
  // Dragged fold far lateral: x 0.8 vertical line
  const path = makeNasoAnchorPath([
    { x: 0.8, y: -0.5 }, { x: 0.8, y: -0.25 }, { x: 0.8, y: 0 },
  ]);
  const onLine = samplePerioralCreaseShade(0.8, -0.25, 1, 0, 0, 1, path, 1);
  const offLine = samplePerioralCreaseShade(0.45, -0.25, 1, 0, 0, 1, path, 1);
  assert.ok(onLine < -0.03, `dark on anchored line ${onLine}`);
  assert.equal(offLine, 0);
  const wide = samplePerioralCreaseShade(0.85, -0.25, 1, 0, 0, 1, path, 2.2);
  const narrow = samplePerioralCreaseShade(0.85, -0.25, 1, 0, 0, 1, path, 0.4);
  assert.ok(wide < narrow, 'width slider widens shade');
});

test('apple-cheek anchors: derived below/outward of eyes, sanitize + clone', () => {
  const d = deriveNasolabialAnchors(lm);
  // mouth width 140, centre (500,622.5): apple x = eye.x -/+ 0.12*140, y = 622.5-0.52*140
  assert.ok(Math.abs(d.nasolabialAppleLeft.x - (420 - 16.8)) < 0.2, `${d.nasolabialAppleLeft.x}`);
  assert.ok(Math.abs(d.nasolabialAppleRight.x - (580 + 16.8)) < 0.2);
  assert.ok(Math.abs(d.nasolabialAppleLeft.y - (622.5 - 72.8)) < 0.2);
  // apple sits lateral of the fold top so the bulge clears the crease
  assert.ok(d.nasolabialAppleLeft.x < d.nasolabialLeft[0].x);
  assert.ok(d.nasolabialAppleRight.x > d.nasolabialRight[0].x);
  assert.equal(sanitizeNasolabialApple({ x: 'a', y: 1 }), undefined);
  assert.deepEqual(sanitizeNasolabialApple({ x: 403.24, y: 549.76 }), { x: 403.2, y: 549.8 });
  const cloned = cloneLandmarks({ ...lm, nasolabialAppleLeft: d.nasolabialAppleLeft, nasolabialAppleRight: { x: 1, y: Number.NaN } });
  assert.deepEqual(cloned.nasolabialAppleLeft, d.nasolabialAppleLeft);
  assert.equal(cloned.nasolabialAppleRight, undefined, 'invalid apple dropped, derive fallback applies');
});

test('cheek mesh: apple rises+brightens, fold tissue out/up, ridge cheek-side, off=0', () => {
  // Mouth-local px, mouthWidth 160: right fold x~80 vertical, apple x=110
  const fold = [{ x: 70, y: -80 }, { x: 82, y: -40 }, { x: 88, y: 0 }, { x: 92, y: 10 }];
  const apple = { x: 112, y: -78 };
  const ridgePt = { x: 82 + 160 * 0.13, y: -40 }; // cheek side of fold mid
  const targets = [apple, fold[1], ridgePt, { x: 82 - 160 * 0.13, y: -40 }];
  const mkGrid = () => ({
    count: targets.length,
    pin: [1, 1, 1, 1],
    vertex: (i: number): [number, number] => [targets[i].x, targets[i].y],
    dispU: new Float32Array(targets.length),
    dispV: new Float32Array(targets.length),
    shade: new Float32Array(targets.length),
  });
  const side = { fold, apple, out: 1 as const };
  const grid = mkGrid();
  applyNasolabialCheekMesh(grid, [side], 160, 0.9, 1);
  assert.ok(grid.dispV[0] < 0, `apple rises ${grid.dispV[0]}`);
  assert.ok(grid.shade[0] > 0, `apple brightens ${grid.shade[0]}`);
  assert.ok(grid.dispU[1] > 0, `fold tissue moves out ${grid.dispU[1]}`);
  assert.ok(grid.dispV[1] < 0, `fold tissue moves up ${grid.dispV[1]}`);
  assert.ok(grid.shade[1] < 0, `fold line shade small negative ${grid.shade[1]}`);
  assert.ok(grid.shade[1] > -0.05, 'mesh line shade must not double-darken crease writer');
  assert.ok(grid.shade[2] > grid.shade[3], `ridge only on cheek side ${grid.shade[2]} vs ${grid.shade[3]}`);
  // disabled / zero drive / pinned = untouched
  const off = mkGrid();
  applyNasolabialCheekMesh(off, [side], 160, 0, 1);
  assert.deepEqual([...off.dispV], [0, 0, 0, 0]);
  assert.deepEqual([...off.shade], [0, 0, 0, 0]);
  const pinned = mkGrid();
  pinned.pin = [0, 0, 0, 0];
  applyNasolabialCheekMesh(pinned, [side], 160, 0.9, 1);
  assert.deepEqual([...pinned.dispU], [0, 0, 0, 0]);
  // far-side gain attenuates
  const far = mkGrid();
  applyNasolabialCheekMesh(far, [{ ...side, gain: 0.25 }], 160, 0.9, 1);
  assert.ok(Math.abs(far.dispV[0]) < Math.abs(grid.dispV[0]) * 0.5, 'far gain attenuates');
});
