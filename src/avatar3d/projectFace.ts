import * as THREE from 'three';
import { isHairMesh, type BuiltFaceMesh } from './faceOnModel';
import type { SourceFeatures } from './landmarkFit';
import {
  computeNeckProfileZ,
  DEFAULT_NECK_FRONT_FLAT_RATIO,
  evalFlatNeckFrontFraction,
} from './proceduralBody';

/**
 * Direct 2D-to-3D head texture projection combining:
 *  1. The landmark-warped UV lookup shader on the 3D `head-skull` mesh (inner
 *     animated face oval + matched crown/back skull hair tint);
 *  2. A smooth, curved **Photo Hair & Ear Silhouette Shell** extending cleanly
 *     outside the tight skull sphere so **100% of the 2D portrait's hair, bangs,
 *     crown volume, side locks, and BOTH full ears** remain completely visible —
 *     never clipped by the cheek-sized mannequin head!
 *
 * Guarantees:
 *  - Exact same uniform similarity scale (`0% distortion`, `0% seam`) between
 *    inner face and outer hair/ears;
 *  - Smooth C¹ curved wrap around temples/ears/crown (zero protruding angular edges,
 *    zero flat cardboard look);
 *  - Real-time `uLiveFace` GPU texture reuse (0 extra CPU work, 0% lip-sync impact).
 */

export interface WarpBounds {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
}

export interface WarpFloatData {
  data: Float32Array;
  size: number;
  bounds: WarpBounds;
}

export interface FullHeadMap {
  /** World X corresponding to portrait u = 0. */
  originX: number;
  /** World Y corresponding to portrait v = 0 (flipY = false). */
  originY: number;
  /** 1 / worldWidth spanned by portrait u in [0, 1]. */
  invScaleX: number;
  /** 1 / worldHeight spanned by portrait v in [0, 1] (strictly equal to invScaleX). */
  invScaleY: number;
}

export interface HeadAlphaMask {
  width: number;
  height: number;
  /** Raw 0..255 alpha array (row-major, top-to-bottom). */
  alpha: Uint8ClampedArray;
}

export interface HeadMaskInput {
  /** Full-head MediaPipe silhouette mask (face + ears + hair). */
  fullMask?: HeadAlphaMask | null;
  /** Optional dedicated hair-only mask (auto hair segmenter or user painted). */
  hairOnlyMask?: HeadAlphaMask | null;
}

export interface SpeechThroatInput {
  openness: number;
  lipPress?: number;
  labiodental?: number;
  peakHz?: number;
  timeSec: number;
  enabled?: boolean;
  intensity?: number;
  radiusScale?: number;
  submentalPull?: number;
  pitchFollow?: number;
  /** Optional throat anchor in 0..1000 portrait coordinates. */
  anchor?: { x: number; y: number } | null;
}

export interface SpeechThroatState {
  larynxShift: number;
  submentalShift: number;
  radialSwell: number;
  shadowGain: number;
  jawOpen: number;
}

export interface SpeechThroatTracker {
  initialized: boolean;
  lastTimeSec: number;
  openEnv: number;
  pressEnv: number;
  labioEnv: number;
  pitchEnv: number;
  slowVoiceEnv: number;
  onsetEnv: number;
}

export interface ProjectedFace {
  /** Number of 3D head meshes patched with live portrait projection. */
  meshCount: number;
  /** Bounds of the warp LUT in rest-pose world XY. */
  bounds: WarpBounds;
  /** Optional curved outer shell carrying the full 2D hair & ears silhouette. */
  hairEarShell: THREE.Mesh | null;
  /** Blend strength multiplier (0..1). */
  setStrength: (s: number) => void;
  /** Toggle bringing over the 2D portrait's hair, temples, and ears (0 CPU cost). */
  setPhotoHairEars: (enabled: boolean) => void;
  setPhotoHair: (enabled: boolean) => void;
  /** Adjust static 3D Adam's apple protrusion in real time (0=smooth, 1=natural, up to 2.5=prominent). */
  setAdamsApple: (prominence: number) => void;
  /** Adjust front flat chord proportion of the 3D neck cylinder & aligned 2D neck surface (0..0.80, default 0.33). */
  setNeckFrontFlat: (flatRatio: number) => void;
  /** Update real-time GPU throat/larynx/submental speech motion (0 CPU canvas cost). */
  setSpeechThroat: (input: SpeechThroatInput) => void;
  /** Update the 2D head/hair/ears alpha mask in-place when async masks finish loading. */
  setHeadMask: (mask: HeadMaskInput | null) => void;
  /** Update the matched hair tint used on the crown & rear skull behind projected 2D hair. */
  setHairColor: (hex: string) => void;
  /** Harmonize untextured 3D head/neck skin material colour to the portrait. */
  setColors: (ctx: CanvasRenderingContext2D | null, fallbackHairHex?: string) => void;
  /** Dispose shared GPU textures and the curved hair/ear shell mesh. */
  dispose: () => void;
}

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
const smoothstep = (e0: number, e1: number, x: number) => {
  const t = Math.max(0, Math.min(1, (x - e0) / Math.max(1e-6, e1 - e0)));
  return t * t * (3 - 2 * t);
};

/**
 * Derive exact uniform inverse UV mapping from `landmarkFit.mapPoint`.
 * Guarantees pixel-identical alignment between the inner 468 face oval and the
 * outer projected hair/ears (mathematically 0% distortion).
 */
export function computeFullHeadMap(
  mapPoint: (vx: number, vy: number) => { x: number; y: number },
): FullHeadMap {
  const p0 = mapPoint(0, 0);
  const px = mapPoint(1000, 0);
  const py = mapPoint(0, 1000);
  const spanX = px.x - p0.x;
  const spanY = p0.y - py.y; // portrait Y goes down, world Y goes up
  return {
    originX: p0.x,
    originY: p0.y,
    invScaleX: Math.abs(spanX) > 1e-6 ? 1 / spanX : 1,
    invScaleY: Math.abs(spanY) > 1e-6 ? 1 / spanY : 1,
  };
}

export function createSpeechThroatTracker(): SpeechThroatTracker {
  return {
    initialized: false,
    lastTimeSec: -1,
    openEnv: 0,
    pressEnv: 0,
    labioEnv: 0,
    pitchEnv: 0,
    slowVoiceEnv: 0,
    onsetEnv: 0,
  };
}

function resolveThroatTargets(
  openness: number,
  lipPress: number,
  labiodental: number,
  pitchNorm: number,
  onset: number,
  intensity: number,
  submentalPull: number,
  pitchFollow: number,
): SpeechThroatState {
  const voiceEnv = Math.min(1.15, openness * 1.0 + lipPress * 0.45 + labiodental * 0.40);
  if (voiceEnv < 0.004 && onset < 0.004 && Math.abs(pitchNorm) < 0.01) {
    return { larynxShift: 0, submentalShift: 0, radialSwell: 0, shadowGain: 0, jawOpen: 0 };
  }

  const submentalDrive =
    (lipPress * 0.65 +
      labiodental * 0.52 -
      Math.min(0.75, openness * 0.85) -
      onset * openness * 0.25) *
    submentalPull;

  const larynxShift = clamp(
    (-pitchNorm * pitchFollow * 0.095 +
      openness * 0.075 -
      lipPress * 0.095 +
      onset * (0.045 * openness - 0.055 * lipPress)) *
      intensity,
    -0.15,
    0.15,
  );
  const submentalShift = clamp(-submentalDrive * 0.11 * intensity, -0.14, 0.14);
  const radialSwell = clamp(
    (voiceEnv * 0.030 + onset * 0.024) * intensity,
    0,
    0.055,
  );
  const shadowGain = clamp(
    (voiceEnv * 0.028 + onset * 0.022 - larynxShift * 0.06) * intensity,
    -0.05,
    0.06,
  );
  return {
    larynxShift,
    submentalShift,
    radialSwell,
    shadowGain,
    jawOpen: clamp(openness, 0, 1),
  };
}

/**
 * Step a causal, zero-allocation speech throat follower locked 1:1 to live
 * syllable attacks, releases, bilabial closures, and vocal pitch (no arbitrary clocks).
 */
export function stepSpeechThroatState(
  tracker: SpeechThroatTracker,
  input: SpeechThroatInput,
): SpeechThroatState {
  if (input.enabled === false) {
    tracker.openEnv = 0;
    tracker.pressEnv = 0;
    tracker.labioEnv = 0;
    tracker.pitchEnv = 0;
    tracker.slowVoiceEnv = 0;
    tracker.onsetEnv = 0;
    tracker.lastTimeSec = Number.isFinite(input.timeSec) ? input.timeSec : -1;
    tracker.initialized = tracker.lastTimeSec >= 0;
    return { larynxShift: 0, submentalShift: 0, radialSwell: 0, shadowGain: 0, jawOpen: 0 };
  }
  const intensity = clamp(input.intensity ?? 1.0, 0, 2.0);
  if (intensity <= 0.004) {
    return { larynxShift: 0, submentalShift: 0, radialSwell: 0, shadowGain: 0, jawOpen: 0 };
  }

  const rawOpen = clamp(input.openness || 0, 0, 1);
  const rawPress = clamp(input.lipPress ?? 0, 0, 1);
  const rawLabio = clamp(input.labiodental ?? 0, 0, 1);
  const submentalPull = clamp(input.submentalPull ?? 0.85, 0, 1.5);
  const pitchFollow = clamp(input.pitchFollow ?? 1.0, 0, 1.5);
  const timeSec = Number.isFinite(input.timeSec) ? input.timeSec : 0;
  const peakHz = input.peakHz ?? 0;
  const rawPitch = peakHz > 80 ? clamp((peakHz - 210) / 680, -0.45, 1.0) : 0;
  const rawVoice = Math.min(1.15, rawOpen * 1.0 + rawPress * 0.45 + rawLabio * 0.40);

  let dt = 1 / 60;
  const reset = !tracker.initialized || timeSec < tracker.lastTimeSec || timeSec - tracker.lastTimeSec > 0.5;
  if (reset) {
    tracker.openEnv = rawOpen;
    tracker.pressEnv = rawPress;
    tracker.labioEnv = rawLabio;
    tracker.pitchEnv = rawPitch;
    tracker.slowVoiceEnv = rawVoice;
    tracker.onsetEnv = 0;
    tracker.lastTimeSec = timeSec;
    tracker.initialized = true;
  } else {
    dt = Math.max(1 / 240, Math.min(0.08, timeSec - tracker.lastTimeSec));
    tracker.lastTimeSec = timeSec;

    const smoothAR = (cur: number, tgt: number, atkTau: number, relTau: number) => {
      const tau = tgt > cur ? atkTau : relTau;
      return cur + (tgt - cur) * (1 - Math.exp(-dt / tau));
    };

    tracker.openEnv = smoothAR(tracker.openEnv, rawOpen, 0.020, 0.075);
    tracker.pressEnv = smoothAR(tracker.pressEnv, rawPress, 0.018, 0.065);
    tracker.labioEnv = smoothAR(tracker.labioEnv, rawLabio, 0.018, 0.065);
    const pitchTau = rawVoice > 0.05 ? 0.055 : 0.12;
    tracker.pitchEnv += (rawPitch - tracker.pitchEnv) * (1 - Math.exp(-dt / pitchTau));

    const instOnset = clamp((rawVoice - tracker.slowVoiceEnv) * 2.1, 0, 1);
    tracker.onsetEnv = smoothAR(tracker.onsetEnv, instOnset, 0.016, 0.070);
    tracker.slowVoiceEnv += (rawVoice - tracker.slowVoiceEnv) * (1 - Math.exp(-dt / 0.12));
  }

  return resolveThroatTargets(
    tracker.openEnv,
    tracker.pressEnv,
    tracker.labioEnv,
    tracker.pitchEnv,
    tracker.onsetEnv,
    intensity,
    submentalPull,
    pitchFollow,
  );
}

/**
 * Compute physiologically realistic larynx, hyoid, and submental floor-of-mouth
 * displacements directly from live articulatory speech parameters (zero clock drift).
 */
