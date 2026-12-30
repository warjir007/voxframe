import test from 'node:test';
import assert from 'node:assert/strict';
import { buildProceduralBody, buildProceduralHeadGeometry, buildSculptedNeckGeometry, DEFAULT_COLORS, deriveProportions, samplePatch, updateSculptedNeckFlatRatio } from './proceduralBody';
import type { BodyRigState, FaceLandmarks } from '../core/types';

const lm = (eyeD: number): FaceLandmarks => ({
  leftEye: { x: 500 - eyeD / 2, y: 400 }, rightEye: { x: 500 + eyeD / 2, y: 400 },
  mouthLeft: { x: 460, y: 520 }, mouthRight: { x: 540, y: 520 },
  upperLip: { x: 500, y: 510 }, lowerLip: { x: 500, y: 535 },
} as FaceLandmarks);

const rig = (shoulderHalf: number, torsoLen: number): BodyRigState => {
  const arm = (s: number) => ({
    shoulder: { x: 500 + s * shoulderHalf, y: 620 },
    elbow: { x: 500 + s * (shoulderHalf + 40), y: 800 },
    wrist: { x: 500 + s * (shoulderHalf + 60), y: 960 },
    upperArmWidth: 34, handedness: s < 0 ? 'left' as const : 'right' as const,
    poseClass: 'open-palm' as const, confidence: 0.9, visible: true,
  });
  const leg = (s: number) => ({
    hip: { x: 500 + s * 55, y: 620 + torsoLen },
    knee: { x: 500 + s * 60, y: 620 + torsoLen + 230 },
    ankle: { x: 500 + s * 62, y: 620 + torsoLen + 450 },
    thighWidth: 52, side: s < 0 ? 'left' as const : 'right' as const,
    confidence: 0.9, visible: true, zLayer: 'front-of-torso' as const,
  });
  return {
    detected: true, hasVisibleArms: true, source: 'manual', overallConfidence: 0.9,
    anchors: {
      neck: { x: 500, y: 620 }, chestCenter: { x: 500, y: 720 },
      pelvis: { x: 500, y: 620 + torsoLen },
      leftArm: arm(-1), rightArm: arm(1), leftLeg: leg(-1), rightLeg: leg(1),
    },
    skinningBlendWidth: 0.25, ikEnabled: true,
    partVisibility: { leftArm: true, rightArm: true, leftHand: true, rightHand: true },
  } as BodyRigState;
};

test('no body anchors: estimated standard proportions, sane head count', () => {
  const p = deriveProportions(lm(90), null);
  assert.equal(p.estimated, true);
  assert.ok(p.headsTall > 6.5 && p.headsTall < 8.5, `headsTall ${p.headsTall}`);
  assert.ok(Math.abs(p.totalHeight - 1.7) < 1e-9);
  assert.ok(p.shoulderW > p.hipW && p.thigh > 0 && p.shin > 0);
});

test('photo anchors drive proportions: broader shoulders and longer torso show up', () => {
  const narrow = deriveProportions(lm(45), rig(110, 260));
  const broad = deriveProportions(lm(45), rig(190, 380));
  assert.equal(broad.estimated, false);
  assert.ok(broad.shoulderW > narrow.shoulderW * 1.25,
    `shoulder ${narrow.shoulderW} -> ${broad.shoulderW}`);
  assert.ok(broad.torso > narrow.torso * 1.15, `torso ${narrow.torso} -> ${broad.torso}`);
});

test('wild anchor values are clamped, never NaN or negative', () => {
  const p = deriveProportions(lm(90), rig(900, 3000));
  for (const v of Object.values(p)) {
    if (typeof v === 'number') assert.ok(Number.isFinite(v) && v > 0, `bad ${v}`);
  }
  assert.ok(p.shoulderW < 0.85 && p.torso < 0.95);
});

test('samplePatch averages a colour patch in 0..1000 space', () => {
  const w = 100, h = 100, data = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < w * h; i++) { data[i * 4] = 200; data[i * 4 + 1] = 100; data[i * 4 + 2] = 50; data[i * 4 + 3] = 255; }
  assert.equal(samplePatch(data, w, h, { x: 500, y: 500 }), '#c86432');
});

test('3D head and neck proportions match measured 2D portrait face & jaw width', () => {
  const mkLm = (faceW: number, faceH: number, jawW: number): FaceLandmarks => {
    const verts = new Array(468 * 3).fill(0);
    verts[234 * 3] = 500 - faceW / 2;
    verts[454 * 3] = 500 + faceW / 2;
    verts[10 * 3 + 1] = 220;
    verts[152 * 3 + 1] = 220 + faceH;
    verts[172 * 3] = 500 - jawW / 2;
    verts[397 * 3] = 500 + jawW / 2;
    return {
      ...lm(faceW * 0.42),
      headSphere: { enabled: true, rx: faceW * 0.56, ry: faceH * 0.66, cx: 500, cy: 220 + faceH * 0.45, meshData: { verts } },
    } as FaceLandmarks;
  };
  const slim = deriveProportions(mkLm(120, 200, 82), null);
  const wide = deriveProportions(mkLm(180, 190, 138), null);
  assert.ok(wide.headW / wide.headH > slim.headW / slim.headH * 1.35, 'wider 2D face produces wider 3D head');
  assert.ok(wide.neckTopR > slim.neckTopR * 1.35, 'wider 2D jaw produces thicker 3D neck');
  assert.ok(wide.neckBotR > wide.neckTopR, 'neck tapers gently from jaw to collar');
});

