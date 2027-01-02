// Split from anchorStorage.ts (behaviour-preserving modularization): storage responsibility.
import { MAX_HIDDEN_LID_ANCHORS_PER_EYE, clampEyeCustomConfig, clampEyeIrisScale, clampEyeMotionConfig, clampEyeNormalizedRadius, clampEyebrowConfig, clampGlassesConfig } from './eyeConfig';
import { BASE_LIP_CONTOUR_ANCHORS, COINCIDENT_LIP_ANCHOR_DIST, MAX_BROW_ANCHORS_PER_BROW, MAX_FACE_EXTRA, MAX_HAIR_EXTRA, MAX_LIP_CONTOUR_ANCHORS, clampOptionalNumber, cloneLandmarks, getAllLipRefsForSide, getCanonicalPartnerRef, getCoincidentLipPairsSummary, getContourMaxInsertable, isValidLandmarks, isValidPoint, resolveContourPointByKey, resolveFullLandmarks, resolveSharedContourGroup, roundSub, sampleLipPolylineAtProjU, sanitizeExtraPointArray } from './core';
import { clampMouthExpressiveConfig, clampMouthPerspectiveConfig, clampThroatConfig } from './mouthConfig';
import { LipAnchorRef } from './types';
import { BackdropMode, DentalArchConfig, EyeMotionConfig, EyebrowConfig, FaceLandmarks, GlassesFrameConfig, MouthExpressiveConfig, MouthPerspectiveConfig, MouthStyle, Point2D, SavedAnchorConfig } from '../types';
import { clampDentalArchConfig } from '../dentalConfig';

export const STORAGE_KEY = 'voxframe_saved_anchors_v1';

export const DEFAULT_ANCHOR_STORAGE_KEY = 'voxframe_default_anchor_id_v1';

export function deriveLipSubAnchors(lm: FaceLandmarks): {
  innerCornerLeft: Point2D;
  innerCornerRight: Point2D;
  upperLipLeft: Point2D;
  upperLipRight: Point2D;
  lowerLipLeft: Point2D;
  lowerLipRight: Point2D;
  upperInnerLip: Point2D;
  lowerInnerLip: Point2D;
  mouthOpenCenter: Point2D;
} {
  const { mouthLeft: ml, mouthRight: mr, upperLip: ul, lowerLip: ll } = lm;
  const mouthDx = mr.x - ml.x;
  const mouthDy = mr.y - ml.y;
  const mouthW = Math.max(10, Math.hypot(mouthDx, mouthDy));
  const lipVecX = ll.x - ul.x;
  const lipVecY = ll.y - ul.y;
  const lipThickness = Math.max(2, Math.hypot(lipVecX, lipVecY));
  // Local "down" perpendicular to mouth chord (equals (0, 1) when horizontal)
  const perpX = -mouthDy / mouthW;
  const perpY = mouthDx / mouthW;

  const upperInnerLip: Point2D = isValidPoint(lm.upperInnerLip)
    ? { ...lm.upperInnerLip }
    : {
        x: roundSub((ul.x + ml.x + mr.x) * 0.25 + ul.x * 0.5 + perpX * lipThickness * 0.34),
        y: roundSub(ul.y + perpY * lipThickness * 0.34),
      };

  const lowerInnerLip: Point2D = isValidPoint(lm.lowerInnerLip)
    ? { ...lm.lowerInnerLip }
    : {
        x: roundSub((ll.x + ml.x + mr.x) * 0.25 + ll.x * 0.5 - perpX * lipThickness * 0.36),
        y: roundSub(ll.y - perpY * lipThickness * 0.36),
      };

  const innerSpan = (lowerInnerLip.x - upperInnerLip.x) * perpX + (lowerInnerLip.y - upperInnerLip.y) * perpY;
  if (innerSpan < 0) {
    const midX = roundSub((upperInnerLip.x + lowerInnerLip.x) * 0.5);
    const midY = roundSub((upperInnerLip.y + lowerInnerLip.y) * 0.5);
    upperInnerLip.x = midX;
    upperInnerLip.y = midY;
    lowerInnerLip.x = midX;
    lowerInnerLip.y = midY;
  }

  const stomionX = (upperInnerLip.x + lowerInnerLip.x) * 0.5;
  const stomionY = (upperInnerLip.y + lowerInnerLip.y) * 0.5;
  const cornerInset = Math.min(6, mouthW * 0.06);

  return {
    innerCornerLeft: isValidPoint(lm.innerCornerLeft)
      ? { ...lm.innerCornerLeft }
      : {
          x: roundSub(ml.x + (mouthDx / mouthW) * cornerInset),
          y: roundSub(ml.y * 0.72 + stomionY * 0.28),
        },
    innerCornerRight: isValidPoint(lm.innerCornerRight)
      ? { ...lm.innerCornerRight }
      : {
          x: roundSub(mr.x - (mouthDx / mouthW) * cornerInset),
          y: roundSub(mr.y * 0.72 + stomionY * 0.28),
        },
    upperLipLeft: isValidPoint(lm.upperLipLeft)
      ? { ...lm.upperLipLeft }
      : {
          x: roundSub(ml.x * 0.46 + ul.x * 0.54 - perpX * lipThickness * 0.06),
          y: roundSub(ml.y * 0.25 + ul.y * 0.75 - perpY * lipThickness * 0.06),
        },
    upperLipRight: isValidPoint(lm.upperLipRight)
      ? { ...lm.upperLipRight }
      : {
          x: roundSub(mr.x * 0.46 + ul.x * 0.54 - perpX * lipThickness * 0.06),
          y: roundSub(mr.y * 0.25 + ul.y * 0.75 - perpY * lipThickness * 0.06),
        },
    lowerLipLeft: isValidPoint(lm.lowerLipLeft)
      ? { ...lm.lowerLipLeft }
      : {
          x: roundSub(ml.x * 0.46 + ll.x * 0.54),
          y: roundSub(ml.y * 0.26 + ll.y * 0.74),
        },
    lowerLipRight: isValidPoint(lm.lowerLipRight)
      ? { ...lm.lowerLipRight }
      : {
          x: roundSub(mr.x * 0.46 + ll.x * 0.54),
          y: roundSub(mr.y * 0.26 + ll.y * 0.74),
        },
    upperInnerLip,
    lowerInnerLip,
    mouthOpenCenter: isValidPoint(lm.mouthOpenCenter)
      ? { ...lm.mouthOpenCenter }
      : {
          x: roundSub(stomionX),
          y: roundSub(stomionY),
        },
  };
}

export function deriveChinSubAnchors(lm: FaceLandmarks): {
  chinJawLeft: Point2D;
  chinLeft: Point2D;
  chinRight: Point2D;
  chinJawRight: Point2D;
} {
  const ml = lm.mouthLeft;
  const mr = lm.mouthRight;
  const ll = lm.lowerLip;
  const chin = lm.chinBottom;
  const mouthDx = mr.x - ml.x;
  const mouthDy = mr.y - ml.y;
  const mouthW = Math.max(18, Math.hypot(mouthDx, mouthDy));
  const ux = mouthDx / mouthW;
  const uy = mouthDy / mouthW;
  const perpX = -uy;
  const perpY = ux;
  const chinVecX = chin.x - ll.x;
  const chinVecY = chin.y - ll.y;
  const chinH = Math.max(16, chinVecX * perpX + chinVecY * perpY, Math.hypot(chinVecX, chinVecY));
  const midMouthX = (ml.x + mr.x) * 0.5;
  const chinSkewU = (chin.x - midMouthX) * ux + (chin.y - (ml.y + mr.y) * 0.5) * uy;
  const halfSideU = mouthW * 0.42;
  const halfJawU = mouthW * 0.86;
  const sideUp = chinH * 0.14;
  const jawUp = chinH * 0.48;

  return {
    chinJawLeft: isValidPoint(lm.chinJawLeft)
      ? { ...lm.chinJawLeft }
      : {
          x: roundSub(chin.x - ux * halfJawU - perpX * jawUp - ux * chinSkewU * 0.25),
          y: roundSub(chin.y - uy * halfJawU - perpY * jawUp - uy * chinSkewU * 0.25),
        },
    chinLeft: isValidPoint(lm.chinLeft)
      ? { ...lm.chinLeft }
      : {
          x: roundSub(chin.x - ux * halfSideU - perpX * sideUp),
          y: roundSub(chin.y - uy * halfSideU - perpY * sideUp),
        },
    chinRight: isValidPoint(lm.chinRight)
      ? { ...lm.chinRight }
      : {
          x: roundSub(chin.x + ux * halfSideU - perpX * sideUp),
          y: roundSub(chin.y + uy * halfSideU - perpY * sideUp),
        },
    chinJawRight: isValidPoint(lm.chinJawRight)
      ? { ...lm.chinJawRight }
      : {
          x: roundSub(chin.x + ux * halfJawU - perpX * jawUp - ux * chinSkewU * 0.25),
          y: roundSub(chin.y + uy * halfJawU - perpY * jawUp - uy * chinSkewU * 0.25),
        },
  };
}

