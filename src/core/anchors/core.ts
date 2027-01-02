// Split from anchorStorage.ts (behaviour-preserving modularization): core responsibility.
import { clearDerivedInnerLipAnchors, deriveChinSubAnchors, deriveFaceContourAnchors, deriveHairAnchors, deriveLipSubAnchors, formatLipAnchorKeyString, getLipAnchorPoint } from './storage';
import { MAX_EYE_CONTOUR_ANCHORS_PER_EYE, MAX_HIDDEN_LID_ANCHORS_PER_EYE, clampEyeCustomConfig, clampEyeIrisScale, clampEyeMotionConfig, clampEyeNormalizedRadius, clampEyebrowConfig, clampGlassesConfig, deriveEyeSubAnchors, getEyeCustomConfig, getEyeIrisScale, getEyeMotionConfig, getEyeNormalizedRadius, getEyebrowConfig, getGlassesConfig } from './eyeConfig';
import { clampMouthPerspectiveConfig, clampThroatConfig, deriveThroatAnchor, getMouthPerspectiveConfig, getThroatConfig } from './mouthConfig';
import { clampNasolabialConfig, deriveNasolabialAnchors, getNasolabialConfig, sanitizeNasolabialApple, sanitizeNasolabialPoints } from './nasolabial';
import { clampHeadSphereConfig } from './headSphere';
import { LipAnchorRef, LipFixedIntermediateKey, MultiAnchorContourGroup } from './types';
import { R } from './state';
import { EyePerspectiveOcclusion, FaceLandmarks, GlassesFrameConfig, GlassesFrameShapePreset, Point2D, PupilSymmetryMode } from '../types';

export function clampNum(val: unknown, min: number, max: number, fallback: number, prec = 1000): number {
  if (typeof val !== 'number' || !Number.isFinite(val)) return fallback;
  return Math.round(Math.max(min, Math.min(max, val)) * prec) / prec;
}


export function normalizeAutoOrHexColor(raw: unknown): string {
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (/^#[0-9a-fA-F]{6}$/.test(trimmed)) {
      return trimmed.toLowerCase();
    }
  }
  return 'auto';
}

export const DEFAULT_PERSPECTIVE_OCCLUSION: EyePerspectiveOcclusion = {
  enabled: false,
  side: 'inner',
  inset: 0.35,
  angleDeg: 0,
  curvature: 0,
};

export const DEFAULT_GLASSES_CONFIG: GlassesFrameConfig = {
  enabled: false,
  preset: 'rectangular',
  rimThickness: 12,
  bridgeWidth: 9,
  bridgeYOffset: -0.35,
  templeLength: 26,
  halfRimTopOnly: false,
  preserveOverlay: true,
  paintedMaskDataUrl: undefined,
  paintedMaskEnabled: true,
  left: { cx: 380, cy: 400, rx: 68, ry: 44, cornerRadius: 0.35, tiltDeg: 0 },
  right: { cx: 620, cy: 400, rx: 68, ry: 44, cornerRadius: 0.35, tiltDeg: 0 },
};

export const GLASSES_SHAPE_PRESETS: Record<
  GlassesFrameShapePreset,
  {
    aspectRatio: number; // ry / rx
    cornerRadius: number;
    tiltDeg: number;
    bridgeYOffset: number;
    halfRimTopOnly: boolean;
  }
> = {
  round: {
    aspectRatio: 0.94,
    cornerRadius: 1.0,
    tiltDeg: 0,
    bridgeYOffset: -0.1,
    halfRimTopOnly: false,
  },
  oval: {
    aspectRatio: 0.68,
    cornerRadius: 0.96,
    tiltDeg: 0,
    bridgeYOffset: -0.22,
    halfRimTopOnly: false,
  },
  rectangular: {
    aspectRatio: 0.65,
    cornerRadius: 0.35,
    tiltDeg: 0,
    bridgeYOffset: -0.35,
    halfRimTopOnly: false,
  },
  square: {
    aspectRatio: 0.86,
    cornerRadius: 0.25,
    tiltDeg: 0,
    bridgeYOffset: -0.35,
    halfRimTopOnly: false,
  },
  'cat-eye': {
    aspectRatio: 0.68,
    cornerRadius: 0.45,
    tiltDeg: 9,
    bridgeYOffset: -0.32,
    halfRimTopOnly: false,
  },
  'half-rim': {
    aspectRatio: 0.66,
    cornerRadius: 0.35,
    tiltDeg: 0,
    bridgeYOffset: -0.45,
    halfRimTopOnly: true,
  },
};

export function setLivePaintedMaskRaster(
  dataUrl: string,
  width: number,
  height: number,
  alpha: Uint8Array
) {
  R._cachedMaskRaster = { dataUrl, width, height, alpha };
  R._paintedMaskVersion++;
}

/**
 * Updates left and right eye initial pupil/iris offsets symmetrically.
 * - 'parallel' (binocular gaze): both eyes shift identically (+X = viewer right, +Y = up).
 * - 'mirror' (facial symmetry): opposite horizontal offsets across the nose bridge, identical vertical offset.
 */
export function applySymmetricPupilPosition(
  lm: FaceLandmarks,
  sourceSide: 'left' | 'right',
  rawX: number,
  rawY: number,
  symmetryMode: PupilSymmetryMode = 'parallel'
): FaceLandmarks {
  let x = clampNum(rawX, -1, 1, 0, 100);
  let y = clampNum(rawY, -1, 1, 0, 100);
  const mag = Math.hypot(x, y);
  if (mag > 1) {
    x = Math.round((x / mag) * 100) / 100;
    y = Math.round((y / mag) * 100) / 100;
  }
  const otherX = symmetryMode === 'mirror' ? (x === 0 ? 0 : -x) : x;
  const leftX = sourceSide === 'left' ? x : otherX;
  const rightX = sourceSide === 'right' ? x : otherX;

  const next = cloneLandmarks(lm);
  const leftCur = getEyeCustomConfig(next, 'left');
  const rightCur = getEyeCustomConfig(next, 'right');
  next.leftEyeConfig = clampEyeCustomConfig({
    ...leftCur,
    pupilOffsetX: leftX,
    pupilOffsetY: y,
  });
  next.rightEyeConfig = clampEyeCustomConfig({
    ...rightCur,
    pupilOffsetX: rightX,
    pupilOffsetY: y,
  });
  return next;
}

export function syncSymmetricPupils(
  lm: FaceLandmarks,
  referenceSide: 'left' | 'right' = 'left',
  symmetryMode: PupilSymmetryMode = 'parallel'
): FaceLandmarks {
  const refCfg = getEyeCustomConfig(lm, referenceSide);
  return applySymmetricPupilPosition(
    lm,
    referenceSide,
    refCfg.pupilOffsetX,
    refCfg.pupilOffsetY,
    symmetryMode
  );
}

export const kCircleBezier = 0.55228;

