import * as THREE from 'three';
import type { FaceLandmarks } from '../core/types';
import {
  projectOutsideSkull,
  type HairGroomData,
  type HairGuideStrand,
  type HairHeadBounds,
  type Vec3Tuple,
} from './hairStrandEngine';

/**
 * High-precision Parametric 3D Hairstyle Specification (`avatar3d.hair.v2`).
 *
 * Fully backwards-compatible with `avatar3d.hair.v1` and raw `avatar3d.groom.v1`.
 * Exports exact live 3D skull ellipsoid & facial anchor geometry into the
 * external AI prompt so vision models (Gemini / ChatGPT / Claude, etc.) can
 * reconstruct accurate, distortion-free hairstyles across men and women —
 * from skin fades, crew cuts, side parts, comma hair, slick-backs, and messy
 * crops to layered bobs, wolf cuts, hime cuts, afro curls, buns, ponytails,
 * twintails, and braids — with zero impact on real-time lip-sync performance.
 */

export const HAIR_SCHEMA_ID = 'avatar3d.hair.v2' as const;
export const HAIR_SCHEMA_V1 = 'avatar3d.hair.v1' as const;

export type HairFinishMode = 'matte' | 'natural' | 'silky' | 'wet';
export type HairFadeType = 'none' | 'taper' | 'low' | 'mid' | 'high' | 'undercut';
export type HairPartingType = 'center' | 'left' | 'right' | 'none';
export type HairHighlightStyle = 'none' | 'balayage' | 'babylights' | 'chunky' | 'inner' | 'money-piece';

export type HairBaseStyle =
  | 'mens-short'
  | 'crew-cut'
  | 'side-part'
  | 'textured-crop'
  | 'comma-hair'
  | 'slick-back'
  | 'wolf-cut'
  | 'hime-cut'
  | 'straight'
  | 'wavy'
  | 'curly'
  | 'bob'
  | 'short-crop'
  | 'pixie'
  | 'layered'
  | 'ponytail'
  | 'bun'
  | 'twintails'
  | 'afro';

export type HairBangStyle =
  | 'none'
  | 'buzz'
  | 'full'
  | 'wispy'
  | 'air'
  | 'curtain'
  | 'side-swept'
  | 'choppy'
  | 'comma'
  | 'pompadour';

export type HairExtraType =
  | 'ponytail'
  | 'low-ponytail'
  | 'bun'
  | 'high-bun'
  | 'low-bun'
  | 'man-bun'
  | 'top-knot'
  | 'twintails'
  | 'braid-left'
  | 'braid-right'
  | 'ahoge';

/**
 * Exact 3D skull ellipsoid & facial anchor geometry exported to external AIs.
 * Coordinates inside `normalized` obey the exact hair-engine convention:
 *   (0,0,0) = skull center
 *   x = ±1  = left/right temple surface (+X = avatar's right / viewer's right facing +Z)
 *   y = +1  = crown top, y = -1 = chin bottom
 *   z = +1  = face front (+Z), z = -1 = back of skull (-Z)
 */
export interface SkullGeometrySpec {
  worldUnits: {
    width: number;
    height: number;
    depth: number;
    rx: number;
    ry: number;
    rz: number;
    centerY: number;
  };
  aspectRatios: {
    widthToHeight: number;
    depthToHeight: number;
    widthToDepth: number;
  };
  normalizedAnchors: {
    crownTopY: number;
    hairlineY: number;
    browY: number;
    eyeY: number;
    noseTipY: number;
    mouthY: number;
    chinBottomY: number;
    earCenterY: number;
    earZ: number;
    neckTopY: number;
    shoulderY: number;
    safeFaceOvalHalfWidth: number;
  };
  safeClearanceMinRadius: number;
}

export interface ParametricHairExtra {
  type: HairExtraType;
  /** Height on head (-0.6 nape .. 1.2 crown top). */
  height?: number;
  /** Lateral offset (-1.1 left .. 1.1 right). */
  sideOffset?: number;
  /** Length in face heights (0.2..2.8). */
  length?: number;
  /** Fullness/radius multiplier (0.4..2.0). */
  volume?: number;
  /** Wave/curl amplitude (0..1.6). */
  wave?: number;
  color?: string;
}

export interface ParametricZoneTop {
  /** Top hair length (0.05 buzz .. 0.35 short .. 0.75 medium .. 1.6 long). */
  length: number;
  /** Lift above skull surface (0.01 buzz .. 0.35 voluminous/pompadour). */
  volume: number;
  /** Direction top hair sweeps in degrees: 0 = forward (+Z), 90 = right (+X), -90 = left (-X), ±180 = slicked back (-Z). */
  sweepAzimuthDeg: number;
  /** Vertical stance: -1 = flat down hugging head, 0 = natural fall, +1 = lifted/spiky upward. */
  sweepPitch: number;
  /** Choppy separation / messy texture (0 sleek .. 1 spiky/textured). */
  texture: number;
  /** Wave amplitude (0..1.4). */
  waveAmp: number;
  /** Wave frequency cycles (0.8..4.5). */
  waveFreq: number;
  /** Guide strand count on top crown (10..42). */
  density: number;
}

export interface ParametricZoneFront {
  style: HairBangStyle;
  /** 0 exposed hairline .. 0.50 eyebrows .. 0.85 eye bridge .. 1.2 cheekbones. */
  length: number;
  /** Forehead coverage ratio (0.25..1.0). */
  width: number;
  /** -1 swept left .. 1 swept right. */
  sweep: number;
  /** Forehead root lift (0..0.30). */
  lift: number;
  /** Inward curl curve for Korean comma bangs (-1 strong left .. 0 none .. 1 strong bilateral). */
  commaCurve: number;
  /** Central/parting gap width (0 closed full bangs .. 1 wide parted curtain). */
  splitRatio: number;
  /** Asymmetric left/right length offset (-0.5..0.5). */
  asymmetry: number;
  /** 0 blunt thick cut .. 1 airy razor-feathered tips. */
  tipTaper: number;
  /** Fringe guide strand count (3..18). */
  density: number;
}

export interface ParametricZoneSide {
  /** Side hair length below eye level (-0.3 above ear .. 0.2 ear .. 0.9 jaw .. 1.8 chest). */
  length: number;
  /** 0 full un-faded side .. 1 skin-close faded temple. */
  fade: number;
  /** Outward fullness/width (0 tight .. 0.40 fluffy). */
  volume: number;
  /** -0.5 swept forward onto cheek .. 0 straight down .. 1.0 combed cleanly backward. */
  sweepBack: number;
  /** 0 flared away from cheek .. 1 hugging cheekbone closely. */
  hugCheek: number;
  /** Vertical layering tiers (1..3). */
  layers: number;
  /** Lock count on this side (2..10). */
  lockCount: number;
  /** Wave amplitude (0..1.4). */
  waveAmp: number;
}

export interface ParametricZoneBack {
  /** Back hair length below chin (-0.45 high cropped .. 0.1 bob .. 1.0 shoulder .. 2.4 waist). */
  length: number;
  /** 0 full un-faded nape .. 1 high skin-faded nape. */
  fade: number;
  /** Crown/occipital puffiness (0 flat .. 0.38 full). */
  volume: number;
  /** Layer tiers (1..3). */
  layers: number;
  /** 0 blunt square hem .. 0.65 tapered V-shape. */
  taper: number;
  /** Outward skirt flare (0 tight .. 0.55 wide fluffy). */
  flare: number;
  /** Bottom tip curl (-0.45 inward bob .. 0 straight .. 0.45 outward flip). */
  endCurl: number;
  /** Left/right back length asymmetry (-0.35..0.35). */
  asymmetry: number;
  /** Main back curtain guide strands (16..46). */
  density: number;
  /** Wave amplitude (0..1.4). */
  waveAmp: number;
}

