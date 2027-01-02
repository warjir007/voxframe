import React, { useCallback, useMemo, useRef, useState } from 'react';
import {
  Glasses,
  Play,
  Save,
} from 'lucide-react';
import {
  getCoincidentLipPairsSummary,
  resolveFullLandmarks,
} from '../../../core/anchorStorage';
import { type OralDebugPoseParams } from '../../../core/oralPresets';
import { ANCHOR_META, type AnchorOrganTab } from '../../lib/anchorTransforms';
import type {
  BodyRigState,
  DentalArchConfig,
  EyebrowConfig,
  EyebrowStylePreset,
  EyeCustomConfig,
  EyePerspectiveOcclusion,
  FaceLandmarks,
  HeadSphereConfig,
  MouthExpressiveConfig,
  Point2D,
  ThroatMotionConfig,
  VisemeTuningId,
} from '../../../core/types';
export interface AnchorEditorPanelProps {
  landmarks: FaceLandmarks;
  anchorOrganTab: AnchorOrganTab;
  onSelectOrganTab: (tab: AnchorOrganTab) => void;
  anchorNudgeTarget: 'mouth' | 'eyes' | 'leftEye' | 'rightEye' | 'glasses';
  onChangeNudgeTarget: (target: 'mouth' | 'eyes' | 'leftEye' | 'rightEye' | 'glasses') => void;
  selectedAnchorKey: string | null;
  onSelectAnchorKey: (key: string | null) => void;
  nudgeStep: 0.5 | 1 | 3 | 5 | 7;
  onCycleNudgeStep?: () => void;
  onSetNudgeStep: (step: 0.5 | 1 | 3 | 5 | 7) => void;
  onNudgeSelected: (dx: number, dy: number) => void;
  onRotateSelected: (deltaDeg: number) => void;
  onFocusActiveTarget: (overrideTarget?: string | null) => void;
  onFocusMouthZoom: () => void;
  onFocusEyesZoom: () => void;
  onFocusBrowsZoom: () => void;
  autoFocusAnchor: boolean;
  onToggleAutoFocus: () => void;
  fadeMode: 'off' | 'subject' | 'anchors';
  onSetFadeMode: (mode: 'off' | 'subject' | 'anchors') => void;
  protagonistOpacity: number;
  onChangeProtagonistOpacity: (v: number) => void;
  anchorFadeOpacity: number;
  onChangeAnchorFadeOpacity: (v: number) => void;
  fadeEyes: boolean;
  onToggleFadeEyes: () => void;
  fadeMouth: boolean;
  onToggleFadeMouth: () => void;
  anchorAutoFade: boolean;
  onToggleAnchorAutoFade: () => void;
  anchorAutoFadeDelayMs: number;
  onSetAnchorAutoFadeDelayMs: (ms: number) => void;
  anchorPreviewHold: boolean;
  onSetAnchorPreviewHold: (active: boolean) => void;
  // Mouth
  syncJawWithMouth: boolean;
  onToggleSyncJawWithMouth: () => void;
  onScaleMouth: (factor: number) => void;
  showDetailedLipAnchors: boolean;
  onToggleDetailedLipAnchors: () => void;
  insertLipPointMode: boolean;
  onToggleInsertLipPointMode: () => void;
  onAddLipAnchorPair: () => void;
  onRemoveLipAnchorPair: () => void;
  onAlignLipSingleLine: () => void;
  onSeparateCoincidentLips: () => void;
  onAddSingleLipAnchor?: (side: 'upper' | 'lower') => void;
  onAddPresetOuterLipAnchors?: (count: 2 | 4 | 6) => void;
  onResetOuterLipContour?: () => void;
  onToggleMouthPerspective: () => void;
  onUpdateMouthPerspective: (patch: Partial<NonNullable<FaceLandmarks['mouthPerspective']>>) => void;
  onAutoEstimateMouthPerspective: () => void;
  showVisemeTuneInEditor: boolean;
  onToggleVisemeTuneInEditor: () => void;
  mouthEdgeEditMode?: 'off' | 'phoneme' | 'viseme';
  onSetMouthEdgeEditMode?: (mode: 'off' | 'phoneme' | 'viseme') => void;
  onPushUndoSnapshot?: () => void;
  onSpeakPhonemeTestText?: (text: string) => void;
  onStopPhonemeTestAudio?: () => void;
  selectedVisemeInEditor: VisemeTuningId;
  onSelectVisemeInEditor: (vid: VisemeTuningId) => void;
  mouthExpressiveConfig: MouthExpressiveConfig;
  onUpdateMouthExpressiveConfig: React.Dispatch<React.SetStateAction<MouthExpressiveConfig>>;
  oralDebugActive: boolean;
  onSetOralDebugActive: (v: boolean) => void;
  onSetOralDebugAutoCycle: (v: boolean) => void;
  onSetOralDebugParams: (pose: OralDebugPoseParams) => void;
  dentalConfig?: DentalArchConfig;
  onUpdateDentalConfig?: (updater: (prev: DentalArchConfig) => DentalArchConfig) => void;
  onUpdateThroatConfig?: (patch: Partial<ThroatMotionConfig>, reset?: boolean) => void;
  // Eyes + Fine contour + Sclera
  syncBrowWithEyes: boolean;
  onToggleSyncBrowWithEyes: () => void;
  onScaleEyes: (factor: number) => void;
  onScaleIris: (factor: number) => void;
  onSetIrisScale: (nextScale: number, side?: 'both' | 'left' | 'right') => void;
  onSetEyeRadius?: (nextRadiusNorm: number, side?: 'both' | 'left' | 'right') => void;
  showEyeRigAnchors: boolean;
  onToggleEyeRigAnchors: () => void;
  placingEyeStep: 'idle' | 'left' | 'right';
  onStartPlaceEyes: () => void;
  onStartPlaceLeftEye: () => void;
  onStartPlaceRightEye: () => void;
  showFineEyeContour: boolean;
  onToggleFineEyeContour: () => void;
  insertEyePointMode: boolean;
  onToggleInsertEyePointMode: () => void;
  insertHiddenLidPointMode?: boolean;
  onToggleInsertHiddenLidPointMode?: () => void;
  onAddEyeContourAnchor: (side: 'left' | 'right') => void;
  onRemoveEyeContourAnchor: (side: 'left' | 'right') => void;
  onAddHiddenLidAnchor?: (side: 'left' | 'right') => void;
  onRemoveHiddenLidAnchor?: (side: 'left' | 'right') => void;
  previewBlinkHold?: boolean;
  onHoldPreviewBlink?: (active: boolean) => void;
  onResetEyeFineContour: (side: 'left' | 'right' | 'both') => void;
  onUpdateEyeCustomConfig: (
    updater: (prev: EyeCustomConfig) => EyeCustomConfig,
    side?: 'both' | 'left' | 'right'
  ) => void;
  onToggleSyncBothEyes: (nextSync: boolean, sourceSide?: 'left' | 'right') => void;
  showOcclusionInEditor: boolean;
  onToggleOcclusionInEditor: () => void;
  occlusionEditSide: 'left' | 'right';
  onChangeOcclusionEditSide: (side: 'left' | 'right') => void;
  onUpdateEyePerspectiveOcclusion: (
    side: 'left' | 'right',
    patch: Partial<EyePerspectiveOcclusion>
  ) => void;
  onAutoAdaptEyeOcclusionFromPerspective: () => void;
  // Eyebrows
  eyebrowRaise: number;
  onChangeEyebrowRaise: (next: number) => void;
  onApplyEyebrowPreset: (preset: EyebrowStylePreset) => void;
  onUpdateEyebrowConfig?: (patch: Partial<EyebrowConfig>) => void;
  onAutoDetectBrowsMediaPipe?: () => Promise<void> | void;
  mediaPipeBrowFitting?: boolean;
  mediaPipeBrowStatus?: string | null;
  showFineBrowContour: boolean;
  onToggleFineBrowContour: () => void;
  insertBrowPointMode: boolean;
  onToggleInsertBrowPointMode: () => void;
  onAddBrowContourAnchor: (side: 'left' | 'right') => void;
  onRemoveBrowContourAnchor: (side: 'left' | 'right') => void;
  // Glasses
  glassesSymmetric: boolean;
  onToggleGlassesSymmetric: () => void;
  isolateGlassesLayer: boolean;
  onToggleIsolateGlassesLayer: () => void;
  // Body
  bodyRig: BodyRigState;
  bodyDragMode: 'ik' | 'setup' | 'preview';
  onSetBodyDragMode: (mode: 'ik' | 'setup' | 'preview') => void;
  onResetBodyIk: () => void;
  onResetBodyRigToFace: () => void;
  onOpenHandStudio: () => void;
  onAutoDetectBodyRig?: () => Promise<void> | void;
  isDetectingBodyRig?: boolean;
  bodyRigNotice?: string | null;
  selectedBodyAnchorId?: string | null;
  onSelectBodyAnchorId?: (id: string | null) => void;
  hoveredBodyAnchorId?: string | null;
  showBodyMuscleOverlay?: boolean;
  onToggleBodyMuscleOverlay?: () => void;
  selectionLocked?: boolean;
  onToggleSelectionLocked?: () => void;
  secondaryAnchorKey?: string | null;
  onSelectSecondaryAnchorKey?: (key: string | null) => void;
  pickingSecondaryMode?: boolean;
  onTogglePickingSecondaryMode?: () => void;
  multiInsertCount?: number;
  onChangeMultiInsertCount?: (count: number) => void;
  onInsertMultipleBetweenPoints?: () => void;
  compatibleSecondaryKeys?: Set<string>;
  maxMultiInsertable?: number;
  // Hair
  onAddHairAnchor?: () => void;
  onRemoveHairAnchor?: () => void;
  onResetHairAnchors?: () => void;
  onUpdateHairSway?: (v: number) => void;
  // Face Contour (2.5D head-turn rigid hull & anti-tearing)
  insertFacePointMode?: boolean;
  onToggleInsertFacePointMode?: () => void;
  onAddFaceAnchor?: () => void;
  onRemoveFaceAnchor?: () => void;
  onResetFaceAnchors?: () => void;
  onScaleFace?: (factor: number) => void;
  onUpdateFaceWarpParams?: (patch: { faceFeatherScale?: number; faceRigidMargin?: number }) => void;
  onUpdateHeadSphere?: (next: HeadSphereConfig | undefined) => void;
  onAutoFitHeadCapsuleMediaPipe?: () => void;
  mediaPipeFitting?: boolean;
  mediaPipeStatus?: string | null;
  editingHeadMask?: boolean;
  onToggleEditingHeadMask?: (force?: boolean, initialTool?: 'brush' | 'eraser') => void;
  editingChinProtectMask?: boolean;
  onToggleEditingChinProtectMask?: (force?: boolean, initialTool?: 'brush' | 'eraser') => void;
  editingHairRegionMask?: boolean;
  onToggleEditingHairRegionMask?: (force?: boolean, initialTool?: 'brush' | 'eraser') => void;
  onAutoDetectHairMediaPipe?: () => Promise<string | null> | void;
  mediaPipeHairFitting?: boolean;
  mediaPipeHairStatus?: string | null;
  onAutoDetectNeckMediaPipe?: () => Promise<string | null> | void;
  mediaPipeNeckFitting?: boolean;
  mediaPipeNeckStatus?: string | null;
  editingNeckRegionMask?: boolean;
  onToggleEditingNeckRegionMask?: (force?: boolean, initialTool?: 'brush' | 'eraser') => void;
  editingArmRegionMask?: boolean;
  onToggleEditingArmRegionMask?: (force?: boolean, initialTool?: 'brush' | 'eraser') => void;
  onEstimateDepthAnything?: () => Promise<string | null> | void;
  depthAnythingRunning?: boolean;
  depthAnythingStatus?: string | null;
  editingEyeIrisMask?: boolean;
  onToggleEditingEyeIrisMask?: (force?: boolean, initialTool?: 'brush' | 'eraser') => void;
  onAutoDetectEyesMediaPipe?: () => void;
  onAutoDetectMouthMediaPipe?: () => void;
  mediaPipeMouthFitting?: boolean;
  mediaPipeMouthStatus?: string | null;
  onAutoDetectPupilsMediaPipe?: () => void;
  onUpdateSymmetricPupilPosition?: (sourceSide: 'left' | 'right', offsetX: number, offsetY: number) => void;
  pupilSymmetry?: 'parallel' | 'mirror';
  onChangePupilSymmetry?: (nextMode: 'parallel' | 'mirror', referenceSide?: 'left' | 'right') => void;
  onLandmarksChange?: (next: FaceLandmarks) => void;
  onSamplePortraitHexAt?: (clientX: number, clientY: number) => string | null;
  onUnifyScleraColor?: (enable?: boolean, side?: 'both' | 'left' | 'right') => void;
  mediaPipeEyeFitting?: boolean;
  mediaPipeEyeStatus?: string | null;
  headTurnDebug?: { enabled: boolean; yaw: number; pitch: number; rollDeg: number; autoSweep: boolean; hideOverlayOnSweep: boolean };
  onUpdateHeadTurnDebug?: (patch: Partial<{ enabled: boolean; yaw: number; pitch: number; rollDeg: number; autoSweep: boolean; hideOverlayOnSweep: boolean }>) => void;
  freezeImageSway?: boolean;
  onToggleFreezeImageSway?: () => void;
  showMeshOverlay?: boolean;
  onToggleShowMeshOverlay?: () => void;
  previewSpeakingDeform?: boolean;
  onTogglePreviewSpeakingDeform?: () => void;
  onImportAvatarJson?: () => void;
  // Live & Save/Play header controls for desktop workbench
  isLive: boolean;
  liveCallStatus: string;
  isPlayingGeneratedAudio: boolean;
  loopAudio: boolean;
  onPlayStopSampleVoice: () => void;
  onToggleLoopAudio: () => void;
  onSaveAnchorConfig: () => void;
  anchorSaveNotice?: string | null;
  selectedPresetId: string;
  onResetPresetAnchors: () => void;
  onResetToOrigin?: () => void;
  onResetSelectedAnchorToOrigin?: () => void;
  canUndo?: boolean;
  canRedo?: boolean;
  onUndo?: () => void;
  onRedo?: () => void;
  onDoneEditing: () => void;
}

