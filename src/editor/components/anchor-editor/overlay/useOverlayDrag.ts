import { useEffect, useRef, useState } from 'react';
import {
  applyContourExtraEdit as applyContourExtraEditPure,
  applyExtraLipAnchorEdit as applyExtraLipAnchorEditPure,
  applySingleLandmarkEdit as applySingleLandmarkEditPure,
} from './applyEdits';
import { createDragHandlers } from './dragHandlers';
import { clampPointToStage, computeHitSizing } from './geometry';
import type {
  ActiveDrag,
  BodyDragHandle,
  ContourExtraField,
  EyeMaskHandleKind,
  OverlayContext,
} from './types';
import { useAnchorKeyboard } from './useAnchorKeyboard';
import { useDragPointerMove } from './useDragPointerMove';
import type { EyeGroupTarget, LandmarkKey } from '../../../lib/anchorTransforms';
import type { LipAnchorRef } from '../../../../core/anchorStorage';
import type { Point2D } from '../../../../core/types';

/** Owns all overlay interaction state (drag/hover/HUD), the latest-props
 *  ref, pointer capture, and hit sizing; composes dragHandlers,
 *  useDragPointerMove, and useAnchorKeyboard. Effect registration order
 *  (suppress-drag, pointermove, keyboard) matches the original component. */
export type UseOverlayDragArgs = Pick<
  OverlayContext,
  | 'landmarks'
  | 'detailedLipAnchors'
  | 'fineEyeContour'
  | 'fineBrowContour'
  | 'syncJawWithMouth'
  | 'syncBrowWithEyes'
  | 'onChange'
  | 'bodyRig'
  | 'bodyDragMode'
  | 'onBodyRigChange'
  | 'pupilSymmetry'
  | 'glassesSymmetric'
  | 'onDragStateChange'
  | 'selectionLocked'
  | 'selectedAnchorKey'
  | 'selectedBodyAnchorId'
  | 'pickingSecondaryMode'
  | 'onPickSecondaryAnchorKey'
  | 'editTarget'
  | 'zoom'
  | 'suppressDrag'
  | 'placingEyeStep'
  | 'onPlaceEyeClick'
  | 'onSelectAnchorKey'
  | 'onSelectBodyAnchor'
  | 'full'
> & {
  onHoverBodyAnchor?: (id: string | null) => void;
};

