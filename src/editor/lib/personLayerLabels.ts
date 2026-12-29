// Pure 512x512 single-label-map engine, SLIC superpixels, delta undo (max 50),
// dirty-rect RGBA compositing, adaptive grid sizing (>=32px/cell), and hair
// edge alpha matte refinement for mobile-friendly person layering.
import type { PersonLayerId, Point2D } from '../../core/types';
import { refineMaskAlphaEdges } from '../../player/lib/renderer/maskEdgeRefine';
import {
  PERSON_LAYER_DEFS,
  PERSON_LAYER_IDS,
  gridCellPixelBounds,
  traceGridCellsBetween,
} from './personLayering';

export const LABEL_SIZE = 512;
export const UNASSIGNED_LABEL = 0;
export const MAX_UNDO_STEPS = 50;

const LAYER_RGB: ReadonlyArray<readonly [number, number, number]> = PERSON_LAYER_DEFS.map((d) => {
  const hex = d.color.replace('#', '');
  return [
    parseInt(hex.slice(0, 2), 16),
    parseInt(hex.slice(2, 4), 16),
    parseInt(hex.slice(4, 6), 16),
  ] as const;
});

const ID_TO_LABEL = new Map<PersonLayerId, number>(
  PERSON_LAYER_IDS.map((id, i) => [id, i + 1]),
);

export function layerIdToLabel(id: PersonLayerId): number {
  return ID_TO_LABEL.get(id) ?? 1;
}

export function labelToLayerId(label: number): PersonLayerId | null {
  return label >= 1 && label <= PERSON_LAYER_IDS.length
    ? PERSON_LAYER_IDS[label - 1]
    : null;
}

export type DirtyRect = [x0: number, y0: number, x1: number, y1: number];

export interface LabelDeltaEntry {
  indices: Uint32Array;
  prev: Uint8Array;
  next: Uint8Array;
  rect: DirtyRect;
}

export interface DeltaUndoState {
  undo: LabelDeltaEntry[];
  redo: LabelDeltaEntry[];
}

export function createDeltaUndoState(): DeltaUndoState {
  return { undo: [], redo: [] };
}

/** Mutate `labels` for a batch of pixel indices, pushing a compact delta onto `state.undo` (max 50). */
export function applyLabelIndicesWithDelta(
  labels: Uint8Array,
  indices: ArrayLike<number>,
  newLabel: number,
  width = LABEL_SIZE,
  height = LABEL_SIZE,
): LabelDeltaEntry | null {
  const changedIdx: number[] = [];
  const prevVals: number[] = [];
  let x0 = width, y0 = height, x1 = 0, y1 = 0;

  for (let k = 0; k < indices.length; k++) {
    const idx = indices[k];
    if (idx < 0 || idx >= width * height) continue;
    const oldVal = labels[idx];
    if (oldVal === newLabel) continue;
    labels[idx] = newLabel;
    changedIdx.push(idx);
    prevVals.push(oldVal);
    const x = idx % width;
    const y = (idx / width) | 0;
    if (x < x0) x0 = x;
    if (y < y0) y0 = y;
    if (x + 1 > x1) x1 = x + 1;
    if (y + 1 > y1) y1 = y + 1;
  }

  if (!changedIdx.length) return null;
  const n = changedIdx.length;
  const nextArr = new Uint8Array(n);
  nextArr.fill(newLabel);
  return {
    indices: new Uint32Array(changedIdx),
    prev: new Uint8Array(prevVals),
    next: nextArr,
    rect: [x0, y0, x1, y1],
  };
}

export function pushDeltaEntry(
  state: DeltaUndoState,
  entry: LabelDeltaEntry | null,
): void {
  if (!entry) return;
  state.undo.push(entry);
  if (state.undo.length > MAX_UNDO_STEPS) {
    state.undo.splice(0, state.undo.length - MAX_UNDO_STEPS);
  }
  state.redo.length = 0;
}

/** Merge multiple delta entries from one continuous touch/mouse stroke into a single undo step. */
export function mergeDeltaEntries(
  entries: ReadonlyArray<LabelDeltaEntry>,
  width = LABEL_SIZE,
  height = LABEL_SIZE,
): LabelDeltaEntry | null {
  if (!entries.length) return null;
  if (entries.length === 1) return entries[0];
  const prevByIdx = new Map<number, number>();
  const nextByIdx = new Map<number, number>();
  let x0 = width, y0 = height, x1 = 0, y1 = 0;

  for (const e of entries) {
    if (!e) continue;
    x0 = Math.min(x0, e.rect[0]);
    y0 = Math.min(y0, e.rect[1]);
    x1 = Math.max(x1, e.rect[2]);
    y1 = Math.max(y1, e.rect[3]);
    for (let i = 0; i < e.indices.length; i++) {
      const idx = e.indices[i];
      if (!prevByIdx.has(idx)) prevByIdx.set(idx, e.prev[i]);
      nextByIdx.set(idx, e.next[i]);
    }
  }

  const finalIdx: number[] = [];
  const finalPrev: number[] = [];
  const finalNext: number[] = [];
  for (const [idx, pVal] of prevByIdx) {
    const nVal = nextByIdx.get(idx)!;
    if (pVal === nVal) continue;
    finalIdx.push(idx);
    finalPrev.push(pVal);
    finalNext.push(nVal);
  }
  if (!finalIdx.length) return null;
  return {
    indices: new Uint32Array(finalIdx),
    prev: new Uint8Array(finalPrev),
    next: new Uint8Array(finalNext),
    rect: [x0, y0, x1, y1],
  };
}

