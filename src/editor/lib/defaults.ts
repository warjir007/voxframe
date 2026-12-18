// Default state factories and small pure helpers.
// Split from App.tsx (behaviour-preserving modularization).
import { loadDefaultAnchorId, loadSavedAnchorConfigs } from '../../core/anchorStorage';
import { DEFAULT_EMOTION_OCULAR_MAP, clampEmotionOcularMapping } from '../../player/api/ocularExpression';
import { AVATAR_PRESETS } from '../../core/presets';
import { AvatarExpression, BodyRigState, EmotionOcularConfigMap, EmotionOcularMapping, FaceLandmarks, SavedAnchorConfig } from '../../core/types';

export function sanitizeEmotionOcularMap(raw: unknown): EmotionOcularConfigMap {
  if (!raw || typeof raw !== 'object') return {};
  const result: EmotionOcularConfigMap = {};
  const rec = raw as Record<string, Partial<EmotionOcularMapping> | undefined>;
  const keys = Object.keys(rec);
  for (let i = 0; i < keys.length; i++) {
    const k = keys[i];
    if (rec[k] && typeof rec[k] === 'object') {
      const def = DEFAULT_EMOTION_OCULAR_MAP[k as AvatarExpression] ?? DEFAULT_EMOTION_OCULAR_MAP.neutral;
      result[k as AvatarExpression] = clampEmotionOcularMapping(rec[k], def);
    }
  }
  return result;
}

export const DEFAULT_MANUAL_LANDMARKS: FaceLandmarks = {
  leftEye: { x: 430, y: 360 },
  rightEye: { x: 570, y: 360 },
  mouthLeft: { x: 452, y: 472 },
  upperLip: { x: 500, y: 465 },
  mouthRight: { x: 548, y: 472 },
  lowerLip: { x: 500, y: 484 },
  chinBottom: { x: 500, y: 548 },
};

export function formatDuration(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export function cloneBodyRig(rig: BodyRigState): BodyRigState {
  try {
    return structuredClone(rig);
  } catch {
    return JSON.parse(JSON.stringify(rig));
  }
}

export function resolveInitialAnchorSetup(): {
  savedAnchors: SavedAnchorConfig[];
  defaultAnchorId: string | null;
  defaultConfig: SavedAnchorConfig | null;
  preset: (typeof AVATAR_PRESETS)[number];
} {
  const savedAnchors = loadSavedAnchorConfigs();
  const storedDefaultId = loadDefaultAnchorId();
  const defaultConfig = storedDefaultId
    ? savedAnchors.find((c) => c.id === storedDefaultId) ?? null
    : null;
  const matchingPreset = defaultConfig
    ? AVATAR_PRESETS.find((p) => p.id === defaultConfig.presetId) ?? AVATAR_PRESETS[0]
    : AVATAR_PRESETS[0];
  return {
    savedAnchors,
    defaultAnchorId: defaultConfig ? defaultConfig.id : null,
    defaultConfig,
    preset: matchingPreset,
  };
}
