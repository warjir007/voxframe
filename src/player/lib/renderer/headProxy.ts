// Lightweight 3D head proxy (ellipsoid) that drives the 2D face warp.
//
// The photo stays the appearance; the proxy only supplies pose geometry:
//   - per-pixel depth used to weight silhouette parallax
//   - projected silhouette scale under yaw/pitch (foreshortening derived from
//     a head with depth instead of a flat card, and instead of per-angle
//     linear shrink)
//   - portrait-aware safe limits: a single photo must not turn far enough to
//     expose geometry it never had (no invented side of the face).
//
// Pure maths (no DOM / state) so the renderer and offline checks share one
// implementation. Angles are radians; positive yaw turns the face towards the
// viewer's right, positive pitch nods up, positive roll tilts clockwise.

import { getParamValue } from '../../../core/params/tuningStore';

export interface HeadProxyGeometry {
  cx: number;
  cy: number;
  rx: number;
  ry: number;
  rz: number;
}

export interface HeadProxyGeometryInput {
  headCx: number;
  headCy: number;
  eyeSpan: number;
  faceH: number;
}

/**
 * Ellipsoid proxy matching the existing head ellipse
 * (rx = 1.55 * eyeSpan, ry = 0.95 * faceH, same as the warp's jaw fallback).
 */
export function createHeadProxyGeometry(i: HeadProxyGeometryInput): HeadProxyGeometry {
  const rx = Math.max(40, i.eyeSpan * 1.55);
  const ry = Math.max(1, i.faceH * 0.95);
  // Front-back depth ~0.78 of half width: enough side volume for plausible
  // silhouette motion, small enough that a frontal photo never balloons.
  const rz = rx * 0.78;
  return { cx: i.headCx, cy: i.headCy, rx, ry, rz };
}

/** Normalised ellipsoid depth at image point (x,y): 1 at front center, 0 at/outside rim. */
export function headProxyDepth01(g: HeadProxyGeometry, x: number, y: number): number {
  const u = (x - g.cx) / g.rx;
  const v = (y - g.cy) / g.ry;
  const q = 1 - u * u - v * v;
  return q > 0 ? Math.sqrt(q) : 0;
}

export interface HeadProxyForeshorten {
  scaleX: number;
  scaleY: number;
}

/**
 * Projected silhouette width/height of the rotated ellipsoid relative to the
 * unrotated one. A flat card shrinks with cos(angle); a head with depth keeps
 * more of its width because the turning side contributes — that difference is
 * the 3D cue this proxy adds.
 */
export function computeHeadProxyForeshorten(
  g: HeadProxyGeometry,
  yaw: number,
  pitch: number
): HeadProxyForeshorten {
  const cy = Math.cos(yaw);
  const sy = Math.sin(yaw);
  const cp = Math.cos(pitch);
  const sp = Math.sin(pitch);
  const kx = g.rz / g.rx;
  const ky = g.rz / g.ry;
  return {
    scaleX: Math.min(1.12, Math.max(0.86, Math.sqrt(cy * cy + kx * kx * sy * sy))),
    scaleY: Math.min(1.0, Math.max(0.9, Math.sqrt(cp * cp + ky * ky * sp * sp))),
  };
}

export interface HeadSafeLimits {
  yawMin: number;
  yawMax: number;
  pitchMin: number;
  pitchMax: number;
  rollMin: number;
  rollMax: number;
  /** Total absolute yaw from frontal allowed for this portrait. */
  maxTotalYaw: number;
}

const DEG = Math.PI / 180;
const frontalYawLimit = () => getParamValue('head.yaw.limit') * DEG;
const profileExtraYaw = () => getParamValue('head.profileExtraYaw') * DEG;
const maxYawTravel = () => getParamValue('head.maxYawTravel') * DEG;
const pitchLimit = () => getParamValue('head.pitch.limit') * DEG;
const rollLimit = () => getParamValue('head.roll.limit') * DEG;
const SOFT_KNEE = 0.85;

