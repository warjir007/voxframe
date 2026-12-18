/** Props contract and shared view-model for the oral debug studio. */
import React from 'react';
import type { OralDebugPoseParams } from '../../../core/oralPresets';
import type { DentalArchConfig, FaceLandmarks, MouthExpressiveConfig, MouthStyle, ToothSpec, ToothType, VisemeTuningId } from '../../../core/types';
import type { LipSyncShapeJson, ParseLipSyncShapeResult, PortraitCropGeometry } from '../../lib/avatarProfile';
import type { OralSchematic, OralPalette } from './schematic';

export interface OralDebugStudioProps {
  mouthStyle: MouthStyle;
  onChangeMouthStyle: (style: MouthStyle) => void;
  teethBalance: number;
  onChangeTeethBalance: (val: number) => void;
  teethGap: number;
  onChangeTeethGap: (val: number) => void;
  sensitivity: number;
  onChangeSensitivity: (val: number) => void;
  verticalSensitivity: number;
  onChangeVerticalSensitivity: (val: number) => void;
  horizontalSensitivity: number;
  onChangeHorizontalSensitivity: (val: number) => void;
  mouthResponse: number;
  onChangeMouthResponse: (val: number) => void;
  mouthDamping: number;
  onChangeMouthDamping: (val: number) => void;
  smoothing: number;
  onChangeSmoothing: (val: number) => void;
  dentalConfig: DentalArchConfig;
  onChangeDentalConfig: (next: DentalArchConfig) => void;
  mouthExpressiveConfig: MouthExpressiveConfig;
  onChangeMouthExpressiveConfig: (next: MouthExpressiveConfig) => void;
  oralDebugActive: boolean;
  onToggleOralDebugActive: (active: boolean) => void;
  oralDebugAutoCycle: boolean;
  onToggleOralDebugAutoCycle: (auto: boolean) => void;
  oralParams: OralDebugPoseParams;
  onChangeOralParams: (next: OralDebugPoseParams) => void;
  isLive: boolean;
  sourceCanvasRef?: { current: HTMLCanvasElement | null };
  landmarks?: FaceLandmarks;
  onSpeakSampleText?: (text: string) => void;
  portraitGeometry?: PortraitCropGeometry | null;
  buildCurrentLipSyncShape?: () => LipSyncShapeJson;
  onDownloadLipSyncShapeJson?: () => void;
  onApplyLipSyncShape?: (res: Extract<ParseLipSyncShapeResult, { ok: true }>) => void;
  onResetLipSyncShapeToDefault?: () => void;
}

/**
 * Every value the studio composition can hand to a panel or hook.
 * Panels/hooks declare `Pick<OralStudioViewModel, ...>` so each one
 * depends only on the slice it actually renders/uses.
 */
export interface OralStudioViewModel {
  mouthStyle: OralDebugStudioProps['mouthStyle'];
  onChangeMouthStyle: OralDebugStudioProps['onChangeMouthStyle'];
  teethBalance: OralDebugStudioProps['teethBalance'];
  onChangeTeethBalance: OralDebugStudioProps['onChangeTeethBalance'];
  teethGap: OralDebugStudioProps['teethGap'];
  onChangeTeethGap: OralDebugStudioProps['onChangeTeethGap'];
  sensitivity: OralDebugStudioProps['sensitivity'];
  onChangeSensitivity: OralDebugStudioProps['onChangeSensitivity'];
  verticalSensitivity: OralDebugStudioProps['verticalSensitivity'];
  onChangeVerticalSensitivity: OralDebugStudioProps['onChangeVerticalSensitivity'];
  horizontalSensitivity: OralDebugStudioProps['horizontalSensitivity'];
  onChangeHorizontalSensitivity: OralDebugStudioProps['onChangeHorizontalSensitivity'];
  dentalConfig: OralDebugStudioProps['dentalConfig'];
  onChangeDentalConfig: OralDebugStudioProps['onChangeDentalConfig'];
  mouthExpressiveConfig: OralDebugStudioProps['mouthExpressiveConfig'];
  onChangeMouthExpressiveConfig: OralDebugStudioProps['onChangeMouthExpressiveConfig'];
  oralDebugActive: OralDebugStudioProps['oralDebugActive'];
  onToggleOralDebugActive: OralDebugStudioProps['onToggleOralDebugActive'];
  oralDebugAutoCycle: OralDebugStudioProps['oralDebugAutoCycle'];
  onToggleOralDebugAutoCycle: OralDebugStudioProps['onToggleOralDebugAutoCycle'];
  oralParams: OralDebugStudioProps['oralParams'];
  onChangeOralParams: OralDebugStudioProps['onChangeOralParams'];
  isLive: OralDebugStudioProps['isLive'];
  sourceCanvasRef?: OralDebugStudioProps['sourceCanvasRef'];
  landmarks?: OralDebugStudioProps['landmarks'];
  onSpeakSampleText?: OralDebugStudioProps['onSpeakSampleText'];
  onDownloadLipSyncShapeJson?: OralDebugStudioProps['onDownloadLipSyncShapeJson'];
  onOpenLipSyncShapeModal?: (tab: 'overview' | 'prompt' | 'import') => void;
  activeArch: 'upper' | 'lower';
  setActiveArch: React.Dispatch<React.SetStateAction<'upper' | 'lower'>>;
  selectedIndex: number;
  setSelectedIndex: React.Dispatch<React.SetStateAction<number>>;
  selectedVisemeTune: VisemeTuningId;
  setSelectedVisemeTune: React.Dispatch<React.SetStateAction<VisemeTuningId>>;
  activeRow: ToothSpec[];
  safeIndex: number;
  selectedTooth: ToothSpec | undefined;
  updateRow: (arch: 'upper' | 'lower', nextRow: ToothSpec[]) => void;
  updateSelectedTooth: (updater: (t: ToothSpec) => ToothSpec) => void;
  handleSelectToothType: (type: ToothType) => void;
  handleMoveTooth: (dir: -1 | 1) => void;
  handleAddTooth: () => void;
  handleRemoveTooth: () => void;
  handleMirrorToPair: () => void;
  handleApplyTypeToArch: () => void;
  oralPal: OralPalette;
  schematic: OralSchematic;
  enamelHex: string;
}
