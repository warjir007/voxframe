// Split from avatarProfile.ts (behaviour-preserving modularization): core responsibility.
import { SubtitleStyleOption } from './types';
import { AvatarExpression, AvatarVfxMode, BackdropMode, BodyMotionMode, DefaultLanguage, FaceLandmarks, MouthStyle, Point2D, SubjectType, VoiceOption, VoiceTimbreProfile } from '../../../core/types';
import { MAX_BROW_ANCHORS_PER_BROW, MAX_EYE_CONTOUR_ANCHORS_PER_EYE, MAX_LIP_CONTOUR_ANCHORS, clampHeadSphereConfig, sanitizeLipExtraPoints } from '../../../core/anchorStorage';
import { VOICE_TIMBRE_PRESETS, VoiceTimbrePresetId } from '../../../core/voiceTimbre';

export const AVATAR_PROFILE_SCHEMA = 'voxframe.avatar.v2' as const;

export const VALID_SUBJECT_TYPES: readonly SubjectType[] = ['human', 'animal', 'stylized'];

export const VALID_MOUTH_STYLES: readonly MouthStyle[] = [
  'lips',
  'cat',
  'muzzle',
  'bunny',
  'beak',
  'anime',
  'chibi',
  'cartoon',
];

export const VALID_VOICES: readonly VoiceOption[] = ['Kore', 'Puck', 'Charon', 'Fenrir', 'Zephyr'];

export const VALID_LANGUAGES: readonly DefaultLanguage[] = [
  'auto',
  'en-US',
  'zh-CN',
  'ja-JP',
  'ko-KR',
  'es-ES',
  'fr-FR',
  'de-DE',
];

export const VALID_BACKDROP_MODES: readonly BackdropMode[] = [
  'ambient-blur',
  'stage-gradient',
  'none',
  'transparent',
  'solid-dark',
];

export const VALID_BODY_MOTION_MODES: readonly BodyMotionMode[] = ['tentacles', 'sway', 'bounce'];

export const VALID_SUBTITLE_STYLES: readonly SubtitleStyleOption[] = ['classic', 'cinema', 'minimal'];

export const VALID_EXPRESSIONS: readonly AvatarExpression[] = [
  'neutral',
  'joy',
  'happy',
  'excited',
  'playful',
  'surprise',
  'thoughtful',
  'confused',
  'angry',
  'energy',
  'sarcastic',
  'sad',
  'shocked',
  'confident',
  'curious',
  'amused',
  'shy',
  'bored',
  'skeptical',
  'trust',
  'anxious',
  'fatigued',
  'ashamed',
  'suspicious',
];

export const VALID_VFX_MODES: readonly AvatarVfxMode[] = [
  'none',
  'auto-emotion',
  'hearts',
  'anger-vein',
  'teardrops',
  'sweatdrop',
  'shock-bolts',
  'blush-glow',
  'thought-bulb',
  'stars-aura',
  'fire',
  'rolling-eyes',
  'laser-eyes',
  'sparkles',
  'sleepy-zzz',
];

export const VALID_TIMBRE_PRESETS: readonly VoiceTimbrePresetId[] = [
  ...VOICE_TIMBRE_PRESETS.map((p) => p.id),
  'custom',
];

export function roundNum(val: number, digits = 2): number {
  const f = Math.pow(10, digits);
  return Math.round(val * f) / f;
}

export function clampOpt(val: unknown, min: number, max: number, digits = 2): number | undefined {
  if (typeof val !== 'number' || !Number.isFinite(val)) return undefined;
  return roundNum(Math.max(min, Math.min(max, val)), digits);
}

export function isPt(v: unknown): v is Point2D {
  if (!v || typeof v !== 'object') return false;
  const p = v as Record<string, unknown>;
  return (
    typeof p.x === 'number' &&
    Number.isFinite(p.x) &&
    typeof p.y === 'number' &&
    Number.isFinite(p.y)
  );
}

