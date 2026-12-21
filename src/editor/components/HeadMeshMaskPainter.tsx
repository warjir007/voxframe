import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Check,
  Eraser,
  Eye,
  Paintbrush,
  RotateCcw,
  Trash2,
  Undo2,
  Sparkles,
  ScanFace,
} from 'lucide-react';
import type { FaceLandmarks, HeadSphereConfig, Point2D } from '../../core/types';
import { primeHeadMaskImage } from '../../player/lib/renderer/headSphere3D';

export interface HeadMeshMaskPainterProps {
  landmarks: FaceLandmarks;
  headSphere: HeadSphereConfig;
  zoom?: number;
  /** Viewport element outside stageInnerTransformRef so toolbar stays crisp at any zoom. */
  dockContainer: HTMLElement | null;
  /** Disable painting temporarily when user holds Space or selects Pan/Box-Zoom tool. */
  suppressPaint?: boolean;
  /** Initial active tool when painter opens ('brush' or 'eraser'). */
  initialTool?: 'brush' | 'eraser';
  onUpdateHeadSphere: (next: HeadSphereConfig) => void;
  onClose: () => void;
}

const MASK_RES = 512;
const COORD_SPACE = 1000;
const OUTER_DOME_SCALE = 1.26;
const BRUSH_SIZES = [12, 24, 40, 64, 96];

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

function round1(v: number): number {
  return Math.round(v * 10) / 10;
}

function traceCapsulePath(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  capsuleStraight: number,
  tiltRad: number
) {
  ctx.save();
  ctx.translate(cx, cy);
  if (tiltRad !== 0) ctx.rotate(tiltRad);
  const straightFrac = clamp(capsuleStraight, 0, 0.65);
  const halfStraight = Math.min(ry * straightFrac, Math.max(0, ry - 4));
  const capRy = Math.max(4, ry - halfStraight);
  ctx.beginPath();
  if (halfStraight > 1) {
    ctx.ellipse(0, -halfStraight, rx, capRy, 0, Math.PI, Math.PI * 2, false);
    ctx.lineTo(rx, halfStraight);
    ctx.ellipse(0, halfStraight, rx, capRy, 0, 0, Math.PI, false);
    ctx.closePath();
  } else {
    ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
  }
  ctx.restore();
}

function buildCapsuleSvgPath(
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  capsuleStraight: number
): string {
  const straightFrac = clamp(capsuleStraight, 0, 0.65);
  const halfStraight = Math.min(ry * straightFrac, Math.max(0, ry - 4));
  const capRy = Math.max(4, ry - halfStraight);
  if (halfStraight <= 1) {
    return `M ${cx - rx} ${cy} A ${rx} ${ry} 0 1 0 ${cx + rx} ${cy} A ${rx} ${ry} 0 1 0 ${cx - rx} ${cy} Z`;
  }
  return [
    `M ${cx - rx} ${cy - halfStraight}`,
    `A ${rx} ${capRy} 0 0 1 ${cx + rx} ${cy - halfStraight}`,
    `L ${cx + rx} ${cy + halfStraight}`,
    `A ${rx} ${capRy} 0 0 1 ${cx - rx} ${cy + halfStraight}`,
    'Z',
  ].join(' ');
}

/**
 * Check if any painted mask pixels fall outside the current 3D head mesh outer dome
 * (outerScale = 1.26 * rx/ry) and expand rx/ry smoothly so painted hair/ears/hats are
 * never clipped or left as holes during head turns. Pivot remains anchored.
 */