export function loadSavedAnchorConfigs(): SavedAnchorConfig[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (item): item is SavedAnchorConfig =>
          item &&
          typeof item.id === 'string' &&
          typeof item.name === 'string' &&
          typeof item.presetId === 'string' &&
          (item.mouthStyle === 'lips' ||
            item.mouthStyle === 'muzzle' ||
            item.mouthStyle === 'beak' ||
            item.mouthStyle === 'anime' ||
            item.mouthStyle === 'chibi' ||
            item.mouthStyle === 'cartoon') &&
          isValidLandmarks(item.landmarks)
      )
      .map((item) => {
        const sensitivity = clampOptionalNumber(item.sensitivity, 0, 3.0);
        const verticalSensitivity = clampOptionalNumber(item.verticalSensitivity, 0, 2.5);
        const horizontalSensitivity = clampOptionalNumber(item.horizontalSensitivity, 0, 2.5);
        const smoothing = clampOptionalNumber(item.smoothing, 0, 0.85);
        const mouthResponse = clampOptionalNumber(item.mouthResponse, 0.5, 2.5);
        const mouthDamping = clampOptionalNumber(item.mouthDamping, 0, 1.0);
        const teethBalance = clampOptionalNumber(item.teethBalance, 0.7, 1.3);
        const teethGap = clampOptionalNumber(item.teethGap, -2.0, 3.0);
        const visualLeadFrames = clampOptionalNumber(item.visualLeadFrames, -10, 15);
        const eyebrowRaise = clampOptionalNumber(item.eyebrowRaise, -1.0, 1.0);
        const browLidCoupling = clampOptionalNumber(item.browLidCoupling, 0, 2.0);
        const avatarScale = clampOptionalNumber(item.avatarScale, 0.35, 1.30);
        const avatarOffsetY = clampOptionalNumber(item.avatarOffsetY, -200, 200);
        const backdropMode: BackdropMode | undefined =
          item.backdropMode === 'stage-gradient' ||
          item.backdropMode === 'none' ||
          item.backdropMode === 'ambient-blur' ||
          item.backdropMode === 'transparent' ||
          item.backdropMode === 'solid-dark'
            ? item.backdropMode
            : undefined;
        const dentalConfig = item.dentalConfig
          ? clampDentalArchConfig(item.dentalConfig, item.mouthStyle)
          : undefined;
        const mouthExpressiveConfig = item.mouthExpressiveConfig
          ? clampMouthExpressiveConfig(item.mouthExpressiveConfig)
          : undefined;
        const mouthPerspective = item.mouthPerspective
          ? clampMouthPerspectiveConfig(item.mouthPerspective)
          : item.landmarks.mouthPerspective
            ? clampMouthPerspectiveConfig(item.landmarks.mouthPerspective)
            : undefined;
        const eyebrowConfig = item.eyebrowConfig
          ? clampEyebrowConfig(item.eyebrowConfig)
          : undefined;
        const eyeMotionConfig = item.eyeMotionConfig
          ? clampEyeMotionConfig(item.eyeMotionConfig)
          : item.landmarks.eyeMotionConfig
            ? clampEyeMotionConfig(item.landmarks.eyeMotionConfig)
            : undefined;
        const glassesConfig = item.glassesConfig
          ? clampGlassesConfig(item.glassesConfig, item.landmarks)
          : undefined;
        return {
          ...item,
          ...(item.subjectType === 'human' || item.subjectType === 'animal' || item.subjectType === 'stylized'
            ? { subjectType: item.subjectType }
            : {}),
          ...(sensitivity !== undefined ? { sensitivity } : {}),
          ...(verticalSensitivity !== undefined ? { verticalSensitivity } : {}),
          ...(horizontalSensitivity !== undefined ? { horizontalSensitivity } : {}),
          ...(smoothing !== undefined ? { smoothing } : {}),
          ...(mouthResponse !== undefined ? { mouthResponse } : {}),
          ...(mouthDamping !== undefined ? { mouthDamping } : {}),
          ...(teethBalance !== undefined ? { teethBalance } : {}),
          ...(teethGap !== undefined ? { teethGap } : {}),
          ...(dentalConfig !== undefined ? { dentalConfig } : {}),
          ...(mouthExpressiveConfig !== undefined ? { mouthExpressiveConfig } : {}),
          ...(mouthPerspective !== undefined ? { mouthPerspective } : {}),
          ...(visualLeadFrames !== undefined ? { visualLeadFrames } : {}),
          ...(eyebrowRaise !== undefined ? { eyebrowRaise } : {}),
          ...(browLidCoupling !== undefined ? { browLidCoupling } : {}),
          ...(eyebrowConfig !== undefined ? { eyebrowConfig } : {}),
          ...(eyeMotionConfig !== undefined ? { eyeMotionConfig } : {}),
          ...(glassesConfig !== undefined ? { glassesConfig } : {}),
          ...(avatarScale !== undefined ? { avatarScale } : {}),
          ...(avatarOffsetY !== undefined ? { avatarOffsetY } : {}),
          ...(backdropMode !== undefined ? { backdropMode } : {}),
          ...(item.customStageBgUrl === null ||
          (typeof item.customStageBgUrl === 'string' &&
            item.customStageBgUrl.length <= 1_200_000 &&
            (item.customStageBgUrl.startsWith('data:image/') ||
              item.customStageBgUrl.startsWith('/')))
            ? { customStageBgUrl: item.customStageBgUrl }
            : {}),
          ...(typeof item.isolateSubjectCutout === 'boolean'
            ? { isolateSubjectCutout: item.isolateSubjectCutout }
            : {}),
          ...(sanitizeParamTuning(item.paramTuning) !== undefined
            ? { paramTuning: sanitizeParamTuning(item.paramTuning) }
            : {}),
          ...(clampOptionalNumber(item.speechPlaybackSpeed, 0.25, 1.0) !== undefined
            ? { speechPlaybackSpeed: clampOptionalNumber(item.speechPlaybackSpeed, 0.25, 1.0) }
            : {}),
        };
      })
      .sort((a, b) => b.updatedAt - a.updatedAt);
  } catch {
    return [];
  }
}

export function loadDefaultAnchorId(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(DEFAULT_ANCHOR_STORAGE_KEY);
    return raw && raw.trim() ? raw.trim() : null;
  } catch {
    return null;
  }
}

export function sanitizeParamTuning(
  raw: unknown
): Record<string, number> | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const out: Record<string, number> = {};
  for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
    if (Object.keys(out).length >= 256) break;
    if (typeof value === 'number' && Number.isFinite(value) && key.length <= 80) {
      out[key] = value;
    }
  }
  return out;
}

export function persistDefaultAnchorId(id: string | null): void {
  if (typeof window === 'undefined') return;
  try {
    if (id && id.trim()) {
      window.localStorage.setItem(DEFAULT_ANCHOR_STORAGE_KEY, id.trim());
    } else {
      window.localStorage.removeItem(DEFAULT_ANCHOR_STORAGE_KEY);
    }
  } catch {
    // Ignore storage failure
  }
}

export function persistSavedAnchorConfigs(configs: SavedAnchorConfig[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(configs.slice(0, 24)));
  } catch {
    try {
      const compact = configs.slice(0, 24).map(({ thumbnailDataUrl: _t, ...rest }) => rest);
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(compact));
    } catch {
      // Ignore storage failure
    }
  }
}

export function stripOptionalLipSubAnchors(lm: FaceLandmarks): FaceLandmarks {
  return {
    leftEye: { ...lm.leftEye },
    rightEye: { ...lm.rightEye },
    ...(typeof lm.leftEyeRadius === 'number' && Number.isFinite(lm.leftEyeRadius)
      ? { leftEyeRadius: clampEyeNormalizedRadius(lm.leftEyeRadius) }
      : {}),
    ...(typeof lm.rightEyeRadius === 'number' && Number.isFinite(lm.rightEyeRadius)
      ? { rightEyeRadius: clampEyeNormalizedRadius(lm.rightEyeRadius) }
      : {}),
    ...(typeof lm.leftIrisScale === 'number' && Number.isFinite(lm.leftIrisScale)
      ? { leftIrisScale: clampEyeIrisScale(lm.leftIrisScale) }
      : {}),
    ...(typeof lm.rightIrisScale === 'number' && Number.isFinite(lm.rightIrisScale)
      ? { rightIrisScale: clampEyeIrisScale(lm.rightIrisScale) }
      : {}),
    ...(lm.leftEyeConfig ? { leftEyeConfig: clampEyeCustomConfig(lm.leftEyeConfig) } : {}),
    ...(lm.rightEyeConfig ? { rightEyeConfig: clampEyeCustomConfig(lm.rightEyeConfig) } : {}),
    ...(typeof lm.syncBothEyes === 'boolean' ? { syncBothEyes: lm.syncBothEyes } : {}),
    ...(lm.eyeMotionConfig ? { eyeMotionConfig: clampEyeMotionConfig(lm.eyeMotionConfig) } : {}),
    ...(lm.eyebrowConfig ? { eyebrowConfig: clampEyebrowConfig(lm.eyebrowConfig) } : {}),
    ...(lm.glassesConfig ? { glassesConfig: clampGlassesConfig(lm.glassesConfig, lm) } : {}),
    ...(typeof lm.eyeIrisMaskDataUrl === 'string' && lm.eyeIrisMaskDataUrl.startsWith('data:image/')
      ? { eyeIrisMaskDataUrl: lm.eyeIrisMaskDataUrl }
      : {}),
    ...(typeof lm.eyeIrisMaskEnabled === 'boolean'
      ? { eyeIrisMaskEnabled: lm.eyeIrisMaskEnabled }
      : {}),
    ...(isValidPoint(lm.leftEyeInner) ? { leftEyeInner: { ...lm.leftEyeInner } } : {}),
    ...(isValidPoint(lm.leftEyeOuter) ? { leftEyeOuter: { ...lm.leftEyeOuter } } : {}),
    ...(isValidPoint(lm.leftEyeTop) ? { leftEyeTop: { ...lm.leftEyeTop } } : {}),
    ...(isValidPoint(lm.leftEyeBottom) ? { leftEyeBottom: { ...lm.leftEyeBottom } } : {}),
    ...(isValidPoint(lm.leftBrow) ? { leftBrow: { ...lm.leftBrow } } : {}),
    ...(isValidPoint(lm.leftBrowInner) ? { leftBrowInner: { ...lm.leftBrowInner } } : {}),
    ...(isValidPoint(lm.leftBrowPeak) ? { leftBrowPeak: { ...lm.leftBrowPeak } } : {}),
    ...(isValidPoint(lm.leftBrowTail) ? { leftBrowTail: { ...lm.leftBrowTail } } : {}),
    ...(isValidPoint(lm.rightEyeInner) ? { rightEyeInner: { ...lm.rightEyeInner } } : {}),
    ...(isValidPoint(lm.rightEyeOuter) ? { rightEyeOuter: { ...lm.rightEyeOuter } } : {}),
    ...(isValidPoint(lm.rightEyeTop) ? { rightEyeTop: { ...lm.rightEyeTop } } : {}),
    ...(isValidPoint(lm.rightEyeBottom) ? { rightEyeBottom: { ...lm.rightEyeBottom } } : {}),
    ...(isValidPoint(lm.rightBrow) ? { rightBrow: { ...lm.rightBrow } } : {}),
    ...(isValidPoint(lm.rightBrowInner) ? { rightBrowInner: { ...lm.rightBrowInner } } : {}),
    ...(isValidPoint(lm.rightBrowPeak) ? { rightBrowPeak: { ...lm.rightBrowPeak } } : {}),
    ...(isValidPoint(lm.rightBrowTail) ? { rightBrowTail: { ...lm.rightBrowTail } } : {}),
    mouthLeft: { ...lm.mouthLeft },
    mouthRight: { ...lm.mouthRight },
    upperLip: { ...lm.upperLip },
    lowerLip: { ...lm.lowerLip },
    ...(isValidPoint(lm.chinJawLeft) ? { chinJawLeft: { ...lm.chinJawLeft } } : {}),
    ...(isValidPoint(lm.chinLeft) ? { chinLeft: { ...lm.chinLeft } } : {}),
    chinBottom: { ...lm.chinBottom },
    ...(isValidPoint(lm.chinRight) ? { chinRight: { ...lm.chinRight } } : {}),
    ...(isValidPoint(lm.chinJawRight) ? { chinJawRight: { ...lm.chinJawRight } } : {}),
    ...(isValidPoint(lm.throat) ? { throat: { ...lm.throat } } : {}),
    ...(lm.throatConfig ? { throatConfig: clampThroatConfig(lm.throatConfig) } : {}),
    ...(lm.mouthPerspective
      ? { mouthPerspective: clampMouthPerspectiveConfig(lm.mouthPerspective) }
      : {}),
  };
}

