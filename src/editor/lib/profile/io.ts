// Split from avatarProfile.ts (behaviour-preserving modularization): io responsibility.
import { AVATAR_PROFILE_SCHEMA, CONTOUR_FLAG_KEYS, EXTRA_CONTOUR_POINT_KEYS, LANDMARK_POINT_KEYS, VALID_BACKDROP_MODES, VALID_BODY_MOTION_MODES, VALID_EXPRESSIONS, VALID_LANGUAGES, VALID_MOUTH_STYLES, VALID_SUBJECT_TYPES, VALID_SUBTITLE_STYLES, VALID_VFX_MODES, VALID_VOICES, clampOpt, clampVoiceTimbre, isPt, roundNum, sanitizeExtraPointArray, stripNestedLandmarkConfigs } from './core';
import { AvatarCoordSpace, AvatarProfileBuildInput, AvatarProfileJson, ParseAvatarProfileResult, PortraitCropGeometry, SubtitleStyleOption } from './types';
import { AvatarExpression, AvatarVfxMode, BackdropMode, BodyMotionMode, BodyRigState, DefaultLanguage, DentalArchConfig, EmotionOcularConfigMap, FaceLandmarks, GlassesFrameConfig, MouthStyle, Point2D, RigAnimationClip, SubjectType, VoiceOption } from '../../../core/types';
import { MAX_BROW_ANCHORS_PER_BROW, MAX_EYE_CONTOUR_ANCHORS_PER_EYE, MAX_LIP_CONTOUR_ANCHORS, clampEyeCustomConfig, clampEyeIrisScale, clampEyeMotionConfig, clampEyeNormalizedRadius, clampEyebrowConfig, clampGlassesConfig, clampMouthExpressiveConfig, clampMouthPerspectiveConfig, clampThroatConfig, cloneLandmarks, DEFAULT_SPEECH_SKIN_CONFIG, deriveThroatAnchor, estimateMouthPerspectiveFromLandmarks, getEyeMotionConfig, getEyebrowConfig, getGlassesConfig, getMouthPerspectiveConfig, getThroatConfig, isValidLandmarks, sanitizeLipExtraPoints } from '../../../core/anchorStorage';
import { normalizeDetectedBodyRig, remapBodyRigFromFullImage } from '../../../player/api/bodyRigEngine';
import { clampDentalArchConfig } from '../../../core/dentalConfig';
import { parseEmotionOcularImportJson } from '../../../player/api/ocularExpression';
import { sanitizeLayerPackage } from '../personLayering';

export function buildAvatarProfileJson(
  input: AvatarProfileBuildInput,
  options?: { stripLargeBlobs?: boolean }
): AvatarProfileJson {
  const stripLarge = Boolean(options?.stripLargeBlobs);
  const clonedLm = cloneLandmarks(input.landmarks);
  const pureLandmarks = stripNestedLandmarkConfigs(clonedLm);
  if (!pureLandmarks.throat) {
    const derivedThroat = deriveThroatAnchor(clonedLm);
    pureLandmarks.throat = {
      x: roundNum(Math.max(0, Math.min(1000, derivedThroat.x)), 2),
      y: roundNum(Math.max(0, Math.min(1000, derivedThroat.y)), 2),
    };
  }
  const glassesRaw = getGlassesConfig(clonedLm);
  const glassesConfig: GlassesFrameConfig = stripLarge
    ? {
        ...glassesRaw,
        paintedMaskDataUrl: undefined,
      }
    : glassesRaw;

  let bodyRigOut = input.bodyRig;
  if (stripLarge && input.bodyRig) {
    bodyRigOut = {
      ...input.bodyRig,
      anchors: {
        ...input.bodyRig.anchors,
        leftArm: {
          ...input.bodyRig.anchors.leftArm,
          handKeypoints: undefined,
        },
        rightArm: {
          ...input.bodyRig.anchors.rightArm,
          handKeypoints: undefined,
        },
      },
      ...(input.bodyRig.layerPackage ? {
        layerPackage: {
          ...input.bodyRig.layerPackage,
          backgroundFillDataUrl: undefined,
          layers: input.bodyRig.layerPackage.layers.map((l) => ({ ...l, maskDataUrl: undefined })),
        },
      } : {}),
    };
  }

  return {
    $schema: AVATAR_PROFILE_SCHEMA,
    version: 2,
    name: input.name.trim() || `${input.speciesOrLabel || 'Portrait'} Avatar`,
    exportedAt: new Date().toISOString(),
    ...(input.presetId ? { presetId: input.presetId } : {}),
    identity: {
      subjectType: input.subjectType,
      speciesOrLabel: input.speciesOrLabel,
      mouthStyle: input.mouthStyle,
    },
    landmarks: pureLandmarks,
    lipSync: {
      sensitivity: roundNum(input.sensitivity, 2),
      verticalSensitivity: roundNum(input.verticalSensitivity ?? 1.0, 2),
      horizontalSensitivity: roundNum(input.horizontalSensitivity ?? 1.0, 2),
      smoothing: roundNum(input.smoothing, 2),
      mouthResponse: roundNum(input.mouthResponse, 2),
      mouthDamping: roundNum(input.mouthDamping, 2),
      visualLeadFrames: roundNum(input.visualLeadFrames, 2),
      teethBalance: roundNum(input.teethBalance, 2),
      teethGap: roundNum(input.teethGap, 2),
    },
    oral: {
      dentalConfig: clampDentalArchConfig(input.dentalConfig, input.mouthStyle),
      mouthExpressiveConfig: clampMouthExpressiveConfig(input.mouthExpressiveConfig),
      mouthPerspective: getMouthPerspectiveConfig(clonedLm),
      throatConfig: getThroatConfig(clonedLm),
    },
    eyesAndBrows: {
      leftEyeRadius: clampEyeNormalizedRadius(clonedLm.leftEyeRadius),
      rightEyeRadius: clampEyeNormalizedRadius(clonedLm.rightEyeRadius),
      leftIrisScale: clampEyeIrisScale(clonedLm.leftIrisScale),
      rightIrisScale: clampEyeIrisScale(clonedLm.rightIrisScale),
      syncBothEyes: clonedLm.syncBothEyes !== false,
      eyebrowRaise: roundNum(input.eyebrowRaise, 2),
      browLidCoupling: roundNum(input.browLidCoupling, 2),
      ...(clonedLm.leftEyeConfig ? { leftEyeConfig: clampEyeCustomConfig(clonedLm.leftEyeConfig) } : {}),
      ...(clonedLm.rightEyeConfig ? { rightEyeConfig: clampEyeCustomConfig(clonedLm.rightEyeConfig) } : {}),
      eyebrowConfig: getEyebrowConfig(clonedLm),
      eyeMotionConfig: getEyeMotionConfig(clonedLm),
      glassesConfig,
    },
    expression: {
      autoExpression: input.autoExpression,
      defaultExpression: input.avatarExpression,
      emotionIntensity: roundNum(input.avatarEmotionIntensity, 2),
      emotionTransitionMs: Math.round(input.emotionTransitionMs),
      vfxMode: input.vfxMode,
      emotionOcularMap: input.emotionOcularMap,
    },
    voice: {
      defaultLanguage: input.defaultLanguage,
      ttsVoice: input.ttsVoice,
      ttsStyle: input.ttsStyle,
      browserPitch: roundNum(input.browserPitch, 2),
      browserRate: roundNum(input.browserRate, 2),
      voiceTimbre: { ...input.voiceTimbre },
    },
    stageAndBody: {
      avatarScale: roundNum(input.avatarScale, 2),
      avatarOffsetY: roundNum(input.avatarOffsetY, 1),
      backdropMode: input.backdropMode,
      heartbeatEnabled: input.heartbeatEnabled,
      heartbeatBpm: Math.round(input.heartbeatBpm),
      gesturesEnabled: input.gesturesEnabled,
      gestureIntensity: roundNum(input.gestureIntensity, 2),
      bodyMotionEnabled: input.bodyMotionEnabled,
      bodyMotionMode: input.bodyMotionMode,
      bodyMotionIntensity: roundNum(input.bodyMotionIntensity, 2),
      subtitlesEnabled: input.subtitlesEnabled,
      subtitleStyle: input.subtitleStyle,
      ...(bodyRigOut ? { bodyRig: bodyRigOut } : {}),
      ...(input.animations && input.animations.length > 0 ? { animations: input.animations } : {}),
      ...(input.activeAnimationId ? { activeAnimationId: input.activeAnimationId } : {}),
    },
  };
}

export function extractBalancedJson(raw: string): string {
  const trimmed = raw.trim();
  // Strip ```json ... ``` or ``` ... ``` fences
  const fenceMatch = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenceMatch && fenceMatch[1]) {
    return fenceMatch[1].trim();
  }
  const firstBrace = trimmed.indexOf('{');
  const lastBrace = trimmed.lastIndexOf('}');
  if (firstBrace >= 0 && lastBrace > firstBrace) {
    return trimmed.slice(firstBrace, lastBrace + 1);
  }
  return trimmed;
}

function normalizeCandidateLandmarks(
  rawLm: Record<string, unknown>,
  warnings: string[]
): FaceLandmarks | null {
  const work: Record<string, unknown> = { ...rawLm };

  // Detect 0..1 normalized coordinates emitted by some external Vision AIs and convert to 0..1000
  const coreKeys = ['leftEye', 'rightEye', 'mouthLeft', 'mouthRight', 'upperLip', 'lowerLip'] as const;
  const presentCore = coreKeys.map((k) => work[k]).filter(isPt);
  if (
    presentCore.length >= 4 &&
    presentCore.every((p) => p.x >= 0 && p.x <= 1.2 && p.y >= 0 && p.y <= 1.2)
  ) {
    for (const key of LANDMARK_POINT_KEYS) {
      const val = work[key];
      if (isPt(val)) {
        work[key] = {
          x: roundNum(val.x * 1000, 2),
          y: roundNum(val.y * 1000, 2),
        };
      }
    }
    for (const arrKey of EXTRA_CONTOUR_POINT_KEYS) {
      if (Array.isArray(work[arrKey])) {
        work[arrKey] = work[arrKey]
          .filter(isPt)
          .map((p) => ({ x: roundNum(p.x * 1000, 2), y: roundNum(p.y * 1000, 2) }));
      }
    }
    warnings.push('已自动将 0..1 归一化坐标转换为 0..1000 锚点坐标系');
  }

  // Synthesize chinBottom if an external AI omitted it
  if (
    !isPt(work.chinBottom) &&
    isPt(work.leftEye) &&
    isPt(work.rightEye) &&
    isPt(work.lowerLip) &&
    isPt(work.mouthLeft) &&
    isPt(work.mouthRight)
  ) {
    const eyeDist = Math.max(40, Math.hypot(work.rightEye.x - work.leftEye.x, work.rightEye.y - work.leftEye.y));
    const midX = (work.mouthLeft.x + work.mouthRight.x) * 0.5;
    work.chinBottom = {
      x: roundNum(midX, 2),
      y: roundNum(Math.min(990, work.lowerLip.y + eyeDist * 0.58), 2),
    };
    warnings.push('AI 输出未包含 chinBottom，已按眼距自动推算下巴位置');
  }

  if (!isValidLandmarks(work)) {
    return null;
  }

  // Clamp every valid point inside 0..1000
  const workMut = work as Record<string, unknown>;
  for (const key of LANDMARK_POINT_KEYS) {
    const val = workMut[key];
    if (isPt(val)) {
      workMut[key] = {
        x: roundNum(Math.max(0, Math.min(1000, val.x)), 2),
        y: roundNum(Math.max(0, Math.min(1000, val.y)), 2),
      };
    }
  }
  const maxExtras = MAX_LIP_CONTOUR_ANCHORS - 8;
  const uExtra = sanitizeLipExtraPoints(workMut.upperLipExtra, maxExtras);
  const lExtra = sanitizeLipExtraPoints(workMut.lowerLipExtra, Math.max(0, maxExtras - uExtra.length));
  if (uExtra.length > 0) workMut.upperLipExtra = uExtra;
  else delete workMut.upperLipExtra;
  if (lExtra.length > 0) workMut.lowerLipExtra = lExtra;
  else delete workMut.lowerLipExtra;

  const maxEyeExtras = MAX_EYE_CONTOUR_ANCHORS_PER_EYE - 8;
  const lUpperEyeEx = sanitizeExtraPointArray(workMut.leftUpperLidExtra, maxEyeExtras);
  const lLowerEyeEx = sanitizeExtraPointArray(
    workMut.leftLowerLidExtra,
    Math.max(0, maxEyeExtras - lUpperEyeEx.length)
  );
  if (lUpperEyeEx.length > 0) workMut.leftUpperLidExtra = lUpperEyeEx;
  else delete workMut.leftUpperLidExtra;
  if (lLowerEyeEx.length > 0) workMut.leftLowerLidExtra = lLowerEyeEx;
  else delete workMut.leftLowerLidExtra;

  const rUpperEyeEx = sanitizeExtraPointArray(workMut.rightUpperLidExtra, maxEyeExtras);
  const rLowerEyeEx = sanitizeExtraPointArray(
    workMut.rightLowerLidExtra,
    Math.max(0, maxEyeExtras - rUpperEyeEx.length)
  );
  if (rUpperEyeEx.length > 0) workMut.rightUpperLidExtra = rUpperEyeEx;
  else delete workMut.rightUpperLidExtra;
  if (rLowerEyeEx.length > 0) workMut.rightLowerLidExtra = rLowerEyeEx;
  else delete workMut.rightLowerLidExtra;

  const maxBrowExtras = MAX_BROW_ANCHORS_PER_BROW - 3;
  const lBrowEx = sanitizeExtraPointArray(workMut.leftBrowExtra, maxBrowExtras);
  const rBrowEx = sanitizeExtraPointArray(workMut.rightBrowExtra, maxBrowExtras);
  if (lBrowEx.length > 0) workMut.leftBrowExtra = lBrowEx;
  else delete workMut.leftBrowExtra;
  if (rBrowEx.length > 0) workMut.rightBrowExtra = rBrowEx;
  else delete workMut.rightBrowExtra;

  if (workMut.leftEyeContourActive !== false && (lUpperEyeEx.length > 0 || lLowerEyeEx.length > 0)) {
    workMut.leftEyeContourActive = true;
  }
  if (workMut.rightEyeContourActive !== false && (rUpperEyeEx.length > 0 || rLowerEyeEx.length > 0)) {
    workMut.rightEyeContourActive = true;
  }
  for (const flagKey of CONTOUR_FLAG_KEYS) {
    if (workMut[flagKey] !== true) {
      delete workMut[flagKey];
    }
  }

  return workMut as unknown as FaceLandmarks;
}

function remapPointFromFullImageToSquareCrop(
  pt: Point2D,
  geom: PortraitCropGeometry
): Point2D {
  const px = (pt.x / 1000) * geom.naturalWidth;
  const py = (pt.y / 1000) * geom.naturalHeight;
  return {
    x: roundNum(((px - geom.crop.sx) / Math.max(1, geom.crop.sw)) * 1000, 2),
    y: roundNum(((py - geom.crop.sy) / Math.max(1, geom.crop.sh)) * 1000, 2),
  };
}

function remapRawLandmarksFromFullImage(
  rawLm: Record<string, unknown>,
  geom: PortraitCropGeometry
): Record<string, unknown> {
  const out: Record<string, unknown> = { ...rawLm };
  // Detect 0..1 normalized coords first so remap operates cleanly in 0..1000 space
  const coreKeys = ['leftEye', 'rightEye', 'mouthLeft', 'mouthRight', 'upperLip', 'lowerLip'] as const;
  const presentCore = coreKeys.map((k) => out[k]).filter(isPt);
  const scaleTo1000 =
    presentCore.length >= 4 &&
    presentCore.every((p) => p.x >= 0 && p.x <= 1.2 && p.y >= 0 && p.y <= 1.2)
      ? 1000
      : 1;

  for (const key of LANDMARK_POINT_KEYS) {
    const val = out[key];
    if (isPt(val)) {
      out[key] = remapPointFromFullImageToSquareCrop(
        { x: val.x * scaleTo1000, y: val.y * scaleTo1000 },
        geom
      );
    }
  }
  for (const arrKey of EXTRA_CONTOUR_POINT_KEYS) {
    const rawArr = out[arrKey];
    if (Array.isArray(rawArr)) {
      out[arrKey] = rawArr
        .filter(isPt)
        .map((val) =>
          remapPointFromFullImageToSquareCrop(
            { x: val.x * scaleTo1000, y: val.y * scaleTo1000 },
            geom
          )
        );
    }
  }
  return out;
}

