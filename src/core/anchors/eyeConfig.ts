// Split from anchorStorage.ts (behaviour-preserving modularization): eyeConfig responsibility.
import { DEFAULT_GLASSES_CONFIG, DEFAULT_PERSPECTIVE_OCCLUSION, clampNum, cloneLandmarks, isValidPoint, kCircleBezier, normalizeAutoOrHexColor, resolveFullLandmarks, roundSub } from './core';
import { EyeMaskBezier } from './types';
import { R } from './state';
import { EyeCustomConfig, EyeMaskPreset, EyeMaskShape, EyeMotionConfig, EyeMotionPresetId, EyePerspectiveOcclusion, EyebrowConfig, EyebrowRenderMode, EyebrowStylePreset, EyelashConfig, EyelashStyle, FaceLandmarks, GlassesFrameConfig, GlassesFrameShapePreset, GlassesLensFrame, Point2D, PupilSymmetryMode } from '../types';

export const DEFAULT_EYE_RADIUS_NORM = 0.06;

export const MIN_EYE_RADIUS_NORM = 0.015;

export const MAX_EYE_RADIUS_NORM = 0.22;

export const DEFAULT_IRIS_SCALE = 1.0;

export const MIN_IRIS_SCALE = 0.45;

export const MAX_IRIS_SCALE = 1.45;

export const EYE_MASK_PRESETS: Record<Exclude<EyeMaskPreset, 'custom'>, EyeMaskShape> = {
  circle: {
    widthScale: 1.0,
    heightScale: 1.0,
    upperArch: 0.72,
    upperPeakX: 0,
    lowerArch: 0.72,
    lowerPeakX: 0,
    tiltDeg: 0,
    innerLift: 0,
    outerLift: 0,
    feather: 0.42,
  },
  almond: {
    widthScale: 1.04,
    heightScale: 0.62,
    upperArch: 0.56,
    upperPeakX: -0.06,
    lowerArch: 0.42,
    lowerPeakX: 0.08,
    tiltDeg: 4,
    innerLift: -0.05,
    outerLift: 0.06,
    feather: 0.46,
  },
  cat: {
    widthScale: 1.06,
    heightScale: 0.56,
    upperArch: 0.62,
    upperPeakX: 0.14,
    lowerArch: 0.36,
    lowerPeakX: -0.04,
    tiltDeg: 14,
    innerLift: -0.14,
    outerLift: 0.2,
    feather: 0.46,
  },
  droopy: {
    widthScale: 1.0,
    heightScale: 0.68,
    upperArch: 0.56,
    upperPeakX: -0.14,
    lowerArch: 0.52,
    lowerPeakX: 0.06,
    tiltDeg: -10,
    innerLift: 0.08,
    outerLift: -0.18,
    feather: 0.46,
  },
  anime: {
    widthScale: 0.96,
    heightScale: 0.96,
    upperArch: 0.88,
    upperPeakX: 0,
    lowerArch: 0.58,
    lowerPeakX: 0,
    tiltDeg: 2,
    innerLift: -0.04,
    outerLift: 0.04,
    feather: 0.38,
  },
  narrow: {
    widthScale: 1.08,
    heightScale: 0.36,
    upperArch: 0.4,
    upperPeakX: 0,
    lowerArch: 0.32,
    lowerPeakX: 0,
    tiltDeg: 3,
    innerLift: -0.03,
    outerLift: 0.04,
    feather: 0.48,
  },
};

export const DEFAULT_EYELASH_CONFIG: EyelashConfig = {
  enabled: false,
  style: 'natural',
  length: 1.0,
  density: 14,
  thickness: 1.0,
  curl: 0.55,
  outerFlare: 0.45,
  lowerLashes: false,
  lowerLength: 0.65,
  color: '#181016',
  opacity: 0.9,
};

export const EYELASH_STYLE_PRESETS: Record<EyelashStyle, Omit<EyelashConfig, 'enabled' | 'color'>> = {
  natural: {
    style: 'natural',
    length: 0.95,
    density: 15,
    thickness: 0.95,
    curl: 0.52,
    outerFlare: 0.38,
    lowerLashes: false,
    lowerLength: 0.6,
    opacity: 0.88,
  },
  wispy: {
    style: 'wispy',
    length: 1.15,
    density: 18,
    thickness: 0.9,
    curl: 0.72,
    outerFlare: 0.58,
    lowerLashes: true,
    lowerLength: 0.55,
    opacity: 0.9,
  },
  anime: {
    style: 'anime',
    length: 1.32,
    density: 9,
    thickness: 1.48,
    curl: 0.45,
    outerFlare: 0.72,
    lowerLashes: true,
    lowerLength: 0.72,
    opacity: 0.96,
  },
  dramatic: {
    style: 'dramatic',
    length: 1.55,
    density: 20,
    thickness: 1.35,
    curl: 0.85,
    outerFlare: 0.88,
    lowerLashes: true,
    lowerLength: 0.8,
    opacity: 0.95,
  },
  'lower-accent': {
    style: 'lower-accent',
    length: 1.05,
    density: 13,
    thickness: 1.08,
    curl: 0.58,
    outerFlare: 0.45,
    lowerLashes: true,
    lowerLength: 1.15,
    opacity: 0.92,
  },
};

export const DEFAULT_EYE_CUSTOM_CONFIG: EyeCustomConfig = {
  eyelidClosure: 0,
  maxEyelidClosure: 1,
  pupilOffsetX: 0,
  pupilOffsetY: 0,
  maskPreset: 'circle',
  mask: { ...EYE_MASK_PRESETS.circle },
  lashConfig: { ...DEFAULT_EYELASH_CONFIG },
  eyeStyle: 'standard',
  eyelidColor: 'auto',
  eyelidShadow: 1.0,
  irisColor: 'auto',
  scleraColor: 'auto',
  eyeRenderMode: 'overlay',
};

export const DEFAULT_EYE_MOTION_CONFIG: EyeMotionConfig = {
  enabled: true,
  preset: 'natural',
  saccadeIntensity: 1.0,
  saccadeFrequency: 1.0,
  saccadeSpeed: 1.0,
  gazeWanderRange: 1.0,
  eyeContactLock: 1.0,
  vorStabilization: 1.0,
  eyelidGazeFollow: 1.0,
  pupilReactivity: 1.0,
  catchlightLiveliness: 1.0,
  blinkRate: 1.0,
};

export const EYE_MOTION_PRESETS: Record<EyeMotionPresetId, EyeMotionConfig> = {
  natural: { ...DEFAULT_EYE_MOTION_CONFIG },
  lively: {
    enabled: true,
    preset: 'lively',
    saccadeIntensity: 1.35,
    saccadeFrequency: 1.45,
    saccadeSpeed: 1.3,
    gazeWanderRange: 1.45,
    eyeContactLock: 0.9,
    vorStabilization: 1.1,
    eyelidGazeFollow: 1.15,
    pupilReactivity: 1.35,
    catchlightLiveliness: 1.4,
    blinkRate: 1.15,
  },
  calm: {
    enabled: true,
    preset: 'calm',
    saccadeIntensity: 0.68,
    saccadeFrequency: 0.65,
    saccadeSpeed: 0.78,
    gazeWanderRange: 0.75,
    eyeContactLock: 1.15,
    vorStabilization: 1.1,
    eyelidGazeFollow: 1.0,
    pupilReactivity: 0.78,
    catchlightLiveliness: 0.95,
    blinkRate: 0.78,
  },
  focused: {
    enabled: true,
    preset: 'focused',
    saccadeIntensity: 0.45,
    saccadeFrequency: 0.55,
    saccadeSpeed: 1.45,
    gazeWanderRange: 0.35,
    eyeContactLock: 1.4,
    vorStabilization: 1.35,
    eyelidGazeFollow: 0.9,
    pupilReactivity: 0.85,
    catchlightLiveliness: 1.15,
    blinkRate: 0.65,
  },
  shy: {
    enabled: true,
    preset: 'shy',
    saccadeIntensity: 1.25,
    saccadeFrequency: 1.55,
    saccadeSpeed: 1.15,
    gazeWanderRange: 1.6,
    eyeContactLock: 0.38,
    vorStabilization: 0.8,
    eyelidGazeFollow: 1.2,
    pupilReactivity: 1.2,
    catchlightLiveliness: 1.3,
    blinkRate: 1.35,
  },
  minimal: {
    enabled: true,
    preset: 'minimal',
    saccadeIntensity: 0.18,
    saccadeFrequency: 0.35,
    saccadeSpeed: 0.9,
    gazeWanderRange: 0.15,
    eyeContactLock: 1.45,
    vorStabilization: 0.5,
    eyelidGazeFollow: 0.5,
    pupilReactivity: 0.25,
    catchlightLiveliness: 0.8,
    blinkRate: 0.85,
  },
};

export const VALID_EYE_MOTION_PRESETS: readonly EyeMotionPresetId[] = [
  'natural',
  'lively',
  'calm',
  'focused',
  'shy',
  'minimal',
];

export function clampEyeMotionConfig(raw: unknown): EyeMotionConfig {
  const src = (raw && typeof raw === 'object' ? raw : {}) as Partial<EyeMotionConfig>;
  const preset: EyeMotionPresetId =
    typeof src.preset === 'string' && VALID_EYE_MOTION_PRESETS.includes(src.preset as EyeMotionPresetId)
      ? (src.preset as EyeMotionPresetId)
      : DEFAULT_EYE_MOTION_CONFIG.preset;
  return {
    enabled: src.enabled !== false,
    preset,
    saccadeIntensity: clampNum(src.saccadeIntensity, 0, 2.2, DEFAULT_EYE_MOTION_CONFIG.saccadeIntensity, 100),
    saccadeFrequency: clampNum(src.saccadeFrequency, 0.25, 2.5, DEFAULT_EYE_MOTION_CONFIG.saccadeFrequency, 100),
    saccadeSpeed: clampNum(src.saccadeSpeed, 0.4, 2.0, DEFAULT_EYE_MOTION_CONFIG.saccadeSpeed, 100),
    gazeWanderRange: clampNum(src.gazeWanderRange, 0, 2.0, DEFAULT_EYE_MOTION_CONFIG.gazeWanderRange, 100),
    eyeContactLock: clampNum(src.eyeContactLock, 0, 1.5, DEFAULT_EYE_MOTION_CONFIG.eyeContactLock, 100),
    vorStabilization: clampNum(src.vorStabilization, 0, 1.5, DEFAULT_EYE_MOTION_CONFIG.vorStabilization, 100),
    eyelidGazeFollow: clampNum(src.eyelidGazeFollow, 0, 1.5, DEFAULT_EYE_MOTION_CONFIG.eyelidGazeFollow, 100),
    pupilReactivity: clampNum(src.pupilReactivity, 0, 2.0, DEFAULT_EYE_MOTION_CONFIG.pupilReactivity, 100),
    catchlightLiveliness: clampNum(src.catchlightLiveliness, 0, 2.0, DEFAULT_EYE_MOTION_CONFIG.catchlightLiveliness, 100),
    blinkRate: clampNum(src.blinkRate, 0.2, 2.5, DEFAULT_EYE_MOTION_CONFIG.blinkRate, 100),
  };
}

