// Mobile-first fullscreen person layering editor (pre-rigging preparation).
// Uses a single 512x512 mutually-exclusive label map, dirty-rect RGBA updates,
// 50-step delta undo, IndexedDB auto-drafts, off-thread Web Worker PNG/bgfill,
// ~1200 edge-snapping SLIC superpixels (with zoom-adaptive >=32px grid fallback),
// cached MediaPipe with progress+cancel, finger loupe, pinch-zoom, 5-step wizard,
// 44px+ touch controls, reset double-confirmation, and hair matte refinement on export.
import { type Dispatch, type SetStateAction, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertTriangle, ArrowRight, Check, ChevronDown, ChevronUp, Download,
  Eraser, Eye, EyeOff, Hand, Layers, Maximize2, Move, Paintbrush,
  Pause, PersonStanding, Play, Redo2, RotateCcw, SlidersHorizontal,
  Sparkles, Undo2, Upload, Waves, X, ZoomIn, ZoomOut,
} from 'lucide-react';
import type {
  BodyRigState, FaceLandmarks, GestureIntent, PersonLayer,
  PersonLayerId, PersonLayerPackage, Point2D, RigAnimationClip,
} from '../../../core/types';
import {
  JOINT_LABELS, LAYER_MASK_SIZE, PERSON_LAYER_DEFS, PERSON_LAYER_IDS,
  applyLayerPackageToRig, buildLabelMapFromCategoriesAndJoints,
  detectPersonLayerSignals, emptyLayerPackage, jointsFromRig, layerColor,
  loadSquarePortrait, moveLayer, sanitizeLayerPackage, sortedLayers, touch,
} from '../../lib/personLayering';
import {
  GRID_SIZE_OPTIONS, type GridSizeChoice, type GridSizeOption,
  LABEL_SIZE, UNASSIGNED_LABEL, type DeltaUndoState, type DirtyRect,
  type LabelDeltaEntry, type SuperpixelMap,
  applyLabelIndicesWithDelta, collectGridSegmentPixelIndices,
  collectSuperpixelStrokeIndices, computeAutoGridSize,
  computeComfortGridZoom, computeLabelStats,
  createDeltaUndoState, deriveRefinedJointsFromLabels, fillUnassignedLabels,
  gridCellKeyAtNorm, layerIdToLabel, mergeDeltaEntries,
  paintCompositeDirtyRect, pushDeltaEntry,
  stepRedo, stepUndo, superpixelKeyAtNorm,
} from '../../lib/personLayerLabels';
import {
  deleteLayeringDraft, loadLayeringDraft, portraitDraftKey, saveLayeringDraft,
} from '../../lib/personLayeringDb';
import {
  bakeLabelsAsync, computeSuperpixelsAsync, decodePackageToLabelMap,
} from '../../lib/personLayeringClient';

type EditorTool = 'fill' | 'erase' | 'move';
type FillShapeMode = 'superpixel' | 'grid';
type PreviewMode = 'composite' | 'exploded' | 'isolated' | 'bgfill';

interface WizardStep {
  id: string;
  title: string;
  defaultLayer: PersonLayerId;
  layers: PersonLayerId[];
  tip: string;
}

const WIZARD_STEPS: WizardStep[] = [
  {
    id: 'background',
    title: '背景',
    defaultLayer: 'background',
    layers: ['background'],
    tip: '点选周围残留杂物或背景区域，确保人物轮廓干净',
  },
  {
    id: 'hair',
    title: '头发',
    defaultLayer: 'hair',
    layers: ['hair'],
    tip: '沿发际线与发丝外缘点按色块补齐头发，导出时会自动精修发丝边缘',
  },
  {
    id: 'face',
    title: '脸',
    defaultLayer: 'head',
    layers: ['head'],
    tip: '核对脸颊、下巴与耳朵是否完整归入「头部」',
  },
  {
    id: 'body',
    title: '身体',
    defaultLayer: 'torso',
    layers: ['torso', 'leftUpperArm', 'rightUpperArm', 'leftLeg', 'rightLeg'],
    tip: '分离躯干与左右上臂/腿部；上方可快速切换细部色块',
  },
  {
    id: 'hand',
    title: '手',
    defaultLayer: 'rightHand',
    layers: ['leftForearm', 'rightForearm', 'leftHand', 'rightHand'],
    tip: '双指放大腕部与手掌区域，把前臂和手细化分出',
  },
];

const touchBtn =
  'inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-700 bg-slate-800/90 px-3 text-xs font-medium text-slate-100 min-h-[44px] min-w-[44px] cursor-pointer active:scale-[0.98] disabled:opacity-40';
const touchBtnActive =
  'inline-flex items-center justify-center gap-1.5 rounded-xl bg-sky-500 px-3 text-xs font-semibold text-slate-950 min-h-[44px] min-w-[44px] cursor-pointer active:scale-[0.98] disabled:opacity-40';
const cardBtn =
  'inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 min-h-[44px] cursor-pointer hover:bg-slate-50 disabled:opacity-40';
const cardPrimaryBtn =
  'inline-flex items-center justify-center gap-1.5 rounded-xl bg-slate-900 px-3.5 text-xs font-semibold text-white min-h-[44px] cursor-pointer hover:bg-slate-800 disabled:opacity-40';

const GRID_SIZE_META: Record<GridSizeOption, { top: string; sub: string }> = {
  8: { top: '8×8', sub: '大格' },
  16: { top: '16×16', sub: '中格' },
  32: { top: '32×32', sub: '小格' },
  64: { top: '64×64', sub: '微格' },
};

const QUICK_TEST_GESTURES: ReadonlyArray<{ id: GestureIntent; label: string }> = [
  { id: 'greeting', label: '挥手问候' },
  { id: 'gratitude', label: '致谢点头' },
  { id: 'emphasis', label: '手势强调' },
  { id: 'pointing', label: '单手指向' },
  { id: 'thinking', label: '托腮思考' },
  { id: 'excitement', label: '开心欢呼' },
];

export interface PersonLayeringPanelProps {
  bodyRig: BodyRigState;
  setBodyRig: (fn: (prev: BodyRigState) => BodyRigState) => void;
  landmarks: FaceLandmarks;
  portraitSrc?: string;
  showBodySkeleton?: boolean;
  setShowBodySkeleton?: Dispatch<SetStateAction<boolean>>;
  gesturesEnabled?: boolean;
  setGesturesEnabled?: Dispatch<SetStateAction<boolean>>;
  manualGestureOverride?: GestureIntent | null;
  setManualGestureOverride?: Dispatch<SetStateAction<GestureIntent | null>>;
  characterAnimations?: RigAnimationClip[];
  activeAnimationId?: string | null;
  setActiveAnimationId?: Dispatch<SetStateAction<string | null>>;
  bodyMotionEnabled?: boolean;
  setBodyMotionEnabled?: Dispatch<SetStateAction<boolean>>;
  setEditingAnchors?: Dispatch<SetStateAction<boolean>>;
  setAnchorEditTarget?: Dispatch<SetStateAction<'face' | 'body'>>;
}

