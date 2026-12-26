import { useCallback, useEffect, useRef, useState } from 'react';
import { Eye, Maximize2, Minimize2, Move, ScanFace, Smile, ZoomIn } from 'lucide-react';
import type { FaceLandmarks } from '../../core/types';

type PreviewRegion = 'face' | 'mouth' | 'eyes';
type Corner = 0 | 1 | 2 | 3; // 0: bottom-right, 1: bottom-left, 2: top-right, 3: top-left

interface StickyPreviewProps {
  sourceCanvasRef: { current: HTMLCanvasElement | null };
  renderSeqRef?: { current: number };
  landmarks: FaceLandmarks;
  /** Hide the widget entirely (e.g. fullscreen clean stage). */
  hidden?: boolean;
}

interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

interface Prefs {
  region: PreviewRegion;
  zoomIdx: number;
  sizeIdx: number;
  corner: Corner;
  minimized: boolean;
}

const SIZE_STEPS = [180, 250, 330] as const;
const ZOOM_STEPS = [1, 1.5, 2.1] as const;
const HEADER_H = 36;
const FRAME_PAD = 16;

const REGION_LABEL: Record<PreviewRegion, string> = {
  face: '全脸 / 动作',
  mouth: '口型 · 齿舌',
  eyes: '眼睛',
};

function clamp(v: number, lo: number, hi: number) {
  return Math.min(hi, Math.max(lo, v));
}

/** Compute the source-canvas crop for the selected region (landmarks are in 0..1000 space). */
function getRegionRect(
  region: PreviewRegion,
  landmarks: FaceLandmarks,
  canvasW: number,
  canvasH: number,
  zoom: number
): Rect {
  const scale = canvasW / 1000;
  if (region === 'face') {
    const inset = canvasW * (1 - 1 / Math.max(1, zoom)) * 0.5;
    return {
      x: Math.max(0, inset),
      y: Math.max(0, inset),
      w: Math.max(1, canvasW - inset * 2),
      h: Math.max(1, canvasH - inset * 2),
    };
  }

  const isMouth = region === 'mouth';
  const cx = isMouth
    ? (landmarks.mouthLeft.x + landmarks.mouthRight.x) * 0.5 * scale
    : (landmarks.leftEye.x + landmarks.rightEye.x) * 0.5 * scale;
  const cy = isMouth
    ? (landmarks.upperLip.y + landmarks.lowerLip.y) * 0.5 * scale
    : (landmarks.leftEye.y + landmarks.rightEye.y) * 0.5 * scale;
  const span = isMouth
    ? Math.abs(landmarks.mouthRight.x - landmarks.mouthLeft.x) * scale
    : Math.abs(landmarks.rightEye.x - landmarks.leftEye.x) * scale;

  const half = clamp((isMouth ? span * 0.95 : span * 0.82) / zoom, 48, canvasW * 0.48);
  const w = half * 2;
  const h = w; // square crop keeps the mirror undistorted
  return {
    x: clamp(cx - half, 0, Math.max(0, canvasW - w)),
    y: clamp(cy - half, 0, Math.max(0, canvasH - h)),
    w,
    h,
  };
}

// Mobile: the floating preview occupies most of a small screen and covers the
// stage + controls, so it starts collapsed as a small dock button. We remember
// an explicit user-expand within the session so a refresh keeps their choice.
function isMobileViewport(): boolean {
  return typeof window !== 'undefined' && window.innerWidth < 640;
}