export const clampedEyeMotionConfigCache = new WeakMap<EyeMotionConfig, EyeMotionConfig>();

/**
 * Zero-allocation cached accessor for eyeball & gaze motion dynamics config at 60fps.
 */
export function getEyeMotionConfigFast(
  lm: Pick<FaceLandmarks, 'eyeMotionConfig'> | null | undefined
): EyeMotionConfig {
  const raw = lm?.eyeMotionConfig;
  if (!raw) return DEFAULT_EYE_MOTION_CONFIG;
  let cached = clampedEyeMotionConfigCache.get(raw);
  if (!cached) {
    cached = clampEyeMotionConfig(raw);
    clampedEyeMotionConfigCache.set(raw, cached);
  }
  return cached;
}

export function getEyeMotionConfig(
  lm: Pick<FaceLandmarks, 'eyeMotionConfig'> | null | undefined
): EyeMotionConfig {
  if (!lm?.eyeMotionConfig) {
    return { ...DEFAULT_EYE_MOTION_CONFIG };
  }
  return clampEyeMotionConfig(lm.eyeMotionConfig);
}

export const VALID_LASH_STYLES: readonly EyelashStyle[] = [
  'natural',
  'wispy',
  'anime',
  'dramatic',
  'lower-accent',
];

export function clampEyelashConfig(raw: unknown): EyelashConfig {
  const src = (raw && typeof raw === 'object' ? raw : {}) as Partial<EyelashConfig>;
  const style: EyelashStyle =
    typeof src.style === 'string' && VALID_LASH_STYLES.includes(src.style as EyelashStyle)
      ? (src.style as EyelashStyle)
      : DEFAULT_EYELASH_CONFIG.style;
  const color =
    typeof src.color === 'string' && /^#[0-9a-fA-F]{6}$/.test(src.color.trim())
      ? src.color.trim()
      : DEFAULT_EYELASH_CONFIG.color;
  return {
    enabled: typeof src.enabled === 'boolean' ? src.enabled : false,
    style,
    length: clampNum(src.length, 0.25, 2.2, DEFAULT_EYELASH_CONFIG.length, 100),
    density: Math.round(clampNum(src.density, 4, 28, DEFAULT_EYELASH_CONFIG.density, 1)),
    thickness: clampNum(src.thickness, 0.4, 2.2, DEFAULT_EYELASH_CONFIG.thickness, 100),
    curl: clampNum(src.curl, -0.4, 1.2, DEFAULT_EYELASH_CONFIG.curl, 100),
    outerFlare: clampNum(src.outerFlare, 0, 1.0, DEFAULT_EYELASH_CONFIG.outerFlare, 100),
    lowerLashes: typeof src.lowerLashes === 'boolean' ? src.lowerLashes : false,
    lowerLength: clampNum(src.lowerLength, 0.2, 1.5, DEFAULT_EYELASH_CONFIG.lowerLength, 100),
    color,
    opacity: clampNum(src.opacity, 0.2, 1.0, DEFAULT_EYELASH_CONFIG.opacity, 100),
  };
}

export function clampEyeMaskShape(raw: unknown): EyeMaskShape {
  const src = (raw && typeof raw === 'object' ? raw : {}) as Partial<EyeMaskShape>;
  const def = EYE_MASK_PRESETS.circle;
  return {
    widthScale: clampNum(src.widthScale, 0.55, 1.25, def.widthScale),
    heightScale: clampNum(src.heightScale, 0.18, 1.15, def.heightScale),
    upperArch: clampNum(src.upperArch, -0.25, 1.0, def.upperArch),
    upperPeakX: clampNum(src.upperPeakX, -0.45, 0.45, def.upperPeakX),
    lowerArch: clampNum(src.lowerArch, -0.25, 1.0, def.lowerArch),
    lowerPeakX: clampNum(src.lowerPeakX, -0.45, 0.45, def.lowerPeakX),
    tiltDeg: clampNum(src.tiltDeg, -35, 35, def.tiltDeg, 10),
    innerLift: clampNum(src.innerLift, -0.45, 0.45, def.innerLift),
    outerLift: clampNum(src.outerLift, -0.45, 0.45, def.outerLift),
    feather: clampNum(src.feather, 0, 1, def.feather),
  };
}

export function clampEyePerspectiveOcclusion(raw: unknown): EyePerspectiveOcclusion {
  const src = (raw && typeof raw === 'object' ? raw : {}) as Partial<EyePerspectiveOcclusion>;
  return {
    enabled: Boolean(src.enabled),
    side: src.side === 'outer' ? 'outer' : 'inner',
    inset: clampNum(src.inset, 0, 0.85, DEFAULT_PERSPECTIVE_OCCLUSION.inset, 100),
    angleDeg: clampNum(src.angleDeg, -45, 45, DEFAULT_PERSPECTIVE_OCCLUSION.angleDeg, 10),
    curvature: clampNum(src.curvature, -0.5, 0.5, DEFAULT_PERSPECTIVE_OCCLUSION.curvature, 100),
  };
}

export function clampEyeCustomConfig(raw: unknown): EyeCustomConfig {
  const src = (raw && typeof raw === 'object' ? raw : {}) as Partial<EyeCustomConfig>;
  const validPresets: EyeMaskPreset[] = [
    'circle',
    'almond',
    'cat',
    'droopy',
    'anime',
    'narrow',
    'custom',
  ];
  const maskPreset: EyeMaskPreset =
    typeof src.maskPreset === 'string' && validPresets.includes(src.maskPreset as EyeMaskPreset)
      ? (src.maskPreset as EyeMaskPreset)
      : 'circle';
  const eyelidClosure = clampNum(src.eyelidClosure, 0, 1, 0);
  const maxEyelidClosure = clampNum(src.maxEyelidClosure, eyelidClosure, 1, 1);
  const eyeStyle =
    src.eyeStyle === 'anime' ||
    src.eyeStyle === 'chibi' ||
    src.eyeStyle === 'cartoon' ||
    src.eyeStyle === 'standard'
      ? src.eyeStyle
      : 'standard';
  const eyelidColor = normalizeAutoOrHexColor(src.eyelidColor);
  const eyelidShadow = clampNum(src.eyelidShadow, 0, 1.5, 1.0, 100);
  const irisColor = normalizeAutoOrHexColor(src.irisColor);
  const scleraColor = normalizeAutoOrHexColor(src.scleraColor);
  return {
    eyelidClosure,
    maxEyelidClosure,
    pupilOffsetX: clampNum(src.pupilOffsetX, -1, 1, 0),
    pupilOffsetY: clampNum(src.pupilOffsetY, -1, 1, 0),
    maskPreset,
    mask: clampEyeMaskShape(src.mask ?? (maskPreset !== 'custom' ? EYE_MASK_PRESETS[maskPreset] : EYE_MASK_PRESETS.circle)),
    eyeStyle,
    eyelidColor,
    eyelidShadow,
    irisColor,
    scleraColor,
    ...(src.scleraUniform ? { scleraUniform: true } : {}),
    eyeRenderMode: src.eyeRenderMode === 'native-lid' ? 'native-lid' : 'overlay',
    ...(src.perspectiveOcclusion
      ? { perspectiveOcclusion: clampEyePerspectiveOcclusion(src.perspectiveOcclusion) }
      : {}),
    ...(src.lashConfig ? { lashConfig: clampEyelashConfig(src.lashConfig) } : {}),
  };
}

export const DEFAULT_EYEBROW_CONFIG: EyebrowConfig = {
  style: 'original',
  overlayMode: 'warp',
  thickness: 1.0,
  archHeight: 0.18,
  tailSlope: 0.0,
  innerTilt: 0.0,
  lengthScale: 1.0,
  verticalOffset: 0.0,
  deformationSensitivity: 1.0,
  closureCoupling: 0.75,
  speechProsodyMotion: false,
  subBrowMuscleDeform: false,
  foreheadWrinkles: false,
  foreheadWrinkleIntensity: 1.0,
  glabellaTightness: 1.0,
  periocularTension: 1.0,
  color: '#2a1d1a',
  opacity: 0.88,
};

export const EYEBROW_STYLE_PRESETS: Record<
  EyebrowStylePreset,
  Omit<
    EyebrowConfig,
    | 'deformationSensitivity'
    | 'closureCoupling'
    | 'speechProsodyMotion'
    | 'subBrowMuscleDeform'
    | 'foreheadWrinkles'
    | 'foreheadWrinkleIntensity'
    | 'glabellaTightness'
    | 'periocularTension'
    | 'color'
    | 'opacity'
  >
> = {
  original: {
    style: 'original',
    overlayMode: 'warp',
    thickness: 1.0,
    archHeight: 0.18,
    tailSlope: 0.0,
    innerTilt: 0.0,
    lengthScale: 1.0,
    verticalOffset: 0.0,
  },
  natural: {
    style: 'natural',
    overlayMode: 'blend',
    thickness: 1.0,
    archHeight: 0.28,
    tailSlope: 0.04,
    innerTilt: 0.0,
    lengthScale: 1.0,
    verticalOffset: 0.0,
  },
  arched: {
    style: 'arched',
    overlayMode: 'blend',
    thickness: 0.88,
    archHeight: 0.68,
    tailSlope: 0.24,
    innerTilt: 0.06,
    lengthScale: 1.04,
    verticalOffset: -0.05,
  },
  straight: {
    style: 'straight',
    overlayMode: 'blend',
    thickness: 1.12,
    archHeight: -0.18,
    tailSlope: -0.02,
    innerTilt: -0.04,
    lengthScale: 1.04,
    verticalOffset: 0.02,
  },
  thick: {
    style: 'thick',
    overlayMode: 'blend',
    thickness: 1.56,
    archHeight: 0.24,
    tailSlope: 0.08,
    innerTilt: 0.12,
    lengthScale: 1.08,
    verticalOffset: 0.02,
  },
  slanted: {
    style: 'slanted',
    overlayMode: 'blend',
    thickness: 1.16,
    archHeight: 0.12,
    tailSlope: 0.56,
    innerTilt: 0.24,
    lengthScale: 1.1,
    verticalOffset: -0.02,
  },
  worried: {
    style: 'worried',
    overlayMode: 'blend',
    thickness: 0.86,
    archHeight: 0.18,
    tailSlope: -0.46,
    innerTilt: -0.34,
    lengthScale: 0.96,
    verticalOffset: 0.04,
  },
  thin: {
    style: 'thin',
    overlayMode: 'draw',
    thickness: 0.56,
    archHeight: 0.42,
    tailSlope: 0.12,
    innerTilt: 0.0,
    lengthScale: 1.05,
    verticalOffset: -0.04,
  },
};