export interface ParametricHairRecipe {
  schema: typeof HAIR_SCHEMA_ID | typeof HAIR_SCHEMA_V1;
  meta?: {
    name?: string;
    description?: string;
    genderHint?: 'male' | 'female' | 'unisex';
    author?: string;
  };
  /** Optional snapshot of the target skull geometry used when authoring. */
  skullRef?: Partial<SkullGeometrySpec['aspectRatios'] & { hairlineY: number }>;
  palette: {
    baseColor: string;
    rootColor?: string;
    midColor?: string;
    tipColor?: string;
    highlightColor?: string;
    highlightMix?: number;
    highlightStyle?: HairHighlightStyle;
    /** Natural gray/silver hair blend ratio (0..0.65). */
    saltPepper?: number;
    sheen?: number;
  };
  finish?: {
    mode: HairFinishMode;
    /** Root ambient occlusion depth (0.2..1.0). */
    rootAO?: number;
    /** Per-strand dark/light contrast (0..1). */
    strandContrast?: number;
  };
  hairline?: {
    /** Forehead hairline normalized Y (0.35 low .. 0.88 high receding). */
    frontHeight: number;
    /** Widow's peak dip (0 flat .. 0.25 pronounced peak). */
    peak?: number;
    /** Forehead temple width (0.5 narrow .. 1.05 wide). */
    templeWidth?: number;
    /** Sideburn tip length below ear center (-0.2 .. 0.45). */
    sideburnLength?: number;
    /** Rear nape hairline Y (-0.85 low .. 0.20 high buzz). */
    napeHeight?: number;
  };
  fade?: {
    type: HairFadeType;
    /** Normalized Y where fade transitions into longer top/upper hair (-0.45..0.75). */
    blendHeight: number;
    /** Shortest clipped length inside fade (0.01 skin .. 0.35 scissor short). */
    baseLength: number;
  };
  shape: {
    baseStyle: HairBaseStyle;
    parting: HairPartingType;
    partOffset?: number;
    crownVolume?: number;
    sideVolume?: number;
    cardWidth?: number;
    clumpDensity?: number;
    waveAmplitude?: number;
    waveFrequency?: number;
    endCurl?: number;
    hasScalpCap?: boolean;
  };
  /** High-precision v2 per-zone controls. */
  zones?: {
    top: ParametricZoneTop;
    front: ParametricZoneFront;
    leftSide: ParametricZoneSide;
    rightSide: ParametricZoneSide;
    back: ParametricZoneBack;
  };
  /** Optional 8-point or 16-point 360° silhouette override multipliers (index 0 = front +Z, CCW). */
  profileCurve?: {
    lengthMultipliers?: number[];
    flareMultipliers?: number[];
  };
  /** Legacy v1 convenience blocks (auto-synced to `zones` during sanitization). */
  bangs: {
    style: HairBangStyle;
    length: number;
    width?: number;
    sweep?: number;
    density?: number;
    lift?: number;
  };
  sides: {
    leftLength: number;
    rightLength: number;
    hugCheek?: number;
    layers?: number;
    lockCount?: number;
    sweep?: number;
  };
  back: {
    length: number;
    layers?: number;
    taper?: number;
    flare?: number;
    density?: number;
    asymmetry?: number;
  };
  extras?: ParametricHairExtra[];
  customStrands?: HairGuideStrand[];
}

