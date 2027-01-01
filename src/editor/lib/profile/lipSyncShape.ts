import {
  clampMouthExpressiveConfig,
  clampMouthPerspectiveConfig,
  clampThroatConfig,
  clampVisemeTuningEntry,
  DEFAULT_VISEME_TUNING_ENTRY,
  getMouthPerspectiveConfig,
  getThroatConfig,
  MAX_LIP_CONTOUR_ANCHORS,
  sanitizeLipExtraPoints,
  VISEME_TUNING_IDS,
} from '../../../core/anchorStorage';
import { clampDentalArchConfig } from '../../../core/dentalConfig';
import type {
  DentalArchConfig,
  FaceLandmarks,
  MouthExpressiveConfig,
  MouthPerspectiveConfig,
  MouthStyle,
  Point2D,
  ThroatMotionConfig,
  VisemeTuningEntry,
  VisemeTuningId,
} from '../../../core/types';
import { clampOpt, isPt, roundNum, VALID_MOUTH_STYLES } from './core';
import type { PortraitCropGeometry } from './types';

export const LIPSYNC_SHAPE_SCHEMA = 'voxframe.lipsyn_shape.v1' as const;
export const LIPSYNC_SHAPE_FILENAME = 'lipsyn_shape.json' as const;
export const LIPSYNC_SHAPE_STORAGE_KEY = 'voxframe_lipsyn_shape_v1' as const;

export const MOUTH_LANDMARK_POINT_KEYS = [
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
] as const;

export type MouthLandmarkPointKey = (typeof MOUTH_LANDMARK_POINT_KEYS)[number];

export interface MouthLandmarkShapeSubset {
  mouthLeft?: Point2D;
  mouthRight?: Point2D;
  innerCornerLeft?: Point2D;
  innerCornerRight?: Point2D;
  upperLip?: Point2D;
  lowerLip?: Point2D;
  upperLipLeft?: Point2D;
  upperLipRight?: Point2D;
  lowerLipLeft?: Point2D;
  lowerLipRight?: Point2D;
  upperInnerLip?: Point2D;
  lowerInnerLip?: Point2D;
  mouthOpenCenter?: Point2D;
  chinJawLeft?: Point2D;
  chinLeft?: Point2D;
  chinBottom?: Point2D;
  chinRight?: Point2D;
  chinJawRight?: Point2D;
  throat?: Point2D;
  upperLipExtra?: Point2D[];
  lowerLipExtra?: Point2D[];
}

export interface LipSyncRigParams {
  sensitivity: number;
  verticalSensitivity: number;
  horizontalSensitivity: number;
  smoothing: number;
  mouthResponse: number;
  mouthDamping: number;
  visualLeadFrames: number;
  teethBalance: number;
  teethGap: number;
}

export interface LipSyncShapeJson {
  $schema: typeof LIPSYNC_SHAPE_SCHEMA;
  version: 1;
  name: string;
  exportedAt: string;
  presetId?: string;
  coordSpace?: 'square-crop' | 'full-image';
  mouthStyle: MouthStyle;
  mouthLandmarks: MouthLandmarkShapeSubset;
  lipSync: LipSyncRigParams;
  mouthPerspective: MouthPerspectiveConfig;
  throatConfig: ThroatMotionConfig;
  dentalConfig: DentalArchConfig;
  mouthExpressiveConfig: MouthExpressiveConfig;
}

export interface LipSyncShapeBuildInput {
  name?: string;
  presetId?: string;
  mouthStyle: MouthStyle;
  landmarks: FaceLandmarks;
  sensitivity: number;
  verticalSensitivity: number;
  horizontalSensitivity: number;
  smoothing: number;
  mouthResponse: number;
  mouthDamping: number;
  visualLeadFrames: number;
  teethBalance: number;
  teethGap: number;
  dentalConfig: DentalArchConfig;
  mouthExpressiveConfig: MouthExpressiveConfig;
}

export interface ParsedLipSyncShape {
  name?: string;
  presetId?: string;
  mouthStyle?: MouthStyle;
  mouthLandmarks?: MouthLandmarkShapeSubset;
  lipSync?: Partial<LipSyncRigParams>;
  mouthPerspective?: MouthPerspectiveConfig;
  throatConfig?: ThroatMotionConfig;
  dentalConfig?: DentalArchConfig;
  mouthExpressiveConfig?: MouthExpressiveConfig;
  isPartialSchema?: boolean;
  hasExplicitBigLaugh?: boolean;
  hasExplicitOPucker?: boolean;
}

