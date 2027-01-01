/**
 * 口齿与舌位调试台 composition root.
 * Reorganized from a single crowded vertical wall into:
 * - One shared sticky real digital-human mouth preview (desktop left column /
 *   mobile collapsible sticky top card — zero duplicate 60fps RAF loops)
 * - 4 focused workbench tabs:
 *   1. 口型与音素 (MouthStyle + VisemeTuning + QuickPresets + collapsible pose debugger)
 *   2. 音素库 (Custom per-language Phoneme & Tongue Library with live real-avatar preview)
 *   3. 牙齿 (Arch arrangement, per-tooth inspector & enamel balance)
 *   4. 外观与表情 (Cavity/Gums/Tongue + Tongue shape/motion + collapsible BigLaugh/O-Pucker/Skin)
 */
import React, { useEffect, useMemo, useState } from 'react';
import { ChevronDown, ChevronUp, Eye, Layers, Languages, Link2, Smile, SlidersHorizontal } from 'lucide-react';
import { DEFAULT_VISEME_TUNING_ENTRY } from '../../../core/anchorStorage';
import { resolveOralPaletteFast } from '../../../core/dentalConfig';
import { DEFAULT_EMOTION_MOUTH_POSE } from '../../../core/emotionMouthPresets';
import { ALL_EXPRESSION_OPTIONS } from '../../../core/options';
import { ORAL_VISEME_PRESETS } from '../../../core/oralPresets';
import type { AvatarExpression, VisemeEdgeAnchors } from '../../../core/types';
import { buildOralSchematic } from './schematic';
import { VF_STUDIO_CSS } from './studioCss';
import type { OralDebugStudioProps, OralWorkbenchTab } from './types';

import { useToothArchEditing } from './hooks/useToothArchEditing';
import { OralHeader } from './panels/OralHeader';
import { MouthStyleSelector } from './panels/MouthStyleSelector';
import { RealMouthPreview } from './panels/RealMouthPreview';
import { SchematicPreview } from './panels/SchematicPreview';
import { OralXrayPanel } from './panels/OralXrayPanel';
import { VisemePresetColumn } from './panels/VisemePresetColumn';
import { ToothArchHeader } from './panels/ToothArchHeader';
import { ArchSwitcherControls } from './panels/ArchSwitcherControls';
import { ToothRowStrip } from './panels/ToothRowStrip';
import { SelectedToothInspector } from './panels/SelectedToothInspector';
import { AppearanceHeader } from './panels/AppearanceHeader';
import { GumsCard } from './panels/GumsCard';
import { OralCavityCard } from './panels/OralCavityCard';
import { TongueCard } from './panels/TongueCard';
import { TongueShapeMotionPanel } from './panels/TongueShapeMotionPanel';
import { MouthPoseControls } from './panels/MouthPoseControls';
import { BigLaughCard } from './panels/BigLaughCard';
import { OPuckerCard } from './panels/OPuckerCard';
import { SpeechSkinCard } from './panels/SpeechSkinCard';
import { VisemeTuningPanel } from './panels/VisemeTuningPanel';
import {
  PhonemeLibraryPanel,
  type ActivePhonemeEdgeEditorState,
} from './panels/PhonemeLibraryPanel';
import { setPreviewPhonemeEdgeAnchors } from '../../../player/api/phonemeVisemes';
import { EnamelBalanceSection } from './panels/EnamelBalanceSection';
import { LipSyncShapeModal } from './panels/LipSyncShapeModal';
import { EmotionMouthShapePanel } from './panels/EmotionMouthShapePanel';

