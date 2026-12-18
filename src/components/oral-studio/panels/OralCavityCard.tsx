import React from 'react';
import { CAVITY_STYLE_OPTIONS, CAVITY_SWATCHES } from '../constants';
import type { OralStudioViewModel } from '../types';

export const OralCavityCard: React.FC<Pick<OralStudioViewModel, 'dentalConfig' | 'onChangeDentalConfig'>> = ({ dentalConfig, onChangeDentalConfig }) => {
  return (
    <>
          <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-3 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-slate-900">口腔内腔（Oral Cavity）</span>
              <button
                type="button"
                onClick={() =>
                  onChangeDentalConfig({
                    ...dentalConfig,
                    cavityColor: 'auto',
                    cavityStyle: 'natural-depth',
                  })
                }
                className="rounded border border-slate-200 bg-white px-1.5 py-0.5 text-[10px] text-slate-600 hover:bg-slate-50 cursor-pointer"
              >
                默认
              </button>
            </div>
            <div>
              <div className="mb-1 text-[10.5px] font-medium text-slate-600">内腔质感 Style</div>
              <div className="flex flex-wrap gap-1">
                {CAVITY_STYLE_OPTIONS.map((opt) => {
                  const active = (dentalConfig.cavityStyle || 'natural-depth') === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      aria-pressed={active}
                      onClick={() =>
                        onChangeDentalConfig({ ...dentalConfig, cavityStyle: opt.id })
                      }
                      className={`rounded px-2 py-0.5 text-[10.5px] font-medium border transition-colors cursor-pointer whitespace-nowrap ${
                        active
                          ? 'border-slate-900 bg-slate-900 text-white'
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
                <span>口腔底色 Color</span>
                <span className="font-mono text-[10px] text-slate-500">
                  {dentalConfig.cavityColor && dentalConfig.cavityColor !== 'auto'
                    ? dentalConfig.cavityColor
                    : '自动'}
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() =>
                    onChangeDentalConfig({ ...dentalConfig, cavityColor: 'auto' })
                  }
                  className={`rounded border px-1.5 py-0.5 text-[10px] font-medium cursor-pointer ${
                    !dentalConfig.cavityColor || dentalConfig.cavityColor === 'auto'
                      ? 'border-slate-800 bg-slate-200 text-slate-900 font-semibold'
                      : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  自动
                </button>
                {CAVITY_SWATCHES.map((hex) => (
                  <button
                    key={hex}
                    type="button"
                    aria-label={`口腔底色 ${hex}`}
                    onClick={() =>
                      onChangeDentalConfig({ ...dentalConfig, cavityColor: hex })
                    }
                    className={`h-11 w-11 sm:h-6 sm:w-6 rounded-full border transition-transform cursor-pointer ${
                      dentalConfig.cavityColor === hex
                        ? 'scale-110 border-slate-900 ring-2 ring-slate-400'
                        : 'border-white shadow-sm hover:scale-105'
                    }`}
                    style={{ backgroundColor: hex }}
                  />
                ))}
                <label
                  className="inline-flex items-center gap-1 rounded border border-slate-200 bg-white px-1.5 py-0.5 text-[10px] text-slate-700 cursor-pointer hover:bg-slate-50"
                  title="自定义口腔底色"
                >
                  <input
                    type="color"
                    value={
                      dentalConfig.cavityColor && dentalConfig.cavityColor !== 'auto'
                        ? dentalConfig.cavityColor
                        : '#26080d'
                    }
                    onChange={(e) =>
                      onChangeDentalConfig({ ...dentalConfig, cavityColor: e.target.value })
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
