import React from 'react';
import { makeDefaultTooth } from '../../../../core/dentalConfig';
import { CopyCheck } from 'lucide-react';
import { TOOTH_TYPE_OPTIONS } from '../constants';
import type { OralStudioViewModel } from '../types';

export const SelectedToothInspector: React.FC<Pick<
    OralStudioViewModel,
    'mouthStyle' |
    'activeArch' |
    'activeRow' |
    'safeIndex' |
    'selectedTooth' |
    'updateSelectedTooth' |
    'handleSelectToothType' |
    'handleMirrorToPair' |
    'handleApplyTypeToArch'
  >> = ({
  mouthStyle,
  activeArch,
  activeRow,
  safeIndex,
  selectedTooth,
  updateSelectedTooth,
  handleSelectToothType,
  handleMirrorToPair,
  handleApplyTypeToArch,
}) => {
  return (
    <>
        {!selectedTooth && (
          <p className="rounded-lg border border-dashed border-slate-300 bg-slate-50 px-3 py-4 text-center text-[11px] text-slate-500">
            当前牙排暂无牙齿，点击上方「加一颗」后即可逐颗编辑形态与材质。
          </p>
        )}
        {selectedTooth && (
          <div className="rounded-lg border border-slate-200 bg-slate-50/40 p-4 space-y-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs">
                <span className="font-semibold text-slate-900">
                  当前编辑：{activeArch === 'upper' ? '上排' : '下排'}第 {safeIndex + 1} 颗
                </span>
                <span className="text-slate-400">·</span>
                <span className="font-mono text-[11px] tabular-nums text-slate-600">
                  宽 {selectedTooth.widthScale.toFixed(2)}x · 长 {selectedTooth.heightScale.toFixed(2)}x
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={handleMirrorToPair}
                  className="inline-flex items-center gap-1 rounded border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50 cursor-pointer whitespace-nowrap"
                  title="将当前牙齿的类型与对称几何复制到另一侧对应牙位"
                >
                  <CopyCheck className="h-3 w-3 text-blue-600" />
                  同步对称牙 (#{activeRow.length - safeIndex})
                </button>
                <button
                  type="button"
                  onClick={handleApplyTypeToArch}
                  className="rounded border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50 cursor-pointer whitespace-nowrap"
                >
                  应用到整排
                </button>
                <button
                  type="button"
                  onClick={() =>
                    updateSelectedTooth(() =>
                      makeDefaultTooth(activeArch, safeIndex, activeRow.length, mouthStyle)
                    )
                  }
                  className="rounded border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-600 hover:bg-slate-50 cursor-pointer whitespace-nowrap"
                >
                  重置此颗
                </button>
              </div>
            </div>

            {/* 7 Tooth Types */}
            <div>
              <div className="mb-1.5 text-[11px] font-medium text-slate-600">
                牙齿形态与材质类型
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-1.5">
                {TOOTH_TYPE_OPTIONS.map((opt) => {
                  const active = selectedTooth.type === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      aria-pressed={active}
                      onClick={() => handleSelectToothType(opt.id)}
                      className={`rounded-md border px-2 py-1.5 text-[11px] font-medium transition-colors whitespace-nowrap cursor-pointer ${
                        active
                          ? 'border-blue-600 bg-blue-600 text-white'
                          : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Individual Tooth Sliders */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-x-4 gap-y-3">
              <div>
                <div className="flex items-center justify-between text-xs">
                  <label htmlFor="tooth-width" className="font-medium text-slate-700">
                    宽度 Width
                  </label>
                  <span className="font-mono tabular-nums text-slate-900">
                    {selectedTooth.widthScale.toFixed(2)}x
                  </span>
                </div>
                <input
                  id="tooth-width"
                  type="range"
                  min={0.45}
                  max={1.8}
                  step={0.02}
                  value={selectedTooth.widthScale}
                  onChange={(e) =>
                    updateSelectedTooth((t) => ({
                      ...t,
                      widthScale: Number(e.target.value),
                    }))
                  }
                  className="mt-1.5 h-1.5 w-full cursor-pointer"
                />
              </div>

              <div>
                <div className="flex items-center justify-between text-xs">
                  <label htmlFor="tooth-height" className="font-medium text-slate-700">
                    长度 / 尖牙伸长
                  </label>
                  <span className="font-mono tabular-nums text-slate-900">
                    {selectedTooth.heightScale.toFixed(2)}x
                  </span>
                </div>
                <input
                  id="tooth-height"
                  type="range"
                  min={0.45}
                  max={2.3}
                  step={0.02}
                  value={selectedTooth.heightScale}
                  onChange={(e) =>
                    updateSelectedTooth((t) => ({
                      ...t,
                      heightScale: Number(e.target.value),
                    }))
                  }
                  className="mt-1.5 h-1.5 w-full cursor-pointer"
                />
              </div>

              <div>
                <div className="flex items-center justify-between text-xs">
                  <label htmlFor="tooth-pointiness" className="font-medium text-slate-700">
                    尖锐度 Pointiness
                  </label>
                  <span className="font-mono tabular-nums text-slate-900">
                    {Math.round(selectedTooth.pointiness * 100)}%
                  </span>
                </div>
                <input
                  id="tooth-pointiness"
                  type="range"
                  min={0}
                  max={1}
                  step={0.02}
                  value={selectedTooth.pointiness}
                  onChange={(e) =>
                    updateSelectedTooth((t) => ({
                      ...t,
                      pointiness: Number(e.target.value),
                    }))
                  }
                  className="mt-1.5 h-1.5 w-full cursor-pointer"
                />
              </div>

              <div>
                <div className="flex items-center justify-between text-xs">
                  <label htmlFor="tooth-offset-x" className="font-medium text-slate-700">
                    横向偏移 Offset X
                  </label>
                  <span className="font-mono tabular-nums text-slate-900">
                    {selectedTooth.offsetX >= 0 ? '+' : ''}
                    {selectedTooth.offsetX.toFixed(2)}
                  </span>
                </div>
                <input
                  id="tooth-offset-x"
                  type="range"
                  min={-0.45}
                  max={0.45}
                  step={0.02}
                  value={selectedTooth.offsetX}
                  onChange={(e) =>
                    updateSelectedTooth((t) => ({
                      ...t,
                      offsetX: Number(e.target.value),
                    }))
                  }
                  className="mt-1.5 h-1.5 w-full cursor-pointer"
                />
              </div>

              <div>
                <div className="flex items-center justify-between text-xs">
                  <label htmlFor="tooth-offset-y" className="font-medium text-slate-700">
                    牙尖探出 Offset Y
                  </label>
                  <span className="font-mono tabular-nums text-slate-900">
                    {selectedTooth.offsetY >= 0 ? '+' : ''}
                    {selectedTooth.offsetY.toFixed(2)}
                  </span>
                </div>
                <input
                  id="tooth-offset-y"
                  type="range"
                  min={-0.45}
                  max={0.55}
                  step={0.02}
                  value={selectedTooth.offsetY}
                  onChange={(e) =>
                    updateSelectedTooth((t) => ({
                      ...t,
                      offsetY: Number(e.target.value),
                    }))
                  }
                  className="mt-1.5 h-1.5 w-full cursor-pointer"
                />
              </div>

              <div>
                <div className="flex items-center justify-between text-xs">
                  <label htmlFor="tooth-offset-z" className="font-medium text-slate-700">
                    单颗内缩 Offset Z
                  </label>
                  <span className="font-mono tabular-nums text-slate-900">
                    {(selectedTooth.offsetZ ?? 0) >= 0 ? '+' : ''}
                    {(selectedTooth.offsetZ ?? 0).toFixed(2)}
                  </span>
                </div>
                <input
                  id="tooth-offset-z"
                  type="range"
                  min={-0.3}
                  max={0.85}
                  step={0.02}
                  value={selectedTooth.offsetZ ?? 0}
                  onChange={(e) =>
                    updateSelectedTooth((t) => ({
                      ...t,
                      offsetZ: Number(e.target.value),
                    }))
                  }
                  className="mt-1.5 h-1.5 w-full cursor-pointer"
                />
              </div>

              <div>
                <div className="flex items-center justify-between text-xs">
                  <label htmlFor="tooth-tilt" className="font-medium text-slate-700">
                    倾斜角 Tilt
                  </label>
                  <span className="font-mono tabular-nums text-slate-900">
                    {selectedTooth.tiltDeg > 0 ? '+' : ''}
                    {selectedTooth.tiltDeg.toFixed(1)}°
                  </span>
                </div>
                <input
                  id="tooth-tilt"
                  type="range"
                  min={-28}
                  max={28}
                  step={0.5}
                  value={selectedTooth.tiltDeg}
                  onChange={(e) =>
                    updateSelectedTooth((t) => ({
                      ...t,
                      tiltDeg: Number(e.target.value),
                    }))
                  }
                  className="mt-1.5 h-1.5 w-full cursor-pointer"
                />
              </div>
            </div>
          </div>
        )}
    </>
  );
};
