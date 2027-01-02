/**
 * 舌头编排页签（手机优先重排）：
 * - 预览不在本页堆：3D 舌头/真人/透视都在上方粘性预览列，编辑时一直可见；
 * - 本页只有搜索 + 分区横滑导航 + 手风琴（一次只展开一组，不再一堆 UI 堆着）；
 * - 点分区自动切到对应预览（3D/姿态→3D舌头，样式/形状/舌动→真人）；
 * - 搜索直接过滤到滑杆，命中的组自动展开。
 */
import React, { useState } from 'react';
import { ChevronDown, Search, X } from 'lucide-react';
import type { OralStudioViewModel } from '../types';
import { oralSectionDomId, type OralPreviewMode } from '../catalog';
import { Tongue3DPanel } from '../panels/Tongue3DPanel';
import { TonguePosePanel } from '../panels/TonguePosePanel';
import { TongueCard } from '../panels/TongueCard';
import { TongueMotionPanel, TongueShapePanel } from '../panels/TongueShapeMotionPanel';
import { TongueStudioVisualizerCard } from '../panels/TongueStudioVisualizerCard';
import { ChipRow, chipClass } from '../panels/tongueUi';

export interface TongueTabProps extends Pick<
  OralStudioViewModel,
  | 'dentalConfig'
  | 'onChangeDentalConfig'
  | 'oralParams'
  | 'oralDebugActive'
  | 'onToggleOralDebugActive'
  | 'onToggleOralDebugAutoCycle'
  | 'onChangeOralParams'
> {
  previewMode: OralPreviewMode;
  onChangePreviewMode: (mode: OralPreviewMode) => void;
  onOpenTeeth?: () => void;
  onOpenAppearance?: () => void;
}

type SectionId = 'tongue-3d' | 'tongue-pose' | 'tongue' | 'tongue-shape' | 'tongue-motion' | 'tongue-studio';

const SECTIONS: Array<{ id: SectionId; label: string; desc: string; preview: OralPreviewMode }> = [
  { id: 'tongue-3d', label: '3D舌头', desc: '形状 · 位置 · 外观，拖动实时预览', preview: 'tongue3d' },
  { id: 'tongue-pose', label: '姿态调试', desc: '抬舌 · 卷舌 · 伸舌，只影响预览', preview: 'tongue3d' },
  { id: 'tongue', label: '样式色泽', desc: '2D 舌头样式与颜色', preview: 'real' },
  { id: 'tongue-shape', label: '形状尺寸', desc: '舌宽 · 舌长 · 舌尖 · 中沟', preview: 'real' },
  { id: 'tongue-motion', label: '音素舌动', desc: '说话时舌头怎么动', preview: 'real' },
  { id: 'tongue-studio', label: '蓝图剖面', desc: '俯视拖点塑形 · 侧面剖面', preview: 'xray' },
];

