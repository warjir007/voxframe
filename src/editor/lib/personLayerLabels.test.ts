// Unit tests for 512x512 single-label-map engine, 50-step delta undo,
// adaptive grid sizing (>=32px), SLIC superpixel edge snapping, dirty-rect
// compositing, and export hair edge matte refinement.
import assert from 'node:assert';
import {
  LABEL_SIZE,
  MAX_UNDO_STEPS,
  UNASSIGNED_LABEL,
  applyLabelIndicesWithDelta,
  buildRefinedLayerAlphasFromLabels,
  collectGridSegmentPixelIndices,
  collectSuperpixelStrokeIndices,
  computeAutoGridSize,
  computeComfortGridZoom,
  computeLabelStats,
  computePersonMaskFromLabels,
  computeSlicSuperpixels,
  createDeltaUndoState,
  fillUnassignedLabels,
  getNextFinerGridSize,
  gridCellKeyAtNorm,
  layerIdToLabel,
  mergeDeltaEntries,
  paintCompositeDirtyRect,
  pushDeltaEntry,
  deriveRefinedJointsFromLabels,
  stepRedo,
  stepUndo,
} from './personLayerLabels';

let passed = 0;
const check = (name: string, fn: () => void) => {
  fn();
  passed++;
  console.log(`ok - ${name}`);
};

check('auto grid size switches by zoom and guarantees >= 32px per cell on 320px phone', () => {
  assert.equal(computeAutoGridSize(320, 1, 32), 8);     // 320/8 = 40px >= 32
  assert.equal(computeAutoGridSize(320, 1.6, 32), 16);  // 512/16 = 32px >= 32
  assert.equal(computeAutoGridSize(320, 3.2, 32), 32);  // 1024/32 = 32px >= 32
  assert.equal(computeAutoGridSize(320, 6.4, 32), 64);  // 2048/64 = 32px >= 32
  assert.equal(computeAutoGridSize(280, 1, 32), 8);     // minimum safe grid 8x8
});

check('multi-size grid progression and comfort mobile zoom boost keep fine cells tappable', () => {
  assert.equal(getNextFinerGridSize(8), 16);
  assert.equal(getNextFinerGridSize(16), 32);
  assert.equal(getNextFinerGridSize(32), 64);
  assert.equal(getNextFinerGridSize(64), null);

  // 320px viewport: 8x8 needs no extra zoom; 16/32/64 gently boost zoom to keep cells >= 28px
  assert.equal(computeComfortGridZoom(320, 1, 8, 28), 1);
  assert.equal(computeComfortGridZoom(320, 1, 16, 28), 1.4);
  assert.equal(computeComfortGridZoom(320, 1, 32, 28), 2.8);
  assert.equal(computeComfortGridZoom(320, 1, 64, 28), 5.6);
  // Existing higher zoom is never shrunk backward
  assert.equal(computeComfortGridZoom(320, 4.0, 16, 28), 4.0);
});

check('gridCellKeyAtNorm identifies same cell and supports single-tap fill + double-tap cancel', () => {
  const W = 64;
  const labels = new Uint8Array(W * W);
  const state = createDeltaUndoState();
  const ptA = { x: 150, y: 150 };
  const ptB = { x: 180, y: 170 };
  assert.equal(gridCellKeyAtNorm(ptA, 8), gridCellKeyAtNorm(ptB, 8));

  // Single-tap fills cell to hair
  const indices = collectGridSegmentPixelIndices(ptA, ptA, 8, W);
  const fillDelta = applyLabelIndicesWithDelta(labels, indices, layerIdToLabel('hair'), W, W);
  assert.ok(fillDelta !== null);
  pushDeltaEntry(state, fillDelta);
  assert.equal(labels[indices[0]], layerIdToLabel('hair'));

  // Double-tap immediately after reverts tap delta back to unassigned
  stepUndo(labels, state);
  assert.equal(labels[indices[0]], UNASSIGNED_LABEL);

  // Double-tap on an already-filled cell clears it to unassigned
  const fill2 = applyLabelIndicesWithDelta(labels, indices, layerIdToLabel('head'), W, W);
  pushDeltaEntry(state, fill2);
  const cancelDelta = applyLabelIndicesWithDelta(labels, indices, UNASSIGNED_LABEL, W, W);
  assert.ok(cancelDelta !== null);
  assert.equal(labels[indices[0]], UNASSIGNED_LABEL);
});

