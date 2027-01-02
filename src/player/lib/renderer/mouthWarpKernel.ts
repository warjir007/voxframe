// Extracted, V8-TurboFan-optimized pixel warp kernel for renderMouthStage.
// Separated from mouthStage.ts so both renderMouthStage and the hot pixel
// loops stay well below V8 TurboFan's bytecode optimization limit.
// Pure performance refactor: zero visual, timing, or anchoring changes.

import { sampleChinProtectMask01 } from './chinProtectMask';
import {
  LUT_BELL_N,
  sampleCrispBicubicInto,
  smoothstep,
} from './math';
import { samplePerioralCreaseShade, type NasoAnchorPath } from './mouthSkin';
import {
  CHEEK_GRID_NX,
  CHEEK_GRID_NY,
  CHEEK_GRID_STRIDE,
  LIP_LUT_N,
  LUT_COS_BELL,
  LUT_JAW_ARCH,
  LUT_SIN_BELL,
  _rgbScratch,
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

const IS_LITTLE_ENDIAN = new Uint8Array(new Uint32Array([1]).buffer)[0] === 1;
const CHEEK_CELL_COUNT = CHEEK_GRID_NX * CHEEK_GRID_NY;

let _activeSkipDiffPx = 0.045;
let _activeNegSkipDiffPx = -0.045;
let _activeFastBilinear = false;

function sampleBilinearRgbInto(
  src: Uint8ClampedArray,
  width: number,
  height: number,
  x: number,
  y: number,
  out: [number, number, number] | Float64Array
): void {
  const maxX = width - 1.001;
  const maxY = height - 1.001;
  const sx = x < 0 ? 0 : x > maxX ? maxX : x;
  const sy = y < 0 ? 0 : y > maxY ? maxY : y;
  const x0 = sx | 0;
  const y0 = sy | 0;
  const fx = sx - x0;
  const fy = sy - y0;
  const omx = 1 - fx;
  const omy = 1 - fy;
  const w00 = omx * omy;
  const w10 = fx * omy;
  const w01 = omx * fy;
  const w11 = fx * fy;
  const stride = width * 4;
  const i00 = y0 * stride + x0 * 4;
  const i10 = i00 + 4;
  const i01 = i00 + stride;
  const i11 = i01 + 4;
  out[0] = src[i00] * w00 + src[i10] * w10 + src[i01] * w01 + src[i11] * w11;
  out[1] = src[i00 + 1] * w00 + src[i10 + 1] * w10 + src[i01 + 1] * w01 + src[i11 + 1] * w11;
  out[2] = src[i00 + 2] * w00 + src[i10 + 2] * w10 + src[i01 + 2] * w01 + src[i11 + 2] * w11;
}

export interface LiveRingBinsSink {
  add(
    t01: number,
    u: number,
    outerTop: number,
    top: number,
    bot: number,
    outerBot: number
  ): void;
}

export interface MouthWarpParams {
  sourcePixels: Uint8ClampedArray;
  width: number;
  height: number;
  srcStride: number;
  srcClampMaxX: number;
  srcClampMaxY: number;
  out: Uint8ClampedArray;
  outImageU32: Uint32Array;
  roiX: number;
  roiY: number;
  roiW: number;
  pxMin: number;
  pxMax: number;
  pyMin: number;
  pyMax: number;
  localOriginX: number;
  localOriginY: number;
  mouthCenterX: number;
  mouthCenterY: number;
  cosT: number;
  sinT: number;

  gLut: Uint8Array | Int8Array | Uint8ClampedArray | null;
  gMinX: number;
  gMaxX: number;
  gMinY: number;
  gMaxY: number;

  chinProtAlpha: Uint8Array | Uint8ClampedArray | null;
  chinProtW: number;
  chinProtH: number;
  chinProtScaleX: number;
  chinProtScaleY: number;

  cavData: Uint8ClampedArray | null;
  cavSubX: number;
  cavSubY: number;
  cavSubW: number;
  cavMaxX: number;
  cavMaxY: number;

  cheekHalfW: number;
  invCheekHalfW: number;
  cheekTopReach: number;
  chinLimitV: number;
  invCheekSpanU: number;
  invCheekSpanV: number;
  hasCheekActive: boolean;
  cheekRefL0: number;
  cheekRefL1: number;
  cheekRefL2: number;
  cheekRefR0: number;
  cheekRefR1: number;
  cheekRefR2: number;

  chinSkinRef0: number;
  chinSkinRef1: number;
  chinSkinRef2: number;
  chinSpan: number;
  chinHalfSpanU: number;
  inv2ChinHalfSpanU: number;
  submentalTaperSpan: number;
  invSubmentalTaperSpan: number;
  headMeshSubmentalFadeSpan: number;
  hasHeadPose: boolean;

  perspPivotU: number;
  invEffSpanL: number;
  invEffSpanR: number;
  effSpanL: number;
  effSpanR: number;
  effectiveHalfW: number;
  piv01: number;
  omPiv01: number;
  uLeft: number;
  uRight: number;
  invLocalSpan: number;
  jawHalfW: number;
  invJawHalfW: number;
  jawApertureShearU: number;
  jawShearSlope: number;
  sideProfileMix: number;
  farSideSign: number;
  frontSilhouetteU: number;
  invFrontAirFadeSpan: number;
  effSpanFront: number;
  nearCornerSign: number;
  perspThickAsym: number;

  restTopEdgeL: number;
  restTopEdgeR: number;
  restBotEdgeL: number;
  restBotEdgeR: number;
  restRimBlend: number;
  upLiftCenter: number;
  jawDropCenter: number;
  jawDropSilhouette: number;
  pressOffset: number;
  pressFactor: number;
  thickScaleTop: number;
  thickScaleBot: number;
  cornerLiftL: number;
  cornerLiftR: number;
  labioGate: number;
  labioTuck: number;
  mouthWidth: number;
  effectiveOpenness: number;
  roundness: number;
  roundNormVal: number;
  laughStrength: number;
  widthModL: number;
  widthModR: number;
  cornerReachV: number;
  invCornerReachV: number;
  upperReach: number;
  invUpperReach: number;
  sideOPoutPx: number;
  sideISpreadRetractPx: number;
  cornerMusclePull: number;

  hasEdge: boolean;
  eaMlV: number;
  eaMrV: number;
  cornerOutFadeSpan: number;
  invCornerOutFadeSpan: number;

  featherPx: number;
  isLipsStyle: boolean;
  lipInTopR: number;
  lipInTopG: number;
  lipInTopB: number;
  lipInBotR: number;
  lipInBotG: number;
  lipInBotB: number;
  topShadowSpan: number;
  invTopShadowSpan: number;
  botShadowSpan: number;
  invBotShadowSpan: number;
  cornerDarkStart: number;
  cornerDarkDepth: number;
  openMucosalVis: number;
  mucosalBandTop: number;
  mucosalBandBot: number;
  mouthAntiRingTol: number;
  lipRimBandPx: number;

  vol3DGain: number;
  puckerRollGain: number;
  puckerPuffBand: number;
  invPuckerPuffBand: number;
  puckerBotBand: number;
  invPuckerBotBand: number;
  poutThickGain: number;
  zBulgePinch: number;
  lipCheekMarginTop: number;
  lipCheekMarginBot: number;
  lipCheekFeatherV: number;
  noseProtHalfW: number;
  invNoseProtHalfW: number;
  lipRollUpperGain: number;
  lipRollLowerGain: number;
  lipMentoShadowGain: number;
  lipRimBevelGain: number;
  lipWrapFalloffGain: number;
  hasMouthVolShading: boolean;
  lip3dVal: number;

  hasSpeechCreases: boolean;
  creaseNasoDrive: number;
  creaseCornerDrive: number;
  creaseMalarDrive: number;
  microNasoDriveL: number;
  microNasoDriveR: number;
  microDimpleL: number;
  microDimpleR: number;
  microCheekL: number;
  microCheekR: number;
  /** User-anchored nasolabial fold paths (mouth-local normalised), null = legacy fixed geometry. */
  nasoPathL?: NasoAnchorPath | null;
  nasoPathR?: NasoAnchorPath | null;
  nasoWidthMul?: number;

  liveRingBins: LiveRingBinsSink | null;
  levelTolSin?: number;
  fastBilinear?: boolean;
  skipDiffPx?: number;
  /** Normalized 2D TMJ posterior arc recession (0 at rest..~0.14 wide open). */
  jawTmjRecess?: number;
}

// Reusable per-column cache for the dominant level-mouth path (sinT ≈ 0).
let colCap = 0;
let colU = new Float64Array(0);
let colAbsU = new Float64Array(0);
let colUFromPiv = new Float64Array(0);
let colIsRight = new Uint8Array(0);
let colHx = new Float64Array(0);
let colLipArch = new Float64Array(0);
let colRestMidOut = new Float64Array(0);
let colRestMidSide = new Uint8Array(0);
let colFrontAirClamp = new Float64Array(0);
let colTopEdge = new Float64Array(0);
let colBotEdge = new Float64Array(0);
let colDefThickTop = new Float64Array(0);
let colDefThickBot = new Float64Array(0);
let colInvDefThickTop = new Float64Array(0);
let colInvDefThickBot = new Float64Array(0);
let colInvBodySpan = new Float64Array(0);
let colInvSlitSpan = new Float64Array(0);
let colOuterTopEdge = new Float64Array(0);
let colOuterBotEdge = new Float64Array(0);
let colRestChinV = new Float64Array(0);
let colEffMandibleW = new Float64Array(0);
let colDeformedChinV = new Float64Array(0);
let colWmDeltaFree = new Float64Array(0);
let colTargetSrcInnerTop = new Float64Array(0);
let colTargetSrcInnerBot = new Float64Array(0);
let colTargetSrcOuterTop = new Float64Array(0);
let colTargetSrcOuterBot = new Float64Array(0);
let colRestThickTopAtU = new Float64Array(0);
let colRestThickBotAtU = new Float64Array(0);
let colEffRestChinV = new Float64Array(0);
let colCornerZ2 = new Float64Array(0);
let colCornerZActive = new Uint8Array(0);
let colCornerFadeU = new Float64Array(0);
let colLipBandActive = new Uint8Array(0);
let colSrcUStart = new Float64Array(0);

// Pre-baked frame rest LUTs (combining restRimBlend + thickness once per frame).
const lutFrameInTop = new Float64Array(LIP_LUT_N + 1);
const lutFrameInBot = new Float64Array(LIP_LUT_N + 1);
const lutFrameOutTop = new Float64Array(LIP_LUT_N + 1);
const lutFrameOutBot = new Float64Array(LIP_LUT_N + 1);
let _edgeInTopL = 0;
let _edgeInTopR = 0;
let _edgeInBotL = 0;
let _edgeInBotR = 0;
let _restMidL = 0;
let _restMidR = 0;

// Exact cheek-grid cell activity & per-row linear endpoint slopes (bit-exact bilinear).
const cheekCellNonZero = new Uint8Array(CHEEK_CELL_COUNT);
const cheekRowNonZero = new Uint8Array(CHEEK_GRID_NY);
const rowCheekCellAct = new Uint8Array(CHEEK_GRID_NX);
const rowCheekU0 = new Float64Array(CHEEK_GRID_NX);
const rowCheekDU = new Float64Array(CHEEK_GRID_NX);
const rowCheekV0 = new Float64Array(CHEEK_GRID_NX);
const rowCheekDV = new Float64Array(CHEEK_GRID_NX);
const rowCheekS0 = new Float64Array(CHEEK_GRID_NX);
const rowCheekDS = new Float64Array(CHEEK_GRID_NX);

// Per-column cheek-grid mapping (constant across rows for sinT ≈ 0).
let colCheekCell = new Int16Array(0);
let colCheekTx = new Float64Array(0);
let colCheekLatGuardActive = new Uint8Array(0);
let colCheekOuterRimT = new Float64Array(0);
let colChinStopV = new Float64Array(0);
// Cell horizontal column ranges in [cMin..cMax] for fast cell skipping.
const cellColStart = new Int32Array(CHEEK_GRID_NX);
const cellColEnd = new Int32Array(CHEEK_GRID_NX);

// Cached summary bounds computed by buildLevelColCache.
let _bandMinV = 0;
let _bandMaxV = 0;
let _upZoneMaxV = -1e9;
let _chinZoneMinV = 1e9;
let _minUpperStopV = 1e9;
let _maxWmShift = 0;
let _minRestMid = 0;
let _maxRestMid = 0;
let _lipMinTop = 0;
let _lipMaxBot = 0;
let _lipBandMinC = 0;
let _lipBandMaxC = -1;
let _mouthSpanMinC = 0;
let _mouthSpanMaxC = -1;
let _flankMinChinVL = 1e9;
let _flankMaxStopVL = -1e9;
let _flankMinChinVR = 1e9;
let _flankMaxStopVR = -1e9;
let _latCenterMinC = 0;
let _latCenterMaxC = -1;

// Module-level per-row scalars (keep hot row function arity <= 5 args).
let _rowPy = 0;
let _rowGy = 0;
let _rowGyOff = 0;
let _rowBasePx = 0;
let _rowPxBase = 0;
let _rowGlassesOff = -1;
let _rowCheekActive = false;
let _rowCanShiftU = false;
let _rowHasPout = false;
let _rowHasSpread = false;
let _rowCanSkipU = false;
let _rowCosL = 0;
let _rowCosR = 0;
let _rowPoutCosL = 0;
let _rowPoutCosR = 0;

// Cached Uint32Array view over sourcePixels (invalidated only if buffer changes).
let _cachedSrcRef: Uint8ClampedArray | null = null;
let _cachedSrcU32: Uint32Array | null = null;
function getSrcU32(src: Uint8ClampedArray): Uint32Array | null {
  if (!IS_LITTLE_ENDIAN) return null;
  if ((src.byteOffset & 3) !== 0 || (src.byteLength & 3) !== 0) return null;
  if (_cachedSrcRef === src && _cachedSrcU32 !== null) return _cachedSrcU32;
  _cachedSrcRef = src;
  _cachedSrcU32 = new Uint32Array(src.buffer, src.byteOffset, src.byteLength >>> 2);
  return _cachedSrcU32;
}

function ensureColBuffers(n: number): void {
  if (n <= colCap) return;
  colCap = Math.max(512, n + 128);
  colU = new Float64Array(colCap);
  colAbsU = new Float64Array(colCap);
  colUFromPiv = new Float64Array(colCap);
  colIsRight = new Uint8Array(colCap);
  colHx = new Float64Array(colCap);
  colLipArch = new Float64Array(colCap);
  colRestMidOut = new Float64Array(colCap);
  colRestMidSide = new Uint8Array(colCap);
  colFrontAirClamp = new Float64Array(colCap);
  colTopEdge = new Float64Array(colCap);
  colBotEdge = new Float64Array(colCap);
  colDefThickTop = new Float64Array(colCap);
  colDefThickBot = new Float64Array(colCap);
  colInvDefThickTop = new Float64Array(colCap);
  colInvDefThickBot = new Float64Array(colCap);
  colInvBodySpan = new Float64Array(colCap);
  colInvSlitSpan = new Float64Array(colCap);
  colOuterTopEdge = new Float64Array(colCap);
  colOuterBotEdge = new Float64Array(colCap);
  colRestChinV = new Float64Array(colCap);
  colEffMandibleW = new Float64Array(colCap);
  colDeformedChinV = new Float64Array(colCap);
  colWmDeltaFree = new Float64Array(colCap);
  colTargetSrcInnerTop = new Float64Array(colCap);
  colTargetSrcInnerBot = new Float64Array(colCap);
  colTargetSrcOuterTop = new Float64Array(colCap);
  colTargetSrcOuterBot = new Float64Array(colCap);
  colRestThickTopAtU = new Float64Array(colCap);
  colRestThickBotAtU = new Float64Array(colCap);
  colEffRestChinV = new Float64Array(colCap);
  colCornerZ2 = new Float64Array(colCap);
  colCornerZActive = new Uint8Array(colCap);
  colCornerFadeU = new Float64Array(colCap);
  colLipBandActive = new Uint8Array(colCap);
  colSrcUStart = new Float64Array(colCap);
  colCheekCell = new Int16Array(colCap);
  colCheekTx = new Float64Array(colCap);
  colCheekLatGuardActive = new Uint8Array(colCap);
  colCheekOuterRimT = new Float64Array(colCap);
  colChinStopV = new Float64Array(colCap);
}

// Fast inlineable LUT helpers.
function lutLip(lut: Float32Array | Float64Array, u01: number): number {
  if (u01 <= 0) return lut[0];
  if (u01 >= 1) return lut[LIP_LUT_N];
  const f = u01 * LIP_LUT_N;
  const i0 = f | 0;
  return lut[i0] + (lut[i0 + 1] - lut[i0]) * (f - i0);
}

function bell(lut: Float32Array, t01: number): number {
  if (t01 <= 0) return lut[0];
  if (t01 >= 1) return lut[LUT_BELL_N];
  const f = t01 * LUT_BELL_N;
  const i0 = f | 0;
  return lut[i0] + (lut[i0 + 1] - lut[i0]) * (f - i0);
}

function sstep(edge0: number, edge1: number, x: number): number {
  const t = (x - edge0) / (edge1 - edge0);
  if (t <= 0) return 0;
  if (t >= 1) return 1;
  return t * t * (3 - 2 * t);
}

function computeCornerShiftMag(
  wmDelta: number,
  perspPivotU: number,
  effSpan: number,
  isRight: boolean,
  invJawHalfW: number,
  invCornerPinSpan: number
): number {
  if (wmDelta >= -0.0001) return 0;
  const cAbsU = Math.abs(perspPivotU + (isRight ? effSpan : -effSpan));
  const cJx = cAbsU * invJawHalfW;
  const cJaw = cJx >= 1 ? 0 : lutLip(LUT_JAW_ARCH, cJx);
  const cCp = bell(LUT_COS_BELL, effSpan * invCornerPinSpan);
  const cPin = cJaw > cCp ? cJaw : cCp;
  const scale = 1 + wmDelta * cPin;
  return effSpan / (scale > 0.22 ? scale : 0.22) - effSpan;
}

/**
 * C1 monotonic horizontal width-pull falloff outside the mouth corners (hx > 1).
 * Keeps mouth lip width & corner vertices exact (hx <= 1) while preventing
 * narrowing speech shapes from dragging distant cheek muscles toward the center.
 */
export function computeCornerWidthFalloffDelta(
  wmDelta: number,
  cornerPinFreeW: number,
  hx: number,
  sideDist: number,
  effSpan: number,
  frontAirClamp: number,
  cornerShiftMag: number,
  jawHalfW: number,
  cornerMusclePull: number
): number {
  const legacyWm = wmDelta * cornerPinFreeW;
  if (wmDelta >= -0.0001 || hx <= 1 || cornerMusclePull >= 2 || cornerShiftMag <= 0.001) {
    return legacyWm;
  }
  const pull = cornerMusclePull <= 0 ? 0 : cornerMusclePull;
  const tPull = pull * 0.5;
  const minSpan = cornerShiftMag * 1.85 > 6 ? cornerShiftMag * 1.85 : 6;
  const jawSpan = jawHalfW - effSpan;
  const maxSpan = jawSpan > minSpan ? jawSpan : minSpan;
  const falloffSpan = minSpan + (maxSpan - minSpan) * tPull * tPull;
  const tOut = (sideDist - effSpan) / falloffSpan;
  let tightenedWm = 0;
  if (tOut < 1) {
    const dUMag = cornerShiftMag * bell(LUT_COS_BELL, tOut) * frontAirClamp;
    tightenedWm = -dUMag / (sideDist + dUMag);
  }
  const cappedWm = tightenedWm > legacyWm ? tightenedWm : legacyWm;
  if (pull > 1.5) {
    return cappedWm + (legacyWm - cappedWm) * ((pull - 1.5) * 2);
  }
  return cappedWm;
}

function computeSubmentalGuard(
  sourcePixels: Uint8ClampedArray,
  width: number,
  height: number,
  gxRaw: number,
  gyRaw: number,
  submentalDist: number,
  ref0: number,
  ref1: number,
  ref2: number
): number {
  const gx = gxRaw < 0 ? 0 : gxRaw >= width ? width - 1 : gxRaw;
  const gy = gyRaw < 0 ? 0 : gyRaw >= height ? height - 1 : gyRaw;
  const oIdx = (gy * width + gx) * 4;
  if (sourcePixels[oIdx + 3] < 24) {
    return submentalDist >= 10 ? 0 : 1 - sstep(2, 10, submentalDist);
  }
  const d0 = sourcePixels[oIdx] - ref0;
  const d1 = sourcePixels[oIdx + 1] - ref1;
  const d2 = sourcePixels[oIdx + 2] - ref2;
  const colDiff = (d0 < 0 ? -d0 : d0) + (d1 < 0 ? -d1 : d1) + (d2 < 0 ? -d2 : d2);
  if (colDiff <= 115) return 1;
  const guardEngage = submentalDist >= 10 ? 1 : sstep(2, 10, submentalDist);
  return 1 - guardEngage * sstep(115, 235, colDiff);
}

function buildCheekCellFlags(): void {
  for (let gy0 = 0; gy0 < CHEEK_GRID_NY; gy0++) {
    let rowAny = 0;
    const rowBase = gy0 * CHEEK_GRID_STRIDE;
    const cellBase = gy0 * CHEEK_GRID_NX;
    for (let gx0 = 0; gx0 < CHEEK_GRID_NX; gx0++) {
      const v00 = rowBase + gx0;
      const v10 = v00 + 1;
      const v01 = v00 + CHEEK_GRID_STRIDE;
      const v11 = v01 + 1;
      const nz =
        (cheekVertDispU[v00] !== 0 || cheekVertDispU[v10] !== 0 || cheekVertDispU[v01] !== 0 || cheekVertDispU[v11] !== 0 ||
         cheekVertDispV[v00] !== 0 || cheekVertDispV[v10] !== 0 || cheekVertDispV[v01] !== 0 || cheekVertDispV[v11] !== 0 ||
         cheekVertShade[v00] !== 0 || cheekVertShade[v10] !== 0 || cheekVertShade[v01] !== 0 || cheekVertShade[v11] !== 0)
          ? 1
          : 0;
      cheekCellNonZero[cellBase + gx0] = nz;
      if (nz) rowAny = 1;
    }
    cheekRowNonZero[gy0] = rowAny;
  }
}

function buildCheekRowSlopes(gy0: number, ty: number): void {
  const omTy = 1 - ty;
  const rowBase = gy0 * CHEEK_GRID_STRIDE;
  const cellBase = gy0 * CHEEK_GRID_NX;
  for (let gx0 = 0; gx0 < CHEEK_GRID_NX; gx0++) {
    const nz = cheekCellNonZero[cellBase + gx0];
    rowCheekCellAct[gx0] = nz;
    if (!nz) continue;
    const v00 = rowBase + gx0;
    const v10 = v00 + 1;
    const v01 = v00 + CHEEK_GRID_STRIDE;
    const v11 = v01 + 1;
    const uL = cheekVertDispU[v00] * omTy + cheekVertDispU[v01] * ty;
    const uR = cheekVertDispU[v10] * omTy + cheekVertDispU[v11] * ty;
    const vL = cheekVertDispV[v00] * omTy + cheekVertDispV[v01] * ty;
    const vR = cheekVertDispV[v10] * omTy + cheekVertDispV[v11] * ty;
    const sL = cheekVertShade[v00] * omTy + cheekVertShade[v01] * ty;
    const sR = cheekVertShade[v10] * omTy + cheekVertShade[v11] * ty;
    rowCheekU0[gx0] = uL;
    rowCheekDU[gx0] = uR - uL;
    rowCheekV0[gx0] = vL;
    rowCheekDV[gx0] = vR - vL;
    rowCheekS0[gx0] = sL;
    rowCheekDS[gx0] = sR - sL;
  }
}

function populateFrameLipLuts(p: MouthWarpParams): void {
  const restTopEdgeL = p.restTopEdgeL;
  const restTopEdgeR = p.restTopEdgeR;
  const restBotEdgeL = p.restBotEdgeL;
  const restBotEdgeR = p.restBotEdgeR;
  const restRimBlend = p.restRimBlend;
  const rMidL = 0.5 * (restTopEdgeL + restBotEdgeL);
  const rMidR = 0.5 * (restTopEdgeR + restBotEdgeR);
  _restMidL = rMidL;
  _restMidR = rMidR;
  _edgeInTopL = rMidL - (rMidL - restTopEdgeL) * restRimBlend;
  _edgeInTopR = rMidR - (rMidR - restTopEdgeR) * restRimBlend;
  _edgeInBotL = rMidL + (restBotEdgeL - rMidL) * restRimBlend;
  _edgeInBotR = rMidR + (restBotEdgeR - rMidR) * restRimBlend;
  for (let i = 0; i <= LIP_LUT_N; i++) {
    const sT = lutRestInnerTop[i];
    const sB = lutRestInnerBot[i];
    const sM = 0.5 * (sT + sB);
    const inT = sM - (sM - sT) * restRimBlend;
    const inB = sM + (sB - sM) * restRimBlend;
    lutFrameInTop[i] = inT;
    lutFrameInBot[i] = inB;
    lutFrameOutTop[i] = inT - lutRestThickTop[i];
    lutFrameOutBot[i] = inB + lutRestThickBot[i];
  }
}

function buildLevelColCache(
  p: MouthWarpParams,
  cMin: number,
  cMax: number,
  pxMin: number
): void {
  const nCols = cMax - cMin + 1;
  ensureColBuffers(nCols);
  for (let g = 0; g < CHEEK_GRID_NX; g++) {
    cellColStart[g] = 0x7fffffff;
    cellColEnd[g] = -1;
  }

  const localOriginX = p.localOriginX;
  const perspPivotU = p.perspPivotU;
  const invEffSpanL = p.invEffSpanL;
  const invEffSpanR = p.invEffSpanR;
  const piv01 = p.piv01;
  const omPiv01 = p.omPiv01;
  const hasEdge = p.hasEdge;
  const jawApertureShearU = p.jawApertureShearU;
  const restTopEdgeL = p.restTopEdgeL;
  const restTopEdgeR = p.restTopEdgeR;
  const restBotEdgeL = p.restBotEdgeL;
  const restBotEdgeR = p.restBotEdgeR;
  const restRimBlend = p.restRimBlend;
  const invJawHalfW = p.invJawHalfW;
  const sideProfileMix = p.sideProfileMix;
  const farSideSign = p.farSideSign;
  const frontSilhouetteU = p.frontSilhouetteU;
  const invFrontAirFadeSpan = p.invFrontAirFadeSpan;
  const invCornerPinSpan = 1 / Math.max(8, p.effectiveHalfW * 1.25);
  const uLeft = p.uLeft;
  const uRight = p.uRight;
  const invLocalSpan = p.invLocalSpan;
  const cheekHalfW = p.cheekHalfW;
  const invCheekHalfW = p.invCheekHalfW;
  const invCheekSpanU = p.invCheekSpanU;
  const maxCellX = CHEEK_GRID_NX - 0.0001;
  const upperReach = p.upperReach;
  const lipCheekMarginTop = p.lipCheekMarginTop;
  const lipCheekMarginBot = p.lipCheekMarginBot;
  const lipRimBandPx = p.lipRimBandPx;
  const submentalTaperSpan = p.submentalTaperSpan;
  const hasVol = p.hasMouthVolShading;
  const hasLipWrap = hasVol && p.lipWrapFalloffGain > 0.005;
  const hasCheek = p.hasCheekActive;
  const hasLip3d = p.lip3dVal > 0;
  const maxCornerReach = Math.max(p.mouthWidth * 0.20, p.puckerPuffBand * 1.45);
  const maxMarginTop = Math.max(upperReach, lipCheekMarginTop, lipRimBandPx);
  const maxMarginBot = Math.max(lipCheekMarginBot, lipRimBandPx, p.puckerBotBand * 1.25);
  const wmDeltaL = p.widthModL - 1;
  const wmDeltaR = p.widthModR - 1;
  const cornerMusclePull = p.cornerMusclePull;
  const cornerShiftMagL = computeCornerShiftMag(wmDeltaL, perspPivotU, p.effSpanL, false, invJawHalfW, invCornerPinSpan);
  const cornerShiftMagR = computeCornerShiftMag(wmDeltaR, perspPivotU, p.effSpanR, true, invJawHalfW, invCornerPinSpan);

  populateFrameLipLuts(p);

  let bMinV = 1e9;
  let bMaxV = -1e9;
  let maxWm = 0;
  let minRMid = 1e9;
  let maxRMid = -1e9;
  let lipMinT = 1e9;
  let lipMaxB = -1e9;
  let minOuterTop = 1e9;
  let minInnerTop = 1e9;
  let maxInnerBot = -1e9;
  let maxOuterBot = -1e9;
  let maxOuterBotPlusLowH = -1e9;
  let minUpperStop = 1e9;
  let lbMinC = 0x7fffffff;
  let lbMaxC = -1;
  let mMinC = 0x7fffffff;
  let mMaxC = -1;
  let latCMin = 0x7fffffff;
  let latCMax = -1;

  const puckerShift = p.sideOPoutPx > 0.05 || p.sideISpreadRetractPx > 0.05;
  const minBodyGap = Math.max(6, p.chinSpan * 0.16);
  const hasCornerDim = p.effectiveOpenness > 0.12 || p.laughStrength > 0.25;
  const hasPuckerGather = p.puckerRollGain > 0.16;
  const hasPressLine = p.pressFactor > 0.22;
  const lip3dActive = hasLip3d
    ? Math.min(1, Math.max(p.effectiveOpenness * 3, p.roundness * 1.8))
    : 0;
  const hasLip3dEff = p.lip3dVal * lip3dActive > 0.002;

  for (let c = 0; c < nCols; c++) {
    const px = pxMin + cMin + c;
    const u = px - localOriginX;
    const absU = u < 0 ? -u : u;
    colU[c] = u;
    colAbsU[c] = absU;

    const uFromPiv = u - perspPivotU;
    colUFromPiv[c] = uFromPiv;
    const isRightSide = uFromPiv >= 0;
    colIsRight[c] = isRightSide ? 1 : 0;
    const sideDist = isRightSide ? uFromPiv : -uFromPiv;
    const hx = sideDist * (isRightSide ? invEffSpanR : invEffSpanL);
    colHx[c] = hx;

    let upperArch = 0;
    let lowerArch = 0;
    let restTopOut: number;
    let restBotOut: number;
    let restThickTopOut = 0;
    let restThickBotOut = 0;
    if (hx < 1) {
      const outU01 = isRightSide ? piv01 + hx * omPiv01 : piv01 - hx * piv01;
      const archTopU01 = hasEdge ? lutLip(lutEdgeTopU01, outU01) : outU01;
      upperArch = lutLip(lutUpperArch, archTopU01);
      restTopOut = lutLip(lutRestInnerTop, outU01);
      restThickTopOut = lutLip(lutRestThickTop, outU01);
      if (jawApertureShearU !== 0) {
        const shearCornerFade = hx > 0.68 ? 1 - sstep(0.68, 1.0, hx) : 1;
        const uLowFromPiv = u - jawApertureShearU * shearCornerFade - perspPivotU;
        const lowRight = uLowFromPiv >= 0;
        const lowDist = lowRight ? uLowFromPiv : -uLowFromPiv;
        const lowHx = lowDist * (lowRight ? invEffSpanR : invEffSpanL);
        if (lowHx < 1) {
          const lowU01 = lowRight ? piv01 + lowHx * omPiv01 : piv01 - lowHx * piv01;
          const archBotU01 = hasEdge ? lutLip(lutEdgeBotU01, lowU01) : lowU01;
          lowerArch = lutLip(lutLowerArch, archBotU01);
          restBotOut = lutLip(lutRestInnerBot, lowU01);
          restThickBotOut = lutLip(lutRestThickBot, lowU01);
        } else {
          restBotOut = lowRight ? restBotEdgeR : restBotEdgeL;
        }
      } else {
        const archBotU01 = hasEdge ? lutLip(lutEdgeBotU01, outU01) : outU01;
        lowerArch = lutLip(lutLowerArch, archBotU01);
        restBotOut = lutLip(lutRestInnerBot, outU01);
        restThickBotOut = lutLip(lutRestThickBot, outU01);
      }
      colRestMidSide[c] = 0;
    } else {
      restTopOut = u < 0 ? restTopEdgeL : restTopEdgeR;
      restBotOut = u < 0 ? restBotEdgeL : restBotEdgeR;
      colRestMidSide[c] = u < 0 ? 1 : 2;
    }
    const lipArch = upperArch > lowerArch ? upperArch : lowerArch;
    colLipArch[c] = lipArch;
    const restMidOut = 0.5 * (restTopOut + restBotOut);
    colRestMidOut[c] = restMidOut;
    if (restMidOut < minRMid) minRMid = restMidOut;
    if (restMidOut > maxRMid) maxRMid = restMidOut;

    const jx = absU * invJawHalfW;
    let jawArch = jx >= 1 ? 0 : lutLip(LUT_JAW_ARCH, jx);
    let frontAirClamp = 1;
    if (sideProfileMix > 0.002 && farSideSign !== 0) {
      const frontOutDist = (u - frontSilhouetteU) * farSideSign;
      if (frontOutDist > 0) {
        const fadeT = frontOutDist * invFrontAirFadeSpan;
        frontAirClamp = fadeT >= 1 ? 0 : 1 - fadeT * fadeT * (3 - 2 * fadeT) * sideProfileMix;
        jawArch *= frontAirClamp;
      }
    }
    colFrontAirClamp[c] = frontAirClamp;
    const sideCornerLift = isRightSide ? p.cornerLiftR : p.cornerLiftL;
    const cpCos = bell(LUT_COS_BELL, sideDist * invCornerPinSpan) * frontAirClamp;
    const cornerPinFreeW = jawArch > cpCos ? jawArch : cpCos;
    const smileLiftUpper = sideCornerLift > 0 ? sideCornerLift * (1 - upperArch) * cornerPinFreeW : sideCornerLift * (1 - lipArch) * cornerPinFreeW;
    const smileLiftLower = sideCornerLift > 0 ? sideCornerLift * (1 - lowerArch) * cornerPinFreeW : sideCornerLift * (1 - lipArch) * cornerPinFreeW;
    const labioTuckCenterW = p.labioGate > 0.001 && hx < 0.90 ? bell(LUT_COS_BELL, hx * (1 / 0.90)) * p.labioGate : 0;
    const labioTuckBotOffset = p.labioTuck * p.mouthWidth * 0.062 * labioTuckCenterW;
    const labioTuckTopOffset = p.labioTuck * p.mouthWidth * 0.026 * labioTuckCenterW;

    let edgeTopDv = 0;
    let edgeBotDv = 0;
    if (hasEdge) {
      if (hx < 1) {
        const outU01Edge = isRightSide ? piv01 + hx * omPiv01 : piv01 - hx * piv01;
        edgeTopDv = lutLip(lutEdgeTopDv, outU01Edge);
        if (jawApertureShearU !== 0) {
          const shearCornerFade = hx > 0.68 ? 1 - sstep(0.68, 1.0, hx) : 1;
          const uLowFromPiv = u - jawApertureShearU * shearCornerFade - perspPivotU;
          const lowRight = uLowFromPiv >= 0;
          const lowDist = lowRight ? uLowFromPiv : -uLowFromPiv;
          const lowHx = lowDist * (lowRight ? invEffSpanR : invEffSpanL);
          edgeBotDv = lowHx < 1
            ? lutLip(lutEdgeBotDv, lowRight ? piv01 + lowHx * omPiv01 : piv01 - lowHx * piv01)
            : (lowRight ? p.eaMrV : p.eaMlV);
        } else {
          edgeBotDv = lutLip(lutEdgeBotDv, outU01Edge);
        }
      } else {
        const dOut = sideDist - (isRightSide ? p.effSpanR : p.effSpanL);
        if (dOut < p.cornerOutFadeSpan) {
          const wOut = bell(LUT_COS_BELL, dOut * p.invCornerOutFadeSpan);
          const cDv = (isRightSide ? p.eaMrV : p.eaMlV) * wOut;
          edgeTopDv = cDv;
          edgeBotDv = cDv;
        }
      }
    }

    let topEdge = restMidOut - (restMidOut - restTopOut) * restRimBlend - p.upLiftCenter * upperArch - labioTuckTopOffset - smileLiftUpper + edgeTopDv;
    let botEdge = restMidOut + (restBotOut - restMidOut) * restRimBlend + p.jawDropCenter * lowerArch - labioTuckBotOffset - smileLiftLower + edgeBotDv;
    if (botEdge < topEdge) {
      const midFlip = 0.5 * (topEdge + botEdge);
      topEdge = midFlip;
      botEdge = midFlip;
    }
    const sidePerspThickMul =
      p.perspThickAsym > 0 && hx < 1.15
        ? (isRightSide ? p.nearCornerSign > 0 : p.nearCornerSign < 0)
          ? 1 + p.perspThickAsym * (hx < 1 ? hx : 1)
          : 1 - p.perspThickAsym * 0.92 * (hx < 1 ? hx : 1)
        : 1;
    const defThickTop = restThickTopOut * p.thickScaleTop * sidePerspThickMul;
    const defThickBot = restThickBotOut * p.thickScaleBot * sidePerspThickMul;
    const outerTopEdge = topEdge - defThickTop;
    const outerBotEdge = botEdge + defThickBot;

    colTopEdge[c] = topEdge;
    colBotEdge[c] = botEdge;
    colDefThickTop[c] = defThickTop;
    colDefThickBot[c] = defThickBot;
    colInvDefThickTop[c] = defThickTop > 0.05 ? 1 / defThickTop : 0;
    colInvDefThickBot[c] = defThickBot > 0.05 ? 1 / defThickBot : 0;
    colInvSlitSpan[c] = (botEdge - topEdge) > 0.05 ? 1 / (botEdge - topEdge) : 0;
    colOuterTopEdge[c] = outerTopEdge;
    colOuterBotEdge[c] = outerBotEdge;
    colLipBandActive[c] = (hasCheek && hx < 1.18) ? 1 : 0;
    if (hx < 1.18) {
      if (c < lbMinC) lbMinC = c;
      if (c > lbMaxC) lbMaxC = c;
    }
    colCornerFadeU[c] = hx <= 0.86 ? 1 : hx >= 1.18 ? 0 : 1 - sstep(0.86, 1.18, hx);

    // Sample pre-baked frame rest lip quad at raw u once per column.
    let tInTop: number, tInBot: number, sThickT: number, sThickB: number;
    if (u <= uLeft) {
      tInTop = _edgeInTopL; tInBot = _edgeInBotL; sThickT = 0; sThickB = 0;
    } else if (u >= uRight) {
      tInTop = _edgeInTopR; tInBot = _edgeInBotR; sThickT = 0; sThickB = 0;
    } else {
      const f = ((u - uLeft) * invLocalSpan) * LIP_LUT_N;
      const i0 = f | 0;
      const i1 = i0 < LIP_LUT_N ? i0 + 1 : LIP_LUT_N;
      const fr = f - i0;
      const om = 1 - fr;
      tInTop = lutFrameInTop[i0] * om + lutFrameInTop[i1] * fr;
      tInBot = lutFrameInBot[i0] * om + lutFrameInBot[i1] * fr;
      sThickT = lutRestThickTop[i0] * om + lutRestThickTop[i1] * fr;
      sThickB = lutRestThickBot[i0] * om + lutRestThickBot[i1] * fr;
    }
    const tOutBot = tInBot + sThickB;
    colTargetSrcInnerTop[c] = tInTop;
    colTargetSrcInnerBot[c] = tInBot;
    colTargetSrcOuterTop[c] = tInTop - sThickT;
    colTargetSrcOuterBot[c] = tOutBot;
    colRestThickTopAtU[c] = sThickT;
    colRestThickBotAtU[c] = sThickB;

    const chinU01 = (u + p.chinHalfSpanU) * p.inv2ChinHalfSpanU;
    const restChinV = chinU01 <= 0 ? lutRestChinV[0] : chinU01 >= 1 ? lutRestChinV[LIP_LUT_N] : lutLip(lutRestChinV, chinU01);
    const chinArchW = chinU01 <= 0 || chinU01 >= 1 ? 0 : lutLip(lutChinDropW, chinU01) * frontAirClamp;
    const effMandibleW = chinArchW > jawArch * 0.82 ? chinArchW : jawArch * 0.82;
    const jawTmjRecessCol = p.jawTmjRecess ?? 0;
    const chinDropAtU = p.jawDropSilhouette * effMandibleW * (1 - jawTmjRecessCol * 0.22) - p.pressOffset * 0.45 * effMandibleW - p.labioTuck * p.mouthWidth * 0.014 * effMandibleW - smileLiftLower * 0.28;
    const minBodyChinV = outerBotEdge + minBodyGap;
    const deformedChinV = minBodyChinV > restChinV + chinDropAtU ? minBodyChinV : restChinV + chinDropAtU;
    const effRestChinV = restChinV > tOutBot + 4 ? restChinV : tOutBot + 4;
    colRestChinV[c] = restChinV;
    colEffMandibleW[c] = effMandibleW;
    colDeformedChinV[c] = deformedChinV;
    colEffRestChinV[c] = effRestChinV;
    const bSpan = deformedChinV - outerBotEdge;
    colInvBodySpan[c] = bSpan > 0.5 ? 1 / bSpan : 0;

    const wmDelta = isRightSide ? wmDeltaR : wmDeltaL;
    const wmDeltaFree = (wmDelta > 0.0001 || wmDelta < -0.0001)
      ? computeCornerWidthFalloffDelta(
          wmDelta,
          cornerPinFreeW,
          hx,
          sideDist,
          isRightSide ? p.effSpanR : p.effSpanL,
          frontAirClamp,
          isRightSide ? cornerShiftMagR : cornerShiftMagL,
          p.jawHalfW,
          cornerMusclePull
        )
      : 0;
    colWmDeltaFree[c] = wmDeltaFree;
    if (wmDeltaFree !== 0) {
      const denom = 1 + wmDeltaFree;
      const shift = Math.abs(uFromPiv - uFromPiv / (denom > 0.22 ? denom : 0.22));
      if (shift > maxWm) maxWm = shift;
    }

    if (hasLipWrap && hx > 0.35 && hx < 1.02) {
      const cz = (hx - 0.35) * (1 / 0.67);
      colCornerZ2[c] = cz * cz;
      colCornerZActive[c] = 1;
    } else {
      colCornerZ2[c] = 0;
      colCornerZActive[c] = 0;
    }

    // Cheek column cache.
    const rawGu = (u + cheekHalfW) * invCheekSpanU;
    const gu = rawGu < 0 ? 0 : rawGu > maxCellX ? maxCellX : rawGu;
    const gx0 = gu | 0;
    colCheekCell[c] = gx0;
    colCheekTx[c] = gu - gx0;
    if (c < cellColStart[gx0]) cellColStart[gx0] = c;
    if (c > cellColEnd[gx0]) cellColEnd[gx0] = c;
    const cheekLatNorm = absU * invCheekHalfW;
    if (cheekLatNorm > 0.7) {
      colCheekLatGuardActive[c] = 1;
      colCheekOuterRimT[c] = sstep(0.7, 0.96, cheekLatNorm);
    } else {
      colCheekLatGuardActive[c] = 0;
      colCheekOuterRimT[c] = 0;
      if (c < latCMin) latCMin = c;
      if (c > latCMax) latCMax = c;
    }

    // Column needs full lip/chin/rim kernel?
    const dOuterTop = Math.abs(outerTopEdge - (tInTop - sThickT));
    const dTopEdge = Math.abs(topEdge - tInTop);
    const dBotEdge = Math.abs(botEdge - tInBot);
    const dOuterBot = Math.abs(outerBotEdge - tOutBot);
    const dChin = Math.abs(deformedChinV - effRestChinV);
    const hasColMouthMove =
      hx < 1.18 ||
      dOuterTop > 0.03 || dTopEdge > 0.03 || dBotEdge > 0.03 || dOuterBot > 0.03 || dChin > 0.03 ||
      (wmDeltaFree !== 0 && Math.abs(uFromPiv * wmDeltaFree) > 0.03) ||
      puckerShift ||
      (hasLip3d && hx < 1) ||
      (hasCornerDim && hx > 0.78 && hx < 1.18) ||
      (hasPuckerGather && hx > 0.60 && hx < 1.16) ||
      (hasPressLine && hx < 0.94) ||
      (p.effectiveOpenness > 0.18 && effMandibleW > 0.15);

    if (hasColMouthMove) {
      if (c < mMinC) mMinC = c;
      if (c > mMaxC) mMaxC = c;
    }

    colSrcUStart[c] = u;
    const stopV = deformedChinV + submentalTaperSpan;
    colChinStopV[c] = stopV;
    const upStop = outerTopEdge - upperReach;
    if (upStop < minUpperStop) minUpperStop = upStop;
    const topB = outerTopEdge - maxMarginTop;
    const botB = Math.max(stopV, outerBotEdge + maxMarginBot);
    if (topB < bMinV) bMinV = topB;
    if (botB > bMaxV) bMaxV = botB;
    if (outerTopEdge < lipMinT) lipMinT = outerTopEdge;
    if (outerBotEdge > lipMaxB) lipMaxB = outerBotEdge;
    if (outerTopEdge < minOuterTop) minOuterTop = outerTopEdge;
    if (topEdge < minInnerTop) minInnerTop = topEdge;
    if (botEdge > maxInnerBot) maxInnerBot = botEdge;
    if (outerBotEdge > maxOuterBot) maxOuterBot = outerBotEdge;
    if (hx < 1 && outerBotEdge > botEdge) {
      const lowReach = outerBotEdge + (outerBotEdge - botEdge) * 0.75;
      if (lowReach > maxOuterBotPlusLowH) maxOuterBotPlusLowH = lowReach;
    }
  }

  let fMinChinL = 1e9;
  let fMaxStopL = -1e9;
  let fMinChinR = 1e9;
  let fMaxStopR = -1e9;
  if (mMinC <= mMaxC) {
    for (let c = 0; c < mMinC; c++) {
      if (colDeformedChinV[c] < fMinChinL) fMinChinL = colDeformedChinV[c];
      if (colChinStopV[c] > fMaxStopL) fMaxStopL = colChinStopV[c];
    }
    for (let c = mMaxC + 1; c < nCols; c++) {
      if (colDeformedChinV[c] < fMinChinR) fMinChinR = colDeformedChinV[c];
      if (colChinStopV[c] > fMaxStopR) fMaxStopR = colChinStopV[c];
    }
  } else {
    for (let c = 0; c < nCols; c++) {
      if (colDeformedChinV[c] < fMinChinL) fMinChinL = colDeformedChinV[c];
      if (colChinStopV[c] > fMaxStopL) fMaxStopL = colChinStopV[c];
    }
  }

  const maxShiftV = Math.max(p.cornerReachV, p.puckerPuffBand * 1.45);
  if (hasCornerDim || hasPuckerGather) {
    const tC = -maxCornerReach;
    const bC = maxCornerReach;
    if (tC < bMinV) bMinV = tC;
    if (bC > bMaxV) bMaxV = bC;
  }
  if (puckerShift || maxWm > 0) {
    const reachTop = minRMid - maxShiftV;
    const reachBot = maxRMid + maxShiftV;
    if (reachTop < bMinV) bMinV = reachTop;
    if (reachBot > bMaxV) bMaxV = reachBot;
  }

  const mouthW20 = p.mouthWidth * 0.20;
  let upMaxV = Math.min(
    minOuterTop - (p.hasSpeechCreases ? 1 : 0),
    minInnerTop - lipRimBandPx
  );
  if (hasCheek) upMaxV = Math.min(upMaxV, minInnerTop - lipCheekMarginTop);
  if (hasCornerDim || hasPuckerGather) upMaxV = Math.min(upMaxV, minRMid - mouthW20);
  if (hasPressLine) upMaxV = Math.min(upMaxV, minRMid - 2.8);

  let chinMinV = Math.max(
    maxOuterBot + (p.hasSpeechCreases ? 1 : 0),
    maxInnerBot + lipRimBandPx
  );
  if (hasCheek) chinMinV = Math.max(chinMinV, maxInnerBot + lipCheekMarginBot);
  if (hasLip3dEff && maxOuterBotPlusLowH > -1e8) chinMinV = Math.max(chinMinV, maxOuterBotPlusLowH);
  if (hasCornerDim || hasPuckerGather) chinMinV = Math.max(chinMinV, maxRMid + mouthW20);
  if (hasPressLine) chinMinV = Math.max(chinMinV, maxRMid + 2.8);

  _bandMinV = bMinV;
  _bandMaxV = bMaxV;
  _upZoneMaxV = upMaxV;
  _chinZoneMinV = chinMinV;
  _minUpperStopV = minUpperStop;
  _maxWmShift = maxWm;
  _minRestMid = minRMid;
  _maxRestMid = maxRMid;
  _lipMinTop = lipMinT;
  _lipMaxBot = lipMaxB;
  _lipBandMinC = lbMinC;
  _lipBandMaxC = lbMaxC;
  _mouthSpanMinC = mMinC;
  _mouthSpanMaxC = mMaxC;
  _flankMinChinVL = fMinChinL;
  _flankMaxStopVL = fMaxStopL;
  _flankMinChinVR = fMinChinR;
  _flankMaxStopVR = fMaxStopR;
  _latCenterMinC = latCMin;
  _latCenterMaxC = latCMax;
}

// Fast pure-cheek span warp (used both for full rows outside [bandMinV, bandMaxV]
// and for left/right pure-cheek flanks inside [bandMinV, bandMaxV]!).
// Zero lip/chin/cavity/rim branches; skips empty cheek cells in O(1);
// uses aligned 32-bit RGBA source reads + single 32-bit packed store!
function writeBilinearFallback(
  sourcePixels: Uint8ClampedArray,
  out: Uint8ClampedArray,
  outImageU32: Uint32Array,
  width: number,
  srcStride: number,
  pxFlat: number,
  by0: number,
  bx0: number,
  bfx: number,
  bfy: number,
  shade: number,
  submentalAlphaScale: number
): void {
  const bomx = 1 - bfx;
  const bomy = 1 - bfy;
  const bw00 = bomx * bomy;
  const bw10 = bfx * bomy;
  const bw01 = bomx * bfy;
  const bw11 = bfx * bfy;
  const bi00 = by0 * srcStride + bx0 * 4;
  const bi10 = bi00 + 4;
  const bi01 = bi00 + srcStride;
  const bi11 = bi01 + 4;
  const ba00 = sourcePixels[bi00 + 3];
  const ba10 = sourcePixels[bi10 + 3];
  const ba01 = sourcePixels[bi01 + 3];
  const ba11 = sourcePixels[bi11 + 3];
  if ((ba00 & ba10 & ba01 & ba11) === 255) {
    let r = ((sourcePixels[bi00] * bw00 + sourcePixels[bi10] * bw10 + sourcePixels[bi01] * bw01 + sourcePixels[bi11] * bw11) * shade + 0.5) | 0;
    let g = ((sourcePixels[bi00 + 1] * bw00 + sourcePixels[bi10 + 1] * bw10 + sourcePixels[bi01 + 1] * bw01 + sourcePixels[bi11 + 1] * bw11) * shade + 0.5) | 0;
    let b = ((sourcePixels[bi00 + 2] * bw00 + sourcePixels[bi10 + 2] * bw10 + sourcePixels[bi01 + 2] * bw01 + sourcePixels[bi11 + 2] * bw11) * shade + 0.5) | 0;
    if (r > 255) r = 255; else if (r < 0) r = 0;
    if (g > 255) g = 255; else if (g < 0) g = 0;
    if (b > 255) b = 255; else if (b < 0) b = 0;
    if (submentalAlphaScale === 1) {
      outImageU32[pxFlat] = IS_LITTLE_ENDIAN ? (0xff000000 | (b << 16) | (g << 8) | r) : ((r << 24) | (g << 16) | (b << 8) | 0xff);
    } else {
      const idx = pxFlat * 4;
      out[idx] = r;
      out[idx + 1] = g;
      out[idx + 2] = b;
      out[idx + 3] = Math.round(255 * submentalAlphaScale);
    }
  } else {
    const wba00 = ba00 * bw00;
    const wba10 = ba10 * bw10;
    const wba01 = ba01 * bw01;
    const wba11 = ba11 * bw11;
    const srcA = wba00 + wba10 + wba01 + wba11;
    if (srcA <= 0.5) {
      outImageU32[pxFlat] = 0;
    } else {
      const idx = pxFlat * 4;
      const sc = shade / srcA;
      out[idx] = (sourcePixels[bi00] * wba00 + sourcePixels[bi10] * wba10 + sourcePixels[bi01] * wba01 + sourcePixels[bi11] * wba11) * sc;
      out[idx + 1] = (sourcePixels[bi00 + 1] * wba00 + sourcePixels[bi10 + 1] * wba10 + sourcePixels[bi01 + 1] * wba01 + sourcePixels[bi11 + 1] * wba11) * sc;
      out[idx + 2] = (sourcePixels[bi00 + 2] * wba00 + sourcePixels[bi10 + 2] * wba10 + sourcePixels[bi01 + 2] * wba01 + sourcePixels[bi11 + 2] * wba11) * sc;
      out[idx + 3] = Math.round(srcA * submentalAlphaScale);
    }
  }
}

function warpPureCheekUnguarded(
  p: MouthWarpParams,
  srcU32: Uint32Array | null,
  baseSrcY: number,
  basePx: number,
  pxBase: number,
  rowGlassesOff: number,
  cStart: number,
  cEnd: number
): void {
  const sourcePixels = p.sourcePixels;
  const width = p.width;
  const srcStride = p.srcStride;
  const srcClampMaxX = p.srcClampMaxX;
  const srcClampMaxY = p.srcClampMaxY;
  const out = p.out;
  const outImageU32 = p.outImageU32;
  const gLut = p.gLut;
  const gMinX = p.gMinX;
  const gMaxX = p.gMaxX;
  const roiX = p.roiX;
  const mouthCenterX = p.mouthCenterX;
  const invCheekSpanU = p.invCheekSpanU;
  const hasGlasses = rowGlassesOff >= 0;

  let c = cStart;
  while (c <= cEnd) {
    const gx0 = colCheekCell[c];
    const cellEndC = cellColEnd[gx0];
    const spanEnd = cellEndC < cEnd ? cellEndC : cEnd;
    if (!rowCheekCellAct[gx0]) {
      c = spanEnd + 1;
      continue;
    }
    const cdu = rowCheekDU[gx0];
    const cdv = rowCheekDV[gx0];
    const cds = rowCheekDS[gx0];
    const tx0 = colCheekTx[c];
    let du = rowCheekU0[gx0] + cdu * tx0;
    let dv = rowCheekV0[gx0] + cdv * tx0;
    let ds = rowCheekS0[gx0] + cds * tx0;
    const dux = cdu * invCheekSpanU;
    const dvx = cdv * invCheekSpanU;
    const dsx = cds * invCheekSpanU;

    for (; c <= spanEnd; c++, du += dux, dv += dvx, ds += dsx) {
      if (hasGlasses) {
        const gx = roiX + pxBase + c;
        if (gx >= gMinX && gx <= gMaxX && gLut![rowGlassesOff + gx] !== 0) continue;
      }
      if (du > _activeNegSkipDiffPx && du < _activeSkipDiffPx && dv > _activeNegSkipDiffPx && dv < _activeSkipDiffPx && ds > -0.003 && ds < 0.003) continue;
      const sxRaw = mouthCenterX + colU[c] - du;
      const syRaw = baseSrcY - dv;
      const sx = sxRaw < 0 ? 0 : sxRaw > srcClampMaxX ? srcClampMaxX : sxRaw;
      const sy = syRaw < 0 ? 0 : syRaw > srcClampMaxY ? srcClampMaxY : syRaw;
      const bx0 = sx | 0;
      const by0 = sy | 0;
      const bfx = sx - bx0;
      const bfy = sy - by0;
      const shade = 1 + ds;
      const pxFlat = basePx + c;

      if (srcU32 !== null) {
        const p00 = by0 * width + bx0;
        const p01 = p00 + width;
        const c00 = srcU32[p00];
        const c10 = srcU32[p00 + 1];
        const c01 = srcU32[p01];
        const c11 = srcU32[p01 + 1];
        if (((c00 & c10 & c01 & c11) >>> 24) === 255) {
          const r0 = (c00 & 255) + (((c10 & 255) - (c00 & 255)) * bfx);
          const r1 = (c01 & 255) + (((c11 & 255) - (c01 & 255)) * bfx);
          const g0 = ((c00 >>> 8) & 255) + ((((c10 >>> 8) & 255) - ((c00 >>> 8) & 255)) * bfx);
          const g1 = ((c01 >>> 8) & 255) + ((((c11 >>> 8) & 255) - ((c01 >>> 8) & 255)) * bfx);
          const b0 = ((c00 >>> 16) & 255) + ((((c10 >>> 16) & 255) - ((c00 >>> 16) & 255)) * bfx);
          const b1 = ((c01 >>> 16) & 255) + ((((c11 >>> 16) & 255) - ((c01 >>> 16) & 255)) * bfx);
          let r: number, g: number, b: number;
          if (shade === 1) {
            r = (r0 + (r1 - r0) * bfy + 0.5) | 0;
            g = (g0 + (g1 - g0) * bfy + 0.5) | 0;
            b = (b0 + (b1 - b0) * bfy + 0.5) | 0;
          } else {
            r = ((r0 + (r1 - r0) * bfy) * shade + 0.5) | 0;
            g = ((g0 + (g1 - g0) * bfy) * shade + 0.5) | 0;
            b = ((b0 + (b1 - b0) * bfy) * shade + 0.5) | 0;
            if (shade < 0 || shade > 1) {
              if (r > 255) r = 255; else if (r < 0) r = 0;
              if (g > 255) g = 255; else if (g < 0) g = 0;
              if (b > 255) b = 255; else if (b < 0) b = 0;
            }
          }
          outImageU32[pxFlat] = 0xff000000 | (b << 16) | (g << 8) | r;
          continue;
        }
      }
      writeBilinearFallback(sourcePixels, out, outImageU32, width, srcStride, pxFlat, by0, bx0, bfx, bfy, shade, 1);
    }
  }
}

function warpPureCheekGuarded(
  p: MouthWarpParams,
  srcU32: Uint32Array | null,
  baseSrcY: number,
  gyOff: number,
  basePx: number,
  pxBase: number,
  rowGlassesOff: number,
  cStart: number,
  cEnd: number
): void {
  const sourcePixels = p.sourcePixels;
  const width = p.width;
  const srcStride = p.srcStride;
  const srcClampMaxX = p.srcClampMaxX;
  const srcClampMaxY = p.srcClampMaxY;
  const out = p.out;
  const outImageU32 = p.outImageU32;
  const gLut = p.gLut;
  const gMinX = p.gMinX;
  const gMaxX = p.gMaxX;
  const roiX = p.roiX;
  const mouthCenterX = p.mouthCenterX;
  const invCheekSpanU = p.invCheekSpanU;
  const cheekRefL0 = p.cheekRefL0;
  const cheekRefL1 = p.cheekRefL1;
  const cheekRefL2 = p.cheekRefL2;
  const cheekRefR0 = p.cheekRefR0;
  const cheekRefR1 = p.cheekRefR1;
  const cheekRefR2 = p.cheekRefR2;
  const hasGlasses = rowGlassesOff >= 0;

  let c = cStart;
  while (c <= cEnd) {
    const gx0 = colCheekCell[c];
    const cellEndC = cellColEnd[gx0];
    const spanEnd = cellEndC < cEnd ? cellEndC : cEnd;
    if (!rowCheekCellAct[gx0]) {
      c = spanEnd + 1;
      continue;
    }
    const cdu = rowCheekDU[gx0];
    const cdv = rowCheekDV[gx0];
    const cds = rowCheekDS[gx0];
    const tx0 = colCheekTx[c];
    let duStep = rowCheekU0[gx0] + cdu * tx0;
    let dvStep = rowCheekV0[gx0] + cdv * tx0;
    let dsStep = rowCheekS0[gx0] + cds * tx0;
    const dux = cdu * invCheekSpanU;
    const dvx = cdv * invCheekSpanU;
    const dsx = cds * invCheekSpanU;

    for (; c <= spanEnd; c++, duStep += dux, dvStep += dvx, dsStep += dsx) {
      const gxRaw = roiX + pxBase + c;
      if (hasGlasses && gxRaw >= gMinX && gxRaw <= gMaxX && gLut![rowGlassesOff + gxRaw] !== 0) continue;
      let du = duStep;
      let dv = dvStep;
      let ds = dsStep;
      if (colCheekLatGuardActive[c]) {
        const gx = gxRaw < 0 ? 0 : gxRaw >= width ? width - 1 : gxRaw;
        const oIdx = (gyOff + gx) * 4;
        const isL = colU[c] < 0;
        const d0 = sourcePixels[oIdx] - (isL ? cheekRefL0 : cheekRefR0);
        const d1 = sourcePixels[oIdx + 1] - (isL ? cheekRefL1 : cheekRefR1);
        const d2 = sourcePixels[oIdx + 2] - (isL ? cheekRefL2 : cheekRefR2);
        const colDiff = (d0 < 0 ? -d0 : d0) + (d1 < 0 ? -d1 : d1) + (d2 < 0 ? -d2 : d2);
        if (colDiff > 135) {
          const cg = 1 - colCheekOuterRimT[c] * sstep(135, 275, colDiff);
          du *= cg;
          dv *= cg;
          ds *= cg;
        }
      }
      if (du > _activeNegSkipDiffPx && du < _activeSkipDiffPx && dv > _activeNegSkipDiffPx && dv < _activeSkipDiffPx && ds > -0.003 && ds < 0.003) continue;
      const sxRaw = mouthCenterX + colU[c] - du;
      const syRaw = baseSrcY - dv;
      const sx = sxRaw < 0 ? 0 : sxRaw > srcClampMaxX ? srcClampMaxX : sxRaw;
      const sy = syRaw < 0 ? 0 : syRaw > srcClampMaxY ? srcClampMaxY : syRaw;
      const bx0 = sx | 0;
      const by0 = sy | 0;
      const bfx = sx - bx0;
      const bfy = sy - by0;
      const shade = 1 + ds;
      const pxFlat = basePx + c;

      if (srcU32 !== null) {
        const p00 = by0 * width + bx0;
        const p01 = p00 + width;
        const c00 = srcU32[p00];
        const c10 = srcU32[p00 + 1];
        const c01 = srcU32[p01];
        const c11 = srcU32[p01 + 1];
        if (((c00 & c10 & c01 & c11) >>> 24) === 255) {
          const r0 = (c00 & 255) + (((c10 & 255) - (c00 & 255)) * bfx);
          const r1 = (c01 & 255) + (((c11 & 255) - (c01 & 255)) * bfx);
          const g0 = ((c00 >>> 8) & 255) + ((((c10 >>> 8) & 255) - ((c00 >>> 8) & 255)) * bfx);
          const g1 = ((c01 >>> 8) & 255) + ((((c11 >>> 8) & 255) - ((c01 >>> 8) & 255)) * bfx);
          const b0 = ((c00 >>> 16) & 255) + ((((c10 >>> 16) & 255) - ((c00 >>> 16) & 255)) * bfx);
          const b1 = ((c01 >>> 16) & 255) + ((((c11 >>> 16) & 255) - ((c01 >>> 16) & 255)) * bfx);
          let r: number, g: number, b: number;
          if (shade === 1) {
            r = (r0 + (r1 - r0) * bfy + 0.5) | 0;
            g = (g0 + (g1 - g0) * bfy + 0.5) | 0;
            b = (b0 + (b1 - b0) * bfy + 0.5) | 0;
          } else {
            r = ((r0 + (r1 - r0) * bfy) * shade + 0.5) | 0;
            g = ((g0 + (g1 - g0) * bfy) * shade + 0.5) | 0;
            b = ((b0 + (b1 - b0) * bfy) * shade + 0.5) | 0;
            if (shade < 0 || shade > 1) {
              if (r > 255) r = 255; else if (r < 0) r = 0;
              if (g > 255) g = 255; else if (g < 0) g = 0;
              if (b > 255) b = 255; else if (b < 0) b = 0;
            }
          }
          outImageU32[pxFlat] = 0xff000000 | (b << 16) | (g << 8) | r;
          continue;
        }
      }
      writeBilinearFallback(sourcePixels, out, outImageU32, width, srcStride, pxFlat, by0, bx0, bfx, bfy, shade, 1);
    }
  }
}

function warpPureCheekSpan(
  p: MouthWarpParams,
  srcU32: Uint32Array | null,
  v: number,
  gy: number,
  basePx: number,
  pxBase: number,
  rowGlassesOff: number,
  cStart: number,
  cEnd: number
): void {
  const height = p.height;
  const clampedGy = gy < 0 ? 0 : gy >= height ? height - 1 : gy;
  const gyOff = clampedGy * p.width;
  const baseSrcY = p.mouthCenterY + v;
  const unStart = cStart > _latCenterMinC ? cStart : _latCenterMinC;
  const unEnd = cEnd < _latCenterMaxC ? cEnd : _latCenterMaxC;

  if (unStart <= unEnd) {
    if (cStart < unStart) {
      warpPureCheekGuarded(p, srcU32, baseSrcY, gyOff, basePx, pxBase, rowGlassesOff, cStart, unStart - 1);
    }
    warpPureCheekUnguarded(p, srcU32, baseSrcY, basePx, pxBase, rowGlassesOff, unStart, unEnd);
    if (unEnd < cEnd) {
      warpPureCheekGuarded(p, srcU32, baseSrcY, gyOff, basePx, pxBase, rowGlassesOff, unEnd + 1, cEnd);
    }
  } else {
    warpPureCheekGuarded(p, srcU32, baseSrcY, gyOff, basePx, pxBase, rowGlassesOff, cStart, cEnd);
  }
}

function writeCavityPixel(
  p: MouthWarpParams,
  idx: number,
  px: number,
  py: number,
  v: number,
  hx: number,
  isRightSide: boolean,
  topEdge: number,
  botEdge: number,
  srcU: number,
  srcU01: number
): void {
  const cavData = p.cavData!;
  const distTop = v - topEdge;
  const distBot = botEdge - v;
  const minVEdgeDist = distTop < distBot ? distTop : distBot;
  const isFrontProfileRim =
    p.sideProfileMix > 0.05 && p.farSideSign !== 0 && (isRightSide ? p.farSideSign > 0 : p.farSideSign < 0);
  const distFrontProfile = isFrontProfileRim ? (1 - hx) * p.effSpanFront : 1e6;
  const isFrontEdgeFeather = distFrontProfile < minVEdgeDist;
  const minEdgeDist = isFrontEdgeFeather ? distFrontProfile : minVEdgeDist;

  const cavPx = px - p.cavSubX;
  const cavPy = py - p.cavSubY;
  const cX = cavPx < 0 ? 0 : cavPx > p.cavMaxX ? p.cavMaxX : cavPx;
  const cY = cavPy < 0 ? 0 : cavPy > p.cavMaxY ? p.cavMaxY : cavPy;
  const cIdx = (cY * p.cavSubW + cX) * 4;
  let cr = cavData[cIdx];
  let cg = cavData[cIdx + 1];
  let cb = cavData[cIdx + 2];
  const isLipsStyle = p.isLipsStyle;
  if (isLipsStyle && cg > 90 && cb > 75) {
    const u0 = 1 - distTop * p.invTopShadowSpan;
    const l0 = 1 - distBot * p.invBotShadowSpan;
    const upper = u0 > 0 ? u0 : 0;
    const lower = l0 > 0 ? l0 : 0;
    const bRaw = (cg - 90) * 0.01;
    const bounce = (bRaw < 1 ? bRaw : 1) * 0.085;
    cr += ((p.lipInTopR - cr) * upper + (p.lipInBotR - cr) * lower) * bounce;
    cg += ((p.lipInTopG - cg) * upper + (p.lipInBotG - cg) * lower) * bounce;
    cb += ((p.lipInTopB - cb) * upper + (p.lipInBotB - cb) * lower) * bounce;
  }
  let cornerShadow = 1;
  if (!isFrontProfileRim && hx > p.cornerDarkStart) {
    const ct = (hx - p.cornerDarkStart) / (1 - p.cornerDarkStart);
    const ctClamp = ct > 1 ? 1 : ct;
    const upperCornerBias = distTop < distBot ? 1.12 : 0.94;
    const cs = 1 - p.cornerDarkDepth * upperCornerBias * ctClamp * (0.65 + 0.35 * ctClamp);
    cornerShadow = cs > 0.18 ? cs : 0.18;
  }
  const tightAperture = distTop + distBot;
  if (!isFrontProfileRim && tightAperture < p.featherPx * 1.45) {
    const slitMask = tightAperture / (p.featherPx * 1.45);
    cornerShadow *= slitMask < 0 ? 0 : slitMask;
  }
  const out = p.out;
  if (minEdgeDist >= p.featherPx) {
    let topShadow = 1;
    if (distTop < p.topShadowSpan) {
      const tTop = distTop * p.invTopShadowSpan;
      topShadow = isLipsStyle ? 0.38 + 0.62 * tTop * (1.34 - 0.34 * tTop) : 0.44 + 0.56 * tTop;
    }
    const botShadowBase = isLipsStyle
      ? 0.72 - (p.labioTuck > 0.05 ? (p.labioTuck * 0.22 < 0.18 ? p.labioTuck * 0.22 : 0.18) : 0)
      : 0.78;
    const botShadow = distBot < p.botShadowSpan ? botShadowBase + (1 - botShadowBase) * (distBot * p.invBotShadowSpan) : 1;
    const oTunnelWall =
      p.roundNormVal > 0.25 && hx > 0.38
        ? 1 - 0.26 * (p.roundNormVal < 1 ? p.roundNormVal : 1) * ((hx - 0.38) * (1 / 0.62))
        : 1;
    const cavShade = topShadow * botShadow * cornerShadow * oTunnelWall;
    let outR = cr * cavShade;
    let outG = cg * cavShade;
    let outB = cb * cavShade;

    const openMucosalVis = p.openMucosalVis;
    if (openMucosalVis > 0.001 && !isFrontProfileRim) {
      const mucosalBandBot = p.mucosalBandBot;
      const mucosalBandTop = p.mucosalBandTop;
      const gapRaw = (distTop + distBot) / (mucosalBandBot * 2.25);
      const apertureGapScale = gapRaw < 1 ? gapRaw : 1;
      if (distBot < mucosalBandBot && distBot < distTop && hx < 0.94) {
        const mT = distBot / mucosalBandBot;
        const omM = 1 - mT;
        const cornerFade = hx > 0.56 ? 1 - sstep(0.56, 0.94, hx) : 1;
        const isNearSide = p.nearCornerSign === 0 || (isRightSide ? p.nearCornerSign > 0 : p.nearCornerSign < 0);
        const perspRimFade = p.perspThickAsym > 0 && !isNearSide ? 0.72 : 1;
        const mMix = omM * omM * 0.70 * openMucosalVis * cornerFade * apertureGapScale * perspRimFade;
        const rimTone = (0.76 + 0.24 * omM) * cornerShadow;
        outR = outR * (1 - mMix) + (p.lipInBotR * rimTone + 10 * omM) * mMix;
        outG = outG * (1 - mMix) + p.lipInBotG * rimTone * mMix;
        outB = outB * (1 - mMix) + p.lipInBotB * rimTone * mMix;
        if (mT > 0.14 && mT < 0.64 && hx < 0.78) {
          const wetArch = bell(LUT_SIN_BELL, (mT - 0.14) * 2);
          const wetLightBias = p.perspThickAsym > 0 ? (isNearSide ? 1.18 : 0.65) : 1;
          const wetGlint =
            wetArch *
            (1 - hx * (1 / 0.78)) *
            openMucosalVis *
            apertureGapScale *
            wetLightBias *
            (0.16 + 0.12 * (p.puckerRollGain < 1 ? p.puckerRollGain : 1)) *
            p.vol3DGain;
          outR += 34 * wetGlint;
          outG += 22 * wetGlint;
          outB += 22 * wetGlint;
        }
        if (isLipsStyle && distBot < 2.1 && hx < 0.74 && p.effectiveOpenness > 0.14) {
          const contactWet = (1 - distBot * (1 / 2.1)) * (1 - hx * (1 / 0.74)) * openMucosalVis * 0.11;
          outR += 28 * contactWet;
          outG += 20 * contactWet;
          outB += 22 * contactWet;
        }
      } else if (distTop < mucosalBandTop && distTop <= distBot && hx < 0.90) {
        const mT = distTop / mucosalBandTop;
        const omM = 1 - mT;
        const cornerFade = hx > 0.52 ? 1 - sstep(0.52, 0.90, hx) : 1;
        const mMix = omM * omM * 0.50 * openMucosalVis * cornerFade * apertureGapScale;
        const rimTone = (0.60 + 0.20 * omM) * cornerShadow;
        outR = outR * (1 - mMix) + (p.lipInTopR * rimTone + 6 * omM) * mMix;
        outG = outG * (1 - mMix) + p.lipInTopG * rimTone * mMix;
        outB = outB * (1 - mMix) + p.lipInTopB * rimTone * mMix;
      }
      if (hx > 0.78 && hx < 0.95 && distTop + distBot < mucosalBandBot * 2.1 && p.effectiveOpenness < 0.44) {
        const cOpenFade = p.effectiveOpenness < 0.10 ? 0 : 1 - (p.effectiveOpenness - 0.10) * (1 / 0.34);
        const cPos = 1 - Math.abs(hx - 0.87) * (1 / 0.09);
        const gapSum = distTop + distBot;
        const cGap = 1 - Math.abs(distTop - distBot) / (gapSum > 1.2 ? gapSum : 1.2);
        const cGlint = cPos * cGap * cOpenFade * openMucosalVis * 0.16;
        if (cGlint > 0.002) {
          outR += 110 * cGlint;
          outG += 78 * cGlint;
          outB += 82 * cGlint;
        }
      }
    }
    out[idx] = outR > 255 ? 255 : outR;
    out[idx + 1] = outG > 255 ? 255 : outG;
    out[idx + 2] = outB > 255 ? 255 : outB;
    out[idx + 3] = 255;
  } else if (isFrontEdgeFeather) {
    const frontT = sstep(0, p.featherPx, p.featherPx - minEdgeDist);
    const gxFront = p.roiX + px < 0 ? 0 : p.roiX + px >= p.width ? p.width - 1 : p.roiX + px;
    const gyFront = p.roiY + py < 0 ? 0 : p.roiY + py >= p.height ? p.height - 1 : p.roiY + py;
    const fIdx = (gyFront * p.width + gxFront) * 4;
    const sp = p.sourcePixels;
    out[idx] = cr * cornerShadow * (1 - frontT) + sp[fIdx] * frontT;
    out[idx + 1] = cg * cornerShadow * (1 - frontT) + sp[fIdx + 1] * frontT;
    out[idx + 2] = cb * cornerShadow * (1 - frontT) + sp[fIdx + 2] * frontT;
    out[idx + 3] = Math.round(255 * (1 - frontT) + sp[fIdx + 3] * frontT);
  } else {
    const lipT = sstep(0, p.featherPx, p.featherPx - minEdgeDist);
    const rimLocalV = distTop <= distBot
      ? (srcU <= p.uLeft ? _edgeInTopL : srcU >= p.uRight ? _edgeInTopR : lutLip(lutFrameInTop, srcU01)) - 0.35
      : (srcU <= p.uLeft ? _edgeInBotL : srcU >= p.uRight ? _edgeInBotR : lutLip(lutFrameInBot, srcU01)) + 0.25;
    if (_activeFastBilinear) {
      sampleBilinearRgbInto(
        p.sourcePixels,
        p.width,
        p.height,
        p.mouthCenterX + srcU * p.cosT - rimLocalV * p.sinT,
        p.mouthCenterY + srcU * p.sinT + rimLocalV * p.cosT,
        _rgbScratch
      );
    } else {
      sampleCrispBicubicInto(
        p.sourcePixels,
        p.width,
        p.height,
        p.mouthCenterX + srcU * p.cosT - rimLocalV * p.sinT,
        p.mouthCenterY + srcU * p.sinT + rimLocalV * p.cosT,
        _rgbScratch,
        p.mouthAntiRingTol
      );
    }
    const lipShade = distTop <= distBot ? 0.74 : 0.8;
    out[idx] = cr * cornerShadow * (1 - lipT) + _rgbScratch[0] * lipShade * lipT;
    out[idx + 1] = cg * cornerShadow * (1 - lipT) + _rgbScratch[1] * lipShade * lipT;
    out[idx + 2] = cb * cornerShadow * (1 - lipT) + _rgbScratch[2] * lipShade * lipT;
    out[idx + 3] = 255;
  }
}

function warpUpperSkinFarRow(
  p: MouthWarpParams,
  srcU32: Uint32Array | null,
  v: number,
  loopStartC: number,
  loopEndC: number
): void {
  const sourcePixels = p.sourcePixels;
  const width = p.width;
  const height = p.height;
  const srcStride = p.srcStride;
  const srcClampMaxX = p.srcClampMaxX;
  const srcClampMaxY = p.srcClampMaxY;
  const out = p.out;
  const outImageU32 = p.outImageU32;
  const roiX = p.roiX;
  const gLut = p.gLut;
  const gMinX = p.gMinX;
  const gMaxX = p.gMaxX;
  const rowGlassesOff = _rowGlassesOff;
  const hasGlasses = rowGlassesOff >= 0;
  const chinProtAlpha = p.chinProtAlpha;
  const hasChinProt = chinProtAlpha !== null;
  const hasCheek = p.hasCheekActive && _rowCheekActive;
  const gy = _rowGy;
  const gyOff = _rowGyOff;
  const basePx = _rowBasePx;
  const pxBase = _rowPxBase;
  const rowCanShiftU = _rowCanShiftU;
  const rowHasPout = _rowHasPout;
  const rowHasSpread = _rowHasSpread;
  const mouthCenterX = p.mouthCenterX;
  const baseSrcY = p.mouthCenterY + v;
  const cornerReachV = p.cornerReachV;
  const invCornerReachV = p.invCornerReachV;
  const puckerPuffBand145 = p.puckerPuffBand * 1.45;
  const invPuckerPuffBand145 = 1 / puckerPuffBand145;
  const perspPivotU = p.perspPivotU;
  const farSideSign = p.farSideSign;
  const sideOPoutPx = p.sideOPoutPx;
  const sideISpreadRetractPx = p.sideISpreadRetractPx;
  const invMouthWidth = 1 / Math.max(1, p.mouthWidth);
  const invCheekSpanU = p.invCheekSpanU;
  const vNorm = v * invMouthWidth;
  const rowHasCreases = p.hasSpeechCreases && ((p.nasoPathL || p.nasoPathR) ? vNorm >= -0.95 && vNorm <= 0.45 : vNorm >= -0.66 && vNorm <= 0.24);

  let c = loopStartC;
  while (c <= loopEndC) {
    let spanEnd = loopEndC;
    let cellAct = 0;
    let cduStep = 0, cdvStep = 0, cdsStep = 0, dux = 0, dvx = 0, dsx = 0;
    if (hasCheek) {
      const gx0 = colCheekCell[c];
      const ce = cellColEnd[gx0];
      spanEnd = ce < loopEndC ? ce : loopEndC;
      if (rowCheekCellAct[gx0]) {
        cellAct = 1;
        const du = rowCheekDU[gx0], dv = rowCheekDV[gx0], ds = rowCheekDS[gx0];
        const tx0 = colCheekTx[c];
        cduStep = rowCheekU0[gx0] + du * tx0;
        cdvStep = rowCheekV0[gx0] + dv * tx0;
        cdsStep = rowCheekS0[gx0] + ds * tx0;
        dux = du * invCheekSpanU;
        dvx = dv * invCheekSpanU;
        dsx = ds * invCheekSpanU;
      }
    }
    if (cellAct === 0 && !rowCanShiftU && !rowHasCreases && !hasChinProt) {
      c = spanEnd + 1;
      continue;
    }

    for (; c <= spanEnd; c++, cduStep += dux, cdvStep += dvx, cdsStep += dsx) {
      const px = pxBase + c;
      const gxRaw = roiX + px;
      if (hasGlasses && gxRaw >= gMinX && gxRaw <= gMaxX && gLut![rowGlassesOff + gxRaw] !== 0) continue;

      let chinProt01 = 0;
      if (hasChinProt && gxRaw >= 0 && gxRaw < width && gy >= 0 && gy < height) {
        chinProt01 = sampleChinProtectMask01(chinProtAlpha!, p.chinProtW, p.chinProtH, gxRaw, gy, p.chinProtScaleX, p.chinProtScaleY);
        if (chinProt01 >= 0.996) continue;
      }

      const u = colU[c];
      const hx = colHx[c];
      let srcU = u;
      if (rowCanShiftU) {
        const side = colRestMidSide[c];
        let absV = 0;
        if (side === 0) {
          const d = v - colRestMidOut[c];
          absV = d < 0 ? -d : d;
        }
        const wmDeltaFree = colWmDeltaFree[c];
        if (wmDeltaFree !== 0) {
          const wCos = side === 1 ? _rowCosL : side === 2 ? _rowCosR
            : absV < cornerReachV ? bell(LUT_COS_BELL, absV * invCornerReachV) : 0;
          if (wCos !== 0) {
            const localWidthScale = 1 + wmDeltaFree * wCos;
            srcU = perspPivotU + colUFromPiv[c] / (localWidthScale > 0.22 ? localWidthScale : 0.22);
          }
        }
        const frontAirClamp = colFrontAirClamp[c];
        if (rowHasPout && frontAirClamp > 0.001) {
          const poutW = side === 1 ? _rowPoutCosL : side === 2 ? _rowPoutCosR
            : absV < puckerPuffBand145 ? bell(LUT_COS_BELL, absV * invPuckerPuffBand145) : 0;
          if (poutW !== 0) {
            const isRightSide = colIsRight[c] !== 0;
            const bias = farSideSign > 0
              ? (isRightSide ? 1 : (1 - hx * 0.9 > 0 ? 1 - hx * 0.9 : 0))
              : (!isRightSide ? 1 : (1 - hx * 0.9 > 0 ? 1 - hx * 0.9 : 0));
            srcU -= farSideSign * sideOPoutPx * poutW * bias * frontAirClamp;
          }
        }
        if (rowHasSpread && frontAirClamp > 0.001) {
          const spW = side === 1 ? _rowCosL : side === 2 ? _rowCosR
            : absV < cornerReachV ? bell(LUT_COS_BELL, absV * invCornerReachV) : 0;
          if (spW !== 0) srcU += farSideSign * sideISpreadRetractPx * spW * frontAirClamp;
        }
      }

      let cheekDispU = 0;
      let cheekDispV = 0;
      let cheekShade = 0;
      let cheekColorGuard = 1;
      if (cellAct !== 0 && (cduStep !== 0 || cdvStep !== 0 || cdsStep !== 0)) {
        if (colCheekLatGuardActive[c]) {
          const gx = gxRaw < 0 ? 0 : gxRaw >= width ? width - 1 : gxRaw;
          const oIdx = (gyOff + gx) * 4;
          const isL = u < 0;
          const d0 = sourcePixels[oIdx] - (isL ? p.cheekRefL0 : p.cheekRefR0);
          const d1 = sourcePixels[oIdx + 1] - (isL ? p.cheekRefL1 : p.cheekRefR1);
          const d2 = sourcePixels[oIdx + 2] - (isL ? p.cheekRefL2 : p.cheekRefR2);
          const colDiff = (d0 < 0 ? -d0 : d0) + (d1 < 0 ? -d1 : d1) + (d2 < 0 ? -d2 : d2);
          if (colDiff > 135) cheekColorGuard = 1 - colCheekOuterRimT[c] * sstep(135, 275, colDiff);
        }
        cheekDispU = cduStep;
        cheekDispV = cdvStep;
        cheekShade = cdsStep;
      }

      let finalSrcU = srcU - cheekDispU * cheekColorGuard;
      let finalSrcV = v - cheekDispV * cheekColorGuard;
      let shade = 1 + cheekShade * cheekColorGuard;

      if (rowHasCreases && cheekColorGuard > 0.001) {
        const au = colAbsU[c] * invMouthWidth;
        if ((p.nasoPathL || p.nasoPathR) ? au <= 1.15 : au >= 0.28 && au <= 0.9) {
          const isL = u < 0;
          shade += samplePerioralCreaseShade(
            au,
            vNorm,
            p.creaseNasoDrive + (isL ? p.microNasoDriveL : p.microNasoDriveR) * 2.2,
            p.creaseCornerDrive + (isL ? p.microDimpleL : p.microDimpleR) * 0.8,
            p.creaseMalarDrive + (isL ? p.microCheekL : p.microCheekR) * 0.5,
            cheekColorGuard,
            isL ? p.nasoPathL : p.nasoPathR,
            p.nasoWidthMul ?? 1
          );
        }
      }

      if (chinProt01 > 0.002) {
        const keepW = 1 - chinProt01;
        finalSrcU = u + (finalSrcU - u) * keepW;
        finalSrcV = v + (finalSrcV - v) * keepW;
        shade = 1 + (shade - 1) * keepW;
      }

      const dU = finalSrcU - u;
      const dV = finalSrcV - v;
      if (dU > _activeNegSkipDiffPx && dU < _activeSkipDiffPx && dV > _activeNegSkipDiffPx && dV < _activeSkipDiffPx && shade > 0.997 && shade < 1.003) continue;

      const sxRaw = mouthCenterX + finalSrcU;
      const syRaw = baseSrcY + dV;
      const sx = sxRaw < 0 ? 0 : sxRaw > srcClampMaxX ? srcClampMaxX : sxRaw;
      const sy = syRaw < 0 ? 0 : syRaw > srcClampMaxY ? srcClampMaxY : syRaw;
      const bx0 = sx | 0;
      const by0 = sy | 0;
      const bfx = sx - bx0;
      const bfy = sy - by0;
      const pxFlat = basePx + c;

      if (srcU32 !== null) {
        const p00 = by0 * width + bx0;
        const p01 = p00 + width;
        const c00 = srcU32[p00];
        const c10 = srcU32[p00 + 1];
        const c01 = srcU32[p01];
        const c11 = srcU32[p01 + 1];
        if (((c00 & c10 & c01 & c11) >>> 24) === 255) {
          const r0 = (c00 & 255) + (((c10 & 255) - (c00 & 255)) * bfx);
          const r1 = (c01 & 255) + (((c11 & 255) - (c01 & 255)) * bfx);
          const g0 = ((c00 >>> 8) & 255) + ((((c10 >>> 8) & 255) - ((c00 >>> 8) & 255)) * bfx);
          const g1 = ((c01 >>> 8) & 255) + ((((c11 >>> 8) & 255) - ((c01 >>> 8) & 255)) * bfx);
          const b0 = ((c00 >>> 16) & 255) + ((((c10 >>> 16) & 255) - ((c00 >>> 16) & 255)) * bfx);
          const b1 = ((c01 >>> 16) & 255) + ((((c11 >>> 16) & 255) - ((c01 >>> 16) & 255)) * bfx);
          let r: number, g: number, b: number;
          if (shade === 1) {
            r = (r0 + (r1 - r0) * bfy + 0.5) | 0;
            g = (g0 + (g1 - g0) * bfy + 0.5) | 0;
            b = (b0 + (b1 - b0) * bfy + 0.5) | 0;
          } else {
            r = ((r0 + (r1 - r0) * bfy) * shade + 0.5) | 0;
            g = ((g0 + (g1 - g0) * bfy) * shade + 0.5) | 0;
            b = ((b0 + (b1 - b0) * bfy) * shade + 0.5) | 0;
            if (shade < 0 || shade > 1) {
              if (r > 255) r = 255; else if (r < 0) r = 0;
              if (g > 255) g = 255; else if (g < 0) g = 0;
              if (b > 255) b = 255; else if (b < 0) b = 0;
            }
          }
          outImageU32[pxFlat] = 0xff000000 | (b << 16) | (g << 8) | r;
          continue;
        }
      }
      writeBilinearFallback(sourcePixels, out, outImageU32, width, srcStride, pxFlat, by0, bx0, bfx, bfy, shade, 1);
    }
  }
}

function warpUpperSkinNearRow(
  p: MouthWarpParams,
  srcU32: Uint32Array | null,
  v: number,
  loopStartC: number,
  loopEndC: number
): void {
  const sourcePixels = p.sourcePixels;
  const width = p.width;
  const height = p.height;
  const srcStride = p.srcStride;
  const srcClampMaxX = p.srcClampMaxX;
  const srcClampMaxY = p.srcClampMaxY;
  const out = p.out;
  const outImageU32 = p.outImageU32;
  const roiX = p.roiX;
  const gLut = p.gLut;
  const gMinX = p.gMinX;
  const gMaxX = p.gMaxX;
  const rowGlassesOff = _rowGlassesOff;
  const hasGlasses = rowGlassesOff >= 0;
  const chinProtAlpha = p.chinProtAlpha;
  const hasChinProt = chinProtAlpha !== null;
  const hasCheek = p.hasCheekActive && _rowCheekActive;
  const hasVol = p.hasMouthVolShading;
  const hasZBulge = p.zBulgePinch > 0.008;
  const hasLipWrap = hasVol && p.lipWrapFalloffGain > 0.005;
  const gy = _rowGy;
  const gyOff = _rowGyOff;
  const basePx = _rowBasePx;
  const pxBase = _rowPxBase;
  const rowCanShiftU = _rowCanShiftU;
  const rowHasPout = _rowHasPout;
  const rowHasSpread = _rowHasSpread;
  const canSkipUnchangedU = _rowCanSkipU;
  const mouthCenterX = p.mouthCenterX;
  const baseSrcY = p.mouthCenterY + v;

  const upperReach = p.upperReach;
  const invUpperReach = p.invUpperReach;
  const noseProtHalfW = p.noseProtHalfW;
  const invNoseProtHalfW = p.invNoseProtHalfW;
  const noseSmooth0 = upperReach * 0.36;
  const noseSmooth1 = upperReach * 0.88;
  const cornerReachV = p.cornerReachV;
  const invCornerReachV = p.invCornerReachV;
  const puckerPuffBand = p.puckerPuffBand;
  const puckerPuffBand145 = puckerPuffBand * 1.45;
  const invPuckerPuffBand145 = 1 / puckerPuffBand145;
  const invPuckerPuffBand = p.invPuckerPuffBand;
  const perspPivotU = p.perspPivotU;
  const farSideSign = p.farSideSign;
  const sideOPoutPx = p.sideOPoutPx;
  const sideISpreadRetractPx = p.sideISpreadRetractPx;
  const uLeft = p.uLeft;
  const uRight = p.uRight;
  const lipLutScale = p.invLocalSpan * LIP_LUT_N;
  const lipRimBevelGain = p.lipRimBevelGain;
  const lipWrapFalloffGain = p.lipWrapFalloffGain;
  const zBulgePinch = p.zBulgePinch;
  const invMouthWidth = 1 / Math.max(1, p.mouthWidth);
  const invCheekSpanU = p.invCheekSpanU;
  const vNorm = v * invMouthWidth;
  const rowHasCreases = p.hasSpeechCreases && ((p.nasoPathL || p.nasoPathR) ? vNorm >= -0.95 && vNorm <= 0.45 : vNorm >= -0.66 && vNorm <= 0.24);

  let c = loopStartC;
  while (c <= loopEndC) {
    let spanEnd = loopEndC;
    let cellAct = 0;
    let cduStep = 0, cdvStep = 0, cdsStep = 0, dux = 0, dvx = 0, dsx = 0;
    if (hasCheek) {
      const gx0 = colCheekCell[c];
      const ce = cellColEnd[gx0];
      spanEnd = ce < loopEndC ? ce : loopEndC;
      if (rowCheekCellAct[gx0]) {
        cellAct = 1;
        const du = rowCheekDU[gx0], dv = rowCheekDV[gx0], ds = rowCheekDS[gx0];
        const tx0 = colCheekTx[c];
        cduStep = rowCheekU0[gx0] + du * tx0;
        cdvStep = rowCheekV0[gx0] + dv * tx0;
        cdsStep = rowCheekS0[gx0] + ds * tx0;
        dux = du * invCheekSpanU;
        dvx = dv * invCheekSpanU;
        dsx = ds * invCheekSpanU;
      }
    }

    for (; c <= spanEnd; c++, cduStep += dux, cdvStep += dvx, cdsStep += dsx) {
      const px = pxBase + c;
      const gxRaw = roiX + px;
      if (hasGlasses && gxRaw >= gMinX && gxRaw <= gMaxX && gLut![rowGlassesOff + gxRaw] !== 0) continue;

      let chinProt01 = 0;
      if (hasChinProt && gxRaw >= 0 && gxRaw < width && gy >= 0 && gy < height) {
        chinProt01 = sampleChinProtectMask01(chinProtAlpha!, p.chinProtW, p.chinProtH, gxRaw, gy, p.chinProtScaleX, p.chinProtScaleY);
        if (chinProt01 >= 0.996) continue;
      }

      const u = colU[c];
      const hx = colHx[c];
      let srcU = u;
      let uChanged = false;
      if (rowCanShiftU) {
        const side = colRestMidSide[c];
        let absV = 0;
        if (side === 0) {
          const d = v - colRestMidOut[c];
          absV = d < 0 ? -d : d;
        }
        const wmDeltaFree = colWmDeltaFree[c];
        if (wmDeltaFree !== 0) {
          const wCos = side === 1 ? _rowCosL : side === 2 ? _rowCosR
            : absV < cornerReachV ? bell(LUT_COS_BELL, absV * invCornerReachV) : 0;
          if (wCos !== 0) {
            const localWidthScale = 1 + wmDeltaFree * wCos;
            srcU = perspPivotU + colUFromPiv[c] / (localWidthScale > 0.22 ? localWidthScale : 0.22);
            uChanged = true;
          }
        }
        const frontAirClamp = colFrontAirClamp[c];
        if (rowHasPout && frontAirClamp > 0.001) {
          const poutW = side === 1 ? _rowPoutCosL : side === 2 ? _rowPoutCosR
            : absV < puckerPuffBand145 ? bell(LUT_COS_BELL, absV * invPuckerPuffBand145) : 0;
          if (poutW !== 0) {
            const isRightSide = colIsRight[c] !== 0;
            const bias = farSideSign > 0
              ? (isRightSide ? 1 : (1 - hx * 0.9 > 0 ? 1 - hx * 0.9 : 0))
              : (!isRightSide ? 1 : (1 - hx * 0.9 > 0 ? 1 - hx * 0.9 : 0));
            srcU -= farSideSign * sideOPoutPx * poutW * bias * frontAirClamp;
            uChanged = true;
          }
        }
        if (rowHasSpread && frontAirClamp > 0.001) {
          const spW = side === 1 ? _rowCosL : side === 2 ? _rowCosR
            : absV < cornerReachV ? bell(LUT_COS_BELL, absV * invCornerReachV) : 0;
          if (spW !== 0) {
            srcU += farSideSign * sideISpreadRetractPx * spW * frontAirClamp;
            uChanged = true;
          }
        }
      }

      const outerTopEdge = colOuterTopEdge[c];
      const vDist = outerTopEdge - v;
      let srcV = v;
      let shade = 1;
      if (vDist < upperReach) {
        let tOutTop: number;
        if (!uChanged && canSkipUnchangedU) {
          tOutTop = colTargetSrcOuterTop[c];
        } else {
          if (hasZBulge && hx < 1.02 && vDist < puckerPuffBand) {
            srcU += colUFromPiv[c] * zBulgePinch * (hx * 1.32 - 0.38) * bell(LUT_SIN_BELL, vDist * invPuckerPuffBand) * (1 - hx * 0.30);
          }
          if (srcU <= uLeft) {
            tOutTop = _edgeInTopL;
          } else if (srcU >= uRight) {
            tOutTop = _edgeInTopR;
          } else {
            const f = (srcU - uLeft) * lipLutScale;
            if (f >= LIP_LUT_N) {
              tOutTop = lutFrameOutTop[LIP_LUT_N];
            } else {
              const i0 = f | 0;
              tOutTop = lutFrameOutTop[i0] + (lutFrameOutTop[i0 + 1] - lutFrameOutTop[i0]) * (f - i0);
            }
          }
        }
        const absU = colAbsU[c];
        const nosePin = absU < noseProtHalfW && vDist > noseSmooth0
          ? 1 - 0.42 * (1 - absU * invNoseProtHalfW) * sstep(noseSmooth0, noseSmooth1, vDist)
          : 1;
        srcV = v - (outerTopEdge - tOutTop) * bell(LUT_COS_BELL, vDist * invUpperReach) * nosePin;
        if (hasVol) {
          if (hx < 0.94 && colDefThickTop[c] <= 0.05 && vDist < 2.2) {
            shade -= lipRimBevelGain * 0.48 * (1 - vDist * (1 / 2.2)) * (1 - hx * 0.42);
          }
          if (hasLipWrap && colCornerZActive[c] !== 0) {
            shade -= lipWrapFalloffGain * colCornerZ2[c] * (1 - vDist * invUpperReach);
          }
        }
      }

      let cheekDispU = 0;
      let cheekDispV = 0;
      let cheekShade = 0;
      let cheekColorGuard = 1;
      if (cellAct !== 0 && (cduStep !== 0 || cdvStep !== 0 || cdsStep !== 0)) {
        if (colCheekLatGuardActive[c]) {
          const gx = gxRaw < 0 ? 0 : gxRaw >= width ? width - 1 : gxRaw;
          const oIdx = (gyOff + gx) * 4;
          const isL = u < 0;
          const d0 = sourcePixels[oIdx] - (isL ? p.cheekRefL0 : p.cheekRefR0);
          const d1 = sourcePixels[oIdx + 1] - (isL ? p.cheekRefL1 : p.cheekRefR1);
          const d2 = sourcePixels[oIdx + 2] - (isL ? p.cheekRefL2 : p.cheekRefR2);
          const colDiff = (d0 < 0 ? -d0 : d0) + (d1 < 0 ? -d1 : d1) + (d2 < 0 ? -d2 : d2);
          if (colDiff > 135) cheekColorGuard = 1 - colCheekOuterRimT[c] * sstep(135, 275, colDiff);
        }
        cheekDispU = cduStep;
        cheekDispV = cdvStep;
        cheekShade = cdsStep;
      }

      let finalSrcU = srcU - cheekDispU * cheekColorGuard;
      let finalSrcV = srcV - cheekDispV * cheekColorGuard;
      shade += cheekShade * cheekColorGuard;

      if (rowHasCreases && cheekColorGuard > 0.001) {
        const au = colAbsU[c] * invMouthWidth;
        if ((p.nasoPathL || p.nasoPathR) ? au <= 1.15 : au >= 0.28 && au <= 0.9) {
          const isL = u < 0;
          shade += samplePerioralCreaseShade(
            au,
            vNorm,
            p.creaseNasoDrive + (isL ? p.microNasoDriveL : p.microNasoDriveR) * 2.2,
            p.creaseCornerDrive + (isL ? p.microDimpleL : p.microDimpleR) * 0.8,
            p.creaseMalarDrive + (isL ? p.microCheekL : p.microCheekR) * 0.5,
            cheekColorGuard,
            isL ? p.nasoPathL : p.nasoPathR,
            p.nasoWidthMul ?? 1
          );
        }
      }

      if (chinProt01 > 0.002) {
        const keepW = 1 - chinProt01;
        finalSrcU = u + (finalSrcU - u) * keepW;
        finalSrcV = v + (finalSrcV - v) * keepW;
        shade = 1 + (shade - 1) * keepW;
      }

      const dU = finalSrcU - u;
      const dV = finalSrcV - v;
      if (dU > _activeNegSkipDiffPx && dU < _activeSkipDiffPx && dV > _activeNegSkipDiffPx && dV < _activeSkipDiffPx && shade > 0.997 && shade < 1.003) continue;

      const sxRaw = mouthCenterX + finalSrcU;
      const syRaw = baseSrcY + dV;
      const sx = sxRaw < 0 ? 0 : sxRaw > srcClampMaxX ? srcClampMaxX : sxRaw;
      const sy = syRaw < 0 ? 0 : syRaw > srcClampMaxY ? srcClampMaxY : syRaw;
      const bx0 = sx | 0;
      const by0 = sy | 0;
      const bfx = sx - bx0;
      const bfy = sy - by0;
      const pxFlat = basePx + c;

      if (srcU32 !== null) {
        const p00 = by0 * width + bx0;
        const p01 = p00 + width;
        const c00 = srcU32[p00];
        const c10 = srcU32[p00 + 1];
        const c01 = srcU32[p01];
        const c11 = srcU32[p01 + 1];
        if (((c00 & c10 & c01 & c11) >>> 24) === 255) {
          const r0 = (c00 & 255) + (((c10 & 255) - (c00 & 255)) * bfx);
          const r1 = (c01 & 255) + (((c11 & 255) - (c01 & 255)) * bfx);
          const g0 = ((c00 >>> 8) & 255) + ((((c10 >>> 8) & 255) - ((c00 >>> 8) & 255)) * bfx);
          const g1 = ((c01 >>> 8) & 255) + ((((c11 >>> 8) & 255) - ((c01 >>> 8) & 255)) * bfx);
          const b0 = ((c00 >>> 16) & 255) + ((((c10 >>> 16) & 255) - ((c00 >>> 16) & 255)) * bfx);
          const b1 = ((c01 >>> 16) & 255) + ((((c11 >>> 16) & 255) - ((c01 >>> 16) & 255)) * bfx);
          let r: number, g: number, b: number;
          if (shade === 1) {
            r = (r0 + (r1 - r0) * bfy + 0.5) | 0;
            g = (g0 + (g1 - g0) * bfy + 0.5) | 0;
            b = (b0 + (b1 - b0) * bfy + 0.5) | 0;
          } else {
            r = ((r0 + (r1 - r0) * bfy) * shade + 0.5) | 0;
            g = ((g0 + (g1 - g0) * bfy) * shade + 0.5) | 0;
            b = ((b0 + (b1 - b0) * bfy) * shade + 0.5) | 0;
            if (shade < 0 || shade > 1) {
              if (r > 255) r = 255; else if (r < 0) r = 0;
              if (g > 255) g = 255; else if (g < 0) g = 0;
              if (b > 255) b = 255; else if (b < 0) b = 0;
            }
          }
          outImageU32[pxFlat] = 0xff000000 | (b << 16) | (g << 8) | r;
          continue;
        }
      }
      writeBilinearFallback(sourcePixels, out, outImageU32, width, srcStride, pxFlat, by0, bx0, bfx, bfy, shade, 1);
    }
  }
}

function warpChinSimpleRow(
  p: MouthWarpParams,
  srcU32: Uint32Array | null,
  v: number,
  loopStartC: number,
  loopEndC: number
): void {
  const rowCanShiftU = _rowCanShiftU;
  const rowHasPout = _rowHasPout;
  const rowHasSpread = _rowHasSpread;
  const canSkipStopFree = !rowHasPout && !rowHasSpread;
  if (!rowCanShiftU) {
    while (loopStartC <= loopEndC && v >= colChinStopV[loopStartC]) loopStartC++;
    while (loopEndC >= loopStartC && v >= colChinStopV[loopEndC]) loopEndC--;
  } else if (canSkipStopFree) {
    while (loopStartC <= loopEndC && v >= colChinStopV[loopStartC] && colWmDeltaFree[loopStartC] === 0) loopStartC++;
    while (loopEndC >= loopStartC && v >= colChinStopV[loopEndC] && colWmDeltaFree[loopEndC] === 0) loopEndC--;
  }
  if (loopStartC > loopEndC) return;

  const sourcePixels = p.sourcePixels;
  const width = p.width;
  const height = p.height;
  const srcStride = p.srcStride;
  const srcClampMaxX = p.srcClampMaxX;
  const srcClampMaxY = p.srcClampMaxY;
  const out = p.out;
  const outImageU32 = p.outImageU32;
  const roiX = p.roiX;
  const hasCheek = p.hasCheekActive && _rowCheekActive;
  const hasVol = p.hasMouthVolShading;
  const hasLipWrap = hasVol && p.lipWrapFalloffGain > 0.005;
  const jawTmjRecess = p.jawTmjRecess ?? 0;
  const hasTmjRecess = jawTmjRecess > 0.0005;
  const openMentDrive = p.effectiveOpenness > 0.42 ? (p.effectiveOpenness - 0.42) * 0.55 : 0;
  const roundMentDrive = p.roundness > 0.35 ? (p.roundness - 0.35) * 0.65 : 0;
  const pressOrLabioMax = p.pressFactor > p.labioTuck ? p.pressFactor : p.labioTuck;
  const rawMent = pressOrLabioMax > openMentDrive ? pressOrLabioMax : openMentDrive;
  const mentPadDrive = rawMent > roundMentDrive ? rawMent : roundMentDrive;
  const hasMentPad = mentPadDrive > 0.12;
  const openClamped = p.effectiveOpenness < 1 ? p.effectiveOpenness : 1;
  const gy = _rowGy;
  const gyOff = _rowGyOff;
  const basePx = _rowBasePx;
  const pxBase = _rowPxBase;
  const canSkipUnchangedU = _rowCanSkipU;
  const mouthCenterX = p.mouthCenterX;
  const baseSrcY = p.mouthCenterY + v;

  const submentalTaperSpan = p.submentalTaperSpan;
  const invSubmentalTaperSpan = p.invSubmentalTaperSpan;
  const submentalShadeSpan = submentalTaperSpan * 0.85;
  const cornerReachV = p.cornerReachV;
  const invCornerReachV = p.invCornerReachV;
  const puckerPuffBand145 = p.puckerPuffBand * 1.45;
  const invPuckerPuffBand145 = 1 / puckerPuffBand145;
  const puckerBotBand = p.puckerBotBand;
  const invPuckerBotBand = p.invPuckerBotBand;
  const puckerBotBand125 = puckerBotBand * 1.25;
  const invPuckerBotBand125 = 1 / puckerBotBand125;
  const perspPivotU = p.perspPivotU;
  const farSideSign = p.farSideSign;
  const sideOPoutPx = p.sideOPoutPx;
  const sideISpreadRetractPx = p.sideISpreadRetractPx;
  const uLeft = p.uLeft;
  const uRight = p.uRight;
  const lipLutScale = p.invLocalSpan * LIP_LUT_N;
  const lipMentoShadowGain = p.lipMentoShadowGain;
  const lipWrapFalloffGain = p.lipWrapFalloffGain;
  const effectiveOpenness = p.effectiveOpenness;
  const chinSkinRef0 = p.chinSkinRef0;
  const chinSkinRef1 = p.chinSkinRef1;
  const chinSkinRef2 = p.chinSkinRef2;
  const invCheekSpanU = p.invCheekSpanU;

  let c = loopStartC;
  while (c <= loopEndC) {
    let spanEnd = loopEndC;
    let cellAct = 0;
    let cduStep = 0, cdvStep = 0, cdsStep = 0, dux = 0, dvx = 0, dsx = 0;
    if (hasCheek) {
      const gx0 = colCheekCell[c];
      const ce = cellColEnd[gx0];
      spanEnd = ce < loopEndC ? ce : loopEndC;
      if (rowCheekCellAct[gx0]) {
        cellAct = 1;
        const du = rowCheekDU[gx0], dv = rowCheekDV[gx0], ds = rowCheekDS[gx0];
        const tx0 = colCheekTx[c];
        cduStep = rowCheekU0[gx0] + du * tx0;
        cdvStep = rowCheekV0[gx0] + dv * tx0;
        cdsStep = rowCheekS0[gx0] + ds * tx0;
        dux = du * invCheekSpanU;
        dvx = dv * invCheekSpanU;
        dsx = ds * invCheekSpanU;
      }
    }

    for (; c <= spanEnd; c++, cduStep += dux, cdvStep += dvx, cdsStep += dsx) {
      if (canSkipStopFree && v >= colChinStopV[c] && (!rowCanShiftU || colWmDeltaFree[c] === 0)) continue;

      const u = colU[c];
      const hx = colHx[c];
      let srcU = u;
      let uChanged = false;
      if (rowCanShiftU) {
        const side = colRestMidSide[c];
        let absV = 0;
        if (side === 0) {
          const d = v - colRestMidOut[c];
          absV = d < 0 ? -d : d;
        }
        const wmDeltaFree = colWmDeltaFree[c];
        if (wmDeltaFree !== 0) {
          const wCos = side === 1 ? _rowCosL : side === 2 ? _rowCosR
            : absV < cornerReachV ? bell(LUT_COS_BELL, absV * invCornerReachV) : 0;
          if (wCos !== 0) {
            const localWidthScale = 1 + wmDeltaFree * wCos;
            srcU = perspPivotU + colUFromPiv[c] / (localWidthScale > 0.22 ? localWidthScale : 0.22);
            uChanged = true;
          }
        }
        const frontAirClamp = colFrontAirClamp[c];
        if (rowHasPout && frontAirClamp > 0.001) {
          const poutW = side === 1 ? _rowPoutCosL : side === 2 ? _rowPoutCosR
            : absV < puckerPuffBand145 ? bell(LUT_COS_BELL, absV * invPuckerPuffBand145) : 0;
          if (poutW !== 0) {
            const isRightSide = colIsRight[c] !== 0;
            const bias = farSideSign > 0
              ? (isRightSide ? 1 : (1 - hx * 0.9 > 0 ? 1 - hx * 0.9 : 0))
              : (!isRightSide ? 1 : (1 - hx * 0.9 > 0 ? 1 - hx * 0.9 : 0));
            srcU -= farSideSign * sideOPoutPx * poutW * bias * frontAirClamp;
            uChanged = true;
          }
        }
        if (rowHasSpread && frontAirClamp > 0.001) {
          const spW = side === 1 ? _rowCosL : side === 2 ? _rowCosR
            : absV < cornerReachV ? bell(LUT_COS_BELL, absV * invCornerReachV) : 0;
          if (spW !== 0) {
            srcU += farSideSign * sideISpreadRetractPx * spW * frontAirClamp;
            uChanged = true;
          }
        }
      }

      const gxRaw = roiX + pxBase + c;
      const deformedChinV = colDeformedChinV[c];
      const submentalDist = v - deformedChinV;
      let subGuard = submentalDist >= submentalTaperSpan ? 0 : -1;
      let srcV = v;
      let shade = 1;

      if (submentalDist < submentalTaperSpan) {
        const outerBotEdge = colOuterBotEdge[c];
        const vDist = v - outerBotEdge;
        let tOutBot: number, effRestChinV: number;
        if (!uChanged && canSkipUnchangedU) {
          tOutBot = colTargetSrcOuterBot[c];
          effRestChinV = colEffRestChinV[c];
        } else {
          if (srcU <= uLeft) {
            tOutBot = _edgeInBotL;
          } else if (srcU >= uRight) {
            tOutBot = _edgeInBotR;
          } else {
            const f = (srcU - uLeft) * lipLutScale;
            if (f >= LIP_LUT_N) {
              tOutBot = lutFrameOutBot[LIP_LUT_N];
            } else {
              const i0 = f | 0;
              tOutBot = lutFrameOutBot[i0] + (lutFrameOutBot[i0 + 1] - lutFrameOutBot[i0]) * (f - i0);
            }
          }
          const rChin = colRestChinV[c];
          effRestChinV = rChin > tOutBot + 4 ? rChin : tOutBot + 4;
        }

        const effMandibleW = colEffMandibleW[c];
        if (v <= deformedChinV) {
          const invSpan = colInvBodySpan[c];
          const tBody = invSpan > 0 ? vDist * invSpan : 1;
          if (hasTmjRecess && effMandibleW > 0.05) {
            srcU += colUFromPiv[c] * jawTmjRecess * effMandibleW * 0.34 * bell(LUT_SIN_BELL, tBody);
          }
          srcV = tOutBot + (effRestChinV - tOutBot) * tBody;
          if (hasVol) {
            if (lipMentoShadowGain > 0.008 && hx < 0.82 && vDist < puckerBotBand125) {
              shade -= lipMentoShadowGain * bell(LUT_SIN_BELL, vDist * invPuckerBotBand125) * (1 - hx * 0.65);
            }
            if (hasLipWrap && colCornerZActive[c] !== 0 && vDist < puckerBotBand) {
              shade -= lipWrapFalloffGain * colCornerZ2[c] * (1 - vDist * invPuckerBotBand);
            }
          }
          if (hasMentPad && hx < 0.72 && tBody > 0.22 && tBody < 0.88) {
            shade += (0.028 * mentPadDrive - (openMentDrive > 0.02 && tBody > 0.56 ? 0.014 * openMentDrive : 0)) * bell(LUT_SIN_BELL, (tBody - 0.22) * (1 / 0.66)) * (1 - hx * 0.75);
          }
          if (effectiveOpenness > 0.18 && tBody > 0.72 && effMandibleW > 0.15) {
            shade -= 0.042 * openClamped * ((tBody - 0.72) * (1 / 0.28)) * effMandibleW;
          }
        } else {
          const chinDisp = deformedChinV - effRestChinV;
          if (chinDisp !== 0 || (effectiveOpenness > 0.18 && effMandibleW > 0.15)) {
            subGuard = submentalDist > 2
              ? computeSubmentalGuard(sourcePixels, width, height, gxRaw, gy, submentalDist, chinSkinRef0, chinSkinRef1, chinSkinRef2)
              : 1;
            if (subGuard > 0.001) {
              srcV = v - chinDisp * bell(LUT_COS_BELL, submentalDist * invSubmentalTaperSpan) * subGuard;
              if (effectiveOpenness > 0.18 && effMandibleW > 0.15) {
                shade -= 0.055 * openClamped * (1 - sstep(0, submentalShadeSpan, submentalDist)) * effMandibleW * subGuard;
              }
            }
          }
        }
      }

      let cheekDispU = 0;
      let cheekDispV = 0;
      let cheekShade = 0;
      let cheekColorGuard = 1;
      if (cellAct !== 0 && subGuard !== 0 && (cduStep !== 0 || cdvStep !== 0 || cdsStep !== 0)) {
        if (submentalDist > 0) {
          if (subGuard < 0) {
            subGuard = submentalDist > 2
              ? computeSubmentalGuard(sourcePixels, width, height, gxRaw, gy, submentalDist, chinSkinRef0, chinSkinRef1, chinSkinRef2)
              : 1;
          }
          cheekColorGuard = subGuard;
        }
        if (cheekColorGuard > 0.001 && colCheekLatGuardActive[c]) {
          const gx = gxRaw < 0 ? 0 : gxRaw >= width ? width - 1 : gxRaw;
          const oIdx = (gyOff + gx) * 4;
          const isL = u < 0;
          const d0 = sourcePixels[oIdx] - (isL ? p.cheekRefL0 : p.cheekRefR0);
          const d1 = sourcePixels[oIdx + 1] - (isL ? p.cheekRefL1 : p.cheekRefR1);
          const d2 = sourcePixels[oIdx + 2] - (isL ? p.cheekRefL2 : p.cheekRefR2);
          const colDiff = (d0 < 0 ? -d0 : d0) + (d1 < 0 ? -d1 : d1) + (d2 < 0 ? -d2 : d2);
          if (colDiff > 135) cheekColorGuard *= 1 - colCheekOuterRimT[c] * sstep(135, 275, colDiff);
        }
        cheekDispU = cduStep;
        cheekDispV = cdvStep;
        cheekShade = cdsStep;
      } else if (subGuard === 0) {
        cheekColorGuard = 0;
      }

      const finalSrcU = srcU - cheekDispU * cheekColorGuard;
      const dV = srcV - cheekDispV * cheekColorGuard - v;
      shade += cheekShade * cheekColorGuard;

      const dU = finalSrcU - u;
      if (dU > _activeNegSkipDiffPx && dU < _activeSkipDiffPx && dV > _activeNegSkipDiffPx && dV < _activeSkipDiffPx && shade > 0.997 && shade < 1.003) continue;

      const sxRaw = mouthCenterX + finalSrcU;
      const syRaw = baseSrcY + dV;
      const sx = sxRaw < 0 ? 0 : sxRaw > srcClampMaxX ? srcClampMaxX : sxRaw;
      const sy = syRaw < 0 ? 0 : syRaw > srcClampMaxY ? srcClampMaxY : syRaw;
      const bx0 = sx | 0;
      const by0 = sy | 0;
      const bfx = sx - bx0;
      const bfy = sy - by0;
      const pxFlat = basePx + c;

      if (srcU32 !== null) {
        const p00 = by0 * width + bx0;
        const p01 = p00 + width;
        const c00 = srcU32[p00];
        const c10 = srcU32[p00 + 1];
        const c01 = srcU32[p01];
        const c11 = srcU32[p01 + 1];
        if (((c00 & c10 & c01 & c11) >>> 24) === 255) {
          const r0 = (c00 & 255) + (((c10 & 255) - (c00 & 255)) * bfx);
          const r1 = (c01 & 255) + (((c11 & 255) - (c01 & 255)) * bfx);
          const g0 = ((c00 >>> 8) & 255) + ((((c10 >>> 8) & 255) - ((c00 >>> 8) & 255)) * bfx);
          const g1 = ((c01 >>> 8) & 255) + ((((c11 >>> 8) & 255) - ((c01 >>> 8) & 255)) * bfx);
          const b0 = ((c00 >>> 16) & 255) + ((((c10 >>> 16) & 255) - ((c00 >>> 16) & 255)) * bfx);
          const b1 = ((c01 >>> 16) & 255) + ((((c11 >>> 16) & 255) - ((c01 >>> 16) & 255)) * bfx);
          let r: number, g: number, b: number;
          if (shade === 1) {
            r = (r0 + (r1 - r0) * bfy + 0.5) | 0;
            g = (g0 + (g1 - g0) * bfy + 0.5) | 0;
            b = (b0 + (b1 - b0) * bfy + 0.5) | 0;
          } else {
            r = ((r0 + (r1 - r0) * bfy) * shade + 0.5) | 0;
            g = ((g0 + (g1 - g0) * bfy) * shade + 0.5) | 0;
            b = ((b0 + (b1 - b0) * bfy) * shade + 0.5) | 0;
            if (shade < 0 || shade > 1) {
              if (r > 255) r = 255; else if (r < 0) r = 0;
              if (g > 255) g = 255; else if (g < 0) g = 0;
              if (b > 255) b = 255; else if (b < 0) b = 0;
            }
          }
          outImageU32[pxFlat] = 0xff000000 | (b << 16) | (g << 8) | r;
          continue;
        }
      }
      writeBilinearFallback(sourcePixels, out, outImageU32, width, srcStride, pxFlat, by0, bx0, bfx, bfy, shade, 1);
    }
  }
}

function warpChinRow(
  p: MouthWarpParams,
  srcU32: Uint32Array | null,
  v: number,
  loopStartC: number,
  loopEndC: number
): void {
  const rowCanShiftU = _rowCanShiftU;
  const rowHasPout = _rowHasPout;
  const rowHasSpread = _rowHasSpread;
  const canSkipStopFree = !rowHasPout && !rowHasSpread;
  if (!rowCanShiftU) {
    while (loopStartC <= loopEndC && v >= colChinStopV[loopStartC]) loopStartC++;
    while (loopEndC >= loopStartC && v >= colChinStopV[loopEndC]) loopEndC--;
  } else if (canSkipStopFree) {
    while (loopStartC <= loopEndC && v >= colChinStopV[loopStartC] && colWmDeltaFree[loopStartC] === 0) loopStartC++;
    while (loopEndC >= loopStartC && v >= colChinStopV[loopEndC] && colWmDeltaFree[loopEndC] === 0) loopEndC--;
  }
  if (loopStartC > loopEndC) return;

  const sourcePixels = p.sourcePixels;
  const width = p.width;
  const height = p.height;
  const srcStride = p.srcStride;
  const srcClampMaxX = p.srcClampMaxX;
  const srcClampMaxY = p.srcClampMaxY;
  const out = p.out;
  const outImageU32 = p.outImageU32;
  const roiX = p.roiX;
  const gLut = p.gLut;
  const gMinX = p.gMinX;
  const gMaxX = p.gMaxX;
  const rowGlassesOff = _rowGlassesOff;
  const hasGlasses = rowGlassesOff >= 0;
  const chinProtAlpha = p.chinProtAlpha;
  const hasChinProt = chinProtAlpha !== null;
  const hasCheek = p.hasCheekActive && _rowCheekActive;
  const hasHeadPose = p.hasHeadPose;
  const hasVol = p.hasMouthVolShading;
  const hasZBulge = p.zBulgePinch > 0.008;
  const hasJawShear = p.jawShearSlope !== 0;
  const hasLipWrap = hasVol && p.lipWrapFalloffGain > 0.005;
  const jawTmjRecess = p.jawTmjRecess ?? 0;
  const hasTmjRecess = jawTmjRecess > 0.0005;
  const openMentDrive = p.effectiveOpenness > 0.42 ? (p.effectiveOpenness - 0.42) * 0.55 : 0;
  const roundMentDrive = p.roundness > 0.35 ? (p.roundness - 0.35) * 0.65 : 0;
  const pressOrLabioMax = p.pressFactor > p.labioTuck ? p.pressFactor : p.labioTuck;
  const rawMent = pressOrLabioMax > openMentDrive ? pressOrLabioMax : openMentDrive;
  const mentPadDrive = rawMent > roundMentDrive ? rawMent : roundMentDrive;
  const hasMentPad = mentPadDrive > 0.12;
  const openClamped = p.effectiveOpenness < 1 ? p.effectiveOpenness : 1;
  const gy = _rowGy;
  const gyOff = _rowGyOff;
  const basePx = _rowBasePx;
  const pxBase = _rowPxBase;
  const canSkipUnchangedU = _rowCanSkipU;
  const mouthCenterX = p.mouthCenterX;
  const baseSrcY = p.mouthCenterY + v;

  const headSpan = p.headMeshSubmentalFadeSpan;
  const submentalTaperSpan = p.submentalTaperSpan;
  const invSubmentalTaperSpan = p.invSubmentalTaperSpan;
  const submentalShadeSpan = submentalTaperSpan * 0.85;
  const cornerReachV = p.cornerReachV;
  const invCornerReachV = p.invCornerReachV;
  const puckerPuffBand145 = p.puckerPuffBand * 1.45;
  const invPuckerPuffBand145 = 1 / puckerPuffBand145;
  const puckerBotBand = p.puckerBotBand;
  const invPuckerBotBand = p.invPuckerBotBand;
  const puckerBotBand125 = puckerBotBand * 1.25;
  const invPuckerBotBand125 = 1 / puckerBotBand125;
  const perspPivotU = p.perspPivotU;
  const farSideSign = p.farSideSign;
  const sideOPoutPx = p.sideOPoutPx;
  const sideISpreadRetractPx = p.sideISpreadRetractPx;
  const uLeft = p.uLeft;
  const uRight = p.uRight;
  const lipLutScale = p.invLocalSpan * LIP_LUT_N;
  const jawShearSlope = p.jawShearSlope;
  const lipMentoShadowGain = p.lipMentoShadowGain;
  const lipWrapFalloffGain = p.lipWrapFalloffGain;
  const zBulgePinch = p.zBulgePinch;
  const effectiveOpenness = p.effectiveOpenness;
  const chinSkinRef0 = p.chinSkinRef0;
  const chinSkinRef1 = p.chinSkinRef1;
  const chinSkinRef2 = p.chinSkinRef2;
  const invMouthWidth = 1 / Math.max(1, p.mouthWidth);
  const invCheekSpanU = p.invCheekSpanU;
  const vNorm = v * invMouthWidth;
  const rowHasCreases = p.hasSpeechCreases && ((p.nasoPathL || p.nasoPathR) ? vNorm >= -0.95 && vNorm <= 0.45 : vNorm >= -0.66 && vNorm <= 0.24);

  let c = loopStartC;
  while (c <= loopEndC) {
    let spanEnd = loopEndC;
    let cellAct = 0;
    let cduStep = 0, cdvStep = 0, cdsStep = 0, dux = 0, dvx = 0, dsx = 0;
    if (hasCheek) {
      const gx0 = colCheekCell[c];
      const ce = cellColEnd[gx0];
      spanEnd = ce < loopEndC ? ce : loopEndC;
      if (rowCheekCellAct[gx0]) {
        cellAct = 1;
        const du = rowCheekDU[gx0], dv = rowCheekDV[gx0], ds = rowCheekDS[gx0];
        const tx0 = colCheekTx[c];
        cduStep = rowCheekU0[gx0] + du * tx0;
        cdvStep = rowCheekV0[gx0] + dv * tx0;
        cdsStep = rowCheekS0[gx0] + ds * tx0;
        dux = du * invCheekSpanU;
        dvx = dv * invCheekSpanU;
        dsx = ds * invCheekSpanU;
      }
    }

    for (; c <= spanEnd; c++, cduStep += dux, cdvStep += dvx, cdsStep += dsx) {
      if (canSkipStopFree && v >= colChinStopV[c] && (!rowCanShiftU || colWmDeltaFree[c] === 0)) continue;

      const px = pxBase + c;
      const gxRaw = roiX + px;
      if (hasGlasses && gxRaw >= gMinX && gxRaw <= gMaxX && gLut![rowGlassesOff + gxRaw] !== 0) continue;

      const deformedChinV = colDeformedChinV[c];
      const submentalDist = v - deformedChinV;
      if (hasHeadPose && submentalDist >= headSpan) continue;

      let chinProt01 = 0;
      if (hasChinProt && gxRaw >= 0 && gxRaw < width && gy >= 0 && gy < height) {
        chinProt01 = sampleChinProtectMask01(chinProtAlpha!, p.chinProtW, p.chinProtH, gxRaw, gy, p.chinProtScaleX, p.chinProtScaleY);
        if (chinProt01 >= 0.996) continue;
      }

      const u = colU[c];
      const hx = colHx[c];
      let srcU = u;
      let uChanged = false;
      if (rowCanShiftU) {
        const side = colRestMidSide[c];
        let absV = 0;
        if (side === 0) {
          const d = v - colRestMidOut[c];
          absV = d < 0 ? -d : d;
        }
        const wmDeltaFree = colWmDeltaFree[c];
        if (wmDeltaFree !== 0) {
          const wCos = side === 1 ? _rowCosL : side === 2 ? _rowCosR
            : absV < cornerReachV ? bell(LUT_COS_BELL, absV * invCornerReachV) : 0;
          if (wCos !== 0) {
            const localWidthScale = 1 + wmDeltaFree * wCos;
            srcU = perspPivotU + colUFromPiv[c] / (localWidthScale > 0.22 ? localWidthScale : 0.22);
            uChanged = true;
          }
        }
        const frontAirClamp = colFrontAirClamp[c];
        if (rowHasPout && frontAirClamp > 0.001) {
          const poutW = side === 1 ? _rowPoutCosL : side === 2 ? _rowPoutCosR
            : absV < puckerPuffBand145 ? bell(LUT_COS_BELL, absV * invPuckerPuffBand145) : 0;
          if (poutW !== 0) {
            const isRightSide = colIsRight[c] !== 0;
            const bias = farSideSign > 0
              ? (isRightSide ? 1 : (1 - hx * 0.9 > 0 ? 1 - hx * 0.9 : 0))
              : (!isRightSide ? 1 : (1 - hx * 0.9 > 0 ? 1 - hx * 0.9 : 0));
            srcU -= farSideSign * sideOPoutPx * poutW * bias * frontAirClamp;
            uChanged = true;
          }
        }
        if (rowHasSpread && frontAirClamp > 0.001) {
          const spW = side === 1 ? _rowCosL : side === 2 ? _rowCosR
            : absV < cornerReachV ? bell(LUT_COS_BELL, absV * invCornerReachV) : 0;
          if (spW !== 0) {
            srcU += farSideSign * sideISpreadRetractPx * spW * frontAirClamp;
            uChanged = true;
          }
        }
      }

      let subGuard = submentalDist >= submentalTaperSpan ? 0 : -1;
      const submentalAlphaScale = hasHeadPose && submentalDist > 0 ? 1 - sstep(0, headSpan, submentalDist) : 1;
      let srcV = v;
      let shade = 1;

      if (submentalDist < submentalTaperSpan) {
        const outerBotEdge = colOuterBotEdge[c];
        const vDist = v - outerBotEdge;
        let tOutBot: number, effRestChinV: number;
        if (!uChanged && canSkipUnchangedU) {
          tOutBot = colTargetSrcOuterBot[c];
          effRestChinV = colEffRestChinV[c];
        } else {
          if (srcU <= uLeft) {
            tOutBot = _edgeInBotL;
          } else if (srcU >= uRight) {
            tOutBot = _edgeInBotR;
          } else {
            const f = (srcU - uLeft) * lipLutScale;
            if (f >= LIP_LUT_N) {
              tOutBot = lutFrameOutBot[LIP_LUT_N];
            } else {
              const i0 = f | 0;
              tOutBot = lutFrameOutBot[i0] + (lutFrameOutBot[i0 + 1] - lutFrameOutBot[i0]) * (f - i0);
            }
          }
          const rChin = colRestChinV[c];
          effRestChinV = rChin > tOutBot + 4 ? rChin : tOutBot + 4;
        }

        const effMandibleW = colEffMandibleW[c];
        if (v <= deformedChinV) {
          if (hasZBulge && hx < 1.05 && vDist < puckerBotBand) {
            srcU += colUFromPiv[c] * zBulgePinch * 1.08 * (hx * 1.35 - 0.42) * bell(LUT_SIN_BELL, vDist * invPuckerBotBand) * (1 - hx * 0.25);
          }
          const invSpan = colInvBodySpan[c];
          const tBody = invSpan > 0 ? vDist * invSpan : 1;
          if (hasTmjRecess && effMandibleW > 0.05) {
            srcU += colUFromPiv[c] * jawTmjRecess * effMandibleW * 0.34 * bell(LUT_SIN_BELL, tBody);
          }
          srcV = tOutBot + (effRestChinV - tOutBot) * tBody;
          if (hasJawShear) srcU -= jawShearSlope * (v - srcV);
          if (hasVol) {
            if (lipMentoShadowGain > 0.008 && hx < 0.82 && vDist < puckerBotBand125) {
              shade -= lipMentoShadowGain * bell(LUT_SIN_BELL, vDist * invPuckerBotBand125) * (1 - hx * 0.65);
            }
            if (hasLipWrap && colCornerZActive[c] !== 0 && vDist < puckerBotBand) {
              shade -= lipWrapFalloffGain * colCornerZ2[c] * (1 - vDist * invPuckerBotBand);
            }
          }
          if (hasMentPad && hx < 0.72 && tBody > 0.22 && tBody < 0.88) {
            shade += (0.028 * mentPadDrive - (openMentDrive > 0.02 && tBody > 0.56 ? 0.014 * openMentDrive : 0)) * bell(LUT_SIN_BELL, (tBody - 0.22) * (1 / 0.66)) * (1 - hx * 0.75);
          }
          if (effectiveOpenness > 0.18 && tBody > 0.72 && effMandibleW > 0.15) {
            shade -= 0.042 * openClamped * ((tBody - 0.72) * (1 / 0.28)) * effMandibleW;
          }
        } else {
          const chinDisp = deformedChinV - effRestChinV;
          if (chinDisp !== 0 || (effectiveOpenness > 0.18 && effMandibleW > 0.15)) {
            subGuard = submentalDist > 2
              ? computeSubmentalGuard(sourcePixels, width, height, gxRaw, gy, submentalDist, chinSkinRef0, chinSkinRef1, chinSkinRef2)
              : 1;
            if (subGuard > 0.001) {
              srcV = v - chinDisp * bell(LUT_COS_BELL, submentalDist * invSubmentalTaperSpan) * subGuard;
              if (hasJawShear) srcU -= jawShearSlope * (v - srcV);
              if (effectiveOpenness > 0.18 && effMandibleW > 0.15) {
                shade -= 0.055 * openClamped * (1 - sstep(0, submentalShadeSpan, submentalDist)) * effMandibleW * subGuard * submentalAlphaScale;
              }
            }
          }
        }
      }

      let cheekDispU = 0;
      let cheekDispV = 0;
      let cheekShade = 0;
      let cheekColorGuard = 1;
      if (cellAct !== 0 && subGuard !== 0 && (cduStep !== 0 || cdvStep !== 0 || cdsStep !== 0)) {
        if (submentalDist > 0) {
          if (subGuard < 0) {
            subGuard = submentalDist > 2
              ? computeSubmentalGuard(sourcePixels, width, height, gxRaw, gy, submentalDist, chinSkinRef0, chinSkinRef1, chinSkinRef2)
              : 1;
          }
          cheekColorGuard = subGuard * submentalAlphaScale;
        }
        if (cheekColorGuard > 0.001 && colCheekLatGuardActive[c]) {
          const gx = gxRaw < 0 ? 0 : gxRaw >= width ? width - 1 : gxRaw;
          const oIdx = (gyOff + gx) * 4;
          const isL = u < 0;
          const d0 = sourcePixels[oIdx] - (isL ? p.cheekRefL0 : p.cheekRefR0);
          const d1 = sourcePixels[oIdx + 1] - (isL ? p.cheekRefL1 : p.cheekRefR1);
          const d2 = sourcePixels[oIdx + 2] - (isL ? p.cheekRefL2 : p.cheekRefR2);
          const colDiff = (d0 < 0 ? -d0 : d0) + (d1 < 0 ? -d1 : d1) + (d2 < 0 ? -d2 : d2);
          if (colDiff > 135) cheekColorGuard *= 1 - colCheekOuterRimT[c] * sstep(135, 275, colDiff);
        }
        cheekDispU = cduStep;
        cheekDispV = cdvStep;
        cheekShade = cdsStep;
      } else if (subGuard === 0) {
        cheekColorGuard = 0;
      }

      let finalSrcU = srcU - cheekDispU * cheekColorGuard;
      let finalSrcV = srcV - cheekDispV * cheekColorGuard;
      shade += cheekShade * cheekColorGuard;

      if (rowHasCreases && cheekColorGuard > 0.001) {
        const au = colAbsU[c] * invMouthWidth;
        if ((p.nasoPathL || p.nasoPathR) ? au <= 1.15 : au >= 0.28 && au <= 0.9) {
          const isL = u < 0;
          shade += samplePerioralCreaseShade(
            au,
            vNorm,
            p.creaseNasoDrive + (isL ? p.microNasoDriveL : p.microNasoDriveR) * 2.2,
            p.creaseCornerDrive + (isL ? p.microDimpleL : p.microDimpleR) * 0.8,
            p.creaseMalarDrive + (isL ? p.microCheekL : p.microCheekR) * 0.5,
            cheekColorGuard,
            isL ? p.nasoPathL : p.nasoPathR,
            p.nasoWidthMul ?? 1
          );
        }
      }

      if (chinProt01 > 0.002) {
        const keepW = 1 - chinProt01;
        finalSrcU = u + (finalSrcU - u) * keepW;
        finalSrcV = v + (finalSrcV - v) * keepW;
        shade = 1 + (shade - 1) * keepW;
      }

      const dU = finalSrcU - u;
      const dV = finalSrcV - v;
      if (dU > _activeNegSkipDiffPx && dU < _activeSkipDiffPx && dV > _activeNegSkipDiffPx && dV < _activeSkipDiffPx && shade > 0.997 && shade < 1.003) continue;

      const sxRaw = mouthCenterX + finalSrcU;
      const syRaw = baseSrcY + dV;
      const sx = sxRaw < 0 ? 0 : sxRaw > srcClampMaxX ? srcClampMaxX : sxRaw;
      const sy = syRaw < 0 ? 0 : syRaw > srcClampMaxY ? srcClampMaxY : syRaw;
      const bx0 = sx | 0;
      const by0 = sy | 0;
      const bfx = sx - bx0;
      const bfy = sy - by0;
      const pxFlat = basePx + c;

      if (srcU32 !== null && submentalAlphaScale === 1) {
        const p00 = by0 * width + bx0;
        const p01 = p00 + width;
        const c00 = srcU32[p00];
        const c10 = srcU32[p00 + 1];
        const c01 = srcU32[p01];
        const c11 = srcU32[p01 + 1];
        if (((c00 & c10 & c01 & c11) >>> 24) === 255) {
          const r0 = (c00 & 255) + (((c10 & 255) - (c00 & 255)) * bfx);
          const r1 = (c01 & 255) + (((c11 & 255) - (c01 & 255)) * bfx);
          const g0 = ((c00 >>> 8) & 255) + ((((c10 >>> 8) & 255) - ((c00 >>> 8) & 255)) * bfx);
          const g1 = ((c01 >>> 8) & 255) + ((((c11 >>> 8) & 255) - ((c01 >>> 8) & 255)) * bfx);
          const b0 = ((c00 >>> 16) & 255) + ((((c10 >>> 16) & 255) - ((c00 >>> 16) & 255)) * bfx);
          const b1 = ((c01 >>> 16) & 255) + ((((c11 >>> 16) & 255) - ((c01 >>> 16) & 255)) * bfx);
          let r: number, g: number, b: number;
          if (shade === 1) {
            r = (r0 + (r1 - r0) * bfy + 0.5) | 0;
            g = (g0 + (g1 - g0) * bfy + 0.5) | 0;
            b = (b0 + (b1 - b0) * bfy + 0.5) | 0;
          } else {
            r = ((r0 + (r1 - r0) * bfy) * shade + 0.5) | 0;
            g = ((g0 + (g1 - g0) * bfy) * shade + 0.5) | 0;
            b = ((b0 + (b1 - b0) * bfy) * shade + 0.5) | 0;
            if (shade < 0 || shade > 1) {
              if (r > 255) r = 255; else if (r < 0) r = 0;
              if (g > 255) g = 255; else if (g < 0) g = 0;
              if (b > 255) b = 255; else if (b < 0) b = 0;
            }
          }
          outImageU32[pxFlat] = 0xff000000 | (b << 16) | (g << 8) | r;
          continue;
        }
      }
      writeBilinearFallback(sourcePixels, out, outImageU32, width, srcStride, pxFlat, by0, bx0, bfx, bfy, shade, submentalAlphaScale);
    }
  }
}

function warpBandFlankSpan(
  p: MouthWarpParams,
  srcU32: Uint32Array | null,
  v: number,
  loopStartC: number,
  loopEndC: number
): void {
  const rowCanShiftU = _rowCanShiftU;
  const rowHasPout = _rowHasPout;
  const rowHasSpread = _rowHasSpread;
  const canSkipStopFree = !rowHasPout && !rowHasSpread;
  if (!rowCanShiftU) {
    while (loopStartC <= loopEndC && v >= colChinStopV[loopStartC]) loopStartC++;
    while (loopEndC >= loopStartC && v >= colChinStopV[loopEndC]) loopEndC--;
  } else if (canSkipStopFree) {
    while (loopStartC <= loopEndC && v >= colChinStopV[loopStartC] && colWmDeltaFree[loopStartC] === 0) loopStartC++;
    while (loopEndC >= loopStartC && v >= colChinStopV[loopEndC] && colWmDeltaFree[loopEndC] === 0) loopEndC--;
  }
  if (loopStartC > loopEndC) return;

  const sourcePixels = p.sourcePixels;
  const width = p.width;
  const height = p.height;
  const srcStride = p.srcStride;
  const srcClampMaxX = p.srcClampMaxX;
  const srcClampMaxY = p.srcClampMaxY;
  const out = p.out;
  const outImageU32 = p.outImageU32;
  const roiX = p.roiX;
  const gLut = p.gLut;
  const gMinX = p.gMinX;
  const gMaxX = p.gMaxX;
  const rowGlassesOff = _rowGlassesOff;
  const hasGlasses = rowGlassesOff >= 0;
  const chinProtAlpha = p.chinProtAlpha;
  const hasChinProt = chinProtAlpha !== null;
  const hasCheek = p.hasCheekActive && _rowCheekActive;
  const hasHeadPose = p.hasHeadPose;
  const hasJawShear = p.jawShearSlope !== 0;
  const jawTmjRecess = p.jawTmjRecess ?? 0;
  const hasTmjRecess = jawTmjRecess > 0.0005;
  const openClamped = p.effectiveOpenness < 1 ? p.effectiveOpenness : 1;
  const gy = _rowGy;
  const gyOff = _rowGyOff;
  const basePx = _rowBasePx;
  const pxBase = _rowPxBase;
  const canSkipUnchangedU = _rowCanSkipU;
  const mouthCenterX = p.mouthCenterX;
  const srcYBase = p.mouthCenterY + v;

  const upperReach = p.upperReach;
  const invUpperReach = p.invUpperReach;
  const noseProtHalfW = p.noseProtHalfW;
  const invNoseProtHalfW = p.invNoseProtHalfW;
  const noseSmooth0 = upperReach * 0.36;
  const noseSmooth1 = upperReach * 0.88;
  const headSpan = p.headMeshSubmentalFadeSpan;
  const submentalTaperSpan = p.submentalTaperSpan;
  const invSubmentalTaperSpan = p.invSubmentalTaperSpan;
  const submentalShadeSpan = submentalTaperSpan * 0.85;
  const perspPivotU = p.perspPivotU;
  const farSideSign = p.farSideSign;
  const sideOPoutPx = p.sideOPoutPx;
  const sideISpreadRetractPx = p.sideISpreadRetractPx;
  const uLeft = p.uLeft;
  const uRight = p.uRight;
  const lipLutScale = p.invLocalSpan * LIP_LUT_N;
  const jawShearSlope = p.jawShearSlope;
  const effectiveOpenness = p.effectiveOpenness;
  const chinSkinRef0 = p.chinSkinRef0;
  const chinSkinRef1 = p.chinSkinRef1;
  const chinSkinRef2 = p.chinSkinRef2;
  const invMouthWidth = 1 / Math.max(1, p.mouthWidth);
  const invCheekSpanU = p.invCheekSpanU;
  const vNorm = v * invMouthWidth;
  const rowHasCreases = p.hasSpeechCreases && ((p.nasoPathL || p.nasoPathR) ? vNorm >= -0.95 && vNorm <= 0.45 : vNorm >= -0.66 && vNorm <= 0.24);

  let c = loopStartC;
  while (c <= loopEndC) {
    let spanEnd = loopEndC;
    let cellAct = 0;
    let cduStep = 0, cdvStep = 0, cdsStep = 0, dux = 0, dvx = 0, dsx = 0;
    if (hasCheek) {
      const gx0 = colCheekCell[c];
      const ce = cellColEnd[gx0];
      spanEnd = ce < loopEndC ? ce : loopEndC;
      if (rowCheekCellAct[gx0]) {
        cellAct = 1;
        const du = rowCheekDU[gx0], dv = rowCheekDV[gx0], ds = rowCheekDS[gx0];
        const tx0 = colCheekTx[c];
        cduStep = rowCheekU0[gx0] + du * tx0;
        cdvStep = rowCheekV0[gx0] + dv * tx0;
        cdsStep = rowCheekS0[gx0] + ds * tx0;
        dux = du * invCheekSpanU;
        dvx = dv * invCheekSpanU;
        dsx = ds * invCheekSpanU;
      }
    }

    for (; c <= spanEnd; c++, cduStep += dux, cdvStep += dvx, cdsStep += dsx) {
      if (canSkipStopFree && v >= colChinStopV[c] && (!rowCanShiftU || colWmDeltaFree[c] === 0)) continue;

      const px = pxBase + c;
      const gxRaw = roiX + px;
      if (hasGlasses && gxRaw >= gMinX && gxRaw <= gMaxX && gLut![rowGlassesOff + gxRaw] !== 0) continue;

      const deformedChinV = colDeformedChinV[c];
      const submentalDist = v - deformedChinV;
      if (hasHeadPose && submentalDist >= headSpan) continue;

      let chinProt01 = 0;
      if (hasChinProt && gxRaw >= 0 && gxRaw < width && gy >= 0 && gy < height) {
        chinProt01 = sampleChinProtectMask01(chinProtAlpha!, p.chinProtW, p.chinProtH, gxRaw, gy, p.chinProtScaleX, p.chinProtScaleY);
        if (chinProt01 >= 0.996) continue;
      }

      const u = colU[c];
      let srcU = u;
      let uChanged = false;
      if (rowCanShiftU) {
        const isSideL = colRestMidSide[c] === 1;
        const wmDeltaFree = colWmDeltaFree[c];
        if (wmDeltaFree !== 0) {
          const wCos = isSideL ? _rowCosL : _rowCosR;
          if (wCos !== 0) {
            const localWidthScale = 1 + wmDeltaFree * wCos;
            srcU = perspPivotU + colUFromPiv[c] / (localWidthScale > 0.22 ? localWidthScale : 0.22);
            uChanged = true;
          }
        }
        const frontAirClamp = colFrontAirClamp[c];
        if (rowHasPout && frontAirClamp > 0.001) {
          const poutW = isSideL ? _rowPoutCosL : _rowPoutCosR;
          if (poutW !== 0) {
            const isRightSide = colIsRight[c] !== 0;
            const bias = farSideSign > 0 ? (isRightSide ? 1 : 0) : (!isRightSide ? 1 : 0);
            if (bias !== 0) {
              srcU -= farSideSign * sideOPoutPx * poutW * frontAirClamp;
              uChanged = true;
            }
          }
        }
        if (rowHasSpread && frontAirClamp > 0.001) {
          const spW = isSideL ? _rowCosL : _rowCosR;
          if (spW !== 0) {
            srcU += farSideSign * sideISpreadRetractPx * spW * frontAirClamp;
            uChanged = true;
          }
        }
      }

      const topEdge = colTopEdge[c];
      const botEdge = colBotEdge[c];
      const outerTopEdge = colOuterTopEdge[c];
      const outerBotEdge = colOuterBotEdge[c];
      const useCachedU = !uChanged && canSkipUnchangedU;
      let subGuard = submentalDist >= submentalTaperSpan ? 0 : -1;
      const submentalAlphaScale = hasHeadPose && submentalDist > 0 ? 1 - sstep(0, headSpan, submentalDist) : 1;

      let srcV = v;
      let shade = 1;

      if (v < outerTopEdge) {
        const vDist = outerTopEdge - v;
        if (vDist < upperReach) {
          let tOutTop: number;
          if (useCachedU) {
            tOutTop = colTargetSrcOuterTop[c];
          } else if (srcU <= uLeft) {
            tOutTop = _edgeInTopL;
          } else if (srcU >= uRight) {
            tOutTop = _edgeInTopR;
          } else {
            const f = (srcU - uLeft) * lipLutScale;
            if (f >= LIP_LUT_N) {
              tOutTop = lutFrameOutTop[LIP_LUT_N];
            } else {
              const i0 = f | 0;
              tOutTop = lutFrameOutTop[i0] + (lutFrameOutTop[i0 + 1] - lutFrameOutTop[i0]) * (f - i0);
            }
          }
          const absU = colAbsU[c];
          const nosePin = absU < noseProtHalfW && vDist > noseSmooth0
            ? 1 - 0.42 * (1 - absU * invNoseProtHalfW) * sstep(noseSmooth0, noseSmooth1, vDist)
            : 1;
          srcV = v - (outerTopEdge - tOutTop) * bell(LUT_COS_BELL, vDist * invUpperReach) * nosePin;
        }
      } else if (v < botEdge) {
        let tRimTop: number, tRimBot: number;
        if (useCachedU) {
          tRimTop = colTargetSrcInnerTop[c];
          tRimBot = colTargetSrcInnerBot[c];
        } else if (srcU <= uLeft) {
          tRimTop = _edgeInTopL; tRimBot = _edgeInBotL;
        } else if (srcU >= uRight) {
          tRimTop = _edgeInTopR; tRimBot = _edgeInBotR;
        } else {
          const f = (srcU - uLeft) * lipLutScale;
          if (f >= LIP_LUT_N) {
            tRimTop = lutFrameInTop[LIP_LUT_N];
            tRimBot = lutFrameInBot[LIP_LUT_N];
          } else {
            const i0 = f | 0;
            const fr = f - i0;
            tRimTop = lutFrameInTop[i0] + (lutFrameInTop[i0 + 1] - lutFrameInTop[i0]) * fr;
            tRimBot = lutFrameInBot[i0] + (lutFrameInBot[i0 + 1] - lutFrameInBot[i0]) * fr;
          }
        }
        const invSlit = colInvSlitSpan[c];
        const slitT = invSlit > 0 ? (v - topEdge) * invSlit : 0.5;
        srcV = (v - (topEdge - tRimTop)) + ((topEdge - tRimTop) - (botEdge - tRimBot)) * slitT;
        if (hasJawShear) srcU -= jawShearSlope * (v - srcV);
      } else if (submentalDist < submentalTaperSpan) {
        const vDist = v > outerBotEdge ? v - outerBotEdge : 0;
        let tOutBot: number, effRestChinV: number;
        if (useCachedU) {
          tOutBot = colTargetSrcOuterBot[c];
          effRestChinV = colEffRestChinV[c];
        } else {
          if (srcU <= uLeft) {
            tOutBot = _edgeInBotL;
          } else if (srcU >= uRight) {
            tOutBot = _edgeInBotR;
          } else {
            const f = (srcU - uLeft) * lipLutScale;
            if (f >= LIP_LUT_N) {
              tOutBot = lutFrameOutBot[LIP_LUT_N];
            } else {
              const i0 = f | 0;
              tOutBot = lutFrameOutBot[i0] + (lutFrameOutBot[i0 + 1] - lutFrameOutBot[i0]) * (f - i0);
            }
          }
          const rChin = colRestChinV[c];
          effRestChinV = rChin > tOutBot + 4 ? rChin : tOutBot + 4;
        }
        const effMandibleW = colEffMandibleW[c];
        if (v <= deformedChinV) {
          const invBody = colInvBodySpan[c];
          const tBody = invBody > 0 ? vDist * invBody : 1;
          if (hasTmjRecess && effMandibleW > 0.05) {
            srcU += colUFromPiv[c] * jawTmjRecess * effMandibleW * 0.34 * bell(LUT_SIN_BELL, tBody);
          }
          srcV = tOutBot + (effRestChinV - tOutBot) * tBody;
          if (hasJawShear) srcU -= jawShearSlope * (v - srcV);
          if (effectiveOpenness > 0.18 && tBody > 0.72 && effMandibleW > 0.15) {
            shade -= 0.042 * openClamped * ((tBody - 0.72) * (1 / 0.28)) * effMandibleW;
          }
        } else {
          const chinDisp = deformedChinV - effRestChinV;
          if (chinDisp !== 0 || (effectiveOpenness > 0.18 && effMandibleW > 0.15)) {
            subGuard = submentalDist > 2
              ? computeSubmentalGuard(sourcePixels, width, height, gxRaw, gy, submentalDist, chinSkinRef0, chinSkinRef1, chinSkinRef2)
              : 1;
            if (subGuard > 0.001) {
              srcV = v - chinDisp * bell(LUT_COS_BELL, submentalDist * invSubmentalTaperSpan) * subGuard;
              if (hasJawShear) srcU -= jawShearSlope * (v - srcV);
              if (effectiveOpenness > 0.18 && effMandibleW > 0.15) {
                shade -= 0.055 * openClamped * (1 - sstep(0, submentalShadeSpan, submentalDist)) * effMandibleW * subGuard * submentalAlphaScale;
              }
            }
          }
        }
      }

      let cheekDispU = 0;
      let cheekDispV = 0;
      let cheekShade = 0;
      let cheekColorGuard = 1;
      if (cellAct !== 0 && subGuard !== 0 && (cduStep !== 0 || cdvStep !== 0 || cdsStep !== 0)) {
        if (submentalDist > 0) {
          if (subGuard < 0) {
            subGuard = submentalDist > 2
              ? computeSubmentalGuard(sourcePixels, width, height, gxRaw, gy, submentalDist, chinSkinRef0, chinSkinRef1, chinSkinRef2)
              : 1;
          }
          cheekColorGuard = subGuard * submentalAlphaScale;
        }
        if (cheekColorGuard > 0.001 && colCheekLatGuardActive[c]) {
          const gx = gxRaw < 0 ? 0 : gxRaw >= width ? width - 1 : gxRaw;
          const oIdx = (gyOff + gx) * 4;
          const isL = u < 0;
          const d0 = sourcePixels[oIdx] - (isL ? p.cheekRefL0 : p.cheekRefR0);
          const d1 = sourcePixels[oIdx + 1] - (isL ? p.cheekRefL1 : p.cheekRefR1);
          const d2 = sourcePixels[oIdx + 2] - (isL ? p.cheekRefL2 : p.cheekRefR2);
          const colDiff = (d0 < 0 ? -d0 : d0) + (d1 < 0 ? -d1 : d1) + (d2 < 0 ? -d2 : d2);
          if (colDiff > 135) cheekColorGuard *= 1 - colCheekOuterRimT[c] * sstep(135, 275, colDiff);
        }
        cheekDispU = cduStep;
        cheekDispV = cdvStep;
        cheekShade = cdsStep;
      } else if (subGuard === 0) {
        cheekColorGuard = 0;
      }

      let finalSrcU = srcU - cheekDispU * cheekColorGuard;
      let finalSrcV = srcV - cheekDispV * cheekColorGuard;
      shade += cheekShade * cheekColorGuard;

      if (rowHasCreases && cheekColorGuard > 0.001) {
        const au = colAbsU[c] * invMouthWidth;
        if ((p.nasoPathL || p.nasoPathR) ? au <= 1.15 : au >= 0.28 && au <= 0.9) {
          const isL = u < 0;
          shade += samplePerioralCreaseShade(
            au,
            vNorm,
            p.creaseNasoDrive + (isL ? p.microNasoDriveL : p.microNasoDriveR) * 2.2,
            p.creaseCornerDrive + (isL ? p.microDimpleL : p.microDimpleR) * 0.8,
            p.creaseMalarDrive + (isL ? p.microCheekL : p.microCheekR) * 0.5,
            cheekColorGuard,
            isL ? p.nasoPathL : p.nasoPathR,
            p.nasoWidthMul ?? 1
          );
        }
      }

      if (chinProt01 > 0.002) {
        const keepW = 1 - chinProt01;
        finalSrcU = u + (finalSrcU - u) * keepW;
        finalSrcV = v + (finalSrcV - v) * keepW;
        shade = 1 + (shade - 1) * keepW;
      }

      const dU = finalSrcU - u;
      const dV = finalSrcV - v;
      if (dU > _activeNegSkipDiffPx && dU < _activeSkipDiffPx && dV > _activeNegSkipDiffPx && dV < _activeSkipDiffPx && shade > 0.997 && shade < 1.003) continue;

      const sxRaw = mouthCenterX + finalSrcU;
      const syRaw = srcYBase + dV;
      const sx = sxRaw < 0 ? 0 : sxRaw > srcClampMaxX ? srcClampMaxX : sxRaw;
      const sy = syRaw < 0 ? 0 : syRaw > srcClampMaxY ? srcClampMaxY : syRaw;
      const bx0 = sx | 0;
      const by0 = sy | 0;
      const bfx = sx - bx0;
      const bfy = sy - by0;
      const pxFlat = basePx + c;

      if (srcU32 !== null && submentalAlphaScale === 1) {
        const p00 = by0 * width + bx0;
        const p01 = p00 + width;
        const c00 = srcU32[p00];
        const c10 = srcU32[p00 + 1];
        const c01 = srcU32[p01];
        const c11 = srcU32[p01 + 1];
        if (((c00 & c10 & c01 & c11) >>> 24) === 255) {
          const r0 = (c00 & 255) + (((c10 & 255) - (c00 & 255)) * bfx);
          const r1 = (c01 & 255) + (((c11 & 255) - (c01 & 255)) * bfx);
          const g0 = ((c00 >>> 8) & 255) + ((((c10 >>> 8) & 255) - ((c00 >>> 8) & 255)) * bfx);
          const g1 = ((c01 >>> 8) & 255) + ((((c11 >>> 8) & 255) - ((c01 >>> 8) & 255)) * bfx);
          const b0 = ((c00 >>> 16) & 255) + ((((c10 >>> 16) & 255) - ((c00 >>> 16) & 255)) * bfx);
          const b1 = ((c01 >>> 16) & 255) + ((((c11 >>> 16) & 255) - ((c01 >>> 16) & 255)) * bfx);
          let r: number, g: number, b: number;
          if (shade === 1) {
            r = (r0 + (r1 - r0) * bfy + 0.5) | 0;
            g = (g0 + (g1 - g0) * bfy + 0.5) | 0;
            b = (b0 + (b1 - b0) * bfy + 0.5) | 0;
          } else {
            r = ((r0 + (r1 - r0) * bfy) * shade + 0.5) | 0;
            g = ((g0 + (g1 - g0) * bfy) * shade + 0.5) | 0;
            b = ((b0 + (b1 - b0) * bfy) * shade + 0.5) | 0;
            if (shade < 0 || shade > 1) {
              if (r > 255) r = 255; else if (r < 0) r = 0;
              if (g > 255) g = 255; else if (g < 0) g = 0;
              if (b > 255) b = 255; else if (b < 0) b = 0;
            }
          }
          outImageU32[pxFlat] = 0xff000000 | (b << 16) | (g << 8) | r;
          continue;
        }
      }
      writeBilinearFallback(sourcePixels, out, outImageU32, width, srcStride, pxFlat, by0, bx0, bfx, bfy, shade, submentalAlphaScale);
    }
  }
}

function warpBandCenterRow(
  p: MouthWarpParams,
  srcU32: Uint32Array | null,
  v: number,
  loopStartC: number,
  loopEndC: number
): void {
  const sourcePixels = p.sourcePixels;
  const width = p.width;
  const height = p.height;
  const srcStride = p.srcStride;
  const srcClampMaxX = p.srcClampMaxX;
  const srcClampMaxY = p.srcClampMaxY;
  const out = p.out;
  const outImageU32 = p.outImageU32;
  const roiX = p.roiX;
  const mouthCenterX = p.mouthCenterX;
  const srcYBase = p.mouthCenterY + v;

  const py = _rowPy;
  const gy = _rowGy;
  const gyOff = _rowGyOff;
  const basePx = _rowBasePx;
  const pxBase = _rowPxBase;
  const rowGlassesOff = _rowGlassesOff;
  const rowCheekActive = _rowCheekActive;
  const rowCanShiftU = _rowCanShiftU;
  const rowHasPout = _rowHasPout;
  const rowHasSpread = _rowHasSpread;
  const canSkipUnchangedU = _rowCanSkipU;

  const gLut = p.gLut;
  const gMinX = p.gMinX;
  const gMaxX = p.gMaxX;
  const hasGlasses = rowGlassesOff >= 0;
  const chinProtAlpha = p.chinProtAlpha;
  const hasChinProt = chinProtAlpha !== null;
  const hasCheek = p.hasCheekActive && rowCheekActive;
  const hasCav = p.cavData !== null;
  const hasHeadPose = p.hasHeadPose;
  const hasVol = p.hasMouthVolShading;
  const hasZBulge = p.zBulgePinch > 0.008;
  const hasJawShear = p.jawShearSlope !== 0;
  const hasLipWrap = hasVol && p.lipWrapFalloffGain > 0.005;
  const lip3dActive = p.lip3dVal > 0
    ? (p.effectiveOpenness * 3 > p.roundness * 1.8 ? (p.effectiveOpenness * 3 < 1 ? p.effectiveOpenness * 3 : 1) : (p.roundness * 1.8 < 1 ? p.roundness * 1.8 : 1))
    : 0;
  const lip3dBaseK = p.lip3dVal * lip3dActive;
  const hasLip3dEff = lip3dBaseK > 0.002;
  const jawTmjRecess = p.jawTmjRecess ?? 0;
  const hasTmjRecess = jawTmjRecess > 0.0005;
  const openMentDrive = p.effectiveOpenness > 0.42 ? (p.effectiveOpenness - 0.42) * 0.55 : 0;
  const roundMentDrive = p.roundness > 0.35 ? (p.roundness - 0.35) * 0.65 : 0;
  const pressOrLabioMax = p.pressFactor > p.labioTuck ? p.pressFactor : p.labioTuck;
  const rawMent = pressOrLabioMax > openMentDrive ? pressOrLabioMax : openMentDrive;
  const mentPadDrive = rawMent > roundMentDrive ? rawMent : roundMentDrive;
  const hasMentPad = mentPadDrive > 0.12;
  const cornerDimAmt = p.effectiveOpenness * 1.12 < 1
    ? (p.effectiveOpenness * 1.12 > p.laughStrength * 0.72 ? p.effectiveOpenness * 1.12 : p.laughStrength * 0.72)
    : 1;
  const openClamped = p.effectiveOpenness < 1 ? p.effectiveOpenness : 1;
  const openBoost125 = p.effectiveOpenness * 1.25 < 1 ? p.effectiveOpenness * 1.25 : 1;
  const openTubercle = p.effectiveOpenness * 1.4 + p.puckerRollGain * 0.6 < 1 ? p.effectiveOpenness * 1.4 + p.puckerRollGain * 0.6 : 1;
  const lipRollUpperGain = p.lipRollUpperGain;
  const lipRollLowerGain = p.lipRollLowerGain;
  const lipRimBevelGain = p.lipRimBevelGain;
  const lipMentoShadowGain = p.lipMentoShadowGain;
  const lipWrapFalloffGain = p.lipWrapFalloffGain;
  const poutThickGain = p.poutThickGain;
  const vol3DGain = p.vol3DGain;
  const zBulgePinch = p.zBulgePinch;
  const puckerRollGain = p.puckerRollGain;
  const puckerPuffBand = p.puckerPuffBand;
  const invPuckerPuffBand = p.invPuckerPuffBand;
  const puckerPuffBand145 = puckerPuffBand * 1.45;
  const invPuckerPuffBand145 = 1 / puckerPuffBand145;
  const puckerBotBand = p.puckerBotBand;
  const invPuckerBotBand = p.invPuckerBotBand;
  const puckerBotBand125 = puckerBotBand * 1.25;
  const invPuckerBotBand125 = 1 / puckerBotBand125;
  const isLipsStyle = p.isLipsStyle;
  const jawDropCenter = p.jawDropCenter;
  const jawDropShade0 = (0.14 + 0.06 * (jawDropCenter * 0.1 < 1 ? jawDropCenter * 0.1 : 1)) * vol3DGain;
  const hasJawOrPuckerLipShade = jawDropCenter > 2.0 || puckerRollGain > 0.20;
  const jawShearSlope = p.jawShearSlope;
  const upperReach = p.upperReach;
  const invUpperReach = p.invUpperReach;
  const noseProtHalfW = p.noseProtHalfW;
  const invNoseProtHalfW = p.invNoseProtHalfW;
  const noseSmooth0 = upperReach * 0.36;
  const noseSmooth1 = upperReach * 0.88;
  const cornerReachV = p.cornerReachV;
  const invCornerReachV = p.invCornerReachV;
  const mouthW20 = p.mouthWidth * 0.20;
  const invMouthW20 = 1 / mouthW20;
  const invMouthWidth = 1 / Math.max(1, p.mouthWidth);
  const submentalTaperSpan = p.submentalTaperSpan;
  const invSubmentalTaperSpan = p.invSubmentalTaperSpan;
  const submentalShadeSpan = submentalTaperSpan * 0.85;
  const headSpan = p.headMeshSubmentalFadeSpan;
  const lipCheekMarginTop = p.lipCheekMarginTop;
  const lipCheekMarginBot = p.lipCheekMarginBot;
  const lipCheekFeatherV = p.lipCheekFeatherV;
  const lipRimBandPx = p.lipRimBandPx;
  const uLeft = p.uLeft;
  const uRight = p.uRight;
  const invLocalSpan = p.invLocalSpan;
  const lipLutScale = invLocalSpan * LIP_LUT_N;
  const labioGate = p.labioGate;
  const labioTuck = p.labioTuck;
  const effectiveOpenness = p.effectiveOpenness;
  const roundness = p.roundness;
  const perspPivotU = p.perspPivotU;
  const farSideSign = p.farSideSign;
  const sideOPoutPx = p.sideOPoutPx;
  const sideISpreadRetractPx = p.sideISpreadRetractPx;
  const chinSkinRef0 = p.chinSkinRef0;
  const chinSkinRef1 = p.chinSkinRef1;
  const chinSkinRef2 = p.chinSkinRef2;
  const pressFactor = p.pressFactor;
  const invCheekSpanU = p.invCheekSpanU;
  const vNorm = v * invMouthWidth;
  const rowHasCreases = p.hasSpeechCreases && ((p.nasoPathL || p.nasoPathR) ? vNorm >= -0.95 && vNorm <= 0.45 : vNorm >= -0.66 && vNorm <= 0.24);

  const lipMinTop = _lipMinTop;
  const lipMaxBot = _lipMaxBot;
  const rowInLipBand = p.hasCheekActive && v > lipMinTop - lipCheekMarginTop && v < lipMaxBot + lipCheekMarginBot;
  const rowNearLipRim = v >= lipMinTop - lipRimBandPx && v <= lipMaxBot + lipRimBandPx;
  const rowCanHaveCornerV = v > -mouthW20 && v < mouthW20;
  const rowHasCornerDim = (effectiveOpenness > 0.12 || p.laughStrength > 0.25) && rowCanHaveCornerV;
  const rowHasPuckerGather = puckerRollGain > 0.16 && rowCanHaveCornerV;
  const rowHasPressLine = pressFactor > 0.22 && v > -2.8 && v < 2.8;
  const rowHasLip3d = hasLip3dEff && v >= lipMinTop && v <= lipMaxBot + (lipMaxBot - lipMinTop);

  let c = loopStartC;
  while (c <= loopEndC) {
    let spanEnd = loopEndC;
    let cellAct = 0;
    let cduStep = 0, cdvStep = 0, cdsStep = 0, dux = 0, dvx = 0, dsx = 0;
    if (hasCheek) {
      const gx0 = colCheekCell[c];
      const ce = cellColEnd[gx0];
      spanEnd = ce < loopEndC ? ce : loopEndC;
      if (rowCheekCellAct[gx0]) {
        cellAct = 1;
        const du = rowCheekDU[gx0], dv = rowCheekDV[gx0], ds = rowCheekDS[gx0];
        const tx0 = colCheekTx[c];
        cduStep = rowCheekU0[gx0] + du * tx0;
        cdvStep = rowCheekV0[gx0] + dv * tx0;
        cdsStep = rowCheekS0[gx0] + ds * tx0;
        dux = du * invCheekSpanU;
        dvx = dv * invCheekSpanU;
        dsx = ds * invCheekSpanU;
      }
    }

    for (; c <= spanEnd; c++, cduStep += dux, cdvStep += dvx, cdsStep += dsx) {
    const px = pxBase + c;
    const gxRaw = roiX + px;
    if (hasGlasses && gxRaw >= gMinX && gxRaw <= gMaxX && gLut![rowGlassesOff + gxRaw] !== 0) continue;

    const u = colU[c];
    const hx = colHx[c];
    const uFromPiv = colUFromPiv[c];
    const isRightSide = colIsRight[c] !== 0;
    const topEdge = colTopEdge[c];
    const botEdge = colBotEdge[c];
    const outerTopEdge = colOuterTopEdge[c];
    const deformedChinV = colDeformedChinV[c];
    const submentalDist = v - deformedChinV;
    if (hasHeadPose && submentalDist >= headSpan) continue;

    let chinProt01 = 0;
    if (hasChinProt && gxRaw >= 0 && gxRaw < width && gy >= 0 && gy < height) {
      chinProt01 = sampleChinProtectMask01(chinProtAlpha!, p.chinProtW, p.chinProtH, gxRaw, gy, p.chinProtScaleX, p.chinProtScaleY);
      if (chinProt01 >= 0.996) continue;
    }

    const vDiffMid = v - colRestMidOut[c];
    const absV = vDiffMid < 0 ? -vDiffMid : vDiffMid;
    let srcU = u;
    let uChanged = false;
    if (rowCanShiftU) {
      const side = colRestMidSide[c];
      const wmDeltaFree = colWmDeltaFree[c];
      if (wmDeltaFree !== 0) {
        const wCos = side === 1 ? _rowCosL : side === 2 ? _rowCosR
          : absV < cornerReachV ? bell(LUT_COS_BELL, absV * invCornerReachV) : 0;
        if (wCos !== 0) {
          const localWidthScale = 1 + wmDeltaFree * wCos;
          srcU = perspPivotU + uFromPiv / (localWidthScale > 0.22 ? localWidthScale : 0.22);
          uChanged = true;
        }
      }
      const frontAirClamp = colFrontAirClamp[c];
      if (rowHasPout && frontAirClamp > 0.001) {
        const poutW = side === 1 ? _rowPoutCosL : side === 2 ? _rowPoutCosR
          : absV < puckerPuffBand145 ? bell(LUT_COS_BELL, absV * invPuckerPuffBand145) : 0;
        if (poutW !== 0) {
          const bias = farSideSign > 0
            ? (isRightSide ? 1 : (1 - hx * 0.9 > 0 ? 1 - hx * 0.9 : 0))
            : (!isRightSide ? 1 : (1 - hx * 0.9 > 0 ? 1 - hx * 0.9 : 0));
          srcU -= farSideSign * sideOPoutPx * poutW * bias * frontAirClamp;
          uChanged = true;
        }
      }
      if (rowHasSpread && frontAirClamp > 0.001) {
        const spW = side === 1 ? _rowCosL : side === 2 ? _rowCosR
          : absV < cornerReachV ? bell(LUT_COS_BELL, absV * invCornerReachV) : 0;
        if (spW !== 0) {
          srcU += farSideSign * sideISpreadRetractPx * spW * frontAirClamp;
          uChanged = true;
        }
      }
    }

    const pxFlat = basePx + c;
    if (hasCav && colLipArch[c] > 0 && v > topEdge && v < botEdge) {
      writeCavityPixel(p, pxFlat * 4, px, py, v, hx, isRightSide, topEdge, botEdge, srcU, (srcU - uLeft) * invLocalSpan);
      continue;
    }

    const invDefThickTop = colInvDefThickTop[c];
    const invDefThickBot = colInvDefThickBot[c];
    const outerBotEdge = colOuterBotEdge[c];
    const useCachedU = !uChanged && canSkipUnchangedU;
    let subGuard = submentalDist >= submentalTaperSpan ? 0 : -1;
    const submentalAlphaScale = hasHeadPose && submentalDist > 0 ? 1 - sstep(0, headSpan, submentalDist) : 1;

    let srcV = v;
    let shade = 1;

    if (v >= outerTopEdge && v <= topEdge && invDefThickTop > 0) {
      const ringT = (topEdge - v) * invDefThickTop;
      let tInTop: number, rThickT: number;
      if (useCachedU) {
        tInTop = colTargetSrcInnerTop[c];
        rThickT = colRestThickTopAtU[c];
      } else {
        if (hasZBulge && hx < 1.02) srcU += uFromPiv * zBulgePinch * (hx * 1.32 - 0.38) * bell(LUT_SIN_BELL, ringT) * (1 - hx * 0.30);
        if (srcU <= uLeft) {
          tInTop = _edgeInTopL; rThickT = 0;
        } else if (srcU >= uRight) {
          tInTop = _edgeInTopR; rThickT = 0;
        } else {
          const f = (srcU - uLeft) * invLocalSpan * LIP_LUT_N;
          const i0 = f | 0; const i1 = i0 < LIP_LUT_N ? i0 + 1 : LIP_LUT_N; const fr = f - i0; const om = 1 - fr;
          tInTop = lutFrameInTop[i0] * om + lutFrameInTop[i1] * fr;
          rThickT = lutRestThickTop[i0] * om + lutRestThickTop[i1] * fr;
        }
      }
      srcV = tInTop - rThickT * ringT;
      if (hasVol) {
        if (hx < 0.94 && ringT < 0.28) shade -= lipRimBevelGain * 0.48 * (1 - ringT * (1 / 0.28)) * (1 - hx * 0.42);
        if (lipRollUpperGain > 0.008 && hx < 0.90) {
          const tub = isLipsStyle && hx < 0.34 && ringT < 0.58
            ? 0.036 * (1 - hx * (1 / 0.34)) * bell(LUT_SIN_BELL, ringT * (1 / 0.58)) * vol3DGain * openTubercle
            : 0;
          shade += (lipRollUpperGain + poutThickGain * 0.044 * vol3DGain) * bell(LUT_SIN_BELL, ringT) * (1 - hx * 0.45) + tub;
        }
        if (hasLipWrap && colCornerZActive[c] !== 0) shade -= lipWrapFalloffGain * colCornerZ2[c] * (1 - ringT * 0.45);
      }
    } else if (v < outerTopEdge) {
      const vDist = outerTopEdge - v;
      if (vDist < upperReach) {
        let tOutTop: number;
        if (useCachedU) {
          tOutTop = colTargetSrcOuterTop[c];
        } else {
          if (hasZBulge && hx < 1.02 && vDist < puckerPuffBand) {
            srcU += uFromPiv * zBulgePinch * (hx * 1.32 - 0.38) * bell(LUT_SIN_BELL, vDist * invPuckerPuffBand) * (1 - hx * 0.30);
          }
          if (srcU <= uLeft) {
            tOutTop = _edgeInTopL;
          } else if (srcU >= uRight) {
            tOutTop = _edgeInTopR;
          } else {
            const f = (srcU - uLeft) * invLocalSpan * LIP_LUT_N;
            const i0 = f | 0; const i1 = i0 < LIP_LUT_N ? i0 + 1 : LIP_LUT_N; const fr = f - i0;
            tOutTop = lutFrameOutTop[i0] * (1 - fr) + lutFrameOutTop[i1] * fr;
          }
        }
        const absU = colAbsU[c];
        const nosePin = absU < noseProtHalfW && vDist > noseSmooth0
          ? 1 - 0.42 * (1 - absU * invNoseProtHalfW) * sstep(noseSmooth0, noseSmooth1, vDist)
          : 1;
        srcV = v - (outerTopEdge - tOutTop) * bell(LUT_COS_BELL, vDist * invUpperReach) * nosePin;
        if (hasVol) {
          if (hx < 0.94 && invDefThickTop === 0 && vDist < 2.2) shade -= lipRimBevelGain * 0.48 * (1 - vDist * (1 / 2.2)) * (1 - hx * 0.42);
          if (hasLipWrap && colCornerZActive[c] !== 0) shade -= lipWrapFalloffGain * colCornerZ2[c] * (1 - vDist * invUpperReach);
        }
      }
    } else if (v < botEdge) {
      let tRimTop: number, tRimBot: number;
      if (useCachedU) {
        tRimTop = colTargetSrcInnerTop[c];
        tRimBot = colTargetSrcInnerBot[c];
      } else if (srcU <= uLeft) {
        tRimTop = _edgeInTopL; tRimBot = _edgeInBotL;
      } else if (srcU >= uRight) {
        tRimTop = _edgeInTopR; tRimBot = _edgeInBotR;
      } else {
        const f = (srcU - uLeft) * invLocalSpan * LIP_LUT_N;
        const i0 = f | 0; const i1 = i0 < LIP_LUT_N ? i0 + 1 : LIP_LUT_N; const fr = f - i0; const om = 1 - fr;
        tRimTop = lutFrameInTop[i0] * om + lutFrameInTop[i1] * fr;
        tRimBot = lutFrameInBot[i0] * om + lutFrameInBot[i1] * fr;
      }
      const invSlit = colInvSlitSpan[c];
      const slitT = invSlit > 0 ? (v - topEdge) * invSlit : 0.5;
      srcV = (v - (topEdge - tRimTop)) + ((topEdge - tRimTop) - (botEdge - tRimBot)) * slitT;
      if (hasJawShear) srcU -= jawShearSlope * (v - srcV);
    } else if (v <= outerBotEdge && invDefThickBot > 0) {
      const ringT = (v - botEdge) * invDefThickBot;
      let tInBot: number, rThickB: number;
      if (useCachedU) {
        tInBot = colTargetSrcInnerBot[c];
        rThickB = colRestThickBotAtU[c];
      } else {
        if (hasZBulge && hx < 1.05) srcU += uFromPiv * zBulgePinch * 1.08 * (hx * 1.35 - 0.42) * bell(LUT_SIN_BELL, ringT) * (1 - hx * 0.25);
        if (srcU <= uLeft) {
          tInBot = _edgeInBotL; rThickB = 0;
        } else if (srcU >= uRight) {
          tInBot = _edgeInBotR; rThickB = 0;
        } else {
          const f = (srcU - uLeft) * invLocalSpan * LIP_LUT_N;
          const i0 = f | 0; const i1 = i0 < LIP_LUT_N ? i0 + 1 : LIP_LUT_N; const fr = f - i0; const om = 1 - fr;
          tInBot = lutFrameInBot[i0] * om + lutFrameInBot[i1] * fr;
          rThickB = lutRestThickBot[i0] * om + lutRestThickBot[i1] * fr;
        }
      }
      srcV = tInBot + rThickB * ringT;
      if (hasJawShear) srcU -= jawShearSlope * (v - srcV);
      if (labioGate > 0.001 && hx < 0.88 && ringT < 0.58) {
        shade -= 0.18 * labioTuck * labioGate * (1 - ringT * (1 / 0.58)) * (1 - hx * 0.36);
      } else if (hasVol) {
        if (hasJawOrPuckerLipShade && colLipArch[c] > 0.04 && ringT < 0.30) {
          shade -= jawDropShade0 * (1 - ringT * (1 / 0.30));
        } else if (lipRollLowerGain > 0.008 && hx < 0.90) {
          const pr = bell(LUT_SIN_BELL, ringT);
          const ws = puckerRollGain > 0.26 && hx < 0.40 ? 0.042 * (1 - hx * 2.5) * vol3DGain : 0;
          const ev = isLipsStyle && effectiveOpenness > 0.10 && hx < 0.56 && ringT > 0.26 && ringT < 0.86
            ? 0.048 * openBoost125 * (1 - hx * (1 / 0.56)) * bell(LUT_SIN_BELL, (ringT - 0.26) * (1 / 0.60)) * vol3DGain
            : 0;
          shade += (lipRollLowerGain + poutThickGain * 0.052 * vol3DGain) * pr * (1 - hx * 0.45) + ws * pr + ev;
        }
        if (hasLipWrap && colCornerZActive[c] !== 0) shade -= lipWrapFalloffGain * colCornerZ2[c] * (1 - ringT * 0.45);
      }
    } else if (submentalDist < submentalTaperSpan) {
      const vDist = v > outerBotEdge ? v - outerBotEdge : 0;
      let tOutBot: number, effRestChinV: number;
      if (useCachedU) {
        tOutBot = colTargetSrcOuterBot[c];
        effRestChinV = colEffRestChinV[c];
      } else {
        if (srcU <= uLeft) {
          tOutBot = _edgeInBotL;
        } else if (srcU >= uRight) {
          tOutBot = _edgeInBotR;
        } else {
          const f = (srcU - uLeft) * invLocalSpan * LIP_LUT_N;
          const i0 = f | 0; const i1 = i0 < LIP_LUT_N ? i0 + 1 : LIP_LUT_N; const fr = f - i0;
          tOutBot = lutFrameOutBot[i0] * (1 - fr) + lutFrameOutBot[i1] * fr;
        }
        const rChin = colRestChinV[c];
        effRestChinV = rChin > tOutBot + 4 ? rChin : tOutBot + 4;
      }
      const effMandibleW = colEffMandibleW[c];
      if (v <= deformedChinV) {
        if (hasZBulge && hx < 1.05 && vDist < puckerBotBand) {
          srcU += uFromPiv * zBulgePinch * 1.08 * (hx * 1.35 - 0.42) * bell(LUT_SIN_BELL, vDist * invPuckerBotBand) * (1 - hx * 0.25);
        }
        const invBody = colInvBodySpan[c];
        const tBody = invBody > 0 ? vDist * invBody : 1;
        if (hasTmjRecess && effMandibleW > 0.05) {
          srcU += uFromPiv * jawTmjRecess * effMandibleW * 0.34 * bell(LUT_SIN_BELL, tBody);
        }
        srcV = tOutBot + (effRestChinV - tOutBot) * tBody;
        if (hasJawShear) srcU -= jawShearSlope * (v - srcV);
        if (hasVol) {
          if (lipMentoShadowGain > 0.008 && hx < 0.82 && vDist < puckerBotBand125) {
            shade -= lipMentoShadowGain * bell(LUT_SIN_BELL, vDist * invPuckerBotBand125) * (1 - hx * 0.65);
          }
          if (hasLipWrap && colCornerZActive[c] !== 0 && vDist < puckerBotBand) {
            shade -= lipWrapFalloffGain * colCornerZ2[c] * (1 - vDist * invPuckerBotBand);
          }
        }
        if (hasMentPad && hx < 0.72 && tBody > 0.22 && tBody < 0.88) {
          shade += (0.028 * mentPadDrive - (openMentDrive > 0.02 && tBody > 0.56 ? 0.014 * openMentDrive : 0)) * bell(LUT_SIN_BELL, (tBody - 0.22) * (1 / 0.66)) * (1 - hx * 0.75);
        }
        if (effectiveOpenness > 0.18 && tBody > 0.72 && effMandibleW > 0.15) {
          shade -= 0.042 * openClamped * ((tBody - 0.72) * (1 / 0.28)) * effMandibleW;
        }
      } else {
        const chinDisp = deformedChinV - effRestChinV;
        if (chinDisp !== 0 || (effectiveOpenness > 0.18 && effMandibleW > 0.15)) {
          subGuard = submentalDist > 2
            ? computeSubmentalGuard(sourcePixels, width, height, gxRaw, gy, submentalDist, chinSkinRef0, chinSkinRef1, chinSkinRef2)
            : 1;
          if (subGuard > 0.001) {
            srcV = v - chinDisp * bell(LUT_COS_BELL, submentalDist * invSubmentalTaperSpan) * subGuard;
            if (hasJawShear) srcU -= jawShearSlope * (v - srcV);
            if (effectiveOpenness > 0.18 && effMandibleW > 0.15) {
              shade -= 0.055 * openClamped * (1 - sstep(0, submentalShadeSpan, submentalDist)) * effMandibleW * subGuard * submentalAlphaScale;
            }
          }
        }
      }
    }

    if (rowHasCornerDim && hx > 0.78 && hx < 1.18 && absV < mouthW20) {
      const cf = 1 - Math.abs(hx - 0.98) * 5;
      if (cf > 0) shade -= 0.145 * vol3DGain * cornerDimAmt * cf * (1 - absV * invMouthW20);
    }
    if (rowHasPuckerGather && hx > 0.60 && hx < 1.16 && absV < mouthW20) {
      const pe = 1 - Math.abs(hx - 0.88) * (1 / 0.28);
      if (pe > 0) shade -= 0.128 * vol3DGain * puckerRollGain * pe * (1 - absV * invMouthW20);
    }
    if (rowHasPressLine && hx < 0.94 && absV < 2.8) {
      shade -= 0.16 * pressFactor * (1 - absV * (1 / 2.8)) * (1 - hx * 0.55);
    }

    let cheekDispU = 0;
    let cheekDispV = 0;
    let cheekShade = 0;
    let cheekColorGuard = 1;
    if (cellAct !== 0 && subGuard !== 0 && (cduStep !== 0 || cdvStep !== 0 || cdsStep !== 0)) {
      if (submentalDist > 0) {
        if (subGuard < 0) {
          subGuard = submentalDist > 2
            ? computeSubmentalGuard(sourcePixels, width, height, gxRaw, gy, submentalDist, chinSkinRef0, chinSkinRef1, chinSkinRef2)
            : 1;
        }
        cheekColorGuard = subGuard * submentalAlphaScale;
      }
      if (cheekColorGuard > 0.001 && colCheekLatGuardActive[c]) {
        const gx = gxRaw < 0 ? 0 : gxRaw >= width ? width - 1 : gxRaw;
        const oIdx = (gyOff + gx) * 4;
        const isL = u < 0;
        const d0 = sourcePixels[oIdx] - (isL ? p.cheekRefL0 : p.cheekRefR0);
        const d1 = sourcePixels[oIdx + 1] - (isL ? p.cheekRefL1 : p.cheekRefR1);
        const d2 = sourcePixels[oIdx + 2] - (isL ? p.cheekRefL2 : p.cheekRefR2);
        const colDiff = (d0 < 0 ? -d0 : d0) + (d1 < 0 ? -d1 : d1) + (d2 < 0 ? -d2 : d2);
        if (colDiff > 135) cheekColorGuard *= 1 - colCheekOuterRimT[c] * sstep(135, 275, colDiff);
      }
      if (rowInLipBand && colLipBandActive[c] !== 0 && cheekColorGuard > 0.001) {
        const lipBandTop = topEdge - lipCheekMarginTop;
        const lipBandBot = botEdge + lipCheekMarginBot;
        if (v > lipBandTop && v < lipBandBot) {
          const topDistP = v - lipBandTop;
          const botDistP = lipBandBot - v;
          const minDistP = topDistP < botDistP ? topDistP : botDistP;
          cheekColorGuard *= 1 - colCornerFadeU[c] * sstep(0, lipCheekFeatherV, minDistP);
        }
      }
      cheekDispU = cduStep;
      cheekDispV = cdvStep;
      cheekShade = cdsStep;
    } else if (subGuard === 0) {
      cheekColorGuard = 0;
    }

    let finalSrcU = srcU - cheekDispU * cheekColorGuard;
    let finalSrcV = srcV - cheekDispV * cheekColorGuard;
    shade += cheekShade * cheekColorGuard;

    if (rowHasCreases && cheekColorGuard > 0.001 && !(hx < 1.05 && v > outerTopEdge - 1 && v < outerBotEdge + 1)) {
      const au = colAbsU[c] * invMouthWidth;
      if ((p.nasoPathL || p.nasoPathR) ? au <= 1.15 : au >= 0.28 && au <= 0.9) {
        const isL = u < 0;
        shade += samplePerioralCreaseShade(
          au,
          vNorm,
          p.creaseNasoDrive + (isL ? p.microNasoDriveL : p.microNasoDriveR) * 2.2,
          p.creaseCornerDrive + (isL ? p.microDimpleL : p.microDimpleR) * 0.8,
          p.creaseMalarDrive + (isL ? p.microCheekL : p.microCheekR) * 0.5,
          cheekColorGuard,
          isL ? p.nasoPathL : p.nasoPathR,
          p.nasoWidthMul ?? 1
        );
      }
    }

    if (chinProt01 > 0.002) {
      const keepW = 1 - chinProt01;
      finalSrcU = u + (finalSrcU - u) * keepW;
      finalSrcV = v + (finalSrcV - v) * keepW;
      shade = 1 + (shade - 1) * keepW;
    }

    if (rowHasLip3d && hasLip3dEff && hx < 1) {
      const k3d = lip3dBaseK * (1 - hx * hx) * (1 - chinProt01);
      if (k3d > 0.002) {
        const upH = topEdge - outerTopEdge;
        const lowH = outerBotEdge - botEdge;
        if (upH > 0.5 && v >= outerTopEdge && v <= topEdge) {
          const t = (topEdge - v) * invDefThickTop;
          shade -= k3d * (0.085 * bell(LUT_SIN_BELL, t) + (t < 0.32 ? 0.115 * (1 - t * (1 / 0.32)) * (0.4 + 0.6 * hx) : 0));
        } else if (lowH > 0.5 && v >= botEdge && v <= outerBotEdge) {
          const g = ((v - botEdge) * invDefThickBot - 0.48) * (1 / 0.24);
          shade += k3d * 0.125 * (1 + 0.45 * roundness) * Math.exp(-g * g);
        } else if (lowH > 0.5 && v > outerBotEdge && v < outerBotEdge + lowH * 0.75) {
          shade -= k3d * 0.105 * bell(LUT_SIN_BELL, (v - outerBotEdge) / (lowH * 0.75));
        }
      }
    }

    const dU = finalSrcU - u;
    const dV = finalSrcV - v;
    if (dU > _activeNegSkipDiffPx && dU < _activeSkipDiffPx && dV > _activeNegSkipDiffPx && dV < _activeSkipDiffPx && shade > 0.997 && shade < 1.003) continue;

    const srcX = mouthCenterX + finalSrcU;
    const srcY = srcYBase + dV;

    if (!_activeFastBilinear && rowNearLipRim && hx <= 1.04 && v >= topEdge - lipRimBandPx && v <= botEdge + lipRimBandPx) {
      sampleCrispBicubicInto(sourcePixels, width, height, srcX, srcY, _rgbScratch, p.mouthAntiRingTol);
      const sxLip = srcX < 0 ? 0 : srcX > srcClampMaxX ? srcClampMaxX : srcX;
      const syLip = srcY < 0 ? 0 : srcY > srcClampMaxY ? srcClampMaxY : srcY;
      const lipAIdx = ((syLip | 0) * width + (sxLip | 0)) * 4 + 3;
      const idx = pxFlat * 4;
      out[idx] = _rgbScratch[0] * shade;
      out[idx + 1] = _rgbScratch[1] * shade;
      out[idx + 2] = _rgbScratch[2] * shade;
      out[idx + 3] = Math.round(sourcePixels[lipAIdx] * submentalAlphaScale);
    } else {
      const sx = srcX < 0 ? 0 : srcX > srcClampMaxX ? srcClampMaxX : srcX;
      const sy = srcY < 0 ? 0 : srcY > srcClampMaxY ? srcClampMaxY : srcY;
      const bx0 = sx | 0;
      const by0 = sy | 0;
      const bfx = sx - bx0;
      const bfy = sy - by0;

      if (srcU32 !== null && submentalAlphaScale === 1) {
        const p00 = by0 * width + bx0;
        const p01 = p00 + width;
        const c00 = srcU32[p00];
        const c10 = srcU32[p00 + 1];
        const c01 = srcU32[p01];
        const c11 = srcU32[p01 + 1];
        if (((c00 & c10 & c01 & c11) >>> 24) === 255) {
          const r0 = (c00 & 255) + (((c10 & 255) - (c00 & 255)) * bfx);
          const r1 = (c01 & 255) + (((c11 & 255) - (c01 & 255)) * bfx);
          const g0 = ((c00 >>> 8) & 255) + ((((c10 >>> 8) & 255) - ((c00 >>> 8) & 255)) * bfx);
          const g1 = ((c01 >>> 8) & 255) + ((((c11 >>> 8) & 255) - ((c01 >>> 8) & 255)) * bfx);
          const b0 = ((c00 >>> 16) & 255) + ((((c10 >>> 16) & 255) - ((c00 >>> 16) & 255)) * bfx);
          const b1 = ((c01 >>> 16) & 255) + ((((c11 >>> 16) & 255) - ((c01 >>> 16) & 255)) * bfx);
          let r: number, g: number, b: number;
          if (shade === 1) {
            r = (r0 + (r1 - r0) * bfy + 0.5) | 0;
            g = (g0 + (g1 - g0) * bfy + 0.5) | 0;
            b = (b0 + (b1 - b0) * bfy + 0.5) | 0;
          } else {
            r = ((r0 + (r1 - r0) * bfy) * shade + 0.5) | 0;
            g = ((g0 + (g1 - g0) * bfy) * shade + 0.5) | 0;
            b = ((b0 + (b1 - b0) * bfy) * shade + 0.5) | 0;
            if (shade < 0 || shade > 1) {
              if (r > 255) r = 255; else if (r < 0) r = 0;
              if (g > 255) g = 255; else if (g < 0) g = 0;
              if (b > 255) b = 255; else if (b < 0) b = 0;
            }
          }
          outImageU32[pxFlat] = 0xff000000 | (b << 16) | (g << 8) | r;
          continue;
        }
      }
      writeBilinearFallback(sourcePixels, out, outImageU32, width, srcStride, pxFlat, by0, bx0, bfx, bfy, shade, submentalAlphaScale);
    }
    }
  }
}

function warpMouthBandRow(
  p: MouthWarpParams,
  srcU32: Uint32Array | null,
  v: number,
  loopStartC: number,
  loopEndC: number
): void {
  const lbMin = _lipBandMinC;
  const lbMax = _lipBandMaxC;
  if (lbMin > lbMax) {
    warpBandFlankSpan(p, srcU32, v, loopStartC, loopEndC);
    return;
  }
  const leftEnd = loopEndC < lbMin - 1 ? loopEndC : lbMin - 1;
  if (loopStartC <= leftEnd) {
    warpBandFlankSpan(p, srcU32, v, loopStartC, leftEnd);
  }
  const midStart = loopStartC > lbMin ? loopStartC : lbMin;
  const midEnd = loopEndC < lbMax ? loopEndC : lbMax;
  if (midStart <= midEnd) {
    warpBandCenterRow(p, srcU32, v, midStart, midEnd);
  }
  const rightStart = loopStartC > lbMax + 1 ? loopStartC : lbMax + 1;
  if (rightStart <= loopEndC) {
    warpBandFlankSpan(p, srcU32, v, rightStart, loopEndC);
  }
}

function warpMouthLevel(p: MouthWarpParams): void {
  const srcU32 = getSrcU32(p.sourcePixels);
  const width = p.width;
  const height = p.height;
  const outImageU32 = p.outImageU32;
  const roiY = p.roiY;
  const roiW = p.roiW;
  const pxMin = p.pxMin;
  const pxMax = p.pxMax;
  const pyMin = p.pyMin;
  const pyMax = p.pyMax;
  const localOriginX = p.localOriginX;
  const localOriginY = p.localOriginY;
  const gLut = p.gLut;
  const gMinY = p.gMinY;
  const gMaxY = p.gMaxY;
  const hasCheek = p.hasCheekActive;
  const hasHeadPose = p.hasHeadPose;
  const hasChinProt = p.chinProtAlpha !== null;
  const hasSpeechCreases = p.hasSpeechCreases;
  const hasZBulge = p.zBulgePinch > 0.008;
  const hasJawShear = p.jawShearSlope !== 0;
  const hasSideOPout = p.sideOPoutPx > 0.05;
  const hasSideISpread = p.sideISpreadRetractPx > 0.05;
  const cornerReachV = p.cornerReachV;
  const invCornerReachV = p.invCornerReachV;
  const puckerPuffBand145 = p.puckerPuffBand * 1.45;
  const invPuckerPuffBand145 = 1 / puckerPuffBand145;

  const cMinRaw = Math.floor(-p.cheekHalfW + localOriginX) + 1 - pxMin;
  const cMaxRaw = Math.ceil(p.cheekHalfW + localOriginX) - 1 - pxMin;
  const cMin = cMinRaw > 0 ? cMinRaw : 0;
  const cMax = cMaxRaw < pxMax - pxMin ? cMaxRaw : pxMax - pxMin;
  if (cMin > cMax) {
    for (let py = pyMin; py <= pyMax; py++) {
      outImageU32.fill(0, py * roiW + pxMin, py * roiW + pxMax + 1);
    }
    return;
  }

  buildLevelColCache(p, cMin, cMax, pxMin);
  if (hasCheek) buildCheekCellFlags();
  const canSkipUnchangedU = !hasZBulge && !hasJawShear;
  const cheekTopReach = p.cheekTopReach;
  const chinLimitV = p.chinLimitV;
  const invCheekSpanV = p.invCheekSpanV;
  const maxCellY = CHEEK_GRID_NY - 0.0001;
  const bandMinV = _bandMinV;
  const bandMaxV = _bandMaxV;
  const upZoneMaxV = _upZoneMaxV;
  const chinZoneMinV = _chinZoneMinV;
  const minUpperStopV = _minUpperStopV;
  const maxWmShift = _maxWmShift;
  const minRestMid = _minRestMid;
  const maxRestMid = _maxRestMid;
  const restMidL = _restMidL;
  const restMidR = _restMidR;
  const mMinC = _mouthSpanMinC;
  const mMaxC = _mouthSpanMaxC;
  const flankMinChinVL = _flankMinChinVL;
  const flankMaxStopVL = _flankMaxStopVL;
  const flankMinChinVR = _flankMinChinVR;
  const flankMaxStopVR = _flankMaxStopVR;
  const canUsePureCheek = hasCheek && !hasHeadPose && !hasChinProt && !hasSpeechCreases;
  const canUseSimpleChin = !hasHeadPose && !hasChinProt && !hasSpeechCreases && !hasJawShear && !hasZBulge;
  const hasAnyMouthSpan = mMinC <= mMaxC;
  const cheekSpanMaxC = cMax - cMin;
  const pxBase = pxMin + cMin;
  _rowPxBase = pxBase;
  _rowCanSkipU = canSkipUnchangedU;

  let rowCheekActive = false;

  for (let py = pyMin; py <= pyMax; py++) {
    const rowOffset = py * roiW;
    outImageU32.fill(0, rowOffset + pxMin, rowOffset + pxMax + 1);
    const v = py - localOriginY;
    if (v <= -cheekTopReach || v >= chinLimitV || v >= bandMaxV) continue;

    const gy = roiY + py;
    const rowGlassesOff = gLut !== null && gy >= gMinY && gy <= gMaxY ? gy * width : -1;

    if (hasCheek) {
      const rawGv = (v + cheekTopReach) * invCheekSpanV;
      const gv = rawGv < 0 ? 0 : rawGv > maxCellY ? maxCellY : rawGv;
      const gy0 = gv | 0;
      rowCheekActive = cheekRowNonZero[gy0] !== 0;
      if (rowCheekActive) buildCheekRowSlopes(gy0, gv - gy0);
    }

    const basePx = rowOffset + pxBase;

    // Zone 1: Pure-cheek full row above mouth/cheek band (v <= bandMinV).
    if (v <= bandMinV) {
      if (canUsePureCheek) {
        if (rowCheekActive) {
          warpPureCheekSpan(p, srcU32, v, gy, basePx, pxBase, rowGlassesOff, 0, cheekSpanMaxC);
        }
        continue;
      }
      if (!hasCheek && !hasSpeechCreases) continue;
    }

    const absVMax = v < minRestMid ? minRestMid - v : v > maxRestMid ? v - maxRestMid : 0;
    const rowCanShiftU =
      hasSideOPout || hasSideISpread ||
      (maxWmShift > 0 && absVMax < cornerReachV && maxWmShift * bell(LUT_COS_BELL, absVMax * invCornerReachV) > 0.04);
    const rowHasPout = hasSideOPout && absVMax < puckerPuffBand145;
    const rowHasSpread = hasSideISpread && absVMax < cornerReachV;

    // Left/right pure-cheek flanks inside [bandMinV, bandMaxV], respecting flank deformedChinV/stopV.
    let loopStartC = 0;
    let loopEndC = cheekSpanMaxC;
    if (canUsePureCheek) {
      if (hasAnyMouthSpan) {
        if (mMinC > 0) {
          if (v <= flankMinChinVL) {
            if (rowCheekActive) warpPureCheekSpan(p, srcU32, v, gy, basePx, pxBase, rowGlassesOff, 0, mMinC - 1);
            loopStartC = mMinC;
          } else if (v >= flankMaxStopVL && !rowCanShiftU) {
            loopStartC = mMinC;
          }
        }
        if (mMaxC < cheekSpanMaxC) {
          if (v <= flankMinChinVR) {
            if (rowCheekActive) warpPureCheekSpan(p, srcU32, v, gy, basePx, pxBase, rowGlassesOff, mMaxC + 1, cheekSpanMaxC);
            loopEndC = mMaxC;
          } else if (v >= flankMaxStopVR && !rowCanShiftU) {
            loopEndC = mMaxC;
          }
        }
        if (loopStartC > loopEndC) continue;
      } else {
        if (v <= flankMinChinVL) {
          if (rowCheekActive) warpPureCheekSpan(p, srcU32, v, gy, basePx, pxBase, rowGlassesOff, 0, cheekSpanMaxC);
          continue;
        }
        if (v >= flankMaxStopVL && !rowCanShiftU) continue;
      }
    }

    const clampedGy = gy < 0 ? 0 : gy >= height ? height - 1 : gy;
    _rowPy = py;
    _rowGy = gy;
    _rowGyOff = clampedGy * width;
    _rowBasePx = basePx;
    _rowGlassesOff = rowGlassesOff;
    _rowCheekActive = rowCheekActive;
    _rowCanShiftU = rowCanShiftU;
    _rowHasPout = rowHasPout;
    _rowHasSpread = rowHasSpread;

    if (rowCanShiftU) {
      const dL = v < restMidL ? restMidL - v : v - restMidL;
      const dR = v < restMidR ? restMidR - v : v - restMidR;
      _rowCosL = dL < cornerReachV ? bell(LUT_COS_BELL, dL * invCornerReachV) : 0;
      _rowCosR = dR < cornerReachV ? bell(LUT_COS_BELL, dR * invCornerReachV) : 0;
      if (rowHasPout) {
        _rowPoutCosL = dL < puckerPuffBand145 ? bell(LUT_COS_BELL, dL * invPuckerPuffBand145) : 0;
        _rowPoutCosR = dR < puckerPuffBand145 ? bell(LUT_COS_BELL, dR * invPuckerPuffBand145) : 0;
      } else {
        _rowPoutCosL = 0;
        _rowPoutCosR = 0;
      }
    }

    if (v < upZoneMaxV) {
      if (v <= minUpperStopV) {
        warpUpperSkinFarRow(p, srcU32, v, loopStartC, loopEndC);
      } else {
        warpUpperSkinNearRow(p, srcU32, v, loopStartC, loopEndC);
      }
    } else if (v > chinZoneMinV) {
      if (canUseSimpleChin && rowGlassesOff < 0) {
        warpChinSimpleRow(p, srcU32, v, loopStartC, loopEndC);
      } else {
        warpChinRow(p, srcU32, v, loopStartC, loopEndC);
      }
    } else {
      warpMouthBandRow(p, srcU32, v, loopStartC, loopEndC);
    }
  }
}

// General rotated fallback (used when |sinT| >= 1e-4 or liveRingBins overlay is active).
function warpMouthRotated(p: MouthWarpParams): void {
  populateFrameLipLuts(p);
  const {
    sourcePixels, width, height, srcStride, srcClampMaxX, srcClampMaxY,
    out, outImageU32, roiX, roiY, roiW, pxMin, pxMax, pyMin, pyMax,
    localOriginX, localOriginY, mouthCenterX, mouthCenterY, cosT, sinT,
    gLut, gMinX, gMaxX, gMinY, gMaxY,
    cheekHalfW, invCheekHalfW, cheekTopReach, chinLimitV, invCheekSpanU, invCheekSpanV,
    hasCheekActive, perspPivotU, invEffSpanL, invEffSpanR, effSpanL, effSpanR,
    effectiveHalfW, piv01, omPiv01, uLeft, uRight, invLocalSpan, invJawHalfW,
    jawApertureShearU, jawShearSlope, sideProfileMix, farSideSign, frontSilhouetteU,
    invFrontAirFadeSpan, nearCornerSign, perspThickAsym,
    restTopEdgeL, restTopEdgeR, restBotEdgeL, restBotEdgeR, restRimBlend,
    hasEdge, eaMlV, eaMrV, cornerOutFadeSpan, invCornerOutFadeSpan,
    liveRingBins,
  } = p;
  const invCornerPinSpan = 1 / Math.max(8, effectiveHalfW * 1.25);
  const maxCellX = CHEEK_GRID_NX - 0.0001;
  const maxCellY = CHEEK_GRID_NY - 0.0001;
  const invMouthWidth = 1 / Math.max(1, p.mouthWidth);
  const wmDeltaL = p.widthModL - 1;
  const wmDeltaR = p.widthModR - 1;
  const cornerMusclePull = p.cornerMusclePull;
  const cornerShiftMagL = computeCornerShiftMag(wmDeltaL, perspPivotU, effSpanL, false, invJawHalfW, invCornerPinSpan);
  const cornerShiftMagR = computeCornerShiftMag(wmDeltaR, perspPivotU, effSpanR, true, invJawHalfW, invCornerPinSpan);
  const negSinT = -sinT;
  const skipDiff = _activeSkipDiffPx;
  const negSkipDiff = _activeNegSkipDiffPx;
  const fastBilinear = _activeFastBilinear;
  const hasZBulge = p.zBulgePinch > 0.008;
  const hasJawShear = jawShearSlope !== 0;
  const hasSideOPout = p.sideOPoutPx > 0.05;
  const hasSideISpread = p.sideISpreadRetractPx > 0.05;
  const hasSideProfile = sideProfileMix > 0.002 && farSideSign !== 0;
  const hasLabioGate = p.labioGate > 0.001;
  const hasMouthVolShading = p.hasMouthVolShading;
  const hasLip3d = p.lip3dVal > 0;
  const hasSpeechCreases = p.hasSpeechCreases;
  const hasHeadPose = p.hasHeadPose;
  const hasChinProt = p.chinProtAlpha !== null;
  const hasCavData = p.cavData !== null;
  const hasOpenOrLaughCorner = p.effectiveOpenness > 0.12 || p.laughStrength > 0.25;
  const hasPuckerCorner = p.puckerRollGain > 0.16;
  const hasPressCorner = p.pressFactor > 0.22;
  const puckerPuffBand145 = p.puckerPuffBand * 1.45;
  const invPuckerPuffBand145 = 1 / puckerPuffBand145;
  const puckerBotBand125 = p.puckerBotBand * 1.25;
  const invPuckerBotBand125 = 1 / puckerBotBand125;
  const mouthW20 = p.mouthWidth * 0.20;
  const invMouthW20 = 1 / Math.max(1e-4, mouthW20);
  const lipBandHalfV = p.mouthWidth * 0.20;
  const wmActiveL = wmDeltaL > 0.0001 || wmDeltaL < -0.0001;
  const wmActiveR = wmDeltaR > 0.0001 || wmDeltaR < -0.0001;
  const lip3dActive = Math.min(1, Math.max(p.effectiveOpenness * 3, p.roundness * 1.8));
  const lip3dBaseK = p.lip3dVal * lip3dActive;
  const lip3dLowMul = 0.125 * (1 + 0.45 * p.roundness);
  const jawTmjRecess = p.jawTmjRecess ?? 0;
  const hasTmjRecess = jawTmjRecess > 0.0005;
  const openMentDrive = p.effectiveOpenness > 0.42 ? (p.effectiveOpenness - 0.42) * 0.55 : 0;
  const roundMentDrive = p.roundness > 0.35 ? (p.roundness - 0.35) * 0.65 : 0;
  const pressOrLabioMax = p.pressFactor > p.labioTuck ? p.pressFactor : p.labioTuck;
  const rawMent = pressOrLabioMax > openMentDrive ? pressOrLabioMax : openMentDrive;
  const mentPadDrive = rawMent > roundMentDrive ? rawMent : roundMentDrive;
  const hasPressOrLabioBody = mentPadDrive > 0.12;
  const openShadow042 = 0.042 * Math.min(1, p.effectiveOpenness);
  const openShadow055 = 0.055 * Math.min(1, p.effectiveOpenness);
  const openEv048 = 0.048 * Math.min(1, p.effectiveOpenness * 1.25) * p.vol3DGain;
  const openTub = Math.min(1, p.effectiveOpenness * 1.4 + p.puckerRollGain * 0.6) * p.vol3DGain;
  const invRim22 = 1 / 2.2;
  const invRim28 = 1 / 2.8;
  const inv020 = 5;
  const inv028 = 1 / 0.28;
  const inv030 = 1 / 0.30;
  const inv034 = 1 / 0.34;
  const inv040 = 1 / 0.40;
  const inv056 = 1 / 0.56;
  const inv058 = 1 / 0.58;
  const inv066 = 1 / 0.66;
  const inv067 = 1 / 0.67;
  const inv090 = 1 / 0.90;
  const upLimitV = -cheekTopReach;
  const lipRimBandPx = p.lipRimBandPx;
  const jawHalfW = p.jawHalfW;
  const cornerMusclePullLocal = cornerMusclePull;
  const submentalTaperSpan = p.submentalTaperSpan;
  const invSubmentalTaperSpan = p.invSubmentalTaperSpan;
  const headMeshSubmentalFadeSpan = p.headMeshSubmentalFadeSpan;
  const cornerReachV = p.cornerReachV;
  const invCornerReachV = p.invCornerReachV;
  const upperReach = p.upperReach;
  const invUpperReach = p.invUpperReach;
  const zBulgePinch = p.zBulgePinch;
  const puckerPuffBand = p.puckerPuffBand;
  const invPuckerPuffBand = p.invPuckerPuffBand;
  const puckerBotBand = p.puckerBotBand;
  const invPuckerBotBand = p.invPuckerBotBand;
  const noseProtHalfW = p.noseProtHalfW;
  const invNoseProtHalfW = p.invNoseProtHalfW;
  const isLipsStyle = p.isLipsStyle;
  const vol3DGain = p.vol3DGain;
  const puckerRollGain = p.puckerRollGain;
  const poutThickGain = p.poutThickGain;
  const lipRollUpperGain = p.lipRollUpperGain;
  const lipRollLowerGain = p.lipRollLowerGain;
  const lipMentoShadowGain = p.lipMentoShadowGain;
  const lipRimBevelGain = p.lipRimBevelGain;
  const lipWrapFalloffGain = p.lipWrapFalloffGain;
  const lipCheekMarginTop = p.lipCheekMarginTop;
  const lipCheekMarginBot = p.lipCheekMarginBot;
  const lipCheekFeatherV = p.lipCheekFeatherV;
  const effectiveOpenness = p.effectiveOpenness;
  const laughStrength = p.laughStrength;
  const pressFactor = p.pressFactor;
  const labioTuck = p.labioTuck;
  const labioGate = p.labioGate;
  const mouthWidth = p.mouthWidth;
  const jawDropCenter = p.jawDropCenter;
  const jawDropSilhouette = p.jawDropSilhouette;
  const upLiftCenter = p.upLiftCenter;
  const pressOffset = p.pressOffset;
  const thickScaleTop = p.thickScaleTop;
  const thickScaleBot = p.thickScaleBot;
  const mouthAntiRingTol = p.mouthAntiRingTol;
  const chinSpanMinBody = Math.max(6, p.chinSpan * 0.16);
  const dxStart = pxMin - localOriginX;

  for (let py = pyMin; py <= pyMax; py++) {
    const dy = py - localOriginY;
    const rowOffset = py * roiW;
    outImageU32.fill(0, rowOffset + pxMin, rowOffset + pxMax + 1);
    const gy = roiY + py;
    const rowGlassesOff = gLut !== null && gy >= gMinY && gy <= gMaxY ? gy * width : -1;
    const uRowBase = dy * sinT;
    const vRowBase = dy * cosT;
    let u = dxStart * cosT + uRowBase;
    let v = dxStart * negSinT + vRowBase;

    for (let px = pxMin; px <= pxMax; px++, u += cosT, v += negSinT) {
      if (rowGlassesOff >= 0) {
        const gx = roiX + px;
        if (gx >= gMinX && gx <= gMaxX && gLut![rowGlassesOff + gx] !== 0) continue;
      }
      const absU = u < 0 ? -u : u;
      if (absU >= cheekHalfW || v <= upLimitV || v >= chinLimitV) continue;

      const uFromPiv = u - perspPivotU;
      const isRightSide = uFromPiv >= 0;
      const sideDist = isRightSide ? uFromPiv : -uFromPiv;
      const hx = sideDist * (isRightSide ? invEffSpanR : invEffSpanL);
      let upperArch = 0;
      let lowerArch = 0;
      let restTopOut: number, restBotOut: number;
      let restThickTopOut = 0, restThickBotOut = 0;
      if (hx < 1) {
        const outU01 = isRightSide ? piv01 + hx * omPiv01 : piv01 - hx * piv01;
        const archTopU01 = hasEdge ? lutLip(lutEdgeTopU01, outU01) : outU01;
        upperArch = lutLip(lutUpperArch, archTopU01);
        restTopOut = lutLip(lutRestInnerTop, outU01);
        restThickTopOut = lutLip(lutRestThickTop, outU01);
        if (jawApertureShearU !== 0) {
          const shearCornerFade = hx > 0.68 ? 1 - smoothstep(0.68, 1.0, hx) : 1;
          const uLowFromPiv = u - jawApertureShearU * shearCornerFade - perspPivotU;
          const lowRight = uLowFromPiv >= 0;
          const lowDist = lowRight ? uLowFromPiv : -uLowFromPiv;
          const lowHx = lowDist * (lowRight ? invEffSpanR : invEffSpanL);
          if (lowHx < 1) {
            const lowU01 = lowRight ? piv01 + lowHx * omPiv01 : piv01 - lowHx * piv01;
            const archBotU01 = hasEdge ? lutLip(lutEdgeBotU01, lowU01) : lowU01;
            lowerArch = lutLip(lutLowerArch, archBotU01);
            restBotOut = lutLip(lutRestInnerBot, lowU01);
            restThickBotOut = lutLip(lutRestThickBot, lowU01);
          } else {
            restBotOut = lowRight ? restBotEdgeR : restBotEdgeL;
          }
        } else {
          const archBotU01 = hasEdge ? lutLip(lutEdgeBotU01, outU01) : outU01;
          lowerArch = lutLip(lutLowerArch, archBotU01);
          restBotOut = lutLip(lutRestInnerBot, outU01);
          restThickBotOut = lutLip(lutRestThickBot, outU01);
        }
      } else {
        restTopOut = u < 0 ? restTopEdgeL : restTopEdgeR;
        restBotOut = u < 0 ? restBotEdgeL : restBotEdgeR;
      }
      const lipArch = upperArch > lowerArch ? upperArch : lowerArch;
      const restMidOut = 0.5 * (restTopOut + restBotOut);

      const jx = absU * invJawHalfW;
      let jawArch = jx >= 1 ? 0 : lutLip(LUT_JAW_ARCH, jx);
      let frontAirClamp = 1;
      if (sideProfileMix > 0.002 && farSideSign !== 0) {
        const frontOutDist = (u - frontSilhouetteU) * farSideSign;
        if (frontOutDist > 0) {
          const fadeT = frontOutDist * invFrontAirFadeSpan;
          frontAirClamp = fadeT >= 1 ? 0 : 1 - fadeT * fadeT * (3 - 2 * fadeT) * sideProfileMix;
          jawArch *= frontAirClamp;
        }
      }
      const sideCornerLift = isRightSide ? p.cornerLiftR : p.cornerLiftL;
      const cpCos = bell(LUT_COS_BELL, sideDist * invCornerPinSpan) * frontAirClamp;
      const cornerPinFreeW = jawArch > cpCos ? jawArch : cpCos;
      const smileLiftUpper = sideCornerLift > 0 ? sideCornerLift * (1 - upperArch) * cornerPinFreeW : sideCornerLift * (1 - lipArch) * cornerPinFreeW;
      const smileLiftLower = sideCornerLift > 0 ? sideCornerLift * (1 - lowerArch) * cornerPinFreeW : sideCornerLift * (1 - lipArch) * cornerPinFreeW;
      const labioTuckCenterW = hasLabioGate && hx < 0.90 ? bell(LUT_COS_BELL, hx * inv090) * labioGate : 0;
      const labioTuckBotOffset = labioTuck * mouthWidth * 0.062 * labioTuckCenterW;
      const labioTuckTopOffset = labioTuck * mouthWidth * 0.026 * labioTuckCenterW;

      let edgeTopDv = 0, edgeBotDv = 0;
      if (hasEdge) {
        if (hx < 1) {
          const outU01Edge = isRightSide ? piv01 + hx * omPiv01 : piv01 - hx * piv01;
          edgeTopDv = lutLip(lutEdgeTopDv, outU01Edge);
          if (hasJawShear) {
            const shearCornerFade = hx > 0.68 ? 1 - smoothstep(0.68, 1.0, hx) : 1;
            const uLowFromPiv = u - jawApertureShearU * shearCornerFade - perspPivotU;
            const lowRight = uLowFromPiv >= 0;
            const lowDist = lowRight ? uLowFromPiv : -uLowFromPiv;
            const lowHx = lowDist * (lowRight ? invEffSpanR : invEffSpanL);
            edgeBotDv = lowHx < 1
              ? lutLip(lutEdgeBotDv, lowRight ? piv01 + lowHx * omPiv01 : piv01 - lowHx * piv01)
              : (lowRight ? eaMrV : eaMlV);
          } else {
            edgeBotDv = lutLip(lutEdgeBotDv, outU01Edge);
          }
        } else {
          const dOut = sideDist - (isRightSide ? effSpanR : effSpanL);
          if (dOut < cornerOutFadeSpan) {
            const wOut = bell(LUT_COS_BELL, dOut * invCornerOutFadeSpan);
            const cDv = (isRightSide ? eaMrV : eaMlV) * wOut;
            edgeTopDv = cDv; edgeBotDv = cDv;
          }
        }
      }

      let topEdge = restMidOut - (restMidOut - restTopOut) * restRimBlend - upLiftCenter * upperArch - labioTuckTopOffset - smileLiftUpper + edgeTopDv;
      let botEdge = restMidOut + (restBotOut - restMidOut) * restRimBlend + jawDropCenter * lowerArch - labioTuckBotOffset - smileLiftLower + edgeBotDv;
      if (botEdge < topEdge) {
        const midFlip = 0.5 * (topEdge + botEdge); topEdge = midFlip; botEdge = midFlip;
      }
      const sidePerspThickMul =
        perspThickAsym > 0 && hx < 1.15
          ? (isRightSide ? nearCornerSign > 0 : nearCornerSign < 0)
            ? 1 + perspThickAsym * (hx < 1 ? hx : 1)
            : 1 - perspThickAsym * 0.92 * (hx < 1 ? hx : 1)
          : 1;
      const defThickTop = restThickTopOut * thickScaleTop * sidePerspThickMul;
      const defThickBot = restThickBotOut * thickScaleBot * sidePerspThickMul;
      const outerTopEdge = topEdge - defThickTop;
      const outerBotEdge = botEdge + defThickBot;
      if (liveRingBins && hx <= 1) {
        liveRingBins.add(0.5 + (isRightSide ? 0.5 : -0.5) * hx, u, outerTopEdge, topEdge, botEdge, outerBotEdge);
      }

      const chinU01 = (u + p.chinHalfSpanU) * p.inv2ChinHalfSpanU;
      const restChinV = chinU01 <= 0 ? lutRestChinV[0] : chinU01 >= 1 ? lutRestChinV[LIP_LUT_N] : lutLip(lutRestChinV, chinU01);
      const chinArchW = chinU01 <= 0 || chinU01 >= 1 ? 0 : lutLip(lutChinDropW, chinU01) * frontAirClamp;
      const effMandibleW = chinArchW > jawArch * 0.82 ? chinArchW : jawArch * 0.82;
      const chinDropAtU = jawDropSilhouette * effMandibleW * (1 - jawTmjRecess * 0.22) - pressOffset * 0.45 * effMandibleW - labioTuck * mouthWidth * 0.014 * effMandibleW - smileLiftLower * 0.28;
      const minBodyChinV = outerBotEdge + chinSpanMinBody;
      const deformedChinV = minBodyChinV > restChinV + chinDropAtU ? minBodyChinV : restChinV + chinDropAtU;

      const vDiffMid = v - restMidOut;
      const absV = vDiffMid < 0 ? -vDiffMid : vDiffMid;
      const vCornerW = absV < cornerReachV ? bell(LUT_COS_BELL, absV * invCornerReachV) : 0;
      const wmDeltaFreeRot = isRightSide
        ? (wmActiveR ? computeCornerWidthFalloffDelta(wmDeltaR, cornerPinFreeW, hx, sideDist, effSpanR, frontAirClamp, cornerShiftMagR, jawHalfW, cornerMusclePullLocal) : 0)
        : (wmActiveL ? computeCornerWidthFalloffDelta(wmDeltaL, cornerPinFreeW, hx, sideDist, effSpanL, frontAirClamp, cornerShiftMagL, jawHalfW, cornerMusclePullLocal) : 0);
      const localWidthScale = 1 + wmDeltaFreeRot * vCornerW;
      let srcU = perspPivotU + uFromPiv / (localWidthScale > 0.22 ? localWidthScale : 0.22);
      if (hasSideOPout && frontAirClamp > 0.001 && absV < puckerPuffBand145) {
        const poutW = bell(LUT_COS_BELL, absV * invPuckerPuffBand145);
        const bias = farSideSign > 0 ? (isRightSide ? 1 : Math.max(0, 1 - hx * 0.9)) : (!isRightSide ? 1 : Math.max(0, 1 - hx * 0.9));
        srcU -= farSideSign * p.sideOPoutPx * poutW * bias * frontAirClamp;
      }
      if (hasSideISpread && frontAirClamp > 0.001 && absV < cornerReachV) {
        srcU += farSideSign * p.sideISpreadRetractPx * bell(LUT_COS_BELL, absV * invCornerReachV) * frontAirClamp;
      }
      let srcU01 = (srcU - uLeft) * invLocalSpan;
      const pxFlat = rowOffset + px;
      const idx = pxFlat * 4;

      if (hasCavData && lipArch > 0 && v > topEdge && v < botEdge) {
        writeCavityPixel(p, idx, px, py, v, hx, isRightSide, topEdge, botEdge, srcU, srcU01);
        continue;
      }

      const submentalDist = v - deformedChinV;
      if (hasHeadPose && submentalDist >= headMeshSubmentalFadeSpan) continue;
      let chinProt01 = 0;
      if (hasChinProt) {
        const gxProt = roiX + px;
        if (gxProt >= 0 && gxProt < width && gy >= 0 && gy < height) {
          chinProt01 = sampleChinProtectMask01(p.chinProtAlpha!, p.chinProtW, p.chinProtH, gxProt, gy, p.chinProtScaleX, p.chinProtScaleY);
          if (chinProt01 >= 0.996) continue;
        }
      }
      const submentalAlphaScale = hasHeadPose && submentalDist > 0 ? Math.max(0, 1 - smoothstep(0, headMeshSubmentalFadeSpan, submentalDist)) : 1;
      let submentalClothGuard = 1;
      if (submentalDist > 2 && submentalDist < submentalTaperSpan) {
        submentalClothGuard = computeSubmentalGuard(sourcePixels, width, height, roiX + px, gy, submentalDist, p.chinSkinRef0, p.chinSkinRef1, p.chinSkinRef2);
      } else if (submentalDist >= submentalTaperSpan) {
        submentalClothGuard = 0;
      }

      let srcV = v;
      let shade = 1;
      let rqTop: number, rqBot: number, rqThickT: number, rqThickB: number;

      if (v >= outerTopEdge && v <= topEdge && defThickTop > 0.05) {
        const ringT = (topEdge - v) / defThickTop;
        if (hasZBulge && hx < 1.02) {
          srcU += uFromPiv * zBulgePinch * (hx * 1.32 - 0.38) * bell(LUT_SIN_BELL, ringT) * (1 - hx * 0.30);
          srcU01 = (srcU - uLeft) * invLocalSpan;
        }
        if (srcU <= uLeft) { rqTop = restTopEdgeL; rqBot = restBotEdgeL; rqThickT = 0; rqThickB = 0; }
        else if (srcU >= uRight) { rqTop = restTopEdgeR; rqBot = restBotEdgeR; rqThickT = 0; rqThickB = 0; }
        else {
          const f = srcU01 * LIP_LUT_N;
          const i0 = f | 0; const i1 = i0 < LIP_LUT_N ? i0 + 1 : LIP_LUT_N; const fr = f - i0; const om = 1 - fr;
          rqTop = lutRestInnerTop[i0] * om + lutRestInnerTop[i1] * fr;
          rqBot = lutRestInnerBot[i0] * om + lutRestInnerBot[i1] * fr;
          rqThickT = lutRestThickTop[i0] * om + lutRestThickTop[i1] * fr;
        }
        const sM = 0.5 * (rqTop + rqBot);
        const tInT = sM - (sM - rqTop) * restRimBlend;
        srcV = tInT - rqThickT * ringT;
        if (hasMouthVolShading) {
          if (hx < 0.94 && ringT < 0.28) shade -= lipRimBevelGain * 0.48 * (1 - ringT * inv028) * (1 - hx * 0.42);
          if (lipRollUpperGain > 0.008 && hx < 0.90) {
            const tub = isLipsStyle && hx < 0.34 && ringT < 0.58
              ? 0.036 * (1 - hx * inv034) * bell(LUT_SIN_BELL, ringT * inv058) * openTub
              : 0;
            shade += (lipRollUpperGain + poutThickGain * 0.044 * vol3DGain) * bell(LUT_SIN_BELL, ringT) * (1 - hx * 0.45) + tub;
          }
          if (lipWrapFalloffGain > 0.005 && hx > 0.35 && hx < 1.02) {
            const cz = (hx - 0.35) * inv067; shade -= lipWrapFalloffGain * cz * cz * (1 - ringT * 0.45);
          }
        }
      } else if (v < outerTopEdge) {
        const vDist = outerTopEdge - v;
        if (vDist < upperReach) {
          if (hasZBulge && hx < 1.02 && vDist < puckerPuffBand) {
            srcU += uFromPiv * zBulgePinch * (hx * 1.32 - 0.38) * bell(LUT_SIN_BELL, vDist * invPuckerPuffBand) * (1 - hx * 0.30);
            srcU01 = (srcU - uLeft) * invLocalSpan;
          }
          if (srcU <= uLeft) { rqTop = restTopEdgeL; rqBot = restBotEdgeL; rqThickT = 0; }
          else if (srcU >= uRight) { rqTop = restTopEdgeR; rqBot = restBotEdgeR; rqThickT = 0; }
          else {
            const f = srcU01 * LIP_LUT_N;
            const i0 = f | 0; const i1 = i0 < LIP_LUT_N ? i0 + 1 : LIP_LUT_N; const fr = f - i0; const om = 1 - fr;
            rqTop = lutRestInnerTop[i0] * om + lutRestInnerTop[i1] * fr;
            rqBot = lutRestInnerBot[i0] * om + lutRestInnerBot[i1] * fr;
            rqThickT = lutRestThickTop[i0] * om + lutRestThickTop[i1] * fr;
          }
          const sM = 0.5 * (rqTop + rqBot);
          const tOutT = sM - (sM - rqTop) * restRimBlend - rqThickT;
          const nosePin = absU < noseProtHalfW ? 1 - 0.42 * (1 - absU * invNoseProtHalfW) * smoothstep(upperReach * 0.36, upperReach * 0.88, vDist) : 1;
          srcV = v - (outerTopEdge - tOutT) * bell(LUT_COS_BELL, vDist * invUpperReach) * nosePin;
          if (hasMouthVolShading) {
            if (hx < 0.94 && defThickTop <= 0.05 && vDist < 2.2) shade -= lipRimBevelGain * 0.48 * (1 - vDist * invRim22) * (1 - hx * 0.42);
            if (lipWrapFalloffGain > 0.005 && hx > 0.35 && hx < 1.02) {
              const cz = (hx - 0.35) * inv067; shade -= lipWrapFalloffGain * cz * cz * (1 - vDist * invUpperReach);
            }
          }
        }
      } else if (v < botEdge) {
        if (srcU <= uLeft) { rqTop = restTopEdgeL; rqBot = restBotEdgeL; }
        else if (srcU >= uRight) { rqTop = restTopEdgeR; rqBot = restBotEdgeR; }
        else {
          const f = srcU01 * LIP_LUT_N;
          const i0 = f | 0; const i1 = i0 < LIP_LUT_N ? i0 + 1 : LIP_LUT_N; const fr = f - i0; const om = 1 - fr;
          rqTop = lutRestInnerTop[i0] * om + lutRestInnerTop[i1] * fr;
          rqBot = lutRestInnerBot[i0] * om + lutRestInnerBot[i1] * fr;
        }
        const sM = 0.5 * (rqTop + rqBot);
        const tRimT = sM - (sM - rqTop) * restRimBlend;
        const tRimB = sM + (rqBot - sM) * restRimBlend;
        const slitSpan = botEdge - topEdge;
        const slitT = slitSpan > 0.05 ? (v - topEdge) / slitSpan : 0.5;
        srcV = (v - (topEdge - tRimT)) + ((topEdge - tRimT) - (botEdge - tRimB)) * slitT;
        if (hasJawShear) { srcU -= jawShearSlope * (v - srcV); }
      } else if (v <= outerBotEdge && defThickBot > 0.05) {
        const ringT = (v - botEdge) / defThickBot;
        if (hasZBulge && hx < 1.05) {
          srcU += uFromPiv * zBulgePinch * 1.08 * (hx * 1.35 - 0.42) * bell(LUT_SIN_BELL, ringT) * (1 - hx * 0.25);
          srcU01 = (srcU - uLeft) * invLocalSpan;
        }
        if (srcU <= uLeft) { rqTop = restTopEdgeL; rqBot = restBotEdgeL; rqThickB = 0; }
        else if (srcU >= uRight) { rqTop = restTopEdgeR; rqBot = restBotEdgeR; rqThickB = 0; }
        else {
          const f = srcU01 * LIP_LUT_N;
          const i0 = f | 0; const i1 = i0 < LIP_LUT_N ? i0 + 1 : LIP_LUT_N; const fr = f - i0; const om = 1 - fr;
          rqTop = lutRestInnerTop[i0] * om + lutRestInnerTop[i1] * fr;
          rqBot = lutRestInnerBot[i0] * om + lutRestInnerBot[i1] * fr;
          rqThickB = lutRestThickBot[i0] * om + lutRestThickBot[i1] * fr;
        }
        const sM = 0.5 * (rqTop + rqBot);
        const tInB = sM + (rqBot - sM) * restRimBlend;
        srcV = tInB + rqThickB * ringT;
        if (hasJawShear) { srcU -= jawShearSlope * (v - srcV); }
        if (hasLabioGate && hx < 0.88 && ringT < 0.58) {
          shade -= 0.18 * labioTuck * labioGate * (1 - ringT * inv058) * (1 - hx * 0.36);
        } else if (hasMouthVolShading) {
          if ((jawDropCenter > 2.0 || puckerRollGain > 0.20) && lipArch > 0.04 && ringT < 0.30) {
            shade -= (0.14 + 0.06 * Math.min(1, jawDropCenter * 0.1)) * vol3DGain * (1 - ringT * inv030);
          } else if (lipRollLowerGain > 0.008 && hx < 0.90) {
            const pr = bell(LUT_SIN_BELL, ringT);
            const ws = puckerRollGain > 0.26 && hx < 0.40 ? 0.042 * (1 - hx * 2.5) * vol3DGain : 0;
            const ev = isLipsStyle && effectiveOpenness > 0.10 && hx < 0.56 && ringT > 0.26 && ringT < 0.86
              ? openEv048 * (1 - hx * inv056) * bell(LUT_SIN_BELL, (ringT - 0.26) / 0.60)
              : 0;
            shade += (lipRollLowerGain + poutThickGain * 0.052 * vol3DGain) * pr * (1 - hx * 0.45) + ws * pr + ev;
          }
          if (lipWrapFalloffGain > 0.005 && hx > 0.35 && hx < 1.02) {
            const cz = (hx - 0.35) * inv067; shade -= lipWrapFalloffGain * cz * cz * (1 - ringT * 0.45);
          }
        }
      } else {
        const vDist = v > outerBotEdge ? v - outerBotEdge : 0;
        if (srcU <= uLeft) { rqTop = restTopEdgeL; rqBot = restBotEdgeL; rqThickB = 0; }
        else if (srcU >= uRight) { rqTop = restTopEdgeR; rqBot = restBotEdgeR; rqThickB = 0; }
        else {
          const f = srcU01 * LIP_LUT_N;
          const i0 = f | 0; const i1 = i0 < LIP_LUT_N ? i0 + 1 : LIP_LUT_N; const fr = f - i0; const om = 1 - fr;
          rqTop = lutRestInnerTop[i0] * om + lutRestInnerTop[i1] * fr;
          rqBot = lutRestInnerBot[i0] * om + lutRestInnerBot[i1] * fr;
          rqThickB = lutRestThickBot[i0] * om + lutRestThickBot[i1] * fr;
        }
        const sM = 0.5 * (rqTop + rqBot);
        const tOutB = sM + (rqBot - sM) * restRimBlend + rqThickB;
        const effRestChinV = restChinV > tOutB + 4 ? restChinV : tOutB + 4;
        const chinDisp = deformedChinV - effRestChinV;
        if (v <= deformedChinV) {
          if (hasZBulge && hx < 1.05 && vDist < puckerBotBand) {
            srcU += uFromPiv * zBulgePinch * 1.08 * (hx * 1.35 - 0.42) * bell(LUT_SIN_BELL, vDist * invPuckerBotBand) * (1 - hx * 0.25);
          }
          const bodySpan = deformedChinV - outerBotEdge;
          const tBody = bodySpan > 0.5 ? vDist / bodySpan : 1;
          if (hasTmjRecess && effMandibleW > 0.05) {
            srcU += uFromPiv * jawTmjRecess * effMandibleW * 0.34 * bell(LUT_SIN_BELL, tBody);
          }
          srcV = tOutB + (effRestChinV - tOutB) * tBody;
          if (hasJawShear) srcU -= jawShearSlope * (v - srcV);
          if (hasMouthVolShading) {
            if (lipMentoShadowGain > 0.008 && hx < 0.82 && vDist < puckerBotBand125) {
              shade -= lipMentoShadowGain * bell(LUT_SIN_BELL, vDist * invPuckerBotBand125) * (1 - hx * 0.65);
            }
            if (lipWrapFalloffGain > 0.005 && hx > 0.35 && hx < 1.02 && vDist < puckerBotBand) {
              const cz = (hx - 0.35) * inv067; shade -= lipWrapFalloffGain * cz * cz * (1 - vDist * invPuckerBotBand);
            }
          }
          if (hasPressOrLabioBody && hx < 0.72 && tBody > 0.22 && tBody < 0.88) {
            shade += (0.028 * mentPadDrive - (openMentDrive > 0.02 && tBody > 0.56 ? 0.014 * openMentDrive : 0)) * bell(LUT_SIN_BELL, (tBody - 0.22) * inv066) * (1 - hx * 0.75);
          }
          if (openShadow042 > 0 && effectiveOpenness > 0.18 && tBody > 0.72 && effMandibleW > 0.15) {
            shade -= openShadow042 * ((tBody - 0.72) * inv028) * effMandibleW;
          }
        } else if (submentalDist < submentalTaperSpan && submentalClothGuard > 0.001) {
          srcV = v - chinDisp * bell(LUT_COS_BELL, submentalDist * invSubmentalTaperSpan) * submentalClothGuard;
          if (hasJawShear) srcU -= jawShearSlope * (v - srcV);
          if (openShadow055 > 0 && effectiveOpenness > 0.18 && effMandibleW > 0.15) {
            shade -= openShadow055 * (1 - smoothstep(0, submentalTaperSpan * 0.85, submentalDist)) * effMandibleW * submentalClothGuard * submentalAlphaScale;
          }
        }
      }

      if (hasOpenOrLaughCorner && hx > 0.78 && hx < 1.18 && absV < mouthW20) {
        const cf = 1 - Math.abs(hx - 0.98) * inv020;
        if (cf > 0) shade -= 0.145 * vol3DGain * Math.max(Math.min(1, effectiveOpenness * 1.12), laughStrength * 0.72) * cf * (1 - absV * invMouthW20);
      }
      if (hasPuckerCorner && hx > 0.60 && hx < 1.16 && absV < lipBandHalfV) {
        const pe = 1 - Math.abs(hx - 0.88) * inv028;
        if (pe > 0) shade -= 0.128 * vol3DGain * puckerRollGain * pe * (1 - absV * invMouthW20);
      }
      if (hasPressCorner && hx < 0.94 && absV < 2.8) {
        shade -= 0.16 * pressFactor * (1 - absV * invRim28) * (1 - hx * 0.55);
      }

      let cheekDispU = 0, cheekDispV = 0, cheekShade = 0;
      let cheekColorGuard = submentalDist > 0 ? submentalClothGuard * submentalAlphaScale : 1;
      if (hasCheekActive && cheekColorGuard > 0.001) {
        const rawGu = (u + cheekHalfW) * invCheekSpanU;
        const rawGv = (v + cheekTopReach) * invCheekSpanV;
        const gu = rawGu < 0 ? 0 : rawGu > maxCellX ? maxCellX : rawGu;
        const gv = rawGv < 0 ? 0 : rawGv > maxCellY ? maxCellY : rawGv;
        const gx0 = gu | 0, gy0 = gv | 0;
        const tx = gu - gx0, ty = gv - gy0;
        const omTx = 1 - tx, omTy = 1 - ty;
        const v00 = gy0 * CHEEK_GRID_STRIDE + gx0;
        const v10 = v00 + 1, v01 = v00 + CHEEK_GRID_STRIDE, v11 = v01 + 1;
        const w00 = omTx * omTy, w10 = tx * omTy, w01 = omTx * ty, w11 = tx * ty;
        cheekDispU = cheekVertDispU[v00] * w00 + cheekVertDispU[v10] * w10 + cheekVertDispU[v01] * w01 + cheekVertDispU[v11] * w11;
        cheekDispV = cheekVertDispV[v00] * w00 + cheekVertDispV[v10] * w10 + cheekVertDispV[v01] * w01 + cheekVertDispV[v11] * w11;
        cheekShade = cheekVertShade[v00] * w00 + cheekVertShade[v10] * w10 + cheekVertShade[v01] * w01 + cheekVertShade[v11] * w11;
        const cheekLatNorm = absU * invCheekHalfW;
        if (cheekLatNorm > 0.7 && (cheekDispU !== 0 || cheekDispV !== 0 || cheekShade !== 0)) {
          const gxC = roiX + px < 0 ? 0 : roiX + px >= width ? width - 1 : roiX + px;
          const gyC = gy < 0 ? 0 : gy >= height ? height - 1 : gy;
          const oIdx = (gyC * width + gxC) * 4;
          const r0 = u < 0 ? p.cheekRefL0 : p.cheekRefR0;
          const r1 = u < 0 ? p.cheekRefL1 : p.cheekRefR1;
          const r2 = u < 0 ? p.cheekRefL2 : p.cheekRefR2;
          const colDiff = Math.abs(sourcePixels[oIdx] - r0) + Math.abs(sourcePixels[oIdx + 1] - r1) + Math.abs(sourcePixels[oIdx + 2] - r2);
          cheekColorGuard *= 1 - smoothstep(0.7, 0.96, cheekLatNorm) * smoothstep(135, 275, colDiff);
        }
        if (hx < 1.18 && cheekColorGuard > 0.001) {
          const lipBandTop = topEdge - lipCheekMarginTop;
          const lipBandBot = botEdge + lipCheekMarginBot;
          if (v > lipBandTop && v < lipBandBot) {
            const edgeU = hx <= 0.86 ? 1 : 1 - smoothstep(0.86, 1.18, hx);
            const minDistP = v - lipBandTop < lipBandBot - v ? v - lipBandTop : lipBandBot - v;
            cheekColorGuard *= 1 - edgeU * smoothstep(0, lipCheekFeatherV, minDistP);
          }
        }
      }

      let finalSrcU = srcU - cheekDispU * cheekColorGuard;
      let finalSrcV = srcV - cheekDispV * cheekColorGuard;
      shade += cheekShade * cheekColorGuard;

      if (hasSpeechCreases && cheekColorGuard > 0.001 && !(hx < 1.05 && v > outerTopEdge - 1 && v < outerBotEdge + 1)) {
        const isL = u < 0;
        shade += samplePerioralCreaseShade(
          absU * invMouthWidth,
          v * invMouthWidth,
          p.creaseNasoDrive + (isL ? p.microNasoDriveL : p.microNasoDriveR) * 2.2,
          p.creaseCornerDrive + (isL ? p.microDimpleL : p.microDimpleR) * 0.8,
          p.creaseMalarDrive + (isL ? p.microCheekL : p.microCheekR) * 0.5,
          cheekColorGuard,
          isL ? p.nasoPathL : p.nasoPathR,
          p.nasoWidthMul ?? 1
        );
      }

      if (chinProt01 > 0.002) {
        const keepW = 1 - chinProt01;
        finalSrcU = u + (finalSrcU - u) * keepW;
        finalSrcV = v + (finalSrcV - v) * keepW;
        shade = 1 + (shade - 1) * keepW;
      }

      if (hasLip3d && hx < 1) {
        const k3d = lip3dBaseK * (1 - hx * hx) * (1 - chinProt01);
        if (k3d > 0.002) {
          const upH = topEdge - outerTopEdge;
          const lowH = outerBotEdge - botEdge;
          if (upH > 0.5 && v >= outerTopEdge && v <= topEdge) {
            const t = (topEdge - v) / upH;
            shade -= k3d * (0.085 * bell(LUT_SIN_BELL, t) + (t < 0.32 ? 0.115 * (1 - t * 3.125) * (0.4 + 0.6 * hx) : 0));
          } else if (lowH > 0.5 && v >= botEdge && v <= outerBotEdge) {
            const g = ((v - botEdge) / lowH - 0.48) * 4.1666667;
            shade += k3d * lip3dLowMul * Math.exp(-g * g);
          } else if (lowH > 0.5 && v > outerBotEdge && v < outerBotEdge + lowH * 0.75) {
            shade -= k3d * 0.105 * bell(LUT_SIN_BELL, (v - outerBotEdge) / (lowH * 0.75));
          }
        }
      }

      const dU = finalSrcU - u;
      const dV = finalSrcV - v;
      if (dU > negSkipDiff && dU < skipDiff && dV > negSkipDiff && dV < skipDiff && shade > 0.997 && shade < 1.003) continue;

      const srcX = mouthCenterX + finalSrcU * cosT - finalSrcV * sinT;
      const srcY = mouthCenterY + finalSrcU * sinT + finalSrcV * cosT;

      if (!fastBilinear && hx <= 1.04 && v >= topEdge - lipRimBandPx && v <= botEdge + lipRimBandPx) {
        sampleCrispBicubicInto(sourcePixels, width, height, srcX, srcY, _rgbScratch, mouthAntiRingTol);
        const sxLip = srcX < 0 ? 0 : srcX > srcClampMaxX ? srcClampMaxX : srcX;
        const syLip = srcY < 0 ? 0 : srcY > srcClampMaxY ? srcClampMaxY : srcY;
        const lipAIdx = ((syLip | 0) * width + (sxLip | 0)) * 4 + 3;
        out[idx] = _rgbScratch[0] * shade;
        out[idx + 1] = _rgbScratch[1] * shade;
        out[idx + 2] = _rgbScratch[2] * shade;
        out[idx + 3] = (sourcePixels[lipAIdx] * submentalAlphaScale + 0.5) | 0;
      } else {
        const sx = srcX < 0 ? 0 : srcX > srcClampMaxX ? srcClampMaxX : srcX;
        const sy = srcY < 0 ? 0 : srcY > srcClampMaxY ? srcClampMaxY : srcY;
        const bx0 = sx | 0, by0 = sy | 0;
        const bfx = sx - bx0, bfy = sy - by0;
        const bomx = 1 - bfx, bomy = 1 - bfy;
        const bw00 = bomx * bomy, bw10 = bfx * bomy, bw01 = bomx * bfy, bw11 = bfx * bfy;
        const bi00 = by0 * srcStride + bx0 * 4;
        const bi10 = bi00 + 4, bi01 = bi00 + srcStride, bi11 = bi01 + 4;
        const ba00 = sourcePixels[bi00 + 3], ba10 = sourcePixels[bi10 + 3], ba01 = sourcePixels[bi01 + 3], ba11 = sourcePixels[bi11 + 3];
        if ((ba00 & ba10 & ba01 & ba11) === 255) {
          let r = ((sourcePixels[bi00] * bw00 + sourcePixels[bi10] * bw10 + sourcePixels[bi01] * bw01 + sourcePixels[bi11] * bw11) * shade + 0.5) | 0;
          let g = ((sourcePixels[bi00 + 1] * bw00 + sourcePixels[bi10 + 1] * bw10 + sourcePixels[bi01 + 1] * bw01 + sourcePixels[bi11 + 1] * bw11) * shade + 0.5) | 0;
          let b = ((sourcePixels[bi00 + 2] * bw00 + sourcePixels[bi10 + 2] * bw10 + sourcePixels[bi01 + 2] * bw01 + sourcePixels[bi11 + 2] * bw11) * shade + 0.5) | 0;
          if (r > 255) r = 255; else if (r < 0) r = 0;
          if (g > 255) g = 255; else if (g < 0) g = 0;
          if (b > 255) b = 255; else if (b < 0) b = 0;
          if (submentalAlphaScale === 1) {
            outImageU32[pxFlat] = IS_LITTLE_ENDIAN ? (0xff000000 | (b << 16) | (g << 8) | r) : ((r << 24) | (g << 16) | (b << 8) | 0xff);
          } else {
            out[idx] = r;
            out[idx + 1] = g;
            out[idx + 2] = b;
            out[idx + 3] = (255 * submentalAlphaScale + 0.5) | 0;
          }
        } else {
          const wba00 = ba00 * bw00, wba10 = ba10 * bw10, wba01 = ba01 * bw01, wba11 = ba11 * bw11;
          const srcA = wba00 + wba10 + wba01 + wba11;
          if (srcA <= 0.5) {
            outImageU32[pxFlat] = 0;
          } else {
            const sc = shade / srcA;
            out[idx] = (sourcePixels[bi00] * wba00 + sourcePixels[bi10] * wba10 + sourcePixels[bi01] * wba01 + sourcePixels[bi11] * wba11) * sc;
            out[idx + 1] = (sourcePixels[bi00 + 1] * wba00 + sourcePixels[bi10 + 1] * wba10 + sourcePixels[bi01 + 1] * wba01 + sourcePixels[bi11 + 1] * wba11) * sc;
            out[idx + 2] = (sourcePixels[bi00 + 2] * wba00 + sourcePixels[bi10 + 2] * wba10 + sourcePixels[bi01 + 2] * wba01 + sourcePixels[bi11 + 2] * wba11) * sc;
            out[idx + 3] = (srcA * submentalAlphaScale + 0.5) | 0;
          }
        }
      }
    }
  }
}

export function warpMouthPixels(p: MouthWarpParams): void {
  const skip = p.skipDiffPx !== undefined && p.skipDiffPx > 0 ? p.skipDiffPx : 0.045;
  _activeSkipDiffPx = skip;
  _activeNegSkipDiffPx = -skip;
  _activeFastBilinear = p.fastBilinear === true;
  const levelTol = p.levelTolSin !== undefined && p.levelTolSin > 1e-4 ? p.levelTolSin : 1e-4;
  if (p.liveRingBins === null && Math.abs(p.sinT) < levelTol && Math.abs(p.cosT - 1) < (levelTol > 1e-4 ? levelTol * levelTol + 1e-4 : 1e-4)) {
    warpMouthLevel(p);
  } else {
    warpMouthRotated(p);
  }
}
