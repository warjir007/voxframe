import React from 'react';
import { DEFAULT_O_PUCKER_CONFIG } from '../../../../core/anchorStorage';
import { ORAL_VISEME_PRESETS } from '../../../../core/oralPresets';
import type { OralStudioViewModel } from '../types';

export const OPuckerCard: React.FC<Pick<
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
  // Every slider auto-enters the pose that makes it visible. Previously the
  // sliders only multiplied the speaking roundness channel, so at idle
  // (roundness 0, neutral expression) dragging them changed nothing on
  // screen and the whole card looked dead.
  const previewFor = (key: string) => {
    onToggleOralDebugActive(true);
    onToggleOralDebugAutoCycle(false);
    const oPose = ORAL_VISEME_PRESETS.find((p) => p.id === 'o-pucker')?.pose;
    if (key === 'idleAmount' || key === 'emotionCoupling') {
      onChangeOralParams({
        openness: 0, spread: 0, roundness: 0, lipPress: 0, labiodental: 0,
        tongueLift: 0.04, tongueCurl: 0, tongueBlade: 0, tongueProtrusion: 0,
      });
      onPreviewExpression?.(key === 'emotionCoupling' ? 'surprise' : 'neutral');
    } else if (key === 'roundSensitivity' && oPose) {
      // Mid roundness so 0..2.5x stays visible instead of saturating at 1.
      onChangeOralParams({ ...oPose, openness: 0.35, spread: -0.25, roundness: 0.55 });
      onPreviewExpression?.('neutral');
    } else if (oPose) {
      onChangeOralParams(oPose);
      onPreviewExpression?.('neutral');
    }
  };
  return (
    <>
          <div className="rounded-xl border border-rose-200/80 bg-rose-50/40 p-3.5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="text-xs font-semibold text-rose-950">O 型嘟嘴配置（O-Pucker）</div>
                <div className="text-[10.5px] text-rose-800/80">
                  拖动任意滑杆会自动预览对应口型；说话时 o/u/ü/zh/ch/sh 自动生效
                </div>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    const preset = ORAL_VISEME_PRESETS.find((p) => p.id === 'o-pucker');
                    if (preset) {
                      onToggleOralDebugActive(true);
                      onToggleOralDebugAutoCycle(false);
                      onChangeOralParams(preset.pose);
                    }
                  }}
                  className="rounded-md border border-rose-300 bg-rose-100 px-2 py-1 text-[11px] font-semibold text-rose-900 hover:bg-rose-200 cursor-pointer whitespace-nowrap"
                >
                  预览 O 型嘟嘴
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const preset = ORAL_VISEME_PRESETS.find((p) => p.id === 'kiss-pout');
                    if (preset) {
                      onToggleOralDebugActive(true);
                      onToggleOralDebugAutoCycle(false);
                      onChangeOralParams(preset.pose);
                    }
                  }}
                  className="rounded-md border border-rose-200 bg-white px-2 py-1 text-[11px] font-medium text-rose-800 hover:bg-rose-100 cursor-pointer whitespace-nowrap"
                >
                  紧缩嘟嘴
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onChangeMouthExpressiveConfig({
                      ...mouthExpressiveConfig,
                      oPucker: { ...DEFAULT_O_PUCKER_CONFIG },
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
                    key: 'roundSensitivity',
                    label: '圆拢敏感度 Round Sensitivity',
                    min: 0,
                    max: 2.5,
                    step: 0.05,
                    fmt: (v: number) => `${v.toFixed(2)}x`,
                  },
                  {
                    key: 'pinchStrength',
                    label: '聚拢收窄 Pinch Width',
                    min: 0.4,
                    max: 2.2,
                    step: 0.05,
                    fmt: (v: number) => `${v.toFixed(2)}x`,
                  },
                  {
                    key: 'ringRoundness',
                    label: '圆孔弧度 O-Ring Shape',
                    min: 0.4,
                    max: 2.2,
                    step: 0.05,
                    fmt: (v: number) => `${v.toFixed(2)}x`,
                  },
                  {
                    key: 'lipProtrusion',
                    label: '嘟唇外凸 Lip Cushion',
                    min: 0,
                    max: 2.2,
                    step: 0.05,
                    fmt: (v: number) => `${v.toFixed(2)}x`,
                  },
                  {
                    key: 'teethRecession',
                    label: '牙齿内隐 Teeth Hide',
                    min: 0,
                    max: 1,
                    step: 0.02,
                    fmt: (v: number) => `${Math.round(v * 100)}%`,
                  },
                  {
                    key: 'emotionCoupling',
                    label: '惊讶/害羞联动 Emotion',
                    min: 0,
                    max: 1.5,
                    step: 0.05,
                    fmt: (v: number) => `${Math.round(v * 100)}%`,
                  },
                  {
                    key: 'idleAmount',
                    label: '待机嘟嘴幅度 Idle Pout',
                    min: 0,
                    max: 1,
                    step: 0.02,
                    fmt: (v: number) => `${Math.round(v * 100)}%`,
                  },
                ] as const
              ).map((ctrl) => {
                const val = mouthExpressiveConfig.oPucker[ctrl.key] ?? 1;
                return (
                  <div key={ctrl.key}>
                    <div className="flex items-center justify-between text-[11.5px]">
                      <label htmlFor={`expr-pucker-${ctrl.key}`} className="font-medium text-slate-700">
                        {ctrl.label}
                      </label>
                      <span className="font-mono tabular-nums text-slate-900">{ctrl.fmt(val)}</span>
                    </div>
                    <input
                      id={`expr-pucker-${ctrl.key}`}
                      type="range"
                      min={ctrl.min}
                      max={ctrl.max}
                      step={ctrl.step}
                      value={val}
                      onChange={(e) => {
                        onChangeMouthExpressiveConfig({
                          ...mouthExpressiveConfig,
                          oPucker: {
                            ...mouthExpressiveConfig.oPucker,
                            [ctrl.key]: Number(e.target.value),
                          },
                        });
                        previewFor(ctrl.key);
                      }}
                      className="mt-1 h-1.5 w-full accent-rose-600 cursor-pointer"
                    />
                  </div>
                );
              })}
            </div>
          </div>
    </>
  );
};
