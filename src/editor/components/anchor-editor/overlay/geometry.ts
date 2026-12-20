import {
  computeEyeEllipse,
  getEyeCustomConfig,
  getEyeIrisScale,
  getEyeNormalizedRadius,
  getCoincidentLipPairsSummary,
  type LipFixedIntermediateKey,
} from '../../../../core/anchorStorage';
import {
  ANCHOR_META,
  type AnchorOrganTab,
  type EyeGroupTarget,
  type LandmarkKey,
} from '../../../lib/anchorTransforms';
import { EYE_GEOMETRY_RATIOS } from '../../../../player/api/ocularExpression';
import {
  type FaceLandmarks,
  type Point2D,
} from '../../../../core/types';
import {
  buildSmoothClosedPath,
  buildSmoothOpenPath,
} from '../overlayPaths';
import type { FullLandmarks } from './types';

/** Pure geometry / hit-testing helpers for the anchor overlay. No state, no
 *  DOM writes; the only DOM read is the SVG bounding rect in
 *  clampPointToStage. */

export interface HitSizing {
  invScale: number;
  touchHitR: number;
  hitRadius: (baseUnits: number) => number;
}

/** Handle scale + invisible hit radius (in 0-1000 stage units) for a handle
 *  whose visual base radius is `baseUnits`. Guarantees a ~44px-diameter
 *  touch target on small screens (e.g. r=60 units on a 363px stage) while
 *  staying compact on desktop; dense handles cap at 2.4x base and rely on
 *  nearest-anchor capture for the remaining reach. */
export function computeHitSizing(zoom: number, svgLayoutWidth: number): HitSizing {
  // Compact visual icons/handles/labels on narrow mobile screens (< 520px)
  // while keeping desktop sizes untouched.
  const mobileVisualScale =
    svgLayoutWidth < 520 ? Math.max(0.54, Math.min(1, svgLayoutWidth / 560)) : 1;
  // Keep handles crisp & compact when zoomed in for precise placement
  const invScale = mobileVisualScale / Math.max(1, Math.pow(zoom, 0.72));
  // Keep touch hit targets usable on small screens without letting dense
  // lip/eye handles swallow neighboring anchors or block dragging.
  const touchHitR = Math.min(
    zoom < 1 ? 72 : 38,
    12500 / Math.max(240, svgLayoutWidth * Math.max(zoom, 0.5))
  );
  const hitRadius = (baseUnits: number) =>
    Math.max(baseUnits * invScale, Math.min(touchHitR, baseUnits * (zoom < 1 ? 3.2 : 1.75)));
  return { invScale, touchHitR, hitRadius };
}

/** Map client coordinates to clamped, rounded 0-1000 stage coordinates. */
export function clampPointToStage(
  svg: SVGSVGElement | null,
  clientX: number,
  clientY: number
): Point2D | null {
  if (!svg) return null;
  const rect = svg.getBoundingClientRect();
  if (rect.width <= 0 || rect.height <= 0) return null;
  const rawX = ((clientX - rect.left) / rect.width) * 1000;
  const rawY = ((clientY - rect.top) / rect.height) * 1000;
  if (!Number.isFinite(rawX) || !Number.isFinite(rawY)) return null;
  const x = Math.max(0, Math.min(1000, rawX));
  const y = Math.max(0, Math.min(1000, rawY));
  return { x: Math.round(x), y: Math.round(y) };
}

export const isMovableLipContourKey = (key: LandmarkKey): key is LipFixedIntermediateKey =>
  key === 'upperLipLeft' ||
  key === 'upperLip' ||
  key === 'upperLipRight' ||
  key === 'lowerLipLeft' ||
  key === 'lowerLip' ||
  key === 'lowerLipRight';

export interface DeriveFaceGeometryArgs {
  landmarks: FaceLandmarks;
  full: FullLandmarks;
  detailedLipAnchors: boolean;
  eyeRigAnchors: boolean;
  fineEyeContour: boolean;
  fineBrowContour: boolean;
  invScale: number;
  draggingMouthGroup: boolean;
  hoveredMouthGroup: boolean;
  draggingEyeGroup: EyeGroupTarget | null;
  hoveredEyeGroup: EyeGroupTarget | null;
  rotatingEye: EyeGroupTarget | null;
  hoveredEyeRotate: EyeGroupTarget | null;
  activePartOpacity: number;
}

/** Derived face geometry for one render: visible anchors, lip curves, eye
 *  ellipses/orbits, group/rotate/resize handle points, part opacity. */
