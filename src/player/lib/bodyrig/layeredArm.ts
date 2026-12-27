// Layered rigid arm prototype (plan: layered-arm-prototype-plan).
// One arm cut into transparent rigid layers at import: body patch ->
// upper -> fore -> hand. Layers only rotate/translate (FK matrices), never
// deform, so there is no tearing and the body cannot be dragged. Joint caps
// (radius = 1.05x half limb width, centred on the joint = rotation centre)
// are present in BOTH adjacent segments, keeping the silhouette continuous
// through the prototype range: shoulder abduction 0..45deg, elbow flexion
// 0..60deg, wrist +-25deg. Rest pose draws the original cutout untouched
// (bodyComposite only inpaints/renders once displacement > 0.2), so the
// rest->layered switch is seamless by construction.
import type { Mat2D } from './types';

export interface Pt { x: number; y: number }
export type ArmSide = 'left' | 'right';
export interface ArmLayerLimits {
  shoulder: [number, number]; // abduction degrees, magnitude
  elbow: [number, number];    // flexion degrees, magnitude
  wrist: [number, number];    // signed degrees
}
export const LAYERED_ARM_LIMITS: ArmLayerLimits = {
  shoulder: [0, 45],
  elbow: [0, 60],
  wrist: [-25, 25],
};

/** Stored prototype data (plan section 4). png/bodyPatch are data URLs when
 *  the user supplied them; otherwise layers are cut deterministically at
 *  cache build from the arm cutout + mask and bodyPatch falls back to the
 *  existing local inpaint patch. */
export interface ArmLayers {
  side: ArmSide;
  joints: { s: Pt; e: Pt; w: Pt }; // 0..1000 anchor space
  parts: Array<{ id: 'upper' | 'fore' | 'hand'; png: string; x: number; y: number }>;
  bodyPatch: string;
  limits: ArmLayerLimits;
}

export const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
export const minJerk = (u: number) => {
  const t = clamp(u, 0, 1);
  return t * t * t * (10 - 15 * t + 6 * t * t);
};

/** Sign of shoulder abduction in canvas rotation terms (y down): the right
 *  arm abducts counter-clockwise (negative), the left arm clockwise. Elbow
 *  flexion brings the hand inward/up, the opposite sign. */
export const abductionSign = (side: ArmSide) => (side === 'right' ? -1 : 1);

export interface LayeredAngles { shoulder: number; elbow: number; wrist: number } // radians, relative joint angles (signed canvas)

/** Clamp signed relative joint angles (rad) to the prototype limits. */
export function clampLayeredAngles(
  side: ArmSide,
  a: LayeredAngles,
  limits: ArmLayerLimits = LAYERED_ARM_LIMITS,
): LayeredAngles {
  const sgn = abductionSign(side);
  const deg = 180 / Math.PI;
  const shoulderMag = clamp(a.shoulder * sgn * deg, limits.shoulder[0], limits.shoulder[1]);
  const elbowMag = clamp(a.elbow * -sgn * deg, limits.elbow[0], limits.elbow[1]);
  const wristDeg = clamp(a.wrist * deg, limits.wrist[0], limits.wrist[1]);
  return {
    shoulder: (shoulderMag / deg) * sgn,
    elbow: (elbowMag / deg) * -sgn,
    wrist: wristDeg / deg,
  };
}

/** Timed raise envelope: shoulder 500-700ms min-jerk, forearm lags 60ms,
 *  hand lags 120ms (plan section 6). u = elapsed/duration 0..1. */
export function layeredRaiseEnvelope(u: number, durationMs = 600): { shoulder: number; elbow: number; wrist: number } {
  const t = clamp(u, 0, 1) * durationMs;
  return {
    shoulder: minJerk(t / durationMs),
    elbow: minJerk((t - 60) / durationMs),
    wrist: minJerk((t - 120) / durationMs),
  };
}

