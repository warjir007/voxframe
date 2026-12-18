import {
  getFaceContourOrderedPoints,
  resolveContourPointByKey,
} from '../../../lib/anchorStorage';
import {
  buildSmoothClosedPath,
  buildSmoothOpenPath,
} from '../overlayPaths';
import type { OverlayContext } from './types';

/** Face contour + hair splines, A-B insertion guide, drag alignment crosshair. Presentational: all state/handlers arrive via the typed ctx slice. */
export interface ContourOverlayProps {
  ctx: Pick<
  OverlayContext,
  | 'landmarks'
  | 'activeOrganTab'
  | 'selectedAnchorKey'
  | 'secondaryAnchorKey'
  | 'onFocusPoint'
  | 'insertFacePointMode'
  | 'onInsertFacePoint'
  | 'draggingKey'
  | 'draggingFaceGroup'
  | 'hoveredFaceGroup'
  | 'setHoveredFaceGroup'
  | 'full'
  | 'invScale'
  | 'clampPoint'
  | 'handleFaceGroupPointerDown'
  | 'isFaceTabActive'
  | 'isHairTabActive'
  | 'partOpacity'
>;
}

export function ContourOverlay({ ctx }: ContourOverlayProps) {
  const {
    landmarks,
    activeOrganTab,
    selectedAnchorKey,
    secondaryAnchorKey,
    onFocusPoint,
    insertFacePointMode,
    onInsertFacePoint,
    draggingKey,
    draggingFaceGroup,
    hoveredFaceGroup,
    setHoveredFaceGroup,
    full,
    invScale,
    clampPoint,
    handleFaceGroupPointerDown,
    isFaceTabActive,
    isHairTabActive,
    partOpacity,
  } = ctx;
  return (
    <>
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
    </>
  );
}
