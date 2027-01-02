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
    tuning: {
      ...(input.paramTuning ? { paramTuning: { ...input.paramTuning } } : {}),
      ...(typeof input.speechPlaybackSpeed === 'number'
        ? { speechPlaybackSpeed: input.speechPlaybackSpeed }
        : {}),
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
  const tuningGroup = (parsed.tuning && typeof parsed.tuning === 'object'
    ? parsed.tuning
    : {}) as Record<string, unknown>;
  const rawParamTuning = tuningGroup.paramTuning ?? parsed.paramTuning;
  let paramTuning: Record<string, number> | undefined;
  if (rawParamTuning && typeof rawParamTuning === 'object' && !Array.isArray(rawParamTuning)) {
    paramTuning = {};
    for (const [k, v] of Object.entries(rawParamTuning as Record<string, unknown>)) {
      if (Object.keys(paramTuning).length >= 256) break;
      if (typeof v === 'number' && Number.isFinite(v) && k.length <= 80) paramTuning[k] = v;
    }
  }
  const speechPlaybackSpeed = clampOpt(
    tuningGroup.speechPlaybackSpeed ?? parsed.speechPlaybackSpeed,
    0.25,
    1.0
  );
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
      paramTuning,
      speechPlaybackSpeed,
    },
  };
}
