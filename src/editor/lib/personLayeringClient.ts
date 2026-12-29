// Client-side worker bridge & label-map hydration helpers for person layering.
// Coordinates off-thread SLIC superpixels, 12-layer PNG encoding, coverage
// stats, background diffusion fill, and hair matte export refinement, with a
// safe main-thread fallback if Web Workers / OffscreenCanvas are absent.
import type { PersonLayerId, PersonLayerPackage } from '../../core/types';
import {
  LABEL_SIZE,
  type SuperpixelMap,
  buildRefinedLayerAlphasFromLabels,
  computeLabelStats,
  computePersonMaskFromLabels,
  computeSlicSuperpixels,
  labelToLayerId,
  layerIdToLabel,
} from './personLayerLabels';
import {
  LAYER_MASK_SIZE,
  PERSON_LAYER_IDS,
  makeBackgroundFill,
  maskDataUrl,
} from './personLayering';
import type { LayerWorkerRequest, LayerWorkerResponse } from './personLayering.worker';

export interface BakeWorkerResult {
  masks: Record<PersonLayerId, string>;
  coverages: Record<PersonLayerId, number>;
  unassignedRatio: number;
  backgroundFillDataUrl: string;
}

let workerInst: Worker | null = null;
let nextReqId = 1;
const pendingReqs = new Map<
  number,
  { resolve: (val: LayerWorkerResponse) => void; reject: (err: Error) => void }
>();

function getLayerWorker(): Worker | null {
  if (typeof Worker === 'undefined' || typeof OffscreenCanvas === 'undefined') {
    return null;
  }
  if (!workerInst) {
    try {
      workerInst = new Worker(
        new URL('./personLayering.worker.ts', import.meta.url),
        { type: 'module' },
      );
      workerInst.onmessage = (ev: MessageEvent<LayerWorkerResponse>) => {
        const msg = ev.data;
        const entry = pendingReqs.get(msg.reqId);
        if (!entry) return;
        pendingReqs.delete(msg.reqId);
        if (msg.type === 'error') {
          entry.reject(new Error(msg.message));
        } else {
          entry.resolve(msg);
        }
      };
      workerInst.onerror = (err) => {
        for (const [, p] of pendingReqs) {
          p.reject(new Error(err.message || 'Layering worker error'));
        }
        pendingReqs.clear();
        workerInst?.terminate();
        workerInst = null;
      };
    } catch {
      workerInst = null;
    }
  }
  return workerInst;
}

function postToWorker(
  req: LayerWorkerRequest,
  transfer: Transferable[] = [],
): Promise<LayerWorkerResponse> {
  const w = getLayerWorker();
  if (!w) return Promise.reject(new Error('Worker unavailable'));
  return new Promise<LayerWorkerResponse>((resolve, reject) => {
    pendingReqs.set(req.reqId, { resolve, reject });
    try {
      w.postMessage(req, transfer);
    } catch (err) {
      pendingReqs.delete(req.reqId);
      reject(err instanceof Error ? err : new Error(String(err)));
    }
  });
}

export async function computeSuperpixelsAsync(
  srcRgba: Uint8ClampedArray,
  width = LABEL_SIZE,
  height = LABEL_SIZE,
  targetCount = 1200,
): Promise<SuperpixelMap> {
  const reqId = nextReqId++;
  const copy = new Uint8ClampedArray(srcRgba);
  try {
    const res = await postToWorker(
      {
        type: 'superpixels',
        reqId,
        width,
        height,
        rgba: copy.buffer,
        targetCount,
      },
      [copy.buffer],
    );
    if (res.type === 'superpixels-done') {
      return {
        width: res.width,
        height: res.height,
        count: res.count,
        spIds: new Uint16Array(res.spIds),
        spPixelOffset: new Uint32Array(res.spPixelOffset),
        spPixelLength: new Uint32Array(res.spPixelLength),
        spPixels: new Uint32Array(res.spPixels),
        spBboxes: new Uint16Array(res.spBboxes),
      };
    }
  } catch {
    // Fallback to synchronous SLIC if Worker fails (e.g. restricted sandbox)
  }
  return computeSlicSuperpixels(srcRgba, width, height, targetCount);
}

function downsampleBinaryOrAlpha(
  alpha: Uint8Array,
  srcW: number,
  srcH: number,
  outSize: number,
): Uint8Array {
  if (srcW === outSize && srcH === outSize) return alpha;
  const c = document.createElement('canvas');
  c.width = srcW; c.height = srcH;
  const ctx = c.getContext('2d')!;
  const img = ctx.createImageData(srcW, srcH);
  for (let i = 0; i < srcW * srcH; i++) img.data[i * 4 + 3] = alpha[i];
  ctx.putImageData(img, 0, 0);
  const out = document.createElement('canvas');
  out.width = outSize; out.height = outSize;
  const octx = out.getContext('2d')!;
  octx.drawImage(c, 0, 0, outSize, outSize);
  const data = octx.getImageData(0, 0, outSize, outSize).data;
  const buf = new Uint8Array(outSize * outSize);
  for (let i = 0; i < outSize * outSize; i++) buf[i] = data[i * 4 + 3];
  return buf;
}

