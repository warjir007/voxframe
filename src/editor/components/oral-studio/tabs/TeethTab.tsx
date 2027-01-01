/** 牙齿编排页签：整排牙弓弧度实时塑形 + 单颗排布与预设 + 单颗检查 + 牙釉平衡 + 牙肉/牙龈。 */
import React from 'react';
import { ArrowRight } from 'lucide-react';
import { ORAL_VISEME_PRESETS } from '../../../../core/oralPresets';
import type { OralStudioViewModel } from '../types';
import { Section } from '../shell/Section';
import type { OralPreviewMode } from '../catalog';
import { ArchCurveEditorCard } from '../panels/ArchCurveEditorCard';
import { ToothArchHeader } from '../panels/ToothArchHeader';
import { ArchSwitcherControls } from '../panels/ArchSwitcherControls';
import { ToothRowStrip } from '../panels/ToothRowStrip';
import { SelectedToothInspector } from '../panels/SelectedToothInspector';
import { EnamelBalanceSection } from '../panels/EnamelBalanceSection';
import { GumsCard } from '../panels/GumsCard';

const QUICK_TEST_POSES: ReadonlyArray<{ id: string; label: string }> = [
  { id: 'bite', label: '咬齿合颌' },
  { id: 'sz', label: '嘶音 S/Z' },
  { id: 'ee', label: '展唇 I' },
  { id: 'smile', label: '微笑露齿' },
  { id: 'aa', label: '大张口' },
];

export interface TeethTabProps extends Pick<OralStudioViewModel,
  'mouthStyle' | 'dentalConfig' | 'onChangeDentalConfig' | 'teethBalance' | 'onChangeTeethBalance' |
  'teethGap' | 'onChangeTeethGap' | 'activeArch' | 'setActiveArch' | 'setSelectedIndex' | 'activeRow' |
  'safeIndex' | 'selectedTooth' | 'updateSelectedTooth' | 'handleSelectToothType' | 'handleMoveTooth' |
  'handleAddTooth' | 'handleRemoveTooth' | 'handleMirrorToPair' | 'handleApplyTypeToArch' |
  'oralDebugActive' | 'onToggleOralDebugActive' | 'onToggleOralDebugAutoCycle' | 'onChangeOralParams'> {
  previewMode: OralPreviewMode;
  onToggleSchematicPreview: () => void;
  onChangePreviewMode?: (mode: OralPreviewMode) => void;
  handleMirrorArchSymmetry?: () => void;
  handleAlignUpperLowerSymmetry?: () => void;
  onOpenTongue?: () => void;
  onOpenAppearance?: () => void;
}

