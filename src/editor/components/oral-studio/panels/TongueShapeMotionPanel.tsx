/**
 * 舌头形状尺寸 / 音素舌动规律（两个独立分区，手机上一次只打开一个）：
 * 大滑杆一行一个，预设横滑 chip；改动实时预览并自动保存。
 */
import React from 'react';
import { createDefaultTongueShapeConfig, getTongueShapeConfigFast, TONGUE_MOTION_PRESETS } from '../../../../core/dentalConfig';
import type { TongueShapeConfig, TongueStyle } from '../../../../core/types';
import type { OralStudioViewModel } from '../types';
import { BigSlider, ChipRow, chipClass, matchesQuery } from './tongueUi';

type Props = Pick<OralStudioViewModel, 'dentalConfig' | 'onChangeDentalConfig'> & { query?: string };

interface Ctrl {
  key: keyof TongueShapeConfig & string;
  label: string;
  hint?: string;
  min: number;
  max: number;
  step: number;
  signed?: boolean;
}

const pct = (signed = false) => (v: number) => `${signed && v >= 0 ? '+' : ''}${Math.round(v * 100)}%`;

const SHAPE_CTRLS: Ctrl[] = [
  { key: 'widthScale', label: '舌体宽度', min: 0.5, max: 1.55, step: 0.02 },
  { key: 'lengthScale', label: '舌体长度', min: 0.55, max: 1.5, step: 0.02 },
  { key: 'tipWidthScale', label: '舌尖宽窄', min: 0.45, max: 1.55, step: 0.02 },
  { key: 'tipSharpness', label: '舌尖锐度', min: 0, max: 1, step: 0.02 },
  { key: 'forkDepth', label: '分叉 / 心形凹', min: 0, max: 1, step: 0.02 },
  { key: 'restHeight', label: '基础舌位', hint: '静息高低', min: -0.65, max: 0.65, step: 0.02, signed: true },
  { key: 'sulcusDepth', label: '舌中沟深', min: 0, max: 2, step: 0.05 },
  { key: 'sheenIntensity', label: '湿润高光', min: 0, max: 2, step: 0.05 },
];

const MOTION_CTRLS: Ctrl[] = [
  { key: 'liftGain', label: '齿龈抬升', hint: 'd/t/n/l', min: 0, max: 2, step: 0.02 },
  { key: 'curlGain', label: '翘舌卷曲', hint: 'zh/sh/r', min: 0, max: 2, step: 0.02 },
  { key: 'bladeGain', label: '舌面贴腭', hint: 'i/e/j/q', min: 0, max: 2, step: 0.02 },
  { key: 'protrusionGain', label: '齿间吐舌', hint: 'th', min: 0, max: 2, step: 0.02 },
  { key: 'flattenInRound', label: '圆唇放平', hint: 'o/u', min: 0, max: 2, step: 0.02 },
  { key: 'motionSmoothness', label: '舌动顺滑度', min: 0, max: 1, step: 0.02 },
  { key: 'microDrift', label: '微颤生物感', min: 0, max: 2, step: 0.05 },
  { key: 'archSlopeGain', label: '张口拱起坡度', min: 0, max: 2, step: 0.02 },
  { key: 'thicknessGain', label: '舌体立体厚度', min: 0, max: 2, step: 0.02 },
];

function useTongueConfig({ dentalConfig, onChangeDentalConfig }: Props) {
  const tc = getTongueShapeConfigFast(dentalConfig);
  const updateTc = (patch: Partial<TongueShapeConfig>) =>
    onChangeDentalConfig({ ...dentalConfig, tongueConfig: { ...tc, ...patch } });
  return { tc, updateTc };
}

const CtrlList: React.FC<{
  ctrls: Ctrl[];
  tc: TongueShapeConfig;
  query: string;
  accent: string;
  updateTc: (patch: Partial<TongueShapeConfig>) => void;
}> = ({ ctrls, tc, query, accent, updateTc }) => (
  <div className="rounded-xl border border-slate-200 bg-white px-3.5 py-1.5">
    {ctrls
      .filter((c) => matchesQuery(query, c.label, c.hint ?? '', c.key))
      .map((c) => (
        <BigSlider
          key={c.key}
          label={c.label}
          hint={c.hint}
          min={c.min}
          max={c.max}
          step={c.step}
          accent={accent}
          value={(tc[c.key] as number | undefined) ?? 1}
          format={pct(c.signed)}
          onChange={(n) => updateTc({ [c.key]: n } as Partial<TongueShapeConfig>)}
        />
      ))}
  </div>
);

export const TongueShapePanel: React.FC<Props> = (props) => {
  const { tc, updateTc } = useTongueConfig(props);
  const query = props.query ?? '';
  if (query.trim() && !SHAPE_CTRLS.some((c) => matchesQuery(query, c.label, c.hint ?? '', '形状'))) return null;
  const curStyle = (props.dentalConfig.tongueStyle || 'anatomical') as TongueStyle;
  return (
    <div className="space-y-2">
      <CtrlList ctrls={SHAPE_CTRLS} tc={tc} query={query} accent="accent-pink-600" updateTc={updateTc} />
      <button
        type="button"
        className="min-h-[44px] w-full rounded-lg border border-slate-200 bg-white px-3 text-[13px] font-medium text-slate-700 cursor-pointer"
        onClick={() => {
          const d = createDefaultTongueShapeConfig(curStyle);
          updateTc({
            visible: true,
            widthScale: d.widthScale, lengthScale: d.lengthScale, tipWidthScale: d.tipWidthScale,
            tipSharpness: d.tipSharpness, forkDepth: d.forkDepth, sulcusDepth: d.sulcusDepth,
            sheenIntensity: d.sheenIntensity, restHeight: d.restHeight,
            archSlopeGain: d.archSlopeGain ?? 1, thicknessGain: d.thicknessGain ?? 1,
          });
        }}
      >
        重置形状
      </button>
    </div>
  );
};

export const TongueMotionPanel: React.FC<Props> = (props) => {
  const { tc, updateTc } = useTongueConfig(props);
  const query = props.query ?? '';
  if (query.trim() && !MOTION_CTRLS.some((c) => matchesQuery(query, c.label, c.hint ?? '', '舌动', '音素'))) return null;
  const activeDesc = TONGUE_MOTION_PRESETS.find((p) => p.id === tc.motionPreset)?.desc;
  return (
    <div className="space-y-2">
      <ChipRow label="舌动预设">
        {TONGUE_MOTION_PRESETS.map((preset) => (
          <button
            key={preset.id}
            type="button"
            title={preset.desc}
            aria-pressed={tc.motionPreset === preset.id}
            className={chipClass(tc.motionPreset === preset.id)}
            onClick={() => updateTc({ ...preset.patch })}
          >
            {preset.label}
          </button>
        ))}
      </ChipRow>
      {activeDesc && <p className="px-1 text-[11.5px] text-slate-500">{activeDesc}</p>}
      <CtrlList ctrls={MOTION_CTRLS} tc={tc} query={query} accent="accent-violet-600" updateTc={updateTc} />
    </div>
  );
};

/** 兼容旧入口：形状+舌动上下排列（新 TongueTab 已分开用上面两个）。 */
export const TongueShapeMotionPanel: React.FC<Props> = (props) => (
  <div className="space-y-3.5">
    <TongueShapePanel {...props} />
    <TongueMotionPanel {...props} />
  </div>
);
