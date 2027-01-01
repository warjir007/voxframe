// Single-tooth role classification and volumetric 3D trace/fill rendering.
// Split cleanly from mouth.ts with sculpted 3D crown relief, proximal thickness walls,
// occlusal/incisal bevel shelves, labial pillowing, and developmental lobes.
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
  archPhi: number = phiMid,
  toothRelief: number = 1.0,
  viewYawRad: number = 0,
  viewPitchRad: number = 0
) {
  if (spec && (!spec.enabled || spec.type === 'missing')) {
    return;
  }

  const relief = Math.max(0, Math.min(1.8, Number.isFinite(toothRelief) ? toothRelief : 1.0));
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
  // Geometric turn angle along curved dental arch + head yaw governs which proximal depth wall faces the camera
  const geomPhi = archPhi + viewYawRad * 0.85;
  const geomTurn = Math.max(-0.92, Math.min(0.92, Math.sin(geomPhi)));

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
  const roleWarmG = 0;
  const roleWarmB =
    isRealisticStyle && toothRole === 'canine'
      ? -9
      : isRealisticStyle && toothRole === 'premolar'
        ? -5
        : isRealisticStyle && toothRole === 'lateral'
          ? -2
          : 0;
  const archLight = Math.max(0.20, (0.18 + 0.82 * Math.pow(cosPhi, 1.30)) * (0.30 + 0.70 * persp));
  const baseShade = (isUpper ? 248 : 239) * enamelLum * archLight * roleShadeMul;
  const buccalWarmBounce = isRealisticStyle ? Math.max(0, 1 - cosPhi) * 14 * archLight : 0;
  const r = Math.min(254, Math.max(0, Math.round(baseShade + roleWarmR + buccalWarmBounce * 0.45)));
  const g = Math.min(250, Math.max(0, Math.round(baseShade - (isUpper ? 3 : 5) + roleWarmG)));
  const b = Math.min(244, Math.max(0, Math.round(baseShade - (isUpper ? 9 : 12) + roleWarmB)));

  const isSharp = tType === 'fang' || tType === 'snaggle' || pointiness > 0.45;
  const tipSharpAmt =
    tType === 'fang' || tType === 'snaggle'
      ? Math.max(0.55, pointiness)
      : pointiness;

  const natural = isRealisticStyle && spec;
  const isRightSide = (natural ? archPhi : phiMid) >= 0;
  const isIncisor = natural && (toothRole === 'central' || toothRole === 'lateral');
  const mesialInset = wDraw * (toothRole === 'lateral' ? 0.12 : 0.08);
  const distalInset = wDraw * (toothRole === 'lateral' ? 0.19 : 0.13);
  const leftIncInset = isRightSide ? mesialInset : distalInset;
  const rightIncInset = isRightSide ? distalInset : mesialInset;
  const zenithOffsetX =
    isUpper && (toothRole === 'central' || toothRole === 'canine')
      ? isRightSide
        ? wDraw * 0.075
        : -wDraw * 0.075
      : 0;
  const gumInset = wDraw * (isUpper ? 0.11 : 0.10);

  // ── LAYER 1: 3D Proximal Side-Wall Depth Extrusion (mesial/distal thickness receding into Z) ──
  if (relief > 0.04 && Math.abs(geomTurn) > 0.04 && wDraw > 1.3 && localH > 2.4) {
    const onLeftSideWall = geomTurn > 0; // true -> left (xL) side wall extrudes leftward (-X)
    const dir = onLeftSideWall ? -1 : 1;
    const thicknessRatio =
      (toothRole === 'premolar'
        ? 0.38
        : toothRole === 'canine'
          ? 0.34
          : toothRole === 'lateral'
            ? 0.28
            : 0.24) *
      (0.35 + 0.65 * relief);
    const sideDepthW = Math.min(
      wDraw * 0.46,
      Math.max(0.75, wDraw * thicknessRatio * (0.28 + 0.72 * Math.abs(geomTurn)))
    );
    const edgeTopY = onLeftSideWall ? topYL : topYR;
    const edgeBotY = onLeftSideWall ? botYL : botYR;
    const edgeInset =
      tType === 'fang' || tType === 'snaggle'
        ? wDraw * (0.14 + tipSharpAmt * 0.18)
        : tType === 'round'
          ? wDraw * 0.15
          : isIncisor
            ? (onLeftSideWall ? leftIncInset : rightIncInset) * 0.55
            : (onLeftSideWall ? leftIncInset : rightIncInset) * 0.40;
    const edgeXTop = onLeftSideWall ? xL + gumInset * 0.7 : xR - gumInset * 0.7;
    const edgeXMid = onLeftSideWall ? xL : xR;
    const edgeXBot = onLeftSideWall ? xL + edgeInset : xR - edgeInset;
    const lingShiftY =
      (isUpper ? -localH * 0.07 : localH * 0.07) * (0.5 + 0.5 * Math.min(1.3, relief)) -
      viewPitchRad * localH * 0.12;
    const midY = 0.5 * (edgeTopY + edgeBotY);

    const wallStartX = isUpper ? edgeXTop : edgeXBot;
    const wallStartY = isUpper ? edgeTopY + localH * 0.08 : edgeBotY;
    const wallEndX = isUpper ? edgeXBot : edgeXTop;
    const wallEndY = isUpper
      ? tType === 'fang' || tType === 'snaggle'
        ? edgeBotY - localH * 0.20
        : edgeBotY - localH * 0.06
      : tType === 'fang' || tType === 'snaggle'
        ? edgeTopY + localH * 0.20
        : edgeTopY + localH * 0.08;

    const backStartX = (isUpper ? edgeXMid - dir * gumInset * 0.35 : edgeXMid - dir * edgeInset * 0.35) + dir * sideDepthW * 0.92;
    const backMidX = edgeXMid + dir * sideDepthW * 1.08;
    const backEndX = (isUpper ? edgeXMid - dir * edgeInset * 0.45 : edgeXMid - dir * gumInset * 0.35) + dir * sideDepthW * (isSharp ? 0.55 : 0.85);

    sCtx.beginPath();
    sCtx.moveTo(wallStartX, wallStartY);
    sCtx.quadraticCurveTo(edgeXMid, midY, wallEndX, wallEndY);
    sCtx.lineTo(backEndX, wallEndY + lingShiftY * 0.65);
    sCtx.quadraticCurveTo(backMidX, midY + lingShiftY * 0.85, backStartX, wallStartY + lingShiftY);
    sCtx.closePath();

    if (tType === 'gold') {
      const gScale = Math.max(0.42, Math.min(1.1, archLight * enamelLum));
      const sideGold = sCtx.createLinearGradient(edgeXMid, 0, backMidX, 0);
      sideGold.addColorStop(0, `rgb(${Math.round(166 * gScale)}, ${Math.round(118 * gScale)}, ${Math.round(28 * gScale)})`);
      sideGold.addColorStop(1, `rgb(${Math.round(92 * gScale)}, ${Math.round(58 * gScale)}, ${Math.round(14 * gScale)})`);
      sCtx.fillStyle = sideGold;
    } else {
      const sGrad = sCtx.createLinearGradient(edgeXMid, 0, backMidX, 0);
      sGrad.addColorStop(
        0,
        `rgb(${Math.max(0, Math.round(r * 0.74))}, ${Math.max(0, Math.round(g * 0.66))}, ${Math.max(0, Math.round(b * 0.63))})`
      );
      sGrad.addColorStop(
        0.55,
        `rgb(${Math.max(0, Math.round(r * 0.56))}, ${Math.max(0, Math.round(g * 0.46))}, ${Math.max(0, Math.round(b * 0.44))})`
      );
      sGrad.addColorStop(
        1,
        `rgb(${Math.max(0, Math.round(r * 0.36))}, ${Math.max(0, Math.round(g * 0.27))}, ${Math.max(0, Math.round(b * 0.26))})`
      );
      sCtx.fillStyle = sGrad;
    }
    sCtx.fill();
  }

  // ── LAYER 2: 3D Occlusal / Incisal Thickness Shelf (mandibular top edge & premolar bevel table) ──
  const lowerShelfVis = !isUpper ? Math.max(0, Math.min(1, (openness - 0.11) / 0.13)) : 0;
  if (
    relief > 0.06 &&
    tType !== 'fang' &&
    tType !== 'snaggle' &&
    wDraw > 1.8 &&
    localH > 3.2 &&
    ((!isUpper && lowerShelfVis > 0.05) || (isUpper && viewPitchRad > 0.05 && openness > 0.22))
  ) {
    const roleOccl = toothRole === 'premolar' ? 0.15 : toothRole === 'canine' ? 0.115 : 0.088;
    const occlDepth =
      Math.min(
        localH * 0.20,
        localH *
          roleOccl *
          (0.35 + 0.65 * relief) *
          (isUpper ? Math.min(1.1, Math.max(0, viewPitchRad) * 2.2) : lowerShelfVis * Math.max(0.5, 1 - viewPitchRad * 1.1))
      );
    if (occlDepth > 0.35) {
      const occlShiftX = -Math.sin(geomPhi) * occlDepth * 0.55;
      const eLeftX = xL + leftIncInset * 0.65;
      const eRightX = xR - rightIncInset * 0.65;
      sCtx.beginPath();
      if (!isUpper) {
        const frontYL = topYL + localH * 0.04;
        const frontYR = topYR + localH * 0.04;
        sCtx.moveTo(eLeftX, frontYL);
        sCtx.lineTo(eRightX, frontYR);
        sCtx.lineTo(eRightX + occlShiftX - wDraw * 0.05, frontYR - occlDepth);
        sCtx.quadraticCurveTo(xMid + occlShiftX, crownTopY - occlDepth * 1.18, eLeftX + occlShiftX + wDraw * 0.05, frontYL - occlDepth);
        sCtx.closePath();
        const oGrad = sCtx.createLinearGradient(0, crownTopY - occlDepth, 0, Math.max(frontYL, frontYR));
        if (tType === 'gold') {
          const gs = Math.max(0.45, Math.min(1.1, archLight * enamelLum));
          oGrad.addColorStop(0, `rgb(${Math.round(154 * gs)}, ${Math.round(112 * gs)}, ${Math.round(28 * gs)})`);
          oGrad.addColorStop(1, `rgb(${Math.min(255, Math.round(244 * gs))}, ${Math.min(230, Math.round(200 * gs))}, ${Math.round(88 * gs)})`);
        } else {
          oGrad.addColorStop(0, `rgb(${Math.max(0, Math.round(r * 0.64))}, ${Math.max(0, Math.round(g * 0.55))}, ${Math.max(0, Math.round(b * 0.51))})`);
          oGrad.addColorStop(1, `rgb(${Math.max(0, Math.round(r * 0.90))}, ${Math.max(0, Math.round(g * 0.87))}, ${Math.max(0, Math.round(b * 0.83))})`);
        }
        sCtx.fillStyle = oGrad;
      } else {
        const frontYL = botYL - localH * 0.03;
        const frontYR = botYR - localH * 0.03;
        sCtx.moveTo(eLeftX, frontYL);
        sCtx.lineTo(eRightX, frontYR);
        sCtx.lineTo(eRightX + occlShiftX - wDraw * 0.06, frontYR + occlDepth);
        sCtx.quadraticCurveTo(xMid + occlShiftX, crownBotY + occlDepth * 1.1, eLeftX + occlShiftX + wDraw * 0.06, frontYL + occlDepth);
        sCtx.closePath();
        const oGrad = sCtx.createLinearGradient(0, Math.min(frontYL, frontYR), 0, crownBotY + occlDepth);
        oGrad.addColorStop(0, `rgb(${Math.max(0, Math.round(r * 0.72))}, ${Math.max(0, Math.round(g * 0.66))}, ${Math.max(0, Math.round(b * 0.62))})`);
        oGrad.addColorStop(1, `rgb(${Math.max(0, Math.round(r * 0.44))}, ${Math.max(0, Math.round(g * 0.36))}, ${Math.max(0, Math.round(b * 0.35))})`);
        sCtx.fillStyle = oGrad;
      }
      sCtx.fill();
    }
  }

  // ── LAYER 3: Front Labial Crown Silhouette ──
  const traceLabialCrown = () => {
    sCtx.beginPath();
    if (isUpper) {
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
        sCtx.quadraticCurveTo(xR + wDraw * 0.025, topYR + localH * 0.46, xR, botYR - localH * 0.16);
        sCtx.quadraticCurveTo(xR, botYR, xR - rightIncInset, botYR);
        sCtx.lineTo(xL + leftIncInset, botYL);
        sCtx.quadraticCurveTo(xL, botYL, xL, botYL - localH * 0.12);
        sCtx.quadraticCurveTo(xL - wDraw * 0.025, topYL + localH * 0.46, xL + gumInset, topYL + localH * 0.08);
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
        sCtx.quadraticCurveTo(xR + wDraw * 0.02, topYR + localH * 0.54, xR - gumInset, botYR);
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
  };

  traceLabialCrown();

  // Base vertical enamel & subsurface dentin gradient
  const gradTopY = Math.min(topYL, topYR);
  const gradBotY = Math.max(botYL, botYR);
  const depthMod = 0.25 + 0.75 * relief;
  const enamelGrad = sCtx.createLinearGradient(0, gradTopY, 0, gradBotY);
  if (tType === 'gold') {
    const gScale = Math.max(0.45, Math.min(1.15, archLight * enamelLum));
    enamelGrad.addColorStop(0, `rgb(${Math.round(156 * gScale)}, ${Math.round(112 * gScale)}, ${Math.round(24 * gScale)})`);
    enamelGrad.addColorStop(0.28, `rgb(${Math.min(255, Math.round(252 * gScale))}, ${Math.min(240, Math.round(212 * gScale))}, ${Math.round(96 * gScale)})`);
    enamelGrad.addColorStop(0.68, `rgb(${Math.round(214 * gScale)}, ${Math.round(162 * gScale)}, ${Math.round(36 * gScale)})`);
    enamelGrad.addColorStop(1, `rgb(${Math.round(136 * gScale)}, ${Math.round(96 * gScale)}, ${Math.round(18 * gScale)})`);
  } else if (isUpper) {
    const incisalCool = isRealisticStyle ? Math.round(10 * depthMod) : Math.round(4 * depthMod);
    enamelGrad.addColorStop(
      0,
      `rgb(${Math.max(0, Math.round(r - 52 * depthMod))}, ${Math.max(0, Math.round(g - 58 * depthMod))}, ${Math.max(0, Math.round(b - 55 * depthMod))})`
    );
    enamelGrad.addColorStop(
      0.16,
      `rgb(${Math.max(0, Math.round(r - 8 * depthMod))}, ${Math.max(0, Math.round(g - 15 * depthMod))}, ${Math.max(0, Math.round(b - 24 * depthMod))})`
    );
    enamelGrad.addColorStop(0.44, `rgb(${Math.min(255, Math.round(r + 3 * depthMod))}, ${Math.min(252, Math.round(g + 2 * depthMod))}, ${b})`);
    enamelGrad.addColorStop(
      0.77,
      `rgb(${Math.min(255, r + (isRealisticStyle ? 2 : 0))}, ${Math.max(0, Math.round(g - 6 * depthMod))}, ${Math.max(0, Math.round(b - (isRealisticStyle ? 12 : 6) * depthMod))})`
    );
    enamelGrad.addColorStop(
      0.91,
      `rgb(${Math.max(0, Math.round(r - 21 * depthMod - incisalCool))}, ${Math.max(0, Math.round(g - 16 * depthMod))}, ${Math.max(0, Math.round(b - 4 * depthMod + incisalCool))})`
    );
    enamelGrad.addColorStop(
      1,
      `rgb(${Math.max(0, Math.round(r - 30 * depthMod - incisalCool))}, ${Math.max(0, Math.round(g - 22 * depthMod))}, ${Math.max(0, Math.round(b - 7 * depthMod + incisalCool))})`
    );
  } else {
    const incisalCool = isRealisticStyle ? Math.round(8 * depthMod) : Math.round(3 * depthMod);
    enamelGrad.addColorStop(
      0,
      `rgb(${Math.max(0, Math.round(r - 24 * depthMod - incisalCool))}, ${Math.max(0, Math.round(g - 16 * depthMod))}, ${Math.max(0, Math.round(b - 4 * depthMod + incisalCool))})`
    );
    enamelGrad.addColorStop(
      0.15,
      `rgb(${Math.max(0, Math.round(r - 9 * depthMod - incisalCool * 0.5))}, ${Math.max(0, Math.round(g - 7 * depthMod))}, ${Math.max(0, Math.round(b - 2 * depthMod + incisalCool * 0.4))})`
    );
    enamelGrad.addColorStop(0.36, `rgb(${Math.min(255, Math.round(r + 4 * depthMod))}, ${Math.min(252, Math.round(g + 3 * depthMod))}, ${Math.min(246, b + 1)})`);
    enamelGrad.addColorStop(
      0.74,
      `rgb(${Math.max(0, Math.round(r - 18 * depthMod))}, ${Math.max(0, Math.round(g - 24 * depthMod))}, ${Math.max(0, Math.round(b - 30 * depthMod))})`
    );
    enamelGrad.addColorStop(
      1,
      `rgb(${Math.max(0, Math.round(r - 58 * depthMod))}, ${Math.max(0, Math.round(g - 66 * depthMod))}, ${Math.max(0, Math.round(b - 62 * depthMod))})`
    );
  }
  sCtx.fillStyle = enamelGrad;
  sCtx.fill();

  // Clip all sculpted 3D crown volume, lobes, cylindrical shading, and bevels cleanly inside crown path
  sCtx.save();
  sCtx.clip();

  const turnFrac = Math.max(-0.85, Math.min(0.85, sinPhi));

  // ── 3D Vertical & Lateral Pillow / Dome Limb Volume (Radial bulge + edge wrap falloff) ──
  if (relief > 0.04 && wDraw > 1.2 && localH > 2.0) {
    const domeX = xMid - turnFrac * wDraw * 0.22;
    const domeY = isUpper ? crownTopY + localH * 0.39 : crownTopY + localH * 0.35;
    const centerY = 0.5 * (crownTopY + crownBotY);
    const domeRadius = Math.max(2.0, Math.max(wDraw * 0.72, localH * 0.68));
    const radGrad = sCtx.createRadialGradient(
      domeX,
      domeY,
      Math.max(0.4, domeRadius * 0.08),
      xMid,
      centerY,
      domeRadius
    );
    const domePeak = (isRealisticStyle ? 0.17 : 0.13) * relief * Math.max(0.35, cosPhi);
    const limbDark = (tType === 'gold' ? 0.30 : isRealisticStyle ? 0.24 : 0.18) * relief;
    radGrad.addColorStop(0, `rgba(255, 253, 248, ${Math.min(0.34, domePeak).toFixed(3)})`);
    radGrad.addColorStop(0.48, 'rgba(255, 250, 246, 0)');
    radGrad.addColorStop(0.82, `rgba(52, 20, 26, ${(limbDark * 0.45).toFixed(3)})`);
    radGrad.addColorStop(1, `rgba(38, 12, 18, ${Math.min(0.55, limbDark).toFixed(3)})`);
    sCtx.fillStyle = radGrad;
    sCtx.fillRect(xL - wDraw * 0.25, gradTopY - 2, wDraw * 1.5, gradBotY - gradTopY + 4);
  }

  // ── 3D Cylindrical Normal Wrap with Core Shadow + Warm Interproximal Bounce Light ──
  const leftSideDark =
    ((tType === 'gold' ? 0.32 : 0.26) +
      Math.max(0, -turnFrac) * 0.40 +
      Math.max(0, turnFrac) * 0.06) *
    (0.25 + 0.75 * relief);
  const rightSideDark =
    ((tType === 'gold' ? 0.32 : 0.26) +
      Math.max(0, turnFrac) * 0.40 +
      Math.max(0, -turnFrac) * 0.06) *
    (0.25 + 0.75 * relief);
  const bounceAmt = Math.min(0.22, (isRealisticStyle ? 0.11 : 0.07) * relief * Math.max(0.3, cosPhi));
  const hiStop =
    toothRole === 'canine'
      ? Math.max(0.24, Math.min(0.76, 0.50 + (isRightSide ? -0.14 : 0.14) - turnFrac * 0.22))
      : Math.max(0.22, Math.min(0.78, 0.50 - turnFrac * 0.26));
  const hiAlpha =
    (tType === 'gold' ? 0.34 : isSharp ? 0.23 : isRealisticStyle ? 0.15 : 0.12) *
    (0.35 + 0.65 * relief) *
    Math.max(0.35, cosPhi) *
    visibility;

  const cylGrad = sCtx.createLinearGradient(xL, 0, xR, 0);
  cylGrad.addColorStop(0, `rgba(34, 8, 13, ${Math.min(0.72, leftSideDark).toFixed(3)})`);
  cylGrad.addColorStop(0.085, `rgba(255, 224, 214, ${bounceAmt.toFixed(3)})`);
  cylGrad.addColorStop(Math.max(0.16, hiStop - 0.16), 'rgba(255, 255, 255, 0)');
  cylGrad.addColorStop(hiStop, `rgba(255, 255, 255, ${Math.min(0.48, hiAlpha).toFixed(3)})`);
  cylGrad.addColorStop(Math.min(0.84, hiStop + 0.18), 'rgba(255, 255, 255, 0)');
  cylGrad.addColorStop(0.915, `rgba(255, 224, 214, ${bounceAmt.toFixed(3)})`);
  cylGrad.addColorStop(1, `rgba(34, 8, 13, ${Math.min(0.72, rightSideDark).toFixed(3)})`);
  sCtx.fillStyle = cylGrad;
  sCtx.fillRect(xL - 1, gradTopY - 2, wDraw + 2, gradBotY - gradTopY + 4);

  // ── Anatomical 3D Developmental Lobes (Incisors) & Two-Plane Labial Ridge Split (Canines/Fangs/Premolars) ──
  if (relief > 0.12 && tType !== 'gold' && tType !== 'flat' && wDraw > 2.6 && localH > 3.6) {
    if (isRealisticStyle && (toothRole === 'central' || toothRole === 'lateral') && Math.abs(phiMid) < 0.78) {
      const fluteAlpha = Math.min(
        0.24,
        (toothRole === 'central' ? 0.12 : 0.085) * relief * Math.max(0.3, cosPhi) * visibility
      );
      const lobeAlpha = Math.min(0.20, 0.09 * relief * Math.max(0.3, cosPhi) * visibility);
      const fluteW = Math.max(0.5, wDraw * 0.095);
      const fY0 = isUpper ? crownTopY + localH * 0.20 : crownTopY + localH * 0.07;
      const fY1 = isUpper ? crownBotY - localH * 0.07 : crownBotY - localH * 0.20;
      const fGrad = sCtx.createLinearGradient(0, fY0, 0, fY1);
      fGrad.addColorStop(0, 'rgba(60, 26, 32, 0)');
      fGrad.addColorStop(0.45, `rgba(60, 26, 32, ${fluteAlpha.toFixed(3)})`);
      fGrad.addColorStop(1, `rgba(48, 20, 26, ${(fluteAlpha * 0.55).toFixed(3)})`);
      sCtx.fillStyle = fGrad;
      sCtx.fillRect(xMid - wDraw * 0.20 - fluteW * 0.5, fY0, fluteW, fY1 - fY0);
      sCtx.fillRect(xMid + wDraw * 0.20 - fluteW * 0.5, fY0, fluteW, fY1 - fY0);

      // Subtle paired vertical catchlights on central & mesial/distal lobes
      const lightShift = -turnFrac * wDraw * 0.04;
      sCtx.fillStyle = `rgba(255, 254, 252, ${lobeAlpha.toFixed(3)})`;
      sCtx.fillRect(xMid + lightShift - wDraw * 0.055, fY0 + localH * 0.06, wDraw * 0.11, (fY1 - fY0) * 0.78);
      sCtx.fillRect(xMid + lightShift - wDraw * 0.34, fY0 + localH * 0.08, wDraw * 0.08, (fY1 - fY0) * 0.70);
      sCtx.fillRect(xMid + lightShift + wDraw * 0.26, fY0 + localH * 0.08, wDraw * 0.08, (fY1 - fY0) * 0.70);
    } else if (toothRole === 'canine' || toothRole === 'premolar' || isSharp) {
      // Sculpted two-plane labial cusp ridge: mesial plane catches light, distal plane turns into warm shadow
      const ridgeOffset = toothRole === 'canine' ? (isRightSide ? -wDraw * 0.08 : wDraw * 0.08) : 0;
      const ridgeX = xMid + ridgeOffset;
      const litSideIsLeft = isRightSide ? true : turnFrac < 0;
      const planeGrad = sCtx.createLinearGradient(xL, 0, xR, 0);
      const ridgeFrac = Math.max(0.28, Math.min(0.72, (ridgeX - xL) / Math.max(0.5, wDraw)));
      const facetDark = Math.min(0.28, 0.15 * relief * Math.max(0.35, cosPhi));
      const facetLight = Math.min(0.24, 0.13 * relief * Math.max(0.35, cosPhi));
      if (litSideIsLeft) {
        planeGrad.addColorStop(Math.max(0.05, ridgeFrac - 0.18), `rgba(255, 252, 246, ${facetLight.toFixed(3)})`);
        planeGrad.addColorStop(ridgeFrac, `rgba(255, 255, 255, ${(facetLight * 1.15).toFixed(3)})`);
        planeGrad.addColorStop(Math.min(0.95, ridgeFrac + 0.09), `rgba(42, 12, 18, ${facetDark.toFixed(3)})`);
      } else {
        planeGrad.addColorStop(Math.max(0.05, ridgeFrac - 0.09), `rgba(42, 12, 18, ${facetDark.toFixed(3)})`);
        planeGrad.addColorStop(ridgeFrac, `rgba(255, 255, 255, ${(facetLight * 1.15).toFixed(3)})`);
        planeGrad.addColorStop(Math.min(0.95, ridgeFrac + 0.18), `rgba(255, 252, 246, ${facetLight.toFixed(3)})`);
      }
      sCtx.fillStyle = planeGrad;
      sCtx.fillRect(xL - 1, gradTopY - 2, wDraw + 2, gradBotY - gradTopY + 4);
    }
  }

  // ── 3D Cervical Gingival Sulcus Crescent Shadow (crown emerges from 3D gum pocket) ──
  if (relief > 0.10 && localH > 2.8) {
    const sulcAlpha = Math.min(0.38, (isRealisticStyle ? 0.22 : 0.14) * relief);
    const sulcH = Math.max(1.0, localH * 0.19);
    const sulcY0 = isUpper ? gradTopY - 0.3 : gradBotY - sulcH;
    const sulcY1 = isUpper ? gradTopY + sulcH : gradBotY + 0.3;
    const sulcGrad = sCtx.createLinearGradient(0, sulcY0, 0, sulcY1);
    if (isUpper) {
      sulcGrad.addColorStop(0, `rgba(38, 8, 14, ${sulcAlpha.toFixed(3)})`);
      sulcGrad.addColorStop(1, 'rgba(38, 8, 14, 0)');
    } else {
      sulcGrad.addColorStop(0, 'rgba(38, 8, 14, 0)');
      sulcGrad.addColorStop(1, `rgba(38, 8, 14, ${sulcAlpha.toFixed(3)})`);
    }
    sCtx.fillStyle = sulcGrad;
    sCtx.fillRect(xL - 1, sulcY0, wDraw + 2, sulcH + 1);
  }

  // ── 3D Dual-Lobe Curved Labial Enamel Specular + Crisp Wet Pip ──
  if (Math.abs(phiMid) < 0.96 && localH > 3.0 && wDraw > 1.5) {
    const specX = xMid - sinPhi * wDraw * (toothRole === 'canine' ? 0.16 : 0.22);
    const specY = isUpper
      ? crownTopY + localH * (isSharp ? 0.33 : 0.38)
      : crownTopY + Math.min(localH * 0.33, 3.2);
    const sheenAlpha =
      (tType === 'gold' ? 0.45 : isRealisticStyle ? 0.25 : 0.18) *
      (0.35 + 0.65 * relief) *
      Math.max(0.30, cosPhi) *
      visibility;
    sCtx.fillStyle = `rgba(255, 253, 250, ${Math.min(0.60, sheenAlpha).toFixed(3)})`;
    sCtx.beginPath();
    sCtx.ellipse(
      specX,
      specY,
      Math.max(0.6, wDraw * (isSharp ? 0.15 : 0.21)),
      Math.max(0.8, localH * (isSharp ? 0.24 : 0.20)),
      phiMid * 0.22,
      0,
      Math.PI * 2
    );
    sCtx.fill();

    if (localH > 3.8 && wDraw > 2.0) {
      const pipAlpha =
        (tType === 'gold' ? 0.58 : isRealisticStyle ? 0.40 : 0.28) *
        (0.30 + 0.70 * relief) *
        Math.max(0.28, cosPhi) *
        visibility;
      sCtx.fillStyle = `rgba(255, 255, 255, ${Math.min(0.75, pipAlpha).toFixed(3)})`;
      sCtx.beginPath();
      sCtx.ellipse(
        specX + (isRightSide ? -wDraw * 0.04 : wDraw * 0.04),
        specY - localH * 0.05,
        Math.max(0.32, wDraw * 0.08),
        Math.max(0.45, localH * 0.105),
        phiMid * 0.2,
        0,
        Math.PI * 2
      );
      sCtx.fill();
    }
  }

  // ── 3D Incisal Edge Bevel Chamfer Highlight + Vitreous Meniscus Rim ──
  if (
    tType !== 'gold' &&
    Math.abs(phiMid) < 0.88 &&
    localH > 3.2 &&
    wDraw > 1.6
  ) {
    const edgeRimY = isUpper ? crownBotY - localH * 0.078 : crownTopY + localH * 0.09;
    const lowerExposeBoost =
      !isUpper && visibility > 0.35 ? 1.0 + Math.min(0.44, (visibility - 0.35) * 0.65) : 1.0;
    const rimAlpha =
      (isUpper ? 0.30 : 0.24) *
      (0.35 + 0.65 * relief) *
      lowerExposeBoost *
      Math.max(0.25, cosPhi) *
      visibility;
    sCtx.strokeStyle = `rgba(${isUpper ? 255 : 248}, ${isUpper ? 255 : 252}, 255, ${Math.min(0.55, rimAlpha).toFixed(3)})`;
    sCtx.lineWidth = Math.max(0.5, Math.min(1.25, localH * (isUpper ? 0.068 : 0.075)));
    sCtx.lineCap = 'round';
    sCtx.beginPath();
    sCtx.moveTo(xL + wDraw * 0.16, edgeRimY);
    sCtx.quadraticCurveTo(xMid, edgeRimY + (isUpper ? 0.28 : -0.24), xR - wDraw * 0.16, edgeRimY);
    sCtx.stroke();
  }

  // ── Crisp Interproximal Contact Crease (keeps adjacent touching teeth distinct 3D crowns) ──
  if (relief > 0.08 && wDraw > 1.4 && localH > 2.4) {
    const seamAlpha = Math.min(0.34, (isRealisticStyle ? 0.18 : 0.22) * relief);
    sCtx.strokeStyle = `rgba(38, 10, 16, ${seamAlpha.toFixed(3)})`;
    sCtx.lineWidth = Math.max(0.45, Math.min(1.1, wDraw * 0.06));
    sCtx.stroke();
  }

  sCtx.restore(); // release crown clip

  // Overbite & upper-arch cast shadow onto lower incisors when jaw opening is small-to-medium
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
