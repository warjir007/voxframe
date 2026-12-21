// Portrait preparation: cover-crop, cutout, colour sampling (public API).
// Split from lipSyncRenderer.ts (behaviour-preserving modularization).
import { PreparedPortrait } from './types';
import { extractSideArmRig } from './warp';
import { R } from './state';
import { FaceLandmarks } from '../../../core/types';
import { getEyeNormalizedRadius, resolveFullLandmarks } from '../../../core/anchorStorage';

export function computeSquareCoverCrop(
  naturalWidth: number,
  naturalHeight: number
): { sx: number; sy: number; sw: number; sh: number } {
  const w = Math.max(1, naturalWidth);
  const h = Math.max(1, naturalHeight);
  const imgAspect = w / h;
  let sx = 0;
  let sy = 0;
  let sw = w;
  let sh = h;

  if (imgAspect > 1) {
    sw = h;
    sx = (w - sw) * 0.5;
  } else if (imgAspect < 1) {
    sh = w;
    sy = Math.max(0, (h - sh) * 0.25);
  }

  return { sx, sy, sw, sh };
}

/**
 * Draws the loaded HTMLImageElement into an offscreen square canvas with cover fit,
 * caches its pixel buffer for zero-copy 60fps bilinear warping, and extracts
 * optional outstretched arm gesture rigs when present.
 */
export function preparePortraitBuffer(
  img: HTMLImageElement,
  size: number
): PreparedPortrait {
  const buffer = document.createElement('canvas');
  buffer.width = size;
  buffer.height = size;
  // Keep main buffer GPU-backed (NO willReadFrequently) so 60fps drawImage stays fast in VRAM
  const bctx = buffer.getContext('2d');
  const { sx, sy, sw, sh } = computeSquareCoverCrop(
    img.naturalWidth,
    img.naturalHeight
  );
  const crop = { sx, sy, sw, sh };
  const sourceWidth = Math.max(1, img.naturalWidth || size);
  const sourceHeight = Math.max(1, img.naturalHeight || size);

  if (!bctx) {
    return {
      buffer,
      pixels: new Uint8ClampedArray(size * size * 4),
      eyelidColorLeft: '#c7a48c',
      eyelidColorRight: '#c7a48c',
      skinLuminance: 0.65,
      sourceWidth,
      sourceHeight,
      crop,
    };
  }

  // Read pixel data once from a short-lived scratch canvas so buffer stays GPU-resident
  const readCanvas = document.createElement('canvas');
  readCanvas.width = size;
  readCanvas.height = size;
  const rctx = readCanvas.getContext('2d', { willReadFrequently: true });
  let pixels: Uint8ClampedArray;
  if (rctx) {
    rctx.drawImage(img, sx, sy, sw, sh, 0, 0, size, size);
    pixels = rctx.getImageData(0, 0, size, size).data;
    bctx.drawImage(readCanvas, 0, 0);
  } else {
    bctx.drawImage(img, sx, sy, sw, sh, 0, 0, size, size);
    pixels = bctx.getImageData(0, 0, size, size).data;
  }

  const armRig = extractSideArmRig(pixels, size);

  return {
    buffer,
    pixels,
    eyelidColorLeft: '#c7a48c',
    eyelidColorRight: '#c7a48c',
    skinLuminance: 0.65,
    armRig,
    sourceWidth,
    sourceHeight,
    crop,
    sourceImage: img,
  };
}