export interface ParseAvatarProfileOptions {
  portraitGeometry?: PortraitCropGeometry | null;
  coordSpaceOverride?: 'auto' | AvatarCoordSpace;
}

export function parseAvatarProfileJson(
  rawText: string,
  options?: ParseAvatarProfileOptions
): ParseAvatarProfileResult {
  if (!rawText || !rawText.trim()) {
    return { ok: false, error: '请输入或选择 avatar.json 内容。' };
  }

  let parsed: Record<string, unknown>;
  try {
    const jsonText = extractBalancedJson(rawText);
    const val = JSON.parse(jsonText);
    if (!val || typeof val !== 'object' || Array.isArray(val)) {
      return { ok: false, error: 'JSON 根节点必须是一个对象。' };
    }
    parsed = val as Record<string, unknown>;
  } catch {
    return { ok: false, error: 'JSON 语法解析失败，请确认内容为合法的 JSON 或完整的 AI 回复代码块。' };
  }

  const warnings: string[] = [];
  const appliedGroups: string[] = [];

  const rawLmOriginal =
    parsed.landmarks && typeof parsed.landmarks === 'object'
      ? (parsed.landmarks as Record<string, unknown>)
      : parsed;

  const geom = options?.portraitGeometry;
  const isRectSource = Boolean(
    geom &&
      geom.naturalWidth > 0 &&
      geom.naturalHeight > 0 &&
      Math.abs(geom.naturalWidth - geom.naturalHeight) > 1
  );
  const declaredCoordSpace =
    typeof parsed.coordSpace === 'string'
      ? parsed.coordSpace
      : typeof rawLmOriginal.coordSpace === 'string'
        ? rawLmOriginal.coordSpace
        : undefined;
  const modeOverride = options?.coordSpaceOverride ?? 'auto';
  const shouldRemapFromFullImage =
    isRectSource &&
    Boolean(geom) &&
    (modeOverride === 'full-image' ||
      (modeOverride === 'auto' && declaredCoordSpace === 'full-image'));

  const rawLmCandidate =
    shouldRemapFromFullImage && geom
      ? remapRawLandmarksFromFullImage(rawLmOriginal, geom)
      : rawLmOriginal;

  if (shouldRemapFromFullImage && geom) {
    warnings.push(
      `已按当前图片裁剪区域（原图 ${geom.naturalWidth}×${geom.naturalHeight} → 1:1 裁剪 ${Math.round(geom.crop.sw)}×${Math.round(geom.crop.sh)}，y偏移 ${Math.round(geom.crop.sy)}px）自动换算眼口垂直与水平坐标`
    );
  } else if (isRectSource && geom && modeOverride === 'auto' && !declaredCoordSpace) {
    warnings.push(
      `当前底图为非正方形（${geom.naturalWidth}×${geom.naturalHeight}）。若由其它 AI 直接看原图生成且未带 coordSpace 字段，可在导入面板选择「按原图比例换算」以消除眼口垂直偏差`
    );
  }

  const normalizedLm = normalizeCandidateLandmarks(rawLmCandidate, warnings);
  if (!normalizedLm) {
    return {
      ok: false,
      error:
        '缺少必需的核心面部锚点（leftEye, rightEye, mouthLeft, mouthRight, upperLip, lowerLip）。',
    };
  }
  appliedGroups.push('面部锚点');

  // Read v2 grouped objects with legacy top-level fallback
  const identity = (parsed.identity && typeof parsed.identity === 'object'
    ? parsed.identity
    : {}) as Record<string, unknown>;
  const lipSync = (parsed.lipSync && typeof parsed.lipSync === 'object'
    ? parsed.lipSync
    : {}) as Record<string, unknown>;
  const oral = (parsed.oral && typeof parsed.oral === 'object'
    ? parsed.oral
    : {}) as Record<string, unknown>;
  const eyesAndBrows = (parsed.eyesAndBrows && typeof parsed.eyesAndBrows === 'object'
    ? parsed.eyesAndBrows
    : {}) as Record<string, unknown>;
  const expression = (parsed.expression && typeof parsed.expression === 'object'
    ? parsed.expression
    : {}) as Record<string, unknown>;
  const voice = (parsed.voice && typeof parsed.voice === 'object'
    ? parsed.voice
    : {}) as Record<string, unknown>;
  const stageAndBody = (parsed.stageAndBody && typeof parsed.stageAndBody === 'object'
    ? parsed.stageAndBody
    : {}) as Record<string, unknown>;

  const rawSubjectType = identity.subjectType ?? parsed.subjectType;
  const subjectType =
    typeof rawSubjectType === 'string' &&
    VALID_SUBJECT_TYPES.includes(rawSubjectType as SubjectType)
      ? (rawSubjectType as SubjectType)
      : undefined;

  const rawMouthStyle = identity.mouthStyle ?? parsed.mouthStyle;
  const mouthStyle =
    typeof rawMouthStyle === 'string' &&
    VALID_MOUTH_STYLES.includes(rawMouthStyle as MouthStyle)
      ? (rawMouthStyle as MouthStyle)
      : undefined;

  const rawSpecies = identity.speciesOrLabel ?? parsed.speciesOrLabel;
  const speciesOrLabel =
    typeof rawSpecies === 'string' && rawSpecies.trim() ? rawSpecies.trim() : undefined;

  if (subjectType || mouthStyle || speciesOrLabel) {
    appliedGroups.push('角色身份');
  }

  // Merge eyesAndBrows & oral sub-configs onto landmarks seamlessly
  const lm = cloneLandmarks(normalizedLm);
  const radiusCropScale =
    shouldRemapFromFullImage && geom
      ? geom.naturalWidth / Math.max(1, geom.crop.sw)
      : 1;
  const rawLeftRadius = eyesAndBrows.leftEyeRadius ?? rawLmCandidate.leftEyeRadius;
  const rawRightRadius = eyesAndBrows.rightEyeRadius ?? rawLmCandidate.rightEyeRadius;
  const leftEyeRadius = clampOpt(
    typeof rawLeftRadius === 'number' ? rawLeftRadius * radiusCropScale : rawLeftRadius,
    0.015,
    0.22,
    4
  );
  const rightEyeRadius = clampOpt(
    typeof rawRightRadius === 'number' ? rawRightRadius * radiusCropScale : rawRightRadius,
    0.015,
    0.22,
    4
  );
  if (leftEyeRadius !== undefined) lm.leftEyeRadius = leftEyeRadius;
  if (rightEyeRadius !== undefined) lm.rightEyeRadius = rightEyeRadius;

  const leftIrisScale = clampOpt(
    eyesAndBrows.leftIrisScale ?? rawLmCandidate.leftIrisScale,
    0.45,
    1.45,
    3
  );
  const rightIrisScale = clampOpt(
    eyesAndBrows.rightIrisScale ?? rawLmCandidate.rightIrisScale,
    0.45,
    1.45,
    3
  );
  if (leftIrisScale !== undefined) lm.leftIrisScale = leftIrisScale;
  if (rightIrisScale !== undefined) lm.rightIrisScale = rightIrisScale;

  const syncBothEyesVal = eyesAndBrows.syncBothEyes ?? rawLmCandidate.syncBothEyes;
  if (typeof syncBothEyesVal === 'boolean') {
    lm.syncBothEyes = syncBothEyesVal;
  }

  const rawLeftEyeCfg = eyesAndBrows.leftEyeConfig ?? rawLmCandidate.leftEyeConfig;
  const rawRightEyeCfg = eyesAndBrows.rightEyeConfig ?? rawLmCandidate.rightEyeConfig;
  if (rawLeftEyeCfg && typeof rawLeftEyeCfg === 'object') {
    lm.leftEyeConfig = clampEyeCustomConfig(rawLeftEyeCfg);
  }
  if (rawRightEyeCfg && typeof rawRightEyeCfg === 'object') {
    lm.rightEyeConfig = clampEyeCustomConfig(rawRightEyeCfg);
  }
  if (lm.syncBothEyes !== false && lm.leftEyeConfig && !lm.rightEyeConfig) {
    lm.rightEyeConfig = clampEyeCustomConfig({
      ...lm.leftEyeConfig,
      perspectiveOcclusion: undefined,
    });
  } else if (lm.syncBothEyes !== false && lm.rightEyeConfig && !lm.leftEyeConfig) {
    lm.leftEyeConfig = clampEyeCustomConfig({
      ...lm.rightEyeConfig,
      perspectiveOcclusion: undefined,
    });
  }

  const rawBrowCfg = eyesAndBrows.eyebrowConfig ?? parsed.eyebrowConfig ?? rawLmCandidate.eyebrowConfig;
  const eyebrowConfig =
    rawBrowCfg && typeof rawBrowCfg === 'object' ? clampEyebrowConfig(rawBrowCfg) : undefined;
  if (eyebrowConfig) lm.eyebrowConfig = eyebrowConfig;

  const rawEyeMotionCfg = eyesAndBrows.eyeMotionConfig ?? parsed.eyeMotionConfig ?? rawLmCandidate.eyeMotionConfig;
  const eyeMotionConfig =
    rawEyeMotionCfg && typeof rawEyeMotionCfg === 'object' ? clampEyeMotionConfig(rawEyeMotionCfg) : undefined;
  if (eyeMotionConfig) lm.eyeMotionConfig = eyeMotionConfig;

  const rawGlassesCfg =
    eyesAndBrows.glassesConfig ?? parsed.glassesConfig ?? rawLmCandidate.glassesConfig;
  let glassesCandidate = rawGlassesCfg;
  if (
    shouldRemapFromFullImage &&
    geom &&
    rawGlassesCfg &&
    typeof rawGlassesCfg === 'object'
  ) {
    const gObj = rawGlassesCfg as Record<string, unknown>;
    const remapLens = (lensRaw: unknown) => {
      if (!lensRaw || typeof lensRaw !== 'object') return lensRaw;
      const lens = lensRaw as Record<string, unknown>;
      if (typeof lens.cx !== 'number' || typeof lens.cy !== 'number') return lensRaw;
      const remappedCenter = remapPointFromFullImageToSquareCrop(
        { x: lens.cx, y: lens.cy },
        geom
      );
      return {
        ...lens,
        cx: remappedCenter.x,
        cy: remappedCenter.y,
        ...(typeof lens.rx === 'number'
          ? { rx: roundNum((lens.rx * geom.naturalWidth) / Math.max(1, geom.crop.sw), 2) }
          : {}),
        ...(typeof lens.ry === 'number'
          ? { ry: roundNum((lens.ry * geom.naturalHeight) / Math.max(1, geom.crop.sh), 2) }
          : {}),
      };
    };
    glassesCandidate = {
      ...gObj,
      ...(gObj.left ? { left: remapLens(gObj.left) } : {}),
      ...(gObj.right ? { right: remapLens(gObj.right) } : {}),
    };
  }
  const glassesConfig =
    glassesCandidate && typeof glassesCandidate === 'object'
      ? clampGlassesConfig(glassesCandidate as Partial<GlassesFrameConfig>, lm)
      : undefined;
  if (glassesConfig) lm.glassesConfig = glassesConfig;

  const rawPersp =
    oral.mouthPerspective ?? parsed.mouthPerspective ?? rawLmCandidate.mouthPerspective;
  const mouthPerspective =
    rawPersp && typeof rawPersp === 'object' ? clampMouthPerspectiveConfig(rawPersp) : undefined;
  if (mouthPerspective) lm.mouthPerspective = mouthPerspective;

  const rawThroatCfg =
    oral.throatConfig ?? parsed.throatConfig ?? rawLmCandidate.throatConfig;
  const throatConfig =
    rawThroatCfg && typeof rawThroatCfg === 'object' ? clampThroatConfig(rawThroatCfg) : undefined;
  if (throatConfig) lm.throatConfig = throatConfig;

  const eyebrowRaise = clampOpt(eyesAndBrows.eyebrowRaise ?? parsed.eyebrowRaise, -1.0, 1.0, 2);
  const browLidCoupling = clampOpt(
    eyesAndBrows.browLidCoupling ?? parsed.browLidCoupling,
    0,
    2.0,
    2
  );

  if (
    eyebrowConfig ||
    glassesConfig ||
    lm.leftEyeConfig ||
    lm.rightEyeConfig ||
    eyebrowRaise !== undefined ||
    browLidCoupling !== undefined ||
    leftEyeRadius !== undefined
  ) {
    appliedGroups.push('眼眉/睫毛/眼镜');
  }

  // Lip-sync parameters
  const sensitivity = clampOpt(lipSync.sensitivity ?? parsed.sensitivity, 0, 3.0, 2);
  const verticalSensitivity = clampOpt(
    lipSync.verticalSensitivity ?? parsed.verticalSensitivity,
    0,
    2.5,
    2
  );
  const horizontalSensitivity = clampOpt(
    lipSync.horizontalSensitivity ?? parsed.horizontalSensitivity,
    0,
    2.5,
    2
  );
  const smoothing = clampOpt(lipSync.smoothing ?? parsed.smoothing, 0, 0.85, 2);
  const mouthResponse = clampOpt(lipSync.mouthResponse ?? parsed.mouthResponse, 0.5, 2.5, 2);
  const mouthDamping = clampOpt(lipSync.mouthDamping ?? parsed.mouthDamping, 0, 1.0, 2);
  const visualLeadFrames = clampOpt(
    lipSync.visualLeadFrames ?? parsed.visualLeadFrames,
    -10,
    15,
    2
  );
  const teethBalance = clampOpt(lipSync.teethBalance ?? parsed.teethBalance, 0.7, 1.3, 2);
  const teethGap = clampOpt(lipSync.teethGap ?? parsed.teethGap, -2.0, 3.0, 2);

  if (
    sensitivity !== undefined ||
    verticalSensitivity !== undefined ||
    horizontalSensitivity !== undefined ||
    smoothing !== undefined ||
    mouthResponse !== undefined ||
    mouthDamping !== undefined ||
    visualLeadFrames !== undefined ||
    teethBalance !== undefined ||
    teethGap !== undefined
  ) {
    appliedGroups.push('口型同步参数');
  }

  // Oral cavity / dental / tongue / expressive
  const rawDental = oral.dentalConfig ?? parsed.dentalConfig;
  const dentalConfig =
    rawDental && typeof rawDental === 'object'
      ? clampDentalArchConfig(rawDental as Partial<DentalArchConfig>, mouthStyle ?? 'lips')
      : undefined;

  const rawExpressive = oral.mouthExpressiveConfig ?? parsed.mouthExpressiveConfig;
  const mouthExpressiveConfig =
    rawExpressive && typeof rawExpressive === 'object'
      ? clampMouthExpressiveConfig(rawExpressive)
      : undefined;

  if (dentalConfig || mouthExpressiveConfig || mouthPerspective || throatConfig) {
    appliedGroups.push('口腔/牙齿/舌头/喉咙');
  }

  // Expression & Ocular mapping
  const autoExpression =
    typeof (expression.autoExpression ?? parsed.autoExpression) === 'boolean'
      ? Boolean(expression.autoExpression ?? parsed.autoExpression)
      : undefined;

  const rawExpr = expression.defaultExpression ?? expression.avatarExpression ?? parsed.avatarExpression;
  const avatarExpression =
    typeof rawExpr === 'string' && VALID_EXPRESSIONS.includes(rawExpr as AvatarExpression)
      ? (rawExpr as AvatarExpression)
      : undefined;

  const avatarEmotionIntensity = clampOpt(
    expression.emotionIntensity ?? expression.avatarEmotionIntensity ?? parsed.avatarEmotionIntensity,
    0,
    1.0,
    2
  );

  const emotionTransitionMs = clampOpt(
    expression.emotionTransitionMs ?? parsed.emotionTransitionMs,
    0,
    1000,
    0
  );

  const rawVfx = expression.vfxMode ?? parsed.vfxMode;
  const vfxMode =
    typeof rawVfx === 'string' && VALID_VFX_MODES.includes(rawVfx as AvatarVfxMode)
      ? (rawVfx as AvatarVfxMode)
      : undefined;

  const rawEmoMap = expression.emotionOcularMap ?? parsed.emotionOcularMap;
  let emotionOcularMap: EmotionOcularConfigMap | undefined;
  if (rawEmoMap && typeof rawEmoMap === 'object' && Object.keys(rawEmoMap).length > 0) {
    const res = parseEmotionOcularImportJson({ emotionOcularMap: rawEmoMap });
    if (res.ok && res.count > 0) {
      emotionOcularMap = res.map;
    }
  }

  if (
    autoExpression !== undefined ||
    avatarExpression !== undefined ||
    avatarEmotionIntensity !== undefined ||
    emotionTransitionMs !== undefined ||
    vfxMode !== undefined ||
    emotionOcularMap !== undefined
  ) {
    appliedGroups.push('情绪与眼神映射');
  }

  // Voice & Timbre
  const rawLang = voice.defaultLanguage ?? parsed.defaultLanguage;
  const defaultLanguage =
    typeof rawLang === 'string' && VALID_LANGUAGES.includes(rawLang as DefaultLanguage)
      ? (rawLang as DefaultLanguage)
      : undefined;

  const rawVoice = voice.ttsVoice ?? identity.suggestedVoice ?? parsed.ttsVoice;
  const ttsVoice =
    typeof rawVoice === 'string' && VALID_VOICES.includes(rawVoice as VoiceOption)
      ? (rawVoice as VoiceOption)
      : undefined;

  const rawTtsStyle = voice.ttsStyle ?? identity.ttsStyle ?? parsed.ttsStyle;
  const ttsStyle =
    typeof rawTtsStyle === 'string' && rawTtsStyle.trim() ? rawTtsStyle.trim() : undefined;

  const browserPitch = clampOpt(voice.browserPitch ?? parsed.browserPitch, 0.5, 2.0, 2);
  const browserRate = clampOpt(voice.browserRate ?? parsed.browserRate, 0.5, 2.0, 2);
  const voiceTimbre = clampVoiceTimbre(voice.voiceTimbre ?? parsed.voiceTimbre);

  if (
    defaultLanguage ||
    ttsVoice ||
    ttsStyle ||
    browserPitch !== undefined ||
    browserRate !== undefined ||
    voiceTimbre
  ) {
    appliedGroups.push('语音与声线');
  }

  // Stage & Body Motion
  const avatarScale = clampOpt(stageAndBody.avatarScale ?? parsed.avatarScale, 0.35, 1.3, 2);
  const avatarOffsetY = clampOpt(
    stageAndBody.avatarOffsetY ?? parsed.avatarOffsetY,
    -200,
    200,
    1
  );
  const rawBackdrop = stageAndBody.backdropMode ?? parsed.backdropMode;
  const backdropMode =
    typeof rawBackdrop === 'string' &&
    (VALID_BACKDROP_MODES as readonly string[]).includes(rawBackdrop)
      ? (rawBackdrop as BackdropMode)
      : undefined;

  const heartbeatEnabled =
    typeof (stageAndBody.heartbeatEnabled ?? parsed.heartbeatEnabled) === 'boolean'
      ? Boolean(stageAndBody.heartbeatEnabled ?? parsed.heartbeatEnabled)
      : undefined;
  const heartbeatBpm = clampOpt(stageAndBody.heartbeatBpm ?? parsed.heartbeatBpm, 40, 160, 0);

  const gesturesEnabled =
    typeof (stageAndBody.gesturesEnabled ?? parsed.gesturesEnabled) === 'boolean'
      ? Boolean(stageAndBody.gesturesEnabled ?? parsed.gesturesEnabled)
      : undefined;
  const gestureIntensity = clampOpt(
    stageAndBody.gestureIntensity ?? parsed.gestureIntensity,
    0,
    2.0,
    2
  );

  const bodyMotionEnabled =
    typeof (stageAndBody.bodyMotionEnabled ?? parsed.bodyMotionEnabled) === 'boolean'
      ? Boolean(stageAndBody.bodyMotionEnabled ?? parsed.bodyMotionEnabled)
      : undefined;
  const rawBodyMode = stageAndBody.bodyMotionMode ?? parsed.bodyMotionMode;
  const bodyMotionMode =
    typeof rawBodyMode === 'string' && VALID_BODY_MOTION_MODES.includes(rawBodyMode as BodyMotionMode)
      ? (rawBodyMode as BodyMotionMode)
      : undefined;
  const bodyMotionIntensity = clampOpt(
    stageAndBody.bodyMotionIntensity ?? parsed.bodyMotionIntensity,
    0.4,
    1.6,
    2
  );

  const subtitlesEnabled =
    typeof (stageAndBody.subtitlesEnabled ?? parsed.subtitlesEnabled) === 'boolean'
      ? Boolean(stageAndBody.subtitlesEnabled ?? parsed.subtitlesEnabled)
      : undefined;
  const rawSubStyle = stageAndBody.subtitleStyle ?? parsed.subtitleStyle;
  const subtitleStyle =
    typeof rawSubStyle === 'string' && VALID_SUBTITLE_STYLES.includes(rawSubStyle as SubtitleStyleOption)
      ? (rawSubStyle as SubtitleStyleOption)
      : undefined;

  const rawBodyRig = stageAndBody.bodyRig ?? parsed.bodyRig;
  let bodyRig: BodyRigState | undefined;
  if (rawBodyRig && typeof rawBodyRig === 'object') {
    const rigObj = rawBodyRig as Partial<BodyRigState>;
    const normalized = normalizeDetectedBodyRig(
      (rigObj.anchors as Record<string, unknown> | undefined) ?? (rigObj as Record<string, unknown>),
      lm
    );
    const candidateRig = shouldRemapFromFullImage && geom
      ? remapBodyRigFromFullImage(normalized, geom)
      : normalized;

    const rawCw = rigObj.customSkinningWeights;
    const customSkinningWeights =
      rawCw && typeof rawCw === 'object'
        ? {
            ...(typeof rawCw.shoulderAnchorFalloff === 'number' && Number.isFinite(rawCw.shoulderAnchorFalloff)
              ? { shoulderAnchorFalloff: Math.max(0.05, Math.min(0.6, rawCw.shoulderAnchorFalloff)) }
              : {}),
            ...(typeof rawCw.elbowFalloff === 'number' && Number.isFinite(rawCw.elbowFalloff)
              ? { elbowFalloff: Math.max(0.08, Math.min(0.7, rawCw.elbowFalloff)) }
              : {}),
            ...(typeof rawCw.wristFalloff === 'number' && Number.isFinite(rawCw.wristFalloff)
              ? { wristFalloff: Math.max(0.08, Math.min(0.7, rawCw.wristFalloff)) }
              : {}),
            ...(typeof rawCw.torsoRootBlend === 'number' && Number.isFinite(rawCw.torsoRootBlend)
              ? { torsoRootBlend: Math.max(0, Math.min(1, rawCw.torsoRootBlend)) }
              : {}),
          }
        : undefined;

    bodyRig = {
      ...candidateRig,
      source: 'manual',
      ...(typeof rigObj.ikEnabled === 'boolean' ? { ikEnabled: rigObj.ikEnabled } : {}),
      ...(typeof rigObj.skinningBlendWidth === 'number' && Number.isFinite(rigObj.skinningBlendWidth)
        ? { skinningBlendWidth: Math.max(0.1, Math.min(0.5, rigObj.skinningBlendWidth)) }
        : {}),
      ...(['unified-mesh', 'hierarchical-child-of', 'rig-v2', 'layered-rigid'].includes(rigObj.bindingMode ?? '')
        ? { bindingMode: rigObj.bindingMode }
        : {}),
      ...(rigObj.armLayers ? { armLayers: rigObj.armLayers } : {}),
      ...(sanitizeLayerPackage(rigObj.layerPackage)
        ? { layerPackage: sanitizeLayerPackage(rigObj.layerPackage)! } : {}),
      ...(rigObj.rigV2 ? { rigV2: rigObj.rigV2 } : {}),
      ...(typeof rigObj.childOfSpineWeight === 'number' && Number.isFinite(rigObj.childOfSpineWeight)
        ? { childOfSpineWeight: Math.max(0, Math.min(1, rigObj.childOfSpineWeight)) }
        : {}),
      ...(customSkinningWeights && Object.keys(customSkinningWeights).length > 0
        ? { customSkinningWeights }
        : {}),
      ...(rigObj.partVisibility
        ? {
            partVisibility: {
              leftArm:
                typeof rigObj.partVisibility.leftArm === 'boolean'
                  ? rigObj.partVisibility.leftArm
                  : candidateRig.partVisibility.leftArm,
              rightArm:
                typeof rigObj.partVisibility.rightArm === 'boolean'
                  ? rigObj.partVisibility.rightArm
                  : candidateRig.partVisibility.rightArm,
              leftHand:
                typeof rigObj.partVisibility.leftHand === 'boolean'
                  ? rigObj.partVisibility.leftHand
                  : candidateRig.partVisibility.leftHand,
              rightHand:
                typeof rigObj.partVisibility.rightHand === 'boolean'
                  ? rigObj.partVisibility.rightHand
                  : candidateRig.partVisibility.rightHand,
            },
          }
        : {}),
    };
  }

  const rawAnimations = stageAndBody.animations ?? parsed.animations;
  let animations: RigAnimationClip[] | undefined;
  if (Array.isArray(rawAnimations) && rawAnimations.length > 0) {
    const validClips: RigAnimationClip[] = [];
    for (const item of rawAnimations) {
      if (item && typeof item === 'object' && typeof item.id === 'string' && Array.isArray(item.keyframes)) {
        validClips.push(item as RigAnimationClip);
      }
    }
    if (validClips.length > 0) {
      animations = validClips;
    }
  }

  const rawActiveAnim = stageAndBody.activeAnimationId ?? parsed.activeAnimationId;
  const activeAnimationId =
    typeof rawActiveAnim === 'string' && rawActiveAnim.trim() ? rawActiveAnim.trim() : undefined;

  if (
    avatarScale !== undefined ||
    avatarOffsetY !== undefined ||
    backdropMode ||
    heartbeatEnabled !== undefined ||
    heartbeatBpm !== undefined ||
    gesturesEnabled !== undefined ||
    gestureIntensity !== undefined ||
    bodyMotionEnabled !== undefined ||
    bodyMotionMode ||
    bodyMotionIntensity !== undefined ||
    subtitlesEnabled !== undefined ||
    subtitleStyle ||
    bodyRig ||
    (animations && animations.length > 0) ||
    activeAnimationId
  ) {
    appliedGroups.push(animations && animations.length > 0 ? '舞台与身体动作及角色动画' : '舞台与身体动作');
  }

  return {
    ok: true,
    appliedGroups,
    warnings,
    profile: {
      name: typeof parsed.name === 'string' && parsed.name.trim() ? parsed.name.trim() : undefined,
      presetId:
        typeof parsed.presetId === 'string' && parsed.presetId.trim()
          ? parsed.presetId.trim()
          : undefined,
      subjectType,
      speciesOrLabel,
      mouthStyle,
      landmarks: lm,
      sensitivity,
      verticalSensitivity,
      horizontalSensitivity,
      smoothing,
      mouthResponse,
      mouthDamping,
      visualLeadFrames,
      teethBalance,
      teethGap,
      dentalConfig,
      mouthExpressiveConfig,
      mouthPerspective,
      eyebrowRaise,
      browLidCoupling,
      eyebrowConfig,
      glassesConfig,
      autoExpression,
      avatarExpression,
      avatarEmotionIntensity,
      emotionTransitionMs,
      emotionOcularMap,
      vfxMode,
      defaultLanguage,
      ttsVoice,
      ttsStyle,
      browserPitch,
      browserRate,
      voiceTimbre,
      avatarScale,
      avatarOffsetY,
      backdropMode,
      heartbeatEnabled,
      heartbeatBpm,
      gesturesEnabled,
      gestureIntensity,
      bodyMotionEnabled,
      bodyMotionMode,
      bodyMotionIntensity,
      subtitlesEnabled,
      subtitleStyle,
      bodyRig,
      animations,
      activeAnimationId,
    },
  };
}