export const VALID_EYEBROW_STYLES: readonly EyebrowStylePreset[] = [
  'original',
  'natural',
  'arched',
  'straight',
  'thick',
  'slanted',
  'worried',
  'thin',
];

export const VALID_EYEBROW_MODES: readonly EyebrowRenderMode[] = ['warp', 'blend', 'draw'];

export function clampEyebrowConfig(raw: unknown): EyebrowConfig {
  const src = (raw && typeof raw === 'object' ? raw : {}) as Partial<EyebrowConfig>;
  const style: EyebrowStylePreset =
    typeof src.style === 'string' && VALID_EYEBROW_STYLES.includes(src.style as EyebrowStylePreset)
      ? (src.style as EyebrowStylePreset)
      : DEFAULT_EYEBROW_CONFIG.style;
  const overlayMode: EyebrowRenderMode =
    typeof src.overlayMode === 'string' && VALID_EYEBROW_MODES.includes(src.overlayMode as EyebrowRenderMode)
      ? (src.overlayMode as EyebrowRenderMode)
      : DEFAULT_EYEBROW_CONFIG.overlayMode;
  const color =
    typeof src.color === 'string' && /^#[0-9a-fA-F]{6}$/.test(src.color.trim())
      ? src.color.trim()
      : DEFAULT_EYEBROW_CONFIG.color;
  return {
    style,
    overlayMode,
    thickness: clampNum(src.thickness, 0.4, 2.2, DEFAULT_EYEBROW_CONFIG.thickness, 100),
    archHeight: clampNum(src.archHeight, -0.6, 1.0, DEFAULT_EYEBROW_CONFIG.archHeight, 100),
    tailSlope: clampNum(src.tailSlope, -0.8, 0.8, DEFAULT_EYEBROW_CONFIG.tailSlope, 100),
    innerTilt: clampNum(src.innerTilt, -0.6, 0.6, DEFAULT_EYEBROW_CONFIG.innerTilt, 100),
    lengthScale: clampNum(src.lengthScale, 0.7, 1.35, DEFAULT_EYEBROW_CONFIG.lengthScale, 100),
    verticalOffset: clampNum(src.verticalOffset, -0.5, 0.5, DEFAULT_EYEBROW_CONFIG.verticalOffset, 100),
    deformationSensitivity: clampNum(
      src.deformationSensitivity,
      0.2,
      2.5,
      DEFAULT_EYEBROW_CONFIG.deformationSensitivity,
      100
    ),
    closureCoupling: clampNum(
      src.closureCoupling,
      0,
      2.0,
      DEFAULT_EYEBROW_CONFIG.closureCoupling,
      100
    ),
    speechProsodyMotion:
      typeof src.speechProsodyMotion === 'boolean'
        ? src.speechProsodyMotion
        : DEFAULT_EYEBROW_CONFIG.speechProsodyMotion ?? false,
    subBrowMuscleDeform:
      typeof src.subBrowMuscleDeform === 'boolean'
        ? src.subBrowMuscleDeform
        : DEFAULT_EYEBROW_CONFIG.subBrowMuscleDeform,
    foreheadWrinkles:
      typeof src.foreheadWrinkles === 'boolean'
        ? src.foreheadWrinkles
        : DEFAULT_EYEBROW_CONFIG.foreheadWrinkles,
    foreheadWrinkleIntensity: clampNum(
      src.foreheadWrinkleIntensity,
      0.2,
      2.0,
      DEFAULT_EYEBROW_CONFIG.foreheadWrinkleIntensity ?? 1.0,
      100
    ),
    glabellaTightness: clampNum(
      src.glabellaTightness,
      0,
      2.0,
      DEFAULT_EYEBROW_CONFIG.glabellaTightness ?? 1.0,
      100
    ),
    periocularTension: clampNum(
      src.periocularTension,
      0,
      2.0,
      DEFAULT_EYEBROW_CONFIG.periocularTension ?? 1.0,
      100
    ),
    color,
    opacity: clampNum(src.opacity, 0.15, 1.0, DEFAULT_EYEBROW_CONFIG.opacity, 100),
  };
}

export const clampedEyebrowConfigCache = new WeakMap<EyebrowConfig, EyebrowConfig>();

export function getEyebrowConfigFast(lm: FaceLandmarks): EyebrowConfig {
  const raw = lm.eyebrowConfig;
  if (!raw) return DEFAULT_EYEBROW_CONFIG;
  let cached = clampedEyebrowConfigCache.get(raw);
  if (!cached) {
    cached = clampEyebrowConfig(raw);
    clampedEyebrowConfigCache.set(raw, cached);
  }
  return cached;
}

export function getEyebrowConfig(lm: FaceLandmarks): EyebrowConfig {
  if (!lm.eyebrowConfig) return { ...DEFAULT_EYEBROW_CONFIG };
  return clampEyebrowConfig(lm.eyebrowConfig);
}

export function clampGlassesLensFrame(
  raw: Partial<GlassesLensFrame> | undefined,
  fallback: GlassesLensFrame
): GlassesLensFrame {
  return {
    cx: clampNum(raw?.cx, 20, 980, fallback.cx, 100),
    cy: clampNum(raw?.cy, 20, 980, fallback.cy, 100),
    rx: clampNum(raw?.rx, 15, 240, fallback.rx, 100),
    ry: clampNum(raw?.ry, 12, 200, fallback.ry, 100),
    cornerRadius: clampNum(raw?.cornerRadius, 0, 1, fallback.cornerRadius, 100),
    tiltDeg: clampNum(raw?.tiltDeg, -25, 25, fallback.tiltDeg, 10),
  };
}

export function deriveDefaultGlassesConfig(
  lm?: Partial<FaceLandmarks> | null,
  enabled = false
): GlassesFrameConfig {
  const lx = lm?.leftEye?.x ?? 380;
  const ly = lm?.leftEye?.y ?? 400;
  const rxEye = lm?.rightEye?.x ?? 620;
  const ryEye = lm?.rightEye?.y ?? 400;
  const eyeDist = Math.max(80, Math.hypot(rxEye - lx, ryEye - ly));
  const rx = clampNum(eyeDist * 0.35, 32, 160, 68, 10);
  const ry = clampNum(rx * 0.65, 22, 130, 44, 10);
  const lRad =
    typeof lm?.leftEyeRadius === 'number' && Number.isFinite(lm.leftEyeRadius)
      ? lm.leftEyeRadius * 1000
      : 60;
  const rRad =
    typeof lm?.rightEyeRadius === 'number' && Number.isFinite(lm.rightEyeRadius)
      ? lm.rightEyeRadius * 1000
      : 60;
  return {
    enabled,
    preset: 'rectangular',
    rimThickness: clampNum(eyeDist * 0.062, 6, 26, 12, 10),
    bridgeWidth: clampNum(eyeDist * 0.05, 4, 20, 9, 10),
    bridgeYOffset: -0.35,
    templeLength: clampNum(eyeDist * 0.14, 12, 50, 26, 10),
    halfRimTopOnly: false,
    preserveOverlay: true,
    left: {
      cx: clampNum(lx, 40, 960, 380, 100),
      cy: clampNum(ly + lRad * 0.06, 40, 960, 400, 100),
      rx,
      ry,
      cornerRadius: 0.35,
      tiltDeg: 0,
    },
    right: {
      cx: clampNum(rxEye, 40, 960, 620, 100),
      cy: clampNum(ryEye + rRad * 0.06, 40, 960, 400, 100),
      rx,
      ry,
      cornerRadius: 0.35,
      tiltDeg: 0,
    },
  };
}

export function clampGlassesConfig(
  raw?: Partial<GlassesFrameConfig> | null,
  lm?: Partial<FaceLandmarks> | null
): GlassesFrameConfig {
  const base = lm ? deriveDefaultGlassesConfig(lm, false) : DEFAULT_GLASSES_CONFIG;
  const src = raw ?? {};
  const preset: GlassesFrameShapePreset =
    src.preset === 'round' ||
    src.preset === 'oval' ||
    src.preset === 'rectangular' ||
    src.preset === 'square' ||
    src.preset === 'cat-eye' ||
    src.preset === 'half-rim'
      ? src.preset
      : base.preset;
  return {
    enabled: Boolean(src.enabled),
    preset,
    rimThickness: clampNum(src.rimThickness, 4, 44, base.rimThickness, 10),
    bridgeWidth: clampNum(src.bridgeWidth, 0, 28, base.bridgeWidth, 10),
    bridgeYOffset: clampNum(src.bridgeYOffset, -0.8, 0.8, base.bridgeYOffset, 100),
    templeLength: clampNum(src.templeLength, 0, 80, base.templeLength, 10),
    halfRimTopOnly:
      typeof src.halfRimTopOnly === 'boolean' ? src.halfRimTopOnly : Boolean(base.halfRimTopOnly),
    preserveOverlay:
      typeof src.preserveOverlay === 'boolean' ? src.preserveOverlay : true,
    paintedMaskDataUrl:
      typeof src.paintedMaskDataUrl === 'string' && src.paintedMaskDataUrl.length > 20
        ? src.paintedMaskDataUrl
        : undefined,
    paintedMaskEnabled:
      typeof src.paintedMaskEnabled === 'boolean' ? src.paintedMaskEnabled : true,
    left: clampGlassesLensFrame(src.left, base.left),
    right: clampGlassesLensFrame(src.right, base.right),
  };
}

export function getPaintedGlassesMaskVersion(): number {
  return R._paintedMaskVersion;
}

