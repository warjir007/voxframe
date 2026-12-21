// High-speed WebAssembly luminance Unsharp Mask (USM) + local contrast preprocessor
// for static HD eye/head ROI slices prior to MediaPipe 478-point landmark inference
// and sub-pixel eyeball limbus segmentation.

export interface WasmEnhanceOptions {
  /** Unsharp mask strength (0..1.5, default 0.48). */
  sharpAmount?: number;
  /** Local contrast gain around wide neighborhood luma (0.8..1.6, default 1.14). */
  localContrast?: number;
  /** Micro-noise coring threshold in luma units 0..255 (default 2). */
  noiseThreshold?: number;
}

type WasmEnhanceFn = (
  pixelCount: number,
  width: number,
  height: number,
  sharpQ8: number,
  contrastQ8: number,
  noiseThresh: number
) => void;

interface WasmKernel {
  memory: WebAssembly.Memory;
  enhance: WasmEnhanceFn;
}

// Compact WASM binary builder helpers (MVP spec)
const OP = {
  block: 0x02,
  loop: 0x03,
  if_: 0x04,
  else_: 0x05,
  end: 0x0b,
  br: 0x0c,
  br_if: 0x0d,
  local_get: 0x20,
  local_set: 0x21,
  local_tee: 0x22,
  i32_load8_u: 0x2d,
  i32_store8: 0x3a,
  i32_const: 0x41,
  i32_eqz: 0x45,
  i32_eq: 0x46,
  i32_lt_s: 0x48,
  i32_gt_s: 0x4a,
  i32_le_s: 0x4c,
  i32_ge_s: 0x4e,
  i32_add: 0x6a,
  i32_sub: 0x6b,
  i32_mul: 0x6c,
  i32_div_s: 0x6d,
  i32_and: 0x71,
  i32_shl: 0x74,
  i32_shr_s: 0x75,
  i32_shr_u: 0x76,
} as const;

function pushU32Leb(out: number[], value: number): void {
  let v = value >>> 0;
  do {
    let b = v & 0x7f;
    v >>>= 7;
    if (v !== 0) b |= 0x80;
    out.push(b);
  } while (v !== 0);
}

function pushI32Leb(out: number[], value: number): void {
  let v = value | 0;
  let more = true;
  while (more) {
    let byte = v & 0x7f;
    v >>= 7;
    if ((v === 0 && (byte & 0x40) === 0) || (v === -1 && (byte & 0x40) !== 0)) {
      more = false;
    } else {
      byte |= 0x80;
    }
    out.push(byte);
  }
}

function pushStr(out: number[], str: string): void {
  pushU32Leb(out, str.length);
  for (let i = 0; i < str.length; i++) {
    out.push(str.charCodeAt(i));
  }
}

function section(id: number, payload: number[]): number[] {
  const out = [id];
  pushU32Leb(out, payload.length);
  out.push(...payload);
  return out;
}

/**
 * Assemble the native WebAssembly kernel bytes in memory (~0.1ms once).
 * Function signature: (N, W, H, sharpQ8, contrastQ8, noiseThresh) -> void
 * Linear memory layout:
 *   [0   .. 4*N): RGBA pixels (in/out)
 *   [4*N .. 5*N): L (luma u8)
 *   [5*N .. 6*N): H (horizontal 5-tap Gaussian u8)
 *   [6*N .. 7*N): B (5x5 separable Gaussian u8)
 */
