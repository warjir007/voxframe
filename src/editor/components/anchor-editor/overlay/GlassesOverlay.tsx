import {
  cloneLandmarks,
  getGlassesConfig,
} from '../../../../core/anchorStorage';
import { type Point2D } from '../../../../core/types';
import type { OverlayContext } from './types';

/** Glasses frame layer: protection mask, lens boundaries, center/width/height/rim calibration handles, drag HUD. Presentational: all state/handlers arrive via the typed ctx slice. */
export interface GlassesOverlayProps {
  ctx: Pick<
  OverlayContext,
  | 'landmarks'
  | 'placingEyeStep'
  | 'isolateGlasses'
  | 'onFocusPoint'
  | 'draggingGlassesHandle'
  | 'setDraggingGlassesHandle'
  | 'hoveredGlassesHandle'
  | 'setHoveredGlassesHandle'
  | 'glassesHud'
  | 'activeDragRef'
  | 'invScale'
  | 'hitRadius'
  | 'clampPoint'
  | 'captureSvgPointer'
  | 'isPartFaded'
  | 'isGlassesTabActive'
  | 'partOpacity'
>;
}

export function GlassesOverlay({ ctx }: GlassesOverlayProps) {
  const {
    landmarks,
    placingEyeStep,
    isolateGlasses,
    onFocusPoint,
    draggingGlassesHandle,
    setDraggingGlassesHandle,
    hoveredGlassesHandle,
    setHoveredGlassesHandle,
    glassesHud,
    activeDragRef,
    invScale,
    hitRadius,
    clampPoint,
    captureSvgPointer,
    isPartFaded,
    isGlassesTabActive,
    partOpacity,
  } = ctx;
  return (
    <>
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

        const glassesPartOpacity = partOpacity(isGlassesTabActive);

        return (
          <g pointerEvents={isGlassesTabActive ? 'all' : 'none'} style={{display:isGlassesTabActive?undefined:'none'}} aria-hidden={!isGlassesTabActive}>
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
    </>
  );
}