export function isPointInsidePaintedGlassesMask(
  x: number,
  y: number,
  dataUrl: string
): boolean {
  if (R._cachedMaskRaster && R._cachedMaskRaster.dataUrl === dataUrl) {
    const mx = Math.floor((x / 1000) * R._cachedMaskRaster.width);
    const my = Math.floor((y / 1000) * R._cachedMaskRaster.height);
    if (mx >= 0 && mx < R._cachedMaskRaster.width && my >= 0 && my < R._cachedMaskRaster.height) {
      return R._cachedMaskRaster.alpha[my * R._cachedMaskRaster.width + mx] > 60;
    }
    return false;
  }

  if (R._pendingMaskDataUrl !== dataUrl && typeof Image !== 'undefined') {
    R._pendingMaskDataUrl = dataUrl;
    const img = new Image();
    img.onload = () => {
      try {
        const w = 500;
        const h = 500;
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        if (!ctx) return;
        ctx.drawImage(img, 0, 0, w, h);
        const imgData = ctx.getImageData(0, 0, w, h);
        const src = imgData.data;
        const alpha = new Uint8Array(w * h);
        for (let i = 0, j = 3; j < src.length; i++, j += 4) {
          alpha[i] = src[j] > 20 || src[j - 1] > 20 || src[j - 2] > 20 ? 255 : 0;
        }
        R._cachedMaskRaster = { dataUrl, width: w, height: h, alpha };
        R._paintedMaskVersion++;
        R._pendingMaskDataUrl = null;
      } catch {
        R._pendingMaskDataUrl = null;
      }
    };
    img.onerror = () => {
      R._pendingMaskDataUrl = null;
    };
    img.src = dataUrl;
  }

  return false;
}

export const clampedGlassesConfigCache = new WeakMap<GlassesFrameConfig, GlassesFrameConfig>();

export function getGlassesConfigFast(lm: FaceLandmarks): GlassesFrameConfig {
  const raw = lm.glassesConfig;
  if (!raw) return DEFAULT_GLASSES_CONFIG;
  let cached = clampedGlassesConfigCache.get(raw);
  if (!cached) {
    cached = clampGlassesConfig(raw, lm);
    clampedGlassesConfigCache.set(raw, cached);
  }
  return cached;
}

export function getGlassesConfig(lm: FaceLandmarks): GlassesFrameConfig {
  if (!lm.glassesConfig) return deriveDefaultGlassesConfig(lm, false);
  return clampGlassesConfig(lm.glassesConfig, lm);
}

export function isPointInsideGlassesFrame(
  x: number,
  y: number,
  cfg: GlassesFrameConfig
): boolean {
  if (!cfg.enabled) return false;

  // 1. Check custom hand-painted protection mask
  if (cfg.paintedMaskDataUrl && (cfg.paintedMaskEnabled ?? true)) {
    if (isPointInsidePaintedGlassesMask(x, y, cfg.paintedMaskDataUrl)) {
      return true;
    }
  }

  const checkLens = (lens: GlassesLensFrame) => {
    const rad = (lens.tiltDeg * Math.PI) / 180;
    const cosR = Math.cos(-rad);
    const sinR = Math.sin(-rad);
    const dx = x - lens.cx;
    const dy = y - lens.cy;
    const lx = dx * cosR - dy * sinR;
    const ly = dx * sinR + dy * cosR;

    if (cfg.halfRimTopOnly && ly > 0) return false;

    const rx = Math.max(5, lens.rx);
    const ry = Math.max(5, lens.ry);
    const nx = lx / rx;
    const ny = ly / ry;
    const p = 2 / Math.max(0.15, lens.cornerRadius);
    const dist = Math.pow(Math.pow(Math.abs(nx), p) + Math.pow(Math.abs(ny), p), 1 / p);

    const rimNorm = cfg.rimThickness / Math.min(rx, ry);
    if (dist <= 1.0 + rimNorm) {
      if (cfg.halfRimTopOnly && ly > ry * 0.15) return false;
      return true;
    }
    return false;
  };

  if (checkLens(cfg.left) || checkLens(cfg.right)) return true;

  if (cfg.bridgeWidth > 0) {
    const leftInnerX = cfg.left.cx + cfg.left.rx * 0.85;
    const rightInnerX = cfg.right.cx - cfg.right.rx * 0.85;
    const bridgeMinX = Math.min(leftInnerX, rightInnerX);
    const bridgeMaxX = Math.max(leftInnerX, rightInnerX);
    const bridgeY = (cfg.left.cy + cfg.right.cy) * 0.5 + cfg.bridgeYOffset * cfg.left.ry;
    const halfThick = Math.max(2, cfg.bridgeWidth * 0.5);
    if (
      x >= bridgeMinX &&
      x <= bridgeMaxX &&
      y >= bridgeY - halfThick &&
      y <= bridgeY + halfThick
    ) {
      return true;
    }
  }

  if (cfg.templeLength > 0) {
    const leftOuterX = cfg.left.cx - cfg.left.rx;
    const rightOuterX = cfg.right.cx + cfg.right.rx;
    const templeY = cfg.left.cy - cfg.left.ry * 0.25;
    const halfThick = Math.max(2, cfg.rimThickness * 0.45);
    if (
      (x >= leftOuterX - cfg.templeLength &&
        x <= leftOuterX &&
        Math.abs(y - templeY) <= halfThick) ||
      (x >= rightOuterX &&
        x <= rightOuterX + cfg.templeLength &&
        Math.abs(y - templeY) <= halfThick)
    ) {
      return true;
    }
  }

  return false;
}

export const clampedEyeConfigCache = new WeakMap<EyeCustomConfig, EyeCustomConfig>();

/**
 * Fast cached eye config accessor for 60fps render loop (zero allocations on cache hit).
 */
export function getEyeCustomConfigFast(lm: FaceLandmarks, side: 'left' | 'right'): EyeCustomConfig {
  const raw = side === 'left' ? lm.leftEyeConfig : lm.rightEyeConfig;
  if (!raw) return DEFAULT_EYE_CUSTOM_CONFIG;
  let cached = clampedEyeConfigCache.get(raw);
  if (!cached) {
    cached = clampEyeCustomConfig(raw);
    clampedEyeConfigCache.set(raw, cached);
  }
  return cached;
}

export function getEyeCustomConfig(lm: FaceLandmarks, side: 'left' | 'right'): EyeCustomConfig {
  const raw = side === 'left' ? lm.leftEyeConfig : lm.rightEyeConfig;
  if (!raw) {
    return {
      ...DEFAULT_EYE_CUSTOM_CONFIG,
      mask: { ...EYE_MASK_PRESETS.circle },
    };
  }
  return clampEyeCustomConfig(raw);
}

export function syncEyeConfigsConsistent(
  lm: FaceLandmarks,
  sourceSide: 'left' | 'right' = 'left',
  symmetryMode: PupilSymmetryMode = 'parallel'
): FaceLandmarks {
  const next = cloneLandmarks(lm);
  const srcCfg = clampEyeCustomConfig(getEyeCustomConfig(next, sourceSide));
  const leftOcc = getEyeCustomConfig(next, 'left').perspectiveOcclusion;
  const rightOcc = getEyeCustomConfig(next, 'right').perspectiveOcclusion;
  const otherPupilX =
    symmetryMode === 'mirror'
      ? (srcCfg.pupilOffsetX === 0 ? 0 : -srcCfg.pupilOffsetX)
      : srcCfg.pupilOffsetX;

  const cloneForSide = (
    pupilX: number,
    occ?: EyeCustomConfig['perspectiveOcclusion']
  ): EyeCustomConfig => ({
    ...srcCfg,
    pupilOffsetX: pupilX,
    mask: { ...srcCfg.mask },
    ...(srcCfg.lashConfig ? { lashConfig: { ...srcCfg.lashConfig } } : {}),
    ...(occ ? { perspectiveOcclusion: { ...occ } } : {}),
  });

  next.leftEyeConfig = cloneForSide(
    sourceSide === 'left' ? srcCfg.pupilOffsetX : otherPupilX,
    leftOcc
  );
  next.rightEyeConfig = cloneForSide(
    sourceSide === 'right' ? srcCfg.pupilOffsetX : otherPupilX,
    rightOcc
  );

  const sharedIrisScale = getEyeIrisScale(next, sourceSide);
  next.leftIrisScale = sharedIrisScale;
  next.rightIrisScale = sharedIrisScale;
  next.syncBothEyes = true;
  return next;
}

export function isCustomSingleEyeConfig(cfg?: EyeCustomConfig): boolean {
  if (!cfg) return false;
  if (cfg.perspectiveOcclusion?.enabled) return true;
  if (cfg.lashConfig?.enabled) return true;
  if (cfg.eyeStyle && cfg.eyeStyle !== 'standard') return true;
  if (cfg.eyelidColor && cfg.eyelidColor !== 'auto') return true;
  if (typeof cfg.eyelidShadow === 'number' && Math.abs(cfg.eyelidShadow - 1.0) > 0.02) return true;
  if (cfg.irisColor && cfg.irisColor !== 'auto') return true;
  if (cfg.scleraColor && cfg.scleraColor !== 'auto') return true;
  if (cfg.eyeRenderMode === 'native-lid') return true;
  if (cfg.eyelidClosure > 0.005) return true;
  if (typeof cfg.maxEyelidClosure === 'number' && cfg.maxEyelidClosure < 0.995) return true;
  if (Math.abs(cfg.pupilOffsetX) > 0.005 || Math.abs(cfg.pupilOffsetY) > 0.005) return true;
  if (cfg.maskPreset !== 'circle') return true;
  const d = EYE_MASK_PRESETS.circle;
  const m = cfg.mask;
  return (
    Math.abs(m.widthScale - d.widthScale) > 0.01 ||
    Math.abs(m.heightScale - d.heightScale) > 0.01 ||
    Math.abs(m.upperArch - d.upperArch) > 0.01 ||
    Math.abs(m.upperPeakX - d.upperPeakX) > 0.01 ||
    Math.abs(m.lowerArch - d.lowerArch) > 0.01 ||
    Math.abs(m.lowerPeakX - d.lowerPeakX) > 0.01 ||
    Math.abs(m.tiltDeg - d.tiltDeg) > 0.5 ||
    Math.abs(m.innerLift - d.innerLift) > 0.01 ||
    Math.abs(m.outerLift - d.outerLift) > 0.01 ||
    Math.abs(m.feather - d.feather) > 0.02
  );
}

export function hasCustomEyeConfig(lm: FaceLandmarks): boolean {
  if (!lm.leftEyeConfig && !lm.rightEyeConfig) return false;
  return isCustomSingleEyeConfig(lm.leftEyeConfig) || isCustomSingleEyeConfig(lm.rightEyeConfig);
}

