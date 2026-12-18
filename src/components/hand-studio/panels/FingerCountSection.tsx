import React from 'react';
import { FINGER_META } from '../constants';
import type { HandStudioViewModel } from '../types';

export const FingerCountSection: React.FC<Pick<
    HandStudioViewModel,
    'enabledFingersMap' |
    'activeFingerCount' |
    'handleSetFingerCount' |
    'handleToggleDigit'
  >> = ({
  enabledFingersMap,
  activeFingerCount,
  handleSetFingerCount,
  handleToggleDigit,
}) => {
  return (
    <>
              <section className="p-3.5 sm:p-4 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <h3 className="text-xs font-semibold text-slate-900">
                      手指数量与独立指位 · Finger Count ({activeFingerCount} 指)
                    </h3>
                    <p className="text-[10px] text-slate-500">
                      适配动物爪/卡通手/连指手套（0–5 指可单独增删）
                    </p>
                  </div>
                  <div className="inline-flex rounded-md border border-slate-200 bg-slate-100 p-0.5">
                    {[0, 1, 2, 3, 4, 5].map((cnt) => (
                      <button
                        key={`fcnt-${cnt}`}
                        type="button"
                        onClick={() => handleSetFingerCount(cnt)}
                        className={`min-w-[26px] rounded px-1.5 py-0.5 text-[11px] font-mono font-semibold tabular-nums transition-colors cursor-pointer ${
                          activeFingerCount === cnt
                            ? 'bg-blue-600 text-white shadow-xs'
                            : 'text-slate-600 hover:bg-white hover:text-slate-900'
                        }`}
                      >
                        {cnt}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="grid grid-cols-5 gap-1.5">
                  {FINGER_META.map((fMeta) => {
                    const enabled = enabledFingersMap[fMeta.id];
                    return (
                      <button
                        key={`digit-toggle-${fMeta.id}`}
                        type="button"
                        onClick={() => handleToggleDigit(fMeta.id)}
                        className={`inline-flex items-center justify-center gap-1 rounded-md border px-1.5 py-1 text-[11px] font-medium transition-colors whitespace-nowrap cursor-pointer ${
                          enabled
                            ? 'border-slate-300 bg-white text-slate-900 shadow-xs'
                            : 'border-slate-200 bg-slate-50 text-slate-400 line-through'
                        }`}
                      >
                        <span
                          className="h-2 w-2 shrink-0 rounded-full"
                          style={{ backgroundColor: enabled ? fMeta.color : '#cbd5e1' }}
                        />
                        {fMeta.zhLabel}
                      </button>
                    );
                  })}
                </div>
              </section>
    </>
  );
};
