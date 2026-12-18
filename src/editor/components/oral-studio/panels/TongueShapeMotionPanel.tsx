import React from 'react';
import { createDefaultTongueShapeConfig, getTongueShapeConfigFast, TONGUE_MOTION_PRESETS } from '../../../../core/dentalConfig';
import type { TongueShapeConfig, TongueStyle } from '../../../../core/types';
import type { OralStudioViewModel } from '../types';

export const TongueShapeMotionPanel: React.FC<Pick<OralStudioViewModel, 'dentalConfig' | 'onChangeDentalConfig'>> = ({ dentalConfig, onChangeDentalConfig }) => {
  const tc = getTongueShapeConfigFast(dentalConfig);
  const curStyle = (dentalConfig.tongueStyle || 'anatomical') as TongueStyle;
  const updateTc = (patch: Partial<TongueShapeConfig>) => {
    onChangeDentalConfig({
      ...dentalConfig,
      tongueConfig: { ...tc, ...patch },
    });
  };
  const activeMotionDesc =
    TONGUE_MOTION_PRESETS.find((p) => p.id === tc.motionPreset)?.desc ??
    '独立控制舌头对音素的响应幅度与平滑阻尼，不影响唇动同步节奏';
  return (
    <>
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-3.5">
      {/* Left: Tongue Size & Geometry */}
      <div className="rounded-xl border border-pink-200/80 bg-pink-50/25 p-3.5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="text-xs font-semibold text-pink-950">
              舌头尺寸与几何形状（Size &amp; Shape）
            </div>
            <div className="text-[10.5px] text-pink-800/75">
              调节舌体宽窄、伸展长度、舌尖锐度、分叉/心形凹槽及湿润高光
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              const shapeDefaults = createDefaultTongueShapeConfig(curStyle);
              updateTc({
                visible: true,
                widthScale: shapeDefaults.widthScale,
                lengthScale: shapeDefaults.lengthScale,
                tipWidthScale: shapeDefaults.tipWidthScale,
                tipSharpness: shapeDefaults.tipSharpness,
                forkDepth: shapeDefaults.forkDepth,
                sulcusDepth: shapeDefaults.sulcusDepth,
                sheenIntensity: shapeDefaults.sheenIntensity,
                restHeight: shapeDefaults.restHeight,
                archSlopeGain: shapeDefaults.archSlopeGain ?? 1.0,
                thicknessGain: shapeDefaults.thicknessGain ?? 1.0,
              });
            }}
            className="rounded border border-slate-200 bg-white px-2 py-0.5 text-[10.5px] font-medium text-slate-600 hover:bg-slate-50 cursor-pointer whitespace-nowrap"
          >
            重置形状
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-2.5">
          {(
            [
              {
                key: 'widthScale',
                label: '舌体宽度 Width',
                min: 0.5,
                max: 1.55,
                step: 0.02,
                fmt: (v: number) => `${Math.round(v * 100)}%`,
              },
              {
                key: 'lengthScale',
                label: '舌体长度 Length',
                min: 0.55,
                max: 1.5,
                step: 0.02,
                fmt: (v: number) => `${Math.round(v * 100)}%`,
              },
              {
                key: 'tipWidthScale',
                label: '舌尖宽窄 Tip Width',
                min: 0.45,
                max: 1.55,
                step: 0.02,
                fmt: (v: number) => `${Math.round(v * 100)}%`,
              },
              {
                key: 'tipSharpness',
                label: '舌尖锐度 Tip Sharpness',
                min: 0,
                max: 1,
                step: 0.02,
                fmt: (v: number) => `${Math.round(v * 100)}%`,
              },
              {
                key: 'forkDepth',
                label: '分叉/心凹 Fork Depth',
                min: 0,
                max: 1,
                step: 0.02,
                fmt: (v: number) => `${Math.round(v * 100)}%`,
              },
              {
                key: 'restHeight',
                label: '基础舌位 Rest Height',
                min: -0.65,
                max: 0.65,
                step: 0.02,
                fmt: (v: number) => `${v >= 0 ? '+' : ''}${Math.round(v * 100)}%`,
              },
              {
                key: 'sulcusDepth',
                label: '舌中沟深 Sulcus',
                min: 0,
                max: 2,
                step: 0.05,
                fmt: (v: number) => `${Math.round(v * 100)}%`,
              },
              {
                key: 'sheenIntensity',
                label: '湿润高光 Sheen',
                min: 0,
                max: 2,
                step: 0.05,
                fmt: (v: number) => `${Math.round(v * 100)}%`,
              },
            ] as const
          ).map((ctrl) => {
            const val = tc[ctrl.key];
            return (
              <div key={ctrl.key}>
                <div className="flex items-center justify-between text-[11px]">
                  <label htmlFor={`tongue-shape-${ctrl.key}`} className="font-medium text-slate-700">
                    {ctrl.label}
                  </label>
                  <span className="font-mono tabular-nums text-slate-900">
                    {ctrl.fmt(val)}
                  </span>
                </div>
                <input
                  id={`tongue-shape-${ctrl.key}`}
                  type="range"
                  min={ctrl.min}
                  max={ctrl.max}
                  step={ctrl.step}
                  value={val}
                  onChange={(e) => updateTc({ [ctrl.key]: Number(e.target.value) })}
                  className="mt-1 h-1.5 w-full accent-pink-600 cursor-pointer"
                />
              </div>
            );
          })}
        </div>
      </div>

      {/* Right: Phoneme-Coupled Tongue Motion Rules */}
      <div className="rounded-xl border border-violet-200/80 bg-violet-50/30 p-3.5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="text-xs font-semibold text-violet-950">
              音素联动舌头运动规律（Phoneme Motion Rules）
            </div>
            <div className="text-[10.5px] text-violet-800/80">
              {activeMotionDesc}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap gap-1.5">
          {TONGUE_MOTION_PRESETS.map((preset) => {
            const active = tc.motionPreset === preset.id;
            return (
              <button
                key={preset.id}
                type="button"
                title={preset.desc}
                onClick={() => updateTc({ ...preset.patch })}
                className={`rounded-md border px-2 py-1 text-[10.5px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
                  active
                    ? 'border-violet-600 bg-violet-600 text-white'
                    : 'border-slate-200 bg-white text-slate-700 hover:bg-violet-50'
                }`}
              >
                {preset.label}
              </button>
            );
          })}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-2.5">
          {(
            [
              {
                key: 'liftGain',
                label: '齿龈抬升 (D/T/N/L)',
                min: 0,
                max: 2,
                step: 0.02,
                fmt: (v: number) => `${Math.round(v * 100)}%`,
              },
              {
                key: 'curlGain',
                label: '翘舌卷曲 (ZH/SH/R)',
                min: 0,
                max: 2,
                step: 0.02,
                fmt: (v: number) => `${Math.round(v * 100)}%`,
              },
              {
                key: 'bladeGain',
                label: '舌面贴腭 (I/E/J/Q)',
                min: 0,
                max: 2,
                step: 0.02,
                fmt: (v: number) => `${Math.round(v * 100)}%`,
              },
              {
                key: 'protrusionGain',
                label: '齿间吐舌 (TH)',
                min: 0,
                max: 2,
                step: 0.02,
                fmt: (v: number) => `${Math.round(v * 100)}%`,
              },
              {
                key: 'flattenInRound',
                label: '圆唇放平 (O/U)',
                min: 0,
                max: 2,
                step: 0.02,
                fmt: (v: number) => `${Math.round(v * 100)}%`,
              },
              {
                key: 'motionSmoothness',
                label: '舌动顺滑度 Smoothness',
                min: 0,
                max: 1,
                step: 0.02,
                fmt: (v: number) => `${Math.round(v * 100)}%`,
              },
              {
                key: 'microDrift',
                label: '微颤生物感 Micro-Drift',
                min: 0,
                max: 2,
                step: 0.05,
                fmt: (v: number) => `${Math.round(v * 100)}%`,
              },
              {
                key: 'archSlopeGain',
                label: '张口拱起坡度 Arch Slope',
                min: 0,
                max: 2,
                step: 0.02,
                fmt: (v: number) => `${Math.round(v * 100)}%`,
              },
              {
                key: 'thicknessGain',
                label: '舌体立体厚度 Thickness',
                min: 0,
                max: 2,
                step: 0.02,
                fmt: (v: number) => `${Math.round(v * 100)}%`,
              },
            ] as const
          ).map((ctrl) => {
            const val = tc[ctrl.key] ?? 1.0;
            return (
              <div key={ctrl.key}>
                <div className="flex items-center justify-between text-[11px]">
                  <label htmlFor={`tongue-motion-${ctrl.key}`} className="font-medium text-slate-700">
                    {ctrl.label}
                  </label>
                  <span className="font-mono tabular-nums text-slate-900">
                    {ctrl.fmt(val)}
                  </span>
                </div>
                <input
                  id={`tongue-motion-${ctrl.key}`}
                  type="range"
                  min={ctrl.min}
                  max={ctrl.max}
                  step={ctrl.step}
                  value={val}
                  onChange={(e) => updateTc({ [ctrl.key]: Number(e.target.value) })}
                  className="mt-1 h-1.5 w-full accent-violet-600 cursor-pointer"
                />
              </div>
            );
          })}
        </div>
      </div>
    </div>
    </>
  );
};
