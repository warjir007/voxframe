// 校准板块 · samples 领域分区（自 CastTab 拆分，JSX 与行为保持不变；窄 props）。
import { Trash2 } from 'lucide-react';
import { AVATAR_PRESETS } from '../../../../core/presets';
import type { CastTabProps } from '../types';

export type SamplesSectionProps = Pick<
  CastTabProps,
  'activeSavedPortraitId' |
  'handleApplySavedPortrait' |
  'handleDeleteSavedPortrait' |
  'handleSelectPreset' |
  'savedPortraits' |
  'selectedPresetId'
>;

export function SamplesSection(props: SamplesSectionProps) {
  const {
    activeSavedPortraitId,
    handleApplySavedPortrait,
    handleDeleteSavedPortrait,
    handleSelectPreset,
    savedPortraits,
    selectedPresetId,
  } = props;
  return (
    <>
      {/* Group B: Sample Faces & Saved Portraits */}
      <div className="py-5 space-y-4">
        <div>
          <p className="text-xs font-semibold text-slate-800">
            样例人像
          </p>
      <div className="mt-2 grid grid-cols-3 sm:grid-cols-5 gap-2">
        {AVATAR_PRESETS.map((preset) => {
          const active = selectedPresetId === preset.id;
          return (
            <button
              key={preset.id}
              type="button"
              onClick={() => handleSelectPreset(preset.id)}
              className={`group flex flex-col overflow-hidden rounded-lg border text-left transition-colors ${
                active
                  ? 'border-blue-600 ring-1 ring-blue-600'
                  : 'border-slate-200 hover:border-slate-300'
              }`}
            >
              <div className="aspect-square w-full overflow-hidden bg-slate-100">
                <img
                  src={preset.imageUrl}
                  alt={preset.name}
                  referrerPolicy="no-referrer"
                  className="h-full w-full object-cover transition-transform duration-200 group-hover:scale-[1.03]"
                />
              </div>
              <span className="truncate px-1.5 py-1 text-[11px] font-medium text-slate-700">
                {preset.name.split(' ')[0]}
              </span>
            </button>
          );
        })}
      </div>
    </div>

    {/* Saved Uploaded Photos */}
    {savedPortraits.length > 0 && (
      <div className="mt-4 border-t border-slate-100 pt-3.5">
        <div className="flex items-center justify-between">
          <p className="text-xs font-medium text-slate-500">
            Saved Uploaded Photos ({savedPortraits.length})
          </p>
        </div>
        <div className="mt-2 grid grid-cols-3 gap-2 sm:grid-cols-5">
          {savedPortraits.map((item) => {
            const active =
              selectedPresetId === 'custom' &&
              activeSavedPortraitId === item.id;
            return (
              <div
                key={item.id}
                className={`group relative flex flex-col overflow-hidden rounded-lg border transition-colors ${
                  active
                    ? 'border-blue-600 ring-1 ring-blue-600'
                    : 'border-slate-200 hover:border-slate-300'
                }`}
              >
                <button
                  type="button"
                  onClick={() => handleApplySavedPortrait(item)}
                  className="flex flex-1 flex-col text-left cursor-pointer"
                  title={`Load ${item.name}`}
                >
                  <div className="aspect-square w-full overflow-hidden bg-slate-100">
                    <img
                      src={item.thumbnailDataUrl || item.imageDataUrl}
                      alt={item.name}
                      className="h-full w-full object-cover transition-transform duration-200 group-hover:scale-[1.03]"
                    />
                  </div>
                  <span className="truncate px-1.5 py-1 text-[11px] font-medium text-slate-700">
                    {item.name}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    handleDeleteSavedPortrait(item.id);
                  }}
                  title={`Delete ${item.name}`}
                  aria-label={`Delete ${item.name}`}
                  className="absolute top-1 right-1 flex h-11 w-11 sm:h-7 sm:w-7 items-center justify-center rounded-md bg-slate-950/75 text-white opacity-100 sm:opacity-0 transition-opacity sm:group-hover:opacity-100 hover:bg-red-600 cursor-pointer"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            );
          })}
        </div>
      </div>
    )}

      </div>

    </>
  );
}