export async function bakeLabelsAsync(
  labels: Uint8Array,
  squareCanvas: HTMLCanvasElement,
  srcRgba: Uint8ClampedArray,
  mode: 'bake' | 'export-matte',
  maskSize = LAYER_MASK_SIZE,
): Promise<BakeWorkerResult> {
  const width = LABEL_SIZE;
  const height = LABEL_SIZE;
  const reqId = nextReqId++;
  const lblCopy = labels.slice();
  const rgbaCopy = new Uint8ClampedArray(srcRgba);

  try {
    const res = await postToWorker(
      {
        type: mode,
        reqId,
        width,
        height,
        labels: lblCopy.buffer,
        srcRgba: rgbaCopy.buffer,
        maskSize,
      },
      [lblCopy.buffer, rgbaCopy.buffer],
    );
    if (res.type === 'bake-done') {
      return {
        masks: res.masks,
        coverages: res.coverages,
        unassignedRatio: res.unassignedRatio,
        backgroundFillDataUrl: res.backgroundFillDataUrl,
      };
    }
  } catch {
    // Fallback to main thread encoding below
  }

  const total = width * height;
  const stats = computeLabelStats(labels);
  const coverages = {} as Record<PersonLayerId, number>;
  for (let i = 0; i < PERSON_LAYER_IDS.length; i++) {
    coverages[PERSON_LAYER_IDS[i]] = stats.counts[i] / total;
  }

  let alphas: Map<PersonLayerId, Uint8Array>;
  if (mode === 'export-matte') {
    alphas = buildRefinedLayerAlphasFromLabels(labels, srcRgba, width, height);
    const bgAlpha = alphas.get('background')!;
    const hairAlpha = alphas.get('hair')!;
    for (let i = 0; i < total; i++) {
      if (hairAlpha[i] > 0 && hairAlpha[i] < 255 && (labels[i] === 1 || labels[i] === 12)) {
        bgAlpha[i] = Math.max(bgAlpha[i], 255 - hairAlpha[i]);
      }
    }
  } else {
    alphas = new Map<PersonLayerId, Uint8Array>();
    for (const id of PERSON_LAYER_IDS) alphas.set(id, new Uint8Array(total));
    for (let i = 0; i < total; i++) {
      const id = labelToLayerId(labels[i]);
      if (id) alphas.get(id)![i] = 255;
    }
  }

  const masks = {} as Record<PersonLayerId, string>;
  for (const id of PERSON_LAYER_IDS) {
    const sized = downsampleBinaryOrAlpha(alphas.get(id)!, width, height, maskSize);
    masks[id] = maskDataUrl(sized, maskSize);
  }
  const personFull = computePersonMaskFromLabels(labels);
  const personSmall = downsampleBinaryOrAlpha(personFull, width, height, maskSize);
  const backgroundFillDataUrl = makeBackgroundFill(squareCanvas, personSmall, maskSize);

  return {
    masks,
    coverages,
    unassignedRatio: stats.unassigned / total,
    backgroundFillDataUrl,
  };
}

function loadImgSrc(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = src;
  });
}

/** Decode any existing PersonLayerPackage's 12 maskDataUrls into a mutually-exclusive 512x512 label map. */
export async function decodePackageToLabelMap(
  pkg: PersonLayerPackage,
  size = LABEL_SIZE,
): Promise<Uint8Array> {
  const labels = new Uint8Array(size * size);
  const c = document.createElement('canvas');
  c.width = size; c.height = size;
  const ctx = c.getContext('2d')!;
  const bestAlpha = new Uint8Array(size * size);

  // Iterate layers in back-to-front order; strongest alpha wins cleanly
  const ordered = [...pkg.layers].sort((a, b) => a.order - b.order);
  for (const layer of ordered) {
    if (!layer.maskDataUrl) continue;
    const lbl = layerIdToLabel(layer.id);
    try {
      const img = await loadImgSrc(layer.maskDataUrl);
      ctx.clearRect(0, 0, size, size);
      ctx.drawImage(img, 0, 0, size, size);
      const data = ctx.getImageData(0, 0, size, size).data;
      for (let i = 0; i < size * size; i++) {
        const a = data[i * 4 + 3];
        if (a >= 96 && a >= bestAlpha[i]) {
          bestAlpha[i] = a;
          labels[i] = lbl;
        }
      }
    } catch {
      // ignore corrupted mask URL
    }
  }
  return labels;
}
