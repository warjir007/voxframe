/**
 * Oral debug studio composition root.
 *
 * Owns no panel markup: it wires the tooth-editing hook, the memoized
 * schematic geometry, and the section panels (./panels) together inside
 * the original section wrappers, so DOM structure, classes and
 * mobile-first behaviour are unchanged from the pre-split component.
 */
import React, { useMemo, useState } from 'react';
import { DEFAULT_VISEME_TUNING_ENTRY } from '../../../core/anchorStorage';
import { resolveOralPaletteFast } from '../../../core/dentalConfig';
import { ORAL_VISEME_PRESETS } from '../../../core/oralPresets';
import type { VisemeEdgeAnchors } from '../../../core/types';
import { buildOralSchematic } from './schematic';
import { VF_STUDIO_CSS } from './studioCss';
import type { OralDebugStudioProps } from './types';

import { useToothArchEditing } from './hooks/useToothArchEditing';
import { OralHeader } from './panels/OralHeader';
import { MouthStyleSelector } from './panels/MouthStyleSelector';
import { RealMouthPreview } from './panels/RealMouthPreview';
import { SchematicPreview } from './panels/SchematicPreview';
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
import { SensitivityControls } from './panels/SensitivityControls';
import { BigLaughCard } from './panels/BigLaughCard';
import { OPuckerCard } from './panels/OPuckerCard';
import { SpeechSkinCard } from './panels/SpeechSkinCard';
import { VisemeTuningPanel } from './panels/VisemeTuningPanel';
import { EnamelBalanceSection } from './panels/EnamelBalanceSection';
import { LipSyncShapeModal } from './panels/LipSyncShapeModal';