check('delta undo/redo restores exact changed pixels, dirty rects, and enforces 50-step cap', () => {
  const labels = new Uint8Array(LABEL_SIZE * LABEL_SIZE);
  const state = createDeltaUndoState();

  for (let s = 0; s < MAX_UNDO_STEPS + 10; s++) {
    const idx = s * 10;
    const d = applyLabelIndicesWithDelta(labels, [idx, idx + 1], (s % 12) + 1);
    pushDeltaEntry(state, d);
  }
  assert.equal(state.undo.length, MAX_UNDO_STEPS);

  // Undo last step and verify dirty rect + pixel revert
  const topRect = stepUndo(labels, state);
  assert.ok(topRect !== null);
  const lastBase = (MAX_UNDO_STEPS + 9) * 10;
  assert.equal(labels[lastBase], UNASSIGNED_LABEL);
  assert.equal(labels[lastBase + 1], UNASSIGNED_LABEL);

  // Redo restores exact label
  const redoRect = stepRedo(labels, state);
  assert.deepEqual(redoRect, topRect);
  assert.equal(labels[lastBase], ((MAX_UNDO_STEPS + 9) % 12) + 1);

  // Merging multiple deltas along one continuous stroke folds into 1 compact entry
  const d1 = applyLabelIndicesWithDelta(labels, [5000, 5001], 3)!;
  const d2 = applyLabelIndicesWithDelta(labels, [5001, 5002], 5)!;
  const merged = mergeDeltaEntries([d1, d2]);
  assert.ok(merged !== null);
  assert.equal(merged!.indices.length, 3);
  assert.equal(merged!.next[1], 5);
});

check('label stats, exclusivity, and fillUnassignedLabels cover 100% cleanly', () => {
  const W = 64;
  const labels = new Uint8Array(W * W);
  const hairLbl = layerIdToLabel('hair');
  const torsoLbl = layerIdToLabel('torso');

  applyLabelIndicesWithDelta(labels, [0, 1, 2, 3], hairLbl, W, W);
  applyLabelIndicesWithDelta(labels, [2, 3, 4], torsoLbl, W, W);

  const stats = computeLabelStats(labels);
  assert.equal(stats.counts[hairLbl - 1], 2);
  assert.equal(stats.counts[torsoLbl - 1], 3);
  assert.equal(stats.unassigned, W * W - 5);

  const bgDelta = fillUnassignedLabels(labels, 'background', W, W);
  assert.ok(bgDelta !== null);
  const after = computeLabelStats(labels);
  assert.equal(after.unassigned, 0);

  const personMask = computePersonMaskFromLabels(labels);
  const solidPerson = personMask.reduce((acc, v) => acc + (v === 255 ? 1 : 0), 0);
  assert.equal(solidPerson, 5);
});

check('SLIC superpixels snap along color boundary (~1200 blocks at 512) without bleeding across edge', () => {
  const W = 128, H = 128;
  const rgba = new Uint8ClampedArray(W * H * 4);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const p = (y * W + x) * 4;
      const darkHairSide = x < 64;
      rgba[p] = darkHairSide ? 28 : 238;
      rgba[p + 1] = darkHairSide ? 22 : 244;
      rgba[p + 2] = darkHairSide ? 20 : 252;
      rgba[p + 3] = 255;
    }
  }
  const sp = computeSlicSuperpixels(rgba, W, H, 1200, 22, 4);
  assert.ok(sp.count > 400);

  // Clicking on the left dark side near the edge (x ~ 58) must only fill left-half pixels
  const leftHit = collectSuperpixelStrokeIndices(
    sp,
    { x: (58 / W) * 1000, y: 500 },
    { x: (58 / W) * 1000, y: 500 },
  );
  assert.ok(leftHit.length > 0);
  for (const idx of leftHit) {
    const px = idx % W;
    assert.ok(px < 64, `superpixel bled across sharp edge at x=${px}`);
  }
});

check('paintCompositeDirtyRect updates strictly inside dirty rect and leaves exterior byte-identical', () => {
  const W = 32, H = 32;
  const src = new Uint8ClampedArray(W * H * 4).fill(180);
  const out = new Uint8ClampedArray(W * H * 4).fill(77);
  const labels = new Uint8Array(W * H);
  labels.fill(layerIdToLabel('torso'));

  paintCompositeDirtyRect(out, src, labels, W, H, [8, 8, 16, 16], {
    tintAlpha: 0.35,
    isolatedLayerId: null,
    hiddenBitmask: 0,
    highlightUnassigned: true,
    focusLayerId: null,
  });

  // Inside [8..16) must change from 77
  const insideIdx = (10 * W + 10) * 4;
  assert.notEqual(out[insideIdx], 77);
  assert.equal(out[insideIdx + 3], 255);

  // Outside [8..16) remains byte-identical 77
  const outsideIdx = (2 * W + 2) * 4;
  assert.equal(out[outsideIdx], 77);
  assert.equal(out[outsideIdx + 3], 77);
});

