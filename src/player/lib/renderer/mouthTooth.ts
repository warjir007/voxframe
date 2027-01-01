// Single-tooth role classification and trace/fill rendering.
// Split verbatim from mouth.ts (behaviour-preserving modularization).
import { ToothSpec } from '../../../core/types';
import { AnatomicalToothRole } from './types';

export function getToothRole(i: number, count: number): AnatomicalToothRole {
  const distFromMid = Math.abs(i + 0.5 - count * 0.5);
  if (distFromMid < 0.75) return 'central';
  if (distFromMid < 1.75) return 'lateral';
  if (distFromMid < 2.75) return 'canine';
  return 'premolar';
}

export function traceAndFillSingleTooth(
  sCtx: CanvasRenderingContext2D,
  spec: ToothSpec | null,
  xL: number,
  xR: number,
  wDraw: number,
  xMid: number,
  topYL: number,
  topYR: number,
  botYL: number,
  botYR: number,
  localH: number,
  isUpper: boolean,
  isDefaultCanine: boolean,
  phiMid: number,
  enamelLum: number,
  persp: number,
  visibility: number,
  openness: number,
  toothRole: AnatomicalToothRole = 'central',
  isRealisticStyle: boolean = true,
  skipStaticOverbite: boolean = false,
  archPhi: number = phiMid
) {
  if (spec && (!spec.enabled || spec.type === 'missing')) {
    return;
  }

  const crownTopY = 0.5 * (topYL + topYR);
  const crownBotY = 0.5 * (botYL + botYR);
  const tType = spec?.type ?? 'normal';
  const pointiness = spec
    ? spec.pointiness
    : isDefaultCanine || toothRole === 'canine'
      ? 0.30
      : toothRole === 'premolar'
        ? 0.16
        : 0.05;
  const tiltRad = spec && Math.abs(spec.tiltDeg) > 0.2 ? (spec.tiltDeg * Math.PI) / 180 : 0;

  sCtx.save();
  if (tiltRad !== 0) {
    const pivotY = isUpper ? crownTopY : crownBotY;
    sCtx.translate(xMid, pivotY);
    sCtx.rotate(tiltRad);
    sCtx.translate(-xMid, -pivotY);
  }

  const sinPhi = Math.sin(phiMid);
  const cosPhi = Math.max(0.08, Math.cos(phiMid));
  // Natural anterior brightness & warmth differentiation:
  // centrals lead slightly brightest, laterals softly dimmer, canines slightly warmer dentin-toned
  const roleShadeMul =
    !isRealisticStyle
      ? 1.0
      : toothRole === 'central'
        ? 1.015
        : toothRole === 'lateral'
          ? 0.966
          : toothRole === 'canine'
            ? 0.958
            : 0.928;
  const roleWarmR = isRealisticStyle && toothRole === 'canine' ? 3 : isRealisticStyle && toothRole === 'premolar' ? 1 : 0;
  const roleWarmG = isRealisticStyle && toothRole === 'canine' ? 0 : 0;
  const roleWarmB = isRealisticStyle && toothRole === 'canine' ? -9 : isRealisticStyle && toothRole === 'premolar' ? -5 : isRealisticStyle && toothRole === 'lateral' ? -2 : 0;
  const archLight = Math.max(0.20, (0.18 + 0.82 * Math.pow(cosPhi, 1.30)) * (0.30 + 0.70 * persp));
  const baseShade = (isUpper ? 248 : 239) * enamelLum * archLight * roleShadeMul;
  // Subtle warm inner-cheek bounce softens deep buccal teeth so they stay organic pink-ivory instead of flat grey
  const buccalWarmBounce = isRealisticStyle ? Math.max(0, 1 - cosPhi) * 14 * archLight : 0;
  const r = Math.min(254, Math.max(0, Math.round(baseShade + roleWarmR + buccalWarmBounce * 0.45)));
  const g = Math.min(250, Math.max(0, Math.round(baseShade - (isUpper ? 3 : 5) + roleWarmG)));
  const b = Math.min(244, Math.max(0, Math.round(baseShade - (isUpper ? 9 : 12) + roleWarmB)));

  const isSharp = tType === 'fang' || tType === 'snaggle' || pointiness > 0.45;
  const tipSharpAmt =
    tType === 'fang' || tType === 'snaggle'
      ? Math.max(0.55, pointiness)
      : pointiness;

  // Anatomical mesial vs distal asymmetry: distal incisal corner rounds subtly softer than mesial
  // Lighting rotates with the camera; the mesial corner stays toward the midline.
  const natural = isRealisticStyle && spec;
  const isRightSide = (natural ? archPhi : phiMid) >= 0;
  const isIncisor = natural && (toothRole === 'central' || toothRole === 'lateral');
  const mesialInset = wDraw * (toothRole === 'lateral' ? 0.12 : 0.08);
  const distalInset = wDraw * (toothRole === 'lateral' ? 0.19 : 0.13);
  const leftIncInset = isRightSide ? mesialInset : distalInset;
  const rightIncInset = isRightSide ? distalInset : mesialInset;
  const zenithOffsetX =
    isUpper && (toothRole === 'central' || toothRole === 'canine')
      ? (isRightSide ? wDraw * 0.075 : -wDraw * 0.075)
      : 0;

  sCtx.beginPath();
  if (isUpper) {
    const gumInset = wDraw * 0.11;
    sCtx.moveTo(xL + gumInset, topYL + localH * 0.08);
    sCtx.quadraticCurveTo(
      xMid + zenithOffsetX,
      crownTopY - localH * 0.085,
      xR - gumInset,
      topYR + localH * 0.08
    );

    if (tType === 'fang' || tType === 'snaggle') {
      const waistYL = topYL + localH * 0.48;
      const waistYR = topYR + localH * 0.48;
      const apexX = xMid + (tType === 'snaggle' ? wDraw * 0.08 : 0);
      const neckXInset = wDraw * (0.14 + tipSharpAmt * 0.18);
      sCtx.quadraticCurveTo(xR + wDraw * 0.02, waistYR, xR - neckXInset, botYR - localH * 0.22);
      sCtx.quadraticCurveTo(apexX + wDraw * 0.06 * (1 - tipSharpAmt * 0.7), crownBotY, apexX, crownBotY + localH * 0.08);
      sCtx.quadraticCurveTo(apexX - wDraw * 0.06 * (1 - tipSharpAmt * 0.7), crownBotY, xL + neckXInset, botYL - localH * 0.22);
      sCtx.quadraticCurveTo(xL - wDraw * 0.02, waistYL, xL + gumInset, topYL + localH * 0.08);
    } else if (tType === 'round') {
      sCtx.quadraticCurveTo(xR + wDraw * 0.06, topYR + localH * 0.56, xR - wDraw * 0.16, botYR - localH * 0.08);
      sCtx.quadraticCurveTo(xMid, crownBotY + localH * 0.1, xL + wDraw * 0.16, botYL - localH * 0.08);
      sCtx.quadraticCurveTo(xL - wDraw * 0.06, topYL + localH * 0.56, xL + gumInset, topYL + localH * 0.08);
    } else if (tType === 'flat') {
      sCtx.lineTo(xR - wDraw * 0.04, botYR - localH * 0.04);
      sCtx.lineTo(xL + wDraw * 0.04, botYL - localH * 0.04);
      sCtx.closePath();
    } else if (isIncisor) {
      // Broad cutting edge with small rounded corners rather than a single cusp.
      sCtx.quadraticCurveTo(xR + wDraw * 0.025, topYR + localH * 0.46, xR, botYR - localH * 0.16);
      sCtx.quadraticCurveTo(xR, botYR, xR - rightIncInset, botYR);
      sCtx.lineTo(xL + leftIncInset, botYL);
      sCtx.quadraticCurveTo(xL, botYL, xL, botYL - localH * 0.12);
      sCtx.quadraticCurveTo(xL - wDraw * 0.025, topYL + localH * 0.46, xL + gumInset, topYL);
    } else {
      const cuspDip =
        toothRole === 'canine'
          ? localH * (0.095 + tipSharpAmt * 0.14)
          : toothRole === 'premolar'
            ? localH * 0.08
            : localH * (0.026 + tipSharpAmt * 0.08);
      const shoulderL = leftIncInset + tipSharpAmt * wDraw * 0.07;
      const shoulderR = rightIncInset + tipSharpAmt * wDraw * 0.07;
      const cuspX =
        toothRole === 'canine'
          ? xMid + (isRightSide ? -wDraw * 0.05 : wDraw * 0.05)
          : xMid;
      sCtx.quadraticCurveTo(xR + wDraw * 0.036, topYR + localH * 0.52, xR - shoulderR, botYR - localH * 0.09);
      sCtx.quadraticCurveTo(cuspX, crownBotY + cuspDip, xL + shoulderL, botYL - localH * 0.09);
      sCtx.quadraticCurveTo(xL - wDraw * 0.036, topYL + localH * 0.52, xL + gumInset, topYL + localH * 0.08);
    }
  } else {
    const gumInset = wDraw * 0.10;
    if (tType === 'fang' || tType === 'snaggle') {
      const apexX = xMid + (tType === 'snaggle' ? wDraw * 0.07 : 0);
      const neckXInset = wDraw * (0.14 + tipSharpAmt * 0.18);
      sCtx.moveTo(xL + neckXInset, topYL + localH * 0.22);
      sCtx.quadraticCurveTo(apexX - wDraw * 0.06 * (1 - tipSharpAmt * 0.7), crownTopY, apexX, crownTopY - localH * 0.08);
      sCtx.quadraticCurveTo(apexX + wDraw * 0.06 * (1 - tipSharpAmt * 0.7), crownTopY, xR - neckXInset, topYR + localH * 0.22);
      sCtx.quadraticCurveTo(xR + wDraw * 0.02, topYR + localH * 0.55, xR - gumInset, botYR);
      sCtx.quadraticCurveTo(xMid, crownBotY + localH * 0.06, xL + gumInset, botYL);
      sCtx.quadraticCurveTo(xL - wDraw * 0.02, topYL + localH * 0.55, xL + neckXInset, topYL + localH * 0.22);
    } else if (tType === 'round') {
      sCtx.moveTo(xL + wDraw * 0.16, topYL + localH * 0.12);
      sCtx.quadraticCurveTo(xMid, crownTopY - localH * 0.1, xR - wDraw * 0.16, topYR + localH * 0.12);
      sCtx.quadraticCurveTo(xR + wDraw * 0.05, topYR + localH * 0.54, xR - wDraw * 0.12, botYR);
      sCtx.quadraticCurveTo(xMid, crownBotY + localH * 0.05, xL + wDraw * 0.12, botYL);
      sCtx.quadraticCurveTo(xL - wDraw * 0.05, topYL + localH * 0.54, xL + wDraw * 0.16, topYL + localH * 0.12);
    } else if (tType === 'flat') {
      sCtx.moveTo(xL + wDraw * 0.05, topYL + localH * 0.04);
      sCtx.lineTo(xR - wDraw * 0.05, topYR + localH * 0.04);
      sCtx.lineTo(xR - wDraw * 0.08, botYR);
      sCtx.lineTo(xL + wDraw * 0.08, botYL);
    } else if (isIncisor) {
      sCtx.moveTo(xL + leftIncInset, topYL);
      sCtx.lineTo(xR - rightIncInset, topYR);
      sCtx.quadraticCurveTo(xR, topYR, xR, topYR + localH * 0.10);
      sCtx.quadraticCurveTo(xR + wDraw * 0.02, topYR + localH * 0.54, xR - gumInset, topYR);
      sCtx.quadraticCurveTo(xMid, crownBotY + localH * 0.06, xL + gumInset, botYL);
      sCtx.quadraticCurveTo(xL - wDraw * 0.02, topYL + localH * 0.54, xL, topYL + localH * 0.10);
      sCtx.quadraticCurveTo(xL, topYL, xL + leftIncInset, topYL);
    } else {
      const cuspRise =
        toothRole === 'canine'
          ? localH * (0.085 + tipSharpAmt * 0.14)
          : localH * (0.022 + tipSharpAmt * 0.09);
      const shoulderL = leftIncInset + tipSharpAmt * wDraw * 0.06;
      const shoulderR = rightIncInset + tipSharpAmt * wDraw * 0.06;
      sCtx.moveTo(xL + shoulderL, topYL + localH * 0.09);
      sCtx.quadraticCurveTo(xMid, crownTopY - cuspRise, xR - shoulderR, topYR + localH * 0.09);
      sCtx.quadraticCurveTo(xR + wDraw * 0.03, topYR + localH * 0.52, xR - gumInset, botYR);
      sCtx.quadraticCurveTo(xMid, crownBotY + localH * 0.06, xL + gumInset, botYL);
      sCtx.quadraticCurveTo(xL - wDraw * 0.03, topYL + localH * 0.52, xL + shoulderL, topYL + localH * 0.09);
    }
  }
  sCtx.closePath();

  const gradTopY = Math.min(topYL, topYR);
  const gradBotY = Math.max(botYL, botYR);
  const enamelGrad = sCtx.createLinearGradient(0, gradTopY, 0, gradBotY);
  if (tType === 'gold') {
    const gScale = Math.max(0.45, Math.min(1.15, archLight * enamelLum));
    enamelGrad.addColorStop(0, `rgb(${Math.round(168 * gScale)}, ${Math.round(122 * gScale)}, ${Math.round(28 * gScale)})`);
    enamelGrad.addColorStop(0.32, `rgb(${Math.min(255, Math.round(252 * gScale))}, ${Math.min(240, Math.round(212 * gScale))}, ${Math.round(92 * gScale)})`);
    enamelGrad.addColorStop(0.7, `rgb(${Math.round(218 * gScale)}, ${Math.round(166 * gScale)}, ${Math.round(38 * gScale)})`);
    enamelGrad.addColorStop(1, `rgb(${Math.round(148 * gScale)}, ${Math.round(104 * gScale)}, ${Math.round(22 * gScale)})`);
  } else if (isUpper) {
    // Cervical gingival-sulcus crevice + warm cervical dentin + ivory mid-crown + subtle warm mamelon edge + cool vitreous translucent incisal halo
    const incisalCool = isRealisticStyle ? 10 : 0;
    enamelGrad.addColorStop(
      0,
      `rgb(${Math.max(0, r - 48)}, ${Math.max(0, g - 55)}, ${Math.max(0, b - 52)})`
    );
    enamelGrad.addColorStop(
      0.14,
      `rgb(${Math.max(0, r - 10)}, ${Math.max(0, g - 16)}, ${Math.max(0, b - 24)})`
    );
    enamelGrad.addColorStop(0.46, `rgb(${r}, ${g}, ${b})`);
    enamelGrad.addColorStop(
      0.79,
      `rgb(${Math.min(255, r + (isRealisticStyle ? 2 : 0))}, ${Math.max(0, g - 5)}, ${Math.max(0, b - (isRealisticStyle ? 10 : 5))})`
    );
    enamelGrad.addColorStop(
      0.92,
      `rgb(${Math.max(0, r - 20 - incisalCool)}, ${Math.max(0, g - 15)}, ${Math.max(0, b - 4 + incisalCool)})`
    );
    enamelGrad.addColorStop(
      1,
      `rgb(${Math.max(0, r - 29 - incisalCool)}, ${Math.max(0, g - 21)}, ${Math.max(0, b - 7 + incisalCool)})`
    );
  } else {
    const incisalCool = isRealisticStyle ? 8 : 0;
    enamelGrad.addColorStop(
      0,
      `rgb(${Math.max(0, r - 22 - incisalCool)}, ${Math.max(0, g - 15)}, ${Math.max(0, b - 4 + incisalCool)})`
    );
    enamelGrad.addColorStop(
      0.14,
      `rgb(${Math.max(0, r - 10 - incisalCool * 0.5)}, ${Math.max(0, g - 7)}, ${Math.max(0, b - 3 + incisalCool * 0.4)})`
    );
    enamelGrad.addColorStop(0.32, `rgb(${Math.min(255, r + 3)}, ${Math.min(252, g + 2)}, ${Math.min(246, b + 1)})`);
    enamelGrad.addColorStop(
      0.72,
      `rgb(${Math.max(0, r - 16)}, ${Math.max(0, g - 22)}, ${Math.max(0, b - 28)})`
    );
    enamelGrad.addColorStop(
      1,
      `rgb(${Math.max(0, r - 56)}, ${Math.max(0, g - 65)}, ${Math.max(0, b - 60)})`
    );
  }
  sCtx.fillStyle = enamelGrad;
  sCtx.fill();

  // Subtle developmental labial lobes (two faint vertical flutes) on anterior realistic incisors for organic enamel relief
  if (
    isRealisticStyle &&
    tType !== 'gold' &&
    tType !== 'flat' &&
    (toothRole === 'central' || toothRole === 'lateral') &&
    Math.abs(phiMid) < 0.72 &&
    wDraw > 3.2 &&
    localH > 4.6
  ) {
    const fluteAlpha = (toothRole === 'central' ? 0.085 : 0.055) * Math.max(0.3, cosPhi) * visibility;
    sCtx.save();
    sCtx.clip();
    const fluteW = Math.max(0.45, wDraw * 0.09);
    const fY0 = isUpper ? crownTopY + localH * 0.24 : crownTopY + localH * 0.08;
    const fY1 = isUpper ? crownBotY - localH * 0.08 : crownBotY - localH * 0.24;
    const fGrad = sCtx.createLinearGradient(0, fY0, 0, fY1);
    fGrad.addColorStop(0, 'rgba(60, 28, 34, 0)');
    fGrad.addColorStop(0.55, `rgba(62, 30, 36, ${fluteAlpha.toFixed(3)})`);
    fGrad.addColorStop(1, `rgba(48, 22, 28, ${(fluteAlpha * 0.6).toFixed(3)})`);
    sCtx.fillStyle = fGrad;
    sCtx.fillRect(xMid - wDraw * 0.22 - fluteW * 0.5, fY0, fluteW, fY1 - fY0);
    sCtx.fillRect(xMid + wDraw * 0.22 - fluteW * 0.5, fY0, fluteW, fY1 - fY0);
    sCtx.restore();
  }

  // Asymmetric 3D cylindrical wrap: mesial (camera-facing) side catches light while distal side wraps into warm buccal shadow
  const turnFrac = Math.max(-0.85, Math.min(0.85, sinPhi));
  const leftSideDark =
    (tType === 'gold' ? 0.30 : 0.22) +
    Math.max(0, -turnFrac) * 0.38 +
    Math.max(0, turnFrac) * 0.05;
  const rightSideDark =
    (tType === 'gold' ? 0.30 : 0.22) +
    Math.max(0, turnFrac) * 0.38 +
    Math.max(0, -turnFrac) * 0.05;
  const hiStop =
    toothRole === 'canine'
      ? Math.max(0.22, Math.min(0.78, 0.50 + (isRightSide ? -0.14 : 0.14) - turnFrac * 0.22))
      : Math.max(0.20, Math.min(0.80, 0.50 - turnFrac * 0.28));
  const cylGrad = sCtx.createLinearGradient(xL, 0, xR, 0);
  cylGrad.addColorStop(0, `rgba(34, 8, 13, ${leftSideDark})`);
  cylGrad.addColorStop(Math.max(0.08, hiStop - 0.18), 'rgba(255, 255, 255, 0)');
  cylGrad.addColorStop(
    hiStop,
    `rgba(255, 255, 255, ${(tType === 'gold' ? 0.30 : isSharp ? 0.18 : 0.115) * Math.max(0.35, cosPhi) * visibility})`
  );
  cylGrad.addColorStop(Math.min(0.92, hiStop + 0.20), 'rgba(255, 255, 255, 0)');
  cylGrad.addColorStop(1, `rgba(34, 8, 13, ${rightSideDark})`);
  sCtx.fillStyle = cylGrad;
  sCtx.fill();

  // Dual-lobe labial enamel specular reflection: soft broad studio sheen + tight crisp wet glint
  if (Math.abs(phiMid) < 0.94 && localH > 3.6 && wDraw > 1.7) {
    const specX = xMid - sinPhi * wDraw * (toothRole === 'canine' ? 0.16 : 0.22);
    const specY = isUpper
      ? crownTopY + localH * (isSharp ? 0.34 : 0.40)
      : crownTopY + Math.min(localH * 0.33, 3.0);
    sCtx.fillStyle = `rgba(255, 253, 250, ${(tType === 'gold' ? 0.42 : 0.21) * Math.max(0.30, cosPhi) * visibility})`;
    sCtx.beginPath();
    sCtx.ellipse(
      specX,
      specY,
      Math.max(0.65, wDraw * (isSharp ? 0.15 : 0.22)),
      Math.max(0.8, localH * (isSharp ? 0.23 : 0.19)),
      phiMid * 0.22,
      0,
      Math.PI * 2
    );
    sCtx.fill();

    if (isRealisticStyle && localH > 4.2 && wDraw > 2.4) {
      sCtx.fillStyle = `rgba(255, 255, 255, ${(tType === 'gold' ? 0.52 : 0.34) * Math.max(0.28, cosPhi) * visibility})`;
      sCtx.beginPath();
      sCtx.ellipse(
        specX + (isRightSide ? -wDraw * 0.04 : wDraw * 0.04),
        specY - localH * 0.04,
        Math.max(0.35, wDraw * 0.075),
        Math.max(0.45, localH * 0.095),
        phiMid * 0.2,
        0,
        Math.PI * 2
      );
      sCtx.fill();
    }
  }

  // Subtle vitreous incisal edge wet meniscus rim on anterior realistic teeth
  if (
    isRealisticStyle &&
    tType !== 'gold' &&
    Math.abs(phiMid) < 0.82 &&
    localH > 3.8 &&
    wDraw > 1.8
  ) {
    const edgeRimY = isUpper ? crownBotY - localH * 0.075 : crownTopY + localH * 0.09;
    const lowerExposeBoost = !isUpper && visibility > 0.35 ? 1.0 + Math.min(0.42, (visibility - 0.35) * 0.65) : 1.0;
    const rimAlpha = (isUpper ? 0.26 : 0.20) * lowerExposeBoost * Math.max(0.25, cosPhi) * visibility;
    sCtx.strokeStyle = `rgba(${isUpper ? 255 : 246}, ${isUpper ? 255 : 250}, 255, ${Math.min(0.40, rimAlpha).toFixed(3)})`;
    sCtx.lineWidth = Math.max(0.45, Math.min(1.05, localH * (isUpper ? 0.062 : 0.068)));
    sCtx.lineCap = 'round';
    sCtx.beginPath();
    sCtx.moveTo(xL + wDraw * 0.19, edgeRimY);
    sCtx.quadraticCurveTo(xMid, edgeRimY + (isUpper ? 0.28 : -0.24), xR - wDraw * 0.19, edgeRimY);
    sCtx.stroke();
  }

  // Overbite & upper-arch cast shadow onto lower incisors when jaw opening is small-to-medium
  // (Skipped when the curved arch-level dynamic bite shadow is already drawn in mouthLowerTeeth.)
  if (!skipStaticOverbite && !isUpper && openness < 0.34 && (!spec || spec.offsetY < 0.18)) {
    const obNorm = 1 - openness / 0.34;
    const overbiteAlpha = obNorm * (0.14 + obNorm * 0.28);
    const ovH = Math.max(1.2, localH * (0.20 + obNorm * 0.22));
    const obGrad = sCtx.createLinearGradient(0, Math.min(topYL, topYR) - 0.3, 0, Math.max(topYL, topYR) + ovH);
    obGrad.addColorStop(0, `rgba(18, 4, 7, ${overbiteAlpha})`);
    obGrad.addColorStop(1, 'rgba(18, 4, 7, 0)');
    sCtx.fillStyle = obGrad;
    sCtx.beginPath();
    sCtx.moveTo(xL, topYL - 0.3);
    sCtx.lineTo(xR, topYR - 0.3);
    sCtx.lineTo(xR, topYR + ovH);
    sCtx.lineTo(xL, topYL + ovH);
    sCtx.closePath();
    sCtx.fill();
  }

  sCtx.restore();
}
