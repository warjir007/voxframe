/** 外观页签：口腔内壁外观 + 折叠表达专项（大笑/O嘟嘴/唇周联动）。牙齿与牙龈收口至「牙齿编排」，舌头收口至「舌头编排」。 */
import React from 'react';
import { ArrowRight, ChevronDown, ChevronUp } from 'lucide-react';
import type { OralStudioViewModel } from '../types';
import { Section } from '../shell/Section';
import { AppearanceHeader } from '../panels/AppearanceHeader';
import { OralCavityCard } from '../panels/OralCavityCard';
import { BigLaughCard } from '../panels/BigLaughCard';
import { OPuckerCard } from '../panels/OPuckerCard';
import { SpeechSkinCard } from '../panels/SpeechSkinCard';

export interface AppearanceTabProps extends Pick<OralStudioViewModel,
  'dentalConfig' | 'onChangeDentalConfig' | 'mouthExpressiveConfig' | 'onChangeMouthExpressiveConfig' |
  'onToggleOralDebugActive' | 'onToggleOralDebugAutoCycle' | 'onChangeOralParams' | 'onPreviewExpression'> {
  showExpressionCards: boolean;
  onToggleExpressionCards: () => void;
  onOpenTeethStudio?: () => void;
  onOpenTongueStudio?: () => void;
}

export const AppearanceTab: React.FC<AppearanceTabProps> = (p) => {
  const expressive = {
    mouthExpressiveConfig: p.mouthExpressiveConfig,
    onChangeMouthExpressiveConfig: p.onChangeMouthExpressiveConfig,
    onToggleOralDebugActive: p.onToggleOralDebugActive,
    onToggleOralDebugAutoCycle: p.onToggleOralDebugAutoCycle,
    onChangeOralParams: p.onChangeOralParams,
    onPreviewExpression: p.onPreviewExpression,
  };
  return (
    <div className="space-y-3.5">
      <AppearanceHeader dentalConfig={p.dentalConfig} onChangeDentalConfig={p.onChangeDentalConfig} />
      <Section id="oral-cavity"><OralCavityCard dentalConfig={p.dentalConfig} onChangeDentalConfig={p.onChangeDentalConfig} /></Section>
      {(p.onOpenTeethStudio || p.onOpenTongueStudio) && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 py-2.5 text-[11px] text-slate-600">
          <span>牙齿、牙龈与舌头的专业塑形/弧度/音素动作已独立分区，操作更集中直观：</span>
          <div className="flex flex-wrap items-center gap-1.5">
            {p.onOpenTeethStudio && (
              <button
                type="button"
                onClick={p.onOpenTeethStudio}
                className="inline-flex items-center gap-1 rounded-md border border-blue-200 bg-white px-2.5 py-1 text-[11px] font-medium text-blue-700 hover:bg-blue-50 cursor-pointer whitespace-nowrap"
              >
                前往牙齿与牙龈编排
                <ArrowRight className="h-3 w-3" />
              </button>
            )}
            {p.onOpenTongueStudio && (
              <button
                type="button"
                onClick={p.onOpenTongueStudio}
                className="inline-flex items-center gap-1 rounded-md border border-pink-200 bg-white px-2.5 py-1 text-[11px] font-medium text-pink-700 hover:bg-pink-50 cursor-pointer whitespace-nowrap"
              >
                前往舌头形状与调试台
                <ArrowRight className="h-3 w-3" />
              </button>
            )}
          </div>
        </div>
      )}
      <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
        <button type="button" onClick={p.onToggleExpressionCards} aria-expanded={p.showExpressionCards}
          className="flex w-full items-center justify-between gap-2 px-3.5 py-2.5 text-left hover:bg-slate-50 cursor-pointer">
          <span>
            <span className="text-xs font-semibold text-slate-800">表达专项与唇周皮肤联动</span>
            <span className="ml-2 text-[10.5px] text-slate-400">大笑、O 型嘟嘴、说话时嘴角与脸颊联动</span>
          </span>
          {p.showExpressionCards ? <ChevronUp className="h-4 w-4 shrink-0 text-slate-400" /> : <ChevronDown className="h-4 w-4 shrink-0 text-slate-400" />}
        </button>
        {p.showExpressionCards && (
          <div className="border-t border-slate-100 p-3.5 space-y-3.5">
            <div className="grid min-w-0 grid-cols-1 xl:grid-cols-2 gap-3.5 [&>*]:min-w-0">
              <Section id="big-laugh"><BigLaughCard {...expressive} /></Section>
              <Section id="o-pucker"><OPuckerCard {...expressive} /></Section>
            </div>
            <Section id="speech-skin"><SpeechSkinCard {...expressive} /></Section>
          </div>
        )}
      </div>
    </div>
  );
};