function buildUsmWasmBytes(): Uint8Array {
  // Locals:
  // params: 0=N, 1=W, 2=H, 3=sharpQ8, 4=contrastQ8, 5=noiseThresh
  // vars:   6=i, 7=x, 8=y, 9=idx, 10=off, 11=val, 12=lumPtr, 13=hPtr,
  //         14=bPtr, 15=row, 16=p, 17=yOrig, 18=detail, 19=ySharp, 20=yWide,
  //         21=yNew, 22=scaleQ8, 23=w4, 24=ch
  const c: number[] = [];

  const get = (idx: number) => c.push(OP.local_get, idx);
  const set = (idx: number) => c.push(OP.local_set, idx);
  const tee = (idx: number) => c.push(OP.local_tee, idx);
  const i32 = (v: number) => {
    c.push(OP.i32_const);
    pushI32Leb(c, v);
  };
  const load8 = (offset = 0) => {
    c.push(OP.i32_load8_u, 0x00);
    pushU32Leb(c, offset);
  };
  const store8 = (offset = 0) => {
    c.push(OP.i32_store8, 0x00);
    pushU32Leb(c, offset);
  };
  const clampByteOnStack = (localTmp: number) => {
    tee(localTmp);
    i32(0);
    c.push(OP.i32_lt_s, OP.if_, 0x40);
    i32(0);
    set(localTmp);
    c.push(OP.else_);
    get(localTmp);
    i32(255);
    c.push(OP.i32_gt_s, OP.if_, 0x40);
    i32(255);
    set(localTmp);
    c.push(OP.end, OP.end);
    get(localTmp);
  };

  // lumPtr = N << 2; hPtr = lumPtr + N; bPtr = hPtr + N; w4 = W << 2
  get(0); i32(2); c.push(OP.i32_shl); set(12);
  get(12); get(0); c.push(OP.i32_add); set(13);
  get(13); get(0); c.push(OP.i32_add); set(14);
  get(1); i32(2); c.push(OP.i32_shl); set(23);

  // Pass 1: Compute Y = (77*R + 150*G + 29*B) >> 8 into L[i], H[i], B[i]
  i32(0); set(6);
  c.push(OP.block, 0x40, OP.loop, 0x40);
  get(6); get(0); c.push(OP.i32_ge_s, OP.br_if, 1);
  get(6); i32(2); c.push(OP.i32_shl); set(10); // off = i << 2
  // val = (77*R + 150*G + 29*B) >> 8
  get(10); load8(0); i32(77); c.push(OP.i32_mul);
  get(10); load8(1); i32(150); c.push(OP.i32_mul); c.push(OP.i32_add);
  get(10); load8(2); i32(29); c.push(OP.i32_mul); c.push(OP.i32_add);
  i32(8); c.push(OP.i32_shr_u); set(11);
  // Store into lumPtr, hPtr, bPtr so borders have exact baseline luma
  get(12); get(6); c.push(OP.i32_add); get(11); store8(0);
  get(13); get(6); c.push(OP.i32_add); get(11); store8(0);
  get(14); get(6); c.push(OP.i32_add); get(11); store8(0);
  get(6); i32(1); c.push(OP.i32_add); set(6);
  c.push(OP.br, 0, OP.end, OP.end);

  // Early exit if W < 10 or H < 10
  get(1); i32(10); c.push(OP.i32_lt_s, OP.if_, 0x40, 0x0f /* return */, OP.end);
  get(2); i32(10); c.push(OP.i32_lt_s, OP.if_, 0x40, 0x0f /* return */, OP.end);

  // Pass 2: Horizontal 5-tap Gaussian [1, 4, 6, 4, 1] / 16 -> H
  i32(0); set(8); // y = 0
  c.push(OP.block, 0x40, OP.loop, 0x40);
  get(8); get(2); c.push(OP.i32_ge_s, OP.br_if, 1);
  get(8); get(1); c.push(OP.i32_mul); set(15); // row = y * W
  i32(2); set(7); // x = 2
  c.push(OP.block, 0x40, OP.loop, 0x40);
  get(7); get(1); i32(2); c.push(OP.i32_sub, OP.i32_ge_s, OP.br_if, 1);
  get(15); get(7); c.push(OP.i32_add); set(9); // idx
  get(12); get(9); c.push(OP.i32_add); set(16); // p = lumPtr + idx
  get(13); get(9); c.push(OP.i32_add); // dst = hPtr + idx
  // sum = (L[p-2] + 4*L[p-1] + 6*L[p] + 4*L[p+1] + L[p+2] + 8) >> 4
  get(16); i32(2); c.push(OP.i32_sub); load8(0);
  get(16); i32(1); c.push(OP.i32_sub); load8(0); i32(2); c.push(OP.i32_shl); c.push(OP.i32_add);
  get(16); load8(0); i32(6); c.push(OP.i32_mul); c.push(OP.i32_add);
  get(16); load8(1); i32(2); c.push(OP.i32_shl); c.push(OP.i32_add);
  get(16); load8(2); c.push(OP.i32_add);
  i32(8); c.push(OP.i32_add);
  i32(4); c.push(OP.i32_shr_u);
  store8(0);
  get(7); i32(1); c.push(OP.i32_add); set(7);
  c.push(OP.br, 0, OP.end, OP.end);
  get(8); i32(1); c.push(OP.i32_add); set(8);
  c.push(OP.br, 0, OP.end, OP.end);

  // Pass 3: Vertical 5-tap Gaussian [1, 4, 6, 4, 1] / 16 -> B (for y in 2..H-3, x in 2..W-3)
  i32(2); set(8); // y = 2
  c.push(OP.block, 0x40, OP.loop, 0x40);
  get(8); get(2); i32(2); c.push(OP.i32_sub, OP.i32_ge_s, OP.br_if, 1);
  get(8); get(1); c.push(OP.i32_mul); set(15);
  i32(2); set(7);
  c.push(OP.block, 0x40, OP.loop, 0x40);
  get(7); get(1); i32(2); c.push(OP.i32_sub, OP.i32_ge_s, OP.br_if, 1);
  get(15); get(7); c.push(OP.i32_add); set(9);
  get(13); get(9); c.push(OP.i32_add); set(16); // p = hPtr + idx
  get(14); get(9); c.push(OP.i32_add); // dst = bPtr + idx
  // sum = (H[p-2W] + 4*H[p-W] + 6*H[p] + 4*H[p+W] + H[p+2W] + 8) >> 4
  get(16); get(1); i32(1); c.push(OP.i32_shl, OP.i32_sub); load8(0);
  get(16); get(1); c.push(OP.i32_sub); load8(0); i32(2); c.push(OP.i32_shl); c.push(OP.i32_add);
  get(16); load8(0); i32(6); c.push(OP.i32_mul); c.push(OP.i32_add);
  get(16); get(1); c.push(OP.i32_add); load8(0); i32(2); c.push(OP.i32_shl); c.push(OP.i32_add);
  get(16); get(1); i32(1); c.push(OP.i32_shl, OP.i32_add); load8(0); c.push(OP.i32_add);
  i32(8); c.push(OP.i32_add);
  i32(4); c.push(OP.i32_shr_u);
  store8(0);
  get(7); i32(1); c.push(OP.i32_add); set(7);
  c.push(OP.br, 0, OP.end, OP.end);
  get(8); i32(1); c.push(OP.i32_add); set(8);
  c.push(OP.br, 0, OP.end, OP.end);

  // Pass 4: Luminance USM + Local neighborhood contrast boost in-place on RGBA (y in 4..H-5, x in 4..W-5)
  i32(4); set(8);
  c.push(OP.block, 0x40, OP.loop, 0x40);
  get(8); get(2); i32(4); c.push(OP.i32_sub, OP.i32_ge_s, OP.br_if, 1);
  get(8); get(1); c.push(OP.i32_mul); set(15);
  i32(4); set(7);
  c.push(OP.block, 0x40, OP.loop, 0x40);
  get(7); get(1); i32(4); c.push(OP.i32_sub, OP.i32_ge_s, OP.br_if, 1);
  get(15); get(7); c.push(OP.i32_add); set(9); // idx

  // yOrig = L[idx]
  get(12); get(9); c.push(OP.i32_add); load8(0); set(17);
  // detail = yOrig - B[idx]
  get(17); get(14); get(9); c.push(OP.i32_add); load8(0); c.push(OP.i32_sub); set(18);
  // Coring: if abs(detail) <= noiseThresh -> detail = 0
  get(18); get(5); c.push(OP.i32_le_s, OP.if_, 0x40);
  get(18); i32(0); get(5); c.push(OP.i32_sub, OP.i32_ge_s, OP.if_, 0x40);
  i32(0); set(18);
  c.push(OP.end, OP.end);

  // ySharp = yOrig + ((detail * sharpQ8) >> 8)
  get(17);
  get(18); get(3); c.push(OP.i32_mul); i32(8); c.push(OP.i32_shr_s);
  c.push(OP.i32_add); set(19);

  // yWide = (B[idx-4] + B[idx+4] + B[idx-4W] + B[idx+4W] + 2) >> 2
  get(14); get(9); c.push(OP.i32_add); set(16); // p = bPtr + idx
  get(16); i32(4); c.push(OP.i32_sub); load8(0);
  get(16); load8(4); c.push(OP.i32_add);
  get(16); get(23); c.push(OP.i32_sub); load8(0); c.push(OP.i32_add);
  get(16); get(23); c.push(OP.i32_add); load8(0); c.push(OP.i32_add);
  i32(2); c.push(OP.i32_add); i32(2); c.push(OP.i32_shr_s); set(20);

  // yNew = clamp(yWide + (((ySharp - yWide) * contrastQ8) >> 8), 0, 255)
  get(20);
  get(19); get(20); c.push(OP.i32_sub); get(4); c.push(OP.i32_mul); i32(8); c.push(OP.i32_shr_s);
  c.push(OP.i32_add);
  clampByteOnStack(21);
  set(21);

  get(9); i32(2); c.push(OP.i32_shl); set(10); // off = idx << 2

  // If yOrig >= 8 -> scale channels cleanly by luma ratio; else apply additive luma delta
  get(17); i32(8); c.push(OP.i32_ge_s, OP.if_, 0x40);
  get(21); i32(8); c.push(OP.i32_shl); get(17); c.push(OP.i32_div_s);
  tee(22);
  i32(140); c.push(OP.i32_lt_s, OP.if_, 0x40);
  i32(140); set(22);
  c.push(OP.else_);
  get(22); i32(400); c.push(OP.i32_gt_s, OP.if_, 0x40);
  i32(400); set(22);
  c.push(OP.end, OP.end);

  // R, G, B scaled
  for (let ch = 0; ch < 3; ch++) {
    get(10);
    get(10); load8(ch); get(22); c.push(OP.i32_mul); i32(128); c.push(OP.i32_add); i32(8); c.push(OP.i32_shr_s);
    clampByteOnStack(24);
    store8(ch);
  }
  c.push(OP.else_);
  // delta = yNew - yOrig
  get(21); get(17); c.push(OP.i32_sub); set(22);
  for (let ch = 0; ch < 3; ch++) {
    get(10);
    get(10); load8(ch); get(22); c.push(OP.i32_add);
    clampByteOnStack(24);
    store8(ch);
  }
  c.push(OP.end);

  get(7); i32(1); c.push(OP.i32_add); set(7);
  c.push(OP.br, 0, OP.end, OP.end);
  get(8); i32(1); c.push(OP.i32_add); set(8);
  c.push(OP.br, 0, OP.end, OP.end);

  c.push(OP.end); // function end

  // Module sections
  // 1: Type section: 1 func type (6 x i32) -> ()
  const typeSec = section(1, [
    1,
    0x60, 6, 0x7f, 0x7f, 0x7f, 0x7f, 0x7f, 0x7f, 0,
  ]);
  // 2: Import section: env.memory (shared resizable up to 512 pages = 32MB)
  const impPayload: number[] = [1];
  pushStr(impPayload, 'env');
  pushStr(impPayload, 'mem');
  impPayload.push(0x02, 0x01, 0x04); // mem, has max, initial=4
  pushU32Leb(impPayload, 512);
  const importSec = section(2, impPayload);
  // 3: Function section: 1 func of type 0
  const funcSec = section(3, [1, 0]);
  // 7: Export section: export "usm" func 0
  const expPayload: number[] = [1];
  pushStr(expPayload, 'usm');
  expPayload.push(0x00, 0x00);
  const exportSec = section(7, expPayload);
  // 10: Code section: 1 body
  const localDecls = [1, 19, 0x7f]; // 19 local i32 variables
  const body = [...localDecls, ...c];
  const codePayload: number[] = [1];
  pushU32Leb(codePayload, body.length);
  codePayload.push(...body);
  const codeSec = section(10, codePayload);

  return new Uint8Array([
    0x00, 0x61, 0x73, 0x6d, // magic
    0x01, 0x00, 0x00, 0x00, // version 1
    ...typeSec,
    ...importSec,
    ...funcSec,
    ...exportSec,
    ...codeSec,
  ]);
}