export function isValidPoint(pt: unknown): pt is Point2D {
  if (!pt || typeof pt !== 'object') return false;
  const p = pt as { x?: unknown; y?: unknown };
  return (
    typeof p.x === 'number' &&
    Number.isFinite(p.x) &&
    typeof p.y === 'number' &&
    Number.isFinite(p.y)
  );
}

export function roundSub(v: number): number {
  return Math.max(10, Math.min(990, Math.round(v * 100) / 100));
}

export function resolveFullLandmarks(
  lm: FaceLandmarks
): Omit<Required<FaceLandmarks>, 'headSphere'> & { headSphere?: FaceLandmarks['headSphere'] } {
  const lipSub = deriveLipSubAnchors(lm);
  const chinSub = deriveChinSubAnchors(lm);
  const eyeSub = deriveEyeSubAnchors(lm);
  const hairSub = deriveHairAnchors(lm);
  const faceSub = deriveFaceContourAnchors(lm);
  return {
    sideViews: lm.sideViews ?? [],
    leftEye: { ...lm.leftEye },
    rightEye: { ...lm.rightEye },
    leftEyeRadius: getEyeNormalizedRadius(lm, 'left'),
    rightEyeRadius: getEyeNormalizedRadius(lm, 'right'),
    leftIrisScale: getEyeIrisScale(lm, 'left'),
    rightIrisScale: getEyeIrisScale(lm, 'right'),
    leftEyeConfig: getEyeCustomConfig(lm, 'left'),
    rightEyeConfig: getEyeCustomConfig(lm, 'right'),
    syncBothEyes: lm.syncBothEyes !== false,
    eyeMotionConfig: getEyeMotionConfig(lm),
    eyebrowConfig: getEyebrowConfig(lm),
    glassesConfig: getGlassesConfig(lm),
    leftEyeInner: eyeSub.leftEyeInner,
    leftEyeOuter: eyeSub.leftEyeOuter,
    leftEyeTop: eyeSub.leftEyeTop,
    leftEyeBottom: eyeSub.leftEyeBottom,
    leftUpperLidQ1: eyeSub.leftUpperLidQ1,
    leftUpperLidQ2: eyeSub.leftUpperLidQ2,
    leftLowerLidQ1: eyeSub.leftLowerLidQ1,
    leftLowerLidQ2: eyeSub.leftLowerLidQ2,
    leftUpperLidExtra: sanitizeLipExtraPoints(lm.leftUpperLidExtra, MAX_EYE_CONTOUR_ANCHORS_PER_EYE - 8),
    leftLowerLidExtra: sanitizeLipExtraPoints(lm.leftLowerLidExtra, MAX_EYE_CONTOUR_ANCHORS_PER_EYE - 8),
    leftEyeContourActive: Boolean(
      lm.leftEyeContourActive ||
      (lm.leftUpperLidExtra && lm.leftUpperLidExtra.length > 0) ||
      (lm.leftLowerLidExtra && lm.leftLowerLidExtra.length > 0)
    ),
    leftHiddenLid: eyeSub.leftHiddenLid,
    leftHiddenLidInner: eyeSub.leftHiddenLidInner,
    leftHiddenLidOuter: eyeSub.leftHiddenLidOuter,
    leftHiddenLidExtra: sanitizeLipExtraPoints(lm.leftHiddenLidExtra, MAX_HIDDEN_LID_ANCHORS_PER_EYE - 3),
    leftIrisTop: eyeSub.leftIrisTop,
    leftIrisBottom: eyeSub.leftIrisBottom,
    leftIrisLeft: eyeSub.leftIrisLeft,
    leftIrisRight: eyeSub.leftIrisRight,
    leftIrisContourActive: Boolean(lm.leftIrisContourActive),
    leftBrow: eyeSub.leftBrow,
    leftBrowInner: eyeSub.leftBrowInner,
    leftBrowPeak: eyeSub.leftBrowPeak,
    leftBrowTail: eyeSub.leftBrowTail,
    leftBrowExtra: sanitizeLipExtraPoints(lm.leftBrowExtra, MAX_BROW_ANCHORS_PER_BROW - 3),
    rightEyeInner: eyeSub.rightEyeInner,
    rightEyeOuter: eyeSub.rightEyeOuter,
    rightEyeTop: eyeSub.rightEyeTop,
    rightEyeBottom: eyeSub.rightEyeBottom,
    rightUpperLidQ1: eyeSub.rightUpperLidQ1,
    rightUpperLidQ2: eyeSub.rightUpperLidQ2,
    rightLowerLidQ1: eyeSub.rightLowerLidQ1,
    rightLowerLidQ2: eyeSub.rightLowerLidQ2,
    rightUpperLidExtra: sanitizeLipExtraPoints(lm.rightUpperLidExtra, MAX_EYE_CONTOUR_ANCHORS_PER_EYE - 8),
    rightLowerLidExtra: sanitizeLipExtraPoints(lm.rightLowerLidExtra, MAX_EYE_CONTOUR_ANCHORS_PER_EYE - 8),
    rightEyeContourActive: Boolean(
      lm.rightEyeContourActive ||
      (lm.rightUpperLidExtra && lm.rightUpperLidExtra.length > 0) ||
      (lm.rightLowerLidExtra && lm.rightLowerLidExtra.length > 0)
    ),
    rightHiddenLid: eyeSub.rightHiddenLid,
    rightHiddenLidInner: eyeSub.rightHiddenLidInner,
    rightHiddenLidOuter: eyeSub.rightHiddenLidOuter,
    rightHiddenLidExtra: sanitizeLipExtraPoints(lm.rightHiddenLidExtra, MAX_HIDDEN_LID_ANCHORS_PER_EYE - 3),
    rightIrisTop: eyeSub.rightIrisTop,
    rightIrisBottom: eyeSub.rightIrisBottom,
    rightIrisLeft: eyeSub.rightIrisLeft,
    rightIrisRight: eyeSub.rightIrisRight,
    rightIrisContourActive: Boolean(lm.rightIrisContourActive),
    rightBrow: eyeSub.rightBrow,
    rightBrowInner: eyeSub.rightBrowInner,
    rightBrowPeak: eyeSub.rightBrowPeak,
    rightBrowTail: eyeSub.rightBrowTail,
    rightBrowExtra: sanitizeLipExtraPoints(lm.rightBrowExtra, MAX_BROW_ANCHORS_PER_BROW - 3),
    mouthLeft: { ...lm.mouthLeft },
    mouthRight: { ...lm.mouthRight },
    innerCornerLeft: lipSub.innerCornerLeft,
    innerCornerRight: lipSub.innerCornerRight,
    upperLip: { ...lm.upperLip },
    lowerLip: { ...lm.lowerLip },
    upperLipLeft: lipSub.upperLipLeft,
    upperLipRight: lipSub.upperLipRight,
    lowerLipLeft: lipSub.lowerLipLeft,
    lowerLipRight: lipSub.lowerLipRight,
    upperLipExtra: sanitizeLipExtraPoints(lm.upperLipExtra, MAX_LIP_CONTOUR_ANCHORS - BASE_LIP_CONTOUR_ANCHORS),
    lowerLipExtra: sanitizeLipExtraPoints(lm.lowerLipExtra, MAX_LIP_CONTOUR_ANCHORS - BASE_LIP_CONTOUR_ANCHORS),
    upperInnerLip: lipSub.upperInnerLip,
    lowerInnerLip: lipSub.lowerInnerLip,
    upperInnerLipExtra: sanitizeLipExtraPoints(lm.upperInnerLipExtra, 8),
    lowerInnerLipExtra: sanitizeLipExtraPoints(lm.lowerInnerLipExtra, 8),
    mouthOpenCenter: lipSub.mouthOpenCenter,
    chinJawLeft: chinSub.chinJawLeft,
    chinLeft: chinSub.chinLeft,
    chinBottom: { ...lm.chinBottom },
    chinRight: chinSub.chinRight,
    chinJawRight: chinSub.chinJawRight,
    hairTop: hairSub.hairTop,
    hairLeft: hairSub.hairLeft,
    hairRight: hairSub.hairRight,
    hairBangLeft: hairSub.hairBangLeft,
    hairBangCenter: hairSub.hairBangCenter,
    hairBangRight: hairSub.hairBangRight,
    hairTipLeft: hairSub.hairTipLeft,
    hairTipRight: hairSub.hairTipRight,
    hairExtra: hairSub.hairExtra,
    hairContourActive: hairSub.hairContourActive,
    hairSwayIntensity: hairSub.hairSwayIntensity,
    faceTop: faceSub.faceTop,
    faceTempleLeft: faceSub.faceTempleLeft,
    faceTempleRight: faceSub.faceTempleRight,
    faceCheekLeft: faceSub.faceCheekLeft,
    faceCheekRight: faceSub.faceCheekRight,
    faceExtra: faceSub.faceExtra,
    faceContourActive: faceSub.faceContourActive,
    faceFeatherScale: faceSub.faceFeatherScale,
    faceRigidMargin: faceSub.faceRigidMargin,
    mouthPerspective: getMouthPerspectiveConfig(lm),
    throat: deriveThroatAnchor(lm),
    throatConfig: getThroatConfig(lm),
    nasolabialLeft: sanitizeNasolabialPoints(lm.nasolabialLeft).length > 0
      ? sanitizeNasolabialPoints(lm.nasolabialLeft)
      : deriveNasolabialAnchors(lm).nasolabialLeft,
    nasolabialRight: sanitizeNasolabialPoints(lm.nasolabialRight).length > 0
      ? sanitizeNasolabialPoints(lm.nasolabialRight)
      : deriveNasolabialAnchors(lm).nasolabialRight,
    nasolabialConfig: getNasolabialConfig(lm),
    nasolabialAppleLeft: sanitizeNasolabialApple(lm.nasolabialAppleLeft) ?? deriveNasolabialAnchors(lm).nasolabialAppleLeft,
    nasolabialAppleRight: sanitizeNasolabialApple(lm.nasolabialAppleRight) ?? deriveNasolabialAnchors(lm).nasolabialAppleRight,
    headSphere: lm.headSphere,
    eyeIrisMaskDataUrl:
      typeof lm.eyeIrisMaskDataUrl === 'string' && lm.eyeIrisMaskDataUrl.startsWith('data:image/')
        ? lm.eyeIrisMaskDataUrl
        : '',
    eyeIrisMaskEnabled: lm.eyeIrisMaskEnabled !== false,
    hairRegionMaskDataUrl:
      typeof lm.hairRegionMaskDataUrl === 'string' && lm.hairRegionMaskDataUrl.startsWith('data:image/')
        ? lm.hairRegionMaskDataUrl
        : '',
    hairRegionMaskEnabled: lm.hairRegionMaskEnabled !== false,
    hairWindConfig: lm.hairWindConfig ?? {
      enabled: true,
      strength: 0.85,
      speed: 1.0,
      directionDeg: 18,
      gustiness: 0.6,
    },
    neckRegionMaskDataUrl:
      typeof lm.neckRegionMaskDataUrl === 'string' && lm.neckRegionMaskDataUrl.startsWith('data:image/')
        ? lm.neckRegionMaskDataUrl
        : '',
    neckRegionMaskEnabled: lm.neckRegionMaskEnabled !== false,
    armRegionMaskDataUrl:
      typeof lm.armRegionMaskDataUrl === 'string' && lm.armRegionMaskDataUrl.startsWith('data:image/')
        ? lm.armRegionMaskDataUrl
        : '',
    armRegionMaskEnabled: lm.armRegionMaskEnabled !== false,
    depthMapDataUrl:
      typeof lm.depthMapDataUrl === 'string' && lm.depthMapDataUrl.startsWith('data:image/')
        ? lm.depthMapDataUrl
        : '',
    depthMapEnabled: lm.depthMapEnabled !== false,
    depthMapStrength:
      typeof lm.depthMapStrength === 'number' && Number.isFinite(lm.depthMapStrength)
        ? Math.max(0, Math.min(1.8, Math.round(lm.depthMapStrength * 100) / 100))
        : 1.0,
  };
}

