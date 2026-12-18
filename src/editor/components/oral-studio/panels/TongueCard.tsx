import React from 'react';
import { createDefaultTongueShapeConfig, getTongueShapeConfigFast } from '../../../../core/dentalConfig';
import { TONGUE_STYLE_OPTIONS, TONGUE_SWATCHES } from '../constants';
import type { OralStudioViewModel } from '../types';

export const TongueCard: React.FC<Pick<OralStudioViewModel, 'dentalConfig' | 'onChangeDentalConfig'>> = ({ dentalConfig, onChangeDentalConfig }) => {
  return (
    <>
          <div className="rounded-xl border border-pink-200/80 bg-pink-50/35 p-3 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-pink-950">舌头样式与色泽（Tongue）</span>
              <div className="flex items-center gap-1">
                {(() => {
                  const tc = getTongueShapeConfigFast(dentalConfig);
                  return (
                    <button
                      type="button"
                      onClick={() =>
                        onChangeDentalConfig({
                          ...dentalConfig,
                          tongueConfig: { ...tc, visible: !tc.visible },
                        })
                      }
                      aria-pressed={tc.visible}
                      className={`rounded border px-1.5 py-0.5 text-[10px] font-medium cursor-pointer ${
                        tc.visible
                          ? 'border-pink-500 bg-pink-100 text-pink-800'
                          : 'border-slate-300 bg-slate-100 text-slate-500'
                      }`}
                    >
                      {tc.visible ? '显示中' : '已隐藏'}
                    </button>
                  );
                })()}
                <button
                  type="button"
                  onClick={() =>
                    onChangeDentalConfig({
                      ...dentalConfig,
                      tongueColor: 'auto',
                      tongueStyle: 'anatomical',
                      tongueConfig: createDefaultTongueShapeConfig('anatomical'),
                    })
                  }
                  className="rounded border border-slate-200 bg-white px-1.5 py-0.5 text-[10px] text-slate-600 hover:bg-slate-50 cursor-pointer"
                >
                  默认
                </button>
              </div>
            </div>
            <div>
              <div className="mb-1 text-[10.5px] font-medium text-slate-600">舌头样式 Style</div>
              <div className="flex flex-wrap gap-1">
                {TONGUE_STYLE_OPTIONS.map((opt) => {
                  const active = (dentalConfig.tongueStyle || 'anatomical') === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      aria-pressed={active}
                      onClick={() => {
                        const curTc = getTongueShapeConfigFast(dentalConfig);
                        const styleDefaults = createDefaultTongueShapeConfig(opt.id);
                        onChangeDentalConfig({
                          ...dentalConfig,
                          tongueStyle: opt.id,
                          tongueConfig: {
                            ...curTc,
                            widthScale: styleDefaults.widthScale,
                            tipSharpness: styleDefaults.tipSharpness,
                            forkDepth: styleDefaults.forkDepth,
                            sulcusDepth: styleDefaults.sulcusDepth,
                            sheenIntensity: styleDefaults.sheenIntensity,
                          },
                        });
                      }}
                      className={`rounded px-2 py-0.5 text-[10.5px] font-medium border transition-colors cursor-pointer whitespace-nowrap ${
                        active
                          ? 'border-pink-600 bg-pink-600 text-white'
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
                <span>舌头颜色 Color</span>
                <span className="font-mono text-[10px] text-slate-500">
                  {dentalConfig.tongueColor && dentalConfig.tongueColor !== 'auto'
                    ? dentalConfig.tongueColor
                    : '自动'}
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() =>
                    onChangeDentalConfig({ ...dentalConfig, tongueColor: 'auto' })
                  }
                  className={`rounded border px-1.5 py-0.5 text-[10px] font-medium cursor-pointer ${
                    !dentalConfig.tongueColor || dentalConfig.tongueColor === 'auto'
                      ? 'border-pink-600 bg-pink-100 text-pink-800 font-semibold'
                      : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  自动
                </button>
                {TONGUE_SWATCHES.map((hex) => (
                  <button
                    key={hex}
                    type="button"
                    aria-label={`舌头颜色 ${hex}`}
                    onClick={() =>
                      onChangeDentalConfig({ ...dentalConfig, tongueColor: hex })
                    }
                    className={`h-11 w-11 sm:h-6 sm:w-6 rounded-full border transition-transform cursor-pointer ${
                      dentalConfig.tongueColor === hex
                        ? 'scale-110 border-slate-900 ring-2 ring-pink-400'
                        : 'border-white shadow-sm hover:scale-105'
                    }`}
                    style={{ backgroundColor: hex }}
                  />
                ))}
                <label
                  className="inline-flex items-center gap-1 rounded border border-slate-200 bg-white px-1.5 py-0.5 text-[10px] text-slate-700 cursor-pointer hover:bg-slate-50"
                  title="自定义舌头取色"
                >
                  <input
                    type="color"
                    value={
                      dentalConfig.tongueColor && dentalConfig.tongueColor !== 'auto'
                        ? dentalConfig.tongueColor
                        : '#d6747e'
                    }
                    onChange={(e) =>
                      onChangeDentalConfig({ ...dentalConfig, tongueColor: e.target.value })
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