let _cachedKernel: WasmKernel | null | false = null;

function getOrCreateWasmKernel(): WasmKernel | null {
  if (_cachedKernel === false) return null;
  if (_cachedKernel) return _cachedKernel;
  try {
    if (typeof WebAssembly === 'undefined') {
      _cachedKernel = false;
      return null;
    }
    const bytes = buildUsmWasmBytes();
    const memory = new WebAssembly.Memory({ initial: 4, maximum: 512 });
    const mod = new WebAssembly.Module(bytes);
    const inst = new WebAssembly.Instance(mod, { env: { mem: memory } });
    const enhance = inst.exports.usm as WasmEnhanceFn;
    if (typeof enhance !== 'function') {
      _cachedKernel = false;
      return null;
    }
    _cachedKernel = { memory, enhance };
    return _cachedKernel;
  } catch {
    _cachedKernel = false;
    return null;
  }
}

function ensureWasmCapacity(memory: WebAssembly.Memory, requiredBytes: number): boolean {
  const currentBytes = memory.buffer.byteLength;
  if (requiredBytes <= currentBytes) return true;
  const pagesNeeded = Math.ceil((requiredBytes - currentBytes) / 65536);
  try {
    memory.grow(pagesNeeded);
    return true;
  } catch {
    return false;
  }
}

