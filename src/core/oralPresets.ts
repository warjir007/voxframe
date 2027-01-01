import type { MouthStyle } from './types';
import type { TongueArticulation } from './phoneme/types';

export interface OralDebugPoseParams {
  openness: number;
  spread: number;
  roundness: number;
  lipPress: number;
  labiodental: number;
  tongueLift: number;
  tongueCurl: number;
  tongueBlade: number;
  tongueProtrusion: number;
  teethGap?: number;
  tongueBack?: number;
  tongue?: TongueArticulation;
}

export const DEFAULT_ORAL_DEBUG_POSE: OralDebugPoseParams = {
  openness: 0.48,
  spread: 0.14,
  roundness: 0.08,
  lipPress: 0,
  labiodental: 0,
  tongueLift: 0.24,
  tongueCurl: 0,
  tongueBlade: 0.15,
  tongueProtrusion: 0,
};

export const ORAL_VISEME_PRESETS: ReadonlyArray<{
  id: string;
  label: string;
  zh: string;
  pose: OralDebugPoseParams;
}> = [
  {
    id: 'rest',
    label: 'Rest',
    zh: '闭口',
    pose: {
      openness: 0,
      spread: 0,
      roundness: 0,
      lipPress: 0.12,
      labiodental: 0,
      tongueLift: 0.06,
      tongueCurl: 0,
      tongueBlade: 0,
      tongueProtrusion: 0,
    },
  },
  {
    id: 'aa',
    label: 'A / あ',
    zh: '大张口',
    pose: {
      openness: 1.0,
      spread: 0.0,
      roundness: 0.0,
      lipPress: 0,
      labiodental: 0,
      tongueLift: 0.02,
      tongueCurl: -0.28,
      tongueBlade: 0.06,
      tongueProtrusion: 0,
    },
  },
  {
    id: 'eh',
    label: 'E / え',
    zh: '微展露上齿',
    pose: {
      openness: 0.5,
      spread: 0.5,
      roundness: 0,
      lipPress: 0,
      labiodental: 0,
      tongueLift: 0.14,
      tongueCurl: -0.12,
      tongueBlade: 0.36,
      tongueProtrusion: 0,
    },
  },
  {
    id: 'ee',
    label: 'I / い',
    zh: '嘴角后拉',
    pose: {
      openness: 0.2,
      spread: 1.0,
      roundness: 0,
      lipPress: 0,
      labiodental: 0,
      tongueLift: 0.14,
      tongueCurl: 0.02,
      tongueBlade: 0.78,
      tongueProtrusion: 0,
    },
  },
  {
    id: 'oh',
    label: 'O / お',
    zh: '竖椭圆前突',
    pose: {
      openness: 0.6,
      spread: -0.6,
      roundness: 0.92,
      lipPress: 0,
      labiodental: 0,
      tongueLift: 0.02,
      tongueCurl: 0.22,
      tongueBlade: 0.06,
      tongueProtrusion: 0,
    },
  },
  {
    id: 'oo',
    label: 'U / う',
    zh: '小圆前嘟',
    pose: {
      openness: 0.25,
      spread: -1.0,
      roundness: 0.98,
      lipPress: 0,
      labiodental: 0,
      tongueLift: 0.06,
      tongueCurl: 0.30,
      tongueBlade: 0.08,
      tongueProtrusion: 0,
    },
  },
  {
    id: 'fv',
    label: 'F / V',
    zh: '轻贴上齿',
    pose: {
      openness: 0.15,
      spread: 0.2,
      roundness: 0,
      lipPress: 0,
      labiodental: 0.94,
      tongueLift: 0.08,
      tongueCurl: 0,
      tongueBlade: 0.08,
      tongueProtrusion: 0,
    },
  },
  {
    id: 'th',
    label: 'TH',
    zh: '吐舌咬齿',
    pose: {
      openness: 0.32,
      spread: 0.2,
      roundness: 0,
      lipPress: 0,
      labiodental: 0,
      tongueLift: 0.72,
      tongueCurl: -0.45,
      tongueBlade: 0.65,
      tongueProtrusion: 0.90,
    },
  },
  {
    id: 'sz',
    label: 'S / Z',
    zh: '齐齿嘶音露下牙',
    pose: {
      openness: 0.23,
      spread: 0.52,
      roundness: 0.0,
      lipPress: 0,
      labiodental: 0,
      tongueLift: 0.68,
      tongueCurl: 0,
      tongueBlade: 0.30,
      tongueProtrusion: 0.0,
      teethGap: 0.09,
    },
  },
  {
    id: 'bite',
    label: 'Bite / Clench',
    zh: '咬齿合颌',
    pose: {
      openness: 0.28,
      spread: 0.42,
      roundness: 0.0,
      lipPress: 0,
      labiodental: 0,
      tongueLift: 0.08,
      tongueCurl: 0,
      tongueBlade: 0.14,
      tongueProtrusion: 0.0,
      teethGap: 0.0,
    },
  },
  {
    id: 'dtnl',
    label: 'L / D / T / N',
    zh: '舌尖抵上龈',
    pose: {
      openness: 0.3,
      spread: 0.2,
      roundness: 0,
      lipPress: 0,
      labiodental: 0,
      tongueLift: 0.98,
      tongueCurl: 0.04,
      tongueBlade: 0.18,
      tongueProtrusion: 0,
    },
  },
  {
    id: 'zh',
    label: 'ZH / SH / R',
    zh: '翘舌卷曲',
    pose: {
      openness: 0.3,
      spread: 0.0,
      roundness: 0.12,
      lipPress: 0,
      labiodental: 0,
      tongueLift: 0.9,
      tongueCurl: 0.96,
      tongueBlade: 0.18,
      tongueProtrusion: 0,
    },
  },
  {
    id: 'lr',
    label: 'L / R',
    zh: '卷舌音',
    pose: {
      openness: 0.35,
      spread: 0.1,
      roundness: 0.14,
      lipPress: 0,
      labiodental: 0,
      tongueLift: 0.88,
      tongueCurl: 0.92,
      tongueBlade: 0.42,
      tongueProtrusion: 0.10,
    },
  },
  {
    id: 'bpm',
    label: 'M / B / P',
    zh: '双唇压紧',
    pose: {
      openness: 0.0,
      spread: 0.0,
      roundness: 0.0,
      lipPress: 0.96,
      labiodental: 0,
      tongueLift: 0.06,
      tongueCurl: 0,
      tongueBlade: 0.04,
      tongueProtrusion: 0,
    },
  },
  {
    id: 'smile',
    label: 'Smile',
    zh: '标准露齿',
    pose: {
      openness: 0.46,
      spread: 0.50,
      roundness: 0,
      lipPress: 0,
      labiodental: 0,
      tongueLift: 0.18,
      tongueCurl: 0,
      tongueBlade: 0.10,
      tongueProtrusion: 0,
    },
  },
  {
    id: 'snarl',
    label: 'Fangs',
    zh: '张口露尖牙',
    pose: {
      openness: 0.70,
      spread: 0.40,
      roundness: 0.04,
      lipPress: 0,
      labiodental: 0,
      tongueLift: 0.14,
      tongueCurl: 0.18,
      tongueBlade: 0.05,
      tongueProtrusion: 0,
    },
  },
  {
    id: 'big-laugh',
    label: 'Big Laugh',
    zh: '大笑露齿',
    pose: {
      openness: 0.62,
      spread: 0.78,
      roundness: 0,
      lipPress: 0,
      labiodental: 0,
      tongueLift: 0.14,
      tongueCurl: 0,
      tongueBlade: 0.05,
      tongueProtrusion: 0,
    },
  },
  {
    id: 'o-pucker',
    label: 'O-Pucker',
    zh: 'O型嘟嘴',
    pose: {
      openness: 0.44,
      spread: -0.45,
      roundness: 0.98,
      lipPress: 0,
      labiodental: 0,
      tongueLift: 0.16,
      tongueCurl: 0.05,
      tongueBlade: 0.06,
      tongueProtrusion: 0,
    },
  },
  {
    id: 'kiss-pout',
    label: 'Tight O',
    zh: '紧缩嘟嘴',
    pose: {
      openness: 0.22,
      spread: -0.52,
      roundness: 1.0,
      lipPress: 0,
      labiodental: 0,
      tongueLift: 0.22,
      tongueCurl: 0,
      tongueBlade: 0.08,
      tongueProtrusion: 0,
    },
  },
];

