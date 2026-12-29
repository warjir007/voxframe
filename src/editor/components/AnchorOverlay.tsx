import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { resolveFullLandmarks } from '../../core/anchorStorage';
import {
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
} from '../lib/anchorTransforms';
import type {
  BodyRigState,
  FaceLandmarks,
  Point2D,
  PupilSymmetryMode,
} from '../../core/types';
import { AnchorsOverlay } from './anchor-editor/overlay/AnchorsOverlay';
import { BodyOverlay } from './anchor-editor/overlay/BodyOverlay';
import { ContourOverlay } from './anchor-editor/overlay/ContourOverlay';
import { EyesOverlay } from './anchor-editor/overlay/EyesOverlay';
import { GlassesOverlay } from './anchor-editor/overlay/GlassesOverlay';
import { HeadSphereOverlay } from './anchor-editor/overlay/HeadSphereOverlay';
import { HudOverlay } from './anchor-editor/overlay/HudOverlay';
import { MouthOverlay } from './anchor-editor/overlay/MouthOverlay';
import { deriveFaceGeometry, deriveTabOpacity } from './anchor-editor/overlay/geometry';
import type { OverlayContext } from './anchor-editor/overlay/types';
import { useOverlayDrag } from './anchor-editor/overlay/useOverlayDrag';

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
  bodyDragMode?: 'setup' | 'ik' | 'preview';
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
  onHoverBodyAnchor?: (id: string | null) => void;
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
  autoFadeEnabled?: boolean;
  autoFadeDelayMs?: number;
  previewHold?: boolean;
}