/**
 * Pure TypeScript mirror of the Wasm USM + local contrast kernel (used only if WebAssembly
 * execution is restricted by a strict host CSP).
 */
function enhanceRgbaFallback(
  data: Uint8ClampedArray,
  width: number,
  height: number,
  sharpQ8: number,
  contrastQ8: number,
  noiseThresh: number
): void {
  const n = width * height;
  if (n <= 0 || width < 10 || height < 10) return;
  const L = new Uint8Array(n);
  const H = new Uint8Array(n);
  const B = new Uint8Array(n);

  for (let i = 0; i < n; i++) {
    const o = i << 2;
    const y = (77 * data[o] + 150 * data[o + 1] + 29 * data[o + 2]) >> 8;
    L[i] = y;
    H[i] = y;
    B[i] = y;
  }
  for (let y = 0; y < height; y++) {
    const row = y * width;
    for (let x = 2; x < width - 2; x++) {
      const idx = row + x;
      H[idx] = (L[idx - 2] + 4 * L[idx - 1] + 6 * L[idx] + 4 * L[idx + 1] + L[idx + 2] + 8) >> 4;
    }
  }
  for (let y = 2; y < height - 2; y++) {
    const row = y * width;
    for (let x = 2; x < width - 2; x++) {
      const idx = row + x;
      B[idx] =
        (H[idx - 2 * width] + 4 * H[idx - width] + 6 * H[idx] + 4 * H[idx + width] + H[idx + 2 * width] + 8) >> 4;
    }
  }
  const w4 = width << 2;
  for (let y = 4; y < height - 4; y++) {
    const row = y * width;
    for (let x = 4; x < width - 4; x++) {
      const idx = row + x;
      const yOrig = L[idx];
      let detail = yOrig - B[idx];
      if (detail <= noiseThresh && detail >= -noiseThresh) detail = 0;
      const ySharp = yOrig + ((detail * sharpQ8) >> 8);
      const yWide = (B[idx - 4] + B[idx + 4] + B[idx - w4] + B[idx + w4] + 2) >> 2;
      const yNew = Math.max(0, Math.min(255, yWide + (((ySharp - yWide) * contrastQ8) >> 8)));
      const o = idx << 2;
      if (yOrig >= 8) {
        const scaleQ8 = Math.max(140, Math.min(400, ((yNew << 8) / yOrig) | 0));
        data[o] = Math.max(0, Math.min(255, (data[o] * scaleQ8 + 128) >> 8));
        data[o + 1] = Math.max(0, Math.min(255, (data[o + 1] * scaleQ8 + 128) >> 8));
        data[o + 2] = Math.max(0, Math.min(255, (data[o + 2] * scaleQ8 + 128) >> 8));
      } else {
        const d = yNew - yOrig;
        data[o] = Math.max(0, Math.min(255, data[o] + d));
        data[o + 1] = Math.max(0, Math.min(255, data[o + 1] + d));
        data[o + 2] = Math.max(0, Math.min(255, data[o + 2] + d));
      }
    }
  }
}