export const MOUTH_STYLE_OPTIONS: ReadonlyArray<{
  id: MouthStyle;
  label: string;
  zh: string;
  group: '人像' | '动物' | '二次元';
}> = [
  { id: 'lips', label: 'Lips', zh: '人像唇形', group: '人像' },
  { id: 'cat', label: 'Cat :3', zh: '猫咪嘴', group: '动物' },
  { id: 'muzzle', label: 'Muzzle', zh: '犬狐吻部', group: '动物' },
  { id: 'bunny', label: 'Bunny', zh: '兔兔瓣嘴', group: '动物' },
  { id: 'beak', label: 'Beak', zh: '鸟喙尖嘴', group: '动物' },
  { id: 'anime', label: 'Anime', zh: '日系二次元', group: '二次元' },
  { id: 'chibi', label: 'Chibi', zh: 'Q版萌嘴', group: '二次元' },
  { id: 'cartoon', label: 'Cartoon', zh: '美漫卡通', group: '二次元' },
];

function smoothstep5(t: number): number {
  const c = t < 0 ? 0 : t > 1 ? 1 : t;
  return c * c * c * (c * (c * 6 - 15) + 10);
}

function lerpPoseInto(
  a: OralDebugPoseParams,
  b: OralDebugPoseParams,
  u: number,
  out: OralDebugPoseParams
): OralDebugPoseParams {
  out.openness = a.openness + (b.openness - a.openness) * u;
  out.spread = a.spread + (b.spread - a.spread) * u;
  out.roundness = a.roundness + (b.roundness - a.roundness) * u;
  out.lipPress = a.lipPress + (b.lipPress - a.lipPress) * u;
  out.labiodental = a.labiodental + (b.labiodental - a.labiodental) * u;
  out.tongueLift = a.tongueLift + (b.tongueLift - a.tongueLift) * u;
  out.tongueCurl = a.tongueCurl + (b.tongueCurl - a.tongueCurl) * u;
  out.tongueBlade = a.tongueBlade + (b.tongueBlade - a.tongueBlade) * u;
  out.tongueProtrusion = a.tongueProtrusion + (b.tongueProtrusion - a.tongueProtrusion) * u;
  return out;
}

