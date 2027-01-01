// Split from anchorStorage.ts (behaviour-preserving modularization): mouthConfig responsibility.
import { clampNum, isValidPoint, roundSub } from './core';
import {
  AvatarExpression,
  EmotionMouthShapeConfig,
  EmotionMouthShapeMap,
  EmotionMouthShapePose,
  SpeechSkinConfig,
  BigLaughConfig,
  FaceLandmarks,
  MouthExpressiveConfig,
  MouthPerspectiveConfig,
  OPuckerConfig,
  Point2D,
  ThroatMotionConfig,
  VisemeEdgeAnchorKey,
  VisemeEdgeAnchors,
  VisemeEdgeRim,
  VisemeExtraEdgeAnchor,
  VisemeTuningEntry,
  VisemeTuningId,
  VisemeTuningMap,
} from '../types';

export const VISEME_TUNING_IDS: readonly VisemeTuningId[] = [
  'aa',
  'eh',
  'ee',
  'oh',
  'oo',
  'fv',
  'th',
  'dtnl',
  'zh',
  'lr',
  'bpm',
] as const;

export const VISEME_EDGE_ANCHOR_KEYS: readonly VisemeEdgeAnchorKey[] = [
  'ml',
  'ulL',
  'ul',
  'ulR',
  'mr',
  'llR',
  'll',
  'llL',
] as const;

export const VISEME_EDGE_ANCHOR_LABELS: Record<VisemeEdgeAnchorKey, string> = {
  ml: '左嘴角',
  ulL: '左上唇',
  ul: '上唇中',
  ulR: '右上唇',
  mr: '右嘴角',
  llR: '右下唇',
  ll: '下唇中',
  llL: '左下唇',
};

export const VISEME_EDGE_ANCHOR_MIRROR: Record<VisemeEdgeAnchorKey, VisemeEdgeAnchorKey> = {
  ml: 'mr',
  mr: 'ml',
  ulL: 'ulR',
  ulR: 'ulL',
  llL: 'llR',
  llR: 'llL',
  ul: 'ul',
  ll: 'll',
};

export const MAX_VISEME_EXTRA_EDGE_ANCHORS = 16;

