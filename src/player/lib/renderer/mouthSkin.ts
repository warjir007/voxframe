// Optional speech-driven perioral micro-creases.
//
// Pure maths (no DOM / state). Coordinates are normalised by mouth width:
//   x = |u| / mouthWidth  (right side; the left side is mirrored by the caller)
//   y = v / mouthWidth    (mouth-local, down positive, origin at mouth centre)
// The returned value is an additive shade delta: negative darkens the crease
// line, positive adds a soft ridge highlight next to the nasolabial fold.
//
// These are deliberately tiny (a few percent of luminance) and only sampled
// when the user enables the opt-in "micro wrinkles" switch.

interface CreaseSeg {
  x0: number;
  y0: number;
  ux: number;
  uy: number;
  nx: number;
  ny: number;
  len: number;
  taper: number;
}

function makeSeg(x0: number, y0: number, x1: number, y1: number): CreaseSeg {
  const dx = x1 - x0;
  const dy = y1 - y0;
  const len = Math.max(0.001, Math.hypot(dx, dy));
  const ux = dx / len;
  const uy = dy / len;
  return { x0, y0, ux, uy, nx: -uy, ny: ux, len, taper: len * 0.18 };
}

function segBell(
  s: CreaseSeg,
  x: number,
  y: number,
  width: number,
  normalOffset = 0
): number {
  const dx = x - s.x0;
  const dy = y - s.y0;
  const along = dx * s.ux + dy * s.uy;
  if (along <= 0 || along >= s.len) return 0;
  const d = dx * s.nx + dy * s.ny - normalOffset;
  const ad = d < 0 ? -d : d;
  if (ad >= width) return 0;
  const f = 1 - ad / width;
  const bell = f * f * (3 - 2 * f);
  let end = 1;
  if (along < s.taper) {
    const t = along / s.taper;
    end = t * t * (3 - 2 * t);
  } else {
    const remain = s.len - along;
    if (remain < s.taper) {
      const t = remain / s.taper;
      end = t * t * (3 - 2 * t);
    }
  }
  return bell * end;
}

// Nasolabial fold: alar base -> lateral to the mouth corner.
const NASO = makeSeg(0.34, -0.55, 0.62, 0.06);
// Commissure fan: two short perioral micro-lines radiating out from each corner.
const CORNER_UP = makeSeg(0.52, -0.04, 0.66, -0.13);
const CORNER_DN = makeSeg(0.52, 0.04, 0.66, 0.13);
// Malar cheek micro-lines (apple-cheek compression during speech / smiles).
const MALAR_A = makeSeg(0.6, -0.36, 0.79, -0.24);
const MALAR_B = makeSeg(0.66, -0.17, 0.82, -0.08);

const NASO_W = 0.03;
const NASO_GAIN = 0.05;
const NASO_HL_W = 0.028;
const NASO_HL_OFFSET = -0.028;
const NASO_HL_GAIN = 0.014;
const CORNER_W = 0.016;
const CORNER_GAIN = 0.03;
const MALAR_W = 0.018;
const MALAR_GAIN = 0.022;
const MALAR_HL_W = 0.022;
const MALAR_HL_OFFSET = -0.022;
const MALAR_HL_GAIN = 0.007;

/**
 * Sample the additive shade delta of the speech-driven micro-creases.
 * `nasoDrive`, `cornerDrive`, `malarDrive` are 0..~1.5 and already include the
 * user intensity; `skinGuard` (0..1) keeps the creases off clothing/background
 * and out of the lip band (caller passes cheekColorGuard).
 */
export function samplePerioralCreaseShade(
  xAbs: number,
  y: number,
  nasoDrive: number,
  cornerDrive: number,
  malarDrive: number,
  skinGuard = 1
): number {
  if (skinGuard <= 0.001) return 0;
  if (nasoDrive <= 0.0005 && cornerDrive <= 0.0005 && malarDrive <= 0.0005) return 0;
  if (xAbs < 0.28 || xAbs > 0.9 || y < -0.66 || y > 0.24) return 0;

  let out = 0;
  if (nasoDrive > 0.0005) {
    const dark = segBell(NASO, xAbs, y, NASO_W);
    const ridge = segBell(NASO, xAbs, y, NASO_HL_W, NASO_HL_OFFSET);
    out += nasoDrive * (ridge * NASO_HL_GAIN - dark * NASO_GAIN);
  }
  if (cornerDrive > 0.0005) {
    const lines =
      segBell(CORNER_UP, xAbs, y, CORNER_W) + segBell(CORNER_DN, xAbs, y, CORNER_W);
    out -= cornerDrive * lines * CORNER_GAIN;
  }
  if (malarDrive > 0.0005) {
    const dark =
      segBell(MALAR_A, xAbs, y, MALAR_W) + segBell(MALAR_B, xAbs, y, MALAR_W);
    const ridge =
      segBell(MALAR_A, xAbs, y, MALAR_HL_W, MALAR_HL_OFFSET) +
      segBell(MALAR_B, xAbs, y, MALAR_HL_W, MALAR_HL_OFFSET);
    out += malarDrive * (ridge * MALAR_HL_GAIN - dark * MALAR_GAIN);
  }

  out *= skinGuard;
  return Math.max(-0.12, Math.min(0.05, out));
}