export type ParseLipSyncShapeResult =
  | {
      ok: true;
      shape: ParsedLipSyncShape;
      appliedGroups: string[];
      warnings: string[];
    }
  | { ok: false, error: string };

function roundPt(p: Point2D): Point2D {
  return { x: roundNum(p.x, 2), y: roundNum(p.y, 2) };
}

function buildMouthLandmarkSubset(lm: FaceLandmarks): MouthLandmarkShapeSubset {
  const out: MouthLandmarkShapeSubset = {};
  for (let i = 0; i < MOUTH_LANDMARK_POINT_KEYS.length; i++) {
    const key = MOUTH_LANDMARK_POINT_KEYS[i];
    const pt = lm[key];
    if (isPt(pt)) {
      out[key] = roundPt(pt);
    }
  }
  const uExtra = sanitizeLipExtraPoints(lm.upperLipExtra, MAX_LIP_CONTOUR_ANCHORS);
  if (uExtra.length > 0) {
    out.upperLipExtra = uExtra.map(roundPt);
  }
  const lExtra = sanitizeLipExtraPoints(lm.lowerLipExtra, Math.max(0, MAX_LIP_CONTOUR_ANCHORS - uExtra.length));
  if (lExtra.length > 0) {
    out.lowerLipExtra = lExtra.map(roundPt);
  }
  return out;
}

function buildFullVisemeTuningForExport(
  expressive: MouthExpressiveConfig
): Record<VisemeTuningId, VisemeTuningEntry> {
  const cleaned = clampMouthExpressiveConfig(expressive);
  const full = {} as Record<VisemeTuningId, VisemeTuningEntry>;
  for (let i = 0; i < VISEME_TUNING_IDS.length; i++) {
    const id = VISEME_TUNING_IDS[i];
    const cur = cleaned.visemeTuning?.[id];
    full[id] = cur
      ? {
          ...DEFAULT_VISEME_TUNING_ENTRY,
          ...cur,
          ...(cur.edgeAnchors ? { edgeAnchors: cur.edgeAnchors } : {}),
        }
      : { ...DEFAULT_VISEME_TUNING_ENTRY };
  }
  return full;
}

export function buildLipSyncShapeJson(
  input: LipSyncShapeBuildInput
): LipSyncShapeJson {
  const expressive = clampMouthExpressiveConfig(input.mouthExpressiveConfig);
  const dental = clampDentalArchConfig(input.dentalConfig, input.mouthStyle);
  const persp = getMouthPerspectiveConfig(input.landmarks);
  const throat = getThroatConfig(input.landmarks);
  return {
    $schema: LIPSYNC_SHAPE_SCHEMA,
    version: 1,
    name: input.name?.trim() || 'LipSync Shape Preset',
    exportedAt: new Date().toISOString(),
    ...(input.presetId ? { presetId: input.presetId } : {}),
    coordSpace: 'square-crop',
    mouthStyle: input.mouthStyle,
    mouthLandmarks: buildMouthLandmarkSubset(input.landmarks),
    lipSync: {
      sensitivity: clampOpt(input.sensitivity, 0.2, 3.0, 2) ?? 1.25,
      verticalSensitivity: clampOpt(input.verticalSensitivity, 0.2, 2.5, 2) ?? 1.0,
      horizontalSensitivity: clampOpt(input.horizontalSensitivity, 0.2, 2.5, 2) ?? 1.0,
      smoothing: clampOpt(input.smoothing, 0, 0.85, 2) ?? 0.35,
      mouthResponse: clampOpt(input.mouthResponse, 0.5, 2.5, 2) ?? 1.0,
      mouthDamping: clampOpt(input.mouthDamping, 0, 1.0, 2) ?? 0.35,
      visualLeadFrames: clampOpt(input.visualLeadFrames, -10, 15, 2) ?? 1.15,
      teethBalance: clampOpt(input.teethBalance, 0.7, 1.3, 2) ?? 1.0,
      teethGap: clampOpt(input.teethGap, -2.0, 3.0, 2) ?? 1.0,
    },
    mouthPerspective: persp,
    throatConfig: throat,
    dentalConfig: dental,
    mouthExpressiveConfig: {
      bigLaugh: expressive.bigLaugh,
      oPucker: expressive.oPucker,
      speechSkin: expressive.speechSkin,
      visemeTuning: buildFullVisemeTuningForExport(expressive),
      ...(expressive.emotionMouthShapes ? { emotionMouthShapes: expressive.emotionMouthShapes } : {}),
    },
  };
}