export function clampVisemeEdgeAnchors(raw: unknown): VisemeEdgeAnchors | undefined {
  if (!raw) return undefined;

  let out: VisemeEdgeAnchors | undefined;

  // Case 1: Array of numbers (e.g. 16 floats [mlU, mlV, ulLU, ulLV, ulU, ulV, ulRU, ulRV, mrU, mrV, llRU, llRV, llU, llV, llLU, llLV])
  if (Array.isArray(raw)) {
    if (raw.length >= 16 && typeof raw[0] === 'number') {
      for (let i = 0; i < VISEME_EDGE_ANCHOR_KEYS.length; i++) {
        const key = VISEME_EDGE_ANCHOR_KEYS[i];
        const du = clampNum(raw[i * 2], -0.38, 0.38, 0, 1000);
        const dv = clampNum(raw[i * 2 + 1], -0.38, 0.38, 0, 1000);
        if (Math.abs(du) >= 0.002 || Math.abs(dv) >= 0.002) {
          if (!out) out = {};
          out[key] = { du, dv };
        }
      }
      return out;
    }
    // Case 1b: Array of point objects [{ key: 'ml', du: ..., dv: ... }, ...]
    for (let i = 0; i < raw.length; i++) {
      const item = raw[i];
      if (!item || typeof item !== 'object') continue;
      const k = (item.key || item.id || item.name) as VisemeEdgeAnchorKey;
      if (VISEME_EDGE_ANCHOR_KEYS.includes(k)) {
        const du = clampNum(item.du ?? item.x ?? item.u, -0.38, 0.38, 0, 1000);
        const dv = clampNum(item.dv ?? item.y ?? item.v, -0.38, 0.38, 0, 1000);
        if (Math.abs(du) >= 0.002 || Math.abs(dv) >= 0.002) {
          if (!out) out = {};
          out[k] = { du, dv };
        }
      }
    }
    return out;
  }

  if (typeof raw !== 'object') return undefined;

  const src = raw as Record<string, unknown>;

  // Case 2: Object with anchor keys
  for (let i = 0; i < VISEME_EDGE_ANCHOR_KEYS.length; i++) {
    const key = VISEME_EDGE_ANCHOR_KEYS[i];
    const item = src[key];
    if (item && typeof item === 'object') {
      if (Array.isArray(item)) {
        // [du, dv]
        const du = clampNum(item[0], -0.38, 0.38, 0, 1000);
        const dv = clampNum(item[1], -0.38, 0.38, 0, 1000);
        if (Math.abs(du) >= 0.002 || Math.abs(dv) >= 0.002) {
          if (!out) out = {};
          out[key] = { du, dv };
        }
      } else {
        const obj = item as { du?: unknown; dv?: unknown; x?: unknown; y?: unknown; u?: unknown; v?: unknown };
        const du = clampNum(obj.du ?? obj.x ?? obj.u, -0.38, 0.38, 0, 1000);
        const dv = clampNum(obj.dv ?? obj.y ?? obj.v, -0.38, 0.38, 0, 1000);
        if (Math.abs(du) >= 0.002 || Math.abs(dv) >= 0.002) {
          if (!out) out = {};
          out[key] = { du, dv };
        }
      }
    } else {
      // Check for flat keys e.g. src.ml_du / src.ml_dv or src.mlDu / src.mlDv
      const flatDu = src[`${key}_du`] ?? src[`${key}Du`] ?? src[`${key}_x`];
      const flatDv = src[`${key}_dv`] ?? src[`${key}Dv`] ?? src[`${key}_y`];
      if (flatDu !== undefined || flatDv !== undefined) {
        const du = clampNum(flatDu, -0.38, 0.38, 0, 1000);
        const dv = clampNum(flatDv, -0.38, 0.38, 0, 1000);
        if (Math.abs(du) >= 0.002 || Math.abs(dv) >= 0.002) {
          if (!out) out = {};
          out[key] = { du, dv };
        }
      }
    }
  }

  if (Array.isArray(src.extraPoints) && src.extraPoints.length > 0) {
    const cleanExtras: VisemeExtraEdgeAnchor[] = [];
    const seenIds = new Set<string>();
    for (let i = 0; i < src.extraPoints.length && cleanExtras.length < MAX_VISEME_EXTRA_EDGE_ANCHORS; i++) {
      const rawPt = src.extraPoints[i] as Partial<VisemeExtraEdgeAnchor> | null | undefined;
      if (!rawPt || typeof rawPt !== 'object') continue;
      const rim: VisemeEdgeRim = rawPt.rim === 'lower' ? 'lower' : 'upper';
      const t = clampNum(rawPt.t, 0.04, 0.96, 0.5, 1000);
      const du = clampNum(rawPt.du ?? (rawPt as any).x, -0.38, 0.38, 0, 1000);
      const dv = clampNum(rawPt.dv ?? (rawPt as any).y, -0.38, 0.38, 0, 1000);
      const rawId = typeof rawPt.id === 'string' && rawPt.id.trim() ? rawPt.id.trim() : `${rim}-${Math.round(t * 1000)}-${i}`;
      let id = rawId;
      let suffix = 1;
      while (seenIds.has(id)) {
        id = `${rawId}_${suffix++}`;
      }
      seenIds.add(id);
      cleanExtras.push({ id, rim, t, du, dv });
    }
    cleanExtras.sort((a, b) => (a.rim !== b.rim ? (a.rim === 'upper' ? -1 : 1) : a.t - b.t));
    if (cleanExtras.length > 0) {
      if (!out) out = {};
      out.extraPoints = cleanExtras;
    }
  }
  return out;
}

export function findMirrorExtraEdgeAnchor(
  list: readonly VisemeExtraEdgeAnchor[] | undefined,
  pt: VisemeExtraEdgeAnchor
): VisemeExtraEdgeAnchor | undefined {
  if (!list || list.length === 0 || Math.abs(pt.t - 0.5) < 0.03) return undefined;
  const targetT = 1 - pt.t;
  let best: VisemeExtraEdgeAnchor | undefined;
  let bestDist = 0.045;
  for (let i = 0; i < list.length; i++) {
    const cand = list[i];
    if (cand.id === pt.id || cand.rim !== pt.rim) continue;
    const d = Math.abs(cand.t - targetT);
    if (d <= bestDist) {
      bestDist = d;
      best = cand;
    }
  }
  return best;
}