export function stepUndo(labels: Uint8Array, state: DeltaUndoState): DirtyRect | null {
  const entry = state.undo.pop();
  if (!entry) return null;
  for (let i = 0; i < entry.indices.length; i++) {
    labels[entry.indices[i]] = entry.prev[i];
  }
  state.redo.push(entry);
  return entry.rect;
}

export function stepRedo(labels: Uint8Array, state: DeltaUndoState): DirtyRect | null {
  const entry = state.redo.pop();
  if (!entry) return null;
  for (let i = 0; i < entry.indices.length; i++) {
    labels[entry.indices[i]] = entry.next[i];
  }
  state.undo.push(entry);
  return entry.rect;
}

export const GRID_SIZE_OPTIONS = [8, 16, 32, 64] as const;
export type GridSizeOption = (typeof GRID_SIZE_OPTIONS)[number];
export type GridSizeChoice = 'auto' | GridSizeOption;

/** Return the next finer grid subdivision for progressive multi-pass layering, or null at 64x64. */
export function getNextFinerGridSize(current: number): GridSizeOption | null {
  for (const candidate of GRID_SIZE_OPTIONS) {
    if (candidate > current) return candidate;
  }
  return null;
}

/**
 * Compute a comfortable zoom level when the user explicitly selects a fine grid (e.g. 16/32/64)
 * so cells remain large enough to tap cleanly (>= minCellCssPx) on mobile screens without
 * ever zooming out below the current zoom.
 */
export function computeComfortGridZoom(
  canvasCssWidth: number,
  currentZoom: number,
  targetGridSize: GridSizeOption,
  minCellCssPx = 28,
): number {
  const cssW = Math.max(64, canvasCssWidth);
  const neededZoom = (minCellCssPx * targetGridSize) / cssW;
  return Math.min(6, Math.max(currentZoom, Math.ceil(neededZoom * 10) / 10));
}

/**
 * Automatic zoom-coupled grid subdivision: guarantees every screen grid cell is >= 32px.
 * On a 320px phone at 1x zoom -> 8x8 (40px/cell). At 2x zoom -> 16x16. At 4x -> 32x32. At 8x -> 64x64.
 */
export function computeAutoGridSize(
  canvasCssWidth: number,
  zoom = 1,
  minCellCssPx = 32,
): GridSizeOption {
  const effectiveCss = Math.max(64, canvasCssWidth) * Math.max(0.5, zoom);
  const candidates = [64, 32, 16, 8] as const;
  for (const n of candidates) {
    if (effectiveCss / n >= minCellCssPx) return n;
  }
  return 8;
}

/** Collect pixel indices inside adaptive grid cells touched along segment a->b (0..1000 coords). */
export function collectGridSegmentPixelIndices(
  a: Point2D,
  b: Point2D,
  gridSize: number,
  size = LABEL_SIZE,
): number[] {
  const cells = traceGridCellsBetween(a, b, gridSize);
  const out: number[] = [];
  for (const c of cells) {
    const { x0, y0, x1, y1 } = gridCellPixelBounds(c.gx, c.gy, gridSize, size);
    for (let y = y0; y < y1; y++) {
      const row = y * size;
      for (let x = x0; x < x1; x++) out.push(row + x);
    }
  }
  return out;
}

/** Deterministic grid cell identifier at normalized 0..1000 coordinates. */
export function gridCellKeyAtNorm(norm: Point2D, gridSize: number): string {
  const gx = Math.min(gridSize - 1, Math.max(0, Math.floor((norm.x / 1000) * gridSize)));
  const gy = Math.min(gridSize - 1, Math.max(0, Math.floor((norm.y / 1000) * gridSize)));
  return `g:${gridSize}:${gx}:${gy}`;
}

/** Deterministic superpixel identifier at normalized 0..1000 coordinates. */
export function superpixelKeyAtNorm(sp: SuperpixelMap, norm: Point2D): string {
  const px = Math.min(sp.width - 1, Math.max(0, Math.floor((norm.x / 1000) * sp.width)));
  const py = Math.min(sp.height - 1, Math.max(0, Math.floor((norm.y / 1000) * sp.height)));
  return `sp:${sp.spIds[py * sp.width + px]}`;
}

// ---------------------------------------------------------------------------
// Fast SLIC Superpixels (~1200 edge-hugging regions for 1-tap foolproof fill)
// ---------------------------------------------------------------------------
export interface SuperpixelMap {
  width: number;
  height: number;
  count: number;
  /** Per-pixel superpixel ID (0..count-1). */
  spIds: Uint16Array;
  /** Per-superpixel flat pixel indices grouped sequentially for O(1) lookup. */
  spPixelOffset: Uint32Array;
  spPixelLength: Uint32Array;
  spPixels: Uint32Array;
  /** Per-superpixel bounding box [x0, y0, x1, y1] (stepped 4 values per spId). */
  spBboxes: Uint16Array;
}