export function createEmptyEyeMaskBezier(): EyeMaskBezier {
  return {
    inner: { x: 0, y: 0 },
    outer: { x: 0, y: 0 },
    upperPeak: { x: 0, y: 0 },
    lowerTrough: { x: 0, y: 0 },
    u1c1: { x: 0, y: 0 },
    u1c2: { x: 0, y: 0 },
    u2c1: { x: 0, y: 0 },
    u2c2: { x: 0, y: 0 },
    l1c1: { x: 0, y: 0 },
    l1c2: { x: 0, y: 0 },
    l2c1: { x: 0, y: 0 },
    l2c2: { x: 0, y: 0 },
    closure: 0,
    hasOcclusion: false,
    occSide: 'inner',
    occTop: { x: 0, y: 0 },
    occBot: { x: 0, y: 0 },
    occCtrl: { x: 0, y: 0 },
  };
}

/**
 * Computes exact 4-segment cubic Bezier eye aperture mask into an existing EyeMaskBezier struct
 * with zero heap allocations.
 */
export function computeEyeMaskBezierInto(
  cx: number,
  cy: number,
  r: number,
  side: 'left' | 'right',
  cfg: EyeCustomConfig,
  effectiveClosure: number,
  out: EyeMaskBezier
): EyeMaskBezier {
  const sign = side === 'left' ? -1 : 1; // -sign = inner corner (toward nose), +sign = outer corner (toward ear)
  const m = cfg.mask;
  const halfW = r * m.widthScale;
  const cl = effectiveClosure < 0 ? 0 : effectiveClosure > 1 ? 1 : effectiveClosure;
  const widen = effectiveClosure < 0 ? (effectiveClosure < -0.35 ? 0.35 : -effectiveClosure) : 0;
  const ryOpen = r * m.heightScale * (1 + widen * 0.65);

  const tiltRad = (m.tiltDeg * Math.PI) / 180;
  const rot = -sign * tiltRad;
  const cosR = Math.cos(rot);
  const sinR = Math.sin(rot);

  const innerLx = -sign * halfW;
  const innerLy = -m.innerLift * r;
  const outerLx = sign * halfW;
  const outerLy = -m.outerLift * r;

  const upperOpenY = -ryOpen;
  const lowerOpenY = ryOpen;
  // Upper lid travels ~78% downward, lower lid rises ~22% to meet naturally along lash slit at cl = 1
  const meetLy = upperOpenY * 0.22 + lowerOpenY * 0.78;
  const upperLy = upperOpenY * (1 - cl) + meetLy * cl;
  const lowerLy = lowerOpenY * (1 - cl) + meetLy * cl;

  const upperPeakLx = sign * m.upperPeakX * halfW;
  const lowerTroughLx = sign * m.lowerPeakX * halfW;

  const uClampedArch = Math.max(-0.25, Math.min(1.0, m.upperArch));
  const uT = uClampedArch / 0.72;
  const uBaseK = Math.max(0.04, Math.min(0.86, kCircleBezier * uT));
  const uKv = uBaseK * (1 - cl * 0.65) + 0.18 * cl;
  const uKh = uBaseK * (1 - cl * 0.25) + 0.42 * cl;
  const uInset = uT < 1 ? Math.max(0, 1 - uT) * 0.26 * (1 - cl) + cl * 0.2 : 0;

  const lClampedArch = Math.max(-0.25, Math.min(1.0, m.lowerArch));
  const lT = lClampedArch / 0.72;
  const lBaseK = Math.max(0.04, Math.min(0.86, kCircleBezier * lT));
  const lKv = lBaseK * (1 - cl * 0.65) + 0.18 * cl;
  const lKh = lBaseK * (1 - cl * 0.25) + 0.42 * cl;
  const lInset = lT < 1 ? Math.max(0, 1 - lT) * 0.26 * (1 - cl) + cl * 0.2 : 0;

  const s1dx = upperPeakLx - innerLx;
  const s1dy = upperLy - innerLy;
  const s2dx = outerLx - upperPeakLx;
  const s2dy = outerLy - upperLy;

  const s3dx = lowerTroughLx - outerLx;
  const s3dy = lowerLy - outerLy;
  const s4dx = innerLx - lowerTroughLx;
  const s4dy = innerLy - lowerLy;

  out.inner.x = cx + innerLx * cosR - innerLy * sinR;
  out.inner.y = cy + innerLx * sinR + innerLy * cosR;

  out.outer.x = cx + outerLx * cosR - outerLy * sinR;
  out.outer.y = cy + outerLx * sinR + outerLy * cosR;

  out.upperPeak.x = cx + upperPeakLx * cosR - upperLy * sinR;
  out.upperPeak.y = cy + upperPeakLx * sinR + upperLy * cosR;

  out.lowerTrough.x = cx + lowerTroughLx * cosR - lowerLy * sinR;
  out.lowerTrough.y = cy + lowerTroughLx * sinR + lowerLy * cosR;

  let lx = innerLx + s1dx * uInset;
  let ly = innerLy + s1dy * uKv;
  out.u1c1.x = cx + lx * cosR - ly * sinR;
  out.u1c1.y = cy + lx * sinR + ly * cosR;

  lx = upperPeakLx - s1dx * uKh;
  ly = upperLy;
  out.u1c2.x = cx + lx * cosR - ly * sinR;
  out.u1c2.y = cy + lx * sinR + ly * cosR;

  lx = upperPeakLx + s2dx * uKh;
  ly = upperLy;
  out.u2c1.x = cx + lx * cosR - ly * sinR;
  out.u2c1.y = cy + lx * sinR + ly * cosR;

  lx = outerLx - s2dx * uInset;
  ly = outerLy - s2dy * uKv;
  out.u2c2.x = cx + lx * cosR - ly * sinR;
  out.u2c2.y = cy + lx * sinR + ly * cosR;

  lx = outerLx + s3dx * lInset;
  ly = outerLy + s3dy * lKv;
  out.l1c1.x = cx + lx * cosR - ly * sinR;
  out.l1c1.y = cy + lx * sinR + ly * cosR;

  lx = lowerTroughLx - s3dx * lKh;
  ly = lowerLy;
  out.l1c2.x = cx + lx * cosR - ly * sinR;
  out.l1c2.y = cy + lx * sinR + ly * cosR;

  lx = lowerTroughLx + s4dx * lKh;
  ly = lowerLy;
  out.l2c1.x = cx + lx * cosR - ly * sinR;
  out.l2c1.y = cy + lx * sinR + ly * cosR;

  lx = innerLx - s4dx * lInset;
  ly = innerLy - s4dy * lKv;
  out.l2c2.x = cx + lx * cosR - ly * sinR;
  out.l2c2.y = cy + lx * sinR + ly * cosR;

  // 3/4 perspective / side profile occlusion mask (e.g. nose bridge or face contour blocking eye aperture)
  const occ = cfg.perspectiveOcclusion;
  const hasOcc = Boolean(occ && occ.enabled && occ.inset > 0.01);
  out.hasOcclusion = hasOcc;

  if (hasOcc && occ) {
    const isNasal = (occ.side ?? 'inner') !== 'outer';
    out.occSide = isNasal ? 'inner' : 'outer';
    const insetSpan = Math.max(2, Math.min(halfW * 1.85, halfW * 2 * occ.inset));
    const cutLx = isNasal
      ? innerLx + sign * insetSpan
      : outerLx - sign * insetSpan;
    const angleRad = (((occ.angleDeg ?? 0) * Math.PI) / 180) * (isNasal ? sign : -sign);
    const tanA = Math.tan(angleRad);

    const topLy = upperLy - r * 0.12;
    const topLx = cutLx - (topLy - 0) * tanA;
    const botLy = lowerLy + r * 0.12;
    const botLx = cutLx - (botLy - 0) * tanA;
    const midLy = (topLy + botLy) * 0.5;
    const bow = (occ.curvature ?? 0) * halfW * 0.55;
    const midLx = (topLx + botLx) * 0.5 - (isNasal ? sign : -sign) * bow;

    out.occTop.x = cx + topLx * cosR - topLy * sinR;
    out.occTop.y = cy + topLx * sinR + topLy * cosR;
    out.occBot.x = cx + botLx * cosR - botLy * sinR;
    out.occBot.y = cy + botLx * sinR + botLy * cosR;
    out.occCtrl.x = cx + midLx * cosR - midLy * sinR;
    out.occCtrl.y = cy + midLx * sinR + midLy * cosR;

    if (isNasal) {
      const occS1dx = upperPeakLx - topLx;
      const occS1dy = upperLy - topLy;
      const occS4dx = botLx - lowerTroughLx;
      const occS4dy = botLy - lowerLy;

      let lox = topLx + occS1dx * uInset;
      let loy = topLy + occS1dy * uKv;
      out.u1c1.x = cx + lox * cosR - loy * sinR;
      out.u1c1.y = cy + lox * sinR + loy * cosR;

      lox = upperPeakLx - occS1dx * uKh;
      loy = upperLy;
      out.u1c2.x = cx + lox * cosR - loy * sinR;
      out.u1c2.y = cy + lox * sinR + loy * cosR;

      lox = lowerTroughLx + occS4dx * lKh;
      loy = lowerLy;
      out.l2c1.x = cx + lox * cosR - loy * sinR;
      out.l2c1.y = cy + lox * sinR + loy * cosR;

      lox = botLx - occS4dx * lInset;
      loy = botLy - occS4dy * lKv;
      out.l2c2.x = cx + lox * cosR - loy * sinR;
      out.l2c2.y = cy + lox * sinR + loy * cosR;
    } else {
      const occS2dx = topLx - upperPeakLx;
      const occS2dy = topLy - upperLy;
      const occS3dx = lowerTroughLx - botLx;
      const occS3dy = lowerLy - botLy;

      let lox = upperPeakLx + occS2dx * uKh;
      let loy = upperLy;
      out.u2c1.x = cx + lox * cosR - loy * sinR;
      out.u2c1.y = cy + lox * sinR + loy * cosR;

      lox = topLx - occS2dx * uInset;
      loy = topLy - occS2dy * uKv;
      out.u2c2.x = cx + lox * cosR - loy * sinR;
      out.u2c2.y = cy + lox * sinR + loy * cosR;

      lox = botLx + occS3dx * lInset;
      loy = botLy + occS3dy * lKv;
      out.l1c1.x = cx + lox * cosR - loy * sinR;
      out.l1c1.y = cy + lox * sinR + loy * cosR;

      lox = lowerTroughLx - occS3dx * lKh;
      loy = lowerLy;
      out.l1c2.x = cx + lox * cosR - loy * sinR;
      out.l1c2.y = cy + lox * sinR + loy * cosR;
    }
  } else {
    out.occSide = undefined;
  }

  out.closure = cl;
  return out;
}