export function suggestNextVisemeExtraT(
  list: readonly VisemeExtraEdgeAnchor[] | undefined,
  rim: VisemeEdgeRim
): number {
  const occupied: number[] = [0, 0.25, 0.5, 0.75, 1];
  if (list) {
    for (let i = 0; i < list.length; i++) {
      if (list[i].rim === rim) occupied.push(list[i].t);
    }
  }
  occupied.sort((a, b) => a - b);
  let bestMid = 0.375;
  let bestGap = -1;
  for (let i = 0; i < occupied.length - 1; i++) {
    const gap = occupied[i + 1] - occupied[i];
    if (gap > bestGap) {
      bestGap = gap;
      bestMid = 0.5 * (occupied[i] + occupied[i + 1]);
    }
  }
  return clampNum(bestMid, 0.06, 0.94, 0.375, 1000);
}

export function hasDirtyVisemeEdgeAnchors(edgeAnchors?: VisemeEdgeAnchors | null): boolean {
  if (!edgeAnchors) return false;
  if (edgeAnchors.extraPoints && edgeAnchors.extraPoints.length > 0) return true;
  for (let i = 0; i < VISEME_EDGE_ANCHOR_KEYS.length; i++) {
    const pt = edgeAnchors[VISEME_EDGE_ANCHOR_KEYS[i]];
    if (pt && (Math.abs(pt.du) >= 0.002 || Math.abs(pt.dv) >= 0.002)) {
      return true;
    }
  }
  return false;
}

export function countDirtyVisemeEdgeAnchors(edgeAnchors?: VisemeEdgeAnchors | null): number {
  if (!edgeAnchors) return 0;
  let count = edgeAnchors.extraPoints ? edgeAnchors.extraPoints.length : 0;
  for (let i = 0; i < VISEME_EDGE_ANCHOR_KEYS.length; i++) {
    const pt = edgeAnchors[VISEME_EDGE_ANCHOR_KEYS[i]];
    if (pt && (Math.abs(pt.du) >= 0.002 || Math.abs(pt.dv) >= 0.002)) {
      count++;
    }
  }
  return count;
}

export function isVisemeTuningEntryDirty(e?: VisemeTuningEntry | null): boolean {
  return Boolean(
    e &&
      (Math.abs(e.opennessScale - 1) > 0.005 ||
        Math.abs(e.widthScale - 1) > 0.005 ||
        Math.abs(e.roundnessOffset) > 0.005 ||
        Math.abs(e.tongueLiftOffset) > 0.005 ||
        Math.abs(e.tongueCurlOffset ?? 0) > 0.005 ||
        Math.abs(e.tongueBladeOffset ?? 0) > 0.005 ||
        Math.abs(e.tongueProtrusionOffset ?? 0) > 0.005 ||
        hasDirtyVisemeEdgeAnchors(e.edgeAnchors))
  );
}

export const DEFAULT_VISEME_TUNING_ENTRY: VisemeTuningEntry = {
  opennessScale: 1.0,
  widthScale: 1.0,
  roundnessOffset: 0.0,
  tongueLiftOffset: 0.0,
  tongueCurlOffset: 0.0,
  tongueBladeOffset: 0.0,
  tongueProtrusionOffset: 0.0,
};

export function clampVisemeTuningEntry(raw: unknown): VisemeTuningEntry {
  const src = (raw && typeof raw === 'object' ? raw : {}) as Partial<VisemeTuningEntry>;
  const edgeAnchors = clampVisemeEdgeAnchors(src.edgeAnchors);
  return {
    opennessScale: clampNum(src.opennessScale, 0.5, 1.75, 1.0, 100),
    widthScale: clampNum(src.widthScale, 0.55, 1.65, 1.0, 100),
    roundnessOffset: clampNum(src.roundnessOffset, -0.45, 0.55, 0.0, 100),
    tongueLiftOffset: clampNum(src.tongueLiftOffset, -0.6, 0.75, 0.0, 100),
    tongueCurlOffset: clampNum(src.tongueCurlOffset, -0.6, 0.75, 0.0, 100),
    tongueBladeOffset: clampNum(src.tongueBladeOffset, -0.6, 0.75, 0.0, 100),
    tongueProtrusionOffset: clampNum(src.tongueProtrusionOffset, -0.6, 0.85, 0.0, 100),
    ...(edgeAnchors ? { edgeAnchors } : {}),
  };
}

