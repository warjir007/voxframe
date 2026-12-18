// Stage viewport pointer handlers: pan, pinch zoom and marquee zoom.
// Split from App.tsx (behaviour-preserving modularization); handler bodies moved
// verbatim, former App locals arrive via the deps object. useCallback dependency
// arrays are unchanged, so handler identity semantics are preserved.
import { type Dispatch, type SetStateAction } from 'react';

export interface UseStagePointerHandlersDeps {
  anchorCanvasTool: 'edit' | 'pan' | 'box-zoom';
  anchorPanRef: { current: { x: number; y: number } };
  anchorTouchPtsRef: { current: Map<number, { clientX: number; clientY: number }> };
  anchorZoomRef: { current: number };
  applyStageTransformDom: (panX: number, panY: number, zoomVal: number, disableTransition?: boolean) => any;
  clampPan: (panX: number, panY: number, zoom: number) => any;
  editingAnchors: boolean;
  isPinchingStage: boolean;
  marqueeBoxElRef: { current: HTMLDivElement | null | null };
  marqueeRectRef: { current: {
    left: number;
    top: number;
    width: number;
    height: number;
  } | null | null };
  marqueeStartRef: { current: {
    clientX: number;
    clientY: number;
    pointerId: number;
    rect: DOMRect;
  } | null | null };
  panDragStartRef: { current: {
    clientX: number;
    clientY: number;
    panX: number;
    panY: number;
  } | null | null };
  pinchStartRef: { current: {
    dist: number;
    zoom: number;
    ox: number;
    oy: number;
  } | null | null };
  placingEyeStep: 'idle' | 'left' | 'right';
  setAnchorPan: Dispatch<SetStateAction<{ x: number; y: number }>>;
  setAnchorZoom: Dispatch<SetStateAction<number>>;
  setIsPanningStage: Dispatch<SetStateAction<boolean>>;
  setIsPinchingStage: Dispatch<SetStateAction<boolean>>;
  setMarqueeZoomRect: Dispatch<SetStateAction<{
    left: number;
    top: number;
    width: number;
    height: number;
  } | null>>;
  spacePanHeld: boolean;
  stageInnerTransformRef: { current: HTMLDivElement | null | null };
  stageViewportRef: { current: HTMLDivElement | null | null };
  updateAnchorZoom: (nextZoom: number, focusPoint?: { x: number; y: number }) => any;
  zoomAtViewportClientPoint: (nextZoom: number, clientX: number, clientY: number, deferReactCommit?: boolean) => any;
}

