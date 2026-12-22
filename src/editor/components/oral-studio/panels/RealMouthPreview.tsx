import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  FlipHorizontal2,
  Maximize2,
  MousePointerClick,
  Plus,
  RotateCcw,
  ScanFace,
  Trash2,
  ZoomIn,
} from 'lucide-react';
import {
  clampVisemeEdgeAnchors,
  countDirtyVisemeEdgeAnchors,
  findMirrorExtraEdgeAnchor,
  MAX_VISEME_EXTRA_EDGE_ANCHORS,
  suggestNextVisemeExtraT,
  VISEME_EDGE_ANCHOR_KEYS,
  VISEME_EDGE_ANCHOR_LABELS,
  VISEME_EDGE_ANCHOR_MIRROR,
} from '../../../../core/anchorStorage';
import type { OralDebugPoseParams } from '../../../../core/oralPresets';
import type {
  FaceLandmarks,
  VisemeEdgeAnchorKey,
  VisemeEdgeAnchors,
  VisemeEdgeRim,
  VisemeExtraEdgeAnchor,
} from '../../../../core/types';
import { getLiveMouthEdgeContour } from '../../../../player/api/lipSyncRenderer';

interface RealMouthPreviewProps {
  sourceCanvasRef?: { current: HTMLCanvasElement | null };
  landmarks?: FaceLandmarks;
  oralParams: OralDebugPoseParams;
  oralDebugActive: boolean;
  compact?: boolean;
  className?: string;
  visemeLabel?: string;
  edgeAnchors?: VisemeEdgeAnchors;
  onChangeEdgeAnchors?: (next: VisemeEdgeAnchors | undefined) => void;
  onOpenFullscreen?: () => void;
}

type SelectedEdgeTarget =
  | { kind: 'canon'; key: VisemeEdgeAnchorKey }
  | { kind: 'extra'; id: string };

const ZOOM_PRESETS = [
  { label: '半脸', value: 0.72 },
  { label: '唇颌', value: 1.15 },
  { label: '齿舌', value: 1.65 },
] as const;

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

function buildCurvePath(
  xs: Float32Array,
  ys: Float32Array,
  sx: number,
  sy: number,
  cropW: number,
  cropH: number,
  srcW: number,
  srcH: number,
  canvasW: number,
  canvasH: number
): string {
  const n = xs.length;
  if (n === 0) return '';
  const scaleX = srcW / 1000;
  const scaleY = srcH / 1000;
  const invCropW = canvasW / Math.max(1, cropW);
  const invCropH = canvasH / Math.max(1, cropH);
  let d = '';
  for (let i = 0; i < n; i++) {
    const px = (xs[i] * scaleX - sx) * invCropW;
    const py = (ys[i] * scaleY - sy) * invCropH;
    d += (i === 0 ? 'M ' : ' L ') + px.toFixed(1) + ' ' + py.toFixed(1);
  }
  return d;
}

/**
 * Live cropped mirror of the rendered digital human mouth on stage,
 * with interactive canonical (8-point) + custom extra mouth-edge anchor overlay.
 */