/** Idle sway amplitudes (plan: shoulder +-2deg, elbow +-3deg). */
export function layeredIdleAngles(timeSec: number, side: ArmSide): LayeredAngles {
  const sgn = abductionSign(side);
  const deg = Math.PI / 180;
  return {
    shoulder: sgn * 2 * deg * Math.sin(timeSec * 0.9),
    elbow: -sgn * 3 * deg * (0.5 + 0.5 * Math.sin(timeSec * 0.7 + 1.3)),
    wrist: 2 * deg * Math.sin(timeSec * 0.5 + 0.6),
  };
}

// --- FK matrices (plan section 5) ---
export const matIdentity = (): Mat2D => [1, 0, 0, 1, 0, 0];
export function matAbout(p: Pt, rad: number, translate?: Pt): Mat2D {
  const c = Math.cos(rad), s = Math.sin(rad);
  const tx = (translate?.x ?? 0) + p.x - (c * p.x - s * p.y);
  const ty = (translate?.y ?? 0) + p.y - (s * p.x + c * p.y);
  return [c, s, -s, c, tx, ty];
}
export function matMul(m: Mat2D, n: Mat2D): Mat2D {
  return [
    m[0] * n[0] + m[2] * n[1],
    m[1] * n[0] + m[3] * n[1],
    m[0] * n[2] + m[2] * n[3],
    m[1] * n[2] + m[3] * n[3],
    m[0] * n[4] + m[2] * n[5] + m[4],
    m[1] * n[4] + m[3] * n[5] + m[5],
  ];
}
export const matApply = (m: Mat2D, p: Pt): Pt => ({
  x: m[0] * p.x + m[2] * p.y + m[4],
  y: m[1] * p.x + m[3] * p.y + m[5],
});

/** FK chain: upper about S, fore = upper * about(E), hand = fore * about(W).
 *  Angles are relative joint angles; shoulderTranslate moves the whole arm
 *  with the solved shoulder (breathing/lift) without deforming layers. */
export function layeredFk(
  joints: { s: Pt; e: Pt; w: Pt },
  a: LayeredAngles,
  shoulderTranslate: Pt = { x: 0, y: 0 },
): { upper: Mat2D; fore: Mat2D; hand: Mat2D } {
  const upper = matAbout(joints.s, a.shoulder, shoulderTranslate);
  const fore = matMul(upper, matAbout(joints.e, a.elbow));
  const hand = matMul(fore, matAbout(joints.w, a.wrist));
  return { upper, fore, hand };
}

// --- Import-time cutting (plan section 2) ---
export interface RgbaImage { data: Uint8ClampedArray; width: number; height: number }

const smooth01 = (v: number) => { const t = clamp(v, 0, 1); return t * t * (3 - 2 * t); };

function projT(p: Pt, a: Pt, b: Pt): number {
  const dx = b.x - a.x, dy = b.y - a.y;
  const len2 = dx * dx + dy * dy || 1;
  return ((p.x - a.x) * dx + (p.y - a.y) * dy) / len2;
}

/**
 * Cut the arm cutout into upper/fore/hand RGBA layers.
 * Base assignment by perpendicular cut lines through E and W (projection
 * along the bone polyline S-E-W-tip). Joint caps: pixels within
 * 1.05*halfWidth of E belong to BOTH upper and fore; likewise W for
 * fore/hand; S cap stays in upper. The duplicated cap copy feathers out
 * over 4px at the cap rim and is colour-matched 15% toward the cap mean,
 * hiding sleeve texture seams. Alpha comes from the source cutout.
 */
