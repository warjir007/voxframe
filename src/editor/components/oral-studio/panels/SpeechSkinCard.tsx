import React from 'react';
import { DEFAULT_SPEECH_SKIN_CONFIG } from '../../../../core/anchorStorage';
import type { OralStudioViewModel } from '../types';

/**
 * Speech-driven lip-corner ↔ cheek muscle linkage and opt-in perioral
 * micro-creases. The coupling is on by default; micro-wrinkles stay off until
 * explicitly enabled so existing characters keep their original skin look.
 */
export const SpeechSkinCard: React.FC<Pick<
  OralStudioViewModel,
  'mouthExpressiveConfig' | 'onChangeMouthExpressiveConfig'
>> = ({ mouthExpressiveConfig, onChangeMouthExpressiveConfig }) => {
  const speechSkin = mouthExpressiveConfig.speechSkin;
  const update = (patch: Partial<typeof speechSkin>) => {
    onChangeMouthExpressiveConfig({
      ...mouthExpressiveConfig,
      speechSkin: { ...speechSkin, ...patch },
    });
  };
  const toggleClass = (active: boolean) =>
    active
      ? 'bg-emerald-600 text-white border-emerald-600'
      : 'bg-white text-slate-600 border-slate-300';

  return (
    <div className="rounded-xl border border-teal-200/80 bg-teal-50/30 p-3.5 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <div className="text-xs font-semibold text-teal-950">
            说话时嘴角与脸颊联动 + 微褶皱（Speech Skin Dynamics）
          </div>
          <div className="text-[10.5px] text-teal-800/80">
            张嘴/展唇时嘴角上提与苹果肌、鼻唇沟、颊肌同步；微褶皱需单独开启，默认关闭
          </div>
        </div>
        <button
          type="button"
          onClick={() =>
            onChangeMouthExpressiveConfig({
              ...mouthExpressiveConfig,
              speechSkin: { ...DEFAULT_SPEECH_SKIN_CONFIG },
            })
          }
          className="rounded-md border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-600 hover:bg-slate-50 cursor-pointer whitespace-nowrap"
        >
          重置
        </button>
      </div>

      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          role="switch"
          aria-checked={speechSkin.enabled}
          onClick={() => update({ enabled: !speechSkin.enabled })}
          className={`rounded-md border px-2.5 py-1 text-[11px] font-semibold cursor-pointer whitespace-nowrap ${toggleClass(speechSkin.enabled)}`}
        >
          嘴角脸颊联动：{speechSkin.enabled ? '已开启' : '已关闭'}
        </button>
        <button
          type="button"
          role="switch"
          aria-checked={speechSkin.microWrinkles}
          onClick={() => update({ microWrinkles: !speechSkin.microWrinkles })}
          className={`rounded-md border px-2.5 py-1 text-[11px] font-semibold cursor-pointer whitespace-nowrap ${toggleClass(speechSkin.microWrinkles)}`}
        >
          动态微褶皱（可选）：{speechSkin.microWrinkles ? '已开启' : '已关闭'}
        </button>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-x-4 gap-y-2.5">
        {(
          [
            {
              key: 'cornerCoupling',
              label: '嘴角联动 Corner Link',
              min: 0,
              max: 2,
              step: 0.05,
              disabled: !speechSkin.enabled,
              fmt: (v: number) => `${v.toFixed(2)}x`,
            },
            {
              key: 'cheekCoupling',
              label: '脸颊联动 Cheek Link',
              min: 0,
              max: 2,
              step: 0.05,
              disabled: !speechSkin.enabled,
              fmt: (v: number) => `${v.toFixed(2)}x`,
            },
            {
              key: 'wrinkleIntensity',
              label: '微褶皱强度 Wrinkle',
              min: 0,
              max: 2,
              step: 0.05,
              disabled: !speechSkin.enabled || !speechSkin.microWrinkles,
              fmt: (v: number) => `${v.toFixed(2)}x`,
            },
          ] as const
        ).map((ctrl) => {
          const val = speechSkin[ctrl.key];
          return (
            <div key={ctrl.key} className={ctrl.disabled ? 'opacity-45' : ''}>
              <div className="flex items-center justify-between text-[11.5px]">
                <label htmlFor={`expr-speechskin-${ctrl.key}`} className="font-medium text-slate-700">
                  {ctrl.label}
                </label>
                <span className="font-mono tabular-nums text-slate-900">{ctrl.fmt(val)}</span>
              </div>
              <input
                id={`expr-speechskin-${ctrl.key}`}
                type="range"
                min={ctrl.min}
                max={ctrl.max}
                step={ctrl.step}
                value={val}
                disabled={ctrl.disabled}
                onChange={(e) => update({ [ctrl.key]: Number(e.target.value) })}
                className="mt-1 h-1.5 w-full accent-teal-600 cursor-pointer disabled:cursor-not-allowed"
              />
            </div>
          );
        })}
      </div>
    </div>
  );
};
