// Pure square-cover crop geometry, shared by core portrait fitting and
// the player renderer. Lives in core so core never imports player.

export function computeSquareCoverCrop(
  naturalWidth: number,
  naturalHeight: number
): { sx: number; sy: number; sw: number; sh: number } {
  const w = Math.max(1, naturalWidth);
  const h = Math.max(1, naturalHeight);
  const imgAspect = w / h;
  let sx = 0;
  let sy = 0;
  let sw = w;
  let sh = h;

  if (imgAspect > 1) {
    sw = h;
    sx = (w - sw) * 0.5;
  } else if (imgAspect < 1) {
    sh = w;
    sy = Math.max(0, (h - sh) * 0.25);
  }

  return { sx, sy, sw, sh };
}
