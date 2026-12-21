import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Check,
  Eraser,
  Eye,
  Mic,
  Paintbrush,
  Shield,
  ShieldCheck,
  ShieldOff,
  Trash2,
  Undo2,
  Wand2,
} from 'lucide-react';
import { getThroatConfig, resolveFullLandmarks } from '../../core/anchorStorage';
import type { FaceLandmarks, Point2D, ThroatMotionConfig } from '../../core/types';
import {
  CHIN_PROTECT_MASK_RES,
  primeChinProtectMaskCanvas,
} from '../../player/lib/renderer/chinProtectMask';

export interface ChinProtectMaskPainterProps {
  landmarks: FaceLandmarks;
  zoom?: number;
  dockContainer: HTMLElement | null;
  suppressPaint?: boolean;
  initialTool?: 'brush' | 'eraser';
  previewSpeakingDeform?: boolean;
  onTogglePreviewSpeakingDeform?: () => void;
  onUpdateThroatConfig: (patch: Partial<ThroatMotionConfig>) => void;
  onClose: () => void;
}

const MASK_RES = CHIN_PROTECT_MASK_RES;
const COORD_SPACE = 1000;
const BRUSH_SIZES = [10, 20, 36, 56, 84];

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

export const ChinProtectMaskPainter: React.FC<ChinProtectMaskPainterProps> = ({
  landmarks,
  zoom = 1,
  dockContainer,
  suppressPaint = false,
  initialTool = 'brush',
  previewSpeakingDeform = false,
  onTogglePreviewSpeakingDeform,
  onUpdateThroatConfig,
  onClose,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const loadedUrlRef = useRef<string | null>(null);
  const historyRef = useRef<ImageData[]>([]);
  const isDrawingRef = useRef(false);
  const lastPtRef = useRef<Point2D | null>(null);
  const activePointerIdRef = useRef<number | null>(null);

  const throatCfg = useMemo(() => getThroatConfig(landmarks), [landmarks]);
  const currentMaskUrl = throatCfg.chinProtectMaskDataUrl ?? '';
  const protectEnabled = throatCfg.chinProtectMaskEnabled !== false;

  const throatCfgRef = useRef(throatCfg);
  throatCfgRef.current = throatCfg;

  const [tool, setTool] = useState<'brush' | 'eraser'>(initialTool);
  const [brushSize, setBrushSize] = useState<number>(36);
  const [softBrush, setSoftBrush] = useState<boolean>(true);
  const [maskOpacity, setMaskOpacity] = useState<number>(0.54);
  const [comparingOriginal, setComparingOriginal] = useState<boolean>(false);
  const [canUndo, setCanUndo] = useState<boolean>(false);
  const [isPointerInside, setIsPointerInside] = useState<boolean>(false);
  const [cursorPos, setCursorPos] = useState<Point2D>({ x: 500, y: 780 });
  const [hintText, setHintText] = useState<string | null>(
    '涂抹模式：橙色区域像素将 100% 锁定，说话张嘴或启用 3D 网格时不会被拉伸扭曲'
  );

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
        primeChinProtectMaskCanvas(undefined, null);
        loadedUrlRef.current = '';
        onUpdateThroatConfig({
          chinProtectMaskDataUrl: undefined,
        });
        setHintText('保护区已清空（所有区域将按默认参数参与形变）');
        return;
      }

      const dataUrl = canvas.toDataURL('image/png');
      loadedUrlRef.current = dataUrl;
      primeChinProtectMaskCanvas(dataUrl, canvas);
      onUpdateThroatConfig({
        chinProtectMaskDataUrl: dataUrl,
        chinProtectMaskEnabled: true,
      });
    },
    [onUpdateThroatConfig]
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

  // Load existing protection mask when mounted or changed externally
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
      ctx.fillStyle = '#f59e0b';
      ctx.fillRect(0, 0, MASK_RES, MASK_RES);
      ctx.restore();
      primeChinProtectMaskCanvas(targetUrl, canvas);
    };
    img.src = targetUrl;
  }, [currentMaskUrl]);

  const handleAutoFillBelowChin = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return;

    pushHistory();
    const fullLm = resolveFullLandmarks(landmarks);
    const scale = MASK_RES / COORD_SPACE;

    const jawPts = [
      fullLm.chinJawLeft,
      fullLm.chinLeft,
      fullLm.chinBottom,
      fullLm.chinRight,
      fullLm.chinJawRight,
    ];
    const minJawX = Math.min(...jawPts.map((p) => p.x));
    const maxJawX = Math.max(...jawPts.map((p) => p.x));
    const jawSpan = Math.max(40, maxJawX - minJawX);
    const chinOffsetY = Math.max(2.5, Math.min(8, jawSpan * 0.032));
    const leftPadX = clamp(minJawX - jawSpan * 0.45, 0, COORD_SPACE);
    const rightPadX = clamp(maxJawX + jawSpan * 0.45, 0, COORD_SPACE);

    ctx.clearRect(0, 0, MASK_RES, MASK_RES);
    ctx.save();
    ctx.globalCompositeOperation = 'source-over';
    try {
      ctx.filter = 'blur(4px)';
    } catch {
      // Ignore if blur filter is unsupported
    }
    ctx.fillStyle = '#f59e0b';
    ctx.beginPath();
    ctx.moveTo(leftPadX * scale, clamp(jawPts[0].y + chinOffsetY, 0, COORD_SPACE) * scale);
    for (let i = 0; i < jawPts.length; i++) {
      ctx.lineTo(
        jawPts[i].x * scale,
        clamp(jawPts[i].y + chinOffsetY, 0, COORD_SPACE) * scale
      );
    }
    ctx.lineTo(rightPadX * scale, clamp(jawPts[jawPts.length - 1].y + chinOffsetY, 0, COORD_SPACE) * scale);
    ctx.lineTo(rightPadX * scale, MASK_RES);
    ctx.lineTo(leftPadX * scale, MASK_RES);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    syncMaskToApp(false);
    setHintText('已自动生成下巴下方保护区，可继续涂抹或用橡皮擦微调边界');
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

  // Keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)
      ) {
        return;
      }
      if ((e.ctrlKey || e.metaKey) && (e.key === 'z' || e.key === 'Z')) {
        e.preventDefault();
        handleUndo();
      } else if (e.key === 'b' || e.key === 'B') {
        setTool('brush');
      } else if (e.key === 'e' || e.key === 'E') {
        setTool('eraser');
      } else if (e.key === '[') {
        setBrushSize((prev) => Math.max(6, prev - 6));
      } else if (e.key === ']') {
        setBrushSize((prev) => Math.min(120, prev + 6));
      } else if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleUndo, onClose]);

  const getNormPoint = (clientX: number, clientY: number): Point2D | null => {
    const canvas = canvasRef.current;
    if (!canvas) return null;
    const rect = canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    return {
      x: clamp(((clientX - rect.left) / rect.width) * COORD_SPACE, 0, COORD_SPACE),
      y: clamp(((clientY - rect.top) / rect.height) * COORD_SPACE, 0, COORD_SPACE),
    };
  };

  const paintDab = (ctx: CanvasRenderingContext2D, px: number, py: number, radiusPx: number) => {
    if (softBrush) {
      const grad = ctx.createRadialGradient(px, py, radiusPx * 0.42, px, py, radiusPx);
      if (tool === 'eraser') {
        grad.addColorStop(0, 'rgba(0, 0, 0, 1)');
        grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
      } else {
        grad.addColorStop(0, 'rgba(245, 158, 11, 1)');
        grad.addColorStop(1, 'rgba(245, 158, 11, 0)');
      }
      ctx.fillStyle = grad;
    } else {
      ctx.fillStyle = tool === 'eraser' ? 'rgba(0, 0, 0, 1)' : '#f59e0b';
    }
    ctx.beginPath();
    ctx.arc(px, py, radiusPx, 0, Math.PI * 2);
    ctx.fill();
  };

  const drawSegment = (p1: Point2D, p2: Point2D) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return;

    const scale = MASK_RES / COORD_SPACE;
    const x1 = p1.x * scale;
    const y1 = p1.y * scale;
    const x2 = p2.x * scale;
    const y2 = p2.y * scale;
    const radiusPx = Math.max(2, brushSize * 0.5 * scale);

    ctx.save();
    ctx.globalCompositeOperation = tool === 'eraser' ? 'destination-out' : 'source-over';

    const dist = Math.hypot(x2 - x1, y2 - y1);
    const step = Math.max(1.5, radiusPx * (softBrush ? 0.22 : 0.35));
    const count = Math.max(1, Math.ceil(dist / step));
    for (let i = 0; i <= count; i++) {
      const t = i / count;
      paintDab(ctx, x1 + (x2 - x1) * t, y1 + (y2 - y1) * t, radiusPx);
    }

    ctx.restore();
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (e.pointerType === 'touch' && !e.isPrimary) return;
    e.preventDefault();
    e.stopPropagation();
    const pt = getNormPoint(e.clientX, e.clientY);
    if (!pt) return;

    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore synthetic pointer capture errors
    }
    activePointerIdRef.current = e.pointerId;
    isDrawingRef.current = true;
    lastPtRef.current = pt;
    setCursorPos(pt);
    setHintText(null);

    pushHistory();
    drawSegment(pt, pt);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const pt = getNormPoint(e.clientX, e.clientY);
    if (pt) {
      setCursorPos(pt);
      setIsPointerInside(true);
    }
    if (!isDrawingRef.current || e.pointerId !== activePointerIdRef.current) return;
    if (!pt || !lastPtRef.current) return;
    e.stopPropagation();
    drawSegment(lastPtRef.current, pt);
    lastPtRef.current = pt;
  };

  const finishStroke = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!isDrawingRef.current || e.pointerId !== activePointerIdRef.current) return;
    e.stopPropagation();
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // Ignore
    }
    isDrawingRef.current = false;
    lastPtRef.current = null;
    activePointerIdRef.current = null;
    syncMaskToApp(true);
  };

  const fullLm = useMemo(() => resolveFullLandmarks(landmarks), [landmarks]);
  const jawGuidePoints = useMemo(() => {
    const pts = [
      fullLm.chinJawLeft,
      fullLm.chinLeft,
      fullLm.chinBottom,
      fullLm.chinRight,
      fullLm.chinJawRight,
    ];
    return pts.map((p) => `${p.x},${p.y}`).join(' ');
  }, [fullLm]);

  const invScale = 1 / Math.max(1, Math.pow(zoom, 0.72));
  const brushRadiusNorm = brushSize * 0.5;

  const dockUi = dockContainer
    ? createPortal(
        <>
          {/* Top floating header badge */}
          <div className="pointer-events-none absolute inset-x-0 top-2.5 z-40 flex flex-col items-center gap-1 px-2.5">
            <div className="flex max-w-full items-center gap-2 rounded-lg border border-amber-400/75 bg-slate-900/92 px-3 py-1.5 text-[11px] sm:text-xs font-semibold text-amber-100 shadow-lg backdrop-blur-md">
              <Shield className="h-3.5 w-3.5 shrink-0 text-amber-400" />
              <span className="truncate">涂抹定义下巴像素防扭曲保护区</span>
              <span className="hidden md:inline border-l border-white/20 pl-2 text-[10px] font-normal text-slate-300">
                橙色=绝对锁定像素（不随下巴/喉咙扭曲） · 擦除=恢复随动
              </span>
            </div>
            {hintText && (
              <div className="rounded-md border border-amber-300/40 bg-slate-950/90 px-2.5 py-1 text-[10.5px] font-medium text-amber-200 shadow-md backdrop-blur-md">
                {hintText}
              </div>
            )}
          </div>

          {/* Bottom floating toolbar dock */}
          <div className="pointer-events-auto absolute inset-x-0 bottom-2.5 z-40 flex justify-center px-2 sm:px-3">
            <div className="flex max-w-full flex-nowrap sm:flex-wrap items-center justify-start sm:justify-center gap-1.5 overflow-x-auto no-scrollbar rounded-xl border border-white/20 bg-slate-900/95 p-1.5 sm:p-2 text-xs text-white shadow-2xl backdrop-blur-md">
              {/* Brush vs Eraser */}
              <div className="flex shrink-0 items-center rounded-lg bg-white/10 p-0.5">
                <button
                  type="button"
                  onClick={() => setTool('brush')}
                  className={`flex min-h-[32px] items-center gap-1 rounded-md px-2.5 py-1 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                    tool === 'brush'
                      ? 'bg-amber-400 text-slate-950 shadow-sm'
                      : 'text-slate-300 hover:text-white'
                  }`}
                  title="涂抹锁定保护像素 (B)"
                >
                  <Paintbrush className="h-3.5 w-3.5" />
                  <span>涂抹保护</span>
                </button>
                <button
                  type="button"
                  onClick={() => setTool('eraser')}
                  className={`flex min-h-[32px] items-center gap-1 rounded-md px-2.5 py-1 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                    tool === 'eraser'
                      ? 'bg-rose-500 text-white shadow-sm'
                      : 'text-slate-300 hover:text-white'
                  }`}
                  title="擦除保护区域 (E)"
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
                    ? 'bg-amber-500/25 text-amber-200 border border-amber-400/45'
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

              {/* Opacity + Compare */}
              <div className="flex shrink-0 items-center gap-1.5 border-l border-white/15 pl-2">
                <span className="text-[10.5px] font-medium text-slate-400">透明度:</span>
                <input
                  type="range"
                  min={0.15}
                  max={0.9}
                  step={0.05}
                  value={maskOpacity}
                  onChange={(e) => setMaskOpacity(Number(e.target.value))}
                  className="h-1.5 w-16 cursor-pointer accent-amber-400"
                  title="调整保护区预览透明度"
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
                  title="按住暂时隐藏橙色保护区以对比原图边缘"
                >
                  <Eye className="h-3 w-3" />
                  <span>对比</span>
                </button>
              </div>

              {/* Actions */}
              <div className="flex shrink-0 items-center gap-1 border-l border-white/15 pl-2">
                {onTogglePreviewSpeakingDeform && (
                  <button
                    type="button"
                    onClick={onTogglePreviewSpeakingDeform}
                    className={`inline-flex min-h-[32px] items-center gap-1 rounded-md px-2 py-1 text-[11px] font-semibold whitespace-nowrap cursor-pointer transition-colors ${
                      previewSpeakingDeform
                        ? 'bg-sky-400 text-slate-950 font-bold shadow-sm'
                        : 'border border-sky-400/40 bg-sky-500/15 text-sky-200 hover:bg-sky-500/30'
                    }`}
                    title="实时预览说话张嘴效果，边画边检查下巴下方是否被拉扯"
                  >
                    <Mic className="h-3.5 w-3.5" />
                    <span>{previewSpeakingDeform ? '停止试说' : '试说检验'}</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={handleAutoFillBelowChin}
                  className="inline-flex min-h-[32px] items-center gap-1 rounded-md border border-amber-400/45 bg-amber-500/20 px-2 py-1 text-[11px] font-medium text-amber-200 hover:bg-amber-500/35 whitespace-nowrap cursor-pointer"
                  title="按当前下巴轮廓一键填充下方颈部/衣领保护区"
                >
                  <Wand2 className="h-3.5 w-3.5" />
                  <span>下巴下方填充</span>
                </button>

                {currentMaskUrl && (
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateThroatConfig({ chinProtectMaskEnabled: !protectEnabled })
                    }
                    className={`inline-flex min-h-[32px] items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium whitespace-nowrap cursor-pointer ${
                      protectEnabled
                        ? 'bg-emerald-500/20 text-emerald-200 border border-emerald-400/40'
                        : 'bg-white/10 text-slate-400 border border-white/10'
                    }`}
                    title="临时启用或暂停保护区锁定效果"
                  >
                    {protectEnabled ? (
                      <ShieldCheck className="h-3.5 w-3.5" />
                    ) : (
                      <ShieldOff className="h-3.5 w-3.5" />
                    )}
                    <span>{protectEnabled ? '保护:开' : '保护:关'}</span>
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
                  title="清空下巴保护区"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  <span>清空</span>
                </button>

                <button
                  type="button"
                  onClick={onClose}
                  className="inline-flex min-h-[32px] items-center gap-1 rounded-md bg-amber-400 px-3 py-1 text-xs font-bold text-slate-950 hover:bg-amber-300 shadow-md whitespace-nowrap cursor-pointer"
                  title="完成保护区涂抹 (Esc)"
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
          opacity: comparingOriginal ? 0 : protectEnabled ? maskOpacity : maskOpacity * 0.35,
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

      {/* Subtle jaw contour guide + cursor ring */}
      <svg
        viewBox="0 0 1000 1000"
        className="pointer-events-none absolute inset-0 h-full w-full"
      >
        <polyline
          points={jawGuidePoints}
          fill="none"
          stroke="rgba(56, 189, 248, 0.72)"
          strokeWidth={1.8 * invScale}
          strokeDasharray={`${6 * invScale} ${4 * invScale}`}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <circle
          cx={fullLm.chinBottom.x}
          cy={fullLm.chinBottom.y}
          r={3.2 * invScale}
          fill="rgba(56, 189, 248, 0.9)"
          stroke="#0f172a"
          strokeWidth={1.2 * invScale}
        />

        {isPointerInside && !suppressPaint && (
          <g>
            <circle
              cx={cursorPos.x}
              cy={cursorPos.y}
              r={brushRadiusNorm}
              fill={tool === 'eraser' ? 'rgba(244, 63, 94, 0.18)' : 'rgba(245, 158, 11, 0.22)'}
              stroke={tool === 'eraser' ? '#fb7185' : '#fbbf24'}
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
