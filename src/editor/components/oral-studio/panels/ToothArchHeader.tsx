import React from 'react';
import { createDentalPreset } from '../../../../core/dentalConfig';
import { DENTAL_PRESET_BUTTONS } from '../constants';
import type { OralStudioViewModel } from '../types';

export const ToothArchHeader: React.FC<Pick<OralStudioViewModel, 'mouthStyle' | 'dentalConfig' | 'onChangeDentalConfig'>> = ({ mouthStyle, dentalConfig, onChangeDentalConfig }) => {
  return (
    <>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-xs font-semibold text-slate-900">
              单颗牙齿排布与类型自定义（Per-Tooth Arranger）
            </h3>
            <p className="text-[11px] text-slate-500">
              为上下牙列的每一颗牙齿指定类型（普通牙、长尖牙、虎牙、圆牙、方牙、金牙或缺失），支持拖拽式排布顺序、单独伸长与倾斜
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() =>
                onChangeDentalConfig({
                  ...dentalConfig,
                  upperShow: !dentalConfig.upperShow,
                })
              }
              className={`rounded-md border px-2 py-1 text-[11px] font-medium whitespace-nowrap cursor-pointer ${
                dentalConfig.upperShow
                  ? 'border-blue-200 bg-blue-50 text-blue-700'
                  : 'border-slate-200 bg-white text-slate-500'
              }`}
            >
              上牙列: {dentalConfig.upperShow ? '显示' : '隐藏'}
            </button>
            <button
              type="button"
              onClick={() =>
                onChangeDentalConfig({
                  ...dentalConfig,
                  lowerShow: !dentalConfig.lowerShow,
                })
              }
              className={`rounded-md border px-2 py-1 text-[11px] font-medium whitespace-nowrap cursor-pointer ${
                dentalConfig.lowerShow
                  ? 'border-blue-200 bg-blue-50 text-blue-700'
                  : 'border-slate-200 bg-white text-slate-500'
              }`}
            >
              下牙列: {dentalConfig.lowerShow ? '显示' : '隐藏'}
            </button>
          </div>
        </div>

        {/* Dental Style Presets */}
        <div className="flex flex-wrap items-center gap-1.5">
          {DENTAL_PRESET_BUTTONS.map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => {
                onChangeDentalConfig(createDentalPreset(p.id, mouthStyle));
              }}
              className="rounded-md border border-slate-200 bg-slate-50/70 px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:border-blue-300 hover:bg-blue-50 hover:text-blue-700 transition-colors whitespace-nowrap cursor-pointer"
            >
              {p.label}
            </button>
          ))}
        </div>
    </>
  );
};