function extractJsonObjectText(rawText: string): string {
  const trimmed = rawText.trim();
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

function remapFullImagePt(
  pt: Point2D,
  geom: PortraitCropGeometry
): Point2D {
  const natW = Math.max(1, geom.naturalWidth);
  const natH = Math.max(1, geom.naturalHeight);
  const sw = Math.max(1, geom.crop.sw);
  const sh = Math.max(1, geom.crop.sh);
  const fullX = (pt.x / 1000) * natW;
  const fullY = (pt.y / 1000) * natH;
  return {
    x: roundNum(Math.max(0, Math.min(1000, ((fullX - geom.crop.sx) / sw) * 1000)), 2),
    y: roundNum(Math.max(0, Math.min(1000, ((fullY - geom.crop.sy) / sh) * 1000)), 2),
  };
}

function normalizePt(
  raw: Point2D,
  scaleUnit: number,
  geom?: PortraitCropGeometry | null,
  coordSpace?: string
): Point2D {
  const scaled: Point2D = {
    x: Math.max(0, Math.min(1000, raw.x * scaleUnit)),
    y: Math.max(0, Math.min(1000, raw.y * scaleUnit)),
  };
  if (coordSpace === 'full-image' && geom) {
    return remapFullImagePt(scaled, geom);
  }
  return roundPt(scaled);
}

export function isProbablyLipSyncShapeJson(rawText: string): boolean {
  try {
    const obj = JSON.parse(extractJsonObjectText(rawText)) as Record<string, unknown> | null;
    if (!obj || typeof obj !== 'object') return false;
    if (obj.$schema === LIPSYNC_SHAPE_SCHEMA) return true;
    if (obj.$schema && obj.$schema !== LIPSYNC_SHAPE_SCHEMA) return false;
    const hasLandmarkBlock = Boolean(obj.landmarks);
    const hasOralShapeKeys = Boolean(
      obj.visemeTuning ||
        obj.mouthExpressiveConfig ||
        obj.mouthLandmarks ||
        obj.dentalConfig ||
        obj.mouthPerspective ||
        obj.throatConfig ||
        obj.lipSync
    );
    return !hasLandmarkBlock && hasOralShapeKeys;
  } catch {
    return false;
  }
}

export function parseLipSyncShapeJson(
  rawText: string,
  options?: {
    portraitGeometry?: PortraitCropGeometry | null;
    fallbackMouthStyle?: MouthStyle;
  }
): ParseLipSyncShapeResult {
  let raw: unknown;
  try {
    raw = JSON.parse(extractJsonObjectText(rawText));
  } catch {
    return {
      ok: false,
      error: 'JSON 格式无效：请粘贴完整的 lipsyn_shape.json 内容或 ```json 代码块。',
    };
  }

  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ok: false, error: 'JSON 根节点必须是对象（{ ... }）。' };
  }

  const obj = raw as Record<string, unknown>;
  const oralObj =
    obj.oral && typeof obj.oral === 'object' ? (obj.oral as Record<string, unknown>) : undefined;
  const identityObj =
    obj.identity && typeof obj.identity === 'object'
      ? (obj.identity as Record<string, unknown>)
      : undefined;

  const warnings: string[] = [];
  const appliedGroups: string[] = [];
  const shape: ParsedLipSyncShape = {};

  if (typeof obj.name === 'string' && obj.name.trim()) {
    shape.name = obj.name.trim().slice(0, 80);
  }
  if (typeof obj.presetId === 'string' && obj.presetId.trim()) {
    shape.presetId = obj.presetId.trim();
  }

  const rawStyle =
    typeof obj.mouthStyle === 'string'
      ? obj.mouthStyle
      : typeof identityObj?.mouthStyle === 'string'
        ? identityObj.mouthStyle
        : undefined;
  if (rawStyle && (VALID_MOUTH_STYLES as readonly string[]).includes(rawStyle)) {
    shape.mouthStyle = rawStyle as MouthStyle;
    appliedGroups.push('嘴型外观');
  }
  const effectiveStyle = shape.mouthStyle ?? options?.fallbackMouthStyle ?? 'lips';

  // Mouth / Chin / Throat landmarks (supports both mouthLandmarks and avatar.json landmarks)
  const rawLmSrc =
    (obj.mouthLandmarks && typeof obj.mouthLandmarks === 'object'
      ? (obj.mouthLandmarks as Record<string, unknown>)
      : undefined) ??
    (obj.landmarks && typeof obj.landmarks === 'object'
      ? (obj.landmarks as Record<string, unknown>)
      : undefined);

  if (rawLmSrc) {
    let maxCoord = 0;
    for (const k of MOUTH_LANDMARK_POINT_KEYS) {
      const p = rawLmSrc[k];
      if (isPt(p)) maxCoord = Math.max(maxCoord, Math.abs(p.x), Math.abs(p.y));
    }
    const scaleUnit = maxCoord > 0 && maxCoord <= 1.5 ? 1000 : 1;
    if (scaleUnit === 1000) {
      warnings.push('检测到 0..1 归一化坐标，已自动换算至 0..1000 坐标系。');
    }
    const coordSpace = typeof obj.coordSpace === 'string' ? obj.coordSpace : undefined;
    const geom = options?.portraitGeometry ?? null;

    const subset: MouthLandmarkShapeSubset = {};
    let lmCount = 0;
    for (const k of MOUTH_LANDMARK_POINT_KEYS) {
      const p = rawLmSrc[k];
      if (isPt(p)) {
        subset[k] = normalizePt(p, scaleUnit, geom, coordSpace);
        lmCount++;
      }
    }
    const rawUpExtra = Array.isArray(rawLmSrc.upperLipExtra)
      ? rawLmSrc.upperLipExtra.filter(isPt).map((p) => normalizePt(p, scaleUnit, geom, coordSpace))
      : undefined;
    const rawLowExtra = Array.isArray(rawLmSrc.lowerLipExtra)
      ? rawLmSrc.lowerLipExtra.filter(isPt).map((p) => normalizePt(p, scaleUnit, geom, coordSpace))
      : undefined;
    if (rawUpExtra || rawLowExtra) {
      const uExtra = sanitizeLipExtraPoints(rawUpExtra, MAX_LIP_CONTOUR_ANCHORS);
      const lExtra = sanitizeLipExtraPoints(rawLowExtra, Math.max(0, MAX_LIP_CONTOUR_ANCHORS - uExtra.length));
      if (uExtra.length > 0) subset.upperLipExtra = uExtra;
      if (lExtra.length > 0) subset.lowerLipExtra = lExtra;
      lmCount++;
    }
    if (lmCount > 0) {
      shape.mouthLandmarks = subset;
      appliedGroups.push('口颌锚点');
    }
  }

  // LipSync sensitivity & rhythm params
  if (obj.lipSync && typeof obj.lipSync === 'object') {
    const ls = obj.lipSync as Record<string, unknown>;
    const parsedLs: Partial<LipSyncRigParams> = {};
    const sens = clampOpt(ls.sensitivity, 0.2, 3.0, 2);
    const vSens = clampOpt(ls.verticalSensitivity, 0.2, 2.5, 2);
    const hSens = clampOpt(ls.horizontalSensitivity, 0.2, 2.5, 2);
    const smooth = clampOpt(ls.smoothing, 0, 0.85, 2);
    const resp = clampOpt(ls.mouthResponse, 0.5, 2.5, 2);
    const damp = clampOpt(ls.mouthDamping, 0, 1.0, 2);
    const lead = clampOpt(ls.visualLeadFrames, -10, 15, 2);
    const bal = clampOpt(ls.teethBalance, 0.7, 1.3, 2);
    const gap = clampOpt(ls.teethGap, -2.0, 3.0, 2);
    if (sens !== undefined) parsedLs.sensitivity = sens;
    if (vSens !== undefined) parsedLs.verticalSensitivity = vSens;
    if (hSens !== undefined) parsedLs.horizontalSensitivity = hSens;
    if (smooth !== undefined) parsedLs.smoothing = smooth;
    if (resp !== undefined) parsedLs.mouthResponse = resp;
    if (damp !== undefined) parsedLs.mouthDamping = damp;
    if (lead !== undefined) parsedLs.visualLeadFrames = lead;
    if (bal !== undefined) parsedLs.teethBalance = bal;
    if (gap !== undefined) parsedLs.teethGap = gap;
    if (Object.keys(parsedLs).length > 0) {
      shape.lipSync = parsedLs;
      appliedGroups.push('发音灵敏度');
    }
  }

  // Perspective & Throat
  const rawPersp =
    obj.mouthPerspective ??
    oralObj?.mouthPerspective ??
    (rawLmSrc ? rawLmSrc.mouthPerspective : undefined);
  if (rawPersp && typeof rawPersp === 'object') {
    shape.mouthPerspective = clampMouthPerspectiveConfig(rawPersp);
    appliedGroups.push('口部视角');
  }

  const rawThroat =
    obj.throatConfig ??
    oralObj?.throatConfig ??
    (rawLmSrc ? rawLmSrc.throatConfig : undefined);
  if (rawThroat && typeof rawThroat === 'object') {
    shape.throatConfig = clampThroatConfig(rawThroat);
    appliedGroups.push('喉部微动');
  }

  // Dental & Tongue
  const rawDental = obj.dentalConfig ?? oralObj?.dentalConfig;
  if (rawDental && typeof rawDental === 'object') {
    shape.dentalConfig = clampDentalArchConfig(rawDental, effectiveStyle);
    appliedGroups.push('齿舌结构');
  }

  // Expressive & Per-Viseme Tuning (including top-level visemeTuning shorthand for AI convenience)
  const rawExpressive = obj.mouthExpressiveConfig ?? oralObj?.mouthExpressiveConfig;
  const rawTopVisemeTuning = obj.visemeTuning;
  if ((rawExpressive && typeof rawExpressive === 'object') || (rawTopVisemeTuning && typeof rawTopVisemeTuning === 'object')) {
    const mergedRaw = {
      ...(rawExpressive && typeof rawExpressive === 'object' ? (rawExpressive as Record<string, unknown>) : {}),
      ...(rawTopVisemeTuning && typeof rawTopVisemeTuning === 'object'
        ? { visemeTuning: rawTopVisemeTuning }
        : {}),
    };
    shape.mouthExpressiveConfig = clampMouthExpressiveConfig(mergedRaw);
    appliedGroups.push('音素口型与边缘锚点');
  } else {
    // Also support direct top-level viseme map like { aa: {...}, oh: {...} }
    const directVisemeMap: Partial<Record<VisemeTuningId, VisemeTuningEntry>> = {};
    let directHits = 0;
    for (let i = 0; i < VISEME_TUNING_IDS.length; i++) {
      const id = VISEME_TUNING_IDS[i];
      if (obj[id] && typeof obj[id] === 'object') {
        directVisemeMap[id] = clampVisemeTuningEntry(obj[id]);
        directHits++;
      }
    }
    if (directHits > 0) {
      shape.mouthExpressiveConfig = clampMouthExpressiveConfig({ visemeTuning: directVisemeMap });
      appliedGroups.push('音素口型与边缘锚点');
    }
  }

  if (appliedGroups.length === 0) {
    return {
      ok: false,
      error:
        '未识别到有效的口型或唇形配置字段（需要 mouthExpressiveConfig、visemeTuning、dentalConfig、lipSync、mouthLandmarks、mouthPerspective 或 throatConfig 之一）。',
    };
  }

  return { ok: true, shape, appliedGroups, warnings };
}

