/**
 * 舌头编排手机 UI 共享件：大触控滑杆（一行一个、标签+数值在上）、
 * 可折叠分组（次要控制藏起来）、横滑 chip 行。所有舌头面板共用，
 * 保证手机上字够大、手指够得着、不用在一堆小控件里找。
 */
import React, { useState } from 'react';
import { ChevronDown } from 'lucide-react';

/** 大滑杆：一行一个，标签与数值一行，滑杆整行可拖（触控高度由 studioCss 放大）。 */
export const BigSlider: React.FC<{
  label: string;
  hint?: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  format?: (v: number) => string;
  accent?: string;
  onChange: (v: number) => void;
}> = ({ label, hint, value, min, max, step = 0.01, format, accent = 'accent-pink-600', onChange }) => (
  <div className="py-1">
    <div className="flex items-baseline justify-between gap-3">
      <label className="text-[13px] font-medium text-slate-800">
        {label}
        {hint && <span className="ml-1.5 text-[11px] font-normal text-slate-400">{hint}</span>}
      </label>
      <span className="shrink-0 rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[12px] tabular-nums text-slate-900">
        {format ? format(value) : value.toFixed(2)}
      </span>
    </div>
    <input
      type="range"
      aria-label={label}
      min={min}
      max={max}
      step={step}
      value={value}
      onChange={(e) => onChange(Number(e.target.value))}
      className={`block h-11 w-full cursor-pointer ${accent}`}
    />
  </div>
);

/** 可折叠分组：标题行整行可点（≥48px），默认只展开常用组。 */
export const TongueGroup: React.FC<{
  title: string;
  summary?: string;
  defaultOpen?: boolean;
  /** 搜索命中时强制展开 */
  forceOpen?: boolean;
  children: React.ReactNode;
}> = ({ title, summary, defaultOpen = false, forceOpen = false, children }) => {
  const [open, setOpen] = useState(defaultOpen);
  const shown = open || forceOpen;
  return (
    <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
      <button
        type="button"
        aria-expanded={shown}
        onClick={() => setOpen((v) => !v)}
        className="flex min-h-[48px] w-full items-center justify-between gap-2 px-3.5 py-2.5 text-left cursor-pointer"
      >
        <span className="text-[13px] font-semibold text-slate-900">{title}</span>
        <span className="flex shrink-0 items-center gap-1.5 text-[11px] text-slate-400">
          {summary && <span className="max-w-[42vw] truncate">{summary}</span>}
          <ChevronDown className={`h-4 w-4 transition-transform ${shown ? 'rotate-180' : ''}`} />
        </span>
      </button>
      {shown && <div className="border-t border-slate-100 px-3.5 pb-3 pt-1">{children}</div>}
    </div>
  );
};

/** 横滑 chip 行（边缘渐隐提示可滑，见 studioCss .vf-chiprow）。 */
export const ChipRow: React.FC<{
  label: string;
  children: React.ReactNode;
}> = ({ label, children }) => (
  <div className="vf-chiprow vf-scroll -mx-0.5 flex gap-1.5 overflow-x-auto px-0.5 pb-1" aria-label={label}>
    {children}
  </div>
);

export const chipClass = (active: boolean) =>
  `min-h-[40px] shrink-0 rounded-full border px-3.5 py-2 text-[12.5px] font-medium whitespace-nowrap cursor-pointer transition-colors ${
    active
      ? 'border-pink-600 bg-pink-600 text-white'
      : 'border-slate-200 bg-white text-slate-700 hover:border-pink-300 hover:text-pink-700'
  }`;

/** 搜索过滤：标签/关键词包含查询即命中（空查询全命中）。 */
export const matchesQuery = (query: string, ...texts: string[]) => {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  return texts.some((t) => t.toLowerCase().includes(q));
};
