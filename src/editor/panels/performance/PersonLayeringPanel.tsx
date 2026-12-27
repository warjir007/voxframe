// 人物分层模块（rigging 前置准备）: one dedicated place to split the
// portrait into background / legs / arms / torso / hands / head / hair
// layers, fix them by multi-scale grid filling (coarse -> fine) or painting,
// place joints, then hand off to the rigging wizard. Single entry: 表演 · 高级 · 人物分层.
// Package lives in bodyRig.layerPackage, so profile save/export carries it.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight, Check, ChevronDown, ChevronUp, Download, Eye, EyeOff,
  Grid3x3, Layers, Redo2, Undo2, Upload, Wand2,
} from 'lucide-react';
import type { BodyRigState, FaceLandmarks, PersonLayerId, PersonLayerPackage, Point2D } from '../../../core/types';
import {
  GRID_LAYER_SIZES, GRID_STAGE_META, JOINT_LABELS, LAYER_MASK_SIZE,
  applyGridCellsToMasks, applyLayerPackageToRig, autoSegmentPersonLayers,
  commitLayerMasksToPackage, computeGridCoverageSummary, createBlankGridLayerPackage,
  decodeLayerMasksFromPackage, emptyLayerPackage, fillUnassignedAsBackground,
  jointsFromRig, layerColor, loadSquarePortrait, moveLayer, pointToGridCell,
  sanitizeLayerPackage, sortedLayers, touch, traceGridCellsBetween,
  type GridCellCoord, type GridLayerSize, type LayerMaskMap,
} from '../../lib/personLayering';

type PreviewMode = 'composite' | 'exploded' | 'isolated' | 'bgfill';
type Tool = 'grid-fill' | 'grid-erase' | 'paint-add' | 'paint-erase' | 'joint';

const btn = 'inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-0.5 text-[11px] font-medium text-slate-600 min-h-[32px] cursor-pointer disabled:opacity-40';
const btnOn = 'inline-flex items-center gap-1 rounded-md bg-slate-900 px-2 py-0.5 text-[11px] font-medium text-white min-h-[32px] cursor-pointer disabled:opacity-40';
const iconBtn = 'inline-flex items-center justify-center rounded-md border border-slate-200 bg-white h-7 w-7 text-slate-600 cursor-pointer disabled:opacity-35';