function expandSphereToCoverPaintedMask(
  canvas: HTMLCanvasElement,
  hs: HeadSphereConfig
): { rx: number; ry: number; expanded: boolean } {
  const ctx = canvas.getContext('2d');
  if (!ctx) return { rx: hs.rx, ry: hs.ry, expanded: false };
  const img = ctx.getImageData(0, 0, MASK_RES, MASK_RES).data;
  const tiltRad = ((hs.headTiltDeg ?? 0) * Math.PI) / 180;
  const cosT = Math.cos(tiltRad);
  const sinT = Math.sin(tiltRad);
  const toNorm = COORD_SPACE / MASK_RES;

  let maxAbsU = 0;
  let maxAbsV = 0;
  let found = false;

  // Step by 2px for crisp speed (256x256 samples < 1ms)
  for (let py = 0; py < MASK_RES; py += 2) {
    const ny = (py + 0.5) * toNorm;
    const rowOff = py * MASK_RES * 4;
    for (let px = 0; px < MASK_RES; px += 2) {
      if (img[rowOff + px * 4 + 3] <= 32) continue;
      found = true;
      const nx = (px + 0.5) * toNorm;
      const dx = nx - hs.cx;
      const dy = ny - hs.cy;
      const u = Math.abs(dx * cosT + dy * sinT);
      const v = Math.abs(-dx * sinT + dy * cosT);
      if (u > maxAbsU) maxAbsU = u;
      if (v > maxAbsV) maxAbsV = v;
    }
  }

  if (!found) return { rx: hs.rx, ry: hs.ry, expanded: false };

  // Require dome boundary (outerScale * rx, ry) with tiny 3% safety margin to enclose painted pixels
  const neededRx = round1(clamp((maxAbsU / OUTER_DOME_SCALE) * 1.04, 24, 520));
  const neededRy = round1(clamp((maxAbsV / OUTER_DOME_SCALE) * 1.04, 24, 520));
  const nextRx = Math.max(hs.rx, neededRx);
  const nextRy = Math.max(hs.ry, neededRy);
  const expanded = nextRx > hs.rx + 0.5 || nextRy > hs.ry + 0.5;
  return { rx: nextRx, ry: nextRy, expanded };
}

