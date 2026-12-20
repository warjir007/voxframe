import {
  computeEyeMaskBezier,
  getEyeCustomConfig,
} from '../../../../core/anchorStorage';
import { type Point2D } from '../../../../core/types';
import {
  eyeMaskBezierToSvgPath,
  buildSmoothClosedPath,
  buildSmoothOpenPath,
} from '../overlayPaths';
import type {
  EyeMaskHandleKind,
  OverlayContext,
} from './types';

/** Eyes overlay: inter-eye bridge, orbit/mask/pupil/resize handles, fine eye/iris/brow contours, per-eye rotate handles. Presentational: all state/handlers arrive via the typed ctx slice. */
export interface EyesOverlayProps {
  ctx: Pick<
  OverlayContext,
  | 'landmarks'
  | 'eyeRigAnchors'
  | 'placingEyeStep'
  | 'selectedAnchorKey'
  | 'onSelectAnchorKey'
  | 'onFocusPoint'
  | 'insertEyePointMode'
  | 'onInsertEyePoint'
  | 'insertHiddenLidPointMode'
  | 'onInsertHiddenLidPoint'
  | 'insertBrowPointMode'
  | 'onInsertBrowPoint'
  | 'fadeEyes'
  | 'hoveredKey'
  | 'setHoveredKey'
  | 'draggingEyeGroup'
  | 'hoveredEyeGroup'
  | 'setHoveredEyeGroup'
  | 'resizingEye'
  | 'hoveredEyeResize'
  | 'setHoveredEyeResize'
  | 'resizingIris'
  | 'hoveredIrisResize'
  | 'setHoveredIrisResize'
  | 'rotatingEye'
  | 'hoveredEyeRotate'
  | 'setHoveredEyeRotate'
  | 'draggingPupil'
  | 'hoveredPupil'
  | 'setHoveredPupil'
  | 'draggingMaskHandle'
  | 'hoveredMaskHandle'
  | 'setHoveredMaskHandle'
  | 'full'
  | 'invScale'
  | 'hitRadius'
  | 'clampPoint'
  | 'startEyeGroupDrag'
  | 'startEyeResizeDrag'
  | 'startIrisResizeDrag'
  | 'startPupilDrag'
  | 'startMaskHandleDrag'
  | 'startEyeRotateDrag'
  | 'isLeftNative'
  | 'isRightNative'
  | 'showFineEyeNodes'
  | 'showFineIrisNodes'
  | 'showFineBrowNodes'
  | 'showHiddenLidNodes'
  | 'leftEllipse'
  | 'rightEllipse'
  | 'eyeMidX'
  | 'eyeMidY'
  | 'bothEyesRotateHandlePt'
  | 'leftEyeRotateHandlePt'
  | 'rightEyeRotateHandlePt'
  | 'leftEyeGroupActive'
  | 'rightEyeGroupActive'
  | 'bothEyesActive'
  | 'leftOrbitR'
  | 'rightOrbitR'
  | 'leftIrisScale'
  | 'rightIrisScale'
  | 'leftIrisPreviewR'
  | 'rightIrisPreviewR'
  | 'leftResizeHandlePt'
  | 'rightResizeHandlePt'
  | 'leftIrisHandlePt'
  | 'rightIrisHandlePt'
  | 'clampedPartOpacity'
  | 'isPartFaded'
  | 'isEyesTabActive'
  | 'isLeftEyeTabActive'
  | 'isRightEyeTabActive'
  | 'isBrowsTabActive'
  | 'partOpacity'
  | 'eyeFadeMult'
>;
}

