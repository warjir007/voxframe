import { useCallback, useEffect, useRef, useState } from 'react';
import type { FaceLandmarks } from '../core/types';
import { applyImageCorsPolicy } from '../core/helpers/portraitImage';
import { FACE_MESH_OVAL_LOOP } from '../player/lib/renderer/faceMeshTopology';

export interface TracedHairResult {
  width: number;
  height: number;
  alpha: Uint8ClampedArray;
  dataUrl: string;
}

interface Props {
  portraitSrc: string;
  landmarks: FaceLandmarks;
  /** Existing traced mask to resume editing, if any. */
  initialMaskDataUrl?: string | null;
  /** Existing AI/auto hair segmentation mask for one-tap pre-fill. */
  aiMaskDataUrl?: string | null;
  onApply: (result: TracedHairResult) => void;
  onClose: () => void;
}

const CANVAS_SIZE = 512;
const MAX_UNDO = 20;

export function HairTracerModal({
  portraitSrc,
  landmarks,
  initialMaskDataUrl,
  aiMaskDataUrl,
  onApply,
  onClose,
}: Props) {
  const maskCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const displayCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const portraitImgRef = useRef<HTMLImageElement | null>(null);
  const drawingRef = useRef(false);
  const lastPtRef = useRef<{ x: number; y: number } | null>(null);
  const undoStackRef = useRef<ImageData[]>([]);

  const [tool, setTool] = useState<'brush' | 'eraser'>('brush');
  const [brushSize, setBrushSize] = useState(32);
  const [overlayAlpha, setOverlayAlpha] = useState(0.55);
  const [showGuide, setShowGuide] = useState(true);
  const [undoCount, setUndoCount] = useState(0);
  const [coveragePct, setCoveragePct] = useState(0);
  const [hint, setHint] = useState('沿原图头发边缘涂抹，即可直接生成贴合 3D 头部的立体发型');

  const updateCoverage = useCallback(() => {
    const mc = maskCanvasRef.current;
    if (!mc) return;
    const ctx = mc.getContext('2d', { willReadFrequently: true });
    if (!ctx) return;
    const data = ctx.getImageData(0, 0, CANVAS_SIZE, CANVAS_SIZE).data;
    let filled = 0;
    const step = 4;
    let total = 0;
    for (let i = 3; i < data.length; i += 4 * step) {
      total++;
      if (data[i] > 60) filled++;
    }
    setCoveragePct(total > 0 ? Math.round((filled / total) * 100) : 0);
  }, []);

  const renderComposite = useCallback(() => {
    const dc = displayCanvasRef.current;
    const mc = maskCanvasRef.current;
    if (!dc || !mc) return;
    const ctx = dc.getContext('2d');
    if (!ctx) return;

    ctx.clearRect(0, 0, CANVAS_SIZE, CANVAS_SIZE);
    // Checkerboard dark backing for transparent portrait margins.
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(0, 0, CANVAS_SIZE, CANVAS_SIZE);

    const img = portraitImgRef.current;
    if (img && img.complete && img.naturalWidth > 0) {
      ctx.drawImage(img, 0, 0, CANVAS_SIZE, CANVAS_SIZE);
    }

    // Translucent warm-amber highlight showing the painted hair silhouette.
    ctx.save();
    ctx.globalAlpha = overlayAlpha;
    ctx.drawImage(mc, 0, 0);
    ctx.restore();

    // Optional faint face contour guide so users don't accidentally cover the eyes/mouth.
    if (showGuide) {
      const verts = landmarks.headSphere?.meshData?.verts;
      ctx.save();
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.72)';
      ctx.lineWidth = 1.6;
      ctx.setLineDash([5, 4]);
      if (verts && verts.length >= 468 * 3) {
        ctx.beginPath();
        FACE_MESH_OVAL_LOOP.forEach((id, i) => {
          const x = (verts[id * 3] / 1000) * CANVAS_SIZE;
          const y = (verts[id * 3 + 1] / 1000) * CANVAS_SIZE;
          if (i === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        });
        ctx.closePath();
        ctx.stroke();
      } else {
        const le = landmarks.leftEye;
        const re = landmarks.rightEye;
        const cx = ((le.x + re.x) * 0.5 / 1000) * CANVAS_SIZE;
        const cy = (((le.y + re.y) * 0.5 + landmarks.chinBottom.y) * 0.48 / 1000) * CANVAS_SIZE;
        const rx = Math.max(40, (Math.abs(re.x - le.x) * 1.15 / 1000) * CANVAS_SIZE);
        const ry = Math.max(55, ((landmarks.chinBottom.y - le.y) * 0.9 / 1000) * CANVAS_SIZE);
        ctx.beginPath();
        ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.restore();
    }
  }, [landmarks, overlayAlpha, showGuide]);

  const loadMaskDataUrl = useCallback((dataUrl: string, recordUndo: boolean, mode: 'raw' | 'ai-hair') => {
    const mc = maskCanvasRef.current;
    if (!mc) return;
    const mctx = mc.getContext('2d', { willReadFrequently: true });
    if (!mctx) return;

    const img = new Image();
    img.onload = () => {
      if (recordUndo) {
        undoStackRef.current.push(mctx.getImageData(0, 0, CANVAS_SIZE, CANVAS_SIZE));
        if (undoStackRef.current.length > MAX_UNDO) undoStackRef.current.shift();
        setUndoCount(undoStackRef.current.length);
      }
      const tmp = document.createElement('canvas');
      tmp.width = CANVAS_SIZE;
      tmp.height = CANVAS_SIZE;
      const tctx = tmp.getContext('2d', { willReadFrequently: true })!;
      tctx.drawImage(img, 0, 0, CANVAS_SIZE, CANVAS_SIZE);
      const src = tctx.getImageData(0, 0, CANVAS_SIZE, CANVAS_SIZE).data;
      const out = mctx.createImageData(CANVAS_SIZE, CANVAS_SIZE);

      // Build exclusion ellipse over inner face when importing a combined head+hair mask.
      const verts = landmarks.headSphere?.meshData?.verts;
      let fcx = CANVAS_SIZE * 0.5, fcy = CANVAS_SIZE * 0.5, frx = CANVAS_SIZE * 0.17, fry = CANVAS_SIZE * 0.22;
      if (verts && verts.length >= 468 * 3) {
        const left = verts[234 * 3], right = verts[454 * 3];
        const top = verts[10 * 3 + 1], chin = verts[152 * 3 + 1];
        fcx = (((left + right) * 0.5) / 1000) * CANVAS_SIZE;
        fcy = (((top + chin) * 0.52) / 1000) * CANVAS_SIZE;
        frx = (Math.abs(right - left) * 0.48 / 1000) * CANVAS_SIZE;
        fry = ((chin - top) * 0.48 / 1000) * CANVAS_SIZE;
      }

      for (let y = 0; y < CANVAS_SIZE; y++) {
        for (let x = 0; x < CANVAS_SIZE; x++) {
          const i = (y * CANVAS_SIZE + x) * 4;
          let a = src[i + 3];
          if (mode === 'ai-hair' && a > 40) {
            const e = ((x - fcx) / frx) ** 2 + ((y - fcy) / fry) ** 2;
            if (e < 1 && y > fcy - fry * 0.85) a = 0;
          }
          if (a > 24) {
            out.data[i] = 245;
            out.data[i + 1] = 158;
            out.data[i + 2] = 11;
            out.data[i + 3] = a;
          }
        }
      }
      mctx.putImageData(out, 0, 0);
      renderComposite();
      updateCoverage();
      if (mode === 'ai-hair') setHint('已载入 AI 识别轮廓，可直接用画笔/橡皮修补细节');
    };
    img.src = dataUrl;
  }, [landmarks, renderComposite, updateCoverage]);

  // Initialise backing mask canvas & load portrait image.
  useEffect(() => {
    const mc = document.createElement('canvas');
    mc.width = CANVAS_SIZE;
    mc.height = CANVAS_SIZE;
    maskCanvasRef.current = mc;

    const img = new Image();
    applyImageCorsPolicy(img, portraitSrc);
    img.onload = () => {
      portraitImgRef.current = img;
      renderComposite();
    };
    img.src = portraitSrc;

    if (initialMaskDataUrl) {
      loadMaskDataUrl(initialMaskDataUrl, false, 'raw');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [portraitSrc]);

  useEffect(() => {
    renderComposite();
  }, [renderComposite]);

  const undo = useCallback(() => {
    const mc = maskCanvasRef.current;
    const prev = undoStackRef.current.pop();
    if (!mc || !prev) return;
    const mctx = mc.getContext('2d');
    if (!mctx) return;
    mctx.putImageData(prev, 0, 0);
    setUndoCount(undoStackRef.current.length);
    renderComposite();
    updateCoverage();
  }, [renderComposite, updateCoverage]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        undo();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose, undo]);

  const getCanvasPt = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const dc = displayCanvasRef.current!;
    const rect = dc.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) / Math.max(1, rect.width)) * CANVAS_SIZE,
      y: ((e.clientY - rect.top) / Math.max(1, rect.height)) * CANVAS_SIZE,
    };
  };

  const strokeSegment = (from: { x: number; y: number }, to: { x: number; y: number }) => {
    const mc = maskCanvasRef.current;
    if (!mc) return;
    const mctx = mc.getContext('2d');
    if (!mctx) return;
    mctx.save();
    mctx.lineCap = 'round';
    mctx.lineJoin = 'round';
    mctx.lineWidth = brushSize;
    if (tool === 'eraser') {
      mctx.globalCompositeOperation = 'destination-out';
      mctx.strokeStyle = 'rgba(0,0,0,1)';
    } else {
      mctx.globalCompositeOperation = 'source-over';
      mctx.strokeStyle = 'rgba(245, 158, 11, 1)';
    }
    mctx.beginPath();
    mctx.moveTo(from.x, from.y);
    mctx.lineTo(to.x, to.y);
    mctx.stroke();
    mctx.restore();
    renderComposite();
  };

  const onPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    const mc = maskCanvasRef.current;
    if (mc) {
      const mctx = mc.getContext('2d', { willReadFrequently: true });
      if (mctx) {
        undoStackRef.current.push(mctx.getImageData(0, 0, CANVAS_SIZE, CANVAS_SIZE));
        if (undoStackRef.current.length > MAX_UNDO) undoStackRef.current.shift();
        setUndoCount(undoStackRef.current.length);
      }
    }
    const pt = getCanvasPt(e);
    drawingRef.current = true;
    lastPtRef.current = pt;
    strokeSegment(pt, { x: pt.x + 0.01, y: pt.y + 0.01 });
  };

  const onPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drawingRef.current || !lastPtRef.current) return;
    const pt = getCanvasPt(e);
    strokeSegment(lastPtRef.current, pt);
    lastPtRef.current = pt;
  };

  const onPointerUp = () => {
    if (!drawingRef.current) return;
    drawingRef.current = false;
    lastPtRef.current = null;
    updateCoverage();
  };

  const handleClear = () => {
    const mc = maskCanvasRef.current;
    if (!mc) return;
    const mctx = mc.getContext('2d', { willReadFrequently: true });
    if (!mctx) return;
    undoStackRef.current.push(mctx.getImageData(0, 0, CANVAS_SIZE, CANVAS_SIZE));
    if (undoStackRef.current.length > MAX_UNDO) undoStackRef.current.shift();
    setUndoCount(undoStackRef.current.length);
    mctx.clearRect(0, 0, CANVAS_SIZE, CANVAS_SIZE);
    renderComposite();
    updateCoverage();
    setHint('已清空画布，重新沿原图头发边缘涂抹即可');
  };

  const handleApply = () => {
    const mc = maskCanvasRef.current;
    if (!mc) return;
    const mctx = mc.getContext('2d', { willReadFrequently: true });
    if (!mctx) return;
    const data = mctx.getImageData(0, 0, CANVAS_SIZE, CANVAS_SIZE).data;
    const alpha = new Uint8ClampedArray(CANVAS_SIZE * CANVAS_SIZE);
    for (let i = 0; i < alpha.length; i++) alpha[i] = data[i * 4 + 3];
    onApply({
      width: CANVAS_SIZE,
      height: CANVAS_SIZE,
      alpha,
      dataUrl: mc.toDataURL('image/png'),
    });
  };

  return (
    <div
      className="fixed inset-0 z-[150] flex items-center justify-center bg-slate-950/85 p-3 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="临摹原图头发到 3D 头部"
    >
      <div className="flex max-h-[95dvh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-slate-700 bg-slate-900 text-slate-100 shadow-2xl">
        <header className="flex items-center justify-between gap-2 border-b border-slate-800 px-4 py-3">
          <div className="min-w-0">
            <h3 className="truncate text-base font-bold">临摹头发到 3D 头部</h3>
            <p className="truncate text-xs text-slate-400">{hint}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="关闭临摹窗口"
            className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-slate-800 text-lg text-slate-200 hover:bg-slate-700"
          >
            ×
          </button>
        </header>

        <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto p-4 sm:flex-row">
          {/* Interactive square tracing canvas */}
          <div className="relative mx-auto aspect-square w-full max-w-[420px] shrink-0 overflow-hidden rounded-xl border border-slate-700 bg-slate-950">
            <canvas
              ref={displayCanvasRef}
              width={CANVAS_SIZE}
              height={CANVAS_SIZE}
              onPointerDown={onPointerDown}
              onPointerMove={onPointerMove}
              onPointerUp={onPointerUp}
              onPointerCancel={onPointerUp}
              onPointerLeave={onPointerUp}
              className="h-full w-full touch-none select-none cursor-crosshair"
            />
            <span className="pointer-events-none absolute right-2 bottom-2 rounded-md bg-slate-950/75 px-2 py-0.5 text-[11px] tabular-nums text-amber-300">
              覆盖 {coveragePct}%
            </span>
          </div>

          {/* Tools & sliders */}
          <div className="flex min-w-0 flex-1 flex-col gap-2.5 text-xs">
            <div className="flex gap-2">
              <button
                type="button"
                aria-pressed={tool === 'brush'}
                onClick={() => setTool('brush')}
                className={`min-h-10 flex-1 rounded-lg px-2 font-semibold transition-colors ${
                  tool === 'brush'
                    ? 'bg-amber-500 text-slate-950'
                    : 'bg-slate-800 text-slate-200 hover:bg-slate-700'
                }`}
              >
                🖌 画笔
              </button>
              <button
                type="button"
                aria-pressed={tool === 'eraser'}
                onClick={() => setTool('eraser')}
                className={`min-h-10 flex-1 rounded-lg px-2 font-semibold transition-colors ${
                  tool === 'eraser'
                    ? 'bg-sky-500 text-slate-950'
                    : 'bg-slate-800 text-slate-200 hover:bg-slate-700'
                }`}
              >
                🧽 橡皮
              </button>
            </div>

            <label className="flex min-h-9 items-center gap-2">
              <span className="w-12 shrink-0 text-slate-300">粗细</span>
              <input
                type="range"
                min={8}
                max={90}
                step={2}
                value={brushSize}
                onChange={(e) => setBrushSize(Number(e.target.value))}
                className="h-8 min-w-0 flex-1 accent-amber-500"
              />
              <span className="w-9 text-right tabular-nums text-slate-400">{brushSize}</span>
            </label>

            <label className="flex min-h-9 items-center gap-2">
              <span className="w-12 shrink-0 text-slate-300">透明度</span>
              <input
                type="range"
                min={0.2}
                max={0.85}
                step={0.05}
                value={overlayAlpha}
                onChange={(e) => setOverlayAlpha(Number(e.target.value))}
                className="h-8 min-w-0 flex-1 accent-amber-500"
              />
              <span className="w-9 text-right tabular-nums text-slate-400">
                {Math.round(overlayAlpha * 100)}%
              </span>
            </label>

            <label className="flex min-h-9 cursor-pointer items-center gap-2 text-slate-200">
              <input
                type="checkbox"
                checked={showGuide}
                onChange={(e) => setShowGuide(e.target.checked)}
                className="h-4 w-4 accent-sky-500"
              />
              <span>显示脸部参考轮廓</span>
            </label>

            <div className="flex gap-2 pt-1">
              <button
                type="button"
                disabled={undoCount === 0}
                onClick={undo}
                className="min-h-9 flex-1 rounded-lg bg-slate-800 px-2 font-semibold text-slate-200 hover:bg-slate-700 disabled:opacity-40"
              >
                撤销
              </button>
              <button
                type="button"
                onClick={handleClear}
                className="min-h-9 flex-1 rounded-lg bg-slate-800 px-2 font-semibold text-slate-200 hover:bg-slate-700"
              >
                清空
              </button>
            </div>

            {aiMaskDataUrl && (
              <button
                type="button"
                onClick={() => loadMaskDataUrl(aiMaskDataUrl, true, 'ai-hair')}
                className="min-h-9 rounded-lg border border-amber-500/40 bg-amber-500/15 px-3 font-semibold text-amber-200 hover:bg-amber-500/25"
              >
                ✨ 载入 AI 识别轮廓继续修补
              </button>
            )}

            <p className="mt-auto rounded-lg bg-slate-800/60 p-2.5 leading-relaxed text-slate-300">
              提示：尽量沿着刘海、鬓角和外侧长发涂抹，留出蓝虚线内的五官区域；应用后会自动生成带原图纹理与后脑勺包裹的立体 3D 头发。
            </p>
          </div>
        </div>

        <footer className="flex items-center justify-end gap-2 border-t border-slate-800 px-4 py-3">
          <button
            type="button"
            onClick={onClose}
            className="min-h-10 rounded-lg bg-slate-800 px-4 text-sm font-semibold text-slate-200 hover:bg-slate-700"
          >
            取消
          </button>
          <button
            type="button"
            onClick={handleApply}
            className="min-h-10 rounded-lg bg-amber-500 px-5 text-sm font-bold text-slate-950 hover:bg-amber-400"
          >
            应用到 3D 头部
          </button>
        </footer>
      </div>
    </div>
  );
}

export default HairTracerModal;