const PREVIEW_REST_POSE: OralDebugPoseParams = {
  openness: 0.02,
  spread: 0.0,
  roundness: 0.0,
  lipPress: 0.04,
  labiodental: 0.0,
  tongueLift: 0.06,
  tongueCurl: 0.0,
  tongueBlade: 0.02,
  tongueProtrusion: 0.0,
};

const PREVIEW_MOVE1_POSE: OralDebugPoseParams = {
  openness: 0.56,
  spread: 0.16,
  roundness: 0.04,
  lipPress: 0.0,
  labiodental: 0.0,
  tongueLift: 0.14,
  tongueCurl: 0.0,
  tongueBlade: 0.10,
  tongueProtrusion: 0.0,
};

const PREVIEW_MOVE2_POSE: OralDebugPoseParams = {
  openness: 0.36,
  spread: -0.18,
  roundness: 0.68,
  lipPress: 0.0,
  labiodental: 0.0,
  tongueLift: 0.22,
  tongueCurl: 0.04,
  tongueBlade: 0.08,
  tongueProtrusion: 0.0,
};

const PREVIEW_MOVE3_POSE: OralDebugPoseParams = {
  openness: 0.44,
  spread: 0.24,
  roundness: 0.0,
  lipPress: 0.0,
  labiodental: 0.0,
  tongueLift: 0.28,
  tongueCurl: 0.02,
  tongueBlade: 0.24,
  tongueProtrusion: 0.0,
};

/**
 * Samples a natural, unhurried speech-preview lip cadence into `out` (zero heap allocations):
 * - Smooth transition into Move 1 -> slight pause holding Move 1
 * - Smooth transition into Move 2 -> soft fade back toward rest
 * - Natural pause between lip movements -> gentle Move 3 -> soft fade & pause
 */