/**
 * Pure compact SLIC superpixels on RGBA image buffer.
 * Defaults to 1200 regions and compact spatial weight m=22 so regions snap
 * sharply along hair, jaw, collar, sleeve, and limb edges.
 */
export function computeSlicSuperpixels(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  targetCount = 1200,
  compactness = 22,
  iterations = 4,
): SuperpixelMap {
  const total = width * height;
  const step = Math.max(4, Math.round(Math.sqrt(total / Math.max(16, targetCount))));
  const nx = Math.max(1, Math.floor(width / step));
  const ny = Math.max(1, Math.floor(height / step));
  const K = nx * ny;

  // Store centers [R, G, B, x, y]
  const cR = new Float32Array(K);
  const cG = new Float32Array(K);
  const cB = new Float32Array(K);
  const cX = new Float32Array(K);
  const cY = new Float32Array(K);

  const lumaAt = (x: number, y: number) => {
    const p = (y * width + x) * 4;
    return rgba[p] * 0.299 + rgba[p + 1] * 0.587 + rgba[p + 2] * 0.114;
  };
  const gradAt = (x: number, y: number) => {
    const xm = x > 0 ? x - 1 : 0;
    const xp = x < width - 1 ? x + 1 : width - 1;
    const ym = y > 0 ? y - 1 : 0;
    const yp = y < height - 1 ? y + 1 : height - 1;
    const gx = lumaAt(xp, y) - lumaAt(xm, y);
    const gy = lumaAt(x, yp) - lumaAt(x, ym);
    return gx * gx + gy * gy;
  };

  let cid = 0;
  for (let sy = 0; sy < ny; sy++) {
    const baseY = Math.min(height - 1, Math.floor((sy + 0.5) * (height / ny)));
    for (let sx = 0; sx < nx; sx++) {
      const baseX = Math.min(width - 1, Math.floor((sx + 0.5) * (width / nx)));
      // Nudge center to lowest-gradient pixel in 3x3 window so seeds stay off edges.
      let bestX = baseX, bestY = baseY, bestG = Infinity;
      for (let dy = -1; dy <= 1; dy++) {
        const py = Math.max(0, Math.min(height - 1, baseY + dy));
        for (let dx = -1; dx <= 1; dx++) {
          const px = Math.max(0, Math.min(width - 1, baseX + dx));
          const g = gradAt(px, py);
          if (g < bestG) { bestG = g; bestX = px; bestY = py; }
        }
      }
      const p = (bestY * width + bestX) * 4;
      cR[cid] = rgba[p];
      cG[cid] = rgba[p + 1];
      cB[cid] = rgba[p + 2];
      cX[cid] = bestX;
      cY[cid] = bestY;
      cid++;
    }
  }

  const spIds = new Uint16Array(total);
  const dists = new Float32Array(total);
  const accR = new Float32Array(K);
  const accG = new Float32Array(K);
  const accB = new Float32Array(K);
  const accX = new Float32Array(K);
  const accY = new Float32Array(K);
  const accCnt = new Uint32Array(K);
  const spatialWeight = (compactness / step) * (compactness / step);
  const win = step;

  for (let it = 0; it < iterations; it++) {
    dists.fill(Infinity);
    for (let k = 0; k < K; k++) {
      const cx = cX[k], cy = cY[k];
      const r0 = cR[k], g0 = cG[k], b0 = cB[k];
      const xMin = Math.max(0, Math.floor(cx - win));
      const xMax = Math.min(width - 1, Math.ceil(cx + win));
      const yMin = Math.max(0, Math.floor(cy - win));
      const yMax = Math.min(height - 1, Math.ceil(cy + win));
      for (let y = yMin; y <= yMax; y++) {
        const dy = y - cy;
        const dy2 = dy * dy;
        const row = y * width;
        for (let x = xMin; x <= xMax; x++) {
          const idx = row + x;
          const p = idx * 4;
          const dr = rgba[p] - r0;
          const dg = rgba[p + 1] - g0;
          const db = rgba[p + 2] - b0;
          const dx = x - cx;
          const d = dr * dr + dg * dg + db * db + (dx * dx + dy2) * spatialWeight;
          if (d < dists[idx]) {
            dists[idx] = d;
            spIds[idx] = k;
          }
        }
      }
    }

    if (it < iterations - 1) {
      accR.fill(0); accG.fill(0); accB.fill(0); accX.fill(0); accY.fill(0); accCnt.fill(0);
      for (let y = 0; y < height; y++) {
        const row = y * width;
        for (let x = 0; x < width; x++) {
          const idx = row + x;
          const k = spIds[idx];
          const p = idx * 4;
          accR[k] += rgba[p];
          accG[k] += rgba[p + 1];
          accB[k] += rgba[p + 2];
          accX[k] += x;
          accY[k] += y;
          accCnt[k]++;
        }
      }
      for (let k = 0; k < K; k++) {
        const cnt = accCnt[k];
        if (cnt > 0) {
          cR[k] = accR[k] / cnt;
          cG[k] = accG[k] / cnt;
          cB[k] = accB[k] / cnt;
          cX[k] = accX[k] / cnt;
          cY[k] = accY[k] / cnt;
        }
      }
    }
  }

  // Group pixel indices and bounding boxes per superpixel for instant O(area) fill
  const spPixelLength = new Uint32Array(K);
  const spBboxes = new Uint16Array(K * 4);
  for (let k = 0; k < K; k++) {
    spBboxes[k * 4] = width;
    spBboxes[k * 4 + 1] = height;
    spBboxes[k * 4 + 2] = 0;
    spBboxes[k * 4 + 3] = 0;
  }
  for (let y = 0; y < height; y++) {
    const row = y * width;
    for (let x = 0; x < width; x++) {
      const idx = row + x;
      const k = spIds[idx];
      spPixelLength[k]++;
      const bo = k * 4;
      if (x < spBboxes[bo]) spBboxes[bo] = x;
      if (y < spBboxes[bo + 1]) spBboxes[bo + 1] = y;
      if (x + 1 > spBboxes[bo + 2]) spBboxes[bo + 2] = x + 1;
      if (y + 1 > spBboxes[bo + 3]) spBboxes[bo + 3] = y + 1;
    }
  }
  const spPixelOffset = new Uint32Array(K);
  const cursor = new Uint32Array(K);
  let sum = 0;
  for (let k = 0; k < K; k++) {
    spPixelOffset[k] = sum;
    cursor[k] = sum;
    sum += spPixelLength[k];
  }
  const spPixels = new Uint32Array(total);
  for (let i = 0; i < total; i++) {
    const k = spIds[i];
    spPixels[cursor[k]++] = i;
  }

  return { width, height, count: K, spIds, spPixelOffset, spPixelLength, spPixels, spBboxes };
}

