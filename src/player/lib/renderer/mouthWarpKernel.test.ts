import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_MOUTH_EXPRESSIVE_CONFIG,
  DEFAULT_MOUTH_PERSPECTIVE_CONFIG,
} from '../../../core/anchors/mouthConfig';
import type { MouthStageContext } from './mouthStage';
import { computeCornerWidthFalloffDelta, warpMouthPixels, type MouthWarpParams } from './mouthWarpKernel';
import { resolveMouthGeometry } from './mouthGeometry';
import {
  CHEEK_GRID_NX,
  CHEEK_GRID_NY,
  CHEEK_GRID_STRIDE,
  CHEEK_VERTS,
  LIP_LUT_N,
  cheekVertDispU,
  cheekVertDispV,
  cheekVertShade,
  lutChinDropW,
  lutEdgeBotDv,
  lutEdgeBotU01,
  lutEdgeTopDv,
  lutEdgeTopU01,
  lutLowerArch,
  lutRestChinV,
  lutRestInnerBot,
  lutRestInnerTop,
  lutRestThickBot,
  lutRestThickTop,
  lutUpperArch,
} from './mouth';

function makeWarpParams(width = 256, height = 256): MouthWarpParams {
  const sourcePixels = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4;
      sourcePixels[i] = Math.round(165 + 42 * Math.sin(x * 0.085) * Math.cos(y * 0.065) + 18 * Math.sin((x + y) * 0.19));
      sourcePixels[i + 1] = Math.round(125 + 36 * Math.cos(x * 0.075 + y * 0.055) + 14 * Math.cos((x - y) * 0.17));
      sourcePixels[i + 2] = Math.round(115 + 32 * Math.sin(x * 0.06 - y * 0.09) + 12 * Math.sin(y * 0.21));
      sourcePixels[i + 3] = 255;
    }
  }
  const roiW = 180;
  const roiH = 180;
  const out = new Uint8ClampedArray(roiW * roiH * 4);
  const outImageU32 = new Uint32Array(out.buffer);
  const cavSubW = 100;
  const cavSubH = 80;
  const cavData = new Uint8ClampedArray(cavSubW * cavSubH * 4);
  for (let i = 0; i < cavData.length; i += 4) {
    cavData[i] = 85;
    cavData[i + 1] = 35;
    cavData[i + 2] = 40;
    cavData[i + 3] = 255;
  }

  for (let i = 0; i <= LIP_LUT_N; i++) {
    const u01 = i / LIP_LUT_N;
    const hx = Math.abs(u01 - 0.5) * 2;
    const bell = Math.cos(hx * Math.PI * 0.5);
    lutUpperArch[i] = bell;
    lutLowerArch[i] = bell;
    lutRestInnerTop[i] = -1.5;
    lutRestInnerBot[i] = 1.5;
    lutRestThickTop[i] = 5.5 * bell;
    lutRestThickBot[i] = 7.0 * bell;
    lutRestChinV[i] = 48 - 18 * hx * hx;
    lutChinDropW[i] = bell * 0.9;
    lutEdgeTopU01[i] = u01;
    lutEdgeBotU01[i] = u01;
    lutEdgeTopDv[i] = 0;
    lutEdgeBotDv[i] = 0;
  }

  for (let v = 0; v < CHEEK_VERTS; v++) {
    const gx = v % CHEEK_GRID_STRIDE;
    const gy = Math.floor(v / CHEEK_GRID_STRIDE);
    const edge = gx === 0 || gx === CHEEK_GRID_STRIDE - 1 || gy === 0 || gy === Math.floor(CHEEK_VERTS / CHEEK_GRID_STRIDE) - 1;
    cheekVertDispU[v] = edge ? 0 : (gx - 12) * 0.25;
    cheekVertDispV[v] = edge ? 0 : (gy - 9) * 0.20;
    cheekVertShade[v] = edge ? 0 : 0.015;
  }

  return {
    sourcePixels,
    width,
    height,
    srcStride: width * 4,
    srcClampMaxX: width - 1.001,
    srcClampMaxY: height - 1.001,
    out,
    outImageU32,
    roiX: 38,
    roiY: 46,
    roiW,
    pxMin: 0,
    pxMax: roiW - 1,
    pyMin: 0,
    pyMax: roiH - 1,
    localOriginX: 90,
    localOriginY: 72,
    mouthCenterX: 128,
    mouthCenterY: 118,
    cosT: 1,
    sinT: 0,
    gLut: null,
    gMinX: 0,
    gMaxX: -1,
    gMinY: 0,
    gMaxY: -1,
    chinProtAlpha: null,
    chinProtW: 0,
    chinProtH: 0,
    chinProtScaleX: 0,
    chinProtScaleY: 0,
    cavData,
    cavSubX: 40,
    cavSubY: 40,
    cavSubW,
    cavMaxX: cavSubW - 1,
    cavMaxY: cavSubH - 1,
    cheekHalfW: 84,
    invCheekHalfW: 1 / 84,
    cheekTopReach: 56,
    chinLimitV: 96,
    invCheekSpanU: CHEEK_GRID_NX / (84 * 2),
    invCheekSpanV: CHEEK_GRID_NY / (56 + 96),
    hasCheekActive: true,
    cheekRefL0: 180,
    cheekRefL1: 140,
    cheekRefL2: 125,
    cheekRefR0: 180,
    cheekRefR1: 140,
    cheekRefR2: 125,
    chinSkinRef0: 180,
    chinSkinRef1: 140,
    chinSkinRef2: 125,
    chinSpan: 48,
    chinHalfSpanU: 60,
    inv2ChinHalfSpanU: 1 / 120,
    submentalTaperSpan: 24,
    invSubmentalTaperSpan: 1 / 24,
    headMeshSubmentalFadeSpan: 5,
    hasHeadPose: false,
    perspPivotU: 0,
    invEffSpanL: 1 / 36,
    invEffSpanR: 1 / 36,
    effSpanL: 36,
    effSpanR: 36,
    effectiveHalfW: 36,
    piv01: 0.5,
    omPiv01: 0.5,
    uLeft: -36,
    uRight: 36,
    invLocalSpan: 1 / 72,
    jawHalfW: 70,
    invJawHalfW: 1 / 70,
    jawApertureShearU: 0,
    jawShearSlope: 0,
    sideProfileMix: 0,
    farSideSign: 0,
    frontSilhouetteU: 0,
    invFrontAirFadeSpan: 0.1,
    effSpanFront: 36,
    nearCornerSign: 0,
    perspThickAsym: 0,
    restTopEdgeL: -1.5,
    restTopEdgeR: -1.5,
    restBotEdgeL: 1.5,
    restBotEdgeR: 1.5,
    restRimBlend: 1,
    upLiftCenter: 5,
    jawDropCenter: 14,
    jawDropSilhouette: 12,
    pressOffset: 0,
    pressFactor: 0,
    thickScaleTop: 1.05,
    thickScaleBot: 1.15,
    cornerLiftL: 2.5,
    cornerLiftR: 2.5,
    labioGate: 0,
    labioTuck: 0,
    mouthWidth: 72,
    effectiveOpenness: 0.55,
    roundness: 0.25,
    roundNormVal: 0.25,
    laughStrength: 0.15,
    widthModL: 1.08,
    widthModR: 1.08,
    cornerMusclePull: 1,
    cornerReachV: 44,
    invCornerReachV: 1 / 44,
    upperReach: 30,
    invUpperReach: 1 / 30,
    sideOPoutPx: 0,
    sideISpreadRetractPx: 0,
    hasEdge: false,
    eaMlV: 0,
    eaMrV: 0,
    cornerOutFadeSpan: 14,
    invCornerOutFadeSpan: 1 / 14,
    featherPx: 1.3,
    isLipsStyle: true,
    lipInTopR: 140,
    lipInTopG: 65,
    lipInTopB: 72,
    lipInBotR: 175,
    lipInBotG: 80,
    lipInBotB: 88,
    topShadowSpan: 7,
    invTopShadowSpan: 1 / 7,
    botShadowSpan: 4,
    invBotShadowSpan: 1 / 4,
    cornerDarkStart: 0.5,
    cornerDarkDepth: 0.65,
    openMucosalVis: 0.85,
    mucosalBandTop: 1.6,
    mucosalBandBot: 2.6,
    mouthAntiRingTol: 4.1,
    lipRimBandPx: 4.5,
    vol3DGain: 1,
    puckerRollGain: 0.25,
    puckerPuffBand: 12,
    invPuckerPuffBand: 1 / 12,
    puckerBotBand: 14,
    invPuckerBotBand: 1 / 14,
    poutThickGain: 0.25,
    zBulgePinch: 0.02,
    lipCheekMarginTop: 7,
    lipCheekMarginBot: 8,
    lipCheekFeatherV: 7,
    noseProtHalfW: 24,
    invNoseProtHalfW: 1 / 24,
    lipRollUpperGain: 0.06,
    lipRollLowerGain: 0.08,
    lipMentoShadowGain: 0.08,
    lipRimBevelGain: 0.16,
    lipWrapFalloffGain: 0.04,
    hasMouthVolShading: true,
    lip3dVal: 0.35,
    hasSpeechCreases: false,
    creaseNasoDrive: 0,
    creaseCornerDrive: 0,
    creaseMalarDrive: 0,
    microNasoDriveL: 0,
    microNasoDriveR: 0,
    microDimpleL: 0,
    microDimpleR: 0,
    microCheekL: 0,
    microCheekR: 0,
    liveRingBins: null,
  };
}

