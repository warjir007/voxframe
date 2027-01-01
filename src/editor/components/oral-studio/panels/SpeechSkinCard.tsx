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
  | 'mouthExpressiveConfig'
  | 'onChangeMouthExpressiveConfig'
  | 'onToggleOralDebugActive'
  | 'onToggleOralDebugAutoCycle'
  | 'onChangeOralParams'
  | 'onPreviewExpression'
>> = ({
  mouthExpressiveConfig,
  onChangeMouthExpressiveConfig,
  onToggleOralDebugActive,
  onToggleOralDebugAutoCycle,
  onChangeOralParams,
  onPreviewExpression,
}) => {
  const speechSkin = mouthExpressiveConfig.speechSkin;
  const motion = [
    ['jawMobility', '下颌活动 Jaw', 0.75, 1.2],
    ['lipElasticity', '唇部弹性 Elasticity', 0.5, 1.5],
    ['sealPressure', '闭唇压力 Compression', 0.7, 1.3],
    ['teethExposure', '露齿程度 Teeth', 0.6, 1.4],
    ['tongueMobility', '舌尖活动 Tongue', 0.7, 1.3],
    ['cornerBias', '嘴角偏向 Corner bias', -0.2, 0.2],
    ['articulation', '发音幅度 Articulation', 0.7, 1.3],
  ] as const;
  const muscleSensitivity = speechSkin.muscleCouplingSensitivity ?? 1;
  const cornerMusclePull = speechSkin.cornerMusclePull ?? 1;
  // Dragging 横纵肌肉关联敏感度 auto-enters a speaking pose with spread +
  // openness so corner lift / cheek / nasolabial coupling is visible at once
  // (at idle those channels are 0 and the slider would look dead).
  const previewMuscleCoupling = () => {
    onToggleOralDebugActive(true);
    onToggleOralDebugAutoCycle(false);
    onChangeOralParams({
      openness: 0.38, spread: 0.55, roundness: 0.15, lipPress: 0, labiodental: 0,
      tongueLift: 0.12, tongueCurl: 0, tongueBlade: 0, tongueProtrusion: 0,
    });
    onPreviewExpression?.('neutral');
  };
  // Dragging 嘴角内拉肌肉强度 auto-enters a narrowing/rounded speaking pose so
  // inward cheek muscle pull around the mouth corners is immediately visible.
  const previewCornerMusclePull = () => {
    onToggleOralDebugActive(true);
    onToggleOralDebugAutoCycle(false);
    onChangeOralParams({
      openness: 0.44, spread: -0.15, roundness: 0.55, lipPress: 0, labiodental: 0,
      tongueLift: 0.08, tongueCurl: 0, tongueBlade: 0, tongueProtrusion: 0,
    });
    onPreviewExpression?.('neutral');
  };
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

      <div className="rounded-lg border border-teal-200/70 bg-white/60 px-3 py-2.5">
        <div className="flex items-center justify-between text-[11.5px]">
          <label htmlFor="expr-speechskin-muscleCouplingSensitivity" className="font-semibold text-teal-950">
            横纵肌肉关联敏感度
          </label>
          <span className="font-mono tabular-nums text-slate-900">{muscleSensitivity.toFixed(2)}x</span>
        </div>
        <input
          id="expr-speechskin-muscleCouplingSensitivity"
          type="range"
          min={0}
          max={2}
          step={0.05}
          value={muscleSensitivity}
          onChange={(e) => {
            update({ muscleCouplingSensitivity: Number(e.target.value) });
            previewMuscleCoupling();
          }}
          className="mt-1 h-1.5 w-full accent-teal-600 cursor-pointer"
        />
        <div className="mt-1 text-[10.5px] leading-relaxed text-teal-800/80">
          控制展唇/圆拢带动嘴角上下、脸颊与法令纹、颊肌和下颌侧移的幅度与速度。1.00 为柔和自然档；
          调小更收敛、更慢，0 关闭横纵关联（主口型不变），调大更明显、更快。拖动会自动预览说话口型。
        </div>
      </div>

      <div className="rounded-lg border border-teal-200/70 bg-white/60 px-3 py-2.5">
        <div className="flex items-center justify-between text-[11.5px]">
          <label htmlFor="expr-speechskin-cornerMusclePull" className="font-semibold text-teal-950">
            嘴角内拉肌肉强度
          </label>
          <span className="font-mono tabular-nums text-slate-900">{cornerMusclePull.toFixed(2)}x</span>
        </div>
        <input
          id="expr-speechskin-cornerMusclePull"
          type="range"
          min={0}
          max={2}
          step={0.05}
          value={cornerMusclePull}
          onChange={(e) => {
            update({ cornerMusclePull: Number(e.target.value) });
            previewCornerMusclePull();
          }}
          className="mt-1 h-1.5 w-full accent-teal-600 cursor-pointer"
        />
        <div className="mt-1 text-[10.5px] leading-relaxed text-teal-800/80">
          控制说话收口/圆拢时，两侧嘴角顶点带动旁边脸颊肌肉往中点拉拽的幅度。1.00 为自然写实档；
          0 仅保留紧贴嘴角的防折叠过渡（脸颊几乎不动），2.00 为原版大范围牵拉。拖动会自动预览说话收口口型。
        </div>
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

      <details className="col-span-full text-xs text-teal-950">
        <summary className="cursor-pointer font-medium">真人唇形 · Speaker profile (lips)</summary>
        {motion.map(([key, label, min, max]) => {
          const value = speechSkin[key] ?? (key === 'cornerBias' ? 0 : 1);
          return (
            <label key={key} className="mt-3 block">
              {label}<span className="float-right tabular-nums">{value.toFixed(2)}</span>
              <input type="range" min={min} max={max} step={0.05} value={value}
                disabled={!speechSkin.enabled}
                onChange={(e) => update({ [key]: Number(e.target.value) })}
                className="mt-1 w-full accent-teal-600 disabled:opacity-45" />
            </label>
          );
        })}
      </details>
    </div>
  );
};
