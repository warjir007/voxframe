// Forearm-only rigid rig v2 (arm-rig-plan-v2): upper arm/shoulder stay part
// of the static photo; only forearm+hand rotate about the elbow as rigid
// layers (wrist still). Elbow joint cap first; optional soft strip at half
// angle if the cap shows a bump. Layers render even at rest (rest = photo).
import { clamp, minJerk, matAbout, type ArmSide, type Pt, type RgbaImage } from './layeredArm';
import type { Mat2D } from './types';

export const FOREARM_SAFE_RANGE: [number, number] = [-15, 30]; // flexion degrees
export const FOREARM_EASE_MS: [number, number] = [400, 700];

/** Flexion sign in canvas rotation: right arm flexes counter-clockwise. */
export const flexionSign = (side: ArmSide) => (side === 'right' ? 1 : -1); // = -abductionSign

export const clampForearmDeg = (deg: number, range: [number, number] = FOREARM_SAFE_RANGE) =>
  clamp(deg, range[0], range[1]);

/** Signed flexion degrees from rest forearm vector to a drag target. */
export function forearmDegFromTarget(
  side: ArmSide, elbow: Pt, restWrist: Pt, target: Pt,
  range: [number, number] = FOREARM_SAFE_RANGE,
): number {
  const ax = restWrist.x - elbow.x, ay = restWrist.y - elbow.y;
  const bx = target.x - elbow.x, by = target.y - elbow.y;
  if (Math.hypot(ax, ay) < 1 || Math.hypot(bx, by) < 1) return 0;
  const canvasDeg = Math.atan2(ax * by - ay * bx, ax * bx + ay * by) * 180 / Math.PI;
  return clampForearmDeg(canvasDeg * flexionSign(side), range);
}

/** Wrist position after rotating the forearm by flexion degrees. */
export function wristAfterForearm(side: ArmSide, elbow: Pt, restWrist: Pt, deg: number): Pt {
  const rad = clampForearmDeg(deg) * flexionSign(side) * Math.PI / 180;
  const dx = restWrist.x - elbow.x, dy = restWrist.y - elbow.y;
  const c = Math.cos(rad), s = Math.sin(rad);
  return { x: elbow.x + dx * c - dy * s, y: elbow.y + dx * s + dy * c };
}

/** Dragging elbow/wrist/hand node in anchor editor -> constrained wrist target.
 *  Elbow node drag is interpreted as pulling the forearm direction: the
 *  pointer offset from rest elbow rotates the forearm by the same vector. */
export function previewTargetFromNodeDrag(
  side: ArmSide, elbow: Pt, restWrist: Pt, node: 'elbow' | 'wrist' | 'hand',
  pointer: Pt, range: [number, number] = FOREARM_SAFE_RANGE,
): { deg: number; wrist: Pt } {
  const target = node === 'elbow'
    ? { x: restWrist.x + (pointer.x - elbow.x), y: restWrist.y + (pointer.y - elbow.y) }
    : pointer;
  const deg = forearmDegFromTarget(side, elbow, restWrist, target, range);
  return { deg, wrist: wristAfterForearm(side, elbow, restWrist, deg) };
}

/** Auto swing preview: rest -> max -> min -> rest, ease 400-700ms per leg. */
export function forearmSweepDeg(tMs: number, range: [number, number] = FOREARM_SAFE_RANGE, legMs = 550): number {
  const leg = clamp(legMs, FOREARM_EASE_MS[0], FOREARM_EASE_MS[1]);
  const stops = [0, range[1], range[0], 0];
  const idx = Math.min(2, Math.floor(Math.max(0, tMs) / leg));
  const u = minJerk((Math.max(0, tMs) - idx * leg) / leg);
  return stops[idx] + (stops[idx + 1] - stops[idx]) * u;
}
export const forearmSweepDurationMs = (legMs = 550) => clamp(legMs, 400, 700) * 3;

export interface EligibilityInput {
  side: ArmSide;
  elbow: Pt; wrist: Pt; handTip?: Pt;
  faceBox?: { x: number; y: number; w: number; h: number }; // 0..1000 space
  torsoSeg?: { a: Pt; b: Pt };
  visible: boolean; confidence: number;
  maskCoverage?: number; // 0..1 fraction of forearm segment covered by mask
}
export interface Eligibility { ok: boolean; reasons: string[] }

