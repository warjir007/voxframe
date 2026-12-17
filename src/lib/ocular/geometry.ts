// Split from ocularExpression.ts (behaviour-preserving modularization): geometry responsibility.
import { BuildEyesInput, BuiltEyeGeometry, EyeAnchorNormalized } from './types';

export const EYE_GEOMETRY_RATIOS = {
  defaultAnchorRadiusNorm: 0.06,
  irisRatio: 0.52,
  pupilRatio: 0.42,
  highlightRatio: 0.16,
} as const;

export function createEmptyBuiltEyeGeometry(side: 'left' | 'right'): BuiltEyeGeometry {
  return {
    side,
    cx: 0,
    cy: 0,
    r: 10,
    irisR: 4.5,
    pupilR: 2,
    highlightR: 1,
    maxOffset: 5,
    offsetX: 0,
    offsetY: 0,
    highlightX: 0,
    highlightY: 0,
    squint: 0,
    lidScaleY: 1,
    blink: 0,
    irisScale: 1,
  };
}

export function buildOneInto(
  anchor: EyeAnchorNormalized,
  side: 'left' | 'right',
  width: number,
  height: number,
  blinkVal: number,
  eyeLookX: number,
  eyeLookY: number,
  irisScale: number,
  pupilScale: number,
  squint: number,
  out: BuiltEyeGeometry
): BuiltEyeGeometry {
  const cx = anchor.x * width;
  const cy = anchor.y * height;
  const r = Math.max(4, anchor.r * width);
  const userIrisScale =
    typeof anchor.irisScale === 'number' && Number.isFinite(anchor.irisScale)
      ? Math.max(0.45, Math.min(1.45, anchor.irisScale))
      : 1.0;
  const emoIrisScale = Math.max(0.7, Math.min(1.35, irisScale));
  const effIrisScale = userIrisScale * emoIrisScale;
  const irisR = Math.max(
    1.5,
    Math.min(r * 0.92, r * EYE_GEOMETRY_RATIOS.irisRatio * effIrisScale)
  );
  const effPupilScale = Math.max(0.55, Math.min(1.45, pupilScale));
  const pupilR = Math.max(
    0.8,
    Math.min(irisR * 0.88, irisR * EYE_GEOMETRY_RATIOS.pupilRatio * effPupilScale)
  );
  const highlightR = Math.max(0.6, irisR * EYE_GEOMETRY_RATIOS.highlightRatio);
  const maxOffset = Math.max(0, r - irisR);

  let offsetX = Math.max(-1, Math.min(1, eyeLookX)) * maxOffset;
  let offsetY = -Math.max(-1, Math.min(1, eyeLookY)) * maxOffset;

  const mag = Math.hypot(offsetX, offsetY);
  if (mag > maxOffset && mag > 0.0001) {
    const s = maxOffset / mag;
    offsetX *= s;
    offsetY *= s;
  }

  const clampedSquint = Math.max(-0.32, Math.min(0.75, squint));
  const clampedBlink = Math.max(0, Math.min(1, blinkVal));
  const squintScale = clampedSquint >= 0 ? 1 - clampedSquint * 0.72 : 1 - clampedSquint * 0.45;
  const lidScaleY = Math.max(0.05, Math.min(1.22, squintScale * (1 - clampedBlink)));

  out.side = side;
  out.cx = cx;
  out.cy = cy;
  out.r = r;
  out.irisR = irisR;
  out.pupilR = pupilR;
  out.highlightR = highlightR;
  out.maxOffset = maxOffset;
  out.offsetX = offsetX;
  out.offsetY = offsetY;
  out.highlightX = cx + offsetX - irisR * 0.28;
  out.highlightY = cy + offsetY - irisR * 0.28;
  out.squint = clampedSquint;
  out.lidScaleY = lidScaleY;
  out.blink = clampedBlink;
  out.irisScale = effIrisScale;
  return out;
}

/**
 * Zero-allocation version of buildEyes for the 60fps animation loop.
 */
export function buildEyesInto(
  {
    leftAnchor,
    rightAnchor,
    width,
    height,
    lookX = 0,
    lookY = 0,
    leftLookX,
    leftLookY,
    rightLookX,
    rightLookY,
    irisScale = 1,
    pupilScale = 1,
    squint = 0,
    blinkLeft = 0,
    blinkRight = 0,
  }: BuildEyesInput,
  leftOut: BuiltEyeGeometry,
  rightOut: BuiltEyeGeometry
): void {
  buildOneInto(
    leftAnchor,
    'left',
    width,
    height,
    blinkLeft,
    leftLookX ?? lookX,
    leftLookY ?? lookY,
    irisScale,
    pupilScale,
    squint,
    leftOut
  );
  buildOneInto(
    rightAnchor,
    'right',
    width,
    height,
    blinkRight,
    rightLookX ?? lookX,
    rightLookY ?? lookY,
    irisScale,
    pupilScale,
    squint,
    rightOut
  );
}

/**
 * Builds per-eye eyeball & eyelid geometry from normalized anchors.
 * Strictly simplified: no mouse tracking overhead.
 */
export function buildEyes(input: BuildEyesInput): { left: BuiltEyeGeometry; right: BuiltEyeGeometry } {
  const left = createEmptyBuiltEyeGeometry('left');
  const right = createEmptyBuiltEyeGeometry('right');
  buildEyesInto(input, left, right);
  return { left, right };
}
