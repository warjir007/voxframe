/**
 * 舌头姿态调试：快速姿态 chip 横滑 + 大滑杆。
 * 与真人预览/透视/3D 舌头共用同一份 oralParams，拖动即实时预览；
 * 只影响调试姿态，不保存、不污染音素库。
 */
import React from 'react';
import { DEFAULT_ORAL_DEBUG_POSE, ORAL_VISEME_PRESETS, type OralDebugPoseParams } from '../../../../core/oralPresets';
import { BigSlider, ChipRow, chipClass, matchesQuery } from './tongueUi';

const QUICK_POSES: Array<{ id: string; label: string }> = [
  { id: 'aa', label: '自然放松' },
  { id: 'dtnl', label: '抵龈 d/t/n/l' },
  { id: 'zh', label: '翘舌 zh/sh/r' },
  { id: 'lr', label: '卷舌 l/r' },
  { id: 'ee', label: '贴腭 i/e' },
  { id: 'th', label: '伸舌 th' },
  { id: 'sz', label: '嘶音 s/z' },
  { id: 'oo', label: '圆唇 o/u' },
];

const CONTROLS: Array<{
  key: 'openness' | 'tongueLift' | 'tongueCurl' | 'tongueBlade' | 'tongueBack' | 'tongueProtrusion';
  label: string; hint: string; min: number; max: number;
}> = [
  { key: 'openness', label: '张口度', hint: '预览口型', min: 0.08, max: 1 },
  { key: 'tongueLift', label: '舌尖抬升', hint: 'd/t/n/l', min: 0, max: 1 },
  { key: 'tongueCurl', label: '卷舌曲率', hint: 'zh/ch/sh/r', min: -1, max: 1 },
  { key: 'tongueBlade', label: '舌面贴腭', hint: 'j/q/x', min: 0, max: 1 },
  { key: 'tongueBack', label: '舌根抬起', hint: 'g/k/后元音', min: 0, max: 1 },
  { key: 'tongueProtrusion', label: '伸舌出齿', hint: 'th', min: 0, max: 1 },
];

export interface TonguePosePanelProps {
  oralParams: OralDebugPoseParams;
  oralDebugActive: boolean;
  onToggleOralDebugActive: (active: boolean) => void;
  onToggleOralDebugAutoCycle: (auto: boolean) => void;
  onChangeOralParams: (next: OralDebugPoseParams) => void;
  query?: string;
}

export const TonguePosePanel: React.FC<TonguePosePanelProps> = (p) => {
  const query = p.query ?? '';
  const applyPose = (next: OralDebugPoseParams) => {
    if (!p.oralDebugActive) p.onToggleOralDebugActive(true);
    p.onToggleOralDebugAutoCycle(false);
    p.onChangeOralParams(next);
  };
  const visible = CONTROLS.filter((c) => matchesQuery(query, c.label, c.hint, '姿态'));
  if (query.trim() && visible.length === 0) return null;

  return (
    <div className="space-y-2">
      <ChipRow label="快速舌位姿态">
        {QUICK_POSES.map((item) => (
          <button
            key={item.id}
            type="button"
            className={chipClass(false)}
            onClick={() => {
              const preset = ORAL_VISEME_PRESETS.find((x) => x.id === item.id);
              if (preset) applyPose(preset.pose);
            }}
          >
            {item.label}
          </button>
        ))}
        <button type="button" className={chipClass(false)} onClick={() => applyPose(DEFAULT_ORAL_DEBUG_POSE)}>
          重置姿态
        </button>
      </ChipRow>
      <div className="rounded-xl border border-slate-200 bg-white px-3.5 py-1.5">
        {visible.map((c) => (
          <BigSlider
            key={c.key}
            label={c.label}
            hint={c.hint}
            min={c.min}
            max={c.max}
            step={0.02}
            value={p.oralParams[c.key] ?? 0}
            format={(v) => `${v >= 0 && c.min < 0 ? '+' : ''}${Math.round(v * 100)}%`}
            onChange={(n) => applyPose({ ...p.oralParams, [c.key]: n })}
          />
        ))}
      </div>
      <p className="px-1 text-[11.5px] text-slate-400">姿态只用于调试预览，不保存；切到「真人/透视」预览看同一姿态在嘴里的样子。</p>
    </div>
  );
};
