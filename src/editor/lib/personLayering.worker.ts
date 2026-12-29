// Off-thread Web Worker for heavy person layering tasks:
//   1. 'superpixels': computes ~1200 compact SLIC edge-hugging regions on 512x512 RGBA.
//   2. 'bake': computes coverage stats, encodes 12 PNG maskDataUrls via OffscreenCanvas,
//      and synthesizes the occluded background fill plate (BFS diffusion).
//   3. 'export-matte': applies hair-edge alpha matte refinement (reusing maskEdgeRefine
//      and color-line projection) before final PNG encoding & background fill.
import type { PersonLayerId } from '../../core/types';
import {
  LABEL_SIZE,
  buildRefinedLayerAlphasFromLabels,
  computeLabelStats,
  computePersonMaskFromLabels,
  computeSlicSuperpixels,
  labelToLayerId,
} from './personLayerLabels';
import { PERSON_LAYER_IDS } from './personLayering';

export type LayerWorkerRequest =
  | {
      type: 'superpixels';
      reqId: number;
      width: number;
      height: number;
      rgba: ArrayBuffer;
      targetCount?: number;
    }
  | {
      type: 'bake' | 'export-matte';
      reqId: number;
      width: number;
      height: number;
      labels: ArrayBuffer;
      srcRgba: ArrayBuffer;
      maskSize?: number;
    };

export type LayerWorkerResponse =
  | {
      type: 'superpixels-done';
      reqId: number;
      width: number;
      height: number;
      count: number;
      spIds: ArrayBuffer;
      spPixelOffset: ArrayBuffer;
      spPixelLength: ArrayBuffer;
      spPixels: ArrayBuffer;
      spBboxes: ArrayBuffer;
    }
  | {
      type: 'bake-done';
      reqId: number;
      mode: 'bake' | 'export-matte';
      masks: Record<PersonLayerId, string>;
      coverages: Record<PersonLayerId, number>;
      unassignedRatio: number;
      backgroundFillDataUrl: string;
    }
  | {
      type: 'error';
      reqId: number;
      message: string;
    };

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error ?? new Error('Blob read failed'));
    reader.readAsDataURL(blob);
  });
}

async function encodeAlphaPngOffscreen(
  alpha: Uint8Array,
  srcW: number,
  srcH: number,
  outSize: number,
): Promise<string> {
  const srcCanvas = new OffscreenCanvas(srcW, srcH);
  const sCtx = srcCanvas.getContext('2d')!;
  const img = sCtx.createImageData(srcW, srcH);
  const d = img.data;
  for (let i = 0; i < srcW * srcH; i++) {
    const p = i * 4;
    d[p] = 255;
    d[p + 1] = 255;
    d[p + 2] = 255;
    d[p + 3] = alpha[i];
  }
  sCtx.putImageData(img, 0, 0);

  if (outSize === srcW && outSize === srcH) {
    const blob = await srcCanvas.convertToBlob({ type: 'image/png' });
    return blobToDataUrl(blob);
  }
  const outCanvas = new OffscreenCanvas(outSize, outSize);
  const oCtx = outCanvas.getContext('2d')!;
  oCtx.drawImage(srcCanvas, 0, 0, outSize, outSize);
  const blob = await outCanvas.convertToBlob({ type: 'image/png' });
  return blobToDataUrl(blob);
}

/** Offscreen person-removed background fill via border-seeded BFS diffusion. */
async function buildBackgroundFillOffscreen(
  srcRgba: Uint8ClampedArray,
  personMask: Uint8Array,
  width: number,
  height: number,
): Promise<string> {
  const fillSize = 256;
  const srcCanvas = new OffscreenCanvas(width, height);
  const sCtx = srcCanvas.getContext('2d')!;
  const srcImg = sCtx.createImageData(width, height);
  srcImg.data.set(srcRgba);
  sCtx.putImageData(srcImg, 0, 0);

  const small = new OffscreenCanvas(fillSize, fillSize);
  const smCtx = small.getContext('2d')!;
  smCtx.drawImage(srcCanvas, 0, 0, fillSize, fillSize);
  const img = smCtx.getImageData(0, 0, fillSize, fillSize);

  const holeMask = new Uint8Array(fillSize * fillSize);
  for (let y = 0; y < fillSize; y++) {
    const sy = Math.min(height - 1, Math.floor((y * height) / fillSize));
    for (let x = 0; x < fillSize; x++) {
      const sx = Math.min(width - 1, Math.floor((x * width) / fillSize));
      if (!personMask[sy * width + sx]) continue;
      for (let dy = -2; dy <= 2; dy++) {
        const ny = y + dy;
        if (ny < 0 || ny >= fillSize) continue;
        for (let dx = -2; dx <= 2; dx++) {
          const nx = x + dx;
          if (nx >= 0 && nx < fillSize) holeMask[ny * fillSize + nx] = 1;
        }
      }
    }
  }

  const known = new Uint8Array(fillSize * fillSize);
  const queue: number[] = [];
  const seed = (i: number) => {
    if (!holeMask[i] && !known[i]) {
      known[i] = 1;
      queue.push(i);
    }
  };
  for (let x = 0; x < fillSize; x++) {
    seed(x);
    seed((fillSize - 1) * fillSize + x);
  }
  for (let y = 0; y < fillSize; y++) {
    seed(y * fillSize);
    seed(y * fillSize + fillSize - 1);
  }

  for (let head = 0; head < queue.length; head++) {
    const i = queue[head], x = i % fillSize, y = (i / fillSize) | 0;
    const nb = [
      x > 0 ? i - 1 : -1,
      x < fillSize - 1 ? i + 1 : -1,
      y > 0 ? i - fillSize : -1,
      y < fillSize - 1 ? i + fillSize : -1,
    ];
    for (const n of nb) {
      if (n < 0 || known[n] || holeMask[n]) continue;
      known[n] = 1;
      queue.push(n);
    }
  }
  for (let head = 0; head < queue.length; head++) {
    const i = queue[head], x = i % fillSize, y = (i / fillSize) | 0;
    const nb = [
      x > 0 ? i - 1 : -1,
      x < fillSize - 1 ? i + 1 : -1,
      y > 0 ? i - fillSize : -1,
      y < fillSize - 1 ? i + fillSize : -1,
    ];
    for (const n of nb) {
      if (n < 0 || known[n]) continue;
      known[n] = 1;
      img.data[n * 4] = img.data[i * 4];
      img.data[n * 4 + 1] = img.data[i * 4 + 1];
      img.data[n * 4 + 2] = img.data[i * 4 + 2];
      img.data[n * 4 + 3] = 255;
      queue.push(n);
    }
  }
  smCtx.putImageData(img, 0, 0);

  // Punch person out of sharp 512px plate and overlay on smooth diffusion fill
  const holeFull = new OffscreenCanvas(width, height);
  const hfCtx = holeFull.getContext('2d')!;
  const hfImg = hfCtx.createImageData(width, height);
  for (let i = 0; i < width * height; i++) {
    hfImg.data[i * 4 + 3] = personMask[i];
  }
  hfCtx.putImageData(hfImg, 0, 0);
  sCtx.globalCompositeOperation = 'destination-out';
  sCtx.drawImage(holeFull, 0, 0);

  const out = new OffscreenCanvas(width, height);
  const oCtx = out.getContext('2d')!;
  oCtx.drawImage(small, 0, 0, width, height);
  oCtx.drawImage(srcCanvas, 0, 0);
  const blob = await out.convertToBlob({ type: 'image/jpeg', quality: 0.85 });
  return blobToDataUrl(blob);
}

