// Shared MediaPipe landmark geometry helpers, split out of
// mediapipeHeadFit.ts so domain extractors (mouth anchors, …) depend on
// this narrow module instead of the whole detection runtime.
// clamp keeps the Math.max/min form (NaN propagates) used by the
// original file — distinct from core/math's ternary clamp.

import type { Point2D } from '../../core/types';

export interface NormPt3 {
  x: number;
  y: number;
  z: number;
}

export function clampMp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

export function round1(v: number): number {
  return Math.round(v * 10) / 10;
}

export function round2(v: number): number {
  return Math.round(v * 100) / 100;
}

/** Normalized landmark → 0..1000 anchor space, clamped inside the frame. */
export function toPt(p: NormPt3): Point2D {
  return {
    x: round1(clampMp(p.x * 1000, 10, 990)),
    y: round1(clampMp(p.y * 1000, 10, 990)),
  };
}

export function avgNormPt(a: NormPt3 | undefined, b: NormPt3 | undefined, fallback?: NormPt3): NormPt3 {
  if (a && b) {
    return { x: (a.x + b.x) * 0.5, y: (a.y + b.y) * 0.5, z: (a.z + b.z) * 0.5 };
  }
  return a ?? b ?? fallback ?? { x: 0.5, y: 0.5, z: 0 };
}

export function percentile(sorted: number[], p: number): number {
  if (sorted.length === 0) return 0;
  const idx = clampMp(Math.floor((sorted.length - 1) * p), 0, sorted.length - 1);
  return sorted[idx];
}
