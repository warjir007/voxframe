/**
 * 校准分区导航（手机优先）：粘性吸顶 + 中文搜索 + 快捷 chip 横滑行。
 * 分区/快捷/搜索结果全部由 catalog.ts 单一数据源生成。
 */
import { useMemo, useState } from 'react';
import { Search, X } from 'lucide-react';
import {
  CALIBRATION_SECTIONS,
  searchCalibrationSections,
  type CalibrationSection,
} from '../catalog';

export interface CalibrationNavProps {
  activeSectionId: string;
  onJumpToSection: (section: CalibrationSection) => void;
}

export function CalibrationNav({ activeSectionId, onJumpToSection }: CalibrationNavProps) {
  const [query, setQuery] = useState('');
  const results = useMemo(() => searchCalibrationSections(query), [query]);
  const shortcuts = useMemo(() => CALIBRATION_SECTIONS.filter((s) => s.shortcut), []);
  const jump = (s: CalibrationSection) => {
    setQuery('');
    onJumpToSection(s);
  };

  return (
    <div className="sticky top-0 z-30 -mx-5 border-b border-slate-200/70 bg-white/92 px-5 py-2 backdrop-blur-md">
      <div className="relative">
        <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
        <input
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="搜索校准配置：横向 / 眼镜 / 上传 / 档案…"
          aria-label="搜索校准配置"
          className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2 pl-9 pr-9 text-[16px] text-slate-800 placeholder:text-slate-400 sm:text-sm"
        />
        {query && (
          <button
            type="button"
            aria-label="清除搜索"
            onClick={() => setQuery('')}
            className="absolute right-1.5 top-1/2 -translate-y-1/2 rounded-full p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        )}
        {query.trim() && (
          <div className="absolute inset-x-0 top-full z-40 mt-1.5 max-h-[46vh] overflow-y-auto rounded-xl border border-slate-200 bg-white shadow-lg">
            {results.length === 0 ? (
              <p className="px-3.5 py-3 text-xs text-slate-500">
                没找到「{query}」，试试：横向、眼镜、上传、档案
              </p>
            ) : (
              results.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => jump(s)}
                  className="flex w-full items-center justify-between gap-2 border-b border-slate-50 px-3.5 py-2.5 text-left last:border-0 hover:bg-slate-50 cursor-pointer"
                >
                  <span className="text-[13px] font-medium text-slate-800">{s.title}</span>
                  <span className="shrink-0 rounded bg-slate-100 px-1.5 py-0.5 text-[10px] text-slate-500">
                    校准
                  </span>
                </button>
              ))
            )}
          </div>
        )}
      </div>

      <div
        className="vf-chiprow vf-scroll mt-2 flex gap-1.5 overflow-x-auto pb-0.5"
        aria-label="校准分区快捷入口"
      >
        {CALIBRATION_SECTIONS.map((s) => {
          const active = activeSectionId === s.id;
          return (
            <button
              key={s.id}
              type="button"
              aria-current={active || undefined}
              onClick={() => jump(s)}
              className={`shrink-0 rounded-full border px-2.5 py-1 text-[11px] font-medium whitespace-nowrap cursor-pointer ${
                active
                  ? 'border-blue-600 bg-blue-600 text-white'
                  : 'border-slate-200 bg-white text-slate-600 hover:border-blue-300 hover:text-blue-700'
              }`}
            >
              {s.title}
            </button>
          );
        })}
        <span className="sr-only">{shortcuts.length} 个常用分区</span>
      </div>
    </div>
  );
}