export const OralDebugStudio: React.FC<OralDebugStudioProps> = ({
  mouthStyle,
  onChangeMouthStyle,
  teethBalance,
  onChangeTeethBalance,
  teethGap,
  onChangeTeethGap,
  sensitivity,
  onChangeSensitivity,
  verticalSensitivity,
  onChangeVerticalSensitivity,
  horizontalSensitivity,
  onChangeHorizontalSensitivity,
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
}) => {
  const [previewMode, setPreviewMode] = useState<'real' | 'schematic'>(
    sourceCanvasRef && landmarks ? 'real' : 'schematic'
  );
  const [shapeModalState, setShapeModalState] = useState<{
    open: boolean;
    tab: 'overview' | 'prompt' | 'import';
  }>({ open: false, tab: 'overview' });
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

  // Precompute interactive schematic SVG geometry
  const schematic = useMemo(
    () =>
      buildOralSchematic({
        dentalConfig,
        mouthExpressiveConfig,
        mouthStyle,
        oralPal,
        oralParams,
        teethBalance,
        teethGap,
      }),
    [dentalConfig, mouthExpressiveConfig, mouthStyle, oralPal, oralParams, teethBalance, teethGap]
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


  return (
    <div className="vf-studio vf-safe-b divide-y divide-slate-100 p-3.5 sm:p-5 space-y-5">
      <style>{VF_STUDIO_CSS}</style>
      {/* 1. Live Stage Oral Debug Bar + Interactive SVG + Viseme Chips */}
      <div className="space-y-3">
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

        {/* Prominent Mouth Shape / Species Selector (Human, Cat :3, Muzzle, Bunny, Beak, Anime) */}
        <MouthStyleSelector
          mouthStyle={mouthStyle}
          onChangeMouthStyle={onChangeMouthStyle}
        />

        {/* Real Digital Human Mouth Preview (default) + Optional Tooth-Picker Schematic */}
        <div className="grid gap-3 md:grid-cols-[1.05fr_1fr] items-start">
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <div className="inline-flex rounded-lg border border-slate-200 bg-slate-100/80 p-0.5 text-[11px]">
                <button
                  type="button"
                  onClick={() => setPreviewMode('real')}
                  className={`rounded-md px-2.5 py-1 font-medium transition-colors cursor-pointer ${
                    previewMode === 'real'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  真人口型预览
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewMode('schematic')}
                  className={`rounded-md px-2.5 py-1 font-medium transition-colors cursor-pointer ${
                    previewMode === 'schematic'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  齿舌结构选牙
                </button>
              </div>
              {previewMode === 'schematic' && (
                <span className="text-[10.5px] text-slate-500">点击牙齿可逐颗微调</span>
              )}
            </div>

            {previewMode === 'real' && sourceCanvasRef && landmarks ? (
              <RealMouthPreview
                sourceCanvasRef={sourceCanvasRef}
                landmarks={landmarks}
                oralParams={oralParams}
                oralDebugActive={oralDebugActive}
                visemeLabel={selectedVisemeMeta?.label ?? selectedVisemeTune.toUpperCase()}
                edgeAnchors={selectedVisemeEntry.edgeAnchors}
                onChangeEdgeAnchors={handleChangeSelectedEdgeAnchors}
              />
            ) : (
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
            )}
          </div>

          {/* Right column: 12 Viseme Quick Presets */}
          <VisemePresetColumn
            oralDebugActive={oralDebugActive}
            onToggleOralDebugActive={onToggleOralDebugActive}
            oralDebugAutoCycle={oralDebugAutoCycle}
            onToggleOralDebugAutoCycle={onToggleOralDebugAutoCycle}
            oralParams={oralParams}
            onChangeOralParams={onChangeOralParams}
            setSelectedVisemeTune={setSelectedVisemeTune}
          />
        </div>
      </div>

      {/* 2. Per-Tooth Arch Arranger & Type Editor */}
      <div className="pt-5 space-y-4">
        <ToothArchHeader
          mouthStyle={mouthStyle}
          dentalConfig={dentalConfig}
          onChangeDentalConfig={onChangeDentalConfig}
        />

        {/* Arch Switcher + Row Controls */}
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

        {/* Clickable Tooth Row Strip */}
        <ToothRowStrip
          activeArch={activeArch}
          setSelectedIndex={setSelectedIndex}
          activeRow={activeRow}
          safeIndex={safeIndex}
        />

        {/* Selected Tooth Detailed Inspector */}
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
      </div>

      {/* 2.5 Oral Cavity, Gums & Tongue Color/Style Customization */}
      <div className="pt-5 space-y-3.5">
        <AppearanceHeader
          dentalConfig={dentalConfig}
          onChangeDentalConfig={onChangeDentalConfig}
        />

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-3">
          {/* Gums Card */}
          <GumsCard
            dentalConfig={dentalConfig}
            onChangeDentalConfig={onChangeDentalConfig}
          />

          {/* Oral Cavity Card */}
          <OralCavityCard
            dentalConfig={dentalConfig}
            onChangeDentalConfig={onChangeDentalConfig}
          />

          {/* Tongue Card */}
          <TongueCard
            dentalConfig={dentalConfig}
            onChangeDentalConfig={onChangeDentalConfig}
          />
        </div>

        {/* Dedicated Tongue Size, Shape & Phoneme-Coupled Motion Config */}
        <TongueShapeMotionPanel
          dentalConfig={dentalConfig}
          onChangeDentalConfig={onChangeDentalConfig}
        />
      </div>

      {/* 3. Mouth Pose & 3-Part Tongue Articulation Debugger */}
      <div className="pt-5 space-y-4">
        <MouthPoseControls
          oralDebugActive={oralDebugActive}
          onToggleOralDebugActive={onToggleOralDebugActive}
          oralDebugAutoCycle={oralDebugAutoCycle}
          onToggleOralDebugAutoCycle={onToggleOralDebugAutoCycle}
          oralParams={oralParams}
          onChangeOralParams={onChangeOralParams}
        />

        {/* Directional Lip-Sync Sensitivity Controls */}
        <SensitivityControls
          sensitivity={sensitivity}
          onChangeSensitivity={onChangeSensitivity}
          verticalSensitivity={verticalSensitivity}
          onChangeVerticalSensitivity={onChangeVerticalSensitivity}
          horizontalSensitivity={horizontalSensitivity}
          onChangeHorizontalSensitivity={onChangeHorizontalSensitivity}
        />
      </div>

      {/* 3.5 Big Laugh & O-Pucker Expressive Mouth Config */}
      <div className="pt-5 space-y-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-xs font-semibold text-slate-900">
              大笑与 O 型嘟嘴专项配置（Big Laugh &amp; O-Pucker Config）
            </h3>
            <p className="text-[11px] text-slate-500">
              强化大笑时的横向拉伸、上扬嘴角、上排亮齿与提肌笑纹，以及 O 型嘟嘴时的紧缩圆孔、唇缘前凸高光与牙齿内隐
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {/* Big Laugh Card */}
          <BigLaughCard
            mouthExpressiveConfig={mouthExpressiveConfig}
            onChangeMouthExpressiveConfig={onChangeMouthExpressiveConfig}
            onToggleOralDebugActive={onToggleOralDebugActive}
            onToggleOralDebugAutoCycle={onToggleOralDebugAutoCycle}
            onChangeOralParams={onChangeOralParams}
          />

          {/* O-Pucker Card */}
          <OPuckerCard
            mouthExpressiveConfig={mouthExpressiveConfig}
            onChangeMouthExpressiveConfig={onChangeMouthExpressiveConfig}
            onToggleOralDebugActive={onToggleOralDebugActive}
            onToggleOralDebugAutoCycle={onToggleOralDebugAutoCycle}
            onChangeOralParams={onChangeOralParams}
          />
        </div>

        {/* Speech-driven lip-corner / cheek linkage + opt-in micro-creases */}
        <SpeechSkinCard
          mouthExpressiveConfig={mouthExpressiveConfig}
          onChangeMouthExpressiveConfig={onChangeMouthExpressiveConfig}
        />

        {/* 3b. Per-Viseme Fine-Tuning (各音素口型微调) */}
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
          sourceCanvasRef={sourceCanvasRef}
          landmarks={landmarks}
          onSpeakSampleText={onSpeakSampleText}
        />
      </div>

      {/* 4. Global Oral Rig & Enamel Mechanics */}
      <EnamelBalanceSection
        teethBalance={teethBalance}
        onChangeTeethBalance={onChangeTeethBalance}
        teethGap={teethGap}
        onChangeTeethGap={onChangeTeethGap}
        dentalConfig={dentalConfig}
        onChangeDentalConfig={onChangeDentalConfig}
      />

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