export function upsertAnchorConfig(
  existing: SavedAnchorConfig[],
  entry: Omit<SavedAnchorConfig, 'id' | 'updatedAt'> & { id?: string }
): SavedAnchorConfig[] {
  const now = Date.now();
  const cleanName = entry.name.trim() || 'Untitled Anchor Setup';
  const matchById = entry.id
    ? existing.find((item) => item.id === entry.id)
    : existing.find(
        (item) =>
          item.name.toLowerCase() === cleanName.toLowerCase() &&
          item.presetId === entry.presetId
      );

  const sensitivity = clampOptionalNumber(entry.sensitivity, 0, 3.0);
  const verticalSensitivity = clampOptionalNumber(entry.verticalSensitivity, 0, 2.5);
  const horizontalSensitivity = clampOptionalNumber(entry.horizontalSensitivity, 0, 2.5);
  const smoothing = clampOptionalNumber(entry.smoothing, 0, 0.85);
  const mouthResponse = clampOptionalNumber(entry.mouthResponse, 0.5, 2.5);
  const mouthDamping = clampOptionalNumber(entry.mouthDamping, 0, 1.0);
  const teethBalance = clampOptionalNumber(entry.teethBalance, 0.7, 1.3);
  const teethGap = clampOptionalNumber(entry.teethGap, -2.0, 3.0);
  const visualLeadFrames = clampOptionalNumber(entry.visualLeadFrames, -10, 15);
  const eyebrowRaise = clampOptionalNumber(entry.eyebrowRaise, -1.0, 1.0);
  const browLidCoupling = clampOptionalNumber(entry.browLidCoupling, 0, 2.0);
  const avatarScale = clampOptionalNumber(entry.avatarScale, 0.35, 1.30);
  const avatarOffsetY = clampOptionalNumber(entry.avatarOffsetY, -200, 200);
  const backdropMode: BackdropMode | undefined =
    entry.backdropMode === 'stage-gradient' ||
    entry.backdropMode === 'none' ||
    entry.backdropMode === 'ambient-blur' ||
    entry.backdropMode === 'transparent' ||
    entry.backdropMode === 'solid-dark'
      ? entry.backdropMode
      : undefined;

  const dentalConfig = entry.dentalConfig
    ? clampDentalArchConfig(entry.dentalConfig, entry.mouthStyle)
    : undefined;
  const mouthExpressiveConfig = entry.mouthExpressiveConfig
    ? clampMouthExpressiveConfig(entry.mouthExpressiveConfig)
    : undefined;
  const mouthPerspective = entry.mouthPerspective
    ? clampMouthPerspectiveConfig(entry.mouthPerspective)
    : entry.landmarks.mouthPerspective
      ? clampMouthPerspectiveConfig(entry.landmarks.mouthPerspective)
      : undefined;
  const eyebrowConfig = entry.eyebrowConfig
    ? clampEyebrowConfig(entry.eyebrowConfig)
    : entry.landmarks.eyebrowConfig
      ? clampEyebrowConfig(entry.landmarks.eyebrowConfig)
      : undefined;
  const eyeMotionConfig = entry.eyeMotionConfig
    ? clampEyeMotionConfig(entry.eyeMotionConfig)
    : entry.landmarks.eyeMotionConfig
      ? clampEyeMotionConfig(entry.landmarks.eyeMotionConfig)
      : undefined;
  const glassesConfig = entry.glassesConfig
    ? clampGlassesConfig(entry.glassesConfig, entry.landmarks)
    : entry.landmarks.glassesConfig
      ? clampGlassesConfig(entry.landmarks.glassesConfig, entry.landmarks)
      : undefined;

  const nextItem: SavedAnchorConfig = {
    id: matchById?.id || `anchor-${now}-${Math.random().toString(36).slice(2, 6)}`,
    name: cleanName,
    presetId: entry.presetId,
    ...(entry.savedPortraitId ? { savedPortraitId: entry.savedPortraitId } : {}),
    ...(entry.subjectType ? { subjectType: entry.subjectType } : {}),
    speciesOrLabel: entry.speciesOrLabel,
    mouthStyle: entry.mouthStyle,
    landmarks: cloneLandmarks(entry.landmarks),
    ...(sensitivity !== undefined ? { sensitivity } : {}),
    ...(verticalSensitivity !== undefined ? { verticalSensitivity } : {}),
    ...(horizontalSensitivity !== undefined ? { horizontalSensitivity } : {}),
    ...(smoothing !== undefined ? { smoothing } : {}),
    ...(mouthResponse !== undefined ? { mouthResponse } : {}),
    ...(mouthDamping !== undefined ? { mouthDamping } : {}),
    ...(teethBalance !== undefined ? { teethBalance } : {}),
    ...(teethGap !== undefined ? { teethGap } : {}),
    ...(dentalConfig !== undefined ? { dentalConfig } : {}),
    ...(mouthExpressiveConfig !== undefined ? { mouthExpressiveConfig } : {}),
    ...(mouthPerspective !== undefined ? { mouthPerspective } : {}),
    ...(visualLeadFrames !== undefined ? { visualLeadFrames } : {}),
    ...(eyebrowRaise !== undefined ? { eyebrowRaise } : {}),
    ...(browLidCoupling !== undefined ? { browLidCoupling } : {}),
    ...(eyebrowConfig !== undefined ? { eyebrowConfig } : {}),
    ...(eyeMotionConfig !== undefined ? { eyeMotionConfig } : {}),
    ...(glassesConfig !== undefined ? { glassesConfig } : {}),
    ...(entry.emotionOcularMap !== undefined ? { emotionOcularMap: entry.emotionOcularMap } : {}),
    ...(entry.emotionTransitionMs !== undefined ? { emotionTransitionMs: entry.emotionTransitionMs } : {}),
    ...(entry.autoExpression !== undefined ? { autoExpression: entry.autoExpression } : {}),
    ...(entry.avatarExpression !== undefined ? { avatarExpression: entry.avatarExpression } : {}),
    ...(entry.avatarEmotionIntensity !== undefined ? { avatarEmotionIntensity: entry.avatarEmotionIntensity } : {}),
    ...(entry.vfxMode !== undefined ? { vfxMode: entry.vfxMode } : {}),
    ...(entry.defaultLanguage !== undefined ? { defaultLanguage: entry.defaultLanguage } : {}),
    ...(entry.ttsVoice !== undefined ? { ttsVoice: entry.ttsVoice } : {}),
    ...(entry.ttsStyle !== undefined ? { ttsStyle: entry.ttsStyle } : {}),
    ...(entry.browserPitch !== undefined ? { browserPitch: entry.browserPitch } : {}),
    ...(entry.browserRate !== undefined ? { browserRate: entry.browserRate } : {}),
    ...(entry.voiceTimbre !== undefined ? { voiceTimbre: entry.voiceTimbre } : {}),
    ...(entry.heartbeatEnabled !== undefined ? { heartbeatEnabled: entry.heartbeatEnabled } : {}),
    ...(entry.heartbeatBpm !== undefined ? { heartbeatBpm: entry.heartbeatBpm } : {}),
    ...(entry.gesturesEnabled !== undefined ? { gesturesEnabled: entry.gesturesEnabled } : {}),
    ...(entry.gestureIntensity !== undefined ? { gestureIntensity: entry.gestureIntensity } : {}),
    ...(entry.bodyMotionEnabled !== undefined ? { bodyMotionEnabled: entry.bodyMotionEnabled } : {}),
    ...(entry.bodyMotionMode !== undefined ? { bodyMotionMode: entry.bodyMotionMode } : {}),
    ...(entry.bodyMotionIntensity !== undefined ? { bodyMotionIntensity: entry.bodyMotionIntensity } : {}),
    ...(entry.subtitlesEnabled !== undefined ? { subtitlesEnabled: entry.subtitlesEnabled } : {}),
    ...(entry.subtitleStyle !== undefined ? { subtitleStyle: entry.subtitleStyle } : {}),
    ...(entry.bodyRig !== undefined ? { bodyRig: entry.bodyRig } : {}),
    ...(entry.animations !== undefined ? { animations: entry.animations } : {}),
    ...(entry.activeAnimationId !== undefined ? { activeAnimationId: entry.activeAnimationId } : {}),
    ...(avatarScale !== undefined ? { avatarScale } : {}),
    ...(avatarOffsetY !== undefined ? { avatarOffsetY } : {}),
    ...(backdropMode !== undefined ? { backdropMode } : {}),
    ...(entry.customStageBgUrl === null ||
    (typeof entry.customStageBgUrl === 'string' &&
      entry.customStageBgUrl.length <= 1_200_000 &&
      (entry.customStageBgUrl.startsWith('data:image/') ||
        entry.customStageBgUrl.startsWith('/')))
      ? { customStageBgUrl: entry.customStageBgUrl }
      : {}),
    ...(typeof entry.isolateSubjectCutout === 'boolean'
      ? { isolateSubjectCutout: entry.isolateSubjectCutout }
      : {}),
    ...(sanitizeParamTuning(entry.paramTuning) !== undefined
      ? { paramTuning: sanitizeParamTuning(entry.paramTuning) }
      : {}),
    ...(clampOptionalNumber(entry.speechPlaybackSpeed, 0.25, 1.0) !== undefined
      ? { speechPlaybackSpeed: clampOptionalNumber(entry.speechPlaybackSpeed, 0.25, 1.0) }
      : {}),
    thumbnailDataUrl: entry.thumbnailDataUrl,
    updatedAt: now,
  };

  const next = [nextItem, ...existing.filter((item) => item.id !== nextItem.id)];
  persistSavedAnchorConfigs(next);
  return next;
}

export function removeAnchorConfig(
  existing: SavedAnchorConfig[],
  id: string
): SavedAnchorConfig[] {
  const next = existing.filter((item) => item.id !== id);
  persistSavedAnchorConfigs(next);
  return next;
}

