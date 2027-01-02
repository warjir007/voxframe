// Tongue rendering: one muscular surface built from a sagittal midline
// (root → body → blade → tip) and rounded cross-sections, painted back to front.
// A slice that rises toward the viewer shows its underside, so tip lifts and
// curls reveal the ventral surface without a separate shape.
import { DentalArchConfig, MouthStyle } from '../../../core/types';
import { getTongueShapeConfigFast, resolveOralPaletteFast } from '../../../core/dentalConfig';
import type { TongueArticulation } from '../../../core/phoneme/types';
import { tongueVisibilityFromGap } from './mouthMotion';
import {
  sharedTongueRenderer, TONGUE_GL_H, TONGUE_GL_W, TONGUE_ORIGIN_Y, TONGUE_VIEW_H, TONGUE_VIEW_W,
} from './tongue3dGl';
import { sharedOralRenderer } from './oral3dGl';
import { ORAL_STAGE_PITCH, solveOralJaw, upperIncisorScreenY } from '../../../core/oral3d';
import { DEFAULT_TONGUE_3D } from '../../../core/tongue3d';

type RGB = [number, number, number];

const SLICES = 18;
const ACROSS = 12;
const CAVITY: RGB = [30, 6, 11];
const VENTRAL: RGB = [150, 70, 92];

const clamp = (v: number, lo = 0, hi = 1) => (v < lo ? lo : v > hi ? hi : v);
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const smooth = (e0: number, e1: number, x: number) => {
  const t = clamp((x - e0) / (e1 - e0));
  return t * t * (3 - 2 * t);
};
const mixRgb = (a: ArrayLike<number>, b: ArrayLike<number>, t: number): RGB => [
  mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t),
];
const rgba = (c: ArrayLike<number>, a = 1) =>
  `rgba(${Math.round(clamp(c[0], 0, 250))},${Math.round(clamp(c[1], 0, 240))},${Math.round(clamp(c[2], 0, 240))},${a.toFixed(3)})`;

/** Monotone-tangent cubic through (ks, vs): smooth, never overshoots. */
function profile(ks: number[], vs: number[], s: number): number {
  let i = 0;
  while (i < ks.length - 2 && s > ks[i + 1]) i++;
  const h = ks[i + 1] - ks[i];
  const t = clamp((s - ks[i]) / h);
  const slope = (j: number) => (vs[j + 1] - vs[j]) / (ks[j + 1] - ks[j]);
  const tangent = (j: number) => {
    if (j === 0) return slope(0);
    if (j === ks.length - 1) return slope(j - 1);
    const a = slope(j - 1);
    const b = slope(j);
    return a * b <= 0 ? 0 : (2 * a * b) / (a + b);
  };
  const t2 = t * t;
  const t3 = t2 * t;
  return (
    (2 * t3 - 3 * t2 + 1) * vs[i] + (t3 - 2 * t2 + t) * h * tangent(i) +
    (-2 * t3 + 3 * t2) * vs[i + 1] + (t3 - t2) * h * tangent(i + 1)
  );
}

