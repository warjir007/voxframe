import * as THREE from 'three';
import type { HairstyleProfile } from './hairReconstruct';
import { acquireHairCardAtlas } from './hairCardAtlas';
import { createHairShaderMaterial, type HairShaderMaterialHandle, type HairClearance } from './hairMaterial';
import { createHairSpringState, stepHairSpring } from '../player/lib/renderer/hairSystem3D';

/** Ellipsoid bounds of the head in world/rest space (structurally compatible with TargetSurface). */
export interface HairHeadBounds {
  centerX: number;
  centerZ: number;
  minY: number;
  maxY: number;
  width: number;
  height: number;
  depth: number;
}

/**
 * Guide-curve 3D hair card & lock engine (normalized head-ellipsoid space).
 *
 * Normalized coordinates:
 *   (0, 0, 0) = skull center
 *   x = ±1    = left/right temple surface (+X right)
 *   y = +1    = top of crown (-1 chin level)
 *   z = +1    = front face (+Z forward, -1 back of skull)
 *
 * All guide curves live in this invariant head space so hairstyles transfer
 * cleanly across head scales, character height presets, and animations with
 * zero distortion and zero impact on facial lip-sync performance.
 */

export type Vec3Tuple = [number, number, number];

export interface HairGuideStrand {
  id: number;
  /** Control points from root -> tip in normalized head-ellipsoid coords. */
  points: Vec3Tuple[];
  /** Relative ribbon width multiplier (0.5..2.0, default 1.0). */
  width?: number;
  /** Per-strand tint color (hex, multiplied against master color or white). */
  color?: string;
  /** Atlas card slot 0 (dense) .. 3 (wispy flyaway). */
  slot?: 0 | 1 | 2 | 3;
  /** Force render layer; auto-picked from slot if omitted. */
  layer?: 'cutout' | 'wispy';
  /** True for user-drawn/combed custom strokes. */
  userDrawn?: boolean;
}

export interface HairGroomData {
  strands: HairGuideStrand[];
  /** Master hair base colour (hex). */
  baseColor: string;
  /** Anisotropic Kajiya-Kay sheen intensity (0..1.5). */
  sheen: number;
  /** Global ribbon width multiplier (0.5..1.8). */
  cardWidth: number;
  /** Number of child locks interpolated around each guide curve (0..6). */
  clumpDensity: number;
  /** Outward lift from the skull surface (0.0..0.35). */
  volume: number;
  /** Natural wave/curl amplitude (0.0..1.5). */
  wave: number;
  /** Show dark hairline scalp cap under roots to eliminate gaps. */
  hasScalpCap?: boolean;
  /** Label shown in UI. */
  presetName?: string;
}

export interface BuiltHairGroom {
  group: THREE.Group;
  handles: HairShaderMaterialHandle[];
  strandCount: number;
  cardCount: number;
  setColor: (hex: string) => void;
  setSheen: (sheen: number) => void;
  setSway: (timeSec: number, amp?: number) => void;
  setPose: (timeSec: number, yaw: number, pitch: number, roll: number, enabled: boolean) => void;
  setClearance: (value: HairClearance | null) => void;
  dispose: () => void;
}

export type HairPresetId =
  | 'mens-short'
  | 'mens-crew'
  | 'mens-sidepart'
  | 'mens-textured'
  | 'mens-comma'
  | 'mens-slickback'
  | 'bob'
  | 'long-straight'
  | 'wavy-long'
  | 'short-textured'
  | 'french-fringe'
  | 'ponytail';

export interface HairPresetMeta {
  id: HairPresetId;
  label: string;
  desc: string;
  group: 'male' | 'female';
}

export const HAIR_PRESETS: HairPresetMeta[] = [
  // Men's dry/matte hairstyles
  { id: 'mens-short', label: '清爽短发', desc: '干爽利落修剪短发，自然哑光', group: 'male' },
  { id: 'mens-crew', label: '美式寸头', desc: '贴合头型短圆寸，两侧渐层', group: 'male' },
  { id: 'mens-sidepart', label: '商务侧分', desc: '三七分蓬松侧分背梳，清爽干练', group: 'male' },
  { id: 'mens-textured', label: '微分碎盖', desc: '蓬松层次哑光碎盖短发', group: 'male' },
  { id: 'mens-comma', label: '韩式逗号', desc: '自然分缝微卷逗号刘海', group: 'male' },
  { id: 'mens-slickback', label: '复古背头', desc: '前额立挺后梳大背头，两侧收紧', group: 'male' },
  // Women's hairstyles
  { id: 'long-straight', label: '长直发', desc: '顺滑垂肩层次发', group: 'female' },
  { id: 'wavy-long', label: '波浪卷', desc: '蓬松 S 型长卷发', group: 'female' },
  { id: 'bob', label: '波波头', desc: '齐耳内扣短发', group: 'female' },
  { id: 'french-fringe', label: '法式刘海', desc: '轻薄刘海锁骨发', group: 'female' },
  { id: 'short-textured', label: '女士短碎', desc: '清爽层次碎发', group: 'female' },
  { id: 'ponytail', label: '高马尾', desc: '利落扎发配碎鬓角', group: 'female' },
];

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Push a normalized head-space point smoothly outside the skull ellipsoid
 * so hair strands never clip inside the face or head mesh.
 */
export function projectOutsideSkull(p: Vec3Tuple, minRadius = 1.045): Vec3Tuple {
  const [x, y, z] = p;
  const r = Math.sqrt(x * x + y * y + z * z);
  if (r < 1e-4) return [0, minRadius, 0];
  // Below chin/neck level, let long hair fall naturally straight downward.
  if (y < -0.55) {
    const xz = Math.sqrt(x * x + z * z);
    const minXZ = z > 0.25 ? 0.85 : 0.72;
    if (xz < minXZ && xz > 1e-4) {
      const s = minXZ / xz;
      return [x * s, y, z * s];
    }
    return [x, y, z];
  }
  if (r < minRadius) {
    const s = minRadius / r;
    return [x * s, y * s, z * s];
  }
  return [x, y, z];
}