/** Sample all superpixel pixel indices intersected along a 0..1000 stroke segment. */
export function collectSuperpixelStrokeIndices(
  sp: SuperpixelMap,
  a: Point2D,
  b: Point2D,
): number[] {
  const steps = Math.max(
    1,
    Math.ceil((Math.hypot(b.x - a.x, b.y - a.y) / 1000) * Math.max(sp.width, sp.height)),
  );
  const seenSp = new Set<number>();
  const out: number[] = [];
  for (let s = 0; s <= steps; s++) {
    const t = s / steps;
    const x = Math.max(0, Math.min(sp.width - 1, Math.floor(((a.x + (b.x - a.x) * t) / 1000) * sp.width)));
    const y = Math.max(0, Math.min(sp.height - 1, Math.floor(((a.y + (b.y - a.y) * t) / 1000) * sp.height)));
    const sid = sp.spIds[y * sp.width + x];
    if (seenSp.has(sid)) continue;
    seenSp.add(sid);
    const off = sp.spPixelOffset[sid];
    const len = sp.spPixelLength[sid];
    for (let i = 0; i < len; i++) out.push(sp.spPixels[off + i]);
  }
  return out;
}

// ---------------------------------------------------------------------------
// Dirty-rect single-pass RGBA composite renderer (0 canvas allocations/frame)
// ---------------------------------------------------------------------------
export interface CompositeRenderOptions {
  /** Tint opacity on assigned regions (0..1). */
  tintAlpha: number;
  /** Layer ID to isolate (null = show all visible layers). */
  isolatedLayerId: PersonLayerId | null;
  /** Hidden layer bitmask (bit (label-1) set => hidden). */
  hiddenBitmask: number;
  /** Highlight unassigned (label===0) pixels strongly so missed areas pop out. */
  highlightUnassigned: boolean;
  /** Optional focused label whose pixels keep full contrast while others stay subtly muted. */
  focusLayerId?: PersonLayerId | null;
}

/**
 * Paint strictly `[x0, y0, x1, y1)` of `outRgba` using the source portrait RGB
 * and single-byte `labels`. Never allocates any temporary canvas or arrays.
 */
