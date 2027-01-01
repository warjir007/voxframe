import React from 'react';
import { DEFAULT_BIG_LAUGH_CONFIG } from '../../../../core/anchorStorage';
import { ORAL_VISEME_PRESETS } from '../../../../core/oralPresets';
import type { OralStudioViewModel } from '../types';

export const BigLaughCard: React.FC<Pick<
    OralStudioViewModel,
    'mouthExpressiveConfig' |
    'onChangeMouthExpressiveConfig' |
    'onToggleOralDebugActive' |
    'onToggleOralDebugAutoCycle' |
    'onChangeOralParams' |
    'onPreviewExpression'
  >> = ({
  mouthExpressiveConfig,
  onChangeMouthExpressiveConfig,
  onToggleOralDebugActive,
  onToggleOralDebugAutoCycle,
  onChangeOralParams,
  onPreviewExpression,
}) => {
  // Every slider auto-enters the pose that makes it visible (same fix as
  // the O-pucker card): the laugh sliders only scale laugh channels, so at
  // idle neutral dragging them changed nothing and the card looked dead.
  const previewFor = (key: string) => {
    onToggleOralDebugActive(true);
    onToggleOralDebugAutoCycle(false);
    if (key === 'idleAmount' || key === 'emotionCoupling') {
      onChangeOralParams({
        openness: 0, spread: 0, roundness: 0, lipPress: 0, labiodental: 0,
        tongueLift: 0.04, tongueCurl: 0, tongueBlade: 0, tongueProtrusion: 0,
      });
      onPreviewExpression?.(key === 'emotionCoupling' ? 'joy' : 'neutral');
    } else {
      const preset = ORAL_VISEME_PRESETS.find((p) => p.id === 'big-laugh');
      if (preset) onChangeOralParams(preset.pose);
      onPreviewExpression?.('neutral');
    }
  };
  return (
    <>
          <div className="rounded-xl border border-amber-200/80 bg-amber-50/40 p-3.5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="text-xs font-semibold text-amber-950">大笑配置（Big Laugh）</div>
                <div className="text-[10.5px] text-amber-800/80">
                  拖动任意滑杆会自动预览对应口型；开心/欢呼及高展唇口型时自动生效
                </div>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    const preset = ORAL_VISEME_PRESETS.find((p) => p.id === 'big-laugh');
                    if (preset) {
                      onToggleOralDebugActive(true);
                      onToggleOralDebugAutoCycle(false);
                      onChangeOralParams(preset.pose);
                    }
                  }}
                  className="rounded-md border border-amber-300 bg-amber-100 px-2 py-1 text-[11px] font-semibold text-amber-900 hover:bg-amber-200 cursor-pointer whitespace-nowrap"
                >
                  预览大笑口型
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onChangeMouthExpressiveConfig({
                      ...mouthExpressiveConfig,
                      bigLaugh: { ...DEFAULT_BIG_LAUGH_CONFIG },
                    })
                  }
                  className="rounded-md border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-600 hover:bg-slate-50 cursor-pointer whitespace-nowrap"
                >
                  重置
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-2.5">
              {(
                [
                  {
                    key: 'widthBoost',
                    label: '大笑展宽 Width Boost',
                    min: 0.7,
                    max: 2.2,
                    step: 0.05,
                    fmt: (v: number) => `${v.toFixed(2)}x`,
                  },
                  {
                    key: 'cornerLift',
                    label: '嘴角上扬 Corner Lift',
                    min: 0,
                    max: 2.5,
                    step: 0.05,
                    fmt: (v: number) => `${v.toFixed(2)}x`,
                  },
                  {
                    key: 'upperTeethReveal',
                    label: '上齿外露 Teeth Reveal',
                    min: 0,
                    max: 2.2,
                    step: 0.05,
                    fmt: (v: number) => `${v.toFixed(2)}x`,
                  },
                  {
                    key: 'cheekLift',
                    label: '苹果肌笑纹 Cheek Lift',
                    min: 0,
                    max: 2.2,
                    step: 0.05,
                    fmt: (v: number) => `${v.toFixed(2)}x`,
                  },
                  {
                    key: 'emotionCoupling',
                    label: '情绪联动 Emotion Link',
                    min: 0,
                    max: 1.5,
                    step: 0.05,
                    fmt: (v: number) => `${Math.round(v * 100)}%`,
                  },
                  {
                    key: 'idleAmount',
                    label: '待机大笑幅度 Idle Laugh',
                    min: 0,
                    max: 1,
                    step: 0.02,
                    fmt: (v: number) => `${Math.round(v * 100)}%`,
                  },
                ] as const
              ).map((ctrl) => {
                const val = mouthExpressiveConfig.bigLaugh[ctrl.key];
                return (
                  <div key={ctrl.key}>
                    <div className="flex items-center justify-between text-[11.5px]">
                      <label htmlFor={`expr-laugh-${ctrl.key}`} className="font-medium text-slate-700">
                        {ctrl.label}
                      </label>
                      <span className="font-mono tabular-nums text-slate-900">{ctrl.fmt(val)}</span>
                    </div>
                    <input
                      id={`expr-laugh-${ctrl.key}`}
                      type="range"
                      min={ctrl.min}
                      max={ctrl.max}
                      step={ctrl.step}
                      value={val}
                      onChange={(e) => {
                        onChangeMouthExpressiveConfig({
                          ...mouthExpressiveConfig,
                          bigLaugh: {
                            ...mouthExpressiveConfig.bigLaugh,
                            [ctrl.key]: Number(e.target.value),
                          },
                        });
                        previewFor(ctrl.key);
                      }}
                      className="mt-1 h-1.5 w-full accent-amber-600 cursor-pointer"
                    />
                  </div>
                );
              })}
            </div>
          </div>
    </>
  );
};