export interface ParsedHairImport {
  kind: 'parametric' | 'groom';
  groom: HairGroomData;
  recipe?: ParametricHairRecipe;
  warnings: string[];
  label: string;
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const round3 = (v: number) => Math.round(v * 1000) / 1000;
const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const num = (v: unknown, fallback: number, lo: number, hi: number): number => {
  const n = typeof v === 'number' ? v : typeof v === 'string' ? Number(v) : NaN;
  return Number.isFinite(n) ? clamp(n, lo, hi) : fallback;
};
const str = (v: unknown, fallback: string): string => (typeof v === 'string' && v.trim() ? v.trim() : fallback);

function safeHex(v: unknown, fallback: string): string {
  if (typeof v !== 'string') return fallback;
  const s = v.trim();
  if (/^#[0-9a-fA-F]{6}$/.test(s)) return s.toLowerCase();
  if (/^#[0-9a-fA-F]{3}$/.test(s)) {
    return `#${s[1]}${s[1]}${s[2]}${s[2]}${s[3]}${s[3]}`.toLowerCase();
  }
  return fallback;
}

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
 * Extract exact live 3D skull ellipsoid & facial anchor parameters to give
 * external AIs exact geometric awareness (zero clipping, zero distortion).
 */
export function extractSkullGeometrySpec(
  target: HairHeadBounds | null | undefined,
  landmarks?: FaceLandmarks | null,
): SkullGeometrySpec {
  const width = Math.max(0.05, target?.width ?? 0.19);
  const height = Math.max(0.05, target?.height ?? 0.24);
  const depth = Math.max(0.05, target?.depth ?? 0.205);
  const rx = width * 0.5;
  const ry = height * 0.5;
  const rz = depth * 0.5;
  const centerY = target ? (target.minY + target.maxY) * 0.5 : 1.56;

  // Derive normalized vertical anchors from MediaPipe landmarks when present.
  let hairlineY = 0.68;
  let browY = 0.34;
  let eyeY = 0.16;
  let noseTipY = -0.18;
  let mouthY = -0.48;
  let chinBottomY = -0.95;

  if (landmarks) {
    const faceTopP = landmarks.faceTop?.y ?? (landmarks.leftEye.y + landmarks.rightEye.y) * 0.5 - (landmarks.chinBottom.y - landmarks.leftEye.y) * 0.85;
    const chinP = landmarks.chinBottom.y;
    const span = Math.max(60, chinP - faceTopP);
    const mapY = (py: number) => clamp(0.76 - ((py - faceTopP) / span) * 1.72, -1.05, 0.92);
    const eyeMid = (landmarks.leftEye.y + landmarks.rightEye.y) * 0.5;
    hairlineY = round3(mapY(faceTopP));
    eyeY = round3(mapY(eyeMid));
    browY = round3(clamp(eyeY + 0.18, eyeY + 0.08, hairlineY - 0.10));
    noseTipY = round3(mapY(eyeMid + (chinP - eyeMid) * 0.42));
    mouthY = round3(mapY(landmarks.upperLip?.y ?? (eyeMid + (chinP - eyeMid) * 0.68)));
    chinBottomY = round3(mapY(chinP));
  }

  return {
    worldUnits: {
      width: round3(width),
      height: round3(height),
      depth: round3(depth),
      rx: round3(rx),
      ry: round3(ry),
      rz: round3(rz),
      centerY: round3(centerY),
    },
    aspectRatios: {
      widthToHeight: round3(width / height),
      depthToHeight: round3(depth / height),
      widthToDepth: round3(width / depth),
    },
    normalizedAnchors: {
      crownTopY: 1.0,
      hairlineY,
      browY,
      eyeY,
      noseTipY,
      mouthY,
      chinBottomY,
      earCenterY: round3(eyeY - 0.12),
      earZ: -0.05,
      neckTopY: -1.12,
      shoulderY: -2.02,
      safeFaceOvalHalfWidth: 0.72,
    },
    safeClearanceMinRadius: 1.045,
  };
}

/**
 * Default high-precision v2 recipe (dry natural men's or women's starting template).
 */
export function createDefaultHairRecipe(baseColor = '#2b211b', genderHint: 'male' | 'female' | 'unisex' = 'male'): ParametricHairRecipe {
  if (genderHint === 'female') {
    return {
      schema: HAIR_SCHEMA_ID,
      meta: { name: '自然层次长发', description: '干爽柔顺垂肩层次发，配轻薄八字刘海', genderHint: 'female' },
      palette: { baseColor, rootColor: baseColor, highlightMix: 0.10, highlightStyle: 'balayage', saltPepper: 0, sheen: 0.42 },
      finish: { mode: 'natural', rootAO: 0.65, strandContrast: 0.35 },
      hairline: { frontHeight: 0.68, peak: 0.02, templeWidth: 0.85, sideburnLength: 0.05, napeHeight: -0.58 },
      fade: { type: 'none', blendHeight: -0.5, baseLength: 0.3 },
      shape: { baseStyle: 'layered', parting: 'center', partOffset: 0, crownVolume: 0.11, sideVolume: 0.14, cardWidth: 1.0, clumpDensity: 3, waveAmplitude: 0.18, waveFrequency: 2.0, endCurl: -0.08, hasScalpCap: true },
      zones: {
        top: { length: 1.15, volume: 0.10, sweepAzimuthDeg: 180, sweepPitch: -0.65, texture: 0.25, waveAmp: 0.16, waveFreq: 2.0, density: 22 },
        front: { style: 'curtain', length: 0.56, width: 0.72, sweep: 0, lift: 0.10, commaCurve: 0.15, splitRatio: 0.35, asymmetry: 0, tipTaper: 0.65, density: 9 },
        leftSide: { length: 1.15, fade: 0, volume: 0.12, sweepBack: 0.06, hugCheek: 0.58, layers: 2, lockCount: 4, waveAmp: 0.15 },
        rightSide: { length: 1.15, fade: 0, volume: 0.12, sweepBack: 0.06, hugCheek: 0.58, layers: 2, lockCount: 4, waveAmp: 0.15 },
        back: { length: 1.15, fade: 0, volume: 0.10, layers: 2, taper: 0.18, flare: 0.18, endCurl: -0.08, asymmetry: 0, density: 28, waveAmp: 0.18 },
      },
      bangs: { style: 'curtain', length: 0.56, width: 0.72, sweep: 0, density: 9, lift: 0.10 },
      sides: { leftLength: 1.15, rightLength: 1.15, hugCheek: 0.58, layers: 2, lockCount: 4, sweep: 0.06 },
      back: { length: 1.15, layers: 2, taper: 0.18, flare: 0.18, density: 28, asymmetry: 0 },
      extras: [],
    };
  }

  return {
    schema: HAIR_SCHEMA_ID,
    meta: { name: '男士干爽微分碎盖', description: '哑光蓬松顶发配两侧渐层收紧，清爽立体', genderHint: 'male' },
    palette: { baseColor, rootColor: baseColor, highlightMix: 0, highlightStyle: 'none', saltPepper: 0, sheen: 0.28 },
    finish: { mode: 'matte', rootAO: 0.72, strandContrast: 0.38 },
    hairline: { frontHeight: 0.66, peak: 0.03, templeWidth: 0.88, sideburnLength: 0.06, napeHeight: -0.22 },
    fade: { type: 'mid', blendHeight: 0.12, baseLength: 0.05 },
    shape: { baseStyle: 'textured-crop', parting: 'center', partOffset: 0.08, crownVolume: 0.10, sideVolume: 0.04, cardWidth: 1.08, clumpDensity: 2, waveAmplitude: 0.16, waveFrequency: 1.6, endCurl: -0.04, hasScalpCap: true },
    zones: {
      top: { length: 0.38, volume: 0.11, sweepAzimuthDeg: 18, sweepPitch: -0.15, texture: 0.62, waveAmp: 0.16, waveFreq: 1.6, density: 26 },
      front: { style: 'choppy', length: 0.44, width: 0.78, sweep: 0.10, lift: 0.09, commaCurve: 0, splitRatio: 0.12, asymmetry: 0.04, tipTaper: 0.62, density: 11 },
      leftSide: { length: 0.04, fade: 0.78, volume: 0.02, sweepBack: 0.25, hugCheek: 0.92, layers: 1, lockCount: 3, waveAmp: 0.04 },
      rightSide: { length: 0.04, fade: 0.78, volume: 0.02, sweepBack: 0.25, hugCheek: 0.92, layers: 1, lockCount: 3, waveAmp: 0.04 },
      back: { length: -0.24, fade: 0.72, volume: 0.05, layers: 1, taper: 0.35, flare: 0.02, endCurl: 0, asymmetry: 0, density: 24, waveAmp: 0.06 },
    },
    bangs: { style: 'choppy', length: 0.44, width: 0.78, sweep: 0.10, density: 11, lift: 0.09 },
    sides: { leftLength: 0.04, rightLength: 0.04, hugCheek: 0.92, layers: 1, lockCount: 3, sweep: 0.25 },
    back: { length: -0.24, layers: 1, taper: 0.35, flare: 0.02, density: 24, asymmetry: 0 },
    extras: [],
  };
}

const VALID_STYLES: HairBaseStyle[] = [
  'mens-short', 'crew-cut', 'side-part', 'textured-crop', 'comma-hair', 'slick-back',
  'wolf-cut', 'hime-cut', 'straight', 'wavy', 'curly', 'bob', 'short-crop', 'pixie',
  'layered', 'ponytail', 'bun', 'twintails', 'afro',
];
const VALID_PARTINGS: HairPartingType[] = ['center', 'left', 'right', 'none'];
const VALID_BANGS: HairBangStyle[] = ['none', 'buzz', 'full', 'wispy', 'air', 'curtain', 'side-swept', 'choppy', 'comma', 'pompadour'];
const VALID_FINISH: HairFinishMode[] = ['matte', 'natural', 'silky', 'wet'];
const VALID_FADES: HairFadeType[] = ['none', 'taper', 'low', 'mid', 'high', 'undercut'];
const VALID_HL_STYLES: HairHighlightStyle[] = ['none', 'balayage', 'babylights', 'chunky', 'inner', 'money-piece'];
const VALID_EXTRAS: HairExtraType[] = [
  'ponytail', 'low-ponytail', 'bun', 'high-bun', 'low-bun', 'man-bun', 'top-knot', 'twintails', 'braid-left', 'braid-right', 'ahoge',
];

function isMensStyle(s: HairBaseStyle): boolean {
  return s === 'mens-short' || s === 'crew-cut' || s === 'side-part' || s === 'textured-crop' || s === 'comma-hair' || s === 'slick-back';
}

/**
 * Sanitize & upgrade any v1/v2 untrusted AI JSON object into a complete, clamped `ParametricHairRecipe` (v2).
 */
export function sanitizeHairRecipe(raw: unknown): { recipe: ParametricHairRecipe; warnings: string[] } {
  const warnings: string[] = [];
  const o = isObj(raw) ? raw : {};

  const metaIn = isObj(o.meta) ? o.meta : {};
  const palIn = isObj(o.palette) ? o.palette : {};
  const finishIn = isObj(o.finish) ? o.finish : {};
  const hlIn = isObj(o.hairline) ? o.hairline : {};
  const fadeIn = isObj(o.fade) ? o.fade : {};
  const shapeIn = isObj(o.shape) ? o.shape : {};
  const bangsIn = isObj(o.bangs) ? o.bangs : {};
  const sidesIn = isObj(o.sides) ? o.sides : {};
  const backIn = isObj(o.back) ? o.back : {};
  const zonesIn = isObj(o.zones) ? o.zones : {};
  const zTopIn = isObj(zonesIn.top) ? zonesIn.top : {};
  const zFrontIn = isObj(zonesIn.front) ? zonesIn.front : {};
  const zLeftIn = isObj(zonesIn.leftSide) ? zonesIn.leftSide : {};
  const zRightIn = isObj(zonesIn.rightSide) ? zonesIn.rightSide : {};
  const zBackIn = isObj(zonesIn.back) ? zonesIn.back : {};

  const baseStyleRaw = str(shapeIn.baseStyle, 'textured-crop') as HairBaseStyle;
  const baseStyle: HairBaseStyle = VALID_STYLES.includes(baseStyleRaw) ? baseStyleRaw : (
    warnings.push(`未识别发型 baseStyle="${baseStyleRaw}"，已回退为 textured-crop`),
    'textured-crop'
  );
  const maleDefault = isMensStyle(baseStyle) || metaIn.genderHint === 'male';
  const def = createDefaultHairRecipe('#2b211b', maleDefault ? 'male' : 'female');
  const defZ = def.zones!;

  const partingRaw = str(shapeIn.parting, def.shape.parting) as HairPartingType;
  const parting = VALID_PARTINGS.includes(partingRaw) ? partingRaw : 'center';

  const finishRaw = str(finishIn.mode, maleDefault ? 'matte' : 'natural') as HairFinishMode;
  const finishMode = VALID_FINISH.includes(finishRaw) ? finishRaw : (maleDefault ? 'matte' : 'natural');

  const fadeRaw = str(fadeIn.type, maleDefault ? 'mid' : 'none') as HairFadeType;
  const fadeType = VALID_FADES.includes(fadeRaw) ? fadeRaw : 'none';

  const hlStyleRaw = str(palIn.highlightStyle, 'none') as HairHighlightStyle;
  const highlightStyle = VALID_HL_STYLES.includes(hlStyleRaw) ? hlStyleRaw : 'none';

  const legacyBangRaw = str(zFrontIn.style ?? bangsIn.style, defZ.front.style) as HairBangStyle;
  const bangStyle = VALID_BANGS.includes(legacyBangRaw) ? legacyBangRaw : defZ.front.style;

  // Map finish mode -> sensible default sheen when AI omits explicit sheen.
  const sheenByFinish = finishMode === 'matte' ? 0.24 : finishMode === 'natural' ? 0.40 : finishMode === 'silky' ? 0.62 : 0.92;

  // Sync legacy v1 fields with v2 `zones` cleanly (v2 zones take precedence when provided).
  const hasExplicitZones = Object.keys(zonesIn).length > 0;
  const baseBackLen = num(zBackIn.length ?? backIn.length, defZ.back.length, -0.45, 2.5);
  const baseWave = num(shapeIn.waveAmplitude, def.shape.waveAmplitude ?? 0.16, 0, 1.4);
  const baseWaveFreq = num(shapeIn.waveFrequency, def.shape.waveFrequency ?? 1.8, 0.8, 4.5);

  // Derive top sweep angle from style if AI didn't explicitly specify sweepAzimuthDeg.
  const defaultAz =
    baseStyle === 'slick-back' ? 180 :
    baseStyle === 'side-part' ? (parting === 'right' ? -115 : 115) :
    baseStyle === 'crew-cut' ? 0 :
    maleDefault ? 15 : 180;
  const defaultPitch =
    baseStyle === 'slick-back' ? 0.35 :
    baseStyle === 'side-part' ? 0.25 :
    baseStyle === 'crew-cut' ? 0.4 :
    maleDefault ? -0.1 : -0.65;

  const sideFadeDefault = fadeType === 'undercut' ? 0.92 : fadeType === 'high' ? 0.85 : fadeType === 'mid' ? 0.72 : fadeType === 'low' ? 0.48 : fadeType === 'taper' ? 0.35 : 0;

  const top: ParametricZoneTop = {
    length: num(zTopIn.length, hasExplicitZones ? defZ.top.length : clamp(baseBackLen > 0.25 ? baseBackLen * 0.9 : 0.38, 0.05, 1.8), 0.04, 2.0),
    volume: num(zTopIn.volume ?? shapeIn.crownVolume, defZ.top.volume, 0.0, 0.38),
    sweepAzimuthDeg: num(zTopIn.sweepAzimuthDeg, defaultAz, -180, 180),
    sweepPitch: num(zTopIn.sweepPitch, defaultPitch, -1, 1),
    texture: num(zTopIn.texture, baseStyle === 'textured-crop' ? 0.7 : baseStyle === 'crew-cut' ? 0.15 : 0.35, 0, 1),
    waveAmp: num(zTopIn.waveAmp, baseWave, 0, 1.4),
    waveFreq: num(zTopIn.waveFreq, baseWaveFreq, 0.8, 4.5),
    density: Math.round(num(zTopIn.density, defZ.top.density, 10, 42)),
  };

  const front: ParametricZoneFront = {
    style: bangStyle,
    length: num(zFrontIn.length ?? bangsIn.length, defZ.front.length, 0, 1.25),
    width: num(zFrontIn.width ?? bangsIn.width, defZ.front.width, 0.25, 1.0),
    sweep: num(zFrontIn.sweep ?? bangsIn.sweep, defZ.front.sweep, -1, 1),
    lift: num(zFrontIn.lift ?? bangsIn.lift, defZ.front.lift, 0, 0.30),
    commaCurve: num(zFrontIn.commaCurve, baseStyle === 'comma-hair' ? 0.75 : 0, -1, 1),
    splitRatio: num(zFrontIn.splitRatio, bangStyle === 'curtain' ? 0.35 : bangStyle === 'comma' ? 0.42 : 0.08, 0, 1),
    asymmetry: num(zFrontIn.asymmetry, 0, -0.5, 0.5),
    tipTaper: num(zFrontIn.tipTaper, bangStyle === 'air' || bangStyle === 'wispy' ? 0.82 : bangStyle === 'full' ? 0.18 : 0.55, 0, 1),
    density: Math.round(num(zFrontIn.density ?? bangsIn.density, defZ.front.density, 3, 18)),
  };

  const leftSide: ParametricZoneSide = {
    length: num(zLeftIn.length ?? sidesIn.leftLength, defZ.leftSide.length, -0.35, 2.4),
    fade: num(zLeftIn.fade, sideFadeDefault, 0, 1),
    volume: num(zLeftIn.volume ?? shapeIn.sideVolume, defZ.leftSide.volume, 0, 0.42),
    sweepBack: num(zLeftIn.sweepBack ?? sidesIn.sweep, defZ.leftSide.sweepBack, -0.5, 1),
    hugCheek: num(zLeftIn.hugCheek ?? sidesIn.hugCheek, defZ.leftSide.hugCheek, 0, 1),
    layers: Math.round(num(zLeftIn.layers ?? sidesIn.layers, defZ.leftSide.layers, 1, 3)),
    lockCount: Math.round(num(zLeftIn.lockCount ?? sidesIn.lockCount, defZ.leftSide.lockCount, 2, 10)),
    waveAmp: num(zLeftIn.waveAmp, baseWave * 0.8, 0, 1.4),
  };

  const rightSide: ParametricZoneSide = {
    length: num(zRightIn.length ?? sidesIn.rightLength, defZ.rightSide.length, -0.35, 2.4),
    fade: num(zRightIn.fade, sideFadeDefault, 0, 1),
    volume: num(zRightIn.volume ?? shapeIn.sideVolume, defZ.rightSide.volume, 0, 0.42),
    sweepBack: num(zRightIn.sweepBack ?? sidesIn.sweep, defZ.rightSide.sweepBack, -0.5, 1),
    hugCheek: num(zRightIn.hugCheek ?? sidesIn.hugCheek, defZ.rightSide.hugCheek, 0, 1),
    layers: Math.round(num(zRightIn.layers ?? sidesIn.layers, defZ.rightSide.layers, 1, 3)),
    lockCount: Math.round(num(zRightIn.lockCount ?? sidesIn.lockCount, defZ.rightSide.lockCount, 2, 10)),
    waveAmp: num(zRightIn.waveAmp, baseWave * 0.8, 0, 1.4),
  };

  const back: ParametricZoneBack = {
    length: baseBackLen,
    fade: num(zBackIn.fade, sideFadeDefault * 0.9, 0, 1),
    volume: num(zBackIn.volume ?? shapeIn.crownVolume, defZ.back.volume, 0, 0.38),
    layers: Math.round(num(zBackIn.layers ?? backIn.layers, defZ.back.layers, 1, 3)),
    taper: num(zBackIn.taper ?? backIn.taper, defZ.back.taper, 0, 0.65),
    flare: num(zBackIn.flare ?? backIn.flare, defZ.back.flare, 0, 0.55),
    endCurl: num(zBackIn.endCurl ?? shapeIn.endCurl, defZ.back.endCurl, -0.45, 0.45),
    asymmetry: num(zBackIn.asymmetry ?? backIn.asymmetry, 0, -0.35, 0.35),
    density: Math.round(num(zBackIn.density ?? backIn.density, defZ.back.density, 16, 46)),
    waveAmp: num(zBackIn.waveAmp, baseWave, 0, 1.4),
  };

  // Optional 360° silhouette override curves
  let profileCurve: ParametricHairRecipe['profileCurve'];
  if (isObj(o.profileCurve)) {
    const lm = Array.isArray(o.profileCurve.lengthMultipliers)
      ? o.profileCurve.lengthMultipliers.slice(0, 32).map((x) => num(x, 1, 0.25, 2.2))
      : undefined;
    const fm = Array.isArray(o.profileCurve.flareMultipliers)
      ? o.profileCurve.flareMultipliers.slice(0, 32).map((x) => num(x, 1, 0.3, 2.2))
      : undefined;
    if ((lm && lm.length >= 4) || (fm && fm.length >= 4)) {
      profileCurve = { lengthMultipliers: lm, flareMultipliers: fm };
    }
  }

  const extras: ParametricHairExtra[] = [];
  if (Array.isArray(o.extras)) {
    for (const item of o.extras.slice(0, 8)) {
      if (!isObj(item)) continue;
      const t = str(item.type, '') as HairExtraType;
      if (!VALID_EXTRAS.includes(t)) {
        warnings.push(`忽略未知发饰/扎发组件 "${t}"`);
        continue;
      }
      extras.push({
        type: t,
        height: item.height !== undefined ? num(item.height, 0.45, -0.7, 1.2) : undefined,
        sideOffset: item.sideOffset !== undefined ? num(item.sideOffset, 0, -1.15, 1.15) : undefined,
        length: item.length !== undefined ? num(item.length, 1.2, 0.2, 2.8) : undefined,
        volume: item.volume !== undefined ? num(item.volume, 1.0, 0.4, 2.0) : undefined,
        wave: item.wave !== undefined ? num(item.wave, 0.25, 0, 1.6) : undefined,
        color: item.color ? safeHex(item.color, '#2b211b') : undefined,
      });
    }
  }

  let customStrands: HairGuideStrand[] | undefined;
  if (Array.isArray(o.customStrands) && o.customStrands.length > 0) {
    customStrands = [];
    for (let i = 0; i < Math.min(260, o.customStrands.length); i++) {
      const s = o.customStrands[i];
      if (!isObj(s) || !Array.isArray(s.points) || s.points.length < 2) continue;
      const pts: Vec3Tuple[] = [];
      for (const p of s.points.slice(0, 16)) {
        if (!Array.isArray(p) || p.length < 3) continue;
        pts.push(projectOutsideSkull([
          num(p[0], 0, -2.8, 2.8),
          num(p[1], 0, -3.5, 2.0),
          num(p[2], 0, -2.8, 2.8),
        ], 1.035));
      }
      if (pts.length < 2) continue;
      customStrands.push({
        id: Math.round(num(s.id, i + 1000, 1, 1e7)),
        points: pts,
        width: num(s.width, 1.0, 0.4, 2.2),
        color: s.color ? safeHex(s.color, '#ffffff') : undefined,
        slot: Math.round(num(s.slot, 1, 0, 3)) as 0 | 1 | 2 | 3,
        layer: s.layer === 'wispy' ? 'wispy' : s.layer === 'cutout' ? 'cutout' : undefined,
        userDrawn: Boolean(s.userDrawn),
      });
    }
  }

  const baseColor = safeHex(palIn.baseColor, def.palette.baseColor);
  const recipe: ParametricHairRecipe = {
    schema: HAIR_SCHEMA_ID,
    meta: {
      name: str(metaIn.name, 'AI 参数化发型'),
      description: metaIn.description ? str(metaIn.description, '') : undefined,
      genderHint: metaIn.genderHint === 'male' || metaIn.genderHint === 'female' ? metaIn.genderHint : 'unisex',
      author: metaIn.author ? str(metaIn.author, '') : undefined,
    },
    palette: {
      baseColor,
      rootColor: palIn.rootColor ? safeHex(palIn.rootColor, baseColor) : undefined,
      midColor: palIn.midColor ? safeHex(palIn.midColor, baseColor) : undefined,
      tipColor: palIn.tipColor ? safeHex(palIn.tipColor, baseColor) : undefined,
      highlightColor: palIn.highlightColor ? safeHex(palIn.highlightColor, baseColor) : undefined,
      highlightMix: num(palIn.highlightMix, 0, 0, 0.65),
      highlightStyle,
      saltPepper: num(palIn.saltPepper, 0, 0, 0.65),
      sheen: num(palIn.sheen, sheenByFinish, 0.1, 1.4),
    },
    finish: {
      mode: finishMode,
      rootAO: num(finishIn.rootAO, def.finish?.rootAO ?? 0.68, 0.2, 1.0),
      strandContrast: num(finishIn.strandContrast, def.finish?.strandContrast ?? 0.35, 0, 1),
    },
    hairline: {
      frontHeight: num(hlIn.frontHeight, def.hairline?.frontHeight ?? 0.66, 0.35, 0.90),
      peak: num(hlIn.peak, 0.02, 0, 0.25),
      templeWidth: num(hlIn.templeWidth, 0.86, 0.5, 1.05),
      sideburnLength: num(hlIn.sideburnLength, 0.05, -0.2, 0.45),
      napeHeight: num(hlIn.napeHeight, maleDefault ? -0.22 : -0.58, -0.85, 0.25),
    },
    fade: {
      type: fadeType,
      blendHeight: num(fadeIn.blendHeight, def.fade?.blendHeight ?? 0.08, -0.45, 0.75),
      baseLength: num(fadeIn.baseLength, def.fade?.baseLength ?? 0.05, 0.01, 0.35),
    },
    shape: {
      baseStyle,
      parting,
      partOffset: num(shapeIn.partOffset, parting === 'left' ? -0.35 : parting === 'right' ? 0.35 : 0, -0.8, 0.8),
      crownVolume: top.volume,
      sideVolume: (leftSide.volume + rightSide.volume) * 0.5,
      cardWidth: num(shapeIn.cardWidth, def.shape.cardWidth ?? 1.0, 0.5, 1.7),
      clumpDensity: Math.round(num(shapeIn.clumpDensity, def.shape.clumpDensity ?? 2, 0, 5)),
      waveAmplitude: top.waveAmp,
      waveFrequency: top.waveFreq,
      endCurl: back.endCurl,
      hasScalpCap: shapeIn.hasScalpCap !== false,
    },
    zones: { top, front, leftSide, rightSide, back },
    profileCurve,
    bangs: {
      style: front.style,
      length: clamp(front.length, 0, 1),
      width: front.width,
      sweep: front.sweep,
      density: front.density,
      lift: front.lift,
    },
    sides: {
      leftLength: leftSide.length,
      rightLength: rightSide.length,
      hugCheek: (leftSide.hugCheek + rightSide.hugCheek) * 0.5,
      layers: leftSide.layers,
      lockCount: leftSide.lockCount,
      sweep: leftSide.sweepBack,
    },
    back: {
      length: back.length,
      layers: back.layers,
      taper: back.taper,
      flare: back.flare,
      density: back.density,
      asymmetry: back.asymmetry,
    },
    extras,
    customStrands,
  };

  return { recipe, warnings };
}

function sampleCircularArray(arr: number[] | undefined, azimuth: number): number {
  if (!arr || arr.length === 0) return 1;
  const normAz = (((azimuth % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2)) / (Math.PI * 2);
  const pos = normAz * arr.length;
  const i0 = Math.floor(pos) % arr.length;
  const i1 = (i0 + 1) % arr.length;
  const f = pos - Math.floor(pos);
  return arr[i0] * (1 - f) + arr[i1] * f;
}

function makeCurvedStrand(
  id: number,
  azimuth: number,
  startLat: number,
  endY: number,
  opts: {
    lift: number;
    flare: number;
    sweep: number;
    waveAmp: number;
    waveFreq: number;
    endCurl: number;
    width: number;
    slot: 0 | 1 | 2 | 3;
    layer: 'cutout' | 'wispy';
    color?: string;
  },
): HairGuideStrand {
  const steps = 6;
  const pts: Vec3Tuple[] = [];
  const startY = Math.sin(startLat);
  const startR = Math.cos(startLat);

  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const az = azimuth + opts.sweep * t * t;
    const sinA = Math.sin(az);
    const cosA = Math.cos(az);
    const y = startY * (1 - t) + endY * t;

    let radial = 1.0 + opts.lift * Math.sin(t * Math.PI * 0.85);
    if (y < 0.15) {
      const below = Math.min(1.8, 0.15 - y);
      radial = (1.02 + opts.lift + opts.flare * Math.min(1, below * 0.85)) + opts.endCurl * Math.pow(t, 3);
    } else {
      const sphR = Math.sqrt(Math.max(0.08, 1 - Math.min(0.95, y * y)));
      radial = Math.max(startR, sphR) * (1.025 + opts.lift * t * 0.85);
    }

    const wave = Math.sin(t * Math.PI * opts.waveFreq) * opts.waveAmp * Math.pow(t, 1.1);
    const px = sinA * (radial + wave * 0.5) + cosA * wave * 0.35;
    const pz = cosA * (radial + wave * 0.5) - sinA * wave * 0.35;
    pts.push(projectOutsideSkull([px, y, pz], 1.038));
  }

  return { id, points: pts, width: opts.width, slot: opts.slot, layer: opts.layer, color: opts.color };
}

/**
 * Compile a high-precision `ParametricHairRecipe` (v2 or upgraded v1) directly
 * from its per-zone physical parameters — never snapping away AI precision!
 */
export function compileParametricHair(recipe: ParametricHairRecipe): HairGroomData {
  // Always ensure zones exist (even if a caller passed an un-sanitized recipe).
  const safe = recipe.zones ? recipe : sanitizeHairRecipe(recipe).recipe;
  const z = safe.zones!;
  const s = safe.shape;
  const pal = safe.palette;
  const hl = safe.hairline ?? { frontHeight: 0.66, peak: 0.02, templeWidth: 0.86, sideburnLength: 0.05, napeHeight: -0.25 };
  const fade = safe.fade ?? { type: 'none', blendHeight: -0.3, baseLength: 0.1 };

  const seedStr = `${safe.meta?.name ?? ''}|${s.baseStyle}|${z.top.length}|${z.back.length}|${z.front.style}|${z.top.sweepAzimuthDeg}`;
  let seed = 2166136261;
  for (let i = 0; i < seedStr.length; i++) {
    seed ^= seedStr.charCodeAt(i);
    seed = Math.imul(seed, 16777619);
  }
  const rand = mulberry32(seed);

  const strands: HairGuideStrand[] = [];
  let nextId = 1;

  const baseCol = new THREE.Color(pal.baseColor);
  const hlCol = pal.highlightColor ? new THREE.Color(pal.highlightColor) : null;
  const tipCol = pal.tipColor ? new THREE.Color(pal.tipColor) : null;
  const hlMix = pal.highlightMix ?? 0;
  const hlStyle = pal.highlightStyle ?? 'none';
  const saltPepper = pal.saltPepper ?? 0;

  const tintRatioHex = (c: THREE.Color): string => {
    const r = clamp(c.r / Math.max(0.05, baseCol.r), 0.25, 1.0);
    const g = clamp(c.g / Math.max(0.05, baseCol.g), 0.25, 1.0);
    const bl = clamp(c.b / Math.max(0.05, baseCol.b), 0.25, 1.0);
    return `#${new THREE.Color(r, g, bl).getHexString()}`;
  };

  const pickTint = (zone: 'top' | 'front' | 'side' | 'back', isOuter: boolean, idxRatio: number): string | undefined => {
    if (saltPepper > 0.02 && rand() < saltPepper) {
      return tintRatioHex(new THREE.Color('#c8ccd4'));
    }
    if (hlCol && hlMix > 0.01 && hlStyle !== 'none') {
      const hitMoneyPiece = hlStyle === 'money-piece' && zone === 'front' && Math.abs(idxRatio - 0.5) > 0.3;
      const hitInner = hlStyle === 'inner' && zone === 'side' && !isOuter;
      const hitRandom =
        hlStyle === 'babylights' ? rand() < hlMix * 0.85 :
        hlStyle === 'chunky' ? rand() < hlMix * 1.15 :
        hlStyle === 'balayage' ? (isOuter && rand() < hlMix * 1.45) :
        false;
      if (hitMoneyPiece || hitInner || hitRandom) {
        return tintRatioHex(hlCol);
      }
    }
    if (tipCol && isOuter && rand() < 0.35) {
      return tintRatioHex(baseCol.clone().lerp(tipCol, 0.42));
    }
    return undefined;
  };

  const isUpdo = s.baseStyle === 'ponytail' || s.baseStyle === 'bun';
  const isAfro = s.baseStyle === 'afro';
  const isCurly = s.baseStyle === 'curly' || isAfro;
  const isHime = s.baseStyle === 'hime-cut';
  const isWolf = s.baseStyle === 'wolf-cut';

  const lenMulAt = (az: number) => sampleCircularArray(safe.profileCurve?.lengthMultipliers, az);
  const flareMulAt = (az: number) => sampleCircularArray(safe.profileCurve?.flareMultipliers, az);

  // ── 1. TOP / CROWN ZONE (full 3D directional sweep + pitch stance + texture!) ──
  const topSweepRad = (z.top.sweepAzimuthDeg * Math.PI) / 180;
  const topCount = z.top.density;
  const topRows = topCount > 22 ? 4 : 3;
  const colsPerRow = Math.max(5, Math.ceil(topCount / topRows));
  const isShortTop = z.top.length < 0.65;

  for (let r = 0; r < topRows; r++) {
    const rf = r / (topRows - 1); // 0 front crown .. 1 rear crown
    for (let c = 0; c < colsPerRow; c++) {
      const cf = colsPerRow === 1 ? 0.5 : c / (colsPerRow - 1); // 0 left .. 1 right
      const latStart = 0.72 + rf * 0.68;
      const azStart = (cf * 2 - 1) * 0.44 * Math.PI;
      const partingShift = s.parting === 'left' ? -0.25 : s.parting === 'right' ? 0.25 : 0;
      const localSweepAz =
        s.parting !== 'none' && z.top.length < 0.7 && Math.abs(Math.sin(azStart)) > 0.08
          ? topSweepRad + (azStart - partingShift) * 0.35
          : topSweepRad;

      const rootX = Math.sin(azStart) * Math.cos(latStart) * 1.03;
      const rootY = Math.sin(latStart) * 1.03;
      const rootZ = Math.cos(azStart) * Math.cos(latStart) * 1.03;

      const dirX = Math.sin(localSweepAz);
      const dirZ = Math.cos(localSweepAz);
      const span = clamp(z.top.length * (isShortTop ? 0.72 : 0.85), 0.14, 1.45);
      const pitchLift = clamp(z.top.sweepPitch * 0.28 + z.top.volume * 0.9, -0.05, 0.46);
      const jitter = z.top.texture * 0.075;

      const pts: Vec3Tuple[] = [];
      for (let k = 0; k <= 5; k++) {
        const t = k / 5;
        const arch = (z.top.volume + 0.025) * Math.sin(t * Math.PI * 0.88) + Math.max(0, pitchLift) * t * (isShortTop ? 0.85 : 0.25);
        const wv = Math.sin(t * Math.PI * z.top.waveFreq + c * 1.1) * z.top.waveAmp * (isCurly ? 0.11 : 0.045) * t;
        const dropY = isShortTop ? -t * t * span * (0.28 - z.top.sweepPitch * 0.35) : -t * span * 1.35;
        const px = rootX + dirX * span * t * (isShortTop ? 0.82 : 0.45) + (rand() - 0.5) * jitter * t + wv;
        const py = rootY + dropY + arch;
        const pz = rootZ + dirZ * span * t * (isShortTop ? 0.82 : 0.45) + (rand() - 0.5) * jitter * t;
        pts.push(projectOutsideSkull([px, py, pz], 1.035));
      }

      strands.push({
        id: nextId++,
        points: pts,
        width: isShortTop ? clamp(0.88 + (1 - z.top.texture) * 0.28, 0.65, 1.25) : 0.96,
        slot: r % 2 === 0 ? 0 : 1,
        layer: 'cutout',
        color: pickTint('top', r === 0, cf),
      });
    }
  }

  // ── 2. BACK CURTAIN ZONE (respects fade, napeHeight, taper, flare, layers, asymmetry, profileCurve) ──
  const backEndBase = isUpdo ? 0.18 : clamp(-0.74 - z.back.length * 0.88, -2.75, Math.max(-0.42, hl.napeHeight ?? -0.25));
  const backLayers = isUpdo ? 1 : (isWolf ? Math.max(2, z.back.layers) : z.back.layers);
  const backCount = z.back.density;
  const backFadeScale = 1 - clamp(z.back.fade, 0, 1) * 0.72;

  for (let tier = 0; tier < backLayers; tier++) {
    const tierFrac = backLayers === 1 ? 0 : tier / (backLayers - 1);
    const tierCount = tier === 0 ? backCount : Math.max(10, Math.round(backCount * 0.56));
    const isOuter = tier > 0;
    for (let i = 0; i < tierCount; i++) {
      const f = i / Math.max(1, tierCount - 1);
      const az = 0.40 * Math.PI + f * (1.20 * Math.PI);
      const centerDist = Math.abs(f - 0.5) * 2;
      const taperDrop = z.back.taper * (1 - centerDist) * 0.55;
      const asymOff = z.back.asymmetry * Math.sin(az) * 0.45;
      const pLenMul = lenMulAt(az);
      const rawEnd = backEndBase - taperDrop + asymOff + tierFrac * (isWolf ? 0.55 : 0.30);
      // Faded nape pulls lower end tight toward blendHeight / crown.
      const endY = z.back.fade > 0.25
        ? Math.max(fade.blendHeight - (1 - z.back.fade) * 0.45, rawEnd * pLenMul)
        : rawEnd * pLenMul;

      const lift = (z.back.volume * backFadeScale) + (isOuter ? 0.05 : 0.015);
      const flare = (isAfro ? 0.48 : z.back.flare * backFadeScale) * flareMulAt(az);
      strands.push(
        makeCurvedStrand(nextId++, az + (rand() - 0.5) * 0.06, 1.18 + tierFrac * 0.06, clamp(endY, -2.75, 0.32), {
          lift,
          flare,
          sweep: 0,
          waveAmp: z.back.waveAmp * (isCurly ? 0.16 : 0.065) * backFadeScale,
          waveFreq: z.top.waveFreq,
          endCurl: z.back.endCurl,
          width: isOuter ? 0.88 : z.back.length < 0.05 ? 1.15 : 1.18,
          slot: isOuter ? 2 : (i % 3 === 0 ? 0 : 1),
          layer: isOuter && z.back.length > 0.25 ? 'wispy' : 'cutout',
          color: pickTint('back', isOuter, f),
        }),
      );
    }
  }

  // ── 3. INDEPENDENT LEFT & RIGHT SIDE ZONES (supports fade, undercut, hime-cut, asymmetry!) ──
  const buildSideZone = (side: -1 | 1, sd: ParametricZoneSide) => {
    const fadeKeep = 1 - clamp(sd.fade, 0, 1) * 0.84;
    const rawEnd = isHime
      ? clamp(-0.55 - sd.length * 0.45, -1.35, -0.35)
      : clamp(-0.22 - sd.length * 0.82, -2.55, 0.28);
    const endBase = sd.fade > 0.35 ? Math.max(fade.blendHeight - 0.12, rawEnd) : rawEnd;
    for (let layer = 0; layer < sd.layers; layer++) {
      for (let k = 0; k < sd.lockCount; k++) {
        const az = side * (0.28 + k * 0.065) * Math.PI * (hl.templeWidth ?? 0.86) / 0.86;
        const pLen = lenMulAt(az);
        const endY = clamp(endBase * pLen + layer * 0.18 - k * 0.05 + (rand() - 0.5) * 0.05, -2.6, 0.35);
        strands.push(
          makeCurvedStrand(nextId++, az, 1.10 + k * 0.03 + layer * 0.04, endY, {
            lift: sd.volume * fadeKeep + layer * 0.025,
            flare: Math.max(0.015, (1 - sd.hugCheek) * 0.26 * fadeKeep),
            sweep: side * (sd.sweepBack * 0.55 - (sd.hugCheek - 0.5) * 0.12),
            waveAmp: sd.waveAmp * (isCurly ? 0.13 : 0.055) * fadeKeep,
            waveFreq: z.top.waveFreq,
            endCurl: isHime ? -0.14 : z.back.endCurl * 0.7,
            width: sd.fade > 0.55 ? 0.96 : (k === 0 ? 0.72 : 0.92),
            slot: sd.fade > 0.55 ? 0 : (layer > 0 || k === 0 ? 2 : 1),
            layer: layer > 0 && sd.length > 0.4 && sd.fade < 0.35 ? 'wispy' : 'cutout',
            color: pickTint('side', layer > 0, (k + 1) / sd.lockCount),
          }),
        );
      }
    }
  };
  buildSideZone(-1, z.leftSide);
  buildSideZone(1, z.rightSide);

  // ── 4. FRONT / BANGS ZONE (supports buzz, pompadour, comma, curtain, air, choppy, asymmetric!) ──
  const fr = z.front;
  if (fr.style !== 'none' && fr.length > 0.02) {
    const bCount = fr.density;
    const bHalfSpan = fr.width * 0.34 * Math.PI * ((hl.templeWidth ?? 0.86) / 0.86);
    const frontRootLat = Math.asin(clamp(hl.frontHeight + 0.18, 0.78, 0.96));
    const endYBase = clamp((hl.frontHeight ?? 0.66) - fr.length * 0.62, -0.20, 0.72);
    const partShift = (s.partOffset ?? 0) * 0.24;

    for (let i = 0; i < bCount; i++) {
      const f = bCount === 1 ? 0.5 : i / (bCount - 1);
      const t = f * 2 - 1; // -1 left .. 1 right
      const isComma = fr.style === 'comma' || Math.abs(fr.commaCurve) > 0.2;
      const isPompadour = fr.style === 'pompadour';
      const isBuzz = fr.style === 'buzz';
      const isCurtain = fr.style === 'curtain';
      const isAir = fr.style === 'air' || fr.style === 'wispy';
      const isChoppy = fr.style === 'choppy';

      const splitGap = fr.splitRatio * 0.18 * Math.sign(t || 1);
      const az = t * bHalfSpan + splitGap + partShift * 0.25;

      if (isPompadour) {
        // High swept-back pompadour wave lifting cleanly above the forehead!
        const pts: Vec3Tuple[] = [];
        for (let k = 0; k <= 5; k++) {
          const u = k / 5;
          const arch = (0.14 + fr.lift * 0.9) * Math.sin(u * Math.PI * 0.9);
          const lat = 0.62 + u * 0.78;
          const a = az * (1 - u * 0.45) + (fr.sweep * 0.4) * u;
          const r = 1.05 + arch;
          pts.push(projectOutsideSkull([
            Math.sin(a) * Math.cos(lat) * r,
            Math.sin(lat) * r,
            Math.cos(a) * Math.cos(lat) * r,
          ], 1.04));
        }
        strands.push({ id: nextId++, points: pts, width: 0.78, slot: 1, layer: 'cutout', color: pickTint('front', true, f) });
      } else if (isComma) {
        // Authentic Korean comma curve bending smoothly inward above the brows!
        const curveSign = fr.commaCurve < 0 ? -1 : (t >= 0 ? -1 : 1);
        const curveMag = Math.max(0.25, Math.abs(fr.commaCurve || 0.75)) * 0.26;
        const pts: Vec3Tuple[] = [];
        for (let k = 0; k <= 5; k++) {
          const u = k / 5;
          const a = az + curveSign * curveMag * Math.pow(u, 1.65) + fr.sweep * 0.18 * u;
          const endY = clamp(endYBase + fr.asymmetry * t * 0.18 + Math.abs(t) * -0.05, 0.18, 0.68);
          const y = 0.90 * (1 - u) + endY * u;
          const r = 1.05 + (fr.lift + 0.04) * Math.sin(u * Math.PI * 0.85);
          pts.push(projectOutsideSkull([
            Math.sin(a) * Math.sqrt(Math.max(0.12, 1 - y * y * 0.52)) * r,
            y,
            Math.cos(a) * Math.sqrt(Math.max(0.12, 1 - y * y * 0.52)) * r,
          ], 1.042));
        }
        strands.push({ id: nextId++, points: pts, width: 0.68, slot: i % 3 === 0 ? 2 : 1, layer: 'cutout', color: pickTint('front', true, f) });
      } else {
        const edgeDrop = isCurtain ? -Math.abs(t) * 0.24 : -Math.abs(t) * 0.08;
        const asym = fr.asymmetry * t * 0.22;
        const tipJit = isChoppy ? (rand() - 0.5) * 0.12 : (rand() - 0.5) * 0.03;
        const endY = isBuzz ? clamp(hl.frontHeight + 0.04, 0.56, 0.80) : clamp(endYBase + edgeDrop + asym + tipJit, -0.10, 0.72);
        const sweepDir = isCurtain ? Math.sign(t || 1) * (0.28 + Math.abs(t) * 0.12) : fr.sweep * 0.35 + (isBuzz ? 0 : t * 0.05);
        strands.push(
          makeCurvedStrand(nextId++, az, frontRootLat, endY, {
            lift: isBuzz ? 0.025 : fr.lift,
            flare: isBuzz ? 0.008 : 0.03,
            sweep: sweepDir,
            waveAmp: isBuzz ? 0.002 : isAir ? 0.014 : 0.024,
            waveFreq: 1.5,
            endCurl: isAir || fr.style === 'full' ? -0.09 : 0,
            width: isBuzz ? 1.08 : clamp(0.82 - fr.tipTaper * 0.34, 0.44, 0.92),
            slot: isBuzz ? 0 : (isAir ? 2 : (i % 2 === 0 ? 1 : 2)),
            layer: isAir && fr.tipTaper > 0.75 ? 'wispy' : 'cutout',
            color: pickTint('front', false, f),
          }),
        );
      }
    }
  }

  // ── 5. SECONDARY 3D ATTACHMENTS (ponytail, man-bun, top-knot, buns, twintails, braids, ahoge) ──
  const extrasToBuild: ParametricHairExtra[] = [...(safe.extras ?? [])];
  if (s.baseStyle === 'ponytail' && !extrasToBuild.some((e) => e.type.includes('ponytail'))) {
    extrasToBuild.push({ type: 'ponytail', height: 0.48, length: 1.6, volume: 1.0 });
  }
  if (s.baseStyle === 'bun' && !extrasToBuild.some((e) => e.type.includes('bun') || e.type === 'top-knot')) {
    extrasToBuild.push({ type: 'high-bun', height: 0.86, volume: 1.0 });
  }
  if (s.baseStyle === 'twintails' && !extrasToBuild.some((e) => e.type === 'twintails')) {
    extrasToBuild.push({ type: 'twintails', height: 0.30, length: 1.5, volume: 1.0 });
  }

  const addTail = (anchor: Vec3Tuple, len: number, vol: number, wv: number) => {
    const count = Math.round(12 + vol * 6);
    for (let i = 0; i < count; i++) {
      const fan = count === 1 ? 0 : (i / (count - 1)) * 2 - 1;
      const pts: Vec3Tuple[] = [];
      for (let k = 0; k <= 6; k++) {
        const t = k / 6;
        const arch = 0.28 * vol * Math.sin(t * Math.PI * 0.72);
        const drop = t * (0.9 + len * 0.85);
        pts.push([
          anchor[0] + fan * (0.08 + Math.sin(t * Math.PI * 0.85) * 0.30 * vol) + Math.sin(t * Math.PI * 2.6 + i * 0.7) * 0.05 * wv * t,
          anchor[1] + arch * 0.36 - drop,
          anchor[2] - arch - t * 0.14 + Math.cos(t * 5 + i) * 0.025 * wv,
        ]);
      }
      strands.push({ id: nextId++, points: pts, width: 0.94, slot: i % 3 === 0 ? 2 : 1, layer: 'cutout', color: pickTint('back', true, i / count) });
    }
  };

  const addBun = (anchor: Vec3Tuple, vol: number) => {
    const r = 0.34 * vol;
    for (let i = 0; i < 14; i++) {
      const phi = (i / 14) * Math.PI * 2;
      const pts: Vec3Tuple[] = [];
      for (let k = 0; k <= 6; k++) {
        const t = k / 6;
        const ang = phi + t * Math.PI * 1.45;
        const rad = r * (0.72 + 0.34 * Math.sin(t * Math.PI));
        pts.push([
          anchor[0] + Math.cos(ang) * rad,
          anchor[1] + Math.sin(t * Math.PI) * r * 0.80 - r * 0.18,
          anchor[2] - Math.sin(ang) * rad * 0.76 - 0.08,
        ]);
      }
      strands.push({ id: nextId++, points: pts, width: 0.92 * Math.min(1.4, vol), slot: i % 2 === 0 ? 0 : 1, layer: 'cutout' });
    }
  };

  const addBraid = (side: -1 | 1, height: number, len: number, vol: number) => {
    for (let strand = 0; strand < 3; strand++) {
      const phase = (strand * Math.PI * 2) / 3;
      const pts: Vec3Tuple[] = [];
      for (let k = 0; k <= 10; k++) {
        const t = k / 10;
        const w = 0.11 * vol * (1 - t * 0.25);
        pts.push([
          side * 0.82 + Math.sin(t * Math.PI * 6.5 + phase) * w + side * 0.08 * t,
          height - t * (0.85 + len * 0.78),
          -0.35 + Math.cos(t * Math.PI * 6.5 + phase) * w + t * 0.36,
        ]);
      }
      strands.push({ id: nextId++, points: pts, width: 0.56 * vol, slot: 1, layer: 'cutout' });
    }
  };

  for (const ex of extrasToBuild) {
    const vol = ex.volume ?? 1.0;
    const len = ex.length ?? 1.4;
    const wv = ex.wave ?? z.top.waveAmp;
    switch (ex.type) {
      case 'ponytail': addTail([ex.sideOffset ?? 0, ex.height ?? 0.48, -1.14], len, vol, wv); break;
      case 'low-ponytail': addTail([ex.sideOffset ?? 0, ex.height ?? -0.25, -1.10], len, vol, wv); break;
      case 'bun': case 'high-bun': addBun([ex.sideOffset ?? 0, ex.height ?? 0.86, -0.78], vol); break;
      case 'low-bun': addBun([ex.sideOffset ?? 0, ex.height ?? -0.24, -1.06], vol * 0.92); break;
      case 'man-bun': addBun([ex.sideOffset ?? 0, ex.height ?? 0.36, -1.10], vol * 0.78); break;
      case 'top-knot': addBun([ex.sideOffset ?? 0, ex.height ?? 0.96, -0.52], vol * 0.72); break;
      case 'twintails':
        addTail([-0.94, ex.height ?? 0.30, -0.56], len, vol * 0.85, wv);
        addTail([0.94, ex.height ?? 0.30, -0.56], len, vol * 0.85, wv);
        break;
      case 'braid-left': addBraid(-1, ex.height ?? -0.18, len, vol); break;
      case 'braid-right': addBraid(1, ex.height ?? -0.18, len, vol); break;
      case 'ahoge':
        strands.push({ id: nextId++, points: [[0, 1.05, 0.14], [0.08, 1.32, 0.10], [0.22, 1.40, 0.04], [0.32, 1.22, 0]], width: 0.38, slot: 2, layer: 'wispy' });
        break;
    }
  }

  // ── 6. APPEND CUSTOM STRANDS VERBATIM ──
  if (safe.customStrands && safe.customStrands.length > 0) {
    for (const cs of safe.customStrands) strands.push({ ...cs, id: nextId++ });
  }

  return {
    strands,
    baseColor: pal.baseColor,
    sheen: pal.sheen ?? (safe.finish?.mode === 'matte' ? 0.24 : 0.38),
    cardWidth: s.cardWidth ?? 1.0,
    clumpDensity: s.clumpDensity ?? 2,
    volume: z.top.volume,
    wave: z.top.waveAmp,
    hasScalpCap: s.hasScalpCap !== false,
    presetName: safe.meta?.name ?? '参数化发型 v2',
  };
}

/** Extract JSON object from raw LLM response (handles ```json fences & trailing commas). */
export function extractJsonFromText(text: string): string {
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const body = fenced ? fenced[1] : text;
  const first = body.indexOf('{');
  const last = body.lastIndexOf('}');
  if (first >= 0 && last > first) return body.slice(first, last + 1);
  return body.trim();
}

/** Parse imported JSON text (supports v2 parametric, v1 parametric, and raw groom strands). */
export function parseHairParamFile(rawText: string): ParsedHairImport {
  const cleaned = extractJsonFromText(rawText).replace(/,\s*([}\]])/g, '$1');
  let parsed: unknown;
  try {
    parsed = JSON.parse(cleaned);
  } catch (err) {
    throw new Error(`JSON 解析失败：${(err as Error).message}`);
  }
  if (!isObj(parsed)) {
    throw new Error('导入内容必须是合法的 JSON 对象');
  }

