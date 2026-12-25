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
  skipStaticOverbite: boolean = false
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
        ? 1.01
        : toothRole === 'lateral'
          ? 0.968
          : toothRole === 'canine'
            ? 0.962
            : 0.935;
  const roleWarmR = isRealisticStyle && toothRole === 'canine' ? 2 : 0;
  const roleWarmB = isRealisticStyle && toothRole === 'canine' ? -7 : isRealisticStyle && toothRole === 'premolar' ? -4 : 0;
  const archLight = Math.max(0.20, (0.18 + 0.82 * Math.pow(cosPhi, 1.32)) * (0.30 + 0.70 * persp));
  const baseShade = (isUpper ? 248 : 240) * enamelLum * archLight * roleShadeMul;
  const r = Math.min(254, Math.max(0, Math.round(baseShade + roleWarmR)));
  const g = Math.min(250, Math.max(0, Math.round(baseShade - (isUpper ? 3 : 5))));
  const b = Math.min(244, Math.max(0, Math.round(baseShade - (isUpper ? 9 : 11) + roleWarmB)));

  const isSharp = tType === 'fang' || tType === 'snaggle' || pointiness > 0.45;
  const tipSharpAmt =
    tType === 'fang' || tType === 'snaggle'
      ? Math.max(0.55, pointiness)
      : pointiness;

  // Anatomical mesial vs distal asymmetry: distal incisal corner rounds subtly softer than mesial
  const isRightSide = phiMid >= 0;
  const mesialInset = wDraw * (toothRole === 'lateral' ? 0.12 : 0.08);
  const distalInset = wDraw * (toothRole === 'lateral' ? 0.19 : 0.13);
  const leftIncInset = isRightSide ? mesialInset : distalInset;
  const rightIncInset = isRightSide ? distalInset : mesialInset;
  const zenithOffsetX =
    isUpper && (toothRole === 'central' || toothRole === 'canine')
      ? (isRightSide ? wDraw * 0.07 : -wDraw * 0.07)
      : 0;

  sCtx.beginPath();
  if (isUpper) {
    const gumInset = wDraw * 0.11;
    sCtx.moveTo(xL + gumInset, topYL + localH * 0.08);
    sCtx.quadraticCurveTo(
      xMid + zenithOffsetX,
      crownTopY - localH * 0.08,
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
    } else {
      const cuspDip =
        toothRole === 'canine'
          ? localH * (0.09 + tipSharpAmt * 0.14)
          : toothRole === 'premolar'
            ? localH * 0.08
            : localH * (0.025 + tipSharpAmt * 0.08);
      const shoulderL = leftIncInset + tipSharpAmt * wDraw * 0.07;
      const shoulderR = rightIncInset + tipSharpAmt * wDraw * 0.07;
      const cuspX =
        toothRole === 'canine'
          ? xMid + (isRightSide ? -wDraw * 0.05 : wDraw * 0.05)
          : xMid;
      sCtx.quadraticCurveTo(xR + wDraw * 0.035, topYR + localH * 0.52, xR - shoulderR, botYR - localH * 0.09);
      sCtx.quadraticCurveTo(cuspX, crownBotY + cuspDip, xL + shoulderL, botYL - localH * 0.09);
      sCtx.quadraticCurveTo(xL - wDraw * 0.035, topYL + localH * 0.52, xL + gumInset, topYL + localH * 0.08);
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
    } else {
      const cuspRise =
        toothRole === 'canine'
          ? localH * (0.08 + tipSharpAmt * 0.14)
          : localH * (0.02 + tipSharpAmt * 0.09);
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
    // Cervical gingival-sulcus crevice + warm cervical dentin + ivory mid-crown + vitreous translucent incisal halo
    const incisalCool = isRealisticStyle ? 7 : 0;
    enamelGrad.addColorStop(
      0,
      `rgb(${Math.max(0, r - 44)}, ${Math.max(0, g - 50)}, ${Math.max(0, b - 48)})`
    );
    enamelGrad.addColorStop(
      0.16,
      `rgb(${Math.max(0, r - 9)}, ${Math.max(0, g - 14)}, ${Math.max(0, b - 21)})`
    );
    enamelGrad.addColorStop(0.46, `rgb(${r}, ${g}, ${b})`);
    enamelGrad.addColorStop(
      0.83,
      `rgb(${Math.max(0, r - 8)}, ${Math.max(0, g - 8)}, ${Math.max(0, b - 5)})`
    );
    enamelGrad.addColorStop(
      0.95,
      `rgb(${Math.max(0, r - 18 - incisalCool)}, ${Math.max(0, g - 14)}, ${Math.max(0, b - 5 + incisalCool)})`
    );
    enamelGrad.addColorStop(
      1,
      `rgb(${Math.max(0, r - 24 - incisalCool)}, ${Math.max(0, g - 18)}, ${Math.max(0, b - 8 + incisalCool)})`
    );
  } else {
    const incisalCool = isRealisticStyle ? 5 : 0;
    enamelGrad.addColorStop(
      0,
      `rgb(${Math.max(0, r - 16 - incisalCool)}, ${Math.max(0, g - 12)}, ${Math.max(0, b - 5 + incisalCool)})`
    );
    enamelGrad.addColorStop(0.24, `rgb(${Math.min(255, r + 3)}, ${Math.min(252, g + 3)}, ${Math.min(246, b + 3)})`);
    enamelGrad.addColorStop(
      0.72,
      `rgb(${Math.max(0, r - 16)}, ${Math.max(0, g - 20)}, ${Math.max(0, b - 24)})`
    );
    enamelGrad.addColorStop(
      1,
      `rgb(${Math.max(0, r - 54)}, ${Math.max(0, g - 62)}, ${Math.max(0, b - 58)})`
    );
  }
  sCtx.fillStyle = enamelGrad;
  sCtx.fill();

  // Asymmetric 3D cylindrical wrap: mesial (camera-facing) side catches light while distal side wraps into buccal shadow
  const turnFrac = Math.max(-0.85, Math.min(0.85, sinPhi));
  const leftSideDark =
    (tType === 'gold' ? 0.30 : 0.21) +
    Math.max(0, -turnFrac) * 0.38 +
    Math.max(0, turnFrac) * 0.05;
  const rightSideDark =
    (tType === 'gold' ? 0.30 : 0.21) +
    Math.max(0, turnFrac) * 0.38 +
    Math.max(0, -turnFrac) * 0.05;
  const hiStop = Math.max(0.20, Math.min(0.80, 0.50 - turnFrac * 0.28));
  const cylGrad = sCtx.createLinearGradient(xL, 0, xR, 0);
  cylGrad.addColorStop(0, `rgba(26, 6, 10, ${leftSideDark})`);
  cylGrad.addColorStop(Math.max(0.08, hiStop - 0.18), 'rgba(255, 255, 255, 0)');
  cylGrad.addColorStop(
    hiStop,
    `rgba(255, 255, 255, ${(tType === 'gold' ? 0.30 : isSharp ? 0.17 : 0.10) * Math.max(0.35, cosPhi) * visibility})`
  );
  cylGrad.addColorStop(Math.min(0.92, hiStop + 0.20), 'rgba(255, 255, 255, 0)');
  cylGrad.addColorStop(1, `rgba(26, 6, 10, ${rightSideDark})`);
  sCtx.fillStyle = cylGrad;
  sCtx.fill();

  // Labial enamel specular lobe
  if (Math.abs(phiMid) < 0.94 && localH > 3.6 && wDraw > 1.7) {
    sCtx.fillStyle = `rgba(255, 255, 255, ${(tType === 'gold' ? 0.44 : 0.28) * Math.max(0.30, cosPhi) * visibility})`;
    sCtx.beginPath();
    const specY = isUpper
      ? crownTopY + localH * (isSharp ? 0.34 : 0.42)
      : crownTopY + Math.min(localH * 0.34, 3.0);
    sCtx.ellipse(
      xMid - sinPhi * wDraw * 0.22,
      specY,
      Math.max(0.55, wDraw * (isSharp ? 0.14 : 0.19)),
      Math.max(0.75, localH * (isSharp ? 0.22 : 0.17)),
      phiMid * 0.22,
      0,
      Math.PI * 2
    );
    sCtx.fill();
  }

  // Subtle vitreous incisal edge specular rim on anterior realistic teeth
  if (
    isRealisticStyle &&
    tType !== 'gold' &&
    Math.abs(phiMid) < 0.78 &&
    localH > 4.2 &&
    wDraw > 2.2
  ) {
    const edgeRimY = isUpper ? crownBotY - localH * 0.08 : crownTopY + localH * 0.10;
    const rimAlpha = (isUpper ? 0.22 : 0.14) * Math.max(0.25, cosPhi) * visibility;
    sCtx.strokeStyle = `rgba(255, 255, 255, ${rimAlpha.toFixed(3)})`;
    sCtx.lineWidth = Math.max(0.45, Math.min(0.95, localH * 0.06));
    sCtx.lineCap = 'round';
    sCtx.beginPath();
    sCtx.moveTo(xL + wDraw * 0.22, edgeRimY);
    sCtx.quadraticCurveTo(xMid, edgeRimY + (isUpper ? 0.25 : -0.2), xR - wDraw * 0.22, edgeRimY);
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