export function getSubjectCutoutData(
  sourceCanvas: HTMLCanvasElement,
  sourcePixels: Uint8ClampedArray,
  width: number,
  height: number,
  landmarks: FaceLandmarks
): { canvas: HTMLCanvasElement; pixels: Uint8ClampedArray } {
  if (
    R.cachedCutoutCanvas &&
    R.cachedCutoutPixels &&
    R.cachedCutoutSource === sourceCanvas &&
    R.cachedCutoutCanvas.width === width &&
    R.cachedCutoutCanvas.height === height
  ) {
    return { canvas: R.cachedCutoutCanvas, pixels: R.cachedCutoutPixels };
  }

  const c = R.cachedCutoutCanvas || document.createElement('canvas');
  c.width = width;
  c.height = height;
  const ctx = c.getContext('2d');
  if (!ctx) return { canvas: sourceCanvas, pixels: sourcePixels };

  ctx.drawImage(sourceCanvas, 0, 0, width, height);

  // Check if image already has transparent background
  let transpCount = 0;
  const sampleStep = 8;
  for (let x = 0; x < width; x += sampleStep) {
    if (sourcePixels[(2 * width + x) * 4 + 3] < 64) transpCount++;
  }
  // If already transparent, return as is
  if (transpCount > (width / sampleStep) * 0.35) {
    R.cachedCutoutCanvas = c;
    R.cachedCutoutSource = sourceCanvas;
    R.cachedCutoutPixels = sourcePixels;
    return { canvas: c, pixels: sourcePixels };
  }

  // Otherwise, extract exterior background via edge flood-fill
  const imgData = ctx.getImageData(0, 0, width, height);
  const data = imgData.data;
  const total = width * height;
  const isBg = new Uint8Array(total);
  const q = new Int32Array(total);
  let qH = 0;
  let qT = 0;

  // Sample top-left & top-right corner backdrop colors (supports both solid and horizontal gradient backdrops)
  const tlIdx = (2 * width + 2) * 4;
  const trIdx = (2 * width + (width - 3)) * 4;
  const tlR = data[tlIdx];
  const tlG = data[tlIdx + 1];
  const tlB = data[tlIdx + 2];
  const trR = data[trIdx];
  const trG = data[trIdx + 1];
  const trB = data[trIdx + 2];
  const cornerDiff = Math.hypot(tlR - trR, tlG - trG, tlB - trB);
  const bgR = (tlR + trR) >> 1;
  const bgG = (tlG + trG) >> 1;
  const bgB = (tlB + trB) >> 1;

  // Face center & core protection bounds
  const eyeMidX = (landmarks.leftEye.x + landmarks.rightEye.x) * 0.5 * (width / 1000);
  const eyeMidY = (landmarks.leftEye.y + landmarks.rightEye.y) * 0.5 * (height / 1000);
  const chinX = landmarks.chinBottom.x * (width / 1000);
  const chinY = landmarks.chinBottom.y * (height / 1000);
  const eyeSpan = Math.hypot(
    landmarks.rightEye.x - landmarks.leftEye.x,
    landmarks.rightEye.y - landmarks.leftEye.y
  ) * (width / 1000);

  // Tolerance based on dark/light background
  const lumSum = bgR + bgG + bgB;
  const tol = lumSum < 60 ? 22 : lumSum > 660 ? 24 : 32;

  // Check if point is inside core subject protected area (face + chin/torso core)
  const isInsideSubjectCore = (x: number, y: number): boolean => {
    const dx = x - eyeMidX;
    const dy = y - (eyeMidY + chinY) * 0.5;
    const rx = Math.max(24, eyeSpan * 1.55);
    const ry = Math.max(32, (chinY - eyeMidY) * 1.45);
    if ((dx * dx) / (rx * rx) + (dy * dy) / (ry * ry) <= 1.0) return true;
    if (y > chinY && Math.abs(x - chinX) < rx * 1.85) return true;
    return false;
  };

  const seed = (x: number, y: number) => {
    if (x < 0 || x >= width || y < 0 || y >= height) return;
    const idx = y * width + x;
    if (isBg[idx]) return;
    if (isInsideSubjectCore(x, y)) return;
    const p = idx * 4;
    const dAvg = Math.hypot(data[p] - bgR, data[p + 1] - bgG, data[p + 2] - bgB);
    const d =
      cornerDiff > 24
        ? Math.min(
            dAvg,
            Math.hypot(data[p] - tlR, data[p + 1] - tlG, data[p + 2] - tlB),
            Math.hypot(data[p] - trR, data[p + 1] - trG, data[p + 2] - trB)
          )
        : dAvg;
    if (d <= tol) {
      isBg[idx] = 1;
      q[qT++] = idx;
    }
  };

  // Seed from top, left, right borders
  for (let x = 0; x < width; x++) {
    seed(x, 0);
    seed(x, 1);
  }
  for (let y = 0; y < Math.round(chinY); y++) {
    seed(0, y);
    seed(1, y);
    seed(width - 1, y);
    seed(width - 2, y);
  }

  while (qH < qT) {
    const curr = q[qH++];
    const cx = curr % width;
    const cy = (curr / width) | 0;
    if (cx > 0) seed(cx - 1, cy);
    if (cx < width - 1) seed(cx + 1, cy);
    if (cy > 0) seed(cx, cy - 1);
    if (cy < height - 1) seed(cx, cy + 1);
  }

  // Knock out background alpha cleanly
  for (let i = 0; i < total; i++) {
    if (isBg[i] === 1) {
      data[i * 4 + 3] = 0;
    }
  }

  // 1-pass alpha feathering on edge pixels
  for (let y = 1; y < height - 1; y++) {
    for (let x = 1; x < width - 1; x++) {
      const idx = y * width + x;
      if (isBg[idx] === 0) {
        let bgNeighbors = 0;
        if (isBg[idx - 1]) bgNeighbors++;
        if (isBg[idx + 1]) bgNeighbors++;
        if (isBg[idx - width]) bgNeighbors++;
        if (isBg[idx + width]) bgNeighbors++;
        if (bgNeighbors > 0) {
          data[idx * 4 + 3] = Math.round(data[idx * 4 + 3] * (1 - bgNeighbors * 0.22));
        }
      }
    }
  }

  ctx.putImageData(imgData, 0, 0);
  R.cachedCutoutCanvas = c;
  R.cachedCutoutSource = sourceCanvas;
  R.cachedCutoutPixels = data;
  return { canvas: c, pixels: data };
}

