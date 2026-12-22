// 2D neck articulation for the NON-3D head path.
//
// Problem: with the 3D head sphere off, the head is just part of the portrait,
// so it only moves with the whole-body shear/bob. The ocular system, however,
// already produces a rich head choreography (idle wandering, micro-nods,
// phrase turns, emphasis nods, expressive tilt) as `headYaw/headPitch/
// headTiltRad`, and the eyes even counter-rotate against it (VOR). With 3D off
// that choreography was discarded: the eyes compensated for a head that never
// moved. The grounded body transform also has no rotation, so a head could not
// tilt at all.
//
// This module makes that motion visible: after the subject is composited, the
// head rows are moved as a rigid piece (translation + rotation about the
// cervical pivot) and the transform fades to nothing down the neck, so the neck
// bends continuously instead of the head sliding like a sticker. Because it
// acts on the finished composite, the eyes, mouth and brows move with the head.
//
// It is NOT a perspective head turn (that is what the 3D head layer is for):
// yaw/pitch become a small slide, roll becomes a true tilt about the neck.
//
// Pure maths first (unit-tested), canvas drawing last.

import { computeHeadPoseTransform } from './headPoseTransform';

export type Mat = [number, number, number, number, number, number];

export const IDENTITY: Mat = [1, 0, 0, 1, 0, 0];

/** m * n: apply n first, then m (canvas setTransform convention: x' = a x + c y + e). */
export function matMul(m: Mat, n: Mat): Mat {
  return [
    m[0] * n[0] + m[2] * n[1],
    m[1] * n[0] + m[3] * n[1],
    m[0] * n[2] + m[2] * n[3],
    m[1] * n[2] + m[3] * n[3],
    m[0] * n[4] + m[2] * n[5] + m[4],
    m[1] * n[4] + m[3] * n[5] + m[5],
  ];
}

export function matInvert(m: Mat): Mat | null {
  const det = m[0] * m[3] - m[1] * m[2];
  if (!Number.isFinite(det) || Math.abs(det) < 1e-12) return null;
  const id = 1 / det;
  const a = m[3] * id;
  const b = -m[1] * id;
  const c = -m[2] * id;
  const d = m[0] * id;
  return [a, b, c, d, -(a * m[4] + c * m[5]), -(b * m[4] + d * m[5])];
}

export function matApply(m: Mat, x: number, y: number): { x: number; y: number } {
  return { x: m[0] * x + m[2] * y + m[4], y: m[1] * x + m[3] * y + m[5] };
}

/** Rotation by `rot` about (px, py), then translation (tx, ty). */
export function rigidAbout(tx: number, ty: number, rot: number, px: number, py: number): Mat {
  const c = Math.cos(rot);
  const s = Math.sin(rot);
  // x' = px + c (x-px) - s (y-py) + tx ; y' = py + s (x-px) + c (y-py) + ty
  return [c, s, -s, c, px - c * px + s * py + tx, py - s * px - c * py + ty];
}

// ------------------------------------------------------------- drive mapping

/** Raw head drive in radians (same sources and sign convention as the 3D path). */
export interface HeadDrive {
  yaw: number;
  pitch: number;
  roll: number;
}

export interface ArticulationGeometry {
  eyeSpan: number;
  chinSpan: number;
  /** Portrait size scale (px). */
  size: number;
}

/** Head transform in logical pixels / radians (rotation about the pivot, then slide). */
export interface ArticulationParams {
  tx: number;
  ty: number;
  rot: number;
}

/** Soft saturation: linear near 0, asymptotes to ±lim (no hard clipping kinks). */
export function softLimit(x: number, lim: number): number {
  if (!(lim > 0)) return 0;
  return lim * Math.tanh(x / lim);
}

/** Per-axis safe ranges as a fraction of the portrait size. */
export const ARTICULATION_LIMITS = {
  shiftFrac: 0.016,
  maxRot: 0.07,
} as const;

/**
 * Nods are the strongest head cue in speech, but the legacy vertical calibration was
 * made for sliding the face interior against a fixed silhouette: applied to the whole
 * head it is too timid (measured on the real ocular choreography: 95th percentile of
 * only ~1.6px at 768px, i.e. invisible). Scaled up here, still bounded by `shiftFrac`.
 */
