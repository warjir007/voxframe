/**
 * Interactive fullscreen stage SVG overlay for sculpting mouth lip-edge contours
 * (8 canonical points + up to 24 custom extra points) directly over the live zoomed
 * stage canvas, supporting both per-phoneme sculpting and per-viseme fine-tuning.
 *
 * Updates curves and handle positions via direct DOM attribute mutation on RAF
 * (zero React re-renders during drag or live mouth motion).
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  clampVisemeEdgeAnchors,
  findMirrorExtraEdgeAnchor,
  MAX_VISEME_EXTRA_EDGE_ANCHORS,
  VISEME_EDGE_ANCHOR_KEYS,
  VISEME_EDGE_ANCHOR_MIRROR,
} from '../../../../core/anchorStorage';
import type {
  Point2D,
  VisemeEdgeAnchorKey,
  VisemeEdgeAnchors,
  VisemeEdgeRim,
  VisemeExtraEdgeAnchor,
} from '../../../../core/types';
import { getLiveMouthEdgeContour } from '../../../../player/api/lipSyncRenderer';
import type { EdgeAnchorTarget } from '../../../hooks/useSharedPhonemeLibrary';

interface MouthEdgeStageOverlayProps {
  zoom?: number;
  edgeAnchors?: VisemeEdgeAnchors;
  onChangeEdgeAnchors: (next: VisemeEdgeAnchors | undefined) => void;
  selectedTarget: EdgeAnchorTarget;
  onSelectTarget: (target: EdgeAnchorTarget) => void;
  symmetry: boolean;
  addMode: boolean;
  onSetAddMode?: (active: boolean) => void;
  /** Called right when a drag/insert starts so Anchor Editor Undo/Redo records the pre-edit snapshot. */
  onBeforeEdit?: () => void;
  onDragStateChange?: (isDragging: boolean) => void;
  suppressDrag?: boolean;
  activePartOpacity?: number;
  previewHold?: boolean;
  onBackdropDoubleClick?: (pt: Point2D) => void;
}

const EDGE_COLOR_BY_KEY: Record<VisemeEdgeAnchorKey, string> = {
  ml: '#f59e0b',
  ulL: '#2dd4bf',
  ul: '#14b8a6',
  ulR: '#2dd4bf',
  mr: '#f59e0b',
  llR: '#f472b6',
  ll: '#ec4899',
  llL: '#f472b6',
};

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

function round3(v: number): number {
  return Math.round(v * 1000) / 1000;
}

function sampleCurvePoint(
  xs: Float32Array,
  ys: Float32Array,
  u01: number
): [number, number] {
  const maxIdx = Math.max(0, xs.length - 1);
  if (maxIdx === 0) return [xs[0] ?? 500, ys[0] ?? 500];
  const f = clamp(u01, 0, 1) * maxIdx;
  const i0 = Math.floor(f);
  const i1 = Math.min(maxIdx, i0 + 1);
  const frac = f - i0;
  return [
    xs[i0] * (1 - frac) + xs[i1] * frac,
    ys[i0] * (1 - frac) + ys[i1] * frac,
  ];
}

function extraPointToU01(
  pt: VisemeExtraEdgeAnchor,
  piv01: number,
  effSpanL: number,
  effSpanR: number,
  mouthWidthSrcPx: number
): number {
  const safePiv = clamp(piv01 || 0.5, 0.08, 0.92);
  const omPiv = 1 - safePiv;
  const nom =
    pt.t <= 0.5
      ? (pt.t / 0.5) * safePiv
      : safePiv + ((pt.t - 0.5) / 0.5) * omPiv;
  const uPx = pt.du * Math.max(12, mouthWidthSrcPx);
  const shift =
    uPx >= 0
      ? (uPx / Math.max(4, effSpanR)) * omPiv
      : (uPx / Math.max(4, effSpanL)) * safePiv;
  return clamp(nom + shift, 0.025, 0.975);
}