test('flattened-front solid cylinder neck with subtle Adams apple bump and outward normals', () => {
  const p = deriveProportions(lm(90), null);
  const geo = buildSculptedNeckGeometry(p);
  const pos = geo.attributes.position;
  const norm = geo.attributes.normal;
  const neckT = geo.attributes.aNeckT;
  assert.ok(pos && norm && neckT, 'neck exposes position, normal, and aNeckT attributes');

  let minY = Infinity;
  let maxY = -Infinity;
  let larynxFrontZ = 0;
  let lowerFlatFrontZ = 0;
  let flatBandMinZ = Infinity;
  let flatBandMaxZ = -Infinity;
  let flatBandCount = 0;
  let neckBackZ = 0;
  let frontNzSum = 0;
  let backNzSum = 0;
  let frontCnt = 0;
  let backCnt = 0;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const nz = norm.getZ(i);
    const t = neckT.getX(i);
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
    if (t >= 0.48 && t <= 0.60) {
      if (Math.abs(x) < p.neckTopR * 0.25 && z > 0) larynxFrontZ = Math.max(larynxFrontZ, z);
      if (z < 0) neckBackZ = Math.min(neckBackZ, z);
      if (z > 0.005 && Math.abs(x) < p.neckTopR * 0.6) { frontNzSum += nz; frontCnt++; }
      if (z < -p.neckTopR * 0.5) { backNzSum += nz; backCnt++; }
    }
    if (t >= 0.15 && t <= 0.25 && Math.abs(x) < p.neckTopR * 0.25 && z > 0) {
      lowerFlatFrontZ = Math.max(lowerFlatFrontZ, z);
    }
    // Check central front ~1/3 at ring t=0.20 (away from Adams apple and top chin tuck)
    if (Math.abs(t - 0.20) < 0.01 && z > 0 && Math.abs(x) < p.neckBotR * 0.58) {
      flatBandMinZ = Math.min(flatBandMinZ, z);
      flatBandMaxZ = Math.max(flatBandMaxZ, z);
      flatBandCount++;
    }
  }

  assert.ok(minY <= -p.headH * 0.18, 'neck bottom reaches base');
  assert.ok(maxY >= p.neck + p.headH * 0.20, 'neck top reaches skull base');
  assert.ok(lowerFlatFrontZ > 0 && lowerFlatFrontZ < Math.abs(neckBackZ) * 0.65,
    'front third of neck cylinder is flat and shallower than rounded back');
  assert.ok(flatBandCount >= 5 && flatBandMaxZ - flatBandMinZ < 0.001,
    `front central third of neck cylinder must be a flat plane (span=${flatBandMaxZ - flatBandMinZ})`);
  assert.ok(larynxFrontZ > lowerFlatFrontZ * 0.98,
    'Adams apple at throat protrudes gently relative to flat front neck');
  assert.ok(frontCnt > 0 && frontNzSum / frontCnt > 0.5, 'front neck wall normals point outward (+Z)');
  assert.ok(backCnt > 0 && backNzSum / backCnt < -0.5, 'back neck wall normals point outward (-Z)');

  // Bottom cap center (y = yBot) must point -Y, top cap center (y = yTop) must point +Y.
  const sideCount = 21 * 37;
  assert.ok(norm.getY(sideCount) < -0.9, 'bottom cap normal points downward (-Y)');
  assert.ok(norm.getY(sideCount + 38) > 0.9, 'top cap normal points upward (+Y)');

  const cols = 37;
  for (let iy = 0; iy <= 20; iy++) {
    const i0 = iy * cols;
    const i1 = i0 + 36;
    assert.ok(Math.abs(norm.getX(i0) - norm.getX(i1)) < 1e-5);
    assert.ok(Math.abs(norm.getY(i0) - norm.getY(i1)) < 1e-5);
    assert.ok(Math.abs(norm.getZ(i0) - norm.getZ(i1)) < 1e-5);
  }

  const body = buildProceduralBody(p, DEFAULT_COLORS);
  const neckMesh = body.group.getObjectByName('neck');
  assert.ok(neckMesh, 'procedural body attaches flattened-front neck cylinder mesh');

  const adamsAttr = geo.attributes.aAdamsApple;
  assert.ok(adamsAttr && adamsAttr.itemSize === 3, 'neck exposes vec3 aAdamsApple (bumpZ, dbdx, dbdy) attribute');

  const flatGeo = buildSculptedNeckGeometry(p, { adamsApple: 0 });
  const prominentGeo = buildSculptedNeckGeometry(p, { adamsApple: 2.0 });
  let peakDefault = 0;
  let peakFlat = 0;
  let peakProminent = 0;
  for (let i = 0; i < pos.count; i++) {
    const t = neckT.getX(i);
    if (t >= 0.48 && t <= 0.60 && Math.abs(pos.getX(i)) < p.neckTopR * 0.25) {
      peakDefault = Math.max(peakDefault, pos.getZ(i));
      peakFlat = Math.max(peakFlat, flatGeo.attributes.position.getZ(i));
      peakProminent = Math.max(peakProminent, prominentGeo.attributes.position.getZ(i));
    }
  }
  assert.ok(peakFlat < peakDefault && peakDefault < peakProminent,
    'adamsApple prominence smoothly scales anterior throat protrusion (0 < 1 < 2)');
});