function readPrefs(): Prefs {
  const mobile = isMobileViewport();
  try {
    const raw = localStorage.getItem('voxframe-sticky-preview');
    if (raw) {
      const p = JSON.parse(raw);
      return {
        region: ['face', 'mouth', 'eyes'].includes(p.region) ? p.region : 'face',
        zoomIdx: Number.isInteger(p.zoomIdx) ? clamp(p.zoomIdx, 0, ZOOM_STEPS.length - 1) : 0,
        // Cap the preview size on phones so an expanded dock never dominates the screen.
        sizeIdx: Number.isInteger(p.sizeIdx)
          ? clamp(p.sizeIdx, 0, mobile ? 1 : SIZE_STEPS.length - 1)
          : mobile ? 0 : 1,
        corner: [0, 1, 2, 3].includes(p.corner) ? p.corner : 0,
        minimized: mobile
          ? sessionStorage.getItem('voxframe-sticky-mobile-open') !== '1'
          : Boolean(p.minimized),
      };
    }
  } catch {
    // Ignore malformed / unavailable storage
  }
  return {
    region: 'face',
    zoomIdx: 0,
    sizeIdx: mobile ? 0 : 1,
    corner: 0,
    minimized: mobile,
  };
}

function cornerPosition(corner: Corner, w: number, h: number) {
  const right = corner === 0 || corner === 2;
  const bottom = corner === 0 || corner === 1;
  return {
    x: clamp(right ? window.innerWidth - w - 12 : 12, 4, Math.max(4, window.innerWidth - w)),
    y: clamp(
      bottom ? window.innerHeight - h - 84 : 76,
      68,
      Math.max(68, window.innerHeight - h)
    ),
  };
}

