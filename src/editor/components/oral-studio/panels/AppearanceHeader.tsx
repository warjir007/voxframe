import React from 'react';
import { createDefaultTongueShapeConfig, getTongueShapeConfigFast, ORAL_APPEARANCE_PRESETS } from '../../../../core/dentalConfig';
import type { OralStudioViewModel } from '../types';

export const AppearanceHeader: React.FC<Pick<OralStudioViewModel, 'dentalConfig' | 'onChangeDentalConfig'>> = ({ dentalConfig, onChangeDentalConfig }) => {
  return (
    <>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-xs font-semibold text-slate-900">
              口腔内腔 · 牙肉 · 舌头 颜色与样式（Cavity, Gums &amp; Tongue）
            </h3>
            <p className="text-[11px] text-slate-500">
              自定义张口可见的口腔内部底色、牙龈（牙肉）形态与颜色、以及舌头形状与色泽，实时同步至画布且不影响唇音性能
            </p>
          </div>
          <div className="vf-chiprow flex flex-nowrap sm:flex-wrap items-center gap-1 overflow-x-auto no-scrollbar pb-0.5 sm:pb-0">
            {ORAL_APPEARANCE_PRESETS.map((preset) => {
              const isMatch =
                (dentalConfig.gumColor || 'auto') === preset.gumColor &&
                (dentalConfig.gumStyle || 'natural') === preset.gumStyle &&
                (dentalConfig.cavityColor || 'auto') === preset.cavityColor &&
                (dentalConfig.cavityStyle || 'natural-depth') === preset.cavityStyle &&
                (dentalConfig.tongueColor || 'auto') === preset.tongueColor &&
                (dentalConfig.tongueStyle || 'anatomical') === preset.tongueStyle;
              return (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => {
                    const curTc = getTongueShapeConfigFast(dentalConfig);
                    const styleDefaults = createDefaultTongueShapeConfig(preset.tongueStyle);
                    onChangeDentalConfig({
                      ...dentalConfig,
                      gumColor: preset.gumColor,
                      gumStyle: preset.gumStyle,
                      cavityColor: preset.cavityColor,
                      cavityStyle: preset.cavityStyle,
                      tongueColor: preset.tongueColor,
                      tongueStyle: preset.tongueStyle,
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
                  className={`rounded-md border px-2 py-1 text-[11px] font-medium transition-colors whitespace-nowrap cursor-pointer ${
                    isMatch
                      ? 'border-rose-500 bg-rose-50 text-rose-700 font-semibold'
                      : 'border-slate-200 bg-slate-50/70 text-slate-700 hover:border-slate-300 hover:bg-slate-100'
                  }`}
                >
                  {preset.label}
                </button>
              );
            })}
          </div>
        </div>
    </>
  );
};
