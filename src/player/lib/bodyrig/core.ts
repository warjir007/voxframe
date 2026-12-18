// Split from bodyRigEngine.ts (behaviour-preserving modularization): core responsibility.
import { R } from './state';
import { FingerGroup, HandJointAnglesDeg, Point2D } from '../../../core/types';

export const FINGER_GROUP_ORDER: FingerGroup[] = ['thumb', 'index', 'middle', 'ring', 'pinky'];

export const SCALE = 1000;

export function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

export function roundSub(v: number): number {
  return Math.max(0, Math.min(1000, Math.round(v * 100) / 100));
}

export function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp((x - edge0) / Math.max(0.0001, edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

export function dist(a: Point2D, b: Point2D): number {
  return Math.hypot(b.x - a.x, b.y - a.y);
}

export function hasActiveHandJointAngles(angles?: HandJointAnglesDeg): boolean {
  if (!angles) return false;
  const groups = [angles.thumb, angles.index, angles.middle, angles.ring, angles.pinky];
  for (const g of groups) {
    if (Math.abs(g.mcp) > 0.5 || Math.abs(g.pip) > 0.5 || Math.abs(g.dip) > 0.5) {
      return true;
    }
  }
  return false;
}

export function pointToPolySignedDist(
  px: number,
  py: number,
  poly: ReadonlyArray<{ x: number; y: number }>
): number {
  const n = poly.length;
  let inside = false;
  let minSq = Infinity;
  for (let i = 0, j = n - 1; i < n; j = i++) {
    const xi = poly[i].x;
    const yi = poly[i].y;
    const xj = poly[j].x;
    const yj = poly[j].y;

    if ((yi > py) !== (yj > py)) {
      const xHit = ((xj - xi) * (py - yi)) / (yj - yi || 1e-6) + xi;
      if (px < xHit) inside = !inside;
    }

    const vx = xi - xj;
    const vy = yi - yj;
    const lenSq = vx * vx + vy * vy;
    let t = lenSq > 1e-5 ? ((px - xj) * vx + (py - yj) * vy) / lenSq : 0;
    if (t < 0) t = 0;
    else if (t > 1) t = 1;
    const dx = px - (xj + vx * t);
    const dy = py - (yj + vy * t);
    const dSq = dx * dx + dy * dy;
    if (dSq < minSq) minSq = dSq;
  }
  const dist = Math.sqrt(minSq);
  return inside ? -dist : dist;
}

export function rgbDistPx(
  pixels: Uint8ClampedArray,
  idx: number,
  r: number,
  g: number,
  b: number
): number {
  const dr = pixels[idx] - r;
  const dg = pixels[idx + 1] - g;
  const db = pixels[idx + 2] - b;
  return Math.sqrt(dr * dr + dg * dg + db * db);
}

export const prevProtectEmaMap = new Map<
  'left' | 'right',
  {
    size: number;
    roiW: number;
    roiH: number;
    shoulderX: number;
    shoulderY: number;
    armpitX: number;
    armpitY: number;
    mask: Float32Array;
  }
>();

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export function getLbsScratchCanvas(w: number, h: number): HTMLCanvasElement {
  if (!R.cachedLbsCanvas) R.cachedLbsCanvas = document.createElement('canvas');
  if (R.cachedLbsCanvas.width !== w || R.cachedLbsCanvas.height !== h) {
    R.cachedLbsCanvas.width = w;
    R.cachedLbsCanvas.height = h;
  }
  return R.cachedLbsCanvas;
}
