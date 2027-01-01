/**
 * 口齿与舌位调试台 composition root（只做组装，不持有业务状态）：
 * - 状态层 hooks/useOralStudioState（页签/预览/折叠/锚点编辑）
 * - 目录层 catalog.ts（分区登记/中文搜索/快捷入口单一数据源）
 * - 壳层 shell/WorkbenchNav（粘性导航+搜索）+ shell/PreviewColumn（共享粘性预览）
 * - 页签层 tabs/{Viseme,Teeth,Appearance}Tab + 表情嘴型/音素库面板
 * 配置值与持久化格式不变；每个参数仍只有一个入口。
 */
import React from 'react';
import { VF_STUDIO_CSS } from './studioCss';
import type { OralDebugStudioProps } from './types';
import { oralSectionDomId } from './catalog';
import { useOralStudioState } from './hooks/useOralStudioState';
import { WorkbenchNav } from './shell/WorkbenchNav';
import { PreviewColumn } from './shell/PreviewColumn';
import { VisemeTab } from './tabs/VisemeTab';
import { TeethTab } from './tabs/TeethTab';
import { TongueTab } from './tabs/TongueTab';
import { AppearanceTab } from './tabs/AppearanceTab';
import { OralHeader } from './panels/OralHeader';
import { PhonemeLibraryPanel } from './panels/PhonemeLibraryPanel';
import { EmotionMouthShapePanel } from './panels/EmotionMouthShapePanel';
import { LipSyncShapeModal } from './panels/LipSyncShapeModal';