export function isValidLandmarks(lm: unknown): lm is FaceLandmarks {
  if (!lm || typeof lm !== 'object') return false;
  const l = lm as Record<string, unknown>;
  return (
    isValidPoint(l.leftEye) &&
    isValidPoint(l.rightEye) &&
    isValidPoint(l.mouthLeft) &&
    isValidPoint(l.mouthRight) &&
    isValidPoint(l.upperLip) &&
    isValidPoint(l.lowerLip) &&
    isValidPoint(l.chinBottom)
  );
}

export function clampOptionalNumber(val: unknown, min: number, max: number): number | undefined {
  if (typeof val !== 'number' || !Number.isFinite(val)) return undefined;
  return Math.round(Math.max(min, Math.min(max, val)) * 100) / 100;
}

export function cloneLandmarks(lm: FaceLandmarks): FaceLandmarks {
  const out: FaceLandmarks = {
    leftEye: { ...lm.leftEye },
    rightEye: { ...lm.rightEye },
    mouthLeft: { ...lm.mouthLeft },
    mouthRight: { ...lm.mouthRight },
    upperLip: { ...lm.upperLip },
    lowerLip: { ...lm.lowerLip },
    chinBottom: { ...lm.chinBottom },
  };

  if (typeof lm.leftEyeRadius === 'number' && Number.isFinite(lm.leftEyeRadius)) {
    out.leftEyeRadius = clampEyeNormalizedRadius(lm.leftEyeRadius);
  }
  if (typeof lm.rightEyeRadius === 'number' && Number.isFinite(lm.rightEyeRadius)) {
    out.rightEyeRadius = clampEyeNormalizedRadius(lm.rightEyeRadius);
  }
  if (typeof lm.leftIrisScale === 'number' && Number.isFinite(lm.leftIrisScale)) {
    out.leftIrisScale = clampEyeIrisScale(lm.leftIrisScale);
  }
  if (typeof lm.rightIrisScale === 'number' && Number.isFinite(lm.rightIrisScale)) {
    out.rightIrisScale = clampEyeIrisScale(lm.rightIrisScale);
  }
  if (lm.leftEyeConfig) {
    out.leftEyeConfig = clampEyeCustomConfig(lm.leftEyeConfig);
  }
  if (lm.rightEyeConfig) {
    out.rightEyeConfig = clampEyeCustomConfig(lm.rightEyeConfig);
  }
  if (typeof lm.syncBothEyes === 'boolean') {
    out.syncBothEyes = lm.syncBothEyes;
  }
  if (lm.eyebrowConfig) {
    out.eyebrowConfig = clampEyebrowConfig(lm.eyebrowConfig);
  }
  if (lm.eyeMotionConfig) {
    out.eyeMotionConfig = clampEyeMotionConfig(lm.eyeMotionConfig);
  }
  if (lm.glassesConfig) {
    out.glassesConfig = clampGlassesConfig(lm.glassesConfig, lm);
  }
  if (lm.mouthPerspective) {
    out.mouthPerspective = clampMouthPerspectiveConfig(lm.mouthPerspective);
  }
  if (lm.throatConfig) {
    out.throatConfig = clampThroatConfig(lm.throatConfig);
  }
  const nasoL = sanitizeNasolabialPoints(lm.nasolabialLeft);
  if (nasoL.length > 0) out.nasolabialLeft = nasoL;
  const nasoR = sanitizeNasolabialPoints(lm.nasolabialRight);
  if (nasoR.length > 0) out.nasolabialRight = nasoR;
  if (lm.nasolabialConfig) {
    out.nasolabialConfig = clampNasolabialConfig(lm.nasolabialConfig);
  }
  const nasoAppleL = sanitizeNasolabialApple(lm.nasolabialAppleLeft);
  if (nasoAppleL) out.nasolabialAppleLeft = nasoAppleL;
  const nasoAppleR = sanitizeNasolabialApple(lm.nasolabialAppleRight);
  if (nasoAppleR) out.nasolabialAppleRight = nasoAppleR;

  const optionalKeys: Array<Exclude<keyof FaceLandmarks, keyof Pick<FaceLandmarks, 'leftEye' | 'rightEye' | 'leftEyeRadius' | 'rightEyeRadius' | 'leftIrisScale' | 'rightIrisScale' | 'leftEyeConfig' | 'rightEyeConfig' | 'syncBothEyes' | 'eyeMotionConfig' | 'eyebrowConfig' | 'glassesConfig' | 'mouthPerspective' | 'throatConfig' | 'nasolabialLeft' | 'nasolabialRight' | 'nasolabialConfig' | 'nasolabialAppleLeft' | 'nasolabialAppleRight' | 'mouthLeft' | 'mouthRight' | 'upperLip' | 'lowerLip' | 'chinBottom' | 'upperLipExtra' | 'lowerLipExtra' | 'upperInnerLipExtra' | 'lowerInnerLipExtra' | 'leftUpperLidExtra' | 'leftLowerLidExtra' | 'rightUpperLidExtra' | 'rightLowerLidExtra' | 'leftHiddenLidExtra' | 'rightHiddenLidExtra' | 'leftBrowExtra' | 'rightBrowExtra' | 'leftEyeContourActive' | 'rightEyeContourActive' | 'leftIrisContourActive' | 'rightIrisContourActive' | 'eyeIrisMaskDataUrl' | 'eyeIrisMaskEnabled'>>> = [
    'leftEyeInner',
    'leftEyeOuter',
    'leftEyeTop',
    'leftEyeBottom',
    'leftUpperLidQ1',
    'leftUpperLidQ2',
    'leftLowerLidQ1',
    'leftLowerLidQ2',
    'leftHiddenLid',
    'leftHiddenLidInner',
    'leftHiddenLidOuter',
    'leftIrisTop',
    'leftIrisBottom',
    'leftIrisLeft',
    'leftIrisRight',
    'leftBrow',
    'leftBrowInner',
    'leftBrowPeak',
    'leftBrowTail',
    'rightEyeInner',
    'rightEyeOuter',
    'rightEyeTop',
    'rightEyeBottom',
    'rightUpperLidQ1',
    'rightUpperLidQ2',
    'rightLowerLidQ1',
    'rightLowerLidQ2',
    'rightHiddenLid',
    'rightHiddenLidInner',
    'rightHiddenLidOuter',
    'rightIrisTop',
    'rightIrisBottom',
    'rightIrisLeft',
    'rightIrisRight',
    'rightBrow',
    'rightBrowInner',
    'rightBrowPeak',
    'rightBrowTail',
    'innerCornerLeft',
    'innerCornerRight',
    'upperLipLeft',
    'upperLipRight',
    'lowerLipLeft',
    'lowerLipRight',
    'upperInnerLip',
    'lowerInnerLip',
    'mouthOpenCenter',
    'hairTop',
    'hairLeft',
    'hairRight',
    'hairBangLeft',
    'hairBangCenter',
    'hairBangRight',
    'hairTipLeft',
    'hairTipRight',
    'chinJawLeft',
    'chinLeft',
    'chinRight',
    'chinJawRight',
    'faceTop',
    'faceTempleLeft',
    'faceTempleRight',
    'faceCheekLeft',
    'faceCheekRight',
    'throat',
  ];

  for (const k of optionalKeys) {
    const val = lm[k];
    if (isValidPoint(val)) {
      (out as unknown as Record<string, unknown>)[k] = { ...val };
    }
  }
  const maxLipExtra = MAX_LIP_CONTOUR_ANCHORS - BASE_LIP_CONTOUR_ANCHORS;
  const uExtra = sanitizeLipExtraPoints(lm.upperLipExtra, maxLipExtra);
  const lExtra = sanitizeLipExtraPoints(lm.lowerLipExtra, Math.max(0, maxLipExtra - uExtra.length));
  if (uExtra.length > 0) out.upperLipExtra = uExtra;
  if (lExtra.length > 0) out.lowerLipExtra = lExtra;
  const uiExtra = sanitizeLipExtraPoints(lm.upperInnerLipExtra, 8);
  const liExtra = sanitizeLipExtraPoints(lm.lowerInnerLipExtra, 8);
  if (uiExtra.length > 0) out.upperInnerLipExtra = uiExtra;
  if (liExtra.length > 0) out.lowerInnerLipExtra = liExtra;

  const maxEyeExtra = MAX_EYE_CONTOUR_ANCHORS_PER_EYE - 8;
  const luExtra = sanitizeLipExtraPoints(lm.leftUpperLidExtra, maxEyeExtra);
  const llExtra = sanitizeLipExtraPoints(lm.leftLowerLidExtra, Math.max(0, maxEyeExtra - luExtra.length));
  if (luExtra.length > 0) out.leftUpperLidExtra = luExtra;
  if (llExtra.length > 0) out.leftLowerLidExtra = llExtra;
  const lhExtra = sanitizeLipExtraPoints(lm.leftHiddenLidExtra, MAX_HIDDEN_LID_ANCHORS_PER_EYE - 3);
  if (lhExtra.length > 0) out.leftHiddenLidExtra = lhExtra;
  if (lm.leftEyeContourActive) out.leftEyeContourActive = true;
  if (lm.leftIrisContourActive) out.leftIrisContourActive = true;

  const ruExtra = sanitizeLipExtraPoints(lm.rightUpperLidExtra, maxEyeExtra);
  const rlExtra = sanitizeLipExtraPoints(lm.rightLowerLidExtra, Math.max(0, maxEyeExtra - ruExtra.length));
  if (ruExtra.length > 0) out.rightUpperLidExtra = ruExtra;
  if (rlExtra.length > 0) out.rightLowerLidExtra = rlExtra;
  const rhExtra = sanitizeLipExtraPoints(lm.rightHiddenLidExtra, MAX_HIDDEN_LID_ANCHORS_PER_EYE - 3);
  if (rhExtra.length > 0) out.rightHiddenLidExtra = rhExtra;
  if (lm.rightEyeContourActive) out.rightEyeContourActive = true;
  if (lm.rightIrisContourActive) out.rightIrisContourActive = true;
  if (typeof lm.eyeIrisMaskDataUrl === 'string' && lm.eyeIrisMaskDataUrl.startsWith('data:image/')) {
    out.eyeIrisMaskDataUrl = lm.eyeIrisMaskDataUrl;
  }
  if (typeof lm.eyeIrisMaskEnabled === 'boolean') {
    out.eyeIrisMaskEnabled = lm.eyeIrisMaskEnabled;
  }

  const maxBrowExtra = MAX_BROW_ANCHORS_PER_BROW - 3;
  const lbExtra = sanitizeLipExtraPoints(lm.leftBrowExtra, maxBrowExtra);
  const rbExtra = sanitizeLipExtraPoints(lm.rightBrowExtra, maxBrowExtra);
  if (lbExtra.length > 0) out.leftBrowExtra = lbExtra;
  if (rbExtra.length > 0) out.rightBrowExtra = rbExtra;

  const hairEx = sanitizeLipExtraPoints(lm.hairExtra, MAX_HAIR_EXTRA);
  if (hairEx.length > 0) out.hairExtra = hairEx;
  if (lm.hairContourActive) out.hairContourActive = true;
  if (typeof lm.hairSwayIntensity === 'number' && Number.isFinite(lm.hairSwayIntensity)) {
    out.hairSwayIntensity = Math.max(0, Math.min(1.5, lm.hairSwayIntensity));
  }
  if (
    typeof lm.hairRegionMaskDataUrl === 'string' &&
    lm.hairRegionMaskDataUrl.startsWith('data:image/')
  ) {
    out.hairRegionMaskDataUrl = lm.hairRegionMaskDataUrl;
  }
  if (typeof lm.hairRegionMaskEnabled === 'boolean') {
    out.hairRegionMaskEnabled = lm.hairRegionMaskEnabled;
  }
  if (
    typeof lm.neckRegionMaskDataUrl === 'string' &&
    lm.neckRegionMaskDataUrl.startsWith('data:image/')
  ) {
    out.neckRegionMaskDataUrl = lm.neckRegionMaskDataUrl;
  }
  if (typeof lm.neckRegionMaskEnabled === 'boolean') {
    out.neckRegionMaskEnabled = lm.neckRegionMaskEnabled;
  }
  if (
    typeof lm.armRegionMaskDataUrl === 'string' &&
    lm.armRegionMaskDataUrl.startsWith('data:image/')
  ) {
    out.armRegionMaskDataUrl = lm.armRegionMaskDataUrl;
  }
  if (typeof lm.armRegionMaskEnabled === 'boolean') {
    out.armRegionMaskEnabled = lm.armRegionMaskEnabled;
  }
  if (
    typeof lm.depthMapDataUrl === 'string' &&
    lm.depthMapDataUrl.startsWith('data:image/')
  ) {
    out.depthMapDataUrl = lm.depthMapDataUrl;
  }
  if (typeof lm.depthMapEnabled === 'boolean') {
    out.depthMapEnabled = lm.depthMapEnabled;
  }
  if (typeof lm.depthMapStrength === 'number' && Number.isFinite(lm.depthMapStrength)) {
    out.depthMapStrength = Math.max(0, Math.min(1.8, Math.round(lm.depthMapStrength * 100) / 100));
  }
  if (lm.hairWindConfig && typeof lm.hairWindConfig === 'object') {
    const wc = lm.hairWindConfig;
    const cleanWind: typeof wc = {};
    if (typeof wc.enabled === 'boolean') cleanWind.enabled = wc.enabled;
    if (typeof wc.strength === 'number' && Number.isFinite(wc.strength)) {
      cleanWind.strength = Math.max(0, Math.min(2, Math.round(wc.strength * 100) / 100));
    }
    if (typeof wc.speed === 'number' && Number.isFinite(wc.speed)) {
      cleanWind.speed = Math.max(0.3, Math.min(2.2, Math.round(wc.speed * 100) / 100));
    }
    if (typeof wc.directionDeg === 'number' && Number.isFinite(wc.directionDeg)) {
      cleanWind.directionDeg = Math.max(-180, Math.min(180, Math.round(wc.directionDeg)));
    }
    if (typeof wc.gustiness === 'number' && Number.isFinite(wc.gustiness)) {
      cleanWind.gustiness = Math.max(0, Math.min(1, Math.round(wc.gustiness * 100) / 100));
    }
    out.hairWindConfig = cleanWind;
  }

  const faceEx = sanitizeLipExtraPoints(lm.faceExtra, MAX_FACE_EXTRA);
  if (faceEx.length > 0) out.faceExtra = faceEx;
  if (lm.faceContourActive) out.faceContourActive = true;
  if (typeof lm.faceFeatherScale === 'number' && Number.isFinite(lm.faceFeatherScale)) {
    out.faceFeatherScale = Math.max(0.4, Math.min(2.2, Math.round(lm.faceFeatherScale * 100) / 100));
  }
  if (typeof lm.faceRigidMargin === 'number' && Number.isFinite(lm.faceRigidMargin)) {
    out.faceRigidMargin = Math.max(0, Math.min(60, Math.round(lm.faceRigidMargin * 100) / 100));
  }
  const cleanSphere = clampHeadSphereConfig(lm.headSphere);
  if (cleanSphere) {
    out.headSphere = cleanSphere;
  }

  return out;
}

