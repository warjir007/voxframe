import assert from 'node:assert/strict';
import type { SourceFeatures } from './landmarkFit';
import {
  buildHeadMaskAlpha,
  computeAlignedNeckShellZ,
  computeFullHeadMap,
  computeHairEarUvWindow,
  computeSpeechThroatState,
  createSpeechThroatTracker,
  measurePortraitNeckFromMask,
  rasterizeWarpFloat,
  stepSpeechThroatState,
} from './projectFace';

// 1. Exact barycentric interpolation inside a unit quad.
{
  const xy = new Float32Array([-1, -1, 1, -1, 1, 1, -1, 1]);
  const uv = new Float32Array([0.2, 0.8, 0.8, 0.8, 0.8, 0.2, 0.2, 0.2]);
  const alpha = new Float32Array([1, 1, 1, 1]);
  const index = new Uint16Array([0, 1, 2, 0, 2, 3]);
  const size = 64;
  const warp = rasterizeWarpFloat(xy, uv, alpha, index, size);
  const mid = (Math.floor(size / 2) * size + Math.floor(size / 2)) * 4;
  assert.equal(warp.data[mid + 3], 1);
  assert.ok(Math.abs(warp.data[mid] - 0.5) < 0.03);
  assert.ok(Math.abs(warp.data[mid + 1] - 0.5) < 0.03);
  assert.ok(Math.abs(warp.data[mid + 2] - 1.0) < 0.01);
}

// 2. Outside rim texels are dilated in UV while keeping alpha=0 and coverage=0.
{
  const xy = new Float32Array([-0.5, -0.5, 0.5, -0.5, 0.0, 0.5]);
  const uv = new Float32Array([0.3, 0.7, 0.7, 0.7, 0.5, 0.3]);
  const alpha = new Float32Array([0.8, 0.8, 0.8]);
  const index = new Uint16Array([0, 1, 2]);
  const warp = rasterizeWarpFloat(xy, uv, alpha, index, 64);

  let foundDilated = false;
  let foundSoftened = false;
  for (let i = 0; i < 64 * 64; i++) {
    const o = i * 4;
    if (warp.data[o + 3] === 0 && (warp.data[o] > 0.1 || warp.data[o + 1] > 0.1)) {
      assert.equal(warp.data[o + 2], 0);
      foundDilated = true;
    }
    if (warp.data[o + 3] === 1 && warp.data[o + 2] < 0.79 && warp.data[o + 2] > 0.05) {
      foundSoftened = true;
    }
  }
  assert.ok(foundDilated, 'expected dilated UV rim outside triangle');
  assert.ok(foundSoftened, 'expected softened feather alpha near rim');
}

// 3. Degenerate geometry returns clean empty warp.
{
  const warp = rasterizeWarpFloat([0, 0, 0, 0, 0, 0], [0, 0, 0, 0, 0, 0], [1, 1, 1], [0, 1, 2], 16);
  for (let i = 0; i < warp.data.length; i++) assert.equal(warp.data[i], 0);
}

// 4. Full-head inverse UV mapping matches uniform mapPoint exactly (0% distortion).
{
  const k = 0.00024;
  const mapPoint = (vx: number, vy: number) => ({
    x: 0.02 + (vx - 510) * k,
    y: 1.56 - (vy - 480) * k,
  });
  const fm = computeFullHeadMap(mapPoint);
  assert.ok(Math.abs(fm.invScaleX - fm.invScaleY) < 1e-6, 'X/Y scale must remain strictly equal');
  for (const [vx, vy] of [[250, 120], [510, 480], [820, 610], [180, 440]]) {
    const w = mapPoint(vx, vy);
    const u = (w.x - fm.originX) * fm.invScaleX;
    const v = (fm.originY - w.y) * fm.invScaleY;
    assert.ok(Math.abs(u - vx / 1000) < 1e-6);
    assert.ok(Math.abs(v - vy / 1000) < 1e-6);
  }
}