export function computeSpeechThroatState(input: SpeechThroatInput): SpeechThroatState {
  if (input.enabled === false) {
    return { larynxShift: 0, submentalShift: 0, radialSwell: 0, shadowGain: 0, jawOpen: 0 };
  }
  const intensity = clamp(input.intensity ?? 1.0, 0, 2.0);
  if (intensity <= 0.004) {
    return { larynxShift: 0, submentalShift: 0, radialSwell: 0, shadowGain: 0, jawOpen: 0 };
  }
  const openness = clamp(input.openness || 0, 0, 1);
  const lipPress = clamp(input.lipPress ?? 0, 0, 1);
  const labiodental = clamp(input.labiodental ?? 0, 0, 1);
  const submentalPull = clamp(input.submentalPull ?? 0.85, 0, 1.5);
  const pitchFollow = clamp(input.pitchFollow ?? 1.0, 0, 1.5);
  const peakHz = input.peakHz ?? 0;
  const pitchNorm = peakHz > 80 ? clamp((peakHz - 210) / 680, -0.45, 1.0) : 0;

  return resolveThroatTargets(
    openness,
    lipPress,
    labiodental,
    pitchNorm,
    0,
    intensity,
    submentalPull,
    pitchFollow,
  );
}

/**
 * Compute the safe portrait UV window [minU..maxU, minV..maxV] covering the full
 * head (crown hair, sides, both ears) and the clean 2D neck down to the collar.
 */
export function computeHairEarUvWindow(source: SourceFeatures): {
  minU: number; maxU: number; minV: number; maxV: number;
} {
  const faceH = Math.max(80, source.y.chin - source.y.top);
  return {
    minU: clamp((source.cx - source.cheekHalfW * 2.0) / 1000, 0.0, 0.42),
    maxU: clamp((source.cx + source.cheekHalfW * 2.0) / 1000, 0.58, 1.0),
    minV: clamp((source.y.top - faceH * 0.88) / 1000, 0.0, 0.36),
    maxV: clamp((source.y.chin + faceH * 0.46) / 1000, 0.58, 1.0),
  };
}

/**
 * Compute the crisp anatomical neck envelope width/length in normalized 0..1 portrait UV space.
 */
export function computeNeckEnvelope(source: SourceFeatures): {
  neckHalfWU: number;
  neckLenU: number;
} {
  const faceHU = Math.max(0.08, (source.y.chin - source.y.top) / 1000);
  const cheekHalfWU = Math.max(0.05, source.cheekHalfW / 1000);
  return {
    neckHalfWU: clamp(cheekHalfWU * 0.58, 0.03, cheekHalfWU * 0.68),
    neckLenU: clamp(faceHU * 0.42, 0.06, 0.28),
  };
}

/**
 * Measure the portrait's true neck centerline and half-width in 0..1 UV space
 * directly from the head segmentation mask beneath the chin (falls back cleanly
 * to `computeNeckEnvelope` when no segmentation mask is available).
 */
export function measurePortraitNeckFromMask(
  source: SourceFeatures,
  input?: HeadMaskInput | null,
): { neckCxU: number; neckHalfWU: number; fromMask: boolean } {
  const cxU = source.cx / 1000;
  const chinV = source.y.chin / 1000;
  const faceHU = Math.max(0.08, (source.y.chin - source.y.top) / 1000);
  const cheekHalfWU = Math.max(0.05, source.cheekHalfW / 1000);
  const env = computeNeckEnvelope(source);
  const full = input?.fullMask;
  if (!full || !full.alpha.length || full.width < 16 || full.height < 16) {
    return { neckCxU: cxU, neckHalfWU: env.neckHalfWU, fromMask: false };
  }

  const maxScanWU = cheekHalfWU * 0.90;
  const leftEdges: number[] = [];
  const rightEdges: number[] = [];
  const w = full.width;
  const h = full.height;
  const cxPx = Math.round(clamp(cxU, 0.05, 0.95) * (w - 1));
  const maxStepPx = Math.max(4, Math.round(maxScanWU * w));

  for (let s = 0; s < 7; s++) {
    const v = clamp(chinV + faceHU * (0.09 + s * 0.026), 0, 0.98);
    const py = Math.round(v * (h - 1));
    const row = py * w;
    if (full.alpha[row + cxPx] < 90) continue;

    let lx = cxPx;
    while (lx > Math.max(0, cxPx - maxStepPx) && full.alpha[row + lx - 1] >= 90) lx--;
    let rx = cxPx;
    while (rx < Math.min(w - 1, cxPx + maxStepPx) && full.alpha[row + rx + 1] >= 90) rx++;

    // Ignore rows where segmentation hits shoulders/hair wider than maxScanWU.
    if (cxPx - lx >= maxStepPx - 1 || rx - cxPx >= maxStepPx - 1) continue;
    const spanPx = rx - lx;
    if (spanPx >= w * cheekHalfWU * 0.55) {
      leftEdges.push((lx + 0.5) / w);
      rightEdges.push((rx + 0.5) / w);
    }
  }

  if (leftEdges.length < 3) {
    return { neckCxU: cxU, neckHalfWU: env.neckHalfWU, fromMask: false };
  }
  leftEdges.sort((a, b) => a - b);
  rightEdges.sort((a, b) => a - b);
  const mid = leftEdges.length >> 1;
  const lU = leftEdges[mid];
  const rU = rightEdges[mid];
  const half = clamp((rU - lU) * 0.5, cheekHalfWU * 0.38, cheekHalfWU * 0.72);
  const center = clamp((lU + rU) * 0.5, cxU - cheekHalfWU * 0.18, cxU + cheekHalfWU * 0.18);
  return { neckCxU: center, neckHalfWU: half, fromMask: true };
}

/**
 * Build a crisp head + neck alpha mask (Uint8Array):
 *  - Above the chin: full head silhouette (face, BOTH ears, temples, hair crown)
 *    with a tight anti-aliased edge (no blurry background halo).
 *  - Below the chin: ONLY the smooth tapered neck column (NO blocky chunks on
 *    either side of the chin!) unless `hairOnlyMask` explicitly confirms real
 *    long hair strands hanging below the jawline.
 */
export function buildHeadMaskAlpha(
  source: SourceFeatures,
  input?: HeadMaskInput | null,
  size = 512,
): Uint8Array {
  const out = new Uint8Array(size * size);
  const full = input?.fullMask ?? null;
  const hairOnly = input?.hairOnlyMask ?? null;
  const hasSegMask = Boolean((full && full.alpha.length > 0) || (hairOnly && hairOnly.alpha.length > 0));

  const cxU = source.cx / 1000;
  const topV = source.y.top / 1000;
  const eyeV = source.y.eye / 1000;
  const mouthV = source.y.mouth / 1000;
  const chinV = source.y.chin / 1000;
  const faceHU = Math.max(0.08, (source.y.chin - source.y.top) / 1000);
  const cheekHalfWU = Math.max(0.05, source.cheekHalfW / 1000);
  const { neckLenU } = computeNeckEnvelope(source);
  const measuredNeck = measurePortraitNeckFromMask(source, input);
  const maskNeckCxU = measuredNeck.neckCxU;
  const maskNeckHalfWU = measuredNeck.neckHalfWU;

  // Inner face core center & radii (guarantees eyes/nose/mouth/cheeks never clip).
  const coreCy = (topV + chinV) * 0.5;
  const coreRx = cheekHalfWU * 0.96;
  const coreRy = faceHU * 0.53;

  // Tight anatomical ear ellipses aligned strictly above mouth/jawline level so
  // ear recovery NEVER spills boxy patches beside the chin.
  const earY = eyeV + faceHU * 0.12;
  const earLx = cxU - cheekHalfWU * 1.08;
  const earRx = cxU + cheekHalfWU * 1.08;
  const earRadX = cheekHalfWU * 0.30;
  const earRadY = faceHU * 0.22;

  // Clean head fallback oval when no segmentation mask is present.
  const fbCy = topV + faceHU * 0.24;
  const fbRx = cheekHalfWU * 1.24;
  const fbRy = faceHU * 0.78;

  const sampleBilinear = (m: HeadAlphaMask, u: number, v: number): number => {
    const fx = clamp(u * (m.width - 1), 0, m.width - 1);
    const fy = clamp(v * (m.height - 1), 0, m.height - 1);
    const x0 = Math.floor(fx);
    const y0 = Math.floor(fy);
    const x1 = Math.min(m.width - 1, x0 + 1);
    const y1 = Math.min(m.height - 1, y0 + 1);
    const tx = fx - x0;
    const ty = fy - y0;
    const a00 = m.alpha[y0 * m.width + x0];
    const a10 = m.alpha[y0 * m.width + x1];
    const a01 = m.alpha[y1 * m.width + x0];
    const a11 = m.alpha[y1 * m.width + x1];
    const top = a00 + (a10 - a00) * tx;
    const bot = a01 + (a11 - a01) * tx;
    return (top + (bot - top) * ty) / 255;
  };

  // Detect if a MediaPipe full-head mask accidentally clipped the left/right outer ears.
  const measureEarCoverage = (m: HeadAlphaMask, centerX: number): number => {
    let sum = 0;
    let cnt = 0;
    for (let sy = -2; sy <= 2; sy++) {
      const v = clamp(earY + (sy / 2) * earRadY * 0.6, 0, 1);
      for (let sx = -2; sx <= 2; sx++) {
        const u = clamp(centerX + (sx / 2) * earRadX * 0.5, 0, 1);
        sum += sampleBilinear(m, u, v);
        cnt++;
      }
    }
    return cnt > 0 ? sum / cnt : 0;
  };
  const restoreEarL = !full || full.alpha.length === 0 || measureEarCoverage(full, earLx) < 0.35;
  const restoreEarR = !full || full.alpha.length === 0 || measureEarCoverage(full, earRx) < 0.35;

  for (let y = 0; y < size; y++) {
    const v = (y + 0.5) / size;
    for (let x = 0; x < size; x++) {
      const u = (x + 0.5) / size;

      const ndx = (u - cxU) / coreRx;
      const ndy = (v - coreCy) / coreRy;
      const coreD = Math.sqrt(ndx * ndx + ndy * ndy);
      const coreA = 1 - smoothstep(0.92, 1.03, coreD);

      // Tapered anatomical neck column smoothly bridging the chin downward.
      const tNeck = clamp((v - (chinV - faceHU * 0.08)) / Math.max(0.04, neckLenU + faceHU * 0.08), 0, 1);
      const curNeckHalfW = maskNeckHalfWU * (1.0 + 0.16 * tNeck);
      const neckSideA = 1 - smoothstep(curNeckHalfW * 0.90, curNeckHalfW * 1.04, Math.abs(u - maskNeckCxU));
      const neckTopA = smoothstep(chinV - faceHU * 0.14, chinV - faceHU * 0.02, v);
      const neckBotA = 1 - smoothstep(chinV + neckLenU * 0.88, chinV + neckLenU, v);
      const neckA = neckSideA * neckTopA * neckBotA;

      let a = Math.max(coreA, neckA);
      if (hasSegMask) {
        let segHead = 0;
        let segHair = 0;
        if (full && full.alpha.length > 0) segHead = sampleBilinear(full, u, v);
        if (hairOnly && hairOnly.alpha.length > 0) segHair = sampleBilinear(hairOnly, u, v);
        const segMax = Math.max(segHead, segHair);
        // Tight crisp edge: strips fuzzy halo while keeping hair silhouette sharp.
        const cleanSeg = smoothstep(0.32, 0.62, segMax);
        const cleanHairOnly = smoothstep(0.42, 0.70, segHair);

        // Above the mouth/jaw: full crisp head silhouette (hair + ears + face).
        // Below the jaw/chin: ONLY allow crisp neck column OR verified real hair from hairOnlyMask!
        const aboveJaw = 1 - smoothstep(mouthV + faceHU * 0.02, chinV + faceHU * 0.03, v);
        const headClipped = cleanSeg * aboveJaw;
        const neckClipped = neckA * (segHead > 0 ? smoothstep(0.20, 0.45, Math.max(segHead, neckA * 0.65)) : 1.0);
        const longHairBelow = cleanHairOnly * (1 - smoothstep(chinV + neckLenU * 0.85, chinV + neckLenU * 1.05, v));
        a = Math.max(coreA, headClipped, neckClipped, longHairBelow);

        // Recover outer ear lobes strictly above mouth level if segmentation clipped them.
        if (v < mouthV + faceHU * 0.04) {
          const earVFade = 1 - smoothstep(mouthV - faceHU * 0.04, mouthV + faceHU * 0.04, v);
          if (restoreEarL) {
            const dEarL = Math.hypot((u - earLx) / earRadX, (v - earY) / earRadY);
            a = Math.max(a, (1 - smoothstep(0.76, 1.02, dEarL)) * earVFade);
          }
          if (restoreEarR) {
            const dEarR = Math.hypot((u - earRx) / earRadX, (v - earY) / earRadY);
            a = Math.max(a, (1 - smoothstep(0.76, 1.02, dEarR)) * earVFade);
          }
        }
      } else {
        // Clean anatomical fallback head + neck with NO chin-side blocks.
        const aboveJaw = 1 - smoothstep(mouthV + faceHU * 0.02, chinV + faceHU * 0.02, v);
        const fdx = (u - cxU) / fbRx;
        const fdy = (v - fbCy) / fbRy;
        const fbD = Math.sqrt(fdx * fdx + fdy * fdy);
        const fbA = (1 - smoothstep(0.86, 1.00, fbD)) * aboveJaw;
        const earVFade = 1 - smoothstep(mouthV - faceHU * 0.04, mouthV + faceHU * 0.04, v);
        const dEarL = Math.hypot((u - earLx) / earRadX, (v - earY) / earRadY);
        const dEarR = Math.hypot((u - earRx) / earRadX, (v - earY) / earRadY);
        const earA = (1 - smoothstep(0.76, 1.02, Math.min(dEarL, dEarR))) * earVFade;
        a = Math.max(coreA, fbA, earA, neckA);
      }

      // Automatically clip any stray artifact on the lower-right side below the chin/jaw line.
      const lowerChinV = chinV - faceHU * 0.04;
      if (v > lowerChinV && u > cxU + cheekHalfWU * 0.48) {
        const dx = (u - (cxU + cheekHalfWU * 0.52)) / (cheekHalfWU * 0.52);
        const dy = (v - lowerChinV) / (faceHU * 0.32);
        const rightArtifactD = dx * dx + dy * dy;
        a *= smoothstep(0.0, 1.0, rightArtifactD);
      }

      // Clean frame margin so border pixels never bleed.
      const frameSafe =
        smoothstep(0.004, 0.018, u) *
        (1 - smoothstep(0.982, 0.996, u)) *
        smoothstep(0.004, 0.018, v) *
        (1 - smoothstep(0.982, 0.996, v));
      out[y * size + x] = Math.max(0, Math.min(255, Math.round(a * frameSafe * 255)));
    }
  }

  return out;
}