  if (Array.isArray(parsed.strands) && parsed.strands.length > 0 && !parsed.shape && !parsed.zones) {
    const baseColor = safeHex(parsed.baseColor, '#2b211b');
    const strands: HairGuideStrand[] = [];
    for (let i = 0; i < Math.min(320, parsed.strands.length); i++) {
      const s = parsed.strands[i];
      if (!isObj(s) || !Array.isArray(s.points) || s.points.length < 2) continue;
      const pts: Vec3Tuple[] = [];
      for (const p of s.points.slice(0, 16)) {
        if (!Array.isArray(p) || p.length < 3) continue;
        pts.push(projectOutsideSkull([
          num(p[0], 0, -2.8, 2.8),
          num(p[1], 0, -3.5, 2.0),
          num(p[2], 0, -2.8, 2.8),
        ], 1.035));
      }
      if (pts.length < 2) continue;
      strands.push({
        id: Math.round(num(s.id, i + 1, 1, 1e7)),
        points: pts,
        width: num(s.width, 1.0, 0.4, 2.2),
        color: s.color ? safeHex(s.color, '#ffffff') : undefined,
        slot: Math.round(num(s.slot, 1, 0, 3)) as 0 | 1 | 2 | 3,
        layer: s.layer === 'wispy' ? 'wispy' : s.layer === 'cutout' ? 'cutout' : undefined,
        userDrawn: Boolean(s.userDrawn),
      });
    }
    if (strands.length === 0) throw new Error('未找到有效的发束 points 数据');
    const groom: HairGroomData = {
      strands,
      baseColor,
      sheen: num(parsed.sheen, 0.32, 0.1, 1.4),
      cardWidth: num(parsed.cardWidth, 1.0, 0.5, 1.7),
      clumpDensity: Math.round(num(parsed.clumpDensity, 2, 0, 5)),
      volume: num(parsed.volume, 0.08, 0, 0.35),
      wave: num(parsed.wave, 0.14, 0, 1.4),
      hasScalpCap: parsed.hasScalpCap !== false,
      presetName: str(parsed.presetName, '导入发束'),
    };
    return { kind: 'groom', groom, warnings: [], label: `${groom.presetName}（${strands.length} 束）` };
  }