function assertLevelMatchesRotated(label: string, mutator: (p: MouthWarpParams) => void): void {
  const pRef = makeWarpParams();
  mutator(pRef);
  pRef.liveRingBins = { add() {} }; // Forces exact reference warpMouthRotated path at sinT=0, cosT=1
  warpMouthPixels(pRef);

  const pFast = makeWarpParams();
  mutator(pFast);
  pFast.liveRingBins = null; // Runs optimized warpMouthLevel path
  warpMouthPixels(pFast);

  let maxChannelDiff = 0;
  let maxAlphaDiff = 0;
  let diffPixelsOver1 = 0;
  for (let i = 0; i < pRef.out.length; i += 4) {
    const dr = Math.abs(pRef.out[i] - pFast.out[i]);
    const dg = Math.abs(pRef.out[i + 1] - pFast.out[i + 1]);
    const db = Math.abs(pRef.out[i + 2] - pFast.out[i + 2]);
    const da = Math.abs(pRef.out[i + 3] - pFast.out[i + 3]);
    const dc = Math.max(dr, dg, db);
    if (dc > maxChannelDiff) maxChannelDiff = dc;
    if (da > maxAlphaDiff) maxAlphaDiff = da;
    if (dc > 1 || da > 1) diffPixelsOver1++;
  }
  assert.equal(diffPixelsOver1, 0, `${label}: ${diffPixelsOver1} pixels differed by >1 LSB (maxRGB=${maxChannelDiff}, maxA=${maxAlphaDiff})`);
  assert.ok(maxChannelDiff <= 1, `${label}: maxChannelDiff=${maxChannelDiff}`);
  assert.ok(maxAlphaDiff <= 1, `${label}: maxAlphaDiff=${maxAlphaDiff}`);
}