export interface ProfilePromptContextFlags {
  isSideOrOblique: boolean;
  isFullSideProfile: boolean;
  effectiveYawDeg: number;
  effectivePitchDeg: number;
  isAnimal: boolean;
  isCatOrMuzzle: boolean;
  animalKindHint: string;
}

export function detectProfilePromptContexts(
  profile: AvatarProfileJson
): ProfilePromptContextFlags {
  const persp = profile.oral?.mouthPerspective;
  const est = estimateMouthPerspectiveFromLandmarks(profile.landmarks);
  const explicitYaw = persp?.enabled ? persp.yawDeg : (Math.abs(persp?.yawDeg ?? 0) >= 8 ? persp!.yawDeg : 0);
  const effectiveYawDeg =
    persp?.enabled || Math.abs(explicitYaw) >= 8
      ? Math.round(explicitYaw)
      : Math.abs(est.yawDeg) >= 16
        ? Math.round(est.yawDeg)
        : 0;
  const effectivePitchDeg = persp?.enabled
    ? Math.round(persp.pitchDeg)
    : Math.abs(est.pitchDeg) >= 8
      ? Math.round(est.pitchDeg)
      : 0;
  const isSideOrOblique = Boolean(persp?.enabled) || Math.abs(effectiveYawDeg) >= 12;
  const isFullSideProfile = isSideOrOblique && Math.abs(effectiveYawDeg) >= 58;

  const ms = profile.identity?.mouthStyle ?? 'anime';
  const isAnimalMouth = ms === 'cat' || ms === 'muzzle' || ms === 'bunny' || ms === 'beak';
  const labelLower = (profile.identity?.speciesOrLabel || '').toLowerCase();
  const hasAnimalKeyword =
    /(cat|feline|kitty|neko|dog|puppy|wolf|fox|canine|bunny|rabbit|hamster|bird|owl|eagle|duck|penguin|bear|tiger|lion|deer|frog|dragon|snake|lizard|mouse|rat|panda|koala|monkey|horse|goat|sheep|animal|furry|creature|猫|犬|狗|狐|狼|兔|鸟|鸮|鸭|熊|虎|龙|鼠|兽|动物)/i.test(
      labelLower
    );
  const isAnimal = profile.identity?.subjectType === 'animal' || isAnimalMouth || hasAnimalKeyword;
  const isCatOrMuzzle = ms === 'cat' || ms === 'muzzle' || ms === 'bunny';
  const animalKindHint =
    ms === 'beak'
      ? 'Avian / Beaked Creature (bird, owl, penguin)'
      : ms === 'bunny'
        ? 'Lagomorph / Rodent (rabbit, bunny, hamster)'
        : ms === 'cat'
          ? 'Feline / Cat-like Creature'
          : ms === 'muzzle'
            ? 'Snouted / Muzzle Animal (dog, wolf, fox, dragon, bear)'
            : profile.identity?.speciesOrLabel || 'Animal / Non-human Creature';

  return {
    isSideOrOblique,
    isFullSideProfile,
    effectiveYawDeg,
    effectivePitchDeg,
    isAnimal,
    isCatOrMuzzle,
    animalKindHint,
  };
}