export const TongueTab: React.FC<TongueTabProps> = (p) => {
  const [open, setOpen] = useState<SectionId>('tongue-3d');
  const [query, setQuery] = useState('');
  const searching = query.trim().length > 0;

  const goSection = (s: (typeof SECTIONS)[number]) => {
    setOpen(s.id);
    p.onChangePreviewMode(s.preview);
    window.setTimeout(() => {
      document.getElementById(oralSectionDomId(s.id))?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 60);
  };

  const body = (id: SectionId) => {
    switch (id) {
      case 'tongue-3d':
        return <Tongue3DPanel dentalConfig={p.dentalConfig} onChangeDentalConfig={p.onChangeDentalConfig} query={query} />;
      case 'tongue-pose':
        return (
          <TonguePosePanel
            oralParams={p.oralParams}
            oralDebugActive={p.oralDebugActive}
            onToggleOralDebugActive={p.onToggleOralDebugActive}
            onToggleOralDebugAutoCycle={p.onToggleOralDebugAutoCycle}
            onChangeOralParams={p.onChangeOralParams}
            query={query}
          />
        );
      case 'tongue':
        return <TongueCard dentalConfig={p.dentalConfig} onChangeDentalConfig={p.onChangeDentalConfig} query={query} />;
      case 'tongue-shape':
        return <TongueShapePanel dentalConfig={p.dentalConfig} onChangeDentalConfig={p.onChangeDentalConfig} query={query} />;
      case 'tongue-motion':
        return <TongueMotionPanel dentalConfig={p.dentalConfig} onChangeDentalConfig={p.onChangeDentalConfig} query={query} />;
      case 'tongue-studio':
        if (searching && !['蓝图', '剖面', '俯视', '矢状'].some((k) => query.includes(k))) return null;
        return (
          <TongueStudioVisualizerCard
            dentalConfig={p.dentalConfig}
            onChangeDentalConfig={p.onChangeDentalConfig}
            oralParams={p.oralParams}
          />
        );
    }
  };

  return (
    <div className="space-y-2.5">
      <div className="relative">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
        <input
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="搜索舌头配置：宽度 / 卷舌 / 颜色…"
          aria-label="搜索舌头配置"
          className="w-full rounded-xl border border-slate-200 bg-white py-2.5 pl-9 pr-9 text-slate-800 placeholder:text-slate-400"
        />
        {query && (
          <button
            type="button"
            aria-label="清除搜索"
            onClick={() => setQuery('')}
            className="absolute right-1.5 top-1/2 -translate-y-1/2 rounded-full p-1.5 text-slate-400 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        )}
      </div>

      {!searching && (
        <ChipRow label="舌头编排分区">
          {SECTIONS.map((s) => (
            <button key={s.id} type="button" aria-pressed={open === s.id} className={chipClass(open === s.id)} onClick={() => goSection(s)}>
              {s.label}
            </button>
          ))}
        </ChipRow>
      )}

      {SECTIONS.map((s) => {
        const expanded = searching || open === s.id;
        const content = expanded ? body(s.id) : null;
        if (searching && !content) return null;
        return (
          <section key={s.id} id={oralSectionDomId(s.id)} className="scroll-mt-[150px]">
            <button
              type="button"
              aria-expanded={expanded}
              onClick={() => (open === s.id && !searching ? undefined : goSection(s))}
              className={`flex min-h-[52px] w-full items-center justify-between gap-2 rounded-xl border px-3.5 py-2 text-left cursor-pointer ${expanded ? 'border-pink-300 bg-pink-50' : 'border-slate-200 bg-white'}`}
            >
              <span className="min-w-0">
                <span className="block text-[14px] font-semibold text-slate-900">{s.label}</span>
                <span className="block truncate text-[11.5px] text-slate-500">{s.desc}</span>
              </span>
              <ChevronDown className={`h-5 w-5 shrink-0 text-slate-400 transition-transform ${expanded ? 'rotate-180' : ''}`} />
            </button>
            {expanded && <div className="pt-2">{content}</div>}
          </section>
        );
      })}

      {searching && SECTIONS.every((s) => !body(s.id)) && (
        <p className="rounded-xl border border-slate-200 bg-white px-3.5 py-3 text-[13px] text-slate-500">
          没找到「{query}」，试试：宽度、卷舌、颜色、伸舌
        </p>
      )}

      {(p.onOpenTeeth || p.onOpenAppearance) && (
        <div className="flex gap-2 pt-1">
          {p.onOpenTeeth && (
            <button type="button" onClick={p.onOpenTeeth} className="min-h-[44px] flex-1 rounded-lg border border-slate-200 bg-white px-3 text-[13px] font-medium text-slate-700 cursor-pointer">
              去牙齿编排 →
            </button>
          )}
          {p.onOpenAppearance && (
            <button type="button" onClick={p.onOpenAppearance} className="min-h-[44px] flex-1 rounded-lg border border-slate-200 bg-white px-3 text-[13px] font-medium text-slate-700 cursor-pointer">
              去口腔与表达 →
            </button>
          )}
        </div>
      )}
    </div>
  );
};
