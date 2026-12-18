import React from 'react';
import { TOOTH_TYPE_OPTIONS } from '../constants';
import { buildToothSvgPath } from '../helpers';
import type { OralStudioViewModel } from '../types';

export const ToothRowStrip: React.FC<Pick<OralStudioViewModel, 'activeArch' | 'setSelectedIndex' | 'activeRow' | 'safeIndex'>> = ({ activeArch, setSelectedIndex, activeRow, safeIndex }) => {
  return (
    <>
        <div className="grid grid-cols-4 sm:grid-cols-10 gap-1.5">
          {activeRow.map((tooth, idx) => {
            const isSel = idx === safeIndex;
            const typeMeta =
              TOOTH_TYPE_OPTIONS.find((o) => o.id === tooth.type) ??
              TOOTH_TYPE_OPTIONS[0];
            const isMissing = !tooth.enabled || tooth.type === 'missing';
            return (
              <button
                key={`${tooth.id}-${idx}`}
                type="button"
                aria-pressed={isSel}
                aria-label={`第 ${idx + 1} 颗牙：${typeMeta.label}${isMissing ? '（缺牙）' : ''}`}
                title={`选中第 ${idx + 1} 颗牙进行编辑`}
                onClick={() => setSelectedIndex(idx)}
                className={`flex flex-col items-center justify-between rounded-lg border px-1 py-1.5 transition-colors cursor-pointer ${
                  isSel
                    ? 'border-blue-600 bg-blue-50/90 text-blue-900'
                    : isMissing
                      ? 'border-dashed border-slate-300 bg-slate-50 text-slate-400 hover:border-slate-400'
                      : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300'
                }`}
              >
                <span className="font-mono text-[10px] tabular-nums text-slate-400">
                  #{idx + 1}
                </span>
                <svg viewBox="0 0 28 32" className="my-0.5 h-6 w-5 overflow-visible">
                  {isMissing ? (
                    <rect
                      x={6}
                      y={5}
                      width={16}
                      height={18}
                      rx={3}
                      fill="none"
                      stroke="currentColor"
                      strokeDasharray="2 2"
                      strokeWidth={1.4}
                    />
                  ) : (
                    <path
                      d={buildToothSvgPath(
                        14,
                        activeArch === 'upper' ? 3 : 29,
                        Math.min(20, 14 * tooth.widthScale),
                        Math.min(27, 13 * tooth.heightScale),
                        activeArch === 'upper',
                        tooth
                      )}
                      fill={tooth.type === 'gold' ? '#f59e0b' : '#f8fafc'}
                      stroke={isSel ? '#2563eb' : '#475569'}
                      strokeWidth={1.4}
                    />
                  )}
                </svg>
                <span className="text-[10px] font-medium whitespace-nowrap truncate max-w-full">
                  {typeMeta.shortLabel}
                </span>
              </button>
            );
          })}
        </div>
    </>
  );
};
