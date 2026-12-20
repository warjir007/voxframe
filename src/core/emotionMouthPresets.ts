import type {
  EmotionMouthShapeConfig,
  EmotionMouthShapePose,
  VisemeEdgeAnchors,
} from './types';

export interface EmotionMouthShapePreset {
  id: string;
  label: string;
  hint: string;
  pose: EmotionMouthShapePose;
  speechBlend: number;
  edgeAnchors?: VisemeEdgeAnchors;
}

export const DEFAULT_EMOTION_MOUTH_POSE: EmotionMouthShapePose = {
  openness: 0,
  spread: 0,
  roundness: 0,
  lipPress: 0,
  labiodental: 0,
};

/**
 * Built-in natural, realistic mouth-shape starting templates for expressions.
 * All edge-anchor offsets are gentle and symmetric (except smirk) so portraits
 * never distort; users can further sculpt them via anchors in OralDebugStudio.
 */
export const EMOTION_MOUTH_SHAPE_PRESETS: readonly EmotionMouthShapePreset[] = [
  {
    id: 'smile',
    label: '自然微笑',
    hint: '嘴角轻扬、微张自然',
    pose: { openness: 0.06, spread: 0.54, roundness: 0, lipPress: 0, labiodental: 0 },
    speechBlend: 0.30,
    edgeAnchors: {
      ml: { du: -0.025, dv: -0.032 },
      mr: { du: 0.025, dv: -0.032 },
      ul: { du: 0, dv: -0.008 },
      ll: { du: 0, dv: 0.006 },
    },
  },
  {
    id: 'big_laugh',
    label: '开怀大笑',
    hint: '宽展上扬、露出上齿',
    pose: { openness: 0.48, spread: 0.74, roundness: 0, lipPress: 0, labiodental: 0 },
    speechBlend: 0.28,
    edgeAnchors: {
      ml: { du: -0.038, dv: -0.048 },
      mr: { du: 0.038, dv: -0.048 },
      ulL: { du: -0.012, dv: -0.022 },
      ulR: { du: 0.012, dv: -0.022 },
      ul: { du: 0, dv: -0.018 },
      ll: { du: 0, dv: 0.025 },
    },
  },
  {
    id: 'pout',
    label: '嘟嘴委屈',
    hint: '双唇收拢微凸',
    pose: { openness: 0.08, spread: -0.44, roundness: 0.82, lipPress: 0.08, labiodental: 0 },
    speechBlend: 0.20,
    edgeAnchors: {
      ml: { du: 0.038, dv: 0.014 },
      mr: { du: -0.038, dv: 0.014 },
      ul: { du: 0, dv: -0.016 },
      ll: { du: 0, dv: 0.018 },
    },
  },
  {
    id: 'o_surprise',
    label: '惊讶 O 嘴',
    hint: '圆润微张、自然惊叹',
    pose: { openness: 0.44, spread: -0.40, roundness: 0.86, lipPress: 0, labiodental: 0 },
    speechBlend: 0.18,
    edgeAnchors: {
      ml: { du: 0.055, dv: 0.008 },
      mr: { du: -0.055, dv: 0.008 },
      ul: { du: 0, dv: -0.022 },
      ll: { du: 0, dv: 0.026 },
    },
  },
  {
    id: 'sad_frown',
    label: '难过下撇',
    hint: '嘴角轻垂、唇部收敛',
    pose: { openness: 0.03, spread: -0.26, roundness: 0.12, lipPress: 0.22, labiodental: 0 },
    speechBlend: 0.26,
    edgeAnchors: {
      ml: { du: 0.014, dv: 0.038 },
      mr: { du: -0.014, dv: 0.038 },
      ul: { du: 0, dv: -0.010 },
      ll: { du: 0, dv: 0.012 },
    },
  },
  {
    id: 'angry_clench',
    label: '生气抿嘴',
    hint: '嘴角平直紧绷',
    pose: { openness: 0.01, spread: -0.18, roundness: 0, lipPress: 0.68, labiodental: 0 },
    speechBlend: 0.20,
    edgeAnchors: {
      ml: { du: 0.010, dv: 0.022 },
      mr: { du: -0.010, dv: 0.022 },
      ul: { du: 0, dv: 0.006 },
      ll: { du: 0, dv: -0.006 },
    },
  },
  {
    id: 'shy_bite',
    label: '害羞轻抿',
    hint: '下唇微收、柔和内敛',
    pose: { openness: 0.06, spread: 0.16, roundness: 0.16, lipPress: 0.12, labiodental: 0.56 },
    speechBlend: 0.18,
    edgeAnchors: {
      ml: { du: 0.018, dv: -0.012 },
      mr: { du: -0.018, dv: -0.012 },
      ll: { du: 0, dv: -0.014 },
    },
  },
  {
    id: 'smirk',
    label: '坏笑歪嘴',
    hint: '单侧嘴角上扬',
    pose: { openness: 0.05, spread: 0.34, roundness: 0, lipPress: 0.10, labiodental: 0 },
    speechBlend: 0.24,
    edgeAnchors: {
      ml: { du: 0.012, dv: 0.012 },
      mr: { du: 0.042, dv: -0.052 },
      ulR: { du: 0.014, dv: -0.018 },
      llR: { du: 0.012, dv: -0.012 },
    },
  },
  {
    id: 'cat_w',
    label: '猫嘴 ω',
    hint: '双峰微翘、柔和可爱',
    pose: { openness: 0.05, spread: 0.24, roundness: 0.06, lipPress: 0, labiodental: 0 },
    speechBlend: 0.22,
    edgeAnchors: {
      ml: { du: -0.012, dv: -0.028 },
      mr: { du: 0.012, dv: -0.028 },
      ul: { du: 0, dv: -0.024 },
      ll: { du: 0, dv: 0.008 },
      extraPoints: [
        { id: 'upper-320-l', rim: 'upper', t: 0.32, du: 0, dv: 0.022 },
        { id: 'upper-680-r', rim: 'upper', t: 0.68, du: 0, dv: 0.022 },
      ],
    },
  },
] as const;

