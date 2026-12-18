import React from 'react';
import { ORAL_VISEME_PRESETS } from '../../../../core/oralPresets';
import type { OralStudioViewModel } from '../types';

export const VisemePresetColumn: React.FC<Pick<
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
          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-slate-800">快速音素与口型预设</span>
              <span className="text-[11px] text-slate-400">点击立即应用到画布</span>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
              {ORAL_VISEME_PRESETS.map((vp) => {
                const isMatch =
                  Math.abs(oralParams.openness - vp.pose.openness) < 0.03 &&
                  Math.abs(oralParams.spread - vp.pose.spread) < 0.04 &&
                  Math.abs(oralParams.roundness - vp.pose.roundness) < 0.04 &&
                  Math.abs(oralParams.tongueProtrusion - vp.pose.tongueProtrusion) < 0.05 &&
                  Math.abs(oralParams.labiodental - vp.pose.labiodental) < 0.05;
                return (
                  <button
                    key={vp.id}
                    type="button"
                    aria-pressed={isMatch}
                    title={`应用音素预设：${vp.label} ${vp.zh}`}
                    onClick={() => {
                      if (!oralDebugActive) onToggleOralDebugActive(true);
                      if (oralDebugAutoCycle) onToggleOralDebugAutoCycle(false);
                      onChangeOralParams({ ...vp.pose });
                    }}
                    className={`rounded-md border px-2 py-1.5 text-left transition-colors cursor-pointer ${
                      isMatch
                        ? 'border-blue-600 bg-blue-50 text-blue-800'
                        : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <div className="text-[11px] font-semibold leading-tight whitespace-nowrap truncate">
                      {vp.label}
                    </div>
                    <div className="text-[10px] text-slate-500 leading-tight whitespace-nowrap truncate">
                      {vp.zh}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
    </>
  );
};
