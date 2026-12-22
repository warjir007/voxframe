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
  Wind,
} from 'lucide-react';
import { resolveFullLandmarks } from '../../core/anchorStorage';
import type { FaceLandmarks, HairWindConfig, Point2D } from '../../core/types';
import {
  getHairWindConfig,
  HAIR_REGION_MASK_RES,
  primeHairRegionMaskCanvas,
} from '../../player/lib/renderer/hairRegionMask';

export interface HairRegionMaskPainterProps {
  landmarks: FaceLandmarks;
  zoom?: number;
  dockContainer: HTMLElement | null;
  suppressPaint?: boolean;
  initialTool?: 'brush' | 'eraser';
  onUpdateHairRegion: (patch: {
    hairRegionMaskDataUrl?: string;
    hairRegionMaskEnabled?: boolean;
    hairWindConfig?: HairWindConfig;
  }) => void;
  onAutoDetectHairMediaPipe?: () => Promise<string | null> | void;
  mediaPipeHairFitting?: boolean;
  mediaPipeHairStatus?: string | null;
  onClose: () => void;
}

const MASK_RES = HAIR_REGION_MASK_RES;
const COORD_SPACE = 1000;
const BRUSH_SIZES = [14, 26, 44, 68, 100];

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

export const HairRegionMaskPainter: React.FC<HairRegionMaskPainterProps> = ({
  landmarks,
  zoom = 1,
  dockContainer,
  suppressPaint = false,
  initialTool = 'brush',
  onUpdateHairRegion,
  onAutoDetectHairMediaPipe,
  mediaPipeHairFitting = false,
  mediaPipeHairStatus = null,
  onClose,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const loadedUrlRef = useRef<string | null>(null);
  const historyRef = useRef<ImageData[]>([]);
  const isDrawingRef = useRef(false);
  const lastPtRef = useRef<Point2D | null>(null);
  const activePointerIdRef = useRef<number | null>(null);

  const currentMaskUrl = landmarks.hairRegionMaskDataUrl ?? '';
  const maskEnabled = landmarks.hairRegionMaskEnabled !== false;
  const windCfg = useMemo(() => getHairWindConfig(landmarks), [landmarks]);

  const windCfgRef = useRef(windCfg);
  windCfgRef.current = windCfg;

  const [tool, setTool] = useState<'brush' | 'eraser'>(initialTool);
  const [brushSize, setBrushSize] = useState<number>(44);
  const [softBrush, setSoftBrush] = useState<boolean>(true);
  const [maskOpacity, setMaskOpacity] = useState<number>(0.48);
  const [comparingOriginal, setComparingOriginal] = useState<boolean>(false);
  const [canUndo, setCanUndo] = useState<boolean>(false);
  const [isPointerInside, setIsPointerInside] = useState<boolean>(false);
  const [cursorPos, setCursorPos] = useState<Point2D>({ x: 500, y: 260 });
  const [hintText, setHintText] = useState<string | null>(
    '涂抹模式：用粉红色涂抹想要随风飘扬的头发区域（发梢可涂满，发根可轻涂或柔边过渡；避开脸部/五官）'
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
        primeHairRegionMaskCanvas(undefined, null);
        loadedUrlRef.current = '';
        onUpdateHairRegion({
          hairRegionMaskDataUrl: undefined,
        });
        setHintText('头发区域已清空（可点击「自动提取头发」或重新涂抹）');
        return;
      }

      const dataUrl = canvas.toDataURL('image/png');
      loadedUrlRef.current = dataUrl;
      primeHairRegionMaskCanvas(dataUrl, canvas);
      onUpdateHairRegion({
        hairRegionMaskDataUrl: dataUrl,
        hairRegionMaskEnabled: true,
        hairWindConfig: {
          ...windCfgRef.current,
          enabled: windCfgRef.current.enabled !== false,
        },
      });
    },
    [onUpdateHairRegion]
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

  // Load existing hair mask when mounted or updated externally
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
      ctx.fillStyle = '#ec4899';
      ctx.fillRect(0, 0, MASK_RES, MASK_RES);
      ctx.restore();
      primeHairRegionMaskCanvas(targetUrl, canvas);
    };
    img.src = targetUrl;
  }, [currentMaskUrl]);

  const handleAutoExtractHair = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return;

    const fullLm = resolveFullLandmarks(landmarks);
    const scale = MASK_RES / COORD_SPACE;
    const eyeMidX = (fullLm.leftEye.x + fullLm.rightEye.x) * 0.5;
    const eyeMidY = (fullLm.leftEye.y + fullLm.rightEye.y) * 0.5;
    const eyeSpan = Math.max(40, Math.hypot(fullLm.rightEye.x - fullLm.leftEye.x, fullLm.rightEye.y - fullLm.leftEye.y));
    const faceH = Math.max(80, fullLm.chinBottom.y - eyeMidY, eyeSpan * 1.15);

    const eraseProtectedFaceCore = () => {
      const faceCx = eyeMidX * scale;
      const faceCy = (eyeMidY + faceH * 0.34) * scale;
      const faceRx = Math.max(18, faceH * 0.58) * scale;
      const faceRy = Math.max(24, faceH * 0.68) * scale;
      ctx.save();
      ctx.globalCompositeOperation = 'destination-out';
      const grad = ctx.createRadialGradient(
        faceCx,
        faceCy,
        Math.min(faceRx, faceRy) * 0.72,
        faceCx,
        faceCy,
        Math.max(faceRx, faceRy) * 1.18
      );
      grad.addColorStop(0, 'rgba(0,0,0,1)');
      grad.addColorStop(0.75, 'rgba(0,0,0,0.98)');
      grad.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.ellipse(faceCx, faceCy, faceRx * 1.18, faceRy * 1.12, 0, 0, Math.PI * 2);
      ctx.fill();
      // Keep lower neck / chin border clean
      const neckY = (fullLm.chinBottom.y + faceH * 0.04) * scale;
      const neckW = faceRx * 0.92;
      ctx.fillRect(faceCx - neckW, neckY, neckW * 2, MASK_RES - neckY);
      ctx.restore();
    };

    const segUrl = landmarks.headSphere?.meshData?.hairMaskDataUrl;
    if (segUrl && segUrl.startsWith('data:image/')) {
      const img = new Image();
      img.onload = () => {
        pushHistory();
        ctx.clearRect(0, 0, MASK_RES, MASK_RES);
        ctx.save();
        ctx.globalCompositeOperation = 'source-over';
        ctx.drawImage(img, 0, 0, MASK_RES, MASK_RES);
        ctx.globalCompositeOperation = 'source-in';
        ctx.fillStyle = '#ec4899';
        ctx.fillRect(0, 0, MASK_RES, MASK_RES);
        ctx.restore();
        eraseProtectedFaceCore();
        syncMaskToApp(false);
        setHintText('已从 3D 头发分割中提取区域，并自动避开五官/下巴；请用画笔或橡皮微调');
      };
      img.src = segUrl;
      return;
    }

    // Fallback when no MediaPipe segmentation mask exists: soft anatomical hair halo around the head
    pushHistory();
    ctx.clearRect(0, 0, MASK_RES, MASK_RES);
    ctx.save();
    ctx.globalCompositeOperation = 'source-over';
    try {
      ctx.filter = 'blur(8px)';
    } catch {
      // Ignore if blur filter unsupported
    }
    ctx.fillStyle = '#ec4899';
    const crownX = eyeMidX * scale;
    const crownY = (eyeMidY + faceH * 0.08) * scale;
    const rx = Math.max(48, faceH * 1.15) * scale;
    const ry = Math.max(58, faceH * 1.32) * scale;
    ctx.beginPath();
    ctx.ellipse(crownX, crownY, rx, ry, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    eraseProtectedFaceCore();
    syncMaskToApp(false);
    setHintText('已生成头顶与两侧头发初稿区域，请用橡皮擦除背景并补涂长发发梢');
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
        setBrushSize((prev) => Math.max(8, prev - 8));
      } else if (e.key === ']') {
        setBrushSize((prev) => Math.min(140, prev + 8));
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
      const grad = ctx.createRadialGradient(px, py, radiusPx * 0.36, px, py, radiusPx);
      if (tool === 'eraser') {
        grad.addColorStop(0, 'rgba(0, 0, 0, 1)');
        grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
      } else {
        grad.addColorStop(0, 'rgba(236, 72, 153, 1)');
        grad.addColorStop(1, 'rgba(236, 72, 153, 0)');
      }
      ctx.fillStyle = grad;
    } else {
      ctx.fillStyle = tool === 'eraser' ? 'rgba(0, 0, 0, 1)' : '#ec4899';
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
    const radiusPx = Math.max(2.5, brushSize * 0.5 * scale);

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

  const invScale = 1 / Math.max(1, Math.pow(zoom, 0.72));
  const brushRadiusNorm = brushSize * 0.5;

  const dockUi = dockContainer
    ? createPortal(
        <>
          {/* Top floating header badge */}
          <div className="pointer-events-none absolute inset-x-0 top-2.5 z-40 flex flex-col items-center gap-1 px-2.5">
            <div className="flex max-w-full items-center gap-2 rounded-lg border border-pink-400/75 bg-slate-900/92 px-3 py-1.5 text-[11px] sm:text-xs font-semibold text-pink-100 shadow-lg backdrop-blur-md">
              <Wind className="h-3.5 w-3.5 shrink-0 text-pink-400" />
              <span className="truncate">涂抹头发区域 · 实时随风飘扬</span>
              <span className="hidden md:inline border-l border-white/20 pl-2 text-[10px] font-normal text-slate-300">
                粉红=微风吹动发丝（越靠发梢越飘逸） · 擦除=恢复静止
              </span>
            </div>
            {(mediaPipeHairFitting ? mediaPipeHairStatus : hintText) && (
              <div className="rounded-md border border-pink-300/40 bg-slate-950/90 px-2.5 py-1 text-[10.5px] font-medium text-pink-200 shadow-md backdrop-blur-md">
                {mediaPipeHairFitting ? mediaPipeHairStatus : hintText}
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
                      ? 'bg-pink-500 text-white shadow-sm'
                      : 'text-slate-300 hover:text-white'
                  }`}
                  title="涂抹头发区域 (B)"
                >
                  <Paintbrush className="h-3.5 w-3.5" />
                  <span>涂抹头发</span>
                </button>
                <button
                  type="button"
                  onClick={() => setTool('eraser')}
                  className={`flex min-h-[32px] items-center gap-1 rounded-md px-2.5 py-1 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                    tool === 'eraser'
                      ? 'bg-rose-500 text-white shadow-sm'
                      : 'text-slate-300 hover:text-white'
                  }`}
                  title="擦除多余区域 (E)"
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
                    ? 'bg-pink-500/25 text-pink-200 border border-pink-400/45'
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
                  className="h-1.5 w-14 cursor-pointer accent-pink-400"
                  title="调整粉红色预览遮罩透明度"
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
                  title="按住隐藏遮罩直接观察实时随风飘动效果"
                >
                  <Eye className="h-3 w-3" />
                  <span>看效果</span>
                </button>
              </div>

              {/* Live Wind Toggle + Inline Strength Slider */}
              <div className="flex shrink-0 items-center gap-1.5 border-l border-white/15 pl-2">
                <button
                  type="button"
                  onClick={() =>
                    onUpdateHairRegion({
                      hairWindConfig: { ...windCfg, enabled: !windCfg.enabled },
                    })
                  }
                  className={`inline-flex min-h-[30px] items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-semibold whitespace-nowrap cursor-pointer transition-colors ${
                    windCfg.enabled
                      ? 'bg-sky-400/25 text-sky-200 border border-sky-400/50'
                      : 'bg-white/10 text-slate-400 border border-white/10'
                  }`}
                  title="实时开启或关闭微风飘动效果"
                >
                  <Wind className="h-3.5 w-3.5" />
                  <span>{windCfg.enabled ? '微风:开' : '微风:关'}</span>
                </button>
                <span className="text-[10.5px] font-medium text-slate-400">风力:</span>
                <input
                  type="range"
                  min={0}
                  max={1.8}
                  step={0.05}
                  value={windCfg.strength}
                  onChange={(e) =>
                    onUpdateHairRegion({
                      hairWindConfig: {
                        ...windCfg,
                        enabled: true,
                        strength: Number(e.target.value),
                      },
                    })
                  }
                  className="h-1.5 w-16 cursor-pointer accent-sky-400"
                  title="实时调节微风吹拂强度"
                />
                <span className="w-8 font-mono text-[10px] text-sky-200 tabular-nums">
                  {Math.round(windCfg.strength * 100)}%
                </span>
              </div>

              {/* Actions */}
              <div className="flex shrink-0 items-center gap-1 border-l border-white/15 pl-2">
                {onAutoDetectHairMediaPipe && (
                  <button
                    type="button"
                    disabled={mediaPipeHairFitting}
                    onClick={async () => {
                      pushHistory();
                      const res = await onAutoDetectHairMediaPipe();
                      if (typeof res === 'string' && res) {
                        setHintText('MediaPipe 已自动识别完整头发区域，可用画笔补涂遗漏发丝或用橡皮微调');
                      }
                    }}
                    className="inline-flex min-h-[32px] items-center gap-1 rounded-md border border-emerald-400/55 bg-emerald-500/20 px-2 py-1 text-[11px] font-semibold text-emerald-100 hover:bg-emerald-500/35 disabled:cursor-wait disabled:opacity-65 whitespace-nowrap cursor-pointer"
                    title="使用 MediaPipe 一键精准识别头发区域（自动避开脸部/五官并补齐碎发）"
                  >
                    {mediaPipeHairFitting ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Sparkles className="h-3.5 w-3.5 text-emerald-300" />
                    )}
                    <span>{mediaPipeHairFitting ? '识别中...' : 'MediaPipe 识别'}</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={handleAutoExtractHair}
                  className="inline-flex min-h-[32px] items-center gap-1 rounded-md border border-pink-400/45 bg-pink-500/20 px-2 py-1 text-[11px] font-medium text-pink-200 hover:bg-pink-500/35 whitespace-nowrap cursor-pointer"
                  title="从当前 3D 遮罩或轮廓快速提取头发初稿"
                >
                  <Wand2 className="h-3.5 w-3.5" />
                  <span>轮廓提取</span>
                </button>

                {currentMaskUrl && (
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateHairRegion({ hairRegionMaskEnabled: !maskEnabled })
                    }
                    className={`inline-flex min-h-[32px] items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium whitespace-nowrap cursor-pointer ${
                      maskEnabled
                        ? 'bg-emerald-500/20 text-emerald-200 border border-emerald-400/40'
                        : 'bg-white/10 text-slate-400 border border-white/10'
                    }`}
                    title="临时启用或停用已涂抹的头发区域"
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
                  title="清空头发区域涂抹"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  <span>清空</span>
                </button>

                <button
                  type="button"
                  onClick={onClose}
                  className="inline-flex min-h-[32px] items-center gap-1 rounded-md bg-pink-500 px-3 py-1 text-xs font-bold text-white hover:bg-pink-400 shadow-md whitespace-nowrap cursor-pointer"
                  title="完成头发区域涂抹 (Esc)"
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

      {/* Brush cursor ring */}
      <svg
        viewBox="0 0 1000 1000"
        className="pointer-events-none absolute inset-0 h-full w-full"
      >
        {isPointerInside && !suppressPaint && (
          <g>
            <circle
              cx={cursorPos.x}
              cy={cursorPos.y}
              r={brushRadiusNorm}
              fill={tool === 'eraser' ? 'rgba(244, 63, 94, 0.18)' : 'rgba(236, 72, 153, 0.22)'}
              stroke={tool === 'eraser' ? '#fb7185' : '#f472b6'}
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