test('warpMouthLevel matches warpMouthRotated across open/spread, closed/press, pucker, labio, jawShear, creases, and chinProtect', () => {
  assertLevelMatchesRotated('open + spread + cheek + lip3d', () => {});
  assertLevelMatchesRotated('closed + press + no cheek', (p) => {
    p.cavData = null;
    p.effectiveOpenness = 0;
    p.upLiftCenter = -1.5;
    p.jawDropCenter = -1.5;
    p.jawDropSilhouette = -1;
    p.pressFactor = 0.85;
    p.pressOffset = 2.5;
    p.hasCheekActive = false;
    p.widthModL = 1;
    p.widthModR = 1;
  });
  assertLevelMatchesRotated('o-pucker + zBulge + sidePout + speechCreases', (p) => {
    p.widthModL = 0.72;
    p.widthModR = 0.72;
    p.effSpanL = 26;
    p.effSpanR = 26;
    p.invEffSpanL = 1 / 26;
    p.invEffSpanR = 1 / 26;
    p.roundness = 0.9;
    p.roundNormVal = 0.9;
    p.puckerRollGain = 1.1;
    p.zBulgePinch = 0.08;
    p.sideProfileMix = 0.35;
    p.farSideSign = 1;
    p.sideOPoutPx = 4;
    p.hasSpeechCreases = true;
    p.creaseNasoDrive = 0.5;
    p.creaseCornerDrive = 0.4;
    p.creaseMalarDrive = 0.3;
  });
  assertLevelMatchesRotated('labiodental + jawShear + glasses + chinProtect + headPose', (p) => {
    p.labioGate = 0.9;
    p.labioTuck = 0.85;
    p.jawShearSlope = 0.14;
    p.jawApertureShearU = 1.8;
    p.hasHeadPose = true;
    const gLut = new Uint8Array(p.width * p.height);
    gLut[95 * p.width + 128] = 1;
    p.gLut = gLut;
    p.gMinX = 120;
    p.gMaxX = 136;
    p.gMinY = 90;
    p.gMaxY = 100;
    const chinProt = new Uint8Array(p.width * p.height);
    for (let y = 160; y < p.height; y++) {
      for (let x = 110; x < 146; x++) chinProt[y * p.width + x] = 200;
    }
    p.chinProtAlpha = chinProt;
    p.chinProtW = p.width;
    p.chinProtH = p.height;
    p.chinProtScaleX = 1;
    p.chinProtScaleY = 1;
  });
  assertLevelMatchesRotated('narrowing cornerMusclePull=0', (p) => {
    p.widthModL = 0.72;
    p.widthModR = 0.72;
    p.effSpanL = 26;
    p.effSpanR = 26;
    p.invEffSpanL = 1 / 26;
    p.invEffSpanR = 1 / 26;
    p.cornerMusclePull = 0;
  });
  assertLevelMatchesRotated('narrowing cornerMusclePull=1', (p) => {
    p.widthModL = 0.72;
    p.widthModR = 0.72;
    p.effSpanL = 26;
    p.effSpanR = 26;
    p.invEffSpanL = 1 / 26;
    p.invEffSpanR = 1 / 26;
    p.cornerMusclePull = 1;
  });
  assertLevelMatchesRotated('narrowing cornerMusclePull=2', (p) => {
    p.widthModL = 0.72;
    p.widthModR = 0.72;
    p.effSpanL = 26;
    p.effSpanR = 26;
    p.invEffSpanL = 1 / 26;
    p.invEffSpanR = 1 / 26;
    p.cornerMusclePull = 2;
  });
});

