import * as THREE from 'three';

/**
 * Procedural 4-slot Hair Card PBR Texture Atlas (1024x512).
 *
 * Slot 0 (u: 0.00..0.25): Dense inner base lock (high coverage, fills silhouette).
 * Slot 1 (u: 0.25..0.50): Layered medium body lock (natural tapered strands).
 * Slot 2 (u: 0.50..0.75): Wispy fringe / side lock (feathered tapered tips).
 * Slot 3 (u: 0.75..1.00): Fine flyaway accent strands (delicate outer wisps).
 *
 * Generated 100% procedurally on HTML5 Canvas — zero external assets or 404s.
 */
export interface HairCardAtlas {
  /** sRGB greyscale+tone strand albedo with alpha in A (multiplied by hair base colour). */
  albedoMap: THREE.CanvasTexture;
  /** Linear tangent-space normal map capturing cylindrical micro-strand relief. */
  normalMap: THREE.CanvasTexture;
  /** Linear data map: R = root->tip, G = strand highlight shift ID, B = cavity AO, A = alpha. */
  dataMap: THREE.CanvasTexture;
  /** Number of horizontal card variants in the atlas (4). */
  slots: number;
  dispose: () => void;
}

const ATLAS_W = 1024;
const ATLAS_H = 512;
const SLOTS = 4;
const SLOT_W = ATLAS_W / SLOTS;

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

let cachedAtlas: HairCardAtlas | null = null;
let cachedRefs = 0;

/**
 * Pure pixel-buffer generator for the hair card atlas (exported for unit tests).
 */