export const RealMouthPreview: React.FC<RealMouthPreviewProps> = ({
  sourceCanvasRef,
  landmarks,
  oralParams,
  oralDebugActive,
  compact = false,
  className = '',
  visemeLabel,
  edgeAnchors,
  onChangeEdgeAnchors,
  onOpenFullscreen,
}) => {
  const [zoomIdx, setZoomIdx] = useState<number>(compact ? 2 : 1);
  const [hasSourceFrame, setHasSourceFrame] = useState(false);
  const [showEdgeOverlay, setShowEdgeOverlay] = useState<boolean>(Boolean(onChangeEdgeAnchors));
  const [addMode, setAddMode] = useState<boolean>(false);
  const [symmetry, setSymmetry] = useState<boolean>(true);
  const [selected, setSelected] = useState<SelectedEdgeTarget>({ kind: 'canon', key: 'ul' });
  const [hoveredKey, setHoveredKey] = useState<string | null>(null);
  const [draggingId, setDraggingId] = useState<string | null>(null);

  const previewCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const overlaySvgRef = useRef<SVGSVGElement | null>(null);
  const upperPathRef = useRef<SVGPathElement | null>(null);
  const lowerPathRef = useRef<SVGPathElement | null>(null);
  const handleGroupRefs = useRef<Array<SVGGElement | null>>([]);
  const extraGroupRefs = useRef<Record<string, SVGGElement | null>>({});
  const cropRectRef = useRef({ sx: 0, sy: 0, cropW: 200, cropH: 140, srcW: 1000, srcH: 1000 });

  const extraPoints = useMemo(() => edgeAnchors?.extraPoints ?? [], [edgeAnchors?.extraPoints]);
  const extraPointsRef = useRef<VisemeExtraEdgeAnchor[]>(extraPoints);
  extraPointsRef.current = extraPoints;

  // Keep selected valid when switching visemes or deleting an extra point
  useEffect(() => {
    if (selected.kind === 'extra' && !extraPoints.some((p) => p.id === selected.id)) {
      setSelected({ kind: 'canon', key: 'ul' });
    }
  }, [selected, extraPoints]);

  const dragRef = useRef<{
    target: SelectedEdgeTarget;
    pointerId: number;
    startClientX: number;
    startClientY: number;
    startDu: number;
    startDv: number;
    rectW: number;
    rectH: number;
    cropW: number;
    cropH: number;
    srcW: number;
    srcH: number;
    baseAnchors: VisemeEdgeAnchors;
  } | null>(null);

  const landmarksRef = useRef(landmarks);
  const zoomIdxRef = useRef(zoomIdx);
  const hasFrameRef = useRef(false);
  const showOverlayRef = useRef(showEdgeOverlay && Boolean(onChangeEdgeAnchors));

  landmarksRef.current = landmarks;
  zoomIdxRef.current = zoomIdx;
  showOverlayRef.current = showEdgeOverlay && Boolean(onChangeEdgeAnchors);

  const canvasW = compact ? 272 : 380;
  const canvasH = compact ? 184 : 220;

  useEffect(() => {
    if (!sourceCanvasRef) return;
    let raf = 0;
    let cachedDst: HTMLCanvasElement | null = null;
    let cachedCtx: CanvasRenderingContext2D | null = null;

    const draw = () => {
      if (document.hidden) {
        raf = requestAnimationFrame(draw);
        return;
      }
      const src = sourceCanvasRef.current;
      const dst = previewCanvasRef.current;
      const lm = landmarksRef.current;

      if (src && dst && src.width > 0 && src.height > 0 && lm) {
        if (cachedDst !== dst) {
          cachedDst = dst;
          cachedCtx = dst.getContext('2d');
        }
        const ctx = cachedCtx;
        if (ctx) {
          const scaleX = src.width / 1000;
          const scaleY = src.height / 1000;
          const cx = (lm.mouthLeft.x + lm.mouthRight.x) * 0.5 * scaleX;
          const cy = (lm.upperLip.y + lm.lowerLip.y) * 0.5 * scaleY;
          const span = Math.max(
            24,
            Math.hypot(
              (lm.mouthRight.x - lm.mouthLeft.x) * scaleX,
              (lm.mouthRight.y - lm.mouthLeft.y) * scaleY
            )
          );

          const zoom = ZOOM_PRESETS[zoomIdxRef.current]?.value ?? 1.15;
          const aspect = dst.height / Math.max(1, dst.width);
          const maxCropW = Math.min(src.width * 0.92, (src.height * 0.92) / aspect);
          const cropW = clamp((span * 2.25) / zoom, 56, Math.max(56, maxCropW));
          const cropH = cropW * aspect;

          // Bias slightly downward so wide jaw openings stay comfortably inside frame
          const syCenter = cy + cropH * 0.05;
          const sx = clamp(cx - cropW * 0.5, 0, Math.max(0, src.width - cropW));
          const sy = clamp(syCenter - cropH * 0.5, 0, Math.max(0, src.height - cropH));

          cropRectRef.current.sx = sx;
          cropRectRef.current.sy = sy;
          cropRectRef.current.cropW = cropW;
          cropRectRef.current.cropH = cropH;
          cropRectRef.current.srcW = src.width;
          cropRectRef.current.srcH = src.height;

          ctx.clearRect(0, 0, dst.width, dst.height);
          ctx.imageSmoothingEnabled = true;
          ctx.imageSmoothingQuality = 'high';
          ctx.drawImage(src, sx, sy, cropW, cropH, 0, 0, dst.width, dst.height);

          // Synchronize SVG overlay paths, 8 canonical handles, and extra custom handles (zero React re-renders)
          if (showOverlayRef.current && overlaySvgRef.current) {
            const contour = getLiveMouthEdgeContour();
            const isMatch = contour.active && contour.targetCanvas === src;
            if (isMatch) {
              if (upperPathRef.current) {
                upperPathRef.current.setAttribute(
                  'd',
                  buildCurvePath(
                    contour.upperCurveNormX,
                    contour.upperCurveNormY,
                    sx,
                    sy,
                    cropW,
                    cropH,
                    src.width,
                    src.height,
                    dst.width,
                    dst.height
                  )
                );
              }
              if (lowerPathRef.current) {
                lowerPathRef.current.setAttribute(
                  'd',
                  buildCurvePath(
                    contour.lowerCurveNormX,
                    contour.lowerCurveNormY,
                    sx,
                    sy,
                    cropW,
                    cropH,
                    src.width,
                    src.height,
                    dst.width,
                    dst.height
                  )
                );
              }
              const invCropW = dst.width / Math.max(1, cropW);
              const invCropH = dst.height / Math.max(1, cropH);
              for (let i = 0; i < 8; i++) {
                const g = handleGroupRefs.current[i];
                if (!g) continue;
                const px = (contour.anchorNormX[i] * scaleX - sx) * invCropW;
                const py = (contour.anchorNormY[i] * scaleY - sy) * invCropH;
                g.setAttribute('transform', `translate(${px.toFixed(1)}, ${py.toFixed(1)})`);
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
                const px = (nx * scaleX - sx) * invCropW;
                const py = (ny * scaleY - sy) * invCropH;
                g.setAttribute('transform', `translate(${px.toFixed(1)}, ${py.toFixed(1)})`);
              }
            }
          }

          if (!hasFrameRef.current) {
            hasFrameRef.current = true;
            setHasSourceFrame(true);
          }
        }
      }
      raf = requestAnimationFrame(draw);
    };

    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, [sourceCanvasRef]);

  const commitCanonOffset = useCallback(
    (
      key: VisemeEdgeAnchorKey,
      nextDu: number,
      nextDv: number,
      base: VisemeEdgeAnchors | undefined
    ) => {
      if (!onChangeEdgeAnchors) return;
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
      if (!onChangeEdgeAnchors) return;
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

  const addExtraAnchorAt = useCallback(
    (rim: VisemeEdgeRim, tVal: number) => {
      if (!onChangeEdgeAnchors) return;
      const curList = [...(edgeAnchors?.extraPoints ?? [])];
      if (curList.length >= MAX_VISEME_EXTRA_EDGE_ANCHORS) return;
      const t = clamp(round3(tVal), 0.04, 0.96);
      const id = `ea_${rim === 'upper' ? 'u' : 'l'}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`;
      const nextPt: VisemeExtraEdgeAnchor = { id, rim, t, du: 0, dv: 0 };
      curList.push(nextPt);
      if (
        symmetry &&
        Math.abs(t - 0.5) >= 0.04 &&
        curList.length < MAX_VISEME_EXTRA_EDGE_ANCHORS &&
        !findMirrorExtraEdgeAnchor(curList, nextPt)
      ) {
        const mt = clamp(round3(1 - t), 0.04, 0.96);
        const mId = `ea_${rim === 'upper' ? 'u' : 'l'}_${Date.now().toString(36)}m_${Math.random().toString(36).slice(2, 4)}`;
        curList.push({ id: mId, rim, t: mt, du: 0, dv: 0 });
      }
      const next = clampVisemeEdgeAnchors({
        ...(edgeAnchors ?? {}),
        extraPoints: curList,
      });
      onChangeEdgeAnchors(next);
      setSelected({ kind: 'extra', id });
      setAddMode(false);
    },
    [edgeAnchors, onChangeEdgeAnchors, symmetry]
  );

  const removeExtraAnchor = useCallback(
    (id: string) => {
      if (!onChangeEdgeAnchors || !edgeAnchors?.extraPoints) return;
      const curList = edgeAnchors.extraPoints;
      const targetPt = curList.find((p) => p.id === id);
      const mirrorPt = targetPt && symmetry ? findMirrorExtraEdgeAnchor(curList, targetPt) : undefined;
      const filtered = curList.filter(
        (p) => p.id !== id && (!mirrorPt || p.id !== mirrorPt.id)
      );
      onChangeEdgeAnchors(
        clampVisemeEdgeAnchors({
          ...edgeAnchors,
          extraPoints: filtered,
        })
      );
      setSelected({ kind: 'canon', key: 'ul' });
    },
    [edgeAnchors, onChangeEdgeAnchors, symmetry]
  );

  const handleAnchorPointerDown = (
    key: VisemeEdgeAnchorKey,
    e: React.PointerEvent<SVGGElement>
  ) => {
    if (!onChangeEdgeAnchors) return;
    e.preventDefault();
    e.stopPropagation();
    const svg = overlaySvgRef.current;
    if (!svg) return;
    try {
      svg.setPointerCapture(e.pointerId);
    } catch {
      // ignore if capture unsupported
    }
    const rect = svg.getBoundingClientRect();
    const cur = edgeAnchors?.[key];
    setSelected({ kind: 'canon', key });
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
      cropW: cropRectRef.current.cropW,
      cropH: cropRectRef.current.cropH,
      srcW: cropRectRef.current.srcW,
      srcH: cropRectRef.current.srcH,
      baseAnchors: { ...(edgeAnchors ?? {}), extraPoints: edgeAnchors?.extraPoints ? [...edgeAnchors.extraPoints] : undefined },
    };
  };

  const handleExtraPointerDown = (
    pt: VisemeExtraEdgeAnchor,
    e: React.PointerEvent<SVGGElement>
  ) => {
    if (!onChangeEdgeAnchors) return;
    e.preventDefault();
    e.stopPropagation();
    const svg = overlaySvgRef.current;
    if (!svg) return;
    try {
      svg.setPointerCapture(e.pointerId);
    } catch {
      // ignore if capture unsupported
    }
    const rect = svg.getBoundingClientRect();
    setSelected({ kind: 'extra', id: pt.id });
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
      cropW: cropRectRef.current.cropW,
      cropH: cropRectRef.current.cropH,
      srcW: cropRectRef.current.srcW,
      srcH: cropRectRef.current.srcH,
      baseAnchors: { ...(edgeAnchors ?? {}), extraPoints: edgeAnchors?.extraPoints ? [...edgeAnchors.extraPoints] : undefined },
    };
  };

  const handleSvgPointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!addMode || !onChangeEdgeAnchors) return;
    if (extraPoints.length >= MAX_VISEME_EXTRA_EDGE_ANCHORS) return;
    const svg = overlaySvgRef.current;
    const contour = getLiveMouthEdgeContour();
    if (!svg || !contour.active) return;

    const rect = svg.getBoundingClientRect();
    const svgX = ((e.clientX - rect.left) / Math.max(1, rect.width)) * canvasW;
    const svgY = ((e.clientY - rect.top) / Math.max(1, rect.height)) * canvasH;
    const { sx, sy, cropW, cropH, srcW, srcH } = cropRectRef.current;
    const normX = ((svgX / canvasW) * cropW + sx) / (Math.max(1, srcW) / 1000);
    const normY = ((svgY / canvasH) * cropH + sy) / (Math.max(1, srcH) / 1000);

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
    const t =
      u01 <= piv
        ? 0.5 * (u01 / piv)
        : 0.5 + 0.5 * ((u01 - piv) / (1 - piv));
    addExtraAnchorAt(bestRim, t);
  };

  const handleSvgPointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    const drag = dragRef.current;
    if (!drag || e.pointerId !== drag.pointerId) return;
    e.preventDefault();
    const dScreenX = ((e.clientX - drag.startClientX) / drag.rectW) * drag.cropW;
    const dScreenY = ((e.clientY - drag.startClientY) / drag.rectH) * drag.cropH;

    const contour = getLiveMouthEdgeContour();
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

  const handleSvgPointerUp = (e: React.PointerEvent<SVGSVGElement>) => {
    const drag = dragRef.current;
    if (!drag || e.pointerId !== drag.pointerId) return;
    dragRef.current = null;
    setDraggingId(null);
    const svg = overlaySvgRef.current;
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

  const selectedExtra =
    selected.kind === 'extra' ? extraPoints.find((p) => p.id === selected.id) : undefined;
  const selectedCanonOffset =
    selected.kind === 'canon' ? edgeAnchors?.[selected.key] : undefined;
  const activeOffset = selectedExtra
    ? { du: selectedExtra.du, dv: selectedExtra.dv }
    : selectedCanonOffset;

  const nudgeSelected = (dDu: number, dDv: number) => {
    if (selected.kind === 'canon') {
      commitCanonOffset(
        selected.key,
        (selectedCanonOffset?.du ?? 0) + dDu,
        (selectedCanonOffset?.dv ?? 0) + dDv,
        edgeAnchors
      );
    } else if (selectedExtra) {
      commitExtraOffset(
        selectedExtra.id,
        selectedExtra.du + dDu,
        selectedExtra.dv + dDv,
        edgeAnchors
      );
    }
  };

  const resetSelectedAnchor = () => {
    if (selected.kind === 'canon') {
      commitCanonOffset(selected.key, 0, 0, edgeAnchors);
    } else if (selectedExtra) {
      commitExtraOffset(selectedExtra.id, 0, 0, edgeAnchors);
    }
  };

  const dirtyEdgeCount = countDirtyVisemeEdgeAnchors(edgeAnchors);
  const activeZoom = ZOOM_PRESETS[zoomIdx] ?? ZOOM_PRESETS[1];
  const edgeInteractive = Boolean(onChangeEdgeAnchors);
  const selectedColor = selectedExtra
    ? selectedExtra.rim === 'upper'
      ? '#38bdf8'
      : '#fb7185'
    : selected.kind === 'canon'
      ? EDGE_COLOR_BY_KEY[selected.key]
      : '#2dd4bf';
  const selectedLabel = selectedExtra
    ? `${selectedExtra.rim === 'upper' ? '上唇加点' : '下唇加点'} ${Math.round(selectedExtra.t * 100)}%`
    : selected.kind === 'canon'
      ? VISEME_EDGE_ANCHOR_LABELS[selected.key]
      : '';
  const canAddMore = extraPoints.length < MAX_VISEME_EXTRA_EDGE_ANCHORS;

  return (
    <div
      className={`overflow-hidden rounded-lg border border-slate-200 bg-slate-950 text-white shadow-inner ${className}`}
    >
      <div className="flex flex-wrap items-center justify-between gap-1.5 border-b border-white/10 bg-slate-900/90 px-2.5 py-1.5 text-[10.5px]">
        <div className="flex min-w-0 items-center gap-1.5">
          <span
            className={`h-1.5 w-1.5 shrink-0 rounded-full ${
              oralDebugActive ? 'bg-emerald-400 animate-pulse' : 'bg-sky-400'
            }`}
          />
          <span className="truncate font-semibold text-slate-100">
            {compact ? '数字人真人预览' : '数字人真人口型实时预览'}
          </span>
          {visemeLabel && (
            <span className="shrink-0 rounded bg-indigo-500/35 border border-indigo-400/40 px-1.5 py-0.5 text-[9.5px] font-semibold text-indigo-100 font-mono max-w-[140px] truncate">
              {visemeLabel}
            </span>
          )}
        </div>
        <div className="flex items-center gap-1">
          {edgeInteractive && (
            <button
              type="button"
              onClick={() => setShowEdgeOverlay((v) => !v)}
              aria-pressed={showEdgeOverlay}
              title="显示/隐藏嘴唇边缘可拖拽锚点"
              className={`inline-flex shrink-0 items-center gap-1 rounded border px-1.5 py-0.5 text-[10px] font-medium cursor-pointer transition-colors ${
                showEdgeOverlay
                  ? 'border-teal-400/60 bg-teal-500/25 text-teal-200'
                  : 'border-white/15 bg-white/5 text-slate-300 hover:bg-white/15'
              }`}
            >
              <MousePointerClick className="h-3 w-3" />
              边缘锚点
              {dirtyEdgeCount > 0 ? `(${dirtyEdgeCount})` : ''}
            </button>
          )}
          {edgeInteractive && onOpenFullscreen && (
            <button
              type="button"
              onClick={onOpenFullscreen}
              title="在全屏锚点工作台放大编辑当前音素口型与锚点（支持撤销、快捷键、多点雕塑等全部功能）"
              className="inline-flex shrink-0 items-center gap-1 rounded border border-indigo-400/60 bg-indigo-500/25 px-1.5 py-0.5 text-[10px] font-medium text-indigo-100 hover:bg-indigo-500/40 cursor-pointer transition-colors"
            >
              <Maximize2 className="h-3 w-3" />
              全屏精调
            </button>
          )}
          <button
            type="button"
            onClick={() => setZoomIdx((i) => (i + 1) % ZOOM_PRESETS.length)}
            title="切换数字人口部放大倍率"
            className="inline-flex shrink-0 items-center gap-1 rounded border border-white/15 bg-white/5 px-1.5 py-0.5 text-[10px] font-medium text-slate-200 hover:bg-white/15 cursor-pointer"
          >
            <ZoomIn className="h-3 w-3 text-emerald-300" />
            {activeZoom.label} {activeZoom.value.toFixed(1)}×
          </button>
        </div>
      </div>

      <div className="relative bg-slate-950 select-none">
        <canvas
          ref={previewCanvasRef}
          width={canvasW}
          height={canvasH}
          className="block h-auto w-full object-cover"
        />
        {edgeInteractive && showEdgeOverlay && hasSourceFrame && landmarks && (
          <svg
            ref={overlaySvgRef}
            viewBox={`0 0 ${canvasW} ${canvasH}`}
            onPointerDown={handleSvgPointerDown}
            onPointerMove={handleSvgPointerMove}
            onPointerUp={handleSvgPointerUp}
            onPointerCancel={handleSvgPointerUp}
            className={`absolute inset-0 h-full w-full touch-none ${
              addMode ? 'cursor-crosshair' : ''
            }`}
          >
            <path
              ref={upperPathRef}
              fill="none"
              stroke="#2dd4bf"
              strokeWidth={1.6}
              strokeOpacity={0.85}
              strokeLinecap="round"
              strokeLinejoin="round"
              className="pointer-events-none"
            />
            <path
              ref={lowerPathRef}
              fill="none"
              stroke="#f472b6"
              strokeWidth={1.6}
              strokeOpacity={0.85}
              strokeLinecap="round"
              strokeLinejoin="round"
              className="pointer-events-none"
            />
            {extraPoints.map((pt) => {
              const isSelected = selected.kind === 'extra' && selected.id === pt.id;
              const isHovered = hoveredKey === `extra:${pt.id}`;
              const isDragging = draggingId === `extra:${pt.id}`;
              const isModified =
                Math.abs(pt.du) >= 0.002 || Math.abs(pt.dv) >= 0.002;
              const r = isDragging || isSelected ? 5.2 : isHovered ? 4.6 : 3.8;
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
                  <circle r={12} fill="transparent" />
                  {isSelected && (
                    <circle
                      r={r + 2.5}
                      fill="none"
                      stroke="#ffffff"
                      strokeOpacity={0.92}
                      strokeWidth={1.2}
                    />
                  )}
                  <rect
                    x={-r}
                    y={-r}
                    width={r * 2}
                    height={r * 2}
                    rx={1.4}
                    transform="rotate(45)"
                    fill={isModified ? color : '#0f172a'}
                    stroke={color}
                    strokeWidth={1.6}
                  />
                </g>
              );
            })}
            {VISEME_EDGE_ANCHOR_KEYS.map((key, idx) => {
              const isSelected = selected.kind === 'canon' && selected.key === key;
              const isHovered = hoveredKey === `canon:${key}`;
              const isDragging = draggingId === `canon:${key}`;
              const off = edgeAnchors?.[key];
              const isModified = Boolean(
                off && (Math.abs(off.du) >= 0.002 || Math.abs(off.dv) >= 0.002)
              );
              const r = isDragging || isSelected ? 5.6 : isHovered ? 5.0 : 4.2;
              const color = EDGE_COLOR_BY_KEY[key];
              return (
                <g
                  key={key}
                  ref={(el) => {
                    handleGroupRefs.current[idx] = el;
                  }}
                  onPointerDown={(e) => handleAnchorPointerDown(key, e)}
                  onPointerEnter={() => setHoveredKey(`canon:${key}`)}
                  onPointerLeave={() =>
                    setHoveredKey((k) => (k === `canon:${key}` ? null : k))
                  }
                  className="cursor-grab active:cursor-grabbing"
                >
                  <circle r={13} fill="transparent" />
                  {(isSelected || isModified) && (
                    <circle
                      r={r + 2.6}
                      fill="none"
                      stroke={isSelected ? '#ffffff' : color}
                      strokeOpacity={isSelected ? 0.9 : 0.6}
                      strokeWidth={1.2}
                    />
                  )}
                  <circle
                    r={r}
                    fill={isModified ? color : '#0f172a'}
                    stroke={color}
                    strokeWidth={1.7}
                  />
                </g>
              );
            })}
          </svg>
        )}

        {addMode && edgeInteractive && showEdgeOverlay && (
          <div className="pointer-events-none absolute top-1.5 left-1.5 rounded bg-amber-500/90 px-2 py-0.5 text-[9.5px] font-semibold text-slate-950 shadow">
            点击唇缘线任意位置添加新锚点
          </div>
        )}

        {(!hasSourceFrame || !sourceCanvasRef || !landmarks) && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-1.5 bg-slate-900/90 px-3 text-center text-[11px] text-slate-300">
            <ScanFace className="h-5 w-5 text-slate-400" />
            <span>请先在舞台加载数字人形象，即可在此实时查看口型效果</span>
          </div>
        )}
        <div className="pointer-events-none absolute bottom-1.5 left-1.5 right-1.5 flex items-center justify-between gap-1 text-[9.5px] font-mono">
          <span className="rounded bg-slate-950/75 px-1.5 py-0.5 text-emerald-200/95 backdrop-blur-sm">
            张口 {Math.round(oralParams.openness * 100)}% · 展唇{' '}
            {oralParams.spread >= 0 ? '+' : ''}
            {Math.round(oralParams.spread * 100)}% · 圆拢 {Math.round(oralParams.roundness * 100)}%
          </span>
        </div>
      </div>

      {edgeInteractive && showEdgeOverlay && (
        <div className="border-t border-white/10 bg-slate-900/95 px-2.5 py-1.5 space-y-1.5 text-[10px]">
          <div className="flex flex-wrap items-center justify-between gap-1.5">
            <div className="flex items-center gap-1.5 min-w-0">
              <span
                className="h-2 w-2 shrink-0 rounded-full"
                style={{ backgroundColor: selectedColor }}
              />
              <span className="font-semibold text-slate-100 truncate">
                {selectedLabel}
              </span>
              <span className="font-mono text-slate-400">
                ({(activeOffset?.du ?? 0) >= 0 ? '+' : ''}
                {Math.round((activeOffset?.du ?? 0) * 100)}%,{' '}
                {(activeOffset?.dv ?? 0) >= 0 ? '+' : ''}
                {Math.round((activeOffset?.dv ?? 0) * 100)}%)
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-1">
              <button
                type="button"
                disabled={!canAddMore}
                onClick={() =>
                  addExtraAnchorAt('upper', suggestNextVisemeExtraT(extraPoints, 'upper'))
                }
                title="在上唇缘自动补充一个新锚点"
                className="inline-flex items-center gap-0.5 rounded border border-sky-400/40 bg-sky-500/15 px-1.5 py-0.5 font-medium text-sky-200 hover:bg-sky-500/25 disabled:opacity-40 cursor-pointer"
              >
                <Plus className="h-2.5 w-2.5" />
                上唇
              </button>
              <button
                type="button"
                disabled={!canAddMore}
                onClick={() =>
                  addExtraAnchorAt('lower', suggestNextVisemeExtraT(extraPoints, 'lower'))
                }
                title="在下唇缘自动补充一个新锚点"
                className="inline-flex items-center gap-0.5 rounded border border-pink-400/40 bg-pink-500/15 px-1.5 py-0.5 font-medium text-pink-200 hover:bg-pink-500/25 disabled:opacity-40 cursor-pointer"
              >
                <Plus className="h-2.5 w-2.5" />
                下唇
              </button>
              <button
                type="button"
                disabled={!canAddMore}
                onClick={() => setAddMode((v) => !v)}
                aria-pressed={addMode}
                title="点击口型线精准插入锚点"
                className={`inline-flex items-center gap-0.5 rounded border px-1.5 py-0.5 font-medium cursor-pointer transition-colors disabled:opacity-40 ${
                  addMode
                    ? 'border-amber-400 bg-amber-400 text-slate-950 font-semibold'
                    : 'border-white/15 bg-white/5 text-slate-200 hover:bg-white/15'
                }`}
              >
                点线加点
              </button>
              <button
                type="button"
                onClick={() => setSymmetry((s) => !s)}
                aria-pressed={symmetry}
                title="左右对称调节嘴角/左右唇缘"
                className={`inline-flex items-center gap-0.5 rounded border px-1.5 py-0.5 font-medium cursor-pointer transition-colors ${
                  symmetry
                    ? 'border-indigo-400/60 bg-indigo-500/25 text-indigo-200'
                    : 'border-white/15 bg-white/5 text-slate-300 hover:bg-white/15'
                }`}
              >
                <FlipHorizontal2 className="h-2.5 w-2.5" />
                对称
              </button>
              {dirtyEdgeCount > 0 && (
                <button
                  type="button"
                  onClick={() => onChangeEdgeAnchors?.(undefined)}
                  title="清空当前音素的所有口型边缘锚点"
                  className="inline-flex items-center gap-0.5 rounded border border-rose-400/40 bg-rose-500/15 px-1.5 py-0.5 font-medium text-rose-200 hover:bg-rose-500/25 cursor-pointer"
                >
                  <RotateCcw className="h-2.5 w-2.5" />
                  重置
                </button>
              )}
            </div>
          </div>

          <div className="flex items-center justify-between gap-1.5">
            <span className="text-[9.5px] text-slate-400 truncate">
              拖拽圆形/菱形节点，或补充自定义锚点 ({extraPoints.length}/{MAX_VISEME_EXTRA_EDGE_ANCHORS})
            </span>
            <div className="flex items-center gap-0.5 shrink-0">
              <button
                type="button"
                onClick={() => nudgeSelected(-0.02, 0)}
                title="向左微调 (-2%)"
                className="rounded border border-white/15 bg-white/5 p-1 text-slate-200 hover:bg-white/15 cursor-pointer"
              >
                <ArrowLeft className="h-3 w-3" />
              </button>
              <button
                type="button"
                onClick={() => nudgeSelected(0, -0.02)}
                title="向上微调 (-2%)"
                className="rounded border border-white/15 bg-white/5 p-1 text-slate-200 hover:bg-white/15 cursor-pointer"
              >
                <ArrowUp className="h-3 w-3" />
              </button>
              <button
                type="button"
                onClick={() => nudgeSelected(0, 0.02)}
                title="向下微调 (+2%)"
                className="rounded border border-white/15 bg-white/5 p-1 text-slate-200 hover:bg-white/15 cursor-pointer"
              >
                <ArrowDown className="h-3 w-3" />
              </button>
              <button
                type="button"
                onClick={() => nudgeSelected(0.02, 0)}
                title="向右微调 (+2%)"
                className="rounded border border-white/15 bg-white/5 p-1 text-slate-200 hover:bg-white/15 cursor-pointer"
              >
                <ArrowRight className="h-3 w-3" />
              </button>
              {activeOffset && (Math.abs(activeOffset.du) >= 0.002 || Math.abs(activeOffset.dv) >= 0.002) && (
                <button
                  type="button"
                  onClick={resetSelectedAnchor}
                  title="重置当前选中锚点位移"
                  className="ml-0.5 rounded border border-white/15 bg-white/5 px-1.5 py-0.5 text-[9.5px] text-slate-300 hover:bg-white/15 cursor-pointer"
                >
                  归零
                </button>
              )}
              {selectedExtra && (
                <button
                  type="button"
                  onClick={() => removeExtraAnchor(selectedExtra.id)}
                  title="删除当前选中的自定义锚点"
                  className="ml-0.5 inline-flex items-center gap-0.5 rounded border border-rose-400/40 bg-rose-500/15 px-1.5 py-0.5 text-[9.5px] text-rose-200 hover:bg-rose-500/25 cursor-pointer"
                >
                  <Trash2 className="h-2.5 w-2.5" />
                  删点
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