export function drawTongueLocal(
  ctx: CanvasRenderingContext2D,
  palateY: number,
  teethEdgeY: number,
  bottomY: number,
  lowerTeethCrownY: number,
  mouthSpan: number,
  openness: number,
  tongueLift: number,
  tongueCurl: number,
  tongueBlade: number,
  tongueProtrusion: number,
  roundness: number,
  mouthStyle: MouthStyle,
  lumScale: number,
  timeSec: number = 0,
  yawDeg: number = 0,
  pitchDeg: number = 0,
  dentalConfig?: DentalArchConfig | null,
  spread: number = 0,
  tongueBack: number = 0,
  tongue?: TongueArticulation,
  tipOnly = false,
  upperTeethEdgeParam?: number,
  lowerTeethCrownParam?: number
) {
  const tc = getTongueShapeConfigFast(dentalConfig);
  // Whole-mouth 3D also draws the teeth, so a hidden tongue must not skip it.
  const fullOral = Boolean(dentalConfig?.oral3d?.full);
  if ((!tc.visible && !fullOral) || openness < 0.04) return;
  const cavityH = bottomY - palateY;
  if (cavityH < 3.0) return;

  const hasUpper = mouthStyle !== 'beak' && (dentalConfig ? dentalConfig.upperShow : mouthStyle !== 'chibi');
  const hasLower = mouthStyle !== 'beak' && (dentalConfig ? dentalConfig.lowerShow : mouthStyle !== 'bunny');
  const gapPx = lowerTeethCrownY - teethEdgeY;
  const visRaw = tongueVisibilityFromGap(gapPx, mouthSpan, openness, roundness, hasUpper && hasLower);
  if (visRaw < 0.02 && !fullOral) return;

  const unit = mouthStyle === 'lips' ? mouthSpan / 100 : 1;
  const closed = mouthStyle === 'lips' ? smooth(0.013, -0.014, gapPx / mouthSpan) : 0;
  const lift = clamp(tongueLift);
  const curl = clamp(tongueCurl, -1, 1);
  const curlUp = Math.max(0, curl);
  const blade = clamp(tongueBlade);
  const back = clamp(tongueBack);
  const prot = clamp(tongueProtrusion);
  const bodyUp = clamp(tongue?.bodyUp ?? Math.max(0.25, back, blade * 0.75));
  const bodyFront = clamp(tongue?.bodyFront ?? 0.5 + blade * 0.4 - back * 0.45);
  const groove = clamp(tongue?.groove ?? 0);
  const lateral = clamp(tongue?.lateral ?? 0);
  const tipUp = smooth(0.12, 0.85, Math.max(lift, curlUp * 0.94)) * (1 - closed * 0.48);
  const extension = mouthStyle === 'lips' ? smooth(0.12, 0.32, prot) : prot > 0.18 ? 1 : 0;

  const emerge = Math.max(smooth(0.08, 0.26, openness), smooth(0.22, 0.64, tipUp), smooth(0.2, 0.65, prot));
  const vis = visRaw * (0.28 + 0.72 * emerge);
  // Whole-oral 3D must show teeth/gums even when the tongue itself is hidden.
  if (vis < 0.03 && !dentalConfig?.oral3d?.full) return;
  if (tipOnly && !(gapPx > 0.35 && extension > 0.12)) return;

  const light = lumScale * (1 - closed * 0.24) * (0.66 + 0.34 * emerge);
  // Whole oral interior in 3D: teeth, gums, palate/cheeks/throat and the
  // tongue in one depth-tested scene; jaw openness drives the mandible.
  // mouthStage skips the 2D teeth draws in this mode (single writer).
  const oral3d = dentalConfig?.oral3d?.full ? dentalConfig.oral3d : null;
  if (oral3d && !tipOnly) {
    const glOral = sharedOralRenderer();
    if (glOral) {
      const tongueCfg = tc.real3d ?? DEFAULT_TONGUE_3D;
      // Size the arch to the mouth, then open the 3D jaw until its incisor gap
      // matches the 2D face, so teeth track the lips exactly.
      const unitPx = mouthSpan * 0.55;
      const jaw = solveOralJaw(oral3d, gapPx / unitPx);
      const yaw = (clamp(yawDeg, -90, 90) * Math.PI) / 180;
      glOral.draw(oral3d, tongueCfg, {
        lift: lift * tc.liftGain, curl: curl * tc.curlGain, blade: blade * tc.bladeGain,
        back, protrude: extension * tc.protrusionGain,
      }, jaw, { yaw: yaw * 0.6, pitch: ORAL_STAGE_PITCH, hideTongue: !tc.visible });
      const w = unitPx * TONGUE_VIEW_W, h = unitPx * TONGUE_VIEW_H;
      const originY = teethEdgeY + upperIncisorScreenY(oral3d) * unitPx;
      ctx.save();
      ctx.globalAlpha *= Math.max(vis, smooth(0.04, 0.09, openness));
      ctx.filter = `brightness(${clamp(lumScale, 0.6, 1.1).toFixed(2)})`;
      ctx.drawImage(glOral.canvas, Math.sin(yaw) * mouthSpan * 0.04 - w / 2, originY - h * TONGUE_ORIGIN_Y, w, h);
      ctx.restore();
      return;
    }
  }
  if (oral3d && tipOnly) return; // already drawn with the full scene
  // Real 3D tongue: same visibility, lighting and speech pose, drawn from a WebGL mesh.
  const real = tc.real3d?.enabled ? tc.real3d : null;
  const gl3d = real ? sharedTongueRenderer() : null;
  if (real && gl3d) {
    gl3d.draw(real, {
      lift: lift * tc.liftGain, curl: curl * tc.curlGain, blade: blade * tc.bladeGain,
      back, protrude: extension * tc.protrusionGain,
    });
    const unitPx = mouthSpan * 0.4 * real.size;
    const w = unitPx * TONGUE_VIEW_W, h = unitPx * TONGUE_VIEW_H;
    // y = 0 of the model rests just above the lower incisors.
    const originY = lowerTeethCrownY - unitPx * (0.04 + real.offsetY);
    const sx = tipOnly ? 0.25 : 0, sw = tipOnly ? 0.5 : 1;
    ctx.save();
    ctx.globalAlpha *= vis;
    ctx.filter = `brightness(${Math.max(0.35, Math.min(1.15, light)).toFixed(2)})`;
    ctx.drawImage(
      gl3d.canvas, sx * TONGUE_GL_W, 0, sw * TONGUE_GL_W, TONGUE_GL_H,
      (sx - 0.5) * w, originY - h * TONGUE_ORIGIN_Y, sw * w, h,
    );
    ctx.restore();
    return;
  }

  const pal = resolveOralPaletteFast(dentalConfig);
  const style = pal.tongueStyle;
  const flat = style === 'anime-flat';
  /** Final colour: portrait luminance, then fade into the cavity when barely visible. */
  const tone = (c: ArrayLike<number>, k = 1): RGB =>
    mixRgb(CAVITY, [c[0] * light * k, c[1] * light * k, c[2] * light * k], vis);

  // ---- Midline: height 0 = lower incisal edge, 1 = upper incisal edge -------
  const yaw = (clamp(yawDeg, -90, 90) * Math.PI) / 180;
  const sinYaw = Math.sin(yaw);
  const drift = tc.microDrift * smooth(0.08, 0.5, openness);
  const q = Math.floor(timeSec * 2) * 0.5;
  const driftX = Math.sin(q * 1.95 + 0.7) * Math.min(0.22, mouthSpan * 0.0024) * drift;
  const driftY = Math.cos(q * 1.75 + 1.4) * Math.min(0.3, cavityH * 0.008) * drift;
  const pitchY = Math.sin((pitchDeg * Math.PI) / 180) * cavityH * 0.045;
  const tipX = driftX + sinYaw * mouthSpan * 0.042;
  const bodyX = driftX * 0.6 + sinYaw * mouthSpan * 0.03;

  const gap = Math.max(3, gapPx);
  const relax = 1 - 0.4 * smooth(0.4, 0.9, openness);
  const raise = Math.max(0, bodyUp - 0.25);
  const bias = clamp(tc.restHeight, -0.65, 0.65) * 0.4 - closed * 0.15;
  const hRoot = 0.52 * relax + 0.7 * raise * (1 - bodyFront) + 0.45 * back + bias;
  const hBody = 0.44 * relax + raise * (0.46 + 0.3 * bodyFront) + 0.14 * back * (1 - bodyFront) + bias;
  // User shape controls: tip reach, jaw-open arch, flattening on rounded vowels.
  const reach = 0.85 + 0.15 * tc.lengthScale;
  const arch = 0.18 * ((tc.archSlopeGain ?? 1) - 1) * smooth(0.2, 0.88, openness);
  const flatten = 1 - 0.25 * clamp(tc.flattenInRound) * smooth(0.2, 0.78, roundness) * (1 - tipUp);
  let hBlade = 0.26 * relax + 0.7 * raise * bodyFront + 0.6 * blade + bias;
  let hTip = -0.04 + 1.06 * tipUp * reach - 0.25 * Math.max(0, -curl) + bias * 0.4;
  hBlade = mix(mix(hBlade, Math.max(hBlade, 0.52), tipUp * 0.7), 0.4, prot);
  hTip = mix(hTip, 0.46, prot);
  // The top surface never climbs toward the viewer; a lifted tip is drawn as
  // the underside that then faces us.
  const heights = [hRoot + arch, (hBody + arch) * flatten, hBlade * flatten, Math.min(hTip, hBlade * flatten)]
    .map((h) => Math.min(1.04, h));
  const HK = [0, 0.4, 0.72, 1];

  // ---- Width and thickness ---------------------------------------------------
  const openWide = smooth(0.5, 1, openness) * (1 - tipUp);
  const styleW = mouthStyle === 'beak' ? 0.84 : mouthStyle === 'bunny' ? 0.9 : 1;
  const halfW = Math.min(
    mouthSpan * 0.43 * (1 - Math.abs(sinYaw) * 0.22),
    mouthSpan * 0.32 * tc.widthScale * styleW *
      (1 + 0.16 * openWide + 0.09 * clamp(spread) - 0.1 * clamp(-spread) - 0.22 * clamp(roundness) + 0.08 * raise * bodyFront)
  );
  const pointed = style === 'pointed' || style === 'forked';
  const tipW = clamp(
    (pointed ? 0.4 : style === 'cute-round' || style === 'heart' ? 0.66 : 0.56) *
      tc.tipWidthScale * (1.1 - tc.tipSharpness * 0.4) * (1 - 0.16 * prot - 0.08 * tipUp),
    0.2,
    0.95
  );
  const widths = [0.84, 1, 0.9 - 0.16 * lateral, 0.76 - 0.08 * lateral, tipW * 0.62];
  const WK = [0, 0.4, 0.72, 0.9, 1];
  widths[3] = Math.max(widths[3], tipW);
  const thick = Math.max(2 * unit, Math.min(cavityH * 0.3, mouthSpan * 0.085) * (tc.thicknessGain ?? 1));
  const forkDepth = style === 'forked' ? Math.max(0.18, tc.forkDepth || 0.45)
    : style === 'heart' ? Math.max(0.12, tc.forkDepth || 0.24) : tc.forkDepth;
  // Side edges drop below the midline (dome). High front vowels brace the edges
  // up against the molars; L lowers them so air passes around the sides.
  const dome = 1 - 0.65 * raise * bodyFront;

  /** Screen point of the surface at position s (0 root .. 1 tip), u (-1 .. 1). */
  const point = (s: number, u: number): [number, number] => {
    const persp = 0.84 + 0.16 * s;
    const side = clamp(1 + (u < 0 ? sinYaw : -sinYaw) * 0.22, 0.62, 1.12);
    const au = Math.abs(u);
    const sideDrop = thick * (0.55 * au ** 2 + 1.1 * au ** 8) * (dome + 0.9 * lateral * smooth(0.35, 0.8, s));
    const channel = thick * (0.3 * groove * Math.exp(-((u / 0.3) ** 2)) +
      0.09 * tc.sulcusDepth * Math.exp(-((u / 0.12) ** 2))) * smooth(0.1, 0.4, s);
    const fork = forkDepth > 0.04 ? thick * forkDepth * 2.2 * Math.exp(-((u / 0.22) ** 2)) * smooth(0.86, 1, s) : 0;
    return [
      mix(bodyX, tipX, s) + u * halfW * profile(WK, widths, s) * persp * side,
      lowerTeethCrownY - profile(HK, heights, s) * gap + sideDrop + channel + fork + driftY + pitchY,
    ];
  };

  ctx.save();
  // Never paint above the upper incisal edge or (outside TH) deep over the lower teeth.
  const upperEdge = Number.isFinite(upperTeethEdgeParam) ? (upperTeethEdgeParam as number) : teethEdgeY;
  const lowerCrown = Number.isFinite(lowerTeethCrownParam) ? (lowerTeethCrownParam as number) : lowerTeethCrownY;
  const roof = hasUpper ? Math.max(palateY, upperEdge - 0.15 * unit) : palateY;
  const floor = tipOnly ? lowerCrown + 3 * unit : bottomY + 0.5 * unit;
  ctx.beginPath();
  ctx.rect(-mouthSpan * 0.62, roof, mouthSpan * 1.24, Math.max(2 * unit, floor - roof));
  ctx.clip();

  const tracePath = (s: number) => {
    for (let k = 0; k <= ACROSS; k++) {
      const [x, y] = point(s, (k / ACROSS) * 2 - 1);
      if (k === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
  };

  if (tipOnly) {
    // TH: the blade lies over the lower incisors and under the upper ones.
    const [lx, ly] = point(0.94, -1);
    const [rx, ry] = point(0.94, 1);
    const top = point(0.94, 0)[1];
    const end = lowerCrown + thick * (0.25 + 0.4 * extension);
    const grad = ctx.createLinearGradient(0, top, 0, end);
    grad.addColorStop(0, rgba(tone(pal.tongueTip, 1.06), extension));
    grad.addColorStop(0.6, rgba(tone(pal.tongueBody), extension));
    grad.addColorStop(1, rgba(tone(pal.tongueRoot), extension));
    ctx.fillStyle = grad;
    ctx.beginPath();
    tracePath(0.94);
    ctx.bezierCurveTo(rx, Math.max(ry, end), tipX + (rx - tipX) * 0.5, end, tipX, end);
    ctx.bezierCurveTo(tipX + (lx - tipX) * 0.5, end, lx, Math.max(ly, end), lx, ly);
    ctx.fill();
    ctx.restore();
    return;
  }

  // ---- Top surface: back to front, each slice covering what lies behind it ---
  const floorY = bottomY + 1.8;
  // One lateral shading span for all slices, so slices never show as stripes.
  const gx0 = bodyX - halfW * 1.04;
  const gx1 = bodyX + halfW * 1.04;
  let prevY = point(0, 0)[1];
  for (let i = 0; i <= SLICES; i++) {
    const sv = i / SLICES;
    const y = point(sv, 0)[1];
    const descent = clamp((y - prevY) / (gap * 0.05), -1, 1);
    prevY = y;
    let base: RGB = mixRgb(pal.tongueRoot, pal.tongueBody, smooth(0, 0.5, sv));
    base = mixRgb(base, pal.tongueTip, smooth(0.6, 1, sv));
    // Depth darkening at the back; surfaces facing down-forward catch the light.
    const shade = flat ? 1 : (0.42 + 0.58 * smooth(0, 0.75, sv)) * (1 + 0.1 * Math.max(0, descent));
    const grad = ctx.createLinearGradient(gx0, 0, gx1, 0);
    for (const u of [-1, -0.68, -0.34, 0, 0.34, 0.68, 1]) {
      let c = tone(base, shade * (flat ? 1 : 1 - 0.46 * Math.abs(u) ** 3 - 0.04 * u));
      if (!flat) {
        const ridge = Math.abs(Math.abs(u) - 0.34) < 0.01 ? (u < 0 ? 0.13 : 0.07) : 0;
        c = mixRgb(c, pal.tongueHighlight, ridge * tc.sheenIntensity * smooth(0.25, 0.8, sv) * vis);
        if (u === 0) c = mixRgb(c, tone(pal.tongueSulcus), 0.22 * tc.sulcusDepth);
      }
      grad.addColorStop((u + 1) / 2, rgba(c));
    }
    const [x0, y0] = point(sv, -1);
    const [x1, y1] = point(sv, 1);
    ctx.fillStyle = grad;
    ctx.beginPath();
    tracePath(sv);
    ctx.quadraticCurveTo(x1 + halfW * 0.07, (y1 + floorY) / 2, x1 - halfW * 0.12, floorY);
    ctx.lineTo(x0 + halfW * 0.12, floorY);
    ctx.quadraticCurveTo(x0 - halfW * 0.07, (y0 + floorY) / 2, x0, y0);
    ctx.fill();
  }

  // Soft shadow from the front rim down to the floor of the mouth.
  const tipTop = point(1, 0)[1];
  const floorShade = ctx.createLinearGradient(0, tipTop, 0, floorY);
  floorShade.addColorStop(0, 'rgba(20,3,7,0)');
  floorShade.addColorStop(1, `rgba(20,3,7,${(flat ? 0.2 : 0.55).toFixed(2)})`);
  ctx.fillStyle = floorShade;
  ctx.beginPath();
  tracePath(1);
  ctx.lineTo(point(1, 1)[0], floorY);
  ctx.lineTo(point(1, -1)[0], floorY);
  ctx.closePath();
  ctx.fill();

  ctx.lineCap = 'round';
  if (flat) {
    // Cartoon style keeps a drawn outline along the front edge.
    ctx.strokeStyle = rgba(tone(pal.tongueSulcus), 0.7);
    ctx.lineWidth = Math.max(0.6, mouthSpan * 0.008);
    ctx.beginPath();
    tracePath(1);
    ctx.stroke();
  }

  const along = (u: number, from: number, to: number) => {
    for (let k = 0; k <= 10; k++) {
      const [x, y] = point(mix(from, to, k / 10), u);
      if (k === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
  };

  // ---- Lifted or curled tip: a rounded underside facing the viewer -----------
  const apexY = lowerTeethCrownY - Math.min(1.04, hTip) * gap + driftY + pitchY;
  const underside = smooth(0, gap * 0.4, point(0.72, 0)[1] - apexY) * (1 - extension);
  if (underside > 0.01) {
    const round = style === 'pointed' || style === 'forked' ? 0.3 : 0.5;
    const endW = halfW * clamp(round * tc.tipWidthScale * (1.15 - tc.tipSharpness * 0.4), 0.22, 0.7) * (1 - 0.15 * curlUp);
    const baseW = halfW * (0.72 - 0.08 * lateral);
    const midY = mix(apexY, floorY, 0.4);
    const ventral = flat ? mixRgb(pal.tongueBody, VENTRAL, 0.5) : VENTRAL;
    const grad = ctx.createLinearGradient(0, apexY, 0, floorY);
    grad.addColorStop(0, rgba(tone(mixRgb(ventral, pal.tongueTip, 0.75), 1.04), underside));
    grad.addColorStop(0.28, rgba(tone(ventral, 1.02), underside));
    grad.addColorStop(1, rgba(tone(ventral, 0.5), underside));
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(bodyX - baseW, floorY);
    ctx.bezierCurveTo(bodyX - baseW * 1.05, midY, tipX - endW * 1.25, apexY, tipX, apexY);
    ctx.bezierCurveTo(tipX + endW * 1.25, apexY, bodyX + baseW * 1.05, midY, bodyX + baseW, floorY);
    ctx.fill();

    if (!flat && mouthStyle !== 'beak') {
      // Frenulum down to the floor, with the two lingual veins.
      const topY = apexY + thick * 0.55;
      ctx.strokeStyle = rgba(tone([214, 128, 140]), 0.7 * underside);
      ctx.lineWidth = Math.max(0.8, mouthSpan * 0.011);
      ctx.beginPath();
      ctx.moveTo(tipX, topY);
      ctx.quadraticCurveTo(tipX * 0.6, (topY + floorY) / 2, bodyX * 0.5, floorY);
      ctx.stroke();
      ctx.strokeStyle = rgba(tone([112, 66, 124]), 0.42 * underside);
      ctx.lineWidth = Math.max(0.9, mouthSpan * 0.014);
      ctx.beginPath();
      for (const side of [-1, 1]) {
        const vx = tipX + side * endW * 0.4;
        ctx.moveTo(vx, topY + thick * 0.1);
        ctx.quadraticCurveTo(vx + side * endW * 0.35, (topY + floorY) / 2, vx + side * endW * 0.25, floorY - 1);
      }
      ctx.stroke();
      // Wet highlight following the rounded rim.
      ctx.strokeStyle = rgba(tone(pal.tongueHighlight), 0.4 * tc.sheenIntensity * underside);
      ctx.lineWidth = Math.max(0.8, mouthSpan * 0.012);
      ctx.beginPath();
      ctx.moveTo(tipX - endW * 0.6, apexY + thick * 0.34);
      ctx.quadraticCurveTo(tipX, apexY + thick * 0.04, tipX + endW * 0.6, apexY + thick * 0.34);
      ctx.stroke();
    }
  }

  const dorsal = (1 - underside) * vis;
  if (!flat && dorsal > 0.1 && mouthStyle !== 'beak') {
    // Median sulcus and broken wet highlights follow the surface as it moves.
    ctx.strokeStyle = rgba(tone(pal.tongueSulcus), Math.min(0.75, (0.3 * tc.sulcusDepth + 0.35 * groove) * dorsal));
    ctx.lineWidth = Math.max(0.7, mouthSpan * 0.01);
    ctx.beginPath();
    along(0, 0.18, 0.9);
    ctx.stroke();
    ctx.strokeStyle = rgba(pal.tongueHighlight, Math.min(0.34, 0.2 * tc.sheenIntensity * dorsal));
    ctx.lineWidth = Math.max(0.8, mouthSpan * 0.014);
    ctx.beginPath();
    along(-0.36, 0.52, 0.74);
    along(0.3, 0.7, 0.82);
    ctx.stroke();
  }

  // Papillae, fixed to surface coordinates so they travel with the tongue.
  if ((style === 'anatomical' || style === 'cute-round') && cavityH > 6 && dorsal > 0.2) {
    const count = style === 'anatomical' ? 64 : 24;
    const r = clamp(mouthSpan * 0.0052, 0.28, 0.8);
    for (let i = 0; i < count; i++) {
      const h1 = (((i + 1) * 2654435761) >>> 0) / 4294967296;
      const h2 = (((i * 7 + 3) * 2246822519) >>> 0) / 4294967296;
      const [x, y] = point(0.25 + h2 * 0.68, (h1 * 2 - 1) * 0.74);
      ctx.fillStyle = rgba(tone(i % 3 ? pal.tongueSulcus : pal.tongueHighlight), 0.17 * dorsal);
      ctx.beginPath();
      ctx.ellipse(x, y, r, r * 0.7, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  if (style === 'cat-rough' && cavityH > 6) {
    ctx.strokeStyle = rgba(tone(pal.tongueSulcus), 0.4 * dorsal);
    ctx.lineWidth = Math.max(0.65, mouthSpan * 0.0085);
    ctx.beginPath();
    for (let i = 0; i < 20; i++) {
      const h1 = (((i + 5) * 2654435761) >>> 0) / 4294967296;
      const h2 = (((i * 11 + 2) * 2246822519) >>> 0) / 4294967296;
      const [x, y] = point(0.3 + h2 * 0.6, (h1 * 2 - 1) * 0.72);
      ctx.moveTo(x, y);
      ctx.lineTo(x, y - clamp(cavityH * 0.055, 0.9, 2.1));
    }
    ctx.stroke();
  }

  ctx.restore();
}
