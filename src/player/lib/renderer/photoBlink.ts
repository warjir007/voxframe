// Photo blink: crossfade each eye region to the closed-eye photo with
// Bezier eyelid deformation, inside the global body transform and the
// head-pose affine so the patch tracks the rendered face.
// Moved verbatim from renderLipSyncFrame; behaviour unchanged.

import { R } from './state';
import type { FaceLandmarks } from '../../../core/types';
import type { OcularFrameState } from '../ocularExpression';
import type { ApplyHeadAffine } from './headPose';

export interface PhotoBlinkContext {
  outCtx: CanvasRenderingContext2D;
  width: number;
  height: number;
  landmarks: FaceLandmarks;
  ocular: OcularFrameState | null | undefined;
  editingAnchors: boolean;
  closedEyeCanvas: HTMLCanvasElement | null;
  photoBlinkLeft: number | undefined;
  photoBlinkRight: number | undefined;
  applyHeadAffineToCtx: ApplyHeadAffine;
  hasHeadPose: boolean;
}

const PHOTO_SHADOW_LEVELS = 64;
const PHOTO_SHADOW_STYLES: readonly string[] = Array.from(
  { length: PHOTO_SHADOW_LEVELS },
  (_, i) => `rgba(22,12,16,${((i / (PHOTO_SHADOW_LEVELS - 1)) * 0.28).toFixed(3)})`
);

