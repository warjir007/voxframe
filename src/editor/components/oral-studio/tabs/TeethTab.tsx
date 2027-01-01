/** 牙齿页签：牙弓排列 + 单颗检查 + 牙釉平衡。 */
import React from 'react';
import type { OralStudioViewModel } from '../types';
import { Section } from '../shell/Section';
import type { OralPreviewMode } from '../catalog';
import { ToothArchHeader } from '../panels/ToothArchHeader';
import { ArchSwitcherControls } from '../panels/ArchSwitcherControls';
import { ToothRowStrip } from '../panels/ToothRowStrip';
import { SelectedToothInspector } from '../panels/SelectedToothInspector';
import { EnamelBalanceSection } from '../panels/EnamelBalanceSection';

export interface TeethTabProps extends Pick<OralStudioViewModel,
  'mouthStyle' | 'dentalConfig' | 'onChangeDentalConfig' | 'teethBalance' | 'onChangeTeethBalance' |
  'teethGap' | 'onChangeTeethGap' | 'activeArch' | 'setActiveArch' | 'setSelectedIndex' | 'activeRow' |
  'safeIndex' | 'selectedTooth' | 'updateSelectedTooth' | 'handleSelectToothType' | 'handleMoveTooth' |
  'handleAddTooth' | 'handleRemoveTooth' | 'handleMirrorToPair' | 'handleApplyTypeToArch'> {
  previewMode: OralPreviewMode;
  onToggleSchematicPreview: () => void;
}

export const TeethTab: React.FC<TeethTabProps> = (p) => (
  <div className="space-y-3.5">
    <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-blue-100 bg-blue-50/50 px-3 py-2 text-[11px] text-blue-800">
      <span>提示：切换「结构选牙」可直接点击上下排单颗牙齿进行编辑</span>
      <button type="button" onClick={p.onToggleSchematicPreview}
        className="shrink-0 rounded-md border border-blue-200 bg-white px-2.5 py-1 text-[10.5px] font-medium text-blue-700 hover:bg-blue-50 cursor-pointer">
        {p.previewMode === 'schematic' ? '切回真人预览' : '打开结构选牙'}
      </button>
    </div>
    <Section id="teeth-arch">
      <div className="space-y-3.5">
        <ToothArchHeader mouthStyle={p.mouthStyle} dentalConfig={p.dentalConfig} onChangeDentalConfig={p.onChangeDentalConfig} />
        <ArchSwitcherControls dentalConfig={p.dentalConfig} activeArch={p.activeArch} setActiveArch={p.setActiveArch}
          setSelectedIndex={p.setSelectedIndex} activeRow={p.activeRow} safeIndex={p.safeIndex}
          handleMoveTooth={p.handleMoveTooth} handleAddTooth={p.handleAddTooth} handleRemoveTooth={p.handleRemoveTooth} />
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
  </div>
);
