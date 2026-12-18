import React from 'react';
import type { OralStudioViewModel } from '../types';

export const SensitivityControls: React.FC<Pick<
    OralStudioViewModel,
    'sensitivity' |
    'onChangeSensitivity' |
    'verticalSensitivity' |
    'onChangeVerticalSensitivity' |
    'horizontalSensitivity' |
    'onChangeHorizontalSensitivity'
  >> = ({
  sensitivity,
  onChangeSensitivity,
  verticalSensitivity,
  onChangeVerticalSensitivity,
  horizontalSensitivity,
  onChangeHorizontalSensitivity,
}) => {
  return (
    <>
        <div className="rounded-lg border border-slate-200 bg-slate-50/75 p-3 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-[11.5px] font-semibold text-slate-800">
              对口型敏锐度分向调节（Lip-Sync Sensitivity · 纵向 / 横向独立控制）
            </span>
            <button
              type="button"
              onClick={() => {
                onChangeSensitivity(1.25);
                onChangeVerticalSensitivity(1.0);
                onChangeHorizontalSensitivity(1.0);
              }}
              className="rounded border border-slate-200 bg-white px-2 py-0.5 text-[10.5px] font-medium text-slate-600 hover:bg-slate-100 cursor-pointer whitespace-nowrap"
            >
              恢复默认 (1.25 / 1.00 / 1.00)
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-x-4 gap-y-2.5">
            <div>
              <div className="flex items-center justify-between text-[11px]">
                <label htmlFor="oral-sens-master" className="font-medium text-slate-700">
                  总体敏锐度 Master
                </label>
                <span className="font-mono tabular-nums text-slate-900">{sensitivity.toFixed(2)}x</span>
              </div>
              <input
                id="oral-sens-master"
                type="range"
                min={0}
                max={2.2}
                step={0.05}
                value={sensitivity}
                onChange={(e) => onChangeSensitivity(Number(e.target.value))}
                className="mt-1 h-1.5 w-full cursor-pointer"
              />
            </div>
            <div>
              <div className="flex items-center justify-between text-[11px]">
                <label htmlFor="oral-sens-vertical" className="font-medium text-slate-700">
                  纵向敏锐度 Vertical (张口幅)
                </label>
                <span className="font-mono tabular-nums text-slate-900">
                  {verticalSensitivity.toFixed(2)}x
                </span>
              </div>
              <input
                id="oral-sens-vertical"
                type="range"
                min={0}
                max={2.5}
                step={0.05}
                value={verticalSensitivity}
                onChange={(e) => onChangeVerticalSensitivity(Number(e.target.value))}
                className="mt-1 h-1.5 w-full accent-indigo-600 cursor-pointer"
              />
            </div>
            <div>
              <div className="flex items-center justify-between text-[11px]">
                <label htmlFor="oral-sens-horizontal" className="font-medium text-slate-700">
                  横向敏锐度 Horizontal (展唇/嘟嘴)
                </label>
                <span className="font-mono tabular-nums text-slate-900">
                  {horizontalSensitivity.toFixed(2)}x
                </span>
              </div>
              <input
                id="oral-sens-horizontal"
                type="range"
                min={0}
                max={2.5}
                step={0.05}
                value={horizontalSensitivity}
                onChange={(e) => onChangeHorizontalSensitivity(Number(e.target.value))}
                className="mt-1 h-1.5 w-full accent-indigo-600 cursor-pointer"
              />
            </div>
          </div>
        </div>
    </>
  );
};