test('procedural head geometry flattens the front facial half slightly while keeping rounded back cranium', () => {
  const geo = buildProceduralHeadGeometry();
  const pos = geo.attributes.position;
  const norm = geo.attributes.normal;
  let minZ = Infinity;
  let maxZ = -Infinity;
  let frontApexNz = 0;
  for (let i = 0; i < pos.count; i++) {
    const z = pos.getZ(i);
    if (z < minZ) minZ = z;
    if (z > maxZ) {
      maxZ = z;
      frontApexNz = norm.getZ(i);
    }
  }
  assert.ok(minZ < -0.49 && minZ >= -0.501, 'back cranial half retains full spherical radius');
  assert.ok(maxZ > 0.22 && maxZ < 0.30, 'front facial half is gently flattened instead of a 0.5 semicircle');
  assert.ok(frontApexNz > 0.9, 'front apex normal points cleanly outward (+Z)');
});

test('customizable neckFrontFlatRatio smoothly controls front flat width from round (0) to wide flat (0.70)', () => {
  const p = deriveProportions(lm(90), null);
  const measureRingFlatWidth = (geo: ReturnType<typeof buildSculptedNeckGeometry>, flatTol = 0.0008) => {
    const pos = geo.attributes.position;
    const neckT = geo.attributes.aNeckT;
    let maxFrontZ = -Infinity;
    const ring: Array<{ x: number; z: number }> = [];
    for (let i = 0; i < pos.count; i++) {
      const t = neckT.getX(i);
      if (Math.abs(t - 0.20) < 0.01 && pos.getZ(i) > 0) {
        const z = pos.getZ(i);
        maxFrontZ = Math.max(maxFrontZ, z);
        ring.push({ x: pos.getX(i), z });
      }
    }
    const flatPts = ring.filter((pt) => maxFrontZ - pt.z <= flatTol);
    const minX = Math.min(...flatPts.map((pt) => pt.x));
    const maxX = Math.max(...flatPts.map((pt) => pt.x));
    return { count: flatPts.length, widthSpan: maxX - minX, ring, maxFrontZ };
  };

  const geoRound = buildSculptedNeckGeometry(p, { neckFrontFlatRatio: 0 });
  const geoThird = buildSculptedNeckGeometry(p, { neckFrontFlatRatio: 0.33 });
  const geoWide = buildSculptedNeckGeometry(p, { neckFrontFlatRatio: 0.70 });

  const roundStats = measureRingFlatWidth(geoRound);
  const thirdStats = measureRingFlatWidth(geoThird);
  const wideStats = measureRingFlatWidth(geoWide);

  assert.ok(roundStats.count <= 3, `flatRatio=0 should stay rounded at apex (got ${roundStats.count} flat pts)`);
  assert.ok(thirdStats.count >= 7, `flatRatio=0.33 should flatten front 1/3 chord (got ${thirdStats.count} pts)`);
  assert.ok(
    wideStats.count > thirdStats.count && wideStats.widthSpan > thirdStats.widthSpan * 1.2,
    `flatRatio=0.70 must produce a wider flat front chord than 0.33 (${wideStats.widthSpan.toFixed(4)} vs ${thirdStats.widthSpan.toFixed(4)})`,
  );

  // Dynamic in-place update matches freshly built geometry identically.
  const updated = updateSculptedNeckFlatRatio(geoThird, 0.70);
  assert.equal(updated, true);
  const posThird = geoThird.attributes.position;
  const posWide = geoWide.attributes.position;
  for (let i = 0; i < posThird.count; i++) {
    assert.ok(
      Math.abs(posThird.getZ(i) - posWide.getZ(i)) < 1e-6,
      `dynamic update mismatch at vertex ${i}`,
    );
  }
});