/**
 * Create a smooth curved hair strand wrapping naturally over the skull from an
 * azimuth angle (0 = front +Z, PI = back -Z) down to target height `endY`.
 */
function makeFlowStrand(
  id: number,
  azimuth: number,
  startLat: number,
  endY: number,
  opts: {
    flare?: number;
    sweep?: number;
    waveAmp?: number;
    waveFreq?: number;
    curlEnd?: number;
    width?: number;
    slot?: 0 | 1 | 2 | 3;
    layer?: 'cutout' | 'wispy';
    lift?: number;
  } = {},
): HairGuideStrand {
  const lift = opts.lift ?? 0.08;
  const flare = opts.flare ?? 0.16;
  const sweep = opts.sweep ?? 0;
  const waveAmp = opts.waveAmp ?? 0.04;
  const waveFreq = opts.waveFreq ?? 2.2;
  const curlEnd = opts.curlEnd ?? 0;

  const steps = 6;
  const pts: Vec3Tuple[] = [];
  const startY = Math.sin(startLat);
  const startR = Math.cos(startLat);

  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const az = azimuth + sweep * t * t;
    const sinA = Math.sin(az);
    const cosA = Math.cos(az);

    const y = startY * (1 - t) + endY * t;
    // Wrap spherically near crown, then drape smoothly past the equator.
    let radial = 1.0 + lift * Math.sin(t * Math.PI * 0.85);
    if (y < 0.15) {
      const below = Math.min(1.5, 0.15 - y);
      radial = (1.02 + lift + flare * Math.min(1, below * 0.9)) - curlEnd * Math.pow(t, 3);
    } else {
      const sphR = Math.sqrt(Math.max(0.08, 1 - Math.min(0.95, y * y)));
      radial = Math.max(startR, sphR) * (1.03 + lift * t * 0.85);
    }

    const wave = Math.sin(t * Math.PI * waveFreq) * waveAmp * Math.pow(t, 1.15);
    const px = sinA * (radial + wave * 0.5) + cosA * wave * 0.35;
    const pz = cosA * (radial + wave * 0.5) - sinA * wave * 0.35;
    pts.push(projectOutsideSkull([px, y, pz], 1.045));
  }

  return {
    id,
    points: pts,
    width: opts.width ?? 1.0,
    slot: opts.slot ?? 1,
    layer: opts.layer,
  };
}