export function clampVisemeTuningMap(raw: unknown): VisemeTuningMap | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const src = raw as Partial<Record<VisemeTuningId, unknown>>;
  let result: VisemeTuningMap | undefined;
  for (let i = 0; i < VISEME_TUNING_IDS.length; i++) {
    const id = VISEME_TUNING_IDS[i];
    const entryRaw = src[id];
    if (!entryRaw || typeof entryRaw !== 'object') continue;
    const clamped = clampVisemeTuningEntry(entryRaw);
    if (isVisemeTuningEntryDirty(clamped)) {
      if (!result) result = {};
      result[id] = clamped;
    }
  }
  return result;
}

export const DEFAULT_BIG_LAUGH_CONFIG: BigLaughConfig = {
  widthBoost: 1.35,
  cornerLift: 1.35,
  upperTeethReveal: 1.30,
  cheekLift: 1.25,
  idleAmount: 0.0,
  emotionCoupling: 0.70,
};

export const DEFAULT_O_PUCKER_CONFIG: OPuckerConfig = {
  pinchStrength: 1.35,
  ringRoundness: 1.35,
  lipProtrusion: 1.30,
  teethRecession: 0.78,
  idleAmount: 0.0,
  emotionCoupling: 0.40,
  roundSensitivity: 1.0,
};

export const DEFAULT_SPEECH_SKIN_CONFIG: SpeechSkinConfig = {
  jawMobility: 1, lipElasticity: 1, sealPressure: 1, teethExposure: 1,
  tongueMobility: 1, cornerBias: 0, articulation: 1,
  enabled: true,
  cornerCoupling: 1.0,
  cheekCoupling: 1.0,
  microWrinkles: false,
  wrinkleIntensity: 1.0,
  muscleCouplingSensitivity: 1.0,
  cornerMusclePull: 1.0,
};

export const DEFAULT_MOUTH_EXPRESSIVE_CONFIG: MouthExpressiveConfig = {
  bigLaugh: { ...DEFAULT_BIG_LAUGH_CONFIG },
  oPucker: { ...DEFAULT_O_PUCKER_CONFIG },
  speechSkin: { ...DEFAULT_SPEECH_SKIN_CONFIG },
};

export function clampEmotionMouthShapePose(raw: unknown): EmotionMouthShapePose | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const src = raw as Partial<EmotionMouthShapePose>;
  return {
    openness: clampNum(src.openness, 0, 1.05, 0, 100),
    spread: clampNum(src.spread, -1, 1, 0, 100),
    roundness: clampNum(src.roundness, 0, 1, 0, 100),
    lipPress: clampNum(src.lipPress, 0, 1, 0, 100),
    labiodental: clampNum(src.labiodental, 0, 1, 0, 100),
  };
}

export function clampEmotionMouthShapeConfig(raw: unknown): EmotionMouthShapeConfig | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const src = raw as Partial<EmotionMouthShapeConfig>;
  const pose = clampEmotionMouthShapePose(src.pose);
  const edgeAnchors = clampVisemeEdgeAnchors(src.edgeAnchors);
  const presetId =
    typeof src.presetId === 'string' && src.presetId.trim()
      ? src.presetId.trim().slice(0, 48)
      : undefined;
  const label =
    typeof src.label === 'string' && src.label.trim()
      ? src.label.trim().slice(0, 40)
      : undefined;
  return {
    enabled: Boolean(src.enabled),
    ...(presetId ? { presetId } : {}),
    ...(label ? { label } : {}),
    ...(pose ? { pose } : {}),
    strength: clampNum(src.strength, 0, 1, 0.9, 100),
    speechBlend: clampNum(src.speechBlend, 0, 1, 0.22, 100),
    ...(edgeAnchors ? { edgeAnchors } : {}),
  };
}

export function clampEmotionMouthShapeMap(raw: unknown): EmotionMouthShapeMap | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const src = raw as Record<string, unknown>;
  let result: EmotionMouthShapeMap | undefined;
  const keys = Object.keys(src);
  for (let i = 0; i < keys.length; i++) {
    const key = keys[i].trim();
    if (!key || key.length > 48) continue;
    const clamped = clampEmotionMouthShapeConfig(src[keys[i]]);
    if (!clamped) continue;
    // Persist entries that are enabled OR carry user-defined pose/anchors
    if (clamped.enabled || clamped.pose || clamped.edgeAnchors) {
      if (!result) result = {};
      result[key as AvatarExpression] = clamped;
    }
  }
  return result;
}