/**
 * Computes exact 4-segment cubic Bezier eye aperture mask over the circular eye base (cx, cy, r),
 * incorporating mask shape parameters and eyelid closure (0..1).
 * Symmetric across left/right eyes; zero DOM/canvas allocations.
 */
export function computeEyeMaskBezier(
  cx: number,
  cy: number,
  r: number,
  side: 'left' | 'right',
  cfg: EyeCustomConfig,
  effectiveClosure: number
): EyeMaskBezier {
  return computeEyeMaskBezierInto(
    cx,
    cy,
    r,
    side,
    cfg,
    effectiveClosure,
    createEmptyEyeMaskBezier()
  );
}

export function clampEyeNormalizedRadius(val: unknown): number {
  if (typeof val !== 'number' || !Number.isFinite(val)) {
    return DEFAULT_EYE_RADIUS_NORM;
  }
  return Math.round(Math.max(MIN_EYE_RADIUS_NORM, Math.min(MAX_EYE_RADIUS_NORM, val)) * 10000) / 10000;
}

export function getEyeNormalizedRadius(lm: FaceLandmarks, side: 'left' | 'right'): number {
  const raw = side === 'left' ? lm.leftEyeRadius : lm.rightEyeRadius;
  return clampEyeNormalizedRadius(raw);
}

export function clampEyeIrisScale(val: unknown): number {
  if (typeof val !== 'number' || !Number.isFinite(val)) {
    return DEFAULT_IRIS_SCALE;
  }
  return Math.round(Math.max(MIN_IRIS_SCALE, Math.min(MAX_IRIS_SCALE, val)) * 1000) / 1000;
}

export function getEyeIrisScale(lm: FaceLandmarks, side: 'left' | 'right'): number {
  const raw = side === 'left' ? lm.leftIrisScale : lm.rightIrisScale;
  return clampEyeIrisScale(raw);
}

export function deriveEyeSubAnchors(lm: FaceLandmarks): {
  leftEyeInner: Point2D;
  leftEyeOuter: Point2D;
  leftEyeTop: Point2D;
  leftEyeBottom: Point2D;
  leftUpperLidQ1: Point2D;
  leftUpperLidQ2: Point2D;
  leftLowerLidQ1: Point2D;
  leftLowerLidQ2: Point2D;
  leftHiddenLid: Point2D;
  leftHiddenLidInner: Point2D;
  leftHiddenLidOuter: Point2D;
  leftIrisTop: Point2D;
  leftIrisBottom: Point2D;
  leftIrisLeft: Point2D;
  leftIrisRight: Point2D;
  leftBrow: Point2D;
  leftBrowInner: Point2D;
  leftBrowPeak: Point2D;
  leftBrowTail: Point2D;
  rightEyeInner: Point2D;
  rightEyeOuter: Point2D;
  rightEyeTop: Point2D;
  rightEyeBottom: Point2D;
  rightUpperLidQ1: Point2D;
  rightUpperLidQ2: Point2D;
  rightLowerLidQ1: Point2D;
  rightLowerLidQ2: Point2D;
  rightHiddenLid: Point2D;
  rightHiddenLidInner: Point2D;
  rightHiddenLidOuter: Point2D;
  rightIrisTop: Point2D;
  rightIrisBottom: Point2D;
  rightIrisLeft: Point2D;
  rightIrisRight: Point2D;
  rightBrow: Point2D;
  rightBrowInner: Point2D;
  rightBrowPeak: Point2D;
  rightBrowTail: Point2D;
} {
  const { leftEye: le, rightEye: re } = lm;
  const eyeDist = Math.max(24, Math.hypot(re.x - le.x, re.y - le.y));
  const baseAngle = Math.max(
    -0.35,
    Math.min(0.35, Math.atan2(re.y - le.y, Math.max(8, re.x - le.x)))
  );
  const cosA = Math.cos(baseAngle);
  const sinA = Math.sin(baseAngle);
  const defaultRx = Math.max(10, eyeDist * 0.165);
  const defaultRy = defaultRx * 0.62;
  const browOffset = eyeDist * 0.25;

  const leftEyeOuter: Point2D = isValidPoint(lm.leftEyeOuter)
    ? { ...lm.leftEyeOuter }
    : { x: roundSub(le.x - cosA * defaultRx), y: roundSub(le.y - sinA * defaultRx) };

  const leftEyeInner: Point2D = isValidPoint(lm.leftEyeInner)
    ? { ...lm.leftEyeInner }
    : { x: roundSub(le.x + cosA * defaultRx * 0.94), y: roundSub(le.y + sinA * defaultRx * 0.94) };

  const leftEyeTop: Point2D = isValidPoint(lm.leftEyeTop)
    ? { ...lm.leftEyeTop }
    : { x: roundSub(le.x + sinA * defaultRy), y: roundSub(le.y - cosA * defaultRy) };

  const lRy = Math.max(4, Math.hypot(leftEyeTop.x - le.x, leftEyeTop.y - le.y));
  const lRx = Math.max(6, Math.hypot(leftEyeOuter.x - leftEyeInner.x, leftEyeOuter.y - leftEyeInner.y) * 0.5);

  const leftEyeBottom: Point2D = isValidPoint(lm.leftEyeBottom)
    ? { ...lm.leftEyeBottom }
    : { x: roundSub(le.x - sinA * lRy * 0.92), y: roundSub(le.y + cosA * lRy * 0.92) };

  const rightEyeOuter: Point2D = isValidPoint(lm.rightEyeOuter)
    ? { ...lm.rightEyeOuter }
    : { x: roundSub(re.x + cosA * defaultRx), y: roundSub(re.y + sinA * defaultRx) };

  const rightEyeInner: Point2D = isValidPoint(lm.rightEyeInner)
    ? { ...lm.rightEyeInner }
    : { x: roundSub(re.x - cosA * defaultRx * 0.94), y: roundSub(re.y - sinA * defaultRx * 0.94) };

  const rightEyeTop: Point2D = isValidPoint(lm.rightEyeTop)
    ? { ...lm.rightEyeTop }
    : { x: roundSub(re.x + sinA * defaultRy), y: roundSub(re.y - cosA * defaultRy) };

  const rRy = Math.max(4, Math.hypot(rightEyeTop.x - re.x, rightEyeTop.y - re.y));
  const rRx = Math.max(6, Math.hypot(rightEyeOuter.x - rightEyeInner.x, rightEyeOuter.y - rightEyeInner.y) * 0.5);

  const rightEyeBottom: Point2D = isValidPoint(lm.rightEyeBottom)
    ? { ...lm.rightEyeBottom }
    : { x: roundSub(re.x - sinA * rRy * 0.92), y: roundSub(re.y + cosA * rRy * 0.92) };

  const leftIrisR = Math.max(
    2,
    Math.min(lRx * 0.9, Math.max(lRy * 0.9, lRx * 0.44) * getEyeIrisScale(lm, 'left'))
  );
  const rightIrisR = Math.max(
    2,
    Math.min(rRx * 0.9, Math.max(rRy * 0.9, rRx * 0.44) * getEyeIrisScale(lm, 'right'))
  );

  const leftBrowPeakPt: Point2D = isValidPoint(lm.leftBrowPeak)
    ? { ...lm.leftBrowPeak }
    : isValidPoint(lm.leftBrow)
      ? { ...lm.leftBrow }
      : { x: roundSub(le.x + sinA * browOffset), y: roundSub(le.y - cosA * browOffset) };

  const rightBrowPeakPt: Point2D = isValidPoint(lm.rightBrowPeak)
    ? { ...lm.rightBrowPeak }
    : isValidPoint(lm.rightBrow)
      ? { ...lm.rightBrow }
      : { x: roundSub(re.x + sinA * browOffset), y: roundSub(re.y - cosA * browOffset) };

  const lBrowSpan = Math.max(12, lRx * 1.15);
  const rBrowSpan = Math.max(12, rRx * 1.15);

  const lBandGap = Math.max(4, Math.min(lRx * 0.28, lRy * 0.25, 16));
  const rBandGap = Math.max(4, Math.min(rRx * 0.28, rRy * 0.25, 16));

  return {
    leftEyeInner,
    leftEyeOuter,
    leftEyeTop,
    leftEyeBottom,
    leftUpperLidQ1: isValidPoint(lm.leftUpperLidQ1)
      ? { ...lm.leftUpperLidQ1 }
      : {
          x: roundSub((leftEyeInner.x + leftEyeTop.x) * 0.5),
          y: roundSub(leftEyeInner.y * 0.14 + leftEyeTop.y * 0.86),
        },
    leftUpperLidQ2: isValidPoint(lm.leftUpperLidQ2)
      ? { ...lm.leftUpperLidQ2 }
      : {
          x: roundSub((leftEyeOuter.x + leftEyeTop.x) * 0.5),
          y: roundSub(leftEyeOuter.y * 0.14 + leftEyeTop.y * 0.86),
        },
    leftLowerLidQ1: isValidPoint(lm.leftLowerLidQ1)
      ? { ...lm.leftLowerLidQ1 }
      : {
          x: roundSub((leftEyeInner.x + leftEyeBottom.x) * 0.5),
          y: roundSub(leftEyeInner.y * 0.14 + leftEyeBottom.y * 0.86),
        },
    leftLowerLidQ2: isValidPoint(lm.leftLowerLidQ2)
      ? { ...lm.leftLowerLidQ2 }
      : {
          x: roundSub((leftEyeOuter.x + leftEyeBottom.x) * 0.5),
          y: roundSub(leftEyeOuter.y * 0.14 + leftEyeBottom.y * 0.86),
        },
    leftHiddenLid: isValidPoint(lm.leftHiddenLid)
      ? { ...lm.leftHiddenLid }
      : {
          x: roundSub(leftEyeTop.x + sinA * lBandGap),
          y: roundSub(leftEyeTop.y - cosA * lBandGap),
        },
    leftHiddenLidInner: isValidPoint(lm.leftHiddenLidInner)
      ? { ...lm.leftHiddenLidInner }
      : {
          x: roundSub(leftEyeInner.x * 0.42 + leftEyeTop.x * 0.58 + sinA * lBandGap * 0.82),
          y: roundSub(leftEyeInner.y * 0.09 + leftEyeTop.y * 0.91 - cosA * lBandGap * 0.82),
        },
    leftHiddenLidOuter: isValidPoint(lm.leftHiddenLidOuter)
      ? { ...lm.leftHiddenLidOuter }
      : {
          x: roundSub(leftEyeOuter.x * 0.42 + leftEyeTop.x * 0.58 + sinA * lBandGap * 0.82),
          y: roundSub(leftEyeOuter.y * 0.09 + leftEyeTop.y * 0.91 - cosA * lBandGap * 0.82),
        },
    leftIrisTop: isValidPoint(lm.leftIrisTop)
      ? { ...lm.leftIrisTop }
      : { x: roundSub(le.x), y: roundSub(le.y - leftIrisR) },
    leftIrisBottom: isValidPoint(lm.leftIrisBottom)
      ? { ...lm.leftIrisBottom }
      : { x: roundSub(le.x), y: roundSub(le.y + leftIrisR) },
    leftIrisLeft: isValidPoint(lm.leftIrisLeft)
      ? { ...lm.leftIrisLeft }
      : { x: roundSub(le.x - leftIrisR), y: roundSub(le.y) },
    leftIrisRight: isValidPoint(lm.leftIrisRight)
      ? { ...lm.leftIrisRight }
      : { x: roundSub(le.x + leftIrisR), y: roundSub(le.y) },
    leftBrow: isValidPoint(lm.leftBrow) ? { ...lm.leftBrow } : { ...leftBrowPeakPt },
    leftBrowInner: isValidPoint(lm.leftBrowInner)
      ? { ...lm.leftBrowInner }
      : {
          x: roundSub(leftBrowPeakPt.x + cosA * lBrowSpan * 0.9),
          y: roundSub(leftBrowPeakPt.y + sinA * lBrowSpan * 0.9 + lRy * 0.25),
        },
    leftBrowPeak: leftBrowPeakPt,
    leftBrowTail: isValidPoint(lm.leftBrowTail)
      ? { ...lm.leftBrowTail }
      : {
          x: roundSub(leftBrowPeakPt.x - cosA * lBrowSpan * 1.05),
          y: roundSub(leftBrowPeakPt.y - sinA * lBrowSpan * 1.05 + lRy * 0.35),
        },
    rightEyeInner,
    rightEyeOuter,
    rightEyeTop,
    rightEyeBottom,
    rightUpperLidQ1: isValidPoint(lm.rightUpperLidQ1)
      ? { ...lm.rightUpperLidQ1 }
      : {
          x: roundSub((rightEyeInner.x + rightEyeTop.x) * 0.5),
          y: roundSub(rightEyeInner.y * 0.14 + rightEyeTop.y * 0.86),
        },
    rightUpperLidQ2: isValidPoint(lm.rightUpperLidQ2)
      ? { ...lm.rightUpperLidQ2 }
      : {
          x: roundSub((rightEyeOuter.x + rightEyeTop.x) * 0.5),
          y: roundSub(rightEyeOuter.y * 0.14 + rightEyeTop.y * 0.86),
        },
    rightLowerLidQ1: isValidPoint(lm.rightLowerLidQ1)
      ? { ...lm.rightLowerLidQ1 }
      : {
          x: roundSub((rightEyeInner.x + rightEyeBottom.x) * 0.5),
          y: roundSub(rightEyeInner.y * 0.14 + rightEyeBottom.y * 0.86),
        },
    rightLowerLidQ2: isValidPoint(lm.rightLowerLidQ2)
      ? { ...lm.rightLowerLidQ2 }
      : {
          x: roundSub((rightEyeOuter.x + rightEyeBottom.x) * 0.5),
          y: roundSub(rightEyeOuter.y * 0.14 + rightEyeBottom.y * 0.86),
        },
    rightHiddenLid: isValidPoint(lm.rightHiddenLid)
      ? { ...lm.rightHiddenLid }
      : {
          x: roundSub(rightEyeTop.x + sinA * rBandGap),
          y: roundSub(rightEyeTop.y - cosA * rBandGap),
        },
    rightHiddenLidInner: isValidPoint(lm.rightHiddenLidInner)
      ? { ...lm.rightHiddenLidInner }
      : {
          x: roundSub(rightEyeInner.x * 0.42 + rightEyeTop.x * 0.58 + sinA * rBandGap * 0.82),
          y: roundSub(rightEyeInner.y * 0.09 + rightEyeTop.y * 0.91 - cosA * rBandGap * 0.82),
        },
    rightHiddenLidOuter: isValidPoint(lm.rightHiddenLidOuter)
      ? { ...lm.rightHiddenLidOuter }
      : {
          x: roundSub(rightEyeOuter.x * 0.42 + rightEyeTop.x * 0.58 + sinA * rBandGap * 0.82),
          y: roundSub(rightEyeOuter.y * 0.09 + rightEyeTop.y * 0.91 - cosA * rBandGap * 0.82),
        },
    rightIrisTop: isValidPoint(lm.rightIrisTop)
      ? { ...lm.rightIrisTop }
      : { x: roundSub(re.x), y: roundSub(re.y - rightIrisR) },
    rightIrisBottom: isValidPoint(lm.rightIrisBottom)
      ? { ...lm.rightIrisBottom }
      : { x: roundSub(re.x), y: roundSub(re.y + rightIrisR) },
    rightIrisLeft: isValidPoint(lm.rightIrisLeft)
      ? { ...lm.rightIrisLeft }
      : { x: roundSub(re.x - rightIrisR), y: roundSub(re.y) },
    rightIrisRight: isValidPoint(lm.rightIrisRight)
      ? { ...lm.rightIrisRight }
      : { x: roundSub(re.x + rightIrisR), y: roundSub(re.y) },
    rightBrow: isValidPoint(lm.rightBrow) ? { ...lm.rightBrow } : { ...rightBrowPeakPt },
    rightBrowInner: isValidPoint(lm.rightBrowInner)
      ? { ...lm.rightBrowInner }
      : {
          x: roundSub(rightBrowPeakPt.x - cosA * rBrowSpan * 0.9),
          y: roundSub(rightBrowPeakPt.y - sinA * rBrowSpan * 0.9 + rRy * 0.25),
        },
    rightBrowPeak: rightBrowPeakPt,
    rightBrowTail: isValidPoint(lm.rightBrowTail)
      ? { ...lm.rightBrowTail }
      : {
          x: roundSub(rightBrowPeakPt.x + cosA * rBrowSpan * 1.05),
          y: roundSub(rightBrowPeakPt.y + sinA * rBrowSpan * 1.05 + rRy * 0.35),
        },
  };
}