export const VERTICAL_GAIN = 1.8;

/**
 * Map a head drive to a 2D head transform. The yaw/pitch/roll gains are the
 * calibrations already used by the legacy 2D head model (`headPoseTransform`),
 * so the amount of motion matches what the author tuned for a flat portrait.
 */
export function mapHeadDrive(
  drive: HeadDrive,
  geom: ArticulationGeometry,
  gain: number
): ArticulationParams {
  const g = Math.max(0, Math.min(1.5, gain));
  if (g <= 0) return { tx: 0, ty: 0, rot: 0 };
  const t = computeHeadPoseTransform({
    yaw: drive.yaw,
    pitch: drive.pitch,
    roll: drive.roll,
    eyeSpan: geom.eyeSpan,
    chinSpan: geom.chinSpan,
    size: geom.size,
    hasProfileYaw: false,
    perspHeadSin: 0,
    absHeadSin: 0,
    absHeadCos: 1,
  });
  const lim = geom.size * ARTICULATION_LIMITS.shiftFrac;
  return {
    tx: softLimit(t.headTx * g, lim),
    ty: softLimit(t.headTy * g * VERTICAL_GAIN, lim),
    rot: softLimit(t.headRot * g, ARTICULATION_LIMITS.maxRot),
  };
}

// -------------------------------------------------------------- smoothing

export interface ArticulationSmoother {
  tx: number;
  ty: number;
  rot: number;
  t: number;
  init: boolean;
}

export function createArticulationSmoother(): ArticulationSmoother {
  return { tx: 0, ty: 0, rot: 0, t: -1, init: false };
}

/**
 * Critically-damped-style low pass (tau ~55 ms, like the 3D pose smoother).
 * Same-time calls (another render target) are idempotent; rewinds, seeks and
 * long gaps snap instead of easing across the jump.
 */
export function smoothArticulation(
  s: ArticulationSmoother,
  target: ArticulationParams,
  timeSec: number,
  tau = 0.055
): ArticulationParams {
  if (!s.init || !Number.isFinite(timeSec)) {
    s.tx = target.tx; s.ty = target.ty; s.rot = target.rot; s.t = timeSec; s.init = true;
    return { tx: s.tx, ty: s.ty, rot: s.rot };
  }
  const dt = timeSec - s.t;
  if (Math.abs(dt) <= 0.0005) return { tx: s.tx, ty: s.ty, rot: s.rot };
  if (dt < -0.0005 || dt > 0.5) {
    s.tx = target.tx; s.ty = target.ty; s.rot = target.rot; s.t = timeSec;
    return { tx: s.tx, ty: s.ty, rot: s.rot };
  }
  const a = 1 - Math.exp(-dt / tau);
  s.tx += (target.tx - s.tx) * a;
  s.ty += (target.ty - s.ty) * a;
  s.rot += (target.rot - s.rot) * a;
  s.t = timeSec;
  return { tx: s.tx, ty: s.ty, rot: s.rot };
}

// ------------------------------------------------------------ pivot / band

export interface PivotInput {
  width: number;
  height: number;
  le: { x: number; y: number };
  re: { x: number; y: number };
  chin: { x: number; y: number };
  mouthCenterX: number;
  throat?: { x: number; y: number } | null;
  /** Body-rig neck anchor X (0..1000), if any. */
  rigNeckX?: number | null;
  eyeSpan: number;
  /** Profile yaw (deg) used by the 3D path's pivot placement; 0 when frontal. */
  profileYawDeg?: number;
  /** User-set cervical pivot (0..1000), overrides the derived one. */
  pivotXOverride?: number | null;
  pivotYOverride?: number | null;
}

/**
 * Cervical hinge (skull base / jaw angle). Mirrors the default derivation in
 * `resolveRestingHeadSphereGeometry` so the 2D and 3D heads pivot about the same
 * point, and honours the user-set `headSphere.pivotX/pivotY`.
 */
