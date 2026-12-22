// Lazy-loaded browser-side Depth Anything V2 Small inference via @huggingface/transformers.
//
// Runs strictly ONCE when the user clicks "Depth Anything 深度增强" (never loaded on
// initial page boot, never run per-frame — zero impact on lip-sync performance).
// Auto-selects WebGPU (fp16) when available and gracefully falls back to WASM (q8).
// Outputs a compact 256×256 grayscale PNG data URL (255 = closest, 0 = farthest).

import { DEPTH_MAP_RES } from '../../player/lib/renderer/depthMap';

export interface DepthAnythingResult {
  depthMapDataUrl: string;
  backend: 'webgpu' | 'wasm';
  elapsedMs: number;
  summary: string;
}

type DepthPipelineFn = (
  input: string | HTMLCanvasElement
) => Promise<{
  depth?: {
    data: Uint8Array | Uint8ClampedArray | Float32Array;
    width: number;
    height: number;
    channels?: number;
  };
  predicted_depth?: {
    data: Float32Array | number[];
    dims: number[];
  };
}>;

const MODEL_ID = 'onnx-community/depth-anything-v2-small';
let _cachedPipeline: DepthPipelineFn | null = null;
let _cachedBackend: 'webgpu' | 'wasm' | null = null;
let _loadingPromise: Promise<{ fn: DepthPipelineFn; backend: 'webgpu' | 'wasm' }> | null = null;

async function hasWebGpuAdapter(): Promise<boolean> {
  try {
    const nav = navigator as Navigator & {
      gpu?: { requestAdapter?: () => Promise<unknown | null> };
    };
    if (!nav.gpu?.requestAdapter) return false;
    const adapter = await nav.gpu.requestAdapter();
    return Boolean(adapter);
  } catch {
    return false;
  }
}

async function getOrCreateDepthPipeline(
  onProgress?: (msg: string) => void
): Promise<{ fn: DepthPipelineFn; backend: 'webgpu' | 'wasm' }> {
  if (_cachedPipeline && _cachedBackend) {
    return { fn: _cachedPipeline, backend: _cachedBackend };
  }
  if (_loadingPromise) {
    return _loadingPromise;
  }

  _loadingPromise = (async () => {
    const transformers = await import('@huggingface/transformers');
    const { pipeline, env } = transformers;
    if (env) {
      env.allowLocalModels = false;
      env.useBrowserCache = true;
    }

    const canGpu = await hasWebGpuAdapter();
    const attempts: Array<{ backend: 'webgpu' | 'wasm'; dtype: 'fp16' | 'q8' }> = canGpu
      ? [
          { backend: 'webgpu', dtype: 'fp16' },
          { backend: 'wasm', dtype: 'q8' },
        ]
      : [{ backend: 'wasm', dtype: 'q8' }];

    let lastErr: unknown = null;
    for (const attempt of attempts) {
      try {
        onProgress?.(
          attempt.backend === 'webgpu'
            ? '正在加载 Depth Anything V2 模型（WebGPU 加速）...'
            : '正在加载 Depth Anything V2 模型（WASM 兼容模式）...'
        );
        const progressCallback = (info: { status?: string; progress?: number }) => {
          if (info?.status === 'progress' && typeof info.progress === 'number') {
            const pct = Math.max(0, Math.min(100, Math.round(info.progress)));
            onProgress?.(
              `下载深度模型中 (${attempt.backend.toUpperCase()}) ${pct}%...`
            );
          } else if (info?.status === 'ready') {
            onProgress?.(`深度模型已就绪 (${attempt.backend.toUpperCase()})，正在分析...`);
          }
        };

        const estimator = await (pipeline as unknown as (
          task: string,
          model: string,
          opts: Record<string, unknown>
        ) => Promise<DepthPipelineFn>)('depth-estimation', MODEL_ID, {
          device: attempt.backend,
          dtype: attempt.dtype,
          progress_callback: progressCallback,
        });

        _cachedPipeline = estimator;
        _cachedBackend = attempt.backend;
        return { fn: estimator, backend: attempt.backend };
      } catch (err) {
        lastErr = err;
      }
    }
    throw lastErr instanceof Error
      ? lastErr
      : new Error('Depth Anything V2 模型加载失败（可能网络受限），请稍后重试');
  })().finally(() => {
    _loadingPromise = null;
  });

  return _loadingPromise;
}

/**
 * Downscale source portrait to a clean inference canvas (max side 518px, matching
 * Depth Anything V2's ViT-14 input sweet spot without wasting memory).
 */
function buildInferenceCanvas(source: HTMLCanvasElement): HTMLCanvasElement {
  const maxSide = 518;
  const sw = source.width;
  const sh = source.height;
  const scale = Math.min(1, maxSide / Math.max(1, Math.max(sw, sh)));
  const tw = Math.max(64, Math.round(sw * scale));
  const th = Math.max(64, Math.round(sh * scale));
  const c = document.createElement('canvas');
  c.width = tw;
  c.height = th;
  const ctx = c.getContext('2d');
  if (ctx) {
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(source, 0, 0, tw, th);
  }
  return c;
}

/**
 * Gentle 3×3 edge-preserving bilateral blur on a grayscale Float32Array [0..1].
 * Eliminates 8-bit quantization stair-stepping while keeping crisp hair/chin/collar edges.
 */