/**
 * Measure edge micro-contrast in a canvas slice (used to adaptively boost USM
 * on softer enlarged crops while keeping razor-sharp HD slices natural).
 */
export function estimateImageEdgeCrispness(
  data: Uint8ClampedArray,
  width: number,
  height: number
): number {
  if (width < 12 || height < 12) return 1.0;
  const x0 = Math.floor(width * 0.2);
  const x1 = Math.ceil(width * 0.8);
  const y0 = Math.floor(height * 0.2);
  const y1 = Math.ceil(height * 0.8);
  const stepX = Math.max(1, Math.floor((x1 - x0) / 48));
  const stepY = Math.max(1, Math.floor((y1 - y0) / 48));
  let sumGrad = 0;
  let cnt = 0;
  for (let y = y0; y < y1 - 1; y += stepY) {
    const row = y * width;
    for (let x = x0; x < x1 - 1; x += stepX) {
      const i = (row + x) << 2;
      const ir = i + 4;
      const id = i + (width << 2);
      const l = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
      const lr = 0.299 * data[ir] + 0.587 * data[ir + 1] + 0.114 * data[ir + 2];
      const ld = 0.299 * data[id] + 0.587 * data[id + 1] + 0.114 * data[id + 2];
      sumGrad += Math.abs(l - lr) + Math.abs(l - ld);
      cnt++;
    }
  }
  return cnt > 0 ? sumGrad / cnt : 10;
}

