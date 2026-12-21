import { computeSquareCoverCrop } from '../../player/lib/renderer/portrait';

export type PortraitFitFillMode =
  | 'ambient-blur'
  | 'studio-dark'
  | 'solid-dark'
  | 'solid-white'
  | 'transparent';

export type PortraitVerticalAlign = 'top' | 'center' | 'bottom';

export interface FitPortraitOptions {
  /** Target square canvas dimension (default 1024) */
  targetSize?: number;
  /** Scale ratio relative to full containment (0.4 ~ 1.0, default 0.88) */
  scaleRatio?: number;
  /** Vertical alignment */
  verticalAlign?: PortraitVerticalAlign;
  /** Fine-tune vertical offset in normalized range (-0.3 ~ 0.3, default 0) */
  verticalOffsetY?: number;
  /** Background padding fill mode */
  fillMode?: PortraitFitFillMode;
  /** Output image format: 'image/jpeg' or 'image/png' */
  mimeType?: 'image/jpeg' | 'image/png';
  /** Compression quality (default 0.94) */
  quality?: number;
}

export interface FittedPortraitResult {
  canvas: HTMLCanvasElement;
  dataUrl: string;
  naturalWidth: number;
  naturalHeight: number;
  targetSize: number;
  scaleRatio: number;
  drawW: number;
  drawH: number;
  dx: number;
  dy: number;
}

/**
 * Fits any portrait or full-body photo completely inside a 1:1 square canvas,
 * scaling it to the desired ratio (default 88%) without cropping out any part
 * of the person, hair, hands, or torso, and fills the borders with a seamless
 * ambient blur or studio background.
 */
export function renderFittedCompletePortrait(
  img: HTMLImageElement,
  options: FitPortraitOptions = {}
): FittedPortraitResult {
  const targetSize = options.targetSize ?? 1024;
  const scaleRatio = Math.max(0.4, Math.min(1.0, options.scaleRatio ?? 0.88));
  const verticalAlign = options.verticalAlign ?? 'center';
  const verticalOffsetY = Math.max(-0.35, Math.min(0.35, options.verticalOffsetY ?? 0));
  const fillMode = options.fillMode ?? 'ambient-blur';
  const mimeType = options.mimeType ?? 'image/jpeg';
  const quality = options.quality ?? 0.94;

  const naturalWidth = Math.max(1, img.naturalWidth || img.width || targetSize);
  const naturalHeight = Math.max(1, img.naturalHeight || img.height || targetSize);

  // Contain scaling: maximum scale that fits whole image inside targetSize x targetSize
  const containScale = Math.min(targetSize / naturalWidth, targetSize / naturalHeight);
  const finalScale = containScale * scaleRatio;

  const drawW = Math.round(naturalWidth * finalScale);
  const drawH = Math.round(naturalHeight * finalScale);

  const dx = Math.round((targetSize - drawW) / 2);
  let dy = Math.round((targetSize - drawH) / 2);

  if (verticalAlign === 'bottom') {
    dy = Math.round(targetSize - drawH - targetSize * (1 - scaleRatio) * 0.15);
  } else if (verticalAlign === 'top') {
    dy = Math.round(targetSize * (1 - scaleRatio) * 0.15);
  }

  dy += Math.round(verticalOffsetY * targetSize);
  dy = Math.max(0, Math.min(targetSize - drawH, dy));

  const canvas = document.createElement('canvas');
  canvas.width = targetSize;
  canvas.height = targetSize;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Could not create 2D canvas context for fitted portrait');
  }

  // 1. Background Fill
  if (fillMode === 'ambient-blur') {
    // Generate smooth blurred backdrop from the original image
    const { sx, sy, sw, sh } = computeSquareCoverCrop(naturalWidth, naturalHeight);

    // Offscreen small canvas for fast fallback blur
    const scratch = document.createElement('canvas');
    scratch.width = 64;
    scratch.height = 64;
    const sctx = scratch.getContext('2d');
    if (sctx) {
      sctx.drawImage(img, sx, sy, sw, sh, 0, 0, 64, 64);
    }

    try {
      ctx.save();
      ctx.filter = 'blur(36px) brightness(0.55) saturate(1.2)';
      ctx.drawImage(img, sx, sy, sw, sh, -30, -30, targetSize + 60, targetSize + 60);
      ctx.restore();
    } catch {
      ctx.imageSmoothingEnabled = true;
      ctx.drawImage(scratch, 0, 0, targetSize, targetSize);
    }

    // Radial vignette overlay for focused depth
    const vignette = ctx.createRadialGradient(
      targetSize / 2,
      targetSize / 2,
      targetSize * 0.25,
      targetSize / 2,
      targetSize / 2,
      targetSize * 0.75
    );
    vignette.addColorStop(0, 'rgba(0, 0, 0, 0.05)');
    vignette.addColorStop(0.7, 'rgba(0, 0, 0, 0.35)');
    vignette.addColorStop(1, 'rgba(0, 0, 0, 0.65)');
    ctx.fillStyle = vignette;
    ctx.fillRect(0, 0, targetSize, targetSize);
  } else if (fillMode === 'studio-dark') {
    const grad = ctx.createRadialGradient(
      targetSize / 2,
      targetSize * 0.4,
      targetSize * 0.1,
      targetSize / 2,
      targetSize / 2,
      targetSize * 0.8
    );
    grad.addColorStop(0, '#1e293b');
    grad.addColorStop(0.7, '#0f172a');
    grad.addColorStop(1, '#050811');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, targetSize, targetSize);
  } else if (fillMode === 'solid-dark') {
    ctx.fillStyle = '#090d16';
    ctx.fillRect(0, 0, targetSize, targetSize);
  } else if (fillMode === 'solid-white') {
    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(0, 0, targetSize, targetSize);
  } else {
    // transparent
    ctx.clearRect(0, 0, targetSize, targetSize);
  }

  // 2. Foreground: Draw crisp complete subject with soft natural shadow
  if (fillMode !== 'transparent') {
    ctx.save();
    ctx.shadowColor = 'rgba(0, 0, 0, 0.38)';
    ctx.shadowBlur = Math.round(20 * (drawW / targetSize));
    ctx.shadowOffsetY = Math.round(8 * (drawH / targetSize));
    ctx.drawImage(img, 0, 0, naturalWidth, naturalHeight, dx, dy, drawW, drawH);
    ctx.restore();
  }

  // Direct crisp paint
  ctx.drawImage(img, 0, 0, naturalWidth, naturalHeight, dx, dy, drawW, drawH);

  const dataUrl = canvas.toDataURL(mimeType, quality);

  return {
    canvas,
    dataUrl,
    naturalWidth,
    naturalHeight,
    targetSize,
    scaleRatio,
    drawW,
    drawH,
    dx,
    dy,
  };
}
