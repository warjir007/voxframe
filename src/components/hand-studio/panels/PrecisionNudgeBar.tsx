import React from 'react';
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, X } from 'lucide-react';
import { JOINT_LABELS } from '../constants';
import type { HandStudioViewModel } from '../types';

export const PrecisionNudgeBar: React.FC<Pick<
    HandStudioViewModel,
    'selectedPoint' |
    'nudgeStep' |
    'setNudgeStep' |
    'moveHandPoint' |
    'selectedCoord'
  >> = ({ selectedPoint, nudgeStep, setNudgeStep, moveHandPoint, selectedCoord }) => {
  return (
    <>
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-800 bg-slate-900 px-3 py-2 sm:px-4 sm:py-2.5 text-xs text-slate-200">
              <div className="flex flex-1 items-center gap-2.5 sm:gap-3 min-w-0">
                <span className="truncate font-medium text-slate-100">{JOINT_LABELS[selectedPoint]}</span>
                <span className="shrink-0 font-mono text-[11px] tabular-nums text-cyan-300">
                  X: {selectedCoord.x} · Y: {selectedCoord.y}
                </span>
                <span className="hidden md:inline shrink-0 text-[10px] text-slate-400">
                  拖拽锚点或用方向键微调（Shift 粗调）
                </span>
              </div>

              <div className="flex items-center gap-1.5">
                <div className="inline-flex rounded-md border border-slate-700 bg-slate-800 p-0.5 text-[11px]">
                  {([1, 5] as const).map((step) => (
                    <button
                      key={step}
                      type="button"
                      onClick={() => setNudgeStep(step)}
                      className={`min-h-[30px] rounded px-2 py-0.5 font-mono tabular-nums cursor-pointer ${
                        nudgeStep === step
                          ? 'bg-blue-600 text-white'
                          : 'text-slate-300 hover:text-white'
                      }`}
                    >
                      {step}px
                    </button>
                  ))}
                </div>
                <div className="inline-flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() =>
                      moveHandPoint(selectedPoint, {
                        x: selectedCoord.x - nudgeStep,
                        y: selectedCoord.y,
                      })
                    }
                    aria-label="Nudge left"
                    className="flex h-11 w-11 sm:h-8 sm:w-8 items-center justify-center rounded border border-slate-700 bg-slate-800 hover:bg-slate-700 active:bg-slate-600 cursor-pointer"
                  >
                    <ArrowLeft className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      moveHandPoint(selectedPoint, {
                        x: selectedCoord.x,
                        y: selectedCoord.y - nudgeStep,
                      })
                    }
                    aria-label="Nudge up"
                    className="flex h-11 w-11 sm:h-8 sm:w-8 items-center justify-center rounded border border-slate-700 bg-slate-800 hover:bg-slate-700 active:bg-slate-600 cursor-pointer"
                  >
                    <ArrowUp className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      moveHandPoint(selectedPoint, {
                        x: selectedCoord.x,
                        y: selectedCoord.y + nudgeStep,
                      })
                    }
                    aria-label="Nudge down"
                    className="flex h-11 w-11 sm:h-8 sm:w-8 items-center justify-center rounded border border-slate-700 bg-slate-800 hover:bg-slate-700 active:bg-slate-600 cursor-pointer"
                  >
                    <ArrowDown className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      moveHandPoint(selectedPoint, {
                        x: selectedCoord.x + nudgeStep,
                        y: selectedCoord.y,
                      })
                    }
                    aria-label="Nudge right"
                    className="flex h-11 w-11 sm:h-8 sm:w-8 items-center justify-center rounded border border-slate-700 bg-slate-800 hover:bg-slate-700 active:bg-slate-600 cursor-pointer"
                  >
                    <ArrowRight className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            </div>
    </>
  );
};
