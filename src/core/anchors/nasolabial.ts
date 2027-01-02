// Nasolabial fold （法令纹） anchors + speech drive.
//
// The fold on each side is a 5-point polyline in 0..1000 landmark space,
// running from the nose wing (alar base) down to just lateral of the mouth
// corner. Points are user-draggable in the anchor editor (mouth region) and
// persisted inside the Avatar profile via FaceLandmarks, so the existing
// autosave covers them. Rendering converts the polyline into mouth-local
// normalised coordinates (|u|/mouthWidth, v/mouthWidth) and shades a soft
// crease along it, driven by speech corner/cheek movement and emotion.
import type { FaceLandmarks, NasolabialConfig, Point2D } from '../types';

export const NASOLABIAL_POINT_COUNT = 5;

export const DEFAULT_NASOLABIAL_CONFIG: NasolabialConfig = {
  enabled: false,
  depth: 1,
  width: 1,
  sensitivity: 1,
  restDepth: 0.25,
};

const clamp = (v: unknown, min: number, max: number, fallback: number): number =>
  typeof v === 'number' && Number.isFinite(v)
    ? Math.round(Math.max(min, Math.min(max, v)) * 1000) / 1000
    : fallback;

export function clampNasolabialConfig(raw: unknown): NasolabialConfig {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Partial<NasolabialConfig>;
  return {
    enabled: typeof r.enabled === 'boolean' ? r.enabled : DEFAULT_NASOLABIAL_CONFIG.enabled,
    depth: clamp(r.depth, 0, 2, DEFAULT_NASOLABIAL_CONFIG.depth),
    width: clamp(r.width, 0.4, 2.2, DEFAULT_NASOLABIAL_CONFIG.width),
    sensitivity: clamp(r.sensitivity, 0, 2, DEFAULT_NASOLABIAL_CONFIG.sensitivity),
    restDepth: clamp(r.restDepth, 0, 1, DEFAULT_NASOLABIAL_CONFIG.restDepth),
  };
}

export function getNasolabialConfig(lm: FaceLandmarks): NasolabialConfig {
  return clampNasolabialConfig(lm.nasolabialConfig);
}

/**
 * Mouth-local normalised fold shape (x = |u|/mouthWidth, y = v/mouthWidth,
 * origin at mouth centre, down positive), nose wing -> mouth corner.
 * Matches the legacy fixed crease geometry in mouthSkin.ts so auto-placed
 * anchors reproduce the previous look before the user drags them.
 */
export const NASOLABIAL_LOCAL_SHAPE: ReadonlyArray<{ x: number; y: number }> = [
  { x: 0.34, y: -0.55 },
  { x: 0.45, y: -0.41 },
  { x: 0.53, y: -0.27 },
  { x: 0.58, y: -0.1 },
  { x: 0.62, y: 0.06 },
];

const round1 = (v: number) => Math.round(Math.max(10, Math.min(990, v)) * 10) / 10;

/**
 * Auto-place both fold polylines from the mouth anchors: mouth centre and
 * width come from the corners/lips, so the fold hugs this face's proportions
 * instead of a generic template. The user then drags points onto the real
 * crease visible in the photo.
 */