export function EyesOverlay({ ctx }: EyesOverlayProps) {
  const {
    landmarks,
    eyeRigAnchors,
    placingEyeStep,
    selectedAnchorKey,
    onSelectAnchorKey,
    onFocusPoint,
    insertEyePointMode,
    onInsertEyePoint,
    insertHiddenLidPointMode,
    onInsertHiddenLidPoint,
    insertBrowPointMode,
    onInsertBrowPoint,
    fadeEyes,
    hoveredKey,
    setHoveredKey,
    draggingEyeGroup,
    hoveredEyeGroup,
    setHoveredEyeGroup,
    resizingEye,
    hoveredEyeResize,
    setHoveredEyeResize,
    resizingIris,
    hoveredIrisResize,
    setHoveredIrisResize,
    rotatingEye,
    hoveredEyeRotate,
    setHoveredEyeRotate,
    draggingPupil,
    hoveredPupil,
    setHoveredPupil,
    draggingMaskHandle,
    hoveredMaskHandle,
    setHoveredMaskHandle,
    full,
    invScale,
    hitRadius,
    clampPoint,
    startEyeGroupDrag,
    startEyeResizeDrag,
    startIrisResizeDrag,
    startPupilDrag,
    startMaskHandleDrag,
    startEyeRotateDrag,
    isLeftNative,
    isRightNative,
    showFineEyeNodes,
    showFineIrisNodes,
    showFineBrowNodes,
    showHiddenLidNodes,
    leftEllipse,
    rightEllipse,
    eyeMidX,
    eyeMidY,
    bothEyesRotateHandlePt,
    leftEyeRotateHandlePt,
    rightEyeRotateHandlePt,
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
    clampedPartOpacity,
    isPartFaded,
    isEyesTabActive,
    isLeftEyeTabActive,
    isRightEyeTabActive,
    isBrowsTabActive,
    partOpacity,
    eyeFadeMult,
  } = ctx;
  return (
    <>
          {/* Inter-eye bridge + whole-eyes drag & rotate handles (only when Eye Rig is activated) */}
          {eyeRigAnchors && (
          <g opacity={partOpacity(isEyesTabActive) * eyeFadeMult} style={{display:isEyesTabActive?undefined:'none'}} pointerEvents={fadeEyes||!isEyesTabActive ? 'none' : undefined}>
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
          <g key={side} opacity={eyeSideOpacity * eyeFadeMult} style={{display:eyePartActive?undefined:'none'}} pointerEvents={fadeEyes||!eyePartActive ? 'none' : undefined}>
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
                  onFocusPoint?.(center, 3);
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
                      onFocusPoint?.(center, 3);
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
            opacity={partOpacity(isLeftEyeTabActive)} style={{display:isLeftEyeTabActive?undefined:'none'}}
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
            opacity={partOpacity(isRightEyeTabActive)} style={{display:isRightEyeTabActive?undefined:'none'}}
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
            const irisCx = (e.irisL.x + e.irisR.x + e.irisT.x + e.irisB.x) * 0.25;
            const irisCy = (e.irisL.y + e.irisR.y + e.irisT.y + e.irisB.y) * 0.25;
            const iDx = e.irisR.x - e.irisL.x;
            const iDy = e.irisR.y - e.irisL.y;
            const irisRx = Math.max(3, Math.hypot(iDx, iDy) * 0.5);
            const irisRy = Math.max(3, Math.hypot(e.irisB.x - e.irisT.x, e.irisB.y - e.irisT.y) * 0.5);
            const irisAngleDeg =
              (iDx < 0 ? Math.atan2(-iDy, -iDx) : Math.atan2(iDy, iDx)) * (180 / Math.PI);
            const irisRot =
              Math.abs(irisAngleDeg) > 0.2
                ? `rotate(${irisAngleDeg.toFixed(2)}, ${irisCx}, ${irisCy})`
                : undefined;
            return (
              <g key={`fine-eye-${e.side}`} opacity={partOpacity(e.activeTab) * eyeFadeMult} style={{display:e.activeTab?undefined:'none'}} pointerEvents={e.activeTab?undefined:'none'}>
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
                {(eyeRigAnchors || e.irisActive || e.isNative) && (() => {
                  const sideCfg = getEyeCustomConfig(landmarks, e.side);
                  const eyeOpenH = Math.max(4, Math.abs(e.bot.y - e.top.y));
                  const maxShiftX = e.isNative
                    ? Math.max(2.2, Math.min(span * 0.25, Math.max(span * 0.46 - irisRx * 0.62, span * 0.16)))
                    : Math.max(2, e.side === 'left' ? leftOrbitR - leftIrisPreviewR : rightOrbitR - rightIrisPreviewR);
                  const maxShiftY = e.isNative
                    ? Math.max(1.8, Math.min(eyeOpenH * 0.30, Math.max(eyeOpenH * 0.44 - irisRy * 0.40, eyeOpenH * 0.16)))
                    : maxShiftX;
                  const vecX = sideCfg.pupilOffsetX * maxShiftX;
                  const vecY = -sideCfg.pupilOffsetY * maxShiftY;
                  const hasVec = Math.abs(sideCfg.pupilOffsetX) > 0.02 || Math.abs(sideCfg.pupilOffsetY) > 0.02;
                  const shiftedIrisRot =
                    Math.abs(irisAngleDeg) > 0.2
                      ? `rotate(${irisAngleDeg.toFixed(2)}, ${irisCx + vecX}, ${irisCy + vecY})`
                      : undefined;
                  return (
                    <g pointerEvents="none">
                      <ellipse
                        cx={irisCx}
                        cy={irisCy}
                        rx={irisRx}
                        ry={irisRy}
                        transform={irisRot}
                        fill={e.isNative && !isPartFaded ? 'rgba(6, 182, 212, 0.06)' : 'none'}
                        stroke={e.irisActive || e.isNative ? 'rgba(34, 211, 238, 0.92)' : 'rgba(56, 189, 248, 0.65)'}
                        strokeWidth={(e.irisActive || e.isNative ? 1.8 : 1.3) * invScale}
                        strokeDasharray={e.irisActive || e.isNative ? `${3.5 * invScale} ${2.5 * invScale}` : undefined}
                      />
                      {e.isNative && (
                        <>
                          <line
                            x1={irisCx - 3.6 * invScale}
                            y1={irisCy}
                            x2={irisCx + 3.6 * invScale}
                            y2={irisCy}
                            stroke="rgba(34, 211, 238, 0.85)"
                            strokeWidth={1.2 * invScale}
                          />
                          <line
                            x1={irisCx}
                            y1={irisCy - 3.6 * invScale}
                            x2={irisCx}
                            y2={irisCy + 3.6 * invScale}
                            stroke="rgba(34, 211, 238, 0.85)"
                            strokeWidth={1.2 * invScale}
                          />
                          {hasVec && (
                            <>
                              <ellipse
                                cx={irisCx + vecX}
                                cy={irisCy + vecY}
                                rx={irisRx}
                                ry={irisRy}
                                transform={shiftedIrisRot}
                                fill="none"
                                stroke="rgba(16, 185, 129, 0.85)"
                                strokeWidth={1.5 * invScale}
                                strokeDasharray={`${3 * invScale} ${2.5 * invScale}`}
                              />
                              <line
                                x1={irisCx}
                                y1={irisCy}
                                x2={irisCx + vecX}
                                y2={irisCy + vecY}
                                stroke="rgba(16, 185, 129, 0.92)"
                                strokeWidth={1.8 * invScale}
                                strokeLinecap="round"
                              />
                              <circle
                                cx={irisCx + vecX}
                                cy={irisCy + vecY}
                                r={2.8 * invScale}
                                fill="#10b981"
                                stroke="#ffffff"
                                strokeWidth={1.1 * invScale}
                              />
                            </>
                          )}
                        </>
                      )}
                    </g>
                  );
                })()}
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
                opacity={partOpacity(isBrowsTabActive) * eyeFadeMult}
                style={{display:isBrowsTabActive?undefined:'none'}}
                pointerEvents={fadeEyes||!isBrowsTabActive ? 'none' : undefined}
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
              <g key={target} opacity={partOpacity(sideActive)} style={{display:sideActive?undefined:'none'}} pointerEvents={sideActive?undefined:'none'}>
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
    </>
  );
}