export function getSubjectCutoutCanvas(
  sourceCanvas: HTMLCanvasElement,
  sourcePixels: Uint8ClampedArray,
  width: number,
  height: number,
  landmarks: FaceLandmarks
): HTMLCanvasElement {
  return getSubjectCutoutData(sourceCanvas, sourcePixels, width, height, landmarks).canvas;
}

export function sampleColorAt(
  buffer: HTMLCanvasElement,
  normX: number,
  normY: number,
  pixels?: Uint8ClampedArray
): string {
  const px = Math.max(
    0,
    Math.min(buffer.width - 1, Math.round((normX / 1000) * buffer.width))
  );
  const py = Math.max(
    0,
    Math.min(buffer.height - 1, Math.round((normY / 1000) * buffer.height))
  );
  if (pixels && pixels.length >= buffer.width * buffer.height * 4) {
    const idx = (py * buffer.width + px) * 4;
    return `rgb(${pixels[idx]}, ${pixels[idx + 1]}, ${pixels[idx + 2]})`;
  }
  const bctx = buffer.getContext('2d');
  if (!bctx) return '#9c8372';
  const data = bctx.getImageData(px, py, 1, 1).data;
  return `rgb(${data[0]}, ${data[1]}, ${data[2]})`;
}

export function sampleLuminanceAt(
  buffer: HTMLCanvasElement,
  normX: number,
  normY: number,
  pixels?: Uint8ClampedArray
): number {
  const px = Math.max(
    0,
    Math.min(buffer.width - 1, Math.round((normX / 1000) * buffer.width))
  );
  const py = Math.max(
    0,
    Math.min(buffer.height - 1, Math.round((normY / 1000) * buffer.height))
  );
  if (pixels && pixels.length >= buffer.width * buffer.height * 4) {
    const idx = (py * buffer.width + px) * 4;
    return (0.299 * pixels[idx] + 0.587 * pixels[idx + 1] + 0.114 * pixels[idx + 2]) / 255;
  }
  const bctx = buffer.getContext('2d');
  if (!bctx) return 0.65;
  const d = bctx.getImageData(px, py, 1, 1).data;
  return (0.299 * d[0] + 0.587 * d[1] + 0.114 * d[2]) / 255;
}

/**
 * Samples clean periocular eyelid skin colors for left & right eyes using multi-point
 * upper-lid skin arcs (skipping transparent background and dark eyeliner/lash/hair strokes),
 * falls back to clean facial skin if occluded, and harmonizes both eyes so left & right
 * eyelids never diverge drastically (e.g. one side dark/black and the other light).
 */
