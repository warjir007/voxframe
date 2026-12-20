// Light-theme mobile bottom-sheet picker for the Performance tab:
// many options live here instead of inline button walls.
import React from 'react';
import { Search, X } from 'lucide-react';

export function PickerSheet({ open, title, onClose, search, onSearch, children }: {
  open: boolean; title: string; onClose: () => void;
  search?: string; onSearch?: (v: string) => void; children: React.ReactNode;
}) {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-[90] flex items-end justify-center bg-black/45 sm:items-center"
      role="dialog" aria-modal="true" aria-label={title}
      onPointerDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="relative w-full max-w-[520px] rounded-t-2xl sm:rounded-2xl bg-white shadow-2xl"
        style={{ paddingBottom: 'max(0.75rem, env(safe-area-inset-bottom))' }}>
        <div className="flex items-center justify-between px-3 pt-2.5 pb-1">
          <span className="mx-auto h-1 w-9 rounded-full bg-slate-200 absolute left-1/2 -translate-x-1/2 top-1.5 sm:hidden" aria-hidden="true" />
          <span className="text-[13px] font-bold text-slate-800">{title}</span>
          <button type="button" onClick={onClose} aria-label="关闭"
            className="inline-flex h-7 w-7 items-center justify-center rounded-md bg-slate-100 text-slate-600 cursor-pointer">
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
        {onSearch ? (
          <div className="px-3 pb-2">
            <div className="flex items-center gap-1.5 rounded-lg border border-slate-200 px-2">
              <Search className="h-3.5 w-3.5 shrink-0 text-slate-400" />
              <input value={search ?? ''} onChange={(e) => onSearch(e.target.value)}
                placeholder="搜索…" aria-label="搜索选项"
                className="h-8 w-full bg-transparent text-[13px] text-slate-800 outline-none" />
            </div>
          </div>
        ) : null}
        <div className="max-h-[62dvh] overflow-y-auto overscroll-contain px-3 pb-1">{children}</div>
      </div>
    </div>
  );
}

/** Compact single-row chip scroller (no button walls, no page overflow). */
export function ChipScroller({ children }: { children: React.ReactNode }) {
  return (
    <div className="-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
      {children}
    </div>
  );
}

export const chipCls = (active: boolean, auto = false) =>
  `shrink-0 rounded-md px-2.5 py-1 text-[12px] font-medium transition-colors min-h-[36px] cursor-pointer whitespace-nowrap ${
    active
      ? auto ? 'bg-emerald-600 text-white' : 'bg-blue-600 text-white'
      : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
  }`;