export function parseAnchorImportJson(rawJson: string): {
  name?: string;
  mouthStyle?: MouthStyle;
  speciesOrLabel?: string;
  landmarks: FaceLandmarks;
  sensitivity?: number;
  verticalSensitivity?: number;
  horizontalSensitivity?: number;
  smoothing?: number;
  mouthResponse?: number;
  mouthDamping?: number;
  teethBalance?: number;
  teethGap?: number;
  dentalConfig?: DentalArchConfig;
  mouthExpressiveConfig?: MouthExpressiveConfig;
  mouthPerspective?: MouthPerspectiveConfig;
  visualLeadFrames?: number;
  eyebrowRaise?: number;
  browLidCoupling?: number;
  eyebrowConfig?: EyebrowConfig;
  eyeMotionConfig?: EyeMotionConfig;
  glassesConfig?: GlassesFrameConfig;
  avatarScale?: number;
  avatarOffsetY?: number;
  backdropMode?: BackdropMode;
} | null {
  try {
    const parsed = JSON.parse(rawJson);
    const candidateLandmarks = parsed?.landmarks ?? parsed;
    if (!isValidLandmarks(candidateLandmarks)) return null;
    const mouthStyle: MouthStyle | undefined =
      parsed?.mouthStyle === 'lips' ||
      parsed?.mouthStyle === 'muzzle' ||
      parsed?.mouthStyle === 'beak' ||
      parsed?.mouthStyle === 'anime' ||
      parsed?.mouthStyle === 'chibi' ||
      parsed?.mouthStyle === 'cartoon'
        ? parsed.mouthStyle
        : undefined;
    const sensitivity = clampOptionalNumber(parsed?.sensitivity, 0, 3.0);
    const verticalSensitivity = clampOptionalNumber(parsed?.verticalSensitivity, 0, 2.5);
    const horizontalSensitivity = clampOptionalNumber(parsed?.horizontalSensitivity, 0, 2.5);
    const smoothing = clampOptionalNumber(parsed?.smoothing, 0, 0.85);
    const mouthResponse = clampOptionalNumber(parsed?.mouthResponse, 0.5, 2.5);
    const mouthDamping = clampOptionalNumber(parsed?.mouthDamping, 0, 1.0);
    const teethBalance = clampOptionalNumber(parsed?.teethBalance, 0.7, 1.3);
    const teethGap = clampOptionalNumber(parsed?.teethGap, -2.0, 3.0);
    const dentalConfig = parsed?.dentalConfig
      ? clampDentalArchConfig(parsed.dentalConfig, mouthStyle ?? 'lips')
      : undefined;
    const mouthExpressiveConfig = parsed?.mouthExpressiveConfig
      ? clampMouthExpressiveConfig(parsed.mouthExpressiveConfig)
      : undefined;
    const rawPersp = parsed?.mouthPerspective ?? parsed?.landmarks?.mouthPerspective;
    const mouthPerspective = rawPersp ? clampMouthPerspectiveConfig(rawPersp) : undefined;
    const visualLeadFrames = clampOptionalNumber(parsed?.visualLeadFrames, -10, 15);
    const eyebrowRaise = clampOptionalNumber(parsed?.eyebrowRaise, -1.0, 1.0);
    const browLidCoupling = clampOptionalNumber(parsed?.browLidCoupling, 0, 2.0);
    const rawBrowCfg = parsed?.eyebrowConfig ?? parsed?.landmarks?.eyebrowConfig;
    const eyebrowConfig = rawBrowCfg ? clampEyebrowConfig(rawBrowCfg) : undefined;
    const rawEyeMotionCfg = parsed?.eyeMotionConfig ?? parsed?.landmarks?.eyeMotionConfig;
    const eyeMotionConfig = rawEyeMotionCfg ? clampEyeMotionConfig(rawEyeMotionCfg) : undefined;
    const rawGlassesCfg = parsed?.glassesConfig ?? parsed?.landmarks?.glassesConfig;
    const glassesConfig = rawGlassesCfg
      ? clampGlassesConfig(rawGlassesCfg, candidateLandmarks)
      : undefined;
    const avatarScale = clampOptionalNumber(parsed?.avatarScale, 0.35, 1.30);
    const avatarOffsetY = clampOptionalNumber(parsed?.avatarOffsetY, -200, 200);
    const backdropMode: BackdropMode | undefined =
      parsed?.backdropMode === 'stage-gradient' ||
      parsed?.backdropMode === 'none' ||
      parsed?.backdropMode === 'ambient-blur' ||
      parsed?.backdropMode === 'transparent' ||
      parsed?.backdropMode === 'solid-dark'
        ? parsed.backdropMode
        : undefined;
    return {
      name: typeof parsed?.name === 'string' ? parsed.name : undefined,
      mouthStyle,
      speciesOrLabel:
        typeof parsed?.speciesOrLabel === 'string' ? parsed.speciesOrLabel : undefined,
      landmarks: candidateLandmarks,
      ...(sensitivity !== undefined ? { sensitivity } : {}),
      ...(verticalSensitivity !== undefined ? { verticalSensitivity } : {}),
      ...(horizontalSensitivity !== undefined ? { horizontalSensitivity } : {}),
      ...(smoothing !== undefined ? { smoothing } : {}),
      ...(mouthResponse !== undefined ? { mouthResponse } : {}),
      ...(mouthDamping !== undefined ? { mouthDamping } : {}),
      ...(teethBalance !== undefined ? { teethBalance } : {}),
      ...(teethGap !== undefined ? { teethGap } : {}),
      ...(dentalConfig !== undefined ? { dentalConfig } : {}),
      ...(mouthExpressiveConfig !== undefined ? { mouthExpressiveConfig } : {}),
      ...(mouthPerspective !== undefined ? { mouthPerspective } : {}),
      ...(visualLeadFrames !== undefined ? { visualLeadFrames } : {}),
      ...(eyebrowRaise !== undefined ? { eyebrowRaise } : {}),
      ...(browLidCoupling !== undefined ? { browLidCoupling } : {}),
      ...(eyebrowConfig !== undefined ? { eyebrowConfig } : {}),
      ...(eyeMotionConfig !== undefined ? { eyeMotionConfig } : {}),
      ...(glassesConfig !== undefined ? { glassesConfig } : {}),
      ...(avatarScale !== undefined ? { avatarScale } : {}),
      ...(avatarOffsetY !== undefined ? { avatarOffsetY } : {}),
      ...(backdropMode !== undefined ? { backdropMode } : {}),
    };
  } catch {
    return null;
  }
}

export function getTotalLipContourAnchorCount(lm: FaceLandmarks): number {
  const uLen = Array.isArray(lm.upperLipExtra) ? lm.upperLipExtra.length : 0;
  const lLen = Array.isArray(lm.lowerLipExtra) ? lm.lowerLipExtra.length : 0;
  return Math.min(MAX_LIP_CONTOUR_ANCHORS, BASE_LIP_CONTOUR_ANCHORS + uLen + lLen);
}

export function formatLipAnchorKeyString(ref: LipAnchorRef): string {
  return ref.kind === 'key'
    ? ref.key
    : `${ref.side === 'upper' ? 'upperLipExtra' : 'lowerLipExtra'}:${ref.index}`;
}

export function parseLipAnchorKeyString(keyStr: string | null | undefined): LipAnchorRef | null {
  if (!keyStr) return null;
  if (
    keyStr === 'upperLipLeft' ||
    keyStr === 'upperLip' ||
    keyStr === 'upperLipRight' ||
    keyStr === 'lowerLipLeft' ||
    keyStr === 'lowerLip' ||
    keyStr === 'lowerLipRight'
  ) {
    return { kind: 'key', key: keyStr };
  }
  if (keyStr.startsWith('upperLipExtra:')) {
    const idx = Number(keyStr.slice('upperLipExtra:'.length));
    if (Number.isInteger(idx) && idx >= 0) {
      return { kind: 'extra', side: 'upper', index: idx };
    }
  }
  if (keyStr.startsWith('lowerLipExtra:')) {
    const idx = Number(keyStr.slice('lowerLipExtra:'.length));
    if (Number.isInteger(idx) && idx >= 0) {
      return { kind: 'extra', side: 'lower', index: idx };
    }
  }
  return null;
}

export function getLipAnchorSide(ref: LipAnchorRef): 'upper' | 'lower' {
  if (ref.kind === 'extra') return ref.side;
  return ref.key.startsWith('upper') ? 'upper' : 'lower';
}

export function getLipAnchorPoint(
  full: Omit<Required<FaceLandmarks>, 'headSphere'>,
  ref: LipAnchorRef
): Point2D | null {
  if (ref.kind === 'key') return full[ref.key];
  const arr = ref.side === 'upper' ? full.upperLipExtra : full.lowerLipExtra;
  return arr[ref.index] ?? null;
}

export function setLipAnchorPointInPlace(
  lm: FaceLandmarks,
  ref: LipAnchorRef,
  pt: Point2D
): void {
  const clamped: Point2D = {
    x: Math.max(10, Math.min(990, roundSub(pt.x))),
    y: Math.max(10, Math.min(990, roundSub(pt.y))),
  };
  if (ref.kind === 'key') {
    lm[ref.key] = clamped;
    return;
  }
  const field = ref.side === 'upper' ? 'upperLipExtra' : 'lowerLipExtra';
  const cur = Array.isArray(lm[field]) ? [...lm[field]!] : [];
  if (ref.index >= 0 && ref.index < cur.length) {
    cur[ref.index] = clamped;
    lm[field] = cur;
  }
}

export function clearDerivedInnerLipAnchors(lm: FaceLandmarks): void {
  delete lm.innerCornerLeft;
  delete lm.innerCornerRight;
  delete lm.upperInnerLip;
  delete lm.lowerInnerLip;
  delete lm.mouthOpenCenter;
}

export function findCoincidentOppositeLipAnchor(
  full: Omit<Required<FaceLandmarks>, 'headSphere'>,
  ref: LipAnchorRef,
  threshold = COINCIDENT_LIP_ANCHOR_DIST
): LipAnchorRef | null {
  const pt = getLipAnchorPoint(full, ref);
  if (!pt) return null;

  const canonical = getCanonicalPartnerRef(ref);
  const canonicalPt = getLipAnchorPoint(full, canonical);
  if (
    canonicalPt &&
    Math.hypot(pt.x - canonicalPt.x, pt.y - canonicalPt.y) <= threshold
  ) {
    return canonical;
  }

  const oppSide = getLipAnchorSide(ref) === 'upper' ? 'lower' : 'upper';
  const candidates = getAllLipRefsForSide(full, oppSide);
  let bestRef: LipAnchorRef | null = null;
  let bestDist = threshold;
  for (const cand of candidates) {
    const candPt = getLipAnchorPoint(full, cand);
    if (!candPt) continue;
    const d = Math.hypot(pt.x - candPt.x, pt.y - candPt.y);
    if (d <= bestDist) {
      bestDist = d;
      bestRef = cand;
    }
  }
  return bestRef;
}

export function insertLipContourAnchorPair(
  lm: FaceLandmarks,
  clickPt?: Point2D
): FaceLandmarks {
  const full = resolveFullLandmarks(lm);
  const next = cloneLandmarks(lm);
  next.upperLipLeft = { ...full.upperLipLeft };
  next.upperLipRight = { ...full.upperLipRight };
  next.lowerLipLeft = { ...full.lowerLipLeft };
  next.lowerLipRight = { ...full.lowerLipRight };

  const curUpperExtra = [...full.upperLipExtra];
  const curLowerExtra = [...full.lowerLipExtra];
  const curTotal = BASE_LIP_CONTOUR_ANCHORS + curUpperExtra.length + curLowerExtra.length;
  if (curTotal >= MAX_LIP_CONTOUR_ANCHORS) {
    return next;
  }

  const ml = full.mouthLeft;
  const mr = full.mouthRight;
  const dx = mr.x - ml.x;
  const dy = mr.y - ml.y;
  const mouthW = Math.max(10, Math.hypot(dx, dy));
  const ux = dx / mouthW;
  const uy = dy / mouthW;
  const projU = (p: Point2D) => (p.x - ml.x) * ux + (p.y - ml.y) * uy;

  const upperCurve = [
    ml,
    full.upperLipLeft,
    full.upperLip,
    full.upperLipRight,
    ...curUpperExtra,
    mr,
  ].sort((a, b) => projU(a) - projU(b));
  const lowerCurve = [
    ml,
    full.lowerLipLeft,
    full.lowerLip,
    full.lowerLipRight,
    ...curLowerExtra,
    mr,
  ].sort((a, b) => projU(a) - projU(b));

  let uTarget: number;
  if (clickPt) {
    uTarget = Math.max(mouthW * 0.04, Math.min(mouthW * 0.96, projU(clickPt)));
  } else {
    let bestSpan = -1;
    let bestMid = mouthW * 0.5;
    for (let i = 0; i < upperCurve.length - 1; i++) {
      const u0 = projU(upperCurve[i]);
      const u1 = projU(upperCurve[i + 1]);
      const span = u1 - u0;
      if (span > bestSpan) {
        bestSpan = span;
        bestMid = (u0 + u1) * 0.5;
      }
    }
    uTarget = Math.max(mouthW * 0.04, Math.min(mouthW * 0.96, bestMid));
  }

  let newUpper = sampleLipPolylineAtProjU(ml, ux, uy, upperCurve, uTarget);
  let newLower = sampleLipPolylineAtProjU(ml, ux, uy, lowerCurve, uTarget);

  if (clickPt) {
    const clicked: Point2D = {
      x: Math.max(10, Math.min(990, roundSub(clickPt.x))),
      y: Math.max(10, Math.min(990, roundSub(clickPt.y))),
    };
    const isLineMode = Math.hypot(newUpper.x - newLower.x, newUpper.y - newLower.y) <= COINCIDENT_LIP_ANCHOR_DIST;
    if (isLineMode) {
      newUpper = { ...clicked };
      newLower = { ...clicked };
    } else {
      const distU = Math.hypot(clicked.x - newUpper.x, clicked.y - newUpper.y);
      const distL = Math.hypot(clicked.x - newLower.x, clicked.y - newLower.y);
      if (distU <= distL) {
        newUpper = { ...clicked };
      } else {
        newLower = { ...clicked };
      }
    }
  } else if (
    Math.hypot(newUpper.x - newLower.x, newUpper.y - newLower.y) <= COINCIDENT_LIP_ANCHOR_DIST
  ) {
    const mid = {
      x: roundSub((newUpper.x + newLower.x) * 0.5),
      y: roundSub((newUpper.y + newLower.y) * 0.5),
    };
    newUpper = { ...mid };
    newLower = { ...mid };
  }

  curUpperExtra.push(newUpper);
  curUpperExtra.sort((a, b) => projU(a) - projU(b));
  next.upperLipExtra = curUpperExtra;

  if (curTotal + 2 <= MAX_LIP_CONTOUR_ANCHORS) {
    curLowerExtra.push(newLower);
    curLowerExtra.sort((a, b) => projU(a) - projU(b));
    next.lowerLipExtra = curLowerExtra;
  } else if (curLowerExtra.length > 0) {
    next.lowerLipExtra = curLowerExtra;
  }

  clearDerivedInnerLipAnchors(next);
  return next;
}