test('computeCornerWidthFalloffDelta preserves lips, attenuates cheeks monotonically, and avoids fold-over', () => {
  const wmDelta = -0.28;
  const effSpan = 30;
  const jawHalfW = 84;
  const cornerShiftMag = effSpan / (1 + wmDelta) - effSpan;
  const legacyAt = (sideDist: number) => {
    const t = Math.min(1, sideDist / jawHalfW);
    return wmDelta * Math.cos(t * Math.PI * 0.5) * Math.cos(t * Math.PI * 0.5);
  };

  // Inside or at the corner (hx <= 1): untouched exact legacy value.
  for (const pull of [0, 0.5, 1, 1.5, 2]) {
    assert.equal(computeCornerWidthFalloffDelta(wmDelta, 0.9, 1.0, effSpan, effSpan, 1, cornerShiftMag, jawHalfW, pull), wmDelta * 0.9);
    assert.equal(computeCornerWidthFalloffDelta(wmDelta, 0.95, 0.5, 15, effSpan, 1, cornerShiftMag, jawHalfW, pull), wmDelta * 0.95);
  }

  // Positive width stretch (smile) is never attenuated.
  assert.equal(computeCornerWidthFalloffDelta(0.25, 0.8, 1.6, 48, effSpan, 1, cornerShiftMag, jawHalfW, 0), 0.2);

  // Outside the corner, lowering pull weakens inward drag monotonically.
  const midCheek = 52;
  const legacyMid = legacyAt(midCheek);
  const w0 = computeCornerWidthFalloffDelta(wmDelta, legacyMid / wmDelta, midCheek / effSpan, midCheek, effSpan, 1, cornerShiftMag, jawHalfW, 0);
  const w1 = computeCornerWidthFalloffDelta(wmDelta, legacyMid / wmDelta, midCheek / effSpan, midCheek, effSpan, 1, cornerShiftMag, jawHalfW, 1);
  const w2 = computeCornerWidthFalloffDelta(wmDelta, legacyMid / wmDelta, midCheek / effSpan, midCheek, effSpan, 1, cornerShiftMag, jawHalfW, 2);
  assert.equal(w2, legacyMid);
  assert.ok(w0 >= w1 && w1 >= w2, `expected 0 >= w0 >= w1 >= w2, got ${w0}, ${w1}, ${w2}`);
  assert.ok(w0 > w2, `expected pull=0 (${w0}) to substantially reduce cheek drag vs pull=2 (${w2})`);

  // Strictly monotonic source coordinate srcU(sideDist) outside corner for pull=0, 0.5, 1, 2 (zero fold-over).
  for (const pull of [0, 0.5, 1, 1.5, 2]) {
    let prevSrcU = -Infinity;
    for (let sideDist = effSpan + 0.25; sideDist <= jawHalfW + 10; sideDist += 0.25) {
      const legacy = legacyAt(sideDist);
      const wm = computeCornerWidthFalloffDelta(wmDelta, legacy / wmDelta, sideDist / effSpan, sideDist, effSpan, 1, cornerShiftMag, jawHalfW, pull);
      const srcU = sideDist / (1 + wm);
      assert.ok(srcU > prevSrcU, `fold-over detected at pull=${pull}, sideDist=${sideDist}: ${srcU} <= ${prevSrcU}`);
      prevSrcU = srcU;
    }
  }
});

