// Mobile bottom-sheet picker: many options live here instead of inline
// button walls. Compact chrome, thumb-reachable, safe-area aware.
import React from 'react';
import { X } from 'lucide-react';

export function MobileSheet({
  open,
  title,
  onClose,
  children,
}: {
  open: boolean;
  title: string;
  onClose: () => void;
  children: React.ReactNode;
}) {
  if (!open) return null;
  return (
    <div
      className="fixed inset-0 z-[90] flex items-end justify-center bg-black/55 sm:items-center"
      role="dialog"
      aria-modal="true"
      aria-label={title}
      onPointerDown={(e) => {
        e.stopPropagation();
        if (e.target === e.currentTarget) onClose();
      }}
      onClick={(e) => e.stopPropagation()}
    >
      <div
        className="relative w-full max-w-[520px] rounded-t-2xl sm:rounded-2xl border border-white/10 bg-slate-900 text-slate-100 shadow-2xl"
        style={{ paddingBottom: 'max(0.75rem, env(safe-area-inset-bottom))' }}
        onPointerDown={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-3 pt-2 pb-1">
          <span className="mx-auto h-1 w-9 rounded-full bg-white/25 absolute left-1/2 -translate-x-1/2 top-1.5 sm:hidden" aria-hidden="true" />
          <span className="text-[12px] font-bold">{title}</span>
          <button
            type="button"
            onClick={onClose}
            aria-label="关闭"
            className="inline-flex h-7 w-7 items-center justify-center rounded-md bg-white/10 text-slate-200 cursor-pointer"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
        <div className="max-h-[68dvh] overflow-y-auto overscroll-contain px-3 pb-1">
          {children}
        </div>
      </div>
    </div>
  );
}
