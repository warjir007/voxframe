import React from 'react';
import type { FingerJointAnglesDeg } from '../../../../core/types';
import type { HandStudioViewModel } from '../types';

export const JointAngleSliders: React.FC<Pick<
    HandStudioViewModel,
    'jointAngleFilter' |
    'setJointAngleFilter' |
    'fingerJointAngles' |
    'thumbSideSign' |
    'enabledFingerMeta' |
    'activeFingerCount' |
    'handleJointAngleChange' |
    'handleResetJointAngles'
  >> = ({
  jointAngleFilter,
  setJointAngleFilter,
  fingerJointAngles,
  thumbSideSign,
  enabledFingerMeta,
  activeFingerCount,
  handleJointAngleChange,
  handleResetJointAngles,
}) => {
  return (
    <>
                <div className="mt-3 space-y-2.5 border-t border-slate-100 pt-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h4 className="text-[11px] font-semibold text-slate-900">
                        单关节平面旋转 · Joint FK (MCP θ₁ → PIP θ₂ → DIP θ₃)
                      </h4>
                      <p className="text-[10px] text-slate-500">
                        四指向拇指侧弯曲 · 拇指向掌心侧弯曲（自动判定：{thumbSideSign > 0 ? '正侧 +1' : '反侧 -1'}）
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={handleResetJointAngles}
                      className="rounded border border-slate-200 bg-white px-2 py-0.5 text-[10px] font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                    >
                      归零姿态 0°
                    </button>
                  </div>

                  <div className="flex flex-wrap items-center gap-1">
                    <button
                      type="button"
                      onClick={() => setJointAngleFilter('all')}
                      className={`rounded px-2 py-0.5 text-[10px] font-medium cursor-pointer ${
                        jointAngleFilter === 'all'
                          ? 'bg-slate-900 text-white'
                          : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                      }`}
                    >
                      全部 ({activeFingerCount})
                    </button>
                    {enabledFingerMeta.map((fMeta) => (
                      <button
                        key={`jtab-${fMeta.id}`}
                        type="button"
                        onClick={() => setJointAngleFilter(fMeta.id)}
                        className={`rounded px-2 py-0.5 text-[10px] font-medium cursor-pointer ${
                          jointAngleFilter === fMeta.id
                            ? 'bg-slate-900 text-white'
                            : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                        }`}
                      >
                        {fMeta.zhLabel}
                      </button>
                    ))}
                  </div>

                  <div className="vf-scroll max-h-56 space-y-2 overflow-y-auto pr-1">
                    {enabledFingerMeta.length === 0 && (
                      <p className="rounded-md bg-slate-50 px-2.5 py-2 text-[11px] text-slate-500">
                        当前为 0 指模式，没有可调的指关节；如需关节旋转请在上方选择 1–5 指。
                      </p>
                    )}
                    {enabledFingerMeta.filter(
                      (fMeta) => jointAngleFilter === 'all' || jointAngleFilter === fMeta.id
                    ).map((fMeta) => {
                      const ang = fingerJointAngles[fMeta.id];
                      const jointAxes: Array<{ key: keyof FingerJointAnglesDeg; label: string }> = [
                        { key: 'mcp', label: 'MCP θ₁' },
                        { key: 'pip', label: 'PIP θ₂' },
                        { key: 'dip', label: 'DIP θ₃' },
                      ];
                      return (
                        <div
                          key={`jctrl-${fMeta.id}`}
                          className="rounded-lg border border-slate-100 bg-slate-50/70 p-2 space-y-1.5"
                        >
                          <div className="flex items-center justify-between text-[11px] font-medium text-slate-800">
                            <span className="inline-flex items-center gap-1.5">
                              <span
                                className="h-2 w-2 rounded-full"
                                style={{ backgroundColor: fMeta.color }}
                              />
                              {fMeta.zhLabel} · {fMeta.label}
                            </span>
                            <span className="text-[10px] text-slate-500">
                              {fMeta.id === 'thumb' ? '向掌心弯' : '向拇指侧弯'}
                            </span>
                          </div>
                          {jointAxes.map((ax) => {
                            const deg = Math.round(ang[ax.key]);
                            return (
                              <div key={ax.key} className="grid grid-cols-12 items-center gap-2">
                                <span className="col-span-3 font-mono text-[10px] text-slate-600">
                                  {ax.label}
                                </span>
                                <input
                                  aria-label={`${fMeta.label} ${ax.key} rotation`}
                                  type="range"
                                  min={-60}
                                  max={90}
                                  step={1}
                                  value={deg}
                                  onChange={(e) =>
                                    handleJointAngleChange(
                                      fMeta.id,
                                      ax.key,
                                      Number(e.target.value)
                                    )
                                  }
                                  className="col-span-7 h-1.5 w-full cursor-pointer"
                                />
                                <span className="col-span-2 text-right font-mono text-[10px] tabular-nums text-slate-700">
                                  {deg > 0 ? `+${deg}` : deg}°
                                </span>
                              </div>
                            );
                          })}
                        </div>
                      );
                    })}
                  </div>
                </div>
    </>
  );
};