/** Composite the closed-eye photo over each eye, scaled by blink closure. */
export function renderPhotoBlink(frame: PhotoBlinkContext): void {
  const { outCtx, width, height, landmarks, ocular, editingAnchors, closedEyeCanvas, photoBlinkLeft, photoBlinkRight, applyHeadAffineToCtx, hasHeadPose } = frame;
  // Photo blink: crossfade each eye region to the closed-eye photo inside the
  // global body transform and head-pose affine, aligned to each eye's canthus
  // axis and aperture span with zero per-frame heap allocations.
  if (!closedEyeCanvas || editingAnchors) return;

  const blinkL = Math.max(0, Math.min(1, photoBlinkLeft ?? ocular?.blinkLeft ?? 0));
  const blinkR = Math.max(0, Math.min(1, photoBlinkRight ?? ocular?.blinkRight ?? 0));
  if (blinkL <= 0.01 && blinkR <= 0.01) return;

  const normX = width / 1000;
  const normY = height / 1000;
  const ipd = Math.max(40, Math.hypot((landmarks.rightEye.x - landmarks.leftEye.x) * normX, (landmarks.rightEye.y - landmarks.leftEye.y) * normY));
  const baseRx = Math.max(28, Math.min(width * 0.11, ipd * 0.34));

  const computeEyeRadius = (inPt?: { x: number; y: number }, outPt?: { x: number; y: number }) => {
    if (!inPt || !outPt) return baseRx;
    const span = Math.hypot((outPt.x - inPt.x) * normX, (outPt.y - inPt.y) * normY);
    return span > 10 ? Math.max(24, Math.min(width * 0.12, span * 0.72)) : baseRx;
  };
  const computeEyeAngle = (inPt?: { x: number; y: number }, outPt?: { x: number; y: number }) => {
    if (!inPt || !outPt) return 0;
    let dx = (outPt.x - inPt.x) * normX;
    let dy = (outPt.y - inPt.y) * normY;
    if (Math.hypot(dx, dy) <= 4) return 0;
    if (dx < 0) {
      dx = -dx;
      dy = -dy;
    }
    const raw = Math.atan2(dy, dx);
    return Math.max(-0.75, Math.min(0.75, raw));
  };

  const rxL = computeEyeRadius(landmarks.leftEyeInner, landmarks.leftEyeOuter);
  const rxR = computeEyeRadius(landmarks.rightEyeInner, landmarks.rightEyeOuter);
  const maxRx = Math.max(rxL, rxR);
  const maxRy = maxRx * 0.62;
  const canvasW = Math.ceil(maxRx * 2);
  const canvasH = Math.ceil(maxRy * 2);

  if (!R.cachedPhotoBlinkCanvas) R.cachedPhotoBlinkCanvas = document.createElement('canvas');
  const patch = R.cachedPhotoBlinkCanvas;
  if (patch.width !== canvasW || patch.height !== canvasH) {
    patch.width = canvasW;
    patch.height = canvasH;
  }
  const pCtx = patch.getContext('2d');
  if (!pCtx) return;

  const sx = closedEyeCanvas.width / width;
  const sy = closedEyeCanvas.height / height;

  outCtx.save();
  if (hasHeadPose) applyHeadAffineToCtx(outCtx);

  for (let eyeIdx = 0; eyeIdx < 2; eyeIdx++) {
    const isLeft = eyeIdx === 0;
    const blink = isLeft ? blinkL : blinkR;
    if (blink <= 0.01) continue;

    const pt = isLeft ? landmarks.leftEye : landmarks.rightEye;
    const inPt = isLeft ? landmarks.leftEyeInner : landmarks.rightEyeInner;
    const outPt = isLeft ? landmarks.leftEyeOuter : landmarks.rightEyeOuter;
    const cx = pt.x * normX;
    const cy = pt.y * normY;
    const rx = isLeft ? rxL : rxR;
    const ry = rx * 0.62;
    const pw = Math.ceil(rx * 2);
    const ph = Math.ceil(ry * 2);
    const angle = computeEyeAngle(inPt, outPt);
    const tilted = Math.abs(angle) >= 0.025;

    pCtx.clearRect(0, 0, pw, ph);
    pCtx.globalCompositeOperation = 'source-over';

    const upperH = ry * 0.72;
    const lowerH = ry * 0.58;
    const foldH = ry * 1.02;
    const invPw = 1 / pw;

    for (let i = 0; i < pw; i++) {
      const u = i * invPw;
      const arc = 4 * u * (1 - u);
      const baseY = ry;
      const upperOpen = baseY - upperH * arc;
      const closedY = baseY + lowerH * 0.76 * arc;
      const upper = upperOpen + (closedY - upperOpen) * blink;
      const foldOpen = baseY - foldH * arc;
      const fold = foldOpen + (closedY - upperOpen) * blink * 0.34;
      const srcTop = foldOpen;
      const srcBottom = closedY;
      const dstTop = fold;
      const dstBottom = upper;
      const srcH = srcBottom - srcTop;
      const dstH = dstBottom - dstTop;
      if (srcH < 1 || dstH < 1) continue;

      if (!tilted) {
        pCtx.drawImage(
          closedEyeCanvas,
          (cx - rx + i) * sx, (cy - ry + srcTop) * sy, Math.max(1, sx), srcH * sy,
          i, dstTop, 1, dstH
        );
      } else {
        pCtx.save();
        pCtx.beginPath();
        pCtx.rect(i, dstTop, 1, dstH);
        pCtx.clip();
        pCtx.translate(rx, dstTop);
        pCtx.scale(1, dstH / srcH);
        pCtx.translate(0, -(srcTop - ry));
        pCtx.rotate(-angle);
        pCtx.drawImage(closedEyeCanvas, 0, 0, closedEyeCanvas.width, closedEyeCanvas.height, -cx, -cy, width, height);
        pCtx.restore();
      }

      if (blink > 0.14 && blink < 0.90) {
        const shadowBand = Math.max(2, Math.min(8, ry * 0.22)) * arc;
        if (shadowBand > 0.5) {
          const cornerFade = Math.min(1, Math.min(u, 1 - u) / 0.15);
          const lutIdx = Math.max(
            0,
            Math.min(
              PHOTO_SHADOW_LEVELS - 1,
              Math.round((1 - blink) * cornerFade * (PHOTO_SHADOW_LEVELS - 1))
            )
          );
          if (lutIdx > 0) {
            pCtx.fillStyle = PHOTO_SHADOW_STYLES[lutIdx];
            pCtx.fillRect(i, upper, 1, shadowBand);
          }
        }
      }
    }

    pCtx.globalCompositeOperation = 'destination-in';
    pCtx.save();
    pCtx.translate(rx, ry);
    pCtx.scale(1, ry / rx);
    const grad = pCtx.createRadialGradient(0, 0, rx * 0.45, 0, 0, rx);
    grad.addColorStop(0, 'rgba(0,0,0,1)');
    grad.addColorStop(0.72, 'rgba(0,0,0,0.92)');
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    pCtx.fillStyle = grad;
    pCtx.fillRect(-rx, -rx, pw, pw);
    pCtx.restore();

    outCtx.globalAlpha = Math.min(1, blink * 1.6);
    if (tilted) {
      outCtx.save();
      outCtx.translate(cx, cy);
      outCtx.rotate(angle);
      outCtx.drawImage(patch, 0, 0, pw, ph, -rx, -ry, pw, ph);
      outCtx.restore();
    } else {
      outCtx.drawImage(patch, 0, 0, pw, ph, cx - rx, cy - ry, pw, ph);
    }
  }

  outCtx.globalAlpha = 1;
  outCtx.restore();
}