export function clampMouthExpressiveConfig(raw: unknown): MouthExpressiveConfig {
  const src = (raw && typeof raw === 'object' ? raw : {}) as Partial<MouthExpressiveConfig>;
  const rawLaugh = (src.bigLaugh && typeof src.bigLaugh === 'object' ? src.bigLaugh : {}) as Partial<BigLaughConfig>;
  const rawPucker = (src.oPucker && typeof src.oPucker === 'object' ? src.oPucker : {}) as Partial<OPuckerConfig>;
  const rawSpeechSkin = (
    src.speechSkin && typeof src.speechSkin === 'object' ? src.speechSkin : {}
  ) as Partial<SpeechSkinConfig>;
  const visemeTuning = clampVisemeTuningMap(src.visemeTuning);
  const emotionMouthShapes = clampEmotionMouthShapeMap(src.emotionMouthShapes);
  return {
    bigLaugh: {
      widthBoost: clampNum(rawLaugh.widthBoost, 0.7, 2.2, DEFAULT_BIG_LAUGH_CONFIG.widthBoost, 100),
      cornerLift: clampNum(rawLaugh.cornerLift, 0, 2.5, DEFAULT_BIG_LAUGH_CONFIG.cornerLift, 100),
      upperTeethReveal: clampNum(rawLaugh.upperTeethReveal, 0, 2.2, DEFAULT_BIG_LAUGH_CONFIG.upperTeethReveal, 100),
      cheekLift: clampNum(rawLaugh.cheekLift, 0, 2.2, DEFAULT_BIG_LAUGH_CONFIG.cheekLift, 100),
      idleAmount: clampNum(rawLaugh.idleAmount, 0, 1.0, DEFAULT_BIG_LAUGH_CONFIG.idleAmount, 100),
      emotionCoupling: clampNum(rawLaugh.emotionCoupling, 0, 1.5, DEFAULT_BIG_LAUGH_CONFIG.emotionCoupling, 100),
    },
    oPucker: {
      pinchStrength: clampNum(rawPucker.pinchStrength, 0.4, 2.2, DEFAULT_O_PUCKER_CONFIG.pinchStrength, 100),
      ringRoundness: clampNum(rawPucker.ringRoundness, 0.4, 2.2, DEFAULT_O_PUCKER_CONFIG.ringRoundness, 100),
      lipProtrusion: clampNum(rawPucker.lipProtrusion, 0, 2.2, DEFAULT_O_PUCKER_CONFIG.lipProtrusion, 100),
      teethRecession: clampNum(rawPucker.teethRecession, 0, 1.0, DEFAULT_O_PUCKER_CONFIG.teethRecession, 100),
      idleAmount: clampNum(rawPucker.idleAmount, 0, 1.0, DEFAULT_O_PUCKER_CONFIG.idleAmount, 100),
      emotionCoupling: clampNum(rawPucker.emotionCoupling, 0, 1.5, DEFAULT_O_PUCKER_CONFIG.emotionCoupling, 100),
      roundSensitivity: clampNum(rawPucker.roundSensitivity, 0, 2.5, 1.0, 100),
    },
    speechSkin: {
      jawMobility: clampNum(rawSpeechSkin.jawMobility, 0.75, 1.2, 1),
      lipElasticity: clampNum(rawSpeechSkin.lipElasticity, 0.5, 1.5, 1),
      sealPressure: clampNum(rawSpeechSkin.sealPressure, 0.7, 1.3, 1),
      teethExposure: clampNum(rawSpeechSkin.teethExposure, 0.6, 1.4, 1),
      tongueMobility: clampNum(rawSpeechSkin.tongueMobility, 0.7, 1.3, 1),
      cornerBias: clampNum(rawSpeechSkin.cornerBias, -0.2, 0.2, 0),
      articulation: clampNum(rawSpeechSkin.articulation, 0.7, 1.3, 1),
      enabled:
        typeof rawSpeechSkin.enabled === 'boolean'
          ? rawSpeechSkin.enabled
          : DEFAULT_SPEECH_SKIN_CONFIG.enabled,
      cornerCoupling: clampNum(
        rawSpeechSkin.cornerCoupling,
        0,
        2,
        DEFAULT_SPEECH_SKIN_CONFIG.cornerCoupling,
        100
      ),
      cheekCoupling: clampNum(
        rawSpeechSkin.cheekCoupling,
        0,
        2,
        DEFAULT_SPEECH_SKIN_CONFIG.cheekCoupling,
        100
      ),
      microWrinkles:
        typeof rawSpeechSkin.microWrinkles === 'boolean'
          ? rawSpeechSkin.microWrinkles
          : DEFAULT_SPEECH_SKIN_CONFIG.microWrinkles,
      wrinkleIntensity: clampNum(
        rawSpeechSkin.wrinkleIntensity,
        0,
        2,
        DEFAULT_SPEECH_SKIN_CONFIG.wrinkleIntensity,
        100
      ),
      muscleCouplingSensitivity: clampNum(
        rawSpeechSkin.muscleCouplingSensitivity,
        0,
        2,
        DEFAULT_SPEECH_SKIN_CONFIG.muscleCouplingSensitivity ?? 1.0,
        100
      ),
      cornerMusclePull: clampNum(
        rawSpeechSkin.cornerMusclePull,
        0,
        2,
        DEFAULT_SPEECH_SKIN_CONFIG.cornerMusclePull ?? 1.0,
        100
      ),
    },
    ...(visemeTuning ? { visemeTuning } : {}),
    ...(emotionMouthShapes ? { emotionMouthShapes } : {}),
  };
}