export function findEmotionMouthShapePreset(id?: string): EmotionMouthShapePreset | undefined {
  if (!id) return undefined;
  return EMOTION_MOUTH_SHAPE_PRESETS.find((p) => p.id === id);
}

export function cloneEdgeAnchors(ea?: VisemeEdgeAnchors): VisemeEdgeAnchors | undefined {
  if (!ea) return undefined;
  const out: VisemeEdgeAnchors = {};
  if (ea.ml) out.ml = { ...ea.ml };
  if (ea.ulL) out.ulL = { ...ea.ulL };
  if (ea.ul) out.ul = { ...ea.ul };
  if (ea.ulR) out.ulR = { ...ea.ulR };
  if (ea.mr) out.mr = { ...ea.mr };
  if (ea.llR) out.llR = { ...ea.llR };
  if (ea.ll) out.ll = { ...ea.ll };
  if (ea.llL) out.llL = { ...ea.llL };
  if (ea.extraPoints && ea.extraPoints.length > 0) {
    out.extraPoints = ea.extraPoints.map((pt) => ({ ...pt }));
  }
  return Object.keys(out).length > 0 ? out : undefined;
}

export function createEmotionMouthShapeFromPreset(
  preset: EmotionMouthShapePreset,
  prev?: Partial<EmotionMouthShapeConfig>
): EmotionMouthShapeConfig {
  return {
    enabled: true,
    presetId: preset.id,
    label: preset.label,
    pose: { ...preset.pose },
    strength: prev?.strength ?? 0.9,
    speechBlend: preset.speechBlend,
    edgeAnchors: cloneEdgeAnchors(preset.edgeAnchors),
  };
}