function buildNormCurvePath(xs: Float32Array, ys: Float32Array): string {
  const n = xs.length;
  if (n === 0) return '';
  let d = '';
  for (let i = 0; i < n; i++) {
    d += (i === 0 ? 'M ' : ' L ') + xs[i].toFixed(2) + ' ' + ys[i].toFixed(2);
  }
  return d;
}

export const MouthEdgeStageOverlay: React.FC<MouthEdgeStageOverlayProps> = ({
  zoom = 1,
  edgeAnchors,
  onChangeEdgeAnchors,
  selectedTarget,
  onSelectTarget,
  symmetry,
  addMode,
  onSetAddMode,
  onBeforeEdit,
  onDragStateChange,
  suppressDrag = false,
  activePartOpacity = 1,
  previewHold = false,
  onBackdropDoubleClick,
}) => {
  const [hoveredKey, setHoveredKey] = useState<string | null>(null);
  const [draggingId, setDraggingId] = useState<string | null>(null);

  const svgRef = useRef<SVGSVGElement | null>(null);
  const upperPathRef = useRef<SVGPathElement | null>(null);
  const lowerPathRef = useRef<SVGPathElement | null>(null);
  const handleGroupRefs = useRef<Array<SVGGElement | null>>([]);
  const extraGroupRefs = useRef<Record<string, SVGGElement | null>>({});

  const extraPoints = useMemo(
    () => edgeAnchors?.extraPoints ?? [],
    [edgeAnchors?.extraPoints]
  );
  const extraPointsRef = useRef<VisemeExtraEdgeAnchor[]>(extraPoints);
  extraPointsRef.current = extraPoints;

  useEffect(() => {
    if (
      selectedTarget.kind === 'extra' &&
      !extraPoints.some((p) => p.id === selectedTarget.id)
    ) {
      onSelectTarget({ kind: 'canon', key: 'ul' });
    }
  }, [selectedTarget, extraPoints, onSelectTarget]);

  const dragRef = useRef<{
    target: EdgeAnchorTarget;
    pointerId: number;
    startClientX: number;
    startClientY: number;
    startDu: number;
    startDv: number;
    rectW: number;
    rectH: number;
    baseAnchors: VisemeEdgeAnchors;
  } | null>(null);

  // Sync 60fps curves and handles directly from getLiveMouthEdgeContour()
  useEffect(() => {
    let raf = 0;
    const sync = () => {
      if (!document.hidden && svgRef.current) {
        const contour = getLiveMouthEdgeContour();
        if (contour.active) {
          if (upperPathRef.current) {
            upperPathRef.current.setAttribute(
              'd',
              buildNormCurvePath(contour.upperCurveNormX, contour.upperCurveNormY)
            );
          }
          if (lowerPathRef.current) {
            const lx = contour.lowerCurveNormX;
            const ly = contour.lowerCurveNormY;
            const nL = lx.length;
            let closedD = buildNormCurvePath(lx, ly);
            if (nL > 0) {
              closedD += ` L ${contour.upperCurveNormX[contour.upperCurveNormX.length - 1].toFixed(2)} ${contour.upperCurveNormY[contour.upperCurveNormY.length - 1].toFixed(2)} L ${lx[0].toFixed(2)} ${ly[0].toFixed(2)} Z`;
            }
            lowerPathRef.current.setAttribute('d', closedD);
          }
          for (let i = 0; i < 8; i++) {
            const g = handleGroupRefs.current[i];
            if (!g) continue;
            const nx = contour.anchorNormX[i];
            const ny = contour.anchorNormY[i];
            g.setAttribute('transform', `translate(${nx.toFixed(2)}, ${ny.toFixed(2)})`);
          }
          const extras = extraPointsRef.current;
          for (let i = 0; i < extras.length; i++) {
            const pt = extras[i];
            const g = extraGroupRefs.current[pt.id];
            if (!g) continue;
            const u01 = extraPointToU01(
              pt,
              contour.piv01,
              contour.effSpanL,
              contour.effSpanR,
              contour.mouthWidthSrcPx
            );
            const [nx, ny] =
              pt.rim === 'upper'
                ? sampleCurvePoint(contour.upperCurveNormX, contour.upperCurveNormY, u01)
                : sampleCurvePoint(contour.lowerCurveNormX, contour.lowerCurveNormY, u01);
            g.setAttribute('transform', `translate(${nx.toFixed(2)}, ${ny.toFixed(2)})`);
          }
        }
      }
      raf = requestAnimationFrame(sync);
    };
    raf = requestAnimationFrame(sync);
    return () => cancelAnimationFrame(raf);
  }, []);

  const commitCanonOffset = useCallback(
    (
      key: VisemeEdgeAnchorKey,
      nextDu: number,
      nextDv: number,
      base: VisemeEdgeAnchors | undefined
    ) => {
      const du = clamp(round3(nextDu), -0.38, 0.38);
      const dv = clamp(round3(nextDv), -0.38, 0.38);
      const next: VisemeEdgeAnchors = { ...(base ?? {}), [key]: { du, dv } };
      if (symmetry) {
        const mKey = VISEME_EDGE_ANCHOR_MIRROR[key];
        if (mKey !== key) {
          next[mKey] = { du: round3(-du), dv };
        }
      }
      onChangeEdgeAnchors(clampVisemeEdgeAnchors(next));
    },
    [onChangeEdgeAnchors, symmetry]
  );

  const commitExtraOffset = useCallback(
    (
      id: string,
      nextDu: number,
      nextDv: number,
      base: VisemeEdgeAnchors | undefined
    ) => {
      const curList = base?.extraPoints ?? [];
      const targetPt = curList.find((p) => p.id === id);
      if (!targetPt) return;
      const du = clamp(round3(nextDu), -0.38, 0.38);
      const dv = clamp(round3(nextDv), -0.38, 0.38);
      const mirrorPt = symmetry ? findMirrorExtraEdgeAnchor(curList, targetPt) : undefined;
      const nextList = curList.map((pt) => {
        if (pt.id === id) return { ...pt, du, dv };
        if (mirrorPt && pt.id === mirrorPt.id) return { ...pt, du: round3(-du), dv };
        return pt;
      });
      onChangeEdgeAnchors(
        clampVisemeEdgeAnchors({
          ...(base ?? {}),
          extraPoints: nextList,
        })
      );
    },
    [onChangeEdgeAnchors, symmetry]
  );

  const handleCanonPointerDown = (
    key: VisemeEdgeAnchorKey,
    e: React.PointerEvent<SVGGElement>
  ) => {
    if (suppressDrag) return;
    e.preventDefault();
    e.stopPropagation();
    const svg = svgRef.current;
    if (!svg) return;
    try {
      svg.setPointerCapture(e.pointerId);
    } catch {
      // ignore if capture unsupported
    }
    onBeforeEdit?.();
    onDragStateChange?.(true);
    const rect = svg.getBoundingClientRect();
    const cur = edgeAnchors?.[key];
    onSelectTarget({ kind: 'canon', key });
    setDraggingId(`canon:${key}`);
    dragRef.current = {
      target: { kind: 'canon', key },
      pointerId: e.pointerId,
      startClientX: e.clientX,
      startClientY: e.clientY,
      startDu: cur?.du ?? 0,
      startDv: cur?.dv ?? 0,
      rectW: Math.max(1, rect.width),
      rectH: Math.max(1, rect.height),
      baseAnchors: {
        ...(edgeAnchors ?? {}),
        extraPoints: edgeAnchors?.extraPoints ? [...edgeAnchors.extraPoints] : undefined,
      },
    };
  };

  const handleExtraPointerDown = (
    pt: VisemeExtraEdgeAnchor,
    e: React.PointerEvent<SVGGElement>
  ) => {
    if (suppressDrag) return;
    e.preventDefault();
    e.stopPropagation();
    const svg = svgRef.current;
    if (!svg) return;
    try {
      svg.setPointerCapture(e.pointerId);
    } catch {
      // ignore
    }
    onBeforeEdit?.();
    onDragStateChange?.(true);
    const rect = svg.getBoundingClientRect();
    onSelectTarget({ kind: 'extra', id: pt.id });
    setDraggingId(`extra:${pt.id}`);
    dragRef.current = {
      target: { kind: 'extra', id: pt.id },
      pointerId: e.pointerId,
      startClientX: e.clientX,
      startClientY: e.clientY,
      startDu: pt.du,
      startDv: pt.dv,
      rectW: Math.max(1, rect.width),
      rectH: Math.max(1, rect.height),
      baseAnchors: {
        ...(edgeAnchors ?? {}),
        extraPoints: edgeAnchors?.extraPoints ? [...edgeAnchors.extraPoints] : undefined,
      },
    };
  };

  const handleSvgPointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    if (suppressDrag || !addMode) return;
    if (extraPoints.length >= MAX_VISEME_EXTRA_EDGE_ANCHORS) return;
    const svg = svgRef.current;
    const contour = getLiveMouthEdgeContour();
    if (!svg || !contour.active) return;

    e.preventDefault();
    e.stopPropagation();
    onBeforeEdit?.();

    const rect = svg.getBoundingClientRect();
    const normX = ((e.clientX - rect.left) / Math.max(1, rect.width)) * 1000;
    const normY = ((e.clientY - rect.top) / Math.max(1, rect.height)) * 1000;

    let bestRim: VisemeEdgeRim = 'upper';
    let bestIdx = 32;
    let bestDist2 = Infinity;
    const nU = contour.upperCurveNormX.length;
    for (let i = 2; i < nU - 2; i++) {
      const dxU = contour.upperCurveNormX[i] - normX;
      const dyU = contour.upperCurveNormY[i] - normY;
      const d2U = dxU * dxU + dyU * dyU;
      if (d2U < bestDist2) {
        bestDist2 = d2U;
        bestRim = 'upper';
        bestIdx = i;
      }
      const dxL = contour.lowerCurveNormX[i] - normX;
      const dyL = contour.lowerCurveNormY[i] - normY;
      const d2L = dxL * dxL + dyL * dyL;
      if (d2L < bestDist2) {
        bestDist2 = d2L;
        bestRim = 'lower';
        bestIdx = i;
      }
    }
    const u01 = bestIdx / Math.max(1, nU - 1);
    const piv = clamp(contour.piv01 || 0.5, 0.08, 0.92);
    const tVal =
      u01 <= piv
        ? 0.5 * (u01 / piv)
        : 0.5 + 0.5 * ((u01 - piv) / (1 - piv));
    const t = clamp(round3(tVal), 0.04, 0.96);
    const curList = [...(edgeAnchors?.extraPoints ?? [])];
    const id = `ea_${bestRim === 'upper' ? 'u' : 'l'}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`;
    const nextPt: VisemeExtraEdgeAnchor = { id, rim: bestRim, t, du: 0, dv: 0 };
    curList.push(nextPt);
    if (
      symmetry &&
      Math.abs(t - 0.5) >= 0.04 &&
      curList.length < MAX_VISEME_EXTRA_EDGE_ANCHORS &&
      !findMirrorExtraEdgeAnchor(curList, nextPt)
    ) {
      const mt = clamp(round3(1 - t), 0.04, 0.96);
      const mId = `ea_${bestRim === 'upper' ? 'u' : 'l'}_${Date.now().toString(36)}m_${Math.random().toString(36).slice(2, 4)}`;
      curList.push({ id: mId, rim: bestRim, t: mt, du: 0, dv: 0 });
    }
    onChangeEdgeAnchors(
      clampVisemeEdgeAnchors({
        ...(edgeAnchors ?? {}),
        extraPoints: curList,
      })
    );
    onSelectTarget({ kind: 'extra', id });
    onSetAddMode?.(false);
  };

  const handleSvgPointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    const drag = dragRef.current;
    if (!drag || e.pointerId !== drag.pointerId) return;
    e.preventDefault();
    const contour = getLiveMouthEdgeContour();
    const cw = contour.canvasWidth > 0 ? contour.canvasWidth : 1000;
    const ch = contour.canvasHeight > 0 ? contour.canvasHeight : 1000;
    const dScreenX = ((e.clientX - drag.startClientX) / drag.rectW) * cw;
    const dScreenY = ((e.clientY - drag.startClientY) / drag.rectH) * ch;

    let dWorldX = dScreenX;
    let dWorldY = dScreenY;
    let mouthW = 48;
    let cosT = 1;
    let sinT = 0;
    if (contour.active) {
      mouthW = Math.max(16, contour.mouthWidthSrcPx);
      cosT = contour.cosT;
      sinT = contour.sinT;
      const det = contour.matA * contour.matD - contour.matB * contour.matC;
      if (Math.abs(det) > 1e-4) {
        dWorldX = (contour.matD * dScreenX - contour.matC * dScreenY) / det;
        dWorldY = (-contour.matB * dScreenX + contour.matA * dScreenY) / det;
      }
    }
    const duPx = dWorldX * cosT + dWorldY * sinT;
    const dvPx = -dWorldX * sinT + dWorldY * cosT;
    if (drag.target.kind === 'canon') {
      commitCanonOffset(
        drag.target.key,
        drag.startDu + duPx / mouthW,
        drag.startDv + dvPx / mouthW,
        drag.baseAnchors
      );
    } else {
      commitExtraOffset(
        drag.target.id,
        drag.startDu + duPx / mouthW,
        drag.startDv + dvPx / mouthW,
        drag.baseAnchors
      );
    }
  };

  const endDrag = (e: React.PointerEvent<SVGSVGElement>) => {
    const drag = dragRef.current;
    if (!drag || e.pointerId !== drag.pointerId) return;
    dragRef.current = null;
    setDraggingId(null);
    onDragStateChange?.(false);
    const svg = svgRef.current;
    if (svg) {
      try {
        if (svg.hasPointerCapture(e.pointerId)) {
          svg.releasePointerCapture(e.pointerId);
        }
      } catch {
        // ignore
      }
    }
  };

  const invScale = 1 / Math.max(1, zoom);
  const strokeW = Math.max(0.75, 2.2 * invScale);
  const hitR = Math.max(5.5, 16 * invScale);
  const svgOpacity = previewHold ? 0.05 : draggingId ? Math.min(activePartOpacity, 0.45) : activePartOpacity;

  return (
    <svg
      ref={svgRef}
      viewBox="0 0 1000 1000"
      onPointerDown={handleSvgPointerDown}
      onPointerMove={handleSvgPointerMove}
      onPointerUp={endDrag}
      onPointerCancel={endDrag}
      onDoubleClick={(e) => {
        if (!onBackdropDoubleClick || e.target !== svgRef.current) return;
        const rect = svgRef.current.getBoundingClientRect();
        const pt = {
          x: Math.round(((e.clientX - rect.left) / Math.max(1, rect.width)) * 1000),
          y: Math.round(((e.clientY - rect.top) / Math.max(1, rect.height)) * 1000),
        };
        onBackdropDoubleClick(pt);
      }}
      style={{ opacity: svgOpacity, transition: 'opacity 140ms ease-out' }}
      className={`absolute inset-0 z-20 h-full w-full touch-none select-none ${
        suppressDrag
          ? 'pointer-events-none'
          : addMode
            ? 'cursor-crosshair'
            : ''
      }`}
    >
      <path
        ref={upperPathRef}
        fill="none"
        stroke="#2dd4bf"
        strokeWidth={strokeW}
        strokeOpacity={0.92}
        strokeLinecap="round"
        strokeLinejoin="round"
        className="pointer-events-none"
      />
      <path
        ref={lowerPathRef}
        fill="none"
        stroke="#f472b6"
        strokeWidth={strokeW}
        strokeOpacity={0.92}
        strokeLinecap="round"
        strokeLinejoin="round"
        className="pointer-events-none"
      />

      {extraPoints.map((pt) => {
        const isSelected = selectedTarget.kind === 'extra' && selectedTarget.id === pt.id;
        const isHovered = hoveredKey === `extra:${pt.id}`;
        const isDragging = draggingId === `extra:${pt.id}`;
        const isModified = Math.abs(pt.du) >= 0.002 || Math.abs(pt.dv) >= 0.002;
        const baseR = isDragging || isSelected ? 6.5 : isHovered ? 5.8 : 4.8;
        const r = Math.max(1.8, baseR * invScale);
        const color = pt.rim === 'upper' ? '#38bdf8' : '#fb7185';
        return (
          <g
            key={pt.id}
            ref={(el) => {
              extraGroupRefs.current[pt.id] = el;
            }}
            onPointerDown={(e) => handleExtraPointerDown(pt, e)}
            onPointerEnter={() => setHoveredKey(`extra:${pt.id}`)}
            onPointerLeave={() =>
              setHoveredKey((k) => (k === `extra:${pt.id}` ? null : k))
            }
            className="cursor-grab active:cursor-grabbing"
          >
            <circle r={hitR} fill="transparent" />
            {isSelected && (
              <circle
                r={r + Math.max(1.1, 3.2 * invScale)}
                fill="none"
                stroke="#ffffff"
                strokeOpacity={0.95}
                strokeWidth={Math.max(0.7, 1.8 * invScale)}
              />
            )}
            <rect
              x={-r}
              y={-r}
              width={r * 2}
              height={r * 2}
              rx={Math.max(0.6, 1.6 * invScale)}
              transform="rotate(45)"
              fill={isModified ? color : '#0f172a'}
              stroke={color}
              strokeWidth={Math.max(0.75, 2.0 * invScale)}
            />
          </g>
        );
      })}

      {VISEME_EDGE_ANCHOR_KEYS.map((key, idx) => {
        const isSelected = selectedTarget.kind === 'canon' && selectedTarget.key === key;
        const isHovered = hoveredKey === `canon:${key}`;
        const isDragging = draggingId === `canon:${key}`;
        const off = edgeAnchors?.[key];
        const isModified = Boolean(
          off && (Math.abs(off.du) >= 0.002 || Math.abs(off.dv) >= 0.002)
        );
        const baseR = isDragging || isSelected ? 7.2 : isHovered ? 6.2 : 5.2;
        const r = Math.max(2.0, baseR * invScale);
        const color = EDGE_COLOR_BY_KEY[key];
        return (
          <g
            key={key}
            ref={(el) => {
              handleGroupRefs.current[idx] = el;
            }}
            onPointerDown={(e) => handleCanonPointerDown(key, e)}
            onPointerEnter={() => setHoveredKey(`canon:${key}`)}
            onPointerLeave={() =>
              setHoveredKey((k) => (k === `canon:${key}` ? null : k))
            }
            className="cursor-grab active:cursor-grabbing"
          >
            <circle r={hitR} fill="transparent" />
            {(isSelected || isModified) && (
              <circle
                r={r + Math.max(1.1, 3.2 * invScale)}
                fill="none"
                stroke={isSelected ? '#ffffff' : color}
                strokeOpacity={isSelected ? 0.95 : 0.65}
                strokeWidth={Math.max(0.7, 1.7 * invScale)}
              />
            )}
            <circle
              r={r}
              fill={isModified ? color : '#0f172a'}
              stroke={color}
              strokeWidth={Math.max(0.8, 2.1 * invScale)}
            />
          </g>
        );
      })}
    </svg>
  );
};
