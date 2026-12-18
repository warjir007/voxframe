/**
 * Oral debug studio composition root.
 *
 * Owns no panel markup: it wires the tooth-editing hook, the memoized
 * schematic geometry, and the section panels (./panels) together inside
 * the original section wrappers, so DOM structure, classes and
 * mobile-first behaviour are unchanged from the pre-split component.
 */
import React, { useMemo } from 'react';
import { resolveOralPaletteFast } from '../../../core/dentalConfig';
import { buildOralSchematic } from './schematic';
import { VF_STUDIO_CSS } from './studioCss';
import type { OralDebugStudioProps } from './types';

import { useToothArchEditing } from './hooks/useToothArchEditing';
import { OralHeader } from './panels/OralHeader';
import { MouthStyleSelector } from './panels/MouthStyleSelector';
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
import { VisemeTuningPanel } from './panels/VisemeTuningPanel';
import { EnamelBalanceSection } from './panels/EnamelBalanceSection';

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
}) => {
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
        />

        {/* Prominent Mouth Shape / Species Selector (Human, Cat :3, Muzzle, Bunny, Beak, Anime) */}
        <MouthStyleSelector
          mouthStyle={mouthStyle}
          onChangeMouthStyle={onChangeMouthStyle}
        />

        {/* Interactive Schematic Viewer */}
        <div className="grid gap-3 md:grid-cols-[1.05fr_1fr] items-start">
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

          {/* Right column: 12 Viseme Quick Presets */}
          <VisemePresetColumn
            oralDebugActive={oralDebugActive}
            onToggleOralDebugActive={onToggleOralDebugActive}
            oralDebugAutoCycle={oralDebugAutoCycle}
            onToggleOralDebugAutoCycle={onToggleOralDebugAutoCycle}
            oralParams={oralParams}
            onChangeOralParams={onChangeOralParams}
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

        {/* 3b. Per-Viseme Fine-Tuning (各音素口型微调) */}
        <VisemeTuningPanel
          mouthExpressiveConfig={mouthExpressiveConfig}
          onChangeMouthExpressiveConfig={onChangeMouthExpressiveConfig}
          oralDebugActive={oralDebugActive}
          onToggleOralDebugActive={onToggleOralDebugActive}
          oralDebugAutoCycle={oralDebugAutoCycle}
          onToggleOralDebugAutoCycle={onToggleOralDebugAutoCycle}
          onChangeOralParams={onChangeOralParams}
          selectedVisemeTune={selectedVisemeTune}
          setSelectedVisemeTune={setSelectedVisemeTune}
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
    </div>
  );
};
