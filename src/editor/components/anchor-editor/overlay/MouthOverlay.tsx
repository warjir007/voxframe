import { deriveNasolabialAnchors, getNasolabialConfig, getThroatConfig, sanitizeNasolabialApple, sanitizeNasolabialPoints } from '../../../../core/anchorStorage';
import { buildSmoothOpenPath } from '../overlayPaths';
import type { OverlayContext } from './types';

/** Mouth overlay: lip wireframe/group drag, mouth rotate handle, jaw/throat axis, perspective yaw indicator. Presentational: all state/handlers arrive via the typed ctx slice. */
export interface MouthOverlayProps {
  ctx: Pick<
  OverlayContext,
  | 'landmarks'
  | 'detailedLipAnchors'
  | 'activeOrganTab'
  | 'selectedAnchorKey'
  | 'onFocusPoint'
  | 'insertLipPointMode'
  | 'onInsertLipPoint'
  | 'fadeMouth'
  | 'setHoveredMouthGroup'
  | 'rotatingMouth'
  | 'hoveredMouthRotate'
  | 'setHoveredMouthRotate'
  | 'full'
  | 'invScale'
  | 'hitRadius'
  | 'clampPoint'
  | 'handleMouthGroupPointerDown'
  | 'startMouthRotateDrag'
  | 'lipRingPath'
  | 'upperLipCurvePath'
  | 'lowerLipCurvePath'
  | 'hasCoincidentLipPairs'
  | 'mouthCenterX'
  | 'mouthCenterY'
  | 'mouthGroupActive'
  | 'mouthRotateHandlePt'
  | 'isPartFaded'
  | 'isMouthTabActive'
  | 'isChinTabActive'
  | 'partOpacity'
  | 'mouthFadeMult'
  | 'mouthAxisDx'
  | 'mouthAxisDy'
  | 'mouthAxisLen'
  | 'handleContourExtraPointerDown'
  | 'handlePointerDown'
  | 'onSelectAnchorKey'
>;
}

export function MouthOverlay({ ctx }: MouthOverlayProps) {
  const {
    landmarks,
    detailedLipAnchors,
    activeOrganTab,
    selectedAnchorKey,
    onFocusPoint,
    insertLipPointMode,
    onInsertLipPoint,
    fadeMouth,
    setHoveredMouthGroup,
    rotatingMouth,
    hoveredMouthRotate,
    setHoveredMouthRotate,
    full,
    invScale,
    hitRadius,
    clampPoint,
    handleMouthGroupPointerDown,
    startMouthRotateDrag,
    lipRingPath,
    upperLipCurvePath,
    lowerLipCurvePath,
    hasCoincidentLipPairs,
    mouthCenterX,
    mouthCenterY,
    mouthGroupActive,
    mouthRotateHandlePt,
    isPartFaded,
    isMouthTabActive,
    isChinTabActive,
    partOpacity,
    mouthFadeMult,
    mouthAxisDx,
    mouthAxisDy,
    mouthAxisLen,
    handleContourExtraPointerDown,
    handlePointerDown,
    onSelectAnchorKey,
  } = ctx;
  return (
    <>
      {/* Lip wireframe / contour guide (draggable as a whole mouth group) */}
      <g opacity={partOpacity(isMouthTabActive) * mouthFadeMult} style={{display:isMouthTabActive?undefined:'none'}} pointerEvents={fadeMouth||!isMouthTabActive ? 'none' : undefined}>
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
        opacity={partOpacity(isChinTabActive) * mouthFadeMult}
        style={{display:isChinTabActive?undefined:'none'}}
        pointerEvents="none"
      />
      {isChinTabActive &&
        (() => {
          const throatCfg = getThroatConfig(landmarks);
          const jawDropEst = Math.max(24, full.chinBottom.y - full.lowerLip.y);
          const rx = Math.max(20, jawDropEst * 0.44 * throatCfg.radiusScale);
          const ry = Math.max(26, jawDropEst * 0.62 * throatCfg.radiusScale);
          const showZone = isChinTabActive;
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
          activeOrganTab === 'mouth') &&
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
            <g pointerEvents="none" opacity={partOpacity(isMouthTabActive) * mouthFadeMult}>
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
      {/* Nasolabial fold anchors （法令纹）: draggable L/R polylines, mouth tab only */}
      {isMouthTabActive && getNasolabialConfig(landmarks).enabled && (() => {
        const derived = deriveNasolabialAnchors(landmarks);
        const sides = [
          { field: 'nasolabialLeft' as const, pts: sanitizeNasolabialPoints(landmarks.nasolabialLeft), fallback: derived.nasolabialLeft, color: '#fbbf24' },
          { field: 'nasolabialRight' as const, pts: sanitizeNasolabialPoints(landmarks.nasolabialRight), fallback: derived.nasolabialRight, color: '#f59e0b' },
        ];
        return (
          <g opacity={partOpacity(isMouthTabActive) * mouthFadeMult}>
            {sides.map(({ field, pts, fallback, color }) => {
              const use = pts.length >= 2 ? pts : fallback;
              return (
                <g key={field}>
                  <path d={buildSmoothOpenPath(use)} fill="none" stroke={color} strokeWidth={2 * invScale} strokeDasharray={`${5 * invScale} ${4 * invScale}`} opacity={0.85} pointerEvents="none" />
                  {use.map((pt, i) => {
                    const key = `${field}:${i}`;
                    const sel = selectedAnchorKey === key;
                    return (
                      <g key={key}>
                        <circle cx={pt.x} cy={pt.y} r={hitRadius(18)} fill="transparent" style={{ cursor: 'grab', touchAction: 'none' }}
                          onPointerDown={(e) => { onSelectAnchorKey?.(key); handleContourExtraPointerDown(field, i, e); }} />
                        <circle cx={pt.x} cy={pt.y} r={(sel ? 7 : 5.5) * invScale} fill={sel ? '#fff7ed' : color} stroke="#78350f" strokeWidth={1.6 * invScale} pointerEvents="none" />
                      </g>
                    );
                  })}
                </g>
              );
            })}
            {/* Apple-cheek anchors （苹果肌）: pink single points, drag/keyboard via key channel */}
            {([
              { key: 'nasolabialAppleLeft' as const, pt: sanitizeNasolabialApple(landmarks.nasolabialAppleLeft) ?? derived.nasolabialAppleLeft },
              { key: 'nasolabialAppleRight' as const, pt: sanitizeNasolabialApple(landmarks.nasolabialAppleRight) ?? derived.nasolabialAppleRight },
            ]).map(({ key, pt }) => {
              const sel = selectedAnchorKey === key;
              return (
                <g key={key}>
                  <circle cx={pt.x} cy={pt.y} r={hitRadius(18)} fill="transparent" style={{ cursor: 'grab', touchAction: 'none' }}
                    onPointerDown={(e) => handlePointerDown(key, e)}>
                    <title>苹果肌</title>
                  </circle>
                  <circle cx={pt.x} cy={pt.y} r={(sel ? 7.5 : 6) * invScale} fill={sel ? '#fff1f2' : '#fb7185'} stroke="#881337" strokeWidth={1.6 * invScale} pointerEvents="none" />
                </g>
              );
            })}
          </g>
        );
      })()}
    </>
  );
}
