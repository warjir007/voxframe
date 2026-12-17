// Split from anchorStorage.ts (behaviour-preserving modularization): mouthConfig responsibility.
import { clampNum, isValidPoint, roundSub } from './core';
import { BigLaughConfig, FaceLandmarks, MouthExpressiveConfig, MouthPerspectiveConfig, OPuckerConfig, Point2D, ThroatMotionConfig, VisemeTuningEntry, VisemeTuningId, VisemeTuningMap } from '../../types';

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
  return {
    opennessScale: clampNum(src.opennessScale, 0.5, 1.75, 1.0, 100),
    widthScale: clampNum(src.widthScale, 0.55, 1.65, 1.0, 100),
    roundnessOffset: clampNum(src.roundnessOffset, -0.45, 0.55, 0.0, 100),
    tongueLiftOffset: clampNum(src.tongueLiftOffset, -0.6, 0.75, 0.0, 100),
    tongueCurlOffset: clampNum(src.tongueCurlOffset, -0.6, 0.75, 0.0, 100),
    tongueBladeOffset: clampNum(src.tongueBladeOffset, -0.6, 0.75, 0.0, 100),
    tongueProtrusionOffset: clampNum(src.tongueProtrusionOffset, -0.5, 0.85, 0.0, 100),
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
    if (
      clamped.opennessScale !== 1.0 ||
      clamped.widthScale !== 1.0 ||
      clamped.roundnessOffset !== 0.0 ||
      clamped.tongueLiftOffset !== 0.0 ||
      (clamped.tongueCurlOffset ?? 0) !== 0.0 ||
      (clamped.tongueBladeOffset ?? 0) !== 0.0 ||
      (clamped.tongueProtrusionOffset ?? 0) !== 0.0
    ) {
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
};

export const DEFAULT_MOUTH_EXPRESSIVE_CONFIG: MouthExpressiveConfig = {
  bigLaugh: { ...DEFAULT_BIG_LAUGH_CONFIG },
  oPucker: { ...DEFAULT_O_PUCKER_CONFIG },
};

export function clampMouthExpressiveConfig(raw: unknown): MouthExpressiveConfig {
  const src = (raw && typeof raw === 'object' ? raw : {}) as Partial<MouthExpressiveConfig>;
  const rawLaugh = (src.bigLaugh && typeof src.bigLaugh === 'object' ? src.bigLaugh : {}) as Partial<BigLaughConfig>;
  const rawPucker = (src.oPucker && typeof src.oPucker === 'object' ? src.oPucker : {}) as Partial<OPuckerConfig>;
  const visemeTuning = clampVisemeTuningMap(src.visemeTuning);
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
    },
    ...(visemeTuning ? { visemeTuning } : {}),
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
};

export function clampThroatConfig(raw: unknown): ThroatMotionConfig {
  const src = (raw && typeof raw === 'object' ? raw : {}) as Partial<ThroatMotionConfig>;
  return {
    enabled: src.enabled !== false,
    intensity: clampNum(src.intensity, 0, 2.0, DEFAULT_THROAT_CONFIG.intensity, 100),
    radiusScale: clampNum(src.radiusScale, 0.5, 1.8, DEFAULT_THROAT_CONFIG.radiusScale, 100),
    submentalPull: clampNum(src.submentalPull, 0, 1.5, DEFAULT_THROAT_CONFIG.submentalPull, 100),
    pitchFollow: clampNum(src.pitchFollow, 0, 1.5, DEFAULT_THROAT_CONFIG.pitchFollow, 100),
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