// 5. Hair/ear UV window & alpha mask capture full crown hair + BOTH full ears (even soft wisps) while stripping background corners.
{
  const src: SourceFeatures = {
    cx: 500,
    leftX: 350,
    rightX: 650,
    cheekHalfW: 150,
    y: { top: 260, brow: 380, eye: 440, nose: 530, mouth: 620, chin: 720 },
  };
  const win = computeHairEarUvWindow(src);
  assert.ok(win.minU < 0.25 && win.maxU > 0.75, 'UV window must cover wide side hair and both ears');
  assert.ok(win.minV < 0.05, 'UV window must cover full hair crown above hairline');
  assert.ok(win.maxV > 0.80 && win.maxV <= 1.0, 'UV window must cover clean 2D neck while stopping before torso');

  const size = 64;
  const at = (buf: Uint8Array, u: number, v: number) =>
    buf[Math.floor(v * (size - 1)) * size + Math.floor(u * (size - 1))];

  // Fallback mask (no segmentation): crisp head + neck + ears included; chin sides & corners excluded.
  const fb = buildHeadMaskAlpha(src, null, size);
  assert.ok(at(fb, 0.50, 0.50) > 220, 'inner face should be opaque');
  assert.ok(at(fb, 0.50, 0.14) > 150, 'tall crown hair should be included in fallback');
  assert.ok(at(fb, 0.34, 0.48) > 150, 'full outer left ear should be included in fallback');
  assert.ok(at(fb, 0.66, 0.48) > 150, 'full outer right ear should be included in fallback');
  assert.ok(at(fb, 0.50, 0.80) > 200, 'clean neck column beneath chin should be included');
  assert.equal(at(fb, 0.30, 0.80), 0, 'no blocky patch left of the chin/neck');
  assert.equal(at(fb, 0.70, 0.80), 0, 'no blocky patch right of the chin/neck');
  assert.equal(at(fb, 0.02, 0.02), 0, 'background corners must stay transparent');

  // Real full-head mask with wide shoulders/collar blocks beside chin + faint halo (< 0.30):
  // strips halo and chin-side blocks while keeping ears, crown hair, and clean neck!
  const seg = new Uint8ClampedArray(size * size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = (x + 0.5) / size;
      const v = (y + 0.5) / size;
      if (u > 0.24 && u < 0.76 && v > 0.10 && v < 0.88) seg[y * size + x] = 255;
      else if (u >= 0.18 && u <= 0.24 && v > 0.22 && v < 0.42) seg[y * size + x] = 55; // faint halo fringe
      else if (u < 0.14 && v < 0.14) seg[y * size + x] = 15; // faint wall noise
    }
  }
  const real = buildHeadMaskAlpha(src, { fullMask: { width: size, height: size, alpha: seg } }, size);
  assert.ok(at(real, 0.28, 0.48) > 200, 'real outer ear region should stay crisp');
  assert.equal(at(real, 0.21, 0.32), 0, 'fuzzy halo fringe must be trimmed for crisp edges');
  assert.ok(at(real, 0.50, 0.14) > 200, 'real tall crown hair should stay crisp');
  assert.ok(at(real, 0.50, 0.80) > 200, 'real neck column should stay crisp');
  assert.equal(at(real, 0.28, 0.80), 0, 'chin-side shoulder/collar block on left must be stripped');
  assert.equal(at(real, 0.72, 0.80), 0, 'chin-side shoulder/collar block on right must be stripped');
  assert.equal(at(real, 0.08, 0.08), 0, 'faint background noise must be stripped');

  // Narrow segmentation mask that accidentally clipped both outer ears -> ear recovery restores them (above mouth only).
  const clipped = new Uint8ClampedArray(size * size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = (x + 0.5) / size;
      const v = (y + 0.5) / size;
      if (u > 0.38 && u < 0.62 && v > 0.12 && v < 0.82) clipped[y * size + x] = 255;
    }
  }
  const recovered = buildHeadMaskAlpha(src, { fullMask: { width: size, height: size, alpha: clipped } }, size);
  assert.ok(at(recovered, 0.34, 0.48) > 150, 'clipped left ear should be automatically recovered');
  assert.ok(at(recovered, 0.66, 0.48) > 150, 'clipped right ear should be automatically recovered');
  assert.equal(at(recovered, 0.34, 0.74), 0, 'ear recovery must never leak blocks beside the chin');
  assert.equal(at(recovered, 0.66, 0.74), 0, 'ear recovery must never leak blocks beside the chin');
  assert.equal(at(recovered, 0.08, 0.08), 0, 'background corners stay transparent during ear recovery');
}

