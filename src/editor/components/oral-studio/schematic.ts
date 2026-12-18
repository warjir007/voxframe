/** Pure oral schematic geometry (no React, no DOM). */
import React, { useMemo } from 'react';
import { getBaseToothWeights, getTongueShapeConfigFast, resolveOralPaletteFast } from '../../../core/dentalConfig';
import type { OralDebugPoseParams } from '../../../core/oralPresets';
import type { DentalArchConfig, MouthExpressiveConfig, MouthStyle, ToothSpec } from '../../../core/types';

export interface BuildOralSchematicInput {
  dentalConfig: DentalArchConfig;
  mouthExpressiveConfig: MouthExpressiveConfig;
  mouthStyle: MouthStyle;
  oralPal: OralPalette;
  oralParams: OralDebugPoseParams;
  teethBalance: number;
  teethGap: number;
}

/** Palette resolved from the dental config (see resolveOralPaletteFast). */
export type OralPalette = ReturnType<typeof resolveOralPaletteFast>;

/**
 * Pure schematic geometry for the interactive oral SVG preview.
 * Verbatim move of the former useMemo body in OralDebugStudio; the caller
 * memoizes on the same dependency list as before.
 */
export function buildOralSchematic(input: BuildOralSchematicInput) {
  const {
    dentalConfig,
    mouthExpressiveConfig,
    mouthStyle,
    oralPal,
    oralParams,
    teethBalance,
    teethGap,
  } = input;
  const svgW = 360;
  const svgH = 190;
  const cx = svgW * 0.5;
  const cy = svgH * 0.5;

  const laughCfg = mouthExpressiveConfig.bigLaugh;
  const puckerCfg = mouthExpressiveConfig.oPucker;
  const effOpen = Math.min(1, Math.max(oralParams.openness, laughCfg.idleAmount * 0.35));
  const effSpread = Math.max(
    -0.55,
    Math.min(0.85, oralParams.spread + laughCfg.idleAmount * 0.45 - puckerCfg.idleAmount * 0.35)
  );
  const effRound = Math.min(1, Math.max(oralParams.roundness, puckerCfg.idleAmount * 0.8));

  const laughRatio = Math.max(0, Math.min(1, (effSpread - 0.16) / 0.58)) * (1 - effRound * 0.72);
  const puckerRatio = Math.max(0, effRound * 0.75 + Math.max(0, -effSpread) * 0.55);

  const spreadScaleRaw =
    1 +
    effSpread * (0.36 + laughRatio * (laughCfg.widthBoost - 1) * 0.28) -
    effRound * (0.28 + (puckerCfg.pinchStrength - 1) * 0.24);
  const spreadScale = Math.max(0.24, Math.min(1.52, spreadScaleRaw));
  const mouthHalfW = 114 * spreadScale;
  const rawOpenPx =
    Math.max(0, effOpen - oralParams.lipPress * 0.45) * 62 +
    oralParams.tongueProtrusion * 8;
  const openHalfH = Math.max(2.5, Math.min(68, rawOpenPx));

  const cornerLiftPx = laughRatio * laughCfg.cornerLift * 15;
  const cornerY = cy - cornerLiftPx;
  const upperLipY = cy - openHalfH * (0.44 + oralParams.labiodental * 0.08);
  const lowerLipY =
    cy + openHalfH * (0.56 - oralParams.labiodental * 0.26) + oralParams.labiodental * 4;
  const cupidDip = 6 * (1 - effRound * 0.65);

  const upperGumY = upperLipY - 2 - laughRatio * (laughCfg.upperTeethReveal - 1) * 2.0;
  const lowerGumY = lowerLipY + 2;

  const layoutRow = (arch: 'upper' | 'lower', row: ToothSpec[]) => {
    const baseW = getBaseToothWeights(arch, mouthStyle);
    const weights: number[] = [];
    let totalW = 0;
    for (let i = 0; i < row.length; i++) {
      const bw = baseW[Math.min(i, baseW.length - 1)] ?? 0.9;
      const w = bw * Math.max(0.45, Math.min(1.8, row[i].widthScale));
      weights.push(w);
      totalW += w;
    }
    const archHalfW = mouthHalfW * (0.9 + laughRatio * 0.05) * (arch === 'lower' ? 0.92 : 1.0);
    const maxPhi = arch === 'upper' ? 1.28 : 1.24;
    const archRx = archHalfW * 1.46;
    const archRz = archRx * 1.14;
    const camDist = archRx * 1.86;
    const projectPt = (phi: number) => {
      const z = archRz * (1 - Math.cos(phi));
      const persp = camDist / (camDist + z);
      return {
        x: cx + archRx * Math.sin(phi) * persp,
        zNorm: z / Math.max(1, archRz),
        persp,
      };
    };

    const items: Array<{
      index: number;
      tooth: ToothSpec;
      cx: number;
      gumY: number;
      widthPx: number;
      heightPx: number;
      curveY: number;
      archTiltDeg: number;
      depthShade: number;
    }> = [];
    let acc = 0;
    const toothBias = (teethBalance - 1.0) * 10;
    const gapOffset = (teethGap - 1.0) * 3.5;

    for (let i = 0; i < row.length; i++) {
      const t = row[i];
      const s0 = acc / Math.max(0.01, totalW);
      const s1 = (acc + weights[i]) / Math.max(0.01, totalW);
      const sMid = 0.5 * (s0 + s1);
      acc += weights[i];
      const phi0 = (s0 * 2 - 1) * maxPhi;
      const phi1 = (s1 * 2 - 1) * maxPhi;
      const phiMid = (sMid * 2 - 1) * maxPhi;
      const p0 = projectPt(phi0);
      const p1 = projectPt(phi1);
      const pMid = projectPt(phiMid);

      const slotW = Math.max(4.5, p1.x - p0.x);
      const phiFrac = phiMid / maxPhi;
      const archCurve =
        arch === 'upper'
          ? -(pMid.zNorm * 13.5 + phiFrac * phiFrac * 3.5)
          : -(pMid.zNorm * 11.5 + phiFrac * phiFrac * 3.0);
      const laughUpperBoost = arch === 'upper' ? laughRatio * (laughCfg.upperTeethReveal - 1) * 5 : 0;
      const baseToothH =
        (arch === 'upper' ? 22 : 18) +
        (arch === 'upper' ? toothBias : -toothBias * 0.7) +
        laughUpperBoost -
        gapOffset * 0.3;
      const hPx = Math.max(5.5, baseToothH * pMid.persp * (1 - pMid.zNorm * 0.12) * t.heightScale);
      const dir = arch === 'upper' ? 1 : -1;
      const gumY =
        (arch === 'upper' ? upperGumY : lowerGumY) +
        archCurve +
        dir * (t.offsetY * baseToothH * 0.48);
      const tx = pMid.x + t.offsetX * slotW;
      const archTiltDeg = arch === 'upper' ? -phiMid * 9.5 : phiMid * 8.5;
      const depthShade = Math.max(
        0.44,
        (0.28 + 0.72 * Math.pow(Math.max(0.1, Math.cos(phiMid)), 1.2)) * (0.4 + 0.6 * pMid.persp)
      );
      items.push({
        index: i,
        tooth: t,
        cx: tx,
        gumY,
        widthPx: Math.max(4.5, slotW * 0.94),
        heightPx: hPx,
        curveY: archCurve,
        archTiltDeg,
        depthShade,
      });
    }
    return items;
  };

  const upperTeeth = layoutRow('upper', dentalConfig.upper);
  const lowerTeeth = layoutRow('lower', dentalConfig.lower);
  const gumLeftX = cx - mouthHalfW - 10;
  const gumRightX = cx + mouthHalfW + 10;
  const upperGumDrop =
    oralPal.gumStyle === 'plump' ? 10 : oralPal.gumStyle === 'minimal' ? 3 : 6;
  const lowerGumRise =
    oralPal.gumStyle === 'plump' ? 10 : oralPal.gumStyle === 'minimal' ? 3 : 6;
  const upperGumPath = [
    `M ${gumLeftX.toFixed(1)} 0`,
    `L ${gumRightX.toFixed(1)} 0`,
    `L ${gumRightX.toFixed(1)} ${(upperGumY - 11 + upperGumDrop).toFixed(1)}`,
    `Q ${cx.toFixed(1)} ${(upperGumY + 4 + upperGumDrop).toFixed(1)} ${gumLeftX.toFixed(1)} ${(upperGumY - 11 + upperGumDrop).toFixed(1)} Z`,
  ].join(' ');
  const lowerGumPath = [
    `M ${gumLeftX.toFixed(1)} ${svgH}`,
    `L ${gumRightX.toFixed(1)} ${svgH}`,
    `L ${gumRightX.toFixed(1)} ${(lowerGumY - 12 - lowerGumRise).toFixed(1)}`,
    `Q ${cx.toFixed(1)} ${(lowerGumY + 3 - lowerGumRise).toFixed(1)} ${gumLeftX.toFixed(1)} ${(lowerGumY - 12 - lowerGumRise).toFixed(1)} Z`,
  ].join(' ');

  // Dynamic lip-ring thickness: thicker & protruding on pout, thinner on smile/press; 0 thickness at corners
  const lipThickScale = Math.max(
    0.55,
    Math.min(
      1.85,
      (1 + puckerRatio * 0.48 * puckerCfg.lipProtrusion) *
        (1 - laughRatio * 0.34 - oralParams.lipPress * 0.25)
    )
  );
  const upThickPx = 10.5 * lipThickScale;
  const lowThickPx = 12.5 * lipThickScale;
  const ringCtrl = 0.48 + puckerRatio * puckerCfg.ringRoundness * 0.32;
  const laughArchCtrl = Math.max(0.32, 0.48 - laughRatio * 0.14);

  let lipOuterPath: string;
  let innerCavityPath: string;

  if (mouthStyle === 'cat') {
    const notchY = upperLipY + Math.min(13, Math.max(4, openHalfH * 0.28 + 5));
    const lobePeakY = upperLipY - 3;
    const jawTipY = lowerLipY + Math.min(8, openHalfH * 0.12);
    lipOuterPath = [
      `M ${(cx - mouthHalfW).toFixed(1)} ${(cornerY - 2).toFixed(1)}`,
      `Q ${(cx - mouthHalfW * 0.56).toFixed(1)} ${(lobePeakY - upThickPx * 1.1).toFixed(1)} ${cx.toFixed(1)} ${(notchY - upThickPx * 0.65).toFixed(1)}`,
      `Q ${(cx + mouthHalfW * 0.56).toFixed(1)} ${(lobePeakY - upThickPx * 1.1).toFixed(1)} ${(cx + mouthHalfW).toFixed(1)} ${(cornerY - 2).toFixed(1)}`,
      `Q ${(cx + mouthHalfW * 0.46).toFixed(1)} ${(jawTipY + lowThickPx).toFixed(1)} ${cx.toFixed(1)} ${(jawTipY + lowThickPx * 1.15).toFixed(1)}`,
      `Q ${(cx - mouthHalfW * 0.46).toFixed(1)} ${(jawTipY + lowThickPx).toFixed(1)} ${(cx - mouthHalfW).toFixed(1)} ${(cornerY - 2).toFixed(1)} Z`,
    ].join(' ');
    innerCavityPath = [
      `M ${(cx - mouthHalfW).toFixed(1)} ${(cornerY - 2).toFixed(1)}`,
      `Q ${(cx - mouthHalfW * 0.52).toFixed(1)} ${lobePeakY.toFixed(1)} ${cx.toFixed(1)} ${notchY.toFixed(1)}`,
      `Q ${(cx + mouthHalfW * 0.52).toFixed(1)} ${lobePeakY.toFixed(1)} ${(cx + mouthHalfW).toFixed(1)} ${(cornerY - 2).toFixed(1)}`,
      `Q ${(cx + mouthHalfW * 0.36).toFixed(1)} ${jawTipY.toFixed(1)} ${cx.toFixed(1)} ${jawTipY.toFixed(1)}`,
      `Q ${(cx - mouthHalfW * 0.36).toFixed(1)} ${jawTipY.toFixed(1)} ${(cx - mouthHalfW).toFixed(1)} ${(cornerY - 2).toFixed(1)} Z`,
    ].join(' ');
  } else if (mouthStyle === 'bunny') {
    const notchY = upperLipY + Math.min(15, Math.max(5, openHalfH * 0.32 + 6));
    const lobePeakY = upperLipY - 4;
    const bunnyCupW = mouthHalfW * 0.72;
    lipOuterPath = [
      `M ${(cx - mouthHalfW).toFixed(1)} ${cornerY.toFixed(1)}`,
      `Q ${(cx - mouthHalfW * 0.46).toFixed(1)} ${(lobePeakY - upThickPx).toFixed(1)} ${cx.toFixed(1)} ${(notchY - upThickPx * 0.6).toFixed(1)}`,
      `Q ${(cx + mouthHalfW * 0.46).toFixed(1)} ${(lobePeakY - upThickPx).toFixed(1)} ${(cx + mouthHalfW).toFixed(1)} ${cornerY.toFixed(1)}`,
      `Q ${(cx + bunnyCupW * 0.65).toFixed(1)} ${(lowerLipY + lowThickPx).toFixed(1)} ${cx.toFixed(1)} ${(lowerLipY + lowThickPx * 1.15).toFixed(1)}`,
      `Q ${(cx - bunnyCupW * 0.65).toFixed(1)} ${(lowerLipY + lowThickPx).toFixed(1)} ${(cx - mouthHalfW).toFixed(1)} ${cornerY.toFixed(1)} Z`,
    ].join(' ');
    innerCavityPath = [
      `M ${(cx - mouthHalfW).toFixed(1)} ${cornerY.toFixed(1)}`,
      `Q ${(cx - mouthHalfW * 0.42).toFixed(1)} ${lobePeakY.toFixed(1)} ${cx.toFixed(1)} ${notchY.toFixed(1)}`,
      `Q ${(cx + mouthHalfW * 0.42).toFixed(1)} ${lobePeakY.toFixed(1)} ${(cx + mouthHalfW).toFixed(1)} ${cornerY.toFixed(1)}`,
      `Q ${(cx + bunnyCupW * 0.48).toFixed(1)} ${lowerLipY.toFixed(1)} ${cx.toFixed(1)} ${lowerLipY.toFixed(1)}`,
      `Q ${(cx - bunnyCupW * 0.48).toFixed(1)} ${lowerLipY.toFixed(1)} ${(cx - mouthHalfW).toFixed(1)} ${cornerY.toFixed(1)} Z`,
    ].join(' ');
  } else if (mouthStyle === 'beak') {
    const beakTopY = upperLipY - 3;
    const beakBotY = lowerLipY + 4;
    lipOuterPath = [
      `M ${(cx - mouthHalfW).toFixed(1)} ${cornerY.toFixed(1)}`,
      `L ${cx.toFixed(1)} ${(beakTopY - upThickPx * 0.85).toFixed(1)}`,
      `L ${(cx + mouthHalfW).toFixed(1)} ${cornerY.toFixed(1)}`,
      `L ${cx.toFixed(1)} ${(beakBotY + lowThickPx * 0.95).toFixed(1)} Z`,
    ].join(' ');
    innerCavityPath = [
      `M ${(cx - mouthHalfW).toFixed(1)} ${cornerY.toFixed(1)}`,
      `L ${cx.toFixed(1)} ${beakTopY.toFixed(1)}`,
      `L ${(cx + mouthHalfW).toFixed(1)} ${cornerY.toFixed(1)}`,
      `L ${cx.toFixed(1)} ${beakBotY.toFixed(1)} Z`,
    ].join(' ');
  } else {
    const innerUpperCtrlX = puckerRatio > 0.25 ? ringCtrl : laughArchCtrl;
    const innerLowerCtrlX = puckerRatio > 0.25 ? ringCtrl : 0.54;
    lipOuterPath = [
      `M ${(cx - mouthHalfW).toFixed(1)} ${cornerY.toFixed(1)}`,
      `Q ${(cx - mouthHalfW * (puckerRatio > 0.25 ? ringCtrl : 0.48)).toFixed(1)} ${(upperLipY - upThickPx * 1.15).toFixed(1)} ${cx.toFixed(1)} ${(upperLipY - upThickPx * 0.68 + cupidDip * 0.35).toFixed(1)}`,
      `Q ${(cx + mouthHalfW * (puckerRatio > 0.25 ? ringCtrl : 0.48)).toFixed(1)} ${(upperLipY - upThickPx * 1.15).toFixed(1)} ${(cx + mouthHalfW).toFixed(1)} ${cornerY.toFixed(1)}`,
      `Q ${(cx + mouthHalfW * (puckerRatio > 0.25 ? ringCtrl : 0.52)).toFixed(1)} ${(lowerLipY + lowThickPx * 1.12).toFixed(1)} ${cx.toFixed(1)} ${(lowerLipY + lowThickPx * 1.24).toFixed(1)}`,
      `Q ${(cx - mouthHalfW * (puckerRatio > 0.25 ? ringCtrl : 0.52)).toFixed(1)} ${(lowerLipY + lowThickPx * 1.12).toFixed(1)} ${(cx - mouthHalfW).toFixed(1)} ${cornerY.toFixed(1)} Z`,
    ].join(' ');
    innerCavityPath = [
      `M ${(cx - mouthHalfW).toFixed(1)} ${cornerY.toFixed(1)}`,
      `Q ${(cx - mouthHalfW * innerUpperCtrlX).toFixed(1)} ${(upperLipY - puckerRatio * 4).toFixed(1)} ${cx.toFixed(1)} ${(upperLipY + cupidDip * 0.2).toFixed(1)}`,
      `Q ${(cx + mouthHalfW * innerUpperCtrlX).toFixed(1)} ${(upperLipY - puckerRatio * 4).toFixed(1)} ${(cx + mouthHalfW).toFixed(1)} ${cornerY.toFixed(1)}`,
      `Q ${(cx + mouthHalfW * innerLowerCtrlX).toFixed(1)} ${(lowerLipY + puckerRatio * 4).toFixed(1)} ${cx.toFixed(1)} ${lowerLipY.toFixed(1)}`,
      `Q ${(cx - mouthHalfW * innerLowerCtrlX).toFixed(1)} ${(lowerLipY + puckerRatio * 4).toFixed(1)} ${(cx - mouthHalfW).toFixed(1)} ${cornerY.toFixed(1)} Z`,
    ].join(' ');
  }

  const tc = getTongueShapeConfigFast(dentalConfig);
  const effLift = Math.max(0, Math.min(1, oralParams.tongueLift * tc.liftGain));
  const effCurl = Math.max(-1, Math.min(1, oralParams.tongueCurl * tc.curlGain));
  const curlUp = Math.max(0, effCurl);
  const curlDown = Math.max(0, -effCurl);
  const effBlade = Math.max(0, Math.min(1, oralParams.tongueBlade * tc.bladeGain));
  const effProt = Math.max(0, Math.min(1, oralParams.tongueProtrusion * tc.protrusionGain));
  const effArchSlope = Math.max(0, Math.min(2, tc.archSlopeGain ?? 1.0));
  const effThicknessGain = Math.max(0, Math.min(2, tc.thicknessGain ?? 1.0));

  // Staged depth reveal & gravity slope when mouth opens wide
  const openAmt = Math.max(0, Math.min(1, oralParams.openness));
  const depthReveal = Math.max(0, Math.min(1, (openAmt - 0.08) / 0.18));
  const jawAutoArch = Math.max(0, (openAmt - 0.25) / 0.75) * effArchSlope;
  const gravityTipDrop =
    Math.max(0, (openAmt - 0.42) / 0.58) *
    (1 - effLift * 0.72) *
    (1 - curlUp * 0.78) *
    0.34;
  const slopeDown = Math.min(1, curlDown + gravityTipDrop);
  const uGroovePinch = Math.min(0.24, jawAutoArch * 0.14 + effBlade * 0.08);

  // Independent tongue positioning driven by "舌位" (tc.restHeight) inside oral cavity chamber
  const tWidth = Math.max(
    18,
    Math.max(24, mouthHalfW * (0.62 - curlUp * 0.14 - uGroovePinch * 0.28)) * tc.widthScale
  );
  const oFlattenDrop =
    Math.max(0, Math.min(1, oralParams.roundness * tc.flattenInRound)) *
    (1 - effLift * 0.65) *
    7;
  const chamberTopY = Math.min(cy - 12, upperLipY + 2);
  const chamberBotY = Math.max(cy + 16, lowerLipY + 6);
  const chamberH = Math.max(12, chamberBotY - chamberTopY);
  const heightNorm01 = Math.max(0.06, Math.min(0.94, 0.64 - tc.restHeight * 0.68));
  const neutralTongueY = chamberTopY + chamberH * heightNorm01;
  const archLift = jawAutoArch * 8.5 + effBlade * 4.5;
  const adjTopY =
    neutralTongueY -
    effLift * chamberH * 0.42 -
    curlUp * 8 -
    archLift * 0.48 -
    (tc.lengthScale - 1) * 10 +
    oFlattenDrop;
  const adjShiftY = -curlUp * 8 + slopeDown * 7.5 + effProt * 6;
  const safeTopBound = upperLipY + (effProt > 0.18 ? 1 : dentalConfig.upperShow ? 8 : 2);
  const safeBotBound = lowerLipY + (effProt > 0.18 ? 12 : dentalConfig.lowerShow ? 2 : 9);
  const rawTopY = adjTopY + adjShiftY + (1 - depthReveal) * 7;
  const tTopY = Math.max(safeTopBound, Math.min(safeBotBound, rawTopY));
  const tBaseY = Math.min(svgH - 6, Math.max(tTopY + 18, lowerLipY + 20 + effProt * 8));

  const forkRatio =
    tc.forkDepth > 0.02
      ? tc.forkDepth
      : oralPal.tongueStyle === 'forked'
        ? 0.45
        : oralPal.tongueStyle === 'heart'
          ? 0.24
          : 0;
  const tipSharp =
    oralPal.tongueStyle === 'pointed'
      ? Math.max(tc.tipSharpness, 0.55)
      : tc.tipSharpness;
  const tipSpreadW = tWidth * (0.24 + tc.tipWidthScale * 0.22) * (1 - tipSharp * 0.52);

  let tonguePath: string;
  let tongueThicknessSkirtPath = '';
  const dorsumCrestY = Math.max(safeTopBound - 1, adjTopY - effBlade * 4 - jawAutoArch * 6.5);
  const tipRaised = effLift > 0.34 || curlUp > 0.24;
  if (forkRatio > 0.03) {
    const notchDepth = 4 + forkRatio * (oralPal.tongueStyle === 'heart' ? 20 : 26);
    const lobeTipX = tWidth * (0.22 + tc.tipWidthScale * 0.12) * (1 - tipSharp * 0.25);
    const lobeCtrlX = tWidth * (oralPal.tongueStyle === 'heart' ? 0.88 : 0.62) * (1 - uGroovePinch * 0.45);
    tonguePath =
      oralPal.tongueStyle === 'heart'
        ? [
            `M ${(cx - tWidth * 0.96).toFixed(1)} ${tBaseY.toFixed(1)}`,
            `Q ${(cx - lobeCtrlX).toFixed(1)} ${(dorsumCrestY - 2).toFixed(1)} ${(cx - lobeTipX).toFixed(1)} ${(tTopY + 1).toFixed(1)}`,
            `Q ${(cx - lobeTipX * 0.35).toFixed(1)} ${(tTopY - 2).toFixed(1)} ${cx.toFixed(1)} ${(tTopY + notchDepth).toFixed(1)}`,
            `Q ${(cx + lobeTipX * 0.35).toFixed(1)} ${(tTopY - 2).toFixed(1)} ${(cx + lobeTipX).toFixed(1)} ${(tTopY + 1).toFixed(1)}`,
            `Q ${(cx + lobeCtrlX).toFixed(1)} ${(dorsumCrestY - 2).toFixed(1)} ${(cx + tWidth * 0.96).toFixed(1)} ${tBaseY.toFixed(1)} Z`,
          ].join(' ')
        : [
            `M ${(cx - tWidth * 0.92).toFixed(1)} ${tBaseY.toFixed(1)}`,
            `Q ${(cx - lobeCtrlX).toFixed(1)} ${dorsumCrestY.toFixed(1)} ${(cx - lobeTipX).toFixed(1)} ${(tTopY - 2).toFixed(1)}`,
            `L ${cx.toFixed(1)} ${(tTopY + notchDepth).toFixed(1)}`,
            `L ${(cx + lobeTipX).toFixed(1)} ${(tTopY - 2).toFixed(1)}`,
            `Q ${(cx + lobeCtrlX).toFixed(1)} ${dorsumCrestY.toFixed(1)} ${(cx + tWidth * 0.92).toFixed(1)} ${tBaseY.toFixed(1)} Z`,
          ].join(' ');
  } else {
    const shoulderFactor =
      (oralPal.tongueStyle === 'cute-round'
        ? 0.86
        : tipSharp > 0.55
          ? 0.54
          : 0.72) * (1 - uGroovePinch * 0.42);
    tonguePath = [
      `M ${(cx - tWidth).toFixed(1)} ${tBaseY.toFixed(1)}`,
      `Q ${(cx - tWidth * shoulderFactor).toFixed(1)} ${dorsumCrestY.toFixed(1)} ${(cx - tipSpreadW * 0.45).toFixed(1)} ${(tTopY + tipSharp * 1.5).toFixed(1)}`,
      `Q ${cx.toFixed(1)} ${(tTopY - (1 - tipSharp) * 3.5).toFixed(1)} ${(cx + tipSpreadW * 0.45).toFixed(1)} ${(tTopY + tipSharp * 1.5).toFixed(1)}`,
      `Q ${(cx + tWidth * shoulderFactor).toFixed(1)} ${dorsumCrestY.toFixed(1)} ${(cx + tWidth).toFixed(1)} ${tBaseY.toFixed(1)} Z`,
    ].join(' ');

    if (!tipRaised && effThicknessGain > 0.08 && openAmt > 0.24) {
      const thickRim = (3.5 + openAmt * 6.5 + slopeDown * 5.0) * Math.min(1.6, effThicknessGain);
      const skirtBotY = Math.min(lowerLipY + 12, tTopY + thickRim);
      tongueThicknessSkirtPath = [
        `M ${(cx - tWidth * 0.86).toFixed(1)} ${Math.min(tBaseY, dorsumCrestY + 6).toFixed(1)}`,
        `Q ${(cx - tWidth * shoulderFactor * 0.72).toFixed(1)} ${(tTopY + thickRim * 0.52).toFixed(1)} ${cx.toFixed(1)} ${skirtBotY.toFixed(1)}`,
        `Q ${(cx + tWidth * shoulderFactor * 0.72).toFixed(1)} ${(tTopY + thickRim * 0.52).toFixed(1)} ${(cx + tWidth * 0.86).toFixed(1)} ${Math.min(tBaseY, dorsumCrestY + 6).toFixed(1)}`,
        `Q ${(cx + tipSpreadW * 0.45).toFixed(1)} ${(tTopY + tipSharp * 1.5).toFixed(1)} ${cx.toFixed(1)} ${(tTopY - (1 - tipSharp) * 3.5).toFixed(1)}`,
        `Q ${(cx - tipSpreadW * 0.45).toFixed(1)} ${(tTopY + tipSharp * 1.5).toFixed(1)} ${(cx - tWidth * 0.86).toFixed(1)} ${Math.min(tBaseY, dorsumCrestY + 6).toFixed(1)} Z`,
      ].join(' ');
    }
  }

  const teethRecessOpacity = Math.max(0.18, 1 - puckerRatio * puckerCfg.teethRecession * 0.78);

  return {
    svgW,
    svgH,
    cx,
    cy,
    upperLipY,
    lowerLipY,
    mouthHalfW,
    lipOuterPath,
    innerCavityPath,
    tonguePath,
    tongueThicknessSkirtPath,
    tongueDepthOpacity: 0.55 + 0.45 * depthReveal,
    tongueVisible: tc.visible,
    tongueTopY: tTopY,
    tongueBaseY: tBaseY,
    tongueTipShiftY: adjShiftY,
    tongueForkOffset: forkRatio > 0.03 ? 6 + forkRatio * 20 : 4,
    tongueSulcusDepth: tc.sulcusDepth * (1 + uGroovePinch * 0.9),
    tongueSheenIntensity: tc.sheenIntensity,
    tongueWidth: tWidth,
    tongueEffLift: effLift,
    tongueEffCurl: curlUp,
    tongueEffBlade: effBlade,
    tongueTipRaised: tipRaised,
    upperTeeth,
    lowerTeeth,
    upperGumPath,
    lowerGumPath,
    teethRecessOpacity,
    enamelBright: dentalConfig.enamelBright ?? 1.0,
  };
}

/** Geometry consumed by SchematicPreview. */
export type OralSchematic = ReturnType<typeof buildOralSchematic>;