export function paintCompositeDirtyRect(
  outRgba: Uint8ClampedArray,
  srcRgba: Uint8ClampedArray,
  labels: Uint8Array,
  width: number,
  height: number,
  rect: DirtyRect,
  opts: CompositeRenderOptions,
): void {
  const x0 = Math.max(0, Math.floor(rect[0]));
  const y0 = Math.max(0, Math.floor(rect[1]));
  const x1 = Math.min(width, Math.ceil(rect[2]));
  const y1 = Math.min(height, Math.ceil(rect[3]));
  const isoLabel = opts.isolatedLayerId ? layerIdToLabel(opts.isolatedLayerId) : 0;
  const focusLabel = opts.focusLayerId ? layerIdToLabel(opts.focusLayerId) : 0;
  const tAlpha = opts.tintAlpha;

  for (let y = y0; y < y1; y++) {
    const row = y * width;
    for (let x = x0; x < x1; x++) {
      const idx = row + x;
      const p = idx * 4;
      const lbl = labels[idx];
      const sr = srcRgba[p];
      const sg = srcRgba[p + 1];
      const sb = srcRgba[p + 2];

      if (lbl === UNASSIGNED_LABEL) {
        // Missed/unassigned region: dimmed portrait + subtle amber/cyan diagonal hatch
        if (opts.highlightUnassigned) {
          const hatch = ((x + y) & 8) !== 0;
          const hr = hatch ? 245 : 30;
          const hg = hatch ? 158 : 41;
          const hb = hatch ? 11 : 59;
          const ha = hatch ? 0.42 : 0.28;
          outRgba[p] = Math.round(sr * 0.45 * (1 - ha) + hr * ha);
          outRgba[p + 1] = Math.round(sg * 0.45 * (1 - ha) + hg * ha);
          outRgba[p + 2] = Math.round(sb * 0.45 * (1 - ha) + hb * ha);
        } else {
          outRgba[p] = Math.round(sr * 0.35);
          outRgba[p + 1] = Math.round(sg * 0.35);
          outRgba[p + 2] = Math.round(sb * 0.35);
        }
        outRgba[p + 3] = 255;
        continue;
      }

      const isHidden = (opts.hiddenBitmask & (1 << (lbl - 1))) !== 0;
      const isIsolatedOut = isoLabel > 0 && lbl !== isoLabel;
      if (isHidden || isIsolatedOut) {
        // Subtle checkerboard for hidden / filtered-out pixels
        const ck = (((x >> 4) + (y >> 4)) & 1) ? 236 : 214;
        outRgba[p] = ck;
        outRgba[p + 1] = ck;
        outRgba[p + 2] = Math.min(255, ck + 6);
        outRgba[p + 3] = 255;
        continue;
      }

      const rgb = LAYER_RGB[lbl - 1] ?? [148, 163, 184];
      const baseAlpha = lbl === 1
        ? (focusLabel === 1 ? Math.min(0.34, Math.max(0.28, tAlpha * 0.85)) : Math.min(0.22, tAlpha * 0.5))
        : tAlpha;
      const stepFade = focusLabel > 0 && lbl !== focusLabel && lbl !== 1 ? 0.85 : 1;
      const mix = baseAlpha * stepFade;
      outRgba[p] = Math.round(sr * (1 - mix) + rgb[0] * mix);
      outRgba[p + 1] = Math.round(sg * (1 - mix) + rgb[1] * mix);
      outRgba[p + 2] = Math.round(sb * (1 - mix) + rgb[2] * mix);
      outRgba[p + 3] = 255;
    }
  }
}

/** Fill all unassigned (0) pixels in `labels` into a target layer (typically 'background'). */
export function fillUnassignedLabels(
  labels: Uint8Array,
  targetLayer: PersonLayerId = 'background',
  width = LABEL_SIZE,
  height = LABEL_SIZE,
): LabelDeltaEntry | null {
  const lbl = layerIdToLabel(targetLayer);
  const unassignedIdx: number[] = [];
  for (let i = 0; i < width * height; i++) {
    if (labels[i] === UNASSIGNED_LABEL) unassignedIdx.push(i);
  }
  return applyLabelIndicesWithDelta(labels, unassignedIdx, lbl, width, height);
}

/** Compute per-layer counts & unassigned count from a single 512x512 label map. */
export function computeLabelStats(
  labels: Uint8Array,
): { counts: Uint32Array; unassigned: number; total: number } {
  const counts = new Uint32Array(PERSON_LAYER_IDS.length);
  let unassigned = 0;
  for (let i = 0; i < labels.length; i++) {
    const v = labels[i];
    if (v >= 1 && v <= counts.length) counts[v - 1]++;
    else unassigned++;
  }
  return { counts, unassigned, total: labels.length };
}

/** Compute combined non-background binary mask (255 inside person, 0 outside) from label map. */
export function computePersonMaskFromLabels(labels: Uint8Array): Uint8Array {
  const bgLbl = layerIdToLabel('background');
  const out = new Uint8Array(labels.length);
  for (let i = 0; i < labels.length; i++) {
    const v = labels[i];
    if (v !== UNASSIGNED_LABEL && v !== bgLbl) out[i] = 255;
  }
  return out;
}

// ---------------------------------------------------------------------------
// Export Hair Edge Alpha Matte Refinement (reuses maskEdgeRefine + color-line)
// ---------------------------------------------------------------------------
const smoothstep = (a: number, b: number, x: number): number => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/**
 * Extract 12 per-layer Uint8Array alpha planes from `labels` and refine the
 * hair/background alpha edge on export using existing `refineMaskAlphaEdges`
 * plus color-line matte projection (same math as `hairSystem3D.ts`).
 */
