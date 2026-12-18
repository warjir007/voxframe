import React from 'react';
import { POSE_OPTIONS } from '../constants';
import type { HandStudioViewModel } from '../types';

export const PoseCurlControls: React.FC<Pick<
    HandStudioViewModel,
    'arm' |
    'curls' |
    'enabledFingerMeta' |
    'handleApplyPosePreset' |
    'handleFingerCurlChange'
  >> = ({
  arm,
  curls,
  enabledFingerMeta,
  handleApplyPosePreset,
  handleFingerCurlChange,
}) => {
  return (
    <>
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-semibold text-slate-900">
                    手势预设与手指弯曲度 · Pose &amp; Finger Curls
                  </h3>
                  <span className="font-mono text-[11px] text-slate-500">{arm.poseClass}</span>
                </div>

                <div className="grid grid-cols-3 gap-1.5">
                  {POSE_OPTIONS.map((p) => {
                    const active = arm.poseClass === p.id;
                    return (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => handleApplyPosePreset(p.id)}
                        className={`rounded-md px-2 py-1.5 text-[11px] font-medium transition-colors whitespace-nowrap cursor-pointer ${
                          active
                            ? 'bg-blue-600 text-white'
                            : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                        }`}
                      >
                        {p.zh} · {p.label}
                      </button>
                    );
                  })}
                </div>

                <div className="space-y-2 pt-1 text-xs">
                  {enabledFingerMeta.length === 0 ? (
                    <p className="rounded-md bg-slate-50 px-2.5 py-2 text-[11px] text-slate-500">
                      当前为 0 指模式，如需独立指爪动作请在上方选择 1–5 指。
                    </p>
                  ) : (
                    enabledFingerMeta.map((fMeta) => {
                      const val = curls[fMeta.id];
                      return (
                        <div key={fMeta.id} className="grid grid-cols-12 items-center gap-2">
                          <div className="col-span-4 flex items-center gap-1.5">
                            <span
                              className="h-2 w-2 shrink-0 rounded-full"
                              style={{ backgroundColor: fMeta.color }}
                            />
                            <span className="truncate text-[11px] text-slate-700">
                              {fMeta.zhLabel} {fMeta.label}
                            </span>
                          </div>
                          <input
                            aria-label={`${fMeta.label} curl`}
                            type="range"
                            min={0}
                            max={1}
                            step={0.02}
                            value={val}
                            onChange={(e) =>
                              handleFingerCurlChange(fMeta.id, Number(e.target.value))
                            }
                            className="col-span-6 h-1.5 w-full cursor-pointer"
                          />
                          <span className="col-span-2 text-right font-mono text-[11px] tabular-nums text-slate-600">
                            {Math.round(val * 100)}%
                          </span>
                        </div>
                      );
                    })
                  )}
                </div>
    </>
  );
};
