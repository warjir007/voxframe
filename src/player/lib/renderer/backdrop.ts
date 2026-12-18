// Miniature stage backdrop: cached preparation and the final
// destination-over composite behind the character.
// Moved verbatim from renderLipSyncFrame; behaviour unchanged.

import { R } from './state';
import type { BackdropMode } from '../../../core/types';

export interface BackdropPrepContext {
  width: number;
  height: number;
  backdropMode: BackdropMode;
  hasCustomBg: boolean;
  isMiniature: boolean;
  rawSourceCanvas: HTMLCanvasElement;
}

/** Prepare the cached atmospheric stage (composited at end of frame). */
export function prepareBackdrop(frame: BackdropPrepContext): void {
  const { width, height, backdropMode, hasCustomBg, isMiniature, rawSourceCanvas } = frame;
  // Prepare cached atmospheric ambient stage for miniature (dwarf mode), composited behind character at end of frame
  if (isMiniature && backdropMode !== 'none' && backdropMode !== 'transparent' && !hasCustomBg) {
    if (
      !R.cachedBackdropCanvas ||
      R.cachedBackdropW !== width ||
      R.cachedBackdropH !== height ||
      R.cachedBackdropMode !== backdropMode ||
      (backdropMode === 'ambient-blur' && R.cachedBackdropSource !== rawSourceCanvas)
    ) {
      if (!R.cachedBackdropCanvas) {
        R.cachedBackdropCanvas = document.createElement('canvas');
      }
      R.cachedBackdropCanvas.width = width;
      R.cachedBackdropCanvas.height = height;
      R.cachedBackdropSource = rawSourceCanvas;
      R.cachedBackdropW = width;
      R.cachedBackdropH = height;
      R.cachedBackdropMode = backdropMode;
      const bCtx = R.cachedBackdropCanvas.getContext('2d');
      if (bCtx) {
        bCtx.clearRect(0, 0, width, height);
        if (backdropMode === 'ambient-blur') {
          bCtx.save();
          bCtx.filter = 'blur(20px) brightness(0.36) saturate(1.15)';
          bCtx.drawImage(rawSourceCanvas, 0, 0, width, height);
          bCtx.filter = 'none';

          const vignette = bCtx.createRadialGradient(
            width * 0.5, height * 0.62, width * 0.1,
            width * 0.5, height * 0.62, width * 0.72
          );
          vignette.addColorStop(0, 'rgba(15, 23, 42, 0.18)');
          vignette.addColorStop(0.65, 'rgba(15, 23, 42, 0.65)');
          vignette.addColorStop(1, 'rgba(2, 6, 23, 0.95)');
          bCtx.fillStyle = vignette;
          bCtx.fillRect(0, 0, width, height);
          bCtx.restore();
        } else if (backdropMode === 'solid-dark') {
          bCtx.fillStyle = '#020617';
          bCtx.fillRect(0, 0, width, height);
        } else {
          const stageGrad = bCtx.createRadialGradient(
            width * 0.5, height * 0.78, width * 0.08,
            width * 0.5, height * 0.78, width * 0.68
          );
          stageGrad.addColorStop(0, 'rgba(30, 41, 59, 0.92)');
          stageGrad.addColorStop(0.55, 'rgba(15, 23, 42, 0.96)');
          stageGrad.addColorStop(1, 'rgba(2, 6, 23, 1)');
          bCtx.fillStyle = stageGrad;
          bCtx.fillRect(0, 0, width, height);
        }
      }
    }
  }

}

export interface BackdropCompositeContext {
  outCtx: CanvasRenderingContext2D;
  width: number;
  height: number;
  backdropMode: BackdropMode;
  customBgImage: HTMLImageElement | null;
  hasCustomBg: boolean;
  isMiniature: boolean;
  offY: number;
  scale: number;
}

/** Composite contact shadow, stage backdrop & custom wallpaper behind the character. */
export function compositeBackdropBehind(frame: BackdropCompositeContext): void {
  const { outCtx, width, height, backdropMode, customBgImage, hasCustomBg, isMiniature, offY, scale } = frame;
  // Composite miniature contact shadow, stage backdrop & custom wallpaper strictly BEHIND character so destination-out warps never punch holes in backdrop
  if ((isMiniature && backdropMode !== 'none' && backdropMode !== 'transparent' && !hasCustomBg) || (hasCustomBg && customBgImage)) {
    outCtx.save();
    outCtx.globalCompositeOperation = 'destination-over';
    if (isMiniature) {
      const groundY = height * 0.94 + offY;
      const shadowRx = width * 0.36 * scale;
      const shadowRy = Math.max(6, 16 * scale);
      const groundShadow = outCtx.createRadialGradient(
        width * 0.5, groundY, shadowRx * 0.08,
        width * 0.5, groundY, shadowRx
      );
      groundShadow.addColorStop(0, 'rgba(0, 0, 0, 0.65)');
      groundShadow.addColorStop(0.5, 'rgba(0, 0, 0, 0.28)');
      groundShadow.addColorStop(1, 'rgba(0, 0, 0, 0)');
      outCtx.fillStyle = groundShadow;
      outCtx.beginPath();
      outCtx.ellipse(width * 0.5, groundY, shadowRx, shadowRy, 0, 0, Math.PI * 2);
      outCtx.fill();
    }
    if (hasCustomBg && customBgImage) {
      const imgW = customBgImage.naturalWidth;
      const imgH = customBgImage.naturalHeight;
      const scaleBg = Math.max(width / imgW, height / imgH);
      const dw = imgW * scaleBg;
      const dh = imgH * scaleBg;
      const dx = (width - dw) * 0.5;
      const dy = (height - dh) * 0.5;
      outCtx.drawImage(customBgImage, dx, dy, dw, dh);
    } else if (isMiniature && R.cachedBackdropCanvas) {
      outCtx.drawImage(R.cachedBackdropCanvas, 0, 0);
    }
    outCtx.restore();
  }
}