export function deriveNasolabialAnchors(lm: FaceLandmarks): {
  nasolabialLeft: Point2D[];
  nasolabialRight: Point2D[];
  nasolabialAppleLeft: Point2D;
  nasolabialAppleRight: Point2D;
} {
  const cx = (lm.mouthLeft.x + lm.mouthRight.x) / 2;
  const cy = (lm.upperLip.y + lm.lowerLip.y) / 2;
  const mw = Math.max(
    20,
    Math.hypot(lm.mouthRight.x - lm.mouthLeft.x, lm.mouthRight.y - lm.mouthLeft.y),
  );
  const theta = Math.atan2(lm.mouthRight.y - lm.mouthLeft.y, lm.mouthRight.x - lm.mouthLeft.x);
  const cosT = Math.cos(theta);
  const sinT = Math.sin(theta);
  const side = (sign: number): Point2D[] =>
    NASOLABIAL_LOCAL_SHAPE.map((p) => {
      const u = sign * p.x * mw;
      const v = p.y * mw;
      return {
        x: round1(cx + u * cosT - v * sinT),
        y: round1(cy + u * sinT + v * cosT),
      };
    });
  // Apple-cheek anchor (from Claude smile-lines patch): below/outward of the
  // eye, level with the upper fold, so the malar bulge rises clear of the
  // crease. Computed in mouth-local space so a tilted mouth rotates it too.
  const apple = (eye: Point2D, sign: number): Point2D => {
    const dx = eye.x - cx;
    const dy = eye.y - cy;
    const u = dx * cosT + dy * sinT + sign * 0.12 * mw;
    const v = -0.52 * mw;
    return {
      x: round1(cx + u * cosT - v * sinT),
      y: round1(cy + u * sinT + v * cosT),
    };
  };
  return {
    nasolabialLeft: side(-1),
    nasolabialRight: side(1),
    nasolabialAppleLeft: apple(lm.leftEye, -1),
    nasolabialAppleRight: apple(lm.rightEye, 1),
  };
}

export function sanitizeNasolabialApple(raw: unknown): Point2D | undefined {
  if (
    raw &&
    typeof raw === 'object' &&
    typeof (raw as Point2D).x === 'number' &&
    typeof (raw as Point2D).y === 'number' &&
    Number.isFinite((raw as Point2D).x) &&
    Number.isFinite((raw as Point2D).y)
  ) {
    return { x: round1((raw as Point2D).x), y: round1((raw as Point2D).y) };
  }
  return undefined;
}

export function sanitizeNasolabialPoints(raw: unknown): Point2D[] {
  if (!Array.isArray(raw)) return [];
  const out: Point2D[] = [];
  for (const val of raw) {
    if (out.length >= NASOLABIAL_POINT_COUNT) break;
    if (
      val &&
      typeof val === 'object' &&
      typeof (val as Point2D).x === 'number' &&
      typeof (val as Point2D).y === 'number' &&
      Number.isFinite((val as Point2D).x) &&
      Number.isFinite((val as Point2D).y)
    ) {
      out.push({ x: round1((val as Point2D).x), y: round1((val as Point2D).y) });
    }
  }
  return out.length >= 2 ? out : [];
}

/**
 * Speech drive for the anchored fold, 0..~1.6. The fold deepens when the
 * mouth corners pull out/up (spread, smile), the cheeks lift, and during
 * open vowels; it relaxes on round/pucker shapes. `restDepth` keeps a faint
 * fold at idle so the anchored line does not pop in only while speaking.
 */
export function nasolabialSpeechDrive(input: {
  openness: number;
  spread: number;
  roundness: number;
  cheekLift?: number;
  emotionSmile?: number;
  config: NasolabialConfig;
}): number {
  const { config } = input;
  if (!config.enabled || config.depth <= 0) return 0;
  const posSpread = Math.max(0, Math.min(1, input.spread));
  const open = Math.max(0, Math.min(1, input.openness));
  const round = Math.max(0, Math.min(1, input.roundness));
  const cheek = Math.max(0, Math.min(1.5, input.cheekLift ?? 0));
  const smile = Math.max(0, Math.min(1, input.emotionSmile ?? 0));
  const speech =
    posSpread * 0.85 + open * 0.4 + cheek * 0.45 + smile * 0.55 - round * 0.3;
  const driven = Math.max(0, speech) * config.sensitivity;
  return Math.min(1.6, (config.restDepth * 0.35 + driven) * config.depth);
}

