/**
 * 口齿分区导航（手机优先）：粘性分段页签 + 中文搜索 + 快捷入口 chip 行。
 * 页签/快捷/搜索结果全部由 catalog.ts 单一数据源生成。
 */
import React, { useMemo, useState } from 'react';
import { Languages, Layers, Link2, Search, SlidersHorizontal, Smile, Sparkles, X } from 'lucide-react';
import type { OralWorkbenchTab } from '../types';
import { ORAL_SECTIONS, ORAL_TAB_LABELS, searchOralSections, type OralSection } from '../catalog';

const TAB_ICONS: Record<OralWorkbenchTab, React.ReactNode> = {
  visemes: <SlidersHorizontal className="h-3.5 w-3.5" />,
  emotionMouth: <Link2 className="h-3.5 w-3.5" />,
  phonemes: <Languages className="h-3.5 w-3.5" />,
  teeth: <Layers className="h-3.5 w-3.5" />,
  tongue: <Sparkles className="h-3.5 w-3.5" />,
  appearance: <Smile className="h-3.5 w-3.5" />,
};
const TAB_ORDER: OralWorkbenchTab[] = ['visemes', 'emotionMouth', 'phonemes', 'teeth', 'tongue', 'appearance'];

export interface WorkbenchNavProps {
  activeTab: OralWorkbenchTab;
  onSwitchTab: (tab: OralWorkbenchTab) => void;
  onJumpToSection: (section: OralSection) => void;
}

export const WorkbenchNav: React.FC<WorkbenchNavProps> = ({ activeTab, onSwitchTab, onJumpToSection }) => {
  const [query, setQuery] = useState('');
  const results = useMemo(() => searchOralSections(query), [query]);
  const shortcuts = useMemo(() => ORAL_SECTIONS.filter((s) => s.shortcut), []);
  const jump = (s: OralSection) => { setQuery(''); onJumpToSection(s); };

  return (
    <div className="sticky top-0 z-30 -mx-3 px-3 py-2 sm:-mx-4 sm:px-4 bg-white/92 backdrop-blur-md border-b border-slate-200/70 space-y-2">
      <div role="tablist" aria-label="口齿调试分区" className="grid grid-cols-3 sm:grid-cols-6 gap-1 rounded-xl border border-slate-200 bg-slate-100/90 p-1">
        {TAB_ORDER.map((id) => {
          const active = activeTab === id;
          return (
            <button key={id} role="tab" type="button" aria-selected={active} onClick={() => onSwitchTab(id)}
              className={`inline-flex min-h-[38px] items-center justify-center gap-1 rounded-lg px-1 py-1.5 text-[11px] sm:text-xs font-medium transition-all cursor-pointer whitespace-nowrap ${active ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900 hover:bg-white/60'}`}>
              <span className="hidden sm:inline-flex shrink-0">{TAB_ICONS[id]}</span>
              <span className="truncate">{ORAL_TAB_LABELS[id]}</span>
            </button>
          );
        })}
      </div>

      <div className="relative">
        <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
        <input type="text" value={query} onChange={(e) => setQuery(e.target.value)}
          placeholder="搜索配置：圆拢 / 大笑 / 舌头 / 透视…"
          aria-label="搜索口齿配置"
          className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2 pl-9 pr-9 text-slate-800 placeholder:text-slate-400" />
        {query && (
          <button type="button" aria-label="清除搜索" onClick={() => setQuery('')}
            className="absolute right-1.5 top-1/2 -translate-y-1/2 rounded-full p-1 text-slate-400 hover:text-slate-700 cursor-pointer">
            <X className="h-4 w-4" />
          </button>
        )}
        {query.trim() && (
          <div className="absolute inset-x-0 top-full z-40 mt-1.5 max-h-[46vh] overflow-y-auto vf-scroll rounded-xl border border-slate-200 bg-white shadow-lg">
            {results.length === 0 ? (
              <p className="px-3.5 py-3 text-xs text-slate-500">没找到「{query}」，试试：圆拢、大笑、舌头、牙齿、音素</p>
            ) : results.map((s) => (
              <button key={s.id} type="button" onClick={() => jump(s)}
                className="flex w-full items-center justify-between gap-2 px-3.5 py-2.5 text-left hover:bg-slate-50 cursor-pointer border-b border-slate-50 last:border-0">
                <span className="text-[13px] font-medium text-slate-800">{s.title}</span>
                <span className="shrink-0 rounded bg-slate-100 px-1.5 py-0.5 text-[10px] text-slate-500">{ORAL_TAB_LABELS[s.tab]}</span>
              </button>
            ))}
          </div>
        )}
      </div>

      <div className="vf-chiprow vf-scroll flex gap-1.5 overflow-x-auto pb-0.5" aria-label="常用配置快捷入口">
        {shortcuts.map((s) => (
          <button key={s.id} type="button" onClick={() => jump(s)}
            className="shrink-0 rounded-full border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-600 hover:border-indigo-300 hover:text-indigo-700 cursor-pointer whitespace-nowrap">
            {s.title.split(' · ')[0]}
          </button>
        ))}
      </div>
    </div>
  );
};
