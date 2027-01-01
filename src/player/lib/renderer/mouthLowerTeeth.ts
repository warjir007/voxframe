// Lower teeth rendering.
// Split verbatim from mouth.ts (behaviour-preserving modularization).
import { DentalArchConfig, MouthStyle } from '../../../core/types';
import { evalArchDepthRatio, getArchCurveConfigFast, getGumShapeConfigFast, resolveOralPaletteFast } from '../../../core/dentalConfig';
import { LOWER_LIPS_TEETH, _customToothCumS, _customToothOrder, _gumEnabled, _gumLeftX, _gumLeftY, _gumMidX, _gumMidY, _gumPapApexY, _gumRightX, _gumRightY, _perspToothOrder, _perspToothZ, lowerTeethSprite, populateCustomToothLayout } from './mouthTeethLayout';
import { getToothRole, traceAndFillSingleTooth } from './mouthTooth';
import { mandibleOpenFrac } from './mouthMotion';

export function drawLowerTeethLocal(
  ctx: CanvasRenderingContext2D,
  bottomY: number,
  mouthWidth: number,
  cavityHeight: number,
  openness: number,
  roundness: number,
  mouthStyle: MouthStyle,
  lumScale: number,
  teethBalance: number = 1.0,
  teethGap: number = 1.0,
  timeSec: number = 0,
  dentalConfig?: DentalArchConfig | null,
  dentalHash: number = 0,
  teethSpreadScale: number = 1.0,
  puckerTeethHide: number = 0,
  yawDeg: number = 0,
  pitchDeg: number = 0,
  interDentalGapPx?: number,
  upperShadowAtten: number = 1.0,
  lowerExpose: number = -1,
  lowerLipCover: number = -1,
  lowerRecessFrac: number = 0
) {
  if (mouthStyle === 'beak' || openness < 0.04 || cavityHeight < 4.2) return;
  if (
    mouthStyle !== 'lips' &&
    mouthStyle !== 'cat' &&
    mouthStyle !== 'muzzle' &&
    !dentalConfig?.lower?.some((t) => t.enabled && t.type !== 'normal')
  ) {
    return;
  }
  if (dentalConfig && dentalConfig.lowerShow === false) return;

  const rawOpenVis = Math.min(1, (openness - 0.04) / 0.13);
  const openVis = rawOpenVis * rawOpenVis * (3 - 2 * rawOpenVis);
  const puckerClamped = Math.max(0, Math.min(1, puckerTeethHide));
  const puckerFade = 1 - puckerClamped;

  const hasPronExpose = lowerExpose >= 0;
  const effExpose = hasPronExpose
    ? Math.max(0, Math.min(1, lowerExpose))
    : Math.max(0, Math.min(1, openVis * puckerFade));
  const effLipCover =
    lowerLipCover >= 0
      ? Math.max(0, Math.min(1, lowerLipCover))
      : Math.max(0, Math.min(1, 1 - effExpose * 0.92));
  const effRecessFrac = hasPronExpose ? Math.max(0, Math.min(0.65, lowerRecessFrac)) : 0;

  if (hasPronExpose) {
    if (effExpose < 0.025) return;
  } else {
    if (puckerTeethHide >= 0.985 || openVis < 0.03) return;
  }

  const puckerDim = 0.28 + 0.72 * puckerFade;
  // Gentle extra lower-lip roll shade only (avoid double-darkening on top of lowerPuckerHide)
  const roundHideLower =
    roundness > 0.48
      ? Math.max(0, Math.min(1, (roundness - 0.48) / 0.46))
      : 0;
  const roundHideSmooth = roundHideLower * roundHideLower * (3 - 2 * roundHideLower);
  const roundShade = (1 - roundHideSmooth * 0.28) * puckerDim;
  const brightMul = dentalConfig?.enamelBright ?? 1.0;
  const expoLit = 0.48 + 0.52 * effExpose;
  const enamelLum = lumScale * brightMul * (hasPronExpose ? expoLit : (0.34 + 0.66 * openVis) * roundShade);
  const gumLum = hasPronExpose ? 0.44 + 0.56 * effExpose : (0.30 + 0.70 * openVis) * roundShade;
  const toothVis = hasPronExpose ? Math.max(0.28, effExpose) : openVis * roundShade;

  const customRow = dentalConfig?.lower && dentalConfig.lower.length >= 2 ? dentalConfig.lower : null;
  let maxLowerExtScale = 1.05;
  if (customRow) {
    for (let k = 0; k < customRow.length; k++) {
      const sp = customRow[k];
      if (!sp.enabled || sp.type === 'missing') continue;
      const ext = sp.heightScale + Math.max(0, sp.offsetY);
      if (ext > maxLowerExtScale) maxLowerExtScale = ext;
    }
  }

  let teethCount: number;
  let order: ArrayLike<number>;
  let cumS: ArrayLike<number>;
  if (customRow) {
    teethCount = populateCustomToothLayout(customRow, 'lower', mouthStyle);
    order = _customToothOrder;
    cumS = _customToothCumS;
  } else {
    teethCount = LOWER_LIPS_TEETH.count;
    order = LOWER_LIPS_TEETH.order;
    cumS = LOWER_LIPS_TEETH.cumS;
  }

  const balanceFactor = Math.max(0.5, Math.min(2.0, teethBalance));
  // Analogous relative clamp for lower teeth: 0.088*w in [4.2, 0.12*w].
  const toothH = Math.max(4.2, Math.min(mouthWidth * 0.12, mouthWidth * 0.088)) / balanceFactor;

  const safeSpreadScale = Math.max(0.75, Math.min(1.36, teethSpreadScale));
  const qMouthW = Math.round(mouthWidth * 2);
  const qOpen = openness >= 0.18 ? Math.round(openness * 12) : Math.round(openness * 24);
  const qRound = Math.round(roundness * 8);
  const qLum = Math.round(lumScale * 25);
  const qBal = Math.round(teethBalance * 50);
  const qGap = Math.round(teethGap * 50);
  const qSpread = Math.round(safeSpreadScale * 20);
  const qPuckerHide = Math.round(puckerTeethHide * 6);
  const qYaw = Math.abs(yawDeg) < 1 ? 0 : Math.round(Math.max(-90, Math.min(90, yawDeg)) * 0.5);
  const qPitch = Math.abs(pitchDeg) < 1 ? 0 : Math.round(Math.max(-35, Math.min(35, pitchDeg)) * 0.5);

  const archOffsetZ = Math.max(-0.2, Math.min(1.2, dentalConfig?.teethOffsetZ ?? 0));
  const gumCfg = getGumShapeConfigFast(dentalConfig);
  const archCurve = getArchCurveConfigFast(dentalConfig, 'lower');
  const archRx = mouthWidth * 0.445 * safeSpreadScale * archCurve.widthScale;
  const qBite =
    interDentalGapPx !== undefined && Number.isFinite(interDentalGapPx)
      ? Math.round(Math.max(-12, Math.min(24, interDentalGapPx)) * 0.5)
      : -999;
  const qExpose = hasPronExpose ? Math.round(effExpose * 16) : -1;
  const curvePadTop = Math.max(0, -archCurve.offsetY) + Math.max(0, archCurve.smileCurveY - 1) * 0.22 + Math.max(0, archCurve.depthLift - 1) * 0.35 + Math.max(0, -archCurve.pitchTilt) * 0.45;
  const curvePadBot = Math.max(0, archCurve.offsetY) + Math.max(0, -archCurve.smileCurveY) * 0.22 + Math.max(0, archCurve.pitchTilt) * 0.45;
  const extraPerspW = qYaw !== 0 ? archRx * 0.72 : 0;
  const gumBotPad = Math.ceil(Math.max(26, toothH * (0.45 + 0.72 * gumCfg.heightScale + curvePadBot) + Math.max(0, gumCfg.offsetY) * toothH + 16));
  const spriteW = Math.max(32, Math.ceil(archRx * 2.45 + extraPerspW + 28));
  const originY = Math.ceil(toothH * (Math.max(1.85, maxLowerExtScale + 0.85) + curvePadTop) + 20);
  const spriteH = Math.max(24, Math.ceil(originY + gumBotPad));
  const originX = spriteW * 0.5;

  if (
    !lowerTeethSprite.valid ||
    !lowerTeethSprite.ctx ||
    lowerTeethSprite.w !== spriteW ||
    lowerTeethSprite.h !== spriteH ||
    lowerTeethSprite.qMouthW !== qMouthW ||
    lowerTeethSprite.qOpen !== qOpen ||
    lowerTeethSprite.qRound !== qRound ||
    lowerTeethSprite.style !== mouthStyle ||
    lowerTeethSprite.qLum !== qLum ||
    lowerTeethSprite.qBal !== qBal ||
    lowerTeethSprite.qGap !== qGap ||
    lowerTeethSprite.qDentalHash !== dentalHash ||
    lowerTeethSprite.qSpread !== qSpread ||
    lowerTeethSprite.qPuckerHide !== qPuckerHide ||
    lowerTeethSprite.qYaw !== qYaw ||
    lowerTeethSprite.qPitch !== qPitch ||
    lowerTeethSprite.qBite !== qBite ||
    lowerTeethSprite.qExpose !== qExpose
  ) {
    if (!lowerTeethSprite.canvas) {
      lowerTeethSprite.canvas = document.createElement('canvas');
    }
    if (lowerTeethSprite.canvas.width !== spriteW || lowerTeethSprite.canvas.height !== spriteH) {
      lowerTeethSprite.canvas.width = spriteW;
      lowerTeethSprite.canvas.height = spriteH;
      lowerTeethSprite.ctx = lowerTeethSprite.canvas.getContext('2d', { willReadFrequently: true });
    } else if (!lowerTeethSprite.ctx) {
      lowerTeethSprite.ctx = lowerTeethSprite.canvas.getContext('2d', { willReadFrequently: true });
    }
    const sCtx = lowerTeethSprite.ctx;
    if (!sCtx) return;

    sCtx.clearRect(0, 0, spriteW, spriteH);
    sCtx.save();
    sCtx.translate(originX, originY);

    const archRz = archRx * 1.14 * archCurve.depthScale;
    const camDist = archRx * 1.86;
    const maxPhi = Math.max(0.45, Math.min(1.50, 1.30 * archCurve.curveSpan));

    // TMJ mandibular condylar rotation: driven by actual lower-jaw opening (inter-dental gap),
    // not soft-lip parting, so biting/clenching keeps lower teeth & gum upright and flush.
    const mandibleOpen = qBite !== -999 ? mandibleOpenFrac(qBite * 0.5, mouthWidth) : openness;
    const jawRotRad = Math.min(0.32, mandibleOpen * 0.30);
    const cosJawRot = Math.cos(jawRotRad);
    const jawPosteriorRecess = Math.sin(jawRotRad) * toothH * 0.28;

    const yawRad = ((qYaw * 2) * Math.PI) / 180;
    const pitchRad = ((qPitch * 2) * Math.PI) / 180;
    const cosY = Math.cos(yawRad);
    const sinY = Math.sin(yawRad);
    const sinP = Math.sin(pitchRad);
    const hasYaw = qYaw !== 0;
    const pivotZ = archRz * 0.28;

    const hasAnyToothOffsetZ =
      customRow !== null && customRow.some((t) => Math.abs(t.offsetZ ?? 0) > 0.005);
    const archRecessPos = Math.max(0, archOffsetZ);
    const archRecessShade = 1 / (1 + archRecessPos * 0.52);

    const projectLowerPt = (phi: number, extraZNorm: number = 0) => {
      const baseZ = archRz * evalArchDepthRatio(phi, archCurve.archPower);
      const relZ = archOffsetZ + extraZNorm;
      const zShift = relZ * archRz;
      const z0 = Math.max(0.1, baseZ + jawPosteriorRecess + zShift);
      let xProj: number;
      let zEff: number;
      if (hasYaw) {
        const x0 = archRx * Math.sin(phi);
        const dz0 = z0 - pivotZ;
        const xRot = x0 * cosY - dz0 * sinY;
        const zRot = Math.max(0.05, pivotZ + x0 * sinY + dz0 * cosY);
        const persp = camDist / (camDist + zRot);
        xProj = xRot * persp;
        zEff = zRot;
      } else {
        const persp = camDist / (camDist + z0);
        xProj = archRx * Math.sin(phi) * persp;
        zEff = z0;
      }
      const persp = camDist / (camDist + zEff);
      const curveZNorm = (baseZ + jawPosteriorRecess) / Math.max(1, archRz);
      const zNorm = zEff / Math.max(1, archRz);
      const phiFrac = phi / maxPhi;
      const lowerArcLift =
        curveZNorm * toothH * (mouthStyle === 'lips' ? 0.54 : 0.38) * archCurve.depthLift +
        phiFrac * phiFrac * toothH * (mouthStyle === 'lips' ? 0.13 : 0.08) * archCurve.smileCurveY;
      const recessDrop = Math.max(-0.2, Math.min(1.2, relZ)) * toothH * 0.12;
      const pitchShiftY = (sinP * 0.42 + archCurve.pitchTilt * 0.55) * curveZNorm * toothH;
      const rowOffsetY = archCurve.offsetY * toothH;
      // Lower incisal edge rides solidly on the mandible; slight foreshortening from TMJ downward hinge
      const edgeY = -toothH * 0.96 - lowerArcLift + recessDrop + pitchShiftY + rowOffsetY;
      const crownSpan = (4.2 + toothH * 0.90 * cosJawRot) * persp * (1 - curveZNorm * 0.10);
      const rootY = edgeY + crownSpan;
      return {
        x: xProj,
        zNorm,
        curveZNorm,
        persp,
        rootY,
        edgeY,
      };
    };

    const pal = resolveOralPaletteFast(dentalConfig);
    const gumStyle = pal.gumStyle;
    const gTop = pal.gumLowerTop;
    const gMid = pal.gumLowerMid;
    const gBot = pal.gumLowerBot;
    const gPap = pal.gumLowerPapilla;

    const leftOuter = projectLowerPt(-maxPhi * 1.05);
    const rightOuter = projectLowerPt(maxPhi * 1.05);
    const minOuterX = Math.min(leftOuter.x, rightOuter.x);
    const maxOuterX = Math.max(leftOuter.x, rightOuter.x);

    const effGumShow = gumCfg.show && gumCfg.opacity > 0.01;
    const gumHeightMul = Math.max(0.2, Math.min(2.0, gumCfg.heightScale));
    const gumPapMul = Math.max(0.0, Math.min(2.0, gumCfg.papillaLength));
    const gumScallopMul = Math.max(0.0, Math.min(2.0, gumCfg.scallopDepth));
    const gumOpacityMul = Math.max(0.0, Math.min(1.0, gumCfg.opacity));
    const gumSheenMul = Math.max(0.0, Math.min(2.0, gumCfg.sheenIntensity));
    const gumRootGlowMul = Math.max(0.0, Math.min(2.0, gumCfg.rootGlow));
    const gumFrenMul = Math.max(0.0, Math.min(2.0, gumCfg.frenulumStrength));
    const gumMarginShadowMul = Math.max(0.0, Math.min(2.0, gumCfg.marginShadow));
    const gumVestibuleMul = Math.max(0.0, Math.min(2.0, gumCfg.vestibuleShadow));
    const gumStippleMul = Math.max(0.0, Math.min(1.5, gumCfg.stippleTexture));
    // For lower gums, positive offsetY shifts gumline UP toward the bite plane (-Y)
    const gumOffsetYPx = -Math.max(-0.5, Math.min(0.5, gumCfg.offsetY)) * toothH;
    const gumShadeLum = gumLum * archRecessShade;
    const gumAlpha = gumOpacityMul;

    let drawOrder: ArrayLike<number> = order;
    if ((hasYaw || hasAnyToothOffsetZ) && teethCount <= 24) {
      for (let oi = 0; oi < teethCount; oi++) {
        _perspToothOrder[oi] = oi;
        const sMid = cumS[oi] + cumS[oi + 1] - 1;
        const tZ = customRow ? customRow[oi]?.offsetZ ?? 0 : 0;
        const pMidDepth = projectLowerPt(sMid * maxPhi, tZ);
        _perspToothZ[oi] = pMidDepth.zNorm;
      }
      for (let a = 1; a < teethCount; a++) {
        const keyIdx = _perspToothOrder[a];
        const keyZ = _perspToothZ[keyIdx];
        let b = a - 1;
        while (b >= 0 && _perspToothZ[_perspToothOrder[b]] < keyZ) {
          _perspToothOrder[b + 1] = _perspToothOrder[b];
          b--;
        }
        _perspToothOrder[b + 1] = keyIdx;
      }
      drawOrder = _perspToothOrder;
    }

    // Pass 1: Compute exact per-tooth cervical margin & interdental papilla positions for lower gingiva
    const gapScale = Math.max(-2.0, Math.min(3.0, teethGap));
    const gumCrestFrac = 0.66;
    const papRiseFrac = Math.max(0.08, Math.min(0.92, gumCrestFrac - 0.24 * gumPapMul));
    for (let i = 0; i < teethCount && i < 24; i++) {
      const spec = customRow ? customRow[i] : null;
      const toothZ = spec ? spec.offsetZ ?? 0 : 0;
      const role = getToothRole(i, teethCount);
      const s0 = cumS[i] * 2 - 1;
      const s1 = cumS[i + 1] * 2 - 1;
      const p0 = projectLowerPt(s0 * maxPhi, toothZ);
      const p1 = projectLowerPt(s1 * maxPhi, toothZ);
      const rawChordW = p1.x - p0.x;
      const rawW = Math.max(1.3, rawChordW);
      const gap = Math.min(rawW * 0.42, rawW * (0.064 * gapScale + (archCurve.spacingScale - 1) * 0.22));
      const shiftX = spec ? spec.offsetX * rawW : 0;
      const shiftY = spec ? spec.offsetY * toothH : 0;
      const xL = p0.x + gap * 0.5 + shiftX;
      const xR = p1.x - gap * 0.5 + shiftX;
      const xMid = 0.5 * (xL + xR);
      const gapFrac = rawW > 0.01 ? (gap * 0.5) / rawW : 0;
      const baseH0 = Math.max(2.8, p0.rootY - p0.edgeY);
      const baseH1 = Math.max(2.8, p1.rootY - p1.edgeY);
      const dRootY = p1.rootY - p0.rootY;
      const botYL = p0.rootY + dRootY * gapFrac + Math.max(0, -shiftY);
      const botYR = p1.rootY - dRootY * gapFrac + Math.max(0, -shiftY);
      const topYL = botYL - baseH0 - Math.max(0, shiftY);
      const topYR = botYR - baseH1 - Math.max(0, shiftY);
      const roleZenithDrop = (role === 'canine' ? 0.08 : 0.04) * gumScallopMul;
      _gumLeftX[i] = xL;
      _gumLeftY[i] = topYL + baseH0 * gumCrestFrac + gumOffsetYPx;
      _gumMidX[i] = xMid;
      _gumMidY[i] = 0.5 * (topYL + topYR) + 0.5 * (baseH0 + baseH1) * (gumCrestFrac + roleZenithDrop) + gumOffsetYPx;
      _gumRightX[i] = xR;
      _gumRightY[i] = topYR + baseH1 * gumCrestFrac + gumOffsetYPx;
      _gumPapApexY[i] = 0.5 * (topYL + topYR) + 0.5 * (baseH0 + baseH1) * papRiseFrac + gumOffsetYPx;
      _gumEnabled[i] = !spec || (spec.enabled && spec.type !== 'missing') ? 1 : 0;
    }

    const gumLim = Math.min(teethCount, 24);
    const gumLowerExtend = Math.max(8, toothH * 0.65 * gumHeightMul + 8);
    const gumDropOffset =
      (gumStyle === 'plump' ? 1.85 : gumStyle === 'minimal' ? 0.38 : 1.12) * Math.min(1.5, Math.max(0.35, gumHeightMul));

    if (effGumShow) {
      const gradTopY = -toothH * 1.15 + gumOffsetYPx;
      const gradBotY = gumLowerExtend + Math.max(0, gumOffsetYPx);
      if (gumStyle === 'cartoon') {
        sCtx.fillStyle = `rgba(${Math.round(gMid[0] * gumShadeLum)}, ${Math.round(gMid[1] * gumShadeLum)}, ${Math.round(gMid[2] * gumShadeLum)}, ${gumAlpha.toFixed(3)})`;
      } else {
        const collarR = Math.round((gTop[0] * 0.48 + gMid[0] * 0.52) * gumShadeLum);
        const collarG = Math.round((gTop[1] * 0.48 + gMid[1] * 0.52) * gumShadeLum);
        const collarB = Math.round((gTop[2] * 0.48 + gMid[2] * 0.52) * gumShadeLum);
        const gumGrad = sCtx.createLinearGradient(0, gradTopY, 0, gradBotY);
        gumGrad.addColorStop(
          0,
          `rgba(${Math.round(gTop[0] * gumShadeLum)}, ${Math.round(gTop[1] * gumShadeLum)}, ${Math.round(gTop[2] * gumShadeLum)}, ${gumAlpha.toFixed(3)})`
        );
        gumGrad.addColorStop(
          0.32,
          `rgba(${collarR}, ${collarG}, ${collarB}, ${gumAlpha.toFixed(3)})`
        );
        gumGrad.addColorStop(
          0.66,
          `rgba(${Math.round(gMid[0] * gumShadeLum)}, ${Math.round(gMid[1] * gumShadeLum)}, ${Math.round(gMid[2] * gumShadeLum)}, ${gumAlpha.toFixed(3)})`
        );
        gumGrad.addColorStop(
          1,
          `rgba(${Math.round(gBot[0] * gumShadeLum)}, ${Math.round(gBot[1] * gumShadeLum)}, ${Math.round(gBot[2] * gumShadeLum)}, ${gumAlpha.toFixed(3)})`
        );
        sCtx.fillStyle = gumGrad;
      }

      // The lower gum margin mirrors the upper: it closes the gum diagonally
      // across the arch so a nearly-closed mouth does not show a flat band.
      const traceLowerGumMargin = (dropScale: number) => {
        sCtx.moveTo(_gumLeftX[0] - 1.5, _gumLeftY[0] + gumDropOffset * dropScale);
        for (let i = 0; i < gumLim; i++) {
          if (_gumEnabled[i]) {
            sCtx.quadraticCurveTo(
              _gumMidX[i],
              _gumMidY[i] + gumDropOffset * dropScale * 0.62,
              _gumRightX[i],
              _gumRightY[i] + gumDropOffset * dropScale
            );
          } else {
            sCtx.lineTo(_gumRightX[i], _gumRightY[i] + gumDropOffset * dropScale - 0.5);
          }
          if (i < gumLim - 1) {
            const papMidX = 0.5 * (_gumRightX[i] + _gumLeftX[i + 1]);
            const showPap = (_gumEnabled[i] || _gumEnabled[i + 1]) && gumPapMul > 0.05;
            const papY = showPap
              ? 0.5 * (_gumPapApexY[i] + _gumPapApexY[i + 1]) + gumDropOffset * dropScale * 0.45
              : 0.5 * (_gumRightY[i] + _gumLeftY[i + 1]) + gumDropOffset * dropScale;
            const papHalfSpan = Math.max(0.25, (_gumLeftX[i + 1] - _gumRightX[i]) * 0.34);
            sCtx.quadraticCurveTo(papMidX - papHalfSpan * 0.55, papY - 0.32, papMidX, papY);
            sCtx.quadraticCurveTo(papMidX + papHalfSpan * 0.55, papY - 0.32, _gumLeftX[i + 1], _gumLeftY[i + 1]);
          }
        }
      };

      sCtx.beginPath();
      sCtx.moveTo(leftOuter.x - 6, leftOuter.rootY + gumLowerExtend);
      sCtx.lineTo(_gumLeftX[0] - 2, _gumLeftY[0]);
      traceLowerGumMargin(1.0);
      sCtx.lineTo(_gumRightX[gumLim - 1] + 2, _gumRightY[gumLim - 1]);
      sCtx.lineTo(rightOuter.x + 6, rightOuter.rootY + gumLowerExtend);
      sCtx.closePath();
      sCtx.fill();

      const hasDetail =
        gumRootGlowMul > 0.02 ||
        gumSheenMul > 0.02 ||
        gumFrenMul > 0.02 ||
        gumVestibuleMul > 0.02 ||
        gumStippleMul > 0.02;
      if (hasDetail) {
        sCtx.save();
        sCtx.clip();

        if (gumRootGlowMul > 0.02 || gumSheenMul > 0.02) {
          for (let i = 0; i < gumLim; i++) {
            if (!_gumEnabled[i]) continue;
            const role = getToothRole(i, teethCount);
            const segW = Math.max(1.6, _gumRightX[i] - _gumLeftX[i]);
            const prominence = role === 'canine' ? 1.0 : role === 'central' ? 0.72 : 0.62;
            const rx = Math.max(1.0, segW * 0.36);
            const ry = Math.max(1.5, toothH * (0.38 + 0.14 * gumHeightMul));
            const cyRoot = _gumMidY[i] + ry * 0.52;

            if (gumRootGlowMul > 0.02) {
              const alphaPeak = Math.min(0.4, 0.18 * prominence * gumRootGlowMul * gumShadeLum * gumAlpha);
              const rootGrad = sCtx.createRadialGradient(_gumMidX[i], cyRoot, 0, _gumMidX[i], cyRoot, Math.max(rx, ry));
              rootGrad.addColorStop(0, `rgba(255, 208, 216, ${alphaPeak.toFixed(3)})`);
              rootGrad.addColorStop(0.65, `rgba(255, 196, 206, ${(alphaPeak * 0.38).toFixed(3)})`);
              rootGrad.addColorStop(1, 'rgba(255, 196, 206, 0)');
              sCtx.fillStyle = rootGrad;
              sCtx.beginPath();
              sCtx.ellipse(_gumMidX[i], cyRoot, rx, ry, 0, 0, Math.PI * 2);
              sCtx.fill();

              if (i < gumLim - 1 && _gumEnabled[i + 1]) {
                const vx = 0.5 * (_gumRightX[i] + _gumLeftX[i + 1]);
                const vAlpha = Math.min(0.28, 0.12 * gumRootGlowMul * gumShadeLum * gumAlpha);
                const vGrad = sCtx.createLinearGradient(vx, _gumPapApexY[i], vx, _gumPapApexY[i] + ry * 0.85);
                vGrad.addColorStop(0, 'rgba(34, 5, 10, 0)');
                vGrad.addColorStop(1, `rgba(34, 5, 10, ${vAlpha.toFixed(3)})`);
                sCtx.strokeStyle = vGrad;
                sCtx.lineWidth = Math.max(0.75, segW * 0.14);
                sCtx.beginPath();
                sCtx.moveTo(vx, _gumPapApexY[i] + 0.5);
                sCtx.lineTo(vx, _gumPapApexY[i] + ry * 0.85);
                sCtx.stroke();
              }
            }

            if (gumSheenMul > 0.02 && Math.abs(_gumMidX[i]) < archRx * 0.72) {
              const lateralFade = 1 - Math.abs(_gumMidX[i]) / Math.max(1, archRx * 0.80);
              const sheenAlpha = Math.min(0.38, 0.11 * prominence * lateralFade * gumSheenMul * gumShadeLum * gumAlpha);
              sCtx.fillStyle = `rgba(255, 242, 244, ${sheenAlpha.toFixed(3)})`;
              sCtx.beginPath();
              sCtx.ellipse(
                _gumMidX[i],
                _gumMidY[i] + ry * 0.24,
                Math.max(0.55, rx * 0.48),
                Math.max(0.38, toothH * 0.048),
                0,
                0,
                Math.PI * 2
              );
              sCtx.fill();
            }
          }
        }

        // Healthy orange-peel gingival stippling micro-texture
        if (gumStippleMul > 0.02 && toothH >= 5.5) {
          const step = Math.max(1.9, toothH * 0.21);
          const rDot = Math.max(0.36, step * 0.17);
          const yLo = gumOffsetYPx - toothH * 0.10;
          const yHi = gumOffsetYPx + toothH * (0.28 + 0.35 * gumHeightMul);
          const xLo = -archRx * 0.74;
          const xHi = archRx * 0.74;
          const stLight = Math.min(0.16, 0.058 * gumStippleMul * gumShadeLum * gumAlpha);
          const stDark = Math.min(0.14, 0.048 * gumStippleMul * gumShadeLum * gumAlpha);
          let rowIdx = 0;
          for (let gy = yLo; gy <= yHi; gy += step) {
            const xOff = (rowIdx & 1) ? step * 0.5 : 0;
            let colIdx = 0;
            for (let gx = xLo + xOff; gx <= xHi; gx += step) {
              const seed = ((rowIdx * 89 + colIdx * 137) & 255) / 255;
              if (seed > 0.3) {
                const jx = gx + (seed - 0.5) * step * 0.32;
                const jy = gy + (((rowIdx * 41 + colIdx * 101) & 255) / 255 - 0.5) * step * 0.32;
                sCtx.fillStyle = seed > 0.64
                  ? `rgba(255, 214, 220, ${stLight.toFixed(3)})`
                  : `rgba(42, 6, 12, ${stDark.toFixed(3)})`;
                sCtx.beginPath();
                sCtx.arc(jx, jy, rDot * (0.75 + seed * 0.4), 0, Math.PI * 2);
                sCtx.fill();
              }
              colIdx++;
            }
            rowIdx++;
          }
        }

        // Subtle lower mandibular labial frenulum midline ridge
        if (gumFrenMul > 0.02 && openVis > 0.3 && toothH > 5.0) {
          const frenTopY = gumOffsetYPx - toothH * 0.04;
          const frenBotY = toothH * (0.14 + 0.38 * gumHeightMul) + gumOffsetYPx;
          const frenW = Math.max(0.7, toothH * 0.075);
          sCtx.lineCap = 'round';
          sCtx.strokeStyle = `rgba(255, 224, 230, ${Math.min(0.28, 0.11 * gumFrenMul * gumShadeLum * gumAlpha).toFixed(3)})`;
          sCtx.lineWidth = frenW;
          sCtx.beginPath();
          sCtx.moveTo(0, frenTopY);
          sCtx.lineTo(0, frenBotY);
          sCtx.stroke();
        }

        if (gumVestibuleMul > 0.02) {
          const vestTopY = -toothH * 0.16 + gumOffsetYPx;
          const vestBotY = gumLowerExtend + Math.max(0, gumOffsetYPx);
          const vestAlpha = Math.min(0.72, 0.44 * gumVestibuleMul * gumShadeLum * gumAlpha);
          const lowerVestShadow = sCtx.createLinearGradient(0, vestTopY, 0, vestBotY);
          lowerVestShadow.addColorStop(0, 'rgba(32, 6, 10, 0)');
          lowerVestShadow.addColorStop(0.58, `rgba(28, 5, 9, ${(vestAlpha * 0.45).toFixed(3)})`);
          lowerVestShadow.addColorStop(1, `rgba(20, 3, 7, ${vestAlpha.toFixed(3)})`);
          sCtx.fillStyle = lowerVestShadow;
          sCtx.fillRect(minOuterX - 6, vestTopY, maxOuterX - minOuterX + 12, Math.max(8, vestBotY - vestTopY + 4));
        }

        // Subtle luminous free gingival collar hugging lower tooth necks
        if (gumSheenMul > 0.02 && gumStyle !== 'cartoon') {
          sCtx.strokeStyle = `rgba(255, 222, 228, ${Math.min(0.28, 0.10 * gumSheenMul * gumShadeLum * gumAlpha).toFixed(3)})`;
          sCtx.lineWidth = Math.max(0.6, toothH * 0.08);
          sCtx.lineJoin = 'round';
          sCtx.beginPath();
          traceLowerGumMargin(1.0);
          sCtx.stroke();
        }

        sCtx.restore();
      }

      if (gumStyle === 'dark-anime' || gumStyle === 'cartoon') {
        sCtx.strokeStyle = `rgba(${Math.round(gBot[0] * 0.45)}, ${Math.round(gBot[1] * 0.4)}, ${Math.round(gBot[2] * 0.45)}, ${(0.7 * gumAlpha * Math.min(1.3, Math.max(0.2, gumMarginShadowMul))).toFixed(3)})`;
        sCtx.lineWidth = gumStyle === 'cartoon' ? 1.05 : 0.8;
        sCtx.lineJoin = 'round';
        sCtx.beginPath();
        traceLowerGumMargin(1.0);
        sCtx.stroke();
      } else if (gumMarginShadowMul > 0.02) {
        sCtx.strokeStyle = `rgba(38, 6, 12, ${Math.min(0.75, 0.30 * gumMarginShadowMul * gumShadeLum * gumAlpha).toFixed(3)})`;
        sCtx.lineWidth = Math.max(0.6, toothH * 0.078);
        sCtx.lineJoin = 'round';
        sCtx.beginPath();
        traceLowerGumMargin(1.0);
        sCtx.stroke();
      }
    }

    for (let oi = 0; oi < teethCount; oi++) {
      const i = drawOrder[oi];
      const spec = customRow ? customRow[i] : null;
      const toothZ = spec ? spec.offsetZ ?? 0 : 0;
      const role = getToothRole(i, teethCount);
      const s0 = cumS[i] * 2 - 1;
      const s1 = cumS[i + 1] * 2 - 1;
      const sMid = 0.5 * (s0 + s1);
      const phi0 = s0 * maxPhi;
      const phi1 = s1 * maxPhi;
      const phiMid = sMid * maxPhi;

      const p0 = projectLowerPt(phi0, toothZ);
      const p1 = projectLowerPt(phi1, toothZ);
      const pMid = projectLowerPt(phiMid, toothZ);

      const rawChordW = p1.x - p0.x;
      if (hasYaw && rawChordW <= 0.35) continue;
      const rawW = Math.max(1.3, rawChordW);
      const gap = Math.min(rawW * 0.42, rawW * 0.064 * gapScale);
      const shiftX = spec ? spec.offsetX * rawW : 0;
      const xL = p0.x + gap * 0.5 + shiftX;
      const xR = p1.x - gap * 0.5 + shiftX;
      const wDraw = Math.max(0.95, xR - xL);
      const xMid = 0.5 * (xL + xR);

      const isCanine = !spec && role === 'canine';
      const baseH0 = Math.max(2.8, p0.rootY - p0.edgeY);
      const baseH1 = Math.max(2.8, p1.rootY - p1.edgeY);
      const baseH = Math.max(2.8, pMid.rootY - pMid.edgeY);
      const defaultRoleMult =
        mouthStyle === 'lips'
          ? role === 'central'
            ? 0.96
            : role === 'lateral'
              ? 1.0
              : role === 'canine'
                ? 1.08
                : 0.95
          : 1.0;
      const scaledH0 = spec ? baseH0 * spec.heightScale : baseH0 * defaultRoleMult;
      const scaledH1 = spec ? baseH1 * spec.heightScale : baseH1 * defaultRoleMult;
      const shiftY = spec ? spec.offsetY * toothH : 0;
      const gapFrac = rawW > 0.01 ? (gap * 0.5) / rawW : 0;
      const dRootY = p1.rootY - p0.rootY;
      const botYL = p0.rootY + dRootY * gapFrac + Math.max(0, -shiftY);
      const botYR = p1.rootY - dRootY * gapFrac + Math.max(0, -shiftY);
      const topYL = botYL - (scaledH0 + (scaledH1 - scaledH0) * gapFrac) - Math.max(0, shiftY);
      const topYR = botYR - (scaledH1 - (scaledH1 - scaledH0) * gapFrac) - Math.max(0, shiftY);
      const localH = Math.max(2.6, 0.5 * (botYL + botYR - topYL - topYR));

      const shadePhi = hasYaw ? phiMid - yawRad * 0.65 : phiMid;
      const toothZShade = 1 / (1 + Math.max(0, archOffsetZ + toothZ) * 0.52);
      const skipStaticOverbite = mouthStyle === 'lips' && interDentalGapPx !== undefined;
      const toothRelief = dentalConfig?.toothRelief ?? 1.0;
      const effViewPitch = pitchRad + archCurve.pitchTilt * 0.35 - jawRotRad * 0.45;
      traceAndFillSingleTooth(
        sCtx,
        spec,
        xL,
        xR,
        wDraw,
        xMid,
        topYL,
        topYR,
        botYL,
        botYR,
        localH,
        false,
        isCanine,
        shadePhi,
        enamelLum * toothZShade,
        pMid.persp,
        toothVis,
        openness,
        role,
        mouthStyle === 'lips',
        skipStaticOverbite,
        phiMid,
        toothRelief,
        yawRad,
        effViewPitch
      );

      if (i < teethCount - 1 && gap > 0.1) {
        const cavDark = pal.cavityTop;
        const papTopY = i < 24 ? _gumPapApexY[i] : p1.edgeY + baseH1 * 0.34 + gumOffsetYPx;
        const embMidX = xR + gap * 0.5;
        const embGrad = sCtx.createLinearGradient(0, p1.edgeY, 0, papTopY + 0.3);
        embGrad.addColorStop(0, `rgba(${cavDark[0]}, ${cavDark[1]}, ${cavDark[2]}, 0.44)`);
        embGrad.addColorStop(0.32, `rgba(${cavDark[0]}, ${cavDark[1]}, ${cavDark[2]}, 0.80)`);
        embGrad.addColorStop(1, `rgba(${cavDark[0]}, ${cavDark[1]}, ${cavDark[2]}, 0.96)`);
        sCtx.fillStyle = embGrad;
        sCtx.beginPath();
        sCtx.moveTo(embMidX - gap * 0.34, p1.edgeY + 0.25);
        sCtx.lineTo(embMidX + gap * 0.34, p1.edgeY + 0.25);
        sCtx.lineTo(xR + gap + 0.12, papTopY + 0.25);
        sCtx.lineTo(xR - 0.12, papTopY + 0.25);
        sCtx.closePath();
        sCtx.fill();
        if (effGumShow && gumPapMul > 0.05) {
          sCtx.fillStyle = `rgba(${Math.round(gPap[0] * gumShadeLum)}, ${Math.round(gPap[1] * gumShadeLum)}, ${Math.round(gPap[2] * gumShadeLum)}, ${gumAlpha.toFixed(3)})`;
          sCtx.beginPath();
          sCtx.moveTo(xR - 0.2, p1.edgeY + baseH1 * 0.68 + gumOffsetYPx);
          sCtx.quadraticCurveTo(embMidX, papTopY - 0.55, xR + gap + 0.2, p1.edgeY + baseH1 * 0.68 + gumOffsetYPx);
          sCtx.closePath();
          sCtx.fill();
        }
      }
      void baseH;
    }

    const corrW = archRx * 0.42;
    const cavEdge = pal.cavityTop;
    const corrTopY = -toothH * Math.max(1.8, maxLowerExtScale + 0.75) - 6;
    const corrH = toothH * Math.max(1.9, maxLowerExtScale + 0.85) + gumLowerExtend + 12;
    const leftCorr = sCtx.createLinearGradient(minOuterX - 4, 0, minOuterX + corrW, 0);
    leftCorr.addColorStop(0, `rgba(${cavEdge[0]}, ${cavEdge[1]}, ${cavEdge[2]}, 0.86)`);
    leftCorr.addColorStop(1, `rgba(${cavEdge[0]}, ${cavEdge[1]}, ${cavEdge[2]}, 0)`);
    sCtx.fillStyle = leftCorr;
    sCtx.fillRect(minOuterX - 6, corrTopY, corrW + 6, corrH);

    const rightCorr = sCtx.createLinearGradient(maxOuterX + 4, 0, maxOuterX - corrW, 0);
    rightCorr.addColorStop(0, `rgba(${cavEdge[0]}, ${cavEdge[1]}, ${cavEdge[2]}, 0.86)`);
    rightCorr.addColorStop(1, `rgba(${cavEdge[0]}, ${cavEdge[1]}, ${cavEdge[2]}, 0)`);
    sCtx.fillStyle = rightCorr;
    sCtx.fillRect(maxOuterX - corrW, corrTopY, corrW + 6, corrH);

    // Lower vestibule lip-rim occlusion + gentle upper-arch shadow when opening is narrow-to-medium
    if (mouthStyle === 'lips') {
      const botRimTopY = -toothH * (0.48 + effLipCover * 0.44);
      const botRimAlpha = Math.min(0.80, (0.34 + 0.34 * effLipCover + archRecessPos * 0.14) * (0.72 + 0.28 * openVis));
      const botRimGrad = sCtx.createLinearGradient(0, botRimTopY, 0, gumLowerExtend);
      botRimGrad.addColorStop(0, 'rgba(22, 4, 9, 0)');
      botRimGrad.addColorStop(0.62, `rgba(22, 4, 9, ${(botRimAlpha * 0.52).toFixed(3)})`);
      botRimGrad.addColorStop(1, `rgba(18, 3, 7, ${botRimAlpha.toFixed(3)})`);
      sCtx.fillStyle = botRimGrad;
      sCtx.fillRect(minOuterX - 4, botRimTopY, maxOuterX - minOuterX + 8, gumLowerExtend - botRimTopY);

      // Curved mandibular lip-cover shadow following the inner lower-lip crescent during rounded/relaxed poses
      if (hasPronExpose && effLipCover > 0.24) {
        const coverAlpha = Math.min(0.54, (effLipCover - 0.24) * 0.68);
        const veilCenterY = -toothH * (0.14 + effLipCover * 0.32);
        const veilSideY = veilCenterY - toothH * 0.30;
        sCtx.save();
        sCtx.globalCompositeOperation = 'source-atop';
        sCtx.beginPath();
        sCtx.moveTo(minOuterX - 4, gumLowerExtend);
        sCtx.lineTo(maxOuterX + 4, gumLowerExtend);
        sCtx.lineTo(maxOuterX + 4, veilSideY);
        sCtx.quadraticCurveTo(0, veilCenterY + toothH * 0.20, minOuterX - 4, veilSideY);
        sCtx.closePath();
        const veilGrad = sCtx.createLinearGradient(0, veilSideY, 0, gumLowerExtend);
        veilGrad.addColorStop(0, 'rgba(20, 4, 8, 0)');
        veilGrad.addColorStop(0.45, `rgba(20, 4, 8, ${(coverAlpha * 0.55).toFixed(3)})`);
        veilGrad.addColorStop(1, `rgba(16, 3, 7, ${coverAlpha.toFixed(3)})`);
        sCtx.fillStyle = veilGrad;
        sCtx.fill();
        sCtx.restore();
      }

      const hasUpperOcclusion = !dentalConfig || dentalConfig.upperShow !== false;
      const gapRatio =
        interDentalGapPx !== undefined && Number.isFinite(interDentalGapPx)
          ? Math.max(0, Math.min(1, 1 - interDentalGapPx / Math.max(4, toothH * 1.15)))
          : Math.max(0, 1 - openness / 0.46);
      if (hasUpperOcclusion && gapRatio > 0.04) {
        const isTightBiteShade = gapRatio > 0.72;
        const crownShade = (isTightBiteShade ? 0.32 + (gapRatio - 0.72) * 0.42 : gapRatio * 0.44) * Math.max(0.32, Math.min(1, upperShadowAtten));
        const crownTopY = -toothH * 1.42;
        const crownCenterBotY = -toothH * (isTightBiteShade ? 0.28 - (gapRatio - 0.72) * 0.42 : 0.34 - gapRatio * 0.24);
        const crownSideBotY = crownCenterBotY + toothH * (isTightBiteShade ? 0.24 : 0.32);
        sCtx.save();
        sCtx.beginPath();
        sCtx.moveTo(minOuterX - 4, crownTopY);
        sCtx.lineTo(maxOuterX + 4, crownTopY);
        sCtx.lineTo(maxOuterX + 4, crownSideBotY);
        sCtx.quadraticCurveTo(0, crownCenterBotY - toothH * 0.22, minOuterX - 4, crownSideBotY);
        sCtx.closePath();
        const crownGrad = sCtx.createLinearGradient(0, crownTopY, 0, crownSideBotY);
        crownGrad.addColorStop(0, `rgba(18, 3, 7, ${crownShade.toFixed(3)})`);
        crownGrad.addColorStop(isTightBiteShade ? 0.48 : 0.56, `rgba(22, 4, 9, ${(crownShade * 0.42).toFixed(3)})`);
        crownGrad.addColorStop(1, 'rgba(18, 3, 7, 0)');
        sCtx.fillStyle = crownGrad;
        sCtx.fill();
        sCtx.restore();
      }
    }

    // Soft oral-cavity ambient shadow tint when arch is recessed inward via teethOffsetZ
    if (archRecessPos > 0.01) {
      const aoAlpha = Math.min(0.62, archRecessPos * 0.42);
      sCtx.save();
      sCtx.globalCompositeOperation = 'source-atop';
      sCtx.fillStyle = `rgba(${pal.cavityTop[0]}, ${pal.cavityTop[1]}, ${pal.cavityTop[2]}, ${aoAlpha.toFixed(3)})`;
      sCtx.fillRect(-originX, -originY, spriteW, spriteH);
      sCtx.restore();
    }

    sCtx.restore();

    lowerTeethSprite.w = spriteW;
    lowerTeethSprite.h = spriteH;
    lowerTeethSprite.originX = originX;
    lowerTeethSprite.originY = originY;
    lowerTeethSprite.qMouthW = qMouthW;
    lowerTeethSprite.qOpen = qOpen;
    lowerTeethSprite.qRound = qRound;
    lowerTeethSprite.style = mouthStyle;
    lowerTeethSprite.qLum = qLum;
    lowerTeethSprite.qBal = qBal;
    lowerTeethSprite.qGap = qGap;
    lowerTeethSprite.qDentalHash = dentalHash;
    lowerTeethSprite.qSpread = qSpread;
    lowerTeethSprite.qPuckerHide = qPuckerHide;
    lowerTeethSprite.qYaw = qYaw;
    lowerTeethSprite.qPitch = qPitch;
    lowerTeethSprite.qBite = qBite;
    lowerTeethSprite.qExpose = qExpose;
    lowerTeethSprite.valid = true;
  }

  if (lowerTeethSprite.valid && lowerTeethSprite.canvas) {
    // Physical mandibular recession pulls lower teeth smoothly behind the opaque live lower lip
    // instead of turning enamel translucent/ghostly over the tongue and cavity.
    // Never push lower teeth downward away from the occlusal plane when biting/clenching.
    const isBitingLock =
      interDentalGapPx !== undefined &&
      Number.isFinite(interDentalGapPx) &&
      interDentalGapPx <= Math.max(0.8, toothH * 0.14);
    const visualBottomY = bottomY + (isBitingLock ? 0 : effRecessFrac * toothH * 0.58);
    const tinyTuckFade = hasPronExpose
      ? (effExpose < 0.14 ? effExpose / 0.14 : 1)
      : (puckerFade < 0.45 ? puckerFade / 0.45 : 1);
    if (tinyTuckFade < 0.999) {
      ctx.save();
      ctx.globalAlpha *= tinyTuckFade * tinyTuckFade * (3 - 2 * tinyTuckFade);
      ctx.drawImage(
        lowerTeethSprite.canvas,
        -lowerTeethSprite.originX,
        visualBottomY - lowerTeethSprite.originY
      );
      ctx.restore();
    } else {
      ctx.drawImage(
        lowerTeethSprite.canvas,
        -lowerTeethSprite.originX,
        visualBottomY - lowerTeethSprite.originY
      );
    }
  }
  void timeSec;
}

/**
 * Draws an anatomically grounded, complete 3-part 3D tongue inside local mouth (u, v) coordinates:
 * - 舌根 (Tongue Root): posterior pharyngeal/mandibular base anchored deep inside the back cavity
 * - 舌身 (Tongue Body): muscular dorsum with 3D lateral borders, median sulcus, and moisture sheen
 * - 舌头/舌尖 (Tongue Tip): articulated anterior apex that reaches all the way UP to upper palate/teeth
 *   (d/t/n/l, zh/ch/sh/r/er) or rests all the way DOWN onto the lower jaw/teeth floor (a/o/g/k/h).
 */