export function buildHairCardAtlasBuffers(): {
  width: number;
  height: number;
  slots: number;
  albedo: Uint8ClampedArray;
  normal: Uint8ClampedArray;
  data: Uint8ClampedArray;
} {
  const heightField = new Float32Array(ATLAS_W * ATLAS_H);
  const idField = new Float32Array(ATLAS_W * ATLAS_H);
  const alphaField = new Float32Array(ATLAS_W * ATLAS_H);
  const toneField = new Float32Array(ATLAS_W * ATLAS_H);

  // Per-slot styling parameters calibrated for FULL, DRY, natural hair (never wet/stringy).
  const configs = [
    // Slot 0: Dense inner matte body lock (high fill so zero bald wet gaps show)
    { strands: 440, widthMul: 0.98, spread: 0.48, minLen: 0.82, maxLen: 1.0, thickness: 3.4, wave: 0.025, opacity: 1.0 },
    // Slot 1: Full layered body lock (soft natural feathered end)
    { strands: 360, widthMul: 0.92, spread: 0.46, minLen: 0.72, maxLen: 0.99, thickness: 2.9, wave: 0.038, opacity: 0.98 },
    // Slot 2: Textured fringe / side lock (soft dry feathered tips)
    { strands: 260, widthMul: 0.84, spread: 0.42, minLen: 0.56, maxLen: 0.98, thickness: 2.3, wave: 0.05, opacity: 0.95 },
    // Slot 3: Soft outer fluff strands (gentle dry silhouette breakup)
    { strands: 155, widthMul: 0.76, spread: 0.44, minLen: 0.42, maxLen: 0.95, thickness: 1.85, wave: 0.075, opacity: 0.90 },
  ];

  for (let slot = 0; slot < SLOTS; slot++) {
    const cfg = configs[slot];
    const rand = mulberry32(1337 + slot * 7919);
    const xBase = slot * SLOT_W;
    const center = SLOT_W * 0.5;

    for (let s = 0; s < cfg.strands; s++) {
      // Cluster strands naturally near the centre with looser strands at edges.
      const bell = (rand() + rand() + rand()) / 3 - 0.5; // -0.5..0.5
      const rootX = center + bell * SLOT_W * cfg.spread * 2.0 * cfg.widthMul;
      const tipDrift = (rand() - 0.5) * SLOT_W * 0.22;
      const tipX = center + (rootX - center) * (0.35 + rand() * 0.55) + tipDrift;
      const lenFrac = cfg.minLen + rand() * (cfg.maxLen - cfg.minLen);
      const lenPx = Math.floor(lenFrac * (ATLAS_H - 6));

      const waveAmp = (rand() - 0.5) * SLOT_W * cfg.wave * 2.0;
      const waveFreq = 1.0 + rand() * 2.2;
      const wavePhase = rand() * Math.PI * 2;
      const strandW = cfg.thickness * (0.65 + rand() * 0.9);
      const strandId = 0.08 + rand() * 0.84;
      const strandTone = 0.78 + rand() * 0.42;
      const strandAlpha = cfg.opacity * (0.72 + rand() * 0.28);

      // Rasterize strand along Y from root (y=0) to tip (y=lenPx).
      const steps = Math.max(60, lenPx);
      for (let k = 0; k <= steps; k++) {
        const v = k / steps; // 0 root .. 1 tip
        const y = Math.min(ATLAS_H - 1, Math.floor(v * lenPx));
        // Taper root slightly and taper tip into a razor-fine wisp.
        const rootFade = Math.min(1, v / 0.05);
        const tipFade = Math.pow(Math.max(0, 1 - v), 0.72);
        const halfW = Math.max(0.55, strandW * (0.78 + 0.22 * rootFade) * (0.32 + 0.68 * tipFade));
        const sway = Math.sin(v * Math.PI * waveFreq + wavePhase) * waveAmp * Math.sin(v * Math.PI * 0.92);
        // Smooth clump pinch near tip.
        const pinch = v * v * 0.24;
        const cx = rootX * (1 - v) + tipX * v + sway + (center - (rootX * (1 - v) + tipX * v)) * pinch;

        const minPx = Math.max(2, Math.floor(cx - halfW - 1));
        const maxPx = Math.min(SLOT_W - 3, Math.ceil(cx + halfW + 1));
        const rowOff = y * ATLAS_W + xBase;
        const covV = Math.min(1, (0.35 + 0.65 * rootFade) * Math.pow(Math.max(0, 1 - v * 0.92), 0.42));

        for (let lx = minPx; lx <= maxPx; lx++) {
          const dist = Math.abs(lx - cx) / halfW;
          if (dist >= 1.15) continue;
          // Cylindrical cross-section profile for rich micro-strand normal relief.
          const dome = Math.sqrt(Math.max(0, 1 - Math.min(1, dist) * Math.min(1, dist)));
          const a = Math.max(0, Math.min(1, (1 - dist * 0.88) * 1.18)) * strandAlpha * covV;
          const h = dome * (0.45 + 0.55 * strandTone) * (1 - v * 0.18);
          const idx = rowOff + lx;

          if (a > alphaField[idx]) {
            alphaField[idx] = Math.min(1, alphaField[idx] * 0.35 + a * 0.88);
          } else {
            alphaField[idx] = Math.min(1, alphaField[idx] + a * 0.32);
          }
          if (h > heightField[idx]) {
            heightField[idx] = h;
            idField[idx] = strandId;
            toneField[idx] = strandTone;
          }
        }
      }
    }
  }

  // Slight horizontal smoothing keeps normal map clean under grazing angles.
  const albedo = new Uint8ClampedArray(ATLAS_W * ATLAS_H * 4);
  const normal = new Uint8ClampedArray(ATLAS_W * ATLAS_H * 4);
  const data = new Uint8ClampedArray(ATLAS_W * ATLAS_H * 4);
  const rawLum = new Uint8ClampedArray(ATLAS_W * ATLAS_H);

  for (let y = 0; y < ATLAS_H; y++) {
    const v = y / (ATLAS_H - 1);
    const rootAO = 0.56 + 0.44 * Math.min(1, v / 0.28);
    const row = y * ATLAS_W;
    const yPrev = Math.max(0, y - 1) * ATLAS_W;
    const yNext = Math.min(ATLAS_H - 1, y + 1) * ATLAS_W;

    for (let x = 0; x < ATLAS_W; x++) {
      const i = row + x;
      const o = i * 4;
      const a = Math.max(0, Math.min(1, alphaField[i]));
      const h = heightField[i];
      const hasFiber = a > 0.02;
      const tone = hasFiber ? (toneField[i] > 0 ? toneField[i] : 0.85) : 0.62;
      const ao = rootAO * (hasFiber ? 0.54 + 0.46 * h : 0.55);

      // Keep empty texels neutral-dark so mipmap filtering never bleeds white halos onto wispy tips.
      const lum = hasFiber ? Math.max(0, Math.min(255, Math.round(215 * tone * ao))) : 96;
      rawLum[i] = lum;
      albedo[o] = lum;
      albedo[o + 1] = lum;
      albedo[o + 2] = lum;
      albedo[o + 3] = Math.round(a * 255);

      // Compute tangent-space normal from height gradients (stronger in X across strands).
      const xPrev = x > 0 ? x - 1 : x;
      const xNext = x < ATLAS_W - 1 ? x + 1 : x;
      const dx = (heightField[row + xPrev] - heightField[row + xNext]) * 2.4;
      const dy = (heightField[yPrev + x] - heightField[yNext + x]) * 0.8;
      const dz = 1.0;
      const invLen = 1 / Math.sqrt(dx * dx + dy * dy + dz * dz);
      normal[o] = Math.round(((dx * invLen) * 0.5 + 0.5) * 255);
      normal[o + 1] = Math.round(((dy * invLen) * 0.5 + 0.5) * 255);
      normal[o + 2] = Math.round(((dz * invLen) * 0.5 + 0.5) * 255);
      normal[o + 3] = 255;

      // Data map: R=root->tip, G=strand shift ID, B=cavity AO, A=alpha.
      data[o] = Math.round(v * 255);
      data[o + 1] = Math.round((idField[i] > 0 ? idField[i] : 0.5) * 255);
      data[o + 2] = Math.round(Math.max(0, Math.min(1, ao)) * 255);
      data[o + 3] = Math.round(a * 255);
    }
  }

  // Propagate valid strand luminance horizontally into adjacent transparent pixels (prevents mip halos).
  for (let pass = 0; pass < 3; pass++) {
    for (let y = 0; y < ATLAS_H; y++) {
      const row = y * ATLAS_W;
      for (let x = 0; x < ATLAS_W; x++) {
        const i = row + x;
        if (alphaField[i] > 0.02) continue;
        let sum = 0;
        let cnt = 0;
        if (x > 0 && rawLum[i - 1] !== 96) { sum += rawLum[i - 1]; cnt++; }
        if (x < ATLAS_W - 1 && rawLum[i + 1] !== 96) { sum += rawLum[i + 1]; cnt++; }
        if (cnt > 0) {
          const val = Math.round(sum / cnt);
          const o = i * 4;
          albedo[o] = val;
          albedo[o + 1] = val;
          albedo[o + 2] = val;
          rawLum[i] = val;
        }
      }
    }
  }

  return { width: ATLAS_W, height: ATLAS_H, slots: SLOTS, albedo, normal, data };
}