// 6. Real-time GPU speech throat curve is 100% syllable-locked (zero clock drift/wobble when silent or held steady).
{
  const disabled = computeSpeechThroatState({
    openness: 0.8,
    lipPress: 0.5,
    peakHz: 320,
    timeSec: 1.25,
    enabled: false,
  });
  assert.deepEqual(disabled, {
    larynxShift: 0,
    submentalShift: 0,
    radialSwell: 0,
    shadowGain: 0,
    jawOpen: 0,
  });

  // Zero speech input produces exact zero regardless of timeSec (no fake breathing/clock throbbing).
  const idleA = computeSpeechThroatState({ openness: 0, timeSec: 0.4 });
  const idleB = computeSpeechThroatState({ openness: 0, timeSec: 2.9 });
  assert.equal(idleA.larynxShift, 0);
  assert.equal(idleA.radialSwell, 0);
  assert.deepEqual(idleA, idleB);

  const openVowel = computeSpeechThroatState({
    openness: 0.72,
    lipPress: 0,
    labiodental: 0,
    peakHz: 180,
    timeSec: 0.4,
    enabled: true,
    intensity: 1,
    submentalPull: 0.85,
    pitchFollow: 1,
  });
  assert.equal(openVowel.jawOpen, 0.72);
  assert.ok(openVowel.larynxShift > 0.03 && openVowel.larynxShift <= 0.15, 'open vowel should lower/glide larynx realistically');
  assert.ok(openVowel.submentalShift > 0.02 && openVowel.submentalShift <= 0.14, 'open vowel should depress submental floor of mouth');
  assert.ok(openVowel.radialSwell > 0.01 && openVowel.radialSwell <= 0.055, 'active speech should produce anterior throat swell');
  assert.ok(Math.abs(openVowel.shadowGain) <= 0.06, 'shadow gain remains physically subtle');

  // Same vocal state at different timestamps produces identical posture (zero arbitrary sine jitter).
  const openVowelLater = computeSpeechThroatState({
    openness: 0.72,
    lipPress: 0,
    labiodental: 0,
    peakHz: 180,
    timeSec: 1.9,
    enabled: true,
    intensity: 1,
    submentalPull: 0.85,
    pitchFollow: 1,
  });
  assert.deepEqual(openVowel, openVowelLater);

  const highPitch = computeSpeechThroatState({
    openness: 0.2,
    lipPress: 0.65,
    labiodental: 0.2,
    peakHz: 750,
    timeSec: 0.4,
    enabled: true,
    intensity: 1,
    submentalPull: 0.85,
    pitchFollow: 1,
  });
  assert.ok(highPitch.larynxShift < openVowel.larynxShift, 'higher pitch + lip press should elevate larynx relative to low open vowel');
  assert.ok(highPitch.submentalShift < 0, 'bilabial/labiodental constriction should pull submental floor taut');

  // Stateful syllable tracker peaks right on syllable attack, settles during hold, and returns cleanly to rest.
  const tracker = createSpeechThroatTracker();
  let st = stepSpeechThroatState(tracker, { openness: 0, timeSec: 0.0 });
  assert.equal(st.radialSwell, 0);
  // Syllable attack over 3 frames (50ms)
  for (let i = 1; i <= 3; i++) {
    st = stepSpeechThroatState(tracker, { openness: 0.78, peakHz: 190, timeSec: i * 0.016 });
  }
  const onsetSwell = st.radialSwell;
  assert.ok(onsetSwell > 0.025, 'syllable attack should immediately raise throat impulse on the exact beat');
  // Hold constant vowel -> settles cleanly with zero oscillatory wobble
  for (let i = 4; i <= 30; i++) {
    st = stepSpeechThroatState(tracker, { openness: 0.78, peakHz: 190, timeSec: i * 0.016 });
  }
  const heldSwellA = st.radialSwell;
  st = stepSpeechThroatState(tracker, { openness: 0.78, peakHz: 190, timeSec: 31 * 0.016 });
  assert.ok(onsetSwell > heldSwellA, 'syllable onset impulse should exceed settled held posture');
  assert.ok(Math.abs(st.radialSwell - heldSwellA) < 0.001, 'held vowel remains steady without fake oscillation');
  // Pause -> returns cleanly toward 0
  for (let i = 32; i <= 80; i++) {
    st = stepSpeechThroatState(tracker, { openness: 0, peakHz: 0, timeSec: i * 0.016 });
  }
  assert.ok(st.radialSwell < 0.003 && Math.abs(st.larynxShift) < 0.005, 'silence returns throat cleanly to rest');
}