// ---------------------------------------------------------------------------
// Cheek-mesh displacement + shade (integrated from Claude smile-lines patch).
//
// The anchored crease shading in mouthSkin.ts stays the single writer of the
// dark fold line; this layer adds what shading alone cannot: tissue motion.
// The apple cheek bulges up/out and brightens, fold tissue moves out/up, and
// a ridge highlight sits on the cheek side of the fold. Its own fold-line
// darkening is deliberately small (-0.03 vs Claude's -0.19) so the two do
// not double-darken. Driven by nasolabialSpeechDrive (spread/open/cheek/
// emotion minus roundness, already scaled by depth/sensitivity/restDepth),
// not a separate smile lift, so one config/drive governs the whole fold.
export interface NasoCheekGrid {
  count: number;
  /** Vertex position in mouth-local px (u right, v down). */
  vertex: (i: number) => [number, number];
  /** 0 where the mesh must stay put (ROI edge, eyes). */
  pin: ArrayLike<number>;
  dispU: Float32Array;
  dispV: Float32Array;
  shade: Float32Array;
}

export interface NasoCheekSide {
  /** Fold polyline in mouth-local px, nose wing -> mouth corner. */
  fold: Point2D[];
  /** Apple-cheek anchor in mouth-local px. */
  apple: Point2D;
  /** -1 image-left, +1 image-right (outward direction). */
  out: -1 | 1;
  /** Far-side yaw attenuation, 0..1 (default 1). */
  gain?: number;
}

function foldSegment(px: number, py: number, a: Point2D, b: Point2D) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const t = Math.max(0, Math.min(1, ((px - a.x) * dx + (py - a.y) * dy) / (dx * dx + dy * dy || 1)));
  const x = a.x + dx * t;
  const y = a.y + dy * t;
  return { d: Math.hypot(px - x, py - y), x, t };
}

export function applyNasolabialCheekMesh(
  grid: NasoCheekGrid,
  sides: NasoCheekSide[],
  mouthWidth: number,
  drive: number,
  widthMul = 1,
): void {
  if (!(drive > 0.005) || !(mouthWidth > 0)) return;
  const w = mouthWidth;
  const foldScale = 0.7 + 0.3 * Math.max(0.4, Math.min(2.2, widthMul));
  for (let i = 0; i < grid.count; i++) {
    const pin = Math.min(1, grid.pin[i]);
    if (pin <= 0.001) continue;
    const [u, v] = grid.vertex(i);
    for (const side of sides) {
      const gain = Math.max(0, Math.min(1, side.gain ?? 1));
      if (gain <= 0.001 || side.fold.length < 2) continue;
      const lift = drive * gain;
      // Apple cheek: a soft round bulge that rises and catches light.
      const bulge = Math.exp(
        -(((u - side.apple.x) ** 2 + (v - side.apple.y) ** 2) / (w * 0.23) ** 2),
      );
      // Fold: nearest point on the polyline, weighted strongest mid-fold.
      let nearD = Infinity;
      let nearX = 0;
      let along = 0;
      const segs = side.fold.length - 1;
      for (let sIdx = 0; sIdx < segs; sIdx++) {
        const seg = foldSegment(u, v, side.fold[sIdx], side.fold[sIdx + 1]);
        if (seg.d < nearD) {
          nearD = seg.d;
          nearX = seg.x;
          const tGlobal = (sIdx + seg.t) / segs;
          along = 0.4 + 0.6 * (1 - Math.abs(2 * tGlobal - 1));
        }
      }
      const move = Math.exp(-((nearD / (w * 0.2 * foldScale)) ** 2)) * along;
      const line = Math.exp(-((nearD / (w * 0.09 * foldScale)) ** 2)) * along;
      // The cheek side of the fold is the side away from the nose.
      const ridge =
        Math.exp(-(((nearD - w * 0.13 * foldScale) / (w * 0.09 * foldScale)) ** 2)) *
        along *
        ((u - nearX) * side.out > 0 ? 1 : 0);
      grid.dispU[i] += side.out * w * (0.012 * bulge + 0.028 * move) * lift * pin;
      grid.dispV[i] -= w * (0.055 * bulge + 0.035 * move) * lift * pin;
      grid.shade[i] += (0.08 * bulge + 0.05 * ridge - 0.03 * line) * lift * pin;
    }
  }
}