export const clampedMouthExpressiveCache = new WeakMap<MouthExpressiveConfig, MouthExpressiveConfig>();

export function getMouthExpressiveConfigFast(
  raw?: MouthExpressiveConfig | null
): MouthExpressiveConfig {
  if (!raw) return DEFAULT_MOUTH_EXPRESSIVE_CONFIG;
  let cached = clampedMouthExpressiveCache.get(raw);
  if (!cached) {
    cached = clampMouthExpressiveConfig(raw);
    clampedMouthExpressiveCache.set(raw, cached);
  }
  return cached;
}

export const DEFAULT_MOUTH_PERSPECTIVE_CONFIG: MouthPerspectiveConfig = {
  enabled: false,
  yawDeg: 0,
  pitchDeg: 0,
  jawFollowChin: 0.85,
  teethTongueSync: 0.9,
  farSideDampen: 0.78,
};

export function clampMouthPerspectiveConfig(raw: unknown): MouthPerspectiveConfig {
  const src = (raw && typeof raw === 'object' ? raw : {}) as Partial<MouthPerspectiveConfig>;
  return {
    enabled: Boolean(src.enabled),
    yawDeg: clampNum(src.yawDeg, -90, 90, DEFAULT_MOUTH_PERSPECTIVE_CONFIG.yawDeg, 10),
    pitchDeg: clampNum(src.pitchDeg, -35, 35, DEFAULT_MOUTH_PERSPECTIVE_CONFIG.pitchDeg, 10),
    jawFollowChin: clampNum(
      src.jawFollowChin,
      0,
      1,
      DEFAULT_MOUTH_PERSPECTIVE_CONFIG.jawFollowChin,
      100
    ),
    teethTongueSync: clampNum(
      src.teethTongueSync,
      0,
      1,
      DEFAULT_MOUTH_PERSPECTIVE_CONFIG.teethTongueSync,
      100
    ),
    farSideDampen: clampNum(
      src.farSideDampen,
      0,
      1,
      DEFAULT_MOUTH_PERSPECTIVE_CONFIG.farSideDampen,
      100
    ),
  };
}

export const clampedMouthPerspCache = new WeakMap<MouthPerspectiveConfig, MouthPerspectiveConfig>();

/**
 * Zero-allocation cached accessor for optional off-axis/side mouth perspective sync in 60fps loop.
 * Fast-exits immediately when disabled so frontal portraits incur zero overhead.
 */
export function getMouthPerspectiveConfigFast(
  lm: Pick<FaceLandmarks, 'mouthPerspective'> | null | undefined
): MouthPerspectiveConfig {
  const raw = lm?.mouthPerspective;
  if (!raw || !raw.enabled) return DEFAULT_MOUTH_PERSPECTIVE_CONFIG;
  let cached = clampedMouthPerspCache.get(raw);
  if (!cached) {
    cached = clampMouthPerspectiveConfig(raw);
    clampedMouthPerspCache.set(raw, cached);
  }
  return cached;
}

