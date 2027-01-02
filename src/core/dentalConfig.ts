import { clampTongue3D } from './tongue3d';
import { clampOral3D } from './oral3d';
import type {
  DentalArchConfig,
  DentalArchCurveConfig,
  GumShapeConfig,
  GumStyle,
  MouthStyle,
  OralCavityStyle,
  TongueMotionPresetId,
  TongueShapeConfig,
  TongueStyle,
  ToothSpec,
  ToothType,
} from './types';

export type DentalPresetId =
  | 'standard'
  | 'vampire'
  | 'anime-fang'
  | 'predator'
  | 'bunny'
  | 'gap'
  | 'gold';

export const VALID_GUM_STYLES: readonly GumStyle[] = [
  'natural',
  'plump',
  'minimal',
  'dark-anime',
  'cartoon',
];

export const VALID_CAVITY_STYLES: readonly OralCavityStyle[] = [
  'natural-depth',
  'anime-cel',
  'shadowed',
  'warm-glow',
];

export const VALID_TONGUE_STYLES: readonly TongueStyle[] = [
  'anatomical',
  'anime-flat',
  'cute-round',
  'forked',
  'cat-rough',
  'pointed',
  'heart',
];

export const VALID_TONGUE_MOTION_PRESETS: readonly TongueMotionPresetId[] = [
  'natural',
  'crisp',
  'gentle',
  'expressive',
  'minimal',
];

export const DEFAULT_TONGUE_SHAPE_CONFIG: TongueShapeConfig = {
  visible: true,
  widthScale: 1.0,
  lengthScale: 1.0,
  tipWidthScale: 1.0,
  tipSharpness: 0.25,
  forkDepth: 0.0,
  sulcusDepth: 1.0,
  sheenIntensity: 1.0,
  restHeight: 0.0,
  motionPreset: 'natural',
  liftGain: 1.0,
  curlGain: 1.0,
  bladeGain: 1.0,
  protrusionGain: 1.0,
  flattenInRound: 1.0,
  motionSmoothness: 0.35,
  microDrift: 1.0,
  archSlopeGain: 1.0,
  thicknessGain: 1.0,
};

export const DEFAULT_GUM_SHAPE_CONFIG: GumShapeConfig = {
  show: true,
  heightScale: 1.0,
  papillaLength: 1.0,
  scallopDepth: 1.0,
  opacity: 1.0,
  sheenIntensity: 1.0,
  rootGlow: 1.0,
  frenulumStrength: 1.0,
  marginShadow: 1.0,
  vestibuleShadow: 1.0,
  stippleTexture: 0.5,
  offsetY: 0.0,
};

export type ArchCurvePresetId =
  | 'natural'
  | 'flat'
  | 'smile-arc'
  | 'square'
  | 'tapered'
  | 'deep';

export const DEFAULT_ARCH_CURVE_CONFIG: DentalArchCurveConfig = {
  widthScale: 1.0,
  depthScale: 1.0,
  curveSpan: 1.0,
  smileCurveY: 1.0,
  depthLift: 1.0,
  archPower: 0.0,
  offsetY: 0.0,
  pitchTilt: 0.0,
  spacingScale: 1.0,
};

export const ARCH_CURVE_PRESETS: ReadonlyArray<{
  id: ArchCurvePresetId;
  label: string;
  desc: string;
  curve: DentalArchCurveConfig;
}> = [
  {
    id: 'natural',
    label: '自然马蹄弧',
    desc: '符合解剖学比例的自然微笑弓形',
    curve: { ...DEFAULT_ARCH_CURVE_CONFIG },
  },
  {
    id: 'flat',
    label: '平齐一字排',
    desc: '整排趋于平直对齐，适合动漫/Q版齐齿',
    curve: {
      widthScale: 1.04,
      depthScale: 0.45,
      curveSpan: 0.96,
      smileCurveY: 0.0,
      depthLift: 0.25,
      archPower: -0.35,
      offsetY: 0.0,
      pitchTilt: 0.0,
      spacingScale: 0.98,
    },
  },
  {
    id: 'smile-arc',
    label: '甜美微笑弧',
    desc: '强化上扬微笑弧线与两侧展宽',
    curve: {
      widthScale: 1.06,
      depthScale: 1.05,
      curveSpan: 1.08,
      smileCurveY: 1.65,
      depthLift: 1.15,
      archPower: 0.05,
      offsetY: 0.0,
      pitchTilt: 0.0,
      spacingScale: 0.98,
    },
  },
  {
    id: 'square',
    label: '宽方大气弓',
    desc: '前牙段平阔方正，转角饱满立体',
    curve: {
      widthScale: 1.16,
      depthScale: 0.72,
      curveSpan: 1.02,
      smileCurveY: 0.55,
      depthLift: 0.80,
      archPower: -0.52,
      offsetY: 0.0,
      pitchTilt: 0.0,
      spacingScale: 1.0,
    },
  },
  {
    id: 'tapered',
    label: '精致V尖弓',
    desc: '前牙微凸聚拢、两侧流线后收',
    curve: {
      widthScale: 0.90,
      depthScale: 1.48,
      curveSpan: 1.0,
      smileCurveY: 1.15,
      depthLift: 1.15,
      archPower: 0.55,
      offsetY: 0.0,
      pitchTilt: 0.0,
      spacingScale: 0.96,
    },
  },
  {
    id: 'deep',
    label: '深邃立体弓',
    desc: '加大纵深曲率与后牙抬升透视',
    curve: {
      widthScale: 1.0,
      depthScale: 1.72,
      curveSpan: 1.15,
      smileCurveY: 1.25,
      depthLift: 1.45,
      archPower: 0.15,
      offsetY: 0.0,
      pitchTilt: 0.08,
      spacingScale: 0.96,
    },
  },
];

/**
 * Normalized arch depth ratio in [0, 1+] along angle `phi`, shaped between
 * square arch (`archPower < 0`) and tapered V-arch (`archPower > 0`).
 * Exact identity `1 - Math.cos(phi)` when `archPower === 0`.
 */
export function evalArchDepthRatio(phi: number, archPower: number): number {
  const base = Math.max(0, 1 - Math.cos(phi));
  if (Math.abs(archPower) < 1e-4) return base;
  const exp = Math.max(0.50, Math.min(1.75, 1 - archPower * 0.72));
  return Math.pow(base, exp);
}

export function clampArchCurveConfig(raw?: Partial<DentalArchCurveConfig> | null): DentalArchCurveConfig {
  if (!raw || typeof raw !== 'object') return { ...DEFAULT_ARCH_CURVE_CONFIG };
  return {
    widthScale: clampNum(raw.widthScale, 0.65, 1.45, 1.0),
    depthScale: clampNum(raw.depthScale, 0.30, 2.00, 1.0),
    curveSpan: clampNum(raw.curveSpan, 0.50, 1.40, 1.0),
    smileCurveY: clampNum(raw.smileCurveY, -1.50, 2.00, 1.0),
    depthLift: clampNum(raw.depthLift, 0.00, 2.00, 1.0),
    archPower: clampNum(raw.archPower, -0.60, 0.80, 0.0),
    offsetY: clampNum(raw.offsetY, -0.80, 0.80, 0.0),
    pitchTilt: clampNum(raw.pitchTilt, -1.00, 1.00, 0.0),
    spacingScale: clampNum(raw.spacingScale, 0.55, 1.35, 1.0),
  };
}

