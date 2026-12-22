import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Check,
  Eraser,
  Eye,
  Loader2,
  Paintbrush,
  Sparkles,
  Trash2,
  Undo2,
  Wand2,
} from 'lucide-react';
import { resolveFullLandmarks } from '../../core/anchorStorage';
import type { FaceLandmarks, Point2D } from '../../core/types';
import {
  NECK_REGION_MASK_RES,
  primeNeckRegionMaskCanvas,
} from '../../player/lib/renderer/neckRegionMask';

export interface NeckRegionMaskPainterProps {
  landmarks: FaceLandmarks;
  zoom?: number;
  dockContainer: HTMLElement | null;
  suppressPaint?: boolean;
  initialTool?: 'brush' | 'eraser';
  onUpdateNeckRegion: (patch: {
    neckRegionMaskDataUrl?: string;
    neckRegionMaskEnabled?: boolean;
  }) => void;
  onAutoDetectNeckMediaPipe?: () => Promise<string | null> | void;
  mediaPipeNeckFitting?: boolean;
  mediaPipeNeckStatus?: string | null;
  onClose: () => void;
}

const MASK_RES = NECK_REGION_MASK_RES;
const COORD_SPACE = 1000;
const BRUSH_SIZES = [14, 24, 38, 56, 80];

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

