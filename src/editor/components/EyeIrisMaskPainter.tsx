import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Check,
  Eraser,
  Eye,
  Paintbrush,
  RotateCcw,
  ShieldCheck,
  ShieldOff,
  Sparkles,
  Trash2,
  Undo2,
  ZoomIn,
} from 'lucide-react';
import { getEyeCustomConfig, resolveFullLandmarks } from '../../core/anchorStorage';
import type { FaceLandmarks, Point2D } from '../../core/types';
import {
  EYE_IRIS_MASK_RES,
  primeEyeIrisMaskCanvas,
} from '../../player/lib/renderer/eyeIrisMask';

export interface EyeIrisMaskPainterProps {
  landmarks: FaceLandmarks;
  zoom?: number;
  dockContainer: HTMLElement | null;
  suppressPaint?: boolean;
  initialTool?: 'brush' | 'eraser';
  onFocusEyesZoom?: () => void;
  onUpdateSymmetricPupilPosition?: (
    sourceSide: 'left' | 'right',
    offsetX: number,
    offsetY: number
  ) => void;
  onUpdateIrisMask: (patch: {
    eyeIrisMaskDataUrl?: string;
    eyeIrisMaskEnabled?: boolean;
  }) => void;
  onUnifyScleraBase?: (enable?: boolean) => void;
  onClose: () => void;
}

const MASK_RES = EYE_IRIS_MASK_RES;
const COORD_SPACE = 1000;
const BRUSH_SIZES = [4, 8, 14, 24, 40];
const MAX_UNDO_STEPS = 14;

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

interface IrisEllipse {
  cx: number;
  cy: number;
  rx: number;
  ry: number;
  angle: number;
}

function getIrisEllipse(
  l: Point2D,
  r: Point2D,
  t: Point2D,
  b: Point2D
): IrisEllipse {
  const cx = (l.x + r.x + t.x + b.x) * 0.25;
  const cy = (l.y + r.y + t.y + b.y) * 0.25;
  const dx = r.x - l.x;
  const dy = r.y - l.y;
  const rx = Math.max(2.5, Math.hypot(dx, dy) * 0.5);
  const ry = Math.max(2.5, Math.hypot(b.x - t.x, b.y - t.y) * 0.5);
  const sign = dx >= 0 ? 1 : -1;
  const angle = Math.atan2(dy * sign, dx * sign);
  return { cx, cy, rx, ry, angle };
}

function drawDetectedIrisesToCtx(
  ctx: CanvasRenderingContext2D,
  landmarks: FaceLandmarks
): void {
  const fullLm = resolveFullLandmarks(landmarks);
  const scale = MASK_RES / COORD_SPACE;

  const leftEl = getIrisEllipse(
    fullLm.leftIrisLeft,
    fullLm.leftIrisRight,
    fullLm.leftIrisTop,
    fullLm.leftIrisBottom
  );
  const rightEl = getIrisEllipse(
    fullLm.rightIrisLeft,
    fullLm.rightIrisRight,
    fullLm.rightIrisTop,
    fullLm.rightIrisBottom
  );

  ctx.clearRect(0, 0, MASK_RES, MASK_RES);
  ctx.save();
  ctx.globalCompositeOperation = 'source-over';
  try {
    ctx.filter = 'blur(1.2px)';
  } catch {
    // Ignore if canvas blur filter is unsupported
  }
  ctx.fillStyle = '#06b6d4';

  const drawOne = (el: IrisEllipse) => {
    ctx.beginPath();
    ctx.ellipse(
      el.cx * scale,
      el.cy * scale,
      el.rx * scale,
      el.ry * scale,
      el.angle,
      0,
      Math.PI * 2
    );
    ctx.fill();
  };
  drawOne(leftEl);
  drawOne(rightEl);
  ctx.restore();
}

