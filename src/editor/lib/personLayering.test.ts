// Person layering module tests (npx tsx this file).
import assert from 'node:assert';
import {
  assignPixelToLayer, emptyLayerPackage, moveLayer, sanitizeLayerPackage,
  applyLayerPackageToRig, SEG_HAIR, SEG_FACE, SEG_BG, SEG_CLOTHES,
  GRID_LAYER_SIZES, pointToGridCell, traceGridCellsBetween, gridCellPixelBounds,
  createLayerMaskMap, applyGridCellsToMasks, fillUnassignedAsBackground,
  computePersonAlphaFromMasks, computeGridCoverageSummary,
} from './personLayering';
import type { BodyRigState } from '../../core/types';

let passed = 0;
const check = (name: string, fn: () => void) => { fn(); passed++; console.log(`ok - ${name}`); };

const joints = {
  neck: { x: 500, y: 300 }, chest: { x: 500, y: 420 }, pelvis: { x: 500, y: 640 },
  headCenter: { x: 500, y: 200 }, chin: { x: 500, y: 285 },
  leftShoulder: { x: 380, y: 340 }, leftElbow: { x: 300, y: 520 },
  leftWrist: { x: 270, y: 700 }, leftPalm: { x: 260, y: 770 },
  rightShoulder: { x: 620, y: 340 }, rightElbow: { x: 700, y: 520 },
  rightWrist: { x: 730, y: 700 }, rightPalm: { x: 740, y: 770 },
  leftHip: { x: 440, y: 650 }, leftKnee: { x: 430, y: 830 }, leftAnkle: { x: 425, y: 980 },
  rightHip: { x: 560, y: 650 }, rightKnee: { x: 570, y: 830 }, rightAnkle: { x: 575, y: 980 },
};

check('category wins: hair/face/background', () => {
  assert.equal(assignPixelToLayer(SEG_HAIR, { x: 500, y: 90 }, joints), 'hair');
  assert.equal(assignPixelToLayer(SEG_FACE, { x: 500, y: 210 }, joints), 'head');
  assert.equal(assignPixelToLayer(SEG_BG, { x: 500, y: 500 }, joints), 'background');
});

check('clothes pixels split by nearest bone capsule', () => {
  assert.equal(assignPixelToLayer(SEG_CLOTHES, { x: 500, y: 500 }, joints), 'torso');
  assert.equal(assignPixelToLayer(SEG_CLOTHES, { x: 340, y: 430 }, joints), 'leftUpperArm');
  assert.equal(assignPixelToLayer(SEG_CLOTHES, { x: 715, y: 610 }, joints), 'rightForearm');
  assert.equal(assignPixelToLayer(SEG_CLOTHES, { x: 262, y: 745 }, joints), 'leftHand');
  assert.equal(assignPixelToLayer(SEG_CLOTHES, { x: 432, y: 900 }, joints), 'leftLeg');
});

check('person category never drops to background', () => {
  assert.equal(assignPixelToLayer(SEG_CLOTHES, { x: 60, y: 500 }, joints), 'torso');
  assert.equal(assignPixelToLayer(SEG_CLOTHES, { x: 60, y: 120 }, joints), 'hair');
});

check('geometric fallback: inside capsule vs background', () => {
  assert.equal(assignPixelToLayer(-1, { x: 500, y: 500 }, joints), 'torso');
  assert.equal(assignPixelToLayer(-1, { x: 40, y: 40 }, joints), 'background');
});

check('empty package has all 12 layers back-to-front', () => {
  const pkg = emptyLayerPackage(joints);
  assert.equal(pkg.layers.length, 12);
  assert.equal(pkg.layers[0].id, 'background');
  assert.equal(pkg.layers[11].id, 'hair');
});

check('moveLayer reorders and renormalizes, clamps at ends', () => {
  const pkg = emptyLayerPackage(joints);
  const moved = moveLayer(pkg, 'torso', 1);
  const torso = moved.layers.find((l) => l.id === 'torso')!;
  assert.equal(torso.order, 6);
  assert.deepEqual(moved.layers.map((l) => l.order).sort((a, b) => a - b),
    [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]);
  assert.equal(moveLayer(pkg, 'background', -1), pkg);
  assert.equal(moveLayer(pkg, 'hair', 1), pkg);
});

check('sanitize fills missing layers, clamps, rejects junk, accepts grid source', () => {
  assert.equal(sanitizeLayerPackage(null), null);
  assert.equal(sanitizeLayerPackage({ layers: [], joints: {} }), null);
  const pkg = sanitizeLayerPackage({
    version: 1, source: 'import', joints,
    layers: [{ id: 'torso', visible: false, opacity: 3, order: 0,
      maskDataUrl: 'data:image/png;base64,x',
      paintStrokes: [{ x: -5, y: 1200, r: 999, mode: 'erase' }, { bad: 1 }] },
      { id: 'nope', order: 1 }],
  })!;
  assert.equal(pkg.layers.length, 12);
  const torso = pkg.layers.find((l) => l.id === 'torso')!;
  assert.equal(torso.visible, false);
  assert.equal(torso.opacity, 1);
  assert.equal(torso.paintStrokes!.length, 1);
  assert.deepEqual(torso.paintStrokes![0], { x: 0, y: 1000, r: 220, mode: 'erase' });
  const gridPkg = sanitizeLayerPackage({ ...emptyLayerPackage(joints, 'grid'), detectors: ['grid-8x8', 'grid-16x16'] })!;
  assert.equal(gridPkg.source, 'grid');
  assert.deepEqual(gridPkg.detectors, ['grid-8x8', 'grid-16x16']);
});