export const LANDMARK_POINT_KEYS: Array<keyof FaceLandmarks> = [
  'leftEye',
  'rightEye',
  'leftEyeInner',
  'leftEyeOuter',
  'leftEyeTop',
  'leftEyeBottom',
  'leftUpperLidQ1',
  'leftUpperLidQ2',
  'leftLowerLidQ1',
  'leftLowerLidQ2',
  'leftHiddenLidInner',
  'leftHiddenLid',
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
  'rightHiddenLidInner',
  'rightHiddenLid',
  'rightHiddenLidOuter',
  'rightIrisTop',
  'rightIrisBottom',
  'rightIrisLeft',
  'rightIrisRight',
  'rightBrow',
  'rightBrowInner',
  'rightBrowPeak',
  'rightBrowTail',
  'mouthLeft',
  'mouthRight',
  'innerCornerLeft',
  'innerCornerRight',
  'upperLip',
  'lowerLip',
  'upperLipLeft',
  'upperLipRight',
  'lowerLipLeft',
  'lowerLipRight',
  'upperInnerLip',
  'lowerInnerLip',
  'mouthOpenCenter',
  'chinJawLeft',
  'chinLeft',
  'chinBottom',
  'chinRight',
  'chinJawRight',
  'throat',
  'hairTop',
  'hairLeft',
  'hairRight',
  'hairBangLeft',
  'hairBangCenter',
  'hairBangRight',
  'hairTipLeft',
  'hairTipRight',
  'faceTop',
  'faceTempleLeft',
  'faceTempleRight',
  'faceCheekLeft',
  'faceCheekRight',
];

export const EXTRA_CONTOUR_POINT_KEYS = [
  'upperLipExtra',
  'lowerLipExtra',
  'leftUpperLidExtra',
  'leftLowerLidExtra',
  'leftHiddenLidExtra',
  'rightUpperLidExtra',
  'rightLowerLidExtra',
  'rightHiddenLidExtra',
  'leftBrowExtra',
  'rightBrowExtra',
  'hairExtra',
  'faceExtra',
] as const;

export const CONTOUR_FLAG_KEYS = [
  'leftEyeContourActive',
  'rightEyeContourActive',
  'leftIrisContourActive',
  'rightIrisContourActive',
  'faceContourActive',
] as const;

export function sanitizeExtraPointArray(raw: unknown, maxLen: number): Point2D[] {
  if (!Array.isArray(raw) || maxLen <= 0) return [];
  const out: Point2D[] = [];
  for (let i = 0; i < raw.length && out.length < maxLen; i++) {
    const val = raw[i];
    if (isPt(val)) {
      out.push({
        x: roundNum(Math.max(0, Math.min(1000, val.x)), 2),
        y: roundNum(Math.max(0, Math.min(1000, val.y)), 2),
      });
    }
  }
  return out;
}

