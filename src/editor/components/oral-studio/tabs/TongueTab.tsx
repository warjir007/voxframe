/** 舌头编排页签：舌形实时编排与动态调试台 + 样式色泽 + 尺寸几何与音素舌动规律。 */
import React from 'react';
import { ArrowRight } from 'lucide-react';
import type { OralStudioViewModel } from '../types';
import type { OralPreviewMode } from '../catalog';
import { Section } from '../shell/Section';
import { TongueStudioVisualizerCard } from '../panels/TongueStudioVisualizerCard';
import { Tongue3DPanel } from '../panels/Tongue3DPanel';
import { TongueCard } from '../panels/TongueCard';
import { TongueShapeMotionPanel } from '../panels/TongueShapeMotionPanel';

export interface TongueTabProps extends Pick<
  OralStudioViewModel,
  | 'dentalConfig'
  | 'onChangeDentalConfig'
  | 'oralParams'
  | 'oralDebugActive'
  | 'onToggleOralDebugActive'
  | 'onToggleOralDebugAutoCycle'
  | 'onChangeOralParams'
> {
  previewMode: OralPreviewMode;
  onChangePreviewMode: (mode: OralPreviewMode) => void;
  onOpenTeeth?: () => void;
  onOpenAppearance?: () => void;
}

export const TongueTab: React.FC<TongueTabProps> = (p) => {
  return (
    <div className="space-y-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-pink-200/80 bg-pink-50/50 px-3 py-2 text-[11px] text-pink-900">
        <span>舌头编排与调试工作台：拖动蓝图白点实时塑形，切换「透视」可观察全舌伸出与软腭剖面</span>
        <div className="flex flex-wrap items-center gap-1.5">
          <div className="inline-flex rounded-md border border-pink-200 bg-white p-0.5 text-[10.5px]">
            {([
              ['real', '真人'],
              ['schematic', '结构'],
              ['xray', '透视剖面'],
            ] as const).map(([mode, label]) => (
              <button
                key={mode}
                type="button"
                onClick={() => p.onChangePreviewMode(mode)}
                className={`rounded px-2 py-0.5 font-medium cursor-pointer transition-colors ${
                  p.previewMode === mode ? 'bg-pink-600 text-white' : 'text-pink-700 hover:bg-pink-50'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
          {p.onOpenTeeth && (
            <button
              type="button"
              onClick={p.onOpenTeeth}
              className="inline-flex items-center gap-0.5 rounded-md border border-pink-200 bg-white px-2 py-1 text-[10.5px] font-medium text-pink-700 hover:bg-pink-50 cursor-pointer whitespace-nowrap"
            >
              牙齿编排
              <ArrowRight className="h-3 w-3" />
            </button>
          )}
          {p.onOpenAppearance && (
            <button
              type="button"
              onClick={p.onOpenAppearance}
              className="inline-flex items-center gap-0.5 rounded-md border border-pink-200 bg-white px-2 py-1 text-[10.5px] font-medium text-pink-700 hover:bg-pink-50 cursor-pointer whitespace-nowrap"
            >
              口腔与表达
              <ArrowRight className="h-3 w-3" />
            </button>
          )}
        </div>
      </div>

      <Tongue3DPanel dentalConfig={p.dentalConfig} onChangeDentalConfig={p.onChangeDentalConfig} />

      <Section id="tongue-studio">
        <TongueStudioVisualizerCard
          dentalConfig={p.dentalConfig}
          onChangeDentalConfig={p.onChangeDentalConfig}
          oralParams={p.oralParams}
          oralDebugActive={p.oralDebugActive}
          onToggleOralDebugActive={p.onToggleOralDebugActive}
          onToggleOralDebugAutoCycle={p.onToggleOralDebugAutoCycle}
          onChangeOralParams={p.onChangeOralParams}
        />
      </Section>

      <Section id="tongue">
        <TongueCard dentalConfig={p.dentalConfig} onChangeDentalConfig={p.onChangeDentalConfig} />
      </Section>

      <Section id="tongue-motion">
        <TongueShapeMotionPanel dentalConfig={p.dentalConfig} onChangeDentalConfig={p.onChangeDentalConfig} />
      </Section>
    </div>
  );
};