export function insertLipContourAnchorSingle(
  lm: FaceLandmarks,
  side: 'upper' | 'lower',
  clickPt?: Point2D
): FaceLandmarks {
  const full = resolveFullLandmarks(lm);
  const next = cloneLandmarks(lm);
  next.upperLipLeft = { ...full.upperLipLeft };
  next.upperLipRight = { ...full.upperLipRight };
  next.lowerLipLeft = { ...full.lowerLipLeft };
  next.lowerLipRight = { ...full.lowerLipRight };

  const curUpperExtra = [...full.upperLipExtra];
  const curLowerExtra = [...full.lowerLipExtra];
  const curTotal = BASE_LIP_CONTOUR_ANCHORS + curUpperExtra.length + curLowerExtra.length;
  if (curTotal >= MAX_LIP_CONTOUR_ANCHORS) {
    return next;
  }

  const ml = full.mouthLeft;
  const mr = full.mouthRight;
  const dx = mr.x - ml.x;
  const dy = mr.y - ml.y;
  const mouthW = Math.max(10, Math.hypot(dx, dy));
  const ux = dx / mouthW;
  const uy = dy / mouthW;
  const projU = (p: Point2D) => (p.x - ml.x) * ux + (p.y - ml.y) * uy;

  const curve = (side === 'upper' ? [
    ml,
    full.upperLipLeft,
    full.upperLip,
    full.upperLipRight,
    ...curUpperExtra,
    mr,
  ] : [
    ml,
    full.lowerLipLeft,
    full.lowerLip,
    full.lowerLipRight,
    ...curLowerExtra,
    mr,
  ]).sort((a, b) => projU(a) - projU(b));

  let uTarget: number;
  if (clickPt) {
    uTarget = Math.max(mouthW * 0.04, Math.min(mouthW * 0.96, projU(clickPt)));
  } else {
    let bestSpan = -1;
    let bestMid = mouthW * 0.5;
    for (let i = 0; i < curve.length - 1; i++) {
      const u0 = projU(curve[i]);
      const u1 = projU(curve[i + 1]);
      const span = u1 - u0;
      if (span > bestSpan) {
        bestSpan = span;
        bestMid = (u0 + u1) * 0.5;
      }
    }
    uTarget = Math.max(mouthW * 0.04, Math.min(mouthW * 0.96, bestMid));
  }

  let newPt = sampleLipPolylineAtProjU(ml, ux, uy, curve, uTarget);
  if (clickPt) {
    newPt = {
      x: Math.max(10, Math.min(990, roundSub(clickPt.x))),
      y: Math.max(10, Math.min(990, roundSub(clickPt.y))),
    };
  }

  if (side === 'upper') {
    curUpperExtra.push(newPt);
    curUpperExtra.sort((a, b) => projU(a) - projU(b));
    next.upperLipExtra = curUpperExtra;
  } else {
    curLowerExtra.push(newPt);
    curLowerExtra.sort((a, b) => projU(a) - projU(b));
    next.lowerLipExtra = curLowerExtra;
  }

  clearDerivedInnerLipAnchors(next);
  return next;
}

export function addPresetOuterLipAnchors(
  lm: FaceLandmarks,
  presetCount: 2 | 4 | 6
): FaceLandmarks {
  let cur = cloneLandmarks(lm);
  const pairs = Math.floor(presetCount / 2);
  for (let i = 0; i < pairs; i++) {
    cur = insertLipContourAnchorPair(cur);
  }
  return cur;
}

export function removeLipContourAnchorPair(
  lm: FaceLandmarks,
  selectedKey?: string | null
): FaceLandmarks {
  const full = resolveFullLandmarks(lm);
  const next = cloneLandmarks(lm);
  const uExtra = [...full.upperLipExtra];
  const lExtra = [...full.lowerLipExtra];
  if (uExtra.length === 0 && lExtra.length === 0) return next;

  const parsed = parseLipAnchorKeyString(selectedKey);
  if (parsed && parsed.kind === 'extra') {
    const partner = findCoincidentOppositeLipAnchor(full, parsed);
    if (parsed.side === 'upper' && parsed.index < uExtra.length) {
      uExtra.splice(parsed.index, 1);
      if (partner && partner.kind === 'extra' && partner.side === 'lower' && partner.index < lExtra.length) {
        lExtra.splice(partner.index, 1);
      } else if (lExtra.length > uExtra.length) {
        lExtra.pop();
      }
    } else if (parsed.side === 'lower' && parsed.index < lExtra.length) {
      lExtra.splice(parsed.index, 1);
      if (partner && partner.kind === 'extra' && partner.side === 'upper' && partner.index < uExtra.length) {
        uExtra.splice(partner.index, 1);
      } else if (uExtra.length > lExtra.length) {
        uExtra.pop();
      }
    }
  } else {
    if (uExtra.length === lExtra.length) {
      uExtra.pop();
      lExtra.pop();
    } else if (uExtra.length > lExtra.length) {
      uExtra.pop();
    } else {
      lExtra.pop();
    }
  }

  if (uExtra.length > 0) next.upperLipExtra = uExtra;
  else delete next.upperLipExtra;

  if (lExtra.length > 0) next.lowerLipExtra = lExtra;
  else delete next.lowerLipExtra;

  clearDerivedInnerLipAnchors(next);
  return next;
}

export function alignLipAnchorsToSingleLine(lm: FaceLandmarks): FaceLandmarks {
  const full = resolveFullLandmarks(lm);
  const next = cloneLandmarks(lm);
  const ml = full.mouthLeft;
  const mr = full.mouthRight;
  const dx = mr.x - ml.x;
  const dy = mr.y - ml.y;
  const mouthW = Math.max(10, Math.hypot(dx, dy));
  const ux = dx / mouthW;
  const uy = dy / mouthW;
  const projU = (p: Point2D) => (p.x - ml.x) * ux + (p.y - ml.y) * uy;

  const uList = [full.upperLipLeft, full.upperLip, full.upperLipRight, ...full.upperLipExtra].sort(
    (a, b) => projU(a) - projU(b)
  );
  const lList = [full.lowerLipLeft, full.lowerLip, full.lowerLipRight, ...full.lowerLipExtra].sort(
    (a, b) => projU(a) - projU(b)
  );

  // Ensure both curves have identical intermediate anchor count (capped so total <= 20)
  const maxPerLip = Math.floor((MAX_LIP_CONTOUR_ANCHORS - 2) / 2); // 9
  const targetN = Math.max(3, Math.min(maxPerLip, Math.max(uList.length, lList.length)));
  while (uList.length < targetN) {
    const refPt = lList[Math.min(lList.length - 1, uList.length)];
    const uVal = projU(refPt);
    uList.push(sampleLipPolylineAtProjU(ml, ux, uy, [ml, ...uList, mr].sort((a, b) => projU(a) - projU(b)), uVal));
    uList.sort((a, b) => projU(a) - projU(b));
  }
  while (lList.length < targetN) {
    const refPt = uList[Math.min(uList.length - 1, lList.length)];
    const uVal = projU(refPt);
    lList.push(sampleLipPolylineAtProjU(ml, ux, uy, [ml, ...lList, mr].sort((a, b) => projU(a) - projU(b)), uVal));
    lList.sort((a, b) => projU(a) - projU(b));
  }
  while (uList.length > targetN) uList.pop();
  while (lList.length > targetN) lList.pop();

  const merged: Point2D[] = [];
  for (let i = 0; i < targetN; i++) {
    merged.push({
      x: Math.max(10, Math.min(990, roundSub((uList[i].x + lList[i].x) * 0.5))),
      y: Math.max(10, Math.min(990, roundSub((uList[i].y + lList[i].y) * 0.5))),
    });
  }

  const midIdx = Math.floor(targetN / 2);
  const leftIdx = targetN >= 5 ? Math.floor(midIdx / 2) : 0;
  const rightIdx = targetN >= 5 ? Math.floor((midIdx + targetN) / 2) : targetN - 1;

  next.upperLipLeft = { ...merged[leftIdx] };
  next.lowerLipLeft = { ...merged[leftIdx] };
  next.upperLip = { ...merged[midIdx] };
  next.lowerLip = { ...merged[midIdx] };
  next.upperLipRight = { ...merged[rightIdx] };
  next.lowerLipRight = { ...merged[rightIdx] };

  const extras: Point2D[] = [];
  for (let i = 0; i < targetN; i++) {
    if (i !== leftIdx && i !== midIdx && i !== rightIdx) {
      extras.push({ ...merged[i] });
    }
  }
  if (extras.length > 0) {
    next.upperLipExtra = extras.map((p) => ({ ...p }));
    next.lowerLipExtra = extras.map((p) => ({ ...p }));
  } else {
    delete next.upperLipExtra;
    delete next.lowerLipExtra;
  }

  clearDerivedInnerLipAnchors(next);
  return next;
}