export function getMouthPerspectiveConfig(
  lm: Pick<FaceLandmarks, 'mouthPerspective'> | null | undefined
): MouthPerspectiveConfig {
  if (!lm?.mouthPerspective) {
    return { ...DEFAULT_MOUTH_PERSPECTIVE_CONFIG };
  }
  return clampMouthPerspectiveConfig(lm.mouthPerspective);
}

export const DEFAULT_THROAT_CONFIG: ThroatMotionConfig = {
  enabled: true,
  intensity: 1.0,
  radiusScale: 1.0,
  submentalPull: 0.85,
  pitchFollow: 1.0,
  adamsApple: 1.0,
  neckFrontFlatRatio: 0.33,
};

export function clampThroatConfig(raw: unknown): ThroatMotionConfig {
  const src = (raw && typeof raw === 'object' ? raw : {}) as Partial<ThroatMotionConfig>;
  const chinMaskUrl =
    typeof src.chinProtectMaskDataUrl === 'string' &&
    src.chinProtectMaskDataUrl.startsWith('data:image/')
      ? src.chinProtectMaskDataUrl
      : undefined;
  return {
    enabled: src.enabled !== false,
    intensity: clampNum(src.intensity, 0, 2.0, DEFAULT_THROAT_CONFIG.intensity, 100),
    radiusScale: clampNum(src.radiusScale, 0.5, 1.8, DEFAULT_THROAT_CONFIG.radiusScale, 100),
    submentalPull: clampNum(src.submentalPull, 0, 1.5, DEFAULT_THROAT_CONFIG.submentalPull, 100),
    pitchFollow: clampNum(src.pitchFollow, 0, 1.5, DEFAULT_THROAT_CONFIG.pitchFollow, 100),
    adamsApple: clampNum(src.adamsApple, 0, 2.5, DEFAULT_THROAT_CONFIG.adamsApple ?? 1.0, 100),
    neckFrontFlatRatio: clampNum(
      src.neckFrontFlatRatio,
      0,
      0.8,
      DEFAULT_THROAT_CONFIG.neckFrontFlatRatio ?? 0.33,
      100,
    ),
    ...(chinMaskUrl ? { chinProtectMaskDataUrl: chinMaskUrl } : {}),
    ...(typeof src.chinProtectMaskEnabled === 'boolean'
      ? { chinProtectMaskEnabled: src.chinProtectMaskEnabled }
      : {}),
  };
}

export const clampedThroatConfigCache = new WeakMap<ThroatMotionConfig, ThroatMotionConfig>();

/**
 * Zero-allocation cached accessor for optional speech throat/larynx micro-motion config at 60fps.
 */
export function getThroatConfigFast(
  lm: Pick<FaceLandmarks, 'throatConfig'> | null | undefined
): ThroatMotionConfig {
  const raw = lm?.throatConfig;
  if (!raw) return DEFAULT_THROAT_CONFIG;
  let cached = clampedThroatConfigCache.get(raw);
  if (!cached) {
    cached = clampThroatConfig(raw);
    clampedThroatConfigCache.set(raw, cached);
  }
  return cached;
}

export function getThroatConfig(
  lm: Pick<FaceLandmarks, 'throatConfig'> | null | undefined
): ThroatMotionConfig {
  if (!lm?.throatConfig) {
    return { ...DEFAULT_THROAT_CONFIG };
  }
  return clampThroatConfig(lm.throatConfig);
}

export function deriveThroatAnchor(lm: FaceLandmarks): Point2D {
  if (isValidPoint(lm.throat)) {
    return { ...lm.throat };
  }
  const le = lm.leftEye ?? { x: 385, y: 405 };
  const re = lm.rightEye ?? { x: 615, y: 405 };
  const chin = lm.chinBottom ?? { x: 500, y: 765 };
  const eyeMidX = (le.x + re.x) * 0.5;
  const eyeMidY = (le.y + re.y) * 0.5;
  const faceDx = chin.x - eyeMidX;
  const faceDy = chin.y - eyeMidY;
  const faceH = Math.max(40, Math.hypot(faceDx, faceDy));
  const ux = faceDx / faceH;
  const uy = faceDy / faceH;
  const drop = Math.max(16, Math.min(130, faceH * 0.24));
  return {
    x: Math.max(10, Math.min(990, roundSub(chin.x + ux * drop))),
    y: Math.max(10, Math.min(990, roundSub(chin.y + uy * drop))),
  };
}

