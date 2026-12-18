import React from 'react';
import { GUM_STYLE_OPTIONS, GUM_SWATCHES } from '../constants';
import type { OralStudioViewModel } from '../types';

export const GumsCard: React.FC<Pick<OralStudioViewModel, 'dentalConfig' | 'onChangeDentalConfig'>> = ({ dentalConfig, onChangeDentalConfig }) => {
  return (
    <>
          <div className="rounded-xl border border-rose-200/80 bg-rose-50/30 p-3 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-rose-950">牙肉 / 牙龈（Gums）</span>
              <button
                type="button"
                onClick={() =>
                  onChangeDentalConfig({
                    ...dentalConfig,
                    gumColor: 'auto',
                    gumStyle: 'natural',
                  })
                }
                className="rounded border border-slate-200 bg-white px-1.5 py-0.5 text-[10px] text-slate-600 hover:bg-slate-50 cursor-pointer"
              >
                默认
              </button>
            </div>
            <div>
              <div className="mb-1 text-[10.5px] font-medium text-slate-600">牙肉样式 Style</div>
              <div className="flex flex-wrap gap-1">
                {GUM_STYLE_OPTIONS.map((opt) => {
                  const active = (dentalConfig.gumStyle || 'natural') === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      aria-pressed={active}
                      onClick={() =>
                        onChangeDentalConfig({ ...dentalConfig, gumStyle: opt.id })
                      }
                      className={`rounded px-2 py-0.5 text-[10.5px] font-medium border transition-colors cursor-pointer whitespace-nowrap ${
                        active
                          ? 'border-rose-600 bg-rose-600 text-white'
                          : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </div>
            <div>
              <div className="mb-1 flex items-center justify-between text-[10.5px] font-medium text-slate-600">
                <span>牙肉颜色 Color</span>
                <span className="font-mono text-[10px] text-slate-500">
                  {dentalConfig.gumColor && dentalConfig.gumColor !== 'auto'
                    ? dentalConfig.gumColor
                    : '自动'}
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() =>
                    onChangeDentalConfig({ ...dentalConfig, gumColor: 'auto' })
                  }
                  className={`rounded border px-1.5 py-0.5 text-[10px] font-medium cursor-pointer ${
                    !dentalConfig.gumColor || dentalConfig.gumColor === 'auto'
                      ? 'border-rose-600 bg-rose-100 text-rose-800 font-semibold'
                      : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  自动
                </button>
                {GUM_SWATCHES.map((hex) => (
                  <button
                    key={hex}
                    type="button"
                    aria-label={`牙肉颜色 ${hex}`}
                    onClick={() =>
                      onChangeDentalConfig({ ...dentalConfig, gumColor: hex })
                    }
                    className={`h-11 w-11 sm:h-6 sm:w-6 rounded-full border transition-transform cursor-pointer ${
                      dentalConfig.gumColor === hex
                        ? 'scale-110 border-slate-900 ring-2 ring-rose-400'
                        : 'border-white shadow-sm hover:scale-105'
                    }`}
                    style={{ backgroundColor: hex }}
                  />
                ))}
                <label
                  className="inline-flex items-center gap-1 rounded border border-slate-200 bg-white px-1.5 py-0.5 text-[10px] text-slate-700 cursor-pointer hover:bg-slate-50"
                  title="自定义牙肉取色"
                >
                  <input
                    type="color"
                    value={
                      dentalConfig.gumColor && dentalConfig.gumColor !== 'auto'
                        ? dentalConfig.gumColor
                        : '#9e3545'
                    }
                    onChange={(e) =>
                      onChangeDentalConfig({ ...dentalConfig, gumColor: e.target.value })
                    }
                    className="h-3.5 w-3.5 cursor-pointer border-0 bg-transparent p-0"
                  />
                  <span>取色</span>
                </label>
              </div>
            </div>
          </div>
    </>
  );
};