  const { recipe, warnings } = sanitizeHairRecipe(parsed);
  const groom = compileParametricHair(recipe);
  return {
    kind: 'parametric',
    groom,
    recipe,
    warnings,
    label: `${recipe.meta?.name ?? '参数化发型 v2'}（${groom.strands.length} 束）`,
  };
}

/** Serialize recipe (v2) or raw groom strands as pretty JSON. */
export function exportHairJson(groom: HairGroomData, recipe?: ParametricHairRecipe | null): string {
  if (recipe) {
    return JSON.stringify(
      {
        ...recipe,
        schema: HAIR_SCHEMA_ID,
        palette: { ...recipe.palette, baseColor: groom.baseColor, sheen: groom.sheen },
        shape: { ...recipe.shape, cardWidth: groom.cardWidth, clumpDensity: groom.clumpDensity, hasScalpCap: groom.hasScalpCap },
      },
      null,
      2,
    );
  }
  return JSON.stringify(
    {
      schema: 'avatar3d.groom.v1',
      presetName: groom.presetName ?? '自定义 3D 发型',
      baseColor: groom.baseColor,
      sheen: groom.sheen,
      cardWidth: groom.cardWidth,
      clumpDensity: groom.clumpDensity,
      volume: groom.volume,
      wave: groom.wave,
      hasScalpCap: groom.hasScalpCap !== false,
      strands: groom.strands.map((s) => ({
        id: s.id,
        width: s.width ?? 1,
        slot: s.slot ?? 1,
        layer: s.layer,
        color: s.color,
        points: s.points.map((p) => [round3(p[0]), round3(p[1]), round3(p[2])]),
      })),
    },
    null,
    2,
  );
}