export function cutArmLayers(
  src: RgbaImage,
  mask: Uint8ClampedArray,
  joints: { s: Pt; e: Pt; w: Pt; tip: Pt },
  halfWidths: { upper: number; fore: number; hand: number },
): { upper: RgbaImage; fore: RgbaImage; hand: RgbaImage; capRadii: { s: number; e: number; w: number } } {
  const { width: W, height: H } = src;
  const mk = (): RgbaImage => ({ data: new Uint8ClampedArray(W * H * 4), width: W, height: H });
  const upper = mk(), fore = mk(), hand = mk();
  const capS = halfWidths.upper * 1.05;
  const capE = Math.min(halfWidths.upper, halfWidths.fore) * 1.05; // narrower segment at the joint: no disc bulge
  const capW = Math.min(halfWidths.fore, halfWidths.hand) * 1.05;
  const FEATHER = 4;

  // Cap mean colours for colour matching.
  const capMean = (c: Pt, r: number): [number, number, number] => {
    let sr = 0, sg = 0, sb = 0, n = 0;
    const x0 = Math.max(0, Math.floor(c.x - r)), x1 = Math.min(W - 1, Math.ceil(c.x + r));
    const y0 = Math.max(0, Math.floor(c.y - r)), y1 = Math.min(H - 1, Math.ceil(c.y + r));
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const i = y * W + x;
      if (mask[i] < 8 || Math.hypot(x - c.x, y - c.y) > r) continue;
      sr += src.data[i * 4]; sg += src.data[i * 4 + 1]; sb += src.data[i * 4 + 2]; n++;
    }
    return n ? [sr / n, sg / n, sb / n] : [0, 0, 0];
  };
  const meanE = capMean(joints.e, capE);
  const meanW = capMean(joints.w, capW);

  const put = (dst: RgbaImage, i: number, alphaScale: number, mean?: [number, number, number]) => {
    const o = i * 4;
    const mixAmt = mean ? 0.15 * (1 - alphaScale) : 0;
    dst.data[o] = src.data[o] * (1 - mixAmt) + (mean?.[0] ?? 0) * mixAmt;
    dst.data[o + 1] = src.data[o + 1] * (1 - mixAmt) + (mean?.[1] ?? 0) * mixAmt;
    dst.data[o + 2] = src.data[o + 2] * (1 - mixAmt) + (mean?.[2] ?? 0) * mixAmt;
    dst.data[o + 3] = src.data[o + 3] * alphaScale;
  };

  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const i = y * W + x;
      if (mask[i] < 8 || src.data[i * 4 + 3] < 8) continue;
      const p = { x, y };
      const tSE = projT(p, joints.s, joints.e);
      const tEW = projT(p, joints.e, joints.w);
      // Base segment by perpendicular cuts through E and W.
      const base: 'upper' | 'fore' | 'hand' = tSE < 1 ? 'upper' : tEW < 1 ? 'fore' : 'hand';
      const dE = Math.hypot(x - joints.e.x, y - joints.e.y);
      const dW = Math.hypot(x - joints.w.x, y - joints.w.y);
      if (base === 'upper') put(upper, i, 1);
      else if (base === 'fore') put(fore, i, 1);
      else put(hand, i, 1);
      // Duplicated joint caps in the neighbouring segment, feathered rim.
      if (base !== 'upper' && dE < capE) put(upper, i, smooth01((capE - dE) / FEATHER), meanE);
      if (base !== 'fore' && dE < capE) put(fore, i, smooth01((capE - dE) / FEATHER), meanE);
      if (base !== 'fore' && dW < capW) put(fore, i, smooth01((capW - dW) / FEATHER), meanW);
      if (base !== 'hand' && dW < capW) put(hand, i, smooth01((capW - dW) / FEATHER), meanW);
    }
  }
  return { upper, fore, hand, capRadii: { s: capS, e: capE, w: capW } };
}

// --- Body patch inpaint (plan section 3, local simple route) ---
/**
 * Dilate the arm mask by `dilatePx` (default 6) and fill the hole from the
 * nearest exterior pixel (multi-source BFS = nearest-neighbour diffusion).
 * Good for simple backgrounds / solid clothing; complex clothing should use
 * the uploaded-patch fallback. Returns a full-frame RGBA patch layer whose
 * alpha is 255 only inside the dilated hole.
 */