export const OralDebugStudio: React.FC<OralDebugStudioProps> = (props) => {
  const s = useOralStudioState(props);
  const {
    mouthStyle, onChangeMouthStyle, teethBalance, onChangeTeethBalance, teethGap, onChangeTeethGap,
    dentalConfig, onChangeDentalConfig, mouthExpressiveConfig, onChangeMouthExpressiveConfig,
    oralDebugActive, onToggleOralDebugActive, oralDebugAutoCycle, onToggleOralDebugAutoCycle,
    oralParams, onChangeOralParams, isLive, sourceCanvasRef, landmarks, onSpeakSampleText,
    portraitGeometry, buildCurrentLipSyncShape, onDownloadLipSyncShapeJson, onApplyLipSyncShape,
    onResetLipSyncShapeToDefault, emotionOcularMap, onPreviewExpression, onOpenPhonemeAnchorFullscreen,
  } = props;
  const debugToggles = { oralDebugActive, onToggleOralDebugActive, oralDebugAutoCycle, onToggleOralDebugAutoCycle };

  const edgeAnchors = s.activeTab === 'visemes' && s.previewMode === 'real'
    ? s.selectedVisemeEntry.edgeAnchors
    : s.activeTab === 'emotionMouth' && s.previewMode === 'real'
      ? s.selectedEmotionMouthEntry?.edgeAnchors
      : s.activeTab === 'phonemes' && s.previewMode === 'real' && s.phonemeEdgeState
        ? s.phonemeEdgeState.edgeAnchors : undefined;
  const onChangeEdgeAnchors = s.activeTab === 'visemes' && s.previewMode === 'real'
    ? s.handleChangeSelectedEdgeAnchors
    : s.activeTab === 'emotionMouth' && s.previewMode === 'real'
      ? s.handleChangeEmotionEdgeAnchors
      : s.activeTab === 'phonemes' && s.previewMode === 'real' && s.phonemeEdgeState
        ? s.phonemeEdgeState.onChange : undefined;

  return (
    <div className="vf-studio vf-safe-b p-3 sm:p-4 space-y-3">
      <style>{VF_STUDIO_CSS}</style>
      <OralHeader {...debugToggles} onChangeOralParams={onChangeOralParams} isLive={isLive}
        onDownloadLipSyncShapeJson={onDownloadLipSyncShapeJson}
        onOpenLipSyncShapeModal={buildCurrentLipSyncShape && onApplyLipSyncShape
          ? (tab) => s.setShapeModalState({ open: true, tab }) : undefined}
        isTeethTabActive={s.activeTab === 'teeth'}
        onOpenTeethStudio={() => s.handleSwitchTab('teeth')}
        isTongueTabActive={s.activeTab === 'tongue'}
        onOpenTongueStudio={() => s.handleSwitchTab('tongue')} />

      <WorkbenchNav activeTab={s.activeTab} onSwitchTab={s.handleSwitchTab} onJumpToSection={s.jumpToSection} />

      <div className="grid min-w-0 gap-3.5 lg:grid-cols-[minmax(280px,330px)_minmax(0,1fr)] items-start [&>*]:min-w-0">
        <PreviewColumn
          dentalConfig={dentalConfig} oralParams={oralParams} oralDebugActive={oralDebugActive}
          sourceCanvasRef={sourceCanvasRef} landmarks={landmarks}
          activeArch={s.tooth.activeArch} setActiveArch={s.tooth.setActiveArch}
          setSelectedIndex={s.tooth.setSelectedIndex} safeIndex={s.tooth.safeIndex}
          oralPal={s.oralPal} enamelHex={s.enamelHex} schematic={s.schematic}
          previewMode={s.previewMode} onChangePreviewMode={s.setPreviewMode}
          canRealPreview={s.canRealPreview} collapsed={s.mobilePreviewCollapsed}
          onToggleCollapsed={() => s.setMobilePreviewCollapsed((v) => !v)}
          activePreviewLabel={s.activePreviewLabel}
          edgeAnchors={edgeAnchors} onChangeEdgeAnchors={onChangeEdgeAnchors}
          onOpenFullscreen={s.activeTab === 'phonemes' && onOpenPhonemeAnchorFullscreen
            ? () => onOpenPhonemeAnchorFullscreen(s.phonemeEdgeState?.entryId) : undefined} />

        <div className="min-w-0 space-y-3.5">
          {s.activeTab === 'visemes' && (
            <VisemeTab {...debugToggles} mouthStyle={mouthStyle} onChangeMouthStyle={onChangeMouthStyle}
              mouthExpressiveConfig={mouthExpressiveConfig} onChangeMouthExpressiveConfig={onChangeMouthExpressiveConfig}
              oralParams={oralParams} onChangeOralParams={onChangeOralParams}
              selectedVisemeTune={s.selectedVisemeTune} setSelectedVisemeTune={s.setSelectedVisemeTune}
              isLive={isLive} onSpeakSampleText={onSpeakSampleText}
              showPoseDebugger={s.showPoseDebugger} onTogglePoseDebugger={() => s.setShowPoseDebugger((v) => !v)} />
          )}
          {s.activeTab === 'emotionMouth' && (
            <div id={oralSectionDomId('emotion-mouth')} className="scroll-mt-[150px]">
              <EmotionMouthShapePanel {...debugToggles} selectedExpr={s.selectedEmotionExpr}
                onSelectExpr={s.setSelectedEmotionExpr} emotionOcularMap={emotionOcularMap}
                mouthExpressiveConfig={mouthExpressiveConfig} onChangeMouthExpressiveConfig={onChangeMouthExpressiveConfig}
                isLive={isLive} onPreviewExpressionOnStage={onPreviewExpression} />
            </div>
          )}
          {s.activeTab === 'phonemes' && (
            <div id={oralSectionDomId('phoneme-library')} className="scroll-mt-[150px]">
              <PhonemeLibraryPanel {...debugToggles} onChangeOralParams={onChangeOralParams} isLive={isLive}
                onSpeakSampleText={onSpeakSampleText} onActivePhonemePreviewChange={s.setPhonemePreviewLabel}
                onActivePhonemeEdgeChange={s.setPhonemeEdgeState}
                onOpenFullscreenAnchorEditor={onOpenPhonemeAnchorFullscreen} />
            </div>
          )}
          {s.activeTab === 'teeth' && (
            <TeethTab {...debugToggles} mouthStyle={mouthStyle} dentalConfig={dentalConfig} onChangeDentalConfig={onChangeDentalConfig}
              teethBalance={teethBalance} onChangeTeethBalance={onChangeTeethBalance}
              teethGap={teethGap} onChangeTeethGap={onChangeTeethGap}
              onChangeOralParams={onChangeOralParams}
              activeArch={s.tooth.activeArch} setActiveArch={s.tooth.setActiveArch}
              setSelectedIndex={s.tooth.setSelectedIndex} activeRow={s.tooth.activeRow} safeIndex={s.tooth.safeIndex}
              selectedTooth={s.tooth.selectedTooth} updateSelectedTooth={s.tooth.updateSelectedTooth}
              handleSelectToothType={s.tooth.handleSelectToothType} handleMoveTooth={s.tooth.handleMoveTooth}
              handleAddTooth={s.tooth.handleAddTooth} handleRemoveTooth={s.tooth.handleRemoveTooth}
              handleMirrorToPair={s.tooth.handleMirrorToPair} handleApplyTypeToArch={s.tooth.handleApplyTypeToArch}
              handleMirrorArchSymmetry={s.tooth.handleMirrorArchSymmetry}
              handleAlignUpperLowerSymmetry={s.tooth.handleAlignUpperLowerSymmetry}
              previewMode={s.previewMode}
              onToggleSchematicPreview={() => s.setPreviewMode((m) => (m === 'schematic' ? 'real' : 'schematic'))}
              onChangePreviewMode={s.setPreviewMode}
              onOpenTongue={() => s.handleSwitchTab('tongue')}
              onOpenAppearance={() => s.handleSwitchTab('appearance')} />
          )}
          {s.activeTab === 'tongue' && (
            <TongueTab
              {...debugToggles}
              dentalConfig={dentalConfig}
              onChangeDentalConfig={onChangeDentalConfig}
              oralParams={oralParams}
              onChangeOralParams={onChangeOralParams}
              previewMode={s.previewMode}
              onChangePreviewMode={s.setPreviewMode}
              onOpenTeeth={() => s.handleSwitchTab('teeth')}
              onOpenAppearance={() => s.handleSwitchTab('appearance')}
            />
          )}
          {s.activeTab === 'appearance' && (
            <AppearanceTab dentalConfig={dentalConfig} onChangeDentalConfig={onChangeDentalConfig}
              mouthExpressiveConfig={mouthExpressiveConfig} onChangeMouthExpressiveConfig={onChangeMouthExpressiveConfig}
              onToggleOralDebugActive={onToggleOralDebugActive} onToggleOralDebugAutoCycle={onToggleOralDebugAutoCycle}
              onChangeOralParams={onChangeOralParams} onPreviewExpression={onPreviewExpression}
              showExpressionCards={s.showExpressionCards}
              onToggleExpressionCards={() => s.setShowExpressionCards((v) => !v)}
              onOpenTeethStudio={() => s.handleSwitchTab('teeth')}
              onOpenTongueStudio={() => s.handleSwitchTab('tongue')} />
          )}
        </div>
      </div>

      {s.shapeModalState.open && buildCurrentLipSyncShape && onApplyLipSyncShape && (
        <LipSyncShapeModal isOpen={s.shapeModalState.open} initialTab={s.shapeModalState.tab}
          currentShape={buildCurrentLipSyncShape()} portraitGeometry={portraitGeometry}
          onClose={() => s.setShapeModalState((prev) => ({ ...prev, open: false }))}
          onDownloadShapeJson={() => onDownloadLipSyncShapeJson?.()}
          onApplyParsedShape={onApplyLipSyncShape} onResetToDefault={onResetLipSyncShapeToDefault} />
      )}
    </div>
  );
};