/** Derived values computed once by the panel shell and shared read-only with
 *  every region section. Regions never compute these themselves and never
 *  import each other; all state stays lifted in App via AnchorEditorPanelProps. */
export interface AnchorEditorDerived {
  fullLm: ReturnType<typeof resolveFullLandmarks>;
  lipPairSummary: ReturnType<typeof getCoincidentLipPairsSummary>;
  effectiveEyeSide: 'both' | 'left' | 'right';
  activeEyeCfg: EyeCustomConfig;
  isNativeLid: boolean;
  selectedPt: Point2D | undefined;
  selectedMeta: (typeof ANCHOR_META)[number] | undefined;
  selectedBodyPt: Point2D | undefined;
  scleraHex: string;
  lidHex: string;
  irisHex: string;
  scleraPickerVal: string;
  lidPickerVal: string;
  irisPickerVal: string;
  leftEyeCnt: number;
  rightEyeCnt: number;
  leftHiddenLidCnt: number;
  rightHiddenLidCnt: number;
  leftBrowCnt: number;
  rightBrowCnt: number;
  eyeSizeSide: 'both' | 'left' | 'right';
  eyeRadiusNorm: number;
  irisScaleVal: number;
  eyeEditSide: 'left' | 'right';
  setEyeEditSide: React.Dispatch<React.SetStateAction<'left' | 'right'>>;
  browEditSide: 'left' | 'right';
  setBrowEditSide: React.Dispatch<React.SetStateAction<'left' | 'right'>>;
  subAnchorChipsDrag: {
    ref: React.RefObject<HTMLDivElement | null>;
    onPointerDown: (e: React.PointerEvent<HTMLDivElement>) => void;
    onClickCapture: (e: React.MouseEvent<HTMLDivElement>) => void;
  };
}