export function inpaintBodyPatch(src: RgbaImage, mask: Uint8ClampedArray, dilatePx = 6): RgbaImage {
  const { width: W, height: H } = src;
  const N = W * H;
  const dist = new Float32Array(N).fill(Infinity);
  const nearest = new Int32Array(N).fill(-1);
  const queue: number[] = [];
  for (let i = 0; i < N; i++) {
    if (mask[i] < 8) { dist[i] = 0; nearest[i] = i; queue.push(i); }
  }
  for (let q = 0; q < queue.length; q++) {
    const i = queue[q];
    const x = i % W, y = (i / W) | 0;
    const nd = dist[i] + 1;
    const visit = (j: number) => {
      if (nd < dist[j]) { dist[j] = nd; nearest[j] = nearest[i]; queue.push(j); }
    };
    if (x > 0) visit(i - 1);
    if (x < W - 1) visit(i + 1);
    if (y > 0) visit(i - W);
    if (y < H - 1) visit(i + W);
  }
  // Distance to the mask itself: patch covers mask dilated by dilatePx only.
  const maskDist = new Float32Array(N).fill(Infinity);
  const mq: number[] = [];
  for (let i = 0; i < N; i++) if (mask[i] >= 8) { maskDist[i] = 0; mq.push(i); }
  for (let q = 0; q < mq.length; q++) {
    const i = mq[q];
    if (maskDist[i] >= dilatePx) continue;
    const x = i % W, y = (i / W) | 0, nd = maskDist[i] + 1;
    const visit = (j: number) => { if (nd < maskDist[j]) { maskDist[j] = nd; mq.push(j); } };
    if (x > 0) visit(i - 1);
    if (x < W - 1) visit(i + 1);
    if (y > 0) visit(i - W);
    if (y < H - 1) visit(i + W);
  }
  const out: RgbaImage = { data: new Uint8ClampedArray(N * 4), width: W, height: H };
  const filled = new Uint8Array(N);
  for (let i = 0; i < N; i++) {
    if (maskDist[i] > dilatePx || nearest[i] < 0) continue;
    const s = nearest[i] * 4, o = i * 4;
    out.data[o] = src.data[s];
    out.data[o + 1] = src.data[s + 1];
    out.data[o + 2] = src.data[s + 2];
    out.data[o + 3] = 255;
    filled[i] = 1;
  }

  // Nearest-exterior fill alone creates hard Voronoi streaks on gradients,
  // shadows and textured backgrounds — the "torn scar" left behind where the
  // rest arm was erased. Diffuse interior colours against their boundary
  // (Gauss-Seidel) so gradients continue smoothly across the removed arm.
  const iterations = 16;
  for (let iter = 0; iter < iterations; iter++) {
    for (let y = 1; y < H - 1; y++) {
      const row = y * W;
      for (let x = 1; x < W - 1; x++) {
        const i = row + x;
        if (!filled[i]) continue;
        let sr = 0, sg = 0, sb = 0, cnt = 0;
        for (const ni of [i - 1, i + 1, i - W, i + W]) {
          if (!filled[ni]) continue;
          const o = ni * 4;
          sr += out.data[o]; sg += out.data[o + 1]; sb += out.data[o + 2]; cnt++;
        }
        if (cnt < 2) continue;
        const o = i * 4;
        out.data[o] = sr / cnt;
        out.data[o + 1] = sg / cnt;
        out.data[o + 2] = sb / cnt;
      }
    }
  }
  return out;
}

// --- Drawing (plan section 5) ---
export interface LayeredArmCanvases {
  upper: CanvasImageSource; fore: CanvasImageSource; hand: CanvasImageSource;
  joints: { s: Pt; e: Pt; w: Pt }; // canvas px, same space as layer origins
  origin: Pt; // roi origin the layer canvases are drawn at in rest pose
}

/** Draw upper -> fore -> hand with FK matrices. Body patch is drawn by the
 *  caller (inpaintArmRestFootprint) before this, back-to-front. */
export function drawLayeredArm(
  ctx: CanvasRenderingContext2D,
  layers: LayeredArmCanvases,
  angles: LayeredAngles,
  opts: { showHand?: boolean; shoulderTranslate?: Pt } = {},
): void {
  const fk = layeredFk(layers.joints, angles, opts.shoulderTranslate);
  const drawPart = (img: CanvasImageSource, m: Mat2D) => {
    ctx.save();
    ctx.transform(m[0], m[1], m[2], m[3], m[4], m[5]);
    ctx.drawImage(img, layers.origin.x, layers.origin.y);
    ctx.restore();
  };
  drawPart(layers.upper, fk.upper);
  drawPart(layers.fore, fk.fore);
  if (opts.showHand !== false) drawPart(layers.hand, fk.hand);
}