/**
 * Safe incremental pose range for a portrait whose estimated base yaw is
 * `portraitYawDeg` (positive = already facing the viewer's right).
 *
 * Frontal photos get ~±28° yaw. A 3/4 portrait may turn a little further in its
 * existing direction (total yaw is capped at ~44° from frontal) and can always
 * turn back towards frontal. 0 is always inside the range so the source photo
 * stays the neutral pose.
 */
export function computeHeadSafeLimits(portraitYawDeg: number): HeadSafeLimits {
  const portraitYaw = Math.max(-80 * DEG, Math.min(80 * DEG, portraitYawDeg * DEG));
  const absBase = Math.abs(portraitYaw);
  const maxTotalYaw =
    frontalYawLimit() + Math.min(profileExtraYaw(), absBase * 0.9);
  const roomSameDir = Math.max(0, maxTotalYaw - absBase);
  // Turning back past frontal may not exceed the frontal limit on the
  // opposite side: opposite total yaw = roomBack - absBase <= 28deg.
  const roomBack = Math.min(maxYawTravel(), frontalYawLimit() + absBase);
  let yawMin: number;
  let yawMax: number;
  if (portraitYaw >= 0) {
    yawMin = -roomBack;
    yawMax = roomSameDir;
  } else {
    yawMin = -roomSameDir;
    yawMax = roomBack;
  }
  return {
    yawMin,
    yawMax,
    pitchMin: -pitchLimit(),
    pitchMax: pitchLimit(),
    rollMin: -rollLimit(),
    rollMax: rollLimit(),
    maxTotalYaw,
  };
}

/**
 * Soft clamp inside [lo, hi] (lo <= 0 <= hi): linear up to 85% of each bound,
 * tanh ease-out to the bound. The derivative stays continuous at the edge, so
 * pushing further into a nod/turn eases out instead of creasing.
 */
export function softSaturateRange(x: number, lo: number, hi: number): number {
  if (!Number.isFinite(x)) return 0;
  const kneeHi = hi > 0 ? hi * SOFT_KNEE : 0;
  const kneeLo = lo < 0 ? lo * SOFT_KNEE : 0;
  if (x > kneeHi) {
    const span = hi - kneeHi;
    if (span <= 1e-6) return hi;
    return kneeHi + span * Math.tanh((x - kneeHi) / span);
  }
  if (x < kneeLo) {
    const span = kneeLo - lo;
    if (span <= 1e-6) return lo;
    return kneeLo - span * Math.tanh((kneeLo - x) / span);
  }
  return x;
}

const COMBINED_POSE_BUDGET = 1.2;

/**
 * Combined-pose budget, applied after per-axis soft saturation. Each axis is
 * individually safe at its limit, but yaw+pitch+roll all near their limits
 * at once over-stretches the head/neck fusion (the corner of the box is much
 * further from rest than any face). Normalise by the per-axis limits; when
 * the ellipsoid radius exceeds 1.2, scale all three angles down together so
 * the pose direction is preserved and only its magnitude eases back.
 * Single-axis poses are untouched (max radius 1.0 frontal), and the scale
 * factor is continuous at the budget boundary, so there is no pop.
 */
export function applyCombinedPoseBudget(
  yaw: number,
  pitch: number,
  roll: number
): { yaw: number; pitch: number; roll: number } {
  const q =
    (yaw / frontalYawLimit()) ** 2 +
    (pitch / pitchLimit()) ** 2 +
    (roll / rollLimit()) ** 2;
  if (q <= COMBINED_POSE_BUDGET * COMBINED_POSE_BUDGET) return { yaw, pitch, roll };
  const scale = COMBINED_POSE_BUDGET / Math.sqrt(q);
  return { yaw: yaw * scale, pitch: pitch * scale, roll: roll * scale };
}
