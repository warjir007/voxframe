/** 新音素姿态模板（纯数据，与面板渲染解耦）。 */
import type { PhonemeEntry } from '../../../../../core/phoneme';

export type InspectorSubTab = 'mouth' | 'tongue' | 'anchors' | 'timing' | 'meta';
export type NewPoseTemplate = 'copy' | 'open_aa' | 'closed_m' | 'round_oo' | 'spread_ee' | 'bite_fv';

export const NEW_POSE_TEMPLATES: Record<
  Exclude<NewPoseTemplate, 'copy'>,
  { label: string; patch: Pick<PhonemeEntry, 'openness' | 'spread' | 'roundness' | 'lipPress' | 'labiodental' | 'tongueLift' | 'tongueCurl' | 'tongueBlade' | 'tongueProtrusion'> }
> = {
  open_aa: {
    label: '张口 Ah',
    patch: { openness: 0.78, spread: 0.1, roundness: 0.05, lipPress: 0, labiodental: 0, tongueLift: 0.06, tongueCurl: -0.25, tongueBlade: 0.05, tongueProtrusion: 0 },
  },
  closed_m: {
    label: '闭口 M/B/P',
    patch: { openness: 0.0, spread: 0.0, roundness: 0.0, lipPress: 0.96, labiodental: 0, tongueLift: 0.0, tongueCurl: 0.0, tongueBlade: 0.0, tongueProtrusion: 0 },
  },
  round_oo: {
    label: '圆唇 Ooh',
    patch: { openness: 0.34, spread: -0.52, roundness: 0.92, lipPress: 0, labiodental: 0, tongueLift: 0.1, tongueCurl: 0.0, tongueBlade: 0.08, tongueProtrusion: 0 },
  },
  spread_ee: {
    label: '展唇 Ee',
    patch: { openness: 0.28, spread: 0.68, roundness: 0.0, lipPress: 0, labiodental: 0, tongueLift: 0.24, tongueCurl: -0.05, tongueBlade: 0.72, tongueProtrusion: 0 },
  },
  bite_fv: {
    label: '咬唇 F/V',
    patch: { openness: 0.16, spread: 0.18, roundness: 0.0, lipPress: 0.15, labiodental: 0.94, tongueLift: 0.04, tongueCurl: 0.0, tongueBlade: 0.05, tongueProtrusion: 0 },
  },
};

export const formatPreviewBadge = (entry: PhonemeEntry): string => {
  const prefix = entry.sourcePreset === 'custom' ? '自定义 ' : '';
  const ipa = entry.ipa ? ` ${entry.ipa}` : '';
  return `${prefix}${entry.symbol}${ipa}`.trim();
};