export function computeArticulationPivot(i: PivotInput): { x: number; y: number; faceH: number } {
  const eyeMidX = (i.le.x + i.re.x) * 0.5;
  const eyeMidY = (i.le.y + i.re.y) * 0.5;
  const faceH = Math.max(36, i.chin.y - eyeMidY, i.eyeSpan * 0.85);
  const yawDeg = i.profileYawDeg ?? 0;
  const hasProfileYaw = Math.abs(yawDeg) > 1;
  const sinY = hasProfileYaw ? Math.sin((yawDeg * Math.PI) / 180) : 0;
  const absSin = Math.abs(sinY);

  const headCx = (eyeMidX + i.mouthCenterX) * 0.5 - sinY * faceH * 0.14;
  let x = headCx - sinY * faceH * 0.28;
  let y = Math.max(eyeMidY + faceH * 0.45, Math.min(i.chin.y - 4, i.chin.y - faceH * 0.1));
  if (typeof i.rigNeckX === 'number') {
    const rigNx = (i.rigNeckX / 1000) * i.width;
    x = x * (0.48 + 0.22 * absSin) + rigNx * (0.52 - 0.22 * absSin);
  } else if (i.throat) {
    x = x * (0.65 + 0.15 * absSin) + i.throat.x * (0.35 - 0.15 * absSin);
  }
  if (typeof i.pivotXOverride === 'number') x = (i.pivotXOverride / 1000) * i.width;
  if (typeof i.pivotYOverride === 'number') y = (i.pivotYOverride / 1000) * i.height;
  return { x, y, faceH };
}

export interface ArticulationBand {
  /** Rows above this follow the head fully. */
  top: number;
  /** Rows below this do not move at all. */
  bottom: number;
}

/** Neck band: starts at the jaw, ends near the shoulder line. */
export function computeArticulationBand(
  pivotY: number,
  chinY: number,
  faceH: number,
  height: number
): ArticulationBand | null {
  const top = Math.max(pivotY + faceH * 0.12, chinY);
  const bottom = Math.min(height * 0.985, chinY + faceH * 0.95);
  if (!(bottom - top >= faceH * 0.3)) return null;
  return { top, bottom };
}

/** 1 above `top`, 0 below `bottom`, smootherstep in between. */
export function articulationWeight(y: number, band: ArticulationBand): number {
  if (y <= band.top) return 1;
  if (y >= band.bottom) return 0;
  const t = (y - band.top) / (band.bottom - band.top);
  return 1 - t * t * t * (t * (t * 6 - 15) + 10);
}

/** True when the source art has an opaque background (no subject cutout). */
export function hasOpaqueBackground(
  pixels: ArrayLike<number> | null | undefined,
  width: number,
  height: number
): boolean {
  if (!pixels || width < 8 || height < 8) return false;
  const pts: Array<[number, number]> = [
    [2, 2], [width - 3, 2], [width >> 1, 2],
    [2, Math.floor(height * 0.3)], [width - 3, Math.floor(height * 0.3)],
  ];
  for (const [x, y] of pts) {
    if ((pixels[(y * width + x) * 4 + 3] ?? 0) < 250) return false;
  }
  return true;
}

// ----------------------------------------------------------------- drawing

type Canvas2D = HTMLCanvasElement;

let _snap: Canvas2D | null = null;
let _snapCtx: CanvasRenderingContext2D | null = null;

/** Below this the motion is invisible: skip all work (also keeps rest exact). */
const MIN_SHIFT_PX = 0.2;
const MIN_ROT = 0.0006;
const SLICE_DEV_PX = 2;

export interface ApplyArticulationInput {
  /** Output context with the body transform applied (subject only; backdrop is composited later). */
  ctx: CanvasRenderingContext2D;
  /** Override the current transform (tests / non-standard contexts). */
  ctm?: Mat;
  pivot: { x: number; y: number };
  band: ArticulationBand;
  params: ArticulationParams;
  /** Opaque photo background: keep a static copy underneath so border wedges never show through. */
  opaqueBackground: boolean;
  createCanvas?: (w: number, h: number) => Canvas2D;
}

export function currentMatrix(ctx: CanvasRenderingContext2D): Mat {
  const t = (ctx as unknown as { getTransform?: () => DOMMatrix }).getTransform?.()
    ?? (ctx as unknown as { currentTransform?: DOMMatrix }).currentTransform;
  if (!t) return IDENTITY;
  return [t.a, t.b, t.c, t.d, t.e, t.f];
}