function buildMensPreset(preset: HairPresetId, baseColor: string): HairGroomData {
  const rand = mulberry32(preset.length * 7331 + preset.charCodeAt(5) * 419);
  const strands: HairGuideStrand[] = [];
  let nextId = 1;

  const isCrew = preset === 'mens-crew';
  const isSlick = preset === 'mens-slickback';
  const isSidePart = preset === 'mens-sidepart';
  const isTextured = preset === 'mens-textured';
  const isComma = preset === 'mens-comma';

  // Helper: build a short matte strand sweeping back & up over the crown (slick-back / side-part).
  const addSweptStrand = (
    azStart: number,
    startLat: number,
    endLat: number,
    azEnd: number,
    lift: number,
    width: number,
    slot: 0 | 1 | 2,
  ) => {
    const pts: Vec3Tuple[] = [];
    for (let i = 0; i <= 5; i++) {
      const t = i / 5;
      const lat = startLat * (1 - t) + endLat * t;
      const az = azStart * (1 - t) + azEnd * t;
      const arch = lift * Math.sin(t * Math.PI * 0.92);
      const r = 1.04 + arch;
      pts.push(projectOutsideSkull([
        Math.sin(az) * Math.cos(lat) * r,
        Math.sin(lat) * r,
        Math.cos(az) * Math.cos(lat) * r,
      ], 1.035));
    }
    strands.push({ id: nextId++, points: pts, width, slot, layer: 'cutout' });
  };

  // 1. Tight tapered sides & back crown (clean fade feel — hugs the skull tightly).
  const sideBackCount = isCrew ? 28 : 26;
  const sideBackEndY = isCrew ? 0.14 : isSlick || isSidePart ? 0.04 : -0.18;
  const sideLift = isCrew ? 0.015 : isSlick || isSidePart ? 0.032 : 0.055;
  for (let i = 0; i < sideBackCount; i++) {
    const frac = i / (sideBackCount - 1);
    const az = 0.42 * Math.PI + frac * (1.16 * Math.PI);
    const isBack = Math.cos(az) < -0.1;
    const endY = sideBackEndY - (isBack ? 0.08 : 0.0) + (rand() - 0.5) * 0.07;
    strands.push(
      makeFlowStrand(nextId++, az + (rand() - 0.5) * 0.05, 1.16, endY, {
        flare: 0.015,
        waveAmp: isCrew ? 0.004 : 0.012,
        waveFreq: 1.2,
        width: isCrew ? 1.25 : 1.08,
        slot: i % 2 === 0 ? 0 : 1,
        layer: 'cutout',
        lift: sideLift,
      }),
    );
  }

  // 2. Dense top-crown matte texture cap (layered short strokes across the top of the head).
  const crownRows = isCrew ? 3 : 4;
  for (let r = 0; r < crownRows; r++) {
    const cols = isCrew ? 10 : 9;
    const rowStart = 1.02 + r * 0.12;
    for (let c = 0; c < cols; c++) {
      const f = c / (cols - 1);
      const az = (f * 2 - 1) * 0.42 * Math.PI;
      if (isSlick) {
        addSweptStrand(az, 0.58 + r * 0.18, 1.18 - r * 0.16, Math.PI - az * 0.65, 0.14 + (1 - r / crownRows) * 0.06, 0.92, c % 2 === 0 ? 0 : 1);
      } else if (isSidePart) {
        const isRight = az > -0.18;
        const sweepTarget = isRight ? Math.PI * 0.52 + (f - 0.5) * 0.5 : -Math.PI * 0.48 + (f - 0.5) * 0.4;
        addSweptStrand(az, 0.60 + r * 0.18, 1.05 - r * 0.12, sweepTarget, 0.11 + (isRight ? 0.05 : 0.02), 0.88, c % 2 === 0 ? 0 : 1);
      } else {
        const endLat = isCrew ? 0.86 - r * 0.10 : isTextured ? 0.48 + r * 0.10 : 0.58 + r * 0.10;
        const sweep = isComma ? (az > -0.08 ? -0.18 : 0.22) : (rand() - 0.5) * 0.14;
        strands.push(
          makeFlowStrand(nextId++, az, Math.min(1.42, rowStart), Math.sin(endLat), {
            sweep,
            flare: 0.02,
            waveAmp: isCrew ? 0.004 : 0.018,
            waveFreq: 1.4,
            width: isCrew ? 1.18 : 0.86,
            slot: r === 0 ? 1 : 0,
            layer: 'cutout',
            lift: isCrew ? 0.032 : isTextured ? 0.11 : 0.085,
          }),
        );
      }
    }
  }

  // 3. Forehead front/bang styling per men's cut.
  if (isCrew) {
    // Ultra-clean short buzz forehead line (no dangling fringe).
    for (let i = 0; i < 8; i++) {
      const az = ((i / 7) * 2 - 1) * 0.34 * Math.PI;
      strands.push(makeFlowStrand(nextId++, az, 1.15, 0.68, {
        flare: 0.01, waveAmp: 0.003, width: 1.05, slot: 0, layer: 'cutout', lift: 0.028,
      }));
    }
  } else if (isSlick) {
    // Iconic pompadour front wave swept upward and back.
    for (let i = 0; i < 9; i++) {
      const t = (i / 8) * 2 - 1;
      const az = t * 0.30 * Math.PI;
      addSweptStrand(az, 0.56, 1.24, Math.PI * (t >= 0 ? 0.86 : -0.86), 0.18 - Math.abs(t) * 0.05, 0.78, 1);
    }
  } else if (isSidePart) {
    // Classic 3/7 side-part lifted front sweep.
    for (let i = 0; i < 8; i++) {
      const t = (i / 7) * 2 - 1;
      const az = t * 0.32 * Math.PI;
      const rightSide = t >= -0.25;
      addSweptStrand(az, 0.56, rightSide ? 1.04 : 0.92, rightSide ? 0.55 * Math.PI : -0.52 * Math.PI, rightSide ? 0.14 : 0.08, 0.74, 1);
    }
  } else if (isComma) {
    // Korean comma hair: parted bangs curving softly inward like commas!
    for (const side of [-1, 1]) {
      const count = side > 0 ? 5 : 4;
      for (let i = 0; i < count; i++) {
        const az = side * (0.04 + i * 0.075) * Math.PI;
        const pts: Vec3Tuple[] = [];
        for (let k = 0; k <= 5; k++) {
          const u = k / 5;
          const curveIn = side * (-0.18 * Math.pow(u, 1.7));
          const a = az + curveIn;
          const y = 0.92 * (1 - u) + (0.34 + i * 0.025) * u;
          const r = 1.06 + 0.09 * Math.sin(u * Math.PI * 0.85);
          pts.push(projectOutsideSkull([
            Math.sin(a) * Math.sqrt(Math.max(0.1, 1 - y * y * 0.55)) * r,
            y,
            Math.cos(a) * Math.sqrt(Math.max(0.1, 1 - y * y * 0.55)) * r,
          ], 1.045));
        }
        strands.push({ id: nextId++, points: pts, width: 0.68, slot: i === 0 ? 2 : 1, layer: 'cutout' });
      }
    }
  } else {
    // mens-short / mens-textured: airy dry matte layered fringe above brows.
    const count = isTextured ? 11 : 9;
    for (let i = 0; i < count; i++) {
      const t = (i / (count - 1)) * 2 - 1;
      const az = t * 0.34 * Math.PI;
      const endY = (isTextured ? 0.42 : 0.52) - Math.abs(t) * 0.09 + (rand() - 0.5) * 0.07;
      strands.push(makeFlowStrand(nextId++, az, 1.18, endY, {
        sweep: isTextured ? (rand() - 0.5) * 0.14 : 0.08,
        flare: 0.02,
        waveAmp: isTextured ? 0.024 : 0.014,
        width: isTextured ? 0.62 : 0.72,
        slot: i % 3 === 0 ? 2 : 1,
        layer: 'cutout',
        lift: isTextured ? 0.105 : 0.075,
      }));
    }
  }

  return {
    strands,
    baseColor,
    // Crisp DRY MATTE finish for men's hair — zero wet oily shine!
    sheen: isSlick ? 0.42 : isCrew ? 0.18 : 0.28,
    cardWidth: isCrew ? 1.25 : 1.08,
    clumpDensity: isCrew ? 1 : 2,
    volume: isCrew ? 0.025 : isSlick ? 0.10 : isTextured ? 0.09 : 0.07,
    wave: isCrew ? 0.04 : isTextured ? 0.22 : 0.12,
    hasScalpCap: true,
    presetName: HAIR_PRESETS.find((p) => p.id === preset)?.label ?? preset,
  };
}

