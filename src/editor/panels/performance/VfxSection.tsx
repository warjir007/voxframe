// 表演 · 场景特效: quick chips + bottom-sheet picker (was a 14-chip wall).
import { useState } from 'react';
import { ChevronDown, Sparkles } from 'lucide-react';
import type { AvatarVfxMode } from '../../../core/types';
import { PickerSheet, ChipScroller, chipCls } from './PickerSheet';
import type { PerformanceTabProps } from './types';

type Props = Pick<PerformanceTabProps, 'vfxMode' | 'setVfxMode' | 'avatarExpression'>;

const VFX = [
  { id: 'none', label: '无' },
  { id: 'auto-emotion', label: '自动特效' },
  { id: 'hearts', label: 'Hearts 爱心' },
  { id: 'blush-glow', label: 'Blush 脸红' },
  { id: 'anger-vein', label: 'Anger Vein 青筋' },
  { id: 'teardrops', label: 'Teardrops 泪滴' },
  { id: 'sweatdrop', label: 'Sweatdrop 汗滴' },
  { id: 'shock-bolts', label: 'Shock Bolts 震惊' },
  { id: 'thought-bulb', label: 'Idea Bulb 灯泡' },
  { id: 'stars-aura', label: 'Stars Aura 星光' },
  { id: 'fire', label: 'Fire Breath 喷火' },
  { id: 'rolling-eyes', label: 'Roll Eyes 翻白眼' },
  { id: 'laser-eyes', label: 'Laser Eyes 激光眼' },
  { id: 'sparkles', label: 'Sparkles 闪光' },
] as const;

export function VfxSection({ vfxMode, setVfxMode, avatarExpression }: Props) {
  const [sheet, setSheet] = useState(false);
  const current = VFX.find((v) => v.id === vfxMode);
  const pick = (id: AvatarVfxMode) => { setVfxMode(id); setSheet(false); };
  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <span className="flex items-center gap-1.5 text-xs font-semibold text-slate-800">
          <Sparkles className="h-3.5 w-3.5 text-blue-600" /> 场景特效
        </span>
        <span className="text-[11px] text-slate-500">
          {vfxMode === 'auto-emotion' ? `自动 (${avatarExpression})` : current?.label ?? vfxMode}
        </span>
      </div>
      <div className="flex items-start gap-1.5">
      <div className="min-w-0 flex-1"><ChipScroller>
        <button type="button" onClick={() => pick('none')} className={chipCls(vfxMode === 'none')}>无</button>
        <button type="button" onClick={() => pick('auto-emotion')} className={chipCls(vfxMode === 'auto-emotion', true)}>自动特效</button>
        {vfxMode !== 'none' && vfxMode !== 'auto-emotion' && current && (
          <button type="button" onClick={() => setSheet(true)} className={chipCls(true)}>{current.label}</button>
        )}
      </ChipScroller></div>
        <button type="button" onClick={() => setSheet(true)}
          className="inline-flex shrink-0 items-center gap-0.5 rounded-md border border-blue-200 bg-blue-50 px-2.5 py-1 text-[12px] font-medium text-blue-700 min-h-[36px] cursor-pointer whitespace-nowrap">
          全部特效 <ChevronDown className="h-3 w-3" />
        </button>
      </div>
      <p className="text-[11px] text-slate-500">舞台背景与边框在舞台快捷切换里调整。</p>
      <PickerSheet open={sheet} title="选择特效" onClose={() => setSheet(false)}>
        <div className="grid grid-cols-2 gap-1.5 pb-2">
          {VFX.map((v) => (
            <button key={v.id} type="button" onClick={() => pick(v.id)}
              className={`rounded-lg px-2 py-2 text-[12px] font-medium min-h-[40px] cursor-pointer ${
                vfxMode === v.id
                  ? v.id === 'auto-emotion' ? 'bg-emerald-600 text-white' : 'bg-blue-600 text-white'
                  : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50'}`}>
              {v.label}
            </button>
          ))}
        </div>
      </PickerSheet>
    </div>
  );
}
