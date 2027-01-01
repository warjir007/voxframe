// Shared mouth-motion tuning constants (no DOM, no state).
export const JAW_DROP_HEADROOM = 1.36;

export interface TmjProjection2D {
  /** Effective mandibular hinge rotation angle in radians (0..maxRad). */
  thetaRad: number;
  /** Cosine foreshortening factor along the vertical chin/labiomental axis. */
  cosTheta: number;
  /** Sine drop projection factor along the TMJ circular arc. */
  sinTheta: number;
  /** Normalized posterior arc recession (sagittal swing-back + Phase-2 glide). */
  recessNorm: number;
  /** 2D perspective horizontal convergence scale for lower jawline & teeth arch. */
  widthScale: number;
}

function clamp01(x: number): number {
  return x <= 0 ? 0 : x >= 1 ? 1 : x;
}

function smoothstep01(edge0: number, edge1: number, x: number): number {
  const span = edge1 - edge0;
  if (Math.abs(span) < 1e-6) return x >= edge1 ? 1 : 0;
  const t = clamp01((x - edge0) / span);
  return t * t * (3 - 2 * t);
}

/**
 * Simulates 2D frontal projection of the temporomandibular joint (TMJ) arc:
 * Phase 1 condylar hinge rotation (0..0.42) + Phase 2 anterior condylar glide (0.36..1.0),
 * producing downward vertical displacement paired with subtle posterior recession &
 * 2D perspective horizontal convergence.
 */
export function projectTmjArc2D(openNorm: number, maxRad = 0.40): TmjProjection2D {
  const o = Number.isFinite(openNorm) ? clamp01(openNorm) : 0;
  if (o <= 0) {
    return { thetaRad: 0, cosTheta: 1, sinTheta: 0, recessNorm: 0, widthScale: 1 };
  }
  const condyleSlide = smoothstep01(0.36, 1.0, o);
  const thetaRad = maxRad * o * (0.94 + 0.06 * condyleSlide);
  const cosTheta = Math.cos(thetaRad);
  const sinTheta = Math.sin(thetaRad);
  const recessNorm = (1 - cosTheta) + 0.14 * sinTheta + 0.015 * condyleSlide;
  const widthScale = 1 / (1 + recessNorm * 0.24);
  return { thetaRad, cosTheta, sinTheta, recessNorm, widthScale };
}

/**
 * Projected upper-to-lower central incisor gap in mouth-local pixels.
 * - Explicit `gap >= 0` (phoneme / debug pose / rig track): mandible rotates strictly
 *   to the occlusal target so `gap = 0` achieves true biting / Class I overbite contact
 *   even when soft lips part (`jawDrop > 0`), and wide vowels blend smoothly with jaw travel.
 * - Unset `gap < 0` (legacy callers with no dental track): follows `jawDrop * 0.58`.
 * - Optional `trackWeight` (0..1) allows smooth crossfades between explicit dental tracks and legacy jaw fallback.
 */
export function incisorGapPx(
  width: number,
  jawDrop: number,
  gap: number,
  overlap: number,
  trackWeight = 1
): number {
  const maxTravel = Math.max(0, jawDrop) * 0.58;
  let separation: number;
  if (!Number.isFinite(gap) || gap < 0) {
    separation = maxTravel;
  } else {
    const g = clamp01(gap);
    const occlusalTarget = width * g * 0.20;
    const jawBlend = smoothstep01(0.16, 0.42, g);
    const softFollow = maxTravel + Math.max(0, occlusalTarget - maxTravel) * 0.65;
    const trackedSep = occlusalTarget * (1 - jawBlend * 0.35) + softFollow * (jawBlend * 0.35);
    const tw = clamp01(trackWeight);
    separation = maxTravel + (trackedSep - maxTravel) * tw;
  }
  const safeOverlap = Math.max(0, overlap);
  const overbiteFade = width > 0 ? Math.max(0, 1 - separation / (width * 0.06)) : 1;
  return separation - safeOverlap * overbiteFade;
}

/** Normalized mandibular opening (0 = biting/centric occlusion, 1 = wide open) from inter-incisal gap. */
export function mandibleOpenFrac(gapPx: number, width: number): number {
  if (!(width > 0) || !Number.isFinite(gapPx)) return 0;
  return Math.max(0, Math.min(1, gapPx / (width * 0.20)));
}

export function tongueClearance(gapPx: number, width: number): number {
  if (!(width > 0) || !Number.isFinite(gapPx)) return 0;
  return smoothstep01(0.003, 0.022, gapPx / width);
}

/**
 * Smoothstep tongue visibility (0..1) combining vertical lip aperture with
 * pixel-level inter-incisal clearance so tongue emerges smoothly without pops
 * and remains authentically occluded when incisors clench shut.
 */
export function tongueVisibilityFromGap(
  gapPx: number,
  width: number,
  openness: number,
  roundness = 0,
  hasDentalArches = true
): number {
  const openGate = smoothstep01(0.04, 0.16, openness);
  const roundOcc = 1 - Math.min(0.22, Math.max(0, roundness) * 0.24);
  if (!hasDentalArches || !(width > 0) || !Number.isFinite(gapPx)) {
    return openGate * roundOcc;
  }
  const gapGate = smoothstep01(-0.004, 0.024, gapPx / width);
  return openGate * gapGate * roundOcc;
}

/**
 * 2D soft-tissue lip volume conservation via inverse square-root scaling:
 * horizontal corner stretch (widthRatio > 1, e.g. "一") thins vertical thickness & flattens arch;
 * horizontal compression/pucker (widthRatio < 1, e.g. "乌") thickens vertical vermilion.
 */
export function lipVolumeScale(widthRatio: number): number {
  return 1 / Math.sqrt(Math.max(0.58, Math.min(1.65, widthRatio)));
}

export function jawDropGain(openness: number, suppress = 0): number {
  const ease = smoothstep01(0.45, 1, openness);
  return 1 + (JAW_DROP_HEADROOM - 1) * ease * (1 - clamp01(suppress));
}