// 7. Portrait neck measurement extracts true neck centerline & width from segmentation mask (with clean fallback).
{
  const src: SourceFeatures = {
    cx: 500,
    leftX: 350,
    rightX: 650,
    cheekHalfW: 150,
    y: { top: 260, brow: 380, eye: 440, nose: 530, mouth: 620, chin: 700 },
  };
  const fb = measurePortraitNeckFromMask(src, null);
  assert.equal(fb.fromMask, false);
  assert.equal(fb.neckCxU, 0.5);

  const mkNeckSeg = (cx: number, halfW: number) => {
    const size = 128;
    const alpha = new Uint8ClampedArray(size * size);
    for (let y = 0; y < size; y++) {
      const v = (y + 0.5) / size;
      if (v < 0.65 || v > 0.92) continue;
      for (let x = 0; x < size; x++) {
        const u = (x + 0.5) / size;
        if (Math.abs(u - cx) <= halfW) alpha[y * size + x] = 255;
      }
    }
    return { fullMask: { width: size, height: size, alpha } };
  };

  const slimNeck = measurePortraitNeckFromMask(src, mkNeckSeg(0.50, 0.062));
  const wideNeck = measurePortraitNeckFromMask(src, mkNeckSeg(0.515, 0.102));
  assert.equal(slimNeck.fromMask, true);
  assert.equal(wideNeck.fromMask, true);
  assert.ok(wideNeck.neckHalfWU > slimNeck.neckHalfWU * 1.45, 'segmentation neck width tracks real portrait neck');
  assert.ok(wideNeck.neckCxU > slimNeck.neckCxU + 0.008, 'segmentation tracks subtle neck centerline offset');
}

// 8. 2D neck shell hugs flush against the flattened-front 3D neck cylinder without bulging forward.
{
  const headW = 0.2;
  const rz = 0.39 * headW;
  const cylFrontDepth = 0.125 * headW;
  const resCenter = computeAlignedNeckShellZ({
    x: 0,
    neckCenterX: 0,
    neckCenterZ: 0,
    neckCylRx: 0.05,
    neckFrontDepth: cylFrontDepth + rz * 0.008,
    rz,
    tNeck: 0.5,
    neckBlend: 1,
    adamsPeakZ: 0.0044,
  });
  // Flush within ~1mm scene units of the cylinder front (never bulging ahead toward chin/face).
  assert.ok(resCenter.zNeck > cylFrontDepth && resCenter.zNeck < cylFrontDepth + 0.002,
    `2D neck center (${resCenter.zNeck}) must sit flush on cylinder front (${cylFrontDepth})`);

  const resEdge = computeAlignedNeckShellZ({
    x: 0.05,
    neckCenterX: 0,
    neckCenterZ: 0,
    neckCylRx: 0.05,
    neckFrontDepth: cylFrontDepth + rz * 0.008,
    rz,
    tNeck: 0.5,
    neckBlend: 1,
    adamsPeakZ: 0.0044,
  });
  assert.ok(resEdge.zNeck <= 0 && resEdge.bumpZ === 0, '2D neck side wraps seamlessly into cylinder edge');

  const offCenterX = 0.05 * 0.80; // |x| = 0.80r -> rounded shoulder at 0%, rounded at 33%, flat at 70%
  const roundSide = computeAlignedNeckShellZ({
    x: offCenterX,
    neckCenterX: 0,
    neckCenterZ: 0,
    neckCylRx: 0.05,
    neckFrontDepth: cylFrontDepth + rz * 0.008,
    rz,
    tNeck: 0.5,
    neckBlend: 1,
    adamsPeakZ: 0.0044,
    neckFrontFlatRatio: 0,
  });
  const wideFlatSide = computeAlignedNeckShellZ({
    x: offCenterX,
    neckCenterX: 0,
    neckCenterZ: 0,
    neckCylRx: 0.05,
    neckFrontDepth: cylFrontDepth + rz * 0.008,
    rz,
    tNeck: 0.5,
    neckBlend: 1,
    adamsPeakZ: 0.0044,
    neckFrontFlatRatio: 0.70,
  });
  assert.ok(
    wideFlatSide.zNeck > roundSide.zNeck && Math.abs(wideFlatSide.zNeck - resCenter.zNeck) < 0.0005,
    '2D neck shell flat zone widens cleanly when neckFrontFlatRatio increases to 0.70',
  );
}

console.log('projectFace.test.ts: PASS');
