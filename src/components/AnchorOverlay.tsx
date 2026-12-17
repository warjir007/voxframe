import { memo, type ReactNode, useEffect, useMemo, useRef, useState } from 'react';
import {
  applySymmetricPupilPosition,
  clampEyeCustomConfig,
  clampEyeIrisScale,
  clampEyeNormalizedRadius,
  cloneLandmarks,
  computeEyeEllipse,
  computeEyeMaskBezier,
  type EyeMaskBezier,
  getEyeCustomConfig,
  getEyeIrisScale,
  getEyeNormalizedRadius,
  getGlassesConfig,
  getThroatConfig,
  clampGlassesConfig,
  clearDerivedInnerLipAnchors,
  findCoincidentOppositeLipAnchor,
  formatLipAnchorKeyString,
  getCoincidentLipPairsSummary,
  getFaceContourOrderedPoints,
  type LipAnchorRef,
  type LipFixedIntermediateKey,
  resolveContourPointByKey,
  resolveFullLandmarks,
  setLipAnchorPointInPlace,
} from '../lib/anchorStorage';
import { EYE_GEOMETRY_RATIOS } from '../lib/ocularExpression';
import {
  deriveDefaultArmpitPoint,
  deriveDefaultUpperArmEdgePoint,
  derivePoseHandKeypoints21,
  FINGER_GROUP_ORDER,
  getEnabledFingersMap,
  solveTwoBoneArmIK,
} from '../lib/bodyRigEngine';
import type {
  ArmSkeletonState,
  BodyRigState,
  FaceLandmarks,
  GlassesFrameConfig,
  HandKeypoints21,
  LegSkeletonState,
  Point2D,
  PupilSymmetryMode,
} from '../types';
import {
  ANCHOR_META,
  type AnchorMetaItem,
  type AnchorOrganTab,
  type EyeGroupTarget,
  getEyeRotationCenter,
  getMouthRotationCenter,
  type LandmarkKey,
  normalizeAngleDelta,
  placeEyeAnchor,
  rotateEyeAnchors,
  rotateMouthAnchors,
  scaleEyeAnchors,
  scaleFaceAnchors,
  scaleIrisAnchors,
  scaleMouthAnchors,
  setIrisScaleAnchors,
  syncEyeCircleSubAnchors,
  translateEyeAnchors,
  translateFaceAnchors,
  translateMouthAnchors,
} from '../lib/anchorTransforms';
import {
  eyeMaskBezierToSvgPath,
  buildSmoothClosedPath,
  buildSmoothOpenPath,
} from './anchor-editor/overlayPaths';

export {
  ANCHOR_META,
  type AnchorMetaItem,
  type AnchorOrganTab,
  getEyeRotationCenter,
  getMouthRotationCenter,
  placeEyeAnchor,
  rotateEyeAnchors,
  rotateMouthAnchors,
  scaleEyeAnchors,
  scaleFaceAnchors,
  scaleIrisAnchors,
  scaleMouthAnchors,
  setIrisScaleAnchors,
  syncEyeCircleSubAnchors,
  translateEyeAnchors,
  translateFaceAnchors,
  translateMouthAnchors,
};

export interface AnchorOverlayProps {
  landmarks: FaceLandmarks;
  zoom?: number;
  detailedLipAnchors?: boolean;
  eyeRigAnchors?: boolean;
  syncJawWithMouth?: boolean;
  syncBrowWithEyes?: boolean;
  onChange: (updated: FaceLandmarks) => void;
  editTarget?: 'face' | 'body';
  bodyRig?: BodyRigState | null;
  bodyDragMode?: 'setup' | 'ik';
  show21HandKeypoints?: boolean;
  onBodyRigChange?: (next: BodyRigState) => void;
  placingEyeStep?: 'idle' | 'left' | 'right';
  onPlaceEyeClick?: (side: 'left' | 'right', pt: Point2D) => void;
  pupilSymmetry?: PupilSymmetryMode;
  isolateGlasses?: boolean;
  glassesSymmetric?: boolean;
  activeOrganTab?: AnchorOrganTab;
  activeEyeTarget?: 'both' | 'left' | 'right';
  activePartOpacity?: number;
  selectedAnchorKey?: string | null;
  onSelectAnchorKey?: (key: string | null) => void;
  selectedBodyAnchorId?: string | null;
  onSelectBodyAnchor?: (id: string | null) => void;
  selectionLocked?: boolean;
  secondaryAnchorKey?: string | null;
  pickingSecondaryMode?: boolean;
  compatibleSecondaryKeys?: Set<string>;
  onPickSecondaryAnchorKey?: (key: string) => void;
  onFocusPoint?: (pt: Point2D, suggestedZoom?: number) => void;
  onDragStateChange?: (isDragging: boolean) => void;
  suppressDrag?: boolean;
  onBackdropDoubleClick?: (pt: Point2D) => void;
  insertLipPointMode?: boolean;
  onInsertLipPoint?: (pt: Point2D) => void;
  fineEyeContour?: boolean;
  insertEyePointMode?: boolean;
  onInsertEyePoint?: (side: 'left' | 'right', lid: 'upper' | 'lower', pt: Point2D) => void;
  insertHiddenLidPointMode?: boolean;
  onInsertHiddenLidPoint?: (side: 'left' | 'right', pt: Point2D) => void;
  fineBrowContour?: boolean;
  insertBrowPointMode?: boolean;
  onInsertBrowPoint?: (side: 'left' | 'right', pt: Point2D) => void;
  insertFacePointMode?: boolean;
  onInsertFacePoint?: (pt: Point2D) => void;
  fadeEyes?: boolean;
  fadeMouth?: boolean;
}

type EyeMaskHandleKind = 'inner' | 'outer' | 'upperPeak' | 'lowerTrough' | 'perspectiveOcclusion';


type BodyDragHandle =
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

