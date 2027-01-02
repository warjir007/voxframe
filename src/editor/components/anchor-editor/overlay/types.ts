import type { Dispatch, PointerEvent as ReactPointerEvent, SetStateAction } from 'react';
import type { LipAnchorRef } from '../../../../core/anchorStorage';
import type {
  AnchorMetaItem,
  AnchorOrganTab,
  EyeGroupTarget,
  LandmarkKey,
} from '../../../lib/anchorTransforms';
import type {
  BodyRigState,
  FaceLandmarks,
  HandKeypoints21,
  Point2D,
  PupilSymmetryMode,
} from '../../../../core/types';

/** Shared types for the anchor overlay: drag handles, HUD state, and the
 *  typed context slices each presentational region / drag module receives.
 *  Overlay modules never import the region editor modules. */

export type MutableRef<T> = { current: T };

export type FullLandmarks = ReturnType<
  typeof import('../../../../core/anchorStorage').resolveFullLandmarks
>;
export type EyeEllipse = ReturnType<
  typeof import('../../../../core/anchorStorage').computeEyeEllipse
>;
export type CoincidentLipSummary = ReturnType<
  typeof import('../../../../core/anchorStorage').getCoincidentLipPairsSummary
>;

export type EyeMaskHandleKind = 'inner' | 'outer' | 'upperPeak' | 'lowerTrough' | 'perspectiveOcclusion';

export type BodyDragHandle =
  | { kind: 'torso'; key: 'neck' | 'chestCenter' | 'pelvis' }
  | {
      kind: 'arm';
      side: 'leftArm' | 'rightArm';
      joint: 'shoulder' | 'armpit' | 'upperArmEdge' | 'elbow' | 'wrist' | 'palmCenter';
    }
  | {
      kind: 'handKeypoint';
      side: 'leftArm' | 'rightArm';
      kpKey: Exclude<keyof HandKeypoints21, 'wrist'>;
    }
  | {
      kind: 'leg';
      side: 'leftLeg' | 'rightLeg';
      joint: 'hip' | 'knee' | 'ankle' | 'footCenter';
    }
  | { kind: 'ik'; side: 'left' | 'right' };

export type ContourExtraField =
  | 'leftUpperLidExtra'
  | 'leftLowerLidExtra'
  | 'rightUpperLidExtra'
  | 'rightLowerLidExtra'
  | 'leftHiddenLidExtra'
  | 'rightHiddenLidExtra'
  | 'leftBrowExtra'
  | 'rightBrowExtra'
  | 'hairExtra'
  | 'faceExtra'
  | 'upperInnerLipExtra'
  | 'lowerInnerLipExtra'
  | 'nasolabialLeft'
  | 'nasolabialRight';