self.onmessage = async (ev: MessageEvent<LayerWorkerRequest>) => {
  const msg = ev.data;
  try {
    if (msg.type === 'superpixels') {
      const rgba = new Uint8ClampedArray(msg.rgba);
      const sp = computeSlicSuperpixels(
        rgba,
        msg.width,
        msg.height,
        msg.targetCount ?? 1200,
      );
      const reply: Extract<LayerWorkerResponse, { type: 'superpixels-done' }> = {
        type: 'superpixels-done',
        reqId: msg.reqId,
        width: sp.width,
        height: sp.height,
        count: sp.count,
        spIds: sp.spIds.buffer as ArrayBuffer,
        spPixelOffset: sp.spPixelOffset.buffer as ArrayBuffer,
        spPixelLength: sp.spPixelLength.buffer as ArrayBuffer,
        spPixels: sp.spPixels.buffer as ArrayBuffer,
        spBboxes: sp.spBboxes.buffer as ArrayBuffer,
      };
      (self as unknown as Worker).postMessage(reply, [
        reply.spIds,
        reply.spPixelOffset,
        reply.spPixelLength,
        reply.spPixels,
        reply.spBboxes,
      ]);
      return;
    }

    const width = msg.width || LABEL_SIZE;
    const height = msg.height || LABEL_SIZE;
    const labels = new Uint8Array(msg.labels);
    const srcRgba = new Uint8ClampedArray(msg.srcRgba);
    const total = width * height;
    const outMaskSize = msg.maskSize ?? 256;

    const stats = computeLabelStats(labels);
    const coverages = {} as Record<PersonLayerId, number>;
    for (let i = 0; i < PERSON_LAYER_IDS.length; i++) {
      coverages[PERSON_LAYER_IDS[i]] = stats.counts[i] / total;
    }

    let alphas: Map<PersonLayerId, Uint8Array>;
    if (msg.type === 'export-matte') {
      alphas = buildRefinedLayerAlphasFromLabels(labels, srcRgba, width, height);
      // Keep background alpha continuous behind matte-softened hair fringe so no transparent gap appears
      const bgAlpha = alphas.get('background')!;
      const hairAlpha = alphas.get('hair')!;
      for (let i = 0; i < total; i++) {
        if (hairAlpha[i] > 0 && hairAlpha[i] < 255 && bgAlpha[i] < 255 - hairAlpha[i]) {
          // Only reinforce border pixels whose neighborhood belonged to background/hair
          if (labels[i] === 1 || labels[i] === 12) {
            bgAlpha[i] = Math.max(bgAlpha[i], 255 - hairAlpha[i]);
          }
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
      masks[id] = await encodeAlphaPngOffscreen(alphas.get(id)!, width, height, outMaskSize);
    }
    const personMask = computePersonMaskFromLabels(labels);
    const backgroundFillDataUrl = await buildBackgroundFillOffscreen(
      srcRgba,
      personMask,
      width,
      height,
    );

    const reply: LayerWorkerResponse = {
      type: 'bake-done',
      reqId: msg.reqId,
      mode: msg.type,
      masks,
      coverages,
      unassignedRatio: stats.unassigned / total,
      backgroundFillDataUrl,
    };
    (self as unknown as Worker).postMessage(reply);
  } catch (err) {
    const reply: LayerWorkerResponse = {
      type: 'error',
      reqId: msg.reqId,
      message: err instanceof Error ? err.message : String(err),
    };
    (self as unknown as Worker).postMessage(reply);
  }
};