export function createCompactThumbnail(buffer: HTMLCanvasElement): string | undefined {
  try {
    const thumb = document.createElement('canvas');
    thumb.width = 96;
    thumb.height = 96;
    const tctx = thumb.getContext('2d');
    if (!tctx) return undefined;
    tctx.drawImage(buffer, 0, 0, 96, 96);
    return thumb.toDataURL('image/jpeg', 0.72);
  } catch {
    return undefined;
  }
}

export const MAX_LIP_CONTOUR_ANCHORS = 32;

export const BASE_LIP_CONTOUR_ANCHORS = 8;

export const COINCIDENT_LIP_ANCHOR_DIST = 2.5;

export const UPPER_LIP_REF_KEYS: readonly LipFixedIntermediateKey[] = [
  'upperLipLeft',
  'upperLip',
  'upperLipRight',
];

export const LOWER_LIP_REF_KEYS: readonly LipFixedIntermediateKey[] = [
  'lowerLipLeft',
  'lowerLip',
  'lowerLipRight',
];

export function sanitizeLipExtraPoints(
  raw: unknown,
  maxCount = MAX_LIP_CONTOUR_ANCHORS - BASE_LIP_CONTOUR_ANCHORS
): Point2D[] {
  if (!Array.isArray(raw) || maxCount <= 0) return [];
  const out: Point2D[] = [];
  for (let i = 0; i < raw.length && out.length < maxCount; i++) {
    const item = raw[i];
    if (isValidPoint(item)) {
      out.push({
        x: Math.max(10, Math.min(990, roundSub(item.x))),
        y: Math.max(10, Math.min(990, roundSub(item.y))),
      });
    }
  }
  return out;
}