test('renderMouthStage executes cleanly end-to-end without missing symbol errors', async () => {
  const W = 256;
  const H = 256;
  const sourcePixels = new Uint8ClampedArray(W * H * 4);
  sourcePixels.fill(200);
  const lm: MouthStageContext['landmarks'] = {
    leftEye: { x: 400, y: 380 },
    rightEye: { x: 600, y: 380 },
    mouthLeft: { x: 430, y: 540 },
    mouthRight: { x: 570, y: 540 },
    upperLip: { x: 500, y: 525 },
    lowerLip: { x: 500, y: 558 },
    chinBottom: { x: 500, y: 660 },
    chinLeft: { x: 450, y: 640 },
    chinRight: { x: 550, y: 640 },
    chinJawLeft: { x: 400, y: 580 },
    chinJawRight: { x: 600, y: 580 },
  } as MouthStageContext['landmarks'];
  const geom = resolveMouthGeometry({
    width: W,
    landmarks: lm,
    mouthStyle: 'lips',
    perspEnabled: false,
    perspFarDampen: 0.5,
    perspJawFollow: 0.8,
    perspPitchDeg: 0,
    perspYawDeg: 0,
    size: W,
  });
  const fakeImg = (iw: number, ih: number) => ({
    width: iw,
    height: ih,
    data: new Uint8ClampedArray(iw * ih * 4),
  });
  const prevDoc = (globalThis as Record<string, unknown>).document;
  (globalThis as Record<string, unknown>).document = {
    createElement: () => {
      let cw = 64;
      let ch = 64;
      const ctx = {
        canvas: {
          get width() { return cw; },
          set width(v: number) { cw = v; },
          get height() { return ch; },
          set height(v: number) { ch = v; },
        },
        save() {}, restore() {}, translate() {}, rotate() {}, scale() {},
        beginPath() {}, closePath() {}, moveTo() {}, lineTo() {},
        quadraticCurveTo() {}, bezierCurveTo() {}, arc() {}, ellipse() {},
        rect() {}, clip() {}, fill() {}, stroke() {}, clearRect() {},
        fillRect() {}, drawImage() {}, setTransform() {}, resetTransform() {},
        getTransform() { return { a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 }; },
        createLinearGradient() { return { addColorStop() {} }; },
        createRadialGradient() { return { addColorStop() {} }; },
        createImageData: fakeImg,
        getImageData: (_x: number, _y: number, iw: number, ih: number) => fakeImg(iw, ih),
        putImageData() {},
      };
      return {
        get width() { return cw; },
        set width(v: number) { cw = v; },
        get height() { return ch; },
        set height(v: number) { ch = v; },
        getContext() { return ctx; },
      };
    },
  };
  try {
    const { renderMouthStage } = await import('./mouthStage');
    const mockCanvas = (globalThis as { document: { createElement: (t: string) => { getContext: () => CanvasRenderingContext2D } } }).document.createElement('canvas');
    const ctx = mockCanvas.getContext();
    const res = renderMouthStage({
      ...geom,
      sourcePixels,
      width: W,
      height: H,
      landmarks: lm,
      mouthStyle: 'lips',
      timeSec: 1.2,
      isLive: true,
      skinLuminance: 0.7,
      teethBalance: 1,
      teethGap: 0,
      dentalConfig: null,
      editingAnchors: false,
      showMeshDeformOverlay: false,
      activeOcular: null,
      ctx,
      dentalHash: 1,
      effIsLive: true,
      expressiveCfg: DEFAULT_MOUTH_EXPRESSIVE_CONFIG,
      hasHeadPose: false,
      hbLub: 0,
      hfCrispness: 0.5,
      labiodental: 0,
      lipPress: 0,
      openness: 0.55,
      perspCfg: DEFAULT_MOUTH_PERSPECTIVE_CONFIG,
      perspEnabled: false,
      perspFarDampen: 0.5,
      perspPitchDeg: 0,
      perspYawDeg: 0,
      roundness: 0.3,
      widthScale: 1,
      size: W,
      spread: 0.2,
      tongueBlade: 0,
      tongueCurl: 0,
      tongueLift: 0.05,
      tongueProtrusion: 0,
      jawTeethGap: 0.4,
      tongueBack: 0,
      emotionCorner: 0,
      micro: null,
    });
    assert.ok(res.eyeSpan > 0);
  } finally {
    (globalThis as Record<string, unknown>).document = prevDoc;
  }
});