export function stripNestedLandmarkConfigs(lm: FaceLandmarks): FaceLandmarks {
  const clean: Record<string, unknown> = {};
  for (const key of LANDMARK_POINT_KEYS) {
    const val = lm[key];
    if (isPt(val)) {
      clean[key] = {
        x: roundNum(Math.max(0, Math.min(1000, val.x)), 2),
        y: roundNum(Math.max(0, Math.min(1000, val.y)), 2),
      };
    }
  }
  const maxExtras = MAX_LIP_CONTOUR_ANCHORS - 8;
  const uExtra = sanitizeLipExtraPoints(lm.upperLipExtra, maxExtras);
  const lExtra = sanitizeLipExtraPoints(lm.lowerLipExtra, Math.max(0, maxExtras - uExtra.length));
  if (uExtra.length > 0) clean.upperLipExtra = uExtra;
  if (lExtra.length > 0) clean.lowerLipExtra = lExtra;

  const maxEyeExtras = MAX_EYE_CONTOUR_ANCHORS_PER_EYE - 8;
  const lUpperEyeEx = sanitizeExtraPointArray(lm.leftUpperLidExtra, maxEyeExtras);
  const lLowerEyeEx = sanitizeExtraPointArray(
    lm.leftLowerLidExtra,
    Math.max(0, maxEyeExtras - lUpperEyeEx.length)
  );
  if (lUpperEyeEx.length > 0) clean.leftUpperLidExtra = lUpperEyeEx;
  if (lLowerEyeEx.length > 0) clean.leftLowerLidExtra = lLowerEyeEx;

  const rUpperEyeEx = sanitizeExtraPointArray(lm.rightUpperLidExtra, maxEyeExtras);
  const rLowerEyeEx = sanitizeExtraPointArray(
    lm.rightLowerLidExtra,
    Math.max(0, maxEyeExtras - rUpperEyeEx.length)
  );
  if (rUpperEyeEx.length > 0) clean.rightUpperLidExtra = rUpperEyeEx;
  if (rLowerEyeEx.length > 0) clean.rightLowerLidExtra = rLowerEyeEx;

  const maxBrowExtras = MAX_BROW_ANCHORS_PER_BROW - 3;
  const lBrowEx = sanitizeExtraPointArray(lm.leftBrowExtra, maxBrowExtras);
  const rBrowEx = sanitizeExtraPointArray(lm.rightBrowExtra, maxBrowExtras);
  if (lBrowEx.length > 0) clean.leftBrowExtra = lBrowEx;
  if (rBrowEx.length > 0) clean.rightBrowExtra = rBrowEx;

  const hairEx = sanitizeExtraPointArray(lm.hairExtra, 8);
  if (hairEx.length > 0) clean.hairExtra = hairEx;
  if (lm.hairContourActive) clean.hairContourActive = true;
  if (typeof lm.hairSwayIntensity === 'number' && Number.isFinite(lm.hairSwayIntensity)) {
    clean.hairSwayIntensity = roundNum(Math.max(0, Math.min(1.5, lm.hairSwayIntensity)), 2);
  }

  const faceEx = sanitizeExtraPointArray(lm.faceExtra, 16);
  if (faceEx.length > 0) clean.faceExtra = faceEx;
  if (lm.faceContourActive) clean.faceContourActive = true;
  if (typeof lm.faceFeatherScale === 'number' && Number.isFinite(lm.faceFeatherScale)) {
    clean.faceFeatherScale = roundNum(Math.max(0.4, Math.min(2.2, lm.faceFeatherScale)), 2);
  }
  if (typeof lm.faceRigidMargin === 'number' && Number.isFinite(lm.faceRigidMargin)) {
    clean.faceRigidMargin = roundNum(Math.max(0, Math.min(60, lm.faceRigidMargin)), 2);
  }
  const cleanSphere = clampHeadSphereConfig(lm.headSphere);
  if (cleanSphere) {
    clean.headSphere = cleanSphere;
  }

  for (const flagKey of CONTOUR_FLAG_KEYS) {
    if (lm[flagKey] === true) {
      clean[flagKey] = true;
    }
  }
  if (typeof lm.eyeIrisMaskDataUrl === 'string' && lm.eyeIrisMaskDataUrl.startsWith('data:image/')) {
    clean.eyeIrisMaskDataUrl = lm.eyeIrisMaskDataUrl;
  }
  if (typeof lm.eyeIrisMaskEnabled === 'boolean') {
    clean.eyeIrisMaskEnabled = lm.eyeIrisMaskEnabled;
  }

  return clean as unknown as FaceLandmarks;
}

export function clampVoiceTimbre(raw: unknown): VoiceTimbreProfile | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const src = raw as Partial<VoiceTimbreProfile>;
  const preset =
    typeof src.preset === 'string' &&
    VALID_TIMBRE_PRESETS.includes(src.preset as VoiceTimbrePresetId)
      ? (src.preset as VoiceTimbreProfile['preset'])
      : 'custom';
  return {
    preset,
    pitchSemitones: clampOpt(src.pitchSemitones, -10, 10, 2) ?? 0,
    lowGainDb: clampOpt(src.lowGainDb, -12, 12, 2) ?? 0,
    midGainDb: clampOpt(src.midGainDb, -12, 12, 2) ?? 0,
    highGainDb: clampOpt(src.highGainDb, -12, 12, 2) ?? 0,
    robotMix: clampOpt(src.robotMix, 0, 1, 2) ?? 0,
  };
}