export function buildRefinedLayerAlphasFromLabels(
  labels: Uint8Array,
  srcRgba: Uint8ClampedArray | null,
  width = LABEL_SIZE,
  height = LABEL_SIZE,
): Map<PersonLayerId, Uint8Array> {
  const total = width * height;
  const alphas = new Map<PersonLayerId, Uint8Array>();
  for (const id of PERSON_LAYER_IDS) alphas.set(id, new Uint8Array(total));

  for (let i = 0; i < total; i++) {
    const id = labelToLayerId(labels[i]);
    if (id) alphas.get(id)![i] = 255;
  }

  const rawHair = alphas.get('hair');
  if (!rawHair) return alphas;

  // Step 1: Remove staircase jaggedness on solid hair boundary (existing maskEdgeRefine).
  const smoothedHair = refineMaskAlphaEdges(rawHair, width, height, { radius: 2, gentle: true });

  // Step 2: Color-line matte projection along the hair boundary against exterior background.
  const bgLbl = layerIdToLabel('background');
  const hairLbl = layerIdToLabel('hair');
  if (srcRgba && srcRgba.length >= total * 4) {
    const maxStep = Math.max(4, Math.round(width / 64));
    for (let y = 1; y < height - 1; y++) {
      const row = y * width;
      for (let x = 1; x < width - 1; x++) {
        const idx = row + x;
        const aByte = smoothedHair[idx];
        if (aByte <= 8 || aByte >= 247) continue;
        // Skip interior borders where hair meets face/neck/torso instead of background.
        const nTop = labels[(y - 1) * width + x];
        const nBot = labels[(y + 1) * width + x];
        const nL = labels[row + x - 1];
        const nR = labels[row + x + 1];
        const touchesBg =
          nTop === bgLbl || nBot === bgLbl || nL === bgLbl || nR === bgLbl ||
          nTop === 0 || nBot === 0 || nL === 0 || nR === 0;
        if (!touchesBg) continue;

        const gaX = smoothedHair[row + x + 1] - smoothedHair[row + x - 1];
        const gaY = smoothedHair[(y + 1) * width + x] - smoothedHair[(y - 1) * width + x];
        const gLen = Math.hypot(gaX, gaY);
        if (gLen < 1.5) continue;
        const nx = gaX / gLen;
        const ny = gaY / gLen;

        let fR = 0, fG = 0, fB = 0, fOk = false;
        for (let s = 2; s <= maxStep; s++) {
          const sx = Math.round(x + nx * s), sy = Math.round(y + ny * s);
          if (sx < 0 || sy < 0 || sx >= width || sy >= height) break;
          const si = sy * width + sx;
          if (labels[si] === hairLbl && smoothedHair[si] >= 242) {
            const sp = si * 4;
            fR = srcRgba[sp]; fG = srcRgba[sp + 1]; fB = srcRgba[sp + 2];
            fOk = true;
            break;
          }
        }
        if (!fOk) continue;

        let bR = 0, bG = 0, bB = 0, bOk = false;
        for (let s = 2; s <= maxStep; s++) {
          const sx = Math.round(x - nx * s), sy = Math.round(y - ny * s);
          if (sx < 0 || sy < 0 || sx >= width || sy >= height) break;
          const si = sy * width + sx;
          if ((labels[si] === bgLbl || labels[si] === 0) && smoothedHair[si] <= 12) {
            const sp = si * 4;
            bR = srcRgba[sp]; bG = srcRgba[sp + 1]; bB = srcRgba[sp + 2];
            bOk = true;
            break;
          }
        }
        if (!bOk) continue;

        const dr = fR - bR, dg = fG - bG, db = fB - bB;
        const fbDist2 = dr * dr + dg * dg + db * db;
        const conf = smoothstep(18, 56, Math.sqrt(fbDist2));
        if (conf <= 0.01) continue;

        const p = idx * 4;
        const proj =
          ((srcRgba[p] - bR) * dr + (srcRgba[p + 1] - bG) * dg + (srcRgba[p + 2] - bB) * db) /
          Math.max(1, fbDist2);
        const origA = aByte / 255;
        const matteA = Math.max(0, Math.min(1, proj));
        const refinedA = origA + (matteA - origA) * (0.64 * conf);
        smoothedHair[idx] = Math.max(0, Math.min(255, Math.round(refinedA * 255)));
      }
    }
  }
  alphas.set('hair', smoothedHair);
  return alphas;
}

// ---------------------------------------------------------------------------
// Distortion-free Skeletal Anchor Derivation from 512x512 Single Label Map
// ---------------------------------------------------------------------------
interface LayerRegionStats {
  count: number;
  cx: number;
  cy: number;
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  /** Top 25% sub-region centroid (proximal for hanging limbs / top of torso). */
  topX: number;
  topY: number;
  /** Bottom 25% sub-region centroid (distal for hanging limbs / pelvis). */
  botX: number;
  botY: number;
}

const clampNorm = (v: number, lo = 16, hi = 984) => Math.max(lo, Math.min(hi, v));
const blendPoint = (
  base: Point2D | undefined,
  derived: Point2D | null,
  weight = 0.72,
  maxShift = 180,
): Point2D | undefined => {
  if (!derived) return base;
  if (!base) return { x: Math.round(derived.x), y: Math.round(derived.y) };
  const dx = derived.x - base.x;
  const dy = derived.y - base.y;
  const d = Math.hypot(dx, dy);
  const scale = d > maxShift ? maxShift / d : 1;
  const tx = base.x + dx * scale;
  const ty = base.y + dy * scale;
  return {
    x: clampNorm(Math.round(base.x * (1 - weight) + tx * weight)),
    y: clampNorm(Math.round(base.y * (1 - weight) + ty * weight)),
  };
};

/**
 * Derive anatomically bounded skeletal joint anchors (0..1000 space) from the user's
 * 512x512 layered masks so deploying skeletal anchors fits their painted torso, head,
 * arms, hands, and legs cleanly without tearing or erratic distortions.
 */