const distToSeg = (p: Pt, a: Pt, b: Pt) => {
  const dx = b.x - a.x, dy = b.y - a.y;
  const t = clamp(((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy || 1), 0, 1);
  return Math.hypot(p.x - (a.x + dx * t), p.y - (a.y + dy * t));
};

/** Eligibility: elbow/wrist/hand visible, not crossing face, not merged
 *  with torso. Fail -> explain and leave arm static (caller keeps fallback). */
export function checkForearmEligibility(inp: EligibilityInput): Eligibility {
  const reasons: string[] = [];
  if (!inp.visible || inp.confidence < 0.45) reasons.push('手臂可见度/置信度不足，肘腕可能被遮挡');
  const inFrame = (p: Pt) => p.x >= 20 && p.x <= 980 && p.y >= 20 && p.y <= 980;
  if (!inFrame(inp.elbow)) reasons.push('肘部不在画面内');
  if (!inFrame(inp.wrist)) reasons.push('腕部不在画面内');
  if (inp.handTip && !inFrame(inp.handTip)) reasons.push('手部超出画面');
  if (Math.hypot(inp.wrist.x - inp.elbow.x, inp.wrist.y - inp.elbow.y) < 60)
    reasons.push('前臂太短或肘腕重合，无法可靠旋转');
  if (inp.faceBox) {
    const f = inp.faceBox;
    const inFace = (p: Pt) => p.x > f.x && p.x < f.x + f.w && p.y > f.y && p.y < f.y + f.h;
    if (inFace(inp.elbow) || inFace(inp.wrist) || (inp.handTip && inFace(inp.handTip)))
      reasons.push('手臂横过面部，旋转会遮脸');
  }
  if (inp.torsoSeg) {
    if (distToSeg(inp.wrist, inp.torsoSeg.a, inp.torsoSeg.b) < 45)
      reasons.push('腕/手与躯干贴合，蒙版可能与身体粘连');
  }
  if (inp.maskCoverage !== undefined && inp.maskCoverage < 0.55)
    reasons.push('前臂蒙版覆盖不足，可能与衣服/物体粘连，请涂抹补齐');
  return { ok: reasons.length === 0, reasons };
}

// --- One-colour paint (add/erase) over a mask, stored as strokes ---
export interface PaintStroke { x: number; y: number; r: number; mode: 'add' | 'erase' } // 0..1000 space
export function applyPaintStrokes(
  mask: Uint8ClampedArray, width: number, height: number,
  strokes: PaintStroke[], roi: { x: number; y: number; scale: number },
): void {
  for (const s of strokes) {
    const cx = s.x * roi.scale - roi.x, cy = s.y * roi.scale - roi.y, r = s.r * roi.scale;
    const x0 = Math.max(0, Math.floor(cx - r)), x1 = Math.min(width - 1, Math.ceil(cx + r));
    const y0 = Math.max(0, Math.floor(cy - r)), y1 = Math.min(height - 1, Math.ceil(cy + r));
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      if (Math.hypot(x - cx, y - cy) <= r) mask[y * width + x] = s.mode === 'add' ? 255 : 0;
    }
  }
}

/**
 * Cut fore + hand rigid layers below the elbow. Elbow cap disc (1.05x half
 * width) included in fore layer; static upper arm remains in base photo.
 * Optional soft strip: band around elbow cut, alpha gradient, drawn at
 * half angle to hide cap bump/double edge.
 */
export function cutForearmLayers(
  src: RgbaImage, mask: Uint8ClampedArray,
  joints: { e: Pt; w: Pt }, halfWidths: { fore: number; hand: number },
): { fore: RgbaImage; hand: RgbaImage; strip: RgbaImage; capRadius: number } {
  const { width: W, height: H } = src;
  const mk = (): RgbaImage => ({ data: new Uint8ClampedArray(W * H * 4), width: W, height: H });
  const fore = mk(), hand = mk(), strip = mk();
  const cap = halfWidths.fore * 1.05;
  const stripW = Math.max(6, halfWidths.fore * 0.55);
  const dx = joints.w.x - joints.e.x, dy = joints.w.y - joints.e.y;
  const len2 = dx * dx + dy * dy || 1;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = y * W + x;
    if (mask[i] < 8 || src.data[i * 4 + 3] < 8) continue;
    const t = ((x - joints.e.x) * dx + (y - joints.e.y) * dy) / len2; // 0 elbow, 1 wrist
    const dE = Math.hypot(x - joints.e.x, y - joints.e.y);
    const put = (dst: RgbaImage, aScale: number) => {
      const o = i * 4;
      dst.data[o] = src.data[o]; dst.data[o + 1] = src.data[o + 1];
      dst.data[o + 2] = src.data[o + 2]; dst.data[o + 3] = src.data[o + 3] * aScale;
    };
    if (t < 0 && dE >= cap) continue; // above elbow: static photo owns it
    if (t < 1) put(fore, 1); else put(hand, 1);
    if (t >= 1 && Math.hypot(x - joints.w.x, y - joints.w.y) < halfWidths.hand * 1.05) put(fore, 0.85);
    // Soft strip across the elbow cut line.
    const along = t * Math.sqrt(len2);
    if (Math.abs(along) < stripW) {
      const a = 1 - Math.abs(along) / stripW;
      put(strip, a * a * 0.9);
    }
  }
  return { fore, hand, strip, capRadius: cap };
}

export interface ForearmCanvases {
  fore: CanvasImageSource; hand: CanvasImageSource; strip?: CanvasImageSource;
  elbow: Pt; origin: Pt;
}

/** Draw strip (half angle, if enabled) -> fore -> hand, all rigid about elbow. */
export function drawForearm(
  ctx: CanvasRenderingContext2D, layers: ForearmCanvases,
  side: ArmSide, deg: number, opts: { showHand?: boolean; softStrip?: boolean; range?: [number, number] } = {},
): void {
  const rad = clampForearmDeg(deg, opts.range) * flexionSign(side) * Math.PI / 180;
  const draw = (img: CanvasImageSource, m: Mat2D) => {
    ctx.save(); ctx.transform(m[0], m[1], m[2], m[3], m[4], m[5]);
    ctx.drawImage(img, layers.origin.x, layers.origin.y); ctx.restore();
  };
  if (opts.softStrip && layers.strip) draw(layers.strip, matAbout(layers.elbow, rad / 2));
  const m = matAbout(layers.elbow, rad);
  draw(layers.fore, m);
  if (opts.showHand !== false) draw(layers.hand, m); // wrist still: same matrix
}