export function sampleNaturalSpeechPreviewPoseInto(
  timeSec: number,
  out: OralDebugPoseParams
): OralDebugPoseParams {
  const cycleSec = 4.2;
  const t = ((timeSec % cycleSec) + cycleSec) % cycleSec;

  if (t < 0.62) {
    // Smooth ease into first lip move
    return lerpPoseInto(PREVIEW_REST_POSE, PREVIEW_MOVE1_POSE, smoothstep5(t / 0.62), out);
  }
  if (t < 0.96) {
    // Slight pause after the first lip move (gentle micro-settle)
    const settle = 0.015 * Math.sin(((t - 0.62) / 0.34) * Math.PI);
    lerpPoseInto(PREVIEW_MOVE1_POSE, PREVIEW_MOVE1_POSE, 0, out);
    out.openness += settle;
    return out;
  }
  if (t < 1.60) {
    // Smooth transition into second lip move
    return lerpPoseInto(
      PREVIEW_MOVE1_POSE,
      PREVIEW_MOVE2_POSE,
      smoothstep5((t - 0.96) / 0.64),
      out
    );
  }
  if (t < 2.28) {
    // Soft fade after the second lip move back toward rest
    return lerpPoseInto(
      PREVIEW_MOVE2_POSE,
      PREVIEW_REST_POSE,
      smoothstep5((t - 1.60) / 0.68),
      out
    );
  }
  if (t < 2.74) {
    // Natural pause between lip movements
    return lerpPoseInto(PREVIEW_REST_POSE, PREVIEW_REST_POSE, 0, out);
  }
  if (t < 3.30) {
    // Smooth third conversational movement
    return lerpPoseInto(
      PREVIEW_REST_POSE,
      PREVIEW_MOVE3_POSE,
      smoothstep5((t - 2.74) / 0.56),
      out
    );
  }
  if (t < 3.80) {
    // Soft fade back to rest
    return lerpPoseInto(
      PREVIEW_MOVE3_POSE,
      PREVIEW_REST_POSE,
      smoothstep5((t - 3.30) / 0.50),
      out
    );
  }
  // Natural pause before next cycle
  return lerpPoseInto(PREVIEW_REST_POSE, PREVIEW_REST_POSE, 0, out);
}

/**
 * Samples the Oral Debug Auto-Cycle presets at an unhurried natural pace (zero allocations):
 * Each 2-pose phrase uses smooth C2 transitions with:
 * - A slight pause after the first lip move
 * - A soft fade after the second lip move
 * - A natural pause at rest between each lip movement phrase
 */
export function sampleNaturalOralAutoCycleInto(
  nowMs: number,
  out: OralDebugPoseParams
): OralDebugPoseParams {
  const seq = ORAL_VISEME_PRESETS;
  const activeCount = Math.max(2, seq.length - 1); // exclude index 0 (rest) as active target
  const phraseCount = Math.max(1, Math.ceil(activeCount / 2));
  const phraseMs = 3600;
  const totalCycleMs = phraseCount * phraseMs;
  const wrappedMs = ((nowMs % totalCycleMs) + totalCycleMs) % totalCycleMs;
  const pIdx = Math.floor(wrappedMs / phraseMs) % phraseCount;
  const u = (wrappedMs - pIdx * phraseMs) / phraseMs;

  const restPose = seq[0].pose;
  const idxA = 1 + ((pIdx * 2) % activeCount);
  const idxB = 1 + ((pIdx * 2 + 1) % activeCount);
  const poseA = seq[idxA].pose;
  const poseB = seq[idxB].pose;

  if (u < 0.18) {
    // Smooth transition into first lip move
    return lerpPoseInto(restPose, poseA, smoothstep5(u / 0.18), out);
  }
  if (u < 0.30) {
    // Slight pause after the first lip move
    return lerpPoseInto(poseA, poseA, 0, out);
  }
  if (u < 0.50) {
    // Smooth transition into second lip move
    return lerpPoseInto(poseA, poseB, smoothstep5((u - 0.30) / 0.20), out);
  }
  if (u < 0.62) {
    // Brief hold on second lip move before soft fade
    return lerpPoseInto(poseB, poseB, 0, out);
  }
  if (u < 0.84) {
    // Soft fade after the second lip move back toward rest
    return lerpPoseInto(poseB, restPose, smoothstep5((u - 0.62) / 0.22), out);
  }
  // Natural pause between each lip movement phrase
  return lerpPoseInto(restPose, restPose, 0, out);
}