/**
 * Bend the head about the neck. Rows above the band move rigidly; rows inside it
 * follow a smoothly decaying fraction of the same transform; rows below stay.
 * Returns false when nothing was drawn.
 *
 * Exact for transforms without rotation (the grounded/miniature body transform:
 * rows stay horizontal on screen). With a rotated body transform (macro close-up)
 * it declines rather than smearing rows.
 */
export function applyHeadArticulation2D(inp: ApplyArticulationInput): boolean {
  const { ctx, pivot, band, params } = inp;
  if (
    Math.hypot(params.tx, params.ty) < MIN_SHIFT_PX &&
    Math.abs(params.rot) < MIN_ROT
  ) {
    return false;
  }
  const canvas = ctx.canvas;
  const cw = canvas.width;
  const ch = canvas.height;
  if (!(cw > 0 && ch > 0)) return false;

  const M = inp.ctm ?? currentMatrix(ctx);
  const Minv = matInvert(M);
  if (!Minv || Math.abs(M[1]) > 1e-4) return false; // rotated rows: decline

  const make = inp.createCanvas ?? ((w: number, h: number) => {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    return c;
  });
  if (!_snap || _snap.width !== cw || _snap.height !== ch) {
    _snap = make(cw, ch);
    _snapCtx = _snap.getContext('2d');
  }
  if (!_snap || !_snapCtx) return false;

  // Snapshot of the composited subject (device pixels).
  _snapCtx.setTransform(1, 0, 0, 1, 0, 0);
  _snapCtx.globalCompositeOperation = 'source-over';
  _snapCtx.globalAlpha = 1;
  _snapCtx.clearRect(0, 0, cw, ch);
  _snapCtx.drawImage(canvas, 0, 0);

  // Device rows of the band edges (rows are horizontal on screen: b == 0).
  const yTopDev = matApply(M, 0, band.top).y;
  const yBotDev = matApply(M, 0, band.bottom).y;
  const hi = Math.max(0, Math.min(ch, Math.ceil(Math.max(yTopDev, yBotDev)) + SLICE_DEV_PX));
  const topEdge = Math.max(0, Math.min(ch, Math.ceil(Math.min(yTopDev, yBotDev))));
  if (hi <= 0) return false;

  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalCompositeOperation = 'source-over';
  ctx.globalAlpha = 1;
  ctx.imageSmoothingEnabled = true;

  // Everything above the band bottom is redrawn from the snapshot.
  ctx.clearRect(0, 0, cw, hi);
  if (inp.opaqueBackground) {
    // Static backing: only ever visible in the thin wedges a rotated opaque photo leaves at its border.
    ctx.drawImage(_snap, 0, 0, cw, hi, 0, 0, cw, hi);
  }

  const transformFor = (w: number): Mat => {
    const T = rigidAbout(params.tx * w, params.ty * w, params.rot * w, pivot.x, pivot.y);
    return matMul(M, matMul(T, Minv)); // device -> device
  };

  // Rows fully in the head: one rigid draw. It runs one slice PAST the band top so the
  // first band rows land on solid pixels: two abutting rotated edges each carry a
  // half-covered anti-aliased fringe, and composited side by side they leave a
  // see-through line. Overlapping, the later slices cover that fringe.
  if (topEdge > 0) {
    const D = transformFor(1);
    const headRows = Math.min(ch, topEdge + SLICE_DEV_PX + 1);
    ctx.setTransform(D[0], D[1], D[2], D[3], D[4], D[5]);
    ctx.drawImage(_snap, 0, 0, cw, headRows, 0, 0, cw, headRows);
  }

  // Neck band: thin rows, each with its own fraction of the transform. Rows
  // overlap by one device pixel so no cracks open between rows.
  for (let y = topEdge; y < hi; y += SLICE_DEV_PX) {
    const h = Math.min(SLICE_DEV_PX + 1, ch - y);
    if (h <= 0) break;
    const yLogical = matApply(Minv, 0, y + SLICE_DEV_PX * 0.5).y;
    const w = articulationWeight(yLogical, band);
    const D = transformFor(w);
    ctx.setTransform(D[0], D[1], D[2], D[3], D[4], D[5]);
    ctx.drawImage(_snap, 0, y, cw, h, 0, y, cw, h);
  }

  ctx.restore();
  return true;
}