export type ActiveDrag =
  | {
      kind: 'key';
      key: LandmarkKey;
      pointerId: number;
      startPt: Point2D;
      origPt: Point2D;
    }
  | {
      kind: 'lipExtra';
      side: 'upper' | 'lower';
      index: number;
      pointerId: number;
      startPt: Point2D;
      origPt: Point2D;
    }
  | {
      kind: 'contourExtra';
      field:
        | 'leftUpperLidExtra'
        | 'leftLowerLidExtra'
        | 'rightUpperLidExtra'
        | 'rightLowerLidExtra'
        | 'leftHiddenLidExtra'
        | 'rightHiddenLidExtra'
        | 'leftBrowExtra'
        | 'rightBrowExtra'
        | 'hairExtra'
        | 'faceExtra'
  | 'upperInnerLipExtra'
  | 'lowerInnerLipExtra'
  | 'nasolabialLeft'
  | 'nasolabialRight';
      index: number;
      pointerId: number;
      startPt: Point2D;
      origPt: Point2D;
    }
  | { kind: 'mouth'; pointerId: number; startPt: Point2D; snapshot: FaceLandmarks }
  | { kind: 'face'; pointerId: number; startPt: Point2D; snapshot: FaceLandmarks }
  | {
      kind: 'dragGlasses';
      side: 'left' | 'right';
      pointerId: number;
      startPt: Point2D;
      snapshot: FaceLandmarks;
    }
  | {
      kind: 'resizeGlassesWidth';
      side: 'left' | 'right';
      pointerId: number;
      center: Point2D;
      startRx: number;
      startPt: Point2D;
      snapshot: FaceLandmarks;
    }
  | {
      kind: 'resizeGlassesHeight';
      side: 'left' | 'right';
      pointerId: number;
      center: Point2D;
      startRy: number;
      startPt: Point2D;
      snapshot: FaceLandmarks;
    }
  | {
      kind: 'resizeGlassesRim';
      side: 'left' | 'right';
      pointerId: number;
      center: Point2D;
      lensRy: number;
      startRim: number;
      startPt: Point2D;
      snapshot: FaceLandmarks;
    }
  | {
      kind: 'eye';
      target: EyeGroupTarget;
      pointerId: number;
      startPt: Point2D;
      snapshot: FaceLandmarks;
    }
  | {
      kind: 'resizeEye';
      side: 'left' | 'right';
      pointerId: number;
      center: Point2D;
      snapshot: FaceLandmarks;
    }
  | {
      kind: 'resizeIris';
      side: 'left' | 'right';
      pointerId: number;
      center: Point2D;
      orbitR: number;
      snapshot: FaceLandmarks;
    }
  | {
      kind: 'dragPupil';
      side: 'left' | 'right';
      pointerId: number;
      center: Point2D;
      maxOffset: number;
      snapshot: FaceLandmarks;
    }
  | {
      kind: 'dragMask';
      side: 'left' | 'right';
      handle: EyeMaskHandleKind;
      pointerId: number;
      center: Point2D;
      orbitR: number;
      snapshot: FaceLandmarks;
    }
  | {
      kind: 'rotateMouth';
      pointerId: number;
      pivot: Point2D;
      lastAngle: number;
      accumulatedDelta: number;
      snapshot: FaceLandmarks;
    }
  | {
      kind: 'rotateEye';
      target: EyeGroupTarget;
      pointerId: number;
      pivot: Point2D;
      lastAngle: number;
      accumulatedDelta: number;
      snapshot: FaceLandmarks;
    }
  | {
      kind: 'body';
      handle: BodyDragHandle;
      pointerId: number;
      startPt: Point2D;
      origPt: Point2D;
    };

export interface EyeResizeHud { cx: number; cy: number; r: number; pct: number }
export interface IrisResizeHud { cx: number; cy: number; irisR: number; pct: number }
export interface RotationHud { pivot: Point2D; handlePt: Point2D; deg: number; color: string }
export interface GlassesHud { x: number; y: number; title: string; detail: string }
export interface MaskHandleState { side: 'left' | 'right'; handle: EyeMaskHandleKind }
export interface GlassesHandleState {
  side: 'left' | 'right';
  kind: 'center' | 'width' | 'height' | 'rim';
}

/** Latest props snapshot read by drag/keyboard handlers via a ref, so window
 *  listeners registered once never act on stale props. */
export interface LatestOverlayProps {
  landmarks: FaceLandmarks;
  detailedLipAnchors: boolean;
  fineEyeContour: boolean;
  fineBrowContour: boolean;
  syncJawWithMouth: boolean;
  syncBrowWithEyes: boolean;
  onChange: (updated: FaceLandmarks) => void;
  bodyRig: BodyRigState | null;
  bodyDragMode: 'setup' | 'ik' | 'preview';
  onBodyRigChange: ((next: BodyRigState) => void) | undefined;
  pupilSymmetry: PupilSymmetryMode;
  glassesSymmetric: boolean;
  onDragStateChange: ((isDragging: boolean) => void) | undefined;
  selectionLocked: boolean;
  selectedAnchorKey: string | null;
  selectedBodyAnchorId: string | null;
  pickingSecondaryMode: boolean;
  onPickSecondaryAnchorKey: ((key: string) => void) | undefined;
}