export function deriveRefinedJointsFromLabels(
  labels: Uint8Array,
  baseJoints: Record<string, Point2D>,
  size = LABEL_SIZE,
): Record<string, Point2D> {
  const out: Record<string, Point2D> = { ...baseJoints };
  if (labels.length < size * size) return out;

  const numLayers = PERSON_LAYER_IDS.length;
  const counts = new Uint32Array(numLayers);
  const sumX = new Float64Array(numLayers);
  const sumY = new Float64Array(numLayers);
  const minXs = new Int32Array(numLayers).fill(size);
  const maxXs = new Int32Array(numLayers).fill(-1);
  const minYs = new Int32Array(numLayers).fill(size);
  const maxYs = new Int32Array(numLayers).fill(-1);

  for (let y = 0; y < size; y++) {
    const row = y * size;
    for (let x = 0; x < size; x++) {
      const lbl = labels[row + x];
      if (lbl < 1 || lbl > numLayers) continue;
      const li = lbl - 1;
      counts[li]++;
      sumX[li] += x;
      sumY[li] += y;
      if (x < minXs[li]) minXs[li] = x;
      if (x > maxXs[li]) maxXs[li] = x;
      if (y < minYs[li]) minYs[li] = y;
      if (y > maxYs[li]) maxYs[li] = y;
    }
  }

  const topCnt = new Uint32Array(numLayers);
  const topSumX = new Float64Array(numLayers);
  const topSumY = new Float64Array(numLayers);
  const botCnt = new Uint32Array(numLayers);
  const botSumX = new Float64Array(numLayers);
  const botSumY = new Float64Array(numLayers);

  for (let y = 0; y < size; y++) {
    const row = y * size;
    for (let x = 0; x < size; x++) {
      const lbl = labels[row + x];
      if (lbl < 1 || lbl > numLayers) continue;
      const li = lbl - 1;
      if (counts[li] < 18) continue;
      const h = Math.max(1, maxYs[li] - minYs[li]);
      const t = (y - minYs[li]) / h;
      if (t <= 0.25) {
        topCnt[li]++; topSumX[li] += x; topSumY[li] += y;
      }
      if (t >= 0.75) {
        botCnt[li]++; botSumX[li] += x; botSumY[li] += y;
      }
    }
  }

  const toNorm = (px: number) => (px / size) * 1000;
  const stats = new Map<PersonLayerId, LayerRegionStats>();
  for (let li = 0; li < numLayers; li++) {
    if (counts[li] < 18) continue;
    const id = PERSON_LAYER_IDS[li];
    const cx = toNorm(sumX[li] / counts[li]);
    const cy = toNorm(sumY[li] / counts[li]);
    stats.set(id, {
      count: counts[li],
      cx,
      cy,
      minX: toNorm(minXs[li]),
      maxX: toNorm(maxXs[li]),
      minY: toNorm(minYs[li]),
      maxY: toNorm(maxYs[li]),
      topX: topCnt[li] ? toNorm(topSumX[li] / topCnt[li]) : cx,
      topY: topCnt[li] ? toNorm(topSumY[li] / topCnt[li]) : toNorm(minYs[li]),
      botX: botCnt[li] ? toNorm(botSumX[li] / botCnt[li]) : cx,
      botY: botCnt[li] ? toNorm(botSumY[li] / botCnt[li]) : toNorm(maxYs[li]),
    });
  }

  const torso = stats.get('torso');
  const head = stats.get('head');

  if (torso) {
    const torsoH = Math.max(40, torso.maxY - torso.minY);
    const chestCand = { x: torso.cx, y: torso.minY + torsoH * 0.34 };
    const pelvisCand = { x: torso.botX, y: torso.minY + torsoH * 0.85 };
    const c = blendPoint(out.chest, chestCand, 0.75, 160);
    const p = blendPoint(out.pelvis, pelvisCand, 0.75, 180);
    if (c) out.chest = c;
    if (p) out.pelvis = p;
  }

  if (head) {
    const hCenter = blendPoint(out.headCenter, { x: head.cx, y: head.cy }, 0.7, 140);
    if (hCenter) out.headCenter = hCenter;
    const neckCand = torso
      ? { x: (head.botX + torso.topX) * 0.5, y: Math.min(torso.topY + 12, head.botY + 8) }
      : { x: head.botX, y: head.botY + 10 };
    const n = blendPoint(out.neck, neckCand, 0.68, 120);
    if (n) out.neck = n;
  }

  const chestX = out.chest?.x ?? 500;
  const refineArmSide = (side: 'left' | 'right') => {
    const up = stats.get(`${side}UpperArm`);
    const fore = stats.get(`${side}Forearm`);
    const hand = stats.get(`${side}Hand`);
    if (!up && !fore && !hand) return;

    const sKey = `${side}Shoulder`;
    const eKey = `${side}Elbow`;
    const wKey = `${side}Wrist`;
    const pKey = `${side}Palm`;

    const isViewerLeft = (up?.cx ?? fore?.cx ?? hand?.cx ?? out[sKey]?.x ?? chestX) <= chestX;
    // Shoulder: proximal inner top of upperArm kept cleanly outside torso midline (avoids chest pulling)
    if (up) {
      const innerMargin = Math.max(16, (up.maxX - up.minX) * 0.22);
      const candShoulderX = isViewerLeft
        ? Math.min(chestX - 24, up.maxX - innerMargin)
        : Math.max(chestX + 24, up.minX + innerMargin);
      const candShoulderY = up.minY + Math.max(10, (up.maxY - up.minY) * 0.14);
      const nextS = blendPoint(out[sKey], { x: candShoulderX, y: candShoulderY }, 0.7, 140);
      if (nextS) {
        nextS.x = isViewerLeft
          ? Math.min(chestX - 24, nextS.x)
          : Math.max(chestX + 24, nextS.x);
        out[sKey] = nextS;
      }
    }

    // Elbow: junction between distal upperArm and proximal forearm
    if (up && fore) {
      const upDistal = {
        x: Math.hypot(up.topX - (out[sKey]?.x ?? chestX), up.topY - (out[sKey]?.y ?? up.cy)) >=
          Math.hypot(up.botX - (out[sKey]?.x ?? chestX), up.botY - (out[sKey]?.y ?? up.cy))
          ? up.topX : up.botX,
        y: Math.hypot(up.topX - (out[sKey]?.x ?? chestX), up.topY - (out[sKey]?.y ?? up.cy)) >=
          Math.hypot(up.botX - (out[sKey]?.x ?? chestX), up.botY - (out[sKey]?.y ?? up.cy))
          ? up.topY : up.botY,
      };
      const elbowCand = {
        x: (upDistal.x + fore.topX) * 0.5,
        y: (upDistal.y + fore.topY) * 0.5,
      };
      const nextE = blendPoint(out[eKey], elbowCand, 0.75, 160);
      if (nextE) out[eKey] = nextE;
    } else if (up) {
      const nextE = blendPoint(out[eKey], { x: up.botX, y: up.botY }, 0.65, 150);
      if (nextE) out[eKey] = nextE;
    } else if (fore) {
      const nextE = blendPoint(out[eKey], { x: fore.topX, y: fore.topY }, 0.65, 150);
      if (nextE) out[eKey] = nextE;
    }

    // Enforce minimum upper arm span (>= 42 units) from shoulder to prevent collapsed bone distortion
    if (out[sKey] && out[eKey]) {
      const dx = out[eKey].x - out[sKey].x;
      const dy = out[eKey].y - out[sKey].y;
      const len = Math.hypot(dx, dy);
      if (len < 42) {
        const ux = len > 1e-3 ? dx / len : (isViewerLeft ? -0.35 : 0.35);
        const uy = len > 1e-3 ? dy / len : 0.94;
        out[eKey] = {
          x: clampNorm(Math.round(out[sKey].x + ux * 42)),
          y: clampNorm(Math.round(out[sKey].y + uy * 42)),
        };
      }
    }

    // Wrist: junction between distal forearm and proximal hand
    if (fore && hand) {
      const wristCand = {
        x: (fore.botX + hand.topX) * 0.5,
        y: (fore.botY + hand.topY) * 0.5,
      };
      const nextW = blendPoint(out[wKey], wristCand, 0.78, 170);
      if (nextW) out[wKey] = nextW;
    } else if (fore) {
      const nextW = blendPoint(out[wKey], { x: fore.botX, y: fore.botY }, 0.68, 150);
      if (nextW) out[wKey] = nextW;
    } else if (hand) {
      const nextW = blendPoint(out[wKey], { x: hand.topX, y: hand.topY }, 0.68, 150);
      if (nextW) out[wKey] = nextW;
    }

    // Enforce minimum forearm span (>= 36 units) from elbow to avoid degenerate IK flips
    if (out[eKey] && out[wKey]) {
      const dx = out[wKey].x - out[eKey].x;
      const dy = out[wKey].y - out[eKey].y;
      const len = Math.hypot(dx, dy);
      if (len < 36) {
        const ux = len > 1e-3 ? dx / len : (isViewerLeft ? 0.12 : -0.12);
        const uy = len > 1e-3 ? dy / len : 0.99;
        out[wKey] = {
          x: clampNorm(Math.round(out[eKey].x + ux * 36)),
          y: clampNorm(Math.round(out[eKey].y + uy * 36)),
        };
      }
    }

    // Palm centroid from hand mask
    if (hand) {
      const nextP = blendPoint(out[pKey], { x: hand.cx, y: hand.cy }, 0.8, 140);
      if (nextP) out[pKey] = nextP;
    } else if (out[wKey] && out[eKey]) {
      const dx = out[wKey].x - out[eKey].x;
      const dy = out[wKey].y - out[eKey].y;
      const len = Math.max(1, Math.hypot(dx, dy));
      out[pKey] = {
        x: clampNorm(Math.round(out[wKey].x + (dx / len) * 32)),
        y: clampNorm(Math.round(out[wKey].y + (dy / len) * 32)),
      };
    }
  };

  refineArmSide('left');
  refineArmSide('right');

  const refineLegSide = (side: 'left' | 'right') => {
    const leg = stats.get(`${side}Leg`);
    if (!leg) return;
    const h = Math.max(40, leg.maxY - leg.minY);
    const hip = blendPoint(out[`${side}Hip`], { x: leg.topX, y: leg.minY + h * 0.1 }, 0.72, 160);
    const knee = blendPoint(out[`${side}Knee`], { x: leg.cx, y: leg.minY + h * 0.52 }, 0.72, 160);
    const ankle = blendPoint(out[`${side}Ankle`], { x: leg.botX, y: leg.minY + h * 0.92 }, 0.72, 160);
    if (hip) out[`${side}Hip`] = hip;
    if (knee) out[`${side}Knee`] = knee;
    if (ankle) out[`${side}Ankle`] = ankle;
  };
  refineLegSide('left');
  refineLegSide('right');

  return out;
}

