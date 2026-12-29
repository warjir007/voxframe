import React from 'react';
import { createDefaultGumShapeConfig, getGumShapeConfigFast } from '../../../../core/dentalConfig';
import type { GumShapeConfig } from '../../../../core/types';
import { GUM_STYLE_OPTIONS, GUM_SWATCHES } from '../constants';
import type { OralStudioViewModel } from '../types';

const GUM_SLIDERS: ReadonlyArray<{
  key: Exclude<keyof GumShapeConfig, 'show'>;
  label: string;
  min: number;
  max: number;
  step: number;
  fmt: (v: number) => string;
}> = [
  { key: 'heightScale', label: '牙肉高度', min: 0.2, max: 2.0, step: 0.05, fmt: (v) => `${Math.round(v * 100)}%` },
  { key: 'offsetY', label: '牙龈线上下', min: -0.5, max: 0.5, step: 0.02, fmt: (v) => `${v >= 0 ? '+' : ''}${Math.round(v * 100)}%` },
  { key: 'papillaLength', label: '牙龈乳头', min: 0, max: 2.0, step: 0.05, fmt: (v) => `${Math.round(v * 100)}%` },
  { key: 'scallopDepth', label: '扇贝弧度', min: 0, max: 2.0, step: 0.05, fmt: (v) => `${Math.round(v * 100)}%` },
  { key: 'opacity', label: '不透明度', min: 0, max: 1.0, step: 0.02, fmt: (v) => `${Math.round(v * 100)}%` },
  { key: 'rootGlow', label: '牙根隆起', min: 0, max: 2.0, step: 0.05, fmt: (v) => `${Math.round(v * 100)}%` },
  { key: 'sheenIntensity', label: '湿润高光', min: 0, max: 2.0, step: 0.05, fmt: (v) => `${Math.round(v * 100)}%` },
  { key: 'stippleTexture', label: '橘皮点彩', min: 0, max: 1.5, step: 0.05, fmt: (v) => `${Math.round(v * 100)}%` },
  { key: 'frenulumStrength', label: '唇系带立体', min: 0, max: 2.0, step: 0.05, fmt: (v) => `${Math.round(v * 100)}%` },
  { key: 'marginShadow', label: '颈缘阴影', min: 0, max: 2.0, step: 0.05, fmt: (v) => `${Math.round(v * 100)}%` },
  { key: 'vestibuleShadow', label: '前庭暗角', min: 0, max: 2.0, step: 0.05, fmt: (v) => `${Math.round(v * 100)}%` },
];

export const GumsCard: React.FC<Pick<OralStudioViewModel, 'dentalConfig' | 'onChangeDentalConfig'>> = ({ dentalConfig, onChangeDentalConfig }) => {
  const gumCfg = getGumShapeConfigFast(dentalConfig);
  const updateGumCfg = (patch: Partial<GumShapeConfig>) => {
    onChangeDentalConfig({
      ...dentalConfig,
      gumConfig: { ...gumCfg, ...patch },
    });
  };

  return (
    <>
          <div className="rounded-xl border border-rose-200/80 bg-rose-50/30 p-3 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="text-xs font-semibold text-rose-950">牙肉 / 牙龈（Gums）</span>
                <label className="inline-flex items-center gap-1 text-[10.5px] text-slate-600 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={gumCfg.show}
                    onChange={(e) => updateGumCfg({ show: e.target.checked })}
                    className="h-3 w-3 accent-rose-600 cursor-pointer"
                  />
                  <span>显示</span>
                </label>
              </div>
              <button
                type="button"
                onClick={() =>
                  onChangeDentalConfig({
                    ...dentalConfig,
                    gumColor: 'auto',
                    gumStyle: 'natural',
                    gumHueShift: 0,
                    gumConfig: createDefaultGumShapeConfig('natural'),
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
                        onChangeDentalConfig({
                          ...dentalConfig,
                          gumStyle: opt.id,
                          gumConfig: createDefaultGumShapeConfig(opt.id),
                        })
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

            <div>
              <div className="mb-1 flex items-center justify-between text-[10.5px] font-medium text-slate-600">
                <label htmlFor="gum-hue-shift">色温微调 Hue Shift</label>
                <span className="font-mono text-[10px] tabular-nums text-slate-500">
                  {(dentalConfig.gumHueShift ?? 0) >= 0 ? '+' : ''}
                  {Math.round((dentalConfig.gumHueShift ?? 0) * 100)}%
                </span>
              </div>
              <input
                id="gum-hue-shift"
                type="range"
                min={-0.25}
                max={0.25}
                step={0.01}
                value={dentalConfig.gumHueShift ?? 0}
                onChange={(e) =>
                  onChangeDentalConfig({ ...dentalConfig, gumHueShift: Number(e.target.value) })
                }
                className="h-1.5 w-full cursor-pointer accent-rose-600"
              />
            </div>

            <div className="grid grid-cols-2 gap-x-3 gap-y-2 pt-1 border-t border-rose-200/60">
              {GUM_SLIDERS.map((sl) => {
                const val = gumCfg[sl.key];
                return (
                  <div key={sl.key}>
                    <div className="flex items-center justify-between text-[10.5px]">
                      <label htmlFor={`gum-${sl.key}`} className="font-medium text-slate-600 truncate">
                        {sl.label}
                      </label>
                      <span className="font-mono text-[10px] tabular-nums text-slate-500 ml-1">
                        {sl.fmt(val)}
                      </span>
                    </div>
                    <input
                      id={`gum-${sl.key}`}
                      type="range"
                      min={sl.min}
                      max={sl.max}
                      step={sl.step}
                      value={val}
                      disabled={!gumCfg.show}
                      onChange={(e) => updateGumCfg({ [sl.key]: Number(e.target.value) })}
                      className="mt-1 h-1.5 w-full cursor-pointer accent-rose-600 disabled:opacity-40"
                    />
                  </div>
                );
              })}
            </div>
          </div>
    </>
  );
};