export default function StickyPreview({ sourceCanvasRef, renderSeqRef, landmarks, hidden }: StickyPreviewProps) {
  const [prefs, setPrefs] = useState<Prefs>(readPrefs);
  const [pos, setPos] = useState<{ x: number; y: number } | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const regionRef = useRef(prefs.region);
  const zoomRef = useRef(prefs.zoomIdx);
  const landmarksRef = useRef(landmarks);
  const dragRef = useRef<{ dx: number; dy: number } | null>(null);

  const size = SIZE_STEPS[prefs.sizeIdx];
  const frameW = size + FRAME_PAD;
  const frameH = size + HEADER_H + FRAME_PAD;

  landmarksRef.current = landmarks;
  regionRef.current = prefs.region;
  zoomRef.current = prefs.zoomIdx;

  const persistTimerRef = useRef<number | null>(null);
  const pendingPrefsRef = useRef<Prefs | null>(null);

  const persist = useCallback((next: Prefs) => {
    pendingPrefsRef.current = next;
    if (persistTimerRef.current !== null) {
      window.clearTimeout(persistTimerRef.current);
    }
    persistTimerRef.current = window.setTimeout(() => {
      persistTimerRef.current = null;
      const toSave = pendingPrefsRef.current;
      pendingPrefsRef.current = null;
      if (!toSave) return;
      try {
        localStorage.setItem('voxframe-sticky-preview', JSON.stringify(toSave));
      } catch {
        // Ignore storage errors
      }
    }, 180);
  }, []);

  useEffect(() => {
    return () => {
      if (persistTimerRef.current !== null) {
        window.clearTimeout(persistTimerRef.current);
        persistTimerRef.current = null;
      }
      if (pendingPrefsRef.current) {
        const toSave = pendingPrefsRef.current;
        pendingPrefsRef.current = null;
        try {
          localStorage.setItem('voxframe-sticky-preview', JSON.stringify(toSave));
        } catch {
          // Ignore storage errors
        }
      }
    };
  }, []);

  const update = useCallback((patch: Partial<Prefs>) => {
    setPrefs((prev) => {
      const next = { ...prev, ...patch };
      persist(next);
      // Track an explicit expand on mobile for the current tab session.
      if (patch.minimized === false && isMobileViewport()) {
        try { sessionStorage.setItem('voxframe-sticky-mobile-open', '1'); } catch { /* ignore */ }
      }
      return next;
    });
  }, [persist]);

  // Live mirror: copy the real render canvas whenever the source frame or crop settings change.
  useEffect(() => {
    if (hidden || prefs.minimized) return;
    let raf = 0;
    let cachedDst: HTMLCanvasElement | null = null;
    let cachedCtx: CanvasRenderingContext2D | null = null;
    let lastDrawnSeq = -1;
    let lastRegion: PreviewRegion | null = null;
    let lastZoomIdx = -1;
    let lastDstW = -1;
    let lastDstH = -1;
    let lastLandmarks: FaceLandmarks | null = null;
    const draw = () => {
      if (!document.hidden) {
        const src = sourceCanvasRef.current;
        const dst = canvasRef.current;
        if (src && dst && src.width > 0 && src.height > 0) {
          const curSeq = renderSeqRef ? renderSeqRef.current : -1;
          const dirty =
            !renderSeqRef ||
            curSeq !== lastDrawnSeq ||
            lastRegion !== regionRef.current ||
            lastZoomIdx !== zoomRef.current ||
            lastDstW !== dst.width ||
            lastDstH !== dst.height ||
            lastLandmarks !== landmarksRef.current;
          if (dirty) {
            if (cachedDst !== dst) {
              cachedDst = dst;
              cachedCtx = dst.getContext('2d');
            }
            const ctx = cachedCtx;
            if (ctx) {
              const rect = getRegionRect(
                regionRef.current,
                landmarksRef.current,
                src.width,
                src.height,
                ZOOM_STEPS[zoomRef.current]
              );
              ctx.clearRect(0, 0, dst.width, dst.height);
              ctx.imageSmoothingEnabled = true;
              ctx.imageSmoothingQuality = 'high';
              ctx.drawImage(src, rect.x, rect.y, rect.w, rect.h, 0, 0, dst.width, dst.height);
              lastDrawnSeq = curSeq;
              lastRegion = regionRef.current;
              lastZoomIdx = zoomRef.current;
              lastDstW = dst.width;
              lastDstH = dst.height;
              lastLandmarks = landmarksRef.current;
            }
          }
        }
      }
      raf = requestAnimationFrame(draw);
    };
    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, [hidden, prefs.minimized, sourceCanvasRef, renderSeqRef]);

  // Initial / corner / size docking position.
  useEffect(() => {
    if (prefs.minimized && isMobileViewport()) {
      // Collapsed phone dock: park it just under the top bar, out of the way of
      // the stage and the bottom controls (instead of mid-screen over buttons).
      setPos({ x: Math.max(4, window.innerWidth - 60), y: Math.max(68, window.innerHeight - 148) });
    } else {
      setPos(cornerPosition(prefs.corner, frameW, frameH));
    }
  }, [prefs.minimized, prefs.corner, frameW, frameH]);

  // Keep the widget inside the viewport on resize.
  useEffect(() => {
    const onResize = () => {
      setPos((p) =>
        p
          ? {
              x: clamp(p.x, 4, Math.max(4, window.innerWidth - (prefs.minimized ? 56 : frameW))),
              y: clamp(p.y, 68, Math.max(68, window.innerHeight - (prefs.minimized ? 56 : frameH))),
            }
          : p
      );
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, [prefs.minimized, frameW, frameH]);

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!pos) return;
    dragRef.current = { dx: e.clientX - pos.x, dy: e.clientY - pos.y };
    (e.currentTarget as HTMLDivElement).setPointerCapture(e.pointerId);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragRef.current) return;
    setPos({
      x: clamp(e.clientX - dragRef.current.dx, 4, Math.max(4, window.innerWidth - frameW)),
      y: clamp(e.clientY - dragRef.current.dy, 68, Math.max(68, window.innerHeight - frameH)),
    });
  };

  const handlePointerUp = () => {
    dragRef.current = null;
  };

  if (hidden || !pos) return null;

  if (prefs.minimized) {
    return (
      <button
        type="button"
        onClick={() => update({ minimized: false })}
        title="展开实时预览 (Sticky Preview)"
        className="fixed z-[62] flex h-12 w-12 items-center justify-center rounded-full border border-emerald-400/40 bg-slate-900/85 opacity-90 backdrop-blur-md text-emerald-300 shadow-xl backdrop-blur-md transition-transform hover:scale-105 cursor-pointer"
        style={{ left: pos.x, top: pos.y }}
      >
        <ScanFace className="h-5 w-5" />
      </button>
    );
  }

  const btn = (active = false) =>
    `rounded p-1 cursor-pointer ${
      active ? 'bg-emerald-500/20 text-emerald-300' : 'text-slate-400 hover:bg-white/10'
    }`;

  return (
    <div
      className="fixed z-[62] overflow-hidden rounded-xl border border-slate-200/80 bg-slate-950 shadow-2xl ring-1 ring-black/20 pointer-events-none"
      style={{ left: pos.x, top: pos.y, width: frameW }}
    >
      {/* Drag handle + controls: only this strip captures pointer events; the canvas lets clicks through to sliders below. */}
      <div
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        className="pointer-events-auto flex h-9 touch-none items-center gap-0.5 border-b border-white/10 bg-slate-900 px-1.5 cursor-grab active:cursor-grabbing select-none"
      >
        <button
          type="button"
          onPointerDown={(e) => e.stopPropagation()}
          onClick={() => update({ corner: ((prefs.corner + 1) % 4) as Corner })}
          title="切换停靠角落"
          className={btn()}
        >
          <Move className="h-3.5 w-3.5" />
        </button>
        <span className="flex min-w-0 flex-1 items-center gap-1 text-[10px] font-semibold text-slate-300 whitespace-nowrap">
          <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-400 animate-pulse" />
          实时预览
          {size >= 250 && <span className="truncate text-slate-500">· {REGION_LABEL[prefs.region]}</span>}
        </span>
        <button
          type="button"
          onPointerDown={(e) => e.stopPropagation()}
          onClick={() => update({ region: 'face' })}
          title="全脸 / 人物动作"
          className={btn(prefs.region === 'face')}
        >
          <ScanFace className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          onPointerDown={(e) => e.stopPropagation()}
          onClick={() => update({ region: 'mouth' })}
          title="口型 · 牙齿 · 舌头细节"
          className={btn(prefs.region === 'mouth')}
        >
          <Smile className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          onPointerDown={(e) => e.stopPropagation()}
          onClick={() => update({ region: 'eyes' })}
          title="眼睛细节"
          className={btn(prefs.region === 'eyes')}
        >
          <Eye className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          onPointerDown={(e) => e.stopPropagation()}
          onClick={() => update({ zoomIdx: (prefs.zoomIdx + 1) % ZOOM_STEPS.length })}
          title="切换局部放大倍率"
          className="flex items-center gap-0.5 rounded p-1 text-[10px] font-semibold text-slate-400 hover:bg-white/10 cursor-pointer"
        >
          <ZoomIn className="h-3.5 w-3.5" />
          {ZOOM_STEPS[prefs.zoomIdx].toFixed(1)}×
        </button>
        <button
          type="button"
          onPointerDown={(e) => e.stopPropagation()}
          onClick={() => update({ sizeIdx: (prefs.sizeIdx + 1) % SIZE_STEPS.length })}
          title="切换预览窗尺寸"
          className={btn()}
        >
          <Maximize2 className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          onPointerDown={(e) => e.stopPropagation()}
          onClick={() => update({ minimized: true })}
          title="最小化预览"
          className={btn()}
        >
          <Minimize2 className="h-3.5 w-3.5" />
        </button>
      </div>

      <canvas
        ref={canvasRef}
        width={frameW}
        height={frameW}
        className="block bg-slate-950"
      />
      <div className="pointer-events-none absolute bottom-1.5 left-1.5 rounded bg-slate-950/70 px-1.5 py-0.5 text-[9px] font-medium text-emerald-300/90">
        LIVE · 实时联动
      </div>
    </div>
  );
}