/**
 * Generate a complete professional preset hairstyle in normalized head space.
 */
export function buildHairPreset(preset: HairPresetId, baseColor = '#2d221c'): HairGroomData {
  if (preset.startsWith('mens-')) {
    return buildMensPreset(preset, baseColor);
  }
  const rand = mulberry32(preset.length * 9187 + preset.charCodeAt(0) * 313);
  const strands: HairGuideStrand[] = [];
  let nextId = 1;

  const isLong = preset === 'long-straight' || preset === 'wavy-long' || preset === 'french-fringe';
  const isWavy = preset === 'wavy-long';
  const isBob = preset === 'bob';
  const isShort = preset === 'short-textured';
  const isPony = preset === 'ponytail';

  const endYBack =
    isLong ? (preset === 'french-fringe' ? -1.45 : -2.05) :
    isBob ? -0.92 :
    isShort ? -0.45 :
    -0.35;

  // 1. Back & side crown curtain (dense base layer, covering 360° behind temples).
  const backCount = isPony ? 24 : 30;
  for (let i = 0; i < backCount; i++) {
    const frac = i / (backCount - 1);
    // Span from left temple (az = +0.44*PI) around the back (PI) to right temple (-0.44*PI).
    const az = 0.42 * Math.PI + frac * (1.16 * Math.PI);
    const jitter = (rand() - 0.5) * 0.08;
    const sideFactor = Math.abs(Math.sin(az));
    const endY = isPony
      ? 0.25 + (rand() - 0.5) * 0.12
      : endYBack + (rand() - 0.5) * 0.22 + sideFactor * (isShort ? 0.12 : 0.08);
    strands.push(
      makeFlowStrand(nextId++, az + jitter, 1.18 + (rand() - 0.5) * 0.18, endY, {
        flare: isWavy ? 0.30 : isBob ? 0.12 : isLong ? 0.18 : 0.06,
        waveAmp: isWavy ? 0.11 : isShort ? 0.04 : 0.03,
        waveFreq: isWavy ? 3.1 : 1.7,
        curlEnd: isBob ? 0.16 : 0,
        width: isShort ? 0.92 : 1.18,
        slot: i % 3 === 0 ? 0 : 1,
        layer: 'cutout',
        lift: isWavy ? 0.13 : isBob ? 0.12 : 0.08,
      }),
    );
  }

  // 2. Crown / upper outer volume layer (gives silky silhouette breakup and depth).
  if (!isPony) {
    const outerCount = 16;
    for (let i = 0; i < outerCount; i++) {
      const frac = i / (outerCount - 1);
      const az = 0.36 * Math.PI + frac * (1.28 * Math.PI);
      const endY = endYBack + 0.18 + (rand() - 0.5) * 0.26;
      strands.push(
        makeFlowStrand(nextId++, az + (rand() - 0.5) * 0.1, 1.28, endY, {
          flare: isWavy ? 0.34 : 0.2,
          waveAmp: isWavy ? 0.13 : 0.045,
          waveFreq: isWavy ? 3.4 : 2.1,
          width: 0.95,
          slot: i % 2 === 0 ? 2 : 3,
          layer: 'wispy',
          lift: isWavy ? 0.19 : 0.14,
        }),
      );
    }
  }

  // 3. Face-framing side locks (in front of ears, framing cheeks cleanly).
  for (const side of [-1, 1]) {
    const sideLocks = isShort ? 3 : 4;
    for (let k = 0; k < sideLocks; k++) {
      const az = side * (0.28 + k * 0.08) * Math.PI;
      const endY = isShort
        ? -0.22 - k * 0.1
        : isPony
        ? -0.58 - k * 0.08
        : isBob
        ? -0.82 - k * 0.05
        : -1.38 - k * 0.16;
      strands.push(
        makeFlowStrand(nextId++, az, 1.1 + k * 0.04, endY, {
          flare: isWavy ? 0.24 : 0.1,
          sweep: side * (isBob ? -0.14 : -0.06),
          waveAmp: isWavy ? 0.095 : 0.035,
          waveFreq: isWavy ? 2.8 : 1.6,
          curlEnd: isBob ? 0.18 : 0,
          width: k === 0 ? 0.72 : 0.92,
          slot: k === 0 ? 2 : 1,
          layer: k === 0 ? 'wispy' : 'cutout',
          lift: 0.11,
        }),
      );
    }
  }

  // 4. Bangs / fringe (curtain bangs, French bangs, or wispy short crop).
  if (preset === 'french-fringe') {
    for (let i = 0; i < 9; i++) {
      const t = (i / 8) * 2 - 1; // -1..1
      const az = t * 0.26 * Math.PI;
      const tipY = 0.26 + Math.abs(t) * -0.14 + (rand() - 0.5) * 0.05;
      strands.push(
        makeFlowStrand(nextId++, az, 1.18, tipY, {
          sweep: t * 0.16,
          waveAmp: 0.02,
          width: 0.56,
          slot: i % 2 === 0 ? 2 : 1,
          layer: i % 3 === 0 ? 'wispy' : 'cutout',
          lift: 0.11,
        }),
      );
    }
  } else if (preset === 'bob' || preset === 'short-textured') {
    for (let i = 0; i < 8; i++) {
      const t = (i / 7) * 2 - 1;
      const az = (t * 0.25 + 0.04) * Math.PI;
      const tipY = isShort ? 0.42 + (rand() - 0.5) * 0.1 : 0.30 + Math.abs(t) * -0.12;
      strands.push(
        makeFlowStrand(nextId++, az, 1.2, tipY, {
          sweep: 0.22 - t * 0.05,
          waveAmp: 0.025,
          width: isShort ? 0.58 : 0.62,
          slot: i % 2 === 0 ? 2 : 1,
          layer: 'cutout',
          lift: 0.12,
        }),
      );
    }
  } else {
    // Soft centre/side-parted curtain bangs that frame the forehead without blocking eyes.
    for (const side of [-1, 1]) {
      for (let i = 0; i < 4; i++) {
        const az = side * (0.04 + i * 0.075) * Math.PI;
        const tipY = 0.22 - i * 0.14;
        strands.push(
          makeFlowStrand(nextId++, az, 1.22, tipY, {
            sweep: side * (0.28 + i * 0.08),
            waveAmp: isWavy ? 0.04 : 0.02,
            width: 0.58,
            slot: i === 0 ? 2 : 1,
            layer: i === 0 ? 'wispy' : 'cutout',
            lift: 0.12,
          }),
        );
      }
    }
  }

  // 5. High ponytail tail cascading down the back!
  if (isPony) {
    // Gather crown smoothly toward the back knot.
    const knot: Vec3Tuple = [0, 0.52, -1.16];
    for (let i = 0; i < 16; i++) {
      const fan = (i / 15) * 2 - 1;
      const pts: Vec3Tuple[] = [];
      for (let s = 0; s <= 6; s++) {
        const t = s / 6;
        const y = knot[1] + 0.08 * Math.sin(t * Math.PI * 0.65) - t * 1.95;
        const z = knot[2] - 0.34 * Math.sin(t * Math.PI * 0.72) - t * 0.18 + Math.sin(t * 6 + i) * 0.04;
        const x = fan * (0.08 + Math.sin(t * Math.PI * 0.85) * 0.36) + Math.sin(t * 5 + i * 0.7) * 0.03;
        pts.push([x, y, z]);
      }
      strands.push({
        id: nextId++,
        points: pts,
        width: 0.95 + (rand() - 0.5) * 0.25,
        slot: i % 3 === 0 ? 2 : 1,
        layer: i % 4 === 0 ? 'wispy' : 'cutout',
      });
    }
  }

  return {
    strands,
    baseColor,
    sheen: isWavy ? 0.6 : 0.55,
    cardWidth: isShort ? 0.88 : 1.0,
    clumpDensity: isShort ? 2 : 3,
    volume: isWavy ? 0.14 : isBob ? 0.11 : 0.09,
    wave: isWavy ? 0.65 : isShort ? 0.22 : 0.18,
    hasScalpCap: true,
    presetName: HAIR_PRESETS.find((p) => p.id === preset)?.label ?? preset,
  };
}

