/**
 * 表演分区导航（手机优先）：粘性吸顶 + 中文搜索 + 分段分区 + 快捷 chip。
 * 分区/快捷/搜索结果全部由 catalog.ts 单一数据源生成。
 */
import { useMemo, useState } from 'react';
import { Search, X } from 'lucide-react';
import {
  PERFORMANCE_CATALOG,
  PERFORMANCE_SECTIONS,
  searchPerformanceCatalog,
  type PerformanceCatalogEntry,
  type PerformanceSectionId,
} from '../catalog';

export interface PerformanceNavProps {
  section: PerformanceSectionId;
  onSelectSection: (id: PerformanceSectionId) => void;
  onJumpToEntry: (entry: PerformanceCatalogEntry) => void;
}

export function PerformanceNav({ section, onSelectSection, onJumpToEntry }: PerformanceNavProps) {
  const [query, setQuery] = useState('');
  const results = useMemo(() => searchPerformanceCatalog(query), [query]);
  const shortcuts = useMemo(() => PERFORMANCE_CATALOG.filter((e) => e.shortcut), []);
  const jump = (e: PerformanceCatalogEntry) => {
    setQuery('');
    onJumpToEntry(e);
  };

  return (
    <div className="sticky top-12 z-20 -mx-3 -mt-3 border-b border-slate-100 bg-white/92 px-3 py-2 shadow-[0_8px_20px_-14px_rgba(15,23,42,.35)] backdrop-blur-md sm:top-14 sm:-mx-5 sm:-mt-5 sm:px-5">
      <div className="relative">
        <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
        <input
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="搜索表演配置：表情 / 手势 / 分层 / 骨骼…"
          aria-label="搜索表演配置"
          className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2 pl-9 pr-9 text-[16px] text-slate-800 placeholder:text-slate-400 sm:text-sm"
        />
        {query && (
          <button type="button" aria-label="清除搜索" onClick={() => setQuery('')}
            className="absolute right-1.5 top-1/2 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-full text-slate-400 hover:bg-slate-200/70 cursor-pointer">
            <X className="h-4 w-4" />
          </button>
        )}
      </div>
      {query ? (
        <div className="mt-2 flex flex-wrap gap-1.5">
          {results.length === 0 && <span className="text-[12px] text-slate-400">没有匹配的配置</span>}
          {results.map((e) => (
            <button key={e.id} type="button" onClick={() => jump(e)}
              className="min-h-[36px] rounded-full border border-blue-200 bg-blue-50 px-3 text-[12px] font-medium text-blue-700 active:scale-[.98] cursor-pointer">
              {e.title}
            </button>
          ))}
        </div>
      ) : (
        <>
          <div className="mt-2 flex rounded-lg bg-slate-100 p-0.5" role="tablist" aria-label="表演分区">
            {PERFORMANCE_SECTIONS.map((s) => (
              <button key={s.id} type="button" role="tab" aria-selected={section === s.id}
                onClick={() => onSelectSection(s.id)}
                className={`min-h-[36px] flex-1 rounded-md text-[13px] font-medium transition-[color,background-color,box-shadow,transform] duration-150 active:scale-[.98] cursor-pointer ${
                  section === s.id
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-500 hover:text-slate-800'}`}>
                {s.label}
              </button>
            ))}
          </div>
          <div className="mt-2 flex gap-1.5 overflow-x-auto pb-0.5 [mask-image:linear-gradient(to_right,black_92%,transparent)] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            {shortcuts.map((e) => (
              <button key={e.id} type="button" onClick={() => jump(e)}
                className="min-h-[32px] shrink-0 rounded-full border border-slate-200 bg-white px-3 text-[12px] font-medium text-slate-600 active:scale-[.98] cursor-pointer">
                {e.title}
              </button>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