check('export hair alpha matte refinement softens jagged hair-bg edge without touching face interior', () => {
  const W = 64, H = 64;
  const labels = new Uint8Array(W * H);
  const src = new Uint8ClampedArray(W * H * 4);
  const bgLbl = layerIdToLabel('background');
  const hairLbl = layerIdToLabel('hair');
  const headLbl = layerIdToLabel('head');

  labels.fill(bgLbl);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const idx = y * W + x;
      const p = idx * 4;
      // Right side sky background, left-top dark hair with a jagged 1px tooth, bottom-left skin head
      if (y < 36 && (x < 30 || (y % 4 === 0 && x < 34))) {
        labels[idx] = hairLbl;
        src[p] = 28; src[p + 1] = 24; src[p + 2] = 22; src[p + 3] = 255;
      } else if (y >= 36 && x < 30) {
        labels[idx] = headLbl;
        src[p] = 225; src[p + 1] = 185; src[p + 2] = 160; src[p + 3] = 255;
      } else {
        src[p] = 235; src[p + 1] = 242; src[p + 2] = 250; src[p + 3] = 255;
      }
    }
  }

  const alphas = buildRefinedLayerAlphasFromLabels(labels, src, W, H);
  const hairAlpha = alphas.get('hair')!;
  const headAlpha = alphas.get('head')!;

  // Solid interior hair pixel remains 255
  assert.equal(hairAlpha[10 * W + 10], 255);
  // Head pixel remains untouched 255
  assert.equal(headAlpha[45 * W + 10], 255);
  // Boundary produces smooth intermediate anti-aliased alpha (0 < a < 255)
  let softCount = 0;
  for (let y = 8; y < 30; y++) {
    for (let x = 27; x <= 35; x++) {
      const a = hairAlpha[y * W + x];
      if (a > 0 && a < 255) softCount++;
    }
  }
  assert.ok(softCount > 0, 'expected smooth semi-transparent fringe alpha along hair border');
});

check('deriveRefinedJointsFromLabels deploys anchors from painted masks while preserving anatomical limb span', () => {
  const S = 128;
  const labels = new Uint8Array(S * S);
  const paintRect = (x0: number, y0: number, x1: number, y1: number, lbl: number) => {
    for (let y = y0; y < y1; y++) {
      for (let x = x0; x < x1; x++) labels[y * S + x] = lbl;
    }
  };
  paintRect(52, 16, 76, 38, layerIdToLabel('head'));
  paintRect(46, 40, 82, 86, layerIdToLabel('torso'));
  paintRect(28, 42, 42, 64, layerIdToLabel('leftUpperArm'));
  paintRect(24, 64, 38, 84, layerIdToLabel('leftForearm'));
  paintRect(22, 84, 34, 96, layerIdToLabel('leftHand'));

  const base = {
    neck: { x: 500, y: 310 },
    chest: { x: 500, y: 460 },
    pelvis: { x: 500, y: 660 },
    leftShoulder: { x: 350, y: 360 },
    leftElbow: { x: 310, y: 520 },
    leftWrist: { x: 290, y: 680 },
    leftPalm: { x: 280, y: 740 },
    rightShoulder: { x: 650, y: 360 },
    rightElbow: { x: 690, y: 520 },
    rightWrist: { x: 710, y: 680 },
    rightPalm: { x: 720, y: 740 },
  };
  const refined = deriveRefinedJointsFromLabels(labels, base, S);
  assert.ok(refined.leftShoulder.x < refined.chest.x - 20, 'left shoulder stays outside chest midline');
  assert.ok(
    Math.hypot(refined.leftElbow.x - refined.leftShoulder.x, refined.leftElbow.y - refined.leftShoulder.y) >= 40,
    'upper arm maintains safe minimum span to avoid distortion',
  );
  assert.ok(
    Math.hypot(refined.leftWrist.x - refined.leftElbow.x, refined.leftWrist.y - refined.leftElbow.y) >= 34,
    'forearm maintains safe minimum span to avoid distortion',
  );
  assert.ok(refined.leftPalm.y > refined.leftWrist.y, 'left palm sits distal to wrist');
});

console.log(`personLayerLabels: ${passed} passed`);