export function separateCoincidentLipAnchors(
  lm: FaceLandmarks,
  gapPx = 4
): FaceLandmarks {
  const full = resolveFullLandmarks(lm);
  const next = cloneLandmarks(lm);
  const ml = full.mouthLeft;
  const mr = full.mouthRight;
  const dx = mr.x - ml.x;
  const dy = mr.y - ml.y;
  const mouthW = Math.max(10, Math.hypot(dx, dy));
  // Perpendicular downward unit vector relative to mouth chord
  const perpX = -dy / mouthW;
  const perpY = dx / mouthW;
  const halfGap = Math.max(1, gapPx * 0.5);

  const summary = getCoincidentLipPairsSummary(full);
  if (summary.coincidentUpperKeys.size === 0) return next;

  next.upperLipLeft = { ...full.upperLipLeft };
  next.upperLipRight = { ...full.upperLipRight };
  next.lowerLipLeft = { ...full.lowerLipLeft };
  next.lowerLipRight = { ...full.lowerLipRight };
  if (full.upperLipExtra.length > 0) {
    next.upperLipExtra = full.upperLipExtra.map((p) => ({ ...p }));
  }
  if (full.lowerLipExtra.length > 0) {
    next.lowerLipExtra = full.lowerLipExtra.map((p) => ({ ...p }));
  }

  for (const uKey of summary.coincidentUpperKeys) {
    const uRef = parseLipAnchorKeyString(uKey);
    const lRef = summary.pairMap.get(uKey);
    if (!uRef || !lRef) continue;
    const uPt = getLipAnchorPoint(full, uRef);
    const lPt = getLipAnchorPoint(full, lRef);
    if (!uPt || !lPt) continue;
    setLipAnchorPointInPlace(next, uRef, {
      x: uPt.x - perpX * halfGap,
      y: uPt.y - perpY * halfGap,
    });
    setLipAnchorPointInPlace(next, lRef, {
      x: lPt.x + perpX * halfGap,
      y: lPt.y + perpY * halfGap,
    });
  }

  clearDerivedInnerLipAnchors(next);
  return next;
}

export function getHiddenLidAnchorCount(lm: FaceLandmarks, side: 'left' | 'right'): number {
  const h = side === 'left' ? lm.leftHiddenLidExtra : lm.rightHiddenLidExtra;
  return Math.min(MAX_HIDDEN_LID_ANCHORS_PER_EYE, 3 + (h?.length ?? 0));
}

export function getBrowAnchorCount(lm: FaceLandmarks, side: 'left' | 'right'): number {
  const ex = side === 'left' ? lm.leftBrowExtra : lm.rightBrowExtra;
  return Math.min(MAX_BROW_ANCHORS_PER_BROW, 3 + (ex?.length ?? 0));
}

