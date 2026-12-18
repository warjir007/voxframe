// Closed-eye photo alignment: similarity transform fit + warp.
// Split from App.tsx (behaviour-preserving modularization).
import { FaceLandmarks } from '../core/types';

// Photo-blink auto-alignment: weighted similarity transform (scale+rotate+
// translate, no reflection) mapping the closed-eye photo's landmarks onto the
// open-eye portrait's landmarks. Eyes dominate the fit because the blink
// patch is sampled around the eye centers; mouth/chin only regularize
// scale/rotation against noisy closed-eye center estimates.
export interface SimilarityTransform { a: number; b: number; c: number; d: number; e: number; f: number; scale: number; rotationRad: number; eyeResidual: number; }

export function fitClosedEyeAlignment(src: FaceLandmarks, dst: FaceLandmarks): SimilarityTransform | null {
  const pairs: Array<{ s: { x: number; y: number }; d: { x: number; y: number }; w: number }> = [
    { s: src.leftEye, d: dst.leftEye, w: 4 },
    { s: src.rightEye, d: dst.rightEye, w: 4 },
    { s: src.mouthLeft, d: dst.mouthLeft, w: 1 },
    { s: src.mouthRight, d: dst.mouthRight, w: 1 },
    { s: src.chinBottom, d: dst.chinBottom, w: 0.5 },
  ].filter(({ s: sp, d: dp }) => [sp.x, sp.y, dp.x, dp.y].every(Number.isFinite));
  const srcEyeDist = Math.hypot(src.rightEye.x - src.leftEye.x, src.rightEye.y - src.leftEye.y);
  const dstEyeDist = Math.hypot(dst.rightEye.x - dst.leftEye.x, dst.rightEye.y - dst.leftEye.y);
  if (pairs.length < 2 || srcEyeDist < 60 || dstEyeDist < 60) return null;
  let wSum = 0, sCx = 0, sCy = 0, dCx = 0, dCy = 0;
  for (const { s: sp, d: dp, w } of pairs) { wSum += w; sCx += w * sp.x; sCy += w * sp.y; dCx += w * dp.x; dCy += w * dp.y; }
  sCx /= wSum; sCy /= wSum; dCx /= wSum; dCy /= wSum;
  // Least-squares similarity: dst ~= [p -q; q p] * src + t
  let denom = 0, pNum = 0, qNum = 0;
  for (const { s: sp, d: dp, w } of pairs) {
    const sx = sp.x - sCx, sy = sp.y - sCy, dx = dp.x - dCx, dy = dp.y - dCy;
    denom += w * (sx * sx + sy * sy);
    pNum += w * (sx * dx + sy * dy);
    qNum += w * (sx * dy - sy * dx);
  }
  if (denom <= 0) return null;
  const pp = pNum / denom, qq = qNum / denom;
  const scale = Math.hypot(pp, qq);
  const rotationRad = Math.atan2(qq, pp);
  const e = dCx - (pp * sCx - qq * sCy);
  const f = dCy - (qq * sCx + pp * sCy);
  const eyeResidual = Math.max(
    Math.hypot(pp * src.leftEye.x - qq * src.leftEye.y + e - dst.leftEye.x, qq * src.leftEye.x + pp * src.leftEye.y + f - dst.leftEye.y),
    Math.hypot(pp * src.rightEye.x - qq * src.rightEye.y + e - dst.rightEye.x, qq * src.rightEye.x + pp * src.rightEye.y + f - dst.rightEye.y)
  );
  // Reject implausible fits (bad detection) rather than warping the blink patch away.
  if (!(scale >= 0.65 && scale <= 1.55) || Math.abs(rotationRad) > 0.35 || eyeResidual > 35) return null;
  return { a: pp, b: qq, c: -qq, d: pp, e, f, scale, rotationRad, eyeResidual };
}

export function warpClosedEyeCanvas(raw: HTMLCanvasElement, t: SimilarityTransform): HTMLCanvasElement {
  const out = document.createElement('canvas');
  out.width = raw.width; out.height = raw.height;
  const ctx = out.getContext('2d');
  if (!ctx) return raw;
  // Backdrop so transform-exposed borders are not transparent.
  ctx.drawImage(raw, -raw.width * 0.08, -raw.height * 0.08, raw.width * 1.16, raw.height * 1.16);
  const k = raw.width / 1000; // landmarks are normalized 0..1000
  ctx.setTransform(t.a, t.b, t.c, t.d, t.e * k, t.f * k);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(raw, 0, 0);
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  return out;
}
