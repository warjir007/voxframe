/** Props contract and shared types for the hand anchor studio. */
import React from 'react';
import type { ArmSkeletonState, BodyRigState, FaceLandmarks, FingerCurls, FingerGroup, FingerJointAnglesDeg, HandJointAnglesDeg, HandKeypoints21, HandPoseClass, Point2D } from '../../../core/types';

export interface HandAnchorStudioModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialSide?: 'left' | 'right';
  bodyRig: BodyRigState;
  landmarks: FaceLandmarks;
  sourceCanvas?: HTMLCanvasElement | null;
  portraitSrc: string;
  speciesOrLabel?: string;
  onChangeBodyRig: (next: BodyRigState) => void;
  fadeMode?: 'off' | 'subject' | 'anchors';
  fadeProtagonist?: boolean;
  protagonistOpacity?: number;
  anchorOpacity?: number;
  onSetFadeMode?: (mode: 'off' | 'subject' | 'anchors') => void;
  onToggleFadeProtagonist?: () => void;
  onChangeProtagonistOpacity?: (opacity: number) => void;
  onChangeAnchorOpacity?: (opacity: number) => void;
  modalBorderTransparency?: number;
}

export type HandSide = 'left' | 'right';
export type HandPointId = 'wrist' | 'palmCenter' | Exclude<keyof HandKeypoints21, 'wrist'>;
export type DragTarget =
  | { kind: 'point'; id: HandPointId; pointerId: number; lastPt: Point2D }
  | { kind: 'radius'; pointerId: number }
  | {
      kind: 'pan';
      pointerId: number;
      startClientX: number;
      startClientY: number;
      startPanX: number;
      startPanY: number;
    };


export type FadeMode = 'off' | 'subject' | 'anchors';

export type PlacingStep =
  | 'idle'
  | 'wrist'
  | 'tip'
  | 'fingerMcp'
  | 'fingerTip'
  | 'pinkyMcp'
  | 'pinkyTip';

/** One finger's metadata: identity, labels, colour and its 4 keypoint ids. */
export interface FingerMeta {
  id: FingerGroup;
  label: string;
  zhLabel: string;
  color: string;
  keys: [
    Exclude<keyof HandKeypoints21, 'wrist'>,
    Exclude<keyof HandKeypoints21, 'wrist'>,
    Exclude<keyof HandKeypoints21, 'wrist'>,
    Exclude<keyof HandKeypoints21, 'wrist'>,
  ];
}

/**
 * Every value the studio composition can hand to a panel, hook or action
 * factory. Consumers declare `Pick<HandStudioViewModel, ...>` so each one
 * depends only on the slice it actually uses.
 */