export function sampleCleanEyelidColors(
  buffer: HTMLCanvasElement,
  landmarks: FaceLandmarks,
  pixels?: Uint8ClampedArray
): { left: string; right: string; unified: string } {
  const w = buffer.width;
  const h = buffer.height;
  const hasFastPixels = Boolean(pixels && pixels.length >= w * h * 4);
  const bctx = hasFastPixels ? null : buffer.getContext('2d');

  const readRgba = (normX: number, normY: number): [number, number, number, number] | null => {
    if (w <= 0 || h <= 0) return null;
    const px = Math.max(0, Math.min(w - 1, Math.round((normX / 1000) * w)));
    const py = Math.max(0, Math.min(h - 1, Math.round((normY / 1000) * h)));
    if (hasFastPixels && pixels) {
      const idx = (py * w + px) * 4;
      return [pixels[idx], pixels[idx + 1], pixels[idx + 2], pixels[idx + 3]];
    }
    if (!bctx) return null;
    const d = bctx.getImageData(px, py, 1, 1).data;
    return [d[0], d[1], d[2], d[3]];
  };

  const full = resolveFullLandmarks(landmarks);
  const eyeSep = Math.max(30, Math.hypot(full.rightEye.x - full.leftEye.x, full.rightEye.y - full.leftEye.y));
  const leftRNorm = getEyeNormalizedRadius(landmarks, 'left') * 1000;
  const rightRNorm = getEyeNormalizedRadius(landmarks, 'right') * 1000;

  // 1) Sample clean facial skin baseline (cheeks, forehead, bridge, philtrum)
  const skinCandidates: Array<{ r: number; g: number; b: number; lum: number }> = [];
  const skinProbePts: Array<[number, number]> = [
    [(full.leftEye.x + full.rightEye.x) * 0.5, Math.max(12, Math.min(full.leftEye.y, full.rightEye.y) - eyeSep * 0.42)],
    [(full.leftEye.x + full.rightEye.x) * 0.5, (full.leftEye.y + full.rightEye.y) * 0.5 + (leftRNorm + rightRNorm) * 0.22],
    [full.leftEye.x - leftRNorm * 0.15, full.leftEye.y + leftRNorm * 1.48],
    [full.rightEye.x + rightRNorm * 0.15, full.rightEye.y + rightRNorm * 1.48],
    [(landmarks.mouthLeft.x + landmarks.mouthRight.x) * 0.5, Math.max(12, landmarks.upperLip.y - 26)],
  ];
  for (const [sx, sy] of skinProbePts) {
    const rgba = readRgba(sx, sy);
    if (!rgba || rgba[3] < 150) continue;
    const lum = 0.299 * rgba[0] + 0.587 * rgba[1] + 0.114 * rgba[2];
    if (lum < 36) continue;
    skinCandidates.push({ r: rgba[0], g: rgba[1], b: rgba[2], lum });
  }
  let skinFallback: [number, number, number] = [212, 174, 152];
  if (skinCandidates.length > 0) {
    skinCandidates.sort((a, b) => a.lum - b.lum);
    const mid = skinCandidates[Math.floor(skinCandidates.length * 0.58)];
    skinFallback = [mid.r, mid.g, mid.b];
  }
  const skinFallbackLum = 0.299 * skinFallback[0] + 0.587 * skinFallback[1] + 0.114 * skinFallback[2];

  const sampleSide = (
    center: { x: number; y: number },
    topPt: { x: number; y: number },
    outerPt: { x: number; y: number },
    rNorm: number,
    isLeft: boolean
  ): [number, number, number] => {
    const pts: Array<{ r: number; g: number; b: number; lum: number }> = [];
    const minCleanLum = Math.max(40, skinFallbackLum * 0.55);

    const pushSample = (nx: number, ny: number) => {
      const rgba = readRgba(nx, ny);
      if (!rgba || rgba[3] < 150) return;
      const [r, g, b] = rgba;
      const lum = 0.299 * r + 0.587 * g + 0.114 * b;
      // Reject dark eyeliner, lashes, hair strands, and pupils
      if (lum < minCleanLum) return;
      const maxC = Math.max(r, g, b);
      const minC = Math.min(r, g, b);
      if (lum > 249 && maxC - minC < 6) return;
      pts.push({ r, g, b, lum });
    };

    // Upper-eyelid arc probes at two radial rings above the lash line
    for (let i = 0; i <= 8; i++) {
      const ang = ((-150 + (i / 8) * 120) * Math.PI) / 180;
      const cosA = Math.cos(ang);
      const sinA = Math.sin(ang);
      pushSample(center.x + cosA * rNorm * 1.08, center.y + sinA * rNorm * 1.06);
      pushSample(center.x + cosA * rNorm * 1.32, center.y + sinA * rNorm * 1.28);
    }
    pushSample(topPt.x, Math.max(8, topPt.y - rNorm * 0.26));
    pushSample(topPt.x, Math.max(8, topPt.y - rNorm * 0.48));
    pushSample(outerPt.x + (isLeft ? -1 : 1) * rNorm * 0.25, topPt.y);

    if (pts.length === 0) return skinFallback;
    pts.sort((a, b) => a.lum - b.lum);
    const startIdx = Math.floor(pts.length * 0.42);
    const endIdx = Math.max(startIdx + 1, Math.ceil(pts.length * 0.86));
    let sumR = 0;
    let sumG = 0;
    let sumB = 0;
    let count = 0;
    for (let i = startIdx; i < endIdx; i++) {
      sumR += pts[i].r;
      sumG += pts[i].g;
      sumB += pts[i].b;
      count++;
    }
    return count > 0
      ? [Math.round(sumR / count), Math.round(sumG / count), Math.round(sumB / count)]
      : skinFallback;
  };

  let [lr, lg, lb] = sampleSide(full.leftEye, full.leftEyeTop, full.leftEyeOuter, leftRNorm, true);
  let [rr, rg, rb] = sampleSide(full.rightEye, full.rightEyeTop, full.rightEyeOuter, rightRNorm, false);

  const lumL = 0.299 * lr + 0.587 * lg + 0.114 * lb;
  const lumR = 0.299 * rr + 0.587 * rg + 0.114 * rb;
  const lumDiff = lumL - lumR;

  // Harmonize left & right eyelid tones so occluded/shadowed lash pixels never create mismatched dark eyelids
  let ur: number;
  let ug: number;
  let ub: number;
  if (Math.abs(lumDiff) > 14) {
    // Prefer the brighter clean skin sample (shadow/hair/eyeliner always darkens rather than brightens)
    const brightWeightL = lumDiff > 0 ? 0.78 : 0.22;
    const brightWeightR = 1 - brightWeightL;
    ur = Math.round(lr * brightWeightL + rr * brightWeightR);
    ug = Math.round(lg * brightWeightL + rg * brightWeightR);
    ub = Math.round(lb * brightWeightL + rb * brightWeightR);
  } else {
    ur = Math.round((lr + rr) * 0.5);
    ug = Math.round((lg + rg) * 0.5);
    ub = Math.round((lb + rb) * 0.5);
  }

  const keepConsistent = landmarks.syncBothEyes !== false;
  if (keepConsistent) {
    lr = ur;
    lg = ug;
    lb = ub;
    rr = ur;
    rg = ug;
    rb = ub;
  } else {
    // Softly harmonize even in independent mode if one side dropped into shadow
    lr = Math.round(lr * 0.65 + ur * 0.35);
    lg = Math.round(lg * 0.65 + ug * 0.35);
    lb = Math.round(lb * 0.65 + ub * 0.35);
    rr = Math.round(rr * 0.65 + ur * 0.35);
    rg = Math.round(rg * 0.65 + ug * 0.35);
    rb = Math.round(rb * 0.65 + ub * 0.35);
  }

  return {
    left: `rgb(${lr}, ${lg}, ${lb})`,
    right: `rgb(${rr}, ${rg}, ${rb})`,
    unified: `rgb(${ur}, ${ug}, ${ub})`,
  };
}
