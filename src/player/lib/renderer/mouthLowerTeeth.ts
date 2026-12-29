// Lower teeth rendering.
// Split verbatim from mouth.ts (behaviour-preserving modularization).
import { DentalArchConfig, MouthStyle } from '../../../core/types';
import { resolveOralPaletteFast } from '../../../core/dentalConfig';
import { LOWER_LIPS_TEETH, _customToothCumS, _customToothOrder, _gumEnabled, _gumLeftX, _gumLeftY, _gumMidX, _gumMidY, _gumPapApexY, _gumRightX, _gumRightY, _perspToothOrder, _perspToothZ, lowerTeethSprite, populateCustomToothLayout } from './mouthTeethLayout';
import { getToothRole, traceAndFillSingleTooth } from './mouthTooth';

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

  const archRx = mouthWidth * 0.445 * safeSpreadScale;
  const qBite =
    interDentalGapPx !== undefined && Number.isFinite(interDentalGapPx)
      ? Math.round(Math.max(-12, Math.min(24, interDentalGapPx)) * 0.5)
      : -999;
  const qExpose = hasPronExpose ? Math.round(effExpose * 16) : -1;
  const extraPerspW = qYaw !== 0 ? archRx * 0.72 : 0;
  const spriteW = Math.max(32, Math.ceil(archRx * 2.45 + extraPerspW + 28));
  const originY = Math.ceil(toothH * Math.max(1.85, maxLowerExtScale + 0.85) + 20);
  const spriteH = Math.max(24, Math.ceil(originY + 26));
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

    const archRz = archRx * 1.14;
    const camDist = archRx * 1.86;
    const maxPhi = 1.30;

    // TMJ mandibular condylar rotation: opening tilts the lower dental arch slightly posteriorly & down
    const jawRotRad = Math.min(0.32, openness * 0.30);
    const cosJawRot = Math.cos(jawRotRad);
    const jawPosteriorRecess = Math.sin(jawRotRad) * toothH * 0.28;

    const yawRad = ((qYaw * 2) * Math.PI) / 180;
    const pitchRad = ((qPitch * 2) * Math.PI) / 180;
    const cosY = Math.cos(yawRad);
    const sinY = Math.sin(yawRad);
    const sinP = Math.sin(pitchRad);
    const hasYaw = qYaw !== 0;
    const pivotZ = archRz * 0.28;

    const projectLowerPt = (phi: number) => {
      const baseZ = archRz * (1 - Math.cos(phi));
      const z0 = Math.max(0.1, baseZ + jawPosteriorRecess);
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
      const zNorm = zEff / Math.max(1, archRz);
      const phiFrac = phi / maxPhi;
      const lowerArcLift =
        zNorm * toothH * (mouthStyle === 'lips' ? 0.54 : 0.38) +
        phiFrac * phiFrac * toothH * (mouthStyle === 'lips' ? 0.13 : 0.08);
      const pitchShiftY = sinP * zNorm * toothH * 0.42;
      // Lower incisal edge rides solidly on the mandible; slight foreshortening from TMJ downward hinge
      const edgeY = -toothH * 0.96 - lowerArcLift + pitchShiftY;
      const crownSpan = (4.2 + toothH * 0.90 * cosJawRot) * persp * (1 - zNorm * 0.10);
      const rootY = edgeY + crownSpan;
      return {
        x: xProj,
        zNorm,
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
    const gumAlpha = gumStyle === 'minimal' ? 0.65 : 1.0;

    let drawOrder: ArrayLike<number> = order;
    if (hasYaw && teethCount <= 24) {
      for (let oi = 0; oi < teethCount; oi++) {
        _perspToothOrder[oi] = oi;
        const sMid = cumS[oi] + cumS[oi + 1] - 1;
        const pMidDepth = projectLowerPt(sMid * maxPhi);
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
    const gumCrestFrac =
      gumStyle === 'plump' ? 0.56 : gumStyle === 'minimal' ? 0.78 : 0.66;
    const papRiseFrac =
      gumStyle === 'plump' ? 0.30 : gumStyle === 'minimal' ? 0.64 : 0.42;
    for (let i = 0; i < teethCount && i < 24; i++) {
      const spec = customRow ? customRow[i] : null;
      const role = getToothRole(i, teethCount);
      const s0 = cumS[i] * 2 - 1;
      const s1 = cumS[i + 1] * 2 - 1;
      const sMid = 0.5 * (s0 + s1);
      const p0 = projectLowerPt(s0 * maxPhi);
      const p1 = projectLowerPt(s1 * maxPhi);
      const rawChordW = p1.x - p0.x;
      const rawW = Math.max(1.3, rawChordW);
      const gap = Math.min(rawW * 0.42, rawW * 0.064 * gapScale);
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
      const roleZenithDrop = role === 'canine' ? 0.08 : 0.04;
      _gumLeftX[i] = xL;
      _gumLeftY[i] = topYL + baseH0 * gumCrestFrac;
      _gumMidX[i] = xMid;
      _gumMidY[i] = 0.5 * (topYL + topYR) + 0.5 * (baseH0 + baseH1) * (gumCrestFrac + roleZenithDrop);
      _gumRightX[i] = xR;
      _gumRightY[i] = topYR + baseH1 * gumCrestFrac;
      _gumPapApexY[i] = 0.5 * (topYL + topYR) + 0.5 * (baseH0 + baseH1) * papRiseFrac;
      _gumEnabled[i] = !spec || (spec.enabled && spec.type !== 'missing') ? 1 : 0;
    }

    if (gumStyle === 'cartoon') {
      sCtx.fillStyle = `rgb(${Math.round(gMid[0] * gumLum)}, ${Math.round(gMid[1] * gumLum)}, ${Math.round(gMid[2] * gumLum)})`;
    } else {
      const gumGrad = sCtx.createLinearGradient(0, -toothH * 1.2, 0, 10);
      gumGrad.addColorStop(
        0,
        `rgba(${Math.round(gTop[0] * gumLum)}, ${Math.round(gTop[1] * gumLum)}, ${Math.round(gTop[2] * gumLum)}, ${gumAlpha})`
      );
      gumGrad.addColorStop(
        0.55,
        `rgba(${Math.round(gMid[0] * gumLum)}, ${Math.round(gMid[1] * gumLum)}, ${Math.round(gMid[2] * gumLum)}, ${gumAlpha})`
      );
      gumGrad.addColorStop(
        1,
        `rgba(${Math.round(gBot[0] * gumLum)}, ${Math.round(gBot[1] * gumLum)}, ${Math.round(gBot[2] * gumLum)}, ${gumAlpha})`
      );
      sCtx.fillStyle = gumGrad;
    }

    const gumLim = Math.min(teethCount, 24);
    sCtx.beginPath();
    sCtx.moveTo(leftOuter.x - 6, leftOuter.rootY + 10);
    sCtx.lineTo(_gumLeftX[0] - 2, _gumLeftY[0]);
    for (let i = 0; i < gumLim; i++) {
      if (_gumEnabled[i]) {
        sCtx.quadraticCurveTo(_gumMidX[i], _gumMidY[i], _gumRightX[i], _gumRightY[i]);
      } else {
        sCtx.lineTo(_gumRightX[i], _gumRightY[i] - 0.5);
      }
      if (i < gumLim - 1) {
        const papMidX = 0.5 * (_gumRightX[i] + _gumLeftX[i + 1]);
        const papY =
          (_gumEnabled[i] || _gumEnabled[i + 1]) && gumStyle !== 'minimal'
            ? 0.5 * (_gumPapApexY[i] + _gumPapApexY[i + 1])
            : 0.5 * (_gumRightY[i] + _gumLeftY[i + 1]);
        const papHalfSpan = Math.max(0.25, (_gumLeftX[i + 1] - _gumRightX[i]) * 0.34);
        sCtx.quadraticCurveTo(papMidX - papHalfSpan * 0.55, papY - 0.35, papMidX, papY);
        sCtx.quadraticCurveTo(papMidX + papHalfSpan * 0.55, papY - 0.35, _gumLeftX[i + 1], _gumLeftY[i + 1]);
      }
    }
    sCtx.lineTo(_gumRightX[gumLim - 1] + 2, _gumRightY[gumLim - 1]);
    sCtx.lineTo(rightOuter.x + 6, rightOuter.rootY + 10);
    sCtx.closePath();
    sCtx.fill();

    if (gumStyle === 'natural' || gumStyle === 'plump') {
      sCtx.save();
      sCtx.clip();
      const lowerRootGlow = (gumStyle === 'plump' ? 0.20 : 0.13) * gumLum;
      const lowerSheenAlpha = (gumStyle === 'plump' ? 0.14 : 0.085) * gumLum;
      for (let i = 0; i < gumLim; i++) {
        if (!_gumEnabled[i]) continue;
        const rx = Math.max(1.0, (_gumRightX[i] - _gumLeftX[i]) * 0.30);
        const ry = Math.max(1.5, toothH * 0.42);
        sCtx.fillStyle = `rgba(255, 204, 212, ${lowerRootGlow})`;
        sCtx.beginPath();
        sCtx.ellipse(_gumMidX[i], _gumMidY[i] + ry * 0.55, rx, ry, 0, 0, Math.PI * 2);
        sCtx.fill();
        if (Math.abs(_gumMidX[i]) < archRx * 0.68) {
          sCtx.fillStyle = `rgba(255, 238, 240, ${lowerSheenAlpha.toFixed(3)})`;
          sCtx.beginPath();
          sCtx.ellipse(_gumMidX[i], _gumMidY[i] + ry * 0.25, Math.max(0.6, rx * 0.5), Math.max(0.4, toothH * 0.05), 0, 0, Math.PI * 2);
          sCtx.fill();
        }
      }
      const lowerVestShadow = sCtx.createLinearGradient(0, -toothH * 0.15, 0, 10);
      lowerVestShadow.addColorStop(0, 'rgba(32, 6, 10, 0)');
      lowerVestShadow.addColorStop(1, `rgba(24, 4, 8, ${0.44 * gumLum})`);
      sCtx.fillStyle = lowerVestShadow;
      sCtx.fillRect(minOuterX - 6, -toothH * 0.15, maxOuterX - minOuterX + 12, toothH + 12);
      sCtx.restore();

      // Subtle scalloped lower gingival margin contact shadow
      sCtx.strokeStyle = `rgba(42, 8, 14, ${(0.30 * gumLum).toFixed(3)})`;
      sCtx.lineWidth = Math.max(0.6, toothH * 0.075);
      sCtx.lineJoin = 'round';
      sCtx.beginPath();
      sCtx.moveTo(_gumLeftX[0] - 1, _gumLeftY[0]);
      for (let i = 0; i < gumLim; i++) {
        if (_gumEnabled[i]) {
          sCtx.quadraticCurveTo(_gumMidX[i], _gumMidY[i], _gumRightX[i], _gumRightY[i]);
        } else {
          sCtx.moveTo(_gumRightX[i], _gumRightY[i]);
        }
        if (i < gumLim - 1 && (_gumEnabled[i] || _gumEnabled[i + 1])) {
          const papMidX = 0.5 * (_gumRightX[i] + _gumLeftX[i + 1]);
          const papY = 0.5 * (_gumPapApexY[i] + _gumPapApexY[i + 1]);
          const papHalfSpan = Math.max(0.25, (_gumLeftX[i + 1] - _gumRightX[i]) * 0.34);
          sCtx.quadraticCurveTo(papMidX - papHalfSpan * 0.55, papY - 0.3, papMidX, papY);
          sCtx.quadraticCurveTo(papMidX + papHalfSpan * 0.55, papY - 0.3, _gumLeftX[i + 1], _gumLeftY[i + 1]);
        }
      }
      sCtx.stroke();
    } else if (gumStyle === 'dark-anime' || gumStyle === 'cartoon') {
      sCtx.strokeStyle = `rgba(${Math.round(gBot[0] * 0.45)}, ${Math.round(gBot[1] * 0.4)}, ${Math.round(gBot[2] * 0.45)}, 0.7)`;
      sCtx.lineWidth = gumStyle === 'cartoon' ? 1.05 : 0.8;
      sCtx.stroke();
    }

    for (let oi = 0; oi < teethCount; oi++) {
      const i = drawOrder[oi];
      const spec = customRow ? customRow[i] : null;
      const role = getToothRole(i, teethCount);
      const s0 = cumS[i] * 2 - 1;
      const s1 = cumS[i + 1] * 2 - 1;
      const sMid = 0.5 * (s0 + s1);
      const phi0 = s0 * maxPhi;
      const phi1 = s1 * maxPhi;
      const phiMid = sMid * maxPhi;

      const p0 = projectLowerPt(phi0);
      const p1 = projectLowerPt(phi1);
      const pMid = projectLowerPt(phiMid);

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
      const skipStaticOverbite = mouthStyle === 'lips' && interDentalGapPx !== undefined;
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
        enamelLum,
        pMid.persp,
        toothVis,
        openness,
        role,
        mouthStyle === 'lips',
        skipStaticOverbite
      );

      if (i < teethCount - 1 && gap > 0.1) {
        const cavDark = pal.cavityTop;
        const papTopY = i < 24 ? _gumPapApexY[i] : p1.edgeY + baseH1 * 0.34;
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
        if (gumStyle !== 'minimal') {
          sCtx.fillStyle = `rgb(${Math.round(gPap[0] * gumLum)}, ${Math.round(gPap[1] * gumLum)}, ${Math.round(gPap[2] * gumLum)})`;
          sCtx.beginPath();
          sCtx.moveTo(xR - 0.2, p1.edgeY + baseH1 * 0.68);
          sCtx.quadraticCurveTo(embMidX, papTopY - 0.55, xR + gap + 0.2, p1.edgeY + baseH1 * 0.68);
          sCtx.closePath();
          sCtx.fill();
        }
      }
      void baseH;
    }

    const corrW = archRx * 0.42;
    const cavEdge = pal.cavityTop;
    const corrTopY = -toothH * Math.max(1.8, maxLowerExtScale + 0.75) - 6;
    const corrH = toothH * Math.max(1.9, maxLowerExtScale + 0.85) + 22;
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
      const botRimAlpha = Math.min(0.76, (0.34 + 0.34 * effLipCover) * (0.72 + 0.28 * openVis));
      const botRimGrad = sCtx.createLinearGradient(0, botRimTopY, 0, 10);
      botRimGrad.addColorStop(0, 'rgba(22, 4, 9, 0)');
      botRimGrad.addColorStop(0.62, `rgba(22, 4, 9, ${(botRimAlpha * 0.52).toFixed(3)})`);
      botRimGrad.addColorStop(1, `rgba(18, 3, 7, ${botRimAlpha.toFixed(3)})`);
      sCtx.fillStyle = botRimGrad;
      sCtx.fillRect(minOuterX - 4, botRimTopY, maxOuterX - minOuterX + 8, 10 - botRimTopY);

      // Curved mandibular lip-cover shadow following the inner lower-lip crescent during rounded/relaxed poses
      if (hasPronExpose && effLipCover > 0.24) {
        const coverAlpha = Math.min(0.54, (effLipCover - 0.24) * 0.68);
        const veilCenterY = -toothH * (0.14 + effLipCover * 0.32);
        const veilSideY = veilCenterY - toothH * 0.30;
        sCtx.save();
        sCtx.globalCompositeOperation = 'source-atop';
        sCtx.beginPath();
        sCtx.moveTo(minOuterX - 4, 12);
        sCtx.lineTo(maxOuterX + 4, 12);
        sCtx.lineTo(maxOuterX + 4, veilSideY);
        sCtx.quadraticCurveTo(0, veilCenterY + toothH * 0.20, minOuterX - 4, veilSideY);
        sCtx.closePath();
        const veilGrad = sCtx.createLinearGradient(0, veilSideY, 0, 10);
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
        const crownShade = gapRatio * 0.44 * Math.max(0.32, Math.min(1, upperShadowAtten));
        const crownTopY = -toothH * 1.42;
        const crownCenterBotY = -toothH * (0.34 - gapRatio * 0.24);
        const crownSideBotY = crownCenterBotY + toothH * 0.32;
        sCtx.save();
        sCtx.beginPath();
        sCtx.moveTo(minOuterX - 4, crownTopY);
        sCtx.lineTo(maxOuterX + 4, crownTopY);
        sCtx.lineTo(maxOuterX + 4, crownSideBotY);
        sCtx.quadraticCurveTo(0, crownCenterBotY - toothH * 0.22, minOuterX - 4, crownSideBotY);
        sCtx.closePath();
        const crownGrad = sCtx.createLinearGradient(0, crownTopY, 0, crownSideBotY);
        crownGrad.addColorStop(0, `rgba(18, 3, 7, ${crownShade.toFixed(3)})`);
        crownGrad.addColorStop(0.56, `rgba(22, 4, 9, ${(crownShade * 0.46).toFixed(3)})`);
        crownGrad.addColorStop(1, 'rgba(18, 3, 7, 0)');
        sCtx.fillStyle = crownGrad;
        sCtx.fill();
        sCtx.restore();
      }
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
    const visualBottomY = bottomY + effRecessFrac * toothH * 0.58;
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