export function PersonLayeringPanel({ bodyRig, setBodyRig, landmarks, portraitSrc }: {
  bodyRig: BodyRigState;
  setBodyRig: (fn: (prev: BodyRigState) => BodyRigState) => void;
  landmarks: FaceLandmarks;
  portraitSrc?: string;
}) {
  const pkg = bodyRig.layerPackage;
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<string | null>(null);
  const [preview, setPreview] = useState<PreviewMode>('composite');
  const [tool, setTool] = useState<Tool>('grid-fill');
  const [gridSize, setGridSize] = useState<GridLayerSize>(8);
  const [brush, setBrush] = useState(46);
  const [selected, setSelected] = useState<PersonLayerId>('torso');
  const [jointKey, setJointKey] = useState('rightElbow');
  const [tint, setTint] = useState(false);
  const [assignedPct, setAssignedPct] = useState<number | null>(null);
  const undoRef = useRef<PersonLayerPackage[]>([]);
  const redoRef = useRef<PersonLayerPackage[]>([]);
  const [, setHistTick] = useState(0);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const imgCache = useRef(new Map<string, HTMLImageElement>());
  const squareCacheRef = useRef<{ src: string; size: number; canvas: HTMLCanvasElement } | null>(null);
  const maskCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const maskImgDataRef = useRef<ImageData | null>(null);
  const paintingRef = useRef(false);
  const lastGridPtRef = useRef<Point2D | null>(null);
  const hoverCellRef = useRef<GridCellCoord | null>(null);
  const dirtyGridLayersRef = useRef<Set<PersonLayerId>>(new Set());
  const gridStrokeSnapshotRef = useRef<PersonLayerPackage | null>(null);
  const workingMasksRef = useRef<{ updatedAt: number; map: LayerMaskMap } | null>(null);
  const rafDrawRef = useRef<number | null>(null);
  const dragChainRef = useRef<Promise<void>>(Promise.resolve());

  const isGridTool = tool === 'grid-fill' || tool === 'grid-erase';

  const commit = useCallback((next: PersonLayerPackage, record = true) => {
    if (record && pkg) { undoRef.current.push(pkg); redoRef.current = []; setHistTick((t) => t + 1); }
    setBodyRig((prev) => ({ ...prev, layerPackage: touch(next) }));
  }, [pkg, setBodyRig]);

  const undo = () => {
    const prev = undoRef.current.pop();
    if (!prev || !pkg) return;
    redoRef.current.push(pkg); setHistTick((t) => t + 1);
    workingMasksRef.current = null;
    setBodyRig((r) => ({ ...r, layerPackage: prev }));
  };
  const redo = () => {
    const next = redoRef.current.pop();
    if (!next || !pkg) return;
    undoRef.current.push(pkg); setHistTick((t) => t + 1);
    workingMasksRef.current = null;
    setBodyRig((r) => ({ ...r, layerPackage: next }));
  };

  const getSquare = useCallback(async (src: string, size: number) => {
    const cached = squareCacheRef.current;
    if (cached && cached.src === src && cached.size === size) return cached.canvas;
    const c = await loadSquarePortrait(src, size);
    squareCacheRef.current = { src, size, canvas: c };
    return c;
  }, []);

  const ensureWorkingMasks = useCallback(async (targetPkg: PersonLayerPackage): Promise<LayerMaskMap> => {
    const cur = workingMasksRef.current;
    if (cur && cur.updatedAt === targetPkg.updatedAt) return cur.map;
    const map = await decodeLayerMasksFromPackage(targetPkg, LAYER_MASK_SIZE);
    workingMasksRef.current = { updatedAt: targetPkg.updatedAt, map };
    const summary = computeGridCoverageSummary(map, LAYER_MASK_SIZE);
    setAssignedPct(Math.round(summary.assignedRatio * 100));
    return map;
  }, []);

  const runAuto = async () => {
    if (!portraitSrc) { setStatus('还没有人物照片，先上传/选择角色'); return; }
    setBusy(true); setStatus('正在自动分层…');
    try {
      const { pkg: next, notes } = await autoSegmentPersonLayers(
        portraitSrc, bodyRig, landmarks, setStatus);
      workingMasksRef.current = null;
      commit(next);
      setStatus(`自动分层完成（${next.detectors?.length ? next.detectors.join(' + ') : '几何胶囊'}）` +
        (notes.length ? `；${notes.join('；')}` : ''));
    } catch (e) {
      setStatus(e instanceof Error ? e.message : '自动分层失败');
    } finally { setBusy(false); }
  };

  const startGridLayering = () => {
    if (!portraitSrc) { setStatus('还没有人物照片，先上传/选择角色'); return; }
    const fresh = createBlankGridLayerPackage(jointsFromRig(bodyRig, landmarks), 8, LAYER_MASK_SIZE);
    workingMasksRef.current = null;
    commit(fresh, true);
    setTool('grid-fill');
    setGridSize(8);
    setPreview('composite');
    setTint(true);
    setSelected('torso');
    setAssignedPct(0);
    setStatus('已开启网格分层：先选 8×8 大格快速铺出大块区域，再切到 16×16 / 32×32 / 64×64 小格多次细化。');
  };

  const ensureManual = () => {
    if (!pkg) commit(emptyLayerPackage(jointsFromRig(bodyRig, landmarks)), false);
  };

  const applyFillRemainingBg = async () => {
    if (!pkg || !portraitSrc) return;
    const map = await ensureWorkingMasks(pkg);
    const { filledPixels, changed } = fillUnassignedAsBackground(map, LAYER_MASK_SIZE);
    if (!changed) {
      setStatus('所有格子均已分配所属图层，无需补全背景。');
      return;
    }
    const square = await getSquare(portraitSrc, 512);
    const nextPkg = commitLayerMasksToPackage(pkg, map, 'all', gridSize, square, LAYER_MASK_SIZE);
    workingMasksRef.current = { updatedAt: nextPkg.updatedAt, map };
    setAssignedPct(100);
    commit(nextPkg, true);
    setStatus(`已将剩余 ${filledPixels} 个未分配像素归入「背景」并更新补背景。`);
  };

  const advanceGridStage = () => {
    const idx = GRID_LAYER_SIZES.indexOf(gridSize);
    if (idx < 0 || idx >= GRID_LAYER_SIZES.length - 1) return;
    const nextSize = GRID_LAYER_SIZES[idx + 1];
    setGridSize(nextSize);
    setTool('grid-fill');
    setStatus(`已进入 ${GRID_STAGE_META[nextSize].label}：${GRID_STAGE_META[nextSize].hint}`);
  };

  // ---- preview rendering -------------------------------------------------
  const loadImg = useCallback((src: string): Promise<HTMLImageElement> => {
    const hit = imgCache.current.get(src);
    if (hit?.complete) return Promise.resolve(hit);
    return new Promise((resolve, reject) => {
      const img = hit ?? new Image();
      img.onload = () => resolve(img);
      img.onerror = reject;
      if (!hit) { imgCache.current.set(src, img); img.src = src; }
    });
  }, []);

  const drawMaskFromBuffer = (buf: Uint8Array): HTMLCanvasElement => {
    let mc = maskCanvasRef.current;
    let imgData = maskImgDataRef.current;
    if (!mc || !imgData) {
      mc = document.createElement('canvas');
      mc.width = LAYER_MASK_SIZE;
      mc.height = LAYER_MASK_SIZE;
      maskCanvasRef.current = mc;
      imgData = mc.getContext('2d')!.createImageData(LAYER_MASK_SIZE, LAYER_MASK_SIZE);
      for (let i = 0; i < LAYER_MASK_SIZE * LAYER_MASK_SIZE; i++) {
        imgData.data[i * 4] = 255;
        imgData.data[i * 4 + 1] = 255;
        imgData.data[i * 4 + 2] = 255;
      }
      maskImgDataRef.current = imgData;
    }
    for (let i = 0; i < LAYER_MASK_SIZE * LAYER_MASK_SIZE; i++) {
      imgData.data[i * 4 + 3] = buf[i];
    }
    mc.getContext('2d')!.putImageData(imgData, 0, 0);
    return mc;
  };

  const draw = useCallback(async () => {
    const canvas = canvasRef.current;
    if (!canvas || !pkg || !portraitSrc) return;
    const S = canvas.width;
    const ctx = canvas.getContext('2d')!;
    ctx.clearRect(0, 0, S, S);
    // checkerboard so transparency reads on mobile
    ctx.fillStyle = '#e2e8f0'; ctx.fillRect(0, 0, S, S);
    ctx.fillStyle = '#f8fafc';
    const cell = S / 16;
    for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
      if ((x + y) % 2) ctx.fillRect(x * cell, y * cell, cell, cell);
    }
    if (preview === 'bgfill') {
      if (pkg.backgroundFillDataUrl) {
        ctx.drawImage(await loadImg(pkg.backgroundFillDataUrl), 0, 0, S, S);
      } else {
        ctx.fillStyle = '#64748b'; ctx.font = `${S / 22}px sans-serif`;
        ctx.textAlign = 'center';
        ctx.fillText('尚未生成补背景，先自动或网格分层', S / 2, S / 2);
      }
      return;
    }

    const square = await getSquare(portraitSrc, S);
    const workingMap = workingMasksRef.current?.updatedAt === pkg.updatedAt
      ? workingMasksRef.current.map
      : (isGridTool ? await ensureWorkingMasks(pkg) : null);

    // Untouched composite (non-grid mode) = original photo exactly (no mask seams).
    if (!isGridTool && preview === 'composite' && !tint &&
        pkg.layers.every((l) => l.visible && l.opacity === 1 && !(l.paintStrokes?.length) && (l.coverage ?? 1) > 0)) {
      ctx.drawImage(square, 0, 0);
      return;
    }

    // In grid mode (or partial masks), render a faint portrait reference beneath so unassigned cells are easy to trace.
    if (isGridTool && preview === 'composite') {
      ctx.save();
      ctx.globalAlpha = 0.34;
      ctx.drawImage(square, 0, 0);
      ctx.restore();
    }

    const layers = sortedLayers(pkg).filter((l) =>
      l.visible && (preview !== 'isolated' || l.id === selected));
    for (const [i, layer] of layers.entries()) {
      const off = document.createElement('canvas');
      off.width = S; off.height = S;
      const octx = off.getContext('2d')!;
      octx.drawImage(square, 0, 0);

      const liveBuf = workingMap?.get(layer.id);
      if (liveBuf) {
        octx.globalCompositeOperation = 'destination-in';
        octx.imageSmoothingEnabled = false;
        octx.drawImage(drawMaskFromBuffer(liveBuf), 0, 0, S, S);
        octx.imageSmoothingEnabled = true;
      } else if (layer.maskDataUrl) {
        octx.globalCompositeOperation = 'destination-in';
        octx.imageSmoothingEnabled = !isGridTool;
        octx.drawImage(await loadImg(layer.maskDataUrl), 0, 0, S, S);
        octx.imageSmoothingEnabled = true;
      }

      // paint strokes: add = restore original pixels, erase = punch out
      for (const s of layer.paintStrokes ?? []) {
        const x = (s.x / 1000) * S, y = (s.y / 1000) * S, r = (s.r / 1000) * S;
        if (s.mode === 'erase') {
          octx.globalCompositeOperation = 'destination-out';
          octx.beginPath(); octx.arc(x, y, r, 0, Math.PI * 2); octx.fill();
        } else {
          octx.save();
          octx.globalCompositeOperation = 'source-over';
          octx.beginPath(); octx.arc(x, y, r, 0, Math.PI * 2); octx.clip();
          octx.drawImage(square, 0, 0);
          octx.restore();
        }
      }
      if (tint && (layer.id !== 'background' || isGridTool)) {
        octx.globalCompositeOperation = 'source-atop';
        octx.globalAlpha = layer.id === 'background' ? 0.16 : 0.36;
        octx.fillStyle = layerColor(layer.id);
        octx.fillRect(0, 0, S, S);
        octx.globalAlpha = 1;
      }
      const dx = preview === 'exploded' ? ((i % 4) - 1.5) * S * 0.055 : 0;
      const dy = preview === 'exploded' ? (Math.floor(i / 4) - 1) * S * 0.055 : 0;
      ctx.globalAlpha = layer.opacity;
      ctx.drawImage(off, dx, dy);
      ctx.globalAlpha = 1;
      if (preview === 'exploded') {
        ctx.fillStyle = layerColor(layer.id);
        ctx.font = `600 ${S / 30}px sans-serif`; ctx.textAlign = 'left';
        ctx.fillText(layer.label, 8, 20 + i * (S / 26));
      }
    }

    // Crisp multi-scale grid overlay + hovered cell preview when using grid tools.
    if (isGridTool && preview !== 'exploded') {
      const stepPx = S / gridSize;
      ctx.save();
      // Minor grid lines
      ctx.strokeStyle = gridSize >= 32 ? 'rgba(15, 23, 42, 0.22)' : 'rgba(15, 23, 42, 0.32)';
      ctx.lineWidth = gridSize >= 32 ? 0.75 : 1;
      ctx.beginPath();
      for (let k = 1; k < gridSize; k++) {
        const pos = Math.round(k * stepPx) + 0.5;
        ctx.moveTo(pos, 0); ctx.lineTo(pos, S);
        ctx.moveTo(0, pos); ctx.lineTo(S, pos);
      }
      ctx.stroke();

      // Coarse 8x8 macro reference lines on finer passes so hierarchical subdivision stays clear
      if (gridSize > 8) {
        const macroStep = S / 8;
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.45)';
        ctx.lineWidth = 1.25;
        ctx.beginPath();
        for (let m = 1; m < 8; m++) {
          const pos = Math.round(m * macroStep) + 0.5;
          ctx.moveTo(pos, 0); ctx.lineTo(pos, S);
          ctx.moveTo(0, pos); ctx.lineTo(S, pos);
        }
        ctx.stroke();
      }

      // Highlight hovered grid cell
      const hc = hoverCellRef.current;
      if (hc) {
        const rx = hc.gx * stepPx;
        const ry = hc.gy * stepPx;
        ctx.fillStyle = tool === 'grid-erase' ? 'rgba(239, 68, 68, 0.22)' : `${layerColor(selected)}38`;
        ctx.fillRect(rx, ry, stepPx, stepPx);
        ctx.strokeStyle = tool === 'grid-erase' ? '#ef4444' : layerColor(selected);
        ctx.lineWidth = 2;
        ctx.strokeRect(rx + 1, ry + 1, Math.max(2, stepPx - 2), Math.max(2, stepPx - 2));
      }
      ctx.restore();
    }

    if (tool === 'joint') {
      for (const [key, p] of Object.entries(pkg.joints)) {
        const x = (p.x / 1000) * S, y = (p.y / 1000) * S;
        ctx.beginPath(); ctx.arc(x, y, key === jointKey ? 9 : 5, 0, Math.PI * 2);
        ctx.fillStyle = key === jointKey ? '#e11d48' : 'rgba(255,255,255,.9)';
        ctx.fill(); ctx.strokeStyle = '#0f172a'; ctx.lineWidth = 1.5; ctx.stroke();
      }
    }
  }, [
    pkg, portraitSrc, preview, selected, tint, tool, jointKey, gridSize,
    isGridTool, loadImg, getSquare, ensureWorkingMasks,
  ]);

  const scheduleDraw = useCallback(() => {
    if (rafDrawRef.current != null) return;
    rafDrawRef.current = requestAnimationFrame(() => {
      rafDrawRef.current = null;
      void draw();
    });
  }, [draw]);

  useEffect(() => {
    void draw();
    return () => {
      if (rafDrawRef.current != null) {
        cancelAnimationFrame(rafDrawRef.current);
        rafDrawRef.current = null;
      }
    };
  }, [draw]);

  useEffect(() => {
    if (!pkg || !isGridTool) return;
    void ensureWorkingMasks(pkg);
  }, [pkg, isGridTool, ensureWorkingMasks]);

  const canvasPt = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    return {
      x: Math.max(0, Math.min(1000, ((e.clientX - r.left) / r.width) * 1000)),
      y: Math.max(0, Math.min(1000, ((e.clientY - r.top) / r.height) * 1000)),
    };
  };

  const applyGridDrag = (pt: Point2D, isStart: boolean) => {
    dragChainRef.current = dragChainRef.current.then(async () => {
      if (!pkg) return;
      if (isStart) {
        gridStrokeSnapshotRef.current = pkg;
        dirtyGridLayersRef.current.clear();
        lastGridPtRef.current = pt;
      }
      const map = await ensureWorkingMasks(pkg);
      const prevPt = lastGridPtRef.current ?? pt;
      lastGridPtRef.current = pt;
      const cells = traceGridCellsBetween(prevPt, pt, gridSize);
      const changed = applyGridCellsToMasks(
        map,
        LAYER_MASK_SIZE,
        gridSize,
        cells,
        selected,
        tool === 'grid-erase' ? 'erase' : 'fill',
      );
      for (const id of changed) dirtyGridLayersRef.current.add(id);
      hoverCellRef.current = pointToGridCell(pt, gridSize);
      scheduleDraw();
    });
  };

  const finishGridDrag = () => {
    dragChainRef.current = dragChainRef.current.then(async () => {
      if (!paintingRef.current) return;
      paintingRef.current = false;
      lastGridPtRef.current = null;
      if (!pkg || !workingMasksRef.current) return;
      const changed = dirtyGridLayersRef.current;
      if (!changed.size) {
        gridStrokeSnapshotRef.current = null;
        return;
      }
      const map = workingMasksRef.current.map;
      const summary = computeGridCoverageSummary(map, LAYER_MASK_SIZE);
      setAssignedPct(Math.round(summary.assignedRatio * 100));
      const square = portraitSrc ? await getSquare(portraitSrc, 512) : null;
      const nextPkg = commitLayerMasksToPackage(
        pkg, map, changed, gridSize, square, LAYER_MASK_SIZE,
      );
      workingMasksRef.current = { updatedAt: nextPkg.updatedAt, map };
      const snap = gridStrokeSnapshotRef.current;
      gridStrokeSnapshotRef.current = null;
      dirtyGridLayersRef.current.clear();
      if (snap) {
        undoRef.current.push(snap);
        redoRef.current = [];
        setHistTick((t) => t + 1);
      }
      setBodyRig((prev) => ({ ...prev, layerPackage: nextPkg }));
    });
  };

  const applyPointer = (pt: { x: number; y: number }, record: boolean) => {
    if (!pkg) return;
    if (isGridTool) {
      void applyGridDrag(pt, record);
      return;
    }
    if (tool === 'joint') {
      commit({ ...pkg, joints: { ...pkg.joints, [jointKey]: pt } }, record);
    } else {
      commit({
        ...pkg,
        layers: pkg.layers.map((l) => l.id === selected
          ? { ...l, paintStrokes: [...(l.paintStrokes ?? []),
              { ...pt, r: brush, mode: tool === 'paint-add' ? 'add' as const : 'erase' as const }] }
          : l),
      }, record);
    }
  };

  const exportPkg = () => {
    if (!pkg) return;
    const blob = new Blob([JSON.stringify({ kind: 'voxframe-person-layers', ...pkg }, null, 2)],
      { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = 'person-layers.json'; a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  const importPkg = async (f: File | undefined) => {
    if (!f) return;
    try {
      const parsed = sanitizeLayerPackage(JSON.parse(await f.text()));
      if (!parsed) { setStatus('导入失败：不是有效的人物分层包'); return; }
      workingMasksRef.current = null;
      commit({ ...parsed, source: 'import' });
      setStatus('分层包已导入');
    } catch { setStatus('导入失败：JSON 解析错误'); }
  };

  const handOff = () => {
    if (!pkg) return;
    setBodyRig((prev) => applyLayerPackageToRig(prev, pkg));
    setStatus('已交给骨骼绑定向导：关节已写入、RigV2 已预备、补背景已填入前臂刚性。往下展开「身体骨骼高级」继续绑定。');
  };

  const layers = useMemo(() => (pkg ? sortedLayers(pkg) : []), [pkg]);
  const selLayer = layers.find((l) => l.id === selected);
  const completedGridStages = useMemo(() => {
    const set = new Set<GridLayerSize>();
    for (const d of pkg?.detectors ?? []) {
      const m = /^grid-(\d+)x\d+$/.exec(d);
      if (m) set.add(Number(m[1]) as GridLayerSize);
    }
    return set;
  }, [pkg?.detectors]);
  const nextGridSize = GRID_LAYER_SIZES[GRID_LAYER_SIZES.indexOf(gridSize) + 1] as GridLayerSize | undefined;

  return (
    <div className="space-y-2 text-[11px]">
      <p className="text-slate-500">
        先把人物拆成背景/腿/上臂/躯干/前臂/手/头/头发图层，可用「先大格后小格」多次细化或自动分层，修好再交给骨骼绑定。
      </p>
      <div className="flex flex-wrap items-center gap-1.5">
        <button type="button" className={btnOn} disabled={busy} onClick={runAuto}>
          <Wand2 className="h-3 w-3" /> {busy ? '分层中…' : '一键自动分层'}
        </button>
        <button type="button" className={btn} disabled={busy} onClick={startGridLayering}>
          <Grid3x3 className="h-3 w-3" /> {pkg ? '重置为网格分层' : '网格分层（大格→小格）'}
        </button>
        {!pkg && <button type="button" className={btn} onClick={ensureManual}>手动新建空分层</button>}
        <button type="button" className={iconBtn} disabled={!undoRef.current.length} onClick={undo} aria-label="撤销"><Undo2 className="h-3.5 w-3.5" /></button>
        <button type="button" className={iconBtn} disabled={!redoRef.current.length} onClick={redo} aria-label="重做"><Redo2 className="h-3.5 w-3.5" /></button>
        {pkg && <>
          <button type="button" className={btn} onClick={exportPkg}><Download className="h-3 w-3" /> 导出分层包</button>
          <label className={btn}><Upload className="h-3 w-3" /> 导入
            <input type="file" accept="application/json,.json" className="hidden"
              onChange={(e) => void importPkg(e.target.files?.[0])} />
          </label>
          <button type="button" className={btnOn} onClick={handOff}>
            <Layers className="h-3 w-3" /> 交给骨骼绑定 →
          </button>
          {pkg.readyForRigging && <span className="text-emerald-600 font-medium">已交绑定 ✓</span>}
        </>}
      </div>
      {status && <p className="rounded-md bg-slate-50 border border-slate-200 px-2 py-1.5 text-slate-600">{status}</p>}

      {pkg && (
        <>
          <div className="flex gap-1 overflow-x-auto pb-0.5">
            {([['composite', '合成'], ['exploded', '爆炸图'], ['isolated', '只看选中层'], ['bgfill', '补背景']] as const)
              .map(([id, label]) => (
                <button key={id} type="button" className={preview === id ? btnOn : btn}
                  onClick={() => setPreview(id)}>{label}</button>
              ))}
            <button type="button" className={tint ? btnOn : btn} onClick={() => setTint((v) => !v)}>层染色</button>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <button type="button" className={tool === 'grid-fill' ? btnOn : btn}
              onClick={() => { setTool('grid-fill'); setTint(true); if (preview === 'bgfill') setPreview('composite'); }}>
              <Grid3x3 className="h-3 w-3" /> 格子填色
            </button>
            <button type="button" className={tool === 'grid-erase' ? btnOn : btn}
              onClick={() => { setTool('grid-erase'); if (preview === 'bgfill') setPreview('composite'); }}>
              格擦除
            </button>
            <button type="button" className={tool === 'paint-add' ? btnOn : btn}
              onClick={() => { setTool('paint-add'); if (preview === 'bgfill') setPreview('composite'); }}>涂抹补入选中层</button>
            <button type="button" className={tool === 'paint-erase' ? btnOn : btn}
              onClick={() => { setTool('paint-erase'); if (preview === 'bgfill') setPreview('composite'); }}>擦除</button>
            <button type="button" className={tool === 'joint' ? btnOn : btn}
              onClick={() => { setTool('joint'); if (preview === 'bgfill') setPreview('composite'); }}>放关节</button>
          </div>

          {isGridTool ? (
            <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-2 space-y-1.5">
              <div className="flex flex-wrap items-center justify-between gap-1.5">
                <span className="font-semibold text-slate-700">
                  {GRID_STAGE_META[gridSize].label}
                  {assignedPct != null ? ` · 已归层 ${assignedPct}%` : ''}
                </span>
                <div className="flex items-center gap-1">
                  {nextGridSize && (
                    <button type="button" className={btnOn} onClick={advanceGridStage}>
                      细化到 {nextGridSize}×{nextGridSize} <ArrowRight className="h-3 w-3" />
                    </button>
                  )}
                  <button type="button" className={btn} onClick={() => void applyFillRemainingBg()}>
                    未填格→背景
                  </button>
                </div>
              </div>
              <div className="grid grid-cols-4 gap-1">
                {GRID_LAYER_SIZES.map((sz) => {
                  const active = gridSize === sz;
                  const done = completedGridStages.has(sz);
                  return (
                    <button key={sz} type="button"
                      className={`${active ? btnOn : btn} justify-center w-full`}
                      onClick={() => setGridSize(sz)}>
                      {done && <Check className="h-3 w-3 text-emerald-500 shrink-0" />}
                      <span>{GRID_STAGE_META[sz].shortLabel}</span>
                    </button>
                  );
                })}
              </div>
              <p className="text-slate-500">
                当前选中层：<strong style={{ color: layerColor(selected) }}>{selLayer?.label}</strong>
                （{GRID_STAGE_META[gridSize].hint}；覆盖填充只改写所点子格，不破坏已分层区域）
              </p>
            </div>
          ) : (
            <div className="flex flex-wrap items-center gap-1.5">
              {tool !== 'joint'
                ? <label className="flex items-center gap-1">笔刷
                    <input type="range" min={14} max={120} value={brush} onChange={(e) => setBrush(+e.target.value)} className="w-20" />
                  </label>
                : <select value={jointKey} onChange={(e) => setJointKey(e.target.value)}
                    className="rounded-md border border-slate-200 bg-white px-1.5 py-1 min-h-[32px]">
                    {Object.keys(pkg.joints).map((k) => (
                      <option key={k} value={k}>{JOINT_LABELS[k] ?? k}</option>))}
                  </select>}
              {selLayer && (selLayer.paintStrokes?.length ?? 0) > 0 && (
                <button type="button" className={btn} onClick={() => commit({
                  ...pkg, layers: pkg.layers.map((l) => l.id === selected ? { ...l, paintStrokes: [] } : l),
                })}>清选中层涂抹（{selLayer.paintStrokes!.length}）</button>
              )}
            </div>
          )}

          <canvas ref={canvasRef} width={512} height={512}
            className="w-full max-w-[420px] aspect-square rounded-lg border border-slate-200 touch-none select-none mx-auto block cursor-crosshair"
            role="application" aria-label="人物分层预览与网格填充区"
            onPointerDown={(e) => {
              e.currentTarget.setPointerCapture(e.pointerId);
              paintingRef.current = true;
              applyPointer(canvasPt(e), true);
            }}
            onPointerMove={(e) => {
              const pt = canvasPt(e);
              if (isGridTool) {
                hoverCellRef.current = pointToGridCell(pt, gridSize);
                if (!paintingRef.current) scheduleDraw();
              }
              if (paintingRef.current) applyPointer(pt, false);
            }}
            onPointerUp={() => {
              if (isGridTool) finishGridDrag();
              else paintingRef.current = false;
            }}
            onPointerCancel={() => {
              if (isGridTool) finishGridDrag();
              else paintingRef.current = false;
            }}
            onPointerLeave={() => {
              if (hoverCellRef.current) {
                hoverCellRef.current = null;
                if (!paintingRef.current && isGridTool) scheduleDraw();
              }
            }}
          />

          <div className="rounded-lg border border-slate-200 divide-y divide-slate-100">
            {[...layers].reverse().map((layer) => (
              <div key={layer.id}
                className={`flex items-center gap-1.5 px-2 py-1 ${layer.id === selected ? 'bg-slate-900/[.04]' : ''}`}>
                <button type="button" className="flex items-center gap-1.5 flex-1 text-left min-h-[32px] cursor-pointer"
                  onClick={() => setSelected(layer.id)}>
                  <span className="h-2.5 w-2.5 rounded-sm shrink-0" style={{ background: layerColor(layer.id) }} />
                  <span className={layer.id === selected ? 'font-semibold text-slate-800' : 'text-slate-600'}>{layer.label}</span>
                  <span className="text-slate-400">
                    {layer.coverage != null ? `${(layer.coverage * 100).toFixed(1)}%` : '无蒙版'}
                    {(layer.paintStrokes?.length ?? 0) > 0 ? ` · 涂抹${layer.paintStrokes!.length}` : ''}
                  </span>
                </button>
                {layer.id === selected && (
                  <input type="range" min={0.1} max={1} step={0.05} value={layer.opacity}
                    aria-label="选中层不透明度" className="w-16"
                    onChange={(e) => commit({
                      ...pkg, layers: pkg.layers.map((l) => l.id === layer.id
                        ? { ...l, opacity: +e.target.value } : l),
                    }, false)} />
                )}
                <button type="button" className={iconBtn} aria-label={`${layer.label}上移一层`}
                  onClick={() => commit(moveLayer(pkg, layer.id, 1))}><ChevronUp className="h-3.5 w-3.5" /></button>
                <button type="button" className={iconBtn} aria-label={`${layer.label}下移一层`}
                  onClick={() => commit(moveLayer(pkg, layer.id, -1))}><ChevronDown className="h-3.5 w-3.5" /></button>
                <button type="button" className={iconBtn} aria-label={`${layer.label}${layer.visible ? '隐藏' : '显示'}`}
                  onClick={() => commit({
                    ...pkg, layers: pkg.layers.map((l) => l.id === layer.id
                      ? { ...l, visible: !l.visible } : l),
                  })}>
                  {layer.visible ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
                </button>
              </div>
            ))}
          </div>
          <p className="text-slate-400">
            列表上→下为前→后。推荐流程：先选 8×8 大格铺出主体区块，再切换 16×16 → 32×32 → 64×64 精细边界；「放关节」对齐骨骼后点「交给骨骼绑定」。
          </p>
        </>
      )}
    </div>
  );
}
