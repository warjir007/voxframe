// 2D pivot-rotation matrix helpers.
// Split verbatim from ik.ts (behaviour-preserving modularization).
import { Point2D } from '../../../core/types';
import { roundSub } from './core';
import { R } from './state';
import { Mat2D } from './types';

export function matFromPivotRot(
  oldPx: number,
  oldPy: number,
  newPx: number,
  newPy: number,
  angleRad: number
): Mat2D {
  const ca = Math.cos(angleRad);
  const sa = Math.sin(angleRad);
  const tx = newPx - (ca * oldPx - sa * oldPy);
  const ty = newPy - (sa * oldPx + ca * oldPy);
  return [ca, sa, -sa, ca, tx, ty];
}

export function matMulRotAround(
  m: Mat2D,
  jx: number,
  jy: number,
  thetaRad: number
): Mat2D {
  const ct = Math.cos(thetaRad);
  const st = Math.sin(thetaRad);
  // Local matrix L = Translate(jx, jy) * Rotate(theta) * Translate(-jx, -jy)
  // L = [ct, st, -st, ct, ltx, lty]
  const ltx = jx - (ct * jx - st * jy);
  const lty = jy - (st * jx + ct * jy);
  // M * L
  const a0 = m[0], b0 = m[1], c0 = m[2], d0 = m[3], tx0 = m[4], ty0 = m[5];
  return [
    a0 * ct + c0 * st,
    b0 * ct + d0 * st,
    a0 * -st + c0 * ct,
    b0 * -st + d0 * ct,
    a0 * ltx + c0 * lty + tx0,
    b0 * ltx + d0 * lty + ty0,
  ];
}

export function matApplyPt(m: Mat2D, pt: Point2D, roundCoords = true): Point2D {
  const x = m[0] * pt.x + m[2] * pt.y + m[4];
  const y = m[1] * pt.x + m[3] * pt.y + m[5];
  return roundCoords ? { x: roundSub(x), y: roundSub(y) } : { x, y };
}

/**
 * Evaluates the 21-keypoint hand hierarchy using true parent-child 2D transforms:
 * T₀ = Wrist, T₁ = T₀ · R(J_mcp, θ₁), T₂ = T₁ · R(J_pip, θ₂), T₃ = T₂ · R(J_dip, θ₃).
 */