export interface HandStudioViewModel {
  isOpen: HandAnchorStudioModalProps['isOpen'];
  onClose: HandAnchorStudioModalProps['onClose'];
  initialSide: HandSide;
  bodyRig: HandAnchorStudioModalProps['bodyRig'];
  landmarks: HandAnchorStudioModalProps['landmarks'];
  sourceCanvas: HandAnchorStudioModalProps['sourceCanvas'];
  portraitSrc: HandAnchorStudioModalProps['portraitSrc'];
  speciesOrLabel: HandAnchorStudioModalProps['speciesOrLabel'];
  onChangeBodyRig: HandAnchorStudioModalProps['onChangeBodyRig'];
  fadeModeProp: HandAnchorStudioModalProps['fadeMode'];
  fadeProtagonistProp: HandAnchorStudioModalProps['fadeProtagonist'];
  protagonistOpacityProp: HandAnchorStudioModalProps['protagonistOpacity'];
  anchorOpacityProp: HandAnchorStudioModalProps['anchorOpacity'];
  onSetFadeMode: HandAnchorStudioModalProps['onSetFadeMode'];
  onToggleFadeProtagonist: HandAnchorStudioModalProps['onToggleFadeProtagonist'];
  onChangeProtagonistOpacity: HandAnchorStudioModalProps['onChangeProtagonistOpacity'];
  onChangeAnchorOpacity: HandAnchorStudioModalProps['onChangeAnchorOpacity'];
  modalBorderTransparency: HandAnchorStudioModalProps['modalBorderTransparency'];
  side: HandSide;
  setSide: React.Dispatch<React.SetStateAction<HandSide>>;
  localFadeMode: FadeMode;
  setLocalFadeMode: React.Dispatch<React.SetStateAction<FadeMode>>;
  localProtagonistOpacity: number;
  setLocalProtagonistOpacity: React.Dispatch<React.SetStateAction<number>>;
  localAnchorOpacity: number;
  setLocalAnchorOpacity: React.Dispatch<React.SetStateAction<number>>;
  currentFadeMode: FadeMode;
  isFadedSubject: boolean;
  isFadedAnchors: boolean;
  currentOpacity: number;
  currentAnchorOpacity: number;
  setMode: (next: FadeMode) => void;
  handleCycleFade: () => void;
  handleOpacityChange: (val: number) => void;
  handleAnchorOpacityChange: (val: number) => void;
  selectedPoint: HandPointId;
  setSelectedPoint: React.Dispatch<React.SetStateAction<HandPointId>>;
  fingerFilter: 'all' | FingerGroup;
  setFingerFilter: React.Dispatch<React.SetStateAction<'all' | FingerGroup>>;
  jointAngleFilter: 'all' | FingerGroup;
  setJointAngleFilter: React.Dispatch<React.SetStateAction<'all' | FingerGroup>>;
  rigidHandMove: boolean;
  setRigidHandMove: React.Dispatch<React.SetStateAction<boolean>>;
  wristSoloMove: boolean;
  setWristSoloMove: React.Dispatch<React.SetStateAction<boolean>>;
  chainFollow: boolean;
  setChainFollow: React.Dispatch<React.SetStateAction<boolean>>;
  showCapsulePreview: boolean;
  setShowCapsulePreview: React.Dispatch<React.SetStateAction<boolean>>;
  showJointLabels: boolean;
  setShowJointLabels: React.Dispatch<React.SetStateAction<boolean>>;
  nudgeStep: 1 | 5;
  setNudgeStep: React.Dispatch<React.SetStateAction<1 | 5>>;
  zoom: number;
  setZoom: React.Dispatch<React.SetStateAction<number>>;
  pan: Point2D;
  setPan: React.Dispatch<React.SetStateAction<Point2D>>;
  squareSizePx: number;
  setSquareSizePx: React.Dispatch<React.SetStateAction<number>>;
  placingStep: PlacingStep;
  setPlacingStep: React.Dispatch<React.SetStateAction<PlacingStep>>;
  placingFinger: FingerGroup;
  setPlacingFinger: React.Dispatch<React.SetStateAction<FingerGroup>>;
  placingWristPt: Point2D | null;
  setPlacingWristPt: React.Dispatch<React.SetStateAction<Point2D | null>>;
  isAiRefining: boolean;
  setIsAiRefining: React.Dispatch<React.SetStateAction<boolean>>;
  actionNotice: string | null;
  setActionNotice: React.Dispatch<React.SetStateAction<string | null>>;
  activePlacingFingerId: FingerGroup;
  currentPlacingFingerMeta: FingerMeta;
  isPlacingFinger: boolean;
  initialSnapshotRef: React.RefObject<BodyRigState | null>;
  nativeImgRef: React.RefObject<HTMLImageElement | null>;
  previewCanvasRef: React.RefObject<HTMLCanvasElement | null>;
  stageContainerRef: React.RefObject<HTMLDivElement | null>;
  svgRef: React.RefObject<SVGSVGElement | null>;
  dragRef: React.RefObject<DragTarget | null>;
  armKey: 'leftArm' | 'rightArm';
  handVisKey: 'leftHand' | 'rightHand';
  arm: ArmSkeletonState;
  isLeft: boolean;
  isViewerLeft: boolean;
  handKeypoints: HandKeypoints21;
  palmCenter: Point2D;
  curls: FingerCurls;
  fingerJointAngles: HandJointAnglesDeg;
  hasPoseOffset: boolean;
  thumbSideSign: 1 | -1;
  posedHandKeypoints: HandKeypoints21;
  handRadius: number;
  forearmWidth: number;
  sleeveLengthRatio: number;
  enabledFingersMap: Record<FingerGroup, boolean>;
  enabledFingerMeta: FingerMeta[];
  activeFingerCount: number;
  leftViewerHint: string;
  rightViewerHint: string;
  latestRef: React.RefObject<{
    bodyRig: BodyRigState;
    side: HandSide;
    armKey: 'leftArm' | 'rightArm';
    arm: ArmSkeletonState;
    handKeypoints: HandKeypoints21;
    palmCenter: Point2D;
    rigidHandMove: boolean;
    wristSoloMove: boolean;
    chainFollow: boolean;
    onChangeBodyRig: (next: BodyRigState) => void;
  }>;
  focusOnHand: (targetRig: BodyRigState, targetSide: HandSide) => void;
  updateArm: (mutator: (prevArm: ArmSkeletonState, rig: BodyRigState) => ArmSkeletonState) => void;
  getPointValue: (id: HandPointId, srcArm?: ArmSkeletonState, srcHk?: HandKeypoints21, srcPalm?: Point2D) => Point2D;
  moveHandPoint: (id: HandPointId, nextPt: Point2D, opts?: { deltaOnly?: boolean }) => void;
  clientToCanvasPt: (clientX: number, clientY: number) => Point2D | null;
  isHandVisible: boolean;
  wpDx: number;
  wpDy: number;
  wpLen: number;
  axisRefDx: number;
  axisRefDy: number;
  axisRefLen: number;
  axisUx: number;
  axisUy: number;
  tipSpan: number;
  tipPts: Point2D[];
  maxHkSpan: number;
  tipPx: Point2D;
  handAxisAngleDeg: number;
  capsuleCenter: Point2D;
  capsuleHalfLen: number;
  invScale: number;
  handHitR: (baseUnits: number) => number;
  selectedCoord: Point2D;
  handThemeColor: string;
  handleStartPlaceFinger: (targetFinger: FingerGroup) => void;
  handleStageClickForPlace: (e: React.PointerEvent<SVGSVGElement>) => void;
  handleAiZoomRefineHand: () => Promise<void>;
  handleApplyPosePreset: (pose: HandPoseClass) => void;
  handleFingerCurlChange: (finger: FingerGroup, val01: number) => void;
  handleJointAngleChange: (finger: FingerGroup, joint: keyof FingerJointAnglesDeg, deg: number) => void;
  handleResetJointAngles: () => void;
  handleAutoFit21Pts: () => void;
  handleFlipThumbSide: () => void;
  handleMirrorToOppositeHand: () => void;
  handleResetCurrentHand: () => void;
  handleRevertModalChanges: () => void;
  handleSwitchSide: (nextSide: HandSide) => void;
  handleSetFingerCount: (count: number) => void;
  handleToggleDigit: (digit: FingerGroup) => void;
  keypointRows: HandPointId[];
}