export function getAllLipRefsForSide(
  full: Omit<Required<FaceLandmarks>, 'headSphere'>,
  side: 'upper' | 'lower'
): LipAnchorRef[] {
  const keys = side === 'upper' ? UPPER_LIP_REF_KEYS : LOWER_LIP_REF_KEYS;
  const extras = side === 'upper' ? full.upperLipExtra : full.lowerLipExtra;
  const refs: LipAnchorRef[] = keys.map((key) => ({ kind: 'key', key }));
  for (let i = 0; i < extras.length; i++) {
    refs.push({ kind: 'extra', side, index: i });
  }
  return refs;
}

export function getCanonicalPartnerRef(ref: LipAnchorRef): LipAnchorRef {
  if (ref.kind === 'key') {
    const map: Record<LipFixedIntermediateKey, LipFixedIntermediateKey> = {
      upperLip: 'lowerLip',
      lowerLip: 'upperLip',
      upperLipLeft: 'lowerLipLeft',
      lowerLipLeft: 'upperLipLeft',
      upperLipRight: 'lowerLipRight',
      lowerLipRight: 'upperLipRight',
    };
    return { kind: 'key', key: map[ref.key] };
  }
  return {
    kind: 'extra',
    side: ref.side === 'upper' ? 'lower' : 'upper',
    index: ref.index,
  };
}