/**
 * Convert an analyzed photo HairstyleProfile into real layered 3D hair cards
 * so automatic hair reconstruction also renders authentic anisotropic strands!
 */
export function generateGroomFromProfile(profile: HairstyleProfile): HairGroomData {
  // Short hair profiles (e.g. men's portraits) route automatically to a clean,
  // dry, matte tapered crop instead of dangling wet ribbon strips!
  if (profile.length < 0.08) {
    const preset: HairPresetId =
      profile.length < -0.22 ? 'mens-crew' :
      Math.abs(profile.parting) > 0.36 ? 'mens-sidepart' :
      profile.fringe > 0.42 ? 'mens-textured' :
      profile.fringe < 0.16 ? 'mens-slickback' :
      'mens-short';
    const base = buildMensPreset(preset, profile.color);
    return { ...base, presetName: profile.style };
  }

  const rand = mulberry32(Math.round((profile.length + 2) * 1000 + profile.fringe * 313 + profile.volume * 73));
  const strands: HairGuideStrand[] = [];
  let nextId = 1;

  // Map profile.length (-0.35 short .. 1.8 long) into normalized head endY (-0.38 .. -2.35).
  const endYBase = clamp(-0.78 - profile.length * 0.85, -2.4, -0.36);
  const lift = 0.06 + clamp(profile.volume, 0, 1.2) * 0.16;
  const sideEndY = clamp(-0.45 - profile.sideLock * 0.72 - Math.max(0, profile.length) * 0.45, -2.1, -0.32);

  // Back + side main curtain
  const count = 30;
  for (let i = 0; i < count; i++) {
    const frac = i / (count - 1);
    const az = 0.40 * Math.PI + frac * (1.20 * Math.PI);
    const jitter = (rand() - 0.5) * 0.08;
    const isBack = Math.cos(az) < -0.1;
    const endY = (isBack ? endYBase : sideEndY) + (rand() - 0.5) * 0.24;
    strands.push(
      makeFlowStrand(nextId++, az + jitter, 1.2, endY, {
        flare: 0.10 + profile.volume * 0.24,
        waveAmp: 0.03 + profile.volume * 0.06,
        waveFreq: 1.9 + rand() * 0.9,
        width: 1.16,
        slot: i % 3 === 0 ? 0 : 1,
        layer: 'cutout',
        lift,
      }),
    );
  }

  // Outer wispy depth layer
  for (let i = 0; i < 16; i++) {
    const frac = i / 15;
    const az = 0.34 * Math.PI + frac * (1.32 * Math.PI);
    strands.push(
      makeFlowStrand(nextId++, az + (rand() - 0.5) * 0.09, 1.28, endYBase + 0.16 + (rand() - 0.5) * 0.25, {
        flare: 0.14 + profile.volume * 0.28,
        waveAmp: 0.05 + profile.volume * 0.08,
        waveFreq: 2.3,
        width: 0.92,
        slot: i % 2 === 0 ? 2 : 3,
        layer: 'wispy',
        lift: lift + 0.06,
      }),
    );
  }

  // Side face-framing locks
  for (const side of [-1, 1]) {
    for (let k = 0; k < 3; k++) {
      const az = side * (0.28 + k * 0.085) * Math.PI;
      strands.push(
        makeFlowStrand(nextId++, az, 1.12, sideEndY - k * 0.08, {
          sweep: side * -0.08,
          waveAmp: 0.035,
          width: k === 0 ? 0.68 : 0.92,
          slot: k === 0 ? 2 : 1,
          layer: k === 0 ? 'wispy' : 'cutout',
          lift: lift + 0.02,
        }),
      );
    }
  }

  // Fringe / bangs guided by parting & fringe depth
  const hasBangs = profile.fringe > 0.25;
  const bangCount = hasBangs ? 9 : 6;
  const bangEndY = hasBangs ? clamp(0.58 - profile.fringe * 0.38, 0.22, 0.56) : 0.48;
  for (let i = 0; i < bangCount; i++) {
    const t = (i / Math.max(1, bangCount - 1)) * 2 - 1;
    const az = t * 0.27 * Math.PI;
    const partSweep = hasBangs
      ? profile.parting * 0.22 + t * 0.08
      : Math.sign(t || 1) * 0.34;
    strands.push(
      makeFlowStrand(nextId++, az, 1.2, bangEndY - Math.abs(t) * 0.12 + (rand() - 0.5) * 0.04, {
        sweep: partSweep,
        waveAmp: 0.02,
        width: 0.58,
        slot: i % 2 === 0 ? 2 : 1,
        layer: i % 3 === 0 ? 'wispy' : 'cutout',
        lift: lift + 0.02,
      }),
    );
  }

  return {
    strands,
    baseColor: profile.color,
    sheen: 0.55,
    cardWidth: 1.0,
    clumpDensity: 3,
    volume: lift,
    wave: 0.22 + profile.volume * 0.35,
    hasScalpCap: true,
    presetName: profile.style,
  };
}