function buildSideProfileReminderBlock(
  ctx: ProfilePromptContextFlags,
  profile: AvatarProfileJson
): string {
  const yaw = ctx.effectiveYawDeg;
  const dirLabel =
    yaw < -8
      ? `facing VIEWER'S LEFT (negative yawDeg ~ ${yaw}°)`
      : yaw > 8
        ? `facing VIEWER'S RIGHT (positive yawDeg ~ +${yaw}°)`
        : 'turned 3/4 oblique or side-profile (set negative yawDeg for facing left, positive for facing right)';
  const rearCorner = yaw < 0 ? 'mouthRight' : 'mouthLeft';
  const frontCorner = yaw < 0 ? 'mouthLeft' : 'mouthRight';
  const farArm = yaw < 0 ? 'leftArm' : 'rightArm';
  const nearArm = yaw < 0 ? 'rightArm' : 'leftArm';
  const teethSync = profile.oral?.mouthPerspective?.teethTongueSync ?? 0.9;
  const jawFollow = profile.oral?.mouthPerspective?.jawFollowChin ?? 0.85;
  const farDampen = profile.oral?.mouthPerspective?.farSideDampen ?? 0.78;

  const farEyeKey = yaw < 0 ? 'leftEye' : 'rightEye';
  const nearEyeKey = yaw < 0 ? 'rightEye' : 'leftEye';
  const farEyeCfgKey = yaw < 0 ? 'leftEyeConfig' : 'rightEyeConfig';
  const suggestedInset = Math.min(0.7, Math.max(0.18, Math.round(((Math.abs(yaw) - 12) / 90) * 100) / 100));

  return `\n## CRITICAL Side-Profile & 3/4 Oblique Angle Reminder (侧面 / 斜侧面专项提醒)
This character profile is configured/detected as a **${ctx.isFullSideProfile ? 'Full Side-Profile (±60°..±90°)' : '3/4 Oblique / Side-Angled'}** portrait (**${dirLabel}**). Strictly follow these 3D perspective laws across eyes, mouth, head & body rig:
- **Mandatory \`oral.mouthPerspective\` Configuration**:
  - Set \`enabled: true\`, \`yawDeg\` accurately (\`-90..+90\`; use \`±25..55\` for 3/4 oblique, \`-90\` for full left profile, \`+90\` for full right profile), \`pitchDeg\` (\`-35..+35\`), \`jawFollowChin: ${jawFollow}\`, \`teethTongueSync: ${teethSync}\`, and \`farSideDampen: ${farDampen}\`.
- **Asymmetric Mouth & Hinged Profile Anchor Placement**:
  - **For 3/4 Oblique (\`±12°..±57°\`)**: Foreshorten the far half of the lips cleanly — keep \`upperLip\` / \`lowerLip\` shifted toward the turned face side rather than centered midway between \`mouthLeft\` and \`mouthRight\`, and keep \`farSideDampen\` high so smiling/talking/O-pucker never pushes the far lip edge into background air.
  - **For Full Side Profile (\`±58°..±90°\`)**: Place the **rear cheek commissure** (\`${rearCorner}\`) at the back mouth corner inside the cheek, and place the **front lip corner** (\`${frontCorner}\`) right on the **outermost closed-lip silhouette tip** touching the background edge! Place \`upperLip\` and \`lowerLip\` near the front ~25–35% of the mouth chord on the protruding vermilion silhouette so the hinged jaw, profile teeth, and rounded 'O' pucker protrude cleanly forward without smearing background pixels.
- **3/4 Eye Occlusion Mask (\`eyesAndBrows.${farEyeCfgKey}.perspectiveOcclusion\`) & Corneal Foreshortening**:
  - In 3/4 & side views, part of the **far-side eye (\`${farEyeKey}\`)** sits behind the nose bridge or facial contour! Configure \`eyesAndBrows.${farEyeCfgKey}.perspectiveOcclusion\`: \`{ "enabled": true, "side": "inner", "inset": ${suggestedInset}, "angleDeg": ${yaw < 0 ? -10 : 10}, "curvature": 0.14 }\` (or \`"side": "outer"\` if the lateral cheek edge occludes it) so the occluded segment never renders over the nose bridge.
  - Keep \`${farEyeKey}\` horizontally narrower (\`mask.widthScale\`) than near eye \`${nearEyeKey}\` due to 3D corneal foreshortening, while keeping vertical height natural.
- **Chin, Neck Pivot & Head/Body Depth**:
  - Place \`chinBottom\` on the true rotated chin contour so \`jawFollowChin\` drives jaw opening diagonally down along the face profile axis.
  - Place \`stageAndBody.bodyRig.anchors.neck\` posteriorly under the ear/cervical spine axis rather than under the chin tip so head nods hinge naturally in 3D profile.
  - Keep \`teethTongueSync >= 0.85\` so only the near-side dental arch & front incisors render in profile; in \`bodyRig\`, set the far-side arm/leg \`zLayer: "behind-torso"\` (\`${farArm}\`) and near-side \`zLayer: "front-of-torso"\` (\`${nearArm}\`), and keep \`shoulder/upperArmEdge/armpit\` aligned with the 3/4 shoulder overlap.\n`;
}

function buildAnimalReminderBlock(
  ctx: ProfilePromptContextFlags,
  profile: AvatarProfileJson
): string {
  const ms = profile.identity?.mouthStyle ?? 'muzzle';
  const subType = profile.identity?.subjectType === 'animal' ? 'animal' : profile.identity?.subjectType || 'animal';
  const teethHint =
    ms === 'beak'
      ? 'Set `dentalConfig.upperShow: false, lowerShow: false` (birds/beaks have no mammalian teeth), set `cavityStyle: "shadowed"` or `"natural-depth"`, pick a sleek `"pointed"` or `"cute-round"` tongue, and set `tongueConfig.motionPreset: "minimal"` (or `protrusionGain: 0`).'
      : ms === 'bunny'
        ? 'Emphasize twin prominent upper central incisors (`L1`/`R1` with `type: "flat"` or `"round"`, `heightScale: 1.25`), subtle/hidden lower teeth (`lowerShow: false` or minimal), and `tongueStyle: "cute-round"` or `"heart"`.'
        : ms === 'cat'
          ? 'Give `L3`/`R3` sharp feline fangs (`type: "fang"`, `heightScale: 1.18`), set `tongueStyle: "cat-rough"` (or `"anime-flat"` for 2D stylized cats), and keep `gumStyle: "natural"` or `"minimal"`.'
          : 'Configure snout/canine dentition: sharp `L3`/`R3` fangs (`type: "fang"`), optional premolars, and `tongueStyle: "anatomical"` (or `"forked"` / `"pointed"` for reptiles/dragons, with `tongueConfig.motionPreset: "expressive"`).';

  const anchorHint =
    ms === 'beak'
      ? 'Place `mouthLeft`/`mouthRight` at the rear avian beak hinge commissures, `upperLip` on the upper tomium/maxilla ridge, `lowerLip` on the lower mandible rim, and `chinBottom` below the lower beak base (not down on chest feathers).'
      : ms === 'cat' || ms === 'bunny'
        ? 'Place `upperLip` right at the central philtrum Y/ω cleft directly BELOW the nose leather pad (never on the nose!), `upperLipLeft`/`upperLipRight` on the twin whisker-pad crests, `lowerLip` on the lower lip/chin edge, and `mouthLeft`/`mouthRight` at the outer mouth slit ends.'
        : 'Place `upperLip` on the upper muzzle lip margin strictly BELOW the wet nose pad/rhinarium, trace `upperLipLeft`/`Right` and `lowerLipLeft`/`Right` along the muzzle slit curve, place `mouthLeft`/`mouthRight` at the back lip commissure folds, and `chinBottom` at the furry lower mandible.';

  return `\n## CRITICAL Animal / Non-Human Creature Reminder (动物角色专项提醒)
This profile represents an **Animal / Non-Human Creature** (**${ctx.animalKindHint}**, \`subjectType: "${subType}"\`, \`mouthStyle: "${ms}"\`). Follow these anatomical & rigging rules carefully:
- **\`identity\` & \`mouthStyle\`**: Preserve \`subjectType: "animal"\` (unless intentionally hybrid/kemonomimi), descriptive \`speciesOrLabel\`, and match \`mouthStyle\` strictly to anatomy (\`"cat"\`, \`"muzzle"\`, \`"bunny"\`, or \`"beak"\` — avoid human \`"lips"\` on snouted/beaked animals).
- **Species-Specific Oral Landmarks**: ${anchorHint}
- **Species-Specific Dentition & Tongue (\`oral.dentalConfig\`)**: ${teethHint}
- **Eyes & Brows**: Fit elliptical/slit/lateral animal eyes accurately (\`maskPreset: "cat"\` for felines/reptiles or \`"almond"\`/\`"circle"\` for birds/canines/rabbits); place brow anchors smoothly along the natural supraorbital fur/feather ridge without drawing thick human eyebrows onto smooth fur.
- **Paws, Wings, Hooves & Claws (\`stageAndBody.bodyRig\`)**: If limbs end in paws, flippers, hooves, wings, or 2–4 digit claws instead of 5 human fingers, set \`fingerCount\` accurately (\`0\` for smooth paws/hooves/fins, \`2..4\` for talons/claws) and disable unused flags in \`enabledFingers\` so background fur/feathers are never warped into phantom fingers.\n`;
}

