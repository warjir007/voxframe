// Photo blink: crossfade each eye region to the closed-eye photo with
// Bezier eyelid deformation, inside the global body transform and the
// head-pose affine so the patch tracks the rendered face.
// Moved verbatim from renderLipSyncFrame; behaviour unchanged.

import { R } from './state';
import type { FaceLandmarks } from '../../types';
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

/** Composite the closed-eye photo over each eye, scaled by blink closure. */
export function renderPhotoBlink(frame: PhotoBlinkContext): void {
  const { outCtx, width, height, landmarks, ocular, editingAnchors, closedEyeCanvas, photoBlinkLeft, photoBlinkRight, applyHeadAffineToCtx, hasHeadPose } = frame;
  // Photo blink: crossfade each eye region to the closed-eye photo. Done here,
  // inside the global body transform (overscan/avatar scale/sway shear) and the
  // head-pose affine, so the patch tracks the rendered face exactly instead of
  // sitting at static landmark coordinates. Feathered elliptical mask avoids a
  // hard seam / mid-blink ghost ellipse.
  if (closedEyeCanvas && !editingAnchors) {
    const blinkL = Math.max(0, Math.min(1, photoBlinkLeft ?? ocular?.blinkLeft ?? 0));
    const blinkR = Math.max(0, Math.min(1, photoBlinkRight ?? ocular?.blinkRight ?? 0));
    if (blinkL > 0.01 || blinkR > 0.01) {
      const ipd = Math.max(40, Math.abs(landmarks.rightEye.x - landmarks.leftEye.x) * (width / 1000));
      const rx = Math.max(28, Math.min(width * 0.11, ipd * 0.34));
      const ry = rx * 0.62;
      const pw = Math.ceil(rx * 2), ph = Math.ceil(ry * 2);
      if (!R.cachedPhotoBlinkCanvas) R.cachedPhotoBlinkCanvas = document.createElement('canvas');
      const patch = R.cachedPhotoBlinkCanvas;
      if (patch.width !== pw || patch.height !== ph) { patch.width = pw; patch.height = ph; }
      const pCtx = patch.getContext('2d');
      if (pCtx) {
        outCtx.save();
        if (hasHeadPose) applyHeadAffineToCtx(outCtx);
        const eyes: Array<[number, number, number]> = [
          [landmarks.leftEye.x * (width / 1000), landmarks.leftEye.y * (height / 1000), blinkL],
          [landmarks.rightEye.x * (width / 1000), landmarks.rightEye.y * (height / 1000), blinkR],
        ];
        for (const [cx, cy, blink] of eyes) {
          if (blink <= 0.01) continue;
          pCtx.clearRect(0, 0, pw, ph);
          pCtx.globalCompositeOperation = 'source-over';
          // Eyelid deformation (Bezier lid + per-column texture mapping):
          // fold line travels 0.34x the lash line, so skin unfolds from the
          // crease; eyeball is never scaled, only covered by the descending lid.
          const sx = closedEyeCanvas.width / width, sy = closedEyeCanvas.height / height;
          const upperH = ry * 0.72, lowerH = ry * 0.58, foldH = ry * 1.02;
          const lerpN = (a: number, b: number, t: number) => a + (b - a) * t;
          for (let i = 0; i < pw; i++) {
            const u = i / pw;
            const arc = 4 * u * (1 - u);
            const baseY = ry;
            const upperOpen = baseY - upperH * arc;
            const closedY = baseY + lowerH * 0.76 * arc;
            const upper = lerpN(upperOpen, closedY, blink);
            const foldOpen = baseY - foldH * arc;
            const fold = foldOpen + (closedY - upperOpen) * blink * 0.34;
            const srcTop = foldOpen, srcBottom = closedY;
            const dstTop = fold, dstBottom = upper;
            const srcH = srcBottom - srcTop, dstH = dstBottom - dstTop;
            if (srcH < 1 || dstH < 1) continue;
            pCtx.drawImage(
              closedEyeCanvas,
              (cx - rx + i) * sx, (cy - ry + srcTop) * sy, Math.max(1, sx), srcH * sy,
              i, dstTop, 1, dstH
            );
            // Soft descending upper-lid shadow onto underlying eye during mid-blink transition
            if (blink > 0.14 && blink < 0.90) {
              const shadowBand = Math.max(2, Math.min(8, ry * 0.22)) * arc;
              if (shadowBand > 0.5) {
                const cornerFade = Math.min(1, Math.min(u, 1 - u) / 0.15);
                pCtx.fillStyle = `rgba(22, 12, 16, ${(0.28 * (1 - blink) * cornerFade).toFixed(3)})`;
                pCtx.fillRect(i, upper, 1, shadowBand);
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
          outCtx.drawImage(patch, cx - rx, cy - ry);
        }
        outCtx.globalAlpha = 1;
        outCtx.restore();
      }
    }
  }
}
