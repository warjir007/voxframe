import React from 'react';
import { DEFAULT_VISEME_TUNING_ENTRY, VISEME_TUNING_IDS } from '../../../../core/anchorStorage';
import { ORAL_VISEME_PRESETS } from '../../../../core/oralPresets';
import type { VisemeTuningEntry } from '../../../../core/types';
import { Eye } from 'lucide-react';
import type { OralStudioViewModel } from '../types';

export const VisemeTuningPanel: React.FC<Pick<
    OralStudioViewModel,
    'mouthExpressiveConfig' |
    'onChangeMouthExpressiveConfig' |
    'oralDebugActive' |
    'onToggleOralDebugActive' |
    'oralDebugAutoCycle' |
    'onToggleOralDebugAutoCycle' |
    'onChangeOralParams' |
    'selectedVisemeTune' |
    'setSelectedVisemeTune'
  >> = ({
  mouthExpressiveConfig,
  onChangeMouthExpressiveConfig,
  oralDebugActive,
  onToggleOralDebugActive,
  oralDebugAutoCycle,
  onToggleOralDebugAutoCycle,
  onChangeOralParams,
  selectedVisemeTune,
  setSelectedVisemeTune,
}) => {
  const curEntry: VisemeTuningEntry = {
    ...DEFAULT_VISEME_TUNING_ENTRY,
    ...(mouthExpressiveConfig.visemeTuning?.[selectedVisemeTune] ?? {}),
  };
  const updateVisemeEntry = (patch: Partial<VisemeTuningEntry>) => {
    onChangeMouthExpressiveConfig({
      ...mouthExpressiveConfig,
      visemeTuning: {
        ...(mouthExpressiveConfig.visemeTuning ?? {}),
        [selectedVisemeTune]: {
          ...curEntry,
          ...patch,
        },
      },
    });
  };
  const resetVisemeEntry = () => {
    const nextMap = { ...(mouthExpressiveConfig.visemeTuning ?? {}) };
    delete nextMap[selectedVisemeTune];
    onChangeMouthExpressiveConfig({
      ...mouthExpressiveConfig,
      visemeTuning: Object.keys(nextMap).length > 0 ? nextMap : undefined,
    });
  };
  const previewThisViseme = () => {
    const matched = ORAL_VISEME_PRESETS.find((p) => p.id === selectedVisemeTune);
    if (matched) {
      if (!oralDebugActive) onToggleOralDebugActive(true);
      if (oralDebugAutoCycle) onToggleOralDebugAutoCycle(false);
      onChangeOralParams({ ...matched.pose });
    }
  };
  const isEntryDirty = (e?: VisemeTuningEntry) =>
    Boolean(
      e &&
        (Math.abs(e.opennessScale - 1) > 0.005 ||
          Math.abs(e.widthScale - 1) > 0.005 ||
          Math.abs(e.roundnessOffset) > 0.005 ||
          Math.abs(e.tongueLiftOffset) > 0.005 ||
          Math.abs(e.tongueCurlOffset ?? 0) > 0.005 ||
          Math.abs(e.tongueBladeOffset ?? 0) > 0.005 ||
          Math.abs(e.tongueProtrusionOffset ?? 0) > 0.005)
    );
  const tunedCount = VISEME_TUNING_IDS.filter((id) =>
    isEntryDirty(mouthExpressiveConfig.visemeTuning?.[id])
  ).length;

  return (
    <>
    <div className="rounded-xl border border-indigo-200/80 bg-indigo-50/40 p-3.5 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <div className="text-xs font-semibold text-slate-900">
            各音素口型微调（Per-Viseme Fine-Tuning）
            {tunedCount > 0 && (
              <span className="ml-1.5 font-mono text-[10px] font-semibold text-indigo-700">
                · {tunedCount} 个已调整
              </span>
            )}
          </div>
          <p className="text-[11px] text-slate-500">
            针对单个音素微调张口、唇宽、圆拢以及舌体抬升、卷曲、贴腭与吐舌运动规律，实时平滑融合生效
          </p>
        </div>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={previewThisViseme}
            className="inline-flex items-center gap-1 rounded border border-indigo-300 bg-white px-2 py-1 text-[10.5px] font-medium text-indigo-700 hover:bg-indigo-50 cursor-pointer whitespace-nowrap"
          >
            <Eye className="h-3 w-3" />
            画布预览此音素
          </button>
          <button
            type="button"
            onClick={resetVisemeEntry}
            className="rounded border border-slate-200 bg-white px-2 py-1 text-[10.5px] font-medium text-slate-600 hover:bg-slate-50 cursor-pointer whitespace-nowrap"
          >
            重置此音素
          </button>
        </div>
      </div>

      <div className="flex flex-wrap gap-1.5">
        {VISEME_TUNING_IDS.map((vid) => {
          const presetMeta = ORAL_VISEME_PRESETS.find((p) => p.id === vid);
          const isDirty = isEntryDirty(mouthExpressiveConfig.visemeTuning?.[vid]);
          const isSel = selectedVisemeTune === vid;
          return (
            <button
              key={vid}
              type="button"
              onClick={() => {
                setSelectedVisemeTune(vid);
                const matched = ORAL_VISEME_PRESETS.find((p) => p.id === vid);
                if (matched && oralDebugActive) {
                  if (oralDebugAutoCycle) onToggleOralDebugAutoCycle(false);
                  onChangeOralParams({ ...matched.pose });
                }
              }}
              className={`rounded-md border px-2 py-1 text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
                isSel
                  ? 'border-indigo-600 bg-indigo-600 text-white'
                  : isDirty
                    ? 'border-indigo-300 bg-indigo-100/70 text-indigo-900 hover:bg-indigo-100'
                    : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
              }`}
            >
              {presetMeta?.label ?? vid.toUpperCase()}
              {isDirty ? ' *' : ''}
            </button>
          );
        })}
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-1">
        <div>
          <div className="flex items-center justify-between text-[11.5px]">
            <label htmlFor="vt-open-scale" className="font-medium text-slate-700">
              张口幅度 Openness
            </label>
            <span className="font-mono tabular-nums text-slate-900">
              {Math.round(curEntry.opennessScale * 100)}%
            </span>
          </div>
          <input
            id="vt-open-scale"
            type="range"
            min={0.5}
            max={1.75}
            step={0.02}
            value={curEntry.opennessScale}
            onChange={(e) => updateVisemeEntry({ opennessScale: Number(e.target.value) })}
            className="mt-1 h-1.5 w-full accent-indigo-600 cursor-pointer"
          />
        </div>

        <div>
          <div className="flex items-center justify-between text-[11.5px]">
            <label htmlFor="vt-width-scale" className="font-medium text-slate-700">
              唇宽展合 Width
            </label>
            <span className="font-mono tabular-nums text-slate-900">
              {Math.round(curEntry.widthScale * 100)}%
            </span>
          </div>
          <input
            id="vt-width-scale"
            type="range"
            min={0.55}
            max={1.65}
            step={0.02}
            value={curEntry.widthScale}
            onChange={(e) => updateVisemeEntry({ widthScale: Number(e.target.value) })}
            className="mt-1 h-1.5 w-full accent-indigo-600 cursor-pointer"
          />
        </div>

        <div>
          <div className="flex items-center justify-between text-[11.5px]">
            <label htmlFor="vt-round-offset" className="font-medium text-slate-700">
              圆拢偏移 Roundness
            </label>
            <span className="font-mono tabular-nums text-slate-900">
              {curEntry.roundnessOffset >= 0 ? '+' : ''}
              {Math.round(curEntry.roundnessOffset * 100)}%
            </span>
          </div>
          <input
            id="vt-round-offset"
            type="range"
            min={-0.45}
            max={0.55}
            step={0.02}
            value={curEntry.roundnessOffset}
            onChange={(e) => updateVisemeEntry({ roundnessOffset: Number(e.target.value) })}
            className="mt-1 h-1.5 w-full accent-indigo-600 cursor-pointer"
          />
        </div>

        <div>
          <div className="flex items-center justify-between text-[11.5px]">
            <label htmlFor="vt-tongue-offset" className="font-medium text-slate-700">
              舌尖抬升 Tongue Lift
            </label>
            <span className="font-mono tabular-nums text-slate-900">
              {curEntry.tongueLiftOffset >= 0 ? '+' : ''}
              {Math.round(curEntry.tongueLiftOffset * 100)}%
            </span>
          </div>
          <input
            id="vt-tongue-offset"
            type="range"
            min={-0.6}
            max={0.75}
            step={0.02}
            value={curEntry.tongueLiftOffset}
            onChange={(e) => updateVisemeEntry({ tongueLiftOffset: Number(e.target.value) })}
            className="mt-1 h-1.5 w-full accent-indigo-600 cursor-pointer"
          />
        </div>

        <div>
          <div className="flex items-center justify-between text-[11.5px]">
            <label htmlFor="vt-tongue-curl" className="font-medium text-slate-700">
              卷舌曲度 Tongue Curl
            </label>
            <span className="font-mono tabular-nums text-slate-900">
              {(curEntry.tongueCurlOffset ?? 0) >= 0 ? '+' : ''}
              {Math.round((curEntry.tongueCurlOffset ?? 0) * 100)}%
            </span>
          </div>
          <input
            id="vt-tongue-curl"
            type="range"
            min={-0.6}
            max={0.75}
            step={0.02}
            value={curEntry.tongueCurlOffset ?? 0}
            onChange={(e) => updateVisemeEntry({ tongueCurlOffset: Number(e.target.value) })}
            className="mt-1 h-1.5 w-full accent-indigo-600 cursor-pointer"
          />
        </div>

        <div>
          <div className="flex items-center justify-between text-[11.5px]">
            <label htmlFor="vt-tongue-blade" className="font-medium text-slate-700">
              舌面贴腭 Tongue Blade
            </label>
            <span className="font-mono tabular-nums text-slate-900">
              {(curEntry.tongueBladeOffset ?? 0) >= 0 ? '+' : ''}
              {Math.round((curEntry.tongueBladeOffset ?? 0) * 100)}%
            </span>
          </div>
          <input
            id="vt-tongue-blade"
            type="range"
            min={-0.6}
            max={0.75}
            step={0.02}
            value={curEntry.tongueBladeOffset ?? 0}
            onChange={(e) => updateVisemeEntry({ tongueBladeOffset: Number(e.target.value) })}
            className="mt-1 h-1.5 w-full accent-indigo-600 cursor-pointer"
          />
        </div>

        <div>
          <div className="flex items-center justify-between text-[11.5px]">
            <label htmlFor="vt-tongue-protrusion" className="font-medium text-slate-700">
              吐舌伸出 Protrusion
            </label>
            <span className="font-mono tabular-nums text-slate-900">
              {(curEntry.tongueProtrusionOffset ?? 0) >= 0 ? '+' : ''}
              {Math.round((curEntry.tongueProtrusionOffset ?? 0) * 100)}%
            </span>
          </div>
          <input
            id="vt-tongue-protrusion"
            type="range"
            min={-0.6}
            max={0.75}
            step={0.02}
            value={curEntry.tongueProtrusionOffset ?? 0}
            onChange={(e) =>
              updateVisemeEntry({ tongueProtrusionOffset: Number(e.target.value) })
            }
            className="mt-1 h-1.5 w-full accent-indigo-600 cursor-pointer"
          />
        </div>
      </div>
    </div>
    </>
  );
};
