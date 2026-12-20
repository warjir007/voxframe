import React, { useEffect, useRef, useState } from 'react';
import {
  computeAnatomicalPivotFromLandmarks,
  DEFAULT_CAPSULE_STRAIGHT,
  DEFAULT_HEAD_SPHERE_DEPTH,
  DEFAULT_HEAD_SPHERE_FEATHER,
} from '../../../../core/anchorStorage';
import type { FaceLandmarks, HeadSphereConfig, Point2D } from '../../../../core/types';

type SphereHandle = 'move' | 'top' | 'bottom' | 'left' | 'right' | 'pivot';

export interface HeadSphereOverlayProps {
  landmarks: FaceLandmarks;
  invScale: number;
  clampPoint: (clientX: number, clientY: number) => Point2D | null;
  onChange: (updated: FaceLandmarks) => void;
  onDragStateChange?: (isDragging: boolean) => void;
  suppressDrag?: boolean;
}

const MIN_RADIUS = 28;
const MAX_RADIUS = 495;

function round1(v: number): number {
  return Math.round(v * 10) / 10;
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

function buildCapsuleSvgPath(rx: number, ry: number, capsuleStraight: number): string {
  const s = clamp(capsuleStraight, 0, 0.65);
  const halfShaft = ry * s;
  const capRy = Math.max(2, ry * (1 - s));
  return [
    `M ${rx} ${-halfShaft}`,
    `L ${rx} ${halfShaft}`,
    `A ${rx} ${capRy} 0 0 1 ${-rx} ${halfShaft}`,
    `L ${-rx} ${-halfShaft}`,
    `A ${rx} ${capRy} 0 0 1 ${rx} ${-halfShaft}`,
    'Z',
  ].join(' ');
}

/**
 * Interactive 3D Head Sphere / Rigid Capsule fitting overlay inside the 0..1000 SVG canvas.
 * Handles operate in the capsule's own tilted coordinate axis so tilted portraits
 * resize snugly without skewing; drag the center or rim to move; drag the emerald
 * diamond to seat the cervical neck rotation pivot.
 */
export function HeadSphereOverlay({
  landmarks,
  invScale,
  clampPoint,
  onChange,
  onDragStateChange,
  suppressDrag = false,
}: HeadSphereOverlayProps) {
  const hs = landmarks.headSphere;
  const [dragging, setDragging] = useState<SphereHandle | null>(null);
  const [hovered, setHovered] = useState<SphereHandle | null>(null);

  const dragRef = useRef<{
    handle: SphereHandle;
    startPt: Point2D;
    startSphere: HeadSphereConfig;
  } | null>(null);
  const latestRef = useRef({ landmarks, clampPoint, onChange, onDragStateChange });
  latestRef.current = { landmarks, clampPoint, onChange, onDragStateChange };

  useEffect(() => {
    if (!dragging) return;

    const handleMove = (e: PointerEvent) => {
      const drag = dragRef.current;
      if (!drag) return;
      const pt = latestRef.current.clampPoint(e.clientX, e.clientY);
      if (!pt) return;
      const s = drag.startSphere;
      const tiltRad = ((s.headTiltDeg ?? 0) * Math.PI) / 180;
      const cosT = Math.cos(tiltRad);
      const sinT = Math.sin(tiltRad);
      // Local coordinates relative to start center (u right, v down along head axis)
      const dxC = pt.x - s.cx;
      const dyC = pt.y - s.cy;
      const localU = dxC * cosT + dyC * sinT;
      const localV = -dxC * sinT + dyC * cosT;

      let next: HeadSphereConfig = { ...s };

      if (drag.handle === 'move') {
        const dx = pt.x - drag.startPt.x;
        const dy = pt.y - drag.startPt.y;
        next.cx = round1(clamp(s.cx + dx, 0, 1000));
        next.cy = round1(clamp(s.cy + dy, 0, 1000));
      } else if (drag.handle === 'top') {
        const fixedBotV = s.ry;
        const newTopV = Math.min(localV, fixedBotV - MIN_RADIUS * 2);
        const newRy = clamp((fixedBotV - newTopV) * 0.5, MIN_RADIUS, MAX_RADIUS);
        const shiftV = fixedBotV - newRy;
        next.ry = round1(newRy);
        next.cx = round1(clamp(s.cx - shiftV * sinT, 0, 1000));
        next.cy = round1(clamp(s.cy + shiftV * cosT, 0, 1000));
      } else if (drag.handle === 'bottom') {
        const fixedTopV = -s.ry;
        const newBotV = Math.max(localV, fixedTopV + MIN_RADIUS * 2);
        const newRy = clamp((newBotV - fixedTopV) * 0.5, MIN_RADIUS, MAX_RADIUS);
        const shiftV = fixedTopV + newRy;
        next.ry = round1(newRy);
        next.cx = round1(clamp(s.cx - shiftV * sinT, 0, 1000));
        next.cy = round1(clamp(s.cy + shiftV * cosT, 0, 1000));
      } else if (drag.handle === 'left') {
        const fixedRightU = s.rx;
        const newLeftU = Math.min(localU, fixedRightU - MIN_RADIUS * 2);
        const newRx = clamp((fixedRightU - newLeftU) * 0.5, MIN_RADIUS, MAX_RADIUS);
        const shiftU = fixedRightU - newRx;
        next.rx = round1(newRx);
        next.cx = round1(clamp(s.cx + shiftU * cosT, 0, 1000));
        next.cy = round1(clamp(s.cy + shiftU * sinT, 0, 1000));
      } else if (drag.handle === 'right') {
        const fixedLeftU = -s.rx;
        const newRightU = Math.max(localU, fixedLeftU + MIN_RADIUS * 2);
        const newRx = clamp((newRightU - fixedLeftU) * 0.5, MIN_RADIUS, MAX_RADIUS);
        const shiftU = fixedLeftU + newRx;
        next.rx = round1(newRx);
        next.cx = round1(clamp(s.cx + shiftU * cosT, 0, 1000));
        next.cy = round1(clamp(s.cy + shiftU * sinT, 0, 1000));
      } else if (drag.handle === 'pivot') {
        next.pivotX = round1(clamp(pt.x, 0, 1000));
        next.pivotY = round1(clamp(pt.y, 0, 1000));
      }

      latestRef.current.onChange({
        ...latestRef.current.landmarks,
        headSphere: next,
      });
    };

    const handleUp = () => {
      dragRef.current = null;
      setDragging(null);
      latestRef.current.onDragStateChange?.(false);
    };

    window.addEventListener('pointermove', handleMove);
    window.addEventListener('pointerup', handleUp);
    window.addEventListener('pointercancel', handleUp);
    return () => {
      window.removeEventListener('pointermove', handleMove);
      window.removeEventListener('pointerup', handleUp);
      window.removeEventListener('pointercancel', handleUp);
    };
  }, [dragging]);

  if (!hs || !hs.enabled) return null;

  const { cx, cy, rx, ry } = hs;
  const isCapsule = hs.shape === 'capsule';
  const capsuleStraight = isCapsule ? hs.capsuleStraight ?? DEFAULT_CAPSULE_STRAIGHT : 0;
  const headTiltDeg = hs.headTiltDeg ?? 0;
  const tiltRad = (headTiltDeg * Math.PI) / 180;
  const cosT = Math.cos(tiltRad);
  const sinT = Math.sin(tiltRad);
  const depthScale = hs.depthScale ?? DEFAULT_HEAD_SPHERE_DEPTH;
  const fallbackPivot = computeAnatomicalPivotFromLandmarks(landmarks);
  const pivotX = typeof hs.pivotX === 'number' ? hs.pivotX : fallbackPivot.x;
  const pivotY = typeof hs.pivotY === 'number' ? hs.pivotY : fallbackPivot.y;

  const toWorld = (u: number, v: number): Point2D => ({
    x: clamp(cx + u * cosT - v * sinT, 0, 1000),
    y: clamp(cy + u * sinT + v * cosT, 0, 1000),
  });

  const startDrag = (handle: SphereHandle) => (e: React.PointerEvent<SVGElement>) => {
    if (suppressDrag || (e.pointerType === 'mouse' && e.button !== 0)) return;
    e.preventDefault();
    e.stopPropagation();
    const pt = clampPoint(e.clientX, e.clientY);
    if (!pt) return;
    dragRef.current = {
      handle,
      startPt: pt,
      startSphere: {
        enabled: true,
        cx,
        cy,
        rx,
        ry,
        depthScale,
        featherPx: hs.featherPx ?? DEFAULT_HEAD_SPHERE_FEATHER,
        maskMode: hs.maskMode ?? 'sphere',
        shape: hs.shape,
        capsuleStraight: hs.capsuleStraight,
        headTiltDeg: hs.headTiltDeg,
        meshDepthScale: hs.meshDepthScale,
        hairSway: hs.hairSway,
        meshData: hs.meshData,
        autoSource: hs.autoSource,
        pivotX,
        pivotY,
      },
    };
    setDragging(handle);
    onDragStateChange?.(true);
  };

  const handleR = 8.5 * invScale;
  const hitR = 26 * invScale;
  const strokeW = (dragging || hovered ? 3 : 2.3) * invScale;
  const isActive = dragging !== null || hovered !== null;

  const topPt = toWorld(0, -ry);
  const botPt = toWorld(0, ry);
  const leftPt = toWorld(-rx, 0);
  const rightPt = toWorld(rx, 0);

  const handles: Array<{
    id: SphereHandle;
    x: number;
    y: number;
    label: string;
    cursor: string;
  }> = [
    { id: 'top', x: topPt.x, y: topPt.y, label: '头顶', cursor: 'ns-resize' },
    { id: 'bottom', x: botPt.x, y: botPt.y, label: '下巴', cursor: 'ns-resize' },
    { id: 'left', x: leftPt.x, y: leftPt.y, label: '左缘', cursor: 'ew-resize' },
    { id: 'right', x: rightPt.x, y: rightPt.y, label: '右缘', cursor: 'ew-resize' },
  ];

  // Subtle 3D latitude & longitude wireframe arcs so the shape reads clearly as 3D.
  const meridianRx = rx * Math.max(0.28, Math.min(0.75, depthScale * 0.58));
  const latitudeRy = ry * Math.max(0.22, Math.min(0.55, depthScale * 0.34));
  const shaftHalf = ry * capsuleStraight;
  const accentColor = isCapsule ? '#67e8f9' : '#c4b5fd';
  const strokeColor = isCapsule
    ? isActive ? '#67e8f9' : 'rgba(34, 211, 238, 0.92)'
    : isActive ? '#c4b5fd' : 'rgba(167, 139, 250, 0.92)';
  const fillTint = 'none';
  const capsulePathD = isCapsule ? buildCapsuleSvgPath(rx, ry, capsuleStraight) : '';

  return (
    <g data-head-sphere-overlay="1">
      {/* Tilted local frame for main rigid capsule / sphere silhouette & guides */}
      <g transform={`translate(${cx} ${cy}) rotate(${headTiltDeg})`}>
        {isCapsule ? (
          <>
            <path
              d={capsulePathD}
              fill={fillTint}
              stroke={strokeColor}
              strokeWidth={strokeW}
              pointerEvents="none"
            />
            <path
              d={capsulePathD}
              fill="none"
              stroke="transparent"
              strokeWidth={22 * invScale}
              pointerEvents={suppressDrag ? 'none' : 'stroke'}
              className="cursor-move"
              onPointerDown={startDrag('move')}
              onPointerEnter={() => setHovered('move')}
              onPointerLeave={() => setHovered((h) => (h === 'move' ? null : h))}
            />
          </>
        ) : (
          <>
            <ellipse
              cx={0}
              cy={0}
              rx={rx}
              ry={ry}
              fill={fillTint}
              stroke={strokeColor}
              strokeWidth={strokeW}
              pointerEvents="none"
            />
            <ellipse
              cx={0}
              cy={0}
              rx={rx}
              ry={ry}
              fill="none"
              stroke="transparent"
              strokeWidth={22 * invScale}
              pointerEvents={suppressDrag ? 'none' : 'stroke'}
              className="cursor-move"
              onPointerDown={startDrag('move')}
              onPointerEnter={() => setHovered('move')}
              onPointerLeave={() => setHovered((h) => (h === 'move' ? null : h))}
            />
          </>
        )}

        {/* Subtle 3D latitude/longitude guides */}
        <g pointerEvents="none" opacity={isActive ? 0.68 : 0.44}>
          {isCapsule ? (
            <>
              {/* Meridian rigid capsule inner rib */}
              <path
                d={buildCapsuleSvgPath(meridianRx, ry, capsuleStraight)}
                fill="none"
                stroke={accentColor}
                strokeWidth={1.25 * invScale}
                strokeDasharray={`${5 * invScale} ${4 * invScale}`}
              />
              {/* Straight cylinder boundary rings separating dome caps from rigid shaft */}
              {shaftHalf > 4 && (
                <>
                  <line
                    x1={-rx}
                    y1={-shaftHalf}
                    x2={rx}
                    y2={-shaftHalf}
                    stroke={accentColor}
                    strokeWidth={1.2 * invScale}
                    strokeDasharray={`${4 * invScale} ${3 * invScale}`}
                  />
                  <line
                    x1={-rx}
                    y1={shaftHalf}
                    x2={rx}
                    y2={shaftHalf}
                    stroke={accentColor}
                    strokeWidth={1.2 * invScale}
                    strokeDasharray={`${4 * invScale} ${3 * invScale}`}
                  />
                </>
              )}
            </>
          ) : (
            <>
              <ellipse
                cx={0}
                cy={0}
                rx={meridianRx}
                ry={ry}
                fill="none"
                stroke={accentColor}
                strokeWidth={1.3 * invScale}
                strokeDasharray={`${5 * invScale} ${4 * invScale}`}
              />
              <ellipse
                cx={0}
                cy={0}
                rx={rx}
                ry={latitudeRy}
                fill="none"
                stroke={accentColor}
                strokeWidth={1.3 * invScale}
                strokeDasharray={`${5 * invScale} ${4 * invScale}`}
              />
            </>
          )}
          <line
            x1={0}
            y1={-ry}
            x2={0}
            y2={ry}
            stroke={accentColor}
            strokeWidth={1 * invScale}
            opacity={0.65}
          />
          <line
            x1={-rx}
            y1={0}
            x2={rx}
            y2={0}
            stroke={accentColor}
            strokeWidth={1 * invScale}
            opacity={0.65}
          />
        </g>
      </g>

      {/* Link line from capsule center down to neck rotation pivot */}
      <line
        x1={cx}
        y1={cy}
        x2={pivotX}
        y2={pivotY}
        stroke="rgba(52, 211, 153, 0.58)"
        strokeWidth={1.4 * invScale}
        strokeDasharray={`${4 * invScale} ${3 * invScale}`}
        pointerEvents="none"
      />

      {/* Center move handle */}
      <g
        pointerEvents={suppressDrag ? 'none' : 'all'}
        className="cursor-move"
        onPointerDown={startDrag('move')}
        onPointerEnter={() => setHovered('move')}
        onPointerLeave={() => setHovered((h) => (h === 'move' ? null : h))}
      >
        <circle cx={cx} cy={cy} r={hitR} fill="transparent" />
        <circle
          cx={cx}
          cy={cy}
          r={handleR * 0.9}
          fill={dragging === 'move' ? (isCapsule ? '#22d3ee' : '#a78bfa') : 'rgba(15, 23, 42, 0.85)'}
          stroke={accentColor}
          strokeWidth={2 * invScale}
        />
        <line
          x1={cx - 4.5 * invScale}
          y1={cy}
          x2={cx + 4.5 * invScale}
          y2={cy}
          stroke="#f5f3ff"
          strokeWidth={1.5 * invScale}
          pointerEvents="none"
        />
        <line
          x1={cx}
          y1={cy - 4.5 * invScale}
          x2={cx}
          y2={cy + 4.5 * invScale}
          stroke="#f5f3ff"
          strokeWidth={1.5 * invScale}
          pointerEvents="none"
        />
      </g>

      {/* 4 cardinal edge resize handles (pin opposite edge along head local axis) */}
      {handles.map((h) => {
        const active = dragging === h.id || hovered === h.id;
        return (
          <g
            key={h.id}
            pointerEvents={suppressDrag ? 'none' : 'all'}
            style={{ cursor: h.cursor }}
            onPointerDown={startDrag(h.id)}
            onPointerEnter={() => setHovered(h.id)}
            onPointerLeave={() => setHovered((curr) => (curr === h.id ? null : curr))}
          >
            <circle cx={h.x} cy={h.y} r={hitR} fill="transparent" />
            <circle
              cx={h.x}
              cy={h.y}
              r={active ? handleR * 1.18 : handleR}
              fill={active ? accentColor : isCapsule ? '#06b6d4' : '#8b5cf6'}
              stroke="#0f172a"
              strokeWidth={2 * invScale}
            />
            <text
              x={h.id === 'left' ? h.x - 16 * invScale : h.id === 'right' ? h.x + 16 * invScale : h.x}
              y={h.id === 'top' ? h.y - 16 * invScale : h.id === 'bottom' ? h.y + 18 * invScale : h.y}
              textAnchor={h.id === 'left' ? 'end' : h.id === 'right' ? 'start' : 'middle'}
              dominantBaseline="middle"
              fill={isCapsule ? '#ecfeff' : '#ede9fe'}
              stroke="rgba(15,23,42,0.9)"
              strokeWidth={3 * invScale}
              paintOrder="stroke"
              fontSize={10.5 * invScale}
              fontWeight="700"
              pointerEvents="none"
            >
              {h.label}
            </text>
          </g>
        );
      })}

      {/* 3D head rotation pivot handle (emerald crosshair + diamond) */}
      <g
        pointerEvents={suppressDrag ? 'none' : 'all'}
        className="cursor-grab"
        onPointerDown={startDrag('pivot')}
        onPointerEnter={() => setHovered('pivot')}
        onPointerLeave={() => setHovered((curr) => (curr === 'pivot' ? null : curr))}
      >
        <circle cx={pivotX} cy={pivotY} r={hitR} fill="transparent" />
        <circle
          cx={pivotX}
          cy={pivotY}
          r={15 * invScale}
          fill="rgba(16, 185, 129, 0.14)"
          stroke={dragging === 'pivot' || hovered === 'pivot' ? '#6ee7b7' : 'rgba(52, 211, 153, 0.85)'}
          strokeWidth={1.6 * invScale}
          strokeDasharray={`${3 * invScale} ${2.5 * invScale}`}
          pointerEvents="none"
        />
        <line
          x1={pivotX - 18 * invScale}
          y1={pivotY}
          x2={pivotX + 18 * invScale}
          y2={pivotY}
          stroke="rgba(110, 231, 183, 0.85)"
          strokeWidth={1.4 * invScale}
          pointerEvents="none"
        />
        <line
          x1={pivotX}
          y1={pivotY - 18 * invScale}
          x2={pivotX}
          y2={pivotY + 18 * invScale}
          stroke="rgba(110, 231, 183, 0.85)"
          strokeWidth={1.4 * invScale}
          pointerEvents="none"
        />
        <polygon
          points={`${pivotX},${pivotY - 9.5 * invScale} ${pivotX + 9.5 * invScale},${pivotY} ${pivotX},${pivotY + 9.5 * invScale} ${pivotX - 9.5 * invScale},${pivotY}`}
          fill={dragging === 'pivot' || hovered === 'pivot' ? '#6ee7b7' : '#10b981'}
          stroke="#064e3b"
          strokeWidth={2 * invScale}
        />
        <text
          x={pivotX}
          y={pivotY + 23 * invScale}
          textAnchor="middle"
          dominantBaseline="middle"
          fill="#a7f3d0"
          stroke="rgba(15,23,42,0.92)"
          strokeWidth={3.2 * invScale}
          paintOrder="stroke"
          fontSize={10.5 * invScale}
          fontWeight="700"
          pointerEvents="none"
        >
          旋转中心
        </text>
      </g>
    </g>
  );
}