export const NeckRegionMaskPainter: React.FC<NeckRegionMaskPainterProps> = ({
  landmarks,
  zoom = 1,
  dockContainer,
  suppressPaint = false,
  initialTool = 'brush',
  onUpdateNeckRegion,
  onAutoDetectNeckMediaPipe,
  mediaPipeNeckFitting = false,
  mediaPipeNeckStatus = null,
  onClose,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const loadedUrlRef = useRef<string | null>(null);
  const historyRef = useRef<ImageData[]>([]);
  const isDrawingRef = useRef(false);
  const lastPtRef = useRef<Point2D | null>(null);
  const activePointerIdRef = useRef<number | null>(null);

  const currentMaskUrl = landmarks.neckRegionMaskDataUrl ?? '';
  const maskEnabled = landmarks.neckRegionMaskEnabled !== false;

  const [tool, setTool] = useState<'brush' | 'eraser'>(initialTool);
  const [brushSize, setBrushSize] = useState<number>(38);
  const [softBrush, setSoftBrush] = useState<boolean>(true);
  const [maskOpacity, setMaskOpacity] = useState<number>(0.48);
  const [comparingOriginal, setComparingOriginal] = useState<boolean>(false);
  const [canUndo, setCanUndo] = useState<boolean>(false);
  const [isPointerInside, setIsPointerInside] = useState<boolean>(false);
  const [cursorPos, setCursorPos] = useState<Point2D>({ x: 500, y: 680 });
  const [hintText, setHintText] = useState<string | null>(
    '涂抹精修模式：青色区域为参与 3D 转头衔接的颈部轮廓；可补涂下颌下方衔接处，用橡皮擦除误选的衣领、头发或背景'
  );

  const jawGuide = useMemo(() => {
    const full = resolveFullLandmarks(landmarks);
    return {
      pts: [
        full.chinJawLeft,
        full.chinLeft,
        full.chinBottom,
        full.chinRight,
        full.chinJawRight,
      ]
        .map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`)
        .join(' '),
      throat: full.throat,
    };
  }, [landmarks]);

  useEffect(() => {
    setTool(initialTool);
  }, [initialTool]);

  const syncMaskToApp = useCallback(
    (explicitEmptyCheck = true) => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      if (!ctx) return;

      let hasPixels = true;
      if (explicitEmptyCheck) {
        const data = ctx.getImageData(0, 0, MASK_RES, MASK_RES).data;
        hasPixels = false;
        for (let i = 3; i < data.length; i += 16) {
          if (data[i] > 12) {
            hasPixels = true;
            break;
          }
        }
      }

      if (!hasPixels) {
        primeNeckRegionMaskCanvas(undefined, null);
        loadedUrlRef.current = '';
        onUpdateNeckRegion({
          neckRegionMaskDataUrl: undefined,
        });
        setHintText('颈部区域已清空（可点击「MediaPipe 识别」或重新涂抹）');
        return;
      }

      const dataUrl = canvas.toDataURL('image/png');
      loadedUrlRef.current = dataUrl;
      primeNeckRegionMaskCanvas(dataUrl, canvas);
      onUpdateNeckRegion({
        neckRegionMaskDataUrl: dataUrl,
        neckRegionMaskEnabled: true,
      });
    },
    [onUpdateNeckRegion]
  );

  const pushHistory = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return;
    historyRef.current.push(ctx.getImageData(0, 0, MASK_RES, MASK_RES));
    if (historyRef.current.length > 24) {
      historyRef.current.shift();
    }
    setCanUndo(historyRef.current.length > 0);
  }, []);

  const handleUndo = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return;
    const prev = historyRef.current.pop();
    if (!prev) return;
    ctx.putImageData(prev, 0, 0);
    setCanUndo(historyRef.current.length > 0);
    syncMaskToApp(true);
  }, [syncMaskToApp]);

  // Load existing neck mask when mounted or updated externally (e.g. MediaPipe detection)
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return;

    const targetUrl = currentMaskUrl;
    if (loadedUrlRef.current === targetUrl) return;
    loadedUrlRef.current = targetUrl;

    if (!targetUrl) {
      ctx.clearRect(0, 0, MASK_RES, MASK_RES);
      return;
    }

    const img = new Image();
    img.onload = () => {
      if (loadedUrlRef.current !== targetUrl) return;
      ctx.clearRect(0, 0, MASK_RES, MASK_RES);
      ctx.save();
      ctx.globalCompositeOperation = 'source-over';
      ctx.drawImage(img, 0, 0, MASK_RES, MASK_RES);
      ctx.globalCompositeOperation = 'source-in';
      ctx.fillStyle = '#2dd4bf';
      ctx.fillRect(0, 0, MASK_RES, MASK_RES);
      ctx.restore();
      primeNeckRegionMaskCanvas(targetUrl, canvas);
    };
    img.src = targetUrl;
  }, [currentMaskUrl]);

  // Quick geometric neck draft from landmarks when user wants a fast starting shape
  const handleAutoDraftFromLandmarks = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return;

    const full = resolveFullLandmarks(landmarks);
    const scale = MASK_RES / COORD_SPACE;
    const eyeMidY = (full.leftEye.y + full.rightEye.y) * 0.5;
    const eyeSpan = Math.max(
      40,
      Math.hypot(full.rightEye.x - full.leftEye.x, full.rightEye.y - full.leftEye.y)
    );
    const faceH = Math.max(80, full.chinBottom.y - eyeMidY, eyeSpan * 1.15);
    const neckCx = (full.chinBottom.x * 0.52 + full.throat.x * 0.48) * scale;
    const topY = Math.max(0, (full.chinBottom.y - faceH * 0.08) * scale);
    const botY = Math.min(MASK_RES, Math.max(full.throat.y + faceH * 0.24, full.chinBottom.y + faceH * 0.52) * scale);
    const topHalfW = Math.max(12, Math.abs(full.chinRight.x - full.chinLeft.x) * 0.72 * scale);
    const botHalfW = topHalfW * 1.22;

    pushHistory();
    ctx.clearRect(0, 0, MASK_RES, MASK_RES);
    ctx.save();
    try {
      ctx.filter = 'blur(4px)';
    } catch {
      // Ignore if unsupported
    }
    ctx.fillStyle = '#2dd4bf';
    ctx.beginPath();
    ctx.moveTo(neckCx - topHalfW, topY);
    ctx.lineTo(neckCx + topHalfW, topY);
    ctx.quadraticCurveTo(neckCx + topHalfW * 1.04, (topY + botY) * 0.52, neckCx + botHalfW, botY);
    ctx.lineTo(neckCx - botHalfW, botY);
    ctx.quadraticCurveTo(neckCx - topHalfW * 1.04, (topY + botY) * 0.52, neckCx - topHalfW, topY);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    syncMaskToApp(false);
    setHintText('已生成颈部参考轮廓初稿，请用画笔补齐或用橡皮擦除衣领与背景');
  }, [landmarks, pushHistory, syncMaskToApp]);

  const handleClearMask = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return;
    pushHistory();
    ctx.clearRect(0, 0, MASK_RES, MASK_RES);
    syncMaskToApp(true);
  }, [pushHistory, syncMaskToApp]);

  const getNormPoint = useCallback((clientX: number, clientY: number): Point2D | null => {
    const canvas = canvasRef.current;
    if (!canvas) return null;
    const rect = canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    return {
      x: clamp(((clientX - rect.left) / rect.width) * COORD_SPACE, 0, COORD_SPACE),
      y: clamp(((clientY - rect.top) / rect.height) * COORD_SPACE, 0, COORD_SPACE),
    };
  }, []);

  const stampSegment = useCallback(
    (from: Point2D, to: Point2D) => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      if (!ctx) return;

      const scale = MASK_RES / COORD_SPACE;
      const radiusPx = Math.max(2, (brushSize * 0.5) * scale);
      const dist = Math.hypot((to.x - from.x) * scale, (to.y - from.y) * scale);
      const stepPx = Math.max(1.5, radiusPx * 0.24);
      const steps = Math.max(1, Math.ceil(dist / stepPx));

      ctx.save();
      ctx.globalCompositeOperation = tool === 'eraser' ? 'destination-out' : 'source-over';
      for (let i = 0; i <= steps; i++) {
        const t = steps === 0 ? 1 : i / steps;
        const cx = (from.x + (to.x - from.x) * t) * scale;
        const cy = (from.y + (to.y - from.y) * t) * scale;
        if (softBrush) {
          const grad = ctx.createRadialGradient(cx, cy, radiusPx * 0.24, cx, cy, radiusPx);
          if (tool === 'eraser') {
            grad.addColorStop(0, 'rgba(0,0,0,1)');
            grad.addColorStop(0.68, 'rgba(0,0,0,0.75)');
            grad.addColorStop(1, 'rgba(0,0,0,0)');
          } else {
            grad.addColorStop(0, 'rgba(45,212,191,0.92)');
            grad.addColorStop(0.68, 'rgba(45,212,191,0.52)');
            grad.addColorStop(1, 'rgba(45,212,191,0)');
          }
          ctx.fillStyle = grad;
        } else {
          ctx.fillStyle = tool === 'eraser' ? 'rgba(0,0,0,1)' : '#2dd4bf';
        }
        ctx.beginPath();
        ctx.arc(cx, cy, radiusPx, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    },
    [brushSize, softBrush, tool]
  );

  const handlePointerDown = useCallback(
    (e: React.PointerEvent<HTMLCanvasElement>) => {
      if (suppressPaint || e.button !== 0) return;
      e.preventDefault();
      e.stopPropagation();
      const pt = getNormPoint(e.clientX, e.clientY);
      if (!pt) return;
      pushHistory();
      isDrawingRef.current = true;
      activePointerIdRef.current = e.pointerId;
      lastPtRef.current = pt;
      setCursorPos(pt);
      setIsPointerInside(true);
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        // Ignore if unsupported
      }
      stampSegment(pt, pt);
    },
    [getNormPoint, pushHistory, stampSegment, suppressPaint]
  );

  const handlePointerMove = useCallback(
    (e: React.PointerEvent<HTMLCanvasElement>) => {
      const pt = getNormPoint(e.clientX, e.clientY);
      if (!pt) return;
      setCursorPos(pt);
      setIsPointerInside(true);
      if (!isDrawingRef.current || activePointerIdRef.current !== e.pointerId || suppressPaint) {
        return;
      }
      e.preventDefault();
      e.stopPropagation();
      const prev = lastPtRef.current ?? pt;
      stampSegment(prev, pt);
      lastPtRef.current = pt;
    },
    [getNormPoint, stampSegment, suppressPaint]
  );

  const finishStroke = useCallback(
    (e: React.PointerEvent<HTMLCanvasElement>) => {
      if (!isDrawingRef.current || activePointerIdRef.current !== e.pointerId) return;
      isDrawingRef.current = false;
      activePointerIdRef.current = null;
      lastPtRef.current = null;
      try {
        if (e.currentTarget.hasPointerCapture(e.pointerId)) {
          e.currentTarget.releasePointerCapture(e.pointerId);
        }
      } catch {
        // Ignore
      }
      syncMaskToApp(true);
    },
    [syncMaskToApp]
  );

  // Keyboard shortcuts (B = brush, E = eraser, [ / ] = resize, Ctrl+Z = undo, Esc = done)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement
      ) {
        return;
      }
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      } else if (e.key === 'b' || e.key === 'B') {
        setTool('brush');
      } else if (e.key === 'e' || e.key === 'E') {
        setTool('eraser');
      } else if (e.key === '[') {
        setBrushSize((sz) => clamp(sz - 8, 8, 120));
      } else if (e.key === ']') {
        setBrushSize((sz) => clamp(sz + 8, 8, 120));
      } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        handleUndo();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleUndo, onClose]);

  const brushRadiusNorm = brushSize * 0.5;
  const invScale = 1 / Math.max(0.5, zoom);
  const displayHint = mediaPipeNeckStatus || hintText;

  const dockUi = dockContainer
    ? createPortal(
        <>
          {/* Compact Top Status Hint */}
          {displayHint && (
            <div className="pointer-events-none absolute left-1/2 top-2.5 z-40 -translate-x-1/2 max-w-[92%] rounded-full border border-teal-400/40 bg-slate-950/88 px-3.5 py-1.5 text-[11px] font-medium text-teal-100 shadow-lg backdrop-blur-md text-center truncate">
              {displayHint}
            </div>
          )}

          {/* Bottom Floating Toolbar */}
          <div className="pointer-events-auto absolute bottom-3 left-1/2 z-40 -translate-x-1/2 max-w-[96vw] overflow-x-auto rounded-xl border border-teal-400/35 bg-slate-950/92 px-2.5 py-2 shadow-2xl backdrop-blur-md">
            <div className="flex flex-nowrap items-center gap-2">
              {/* Tool Switch */}
              <div className="flex shrink-0 items-center gap-1">
                <button
                  type="button"
                  onClick={() => setTool('brush')}
                  className={`inline-flex min-h-[32px] items-center gap-1 rounded-md px-2.5 py-1 text-[11px] font-bold whitespace-nowrap cursor-pointer transition-colors ${
                    tool === 'brush'
                      ? 'bg-teal-400 text-slate-950 shadow'
                      : 'bg-white/10 text-slate-200 hover:bg-white/20'
                  }`}
                  title="补涂颈部区域 (B)"
                >
                  <Paintbrush className="h-3.5 w-3.5" />
                  <span>涂抹</span>
                </button>
                <button
                  type="button"
                  onClick={() => setTool('eraser')}
                  className={`inline-flex min-h-[32px] items-center gap-1 rounded-md px-2.5 py-1 text-[11px] font-bold whitespace-nowrap cursor-pointer transition-colors ${
                    tool === 'eraser'
                      ? 'bg-rose-500 text-white shadow'
                      : 'bg-white/10 text-slate-200 hover:bg-white/20'
                  }`}
                  title="擦除多余衣领/头发/背景 (E)"
                >
                  <Eraser className="h-3.5 w-3.5" />
                  <span>擦除</span>
                </button>
              </div>

              {/* Soft vs Hard Edge */}
              <button
                type="button"
                onClick={() => setSoftBrush((v) => !v)}
                className={`min-h-[32px] shrink-0 rounded-md px-2 py-1 text-[11px] font-medium whitespace-nowrap cursor-pointer transition-colors ${
                  softBrush
                    ? 'bg-teal-500/25 text-teal-200 border border-teal-400/45'
                    : 'bg-white/10 text-slate-300 hover:bg-white/20 border border-transparent'
                }`}
                title="切换柔和羽化过渡或硬边缘画笔"
              >
                {softBrush ? '柔边' : '硬边'}
              </button>

              {/* Size Presets */}
              <div className="flex shrink-0 items-center gap-1 border-l border-white/15 pl-2">
                <span className="text-[10.5px] font-medium text-slate-400">大小:</span>
                {BRUSH_SIZES.map((sz) => (
                  <button
                    key={sz}
                    type="button"
                    onClick={() => setBrushSize(sz)}
                    className={`min-h-[28px] min-w-[28px] rounded px-1.5 py-0.5 font-mono text-[10.5px] font-medium transition-colors cursor-pointer ${
                      brushSize === sz
                        ? 'bg-white text-slate-950 font-bold'
                        : 'bg-white/10 text-slate-300 hover:bg-white/20'
                    }`}
                  >
                    {sz}
                  </button>
                ))}
              </div>

              {/* Mask Opacity + Compare */}
              <div className="flex shrink-0 items-center gap-1.5 border-l border-white/15 pl-2">
                <span className="text-[10.5px] font-medium text-slate-400">显色:</span>
                <input
                  type="range"
                  min={0.1}
                  max={0.85}
                  step={0.05}
                  value={maskOpacity}
                  onChange={(e) => setMaskOpacity(Number(e.target.value))}
                  className="h-1.5 w-14 cursor-pointer accent-teal-400"
                  title="调整青色颈部预览遮罩透明度"
                />
                <button
                  type="button"
                  onPointerDown={() => setComparingOriginal(true)}
                  onPointerUp={() => setComparingOriginal(false)}
                  onPointerLeave={() => setComparingOriginal(false)}
                  onPointerCancel={() => setComparingOriginal(false)}
                  className={`inline-flex min-h-[28px] items-center gap-1 rounded px-1.5 py-0.5 text-[10.5px] font-medium whitespace-nowrap cursor-pointer transition-colors ${
                    comparingOriginal
                      ? 'bg-cyan-400 text-slate-950 font-bold'
                      : 'bg-white/10 text-slate-200 hover:bg-white/20'
                  }`}
                  title="按住隐藏遮罩查看原图边缘"
                >
                  <Eye className="h-3 w-3" />
                  <span>原图</span>
                </button>
              </div>

              {/* Actions */}
              <div className="flex shrink-0 items-center gap-1 border-l border-white/15 pl-2">
                {onAutoDetectNeckMediaPipe && (
                  <button
                    type="button"
                    disabled={mediaPipeNeckFitting}
                    onClick={async () => {
                      pushHistory();
                      const res = await onAutoDetectNeckMediaPipe();
                      if (typeof res === 'string' && res) {
                        setHintText('MediaPipe 已识别颈部轮廓，可用画笔补涂或用橡皮擦除多余边缘');
                      }
                    }}
                    className="inline-flex min-h-[32px] items-center gap-1 rounded-md border border-teal-400/55 bg-teal-500/20 px-2 py-1 text-[11px] font-semibold text-teal-100 hover:bg-teal-500/35 disabled:cursor-wait disabled:opacity-65 whitespace-nowrap cursor-pointer"
                    title="使用 MediaPipe 一键识别颈部区域"
                  >
                    {mediaPipeNeckFitting ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Sparkles className="h-3.5 w-3.5 text-teal-300" />
                    )}
                    <span>{mediaPipeNeckFitting ? '识别中...' : 'MediaPipe 识别'}</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={handleAutoDraftFromLandmarks}
                  className="inline-flex min-h-[32px] items-center gap-1 rounded-md border border-cyan-400/45 bg-cyan-500/15 px-2 py-1 text-[11px] font-medium text-cyan-200 hover:bg-cyan-500/30 whitespace-nowrap cursor-pointer"
                  title="根据下巴与喉咙锚点生成颈部初稿"
                >
                  <Wand2 className="h-3.5 w-3.5" />
                  <span>锚点初稿</span>
                </button>

                {currentMaskUrl && (
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateNeckRegion({ neckRegionMaskEnabled: !maskEnabled })
                    }
                    className={`inline-flex min-h-[32px] items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium whitespace-nowrap cursor-pointer ${
                      maskEnabled
                        ? 'bg-emerald-500/20 text-emerald-200 border border-emerald-400/40'
                        : 'bg-white/10 text-slate-400 border border-white/10'
                    }`}
                    title="临时启用或停用已精修的颈部区域"
                  >
                    <Sparkles className="h-3.5 w-3.5" />
                    <span>{maskEnabled ? '遮罩:开' : '遮罩:关'}</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={handleUndo}
                  disabled={!canUndo}
                  className={`inline-flex min-h-[32px] items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium whitespace-nowrap cursor-pointer ${
                    canUndo
                      ? 'bg-white/10 text-slate-200 hover:bg-white/20'
                      : 'bg-white/5 text-slate-500 cursor-not-allowed'
                  }`}
                  title="撤销上一笔 (Ctrl+Z)"
                >
                  <Undo2 className="h-3.5 w-3.5" />
                  <span>撤销</span>
                </button>

                <button
                  type="button"
                  onClick={handleClearMask}
                  className="inline-flex min-h-[32px] items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium text-slate-300 hover:bg-white/10 hover:text-rose-300 whitespace-nowrap cursor-pointer"
                  title="清空颈部区域涂抹"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  <span>清空</span>
                </button>

                <button
                  type="button"
                  onClick={onClose}
                  className="inline-flex min-h-[32px] items-center gap-1 rounded-md bg-teal-400 px-3 py-1 text-xs font-bold text-slate-950 hover:bg-teal-300 shadow-md whitespace-nowrap cursor-pointer"
                  title="完成颈部区域精修 (Esc)"
                >
                  <Check className="h-3.5 w-3.5" />
                  <span>完成</span>
                </button>
              </div>
            </div>
          </div>
        </>,
        dockContainer
      )
    : null;

  return (
    <div className="absolute inset-0 z-30 select-none overflow-hidden">
      <canvas
        ref={canvasRef}
        width={MASK_RES}
        height={MASK_RES}
        style={{
          opacity: comparingOriginal ? 0 : maskEnabled ? maskOpacity : maskOpacity * 0.25,
        }}
        onPointerDown={suppressPaint ? undefined : handlePointerDown}
        onPointerMove={suppressPaint ? undefined : handlePointerMove}
        onPointerUp={suppressPaint ? undefined : finishStroke}
        onPointerCancel={suppressPaint ? undefined : finishStroke}
        onPointerEnter={() => setIsPointerInside(true)}
        onPointerLeave={() => setIsPointerInside(false)}
        className={`absolute inset-0 h-full w-full touch-none ${
          suppressPaint ? 'pointer-events-none' : 'cursor-none'
        }`}
      />

      {/* Subtle anatomical jawline safety guide + brush cursor ring */}
      <svg
        viewBox="0 0 1000 1000"
        className="pointer-events-none absolute inset-0 h-full w-full"
      >
        <polyline
          points={jawGuide.pts}
          fill="none"
          stroke="rgba(45, 212, 191, 0.72)"
          strokeWidth={1.6 * invScale}
          strokeDasharray={`${5 * invScale} ${4 * invScale}`}
        />
        <circle
          cx={jawGuide.throat.x}
          cy={jawGuide.throat.y}
          r={4 * invScale}
          fill="rgba(45, 212, 191, 0.9)"
          stroke="#0f172a"
          strokeWidth={1.2 * invScale}
        />

        {isPointerInside && !suppressPaint && (
          <g>
            <circle
              cx={cursorPos.x}
              cy={cursorPos.y}
              r={brushRadiusNorm}
              fill={tool === 'eraser' ? 'rgba(244, 63, 94, 0.18)' : 'rgba(45, 212, 191, 0.22)'}
              stroke={tool === 'eraser' ? '#fb7185' : '#2dd4bf'}
              strokeWidth={2 * invScale}
              strokeDasharray={tool === 'eraser' ? `${5 * invScale} ${3 * invScale}` : undefined}
            />
            <circle
              cx={cursorPos.x}
              cy={cursorPos.y}
              r={2.2 * invScale}
              fill="#ffffff"
            />
          </g>
        )}
      </svg>

      {dockUi}
    </div>
  );
};