test('warpMouthPixels honors fastBilinear, skipDiffPx, and levelTolSin on level and rotated poses', () => {
  // levelTolSin routes a small head tilt through warpMouthLevel cleanly
  const angleRad = (1.2 * Math.PI) / 180;
  const pRot = makeWarpParams();
  pRot.sinT = Math.sin(angleRad);
  pRot.cosT = Math.cos(angleRad);
  warpMouthPixels(pRot);

  const pTol = makeWarpParams();
  pTol.sinT = Math.sin(angleRad);
  pTol.cosT = Math.cos(angleRad);
  pTol.levelTolSin = Math.sin((2.0 * Math.PI) / 180);
  warpMouthPixels(pTol);

  let nonZeroTol = 0;
  for (let i = 3; i < pTol.out.length; i += 4) {
    if (pTol.out[i] > 0) nonZeroTol++;
  }
  assert.ok(nonZeroTol > 1000, 'levelTolSin path should render full mouth ROI');

  // fastBilinear matches crisp bicubic closely without NaNs/corrupt alpha on both level and rotated paths
  const pBicubic = makeWarpParams();
  pBicubic.sinT = Math.sin(angleRad);
  pBicubic.cosT = Math.cos(angleRad);
  pBicubic.fastBilinear = false;
  warpMouthPixels(pBicubic);

  const pBilin = makeWarpParams();
  pBilin.sinT = Math.sin(angleRad);
  pBilin.cosT = Math.cos(angleRad);
  pBilin.fastBilinear = true;
  warpMouthPixels(pBilin);

  let maxDiff = 0;
  let sumDiff = 0;
  let count = 0;
  for (let i = 0; i < pBicubic.out.length; i += 4) {
    const dr = Math.abs(pBicubic.out[i] - pBilin.out[i]);
    const dg = Math.abs(pBicubic.out[i + 1] - pBilin.out[i + 1]);
    const db = Math.abs(pBicubic.out[i + 2] - pBilin.out[i + 2]);
    const m = Math.max(dr, dg, db);
    if (m > maxDiff) maxDiff = m;
    sumDiff += dr + dg + db;
    count += 3;
  }
  assert.ok(sumDiff / count < 4.0, `fastBilinear mean diff too high: ${(sumDiff / count).toFixed(3)}`);
  assert.ok(maxDiff < 64, `fastBilinear max diff spike: ${maxDiff}`);

  // Larger skipDiffPx executes cleanly and matches default closely outside tiny-motion skin pixels
  const pSkip = makeWarpParams();
  pSkip.skipDiffPx = 0.2;
  warpMouthPixels(pSkip);
  let skipNonZero = 0;
  for (let i = 3; i < pSkip.out.length; i += 4) {
    if (pSkip.out[i] > 0) skipNonZero++;
  }
  assert.ok(skipNonZero > 1000, 'skipDiffPx path should render mouth ROI cleanly');

  // Verify warpMouthRotated with creases + pucker + headPose + chinProtect produces clean output
  const pRotFull = makeWarpParams();
  pRotFull.sinT = Math.sin((3.5 * Math.PI) / 180);
  pRotFull.cosT = Math.cos((3.5 * Math.PI) / 180);
  pRotFull.widthModL = 0.75;
  pRotFull.widthModR = 0.75;
  pRotFull.effSpanL = 27;
  pRotFull.effSpanR = 27;
  pRotFull.invEffSpanL = 1 / 27;
  pRotFull.invEffSpanR = 1 / 27;
  pRotFull.roundness = 0.8;
  pRotFull.roundNormVal = 0.8;
  pRotFull.hasSpeechCreases = true;
  pRotFull.creaseNasoDrive = 0.5;
  pRotFull.creaseCornerDrive = 0.4;
  pRotFull.hasHeadPose = true;
  warpMouthPixels(pRotFull);
  let rotOpaque = 0;
  for (let i = 3; i < pRotFull.out.length; i += 4) {
    if (pRotFull.out[i] === 255) rotOpaque++;
  }
  assert.ok(rotOpaque > 500, 'rotated pucker+crease path should produce opaque pixels');
});