export const TeethTab: React.FC<TeethTabProps> = (p) => {
  const applyQuickPose = (presetId: string) => {
    const preset = ORAL_VISEME_PRESETS.find((x) => x.id === presetId);
    if (!preset) return;
    if (!p.oralDebugActive) p.onToggleOralDebugActive(true);
    p.onToggleOralDebugAutoCycle(false);
    p.onChangeOralParams(preset.pose);
  };

  return (
    <div className="space-y-3.5">
      {/* Studio top quick-action bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-blue-100 bg-blue-50/50 px-3 py-2 text-[11px] text-blue-800">
        <span>牙齿与牙肉专业编排：先调「整排弧度」，再切「结构选牙」或「透视」精修单颗与牙龈</span>
        <div className="flex flex-wrap items-center gap-1.5">
          {p.onChangePreviewMode ? (
            <div className="inline-flex rounded-md border border-blue-200 bg-white p-0.5 text-[10.5px]">
              {([
                ['real', '真人'],
                ['schematic', '结构选牙'],
                ['xray', '透视'],
              ] as const).map(([mode, label]) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => p.onChangePreviewMode?.(mode)}
                  className={`rounded px-2 py-0.5 font-medium cursor-pointer transition-colors ${
                    p.previewMode === mode ? 'bg-blue-600 text-white' : 'text-blue-700 hover:bg-blue-50'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          ) : (
            <button type="button" onClick={p.onToggleSchematicPreview}
              className="shrink-0 rounded-md border border-blue-200 bg-white px-2.5 py-1 text-[10.5px] font-medium text-blue-700 hover:bg-blue-50 cursor-pointer">
              {p.previewMode === 'schematic' ? '切回真人预览' : '打开结构选牙'}
            </button>
          )}
          {p.onOpenTongue && (
            <button
              type="button"
              onClick={p.onOpenTongue}
              className="inline-flex items-center gap-0.5 rounded-md border border-pink-200 bg-white px-2 py-1 text-[10.5px] font-medium text-pink-700 hover:bg-pink-50 cursor-pointer whitespace-nowrap"
            >
              舌头编排
              <ArrowRight className="h-3 w-3" />
            </button>
          )}
          {p.onOpenAppearance && (
            <button
              type="button"
              onClick={p.onOpenAppearance}
              className="inline-flex items-center gap-0.5 rounded-md border border-blue-200 bg-white px-2 py-1 text-[10.5px] font-medium text-blue-700 hover:bg-blue-50 cursor-pointer whitespace-nowrap"
            >
              口腔内壁
              <ArrowRight className="h-3 w-3" />
            </button>
          )}
        </div>
      </div>

      {/* Live occlusion & lip-opening quick pose test strip */}
      <div className="flex flex-wrap items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2">
        <span className="text-[11px] font-medium text-slate-500 mr-1">实时咬合预览：</span>
        {QUICK_TEST_POSES.map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => applyQuickPose(item.id)}
            className="rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:border-blue-300 hover:bg-blue-50 hover:text-blue-700 transition-colors cursor-pointer whitespace-nowrap"
          >
            {item.label}
          </button>
        ))}
      </div>

      <Section id="arch-curve">
        <ArchCurveEditorCard
          mouthStyle={p.mouthStyle}
          dentalConfig={p.dentalConfig}
          activeArch={p.activeArch}
          setActiveArch={p.setActiveArch}
          onChangeDentalConfig={p.onChangeDentalConfig}
          onAlignUpperLowerSymmetry={p.handleAlignUpperLowerSymmetry}
        />
      </Section>

      <Section id="teeth-arch">
        <div className="space-y-3.5">
          <ToothArchHeader mouthStyle={p.mouthStyle} dentalConfig={p.dentalConfig} onChangeDentalConfig={p.onChangeDentalConfig} />
          <ArchSwitcherControls dentalConfig={p.dentalConfig} activeArch={p.activeArch} setActiveArch={p.setActiveArch}
            setSelectedIndex={p.setSelectedIndex} activeRow={p.activeRow} safeIndex={p.safeIndex}
            handleMoveTooth={p.handleMoveTooth} handleAddTooth={p.handleAddTooth} handleRemoveTooth={p.handleRemoveTooth}
            handleMirrorArchSymmetry={p.handleMirrorArchSymmetry}
            handleAlignUpperLowerSymmetry={p.handleAlignUpperLowerSymmetry} />
          <ToothRowStrip activeArch={p.activeArch} setSelectedIndex={p.setSelectedIndex} activeRow={p.activeRow} safeIndex={p.safeIndex} />
        </div>
      </Section>

      <Section id="tooth-inspector">
        <SelectedToothInspector mouthStyle={p.mouthStyle} activeArch={p.activeArch} activeRow={p.activeRow} safeIndex={p.safeIndex}
          selectedTooth={p.selectedTooth} updateSelectedTooth={p.updateSelectedTooth} handleSelectToothType={p.handleSelectToothType}
          handleMirrorToPair={p.handleMirrorToPair} handleApplyTypeToArch={p.handleApplyTypeToArch} />
      </Section>

      <Section id="enamel">
        <EnamelBalanceSection teethBalance={p.teethBalance} onChangeTeethBalance={p.onChangeTeethBalance}
          teethGap={p.teethGap} onChangeTeethGap={p.onChangeTeethGap}
          dentalConfig={p.dentalConfig} onChangeDentalConfig={p.onChangeDentalConfig} />
      </Section>

      <Section id="gums">
        <GumsCard dentalConfig={p.dentalConfig} onChangeDentalConfig={p.onChangeDentalConfig} />
      </Section>
    </div>
  );
};