export function getCoincidentLipPairsSummary(full: Omit<Required<FaceLandmarks>, 'headSphere'>): {
  coincidentUpperKeys: Set<string>;
  hiddenCoincidentLowerKeys: Set<string>;
  pairMap: Map<string, LipAnchorRef>;
} {
  const upperRefs = getAllLipRefsForSide(full, 'upper');
  const lowerRefs = getAllLipRefsForSide(full, 'lower');
  const coincidentUpperKeys = new Set<string>();
  const hiddenCoincidentLowerKeys = new Set<string>();
  const pairMap = new Map<string, LipAnchorRef>();
  const matchedLower = new Set<string>();

  // Pass 1: exact/canonical twins first so e.g. upperLip pairs cleanly with lowerLip
  for (const uRef of upperRefs) {
    const uKey = formatLipAnchorKeyString(uRef);
    const uPt = getLipAnchorPoint(full, uRef);
    if (!uPt) continue;
    const canon = getCanonicalPartnerRef(uRef);
    const cKey = formatLipAnchorKeyString(canon);
    const cPt = getLipAnchorPoint(full, canon);
    if (cPt && Math.hypot(uPt.x - cPt.x, uPt.y - cPt.y) <= COINCIDENT_LIP_ANCHOR_DIST) {
      coincidentUpperKeys.add(uKey);
      hiddenCoincidentLowerKeys.add(cKey);
      matchedLower.add(cKey);
      pairMap.set(uKey, canon);
      pairMap.set(cKey, uRef);
    }
  }

  // Pass 2: closest unmatched opposite anchor within threshold
  for (const uRef of upperRefs) {
    const uKey = formatLipAnchorKeyString(uRef);
    if (coincidentUpperKeys.has(uKey)) continue;
    const uPt = getLipAnchorPoint(full, uRef);
    if (!uPt) continue;
    let bestL: LipAnchorRef | null = null;
    let bestD = COINCIDENT_LIP_ANCHOR_DIST;
    for (const lRef of lowerRefs) {
      const lKey = formatLipAnchorKeyString(lRef);
      if (matchedLower.has(lKey)) continue;
      const lPt = getLipAnchorPoint(full, lRef);
      if (!lPt) continue;
      const d = Math.hypot(uPt.x - lPt.x, uPt.y - lPt.y);
      if (d <= bestD) {
        bestD = d;
        bestL = lRef;
      }
    }
    if (bestL) {
      const lKey = formatLipAnchorKeyString(bestL);
      coincidentUpperKeys.add(uKey);
      hiddenCoincidentLowerKeys.add(lKey);
      matchedLower.add(lKey);
      pairMap.set(uKey, bestL);
      pairMap.set(lKey, uRef);
    }
  }

  return { coincidentUpperKeys, hiddenCoincidentLowerKeys, pairMap };
}

export function sampleLipPolylineAtProjU(
  ml: Point2D,
  ux: number,
  uy: number,
  sortedPts: Point2D[],
  uTarget: number
): Point2D {
  if (sortedPts.length === 0) return { ...ml };
  if (sortedPts.length === 1) return { ...sortedPts[0] };
  const proj = (p: Point2D) => (p.x - ml.x) * ux + (p.y - ml.y) * uy;
  const uList = sortedPts.map(proj);
  if (uTarget <= uList[0]) return { ...sortedPts[0] };
  if (uTarget >= uList[uList.length - 1]) return { ...sortedPts[sortedPts.length - 1] };
  for (let i = 0; i < sortedPts.length - 1; i++) {
    const u0 = uList[i];
    const u1 = uList[i + 1];
    if (uTarget <= u1) {
      const span = u1 - u0;
      const t = span > 0.05 ? Math.max(0, Math.min(1, (uTarget - u0) / span)) : 0.5;
      const p0 = sortedPts[Math.max(0, i - 1)];
      const p1 = sortedPts[i];
      const p2 = sortedPts[i + 1];
      const p3 = sortedPts[Math.min(sortedPts.length - 1, i + 2)];
      // Smooth Catmull-Rom blend along curve so inserted point sits naturally on the contour
      const t2 = t * t;
      const t3 = t2 * t;
      const x =
        0.5 *
        (2 * p1.x +
          (-p0.x + p2.x) * t +
          (2 * p0.x - 5 * p1.x + 4 * p2.x - p3.x) * t2 +
          (-p0.x + 3 * p1.x - 3 * p2.x + p3.x) * t3);
      const y =
        0.5 *
        (2 * p1.y +
          (-p0.y + p2.y) * t +
          (2 * p0.y - 5 * p1.y + 4 * p2.y - p3.y) * t2 +
          (-p0.y + 3 * p1.y - 3 * p2.y + p3.y) * t3);
      return {
        x: Math.max(10, Math.min(990, roundSub(x))),
        y: Math.max(10, Math.min(990, roundSub(y))),
      };
    }
  }
  return { ...sortedPts[sortedPts.length - 1] };
}

