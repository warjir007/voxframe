import React from 'react';
import { Hand, X } from 'lucide-react';
import type { HandStudioViewModel } from '../types';

export const CapsuleGeometrySection: React.FC<Pick<
    HandStudioViewModel,
    'selectedPoint' |
    'setSelectedPoint' |
    'rigidHandMove' |
    'wristSoloMove' |
    'setWristSoloMove' |
    'arm' |
    'palmCenter' |
    'handRadius' |
    'forearmWidth' |
    'sleeveLengthRatio' |
    'updateArm' |
    'moveHandPoint'
  >> = ({
  selectedPoint,
  setSelectedPoint,
  rigidHandMove,
  wristSoloMove,
  setWristSoloMove,
  arm,
  palmCenter,
  handRadius,
  forearmWidth,
  sleeveLengthRatio,
  updateArm,
  moveHandPoint,
}) => {
  return (
    <>
              <section className="p-3.5 sm:p-4 space-y-3">
                <h3 className="text-xs font-semibold text-slate-900">
                  手掌胶囊尺寸与腕/掌中心 · Capsule &amp; Root
                </h3>

                <div className="space-y-2.5 text-xs">
                  <div>
                    <div className="mb-1 flex items-center justify-between">
                      <span className="text-slate-600">Hand Radius · 手掌包裹半径</span>
                      <span className="font-mono tabular-nums text-slate-900">{handRadius}px</span>
                    </div>
                    <input
                      aria-label="Hand Radius"
                      type="range"
                      min={14}
                      max={135}
                      step={1}
                      value={handRadius}
                      onChange={(e) =>
                        updateArm((prev) => ({ ...prev, handRadius: Number(e.target.value) }))
                      }
                      className="h-1.5 w-full cursor-pointer"
                    />
                  </div>

                  <div>
                    <div className="mb-1 flex items-center justify-between">
                      <span className="text-slate-600">Forearm / Wrist Width · 腕部宽度</span>
                      <span className="font-mono tabular-nums text-slate-900">
                        {forearmWidth}px
                      </span>
                    </div>
                    <input
                      aria-label="Forearm Width"
                      type="range"
                      min={14}
                      max={85}
                      step={1}
                      value={forearmWidth}
                      onChange={(e) =>
                        updateArm((prev) => ({ ...prev, forearmWidth: Number(e.target.value) }))
                      }
                      className="h-1.5 w-full cursor-pointer"
                    />
                  </div>

                  <div>
                    <div className="mb-1 flex items-center justify-between">
                      <span className="text-slate-600">Sleeve Ratio · 袖口位置比例</span>
                      <span className="font-mono tabular-nums text-slate-900">
                        {Math.round(sleeveLengthRatio * 100)}%
                      </span>
                    </div>
                    <input
                      aria-label="Sleeve Length Ratio"
                      type="range"
                      min={0}
                      max={1}
                      step={0.05}
                      value={sleeveLengthRatio}
                      onChange={(e) =>
                        updateArm((prev) => ({
                          ...prev,
                          sleeveLengthRatio: Number(e.target.value),
                        }))
                      }
                      className="h-1.5 w-full cursor-pointer"
                    />
                  </div>
                </div>

                {/* Direct Wrist & Palm Center inputs + quick Wrist solo vs rigid toggle */}
                <div className="grid grid-cols-2 gap-3 pt-1 text-xs">
                  <div className="space-y-1">
                    <div className="flex items-center justify-between gap-1">
                      <button
                        type="button"
                        onClick={() => setSelectedPoint('wrist')}
                        className={`text-left text-[11px] font-medium cursor-pointer ${
                          selectedPoint === 'wrist' ? 'text-blue-600' : 'text-slate-600'
                        }`}
                      >
                        Wrist 手腕 (X, Y)
                      </button>
                      <button
                        type="button"
                        onClick={() => setWristSoloMove((v) => !v)}
                        title="Toggle whether dragging Wrist shifts only Wrist (recommended) or all 21 points"
                        className={`rounded px-1.5 py-0.5 text-[10px] font-medium cursor-pointer ${
                          wristSoloMove
                            ? 'bg-amber-50 text-amber-700'
                            : 'bg-emerald-50 text-emerald-700'
                        }`}
                      >
                        {wristSoloMove ? '仅调手腕' : '带动整手'}
                      </button>
                    </div>
                    <div className="grid grid-cols-2 gap-1.5">
                      <input
                        type="number"
                        min={0}
                        max={1000}
                        value={Math.round(arm.wrist.x)}
                        onChange={(e) =>
                          moveHandPoint(
                            'wrist',
                            { x: Number(e.target.value) || arm.wrist.x, y: arm.wrist.y },
                            { deltaOnly: wristSoloMove || !rigidHandMove }
                          )
                        }
                        className="w-full rounded-md border border-slate-200 px-2 py-1 font-mono text-xs tabular-nums focus:border-blue-500 focus:outline-none"
                      />
                      <input
                        type="number"
                        min={0}
                        max={1000}
                        value={Math.round(arm.wrist.y)}
                        onChange={(e) =>
                          moveHandPoint(
                            'wrist',
                            { x: arm.wrist.x, y: Number(e.target.value) || arm.wrist.y },
                            { deltaOnly: wristSoloMove || !rigidHandMove }
                          )
                        }
                        className="w-full rounded-md border border-slate-200 px-2 py-1 font-mono text-xs tabular-nums focus:border-blue-500 focus:outline-none"
                      />
                    </div>
                  </div>

                  <div className="space-y-1">
                    <button
                      type="button"
                      onClick={() => setSelectedPoint('palmCenter')}
                      className={`text-left text-[11px] font-medium cursor-pointer ${
                        selectedPoint === 'palmCenter' ? 'text-blue-600' : 'text-slate-600'
                      }`}
                    >
                      Palm Center 掌心 (X, Y)
                    </button>
                    <div className="grid grid-cols-2 gap-1.5">
                      <input
                        type="number"
                        min={0}
                        max={1000}
                        value={Math.round(palmCenter.x)}
                        onChange={(e) =>
                          moveHandPoint(
                            'palmCenter',
                            { x: Number(e.target.value) || palmCenter.x, y: palmCenter.y },
                            { deltaOnly: !rigidHandMove }
                          )
                        }
                        className="w-full rounded-md border border-slate-200 px-2 py-1 font-mono text-xs tabular-nums focus:border-blue-500 focus:outline-none"
                      />
                      <input
                        type="number"
                        min={0}
                        max={1000}
                        value={Math.round(palmCenter.y)}
                        onChange={(e) =>
                          moveHandPoint(
                            'palmCenter',
                            { x: palmCenter.x, y: Number(e.target.value) || palmCenter.y },
                            { deltaOnly: !rigidHandMove }
                          )
                        }
                        className="w-full rounded-md border border-slate-200 px-2 py-1 font-mono text-xs tabular-nums focus:border-blue-500 focus:outline-none"
                      />
                    </div>
                  </div>
                </div>
              </section>
    </>
  );
};