export function computeEyeEllipse(
  center: Point2D,
  outer: Point2D,
  top: Point2D,
  isLeft: boolean,
  fallbackAngle = 0,
  inner?: Point2D,
  bottom?: Point2D
): { rx: number; ry: number; angle: number; centerX: number; centerY: number } {
  if (inner) {
    const cx = (inner.x + outer.x) * 0.5;
    const cy = bottom ? (top.y + bottom.y) * 0.5 : (inner.y + outer.y) * 0.5;
    const chordDx = outer.x - inner.x;
    const chordDy = outer.y - inner.y;
    const span = Math.hypot(chordDx, chordDy);
    const rx = Math.max(6, Math.min(180, span * 0.5));
    let angle = fallbackAngle;
    if (span > 2) {
      const rawAngle = isLeft ? Math.atan2(-chordDy, -chordDx) : Math.atan2(chordDy, chordDx);
      if (Number.isFinite(rawAngle)) {
        angle = rawAngle;
      }
    }
    const rySpan = bottom
      ? Math.hypot(bottom.x - top.x, bottom.y - top.y) * 0.5
      : Math.hypot(top.x - cx, top.y - cy);
    const ry = Math.max(4, Math.min(160, rySpan));
    return { rx, ry, angle, centerX: cx, centerY: cy };
  }

  const dx = outer.x - center.x;
  const dy = outer.y - center.y;
  const distX = Math.hypot(dx, dy);
  const rx = Math.max(6, Math.min(180, distX));

  let angle = fallbackAngle;
  if (distX > 2) {
    const rawAngle = isLeft ? Math.atan2(-dy, -dx) : Math.atan2(dy, dx);
    if (Number.isFinite(rawAngle)) {
      angle = rawAngle;
    }
  }

  const ry = Math.max(4, Math.min(160, Math.hypot(top.x - center.x, top.y - center.y)));
  return { rx, ry, angle, centerX: center.x, centerY: center.y };
}

export const MAX_EYE_CONTOUR_ANCHORS_PER_EYE = 24;

export const MAX_HIDDEN_LID_ANCHORS_PER_EYE = 12;

export function getEyeContourAnchorCount(lm: FaceLandmarks, side: 'left' | 'right'): number {
  const u = side === 'left' ? lm.leftUpperLidExtra : lm.rightUpperLidExtra;
  const l = side === 'left' ? lm.leftLowerLidExtra : lm.rightLowerLidExtra;
  return Math.min(MAX_EYE_CONTOUR_ANCHORS_PER_EYE, 8 + (u?.length ?? 0) + (l?.length ?? 0));
}