export function resetOuterLipContour(lm: FaceLandmarks): FaceLandmarks {
  const next = cloneLandmarks(lm);
  delete next.upperLipExtra;
  delete next.lowerLipExtra;
  clearDerivedInnerLipAnchors(next);
  return next;
}

export const MAX_BROW_ANCHORS_PER_BROW = 15;

export function sanitizeExtraPointArray(raw: unknown, maxLen: number): Point2D[] {
  if (!Array.isArray(raw) || maxLen <= 0) return [];
  const out: Point2D[] = [];
  for (let i = 0; i < raw.length && out.length < maxLen; i++) {
    const val = raw[i];
    if (val && typeof val === 'object' && typeof (val as Point2D).x === 'number' && typeof (val as Point2D).y === 'number') {
      out.push({
        x: Math.max(10, Math.min(990, roundSub((val as Point2D).x))),
        y: Math.max(10, Math.min(990, roundSub((val as Point2D).y))),
      });
    }
  }
  return out;
}

export const MAX_HAIR_EXTRA = 16;

export const MAX_FACE_EXTRA = 16;

export function resolveContourPointByKey(
  lm: FaceLandmarks,
  key: string | null | undefined
): Point2D | null {
  if (!key) return null;
  const full = resolveFullLandmarks(lm);
  const colonIdx = key.indexOf(':');
  if (colonIdx !== -1) {
    const field = key.slice(0, colonIdx) as keyof FaceLandmarks;
    const idx = Number(key.slice(colonIdx + 1));
    const arr = (full as unknown as Record<string, unknown>)[field];
    if (Array.isArray(arr) && Number.isInteger(idx) && idx >= 0 && idx < arr.length) {
      return isValidPoint(arr[idx]) ? { ...arr[idx] } : null;
    }
    return null;
  }
  const val = (full as unknown as Record<string, unknown>)[key];
  return isValidPoint(val) ? { ...val } : null;
}

export function getKeyContourGroups(
  lm: FaceLandmarks,
  key: string
): MultiAnchorContourGroup[] {
  const full = resolveFullLandmarks(lm);
  if (key === 'mouthLeft' || key === 'mouthRight') {
    return ['lip-upper', 'lip-lower'];
  }
  if (
    key === 'upperLipLeft' ||
    key === 'upperLip' ||
    key === 'upperLipRight' ||
    key.startsWith('upperLipExtra:')
  ) {
    return ['lip-upper'];
  }
  if (
    key === 'lowerLipLeft' ||
    key === 'lowerLip' ||
    key === 'lowerLipRight' ||
    key.startsWith('lowerLipExtra:')
  ) {
    return ['lip-lower'];
  }
  if (key === 'leftEyeInner' || key === 'leftEyeOuter') {
    return ['left-eye-upper', 'left-eye-lower'];
  }
  if (
    key === 'leftUpperLidQ1' ||
    key === 'leftEyeTop' ||
    key === 'leftUpperLidQ2' ||
    key.startsWith('leftUpperLidExtra:')
  ) {
    return ['left-eye-upper'];
  }
  if (
    key === 'leftLowerLidQ1' ||
    key === 'leftEyeBottom' ||
    key === 'leftLowerLidQ2' ||
    key.startsWith('leftLowerLidExtra:')
  ) {
    return ['left-eye-lower'];
  }
  if (key === 'rightEyeInner' || key === 'rightEyeOuter') {
    return ['right-eye-upper', 'right-eye-lower'];
  }
  if (
    key === 'rightUpperLidQ1' ||
    key === 'rightEyeTop' ||
    key === 'rightUpperLidQ2' ||
    key.startsWith('rightUpperLidExtra:')
  ) {
    return ['right-eye-upper'];
  }
  if (
    key === 'rightLowerLidQ1' ||
    key === 'rightEyeBottom' ||
    key === 'rightLowerLidQ2' ||
    key.startsWith('rightLowerLidExtra:')
  ) {
    return ['right-eye-lower'];
  }
  if (
    key === 'leftHiddenLidInner' ||
    key === 'leftHiddenLid' ||
    key === 'leftHiddenLidOuter' ||
    key.startsWith('leftHiddenLidExtra:')
  ) {
    return ['left-hidden-lid'];
  }
  if (
    key === 'rightHiddenLidInner' ||
    key === 'rightHiddenLid' ||
    key === 'rightHiddenLidOuter' ||
    key.startsWith('rightHiddenLidExtra:')
  ) {
    return ['right-hidden-lid'];
  }
  if (
    key === 'leftBrowInner' ||
    key === 'leftBrowPeak' ||
    key === 'leftBrowTail' ||
    (key.startsWith('leftBrowExtra:') &&
      Number(key.slice('leftBrowExtra:'.length)) < full.leftBrowExtra.length)
  ) {
    return ['left-brow'];
  }
  if (
    key === 'rightBrowInner' ||
    key === 'rightBrowPeak' ||
    key === 'rightBrowTail' ||
    (key.startsWith('rightBrowExtra:') &&
      Number(key.slice('rightBrowExtra:'.length)) < full.rightBrowExtra.length)
  ) {
    return ['right-brow'];
  }
  if (
    key === 'hairTop' ||
    key === 'hairLeft' ||
    key === 'hairRight' ||
    key === 'hairTipLeft' ||
    key === 'hairTipRight' ||
    key === 'hairBangLeft' ||
    key === 'hairBangCenter' ||
    key === 'hairBangRight' ||
    (key.startsWith('hairExtra:') &&
      Number(key.slice('hairExtra:'.length)) < full.hairExtra.length)
  ) {
    return ['hair'];
  }
  if (
    key === 'faceTop' ||
    key === 'faceTempleLeft' ||
    key === 'faceTempleRight' ||
    key === 'faceCheekLeft' ||
    key === 'faceCheekRight' ||
    key === 'chinJawLeft' ||
    key === 'chinLeft' ||
    key === 'chinBottom' ||
    key === 'chinRight' ||
    key === 'chinJawRight' ||
    (key.startsWith('faceExtra:') &&
      Number(key.slice('faceExtra:'.length)) < full.faceExtra.length)
  ) {
    return ['face'];
  }
  return [];
}

export function resolveSharedContourGroup(
  lm: FaceLandmarks,
  keyA: string,
  keyB: string
): MultiAnchorContourGroup | null {
  if (!keyA || !keyB || keyA === keyB) return null;
  const gA = getKeyContourGroups(lm, keyA);
  const gB = getKeyContourGroups(lm, keyB);
  for (const g of gA) {
    if (gB.includes(g)) return g;
  }
  return null;
}