/**
 * Append a single V-folded arched hair ribbon card into vertex buffers.
 * 3 vertices across width give curved 3D volume so locks stay crisp from 90° side views.
 */
interface RibbonBuffers {
  pos: number[];
  norm: number[];
  tan: number[];
  uv: number[];
  col: number[];
  tip: number[];
  idx: number[];
}

function emptyBuffers(): RibbonBuffers {
  return { pos: [], norm: [], tan: [], uv: [], col: [], tip: [], idx: [] };
}

const _p = new THREE.Vector3();
const _t = new THREE.Vector3();
const _out = new THREE.Vector3();
const _side = new THREE.Vector3();
const _n = new THREE.Vector3();
const _cTmp = new THREE.Color();

function appendHairCard(
  buf: RibbonBuffers,
  worldPts: THREE.Vector3[],
  skullCenter: THREE.Vector3,
  halfWidth: number,
  archDepth: number,
  slot: number,
  slotsTotal: number,
  tintHex: string | undefined,
  shadeMul: number,
  segments = 11,
): void {
  if (worldPts.length < 2) return;
  const curve = new THREE.CatmullRomCurve3(worldPts, false, 'centripetal', 0.5);
  const slotU0 = slot / slotsTotal + 0.004;
  const slotU1 = (slot + 1) / slotsTotal - 0.004;
  const slotUM = (slotU0 + slotU1) * 0.5;

  if (tintHex) {
    _cTmp.set(tintHex).multiplyScalar(shadeMul);
  } else {
    _cTmp.setRGB(shadeMul, shadeMul, shadeMul);
  }

  const baseVert = buf.pos.length / 3;
  const cols = 3; // left, spine (arched outward), right

  for (let s = 0; s <= segments; s++) {
    const v = s / segments;
    curve.getPoint(v, _p);
    curve.getTangent(v, _t).normalize();

    // Outward normal faces away from the skull center.
    _out.copy(_p).sub(skullCenter);
    if (_out.lengthSq() < 1e-6) _out.set(0, 0, 1);
    _out.normalize();
    // Orthonormalize outward against tangent.
    _out.addScaledVector(_t, -_out.dot(_t));
    if (_out.lengthSq() < 1e-6) _out.set(0, 0, 1);
    _out.normalize();

    // Side vector perpendicular to tangent and outward normal.
    _side.crossVectors(_t, _out).normalize();

    // Taper width subtly at root and gracefully at tip.
    const wProfile = (0.72 + 0.28 * Math.min(1, v / 0.14)) * (1.0 - Math.pow(v, 2.2) * 0.36);
    const hw = halfWidth * wProfile;
    const arch = archDepth * wProfile;

    for (let c = 0; c < cols; c++) {
      const across = c - 1; // -1 left, 0 center spine, +1 right
      const lift = c === 1 ? arch : -arch * 0.35;
      const vx = _p.x + _side.x * (across * hw) + _out.x * lift;
      const vy = _p.y + _side.y * (across * hw) + _out.y * lift;
      const vz = _p.z + _side.z * (across * hw) + _out.z * lift;
      buf.pos.push(vx, vy, vz);

      // V-folded vertex normals fan outward so each lock catches cylindrical light!
      _n.copy(_out).addScaledVector(_side, across * 0.42).normalize();
      buf.norm.push(_n.x, _n.y, _n.z);
      buf.tan.push(_t.x, _t.y, _t.z);

      const u = c === 0 ? slotU0 : c === 1 ? slotUM : slotU1;
      buf.uv.push(u, v);
      buf.col.push(_cTmp.r, _cTmp.g, _cTmp.b);
      buf.tip.push(v);
    }
  }

  for (let s = 0; s < segments; s++) {
    const r0 = baseVert + s * cols;
    const r1 = r0 + cols;
    // Left half quad
    buf.idx.push(r0, r1, r0 + 1, r0 + 1, r1, r1 + 1);
    // Right half quad
    buf.idx.push(r0 + 1, r1 + 1, r0 + 2, r0 + 2, r1 + 1, r1 + 2);
  }
}