/** Everything AnchorOverlay computes/owns, handed to region components and
 *  drag modules as `Pick<OverlayContext, ...>` slices naming exactly what
 *  each module depends on. */
export interface OverlayContext {
  landmarks: FaceLandmarks;
  zoom: number;
  detailedLipAnchors: boolean;
  eyeRigAnchors: boolean;
  syncJawWithMouth: boolean;
  syncBrowWithEyes: boolean;
  onChange: (updated: FaceLandmarks) => void;
  editTarget: 'face' | 'body';
  bodyRig: BodyRigState | null;
  bodyDragMode: 'setup' | 'ik' | 'preview';
  show21HandKeypoints: boolean;
  onBodyRigChange: ((next: BodyRigState) => void) | undefined;
  placingEyeStep: 'idle' | 'left' | 'right';
  onPlaceEyeClick: ((side: 'left' | 'right', pt: Point2D) => void) | undefined;
  pupilSymmetry: PupilSymmetryMode;
  isolateGlasses: boolean;
  glassesSymmetric: boolean;
  activeOrganTab: AnchorOrganTab;
  activeEyeTarget: 'both' | 'left' | 'right';
  activePartOpacity: number;
  selectedAnchorKey: string | null;
  onSelectAnchorKey: ((key: string | null) => void) | undefined;
  selectedBodyAnchorId: string | null;
  onSelectBodyAnchor: ((id: string | null) => void) | undefined;
  selectionLocked: boolean;
  secondaryAnchorKey: string | null;
  pickingSecondaryMode: boolean;
  compatibleSecondaryKeys: Set<string> | undefined;
  onPickSecondaryAnchorKey: ((key: string) => void) | undefined;
  onFocusPoint: ((pt: Point2D, suggestedZoom?: number) => void) | undefined;
  onDragStateChange: ((isDragging: boolean) => void) | undefined;
  suppressDrag: boolean;
  onBackdropDoubleClick: ((pt: Point2D) => void) | undefined;
  insertLipPointMode: boolean;
  onInsertLipPoint: ((pt: Point2D) => void) | undefined;
  fineEyeContour: boolean;
  insertEyePointMode: boolean;
  onInsertEyePoint: ((side: 'left' | 'right', lid: 'upper' | 'lower', pt: Point2D) => void) | undefined;
  insertHiddenLidPointMode: boolean;
  onInsertHiddenLidPoint: ((side: 'left' | 'right', pt: Point2D) => void) | undefined;
  fineBrowContour: boolean;
  insertBrowPointMode: boolean;
  onInsertBrowPoint: ((side: 'left' | 'right', pt: Point2D) => void) | undefined;
  insertFacePointMode: boolean;
  onInsertFacePoint: ((pt: Point2D) => void) | undefined;
  fadeEyes: boolean;
  fadeMouth: boolean;
  svgRef: MutableRef<SVGSVGElement | null>;
  clearDragStateRef: MutableRef<(() => void) | null>;
  draggingKey: string | null;
  setDraggingKey: Dispatch<SetStateAction<string | null>>;
  hoveredKey: string | null;
  setHoveredKey: Dispatch<SetStateAction<string | null>>;
  draggingMouthGroup: boolean;
  setDraggingMouthGroup: Dispatch<SetStateAction<boolean>>;
  hoveredMouthGroup: boolean;
  setHoveredMouthGroup: Dispatch<SetStateAction<boolean>>;
  draggingFaceGroup: boolean;
  setDraggingFaceGroup: Dispatch<SetStateAction<boolean>>;
  hoveredFaceGroup: boolean;
  setHoveredFaceGroup: Dispatch<SetStateAction<boolean>>;
  draggingEyeGroup: EyeGroupTarget | null;
  setDraggingEyeGroup: Dispatch<SetStateAction<EyeGroupTarget | null>>;
  hoveredEyeGroup: EyeGroupTarget | null;
  setHoveredEyeGroup: Dispatch<SetStateAction<EyeGroupTarget | null>>;
  resizingEye: 'left' | 'right' | null;
  setResizingEye: Dispatch<SetStateAction<'left' | 'right' | null>>;
  hoveredEyeResize: 'left' | 'right' | null;
  setHoveredEyeResize: Dispatch<SetStateAction<'left' | 'right' | null>>;
  eyeResizeHud: EyeResizeHud | null;
  setEyeResizeHud: Dispatch<SetStateAction<EyeResizeHud | null>>;
  resizingIris: 'left' | 'right' | null;
  setResizingIris: Dispatch<SetStateAction<'left' | 'right' | null>>;
  hoveredIrisResize: 'left' | 'right' | null;
  setHoveredIrisResize: Dispatch<SetStateAction<'left' | 'right' | null>>;
  irisResizeHud: IrisResizeHud | null;
  setIrisResizeHud: Dispatch<SetStateAction<IrisResizeHud | null>>;
  rotatingMouth: boolean;
  setRotatingMouth: Dispatch<SetStateAction<boolean>>;
  hoveredMouthRotate: boolean;
  setHoveredMouthRotate: Dispatch<SetStateAction<boolean>>;
  rotatingEye: EyeGroupTarget | null;
  setRotatingEye: Dispatch<SetStateAction<EyeGroupTarget | null>>;
  hoveredEyeRotate: EyeGroupTarget | null;
  setHoveredEyeRotate: Dispatch<SetStateAction<EyeGroupTarget | null>>;
  rotationHud: RotationHud | null;
  setRotationHud: Dispatch<SetStateAction<RotationHud | null>>;
  draggingBodyHandle: BodyDragHandle | null;
  setDraggingBodyHandle: Dispatch<SetStateAction<BodyDragHandle | null>>;
  hoveredBodyLabel: string | null;
  setHoveredBodyLabel: Dispatch<SetStateAction<string | null>>;
  draggingPupil: 'left' | 'right' | null;
  setDraggingPupil: Dispatch<SetStateAction<'left' | 'right' | null>>;
  hoveredPupil: 'left' | 'right' | null;
  setHoveredPupil: Dispatch<SetStateAction<'left' | 'right' | null>>;
  draggingMaskHandle: MaskHandleState | null;
  setDraggingMaskHandle: Dispatch<SetStateAction<MaskHandleState | null>>;
  hoveredMaskHandle: MaskHandleState | null;
  setHoveredMaskHandle: Dispatch<SetStateAction<MaskHandleState | null>>;
  draggingGlassesHandle: GlassesHandleState | null;
  setDraggingGlassesHandle: Dispatch<SetStateAction<GlassesHandleState | null>>;
  hoveredGlassesHandle: GlassesHandleState | null;
  setHoveredGlassesHandle: Dispatch<SetStateAction<GlassesHandleState | null>>;
  glassesHud: GlassesHud | null;
  setGlassesHud: Dispatch<SetStateAction<GlassesHud | null>>;
  svgLayoutWidth: number;
  activeDragRef: MutableRef<ActiveDrag | null>;
  latestPropsRef: MutableRef<LatestOverlayProps>;
  full: FullLandmarks;
  invScale: number;
  touchHitR: number;
  hitRadius: (baseUnits: number) => number;
  clampPoint: (clientX: number, clientY: number) => Point2D | null;
  captureSvgPointer: (pointerId: number) => void;
  releaseSvgPointer: (pointerId: number) => void;
  applySingleLandmarkEdit: (key: LandmarkKey, pt: Point2D, coincidentPartner?: LipAnchorRef | null) => void;
  applyExtraLipAnchorEdit: (side: 'upper' | 'lower', index: number, pt: Point2D) => void;
  applyContourExtraEdit: (field: ContourExtraField, index: number, pt: Point2D) => void;
  startEyeGroupDrag: (target: EyeGroupTarget, e: ReactPointerEvent) => void;
  startEyeResizeDrag: (side: 'left' | 'right', e: ReactPointerEvent) => void;
  startIrisResizeDrag: (side: 'left' | 'right', e: ReactPointerEvent) => void;
  startPupilDrag: (side: 'left' | 'right', e: ReactPointerEvent) => void;
  startMaskHandleDrag: (side: 'left' | 'right', handle: EyeMaskHandleKind, e: ReactPointerEvent) => void;
  resolveBodyHandleAndPoint: (rig: BodyRigState, id: string) => { handle: BodyDragHandle; pt: Point2D } | null;
  startLockedFaceKeyDrag: (keyStr: string, e: ReactPointerEvent) => boolean;
  handleSvgBackdropPointerDown: (e: ReactPointerEvent<SVGSVGElement>) => void;
  handlePointerDown: (key: LandmarkKey, e: ReactPointerEvent) => void;
  handleExtraLipPointerDown: (side: 'upper' | 'lower', index: number, e: ReactPointerEvent) => void;
  handleContourExtraPointerDown: (field: ContourExtraField, index: number, e: ReactPointerEvent) => void;
  handleMouthGroupPointerDown: (e: ReactPointerEvent) => void;
  handleFaceGroupPointerDown: (e: ReactPointerEvent) => void;
  startMouthRotateDrag: (e: ReactPointerEvent) => void;
  startEyeRotateDrag: (target: EyeGroupTarget, e: ReactPointerEvent) => void;
  handleBodyPointerDown: (handle: BodyDragHandle, e: ReactPointerEvent, selectId?: string, ptOverride?: Point2D) => void;
  handleNearestAnchorPointerDownCapture: (e: ReactPointerEvent<SVGSVGElement>) => void;
  leftEyeCfg: ReturnType<typeof import('../../../../core/anchorStorage').getEyeCustomConfig>;
  rightEyeCfg: ReturnType<typeof import('../../../../core/anchorStorage').getEyeCustomConfig>;
  isLeftNative: boolean;
  isRightNative: boolean;
  anyNativeEye: boolean;
  showFineEyeNodes: boolean;
  showFineIrisNodes: boolean;
  showFineBrowNodes: boolean;
  showHiddenLidNodes: boolean;
  visibleAnchors: AnchorMetaItem[];
  lipRingPath: string;
  upperLipCurvePath: string;
  lowerLipCurvePath: string;
  coincidentSummary: CoincidentLipSummary;
  hasCoincidentLipPairs: boolean;
  mouthCenterX: number;
  mouthCenterY: number;
  mouthGroupActive: boolean;
  leftEllipse: EyeEllipse;
  rightEllipse: EyeEllipse;
  eyeMidX: number;
  eyeMidY: number;
  bothEyesRotateHandlePt: Point2D;
  leftEyeRotateHandlePt: Point2D;
  rightEyeRotateHandlePt: Point2D;
  mouthRotateHandlePt: Point2D;
  leftEyeGroupActive: boolean;
  rightEyeGroupActive: boolean;
  bothEyesActive: boolean;
  leftOrbitR: number;
  rightOrbitR: number;
  leftIrisScale: number;
  rightIrisScale: number;
  leftIrisPreviewR: number;
  rightIrisPreviewR: number;
  leftResizeHandlePt: Point2D;
  rightResizeHandlePt: Point2D;
  leftIrisHandlePt: Point2D;
  rightIrisHandlePt: Point2D;
  leftBrowRx: number;
  rightBrowRx: number;
  clampedPartOpacity: number;
  isPartFaded: boolean;
  isAllTab: boolean;
  isMouthTabActive: boolean;
  isEyesTabActive: boolean;
  isLeftEyeTabActive: boolean;
  isRightEyeTabActive: boolean;
  isBrowsTabActive: boolean;
  isFaceTabActive: boolean;
  isHairTabActive: boolean;
  isChinTabActive: boolean;
  isGlassesTabActive: boolean;
  partOpacity: (active: boolean, inactiveOpacity?: number) => number;
  eyeFadeMult: number;
  mouthFadeMult: number;
  mouthAxisDx: number;
  mouthAxisDy: number;
  mouthAxisLen: number;
}