export function getCompatibleContourKeys(
  lm: FaceLandmarks,
  keyA: string | null | undefined
): Set<string> {
  const result = new Set<string>();
  if (!keyA) return result;
  const groups = getKeyContourGroups(lm, keyA);
  if (groups.length === 0) return result;
  const full = resolveFullLandmarks(lm);

  for (const group of groups) {
    if (group === 'lip-upper') {
      result.add('mouthLeft');
      result.add('upperLipLeft');
      result.add('upperLip');
      result.add('upperLipRight');
      result.add('mouthRight');
      for (let i = 0; i < full.upperLipExtra.length; i++) result.add(`upperLipExtra:${i}`);
    } else if (group === 'lip-lower') {
      result.add('mouthLeft');
      result.add('lowerLipLeft');
      result.add('lowerLip');
      result.add('lowerLipRight');
      result.add('mouthRight');
      for (let i = 0; i < full.lowerLipExtra.length; i++) result.add(`lowerLipExtra:${i}`);
    } else if (group === 'left-eye-upper') {
      result.add('leftEyeInner');
      result.add('leftUpperLidQ1');
      result.add('leftEyeTop');
      result.add('leftUpperLidQ2');
      result.add('leftEyeOuter');
      for (let i = 0; i < full.leftUpperLidExtra.length; i++) result.add(`leftUpperLidExtra:${i}`);
    } else if (group === 'left-eye-lower') {
      result.add('leftEyeInner');
      result.add('leftLowerLidQ1');
      result.add('leftEyeBottom');
      result.add('leftLowerLidQ2');
      result.add('leftEyeOuter');
      for (let i = 0; i < full.leftLowerLidExtra.length; i++) result.add(`leftLowerLidExtra:${i}`);
    } else if (group === 'right-eye-upper') {
      result.add('rightEyeInner');
      result.add('rightUpperLidQ1');
      result.add('rightEyeTop');
      result.add('rightUpperLidQ2');
      result.add('rightEyeOuter');
      for (let i = 0; i < full.rightUpperLidExtra.length; i++) result.add(`rightUpperLidExtra:${i}`);
    } else if (group === 'right-eye-lower') {
      result.add('rightEyeInner');
      result.add('rightLowerLidQ1');
      result.add('rightEyeBottom');
      result.add('rightLowerLidQ2');
      result.add('rightEyeOuter');
      for (let i = 0; i < full.rightLowerLidExtra.length; i++) result.add(`rightLowerLidExtra:${i}`);
    } else if (group === 'left-hidden-lid') {
      result.add('leftHiddenLidInner');
      result.add('leftHiddenLid');
      result.add('leftHiddenLidOuter');
      for (let i = 0; i < full.leftHiddenLidExtra.length; i++) result.add(`leftHiddenLidExtra:${i}`);
    } else if (group === 'right-hidden-lid') {
      result.add('rightHiddenLidInner');
      result.add('rightHiddenLid');
      result.add('rightHiddenLidOuter');
      for (let i = 0; i < full.rightHiddenLidExtra.length; i++) result.add(`rightHiddenLidExtra:${i}`);
    } else if (group === 'left-brow') {
      result.add('leftBrowInner');
      result.add('leftBrowPeak');
      result.add('leftBrowTail');
      for (let i = 0; i < full.leftBrowExtra.length; i++) result.add(`leftBrowExtra:${i}`);
    } else if (group === 'right-brow') {
      result.add('rightBrowInner');
      result.add('rightBrowPeak');
      result.add('rightBrowTail');
      for (let i = 0; i < full.rightBrowExtra.length; i++) result.add(`rightBrowExtra:${i}`);
    } else if (group === 'hair') {
      result.add('hairTipLeft');
      result.add('hairLeft');
      result.add('hairTop');
      result.add('hairRight');
      result.add('hairTipRight');
      result.add('hairBangLeft');
      result.add('hairBangCenter');
      result.add('hairBangRight');
      for (let i = 0; i < full.hairExtra.length; i++) result.add(`hairExtra:${i}`);
    } else if (group === 'face') {
      result.add('faceTop');
      result.add('faceTempleLeft');
      result.add('faceTempleRight');
      result.add('faceCheekLeft');
      result.add('faceCheekRight');
      result.add('chinJawLeft');
      result.add('chinLeft');
      result.add('chinBottom');
      result.add('chinRight');
      result.add('chinJawRight');
      for (let i = 0; i < full.faceExtra.length; i++) result.add(`faceExtra:${i}`);
    }
  }

  result.delete(keyA);
  return result;
}

export function getContourMaxInsertable(
  lm: FaceLandmarks,
  keyA: string | null | undefined,
  keyB: string | null | undefined
): number {
  if (!keyA || !keyB) return 0;
  const group = resolveSharedContourGroup(lm, keyA, keyB);
  if (!group) return 0;
  const full = resolveFullLandmarks(lm);

  if (group === 'lip-upper' || group === 'lip-lower') {
    const used = BASE_LIP_CONTOUR_ANCHORS + full.upperLipExtra.length + full.lowerLipExtra.length;
    const avail = Math.max(0, MAX_LIP_CONTOUR_ANCHORS - used);
    const summary = getCoincidentLipPairsSummary(full);
    const isCoincidentMode =
      (summary.coincidentUpperKeys.has(keyA) && summary.coincidentUpperKeys.has(keyB)) ||
      ((keyA === 'mouthLeft' || keyA === 'mouthRight' || summary.coincidentUpperKeys.has(keyA)) &&
        (keyB === 'mouthLeft' || keyB === 'mouthRight' || summary.coincidentUpperKeys.has(keyB)) &&
        summary.coincidentUpperKeys.size >= 3);
    return isCoincidentMode ? Math.floor(avail / 2) : avail;
  }
  if (group === 'left-eye-upper' || group === 'left-eye-lower') {
    const used = 8 + full.leftUpperLidExtra.length + full.leftLowerLidExtra.length;
    return Math.max(0, MAX_EYE_CONTOUR_ANCHORS_PER_EYE - used);
  }
  if (group === 'right-eye-upper' || group === 'right-eye-lower') {
    const used = 8 + full.rightUpperLidExtra.length + full.rightLowerLidExtra.length;
    return Math.max(0, MAX_EYE_CONTOUR_ANCHORS_PER_EYE - used);
  }
  if (group === 'left-hidden-lid') {
    return Math.max(0, MAX_HIDDEN_LID_ANCHORS_PER_EYE - (3 + full.leftHiddenLidExtra.length));
  }
  if (group === 'right-hidden-lid') {
    return Math.max(0, MAX_HIDDEN_LID_ANCHORS_PER_EYE - (3 + full.rightHiddenLidExtra.length));
  }
  if (group === 'left-brow') {
    return Math.max(0, MAX_BROW_ANCHORS_PER_BROW - (3 + full.leftBrowExtra.length));
  }
  if (group === 'right-brow') {
    return Math.max(0, MAX_BROW_ANCHORS_PER_BROW - (3 + full.rightBrowExtra.length));
  }
  if (group === 'hair') {
    return Math.max(0, MAX_HAIR_EXTRA - full.hairExtra.length);
  }
  if (group === 'face') {
    return Math.max(0, MAX_FACE_EXTRA - full.faceExtra.length);
  }
  return 0;
}