/**
 * Run WebAssembly Unsharp Mask (USM) + local contrast enhancement in-place
 * on an HTMLCanvasElement.
 */
export function enhanceCanvasWithWasmUsm(
  canvas: HTMLCanvasElement,
  options: WasmEnhanceOptions = {}
): { usedWasm: boolean } {
  const w = canvas.width;
  const h = canvas.height;
  if (w < 12 || h < 12) return { usedWasm: false };
  const ctx = canvas.getContext('2d', { willReadFrequently: true }) ?? canvas.getContext('2d');
  if (!ctx) return { usedWasm: false };

  let imgData: ImageData;
  try {
    imgData = ctx.getImageData(0, 0, w, h);
  } catch {
    return { usedWasm: false };
  }

  const data = imgData.data;
  const sharpQ8 = Math.max(0, Math.min(512, Math.round((options.sharpAmount ?? 0.48) * 256)));
  const contrastQ8 = Math.max(180, Math.min(440, Math.round((options.localContrast ?? 1.14) * 256)));
  const noiseThresh = Math.max(0, Math.min(12, Math.round(options.noiseThreshold ?? 2)));

  const n = w * h;
  const requiredBytes = n * 7;
  const kernel = getOrCreateWasmKernel();
  let usedWasm = false;

  if (kernel && ensureWasmCapacity(kernel.memory, requiredBytes)) {
    const view = new Uint8Array(kernel.memory.buffer, 0, n * 4);
    view.set(data);
    kernel.enhance(n, w, h, sharpQ8, contrastQ8, noiseThresh);
    data.set(view);
    usedWasm = true;
  } else {
    enhanceRgbaFallback(data, w, h, sharpQ8, contrastQ8, noiseThresh);
  }

  ctx.putImageData(imgData, 0, 0);
  return { usedWasm };
}

/**
 * Run adaptive Wasm USM + local contrast enhancement directly on an RGBA ImageData buffer,
 * automatically adjusting sharpness when edge gradient indicates mild optical blur.
 */
export function enhancePixelsAdaptiveWithWasm(
  data: Uint8ClampedArray,
  width: number,
  height: number,
  baseSharp = 0.42,
  baseContrast = 1.12
): boolean {
  if (width < 12 || height < 12) return false;
  const edgeScore = estimateImageEdgeCrispness(data, width, height);
  // Soft/enlarged image (edgeScore < 10) receives stronger iris/lid edge crispness;
  // already hyper-sharp studio portraits receive gentle USM without ringing.
  const softnessBoost = edgeScore < 7 ? 0.24 : edgeScore < 12 ? 0.12 : 0;
  const sharpQ8 = Math.max(0, Math.min(512, Math.round((baseSharp + softnessBoost) * 256)));
  const contrastQ8 = Math.max(180, Math.min(440, Math.round((baseContrast + softnessBoost * 0.28) * 256)));
  const n = width * height;
  const requiredBytes = n * 7;
  const kernel = getOrCreateWasmKernel();

  if (kernel && ensureWasmCapacity(kernel.memory, requiredBytes)) {
    const view = new Uint8Array(kernel.memory.buffer, 0, n * 4);
    view.set(data);
    kernel.enhance(n, width, height, sharpQ8, contrastQ8, 2);
    data.set(view);
    return true;
  }
  enhanceRgbaFallback(data, width, height, sharpQ8, contrastQ8, 2);
  return false;
}