export const OralDebugStudio: React.FC<OralDebugStudioProps> = ({
  mouthStyle,
  onChangeMouthStyle,
  teethBalance,
  onChangeTeethBalance,
  teethGap,
  onChangeTeethGap,
  dentalConfig,
  onChangeDentalConfig,
  mouthExpressiveConfig,
  onChangeMouthExpressiveConfig,
  oralDebugActive,
  onToggleOralDebugActive,
  oralDebugAutoCycle,
  onToggleOralDebugAutoCycle,
  oralParams,
  onChangeOralParams,
  isLive,
  sourceCanvasRef,
  landmarks,
  onSpeakSampleText,
  portraitGeometry,
  buildCurrentLipSyncShape,
  onDownloadLipSyncShapeJson,
  onApplyLipSyncShape,
  onResetLipSyncShapeToDefault,
  avatarExpression,
  emotionOcularMap,
  onPreviewExpression,
  focusRequest,
  onOpenPhonemeAnchorFullscreen,
}) => {
  const canRealPreview = Boolean(sourceCanvasRef && landmarks);
  const [activeTab, setActiveTab] = useState<OralWorkbenchTab>(focusRequest?.tab ?? 'visemes');
  const [selectedEmotionExpr, setSelectedEmotionExpr] = useState<AvatarExpression>(
    focusRequest?.emotionId ?? (avatarExpression && avatarExpression !== 'neutral' ? avatarExpression : 'happy')
  );
  const [previewMode, setPreviewMode] = useState<'real' | 'schematic' | 'xray'>(
    canRealPreview ? 'real' : 'schematic'
  );
  const [mobilePreviewCollapsed, setMobilePreviewCollapsed] = useState(false);
  const [phonemePreviewLabel, setPhonemePreviewLabel] = useState<string | null>(null);
  const [phonemeEdgeState, setPhonemeEdgeState] = useState<ActivePhonemeEdgeEditorState | null>(null);
  const [showPoseDebugger, setShowPoseDebugger] = useState(false);
  const [showExpressionCards, setShowExpressionCards] = useState(false);
  const [shapeModalState, setShapeModalState] = useState<{
    open: boolean;
    tab: 'overview' | 'prompt' | 'import';
  }>({ open: false, tab: 'overview' });

  useEffect(() => {
    if (!focusRequest) return;
    setActiveTab(focusRequest.tab);
    if (canRealPreview && (focusRequest.tab === 'emotionMouth' || focusRequest.tab === 'visemes' || focusRequest.tab === 'phonemes')) {
      setPreviewMode('real');
    }
    if (focusRequest.emotionId) {
      setSelectedEmotionExpr(focusRequest.emotionId);
      if (focusRequest.tab === 'emotionMouth') {
        if (!isLive) {
          if (oralDebugAutoCycle) onToggleOralDebugAutoCycle(false);
          if (oralDebugActive) onToggleOralDebugActive(false);
        }
        onPreviewExpression?.(focusRequest.emotionId);
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusRequest?.nonce]);

  const {
    activeArch,
    setActiveArch,
    setSelectedIndex,
    selectedVisemeTune,
    setSelectedVisemeTune,
    activeRow,
    safeIndex,
    selectedTooth,
    updateSelectedTooth,
    handleSelectToothType,
    handleMoveTooth,
    handleAddTooth,
    handleRemoveTooth,
    handleMirrorToPair,
    handleApplyTypeToArch,
  } = useToothArchEditing({
    mouthStyle,
    dentalConfig,
    onChangeDentalConfig,
  });

  const oralPal = useMemo(() => resolveOralPaletteFast(dentalConfig), [dentalConfig]);

  // Only compute schematic SVG geometry when user actually switches to schematic mode
  const schematic = useMemo(
    () =>
      previewMode === 'schematic'
        ? buildOralSchematic({
            dentalConfig,
            mouthExpressiveConfig,
            mouthStyle,
            oralPal,
            oralParams,
            teethBalance,
            teethGap,
          })
        : null,
    [
      previewMode,
      dentalConfig,
      mouthExpressiveConfig,
      mouthStyle,
      oralPal,
      oralParams,
      teethBalance,
      teethGap,
    ]
  );

  const enamelHex = useMemo(() => {
    const b = Math.max(0.65, Math.min(1.25, dentalConfig.enamelBright ?? 1));
    const r = Math.min(255, Math.round(244 * b));
    const g = Math.min(255, Math.round(241 * b));
    const bl = Math.min(255, Math.round(234 * b));
    return `rgb(${r}, ${g}, ${bl})`;
  }, [dentalConfig.enamelBright]);

  const selectedVisemeEntry = useMemo(
    () => ({
      ...DEFAULT_VISEME_TUNING_ENTRY,
      ...(mouthExpressiveConfig.visemeTuning?.[selectedVisemeTune] ?? {}),
    }),
    [mouthExpressiveConfig.visemeTuning, selectedVisemeTune]
  );

  const selectedVisemeMeta = useMemo(
    () => ORAL_VISEME_PRESETS.find((p) => p.id === selectedVisemeTune),
    [selectedVisemeTune]
  );

  const handleChangeSelectedEdgeAnchors = (next: VisemeEdgeAnchors | undefined) => {
    onChangeMouthExpressiveConfig({
      ...mouthExpressiveConfig,
      visemeTuning: {
        ...(mouthExpressiveConfig.visemeTuning ?? {}),
        [selectedVisemeTune]: {
          ...selectedVisemeEntry,
          edgeAnchors: next,
        },
      },
    });
    if (!isLive) {
      if (!oralDebugActive) onToggleOralDebugActive(true);
      if (oralDebugAutoCycle) {
        onToggleOralDebugAutoCycle(false);
        if (selectedVisemeMeta) onChangeOralParams({ ...selectedVisemeMeta.pose });
      }
    }
  };

  const selectedEmotionMouthEntry = mouthExpressiveConfig.emotionMouthShapes?.[selectedEmotionExpr];
  const selectedEmotionMeta = useMemo(
    () => ALL_EXPRESSION_OPTIONS.find((o) => o.id === selectedEmotionExpr),
    [selectedEmotionExpr]
  );

  const handleChangeEmotionEdgeAnchors = (next: VisemeEdgeAnchors | undefined) => {
    const prevMap = mouthExpressiveConfig.emotionMouthShapes ?? {};
    const prevEntry = prevMap[selectedEmotionExpr];
    onChangeMouthExpressiveConfig({
      ...mouthExpressiveConfig,
      emotionMouthShapes: {
        ...prevMap,
        [selectedEmotionExpr]: {
          enabled: true,
          presetId: prevEntry?.presetId ?? 'custom',
          label: prevEntry?.label ?? '自定义锚点嘴型',
          pose: prevEntry?.pose ?? { ...DEFAULT_EMOTION_MOUTH_POSE },
          strength: prevEntry?.strength ?? 0.9,
          speechBlend: prevEntry?.speechBlend ?? 0.22,
          edgeAnchors: next,
        },
      },
    });
    if (!isLive) {
      if (oralDebugAutoCycle) onToggleOralDebugAutoCycle(false);
      if (oralDebugActive) onToggleOralDebugActive(false);
    }
    onPreviewExpression?.(selectedEmotionExpr);
  };

  const handleSwitchTab = (tab: OralWorkbenchTab) => {
    setActiveTab(tab);
    // Keep custom phoneme, viseme, and expression mouth editing focused on the real digital-human preview
    if ((tab === 'phonemes' || tab === 'visemes' || tab === 'emotionMouth') && canRealPreview) {
      setPreviewMode('real');
    }
    if (tab === 'emotionMouth') {
      if (!isLive) {
        if (oralDebugAutoCycle) onToggleOralDebugAutoCycle(false);
        if (oralDebugActive) onToggleOralDebugActive(false);
      }
      onPreviewExpression?.(selectedEmotionExpr);
    }
    if (tab !== 'phonemes') {
      setPhonemePreviewLabel(null);
      setPhonemeEdgeState(null);
      setPreviewPhonemeEdgeAnchors(null, false);
    }
  };

  const activePreviewLabel =
    activeTab === 'phonemes' && phonemePreviewLabel
      ? phonemePreviewLabel
      : activeTab === 'emotionMouth'
        ? `表情 · ${selectedEmotionMeta?.zh ?? selectedEmotionExpr}`
        : selectedVisemeMeta?.label ?? selectedVisemeTune.toUpperCase();

  const workbenchTabs: Array<{
    id: OralWorkbenchTab;
    label: string;
    icon: React.ReactNode;
  }> = [
    { id: 'visemes', label: '口型', icon: <SlidersHorizontal className="h-3.5 w-3.5" /> },
    { id: 'emotionMouth', label: '表情嘴型', icon: <Link2 className="h-3.5 w-3.5" /> },
    { id: 'phonemes', label: '音素库', icon: <Languages className="h-3.5 w-3.5" /> },
    { id: 'teeth', label: '牙齿', icon: <Layers className="h-3.5 w-3.5" /> },
    { id: 'appearance', label: '外观', icon: <Smile className="h-3.5 w-3.5" /> },
  ];

  const isVisemeEdgeInteractive = activeTab === 'visemes' && previewMode === 'real';
  const isEmotionEdgeInteractive = activeTab === 'emotionMouth' && previewMode === 'real';
  const isPhonemeEdgeInteractive =
    activeTab === 'phonemes' && previewMode === 'real' && Boolean(phonemeEdgeState);

  return (
    <div className="vf-studio vf-safe-b p-3 sm:p-4 space-y-3.5">
      <style>{VF_STUDIO_CSS}</style>

      {/* Top Header */}
      <OralHeader
        oralDebugActive={oralDebugActive}
        onToggleOralDebugActive={onToggleOralDebugActive}
        oralDebugAutoCycle={oralDebugAutoCycle}
        onToggleOralDebugAutoCycle={onToggleOralDebugAutoCycle}
        onChangeOralParams={onChangeOralParams}
        isLive={isLive}
        onDownloadLipSyncShapeJson={onDownloadLipSyncShapeJson}
        onOpenLipSyncShapeModal={
          buildCurrentLipSyncShape && onApplyLipSyncShape
            ? (tab) => setShapeModalState({ open: true, tab })
            : undefined
        }
      />

      {/* 5-Tab Workbench Switcher */}
      <div
        role="tablist"
        aria-label="口齿调试分区"
        className="grid grid-cols-5 gap-1 rounded-xl border border-slate-200 bg-slate-100/90 p-1"
      >
        {workbenchTabs.map((tab) => {
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              role="tab"
              type="button"
              aria-selected={active}
              onClick={() => handleSwitchTab(tab.id)}
              className={`inline-flex min-h-[38px] items-center justify-center gap-1 rounded-lg px-1.5 py-1.5 text-[11px] sm:text-xs font-medium transition-all cursor-pointer whitespace-nowrap ${
                active
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-white/60'
              }`}
            >
              <span className="hidden sm:inline-flex shrink-0">{tab.icon}</span>
              <span className="truncate">{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* Main Split: ONE shared sticky real digital-human preview + Active Tab Content */}
      <div className="grid min-w-0 gap-3.5 lg:grid-cols-[minmax(280px,330px)_minmax(0,1fr)] items-start [&>*]:min-w-0">
        {/* Shared Live Preview Column (sticky on both mobile & desktop) */}
        <div className="sticky top-0 z-20 lg:top-3 rounded-xl border border-slate-200/90 bg-white/95 backdrop-blur-xs p-2 shadow-sm lg:shadow-none lg:bg-transparent lg:border-0 lg:p-0 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <div className="inline-flex rounded-lg border border-slate-200 bg-slate-100/90 p-0.5 text-[11px]">
              <button
                type="button"
                disabled={!canRealPreview}
                onClick={() => setPreviewMode('real')}
                className={`rounded-md px-2 py-1 font-medium transition-colors cursor-pointer disabled:opacity-40 whitespace-nowrap ${
                  previewMode === 'real'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                真人预览
              </button>
              <button
                type="button"
                onClick={() => setPreviewMode('schematic')}
                className={`rounded-md px-2 py-1 font-medium transition-colors cursor-pointer whitespace-nowrap ${
                  previewMode === 'schematic'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                结构选牙
              </button>
              <button
                type="button"
                onClick={() => setPreviewMode('xray')}
                className={`rounded-md px-2 py-1 font-medium transition-colors cursor-pointer whitespace-nowrap ${
                  previewMode === 'xray'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                🩻 口腔透视
              </button>
            </div>

            <div className="flex items-center gap-1.5 min-w-0">
              {mobilePreviewCollapsed && (
                <span className="lg:hidden truncate rounded bg-indigo-50 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-indigo-700">
                  {activePreviewLabel}
                </span>
              )}
              <button
                type="button"
                onClick={() => setMobilePreviewCollapsed((v) => !v)}
                className="lg:hidden inline-flex items-center gap-0.5 rounded-lg border border-slate-200 bg-white px-2 py-1 text-[10.5px] font-medium text-slate-600 cursor-pointer whitespace-nowrap"
              >
                {mobilePreviewCollapsed ? (
                  <>
                    <Eye className="h-3 w-3" />
                    展开
                  </>
                ) : (
                  <>
                    <ChevronUp className="h-3 w-3" />
                    收起
                  </>
                )}
              </button>
            </div>
          </div>

          <div className={mobilePreviewCollapsed ? 'hidden lg:block' : 'block'}>
            {previewMode === 'xray' ? (
              <OralXrayPanel oralParams={oralParams} visemeLabel={activePreviewLabel} />
            ) : previewMode === 'real' && sourceCanvasRef && landmarks ? (
              <RealMouthPreview
                compact
                sourceCanvasRef={sourceCanvasRef}
                landmarks={landmarks}
                oralParams={oralParams}
                oralDebugActive={oralDebugActive}
                visemeLabel={activePreviewLabel}
                edgeAnchors={
                  isVisemeEdgeInteractive
                    ? selectedVisemeEntry.edgeAnchors
                    : isEmotionEdgeInteractive
                      ? selectedEmotionMouthEntry?.edgeAnchors
                      : isPhonemeEdgeInteractive
                        ? phonemeEdgeState?.edgeAnchors
                        : undefined
                }
                onChangeEdgeAnchors={
                  isVisemeEdgeInteractive
                    ? handleChangeSelectedEdgeAnchors
                    : isEmotionEdgeInteractive
                      ? handleChangeEmotionEdgeAnchors
                      : isPhonemeEdgeInteractive
                        ? phonemeEdgeState?.onChange
                        : undefined
                }
                onOpenFullscreen={
                  activeTab === 'phonemes' && onOpenPhonemeAnchorFullscreen
                    ? () => onOpenPhonemeAnchorFullscreen(phonemeEdgeState?.entryId)
                    : undefined
                }
              />
            ) : (
              schematic && (
                <SchematicPreview
                  dentalConfig={dentalConfig}
                  oralParams={oralParams}
                  activeArch={activeArch}
                  setActiveArch={setActiveArch}
                  setSelectedIndex={setSelectedIndex}
                  safeIndex={safeIndex}
                  oralPal={oralPal}
                  schematic={schematic}
                  enamelHex={enamelHex}
                />
              )
            )}
          </div>
        </div>

        {/* Active Tab Workspace */}
        <div className="min-w-0 space-y-3.5">
          {activeTab === 'visemes' && (
            <>
              <MouthStyleSelector
                mouthStyle={mouthStyle}
                onChangeMouthStyle={onChangeMouthStyle}
              />

              <VisemeTuningPanel
                mouthExpressiveConfig={mouthExpressiveConfig}
                onChangeMouthExpressiveConfig={onChangeMouthExpressiveConfig}
                oralDebugActive={oralDebugActive}
                onToggleOralDebugActive={onToggleOralDebugActive}
                oralDebugAutoCycle={oralDebugAutoCycle}
                onToggleOralDebugAutoCycle={onToggleOralDebugAutoCycle}
                oralParams={oralParams}
                onChangeOralParams={onChangeOralParams}
                selectedVisemeTune={selectedVisemeTune}
                setSelectedVisemeTune={setSelectedVisemeTune}
                isLive={isLive}
                onSpeakSampleText={onSpeakSampleText}
              />

              <VisemePresetColumn
                oralDebugActive={oralDebugActive}
                onToggleOralDebugActive={onToggleOralDebugActive}
                oralDebugAutoCycle={oralDebugAutoCycle}
                onToggleOralDebugAutoCycle={onToggleOralDebugAutoCycle}
                oralParams={oralParams}
                onChangeOralParams={onChangeOralParams}
                setSelectedVisemeTune={setSelectedVisemeTune}
              />

              {/* Collapsible Temporary Pose Debugger (decluttered by default) */}
              <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
                <button
                  type="button"
                  onClick={() => setShowPoseDebugger((v) => !v)}
                  className="flex w-full items-center justify-between gap-2 px-3.5 py-2.5 text-left hover:bg-slate-50 cursor-pointer"
                >
                  <div>
                    <span className="text-xs font-semibold text-slate-800">
                      临时姿态滑块（不保存）
                    </span>
                    <span className="ml-2 text-[10.5px] text-slate-400">
                      仅用于自由摆姿势测试
                    </span>
                  </div>
                  {showPoseDebugger ? (
                    <ChevronUp className="h-4 w-4 shrink-0 text-slate-400" />
                  ) : (
                    <ChevronDown className="h-4 w-4 shrink-0 text-slate-400" />
                  )}
                </button>
                {showPoseDebugger && (
                  <div className="border-t border-slate-100 p-3.5 space-y-3">
                    <MouthPoseControls
                      oralDebugActive={oralDebugActive}
                      onToggleOralDebugActive={onToggleOralDebugActive}
                      oralDebugAutoCycle={oralDebugAutoCycle}
                      onToggleOralDebugAutoCycle={onToggleOralDebugAutoCycle}
                      oralParams={oralParams}
                      onChangeOralParams={onChangeOralParams}
                    />
                  </div>
                )}
              </div>
            </>
          )}

          {activeTab === 'emotionMouth' && (
            <EmotionMouthShapePanel
              selectedExpr={selectedEmotionExpr}
              onSelectExpr={setSelectedEmotionExpr}
              emotionOcularMap={emotionOcularMap}
              mouthExpressiveConfig={mouthExpressiveConfig}
              onChangeMouthExpressiveConfig={onChangeMouthExpressiveConfig}
              oralDebugActive={oralDebugActive}
              onToggleOralDebugActive={onToggleOralDebugActive}
              oralDebugAutoCycle={oralDebugAutoCycle}
              onToggleOralDebugAutoCycle={onToggleOralDebugAutoCycle}
              isLive={isLive}
              onPreviewExpressionOnStage={onPreviewExpression}
            />
          )}

          {activeTab === 'phonemes' && (
            <PhonemeLibraryPanel
              oralDebugActive={oralDebugActive}
              onToggleOralDebugActive={onToggleOralDebugActive}
              oralDebugAutoCycle={oralDebugAutoCycle}
              onToggleOralDebugAutoCycle={onToggleOralDebugAutoCycle}
              onChangeOralParams={onChangeOralParams}
              isLive={isLive}
              onSpeakSampleText={onSpeakSampleText}
              onActivePhonemePreviewChange={setPhonemePreviewLabel}
              onActivePhonemeEdgeChange={setPhonemeEdgeState}
              onOpenFullscreenAnchorEditor={onOpenPhonemeAnchorFullscreen}
            />
          )}

          {activeTab === 'teeth' && (
            <div className="space-y-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-blue-100 bg-blue-50/50 px-3 py-2 text-[11px] text-blue-800">
                <span>提示：切换「结构选牙」可直接点击上下排单颗牙齿进行编辑</span>
                <button
                  type="button"
                  onClick={() =>
                    setPreviewMode((m) => (m === 'schematic' ? 'real' : 'schematic'))
                  }
                  className="shrink-0 rounded-md border border-blue-200 bg-white px-2.5 py-1 text-[10.5px] font-medium text-blue-700 hover:bg-blue-50 cursor-pointer"
                >
                  {previewMode === 'schematic' ? '切回真人预览' : '打开结构选牙'}
                </button>
              </div>

              <ToothArchHeader
                mouthStyle={mouthStyle}
                dentalConfig={dentalConfig}
                onChangeDentalConfig={onChangeDentalConfig}
              />

              <ArchSwitcherControls
                dentalConfig={dentalConfig}
                activeArch={activeArch}
                setActiveArch={setActiveArch}
                setSelectedIndex={setSelectedIndex}
                activeRow={activeRow}
                safeIndex={safeIndex}
                handleMoveTooth={handleMoveTooth}
                handleAddTooth={handleAddTooth}
                handleRemoveTooth={handleRemoveTooth}
              />

              <ToothRowStrip
                activeArch={activeArch}
                setSelectedIndex={setSelectedIndex}
                activeRow={activeRow}
                safeIndex={safeIndex}
              />

              <SelectedToothInspector
                mouthStyle={mouthStyle}
                activeArch={activeArch}
                activeRow={activeRow}
                safeIndex={safeIndex}
                selectedTooth={selectedTooth}
                updateSelectedTooth={updateSelectedTooth}
                handleSelectToothType={handleSelectToothType}
                handleMirrorToPair={handleMirrorToPair}
                handleApplyTypeToArch={handleApplyTypeToArch}
              />

              <EnamelBalanceSection
                teethBalance={teethBalance}
                onChangeTeethBalance={onChangeTeethBalance}
                teethGap={teethGap}
                onChangeTeethGap={onChangeTeethGap}
                dentalConfig={dentalConfig}
                onChangeDentalConfig={onChangeDentalConfig}
              />
            </div>
          )}

          {activeTab === 'appearance' && (
            <div className="space-y-3.5">
              <AppearanceHeader
                dentalConfig={dentalConfig}
                onChangeDentalConfig={onChangeDentalConfig}
              />

              <div className="grid min-w-0 grid-cols-1 xl:grid-cols-3 gap-3 [&>*]:min-w-0">
                <GumsCard
                  dentalConfig={dentalConfig}
                  onChangeDentalConfig={onChangeDentalConfig}
                />
                <OralCavityCard
                  dentalConfig={dentalConfig}
                  onChangeDentalConfig={onChangeDentalConfig}
                />
                <TongueCard
                  dentalConfig={dentalConfig}
                  onChangeDentalConfig={onChangeDentalConfig}
                />
              </div>

              <TongueShapeMotionPanel
                dentalConfig={dentalConfig}
                onChangeDentalConfig={onChangeDentalConfig}
              />

              {/* Collapsible Expressive Modifiers (Big Laugh / O-Pucker / Speech Skin) */}
              <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
                <button
                  type="button"
                  onClick={() => setShowExpressionCards((v) => !v)}
                  className="flex w-full items-center justify-between gap-2 px-3.5 py-2.5 text-left hover:bg-slate-50 cursor-pointer"
                >
                  <div>
                    <span className="text-xs font-semibold text-slate-800">
                      表达专项与唇周皮肤联动
                    </span>
                    <span className="ml-2 text-[10.5px] text-slate-400">
                      大笑、O 型嘟嘴、唇周牵动细节
                    </span>
                  </div>
                  {showExpressionCards ? (
                    <ChevronUp className="h-4 w-4 shrink-0 text-slate-400" />
                  ) : (
                    <ChevronDown className="h-4 w-4 shrink-0 text-slate-400" />
                  )}
                </button>
                {showExpressionCards && (
                  <div className="border-t border-slate-100 p-3.5 space-y-3.5">
                    <div className="grid min-w-0 grid-cols-1 xl:grid-cols-2 gap-3.5 [&>*]:min-w-0">
                      <BigLaughCard
                        mouthExpressiveConfig={mouthExpressiveConfig}
                        onChangeMouthExpressiveConfig={onChangeMouthExpressiveConfig}
                        onToggleOralDebugActive={onToggleOralDebugActive}
                        onToggleOralDebugAutoCycle={onToggleOralDebugAutoCycle}
                        onChangeOralParams={onChangeOralParams}
                        onPreviewExpression={onPreviewExpression}
                      />
                      <OPuckerCard
                        mouthExpressiveConfig={mouthExpressiveConfig}
                        onChangeMouthExpressiveConfig={onChangeMouthExpressiveConfig}
                        onToggleOralDebugActive={onToggleOralDebugActive}
                        onToggleOralDebugAutoCycle={onToggleOralDebugAutoCycle}
                        onChangeOralParams={onChangeOralParams}
                        onPreviewExpression={onPreviewExpression}
                      />
                    </div>
                    <SpeechSkinCard
                      mouthExpressiveConfig={mouthExpressiveConfig}
                      onChangeMouthExpressiveConfig={onChangeMouthExpressiveConfig}
                      onToggleOralDebugActive={onToggleOralDebugActive}
                      onToggleOralDebugAutoCycle={onToggleOralDebugAutoCycle}
                      onChangeOralParams={onChangeOralParams}
                      onPreviewExpression={onPreviewExpression}
                    />
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>

      {shapeModalState.open && buildCurrentLipSyncShape && onApplyLipSyncShape && (
        <LipSyncShapeModal
          isOpen={shapeModalState.open}
          initialTab={shapeModalState.tab}
          currentShape={buildCurrentLipSyncShape()}
          portraitGeometry={portraitGeometry}
          onClose={() => setShapeModalState((prev) => ({ ...prev, open: false }))}
          onDownloadShapeJson={() => onDownloadLipSyncShapeJson?.()}
          onApplyParsedShape={onApplyLipSyncShape}
          onResetToDefault={onResetLipSyncShapeToDefault}
        />
      )}
    </div>
  );
};
