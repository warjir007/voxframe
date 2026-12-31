import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Check, Eraser, Paintbrush, RotateCcw, Sparkles, Undo2, X } from 'lucide-react';
import type { FaceLandmarks } from '../core/types';

interface SmearCropModalProps {
  portraitSrc: string;
  landmarks: FaceLandmarks;
  initialMaskUrl?: string | null;
  onSave: (maskDataUrl: string) => void;
  onClose: () => void;
}

const CANVAS_SIZE = 512;
const MAX_UNDO = 10;

export function SmearCropModal({
  portraitSrc,
  landmarks,
  initialMaskUrl,
  onSave,
  onClose,
}: SmearCropModalProps) {
  const displayCanvasRef = useRef<HTMLCanvasElement>(null);
  const maskCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const portraitImgRef = useRef<HTMLImageElement | null>(null);
  const [tool, setTool] = useState<'eraser' | 'brush'>('eraser');
  const [brushSize, setBrushSize] = useState<number>(28);
  const [undoStack, setUndoStack] = useState<ImageData[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [isDrawing, setIsDrawing] = useState(false);
  const lastPointRef = useRef<{ x: number; y: number } | null>(null);

  // Initialize hidden mask canvas & load portrait
  useEffect(() => {
    let active = true;
    const maskCanvas = document.createElement('canvas');
    maskCanvas.width = CANVAS_SIZE;
    maskCanvas.height = CANVAS_SIZE;
    const mctx = maskCanvas.getContext('2d', { willReadFrequently: true })!;
    maskCanvasRef.current = maskCanvas;

    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      if (!active) return;
      portraitImgRef.current = img;

      if (initialMaskUrl) {
        const maskImg = new Image();
        maskImg.onload = () => {
          if (!active) return;
          mctx.clearRect(0, 0, CANVAS_SIZE, CANVAS_SIZE);
          mctx.drawImage(maskImg, 0, 0, CANVAS_SIZE, CANVAS_SIZE);
          pushUndo();
          setLoaded(true);
          renderPreview();
        };
        maskImg.src = initialMaskUrl;
      } else {
        // Build initial head + neck silhouette mask
        mctx.fillStyle = '#ffffff';
        mctx.beginPath();
        const le = landmarks.leftEye ?? { x: 350, y: 400 };
        const re = landmarks.rightEye ?? { x: 650, y: 400 };
        const chin = landmarks.chinBottom ?? { x: 500, y: 850 };
        const top = landmarks.faceTop ?? { x: 500, y: 150 };

        const cx = ((le.x + re.x) * 0.5 / 1000) * CANVAS_SIZE;
        const cy = ((top.y + chin.y) * 0.5 / 1000) * CANVAS_SIZE;
        const rx = (Math.abs(re.x - le.x) * 1.55 / 1000) * CANVAS_SIZE;
        const ry = (Math.abs(chin.y - top.y) * 0.65 / 1000) * CANVAS_SIZE;

        mctx.ellipse(cx, cy, Math.max(40, rx), Math.max(60, ry), 0, 0, Math.PI * 2);
        mctx.fill();

        // Add neck trapezoid
        const chinY = (chin.y / 1000) * CANVAS_SIZE;
        mctx.beginPath();
        mctx.moveTo(cx - rx * 0.55, chinY - 20);
        mctx.lineTo(cx + rx * 0.55, chinY - 20);
        mctx.lineTo(cx + rx * 0.7, CANVAS_SIZE);
        mctx.lineTo(cx - rx * 0.7, CANVAS_SIZE);
        mctx.closePath();
        mctx.fill();

        pushUndo();
        setLoaded(true);
        renderPreview();
      }
    };
    img.src = portraitSrc;

    return () => {
      active = false;
    };
  }, [portraitSrc, initialMaskUrl, landmarks]);

  const pushUndo = useCallback(() => {
    const mask = maskCanvasRef.current;
    if (!mask) return;
    const mctx = mask.getContext('2d', { willReadFrequently: true });
    if (!mctx) return;
    const data = mctx.getImageData(0, 0, CANVAS_SIZE, CANVAS_SIZE);
    setUndoStack((prev) => [...prev.slice(-MAX_UNDO + 1), data]);
  }, []);

  const handleUndo = useCallback(() => {
    if (undoStack.length <= 1) return;
    const mask = maskCanvasRef.current;
    if (!mask) return;
    const mctx = mask.getContext('2d', { willReadFrequently: true });
    if (!mctx) return;
    const nextStack = [...undoStack];
    nextStack.pop(); // discard current
    const prevData = nextStack[nextStack.length - 1];
    if (prevData) {
      mctx.putImageData(prevData, 0, 0);
      setUndoStack(nextStack);
      renderPreview();
    }
  }, [undoStack]);

  const renderPreview = useCallback(() => {
    const display = displayCanvasRef.current;
    const mask = maskCanvasRef.current;
    const img = portraitImgRef.current;
    if (!display || !mask || !img) return;

    const ctx = display.getContext('2d');
    if (!ctx) return;

    ctx.clearRect(0, 0, CANVAS_SIZE, CANVAS_SIZE);

    // 1. Draw subtle checkered background for transparent/clipped areas
    const patSize = 16;
    for (let y = 0; y < CANVAS_SIZE; y += patSize) {
      for (let x = 0; x < CANVAS_SIZE; x += patSize) {
        ctx.fillStyle = ((x / patSize + y / patSize) % 2 === 0) ? '#181e28' : '#0f141d';
        ctx.fillRect(x, y, patSize, patSize);
      }
    }

    // 2. Draw portrait masked by current painted alpha
    ctx.save();
    ctx.drawImage(mask, 0, 0, CANVAS_SIZE, CANVAS_SIZE);
    ctx.globalCompositeOperation = 'source-in';
    ctx.drawImage(img, 0, 0, CANVAS_SIZE, CANVAS_SIZE);
    ctx.restore();

    // 3. Draw semi-transparent portrait background so user sees what is being erased
    ctx.save();
    ctx.globalAlpha = 0.22;
    ctx.drawImage(img, 0, 0, CANVAS_SIZE, CANVAS_SIZE);
    ctx.restore();
  }, []);

  const drawStroke = useCallback(
    (p1: { x: number; y: number }, p2: { x: number; y: number }, isErase: boolean) => {
      const mask = maskCanvasRef.current;
      if (!mask) return;
      const mctx = mask.getContext('2d');
      if (!mctx) return;

      mctx.save();
      mctx.lineCap = 'round';
      mctx.lineJoin = 'round';
      mctx.lineWidth = brushSize;

      if (isErase) {
        mctx.globalCompositeOperation = 'destination-out';
        mctx.strokeStyle = 'rgba(0,0,0,1)';
      } else {
        mctx.globalCompositeOperation = 'source-over';
        mctx.strokeStyle = '#ffffff';
      }

      mctx.beginPath();
      mctx.moveTo(p1.x, p1.y);
      mctx.lineTo(p2.x, p2.y);
      mctx.stroke();
      mctx.restore();

      renderPreview();
    },
    [brushSize, renderPreview]
  );

  const getCanvasCoords = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const x = ((e.clientX - rect.left) / rect.width) * CANVAS_SIZE;
    const y = ((e.clientY - rect.top) / rect.height) * CANVAS_SIZE;
    return { x, y };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    const pt = getCanvasCoords(e);
    setIsDrawing(true);
    lastPointRef.current = pt;
    pushUndo();
    drawStroke(pt, pt, tool === 'eraser');
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!isDrawing || !lastPointRef.current) return;
    const pt = getCanvasCoords(e);
    drawStroke(lastPointRef.current, pt, tool === 'eraser');
    lastPointRef.current = pt;
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!isDrawing) return;
    setIsDrawing(false);
    lastPointRef.current = null;
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // Ignore if pointer capture release throws
    }
  };

  // Smart action: automatically trim lower-right chin / collar background artifacts
  const handleCleanRightChin = () => {
    const mask = maskCanvasRef.current;
    if (!mask) return;
    const mctx = mask.getContext('2d');
    if (!mctx) return;

    pushUndo();
    const chin = landmarks.chinBottom ?? { x: 500, y: 850 };
    const mouthR = landmarks.mouthRight ?? { x: 600, y: 650 };

    const chinPxX = (chin.x / 1000) * CANVAS_SIZE;
    const chinPxY = (chin.y / 1000) * CANVAS_SIZE;
    const mouthRPxX = (mouthR.x / 1000) * CANVAS_SIZE;

    const startX = Math.max(chinPxX + 10, mouthRPxX);
    const startY = chinPxY - 25;

    mctx.save();
    mctx.globalCompositeOperation = 'destination-out';
    mctx.fillStyle = 'rgba(0,0,0,1)';
    mctx.beginPath();
    mctx.moveTo(startX, startY);
    mctx.lineTo(CANVAS_SIZE, startY - 20);
    mctx.lineTo(CANVAS_SIZE, CANVAS_SIZE);
    mctx.lineTo(chinPxX, CANVAS_SIZE);
    mctx.closePath();
    mctx.fill();
    mctx.restore();

    renderPreview();
  };

  const handleSave = () => {
    const mask = maskCanvasRef.current;
    if (!mask) return;
    const dataUrl = mask.toDataURL('image/png');
    onSave(dataUrl);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-[120] flex items-center justify-center bg-black/80 backdrop-blur-sm p-3">
      <div className="flex max-h-[95vh] w-full max-w-lg flex-col rounded-2xl border border-slate-700 bg-slate-900 shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-800 px-4 py-3">
          <div className="flex items-center gap-2">
            <span className="text-base font-bold text-slate-100">
              🖌️ 涂抹裁剪头部与颈部多余部分
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-800 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Toolbar */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 bg-slate-950/60 px-4 py-2">
          {/* Tool switch */}
          <div className="flex rounded-lg bg-slate-800/80 p-0.5" role="group">
            <button
              type="button"
              onClick={() => setTool('eraser')}
              className={`flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${
                tool === 'eraser'
                  ? 'bg-rose-500 text-white shadow'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              <Eraser className="h-3.5 w-3.5" />
              <span>橡皮擦 (裁剪多余)</span>
            </button>
            <button
              type="button"
              onClick={() => setTool('brush')}
              className={`flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${
                tool === 'brush'
                  ? 'bg-teal-500 text-slate-950 shadow'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              <Paintbrush className="h-3.5 w-3.5" />
              <span>画笔 (补涂保留)</span>
            </button>
          </div>

          {/* Brush size */}
          <div className="flex items-center gap-2">
            <span className="text-xs text-slate-400">粗细:</span>
            {[14, 28, 48, 72].map((sz) => (
              <button
                key={sz}
                type="button"
                onClick={() => setBrushSize(sz)}
                className={`h-7 w-7 rounded-md text-xs font-medium ${
                  brushSize === sz
                    ? 'border border-sky-400 bg-sky-500/20 text-sky-200'
                    : 'bg-slate-800 text-slate-400 hover:text-white'
                }`}
              >
                {sz}
              </button>
            ))}
          </div>

          {/* Undo */}
          <button
            type="button"
            disabled={undoStack.length <= 1}
            onClick={handleUndo}
            className="flex items-center gap-1 rounded-md bg-slate-800 px-2.5 py-1.5 text-xs font-medium text-slate-300 hover:bg-slate-700 disabled:opacity-40"
          >
            <Undo2 className="h-3.5 w-3.5" />
            <span>撤销</span>
          </button>
        </div>

        {/* Quick Helper Button */}
        <div className="flex items-center justify-between bg-slate-850 px-4 py-1.5 text-xs text-slate-300 border-b border-slate-800/80">
          <span>用橡皮擦在画面上涂抹，即可去除下巴或颈部多出来的边缘杂质。</span>
          <button
            type="button"
            onClick={handleCleanRightChin}
            className="flex shrink-0 items-center gap-1 rounded-md border border-amber-500/40 bg-amber-500/20 px-2 py-1 text-[11px] font-semibold text-amber-200 hover:bg-amber-500/30"
          >
            <Sparkles className="h-3 w-3" />
            <span>⚡ 一键清除右下巴杂质</span>
          </button>
        </div>

        {/* Canvas area */}
        <div className="relative flex flex-1 items-center justify-center overflow-auto p-4 bg-slate-950">
          {!loaded && (
            <div className="absolute inset-0 flex items-center justify-center text-sm text-slate-400">
              正在载入肖像与裁剪蒙版...
            </div>
          )}
          <canvas
            ref={displayCanvasRef}
            width={CANVAS_SIZE}
            height={CANVAS_SIZE}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerUp}
            className="aspect-square max-h-[58vh] w-auto max-w-full touch-none select-none rounded-xl border border-slate-700 shadow-xl cursor-crosshair"
          />
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between border-t border-slate-800 px-4 py-3 bg-slate-900">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg bg-slate-800 px-4 py-2 text-xs font-semibold text-slate-300 hover:bg-slate-700"
          >
            取消
          </button>
          <button
            type="button"
            onClick={handleSave}
            className="flex items-center gap-1.5 rounded-lg bg-teal-500 px-5 py-2 text-xs font-bold text-slate-950 shadow-md hover:bg-teal-400 active:bg-teal-600"
          >
            <Check className="h-4 w-4" />
            <span>保存并应用裁剪 (更新 3D 贴合)</span>
          </button>
        </div>
      </div>
    </div>
  );
}