check('hand-off writes joints, rig-v2 prep and background patch', () => {
  const rig = {
    detected: true, hasVisibleArms: true, source: 'manual', overallConfidence: 0.9,
    skinningBlendWidth: 0.28, ikEnabled: true, bindingMode: 'unified-mesh',
    partVisibility: { leftArm: true, rightArm: true, leftHand: true, rightHand: true },
    anchors: {
      neck: { x: 1, y: 1 }, chestCenter: { x: 1, y: 1 }, pelvis: { x: 1, y: 1 },
      leftArm: { shoulder: { x: 0, y: 0 }, elbow: { x: 0, y: 0 }, wrist: { x: 0, y: 0 }, visible: true, confidence: 0.9 },
      rightArm: { shoulder: { x: 0, y: 0 }, elbow: { x: 0, y: 0 }, wrist: { x: 0, y: 0 }, visible: true, confidence: 0.9 },
    },
  } as unknown as BodyRigState;
  const pkg = { ...emptyLayerPackage(joints), backgroundFillDataUrl: 'data:image/jpeg;base64,bg' };
  const out = applyLayerPackageToRig(rig, pkg);
  assert.equal(out.bindingMode, 'rig-v2');
  assert.equal(out.detected, true);
  assert.equal(out.hasVisibleArms, true);
  assert.equal(out.ikEnabled, true);
  assert.ok(out.anchors.rightArm.upperArmEdge && out.anchors.rightArm.armpit);
  assert.deepEqual(out.anchors.rightArm.elbow, joints.rightElbow);
  assert.deepEqual(out.anchors.leftLeg!.knee, joints.leftKnee);
  assert.equal(out.armLayers!.bodyPatch, 'data:image/jpeg;base64,bg');
  assert.deepEqual(out.armLayers!.joints.e, joints.rightElbow);
  assert.equal(out.layerPackage!.readyForRigging, true);
});

check('grid tiling covers 256x256 seamlessly across all progressive grid sizes', () => {
  for (const n of GRID_LAYER_SIZES) {
    let covered = 0;
    for (let gy = 0; gy < n; gy++) {
      for (let gx = 0; gx < n; gx++) {
        const b = gridCellPixelBounds(gx, gy, n, 256);
        assert.equal(b.x1 - b.x0, 256 / n);
        assert.equal(b.y1 - b.y0, 256 / n);
        covered += (b.x1 - b.x0) * (b.y1 - b.y0);
      }
    }
    assert.equal(covered, 256 * 256);
  }
});

check('traceGridCellsBetween captures connected drag cells without skipping', () => {
  const c0 = pointToGridCell({ x: 50, y: 50 }, 8);
  assert.deepEqual(c0, { gx: 0, gy: 0 });
  const traced = traceGridCellsBetween({ x: 20, y: 20 }, { x: 980, y: 20 }, 8);
  assert.deepEqual(traced.map((c) => c.gx), [0, 1, 2, 3, 4, 5, 6, 7]);
  assert.ok(traced.every((c) => c.gy === 0));
});

check('coarse-to-fine grid fill refines sub-cells cleanly without corrupting parent region', () => {
  const S = 256;
  const masks = createLayerMaskMap(undefined, S);

  // Pass 1: 8x8 coarse cell (2, 2) -> torso (32x32 px = 1024 px)
  const changed1 = applyGridCellsToMasks(masks, S, 8, [{ gx: 2, gy: 2 }], 'torso', 'fill');
  assert.ok(changed1.has('torso'));
  const torso = masks.get('torso')!;
  const head = masks.get('head')!;
  const hair = masks.get('hair')!;
  assert.equal(torso.reduce((a, v) => a + (v === 255 ? 1 : 0), 0), 1024);

  // Pass 2: 16x16 medium sub-cell (4, 4) -> head (top-left quadrant of 8x8 (2,2): 16x16 px = 256 px)
  const changed2 = applyGridCellsToMasks(masks, S, 16, [{ gx: 4, gy: 4 }], 'head', 'fill');
  assert.ok(changed2.has('head') && changed2.has('torso'));
  assert.equal(head.reduce((a, v) => a + (v === 255 ? 1 : 0), 0), 256);
  assert.equal(torso.reduce((a, v) => a + (v === 255 ? 1 : 0), 0), 1024 - 256);

  // Pass 3: 32x32 small sub-cell (8, 8) -> hair (64 px carved out of head)
  applyGridCellsToMasks(masks, S, 32, [{ gx: 8, gy: 8 }], 'hair', 'fill');
  assert.equal(hair.reduce((a, v) => a + (v === 255 ? 1 : 0), 0), 64);
  assert.equal(head.reduce((a, v) => a + (v === 255 ? 1 : 0), 0), 256 - 64);
  assert.equal(torso.reduce((a, v) => a + (v === 255 ? 1 : 0), 0), 1024 - 256);

  // Pass 4: 64x64 micro erase on (16, 16) clears 16 px of hair only
  applyGridCellsToMasks(masks, S, 64, [{ gx: 16, gy: 16 }], 'hair', 'erase');
  assert.equal(hair.reduce((a, v) => a + (v === 255 ? 1 : 0), 0), 64 - 16);

  // Remaining unassigned fill to background completes 100% canvas coverage
  const before = computeGridCoverageSummary(masks, S);
  assert.equal(before.assignedPixels, 1024 - 16);
  const bgRes = fillUnassignedAsBackground(masks, S);
  assert.equal(bgRes.changed, true);
  const after = computeGridCoverageSummary(masks, S);
  assert.equal(after.assignedPixels, S * S);
  assert.equal(after.unassignedPixels, 0);

  const personAlpha = computePersonAlphaFromMasks(masks, S);
  assert.equal(personAlpha.reduce((a, v) => a + (v > 0 ? 1 : 0), 0), 1024 - 16);
});

console.log(`personLayering: ${passed} passed`);