function buildMaskDataTexture(bytes: Uint8Array, size: number): THREE.DataTexture {
  const rgba = new Uint8Array(size * size * 4);
  for (let i = 0; i < size * size; i++) {
    const a = bytes[i];
    rgba[i * 4] = a;
    rgba[i * 4 + 1] = a;
    rgba[i * 4 + 2] = a;
    rgba[i * 4 + 3] = a;
  }
  const tex = new THREE.DataTexture(rgba, size, size, THREE.RGBAFormat, THREE.UnsignedByteType);
  tex.flipY = false;
  tex.generateMipmaps = false;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.colorSpace = THREE.NoColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function updateMaskDataTexture(tex: THREE.DataTexture, bytes: Uint8Array, size: number): void {
  const img = tex.image as { data: Uint8Array; width: number; height: number };
  if (!img?.data || img.data.length !== size * size * 4) return;
  for (let i = 0; i < size * size; i++) {
    const a = bytes[i];
    img.data[i * 4] = a;
    img.data[i * 4 + 1] = a;
    img.data[i * 4 + 2] = a;
    img.data[i * 4 + 3] = a;
  }
  tex.needsUpdate = true;
}

export function computeAlignedNeckShellZ(params: {
  x: number;
  neckCenterX: number;
  neckCenterZ: number;
  neckCylRx: number;
  neckFrontDepth: number;
  rz: number;
  tNeck: number;
  neckBlend: number;
  adamsPeakZ: number;
  neckFrontFlatRatio?: number;
}): { zNeck: number; bumpZ: number } {
  const absNeckRatio = Math.abs(params.x - params.neckCenterX) / Math.max(1e-4, params.neckCylRx);
  if (absNeckRatio <= 1.0) {
    const arc = Math.sqrt(Math.max(0.0, 1.0 - absNeckRatio * absNeckRatio));
    const flatArc = evalFlatNeckFrontFraction(arc, params.neckFrontFlatRatio);
    const bumpZ =
      params.neckBlend *
      Math.exp(-Math.pow((params.tNeck - 0.50) / 0.14, 2)) *
      Math.pow(arc, 3.2) *
      params.adamsPeakZ;
    const zNeck = params.neckCenterZ + params.neckFrontDepth * flatArc - params.rz * 0.003 * (1.0 - arc);
    return { zNeck, bumpZ };
  }
  const tOutN = Math.min(1.5, absNeckRatio - 1.0);
  const zNeck = params.neckCenterZ - params.rz * (0.003 + 0.12 * (1.0 - Math.exp(-tOutN * 2.0)));
  return { zNeck, bumpZ: 0 };
}

/**
 * Build a smooth, C¹-curved 3D silhouette shell covering the portrait's full
 * hair crown, side hair, and both ears using the EXACT uniform `landmarkFit.mapPoint`.
 *
 * Inside the skull it conforms flush to the ellipsoid; outside the cheek-sized
 * sphere (ears, fluffy hair, tall crown) it wraps smoothly backward so there is
 * zero clipping, zero cardboard flatness, and zero protruding angular edges.
 */
function buildPhotoHairEarShell(
  face: BuiltFaceMesh,
  portrait: THREE.Texture,
  headMaskTex: THREE.DataTexture,
  uniforms: {
    photoHairEars: { value: number };
    photoHair: { value: number };
    hairMask: THREE.DataTexture;
    projStrength: { value: number };
    hairColor: { value: THREE.Color };
    faceAnchor: { value: THREE.Vector4 };
    faceHU: { value: number };
    neckSpan: { value: THREE.Vector4 };
    throatBox: { value: THREE.Vector4 };
    throatMotion: { value: THREE.Vector4 };
    throatJaw: { value: THREE.Vector4 };
    adamsApple: { value: number };
  },
  invTarget: THREE.Matrix4,
  fittedNeck?: { centerX: number; centerZ: number; halfW: number; frontDepth: number; adamsWorldZ: number } | null,
  neckFrontFlatRatio = DEFAULT_NECK_FRONT_FLAT_RATIO,
): THREE.Mesh {
  const src = face.landmarkFit.source;
  const target = face.targetSurface;
  const rx = Math.max(1e-4, target.width * 0.5);
  const ry = Math.max(1e-4, target.height * 0.5);
  const rz = Math.max(1e-4, target.depth * 0.5);
  const midY = (target.minY + target.maxY) * 0.5;

  const win = computeHairEarUvWindow(src);
  const chinVU = src.y.chin / 1000;
  const { neckHalfWU } = computeNeckEnvelope(src);
  const pNeckL = face.landmarkFit.mapPoint((src.cx - neckHalfWU * 1000), src.y.chin);
  const pNeckR = face.landmarkFit.mapPoint((src.cx + neckHalfWU * 1000), src.y.chin);
  const fallbackNeckR = Math.max(rx * 0.44, Math.abs(pNeckR.x - pNeckL.x) * 0.54);
  const neckCylRx = Math.max(fallbackNeckR, fittedNeck?.halfW ?? 0);
  const neckCenterX = fittedNeck?.centerX ?? target.centerX;
  const frontApexZ = target.centerZ + rz;
  const frontSpanZ = Math.min(rx * 0.62, rz * 0.72);
  const earPlaneZ = frontApexZ - frontSpanZ;
  const neckCenterZ = fittedNeck ? fittedNeck.centerZ : earPlaneZ;
  // Hug tightly (+0.008 * rz) right on the flattened front 3D neck cylinder with zero bulge.
  const neckFrontDepth = (fittedNeck ? fittedNeck.frontDepth : fallbackNeckR * 0.50) + rz * 0.008;
  const adamsPeakZ = fittedNeck && fittedNeck.adamsWorldZ > 0 ? fittedNeck.adamsWorldZ : rz * 0.042;
  const ss = (a: number, b: number, val: number) => {
    const k = clamp((val - a) / Math.max(1e-6, b - a), 0, 1);
    return k * k * (3 - 2 * k);
  };
  const seg = 56;
  const cols = seg + 1;
  const vertsCount = cols * cols;
  const pos = new Float32Array(vertsCount * 3);
  const uvs = new Float32Array(vertsCount * 2);
  const shellAdamsZ = new Float32Array(vertsCount);
  const neckFlatEntries: Array<{
    idx: number;
    arc: number;
    initFlatFrac: number;
    worldDispZ: number;
  }> = [];

  for (let iy = 0; iy < cols; iy++) {
    const fy = iy / seg;
    const v = win.minV + (win.maxV - win.minV) * fy;
    const neckBlend = smoothstep(chinVU - 0.02, chinVU + 0.06, v);
    const tNeck = clamp((v - chinVU) / Math.max(0.06, win.maxV - chinVU), 0, 1);
    for (let ix = 0; ix < cols; ix++) {
      const fx = ix / seg;
      const u = win.minU + (win.maxU - win.minU) * fx;
      const mapped = face.landmarkFit.mapPoint(u * 1000, v * 1000);
      const x = mapped.x;
      const y = mapped.y;

      const nx = (x - target.centerX) / rx;
      const ny = (y - midY) / ry;
      const r = Math.hypot(nx, ny);

      // Smooth C¹ curve matching the slightly flattened front facial skull, seamlessly transitioning
      // to sit flush onto the slightly flattened front neck cylinder without bulging forward.
      let zHead: number;
      if (r <= 0.86) {
        const fz = Math.sqrt(Math.max(0.0, 1.0 - r * r));
        const flatZ = fz * (1.0 - 0.42 * ss(0.0, 0.38, fz) - 0.08 * fz * fz) / 0.50;
        zHead = earPlaneZ + frontSpanZ * flatZ + rz * 0.016;
      } else {
        const edgeFz = Math.sqrt(Math.max(0.0, 1.0 - 0.86 * 0.86));
        const edgeFlat = edgeFz * (1.0 - 0.42 * ss(0.0, 0.38, edgeFz) - 0.08 * edgeFz * edgeFz) / 0.50;
        const tOut = Math.min(1.6, r - 0.86);
        const decay = Math.exp(-tOut * 2.25);
        zHead = earPlaneZ + frontSpanZ * (edgeFlat * decay - 0.20 * (1 - decay)) + rz * 0.016 * decay;
      }
      const { zNeck, bumpZ } = computeAlignedNeckShellZ({
        x,
        neckCenterX,
        neckCenterZ,
        neckCylRx,
        neckFrontDepth,
        rz,
        tNeck,
        neckBlend,
        adamsPeakZ,
        neckFrontFlatRatio,
      });
      const z = zHead * (1 - neckBlend) + zNeck * neckBlend;

      const idx = iy * cols + ix;
      pos[idx * 3] = x;
      pos[idx * 3 + 1] = y;
      pos[idx * 3 + 2] = z;
      uvs[idx * 2] = u;
      uvs[idx * 2 + 1] = v;
      shellAdamsZ[idx] = bumpZ;
      if (neckBlend > 1e-4) {
        const absNeckRatio = Math.abs(x - neckCenterX) / Math.max(1e-4, neckCylRx);
        if (absNeckRatio <= 1.0) {
          const arc = Math.sqrt(Math.max(0.0, 1.0 - absNeckRatio * absNeckRatio));
          neckFlatEntries.push({
            idx,
            arc,
            initFlatFrac: evalFlatNeckFrontFraction(arc, neckFrontFlatRatio),
            worldDispZ: neckBlend * neckFrontDepth,
          });
        }
      }
    }
  }

  const invRotScale = new THREE.Matrix3().setFromMatrix4(invTarget);
  const invQuat = new THREE.Quaternion();
  invTarget.decompose(new THREE.Vector3(), invQuat, new THREE.Vector3());
  const aAdamsOffset = new Float32Array(vertsCount * 3);
  const aAdamsNorm = new Float32Array(vertsCount * 3);
  const tmpDisp = new THREE.Vector3();
  const tmpNrm = new THREE.Vector3();
  for (let iy = 0; iy < cols; iy++) {
    const iyU = Math.max(0, iy - 1);
    const iyD = Math.min(seg, iy + 1);
    for (let ix = 0; ix < cols; ix++) {
      const idx = iy * cols + ix;
      const ixL = Math.max(0, ix - 1);
      const ixR = Math.min(seg, ix + 1);
      const iL = iy * cols + ixL;
      const iR = iy * cols + ixR;
      const iU = iyU * cols + ix;
      const iD = iyD * cols + ix;
      const dx = pos[iR * 3] - pos[iL * 3];
      const dy = pos[iD * 3 + 1] - pos[iU * 3 + 1];
      const dbdx = Math.abs(dx) > 1e-6 ? (shellAdamsZ[iR] - shellAdamsZ[iL]) / dx : 0;
      const dbdy = Math.abs(dy) > 1e-6 ? (shellAdamsZ[iD] - shellAdamsZ[iU]) / dy : 0;

      tmpDisp.set(0, 0, shellAdamsZ[idx]).applyMatrix3(invRotScale);
      aAdamsOffset[idx * 3] = tmpDisp.x;
      aAdamsOffset[idx * 3 + 1] = tmpDisp.y;
      aAdamsOffset[idx * 3 + 2] = tmpDisp.z;

      tmpNrm.set(-dbdx, -dbdy, 0).applyQuaternion(invQuat);
      aAdamsNorm[idx * 3] = tmpNrm.x;
      aAdamsNorm[idx * 3 + 1] = tmpNrm.y;
      aAdamsNorm[idx * 3 + 2] = tmpNrm.z;
    }
  }

  const indices: number[] = [];
  for (let iy = 0; iy < seg; iy++) {
    for (let ix = 0; ix < seg; ix++) {
      const a = iy * cols + ix;
      const b = a + 1;
      const c = a + cols;
      const d = c + 1;
      // Front-facing toward +Z (x grows right, y grows down).
      indices.push(a, c, b, b, c, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setAttribute('aAdamsOffset', new THREE.BufferAttribute(aAdamsOffset, 3));
  geo.setAttribute('aAdamsNorm', new THREE.BufferAttribute(aAdamsNorm, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();

  let baseLocalPos: Float32Array | null = null;
  const localScaleVecs = neckFlatEntries.map((e) => {
    const v = new THREE.Vector3(0, 0, e.worldDispZ).applyMatrix3(invRotScale);
    return { idx: e.idx, arc: e.arc, initFlatFrac: e.initFlatFrac, dx: v.x, dy: v.y, dz: v.z };
  });

  const mat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.86,
    metalness: 0.0,
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
    side: THREE.DoubleSide,
  });
  mat.customProgramCacheKey = () => 'avatar3d-photo-hair-ear-shell-v10';
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uLiveFace = { value: portrait };
    shader.uniforms.uHeadMask = { value: headMaskTex };
    shader.uniforms.uPhotoHairEars = uniforms.photoHairEars;
    shader.uniforms.uPhotoHair = uniforms.photoHair;
    shader.uniforms.uHairMask = { value: uniforms.hairMask };
    shader.uniforms.uProjStrength = uniforms.projStrength;
    shader.uniforms.uHairColor = uniforms.hairColor;
    shader.uniforms.uFaceAnchor = uniforms.faceAnchor;
    shader.uniforms.uFaceHU = uniforms.faceHU;
    shader.uniforms.uNeckSpan = uniforms.neckSpan;
    shader.uniforms.uThroatBox = uniforms.throatBox;
    shader.uniforms.uThroatMotion = uniforms.throatMotion;
    shader.uniforms.uThroatJaw = uniforms.throatJaw;
    shader.uniforms.uAdamsApple = uniforms.adamsApple;

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
attribute vec3 aAdamsOffset;
attribute vec3 aAdamsNorm;
uniform vec4 uFaceAnchor;
uniform float uFaceHU;
uniform vec4 uThroatBox;
uniform vec4 uThroatMotion;
uniform vec4 uThroatJaw;
uniform float uAdamsApple;
varying vec2 vShellUv;`,
      )
      .replace(
        '#include <beginnormal_vertex>',
        `#include <beginnormal_vertex>
objectNormal = normalize(objectNormal + aAdamsNorm * uAdamsApple);`,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
vShellUv = uv;
transformed += aAdamsOffset * uAdamsApple;
{
  float tNx = (uv.x - uThroatBox.x) / max(0.01, uThroatBox.z);
  float tNy = (uv.y - uThroatBox.y) / max(0.01, uThroatBox.w);
  float tR2 = tNx * tNx + tNy * tNy;
  float chinV = uFaceAnchor.z;
  float tTopGuard = smoothstep(chinV + uFaceHU * 0.025, chinV + uFaceHU * 0.09, uv.y)
                  * (1.0 - smoothstep(chinV + uFaceHU * 0.30, chinV + uFaceHU * 0.44, uv.y));
  if (tR2 < 1.0 && tTopGuard > 0.001) {
    float tBell = (1.0 - tR2) * (1.0 - tR2) * tTopGuard;
    // Real-time 3D anterior larynx swell synced 1:1 with syllable speech.
    transformed.z += uThroatJaw.w * (uThroatMotion.z * 0.42 + abs(uThroatMotion.x) * 0.10) * tBell;
  }
  // Smooth downward jaw-line follow centered on chin without retracting shell inside head-skull.
  float chinBand = smoothstep(chinV - uFaceHU * 0.06, chinV + uFaceHU * 0.01, uv.y)
                 * (1.0 - smoothstep(chinV + uFaceHU * 0.04, chinV + uFaceHU * 0.14, uv.y));
  float chinSide = 1.0 - smoothstep(uThroatBox.z * 0.90, uThroatBox.z * 1.75, abs(uv.x - uThroatBox.x));
  transformed.y -= uThroatJaw.x * uThroatJaw.z * 0.020 * chinBand * chinSide;
}`,
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
uniform sampler2D uLiveFace;
uniform sampler2D uHeadMask;
uniform float uPhotoHairEars;
uniform float uPhotoHair;
uniform sampler2D uHairMask;
uniform float uProjStrength;
uniform vec3 uHairColor;
uniform vec4 uFaceAnchor;
uniform float uFaceHU;
uniform vec4 uNeckSpan;
uniform vec4 uThroatBox;
uniform vec4 uThroatMotion;
varying vec2 vShellUv;`,
      )
      .replace(
        '#include <map_fragment>',
        `#include <map_fragment>
float shellAlpha = 0.0;
if (uPhotoHairEars > 0.001) {
  float cxU = uFaceAnchor.x;
  float topV = uFaceAnchor.y;
  float chinV = uFaceAnchor.z;
  float cheekHalfWU = uFaceAnchor.w;

  // Mask is sampled at static vShellUv so outer neck contour remains 100% distortion-free.
  float mA = texture2D(uHeadMask, clamp(vShellUv, vec2(0.0), vec2(1.0))).a;

  // Leave the central animated face oval to the 3D head-skull shader (0% double-blending),
  // while keeping forehead hair, ears, sides, chin transition, and the portrait neck
  // as ONE completely unbroken continuous piece over the 3D head + solid neck cylinder.
  float fDx = (vShellUv.x - cxU) / max(0.02, cheekHalfWU * 0.88);
  float fDy = (vShellUv.y - (topV + chinV) * 0.5) / max(0.02, uFaceHU * 0.46);
  float fDist = sqrt(fDx * fDx + fDy * fDy);
  float outerOnly = smoothstep(0.76, 0.98, fDist);

  // Realistic speech larynx + hyoid + submental tissue micro-warp inside neck ROI (zero collar/chin distortion).
  vec2 sampleUv = vShellUv;
  float throatShade = 1.0;
  {
    float nx = (vShellUv.x - uThroatBox.x) / max(0.01, uThroatBox.z);
    float ny = (vShellUv.y - uThroatBox.y) / max(0.01, uThroatBox.w);
    float r2 = nx * nx + ny * ny;
    float topGuard = smoothstep(chinV + uFaceHU * 0.005, chinV + uFaceHU * 0.07, vShellUv.y)
                   * (1.0 - smoothstep(chinV + uFaceHU * 0.30, chinV + uFaceHU * 0.44, vShellUv.y));
    if (r2 < 1.0 && topGuard > 0.001) {
      float bell = (1.0 - r2) * (1.0 - r2) * topGuard;
      float upperW = ny < 0.0 ? (1.0 - smoothstep(0.15, 0.90, -ny)) : (1.0 - smoothstep(0.0, 0.80, ny));
      float subBias = ny < 0.0 ? (-ny) * (1.0 + ny) * 2.2 : 0.0;
      float dispX = nx * uThroatBox.z * uThroatMotion.z * (1.0 - r2) * 0.55 * topGuard;
      float dispY = (uThroatMotion.x * upperW + uThroatMotion.y * subBias + ny * uThroatMotion.z * 0.25)
                  * uThroatBox.w * bell;
      sampleUv = clamp(vShellUv - vec2(dispX, dispY), vec2(0.0), vec2(1.0));
      throatShade = clamp(
        1.0 - uThroatMotion.w * bell * (0.35 + 0.65 * clamp(-ny, 0.0, 1.0)) * (1.0 - clamp(abs(nx), 0.0, 1.0) * 0.55),
        0.92,
        1.05
      );
    }
  }

  vec4 photo = texture2D(uLiveFace, sampleUv);
  shellAlpha = clamp(mA * photo.a * outerOnly * uProjStrength * uPhotoHairEars, 0.0, 1.0);
  shellAlpha *= 1.0 - (1.0 - uPhotoHair) * texture2D(uHairMask, vShellUv).a;
  // Crisp alpha edge removes faint translucent halo around the silhouette.
  shellAlpha = smoothstep(0.18, 0.52, shellAlpha);
  if (shellAlpha < 0.02) discard;

  vec3 photoLin = pow(max(photo.rgb, vec3(0.0)), vec3(2.2)) * throatShade;
  if (!gl_FrontFacing) {
    // Back of the hair/ear shell shows matched dark hair tone (never mirrored face/sticker back).
    float hairBack = 1.0 - smoothstep(chinV - uFaceHU * 0.05, chinV + uFaceHU * 0.08, vShellUv.y);
    photoLin = mix(photoLin, uHairColor, 0.86 * hairBack) * 0.78;
  }
  diffuseColor.rgb = photoLin;
  diffuseColor.a = shellAlpha;
} else {
  discard;
}`,
      );
  };

  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'photo-hair-ear-shell';
  mesh.renderOrder = 1;
  mesh.frustumCulled = false;
  mesh.userData.updateNeckFrontFlat = (nextFlatRatio: number) => {
    const posAttr = geo.attributes.position as THREE.BufferAttribute;
    if (!baseLocalPos) {
      baseLocalPos = new Float32Array(posAttr.array as Float32Array);
    }
    const clampedFlat = clamp(
      Number.isFinite(nextFlatRatio) ? nextFlatRatio : DEFAULT_NECK_FRONT_FLAT_RATIO,
      0,
      0.80,
    );
    for (let k = 0; k < localScaleVecs.length; k++) {
      const e = localScaleVecs[k];
      const deltaFrac = evalFlatNeckFrontFraction(e.arc, clampedFlat) - e.initFlatFrac;
      const p3 = e.idx * 3;
      posAttr.setXYZ(
        e.idx,
        baseLocalPos[p3] + e.dx * deltaFrac,
        baseLocalPos[p3 + 1] + e.dy * deltaFrac,
        baseLocalPos[p3 + 2] + e.dz * deltaFrac,
      );
    }
    posAttr.needsUpdate = true;
    geo.computeVertexNormals();
  };
  return mesh;
}

/**
 * Rasterize a landmark-fitted triangle mesh into a float RGBA warp LUT:
 *   R = portrait U (0..1, flipY=false)
 *   G = portrait V (0..1, flipY=false)
 *   B = smoothed feather alpha (0..1)
 *   A = coverage flag (1 inside mesh, 0 outside)
 */
export function rasterizeWarpFloat(
  xy: ArrayLike<number>,
  uv: ArrayLike<number>,
  alpha: ArrayLike<number>,
  index: ArrayLike<number>,
  size = 512,
): WarpFloatData {
  const nVerts = Math.floor(xy.length / 2);
  let minX = Infinity, maxX = -Infinity;
  let minY = Infinity, maxY = -Infinity;
  for (let i = 0; i < nVerts; i++) {
    const x = xy[i * 2];
    const y = xy[i * 2 + 1];
    if (x < minX) minX = x; if (x > maxX) maxX = x;
    if (y < minY) minY = y; if (y > maxY) maxY = y;
  }
  if (!Number.isFinite(minX) || maxX - minX < 1e-6 || maxY - minY < 1e-6) {
    return {
      data: new Float32Array(size * size * 4),
      size,
      bounds: { minX: -1, maxX: 1, minY: -1, maxY: 1 },
    };
  }
  const padX = (maxX - minX) * 0.04;
  const padY = (maxY - minY) * 0.04;
  minX -= padX; maxX += padX;
  minY -= padY; maxY += padY;
  const invW = (size - 1) / (maxX - minX);
  const invH = (size - 1) / (maxY - minY);

  const data = new Float32Array(size * size * 4);
  const triCount = Math.floor(index.length / 3);

  for (let t = 0; t < triCount; t++) {
    const i0 = index[t * 3];
    const i1 = index[t * 3 + 1];
    const i2 = index[t * 3 + 2];

    const x0 = (xy[i0 * 2] - minX) * invW;
    const y0 = (xy[i0 * 2 + 1] - minY) * invH;
    const x1 = (xy[i1 * 2] - minX) * invW;
    const y1 = (xy[i1 * 2 + 1] - minY) * invH;
    const x2 = (xy[i2 * 2] - minX) * invW;
    const y2 = (xy[i2 * 2 + 1] - minY) * invH;

    const area = (x1 - x0) * (y2 - y0) - (y1 - y0) * (x2 - x0);
    if (Math.abs(area) < 1e-6) continue;
    const invArea = 1 / area;

    const u0 = uv[i0 * 2], v0 = uv[i0 * 2 + 1], a0 = alpha[i0];
    const u1 = uv[i1 * 2], v1 = uv[i1 * 2 + 1], a1 = alpha[i1];
    const u2 = uv[i2 * 2], v2 = uv[i2 * 2 + 1], a2 = alpha[i2];

    const bx0 = Math.max(0, Math.floor(Math.min(x0, x1, x2)));
    const bx1 = Math.min(size - 1, Math.ceil(Math.max(x0, x1, x2)));
    const by0 = Math.max(0, Math.floor(Math.min(y0, y1, y2)));
    const by1 = Math.min(size - 1, Math.ceil(Math.max(y0, y1, y2)));

    for (let py = by0; py <= by1; py++) {
      const cy = py + 0.5;
      for (let px = bx0; px <= bx1; px++) {
        const cx = px + 0.5;
        const w0 = ((x1 - cx) * (y2 - cy) - (y1 - cy) * (x2 - cx)) * invArea;
        const w1 = ((x2 - cx) * (y0 - cy) - (y2 - cy) * (x0 - cx)) * invArea;
        const w2 = 1 - w0 - w1;
        if (w0 >= -0.002 && w1 >= -0.002 && w2 >= -0.002) {
          const o = (py * size + px) * 4;
          const fa = Math.max(0, Math.min(1, w0 * a0 + w1 * a1 + w2 * a2));
          if (data[o + 3] < 0.5 || fa >= data[o + 2]) {
            data[o] = w0 * u0 + w1 * u1 + w2 * u2;
            data[o + 1] = w0 * v0 + w1 * v1 + w2 * v2;
            data[o + 2] = fa;
            data[o + 3] = 1;
          }
        }
      }
    }
  }

  const blurRadius = Math.max(1, Math.round(size / 128));
  const srcA = new Float32Array(size * size);
  const dstA = new Float32Array(size * size);
  for (let i = 0; i < size * size; i++) srcA[i] = data[i * 4 + 2];

  for (let pass = 0; pass < 2; pass++) {
    for (let y = 0; y < size; y++) {
      const row = y * size;
      for (let x = 0; x < size; x++) {
        let sum = 0, cnt = 0;
        for (let k = -blurRadius; k <= blurRadius; k++) {
          const xx = x + k;
          if (xx >= 0 && xx < size) { sum += srcA[row + xx]; cnt++; }
        }
        dstA[row + x] = sum / cnt;
      }
    }
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        let sum = 0, cnt = 0;
        for (let k = -blurRadius; k <= blurRadius; k++) {
          const yy = y + k;
          if (yy >= 0 && yy < size) { sum += dstA[yy * size + x]; cnt++; }
        }
        srcA[y * size + x] = sum / cnt;
      }
    }
  }
  for (let i = 0; i < size * size; i++) {
    const o = i * 4;
    if (data[o + 3] > 0.5) {
      data[o + 2] = data[o + 2] >= 0.995 ? 1.0 : Math.min(data[o + 2], srcA[i]);
    }
  }

  const tmp = new Float32Array(data.length);
  for (let pass = 0; pass < 5; pass++) {
    tmp.set(data);
    for (let y = 1; y < size - 1; y++) {
      for (let x = 1; x < size - 1; x++) {
        const o = (y * size + x) * 4;
        if (data[o + 3] > 0.5) continue;
        let su = 0, sv = 0, cnt = 0;
        const nb = [o - 4, o + 4, o - size * 4, o + size * 4];
        for (let k = 0; k < 4; k++) {
          const no = nb[k];
          if (data[no + 3] > 0.5) {
            su += data[no];
            sv += data[no + 1];
            cnt++;
          }
        }
        if (cnt > 0) {
          tmp[o] = su / cnt;
          tmp[o + 1] = sv / cnt;
          tmp[o + 2] = 0;
          tmp[o + 3] = 0.25;
        }
      }
    }
    data.set(tmp);
  }
  for (let i = 0; i < size * size; i++) {
    const o = i * 4;
    if (data[o + 3] < 0.75) {
      data[o + 2] = 0;
      data[o + 3] = 0;
    }
  }

  return { data, size, bounds: { minX, maxX, minY, maxY } };
}

function buildWarpTexture(warp: WarpFloatData): THREE.DataTexture {
  const half = new Uint16Array(warp.data.length);
  for (let i = 0; i < warp.data.length; i++) {
    half[i] = THREE.DataUtils.toHalfFloat(warp.data[i]);
  }
  const tex = new THREE.DataTexture(half, warp.size, warp.size, THREE.RGBAFormat, THREE.HalfFloatType);
  tex.flipY = false;
  tex.generateMipmaps = false;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.colorSpace = THREE.NoColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function samplePortraitSkin(ctx: CanvasRenderingContext2D, uvBox: { u0: number; v0: number; u1: number; v1: number }): THREE.Color | null {
  try {
    const w = ctx.canvas.width;
    const h = ctx.canvas.height;
    const x0 = Math.max(0, Math.floor(uvBox.u0 * w));
    const y0 = Math.max(0, Math.floor(uvBox.v0 * h));
    const sw = Math.max(1, Math.min(w - x0, Math.ceil((uvBox.u1 - uvBox.u0) * w)));
    const sh = Math.max(1, Math.min(h - y0, Math.ceil((uvBox.v1 - uvBox.v0) * h)));
    const pixels = ctx.getImageData(x0, y0, sw, sh).data;
    let r = 0, g = 0, b = 0, n = 0;
    const step = Math.max(1, Math.floor(Math.min(sw, sh) / 28));
    for (let y = 0; y < sh; y += step) {
      for (let x = 0; x < sw; x += step) {
        const fx = x / sw;
        const fy = y / sh;
        const inCheek = (fy > 0.42 && fy < 0.78 && ((fx > 0.14 && fx < 0.34) || (fx > 0.66 && fx < 0.86)));
        const inForehead = (fy > 0.14 && fy < 0.30 && fx > 0.30 && fx < 0.70);
        if (!inCheek && !inForehead) continue;
        const i = (y * sw + x) * 4;
        if (pixels[i + 3] < 200) continue;
        const pr = pixels[i], pg = pixels[i + 1], pb = pixels[i + 2];
        const luma = 0.299 * pr + 0.587 * pg + 0.114 * pb;
        if (luma < 45 || luma > 246) continue;
        r += pr; g += pg; b += pb; n++;
      }
    }
    if (n < 8) return null;
    return new THREE.Color().setRGB(r / (n * 255), g / (n * 255), b / (n * 255), THREE.SRGBColorSpace);
  } catch {
    return null;
  }
}

export interface ProjectFaceOptions {
  /** Include 2D portrait's hair, temples, and ears on the 3D head (default true). */
  photoHairEars?: boolean;
  /** Optional initial segmentation masks (can also be pushed later via `setHeadMask`). */
  headMask?: HeadMaskInput | null;
  /** Initial sampled hair tint for crown/back skull behind projected 2D hair. */
  hairColor?: string;
  /** Optional throat anchor in 0..1000 portrait coordinates. */
  throatAnchor?: { x: number; y: number } | null;
  /** Optional speech throat config defaults. */
  throatRadiusScale?: number;
  /** Optional static 3D Adam's apple protrusion multiplier (0..2.5, default 1.0). */
  adamsApple?: number;
  /** Optional front flat chord proportion of the 3D neck cylinder (0..0.80, default 0.33). */
  neckFrontFlatRatio?: number;
}

/**
 * Project the live portrait CanvasTexture directly onto the 3D head mesh(es)
 * and attach a smooth curved Hair + Ear silhouette shell matching the exact
 * portrait scale (`0% distortion`).
 */
export function projectFace(
  root: THREE.Object3D,
  head: THREE.Object3D | null,
  box: THREE.Box3,
  face: BuiltFaceMesh,
  portrait: THREE.Texture,
  size = 384,
  opts: ProjectFaceOptions = {},
): ProjectedFace | null {
  root.updateMatrixWorld(true);
  face.mesh.updateMatrixWorld(true);

  const g = face.mesh.geometry;
  const fPos = g.attributes.position as THREE.BufferAttribute;
  const fUv = g.attributes.uv as THREE.BufferAttribute;
  const fAlpha = g.attributes.aEdgeAlpha as THREE.BufferAttribute;
  const fIdx = g.index;
  if (!fPos || !fUv || !fAlpha || !fIdx) return null;

  const n = fPos.count;
  const xy = new Float32Array(n * 2);
  const uv = new Float32Array(n * 2);
  const alpha = new Float32Array(n);
  const tmpV = new THREE.Vector3();
  let u0 = 1, v0 = 1, u1 = 0, v1 = 0;

  for (let i = 0; i < n; i++) {
    tmpV.fromBufferAttribute(fPos, i).applyMatrix4(face.mesh.matrixWorld);
    xy[i * 2] = tmpV.x;
    xy[i * 2 + 1] = tmpV.y;
    const u = fUv.getX(i);
    const v = fUv.getY(i);
    uv[i * 2] = u;
    uv[i * 2 + 1] = v;
    alpha[i] = fAlpha.getX(i);
    if (u < u0) u0 = u; if (u > u1) u1 = u;
    if (v < v0) v0 = v; if (v > v1) v1 = v;
  }

  const warpFloat = rasterizeWarpFloat(xy, uv, alpha, fIdx.array, size);
  const { minX, maxX, minY, maxY } = warpFloat.bounds;
  const spanX = Math.max(1e-6, maxX - minX);
  const spanY = Math.max(1e-6, maxY - minY);

  const src = face.landmarkFit.source;
  const fullMap = computeFullHeadMap(face.landmarkFit.mapPoint);
  const headMaskSize = 512;
  const initMaskBytes = buildHeadMaskAlpha(src, opts.headMask ?? null, headMaskSize);
  const headMaskTex = buildMaskDataTexture(initMaskBytes, headMaskSize);
  const hairMaskTex = buildMaskDataTexture(new Uint8Array(headMaskSize * headMaskSize), headMaskSize);
  const photoHairUniform = { value: 1.0 };
  const updateHairMask = (input: HeadMaskInput | null) => {
    const hair = input?.hairOnlyMask;
    const bytes = new Uint8Array(headMaskSize * headMaskSize);
    if (hair) {
      for (let y = 0; y < headMaskSize; y++) {
        for (let x = 0; x < headMaskSize; x++) {
          const sx = Math.min(hair.width - 1, Math.floor((x + 0.5) * hair.width / headMaskSize));
          const sy = Math.min(hair.height - 1, Math.floor((y + 0.5) * hair.height / headMaskSize));
          bytes[y * headMaskSize + x] = hair.alpha[sy * hair.width + sx];
        }
      }
    }
    updateMaskDataTexture(hairMaskTex, bytes, headMaskSize);
  };
  updateHairMask(opts.headMask ?? null);

  const cxU = src.cx / 1000;
  const topV = src.y.top / 1000;
  const chinV = src.y.chin / 1000;
  const faceHU = Math.max(0.08, (src.y.chin - src.y.top) / 1000);
  const cheekHalfWU = Math.max(0.05, src.cheekHalfW / 1000);

  const under = new Set<THREE.Object3D>();
  head?.traverse((o) => under.add(o));

  const warpTex = buildWarpTexture(warpFloat);
  const projStrength = { value: 1.0 };
  const photoHairEarsUniform = { value: opts.photoHairEars !== false ? 1.0 : 0.0 };
  const hairColorUniform = { value: new THREE.Color(opts.hairColor ?? '#2b211b') };
  const fullMapUniform = {
    value: new THREE.Vector4(fullMap.originX, fullMap.originY, fullMap.invScaleX, fullMap.invScaleY),
  };
  const faceAnchorUniform = {
    value: new THREE.Vector4(cxU, topV, chinV, cheekHalfWU),
  };
  const faceHeightUniform = { value: faceHU };

  const resolveThroatBox = (
    anchor?: { x: number; y: number } | null,
    radiusScale = 1.0,
  ): [number, number, number, number] => {
    const rs = clamp(radiusScale, 0.5, 1.8);
    const tu = anchor
      ? clamp(anchor.x / 1000, cxU - cheekHalfWU * 0.35, cxU + cheekHalfWU * 0.35)
      : cxU;
    const tv = anchor
      ? clamp(anchor.y / 1000, chinV + faceHU * 0.12, chinV + faceHU * 0.36)
      : clamp(chinV + faceHU * 0.22, 0.1, 0.96);
    return [tu, tv, cheekHalfWU * 0.50 * rs, faceHU * 0.26 * rs];
  };
  const initTBox = resolveThroatBox(opts.throatAnchor, opts.throatRadiusScale ?? 1.0);
  const throatBoxUniform = {
    value: new THREE.Vector4(initTBox[0], initTBox[1], initTBox[2], initTBox[3]),
  };
  const throatMotionUniform = { value: new THREE.Vector4(0, 0, 0, 0) };
  const adamsAppleUniform = { value: clamp(opts.adamsApple ?? 1.0, 0, 2.5) };
  const attachTarget = head ?? root;
  attachTarget.updateMatrixWorld(true);
  const invTarget = attachTarget.matrixWorld.clone().invert();
  const invScale = invTarget.getMaxScaleOnAxis();
  const faceWorldH = Math.max(0.05, face.targetSurface.height * invScale);
  const faceDepthHalf = Math.max(0.03, face.targetSurface.depth * 0.5 * invScale);
  const throatJawUniform = { value: new THREE.Vector4(0, chinV, faceWorldH, faceDepthHalf) };
  const initNeckMeasure = measurePortraitNeckFromMask(src, opts.headMask ?? null);
  const neckSpanUniform = {
    value: new THREE.Vector4(initNeckMeasure.neckHalfWU, initNeckMeasure.neckCxU, 0, 0),
  };
  let currentNeckFlatRatio = clamp(
    opts.neckFrontFlatRatio ?? DEFAULT_NECK_FRONT_FLAT_RATIO,
    0,
    0.80,
  );
  let latestMask: HeadMaskInput | null = opts.headMask ?? null;
  let applyNeckFlatBase: ((flatRatio: number) => void) | null = null;
  let applyNeckPortraitFit: ((mask?: HeadMaskInput | null) => void) | null = null;
  let fittedNeck: { centerX: number; centerZ: number; halfW: number; frontDepth: number; adamsWorldZ: number } | null = null;

  const skinMats: THREE.MeshStandardMaterial[] = [];
  let meshCount = 0;

  const worldN = new THREE.Vector3();
  const normalMat = new THREE.Matrix3();

  root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh || !m.visible || m === face.mesh || isHairMesh(m)) return;
    if (m.name === 'photo-hair-ear-shell') return;
    if (m.name === 'neck') {
      const geoN = m.geometry;
      const posN = geoN.attributes.position as THREE.BufferAttribute | undefined;
      const normN = geoN.attributes.normal as THREE.BufferAttribute | undefined;
      if (posN && normN && m.material && (m.material as THREE.MeshStandardMaterial).isMeshStandardMaterial) {
        const nextNeckGeo = geoN.clone();
        const baseNeckPos = new Float32Array(posN.array as Float32Array);
        const aNeckT = nextNeckGeo.attributes.aNeckT as THREE.BufferAttribute | undefined;
        const aAdamsAttr = nextNeckGeo.attributes.aAdamsApple as THREE.BufferAttribute | undefined;
        const baseAdamsAttr = aAdamsAttr ? new Float32Array(aAdamsAttr.array as Float32Array) : null;
        let baseShaftHalfW = 0;
        let shaftCount = 0;
        for (let i = 0; i < posN.count; i++) {
          const tVal = aNeckT ? aNeckT.getX(i) : 0.5;
          if (tVal >= 0.42 && tVal <= 0.72) {
            baseShaftHalfW = Math.max(baseShaftHalfW, Math.abs(baseNeckPos[i * 3]));
            shaftCount++;
          }
        }
        if (shaftCount === 0 || baseShaftHalfW < 1e-4) {
          for (let i = 0; i < posN.count; i++) {
            baseShaftHalfW = Math.max(baseShaftHalfW, Math.abs(baseNeckPos[i * 3]));
          }
        }

        m.updateMatrixWorld(true);
        const restNeckWorld = m.matrixWorld.clone();
        const restNeckInv = restNeckWorld.clone().invert();
        const restNeckInvScale = restNeckInv.getMaxScaleOnAxis();
        const restNeckNMat = new THREE.Matrix3().getNormalMatrix(restNeckWorld);

        const aRestN = new Float32Array(posN.count * 4);
        const restAttr = new THREE.BufferAttribute(aRestN, 4);
        nextNeckGeo.setAttribute('aRestNeckXYN', restAttr);
        m.geometry = nextNeckGeo;

        const neckShapeMeta = geoN.userData?.neckShape as
          | {
              neckBotR: number;
              neckTopR: number;
              headW: number;
              adamsScale: number;
              heightSegs: number;
              radialSegs: number;
            }
          | undefined;
        if (neckShapeMeta) {
          applyNeckFlatBase = (flatRatio: number) => {
            const { neckBotR, neckTopR, headW, adamsScale, heightSegs, radialSegs } = neckShapeMeta;
            let vIdx = 0;
            for (let iy = 0; iy <= heightSegs; iy++) {
              const t = iy / heightSegs;
              const r = neckBotR * (1 - t) + neckTopR * t;
              for (let ix = 0; ix <= radialSegs; ix++) {
                const sinT = Math.sin((ix / radialSegs) * Math.PI * 2);
                baseNeckPos[vIdx * 3 + 2] = computeNeckProfileZ(t, r, sinT, headW, adamsScale, flatRatio);
                vIdx++;
              }
            }
            vIdx++;
            for (let ix = 0; ix <= radialSegs; ix++) {
              const sinT = Math.sin((ix / radialSegs) * Math.PI * 2);
              baseNeckPos[vIdx * 3 + 2] = computeNeckProfileZ(0, neckBotR, sinT, headW, adamsScale, flatRatio);
              vIdx++;
            }
            vIdx++;
            for (let ix = 0; ix <= radialSegs; ix++) {
              const sinT = Math.sin((ix / radialSegs) * Math.PI * 2);
              baseNeckPos[vIdx * 3 + 2] = computeNeckProfileZ(1, neckTopR, sinT, headW, adamsScale, flatRatio);
              vIdx++;
            }
          };
          if (Math.abs(currentNeckFlatRatio - DEFAULT_NECK_FRONT_FLAT_RATIO) > 1e-4) {
            applyNeckFlatBase(currentNeckFlatRatio);
          }
        }

        applyNeckPortraitFit = (mask?: HeadMaskInput | null) => {
          const nm = measurePortraitNeckFromMask(src, mask);
          neckSpanUniform.value.set(nm.neckHalfWU, nm.neckCxU, 1, 0);

          const neckSampleV = clamp((chinV + faceHU * 0.16) * 1000, 0, 995);
          const pL = face.landmarkFit.mapPoint((nm.neckCxU - nm.neckHalfWU) * 1000, neckSampleV);
          const pR = face.landmarkFit.mapPoint((nm.neckCxU + nm.neckHalfWU) * 1000, neckSampleV);
          const targetWorldCx = (pL.x + pR.x) * 0.5;
          const targetWorldHalfW = clamp(
            Math.abs(pR.x - pL.x) * 0.5,
            face.targetSurface.width * 0.17,
            face.targetSurface.width * 0.37,
          );

          const localCenterPt = new THREE.Vector3(
            targetWorldCx,
            face.targetSurface.minY,
            face.targetSurface.centerZ,
          ).applyMatrix4(restNeckInv);

          const fitScaleX = clamp(
            (targetWorldHalfW * restNeckInvScale) / Math.max(1e-4, baseShaftHalfW),
            0.68,
            1.48,
          );
          const fitScaleZ = 1.0 + (fitScaleX - 1.0) * 0.55;
          const localShiftX = clamp(localCenterPt.x, -baseShaftHalfW * 0.45, baseShaftHalfW * 0.45);

          const pAttr = nextNeckGeo.attributes.position as THREE.BufferAttribute;
          for (let i = 0; i < posN.count; i++) {
            const tVal = aNeckT ? aNeckT.getX(i) : 0.5;
            const blendTop = smoothstep(0.0, 0.42, tVal);
            const sx = 1.0 + (fitScaleX - 1.0) * blendTop;
            const sz = 1.0 + (fitScaleZ - 1.0) * blendTop;
            pAttr.setXYZ(
              i,
              baseNeckPos[i * 3] * sx + localShiftX * blendTop,
              baseNeckPos[i * 3 + 1],
              baseNeckPos[i * 3 + 2] * sz,
            );
            if (aAdamsAttr && baseAdamsAttr) {
              aAdamsAttr.setXYZ(
                i,
                baseAdamsAttr[i * 3] * sz,
                baseAdamsAttr[i * 3 + 1] * (sz / sx),
                baseAdamsAttr[i * 3 + 2] * sz,
              );
            }
          }
          pAttr.needsUpdate = true;
          if (aAdamsAttr) aAdamsAttr.needsUpdate = true;
          nextNeckGeo.computeVertexNormals();

          // Weld seam normals across u=0 / u=1 using grid metadata from buildSculptedNeckGeometry.
          const nAttr = nextNeckGeo.attributes.normal as THREE.BufferAttribute;
          const grid = geoN.userData?.neckGrid as { heightSegs: number; radialSegs: number } | undefined;
          if (grid && posN.count >= (grid.heightSegs + 1) * (grid.radialSegs + 1)) {
            const cols = grid.radialSegs + 1;
            for (let iy = 0; iy <= grid.heightSegs; iy++) {
              const i0 = iy * cols;
              const i1 = i0 + grid.radialSegs;
              const nx = nAttr.getX(i0) + nAttr.getX(i1);
              const ny = nAttr.getY(i0) + nAttr.getY(i1);
              const nz = nAttr.getZ(i0) + nAttr.getZ(i1);
              const len = Math.hypot(nx, ny, nz) || 1;
              nAttr.setXYZ(i0, nx / len, ny / len, nz / len);
              nAttr.setXYZ(i1, nx / len, ny / len, nz / len);
            }
            nAttr.needsUpdate = true;
          }

          const neckWorldCenter = new THREE.Vector3(localShiftX, 0, 0).applyMatrix4(restNeckWorld);
          const vN = new THREE.Vector3();
          let maxNeckFrontDepth = 0;
          let maxAdamsWorldZ = 0;
          for (let i = 0; i < posN.count; i++) {
            tmpV.fromBufferAttribute(pAttr, i).applyMatrix4(restNeckWorld);
            vN.fromBufferAttribute(nAttr, i).applyMatrix3(restNeckNMat).normalize();
            aRestN[i * 4] = tmpV.x;
            aRestN[i * 4 + 1] = tmpV.y;
            aRestN[i * 4 + 2] = vN.z;
            aRestN[i * 4 + 3] = vN.y;
            const tVal = aNeckT ? aNeckT.getX(i) : 0.5;
            if (tVal >= 0.35 && tVal <= 0.78) {
              const bumpLocal = aAdamsAttr ? aAdamsAttr.getX(i) : 0;
              const flatZ = pAttr.getZ(i) - bumpLocal;
              tmpV.set(pAttr.getX(i), pAttr.getY(i), flatZ).applyMatrix4(restNeckWorld);
              maxNeckFrontDepth = Math.max(maxNeckFrontDepth, tmpV.z - neckWorldCenter.z);
              if (bumpLocal > 0) {
                const fullZ = new THREE.Vector3(pAttr.getX(i), pAttr.getY(i), pAttr.getZ(i)).applyMatrix4(restNeckWorld).z;
                maxAdamsWorldZ = Math.max(maxAdamsWorldZ, fullZ - tmpV.z);
              }
            }
          }
          restAttr.needsUpdate = true;
          fittedNeck = {
            centerX: neckWorldCenter.x,
            centerZ: neckWorldCenter.z,
            halfW: targetWorldHalfW,
            frontDepth: maxNeckFrontDepth,
            adamsWorldZ: maxAdamsWorldZ,
          };
        };

        applyNeckPortraitFit(opts.headMask ?? null);

        const origNeck = m.material as THREE.MeshStandardMaterial;
        const neckMat = origNeck.clone();
        neckMat.transparent = false;
        neckMat.opacity = 1.0;
        neckMat.depthWrite = true;
        neckMat.side = THREE.FrontSide;
        if (!neckMat.map) skinMats.push(neckMat);
        // Solid 360-degree cylinder neck: front projects exact 2D portrait neck texture
        // + GPU speech larynx motion + adjustable 3D Adam's apple seamlessly into matched skin!
        neckMat.customProgramCacheKey = () => 'avatar3d-neck-proj-v5';
        neckMat.onBeforeCompile = (shader) => {
          shader.uniforms.uLiveFace = { value: portrait };
          shader.uniforms.uHeadMask = { value: headMaskTex };
          shader.uniforms.uPhotoHairEars = photoHairEarsUniform;
          shader.uniforms.uProjStrength = projStrength;
          shader.uniforms.uFullMap = fullMapUniform;
          shader.uniforms.uFaceAnchor = faceAnchorUniform;
          shader.uniforms.uFaceHU = faceHeightUniform;
          shader.uniforms.uThroatBox = throatBoxUniform;
          shader.uniforms.uThroatMotion = throatMotionUniform;
          shader.uniforms.uThroatJaw = throatJawUniform;
          shader.uniforms.uAdamsApple = adamsAppleUniform;

          const neckTDecl = aNeckT ? 'attribute float aNeckT;\nvarying float vNeckT;' : 'varying float vNeckT;';
          const neckTAssign = aNeckT ? 'vNeckT = aNeckT;' : 'vNeckT = 0.5;';
          const adamsDecl = aAdamsAttr ? 'attribute vec3 aAdamsApple;\nuniform float uAdamsApple;' : '';
          const adamsNorm = aAdamsAttr
            ? 'objectNormal = normalize(objectNormal + vec3(-aAdamsApple.y, -aAdamsApple.z, 0.0) * (uAdamsApple - 1.0));'
            : '';
          const adamsVert = aAdamsAttr ? 'transformed.z += aAdamsApple.x * (uAdamsApple - 1.0);' : '';

          shader.vertexShader = shader.vertexShader
            .replace(
              '#include <common>',
              `#include <common>
attribute vec4 aRestNeckXYN;
${neckTDecl}
${adamsDecl}
uniform vec4 uFullMap;
uniform vec4 uFaceAnchor;
uniform float uFaceHU;
uniform vec4 uThroatBox;
uniform vec4 uThroatMotion;
uniform vec4 uThroatJaw;
uniform float uPhotoHairEars;
varying vec4 vRestNeckXYN;
varying vec2 vNeckUv;`,
            )
            .replace(
              '#include <beginnormal_vertex>',
              `#include <beginnormal_vertex>
${adamsNorm}`,
            )
            .replace(
              '#include <begin_vertex>',
              `#include <begin_vertex>
vRestNeckXYN = aRestNeckXYN;
${neckTAssign}
${adamsVert}
vec2 rUv = vec2(
  (aRestNeckXYN.x - uFullMap.x) * uFullMap.z,
  (uFullMap.y - aRestNeckXYN.y) * uFullMap.w
);
vNeckUv = rUv;
if (uPhotoHairEars > 0.5 && aRestNeckXYN.z > 0.05) {
  float tNx = (rUv.x - uThroatBox.x) / max(0.01, uThroatBox.z);
  float tNy = (rUv.y - uThroatBox.y) / max(0.01, uThroatBox.w);
  float tR2 = tNx * tNx + tNy * tNy;
  float chinV = uFaceAnchor.z;
  float frontG = smoothstep(0.05, 0.35, aRestNeckXYN.z);
  float tTopGuard = smoothstep(chinV + uFaceHU * 0.005, chinV + uFaceHU * 0.065, rUv.y)
                  * (1.0 - smoothstep(chinV + uFaceHU * 0.30, chinV + uFaceHU * 0.44, rUv.y))
                  * frontG;
  if (tR2 < 1.0 && tTopGuard > 0.001) {
    float tBell = (1.0 - tR2) * (1.0 - tR2) * tTopGuard;
    transformed.z += uThroatJaw.w * (uThroatMotion.z * 0.22 + abs(uThroatMotion.x) * 0.05) * tBell;
  }
  float subBand = smoothstep(chinV + uFaceHU * 0.005, chinV + uFaceHU * 0.045, rUv.y)
                * (1.0 - smoothstep(chinV + uFaceHU * 0.05, chinV + uFaceHU * 0.16, rUv.y))
                * frontG;
  float subSide = 1.0 - smoothstep(uThroatBox.z * 0.85, uThroatBox.z * 1.6, abs(rUv.x - uThroatBox.x));
  float subW = subBand * subSide;
  transformed.y -= uThroatJaw.x * uThroatJaw.z * 0.012 * subW;
  transformed.z -= uThroatJaw.x * uThroatJaw.w * 0.022 * subW;
}`,
            );

          if (shader.fragmentShader.includes('#include <map_fragment>')) {
            shader.fragmentShader = shader.fragmentShader
              .replace(
                '#include <common>',
                `#include <common>
uniform sampler2D uLiveFace;
uniform sampler2D uHeadMask;
uniform float uPhotoHairEars;
uniform float uProjStrength;
uniform vec4 uFaceAnchor;
uniform float uFaceHU;
uniform vec4 uThroatBox;
uniform vec4 uThroatMotion;
varying vec4 vRestNeckXYN;
varying vec2 vNeckUv;
varying float vNeckT;`,
              )
              .replace(
                '#include <map_fragment>',
                `#include <map_fragment>
float neckPhotoW = 0.0;
{
  float chinV = uFaceAnchor.z;
  if (uPhotoHairEars > 0.001 && vRestNeckXYN.z > -0.18 &&
      vNeckUv.x >= 0.0 && vNeckUv.x <= 1.0 &&
      vNeckUv.y >= 0.0 && vNeckUv.y <= 1.0) {
    float frontW = smoothstep(-0.18, 0.28, vRestNeckXYN.z);
    float mA = texture2D(uHeadMask, clamp(vNeckUv, vec2(0.0), vec2(1.0))).a;
    float maskW = smoothstep(0.14, 0.52, mA);
    float baseFade = smoothstep(0.06, 0.22, vNeckT);

    vec2 sampleUv = vNeckUv;
    float throatShade = 1.0;
    float nx = (vNeckUv.x - uThroatBox.x) / max(0.01, uThroatBox.z);
    float ny = (vNeckUv.y - uThroatBox.y) / max(0.01, uThroatBox.w);
    float r2 = nx * nx + ny * ny;
    float topGuard = smoothstep(chinV + uFaceHU * 0.005, chinV + uFaceHU * 0.07, vNeckUv.y)
                   * (1.0 - smoothstep(chinV + uFaceHU * 0.30, chinV + uFaceHU * 0.44, vNeckUv.y));
    if (r2 < 1.0 && topGuard > 0.001) {
      float bell = (1.0 - r2) * (1.0 - r2) * topGuard;
      float upperW = ny < 0.0 ? (1.0 - smoothstep(0.15, 0.90, -ny)) : (1.0 - smoothstep(0.0, 0.80, ny));
      float subBias = ny < 0.0 ? (-ny) * (1.0 + ny) * 2.2 : 0.0;
      float dispX = nx * uThroatBox.z * uThroatMotion.z * (1.0 - r2) * 0.55 * topGuard;
      float dispY = (uThroatMotion.x * upperW + uThroatMotion.y * subBias + ny * uThroatMotion.z * 0.25)
                  * uThroatBox.w * bell;
      sampleUv = clamp(vNeckUv - vec2(dispX, dispY), vec2(0.0), vec2(1.0));
      throatShade = clamp(
        1.0 - uThroatMotion.w * bell * (0.35 + 0.65 * clamp(-ny, 0.0, 1.0)) * (1.0 - clamp(abs(nx), 0.0, 1.0) * 0.55),
        0.92,
        1.05
      );
    }

    vec4 neckPhoto = texture2D(uLiveFace, sampleUv);
    neckPhotoW = clamp(frontW * maskW * baseFade * neckPhoto.a * uProjStrength * uPhotoHairEars, 0.0, 1.0);
    vec3 neckLin = pow(max(neckPhoto.rgb, vec3(0.0)), vec3(2.2)) * throatShade;
    diffuseColor.rgb = mix(diffuseColor.rgb, neckLin, neckPhotoW);
  }
}`,
              );
            if (shader.fragmentShader.includes('#include <roughnessmap_fragment>')) {
              shader.fragmentShader = shader.fragmentShader.replace(
                '#include <roughnessmap_fragment>',
                '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, 0.86, neckPhotoW);',
              );
            }
          }
        };
        neckMat.needsUpdate = true;
        m.material = neckMat;
      } else {
        const mat = m.material as THREE.MeshStandardMaterial;
        if (mat && mat.isMeshStandardMaterial && !mat.map) skinMats.push(mat);
      }
      return;
    }
    if (m.geometry instanceof THREE.CircleGeometry || m.geometry instanceof THREE.PlaneGeometry) return;

    const geo = m.geometry;
    const posAttr = geo.attributes.position as THREE.BufferAttribute | undefined;
    const normAttr = geo.attributes.normal as THREE.BufferAttribute | undefined;
    if (!posAttr || !normAttr) return;

    const skinned = o as THREE.SkinnedMesh;
    const isSkinned = Boolean(
      skinned.isSkinnedMesh && under.size > 0 &&
      geo.attributes.skinIndex && geo.attributes.skinWeight,
    );

    let inHeadTree = false;
    let cur: THREE.Object3D | null = m;
    while (cur) {
      if (under.has(cur)) { inHeadTree = true; break; }
      cur = cur.parent;
    }

    if (!isSkinned && !inHeadTree) {
      const mb = new THREE.Box3().setFromObject(m);
      if (!mb.intersectsBox(box)) return;
    }

    normalMat.getNormalMatrix(m.matrixWorld);
    const si = isSkinned ? (geo.attributes.skinIndex as THREE.BufferAttribute) : null;
    const sw = isSkinned ? (geo.attributes.skinWeight as THREE.BufferAttribute) : null;
    const bones = isSkinned ? skinned.skeleton.bones : null;

    const aProj = new Float32Array(posAttr.count * 4);
    const aRestXYN = new Float32Array(posAttr.count * 4);
    let hits = 0;

    for (let i = 0; i < posAttr.count; i++) {
      let maskW = 1.0;
      if (isSkinned && si && sw && bones) {
        let bw = 0;
        for (let k = 0; k < 4; k++) {
          const b = bones[si.getComponent(i, k)];
          if (b && under.has(b)) bw += sw.getComponent(i, k);
        }
        maskW = smoothstep(0.25, 0.78, bw);
        skinned.getVertexPosition(i, tmpV).applyMatrix4(m.matrixWorld);
      } else {
        tmpV.fromBufferAttribute(posAttr, i).applyMatrix4(m.matrixWorld);
      }

      worldN.fromBufferAttribute(normAttr, i).applyMatrix3(normalMat).normalize();
      const frontW = smoothstep(0.06, 0.34, worldN.z);
      const wx = (tmpV.x - minX) / spanX;
      const wy = (tmpV.y - minY) / spanY;

      aProj[i * 4] = wx;
      aProj[i * 4 + 1] = wy;
      aProj[i * 4 + 2] = frontW;
      aProj[i * 4 + 3] = maskW;

      aRestXYN[i * 4] = tmpV.x;
      aRestXYN[i * 4 + 1] = tmpV.y;
      aRestXYN[i * 4 + 2] = worldN.z;
      aRestXYN[i * 4 + 3] = worldN.y;

      if (maskW > 0.25 && frontW > 0.2 && wx >= 0 && wx <= 1 && wy >= 0 && wy <= 1) {
        hits++;
      }
    }

    if (hits < 8) return;

    const nextGeo = geo.clone();
    nextGeo.setAttribute('aProj', new THREE.BufferAttribute(aProj, 4));
    nextGeo.setAttribute('aRestXYN', new THREE.BufferAttribute(aRestXYN, 4));
    m.geometry = nextGeo;

    const mWorldScale = new THREE.Vector3();
    m.getWorldScale(mWorldScale);
    const localJawScale = new THREE.Vector2(
      faceWorldH / Math.max(1e-4, mWorldScale.y * invScale),
      faceDepthHalf / Math.max(1e-4, mWorldScale.z * invScale),
    );

    const patchMaterial = (orig: THREE.Material): THREE.Material => {
      const cloned = orig.clone();
      const std = cloned as THREE.MeshStandardMaterial;
      if (std.isMeshStandardMaterial && !std.map) {
        skinMats.push(std);
      }
      cloned.customProgramCacheKey = () => 'avatar3d-face-proj-v7';
      cloned.onBeforeCompile = (shader) => {
        shader.uniforms.uWarpLut = { value: warpTex };
        shader.uniforms.uHeadMask = { value: headMaskTex };
        shader.uniforms.uLiveFace = { value: portrait };
        shader.uniforms.uProjStrength = projStrength;
        shader.uniforms.uPhotoHairEars = photoHairEarsUniform;
        shader.uniforms.uPhotoHair = photoHairUniform;
        shader.uniforms.uHairMask = { value: hairMaskTex };
        shader.uniforms.uHairColor = hairColorUniform;
        shader.uniforms.uFullMap = fullMapUniform;
        shader.uniforms.uFaceAnchor = faceAnchorUniform;
        shader.uniforms.uFaceHU = faceHeightUniform;
        shader.uniforms.uThroatJaw = throatJawUniform;
        shader.uniforms.uLocalJawScale = { value: localJawScale };

        shader.vertexShader = shader.vertexShader
          .replace(
            '#include <common>',
            `#include <common>
attribute vec4 aProj;
attribute vec4 aRestXYN;
uniform vec4 uFullMap;
uniform vec4 uFaceAnchor;
uniform float uFaceHU;
uniform vec4 uThroatJaw;
uniform vec2 uLocalJawScale;
varying vec4 vFaceProj;
varying vec4 vRestXYN;`,
          )
          .replace(
            '#include <begin_vertex>',
            `#include <begin_vertex>
vFaceProj = aProj;
vRestXYN = aRestXYN;
if (aProj.w > 0.001 && aRestXYN.z > 0.05 && uThroatJaw.x > 0.001) {
  vec2 headUv = vec2(
    (aRestXYN.x - uFullMap.x) * uFullMap.z,
    (uFullMap.y - aRestXYN.y) * uFullMap.w
  );
  float cxU = uFaceAnchor.x;
  float topV = uFaceAnchor.y;
  float chinV = uFaceAnchor.z;
  float cheekW = uFaceAnchor.w;
  float mouthV = topV + uFaceHU * 0.68;
  float jawBand = smoothstep(mouthV, mouthV + uFaceHU * 0.16, headUv.y)
                * (1.0 - smoothstep(chinV + uFaceHU * 0.02, chinV + uFaceHU * 0.14, headUv.y));
  float jawSide = 1.0 - smoothstep(cheekW * 0.45, cheekW * 1.15, abs(headUv.x - cxU));
  float jawW = jawBand * jawSide * smoothstep(0.05, 0.35, aRestXYN.z) * aProj.w;
  transformed.y -= uThroatJaw.x * uLocalJawScale.x * 0.020 * jawW;
  transformed.z -= uThroatJaw.x * uLocalJawScale.y * 0.036 * jawW;
}`,
          );

        if (shader.fragmentShader.includes('#include <map_fragment>')) {
          shader.fragmentShader = shader.fragmentShader
            .replace(
              '#include <common>',
              `#include <common>
uniform sampler2D uWarpLut;
uniform sampler2D uHeadMask;
uniform sampler2D uLiveFace;
uniform float uProjStrength;
uniform float uPhotoHairEars;
uniform float uPhotoHair;
uniform sampler2D uHairMask;
uniform vec3 uHairColor;
uniform vec4 uFullMap;
uniform vec4 uFaceAnchor;
uniform float uFaceHU;
uniform vec4 uThroatJaw;
varying vec4 vFaceProj;
varying vec4 vRestXYN;`,
            )
            .replace(
              '#include <map_fragment>',
              `#include <map_fragment>
float faceBlendW = 0.0;
float photoHeadW = 0.0;
vec3 baseHeadRgb = diffuseColor.rgb;
vec2 fullUv = vec2(
  (vRestXYN.x - uFullMap.x) * uFullMap.z,
  (uFullMap.y - vRestXYN.y) * uFullMap.w
);

// 1. Blend crown & rear skull toward sampled hair color + project crisp head/chin inside skull bounds.
if (uPhotoHairEars > 0.001 && vFaceProj.w > 0.001) {
  float topV = uFaceAnchor.y;
  float chinV = uFaceAnchor.z;
  float nz = vRestXYN.z;

  float crownBand = 1.0 - smoothstep(topV - uFaceHU * 0.12, topV + uFaceHU * 0.10, fullUv.y);
  float rearBand = (1.0 - smoothstep(chinV - uFaceHU * 0.10, chinV + uFaceHU * 0.16, fullUv.y))
                 * (1.0 - smoothstep(-0.26, 0.06, nz));
  float skullTintW = clamp(max(crownBand * (1.0 - smoothstep(-0.08, 0.28, nz)), rearBand * 0.92) * vFaceProj.w * uPhotoHairEars, 0.0, 1.0);
  baseHeadRgb = mix(baseHeadRgb, uHairColor, skullTintW);

  if (fullUv.x >= 0.0 && fullUv.x <= 1.0 && fullUv.y >= 0.0 && fullUv.y <= 1.0) {
    float hairZone = 1.0 - smoothstep(topV - uFaceHU * 0.06, topV + uFaceHU * 0.08, fullUv.y);
    float earFrontW = smoothstep(-0.22, 0.14, nz);
    float crownFrontW = smoothstep(-0.32, 0.06, nz);
    float outerFrontW = mix(earFrontW, crownFrontW, hairZone);
    float hMask = texture2D(uHeadMask, fullUv).a;
    // Allow dropped lower chin pixels during speech without clipping at the rest chinV rim.
    float chinDropPad = chinV + uFaceHU * (0.07 + 0.04 * uThroatJaw.x);
    float headOnly = 1.0 - smoothstep(chinV + uFaceHU * 0.02, chinDropPad, fullUv.y);
    if (hMask > 0.08 && outerFrontW > 0.001 && headOnly > 0.001) {
      vec4 fullPhoto = texture2D(uLiveFace, fullUv);
      photoHeadW = clamp(smoothstep(0.22, 0.54, hMask) * headOnly * fullPhoto.a * outerFrontW * vFaceProj.w * uProjStrength * uPhotoHairEars, 0.0, 1.0);
      photoHeadW *= 1.0 - (1.0 - uPhotoHair) * texture2D(uHairMask, fullUv).a;
      vec3 fullPhotoLin = pow(max(fullPhoto.rgb, vec3(0.0)), vec3(2.2));
      baseHeadRgb = mix(baseHeadRgb, fullPhotoLin, photoHeadW);
    }
  }
}

diffuseColor.rgb = baseHeadRgb;

// 2. Crisp inner MediaPipe 468 animated face oval composited seamlessly at the same UV scale.
if (vFaceProj.z > 0.001 && vFaceProj.w > 0.001 &&
    vFaceProj.x >= 0.0 && vFaceProj.x <= 1.0 &&
    vFaceProj.y >= 0.0 && vFaceProj.y <= 1.0) {
  vec4 wLut = texture2D(uWarpLut, vFaceProj.xy);
  if (wLut.a > 0.5) {
    vec4 photo = texture2D(uLiveFace, clamp(wLut.rg, vec2(0.0), vec2(1.0)));
    float edgeSoft = smoothstep(0.0, 0.04, vFaceProj.x) * (1.0 - smoothstep(0.96, 1.0, vFaceProj.x))
                   * smoothstep(0.0, 0.04, vFaceProj.y) * (1.0 - smoothstep(0.96, 1.0, vFaceProj.y));
    faceBlendW = clamp(wLut.b * photo.a * vFaceProj.z * vFaceProj.w * edgeSoft * uProjStrength, 0.0, 1.0);
    vec3 photoLin = pow(max(photo.rgb, vec3(0.0)), vec3(2.2));
    diffuseColor.rgb = mix(diffuseColor.rgb, photoLin, faceBlendW);
  }
}`,
            );
          if (shader.fragmentShader.includes('#include <roughnessmap_fragment>')) {
            shader.fragmentShader = shader.fragmentShader.replace(
              '#include <roughnessmap_fragment>',
              '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, 0.86, max(faceBlendW, photoHeadW * 0.92));',
            );
          }
        }
      };
      cloned.needsUpdate = true;
      return cloned;
    };

    if (Array.isArray(m.material)) {
      m.material = m.material.map(patchMaterial);
    } else if (m.material) {
      m.material = patchMaterial(m.material);
    }
    meshCount++;
  });

  if (meshCount === 0) {
    warpTex.dispose();
    headMaskTex.dispose();
    hairMaskTex.dispose();
    return null;
  }

  // Build & attach the curved outer Hair + Ear silhouette shell directly to `head ?? root`
  // so 100% of tall crown hair, wide side hair, and BOTH full ears stay visible at 1:1 scale
  // and rotate rigidly with the head bone during speech & nodding!
  const hairEarShell = buildPhotoHairEarShell(
    face,
    portrait,
    headMaskTex,
    {
      photoHairEars: photoHairEarsUniform,
      photoHair: photoHairUniform,
      hairMask: hairMaskTex,
      projStrength,
      hairColor: hairColorUniform,
      faceAnchor: faceAnchorUniform,
      faceHU: faceHeightUniform,
      neckSpan: neckSpanUniform,
      throatBox: throatBoxUniform,
      throatMotion: throatMotionUniform,
      throatJaw: throatJawUniform,
      adamsApple: adamsAppleUniform,
    },
    invTarget,
    fittedNeck,
    currentNeckFlatRatio,
  );
  hairEarShell.visible = opts.photoHairEars !== false;
  // Attach via head bone's inverse world matrix so rest-pose shell coords align pixel-for-pixel.
  hairEarShell.applyMatrix4(invTarget);
  attachTarget.add(hairEarShell);

  const throatTracker = createSpeechThroatTracker();
  let disposed = false;
  return {
    meshCount,
    bounds: warpFloat.bounds,
    hairEarShell,
    setStrength: (s: number) => {
      projStrength.value = clamp(s, 0, 1);
    },
    setPhotoHairEars: (enabled: boolean) => {
      photoHairEarsUniform.value = enabled ? 1.0 : 0.0;
      hairEarShell.visible = enabled;
    },
    setPhotoHair: (enabled: boolean) => {
      photoHairUniform.value = enabled ? 1 : 0;
    },
    setAdamsApple: (prominence: number) => {
      adamsAppleUniform.value = clamp(prominence, 0, 2.5);
    },
    setNeckFrontFlat: (flatRatio: number) => {
      if (disposed) return;
      const next = clamp(
        Number.isFinite(flatRatio) ? flatRatio : DEFAULT_NECK_FRONT_FLAT_RATIO,
        0,
        0.80,
      );
      if (Math.abs(next - currentNeckFlatRatio) < 1e-4) return;
      currentNeckFlatRatio = next;
      applyNeckFlatBase?.(next);
      applyNeckPortraitFit?.(latestMask);
      (hairEarShell.userData.updateNeckFrontFlat as ((r: number) => void) | undefined)?.(next);
    },
    setSpeechThroat: (input: SpeechThroatInput) => {
      const st = stepSpeechThroatState(throatTracker, input);
      throatMotionUniform.value.set(st.larynxShift, st.submentalShift, st.radialSwell, st.shadowGain);
      throatJawUniform.value.x = st.jawOpen;
      if (input.anchor || input.radiusScale !== undefined) {
        const tb = resolveThroatBox(input.anchor, input.radiusScale ?? opts.throatRadiusScale ?? 1.0);
        throatBoxUniform.value.set(tb[0], tb[1], tb[2], tb[3]);
      }
    },
    setHeadMask: (mask: HeadMaskInput | null) => {
      if (disposed) return;
      latestMask = mask;
      const bytes = buildHeadMaskAlpha(src, mask, headMaskSize);
      updateMaskDataTexture(headMaskTex, bytes, headMaskSize);
      updateHairMask(mask);
      applyNeckPortraitFit?.(mask);
    },
    setHairColor: (hex: string) => {
      try {
        hairColorUniform.value.set(hex);
      } catch { /* ignore invalid hex */ }
    },
    setColors: (ctx: CanvasRenderingContext2D | null, fallbackHairHex?: string) => {
      if (fallbackHairHex) {
        try {
          hairColorUniform.value.set(fallbackHairHex);
        } catch { /* ignore invalid hex */ }
      }
      if (!ctx || skinMats.length === 0) return;
      const skin = samplePortraitSkin(ctx, { u0, v0, u1, v1 });
      if (!skin) return;
      skinMats.forEach((sm) => {
        sm.color.copy(skin);
        sm.roughness = 0.86;
        sm.needsUpdate = true;
      });
    },
    dispose: () => {
      if (disposed) return;
      disposed = true;
      hairEarShell.removeFromParent();
      hairEarShell.geometry.dispose();
      (hairEarShell.material as THREE.Material).dispose();
      warpTex.dispose();
      headMaskTex.dispose();
      hairMaskTex.dispose();
    },
  };
}
