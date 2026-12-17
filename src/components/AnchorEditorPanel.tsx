import React, { useCallback, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Check,
  Crosshair,
  Eye,
  FileUp,
  Glasses,
  Grid3x3,
  Hand,
  Lock,
  Mic,
  Pause,
  PersonStanding,
  Play,
  Redo2,
  Repeat,
  RotateCcw,
  RotateCw,
  Save,
  Shield,
  Smile,
  Sparkles,
  Square,
  Undo2,
  Unlock,
} from 'lucide-react';
import {
  BASE_LIP_CONTOUR_ANCHORS,
  DEFAULT_PERSPECTIVE_OCCLUSION,
  DEFAULT_THROAT_CONFIG,
  DEFAULT_VISEME_TUNING_ENTRY,
  formatLipAnchorKeyString,
  getBrowAnchorCount,
  getCoincidentLipPairsSummary,
  getEyeContourAnchorCount,
  getEyeCustomConfig,
  getEyeIrisScale,
  getEyeNormalizedRadius,
  getHiddenLidAnchorCount,
  getMouthPerspectiveConfig,
  getThroatConfig,
  getTotalLipContourAnchorCount,
  MAX_BROW_ANCHORS_PER_BROW,
  MAX_EYE_CONTOUR_ANCHORS_PER_EYE,
  MAX_FACE_EXTRA,
  MAX_HAIR_EXTRA,
  MAX_HIDDEN_LID_ANCHORS_PER_EYE,
  MAX_IRIS_SCALE,
  MAX_LIP_CONTOUR_ANCHORS,
  MIN_IRIS_SCALE,
  resolveContourPointByKey,
  resolveFullLandmarks,
  VISEME_TUNING_IDS,
} from '../lib/anchorStorage';
import {
  deriveDefaultArmpitPoint,
  deriveDefaultUpperArmEdgePoint,
} from '../lib/bodyRigEngine';
import { ORAL_VISEME_PRESETS, type OralDebugPoseParams } from '../lib/oralPresets';
import { ANCHOR_META, type AnchorOrganTab } from '../lib/anchorTransforms';
import type {
  BodyRigState,
  DentalArchConfig,
  EyebrowStylePreset,
  EyeCustomConfig,
  EyePerspectiveOcclusion,
  FaceLandmarks,
  HandKeypoints21,
  MouthExpressiveConfig,
  Point2D,
  ThroatMotionConfig,
  VisemeTuningEntry,
  VisemeTuningId,
} from '../types';
import { clampTongueShapeConfig } from '../lib/dentalConfig';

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
  bodyDragMode: 'ik' | 'setup';
  onSetBodyDragMode: (mode: 'ik' | 'setup') => void;
  onResetBodyIk: () => void;
  onResetBodyRigToFace: () => void;
  onOpenHandStudio: () => void;
  selectedBodyAnchorId?: string | null;
  onSelectBodyAnchorId?: (id: string | null) => void;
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

const BODY_JOINT_LABELS: Record<string, string> = {
  neck: 'Neck 颈部',
  chest: 'Chest 胸腔',
  pelvis: 'Pelvis 骨盆',
  'l-shoulder-top': 'L Top Edge 左肩上缘',
  'l-shoulder': 'L Shoulder 左肩',
  'l-armpit': 'L Armpit 左腋下',
  'l-elbow': 'L Elbow 左肘',
  'l-wrist': 'L Wrist 左腕',
  'l-palm': 'L Palm 左手掌',
  'r-shoulder-top': 'R Top Edge 右肩上缘',
  'r-shoulder': 'R Shoulder 右肩',
  'r-armpit': 'R Armpit 右腋下',
  'r-elbow': 'R Elbow 右肘',
  'r-wrist': 'R Wrist 右腕',
  'r-palm': 'R Palm 右手掌',
  'ik-left': 'L IK Wrist 左腕目标',
  'ik-right': 'R IK Wrist 右腕目标',
  'l-hip': 'L Hip 左髋',
  'l-knee': 'L Knee 左膝',
  'l-ankle': 'L Ankle 左踝',
  'l-foot': 'L Foot 左脚',
  'r-hip': 'R Hip 右髋',
  'r-knee': 'R Knee 右膝',
  'r-ankle': 'R Ankle 右踝',
  'r-foot': 'R Foot 右脚',
};

function getAnchorDisplayLabel(key: string): string {
  const meta = ANCHOR_META.find((m) => m.key === key);
  if (meta) return meta.zh;
  if (key.startsWith('leftEyeEdge:') || key.startsWith('rightEyeEdge:')) {
    const isLeft = key.startsWith('leftEyeEdge:');
    const dir = key.split(':')[1];
    const dirZh = dir === 'top' ? '上缘' : dir === 'right' ? '右缘' : dir === 'bottom' ? '下缘' : '左缘';
    return `${isLeft ? '左' : '右'}眼球${dirZh}`;
  }
  if (key.startsWith('upperLipExtra:')) return `上唇外沿 #${Number(key.slice('upperLipExtra:'.length)) + 1}`;
  if (key.startsWith('lowerLipExtra:')) return `下唇外沿 #${Number(key.slice('lowerLipExtra:'.length)) + 1}`;
  if (key.startsWith('leftUpperLidExtra:')) return `L上睑 #${Number(key.slice('leftUpperLidExtra:'.length)) + 1}`;
  if (key.startsWith('leftLowerLidExtra:')) return `L下睑 #${Number(key.slice('leftLowerLidExtra:'.length)) + 1}`;
  if (key.startsWith('rightUpperLidExtra:')) return `R上睑 #${Number(key.slice('rightUpperLidExtra:'.length)) + 1}`;
  if (key.startsWith('rightLowerLidExtra:')) return `R下睑 #${Number(key.slice('rightLowerLidExtra:'.length)) + 1}`;
  if (key.startsWith('leftBrowExtra:')) return `左眉 #${Number(key.slice('leftBrowExtra:'.length)) + 1}`;
  if (key.startsWith('rightBrowExtra:')) return `右眉 #${Number(key.slice('rightBrowExtra:'.length)) + 1}`;
  if (key.startsWith('hairExtra:')) return `发际线 #${Number(key.slice('hairExtra:'.length)) + 1}`;
  if (key.startsWith('faceExtra:')) return `脸廓点 #${Number(key.slice('faceExtra:'.length)) + 1}`;
  return key;
}

function resolveBodyJointPoint(rig: BodyRigState, id: string): Point2D | undefined {
  const a = rig.anchors;
  if (id === 'neck') return a.neck;
  if (id === 'chest') return a.chestCenter;
  if (id === 'pelvis') return a.pelvis;
  if (id === 'l-shoulder') return a.leftArm.shoulder;
  if (id === 'r-shoulder') return a.rightArm.shoulder;
  if (id === 'l-shoulder-top') {
    return (
      a.leftArm.upperArmEdge ??
      deriveDefaultUpperArmEdgePoint(a.leftArm, a.neck, a.chestCenter, a.rightArm.shoulder)
    );
  }
  if (id === 'r-shoulder-top') {
    return (
      a.rightArm.upperArmEdge ??
      deriveDefaultUpperArmEdgePoint(a.rightArm, a.neck, a.chestCenter, a.leftArm.shoulder)
    );
  }
  if (id === 'l-armpit') {
    return a.leftArm.armpit ?? deriveDefaultArmpitPoint(a.leftArm, a.chestCenter, a.rightArm.shoulder);
  }
  if (id === 'r-armpit') {
    return a.rightArm.armpit ?? deriveDefaultArmpitPoint(a.rightArm, a.chestCenter, a.leftArm.shoulder);
  }
  if (id === 'l-elbow') return a.leftArm.elbow;
  if (id === 'r-elbow') return a.rightArm.elbow;
  if (id === 'l-wrist') return a.leftArm.wrist;
  if (id === 'r-wrist') return a.rightArm.wrist;
  if (id === 'l-palm') return a.leftArm.palmCenter ?? a.leftArm.wrist;
  if (id === 'r-palm') return a.rightArm.palmCenter ?? a.rightArm.wrist;
  if (id === 'ik-left') return rig.ikTargets?.leftWrist ?? a.leftArm.wrist;
  if (id === 'ik-right') return rig.ikTargets?.rightWrist ?? a.rightArm.wrist;
  if (id === 'l-hip') return a.leftLeg?.hip;
  if (id === 'l-knee') return a.leftLeg?.knee;
  if (id === 'l-ankle') return a.leftLeg?.ankle;
  if (id === 'l-foot') return a.leftLeg?.footCenter ?? a.leftLeg?.ankle;
  if (id === 'r-hip') return a.rightLeg?.hip;
  if (id === 'r-knee') return a.rightLeg?.knee;
  if (id === 'r-ankle') return a.rightLeg?.ankle;
  if (id === 'r-foot') return a.rightLeg?.footCenter ?? a.rightLeg?.ankle;
  if (id.startsWith('leftArm-') || id.startsWith('rightArm-')) {
    const isLeft = id.startsWith('leftArm-');
    const kpKey = id.slice(isLeft ? 'leftArm-'.length : 'rightArm-'.length) as keyof HandKeypoints21;
    const arm = isLeft ? a.leftArm : a.rightArm;
    if (arm.handKeypoints && kpKey in arm.handKeypoints) {
      return arm.handKeypoints[kpKey];
    }
  }
  return undefined;
}

function resolveAnySelectedAnchorPoint(lm: FaceLandmarks, key: string): Point2D | undefined {
  const full = resolveFullLandmarks(lm);
  const contourPt = resolveContourPointByKey(full, key);
  if (contourPt) return contourPt;
  if (key.startsWith('leftEyeEdge:') || key.startsWith('rightEyeEdge:')) {
    const side: 'left' | 'right' = key.startsWith('leftEyeEdge:') ? 'left' : 'right';
    const dir = key.split(':')[1];
    const center = side === 'left' ? full.leftEye : full.rightEye;
    const rPx = getEyeNormalizedRadius(full, side) * 1000;
    const dx = dir === 'right' ? 1 : dir === 'left' ? -1 : 0;
    const dy = dir === 'bottom' ? 1 : dir === 'top' ? -1 : 0;
    return { x: center.x + dx * rPx, y: center.y + dy * rPx };
  }
  if (key.includes(':')) {
    const [arrName, idxRaw] = key.split(':');
    const idx = Number(idxRaw);
    const list = (full as unknown as Record<string, unknown>)[arrName];
    if (Array.isArray(list) && Number.isInteger(idx) && idx >= 0 && idx < list.length) {
      return list[idx] as Point2D;
    }
    return undefined;
  }
  const direct = (full as unknown as Record<string, unknown>)[key] ?? (lm as unknown as Record<string, unknown>)[key];
  if (direct && typeof (direct as Point2D).x === 'number' && typeof (direct as Point2D).y === 'number') {
    return direct as Point2D;
  }
  return undefined;
}

const SCLERA_SWATCHES = [
  { hex: '#ffffff', label: '纯白 Pure' },
  { hex: '#faf4ea', label: '暖象牙 Ivory' },
  { hex: '#e6eef8', label: '冷蓝白 Cool' },
  { hex: '#f8d7da', label: '微粉 Blush' },
  { hex: '#fef08a', label: '金瞳 Gold' },
  { hex: '#171923', label: '暗黑 Abyss' },
];

const LID_SWATCHES = [
  { hex: '#f1d4c4', label: '浅米肤 Porcelain' },
  { hex: '#e4b398', label: '暖蜜桃 Peach' },
  { hex: '#cf9b7c', label: '小麦 Tan' },
  { hex: '#d89ca6', label: '柔粉 Rose' },
  { hex: '#bfa9ce', label: '淡紫 Lavender' },
  { hex: '#754b3e', label: '可可 Cocoa' },
];

const IRIS_SWATCHES = [
  { hex: '#3d2419', label: '深咖 Espresso' },
  { hex: '#8b5a2b', label: '琥珀 Amber' },
  { hex: '#2c60a3', label: '海蓝 Sapphire' },
  { hex: '#2c7858', label: '翡翠 Jade' },
  { hex: '#6f489e', label: '紫罗兰 Violet' },
  { hex: '#9e2b3e', label: '绯红 Ruby' },
];

function useDragScroll<T extends HTMLElement = HTMLDivElement>() {
  const ref = useRef<T | null>(null);
  const isDownRef = useRef(false);
  const startXRef = useRef(0);
  const scrollLeftRef = useRef(0);
  const hasMovedRef = useRef(false);

  const onPointerDown = useCallback((e: React.PointerEvent<T>) => {
    if (e.button !== 0) return;
    const el = ref.current;
    if (!el) return;
    isDownRef.current = true;
    startXRef.current = e.clientX;
    scrollLeftRef.current = el.scrollLeft;
    hasMovedRef.current = false;

    const handleWindowMove = (ev: PointerEvent) => {
      if (!isDownRef.current || !ref.current) return;
      const dx = ev.clientX - startXRef.current;
      if (!hasMovedRef.current && Math.abs(dx) > 4) {
        hasMovedRef.current = true;
        if (ref.current) ref.current.style.cursor = 'grabbing';
      }
      if (hasMovedRef.current && ref.current) {
        ref.current.scrollLeft = scrollLeftRef.current - dx;
      }
    };

    const handleWindowUp = () => {
      isDownRef.current = false;
      if (ref.current) ref.current.style.cursor = '';
      window.removeEventListener('pointermove', handleWindowMove);
      window.removeEventListener('pointerup', handleWindowUp);
      window.removeEventListener('pointercancel', handleWindowUp);
      setTimeout(() => {
        hasMovedRef.current = false;
      }, 60);
    };

    window.addEventListener('pointermove', handleWindowMove);
    window.addEventListener('pointerup', handleWindowUp);
    window.addEventListener('pointercancel', handleWindowUp);
  }, []);

  const onClickCapture = useCallback((e: React.MouseEvent<T>) => {
    if (hasMovedRef.current) {
      e.stopPropagation();
      e.preventDefault();
      hasMovedRef.current = false;
    }
  }, []);

  return { ref, onPointerDown, onClickCapture };
}