export function useOverlayDrag(args: UseOverlayDragArgs) {
  const {
    landmarks,
    detailedLipAnchors,
    fineEyeContour,
    fineBrowContour,
    syncJawWithMouth,
    syncBrowWithEyes,
    onChange,
    bodyRig,
    bodyDragMode,
    onBodyRigChange,
    pupilSymmetry,
    glassesSymmetric,
    onDragStateChange,
    selectionLocked,
    selectedAnchorKey,
    selectedBodyAnchorId,
    pickingSecondaryMode,
    onPickSecondaryAnchorKey,
    editTarget,
    zoom,
    suppressDrag,
    placingEyeStep,
    onPlaceEyeClick,
    onSelectAnchorKey,
    onSelectBodyAnchor,
    onHoverBodyAnchor,
    full,
  } = args;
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
    bodyDragMode,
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
    bodyDragMode,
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

  const { invScale, touchHitR, hitRadius } = computeHitSizing(zoom, svgLayoutWidth);

  const clampPoint = (clientX: number, clientY: number): Point2D | null =>
    clampPointToStage(svgRef.current, clientX, clientY);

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

  const applySingleLandmarkEdit = (
    key: LandmarkKey,
    pt: Point2D,
    coincidentPartner?: LipAnchorRef | null
  ) => applySingleLandmarkEditPure(latestPropsRef.current, key, pt, coincidentPartner);

  const applyExtraLipAnchorEdit = (side: 'upper' | 'lower', index: number, pt: Point2D) =>
    applyExtraLipAnchorEditPure(latestPropsRef.current, side, index, pt);

  const applyContourExtraEdit = (field: ContourExtraField, index: number, pt: Point2D) =>
    applyContourExtraEditPure(latestPropsRef.current, field, index, pt);

  useEffect(() => {
    if (suppressDrag) {
      clearDragStateRef.current?.();
    }
  }, [suppressDrag]);

  const latestHoverBodyCbRef = useRef(onHoverBodyAnchor);
  latestHoverBodyCbRef.current = onHoverBodyAnchor;
  useEffect(() => {
    if (editTarget !== 'body') {
      latestHoverBodyCbRef.current?.(null);
      return;
    }
    latestHoverBodyCbRef.current?.(hoveredBodyLabel);
  }, [editTarget, hoveredBodyLabel]);
  useEffect(() => () => {
    latestHoverBodyCbRef.current?.(null);
  }, []);

  useDragPointerMove({
    syncJawWithMouth,
    syncBrowWithEyes,
    onChange,
    bodyRig,
    bodyDragMode,
    onBodyRigChange,
    pupilSymmetry,
    glassesSymmetric,
    onDragStateChange,
    clearDragStateRef,
    setDraggingKey,
    setDraggingMouthGroup,
    setDraggingFaceGroup,
    setDraggingEyeGroup,
    setResizingEye,
    setEyeResizeHud,
    setResizingIris,
    setIrisResizeHud,
    setRotatingMouth,
    setRotatingEye,
    setRotationHud,
    setDraggingBodyHandle,
    setDraggingPupil,
    setDraggingMaskHandle,
    setDraggingGlassesHandle,
    setGlassesHud,
    activeDragRef,
    latestPropsRef,
    invScale,
    clampPoint,
    releaseSvgPointer,
    applySingleLandmarkEdit,
    applyExtraLipAnchorEdit,
    applyContourExtraEdit,
  });

  const handlers = createDragHandlers({
    landmarks,
    editTarget,
    bodyRig,
    placingEyeStep,
    onPlaceEyeClick,
    selectedAnchorKey,
    onSelectAnchorKey,
    selectedBodyAnchorId,
    onSelectBodyAnchor,
    selectionLocked,
    pickingSecondaryMode,
    onPickSecondaryAnchorKey,
    suppressDrag,
    svgRef,
    setDraggingKey,
    setDraggingMouthGroup,
    setDraggingFaceGroup,
    setDraggingEyeGroup,
    setResizingEye,
    setEyeResizeHud,
    setResizingIris,
    setIrisResizeHud,
    setRotatingMouth,
    setRotatingEye,
    setRotationHud,
    setDraggingBodyHandle,
    setDraggingPupil,
    setDraggingMaskHandle,
    activeDragRef,
    latestPropsRef,
    full,
    clampPoint,
    captureSvgPointer,
  });

  useAnchorKeyboard({
    landmarks,
    editTarget,
    bodyRig,
    onBodyRigChange,
    placingEyeStep,
    selectedAnchorKey,
    onSelectAnchorKey,
    selectedBodyAnchorId,
    onSelectBodyAnchor,
    selectionLocked,
    pickingSecondaryMode,
    suppressDrag,
    latestPropsRef,
    applySingleLandmarkEdit,
    applyExtraLipAnchorEdit,
    applyContourExtraEdit,
    resolveBodyHandleAndPoint: handlers.resolveBodyHandleAndPoint,
  });

  return {
    svgRef,
    clearDragStateRef,
    activeDragRef,
    latestPropsRef,
    draggingKey,
    setDraggingKey,
    hoveredKey,
    setHoveredKey,
    draggingMouthGroup,
    setDraggingMouthGroup,
    hoveredMouthGroup,
    setHoveredMouthGroup,
    draggingFaceGroup,
    setDraggingFaceGroup,
    hoveredFaceGroup,
    setHoveredFaceGroup,
    draggingEyeGroup,
    setDraggingEyeGroup,
    hoveredEyeGroup,
    setHoveredEyeGroup,
    resizingEye,
    setResizingEye,
    hoveredEyeResize,
    setHoveredEyeResize,
    eyeResizeHud,
    setEyeResizeHud,
    resizingIris,
    setResizingIris,
    hoveredIrisResize,
    setHoveredIrisResize,
    irisResizeHud,
    setIrisResizeHud,
    rotatingMouth,
    setRotatingMouth,
    hoveredMouthRotate,
    setHoveredMouthRotate,
    rotatingEye,
    setRotatingEye,
    hoveredEyeRotate,
    setHoveredEyeRotate,
    rotationHud,
    setRotationHud,
    draggingBodyHandle,
    setDraggingBodyHandle,
    hoveredBodyLabel,
    setHoveredBodyLabel,
    draggingPupil,
    setDraggingPupil,
    hoveredPupil,
    setHoveredPupil,
    draggingMaskHandle,
    setDraggingMaskHandle,
    hoveredMaskHandle,
    setHoveredMaskHandle,
    draggingGlassesHandle,
    setDraggingGlassesHandle,
    hoveredGlassesHandle,
    setHoveredGlassesHandle,
    glassesHud,
    setGlassesHud,
    svgLayoutWidth,
    invScale,
    touchHitR,
    hitRadius,
    clampPoint,
    captureSvgPointer,
    releaseSvgPointer,
    applySingleLandmarkEdit,
    applyExtraLipAnchorEdit,
    applyContourExtraEdit,
    ...handlers,
  };
}