export const AnchorOverlay = memo(function AnchorOverlay({
  landmarks,
  zoom = 1,
  detailedLipAnchors = false,
  eyeRigAnchors = true,
  syncJawWithMouth = true,
  syncBrowWithEyes = true,
  onChange,
  editTarget = 'face',
  bodyRig = null,
  bodyDragMode = 'ik',
  show21HandKeypoints = true,
  onBodyRigChange,
  placingEyeStep = 'idle',
  onPlaceEyeClick,
  pupilSymmetry = 'parallel',
  isolateGlasses = false,
  glassesSymmetric = true,
  activeOrganTab = 'mouth',
  activeEyeTarget = 'both',
  activePartOpacity = 1,
  selectedAnchorKey = null,
  onSelectAnchorKey,
  selectedBodyAnchorId = null,
  onSelectBodyAnchor,
  selectionLocked = false,
  secondaryAnchorKey = null,
  pickingSecondaryMode = false,
  compatibleSecondaryKeys,
  onPickSecondaryAnchorKey,
  onFocusPoint,
  onDragStateChange,
  suppressDrag = false,
  onBackdropDoubleClick,
  insertLipPointMode = false,
  onInsertLipPoint,
  fineEyeContour = false,
  insertEyePointMode = false,
  onInsertEyePoint,
  insertHiddenLidPointMode = false,
  onInsertHiddenLidPoint,
  fineBrowContour = false,
  insertBrowPointMode = false,
  onInsertBrowPoint,
  insertFacePointMode = false,
  onInsertFacePoint,
  fadeEyes = false,
  fadeMouth = false,
}: AnchorOverlayProps) {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const clearDragStateRef = useRef<(() => void) | null>(null);
  const [draggingKey, setDraggingKey] = useState<string | null>(null);
  const [hoveredKey, setHoveredKey] = useState<string | null>(null);
  const [draggingMouthGroup, setDraggingMouthGroup] = useState(false);
  const [hoveredMouthGroup, setHoveredMouthGroup] = useState(false);
  const [draggingFaceGroup, setDraggingFaceGroup] = useState(false);
  const [hoveredFaceGroup, setHoveredFaceGroup] = useState(false);
  const [draggingEyeGroup, setDraggingEyeGroup] = useState<EyeGroupTarget | null>(null);
  const [hoveredEyeGroup, setHoveredEyeGroup] = useState<EyeGroupTarget | null>(null);
  const [resizingEye, setResizingEye] = useState<'left' | 'right' | null>(null);
  const [hoveredEyeResize, setHoveredEyeResize] = useState<'left' | 'right' | null>(null);
  const [eyeResizeHud, setEyeResizeHud] = useState<{
    cx: number;
    cy: number;
    r: number;
    pct: number;
  } | null>(null);
  const [resizingIris, setResizingIris] = useState<'left' | 'right' | null>(null);
  const [hoveredIrisResize, setHoveredIrisResize] = useState<'left' | 'right' | null>(null);
  const [irisResizeHud, setIrisResizeHud] = useState<{
    cx: number;
    cy: number;
    irisR: number;
    pct: number;
  } | null>(null);
  const [rotatingMouth, setRotatingMouth] = useState(false);
  const [hoveredMouthRotate, setHoveredMouthRotate] = useState(false);
  const [rotatingEye, setRotatingEye] = useState<EyeGroupTarget | null>(null);
  const [hoveredEyeRotate, setHoveredEyeRotate] = useState<EyeGroupTarget | null>(null);
  const [rotationHud, setRotationHud] = useState<{
    pivot: Point2D;
    handlePt: Point2D;
    deg: number;
    color: string;
  } | null>(null);
  const [draggingBodyHandle, setDraggingBodyHandle] = useState<BodyDragHandle | null>(null);
  const [hoveredBodyLabel, setHoveredBodyLabel] = useState<string | null>(null);
  const [draggingPupil, setDraggingPupil] = useState<'left' | 'right' | null>(null);
  const [hoveredPupil, setHoveredPupil] = useState<'left' | 'right' | null>(null);
  const [draggingMaskHandle, setDraggingMaskHandle] = useState<{
    side: 'left' | 'right';
    handle: EyeMaskHandleKind;
  } | null>(null);
  const [hoveredMaskHandle, setHoveredMaskHandle] = useState<{
    side: 'left' | 'right';
    handle: EyeMaskHandleKind;
  } | null>(null);
  const [draggingGlassesHandle, setDraggingGlassesHandle] = useState<{
    side: 'left' | 'right';
    kind: 'center' | 'width' | 'height' | 'rim';
  } | null>(null);
  const [hoveredGlassesHandle, setHoveredGlassesHandle] = useState<{
    side: 'left' | 'right';
    kind: 'center' | 'width' | 'height' | 'rim';
  } | null>(null);
  const [glassesHud, setGlassesHud] = useState<{
    x: number;
    y: number;
    title: string;
    detail: string;
  } | null>(null);
  // Layout width (pre-zoom) of the square stage, used to size invisible hit
  // areas to a >=44px-equivalent touch target at any viewport/zoom.
  const [svgLayoutWidth, setSvgLayoutWidth] = useState(480);
  useEffect(() => {
    const el = svgRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const update = () => {
      const w = el.getBoundingClientRect().width / Math.max(zoom, 0.5);
      if (w > 0) setSvgLayoutWidth((cur) => (Math.abs(cur - w) > 2 ? w : cur));
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, [editTarget, zoom]);

  type ActiveDrag =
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
          | 'faceExtra';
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

  const activeDragRef = useRef<ActiveDrag | null>(null);
  const latestPropsRef = useRef({
    landmarks,
    detailedLipAnchors,
    fineEyeContour,
    fineBrowContour,
    syncJawWithMouth,
    syncBrowWithEyes,
    onChange,
    bodyRig,
    onBodyRigChange,
    pupilSymmetry,
    glassesSymmetric,
    onDragStateChange,
    selectionLocked,
    selectedAnchorKey,
    selectedBodyAnchorId,
    pickingSecondaryMode,
    onPickSecondaryAnchorKey,
  });
  latestPropsRef.current = {
    landmarks,
    detailedLipAnchors,
    fineEyeContour,
    fineBrowContour,
    syncJawWithMouth,
    syncBrowWithEyes,
    onChange,
    bodyRig,
    onBodyRigChange,
    pupilSymmetry,
    glassesSymmetric,
    onDragStateChange,
    selectionLocked,
    selectedAnchorKey,
    selectedBodyAnchorId,
    pickingSecondaryMode,
    onPickSecondaryAnchorKey,
  };

  const full = useMemo(() => resolveFullLandmarks(landmarks), [landmarks]);

  // Keep handles crisp & compact when zoomed in for precise placement
  const invScale = 1 / Math.max(1, Math.pow(zoom, 0.72));

  // Invisible hit radius (in 0-1000 stage units) for a handle whose visual
  // base radius is `baseUnits`. Guarantees a ~44px-diameter touch target on
  // small screens (e.g. r=60 units on a 363px stage) while staying compact
  // on desktop; dense handles cap at 2.4x base and rely on the
  // nearest-anchor capture below for the remaining reach.
  const touchHitR = Math.min(
    64,
    22000 / Math.max(240, svgLayoutWidth * Math.max(zoom, 0.5))
  );
  const hitRadius = (baseUnits: number) =>
    Math.max(baseUnits * invScale, Math.min(touchHitR, baseUnits * 2.4));

  const clampPoint = (clientX: number, clientY: number): Point2D | null => {
    const svg = svgRef.current;
    if (!svg) return null;
    const rect = svg.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    const rawX = ((clientX - rect.left) / rect.width) * 1000;
    const rawY = ((clientY - rect.top) / rect.height) * 1000;
    if (!Number.isFinite(rawX) || !Number.isFinite(rawY)) return null;
    const x = Math.max(0, Math.min(1000, rawX));
    const y = Math.max(0, Math.min(1000, rawY));
    return { x: Math.round(x), y: Math.round(y) };
  };

  const captureSvgPointer = (pointerId: number) => {
    latestPropsRef.current.onDragStateChange?.(true);
    try {
      svgRef.current?.setPointerCapture(pointerId);
    } catch {
      // Ignore capture errors on synthetic/unmounted pointers; window listeners still track drag
    }
  };

  const releaseSvgPointer = (pointerId: number) => {
    try {
      if (svgRef.current?.hasPointerCapture?.(pointerId)) {
        svgRef.current.releasePointerCapture(pointerId);
      }
    } catch {
      // Ignore release errors
    }
  };

  const isMovableLipContourKey = (key: LandmarkKey): key is LipFixedIntermediateKey =>
    key === 'upperLipLeft' ||
    key === 'upperLip' ||
    key === 'upperLipRight' ||
    key === 'lowerLipLeft' ||
    key === 'lowerLip' ||
    key === 'lowerLipRight';

  const applySingleLandmarkEdit = (
    key: LandmarkKey,
    pt: Point2D,
    coincidentPartner?: LipAnchorRef | null
  ) => {
    const {
      landmarks: curLm,
      detailedLipAnchors: showDetailedLips,
      fineEyeContour: isFineEye,
      onChange: emit,
    } = latestPropsRef.current;
    const curFull = resolveFullLandmarks(curLm);
    const next = cloneLandmarks(curLm);
    (next as unknown as Record<string, unknown>)[key] = pt;

    const isMainMouthAnchor =
      key === 'mouthLeft' ||
      key === 'mouthRight' ||
      key === 'upperLip' ||
      key === 'lowerLip';

    const isLeftEyeContourKey =
      key === 'leftEyeInner' ||
      key === 'leftEyeBottom' ||
      key === 'leftUpperLidQ1' ||
      key === 'leftUpperLidQ2' ||
      key === 'leftLowerLidQ1' ||
      key === 'leftLowerLidQ2';
    const isRightEyeContourKey =
      key === 'rightEyeInner' ||
      key === 'rightEyeBottom' ||
      key === 'rightUpperLidQ1' ||
      key === 'rightUpperLidQ2' ||
      key === 'rightLowerLidQ1' ||
      key === 'rightLowerLidQ2';
    const isLeftIrisContourKey =
      key === 'leftIrisTop' ||
      key === 'leftIrisBottom' ||
      key === 'leftIrisLeft' ||
      key === 'leftIrisRight';
    const isRightIrisContourKey =
      key === 'rightIrisTop' ||
      key === 'rightIrisBottom' ||
      key === 'rightIrisLeft' ||
      key === 'rightIrisRight';

    if (isMainMouthAnchor) {
      clearDerivedInnerLipAnchors(next);
      if (!showDetailedLips) {
        delete next.upperLipLeft;
        delete next.upperLipRight;
        delete next.lowerLipLeft;
        delete next.lowerLipRight;
      } else {
        next.upperLipLeft = next.upperLipLeft ?? curFull.upperLipLeft;
        next.upperLipRight = next.upperLipRight ?? curFull.upperLipRight;
        next.lowerLipLeft = next.lowerLipLeft ?? curFull.lowerLipLeft;
        next.lowerLipRight = next.lowerLipRight ?? curFull.lowerLipRight;
      }
    } else if (isMovableLipContourKey(key)) {
      clearDerivedInnerLipAnchors(next);
    } else if (key === 'leftEyeOuter' || key === 'leftEyeTop') {
      next.leftEyeOuter = key === 'leftEyeOuter' ? pt : curFull.leftEyeOuter;
      next.leftEyeTop = key === 'leftEyeTop' ? pt : curFull.leftEyeTop;
      if (isFineEye || curLm.leftEyeContourActive) {
        next.leftEyeContourActive = true;
        next.leftEyeInner = next.leftEyeInner ?? { ...curFull.leftEyeInner };
        next.leftEyeBottom = next.leftEyeBottom ?? { ...curFull.leftEyeBottom };
        next.leftUpperLidQ1 = next.leftUpperLidQ1 ?? { ...curFull.leftUpperLidQ1 };
        next.leftUpperLidQ2 = next.leftUpperLidQ2 ?? { ...curFull.leftUpperLidQ2 };
        next.leftLowerLidQ1 = next.leftLowerLidQ1 ?? { ...curFull.leftLowerLidQ1 };
        next.leftLowerLidQ2 = next.leftLowerLidQ2 ?? { ...curFull.leftLowerLidQ2 };
      } else {
        delete next.leftEyeInner;
        delete next.leftEyeBottom;
        delete next.leftUpperLidQ1;
        delete next.leftUpperLidQ2;
        delete next.leftLowerLidQ1;
        delete next.leftLowerLidQ2;
      }
    } else if (key === 'rightEyeOuter' || key === 'rightEyeTop') {
      next.rightEyeOuter = key === 'rightEyeOuter' ? pt : curFull.rightEyeOuter;
      next.rightEyeTop = key === 'rightEyeTop' ? pt : curFull.rightEyeTop;
      if (isFineEye || curLm.rightEyeContourActive) {
        next.rightEyeContourActive = true;
        next.rightEyeInner = next.rightEyeInner ?? { ...curFull.rightEyeInner };
        next.rightEyeBottom = next.rightEyeBottom ?? { ...curFull.rightEyeBottom };
        next.rightUpperLidQ1 = next.rightUpperLidQ1 ?? { ...curFull.rightUpperLidQ1 };
        next.rightUpperLidQ2 = next.rightUpperLidQ2 ?? { ...curFull.rightUpperLidQ2 };
        next.rightLowerLidQ1 = next.rightLowerLidQ1 ?? { ...curFull.rightLowerLidQ1 };
        next.rightLowerLidQ2 = next.rightLowerLidQ2 ?? { ...curFull.rightLowerLidQ2 };
      } else {
        delete next.rightEyeInner;
        delete next.rightEyeBottom;
        delete next.rightUpperLidQ1;
        delete next.rightUpperLidQ2;
        delete next.rightLowerLidQ1;
        delete next.rightLowerLidQ2;
      }
    } else if (isLeftEyeContourKey) {
      next.leftEyeContourActive = true;
      next.leftEyeInner = next.leftEyeInner ?? { ...curFull.leftEyeInner };
      next.leftEyeOuter = next.leftEyeOuter ?? { ...curFull.leftEyeOuter };
      next.leftEyeTop = next.leftEyeTop ?? { ...curFull.leftEyeTop };
      next.leftEyeBottom = next.leftEyeBottom ?? { ...curFull.leftEyeBottom };
      next.leftUpperLidQ1 = next.leftUpperLidQ1 ?? { ...curFull.leftUpperLidQ1 };
      next.leftUpperLidQ2 = next.leftUpperLidQ2 ?? { ...curFull.leftUpperLidQ2 };
      next.leftLowerLidQ1 = next.leftLowerLidQ1 ?? { ...curFull.leftLowerLidQ1 };
      next.leftLowerLidQ2 = next.leftLowerLidQ2 ?? { ...curFull.leftLowerLidQ2 };
      next[key] = pt;
    } else if (isRightEyeContourKey) {
      next.rightEyeContourActive = true;
      next.rightEyeInner = next.rightEyeInner ?? { ...curFull.rightEyeInner };
      next.rightEyeOuter = next.rightEyeOuter ?? { ...curFull.rightEyeOuter };
      next.rightEyeTop = next.rightEyeTop ?? { ...curFull.rightEyeTop };
      next.rightEyeBottom = next.rightEyeBottom ?? { ...curFull.rightEyeBottom };
      next.rightUpperLidQ1 = next.rightUpperLidQ1 ?? { ...curFull.rightUpperLidQ1 };
      next.rightUpperLidQ2 = next.rightUpperLidQ2 ?? { ...curFull.rightUpperLidQ2 };
      next.rightLowerLidQ1 = next.rightLowerLidQ1 ?? { ...curFull.rightLowerLidQ1 };
      next.rightLowerLidQ2 = next.rightLowerLidQ2 ?? { ...curFull.rightLowerLidQ2 };
      next[key] = pt;
    } else if (isLeftIrisContourKey) {
      next.leftIrisContourActive = true;
      next.leftIrisTop = next.leftIrisTop ?? { ...curFull.leftIrisTop };
      next.leftIrisBottom = next.leftIrisBottom ?? { ...curFull.leftIrisBottom };
      next.leftIrisLeft = next.leftIrisLeft ?? { ...curFull.leftIrisLeft };
      next.leftIrisRight = next.leftIrisRight ?? { ...curFull.leftIrisRight };
      next[key] = pt;
    } else if (isRightIrisContourKey) {
      next.rightIrisContourActive = true;
      next.rightIrisTop = next.rightIrisTop ?? { ...curFull.rightIrisTop };
      next.rightIrisBottom = next.rightIrisBottom ?? { ...curFull.rightIrisBottom };
      next.rightIrisLeft = next.rightIrisLeft ?? { ...curFull.rightIrisLeft };
      next.rightIrisRight = next.rightIrisRight ?? { ...curFull.rightIrisRight };
      next[key] = pt;
    } else if (key === 'leftBrow' || key === 'rightBrow') {
      next[key] = pt;
    } else if (key === 'leftBrowInner' || key === 'leftBrowPeak' || key === 'leftBrowTail') {
      next.leftBrowInner = next.leftBrowInner ?? { ...curFull.leftBrowInner };
      next.leftBrowPeak = next.leftBrowPeak ?? { ...curFull.leftBrowPeak };
      next.leftBrowTail = next.leftBrowTail ?? { ...curFull.leftBrowTail };
      next[key] = pt;
    } else if (key === 'rightBrowInner' || key === 'rightBrowPeak' || key === 'rightBrowTail') {
      next.rightBrowInner = next.rightBrowInner ?? { ...curFull.rightBrowInner };
      next.rightBrowPeak = next.rightBrowPeak ?? { ...curFull.rightBrowPeak };
      next.rightBrowTail = next.rightBrowTail ?? { ...curFull.rightBrowTail };
      next[key] = pt;
    } else if (
      key === 'faceTop' ||
      key === 'faceTempleLeft' ||
      key === 'faceTempleRight' ||
      key === 'faceCheekLeft' ||
      key === 'faceCheekRight'
    ) {
      next.faceContourActive = true;
      next.faceTop = next.faceTop ?? { ...curFull.faceTop };
      next.faceTempleLeft = next.faceTempleLeft ?? { ...curFull.faceTempleLeft };
      next.faceTempleRight = next.faceTempleRight ?? { ...curFull.faceTempleRight };
      next.faceCheekLeft = next.faceCheekLeft ?? { ...curFull.faceCheekLeft };
      next.faceCheekRight = next.faceCheekRight ?? { ...curFull.faceCheekRight };
      next[key] = pt;
    }

    emit(next);
  };

  const applyExtraLipAnchorEdit = (
    side: 'upper' | 'lower',
    index: number,
    pt: Point2D
  ) => {
    const { landmarks: curLm, onChange: emit } = latestPropsRef.current;
    const next = cloneLandmarks(curLm);
    setLipAnchorPointInPlace(next, { kind: 'extra', side, index }, pt);
    clearDerivedInnerLipAnchors(next);
    emit(next);
  };

  const applyContourExtraEdit = (
    field:
      | 'leftUpperLidExtra'
      | 'leftLowerLidExtra'
      | 'leftHiddenLidExtra'
      | 'rightUpperLidExtra'
      | 'rightLowerLidExtra'
      | 'rightHiddenLidExtra'
      | 'leftBrowExtra'
      | 'rightBrowExtra'
      | 'hairExtra'
      | 'faceExtra',
    index: number,
    pt: Point2D
  ) => {
    const { landmarks: curLm, onChange: emit } = latestPropsRef.current;
    const next = cloneLandmarks(curLm);
    const arr = Array.isArray(next[field]) ? [...next[field]!] : [];
    if (index >= 0 && index < arr.length) {
      arr[index] = {
        x: Math.max(10, Math.min(990, Math.round(pt.x * 10) / 10)),
        y: Math.max(10, Math.min(990, Math.round(pt.y * 10) / 10)),
      };
      next[field] = arr;
      if (field === 'leftUpperLidExtra' || field === 'leftLowerLidExtra' || field === 'leftHiddenLidExtra') {
        next.leftEyeContourActive = true;
      } else if (field === 'rightUpperLidExtra' || field === 'rightLowerLidExtra' || field === 'rightHiddenLidExtra') {
        next.rightEyeContourActive = true;
      } else if (field === 'hairExtra') {
        next.hairContourActive = true;
      } else if (field === 'faceExtra') {
        next.faceContourActive = true;
      }
      emit(next);
    }
  };

  useEffect(() => {
    if (suppressDrag) {
      clearDragStateRef.current?.();
    }
  }, [suppressDrag]);

  useEffect(() => {
    let dragMoveRafId = 0;
    let pendingMove: { clientX: number; clientY: number; shiftKey: boolean; pointerId: number } | null = null;
    let lastEmitDragObj: ActiveDrag | null = null;
    let lastEmitSignature: string | null = null;

    const processPointerMove = (clientX: number, clientY: number, shiftKey: boolean, pointerId: number) => {
      const drag = activeDragRef.current;
      if (!drag || pointerId !== drag.pointerId) return;
      if (lastEmitDragObj !== drag) {
        lastEmitDragObj = drag;
        lastEmitSignature = null;
      }
      const pt = clampPoint(clientX, clientY);
      if (!pt) return;

      const {
        syncJawWithMouth: includeJaw,
        syncBrowWithEyes: includeBrows,
        onChange: emitLandmarks,
        bodyRig: curBodyRig,
        onBodyRigChange: emitBodyRig,
        pupilSymmetry: curPupilSymmetry,
      } = latestPropsRef.current;

      if (drag.kind === 'body') {
        if (!curBodyRig || !emitBodyRig) return;
        const handle = drag.handle;
        const movedPt: Point2D = {
          x: Math.max(0, Math.min(1000, Math.round(drag.origPt.x + (pt.x - drag.startPt.x)))),
          y: Math.max(0, Math.min(1000, Math.round(drag.origPt.y + (pt.y - drag.startPt.y)))),
        };
        const sig = `body:${movedPt.x},${movedPt.y}`;
        if (sig === lastEmitSignature) return;
        lastEmitSignature = sig;

        if (handle.kind === 'ik') {
          const sideKey = handle.side === 'left' ? 'leftArm' : 'rightArm';
          const curArm = curBodyRig.anchors[sideKey];
          const nextTargets = {
            ...(curBodyRig.ikTargets ?? {}),
            ...(handle.side === 'left' ? { leftWrist: movedPt } : { rightWrist: movedPt }),
          };
          emitBodyRig({
            ...curBodyRig,
            detected: true,
            hasVisibleArms: true,
            anchors: {
              ...curBodyRig.anchors,
              [sideKey]: {
                ...curArm,
                visible: true,
                confidence: Math.max(0.75, curArm.confidence),
              },
            },
            ikTargets: nextTargets,
          });
          return;
        }

        if (handle.kind === 'torso') {
          emitBodyRig({
            ...curBodyRig,
            source: 'manual',
            anchors: {
              ...curBodyRig.anchors,
              [handle.key]: movedPt,
            },
          });
          return;
        }

        if (handle.kind === 'leg') {
          const curLeg = curBodyRig.anchors[handle.side];
          if (!curLeg) return;
          const nextLeg: LegSkeletonState = {
            ...curLeg,
            visible: true,
            confidence: Math.max(0.75, curLeg.confidence),
            [handle.joint]: movedPt,
          };
          emitBodyRig({
            ...curBodyRig,
            source: 'manual',
            detected: true,
            anchors: {
              ...curBodyRig.anchors,
              [handle.side]: nextLeg,
            },
          });
          return;
        }

        if (handle.kind === 'handKeypoint') {
          const sideKey = handle.side;
          const curArm = curBodyRig.anchors[sideKey];
          const baseHk =
            curArm.handKeypoints ??
            derivePoseHandKeypoints21(
              curArm.wrist,
              curArm.elbow,
              sideKey === 'leftArm',
              curArm.poseClass,
              curArm.fingerCurls,
              curArm.handRadius ?? 30
            );
          emitBodyRig({
            ...curBodyRig,
            source: 'manual',
            detected: true,
            hasVisibleArms: true,
            anchors: {
              ...curBodyRig.anchors,
              [sideKey]: {
                ...curArm,
                visible: true,
                handKeypoints: {
                  ...baseHk,
                  [handle.kpKey]: movedPt,
                },
              },
            },
          });
          return;
        }

        // Move ONLY the selected arm joint; never shift palmCenter/handKeypoints or other siblings
        const sideKey = handle.side;
        const curArm = curBodyRig.anchors[sideKey];
        const nextArm: ArmSkeletonState = {
          ...curArm,
          visible: true,
          confidence: Math.max(0.75, curArm.confidence),
          [handle.joint]: movedPt,
        };

        emitBodyRig({
          ...curBodyRig,
          source: 'manual',
          detected: true,
          hasVisibleArms: true,
          anchors: {
            ...curBodyRig.anchors,
            [sideKey]: nextArm,
          },
        });
        return;
      }

      if (drag.kind === 'dragGlasses') {
        const dx = pt.x - drag.startPt.x;
        const dy = pt.y - drag.startPt.y;
        const next = cloneLandmarks(drag.snapshot);
        const curGlasses = getGlassesConfig(next);
        const updatedGlasses = { ...curGlasses, enabled: true };
        const snapGlasses = drag.snapshot.glassesConfig ?? curGlasses;
        if (latestPropsRef.current.glassesSymmetric) {
          updatedGlasses.left = {
            ...curGlasses.left,
            cx: Math.max(20, Math.min(980, Math.round(snapGlasses.left.cx + dx))),
            cy: Math.max(20, Math.min(980, Math.round(snapGlasses.left.cy + dy))),
          };
          updatedGlasses.right = {
            ...curGlasses.right,
            cx: Math.max(20, Math.min(980, Math.round(snapGlasses.right.cx + dx))),
            cy: Math.max(20, Math.min(980, Math.round(snapGlasses.right.cy + dy))),
          };
        } else if (drag.side === 'left') {
          updatedGlasses.left = {
            ...curGlasses.left,
            cx: Math.max(20, Math.min(980, Math.round(snapGlasses.left.cx + dx))),
            cy: Math.max(20, Math.min(980, Math.round(snapGlasses.left.cy + dy))),
          };
        } else if (drag.side === 'right') {
          updatedGlasses.right = {
            ...curGlasses.right,
            cx: Math.max(20, Math.min(980, Math.round(snapGlasses.right.cx + dx))),
            cy: Math.max(20, Math.min(980, Math.round(snapGlasses.right.cy + dy))),
          };
        }
        next.glassesConfig = clampGlassesConfig(updatedGlasses, next);
        setGlassesHud({
          x: pt.x,
          y: pt.y - 25 * invScale,
          title: drag.side === 'left' ? 'L Center (左镜片中心)' : 'R Center (右镜片中心)',
          detail: `X: ${Math.round(drag.side === 'left' ? updatedGlasses.left.cx : updatedGlasses.right.cx)} | Y: ${Math.round(drag.side === 'left' ? updatedGlasses.left.cy : updatedGlasses.right.cy)}`,
        });
        emitLandmarks(next);
        return;
      }

      if (drag.kind === 'resizeGlassesWidth') {
        const snapLens = drag.side === 'left' ? drag.snapshot.glassesConfig?.left : drag.snapshot.glassesConfig?.right;
        const tiltDeg = snapLens?.tiltDeg ?? 0;
        const rad = (tiltDeg * Math.PI) / 180;
        const cosR = Math.cos(-rad);
        const sinR = Math.sin(-rad);
        const dx = pt.x - drag.center.x;
        const dy = pt.y - drag.center.y;
        const lx = dx * cosR - dy * sinR;
        const newRx = Math.max(15, Math.min(240, Math.round(Math.abs(lx))));
        const next = cloneLandmarks(drag.snapshot);
        const curGlasses = getGlassesConfig(next);
        const updatedGlasses = { ...curGlasses, enabled: true };
        if (latestPropsRef.current.glassesSymmetric) {
          updatedGlasses.left = { ...curGlasses.left, rx: newRx };
          updatedGlasses.right = { ...curGlasses.right, rx: newRx };
        } else if (drag.side === 'left') {
          updatedGlasses.left = { ...curGlasses.left, rx: newRx };
        } else {
          updatedGlasses.right = { ...curGlasses.right, rx: newRx };
        }
        next.glassesConfig = clampGlassesConfig(updatedGlasses, next);
        setGlassesHud({
          x: pt.x,
          y: pt.y - 25 * invScale,
          title: 'Lens Width Radius / 镜框半宽 (rx)',
          detail: `rx: ${newRx}px (全宽: ${newRx * 2}px) ${latestPropsRef.current.glassesSymmetric ? '[双镜对称]' : '[单侧]'}`,
        });
        emitLandmarks(next);
        return;
      }

      if (drag.kind === 'resizeGlassesHeight') {
        const snapLens = drag.side === 'left' ? drag.snapshot.glassesConfig?.left : drag.snapshot.glassesConfig?.right;
        const tiltDeg = snapLens?.tiltDeg ?? 0;
        const rad = (tiltDeg * Math.PI) / 180;
        const cosR = Math.cos(-rad);
        const sinR = Math.sin(-rad);
        const dx = pt.x - drag.center.x;
        const dy = pt.y - drag.center.y;
        const ly = dx * sinR + dy * cosR;
        const newRy = Math.max(12, Math.min(200, Math.round(Math.abs(ly))));
        const next = cloneLandmarks(drag.snapshot);
        const curGlasses = getGlassesConfig(next);
        const updatedGlasses = { ...curGlasses, enabled: true };
        if (latestPropsRef.current.glassesSymmetric) {
          updatedGlasses.left = { ...curGlasses.left, ry: newRy };
          updatedGlasses.right = { ...curGlasses.right, ry: newRy };
        } else if (drag.side === 'left') {
          updatedGlasses.left = { ...curGlasses.left, ry: newRy };
        } else {
          updatedGlasses.right = { ...curGlasses.right, ry: newRy };
        }
        next.glassesConfig = clampGlassesConfig(updatedGlasses, next);
        setGlassesHud({
          x: pt.x,
          y: pt.y - 25 * invScale,
          title: 'Lens Height Radius / 镜框半高 (ry)',
          detail: `ry: ${newRy}px (全高: ${newRy * 2}px) ${latestPropsRef.current.glassesSymmetric ? '[双镜对称]' : '[单侧]'}`,
        });
        emitLandmarks(next);
        return;
      }

      if (drag.kind === 'resizeGlassesRim') {
        const snapLens = drag.side === 'left' ? drag.snapshot.glassesConfig?.left : drag.snapshot.glassesConfig?.right;
        const tiltDeg = snapLens?.tiltDeg ?? 0;
        const rad = (tiltDeg * Math.PI) / 180;
        const cosR = Math.cos(-rad);
        const sinR = Math.sin(-rad);
        const dx = pt.x - drag.center.x;
        const dy = pt.y - drag.center.y;
        const ly = dx * sinR + dy * cosR;
        const rawOffset = Math.abs(ly) - drag.lensRy;
        const newRim = Math.max(4, Math.min(48, Math.round(rawOffset)));
        const next = cloneLandmarks(drag.snapshot);
        const curGlasses = getGlassesConfig(next);
        const updatedGlasses = { ...curGlasses, enabled: true, rimThickness: newRim };
        next.glassesConfig = clampGlassesConfig(updatedGlasses, next);
        setGlassesHud({
          x: pt.x,
          y: pt.y - 25 * invScale,
          title: 'Protection Margin / 保护外扩半径 (rimThickness)',
          detail: `厚度: +${newRim}px (形变冻结保护区)`,
        });
        emitLandmarks(next);
        return;
      }

      if (drag.kind === 'mouth') {
        emitLandmarks(
          translateMouthAnchors(
            drag.snapshot,
            pt.x - drag.startPt.x,
            pt.y - drag.startPt.y,
            includeJaw
          )
        );
        return;
      }

      if (drag.kind === 'face') {
        emitLandmarks(
          translateFaceAnchors(
            drag.snapshot,
            pt.x - drag.startPt.x,
            pt.y - drag.startPt.y
          )
        );
        return;
      }

      if (drag.kind === 'eye') {
        emitLandmarks(
          translateEyeAnchors(
            drag.snapshot,
            pt.x - drag.startPt.x,
            pt.y - drag.startPt.y,
            drag.target,
            includeBrows
          )
        );
        return;
      }

      if (drag.kind === 'resizeEye') {
        const distPx = Math.hypot(pt.x - drag.center.x, pt.y - drag.center.y);
        const nextRadiusNorm = clampEyeNormalizedRadius(distPx / 1000);
        const next = cloneLandmarks(drag.snapshot);
        syncEyeCircleSubAnchors(next, drag.side, drag.center, nextRadiusNorm);
        setEyeResizeHud({
          cx: drag.center.x,
          cy: drag.center.y,
          r: nextRadiusNorm * 1000,
          pct: Math.round(nextRadiusNorm * 1000) / 10,
        });
        emitLandmarks(next);
        return;
      }

      if (drag.kind === 'resizeIris') {
        const distPx = Math.hypot(pt.x - drag.center.x, pt.y - drag.center.y);
        const baseIrisPx = Math.max(2, drag.orbitR * EYE_GEOMETRY_RATIOS.irisRatio);
        const nextScale = clampEyeIrisScale(distPx / baseIrisPx);
        const nextIrisPx = Math.max(
          1.5,
          Math.min(drag.orbitR * 0.92, baseIrisPx * nextScale)
        );
        const next = setIrisScaleAnchors(drag.snapshot, nextScale, drag.side);
        setIrisResizeHud({
          cx: drag.center.x,
          cy: drag.center.y,
          irisR: nextIrisPx,
          pct: Math.round(nextScale * 100),
        });
        emitLandmarks(next);
        return;
      }

      if (drag.kind === 'dragPupil') {
        const dx = pt.x - drag.center.x;
        const dy = pt.y - drag.center.y;
        const maxOff = Math.max(2, drag.maxOffset);
        let nx = Math.max(-1, Math.min(1, dx / maxOff));
        let ny = Math.max(-1, Math.min(1, -dy / maxOff));
        const mag = Math.hypot(nx, ny);
        if (mag > 1) {
          nx /= mag;
          ny /= mag;
        }
        if (Math.hypot(dx, dy) < 2.2) {
          nx = 0;
          ny = 0;
        }
        const next = applySymmetricPupilPosition(
          drag.snapshot,
          drag.side,
          Math.round(nx * 100) / 100,
          Math.round(ny * 100) / 100,
          curPupilSymmetry
        );
        emitLandmarks(next);
        return;
      }

      if (drag.kind === 'dragMask') {
        const next = cloneLandmarks(drag.snapshot);
        const curCfg = getEyeCustomConfig(next, drag.side);
        const m = { ...curCfg.mask };
        const sign = drag.side === 'left' ? -1 : 1;
        const tiltRad = (m.tiltDeg * Math.PI) / 180;
        const rotBack = sign * tiltRad;
        const cosR = Math.cos(rotBack);
        const sinR = Math.sin(rotBack);
        const dx = pt.x - drag.center.x;
        const dy = pt.y - drag.center.y;
        const lx = dx * cosR - dy * sinR;
        const ly = dx * sinR + dy * cosR;
        const rPx = Math.max(8, drag.orbitR);
        const halfW = Math.max(4, rPx * m.widthScale);

        if (drag.handle === 'inner') {
          m.widthScale = Math.max(0.55, Math.min(1.25, (-sign * lx) / rPx));
          m.innerLift = Math.max(-0.45, Math.min(0.45, -ly / rPx));
        } else if (drag.handle === 'outer') {
          m.widthScale = Math.max(0.55, Math.min(1.25, (sign * lx) / rPx));
          m.outerLift = Math.max(-0.45, Math.min(0.45, -ly / rPx));
        } else if (drag.handle === 'upperPeak') {
          const cl = curCfg.eyelidClosure;
          const openDenom = Math.max(0.18, 1 - cl * 0.78);
          m.heightScale = Math.max(0.18, Math.min(1.15, -ly / (rPx * openDenom)));
          m.upperPeakX = Math.max(-0.45, Math.min(0.45, (sign * lx) / halfW));
        } else if (drag.handle === 'lowerTrough') {
          const cl = curCfg.eyelidClosure;
          const openDenom = Math.max(0.22, 1 - cl * 0.22);
          m.heightScale = Math.max(0.18, Math.min(1.15, ly / (rPx * openDenom)));
          m.lowerPeakX = Math.max(-0.45, Math.min(0.45, (sign * lx) / halfW));
        } else if (drag.handle === 'perspectiveOcclusion') {
          const occ = curCfg.perspectiveOcclusion ?? {
            enabled: true,
            side: 'inner',
            inset: 0.35,
            angleDeg: 0,
            curvature: 0.15,
          };
          const isNasal = (occ.side ?? 'inner') !== 'outer';
          const distFromEdge = isNasal
            ? (lx - (-sign * halfW)) * sign
            : (sign * halfW - lx) * sign;
          const nextInset = Math.max(0.05, Math.min(0.85, distFromEdge / (2 * halfW)));
          const nextAngle = Math.max(-45, Math.min(45, Math.round((ly / halfW) * 45)));
          const updatedCfg = clampEyeCustomConfig({
            ...curCfg,
            perspectiveOcclusion: {
              ...occ,
              enabled: true,
              inset: nextInset,
              angleDeg: nextAngle,
            },
          });
          if (drag.side === 'left') next.leftEyeConfig = updatedCfg;
          else next.rightEyeConfig = updatedCfg;
          emitLandmarks(next);
          return;
        }

        const updatedCfg = clampEyeCustomConfig({
          ...curCfg,
          maskPreset: 'custom',
          mask: m,
        });
        if (drag.side === 'left') next.leftEyeConfig = updatedCfg;
        else next.rightEyeConfig = updatedCfg;
        emitLandmarks(next);
        return;
      }

      if (drag.kind === 'rotateMouth') {
        const curAngle = Math.atan2(pt.y - drag.pivot.y, pt.x - drag.pivot.x);
        const step = normalizeAngleDelta(curAngle - drag.lastAngle);
        drag.accumulatedDelta += step;
        drag.lastAngle = curAngle;
        const effectiveAngle = shiftKey
          ? Math.round((drag.accumulatedDelta * 180) / Math.PI / 5) * 5 * (Math.PI / 180)
          : drag.accumulatedDelta;
        setRotationHud({
          pivot: drag.pivot,
          handlePt: pt,
          deg: Math.round((effectiveAngle * 180) / Math.PI),
          color: '#34d399',
        });
        emitLandmarks(
          rotateMouthAnchors(drag.snapshot, effectiveAngle, includeJaw, drag.pivot)
        );
        return;
      }

      if (drag.kind === 'rotateEye') {
        const curAngle = Math.atan2(pt.y - drag.pivot.y, pt.x - drag.pivot.x);
        const step = normalizeAngleDelta(curAngle - drag.lastAngle);
        drag.accumulatedDelta += step;
        drag.lastAngle = curAngle;
        const effectiveAngle = shiftKey
          ? Math.round((drag.accumulatedDelta * 180) / Math.PI / 5) * 5 * (Math.PI / 180)
          : drag.accumulatedDelta;
        setRotationHud({
          pivot: drag.pivot,
          handlePt: pt,
          deg: Math.round((effectiveAngle * 180) / Math.PI),
          color: drag.target === 'both' ? '#38bdf8' : '#22d3ee',
        });
        emitLandmarks(
          rotateEyeAnchors(drag.snapshot, effectiveAngle, drag.target, includeBrows, drag.pivot)
        );
        return;
      }

      if (drag.kind === 'lipExtra') {
        const movedPt: Point2D = {
          x: Math.max(10, Math.min(990, Math.round((drag.origPt.x + (pt.x - drag.startPt.x)) * 10) / 10)),
          y: Math.max(10, Math.min(990, Math.round((drag.origPt.y + (pt.y - drag.startPt.y)) * 10) / 10)),
        };
        const sig = `lipExtra:${movedPt.x},${movedPt.y}`;
        if (sig === lastEmitSignature) return;
        lastEmitSignature = sig;
        applyExtraLipAnchorEdit(drag.side, drag.index, movedPt);
        return;
      }

      if (drag.kind === 'contourExtra') {
        const movedPt: Point2D = {
          x: Math.max(10, Math.min(990, Math.round((drag.origPt.x + (pt.x - drag.startPt.x)) * 10) / 10)),
          y: Math.max(10, Math.min(990, Math.round((drag.origPt.y + (pt.y - drag.startPt.y)) * 10) / 10)),
        };
        const sig = `contourExtra:${movedPt.x},${movedPt.y}`;
        if (sig === lastEmitSignature) return;
        lastEmitSignature = sig;
        applyContourExtraEdit(drag.field, drag.index, movedPt);
        return;
      }

      if (drag.kind === 'key') {
        const movedPt: Point2D = {
          x: Math.max(10, Math.min(990, Math.round((drag.origPt.x + (pt.x - drag.startPt.x)) * 10) / 10)),
          y: Math.max(10, Math.min(990, Math.round((drag.origPt.y + (pt.y - drag.startPt.y)) * 10) / 10)),
        };
        const sig = `key:${movedPt.x},${movedPt.y}`;
        if (sig === lastEmitSignature) return;
        lastEmitSignature = sig;
        applySingleLandmarkEdit(drag.key, movedPt);
      }
    };

    const flushPendingMove = () => {
      dragMoveRafId = 0;
      const move = pendingMove;
      pendingMove = null;
      if (move) {
        processPointerMove(move.clientX, move.clientY, move.shiftKey, move.pointerId);
      }
    };

    const clearDragState = () => {
      if (dragMoveRafId) {
        window.cancelAnimationFrame(dragMoveRafId);
        dragMoveRafId = 0;
      }
      const active = activeDragRef.current;
      if (!active) {
        pendingMove = null;
        return;
      }
      if (pendingMove && pendingMove.pointerId === active.pointerId) {
        const finalMove = pendingMove;
        pendingMove = null;
        processPointerMove(finalMove.clientX, finalMove.clientY, finalMove.shiftKey, finalMove.pointerId);
      } else {
        pendingMove = null;
      }
      lastEmitDragObj = null;
      lastEmitSignature = null;
      releaseSvgPointer(active.pointerId);
      activeDragRef.current = null;
      setDraggingKey(null);
      setDraggingMouthGroup(false);
      setDraggingFaceGroup(false);
      setDraggingEyeGroup(null);
      setResizingEye(null);
      setEyeResizeHud(null);
      setResizingIris(null);
      setIrisResizeHud(null);
      setRotatingMouth(false);
      setRotatingEye(null);
      setRotationHud(null);
      setDraggingBodyHandle(null);
      setDraggingPupil(null);
      setDraggingMaskHandle(null);
      setDraggingGlassesHandle(null);
      setGlassesHud(null);
      latestPropsRef.current.onDragStateChange?.(false);
    };
    clearDragStateRef.current = clearDragState;

    const onWindowPointerMove = (e: PointerEvent) => {
      const drag = activeDragRef.current;
      if (!drag || e.pointerId !== drag.pointerId) return;
      pendingMove = {
        clientX: e.clientX,
        clientY: e.clientY,
        shiftKey: e.shiftKey,
        pointerId: e.pointerId,
      };
      if (!dragMoveRafId) {
        dragMoveRafId = window.requestAnimationFrame(flushPendingMove);
      }
    };

    const onWindowPointerEnd = (e: PointerEvent) => {
      const drag = activeDragRef.current;
      if (!drag || e.pointerId !== drag.pointerId) return;
      clearDragState();
    };

    window.addEventListener('pointermove', onWindowPointerMove);
    window.addEventListener('pointerup', onWindowPointerEnd);
    window.addEventListener('pointercancel', onWindowPointerEnd);
    window.addEventListener('blur', clearDragState);
    return () => {
      if (dragMoveRafId) {
        window.cancelAnimationFrame(dragMoveRafId);
        dragMoveRafId = 0;
      }
      pendingMove = null;
      clearDragStateRef.current = null;
      window.removeEventListener('pointermove', onWindowPointerMove);
      window.removeEventListener('pointerup', onWindowPointerEnd);
      window.removeEventListener('pointercancel', onWindowPointerEnd);
      window.removeEventListener('blur', clearDragState);
    };
  }, []);

  const startEyeGroupDrag = (target: EyeGroupTarget, e: React.PointerEvent) => {
    if (placingEyeStep !== 'idle' || activeDragRef.current) return;
    if (selectionLocked && selectedAnchorKey && !pickingSecondaryMode) {
      e.preventDefault();
      e.stopPropagation();
      startLockedFaceKeyDrag(selectedAnchorKey, e);
      return;
    }
    if (target === 'left') onSelectAnchorKey?.('leftEye');
    else if (target === 'right') onSelectAnchorKey?.('rightEye');
    else onSelectAnchorKey?.(null);
    e.preventDefault();
    e.stopPropagation();
    const pt = clampPoint(e.clientX, e.clientY);
    if (!pt) return;
    captureSvgPointer(e.pointerId);
    activeDragRef.current = {
      kind: 'eye',
      target,
      pointerId: e.pointerId,
      startPt: pt,
      snapshot: cloneLandmarks(landmarks),
    };
    setDraggingEyeGroup(target);
  };

  const startEyeResizeDrag = (side: 'left' | 'right', e: React.PointerEvent) => {
    if (placingEyeStep !== 'idle') return;
    e.preventDefault();
    e.stopPropagation();
    captureSvgPointer(e.pointerId);
    const center = side === 'left' ? { ...full.leftEye } : { ...full.rightEye };
    const curR = getEyeNormalizedRadius(landmarks, side);
    activeDragRef.current = {
      kind: 'resizeEye',
      side,
      pointerId: e.pointerId,
      center,
      snapshot: cloneLandmarks(landmarks),
    };
    setResizingEye(side);
    setEyeResizeHud({
      cx: center.x,
      cy: center.y,
      r: curR * 1000,
      pct: Math.round(curR * 1000) / 10,
    });
  };

  const startIrisResizeDrag = (side: 'left' | 'right', e: React.PointerEvent) => {
    if (placingEyeStep !== 'idle') return;
    e.preventDefault();
    e.stopPropagation();
    captureSvgPointer(e.pointerId);
    const center = side === 'left' ? { ...full.leftEye } : { ...full.rightEye };
    const orbitR = getEyeNormalizedRadius(landmarks, side) * 1000;
    const curScale = getEyeIrisScale(landmarks, side);
    const curIrisR = Math.max(
      1.5,
      Math.min(orbitR * 0.92, orbitR * EYE_GEOMETRY_RATIOS.irisRatio * curScale)
    );
    activeDragRef.current = {
      kind: 'resizeIris',
      side,
      pointerId: e.pointerId,
      center,
      orbitR,
      snapshot: cloneLandmarks(landmarks),
    };
    setResizingIris(side);
    setIrisResizeHud({
      cx: center.x,
      cy: center.y,
      irisR: curIrisR,
      pct: Math.round(curScale * 100),
    });
  };

  const startPupilDrag = (side: 'left' | 'right', e: React.PointerEvent) => {
    if (placingEyeStep !== 'idle') return;
    e.preventDefault();
    e.stopPropagation();
    captureSvgPointer(e.pointerId);
    const center = side === 'left' ? { ...full.leftEye } : { ...full.rightEye };
    const orbitR = getEyeNormalizedRadius(landmarks, side) * 1000;
    const curScale = getEyeIrisScale(landmarks, side);
    const curIrisR = Math.max(
      1.5,
      Math.min(orbitR * 0.92, orbitR * EYE_GEOMETRY_RATIOS.irisRatio * curScale)
    );
    const maxOffset = Math.max(2, orbitR - curIrisR);
    activeDragRef.current = {
      kind: 'dragPupil',
      side,
      pointerId: e.pointerId,
      center,
      maxOffset,
      snapshot: cloneLandmarks(landmarks),
    };
    setDraggingPupil(side);
  };

  const startMaskHandleDrag = (
    side: 'left' | 'right',
    handle: EyeMaskHandleKind,
    e: React.PointerEvent
  ) => {
    if (placingEyeStep !== 'idle') return;
    e.preventDefault();
    e.stopPropagation();
    captureSvgPointer(e.pointerId);
    const center = side === 'left' ? { ...full.leftEye } : { ...full.rightEye };
    const orbitR = getEyeNormalizedRadius(landmarks, side) * 1000;
    activeDragRef.current = {
      kind: 'dragMask',
      side,
      handle,
      pointerId: e.pointerId,
      center,
      orbitR,
      snapshot: cloneLandmarks(landmarks),
    };
    setDraggingMaskHandle({ side, handle });
  };

  const resolveBodyHandleAndPoint = (
    rig: BodyRigState,
    id: string
  ): { handle: BodyDragHandle; pt: Point2D } | null => {
    const { neck, chestCenter, pelvis, leftArm, rightArm, leftLeg, rightLeg } = rig.anchors;
    if (id === 'neck') return { handle: { kind: 'torso', key: 'neck' }, pt: neck };
    if (id === 'chest') return { handle: { kind: 'torso', key: 'chestCenter' }, pt: chestCenter };
    if (id === 'pelvis') return { handle: { kind: 'torso', key: 'pelvis' }, pt: pelvis };
    if (id === 'ik-left') {
      return {
        handle: { kind: 'ik', side: 'left' },
        pt: rig.ikTargets?.leftWrist ?? leftArm.wrist,
      };
    }
    if (id === 'ik-right') {
      return {
        handle: { kind: 'ik', side: 'right' },
        pt: rig.ikTargets?.rightWrist ?? rightArm.wrist,
      };
    }
    if (id === 'l-shoulder-top') {
      return {
        handle: { kind: 'arm', side: 'leftArm', joint: 'upperArmEdge' },
        pt:
          leftArm.upperArmEdge ??
          deriveDefaultUpperArmEdgePoint(leftArm, neck, chestCenter, rightArm.shoulder),
      };
    }
    if (id === 'r-shoulder-top') {
      return {
        handle: { kind: 'arm', side: 'rightArm', joint: 'upperArmEdge' },
        pt:
          rightArm.upperArmEdge ??
          deriveDefaultUpperArmEdgePoint(rightArm, neck, chestCenter, leftArm.shoulder),
      };
    }
    if (id === 'l-armpit') {
      return {
        handle: { kind: 'arm', side: 'leftArm', joint: 'armpit' },
        pt: leftArm.armpit ?? deriveDefaultArmpitPoint(leftArm, chestCenter, rightArm.shoulder),
      };
    }
    if (id === 'r-armpit') {
      return {
        handle: { kind: 'arm', side: 'rightArm', joint: 'armpit' },
        pt: rightArm.armpit ?? deriveDefaultArmpitPoint(rightArm, chestCenter, leftArm.shoulder),
      };
    }
    if (id === 'l-shoulder') return { handle: { kind: 'arm', side: 'leftArm', joint: 'shoulder' }, pt: leftArm.shoulder };
    if (id === 'r-shoulder') return { handle: { kind: 'arm', side: 'rightArm', joint: 'shoulder' }, pt: rightArm.shoulder };
    if (id === 'l-elbow') return { handle: { kind: 'arm', side: 'leftArm', joint: 'elbow' }, pt: leftArm.elbow };
    if (id === 'r-elbow') return { handle: { kind: 'arm', side: 'rightArm', joint: 'elbow' }, pt: rightArm.elbow };
    if (id === 'l-wrist') return { handle: { kind: 'arm', side: 'leftArm', joint: 'wrist' }, pt: leftArm.wrist };
    if (id === 'r-wrist') return { handle: { kind: 'arm', side: 'rightArm', joint: 'wrist' }, pt: rightArm.wrist };
    if (id === 'l-palm') return { handle: { kind: 'arm', side: 'leftArm', joint: 'palmCenter' }, pt: leftArm.palmCenter ?? leftArm.wrist };
    if (id === 'r-palm') return { handle: { kind: 'arm', side: 'rightArm', joint: 'palmCenter' }, pt: rightArm.palmCenter ?? rightArm.wrist };
    if (id === 'l-hip' && leftLeg) return { handle: { kind: 'leg', side: 'leftLeg', joint: 'hip' }, pt: leftLeg.hip };
    if (id === 'l-knee' && leftLeg) return { handle: { kind: 'leg', side: 'leftLeg', joint: 'knee' }, pt: leftLeg.knee };
    if (id === 'l-ankle' && leftLeg) return { handle: { kind: 'leg', side: 'leftLeg', joint: 'ankle' }, pt: leftLeg.ankle };
    if (id === 'l-foot' && leftLeg) return { handle: { kind: 'leg', side: 'leftLeg', joint: 'footCenter' }, pt: leftLeg.footCenter ?? leftLeg.ankle };
    if (id === 'r-hip' && rightLeg) return { handle: { kind: 'leg', side: 'rightLeg', joint: 'hip' }, pt: rightLeg.hip };
    if (id === 'r-knee' && rightLeg) return { handle: { kind: 'leg', side: 'rightLeg', joint: 'knee' }, pt: rightLeg.knee };
    if (id === 'r-ankle' && rightLeg) return { handle: { kind: 'leg', side: 'rightLeg', joint: 'ankle' }, pt: rightLeg.ankle };
    if (id === 'r-foot' && rightLeg) return { handle: { kind: 'leg', side: 'rightLeg', joint: 'footCenter' }, pt: rightLeg.footCenter ?? rightLeg.ankle };
    if (id.startsWith('leftArm-') || id.startsWith('rightArm-')) {
      const side = id.startsWith('leftArm-') ? 'leftArm' : 'rightArm';
      const kpKey = id.slice(side.length + 1) as Exclude<keyof HandKeypoints21, 'wrist'>;
      const hk = rig.anchors[side].handKeypoints;
      if (hk && hk[kpKey]) {
        return { handle: { kind: 'handKeypoint', side, kpKey }, pt: hk[kpKey] };
      }
    }
    return null;
  };

  const startLockedFaceKeyDrag = (keyStr: string, e: React.PointerEvent): boolean => {
    const pt = clampPoint(e.clientX, e.clientY);
    if (!pt) return false;
    const origPt = resolveContourPointByKey(landmarks, keyStr);
    if (!origPt) return false;

    if (keyStr.startsWith('upperLipExtra:') || keyStr.startsWith('lowerLipExtra:')) {
      const isUpper = keyStr.startsWith('upperLipExtra:');
      const index = Number(keyStr.slice(isUpper ? 'upperLipExtra:'.length : 'lowerLipExtra:'.length));
      if (!Number.isInteger(index) || index < 0) return false;
      captureSvgPointer(e.pointerId);
      activeDragRef.current = {
        kind: 'lipExtra',
        side: isUpper ? 'upper' : 'lower',
        index,
        pointerId: e.pointerId,
        startPt: pt,
        origPt,
      };
      setDraggingKey(keyStr);
      return true;
    }

    const extraFields = [
      'leftUpperLidExtra',
      'leftLowerLidExtra',
      'leftHiddenLidExtra',
      'rightUpperLidExtra',
      'rightLowerLidExtra',
      'rightHiddenLidExtra',
      'leftBrowExtra',
      'rightBrowExtra',
      'hairExtra',
      'faceExtra',
    ] as const;
    for (const f of extraFields) {
      if (keyStr.startsWith(`${f}:`)) {
        const index = Number(keyStr.slice(f.length + 1));
        if (!Number.isInteger(index) || index < 0) return false;
        captureSvgPointer(e.pointerId);
        activeDragRef.current = {
          kind: 'contourExtra',
          field: f,
          index,
          pointerId: e.pointerId,
          startPt: pt,
          origPt,
        };
        setDraggingKey(keyStr);
        return true;
      }
    }

    captureSvgPointer(e.pointerId);
    activeDragRef.current = {
      kind: 'key',
      key: keyStr as LandmarkKey,
      pointerId: e.pointerId,
      startPt: pt,
      origPt,
    };
    setDraggingKey(keyStr);
    return true;
  };

  const handleSvgBackdropPointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    if (suppressDrag || e.button === 1 || activeDragRef.current) return;
    if (editTarget === 'body') return;
    if (placingEyeStep !== 'left' && placingEyeStep !== 'right') {
      if (selectionLocked && selectedAnchorKey && !pickingSecondaryMode) {
        e.preventDefault();
        e.stopPropagation();
        startLockedFaceKeyDrag(selectedAnchorKey, e);
      }
      return;
    }
    e.preventDefault();
    e.stopPropagation();
    const pt = clampPoint(e.clientX, e.clientY);
    if (!pt) return;
    onPlaceEyeClick?.(placingEyeStep, pt);
  };

  const handlePointerDown = (key: LandmarkKey, e: React.PointerEvent) => {
    if (activeDragRef.current) return;
    e.preventDefault();
    e.stopPropagation();
    if (pickingSecondaryMode && onPickSecondaryAnchorKey) {
      onPickSecondaryAnchorKey(key);
      return;
    }
    if (selectionLocked && selectedAnchorKey && selectedAnchorKey !== key) {
      startLockedFaceKeyDrag(selectedAnchorKey, e);
      return;
    }
    onSelectAnchorKey?.(key);
    const pt = clampPoint(e.clientX, e.clientY);
    const origPt = resolveContourPointByKey(landmarks, key) ?? ((full as Record<string, unknown>)[key] as Point2D);
    if (!pt || !origPt) return;
    captureSvgPointer(e.pointerId);
    activeDragRef.current = {
      kind: 'key',
      key,
      pointerId: e.pointerId,
      startPt: pt,
      origPt,
    };
    setDraggingKey(key);
  };

  const handleExtraLipPointerDown = (
    side: 'upper' | 'lower',
    index: number,
    e: React.PointerEvent
  ) => {
    if (activeDragRef.current) return;
    const keyStr = formatLipAnchorKeyString({ kind: 'extra', side, index });
    e.preventDefault();
    e.stopPropagation();
    if (pickingSecondaryMode && onPickSecondaryAnchorKey) {
      onPickSecondaryAnchorKey(keyStr);
      return;
    }
    if (selectionLocked && selectedAnchorKey && selectedAnchorKey !== keyStr) {
      startLockedFaceKeyDrag(selectedAnchorKey, e);
      return;
    }
    onSelectAnchorKey?.(keyStr);
    const pt = clampPoint(e.clientX, e.clientY);
    const origPt = resolveContourPointByKey(landmarks, keyStr);
    if (!pt || !origPt) return;
    captureSvgPointer(e.pointerId);
    activeDragRef.current = {
      kind: 'lipExtra',
      side,
      index,
      pointerId: e.pointerId,
      startPt: pt,
      origPt,
    };
    setDraggingKey(keyStr);
  };

  const handleContourExtraPointerDown = (
    field:
      | 'leftUpperLidExtra'
      | 'leftLowerLidExtra'
      | 'leftHiddenLidExtra'
      | 'rightUpperLidExtra'
      | 'rightLowerLidExtra'
      | 'rightHiddenLidExtra'
      | 'leftBrowExtra'
      | 'rightBrowExtra'
      | 'hairExtra'
      | 'faceExtra',
    index: number,
    e: React.PointerEvent
  ) => {
    if (activeDragRef.current) return;
    const keyStr = `${field}:${index}`;
    e.preventDefault();
    e.stopPropagation();
    if (pickingSecondaryMode && onPickSecondaryAnchorKey) {
      onPickSecondaryAnchorKey(keyStr);
      return;
    }
    if (selectionLocked && selectedAnchorKey && selectedAnchorKey !== keyStr) {
      startLockedFaceKeyDrag(selectedAnchorKey, e);
      return;
    }
    onSelectAnchorKey?.(keyStr);
    const pt = clampPoint(e.clientX, e.clientY);
    const origPt = resolveContourPointByKey(landmarks, keyStr);
    if (!pt || !origPt) return;
    captureSvgPointer(e.pointerId);
    activeDragRef.current = {
      kind: 'contourExtra',
      field,
      index,
      pointerId: e.pointerId,
      startPt: pt,
      origPt,
    };
    setDraggingKey(keyStr);
  };

  const handleMouthGroupPointerDown = (e: React.PointerEvent) => {
    if (activeDragRef.current) return;
    if (selectionLocked && selectedAnchorKey) {
      e.preventDefault();
      e.stopPropagation();
      startLockedFaceKeyDrag(selectedAnchorKey, e);
      return;
    }
    onSelectAnchorKey?.(null);
    e.preventDefault();
    e.stopPropagation();
    const pt = clampPoint(e.clientX, e.clientY);
    if (!pt) return;
    captureSvgPointer(e.pointerId);
    activeDragRef.current = {
      kind: 'mouth',
      pointerId: e.pointerId,
      startPt: pt,
      snapshot: cloneLandmarks(landmarks),
    };
    setDraggingMouthGroup(true);
  };

  const handleFaceGroupPointerDown = (e: React.PointerEvent) => {
    if (activeDragRef.current) return;
    if (selectionLocked && selectedAnchorKey) {
      e.preventDefault();
      e.stopPropagation();
      startLockedFaceKeyDrag(selectedAnchorKey, e);
      return;
    }
    onSelectAnchorKey?.(null);
    e.preventDefault();
    e.stopPropagation();
    const pt = clampPoint(e.clientX, e.clientY);
    if (!pt) return;
    captureSvgPointer(e.pointerId);
    activeDragRef.current = {
      kind: 'face',
      pointerId: e.pointerId,
      startPt: pt,
      snapshot: cloneLandmarks(landmarks),
    };
    setDraggingFaceGroup(true);
  };

  const startMouthRotateDrag = (e: React.PointerEvent) => {
    if (activeDragRef.current) return;
    e.preventDefault();
    e.stopPropagation();
    const pt = clampPoint(e.clientX, e.clientY);
    if (!pt) return;
    const snapshot = cloneLandmarks(landmarks);
    const pivot = getMouthRotationCenter(snapshot);
    captureSvgPointer(e.pointerId);
    activeDragRef.current = {
      kind: 'rotateMouth',
      pointerId: e.pointerId,
      pivot,
      lastAngle: Math.atan2(pt.y - pivot.y, pt.x - pivot.x),
      accumulatedDelta: 0,
      snapshot,
    };
    setRotatingMouth(true);
    setRotationHud({ pivot, handlePt: pt, deg: 0, color: '#34d399' });
  };

  const startEyeRotateDrag = (target: EyeGroupTarget, e: React.PointerEvent) => {
    if (activeDragRef.current) return;
    e.preventDefault();
    e.stopPropagation();
    const pt = clampPoint(e.clientX, e.clientY);
    if (!pt) return;
    const snapshot = cloneLandmarks(landmarks);
    const pivot = getEyeRotationCenter(snapshot, target);
    captureSvgPointer(e.pointerId);
    activeDragRef.current = {
      kind: 'rotateEye',
      target,
      pointerId: e.pointerId,
      pivot,
      lastAngle: Math.atan2(pt.y - pivot.y, pt.x - pivot.x),
      accumulatedDelta: 0,
      snapshot,
    };
    setRotatingEye(target);
    setRotationHud({
      pivot,
      handlePt: pt,
      deg: 0,
      color: target === 'both' ? '#38bdf8' : '#22d3ee',
    });
  };

  const handleBodyPointerDown = (
    handle: BodyDragHandle,
    e: React.PointerEvent,
    selectId?: string,
    ptOverride?: Point2D
  ) => {
    if (activeDragRef.current) return;
    e.preventDefault();
    e.stopPropagation();
    const pt = clampPoint(e.clientX, e.clientY);
    if (!pt) return;
    const curRig = latestPropsRef.current.bodyRig;

    // When selectionLocked is active and a body anchor is selected, NEVER switch selection;
    // instead drag ONLY the locked selected body anchor by relative delta.
    if (
      selectionLocked &&
      selectedBodyAnchorId &&
      selectId !== selectedBodyAnchorId &&
      curRig
    ) {
      const locked = resolveBodyHandleAndPoint(curRig, selectedBodyAnchorId);
      if (locked) {
        captureSvgPointer(e.pointerId);
        activeDragRef.current = {
          kind: 'body',
          handle: locked.handle,
          pointerId: e.pointerId,
          startPt: pt,
          origPt: { ...locked.pt },
        };
        setDraggingBodyHandle(locked.handle);
        return;
      }
    }

    if (selectId !== undefined) {
      onSelectBodyAnchor?.(selectId);
    }
    const origPt =
      ptOverride ??
      (curRig && selectId ? resolveBodyHandleAndPoint(curRig, selectId)?.pt : undefined) ??
      pt;
    captureSvgPointer(e.pointerId);
    activeDragRef.current = {
      kind: 'body',
      handle,
      pointerId: e.pointerId,
      startPt: pt,
      origPt: { ...origPt },
    };
    setDraggingBodyHandle(handle);
  };

  // Touch-first hit resolution: enlarged hit circles overlap in dense areas
  // (eyes/lips), where DOM order would grab the wrong anchor. In the capture
  // phase, if the tap landed on an anchor (or empty backdrop) we dispatch to
  // the geometrically nearest anchor within a 52px-equivalent radius instead.
  // Other handles (rotate/resize/group/insert paths) are never stolen from.
  const handleNearestAnchorPointerDownCapture = (
    e: React.PointerEvent<SVGSVGElement>
  ) => {
    if (suppressDrag || e.button !== 0 || activeDragRef.current) return;
    if (placingEyeStep !== 'idle' || selectionLocked) return;
    const svg = svgRef.current;
    if (!svg) return;
    const target = e.target as Element | null;
    const hitAnchorEl = target?.closest?.('[data-vf-anchor]') ?? null;
    if (!hitAnchorEl && target !== svg) return;
    const rect = svg.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const reachPx = e.pointerType === 'mouse' ? 24 : 28;
    let bestEl: Element | null = null;
    let bestDist = reachPx;
    svg.querySelectorAll('[data-vf-anchor]').forEach((el) => {
      const d = (el as HTMLElement).dataset;
      if (d.vfDisabled === '1') return;
      const ax = Number(d.vfX);
      const ay = Number(d.vfY);
      if (!Number.isFinite(ax) || !Number.isFinite(ay)) return;
      const sx = rect.left + (ax / 1000) * rect.width;
      const sy = rect.top + (ay / 1000) * rect.height;
      const dist = Math.hypot(e.clientX - sx, e.clientY - sy);
      if (dist < bestDist) {
        bestDist = dist;
        bestEl = el;
      }
    });
    if (!bestEl || bestEl === hitAnchorEl) return; // normal handler is correct
    const d = (bestEl as HTMLElement).dataset;
    if (d.vfKind === 'key' && d.vfKey) {
      handlePointerDown(d.vfKey as LandmarkKey, e);
    } else if (d.vfKind === 'lipExtra' && d.vfSide && d.vfIndex !== undefined) {
      handleExtraLipPointerDown(d.vfSide as 'upper' | 'lower', Number(d.vfIndex), e);
    } else if (d.vfKind === 'contourExtra' && d.vfField && d.vfIndex !== undefined) {
      handleContourExtraPointerDown(
        d.vfField as Parameters<typeof handleContourExtraPointerDown>[0],
        Number(d.vfIndex),
        e
      );
    } else if (d.vfKind === 'body' && d.vfKey && bodyRig) {
      const resolved = resolveBodyHandleAndPoint(bodyRig, d.vfKey);
      if (resolved) handleBodyPointerDown(resolved.handle, e, d.vfKey);
    }
  };

  // Keyboard fine-tuning for the selected anchor: arrows nudge 1 unit,
  // Shift+arrows 10 units; Esc clears the selection. Ignored while typing,
  // while a studio modal is open (it owns the keyboard), or when drag is
  // suppressed (pan/zoom tools) / selection is locked / picking point B.
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (
        t &&
        (t.tagName === 'INPUT' ||
          t.tagName === 'TEXTAREA' ||
          t.tagName === 'SELECT' ||
          t.isContentEditable)
      ) {
        return;
      }
      if (document.querySelector('[data-studio-modal]')) return;
      const {
        selectedAnchorKey: selKey,
        selectedBodyAnchorId: selBodyId,
        selectionLocked: locked,
        pickingSecondaryMode: picking,
        landmarks: curLm,
        bodyRig: curRig,
        onBodyRigChange: emitBodyRig,
      } = latestPropsRef.current;
      if (e.key === 'Escape') {
        if (locked || picking) return;
        if (editTarget === 'body' && selBodyId) {
          e.preventDefault();
          onSelectBodyAnchor?.(null);
        } else if (editTarget !== 'body' && selKey) {
          e.preventDefault();
          onSelectAnchorKey?.(null);
        }
        return;
      }
      if (suppressDrag || placingEyeStep !== 'idle') return;
      const step = e.shiftKey ? 10 : 1;
      let dx = 0;
      let dy = 0;
      if (e.key === 'ArrowLeft') dx = -step;
      else if (e.key === 'ArrowRight') dx = step;
      else if (e.key === 'ArrowUp') dy = -step;
      else if (e.key === 'ArrowDown') dy = step;
      else return;

      if (editTarget === 'body') {
        if (!selBodyId || !curRig || !emitBodyRig) return;
        const resolved = resolveBodyHandleAndPoint(curRig, selBodyId);
        if (!resolved) return;
        e.preventDefault();
        const movedPt: Point2D = {
          x: Math.max(0, Math.min(1000, Math.round(resolved.pt.x + dx))),
          y: Math.max(0, Math.min(1000, Math.round(resolved.pt.y + dy))),
        };
        const handle = resolved.handle;
        if (handle.kind === 'ik') {
          const sideKey = handle.side === 'left' ? 'leftArm' : 'rightArm';
          emitBodyRig({
            ...curRig,
            detected: true,
            hasVisibleArms: true,
            anchors: {
              ...curRig.anchors,
              [sideKey]: {
                ...curRig.anchors[sideKey],
                visible: true,
                confidence: Math.max(0.75, curRig.anchors[sideKey].confidence),
              },
            },
            ikTargets: {
              ...(curRig.ikTargets ?? {}),
              ...(handle.side === 'left'
                ? { leftWrist: movedPt }
                : { rightWrist: movedPt }),
            },
          });
        } else if (handle.kind === 'torso') {
          emitBodyRig({
            ...curRig,
            source: 'manual',
            anchors: { ...curRig.anchors, [handle.key]: movedPt },
          });
        } else if (handle.kind === 'leg') {
          const curLeg = curRig.anchors[handle.side];
          if (!curLeg) return;
          emitBodyRig({
            ...curRig,
            source: 'manual',
            detected: true,
            anchors: {
              ...curRig.anchors,
              [handle.side]: {
                ...curLeg,
                visible: true,
                confidence: Math.max(0.75, curLeg.confidence),
                [handle.joint]: movedPt,
              },
            },
          });
        } else if (handle.kind === 'handKeypoint') {
          const curArm = curRig.anchors[handle.side];
          const baseHk =
            curArm.handKeypoints ??
            derivePoseHandKeypoints21(
              curArm.wrist,
              curArm.elbow,
              handle.side === 'leftArm',
              curArm.poseClass,
              curArm.fingerCurls,
              curArm.handRadius ?? 30
            );
          emitBodyRig({
            ...curRig,
            source: 'manual',
            detected: true,
            hasVisibleArms: true,
            anchors: {
              ...curRig.anchors,
              [handle.side]: {
                ...curArm,
                visible: true,
                handKeypoints: { ...baseHk, [handle.kpKey]: movedPt },
              },
            },
          });
        } else {
          const curArm = curRig.anchors[handle.side];
          emitBodyRig({
            ...curRig,
            source: 'manual',
            detected: true,
            hasVisibleArms: true,
            anchors: {
              ...curRig.anchors,
              [handle.side]: {
                ...curArm,
                visible: true,
                confidence: Math.max(0.75, curArm.confidence),
                [handle.joint]: movedPt,
              },
            },
          });
        }
        return;
      }

      if (!selKey) return;
      const origPt = resolveContourPointByKey(curLm, selKey);
      if (!origPt) return;
      e.preventDefault();
      const movedPt: Point2D = {
        x: Math.max(0, Math.min(1000, Math.round(origPt.x + dx))),
        y: Math.max(0, Math.min(1000, Math.round(origPt.y + dy))),
      };
      if (selKey.startsWith('upperLipExtra:') || selKey.startsWith('lowerLipExtra:')) {
        const isUpper = selKey.startsWith('upperLipExtra:');
        const index = Number(
          selKey.slice(isUpper ? 'upperLipExtra:'.length : 'lowerLipExtra:'.length)
        );
        if (Number.isInteger(index) && index >= 0) {
          applyExtraLipAnchorEdit(isUpper ? 'upper' : 'lower', index, movedPt);
        }
        return;
      }
      const extraFields = [
        'leftUpperLidExtra',
        'leftLowerLidExtra',
        'leftHiddenLidExtra',
        'rightUpperLidExtra',
        'rightLowerLidExtra',
        'rightHiddenLidExtra',
        'leftBrowExtra',
        'rightBrowExtra',
        'hairExtra',
        'faceExtra',
      ] as const;
      for (const f of extraFields) {
        if (selKey.startsWith(`${f}:`)) {
          const index = Number(selKey.slice(f.length + 1));
          if (Number.isInteger(index) && index >= 0) {
            applyContourExtraEdit(f, index, movedPt);
          }
          return;
        }
      }
      applySingleLandmarkEdit(selKey as LandmarkKey, movedPt);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
    // apply*/resolve* helpers read latest props via refs; stable enough.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editTarget, suppressDrag, placingEyeStep, onSelectAnchorKey, onSelectBodyAnchor]);

  const leftEyeCfg = getEyeCustomConfig(landmarks, 'left');
  const rightEyeCfg = getEyeCustomConfig(landmarks, 'right');
  const isLeftNative = leftEyeCfg.eyeRenderMode === 'native-lid';
  const isRightNative = rightEyeCfg.eyeRenderMode === 'native-lid';
  const anyNativeEye = isLeftNative || isRightNative;

  const showFineEyeNodes = Boolean(fineEyeContour || anyNativeEye);
  const showFineIrisNodes = Boolean(fineEyeContour && !anyNativeEye);
  const showFineBrowNodes = Boolean(fineBrowContour || (landmarks.leftBrowExtra?.length ?? 0) > 0 || (landmarks.rightBrowExtra?.length ?? 0) > 0);
  const showHiddenLidNodes = Boolean(anyNativeEye || fineEyeContour);

  const visibleAnchors = ANCHOR_META.filter((a) => {
    if (a.group === 'mouthSub') return detailedLipAnchors;
    const isSideNative = a.key.startsWith('left') ? isLeftNative : a.key.startsWith('right') ? isRightNative : anyNativeEye;
    if (a.group === 'eyeRig') return isSideNative ? false : eyeRigAnchors;
    if (a.group === 'fineEye') return isSideNative ? true : showFineEyeNodes;
    if (a.group === 'fineIris') return isSideNative ? false : showFineIrisNodes;
    if (a.group === 'fineBrow') return showFineBrowNodes;
    if (a.group === 'hiddenLid') return isSideNative ? true : showHiddenLidNodes;
    return true;
  });

  const lipChordDx = full.mouthRight.x - full.mouthLeft.x;
  const lipChordDy = full.mouthRight.y - full.mouthLeft.y;
  const lipChordLen = Math.max(10, Math.hypot(lipChordDx, lipChordDy));
  const lipUx = lipChordDx / lipChordLen;
  const lipUy = lipChordDy / lipChordLen;
  const projLipU = (p: Point2D) => (p.x - full.mouthLeft.x) * lipUx + (p.y - full.mouthLeft.y) * lipUy;
  const upperLipSortedPts = [
    full.mouthLeft,
    ...[full.upperLipLeft, full.upperLip, full.upperLipRight, ...full.upperLipExtra].sort(
      (a, b) => projLipU(a) - projLipU(b)
    ),
    full.mouthRight,
  ];
  const lowerLipSortedDescPts = [
    full.lowerLipLeft,
    full.lowerLip,
    full.lowerLipRight,
    ...full.lowerLipExtra,
  ].sort((a, b) => projLipU(b) - projLipU(a));

  const lowerLipSortedAscPts = [
    full.mouthLeft,
    ...[full.lowerLipLeft, full.lowerLip, full.lowerLipRight, ...full.lowerLipExtra].sort(
      (a, b) => projLipU(a) - projLipU(b)
    ),
    full.mouthRight,
  ];

  const lipRingPath = detailedLipAnchors
    ? buildSmoothClosedPath([...upperLipSortedPts, ...lowerLipSortedDescPts])
    : '';

  const upperLipCurvePath = detailedLipAnchors
    ? buildSmoothOpenPath(upperLipSortedPts)
    : '';

  const lowerLipCurvePath = detailedLipAnchors
    ? buildSmoothOpenPath(lowerLipSortedAscPts)
    : '';

  const coincidentSummary = getCoincidentLipPairsSummary(full);
  const hasCoincidentLipPairs = coincidentSummary.coincidentUpperKeys.size > 0;

  const mouthCenterX = (full.mouthLeft.x + full.mouthRight.x) * 0.5;
  const mouthCenterY = (full.upperLip.y + full.lowerLip.y) * 0.5;
  const mouthGroupActive = draggingMouthGroup || hoveredMouthGroup;

  const baseEyeAngle = Math.max(
    -0.35,
    Math.min(
      0.35,
      Math.atan2(
        full.rightEye.y - full.leftEye.y,
        Math.max(8, full.rightEye.x - full.leftEye.x)
      )
    )
  );
  const leftEllipse = computeEyeEllipse(
    full.leftEye,
    full.leftEyeOuter,
    full.leftEyeTop,
    true,
    baseEyeAngle,
    landmarks.leftEyeInner ? full.leftEyeInner : undefined,
    landmarks.leftEyeBottom ? full.leftEyeBottom : undefined
  );
  const rightEllipse = computeEyeEllipse(
    full.rightEye,
    full.rightEyeOuter,
    full.rightEyeTop,
    false,
    baseEyeAngle,
    landmarks.rightEyeInner ? full.rightEyeInner : undefined,
    landmarks.rightEyeBottom ? full.rightEyeBottom : undefined
  );

  const eyeMidX = (full.leftEye.x + full.rightEye.x) * 0.5;
  const eyeMidY = (full.leftEye.y + full.rightEye.y) * 0.5;
  const eyeBridgeDx = full.rightEye.x - full.leftEye.x;
  const eyeBridgeDy = full.rightEye.y - full.leftEye.y;
  const eyeBridgeLen = Math.max(16, Math.hypot(eyeBridgeDx, eyeBridgeDy));
  // Perpendicular upward unit vector relative to inter-eye axis
  const eyeUpX = eyeBridgeDy / eyeBridgeLen;
  const eyeUpY = -eyeBridgeDx / eyeBridgeLen;
  const bothEyesRotateHandlePt: Point2D = {
    x: eyeMidX + eyeUpX * (34 * invScale),
    y: eyeMidY + eyeUpY * (34 * invScale),
  };

  const leftEyeRotateHandlePt: Point2D = {
    x: leftEllipse.centerX - Math.sin(leftEllipse.angle) * (leftEllipse.ry + 24 * invScale),
    y: leftEllipse.centerY + Math.cos(leftEllipse.angle) * (leftEllipse.ry + 24 * invScale),
  };
  const rightEyeRotateHandlePt: Point2D = {
    x: rightEllipse.centerX - Math.sin(rightEllipse.angle) * (rightEllipse.ry + 24 * invScale),
    y: rightEllipse.centerY + Math.cos(rightEllipse.angle) * (rightEllipse.ry + 24 * invScale),
  };

  const mouthAxisDx = full.mouthRight.x - full.mouthLeft.x;
  const mouthAxisDy = full.mouthRight.y - full.mouthLeft.y;
  const mouthAxisLen = Math.max(12, Math.hypot(mouthAxisDx, mouthAxisDy));
  const mouthRotateHandlePt: Point2D = {
    x: full.mouthRight.x + (mouthAxisDx / mouthAxisLen) * (34 * invScale),
    y: full.mouthRight.y + (mouthAxisDy / mouthAxisLen) * (34 * invScale),
  };

  const leftEyeGroupActive =
    draggingEyeGroup === 'left' ||
    draggingEyeGroup === 'both' ||
    rotatingEye === 'left' ||
    rotatingEye === 'both' ||
    hoveredEyeGroup === 'left' ||
    hoveredEyeGroup === 'both' ||
    hoveredEyeRotate === 'left' ||
    hoveredEyeRotate === 'both';
  const rightEyeGroupActive =
    draggingEyeGroup === 'right' ||
    draggingEyeGroup === 'both' ||
    rotatingEye === 'right' ||
    rotatingEye === 'both' ||
    hoveredEyeGroup === 'right' ||
    hoveredEyeGroup === 'both' ||
    hoveredEyeRotate === 'right' ||
    hoveredEyeRotate === 'both';
  const bothEyesActive =
    draggingEyeGroup === 'both' ||
    rotatingEye === 'both' ||
    hoveredEyeGroup === 'both' ||
    hoveredEyeRotate === 'both';

  const leftOrbitR = getEyeNormalizedRadius(landmarks, 'left') * 1000;
  const rightOrbitR = getEyeNormalizedRadius(landmarks, 'right') * 1000;
  const leftIrisScale = getEyeIrisScale(landmarks, 'left');
  const rightIrisScale = getEyeIrisScale(landmarks, 'right');
  const leftIrisPreviewR = Math.max(
    1.5,
    Math.min(leftOrbitR * 0.92, leftOrbitR * EYE_GEOMETRY_RATIOS.irisRatio * leftIrisScale)
  );
  const rightIrisPreviewR = Math.max(
    1.5,
    Math.min(rightOrbitR * 0.92, rightOrbitR * EYE_GEOMETRY_RATIOS.irisRatio * rightIrisScale)
  );
  const leftResizeHandlePt: Point2D = {
    x: Math.min(985, full.leftEye.x + leftOrbitR),
    y: full.leftEye.y,
  };
  const rightResizeHandlePt: Point2D = {
    x: Math.min(985, full.rightEye.x + rightOrbitR),
    y: full.rightEye.y,
  };
  const leftIrisHandlePt: Point2D = {
    x: full.leftEye.x,
    y: Math.min(985, full.leftEye.y + leftIrisPreviewR),
  };
  const rightIrisHandlePt: Point2D = {
    x: full.rightEye.x,
    y: Math.min(985, full.rightEye.y + rightIrisPreviewR),
  };

  const leftBrowRx = Math.max(12, leftEllipse.rx * 1.35);
  const rightBrowRx = Math.max(12, rightEllipse.rx * 1.35);

  // Honor activePartOpacity so 'Fade Anchors' mode dims anchors/lines while keeping hovered/dragged targets readable
  const clampedPartOpacity = Math.max(0.05, Math.min(1, activePartOpacity));
  const isPartFaded = clampedPartOpacity < 0.85;

  if (editTarget === 'body' && bodyRig) {
    const { neck, chestCenter, pelvis, leftArm, rightArm, leftLeg, rightLeg } = bodyRig.anchors;
    const isIkMode = bodyDragMode === 'ik';
    const leftSolved =
      isIkMode && bodyRig.ikTargets?.leftWrist
        ? solveTwoBoneArmIK(
            leftArm,
            bodyRig.ikTargets.leftWrist,
            0,
            leftArm.poseClass,
            leftArm.fingerCurls,
            0,
            leftArm.zLayer
          )
        : null;
    const rightSolved =
      isIkMode && bodyRig.ikTargets?.rightWrist
        ? solveTwoBoneArmIK(
            rightArm,
            bodyRig.ikTargets.rightWrist,
            0,
            rightArm.poseClass,
            rightArm.fingerCurls,
            0,
            rightArm.zLayer
          )
        : null;

    const selectedRegion: 'all' | 'torso' | 'leftArm' | 'rightArm' | 'leftLeg' | 'rightLeg' =
      !selectedBodyAnchorId
        ? 'all'
        : selectedBodyAnchorId === 'neck' ||
            selectedBodyAnchorId === 'chest' ||
            selectedBodyAnchorId === 'pelvis'
          ? 'torso'
          : selectedBodyAnchorId === 'l-hip' ||
              selectedBodyAnchorId === 'l-knee' ||
              selectedBodyAnchorId === 'l-ankle' ||
              selectedBodyAnchorId === 'l-foot'
            ? 'leftLeg'
            : selectedBodyAnchorId === 'r-hip' ||
                selectedBodyAnchorId === 'r-knee' ||
                selectedBodyAnchorId === 'r-ankle' ||
                selectedBodyAnchorId === 'r-foot'
              ? 'rightLeg'
              : selectedBodyAnchorId.startsWith('l-') ||
                  selectedBodyAnchorId === 'ik-left' ||
                  selectedBodyAnchorId.startsWith('leftArm-')
                ? 'leftArm'
                : selectedBodyAnchorId.startsWith('r-') ||
                    selectedBodyAnchorId === 'ik-right' ||
                    selectedBodyAnchorId.startsWith('rightArm-')
                  ? 'rightArm'
                  : 'all';

    const bodyRegionOpacity = (region: 'torso' | 'leftArm' | 'rightArm' | 'leftLeg' | 'rightLeg') => {
      if (selectedRegion === 'all' || selectedRegion === region) {
        return clampedPartOpacity;
      }
      return Math.min(0.24, clampedPartOpacity * 0.45);
    };

    const HAND_CHAIN_KEYS: Array<Array<Exclude<keyof HandKeypoints21, 'wrist'>>> = [
      ['thumbMcp', 'thumbPip', 'thumbDip', 'thumbTip'],
      ['indexMcp', 'indexPip', 'indexDip', 'indexTip'],
      ['middleMcp', 'middlePip', 'middleDip', 'middleTip'],
      ['ringMcp', 'ringPip', 'ringDip', 'ringTip'],
      ['pinkyMcp', 'pinkyPip', 'pinkyDip', 'pinkyTip'],
    ];

    const renderHand21 = (
      sideKey: 'leftArm' | 'rightArm',
      hk: HandKeypoints21 | undefined,
      strokeColor: string,
      visible: boolean,
      interactive: boolean
    ) => {
      if (!show21HandKeypoints || !hk || !visible) return null;
      const regionOp = bodyRegionOpacity(sideKey);
      const enabledMap = getEnabledFingersMap(bodyRig.anchors[sideKey]);
      return (
        <g pointerEvents={interactive ? 'auto' : 'none'} opacity={regionOp}>
          {HAND_CHAIN_KEYS.map((keys, cIdx) => {
            if (!enabledMap[FINGER_GROUP_ORDER[cIdx]]) return null;
            const chain = [hk.wrist, ...keys.map((k) => hk[k])];
            return (
              <g key={cIdx}>
                <polyline
                  points={chain.map((p) => `${p.x},${p.y}`).join(' ')}
                  fill="none"
                  stroke={strokeColor}
                  strokeWidth={(isPartFaded ? 1.5 : 2.0) * invScale}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  opacity={0.9}
                  pointerEvents="none"
                />
                {keys.map((kpKey, jIdx) => {
                  const pt = hk[kpKey];
                  const isTip = jIdx === 3;
                  const nodeId = `${sideKey}-${kpKey}`;
                  const hovered = hoveredBodyLabel === nodeId;
                  const isSelected = selectedBodyAnchorId === nodeId;
                  const isDraggingThis =
                    draggingBodyHandle?.kind === 'handKeypoint' &&
                    draggingBodyHandle.side === sideKey &&
                    draggingBodyHandle.kpKey === kpKey;
                  return (
                    <g
                      key={kpKey}
                      data-vf-anchor={interactive ? '' : undefined}
                      data-vf-kind={interactive ? 'body' : undefined}
                      data-vf-key={interactive ? nodeId : undefined}
                      data-vf-x={pt.x}
                      data-vf-y={pt.y}
                      transform={`translate(${pt.x}, ${pt.y})`}
                      onPointerDown={
                        interactive
                          ? (e) =>
                              handleBodyPointerDown(
                                { kind: 'handKeypoint', side: sideKey, kpKey },
                                e,
                                nodeId
                              )
                          : undefined
                      }
                      onDoubleClick={
                        interactive
                          ? (e) => {
                              e.stopPropagation();
                              onSelectBodyAnchor?.(nodeId);
                              onFocusPoint?.(pt, 3.6);
                            }
                          : undefined
                      }
                      onPointerEnter={
                        interactive ? () => setHoveredBodyLabel(nodeId) : undefined
                      }
                      onPointerLeave={
                        interactive
                          ? () => setHoveredBodyLabel((curr) => (curr === nodeId ? null : curr))
                          : undefined
                      }
                      className={interactive ? 'cursor-grab active:cursor-grabbing' : undefined}
                    >
                      {interactive && (
                        <circle
                          r={hitRadius(20)}
                          fill="transparent"
                          pointerEvents="all"
                        />
                      )}
                      <title>{`${nodeId} · X:${Math.round(pt.x)} Y:${Math.round(pt.y)}（拖拽移动，方向键微调）`}</title>
                      {hovered && !isSelected && (
                        <circle
                          r={7.5 * invScale}
                          fill="none"
                          stroke="rgba(255,255,255,0.75)"
                          strokeWidth={1.4 * invScale}
                          pointerEvents="none"
                        />
                      )}
                      {isSelected && (
                        <circle
                          r={7.5 * invScale}
                          fill="none"
                          stroke="#38bdf8"
                          strokeWidth={1.6 * invScale}
                          strokeDasharray={`${3 * invScale} ${2.5 * invScale}`}
                          pointerEvents="none"
                        />
                      )}
                      <circle
                        r={((isTip ? 3.8 : 2.6) + (hovered || isSelected ? 1.4 : 0)) * invScale}
                        fill={
                          isPartFaded || isDraggingThis
                            ? 'rgba(15, 23, 42, 0.14)'
                            : isTip
                              ? '#ffffff'
                              : strokeColor
                        }
                        stroke={hovered || isSelected ? '#ffffff' : isPartFaded ? strokeColor : '#0f172a'}
                        strokeWidth={(isPartFaded ? 1.3 : 1.1) * invScale}
                        pointerEvents="none"
                      />
                      {(isPartFaded || isDraggingThis) && (
                        <circle r={1.0 * invScale} fill={strokeColor} pointerEvents="none" />
                      )}
                    </g>
                  );
                })}
              </g>
            );
          })}
        </g>
      );
    };

    const renderJoint = (
      id: string,
      pt: Point2D,
      label: string,
      color: string,
      radius: number,
      handle: BodyDragHandle,
      subLabel?: string
    ) => {
      const hovered = hoveredBodyLabel === id;
      const isSelected = selectedBodyAnchorId === id;
      const isDraggingThis =
        draggingBodyHandle !== null &&
        ((draggingBodyHandle.kind === 'torso' && handle.kind === 'torso' && draggingBodyHandle.key === handle.key) ||
          (draggingBodyHandle.kind === 'arm' &&
            handle.kind === 'arm' &&
            draggingBodyHandle.side === handle.side &&
            draggingBodyHandle.joint === handle.joint) ||
          (draggingBodyHandle.kind === 'leg' &&
            handle.kind === 'leg' &&
            draggingBodyHandle.side === handle.side &&
            draggingBodyHandle.joint === handle.joint) ||
          (draggingBodyHandle.kind === 'ik' && handle.kind === 'ik' && draggingBodyHandle.side === handle.side));
      const hollow = isPartFaded || isDraggingThis;
      const showJointLabels = !isPartFaded || hovered || isDraggingThis;
      return (
        <g
          key={id}
          data-vf-anchor=""
          data-vf-kind="body"
          data-vf-key={id}
          data-vf-x={pt.x}
          data-vf-y={pt.y}
          transform={`translate(${pt.x}, ${pt.y})`}
          onPointerDown={(e) => handleBodyPointerDown(handle, e, id)}
          onDoubleClick={(e) => {
            e.stopPropagation();
            onSelectBodyAnchor?.(id);
            onFocusPoint?.(
              pt,
              id.includes('armpit') ||
                id.includes('shoulder-top') ||
                id.includes('wrist') ||
                id.includes('palm')
                ? 3.2
                : 2.8
            );
          }}
          onPointerEnter={() => setHoveredBodyLabel(id)}
          onPointerLeave={() => setHoveredBodyLabel((curr) => (curr === id ? null : curr))}
          className="cursor-grab active:cursor-grabbing"
        >
          <circle
            r={hitRadius(Math.max(28, radius * 2.4))}
            fill="transparent"
            pointerEvents="all"
          />
          <title>{`${label} · X:${Math.round(pt.x)} Y:${Math.round(pt.y)}（拖拽移动，双击聚焦，方向键微调）`}</title>
          {hovered && !isSelected && (
            <circle
              r={(radius + 5) * invScale}
              fill="none"
              stroke="rgba(255,255,255,0.7)"
              strokeWidth={1.6 * invScale}
              pointerEvents="none"
            />
          )}
          {isSelected && (
            <circle
              r={(radius + 6) * invScale}
              fill="none"
              stroke="#38bdf8"
              strokeWidth={2.2 * invScale}
              strokeDasharray={`${5 * invScale} ${3.5 * invScale}`}
              pointerEvents="none"
            />
          )}
          <circle
            r={(hovered || isSelected ? radius + 2.2 : radius) * invScale}
            fill={hollow ? 'rgba(15, 23, 42, 0.12)' : 'rgba(15, 23, 42, 0.78)'}
            stroke={isSelected ? '#38bdf8' : color}
            strokeWidth={(hollow ? 2.2 : 3.0) * invScale}
            pointerEvents="none"
          />
          <circle
            r={Math.max(1.8, hollow ? 1.8 : radius * 0.35) * invScale}
            fill={isSelected ? '#38bdf8' : color}
            pointerEvents="none"
          />
          {showJointLabels && (
            <text
              y={-(radius + (isDraggingThis ? 30 : 8)) * invScale}
              textAnchor="middle"
              fill={isSelected ? '#7dd3fc' : '#ffffff'}
              fontSize={16 * invScale}
              fontWeight={isSelected ? '700' : '600'}
              pointerEvents="none"
              style={{
                paintOrder: 'stroke',
                stroke: '#0f172a',
                strokeWidth: `${4 * invScale}px`,
              }}
            >
              {label}
            </text>
          )}
          {(isSelected || isDraggingThis) && (
            <g pointerEvents="none">
              <rect
                x={-34 * invScale}
                y={-(radius + (isDraggingThis ? 48 : 26)) * invScale}
                width={68 * invScale}
                height={14 * invScale}
                rx={3 * invScale}
                fill="rgba(14, 165, 233, 0.95)"
              />
              <text
                y={-(radius + (isDraggingThis ? 37.5 : 15.5)) * invScale}
                textAnchor="middle"
                fill="#ffffff"
                fontSize={9.5 * invScale}
                fontWeight="700"
              >
                X:{Math.round(pt.x)} Y:{Math.round(pt.y)}
              </text>
            </g>
          )}
          {subLabel && showJointLabels && (
            <text
              y={(radius + 17) * invScale}
              textAnchor="middle"
              fill={color}
              fontSize={12.5 * invScale}
              fontWeight="600"
              pointerEvents="none"
              style={{
                paintOrder: 'stroke',
                stroke: '#0f172a',
                strokeWidth: `${3.5 * invScale}px`,
              }}
            >
              {subLabel}
            </text>
          )}
        </g>
      );
    };

    const lArmpit =
      leftArm.armpit ?? deriveDefaultArmpitPoint(leftArm, chestCenter, rightArm.shoulder);
    const rArmpit =
      rightArm.armpit ?? deriveDefaultArmpitPoint(rightArm, chestCenter, leftArm.shoulder);
    const lUpperEdge =
      leftArm.upperArmEdge ??
      deriveDefaultUpperArmEdgePoint(leftArm, neck, chestCenter, rightArm.shoulder);
    const rUpperEdge =
      rightArm.upperArmEdge ??
      deriveDefaultUpperArmEdgePoint(rightArm, neck, chestCenter, leftArm.shoulder);
    const lWaistGuideY = Math.min(960, (lArmpit.y + pelvis.y) * 0.55);
    const rWaistGuideY = Math.min(960, (rArmpit.y + pelvis.y) * 0.55);

    const lDisplay = leftSolved ?? {
      shoulder: leftArm.shoulder,
      elbow: leftArm.elbow,
      wrist: leftArm.wrist,
      palmCenter: leftArm.palmCenter ?? leftArm.wrist,
      handKeypoints: leftArm.handKeypoints,
      poseClass: leftArm.poseClass,
      zLayer: leftArm.zLayer ?? 'front-of-torso',
    };
    const rDisplay = rightSolved ?? {
      shoulder: rightArm.shoulder,
      elbow: rightArm.elbow,
      wrist: rightArm.wrist,
      palmCenter: rightArm.palmCenter ?? rightArm.wrist,
      handKeypoints: rightArm.handKeypoints,
      poseClass: rightArm.poseClass,
      zLayer: rightArm.zLayer ?? 'front-of-torso',
    };

    return (
      <svg
        ref={svgRef}
        viewBox="0 0 1000 1000"
        preserveAspectRatio="none"
        onPointerDown={(e) => {
          if (suppressDrag || e.button === 1 || activeDragRef.current) return;
          if (selectionLocked && selectedBodyAnchorId) {
            const locked = resolveBodyHandleAndPoint(bodyRig, selectedBodyAnchorId);
            const pt = clampPoint(e.clientX, e.clientY);
            if (locked && pt) {
              e.preventDefault();
              e.stopPropagation();
              captureSvgPointer(e.pointerId);
              activeDragRef.current = {
                kind: 'body',
                handle: locked.handle,
                pointerId: e.pointerId,
                startPt: pt,
                origPt: { ...locked.pt },
              };
              setDraggingBodyHandle(locked.handle);
              return;
            }
          }
          if (e.target === svgRef.current && !selectionLocked) {
            onSelectBodyAnchor?.(null);
          }
        }}
        onDoubleClick={(e) => {
          if (suppressDrag || placingEyeStep !== 'idle') return;
          if (e.target !== svgRef.current) return;
          const pt = clampPoint(e.clientX, e.clientY);
          if (pt) onBackdropDoubleClick?.(pt);
        }}
        onPointerDownCapture={handleNearestAnchorPointerDownCapture}
        role="application"
        aria-label="身体锚点编辑画布：拖拽锚点移动，方向键微调选中锚点，Esc 取消选中"
        style={{
          userSelect: 'none',
          WebkitUserSelect: 'none',
          WebkitTouchCallout: 'none',
        }}
        className={`absolute inset-0 z-10 h-full w-full touch-none select-none ${
          suppressDrag ? 'pointer-events-none' : ''
        } ${draggingBodyHandle ? 'cursor-grabbing' : ''}`}
      >
        {/* Spine Midline Hierarchy */}
        <polyline
          points={`${pelvis.x},${pelvis.y} ${chestCenter.x},${chestCenter.y} ${neck.x},${neck.y}`}
          fill="none"
          stroke="rgba(167, 139, 250, 0.9)"
          strokeWidth={(isPartFaded ? 2.8 : 4.2) * invScale}
          strokeLinecap="round"
          strokeLinejoin="round"
          opacity={bodyRegionOpacity('torso')}
          pointerEvents="none"
        />

        {/* Custom Shoulder Upper-Edge, Armpit Seam & Torso Protection Boundary Guides */}
        {bodyRig.partVisibility.leftArm && (
          <polyline
            points={`${neck.x},${neck.y} ${lUpperEdge.x},${lUpperEdge.y} ${lDisplay.shoulder.x},${lDisplay.shoulder.y} ${lArmpit.x},${lArmpit.y} ${lArmpit.x},${lWaistGuideY}`}
            fill="none"
            stroke="rgba(250, 204, 21, 0.78)"
            strokeWidth={(isPartFaded ? 1.8 : 2.6) * invScale}
            strokeDasharray={`${6 * invScale} ${5 * invScale}`}
            strokeLinecap="round"
            strokeLinejoin="round"
            opacity={bodyRegionOpacity('leftArm')}
            pointerEvents="none"
          />
        )}
        {bodyRig.partVisibility.rightArm && (
          <polyline
            points={`${neck.x},${neck.y} ${rUpperEdge.x},${rUpperEdge.y} ${rDisplay.shoulder.x},${rDisplay.shoulder.y} ${rArmpit.x},${rArmpit.y} ${rArmpit.x},${rWaistGuideY}`}
            fill="none"
            stroke="rgba(250, 204, 21, 0.78)"
            strokeWidth={(isPartFaded ? 1.8 : 2.6) * invScale}
            strokeDasharray={`${6 * invScale} ${5 * invScale}`}
            strokeLinecap="round"
            strokeLinejoin="round"
            opacity={bodyRegionOpacity('rightArm')}
            pointerEvents="none"
          />
        )}

        {/* Left & Right Arm Bone Hierarchies */}
        {bodyRig.partVisibility.leftArm && (
          <g pointerEvents="none" opacity={bodyRegionOpacity('leftArm')}>
            <polyline
              points={`${chestCenter.x},${chestCenter.y} ${lDisplay.shoulder.x},${lDisplay.shoulder.y} ${lDisplay.elbow.x},${lDisplay.elbow.y} ${lDisplay.wrist.x},${lDisplay.wrist.y} ${lDisplay.palmCenter.x},${lDisplay.palmCenter.y}`}
              fill="none"
              stroke="#22d3ee"
              strokeWidth={(isPartFaded ? 2.6 : 4.2) * invScale}
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeDasharray={lDisplay.zLayer === 'behind-torso' ? `${8 * invScale} ${6 * invScale}` : undefined}
            />
          </g>
        )}
        {bodyRig.partVisibility.rightArm && (
          <g pointerEvents="none" opacity={bodyRegionOpacity('rightArm')}>
            <polyline
              points={`${chestCenter.x},${chestCenter.y} ${rDisplay.shoulder.x},${rDisplay.shoulder.y} ${rDisplay.elbow.x},${rDisplay.elbow.y} ${rDisplay.wrist.x},${rDisplay.wrist.y} ${rDisplay.palmCenter.x},${rDisplay.palmCenter.y}`}
              fill="none"
              stroke="#fb923c"
              strokeWidth={(isPartFaded ? 2.6 : 4.2) * invScale}
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeDasharray={rDisplay.zLayer === 'behind-torso' ? `${8 * invScale} ${6 * invScale}` : undefined}
            />
          </g>
        )}

        {/* Left & Right Leg Bone Hierarchies */}
        {leftLeg?.visible && (
          <g pointerEvents="none" opacity={bodyRegionOpacity('leftLeg')}>
            <polyline
              points={`${pelvis.x},${pelvis.y} ${leftLeg.hip.x},${leftLeg.hip.y} ${leftLeg.knee.x},${leftLeg.knee.y} ${leftLeg.ankle.x},${leftLeg.ankle.y} ${(leftLeg.footCenter ?? leftLeg.ankle).x},${(leftLeg.footCenter ?? leftLeg.ankle).y}`}
              fill="none"
              stroke="#34d399"
              strokeWidth={(isPartFaded ? 2.6 : 4.2) * invScale}
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeDasharray={leftLeg.zLayer === 'behind-torso' ? `${8 * invScale} ${6 * invScale}` : undefined}
            />
          </g>
        )}
        {rightLeg?.visible && (
          <g pointerEvents="none" opacity={bodyRegionOpacity('rightLeg')}>
            <polyline
              points={`${pelvis.x},${pelvis.y} ${rightLeg.hip.x},${rightLeg.hip.y} ${rightLeg.knee.x},${rightLeg.knee.y} ${rightLeg.ankle.x},${rightLeg.ankle.y} ${(rightLeg.footCenter ?? rightLeg.ankle).x},${(rightLeg.footCenter ?? rightLeg.ankle).y}`}
              fill="none"
              stroke="#f472b6"
              strokeWidth={(isPartFaded ? 2.6 : 4.2) * invScale}
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeDasharray={rightLeg.zLayer === 'behind-torso' ? `${8 * invScale} ${6 * invScale}` : undefined}
            />
          </g>
        )}

        {/* 21 Hand Keypoints per hand */}
        {renderHand21(
          'leftArm',
          lDisplay.handKeypoints,
          '#22d3ee',
          bodyRig.partVisibility.leftArm && bodyRig.partVisibility.leftHand,
          !isIkMode
        )}
        {renderHand21(
          'rightArm',
          rDisplay.handKeypoints,
          '#fb923c',
          bodyRig.partVisibility.rightArm && bodyRig.partVisibility.rightHand,
          !isIkMode
        )}

        {(() => {
          const allJointEntries: Array<{
            id: string;
            region: 'torso' | 'leftArm' | 'rightArm' | 'leftLeg' | 'rightLeg';
            pt: Point2D;
            label: string;
            color: string;
            radius: number;
            handle: BodyDragHandle;
            subLabel?: string;
          }> = [
            { id: 'neck', region: 'torso', pt: neck, label: 'Neck', color: '#a78bfa', radius: isIkMode ? 10 : 11, handle: { kind: 'torso', key: 'neck' } },
            { id: 'chest', region: 'torso', pt: chestCenter, label: 'Chest', color: '#a78bfa', radius: isIkMode ? 11 : 12, handle: { kind: 'torso', key: 'chestCenter' } },
            { id: 'pelvis', region: 'torso', pt: pelvis, label: 'Pelvis', color: '#a78bfa', radius: isIkMode ? 11 : 12, handle: { kind: 'torso', key: 'pelvis' } },
          ];

          if (bodyRig.partVisibility.leftArm) {
            allJointEntries.push(
              { id: 'l-shoulder-top', region: 'leftArm', pt: lUpperEdge, label: 'L Top Edge', color: '#fde047', radius: isIkMode ? 9.5 : 10, handle: { kind: 'arm', side: 'leftArm', joint: 'upperArmEdge' } },
              { id: 'l-shoulder', region: 'leftArm', pt: isIkMode ? lDisplay.shoulder : leftArm.shoulder, label: isIkMode ? 'L Shld' : 'L Shoulder', color: '#22d3ee', radius: isIkMode ? 10.5 : 12, handle: { kind: 'arm', side: 'leftArm', joint: 'shoulder' } },
              { id: 'l-armpit', region: 'leftArm', pt: lArmpit, label: 'L Armpit', color: '#facc15', radius: isIkMode ? 9.5 : 10, handle: { kind: 'arm', side: 'leftArm', joint: 'armpit' } },
              { id: 'l-elbow', region: 'leftArm', pt: isIkMode ? lDisplay.elbow : leftArm.elbow, label: 'L Elbow', color: '#22d3ee', radius: isIkMode ? 9.5 : 11, handle: { kind: 'arm', side: 'leftArm', joint: 'elbow' } },
            );
            if (isIkMode) {
              allJointEntries.push({
                id: 'ik-left',
                region: 'leftArm',
                pt: lDisplay.wrist,
                label: 'L IK Wrist',
                color: '#22d3ee',
                radius: 15,
                handle: { kind: 'ik', side: 'left' },
                subLabel: `${Math.round(leftArm.confidence * 100)}% · ${lDisplay.poseClass}`,
              });
            } else {
              allJointEntries.push({
                id: 'l-wrist',
                region: 'leftArm',
                pt: leftArm.wrist,
                label: 'L Wrist',
                color: '#22d3ee',
                radius: 12,
                handle: { kind: 'arm', side: 'leftArm', joint: 'wrist' },
              });
              if (leftArm.palmCenter) {
                allJointEntries.push({
                  id: 'l-palm',
                  region: 'leftArm',
                  pt: leftArm.palmCenter,
                  label: 'L Palm',
                  color: '#67e8f9',
                  radius: 8.5,
                  handle: { kind: 'arm', side: 'leftArm', joint: 'palmCenter' },
                });
              }
            }
          }

          if (bodyRig.partVisibility.rightArm) {
            allJointEntries.push(
              { id: 'r-shoulder-top', region: 'rightArm', pt: rUpperEdge, label: 'R Top Edge', color: '#fde047', radius: isIkMode ? 9.5 : 10, handle: { kind: 'arm', side: 'rightArm', joint: 'upperArmEdge' } },
              { id: 'r-shoulder', region: 'rightArm', pt: isIkMode ? rDisplay.shoulder : rightArm.shoulder, label: isIkMode ? 'R Shld' : 'R Shoulder', color: '#fb923c', radius: isIkMode ? 10.5 : 12, handle: { kind: 'arm', side: 'rightArm', joint: 'shoulder' } },
              { id: 'r-armpit', region: 'rightArm', pt: rArmpit, label: 'R Armpit', color: '#facc15', radius: isIkMode ? 9.5 : 10, handle: { kind: 'arm', side: 'rightArm', joint: 'armpit' } },
              { id: 'r-elbow', region: 'rightArm', pt: isIkMode ? rDisplay.elbow : rightArm.elbow, label: 'R Elbow', color: '#fb923c', radius: isIkMode ? 9.5 : 11, handle: { kind: 'arm', side: 'rightArm', joint: 'elbow' } },
            );
            if (isIkMode) {
              allJointEntries.push({
                id: 'ik-right',
                region: 'rightArm',
                pt: rDisplay.wrist,
                label: 'R IK Wrist',
                color: '#fb923c',
                radius: 15,
                handle: { kind: 'ik', side: 'right' },
                subLabel: `${Math.round(rightArm.confidence * 100)}% · ${rDisplay.poseClass}`,
              });
            } else {
              allJointEntries.push({
                id: 'r-wrist',
                region: 'rightArm',
                pt: rightArm.wrist,
                label: 'R Wrist',
                color: '#fb923c',
                radius: 12,
                handle: { kind: 'arm', side: 'rightArm', joint: 'wrist' },
              });
              if (rightArm.palmCenter) {
                allJointEntries.push({
                  id: 'r-palm',
                  region: 'rightArm',
                  pt: rightArm.palmCenter,
                  label: 'R Palm',
                  color: '#fdba74',
                  radius: 8.5,
                  handle: { kind: 'arm', side: 'rightArm', joint: 'palmCenter' },
                });
              }
            }
          }

          if (leftLeg?.visible) {
            allJointEntries.push(
              { id: 'l-hip', region: 'leftLeg', pt: leftLeg.hip, label: 'L Hip', color: '#34d399', radius: 10, handle: { kind: 'leg', side: 'leftLeg', joint: 'hip' } },
              { id: 'l-knee', region: 'leftLeg', pt: leftLeg.knee, label: 'L Knee', color: '#34d399', radius: 10, handle: { kind: 'leg', side: 'leftLeg', joint: 'knee' } },
              { id: 'l-ankle', region: 'leftLeg', pt: leftLeg.ankle, label: 'L Ankle', color: '#34d399', radius: 10, handle: { kind: 'leg', side: 'leftLeg', joint: 'ankle' } },
            );
            if (leftLeg.footCenter) {
              allJointEntries.push({
                id: 'l-foot',
                region: 'leftLeg',
                pt: leftLeg.footCenter,
                label: 'L Foot',
                color: '#6ee7b7',
                radius: 8.5,
                handle: { kind: 'leg', side: 'leftLeg', joint: 'footCenter' },
              });
            }
          }

          if (rightLeg?.visible) {
            allJointEntries.push(
              { id: 'r-hip', region: 'rightLeg', pt: rightLeg.hip, label: 'R Hip', color: '#f472b6', radius: 10, handle: { kind: 'leg', side: 'rightLeg', joint: 'hip' } },
              { id: 'r-knee', region: 'rightLeg', pt: rightLeg.knee, label: 'R Knee', color: '#f472b6', radius: 10, handle: { kind: 'leg', side: 'rightLeg', joint: 'knee' } },
              { id: 'r-ankle', region: 'rightLeg', pt: rightLeg.ankle, label: 'R Ankle', color: '#f472b6', radius: 10, handle: { kind: 'leg', side: 'rightLeg', joint: 'ankle' } },
            );
            if (rightLeg.footCenter) {
              allJointEntries.push({
                id: 'r-foot',
                region: 'rightLeg',
                pt: rightLeg.footCenter,
                label: 'R Foot',
                color: '#f9a8d4',
                radius: 8.5,
                handle: { kind: 'leg', side: 'rightLeg', joint: 'footCenter' },
              });
            }
          }

          // Render non-selected joints first, then selected joint LAST on top so overlapping anchors never steal pointer grabs
          const orderedJoints = selectedBodyAnchorId
            ? [
                ...allJointEntries.filter((j) => j.id !== selectedBodyAnchorId),
                ...allJointEntries.filter((j) => j.id === selectedBodyAnchorId),
              ]
            : allJointEntries;

          return orderedJoints.map((j) => (
            <g key={j.id} opacity={bodyRegionOpacity(j.region)}>
              {renderJoint(j.id, j.pt, j.label, j.color, j.radius, j.handle, j.subLabel)}
            </g>
          ));
        })()}
      </svg>
    );
  }

  const isAllTab = !activeOrganTab || activeOrganTab === 'all';
  const isMouthTabActive = isAllTab || activeOrganTab === 'mouth';
  const isEyesTabActive = isAllTab || activeOrganTab === 'eyes';
  const isLeftEyeTabActive = isAllTab || (activeOrganTab === 'eyes' && activeEyeTarget !== 'right');
  const isRightEyeTabActive = isAllTab || (activeOrganTab === 'eyes' && activeEyeTarget !== 'left');
  const isBrowsTabActive = isAllTab || activeOrganTab === 'eyebrows';
  const isFaceTabActive = isAllTab || activeOrganTab === 'face';
  const isHairTabActive = isAllTab || activeOrganTab === 'hair';
  const isChinTabActive =
    isAllTab || activeOrganTab === 'chin' || activeOrganTab === 'mouth' || activeOrganTab === 'face';
  const isGlassesTabActive = isAllTab || activeOrganTab === 'glasses' || isolateGlasses;
  const partOpacity = (active: boolean, inactiveOpacity = 0.16) =>
    active ? clampedPartOpacity : Math.min(inactiveOpacity, clampedPartOpacity * 0.45);
  const eyeFadeMult = fadeEyes ? 0.08 : 1;
  const mouthFadeMult = fadeMouth ? 0.08 : 1;

  return (
    <svg
      ref={svgRef}
      viewBox="0 0 1000 1000"
      preserveAspectRatio="none"
      onPointerDown={handleSvgBackdropPointerDown}
      onPointerDownCapture={handleNearestAnchorPointerDownCapture}
      role="application"
      aria-label="面部锚点编辑画布：拖拽锚点移动，方向键微调选中锚点（Shift 粗调），Esc 取消选中"
      style={{
        userSelect: 'none',
        WebkitUserSelect: 'none',
        WebkitTouchCallout: 'none',
      }}
      onDoubleClick={(e) => {
        if (suppressDrag || placingEyeStep !== 'idle') return;
        if (e.target !== svgRef.current) return;
        const pt = clampPoint(e.clientX, e.clientY);
        if (pt) onBackdropDoubleClick?.(pt);
      }}
      className={`absolute inset-0 z-10 h-full w-full touch-none select-none ${
        suppressDrag
          ? 'pointer-events-none'
          : placingEyeStep !== 'idle'
            ? 'cursor-crosshair'
            : draggingKey
              ? 'cursor-grabbing'
              : ''
      }`}
    >
      {placingEyeStep !== 'idle' && (
        <g pointerEvents="none">
          <rect
            x={16}
            y={16}
            width={968}
            height={968}
            rx={18}
            fill="rgba(15, 23, 42, 0.14)"
            stroke="#a855f7"
            strokeWidth={3 * invScale}
            strokeDasharray={`${10 * invScale} ${7 * invScale}`}
          />
          <rect
            x={210}
            y={28}
            width={580}
            height={44 * invScale}
            rx={12}
            fill="rgba(15, 23, 42, 0.88)"
            stroke="#a855f7"
            strokeWidth={2 * invScale}
          />
          <text
            x={500}
            y={28 + 28 * invScale}
            textAnchor="middle"
            fill="#f5f3ff"
            fontSize={19 * invScale}
            fontWeight="700"
          >
            {placingEyeStep === 'left'
              ? '1/2 Click Left Eye Center (6% radius)'
              : '2/2 Click Right Eye Center (6% radius)'}
          </text>
        </g>
      )}

      {!isolateGlasses && (
        <>
          {/* Inter-eye bridge + whole-eyes drag & rotate handles (only when Eye Rig is activated) */}
          {eyeRigAnchors && (
          <g opacity={partOpacity(isEyesTabActive, 0.15) * eyeFadeMult} pointerEvents={fadeEyes ? 'none' : undefined}>
            <line
              x1={full.leftEye.x}
              y1={full.leftEye.y}
              x2={full.rightEye.x}
              y2={full.rightEye.y}
              stroke={bothEyesActive ? 'rgba(56, 189, 248, 0.85)' : 'rgba(56, 189, 248, 0.35)'}
              strokeWidth={(bothEyesActive ? 2.6 : 1.8) * invScale}
              strokeDasharray={`${6 * invScale} ${5 * invScale}`}
              pointerEvents="none"
            />
            <g
              transform={`translate(${eyeMidX}, ${eyeMidY})`}
              onPointerDown={(e) => startEyeGroupDrag('both', e)}
              onDoubleClick={(e) => {
                e.stopPropagation();
                onFocusPoint?.({ x: eyeMidX, y: eyeMidY }, 2.6);
              }}
              onPointerEnter={() => setHoveredEyeGroup('both')}
              onPointerLeave={() =>
                setHoveredEyeGroup((curr) => (curr === 'both' ? null : curr))
              }
              className="cursor-move"
            >
              <circle r={hitRadius(24)} fill="transparent" pointerEvents="all" />
              <polygon
                points={`0,${-8.5 * invScale} ${8.5 * invScale},0 0,${8.5 * invScale} ${-8.5 * invScale},0`}
                fill={
                  isPartFaded || draggingEyeGroup === 'both'
                    ? 'rgba(15, 23, 42, 0.12)'
                    : bothEyesActive
                      ? 'rgba(56, 189, 248, 0.92)'
                      : 'rgba(15, 23, 42, 0.72)'
                }
                stroke="#38bdf8"
                strokeWidth={2.2 * invScale}
                pointerEvents="none"
              />
              {bothEyesActive && (!isPartFaded || hoveredEyeGroup === 'both') && (
                <text
                  y={18 * invScale}
                  textAnchor="middle"
                  fill="#e0f2fe"
                  fontSize={15 * invScale}
                  fontWeight="600"
                  pointerEvents="none"
                  style={{
                    paintOrder: 'stroke',
                    stroke: '#0f172a',
                    strokeWidth: `${4 * invScale}px`,
                  }}
                >
                  Both Eyes
                </text>
              )}
            </g>

            {/* Both-Eyes whole rotation stem & handle */}
            <line
              x1={eyeMidX}
              y1={eyeMidY}
              x2={bothEyesRotateHandlePt.x}
              y2={bothEyesRotateHandlePt.y}
              stroke={
                rotatingEye === 'both' || hoveredEyeRotate === 'both'
                  ? 'rgba(125, 211, 252, 0.95)'
                  : 'rgba(56, 189, 248, 0.55)'
              }
              strokeWidth={1.8 * invScale}
              strokeDasharray={`${3 * invScale} ${3 * invScale}`}
              pointerEvents="none"
            />
            <g
              transform={`translate(${bothEyesRotateHandlePt.x}, ${bothEyesRotateHandlePt.y})`}
              onPointerDown={(e) => startEyeRotateDrag('both', e)}
              onPointerEnter={() => setHoveredEyeRotate('both')}
              onPointerLeave={() =>
                setHoveredEyeRotate((curr) => (curr === 'both' ? null : curr))
              }
              className="cursor-grab active:cursor-grabbing"
            >
              <circle r={hitRadius(24)} fill="transparent" pointerEvents="all" />
              <circle
                r={(rotatingEye === 'both' || hoveredEyeRotate === 'both' ? 11 : 9) * invScale}
                fill={
                  isPartFaded || rotatingEye !== null
                    ? 'rgba(15, 23, 42, 0.14)'
                    : rotatingEye === 'both' || hoveredEyeRotate === 'both'
                      ? 'rgba(56, 189, 248, 0.95)'
                      : 'rgba(15, 23, 42, 0.82)'
                }
                stroke="#38bdf8"
                strokeWidth={2.0 * invScale}
                pointerEvents="none"
              />
              <path
                d={`M ${-3.8 * invScale} ${-1.5 * invScale} A ${4.2 * invScale} ${4.2 * invScale} 0 1 1 ${-2.4 * invScale} ${3.4 * invScale}`}
                fill="none"
                stroke={
                  !isPartFaded && (rotatingEye === 'both' || hoveredEyeRotate === 'both')
                    ? '#0f172a'
                    : '#e0f2fe'
                }
                strokeWidth={1.6 * invScale}
                strokeLinecap="round"
                pointerEvents="none"
              />
              <polygon
                points={`${-4.8 * invScale},${-3.4 * invScale} ${-1.6 * invScale},${-2.6 * invScale} ${-4.2 * invScale},${0.1 * invScale}`}
                fill={
                  !isPartFaded && (rotatingEye === 'both' || hoveredEyeRotate === 'both')
                    ? '#0f172a'
                    : '#e0f2fe'
                }
                pointerEvents="none"
              />
              {hoveredEyeRotate === 'both' && rotatingEye !== 'both' && (
                <text
                  y={-15 * invScale}
                  textAnchor="middle"
                  fill="#e0f2fe"
                  fontSize={14 * invScale}
                  fontWeight="600"
                  pointerEvents="none"
                  style={{
                    paintOrder: 'stroke',
                    stroke: '#0f172a',
                    strokeWidth: `${4 * invScale}px`,
                  }}
                >
                  Rotate Eyes
                </text>
              )}
            </g>
          </g>
          )}

      {/* Anchored Eye Orbit Circles + Editable Mask Contours + Initial Pupil Handles + Resize Handles */}
      {(
        [
          {
            side: 'left' as const,
            center: full.leftEye,
            orbitR: leftOrbitR,
            irisR: leftIrisPreviewR,
            irisScale: leftIrisScale,
            resizePt: leftResizeHandlePt,
            irisResizePt: leftIrisHandlePt,
            groupActive: leftEyeGroupActive,
            resizeActive: resizingEye === 'left' || hoveredEyeResize === 'left',
            irisResizeActive: resizingIris === 'left' || hoveredIrisResize === 'left',
          },
          {
            side: 'right' as const,
            center: full.rightEye,
            orbitR: rightOrbitR,
            irisR: rightIrisPreviewR,
            irisScale: rightIrisScale,
            resizePt: rightResizeHandlePt,
            irisResizePt: rightIrisHandlePt,
            groupActive: rightEyeGroupActive,
            resizeActive: resizingEye === 'right' || hoveredEyeResize === 'right',
            irisResizeActive: resizingIris === 'right' || hoveredIrisResize === 'right',
          },
        ] as const
      ).map(({ side, center, orbitR, irisR, irisScale, resizePt, irisResizePt, groupActive, resizeActive, irisResizeActive }) => {
        const eyeCfg = getEyeCustomConfig(landmarks, side);
        const maskBez = computeEyeMaskBezier(
          center.x,
          center.y,
          orbitR,
          side,
          eyeCfg,
          eyeCfg.eyelidClosure
        );
        const maxCl =
          typeof eyeCfg.maxEyelidClosure === 'number'
            ? Math.max(eyeCfg.eyelidClosure, eyeCfg.maxEyelidClosure)
            : 1;
        const maxMaskBez =
          maxCl < 0.995
            ? computeEyeMaskBezier(center.x, center.y, orbitR, side, eyeCfg, maxCl)
            : null;
        const maskPathD = eyeMaskBezierToSvgPath(maskBez);
        const maxUpperPathD = maxMaskBez
          ? `M ${maxMaskBez.inner.x} ${maxMaskBez.inner.y} C ${maxMaskBez.u1c1.x} ${maxMaskBez.u1c1.y}, ${maxMaskBez.u1c2.x} ${maxMaskBez.u1c2.y}, ${maxMaskBez.upperPeak.x} ${maxMaskBez.upperPeak.y} C ${maxMaskBez.u2c1.x} ${maxMaskBez.u2c1.y}, ${maxMaskBez.u2c2.x} ${maxMaskBez.u2c2.y}, ${maxMaskBez.outer.x} ${maxMaskBez.outer.y}`
          : null;
        const maxPupilOffset = Math.max(2, orbitR - irisR);
        const pupilPt: Point2D = {
          x: center.x + eyeCfg.pupilOffsetX * maxPupilOffset,
          y: center.y - eyeCfg.pupilOffsetY * maxPupilOffset,
        };
        const pupilActive = draggingPupil === side || hoveredPupil === side;
        const maskHandles: Array<{ kind: EyeMaskHandleKind; pt: Point2D; title: string }> = [
          { kind: 'inner', pt: maskBez.inner, title: 'Inner Mask Corner' },
          { kind: 'outer', pt: maskBez.outer, title: 'Outer Mask Corner' },
          { kind: 'upperPeak', pt: maskBez.upperPeak, title: 'Upper Mask Lid' },
          { kind: 'lowerTrough', pt: maskBez.lowerTrough, title: 'Lower Mask Lid' },
        ];

        const eyePartActive = side === 'left' ? isLeftEyeTabActive : isRightEyeTabActive;
        const isThisEyeNative = side === 'left' ? isLeftNative : isRightNative;
        const isAnyEyeSelected = Boolean(
          selectedAnchorKey &&
            (selectedAnchorKey === 'leftEye' ||
              selectedAnchorKey === 'rightEye' ||
              selectedAnchorKey.startsWith('leftEye') ||
              selectedAnchorKey.startsWith('rightEye') ||
              selectedAnchorKey.startsWith('leftUpperLid') ||
              selectedAnchorKey.startsWith('leftLowerLid') ||
              selectedAnchorKey.startsWith('leftHiddenLid') ||
              selectedAnchorKey.startsWith('rightUpperLid') ||
              selectedAnchorKey.startsWith('rightLowerLid') ||
              selectedAnchorKey.startsWith('rightHiddenLid') ||
              selectedAnchorKey.startsWith('leftIris') ||
              selectedAnchorKey.startsWith('rightIris'))
        );
        const isThisEyeSelected = Boolean(
          selectedAnchorKey &&
            (selectedAnchorKey === `${side}Eye` ||
              selectedAnchorKey.startsWith(`${side}Eye`) ||
              selectedAnchorKey.startsWith(`${side}UpperLid`) ||
              selectedAnchorKey.startsWith(`${side}LowerLid`) ||
              selectedAnchorKey.startsWith(`${side}HiddenLid`) ||
              selectedAnchorKey.startsWith(`${side}Iris`))
        );
        const eyeSideOpacity = isAnyEyeSelected
          ? isThisEyeSelected
            ? clampedPartOpacity
            : Math.min(0.12, clampedPartOpacity * 0.28)
          : partOpacity(eyePartActive, 0.14);
        const hollowPupil = isPartFaded || draggingPupil === side;
        const hollowResize = isPartFaded || resizingEye === side;
        const hollowIrisResize = isPartFaded || resizingIris === side;
        const edgeDirs: ReadonlyArray<{ dir: 'top' | 'right' | 'bottom' | 'left'; dx: number; dy: number; cursor: string }> = [
          { dir: 'top', dx: 0, dy: -1, cursor: 'ns-resize' },
          { dir: 'right', dx: 1, dy: 0, cursor: 'ew-resize' },
          { dir: 'bottom', dx: 0, dy: 1, cursor: 'ns-resize' },
          { dir: 'left', dx: -1, dy: 0, cursor: 'ew-resize' },
        ];

        return (
          <g key={side} opacity={eyeSideOpacity * eyeFadeMult} pointerEvents={fadeEyes ? 'none' : undefined}>
            {/* Clean Eyeball Boundary Circle (drag interior to move eyeball position) - only in overlay mode */}
            {!isThisEyeNative && (
              <circle
                cx={center.x}
                cy={center.y}
                r={orbitR}
                fill="transparent"
                stroke={
                  groupActive || resizeActive
                    ? 'rgba(56, 189, 248, 0.78)'
                    : isAnyEyeSelected && !isThisEyeSelected
                      ? 'rgba(168, 85, 247, 0.18)'
                      : 'rgba(168, 85, 247, 0.36)'
                }
                strokeWidth={(groupActive || resizeActive ? 1.8 : 1.2) * invScale}
                strokeDasharray={eyeRigAnchors ? undefined : `${3.5 * invScale} ${2.5 * invScale}`}
                pointerEvents={placingEyeStep === 'idle' ? 'all' : 'none'}
                onPointerDown={(e) => {
                  onSelectAnchorKey?.(side === 'left' ? 'leftEye' : 'rightEye');
                  startEyeGroupDrag(side, e);
                }}
                onDoubleClick={(e) => {
                  e.stopPropagation();
                  onSelectAnchorKey?.(side === 'left' ? 'leftEye' : 'rightEye');
                  onFocusPoint?.(center, 3.2);
                }}
                onPointerEnter={() => setHoveredEyeGroup(side)}
                onPointerLeave={() =>
                  setHoveredEyeGroup((curr) => (curr === side ? null : curr))
                }
                className="cursor-move"
              />
            )}

            {/* Default Clean Eyeball Edge Dots (4 cardinal points on eyeball rim; faded by default, compact highlighted dot on select) - only in overlay mode */}
            {!isThisEyeNative &&
              !eyeRigAnchors &&
              !showFineEyeNodes &&
              edgeDirs.map(({ dir, dx, dy, cursor }) => {
                const edgeKey = `${side}EyeEdge:${dir}`;
                const ex = center.x + dx * orbitR;
                const ey = center.y + dy * orbitR;
                const isEdgeSelected = selectedAnchorKey === edgeKey;
                const isEdgeHovered = hoveredKey === edgeKey;
                const isEdgeHighlighted = isEdgeSelected || isEdgeHovered || resizingEye === side;
                const dotOp = isEdgeHighlighted
                  ? 1
                  : isAnyEyeSelected
                    ? 0.16
                    : 0.42;
                return (
                  <g
                    key={edgeKey}
                    transform={`translate(${ex}, ${ey})`}
                    opacity={dotOp}
                    onPointerDown={(e) => {
                      onSelectAnchorKey?.(edgeKey);
                      startEyeResizeDrag(side, e);
                    }}
                    onDoubleClick={(e) => {
                      e.stopPropagation();
                      onSelectAnchorKey?.(edgeKey);
                      onFocusPoint?.(center, 3.2);
                    }}
                    onPointerEnter={() => setHoveredKey(edgeKey)}
                    onPointerLeave={() => setHoveredKey((curr) => (curr === edgeKey ? null : curr))}
                    className={placingEyeStep === 'idle' ? cursor : 'pointer-events-none'}
                  >
                    <circle r={hitRadius(17)} fill="transparent" pointerEvents="all" />
                    <circle
                      r={(isEdgeHighlighted ? 4.8 : 3.4) * invScale}
                      fill={isEdgeHighlighted ? '#38bdf8' : 'rgba(15, 23, 42, 0.72)'}
                      stroke={isEdgeHighlighted ? '#ffffff' : '#c084fc'}
                      strokeWidth={(isEdgeHighlighted ? 1.5 : 1.1) * invScale}
                      pointerEvents="none"
                    />
                    {isEdgeHighlighted && (
                      <circle r={1.6 * invScale} fill="#ffffff" pointerEvents="none" />
                    )}
                  </g>
                );
              })}

            {/* Advanced Eye Rig Controls (shown ONLY when user activates Eye Rig toggle) */}
            {eyeRigAnchors && (
              <>
                <path
                  d={maskPathD}
                  fill={isPartFaded ? 'transparent' : 'rgba(16, 185, 129, 0.06)'}
                  stroke={
                    draggingMaskHandle?.side === side || hoveredMaskHandle?.side === side
                      ? '#34d399'
                      : 'rgba(16, 185, 129, 0.78)'
                  }
                  strokeWidth={1.7 * invScale}
                  strokeDasharray={`${5 * invScale} ${3 * invScale}`}
                  pointerEvents="none"
                />
                {maxUpperPathD && (
                  <path
                    d={maxUpperPathD}
                    fill="none"
                    stroke="rgba(251, 191, 36, 0.78)"
                    strokeWidth={1.5 * invScale}
                    strokeDasharray={`${3 * invScale} ${2.5 * invScale}`}
                    pointerEvents="none"
                  />
                )}
                <circle
                  cx={pupilPt.x}
                  cy={pupilPt.y}
                  r={irisR}
                  fill="none"
                  stroke={irisResizeActive || pupilActive ? '#22d3ee' : 'rgba(6, 182, 212, 0.65)'}
                  strokeWidth={(irisResizeActive || pupilActive ? 2.1 : 1.4) * invScale}
                  strokeDasharray={`${4 * invScale} ${3 * invScale}`}
                  pointerEvents="none"
                />
                {(Math.abs(eyeCfg.pupilOffsetX) > 0.02 || Math.abs(eyeCfg.pupilOffsetY) > 0.02) && (
                  <line
                    x1={center.x}
                    y1={center.y}
                    x2={pupilPt.x}
                    y2={pupilPt.y}
                    stroke="rgba(16, 185, 129, 0.72)"
                    strokeWidth={1.4 * invScale}
                    pointerEvents="none"
                  />
                )}
                <g
                  transform={`translate(${pupilPt.x}, ${pupilPt.y})`}
                  onPointerDown={(e) => startPupilDrag(side, e)}
                  onDoubleClick={(e) => {
                    e.stopPropagation();
                    onFocusPoint?.(pupilPt, 3.6);
                  }}
                  onPointerEnter={() => setHoveredPupil(side)}
                  onPointerLeave={() =>
                    setHoveredPupil((curr) => (curr === side ? null : curr))
                  }
                  className={placingEyeStep === 'idle' ? 'cursor-grab active:cursor-grabbing' : 'pointer-events-none'}
                >
                  <circle r={hitRadius(17)} fill="transparent" pointerEvents="all" />
                  <circle
                    r={(pupilActive ? 5.6 : 4.2) * invScale}
                    fill={hollowPupil ? 'rgba(15, 23, 42, 0.12)' : '#10b981'}
                    stroke={hollowPupil ? '#34d399' : '#ffffff'}
                    strokeWidth={1.5 * invScale}
                    pointerEvents="none"
                  />
                  {pupilActive && (
                    <text
                      x={0}
                      y={-11 * invScale}
                      textAnchor="middle"
                      fill="#a7f3d0"
                      fontSize={11 * invScale}
                      fontWeight="700"
                      pointerEvents="none"
                      style={{
                        paintOrder: 'stroke',
                        stroke: '#0f172a',
                        strokeWidth: `${4 * invScale}px`,
                      }}
                    >
                      Pupil ({Math.round(eyeCfg.pupilOffsetX * 100)}, {Math.round(eyeCfg.pupilOffsetY * 100)})
                    </text>
                  )}
                </g>

                {maskHandles.map(({ kind, pt, title }) => {
                  const isDraggingThisMask =
                    draggingMaskHandle?.side === side && draggingMaskHandle?.handle === kind;
                  const isHandleActive =
                    isDraggingThisMask ||
                    (hoveredMaskHandle?.side === side && hoveredMaskHandle?.handle === kind);
                  const hollowMask = isPartFaded || isDraggingThisMask;
                  return (
                    <g
                      key={kind}
                      transform={`translate(${pt.x}, ${pt.y})`}
                      opacity={isHandleActive ? 1 : 0.48}
                      onPointerDown={(e) => startMaskHandleDrag(side, kind, e)}
                      onDoubleClick={(e) => {
                        e.stopPropagation();
                        onFocusPoint?.(pt, 3.6);
                      }}
                      onPointerEnter={() => setHoveredMaskHandle({ side, handle: kind })}
                      onPointerLeave={() =>
                        setHoveredMaskHandle((curr) =>
                          curr?.side === side && curr?.handle === kind ? null : curr
                        )
                      }
                      className={placingEyeStep === 'idle' ? 'cursor-pointer' : 'pointer-events-none'}
                    >
                      <circle r={hitRadius(17)} fill="transparent" pointerEvents="all" />
                      <rect
                        x={(-3.5 * (isHandleActive ? 1.25 : 1)) * invScale}
                        y={(-3.5 * (isHandleActive ? 1.25 : 1)) * invScale}
                        width={(7.0 * (isHandleActive ? 1.25 : 1)) * invScale}
                        height={(7.0 * (isHandleActive ? 1.25 : 1)) * invScale}
                        rx={1.5 * invScale}
                        transform="rotate(45)"
                        fill={
                          hollowMask
                            ? 'rgba(15, 23, 42, 0.12)'
                            : isHandleActive
                              ? '#34d399'
                              : '#059669'
                        }
                        stroke={hollowMask ? '#34d399' : '#ffffff'}
                        strokeWidth={1.3 * invScale}
                        pointerEvents="none"
                      />
                      {isHandleActive && (
                        <text
                          x={0}
                          y={-11 * invScale}
                          textAnchor="middle"
                          fill="#d1fae5"
                          fontSize={11 * invScale}
                          fontWeight="700"
                          pointerEvents="none"
                          style={{
                            paintOrder: 'stroke',
                            stroke: '#0f172a',
                            strokeWidth: `${4 * invScale}px`,
                          }}
                        >
                          {title}
                        </text>
                      )}
                    </g>
                  );
                })}

                <g
                  transform={`translate(${resizePt.x}, ${resizePt.y})`}
                  opacity={resizeActive ? 1 : 0.55}
                  onPointerDown={(e) => startEyeResizeDrag(side, e)}
                  onDoubleClick={(e) => {
                    e.stopPropagation();
                    onFocusPoint?.(resizePt, 3.4);
                  }}
                  onPointerEnter={() => setHoveredEyeResize(side)}
                  onPointerLeave={() =>
                    setHoveredEyeResize((curr) => (curr === side ? null : curr))
                  }
                  className={placingEyeStep === 'idle' ? 'cursor-ew-resize' : 'pointer-events-none'}
                >
                  <circle r={hitRadius(20)} fill="transparent" pointerEvents="all" />
                  <circle
                    r={(resizeActive ? 6.5 : 4.8) * invScale}
                    fill={hollowResize ? 'rgba(15, 23, 42, 0.12)' : '#f97316'}
                    stroke={hollowResize ? '#fb923c' : '#ffffff'}
                    strokeWidth={1.5 * invScale}
                    pointerEvents="none"
                  />
                  {resizeActive && (
                    <text
                      x={11 * invScale}
                      y={4 * invScale}
                      textAnchor="start"
                      fill="#ffedd5"
                      fontSize={11.5 * invScale}
                      fontWeight="700"
                      pointerEvents="none"
                      style={{
                        paintOrder: 'stroke',
                        stroke: '#0f172a',
                        strokeWidth: `${4 * invScale}px`,
                      }}
                    >
                      {(orbitR / 10).toFixed(1)}%
                    </text>
                  )}
                </g>

                <g
                  transform={`translate(${irisResizePt.x}, ${irisResizePt.y})`}
                  opacity={irisResizeActive ? 1 : 0.55}
                  onPointerDown={(e) => startIrisResizeDrag(side, e)}
                  onDoubleClick={(e) => {
                    e.stopPropagation();
                    onFocusPoint?.(irisResizePt, 3.4);
                  }}
                  onPointerEnter={() => setHoveredIrisResize(side)}
                  onPointerLeave={() =>
                    setHoveredIrisResize((curr) => (curr === side ? null : curr))
                  }
                  className={placingEyeStep === 'idle' ? 'cursor-ns-resize' : 'pointer-events-none'}
                >
                  <circle r={hitRadius(18)} fill="transparent" pointerEvents="all" />
                  <circle
                    r={(irisResizeActive ? 6.0 : 4.4) * invScale}
                    fill={hollowIrisResize ? 'rgba(15, 23, 42, 0.12)' : '#06b6d4'}
                    stroke={hollowIrisResize ? '#22d3ee' : '#ffffff'}
                    strokeWidth={1.5 * invScale}
                    pointerEvents="none"
                  />
                  {irisResizeActive && (
                    <text
                      x={0}
                      y={16 * invScale}
                      textAnchor="middle"
                      fill="#cffafe"
                      fontSize={11 * invScale}
                      fontWeight="700"
                      pointerEvents="none"
                      style={{
                        paintOrder: 'stroke',
                        stroke: '#0f172a',
                        strokeWidth: `${4 * invScale}px`,
                      }}
                    >
                      Iris {Math.round(irisScale * 100)}%
                    </text>
                  )}
                </g>
              </>
            )}

            {/* 3/4 Perspective Nose-Bridge Occlusion Guide and Draggable Handle (whenever occlusion enabled) */}
            {maskBez.hasOcclusion && maskBez.occTop && maskBez.occBot && maskBez.occCtrl && (
              <g>
                <path
                  d={`M ${maskBez.occTop.x.toFixed(1)} ${maskBez.occTop.y.toFixed(1)} Q ${maskBez.occCtrl.x.toFixed(1)} ${maskBez.occCtrl.y.toFixed(1)}, ${maskBez.occBot.x.toFixed(1)} ${maskBez.occBot.y.toFixed(1)}`}
                  fill="none"
                  stroke="#f43f5e"
                  strokeWidth={2.0 * invScale}
                  strokeDasharray={`${5 * invScale} ${3.5 * invScale}`}
                  pointerEvents="none"
                />
                {(() => {
                  const isNasal = (maskBez.occSide ?? 'inner') !== 'outer';
                  const cornerPt = isNasal ? maskBez.inner : maskBez.outer;
                  const occZoneD = `M ${maskBez.occTop.x.toFixed(1)} ${maskBez.occTop.y.toFixed(1)} L ${cornerPt.x.toFixed(1)} ${cornerPt.y.toFixed(1)} L ${maskBez.occBot.x.toFixed(1)} ${maskBez.occBot.y.toFixed(1)} Q ${maskBez.occCtrl.x.toFixed(1)} ${maskBez.occCtrl.y.toFixed(1)}, ${maskBez.occTop.x.toFixed(1)} ${maskBez.occTop.y.toFixed(1)} Z`;
                  return (
                    <path
                      d={occZoneD}
                      fill="rgba(244, 63, 94, 0.20)"
                      stroke="none"
                      pointerEvents="none"
                    />
                  );
                })()}
                {(() => {
                  const isDraggingThis =
                    draggingMaskHandle?.side === side &&
                    draggingMaskHandle?.handle === 'perspectiveOcclusion';
                  const isHoveredThis =
                    hoveredMaskHandle?.side === side &&
                    hoveredMaskHandle?.handle === 'perspectiveOcclusion';
                  const isActive = isDraggingThis || isHoveredThis;
                  return (
                    <g
                      transform={`translate(${maskBez.occCtrl.x}, ${maskBez.occCtrl.y})`}
                      onPointerDown={(e) => startMaskHandleDrag(side, 'perspectiveOcclusion', e)}
                      onDoubleClick={(e) => {
                        e.stopPropagation();
                        onFocusPoint?.(maskBez.occCtrl, 3.6);
                      }}
                      onPointerEnter={() =>
                        setHoveredMaskHandle({ side, handle: 'perspectiveOcclusion' })
                      }
                      onPointerLeave={() =>
                        setHoveredMaskHandle((curr) =>
                          curr?.side === side && curr?.handle === 'perspectiveOcclusion'
                            ? null
                            : curr
                        )
                      }
                      className={
                        placingEyeStep === 'idle'
                          ? 'cursor-grab active:cursor-grabbing'
                          : 'pointer-events-none'
                      }
                    >
                      <circle r={hitRadius(17)} fill="transparent" pointerEvents="all" />
                      <circle
                        r={(isActive ? 5.6 : 4.4) * invScale}
                        fill={isActive ? '#f43f5e' : '#e11d48'}
                        stroke="#ffffff"
                        strokeWidth={1.5 * invScale}
                        pointerEvents="none"
                      />
                      {isActive && (
                        <text
                          x={0}
                          y={-11 * invScale}
                          textAnchor="middle"
                          fill="#ffe4e6"
                          fontSize={11 * invScale}
                          fontWeight="700"
                          pointerEvents="none"
                          style={{
                            paintOrder: 'stroke',
                            stroke: '#0f172a',
                            strokeWidth: `${4 * invScale}px`,
                          }}
                        >
                          鼻梁遮挡 ({Math.round((eyeCfg.perspectiveOcclusion?.inset ?? 0.35) * 100)}%)
                        </text>
                      )}
                    </g>
                  );
                })()}
              </g>
            )}
          </g>
        );
      })}

      {/* Optional Eye Rig Blink/Brow Ellipses when Eye Rig toggle is active */}
      {eyeRigAnchors && (
        <>
          <g
            transform={`translate(${leftEllipse.centerX}, ${leftEllipse.centerY}) rotate(${(leftEllipse.angle * 180) / Math.PI})`}
            opacity={partOpacity(isLeftEyeTabActive, 0.14)}
          >
            <ellipse
              cx={0}
              cy={0}
              rx={leftEllipse.rx}
              ry={leftEllipse.ry}
              fill="none"
              stroke={leftEyeGroupActive ? 'rgba(125, 211, 252, 0.92)' : 'rgba(56, 189, 248, 0.65)'}
              strokeWidth={(leftEyeGroupActive ? 2.4 : 1.7) * invScale}
              strokeDasharray={`${5 * invScale} ${4 * invScale}`}
              pointerEvents="none"
            />
          </g>

          <g
            transform={`translate(${rightEllipse.centerX}, ${rightEllipse.centerY}) rotate(${(rightEllipse.angle * 180) / Math.PI})`}
            opacity={partOpacity(isRightEyeTabActive, 0.14)}
          >
            <ellipse
              cx={0}
              cy={0}
              rx={rightEllipse.rx}
              ry={rightEllipse.ry}
              fill="none"
              stroke={rightEyeGroupActive ? 'rgba(125, 211, 252, 0.92)' : 'rgba(56, 189, 248, 0.65)'}
              strokeWidth={(rightEyeGroupActive ? 2.4 : 1.7) * invScale}
              strokeDasharray={`${5 * invScale} ${4 * invScale}`}
              pointerEvents="none"
            />
          </g>
        </>
      )}

      {/* Fine Eye & Iris Contour Splines + Multi-Point Eyebrow Splines (and click-to-insert curves) */}
      {(eyeRigAnchors || showFineEyeNodes || showFineIrisNodes || showFineBrowNodes) && (
        <g>
          {/* Left & Right Fine Eye Aperture Contours */}
          {(
            [
              {
                side: 'left' as const,
                isNative: isLeftNative,
                activeTab: isLeftEyeTabActive,
                inner: full.leftEyeInner,
                outer: full.leftEyeOuter,
                top: full.leftEyeTop,
                bot: full.leftEyeBottom,
                uq1: full.leftUpperLidQ1,
                uq2: full.leftUpperLidQ2,
                lq1: full.leftLowerLidQ1,
                lq2: full.leftLowerLidQ2,
                uExtra: full.leftUpperLidExtra,
                lExtra: full.leftLowerLidExtra,
                hInner: full.leftHiddenLidInner,
                hLid: full.leftHiddenLid,
                hOuter: full.leftHiddenLidOuter,
                hExtra: full.leftHiddenLidExtra,
                irisT: full.leftIrisTop,
                irisB: full.leftIrisBottom,
                irisL: full.leftIrisLeft,
                irisR: full.leftIrisRight,
                irisActive: showFineIrisNodes,
                eyeActive: showFineEyeNodes || Boolean(landmarks.leftEyeContourActive),
              },
              {
                side: 'right' as const,
                isNative: isRightNative,
                activeTab: isRightEyeTabActive,
                inner: full.rightEyeInner,
                outer: full.rightEyeOuter,
                top: full.rightEyeTop,
                bot: full.rightEyeBottom,
                uq1: full.rightUpperLidQ1,
                uq2: full.rightUpperLidQ2,
                lq1: full.rightLowerLidQ1,
                lq2: full.rightLowerLidQ2,
                uExtra: full.rightUpperLidExtra,
                lExtra: full.rightLowerLidExtra,
                hInner: full.rightHiddenLidInner,
                hLid: full.rightHiddenLid,
                hOuter: full.rightHiddenLidOuter,
                hExtra: full.rightHiddenLidExtra,
                irisT: full.rightIrisTop,
                irisB: full.rightIrisBottom,
                irisL: full.rightIrisLeft,
                irisR: full.rightIrisRight,
                irisActive: showFineIrisNodes,
                eyeActive: showFineEyeNodes || Boolean(landmarks.rightEyeContourActive),
              },
            ] as const
          ).map((e) => {
            const dx = e.outer.x - e.inner.x;
            const dy = e.outer.y - e.inner.y;
            const span = Math.max(8, Math.hypot(dx, dy));
            const ux = dx / span;
            const uy = dy / span;
            const proj = (p: Point2D) => (p.x - e.inner.x) * ux + (p.y - e.inner.y) * uy;
            const upperPts = [e.uq1, e.top, e.uq2, ...e.uExtra].sort((a, b) => proj(a) - proj(b));
            const lowerPtsDesc = [e.lq1, e.bot, e.lq2, ...e.lExtra].sort((a, b) => proj(b) - proj(a));
            const closedPath = buildSmoothClosedPath([e.inner, ...upperPts, e.outer, ...lowerPtsDesc]);
            const hidPtsAsc = [e.hInner, e.hLid, e.hOuter, ...e.hExtra].sort((a, b) => proj(a) - proj(b));
            const hidPathD = buildSmoothOpenPath(hidPtsAsc);
            const ribbonPathD = buildSmoothClosedPath([e.inner, ...upperPts, e.outer, ...hidPtsAsc.slice().reverse()]);
            const irisCx = (e.irisL.x + e.irisR.x) * 0.5;
            const irisCy = (e.irisT.y + e.irisB.y) * 0.5;
            const irisRx = Math.max(3, Math.hypot(e.irisR.x - e.irisL.x, e.irisR.y - e.irisL.y) * 0.5);
            const irisRy = Math.max(3, Math.hypot(e.irisB.x - e.irisT.x, e.irisB.y - e.irisT.y) * 0.5);
            return (
              <g key={`fine-eye-${e.side}`} opacity={partOpacity(e.activeTab, 0.14) * eyeFadeMult}>
                {/* Hidden Eyelid Skin Band & Guideline (active in native-lid mode or when hidden lid anchors exist) */}
                {(e.isNative || showHiddenLidNodes) && (
                  <>
                    <path
                      d={ribbonPathD}
                      fill={isPartFaded ? 'transparent' : 'rgba(245, 158, 11, 0.09)'}
                      stroke="none"
                      pointerEvents="none"
                    />
                    <path
                      d={hidPathD}
                      fill="none"
                      stroke="#f59e0b"
                      strokeWidth={(insertHiddenLidPointMode ? 2.6 : 1.7) * invScale}
                      strokeDasharray={`${4 * invScale} ${3 * invScale}`}
                      pointerEvents="none"
                    />
                    {insertHiddenLidPointMode && (
                      <path
                        d={hidPathD}
                        fill="none"
                        stroke="transparent"
                        strokeWidth={18 * invScale}
                        pointerEvents={fadeEyes ? 'none' : 'stroke'}
                        className="cursor-crosshair"
                        onPointerDown={(ev) => {
                          if (!onInsertHiddenLidPoint) return;
                          ev.preventDefault();
                          ev.stopPropagation();
                          const pt = clampPoint(ev.clientX, ev.clientY);
                          if (!pt) return;
                          onInsertHiddenLidPoint(e.side, pt);
                        }}
                      />
                    )}
                  </>
                )}
                {e.eyeActive && closedPath && (
                  <>
                    <path
                      d={closedPath}
                      fill={isPartFaded ? 'transparent' : 'rgba(52, 211, 153, 0.08)'}
                      stroke="#34d399"
                      strokeWidth={(insertEyePointMode ? 2.6 : 1.9) * invScale}
                      pointerEvents="none"
                    />
                    {insertEyePointMode && (
                      <path
                        d={closedPath}
                        fill="none"
                        stroke="transparent"
                        strokeWidth={18 * invScale}
                        pointerEvents={fadeEyes ? 'none' : 'stroke'}
                        className="cursor-crosshair"
                        onPointerDown={(ev) => {
                          if (!onInsertEyePoint) return;
                          ev.preventDefault();
                          ev.stopPropagation();
                          const pt = clampPoint(ev.clientX, ev.clientY);
                          if (!pt) return;
                          const midY = (e.inner.y + e.outer.y) * 0.5;
                          onInsertEyePoint(e.side, pt.y <= midY ? 'upper' : 'lower', pt);
                        }}
                      />
                    )}
                  </>
                )}
                {!e.isNative && (eyeRigAnchors || e.irisActive) && (
                  <ellipse
                    cx={irisCx}
                    cy={irisCy}
                    rx={irisRx}
                    ry={irisRy}
                    fill="none"
                    stroke={e.irisActive ? 'rgba(6, 182, 212, 0.9)' : 'rgba(56, 189, 248, 0.65)'}
                    strokeWidth={(e.irisActive ? 1.8 : 1.3) * invScale}
                    strokeDasharray={e.irisActive ? `${3.5 * invScale} ${2.5 * invScale}` : undefined}
                    pointerEvents="none"
                  />
                )}
              </g>
            );
          })}

          {/* Left & Right Multi-Anchor Eyebrow Contours */}
          {(
            [
              {
                side: 'left' as const,
                eyePt: full.leftEye,
                browPt: full.leftBrow,
                bIn: full.leftBrowInner,
                bPk: full.leftBrowPeak,
                bTl: full.leftBrowTail,
                bExtra: full.leftBrowExtra,
              },
              {
                side: 'right' as const,
                eyePt: full.rightEye,
                browPt: full.rightBrow,
                bIn: full.rightBrowInner,
                bPk: full.rightBrowPeak,
                bTl: full.rightBrowTail,
                bExtra: full.rightBrowExtra,
              },
            ] as const
          ).map((b) => {
            const dx = b.bTl.x - b.bIn.x;
            const dy = b.bTl.y - b.bIn.y;
            const span = Math.max(6, Math.hypot(dx, dy));
            const ux = dx / span;
            const uy = dy / span;
            const proj = (p: Point2D) => (p.x - b.bIn.x) * ux + (p.y - b.bIn.y) * uy;
            const chain = [b.bIn, ...[b.bPk, ...b.bExtra].sort((p, q) => proj(p) - proj(q)), b.bTl];
            const browPathD = buildSmoothOpenPath(chain);
            return (
              <g
                key={`fine-brow-${b.side}`}
                opacity={partOpacity(isBrowsTabActive, 0.15) * eyeFadeMult}
                pointerEvents={fadeEyes ? 'none' : undefined}
              >
                <line
                  x1={b.eyePt.x}
                  y1={b.eyePt.y}
                  x2={b.browPt.x}
                  y2={b.browPt.y}
                  stroke="rgba(129, 140, 248, 0.55)"
                  strokeWidth={1.5 * invScale}
                  strokeDasharray={`${3 * invScale} ${4 * invScale}`}
                  pointerEvents="none"
                />
                <path
                  d={browPathD}
                  fill="none"
                  stroke={showFineBrowNodes ? 'rgba(165, 180, 252, 0.95)' : 'rgba(129, 140, 248, 0.88)'}
                  strokeWidth={(insertBrowPointMode ? 2.8 : 2.3) * invScale}
                  strokeLinecap="round"
                  pointerEvents="none"
                />
                {showFineBrowNodes && insertBrowPointMode && (
                  <path
                    d={browPathD}
                    fill="none"
                    stroke="transparent"
                    strokeWidth={18 * invScale}
                    pointerEvents={fadeEyes ? 'none' : 'stroke'}
                    className="cursor-crosshair"
                    onPointerDown={(ev) => {
                      if (!onInsertBrowPoint) return;
                      ev.preventDefault();
                      ev.stopPropagation();
                      const pt = clampPoint(ev.clientX, ev.clientY);
                      if (pt) onInsertBrowPoint(b.side, pt);
                    }}
                  />
                )}
              </g>
            );
          })}
        </g>
      )}

      {/* Individual Left & Right Eye rotation handles (when Eye Rig is active) */}
      {eyeRigAnchors && (
        <g>
          {(
            [
              {
                target: 'left' as const,
                center: { x: leftEllipse.centerX, y: leftEllipse.centerY },
                handlePt: leftEyeRotateHandlePt,
                label: 'Rotate L Eye',
              },
              {
                target: 'right' as const,
                center: { x: rightEllipse.centerX, y: rightEllipse.centerY },
                handlePt: rightEyeRotateHandlePt,
                label: 'Rotate R Eye',
              },
            ] as const
          ).map(({ target, center, handlePt, label }) => {
            const active = rotatingEye === target || hoveredEyeRotate === target;
            const sideActive = target === 'left' ? isLeftEyeTabActive : isRightEyeTabActive;
            return (
              <g key={target} opacity={partOpacity(sideActive, 0.14)}>
                <line
                  x1={center.x}
                  y1={center.y}
                  x2={handlePt.x}
                  y2={handlePt.y}
                  stroke={active ? 'rgba(103, 232, 249, 0.92)' : 'rgba(34, 211, 238, 0.45)'}
                  strokeWidth={1.5 * invScale}
                  strokeDasharray={`${3 * invScale} ${3 * invScale}`}
                  pointerEvents="none"
                />
                <g
                  transform={`translate(${handlePt.x}, ${handlePt.y})`}
                  onPointerDown={(e) => startEyeRotateDrag(target, e)}
                  onPointerEnter={() => setHoveredEyeRotate(target)}
                  onPointerLeave={() =>
                    setHoveredEyeRotate((curr) => (curr === target ? null : curr))
                  }
                  className="cursor-grab active:cursor-grabbing"
                >
                  <circle r={hitRadius(20)} fill="transparent" pointerEvents="all" />
                  <circle
                    r={(active ? 9.5 : 7.8) * invScale}
                    fill={
                      isPartFaded || rotatingEye === target
                        ? 'rgba(15, 23, 42, 0.14)'
                        : active
                          ? 'rgba(34, 211, 238, 0.95)'
                          : 'rgba(15, 23, 42, 0.8)'
                    }
                    stroke="#22d3ee"
                    strokeWidth={1.8 * invScale}
                    pointerEvents="none"
                  />
                  <path
                    d={`M ${-3.2 * invScale} ${-1.2 * invScale} A ${3.5 * invScale} ${3.5 * invScale} 0 1 1 ${-2.0 * invScale} ${2.8 * invScale}`}
                    fill="none"
                    stroke={!isPartFaded && active ? '#0f172a' : '#cffafe'}
                    strokeWidth={1.4 * invScale}
                    strokeLinecap="round"
                    pointerEvents="none"
                  />
                  <polygon
                    points={`${-4.0 * invScale},${-2.8 * invScale} ${-1.3 * invScale},${-2.1 * invScale} ${-3.5 * invScale},${0.2 * invScale}`}
                    fill={!isPartFaded && active ? '#0f172a' : '#cffafe'}
                    pointerEvents="none"
                  />
                  {hoveredEyeRotate === target && rotatingEye !== target && (
                    <text
                      y={22 * invScale}
                      textAnchor="middle"
                      fill="#cffafe"
                      fontSize={13 * invScale}
                      fontWeight="600"
                      pointerEvents="none"
                      style={{
                        paintOrder: 'stroke',
                        stroke: '#0f172a',
                        strokeWidth: `${4 * invScale}px`,
                      }}
                    >
                      {label}
                    </text>
                  )}
                </g>
              </g>
            );
          })}
        </g>
      )}

      {/* Lip wireframe / contour guide (draggable as a whole mouth group) */}
      <g opacity={partOpacity(isMouthTabActive, 0.14) * mouthFadeMult} pointerEvents={fadeMouth ? 'none' : undefined}>
        {detailedLipAnchors ? (
          <>
            {/* Interior lip region fill for dragging whole mouth group */}
            <path
              d={lipRingPath}
              fill={
                isPartFaded
                  ? mouthGroupActive
                    ? 'rgba(52, 211, 153, 0.04)'
                    : 'transparent'
                  : mouthGroupActive
                    ? 'rgba(52, 211, 153, 0.28)'
                    : 'rgba(52, 211, 153, 0.14)'
              }
              stroke="transparent"
              strokeWidth={0}
              pointerEvents="none"
            />
            {/* Upper lip outer contour line (vermilion border / cupid's bow) */}
            <path
              d={upperLipCurvePath}
              fill="none"
              stroke={
                insertLipPointMode
                  ? 'rgba(56, 189, 248, 0.98)'
                  : hasCoincidentLipPairs
                    ? 'rgba(251, 191, 36, 0.92)'
                    : mouthGroupActive
                      ? 'rgba(45, 212, 191, 0.98)'
                      : 'rgba(94, 234, 212, 0.9)'
              }
              strokeWidth={(insertLipPointMode ? 3.0 : mouthGroupActive ? 2.6 : 2.0) * invScale}
              strokeDasharray={insertLipPointMode ? `${6 * invScale} ${4 * invScale}` : undefined}
              pointerEvents="none"
            />
            {/* Lower lip outer contour line */}
            <path
              d={lowerLipCurvePath}
              fill="none"
              stroke={
                insertLipPointMode
                  ? 'rgba(244, 114, 182, 0.98)'
                  : hasCoincidentLipPairs
                    ? 'rgba(251, 191, 36, 0.92)'
                    : mouthGroupActive
                      ? 'rgba(244, 114, 182, 0.98)'
                      : 'rgba(251, 113, 133, 0.9)'
              }
              strokeWidth={(insertLipPointMode ? 3.0 : mouthGroupActive ? 2.6 : 2.0) * invScale}
              strokeDasharray={insertLipPointMode ? `${6 * invScale} ${4 * invScale}` : undefined}
              pointerEvents="none"
            />
            {/* Wide transparent hit path for moving mouth or clicking line to add anchors */}
            <path
              d={lipRingPath}
              fill={insertLipPointMode ? 'none' : 'transparent'}
              stroke="transparent"
              strokeWidth={20 * invScale}
              pointerEvents="all"
              onPointerDown={(e) => {
                if (insertLipPointMode && onInsertLipPoint) {
                  e.preventDefault();
                  e.stopPropagation();
                  const pt = clampPoint(e.clientX, e.clientY);
                  if (pt) onInsertLipPoint(pt);
                  return;
                }
                handleMouthGroupPointerDown(e);
              }}
              onDoubleClick={(e) => {
                if (insertLipPointMode) return;
                e.stopPropagation();
                onFocusPoint?.({ x: mouthCenterX, y: mouthCenterY }, 3.0);
              }}
              onPointerEnter={() => setHoveredMouthGroup(true)}
              onPointerLeave={() => setHoveredMouthGroup(false)}
              className={insertLipPointMode ? 'cursor-crosshair' : 'cursor-move'}
            />
            {insertLipPointMode && (
              <g pointerEvents="none">
                <rect
                  x={mouthCenterX - 68 * invScale}
                  y={Math.min(full.upperLip.y, full.mouthLeft.y) - 26 * invScale}
                  width={136 * invScale}
                  height={18 * invScale}
                  rx={4 * invScale}
                  fill="rgba(15, 23, 42, 0.88)"
                  stroke="rgba(56, 189, 248, 0.85)"
                  strokeWidth={1 * invScale}
                />
                <text
                  x={mouthCenterX}
                  y={Math.min(full.upperLip.y, full.mouthLeft.y) - 14 * invScale}
                  fill="#38bdf8"
                  fontSize={10 * invScale}
                  fontWeight="bold"
                  textAnchor="middle"
                  dominantBaseline="middle"
                >
                  点击外沿线插入新锚点
                </text>
              </g>
            )}
          </>
        ) : (
          <polygon
            points={`${full.mouthLeft.x},${full.mouthLeft.y} ${full.upperLip.x},${full.upperLip.y} ${full.mouthRight.x},${full.mouthRight.y} ${full.lowerLip.x},${full.lowerLip.y}`}
            fill={
              isPartFaded
                ? mouthGroupActive
                  ? 'rgba(52, 211, 153, 0.04)'
                  : 'transparent'
                : mouthGroupActive
                  ? 'rgba(52, 211, 153, 0.28)'
                  : 'rgba(52, 211, 153, 0.14)'
            }
            stroke={mouthGroupActive ? 'rgba(110, 231, 183, 0.98)' : 'rgba(255, 255, 255, 0.8)'}
            strokeWidth={(mouthGroupActive ? 3.2 : 2.5) * invScale}
            strokeDasharray={`${8 * invScale} ${6 * invScale}`}
            pointerEvents="all"
            onPointerDown={handleMouthGroupPointerDown}
            onDoubleClick={(e) => {
              e.stopPropagation();
              onFocusPoint?.({ x: mouthCenterX, y: mouthCenterY }, 3.0);
            }}
            onPointerEnter={() => setHoveredMouthGroup(true)}
            onPointerLeave={() => setHoveredMouthGroup(false)}
            className="cursor-move"
          />
        )}

        {/* Subtle whole-mouth center move crosshair */}
        <g
          transform={`translate(${mouthCenterX}, ${mouthCenterY})`}
          pointerEvents="none"
          opacity={mouthGroupActive || rotatingMouth ? 0.95 : 0.65}
        >
          <line
            x1={-7 * invScale}
            y1={0}
            x2={7 * invScale}
            y2={0}
            stroke="#6ee7b7"
            strokeWidth={1.8 * invScale}
          />
          <line
            x1={0}
            y1={-7 * invScale}
            x2={0}
            y2={7 * invScale}
            stroke="#6ee7b7"
            strokeWidth={1.8 * invScale}
          />
        </g>

        {/* Whole-mouth rotation stem & handle */}
        {(!activeOrganTab || activeOrganTab === 'all' || activeOrganTab === 'mouth') && (
          <>
            <line
              x1={full.mouthRight.x}
              y1={full.mouthRight.y}
              x2={mouthRotateHandlePt.x}
              y2={mouthRotateHandlePt.y}
              stroke={
                rotatingMouth || hoveredMouthRotate
                  ? 'rgba(110, 231, 183, 0.95)'
                  : 'rgba(52, 211, 153, 0.58)'
              }
              strokeWidth={1.8 * invScale}
              strokeDasharray={`${3 * invScale} ${3 * invScale}`}
              pointerEvents="none"
            />
            <g
              transform={`translate(${mouthRotateHandlePt.x}, ${mouthRotateHandlePt.y})`}
              onPointerDown={startMouthRotateDrag}
              onPointerEnter={() => setHoveredMouthRotate(true)}
              onPointerLeave={() => setHoveredMouthRotate(false)}
              className="cursor-grab active:cursor-grabbing"
            >
              <circle r={hitRadius(24)} fill="transparent" pointerEvents="all" />
              <circle
                r={(rotatingMouth || hoveredMouthRotate ? 11 : 9) * invScale}
                fill={
                  isPartFaded || rotatingMouth
                    ? 'rgba(15, 23, 42, 0.14)'
                    : rotatingMouth || hoveredMouthRotate
                      ? 'rgba(52, 211, 153, 0.95)'
                      : 'rgba(15, 23, 42, 0.82)'
                }
                stroke="#34d399"
                strokeWidth={2.0 * invScale}
                pointerEvents="none"
              />
              <path
                d={`M ${-3.8 * invScale} ${-1.5 * invScale} A ${4.2 * invScale} ${4.2 * invScale} 0 1 1 ${-2.4 * invScale} ${3.4 * invScale}`}
                fill="none"
                stroke={!isPartFaded && (rotatingMouth || hoveredMouthRotate) ? '#0f172a' : '#d1fae5'}
                strokeWidth={1.6 * invScale}
                strokeLinecap="round"
                pointerEvents="none"
              />
              <polygon
                points={`${-4.8 * invScale},${-3.4 * invScale} ${-1.6 * invScale},${-2.6 * invScale} ${-4.2 * invScale},${0.1 * invScale}`}
                fill={!isPartFaded && (rotatingMouth || hoveredMouthRotate) ? '#0f172a' : '#d1fae5'}
                pointerEvents="none"
              />
              {hoveredMouthRotate && !rotatingMouth && (
                <text
                  y={-15 * invScale}
                  textAnchor="middle"
                  fill="#d1fae5"
                  fontSize={14 * invScale}
                  fontWeight="600"
                  pointerEvents="none"
                  style={{
                    paintOrder: 'stroke',
                    stroke: '#0f172a',
                    strokeWidth: `${4 * invScale}px`,
                  }}
                >
                  Rotate Mouth
                </text>
              )}
            </g>
          </>
        )}
      </g>

      {/* Midline jaw & throat axis guide */}
      <line
        x1={full.lowerLip.x}
        y1={full.lowerLip.y}
        x2={full.chinBottom.x}
        y2={full.chinBottom.y}
        stroke="rgba(167, 139, 250, 0.85)"
        strokeWidth={2.2 * invScale}
        strokeDasharray={`${6 * invScale} ${6 * invScale}`}
        opacity={partOpacity(isChinTabActive, 0.15) * mouthFadeMult}
        pointerEvents="none"
      />
      {(isChinTabActive || selectedAnchorKey === 'throat') &&
        (() => {
          const throatCfg = getThroatConfig(landmarks);
          const jawDropEst = Math.max(24, full.chinBottom.y - full.lowerLip.y);
          const rx = Math.max(20, jawDropEst * 0.44 * throatCfg.radiusScale);
          const ry = Math.max(26, jawDropEst * 0.62 * throatCfg.radiusScale);
          const showZone = isChinTabActive || selectedAnchorKey === 'throat';
          return (
            <g pointerEvents="none" opacity={partOpacity(showZone, 0.14)}>
              <line
                x1={full.chinBottom.x}
                y1={full.chinBottom.y}
                x2={full.throat.x}
                y2={full.throat.y}
                stroke={throatCfg.enabled ? 'rgba(45, 212, 191, 0.82)' : 'rgba(148, 163, 184, 0.45)'}
                strokeWidth={2.0 * invScale}
                strokeDasharray={`${5 * invScale} ${5 * invScale}`}
              />
              {showZone && (
                <ellipse
                  cx={full.throat.x}
                  cy={full.throat.y}
                  rx={rx}
                  ry={ry}
                  fill={throatCfg.enabled ? 'rgba(45, 212, 191, 0.08)' : 'rgba(148, 163, 184, 0.04)'}
                  stroke={throatCfg.enabled ? 'rgba(45, 212, 191, 0.65)' : 'rgba(148, 163, 184, 0.35)'}
                  strokeWidth={1.6 * invScale}
                  strokeDasharray={`${4 * invScale} ${4 * invScale}`}
                />
              )}
            </g>
          );
        })()}

      {/* Optional side-angle mouth perspective jaw-trajectory & yaw indicator */}
      {landmarks.mouthPerspective?.enabled &&
        (!activeOrganTab ||
          activeOrganTab === 'all' ||
          activeOrganTab === 'mouth' ||
          activeOrganTab === 'chin') &&
        (() => {
          const persp = landmarks.mouthPerspective!;
          const yawDeg = Math.max(-90, Math.min(90, persp.yawDeg ?? 0));
          const pitchDeg = Math.max(-35, Math.min(35, persp.pitchDeg ?? 0));
          const jawFollow = Math.max(0, Math.min(1, persp.jawFollowChin ?? 0.85));
          const cosA = mouthAxisDx / mouthAxisLen;
          const sinA = mouthAxisDy / mouthAxisLen;
          const toLocalU = (px: number, py: number) =>
            (px - mouthCenterX) * cosA + (py - mouthCenterY) * sinA;
          const toLocalV = (px: number, py: number) =>
            -(px - mouthCenterX) * sinA + (py - mouthCenterY) * cosA;
          const chinU = toLocalU(full.chinBottom.x, full.chinBottom.y);
          const chinV = toLocalV(full.chinBottom.x, full.chinBottom.y);
          const ulU = toLocalU(full.upperLip.x, full.upperLip.y);
          const llU = toLocalU(full.lowerLip.x, full.lowerLip.y);
          const llV = toLocalV(full.lowerLip.x, full.lowerLip.y);
          const chinDrop = Math.max(16, chinV - llV);
          const rawSlope = Math.max(-0.72, Math.min(0.72, (chinU - 0.5 * (ulU + llU)) / chinDrop));
          const sinYaw = Math.sin((yawDeg * Math.PI) / 180);
          const absSinYaw = Math.abs(sinYaw);
          const jawShearSlope = Math.max(
            -0.78,
            Math.min(0.78, rawSlope * jawFollow - sinYaw * 0.14 * (1 - jawFollow * 0.35) * absSinYaw)
          );
          const vecLenV = Math.max(24, Math.min(72, chinDrop * 0.65));
          const vecU = jawShearSlope * vecLenV;
          const vecV = vecLenV;
          const tipX = mouthCenterX + vecU * cosA - vecV * sinA;
          const tipY = mouthCenterY + vecU * sinA + vecV * cosA;
          const tipMag = Math.max(1, Math.hypot(tipX - mouthCenterX, tipY - mouthCenterY));
          const dirX = (tipX - mouthCenterX) / tipMag;
          const dirY = (tipY - mouthCenterY) / tipMag;
          const perpX = -dirY;
          const perpY = dirX;
          const headSize = 7.5 * invScale;
          const arrowP1x = tipX - dirX * headSize + perpX * (headSize * 0.58);
          const arrowP1y = tipY - dirY * headSize + perpY * (headSize * 0.58);
          const arrowP2x = tipX - dirX * headSize - perpX * (headSize * 0.58);
          const arrowP2y = tipY - dirY * headSize - perpY * (headSize * 0.58);
          const label = `透视 ${yawDeg > 0 ? '+' : ''}${Math.round(yawDeg)}°${
            Math.abs(pitchDeg) >= 2 ? ` / ${pitchDeg > 0 ? '+' : ''}${Math.round(pitchDeg)}°` : ''
          }`;

          return (
            <g pointerEvents="none" opacity={partOpacity(isMouthTabActive || activeOrganTab === 'chin', 0.15) * mouthFadeMult}>
              <line
                x1={mouthCenterX}
                y1={mouthCenterY}
                x2={tipX}
                y2={tipY}
                stroke="rgba(34, 211, 238, 0.92)"
                strokeWidth={2.4 * invScale}
              />
              <polygon
                points={`${tipX},${tipY} ${arrowP1x},${arrowP1y} ${arrowP2x},${arrowP2y}`}
                fill="rgba(34, 211, 238, 0.95)"
              />
              {!isPartFaded && (
                <text
                  x={tipX + dirX * (10 * invScale)}
                  y={tipY + dirY * (10 * invScale) + 4 * invScale}
                  textAnchor="middle"
                  fill="#67e8f9"
                  fontSize={12.5 * invScale}
                  fontWeight="700"
                  style={{
                    paintOrder: 'stroke',
                    stroke: '#0f172a',
                    strokeWidth: `${3.5 * invScale}px`,
                  }}
                >
                  {label}
                </text>
              )}
            </g>
          );
        })()}

      {/* Face Contour Rigid Boundary Spline & Interactive Perimeter */}
      {(isFaceTabActive || Boolean(landmarks.faceContourActive) || full.faceExtra.length > 0) &&
        (() => {
          const orderedFace = getFaceContourOrderedPoints(full);
          const facePts = orderedFace.map((item) => item.pt);
          const faceRingPath = buildSmoothClosedPath(facePts);
          if (!faceRingPath) return null;
          const faceGroupActive = draggingFaceGroup || hoveredFaceGroup;
          const faceMidY = (full.faceTop.y + full.chinBottom.y) * 0.5;
          const faceMidX = (full.faceCheekLeft.x + full.faceCheekRight.x) * 0.5;
          const faceInteractive = activeOrganTab === 'face';
          return (
            <g opacity={partOpacity(isFaceTabActive, 0.22)}>
              <path
                d={faceRingPath}
                fill={
                  faceInteractive && !insertFacePointMode
                    ? faceGroupActive
                      ? 'rgba(56, 189, 248, 0.12)'
                      : 'rgba(56, 189, 248, 0.04)'
                    : 'none'
                }
                stroke={
                  insertFacePointMode || faceGroupActive
                    ? 'rgba(56, 189, 248, 0.96)'
                    : 'rgba(56, 189, 248, 0.82)'
                }
                strokeWidth={(insertFacePointMode ? 3.2 : faceGroupActive ? 2.8 : 2.2) * invScale}
                strokeDasharray={insertFacePointMode ? `${7 * invScale} ${4 * invScale}` : `${6 * invScale} ${4 * invScale}`}
                pointerEvents="none"
              />
              {faceInteractive && (
                <path
                  d={faceRingPath}
                  fill={insertFacePointMode ? 'none' : 'transparent'}
                  stroke="transparent"
                  strokeWidth={22 * invScale}
                  pointerEvents="all"
                  onPointerDown={(e) => {
                    if (insertFacePointMode && onInsertFacePoint) {
                      e.preventDefault();
                      e.stopPropagation();
                      const pt = clampPoint(e.clientX, e.clientY);
                      if (pt) onInsertFacePoint(pt);
                      return;
                    }
                    handleFaceGroupPointerDown(e);
                  }}
                  onDoubleClick={(e) => {
                    if (insertFacePointMode) return;
                    e.stopPropagation();
                    onFocusPoint?.({ x: faceMidX, y: faceMidY }, 1.9);
                  }}
                  onPointerEnter={() => setHoveredFaceGroup(true)}
                  onPointerLeave={() => setHoveredFaceGroup(false)}
                  className={insertFacePointMode ? 'cursor-crosshair' : 'cursor-move'}
                />
              )}
              {faceInteractive && insertFacePointMode && (
                <g pointerEvents="none">
                  <rect
                    x={full.faceTop.x - 76 * invScale}
                    y={Math.max(18, full.faceTop.y - 30 * invScale)}
                    width={152 * invScale}
                    height={19 * invScale}
                    rx={4 * invScale}
                    fill="rgba(15, 23, 42, 0.9)"
                    stroke="rgba(56, 189, 248, 0.9)"
                    strokeWidth={1 * invScale}
                  />
                  <text
                    x={full.faceTop.x}
                    y={Math.max(27.5, full.faceTop.y - 20.5 * invScale)}
                    fill="#38bdf8"
                    fontSize={10 * invScale}
                    fontWeight="bold"
                    textAnchor="middle"
                    dominantBaseline="middle"
                  >
                    点击脸廓虚线插入新锚点
                  </text>
                </g>
              )}
            </g>
          );
        })()}

      {/* Hair Crown & Bang Contour Splines */}
      {(isHairTabActive || Boolean(landmarks.hairContourActive) || full.hairExtra.length > 0) && (
        <g pointerEvents="none" opacity={partOpacity(isHairTabActive, 0.14)}>
          <path
            d={buildSmoothOpenPath([
              full.hairTipLeft,
              full.hairLeft,
              full.hairTop,
              full.hairRight,
              full.hairTipRight,
            ])}
            fill="none"
            stroke="rgba(244, 114, 182, 0.78)"
            strokeWidth={2.2 * invScale}
            strokeDasharray={`${6 * invScale} ${4 * invScale}`}
          />
          <path
            d={buildSmoothOpenPath([full.hairBangLeft, full.hairBangCenter, full.hairBangRight])}
            fill="none"
            stroke="rgba(251, 113, 133, 0.75)"
            strokeWidth={1.9 * invScale}
            strokeDasharray={`${4 * invScale} ${3 * invScale}`}
          />
        </g>
      )}

      {/* A–B Two-Point Batch Insertion Guide Line */}
      {selectedAnchorKey &&
        secondaryAnchorKey &&
        (() => {
          const ptA = resolveContourPointByKey(full, selectedAnchorKey);
          const ptB = resolveContourPointByKey(full, secondaryAnchorKey);
          if (!ptA || !ptB) return null;
          return (
            <line
              x1={ptA.x}
              y1={ptA.y}
              x2={ptB.x}
              y2={ptB.y}
              stroke="#fbbf24"
              strokeWidth={2.4 * invScale}
              strokeDasharray={`${6 * invScale} ${4 * invScale}`}
              pointerEvents="none"
            />
          );
        })()}

      {/* Alignment crosshair through the anchor being dragged (visible
          outside the fingertip on touch devices) */}
      {draggingKey &&
        (() => {
          const dragPt = resolveContourPointByKey(full, draggingKey);
          if (!dragPt) return null;
          return (
            <g pointerEvents="none" opacity={0.55}>
              <line
                x1={0}
                y1={dragPt.y}
                x2={1000}
                y2={dragPt.y}
                stroke="#38bdf8"
                strokeWidth={1.2 * invScale}
                strokeDasharray={`${7 * invScale} ${6 * invScale}`}
              />
              <line
                x1={dragPt.x}
                y1={0}
                x2={dragPt.x}
                y2={1000}
                stroke="#38bdf8"
                strokeWidth={1.2 * invScale}
                strokeDasharray={`${7 * invScale} ${6 * invScale}`}
              />
            </g>
          );
        })()}

      {/* Primary face anchors + Extra lip/eye/brow/hair anchors (selected anchor rendered LAST on top) */}
      {(() => {
        const primaryNodes: Array<{ key: string; isSelected: boolean; node: ReactNode }> = [];
        visibleAnchors.forEach(({ key, label, color, sub, organ }) => {
          if (coincidentSummary.hiddenCoincidentLowerKeys.has(key)) {
            return;
          }
          const pt = (full as Record<string, unknown>)[key] as Point2D;
          if (!pt) return;
          const isEyeCenter = key === 'leftEye' || key === 'rightEye';
          const isActive = draggingKey === key;
          const isHovered = hoveredKey === key;
          const isSelected = selectedAnchorKey === key;
          const isSecondary = secondaryAnchorKey === key;
          const isCandidateB = Boolean(pickingSecondaryMode && compatibleSecondaryKeys?.has(key));
          const isOrganMatch =
            !activeOrganTab ||
            activeOrganTab === 'all' ||
            (activeOrganTab === 'mouth' && (organ === 'mouth' || key === 'chinBottom')) ||
            (activeOrganTab === 'chin' && (key === 'chinBottom' || key === 'throat' || organ === 'chin')) ||
            (activeOrganTab === 'face' && (organ === 'face' || organ === 'chin')) ||
            (activeOrganTab === 'eyebrows' && organ === 'eyebrows') ||
            (activeOrganTab === 'eyes' && organ === 'eyes') ||
            (activeOrganTab === 'hair' && organ === 'hair') ||
            (activeOrganTab === 'glasses' && false) ||
            (activeOrganTab === 'body' && false);
          const isSideMatch =
            key.startsWith('leftEye')
              ? isLeftEyeTabActive
              : key.startsWith('rightEye')
                ? isRightEyeTabActive
                : isOrganMatch;

          const isEyeAnchor =
            organ === 'eyes' ||
            key === 'leftEye' ||
            key === 'rightEye' ||
            key.startsWith('leftHiddenLid') ||
            key.startsWith('rightHiddenLid');
          const isAnyEyeSelected = Boolean(
            selectedAnchorKey &&
              (selectedAnchorKey === 'leftEye' ||
                selectedAnchorKey === 'rightEye' ||
                selectedAnchorKey.startsWith('leftEye') ||
                selectedAnchorKey.startsWith('rightEye') ||
                selectedAnchorKey.startsWith('leftUpperLid') ||
                selectedAnchorKey.startsWith('leftLowerLid') ||
                selectedAnchorKey.startsWith('leftHiddenLid') ||
                selectedAnchorKey.startsWith('rightUpperLid') ||
                selectedAnchorKey.startsWith('rightLowerLid') ||
                selectedAnchorKey.startsWith('rightHiddenLid') ||
                selectedAnchorKey.startsWith('leftIris') ||
                selectedAnchorKey.startsWith('rightIris'))
          );

          const inactiveAnchorOp = Math.min(0.16, clampedPartOpacity * 0.45);
          const isFadedOrgan =
            (fadeEyes && (organ === 'eyes' || organ === 'eyebrows')) ||
            (fadeMouth && (organ === 'mouth' || organ === 'chin'));
          const nodeOpacity = isFadedOrgan
            ? 0.05
            : isHovered || isActive || isSelected || isSecondary || isCandidateB
              ? 1
              : isEyeAnchor
                ? isAnyEyeSelected
                  ? Math.min(0.12, clampedPartOpacity * 0.25)
                  : Math.min(0.38, clampedPartOpacity)
                : isSideMatch
                  ? clampedPartOpacity
                  : inactiveAnchorOp;
          const hollowNode = isPartFaded || isActive;
          const baseOuter = isEyeAnchor
            ? isEyeCenter
              ? 4.0
              : 3.4
            : sub
              ? 9.5
              : 14.5;
          const outerR = (isEyeAnchor
            ? isActive || isSelected || isSecondary
              ? baseOuter + 1.4
              : isHovered
                ? baseOuter + 0.8
                : baseOuter
            : isActive || isSelected || isSecondary
              ? baseOuter + 4.5
              : isHovered
                ? baseOuter + 2
                : baseOuter) * invScale;
          const innerR = (isEyeAnchor
            ? isSelected
              ? 1.7
              : 1.2
            : hollowNode
              ? 1.8
              : sub
                ? 2.8
                : 4) * invScale;
          const strokeW = (isEyeAnchor
            ? isSelected
              ? 1.5
              : 1.1
            : hollowNode
              ? 2.1
              : sub
                ? 2.4
                : 3.4) * invScale;
          const fontSize = (sub ? 14 : 19) * invScale;
          const labelOffset = (
            key === 'throat'
              ? 25
              : sub && (key.startsWith('lower') || key.endsWith('Outer'))
                ? 22
                : isEyeCenter
                  ? -13
                  : -17
          ) * invScale;
          const showLabel = isEyeAnchor
            ? isHovered || isActive || isSecondary || isSelected
            : isHovered ||
              isActive ||
              isSecondary ||
              (!isPartFaded && (isSelected || (isSideMatch && (!sub || zoom >= 1.35))));

          primaryNodes.push({
            key,
            isSelected,
            node: (
              <g
                key={key}
                data-vf-anchor=""
                data-vf-kind="key"
                data-vf-key={key}
                data-vf-x={pt.x}
                data-vf-y={pt.y}
                data-vf-disabled={isFadedOrgan ? '1' : undefined}
                transform={`translate(${pt.x}, ${pt.y})`}
                opacity={nodeOpacity}
                pointerEvents={isFadedOrgan ? 'none' : undefined}
                onPointerDown={(e) => handlePointerDown(key, e)}
                onDoubleClick={(e) => {
                  e.stopPropagation();
                  onSelectAnchorKey?.(key);
                  onFocusPoint?.(pt, 3.2);
                }}
                onPointerEnter={() => setHoveredKey(key)}
                onPointerLeave={() => setHoveredKey((curr) => (curr === key ? null : curr))}
                className="cursor-grab active:cursor-grabbing"
              >
                <circle r={hitRadius(isEyeAnchor ? 17 : sub ? 24 : 30)} fill="transparent" pointerEvents="all" />
                <title>{`${label} · X:${Math.round(pt.x)} Y:${Math.round(pt.y)}（拖拽移动，双击聚焦，方向键微调）`}</title>
                {isHovered && !isSelected && !isSecondary && (
                  <circle
                    r={outerR + (isEyeAnchor ? 3.5 : 5) * invScale}
                    fill="none"
                    stroke="rgba(255,255,255,0.75)"
                    strokeWidth={1.6 * invScale}
                    pointerEvents="none"
                  />
                )}
                {isCandidateB && !isSelected && !isSecondary && !isEyeAnchor && (
                  <circle
                    r={outerR + 5.5 * invScale}
                    fill="none"
                    stroke="#34d399"
                    strokeWidth={2.2 * invScale}
                    strokeDasharray={`${3.5 * invScale} ${2.5 * invScale}`}
                    pointerEvents="none"
                  />
                )}
                {isSecondary && !isEyeAnchor && (
                  <circle
                    r={outerR + 7 * invScale}
                    fill="none"
                    stroke="#fbbf24"
                    strokeWidth={2.6 * invScale}
                    strokeDasharray={`${4 * invScale} ${3 * invScale}`}
                    pointerEvents="none"
                  />
                )}
                {isSelected && (
                  <circle
                    r={outerR + (isEyeAnchor ? 4 : 7) * invScale}
                    fill="none"
                    stroke="#38bdf8"
                    strokeWidth={(isEyeAnchor ? 1.8 : 2.6) * invScale}
                    strokeDasharray={`${5 * invScale} ${4 * invScale}`}
                    pointerEvents="none"
                  />
                )}
                <circle
                  r={outerR}
                  fill={
                    hollowNode
                      ? 'rgba(15, 23, 42, 0.10)'
                      : isSelected
                        ? '#38bdf8'
                        : isSecondary
                          ? '#d97706'
                          : isEyeCenter
                            ? 'rgba(168, 85, 247, 0.85)'
                            : 'rgba(15, 23, 42, 0.74)'
                  }
                  stroke={
                    isSelected
                      ? '#ffffff'
                      : isSecondary
                        ? '#fbbf24'
                        : isCandidateB
                          ? '#34d399'
                          : isEyeCenter
                            ? hollowNode
                              ? '#c084fc'
                              : '#ffffff'
                            : color
                  }
                  strokeWidth={isSelected || isSecondary ? (isEyeAnchor ? strokeW : strokeW + 1.2 * invScale) : strokeW}
                  pointerEvents="none"
                />
                <circle
                  r={innerR}
                  fill={isSelected ? '#ffffff' : isSecondary ? '#fde68a' : isEyeCenter ? '#e9d5ff' : color}
                  pointerEvents="none"
                />
                {showLabel && (
                  <text
                    y={isActive ? -(outerR + 20 * invScale) : labelOffset}
                    textAnchor="middle"
                    fill={isSelected ? '#38bdf8' : isSecondary ? '#fde68a' : '#ffffff'}
                    fontSize={isEyeAnchor ? 11.5 * invScale : fontSize}
                    fontWeight={isSelected || isSecondary ? '700' : '600'}
                    pointerEvents="none"
                    style={{
                      paintOrder: 'stroke',
                      stroke: '#0f172a',
                      strokeWidth: `${4 * invScale}px`,
                    }}
                  >
                    {isSecondary ? `${label} [B]` : isSelected && secondaryAnchorKey ? `${label} [A]` : label}
                  </text>
                )}
                {(isSelected || isActive) && (!isPartFaded || isHovered || isActive) && (
                  <g pointerEvents="none">
                    <rect
                      x={-34 * invScale}
                      y={
                        isActive
                          ? -(outerR + 38 * invScale)
                          : labelOffset - (labelOffset < 0 ? 17 : -7) * invScale
                      }
                      width={68 * invScale}
                      height={14 * invScale}
                      rx={3 * invScale}
                      fill="rgba(14, 165, 233, 0.95)"
                    />
                    <text
                      y={
                        isActive
                          ? -(outerR + 27.5 * invScale)
                          : labelOffset - (labelOffset < 0 ? 6.5 : -17.5) * invScale
                      }
                      textAnchor="middle"
                      fill="#ffffff"
                      fontSize={9.5 * invScale}
                      fontWeight="700"
                    >
                      X:{Math.round(pt.x)} Y:{Math.round(pt.y)}
                    </text>
                  </g>
                )}
              </g>
            ),
          });
        });

        const lipExtraNodes: Array<{ key: string; isSelected: boolean; node: ReactNode }> = [];
        if (detailedLipAnchors) {
          (['upper', 'lower'] as const).forEach((side) => {
            const pts = side === 'upper' ? full.upperLipExtra : full.lowerLipExtra;
            pts.forEach((pt, index) => {
              const keyStr = formatLipAnchorKeyString({ kind: 'extra', side, index });
              if (coincidentSummary.hiddenCoincidentLowerKeys.has(keyStr)) return;
              const isActive = draggingKey === keyStr;
              const isHovered = hoveredKey === keyStr;
              const isSelected = selectedAnchorKey === keyStr;
              const isSecondary = secondaryAnchorKey === keyStr;
              const isCandidateB = Boolean(pickingSecondaryMode && compatibleSecondaryKeys?.has(keyStr));
              const inactiveAnchorOp = Math.min(0.16, clampedPartOpacity * 0.45);
              const nodeOpacity = fadeMouth
                ? 0.05
                : isHovered || isActive || isSelected || isSecondary || isCandidateB
                  ? Math.max(0.85, clampedPartOpacity)
                  : isMouthTabActive
                    ? clampedPartOpacity
                    : inactiveAnchorOp;
              const hollowNode = isPartFaded || isActive;
              const baseOuter = 8.5;
              const outerR = (isActive || isSelected || isSecondary ? baseOuter + 4 : isHovered ? baseOuter + 2 : baseOuter) * invScale;
              const innerR = (hollowNode ? 1.8 : 2.6) * invScale;
              const strokeW = (hollowNode ? 2.0 : 2.3) * invScale;
              const baseColor = side === 'upper' ? '#2dd4bf' : '#f472b6';
              const labelOffset = (side === 'lower' ? 20 : -15) * invScale;
              const showLabel =
                isHovered ||
                isActive ||
                isSecondary ||
                (!isPartFaded && (isSelected || (isMouthTabActive && zoom >= 1.35)));
              const rawLabel = side === 'upper' ? `U+${index + 1}` : `L+${index + 1}`;
              const displayLabel = isSecondary ? `${rawLabel} [B]` : isSelected && secondaryAnchorKey ? `${rawLabel} [A]` : rawLabel;

              lipExtraNodes.push({
                key: keyStr,
                isSelected,
                node: (
                  <g
                    key={keyStr}
                    data-vf-anchor=""
                    data-vf-kind="lipExtra"
                    data-vf-key={keyStr}
                    data-vf-side={side}
                    data-vf-index={index}
                    data-vf-x={pt.x}
                    data-vf-y={pt.y}
                    data-vf-disabled={fadeMouth ? '1' : undefined}
                    transform={`translate(${pt.x}, ${pt.y})`}
                    opacity={nodeOpacity}
                    pointerEvents={fadeMouth ? 'none' : undefined}
                    onPointerDown={(e) => handleExtraLipPointerDown(side, index, e)}
                    onDoubleClick={(e) => {
                      e.stopPropagation();
                      onSelectAnchorKey?.(keyStr);
                      onFocusPoint?.(pt, 3.2);
                    }}
                    onPointerEnter={() => setHoveredKey(keyStr)}
                    onPointerLeave={() => setHoveredKey((curr) => (curr === keyStr ? null : curr))}
                    className="cursor-grab active:cursor-grabbing"
                  >
                    <circle r={hitRadius(22)} fill="transparent" pointerEvents="all" />
                    <title>{`${rawLabel} · X:${Math.round(pt.x)} Y:${Math.round(pt.y)}（拖拽移动，方向键微调）`}</title>
                    {isHovered && !isSelected && !isSecondary && (
                      <circle
                        r={outerR + 4.5 * invScale}
                        fill="none"
                        stroke="rgba(255,255,255,0.75)"
                        strokeWidth={1.5 * invScale}
                        pointerEvents="none"
                      />
                    )}
                    {isCandidateB && !isSelected && !isSecondary && (
                      <circle
                        r={outerR + 5 * invScale}
                        fill="none"
                        stroke="#34d399"
                        strokeWidth={2 * invScale}
                        strokeDasharray={`${3 * invScale} ${2.5 * invScale}`}
                        pointerEvents="none"
                      />
                    )}
                    {isSecondary && (
                      <circle
                        r={outerR + 6.5 * invScale}
                        fill="none"
                        stroke="#fbbf24"
                        strokeWidth={2.4 * invScale}
                        strokeDasharray={`${4 * invScale} ${3 * invScale}`}
                        pointerEvents="none"
                      />
                    )}
                    {isSelected && (
                      <circle
                        r={outerR + 6.5 * invScale}
                        fill="none"
                        stroke="#38bdf8"
                        strokeWidth={2.4 * invScale}
                        strokeDasharray={`${4 * invScale} ${3.5 * invScale}`}
                        pointerEvents="none"
                      />
                    )}
                    <circle
                      r={outerR}
                      fill={
                        hollowNode
                          ? 'rgba(15, 23, 42, 0.10)'
                          : isSelected
                            ? '#0284c7'
                            : isSecondary
                              ? '#d97706'
                              : 'rgba(15, 23, 42, 0.76)'
                      }
                      stroke={isSelected ? '#38bdf8' : isSecondary ? '#fbbf24' : isCandidateB ? '#34d399' : baseColor}
                      strokeWidth={isSelected || isSecondary ? strokeW + 1.1 * invScale : strokeW}
                      pointerEvents="none"
                    />
                    <circle
                      r={innerR}
                      fill={isSelected ? '#38bdf8' : isSecondary ? '#fde68a' : baseColor}
                      pointerEvents="none"
                    />
                    {showLabel && (
                      <text
                        y={isActive ? -(outerR + 18 * invScale) : labelOffset}
                        textAnchor="middle"
                        fill={isSelected ? '#38bdf8' : isSecondary ? '#fde68a' : '#ffffff'}
                        fontSize={12.5 * invScale}
                        fontWeight={isSelected || isSecondary ? '700' : '600'}
                        pointerEvents="none"
                        style={{
                          paintOrder: 'stroke',
                          stroke: '#0f172a',
                          strokeWidth: `${3.5 * invScale}px`,
                        }}
                      >
                        {displayLabel}
                      </text>
                    )}
                    {(isSelected || isActive) && (!isPartFaded || isHovered || isActive) && (
                      <g pointerEvents="none">
                        <rect
                          x={-34 * invScale}
                          y={
                            isActive
                              ? -(outerR + 36 * invScale)
                              : labelOffset - (labelOffset < 0 ? 16 : -6) * invScale
                          }
                          width={68 * invScale}
                          height={14 * invScale}
                          rx={3 * invScale}
                          fill="rgba(14, 165, 233, 0.95)"
                        />
                        <text
                          y={
                            isActive
                              ? -(outerR + 25.5 * invScale)
                              : labelOffset - (labelOffset < 0 ? 5.5 : -16.5) * invScale
                          }
                          textAnchor="middle"
                          fill="#ffffff"
                          fontSize={9.5 * invScale}
                          fontWeight="700"
                        >
                          X:{Math.round(pt.x)} Y:{Math.round(pt.y)}
                        </text>
                      </g>
                    )}
                  </g>
                ),
              });
            });
          });
        }

        const contourExtraGroups = [
          ...(showFineEyeNodes
            ? ([
                { field: 'leftUpperLidExtra' as const, pts: full.leftUpperLidExtra, prefix: 'LU', color: '#34d399', isEye: true, sideActive: isLeftEyeTabActive },
                { field: 'leftLowerLidExtra' as const, pts: full.leftLowerLidExtra, prefix: 'LL', color: '#2dd4bf', isEye: true, sideActive: isLeftEyeTabActive },
                { field: 'leftHiddenLidExtra' as const, pts: full.leftHiddenLidExtra, prefix: 'LH', color: '#f59e0b', isEye: true, sideActive: isLeftEyeTabActive },
                { field: 'rightUpperLidExtra' as const, pts: full.rightUpperLidExtra, prefix: 'RU', color: '#34d399', isEye: true, sideActive: isRightEyeTabActive },
                { field: 'rightLowerLidExtra' as const, pts: full.rightLowerLidExtra, prefix: 'RL', color: '#2dd4bf', isEye: true, sideActive: isRightEyeTabActive },
                { field: 'rightHiddenLidExtra' as const, pts: full.rightHiddenLidExtra, prefix: 'RH', color: '#f59e0b', isEye: true, sideActive: isRightEyeTabActive },
              ] as const)
            : []),
          ...(showFineBrowNodes
            ? ([
                { field: 'leftBrowExtra' as const, pts: full.leftBrowExtra, prefix: 'LB', color: '#a5b4fc', isEye: false, sideActive: isBrowsTabActive },
                { field: 'rightBrowExtra' as const, pts: full.rightBrowExtra, prefix: 'RB', color: '#a5b4fc', isEye: false, sideActive: isBrowsTabActive },
              ] as const)
            : []),
          ...((isHairTabActive || Boolean(landmarks.hairContourActive) || full.hairExtra.length > 0)
            ? ([
                { field: 'hairExtra' as const, pts: full.hairExtra, prefix: 'HR', color: '#f472b6', isEye: false, sideActive: isHairTabActive },
              ] as const)
            : []),
          ...((isFaceTabActive || Boolean(landmarks.faceContourActive) || full.faceExtra.length > 0)
            ? ([
                { field: 'faceExtra' as const, pts: full.faceExtra, prefix: 'FC', color: '#38bdf8', isEye: false, sideActive: isFaceTabActive },
              ] as const)
            : []),
        ];

        const contourExtraNodes: Array<{ key: string; isSelected: boolean; node: ReactNode }> = [];
        contourExtraGroups.forEach((group) => {
          group.pts.forEach((pt, index) => {
            const keyStr = `${group.field}:${index}`;
            const isActive = draggingKey === keyStr;
            const isHovered = hoveredKey === keyStr;
            const isSelected = selectedAnchorKey === keyStr;
            const isSecondary = secondaryAnchorKey === keyStr;
            const isCandidateB = Boolean(pickingSecondaryMode && compatibleSecondaryKeys?.has(keyStr));
            const isAnyEyeSelected = Boolean(
              selectedAnchorKey &&
                (selectedAnchorKey === 'leftEye' ||
                  selectedAnchorKey === 'rightEye' ||
                  selectedAnchorKey.startsWith('leftEye') ||
                  selectedAnchorKey.startsWith('rightEye') ||
                  selectedAnchorKey.startsWith('leftUpperLid') ||
                  selectedAnchorKey.startsWith('leftLowerLid') ||
                  selectedAnchorKey.startsWith('leftHiddenLid') ||
                  selectedAnchorKey.startsWith('rightUpperLid') ||
                  selectedAnchorKey.startsWith('rightLowerLid') ||
                  selectedAnchorKey.startsWith('rightHiddenLid') ||
                  selectedAnchorKey.startsWith('leftIris') ||
                  selectedAnchorKey.startsWith('rightIris'))
            );
            const fadedByEye = group.isEye && fadeEyes;
            const nodeOpacity = fadedByEye
              ? 0.05
              : isHovered || isActive || isSelected || isSecondary || isCandidateB
                ? 1
                : group.isEye
                  ? isAnyEyeSelected
                    ? Math.min(0.12, clampedPartOpacity * 0.25)
                    : Math.min(0.38, clampedPartOpacity)
                  : group.sideActive
                    ? clampedPartOpacity
                    : Math.min(0.16, clampedPartOpacity * 0.45);
            const hollowNode = isPartFaded || isActive;
            const outerR = (group.isEye
              ? isActive || isSelected || isSecondary
                ? 4.8
                : isHovered
                  ? 4.2
                  : 3.2
              : isActive || isSelected || isSecondary
                ? 11.5
                : isHovered
                  ? 9.5
                  : 8) * invScale;
            const innerR = (group.isEye ? (isSelected ? 1.6 : 1.1) : hollowNode ? 1.8 : 2.5) * invScale;
            const strokeW = (group.isEye ? (isSelected ? 1.4 : 1.0) : hollowNode ? 1.9 : 2.2) * invScale;
            const rawLbl = `${group.prefix}+${index + 1}`;
            const dispLbl = isSecondary ? `${rawLbl} [B]` : isSelected && secondaryAnchorKey ? `${rawLbl} [A]` : rawLbl;

            contourExtraNodes.push({
              key: keyStr,
              isSelected,
              node: (
                <g
                  key={keyStr}
                  data-vf-anchor=""
                  data-vf-kind="contourExtra"
                  data-vf-key={keyStr}
                  data-vf-field={group.field}
                  data-vf-index={index}
                  data-vf-x={pt.x}
                  data-vf-y={pt.y}
                  data-vf-disabled={fadedByEye ? '1' : undefined}
                  transform={`translate(${pt.x}, ${pt.y})`}
                  opacity={nodeOpacity}
                  pointerEvents={fadedByEye ? 'none' : undefined}
                  onPointerDown={(ev) => handleContourExtraPointerDown(group.field, index, ev)}
                  onDoubleClick={(ev) => {
                    ev.stopPropagation();
                    onSelectAnchorKey?.(keyStr);
                    onFocusPoint?.(pt, 3.6);
                  }}
                  onPointerEnter={() => setHoveredKey(keyStr)}
                  onPointerLeave={() => setHoveredKey((curr) => (curr === keyStr ? null : curr))}
                  className="cursor-grab active:cursor-grabbing"
                >
                  <circle r={hitRadius(group.isEye ? 17 : 24)} fill="transparent" pointerEvents="all" />
                  <title>{`${rawLbl} · X:${Math.round(pt.x)} Y:${Math.round(pt.y)}（拖拽移动，方向键微调）`}</title>
                  {isHovered && !isSelected && !isSecondary && (
                    <circle
                      r={outerR + 4 * invScale}
                      fill="none"
                      stroke="rgba(255,255,255,0.75)"
                      strokeWidth={1.5 * invScale}
                      pointerEvents="none"
                    />
                  )}
                  {isCandidateB && !isSelected && !isSecondary && !group.isEye && (
                    <circle
                      r={outerR + 4.5 * invScale}
                      fill="none"
                      stroke="#34d399"
                      strokeWidth={2 * invScale}
                      strokeDasharray={`${3 * invScale} ${2.5 * invScale}`}
                      pointerEvents="none"
                    />
                  )}
                  {isSecondary && !group.isEye && (
                    <circle
                      r={outerR + 6 * invScale}
                      fill="none"
                      stroke="#fbbf24"
                      strokeWidth={2.2 * invScale}
                      strokeDasharray={`${4 * invScale} ${3 * invScale}`}
                      pointerEvents="none"
                    />
                  )}
                  {isSelected && (
                    <circle
                      r={outerR + (group.isEye ? 3.5 : 6) * invScale}
                      fill="none"
                      stroke="#38bdf8"
                      strokeWidth={2.2 * invScale}
                      strokeDasharray={`${4 * invScale} ${3 * invScale}`}
                      pointerEvents="none"
                    />
                  )}
                  <circle
                    r={outerR}
                    fill={hollowNode ? 'rgba(15, 23, 42, 0.10)' : isSelected ? '#38bdf8' : isSecondary ? '#d97706' : 'rgba(15, 23, 42, 0.78)'}
                    stroke={isSelected ? '#ffffff' : isSecondary ? '#fbbf24' : isCandidateB ? '#34d399' : group.color}
                    strokeWidth={isSelected || isSecondary ? (group.isEye ? strokeW : strokeW + 1 * invScale) : strokeW}
                    pointerEvents="none"
                  />
                  <circle
                    r={innerR}
                    fill={isSelected ? '#ffffff' : isSecondary ? '#fde68a' : group.color}
                    pointerEvents="none"
                  />
                  {(group.isEye
                    ? isHovered || isActive || isSecondary || isSelected
                    : isHovered || isActive || isSelected || isSecondary || (!isPartFaded && group.sideActive && zoom >= 1.6)) && (
                    <text
                      y={isActive ? -(outerR + 16 * invScale) : -12 * invScale}
                      textAnchor="middle"
                      fill={isSelected ? '#38bdf8' : isSecondary ? '#fde68a' : '#ffffff'}
                      fontSize={11 * invScale}
                      fontWeight="700"
                      pointerEvents="none"
                      style={{ paintOrder: 'stroke', stroke: '#0f172a', strokeWidth: `${3.5 * invScale}px` }}
                    >
                      {dispLbl}
                    </text>
                  )}
                  {(isSelected || isActive) && (
                    <g pointerEvents="none">
                      <rect
                        x={-34 * invScale}
                        y={-(outerR + (isActive ? 34 : 30) * invScale)}
                        width={68 * invScale}
                        height={14 * invScale}
                        rx={3 * invScale}
                        fill="rgba(14, 165, 233, 0.95)"
                      />
                      <text
                        y={-(outerR + (isActive ? 23.5 : 19.5) * invScale)}
                        textAnchor="middle"
                        fill="#ffffff"
                        fontSize={9.5 * invScale}
                        fontWeight="700"
                      >
                        X:{Math.round(pt.x)} Y:{Math.round(pt.y)}
                      </text>
                    </g>
                  )}
                </g>
              ),
            });
          });
        });

        const allFaceNodes = [...primaryNodes, ...lipExtraNodes, ...contourExtraNodes];
        const orderedFaceNodes = selectedAnchorKey
          ? [
              ...allFaceNodes.filter((n) => !n.isSelected),
              ...allFaceNodes.filter((n) => n.isSelected),
            ]
          : allFaceNodes;
        return orderedFaceNodes.map((n) => n.node);
      })()}

      {/* Live eye radius % readout HUD during orange perimeter handle drag */}
      {eyeResizeHud && (
        <g pointerEvents="none">
          <circle
            cx={eyeResizeHud.cx}
            cy={eyeResizeHud.cy}
            r={eyeResizeHud.r}
            fill="none"
            stroke="#fb923c"
            strokeWidth={2 * invScale}
            strokeDasharray={`${4 * invScale} ${4 * invScale}`}
          />
          <text
            x={eyeResizeHud.cx}
            y={eyeResizeHud.cy - eyeResizeHud.r - 14 * invScale}
            textAnchor="middle"
            fill="#ffedd5"
            fontSize={16 * invScale}
            fontWeight="700"
            style={{
              paintOrder: 'stroke',
              stroke: '#0f172a',
              strokeWidth: `${5 * invScale}px`,
            }}
          >
            Eye Radius {eyeResizeHud.pct.toFixed(1)}%
          </text>
        </g>
      )}

      {/* Live iris scale % readout HUD during cyan inner handle drag */}
      {irisResizeHud && (
        <g pointerEvents="none">
          <circle
            cx={irisResizeHud.cx}
            cy={irisResizeHud.cy}
            r={irisResizeHud.irisR}
            fill="none"
            stroke="#22d3ee"
            strokeWidth={2.2 * invScale}
            strokeDasharray={`${4 * invScale} ${3 * invScale}`}
          />
          <text
            x={irisResizeHud.cx}
            y={irisResizeHud.cy - irisResizeHud.irisR - 14 * invScale}
            textAnchor="middle"
            fill="#cffafe"
            fontSize={16 * invScale}
            fontWeight="700"
            style={{
              paintOrder: 'stroke',
              stroke: '#0f172a',
              strokeWidth: `${5 * invScale}px`,
            }}
          >
            Iris Size {irisResizeHud.pct}%
          </text>
        </g>
      )}

      {/* Live rotation pivot & angle readout HUD during interactive drag */}
      {rotationHud && (
        <g pointerEvents="none">
          <line
            x1={rotationHud.pivot.x}
            y1={rotationHud.pivot.y}
            x2={rotationHud.handlePt.x}
            y2={rotationHud.handlePt.y}
            stroke={rotationHud.color}
            strokeWidth={1.8 * invScale}
            strokeDasharray={`${4 * invScale} ${4 * invScale}`}
            opacity={0.9}
          />
          <circle
            cx={rotationHud.pivot.x}
            cy={rotationHud.pivot.y}
            r={6 * invScale}
            fill="rgba(15, 23, 42, 0.85)"
            stroke={rotationHud.color}
            strokeWidth={2 * invScale}
          />
          <text
            x={rotationHud.pivot.x}
            y={rotationHud.pivot.y - 16 * invScale}
            textAnchor="middle"
            fill="#ffffff"
            fontSize={16 * invScale}
            fontWeight="700"
            style={{
              paintOrder: 'stroke',
              stroke: '#0f172a',
              strokeWidth: `${5 * invScale}px`,
            }}
          >
            {rotationHud.deg > 0 ? `+${rotationHud.deg}°` : `${rotationHud.deg}°`}
          </text>
        </g>
      )}
        </>
      )}

      {/* ------------------------------------------------------------- */}
      {/* Glasses Frame Layer, Protection Mask & Calibration Handles    */}
      {/* ------------------------------------------------------------- */}
      {(() => {
        const rawCfg = getGlassesConfig(landmarks);
        const glassesCfg = isolateGlasses ? { ...rawCfg, enabled: true } : rawCfg;
        if (!glassesCfg.enabled && !isolateGlasses) return null;

        const leftLens = glassesCfg.left;
        const rightLens = glassesCfg.right;
        const rimThick = glassesCfg.rimThickness;
        const bridgeY = (leftLens.cy + rightLens.cy) * 0.5 + glassesCfg.bridgeYOffset * leftLens.ry;

        const startGlassesDrag = (side: 'left' | 'right', e: React.PointerEvent) => {
          if (placingEyeStep !== 'idle') return;
          e.preventDefault();
          e.stopPropagation();
          const pt = clampPoint(e.clientX, e.clientY);
          if (!pt) return;
          captureSvgPointer(e.pointerId);
          activeDragRef.current = {
            kind: 'dragGlasses',
            side,
            pointerId: e.pointerId,
            startPt: pt,
            snapshot: cloneLandmarks(landmarks),
          };
          setDraggingGlassesHandle({ side, kind: 'center' });
        };

        const startResizeWidth = (side: 'left' | 'right', center: Point2D, startRx: number, e: React.PointerEvent) => {
          if (placingEyeStep !== 'idle') return;
          e.preventDefault();
          e.stopPropagation();
          const pt = clampPoint(e.clientX, e.clientY);
          if (!pt) return;
          captureSvgPointer(e.pointerId);
          activeDragRef.current = {
            kind: 'resizeGlassesWidth',
            side,
            pointerId: e.pointerId,
            center,
            startRx,
            startPt: pt,
            snapshot: cloneLandmarks(landmarks),
          };
          setDraggingGlassesHandle({ side, kind: 'width' });
        };

        const startResizeHeight = (side: 'left' | 'right', center: Point2D, startRy: number, e: React.PointerEvent) => {
          if (placingEyeStep !== 'idle') return;
          e.preventDefault();
          e.stopPropagation();
          const pt = clampPoint(e.clientX, e.clientY);
          if (!pt) return;
          captureSvgPointer(e.pointerId);
          activeDragRef.current = {
            kind: 'resizeGlassesHeight',
            side,
            pointerId: e.pointerId,
            center,
            startRy,
            startPt: pt,
            snapshot: cloneLandmarks(landmarks),
          };
          setDraggingGlassesHandle({ side, kind: 'height' });
        };

        const startResizeRim = (side: 'left' | 'right', center: Point2D, lensRy: number, e: React.PointerEvent) => {
          if (placingEyeStep !== 'idle') return;
          e.preventDefault();
          e.stopPropagation();
          const pt = clampPoint(e.clientX, e.clientY);
          if (!pt) return;
          captureSvgPointer(e.pointerId);
          activeDragRef.current = {
            kind: 'resizeGlassesRim',
            side,
            pointerId: e.pointerId,
            center,
            lensRy,
            startRim: rimThick,
            startPt: pt,
            snapshot: cloneLandmarks(landmarks),
          };
          setDraggingGlassesHandle({ side, kind: 'rim' });
        };

        // Bridge geometry
        const leftInnerX = leftLens.cx + leftLens.rx * 0.85;
        const rightInnerX = rightLens.cx - rightLens.rx * 0.85;
        const bridgeMinX = Math.min(leftInnerX, rightInnerX);
        const bridgeMaxX = Math.max(leftInnerX, rightInnerX);
        const bridgeW = Math.max(1, bridgeMaxX - bridgeMinX);
        const bridgeH = Math.max(4, glassesCfg.bridgeWidth);

        // Temples geometry
        const leftOuterX = leftLens.cx - leftLens.rx;
        const rightOuterX = rightLens.cx + rightLens.rx;
        const templeY = leftLens.cy - leftLens.ry * 0.25;
        const templeThick = Math.max(3, rimThick * 0.65);

        const glassesPartOpacity = partOpacity(isGlassesTabActive, 0.14);

        return (
          <g pointerEvents="all">
            <defs>
              <pattern
                id="glasses-protect-stripes"
                width={14 * invScale}
                height={14 * invScale}
                patternUnits="userSpaceOnUse"
                patternTransform="rotate(45)"
              >
                <line
                  x1={0}
                  y1={0}
                  x2={0}
                  y2={14 * invScale}
                  stroke="#f59e0b"
                  strokeWidth={2.4 * invScale}
                  strokeOpacity={isPartFaded ? 0.16 : 0.45}
                />
              </pattern>
            </defs>

            {/* In isolation mode, dim the avatar backdrop slightly for high-contrast calibration */}
            {isolateGlasses && (
              <rect
                x={0}
                y={0}
                width={1000}
                height={1000}
                fill="rgba(15, 23, 42, 0.40)"
                pointerEvents="none"
              />
            )}

            {/* Top Isolation Header Badge */}
            {isolateGlasses && (
              <g pointerEvents="none">
                <rect
                  x={120}
                  y={24}
                  width={760}
                  height={52 * invScale}
                  rx={14 * invScale}
                  fill="rgba(15, 23, 42, 0.90)"
                  stroke="#f59e0b"
                  strokeWidth={2.2 * invScale}
                />
                <text
                  x={500}
                  y={24 + 22 * invScale}
                  textAnchor="middle"
                  fill="#fde68a"
                  fontSize={14 * invScale}
                  fontWeight="800"
                >
                  👓 GLASSES ISOLATION &amp; PROTECTION MASK (镜框校准与防形变保护区)
                </text>
                <text
                  x={500}
                  y={24 + 40 * invScale}
                  textAnchor="middle"
                  fill="#fef3c7"
                  fontSize={11.5 * invScale}
                  fontWeight="500"
                >
                  Underlying features isolated · Amber mask area completely blocks eyebrow &amp; eye warp (形变冻结保护区)
                </text>
              </g>
            )}

            <g opacity={glassesPartOpacity}>
              {/* Protection Mask Layers (Rendered underneath lenses) */}
              {/* 1. Bridge Protection Band */}
              {glassesCfg.bridgeWidth > 0 && (
                <rect
                  x={bridgeMinX}
                  y={bridgeY - (bridgeH * 0.5 + rimThick * 0.35)}
                  width={bridgeW}
                  height={bridgeH + rimThick * 0.7}
                  rx={4 * invScale}
                  fill="url(#glasses-protect-stripes)"
                  stroke="#f59e0b"
                  strokeWidth={1.8 * invScale}
                  strokeDasharray={`${4 * invScale} ${3 * invScale}`}
                  pointerEvents="none"
                />
              )}

              {/* 2. Temples Protection Band */}
              {glassesCfg.templeLength > 0 && (
                <>
                  <rect
                    x={leftOuterX - glassesCfg.templeLength}
                    y={templeY - templeThick * 0.5}
                    width={glassesCfg.templeLength}
                    height={templeThick}
                    rx={3 * invScale}
                    fill="url(#glasses-protect-stripes)"
                    stroke="#f59e0b"
                    strokeWidth={1.8 * invScale}
                    strokeDasharray={`${4 * invScale} ${3 * invScale}`}
                    pointerEvents="none"
                  />
                  <rect
                    x={rightOuterX}
                    y={templeY - templeThick * 0.5}
                    width={glassesCfg.templeLength}
                    height={templeThick}
                    rx={3 * invScale}
                    fill="url(#glasses-protect-stripes)"
                    stroke="#f59e0b"
                    strokeWidth={1.8 * invScale}
                    strokeDasharray={`${4 * invScale} ${3 * invScale}`}
                    pointerEvents="none"
                  />
                </>
              )}

              {/* 3. Render each lens (Left and Right) */}
              {(['left', 'right'] as const).map((side) => {
                const lens = side === 'left' ? leftLens : rightLens;
                const outerRx = lens.rx + rimThick;
                const outerRy = lens.ry + rimThick;
                const rad = (lens.tiltDeg * Math.PI) / 180;
                const cosR = Math.cos(rad);
                const sinR = Math.sin(rad);
                const getRotated = (lx: number, ly: number) => ({
                  x: lens.cx + (lx * cosR - ly * sinR),
                  y: lens.cy + (lx * sinR + ly * cosR),
                });

                const isRect =
                  glassesCfg.preset === 'rectangular' ||
                  glassesCfg.preset === 'square' ||
                  lens.cornerRadius < 0.75;
                const outerCr = Math.min(outerRx, outerRy) * Math.max(0.12, lens.cornerRadius);
                const innerCr = Math.min(lens.rx, lens.ry) * Math.max(0.12, lens.cornerRadius);

                const widthPt = getRotated(lens.rx, 0);
                const heightPt = getRotated(0, lens.ry);
                const rimPt = getRotated(0, -outerRy);

                const isDraggingThis = draggingGlassesHandle?.side === side;
                const isCenterActive =
                  (isDraggingThis && draggingGlassesHandle?.kind === 'center') ||
                  (hoveredGlassesHandle?.side === side && hoveredGlassesHandle?.kind === 'center');
                const isWidthActive =
                  (isDraggingThis && draggingGlassesHandle?.kind === 'width') ||
                  (hoveredGlassesHandle?.side === side && hoveredGlassesHandle?.kind === 'width');
                const isHeightActive =
                  (isDraggingThis && draggingGlassesHandle?.kind === 'height') ||
                  (hoveredGlassesHandle?.side === side && hoveredGlassesHandle?.kind === 'height');
                const isRimActive =
                  (isDraggingThis && draggingGlassesHandle?.kind === 'rim') ||
                  (hoveredGlassesHandle?.side === side && hoveredGlassesHandle?.kind === 'rim');
                const hollowCenter =
                  isPartFaded || (isDraggingThis && draggingGlassesHandle?.kind === 'center');

                return (
                  <g key={side}>
                    {/* Outer Protection Boundary (Deformation Freeze Region) */}
                    {isRect ? (
                      <g transform={`rotate(${lens.tiltDeg}, ${lens.cx}, ${lens.cy})`}>
                        <rect
                          x={lens.cx - outerRx}
                          y={lens.cy - outerRy}
                          width={outerRx * 2}
                          height={outerRy * 2}
                          rx={outerCr}
                          fill={isPartFaded ? 'rgba(245, 158, 11, 0.03)' : 'rgba(245, 158, 11, 0.20)'}
                          stroke="#f59e0b"
                          strokeWidth={2.4 * invScale}
                          strokeDasharray={`${6 * invScale} ${4 * invScale}`}
                          pointerEvents="none"
                        />
                        <rect
                          x={lens.cx - outerRx}
                          y={lens.cy - outerRy}
                          width={outerRx * 2}
                          height={outerRy * 2}
                          rx={outerCr}
                          fill="url(#glasses-protect-stripes)"
                          pointerEvents="none"
                        />
                      </g>
                    ) : (
                      <g transform={`rotate(${lens.tiltDeg}, ${lens.cx}, ${lens.cy})`}>
                        <ellipse
                          cx={lens.cx}
                          cy={lens.cy}
                          rx={outerRx}
                          ry={outerRy}
                          fill={isPartFaded ? 'rgba(245, 158, 11, 0.03)' : 'rgba(245, 158, 11, 0.20)'}
                          stroke="#f59e0b"
                          strokeWidth={2.4 * invScale}
                          strokeDasharray={`${6 * invScale} ${4 * invScale}`}
                          pointerEvents="none"
                        />
                        <ellipse
                          cx={lens.cx}
                          cy={lens.cy}
                          rx={outerRx}
                          ry={outerRy}
                          fill="url(#glasses-protect-stripes)"
                          pointerEvents="none"
                        />
                      </g>
                    )}

                    {/* Inner Lens Aperture / Rim Boundary */}
                    {isRect ? (
                      <rect
                        x={lens.cx - lens.rx}
                        y={lens.cy - lens.ry}
                        width={lens.rx * 2}
                        height={lens.ry * 2}
                        rx={innerCr}
                        transform={`rotate(${lens.tiltDeg}, ${lens.cx}, ${lens.cy})`}
                        fill={isPartFaded ? 'rgba(56, 189, 248, 0.015)' : 'rgba(56, 189, 248, 0.08)'}
                        stroke="#38bdf8"
                        strokeWidth={2.2 * invScale}
                        pointerEvents="none"
                      />
                    ) : (
                      <ellipse
                        cx={lens.cx}
                        cy={lens.cy}
                        rx={lens.rx}
                        ry={lens.ry}
                        transform={`rotate(${lens.tiltDeg}, ${lens.cx}, ${lens.cy})`}
                        fill={isPartFaded ? 'rgba(56, 189, 248, 0.015)' : 'rgba(56, 189, 248, 0.08)'}
                        stroke="#38bdf8"
                        strokeWidth={2.2 * invScale}
                        pointerEvents="none"
                      />
                    )}

                    {/* Half-Rim top-only dashed bottom marker */}
                    {glassesCfg.halfRimTopOnly && (
                      <line
                        x1={lens.cx - lens.rx}
                        y1={lens.cy}
                        x2={lens.cx + lens.rx}
                        y2={lens.cy}
                        transform={`rotate(${lens.tiltDeg}, ${lens.cx}, ${lens.cy})`}
                        stroke="rgba(245, 158, 11, 0.6)"
                        strokeWidth={1.5 * invScale}
                        strokeDasharray={`${3 * invScale} ${3 * invScale}`}
                        pointerEvents="none"
                      />
                    )}

                    {/* Stem lines connecting handles */}
                    <line
                      x1={lens.cx}
                      y1={lens.cy}
                      x2={widthPt.x}
                      y2={widthPt.y}
                      stroke={isWidthActive ? '#38bdf8' : 'rgba(56, 189, 248, 0.5)'}
                      strokeWidth={1.5 * invScale}
                      strokeDasharray={`${3 * invScale} ${2.5 * invScale}`}
                      pointerEvents="none"
                    />
                    <line
                      x1={lens.cx}
                      y1={lens.cy}
                      x2={heightPt.x}
                      y2={heightPt.y}
                      stroke={isHeightActive ? '#10b981' : 'rgba(16, 185, 129, 0.5)'}
                      strokeWidth={1.5 * invScale}
                      strokeDasharray={`${3 * invScale} ${2.5 * invScale}`}
                      pointerEvents="none"
                    />
                    <line
                      x1={lens.cx}
                      y1={lens.cy}
                      x2={rimPt.x}
                      y2={rimPt.y}
                      stroke={isRimActive ? '#f59e0b' : 'rgba(245, 158, 11, 0.5)'}
                      strokeWidth={1.5 * invScale}
                      strokeDasharray={`${3 * invScale} ${2.5 * invScale}`}
                      pointerEvents="none"
                    />

                    {/* 1. Center Anchor Handle */}
                    <g
                      transform={`translate(${lens.cx}, ${lens.cy})`}
                      onPointerDown={(e) => startGlassesDrag(side, e)}
                      onDoubleClick={(e) => {
                        e.stopPropagation();
                        onFocusPoint?.({ x: lens.cx, y: lens.cy }, 3.0);
                      }}
                      onPointerEnter={() => setHoveredGlassesHandle({ side, kind: 'center' })}
                      onPointerLeave={() =>
                        setHoveredGlassesHandle((curr) =>
                          curr?.side === side && curr?.kind === 'center' ? null : curr
                        )
                      }
                      className="cursor-move"
                    >
                      <circle r={hitRadius(26)} fill="transparent" pointerEvents="all" />
                      <circle
                        r={(isCenterActive ? 10 : 8) * invScale}
                        fill={hollowCenter ? 'rgba(15, 23, 42, 0.12)' : '#f59e0b'}
                        stroke={hollowCenter ? '#f59e0b' : '#ffffff'}
                        strokeWidth={2.4 * invScale}
                      />
                      <circle
                        r={(hollowCenter ? 1.8 : 2.5) * invScale}
                        fill={hollowCenter ? '#fbbf24' : '#ffffff'}
                        pointerEvents="none"
                      />
                      {(!isPartFaded || isCenterActive) && (
                        <text
                          y={-14 * invScale}
                          textAnchor="middle"
                          fill="#fde68a"
                          fontSize={12.5 * invScale}
                          fontWeight="700"
                          style={{
                            paintOrder: 'stroke',
                            stroke: '#0f172a',
                            strokeWidth: `${4 * invScale}px`,
                          }}
                        >
                          {side === 'left' ? 'L Center (左中心)' : 'R Center (右中心)'}
                        </text>
                      )}
                    </g>

                    {/* 2. Width Radius Handle */}
                    <g
                      transform={`translate(${widthPt.x}, ${widthPt.y})`}
                      onPointerDown={(e) => startResizeWidth(side, { x: lens.cx, y: lens.cy }, lens.rx, e)}
                      onPointerEnter={() => setHoveredGlassesHandle({ side, kind: 'width' })}
                      onPointerLeave={() =>
                        setHoveredGlassesHandle((curr) =>
                          curr?.side === side && curr?.kind === 'width' ? null : curr
                        )
                      }
                      className="cursor-ew-resize"
                    >
                      <circle r={hitRadius(22)} fill="transparent" pointerEvents="all" />
                      <rect
                        x={-7 * invScale}
                        y={-7 * invScale}
                        width={14 * invScale}
                        height={14 * invScale}
                        rx={3.5 * invScale}
                        fill={
                          isPartFaded
                            ? 'rgba(15, 23, 42, 0.12)'
                            : isWidthActive
                              ? '#38bdf8'
                              : '#0284c7'
                        }
                        stroke={isPartFaded ? '#38bdf8' : '#ffffff'}
                        strokeWidth={2 * invScale}
                      />
                      {(!isPartFaded || isWidthActive) && (
                        <text
                          x={14 * invScale}
                          y={4.5 * invScale}
                          textAnchor="start"
                          fill="#bae6fd"
                          fontSize={11.5 * invScale}
                          fontWeight="700"
                          style={{
                            paintOrder: 'stroke',
                            stroke: '#0f172a',
                            strokeWidth: `${3.5 * invScale}px`,
                          }}
                        >
                          W:{lens.rx}
                        </text>
                      )}
                    </g>

                    {/* 3. Height Radius Handle */}
                    <g
                      transform={`translate(${heightPt.x}, ${heightPt.y})`}
                      onPointerDown={(e) => startResizeHeight(side, { x: lens.cx, y: lens.cy }, lens.ry, e)}
                      onPointerEnter={() => setHoveredGlassesHandle({ side, kind: 'height' })}
                      onPointerLeave={() =>
                        setHoveredGlassesHandle((curr) =>
                          curr?.side === side && curr?.kind === 'height' ? null : curr
                        )
                      }
                      className="cursor-ns-resize"
                    >
                      <circle r={hitRadius(22)} fill="transparent" pointerEvents="all" />
                      <rect
                        x={-7 * invScale}
                        y={-7 * invScale}
                        width={14 * invScale}
                        height={14 * invScale}
                        rx={3.5 * invScale}
                        fill={
                          isPartFaded
                            ? 'rgba(15, 23, 42, 0.12)'
                            : isHeightActive
                              ? '#10b981'
                              : '#059669'
                        }
                        stroke={isPartFaded ? '#34d399' : '#ffffff'}
                        strokeWidth={2 * invScale}
                      />
                      {(!isPartFaded || isHeightActive) && (
                        <text
                          y={18 * invScale}
                          textAnchor="middle"
                          fill="#a7f3d0"
                          fontSize={11.5 * invScale}
                          fontWeight="700"
                          style={{
                            paintOrder: 'stroke',
                            stroke: '#0f172a',
                            strokeWidth: `${3.5 * invScale}px`,
                          }}
                        >
                          H:{lens.ry}
                        </text>
                      )}
                    </g>

                    {/* 4. Protection Rim Radius Handle */}
                    <g
                      transform={`translate(${rimPt.x}, ${rimPt.y})`}
                      onPointerDown={(e) => startResizeRim(side, { x: lens.cx, y: lens.cy }, lens.ry, e)}
                      onPointerEnter={() => setHoveredGlassesHandle({ side, kind: 'rim' })}
                      onPointerLeave={() =>
                        setHoveredGlassesHandle((curr) =>
                          curr?.side === side && curr?.kind === 'rim' ? null : curr
                        )
                      }
                      className="cursor-ns-resize"
                    >
                      <circle r={hitRadius(22)} fill="transparent" pointerEvents="all" />
                      <polygon
                        points={`0,${-8 * invScale} ${7.5 * invScale},${-2 * invScale} ${4.5 * invScale},${7 * invScale} ${-4.5 * invScale},${7 * invScale} ${-7.5 * invScale},${-2 * invScale}`}
                        fill={
                          isPartFaded
                            ? 'rgba(15, 23, 42, 0.12)'
                            : isRimActive
                              ? '#fbbf24'
                              : '#d97706'
                        }
                        stroke={isPartFaded ? '#fbbf24' : '#ffffff'}
                        strokeWidth={2 * invScale}
                      />
                      {(!isPartFaded || isRimActive) && (
                        <text
                          y={-14 * invScale}
                          textAnchor="middle"
                          fill="#fef08a"
                          fontSize={11.5 * invScale}
                          fontWeight="700"
                          style={{
                            paintOrder: 'stroke',
                            stroke: '#0f172a',
                            strokeWidth: `${3.5 * invScale}px`,
                          }}
                        >
                          Rim:+{rimThick}
                        </text>
                      )}
                    </g>
                  </g>
                );
              })}

              {/* Inner Bridge Line */}
              {glassesCfg.bridgeWidth > 0 && (
                <line
                  x1={leftInnerX}
                  y1={bridgeY}
                  x2={rightInnerX}
                  y2={bridgeY}
                  stroke="#38bdf8"
                  strokeWidth={Math.max(2, glassesCfg.bridgeWidth * 0.45) * invScale}
                  pointerEvents="none"
                />
              )}
            </g>

            {/* Real-Time Drag HUD Tooltip */}
            {glassesHud && (
              <g
                transform={`translate(${glassesHud.x}, ${glassesHud.y})`}
                pointerEvents="none"
              >
                <rect
                  x={-110 * invScale}
                  y={-38 * invScale}
                  width={220 * invScale}
                  height={42 * invScale}
                  rx={8 * invScale}
                  fill="rgba(15, 23, 42, 0.94)"
                  stroke="#f59e0b"
                  strokeWidth={2 * invScale}
                />
                <text
                  x={0}
                  y={-22 * invScale}
                  textAnchor="middle"
                  fill="#fde68a"
                  fontSize={11.5 * invScale}
                  fontWeight="700"
                >
                  {glassesHud.title}
                </text>
                <text
                  x={0}
                  y={-7 * invScale}
                  textAnchor="middle"
                  fill="#ffffff"
                  fontSize={12 * invScale}
                  fontWeight="800"
                >
                  {glassesHud.detail}
                </text>
              </g>
            )}
          </g>
        );
      })()}
    </svg>
  );
});