export function applyMouthLandmarkSubset(
  current: FaceLandmarks,
  subset: MouthLandmarkShapeSubset
): FaceLandmarks {
  const next: FaceLandmarks = { ...current };
  for (let i = 0; i < MOUTH_LANDMARK_POINT_KEYS.length; i++) {
    const k = MOUTH_LANDMARK_POINT_KEYS[i];
    const pt = subset[k];
    if (isPt(pt)) {
      next[k] = roundPt(pt);
    }
  }
  if (subset.upperLipExtra !== undefined || subset.lowerLipExtra !== undefined) {
    const rawU = subset.upperLipExtra ?? next.upperLipExtra;
    const uExtra = sanitizeLipExtraPoints(rawU, MAX_LIP_CONTOUR_ANCHORS);
    const rawL = subset.lowerLipExtra ?? next.lowerLipExtra;
    const lExtra = sanitizeLipExtraPoints(rawL, Math.max(0, MAX_LIP_CONTOUR_ANCHORS - uExtra.length));
    next.upperLipExtra = uExtra.length > 0 ? uExtra : undefined;
    next.lowerLipExtra = lExtra.length > 0 ? lExtra : undefined;
  }
  return next;
}

export function loadCachedLipSyncShape(): LipSyncShapeJson | null {
  try {
    const raw = localStorage.getItem(LIPSYNC_SHAPE_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as LipSyncShapeJson | null;
    if (!parsed || parsed.$schema !== LIPSYNC_SHAPE_SCHEMA) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function saveCachedLipSyncShape(shape: LipSyncShapeJson): void {
  try {
    localStorage.setItem(LIPSYNC_SHAPE_STORAGE_KEY, JSON.stringify(shape));
  } catch {
    // Ignore storage quota / privacy errors
  }
}

export function clearCachedLipSyncShape(): void {
  try {
    localStorage.removeItem(LIPSYNC_SHAPE_STORAGE_KEY);
  } catch {
    // Ignore storage errors
  }
}

export function buildExternalAiLipSyncShapePrompt(options: {
  currentShape: LipSyncShapeJson;
  userStyleNote?: string;
}): string {
  const { currentShape, userStyleNote } = options;
  const noteBlock = userStyleNote?.trim()
    ? `\n## 用户口型/说话风格需求\n${userStyleNote.trim()}\n`
    : '';

  return `# Task: Generate or Tune \`lipsyn_shape.json\` (Complete Digital-Human Lip-Sync & Viseme Shape Preset)

You are an expert 2D facial rig & lip-sync technical artist. Customize the attached \`lipsyn_shape.json\` (\`$schema: "voxframe.lipsyn_shape.v1"\`) so the user can paste or import it directly into the studio and have every phoneme, lip-edge contour, tongue, teeth, sensitivity, and jaw behavior take effect immediately.
${noteBlock}
## Schema & Parameter Guide (\`voxframe.lipsyn_shape.v1\`)
1. **\`mouthStyle\`**: \`"lips" | "cat" | "muzzle" | "bunny" | "beak" | "anime" | "chibi" | "cartoon"\`.
2. **\`mouthExpressiveConfig\`**:
   - \`bigLaugh\`: \`{ widthBoost (0.7..2.2), cornerLift (0..2.5), upperTeethReveal (0..2.2), cheekLift (0..2.2), idleAmount (0..1), emotionCoupling (0..1.5) }\`
   - \`oPucker\`: \`{ pinchStrength (0.4..2.2), ringRoundness (0.4..2.2), lipProtrusion (0..2.2), teethRecession (0..1), idleAmount (0..1), emotionCoupling (0..1.5) }\`
   - \`speechSkin\`: \`{ enabled (bool), cornerCoupling (0..2), cheekCoupling (0..2), muscleCouplingSensitivity (0..2, default 1.0 — horizontal↔vertical muscle linkage strength & speed), cornerMusclePull (0..2, default 1.0 — controls how strongly narrowing mouth corners pull side cheek muscles toward midpoint; 0 keeps cheeks still outside anti-fold rim, 2 = wide legacy pull), microWrinkles (bool, opt-in), wrinkleIntensity (0..2) }\` — speech-driven lip-corner ↔ cheek muscle linkage and optional perioral/nasolabial micro-creases (only on lip-style faces).
   - **\`visemeTuning\`**: All 11 phoneme buckets (\`"aa" | "eh" | "ee" | "oh" | "oo" | "fv" | "th" | "dtnl" | "zh" | "lr" | "bpm"\`). Each entry supports:
     - \`opennessScale\` (\`0.5..1.75\`, default \`1.0\`) — multiplies vertical mouth opening
     - \`widthScale\` (\`0.55..1.65\`, default \`1.0\`) — multiplies horizontal lip span
     - \`roundnessOffset\` (\`-0.45..0.55\`) — adjusts O/U pursing roundness
     - \`tongueLiftOffset\` (\`-0.60..0.75\`) — adjusts alveolar tongue-tip lift (\`d/t/n/l\`)
     - \`tongueCurlOffset\` (\`-0.60..0.75\`) — adjusts signed curl (\`+\` retroflex \`zh/ch/sh/r\`, \`-\` downward slope \`aa/eh/th\`)
     - \`tongueBladeOffset\` (\`-0.60..0.75\`) — adjusts palatal dorsum lift (\`i/e/j/q/x\`)
     - \`tongueProtrusionOffset\` (\`-0.60..0.85\`) — adjusts interdental \`th\` extension
     - **\`edgeAnchors\`** (Direct lip-contour vertex sculpting per viseme! Coordinates normalized by mouth width: \`du, dv\` in \`-0.38..+0.38\`; **\`+du\` moves RIGHT, \`-du\` moves LEFT, \`-dv\` lifts UP, \`+dv\` drops DOWN**):
       - Canonical 8 anchors: \`ml\` (left corner), \`ulL\` (upper-left quarter), \`ul\` (upper-lip center), \`ulR\` (upper-right quarter), \`mr\` (right corner), \`llR\` (lower-right quarter), \`ll\` (lower-lip center), \`llL\` (lower-left quarter), each \`{ du, dv }\`.
       - **Custom \`extraPoints\`** (optional array of up to 16 extra contour control points along upper/lower lip edges):
         \`{ id: string, rim: "upper" | "lower", t: 0.04..0.96, du: -0.38..0.38, dv: -0.38..0.38 }\`
         where \`t=0\` is left corner \`ml\`, \`t=0.5\` is lip center (\`ul\`/\`ll\`), and \`t=1.0\` is right corner \`mr\`. Adding symmetric \`extraPoints\` (e.g. \`t=0.35\` and \`t=0.65\`) lets you sculpt sharp Cupid's bows, pout dimples, smirk asymmetry, bunny clefts, or square/diamond vowel apertures smoothly via PCHIP curve interpolation.
   - **\`emotionMouthShapes\`** (optional map keyed by \`AvatarExpression\`, e.g. \`happy | joy | sad | angry | surprise | shocked | shy | playful | neutral\`): Links each expression to a custom mouth pose + optional sculpted lip-contour anchors while preserving crisp live lip-sync. Each entry:
     \`{ enabled: boolean, presetId?: string, label?: string, pose?: { openness: 0..1.05, spread: -1..1, roundness: 0..1, lipPress: 0..1, labiodental: 0..1 }, strength: 0..1 (default 0.9), speechBlend: 0..1 (default 0.22 — attenuated during live speech so phonemes stay accurate), edgeAnchors?: VisemeEdgeAnchors }\`.
     Keep \`speechBlend\` modest (\`0.15..0.30\`) and anchor offsets realistic/moderate (\`|du|, |dv| <= 0.08\`) so expressions blend naturally without distorting lips during speech.
3. **\`lipSync\`**: \`{ sensitivity (0.2..3.0), verticalSensitivity (0.2..2.5), horizontalSensitivity (0.2..2.5), smoothing (0..0.85), mouthResponse (0.5..2.5), mouthDamping (0..1.0), visualLeadFrames (-10..15), teethBalance (0.7..1.3), teethGap (-2.0..3.0) }\` (fast-speech / connected-speech transition knobs \`mouth.transition.*\`, rendering performance knobs \`mouth.perf.*\` [\`levelTolDeg, warpQuality, skipDiffPx, cavityQuant, cavityLiveHz, cavityDetail, creaseEnabled\`], and live filter/spring knobs \`mouth.dynamics.*\` [\`openMinCut, shapeMinCut, openBeta, openMaxStep, softCloseRatio, bilabialSnap, tongueSpeed, spreadAttackOmega, spreadReleaseOmega, roundAttackOmega, roundReleaseOmega, springVMax, peakPreserve, accelLimit\`] live in Calibration → Kinematics and persist separately via \`tuningStore\`).
4. **\`dentalConfig\`**: Teeth rows (\`upper\`, \`lower\`, optional per-tooth \`offsetZ: -0.30..0.85\`), \`upperShow\`, \`lowerShow\`, \`teethOffsetZ\` (\`-0.20..1.20\`, default \`0\`, recesses arches deeper into the oral cavity with natural perspective scaling & ambient shading), \`archLinked\` (boolean, default \`true\`), optional \`upperArchCurve\` / \`lowerArchCurve\` (\`{ widthScale: 0.65..1.45, depthScale: 0.30..2.00, curveSpan: 0.50..1.40, smileCurveY: -1.50..2.00, depthLift: 0..2.00, archPower: -0.60..0.80, offsetY: -0.80..0.80, pitchTilt: -1.00..1.00, spacingScale: 0.55..1.35 }\` — entire-row curvature & occlusal curve baked into cached teeth sprites; zero lip-sync impact), \`enamelBright\`, \`toothRelief\` (\`0.00..1.80\`, default \`1.0\` — per-tooth 3D thickness walls, occlusal bevels & sculpted enamel relief), \`gumStyle\`, \`gumColor\`, \`gumHueShift\`, \`gumConfig\` (\`show, heightScale, papillaLength, scallopDepth, opacity, sheenIntensity, rootGlow, frenulumStrength, marginShadow, vestibuleShadow, stippleTexture, offsetY\` — cached inside offscreen teeth sprites; zero lip-sync impact; upper teeth/gum rigidly fixed to maxilla, lower teeth/gum driven by mandible & phoneme \`teethGap\` with \`0.00\` = biting contact), \`cavityStyle\`, \`cavityColor\`, \`tongueStyle\`, \`tongueColor\`, and \`tongueConfig\` (\`visible, widthScale, lengthScale, tipWidthScale, tipSharpness, forkDepth, sulcusDepth, sheenIntensity, restHeight, motionPreset, liftGain, curlGain, bladeGain, protrusionGain, flattenInRound, archSlopeGain, thicknessGain, motionSmoothness, microDrift\` — rendered with continuous raise/curl blending, posterior faucial anchoring, circumvallate papillae, curved dental contact shadows, 3/4 yaw foreshortening, and differentiated tip-vs-body muscular phase stagger; zero lip-sync impact).
5. **\`mouthPerspective\` & \`throatConfig\`**: 3/4/side-profile yaw/pitch sync and laryngeal micro-motion.
6. **\`mouthLandmarks\`**: 0..1000 normalized lip, inner-rim, chin/mandible (\`chinJawLeft..chinJawRight\`), throat, and optional \`upperLipExtra\` / \`lowerLipExtra\` coordinates (if adjusting only lip shapes for an existing character, preserve \`mouthLandmarks\` coordinates unchanged unless specifically requested).
7. **Per-Language Phoneme & Tongue Library (\`voxframe.phoneme_library.v1\`, configured separately inside Oral Studio)**: Users can add/edit/delete phonemes per language (\`zh-CN | en-US | ja-JP | ko-KR | es-ES | fr-FR | de-DE\`) or import built-in presets (ARPAbet 40, Mandarin Pinyin 39, Japanese Romaji 20, Preston Blair 9). Each phoneme entry carries \`{ id, symbol, ipa, label, category: "vowel"|"diphthong"|"consonant"|"silence", prestonBlair: "A".."H"|"X", examples[], aliases[], openness: 0..1, spread: -1..1, roundness: 0..1, lipPress: 0..1, labiodental: 0..1, weight: 0.1..2.0, tongueLift: 0..1, tongueCurl: -1..1, tongueBlade: 0..1, tongueProtrusion: 0..1 }\` and takes effect during utterance schedule generation with zero per-frame lip-sync overhead.

## Current Baseline \`lipsyn_shape.json\`
\`\`\`json
${JSON.stringify(currentShape, null, 2)}
\`\`\`

## Output Requirement
Return ONLY one valid JSON code block (\`\`\`json ... \`\`\`) matching \`$schema: "voxframe.lipsyn_shape.v1"\` so the user can import/paste it immediately.`;
}