/**
 * Estimates horizontal yaw (-90..+90 deg) and vertical pitch (-35..+35 deg) from placed facial anchors.
 * Negative yawDeg = face looking left (left half foreshortened / full left profile at -90); positive = facing right.
 */
export function estimateMouthPerspectiveFromLandmarks(
  lm: FaceLandmarks
): { yawDeg: number; pitchDeg: number } {
  const ml = lm.mouthLeft;
  const mr = lm.mouthRight;
  const ul = lm.upperLip;
  const ll = lm.lowerLip;
  const le = lm.leftEye;
  const re = lm.rightEye;
  const chin = lm.chinBottom;

  const mouthDx = mr.x - ml.x;
  const mouthDy = mr.y - ml.y;
  const mouthW = Math.max(12, Math.hypot(mouthDx, mouthDy));
  const ux = mouthDx / mouthW;
  const uy = mouthDy / mouthW;

  // 1) Lip half-width asymmetry around upper/lower lip midline (most direct 3/4 mouth foreshortening cue)
  const lipMidX = (ul.x + ll.x) * 0.5;
  const lipMidY = (ul.y + ll.y) * 0.5;
  const chordMidX = (ml.x + mr.x) * 0.5;
  const chordMidY = (ml.y + mr.y) * 0.5;
  const projMidOffset = (lipMidX - chordMidX) * ux + (lipMidY - chordMidY) * uy;
  // Negative offset = lip midpoint closer to mouthLeft (facing left)
  const lipAsym = Math.max(-0.9, Math.min(0.9, (projMidOffset / (mouthW * 0.5)) * 1.45));

  // 2) Eye chord vs mouth projection offset (captures 3/4 face turn even when lip anchors sit near chord midpoint)
  const eyeDx = re.x - le.x;
  const eyeDy = re.y - le.y;
  const eyeSpan = Math.max(18, Math.hypot(eyeDx, eyeDy));
  const ex = eyeDx / eyeSpan;
  const ey = eyeDy / eyeSpan;
  const eyeMidX = (le.x + re.x) * 0.5;
  const eyeMidY = (le.y + re.y) * 0.5;
  const mouthShiftFromEyes =
    ((lipMidX - eyeMidX) * ex + (lipMidY - eyeMidY) * ey) / (eyeSpan * 0.5);

  // 3) Eye width asymmetry if explicit inner/outer points exist
  let eyeWidthAsym = 0;
  if (lm.leftEyeOuter && lm.leftEyeInner && lm.rightEyeOuter && lm.rightEyeInner) {
    const lw = Math.hypot(lm.leftEyeOuter.x - lm.leftEyeInner.x, lm.leftEyeOuter.y - lm.leftEyeInner.y);
    const rw = Math.hypot(lm.rightEyeOuter.x - lm.rightEyeInner.x, lm.rightEyeOuter.y - lm.rightEyeInner.y);
    if (lw + rw > 8) {
      eyeWidthAsym = (lw - rw) / (lw + rw);
    }
  }

  // Blend cues cleanly into sin(yaw), supporting up to ±90° full side profile
  const sinYaw = Math.max(
    -1.0,
    Math.min(1.0, lipAsym * 0.72 + mouthShiftFromEyes * 0.58 + eyeWidthAsym * 0.35)
  );
  const rawYawDeg = (Math.asin(sinYaw) * 180) / Math.PI;
  const yawDeg = Math.abs(rawYawDeg) < 2.5 ? 0 : Math.round(Math.max(-90, Math.min(90, rawYawDeg)));

  // Subtle pitch cue from chin-to-mouth vs eye-to-mouth vertical ratio (0.42..0.48 is neutral)
  const eyeToMouth = Math.max(12, (lipMidY - eyeMidY) * ex - (lipMidX - eyeMidX) * ey);
  const mouthToChin = Math.max(8, (chin.y - lipMidY) * ex - (chin.x - lipMidX) * ey);
  const ratio = mouthToChin / Math.max(12, eyeToMouth);
  const rawPitchDeg = Math.max(-25, Math.min(25, (ratio - 0.52) * 34));
  const pitchDeg = Math.abs(rawPitchDeg) < 3 ? 0 : Math.round(rawPitchDeg);

  return { yawDeg, pitchDeg };
}
