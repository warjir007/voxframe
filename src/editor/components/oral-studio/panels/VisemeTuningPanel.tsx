import React from 'react';
import {
  DEFAULT_VISEME_TUNING_ENTRY,
  isVisemeTuningEntryDirty,
  VISEME_TUNING_IDS,
} from '../../../../core/anchorStorage';
import { ORAL_VISEME_PRESETS, type OralDebugPoseParams } from '../../../../core/oralPresets';
import type { VisemeEdgeAnchors, VisemeTuningEntry, VisemeTuningId } from '../../../../core/types';
import { Eye, Volume2 } from 'lucide-react';
import type { OralStudioViewModel } from '../types';
import { RealMouthPreview } from './RealMouthPreview';

const VISEME_SAMPLE_PHRASES: Record<VisemeTuningId, string> = {
  aa: '啊啊，打开嘴巴发啊音。Ah, father, calm.',
  eh: '哎呀，自然开口发诶音。Hey, bed, set.',
  ee: '一一，展唇微笑发衣音。See, cheese, happy.',
  oh: '哦哦，半圆口型发喔音。Oh, go, boat.',
  oo: '乌乌，撮唇圆拢发乌音。Ooh, blue, moon.',
  fv: '风飞佛法，上齿轻触下唇。Fine, five, voice.',
  th: 'Think, this, thank, three.',
  dtnl: '大头娃娃，滴滴答答。Today, dinner, letter.',
  zh: '知道、支持、吃饭、诗人。Ship, church, measure.',
  lr: '来了来了，快乐热茶。Really, lovely, ruler.',
  bpm: '爸爸妈妈，砰砰嘭嘭。Mama, papa, bubble.',
};

function isPoseMatching(a: OralDebugPoseParams, b: OralDebugPoseParams): boolean {
  return (
    Math.abs(a.openness - b.openness) < 0.02 &&
    Math.abs(a.spread - b.spread) < 0.02 &&
    Math.abs(a.roundness - b.roundness) < 0.02 &&
    Math.abs(a.tongueLift - b.tongueLift) < 0.02 &&
    Math.abs(a.tongueCurl - b.tongueCurl) < 0.02 &&
    Math.abs(a.tongueBlade - b.tongueBlade) < 0.02 &&
    Math.abs(a.tongueProtrusion - b.tongueProtrusion) < 0.02 &&
    Math.abs(a.lipPress - b.lipPress) < 0.02 &&
    Math.abs(a.labiodental - b.labiodental) < 0.02
  );
}

export const VisemeTuningPanel: React.FC<
  Pick<
    OralStudioViewModel,
    | 'mouthExpressiveConfig'
    | 'onChangeMouthExpressiveConfig'
    | 'oralDebugActive'
    | 'onToggleOralDebugActive'
    | 'oralDebugAutoCycle'
    | 'onToggleOralDebugAutoCycle'
    | 'oralParams'
    | 'onChangeOralParams'
    | 'selectedVisemeTune'
    | 'setSelectedVisemeTune'
    | 'isLive'
    | 'sourceCanvasRef'
    | 'landmarks'
    | 'onSpeakSampleText'
  >
> = ({
  mouthExpressiveConfig,
  onChangeMouthExpressiveConfig,
  oralDebugActive,
  onToggleOralDebugActive,
  oralDebugAutoCycle,
  onToggleOralDebugAutoCycle,
  oralParams,
  onChangeOralParams,
  selectedVisemeTune,
  setSelectedVisemeTune,
  isLive,
  sourceCanvasRef,
  landmarks,
  onSpeakSampleText,
}) => {
  const curEntry: VisemeTuningEntry = {
    ...DEFAULT_VISEME_TUNING_ENTRY,
    ...(mouthExpressiveConfig.visemeTuning?.[selectedVisemeTune] ?? {}),
  };

  const activateVisemePreview = (vid: VisemeTuningId) => {
    const matched = ORAL_VISEME_PRESETS.find((p) => p.id === vid);
    if (!matched || isLive) return;
    if (!oralDebugActive) onToggleOralDebugActive(true);
    if (oralDebugAutoCycle) onToggleOralDebugAutoCycle(false);
    if (!isPoseMatching(oralParams, matched.pose)) {
      onChangeOralParams({ ...matched.pose });
    }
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
    activateVisemePreview(selectedVisemeTune);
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

  const tunedCount = VISEME_TUNING_IDS.filter((id) =>
    isVisemeTuningEntryDirty(mouthExpressiveConfig.visemeTuning?.[id])
  ).length;
  const activePresetMeta = ORAL_VISEME_PRESETS.find((p) => p.id === selectedVisemeTune);
  const isPreviewingSelected = Boolean(
    oralDebugActive &&
      !oralDebugAutoCycle &&
      activePresetMeta &&
      isPoseMatching(oralParams, activePresetMeta.pose)
  );

  return (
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
            拖动滑块或直接拖拽右侧真人口型边缘线锚点即可实时塑形，并在朗读说话时同步生效
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={previewThisViseme}
            className={`inline-flex items-center gap-1 rounded border px-2 py-1 text-[10.5px] font-medium cursor-pointer whitespace-nowrap transition-colors ${
              isPreviewingSelected
                ? 'border-emerald-600 bg-emerald-600 text-white'
                : 'border-indigo-300 bg-white text-indigo-700 hover:bg-indigo-50'
            }`}
          >
            <Eye className="h-3 w-3" />
            {isPreviewingSelected ? '正在数字人预览' : '数字人口型预览'}
          </button>
          {onSpeakSampleText && (
            <button
              type="button"
              onClick={() => onSpeakSampleText(VISEME_SAMPLE_PHRASES[selectedVisemeTune])}
              title={`朗读包含此音素的例句：${VISEME_SAMPLE_PHRASES[selectedVisemeTune]}`}
              className="inline-flex items-center gap-1 rounded border border-sky-300 bg-white px-2 py-1 text-[10.5px] font-medium text-sky-700 hover:bg-sky-50 cursor-pointer whitespace-nowrap"
            >
              <Volume2 className="h-3 w-3" />
              试听朗读此音素
            </button>
          )}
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
          const isDirty = isVisemeTuningEntryDirty(mouthExpressiveConfig.visemeTuning?.[vid]);
          const isSel = selectedVisemeTune === vid;
          return (
            <button
              key={vid}
              type="button"
              onClick={() => {
                setSelectedVisemeTune(vid);
                activateVisemePreview(vid);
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

      <div
        className={
          sourceCanvasRef && landmarks
            ? 'grid grid-cols-1 lg:grid-cols-[276px_1fr] gap-3.5 items-start pt-1'
            : 'pt-1'
        }
      >
        {sourceCanvasRef && landmarks && (
          <RealMouthPreview
            compact
            sourceCanvasRef={sourceCanvasRef}
            landmarks={landmarks}
            oralParams={oralParams}
            oralDebugActive={oralDebugActive}
            visemeLabel={activePresetMeta?.label ?? selectedVisemeTune.toUpperCase()}
            edgeAnchors={curEntry.edgeAnchors}
            onChangeEdgeAnchors={(next: VisemeEdgeAnchors | undefined) =>
              updateVisemeEntry({ edgeAnchors: next })
            }
          />
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3">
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
    </div>
  );
};