function bufferToCanvasTexture(
  bytes: Uint8ClampedArray,
  width: number,
  height: number,
  colorSpace: THREE.ColorSpace,
  maxAnisotropy: number,
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;
  const img = new ImageData(new Uint8ClampedArray(bytes), width, height);
  ctx.putImageData(img, 0, 0);

  const tex = new THREE.CanvasTexture(canvas);
  tex.flipY = false;
  tex.colorSpace = colorSpace;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.anisotropy = Math.max(1, Math.min(8, maxAnisotropy));
  tex.generateMipmaps = true;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Acquire a shared procedural HairCardAtlas. Call `atlas.dispose()` when done;
 * GPU textures stay cached while any view is active to keep rebuilds instantaneous.
 */
export function acquireHairCardAtlas(maxAnisotropy = 4): HairCardAtlas {
  if (cachedAtlas) {
    cachedRefs++;
    return {
      ...cachedAtlas,
      dispose: releaseHairCardAtlas,
    };
  }
  const buffers = buildHairCardAtlasBuffers();
  const albedoMap = bufferToCanvasTexture(
    buffers.albedo, buffers.width, buffers.height, THREE.SRGBColorSpace, maxAnisotropy,
  );
  const normalMap = bufferToCanvasTexture(
    buffers.normal, buffers.width, buffers.height, THREE.NoColorSpace, maxAnisotropy,
  );
  const dataMap = bufferToCanvasTexture(
    buffers.data, buffers.width, buffers.height, THREE.NoColorSpace, maxAnisotropy,
  );

  cachedAtlas = {
    albedoMap,
    normalMap,
    dataMap,
    slots: buffers.slots,
    dispose: releaseHairCardAtlas,
  };
  cachedRefs = 1;
  return cachedAtlas;
}

function releaseHairCardAtlas(): void {
  cachedRefs = Math.max(0, cachedRefs - 1);
  if (cachedRefs === 0 && cachedAtlas) {
    cachedAtlas.albedoMap.dispose();
    cachedAtlas.normalMap.dispose();
    cachedAtlas.dataMap.dispose();
    cachedAtlas = null;
  }
}