/** Single props contract every region section receives. */
export type AnchorEditorRegionProps = AnchorEditorPanelProps & AnchorEditorDerived;

/** 各部位 region 的窄 props 契约：只声明实际用到的字段（高内聚低耦合）。
 *  面板壳仍以 {...props} {...derived} 注入，类型层面 region 互不耦合。 */
export type AnchorChipsProps = Pick<AnchorEditorRegionProps, 'anchorNudgeTarget' | 'anchorOrganTab' | 'bodyDragMode' | 'bodyRig' | 'fullLm' | 'landmarks' | 'lipPairSummary' | 'onChangeNudgeTarget' | 'onSelectAnchorKey' | 'onSelectBodyAnchorId' | 'selectedAnchorKey' | 'selectedBodyAnchorId' | 'setEyeEditSide' | 'showDetailedLipAnchors' | 'showFineEyeContour'>;
export type AnchorFadeStripProps = Pick<AnchorEditorRegionProps, 'anchorAutoFade' | 'anchorAutoFadeDelayMs' | 'anchorFadeOpacity' | 'anchorPreviewHold' | 'autoFocusAnchor' | 'fadeEyes' | 'fadeMode' | 'fadeMouth' | 'freezeImageSway' | 'onChangeAnchorFadeOpacity' | 'onChangeProtagonistOpacity' | 'onSetAnchorAutoFadeDelayMs' | 'onSetAnchorPreviewHold' | 'onSetFadeMode' | 'onToggleAnchorAutoFade' | 'onToggleAutoFocus' | 'onToggleFadeEyes' | 'onToggleFadeMouth' | 'onToggleFreezeImageSway' | 'onTogglePreviewSpeakingDeform' | 'onToggleShowMeshOverlay' | 'previewSpeakingDeform' | 'protagonistOpacity' | 'showMeshOverlay'>;
export type AnchorNudgePadProps = Pick<AnchorEditorRegionProps, 'anchorNudgeTarget' | 'anchorOrganTab' | 'compatibleSecondaryKeys' | 'maxMultiInsertable' | 'mouthEdgeEditMode' | 'mouthExpressiveConfig' | 'multiInsertCount' | 'nudgeStep' | 'onChangeMultiInsertCount' | 'onFocusActiveTarget' | 'onInsertMultipleBetweenPoints' | 'onNudgeSelected' | 'onResetSelectedAnchorToOrigin' | 'onRotateSelected' | 'onSelectSecondaryAnchorKey' | 'onSetNudgeStep' | 'onTogglePickingSecondaryMode' | 'onToggleSelectionLocked' | 'pickingSecondaryMode' | 'secondaryAnchorKey' | 'selectedAnchorKey' | 'selectedBodyAnchorId' | 'selectedBodyPt' | 'selectedPt' | 'selectedVisemeInEditor' | 'selectionLocked'>;
export type BodyRegionProps = Pick<AnchorEditorRegionProps, 'anchorOrganTab' | 'bodyDragMode' | 'bodyRig' | 'hoveredBodyAnchorId' | 'onOpenHandStudio' | 'onResetBodyIk' | 'onResetBodyRigToFace' | 'onSelectBodyAnchorId' | 'onSetBodyDragMode' | 'onToggleBodyMuscleOverlay' | 'selectedBodyAnchorId' | 'showBodyMuscleOverlay'>;
export type BrowsRegionProps = Pick<AnchorEditorRegionProps, 'anchorOrganTab' | 'browEditSide' | 'eyebrowRaise' | 'insertBrowPointMode' | 'landmarks' | 'leftBrowCnt' | 'mediaPipeBrowFitting' | 'mediaPipeBrowStatus' | 'onAddBrowContourAnchor' | 'onApplyEyebrowPreset' | 'onAutoDetectBrowsMediaPipe' | 'onChangeEyebrowRaise' | 'onFocusBrowsZoom' | 'onRemoveBrowContourAnchor' | 'onToggleFineBrowContour' | 'onToggleInsertBrowPointMode' | 'onUpdateEyebrowConfig' | 'rightBrowCnt' | 'setBrowEditSide' | 'showFineBrowContour'>;
export type ChinRegionProps = Pick<AnchorEditorRegionProps, 'anchorOrganTab' | 'editingChinProtectMask' | 'editingNeckRegionMask' | 'landmarks' | 'mediaPipeNeckFitting' | 'mediaPipeNeckStatus' | 'onAutoDetectNeckMediaPipe' | 'onLandmarksChange' | 'onToggleEditingChinProtectMask' | 'onToggleEditingNeckRegionMask' | 'onUpdateThroatConfig'>;
export type EyesRegionProps = Pick<AnchorEditorRegionProps, 'activeEyeCfg' | 'anchorNudgeTarget' | 'anchorOrganTab' | 'editingEyeIrisMask' | 'effectiveEyeSide' | 'eyeEditSide' | 'eyeRadiusNorm' | 'eyeSizeSide' | 'insertEyePointMode' | 'insertHiddenLidPointMode' | 'irisHex' | 'irisPickerVal' | 'irisScaleVal' | 'isNativeLid' | 'landmarks' | 'leftEyeCnt' | 'leftHiddenLidCnt' | 'lidHex' | 'lidPickerVal' | 'mediaPipeEyeFitting' | 'mediaPipeEyeStatus' | 'occlusionEditSide' | 'onAddEyeContourAnchor' | 'onAddHiddenLidAnchor' | 'onAutoAdaptEyeOcclusionFromPerspective' | 'onAutoDetectEyesMediaPipe' | 'onAutoDetectPupilsMediaPipe' | 'onChangeNudgeTarget' | 'onChangeOcclusionEditSide' | 'onChangePupilSymmetry' | 'onFocusEyesZoom' | 'onHoldPreviewBlink' | 'onLandmarksChange' | 'onNudgeSelected' | 'onRemoveEyeContourAnchor' | 'onRemoveHiddenLidAnchor' | 'onResetEyeFineContour' | 'onSamplePortraitHexAt' | 'onScaleEyes' | 'onSelectAnchorKey' | 'onSetEyeRadius' | 'onSetIrisScale' | 'onStartPlaceEyes' | 'onStartPlaceLeftEye' | 'onStartPlaceRightEye' | 'onToggleEditingEyeIrisMask' | 'onToggleEyeRigAnchors' | 'onToggleFineEyeContour' | 'onToggleInsertEyePointMode' | 'onToggleInsertHiddenLidPointMode' | 'onToggleOcclusionInEditor' | 'onToggleSyncBothEyes' | 'onToggleSyncBrowWithEyes' | 'onUnifyScleraColor' | 'onUpdateEyeCustomConfig' | 'onUpdateEyePerspectiveOcclusion' | 'onUpdateSymmetricPupilPosition' | 'placingEyeStep' | 'previewBlinkHold' | 'pupilSymmetry' | 'rightEyeCnt' | 'rightHiddenLidCnt' | 'scleraHex' | 'scleraPickerVal' | 'setEyeEditSide' | 'showEyeRigAnchors' | 'showFineEyeContour' | 'showOcclusionInEditor' | 'syncBrowWithEyes'>;
export type FaceContourRegionProps = Pick<AnchorEditorRegionProps, 'anchorOrganTab' | 'fullLm' | 'insertFacePointMode' | 'landmarks' | 'onAddFaceAnchor' | 'onRemoveFaceAnchor' | 'onResetFaceAnchors' | 'onScaleFace' | 'onToggleInsertFacePointMode' | 'onUpdateFaceWarpParams'>;
export type GlassesRegionProps = Pick<AnchorEditorRegionProps, 'anchorOrganTab' | 'glassesSymmetric' | 'isolateGlassesLayer' | 'onScaleEyes' | 'onToggleGlassesSymmetric' | 'onToggleIsolateGlassesLayer'>;
export type HairRegionProps = Pick<AnchorEditorRegionProps, 'anchorOrganTab' | 'editingHairRegionMask' | 'fullLm' | 'landmarks' | 'mediaPipeHairFitting' | 'mediaPipeHairStatus' | 'onAddHairAnchor' | 'onAutoDetectHairMediaPipe' | 'onLandmarksChange' | 'onRemoveHairAnchor' | 'onResetHairAnchors' | 'onToggleEditingHairRegionMask' | 'onUpdateHairSway'>;
export type HeadTurnRegionProps = Pick<AnchorEditorRegionProps, 'depthAnythingRunning' | 'depthAnythingStatus' | 'editingChinProtectMask' | 'editingHairRegionMask' | 'editingHeadMask' | 'editingNeckRegionMask' | 'headTurnDebug' | 'landmarks' | 'mediaPipeFitting' | 'mediaPipeHairFitting' | 'mediaPipeNeckFitting' | 'mediaPipeNeckStatus' | 'mediaPipeStatus' | 'onAutoDetectHairMediaPipe' | 'onAutoDetectNeckMediaPipe' | 'onAutoFitHeadCapsuleMediaPipe' | 'onEstimateDepthAnything' | 'onLandmarksChange' | 'onToggleEditingChinProtectMask' | 'onToggleEditingHairRegionMask' | 'onToggleEditingHeadMask' | 'onToggleEditingNeckRegionMask' | 'onUpdateHeadSphere' | 'onUpdateHeadTurnDebug'>;
export type MouthRegionProps = Pick<AnchorEditorRegionProps, 'anchorOrganTab' | 'onLandmarksChange' | 'dentalConfig' | 'fullLm' | 'insertLipPointMode' | 'isLive' | 'landmarks' | 'mediaPipeMouthFitting' | 'mediaPipeMouthStatus' | 'mouthEdgeEditMode' | 'mouthExpressiveConfig' | 'onAddLipAnchorPair' | 'onAddPresetOuterLipAnchors' | 'onAddSingleLipAnchor' | 'onAlignLipSingleLine' | 'onAutoDetectMouthMediaPipe' | 'onAutoEstimateMouthPerspective' | 'onFocusMouthZoom' | 'onPushUndoSnapshot' | 'onRemoveLipAnchorPair' | 'onResetOuterLipContour' | 'onScaleMouth' | 'onSelectVisemeInEditor' | 'onSeparateCoincidentLips' | 'onSetMouthEdgeEditMode' | 'onSetOralDebugActive' | 'onSetOralDebugAutoCycle' | 'onSetOralDebugParams' | 'onToggleDetailedLipAnchors' | 'onToggleInsertLipPointMode' | 'onToggleMouthPerspective' | 'onToggleSyncJawWithMouth' | 'onToggleVisemeTuneInEditor' | 'onUpdateDentalConfig' | 'onUpdateMouthExpressiveConfig' | 'onUpdateMouthPerspective' | 'oralDebugActive' | 'selectedVisemeInEditor' | 'showDetailedLipAnchors' | 'showVisemeTuneInEditor' | 'syncJawWithMouth'>;