/** Anchor editing overlay shell. Interaction state/drag logic lives in
 *  anchor-editor/overlay/useOverlayDrag (+ dragHandlers, useDragPointerMove,
 *  useAnchorKeyboard); derived geometry in overlay/geometry; each SVG region
 *  is a presentational component receiving a typed ctx slice. This shell
 *  only wires props -> drag state -> geometry -> region composition, keeping
 *  the original render order (eyes, mouth, contour, anchors, HUDs, glasses)
 *  and mobile-first hit areas / nearest-anchor capture. */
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
  onHoverBodyAnchor,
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
  autoFadeEnabled = true,
  autoFadeDelayMs = 1800,
  previewHold = false,
}: AnchorOverlayProps) {
  const full = useMemo(() => resolveFullLandmarks(landmarks), [landmarks]);

  // Auto-fade for clean preview: anchors ease down after idle, snap back on
  // any activity (touch/hover/drag/keyboard/tab/selection change). The
  // selected anchor keeps full opacity via AnchorsOverlay nodeOpacity.
  const [idleFaded, setIdleFaded] = useState(false);
  const fadeTimerRef = useRef<number | null>(null);
  const reducedMotion = useMemo(
    () => typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches,
    []
  );
  const wakeAnchors = useCallback(() => {
    setIdleFaded(false);
    if (fadeTimerRef.current) window.clearTimeout(fadeTimerRef.current);
    if (autoFadeEnabled) {
      fadeTimerRef.current = window.setTimeout(() => setIdleFaded(true), autoFadeDelayMs);
    }
  }, [autoFadeEnabled, autoFadeDelayMs]);
  useEffect(() => { wakeAnchors(); return () => { if (fadeTimerRef.current) window.clearTimeout(fadeTimerRef.current); }; }, [wakeAnchors, activeOrganTab, selectedAnchorKey, selectedBodyAnchorId]);
  useEffect(() => {
    const onKey = () => wakeAnchors();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [wakeAnchors]);

  const drag = useOverlayDrag({
    landmarks, detailedLipAnchors, fineEyeContour, fineBrowContour,
    syncJawWithMouth, syncBrowWithEyes, onChange, bodyRig, bodyDragMode,
    onBodyRigChange, pupilSymmetry, glassesSymmetric, onDragStateChange,
    selectionLocked, selectedAnchorKey, selectedBodyAnchorId, pickingSecondaryMode,
    onPickSecondaryAnchorKey, editTarget, zoom, suppressDrag,
    placingEyeStep, onPlaceEyeClick, onSelectAnchorKey, onSelectBodyAnchor,
    onHoverBodyAnchor,
    full,
  });
  const {
    svgRef, clearDragStateRef, draggingKey, setDraggingKey,
    hoveredKey, setHoveredKey, draggingMouthGroup, setDraggingMouthGroup,
    hoveredMouthGroup, setHoveredMouthGroup, draggingFaceGroup, setDraggingFaceGroup,
    hoveredFaceGroup, setHoveredFaceGroup, draggingEyeGroup, setDraggingEyeGroup,
    hoveredEyeGroup, setHoveredEyeGroup, resizingEye, setResizingEye,
    hoveredEyeResize, setHoveredEyeResize, eyeResizeHud, setEyeResizeHud,
    resizingIris, setResizingIris, hoveredIrisResize, setHoveredIrisResize,
    irisResizeHud, setIrisResizeHud, rotatingMouth, setRotatingMouth,
    hoveredMouthRotate, setHoveredMouthRotate, rotatingEye, setRotatingEye,
    hoveredEyeRotate, setHoveredEyeRotate, rotationHud, setRotationHud,
    draggingBodyHandle, setDraggingBodyHandle, hoveredBodyLabel, setHoveredBodyLabel,
    draggingPupil, setDraggingPupil, hoveredPupil, setHoveredPupil,
    draggingMaskHandle, setDraggingMaskHandle, hoveredMaskHandle, setHoveredMaskHandle,
    draggingGlassesHandle, setDraggingGlassesHandle, hoveredGlassesHandle, setHoveredGlassesHandle,
    glassesHud, setGlassesHud, svgLayoutWidth, activeDragRef,
    latestPropsRef, invScale, touchHitR, hitRadius,
    clampPoint, captureSvgPointer, releaseSvgPointer, applySingleLandmarkEdit,
    applyExtraLipAnchorEdit, applyContourExtraEdit, startEyeGroupDrag, startEyeResizeDrag,
    startIrisResizeDrag, startPupilDrag, startMaskHandleDrag, resolveBodyHandleAndPoint,
    startLockedFaceKeyDrag, handleSvgBackdropPointerDown, handlePointerDown, handleExtraLipPointerDown,
    handleContourExtraPointerDown, handleMouthGroupPointerDown, handleFaceGroupPointerDown, startMouthRotateDrag,
    startEyeRotateDrag, handleBodyPointerDown, handleNearestAnchorPointerDownCapture,
  } = drag;

  const isAnyDragging = Boolean(draggingKey || draggingMouthGroup || draggingFaceGroup || draggingEyeGroup || resizingEye || resizingIris || rotatingMouth || rotatingEye || draggingBodyHandle || draggingPupil || draggingMaskHandle || draggingGlassesHandle);
  const targetPartOpacity = previewHold
    ? 0.05
    : isAnyDragging
      ? Math.min(activePartOpacity, 0.2)
      : idleFaded && autoFadeEnabled
        ? Math.min(activePartOpacity, 0.12)
        : activePartOpacity;
  // Ease opacity changes (idle fade / wake / drag) over ~260ms instead of
  // snapping; instant when the user prefers reduced motion.
  const [effectivePartOpacity, setEffectivePartOpacity] = useState(targetPartOpacity);
  const opacityAnimRef = useRef<number | null>(null);
  useEffect(() => {
    if (reducedMotion) { setEffectivePartOpacity(targetPartOpacity); return; }
    const from = effectivePartOpacity;
    if (Math.abs(from - targetPartOpacity) < 0.005) return;
    const start = performance.now();
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / 260);
      const eased = 1 - Math.pow(1 - t, 3);
      setEffectivePartOpacity(from + (targetPartOpacity - from) * eased);
      if (t < 1) opacityAnimRef.current = requestAnimationFrame(tick);
    };
    opacityAnimRef.current = requestAnimationFrame(tick);
    return () => { if (opacityAnimRef.current) cancelAnimationFrame(opacityAnimRef.current); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [targetPartOpacity, reducedMotion]);
  const {
    leftEyeCfg, rightEyeCfg, isLeftNative, isRightNative,
    anyNativeEye, showFineEyeNodes, showFineIrisNodes, showFineBrowNodes,
    showHiddenLidNodes, visibleAnchors, lipRingPath, upperLipCurvePath,
    lowerLipCurvePath, coincidentSummary, hasCoincidentLipPairs, mouthCenterX,
    mouthCenterY, mouthGroupActive, leftEllipse, rightEllipse,
    eyeMidX, eyeMidY, bothEyesRotateHandlePt, leftEyeRotateHandlePt,
    rightEyeRotateHandlePt, mouthAxisDx, mouthAxisDy, mouthAxisLen,
    mouthRotateHandlePt, leftEyeGroupActive, rightEyeGroupActive, bothEyesActive,
    leftOrbitR, rightOrbitR, leftIrisScale, rightIrisScale,
    leftIrisPreviewR, rightIrisPreviewR, leftResizeHandlePt, rightResizeHandlePt,
    leftIrisHandlePt, rightIrisHandlePt, leftBrowRx, rightBrowRx,
    clampedPartOpacity, isPartFaded,
  } = deriveFaceGeometry({
    landmarks, full, detailedLipAnchors, eyeRigAnchors,
    fineEyeContour, fineBrowContour, invScale, draggingMouthGroup,
    hoveredMouthGroup, draggingEyeGroup, hoveredEyeGroup, rotatingEye,
    hoveredEyeRotate, activePartOpacity: effectivePartOpacity,
  });

  const {
    isAllTab, isMouthTabActive, isEyesTabActive, isLeftEyeTabActive,
    isRightEyeTabActive, isBrowsTabActive, isFaceTabActive, isHairTabActive,
    isChinTabActive, isGlassesTabActive, partOpacity, eyeFadeMult,
    mouthFadeMult,
  } = deriveTabOpacity({
    activeOrganTab,
    activeEyeTarget,
    isolateGlasses,
    clampedPartOpacity,
    fadeEyes,
    fadeMouth,
  });

  const ctx: OverlayContext = {
    landmarks, zoom, detailedLipAnchors, eyeRigAnchors,
    syncJawWithMouth, syncBrowWithEyes, onChange, editTarget,
    bodyRig, bodyDragMode, show21HandKeypoints, onBodyRigChange,
    placingEyeStep, onPlaceEyeClick, pupilSymmetry, isolateGlasses,
    glassesSymmetric, activeOrganTab, activeEyeTarget, activePartOpacity,
    selectedAnchorKey, onSelectAnchorKey, selectedBodyAnchorId, onSelectBodyAnchor,
    selectionLocked, secondaryAnchorKey, pickingSecondaryMode, compatibleSecondaryKeys,
    onPickSecondaryAnchorKey, onFocusPoint, onDragStateChange, suppressDrag,
    onBackdropDoubleClick, insertLipPointMode, onInsertLipPoint, fineEyeContour,
    insertEyePointMode, onInsertEyePoint, insertHiddenLidPointMode, onInsertHiddenLidPoint,
    fineBrowContour, insertBrowPointMode, onInsertBrowPoint, insertFacePointMode,
    onInsertFacePoint, fadeEyes, fadeMouth, svgRef,
    clearDragStateRef, draggingKey, setDraggingKey, hoveredKey,
    setHoveredKey, draggingMouthGroup, setDraggingMouthGroup, hoveredMouthGroup,
    setHoveredMouthGroup, draggingFaceGroup, setDraggingFaceGroup, hoveredFaceGroup,
    setHoveredFaceGroup, draggingEyeGroup, setDraggingEyeGroup, hoveredEyeGroup,
    setHoveredEyeGroup, resizingEye, setResizingEye, hoveredEyeResize,
    setHoveredEyeResize, eyeResizeHud, setEyeResizeHud, resizingIris,
    setResizingIris, hoveredIrisResize, setHoveredIrisResize, irisResizeHud,
    setIrisResizeHud, rotatingMouth, setRotatingMouth, hoveredMouthRotate,
    setHoveredMouthRotate, rotatingEye, setRotatingEye, hoveredEyeRotate,
    setHoveredEyeRotate, rotationHud, setRotationHud, draggingBodyHandle,
    setDraggingBodyHandle, hoveredBodyLabel, setHoveredBodyLabel, draggingPupil,
    setDraggingPupil, hoveredPupil, setHoveredPupil, draggingMaskHandle,
    setDraggingMaskHandle, hoveredMaskHandle, setHoveredMaskHandle, draggingGlassesHandle,
    setDraggingGlassesHandle, hoveredGlassesHandle, setHoveredGlassesHandle, glassesHud,
    setGlassesHud, svgLayoutWidth, activeDragRef, latestPropsRef,
    full, invScale, touchHitR, hitRadius,
    clampPoint, captureSvgPointer, releaseSvgPointer, applySingleLandmarkEdit,
    applyExtraLipAnchorEdit, applyContourExtraEdit, startEyeGroupDrag, startEyeResizeDrag,
    startIrisResizeDrag, startPupilDrag, startMaskHandleDrag, resolveBodyHandleAndPoint,
    startLockedFaceKeyDrag, handleSvgBackdropPointerDown, handlePointerDown, handleExtraLipPointerDown,
    handleContourExtraPointerDown, handleMouthGroupPointerDown, handleFaceGroupPointerDown, startMouthRotateDrag,
    startEyeRotateDrag, handleBodyPointerDown, handleNearestAnchorPointerDownCapture, leftEyeCfg,
    rightEyeCfg, isLeftNative, isRightNative, anyNativeEye,
    showFineEyeNodes, showFineIrisNodes, showFineBrowNodes, showHiddenLidNodes,
    visibleAnchors, lipRingPath, upperLipCurvePath, lowerLipCurvePath,
    coincidentSummary, hasCoincidentLipPairs, mouthCenterX, mouthCenterY,
    mouthGroupActive, leftEllipse, rightEllipse, eyeMidX,
    eyeMidY, bothEyesRotateHandlePt, leftEyeRotateHandlePt, rightEyeRotateHandlePt,
    mouthRotateHandlePt, leftEyeGroupActive, rightEyeGroupActive, bothEyesActive,
    leftOrbitR, rightOrbitR, leftIrisScale, rightIrisScale,
    leftIrisPreviewR, rightIrisPreviewR, leftResizeHandlePt, rightResizeHandlePt,
    leftIrisHandlePt, rightIrisHandlePt, leftBrowRx, rightBrowRx,
    clampedPartOpacity, isPartFaded, isAllTab, isMouthTabActive,
    isEyesTabActive, isLeftEyeTabActive, isRightEyeTabActive, isBrowsTabActive,
    isFaceTabActive, isHairTabActive, isChinTabActive, isGlassesTabActive,
    partOpacity, eyeFadeMult, mouthFadeMult, mouthAxisDx,
    mouthAxisDy, mouthAxisLen,
  };

  if (editTarget === 'body' && bodyRig) {
    return (
      <div
        className="absolute inset-0"
        style={{
          opacity: previewHold ? 0 : 1,
          pointerEvents: previewHold ? 'none' : undefined,
          transition: reducedMotion ? 'none' : 'opacity 220ms ease-out',
        }}
        onPointerDownCapture={wakeAnchors}
      >
        <BodyOverlay ctx={ctx} />
      </div>
    );
  }

  return (
    <svg
      ref={svgRef}
      viewBox="0 0 1000 1000"
      preserveAspectRatio="none"
      onPointerDown={handleSvgBackdropPointerDown}
      onPointerDownCapture={(e) => { wakeAnchors(); handleNearestAnchorPointerDownCapture(e); }}
      onPointerMove={() => { if (idleFaded) wakeAnchors(); }}
      onPointerEnter={wakeAnchors}
      role="application"
      aria-label="面部锚点编辑画布：拖拽锚点移动，方向键微调选中锚点（Shift 粗调），Esc 取消选中"
      style={{
        opacity: previewHold ? 0 : 1,
        pointerEvents: previewHold ? 'none' : undefined,
        transition: reducedMotion ? 'none' : 'opacity 220ms ease-out',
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
          <EyesOverlay ctx={ctx} />
          <MouthOverlay ctx={ctx} />
          <ContourOverlay ctx={ctx} />
          <AnchorsOverlay ctx={ctx} />
          <HudOverlay ctx={ctx} />
          <HeadSphereOverlay
            landmarks={landmarks}
            invScale={invScale}
            clampPoint={clampPoint}
            onChange={onChange}
            onDragStateChange={onDragStateChange}
            suppressDrag={suppressDrag}
          />
        </>
      )}

      <GlassesOverlay ctx={ctx} />
    </svg>
  );
});