/** Zero-allocation fast getter returning static DEFAULT_ARCH_CURVE_CONFIG when unset. */
export function getArchCurveConfigFast(
  cfg: DentalArchConfig | null | undefined,
  arch: 'upper' | 'lower'
): DentalArchCurveConfig {
  if (!cfg) return DEFAULT_ARCH_CURVE_CONFIG;
  const linked = cfg.archLinked !== false;
  const src = linked
    ? (cfg.upperArchCurve ?? cfg.lowerArchCurve)
    : (arch === 'upper' ? cfg.upperArchCurve : cfg.lowerArchCurve);
  return src ?? DEFAULT_ARCH_CURVE_CONFIG;
}

export function isArchCurveDefault(c?: DentalArchCurveConfig | null): boolean {
  if (!c) return true;
  return (
    Math.abs((c.widthScale ?? 1) - 1) < 1e-3 &&
    Math.abs((c.depthScale ?? 1) - 1) < 1e-3 &&
    Math.abs((c.curveSpan ?? 1) - 1) < 1e-3 &&
    Math.abs((c.smileCurveY ?? 1) - 1) < 1e-3 &&
    Math.abs((c.depthLift ?? 1) - 1) < 1e-3 &&
    Math.abs(c.archPower ?? 0) < 1e-3 &&
    Math.abs(c.offsetY ?? 0) < 1e-3 &&
    Math.abs(c.pitchTilt ?? 0) < 1e-3 &&
    Math.abs((c.spacingScale ?? 1) - 1) < 1e-3
  );
}

export const TONGUE_MOTION_PRESETS: ReadonlyArray<{
  id: TongueMotionPresetId;
  label: string;
  desc: string;
  patch: Pick<
    TongueShapeConfig,
    | 'motionPreset'
    | 'liftGain'
    | 'curlGain'
    | 'bladeGain'
    | 'protrusionGain'
    | 'flattenInRound'
    | 'motionSmoothness'
    | 'microDrift'
  >;
}> = [
  {
    id: 'natural',
    label: '标准自然',
    desc: '均衡还原人声齿龈、翘舌与舌面规律',
    patch: {
      motionPreset: 'natural',
      liftGain: 1.0,
      curlGain: 1.0,
      bladeGain: 1.0,
      protrusionGain: 1.0,
      flattenInRound: 1.0,
      motionSmoothness: 0.35,
      microDrift: 1.0,
    },
  },
  {
    id: 'crisp',
    label: '播音咬字',
    desc: '强化抬舌抵腭与翘舌卷曲，咬字清晰干脆',
    patch: {
      motionPreset: 'crisp',
      liftGain: 1.32,
      curlGain: 1.28,
      bladeGain: 1.22,
      protrusionGain: 1.2,
      flattenInRound: 1.2,
      motionSmoothness: 0.18,
      microDrift: 0.85,
    },
  },
  {
    id: 'gentle',
    label: '柔和顺滑',
    desc: '加重过渡惯性并缓和幅度，减少急促弹跳',
    patch: {
      motionPreset: 'gentle',
      liftGain: 0.72,
      curlGain: 0.65,
      bladeGain: 0.76,
      protrusionGain: 0.55,
      flattenInRound: 0.9,
      motionSmoothness: 0.72,
      microDrift: 0.75,
    },
  },
  {
    id: 'expressive',
    label: '活泼拟兽',
    desc: '大幅伸舌卷舌与灵活微颤，适合动漫/拟兽',
    patch: {
      motionPreset: 'expressive',
      liftGain: 1.28,
      curlGain: 1.25,
      bladeGain: 1.18,
      protrusionGain: 1.55,
      flattenInRound: 1.1,
      motionSmoothness: 0.28,
      microDrift: 1.4,
    },
  },
  {
    id: 'minimal',
    label: '极简少动',
    desc: '保持低平稳定，关闭齿间吐舌与大幅卷曲',
    patch: {
      motionPreset: 'minimal',
      liftGain: 0.32,
      curlGain: 0.25,
      bladeGain: 0.35,
      protrusionGain: 0.0,
      flattenInRound: 0.65,
      motionSmoothness: 0.78,
      microDrift: 0.25,
    },
  },
];

export const ORAL_APPEARANCE_PRESETS: ReadonlyArray<{
  id: string;
  label: string;
  gumColor: string;
  gumStyle: GumStyle;
  cavityColor: string;
  cavityStyle: OralCavityStyle;
  tongueColor: string;
  tongueStyle: TongueStyle;
}> = [
  {
    id: 'natural',
    label: '自然仿真',
    gumColor: 'auto',
    gumStyle: 'natural',
    cavityColor: 'auto',
    cavityStyle: 'natural-depth',
    tongueColor: 'auto',
    tongueStyle: 'anatomical',
  },
  {
    id: 'anime',
    label: '日系二次元',
    gumColor: '#c95c70',
    gumStyle: 'minimal',
    cavityColor: '#541624',
    cavityStyle: 'anime-cel',
    tongueColor: '#ee7f95',
    tongueStyle: 'anime-flat',
  },
  {
    id: 'cute',
    label: '萌系软粉',
    gumColor: '#dd7388',
    gumStyle: 'plump',
    cavityColor: '#691c30',
    cavityStyle: 'warm-glow',
    tongueColor: '#f38aa0',
    tongueStyle: 'cute-round',
  },
  {
    id: 'vampire',
    label: '暗夜吸血鬼',
    gumColor: '#691b2e',
    gumStyle: 'dark-anime',
    cavityColor: '#1b0711',
    cavityStyle: 'shadowed',
    tongueColor: '#b83f5b',
    tongueStyle: 'forked',
  },
  {
    id: 'beast',
    label: '猫系/兽耳',
    gumColor: '#b3465a',
    gumStyle: 'plump',
    cavityColor: '#45121d',
    cavityStyle: 'warm-glow',
    tongueColor: '#e8768c',
    tongueStyle: 'cat-rough',
  },
  {
    id: 'fantasy',
    label: '异界魅影紫',
    gumColor: '#60326e',
    gumStyle: 'dark-anime',
    cavityColor: '#210d30',
    cavityStyle: 'shadowed',
    tongueColor: '#9c52b5',
    tongueStyle: 'forked',
  },
];

const DEFAULT_UPPER_LIPS_WEIGHTS = [0.76, 0.84, 0.94, 0.84, 1.08, 1.08, 0.84, 0.94, 0.84, 0.76];
const DEFAULT_UPPER_MUZZLE_WEIGHTS = [0.82, 0.98, 1.1, 1.1, 0.98, 0.82];
const DEFAULT_UPPER_CAT_WEIGHTS = [0.84, 1.02, 0.78, 0.78, 1.02, 0.84];
const DEFAULT_UPPER_BUNNY_WEIGHTS = [0.72, 1.24, 1.24, 0.72];
const DEFAULT_LOWER_LIPS_WEIGHTS = [0.78, 0.86, 0.9, 0.78, 0.7, 0.7, 0.78, 0.9, 0.86, 0.78];

function clampNum(v: unknown, min: number, max: number, fallback: number, prec = 100): number {
  if (typeof v !== 'number' || !Number.isFinite(v)) return fallback;
  return Math.round(Math.max(min, Math.min(max, v)) * prec) / prec;
}

