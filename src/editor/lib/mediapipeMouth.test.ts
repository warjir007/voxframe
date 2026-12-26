import test from 'node:test';
import assert from 'node:assert/strict';
import {
  extractMouthAnchorsFromRaw,
  applyMouthAnchorsToLandmarks,
  MOUTH_OUTER_UPPER_IDX,
  MOUTH_OUTER_LOWER_IDX,
  MOUTH_INNER_UPPER_IDX,
  MOUTH_INNER_LOWER_IDX,
} from './mediapipeHeadFit';
import { cloneLandmarks, resolveFullLandmarks } from '../../core/anchorStorage';
import type { FaceLandmarks } from '../../core/types';

type P = { x: number; y: number; z: number };
const pt = (x: number, y: number): P => ({ x: x / 1000, y: y / 1000, z: 0 });

function syntheticRaw(): P[] {
  const raw: P[] = Array.from({ length: 478 }, () => pt(500, 500));
  // Eyes (viewer left/right) for tilt axis.
  raw[33] = pt(380, 400); raw[133] = pt(440, 400); raw[468] = pt(410, 400);
  raw[263] = pt(620, 400); raw[362] = pt(560, 400); raw[473] = pt(590, 400);
  // Outer upper: corners (420,640)-(580,640), cupid peaks, mid (500,612)
  const ou: Record<number, [number, number]> = {
    61: [420, 640], 185: [438, 626], 40: [455, 618], 39: [470, 614], 37: [482, 610],
    0: [500, 616], 267: [518, 610], 269: [530, 614], 270: [545, 618], 409: [562, 626], 291: [580, 640],
  };
  const ol: Record<number, [number, number]> = {
    61: [420, 640], 146: [438, 654], 91: [455, 664], 181: [470, 670], 84: [482, 674],
    17: [500, 676], 314: [518, 674], 405: [530, 670], 321: [545, 664], 375: [562, 654], 291: [580, 640],
  };
  const iu: Record<number, [number, number]> = {
    78: [432, 640], 191: [448, 634], 80: [462, 631], 81: [476, 630], 82: [488, 630],
    13: [500, 631], 312: [512, 630], 311: [524, 630], 310: [538, 631], 415: [552, 634], 308: [568, 640],
  };
  const il: Record<number, [number, number]> = {
    78: [432, 640], 95: [448, 646], 88: [462, 649], 178: [476, 650], 87: [488, 650],
    14: [500, 649], 317: [512, 650], 402: [524, 650], 318: [538, 649], 324: [552, 646], 308: [568, 640],
  };
  for (const m of [ou, ol, iu, il]) {
    for (const [k, [x, y]] of Object.entries(m)) raw[Number(k)] = pt(x, y);
  }
  return raw;
}

test('mouth topology lists are complete 11-point contours', () => {
  for (const list of [MOUTH_OUTER_UPPER_IDX, MOUTH_OUTER_LOWER_IDX, MOUTH_INNER_UPPER_IDX, MOUTH_INNER_LOWER_IDX]) {
    assert.equal(list.length, 11);
    assert.equal(new Set(list).size, 11);
  }
});

test('extracts all 40 mouth anchors precisely, ordered left to right', () => {
  const m = extractMouthAnchorsFromRaw(syntheticRaw());
  assert.equal(m.anchorCount, 40);
  assert.deepEqual(m.mouthLeft, { x: 420, y: 640 });
  assert.deepEqual(m.mouthRight, { x: 580, y: 640 });
  assert.deepEqual(m.innerCornerLeft, { x: 432, y: 640 });
  assert.deepEqual(m.upperLip, { x: 500, y: 616 });
  assert.deepEqual(m.upperLipLeft, { x: 482, y: 610 }); // cupid peak
  assert.equal(m.upperLipExtra.length, 6);
  assert.equal(m.lowerLipExtra.length, 6);
  assert.equal(m.upperInnerLipExtra.length, 8);
  assert.equal(m.lowerInnerLipExtra.length, 8);
  for (const arr of [m.upperLipExtra, m.lowerLipExtra, m.upperInnerLipExtra, m.lowerInnerLipExtra]) {
    const xs = arr.map((p) => p.x);
    assert.deepEqual(xs, [...xs].sort((a, b) => a - b));
  }
  assert.deepEqual(m.qualityNotes, []);
});

test('mirrored photo still orders corners viewer-left first', () => {
  const raw = syntheticRaw().map((p) => ({ x: 1 - p.x, y: p.y, z: p.z }));
  const m = extractMouthAnchorsFromRaw(raw);
  assert.ok(m.mouthLeft.x < m.mouthRight.x);
  assert.ok(m.innerCornerLeft.x < m.innerCornerRight.x);
  assert.ok(m.upperLipLeft.x < m.upperLipRight.x);
});

test('apply + clone + resolve round-trips inner multi-anchors, other anchors untouched', () => {
  const base: FaceLandmarks = {
    leftEye: { x: 410, y: 400 }, rightEye: { x: 590, y: 400 },
    mouthLeft: { x: 1, y: 1 }, mouthRight: { x: 2, y: 2 },
    upperLip: { x: 3, y: 3 }, lowerLip: { x: 4, y: 4 },
    chinBottom: { x: 500, y: 760 },
  };
  const m = extractMouthAnchorsFromRaw(syntheticRaw());
  const applied = applyMouthAnchorsToLandmarks(base, m);
  assert.deepEqual(applied.leftEye, base.leftEye);
  assert.deepEqual(applied.chinBottom, base.chinBottom);
  const cloned = cloneLandmarks(applied);
  assert.equal(cloned.upperInnerLipExtra?.length, 8);
  assert.equal(cloned.lowerInnerLipExtra?.length, 8);
  const full = resolveFullLandmarks(cloned);
  assert.deepEqual(full.upperInnerLipExtra, m.upperInnerLipExtra);
  assert.deepEqual(full.lowerInnerLipExtra, m.lowerInnerLipExtra);
});

test('incomplete landmarks throw instead of baking garbage', () => {
  const raw = syntheticRaw();
  raw[61] = { x: NaN, y: 0.6, z: 0 };
  assert.throws(() => extractMouthAnchorsFromRaw(raw));
});