/**
 * Ready-to-copy external AI prompt containing the exact LIVE 3D skull ellipsoid
 * & facial anchor geometry + full `avatar3d.hair.v2` precision parameter schema.
 */
export function buildExternalAiHairPrompt(skullSpec?: SkullGeometrySpec | null): string {
  const skull = skullSpec ?? extractSkullGeometrySpec(null, null);
  const example = createDefaultHairRecipe('#2b211b', 'male');
  return [
    '你是影视级 3D 角色发型师。请仔细观察我上传的人物照片，结合下方给出的**精确 3D 头颅椭球与五官锚点几何参数**，输出一份可直接粘贴导入我们 3D 引擎的高精度参数化发型 JSON（schema: "avatar3d.hair.v2"）。',
    '',
    '【必须严格遵守】',
    '1. 只输出一个合法的 JSON 对象（可用 ```json 包裹，不要添加多余解释）。',
    '2. 必须严格匹配原图人物的性别气质、干爽哑光或柔顺质感、发际线高低、分缝位置、两侧铲青/渐层(fade)、刘海弯度与不对称性、顶发走向与蓬松仰角。',
    '3. 保持真实物理垂坠感与头颅间隙（所有 customStrands 必须满足 √(x²+y²+z²) ≥ safeClearanceMinRadius），绝不穿模、不夸张畸变、不遮挡眼睛/嘴部，绝不影响实时口型同步与原图五官一致性。',
    '4. 正面照片看不到的后脑勺与后颈，请依据可见发长、发量与两侧 fade 高度做自然连贯的推断。',
    '5. 男生/短发默认请使用 finish.mode: "matte"、palette.sheen: 0.18~0.34，避免过度反光造成“湿发”错觉！',
    '',
    '【当前目标 3D 头颅精确几何参数（归一化椭球空间：0,0,0 为颅心，r=1.0 为头骨表面，+X 右耳，+Y 头顶，+Z 正脸）】',
    '```json',
    JSON.stringify(skull, null, 2),
    '```',
    '',
    '【v2 核心分区参数说明】',
    '- meta: { name, description, genderHint: "male"|"female"|"unisex" }',
    '- palette: { baseColor, rootColor, midColor, tipColor, highlightColor, highlightMix(0..0.65), highlightStyle("none"|"balayage"|"babylights"|"chunky"|"inner"|"money-piece"), saltPepper(花白比例0..0.65), sheen(0.15哑光..0.35自然..0.65柔顺..1.0湿发) }',
    '- finish: { mode: "matte"|"natural"|"silky"|"wet", rootAO(0.2..1), strandContrast(0..1) }',
    '- hairline: { frontHeight(0.35低..0.88高), peak(美人尖0..0.25), templeWidth(0.5..1.05), sideburnLength(-0.2..0.45), napeHeight(-0.85..0.25) }',
    '- fade: { type: "none"|"taper"|"low"|"mid"|"high"|"undercut", blendHeight(-0.45..0.75), baseLength(0.01..0.35) }',
    '- shape.baseStyle: "mens-short"|"crew-cut"|"side-part"|"textured-crop"|"comma-hair"|"slick-back"|"wolf-cut"|"hime-cut"|"straight"|"wavy"|"curly"|"bob"|"short-crop"|"pixie"|"layered"|"ponytail"|"bun"|"twintails"|"afro"',
    '- zones.top: { length(0.04..2.0), volume(0..0.38), sweepAzimuthDeg(-180..180, 0前/90右/-90左/±180后梳), sweepPitch(-1贴头..0自然..+1竖立刺猬), texture(0顺..1碎), waveAmp(0..1.4), waveFreq(0.8..4.5), density(10..42) }',
    '- zones.front: { style("none"|"buzz"|"full"|"wispy"|"air"|"curtain"|"side-swept"|"choppy"|"comma"|"pompadour"), length(0..1.25), width(0.25..1), sweep(-1..1), lift(0..0.30), commaCurve(-1..1 逗号内弯), splitRatio(0..1 中缝宽度), asymmetry(-0.5..0.5), tipTaper(0齐..1碎), density(3..18) }',
    '- zones.leftSide / rightSide: { length(-0.35..2.4), fade(0无..1光推), volume(0..0.42), sweepBack(-0.5前..1后梳), hugCheek(0..1), layers(1..3), lockCount(2..10), waveAmp(0..1.4) }',
    '- zones.back: { length(-0.45..2.5), fade(0..1), volume(0..0.38), layers(1..3), taper(0..0.65), flare(0..0.55), endCurl(-0.45内扣..0.45外翻), asymmetry(-0.35..0.35), density(16..46), waveAmp(0..1.4) }',
    '- profileCurve (可选360°精确轮廓): { lengthMultipliers: [8~16个 0.25..2.2 倍数，索引0为正前+Z], flareMultipliers: [...] }',
    '- extras (可选): type 可为 "ponytail"|"low-ponytail"|"bun"|"high-bun"|"low-bun"|"man-bun"|"top-knot"|"twintails"|"braid-left"|"braid-right"|"ahoge"',
    '- customStrands (可选精确引导发束数组): [{ points: [[x,y,z], ...], width, slot(0密..3碎), layer("cutout"|"wispy") }]',
    '',
    '【avatar3d.hair.v2 输出示例】',
    '```json',
    JSON.stringify(example, null, 2),
    '```',
  ].join('\n');
}