export function sanitizeHexOrAuto(v: unknown): string {
  if (typeof v !== 'string') return 'auto';
  const trimmed = v.trim();
  if (!trimmed || trimmed.toLowerCase() === 'auto') return 'auto';
  if (/^#[0-9a-fA-F]{6}$/.test(trimmed)) return trimmed.toLowerCase();
  if (/^#[0-9a-fA-F]{3}$/.test(trimmed)) {
    const r = trimmed[1];
    const g = trimmed[2];
    const b = trimmed[3];
    return `#${r}${r}${g}${g}${b}${b}`.toLowerCase();
  }
  return 'auto';
}

export function getBaseToothWeights(arch: 'upper' | 'lower', mouthStyle: MouthStyle = 'lips'): readonly number[] {
  if (arch === 'lower') {
    if (mouthStyle === 'cat') return DEFAULT_UPPER_CAT_WEIGHTS;
    if (mouthStyle === 'bunny') return DEFAULT_UPPER_BUNNY_WEIGHTS;
    if (mouthStyle === 'muzzle') return DEFAULT_UPPER_MUZZLE_WEIGHTS;
    return DEFAULT_LOWER_LIPS_WEIGHTS;
  }
  if (mouthStyle === 'cat') return DEFAULT_UPPER_CAT_WEIGHTS;
  if (mouthStyle === 'bunny') return DEFAULT_UPPER_BUNNY_WEIGHTS;
  return mouthStyle === 'muzzle' ? DEFAULT_UPPER_MUZZLE_WEIGHTS : DEFAULT_UPPER_LIPS_WEIGHTS;
}

export function makeDefaultTooth(
  arch: 'upper' | 'lower',
  index: number,
  totalCount: number,
  mouthStyle: MouthStyle = 'lips'
): ToothSpec {
  const isCanine = totalCount >= 8 && (index === 2 || index === totalCount - 3);
  const isCatCanine = mouthStyle === 'cat' && totalCount === 6 && (index === 1 || index === 4);
  const isCatIncisor = mouthStyle === 'cat' && totalCount === 6 && (index === 2 || index === 3);
  const isMuzzleCanine = mouthStyle === 'muzzle' && totalCount === 6 && (index === 1 || index === 4);
  const isBunnyIncisor = mouthStyle === 'bunny' && arch === 'upper' && (index === 1 || index === 2);
  const isBunnyOuterHidden = mouthStyle === 'bunny' && arch === 'upper' && (index === 0 || index === totalCount - 1);
  const isAnimeFang = (mouthStyle === 'anime' || mouthStyle === 'cartoon') && (index === 2 || index === totalCount - 3);

  const isFang = isCatCanine || isMuzzleCanine || isAnimeFang;
  return {
    id: `${arch}-${index}-${Math.random().toString(36).slice(2, 6)}`,
    enabled: !isBunnyOuterHidden,
    type: isBunnyOuterHidden ? 'missing' : isBunnyIncisor ? 'round' : isFang ? 'fang' : 'normal',
    widthScale: isBunnyIncisor ? 1.24 : isCatIncisor ? 0.78 : isCatCanine ? 0.92 : 1.0,
    heightScale: isCatCanine
      ? arch === 'upper'
        ? 1.44
        : 1.28
      : isCatIncisor
        ? 0.68
        : isBunnyIncisor
          ? 1.52
          : mouthStyle === 'bunny'
            ? 0.72
            : isMuzzleCanine
              ? arch === 'upper'
                ? 1.38
                : 1.22
              : isAnimeFang
                ? 1.3
                : isCanine
                  ? 1.05
                  : 1.0,
    offsetX: 0,
    offsetY: isCatCanine
      ? arch === 'upper'
        ? 0.16
        : 0.1
      : isBunnyIncisor
        ? 0.18
        : isMuzzleCanine || isAnimeFang
          ? 0.12
          : 0,
    offsetZ: 0,
    tiltDeg: 0,
    pointiness: isCatCanine
      ? 0.92
      : isMuzzleCanine || isAnimeFang
        ? 0.84
        : isCatIncisor
          ? 0.18
          : isBunnyIncisor
            ? 0
            : isCanine
              ? 0.28
              : 0.06,
  };
}

export function createDefaultDentalConfig(mouthStyle: MouthStyle = 'lips'): DentalArchConfig {
  const upperN =
    mouthStyle === 'muzzle' || mouthStyle === 'cat'
      ? 6
      : mouthStyle === 'chibi' || mouthStyle === 'bunny'
        ? 4
        : 8;
  const lowerN =
    mouthStyle === 'muzzle' || mouthStyle === 'cat'
      ? 6
      : mouthStyle === 'chibi' || mouthStyle === 'bunny'
        ? 4
        : 8;
  const isAnim = mouthStyle === 'anime' || mouthStyle === 'chibi' || mouthStyle === 'cartoon';
  const isCat = mouthStyle === 'cat';
  const isBunny = mouthStyle === 'bunny';
  const isBeak = mouthStyle === 'beak';

  return {
    upper: Array.from({ length: upperN }, (_, i) => makeDefaultTooth('upper', i, upperN, mouthStyle)),
    lower: Array.from({ length: lowerN }, (_, i) => makeDefaultTooth('lower', i, lowerN, mouthStyle)),
    upperShow: mouthStyle !== 'chibi' && !isBeak,
    lowerShow: !isBeak && !isBunny,
    teethOffsetZ: 0,
    enamelBright: isAnim || isBunny ? 1.15 : isCat ? 1.08 : 1.0,
    gumHueShift: 0,
    gumColor: isCat ? '#b3465a' : isBunny ? '#dd7388' : 'auto',
    gumStyle: isCat || isBunny ? 'plump' : 'natural',
    gumConfig: createDefaultGumShapeConfig(isCat || isBunny ? 'plump' : 'natural'),
    cavityColor: isCat ? '#45121d' : isBunny ? '#5c182a' : isBeak ? '#291215' : 'auto',
    cavityStyle: isCat || isBunny ? 'warm-glow' : 'natural-depth',
    tongueColor: isCat ? '#e8768c' : isBunny ? '#f38aa0' : 'auto',
    tongueStyle: isCat ? 'cat-rough' : isBunny || isBeak ? 'cute-round' : 'anatomical',
    tongueConfig: createDefaultTongueShapeConfig(
      isCat ? 'cat-rough' : isBunny || isBeak ? 'cute-round' : 'anatomical'
    ),
  };
}

export function createDefaultTongueShapeConfig(
  tongueStyle: TongueStyle = 'anatomical'
): TongueShapeConfig {
  return {
    ...DEFAULT_TONGUE_SHAPE_CONFIG,
    widthScale:
      tongueStyle === 'cute-round'
        ? 1.12
        : tongueStyle === 'forked' || tongueStyle === 'pointed'
          ? 0.88
          : 1.0,
    tipSharpness:
      tongueStyle === 'pointed'
        ? 0.78
        : tongueStyle === 'forked'
          ? 0.65
          : tongueStyle === 'cute-round' || tongueStyle === 'heart'
            ? 0.08
            : 0.25,
    forkDepth: tongueStyle === 'forked' ? 0.45 : tongueStyle === 'heart' ? 0.24 : 0.0,
    sulcusDepth: tongueStyle === 'anime-flat' ? 0.65 : 1.0,
    sheenIntensity: tongueStyle === 'cute-round' ? 1.35 : 1.0,
  };
}

export function clampTongueShapeConfig(
  raw: unknown,
  tongueStyle: TongueStyle = 'anatomical'
): TongueShapeConfig {
  const def = createDefaultTongueShapeConfig(tongueStyle);
  if (!raw || typeof raw !== 'object') return def;
  const src = raw as Partial<TongueShapeConfig>;
  const motionPreset: TongueMotionPresetId =
    typeof src.motionPreset === 'string' &&
    VALID_TONGUE_MOTION_PRESETS.includes(src.motionPreset as TongueMotionPresetId)
      ? (src.motionPreset as TongueMotionPresetId)
      : def.motionPreset;
  return {
    visible: typeof src.visible === 'boolean' ? src.visible : def.visible,
    widthScale: clampNum(src.widthScale, 0.5, 1.55, def.widthScale),
    lengthScale: clampNum(src.lengthScale, 0.55, 1.5, def.lengthScale),
    tipWidthScale: clampNum(src.tipWidthScale, 0.45, 1.55, def.tipWidthScale),
    tipSharpness: clampNum(src.tipSharpness, 0.0, 1.0, def.tipSharpness),
    forkDepth: clampNum(src.forkDepth, 0.0, 1.0, def.forkDepth),
    sulcusDepth: clampNum(src.sulcusDepth, 0.0, 2.0, def.sulcusDepth),
    sheenIntensity: clampNum(src.sheenIntensity, 0.0, 2.0, def.sheenIntensity),
    restHeight: clampNum(src.restHeight, -0.65, 0.65, def.restHeight),
    motionPreset,
    liftGain: clampNum(src.liftGain, 0.0, 2.0, def.liftGain),
    curlGain: clampNum(src.curlGain, 0.0, 2.0, def.curlGain),
    bladeGain: clampNum(src.bladeGain, 0.0, 2.0, def.bladeGain),
    protrusionGain: clampNum(src.protrusionGain, 0.0, 2.0, def.protrusionGain),
    flattenInRound: clampNum(src.flattenInRound, 0.0, 2.0, def.flattenInRound),
    motionSmoothness: clampNum(src.motionSmoothness, 0.0, 1.0, def.motionSmoothness),
    microDrift: clampNum(src.microDrift, 0.0, 2.0, def.microDrift),
    archSlopeGain: clampNum(src.archSlopeGain, 0.0, 2.0, def.archSlopeGain ?? 1.0),
    thicknessGain: clampNum(src.thicknessGain, 0.0, 2.0, def.thicknessGain ?? 1.0),
    ...(src.real3d ? { real3d: clampTongue3D(src.real3d) } : {}),
  };
}

const resolvedTongueConfigCache = new WeakMap<DentalArchConfig, TongueShapeConfig>();

/**
 * Zero-allocation WeakMap-cached TongueShapeConfig resolver for 60fps canvas rendering.
 */
export function getTongueShapeConfigFast(cfg?: DentalArchConfig | null): TongueShapeConfig {
  if (!cfg) return DEFAULT_TONGUE_SHAPE_CONFIG;
  if (!cfg.tongueConfig && (!cfg.tongueStyle || cfg.tongueStyle === 'anatomical')) {
    return DEFAULT_TONGUE_SHAPE_CONFIG;
  }
  let cached = resolvedTongueConfigCache.get(cfg);
  if (!cached) {
    cached = clampTongueShapeConfig(cfg.tongueConfig, cfg.tongueStyle || 'anatomical');
    resolvedTongueConfigCache.set(cfg, cached);
  }
  return cached;
}

const resolvedGumConfigCache = new WeakMap<DentalArchConfig, GumShapeConfig>();

export function createDefaultGumShapeConfig(
  gumStyle: GumStyle = 'natural'
): GumShapeConfig {
  switch (gumStyle) {
    case 'plump':
      return {
        ...DEFAULT_GUM_SHAPE_CONFIG,
        heightScale: 1.25,
        papillaLength: 1.25,
        scallopDepth: 1.15,
        sheenIntensity: 1.35,
        rootGlow: 1.25,
        frenulumStrength: 1.15,
        stippleTexture: 0.4,
      };
    case 'minimal':
      return {
        ...DEFAULT_GUM_SHAPE_CONFIG,
        heightScale: 0.55,
        papillaLength: 0.45,
        scallopDepth: 0.65,
        opacity: 0.62,
        sheenIntensity: 0.4,
        rootGlow: 0.4,
        frenulumStrength: 0.0,
        marginShadow: 0.45,
        vestibuleShadow: 0.4,
        stippleTexture: 0.0,
      };
    case 'dark-anime':
      return {
        ...DEFAULT_GUM_SHAPE_CONFIG,
        papillaLength: 0.9,
        scallopDepth: 1.05,
        sheenIntensity: 0.65,
        rootGlow: 0.55,
        frenulumStrength: 0.5,
        stippleTexture: 0.15,
      };
    case 'cartoon':
      return {
        ...DEFAULT_GUM_SHAPE_CONFIG,
        papillaLength: 0.85,
        scallopDepth: 0.8,
        sheenIntensity: 0.35,
        rootGlow: 0.0,
        frenulumStrength: 0.0,
        marginShadow: 0.9,
        vestibuleShadow: 0.0,
        stippleTexture: 0.0,
      };
    default:
      return { ...DEFAULT_GUM_SHAPE_CONFIG };
  }
}

export function clampGumShapeConfig(
  raw: unknown,
  gumStyle: GumStyle = 'natural'
): GumShapeConfig {
  const def = createDefaultGumShapeConfig(gumStyle);
  if (!raw || typeof raw !== 'object') return def;
  const src = raw as Partial<GumShapeConfig>;
  return {
    show: typeof src.show === 'boolean' ? src.show : def.show,
    heightScale: clampNum(src.heightScale, 0.2, 2.0, def.heightScale),
    papillaLength: clampNum(src.papillaLength, 0.0, 2.0, def.papillaLength),
    scallopDepth: clampNum(src.scallopDepth, 0.0, 2.0, def.scallopDepth),
    opacity: clampNum(src.opacity, 0.0, 1.0, def.opacity),
    sheenIntensity: clampNum(src.sheenIntensity, 0.0, 2.0, def.sheenIntensity),
    rootGlow: clampNum(src.rootGlow, 0.0, 2.0, def.rootGlow),
    frenulumStrength: clampNum(src.frenulumStrength, 0.0, 2.0, def.frenulumStrength),
    marginShadow: clampNum(src.marginShadow, 0.0, 2.0, def.marginShadow),
    vestibuleShadow: clampNum(src.vestibuleShadow, 0.0, 2.0, def.vestibuleShadow),
    stippleTexture: clampNum(src.stippleTexture, 0.0, 1.5, def.stippleTexture),
    offsetY: clampNum(src.offsetY, -0.5, 0.5, def.offsetY),
  };
}

/**
 * Zero-allocation WeakMap-cached GumShapeConfig resolver for 60fps sprite synthesis.
 */
export function getGumShapeConfigFast(cfg?: DentalArchConfig | null): GumShapeConfig {
  if (!cfg) return DEFAULT_GUM_SHAPE_CONFIG;
  if (!cfg.gumConfig && (!cfg.gumStyle || cfg.gumStyle === 'natural')) {
    return DEFAULT_GUM_SHAPE_CONFIG;
  }
  let cached = resolvedGumConfigCache.get(cfg);
  if (!cached) {
    cached = clampGumShapeConfig(cfg.gumConfig, cfg.gumStyle || 'natural');
    resolvedGumConfigCache.set(cfg, cached);
  }
  return cached;
}

export function adaptDentalConfigForMouthStyle(
  prev: DentalArchConfig | null | undefined,
  nextMouthStyle: MouthStyle
): DentalArchConfig {
  const next = createDefaultDentalConfig(nextMouthStyle);
  if (!prev) return next;
  return {
    ...next,
    teethOffsetZ: prev.teethOffsetZ ?? 0,
    gumHueShift: prev.gumHueShift,
    enamelBright:
      nextMouthStyle === 'cat' || nextMouthStyle === 'bunny' || nextMouthStyle === 'beak'
        ? next.enamelBright
        : prev.enamelBright,
    ...(typeof prev.toothRelief === 'number'
      ? { toothRelief: clampNum(prev.toothRelief, 0.0, 1.8, 1.0) }
      : {}),
    ...(prev.gumConfig ? { gumConfig: clampGumShapeConfig(prev.gumConfig, next.gumStyle || 'natural') } : {}),
    ...(prev.tongueConfig ? { tongueConfig: clampTongueShapeConfig(prev.tongueConfig, next.tongueStyle || 'anatomical') } : {}),
  };
}

export function createDentalPreset(
  presetId: DentalPresetId,
  mouthStyle: MouthStyle = 'lips'
): DentalArchConfig {
  const cfg = createDefaultDentalConfig(mouthStyle);
  const uN = cfg.upper.length;
  const lN = cfg.lower.length;
  const uCanineL = uN >= 8 ? 2 : 1;
  const uCanineR = uN >= 8 ? uN - 3 : uN - 2;
  const lCanineL = lN >= 8 ? 2 : 1;
  const lCanineR = lN >= 8 ? lN - 3 : lN - 2;
  const midL = Math.floor(uN / 2) - 1;
  const midR = Math.floor(uN / 2);

  switch (presetId) {
    case 'standard':
      return cfg;
    case 'vampire': {
      [uCanineL, uCanineR].forEach((idx) => {
        if (cfg.upper[idx]) {
          cfg.upper[idx] = {
            ...cfg.upper[idx],
            type: 'fang',
            widthScale: 0.96,
            heightScale: 1.85,
            offsetY: 0.28,
            pointiness: 0.96,
          };
        }
      });
      [lCanineL, lCanineR].forEach((idx) => {
        if (cfg.lower[idx]) {
          cfg.lower[idx] = {
            ...cfg.lower[idx],
            type: 'fang',
            widthScale: 0.92,
            heightScale: 1.38,
            offsetY: 0.14,
            pointiness: 0.82,
          };
        }
      });
      return cfg;
    }
    case 'anime-fang': {
      // Cute single right canine snaggletooth (八重齿/虎牙)
      const targetIdx = uCanineR;
      if (cfg.upper[targetIdx]) {
        cfg.upper[targetIdx] = {
          ...cfg.upper[targetIdx],
          type: 'snaggle',
          widthScale: 1.02,
          heightScale: 1.56,
          offsetX: -0.06,
          offsetY: 0.22,
          tiltDeg: 7,
          pointiness: 0.88,
        };
      }
      return cfg;
    }
    case 'predator': {
      cfg.upper = cfg.upper.map((t, idx) => {
        const distFromMid = Math.abs(idx + 0.5 - uN * 0.5);
        const isBigCanine = idx === uCanineL || idx === uCanineR;
        return {
          ...t,
          type: 'fang',
          widthScale: isBigCanine ? 1.04 : 0.94,
          heightScale: isBigCanine ? 1.95 : distFromMid < 1.5 ? 1.32 : 1.48,
          offsetY: isBigCanine ? 0.3 : 0.14,
          pointiness: 0.94,
        };
      });
      cfg.lower = cfg.lower.map((t, idx) => {
        const isBigCanine = idx === lCanineL || idx === lCanineR;
        return {
          ...t,
          type: 'fang',
          widthScale: 0.94,
          heightScale: isBigCanine ? 1.68 : 1.32,
          offsetY: isBigCanine ? 0.22 : 0.1,
          pointiness: 0.9,
        };
      });
      return cfg;
    }
    case 'bunny': {
      [midL, midR].forEach((idx) => {
        if (cfg.upper[idx]) {
          cfg.upper[idx] = {
            ...cfg.upper[idx],
            type: 'round',
            widthScale: 1.24,
            heightScale: 1.46,
            offsetY: 0.16,
            pointiness: 0,
          };
        }
      });
      return cfg;
    }
    case 'gap': {
      if (cfg.upper[midL + 1]) {
        cfg.upper[midL + 1] = {
          ...cfg.upper[midL + 1],
          enabled: false,
          type: 'missing',
        };
      }
      if (cfg.lower[Math.max(0, midL - 1)]) {
        cfg.lower[Math.max(0, midL - 1)] = {
          ...cfg.lower[Math.max(0, midL - 1)],
          enabled: false,
          type: 'missing',
        };
      }
      return cfg;
    }
    case 'gold': {
      if (cfg.upper[uCanineL]) {
        cfg.upper[uCanineL] = {
          ...cfg.upper[uCanineL],
          type: 'gold',
          heightScale: 1.15,
          pointiness: 0.32,
        };
      }
      if (cfg.upper[midR]) {
        cfg.upper[midR] = {
          ...cfg.upper[midR],
          type: 'gold',
          pointiness: 0.05,
        };
      }
      return cfg;
    }
  }
}

const VALID_TOOTH_TYPES: readonly ToothType[] = [
  'normal',
  'fang',
  'round',
  'flat',
  'snaggle',
  'gold',
  'missing',
];

export function clampToothSpec(raw: unknown, fallbackId = 'tooth'): ToothSpec {
  const s = (raw && typeof raw === 'object' ? raw : {}) as Partial<ToothSpec>;
  const type: ToothType =
    typeof s.type === 'string' && VALID_TOOTH_TYPES.includes(s.type as ToothType)
      ? (s.type as ToothType)
      : 'normal';
  const enabled = type === 'missing' ? false : typeof s.enabled === 'boolean' ? s.enabled : true;
  return {
    id: typeof s.id === 'string' && s.id.trim() ? s.id.trim() : fallbackId,
    enabled,
    type,
    widthScale: clampNum(s.widthScale, 0.45, 1.8, 1.0),
    heightScale: clampNum(s.heightScale, 0.45, 2.3, 1.0),
    offsetX: clampNum(s.offsetX, -0.45, 0.45, 0),
    offsetY: clampNum(s.offsetY, -0.45, 0.55, 0),
    offsetZ: clampNum(s.offsetZ, -0.3, 0.85, 0),
    tiltDeg: clampNum(s.tiltDeg, -28, 28, 0, 10),
    pointiness: clampNum(s.pointiness, 0, 1, type === 'fang' || type === 'snaggle' ? 0.9 : 0.08),
  };
}

export function clampDentalArchConfig(
  raw: unknown,
  mouthStyle: MouthStyle = 'lips'
): DentalArchConfig {
  const def = createDefaultDentalConfig(mouthStyle);
  if (!raw || typeof raw !== 'object') return def;
  const src = raw as Partial<DentalArchConfig>;
  const upper =
    Array.isArray(src.upper) && src.upper.length >= 2 && src.upper.length <= 16
      ? src.upper.map((t, i) => clampToothSpec(t, `upper-${i}`))
      : def.upper;
  const lower =
    Array.isArray(src.lower) && src.lower.length >= 2 && src.lower.length <= 16
      ? src.lower.map((t, i) => clampToothSpec(t, `lower-${i}`))
      : def.lower;
  const gumStyle: GumStyle =
    typeof src.gumStyle === 'string' && VALID_GUM_STYLES.includes(src.gumStyle as GumStyle)
      ? (src.gumStyle as GumStyle)
      : 'natural';
  const cavityStyle: OralCavityStyle =
    typeof src.cavityStyle === 'string' && VALID_CAVITY_STYLES.includes(src.cavityStyle as OralCavityStyle)
      ? (src.cavityStyle as OralCavityStyle)
      : 'natural-depth';
  const tongueStyle: TongueStyle =
    typeof src.tongueStyle === 'string' && VALID_TONGUE_STYLES.includes(src.tongueStyle as TongueStyle)
      ? (src.tongueStyle as TongueStyle)
      : 'anatomical';
  const gumConfig = clampGumShapeConfig(src.gumConfig, gumStyle);
  const tongueConfig = clampTongueShapeConfig(src.tongueConfig, tongueStyle);
  const archLinked = typeof src.archLinked === 'boolean' ? src.archLinked : true;
  const upperArchCurve = src.upperArchCurve ? clampArchCurveConfig(src.upperArchCurve) : undefined;
  const lowerArchCurve = src.lowerArchCurve ? clampArchCurveConfig(src.lowerArchCurve) : undefined;
  const toothRelief = clampNum(src.toothRelief, 0.0, 1.8, 1.0);
  return {
    upper,
    lower,
    upperShow: typeof src.upperShow === 'boolean' ? src.upperShow : true,
    lowerShow: typeof src.lowerShow === 'boolean' ? src.lowerShow : true,
    teethOffsetZ: clampNum(src.teethOffsetZ, -0.2, 1.2, 0),
    archLinked,
    ...(upperArchCurve && !isArchCurveDefault(upperArchCurve) ? { upperArchCurve } : {}),
    ...(lowerArchCurve && !isArchCurveDefault(lowerArchCurve) ? { lowerArchCurve } : {}),
    gumHueShift: clampNum(src.gumHueShift, -0.25, 0.25, 0),
    enamelBright: clampNum(src.enamelBright, 0.65, 1.25, 1.0),
    ...(Math.abs(toothRelief - 1.0) > 0.005 ? { toothRelief } : {}),
    gumColor: sanitizeHexOrAuto(src.gumColor),
    gumStyle,
    gumConfig,
    cavityColor: sanitizeHexOrAuto(src.cavityColor),
    cavityStyle,
    tongueColor: sanitizeHexOrAuto(src.tongueColor),
    tongueStyle,
    tongueConfig,
    ...(src.oral3d ? { oral3d: clampOral3D(src.oral3d) } : {}),
  };
}

function makeAlignedSlotId(i: number, len: number): string {
  const half = Math.floor(len / 2);
  if (len % 2 === 1 && i === half) return 'M1';
  if (i < half) return `L${half - i}`;
  return `R${i - (len % 2 === 1 ? half : half - 1)}`;
}

/**
 * Mirrors left half onto right half within a single dental row with negated offsetX & tiltDeg
 * (and zeroes offsetX/tiltDeg on any odd middle tooth) so left and right sides are strictly symmetric.
 */
export function symmetrizeToothRow(row: readonly ToothSpec[]): ToothSpec[] {
  const len = row.length;
  const half = Math.floor(len / 2);
  return row.map((t, idx) => {
    if (len % 2 === 1 && idx === half) {
      return {
        ...t,
        id: makeAlignedSlotId(idx, len),
        offsetX: 0,
        tiltDeg: 0,
      };
    }
    if (idx < half) {
      return { ...t, id: makeAlignedSlotId(idx, len) };
    }
    const srcIdx = len - 1 - idx;
    const src = row[srcIdx];
    return {
      ...src,
      id: makeAlignedSlotId(idx, len),
      offsetX: src.offsetX === 0 ? 0 : -src.offsetX,
      tiltDeg: src.tiltDeg === 0 ? 0 : -src.tiltDeg,
    };
  });
}

/**
 * One-click aligns and bilaterally symmetrizes BOTH upper & lower dental rows plus shared arch curve:
 * - Mirrors left half onto right half for both upper and lower rows
 * - Equalizes tooth slot count and aligns bilateral slot proportions, enabled/missing state, X/Z offsets, and root-pivoted tilt
 * - Synchronizes upper and lower arch curves (`archLinked: true`) to the edited arch's curve
 */
export function alignAndSymmetrizeDentalArches(
  cfg: DentalArchConfig,
  sourceArch: 'upper' | 'lower' = 'upper',
  mouthStyle: MouthStyle = 'lips'
): DentalArchConfig {
  const oppArch: 'upper' | 'lower' = sourceArch === 'upper' ? 'lower' : 'upper';
  const rawSrc = sourceArch === 'upper' ? cfg.upper : cfg.lower;
  const rawOpp = oppArch === 'upper' ? cfg.upper : cfg.lower;
  const symSrc = symmetrizeToothRow(rawSrc);
  const len = symSrc.length;
  const baseOpp =
    rawOpp.length === len
      ? symmetrizeToothRow(rawOpp)
      : Array.from({ length: len }, (_, i) => makeDefaultTooth(oppArch, i, len, mouthStyle));

  const srcBaseW = getBaseToothWeights(sourceArch, mouthStyle);
  const oppBaseW = getBaseToothWeights(oppArch, mouthStyle);

  const alignedOpp = symSrc.map((srcTooth, i) => {
    const oppSeed = baseOpp[i];
    const srcBaseIdx = Math.min(
      srcBaseW.length - 1,
      Math.round((i / Math.max(1, len - 1)) * (srcBaseW.length - 1))
    );
    const oppBaseIdx = Math.min(
      oppBaseW.length - 1,
      Math.round((i / Math.max(1, len - 1)) * (oppBaseW.length - 1))
    );
    const matchedWidth = clampNum(
      (srcTooth.widthScale * (srcBaseW[srcBaseIdx] ?? 0.9)) / Math.max(0.25, oppBaseW[oppBaseIdx] ?? 0.9),
      0.45,
      1.8,
      srcTooth.widthScale
    );
    const srcIsMissing = !srcTooth.enabled || srcTooth.type === 'missing';
    return {
      ...oppSeed,
      id: makeAlignedSlotId(i, len),
      enabled: !srcIsMissing,
      type: srcIsMissing ? ('missing' as const) : oppSeed.type === 'missing' ? ('normal' as const) : oppSeed.type,
      widthScale: matchedWidth,
      offsetX: srcTooth.offsetX,
      offsetZ: srcTooth.offsetZ ?? 0,
      tiltDeg: srcTooth.tiltDeg === 0 ? 0 : -srcTooth.tiltDeg,
    };
  });

  const symAlignedOpp = symmetrizeToothRow(alignedOpp);
  const activeCurve = getArchCurveConfigFast(cfg, sourceArch);
  const hasCustomCurve = !isArchCurveDefault(activeCurve);

  return {
    ...cfg,
    upper: sourceArch === 'upper' ? symSrc : symAlignedOpp,
    lower: sourceArch === 'lower' ? symSrc : symAlignedOpp,
    archLinked: true,
    upperArchCurve: hasCustomCurve ? { ...activeCurve } : undefined,
    lowerArchCurve: undefined,
  };
}

function hashStr32(h: number, str: string): number {
  for (let i = 0; i < str.length; i++) {
    h = (h * 31 + str.charCodeAt(i)) | 0;
  }
  return h;
}

/**
 * Fast deterministic integer fingerprint of a DentalArchConfig for 60fps sprite cache validation.
 */
export function computeDentalConfigHash(cfg?: DentalArchConfig | null): number {
  if (!cfg) return 0;
  let h = (cfg.upperShow ? 1 : 0) | ((cfg.lowerShow ? 1 : 0) << 1) | ((cfg.archLinked === false ? 0 : 1) << 2);
  h = (h * 31 + Math.round((cfg.teethOffsetZ ?? 0) * 100)) | 0;
  const hashArchCurve = (c?: DentalArchCurveConfig | null) => {
    if (!c || isArchCurveDefault(c)) return;
    h = (h * 31 + Math.round((c.widthScale ?? 1) * 100)) | 0;
    h = (h * 31 + Math.round((c.depthScale ?? 1) * 100)) | 0;
    h = (h * 31 + Math.round((c.curveSpan ?? 1) * 100)) | 0;
    h = (h * 31 + Math.round((c.smileCurveY ?? 1) * 100)) | 0;
    h = (h * 31 + Math.round((c.depthLift ?? 1) * 100)) | 0;
    h = (h * 31 + Math.round((c.archPower ?? 0) * 100)) | 0;
    h = (h * 31 + Math.round((c.offsetY ?? 0) * 100)) | 0;
    h = (h * 31 + Math.round((c.pitchTilt ?? 0) * 100)) | 0;
    h = (h * 31 + Math.round((c.spacingScale ?? 1) * 100)) | 0;
  };
  hashArchCurve(cfg.upperArchCurve);
  if (cfg.archLinked === false) hashArchCurve(cfg.lowerArchCurve);
  h = (h * 31 + Math.round((cfg.enamelBright ?? 1) * 100)) | 0;
  h = (h * 31 + Math.round((cfg.toothRelief ?? 1) * 100)) | 0;
  h = (h * 31 + Math.round((cfg.gumHueShift ?? 0) * 100)) | 0;
  h = hashStr32(h, cfg.gumColor || 'auto');
  h = hashStr32(h, cfg.gumStyle || 'natural');
  if (cfg.gumConfig) {
    const gc = cfg.gumConfig;
    h = (h * 31 + (gc.show === false ? 0 : 1)) | 0;
    h = (h * 31 + Math.round((gc.heightScale ?? 1) * 100)) | 0;
    h = (h * 31 + Math.round((gc.papillaLength ?? 1) * 100)) | 0;
    h = (h * 31 + Math.round((gc.scallopDepth ?? 1) * 100)) | 0;
    h = (h * 31 + Math.round((gc.opacity ?? 1) * 100)) | 0;
    h = (h * 31 + Math.round((gc.sheenIntensity ?? 1) * 100)) | 0;
    h = (h * 31 + Math.round((gc.rootGlow ?? 1) * 100)) | 0;
    h = (h * 31 + Math.round((gc.frenulumStrength ?? 1) * 100)) | 0;
    h = (h * 31 + Math.round((gc.marginShadow ?? 1) * 100)) | 0;
    h = (h * 31 + Math.round((gc.vestibuleShadow ?? 1) * 100)) | 0;
    h = (h * 31 + Math.round((gc.stippleTexture ?? 0.5) * 100)) | 0;
    h = (h * 31 + Math.round((gc.offsetY ?? 0) * 100)) | 0;
  }
  h = hashStr32(h, cfg.cavityColor || 'auto');
  h = hashStr32(h, cfg.cavityStyle || 'natural-depth');
  h = hashStr32(h, cfg.tongueColor || 'auto');
  h = hashStr32(h, cfg.tongueStyle || 'anatomical');
  if (cfg.tongueConfig) {
    const tc = cfg.tongueConfig;
    h = (h * 31 + (tc.visible === false ? 0 : 1)) | 0;
    h = (h * 31 + Math.round((tc.widthScale ?? 1) * 100)) | 0;
    h = (h * 31 + Math.round((tc.lengthScale ?? 1) * 100)) | 0;
    h = (h * 31 + Math.round((tc.tipWidthScale ?? 1) * 100)) | 0;
    h = (h * 31 + Math.round((tc.tipSharpness ?? 0.25) * 100)) | 0;
    h = (h * 31 + Math.round((tc.forkDepth ?? 0) * 100)) | 0;
    h = (h * 31 + Math.round((tc.sulcusDepth ?? 1) * 100)) | 0;
    h = (h * 31 + Math.round((tc.sheenIntensity ?? 1) * 100)) | 0;
    h = (h * 31 + Math.round((tc.restHeight ?? 0) * 100)) | 0;
    h = (h * 31 + Math.round((tc.flattenInRound ?? 1) * 100)) | 0;
    h = (h * 31 + Math.round((tc.microDrift ?? 1) * 100)) | 0;
    h = (h * 31 + Math.round((tc.archSlopeGain ?? 1) * 100)) | 0;
    h = (h * 31 + Math.round((tc.thicknessGain ?? 1) * 100)) | 0;
    if (tc.real3d) h = hashStr32(h, JSON.stringify(tc.real3d));
  }
  if (cfg.oral3d) h = hashStr32(h, JSON.stringify(cfg.oral3d));
  const hashRow = (row: ToothSpec[]) => {
    h = (h * 31 + row.length) | 0;
    for (let i = 0; i < row.length; i++) {
      const t = row[i];
      const typeIdx =
        t.type === 'fang'
          ? 1
          : t.type === 'round'
            ? 2
            : t.type === 'flat'
              ? 3
              : t.type === 'snaggle'
                ? 4
                : t.type === 'gold'
                  ? 5
                  : t.type === 'missing'
                    ? 6
                    : 0;
      h = (h * 31 + ((t.enabled ? 1 : 0) | (typeIdx << 1))) | 0;
      h = (h * 31 + Math.round(t.widthScale * 100)) | 0;
      h = (h * 31 + Math.round(t.heightScale * 100)) | 0;
      h = (h * 31 + Math.round(t.offsetX * 100)) | 0;
      h = (h * 31 + Math.round(t.offsetY * 100)) | 0;
      h = (h * 31 + Math.round((t.offsetZ ?? 0) * 100)) | 0;
      h = (h * 31 + Math.round(t.tiltDeg * 10)) | 0;
      h = (h * 31 + Math.round(t.pointiness * 100)) | 0;
    }
  };
  hashRow(cfg.upper);
  hashRow(cfg.lower);
  return h;
}

export type RgbTriple = readonly [number, number, number];

export interface ResolvedOralPalette {
  gumStyle: GumStyle;
  isCustomGumColor: boolean;
  gumUpperTop: RgbTriple;
  gumUpperMid: RgbTriple;
  gumUpperBot: RgbTriple;
  gumUpperPapilla: RgbTriple;
  gumLowerTop: RgbTriple;
  gumLowerMid: RgbTriple;
  gumLowerBot: RgbTriple;
  gumLowerPapilla: RgbTriple;
  cavityStyle: OralCavityStyle;
  isCustomCavityColor: boolean;
  cavityTop: RgbTriple;
  cavityMid: RgbTriple;
  cavityBot: RgbTriple;
  tongueStyle: TongueStyle;
  isCustomTongueColor: boolean;
  tongueTip: RgbTriple;
  tongueBody: RgbTriple;
  tongueRoot: RgbTriple;
  tongueSulcus: RgbTriple;
  tongueHighlight: RgbTriple;
}

export const DEFAULT_ORAL_PALETTE: ResolvedOralPalette = {
  gumStyle: 'natural',
  isCustomGumColor: false,
  gumUpperTop: [58, 14, 21],
  gumUpperMid: [106, 32, 42],
  gumUpperBot: [62, 16, 24],
  gumUpperPapilla: [88, 24, 34],
  gumLowerTop: [124, 46, 56],
  gumLowerMid: [148, 60, 70],
  gumLowerBot: [94, 30, 38],
  gumLowerPapilla: [88, 28, 36],
  cavityStyle: 'natural-depth',
  isCustomCavityColor: false,
  cavityTop: [22, 5, 8],
  cavityMid: [48, 11, 17],
  cavityBot: [76, 22, 30],
  tongueStyle: 'anatomical',
  isCustomTongueColor: false,
  tongueTip: [216, 118, 128],
  tongueBody: [184, 88, 98],
  tongueRoot: [130, 44, 56],
  tongueSulcus: [86, 20, 30],
  tongueHighlight: [252, 228, 232],
};

function parseHexRgb(hex: string): RgbTriple | null {
  if (!/^#[0-9a-fA-F]{6}$/.test(hex)) return null;
  return [
    parseInt(hex.slice(1, 3), 16),
    parseInt(hex.slice(3, 5), 16),
    parseInt(hex.slice(5, 7), 16),
  ];
}

function scaleRgb(rgb: RgbTriple, rMul: number, gMul: number, bMul: number): RgbTriple {
  return [
    Math.max(0, Math.min(255, Math.round(rgb[0] * rMul))),
    Math.max(0, Math.min(255, Math.round(rgb[1] * gMul))),
    Math.max(0, Math.min(255, Math.round(rgb[2] * bMul))),
  ];
}

function lerpRgb(a: RgbTriple, b: RgbTriple, t: number): RgbTriple {
  return [
    Math.max(0, Math.min(255, Math.round(a[0] + (b[0] - a[0]) * t))),
    Math.max(0, Math.min(255, Math.round(a[1] + (b[1] - a[1]) * t))),
    Math.max(0, Math.min(255, Math.round(a[2] + (b[2] - a[2]) * t))),
  ];
}

const resolvedOralPaletteCache = new WeakMap<DentalArchConfig, ResolvedOralPalette>();

/**
 * Zero-allocation WeakMap-cached oral appearance palette for 60fps sprite synthesis.
 * Fast-exits with static DEFAULT_ORAL_PALETTE when default appearance is active.
 */
export function resolveOralPaletteFast(cfg?: DentalArchConfig | null): ResolvedOralPalette {
  if (!cfg) return DEFAULT_ORAL_PALETTE;
  const gumColor = cfg.gumColor;
  const gumStyle = cfg.gumStyle;
  const cavityColor = cfg.cavityColor;
  const cavityStyle = cfg.cavityStyle;
  const tongueColor = cfg.tongueColor;
  const tongueStyle = cfg.tongueStyle;
  const hueShift = cfg.gumHueShift ?? 0;

  if (
    (!gumColor || gumColor === 'auto') &&
    (!gumStyle || gumStyle === 'natural') &&
    (!cavityColor || cavityColor === 'auto') &&
    (!cavityStyle || cavityStyle === 'natural-depth') &&
    (!tongueColor || tongueColor === 'auto') &&
    (!tongueStyle || tongueStyle === 'anatomical') &&
    Math.abs(hueShift) < 0.005
  ) {
    return DEFAULT_ORAL_PALETTE;
  }

  let cached = resolvedOralPaletteCache.get(cfg);
  if (cached) return cached;

  const cleanGumHex = sanitizeHexOrAuto(gumColor);
  const cleanCavHex = sanitizeHexOrAuto(cavityColor);
  const cleanTongueHex = sanitizeHexOrAuto(tongueColor);

  const gumBase = cleanGumHex !== 'auto' ? parseHexRgb(cleanGumHex) : null;
  const cavBase = cleanCavHex !== 'auto' ? parseHexRgb(cleanCavHex) : null;
  const tongueBase = cleanTongueHex !== 'auto' ? parseHexRgb(cleanTongueHex) : null;

  const shiftRgb = (rgb: RgbTriple): RgbTriple => {
    if (Math.abs(hueShift) < 0.005) return rgb;
    return [
      Math.max(0, Math.min(255, Math.round(rgb[0] * (1 + hueShift * 0.25)))),
      Math.max(0, Math.min(255, Math.round(rgb[1] * (1 - hueShift * 0.15)))),
      Math.max(0, Math.min(255, Math.round(rgb[2] * (1 - hueShift * 0.35)))),
    ];
  };

  cached = {
    gumStyle:
      gumStyle && VALID_GUM_STYLES.includes(gumStyle) ? gumStyle : 'natural',
    isCustomGumColor: Boolean(gumBase),
    gumUpperTop: shiftRgb(gumBase ? scaleRgb(gumBase, 0.56, 0.50, 0.54) : DEFAULT_ORAL_PALETTE.gumUpperTop),
    gumUpperMid: shiftRgb(gumBase ? scaleRgb(gumBase, 0.88, 0.84, 0.86) : DEFAULT_ORAL_PALETTE.gumUpperMid),
    gumUpperBot: shiftRgb(gumBase ? scaleRgb(gumBase, 0.52, 0.48, 0.52) : DEFAULT_ORAL_PALETTE.gumUpperBot),
    gumUpperPapilla: shiftRgb(gumBase ? scaleRgb(gumBase, 0.74, 0.68, 0.72) : DEFAULT_ORAL_PALETTE.gumUpperPapilla),
    gumLowerTop: shiftRgb(gumBase ? scaleRgb(gumBase, 0.94, 0.90, 0.92) : DEFAULT_ORAL_PALETTE.gumLowerTop),
    gumLowerMid: shiftRgb(gumBase ? scaleRgb(gumBase, 1.08, 1.04, 1.05) : DEFAULT_ORAL_PALETTE.gumLowerMid),
    gumLowerBot: shiftRgb(gumBase ? scaleRgb(gumBase, 0.74, 0.68, 0.72) : DEFAULT_ORAL_PALETTE.gumLowerBot),
    gumLowerPapilla: shiftRgb(gumBase ? scaleRgb(gumBase, 0.78, 0.72, 0.75) : DEFAULT_ORAL_PALETTE.gumLowerPapilla),
    cavityStyle:
      cavityStyle && VALID_CAVITY_STYLES.includes(cavityStyle) ? cavityStyle : 'natural-depth',
    isCustomCavityColor: Boolean(cavBase),
    cavityTop: cavBase ? scaleRgb(cavBase, 0.42, 0.38, 0.42) : DEFAULT_ORAL_PALETTE.cavityTop,
    cavityMid: cavBase ? scaleRgb(cavBase, 0.95, 0.92, 0.95) : DEFAULT_ORAL_PALETTE.cavityMid,
    cavityBot: cavBase ? scaleRgb(cavBase, 1.28, 1.24, 1.26) : DEFAULT_ORAL_PALETTE.cavityBot,
    tongueStyle:
      tongueStyle && VALID_TONGUE_STYLES.includes(tongueStyle) ? tongueStyle : 'anatomical',
    isCustomTongueColor: Boolean(tongueBase),
    tongueTip: tongueBase ? scaleRgb(tongueBase, 1.06, 1.04, 1.05) : DEFAULT_ORAL_PALETTE.tongueTip,
    tongueBody: tongueBase ? scaleRgb(tongueBase, 0.88, 0.84, 0.86) : DEFAULT_ORAL_PALETTE.tongueBody,
    tongueRoot: tongueBase ? scaleRgb(tongueBase, 0.60, 0.50, 0.55) : DEFAULT_ORAL_PALETTE.tongueRoot,
    tongueSulcus: tongueBase ? scaleRgb(tongueBase, 0.42, 0.28, 0.34) : DEFAULT_ORAL_PALETTE.tongueSulcus,
    tongueHighlight: tongueBase ? lerpRgb(tongueBase, [255, 244, 246], 0.66) : DEFAULT_ORAL_PALETTE.tongueHighlight,
  };
  resolvedOralPaletteCache.set(cfg, cached);
  return cached;
}