export const EyeIrisMaskPainter: React.FC<EyeIrisMaskPainterProps> = ({
  landmarks,
  zoom = 1,
  dockContainer,
  suppressPaint = false,
  initialTool = 'brush',
  onFocusEyesZoom,
  onUpdateSymmetricPupilPosition,
  onUpdateIrisMask,
  onUnifyScleraBase,
  onClose,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const loadedUrlRef = useRef<string | null>(null);
  const historyRef = useRef<ImageData[]>([]);
  const isDrawingRef = useRef(false);
  const lastPtRef = useRef<Point2D | null>(null);
  const activePointerIdRef = useRef<number | null>(null);
  const usedTestGazeRef = useRef(false);

  const handleClose = useCallback(() => {
    if (usedTestGazeRef.current) {
      usedTestGazeRef.current = false;
      onUpdateSymmetricPupilPosition?.('left', 0, 0);
    }
    onClose();
  }, [onClose, onUpdateSymmetricPupilPosition]);

  const currentMaskUrl = landmarks.eyeIrisMaskDataUrl ?? '';
  const maskEnabled = landmarks.eyeIrisMaskEnabled !== false;

  const [tool, setTool] = useState<'brush' | 'eraser'>(initialTool);
  const [brushSize, setBrushSize] = useState<number>(14);
  const [softBrush, setSoftBrush] = useState<boolean>(true);
  const [maskOpacity, setMaskOpacity] = useState<number>(0.52);
  const [comparingOriginal, setComparingOriginal] = useState<boolean>(false);
  const [canUndo, setCanUndo] = useState<boolean>(false);
  const [isPointerInside, setIsPointerInside] = useState<boolean>(false);
  const [cursorPos, setCursorPos] = useState<Point2D>(() => ({
    x: (landmarks.leftEye.x + landmarks.rightEye.x) * 0.5,
    y: (landmarks.leftEye.y + landmarks.rightEye.y) * 0.5,
  }));
  const [hintText, setHintText] = useState<string | null>(
    '青色=眼珠整体（瞳孔+虹膜） · 缺损处用画笔补涂，多出的睫毛/眼白/高光杂边用橡皮擦掉'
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
        primeEyeIrisMaskCanvas(undefined, null);
        loadedUrlRef.current = '';
        onUpdateIrisMask({
          eyeIrisMaskDataUrl: undefined,
        });
        setHintText('精修蒙版已清空（眼珠将按默认 MediaPipe 椭圆范围移动）');
        return;
      }

      const dataUrl = canvas.toDataURL('image/png');
      loadedUrlRef.current = dataUrl;
      primeEyeIrisMaskCanvas(dataUrl, canvas);
      onUpdateIrisMask({
        eyeIrisMaskDataUrl: dataUrl,
        eyeIrisMaskEnabled: true,
      });
    },
    [onUpdateIrisMask]
  );

  const pushHistory = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return;
    historyRef.current.push(ctx.getImageData(0, 0, MASK_RES, MASK_RES));
    if (historyRef.current.length > MAX_UNDO_STEPS) {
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

  // Load existing painted mask, OR initialize canvas visually with the detected iris ellipses
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return;

    const targetUrl = currentMaskUrl;
    if (loadedUrlRef.current === targetUrl) return;
    loadedUrlRef.current = targetUrl;

    if (!targetUrl) {
      drawDetectedIrisesToCtx(ctx, landmarks);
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
      ctx.fillStyle = '#06b6d4';
      ctx.fillRect(0, 0, MASK_RES, MASK_RES);
      ctx.restore();
      primeEyeIrisMaskCanvas(targetUrl, canvas);
    };
    img.src = targetUrl;
  }, [currentMaskUrl, landmarks]);

  const handleResetToDetectedIrises = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return;

    pushHistory();
    drawDetectedIrisesToCtx(ctx, landmarks);
    syncMaskToApp(false);
    setHintText('已恢复为当前 MediaPipe / 锚点识别的眼珠范围，可继续补涂或擦除');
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
        setBrushSize((prev) => Math.max(2, prev - 3));
      } else if (e.key === ']') {
        setBrushSize((prev) => Math.min(80, prev + 3));
      } else if (e.key === 'Escape') {
        handleClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleClose, handleUndo]);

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
        grad.addColorStop(0, 'rgba(6, 182, 212, 1)');
        grad.addColorStop(1, 'rgba(6, 182, 212, 0)');
      }
      ctx.fillStyle = grad;
    } else {
      ctx.fillStyle = tool === 'eraser' ? 'rgba(0, 0, 0, 1)' : '#06b6d4';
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
    const radiusPx = Math.max(1.2, brushSize * 0.5 * scale);

    ctx.save();
    ctx.globalCompositeOperation = tool === 'eraser' ? 'destination-out' : 'source-over';

    const dist = Math.hypot(x2 - x1, y2 - y1);
    const step = Math.max(1, radiusPx * (softBrush ? 0.22 : 0.32));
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
  const leftEyeGuide = useMemo(() => {
    const pts = [
      fullLm.leftEyeInner,
      fullLm.leftUpperLidQ1,
      fullLm.leftEyeTop,
      fullLm.leftUpperLidQ2,
      fullLm.leftEyeOuter,
      fullLm.leftLowerLidQ2,
      fullLm.leftEyeBottom,
      fullLm.leftLowerLidQ1,
    ];
    return pts.map((p) => `${p.x},${p.y}`).join(' ');
  }, [fullLm]);

  const rightEyeGuide = useMemo(() => {
    const pts = [
      fullLm.rightEyeInner,
      fullLm.rightUpperLidQ1,
      fullLm.rightEyeTop,
      fullLm.rightUpperLidQ2,
      fullLm.rightEyeOuter,
      fullLm.rightLowerLidQ2,
      fullLm.rightEyeBottom,
      fullLm.rightLowerLidQ1,
    ];
    return pts.map((p) => `${p.x},${p.y}`).join(' ');
  }, [fullLm]);

  const leftCfg = useMemo(() => getEyeCustomConfig(landmarks, 'left'), [landmarks]);
  const isScleraUniform = Boolean(leftCfg.scleraUniform);
  const gazeX = leftCfg.pupilOffsetX ?? 0;
  const gazeY = leftCfg.pupilOffsetY ?? 0;
  const isGazeTesting = Math.abs(gazeX) > 0.05 || Math.abs(gazeY) > 0.05;

  const invScale = 1 / Math.max(1, Math.pow(zoom, 0.72));
  const brushRadiusNorm = brushSize * 0.5;

  const dockUi = dockContainer
    ? createPortal(
        <>
          {/* Top floating header badge */}
          <div className="pointer-events-none absolute inset-x-0 top-2.5 z-40 flex flex-col items-center gap-1 px-2.5">
            <div className="flex max-w-full items-center gap-2 rounded-lg border border-cyan-400/75 bg-slate-900/92 px-3 py-1.5 text-[11px] sm:text-xs font-semibold text-cyan-100 shadow-lg backdrop-blur-md">
              <Sparkles className="h-3.5 w-3.5 shrink-0 text-cyan-400" />
              <span className="truncate">眼珠精准涂抹 / 擦除精修</span>
              <span className="hidden md:inline border-l border-white/20 pl-2 text-[10px] font-normal text-slate-300">
                青色=完整眼珠（随视线整体转动） · 擦除=剔除多余睫毛/眼眶边
              </span>
            </div>
            {hintText && (
              <div className="rounded-md border border-cyan-300/40 bg-slate-950/90 px-2.5 py-1 text-[10.5px] font-medium text-cyan-200 shadow-md backdrop-blur-md">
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
                      ? 'bg-cyan-400 text-slate-950 shadow-sm'
                      : 'text-slate-300 hover:text-white'
                  }`}
                  title="补涂眼珠区域 (B)"
                >
                  <Paintbrush className="h-3.5 w-3.5" />
                  <span>补涂眼珠</span>
                </button>
                <button
                  type="button"
                  onClick={() => setTool('eraser')}
                  className={`flex min-h-[32px] items-center gap-1 rounded-md px-2.5 py-1 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                    tool === 'eraser'
                      ? 'bg-rose-500 text-white shadow-sm'
                      : 'text-slate-300 hover:text-white'
                  }`}
                  title="擦除多余睫毛或眼白杂边 (E)"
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
                    ? 'bg-cyan-500/25 text-cyan-200 border border-cyan-400/45'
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
                    className={`min-h-[28px] min-w-[26px] rounded px-1.5 py-0.5 font-mono text-[10.5px] font-medium transition-colors cursor-pointer ${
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
                  className="h-1.5 w-14 cursor-pointer accent-cyan-400"
                  title="调整青色眼珠选区预览透明度"
                />
                <button
                  type="button"
                  onPointerDown={() => setComparingOriginal(true)}
                  onPointerUp={() => setComparingOriginal(false)}
                  onPointerLeave={() => setComparingOriginal(false)}
                  onPointerCancel={() => setComparingOriginal(false)}
                  className={`inline-flex min-h-[28px] items-center gap-1 rounded px-1.5 py-0.5 text-[10.5px] font-medium whitespace-nowrap cursor-pointer transition-colors ${
                    comparingOriginal
                      ? 'bg-amber-400 text-slate-950 font-bold'
                      : 'bg-white/10 text-slate-200 hover:bg-white/20'
                  }`}
                  title="按住暂时隐藏青色蒙版以对照原图眼珠边缘"
                >
                  <Eye className="h-3 w-3" />
                  <span>对比</span>
                </button>
              </div>

              {/* Live Gaze Preview Check */}
              {onUpdateSymmetricPupilPosition && (
                <div className="flex shrink-0 items-center gap-0.5 border-l border-white/15 pl-2">
                  <span className="text-[10.5px] font-medium text-slate-400 mr-0.5">试看转眼:</span>
                  <button
                    type="button"
                    onClick={() => {
                      usedTestGazeRef.current = true;
                      onUpdateSymmetricPupilPosition('left', -0.62, 0);
                    }}
                    className={`min-h-[28px] min-w-[26px] inline-flex items-center justify-center rounded px-1 cursor-pointer ${
                      gazeX < -0.25 ? 'bg-cyan-400 text-slate-950' : 'bg-white/10 text-slate-200 hover:bg-white/20'
                    }`}
                    title="试看左看"
                  >
                    <ArrowLeft className="h-3 w-3" />
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      usedTestGazeRef.current = true;
                      onUpdateSymmetricPupilPosition('left', 0, 0.58);
                    }}
                    className={`min-h-[28px] min-w-[26px] inline-flex items-center justify-center rounded px-1 cursor-pointer ${
                      gazeY > 0.25 ? 'bg-cyan-400 text-slate-950' : 'bg-white/10 text-slate-200 hover:bg-white/20'
                    }`}
                    title="试看上看"
                  >
                    <ArrowUp className="h-3 w-3" />
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      usedTestGazeRef.current = true;
                      onUpdateSymmetricPupilPosition('left', 0, -0.58);
                    }}
                    className={`min-h-[28px] min-w-[26px] inline-flex items-center justify-center rounded px-1 cursor-pointer ${
                      gazeY < -0.25 ? 'bg-cyan-400 text-slate-950' : 'bg-white/10 text-slate-200 hover:bg-white/20'
                    }`}
                    title="试看下看"
                  >
                    <ArrowDown className="h-3 w-3" />
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      usedTestGazeRef.current = true;
                      onUpdateSymmetricPupilPosition('left', 0.62, 0);
                    }}
                    className={`min-h-[28px] min-w-[26px] inline-flex items-center justify-center rounded px-1 cursor-pointer ${
                      gazeX > 0.25 ? 'bg-cyan-400 text-slate-950' : 'bg-white/10 text-slate-200 hover:bg-white/20'
                    }`}
                    title="试看右看"
                  >
                    <ArrowRight className="h-3 w-3" />
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      usedTestGazeRef.current = false;
                      onUpdateSymmetricPupilPosition('left', 0, 0);
                    }}
                    className={`min-h-[28px] rounded px-1.5 text-[10.5px] font-medium whitespace-nowrap cursor-pointer ${
                      !isGazeTesting ? 'bg-white/20 text-white' : 'bg-amber-400/20 text-amber-200 hover:bg-amber-400/35'
                    }`}
                    title="视线回中"
                  >
                    回中
                  </button>
                </div>
              )}

              {/* Actions */}
              <div className="flex shrink-0 items-center gap-1 border-l border-white/15 pl-2">
                {onUnifyScleraBase && (
                  <button
                    type="button"
                    onClick={() => {
                      const next = !isScleraUniform;
                      onUnifyScleraBase(next);
                      setHintText(
                        next
                          ? '已采样原图眼白并将全眼眶非眼珠区域统一为原图眼底色，无色差接缝'
                          : '已取消全眼眶统一填充，恢复仅在转眼时局部补色'
                      );
                    }}
                    className={`inline-flex min-h-[32px] items-center gap-1 rounded-md px-2 py-1 text-[11px] font-semibold whitespace-nowrap cursor-pointer transition-colors ${
                      isScleraUniform
                        ? 'bg-emerald-400 text-slate-950 shadow-sm'
                        : 'border border-amber-400/50 bg-amber-500/20 text-amber-100 hover:bg-amber-500/35'
                    }`}
                    title="提取原图眼白主色并统一填充眼眶内眼珠以外的区域，彻底消除接缝与色差"
                  >
                    <Sparkles className="h-3.5 w-3.5" />
                    <span>{isScleraUniform ? '已统一眼底色' : '一键统一眼底色'}</span>
                  </button>
                )}

                {onFocusEyesZoom && (
                  <button
                    type="button"
                    onClick={onFocusEyesZoom}
                    className="inline-flex min-h-[32px] items-center gap-1 rounded-md bg-white/10 px-2 py-1 text-[11px] font-medium text-cyan-100 hover:bg-white/20 whitespace-nowrap cursor-pointer"
                    title="画面放大并居中对准双眼"
                  >
                    <ZoomIn className="h-3.5 w-3.5" />
                    <span>放大双眼</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={handleResetToDetectedIrises}
                  className="inline-flex min-h-[32px] items-center gap-1 rounded-md border border-cyan-400/45 bg-cyan-500/20 px-2 py-1 text-[11px] font-medium text-cyan-200 hover:bg-cyan-500/35 whitespace-nowrap cursor-pointer"
                  title="重置为 MediaPipe / 锚点识别的双眼椭圆选区"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  <span>重填识别</span>
                </button>

                {currentMaskUrl && (
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateIrisMask({ eyeIrisMaskEnabled: !maskEnabled })
                    }
                    className={`inline-flex min-h-[32px] items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium whitespace-nowrap cursor-pointer ${
                      maskEnabled
                        ? 'bg-emerald-500/20 text-emerald-200 border border-emerald-400/40'
                        : 'bg-white/10 text-slate-400 border border-white/10'
                    }`}
                    title="临时启用或对比关闭手绘眼珠蒙版的效果"
                  >
                    {maskEnabled ? (
                      <ShieldCheck className="h-3.5 w-3.5" />
                    ) : (
                      <ShieldOff className="h-3.5 w-3.5" />
                    )}
                    <span>{maskEnabled ? '精修:开' : '精修:关'}</span>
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
                  title="清空手绘眼珠蒙版（恢复默认椭圆）"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  <span>清空</span>
                </button>

                <button
                  type="button"
                  onClick={handleClose}
                  className="inline-flex min-h-[32px] items-center gap-1 rounded-md bg-cyan-400 px-3 py-1 text-xs font-bold text-slate-950 hover:bg-cyan-300 shadow-md whitespace-nowrap cursor-pointer"
                  title="完成眼珠精修 (Esc)"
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
          opacity: comparingOriginal
            ? 0
            : isGazeTesting
              ? Math.min(maskOpacity, 0.24)
              : maskEnabled
                ? maskOpacity
                : maskOpacity * 0.35,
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

      {/* Subtle eye aperture & iris center reference guides + brush cursor */}
      <svg
        viewBox="0 0 1000 1000"
        className="pointer-events-none absolute inset-0 h-full w-full"
      >
        <polygon
          points={leftEyeGuide}
          fill="none"
          stroke="rgba(52, 211, 153, 0.72)"
          strokeWidth={1.1 * invScale}
          strokeDasharray={`${3 * invScale} ${2.5 * invScale}`}
          strokeLinejoin="round"
        />
        <polygon
          points={rightEyeGuide}
          fill="none"
          stroke="rgba(52, 211, 153, 0.72)"
          strokeWidth={1.1 * invScale}
          strokeDasharray={`${3 * invScale} ${2.5 * invScale}`}
          strokeLinejoin="round"
        />
        <circle
          cx={fullLm.leftEye.x}
          cy={fullLm.leftEye.y}
          r={1.8 * invScale}
          fill="rgba(34, 211, 238, 0.9)"
          stroke="#0f172a"
          strokeWidth={0.7 * invScale}
        />
        <circle
          cx={fullLm.rightEye.x}
          cy={fullLm.rightEye.y}
          r={1.8 * invScale}
          fill="rgba(34, 211, 238, 0.9)"
          stroke="#0f172a"
          strokeWidth={0.7 * invScale}
        />

        {isPointerInside && !suppressPaint && (
          <g>
            <circle
              cx={cursorPos.x}
              cy={cursorPos.y}
              r={brushRadiusNorm}
              fill={tool === 'eraser' ? 'rgba(244, 63, 94, 0.18)' : 'rgba(6, 182, 212, 0.22)'}
              stroke={tool === 'eraser' ? '#fb7185' : '#22d3ee'}
              strokeWidth={1.6 * invScale}
              strokeDasharray={tool === 'eraser' ? `${4 * invScale} ${2.5 * invScale}` : undefined}
            />
            <circle
              cx={cursorPos.x}
              cy={cursorPos.y}
              r={1.2 * invScale}
              fill="#ffffff"
            />
          </g>
        )}
      </svg>

      {dockUi}
    </div>
  );
};
