import React from 'react';
import { Check, Hand, Undo2, X } from 'lucide-react';
import type { HandStudioViewModel } from '../types';

export const HandStudioHeader: React.FC<Pick<
    HandStudioViewModel,
    'onClose' |
    'side' |
    'leftViewerHint' |
    'rightViewerHint' |
    'handleRevertModalChanges' |
    'handleSwitchSide'
  >> = ({
  onClose,
  side,
  leftViewerHint,
  rightViewerHint,
  handleRevertModalChanges,
  handleSwitchSide,
}) => {
  return (
    <>
        <header className="vf-safe-t vf-safe-x flex shrink-0 flex-wrap items-center justify-between gap-2 sm:gap-3 border-b border-slate-200 bg-white px-3.5 py-2.5 sm:px-5 sm:py-3">
          <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
            <div className="flex h-8 w-8 sm:h-9 sm:w-9 shrink-0 items-center justify-center rounded-lg bg-blue-50 text-blue-600">
              <Hand className="h-4 w-4 sm:h-4.5 sm:w-4.5" />
            </div>
            <div className="min-w-0">
              <h2 className="truncate text-sm font-semibold text-slate-900">
                Hand Anchor Studio · 手部 21 点精调
              </h2>
              <p className="hidden sm:block truncate text-xs text-slate-500">
                Wrist · Palm Center · 20 Finger Joints · Cutout Capsule (0–1000 Space)
              </p>
            </div>
          </div>

          {/* Left / Right Hand Selector with Viewer Side Indicator */}
          <div className="inline-flex rounded-lg border border-slate-200 bg-slate-100/80 p-0.5 max-w-full overflow-x-auto no-scrollbar">
            {(
              [
                {
                  id: 'left' as const,
                  label: `Left Arm (${leftViewerHint})`,
                  dot: '#22d3ee',
                },
                {
                  id: 'right' as const,
                  label: `Right Arm (${rightViewerHint})`,
                  dot: '#fb923c',
                },
              ]
            ).map((item) => {
              const active = side === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleSwitchSide(item.id)}
                  aria-pressed={active}
                  className={`inline-flex min-h-11 sm:min-h-[34px] items-center gap-1.5 rounded-md px-2.5 sm:px-3 py-1 text-[11px] sm:text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                    active
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <span
                    className="h-2 w-2 rounded-full shrink-0"
                    style={{ backgroundColor: item.dot }}
                  />
                  {item.label}
                </button>
              );
            })}
          </div>

          {/* Right Header Actions */}
          <div className="flex items-center gap-1.5 sm:gap-2">
            <button
              type="button"
              onClick={handleRevertModalChanges}
              className="inline-flex min-h-11 sm:min-h-[34px] items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 sm:px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap cursor-pointer"
            >
              <Undo2 className="h-3.5 w-3.5" />
              <span>Revert</span>
              <span className="hidden sm:inline">还原</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="inline-flex min-h-11 sm:min-h-[34px] items-center gap-1.5 rounded-lg bg-blue-600 px-3 sm:px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-blue-700 whitespace-nowrap cursor-pointer"
            >
              <Check className="h-3.5 w-3.5" />
              <span>Done</span>
              <span className="hidden sm:inline">完成</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="关闭手部锚点精调 Close" title="关闭 (Esc)"
              className="flex h-11 w-11 sm:h-9 sm:w-9 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700 cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </header>
    </>
  );
};
