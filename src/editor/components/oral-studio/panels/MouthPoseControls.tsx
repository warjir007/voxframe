import React from 'react';
import type { OralStudioViewModel } from '../types';

export const MouthPoseControls: React.FC<Pick<
    OralStudioViewModel,
    'oralDebugActive' |
    'onToggleOralDebugActive' |
    'oralDebugAutoCycle' |
    'onToggleOralDebugAutoCycle' |
    'oralParams' |
    'onChangeOralParams'
  >> = ({
  oralDebugActive,
  onToggleOralDebugActive,
  oralDebugAutoCycle,
  onToggleOralDebugAutoCycle,
  oralParams,
  onChangeOralParams,
}) => {
  return (
    <>
        <div className="flex items-center justify-between">
          <div>
            <h3 className="text-xs font-semibold text-slate-900">
              口型张合与三维舌位调试（Mouth &amp; 3-Part Tongue Debugger）
            </h3>
            <p className="text-[11px] text-slate-500">
              直接拖动参数调试张口、圆唇、咬唇以及舌体升降、卷曲、贴腭与吐舌
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-x-4 gap-y-3">
          {(
            [
              {
                key: 'openness',
                label: '张口幅度 Openness',
                min: 0,
                max: 1,
                step: 0.01,
                fmt: (v: number) => `${Math.round(v * 100)}%`,
              },
              {
                key: 'spread',
                label: '嘴角展收 Spread',
                min: -0.55,
                max: 0.85,
                step: 0.01,
                fmt: (v: number) => `${v >= 0 ? '+' : ''}${Math.round(v * 100)}%`,
              },
              {
                key: 'roundness',
                label: '圆唇嘟嘴 Roundness',
                min: 0,
                max: 1,
                step: 0.01,
                fmt: (v: number) => `${Math.round(v * 100)}%`,
              },
              {
                key: 'lipPress',
                label: '双唇抿紧 Lip Press',
                min: 0,
                max: 1,
                step: 0.01,
                fmt: (v: number) => `${Math.round(v * 100)}%`,
              },
              {
                key: 'labiodental',
                label: '上齿咬唇 Labiodental',
                min: 0,
                max: 1,
                step: 0.01,
                fmt: (v: number) => `${Math.round(v * 100)}%`,
              },
              {
                key: 'tongueLift',
                label: '舌体抬升 Tongue Lift',
                min: 0,
                max: 1,
                step: 0.01,
                fmt: (v: number) => `${Math.round(v * 100)}%`,
              },
              {
                key: 'tongueCurl',
                label: '舌尖卷曲/外倾 Tongue Curl',
                min: -1,
                max: 1,
                step: 0.01,
                fmt: (v: number) => `${v >= 0 ? '+' : ''}${Math.round(v * 100)}%`,
              },
              {
                key: 'tongueBlade',
                label: '舌面贴腭 Tongue Blade',
                min: 0,
                max: 1,
                step: 0.01,
                fmt: (v: number) => `${Math.round(v * 100)}%`,
              },
              {
                key: 'tongueProtrusion',
                label: '吐舌伸出 Protrusion',
                min: 0,
                max: 1,
                step: 0.01,
                fmt: (v: number) => `${Math.round(v * 100)}%`,
              },
            ] as const
          ).map((ctrl) => {
            const val = oralParams[ctrl.key];
            return (
              <div key={ctrl.key}>
                <div className="flex items-center justify-between text-xs">
                  <label
                    htmlFor={`oral-dbg-${ctrl.key}`}
                    className="font-medium text-slate-700"
                  >
                    {ctrl.label}
                  </label>
                  <span className="font-mono tabular-nums text-slate-900">
                    {ctrl.fmt(val)}
                  </span>
                </div>
                <input
                  id={`oral-dbg-${ctrl.key}`}
                  type="range"
                  min={ctrl.min}
                  max={ctrl.max}
                  step={ctrl.step}
                  value={val}
                  onChange={(e) => {
                    if (!oralDebugActive) onToggleOralDebugActive(true);
                    if (oralDebugAutoCycle) onToggleOralDebugAutoCycle(false);
                    onChangeOralParams({
                      ...oralParams,
                      [ctrl.key]: Number(e.target.value),
                    });
                  }}
                  className="mt-1.5 h-1.5 w-full cursor-pointer"
                />
              </div>
            );
          })}
        </div>
    </>
  );
};