export const AnchorEditorPanel: React.FC<AnchorEditorPanelProps> = React.memo((props) => {
  const {
    landmarks,
    anchorOrganTab,
    onSelectOrganTab,
    anchorNudgeTarget,
    onChangeNudgeTarget,
    selectedAnchorKey,
    onSelectAnchorKey,
    nudgeStep,
    onSetNudgeStep,
    onNudgeSelected,
    onRotateSelected,
    onFocusActiveTarget,
    onFocusMouthZoom,
    onFocusEyesZoom,
    onFocusBrowsZoom,
    autoFocusAnchor,
    onToggleAutoFocus,
    fadeMode,
    onSetFadeMode,
    protagonistOpacity,
    onChangeProtagonistOpacity,
    anchorFadeOpacity,
    onChangeAnchorFadeOpacity,
    fadeEyes,
    onToggleFadeEyes,
    fadeMouth,
    onToggleFadeMouth,
    syncJawWithMouth,
    onToggleSyncJawWithMouth,
    onScaleMouth,
    showDetailedLipAnchors,
    onToggleDetailedLipAnchors,
    insertLipPointMode,
    onToggleInsertLipPointMode,
    onAddLipAnchorPair,
    onRemoveLipAnchorPair,
    onAlignLipSingleLine,
    onSeparateCoincidentLips,
    onAddSingleLipAnchor,
    onAddPresetOuterLipAnchors,
    onResetOuterLipContour,
    onToggleMouthPerspective,
    onUpdateMouthPerspective,
    onAutoEstimateMouthPerspective,
    showVisemeTuneInEditor,
    onToggleVisemeTuneInEditor,
    selectedVisemeInEditor,
    onSelectVisemeInEditor,
    mouthExpressiveConfig,
    onUpdateMouthExpressiveConfig,
    oralDebugActive,
    onSetOralDebugActive,
    onSetOralDebugAutoCycle,
    onSetOralDebugParams,
    onUpdateThroatConfig,
    syncBrowWithEyes,
    onToggleSyncBrowWithEyes,
    onScaleEyes,
    onScaleIris,
    onSetIrisScale,
    onSetEyeRadius,
    showEyeRigAnchors,
    onToggleEyeRigAnchors,
    placingEyeStep,
    onStartPlaceEyes,
    onStartPlaceLeftEye,
    onStartPlaceRightEye,
    showFineEyeContour,
    onToggleFineEyeContour,
    insertEyePointMode,
    onToggleInsertEyePointMode,
    insertHiddenLidPointMode = false,
    onToggleInsertHiddenLidPointMode,
    onAddEyeContourAnchor,
    onRemoveEyeContourAnchor,
    onAddHiddenLidAnchor,
    onRemoveHiddenLidAnchor,
    previewBlinkHold = false,
    onHoldPreviewBlink,
    onResetEyeFineContour,
    onUpdateEyeCustomConfig,
    onToggleSyncBothEyes,
    showOcclusionInEditor,
    onToggleOcclusionInEditor,
    occlusionEditSide,
    onChangeOcclusionEditSide,
    onUpdateEyePerspectiveOcclusion,
    onAutoAdaptEyeOcclusionFromPerspective,
    eyebrowRaise,
    onChangeEyebrowRaise,
    onApplyEyebrowPreset,
    showFineBrowContour,
    onToggleFineBrowContour,
    insertBrowPointMode,
    onToggleInsertBrowPointMode,
    onAddBrowContourAnchor,
    onRemoveBrowContourAnchor,
    glassesSymmetric,
    onToggleGlassesSymmetric,
    isolateGlassesLayer,
    onToggleIsolateGlassesLayer,
    bodyRig,
    bodyDragMode,
    onSetBodyDragMode,
    onResetBodyIk,
    onResetBodyRigToFace,
    onOpenHandStudio,
    selectedBodyAnchorId = null,
    onSelectBodyAnchorId,
    selectionLocked = false,
    onToggleSelectionLocked,
    secondaryAnchorKey = null,
    onSelectSecondaryAnchorKey,
    pickingSecondaryMode = false,
    onTogglePickingSecondaryMode,
    multiInsertCount = 3,
    onChangeMultiInsertCount,
    onInsertMultipleBetweenPoints,
    compatibleSecondaryKeys,
    maxMultiInsertable = 0,
    onAddHairAnchor,
    onRemoveHairAnchor,
    onResetHairAnchors,
    onUpdateHairSway,
    insertFacePointMode = false,
    onToggleInsertFacePointMode,
    onAddFaceAnchor,
    onRemoveFaceAnchor,
    onResetFaceAnchors,
    onScaleFace,
    onUpdateFaceWarpParams,
    headTurnDebug,
    onUpdateHeadTurnDebug,
    freezeImageSway = false,
    onToggleFreezeImageSway,
    showMeshOverlay = false,
    onToggleShowMeshOverlay,
    previewSpeakingDeform = false,
    onTogglePreviewSpeakingDeform,
    onImportAvatarJson,
    isLive,
    liveCallStatus,
    isPlayingGeneratedAudio,
    loopAudio,
    onPlayStopSampleVoice,
    onToggleLoopAudio,
    onSaveAnchorConfig,
    selectedPresetId,
    onResetPresetAnchors,
    onResetToOrigin,
    onResetSelectedAnchorToOrigin,
    canUndo = false,
    canRedo = false,
    onUndo,
    onRedo,
    onDoneEditing,
  } = props;

  const [eyeEditSide, setEyeEditSide] = useState<'left' | 'right'>('left');
  const [browEditSide, setBrowEditSide] = useState<'left' | 'right'>('left');

  const fullLm = useMemo(() => resolveFullLandmarks(landmarks), [landmarks]);
  const lipPairSummary = useMemo(() => getCoincidentLipPairsSummary(fullLm), [fullLm]);
  const effectiveEyeSide: 'both' | 'left' | 'right' =
    landmarks.syncBothEyes !== false
      ? 'both'
      : anchorNudgeTarget === 'leftEye'
        ? 'left'
        : anchorNudgeTarget === 'rightEye'
          ? 'right'
          : 'both';
  const activeEyeCfg = getEyeCustomConfig(
    landmarks,
    effectiveEyeSide === 'right' ? 'right' : 'left'
  );
  const isNativeLid = (activeEyeCfg.eyeRenderMode ?? 'overlay') === 'native-lid';

  const selectedPt = selectedAnchorKey ? resolveAnySelectedAnchorPoint(landmarks, selectedAnchorKey) : undefined;
  const selectedMeta = selectedAnchorKey
    ? ANCHOR_META.find((m) => m.key === selectedAnchorKey)
    : undefined;
  const selectedBodyPt =
    anchorOrganTab === 'body' && selectedBodyAnchorId
      ? resolveBodyJointPoint(bodyRig, selectedBodyAnchorId)
      : undefined;

  const organTabs: Array<{
    id: AnchorOrganTab;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    activeCls: string;
    idleIconCls: string;
  }> = [
    { id: 'mouth', label: '嘴巴', icon: Smile, activeCls: 'bg-emerald-500 text-white shadow-sm shadow-emerald-500/30', idleIconCls: 'text-emerald-400' },
    { id: 'eyes', label: '眼睛', icon: Eye, activeCls: 'bg-sky-500 text-white shadow-sm shadow-sky-500/30', idleIconCls: 'text-sky-400' },
    { id: 'eyebrows', label: '眉毛', icon: Sparkles, activeCls: 'bg-indigo-500 text-white shadow-sm shadow-indigo-500/30', idleIconCls: 'text-indigo-400' },
    { id: 'face', label: '脸部轮廓', icon: Shield, activeCls: 'bg-cyan-500 text-slate-950 font-bold shadow-sm shadow-cyan-500/30', idleIconCls: 'text-cyan-400' },
    { id: 'hair', label: '头发', icon: Sparkles, activeCls: 'bg-pink-500 text-white shadow-sm shadow-pink-500/30', idleIconCls: 'text-pink-400' },
    { id: 'chin', label: '下巴/喉咙', icon: PersonStanding, activeCls: 'bg-purple-500 text-white shadow-sm shadow-purple-500/30', idleIconCls: 'text-purple-400' },
    { id: 'glasses', label: '眼镜', icon: Glasses, activeCls: 'bg-amber-500 text-slate-950 font-bold shadow-sm shadow-amber-500/30', idleIconCls: 'text-amber-400' },
    { id: 'body', label: '身体', icon: Hand, activeCls: 'bg-rose-500 text-white shadow-sm shadow-rose-500/30', idleIconCls: 'text-rose-400' },
    { id: 'all', label: '全部', icon: Crosshair, activeCls: 'bg-white/25 text-white', idleIconCls: 'text-slate-300' },
  ];

  const scleraHex = activeEyeCfg.scleraColor ?? 'auto';
  const lidHex = activeEyeCfg.eyelidColor ?? 'auto';
  const irisHex = activeEyeCfg.irisColor ?? 'auto';
  const scleraPickerVal =
    scleraHex !== 'auto' && /^#[0-9a-fA-F]{6}$/.test(scleraHex) ? scleraHex : '#ffffff';
  const lidPickerVal =
    lidHex !== 'auto' && /^#[0-9a-fA-F]{6}$/.test(lidHex) ? lidHex : '#e4b398';
  const irisPickerVal =
    irisHex !== 'auto' && /^#[0-9a-fA-F]{6}$/.test(irisHex) ? irisHex : '#3d2419';

  const leftEyeCnt = getEyeContourAnchorCount(landmarks, 'left');
  const rightEyeCnt = getEyeContourAnchorCount(landmarks, 'right');
  const leftHiddenLidCnt = getHiddenLidAnchorCount(landmarks, 'left');
  const rightHiddenLidCnt = getHiddenLidAnchorCount(landmarks, 'right');
  const leftBrowCnt = getBrowAnchorCount(landmarks, 'left');
  const rightBrowCnt = getBrowAnchorCount(landmarks, 'right');

  const eyeSizeSide: 'both' | 'left' | 'right' =
    landmarks.syncBothEyes !== false
      ? 'both'
      : anchorNudgeTarget === 'leftEye'
        ? 'left'
        : anchorNudgeTarget === 'rightEye'
          ? 'right'
          : 'both';
  const eyeRadiusNorm =
    anchorNudgeTarget === 'leftEye'
      ? getEyeNormalizedRadius(landmarks, 'left')
      : anchorNudgeTarget === 'rightEye'
        ? getEyeNormalizedRadius(landmarks, 'right')
        : (getEyeNormalizedRadius(landmarks, 'left') + getEyeNormalizedRadius(landmarks, 'right')) * 0.5;
  const irisScaleVal =
    anchorNudgeTarget === 'leftEye'
      ? getEyeIrisScale(landmarks, 'left')
      : anchorNudgeTarget === 'rightEye'
        ? getEyeIrisScale(landmarks, 'right')
        : (getEyeIrisScale(landmarks, 'left') + getEyeIrisScale(landmarks, 'right')) * 0.5;

  const desktopHeaderDrag = useDragScroll<HTMLDivElement>();
  const organTabsDrag = useDragScroll<HTMLDivElement>();
  const subAnchorChipsDrag = useDragScroll<HTMLDivElement>();

  return (
    <div
      onPointerDown={(e) => e.stopPropagation()}
      className="flex h-full min-h-0 flex-col bg-slate-900 text-xs text-slate-100"
    >
      {/* Desktop Header Bar (mobile uses top studio bar above the portrait stage) */}
      <div
        ref={desktopHeaderDrag.ref}
        onPointerDown={desktopHeaderDrag.onPointerDown}
        onClickCapture={desktopHeaderDrag.onClickCapture}
        className="hidden lg:flex items-center justify-between gap-2 border-b border-white/10 bg-slate-950/90 px-3.5 py-2.5 shrink-0 overflow-x-auto no-scrollbar cursor-grab select-none"
      >
        <div className="flex items-center gap-2 shrink-0">
          <span className="text-sm font-bold tracking-tight text-white whitespace-nowrap">
            锚点精调工作台
          </span>
          {(isLive || liveCallStatus !== 'idle') && (
            <span className="inline-flex items-center gap-1 rounded bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-300 whitespace-nowrap">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
              LIVE
            </span>
          )}
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={onPlayStopSampleVoice}
            className={`inline-flex min-h-[34px] items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-semibold whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
              isPlayingGeneratedAudio
                ? 'bg-rose-500 text-white hover:bg-rose-600'
                : 'bg-emerald-500 text-slate-950 hover:bg-emerald-400'
            }`}
          >
            {isPlayingGeneratedAudio ? (
              <Square className="h-3 w-3 fill-current" />
            ) : (
              <Play className="h-3 w-3 fill-current" />
            )}
            <span>{isPlayingGeneratedAudio ? '停止示例' : '示例语音'}</span>
          </button>
          <button
            type="button"
            onClick={onToggleLoopAudio}
            aria-pressed={loopAudio}
            className={`inline-flex min-h-[34px] items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-semibold whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
              loopAudio ? 'bg-amber-400 text-slate-950' : 'bg-white/10 text-slate-200 hover:bg-white/20'
            }`}
          >
            <Repeat className="h-3 w-3" />
            <span>循环</span>
          </button>
          {onToggleFreezeImageSway && (
            <button
              type="button"
              onClick={onToggleFreezeImageSway}
              aria-pressed={freezeImageSway}
              title="在锚点编辑时一键禁止图片摆动（不影响口型预览）"
              className={`inline-flex min-h-[34px] items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-semibold whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                freezeImageSway
                  ? 'bg-amber-400 text-slate-950 font-bold ring-1 ring-amber-200/70'
                  : 'bg-white/10 text-slate-200 hover:bg-white/20'
              }`}
            >
              {freezeImageSway ? <Lock className="h-3 w-3" /> : <Pause className="h-3 w-3" />}
              <span>{freezeImageSway ? '已禁摆动' : '禁止摆动'}</span>
            </button>
          )}
          {onToggleShowMeshOverlay && (
            <button
              type="button"
              onClick={onToggleShowMeshOverlay}
              aria-pressed={showMeshOverlay}
              title="在编辑锚点时实时显示面部/眼睑/嘴唇/手臂网格形变"
              className={`inline-flex min-h-[34px] items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-semibold whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                showMeshOverlay
                  ? 'bg-cyan-400 text-slate-950 font-bold ring-1 ring-cyan-200/70'
                  : 'bg-white/10 text-slate-200 hover:bg-white/20'
              }`}
            >
              <Grid3x3 className="h-3 w-3" />
              <span>网格形变</span>
            </button>
          )}
          {onTogglePreviewSpeakingDeform && (
            <button
              type="button"
              onClick={onTogglePreviewSpeakingDeform}
              aria-pressed={previewSpeakingDeform}
              title="循环驱动说话口型与眨眼动作，配合网格形变实时检验锚点效果"
              className={`inline-flex min-h-[34px] items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-semibold whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                previewSpeakingDeform
                  ? 'bg-emerald-400 text-slate-950 font-bold ring-1 ring-emerald-200/70'
                  : 'bg-white/10 text-slate-200 hover:bg-white/20'
              }`}
            >
              <Mic className="h-3 w-3" />
              <span>{previewSpeakingDeform ? '停口型测试' : '口型测试'}</span>
            </button>
          )}
          {onImportAvatarJson && (
            <button
              type="button"
              onClick={onImportAvatarJson}
              title="从本地导入 avatar.json 配置文件并应用到当前角色"
              className="inline-flex min-h-[34px] items-center gap-1 rounded-lg bg-white/10 px-2.5 py-1 text-[11px] font-semibold text-slate-200 hover:bg-white/20 whitespace-nowrap shrink-0 cursor-pointer transition-colors"
            >
              <FileUp className="h-3 w-3" />
              <span>导入Json</span>
            </button>
          )}
          {onImportAvatarJson && (
            <button
              type="button"
              onClick={onImportAvatarJson}
              title="从本地导入 avatar.json 配置文件并应用到当前角色"
              className="inline-flex min-h-[34px] items-center gap-1 rounded-lg bg-white/10 px-2.5 py-1 text-[11px] font-semibold text-slate-200 hover:bg-white/20 whitespace-nowrap shrink-0 cursor-pointer transition-colors"
            >
              <FileUp className="h-3 w-3" />
              <span>导入Json</span>
            </button>
          )}
          <button
            type="button"
            onClick={onUndo}
            disabled={!canUndo}
            title="撤销当前操作 (Ctrl+Z)"
            className="inline-flex min-h-[34px] items-center gap-1 rounded-lg bg-white/10 px-2 py-1 text-[11px] font-semibold text-slate-200 hover:bg-white/20 disabled:opacity-35 disabled:cursor-not-allowed whitespace-nowrap shrink-0 cursor-pointer transition-colors"
          >
            <Undo2 className="h-3 w-3" />
            <span>撤销</span>
          </button>
          <button
            type="button"
            onClick={onRedo}
            disabled={!canRedo}
            title="重做操作 (Ctrl+Y / Shift+Ctrl+Z)"
            className="inline-flex min-h-[34px] items-center gap-1 rounded-lg bg-white/10 px-2 py-1 text-[11px] font-semibold text-slate-200 hover:bg-white/20 disabled:opacity-35 disabled:cursor-not-allowed whitespace-nowrap shrink-0 cursor-pointer transition-colors"
          >
            <Redo2 className="h-3 w-3" />
            <span>重做</span>
          </button>
          <button
            type="button"
            onClick={onResetToOrigin || onResetPresetAnchors}
            title="重置锚点与视角回到初始原点"
            className="inline-flex min-h-[34px] items-center gap-1 rounded-lg bg-white/10 px-2 py-1 text-[11px] font-semibold text-slate-200 hover:bg-white/20 whitespace-nowrap shrink-0 cursor-pointer transition-colors"
          >
            <RotateCcw className="h-3 w-3" />
            <span>重置原点</span>
          </button>
          <button
            type="button"
            onClick={props.onSaveAnchorConfig}
            className={`inline-flex min-h-[34px] items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-semibold text-white whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
              props.anchorSaveNotice
                ? 'bg-emerald-600 hover:bg-emerald-500 ring-1 ring-emerald-300/60'
                : 'bg-blue-600 hover:bg-blue-500'
            }`}
          >
            {props.anchorSaveNotice ? (
              <>
                <Check className="h-3.5 w-3.5" />
                <span>已保存</span>
              </>
            ) : (
              <>
                <Save className="h-3 w-3" />
                <span>保存</span>
              </>
            )}
          </button>
          <button
            type="button"
            onClick={onDoneEditing}
            className="inline-flex min-h-[34px] items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-emerald-500 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Check className="h-3.5 w-3.5" />
            <span>完成</span>
          </button>
        </div>
      </div>

      {props.anchorSaveNotice && (
        <div className="flex items-center justify-between gap-2 border-b border-emerald-500/30 bg-emerald-500/15 px-3 py-1.5 text-[11px] font-semibold text-emerald-200 shrink-0">
          <span className="inline-flex items-center gap-1.5 truncate">
            <Check className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
            <span className="truncate">{props.anchorSaveNotice}</span>
          </span>
        </div>
      )}

      {/* Sticky Organ Navigation Tabs (Thumb-friendly >=42px horizontal strip) */}
      <div
        ref={organTabsDrag.ref}
        onPointerDown={organTabsDrag.onPointerDown}
        onClickCapture={organTabsDrag.onClickCapture}
        className="flex items-center gap-1.5 overflow-x-auto no-scrollbar border-b border-white/10 bg-slate-950/70 px-2.5 py-2 shrink-0 cursor-grab select-none"
      >
        {organTabs.map((tab) => {
          const active = anchorOrganTab === tab.id;
          const Icon = tab.icon;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => onSelectOrganTab(tab.id)}
              className={`inline-flex min-h-[40px] sm:min-h-[36px] items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-all whitespace-nowrap shrink-0 cursor-pointer ${
                active
                  ? tab.activeCls
                  : 'bg-white/5 text-slate-300 hover:bg-white/10 hover:text-white'
              }`}
            >
              <Icon className={`h-3.5 w-3.5 ${active ? 'opacity-100' : tab.idleIconCls}`} />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* Independently Scrollable Workbench Content */}
      <div className="flex-1 min-h-0 overflow-y-auto px-3 py-2.5 space-y-2.5 pb-6">
        {/* 1) Sub-Anchor Selector Chips */}
        <div className="rounded-xl border border-white/10 bg-slate-950/55 p-2">
          <div className="flex items-center justify-between gap-2 pb-1.5">
            <span className="text-[11px] font-semibold text-slate-300 whitespace-nowrap">
              锚点选择
            </span>
            <div className="flex items-center gap-1">
              {([0.5, 1, 3, 5, 7] as const).map((stepVal) => (
                <button
                  key={stepVal}
                  type="button"
                  onClick={() => onSetNudgeStep(stepVal)}
                  title={`移动步长: ${stepVal}px${stepVal === 7 ? ' (x7)' : ''}`}
                  className={`min-h-[28px] rounded px-2 py-0.5 font-mono text-[10.5px] font-semibold whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                    nudgeStep === stepVal
                      ? 'bg-sky-500 text-white shadow-sm ring-1 ring-sky-300'
                      : 'bg-white/10 text-slate-300 hover:bg-white/15'
                  }`}
                >
                  {stepVal === 7 ? '7px (x7)' : `${stepVal}px`}
                </button>
              ))}
            </div>
          </div>

          <div
            ref={subAnchorChipsDrag.ref}
            onPointerDown={subAnchorChipsDrag.onPointerDown}
            onClickCapture={subAnchorChipsDrag.onClickCapture}
            className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5 cursor-grab select-none"
          >
            {anchorOrganTab === 'mouth' && (
              <>
                <button
                  type="button"
                  onClick={() => onSelectAnchorKey(null)}
                  className={`min-h-[34px] rounded-lg px-2.5 py-1 text-[11px] font-semibold whitespace-nowrap shrink-0 cursor-pointer ${
                    selectedAnchorKey === null
                      ? 'bg-emerald-500 text-white'
                      : 'bg-white/10 text-slate-300 hover:bg-white/15'
                  }`}
                >
                  嘴巴整体
                </button>
                {(() => {
                  const baseItems: Array<{ key: string; label: string; partnerKey?: string }> = [
                    { key: 'mouthLeft', label: '左嘴角' },
                    { key: 'mouthRight', label: '右嘴角' },
                    {
                      key: 'upperLip',
                      label: lipPairSummary.coincidentUpperKeys.has('upperLip') ? '外沿中·合' : '上外沿·中',
                      partnerKey: lipPairSummary.pairMap.get('upperLip')
                        ? formatLipAnchorKeyString(lipPairSummary.pairMap.get('upperLip')!)
                        : undefined,
                    },
                    ...(!lipPairSummary.hiddenCoincidentLowerKeys.has('lowerLip')
                      ? [{ key: 'lowerLip', label: '下外沿·中' }]
                      : []),
                    ...(showDetailedLipAnchors
                      ? [
                          {
                            key: 'upperLipLeft',
                            label: lipPairSummary.coincidentUpperKeys.has('upperLipLeft') ? '上外左·合' : '上外沿·左',
                            partnerKey: lipPairSummary.pairMap.get('upperLipLeft')
                              ? formatLipAnchorKeyString(lipPairSummary.pairMap.get('upperLipLeft')!)
                              : undefined,
                          },
                          {
                            key: 'upperLipRight',
                            label: lipPairSummary.coincidentUpperKeys.has('upperLipRight') ? '上外右·合' : '上外沿·右',
                            partnerKey: lipPairSummary.pairMap.get('upperLipRight')
                              ? formatLipAnchorKeyString(lipPairSummary.pairMap.get('upperLipRight')!)
                              : undefined,
                          },
                          ...(!lipPairSummary.hiddenCoincidentLowerKeys.has('lowerLipLeft')
                            ? [{ key: 'lowerLipLeft', label: '下外沿·左' }]
                            : []),
                          ...(!lipPairSummary.hiddenCoincidentLowerKeys.has('lowerLipRight')
                            ? [{ key: 'lowerLipRight', label: '下外沿·右' }]
                            : []),
                          ...fullLm.upperLipExtra.map((_, idx) => {
                            const k = `upperLipExtra:${idx}`;
                            const p = lipPairSummary.pairMap.get(k);
                            return {
                              key: k,
                              label: lipPairSummary.coincidentUpperKeys.has(k) ? `上外+${idx + 1}·合` : `上外+${idx + 1}`,
                              partnerKey: p ? formatLipAnchorKeyString(p) : undefined,
                            };
                          }),
                          ...fullLm.lowerLipExtra.flatMap((_, idx) => {
                            const k = `lowerLipExtra:${idx}`;
                            if (lipPairSummary.hiddenCoincidentLowerKeys.has(k)) return [];
                            return [{ key: k, label: `下外+${idx + 1}` }];
                          }),
                        ]
                      : []),
                    { key: 'chinJawLeft', label: '下颌·左' },
                    { key: 'chinLeft', label: '下巴·左' },
                    { key: 'chinBottom', label: '下巴' },
                    { key: 'chinRight', label: '下巴·右' },
                    { key: 'chinJawRight', label: '下颌·右' },
                  ];
                  return baseItems.map((item) => {
                    const active =
                      selectedAnchorKey === item.key ||
                      (item.partnerKey !== undefined && selectedAnchorKey === item.partnerKey);
                    return (
                      <button
                        key={item.key}
                        type="button"
                        onClick={() => onSelectAnchorKey(item.key)}
                        className={`min-h-[34px] rounded-lg px-2.5 py-1 text-[11px] font-medium whitespace-nowrap shrink-0 cursor-pointer ${
                          active
                            ? 'bg-sky-500 text-white font-bold'
                            : item.label.includes('·合')
                              ? 'bg-amber-500/20 text-amber-200'
                              : 'bg-white/10 text-slate-300 hover:bg-white/15'
                        }`}
                      >
                        {item.label}
                      </button>
                    );
                  });
                })()}
              </>
            )}

            {anchorOrganTab === 'eyes' && (
              <>
                <button
                  type="button"
                  onClick={() => {
                    onSelectAnchorKey(null);
                    onChangeNudgeTarget('eyes');
                  }}
                  className={`min-h-[34px] rounded-lg px-2.5 py-1 text-[11px] font-semibold whitespace-nowrap shrink-0 cursor-pointer ${
                    selectedAnchorKey === null && anchorNudgeTarget === 'eyes'
                      ? 'bg-sky-500 text-white'
                      : 'bg-white/10 text-slate-300'
                  }`}
                >
                  双眼整体
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onSelectAnchorKey(null);
                    onChangeNudgeTarget('leftEye');
                    setEyeEditSide('left');
                  }}
                  className={`min-h-[34px] rounded-lg px-2.5 py-1 text-[11px] font-semibold whitespace-nowrap shrink-0 cursor-pointer ${
                    selectedAnchorKey === null && anchorNudgeTarget === 'leftEye'
                      ? 'bg-purple-500 text-white'
                      : 'bg-white/10 text-slate-300'
                  }`}
                >
                  左眼整体
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onSelectAnchorKey(null);
                    onChangeNudgeTarget('rightEye');
                    setEyeEditSide('right');
                  }}
                  className={`min-h-[34px] rounded-lg px-2.5 py-1 text-[11px] font-semibold whitespace-nowrap shrink-0 cursor-pointer ${
                    selectedAnchorKey === null && anchorNudgeTarget === 'rightEye'
                      ? 'bg-purple-500 text-white'
                      : 'bg-white/10 text-slate-300'
                  }`}
                >
                  右眼整体
                </button>
                {[
                  { key: 'leftEye', label: '左眼球中心' },
                  { key: 'rightEye', label: '右眼球中心' },
                  ...(showFineEyeContour
                    ? [
                        { key: 'leftEyeOuter', label: '左眼外角' },
                        { key: 'leftEyeInner', label: '左眼内角' },
                        { key: 'leftEyeTop', label: '左眼上缘' },
                        { key: 'leftEyeBottom', label: '左眼下缘' },
                        { key: 'leftUpperLidQ1', label: 'L上Q1' },
                        { key: 'leftUpperLidQ2', label: 'L上Q2' },
                        { key: 'leftLowerLidQ1', label: 'L下Q1' },
                        { key: 'leftLowerLidQ2', label: 'L下Q2' },
                        { key: 'leftIrisTop', label: 'L虹膜上' },
                        { key: 'leftIrisBottom', label: 'L虹膜下' },
                        { key: 'leftIrisLeft', label: 'L虹膜左' },
                        { key: 'leftIrisRight', label: 'L虹膜右' },
                        ...(landmarks.leftUpperLidExtra ?? []).map((_, idx) => ({
                          key: `leftUpperLidExtra:${idx}`,
                          label: `L上+${idx + 1}`,
                        })),
                        ...(landmarks.leftLowerLidExtra ?? []).map((_, idx) => ({
                          key: `leftLowerLidExtra:${idx}`,
                          label: `L下+${idx + 1}`,
                        })),
                        { key: 'leftHiddenLidInner', label: 'L眼睑内' },
                        { key: 'leftHiddenLid', label: 'L眼睑中' },
                        { key: 'leftHiddenLidOuter', label: 'L眼睑外' },
                        ...(landmarks.leftHiddenLidExtra ?? []).map((_, idx) => ({
                          key: `leftHiddenLidExtra:${idx}`,
                          label: `L睑+${idx + 1}`,
                        })),
                        { key: 'rightEyeInner', label: '右眼内角' },
                        { key: 'rightEyeOuter', label: '右眼外角' },
                        { key: 'rightEyeTop', label: '右眼上缘' },
                        { key: 'rightEyeBottom', label: '右眼下缘' },
                        { key: 'rightUpperLidQ1', label: 'R上Q1' },
                        { key: 'rightUpperLidQ2', label: 'R上Q2' },
                        { key: 'rightLowerLidQ1', label: 'R下Q1' },
                        { key: 'rightLowerLidQ2', label: 'R下Q2' },
                        { key: 'rightIrisTop', label: 'R虹膜上' },
                        { key: 'rightIrisBottom', label: 'R虹膜下' },
                        { key: 'rightIrisLeft', label: 'R虹膜左' },
                        { key: 'rightIrisRight', label: 'R虹膜右' },
                        ...(landmarks.rightUpperLidExtra ?? []).map((_, idx) => ({
                          key: `rightUpperLidExtra:${idx}`,
                          label: `R上+${idx + 1}`,
                        })),
                        ...(landmarks.rightLowerLidExtra ?? []).map((_, idx) => ({
                          key: `rightLowerLidExtra:${idx}`,
                          label: `R下+${idx + 1}`,
                        })),
                        { key: 'rightHiddenLidInner', label: 'R眼睑内' },
                        { key: 'rightHiddenLid', label: 'R眼睑中' },
                        { key: 'rightHiddenLidOuter', label: 'R眼睑外' },
                        ...(landmarks.rightHiddenLidExtra ?? []).map((_, idx) => ({
                          key: `rightHiddenLidExtra:${idx}`,
                          label: `R睑+${idx + 1}`,
                        })),
                      ]
                    : []),
                ].map((item) => (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() => onSelectAnchorKey(item.key)}
                    className={`min-h-[34px] rounded-lg px-2.5 py-1 text-[11px] font-medium whitespace-nowrap shrink-0 cursor-pointer ${
                      selectedAnchorKey === item.key
                        ? 'bg-sky-500 text-white font-bold'
                        : 'bg-white/10 text-slate-300 hover:bg-white/15'
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
              </>
            )}

            {anchorOrganTab === 'eyebrows' && (
              <>
                <button
                  type="button"
                  onClick={() => onSelectAnchorKey(null)}
                  className={`min-h-[34px] rounded-lg px-2.5 py-1 text-[11px] font-semibold whitespace-nowrap shrink-0 cursor-pointer ${
                    selectedAnchorKey === null ? 'bg-indigo-500 text-white' : 'bg-white/10 text-slate-300'
                  }`}
                >
                  双眉整体
                </button>
                {[
                  { key: 'leftBrowInner', label: '左眉头' },
                  { key: 'leftBrowPeak', label: '左眉峰' },
                  { key: 'leftBrowTail', label: '左眉尾' },
                  ...(landmarks.leftBrowExtra ?? []).map((_, idx) => ({
                    key: `leftBrowExtra:${idx}`,
                    label: `左眉+${idx + 1}`,
                  })),
                  { key: 'rightBrowInner', label: '右眉头' },
                  { key: 'rightBrowPeak', label: '右眉峰' },
                  { key: 'rightBrowTail', label: '右眉尾' },
                  ...(landmarks.rightBrowExtra ?? []).map((_, idx) => ({
                    key: `rightBrowExtra:${idx}`,
                    label: `右眉+${idx + 1}`,
                  })),
                ].map((item) => (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() => onSelectAnchorKey(item.key)}
                    className={`min-h-[34px] rounded-lg px-2.5 py-1 text-[11px] font-medium whitespace-nowrap shrink-0 cursor-pointer ${
                      selectedAnchorKey === item.key
                        ? 'bg-indigo-500 text-white font-bold'
                        : 'bg-white/10 text-slate-300 hover:bg-white/15'
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
              </>
            )}

            {anchorOrganTab === 'chin' && (
              <>
                {[
                  { key: 'chinJawLeft', label: '左下颌角' },
                  { key: 'chinLeft', label: '左下巴侧' },
                  { key: 'chinBottom', label: '下巴底端 (主驱动)' },
                  { key: 'chinRight', label: '右下巴侧' },
                  { key: 'chinJawRight', label: '右下颌角' },
                ].map((item) => (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() => onSelectAnchorKey(item.key)}
                    className={`min-h-[34px] rounded-lg px-2.5 py-1 text-[11px] font-bold whitespace-nowrap shrink-0 cursor-pointer ${
                      selectedAnchorKey === item.key
                        ? 'bg-purple-500 text-white'
                        : 'bg-white/10 text-slate-300 hover:bg-white/15'
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => onSelectAnchorKey('throat')}
                  className={`min-h-[34px] rounded-lg px-3 py-1 text-[11px] font-bold whitespace-nowrap shrink-0 cursor-pointer ${
                    selectedAnchorKey === 'throat'
                      ? 'bg-teal-500 text-slate-950'
                      : 'bg-white/10 text-slate-200 hover:bg-white/15'
                  }`}
                >
                  喉咙/喉结 (说话微动)
                </button>
              </>
            )}

            {anchorOrganTab === 'glasses' && (
              <button
                type="button"
                onClick={() => {
                  onSelectAnchorKey(null);
                  onChangeNudgeTarget('glasses');
                }}
                className="min-h-[34px] rounded-lg bg-amber-500 px-3 py-1 text-[11px] font-bold text-slate-950 whitespace-nowrap shrink-0 cursor-pointer"
              >
                眼镜保护框 (双镜)
              </button>
            )}

            {anchorOrganTab === 'hair' && (
              <>
                {[
                  { key: 'hairTop', label: '头顶发旋' },
                  { key: 'hairLeft', label: '左发际' },
                  { key: 'hairRight', label: '右发际' },
                  { key: 'hairBangLeft', label: '左刘海' },
                  { key: 'hairBangCenter', label: '中刘海' },
                  { key: 'hairBangRight', label: '右刘海' },
                  { key: 'hairTipLeft', label: '左发梢' },
                  { key: 'hairTipRight', label: '右发梢' },
                  ...fullLm.hairExtra.map((_, idx) => ({
                    key: `hairExtra:${idx}`,
                    label: `发缘+${idx + 1}`,
                  })),
                ].map((item) => (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() => onSelectAnchorKey(item.key)}
                    className={`min-h-[34px] rounded-lg px-2.5 py-1 text-[11px] font-medium whitespace-nowrap shrink-0 cursor-pointer ${
                      selectedAnchorKey === item.key
                        ? 'bg-pink-500 text-white font-bold'
                        : 'bg-white/10 text-pink-200 hover:bg-white/15'
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
              </>
            )}

            {anchorOrganTab === 'face' && (
              <>
                <button
                  type="button"
                  onClick={() => onSelectAnchorKey(null)}
                  className={`min-h-[34px] rounded-lg px-2.5 py-1 text-[11px] font-semibold whitespace-nowrap shrink-0 cursor-pointer ${
                    selectedAnchorKey === null
                      ? 'bg-cyan-500 text-slate-950 font-bold'
                      : 'bg-white/10 text-slate-300 hover:bg-white/15'
                  }`}
                >
                  脸部整体
                </button>
                {[
                  { key: 'faceTop', label: '额顶' },
                  { key: 'faceTempleLeft', label: '左太阳穴' },
                  { key: 'faceTempleRight', label: '右太阳穴' },
                  { key: 'faceCheekLeft', label: '左脸颊' },
                  { key: 'faceCheekRight', label: '右脸颊' },
                  { key: 'chinJawLeft', label: '左下颌角' },
                  { key: 'chinLeft', label: '左下巴侧' },
                  { key: 'chinBottom', label: '下巴底' },
                  { key: 'chinRight', label: '右下巴侧' },
                  { key: 'chinJawRight', label: '右下颌角' },
                  ...fullLm.faceExtra.map((_, idx) => ({
                    key: `faceExtra:${idx}`,
                    label: `脸廓+${idx + 1}`,
                  })),
                ].map((item) => (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() => onSelectAnchorKey(item.key)}
                    className={`min-h-[34px] rounded-lg px-2.5 py-1 text-[11px] font-medium whitespace-nowrap shrink-0 cursor-pointer ${
                      selectedAnchorKey === item.key
                        ? 'bg-cyan-400 text-slate-950 font-bold'
                        : 'bg-white/10 text-cyan-200 hover:bg-white/15'
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
              </>
            )}

            {anchorOrganTab === 'body' && (() => {
              const bodyJointItems: Array<{ id: string; label: string }> = [
                { id: 'neck', label: 'Neck 颈' },
                { id: 'chest', label: 'Chest 胸' },
                { id: 'pelvis', label: 'Pelvis 骨盆' },
              ];
              if (bodyRig.partVisibility.leftArm) {
                bodyJointItems.push(
                  { id: 'l-shoulder-top', label: 'L上肩' },
                  { id: 'l-shoulder', label: 'L肩' },
                  { id: 'l-armpit', label: 'L腋下' },
                  { id: 'l-elbow', label: 'L肘' },
                  bodyDragMode === 'ik'
                    ? { id: 'ik-left', label: 'L IK腕' }
                    : { id: 'l-wrist', label: 'L腕' },
                );
                if (bodyDragMode !== 'ik') {
                  bodyJointItems.push({ id: 'l-palm', label: 'L手掌' });
                }
              }
              if (bodyRig.partVisibility.rightArm) {
                bodyJointItems.push(
                  { id: 'r-shoulder-top', label: 'R上肩' },
                  { id: 'r-shoulder', label: 'R肩' },
                  { id: 'r-armpit', label: 'R腋下' },
                  { id: 'r-elbow', label: 'R肘' },
                  bodyDragMode === 'ik'
                    ? { id: 'ik-right', label: 'R IK腕' }
                    : { id: 'r-wrist', label: 'R腕' },
                );
                if (bodyDragMode !== 'ik') {
                  bodyJointItems.push({ id: 'r-palm', label: 'R手掌' });
                }
              }
              if (bodyRig.anchors.leftLeg?.visible) {
                bodyJointItems.push(
                  { id: 'l-hip', label: 'L髋' },
                  { id: 'l-knee', label: 'L膝' },
                  { id: 'l-ankle', label: 'L踝' },
                  { id: 'l-foot', label: 'L脚' },
                );
              }
              if (bodyRig.anchors.rightLeg?.visible) {
                bodyJointItems.push(
                  { id: 'r-hip', label: 'R髋' },
                  { id: 'r-knee', label: 'R膝' },
                  { id: 'r-ankle', label: 'R踝' },
                  { id: 'r-foot', label: 'R脚' },
                );
              }
              return (
                <>
                  {bodyJointItems.map((item) => {
                    const active = selectedBodyAnchorId === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => onSelectBodyAnchorId?.(item.id)}
                        className={`min-h-[34px] rounded-lg px-2.5 py-1 text-[11px] font-semibold whitespace-nowrap shrink-0 cursor-pointer ${
                          active
                            ? 'bg-sky-500 text-white font-bold shadow-sm shadow-sky-500/30'
                            : 'bg-white/10 text-slate-300 hover:bg-white/15'
                        }`}
                      >
                        {item.label}
                      </button>
                    );
                  })}
                </>
              );
            })()}

            {anchorOrganTab === 'all' && (
              <>
                <button
                  type="button"
                  onClick={() => onSelectAnchorKey(null)}
                  className={`min-h-[34px] rounded-lg px-2.5 py-1 text-[11px] font-semibold whitespace-nowrap shrink-0 cursor-pointer ${
                    selectedAnchorKey === null ? 'bg-white/25 text-white' : 'bg-white/10 text-slate-300'
                  }`}
                >
                  全局模式
                </button>
                {ANCHOR_META.map((item) => (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() => onSelectAnchorKey(item.key)}
                    className={`min-h-[32px] rounded-lg px-2 py-1 text-[10.5px] font-medium whitespace-nowrap shrink-0 cursor-pointer ${
                      selectedAnchorKey === item.key
                        ? 'bg-sky-500 text-white font-bold'
                        : 'bg-white/10 text-slate-300 hover:bg-white/15'
                    }`}
                  >
                    {item.zh}
                  </button>
                ))}
              </>
            )}
          </div>
        </div>

        {/* 2) Precision D-Pad & Selected Anchor Status */}
        <div className="flex items-center justify-between gap-3 rounded-xl border border-white/10 bg-slate-950/65 p-2.5">
          <div className="grid grid-cols-3 gap-1 shrink-0">
            <span />
            <button
              type="button"
              onClick={() => onNudgeSelected(0, -nudgeStep)}
              aria-label="向上微调"
              className="flex h-11 w-11 sm:h-9 sm:w-9 items-center justify-center rounded-lg bg-white/10 text-white hover:bg-sky-500 active:scale-95 cursor-pointer touch-manipulation"
            >
              <ArrowUp className="h-4 w-4" />
            </button>
            <span />
            <button
              type="button"
              onClick={() => onNudgeSelected(-nudgeStep, 0)}
              aria-label="向左微调"
              className="flex h-11 w-11 sm:h-9 sm:w-9 items-center justify-center rounded-lg bg-white/10 text-white hover:bg-sky-500 active:scale-95 cursor-pointer touch-manipulation"
            >
              <ArrowLeft className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => onFocusActiveTarget()}
              title="聚焦选中目标 (G)"
              aria-label="聚焦"
              className="flex h-11 w-11 sm:h-9 sm:w-9 items-center justify-center rounded-lg bg-sky-500/25 text-sky-300 hover:bg-sky-500/45 active:scale-95 cursor-pointer touch-manipulation"
            >
              <Crosshair className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => onNudgeSelected(nudgeStep, 0)}
              aria-label="向右微调"
              className="flex h-11 w-11 sm:h-9 sm:w-9 items-center justify-center rounded-lg bg-white/10 text-white hover:bg-sky-500 active:scale-95 cursor-pointer touch-manipulation"
            >
              <ArrowRight className="h-4 w-4" />
            </button>
            <span />
            <button
              type="button"
              onClick={() => onNudgeSelected(0, nudgeStep)}
              aria-label="向下微调"
              className="flex h-11 w-11 sm:h-9 sm:w-9 items-center justify-center rounded-lg bg-white/10 text-white hover:bg-sky-500 active:scale-95 cursor-pointer touch-manipulation"
            >
              <ArrowDown className="h-4 w-4" />
            </button>
            <span />
          </div>

          <div className="flex-1 min-w-0">
            {anchorOrganTab === 'body' ? (
              selectedBodyAnchorId ? (
                <div
                  className={`rounded-lg border p-2 space-y-1.5 ${
                    selectionLocked
                      ? 'border-amber-400/60 bg-amber-950/35'
                      : 'border-sky-500/35 bg-sky-950/50'
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-1.5">
                    <span className="font-bold text-sky-300 truncate">
                      {BODY_JOINT_LABELS[selectedBodyAnchorId] || selectedBodyAnchorId}
                    </span>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => onToggleSelectionLocked?.()}
                        aria-pressed={selectionLocked}
                        className={`inline-flex items-center gap-1 rounded px-2 py-0.5 text-[10.5px] font-semibold cursor-pointer ${
                          selectionLocked
                            ? 'bg-amber-400 text-slate-950 font-bold'
                            : 'bg-white/10 text-slate-200 hover:bg-white/20'
                        }`}
                      >
                        {selectionLocked ? <Lock className="h-3 w-3" /> : <Unlock className="h-3 w-3" />}
                        <span>{selectionLocked ? '已锁定单点' : '锁定单点'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => onSelectBodyAnchorId?.(null)}
                        className="text-[10.5px] text-sky-300 underline hover:text-white shrink-0 cursor-pointer"
                      >
                        取消单选
                      </button>
                      {onResetSelectedAnchorToOrigin && (
                        <button
                          type="button"
                          onClick={onResetSelectedAnchorToOrigin}
                          title="恢复该关节点至初始原点坐标"
                          className="inline-flex items-center gap-0.5 text-[10.5px] text-amber-300 hover:text-amber-200 underline shrink-0 cursor-pointer"
                        >
                          <RotateCcw className="h-2.5 w-2.5" />
                          <span>恢复原位</span>
                        </button>
                      )}
                    </div>
                  </div>
                  {selectedBodyPt && (
                    <div className="grid grid-cols-2 gap-1.5 font-mono text-[11px]">
                      <div className="flex items-center justify-between rounded bg-white/5 px-1.5 py-1">
                        <span className="text-slate-400">X</span>
                        <span className="font-bold text-white">{selectedBodyPt.x.toFixed(1)}</span>
                        <div className="flex items-center gap-0.5">
                          <button
                            type="button"
                            onClick={() => onNudgeSelected(-nudgeStep, 0)}
                            className="h-6 w-6 rounded bg-white/10 hover:bg-sky-500 flex items-center justify-center cursor-pointer"
                          >
                            -
                          </button>
                          <button
                            type="button"
                            onClick={() => onNudgeSelected(nudgeStep, 0)}
                            className="h-6 w-6 rounded bg-white/10 hover:bg-sky-500 flex items-center justify-center cursor-pointer"
                          >
                            +
                          </button>
                        </div>
                      </div>
                      <div className="flex items-center justify-between rounded bg-white/5 px-1.5 py-1">
                        <span className="text-slate-400">Y</span>
                        <span className="font-bold text-white">{selectedBodyPt.y.toFixed(1)}</span>
                        <div className="flex items-center gap-0.5">
                          <button
                            type="button"
                            onClick={() => onNudgeSelected(0, -nudgeStep)}
                            className="h-6 w-6 rounded bg-white/10 hover:bg-sky-500 flex items-center justify-center cursor-pointer"
                          >
                            -
                          </button>
                          <button
                            type="button"
                            onClick={() => onNudgeSelected(0, nudgeStep)}
                            className="h-6 w-6 rounded bg-white/10 hover:bg-sky-500 flex items-center justify-center cursor-pointer"
                          >
                            +
                          </button>
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              ) : (
                <div className="space-y-1 pl-1">
                  <div className="text-[10.5px] text-slate-400">当前身体关节未选中</div>
                  <div className="text-xs font-bold text-rose-300">
                    请先点击上方关节按钮或画面关节点
                  </div>
                  <div className="text-[10px] text-slate-400">
                    选中单个关节点后，方向键将仅移动该点，可开启「锁定单点」防止误切选中
                  </div>
                </div>
              )
            ) : selectedAnchorKey ? (
              <div
                className={`rounded-lg border p-2 space-y-1.5 ${
                  selectionLocked
                    ? 'border-amber-400/60 bg-amber-950/35'
                    : 'border-sky-500/35 bg-sky-950/50'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-1.5">
                  <span className="font-bold text-sky-300 truncate">
                    {selectedMeta?.zh || getAnchorDisplayLabel(selectedAnchorKey)}
                  </span>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => onToggleSelectionLocked?.()}
                      aria-pressed={selectionLocked}
                      className={`inline-flex items-center gap-1 rounded px-2 py-0.5 text-[10.5px] font-semibold cursor-pointer ${
                        selectionLocked
                          ? 'bg-amber-400 text-slate-950 font-bold'
                          : 'bg-white/10 text-slate-200 hover:bg-white/20'
                      }`}
                    >
                      {selectionLocked ? <Lock className="h-3 w-3" /> : <Unlock className="h-3 w-3" />}
                      <span>{selectionLocked ? '已锁定单点' : '锁定单点'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onSelectAnchorKey(null)}
                      className="text-[10.5px] text-sky-300 underline hover:text-white shrink-0 cursor-pointer"
                    >
                      取消单选
                    </button>
                    {onResetSelectedAnchorToOrigin && (
                      <button
                        type="button"
                        onClick={onResetSelectedAnchorToOrigin}
                        title="恢复该锚点至初始原点坐标"
                        className="inline-flex items-center gap-0.5 text-[10.5px] text-amber-300 hover:text-amber-200 underline shrink-0 cursor-pointer"
                      >
                        <RotateCcw className="h-2.5 w-2.5" />
                        <span>恢复原位</span>
                      </button>
                    )}
                  </div>
                </div>
                {selectedPt && (
                  <div className="grid grid-cols-2 gap-1.5 font-mono text-[11px]">
                    <div className="flex items-center justify-between rounded bg-white/5 px-1.5 py-1">
                      <span className="text-slate-400">X</span>
                      <span className="font-bold text-white">{selectedPt.x.toFixed(1)}</span>
                      <div className="flex items-center gap-0.5">
                        <button
                          type="button"
                          onClick={() => onNudgeSelected(-nudgeStep, 0)}
                          className="h-6 w-6 rounded bg-white/10 hover:bg-sky-500 flex items-center justify-center cursor-pointer"
                        >
                          -
                        </button>
                        <button
                          type="button"
                          onClick={() => onNudgeSelected(nudgeStep, 0)}
                          className="h-6 w-6 rounded bg-white/10 hover:bg-sky-500 flex items-center justify-center cursor-pointer"
                        >
                          +
                        </button>
                      </div>
                    </div>
                    <div className="flex items-center justify-between rounded bg-white/5 px-1.5 py-1">
                      <span className="text-slate-400">Y</span>
                      <span className="font-bold text-white">{selectedPt.y.toFixed(1)}</span>
                      <div className="flex items-center gap-0.5">
                        <button
                          type="button"
                          onClick={() => onNudgeSelected(0, -nudgeStep)}
                          className="h-6 w-6 rounded bg-white/10 hover:bg-sky-500 flex items-center justify-center cursor-pointer"
                        >
                          -
                        </button>
                        <button
                          type="button"
                          onClick={() => onNudgeSelected(0, nudgeStep)}
                          className="h-6 w-6 rounded bg-white/10 hover:bg-sky-500 flex items-center justify-center cursor-pointer"
                        >
                          +
                        </button>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <div className="space-y-1 pl-1">
                <div className="text-[10.5px] text-slate-400">当前整体微调目标</div>
                <div className="text-xs font-bold text-emerald-300">
                  {anchorOrganTab === 'mouth'
                    ? '嘴巴整体 (+下巴联动)'
                    : anchorOrganTab === 'eyes'
                      ? anchorNudgeTarget === 'leftEye'
                        ? '左眼整体'
                        : anchorNudgeTarget === 'rightEye'
                          ? '右眼整体'
                          : '双眼整体'
                      : anchorOrganTab === 'eyebrows'
                        ? '双眉整体'
                        : anchorOrganTab === 'face'
                          ? '脸部轮廓整体 (防撕裂区)'
                          : anchorOrganTab === 'hair'
                            ? '头发锚点 (请先点选锚点)'
                            : anchorOrganTab === 'chin'
                              ? '下巴底端'
                              : anchorOrganTab === 'glasses'
                                ? '眼镜框整体'
                                : '当前部位整体'}
                </div>
                <div className="text-[10px] text-slate-400">
                  点击方向键或直接拖拽画布内彩色控制点
                </div>
              </div>
            )}
          </div>
        </div>

        {/* 2.5) Two-Point Multi-Anchor Batch Insertion Card */}
        {(anchorOrganTab === 'mouth' ||
          anchorOrganTab === 'eyes' ||
          anchorOrganTab === 'eyebrows' ||
          anchorOrganTab === 'face' ||
          anchorOrganTab === 'hair' ||
          anchorOrganTab === 'all') && (
          <div className="rounded-xl border border-emerald-500/30 bg-emerald-950/25 p-2.5 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-[11px] font-bold text-emerald-300">
                两点间批量加点 (A — B)
              </span>
              {selectedAnchorKey && (
                <button
                  type="button"
                  onClick={() => onTogglePickingSecondaryMode?.()}
                  className={`min-h-[30px] rounded-lg px-2.5 py-0.5 text-[10.5px] font-semibold cursor-pointer ${
                    pickingSecondaryMode
                      ? 'bg-emerald-400 text-slate-950 font-bold'
                      : 'bg-white/10 text-emerald-200 hover:bg-emerald-500/20'
                  }`}
                >
                  {pickingSecondaryMode ? '请在画面点选终点 B' : '选终点 B'}
                </button>
              )}
            </div>

            <div className="grid grid-cols-2 gap-1.5 text-[10.5px]">
              <div className="flex items-center justify-between rounded-lg bg-white/5 px-2 py-1.5 border border-sky-500/30">
                <span className="font-mono font-bold text-sky-300 mr-1">[A]</span>
                <span className="truncate text-white">
                  {selectedAnchorKey ? getAnchorDisplayLabel(selectedAnchorKey) : '先选起点'}
                </span>
              </div>
              <div className="flex items-center justify-between rounded-lg bg-white/5 px-2 py-1.5 border border-emerald-500/30">
                <span className="font-mono font-bold text-emerald-300 mr-1">[B]</span>
                <span className="truncate text-white">
                  {secondaryAnchorKey ? getAnchorDisplayLabel(secondaryAnchorKey) : '未选终点'}
                </span>
                {secondaryAnchorKey && (
                  <button
                    type="button"
                    onClick={() => onSelectSecondaryAnchorKey?.(null)}
                    className="ml-1 text-[10px] text-slate-400 hover:text-white cursor-pointer shrink-0"
                  >
                    清除
                  </button>
                )}
              </div>
            </div>

            {selectedAnchorKey && compatibleSecondaryKeys && compatibleSecondaryKeys.size > 0 && (
              <div className="flex items-center gap-1 overflow-x-auto no-scrollbar pb-0.5">
                <span className="text-[10px] text-slate-400 shrink-0">同轮廓点 B:</span>
                {Array.from(compatibleSecondaryKeys).map((candKey) => (
                  <button
                    key={candKey}
                    type="button"
                    onClick={() => onSelectSecondaryAnchorKey?.(candKey)}
                    className={`min-h-[28px] rounded px-2 py-0.5 text-[10.5px] font-medium whitespace-nowrap shrink-0 cursor-pointer ${
                      secondaryAnchorKey === candKey
                        ? 'bg-emerald-500 text-slate-950 font-bold'
                        : 'bg-white/10 text-emerald-200 hover:bg-emerald-500/20'
                    }`}
                  >
                    {getAnchorDisplayLabel(candKey)}
                  </button>
                ))}
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1">
                <span className="text-[10px] text-slate-400 mr-0.5">点数:</span>
                {[1, 2, 3, 4, 5, 6].map((cnt) => (
                  <button
                    key={cnt}
                    type="button"
                    disabled={Boolean(selectedAnchorKey && secondaryAnchorKey && cnt > maxMultiInsertable)}
                    onClick={() => onChangeMultiInsertCount?.(cnt)}
                    className={`min-h-[28px] min-w-[28px] rounded font-mono text-[11px] font-semibold cursor-pointer disabled:opacity-35 ${
                      multiInsertCount === cnt
                        ? 'bg-emerald-400 text-slate-950 font-bold'
                        : 'bg-white/10 text-slate-200 hover:bg-white/20'
                    }`}
                  >
                    {cnt}
                  </button>
                ))}
              </div>
              <button
                type="button"
                disabled={!selectedAnchorKey || !secondaryAnchorKey || maxMultiInsertable <= 0}
                onClick={() => onInsertMultipleBetweenPoints?.()}
                className="min-h-[34px] rounded-lg bg-emerald-500 px-3 py-1 text-[11px] font-bold text-slate-950 hover:bg-emerald-400 disabled:opacity-40 whitespace-nowrap shrink-0 cursor-pointer"
              >
                插入 {Math.min(multiInsertCount, Math.max(1, maxMultiInsertable || multiInsertCount))} 个新锚点
              </button>
            </div>
          </div>
        )}

        {/* 3) Visual Clarity / Fade Strip */}
        <div className="rounded-xl border border-white/10 bg-slate-950/45 p-2 space-y-2">
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => onSetFadeMode(fadeMode === 'subject' ? 'off' : 'subject')}
              aria-pressed={fadeMode === 'subject'}
              className={`min-h-[34px] rounded-lg px-2.5 py-1 text-[11px] font-semibold whitespace-nowrap shrink-0 cursor-pointer ${
                fadeMode === 'subject' ? 'bg-amber-400 text-slate-950' : 'bg-white/10 text-amber-200 hover:bg-amber-500/20'
              }`}
            >
              淡化主角
            </button>
            <button
              type="button"
              onClick={() => onSetFadeMode(fadeMode === 'anchors' ? 'off' : 'anchors')}
              aria-pressed={fadeMode === 'anchors'}
              className={`min-h-[34px] rounded-lg px-2.5 py-1 text-[11px] font-semibold whitespace-nowrap shrink-0 cursor-pointer ${
                fadeMode === 'anchors' ? 'bg-cyan-400 text-slate-950' : 'bg-white/10 text-cyan-200 hover:bg-cyan-500/20'
              }`}
            >
              淡化锚点
            </button>
            <button
              type="button"
              onClick={onToggleFadeEyes}
              aria-pressed={fadeEyes}
              className={`min-h-[34px] rounded-lg px-2.5 py-1 text-[11px] font-semibold whitespace-nowrap shrink-0 cursor-pointer ${
                fadeEyes ? 'bg-sky-400 text-slate-950' : 'bg-white/10 text-sky-200 hover:bg-sky-500/20'
              }`}
            >
              淡化眼睛
            </button>
            <button
              type="button"
              onClick={onToggleFadeMouth}
              aria-pressed={fadeMouth}
              className={`min-h-[34px] rounded-lg px-2.5 py-1 text-[11px] font-semibold whitespace-nowrap shrink-0 cursor-pointer ${
                fadeMouth ? 'bg-rose-400 text-slate-950' : 'bg-white/10 text-rose-200 hover:bg-rose-500/20'
              }`}
            >
              淡化嘴巴
            </button>
            <button
              type="button"
              onClick={onToggleAutoFocus}
              aria-pressed={autoFocusAnchor}
              className={`min-h-[34px] rounded-lg px-2.5 py-1 text-[11px] font-semibold whitespace-nowrap shrink-0 cursor-pointer ${
                autoFocusAnchor ? 'bg-sky-500 text-white' : 'bg-white/10 text-slate-300 hover:bg-white/15'
              }`}
            >
              自动聚焦 {autoFocusAnchor ? '开' : '关'}
            </button>
            {onToggleFreezeImageSway && (
              <button
                type="button"
                onClick={onToggleFreezeImageSway}
                aria-pressed={freezeImageSway}
                title="编辑锚点时一键禁止图片摆动"
                className={`min-h-[34px] rounded-lg px-2.5 py-1 text-[11px] font-semibold whitespace-nowrap shrink-0 cursor-pointer ${
                  freezeImageSway
                    ? 'bg-amber-400 text-slate-950 font-bold'
                    : 'bg-white/10 text-slate-300 hover:bg-white/15'
                }`}
              >
                禁止摆动 {freezeImageSway ? '开' : '关'}
              </button>
            )}
            {onToggleShowMeshOverlay && (
              <button
                type="button"
                onClick={onToggleShowMeshOverlay}
                aria-pressed={showMeshOverlay}
                title="实时显示面部/眼睑/嘴唇/手臂形变网格"
                className={`inline-flex min-h-[34px] items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-semibold whitespace-nowrap shrink-0 cursor-pointer ${
                  showMeshOverlay
                    ? 'bg-cyan-400 text-slate-950 font-bold'
                    : 'bg-white/10 text-cyan-200 hover:bg-cyan-500/20'
                }`}
              >
                <Grid3x3 className="h-3 w-3" />
                网格形变 {showMeshOverlay ? '开' : '关'}
              </button>
            )}
            {onTogglePreviewSpeakingDeform && (
              <button
                type="button"
                onClick={onTogglePreviewSpeakingDeform}
                aria-pressed={previewSpeakingDeform}
                title="开启实时说话/眨眼动态以便配合网格观察形变"
                className={`inline-flex min-h-[34px] items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-semibold whitespace-nowrap shrink-0 cursor-pointer ${
                  previewSpeakingDeform
                    ? 'bg-emerald-400 text-slate-950 font-bold'
                    : 'bg-white/10 text-emerald-200 hover:bg-emerald-500/20'
                }`}
              >
                <Mic className="h-3 w-3" />
                动态测试 {previewSpeakingDeform ? '开' : '关'}
              </button>
            )}
          </div>
          {fadeMode === 'subject' && (
            <div className="flex items-center gap-2 px-1">
              <span className="text-[10.5px] text-amber-200 whitespace-nowrap">底图亮度</span>
              <input
                type="range"
                min={0.1}
                max={0.9}
                step={0.05}
                value={protagonistOpacity}
                onChange={(e) => onChangeProtagonistOpacity(Number(e.target.value))}
                className="flex-1 h-1.5 accent-amber-400 cursor-pointer"
              />
              <span className="font-mono text-[10.5px] text-amber-200 tabular-nums">
                {Math.round(protagonistOpacity * 100)}%
              </span>
            </div>
          )}
          {fadeMode === 'anchors' && (
            <div className="flex items-center gap-2 px-1">
              <span className="text-[10.5px] text-cyan-200 whitespace-nowrap">锚点浓淡</span>
              <input
                type="range"
                min={0.05}
                max={0.85}
                step={0.05}
                value={anchorFadeOpacity}
                onChange={(e) => onChangeAnchorFadeOpacity(Number(e.target.value))}
                className="flex-1 h-1.5 accent-cyan-400 cursor-pointer"
              />
              <span className="font-mono text-[10.5px] text-cyan-200 tabular-nums">
                {Math.round(anchorFadeOpacity * 100)}%
              </span>
            </div>
          )}
        </div>

        {/* 4) Organ-Specific Controls */}
        {(anchorOrganTab === 'mouth' || anchorOrganTab === 'all') && (
          <div className="space-y-2.5">
            <div className="rounded-xl border border-emerald-500/25 bg-slate-950/55 p-2.5 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-[11px] font-bold text-emerald-300">嘴巴形态与整体调节</span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={onToggleSyncJawWithMouth}
                    className={`min-h-[32px] rounded-lg px-2 py-1 text-[11px] font-semibold whitespace-nowrap shrink-0 cursor-pointer ${
                      syncJawWithMouth ? 'bg-violet-500 text-white' : 'bg-white/10 text-slate-300'
                    }`}
                  >
                    +下巴联动 {syncJawWithMouth ? '开' : '关'}
                  </button>
                  <button
                    type="button"
                    onClick={onFocusMouthZoom}
                    className="min-h-[32px] rounded-lg bg-white/10 px-2 py-1 text-[11px] text-slate-200 hover:bg-white/20 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    对焦嘴部
                  </button>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[10.5px] text-slate-400">缩放:</span>
                {[
                  { label: '-10%', factor: 0.9 },
                  { label: '-5%', factor: 0.95 },
                  { label: '+5%', factor: 1.05 },
                  { label: '+10%', factor: 1.1 },
                ].map((s) => (
                  <button
                    key={s.label}
                    type="button"
                    onClick={() => onScaleMouth(s.factor)}
                    className="min-h-[34px] rounded-lg bg-emerald-500/20 px-2.5 py-1 font-mono text-[11px] font-semibold text-emerald-200 hover:bg-emerald-500/40 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    {s.label}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => onRotateSelected(-nudgeStep)}
                  className="min-h-[34px] inline-flex items-center gap-1 rounded-lg bg-white/10 px-2.5 py-1 font-mono text-[11px] hover:bg-white/20 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <RotateCcw className="h-3 w-3" />-{nudgeStep}°
                </button>
                <button
                  type="button"
                  onClick={() => onRotateSelected(nudgeStep)}
                  className="min-h-[34px] inline-flex items-center gap-1 rounded-lg bg-white/10 px-2.5 py-1 font-mono text-[11px] hover:bg-white/20 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <RotateCw className="h-3 w-3" />+{nudgeStep}°
                </button>
              </div>

              {/* 嘴唇外沿线锚点 (Outer Lip Border Contours) */}
              {(() => {
                const coincidentSummary = getCoincidentLipPairsSummary(fullLm);
                const coincidentCount = coincidentSummary.coincidentUpperKeys.size;
                const upperExtraCount = landmarks.upperLipExtra?.length ?? 0;
                const lowerExtraCount = landmarks.lowerLipExtra?.length ?? 0;
                const extraCount = upperExtraCount + lowerExtraCount;
                const lipCount = BASE_LIP_CONTOUR_ANCHORS + extraCount;
                const canAddLip = lipCount < MAX_LIP_CONTOUR_ANCHORS;
                const canRemoveLip = extraCount > 0;

                return (
                  <div className="rounded-xl border border-teal-500/30 bg-teal-950/20 p-2.5 space-y-2">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-1.5">
                        <span className="text-xs font-bold text-teal-300">
                          嘴唇外沿线锚点
                        </span>
                        <span className="rounded bg-teal-500/20 px-1.5 py-0.5 text-[10px] font-mono text-teal-300">
                          {lipCount}/{MAX_LIP_CONTOUR_ANCHORS} 点
                        </span>
                        {extraCount > 0 && (
                          <span className="text-[10px] text-slate-400">
                            (上+{upperExtraCount} / 下+{lowerExtraCount})
                          </span>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={onToggleDetailedLipAnchors}
                        className={`rounded px-2 py-0.5 text-[10px] font-semibold transition-colors cursor-pointer ${
                          showDetailedLipAnchors
                            ? 'bg-teal-500 text-white'
                            : 'bg-white/10 text-slate-300 hover:bg-white/20'
                        }`}
                      >
                        {showDetailedLipAnchors ? '精细外沿已开' : '显示精细外沿'}
                      </button>
                    </div>

                    <div className="text-[11px] text-slate-300 leading-snug">
                      外沿线决定说话时嘴唇唇峰、唇红缘与唇瓣张合轮廓。点击按钮或开启“沿线加点”可在唇弓上高精度插入控制锚点。
                    </div>

                    {/* Action buttons */}
                    <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                      <button
                        type="button"
                        onClick={onAddLipAnchorPair}
                        disabled={!canAddLip}
                        className="min-h-[32px] rounded-lg bg-teal-500/25 hover:bg-teal-500/40 border border-teal-500/40 px-2.5 py-1 text-[11px] font-semibold text-teal-200 disabled:opacity-40 whitespace-nowrap shrink-0 cursor-pointer transition-colors"
                        title="成对添加上唇与下唇对应外沿锚点"
                      >
                        +添加外沿点对
                      </button>

                      {onAddSingleLipAnchor && (
                        <>
                          <button
                            type="button"
                            onClick={() => onAddSingleLipAnchor('upper')}
                            disabled={!canAddLip}
                            className="min-h-[32px] rounded-lg bg-cyan-500/20 hover:bg-cyan-500/35 border border-cyan-500/30 px-2.5 py-1 text-[11px] font-semibold text-cyan-200 disabled:opacity-40 whitespace-nowrap shrink-0 cursor-pointer transition-colors"
                            title="仅在上唇外沿线（丘比特弓/唇峰）增加1个锚点"
                          >
                            +上唇外沿
                          </button>
                          <button
                            type="button"
                            onClick={() => onAddSingleLipAnchor('lower')}
                            disabled={!canAddLip}
                            className="min-h-[32px] rounded-lg bg-pink-500/20 hover:bg-pink-500/35 border border-pink-500/30 px-2.5 py-1 text-[11px] font-semibold text-pink-200 disabled:opacity-40 whitespace-nowrap shrink-0 cursor-pointer transition-colors"
                            title="仅在下唇外沿线下缘弧度增加1个锚点"
                          >
                            +下唇外沿
                          </button>
                        </>
                      )}

                      {onAddPresetOuterLipAnchors && canAddLip && (
                        <>
                          <button
                            type="button"
                            onClick={() => onAddPresetOuterLipAnchors(2)}
                            disabled={lipCount + 2 > MAX_LIP_CONTOUR_ANCHORS}
                            className="min-h-[32px] rounded-lg bg-white/10 hover:bg-white/15 px-2 py-1 text-[10px] font-medium text-slate-300 disabled:opacity-40 whitespace-nowrap shrink-0 cursor-pointer"
                            title="快速预设：增加2个外沿点（丘比特弓左右峰）"
                          >
                            +2点预设
                          </button>
                          <button
                            type="button"
                            onClick={() => onAddPresetOuterLipAnchors(4)}
                            disabled={lipCount + 4 > MAX_LIP_CONTOUR_ANCHORS}
                            className="min-h-[32px] rounded-lg bg-white/10 hover:bg-white/15 px-2 py-1 text-[10px] font-medium text-slate-300 disabled:opacity-40 whitespace-nowrap shrink-0 cursor-pointer"
                            title="快速预设：增加4个外沿点（高精细唇形）"
                          >
                            +4点精细
                          </button>
                        </>
                      )}

                      <button
                        type="button"
                        onClick={onToggleInsertLipPointMode}
                        disabled={!canAddLip}
                        className={`min-h-[32px] rounded-lg px-2.5 py-1 text-[11px] font-semibold whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-40 transition-colors ${
                          insertLipPointMode
                            ? 'bg-sky-500 text-white shadow-sm ring-1 ring-sky-300'
                            : 'bg-white/10 text-sky-200 hover:bg-sky-500/20'
                        }`}
                        title="开启后在画布唇线任意位置点击即可精准插入外沿锚点"
                      >
                        {insertLipPointMode ? '点击外沿线插入中...' : '沿外沿线点击加点'}
                      </button>

                      <button
                        type="button"
                        onClick={onRemoveLipAnchorPair}
                        disabled={!canRemoveLip}
                        className="min-h-[32px] rounded-lg bg-white/10 hover:bg-white/15 px-2.5 py-1 text-[11px] font-semibold text-slate-200 disabled:opacity-40 whitespace-nowrap shrink-0 cursor-pointer"
                        title="删除最近添加的一个外沿锚点"
                      >
                        -减外沿点
                      </button>

                      {onResetOuterLipContour && canRemoveLip && (
                        <button
                          type="button"
                          onClick={onResetOuterLipContour}
                          className="min-h-[32px] rounded-lg bg-red-500/15 hover:bg-red-500/25 border border-red-500/25 px-2 py-1 text-[10px] font-medium text-red-300 whitespace-nowrap shrink-0 cursor-pointer transition-colors"
                          title="清空所有后加的额外外沿点，恢复基础唇形"
                        >
                          重置外沿
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={onAlignLipSingleLine}
                        className={`min-h-[32px] rounded-lg px-2 py-1 text-[10px] font-medium whitespace-nowrap shrink-0 cursor-pointer ${
                          coincidentCount > 0
                            ? 'bg-amber-400 text-slate-950 font-bold'
                            : 'bg-white/10 text-amber-200 hover:bg-amber-500/20'
                        }`}
                        title="闭口状态时上下唇线完全重合为单线"
                      >
                        一键闭口重合
                      </button>

                      {coincidentCount > 0 && (
                        <button
                          type="button"
                          onClick={onSeparateCoincidentLips}
                          className="min-h-[32px] rounded-lg bg-pink-500/20 hover:bg-pink-500/30 px-2 py-1 text-[10px] font-medium text-pink-200 whitespace-nowrap shrink-0 cursor-pointer"
                        >
                          微分离
                        </button>
                      )}
                    </div>
                  </div>
                );
              })()}

              <div className="flex flex-wrap items-center gap-1.5 border-t border-white/10 pt-2">
                <button
                  type="button"
                  onClick={onToggleMouthPerspective}
                  className={`min-h-[36px] rounded-lg px-2.5 py-1 text-[11px] font-semibold whitespace-nowrap shrink-0 cursor-pointer ${
                    landmarks.mouthPerspective?.enabled
                      ? 'bg-cyan-400 text-slate-950 font-bold'
                      : 'bg-white/10 text-slate-200'
                  }`}
                >
                  侧颜透视 {landmarks.mouthPerspective?.enabled ? '开' : '关'}
                </button>
                <button
                  type="button"
                  onClick={onToggleVisemeTuneInEditor}
                  className={`min-h-[36px] rounded-lg px-2.5 py-1 text-[11px] font-semibold whitespace-nowrap shrink-0 cursor-pointer ${
                    showVisemeTuneInEditor
                      ? 'bg-indigo-500 text-white font-bold'
                      : 'bg-white/10 text-indigo-200'
                  }`}
                >
                  音素微调 {showVisemeTuneInEditor ? '开' : '关'}
                </button>
              </div>
            </div>

            {props.dentalConfig && props.onUpdateDentalConfig && (() => {
              const tc = clampTongueShapeConfig(
                props.dentalConfig.tongueConfig,
                props.dentalConfig.tongueStyle || 'anatomical'
              );
              const updateRestHeight = (nextHeight: number) => {
                const clamped = Math.max(-0.65, Math.min(0.65, nextHeight));
                props.onUpdateDentalConfig!((prev) => ({
                  ...prev,
                  tongueConfig: {
                    ...clampTongueShapeConfig(prev.tongueConfig, prev.tongueStyle || 'anatomical'),
                    restHeight: clamped,
                  },
                }));
              };
              return (
                <div className="rounded-xl border border-rose-500/35 bg-rose-950/30 p-2.5 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-1.5">
                    <span className="font-bold text-rose-200">
                      舌位单独控制 ({tc.restHeight >= 0 ? '+' : ''}
                      {Math.round(tc.restHeight * 100)}%)
                    </span>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          const nextActive = !oralDebugActive;
                          onSetOralDebugActive(nextActive);
                          if (nextActive) {
                            onSetOralDebugAutoCycle(false);
                            const openPreset = ORAL_VISEME_PRESETS.find((p) => p.id === 'aa');
                            if (openPreset) onSetOralDebugParams({ ...openPreset.pose });
                          }
                        }}
                        className={`min-h-[30px] rounded-lg px-2 py-0.5 text-[10.5px] font-semibold cursor-pointer ${
                          oralDebugActive
                            ? 'bg-emerald-400 text-slate-950 font-bold'
                            : 'bg-white/10 text-emerald-200'
                        }`}
                      >
                        {oralDebugActive ? '张口预览中' : '张口预览'}
                      </button>
                      <button
                        type="button"
                        onClick={() => updateRestHeight(0)}
                        className="min-h-[30px] rounded-lg bg-white/10 px-2 py-0.5 text-[10.5px] text-slate-300 cursor-pointer"
                      >
                        归零
                      </button>
                    </div>
                  </div>
                  <label className="flex flex-col gap-0.5">
                    <span className="flex justify-between text-[10px] text-slate-300">
                      <span>舌位高低 (Tongue Height，仅控制舌头图层，不影响上下牙位置)</span>
                      <span className="font-mono text-rose-300">
                        {tc.restHeight >= 0 ? '+' : ''}
                        {Math.round(tc.restHeight * 100)}%
                      </span>
                    </span>
                    <input
                      type="range"
                      min={-0.65}
                      max={0.65}
                      step={0.02}
                      value={tc.restHeight}
                      onChange={(e) => updateRestHeight(Number(e.target.value))}
                      className="accent-rose-400 h-1.5 cursor-pointer"
                    />
                  </label>
                </div>
              );
            })()}

            {landmarks.mouthPerspective?.enabled && (() => {
              const persp = getMouthPerspectiveConfig(landmarks);
              return (
                <div className="rounded-xl border border-cyan-500/35 bg-cyan-950/35 p-2.5 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-bold text-cyan-300">
                      侧颜透视 ({persp.yawDeg > 0 ? `+${persp.yawDeg}` : persp.yawDeg}°)
                    </span>
                    <button
                      type="button"
                      onClick={onAutoEstimateMouthPerspective}
                      className="min-h-[30px] rounded-lg bg-cyan-500/25 px-2.5 py-1 text-[10.5px] font-semibold text-cyan-200 whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      自动测算角度
                    </button>
                  </div>
                  <div className="flex flex-wrap gap-1">
                    {[
                      { label: '-90°', yaw: -90 },
                      { label: '-45°', yaw: -45 },
                      { label: '0°', yaw: 0 },
                      { label: '+45°', yaw: 45 },
                      { label: '+90°', yaw: 90 },
                    ].map((preset) => (
                      <button
                        key={preset.yaw}
                        type="button"
                        onClick={() => onUpdateMouthPerspective({ enabled: true, yawDeg: preset.yaw })}
                        className={`min-h-[30px] rounded px-2 py-0.5 font-mono text-[10.5px] cursor-pointer ${
                          Math.round(persp.yawDeg) === preset.yaw
                            ? 'bg-cyan-400 text-slate-950 font-bold'
                            : 'bg-white/10 text-slate-200'
                        }`}
                      >
                        {preset.label}
                      </button>
                    ))}
                  </div>
                  <div className="grid grid-cols-2 gap-2.5">
                    <label className="flex flex-col gap-0.5">
                      <span className="flex justify-between text-[10px] text-slate-300">
                        <span>偏航 Yaw</span>
                        <span className="font-mono text-cyan-300">{persp.yawDeg}°</span>
                      </span>
                      <input
                        type="range"
                        min={-90}
                        max={90}
                        step={1}
                        value={persp.yawDeg}
                        onChange={(e) =>
                          onUpdateMouthPerspective({ enabled: true, yawDeg: Number(e.target.value) })
                        }
                        className="accent-cyan-400 h-1.5 cursor-pointer"
                      />
                    </label>
                    <label className="flex flex-col gap-0.5">
                      <span className="flex justify-between text-[10px] text-slate-300">
                        <span>俯仰 Pitch</span>
                        <span className="font-mono text-cyan-300">{persp.pitchDeg}°</span>
                      </span>
                      <input
                        type="range"
                        min={-35}
                        max={35}
                        step={1}
                        value={persp.pitchDeg}
                        onChange={(e) =>
                          onUpdateMouthPerspective({ enabled: true, pitchDeg: Number(e.target.value) })
                        }
                        className="accent-cyan-400 h-1.5 cursor-pointer"
                      />
                    </label>
                    <label className="flex flex-col gap-0.5">
                      <span className="flex justify-between text-[10px] text-slate-300">
                        <span>下巴轨迹</span>
                        <span className="font-mono text-cyan-300">{Math.round(persp.jawFollowChin * 100)}%</span>
                      </span>
                      <input
                        type="range"
                        min={0}
                        max={1}
                        step={0.05}
                        value={persp.jawFollowChin}
                        onChange={(e) =>
                          onUpdateMouthPerspective({ enabled: true, jawFollowChin: Number(e.target.value) })
                        }
                        className="accent-cyan-400 h-1.5 cursor-pointer"
                      />
                    </label>
                    <label className="flex flex-col gap-0.5">
                      <span className="flex justify-between text-[10px] text-slate-300">
                        <span>齿舌转角</span>
                        <span className="font-mono text-cyan-300">{Math.round(persp.teethTongueSync * 100)}%</span>
                      </span>
                      <input
                        type="range"
                        min={0}
                        max={1}
                        step={0.05}
                        value={persp.teethTongueSync}
                        onChange={(e) =>
                          onUpdateMouthPerspective({ enabled: true, teethTongueSync: Number(e.target.value) })
                        }
                        className="accent-cyan-400 h-1.5 cursor-pointer"
                      />
                    </label>
                  </div>
                </div>
              );
            })()}

            {showVisemeTuneInEditor && (() => {
              const curVt: VisemeTuningEntry = {
                ...DEFAULT_VISEME_TUNING_ENTRY,
                ...(mouthExpressiveConfig.visemeTuning?.[selectedVisemeInEditor] ?? {}),
              };
              const updateVt = (patch: Partial<VisemeTuningEntry>) => {
                onUpdateMouthExpressiveConfig((prev) => ({
                  ...prev,
                  visemeTuning: {
                    ...(prev.visemeTuning ?? {}),
                    [selectedVisemeInEditor]: {
                      ...DEFAULT_VISEME_TUNING_ENTRY,
                      ...(prev.visemeTuning?.[selectedVisemeInEditor] ?? {}),
                      ...patch,
                    },
                  },
                }));
              };
              const resetVt = () => {
                onUpdateMouthExpressiveConfig((prev) => {
                  const nextMap = { ...(prev.visemeTuning ?? {}) };
                  delete nextMap[selectedVisemeInEditor];
                  return {
                    ...prev,
                    visemeTuning: Object.keys(nextMap).length > 0 ? nextMap : undefined,
                  };
                });
              };
              return (
                <div className="rounded-xl border border-indigo-500/40 bg-indigo-950/40 p-2.5 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-1.5">
                    <span className="font-bold text-indigo-300">音素口型微调</span>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          const nextActive = !oralDebugActive;
                          onSetOralDebugActive(nextActive);
                          if (nextActive) {
                            onSetOralDebugAutoCycle(false);
                            const matched = ORAL_VISEME_PRESETS.find((p) => p.id === selectedVisemeInEditor);
                            if (matched) onSetOralDebugParams({ ...matched.pose });
                          }
                        }}
                        className={`min-h-[30px] rounded-lg px-2 py-0.5 text-[10.5px] font-semibold cursor-pointer ${
                          oralDebugActive ? 'bg-emerald-400 text-slate-950 font-bold' : 'bg-white/10 text-emerald-200'
                        }`}
                      >
                        {oralDebugActive ? '静态预览中' : '静态预览'}
                      </button>
                      <button
                        type="button"
                        onClick={resetVt}
                        className="min-h-[30px] rounded-lg bg-white/10 px-2 py-0.5 text-[10.5px] text-slate-300 cursor-pointer"
                      >
                        重置
                      </button>
                    </div>
                  </div>
                  <div className="flex items-center gap-1 overflow-x-auto no-scrollbar pb-0.5">
                    {VISEME_TUNING_IDS.map((vid) => {
                      const presetMeta = ORAL_VISEME_PRESETS.find((p) => p.id === vid);
                      const ve = mouthExpressiveConfig.visemeTuning?.[vid];
                      const isDirty = Boolean(
                        ve &&
                          (Math.abs(ve.opennessScale - 1) > 0.005 ||
                            Math.abs(ve.widthScale - 1) > 0.005 ||
                            Math.abs(ve.roundnessOffset) > 0.005 ||
                            Math.abs(ve.tongueLiftOffset) > 0.005 ||
                            Math.abs(ve.tongueCurlOffset ?? 0) > 0.005 ||
                            Math.abs(ve.tongueBladeOffset ?? 0) > 0.005 ||
                            Math.abs(ve.tongueProtrusionOffset ?? 0) > 0.005)
                      );
                      return (
                        <button
                          key={vid}
                          type="button"
                          onClick={() => {
                            onSelectVisemeInEditor(vid);
                            if (oralDebugActive && presetMeta) {
                              onSetOralDebugAutoCycle(false);
                              onSetOralDebugParams({ ...presetMeta.pose });
                            }
                          }}
                          className={`min-h-[30px] rounded-lg px-2 py-0.5 text-[10.5px] font-semibold whitespace-nowrap shrink-0 cursor-pointer ${
                            selectedVisemeInEditor === vid
                              ? 'bg-indigo-400 text-slate-950'
                              : isDirty
                                ? 'bg-indigo-500/35 text-indigo-100 ring-1 ring-indigo-400/50'
                                : 'bg-white/10 text-slate-200'
                          }`}
                        >
                          {presetMeta?.label ?? vid.toUpperCase()}
                          {isDirty ? ' *' : ''}
                        </button>
                      );
                    })}
                  </div>
                  <div className="grid grid-cols-2 gap-2.5">
                    <label className="flex flex-col gap-0.5">
                      <span className="flex justify-between text-[10px] text-slate-300">
                        <span>张口幅度</span>
                        <span className="font-mono text-indigo-300">{Math.round(curVt.opennessScale * 100)}%</span>
                      </span>
                      <input
                        type="range"
                        min={0.5}
                        max={1.75}
                        step={0.02}
                        value={curVt.opennessScale}
                        onChange={(e) => updateVt({ opennessScale: Number(e.target.value) })}
                        className="accent-indigo-400 h-1.5 cursor-pointer"
                      />
                    </label>
                    <label className="flex flex-col gap-0.5">
                      <span className="flex justify-between text-[10px] text-slate-300">
                        <span>唇宽展合</span>
                        <span className="font-mono text-indigo-300">{Math.round(curVt.widthScale * 100)}%</span>
                      </span>
                      <input
                        type="range"
                        min={0.55}
                        max={1.65}
                        step={0.02}
                        value={curVt.widthScale}
                        onChange={(e) => updateVt({ widthScale: Number(e.target.value) })}
                        className="accent-indigo-400 h-1.5 cursor-pointer"
                      />
                    </label>
                    <label className="flex flex-col gap-0.5">
                      <span className="flex justify-between text-[10px] text-slate-300">
                        <span>圆拢度</span>
                        <span className="font-mono text-indigo-300">{Math.round(curVt.roundnessOffset * 100)}%</span>
                      </span>
                      <input
                        type="range"
                        min={-0.45}
                        max={0.55}
                        step={0.02}
                        value={curVt.roundnessOffset}
                        onChange={(e) => updateVt({ roundnessOffset: Number(e.target.value) })}
                        className="accent-indigo-400 h-1.5 cursor-pointer"
                      />
                    </label>
                    <label className="flex flex-col gap-0.5">
                      <span className="flex justify-between text-[10px] text-slate-300">
                        <span>舌尖抬升</span>
                        <span className="font-mono text-indigo-300">{curVt.tongueLiftOffset >= 0 ? '+' : ''}{Math.round(curVt.tongueLiftOffset * 100)}%</span>
                      </span>
                      <input
                        type="range"
                        min={-0.6}
                        max={0.75}
                        step={0.02}
                        value={curVt.tongueLiftOffset}
                        onChange={(e) => updateVt({ tongueLiftOffset: Number(e.target.value) })}
                        className="accent-indigo-400 h-1.5 cursor-pointer"
                      />
                    </label>
                    <label className="flex flex-col gap-0.5">
                      <span className="flex justify-between text-[10px] text-slate-300">
                        <span>卷舌曲度</span>
                        <span className="font-mono text-indigo-300">{(curVt.tongueCurlOffset ?? 0) >= 0 ? '+' : ''}{Math.round((curVt.tongueCurlOffset ?? 0) * 100)}%</span>
                      </span>
                      <input
                        type="range"
                        min={-0.6}
                        max={0.75}
                        step={0.02}
                        value={curVt.tongueCurlOffset ?? 0}
                        onChange={(e) => updateVt({ tongueCurlOffset: Number(e.target.value) })}
                        className="accent-indigo-400 h-1.5 cursor-pointer"
                      />
                    </label>
                    <label className="flex flex-col gap-0.5">
                      <span className="flex justify-between text-[10px] text-slate-300">
                        <span>舌面贴腭</span>
                        <span className="font-mono text-indigo-300">{(curVt.tongueBladeOffset ?? 0) >= 0 ? '+' : ''}{Math.round((curVt.tongueBladeOffset ?? 0) * 100)}%</span>
                      </span>
                      <input
                        type="range"
                        min={-0.6}
                        max={0.75}
                        step={0.02}
                        value={curVt.tongueBladeOffset ?? 0}
                        onChange={(e) => updateVt({ tongueBladeOffset: Number(e.target.value) })}
                        className="accent-indigo-400 h-1.5 cursor-pointer"
                      />
                    </label>
                    <label className="flex flex-col gap-0.5 col-span-2">
                      <span className="flex justify-between text-[10px] text-slate-300">
                        <span>吐舌伸出</span>
                        <span className="font-mono text-indigo-300">{(curVt.tongueProtrusionOffset ?? 0) >= 0 ? '+' : ''}{Math.round((curVt.tongueProtrusionOffset ?? 0) * 100)}%</span>
                      </span>
                      <input
                        type="range"
                        min={-0.6}
                        max={0.75}
                        step={0.02}
                        value={curVt.tongueProtrusionOffset ?? 0}
                        onChange={(e) => updateVt({ tongueProtrusionOffset: Number(e.target.value) })}
                        className="accent-indigo-400 h-1.5 cursor-pointer"
                      />
                    </label>
                  </div>
                </div>
              );
            })()}
          </div>
        )}

        {(anchorOrganTab === 'face' || anchorOrganTab === 'all') && (
          <div className="space-y-2.5">
            <div className="rounded-xl border border-cyan-500/35 bg-slate-950/60 p-2.5 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  <span className="font-bold text-cyan-300">
                    脸部外轮廓刚性边界 ({10 + fullLm.faceExtra.length} 点 · 附加 {fullLm.faceExtra.length}/{MAX_FACE_EXTRA})
                  </span>
                </div>
                <button
                  type="button"
                  onClick={onResetFaceAnchors}
                  className="min-h-[32px] rounded-lg bg-white/10 px-2.5 py-1 text-[11px] text-slate-200 hover:bg-white/20 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  重置脸廓锚点
                </button>
              </div>
              <p className="text-[10.5px] leading-relaxed text-slate-300/90">
                用蓝绿色虚线紧贴左右脸颊、太阳穴、额顶与下颌贴合面部外缘。轮廓线内部会在转头/点头时整体刚性协同移动，线外平滑渐弱至背景，杜绝边缘与下颌撕裂。
              </p>
              <div className="flex flex-wrap items-center gap-1.5 border-t border-white/10 pt-2">
                <button
                  type="button"
                  onClick={onAddFaceAnchor}
                  disabled={fullLm.faceExtra.length >= MAX_FACE_EXTRA}
                  className="min-h-[34px] rounded-lg bg-cyan-500/25 px-2.5 py-1 text-[11px] font-semibold text-cyan-200 disabled:opacity-40 cursor-pointer"
                >
                  + 加脸廓点
                </button>
                <button
                  type="button"
                  onClick={onToggleInsertFacePointMode}
                  disabled={fullLm.faceExtra.length >= MAX_FACE_EXTRA}
                  className={`min-h-[34px] rounded-lg px-2.5 py-1 text-[11px] font-semibold disabled:opacity-40 cursor-pointer ${
                    insertFacePointMode
                      ? 'bg-cyan-400 text-slate-950 font-bold'
                      : 'bg-white/10 text-cyan-200 hover:bg-cyan-500/20'
                  }`}
                >
                  {insertFacePointMode ? '点线加点中...' : '沿脸廓线点击加点'}
                </button>
                <button
                  type="button"
                  onClick={onRemoveFaceAnchor}
                  disabled={fullLm.faceExtra.length === 0}
                  className="min-h-[34px] rounded-lg bg-white/10 px-2.5 py-1 text-[11px] font-semibold text-slate-200 disabled:opacity-40 cursor-pointer"
                >
                  - 减点
                </button>
                <button
                  type="button"
                  onClick={() => onScaleFace?.(0.96)}
                  className="min-h-[34px] rounded-lg bg-white/10 px-2.5 py-1 text-[11px] font-semibold text-slate-200 hover:bg-white/20 cursor-pointer"
                >
                  轮廓收窄 -4%
                </button>
                <button
                  type="button"
                  onClick={() => onScaleFace?.(1.04)}
                  className="min-h-[34px] rounded-lg bg-white/10 px-2.5 py-1 text-[11px] font-semibold text-slate-200 hover:bg-white/20 cursor-pointer"
                >
                  轮廓外扩 +4%
                </button>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 border-t border-white/10 pt-2">
                <label className="flex flex-col gap-1">
                  <div className="flex items-center justify-between text-[10.5px]">
                    <span className="text-cyan-200">刚性外扩保护边距</span>
                    <span className="font-mono text-cyan-200 tabular-nums">
                      {Math.round(landmarks.faceRigidMargin ?? 8)} px
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={48}
                    step={2}
                    value={landmarks.faceRigidMargin ?? 8}
                    onChange={(e) =>
                      onUpdateFaceWarpParams?.({ faceRigidMargin: Number(e.target.value) })
                    }
                    className="h-1.5 accent-cyan-400 cursor-pointer"
                  />
                </label>
                <label className="flex flex-col gap-1">
                  <div className="flex items-center justify-between text-[10.5px]">
                    <span className="text-cyan-200">边缘防撕裂羽化带</span>
                    <span className="font-mono text-cyan-200 tabular-nums">
                      {(landmarks.faceFeatherScale ?? 1).toFixed(2)}x
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0.5}
                    max={2.0}
                    step={0.05}
                    value={landmarks.faceFeatherScale ?? 1}
                    onChange={(e) =>
                      onUpdateFaceWarpParams?.({ faceFeatherScale: Number(e.target.value) })
                    }
                    className="h-1.5 accent-cyan-400 cursor-pointer"
                  />
                </label>
              </div>
            </div>
          </div>
        )}

        {(anchorOrganTab === 'hair' || anchorOrganTab === 'all') && (
          <div className="space-y-2.5">
            <div className="rounded-xl border border-pink-500/30 bg-slate-950/55 p-2.5 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-bold text-pink-300">
                  头发轮廓与发际线精调 ({fullLm.hairExtra.length}/{MAX_HAIR_EXTRA})
                </span>
                <button
                  type="button"
                  onClick={onResetHairAnchors}
                  className="min-h-[32px] rounded-lg bg-white/10 px-2.5 py-1 text-[11px] text-slate-200 hover:bg-white/20 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  重置头发锚点
                </button>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                {[
                  { key: 'hairTop', zh: '头顶发旋' },
                  { key: 'hairLeft', zh: '左发际' },
                  { key: 'hairRight', zh: '右发际' },
                  { key: 'hairBangLeft', zh: '左刘海' },
                  { key: 'hairBangCenter', zh: '前额刘海' },
                  { key: 'hairBangRight', zh: '右刘海' },
                  { key: 'hairTipLeft', zh: '左发梢' },
                  { key: 'hairTipRight', zh: '右发梢' },
                  ...fullLm.hairExtra.map((_, idx) => ({
                    key: `hairExtra:${idx}`,
                    zh: `发缘+${idx + 1}`,
                  })),
                ].map((item) => (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() => onSelectAnchorKey(item.key)}
                    className={`min-h-[32px] rounded-lg px-2.5 py-1 text-[11px] font-semibold cursor-pointer ${
                      selectedAnchorKey === item.key ? 'bg-pink-500 text-white font-bold' : 'bg-white/10 text-pink-200'
                    }`}
                  >
                    {item.zh}
                  </button>
                ))}
              </div>
              <div className="flex flex-wrap items-center gap-1.5 border-t border-white/10 pt-2">
                <button
                  type="button"
                  onClick={onAddHairAnchor}
                  disabled={fullLm.hairExtra.length >= MAX_HAIR_EXTRA}
                  className="min-h-[34px] rounded-lg bg-pink-500/25 px-2.5 py-1 text-[11px] font-semibold text-pink-200 disabled:opacity-40 cursor-pointer"
                >
                  + 加发际边缘点
                </button>
                <button
                  type="button"
                  onClick={onRemoveHairAnchor}
                  disabled={fullLm.hairExtra.length === 0}
                  className="min-h-[34px] rounded-lg bg-white/10 px-2.5 py-1 text-[11px] font-semibold text-slate-200 disabled:opacity-40 cursor-pointer"
                >
                  - 减点
                </button>
              </div>
              <div className="flex items-center gap-2 pt-1">
                <span className="text-[10.5px] text-pink-200 whitespace-nowrap">头发摆动强度</span>
                <input
                  type="range"
                  min={0}
                  max={1.5}
                  step={0.05}
                  value={landmarks.hairSwayIntensity ?? 0.45}
                  onChange={(e) => onUpdateHairSway?.(Number(e.target.value))}
                  className="flex-1 h-1.5 accent-pink-400 cursor-pointer"
                />
                <span className="font-mono text-[10.5px] text-pink-200 tabular-nums">
                  {Math.round((landmarks.hairSwayIntensity ?? 0.45) * 100)}%
                </span>
              </div>
            </div>
          </div>
        )}

        {/* Head-Turn Debug Studio Card (available across editor tabs) */}
        {headTurnDebug && (
          <div className="rounded-xl border border-violet-500/35 bg-violet-950/35 p-2.5 space-y-2 mt-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-bold text-violet-300">转头与三维视角调试</span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => onUpdateHeadTurnDebug?.({ autoSweep: !headTurnDebug.autoSweep })}
                  className={`min-h-[30px] rounded-lg px-2.5 py-0.5 text-[10.5px] font-semibold cursor-pointer ${
                    headTurnDebug.autoSweep ? 'bg-emerald-400 text-slate-950 font-bold' : 'bg-white/10 text-emerald-200'
                  }`}
                >
                  自动转头摆动 (Auto) {headTurnDebug.autoSweep ? '开' : '关'}
                </button>
                <button
                  type="button"
                  onClick={() => onUpdateHeadTurnDebug?.({ yaw: 0, pitch: 0, rollDeg: 0, autoSweep: false })}
                  className="min-h-[30px] rounded-lg bg-white/10 px-2 py-0.5 text-[10.5px] text-slate-300 cursor-pointer"
                >
                  归位正视
                </button>
              </div>
            </div>
            <div className="flex flex-wrap gap-1">
              {[
                { label: '正视', yaw: 0, pitch: 0, roll: 0 },
                { label: '左转', yaw: -0.75, pitch: 0, roll: -3 },
                { label: '右转', yaw: 0.75, pitch: 0, roll: 3 },
                { label: '仰头', yaw: 0, pitch: 0.7, roll: 0 },
                { label: '低头', yaw: 0, pitch: -0.7, roll: 0 },
              ].map((p) => (
                <button
                  key={p.label}
                  type="button"
                  onClick={() => onUpdateHeadTurnDebug?.({ yaw: p.yaw, pitch: p.pitch, rollDeg: p.roll, enabled: true })}
                  className="min-h-[28px] rounded px-2 py-0.5 font-mono text-[10.5px] bg-white/10 text-violet-200 hover:bg-violet-500/20 cursor-pointer"
                >
                  {p.label}
                </button>
              ))}
            </div>
            <div className="grid grid-cols-3 gap-2">
              <label className="flex flex-col gap-0.5">
                <span className="flex justify-between text-[10px] text-slate-300">
                  <span>左右转头</span>
                  <span className="font-mono text-violet-300">{Math.round(headTurnDebug.yaw * 100)}%</span>
                </span>
                <input
                  type="range"
                  min={-0.95}
                  max={0.95}
                  step={0.05}
                  value={headTurnDebug.yaw}
                  onChange={(e) => onUpdateHeadTurnDebug?.({ enabled: true, yaw: Number(e.target.value) })}
                  className="accent-violet-400 h-1.5 cursor-pointer"
                />
              </label>
              <label className="flex flex-col gap-0.5">
                <span className="flex justify-between text-[10px] text-slate-300">
                  <span>抬头低头</span>
                  <span className="font-mono text-violet-300">{Math.round(headTurnDebug.pitch * 100)}%</span>
                </span>
                <input
                  type="range"
                  min={-0.95}
                  max={0.95}
                  step={0.05}
                  value={headTurnDebug.pitch}
                  onChange={(e) => onUpdateHeadTurnDebug?.({ enabled: true, pitch: Number(e.target.value) })}
                  className="accent-violet-400 h-1.5 cursor-pointer"
                />
              </label>
              <label className="flex flex-col gap-0.5">
                <span className="flex justify-between text-[10px] text-slate-300">
                  <span>歪头 Roll</span>
                  <span className="font-mono text-violet-300">{headTurnDebug.rollDeg}°</span>
                </span>
                <input
                  type="range"
                  min={-15}
                  max={15}
                  step={1}
                  value={headTurnDebug.rollDeg}
                  onChange={(e) => onUpdateHeadTurnDebug?.({ enabled: true, rollDeg: Number(e.target.value) })}
                  className="accent-violet-400 h-1.5 cursor-pointer"
                />
              </label>
            </div>
          </div>
        )}

        {(anchorOrganTab === 'eyes' || anchorOrganTab === 'all') && (
          <div className="space-y-2.5">
            {/* Card 0: Eye Blink & Render Mode Selector */}
            <div className="rounded-xl border border-indigo-500/40 bg-slate-950/70 p-3 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-bold text-indigo-300">眼睛驱动与眨眼方案</span>
                <span className="rounded bg-indigo-500/20 px-2 py-0.5 text-[10px] font-semibold text-indigo-200">
                  {isNativeLid ? '原眼保留 · 无假眼球' : '合成眼球 · 覆盖重绘'}
                </span>
              </div>

              {/* Mode switch buttons */}
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() =>
                    onUpdateEyeCustomConfig(
                      (cur) => ({ ...cur, eyeRenderMode: 'native-lid' }),
                      effectiveEyeSide
                    )
                  }
                  className={`flex flex-col items-start gap-1 rounded-lg border p-2 text-left transition-colors cursor-pointer ${
                    isNativeLid
                      ? 'border-emerald-500/80 bg-emerald-950/45 text-white ring-1 ring-emerald-500/50'
                      : 'border-white/10 bg-white/5 text-slate-300 hover:bg-white/10'
                  }`}
                >
                  <div className="flex items-center gap-1.5 text-xs font-bold text-emerald-400">
                    <span>原眼直驱眨眼</span>
                    <span className="text-[9px] px-1 py-0.2 rounded bg-emerald-500/20 text-emerald-200">推荐</span>
                  </div>
                  <p className="text-[10px] text-slate-300 leading-tight">
                    100%保留原图眼睛不遮挡。只在原眼和上眼睑加锚点实现逼真眨眼。
                  </p>
                </button>

                <button
                  type="button"
                  onClick={() =>
                    onUpdateEyeCustomConfig(
                      (cur) => ({ ...cur, eyeRenderMode: 'overlay' }),
                      effectiveEyeSide
                    )
                  }
                  className={`flex flex-col items-start gap-1 rounded-lg border p-2 text-left transition-colors cursor-pointer ${
                    !isNativeLid
                      ? 'border-purple-500/80 bg-purple-950/45 text-white ring-1 ring-purple-500/50'
                      : 'border-white/10 bg-white/5 text-slate-300 hover:bg-white/10'
                  }`}
                >
                  <div className="flex items-center gap-1.5 text-xs font-bold text-purple-400">
                    <span>覆盖重绘眼球</span>
                  </div>
                  <p className="text-[10px] text-slate-300 leading-tight">
                    覆盖虚拟巩膜与虹膜，支持独立眼球变色与瞳孔大范围转动。
                  </p>
                </button>
              </div>

              {/* Native Lid Mode Dedicated Toolbar */}
              {isNativeLid && (
                <div className="space-y-2 rounded-lg border border-emerald-500/30 bg-emerald-950/25 p-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-1.5 text-[11px]">
                    <span className="font-semibold text-emerald-300">
                      原眼眨眼锚点 (当前: {effectiveEyeSide === 'right' ? '右眼' : '左眼'})
                    </span>
                    {/* Hold to test blink button */}
                    <button
                      type="button"
                      onPointerDown={() => onHoldPreviewBlink?.(true)}
                      onPointerUp={() => onHoldPreviewBlink?.(false)}
                      onPointerLeave={() => onHoldPreviewBlink?.(false)}
                      className={`min-h-[28px] rounded-md px-2.5 py-0.5 text-[10.5px] font-bold select-none cursor-pointer transition-colors ${
                        previewBlinkHold
                          ? 'bg-amber-400 text-slate-950 shadow-md'
                          : 'bg-emerald-500 text-slate-950 hover:bg-emerald-400'
                      }`}
                    >
                      {previewBlinkHold ? '正在测试眨眼闭合...' : '按住测试眨眼'}
                    </button>
                  </div>

                  {/* Dual anchor controllers: 1. 可见眼球轮廓 / 2. 不可见眼睑部位 */}
                  <div className="space-y-2 pt-1 border-t border-emerald-500/20">
                    {/* Sub-panel 1: 可见眼球轮廓 */}
                    <div className="flex flex-wrap items-center justify-between gap-1 text-[10.5px]">
                      <span className="font-medium text-slate-200">
                        1. 可见眼球轮廓 ({effectiveEyeSide === 'right' ? rightEyeCnt : leftEyeCnt}/{MAX_EYE_CONTOUR_ANCHORS_PER_EYE})
                      </span>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => onAddEyeContourAnchor(effectiveEyeSide === 'right' ? 'right' : 'left')}
                          className="rounded bg-emerald-500/25 px-2 py-0.5 text-[10px] text-emerald-200 hover:bg-emerald-500/35 cursor-pointer"
                        >
                          +加眼眶点
                        </button>
                        <button
                          type="button"
                          onClick={() => onRemoveEyeContourAnchor(effectiveEyeSide === 'right' ? 'right' : 'left')}
                          className="rounded bg-white/10 px-2 py-0.5 text-[10px] text-slate-200 hover:bg-white/15 cursor-pointer"
                        >
                          -减点
                        </button>
                        <button
                          type="button"
                          onClick={onToggleInsertEyePointMode}
                          className={`rounded px-2 py-0.5 text-[10px] font-semibold cursor-pointer ${
                            insertEyePointMode ? 'bg-amber-400 text-slate-950' : 'bg-white/10 text-cyan-200'
                          }`}
                        >
                          点线加点
                        </button>
                      </div>
                    </div>

                    {/* Sub-panel 2: 不可见眼睑部位 (上眼睑真皮) */}
                    <div className="flex flex-wrap items-center justify-between gap-1 text-[10.5px]">
                      <span className="font-medium text-amber-300">
                        2. 不可见眼睑部位 ({effectiveEyeSide === 'right' ? rightHiddenLidCnt : leftHiddenLidCnt}/{MAX_HIDDEN_LID_ANCHORS_PER_EYE})
                      </span>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => onAddHiddenLidAnchor?.(effectiveEyeSide === 'right' ? 'right' : 'left')}
                          className="rounded bg-amber-500/25 px-2 py-0.5 text-[10px] text-amber-200 hover:bg-amber-500/35 cursor-pointer"
                        >
                          +加眼睑点
                        </button>
                        <button
                          type="button"
                          onClick={() => onRemoveHiddenLidAnchor?.(effectiveEyeSide === 'right' ? 'right' : 'left')}
                          className="rounded bg-white/10 px-2 py-0.5 text-[10px] text-slate-200 hover:bg-white/15 cursor-pointer"
                        >
                          -减眼睑点
                        </button>
                        <button
                          type="button"
                          onClick={onToggleInsertHiddenLidPointMode}
                          className={`rounded px-2 py-0.5 text-[10px] font-semibold cursor-pointer ${
                            insertHiddenLidPointMode ? 'bg-amber-400 text-slate-950' : 'bg-white/10 text-amber-200'
                          }`}
                        >
                          点线加眼睑点
                        </button>
                      </div>
                    </div>
                  </div>

                  <p className="text-[10px] text-slate-300 leading-relaxed">
                    提示：绿色线是可见眼眶轮廓，橙色虚线是隐藏上眼睑皮褶基准线。眨眼时，系统提取两线之间的真皮平滑覆盖原眼并闭合。
                  </p>
                </div>
              )}
            </div>

            {/* Card 1: Eyeball Placement & Sliders (shown when overlay mode is selected) */}
            {!isNativeLid && (
              <div className="rounded-xl border border-sky-500/35 bg-slate-950/60 p-3 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-bold text-sky-300">新手眼部定位与大小</span>
                  <button
                    type="button"
                    onClick={() =>
                      onToggleSyncBothEyes(
                        !(landmarks.syncBothEyes !== false),
                        effectiveEyeSide === 'right' ? 'right' : 'left'
                      )
                    }
                    className={`min-h-[30px] rounded-lg px-2.5 py-0.5 text-[10.5px] font-semibold whitespace-nowrap shrink-0 cursor-pointer ${
                      landmarks.syncBothEyes !== false
                        ? 'bg-cyan-500 text-white'
                        : 'bg-amber-500/25 text-amber-200'
                    }`}
                  >
                    {landmarks.syncBothEyes !== false ? '双眼同步' : '左右独立'}
                  </button>
                </div>

                <p className="text-[11px] leading-relaxed text-slate-300">
                  拖动画面眼球圆心即可定位，拖动边缘小点或滑动下方滑块即可调大小。
                </p>

                {/* Step 1: Placement & Focus */}
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={onStartPlaceEyes}
                    className={`min-h-[34px] rounded-lg px-2.5 py-1 text-[11px] font-semibold cursor-pointer ${
                      placingEyeStep !== 'idle'
                        ? 'bg-purple-500 text-white'
                        : 'bg-purple-500/25 text-purple-200 hover:bg-purple-500/35'
                    }`}
                  >
                    {placingEyeStep === 'left'
                      ? '点画面左眼 (1/2)'
                      : placingEyeStep === 'right'
                        ? '点画面右眼 (2/2)'
                        : '点画面定双眼'}
                  </button>
                  <button
                    type="button"
                    onClick={onStartPlaceLeftEye}
                    className={`min-h-[34px] rounded-lg px-2.5 py-1 text-[11px] font-semibold cursor-pointer ${
                      placingEyeStep === 'left'
                        ? 'bg-amber-400 text-slate-950 font-bold'
                        : 'bg-white/10 text-slate-200 hover:bg-white/15'
                    }`}
                  >
                    定左眼
                  </button>
                  <button
                    type="button"
                    onClick={onStartPlaceRightEye}
                    className={`min-h-[34px] rounded-lg px-2.5 py-1 text-[11px] font-semibold cursor-pointer ${
                      placingEyeStep === 'right'
                        ? 'bg-amber-400 text-slate-950 font-bold'
                        : 'bg-white/10 text-slate-200 hover:bg-white/15'
                    }`}
                  >
                    定右眼
                  </button>
                  <button
                    type="button"
                    onClick={onFocusEyesZoom}
                    className="min-h-[34px] rounded-lg bg-white/10 px-2.5 py-1 text-[11px] text-slate-200 hover:bg-white/15 cursor-pointer"
                  >
                    放大对焦
                  </button>
                </div>

                {/* Target Eye Scope Selector */}
                <div className="flex flex-wrap items-center gap-1.5 border-t border-white/10 pt-2">
                  <span className="text-[10.5px] text-slate-400 mr-0.5">调整对象:</span>
                  {(
                    [
                      { id: 'eyes', label: '双眼' },
                      { id: 'leftEye', label: '左眼' },
                      { id: 'rightEye', label: '右眼' },
                    ] as const
                  ).map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        onSelectAnchorKey(null);
                        onChangeNudgeTarget(item.id);
                        if (item.id === 'leftEye') setEyeEditSide('left');
                        if (item.id === 'rightEye') setEyeEditSide('right');
                      }}
                      className={`min-h-[30px] rounded-lg px-2.5 py-0.5 text-[11px] font-semibold cursor-pointer ${
                        anchorNudgeTarget === item.id
                          ? 'bg-sky-500 text-white'
                          : 'bg-white/10 text-slate-300 hover:bg-white/15'
                      }`}
                    >
                      {item.label}
                    </button>
                  ))}
                </div>

                {/* Step 2: Intuitive Beginner Sliders */}
                <div className="space-y-2.5 border-t border-white/10 pt-2">
                  <label className="flex flex-col gap-1">
                    <span className="flex items-center justify-between text-[11px]">
                      <span className="font-semibold text-slate-200">眼球大小 (圈半径)</span>
                      <span className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => onScaleEyes(0.92)}
                          className="rounded bg-white/10 px-1.5 py-0.5 font-mono text-[10px] text-sky-200 hover:bg-white/20 cursor-pointer"
                        >
                          -8%
                        </button>
                        <button
                          type="button"
                          onClick={() => onScaleEyes(1.08)}
                          className="rounded bg-white/10 px-1.5 py-0.5 font-mono text-[10px] text-sky-200 hover:bg-white/20 cursor-pointer"
                        >
                          +8%
                        </button>
                        <span className="font-mono text-sky-300 w-11 text-right">
                          {(eyeRadiusNorm * 100).toFixed(1)}%
                        </span>
                      </span>
                    </span>
                    <input
                      type="range"
                      min={0.025}
                      max={0.135}
                      step={0.001}
                      value={eyeRadiusNorm}
                      onChange={(e) => {
                        const val = Number(e.target.value);
                        if (onSetEyeRadius) {
                          onSetEyeRadius(val, eyeSizeSide);
                        } else if (eyeRadiusNorm > 0.001) {
                          onScaleEyes(val / eyeRadiusNorm);
                        }
                      }}
                      className="accent-sky-400 h-1.5 w-full cursor-pointer"
                    />
                  </label>

                  <label className="flex flex-col gap-1">
                    <span className="flex items-center justify-between text-[11px]">
                      <span className="font-semibold text-slate-200">黑眼珠大小 (虹膜比例)</span>
                      <span className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => onSetIrisScale(1.0, eyeSizeSide)}
                          className="rounded bg-white/10 px-1.5 py-0.5 text-[10px] text-cyan-200 hover:bg-white/20 cursor-pointer"
                        >
                          恢复默认
                        </button>
                        <span className="font-mono text-cyan-300 w-11 text-right">
                          {Math.round(irisScaleVal * 100)}%
                        </span>
                      </span>
                    </span>
                    <input
                      type="range"
                      min={MIN_IRIS_SCALE}
                      max={MAX_IRIS_SCALE}
                      step={0.01}
                      value={irisScaleVal}
                      onChange={(e) => onSetIrisScale(Number(e.target.value), eyeSizeSide)}
                      className="accent-cyan-400 h-1.5 w-full cursor-pointer"
                    />
                  </label>

                  <label className="flex flex-col gap-1">
                    <span className="flex items-center justify-between text-[11px]">
                      <span className="font-semibold text-slate-200">自然睁闭眼幅度</span>
                      <span className="font-mono text-purple-300">
                        {Math.round(activeEyeCfg.eyelidClosure * 100)}%
                      </span>
                    </span>
                    <input
                      type="range"
                      min={0}
                      max={0.85}
                      step={0.01}
                      value={activeEyeCfg.eyelidClosure}
                      onChange={(e) =>
                        onUpdateEyeCustomConfig(
                          (cur) => ({ ...cur, eyelidClosure: Number(e.target.value) }),
                          effectiveEyeSide
                        )
                      }
                      className="accent-purple-400 h-1.5 w-full cursor-pointer"
                    />
                  </label>
                </div>

                {/* Quick rotation & eyebrow link */}
                <div className="flex flex-wrap items-center gap-1.5 border-t border-white/10 pt-2">
                  <button
                    type="button"
                    onClick={() => onRotateSelected(-nudgeStep)}
                    className="min-h-[32px] inline-flex items-center gap-1 rounded-lg bg-white/10 px-2.5 py-1 font-mono text-[11px] hover:bg-white/15 cursor-pointer"
                  >
                    <RotateCcw className="h-3 w-3" />-{nudgeStep}°
                  </button>
                  <button
                    type="button"
                    onClick={() => onRotateSelected(nudgeStep)}
                    className="min-h-[32px] inline-flex items-center gap-1 rounded-lg bg-white/10 px-2.5 py-1 font-mono text-[11px] hover:bg-white/15 cursor-pointer"
                  >
                    <RotateCw className="h-3 w-3" />+{nudgeStep}°
                  </button>
                  <button
                    type="button"
                    onClick={onToggleSyncBrowWithEyes}
                    className={`min-h-[32px] rounded-lg px-2.5 py-1 text-[11px] font-semibold cursor-pointer ${
                      syncBrowWithEyes ? 'bg-indigo-500 text-white' : 'bg-white/10 text-slate-300'
                    }`}
                  >
                    拖动时连带眉毛 {syncBrowWithEyes ? '开' : '关'}
                  </button>
                </div>
              </div>
            )}

            {/* Card 2: Opt-in Advanced Anchors & Occlusion (hidden by default for beginners) */}
            <div className="rounded-xl border border-white/10 bg-slate-950/55 p-2.5 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-bold text-slate-200">进阶精细调节（按需激活）</span>
                <span className="text-[10px] text-slate-400">默认隐藏复杂锚点</span>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={onToggleFineEyeContour}
                  aria-pressed={showFineEyeContour}
                  className={`min-h-[34px] rounded-lg px-2.5 py-1 text-[11px] font-semibold whitespace-nowrap shrink-0 cursor-pointer ${
                    showFineEyeContour
                      ? 'bg-sky-500 text-white'
                      : 'bg-white/10 text-sky-200 hover:bg-white/15'
                  }`}
                >
                  精细眼眶锚点 {showFineEyeContour ? '已开启' : '激活'}
                </button>
                <button
                  type="button"
                  onClick={onToggleEyeRigAnchors}
                  aria-pressed={showEyeRigAnchors}
                  className={`min-h-[34px] rounded-lg px-2.5 py-1 text-[11px] font-semibold whitespace-nowrap shrink-0 cursor-pointer ${
                    showEyeRigAnchors
                      ? 'bg-emerald-500 text-slate-950 font-bold'
                      : 'bg-white/10 text-emerald-200 hover:bg-white/15'
                  }`}
                >
                  高级眼部控制杆 {showEyeRigAnchors ? '已开启' : '激活'}
                </button>
                <button
                  type="button"
                  onClick={onToggleOcclusionInEditor}
                  aria-pressed={showOcclusionInEditor}
                  className={`min-h-[34px] rounded-lg px-2.5 py-1 text-[11px] font-semibold whitespace-nowrap shrink-0 cursor-pointer ${
                    showOcclusionInEditor ||
                    landmarks.leftEyeConfig?.perspectiveOcclusion?.enabled ||
                    landmarks.rightEyeConfig?.perspectiveOcclusion?.enabled
                      ? 'bg-rose-500 text-white font-bold'
                      : 'bg-white/10 text-rose-200 hover:bg-white/15'
                  }`}
                >
                  3/4 侧脸遮罩 {showOcclusionInEditor ? '收起' : '编辑'}
                </button>
              </div>

              {showEyeRigAnchors && (
                <div className="rounded-lg border border-emerald-500/30 bg-emerald-950/25 px-2.5 py-2 text-[10.5px] text-emerald-200 space-y-1">
                  <div className="font-semibold text-emerald-300">已激活高级眼部控制杆</div>
                  <p className="text-slate-300">
                    画面上已显示：绿松石瞳孔偏移点、绿色眼皮遮罩菱形、橙/青色半径杆与双眼倾斜旋转杆。
                  </p>
                </div>
              )}

              {showFineEyeContour && (
                <div className="rounded-lg border border-sky-500/30 bg-sky-950/25 p-2 space-y-2">
                  <div className="flex items-center justify-between gap-2 text-[10.5px]">
                    <span className="font-semibold text-sky-300">
                      精细眼眶锚点 (左 {leftEyeCnt}/{MAX_EYE_CONTOUR_ANCHORS_PER_EYE} · 右 {rightEyeCnt}/
                      {MAX_EYE_CONTOUR_ANCHORS_PER_EYE})
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {(['left', 'right'] as const).map((side) => (
                      <button
                        key={side}
                        type="button"
                        onClick={() => setEyeEditSide(side)}
                        className={`min-h-[32px] rounded-lg px-2.5 py-1 text-[11px] font-semibold whitespace-nowrap shrink-0 cursor-pointer ${
                          eyeEditSide === side
                            ? 'bg-cyan-400 text-slate-950 font-bold'
                            : 'bg-white/10 text-slate-300'
                        }`}
                      >
                        {side === 'left' ? '左眼点' : '右眼点'}
                      </button>
                    ))}
                    <button
                      type="button"
                      onClick={() => onAddEyeContourAnchor(eyeEditSide)}
                      disabled={
                        (eyeEditSide === 'left' ? leftEyeCnt : rightEyeCnt) >=
                        MAX_EYE_CONTOUR_ANCHORS_PER_EYE
                      }
                      className="min-h-[32px] rounded-lg bg-emerald-500/25 px-2.5 py-1 text-[11px] font-semibold text-emerald-200 disabled:opacity-40 whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      +加点
                    </button>
                    <button
                      type="button"
                      onClick={() => onRemoveEyeContourAnchor(eyeEditSide)}
                      disabled={
                        eyeEditSide === 'left'
                          ? (landmarks.leftUpperLidExtra?.length ?? 0) +
                              (landmarks.leftLowerLidExtra?.length ?? 0) ===
                            0
                          : (landmarks.rightUpperLidExtra?.length ?? 0) +
                              (landmarks.rightLowerLidExtra?.length ?? 0) ===
                            0
                      }
                      className="min-h-[32px] rounded-lg bg-white/10 px-2.5 py-1 text-[11px] font-semibold text-slate-200 disabled:opacity-40 whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      -减点
                    </button>
                    <button
                      type="button"
                      onClick={onToggleInsertEyePointMode}
                      className={`min-h-[32px] rounded-lg px-2.5 py-1 text-[11px] font-semibold whitespace-nowrap shrink-0 cursor-pointer ${
                        insertEyePointMode
                          ? 'bg-amber-400 text-slate-950 font-bold'
                          : 'bg-white/10 text-cyan-200'
                      }`}
                    >
                      点线加点
                    </button>
                    <button
                      type="button"
                      onClick={() => onResetEyeFineContour(eyeEditSide)}
                      className="min-h-[32px] rounded-lg bg-white/10 px-2.5 py-1 text-[11px] text-slate-300 hover:bg-white/20 whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      重置轮廓
                    </button>
                  </div>
                  <p className="text-[10.5px] text-slate-400">
                    点击选中某个点后会高亮显示并淡化其他点，可用方向键或拖拽微调。
                  </p>
                </div>
              )}

              {showOcclusionInEditor &&
                (() => {
                  const occSideCfg = getEyeCustomConfig(landmarks, occlusionEditSide);
                  const occ = occSideCfg.perspectiveOcclusion ?? DEFAULT_PERSPECTIVE_OCCLUSION;
                  return (
                    <div className="rounded-xl border border-rose-500/40 bg-rose-950/35 p-2.5 space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-bold text-rose-300">3/4 视角透视遮罩层</span>
                        <button
                          type="button"
                          onClick={onAutoAdaptEyeOcclusionFromPerspective}
                          className="min-h-[30px] rounded-lg bg-cyan-500/30 px-2.5 py-0.5 text-[10.5px] font-semibold text-cyan-200 cursor-pointer"
                        >
                          按侧颜角自动适配
                        </button>
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        {(['left', 'right'] as const).map((s) => (
                          <button
                            key={s}
                            type="button"
                            onClick={() => onChangeOcclusionEditSide(s)}
                            className={`min-h-[32px] rounded-lg px-2.5 py-1 text-[10.5px] font-semibold cursor-pointer ${
                              occlusionEditSide === s
                                ? 'bg-rose-400 text-slate-950 font-bold'
                                : 'bg-white/10 text-slate-200'
                            }`}
                          >
                            {s === 'left' ? '左眼' : '右眼'}
                            {getEyeCustomConfig(landmarks, s).perspectiveOcclusion?.enabled ? ' · 开' : ''}
                          </button>
                        ))}
                        <button
                          type="button"
                          onClick={() =>
                            onUpdateEyePerspectiveOcclusion(occlusionEditSide, {
                              enabled: !occ.enabled,
                              inset: !occ.enabled && occ.inset < 0.08 ? 0.32 : occ.inset,
                            })
                          }
                          className={`min-h-[32px] rounded-lg px-2.5 py-1 text-[10.5px] font-bold cursor-pointer ${
                            occ.enabled ? 'bg-emerald-400 text-slate-950' : 'bg-white/10 text-slate-300'
                          }`}
                        >
                          {occ.enabled ? '已启用' : '启用此眼遮罩'}
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            onUpdateEyePerspectiveOcclusion(occlusionEditSide, {
                              side: occ.side === 'outer' ? 'inner' : 'outer',
                            })
                          }
                          className="min-h-[32px] rounded-lg bg-white/10 px-2.5 py-1 text-[10.5px] text-slate-200 cursor-pointer"
                        >
                          遮挡侧: {occ.side === 'outer' ? '外眼角' : '内眼角'}
                        </button>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                        <label className="flex flex-col gap-0.5">
                          <span className="flex justify-between text-[10px] text-slate-300">
                            <span>深度 Inset</span>
                            <span className="font-mono text-rose-300">{Math.round(occ.inset * 100)}%</span>
                          </span>
                          <input
                            type="range"
                            min={0}
                            max={0.85}
                            step={0.01}
                            value={occ.inset}
                            onChange={(e) =>
                              onUpdateEyePerspectiveOcclusion(occlusionEditSide, {
                                enabled: true,
                                inset: Number(e.target.value),
                              })
                            }
                            className="accent-rose-400 h-1.5 cursor-pointer"
                          />
                        </label>
                        <label className="flex flex-col gap-0.5">
                          <span className="flex justify-between text-[10px] text-slate-300">
                            <span>倾角 Angle</span>
                            <span className="font-mono text-rose-300">{occ.angleDeg}°</span>
                          </span>
                          <input
                            type="range"
                            min={-45}
                            max={45}
                            step={1}
                            value={occ.angleDeg}
                            onChange={(e) =>
                              onUpdateEyePerspectiveOcclusion(occlusionEditSide, {
                                enabled: true,
                                angleDeg: Number(e.target.value),
                              })
                            }
                            className="accent-rose-400 h-1.5 cursor-pointer"
                          />
                        </label>
                        <label className="flex flex-col gap-0.5">
                          <span className="flex justify-between text-[10px] text-slate-300">
                            <span>弧度 Curvature</span>
                            <span className="font-mono text-rose-300">
                              {Math.round(occ.curvature * 100)}%
                            </span>
                          </span>
                          <input
                            type="range"
                            min={-0.5}
                            max={0.5}
                            step={0.02}
                            value={occ.curvature}
                            onChange={(e) =>
                              onUpdateEyePerspectiveOcclusion(occlusionEditSide, {
                                enabled: true,
                                curvature: Number(e.target.value),
                              })
                            }
                            className="accent-rose-400 h-1.5 cursor-pointer"
                          />
                        </label>
                      </div>
                    </div>
                  );
                })()}
            </div>

            {/* Card 3: Eyeball Base Color (Sclera), Eyelid Color & Iris Color (only in overlay mode) */}
            {!isNativeLid && (
              <div className="rounded-xl border border-purple-500/35 bg-slate-950/60 p-2.5 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-purple-300">眼球底色 (巩膜) · 眼帘 · 虹膜色彩</span>
                </div>

                {/* Sclera Base Color */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-semibold text-slate-200">眼球底色 (Sclera 眼白底色)</span>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() =>
                          onUpdateEyeCustomConfig((cur) => ({ ...cur, scleraColor: 'auto' }), effectiveEyeSide)
                        }
                        className={`min-h-[28px] rounded px-2 py-0.5 text-[10.5px] font-semibold cursor-pointer ${
                          scleraHex === 'auto' ? 'bg-purple-500 text-white' : 'bg-white/10 text-slate-300'
                        }`}
                      >
                        自动自然白
                      </button>
                      <input
                        type="color"
                        aria-label="自定义眼球底色"
                        value={scleraPickerVal}
                        onChange={(e) =>
                          onUpdateEyeCustomConfig(
                            (cur) => ({ ...cur, scleraColor: e.target.value }),
                            effectiveEyeSide
                          )
                        }
                        className="h-7 w-8 cursor-pointer rounded border border-white/20 bg-slate-900 p-0.5"
                      />
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {SCLERA_SWATCHES.map((sw) => (
                      <button
                        key={sw.hex}
                        type="button"
                        title={sw.label}
                        onClick={() =>
                          onUpdateEyeCustomConfig(
                            (cur) => ({ ...cur, scleraColor: sw.hex }),
                            effectiveEyeSide
                          )
                        }
                        className={`h-6 w-6 rounded-full border cursor-pointer transition-transform hover:scale-110 ${
                          scleraHex.toLowerCase() === sw.hex
                            ? 'ring-2 ring-purple-400 ring-offset-2 ring-offset-slate-950 border-white'
                            : 'border-white/30'
                        }`}
                        style={{ backgroundColor: sw.hex }}
                      />
                    ))}
                    <span className="font-mono text-[10px] text-slate-400">
                      {scleraHex === 'auto' ? 'Auto' : scleraHex.toUpperCase()}
                    </span>
                  </div>
                </div>

                {/* Eyelid Color */}
                <div className="space-y-1.5 border-t border-white/10 pt-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-semibold text-slate-200">眼帘底色 (Eyelid)</span>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() =>
                          onUpdateEyeCustomConfig((cur) => ({ ...cur, eyelidColor: 'auto' }), effectiveEyeSide)
                        }
                        className={`min-h-[28px] rounded px-2 py-0.5 text-[10.5px] font-semibold cursor-pointer ${
                          lidHex === 'auto' ? 'bg-purple-500 text-white' : 'bg-white/10 text-slate-300'
                        }`}
                      >
                        自动肤色
                      </button>
                      <input
                        type="color"
                        aria-label="自定义眼帘底色"
                        value={lidPickerVal}
                        onChange={(e) =>
                          onUpdateEyeCustomConfig(
                            (cur) => ({ ...cur, eyelidColor: e.target.value }),
                            effectiveEyeSide
                          )
                        }
                        className="h-7 w-8 cursor-pointer rounded border border-white/20 bg-slate-900 p-0.5"
                      />
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {LID_SWATCHES.map((sw) => (
                      <button
                        key={sw.hex}
                        type="button"
                        title={sw.label}
                        onClick={() =>
                          onUpdateEyeCustomConfig(
                            (cur) => ({ ...cur, eyelidColor: sw.hex }),
                            effectiveEyeSide
                          )
                        }
                        className={`h-6 w-6 rounded-full border cursor-pointer transition-transform hover:scale-110 ${
                          lidHex.toLowerCase() === sw.hex
                            ? 'ring-2 ring-purple-400 ring-offset-2 ring-offset-slate-950 border-white'
                            : 'border-white/30'
                        }`}
                        style={{ backgroundColor: sw.hex }}
                      />
                    ))}
                  </div>
                </div>

                {/* Iris Color */}
                <div className="space-y-1.5 border-t border-white/10 pt-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-semibold text-slate-200">虹膜颜色 (Iris)</span>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() =>
                          onUpdateEyeCustomConfig((cur) => ({ ...cur, irisColor: 'auto' }), effectiveEyeSide)
                        }
                        className={`min-h-[28px] rounded px-2 py-0.5 text-[10.5px] font-semibold cursor-pointer ${
                          irisHex === 'auto' ? 'bg-purple-500 text-white' : 'bg-white/10 text-slate-300'
                        }`}
                      >
                        自动识别
                      </button>
                      <input
                        type="color"
                        aria-label="自定义虹膜颜色"
                        value={irisPickerVal}
                        onChange={(e) =>
                          onUpdateEyeCustomConfig(
                            (cur) => ({ ...cur, irisColor: e.target.value }),
                            effectiveEyeSide
                          )
                        }
                        className="h-7 w-8 cursor-pointer rounded border border-white/20 bg-slate-900 p-0.5"
                      />
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {IRIS_SWATCHES.map((sw) => (
                      <button
                        key={sw.hex}
                        type="button"
                        title={sw.label}
                        onClick={() =>
                          onUpdateEyeCustomConfig((cur) => ({ ...cur, irisColor: sw.hex }), effectiveEyeSide)
                        }
                        className={`h-6 w-6 rounded-full border cursor-pointer transition-transform hover:scale-110 ${
                          irisHex.toLowerCase() === sw.hex
                            ? 'ring-2 ring-purple-400 ring-offset-2 ring-offset-slate-950 border-white'
                            : 'border-white/30'
                        }`}
                        style={{ backgroundColor: sw.hex }}
                      />
                    ))}
                  </div>
                </div>
              </div>
            )}
          </div>
        )}

        {(anchorOrganTab === 'eyebrows' || anchorOrganTab === 'all') && (
          <div className="rounded-xl border border-indigo-500/30 bg-slate-950/55 p-2.5 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-bold text-indigo-300">
                精细眉形控制 (左 {leftBrowCnt}/{MAX_BROW_ANCHORS_PER_BROW} · 右 {rightBrowCnt}/{MAX_BROW_ANCHORS_PER_BROW})
              </span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={onToggleFineBrowContour}
                  aria-pressed={showFineBrowContour}
                  className={`min-h-[34px] rounded-lg px-2.5 py-1 text-[11px] font-semibold cursor-pointer ${
                    showFineBrowContour ? 'bg-indigo-500 text-white' : 'bg-white/10 text-indigo-200'
                  }`}
                >
                  精细眉形 {showFineBrowContour ? '开' : '关'}
                </button>
                <button
                  type="button"
                  onClick={onFocusBrowsZoom}
                  className="min-h-[34px] rounded-lg bg-white/10 px-2.5 py-1 text-[11px] text-slate-200 cursor-pointer"
                >
                  对焦眉毛
                </button>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {(['left', 'right'] as const).map((side) => (
                <button
                  key={side}
                  type="button"
                  onClick={() => setBrowEditSide(side)}
                  className={`min-h-[34px] rounded-lg px-2.5 py-1 text-[11px] font-semibold cursor-pointer ${
                    browEditSide === side ? 'bg-indigo-400 text-slate-950 font-bold' : 'bg-white/10 text-slate-300'
                  }`}
                >
                  {side === 'left' ? '左眉加减点' : '右眉加减点'}
                </button>
              ))}
              <button
                type="button"
                onClick={() => onAddBrowContourAnchor(browEditSide)}
                disabled={(browEditSide === 'left' ? leftBrowCnt : rightBrowCnt) >= MAX_BROW_ANCHORS_PER_BROW}
                className="min-h-[34px] rounded-lg bg-emerald-500/25 px-2.5 py-1 text-[11px] font-semibold text-emerald-200 disabled:opacity-40 cursor-pointer"
              >
                +加点
              </button>
              <button
                type="button"
                onClick={() => onRemoveBrowContourAnchor(browEditSide)}
                disabled={
                  browEditSide === 'left'
                    ? (landmarks.leftBrowExtra?.length ?? 0) === 0
                    : (landmarks.rightBrowExtra?.length ?? 0) === 0
                }
                className="min-h-[34px] rounded-lg bg-white/10 px-2.5 py-1 text-[11px] font-semibold text-slate-200 disabled:opacity-40 cursor-pointer"
              >
                -减点
              </button>
              <button
                type="button"
                onClick={onToggleInsertBrowPointMode}
                className={`min-h-[34px] rounded-lg px-2.5 py-1 text-[11px] font-semibold cursor-pointer ${
                  insertBrowPointMode ? 'bg-amber-400 text-slate-950 font-bold' : 'bg-white/10 text-indigo-200'
                }`}
              >
                点线加点
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-1.5 border-t border-white/10 pt-2">
              <span className="text-[10.5px] text-slate-400">眉毛高低 (Raise):</span>
              <button
                type="button"
                onClick={() => onChangeEyebrowRaise(Math.max(-20, eyebrowRaise - 1))}
                className="min-h-[32px] rounded-lg bg-white/10 px-2.5 font-mono cursor-pointer"
              >
                -1
              </button>
              <span className="font-mono text-cyan-300 font-bold min-w-6 text-center">
                {eyebrowRaise > 0 ? `+${eyebrowRaise}` : eyebrowRaise}
              </span>
              <button
                type="button"
                onClick={() => onChangeEyebrowRaise(Math.min(20, eyebrowRaise + 1))}
                className="min-h-[32px] rounded-lg bg-white/10 px-2.5 font-mono cursor-pointer"
              >
                +1
              </button>
              <button
                type="button"
                onClick={() => onChangeEyebrowRaise(0)}
                className="min-h-[32px] rounded-lg bg-white/10 px-2.5 text-[10.5px] text-slate-300 cursor-pointer"
              >
                归零
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[10.5px] text-slate-400">预设:</span>
              {(
                [
                  { id: 'natural', label: '自然' },
                  { id: 'arched', label: '挑眉' },
                  { id: 'straight', label: '平眉' },
                  { id: 'thick', label: '浓眉' },
                  { id: 'worried', label: '八字' },
                ] as const
              ).map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => onApplyEyebrowPreset(preset.id)}
                  className="min-h-[32px] rounded-lg bg-indigo-500/20 hover:bg-indigo-500/40 text-indigo-200 px-2.5 py-1 text-[11px] font-medium cursor-pointer"
                >
                  {preset.label}
                </button>
              ))}
            </div>
          </div>
        )}

        {anchorOrganTab === 'chin' &&
          (() => {
            const throatCfg = getThroatConfig(landmarks);
            return (
              <div className="rounded-xl border border-purple-500/25 bg-slate-950/55 p-2.5 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-slate-300 text-[11px]">
                    张嘴颌骨开合基准 · 拖拽紫点调下巴或青绿点定位喉结
                  </span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={onToggleSyncJawWithMouth}
                      className={`min-h-[32px] rounded-lg px-2.5 py-1 text-[11px] font-semibold cursor-pointer ${
                        syncJawWithMouth ? 'bg-violet-500 text-white' : 'bg-white/10 text-slate-300'
                      }`}
                    >
                      +下巴联动 {syncJawWithMouth ? '开' : '关'}
                    </button>
                    <button
                      type="button"
                      onClick={() => onUpdateThroatConfig?.({ enabled: !throatCfg.enabled })}
                      className={`min-h-[32px] rounded-lg px-2.5 py-1 text-[11px] font-semibold cursor-pointer ${
                        throatCfg.enabled ? 'bg-teal-500 text-slate-950 font-bold' : 'bg-white/10 text-slate-300'
                      }`}
                    >
                      喉咙微动 {throatCfg.enabled ? '开' : '关'}
                    </button>
                  </div>
                </div>

                {throatCfg.enabled && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1.5 border-t border-white/10">
                    <label className="flex flex-col gap-1 text-[10.5px] text-slate-300">
                      <span className="flex items-center justify-between">
                        <span>喉咙微动幅度</span>
                        <span className="font-mono text-teal-300">{throatCfg.intensity.toFixed(2)}</span>
                      </span>
                      <input
                        type="range"
                        min={0}
                        max={2.0}
                        step={0.05}
                        value={throatCfg.intensity}
                        onChange={(e) => onUpdateThroatConfig?.({ intensity: Number(e.target.value) })}
                        className="accent-teal-400 cursor-pointer"
                      />
                    </label>
                    <label className="flex flex-col gap-1 text-[10.5px] text-slate-300">
                      <span className="flex items-center justify-between">
                        <span>影响半径范围</span>
                        <span className="font-mono text-teal-300">{throatCfg.radiusScale.toFixed(2)}</span>
                      </span>
                      <input
                        type="range"
                        min={0.5}
                        max={1.8}
                        step={0.05}
                        value={throatCfg.radiusScale}
                        onChange={(e) => onUpdateThroatConfig?.({ radiusScale: Number(e.target.value) })}
                        className="accent-teal-400 cursor-pointer"
                      />
                    </label>
                    <label className="flex flex-col gap-1 text-[10.5px] text-slate-300">
                      <span className="flex items-center justify-between">
                        <span>舌骨/颌底牵引</span>
                        <span className="font-mono text-teal-300">{throatCfg.submentalPull.toFixed(2)}</span>
                      </span>
                      <input
                        type="range"
                        min={0}
                        max={1.5}
                        step={0.05}
                        value={throatCfg.submentalPull}
                        onChange={(e) => onUpdateThroatConfig?.({ submentalPull: Number(e.target.value) })}
                        className="accent-teal-400 cursor-pointer"
                      />
                    </label>
                    <label className="flex flex-col gap-1 text-[10.5px] text-slate-300">
                      <span className="flex items-center justify-between">
                        <span>音高随动升降</span>
                        <span className="font-mono text-teal-300">{throatCfg.pitchFollow.toFixed(2)}</span>
                      </span>
                      <input
                        type="range"
                        min={0}
                        max={1.5}
                        step={0.05}
                        value={throatCfg.pitchFollow}
                        onChange={(e) => onUpdateThroatConfig?.({ pitchFollow: Number(e.target.value) })}
                        className="accent-teal-400 cursor-pointer"
                      />
                    </label>
                    <div className="sm:col-span-2 flex items-center justify-between pt-0.5">
                      <span className="text-[10px] text-slate-400">
                        随音高、舌根发声与张口联动，青绿点可拖至颈部喉结处
                      </span>
                      <button
                        type="button"
                        onClick={() => onUpdateThroatConfig?.(DEFAULT_THROAT_CONFIG, true)}
                        className="min-h-[28px] rounded-md bg-white/10 hover:bg-white/20 px-2 py-0.5 text-[10.5px] text-slate-200 cursor-pointer"
                      >
                        重置喉咙参数
                      </button>
                    </div>
                  </div>
                )}
              </div>
            );
          })()}

        {anchorOrganTab === 'glasses' && (
          <div className="rounded-xl border border-amber-500/25 bg-slate-950/55 p-2.5 flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => onScaleEyes(0.95)}
              className="min-h-[36px] rounded-lg bg-amber-500/20 px-3 py-1 text-[11px] font-semibold text-amber-200 cursor-pointer"
            >
              镜框缩小
            </button>
            <button
              type="button"
              onClick={() => onScaleEyes(1.05)}
              className="min-h-[36px] rounded-lg bg-amber-500/20 px-3 py-1 text-[11px] font-semibold text-amber-200 cursor-pointer"
            >
              镜框放大
            </button>
            <button
              type="button"
              onClick={onToggleGlassesSymmetric}
              className={`min-h-[36px] rounded-lg px-3 py-1 text-[11px] font-semibold cursor-pointer ${
                glassesSymmetric ? 'bg-amber-400 text-slate-950 font-bold' : 'bg-white/10 text-slate-300'
              }`}
            >
              双镜对称 {glassesSymmetric ? '开' : '关'}
            </button>
            <button
              type="button"
              onClick={onToggleIsolateGlassesLayer}
              className={`min-h-[36px] rounded-lg px-3 py-1 text-[11px] font-semibold cursor-pointer ${
                isolateGlassesLayer ? 'bg-sky-500 text-white' : 'bg-white/10 text-slate-300'
              }`}
            >
              隔离图层 {isolateGlassesLayer ? '开' : '关'}
            </button>
          </div>
        )}

        {anchorOrganTab === 'body' && (
          <div className="rounded-xl border border-rose-500/25 bg-slate-950/55 p-2.5 flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => onSetBodyDragMode('ik')}
              className={`min-h-[36px] rounded-lg px-3 py-1 text-[11px] font-semibold cursor-pointer ${
                bodyDragMode === 'ik' ? 'bg-rose-500 text-white' : 'bg-white/10 text-slate-300'
              }`}
            >
              IK 动力学
            </button>
            <button
              type="button"
              onClick={() => onSetBodyDragMode('setup')}
              className={`min-h-[36px] rounded-lg px-3 py-1 text-[11px] font-semibold cursor-pointer ${
                bodyDragMode === 'setup' ? 'bg-violet-500 text-white' : 'bg-white/10 text-slate-300'
              }`}
            >
              骨骼安装
            </button>
            {bodyRig.ikTargets && (
              <button
                type="button"
                onClick={onResetBodyIk}
                className="min-h-[36px] rounded-lg bg-white/10 px-3 py-1 text-[11px] text-slate-200 cursor-pointer"
              >
                重置 IK
              </button>
            )}
            <button
              type="button"
              onClick={onResetBodyRigToFace}
              className="min-h-[36px] rounded-lg bg-white/10 px-3 py-1 text-[11px] text-slate-200 cursor-pointer"
            >
              重置身体骨骼
            </button>
            <button
              type="button"
              onClick={onOpenHandStudio}
              className="min-h-[36px] inline-flex items-center gap-1 rounded-lg bg-blue-500/25 px-3 py-1 text-[11px] font-semibold text-blue-200 cursor-pointer"
            >
              <Hand className="h-3.5 w-3.5" />
              Hand Studio 手部精调
            </button>
          </div>
        )}
      </div>
    </div>
  );
});