export function useStagePointerHandlers(deps: UseStagePointerHandlersDeps) {
  const {
    anchorCanvasTool, anchorPanRef, anchorTouchPtsRef, anchorZoomRef,
    applyStageTransformDom, clampPan, editingAnchors, isPinchingStage,
    marqueeBoxElRef, marqueeRectRef, marqueeStartRef, panDragStartRef,
    pinchStartRef, placingEyeStep, setAnchorPan, setAnchorZoom,
    setIsPanningStage, setIsPinchingStage, setMarqueeZoomRect, spacePanHeld,
    stageInnerTransformRef, stageViewportRef, updateAnchorZoom, zoomAtViewportClientPoint,
  } = deps;
  const handleStagePointerDownCapture = (e: React.PointerEvent) => {
    if (!editingAnchors || placingEyeStep !== 'idle') return;
    if (e.pointerType !== 'touch') return;
    anchorTouchPtsRef.current.set(e.pointerId, {
      clientX: e.clientX,
      clientY: e.clientY,
    });
    if (anchorTouchPtsRef.current.size >= 2) {
      e.stopPropagation();
      e.preventDefault();
      panDragStartRef.current = null;
      setIsPanningStage(false);
      marqueeStartRef.current = null;
      marqueeRectRef.current = null;
      setMarqueeZoomRect(null);
      const pts = Array.from(anchorTouchPtsRef.current.values());
      const p1 = pts[0];
      const p2 = pts[1];
      const dist = Math.max(8, Math.hypot(p2.clientX - p1.clientX, p2.clientY - p1.clientY));
      const midX = (p1.clientX + p2.clientX) * 0.5;
      const midY = (p1.clientY + p2.clientY) * 0.5;
      const el = stageViewportRef.current;
      if (el) {
        const rect = el.getBoundingClientRect();
        const cx = midX - (rect.left + rect.width / 2);
        const cy = midY - (rect.top + rect.height / 2);
        const curZoom = anchorZoomRef.current;
        const curPan = anchorPanRef.current;
        pinchStartRef.current = {
          dist,
          zoom: curZoom,
          ox: (cx - curPan.x) / curZoom,
          oy: (cy - curPan.y) / curZoom,
        };
        setIsPinchingStage(true);
      }
    }
  };

  const handleStagePointerMoveCapture = (e: React.PointerEvent) => {
    if (!editingAnchors || e.pointerType !== 'touch') return;
    if (!anchorTouchPtsRef.current.has(e.pointerId)) return;
    anchorTouchPtsRef.current.set(e.pointerId, {
      clientX: e.clientX,
      clientY: e.clientY,
    });
    const pinch = pinchStartRef.current;
    if (!pinch || anchorTouchPtsRef.current.size < 2) return;
    e.stopPropagation();
    e.preventDefault();
    const pts = Array.from(anchorTouchPtsRef.current.values());
    const p1 = pts[0];
    const p2 = pts[1];
    const dist = Math.max(8, Math.hypot(p2.clientX - p1.clientX, p2.clientY - p1.clientY));
    const midX = (p1.clientX + p2.clientX) * 0.5;
    const midY = (p1.clientY + p2.clientY) * 0.5;
    const el = stageViewportRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const cx = midX - (rect.left + rect.width / 2);
    const cy = midY - (rect.top + rect.height / 2);
    const nextZoom = Math.max(
      1,
      Math.min(6, Number((pinch.zoom * (dist / pinch.dist)).toFixed(2)))
    );
    const nextPan =
      nextZoom <= 1
        ? { x: 0, y: 0 }
        : clampPan(cx - nextZoom * pinch.ox, cy - nextZoom * pinch.oy, nextZoom);
    anchorZoomRef.current = nextZoom;
    anchorPanRef.current = nextPan;
    applyStageTransformDom(nextPan.x, nextPan.y, nextZoom, true);
  };

  const handleStagePointerUpCapture = (e: React.PointerEvent) => {
    if (e.pointerType !== 'touch') return;
    anchorTouchPtsRef.current.delete(e.pointerId);
    if (anchorTouchPtsRef.current.size < 2) {
      if (pinchStartRef.current) {
        pinchStartRef.current = null;
        if (stageInnerTransformRef.current) {
          stageInnerTransformRef.current.style.transition = '';
        }
        setAnchorZoom(anchorZoomRef.current);
        setAnchorPan(anchorPanRef.current);
      }
      setIsPinchingStage(false);
    }
  };

  const handleStagePointerDown = (e: React.PointerEvent) => {
    if (!editingAnchors || placingEyeStep !== 'idle') return;
    if (anchorTouchPtsRef.current.size >= 2 || isPinchingStage) return;

    const wantsBoxZoom =
      e.button === 0 &&
      (anchorCanvasTool === 'box-zoom' || (e.shiftKey && anchorCanvasTool === 'edit'));
    if (wantsBoxZoom) {
      const rect = e.currentTarget.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      e.preventDefault();
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
      marqueeStartRef.current = {
        clientX: e.clientX,
        clientY: e.clientY,
        pointerId: e.pointerId,
        rect,
      };
      const initRect = {
        left: Math.max(0, Math.min(rect.width, e.clientX - rect.left)),
        top: Math.max(0, Math.min(rect.height, e.clientY - rect.top)),
        width: 0,
        height: 0,
      };
      marqueeRectRef.current = initRect;
      setMarqueeZoomRect(initRect);
      return;
    }

    const wantsPan =
      e.button === 1 || anchorCanvasTool === 'pan' || spacePanHeld || anchorZoomRef.current > 1;
    if (!wantsPan || anchorZoomRef.current <= 1) return;
    e.preventDefault();
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    panDragStartRef.current = {
      clientX: e.clientX,
      clientY: e.clientY,
      panX: anchorPanRef.current.x,
      panY: anchorPanRef.current.y,
    };
    setIsPanningStage(true);
  };

  const handleStagePointerMove = (e: React.PointerEvent) => {
    const marquee = marqueeStartRef.current;
    if (marquee && e.pointerId === marquee.pointerId) {
      const { rect } = marquee;
      const x1 = Math.max(0, Math.min(rect.width, marquee.clientX - rect.left));
      const y1 = Math.max(0, Math.min(rect.height, marquee.clientY - rect.top));
      const x2 = Math.max(0, Math.min(rect.width, e.clientX - rect.left));
      const y2 = Math.max(0, Math.min(rect.height, e.clientY - rect.top));
      const nextBox = {
        left: Math.min(x1, x2),
        top: Math.min(y1, y2),
        width: Math.abs(x2 - x1),
        height: Math.abs(y2 - y1),
      };
      marqueeRectRef.current = nextBox;
      const boxEl = marqueeBoxElRef.current;
      if (boxEl) {
        boxEl.style.left = `${nextBox.left}px`;
        boxEl.style.top = `${nextBox.top}px`;
        boxEl.style.width = `${nextBox.width}px`;
        boxEl.style.height = `${nextBox.height}px`;
      }
      return;
    }

    const start = panDragStartRef.current;
    if (!start) return;
    const dx = e.clientX - start.clientX;
    const dy = e.clientY - start.clientY;
    const nextPan = clampPan(start.panX + dx, start.panY + dy, anchorZoomRef.current);
    anchorPanRef.current = nextPan;
    applyStageTransformDom(nextPan.x, nextPan.y, anchorZoomRef.current, true);
  };

  const handleStagePointerUp = (e: React.PointerEvent) => {
    const marquee = marqueeStartRef.current;
    if (marquee && e.pointerId === marquee.pointerId) {
      try {
        (e.currentTarget as HTMLElement).releasePointerCapture(e.pointerId);
      } catch {
        // Ignore if already released
      }
      const { rect } = marquee;
      const x1 = Math.max(0, Math.min(rect.width, marquee.clientX - rect.left));
      const y1 = Math.max(0, Math.min(rect.height, marquee.clientY - rect.top));
      const x2 = Math.max(0, Math.min(rect.width, e.clientX - rect.left));
      const y2 = Math.max(0, Math.min(rect.height, e.clientY - rect.top));
      const boxW = Math.abs(x2 - x1);
      const boxH = Math.abs(y2 - y1);
      marqueeStartRef.current = null;
      marqueeRectRef.current = null;
      setMarqueeZoomRect(null);

      if (boxW >= 14 && boxH >= 14) {
        const boxMidX = (x1 + x2) * 0.5;
        const boxMidY = (y1 + y2) * 0.5;
        const curZoom = anchorZoomRef.current;
        const curPan = anchorPanRef.current;
        const cx = boxMidX - rect.width * 0.5;
        const cy = boxMidY - rect.height * 0.5;
        const imgNormX = ((cx - curPan.x) / curZoom / rect.width + 0.5) * 1000;
        const imgNormY = ((cy - curPan.y) / curZoom / rect.height + 0.5) * 1000;
        const scaleMult = Math.min(rect.width / boxW, rect.height / boxH);
        const targetZoom = Math.max(1.3, Math.min(6, curZoom * scaleMult));
        updateAnchorZoom(targetZoom, {
          x: Math.max(0, Math.min(1000, imgNormX)),
          y: Math.max(0, Math.min(1000, imgNormY)),
        });
      } else {
        const curZoom = anchorZoomRef.current;
        const nextZoom = e.altKey
          ? curZoom <= 1.25
            ? 1
            : curZoom - 0.85
          : curZoom < 1.3
            ? 2.4
            : curZoom + 0.9;
        zoomAtViewportClientPoint(nextZoom, e.clientX, e.clientY);
      }
      return;
    }

    if (!panDragStartRef.current) return;
    try {
      (e.currentTarget as HTMLElement).releasePointerCapture(e.pointerId);
    } catch {
      // Ignore if already released
    }
    panDragStartRef.current = null;
    if (stageInnerTransformRef.current) {
      stageInnerTransformRef.current.style.transition = '';
    }
    setAnchorPan(anchorPanRef.current);
    setIsPanningStage(false);
  };

  const handleStagePointerLeave = () => {
    // Mouse tracking removed for extreme lip-sync performance
  };
  return {
    handleStagePointerDownCapture, handleStagePointerMoveCapture, handleStagePointerUpCapture,
    handleStagePointerDown, handleStagePointerMove, handleStagePointerUp,
    handleStagePointerLeave,
  };
}
