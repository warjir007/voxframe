/** 口型页签：嘴型样式 + 口型微调 + 预设 + 折叠临时姿态。 */
import React from 'react';
import { ChevronDown, ChevronUp } from 'lucide-react';
import type { OralStudioViewModel } from '../types';
import { Section } from '../shell/Section';
import { MouthStyleSelector } from '../panels/MouthStyleSelector';
import { VisemeTuningPanel } from '../panels/VisemeTuningPanel';
import { VisemePresetColumn } from '../panels/VisemePresetColumn';
import { MouthPoseControls } from '../panels/MouthPoseControls';

export interface VisemeTabProps extends Pick<OralStudioViewModel,
  'mouthStyle' | 'onChangeMouthStyle' | 'mouthExpressiveConfig' | 'onChangeMouthExpressiveConfig' |
  'oralDebugActive' | 'onToggleOralDebugActive' | 'oralDebugAutoCycle' | 'onToggleOralDebugAutoCycle' |
  'oralParams' | 'onChangeOralParams' | 'selectedVisemeTune' | 'setSelectedVisemeTune' | 'isLive' | 'onSpeakSampleText'> {
  showPoseDebugger: boolean;
  onTogglePoseDebugger: () => void;
}

export const VisemeTab: React.FC<VisemeTabProps> = (p) => (
  <>
    <Section id="mouth-style"><MouthStyleSelector mouthStyle={p.mouthStyle} onChangeMouthStyle={p.onChangeMouthStyle} /></Section>
    <Section id="viseme-tuning">
      <VisemeTuningPanel mouthExpressiveConfig={p.mouthExpressiveConfig} onChangeMouthExpressiveConfig={p.onChangeMouthExpressiveConfig}
        oralDebugActive={p.oralDebugActive} onToggleOralDebugActive={p.onToggleOralDebugActive}
        oralDebugAutoCycle={p.oralDebugAutoCycle} onToggleOralDebugAutoCycle={p.onToggleOralDebugAutoCycle}
        oralParams={p.oralParams} onChangeOralParams={p.onChangeOralParams}
        selectedVisemeTune={p.selectedVisemeTune} setSelectedVisemeTune={p.setSelectedVisemeTune}
        isLive={p.isLive} onSpeakSampleText={p.onSpeakSampleText} />
    </Section>
    <Section id="viseme-presets">
      <VisemePresetColumn oralDebugActive={p.oralDebugActive} onToggleOralDebugActive={p.onToggleOralDebugActive}
        oralDebugAutoCycle={p.oralDebugAutoCycle} onToggleOralDebugAutoCycle={p.onToggleOralDebugAutoCycle}
        oralParams={p.oralParams} onChangeOralParams={p.onChangeOralParams} setSelectedVisemeTune={p.setSelectedVisemeTune} />
    </Section>
    <Section id="pose-debugger">
      <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
        <button type="button" onClick={p.onTogglePoseDebugger} aria-expanded={p.showPoseDebugger}
          className="flex w-full items-center justify-between gap-2 px-3.5 py-2.5 text-left hover:bg-slate-50 cursor-pointer">
          <span><span className="text-xs font-semibold text-slate-800">临时姿态滑块（不保存）</span>
          <span className="ml-2 text-[10.5px] text-slate-400">仅用于自由摆姿势测试</span></span>
          {p.showPoseDebugger ? <ChevronUp className="h-4 w-4 shrink-0 text-slate-400" /> : <ChevronDown className="h-4 w-4 shrink-0 text-slate-400" />}
        </button>
        {p.showPoseDebugger && (
          <div className="border-t border-slate-100 p-3.5 space-y-3">
            <MouthPoseControls oralDebugActive={p.oralDebugActive} onToggleOralDebugActive={p.onToggleOralDebugActive}
              oralDebugAutoCycle={p.oralDebugAutoCycle} onToggleOralDebugAutoCycle={p.onToggleOralDebugAutoCycle}
              oralParams={p.oralParams} onChangeOralParams={p.onChangeOralParams} />
          </div>
        )}
      </div>
    </Section>
  </>
);