function bilateralSmoothDepth(src: Float32Array, w: number, h: number): Float32Array {
  const out = new Float32Array(w * h);
  const invSigmaR2 = 1 / (2 * 0.08 * 0.08);
  for (let y = 0; y < h; y++) {
    const y0 = Math.max(0, y - 1);
    const y1 = Math.min(h - 1, y + 1);
    for (let x = 0; x < w; x++) {
      const x0 = Math.max(0, x - 1);
      const x1 = Math.min(w - 1, x + 1);
      const center = src[y * w + x];
      let sum = 0;
      let wSum = 0;
      for (let ny = y0; ny <= y1; ny++) {
        const row = ny * w;
        for (let nx = x0; nx <= x1; nx++) {
          const val = src[row + nx];
          const diff = val - center;
          const spatial = nx === x && ny === y ? 1.5 : nx === x || ny === y ? 1.0 : 0.7;
          const weight = spatial * Math.exp(-(diff * diff) * invSigmaR2);
          sum += val * weight;
          wSum += weight;
        }
      }
      out[y * w + x] = wSum > 0 ? sum / wSum : center;
    }
  }
  return out;
}

/**
 * Run Depth Anything V2 Small entirely in the browser on the portrait canvas.
 * Returns a normalized, edge-smoothed 256×256 PNG grayscale data URL.
 */
export async function estimatePortraitDepthWithDepthAnything(
  sourceCanvas: HTMLCanvasElement,
  onProgress?: (msg: string) => void
): Promise<DepthAnythingResult> {
  const t0 = performance.now();
  const { fn, backend } = await getOrCreateDepthPipeline(onProgress);

  onProgress?.('正在推理单目 3D 深度图...');
  const inferCanvas = buildInferenceCanvas(sourceCanvas);
  // Passing a JPEG/PNG data URL works reliably across all @huggingface/transformers RawImage backends.
  const inputUrl = inferCanvas.toDataURL('image/jpeg', 0.92);
  const output = await fn(inputUrl);

  let rawVals: Float32Array;
  let rw = 0;
  let rh = 0;

  if (output.predicted_depth && output.predicted_depth.dims?.length >= 2) {
    const dims = output.predicted_depth.dims;
    rh = dims[dims.length - 2];
    rw = dims[dims.length - 1];
    const d = output.predicted_depth.data;
    rawVals = new Float32Array(rw * rh);
    for (let i = 0; i < rw * rh; i++) {
      rawVals[i] = Number(d[i] ?? 0);
    }
  } else if (output.depth && output.depth.width > 0 && output.depth.height > 0) {
    rw = output.depth.width;
    rh = output.depth.height;
    const ch = output.depth.channels ?? Math.max(1, Math.round(output.depth.data.length / (rw * rh)));
    rawVals = new Float32Array(rw * rh);
    for (let i = 0; i < rw * rh; i++) {
      rawVals[i] = Number(output.depth.data[i * ch] ?? 0);
    }
  } else {
    throw new Error('深度模型未返回有效深度张量，请重试');
  }

  // Resample raw predicted depth to DEPTH_MAP_RES × DEPTH_MAP_RES with bilinear sampling.
  const size = DEPTH_MAP_RES;
  const resampled = new Float32Array(size * size);
  const sortedSample: number[] = [];
  for (let y = 0; y < size; y++) {
    const sy = ((y + 0.5) / size) * rh - 0.5;
    const cy = Math.max(0, Math.min(rh - 1, sy));
    const y0 = cy | 0;
    const y1 = Math.min(rh - 1, y0 + 1);
    const fy = cy - y0;
    for (let x = 0; x < size; x++) {
      const sx = ((x + 0.5) / size) * rw - 0.5;
      const cx = Math.max(0, Math.min(rw - 1, sx));
      const x0 = cx | 0;
      const x1 = Math.min(rw - 1, x0 + 1);
      const fx = cx - x0;

      const v00 = rawVals[y0 * rw + x0];
      const v10 = rawVals[y0 * rw + x1];
      const v01 = rawVals[y1 * rw + x0];
      const v11 = rawVals[y1 * rw + x1];
      const val = (v00 + (v10 - v00) * fx) * (1 - fy) + (v01 + (v11 - v01) * fx) * fy;
      const idx = y * size + x;
      resampled[idx] = val;
      if ((x & 3) === 0 && (y & 3) === 0) {
        sortedSample.push(val);
      }
    }
  }

  // Robust percentile normalization (p2..p98) keeps full contrast across hair/face/neck.
  sortedSample.sort((a, b) => a - b);
  const lo = sortedSample[Math.floor(sortedSample.length * 0.02)] ?? 0;
  const hi = sortedSample[Math.floor(sortedSample.length * 0.98)] ?? 1;
  const span = Math.max(1e-5, hi - lo);
  for (let i = 0; i < resampled.length; i++) {
    resampled[i] = Math.max(0, Math.min(1, (resampled[i] - lo) / span));
  }

  const smoothed = bilateralSmoothDepth(resampled, size, size);

  const outCanvas = document.createElement('canvas');
  outCanvas.width = size;
  outCanvas.height = size;
  const oCtx = outCanvas.getContext('2d');
  if (!oCtx) {
    throw new Error('无法创建深度图画布');
  }
  const imgData = oCtx.createImageData(size, size);
  const od = imgData.data;
  for (let i = 0; i < size * size; i++) {
    const g = Math.max(0, Math.min(255, Math.round(smoothed[i] * 255)));
    const p = i * 4;
    od[p] = g;
    od[p + 1] = g;
    od[p + 2] = g;
    od[p + 3] = 255;
  }
  oCtx.putImageData(imgData, 0, 0);

  const elapsedMs = Math.round(performance.now() - t0);
  const elapsedSec = (elapsedMs / 1000).toFixed(1);
  return {
    depthMapDataUrl: outCanvas.toDataURL('image/png'),
    backend,
    elapsedMs,
    summary: `Depth Anything V2 深度图已生成（${backend.toUpperCase()} · ${elapsedSec}s，已增强头发层次与颈部景深，不影响口型同步）`,
  };
}