export const HeadMeshMaskPainter: React.FC<HeadMeshMaskPainterProps> = ({
  landmarks,
  headSphere,
  zoom = 1,
  dockContainer,
  suppressPaint = false,
  initialTool = 'brush',
  onUpdateHeadSphere,
  onClose,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const loadedUrlRef = useRef<string | null>(null);
  const historyRef = useRef<ImageData[]>([]);
  const isDrawingRef = useRef(false);
  const lastPtRef = useRef<Point2D | null>(null);
  const activePointerIdRef = useRef<number | null>(null);
  const hsRef = useRef(headSphere);
  hsRef.current = headSphere;

  const [tool, setTool] = useState<'brush' | 'eraser'>(initialTool);
  const [brushSize, setBrushSize] = useState<number>(40);
  const [softBrush, setSoftBrush] = useState<boolean>(true);
  const [maskOpacity, setMaskOpacity] = useState<number>(0.48);
  const [comparingOriginal, setComparingOriginal] = useState<boolean>(false);
  const [canUndo, setCanUndo] = useState<boolean>(false);
  const [isPointerInside, setIsPointerInside] = useState<boolean>(false);
  const [cursorPos, setCursorPos] = useState<Point2D>({ x: 500, y: 500 });
  const [hintText, setHintText] = useState<string | null>(
    initialTool === 'eraser' ? '擦除模式：涂抹需要从 3D 转动中排除的多余区域（衣领/背景/肩颈等）' : null
  );

  useEffect(() => {
    setTool(initialTool);
    if (initialTool === 'eraser') {
      setHintText('擦除模式：涂抹需要从 3D 转动中排除的多余区域（衣领/背景/肩颈等）');
    }
  }, [initialTool]);

  const autoMaskUrl = headSphere.meshData?.autoHairMaskDataUrl;
  const currentMaskUrl = headSphere.meshData?.hairMaskDataUrl;
  const isModifiedFromAuto = Boolean(
    autoMaskUrl && currentMaskUrl && autoMaskUrl !== currentMaskUrl
  );

  // Sync current painted canvas to headSphere.meshData.hairMaskDataUrl immediately
  const syncMaskToApp = useCallback(
    (explicitEmptyCheck = true) => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const curHs = hsRef.current;
      if (!curHs.meshData) return;

      let hasPixels = true;
      if (explicitEmptyCheck) {
        const data = ctx.getImageData(0, 0, MASK_RES, MASK_RES).data;
        hasPixels = false;
        for (let i = 3; i < data.length; i += 16) {
          if (data[i] > 20) {
            hasPixels = true;
            break;
          }
        }
      }

      if (!hasPixels) {
        primeHeadMaskImage(undefined, null);
        loadedUrlRef.current = '';
        onUpdateHeadSphere({
          ...curHs,
          meshData: {
            ...curHs.meshData,
            hairMaskDataUrl: undefined,
            manualMaskEdited: undefined,
          },
        });
        setHintText('遮罩已清空（暂回退为椭球/胶囊边界）');
        return;
      }

      const dataUrl = canvas.toDataURL('image/png');
      loadedUrlRef.current = dataUrl;
      primeHeadMaskImage(dataUrl, canvas);

      const { rx, ry, expanded } = expandSphereToCoverPaintedMask(canvas, curHs);
      if (expanded) {
        setHintText('已自动扩大 3D 网格外包围边界以完整包住补涂区域');
      }

      onUpdateHeadSphere({
        ...curHs,
        rx,
        ry,
        meshData: {
          ...curHs.meshData,
          hairMaskDataUrl: dataUrl,
          manualMaskEdited: true,
          ...(curHs.meshData.autoHairMaskDataUrl
            ? { autoHairMaskDataUrl: curHs.meshData.autoHairMaskDataUrl }
            : {}),
        },
      });
    },
    [onUpdateHeadSphere]
  );

  const pushHistory = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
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
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const prev = historyRef.current.pop();
    if (!prev) return;
    ctx.putImageData(prev, 0, 0);
    setCanUndo(historyRef.current.length > 0);
    syncMaskToApp(true);
  }, [syncMaskToApp]);

  const fillFromCurrentSphere = useCallback(
    (saveUndo: boolean) => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      if (saveUndo) pushHistory();
      const curHs = hsRef.current;
      const scale = MASK_RES / COORD_SPACE;
      ctx.clearRect(0, 0, MASK_RES, MASK_RES);
      ctx.save();
      ctx.globalCompositeOperation = 'source-over';
      try {
        ctx.filter = 'blur(1.5px)';
      } catch {
        // Fallback without blur if unsupported
      }
      ctx.fillStyle = '#10b981';
      traceCapsulePath(
        ctx,
        curHs.cx * scale,
        curHs.cy * scale,
        curHs.rx * scale,
        curHs.ry * scale,
        curHs.shape === 'capsule' ? curHs.capsuleStraight ?? 0.28 : 0,
        ((curHs.headTiltDeg ?? 0) * Math.PI) / 180
      );
      ctx.fill();
      ctx.restore();
      if (saveUndo) {
        syncMaskToApp(false);
        setHintText('已按当前 3D 轮廓填充初始遮罩，可继续补涂或擦除');
      }
    },
    [pushHistory, syncMaskToApp]
  );

  // Load initial mask once (or when external URL changes via reset/MediaPipe re-run)
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const targetUrl = currentMaskUrl ?? '';
    if (loadedUrlRef.current === targetUrl) return;
    loadedUrlRef.current = targetUrl;

    if (!targetUrl) {
      fillFromCurrentSphere(false);
      return;
    }

    const img = new Image();
    img.onload = () => {
      if (loadedUrlRef.current !== targetUrl) return;
      ctx.clearRect(0, 0, MASK_RES, MASK_RES);
      // Tint loaded alpha mask emerald so it reads clearly against dark & light hair
      ctx.save();
      ctx.globalCompositeOperation = 'source-over';
      ctx.drawImage(img, 0, 0, MASK_RES, MASK_RES);
      ctx.globalCompositeOperation = 'source-in';
      ctx.fillStyle = '#10b981';
      ctx.fillRect(0, 0, MASK_RES, MASK_RES);
      ctx.restore();
    };
    img.src = targetUrl;
  }, [currentMaskUrl, fillFromCurrentSphere]);

  const handleRestoreAutoMask = useCallback(() => {
    if (!autoMaskUrl) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    pushHistory();
    const img = new Image();
    img.onload = () => {
      ctx.clearRect(0, 0, MASK_RES, MASK_RES);
      ctx.save();
      ctx.globalCompositeOperation = 'source-over';
      ctx.drawImage(img, 0, 0, MASK_RES, MASK_RES);
      ctx.globalCompositeOperation = 'source-in';
      ctx.fillStyle = '#10b981';
      ctx.fillRect(0, 0, MASK_RES, MASK_RES);
      ctx.restore();
      loadedUrlRef.current = autoMaskUrl;
      primeHeadMaskImage(autoMaskUrl, canvas);
      const curHs = hsRef.current;
      if (curHs.meshData) {
        onUpdateHeadSphere({
          ...curHs,
          meshData: {
            ...curHs.meshData,
            hairMaskDataUrl: autoMaskUrl,
            autoHairMaskDataUrl: autoMaskUrl,
            manualMaskEdited: undefined,
          },
        });
      }
      setHintText('已恢复为 MediaPipe 原始识别遮罩');
    };
    img.src = autoMaskUrl;
  }, [autoMaskUrl, onUpdateHeadSphere, pushHistory]);

  const handleClearMask = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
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
        setBrushSize((prev) => Math.min(120, prev + 8));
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
        grad.addColorStop(0, 'rgba(16, 185, 129, 1)');
        grad.addColorStop(1, 'rgba(16, 185, 129, 0)');
      }
      ctx.fillStyle = grad;
    } else {
      ctx.fillStyle = tool === 'eraser' ? 'rgba(0, 0, 0, 1)' : '#10b981';
    }
    ctx.beginPath();
    ctx.arc(px, py, radiusPx, 0, Math.PI * 2);
    ctx.fill();
  };

  const drawSegment = (p1: Point2D, p2: Point2D) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const scale = MASK_RES / COORD_SPACE;
    const x1 = p1.x * scale;
    const y1 = p1.y * scale;
    const x2 = p2.x * scale;
    const y2 = p2.y * scale;
    const radiusPx = Math.max(2, (brushSize * 0.5) * scale);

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
    // Allow multi-touch pinch zooming through stage capture
    if (e.pointerType === 'touch' && !e.isPrimary) return;
    e.preventDefault();
    e.stopPropagation();
    const pt = getNormPoint(e.clientX, e.clientY);
    if (!pt) return;

    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore synthetic pointer capture failure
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

  // Dashed outer coverage boundary of the 3D head mesh dome (1.26x capsule/ellipse)
  const domePath = useMemo(() => {
    const straight = headSphere.shape === 'capsule' ? headSphere.capsuleStraight ?? 0.28 : 0;
    return buildCapsuleSvgPath(
      headSphere.cx,
      headSphere.cy,
      headSphere.rx * OUTER_DOME_SCALE,
      headSphere.ry * OUTER_DOME_SCALE,
      straight
    );
  }, [headSphere.cx, headSphere.cy, headSphere.rx, headSphere.ry, headSphere.shape, headSphere.capsuleStraight]);

  const invScale = 1 / Math.max(1, Math.pow(zoom, 0.72));
  const brushRadiusNorm = brushSize * 0.5;
  const tiltDeg = headSphere.headTiltDeg ?? 0;

  // Compact face-oval hint from landmarks so users stay oriented around the forehead/chin
  const eyeMidX = (landmarks.leftEye.x + landmarks.rightEye.x) * 0.5;
  const eyeMidY = (landmarks.leftEye.y + landmarks.rightEye.y) * 0.5;

  const dockUi = dockContainer
    ? createPortal(
        <>
          {/* Top floating header badge (fixed screen size) */}
          <div className="pointer-events-none absolute inset-x-0 top-2.5 z-40 flex flex-col items-center gap-1 px-2.5">
            <div className="flex max-w-full items-center gap-2 rounded-lg border border-emerald-400/75 bg-slate-900/92 px-3 py-1.5 text-[11px] sm:text-xs font-semibold text-emerald-100 shadow-lg backdrop-blur-md">
              <Paintbrush className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
              <span className="truncate">涂抹微调 3D 网格覆盖区域</span>
              <span className="hidden md:inline border-l border-white/20 pl-2 text-[10px] font-normal text-slate-300">
                绿色=随头部转动（补涂遗漏） · 擦除=保持静止（排除衣领/背景）
              </span>
            </div>
            {hintText && (
              <div className="rounded-md border border-cyan-400/45 bg-slate-950/90 px-2.5 py-1 text-[10.5px] font-medium text-cyan-200 shadow-md backdrop-blur-md">
                {hintText}
              </div>
            )}
          </div>

          {/* Bottom floating toolbar dock (fixed screen size) */}
          <div className="pointer-events-auto absolute inset-x-0 bottom-2.5 z-40 flex justify-center px-2 sm:px-3">
            <div className="flex max-w-full flex-nowrap sm:flex-wrap items-center justify-start sm:justify-center gap-1.5 overflow-x-auto no-scrollbar rounded-xl border border-white/20 bg-slate-900/95 p-1.5 sm:p-2 text-xs text-white shadow-2xl backdrop-blur-md">
              {/* Brush vs Eraser */}
              <div className="flex shrink-0 items-center rounded-lg bg-white/10 p-0.5">
                <button
                  type="button"
                  onClick={() => setTool('brush')}
                  className={`flex min-h-[32px] items-center gap-1 rounded-md px-2.5 py-1 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                    tool === 'brush'
                      ? 'bg-emerald-400 text-slate-950 shadow-sm'
                      : 'text-slate-300 hover:text-white'
                  }`}
                  title="补涂遗漏区域 (B)"
                >
                  <Paintbrush className="h-3.5 w-3.5" />
                  <span>补涂</span>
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
                    ? 'bg-cyan-500/25 text-cyan-200 border border-cyan-400/45'
                    : 'bg-white/10 text-slate-300 hover:bg-white/20 border border-transparent'
                }`}
                title="切换柔和羽化边缘或硬边缘画笔"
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

              {/* Opacity Slider + Hold-to-Compare */}
              <div className="flex shrink-0 items-center gap-1.5 border-l border-white/15 pl-2">
                <span className="text-[10.5px] font-medium text-slate-400">透明度:</span>
                <input
                  type="range"
                  min={0.15}
                  max={0.9}
                  step={0.05}
                  value={maskOpacity}
                  onChange={(e) => setMaskOpacity(Number(e.target.value))}
                  className="h-1.5 w-16 cursor-pointer accent-emerald-400"
                  title="调整遮罩预览透明度"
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
                  title="按住暂时隐藏绿色遮罩以对比原图边缘"
                >
                  <Eye className="h-3 w-3" />
                  <span>对比</span>
                </button>
              </div>

              {/* Actions */}
              <div className="flex shrink-0 items-center gap-1 border-l border-white/15 pl-2">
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

                {autoMaskUrl && (
                  <button
                    type="button"
                    onClick={handleRestoreAutoMask}
                    disabled={!isModifiedFromAuto}
                    className={`inline-flex min-h-[32px] items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium whitespace-nowrap cursor-pointer ${
                      isModifiedFromAuto
                        ? 'border border-cyan-400/45 bg-cyan-500/20 text-cyan-200 hover:bg-cyan-500/35'
                        : 'bg-white/5 text-slate-500 cursor-not-allowed'
                    }`}
                    title="恢复为 MediaPipe 原始自动识别遮罩"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    <span>恢复识别</span>
                  </button>
                )}

                {!currentMaskUrl && (
                  <button
                    type="button"
                    onClick={() => fillFromCurrentSphere(true)}
                    className="inline-flex min-h-[32px] items-center gap-1 rounded-md border border-emerald-400/40 bg-emerald-500/20 px-2 py-1 text-[11px] font-medium text-emerald-200 hover:bg-emerald-500/35 whitespace-nowrap cursor-pointer"
                    title="从当前 3D 轮廓填充初始遮罩"
                  >
                    <ScanFace className="h-3.5 w-3.5" />
                    <span>填充轮廓</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={handleClearMask}
                  className="inline-flex min-h-[32px] items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium text-slate-300 hover:bg-white/10 hover:text-rose-300 whitespace-nowrap cursor-pointer"
                  title="清空遮罩"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  <span>清空</span>
                </button>

                <button
                  type="button"
                  onClick={onClose}
                  className="inline-flex min-h-[32px] items-center gap-1 rounded-md bg-emerald-500 px-3 py-1 text-xs font-bold text-slate-950 hover:bg-emerald-400 shadow-md whitespace-nowrap cursor-pointer"
                  title="完成涂抹微调 (Esc)"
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
      {/* Subtle mask drawing canvas aligned 1:1 with the zoomed/panned portrait */}
      <canvas
        ref={canvasRef}
        width={MASK_RES}
        height={MASK_RES}
        style={{ opacity: comparingOriginal ? 0 : maskOpacity }}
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

      {/* Dashed 3D mesh outer coverage envelope & subtle orientation guide */}
      <svg
        viewBox="0 0 1000 1000"
        className="pointer-events-none absolute inset-0 h-full w-full"
      >
        <g transform={tiltDeg ? `rotate(${tiltDeg} ${headSphere.cx} ${headSphere.cy})` : undefined}>
          <path
            d={domePath}
            fill="none"
            stroke="rgba(34, 211, 238, 0.72)"
            strokeWidth={2 * invScale}
            strokeDasharray={`${8 * invScale} ${5 * invScale}`}
          />
        </g>

        {/* Tiny eye-center orientation dot so users never lose track at high opacity */}
        <circle
          cx={eyeMidX}
          cy={eyeMidY}
          r={2.5 * invScale}
          fill="rgba(255,255,255,0.45)"
        />

        {/* Floating brush cursor ring */}
        {isPointerInside && !suppressPaint && (
          <g>
            <circle
              cx={cursorPos.x}
              cy={cursorPos.y}
              r={brushRadiusNorm}
              fill={tool === 'eraser' ? 'rgba(244, 63, 94, 0.18)' : 'rgba(16, 185, 129, 0.2)'}
              stroke={tool === 'eraser' ? '#fb7185' : '#34d399'}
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

      {/* Also show subtle status icon badge if dock not mounted yet */}
      {!dockContainer && (
        <div className="pointer-events-none absolute inset-x-0 top-2 flex justify-center">
          <div className="flex items-center gap-1.5 rounded-md bg-slate-900/90 px-2.5 py-1 text-[11px] text-emerald-200">
            <Sparkles className="h-3.5 w-3.5" />
            <span>涂抹微调中...</span>
          </div>
        </div>
      )}

      {dockUi}
    </div>
  );
};