export function insertEyeLidExtraAnchor(
  lm: FaceLandmarks,
  side: 'left' | 'right',
  lidHint?: 'upper' | 'lower',
  clickPt?: Point2D
): FaceLandmarks {
  const full = resolveFullLandmarks(lm);
  const next = cloneLandmarks(lm);
  const uField = side === 'left' ? 'leftUpperLidExtra' : 'rightUpperLidExtra';
  const lField = side === 'left' ? 'leftLowerLidExtra' : 'rightLowerLidExtra';
  const uExtra = [...(next[uField] ?? [])];
  const lExtra = [...(next[lField] ?? [])];
  if (8 + uExtra.length + lExtra.length >= MAX_EYE_CONTOUR_ANCHORS_PER_EYE) {
    return next;
  }

  const inner = side === 'left' ? full.leftEyeInner : full.rightEyeInner;
  const outer = side === 'left' ? full.leftEyeOuter : full.rightEyeOuter;
  const top = side === 'left' ? full.leftEyeTop : full.rightEyeTop;
  const bot = side === 'left' ? full.leftEyeBottom : full.rightEyeBottom;
  const uq1 = side === 'left' ? full.leftUpperLidQ1 : full.rightUpperLidQ1;
  const uq2 = side === 'left' ? full.leftUpperLidQ2 : full.rightUpperLidQ2;
  const lq1 = side === 'left' ? full.leftLowerLidQ1 : full.rightLowerLidQ1;
  const lq2 = side === 'left' ? full.leftLowerLidQ2 : full.rightLowerLidQ2;

  const dx = outer.x - inner.x;
  const dy = outer.y - inner.y;
  const span = Math.max(8, Math.hypot(dx, dy));
  const ux = dx / span;
  const uy = dy / span;
  const projU = (p: Point2D) => (p.x - inner.x) * ux + (p.y - inner.y) * uy;

  let targetLid: 'upper' | 'lower' = lidHint ?? (uExtra.length <= lExtra.length ? 'upper' : 'lower');
  if (!lidHint && clickPt) {
    const midY = (inner.y + outer.y) * 0.5;
    targetLid = clickPt.y <= midY ? 'upper' : 'lower';
  }

  let newPt: Point2D;
  if (clickPt) {
    newPt = {
      x: Math.max(10, Math.min(990, roundSub(clickPt.x))),
      y: Math.max(10, Math.min(990, roundSub(clickPt.y))),
    };
  } else {
    const chain = (
      targetLid === 'upper'
        ? [inner, uq1, top, uq2, ...uExtra, outer]
        : [inner, lq1, bot, lq2, ...lExtra, outer]
    ).sort((a, b) => projU(a) - projU(b));
    let bestI = 0;
    let bestGap = -1;
    for (let i = 0; i < chain.length - 1; i++) {
      const g = Math.hypot(chain[i + 1].x - chain[i].x, chain[i + 1].y - chain[i].y);
      if (g > bestGap) {
        bestGap = g;
        bestI = i;
      }
    }
    const p0 = chain[Math.max(0, bestI - 1)];
    const p1 = chain[bestI];
    const p2 = chain[bestI + 1];
    const p3 = chain[Math.min(chain.length - 1, bestI + 2)];
    const crX = 0.0625 * (-p0.x + 9 * p1.x + 9 * p2.x - p3.x);
    const crY = 0.0625 * (-p0.y + 9 * p1.y + 9 * p2.y - p3.y);
    newPt = {
      x: Math.max(10, Math.min(990, roundSub(crX))),
      y: Math.max(10, Math.min(990, roundSub(crY))),
    };
  }

  if (targetLid === 'upper') {
    uExtra.push(newPt);
    next[uField] = uExtra;
  } else {
    lExtra.push(newPt);
    next[lField] = lExtra;
  }
  if (side === 'left') {
    next.leftEyeContourActive = true;
    next.leftEyeInner = { ...inner };
    next.leftEyeOuter = { ...outer };
    next.leftEyeTop = { ...top };
    next.leftEyeBottom = { ...bot };
    next.leftUpperLidQ1 = { ...uq1 };
    next.leftUpperLidQ2 = { ...uq2 };
    next.leftLowerLidQ1 = { ...lq1 };
    next.leftLowerLidQ2 = { ...lq2 };
  } else {
    next.rightEyeContourActive = true;
    next.rightEyeInner = { ...inner };
    next.rightEyeOuter = { ...outer };
    next.rightEyeTop = { ...top };
    next.rightEyeBottom = { ...bot };
    next.rightUpperLidQ1 = { ...uq1 };
    next.rightUpperLidQ2 = { ...uq2 };
    next.rightLowerLidQ1 = { ...lq1 };
    next.rightLowerLidQ2 = { ...lq2 };
  }
  return next;
}

export function removeEyeLidExtraAnchor(
  lm: FaceLandmarks,
  side: 'left' | 'right',
  selectedKey?: string | null
): FaceLandmarks {
  const next = cloneLandmarks(lm);
  const uField = side === 'left' ? 'leftUpperLidExtra' : 'rightUpperLidExtra';
  const lField = side === 'left' ? 'leftLowerLidExtra' : 'rightLowerLidExtra';
  const uPrefix = `${uField}:`;
  const lPrefix = `${lField}:`;
  const uExtra = [...(next[uField] ?? [])];
  const lExtra = [...(next[lField] ?? [])];

  if (selectedKey?.startsWith(uPrefix)) {
    const idx = Number(selectedKey.slice(uPrefix.length));
    if (Number.isInteger(idx) && idx >= 0 && idx < uExtra.length) uExtra.splice(idx, 1);
  } else if (selectedKey?.startsWith(lPrefix)) {
    const idx = Number(selectedKey.slice(lPrefix.length));
    if (Number.isInteger(idx) && idx >= 0 && idx < lExtra.length) lExtra.splice(idx, 1);
  } else if (lExtra.length > uExtra.length && lExtra.length > 0) {
    lExtra.pop();
  } else if (uExtra.length > 0) {
    uExtra.pop();
  } else if (lExtra.length > 0) {
    lExtra.pop();
  }

  if (uExtra.length > 0) next[uField] = uExtra;
  else delete next[uField];
  if (lExtra.length > 0) next[lField] = lExtra;
  else delete next[lField];
  return next;
}

export function resetEyeFineContour(lm: FaceLandmarks, side: 'left' | 'right'): FaceLandmarks {
  const next = cloneLandmarks(lm);
  const center = side === 'left' ? next.leftEye : next.rightEye;
  const rPx = getEyeNormalizedRadius(next, side) * 1000;
  const curIrisScale = getEyeIrisScale(next, side);
  const irisRPx = Math.min(rPx * 0.92, Math.round(rPx * 0.52 * curIrisScale * 100) / 100);
  if (side === 'left') {
    delete next.leftEyeContourActive;
    delete next.leftIrisContourActive;
    delete next.leftUpperLidExtra;
    delete next.leftLowerLidExtra;
    delete next.leftHiddenLid;
    delete next.leftHiddenLidInner;
    delete next.leftHiddenLidOuter;
    delete next.leftHiddenLidExtra;
    delete next.leftUpperLidQ1;
    delete next.leftUpperLidQ2;
    delete next.leftLowerLidQ1;
    delete next.leftLowerLidQ2;
    next.leftEyeOuter = { x: roundSub(center.x - rPx), y: roundSub(center.y) };
    next.leftEyeInner = { x: roundSub(center.x + rPx), y: roundSub(center.y) };
    next.leftEyeTop = { x: roundSub(center.x), y: roundSub(center.y - rPx * 0.72) };
    next.leftEyeBottom = { x: roundSub(center.x), y: roundSub(center.y + rPx * 0.72) };
    next.leftIrisLeft = { x: roundSub(center.x - irisRPx), y: roundSub(center.y) };
    next.leftIrisRight = { x: roundSub(center.x + irisRPx), y: roundSub(center.y) };
    next.leftIrisTop = { x: roundSub(center.x), y: roundSub(center.y - irisRPx) };
    next.leftIrisBottom = { x: roundSub(center.x), y: roundSub(center.y + irisRPx) };
  } else {
    delete next.rightEyeContourActive;
    delete next.rightIrisContourActive;
    delete next.rightUpperLidExtra;
    delete next.rightLowerLidExtra;
    delete next.rightHiddenLid;
    delete next.rightHiddenLidInner;
    delete next.rightHiddenLidOuter;
    delete next.rightHiddenLidExtra;
    delete next.rightUpperLidQ1;
    delete next.rightUpperLidQ2;
    delete next.rightLowerLidQ1;
    delete next.rightLowerLidQ2;
    next.rightEyeInner = { x: roundSub(center.x - rPx), y: roundSub(center.y) };
    next.rightEyeOuter = { x: roundSub(center.x + rPx), y: roundSub(center.y) };
    next.rightEyeTop = { x: roundSub(center.x), y: roundSub(center.y - rPx * 0.72) };
    next.rightEyeBottom = { x: roundSub(center.x), y: roundSub(center.y + rPx * 0.72) };
    next.rightIrisLeft = { x: roundSub(center.x - irisRPx), y: roundSub(center.y) };
    next.rightIrisRight = { x: roundSub(center.x + irisRPx), y: roundSub(center.y) };
    next.rightIrisTop = { x: roundSub(center.x), y: roundSub(center.y - irisRPx) };
    next.rightIrisBottom = { x: roundSub(center.x), y: roundSub(center.y + irisRPx) };
  }
  return next;
}

export function getEyeIrisContourMetrics(
  lm: FaceLandmarks,
  side: 'left' | 'right',
  canvasSize: number
): { scaleX: number; scaleY: number; offsetX: number; offsetY: number; active: boolean } {
  const isActive = side === 'left' ? Boolean(lm.leftIrisContourActive) : Boolean(lm.rightIrisContourActive);
  if (!isActive) {
    return { scaleX: 1, scaleY: 1, offsetX: 0, offsetY: 0, active: false };
  }
  const center = side === 'left' ? lm.leftEye : lm.rightEye;
  const rPxNorm = getEyeNormalizedRadius(lm, side) * 1000;
  const irisScale = getEyeIrisScale(lm, side);
  const baseIrisNorm = Math.max(1.5, Math.min(rPxNorm * 0.92, rPxNorm * 0.52 * irisScale));

  const iL = side === 'left' ? lm.leftIrisLeft : lm.rightIrisLeft;
  const iR = side === 'left' ? lm.leftIrisRight : lm.rightIrisRight;
  const iT = side === 'left' ? lm.leftIrisTop : lm.rightIrisTop;
  const iB = side === 'left' ? lm.leftIrisBottom : lm.rightIrisBottom;

  const rxNorm = iL && iR ? Math.max(1.5, Math.hypot(iR.x - iL.x, iR.y - iL.y) * 0.5) : baseIrisNorm;
  const ryNorm = iT && iB ? Math.max(1.5, Math.hypot(iB.x - iT.x, iB.y - iT.y) * 0.5) : baseIrisNorm;
  const cxNorm =
    iL && iR && iT && iB
      ? (iL.x + iR.x + iT.x + iB.x) * 0.25
      : iL && iR
        ? (iL.x + iR.x) * 0.5
        : center.x;
  const cyNorm =
    iL && iR && iT && iB
      ? (iL.y + iR.y + iT.y + iB.y) * 0.25
      : iT && iB
        ? (iT.y + iB.y) * 0.5
        : center.y;

  const pxPer1000 = canvasSize / 1000;
  return {
    scaleX: Math.max(0.35, Math.min(2.2, rxNorm / baseIrisNorm)),
    scaleY: Math.max(0.35, Math.min(2.2, ryNorm / baseIrisNorm)),
    offsetX: (cxNorm - center.x) * pxPer1000,
    offsetY: (cyNorm - center.y) * pxPer1000,
    active: true,
  };
}
