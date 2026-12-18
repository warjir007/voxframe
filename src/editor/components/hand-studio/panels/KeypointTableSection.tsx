import React from 'react';
import { MousePointerClick } from 'lucide-react';
import { FINGER_META, JOINT_LABELS } from '../constants';
import type { HandStudioViewModel } from '../types';

export const KeypointTableSection: React.FC<Pick<
    HandStudioViewModel,
    'selectedPoint' |
    'setSelectedPoint' |
    'fingerFilter' |
    'setFingerFilter' |
    'enabledFingerMeta' |
    'getPointValue' |
    'moveHandPoint' |
    'handleStartPlaceFinger' |
    'keypointRows'
  >> = ({
  selectedPoint,
  setSelectedPoint,
  fingerFilter,
  setFingerFilter,
  enabledFingerMeta,
  getPointValue,
  moveHandPoint,
  handleStartPlaceFinger,
  keypointRows,
}) => {
  return (
    <>
              <section className="p-3.5 sm:p-4 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-xs font-semibold text-slate-900">
                    21 关键点坐标列表 · Keypoints
                  </h3>
                  <div className="flex flex-wrap items-center gap-1">
                    <button
                      type="button"
                      onClick={() => setFingerFilter('all')}
                      className={`rounded px-2 py-0.5 text-[11px] font-medium cursor-pointer ${
                        fingerFilter === 'all'
                          ? 'bg-slate-900 text-white'
                          : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                      }`}
                    >
                      All
                    </button>
                    {enabledFingerMeta.map((fMeta) => (
                      <button
                        key={fMeta.id}
                        type="button"
                        onClick={() => {
                          setFingerFilter(fMeta.id);
                          setSelectedPoint(fMeta.keys[3]);
                        }}
                        className={`rounded px-2 py-0.5 text-[11px] font-medium cursor-pointer ${
                          fingerFilter === fMeta.id
                            ? 'bg-slate-900 text-white'
                            : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                        }`}
                      >
                        {fMeta.zhLabel}
                      </button>
                    ))}
                    {fingerFilter !== 'all' && (
                      <button
                        type="button"
                        onClick={() => handleStartPlaceFinger(fingerFilter)}
                        title={`两点快速定${FINGER_META.find((f) => f.id === fingerFilter)?.zhLabel} (指根 -> 指尖)`}
                        className="inline-flex items-center gap-1 rounded bg-amber-500/15 border border-amber-400/50 px-2 py-0.5 text-[11px] font-semibold text-amber-700 hover:bg-amber-500/25 cursor-pointer ml-1"
                      >
                        <MousePointerClick className="h-3 w-3" />
                        两点定{FINGER_META.find((f) => f.id === fingerFilter)?.zhLabel}
                      </button>
                    )}
                  </div>
                </div>

                <div className="vf-scroll max-h-64 lg:max-h-56 overflow-y-auto rounded-lg border border-slate-200 divide-y divide-slate-100">
                  {keypointRows.map((kpId) => {
                    const pt = getPointValue(kpId);
                    const isSel = selectedPoint === kpId;
                    return (
                      <div
                        key={kpId}
                        onClick={() => setSelectedPoint(kpId)}
                        aria-current={isSel || undefined}
                        title={`${JOINT_LABELS[kpId]}（点击选中，拖拽或方向键微调）`}
                        className={`grid grid-cols-12 items-center gap-2 px-2.5 py-2.5 lg:py-1.5 text-xs cursor-pointer transition-colors ${
                          isSel ? 'bg-blue-50/80' : 'hover:bg-slate-50'
                        }`}
                      >
                        <span
                          className={`col-span-6 truncate text-[11px] ${
                            isSel ? 'font-semibold text-blue-700' : 'text-slate-700'
                          }`}
                        >
                          {JOINT_LABELS[kpId]}
                        </span>
                        <div className="col-span-3">
                          <input
                            type="number"
                            min={0}
                            max={1000}
                            value={Math.round(pt.x)}
                            onClick={(e) => {
                              e.stopPropagation();
                              setSelectedPoint(kpId);
                            }}
                            onChange={(e) =>
                              moveHandPoint(
                                kpId,
                                { x: Number(e.target.value) || pt.x, y: pt.y },
                                { deltaOnly: true }
                              )
                            }
                            className="w-full rounded border border-slate-200 bg-white px-1.5 py-0.5 font-mono text-[11px] tabular-nums focus:border-blue-500 focus:outline-none"
                          />
                        </div>
                        <div className="col-span-3">
                          <input
                            type="number"
                            min={0}
                            max={1000}
                            value={Math.round(pt.y)}
                            onClick={(e) => {
                              e.stopPropagation();
                              setSelectedPoint(kpId);
                            }}
                            onChange={(e) =>
                              moveHandPoint(
                                kpId,
                                { x: pt.x, y: Number(e.target.value) || pt.y },
                                { deltaOnly: true }
                              )
                            }
                            className="w-full rounded border border-slate-200 bg-white px-1.5 py-0.5 font-mono text-[11px] tabular-nums focus:border-blue-500 focus:outline-none"
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>
    </>
  );
};