export function buildExternalAiAvatarPrompt(options: {
  mode: 'vision-new' | 'refine-current';
  currentProfile: AvatarProfileJson;
  userStyleNote?: string;
  portraitGeometry?: PortraitCropGeometry | null;
  forceSideReminder?: boolean;
  forceAnimalReminder?: boolean;
}): string {
  const {
    mode,
    currentProfile,
    userStyleNote,
    portraitGeometry,
    forceSideReminder,
    forceAnimalReminder,
  } = options;
  const ctxFlags = detectProfilePromptContexts(currentProfile);
  const includeSideReminder = forceSideReminder ?? ctxFlags.isSideOrOblique;
  const includeAnimalReminder = forceAnimalReminder ?? ctxFlags.isAnimal;
  const effectiveCtx: ProfilePromptContextFlags = {
    ...ctxFlags,
    isSideOrOblique: includeSideReminder,
    isAnimal: includeAnimalReminder,
  };
  const sideReminderBlock = includeSideReminder
    ? buildSideProfileReminderBlock(effectiveCtx, currentProfile)
    : '';
  const animalReminderBlock = includeAnimalReminder
    ? buildAnimalReminderBlock(effectiveCtx, currentProfile)
    : '';
  const noteBlock = userStyleNote?.trim()
    ? `\n## Extra User Creative / Style Request\n${userStyleNote.trim()}\n`
    : '';
  const isRectPortrait = Boolean(
    portraitGeometry &&
      portraitGeometry.naturalWidth > 0 &&
      portraitGeometry.naturalHeight > 0 &&
      Math.abs(portraitGeometry.naturalWidth - portraitGeometry.naturalHeight) > 1
  );
  const rectCropNote =
    isRectPortrait && portraitGeometry
      ? `\n- **CRITICAL Rectangular Portrait Rule**: The active source image is **${portraitGeometry.naturalWidth}×${portraitGeometry.naturalHeight}** (non-square). The app displays a **1:1 square crop** at \`sx=${Math.round(portraitGeometry.crop.sx)}, sy=${Math.round(portraitGeometry.crop.sy)}, width=${Math.round(portraitGeometry.crop.sw)}, height=${Math.round(portraitGeometry.crop.sh)}\` (NOT centered 50% vertically — tall images crop at 25% from top!).\n  - If the user attached the **1:1 cropped image**, set \`"coordSpace": "square-crop"\` and measure 0..1000 directly on that square image.\n  - If the user attached the **original ${portraitGeometry.naturalWidth}×${portraitGeometry.naturalHeight} rectangular photo**, set \`"coordSpace": "full-image"\` at the JSON root and measure 0..1000 across the FULL attached rectangular image (the app will automatically remap vertical/horizontal positions and distances into the exact 1:1 crop!).`
      : `\n- **Coordinate Space**: Set \`"coordSpace": "square-crop"\` if measuring on a 1:1 square image, OR set \`"coordSpace": "full-image"\` if measuring directly on an uncropped rectangular photo so the app auto-maps coordinates into its active 1:1 crop.`;

  if (mode === 'refine-current') {
    return `# Task: Refine & Customize \`avatar.json\` for Talking Portrait Rig

You are a senior 2D Live2D / facial-rig technical artist. Modify the attached baseline \`avatar.json\` according to the user's request (and the attached portrait image if provided), keeping all untouched facial coordinates intact and returning a complete, ready-to-import \`avatar.json\`.
${sideReminderBlock}${animalReminderBlock}${noteBlock}
## Key Parameter Reference
- \`identity\`: \`subjectType\` (\`human | animal | stylized\`), \`speciesOrLabel\`, \`mouthStyle\` (\`lips | cat | muzzle | bunny | beak | anime | chibi | cartoon\`).
- \`landmarks\`: 0..1000 normalized coordinates (origin top-left; X right, Y down). \`leftEye\` = viewer's LEFT eye, \`rightEye\` = viewer's RIGHT eye.
  - **Mouth, Chin & Throat (up to 32 lip anchors + 5-point mandible + larynx)**: base 8 (\`mouthLeft, mouthRight, upperLipLeft, upperLip, upperLipRight, lowerLipLeft, lowerLip, lowerLipRight\`) + inner-opening rim (\`upperInnerLip\`, \`lowerInnerLip\`) + optional \`upperLipExtra\` / \`lowerLipExtra\` (\`Point2D[]\`, max 24 combined extra points; lips form an outer-to-inner ring mesh whose inner boundary matches the opening rim \`口缘\`, whose outer vertices offset outward, and whose thickness converges to 0 at \`mouthLeft\`/\`mouthRight\` corners; pucker thickens & protrudes lips while smile thins them) + **5-point mandibular contour** (\`chinJawLeft, chinLeft, chinBottom, chinRight, chinJawRight\` — mandible/chin is the **primary driver** of mouth opening & closing, lowering the entire lower-lip-to-chin mass in 2-phase TMJ condylar hinge & anterior glide, while mouth corners, upper/lower lips, and cheeks act as coupled **auxiliary drivers** rather than collapsing mouth motion to chin-only up/down) + \`throat\` (thyroid prominence / upper anterior neck midway below \`chinBottom\` and above collarbone/shirt collar, driving speech-coupled laryngeal & swallowing micro-motion).
  - **Eyes, Eyelids & Irises (up to 24 lid contour anchors/eye + 4 iris bounds + optional hidden upper-lid skin line)**: base 4 (\`Inner, Outer, Top, Bottom\`) + optional mid-lid quarters (\`left/rightUpperLidQ1/Q2\`, \`left/rightLowerLidQ1/Q2\` — for round/arched eyes place \`Q1/Q2\` along the true curved lid arc ~0.86 of peak height above corners rather than flattening the shoulders) + optional \`left/rightUpperLidExtra\` / \`left/rightLowerLidExtra\` (\`Point2D[]\`, max 16 combined extra points/eye) with \`leftEyeContourActive: true\` / \`rightEyeContourActive: true\`; optional hidden upper eyelid skin line (\`left/rightHiddenLidInner\`, \`left/rightHiddenLid\`, \`left/rightHiddenLidOuter\` + \`left/rightHiddenLidExtra\`, max 12 anchors/eye — place on the clean pretarsal upper-lid skin band just above the lash line and strictly BELOW/along the double-eyelid crease so native-lid blinking never stretches double eyelids or eyebrows) for natural skin-sliding closure in \`"native-lid"\` mode; optional oval/offset iris contour via \`left/rightIrisLeft/Right/Top/Bottom\` with \`leftIrisContourActive: true\` / \`rightIrisContourActive: true\`.
  - **Eyebrows (up to 15 anchors/brow)**: \`left/rightBrowInner\`, \`Peak\`, \`Tail\` + optional \`left/rightBrowExtra\` (\`Point2D[]\`, max 12 extra points/brow) driving spline warp and stylized strokes.${rectCropNote}
- \`oral.dentalConfig\`:
  - Renders fixed z-order independent oral layers (\`oral cavity bottom -> tongue -> teeth -> lips top\`), differentiated anatomical crowns (central incisors, narrower laterals, pointed canines, recessed premolars), scalloped free gingival margins + interdental papillae + root eminences; upper teeth track the upper lip while lower teeth track the lower lip and mandible, and the tongue sits independently in its own chamber anchored by a deep posterior pharyngeal root pivot (\`tongueRoot_Y\` damped at rest/closed jaw, smoothly arching up and forward into a 3D S-curve slope with U-valley lateral pinch and exposed thickness when \`jawOpen\` increases, staged oral cavity depth reveal at initial opening, and hard clamped strictly within upper/lower dental boundaries).
  - \`upperShow\` / \`lowerShow\` (boolean), \`teethOffsetZ\` (-0.20..1.20 arch-wide inward depth recession into oral cavity; 0 default, positive recesses teeth deeper with perspective scaling & ambient cavity shading), \`archLinked\` (boolean, default \`true\`; \`false\` lets upper & lower arches use independent curves), \`upperArchCurve\` / \`lowerArchCurve\` (optional \`{ widthScale: 0.65..1.45, depthScale: 0.30..2.00, curveSpan: 0.50..1.40, smileCurveY: -1.50..2.00, depthLift: 0..2.00, archPower: -0.60..0.80, offsetY: -0.80..0.80, pitchTilt: -1.00..1.00, spacingScale: 0.55..1.35 }\` — entire-row dental arch curvature & occlusal curve baked into cached teeth sprites; zero lip-sync impact), \`enamelBright\` (0.65..1.25), \`toothRelief\` (0.00..1.80, default 1.0 — per-tooth 3D proximal side-wall thickness, occlusal bevels, labial dome & developmental lobes), \`gumHueShift\` (-0.25..0.25)
  - \`gumStyle\`: \`"natural" | "plump" | "minimal" | "dark-anime" | "cartoon"\`, \`gumColor\`: \`"auto"\` or \`"#rrggbb"\`, \`gumConfig\`: \`{ show: boolean, heightScale: 0.2..2.0, papillaLength: 0..2.0, scallopDepth: 0..2.0, opacity: 0..1.0, sheenIntensity: 0..2.0, rootGlow: 0..2.0, frenulumStrength: 0..2.0, marginShadow: 0..2.0, vestibuleShadow: 0..2.0, stippleTexture: 0..1.5, offsetY: -0.5..0.5 }\` (cached inside offscreen teeth sprites; zero lip-sync impact)
  - \`cavityStyle\`: \`"natural-depth" | "anime-cel" | "shadowed" | "warm-glow"\`, \`cavityColor\`: \`"auto"\` or \`"#rrggbb"\`
  - \`tongueStyle\`: \`"anatomical" | "anime-flat" | "cute-round" | "pointed" | "heart" | "forked" | "cat-rough"\`, \`tongueColor\`: \`"auto"\` or \`"#rrggbb"\` (rendered as continuous anatomical muscular geometry inside the cached tongue layer with posterior faucial pillar anchoring, circumvallate papillae & ambient sulcus terminalis, jaw-coupled S-curve spatial slope with transverse U-valley groove, muscular hydrostat thickness bulge & 3D skirt, curved mandibular/interdental contact shadows, ventral sublingual veins/folds/plica fimbriata & lingual frenulum with continuous raise/curl blending, 3/4 yaw foreshortening, and curvature-tracking wet salivary sheen)
  - \`tongueConfig\` (independent tongue layer anchored at the posterior root pivot with differentiated tip-vs-body viscoelastic phase stagger and continuous raise/curl blending; zero impact on lip-sync performance or timing): \`{ visible: boolean, widthScale: 0.5..1.55, lengthScale: 0.55..1.5, tipWidthScale: 0.45..1.55, tipSharpness: 0..1, forkDepth: 0..1, sulcusDepth: 0..2, sheenIntensity: 0..2, restHeight: -0.65..0.65, motionPreset: "natural"|"crisp"|"gentle"|"expressive"|"minimal", liftGain: 0..2 (alveolar d/t/n/l), curlGain: 0..2 (signed curl -1..+1: + retroflex zh/ch/sh/r, - mandibular downward slope aa/eh/th), bladeGain: 0..2 (palatal i/e/j/q/x), protrusionGain: 0..2 (interdental th), flattenInRound: 0..2 (rounded o/u flattening), archSlopeGain: 0..2 (jaw-coupled dorsum arch spatial slope & U-valley height), thicknessGain: 0..2 (3D lateral/ventral thickness rim exposure on wide opening), motionSmoothness: 0..1 (tongue-only smoothing), microDrift: 0..2 }\`
  - \`upper\` / \`lower\`: 8 teeth slots (\`L4..L1, R1..R4\`), \`type\`: \`"normal" | "fang" | "round" | "flat" | "snaggle" | "gold" | "missing"\`, each with optional \`offsetZ\` (-0.30..0.85 inward oral depth shift per tooth).
- \`oral.mouthPerspective\`: Optional off-axis / side-profile lip-sync. For 3/4 or full side-profile camera angles set \`enabled: true\`, \`yawDeg\` (-90..+90; 0=frontal, ±25..55=3/4 oblique, -90=full left profile, +90=full right profile), \`pitchDeg\` (-35..+35), \`jawFollowChin\` (0..1), \`teethTongueSync\` (0..1), \`farSideDampen\` (0..1).
- \`oral.throatConfig\`: Vocal larynx & anterior-neck micro-motion parameters coupled to syllable openness, bilabial compression (\`bpm\`), labiodental tension (\`fv\`), and fundamental voice pitch: \`{ enabled: boolean, intensity: 0..2.0 (default 1.0), radiusScale: 0.5..1.8 (default 1.0), submentalPull: 0..1.5 (default 0.9), pitchFollow: 0..1.5 (default 1.0), adamsApple: 0..2.5 (default 1.0 — static 3D neck Adam's apple protrusion: 0 for completely smooth flat front neck, 0.8..1.1 for subtle natural contour, 1.3..2.0 for prominent male Adam's apple), neckFrontFlatRatio: 0..0.80 (default 0.33 — fraction of the 3D neck cylinder's front face that is flattened into a smooth plane: 0 for rounded cylinder, 0.33 for natural flat front 1/3, 0.50..0.75 for broader flat front plane) }\`. Keep \`intensity: 0.85..1.2\` for realistic exposed necks; lower to \`0.45..0.75\` for furry/stylized characters or high turtlenecks.
- \`lipSync\`: Pronunciation rhythm & articulatory sensitivity parameters: \`sensitivity\` (0..3.0, default \`1.25\` master scale), \`verticalSensitivity\` (0..2.5, default \`1.0\` — independently scales vertical jaw drop & mouth aperture height without altering horizontal corner spread), \`horizontalSensitivity\` (0..2.5, default \`1.0\` — independently scales horizontal lip corner spread, smile stretch, and O/U width pursing without altering vertical jaw drop), \`smoothing\` (0..0.85, default \`0.35\` — applies smooth C² quintic / One-Euro transition polish and soft pause-end fades without adding audio lag), \`mouthResponse\` (0.5..2.5, default \`1.0\` — balances crisp syllable beats with unhurried natural motion), \`mouthDamping\` (0..1.0, default \`0.35\` — controls gentle muscular deceleration and pause smoothness), \`visualLeadFrames\` (-10..15 at 25fps, default \`1.15\` = +46ms anticipatory articulation ahead of sound; keep \`0.75..1.5\` [30~60ms] for tight vocal rhythm alignment), \`teethBalance\` (0.7..1.3 upper-vs-lower dental crown ratio), \`teethGap\` (-2.0..3.0 inter-incisal clearance bias). Note: upper teeth & upper gum are rigidly fixed to the maxilla (never lifted or sheared with soft lips/jaw), while lower teeth & lower gum are driven strictly by the mandible and viseme \`teethGap\` (\`0.00\` produces crisp biting contact even when lips are parted; zero per-pixel lip-sync overhead). Live fast-speech & connected-speech transition controls (\`mouth.transition.springScale\`, \`leadMs\`, \`dynSpeed\`, \`overlapScale\`, \`bridgeScale\`, \`roundLeadMs\`, \`fastFollow\`) are tuned directly in Calibration → Kinematics and persisted separately from \`avatar.json\`.
- \`eyesAndBrows\`: \`eyeRenderMode\` (\`"native-lid" | "overlay"\` — \`"native-lid"\` preserves the portrait's original eyes with 0ms open/centered overhead, natural donor skin sliding to blink, and whole-eyeball gaze shifting left/right/up/down via anchored 4-point outer iris/eyeball bounds \`left/rightIrisLeft/Right/Top/Bottom\` + \`left/rightIrisContourActive: true\` + \`pupilOffsetX/Y\` so the inner pupil stays rigidly locked inside the moving eyeball disc with lid-reflection clamping and customizable exposed \`scleraColor\` fill — \`"auto"\` for true sampled eye-white or \`"#rrggbb"\` picked via color picker/eyedropper such as \`"#ffffff"\`; \`"overlay"\` renders a synthetic customizable eyeball with iris/sclera recoloring), \`eyeStyle\` (\`standard | anime | chibi | cartoon\`), \`maskPreset\` (\`circle | almond | cat | droopy | anime | narrow | custom\`), \`scleraColor\` (\`"auto"\` or \`"#rrggbb"\` eyeball base/sclera color — e.g. \`"#ffffff"\`, warm ivory \`"#f8f1e6"\`, or dark demon sclera \`"#14161e"\`), \`irisColor\`, \`eyelidColor\`, \`lashConfig\`, \`eyebrowConfig\` (including \`subBrowMuscleDeform\`, \`glabellaTightness: 0..2.0\` controlling procerus/corrugator nasal-root skin tightening & subtle creases when angry/furrowed, \`periocularTension: 0..2.0\` controlling orbicularis oculi lateral canthus compression, Duchenne lower-lid pretarsal cushion & upper-lid orbital hood linkage, and \`browLidCoupling: 0..2\` coupling frontalis/corrugator brow prosody to upper-eyelid lift and lower-eyelid squints), \`eyeMotionConfig\` (\`{ enabled, preset: "natural"|"lively"|"calm"|"focused"|"shy"|"minimal", saccadeIntensity: 0..2.2, saccadeFrequency: 0.25..2.5, saccadeSpeed: 0.4..2.0, gazeWanderRange: 0..2.0, eyeContactLock: 0..1.5, vorStabilization: 0..1.5, eyelidGazeFollow: 0..1.5, pupilReactivity: 0..2.0, catchlightLiveliness: 0..2.0, blinkRate: 0.2..2.5 }\` for autonomous physiological saccades, VOR counter-stabilization, pupil reactivity, tear glisten & gaze wandering), \`glassesConfig\`, plus per-eye \`perspectiveOcclusion\`: \`{ enabled, side: "inner" | "outer", inset: 0..0.85, angleDeg: -45..45, curvature: -0.5..0.5 }\` for clipping occluded regions of the far eye in 3/4 or side views.
- \`voice\`: \`ttsVoice\` (\`Kore | Puck | Charon | Fenrir | Zephyr\`), \`voiceTimbre.preset\` (\`original | anime | cartoon | shonen | deep | robot | radio | deceptive | custom\`).
- \`stageAndBody.bodyRig\`: 2D Skeletal bone hierarchy, binding mode & high-precision rigging weights for seamless, anti-splitting / anti-clipping animation:
  - \`bindingMode\`: \`"unified-mesh"\` (merged mesh with continuous polar LBS skinning — best for seamless sleeves/skin) or \`"hierarchical-child-of"\` (keeps rigid limb segments bound to spine via \`Child Of\` + capsule joint caps — best for armor/mecha/distinct props).
  - \`childOfSpineWeight\`: \`0.0..1.0\` (default \`1.0\`) — strength of the Child-Of constraint linking shoulders/arms to spine lean & scale so limbs never detach from the chest.
  - \`skinningBlendWidth\`: \`0.10..0.50\` (default \`0.28\`) — joint blend width across bone boundaries.
  - \`customSkinningWeights\`: \`{ shoulderAnchorFalloff: 0.05..0.60, elbowFalloff: 0.08..0.70, wristFalloff: 0.08..0.70, torsoRootBlend: 0.00..1.00 }\` — tunes shoulder-to-torso root continuity vs distal crease softness (keep \`0.25..0.45\` transition across joints so distal segments deform smoothly instead of splitting or staying rigid).
  - **CRITICAL Rigging Accuracy — Upper Shoulder Edge (\`upperArmEdge\`), Armpit (\`armpit\`) & Shoulder**:
    - Each arm anchor (\`leftArm\`, \`rightArm\`) MUST include BOTH \`upperArmEdge: { x, y }\` (on the upper shoulder-root border / deltoid-to-neck slope where the arm meets the shoulder collar, slightly inward toward \`neck\` and above \`shoulder.y\`, protecting neck/collar/trapezius pixels from warping or erasing when the arm waves) AND \`armpit: { x, y }\` (right on the exact axillary crease / underarm fold where the inner upper arm separates from the lateral ribcage/torso wall, inward toward \`chestCenter\` and below \`shoulder.y\`). Together \`upperArmEdge\` and \`armpit\` define the torso/neck protection boundary and shoulder-root seam: never place them deep inside mid-chest (causes torso clipping) or out on the distal sleeve (causes shoulder tearing).
  - **CRITICAL Rigging Accuracy — Carpal Wrist & 21-Joint Finger Skeleton (\`handKeypoints\`)**:
    - Place \`wrist\` strictly at the narrow anatomical carpal wrist crease / palm heel (never back on a sleeve cuff or mid-palm).
    - Whenever a hand is visible, populate \`handKeypoints\` (\`wrist\` matching \`arm.wrist\`, plus \`Mcp -> Pip -> Dip -> Tip\` for \`thumb\`, \`index\`, \`middle\`, \`ring\`, \`pinky\`), and for non-5-finger characters (animals/claws/cartoons/paws with 0–4 digits) set \`fingerCount\` (0..5) and \`enabledFingers\` (\`{ thumb, index, middle, ring, pinky }\` booleans) so disabled digits are excluded from rigging/skinning: place \`MCP\` slightly inside the palm-top knuckle arch so finger sub-meshes overlap the palm base cleanly without gaps during planar rotation; place \`PIP\` and \`DIP\` at the exact phalangeal flexion creases (never collapse \`DIP\` onto \`Tip\` or \`PIP\`), trace each active outer digit cleanly without stacking onto neighboring digits, and preserve thumb radial orientation (\`thumb\` curls toward palm center, other fingers curl toward thumb side).
  - \`anchors\`: Spine midline (\`neck\`, \`chestCenter\`, \`pelvis\`), Arms (\`leftArm\` = viewer-left in frontal view, \`rightArm\` = viewer-right, each with \`shoulder, upperArmEdge, armpit, elbow, wrist, palmCenter, upperArmWidth, forearmWidth, handRadius, fingerCount (0..5), enabledFingers, poseClass, zLayer ("front-of-torso"|"behind-torso"), visible, handKeypoints\`), and Legs (\`leftLeg\`, \`rightLeg\` with \`hip, knee, ankle, footCenter, thighWidth, shinWidth, footRadius, side, visible, zLayer\`).
- \`stageAndBody.animations\`: Array of custom \`RigAnimationClip\` keyframe animations tailored to this character (\`id, name, category, durationSec, loop, keyframes: [{ t: 0..1, spine: { leanX, leanY, tiltDeg, scale }, head: { yaw, pitch, rollDeg }, leftArm: { wristOffset, shoulderLift, wristWaveDeg, poseClass, fingerJointAngles? }, rightArm: { ... }, browLift }]\`).
- \`oral.mouthExpressiveConfig\`: Includes \`oPucker\` (\`pinchStrength\`, \`ringRoundness\`, \`lipProtrusion\`, \`teethRecession\` — drives 3D forward Z-protrusion, vertical-oval O shaping, orbicularis sphincter gather & wide-open perimeter narrowing, lip roll/thinning volume conservation including crisp thinned \`bpm\` compression, and deep O-chamber shading for \`oo\` / \`u\` / \`ü\` / \`zh-ch-sh\` sounds and forward-O \`oh\` / \`o\` / \`uo\` / \`ao\` vowels while receding teeth cleanly inside the round opening), \`bigLaugh\` (including \`cheekLift\` & \`cornerLift\`, which drive zygomatic malar apple-cheek lift, nasolabial smile folds, stretch-thinned vermilion across \`spread: -1..1\`, and Duchenne lower-eyelid orbicularis engagement—coupled with viscoelastic cheek soft-tissue damping and neutral speech-spread gating so cheeks never jitter across rapid phonemes while preserving zero-lag lip articulation), \`speechSkin\` (\`{ enabled, cornerCoupling: 0..2, cheekCoupling: 0..2, muscleCouplingSensitivity: 0..2 (default 1.0, controls horizontal↔vertical muscle linkage strength & speed), cornerMusclePull: 0..2 (default 1.0, controls how strongly narrowing mouth corners pull side cheek muscles toward the midpoint; 0 keeps cheeks still outside the anti-fold rim, 2 = wide legacy pull), microWrinkles: boolean (opt-in, default off), wrinkleIntensity: 0..2 }\` — speech-driven lip-corner ↔ malar/nasolabial/buccal coupling and optional subtle perioral micro-creases on lip-style faces), optional \`visemeTuning\` (object keyed by \`aa | eh | ee | oh | oo | fv | th | dtnl | zh | lr | bpm\`, each \`{ opennessScale: 0.5..1.75, widthScale: 0.55..1.65, roundnessOffset: -0.45..0.55, tongueLiftOffset: -0.60..0.75, tongueCurlOffset?: -0.60..0.75, tongueBladeOffset?: -0.60..0.75, tongueProtrusionOffset?: -0.60..0.75, edgeAnchors?: { ml?, ulL?, ul?, ulR?, mr?, llR?, ll?, llL?, extraPoints?: [{ id, rim: "upper"|"lower", t: 0.04..0.96, du, dv }] } }\` for fine-tuning per-phoneme lip opening, tongue articulation, and sculptural lip-edge anchors), and optional \`emotionMouthShapes\` (map keyed by \`AvatarExpression\`, each \`{ enabled, presetId?, label?, pose?: { openness, spread, roundness, lipPress, labiodental }, strength: 0..1, speechBlend: 0..1 (keep 0.15..0.30 so live lip-sync stays crisp), edgeAnchors?: VisemeEdgeAnchors }\` linking an expression to a custom anchor-sculpted mouth shape with automatic speech-safe attenuation).
- \`stageAndBody\`: \`avatarScale\` (0.35..1.30, e.g. 0.65 for dwarf/chibi), \`backdropMode\` (\`"ambient-blur" | "stage-gradient" | "solid-dark" | "transparent" | "none"\`), \`bodyMotionEnabled\`, \`bodyMotionMode\` (\`tentacles | sway | bounce\`).

## Current Baseline \`avatar.json\`
\`\`\`json
${JSON.stringify(currentProfile, null, 2)}
\`\`\`

## Output Requirement
Return ONLY one valid JSON code block (\`\`\`json ... \`\`\`) representing the updated \`avatar.json\` (\`$schema: "voxframe.avatar.v2"\`) so it can be directly imported/pasted into the app and applied immediately.`;
  }

  // vision-new mode: user attaches an image to any Vision AI (GPT / Claude / Gemini)
  const templateJson: Omit<AvatarProfileJson, 'exportedAt'> = {
    $schema: AVATAR_PROFILE_SCHEMA,
    version: 2,
    name: includeAnimalReminder
      ? currentProfile.name && currentProfile.name !== 'Character Name'
        ? currentProfile.name
        : 'Animal Character'
      : 'Character Name',
    identity: {
      subjectType: includeAnimalReminder ? 'animal' : 'stylized',
      speciesOrLabel: includeAnimalReminder
        ? currentProfile.identity?.speciesOrLabel || 'Animal / Furry Creature'
        : 'Anime Character / Realistic Portrait / Animal',
      mouthStyle: includeAnimalReminder
        ? currentProfile.identity?.mouthStyle === 'cat' ||
          currentProfile.identity?.mouthStyle === 'muzzle' ||
          currentProfile.identity?.mouthStyle === 'bunny' ||
          currentProfile.identity?.mouthStyle === 'beak'
          ? currentProfile.identity.mouthStyle
          : 'muzzle'
        : 'anime',
    },
    landmarks: {
      leftEye: { x: 385, y: 405 },
      rightEye: { x: 615, y: 405 },
      leftEyeInner: { x: 428, y: 408 },
      leftEyeOuter: { x: 342, y: 402 },
      leftEyeTop: { x: 385, y: 382 },
      leftEyeBottom: { x: 385, y: 426 },
      leftBrowInner: { x: 432, y: 350 },
      leftBrowPeak: { x: 382, y: 336 },
      leftBrowTail: { x: 330, y: 354 },
      rightEyeInner: { x: 572, y: 408 },
      rightEyeOuter: { x: 658, y: 402 },
      rightEyeTop: { x: 615, y: 382 },
      rightEyeBottom: { x: 615, y: 426 },
      rightBrowInner: { x: 568, y: 350 },
      rightBrowPeak: { x: 618, y: 336 },
      rightBrowTail: { x: 670, y: 354 },
      mouthLeft: { x: 438, y: 602 },
      mouthRight: { x: 562, y: 602 },
      upperLip: { x: 500, y: 590 },
      lowerLip: { x: 500, y: 616 },
      upperInnerLip: { x: 500, y: 600 },
      lowerInnerLip: { x: 500, y: 604 },
      mouthOpenCenter: { x: 500, y: 602 },
      chinJawLeft: { x: 382, y: 695 },
      chinLeft: { x: 444, y: 748 },
      chinBottom: { x: 500, y: 765 },
      chinRight: { x: 556, y: 748 },
      chinJawRight: { x: 618, y: 695 },
      throat: { x: 500, y: 845 },
    },
    lipSync: {
      sensitivity: 1.25,
      verticalSensitivity: 1.0,
      horizontalSensitivity: 1.0,
      smoothing: 0.35,
      mouthResponse: 1.0,
      mouthDamping: 0.35,
      visualLeadFrames: 1.15,
      teethBalance: 1.0,
      teethGap: 1.0,
    },
    oral: {
      dentalConfig: {
        upperShow: true,
        lowerShow: false,
        teethOffsetZ: 0,
        archLinked: true,
        gumHueShift: 0,
        enamelBright: 1.0,
        gumColor: 'auto',
        gumStyle: 'natural',
        gumConfig: {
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
        },
        cavityColor: 'auto',
        cavityStyle: 'anime-cel',
        tongueColor: 'auto',
        tongueStyle: 'anime-flat',
        tongueConfig: {
          visible: true,
          widthScale: 1.0,
          lengthScale: 1.0,
          tipWidthScale: 1.0,
          tipSharpness: 0.25,
          forkDepth: 0.0,
          sulcusDepth: 0.65,
          sheenIntensity: 1.0,
          restHeight: 0.0,
          motionPreset: 'natural',
          liftGain: 1.0,
          curlGain: 1.0,
          bladeGain: 1.0,
          protrusionGain: 1.0,
          flattenInRound: 1.0,
          archSlopeGain: 1.0,
          thicknessGain: 1.0,
          motionSmoothness: 0.35,
          microDrift: 1.0,
        },
        upper: [
          { id: 'L4', enabled: true, type: 'normal', widthScale: 0.9, heightScale: 0.9, offsetX: 0, offsetY: 0, tiltDeg: 0, pointiness: 0.1 },
          { id: 'L3', enabled: true, type: 'normal', widthScale: 0.95, heightScale: 1.0, offsetX: 0, offsetY: 0.05, tiltDeg: 0, pointiness: 0.35 },
          { id: 'L2', enabled: true, type: 'normal', widthScale: 0.92, heightScale: 0.96, offsetX: 0, offsetY: 0, tiltDeg: 0, pointiness: 0.05 },
          { id: 'L1', enabled: true, type: 'normal', widthScale: 1.05, heightScale: 1.0, offsetX: 0, offsetY: 0, tiltDeg: 0, pointiness: 0.02 },
          { id: 'R1', enabled: true, type: 'normal', widthScale: 1.05, heightScale: 1.0, offsetX: 0, offsetY: 0, tiltDeg: 0, pointiness: 0.02 },
          { id: 'R2', enabled: true, type: 'normal', widthScale: 0.92, heightScale: 0.96, offsetX: 0, offsetY: 0, tiltDeg: 0, pointiness: 0.05 },
          { id: 'R3', enabled: true, type: 'normal', widthScale: 0.95, heightScale: 1.0, offsetX: 0, offsetY: 0.05, tiltDeg: 0, pointiness: 0.35 },
          { id: 'R4', enabled: true, type: 'normal', widthScale: 0.9, heightScale: 0.9, offsetX: 0, offsetY: 0, tiltDeg: 0, pointiness: 0.1 },
        ],
        lower: [
          { id: 'L4', enabled: true, type: 'normal', widthScale: 0.9, heightScale: 0.9, offsetX: 0, offsetY: 0, tiltDeg: 0, pointiness: 0.05 },
          { id: 'L3', enabled: true, type: 'normal', widthScale: 0.92, heightScale: 0.95, offsetX: 0, offsetY: 0, tiltDeg: 0, pointiness: 0.25 },
          { id: 'L2', enabled: true, type: 'normal', widthScale: 0.9, heightScale: 0.92, offsetX: 0, offsetY: 0, tiltDeg: 0, pointiness: 0.04 },
          { id: 'L1', enabled: true, type: 'normal', widthScale: 0.92, heightScale: 0.92, offsetX: 0, offsetY: 0, tiltDeg: 0, pointiness: 0.02 },
          { id: 'R1', enabled: true, type: 'normal', widthScale: 0.92, heightScale: 0.92, offsetX: 0, offsetY: 0, tiltDeg: 0, pointiness: 0.02 },
          { id: 'R2', enabled: true, type: 'normal', widthScale: 0.9, heightScale: 0.92, offsetX: 0, offsetY: 0, tiltDeg: 0, pointiness: 0.04 },
          { id: 'R3', enabled: true, type: 'normal', widthScale: 0.92, heightScale: 0.95, offsetX: 0, offsetY: 0, tiltDeg: 0, pointiness: 0.25 },
          { id: 'R4', enabled: true, type: 'normal', widthScale: 0.9, heightScale: 0.9, offsetX: 0, offsetY: 0, tiltDeg: 0, pointiness: 0.05 },
        ],
      },
      mouthExpressiveConfig: {
        bigLaugh: {
          widthBoost: 1.35,
          cornerLift: 1.35,
          upperTeethReveal: 1.3,
          cheekLift: 1.25,
          idleAmount: 0.0,
          emotionCoupling: 0.7,
        },
        oPucker: {
          pinchStrength: 1.35,
          ringRoundness: 1.35,
          lipProtrusion: 1.3,
          teethRecession: 0.78,
          idleAmount: 0.0,
          emotionCoupling: 0.4,
        },
        speechSkin: { ...DEFAULT_SPEECH_SKIN_CONFIG },
      },
      mouthPerspective: includeSideReminder
        ? {
            enabled: true,
            yawDeg: ctxFlags.effectiveYawDeg !== 0 ? ctxFlags.effectiveYawDeg : 45,
            pitchDeg: ctxFlags.effectivePitchDeg,
            jawFollowChin: currentProfile.oral?.mouthPerspective?.jawFollowChin ?? 0.85,
            teethTongueSync: currentProfile.oral?.mouthPerspective?.teethTongueSync ?? 0.9,
            farSideDampen: currentProfile.oral?.mouthPerspective?.farSideDampen ?? 0.78,
          }
        : {
            enabled: false,
            yawDeg: 0,
            pitchDeg: 0,
            jawFollowChin: 0.85,
            teethTongueSync: 0.9,
            farSideDampen: 0.78,
          },
      throatConfig: {
        enabled: true,
        intensity: 1.0,
        radiusScale: 1.0,
        submentalPull: 0.9,
        pitchFollow: 1.0,
        adamsApple: 1.0,
        neckFrontFlatRatio: 0.33,
      },
    },
    eyesAndBrows: {
      leftEyeRadius: 0.06,
      rightEyeRadius: 0.06,
      leftIrisScale: 1.0,
      rightIrisScale: 1.0,
      syncBothEyes: true,
      eyebrowRaise: 0.0,
      browLidCoupling: 1.0,
      leftEyeConfig: {
        eyelidClosure: 0,
        maxEyelidClosure: 1,
        pupilOffsetX: 0,
        pupilOffsetY: 0,
        maskPreset: 'circle',
        mask: {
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
        eyeStyle: 'standard',
        eyelidColor: 'auto',
        eyelidShadow: 1.0,
        irisColor: 'auto',
        scleraColor: 'auto',
      },
      rightEyeConfig: {
        eyelidClosure: 0,
        maxEyelidClosure: 1,
        pupilOffsetX: 0,
        pupilOffsetY: 0,
        maskPreset: 'circle',
        mask: {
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
        eyeStyle: 'standard',
        eyelidColor: 'auto',
        eyelidShadow: 1.0,
        irisColor: 'auto',
        scleraColor: 'auto',
      },
      eyebrowConfig: {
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
      },
      glassesConfig: {
        enabled: false,
        preset: 'rectangular',
        rimThickness: 12,
        bridgeWidth: 9,
        bridgeYOffset: -0.35,
        templeLength: 26,
        halfRimTopOnly: false,
        preserveOverlay: true,
        left: { cx: 385, cy: 405, rx: 68, ry: 44, cornerRadius: 0.35, tiltDeg: 0 },
        right: { cx: 615, cy: 405, rx: 68, ry: 44, cornerRadius: 0.35, tiltDeg: 0 },
      },
    },
    expression: {
      autoExpression: true,
      defaultExpression: 'neutral',
      emotionIntensity: 0.6,
      emotionTransitionMs: 500,
      vfxMode: 'auto-emotion',
      emotionOcularMap: {},
    },
    voice: {
      defaultLanguage: 'auto',
      ttsVoice: 'Kore',
      ttsStyle: 'Friendly, articulate, conversational',
      browserPitch: 1.0,
      browserRate: 1.0,
      voiceTimbre: {
        preset: 'original',
        pitchSemitones: 0,
        lowGainDb: 0,
        midGainDb: 0,
        highGainDb: 0,
        robotMix: 0,
      },
    },
    stageAndBody: {
      avatarScale: 1.0,
      avatarOffsetY: 0,
      backdropMode: 'ambient-blur',
      heartbeatEnabled: true,
      heartbeatBpm: 72,
      gesturesEnabled: true,
      gestureIntensity: 1.0,
      bodyMotionEnabled: false,
      bodyMotionMode: 'tentacles',
      bodyMotionIntensity: 1.0,
      subtitlesEnabled: true,
      subtitleStyle: 'classic',
      bodyRig: {
        detected: true,
        hasVisibleArms: true,
        source: 'manual',
        overallConfidence: 0.9,
        skinningBlendWidth: 0.28,
        ikEnabled: true,
        bindingMode: 'unified-mesh',
        childOfSpineWeight: 1.0,
        customSkinningWeights: {
          shoulderAnchorFalloff: 0.22,
          elbowFalloff: 0.28,
          wristFalloff: 0.32,
          torsoRootBlend: 0.65,
        },
        partVisibility: {
          leftArm: true,
          rightArm: true,
          leftHand: true,
          rightHand: true,
        },
        anchors: {
          neck: { x: 500, y: 785 },
          chestCenter: { x: 500, y: 865 },
          pelvis: { x: 500, y: 975 },
          leftArm: {
            shoulder: { x: 375, y: 830 },
            upperArmEdge: { x: 392, y: 804 },
            armpit: { x: 406, y: 862 },
            elbow: { x: 318, y: 890 },
            wrist: { x: 345, y: 942 },
            palmCenter: { x: 350, y: 960 },
            upperArmWidth: 34,
            forearmWidth: 28,
            handRadius: 28,
            sleeveLengthRatio: 0.85,
            handedness: 'left',
            poseClass: 'neutral',
            confidence: 0.85,
            visible: true,
            zLayer: 'front-of-torso',
            handKeypoints: {
              wrist: { x: 345, y: 942 },
              thumbMcp: { x: 357, y: 948 },
              thumbPip: { x: 365, y: 958 },
              thumbDip: { x: 369, y: 968 },
              thumbTip: { x: 372, y: 977 },
              indexMcp: { x: 358, y: 964 },
              indexPip: { x: 360, y: 977 },
              indexDip: { x: 361, y: 987 },
              indexTip: { x: 362, y: 995 },
              middleMcp: { x: 351, y: 966 },
              middlePip: { x: 352, y: 980 },
              middleDip: { x: 352, y: 990 },
              middleTip: { x: 353, y: 998 },
              ringMcp: { x: 344, y: 964 },
              ringPip: { x: 343, y: 977 },
              ringDip: { x: 343, y: 987 },
              ringTip: { x: 343, y: 995 },
              pinkyMcp: { x: 337, y: 961 },
              pinkyPip: { x: 335, y: 972 },
              pinkyDip: { x: 334, y: 980 },
              pinkyTip: { x: 333, y: 987 },
            },
          },
          rightArm: {
            shoulder: { x: 625, y: 830 },
            upperArmEdge: { x: 608, y: 804 },
            armpit: { x: 594, y: 862 },
            elbow: { x: 682, y: 890 },
            wrist: { x: 655, y: 942 },
            palmCenter: { x: 650, y: 960 },
            upperArmWidth: 34,
            forearmWidth: 28,
            handRadius: 28,
            sleeveLengthRatio: 0.85,
            handedness: 'right',
            poseClass: 'neutral',
            confidence: 0.85,
            visible: true,
            zLayer: 'front-of-torso',
            handKeypoints: {
              wrist: { x: 655, y: 942 },
              thumbMcp: { x: 643, y: 948 },
              thumbPip: { x: 635, y: 958 },
              thumbDip: { x: 631, y: 968 },
              thumbTip: { x: 628, y: 977 },
              indexMcp: { x: 642, y: 964 },
              indexPip: { x: 640, y: 977 },
              indexDip: { x: 639, y: 987 },
              indexTip: { x: 638, y: 995 },
              middleMcp: { x: 649, y: 966 },
              middlePip: { x: 648, y: 980 },
              middleDip: { x: 648, y: 990 },
              middleTip: { x: 647, y: 998 },
              ringMcp: { x: 656, y: 964 },
              ringPip: { x: 657, y: 977 },
              ringDip: { x: 657, y: 987 },
              ringTip: { x: 657, y: 995 },
              pinkyMcp: { x: 663, y: 961 },
              pinkyPip: { x: 665, y: 972 },
              pinkyDip: { x: 666, y: 980 },
              pinkyTip: { x: 667, y: 987 },
            },
          },
          leftLeg: {
            hip: { x: 435, y: 980 },
            knee: { x: 425, y: 1040 },
            ankle: { x: 420, y: 1100 },
            footCenter: { x: 415, y: 1115 },
            thighWidth: 38,
            shinWidth: 32,
            footRadius: 30,
            side: 'left',
            confidence: 0.85,
            visible: true,
            zLayer: 'front-of-torso',
          },
          rightLeg: {
            hip: { x: 565, y: 980 },
            knee: { x: 575, y: 1040 },
            ankle: { x: 580, y: 1100 },
            footCenter: { x: 585, y: 1115 },
            thighWidth: 38,
            shinWidth: 32,
            footRadius: 30,
            side: 'right',
            confidence: 0.85,
            visible: true,
            zLayer: 'front-of-torso',
          },
        },
      },
      animations: [
        {
          id: 'warm-greeting',
          name: 'Warm Greeting Wave',
          category: 'greeting',
          durationSec: 2.8,
          loop: false,
          keyframes: [
            {
              t: 0.0,
              spine: { leanX: 0, leanY: 0, tiltDeg: 0, scale: 1.0 },
              head: { yaw: 0, pitch: 0, rollDeg: 0 },
              rightArm: { wristOffset: { x: 0, y: 0 }, shoulderLift: 0, poseClass: 'neutral', zLayer: 'front-of-torso' },
              browLift: 0,
            },
            {
              t: 0.35,
              spine: { leanX: 2.5, leanY: -1.5, tiltDeg: 1.2, scale: 1.015 },
              head: { yaw: -0.06, pitch: -0.05, rollDeg: 1.5 },
              rightArm: { wristOffset: { x: 35, y: -90 }, shoulderLift: 7, wristWaveDeg: 12, poseClass: 'waving', zLayer: 'front-of-torso' },
              browLift: 0.45,
            },
            {
              t: 0.65,
              spine: { leanX: 2.0, leanY: -1.8, tiltDeg: 1.0, scale: 1.018 },
              head: { yaw: -0.04, pitch: 0.03, rollDeg: -1.0 },
              rightArm: { wristOffset: { x: 40, y: -105 }, shoulderLift: 7.5, wristWaveDeg: -12, poseClass: 'waving', zLayer: 'front-of-torso' },
              browLift: 0.45,
            },
            {
              t: 1.0,
              spine: { leanX: 0, leanY: 0, tiltDeg: 0, scale: 1.0 },
              head: { yaw: 0, pitch: 0, rollDeg: 0 },
              rightArm: { wristOffset: { x: 0, y: 0 }, shoulderLift: 0, wristWaveDeg: 0, poseClass: 'neutral', zLayer: 'front-of-torso' },
              browLift: 0,
            },
          ],
        },
        {
          id: 'thinking-pose',
          name: 'Thoughtful Chin-Touch',
          category: 'action',
          durationSec: 3.2,
          loop: false,
          keyframes: [
            {
              t: 0.0,
              spine: { leanX: 0, leanY: 0, tiltDeg: 0, scale: 1.0 },
              head: { yaw: 0, pitch: 0, rollDeg: 0 },
              rightArm: { wristOffset: { x: 0, y: 0 }, shoulderLift: 0, poseClass: 'neutral' },
              browLift: 0,
            },
            {
              t: 0.4,
              spine: { leanX: 4.5, leanY: -1.2, tiltDeg: -2.0, scale: 1.01 },
              head: { yaw: 0.12, pitch: -0.08, rollDeg: -3.0 },
              rightArm: { wristOffset: { x: -48, y: -115 }, shoulderLift: 5.5, poseClass: 'chin-touch', zLayer: 'front-of-torso' },
              browLift: 0.3,
            },
            {
              t: 1.0,
              spine: { leanX: 0, leanY: 0, tiltDeg: 0, scale: 1.0 },
              head: { yaw: 0, pitch: 0, rollDeg: 0 },
              rightArm: { wristOffset: { x: 0, y: 0 }, shoulderLift: 0, poseClass: 'neutral' },
              browLift: 0,
            },
          ],
        },
      ],
      activeAnimationId: 'warm-greeting',
    },
  };

  return `# Task: Analyze Portrait Image & Generate Complete \`avatar.json\` Profile

You are an expert computer-vision facial rigger, 2D skeletal rigger, Live2D character artist, and audio-visual persona designer.
Inspect the attached portrait image carefully and generate a complete, precise \`avatar.json\` profile (\`$schema: "voxframe.avatar.v2"\`) with facial landmarks, oral config, **complete 2D skeletal body rigging**, and **character-specific animations** so the user can import it directly and apply it immediately to this exact image.
${sideReminderBlock}${animalReminderBlock}${noteBlock}
## 1. Coordinate System Rules (CRITICAL)
- All anchor coordinates use **0..1000 normalized coordinates** (top-left = \`{ "x": 0, "y": 0 }\`, bottom-right = \`{ "x": 1000, "y": 1000 }\`).${rectCropNote}
- **Viewer-Space Left vs Right Consistency**:
  - Face: \`leftEye\` = eye on the **VIEWER'S LEFT** (\`x < 500\` for centered face), \`rightEye\` = eye on the **VIEWER'S RIGHT** (\`x > 500\`).
  - Body & Limbs (matches \`templateJson\` and the rig solver):
    - \`leftArm\` / \`leftLeg\` = limb rooted on the **VIEWER'S LEFT** side of the torso (\`shoulder.x < chestCenter.x\`, \`hip.x < pelvis.x\`).
    - \`rightArm\` / \`rightLeg\` = limb rooted on the **VIEWER'S RIGHT** side of the torso (\`shoulder.x > chestCenter.x\`, \`hip.x > pelvis.x\`).
    - Only allow a wrist to cross \`chestCenter.x\` if that arm visibly crosses the chest (\`occludedBy: "crossed-hand"\`).
    - **Sub-Pixel Precision**: Measure pupil centers, eye aperture contours (base \`Inner/Outer/Top/Bottom\`, plus optional fine \`UpperLidQ1/Q2\`, \`LowerLidQ1/Q2\`, and \`UpperLidExtra\`/\`LowerLidExtra\` up to 24 total contour anchors/eye with \`leftEyeContourActive\`/\`rightEyeContourActive: true\`), oval/offset iris edges (\`IrisLeft/Right/Top/Bottom\` with \`leftIrisContourActive\`/\`rightIrisContourActive: true\`), eyebrow splines (\`Inner/Peak/Tail\` + optional \`BrowExtra\` up to 15 pts/brow), lip line (\`mouthLeft\`, \`mouthRight\`, \`upperLip\`, \`lowerLip\`, plus optional curved \`upperLipLeft/Right\`, \`lowerLipLeft/Right\`, and \`upperLipExtra\`/\`lowerLipExtra\` up to 32 total lip contour anchors — for thin closed/single-line mouths, upper & lower lip anchors can share identical \`(x, y)\` coordinates along the closed lip slit), **5-point mandibular jawline contour** (\`chinJawLeft\` at left gonial/jaw corner -> \`chinLeft\` at left lateral chin -> \`chinBottom\` at true underside of chin -> \`chinRight\` -> \`chinJawRight\` at right jaw corner), \`throat\` (thyroid prominence / Adam's apple / upper anterior neck midway below \`chinBottom\` and above shirt collar or clavicle, never overlapping chest clothing), **upper shoulder-root borders (\`upperArmEdge\`)**, **armpit creases (\`armpit\`)**, and **all 21 finger joints (\`handKeypoints\`)** directly from the character's actual pixels!

## 2. How to Choose Style & Rig Parameters from the Image
1. \`identity\`:
   - \`subjectType\`: \`"human"\` (real photo/3D realistic), \`"animal"\` (cat, dog, bird, furry, creature), or \`"stylized"\` (anime, 2D illustration, cartoon, chibi).
   - \`mouthStyle\`: \`"lips"\` (realistic photo), \`"cat"\` (cat / feline ω-shaped :3 mouth or catgirl), \`"muzzle"\` (dog/fox/wolf snout), \`"bunny"\` (rabbit/hamster Y-cleft mouth), \`"beak"\` (bird/owl), \`"anime"\` (anime/2D), \`"chibi"\` (Q-version/cute), or \`"cartoon"\` (Western toon).
2. \`eyesAndBrows\`:
   - Estimate \`leftEyeRadius\` / \`rightEyeRadius\` relative to canvas width (typically \`0.035..0.05\` for realistic humans, \`0.065..0.11\` for anime/chibi big eyes).
   - Pick \`eyeStyle\`: \`"standard" | "anime" | "chibi" | "cartoon"\` and \`maskPreset\`: \`"circle" | "almond" | "cat" | "droopy" | "anime" | "narrow"\` (use \`"circle"\` for round eyes; when activating \`UpperLidQ1/Q2\` and \`LowerLidQ1/Q2\`, trace the true circular/curved arc ~0.86 of peak height above the corners so round eyes never flatten at the shoulders).
   - For \`"native-lid"\` eye rendering (recommended when preserving original portrait eyes & double eyelids), place \`left/rightHiddenLidInner\`, \`left/rightHiddenLid\`, \`left/rightHiddenLidOuter\` on the clean pretarsal upper-lid skin band just above \`UpperLid\` and strictly below/along the double-eyelid crease (typically ~4–14 px above the lash rim in 0..1000 coords, never up across the crease or into the eyebrow) so blinking translates clean pretarsal skin downward without distorting double eyelids or round eye shapes, and anchor \`left/rightIrisLeft/Right/Top/Bottom\` (\`left/rightIrisContourActive: true\`) strictly around the outer rim of the whole eyeball (in viewer coordinates: \`IrisLeft\` at smaller X, \`IrisRight\` at larger X, \`IrisTop\` above, \`IrisBottom\` below) with \`left/rightEye\` coinciding with their exact 4-point midpoint so real-pupil left/right/up/down gaze movement shifts cleanly inside the eye aperture with zero misalignment, distortion, or lash smearing.
   - Set \`leftEyeConfig.scleraColor\` / \`rightEyeConfig.scleraColor\` (\`"auto"\` for natural sampled sclera, or \`"#rrggbb"\` to customize eyeball base/sclera color — e.g. crisp white \`"#ffffff"\`, warm cream \`"#f7efe2"\`, or stylized dark sclera \`"#14161e"\`), alongside \`irisColor\` and \`eyelidColor\`.
   - For **3/4 or side-profile portraits**, configure per-eye \`leftEyeConfig.perspectiveOcclusion\` / \`rightEyeConfig.perspectiveOcclusion\` (\`{ enabled: true, side: "inner" | "outer", inset: 0..0.75, angleDeg: -35..35, curvature: -0.6..0.6 }\`) on the **far eye** only so the portion hidden behind the nose bridge or facial contour is clipped cleanly during blinking, gaze tracking, and corneal foreshortening.
   - If character wears glasses, set \`glassesConfig.enabled = true\` and accurately fit \`left\` & \`right\` lens frames (\`cx, cy, rx, ry, cornerRadius, tiltDeg\`) + \`preset\`: \`"round" | "oval" | "rectangular" | "square" | "cat-eye" | "half-rim"\`.
   - Optional \`lashConfig\`: \`{ enabled, style: "natural"|"wispy"|"anime"|"dramatic"|"lower-accent", length, density, thickness, curl, outerFlare, lowerLashes, lowerLength, color, opacity }\`.
   - Configure \`eyebrowConfig.subBrowMuscleDeform: true\`, \`glabellaTightness\` (\`0.0..2.0\`; \`0.9..1.25\` realistic human for natural procerus/corrugator nasal-root tightening & subtle creases when angry/furrowed, \`0.45..0.8\` clean anime), \`periocularTension\` (\`0.0..2.0\`; \`0.9..1.2\` human for orbicularis lateral compression, Duchenne pretarsal lower-lid cushion & supraorbital hood linkage, \`0.5..0.8\` stylized), and \`browLidCoupling\` (\`0.8..1.35\`) alongside accurate brow splines (\`Inner/Peak/Tail\`) and upper/lower lid anchors so live vocal prosody organically drives frontalis brow beats, corrugator/procerus nasal-root tightening, Duchenne lower-eyelid squints, and malar cheek lift + natural speaking head turns/nods.
3. \`oral\` (Anatomical Teeth, Scalloped Gums, Cavity, Hydrostat Tongue Spatial Rules, Per-Viseme Tuning, Throat Micro-Motion & Side-Angle Camera):
   - \`dentalConfig\`:
     - Fixed 4-layer oral pipeline (\`oral cavity bottom -> tongue -> teeth -> lips top\`). Upper teeth attach to and track the upper lip, lower teeth attach to and track the lower lip and TMJ-hinged mandible, while the tongue layer pivots strictly from its deep posterior pharyngeal root (\`tongueRoot_Y\` resting low at closed jaw, arching UP and FORWARD into a 3D S-curve spatial slope with transverse U-valley pinch and exposed 3D thickness skirt when \`jawOpen\` increases, staged oral darkness reveal before full emergence, and hard-clamped strictly within upper/lower teeth boundaries).
     - Cute anime girl / catgirl: \`cavityStyle: "anime-cel"\`, \`tongueStyle: "anime-flat"\`, \`"cute-round"\`, \`"heart"\`, or \`"cat-rough"\`, set \`L3\`/\`R3\` tooth \`type: "fang"\` or snaggletooth if appropriate!
     - Vampire / demon / monster / reptile: \`gumStyle: "dark-anime"\`, \`cavityStyle: "shadowed"\`, \`tongueStyle: "forked"\` or \`"pointed"\` (or sharp fangs on \`L3/R3\`, with \`tongueConfig.forkDepth: 0.35..0.75\` / \`tipSharpness: 0.55..0.95\`).
     - Realistic human (continuous muscular dorsum-to-tip tongue anatomy with posterior faucial pillar anchoring, circumvallate papillae & sulcus terminalis, jaw-coupled S-curve arch slope & transverse U-valley, muscular hydrostat thickness bulge & 3D skirt, curved mandibular/interdental contact shadows, ventral sublingual veins/folds/plica fimbriata/frenulum with continuous raise/curl blending, 3/4 yaw foreshortening, and curvature-tracking wet salivary sheen): \`gumStyle: "natural"\`, \`cavityStyle: "natural-depth"\`, \`tongueStyle: "anatomical"\`.
     - Colors (\`gumColor\`, \`cavityColor\`, \`tongueColor\`): use \`"auto"\` for standard natural tones or \`"#rrggbb"\` for stylized hues.
     - \`teethOffsetZ\` (\`-0.20..1.20\`, default \`0\`) recesses the dental arches deeper inside the oral cavity with natural perspective narrowing and cavity ambient shading (individual teeth also accept optional \`offsetZ\` in \`-0.30..0.85\`). \`archLinked\` (default \`true\`) + optional \`upperArchCurve\` / \`lowerArchCurve\` (\`widthScale: 0.65..1.45, depthScale: 0.30..2.00, curveSpan: 0.50..1.40, smileCurveY: -1.50..2.00, depthLift: 0..2.00, archPower: -0.60..0.80, offsetY: -0.80..0.80, pitchTilt: -1.00..1.00, spacingScale: 0.55..1.35\`) shape entire-row arch width, depth curvature, smile/Spee curve, square vs V-tapered profile, vertical row height, occlusal pitch tilt, and tooth spacing inside cached sprites with zero lip-sync impact. \`gumConfig\` (\`show, heightScale, papillaLength, scallopDepth, opacity, sheenIntensity, rootGlow, frenulumStrength, marginShadow, vestibuleShadow, stippleTexture, offsetY\`) parameterizes anatomical gingiva inside the cached teeth sprites with zero lip-sync impact.
     - \`tongueConfig\` (Independent Tongue Layer & Muscular Hydrostat Rules with differentiated tip-vs-body phase stagger and continuous raise/curl blending; maintains constant volume strictly inside the inner dental arch with zero impact on lip-sync performance or timing): customize \`visible\`, \`widthScale\` (0.5..1.55), \`lengthScale\` (0.55..1.5), \`tipWidthScale\` (0.45..1.55), \`tipSharpness\` (0..1), \`forkDepth\` (0..1), \`sulcusDepth\` (0..2), \`sheenIntensity\` (0..2), \`restHeight\` (-0.65..0.65 — sets vertical 舌位 independently of teeth/lips), and phoneme-coupled motion rules \`motionPreset\` (\`"natural" | "crisp" | "gentle" | "expressive" | "minimal"\`), \`liftGain\` (alveolar \`d/t/n/l\`), \`curlGain\` (signed \`tongueCurl\` \`-1..+1\`: \`+\` retroflex \`zh/ch/sh/r\`, \`-\` downward mandibular slope \`aa/eh/th\`), \`bladeGain\` (palatal \`i/e/j/q/x\`), \`protrusionGain\` (interdental \`th\`), \`flattenInRound\` (rounded \`o/u\` lowering), \`archSlopeGain\` (0..2 jaw-coupled arch spatial slope & U-valley height), \`thicknessGain\` (0..2 3D lateral/ventral thickness rim exposure), \`motionSmoothness\` (0..1 tongue-only smoothing), and \`microDrift\` (0..2).
   - \`mouthExpressiveConfig.oPucker\` & \`visemeTuning\` (Outer-to-Inner Lip Ring Mesh, 3D Volumetric Protrusion & Forward-O):
      - Accurate outer vermilion borders (\`upperLip\`, \`lowerLip\`, \`upperLipLeft/Right\`, \`lowerLipLeft/Right\`) vs inner opening rim (\`upperInnerLip\`, \`lowerInnerLip\`) form a continuous lip ring mesh outside the mouth aperture (inner vertices match the opening rim, thickness tapers strictly to 0 where upper and lower lips meet at \`mouthLeft\`/\`mouthRight\`, pout/O thickens and protrudes forward while smile stretches thin): coupled with the **5-point mandible contour** (\`chinJawLeft, chinLeft, chinBottom, chinRight, chinJawRight\`) acting as the **primary driver** that lowers the entire lower-lip-to-chin mass in 2-phase TMJ condylar hinge rotation, while upper-lip lift (~2:8), Cupid's bow, smooth unpinned corners, orbicularis perimeter narrowing, thinned bilabial compression, labiodental F/V lower-lip tuck, mentalis chin-pad elevation, and viscoelastic cheek fat-pad inertia work as coordinated **auxiliary drivers** (zero lag).
     - Tune \`oPucker\` (\`pinchStrength: 0.9..1.45\`, \`ringRoundness: 0.9..1.45\`, \`lipProtrusion: 0.9..1.45\`, \`teethRecession: 0.65..1.0\`) for vertical-oval \`oh\` and pursed forward \`oo\`/\`ü\` lip pouting, and optionally populate \`visemeTuning\` (\`aa, eh, ee, oh, oo, fv, th, dtnl, zh, lr, bpm\`) via \`{ opennessScale: 0.5..1.75, widthScale: 0.55..1.65, roundnessOffset: -0.45..0.55, tongueLiftOffset: -0.60..0.75, tongueCurlOffset?: -0.60..0.75, tongueBladeOffset?: -0.60..0.75, tongueProtrusionOffset?: -0.60..0.75, edgeAnchors?: { ml?, ulL?, ul?, ulR?, mr?, llR?, ll?, llL?, extraPoints?: [{ id, rim: "upper"|"lower", t: 0.04..0.96, du, dv }] } }\`, plus optional \`emotionMouthShapes\` (\`{ [expression]: { enabled, presetId?, label?, pose?: { openness, spread, roundness, lipPress, labiodental }, strength: 0..1, speechBlend: 0.15..0.30, edgeAnchors?: VisemeEdgeAnchors } }\`) for realistic expression-linked custom mouth shapes that attenuate cleanly during live speech.
   - \`throatConfig\` (Laryngeal & Anterior-Neck Micro-Motion + 3D Adam's Apple & Front Neck Flatness):
     - Set \`{ enabled: true, intensity: 0.85..1.25, radiusScale: 0.8..1.35, submentalPull: 0.7..1.2, pitchFollow: 0.8..1.25, adamsApple: 0..2.5, neckFrontFlatRatio: 0..0.80 }\` for exposed necks (default \`neckFrontFlatRatio: 0.33\` flattens the front 1/3 of the neck cylinder while keeping rounded sides/back; widen to \`0.45..0.65\` for broader stylized throats or reduce toward \`0..0.20\` for rounder necks; male portraits with prominent Adam's apple can use \`intensity: 1.15..1.35\` and \`adamsApple: 1.3..1.9\`; female/child/smooth stylized necks use \`adamsApple: 0..0.75\`; high collars/scarves/furry creatures use \`intensity: 0.45..0.75\` or \`enabled: false\` if neck is completely hidden by armor/prop).
   - \`lipSync\` (Pronunciation Rhythm, Directional Sensitivity, Staggered Coarticulation & Unhurried Pacing):
     - Keep \`visualLeadFrames\` around \`0.75..1.5\` (\`1.15\` = +46ms anticipatory coarticulation), \`smoothing: 0.30..0.42\`, \`mouthResponse: 0.90..1.15\`, and \`mouthDamping: 0.30..0.45\` so staggered jaw-first -> lip-shape -> corner-settle (~15–30ms), direct cross-syllable coarticulation (without snapping back to rest on <200ms pauses), diphthong glides (\`ai/ao/ou/ei\`), and crisp 50–80ms \`b/p/m\` closures flow naturally without hurried snapping or chatter. Tune directional responsiveness via \`sensitivity\` (\`0..3.0\`, default \`1.25\` master), \`verticalSensitivity\` (\`0..2.5\`, default \`1.0\` — scales jaw drop & vertical aperture), and \`horizontalSensitivity\` (\`0..2.5\`, default \`1.0\` — scales lip corner spread, smile stretch & O/U width pursing). Live transition (\`mouth.transition.*\`), rendering performance (\`mouth.perf.*\`), and filter/spring dynamics (\`mouth.dynamics.*\`) controls live in Calibration → Kinematics and persist separately via \`tuningStore\`.
   - \`mouthPerspective\` (Optional Side-Profile Lip-Sync):
     - If the portrait faces straight ahead: \`enabled: false, yawDeg: 0, pitchDeg: 0\`.
     - If the portrait is turned 3/4 or full side-profile: set \`enabled: true\`, estimate \`yawDeg\` (\`-90..+90\`; e.g. \`±25..55\` for 3/4 view, \`-90\` for full left-facing profile, \`+90\` for full right-facing profile), and \`pitchDeg\` (\`-35..+35\`). In side profiles, place \`mouthLeft\` / \`mouthRight\` with the rear corner at the cheek commissure and the front corner at the outer lip silhouette tip so the hinged jaw, 3D teeth/tongue, and 3D 'O'/protruded lip silhouette align cleanly.
    - \`headSphere\` (Optional 3D Head Turning & Pitch — keep \`enabled: false\` unless 3D head rotation is enabled):
      - Fit \`cx, cy, rx, ry\` to enclose the entire head, crown hair, forehead, temples, ears, and chin (never crop mid-forehead or leave out ears), and place the 3D rotation center (\`pivotX, pivotY\`) at the anatomical skull-base / lower-jaw-earlobe hinge (roughly aligned vertically with the gonial jaw corner slightly above \`chinBottom.y\`, never down on the chest or collarbone) so pitching up/down and turning remain realistic without chin detachment or vertical stretching.
4. \`stageAndBody.bodyRig\` (HIGH-PRECISION 2D Rigging, Upper Shoulder & Armpit Boundaries, 21-Joint Finger Skeleton & Seamless Skinning):
   - **Binding Mode & Anti-Splitting Weight Discipline**:
     - \`bindingMode\`: choose \`"unified-mesh"\` (merged mesh + continuous polar LBS skinning so skin/cloth moves organically with zero blockiness) for cloth/organic characters, OR \`"hierarchical-child-of"\` (keeps rigid limb segments parented via \`Child Of\` spine constraint + seamless joint caps) for armored/mecha/segmented designs.
     - \`childOfSpineWeight\`: \`0..1\` (use \`1.0\` so shoulders/arms follow torso breathing & lean without detaching).
     - \`skinningBlendWidth\`: \`0.10..0.50\` (default \`0.28\`; use \`0.28..0.38\` for smooth joint falloff).
     - \`customSkinningWeights\`: \`{ shoulderAnchorFalloff (0.05..0.60, default 0.22), elbowFalloff (0.08..0.70, default 0.28), wristFalloff (0.08..0.70, default 0.32), torsoRootBlend (0.00..1.00, default 0.65) }\`. Keep smooth \`0.3..0.5\` weight blending across elbow/wrist/finger boundaries so distal segments bend organically rather than snapping like stiff rods; increase \`torsoRootBlend\` (\`0.70..0.85\`) & \`shoulderAnchorFalloff\` (\`0.25..0.38\`) for wide/flowing sleeves, or lower \`torsoRootBlend\` (\`0.35..0.50\`) for slim sleeveless arms so shoulders lift overhead cleanly.
   - **Spine**: detect \`neck\` (base of throat), \`chestCenter\` (sternum midpoint), and \`pelvis\` (lower torso/hip). If torso extends below the frame, extrapolate \`pelvis\` naturally below \`chestCenter\` (e.g. y 920..980).
   - **Shoulder, Upper Edge & Armpit Precision (CRITICAL)**:
     - \`shoulder\`: exact humeral head / upper-arm rotation pivot inside the shoulder cap (never out on puffed sleeve ruffles or too close to the neck).
     - \`upperArmEdge\`: **MANDATORY** upper border anchor at the arm's starting end where the shoulder cap meets the shoulder slope / collar / neck edge (typically inward toward \`neck\` by \`~0.28–0.50 × upperArmWidth\` and slightly above \`shoulder.y\` by \`~0.65–0.85 × upperArmWidth\`).
     - \`armpit\`: **MANDATORY** exact axillary crease / underarm skin-or-clothing fold where the inner upper arm separates from the lateral chest/ribcage wall (typically inward toward \`chestCenter\` by \`~0.65–0.90 × upperArmWidth\` and down below \`shoulder.y\` by \`~0.85–1.0 × upperArmWidth\`, sitting directly on the V-fold between arm and torso).
     - **Why \`upperArmEdge\` & \`armpit\` matter**: The engine builds the shoulder-neck/torso protection boundary and \`upperArmEdge -> shoulder -> armpit\` seam directly from these two anchors so waving or raising an arm never pulls, smears, or erases neck, collar, or torso pixels!
   - **Elbow, Carpal Wrist & Palm (\`elbow\`, \`wrist\`, \`palmCenter\`)**:
     - \`elbow\`: true anatomical elbow hinge crease.
     - \`wrist\`: strictly at the narrow anatomical carpal wrist crease / palm heel where the forearm meets the hand (NEVER place \`wrist\` back on a sleeve cuff, watch, or mid-forearm, and NEVER drift into mid-palm!).
     - \`palmCenter\`: geometric midpoint of the palm between \`wrist\` and \`middleMcp\`.
     - \`upperArmWidth\` (typically 24..42), \`forearmWidth\` (20..36), \`handRadius\` (22..38), \`sleeveLengthRatio\` (\`0..1\`, fraction along \`shoulder -> wrist\` where sleeve cuff ends).
   - **21-Joint Finger Skeleton (\`handKeypoints\`) & Custom Digit Count Precision (CRITICAL)**:
     - Whenever an arm/hand is visible (\`visible: true\`), set \`fingerCount\` (\`0..5\`, default \`5\` for humans, \`1..4\` for birds/animals/cartoons with fewer digits/claws, \`0\` for smooth paws/mittens/flippers) and \`enabledFingers\` (\`{ thumb, index, middle, ring, pinky }\` booleans matching visible digits). Populate \`handKeypoints\`: \`wrist\` (EXACT same coordinates as \`arm.wrist\`) plus \`Mcp -> Pip -> Dip -> Tip\` for all active digits (with reasonable fallback coords inside palm for disabled digits).
     - **Joint Placement & Palm Overlap**:
       - Place \`indexMcp\`, \`middleMcp\`, \`ringMcp\`, \`pinkyMcp\` along the transverse knuckle arch slightly embedded in the top edge of the palm so each independent finger sub-mesh overlaps the palm base cleanly and never cracks or tears when rotating in 2D.
       - Place \`Pip\` at the exact proximal interphalangeal bend crease and \`Dip\` at the exact distal interphalangeal crease — **never collapse \`Dip\` onto \`Tip\` or \`Pip\`**, even when fingers are curled or foreshortened! Maintain natural phalanx segment progression (\`Mcp->Pip\` > \`Pip->Dip\` >= \`Dip->Tip\`).
       - Place \`Tip\` on the visible fingertip silhouette edge (do not overshoot into background).
       - **Thumb (\`thumbMcp -> thumbPip -> thumbDip -> thumbTip\`)**: anchor \`thumbMcp\` on the radial thenar base near \`wrist\`, follow the inward/outward opposable thumb arc, and ensure \`thumb\` bends toward the palm center while the 4 fingers (\`index..pinky\`) bend toward the thumb side.
       - **5th Digit (\`pinky\`) Strict Rule**: always trace \`pinkyMcp -> pinkyPip -> pinkyDip -> pinkyTip\` along the outer ulnar edge opposite the thumb — never skip it or stack it onto \`ring\`!
     - \`poseClass\`: one of \`"open-palm" | "fist" | "pointing" | "counting" | "palm-up" | "waving" | "chin-touch" | "pinch" | "neutral"\`.
     - \`zLayer\`: \`"front-of-torso"\` if the arm/hand rests in front of the body/clothes, or \`"behind-torso"\` if the arm is occluded behind the torso or back.
     - \`visible\`: \`true\` if arm/hand is visible in frame; \`false\` if tightly cropped headshot (fallback joints will be provided).
   - **Legs (\`leftLeg\` / \`rightLeg\`)**:
     - If legs are visible (full-body or 3/4 character), detect \`hip\`, \`knee\`, \`ankle\`, \`footCenter\`, \`thighWidth\`, \`shinWidth\`, \`footRadius\`, and set \`visible: true\`. For upper-body bust/headshots, set \`visible: false\`.
5. \`stageAndBody.animations\` (Character-Specific Animation Clips Generation):
   - **Generate 2 to 4 custom animation clips (\`RigAnimationClip\`)** that specifically match this character's persona, role, and emotion:
     - E.g., if cute girl/vtuber/idol: generate an iconic cheerful greeting wave (\`warm-greeting\`), playful head-tilt bounce, or bashful pose.
     - If warrior/hero/knight: generate an alert chest-thump stance or victorious cheer (\`victory-cheer\`).
     - If scholar/thinker/gentleman: generate a contemplative chin-touch (\`thinking-pose\`) or polite bow (\`respectful-bow\`).
     - If chibi mascot/creature: generate a bouncy happy dance (\`chibi-bounce\`).
   - Each animation contains keyframes with \`t\` (0..1), \`spine\` (\`leanX\`, \`leanY\`, \`tiltDeg\`, \`scale\`), \`head\` (\`yaw\`, \`pitch\`, \`rollDeg\`), \`leftArm\` / \`rightArm\` (\`wristOffset: {x, y}\`, \`shoulderLift\`, \`wristWaveDeg\`, \`poseClass\`), and \`browLift\`.
6. \`voice\`:
   - Pick \`ttsVoice\` matching perceived persona: \`"Kore"\` (bright female/warm), \`"Zephyr"\` (gentle/airy), \`"Puck"\` (lively/youthful), \`"Charon"\` (deep/calm male), \`"Fenrir"\` (bold/husky).
   - Pick \`voiceTimbre.preset\`: \`"original" | "anime" | "cartoon" | "shonen" | "deep" | "robot" | "radio" | "deceptive"\`.

## 3. Target \`avatar.json\` Template
Replace the example coordinates and settings below with values matched to the attached portrait:
\`\`\`json
${JSON.stringify(templateJson, null, 2)}
\`\`\`

## 4. Strict Output Format
Respond ONLY with a single valid JSON block (\`\`\`json ... \`\`\`) matching the structure above (do not add extra commentary outside the code block) so the user can copy-paste or save as \`avatar.json\` and immediately apply it to their current portrait.`;
}

