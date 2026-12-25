import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Check,
  Eraser,
  Eye,
  Paintbrush,
  Sparkles,
  Trash2,
  Undo2,
  Wand2,
} from 'lucide-react';
import { resolveFullLandmarks } from '../../core/anchorStorage';
import type { FaceLandmarks, Point2D } from '../../core/types';
import {
  ARM_REGION_MASK_RES,
  primeArmRegionMaskCanvas,
} from '../../player/lib/renderer/armRegionMask';

export interface ArmRegionMaskPainterProps {
  landmarks: FaceLandmarks;
  zoom?: number;
  dockContainer: HTMLElement | null;
  suppressPaint?: boolean;
  initialTool?: 'brush' | 'eraser';
  onUpdateArmRegion: (patch: {
    armRegionMaskDataUrl?: string;
    armRegionMaskEnabled?: boolean;
  }) => void;
  onClose: () => void;
}

const MASK_RES = ARM_REGION_MASK_RES;
const COORD_SPACE = 1000;
const BRUSH_SIZES = [16, 28, 48, 72, 100];

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

export const ArmRegionMaskPainter: React.FC<ArmRegionMaskPainterProps> = ({
  landmarks,
  zoom = 1,
  dockContainer,
  suppressPaint = false,
  initialTool = 'brush',
  onUpdateArmRegion,
  onClose,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const loadedUrlRef = useRef<string | null>(null);
  const historyRef = useRef<ImageData[]>([]);
  const isDrawingRef = useRef(false);
  const lastPtRef = useRef<Point2D | null>(null);
  const activePointerIdRef = useRef<number | null>(null);

  const currentMaskUrl = landmarks.armRegionMaskDataUrl ?? '';
  const maskEnabled = landmarks.armRegionMaskEnabled !== false;

  const [tool, setTool] = useState<'brush' | 'eraser'>(initialTool);
  const [brushSize, setBrushSize] = useState<number>(48);
  const [softBrush, setSoftBrush] = useState<boolean>(true);
  const [maskOpacity, setMaskOpacity] = useState<number>(0.52);
  const [comparingOriginal, setComparingOriginal] = useState<boolean>(false);
  const [canUndo, setCanUndo] = useState<boolean>(false);
  const [isPointerInside, setIsPointerInside] = useState<boolean>(false);
  const [cursorPos, setCursorPos] = useState<Point2D>({ x: 500, y: 720 });
  const [hintText, setHintText] = useState<string | null>(
    '手臂边界涂抹模式：用蓝色高亮涂抹手臂与肩部活动区域，让系统明确手臂边界与骨骼关节的包围范围'
  );

  const shoulderGuide = useMemo(() => {
    const full = resolveFullLandmarks(landmarks);
    const chin = full.chinBottom || { x: 500, y: 550 };
    return {
      left: { x: chin.x - 180, y: chin.y + 220 },
      right: { x: chin.x + 180, y: chin.y + 220 },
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
        primeArmRegionMaskCanvas(undefined, null);
        loadedUrlRef.current = '';
        onUpdateArmRegion({
          armRegionMaskDataUrl: undefined,
        });
        setHintText('手臂骨骼绑定区域已清空（可重新涂抹或使用锚点生成初稿）');
        return;
      }

      const dataUrl = canvas.toDataURL('image/png');
      loadedUrlRef.current = dataUrl;
      primeArmRegionMaskCanvas(dataUrl, canvas);
      onUpdateArmRegion({
        armRegionMaskDataUrl: dataUrl,
        armRegionMaskEnabled: true,
      });
    },
    [onUpdateArmRegion]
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
      ctx.fillStyle = '#3b82f6';
      ctx.fillRect(0, 0, MASK_RES, MASK_RES);
      ctx.restore();
      primeArmRegionMaskCanvas(targetUrl, canvas);
    };
    img.src = targetUrl;
  }, [currentMaskUrl]);

  const handleAutoDraftFromShoulders = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return;

    const scale = MASK_RES / COORD_SPACE;
    const lSh = shoulderGuide.left;
    const rSh = shoulderGuide.right;

    pushHistory();
    ctx.clearRect(0, 0, MASK_RES, MASK_RES);
    ctx.save();
    try {
      ctx.filter = 'blur(6px)';
    } catch {
      // ignore
    }
    ctx.fillStyle = '#3b82f6';

    // Draw left arm / shoulder blob
    ctx.beginPath();
    ctx.arc(lSh.x * scale, lSh.y * scale, 110 * scale, 0, Math.PI * 2);
    ctx.arc((lSh.x - 40) * scale, (lSh.y + 160) * scale, 90 * scale, 0, Math.PI * 2);
    ctx.fill();

    // Draw right arm / shoulder blob
    ctx.beginPath();
    ctx.arc(rSh.x * scale, rSh.y * scale, 110 * scale, 0, Math.PI * 2);
    ctx.arc((rSh.x + 40) * scale, (rSh.y + 160) * scale, 90 * scale, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
    syncMaskToApp(false);
    setHintText('已根据肩部锚点生成手臂骨骼绑定初始区域，请使用画笔细化或橡皮擦除');
  }, [shoulderGuide, pushHistory, syncMaskToApp]);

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
            grad.addColorStop(0, 'rgba(59,130,246,0.92)');
            grad.addColorStop(0.68, 'rgba(59,130,246,0.52)');
            grad.addColorStop(1, 'rgba(59,130,246,0)');
          }
          ctx.fillStyle = grad;
        } else {
          ctx.fillStyle = tool === 'eraser' ? 'rgba(0,0,0,1)' : '#3b82f6';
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
        // ignore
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
        // ignore
      }
      syncMaskToApp(true);
    },
    [syncMaskToApp]
  );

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
        setBrushSize((sz) => clamp(sz - 8, 12, 140));
      } else if (e.key === ']') {
        setBrushSize((sz) => clamp(sz + 8, 12, 140));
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

  const dockUi = dockContainer
    ? createPortal(
        <>
          <div className="pointer-events-none absolute left-1/2 top-2.5 z-40 -translate-x-1/2 max-w-[92%] rounded-full border border-blue-400/40 bg-slate-950/88 px-3.5 py-1.5 text-[11px] font-medium text-blue-100 shadow-lg backdrop-blur-md text-center truncate">
            {hintText}
          </div>

          <div className="pointer-events-auto absolute bottom-3 left-1/2 z-40 -translate-x-1/2 max-w-[96vw] overflow-x-auto rounded-xl border border-blue-400/35 bg-slate-950/92 px-2.5 py-2 shadow-2xl backdrop-blur-md">
            <div className="flex flex-nowrap items-center gap-2">
              <div className="flex shrink-0 items-center gap-1">
                <button
                  type="button"
                  onClick={() => setTool('brush')}
                  className={`inline-flex min-h-[32px] items-center gap-1 rounded-md px-2.5 py-1 text-[11px] font-bold whitespace-nowrap cursor-pointer transition-colors ${
                    tool === 'brush'
                      ? 'bg-blue-500 text-white shadow'
                      : 'bg-white/10 text-slate-200 hover:bg-white/20'
                  }`}
                  title="涂抹手臂绑定区域 (B)"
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
                  title="擦除多余误选 (E)"
                >
                  <Eraser className="h-3.5 w-3.5" />
                  <span>擦除</span>
                </button>
              </div>

              <button
                type="button"
                onClick={() => setSoftBrush((v) => !v)}
                className={`min-h-[32px] shrink-0 rounded-md px-2 py-1 text-[11px] font-medium whitespace-nowrap cursor-pointer transition-colors ${
                  softBrush
                    ? 'bg-blue-500/25 text-blue-200 border border-blue-400/45'
                    : 'bg-white/10 text-slate-300 hover:bg-white/20 border border-transparent'
                }`}
                title="切换柔边羽化或硬边画笔"
              >
                {softBrush ? '柔边' : '硬边'}
              </button>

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

              <div className="flex shrink-0 items-center gap-1.5 border-l border-white/15 pl-2">
                <span className="text-[10.5px] font-medium text-slate-400">显色:</span>
                <input
                  type="range"
                  min={0.1}
                  max={0.85}
                  step={0.05}
                  value={maskOpacity}
                  onChange={(e) => setMaskOpacity(Number(e.target.value))}
                  className="h-1.5 w-14 cursor-pointer accent-blue-400"
                  title="调整手臂遮罩透明度"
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
                  title="按住隐藏遮罩查看原图"
                >
                  <Eye className="h-3 w-3" />
                  <span>原图</span>
                </button>
              </div>

              <div className="flex shrink-0 items-center gap-1 border-l border-white/15 pl-2">
                <button
                  type="button"
                  onClick={handleAutoDraftFromShoulders}
                  className="inline-flex min-h-[32px] items-center gap-1 rounded-md border border-blue-400/45 bg-blue-500/15 px-2 py-1 text-[11px] font-medium text-blue-200 hover:bg-blue-500/30 whitespace-nowrap cursor-pointer"
                  title="根据肩部锚点一键生成手臂骨骼绑定初始区域"
                >
                  <Wand2 className="h-3.5 w-3.5" />
                  <span>肩部初稿</span>
                </button>

                {currentMaskUrl && (
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateArmRegion({ armRegionMaskEnabled: !maskEnabled })
                    }
                    className={`inline-flex min-h-[32px] items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium whitespace-nowrap cursor-pointer ${
                      maskEnabled
                        ? 'bg-emerald-500/20 text-emerald-200 border border-emerald-400/40'
                        : 'bg-white/10 text-slate-400 border border-white/10'
                    }`}
                    title="启用或停用手臂区域遮罩"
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
                  title="撤销 (Ctrl+Z)"
                >
                  <Undo2 className="h-3.5 w-3.5" />
                  <span>撤销</span>
                </button>

                <button
                  type="button"
                  onClick={handleClearMask}
                  className="inline-flex min-h-[32px] items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium text-slate-300 hover:bg-white/10 hover:text-rose-300 whitespace-nowrap cursor-pointer"
                  title="清空涂抹"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  <span>清空</span>
                </button>

                <button
                  type="button"
                  onClick={onClose}
                  className="inline-flex min-h-[32px] items-center gap-1 rounded-md bg-blue-500 px-3 py-1 text-xs font-bold text-white hover:bg-blue-400 shadow-md whitespace-nowrap cursor-pointer"
                  title="完成手臂骨骼边界精修 (Esc)"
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

      <svg
        viewBox="0 0 1000 1000"
        className="pointer-events-none absolute inset-0 h-full w-full"
      >
        <circle
          cx={shoulderGuide.left.x}
          cy={shoulderGuide.left.y}
          r={6 * invScale}
          fill="rgba(59, 130, 246, 0.9)"
          stroke="#0f172a"
          strokeWidth={1.5 * invScale}
        />
        <circle
          cx={shoulderGuide.right.x}
          cy={shoulderGuide.right.y}
          r={6 * invScale}
          fill="rgba(59, 130, 246, 0.9)"
          stroke="#0f172a"
          strokeWidth={1.5 * invScale}
        />

        {isPointerInside && !suppressPaint && (
          <g>
            <circle
              cx={cursorPos.x}
              cy={cursorPos.y}
              r={brushRadiusNorm}
              fill={tool === 'eraser' ? 'rgba(244, 63, 94, 0.18)' : 'rgba(59, 130, 246, 0.22)'}
              stroke={tool === 'eraser' ? '#fb7185' : '#3b82f6'}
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