export function insertHiddenLidExtraAnchor(
  lm: FaceLandmarks,
  side: 'left' | 'right',
  clickPt?: Point2D
): FaceLandmarks {
  const full = resolveFullLandmarks(lm);
  const next = cloneLandmarks(lm);
  const field = side === 'left' ? 'leftHiddenLidExtra' : 'rightHiddenLidExtra';
  const extras = [...(next[field] ?? [])];
  if (3 + extras.length >= MAX_HIDDEN_LID_ANCHORS_PER_EYE) return next;

  const hIn = side === 'left' ? full.leftHiddenLidInner : full.rightHiddenLidInner;
  const hMid = side === 'left' ? full.leftHiddenLid : full.rightHiddenLid;
  const hOut = side === 'left' ? full.leftHiddenLidOuter : full.rightHiddenLidOuter;

  let newPt: Point2D;
  if (clickPt) {
    newPt = {
      x: Math.max(10, Math.min(990, roundSub(clickPt.x))),
      y: Math.max(10, Math.min(990, roundSub(clickPt.y))),
    };
  } else {
    const dx = hOut.x - hIn.x;
    const dy = hOut.y - hIn.y;
    const span = Math.max(6, Math.hypot(dx, dy));
    const ux = dx / span;
    const uy = dy / span;
    const proj = (p: Point2D) => (p.x - hIn.x) * ux + (p.y - hIn.y) * uy;
    const chain = [hIn, ...[hMid, ...extras].sort((a, b) => proj(a) - proj(b)), hOut];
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

  extras.push(newPt);
  next[field] = extras;
  if (side === 'left') {
    next.leftHiddenLidInner = next.leftHiddenLidInner ?? { ...hIn };
    next.leftHiddenLid = next.leftHiddenLid ?? { ...hMid };
    next.leftHiddenLidOuter = next.leftHiddenLidOuter ?? { ...hOut };
  } else {
    next.rightHiddenLidInner = next.rightHiddenLidInner ?? { ...hIn };
    next.rightHiddenLid = next.rightHiddenLid ?? { ...hMid };
    next.rightHiddenLidOuter = next.rightHiddenLidOuter ?? { ...hOut };
  }
  return next;
}

export function removeHiddenLidExtraAnchor(
  lm: FaceLandmarks,
  side: 'left' | 'right',
  selectedKey?: string | null
): FaceLandmarks {
  const next = cloneLandmarks(lm);
  const field = side === 'left' ? 'leftHiddenLidExtra' : 'rightHiddenLidExtra';
  const prefix = `${field}:`;
  const extras = [...(next[field] ?? [])];
  if (selectedKey?.startsWith(prefix)) {
    const idx = Number(selectedKey.slice(prefix.length));
    if (Number.isInteger(idx) && idx >= 0 && idx < extras.length) extras.splice(idx, 1);
  } else if (extras.length > 0) {
    extras.pop();
  }
  if (extras.length > 0) next[field] = extras;
  else delete next[field];
  return next;
}

export function insertBrowExtraAnchor(
  lm: FaceLandmarks,
  side: 'left' | 'right',
  clickPt?: Point2D
): FaceLandmarks {
  const full = resolveFullLandmarks(lm);
  const next = cloneLandmarks(lm);
  const field = side === 'left' ? 'leftBrowExtra' : 'rightBrowExtra';
  const extras = [...(next[field] ?? [])];
  if (3 + extras.length >= MAX_BROW_ANCHORS_PER_BROW) return next;

  const bIn = side === 'left' ? full.leftBrowInner : full.rightBrowInner;
  const bPk = side === 'left' ? full.leftBrowPeak : full.rightBrowPeak;
  const bTl = side === 'left' ? full.leftBrowTail : full.rightBrowTail;

  let newPt: Point2D;
  if (clickPt) {
    newPt = {
      x: Math.max(10, Math.min(990, roundSub(clickPt.x))),
      y: Math.max(10, Math.min(990, roundSub(clickPt.y))),
    };
  } else {
    const dx = bTl.x - bIn.x;
    const dy = bTl.y - bIn.y;
    const span = Math.max(6, Math.hypot(dx, dy));
    const ux = dx / span;
    const uy = dy / span;
    const proj = (p: Point2D) => (p.x - bIn.x) * ux + (p.y - bIn.y) * uy;
    const chain = [bIn, bPk, ...extras, bTl].sort((a, b) => proj(a) - proj(b));
    let bestI = 0;
    let bestGap = -1;
    for (let i = 0; i < chain.length - 1; i++) {
      const g = Math.hypot(chain[i + 1].x - chain[i].x, chain[i + 1].y - chain[i].y);
      if (g > bestGap) {
        bestGap = g;
        bestI = i;
      }
    }
    newPt = {
      x: Math.max(10, Math.min(990, roundSub((chain[bestI].x + chain[bestI + 1].x) * 0.5))),
      y: Math.max(10, Math.min(990, roundSub((chain[bestI].y + chain[bestI + 1].y) * 0.5))),
    };
  }

  extras.push(newPt);
  next[field] = extras;
  if (side === 'left') {
    next.leftBrowInner = next.leftBrowInner ?? { ...bIn };
    next.leftBrowPeak = next.leftBrowPeak ?? { ...bPk };
    next.leftBrowTail = next.leftBrowTail ?? { ...bTl };
  } else {
    next.rightBrowInner = next.rightBrowInner ?? { ...bIn };
    next.rightBrowPeak = next.rightBrowPeak ?? { ...bPk };
    next.rightBrowTail = next.rightBrowTail ?? { ...bTl };
  }
  return next;
}

export function removeBrowExtraAnchor(
  lm: FaceLandmarks,
  side: 'left' | 'right',
  selectedKey?: string | null
): FaceLandmarks {
  const next = cloneLandmarks(lm);
  const field = side === 'left' ? 'leftBrowExtra' : 'rightBrowExtra';
  const prefix = `${field}:`;
  const extras = [...(next[field] ?? [])];
  if (selectedKey?.startsWith(prefix)) {
    const idx = Number(selectedKey.slice(prefix.length));
    if (Number.isInteger(idx) && idx >= 0 && idx < extras.length) extras.splice(idx, 1);
  } else if (extras.length > 0) {
    extras.pop();
  }
  if (extras.length > 0) next[field] = extras;
  else delete next[field];
  return next;
}

export function deriveHairAnchors(lm: FaceLandmarks) {
  const leftEye = lm.leftEye ?? { x: 385, y: 405 };
  const rightEye = lm.rightEye ?? { x: 615, y: 405 };
  const chin = lm.chinBottom ?? { x: 500, y: 765 };
  const midX = (leftEye.x + rightEye.x) * 0.5;
  const eyeY = Math.min(leftEye.y, rightEye.y);
  const faceH = Math.max(80, Math.abs(chin.y - eyeY));
  const headTopY = Math.max(10, eyeY - faceH * 0.72);
  const leftOuterX = Math.max(15, leftEye.x - faceH * 0.42);
  const rightOuterX = Math.min(985, rightEye.x + faceH * 0.42);

  return {
    hairTop: lm.hairTop ? { ...lm.hairTop } : { x: roundSub(midX), y: roundSub(headTopY) },
    hairLeft: lm.hairLeft ? { ...lm.hairLeft } : { x: roundSub(leftOuterX), y: roundSub(eyeY - faceH * 0.28) },
    hairRight: lm.hairRight ? { ...lm.hairRight } : { x: roundSub(rightOuterX), y: roundSub(eyeY - faceH * 0.28) },
    hairBangLeft: lm.hairBangLeft ? { ...lm.hairBangLeft } : { x: roundSub(leftEye.x - 15), y: roundSub(eyeY - faceH * 0.42) },
    hairBangCenter: lm.hairBangCenter ? { ...lm.hairBangCenter } : { x: roundSub(midX), y: roundSub(eyeY - faceH * 0.48) },
    hairBangRight: lm.hairBangRight ? { ...lm.hairBangRight } : { x: roundSub(rightEye.x + 15), y: roundSub(eyeY - faceH * 0.42) },
    hairTipLeft: lm.hairTipLeft ? { ...lm.hairTipLeft } : { x: roundSub(leftOuterX - 10), y: roundSub(chin.y - faceH * 0.1) },
    hairTipRight: lm.hairTipRight ? { ...lm.hairTipRight } : { x: roundSub(rightOuterX + 10), y: roundSub(chin.y - faceH * 0.1) },
    hairExtra: sanitizeExtraPointArray(lm.hairExtra, MAX_HAIR_EXTRA),
    hairContourActive: Boolean(lm.hairContourActive || (lm.hairExtra && lm.hairExtra.length > 0)),
    hairSwayIntensity: typeof lm.hairSwayIntensity === 'number' ? Math.max(0, Math.min(1.5, lm.hairSwayIntensity)) : 0.45,
  };
}

export function getHairAnchorCount(lm: FaceLandmarks): number {
  const ex = lm.hairExtra;
  return Math.min(MAX_HAIR_EXTRA + 8, 8 + (ex?.length ?? 0));
}

export function insertHairExtraAnchor(lm: FaceLandmarks, clickPt?: Point2D): FaceLandmarks {
  const full = deriveHairAnchors(lm);
  const next = cloneLandmarks(lm);
  const extras = [...(next.hairExtra ?? [])];
  if (extras.length >= MAX_HAIR_EXTRA) return next;

  const chain = [full.hairTipLeft, full.hairLeft, full.hairTop, full.hairRight, full.hairTipRight];
  let newPt: Point2D;
  if (clickPt) {
    newPt = {
      x: Math.max(10, Math.min(990, roundSub(clickPt.x))),
      y: Math.max(10, Math.min(990, roundSub(clickPt.y))),
    };
  } else {
    let bestI = 0;
    let bestGap = -1;
    for (let i = 0; i < chain.length - 1; i++) {
      const g = Math.hypot(chain[i + 1].x - chain[i].x, chain[i + 1].y - chain[i].y);
      if (g > bestGap) {
        bestGap = g;
        bestI = i;
      }
    }
    newPt = {
      x: Math.max(10, Math.min(990, roundSub((chain[bestI].x + chain[bestI + 1].x) * 0.5))),
      y: Math.max(10, Math.min(990, roundSub((chain[bestI].y + chain[bestI + 1].y) * 0.5))),
    };
  }
  extras.push(newPt);
  next.hairExtra = extras;
  next.hairContourActive = true;
  next.hairTop = next.hairTop ?? full.hairTop;
  next.hairLeft = next.hairLeft ?? full.hairLeft;
  next.hairRight = next.hairRight ?? full.hairRight;
  next.hairTipLeft = next.hairTipLeft ?? full.hairTipLeft;
  next.hairTipRight = next.hairTipRight ?? full.hairTipRight;
  return next;
}

export function removeHairExtraAnchor(lm: FaceLandmarks, selectedKey?: string | null): FaceLandmarks {
  const next = cloneLandmarks(lm);
  const prefix = 'hairExtra:';
  const extras = [...(next.hairExtra ?? [])];
  if (selectedKey?.startsWith(prefix)) {
    const idx = Number(selectedKey.slice(prefix.length));
    if (Number.isInteger(idx) && idx >= 0 && idx < extras.length) extras.splice(idx, 1);
  } else if (extras.length > 0) {
    extras.pop();
  }
  if (extras.length > 0) {
    next.hairExtra = extras;
  } else {
    delete next.hairExtra;
  }
  return next;
}

export function resetHairAnchors(lm: FaceLandmarks): FaceLandmarks {
  const next = cloneLandmarks(lm);
  delete next.hairTop;
  delete next.hairLeft;
  delete next.hairRight;
  delete next.hairBangLeft;
  delete next.hairBangCenter;
  delete next.hairBangRight;
  delete next.hairTipLeft;
  delete next.hairTipRight;
  delete next.hairExtra;
  delete next.hairContourActive;
  delete next.hairSwayIntensity;
  return next;
}

export function deriveFaceContourAnchors(lm: FaceLandmarks): {
  faceTop: Point2D;
  faceTempleLeft: Point2D;
  faceTempleRight: Point2D;
  faceCheekLeft: Point2D;
  faceCheekRight: Point2D;
  faceExtra: Point2D[];
  faceContourActive: boolean;
  faceFeatherScale: number;
  faceRigidMargin: number;
} {
  const leftEye = lm.leftEye ?? { x: 385, y: 405 };
  const rightEye = lm.rightEye ?? { x: 615, y: 405 };
  const chin = lm.chinBottom ?? { x: 500, y: 765 };
  const chinSub = deriveChinSubAnchors(lm);
  const eyeMidX = (leftEye.x + rightEye.x) * 0.5;
  const eyeMidY = (leftEye.y + rightEye.y) * 0.5;
  const eyeDx = rightEye.x - leftEye.x;
  const eyeDy = rightEye.y - leftEye.y;
  const eyeSpan = Math.max(40, Math.hypot(eyeDx, eyeDy));
  const faceH = Math.max(80, Math.hypot(chin.x - eyeMidX, chin.y - eyeMidY));
  const ux = eyeDx / eyeSpan;
  const uy = eyeDy / eyeSpan;
  // Unit downward vector perpendicular to eye line
  const downX = -uy;
  const downY = ux;

  const browTopY = Math.min(
    lm.leftBrow?.y ?? lm.leftBrowPeak?.y ?? eyeMidY - faceH * 0.25,
    lm.rightBrow?.y ?? lm.rightBrowPeak?.y ?? eyeMidY - faceH * 0.25
  );
  const foreheadUp = Math.max(faceH * 0.62, (eyeMidY - browTopY) * 2.15 + faceH * 0.16);

  const halfTemple = Math.max(eyeSpan * 0.92, faceH * 0.54);
  const halfCheek = Math.max(
    eyeSpan * 0.96,
    faceH * 0.56,
    Math.hypot(chinSub.chinJawLeft.x - eyeMidX, chinSub.chinJawLeft.y - (eyeMidY + faceH * 0.35)) * 1.04
  );

  const jawLeftProjU = (chinSub.chinJawLeft.x - eyeMidX) * ux + (chinSub.chinJawLeft.y - eyeMidY) * uy;
  const jawRightProjU = (chinSub.chinJawRight.x - eyeMidX) * ux + (chinSub.chinJawRight.y - eyeMidY) * uy;
  const leftCheekLat = Math.max(halfCheek, -jawLeftProjU + 10);
  const rightCheekLat = Math.max(halfCheek, jawRightProjU + 10);

  return {
    faceTop: isValidPoint(lm.faceTop)
      ? { ...lm.faceTop }
      : {
          x: roundSub(eyeMidX - downX * foreheadUp),
          y: roundSub(eyeMidY - downY * foreheadUp),
        },
    faceTempleLeft: isValidPoint(lm.faceTempleLeft)
      ? { ...lm.faceTempleLeft }
      : {
          x: roundSub(eyeMidX - ux * halfTemple - downX * faceH * 0.24),
          y: roundSub(eyeMidY - uy * halfTemple - downY * faceH * 0.24),
        },
    faceTempleRight: isValidPoint(lm.faceTempleRight)
      ? { ...lm.faceTempleRight }
      : {
          x: roundSub(eyeMidX + ux * halfTemple - downX * faceH * 0.24),
          y: roundSub(eyeMidY + uy * halfTemple - downY * faceH * 0.24),
        },
    faceCheekLeft: isValidPoint(lm.faceCheekLeft)
      ? { ...lm.faceCheekLeft }
      : {
          x: roundSub(eyeMidX - ux * leftCheekLat + downX * faceH * 0.24),
          y: roundSub(eyeMidY - uy * leftCheekLat + downY * faceH * 0.24),
        },
    faceCheekRight: isValidPoint(lm.faceCheekRight)
      ? { ...lm.faceCheekRight }
      : {
          x: roundSub(eyeMidX + ux * rightCheekLat + downX * faceH * 0.24),
          y: roundSub(eyeMidY + uy * rightCheekLat + downY * faceH * 0.24),
        },
    faceExtra: sanitizeExtraPointArray(lm.faceExtra, MAX_FACE_EXTRA),
    faceContourActive: Boolean(
      lm.faceContourActive ||
      isValidPoint(lm.faceTop) ||
      isValidPoint(lm.faceTempleLeft) ||
      isValidPoint(lm.faceTempleRight) ||
      isValidPoint(lm.faceCheekLeft) ||
      isValidPoint(lm.faceCheekRight) ||
      (lm.faceExtra && lm.faceExtra.length > 0)
    ),
    faceFeatherScale:
      typeof lm.faceFeatherScale === 'number' && Number.isFinite(lm.faceFeatherScale)
        ? Math.max(0.4, Math.min(2.2, Math.round(lm.faceFeatherScale * 100) / 100))
        : 1.0,
    faceRigidMargin:
      typeof lm.faceRigidMargin === 'number' && Number.isFinite(lm.faceRigidMargin)
        ? Math.max(0, Math.min(60, Math.round(lm.faceRigidMargin * 100) / 100))
        : 8,
  };
}

export function getFaceContourOrderedPoints(
  lm: FaceLandmarks
): Array<{ key: string; pt: Point2D }> {
  const faceSub = deriveFaceContourAnchors(lm);
  const chinSub = deriveChinSubAnchors(lm);
  const pts: Array<{ key: string; pt: Point2D }> = [
    { key: 'faceTop', pt: faceSub.faceTop },
    { key: 'faceTempleRight', pt: faceSub.faceTempleRight },
    { key: 'faceCheekRight', pt: faceSub.faceCheekRight },
    { key: 'chinJawRight', pt: chinSub.chinJawRight },
    { key: 'chinRight', pt: chinSub.chinRight },
    { key: 'chinBottom', pt: { ...lm.chinBottom } },
    { key: 'chinLeft', pt: chinSub.chinLeft },
    { key: 'chinJawLeft', pt: chinSub.chinJawLeft },
    { key: 'faceCheekLeft', pt: faceSub.faceCheekLeft },
    { key: 'faceTempleLeft', pt: faceSub.faceTempleLeft },
    ...faceSub.faceExtra.map((pt, idx) => ({ key: `faceExtra:${idx}`, pt })),
  ];
  const baseCount = 10;
  let cx = 0;
  let cy = 0;
  for (let i = 0; i < baseCount; i++) {
    cx += pts[i].pt.x;
    cy += pts[i].pt.y;
  }
  cx /= baseCount;
  cy /= baseCount;
  pts.sort((a, b) => Math.atan2(a.pt.y - cy, a.pt.x - cx) - Math.atan2(b.pt.y - cy, b.pt.x - cx));
  return pts;
}

export function insertFaceExtraAnchor(lm: FaceLandmarks, clickPt?: Point2D): FaceLandmarks {
  const full = deriveFaceContourAnchors(lm);
  const next = cloneLandmarks(lm);
  const extras = [...(next.faceExtra ?? [])];
  if (extras.length >= MAX_FACE_EXTRA) return next;

  let newPt: Point2D;
  if (clickPt) {
    newPt = {
      x: Math.max(10, Math.min(990, roundSub(clickPt.x))),
      y: Math.max(10, Math.min(990, roundSub(clickPt.y))),
    };
  } else {
    const ordered = getFaceContourOrderedPoints(lm);
    let bestI = 0;
    let bestGap = -1;
    for (let i = 0; i < ordered.length; i++) {
      const a = ordered[i].pt;
      const b = ordered[(i + 1) % ordered.length].pt;
      const g = Math.hypot(b.x - a.x, b.y - a.y);
      if (g > bestGap) {
        bestGap = g;
        bestI = i;
      }
    }
    const a = ordered[bestI].pt;
    const b = ordered[(bestI + 1) % ordered.length].pt;
    newPt = {
      x: Math.max(10, Math.min(990, roundSub((a.x + b.x) * 0.5))),
      y: Math.max(10, Math.min(990, roundSub((a.y + b.y) * 0.5))),
    };
  }

  extras.push(newPt);
  next.faceExtra = extras;
  next.faceContourActive = true;
  next.faceTop = next.faceTop ?? full.faceTop;
  next.faceTempleLeft = next.faceTempleLeft ?? full.faceTempleLeft;
  next.faceTempleRight = next.faceTempleRight ?? full.faceTempleRight;
  next.faceCheekLeft = next.faceCheekLeft ?? full.faceCheekLeft;
  next.faceCheekRight = next.faceCheekRight ?? full.faceCheekRight;
  return next;
}

export function removeFaceExtraAnchor(lm: FaceLandmarks, selectedKey?: string | null): FaceLandmarks {
  const next = cloneLandmarks(lm);
  const prefix = 'faceExtra:';
  const extras = [...(next.faceExtra ?? [])];
  if (selectedKey?.startsWith(prefix)) {
    const idx = Number(selectedKey.slice(prefix.length));
    if (Number.isInteger(idx) && idx >= 0 && idx < extras.length) extras.splice(idx, 1);
  } else if (extras.length > 0) {
    extras.pop();
  }
  if (extras.length > 0) {
    next.faceExtra = extras;
  } else {
    delete next.faceExtra;
  }
  return next;
}

export function resetFaceContourAnchors(lm: FaceLandmarks): FaceLandmarks {
  const next = cloneLandmarks(lm);
  delete next.faceTop;
  delete next.faceTempleLeft;
  delete next.faceTempleRight;
  delete next.faceCheekLeft;
  delete next.faceCheekRight;
  delete next.faceExtra;
  delete next.faceContourActive;
  delete next.faceFeatherScale;
  delete next.faceRigidMargin;
  return next;
}

export function insertMultipleAnchorsBetweenPoints(
  lm: FaceLandmarks,
  keyA: string,
  keyB: string,
  count: number
): { next: FaceLandmarks; insertedKeys: string[] } {
  const full = resolveFullLandmarks(lm);
  const next = cloneLandmarks(lm);
  const group = resolveSharedContourGroup(lm, keyA, keyB);
  const maxAvail = getContourMaxInsertable(lm, keyA, keyB);
  const n = Math.max(0, Math.min(8, Math.floor(count), maxAvail));
  if (!group || n <= 0) {
    return { next, insertedKeys: [] };
  }
  const ptA = resolveContourPointByKey(full, keyA);
  const ptB = resolveContourPointByKey(full, keyB);
  if (!ptA || !ptB) {
    return { next, insertedKeys: [] };
  }

  const pts: Point2D[] = [];
  for (let i = 1; i <= n; i++) {
    const t = i / (n + 1);
    pts.push({
      x: Math.max(10, Math.min(990, roundSub(ptA.x + (ptB.x - ptA.x) * t))),
      y: Math.max(10, Math.min(990, roundSub(ptA.y + (ptB.y - ptA.y) * t))),
    });
  }

  const insertedKeys: string[] = [];

  if (group === 'lip-upper' || group === 'lip-lower') {
    next.upperLipLeft = { ...full.upperLipLeft };
    next.upperLipRight = { ...full.upperLipRight };
    next.lowerLipLeft = { ...full.lowerLipLeft };
    next.lowerLipRight = { ...full.lowerLipRight };
    const uExtra = [...full.upperLipExtra];
    const lExtra = [...full.lowerLipExtra];
    const ml = full.mouthLeft;
    const mr = full.mouthRight;
    const dx = mr.x - ml.x;
    const dy = mr.y - ml.y;
    const mouthW = Math.max(10, Math.hypot(dx, dy));
    const ux = dx / mouthW;
    const uy = dy / mouthW;
    const projU = (p: Point2D) => (p.x - ml.x) * ux + (p.y - ml.y) * uy;

    const summary = getCoincidentLipPairsSummary(full);
    const isCoincidentMode =
      (summary.coincidentUpperKeys.has(keyA) && summary.coincidentUpperKeys.has(keyB)) ||
      ((keyA === 'mouthLeft' || keyA === 'mouthRight' || summary.coincidentUpperKeys.has(keyA)) &&
        (keyB === 'mouthLeft' || keyB === 'mouthRight' || summary.coincidentUpperKeys.has(keyB)) &&
        summary.coincidentUpperKeys.size >= 3);

    if (isCoincidentMode) {
      for (const p of pts) {
        uExtra.push({ ...p });
        lExtra.push({ ...p });
      }
      uExtra.sort((a, b) => projU(a) - projU(b));
      lExtra.sort((a, b) => projU(a) - projU(b));
      next.upperLipExtra = uExtra;
      next.lowerLipExtra = lExtra;
      for (const p of pts) {
        const idx = uExtra.findIndex((item) => item.x === p.x && item.y === p.y);
        if (idx >= 0) insertedKeys.push(`upperLipExtra:${idx}`);
      }
    } else if (group === 'lip-upper') {
      for (const p of pts) uExtra.push({ ...p });
      uExtra.sort((a, b) => projU(a) - projU(b));
      next.upperLipExtra = uExtra;
      if (lExtra.length > 0) next.lowerLipExtra = lExtra;
      for (const p of pts) {
        const idx = uExtra.findIndex((item) => item.x === p.x && item.y === p.y);
        if (idx >= 0) insertedKeys.push(`upperLipExtra:${idx}`);
      }
    } else {
      for (const p of pts) lExtra.push({ ...p });
      lExtra.sort((a, b) => projU(a) - projU(b));
      next.lowerLipExtra = lExtra;
      if (uExtra.length > 0) next.upperLipExtra = uExtra;
      for (const p of pts) {
        const idx = lExtra.findIndex((item) => item.x === p.x && item.y === p.y);
        if (idx >= 0) insertedKeys.push(`lowerLipExtra:${idx}`);
      }
    }
    clearDerivedInnerLipAnchors(next);
    return { next, insertedKeys };
  }

  if (group === 'left-eye-upper' || group === 'left-eye-lower') {
    next.leftEyeContourActive = true;
    next.leftEyeInner = { ...full.leftEyeInner };
    next.leftEyeOuter = { ...full.leftEyeOuter };
    next.leftEyeTop = { ...full.leftEyeTop };
    next.leftEyeBottom = { ...full.leftEyeBottom };
    next.leftUpperLidQ1 = { ...full.leftUpperLidQ1 };
    next.leftUpperLidQ2 = { ...full.leftUpperLidQ2 };
    next.leftLowerLidQ1 = { ...full.leftLowerLidQ1 };
    next.leftLowerLidQ2 = { ...full.leftLowerLidQ2 };
    const field = group === 'left-eye-upper' ? 'leftUpperLidExtra' : 'leftLowerLidExtra';
    const arr = [...(next[field] ?? [])];
    const startIdx = arr.length;
    for (let i = 0; i < pts.length; i++) {
      arr.push(pts[i]);
      insertedKeys.push(`${field}:${startIdx + i}`);
    }
    next[field] = arr;
    return { next, insertedKeys };
  }

  if (group === 'left-hidden-lid' || group === 'right-hidden-lid') {
    if (group === 'left-hidden-lid') {
      next.leftHiddenLidInner = next.leftHiddenLidInner ?? { ...full.leftHiddenLidInner };
      next.leftHiddenLid = next.leftHiddenLid ?? { ...full.leftHiddenLid };
      next.leftHiddenLidOuter = next.leftHiddenLidOuter ?? { ...full.leftHiddenLidOuter };
    } else {
      next.rightHiddenLidInner = next.rightHiddenLidInner ?? { ...full.rightHiddenLidInner };
      next.rightHiddenLid = next.rightHiddenLid ?? { ...full.rightHiddenLid };
      next.rightHiddenLidOuter = next.rightHiddenLidOuter ?? { ...full.rightHiddenLidOuter };
    }
    const field = group === 'left-hidden-lid' ? 'leftHiddenLidExtra' : 'rightHiddenLidExtra';
    const arr = [...(next[field] ?? [])];
    const startIdx = arr.length;
    for (let i = 0; i < pts.length; i++) {
      arr.push(pts[i]);
      insertedKeys.push(`${field}:${startIdx + i}`);
    }
    next[field] = arr;
    return { next, insertedKeys };
  }

  if (group === 'right-eye-upper' || group === 'right-eye-lower') {
    next.rightEyeContourActive = true;
    next.rightEyeInner = { ...full.rightEyeInner };
    next.rightEyeOuter = { ...full.rightEyeOuter };
    next.rightEyeTop = { ...full.rightEyeTop };
    next.rightEyeBottom = { ...full.rightEyeBottom };
    next.rightUpperLidQ1 = { ...full.rightUpperLidQ1 };
    next.rightUpperLidQ2 = { ...full.rightUpperLidQ2 };
    next.rightLowerLidQ1 = { ...full.rightLowerLidQ1 };
    next.rightLowerLidQ2 = { ...full.rightLowerLidQ2 };
    const field = group === 'right-eye-upper' ? 'rightUpperLidExtra' : 'rightLowerLidExtra';
    const arr = [...(next[field] ?? [])];
    const startIdx = arr.length;
    for (let i = 0; i < pts.length; i++) {
      arr.push(pts[i]);
      insertedKeys.push(`${field}:${startIdx + i}`);
    }
    next[field] = arr;
    return { next, insertedKeys };
  }

  if (group === 'left-brow' || group === 'right-brow') {
    if (group === 'left-brow') {
      next.leftBrowInner = next.leftBrowInner ?? { ...full.leftBrowInner };
      next.leftBrowPeak = next.leftBrowPeak ?? { ...full.leftBrowPeak };
      next.leftBrowTail = next.leftBrowTail ?? { ...full.leftBrowTail };
    } else {
      next.rightBrowInner = next.rightBrowInner ?? { ...full.rightBrowInner };
      next.rightBrowPeak = next.rightBrowPeak ?? { ...full.rightBrowPeak };
      next.rightBrowTail = next.rightBrowTail ?? { ...full.rightBrowTail };
    }
    const field = group === 'left-brow' ? 'leftBrowExtra' : 'rightBrowExtra';
    const arr = [...(next[field] ?? [])];
    const startIdx = arr.length;
    for (let i = 0; i < pts.length; i++) {
      arr.push(pts[i]);
      insertedKeys.push(`${field}:${startIdx + i}`);
    }
    next[field] = arr;
    return { next, insertedKeys };
  }

  if (group === 'face') {
    const arr = [...(next.faceExtra ?? [])];
    const startIdx = arr.length;
    for (let i = 0; i < pts.length; i++) {
      arr.push(pts[i]);
      insertedKeys.push(`faceExtra:${startIdx + i}`);
    }
    next.faceExtra = arr;
    next.faceContourActive = true;
    next.faceTop = next.faceTop ?? { ...full.faceTop };
    next.faceTempleLeft = next.faceTempleLeft ?? { ...full.faceTempleLeft };
    next.faceTempleRight = next.faceTempleRight ?? { ...full.faceTempleRight };
    next.faceCheekLeft = next.faceCheekLeft ?? { ...full.faceCheekLeft };
    next.faceCheekRight = next.faceCheekRight ?? { ...full.faceCheekRight };
    return { next, insertedKeys };
  }

  // Hair group
  const arr = [...(next.hairExtra ?? [])];
  const startIdx = arr.length;
  for (let i = 0; i < pts.length; i++) {
    arr.push(pts[i]);
    insertedKeys.push(`hairExtra:${startIdx + i}`);
  }
  next.hairExtra = arr;
  next.hairContourActive = true;
  next.hairTop = next.hairTop ?? { ...full.hairTop };
  next.hairLeft = next.hairLeft ?? { ...full.hairLeft };
  next.hairRight = next.hairRight ?? { ...full.hairRight };
  next.hairTipLeft = next.hairTipLeft ?? { ...full.hairTipLeft };
  next.hairTipRight = next.hairTipRight ?? { ...full.hairTipRight };
  return { next, insertedKeys };
}