export function deriveFaceGeometry(args: DeriveFaceGeometryArgs) {
  const { landmarks, full, detailedLipAnchors, eyeRigAnchors, fineEyeContour, fineBrowContour, invScale, draggingMouthGroup, hoveredMouthGroup, draggingEyeGroup, hoveredEyeGroup, rotatingEye, hoveredEyeRotate, activePartOpacity } = args;
  const leftEyeCfg = getEyeCustomConfig(landmarks, 'left');
  const rightEyeCfg = getEyeCustomConfig(landmarks, 'right');
  const isLeftNative = leftEyeCfg.eyeRenderMode === 'native-lid';
  const isRightNative = rightEyeCfg.eyeRenderMode === 'native-lid';
  const anyNativeEye = isLeftNative || isRightNative;

  const showFineEyeNodes = Boolean(fineEyeContour || anyNativeEye);
  const showFineIrisNodes = Boolean(
    fineEyeContour ||
      anyNativeEye ||
      landmarks.leftIrisContourActive ||
      landmarks.rightIrisContourActive
  );
  const showFineBrowNodes = Boolean(fineBrowContour || (landmarks.leftBrowExtra?.length ?? 0) > 0 || (landmarks.rightBrowExtra?.length ?? 0) > 0);
  const showHiddenLidNodes = Boolean(anyNativeEye || fineEyeContour);

  const visibleAnchors = ANCHOR_META.filter((a) => {
    if (a.group === 'mouthSub') return detailedLipAnchors;
    const isSideNative = a.key.startsWith('left') ? isLeftNative : a.key.startsWith('right') ? isRightNative : anyNativeEye;
    if (a.group === 'eyeRig') return isSideNative ? false : eyeRigAnchors;
    if (a.group === 'fineEye') return isSideNative ? true : showFineEyeNodes;
    if (a.group === 'fineIris') return showFineIrisNodes;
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
  return {
    leftEyeCfg,
    rightEyeCfg,
    isLeftNative,
    isRightNative,
    anyNativeEye,
    showFineEyeNodes,
    showFineIrisNodes,
    showFineBrowNodes,
    showHiddenLidNodes,
    visibleAnchors,
    lipRingPath,
    upperLipCurvePath,
    lowerLipCurvePath,
    coincidentSummary,
    hasCoincidentLipPairs,
    mouthCenterX,
    mouthCenterY,
    mouthGroupActive,
    leftEllipse,
    rightEllipse,
    eyeMidX,
    eyeMidY,
    bothEyesRotateHandlePt,
    leftEyeRotateHandlePt,
    rightEyeRotateHandlePt,
    mouthAxisDx,
    mouthAxisDy,
    mouthAxisLen,
    mouthRotateHandlePt,
    leftEyeGroupActive,
    rightEyeGroupActive,
    bothEyesActive,
    leftOrbitR,
    rightOrbitR,
    leftIrisScale,
    rightIrisScale,
    leftIrisPreviewR,
    rightIrisPreviewR,
    leftResizeHandlePt,
    rightResizeHandlePt,
    leftIrisHandlePt,
    rightIrisHandlePt,
    leftBrowRx,
    rightBrowRx,
    clampedPartOpacity,
    isPartFaded,
  };
}

export interface DeriveTabOpacityArgs {
  activeOrganTab: AnchorOrganTab;
  activeEyeTarget: 'both' | 'left' | 'right';
  isolateGlasses: boolean;
  clampedPartOpacity: number;
  fadeEyes: boolean;
  fadeMouth: boolean;
}

/** Which organ tab is active, and the opacity non-active parts render at. */
export function deriveTabOpacity(args: DeriveTabOpacityArgs) {
  const { activeOrganTab, activeEyeTarget, isolateGlasses, clampedPartOpacity, fadeEyes, fadeMouth } = args;
  const isAllTab = !activeOrganTab || activeOrganTab === 'all';
  const isMouthTabActive = isAllTab || activeOrganTab === 'mouth';
  const isEyesTabActive = isAllTab || activeOrganTab === 'eyes';
  const isLeftEyeTabActive = isAllTab || (activeOrganTab === 'eyes' && activeEyeTarget !== 'right');
  const isRightEyeTabActive = isAllTab || (activeOrganTab === 'eyes' && activeEyeTarget !== 'left');
  const isBrowsTabActive = isAllTab || activeOrganTab === 'eyebrows';
  const isFaceTabActive = isAllTab || activeOrganTab === 'face';
  const isHairTabActive = isAllTab || activeOrganTab === 'hair';
  // Region isolation: only the active region's anchors/guides render.
  // Other regions are hidden entirely (opacity 0 + display:none at the
  // group level), not merely faded; 'all' （全部） shows everything.
  const isChinTabActive = isAllTab || activeOrganTab === 'chin';
  const isGlassesTabActive = isAllTab || activeOrganTab === 'glasses' || isolateGlasses;
  const partOpacity = (active: boolean, _inactiveOpacity = 0) =>
    active ? clampedPartOpacity : 0;
  const eyeFadeMult = fadeEyes ? 0.08 : 1;
  const mouthFadeMult = fadeMouth ? 0.08 : 1;
  return {
    isAllTab,
    isMouthTabActive,
    isEyesTabActive,
    isLeftEyeTabActive,
    isRightEyeTabActive,
    isBrowsTabActive,
    isFaceTabActive,
    isHairTabActive,
    isChinTabActive,
    isGlassesTabActive,
    partOpacity,
    eyeFadeMult,
    mouthFadeMult,
  };
}