function makeHairGeometry(buf: RibbonBuffers): THREE.BufferGeometry | null {
  if (buf.idx.length === 0) return null;
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(buf.pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(buf.norm, 3));
  geo.setAttribute('aTangent', new THREE.Float32BufferAttribute(buf.tan, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(buf.uv, 2));
  geo.setAttribute('aColor', new THREE.Float32BufferAttribute(buf.col, 3));
  geo.setAttribute('aTipWeight', new THREE.Float32BufferAttribute(buf.tip, 1));
  geo.setIndex(buf.idx);
  geo.computeBoundingSphere();
  return geo;
}

/**
 * Pure helper to map normalized head-ellipsoid coords into target world space.
 */
export function normToWorld(p: Vec3Tuple, target: HairHeadBounds, out?: THREE.Vector3): THREE.Vector3 {
  const rx = Math.max(1e-4, target.width * 0.5);
  const ry = Math.max(1e-4, target.height * 0.5);
  const rz = Math.max(1e-4, target.depth * 0.5);
  const cy = (target.minY + target.maxY) * 0.5;
  const v = out ?? new THREE.Vector3();
  return v.set(
    target.centerX + p[0] * rx,
    cy + p[1] * ry,
    target.centerZ + p[2] * rz,
  );
}

/**
 * Pure inverse mapping from world coordinates back into normalized head-ellipsoid space.
 */
export function worldToNorm(w: THREE.Vector3, target: HairHeadBounds): Vec3Tuple {
  const rx = Math.max(1e-4, target.width * 0.5);
  const ry = Math.max(1e-4, target.height * 0.5);
  const rz = Math.max(1e-4, target.depth * 0.5);
  const cy = (target.minY + target.maxY) * 0.5;
  return [
    (w.x - target.centerX) / rx,
    (w.y - cy) / ry,
    (w.z - target.centerZ) / rz,
  ];
}

/**
 * Build the complete 3D anisotropic hair card mesh group from `HairGroomData`.
 *
 * Output contains only 2 hair card draw calls (depth-writing cutout inner layer
 * + soft-alpha wispy outer layer) plus an optional scalp undercoat dome cap.
 */
export function buildHairFromGroom(
  groom: HairGroomData,
  target: HairHeadBounds,
  opts: { maxAnisotropy?: number } = {},
): BuiltHairGroom {
  const atlas = acquireHairCardAtlas(opts.maxAnisotropy ?? 4);
  const cutoutBuf = emptyBuffers();
  const wispyBuf = emptyBuffers();

  const rx = Math.max(1e-4, target.width * 0.5);
  const ry = Math.max(1e-4, target.height * 0.5);
  const rz = Math.max(1e-4, target.depth * 0.5);
  const cy = (target.minY + target.maxY) * 0.5;
  const skullCenter = new THREE.Vector3(target.centerX, cy, target.centerZ);
  const headRadius = (rx + ry + rz) / 3;
  const spring = createHairSpringState();
  const skull = { center: skullCenter, radii: new THREE.Vector3(rx, ry, rz) };

  const baseHalfW = headRadius * 0.145 * clamp(groom.cardWidth, 0.4, 2.0);
  const clumpCount = Math.max(0, Math.min(6, Math.round(groom.clumpDensity)));
  const waveAmp = clamp(groom.wave, 0, 1.8) * 0.045;
  let cardCount = 0;

  for (const strand of groom.strands) {
    if (strand.points.length < 2) continue;
    const rand = mulberry32(strand.id * 48611 + 17);
    const widthMul = clamp(strand.width ?? 1.0, 0.35, 2.4);
    const primarySlot = strand.slot ?? 1;
    const primaryLayer = strand.layer ?? (primarySlot >= 3 ? 'wispy' : 'cutout');
    const targetBuf = primaryLayer === 'wispy' ? wispyBuf : cutoutBuf;

    // 1. Primary guide card.
    const corePts = strand.points.map((pt, i) => {
      const t = i / (strand.points.length - 1);
      const lift = groom.volume * 0.25 * Math.sin(t * Math.PI * 0.8);
      const wv = Math.sin(t * Math.PI * 2.5 + strand.id) * waveAmp * t;
      const np = projectOutsideSkull([pt[0] + wv, pt[1], pt[2] + lift * Math.sign(pt[2] || 1)], 1.03);
      return normToWorld(np, target);
    });
    appendHairCard(
      targetBuf,
      corePts,
      skullCenter,
      baseHalfW * widthMul,
      baseHalfW * widthMul * 0.22,
      primarySlot,
      atlas.slots,
      strand.color,
      0.92 + rand() * 0.16,
      11,
    );
    cardCount++;

    // 2. Interpolated child strands around the guide (like Blender Hair Curves / XGen).
    for (let c = 0; c < clumpCount; c++) {
      const isFlyaway = c === clumpCount - 1 && clumpCount >= 2;
      const offX = (rand() - 0.5) * 0.14;
      const offZ = (rand() - 0.5) * 0.12;
      const offLift = (isFlyaway ? 0.045 : 0.01 + rand() * 0.03) + groom.volume * 0.12;
      const lenKeep = isFlyaway ? 0.88 + rand() * 0.2 : 0.82 + rand() * 0.24;
      const wavePhase = rand() * Math.PI * 2;
      const childWave = waveAmp * (isFlyaway ? 1.55 : 0.85);
      const childPts: THREE.Vector3[] = [];
      const nPts = strand.points.length;

      for (let i = 0; i < nPts; i++) {
        const t = i / (nPts - 1);
        const srcIdx = Math.min(nPts - 1, Math.floor(t * (nPts - 1)));
        const p0 = strand.points[srcIdx];
        const ySpan = p0[1] - strand.points[0][1];
        const spread = 0.25 + 0.75 * t;
        const wx = p0[0] + offX * spread + Math.sin(t * Math.PI * 2.6 + wavePhase) * childWave * t;
        const wy = strand.points[0][1] + ySpan * lenKeep;
        const wz = p0[2] + offZ * spread + Math.cos(t * Math.PI * 2.2 + wavePhase) * childWave * 0.6 * t;
        const lenOut = Math.sqrt(wx * wx + wz * wz) || 1;
        const lifted: Vec3Tuple = projectOutsideSkull(
          [wx + (wx / lenOut) * offLift * t, wy, wz + (wz / lenOut) * offLift * t],
          1.032,
        );
        childPts.push(normToWorld(lifted, target));
      }

      const childSlot: 0 | 1 | 2 | 3 = isFlyaway ? 3 : ((c + primarySlot) % 3) as 0 | 1 | 2;
      const childBuf = isFlyaway ? wispyBuf : cutoutBuf;
      const cw = baseHalfW * widthMul * (isFlyaway ? 0.62 : 0.78 + rand() * 0.25);
      appendHairCard(
        childBuf,
        childPts,
        skullCenter,
        cw,
        cw * 0.22,
        childSlot,
        atlas.slots,
        strand.color,
        0.78 + rand() * 0.34,
        10,
      );
      cardCount++;
    }
  }

  const group = new THREE.Group();
  group.name = 'groomedHair';
  group.userData.generatedHair = true;

  const handles: HairShaderMaterialHandle[] = [];
  const baseColor = new THREE.Color(groom.baseColor);
  const scalpColor = baseColor.clone().multiplyScalar(0.32);

  // Subtle dark scalp cap underneath roots prevents bald skin peeking through gaps.
  let capMesh: THREE.Mesh | null = null;
  if (groom.hasScalpCap !== false) {
    const capGeo = new THREE.SphereGeometry(1.018, 36, 22, 0, Math.PI * 2, 0, Math.PI * 0.56);
    capGeo.scale(rx, ry, rz);
    const capMat = new THREE.MeshStandardMaterial({
      color: scalpColor,
      roughness: 0.9,
      metalness: 0.02,
      side: THREE.DoubleSide,
    });
    capMesh = new THREE.Mesh(capGeo, capMat);
    capMesh.position.set(target.centerX, cy + ry * 0.04, target.centerZ - rz * 0.05);
    capMesh.rotation.x = -0.34;
    capMesh.name = 'groom-scalp-cap';
    capMesh.userData.generatedHair = true;
    capMesh.renderOrder = 1;
    group.add(capMesh);
  }

  const cutoutGeo = makeHairGeometry(cutoutBuf);
  if (cutoutGeo) {
    const h = createHairShaderMaterial({
      atlas,
      color: groom.baseColor,
      sheen: groom.sheen,
      pass: 'cutout',
      alphaTest: 0.30,
      swayAmp: headRadius * 0.028,
      skull,
    });
    handles.push(h);
    const m = new THREE.Mesh(cutoutGeo, h.material);
    m.name = 'groom-hair-cutout';
    m.frustumCulled = false;
    m.userData.generatedHair = true;
    m.renderOrder = 3;
    group.add(m);
  }

  const wispyGeo = makeHairGeometry(wispyBuf);
  if (wispyGeo) {
    const h = createHairShaderMaterial({
      atlas,
      color: groom.baseColor,
      sheen: groom.sheen,
      pass: 'wispy',
      swayAmp: headRadius * 0.042,
      skull,
    });
    handles.push(h);
    const m = new THREE.Mesh(wispyGeo, h.material);
    m.name = 'groom-hair-wispy';
    m.frustumCulled = false;
    m.userData.generatedHair = true;
    m.renderOrder = 4;
    group.add(m);
  }

  return {
    group,
    handles,
    strandCount: groom.strands.length,
    cardCount,
    setColor: (hex: string) => {
      handles.forEach((h) => h.setColor(hex));
      if (capMesh) {
        (capMesh.material as THREE.MeshStandardMaterial).color.set(hex).multiplyScalar(0.32);
      }
    },
    setSheen: (sheen: number) => {
      handles.forEach((h) => h.setSheen(sheen));
    },
    setSway: (timeSec: number, amp?: number) => {
      handles.forEach((h, i) => h.setSway(timeSec, amp !== undefined ? amp * (i === 1 ? 1.45 : 1) : undefined));
    },
    setPose: (timeSec, yaw, pitch, roll, enabled) => {
      stepHairSpring(spring, yaw, pitch, roll, timeSec, 12, 0.72, enabled);
      const lag = (target: number, value: number) => enabled ? clamp(value - target, -0.06, 0.06) : 0;
      handles.forEach((h, i) => {
        h.setMotion(-lag(pitch, spring.pitch), lag(yaw, spring.yaw), -lag(roll, spring.roll));
        h.setSway(Number.isFinite(timeSec) ? timeSec : 0,
          enabled ? headRadius * (i === 1 ? 0.042 : 0.028) : 0);
      });
    },
    setClearance: (value) => {
      handles.forEach((h) => h.setClearance(value));
    },
    dispose: () => {
      group.parent?.remove(group);
      group.traverse((o) => {
        const m = o as THREE.Mesh;
        if (!m.isMesh) return;
        m.geometry.dispose();
        ([] as THREE.Material[]).concat(m.material).forEach((x) => x.dispose());
      });
      atlas.dispose();
    },
  };
}