export function PersonLayeringPanel({
  bodyRig,
  setBodyRig,
  landmarks,
  portraitSrc,
  showBodySkeleton = false,
  setShowBodySkeleton,
  gesturesEnabled = true,
  setGesturesEnabled,
  manualGestureOverride = null,
  setManualGestureOverride,
  characterAnimations = [],
  activeAnimationId = null,
  setActiveAnimationId,
  bodyMotionEnabled = false,
  setBodyMotionEnabled,
  setEditingAnchors,
  setAnchorEditTarget,
}: PersonLayeringPanelProps) {
  const pkg = bodyRig.layerPackage;
  const [fullscreen, setFullscreen] = useState(false);
  const [tool, setTool] = useState<EditorTool>('fill');
  const [fillMode, setFillMode] = useState<FillShapeMode>('superpixel');
  const [gridSizeChoice, setGridSizeChoice] = useState<GridSizeChoice>(8);
  const [usedGridSizes, setUsedGridSizes] = useState<number[]>([]);
  const [selected, setSelected] = useState<PersonLayerId>('background');
  const [wizardIdx, setWizardIdx] = useState(0);
  const [highlightMissed, setHighlightMissed] = useState(true);
  const [tintAlpha, setTintAlpha] = useState(0.36);

  // View transform (pinch-zoom + pan)
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [viewportCssW, setViewportCssW] = useState(320);
  const [viewportFullW, setViewportFullW] = useState(320);

  // Progress, cancellation, sheets & reset confirmation
  const [analyzing, setAnalyzing] = useState(false);
  const [progressMsg, setProgressMsg] = useState<string | null>(null);
  const [progressPct, setProgressPct] = useState(0);
  const [exporting, setExporting] = useState(false);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);
  const [showAdvancedSheet, setShowAdvancedSheet] = useState(false);
  const [showCardAdvanced, setShowCardAdvanced] = useState(false);
  const [confirmResetOpen, setConfirmResetOpen] = useState(false);
  const [advPreview, setAdvPreview] = useState<PreviewMode>('composite');
  const [jointMode, setJointMode] = useState(false);
  const [jointKey, setJointKey] = useState('rightElbow');

  // Coverage stats + undo availability triggers
  const [unassignedRatio, setUnassignedRatio] = useState(0);
  const [layerCoverages, setLayerCoverages] = useState<Record<string, number>>({});
  const [canUndo, setCanUndo] = useState(false);
  const [canRedo, setCanRedo] = useState(false);

  // Finger loupe state (coordinates in CSS px inside viewport container)
  const [loupe, setLoupe] = useState<{
    visible: boolean;
    screenX: number;
    screenY: number;
    normX: number;
    normY: number;
  } | null>(null);

  // Core binary buffers & canvases
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const stageCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const loupeCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const squareCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const srcRgbaRef = useRef<Uint8ClampedArray | null>(null);
  const compositeImgDataRef = useRef<ImageData | null>(null);
  const labelsRef = useRef<Uint8Array>(new Uint8Array(LABEL_SIZE * LABEL_SIZE));
  const spMapRef = useRef<SuperpixelMap | null>(null);
  const deltaStateRef = useRef<DeltaUndoState>(createDeltaUndoState());
  const jointsRef = useRef<Record<string, Point2D>>(jointsFromRig(bodyRig, landmarks));
  const detectorsRef = useRef<string[]>([]);

  // Active gesture / stroke tracking
  const activePointersRef = useRef<Map<number, { x: number; y: number }>>(new Map());
  const pinchStateRef = useRef<{
    startDist: number;
    startZoom: number;
    startMid: { x: number; y: number };
    startPan: { x: number; y: number };
  } | null>(null);
  const panStartRef = useRef<{
    startPt: { x: number; y: number };
    startPan: { x: number; y: number };
  } | null>(null);
  const strokeStateRef = useRef<{
    active: boolean;
    startedAt: number;
    startScreenX: number;
    startScreenY: number;
    maxDragPx: number;
    startCellKey: string;
    lastNorm: Point2D;
    deltas: LabelDeltaEntry[];
  } | null>(null);
  const lastTapRef = useRef<{
    time: number;
    screenX: number;
    screenY: number;
    cellKey: string;
    hadDelta: boolean;
    undoLenAfter: number;
  } | null>(null);
  const ignoreGestureRef = useRef(false);
  const userPaintedDuringInitRef = useRef(false);
  const abortCtrlRef = useRef<AbortController | null>(null);
  const debounceTimerRef = useRef<number | null>(null);
  const bakeSeqRef = useRef(0);
  const hydratedPortraitRef = useRef<string | null>(null);

  const pkgRef = useRef(pkg);
  pkgRef.current = pkg;

  const autoGridSize = useMemo(
    () => computeAutoGridSize(viewportCssW, zoom, 32),
    [viewportCssW, zoom],
  );
  const activeGridSize: GridSizeOption = gridSizeChoice === 'auto' ? autoGridSize : gridSizeChoice;
  const activeStep = WIZARD_STEPS[wizardIdx] ?? WIZARD_STEPS[0];

  const handleSelectGridSize = useCallback((choice: GridSizeChoice) => {
    setJointMode(false);
    setFillMode('grid');
    setGridSizeChoice(choice);
    if (tool === 'move') setTool('fill');
    if (choice !== 'auto') {
      const comfortZoom = computeComfortGridZoom(viewportCssW, zoom, choice, 28);
      if (comfortZoom > zoom + 0.05) setZoom(comfortZoom);
    }
  }, [tool, viewportCssW, zoom]);

  const hiddenBitmask = useMemo(() => {
    let mask = 0;
    for (const l of pkg?.layers ?? []) {
      if (l.visible === false) mask |= 1 << (layerIdToLabel(l.id) - 1);
    }
    return mask;
  }, [pkg?.layers]);

  const isolatedLayerId = advPreview === 'isolated' ? selected : null;

  const syncStatsFromLabels = useCallback(() => {
    const stats = computeLabelStats(labelsRef.current);
    setUnassignedRatio(stats.unassigned / stats.total);
    const cov: Record<string, number> = {};
    for (let i = 0; i < PERSON_LAYER_IDS.length; i++) {
      cov[PERSON_LAYER_IDS[i]] = stats.counts[i] / stats.total;
    }
    setLayerCoverages(cov);
    setCanUndo(deltaStateRef.current.undo.length > 0);
    setCanRedo(deltaStateRef.current.redo.length > 0);
  }, []);

  /** Blit ONLY dirty rectangle `[x0, y0, x1, y1)` onto the single 512x512 stage canvas. */
  const renderDirtyRect = useCallback((rect: DirtyRect) => {
    const canvas = stageCanvasRef.current;
    const srcRgba = srcRgbaRef.current;
    if (!canvas || !srcRgba) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    if (!compositeImgDataRef.current) {
      compositeImgDataRef.current = ctx.createImageData(LABEL_SIZE, LABEL_SIZE);
    }
    const imgData = compositeImgDataRef.current;
    paintCompositeDirtyRect(imgData.data, srcRgba, labelsRef.current, LABEL_SIZE, LABEL_SIZE, rect, {
      tintAlpha,
      isolatedLayerId,
      hiddenBitmask,
      highlightUnassigned: highlightMissed,
      focusLayerId: activeStep.defaultLayer,
    });
    const x0 = Math.max(0, Math.floor(rect[0]));
    const y0 = Math.max(0, Math.floor(rect[1]));
    const w = Math.min(LABEL_SIZE, Math.ceil(rect[2])) - x0;
    const h = Math.min(LABEL_SIZE, Math.ceil(rect[3])) - y0;
    if (w > 0 && h > 0) {
      ctx.putImageData(imgData, 0, 0, x0, y0, w, h);
    }
  }, [tintAlpha, isolatedLayerId, hiddenBitmask, highlightMissed, activeStep.defaultLayer]);

  const redrawAll = useCallback(() => {
    renderDirtyRect([0, 0, LABEL_SIZE, LABEL_SIZE]);
  }, [renderDirtyRect]);

  /** Schedule debounced IndexedDB draft save + off-thread Web Worker PNG/bgfill bake. */
  const scheduleBackgroundCommit = useCallback((delayMs = 300) => {
    if (debounceTimerRef.current != null) {
      window.clearTimeout(debounceTimerRef.current);
    }
    debounceTimerRef.current = window.setTimeout(async () => {
      debounceTimerRef.current = null;
      const src = portraitSrc;
      const sq = squareCanvasRef.current;
      const srcRgba = srcRgbaRef.current;
      if (!src || !sq || !srcRgba) return;

      const labelsCopy = labelsRef.current.slice();
      const draftKey = portraitDraftKey(src);
      void saveLayeringDraft({
        key: draftKey,
        width: LABEL_SIZE,
        height: LABEL_SIZE,
        labels: labelsCopy,
        joints: jointsRef.current,
        updatedAt: Date.now(),
      });

      const mySeq = ++bakeSeqRef.current;
      const res = await bakeLabelsAsync(labelsCopy, sq, srcRgba, 'bake', LAYER_MASK_SIZE);
      if (mySeq !== bakeSeqRef.current) return;

      const base = pkgRef.current ?? emptyLayerPackage(jointsRef.current, 'mediapipe');
      const nextPkg: PersonLayerPackage = touch({
        ...base,
        joints: jointsRef.current,
        detectors: detectorsRef.current,
        backgroundFillDataUrl: res.backgroundFillDataUrl,
        layers: base.layers.map((l) => ({
          ...l,
          maskDataUrl: res.masks[l.id],
          coverage: res.coverages[l.id],
        })),
      });
      setBodyRig((prev) => ({ ...prev, layerPackage: nextPkg }));
    }, delayMs);
  }, [portraitSrc, setBodyRig]);

  /** Load portrait, run SLIC superpixels (~1200) off-thread, restore draft or auto-segment. */
  const initPortraitPipeline = useCallback(async (forceReSegment = false) => {
    if (!portraitSrc) return;
    abortCtrlRef.current?.abort();
    const ac = new AbortController();
    abortCtrlRef.current = ac;

    try {
      const sq = await loadSquarePortrait(portraitSrc, LABEL_SIZE);
      if (ac.signal.aborted) return;
      squareCanvasRef.current = sq;
      const sCtx = sq.getContext('2d')!;
      const rgba = sCtx.getImageData(0, 0, LABEL_SIZE, LABEL_SIZE).data;
      srcRgbaRef.current = rgba;
      compositeImgDataRef.current = null;
      userPaintedDuringInitRef.current = false;
      redrawAll();

      // 1. Always compute ~1200 edge-hugging superpixels in Web Worker on load
      void computeSuperpixelsAsync(rgba, LABEL_SIZE, LABEL_SIZE, 1200).then((sp) => {
        if (!ac.signal.aborted) spMapRef.current = sp;
      });

      // 2. Try IndexedDB draft or existing package unless user explicitly requested reset
      const draftKey = portraitDraftKey(portraitSrc);
      if (!forceReSegment) {
        const draft = await loadLayeringDraft(draftKey);
        if (ac.signal.aborted) return;
        if (draft && draft.labels.length === LABEL_SIZE * LABEL_SIZE) {
          if (userPaintedDuringInitRef.current) {
            for (let i = 0; i < labelsRef.current.length; i++) {
              if (labelsRef.current[i] === UNASSIGNED_LABEL) labelsRef.current[i] = draft.labels[i];
            }
          } else {
            labelsRef.current = draft.labels;
          }
          jointsRef.current = Object.keys(draft.joints ?? {}).length
            ? draft.joints
            : jointsFromRig(bodyRig, landmarks);
          deltaStateRef.current = createDeltaUndoState();
          syncStatsFromLabels();
          redrawAll();
          setStatusNotice('已恢复上次编辑草稿');
          scheduleBackgroundCommit(120);
          return;
        }
        if (pkgRef.current && pkgRef.current.layers.some((l) => Boolean(l.maskDataUrl))) {
          const decoded = await decodePackageToLabelMap(pkgRef.current, LABEL_SIZE);
          if (ac.signal.aborted) return;
          if (userPaintedDuringInitRef.current) {
            for (let i = 0; i < labelsRef.current.length; i++) {
              if (labelsRef.current[i] === UNASSIGNED_LABEL) labelsRef.current[i] = decoded[i];
            }
          } else {
            labelsRef.current = decoded;
          }
          jointsRef.current = pkgRef.current.joints;
          deltaStateRef.current = createDeltaUndoState();
          syncStatsFromLabels();
          redrawAll();
          return;
        }
      }

      // 3. Default first-run automatic segmentation (cached MediaPipe + progress + cancel)
      setAnalyzing(true);
      setProgressPct(5);
      setProgressMsg('初始化智能分层…');
      const sig = await detectPersonLayerSignals(sq, bodyRig, landmarks, {
        onProgress: (m, pct) => {
          setProgressMsg(m);
          if (pct != null) setProgressPct(pct);
        },
        signal: ac.signal,
      });

      jointsRef.current = sig.joints;
      detectorsRef.current = sig.detectors;
      const autoLabels = buildLabelMapFromCategoriesAndJoints(
        sig.categories, sig.catW, sig.catH, sig.joints, LABEL_SIZE,
      );
      if (userPaintedDuringInitRef.current && !forceReSegment) {
        for (let i = 0; i < labelsRef.current.length; i++) {
          if (labelsRef.current[i] === UNASSIGNED_LABEL) labelsRef.current[i] = autoLabels[i];
        }
      } else {
        labelsRef.current = autoLabels;
        deltaStateRef.current = createDeltaUndoState();
      }
      syncStatsFromLabels();
      redrawAll();
      scheduleBackgroundCommit(100);
      setStatusNotice(sig.notes.length ? sig.notes[0] : '自动预分层完成，按下方指引修错即可');
    } catch (e) {
      setStatusNotice(e instanceof Error ? e.message : '加载人物分层失败');
    } finally {
      setAnalyzing(false);
      setProgressMsg(null);
    }
  }, [portraitSrc, bodyRig, landmarks, syncStatsFromLabels, redrawAll, scheduleBackgroundCommit]);

  // Measure canvas container CSS width for adaptive >=32px grid resolution & loupe bounds
  useEffect(() => {
    const el = viewportRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const updateSize = () => {
      const side = Math.max(240, Math.min(el.clientWidth, el.clientHeight) - 16);
      setViewportCssW(side);
      setViewportFullW(Math.max(240, el.clientWidth));
    };
    updateSize();
    const ro = new ResizeObserver(updateSize);
    ro.observe(el);
    return () => ro.disconnect();
  }, [fullscreen]);

  // Reset transient pointer/gesture buffers whenever fullscreen state toggles
  useEffect(() => {
    activePointersRef.current.clear();
    pinchStateRef.current = null;
    panStartRef.current = null;
    strokeStateRef.current = null;
    lastTapRef.current = null;
    ignoreGestureRef.current = false;
  }, [fullscreen]);

  // Re-render label composite cleanly when view filters or fullscreen open changes
  useEffect(() => {
    if (!fullscreen) return;
    redrawAll();
  }, [fullscreen, redrawAll]);

  // Lazy-hydrate when fullscreen opens for a portrait
  useEffect(() => {
    if (!fullscreen || !portraitSrc) return;
    if (hydratedPortraitRef.current === portraitSrc && srcRgbaRef.current) {
      redrawAll();
      return;
    }
    hydratedPortraitRef.current = portraitSrc;
    void initPortraitPipeline(false);
  }, [fullscreen, portraitSrc, initPortraitPipeline, redrawAll]);

  // Cleanup on unmount
  useEffect(() => () => {
    abortCtrlRef.current?.abort();
    if (debounceTimerRef.current != null) window.clearTimeout(debounceTimerRef.current);
  }, []);

  // Keep finger loupe zoomed snapshot synced to cursor position
  useEffect(() => {
    const lc = loupeCanvasRef.current;
    const sc = stageCanvasRef.current;
    if (!loupe?.visible || !lc || !sc) return;
    const ctx = lc.getContext('2d');
    if (!ctx) return;
    const size = lc.width;
    const sampleSpan = Math.max(36, Math.round(LABEL_SIZE / (Math.max(1, zoom) * 2.6)));
    const cx = (loupe.normX / 1000) * LABEL_SIZE;
    const cy = (loupe.normY / 1000) * LABEL_SIZE;
    ctx.clearRect(0, 0, size, size);
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(0, 0, size, size);
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(
      sc,
      cx - sampleSpan / 2,
      cy - sampleSpan / 2,
      sampleSpan,
      sampleSpan,
      0,
      0,
      size,
      size,
    );
  }, [loupe, zoom, layerCoverages, unassignedRatio]);

  // Coordinate mapping from client viewport pointer into normalized 0..1000 portrait coords
  const clientToNorm = useCallback((clientX: number, clientY: number): {
    norm: Point2D;
    screenX: number;
    screenY: number;
    inside: boolean;
  } | null => {
    const vp = viewportRef.current;
    const canvas = stageCanvasRef.current;
    if (!vp || !canvas) return null;
    const vpRect = vp.getBoundingClientRect();
    const cRect = canvas.getBoundingClientRect();
    const nx = ((clientX - cRect.left) / Math.max(1, cRect.width)) * 1000;
    const ny = ((clientY - cRect.top) / Math.max(1, cRect.height)) * 1000;
    return {
      norm: {
        x: Math.max(0, Math.min(1000, nx)),
        y: Math.max(0, Math.min(1000, ny)),
      },
      screenX: clientX - vpRect.left,
      screenY: clientY - vpRect.top,
      inside: nx >= 0 && nx <= 1000 && ny >= 0 && ny <= 1000,
    };
  }, []);

  const getCellKeyAtNorm = useCallback((norm: Point2D) => {
    if (fillMode === 'superpixel' && spMapRef.current) {
      return superpixelKeyAtNorm(spMapRef.current, norm);
    }
    return gridCellKeyAtNorm(norm, activeGridSize);
  }, [fillMode, activeGridSize]);

  /** Cancel a cell on double-tap: undo immediate tap fill or clear an already-filled cell. */
  const cancelCellAtNorm = useCallback((
    norm: Point2D,
    prevTap: { hadDelta: boolean; undoLenAfter: number } | null,
  ) => {
    if (prevTap && prevTap.hadDelta && deltaStateRef.current.undo.length === prevTap.undoLenAfter) {
      const rect = stepUndo(labelsRef.current, deltaStateRef.current);
      if (rect) renderDirtyRect(rect);
      syncStatsFromLabels();
      scheduleBackgroundCommit(200);
      setStatusNotice('已双击取消填充');
      return;
    }
    const indices = fillMode === 'superpixel' && spMapRef.current
      ? collectSuperpixelStrokeIndices(spMapRef.current, norm, norm)
      : collectGridSegmentPixelIndices(norm, norm, activeGridSize, LABEL_SIZE);
    const delta = applyLabelIndicesWithDelta(
      labelsRef.current,
      indices,
      UNASSIGNED_LABEL,
      LABEL_SIZE,
      LABEL_SIZE,
    );
    if (delta) {
      pushDeltaEntry(deltaStateRef.current, delta);
      renderDirtyRect(delta.rect);
      syncStatsFromLabels();
      scheduleBackgroundCommit(200);
      setStatusNotice('已双击取消该格');
    }
  }, [fillMode, activeGridSize, renderDirtyRect, syncStatsFromLabels, scheduleBackgroundCommit]);

  /** Paint pixels along segment a -> b using either SLIC superpixels or selected grid size. */
  const applyStrokeSegment = useCallback((a: Point2D, b: Point2D) => {
    if (jointMode) {
      jointsRef.current = { ...jointsRef.current, [jointKey]: b };
      return;
    }
    const targetLbl = tool === 'erase' ? UNASSIGNED_LABEL : layerIdToLabel(selected);
    let indices: number[];
    if (fillMode === 'superpixel' && spMapRef.current) {
      indices = collectSuperpixelStrokeIndices(spMapRef.current, a, b);
    } else {
      indices = collectGridSegmentPixelIndices(a, b, activeGridSize, LABEL_SIZE);
    }
    const delta = applyLabelIndicesWithDelta(
      labelsRef.current,
      indices,
      targetLbl,
      LABEL_SIZE,
      LABEL_SIZE,
    );
    if (delta) {
      userPaintedDuringInitRef.current = true;
      strokeStateRef.current?.deltas.push(delta);
      renderDirtyRect(delta.rect);
    }
  }, [jointMode, jointKey, tool, selected, fillMode, activeGridSize, renderDirtyRect]);

  const abortCurrentStroke = useCallback(() => {
    const st = strokeStateRef.current;
    if (!st) return;
    // Revert any transient stroke pixels created right before a second finger landed for pinch-zoom
    for (let i = st.deltas.length - 1; i >= 0; i--) {
      const d = st.deltas[i];
      for (let k = 0; k < d.indices.length; k++) {
        labelsRef.current[d.indices[k]] = d.prev[k];
      }
      renderDirtyRect(d.rect);
    }
    strokeStateRef.current = null;
    lastTapRef.current = null;
    setLoupe(null);
  }, [renderDirtyRect]);

  const commitFinishedStroke = useCallback(() => {
    const st = strokeStateRef.current;
    strokeStateRef.current = null;
    setLoupe(null);
    if (jointMode) {
      lastTapRef.current = null;
      scheduleBackgroundCommit(120);
      return;
    }
    if (!st) return;
    const isCleanTap = st.maxDragPx < 14;
    const merged = st.deltas.length
      ? mergeDeltaEntries(st.deltas, LABEL_SIZE, LABEL_SIZE)
      : null;
    if (merged) {
      userPaintedDuringInitRef.current = true;
      pushDeltaEntry(deltaStateRef.current, merged);
      if (fillMode === 'grid') {
        setUsedGridSizes((prev) => (prev.includes(activeGridSize) ? prev : [...prev, activeGridSize]));
      }
      syncStatsFromLabels();
      scheduleBackgroundCommit(280);
    }
    if (tool === 'fill' && isCleanTap) {
      lastTapRef.current = {
        time: Date.now(),
        screenX: st.startScreenX,
        screenY: st.startScreenY,
        cellKey: st.startCellKey,
        hadDelta: Boolean(merged),
        undoLenAfter: deltaStateRef.current.undo.length,
      };
    } else {
      lastTapRef.current = null;
    }
  }, [jointMode, tool, fillMode, activeGridSize, syncStatsFromLabels, scheduleBackgroundCommit]);

  const handleViewportPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    if (e.pointerType === 'mouse') activePointersRef.current.clear();
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Safe fallback if synthetic/browser pointer cannot be captured
    }
    activePointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (activePointersRef.current.size >= 2) {
      // Two fingers: always switch smoothly into pinch-zoom + pan and cancel nascent dot mark
      ignoreGestureRef.current = false;
      if (strokeStateRef.current && Date.now() - strokeStateRef.current.startedAt < 180) {
        abortCurrentStroke();
      } else {
        commitFinishedStroke();
      }
      panStartRef.current = null;
      const pts = [...activePointersRef.current.values()];
      pinchStateRef.current = {
        startDist: Math.max(12, Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y)),
        startZoom: zoom,
        startMid: { x: (pts[0].x + pts[1].x) / 2, y: (pts[0].y + pts[1].y) / 2 },
        startPan: pan,
      };
      return;
    }

    if (tool === 'move' && !jointMode) {
      lastTapRef.current = null;
      panStartRef.current = { startPt: { x: e.clientX, y: e.clientY }, startPan: pan };
      return;
    }

    const mapped = clientToNorm(e.clientX, e.clientY);
    if (!mapped || !mapped.inside) return;

    const cellKey = getCellKeyAtNorm(mapped.norm);
    const prevTap = lastTapRef.current;
    if (
      tool === 'fill' &&
      !jointMode &&
      prevTap &&
      Date.now() - prevTap.time <= 360 &&
      prevTap.cellKey === cellKey
    ) {
      // Double-tap on exact same cell cancels fill without drawing
      lastTapRef.current = null;
      strokeStateRef.current = null;
      ignoreGestureRef.current = true;
      cancelCellAtNorm(mapped.norm, prevTap);
      return;
    }

    ignoreGestureRef.current = false;
    strokeStateRef.current = {
      active: true,
      startedAt: Date.now(),
      startScreenX: mapped.screenX,
      startScreenY: mapped.screenY,
      maxDragPx: 0,
      startCellKey: cellKey,
      lastNorm: mapped.norm,
      deltas: [],
    };
    setLoupe({
      visible: true,
      screenX: mapped.screenX,
      screenY: mapped.screenY,
      normX: mapped.norm.x,
      normY: mapped.norm.y,
    });
    applyStrokeSegment(mapped.norm, mapped.norm);
  };

  const handleViewportPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!activePointersRef.current.has(e.pointerId)) return;
    activePointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (activePointersRef.current.size >= 2 && pinchStateRef.current) {
      const pts = [...activePointersRef.current.values()];
      const distNow = Math.max(12, Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y));
      const midNow = { x: (pts[0].x + pts[1].x) / 2, y: (pts[0].y + pts[1].y) / 2 };
      const ratio = distNow / pinchStateRef.current.startDist;
      const nextZoom = Math.max(0.8, Math.min(8, pinchStateRef.current.startZoom * ratio));
      setZoom(nextZoom);
      setPan({
        x: pinchStateRef.current.startPan.x + (midNow.x - pinchStateRef.current.startMid.x),
        y: pinchStateRef.current.startPan.y + (midNow.y - pinchStateRef.current.startMid.y),
      });
      return;
    }

    if (panStartRef.current) {
      setPan({
        x: panStartRef.current.startPan.x + (e.clientX - panStartRef.current.startPt.x),
        y: panStartRef.current.startPan.y + (e.clientY - panStartRef.current.startPt.y),
      });
      return;
    }

    if (ignoreGestureRef.current) return;
    const st = strokeStateRef.current;
    if (!st?.active) return;
    const mapped = clientToNorm(e.clientX, e.clientY);
    if (!mapped) return;
    const dragDist = Math.hypot(mapped.screenX - st.startScreenX, mapped.screenY - st.startScreenY);
    if (dragDist > st.maxDragPx) st.maxDragPx = dragDist;
    setLoupe({
      visible: true,
      screenX: mapped.screenX,
      screenY: mapped.screenY,
      normX: mapped.norm.x,
      normY: mapped.norm.y,
    });
    applyStrokeSegment(st.lastNorm, mapped.norm);
    st.lastNorm = mapped.norm;
  };

  const handleViewportPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    activePointersRef.current.delete(e.pointerId);
    if (activePointersRef.current.size < 2) pinchStateRef.current = null;
    if (activePointersRef.current.size === 0) {
      panStartRef.current = null;
      if (ignoreGestureRef.current) {
        ignoreGestureRef.current = false;
        setLoupe(null);
        return;
      }
      commitFinishedStroke();
    }
  };

  const handleUndo = () => {
    const rect = stepUndo(labelsRef.current, deltaStateRef.current);
    if (!rect) return;
    renderDirtyRect(rect);
    syncStatsFromLabels();
    scheduleBackgroundCommit(250);
  };

  const handleRedo = () => {
    const rect = stepRedo(labelsRef.current, deltaStateRef.current);
    if (!rect) return;
    renderDirtyRect(rect);
    syncStatsFromLabels();
    scheduleBackgroundCommit(250);
  };

  const handleFillUnassignedToBg = () => {
    const delta = fillUnassignedLabels(labelsRef.current, 'background', LABEL_SIZE, LABEL_SIZE);
    if (!delta) {
      setStatusNotice('当前没有漏分像素');
      return;
    }
    pushDeltaEntry(deltaStateRef.current, delta);
    renderDirtyRect(delta.rect);
    syncStatsFromLabels();
    scheduleBackgroundCommit(150);
    setStatusNotice('已将漏分空白区域一键归入「背景」');
  };

  const handleSelectWizardStep = (idx: number) => {
    setWizardIdx(idx);
    const step = WIZARD_STEPS[idx];
    if (step) setSelected(step.defaultLayer);
    if (tool === 'move') setTool('fill');
  };

  const handleConfirmReset = async () => {
    setConfirmResetOpen(false);
    if (portraitSrc) await deleteLayeringDraft(portraitDraftKey(portraitSrc));
    setZoom(1);
    setPan({ x: 0, y: 0 });
    await initPortraitPipeline(true);
  };

  /** Finalize hair edge alpha matte refinement, compute anti-distortion joints, & deploy skeletal anchors directly. */
  const handleDeploySkeletalAnchors = async () => {
    const sq = squareCanvasRef.current;
    const srcRgba = srcRgbaRef.current;
    setExporting(true);
    setStatusNotice('正在精修边缘并部署骨骼锚点…');
    try {
      let targetLabels = labelsRef.current;
      let targetJoints = jointsRef.current;
      let nextPkg: PersonLayerPackage | null = null;

      if (sq && srcRgba) {
        if (unassignedRatio > 0) {
          const d = fillUnassignedLabels(targetLabels, 'background', LABEL_SIZE, LABEL_SIZE);
          if (d) {
            pushDeltaEntry(deltaStateRef.current, d);
            renderDirtyRect(d.rect);
          }
        }
        targetJoints = deriveRefinedJointsFromLabels(targetLabels, jointsRef.current, LABEL_SIZE);
        jointsRef.current = targetJoints;
        const res = await bakeLabelsAsync(
          targetLabels,
          sq,
          srcRgba,
          'export-matte',
          LAYER_MASK_SIZE,
        );
        const base = pkg ?? emptyLayerPackage(targetJoints, 'mediapipe');
        nextPkg = touch({
          ...base,
          joints: targetJoints,
          detectors: detectorsRef.current,
          backgroundFillDataUrl: res.backgroundFillDataUrl,
          layers: base.layers.map((l) => ({
            ...l,
            maskDataUrl: res.masks[l.id],
            coverage: res.coverages[l.id],
            paintStrokes: [],
          })),
        });
      } else if (pkg) {
        const decoded = await decodePackageToLabelMap(pkg, LABEL_SIZE);
        targetJoints = deriveRefinedJointsFromLabels(decoded, pkg.joints, LABEL_SIZE);
        nextPkg = touch({
          ...pkg,
          joints: targetJoints,
        });
      }

      if (nextPkg) {
        setBodyRig((prev) => applyLayerPackageToRig(prev, nextPkg!));
      } else if (portraitSrc) {
        // One-click fallback when user deploys straight from card before opening fullscreen
        const loadedSq = await loadSquarePortrait(portraitSrc, LABEL_SIZE);
        const sig = await detectPersonLayerSignals(loadedSq, bodyRig, landmarks);
        const autoLabels = buildLabelMapFromCategoriesAndJoints(
          sig.categories, sig.catW, sig.catH, sig.joints, LABEL_SIZE,
        );
        const refinedJoints = deriveRefinedJointsFromLabels(autoLabels, sig.joints, LABEL_SIZE);
        const sCtx = loadedSq.getContext('2d')!;
        const rgba = sCtx.getImageData(0, 0, LABEL_SIZE, LABEL_SIZE).data;
        const res = await bakeLabelsAsync(autoLabels, loadedSq, rgba, 'export-matte', LAYER_MASK_SIZE);
        const autoPkg: PersonLayerPackage = touch({
          ...emptyLayerPackage(refinedJoints, 'mediapipe'),
          detectors: sig.detectors,
          backgroundFillDataUrl: res.backgroundFillDataUrl,
          layers: PERSON_LAYER_DEFS.map((d, i) => ({
            id: d.id,
            label: d.label,
            visible: true,
            opacity: 1,
            order: i,
            maskDataUrl: res.masks[d.id],
            coverage: res.coverages[d.id],
            paintStrokes: [],
          })),
        });
        setBodyRig((prev) => applyLayerPackageToRig(prev, autoPkg));
      }

      setShowBodySkeleton?.(true);
      setGesturesEnabled?.(true);
      setFullscreen(false);
      setStatusNotice('已一键部署骨骼锚点！可直接点下方动作在舞台预览效果');
    } catch (e) {
      setStatusNotice(e instanceof Error ? e.message : '部署骨骼锚点失败');
    } finally {
      setExporting(false);
    }
  };

  const scrollToStageCanvas = () => {
    const canvasEl = document.querySelector('canvas');
    canvasEl?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  };

  const exportPkgJson = () => {
    if (!pkg) return;
    const blob = new Blob(
      [JSON.stringify({ kind: 'voxframe-person-layers', ...pkg }, null, 2)],
      { type: 'application/json' },
    );
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = 'person-layers.json'; a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const importPkgJson = async (f: File | undefined) => {
    if (!f) return;
    try {
      const parsed = sanitizeLayerPackage(JSON.parse(await f.text()));
      if (!parsed) { setStatusNotice('导入失败：无效的分层文件'); return; }
      const decoded = await decodePackageToLabelMap(parsed, LABEL_SIZE);
      labelsRef.current = decoded;
      jointsRef.current = parsed.joints;
      deltaStateRef.current = createDeltaUndoState();
      syncStatsFromLabels();
      redrawAll();
      setBodyRig((prev) => ({ ...prev, layerPackage: { ...parsed, source: 'import' } }));
      setStatusNotice('已导入分层包');
    } catch {
      setStatusNotice('导入失败：JSON 解析错误');
    }
  };

  const layers = useMemo<PersonLayer[]>(() => (pkg ? sortedLayers(pkg) : PERSON_LAYER_DEFS.map((d, i) => ({
    id: d.id, label: d.label, visible: true, opacity: 1, order: i, paintStrokes: [],
  }))), [pkg]);

  // Pin active wizard step layers to the front of the mobile thumb swatch strip
  const displayLayers = useMemo(() => {
    const stepSet = new Set(activeStep.layers);
    return [
      ...layers.filter((l) => stepSet.has(l.id)),
      ...layers.filter((l) => !stepSet.has(l.id)),
    ];
  }, [layers, activeStep]);

  // Clamp floating loupe safely inside viewport above finger
  const loupePos = useMemo(() => {
    if (!loupe) return null;
    const left = Math.max(54, Math.min(viewportFullW - 54, loupe.screenX));
    const top = Math.max(58, loupe.screenY - 82);
    return { left, top };
  }, [loupe, viewportFullW]);

  return (
    <>
      {/* Compact launcher & one-click deploy + direct action testing inside Performance -> Advanced */}
      <div className="space-y-2.5 text-xs">
        <p className="text-slate-500">
          进入全屏分层编辑器：默认自动识别人物，支持大→中→小→微多尺寸格子（8×8 至 64×64）逐级精细填充或边缘块点选；完成后点击一键部署骨骼锚点，即可在此直接测试动作。
        </p>

        <div className="flex flex-col sm:flex-row gap-2">
          <button
            type="button"
            className={`${cardPrimaryBtn} flex-1`}
            disabled={!portraitSrc}
            onClick={() => {
              if (!portraitSrc) return;
              setFullscreen(true);
            }}
          >
            <Maximize2 className="h-4 w-4" />
            {pkg?.readyForRigging ? '继续编辑全屏分层' : '打开全屏人物分层编辑器'}
          </button>

          {portraitSrc && (
            <button
              type="button"
              className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-emerald-400 bg-emerald-50 px-3.5 text-xs font-semibold text-emerald-900 min-h-[44px] cursor-pointer hover:bg-emerald-100 disabled:opacity-40"
              disabled={exporting}
              onClick={() => void handleDeploySkeletalAnchors()}
            >
              <Check className="h-4 w-4" />
              <span>
                {exporting
                  ? '部署锚点中…'
                  : pkg?.readyForRigging
                    ? '重新部署骨骼锚点 ✓'
                    : '一键部署骨骼锚点'}
              </span>
            </button>
          )}
        </div>

        {!portraitSrc && (
          <p className="text-amber-600">请先上传或选择人物照片，再进行分层。</p>
        )}

        {statusNotice && (
          <p className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-2 text-slate-600">
            {statusNotice}
          </p>
        )}

        {/* Direct Action Testing & Skeletal Anchor Verification (no RigWizardPanel redirect) */}
        {(pkg?.readyForRigging || bodyRig.detected) && (
          <div className="rounded-xl border border-emerald-200 bg-emerald-50/50 p-3 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <PersonStanding className="h-4 w-4 text-emerald-700 shrink-0" />
                <span className="font-semibold text-slate-800">
                  {pkg?.readyForRigging ? '骨骼锚点已部署 · 直接测试动作' : '骨骼动作快捷测试'}
                </span>
              </div>
              <button
                type="button"
                className="inline-flex items-center justify-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 text-[11px] font-medium text-slate-700 min-h-[44px] cursor-pointer hover:bg-slate-50 lg:hidden"
                onClick={scrollToStageCanvas}
              >
                <Eye className="h-3.5 w-3.5" /> 去舞台看画面
              </button>
            </div>

            {/* Anchor Overlay & Fine-Tune Controls */}
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
              {setShowBodySkeleton && (
                <button
                  type="button"
                  aria-pressed={showBodySkeleton}
                  onClick={() => setShowBodySkeleton((v) => !v)}
                  className={`rounded-xl px-2.5 text-xs font-medium min-h-[44px] cursor-pointer border transition-colors ${
                    showBodySkeleton
                      ? 'bg-slate-900 text-white border-slate-900'
                      : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  显示骨骼 {showBodySkeleton ? '开' : '关'}
                </button>
              )}
              {setBodyMotionEnabled && (
                <button
                  type="button"
                  aria-pressed={bodyMotionEnabled}
                  onClick={() => setBodyMotionEnabled((v) => !v)}
                  className={`inline-flex items-center justify-center gap-1 rounded-xl px-2.5 text-xs font-medium min-h-[44px] cursor-pointer border transition-colors ${
                    bodyMotionEnabled
                      ? 'bg-blue-600 text-white border-blue-600'
                      : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  <Waves className="h-3.5 w-3.5" />
                  自然律动 {bodyMotionEnabled ? '开' : '关'}
                </button>
              )}
              {setEditingAnchors && (
                <button
                  type="button"
                  onClick={() => {
                    setAnchorEditTarget?.('body');
                    setEditingAnchors(true);
                    scrollToStageCanvas();
                  }}
                  className="col-span-2 sm:col-span-1 rounded-xl border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-700 min-h-[44px] cursor-pointer hover:bg-slate-50"
                >
                  舞台拖拽调锚点
                </button>
              )}
            </div>

            {/* Direct Real-World Gesture Preview Buttons */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-[11px] text-slate-600">
                <span>手势姿态测试（防畸变限位实时生效）</span>
                {(manualGestureOverride !== null || activeAnimationId !== null || bodyMotionEnabled) && (
                  <button
                    type="button"
                    className="rounded-lg border border-slate-200 bg-white px-2.5 text-[11px] font-medium text-slate-700 min-h-[36px] cursor-pointer hover:bg-slate-100"
                    onClick={() => {
                      setManualGestureOverride?.(null);
                      setActiveAnimationId?.(null);
                      setBodyMotionEnabled?.(false);
                    }}
                  >
                    恢复自然静止
                  </button>
                )}
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
                {QUICK_TEST_GESTURES.map((g) => {
                  const active = gesturesEnabled && manualGestureOverride === g.id;
                  return (
                    <button
                      key={g.id}
                      type="button"
                      aria-pressed={active}
                      onClick={() => {
                        setActiveAnimationId?.(null);
                        setGesturesEnabled?.(true);
                        setManualGestureOverride?.(active ? null : g.id);
                      }}
                      className={`inline-flex items-center justify-center gap-1 rounded-xl px-2.5 text-xs font-medium min-h-[44px] cursor-pointer border transition-colors ${
                        active
                          ? 'bg-emerald-600 text-white border-emerald-600 shadow-sm'
                          : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                      }`}
                    >
                      {active ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
                      <span>{g.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Playable Multi-Joint Animation Clips */}
            {characterAnimations.length > 0 && (
              <div className="space-y-1.5 pt-0.5">
                <span className="text-[11px] text-slate-600 block">连贯动作片段</span>
                <div className="flex flex-wrap gap-1.5">
                  {characterAnimations.map((anim) => {
                    const isPlaying = activeAnimationId === anim.id;
                    return (
                      <button
                        key={anim.id}
                        type="button"
                        aria-pressed={isPlaying}
                        onClick={() => {
                          setManualGestureOverride?.(null);
                          setActiveAnimationId?.(isPlaying ? null : anim.id);
                        }}
                        className={`inline-flex items-center justify-center gap-1 rounded-xl px-3 text-xs font-medium min-h-[44px] cursor-pointer border transition-colors ${
                          isPlaying
                            ? 'bg-blue-600 text-white border-blue-600'
                            : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                        }`}
                      >
                        {isPlaying ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
                        <span>{anim.name}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        )}

        {pkg && (
          <div className="flex flex-wrap items-center justify-between gap-2 text-slate-600 pt-0.5">
            <span>
              当前状态：{pkg.readyForRigging ? '已精修并部署骨骼锚点 ✓' : '草稿已保存'} · 12 层
            </span>
            <button
              type="button"
              className={cardBtn}
              onClick={() => setShowCardAdvanced((v) => !v)}
            >
              <SlidersHorizontal className="h-3.5 w-3.5" />
              {showCardAdvanced ? '收起高级' : '高级（导出/导入）'}
            </button>
          </div>
        )}

        {pkg && showCardAdvanced && (
          <div className="flex flex-wrap gap-2 pt-1">
            <button type="button" className={cardBtn} onClick={exportPkgJson}>
              <Download className="h-3.5 w-3.5" /> 导出分层 JSON
            </button>
            <label className={cardBtn}>
              <Upload className="h-3.5 w-3.5" /> 导入分层 JSON
              <input
                type="file"
                accept="application/json,.json"
                className="hidden"
                onChange={(e) => void importPkgJson(e.target.files?.[0])}
              />
            </label>
          </div>
        )}
      </div>

      {/* Mobile-First Fullscreen Layering Workspace (portaled to escape ancestor transform) */}
      {fullscreen && typeof document !== 'undefined' && createPortal(
        <div
          className="fixed inset-0 z-[120] flex flex-col bg-slate-950 text-slate-100 select-none overflow-hidden"
          role="dialog"
          aria-modal="true"
          aria-label="全屏人物分层编辑器"
        >
          {/* Compact Mobile Top Header (Hard Reach Zone: Return / Step Status / Overflow) */}
          <header className="flex items-center justify-between gap-2 border-b border-slate-800 bg-slate-900/95 backdrop-blur-md px-2 py-1.5 shrink-0">
            <button
              type="button"
              className={touchBtn}
              onClick={() => setFullscreen(false)}
              aria-label="关闭编辑器"
            >
              <X className="h-4 w-4" />
              <span className="hidden sm:inline">返回</span>
            </button>

            <div className="min-w-0 text-center flex-1">
              <div className="text-xs font-semibold text-slate-100 truncate">
                {wizardIdx + 1}/5 {activeStep.title}
              </div>
              <div className="text-[10px] text-slate-400 truncate">
                单击填格 · 双击取消 · 双指缩放
              </div>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                className={touchBtn}
                onClick={() => setConfirmResetOpen(true)}
                aria-label="重置分层"
              >
                <RotateCcw className="h-4 w-4" />
              </button>
              <button
                type="button"
                className={touchBtn}
                onClick={() => setShowAdvancedSheet((v) => !v)}
                aria-label="高级设置"
              >
                <SlidersHorizontal className="h-4 w-4" />
              </button>
            </div>
          </header>

          {/* Compact 5-Step Bar (all 5 steps visible without horizontal scroll) */}
          <div className="border-b border-slate-800/80 bg-slate-900/80 px-2 py-1.5 shrink-0">
            <div className="grid grid-cols-5 gap-1">
              {WIZARD_STEPS.map((st, idx) => (
                <button
                  key={st.id}
                  type="button"
                  onClick={() => handleSelectWizardStep(idx)}
                  className={`rounded-xl text-[11px] font-medium min-h-[44px] px-1 cursor-pointer border transition-colors active:scale-[0.98] ${
                    idx === wizardIdx
                      ? 'bg-sky-500 text-slate-950 border-sky-400 font-semibold'
                      : 'bg-slate-800/80 text-slate-300 border-slate-700'
                  }`}
                >
                  {idx + 1}.{st.title}
                </button>
              ))}
            </div>
          </div>

          {/* Analyzing Progress Overlay with Cancel */}
          {analyzing && (
            <div className="bg-slate-900 border-b border-slate-800 px-3 py-2 flex items-center justify-between gap-3 shrink-0">
              <div className="flex-1 min-w-0">
                <div className="flex items-center justify-between text-xs text-slate-200 mb-1">
                  <span className="truncate">{progressMsg ?? '正在智能识别…'}</span>
                  <span className="tabular-nums text-sky-300 ml-2">{progressPct}%</span>
                </div>
                <div className="h-1.5 rounded-full bg-slate-800 overflow-hidden">
                  <div
                    className="h-full bg-sky-400 transition-all duration-200"
                    style={{ width: `${Math.min(100, Math.max(5, progressPct))}%` }}
                  />
                </div>
              </div>
              <button
                type="button"
                className={touchBtn}
                onClick={() => abortCtrlRef.current?.abort()}
              >
                取消
              </button>
            </div>
          )}

          {/* Upper Flexible Canvas Viewport (Pinch-Zoom + Single-Finger Paint + Loupe) */}
          <div
            ref={viewportRef}
            className="relative flex-1 overflow-hidden touch-none flex items-center justify-center bg-slate-950"
            onPointerDown={handleViewportPointerDown}
            onPointerMove={handleViewportPointerMove}
            onPointerUp={handleViewportPointerUp}
            onPointerCancel={handleViewportPointerUp}
            onLostPointerCapture={handleViewportPointerUp}
            onWheel={(e) => {
              const factor = e.deltaY < 0 ? 1.12 : 0.9;
              setZoom((z) => Math.max(0.8, Math.min(8, z * factor)));
            }}
          >
            {advPreview === 'bgfill' && pkg?.backgroundFillDataUrl ? (
              <img
                src={pkg.backgroundFillDataUrl}
                alt="人物移除后的背景修补预览"
                className="max-w-full max-h-full aspect-square rounded-lg pointer-events-none"
                style={{
                  width: viewportCssW,
                  height: viewportCssW,
                  transform: `translate3d(${pan.x}px, ${pan.y}px, 0) scale(${zoom})`,
                }}
              />
            ) : (
              <div
                className="relative shrink-0"
                style={{
                  width: viewportCssW,
                  height: viewportCssW,
                  transform: `translate3d(${pan.x}px, ${pan.y}px, 0) scale(${zoom})`,
                  transformOrigin: 'center center',
                }}
              >
                <canvas
                  ref={stageCanvasRef}
                  width={LABEL_SIZE}
                  height={LABEL_SIZE}
                  aria-label="人物分层画布"
                  className="w-full h-full rounded-md block"
                  style={{ imageRendering: zoom >= 2.2 ? 'pixelated' : 'auto' }}
                />

                {/* Multi-size grid overlay (8x8 / 16x16 / 32x32 / 64x64) */}
                {fillMode === 'grid' && !jointMode && tool !== 'move' && (
                  <svg
                    viewBox={`0 0 ${activeGridSize} ${activeGridSize}`}
                    className="absolute inset-0 w-full h-full pointer-events-none"
                    aria-hidden="true"
                  >
                    {Array.from({ length: activeGridSize - 1 }, (_, i) => i + 1).map((n) => {
                      const isMajor = activeGridSize >= 16 && n % 8 === 0;
                      const stroke = isMajor ? 'rgba(255,255,255,0.46)' : 'rgba(255,255,255,0.22)';
                      return (
                        <g key={n}>
                          <line
                            x1={n} y1={0} x2={n} y2={activeGridSize}
                            stroke={stroke}
                            strokeWidth={isMajor ? 1.2 : 1}
                            vectorEffect="non-scaling-stroke"
                          />
                          <line
                            x1={0} y1={n} x2={activeGridSize} y2={n}
                            stroke={stroke}
                            strokeWidth={isMajor ? 1.2 : 1}
                            vectorEffect="non-scaling-stroke"
                          />
                        </g>
                      );
                    })}
                  </svg>
                )}

                {/* Joint anchors overlay only when advanced Joint mode is toggled on */}
                {jointMode && (
                  <svg
                    viewBox="0 0 1000 1000"
                    className="absolute inset-0 w-full h-full pointer-events-none"
                  >
                    {Object.entries(jointsRef.current).map(([k, p]) => (
                      <circle
                        key={k}
                        cx={p.x}
                        cy={p.y}
                        r={k === jointKey ? 18 : 11}
                        fill={k === jointKey ? '#f43f5e' : '#ffffff'}
                        stroke="#0f172a"
                        strokeWidth={4}
                      />
                    ))}
                  </svg>
                )}
              </div>
            )}

            {/* Zoom & Grid/Superpixel Info + Quick Missed Highlight */}
            <div className="absolute top-2 left-2 flex items-center gap-1.5">
              <div className="pointer-events-none rounded-xl bg-slate-900/85 backdrop-blur-sm px-2.5 py-2 text-[11px] text-slate-200 tabular-nums border border-slate-800">
                {Math.round(zoom * 100)}%
                {fillMode === 'grid'
                  ? ` · 格子 ${activeGridSize}×${activeGridSize}`
                  : ' · 边缘吸附'}
              </div>
              <button
                type="button"
                onPointerDown={(e) => e.stopPropagation()}
                onClick={() => setHighlightMissed((v) => !v)}
                className={`rounded-xl px-2.5 text-[11px] font-medium min-h-[44px] cursor-pointer border backdrop-blur-sm ${
                  highlightMissed
                    ? 'border-amber-400/60 bg-amber-500/20 text-amber-200'
                    : 'border-slate-700 bg-slate-900/85 text-slate-400'
                }`}
              >
                漏分高亮
              </button>
            </div>

            {/* One-Handed Floating Zoom Controls */}
            <div
              className="absolute top-2 right-2 flex items-center gap-1"
              onPointerDown={(e) => e.stopPropagation()}
            >
              {(zoom !== 1 || pan.x !== 0 || pan.y !== 0) && (
                <button
                  type="button"
                  className="rounded-xl border border-slate-700 bg-slate-900/90 px-2.5 text-xs text-slate-200 min-h-[44px] cursor-pointer active:scale-[0.98]"
                  onClick={() => { setZoom(1); setPan({ x: 0, y: 0 }); }}
                >
                  归位
                </button>
              )}
              <button
                type="button"
                className="inline-flex items-center justify-center rounded-xl border border-slate-700 bg-slate-900/90 text-slate-200 min-h-[44px] min-w-[44px] cursor-pointer active:scale-[0.98]"
                aria-label="缩小"
                onClick={() => setZoom((z) => Math.max(0.8, Math.round(z * 0.8 * 10) / 10))}
              >
                <ZoomOut className="h-4 w-4" />
              </button>
              <button
                type="button"
                className="inline-flex items-center justify-center rounded-xl border border-slate-700 bg-slate-900/90 text-slate-200 min-h-[44px] min-w-[44px] cursor-pointer active:scale-[0.98]"
                aria-label="放大"
                onClick={() => setZoom((z) => Math.min(8, Math.round(z * 1.25 * 10) / 10))}
              >
                <ZoomIn className="h-4 w-4" />
              </button>
            </div>

            {/* Finger Loupe Magnifier floating above touch point */}
            {loupe?.visible && loupePos && (
              <div
                className="pointer-events-none absolute -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white shadow-2xl overflow-hidden bg-slate-900"
                style={{ left: loupePos.left, top: loupePos.top, width: 96, height: 96 }}
                aria-hidden="true"
              >
                <canvas ref={loupeCanvasRef} width={96} height={96} className="w-full h-full block" />
                <div
                  className="absolute inset-0 flex items-center justify-center"
                >
                  <span
                    className="h-2.5 w-2.5 rounded-full border border-white"
                    style={{
                      background: tool === 'erase' ? '#ef4444' : layerColor(selected),
                    }}
                  />
                </div>
              </div>
            )}
          </div>

          {/* Mobile-First Thumb Zone Dock */}
          <footer className="border-t border-slate-800 bg-slate-900/95 backdrop-blur-md px-2 pt-2 pb-[max(env(safe-area-inset-bottom),10px)] space-y-2 shrink-0">
            {/* Row 1: Layer Swatches (Active step layers pinned first) + Missed Fill Quick Fix */}
            <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
              {unassignedRatio > 0.001 && (
                <button
                  type="button"
                  className="inline-flex items-center gap-1 rounded-xl bg-amber-500/20 border border-amber-400/60 px-2.5 text-[11px] font-semibold text-amber-200 min-h-[44px] shrink-0 cursor-pointer active:scale-[0.98]"
                  onClick={handleFillUnassignedToBg}
                >
                  补背景 {(unassignedRatio * 100).toFixed(0)}%
                </button>
              )}
              {displayLayers.map((layer) => {
                const isSel = layer.id === selected && !jointMode;
                const isInStep = activeStep.layers.includes(layer.id);
                const pct = layerCoverages[layer.id] ?? layer.coverage ?? 0;
                return (
                  <button
                    key={layer.id}
                    type="button"
                    onClick={() => {
                      setJointMode(false);
                      setSelected(layer.id);
                      if (tool === 'move') setTool('fill');
                    }}
                    className={`inline-flex items-center gap-1.5 rounded-xl px-3 min-h-[44px] text-xs shrink-0 cursor-pointer border transition-colors active:scale-[0.98] ${
                      isSel
                        ? 'bg-white text-slate-950 border-white font-semibold'
                        : isInStep
                          ? 'bg-slate-800 text-slate-100 border-sky-400/60'
                          : 'bg-slate-800/60 text-slate-300 border-slate-700'
                    }`}
                  >
                    <span
                      className="h-3.5 w-3.5 rounded-full border border-black/20 shrink-0"
                      style={{ background: layerColor(layer.id) }}
                    />
                    <span>{layer.label}</span>
                    <span className="text-[10px] opacity-70 tabular-nums">
                      {Math.round(pct * 100)}%
                    </span>
                  </button>
                );
              })}
            </div>

            {/* Row 2: 5-Column Grid Size & Edge Selector (Zero horizontal scroll on 375px) */}
            <div className="grid grid-cols-5 gap-1">
              <button
                type="button"
                className={`flex flex-col items-center justify-center rounded-xl min-h-[44px] px-1 cursor-pointer border transition-colors active:scale-[0.98] ${
                  fillMode === 'superpixel'
                    ? 'bg-sky-500 text-slate-950 border-sky-400 font-semibold'
                    : 'bg-slate-800/90 text-slate-200 border-slate-700'
                }`}
                onClick={() => {
                  setJointMode(false);
                  setFillMode('superpixel');
                  if (tool === 'move') setTool('fill');
                }}
              >
                <span className="inline-flex items-center gap-0.5 text-[11px] leading-tight">
                  <Sparkles className="h-3 w-3" /> 边缘
                </span>
                <span className="text-[10px] opacity-80 leading-tight">智能块</span>
              </button>

              {GRID_SIZE_OPTIONS.map((sz) => {
                const isActive = fillMode === 'grid' && gridSizeChoice === sz;
                const done = usedGridSizes.includes(sz);
                const meta = GRID_SIZE_META[sz];
                return (
                  <button
                    key={sz}
                    type="button"
                    aria-label={`${meta.sub} ${meta.top}`}
                    className={`relative flex flex-col items-center justify-center rounded-xl min-h-[44px] px-1 cursor-pointer border transition-colors active:scale-[0.98] ${
                      isActive
                        ? 'bg-sky-500 text-slate-950 border-sky-400 font-semibold'
                        : 'bg-slate-800/90 text-slate-200 border-slate-700'
                    }`}
                    onClick={() => handleSelectGridSize(sz)}
                  >
                    <span className="text-[11px] leading-tight tabular-nums">{meta.top}</span>
                    <span className="text-[10px] opacity-80 leading-tight">{meta.sub}</span>
                    {done && (
                      <span
                        className={`absolute top-1 right-1 h-1.5 w-1.5 rounded-full ${isActive ? 'bg-slate-950' : 'bg-emerald-400'}`}
                        aria-label="已填充"
                      />
                    )}
                  </button>
                );
              })}
            </div>

            {/* Row 3: 5-Column Core Action Tabs (填充 / 擦除 / 移动 / 撤销 / 重做) */}
            <div className="grid grid-cols-5 gap-1">
              <button
                type="button"
                className={`flex flex-col items-center justify-center gap-0.5 rounded-xl min-h-[48px] cursor-pointer border active:scale-[0.98] ${
                  tool === 'fill' && !jointMode
                    ? 'bg-sky-500 text-slate-950 border-sky-400 font-semibold'
                    : 'bg-slate-800/90 text-slate-200 border-slate-700'
                }`}
                onClick={() => { setJointMode(false); setTool('fill'); }}
              >
                <Paintbrush className="h-4 w-4" />
                <span className="text-[10px] leading-tight">填充</span>
              </button>
              <button
                type="button"
                className={`flex flex-col items-center justify-center gap-0.5 rounded-xl min-h-[48px] cursor-pointer border active:scale-[0.98] ${
                  tool === 'erase' && !jointMode
                    ? 'bg-sky-500 text-slate-950 border-sky-400 font-semibold'
                    : 'bg-slate-800/90 text-slate-200 border-slate-700'
                }`}
                onClick={() => { setJointMode(false); setTool('erase'); }}
              >
                <Eraser className="h-4 w-4" />
                <span className="text-[10px] leading-tight">擦除</span>
              </button>
              <button
                type="button"
                className={`flex flex-col items-center justify-center gap-0.5 rounded-xl min-h-[48px] cursor-pointer border active:scale-[0.98] ${
                  tool === 'move' && !jointMode
                    ? 'bg-sky-500 text-slate-950 border-sky-400 font-semibold'
                    : 'bg-slate-800/90 text-slate-200 border-slate-700'
                }`}
                onClick={() => { setJointMode(false); setTool('move'); }}
              >
                <Move className="h-4 w-4" />
                <span className="text-[10px] leading-tight">移动</span>
              </button>
              <button
                type="button"
                className="flex flex-col items-center justify-center gap-0.5 rounded-xl border border-slate-700 bg-slate-800/90 text-slate-200 min-h-[48px] cursor-pointer active:scale-[0.98] disabled:opacity-40"
                disabled={!canUndo}
                onClick={handleUndo}
                aria-label="撤销"
              >
                <Undo2 className="h-4 w-4" />
                <span className="text-[10px] leading-tight">撤销</span>
              </button>
              <button
                type="button"
                className="flex flex-col items-center justify-center gap-0.5 rounded-xl border border-slate-700 bg-slate-800/90 text-slate-200 min-h-[48px] cursor-pointer active:scale-[0.98] disabled:opacity-40"
                disabled={!canRedo}
                onClick={handleRedo}
                aria-label="重做"
              >
                <Redo2 className="h-4 w-4" />
                <span className="text-[10px] leading-tight">重做</span>
              </button>
            </div>

            {/* Row 4: Thumb-Zone Primary Step & One-Click Skeletal Anchor Deployment Bar */}
            <div className="flex items-center gap-2">
              {wizardIdx < WIZARD_STEPS.length - 1 ? (
                <>
                  <button
                    type="button"
                    className="flex-1 inline-flex items-center justify-center gap-1 rounded-xl border border-sky-400/50 bg-sky-500/15 px-3 text-xs font-semibold text-sky-200 min-h-[44px] cursor-pointer active:scale-[0.98]"
                    onClick={() => handleSelectWizardStep(wizardIdx + 1)}
                  >
                    <span>下一步：{WIZARD_STEPS[wizardIdx + 1].title}</span>
                    <ArrowRight className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    className="inline-flex items-center justify-center gap-1 rounded-xl bg-emerald-500 px-3.5 text-xs font-semibold text-slate-950 min-h-[44px] cursor-pointer active:scale-[0.98] disabled:opacity-40 shrink-0"
                    disabled={exporting}
                    aria-label="完成并一键部署骨骼锚点"
                    onClick={() => void handleDeploySkeletalAnchors()}
                  >
                    <Check className="h-4 w-4" />
                    <span>{exporting ? '部署中…' : '部署锚点'}</span>
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  className="w-full inline-flex items-center justify-center gap-1.5 rounded-xl bg-emerald-500 px-4 text-sm font-semibold text-slate-950 min-h-[48px] shadow-lg shadow-emerald-500/20 cursor-pointer active:scale-[0.98] disabled:opacity-40"
                  disabled={exporting}
                  aria-label="完成并一键部署骨骼锚点"
                  onClick={() => void handleDeploySkeletalAnchors()}
                >
                  <Check className="h-4 w-4" />
                  <span>{exporting ? '精修并部署骨骼锚点…' : '完成分层 · 一键部署骨骼锚点'}</span>
                  <ArrowRight className="h-4 w-4" />
                </button>
              )}
            </div>
          </footer>

          {/* Advanced Sheet (Joints + Layer Visibility/Order + Import/Export) */}
          {showAdvancedSheet && (
            <div
              className="fixed inset-0 z-50 bg-black/60 flex items-end sm:items-center justify-center p-0 sm:p-4"
              onClick={() => setShowAdvancedSheet(false)}
            >
              <div
                className="w-full sm:max-w-md max-h-[82vh] overflow-y-auto rounded-t-2xl sm:rounded-2xl border border-slate-800 bg-slate-900 p-4 space-y-3 text-xs text-slate-200"
                onClick={(e) => e.stopPropagation()}
              >
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-semibold">高级设置（关节 · 预览 · 导入导出）</h3>
                  <button
                    type="button"
                    className={touchBtn}
                    onClick={() => setShowAdvancedSheet(false)}
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>

                {/* Preview filter & tint */}
                <div className="space-y-1.5">
                  <span className="text-slate-400">视图模式与染色浓度</span>
                  <div className="flex flex-wrap gap-1.5">
                    <button
                      type="button"
                      className={advPreview === 'composite' ? touchBtnActive : touchBtn}
                      onClick={() => setAdvPreview('composite')}
                    >
                      合成
                    </button>
                    <button
                      type="button"
                      className={advPreview === 'isolated' ? touchBtnActive : touchBtn}
                      onClick={() => setAdvPreview('isolated')}
                    >
                      只看当前层
                    </button>
                    <button
                      type="button"
                      className={advPreview === 'bgfill' ? touchBtnActive : touchBtn}
                      onClick={() => setAdvPreview('bgfill')}
                    >
                      看补背景图
                    </button>
                    <button
                      type="button"
                      className={touchBtn}
                      disabled={!canRedo}
                      onClick={handleRedo}
                    >
                      <Redo2 className="h-4 w-4" /> 重做
                    </button>
                  </div>
                  <label className="flex items-center gap-2 pt-1">
                    <span className="text-slate-400 shrink-0">染色浓度</span>
                    <input
                      type="range"
                      min={0}
                      max={0.75}
                      step={0.05}
                      value={tintAlpha}
                      onChange={(e) => setTintAlpha(+e.target.value)}
                      className="w-full"
                    />
                  </label>
                </div>

                {/* Joint alignment mode */}
                <div className="space-y-1.5 border-t border-slate-800 pt-3">
                  <div className="flex items-center justify-between gap-2">
                    <button
                      type="button"
                      className={jointMode ? touchBtnActive : touchBtn}
                      onClick={() => {
                        setJointMode((v) => !v);
                        setShowAdvancedSheet(false);
                      }}
                    >
                      <Hand className="h-4 w-4" />
                      <span>{jointMode ? '退出放关节' : '调整骨骼关节点'}</span>
                    </button>
                    <select
                      value={jointKey}
                      onChange={(e) => setJointKey(e.target.value)}
                      className="rounded-xl border border-slate-700 bg-slate-800 px-2.5 min-h-[44px] text-xs text-slate-100"
                    >
                      {Object.keys(jointsRef.current).map((k) => (
                        <option key={k} value={k}>{JOINT_LABELS[k] ?? k}</option>
                      ))}
                    </select>
                  </div>
                </div>

                {/* Layer Visibility & Stacking Order */}
                {pkg && (
                  <div className="space-y-1 border-t border-slate-800 pt-3">
                    <span className="text-slate-400">图层显隐与顺序（上→下为前→后）</span>
                    <div className="divide-y divide-slate-800 rounded-xl border border-slate-800 overflow-hidden">
                      {[...layers].reverse().map((l) => (
                        <div key={l.id} className="flex items-center justify-between px-2.5 py-1">
                          <span className="flex items-center gap-2">
                            <span className="h-3 w-3 rounded-sm" style={{ background: layerColor(l.id) }} />
                            <span>{l.label}</span>
                          </span>
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              className={touchBtn}
                              aria-label={`${l.label}上移`}
                              onClick={() => setBodyRig((p) => ({
                                ...p,
                                layerPackage: moveLayer(pkg, l.id, 1),
                              }))}
                            >
                              <ChevronUp className="h-4 w-4" />
                            </button>
                            <button
                              type="button"
                              className={touchBtn}
                              aria-label={`${l.label}下移`}
                              onClick={() => setBodyRig((p) => ({
                                ...p,
                                layerPackage: moveLayer(pkg, l.id, -1),
                              }))}
                            >
                              <ChevronDown className="h-4 w-4" />
                            </button>
                            <button
                              type="button"
                              className={touchBtn}
                              aria-label={`${l.label}显隐`}
                              onClick={() => {
                                const nextPkg = touch({
                                  ...pkg,
                                  layers: pkg.layers.map((x) =>
                                    x.id === l.id ? { ...x, visible: !x.visible } : x),
                                });
                                setBodyRig((p) => ({ ...p, layerPackage: nextPkg }));
                              }}
                            >
                              {l.visible !== false ? <Eye className="h-4 w-4" /> : <EyeOff className="h-4 w-4" />}
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* JSON Import / Export */}
                <div className="flex flex-wrap gap-2 border-t border-slate-800 pt-3">
                  <button type="button" className={touchBtn} onClick={exportPkgJson}>
                    <Download className="h-4 w-4" /> 导出分层 JSON
                  </button>
                  <label className={touchBtn}>
                    <Upload className="h-4 w-4" /> 导入分层 JSON
                    <input
                      type="file"
                      accept="application/json,.json"
                      className="hidden"
                      onChange={(e) => void importPkgJson(e.target.files?.[0])}
                    />
                  </label>
                  <button
                    type="button"
                    className={touchBtn}
                    onClick={() => {
                      setShowAdvancedSheet(false);
                      void handleDeploySkeletalAnchors();
                    }}
                  >
                    <Layers className="h-4 w-4" /> 精修并一键部署骨骼锚点
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* Reset Double Confirmation Modal */}
          {confirmResetOpen && (
            <div
              className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4"
              onClick={() => setConfirmResetOpen(false)}
            >
              <div
                className="w-full max-w-sm rounded-2xl border border-slate-700 bg-slate-900 p-4 space-y-3 text-slate-100 shadow-2xl"
                onClick={(e) => e.stopPropagation()}
              >
                <div className="flex items-start gap-2.5">
                  <AlertTriangle className="h-5 w-5 text-amber-400 shrink-0 mt-0.5" />
                  <div>
                    <h3 className="text-sm font-semibold">确认重置分层？</h3>
                    <p className="text-xs text-slate-400 mt-1">
                      将清除当前手动修正与草稿记录，并重新运行智能自动分层。此操作不可撤销。
                    </p>
                  </div>
                </div>
                <div className="flex items-center justify-end gap-2 pt-1">
                  <button
                    type="button"
                    className={touchBtn}
                    onClick={() => setConfirmResetOpen(false)}
                  >
                    取消
                  </button>
                  <button
                    type="button"
                    className="inline-flex items-center justify-center rounded-xl bg-rose-500 px-4 text-xs font-semibold text-white min-h-[44px] cursor-pointer"
                    onClick={() => void handleConfirmReset()}
                  >
                    确认重置
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>,
        document.body,
      )}
    </>
  );
}
