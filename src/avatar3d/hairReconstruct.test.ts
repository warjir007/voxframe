import assert from 'node:assert';
import * as THREE from 'three';
import { analyzeHairstyle, buildHairMesh, type HairMaskAlpha } from './hairReconstruct';
import type { FaceLandmarks } from '../core/types';

// Face: eyes y=420, hairline 300, chin 620 (faceH 320), centre x=500, width ~260.
const lm = {
  leftEye: { x: 440, y: 420 }, rightEye: { x: 560, y: 420 },
  mouthLeft: { x: 460, y: 540 }, mouthRight: { x: 540, y: 540 },
  chinBottom: { x: 500, y: 620 }, faceTop: { x: 500, y: 300 },
  faceCheekLeft: { x: 370, y: 500 }, faceCheekRight: { x: 630, y: 500 },
} as unknown as FaceLandmarks;

/** Synthetic head+hair mask: hair cap + side panels down to `tipY`, fringe to `fringeY`. */
function mask(tipY: number, fringeY: number, halfW = 175): HairMaskAlpha {
  const W = 200, H = 200, alpha = new Uint8ClampedArray(W * H);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const px = (x + 0.5) * 5, py = (y + 0.5) * 5;
      const inCap = Math.abs(px - 500) < halfW && py > 235 && py < 330;
      const inSide = Math.abs(px - 500) > 118 && Math.abs(px - 500) < halfW && py >= 330 && py < tipY;
      const inFringe = Math.abs(px - 500) < 118 && py >= 300 && py < fringeY;
      const inFace = ((px - 500) / 125) ** 2 + ((py - 460) / 165) ** 2 < 1 && py >= Math.max(330, fringeY);
      if (inCap || inSide || inFringe || inFace) alpha[y * W + x] = 255;
    }
  }
  return { width: W, height: H, alpha };
}

// Long hair with bangs (fringe measured into bang anchors by autofit).
const long = analyzeHairstyle(
  { ...lm, hairBangCenter: { x: 500, y: 405 } } as FaceLandmarks,
  { mask: mask(980, 405), color: '#3a2415' },
);
assert.equal(long.source, '分割蒙版');
assert.ok(long.length > 0.9, `long length ${long.length}`);
assert.ok(long.fringe > 0.7, `fringe ${long.fringe}`);
assert.ok(long.style.includes('长发') && long.style.includes('刘海'), long.style);
assert.equal(long.color, '#3a2415');

// Short hair, exposed hairline.
const short = analyzeHairstyle(lm, { mask: mask(560, 305, 150) });
assert.ok(short.length < 0, `short length ${short.length}`);
assert.ok(short.fringe < 0.25, `short fringe ${short.fringe}`);
assert.ok(short.style.includes('短发'), short.style);
assert.ok(long.volume >= short.volume, 'wider hair is more voluminous');

// Anchors fallback when no mask.
const anchored = analyzeHairstyle({
  ...lm,
  hairTop: { x: 500, y: 240 }, hairLeft: { x: 330, y: 420 }, hairRight: { x: 670, y: 420 },
  hairTipLeft: { x: 345, y: 900 }, hairTipRight: { x: 655, y: 900 },
  hairBangCenter: { x: 500, y: 390 },
} as FaceLandmarks);
assert.equal(anchored.source, '发型锚点');
assert.ok(anchored.length > 0.7 && anchored.fringe > 0.6, JSON.stringify(anchored));

// Default when nothing is known.
assert.equal(analyzeHairstyle(lm).source, '默认');

// Shell geometry: back hem falls below the fringe hem; volume widens it.
const box = new THREE.Box3(new THREE.Vector3(-0.14, 1.32, -0.14), new THREE.Vector3(0.14, 1.66, 0.14));
const hair = buildHairMesh(long, box);
const shell = hair.children[0] as THREE.Mesh;
const pos = shell.geometry.getAttribute('position');
assert.ok(pos.count > 1500, `verts ${pos.count}`);
let frontHemY = 1e9, backHemY = 1e9, maxX = 0, minY = 1e9;
for (let i = 0; i < pos.count; i++) {
  const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
  maxX = Math.max(maxX, Math.abs(x));
  minY = Math.min(minY, y);
  if (Math.abs(x) < 0.02 && z > 0.08) frontHemY = Math.min(frontHemY, y);
  if (Math.abs(x) < 0.02 && z < -0.05) backHemY = Math.min(backHemY, y);
}
assert.ok(backHemY < frontHemY - 0.2, `back ${backHemY} vs fringe ${frontHemY}`);
assert.ok(minY < box.min.y - 0.15, `long hair falls below chin box: ${minY}`);
const flat = buildHairMesh(long, box, { volumeMul: 0.6 });
const flatPos = (flat.children[0] as THREE.Mesh).geometry.getAttribute('position');
let flatMaxX = 0;
for (let i = 0; i < flatPos.count; i++) flatMaxX = Math.max(flatMaxX, Math.abs(flatPos.getX(i)));
assert.ok(maxX > flatMaxX, `volume widens shell ${maxX} > ${flatMaxX}`);
assert.equal(hair.children.length, 1, 'single shell mesh');

console.log('hairReconstruct.test ok', long.style, '/', short.style);
