// Upper teeth rendering.
// Split verbatim from mouth.ts (behaviour-preserving modularization).
import { DentalArchConfig, MouthStyle } from '../../../core/types';
import { evalArchDepthRatio, getArchCurveConfigFast, getGumShapeConfigFast, resolveOralPaletteFast } from '../../../core/dentalConfig';
import { UPPER_LIPS_TEETH, UPPER_MUZZLE_TEETH, _customToothCumS, _customToothOrder, _gumEnabled, _gumLeftX, _gumLeftY, _gumMidX, _gumMidY, _gumPapApexY, _gumRightX, _gumRightY, _perspToothOrder, _perspToothZ, populateCustomToothLayout, upperTeethSprite } from './mouthTeethLayout';
import { getToothRole, traceAndFillSingleTooth } from './mouthTooth';

export function drawUpperTeethLocal(
  ctx: CanvasRenderingContext2D,
  topY: number,
  mouthWidth: number,
  openness: number,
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
  pitchDeg: number = 0
) {
  if (mouthStyle === 'beak') return;
  if (dentalConfig && dentalConfig.upperShow === false) return;
  if (puckerTeethHide >= 0.985) return;

  const isAnimStyle = mouthStyle === 'anime' || mouthStyle === 'chibi' || mouthStyle === 'cartoon';
  const minOpen =
    mouthStyle === 'lips'
      ? 0.04
      : isAnimStyle
        ? 0.08
        : mouthStyle === 'bunny'
          ? 0.09
          : mouthStyle === 'cat'
            ? 0.13
            : 0.22;
  if (openness < minOpen) return;

  const rawTeethVis = Math.max(0, Math.min(1, (openness - minOpen) / 0.08));
  const teethVisibility = rawTeethVis * rawTeethVis * (3 - 2 * rawTeethVis);
  const brightMul = dentalConfig?.enamelBright ?? 1.0;
  const puckerClamped = Math.max(0, Math.min(1, puckerTeethHide));
  const puckerFade = 1 - puckerClamped;
  const puckerDim = 0.28 + 0.72 * puckerFade;
  const enamelLum = lumScale * brightMul * (0.64 + 0.36 * teethVisibility) * puckerDim;
  const gumFade = Math.min(1, 0.45 + 0.55 * teethVisibility) * puckerDim;
  // Relative clamp (no absolute px cap) so tooth height scales with mouth
  // width on large faces / close crops: coeff * mouthWidth in [4.5, 0.16*w].
  const toothH =
    (mouthStyle === 'lips'
      ? Math.max(4.5, Math.min(mouthWidth * 0.16, mouthWidth * 0.118))
      : isAnimStyle
        ? Math.max(4.5, Math.min(mouthWidth * 0.16, mouthWidth * 0.102))
        : mouthStyle === 'bunny'
          ? Math.max(4.5, Math.min(mouthWidth * 0.16, mouthWidth * 0.096))
          : mouthStyle === 'cat'
            ? Math.max(4.5, Math.min(mouthWidth * 0.16, mouthWidth * 0.09))
            : Math.max(4.5, Math.min(mouthWidth * 0.16, mouthWidth * 0.088))) * teethBalance;

  if (toothH < 2) return;

  const customRow = dentalConfig?.upper && dentalConfig.upper.length >= 2 ? dentalConfig.upper : null;
  let maxUpperExtScale = 1.05;
  if (customRow) {
    for (let k = 0; k < customRow.length; k++) {
      const sp = customRow[k];
      if (!sp.enabled || sp.type === 'missing') continue;
      const ext = sp.heightScale + Math.max(0, sp.offsetY);
      if (ext > maxUpperExtScale) maxUpperExtScale = ext;
    }
  }

  const safeSpreadScale = Math.max(0.72, Math.min(1.42, teethSpreadScale));
  const qMouthW = Math.round(mouthWidth * 2);
  const qOpen = openness >= 0.16 ? Math.round(openness * 12) : Math.round(openness * 24);
  const qLum = Math.round(lumScale * 25);
  const qBal = Math.round(teethBalance * 50);
  const qGap = Math.round(teethGap * 50);
  const qSpread = Math.round(safeSpreadScale * 20);
  // Blit-time globalAlpha handles smooth final fade, so coarse buckets avoid 14-tooth rebuilds every frame
  const qPuckerHide = Math.round(puckerTeethHide * 6);
  const qYaw = Math.abs(yawDeg) < 1 ? 0 : Math.round(Math.max(-90, Math.min(90, yawDeg)) * 0.5);
  const qPitch = Math.abs(pitchDeg) < 1 ? 0 : Math.round(Math.max(-35, Math.min(35, pitchDeg)) * 0.5);

  const baseArchRx =
    mouthStyle === 'lips'
      ? mouthWidth * 0.49
      : isAnimStyle
        ? mouthWidth * 0.43
        : mouthStyle === 'bunny'
          ? mouthWidth * 0.32
          : mouthStyle === 'cat'
            ? mouthWidth * 0.38
            : mouthWidth * 0.36;
  const archOffsetZ = Math.max(-0.2, Math.min(1.2, dentalConfig?.teethOffsetZ ?? 0));
  const gumCfg = getGumShapeConfigFast(dentalConfig);
  const archCurve = getArchCurveConfigFast(dentalConfig, 'upper');
  const gumTopPadScale = Math.max(1.28, 0.85 + gumCfg.heightScale * 0.95 + Math.max(0, -gumCfg.offsetY));
  const curvePadTop = Math.max(0, -archCurve.offsetY) + Math.max(0, archCurve.smileCurveY - 1) * 0.25 + Math.max(0, archCurve.depthLift - 1) * 0.35 + Math.max(0, -archCurve.pitchTilt) * 0.45;
  const curvePadBot = Math.max(0, archCurve.offsetY) + Math.max(0, -archCurve.smileCurveY) * 0.25 + Math.max(0, archCurve.pitchTilt) * 0.45;
  const archRx = baseArchRx * safeSpreadScale * archCurve.widthScale;
  const extraPerspW = qYaw !== 0 ? archRx * 0.72 : 0;
  const spriteW = Math.max(32, Math.ceil(archRx * 2.45 + extraPerspW + 28));
  const originY = Math.ceil(toothH * (gumTopPadScale + curvePadTop) + 22);
  const spriteH = Math.max(24, Math.ceil(originY + toothH * (Math.max(1.45, maxUpperExtScale + 0.35) + curvePadBot) + 18));
  const originX = spriteW * 0.5;

  if (
    !upperTeethSprite.valid ||
    !upperTeethSprite.ctx ||
    upperTeethSprite.w !== spriteW ||
    upperTeethSprite.h !== spriteH ||
    upperTeethSprite.qMouthW !== qMouthW ||
    upperTeethSprite.qOpen !== qOpen ||
    upperTeethSprite.style !== mouthStyle ||
    upperTeethSprite.qLum !== qLum ||
    upperTeethSprite.qBal !== qBal ||
    upperTeethSprite.qGap !== qGap ||
    upperTeethSprite.qDentalHash !== dentalHash ||
    upperTeethSprite.qSpread !== qSpread ||
    upperTeethSprite.qPuckerHide !== qPuckerHide ||
    upperTeethSprite.qYaw !== qYaw ||
    upperTeethSprite.qPitch !== qPitch
  ) {
    if (!upperTeethSprite.canvas) {
      upperTeethSprite.canvas = document.createElement('canvas');
    }
    if (upperTeethSprite.canvas.width !== spriteW || upperTeethSprite.canvas.height !== spriteH) {
      upperTeethSprite.canvas.width = spriteW;
      upperTeethSprite.canvas.height = spriteH;
      upperTeethSprite.ctx = upperTeethSprite.canvas.getContext('2d', { willReadFrequently: true });
    } else if (!upperTeethSprite.ctx) {
      upperTeethSprite.ctx = upperTeethSprite.canvas.getContext('2d', { willReadFrequently: true });
    }
    const sCtx = upperTeethSprite.ctx;
    if (!sCtx) return;

    sCtx.clearRect(0, 0, spriteW, spriteH);
    sCtx.save();
    sCtx.translate(originX, originY);

    let teethCount: number;
    let order: ArrayLike<number>;
    let cumS: ArrayLike<number>;
    if (customRow) {
      teethCount = populateCustomToothLayout(customRow, 'upper', mouthStyle);
      order = _customToothOrder;
      cumS = _customToothCumS;
    } else {
      const layout = mouthStyle === 'lips' ? UPPER_LIPS_TEETH : UPPER_MUZZLE_TEETH;
      teethCount = layout.count;
      order = layout.order;
      cumS = layout.cumS;
    }

    const archRz = archRx * (mouthStyle === 'lips' ? 1.18 : 0.96) * archCurve.depthScale;
    const camDist = archRx * 1.86;
    const maxPhi = Math.max(0.45, Math.min(1.50, (mouthStyle === 'lips' ? 1.34 : 1.08) * archCurve.curveSpan));
    void timeSec;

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

    // Maxillary dental arch is rigidly fused to the cranium (zero vertical jaw wobble when opening).
    // offsetZ recesses teeth strictly inward along +Z into the oral cavity with natural perspective scaling.
    const projectUpperPt = (phi: number, extraZNorm: number = 0) => {
      const baseZ = Math.max(0.1, archRz * evalArchDepthRatio(phi, archCurve.archPower));
      const relZ = archOffsetZ + extraZNorm;
      const zShift = relZ * archRz;
      const z0 = Math.max(0.1, baseZ + zShift);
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
      const curveZNorm = baseZ / Math.max(1, archRz);
      const zNorm = zEff / Math.max(1, archRz);
      const phiFrac = phi / maxPhi;
      const depthLift =
        curveZNorm *
        toothH *
        (mouthStyle === 'lips' ? 0.56 : isAnimStyle ? 0.42 : 0.28) *
        archCurve.depthLift;
      const recessLift = Math.max(-0.2, Math.min(1.2, relZ)) * toothH * 0.14;
      const anatSmileLift =
        phiFrac * phiFrac * toothH * (mouthStyle === 'lips' ? 0.20 : 0.10) * archCurve.smileCurveY;
      const pitchShiftY = (sinP * 0.42 + archCurve.pitchTilt * 0.55) * curveZNorm * toothH;
      const rowOffsetY = archCurve.offsetY * toothH;
      return {
        x: xProj,
        zNorm,
        curveZNorm,
        persp,
        gumY: -depthLift - recessLift - anatSmileLift + pitchShiftY + rowOffsetY,
      };
    };

    const pal = resolveOralPaletteFast(dentalConfig);
    const gumStyle = pal.gumStyle;
    const gTop = pal.gumUpperTop;
    const gMid = pal.gumUpperMid;
    const gBot = pal.gumUpperBot;
    const gPap = pal.gumUpperPapilla;

    const leftOuter = projectUpperPt(-maxPhi * 1.05);
    const rightOuter = projectUpperPt(maxPhi * 1.05);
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
    const gumOffsetYPx = Math.max(-0.5, Math.min(0.5, gumCfg.offsetY)) * toothH;
    const gumShadeFade = gumFade * archRecessShade;
    const gumAlpha = gumOpacityMul;

    // Sort teeth back-to-front by depth when off-axis or when individual teeth have offsetZ
    let drawOrder: ArrayLike<number> = order;
    if ((hasYaw || hasAnyToothOffsetZ) && teethCount <= 24) {
      for (let oi = 0; oi < teethCount; oi++) {
        _perspToothOrder[oi] = oi;
        const sMid = cumS[oi] + cumS[oi + 1] - 1;
        const tZ = customRow ? customRow[oi]?.offsetZ ?? 0 : 0;
        const pMidDepth = projectUpperPt(sMid * maxPhi, tZ);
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

    // Pass 1: Compute exact per-tooth cervical margin and interdental papilla coordinates (zero alloc)
    const gapScale = Math.max(-2.0, Math.min(3.0, teethGap));
    const papillaDropBase = toothH * 0.25 * gumPapMul;
    for (let i = 0; i < teethCount && i < 24; i++) {
      const spec = customRow ? customRow[i] : null;
      const toothZ = spec ? spec.offsetZ ?? 0 : 0;
      const role = getToothRole(i, teethCount);
      const s0 = cumS[i] * 2 - 1;
      const s1 = cumS[i + 1] * 2 - 1;
      const sMid = 0.5 * (s0 + s1);
      const p0 = projectUpperPt(s0 * maxPhi, toothZ);
      const p1 = projectUpperPt(s1 * maxPhi, toothZ);
      const pMid = projectUpperPt(sMid * maxPhi, toothZ);
      const rawChordW = p1.x - p0.x;
      const rawW = Math.max(1.4, rawChordW);
      const gap = Math.min(rawW * 0.42, rawW * (0.068 * gapScale + (archCurve.spacingScale - 1) * 0.22));
      const shiftX = spec ? spec.offsetX * rawW : 0;
      const shiftY = spec ? spec.offsetY * toothH : 0;
      const xL = p0.x + gap * 0.5 + shiftX;
      const xR = p1.x - gap * 0.5 + shiftX;
      const xMid = 0.5 * (xL + xR);
      const gapFrac = rawW > 0.01 ? (gap * 0.5) / rawW : 0;
      const dGumY = p1.gumY - p0.gumY;
      const topYL = p0.gumY + dGumY * gapFrac + Math.min(0, shiftY) + gumOffsetYPx;
      const topYR = p1.gumY - dGumY * gapFrac + Math.min(0, shiftY) + gumOffsetYPx;
      const roleZenithBoost =
        (role === 'lateral' ? 0.03 : role === 'canine' ? -0.10 : -0.06) * gumScallopMul;
      const localH = Math.max(2.6, toothH * pMid.persp * (1 - pMid.curveZNorm * 0.16));
      _gumLeftX[i] = xL;
      _gumLeftY[i] = topYL + localH * 0.07 * Math.max(0.3, gumScallopMul);
      _gumMidX[i] = xMid + (sMid >= 0 ? 1 : -1) * Math.max(0, xR - xL) * 0.06 * Math.min(1.4, gumScallopMul);
      _gumMidY[i] = 0.5 * (topYL + topYR) + localH * roleZenithBoost;
      _gumRightX[i] = xR;
      _gumRightY[i] = topYR + localH * 0.07 * Math.max(0.3, gumScallopMul);
      _gumPapApexY[i] =
        0.5 * (topYL + topYR) +
        papillaDropBase * pMid.persp * (1 - pMid.curveZNorm * 0.18) +
        localH * 0.04 * Math.min(1.4, gumPapMul);
      _gumEnabled[i] = !spec || (spec.enabled && spec.type !== 'missing') ? 1 : 0;
    }

    // Soft palatal shadow behind maxillary dental arch so teeth sit clearly forward of the palate
    if (mouthStyle === 'lips' && gumStyle !== 'minimal') {
      const palTop = leftOuter.gumY + gumOffsetYPx - Math.max(6, toothH * 0.9 * gumHeightMul);
      const palGrad = sCtx.createLinearGradient(0, palTop, 0, toothH * 1.15 + gumOffsetYPx);
      palGrad.addColorStop(0, `rgba(${pal.cavityTop[0]}, ${pal.cavityTop[1]}, ${pal.cavityTop[2]}, 0.58)`);
      palGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
      sCtx.fillStyle = palGrad;
      sCtx.beginPath();
      sCtx.moveTo(leftOuter.x - 2, palTop);
      sCtx.lineTo(rightOuter.x + 2, palTop);
      sCtx.lineTo(rightOuter.x + 2, rightOuter.gumY + gumOffsetYPx + toothH * 1.05);
      sCtx.lineTo(leftOuter.x - 2, leftOuter.gumY + gumOffsetYPx + toothH * 1.05);
      sCtx.closePath();
      sCtx.fill();
    }

    const gumLim = Math.min(teethCount, 24);
    const gumUpperExtend = Math.max(6, toothH * 0.95 * gumHeightMul + 8);
    const gumDropOffset =
      (gumStyle === 'plump' ? 1.85 : gumStyle === 'minimal' ? 0.38 : 1.12) * Math.min(1.5, Math.max(0.35, gumHeightMul));

    // Attached gingiva + exact per-tooth scalloped free gingival margin & interdental papillae
    if (effGumShow) {
      const gradTopY = -gumUpperExtend + gumOffsetYPx;
      const gradBotY = toothH * 0.58 + gumOffsetYPx;
      if (gumStyle === 'cartoon') {
        sCtx.fillStyle = `rgba(${Math.round(gMid[0] * gumShadeFade)}, ${Math.round(gMid[1] * gumShadeFade)}, ${Math.round(gMid[2] * gumShadeFade)}, ${gumAlpha.toFixed(3)})`;
      } else {
        // 4-stop anatomical mucosal gradient: darker alveolar mucosa -> firm coral attached gingiva -> vascular cervical collar
        const collarR = Math.round((gMid[0] * 0.45 + gBot[0] * 0.55) * gumShadeFade);
        const collarG = Math.round((gMid[1] * 0.45 + gBot[1] * 0.55) * gumShadeFade);
        const collarB = Math.round((gMid[2] * 0.45 + gBot[2] * 0.55) * gumShadeFade);
        const gumGrad = sCtx.createLinearGradient(0, gradTopY, 0, gradBotY);
        gumGrad.addColorStop(
          0,
          `rgba(${Math.round(gTop[0] * gumShadeFade)}, ${Math.round(gTop[1] * gumShadeFade)}, ${Math.round(gTop[2] * gumShadeFade)}, ${gumAlpha.toFixed(3)})`
        );
        gumGrad.addColorStop(
          0.36,
          `rgba(${Math.round(gMid[0] * gumShadeFade)}, ${Math.round(gMid[1] * gumShadeFade)}, ${Math.round(gMid[2] * gumShadeFade)}, ${gumAlpha.toFixed(3)})`
        );
        gumGrad.addColorStop(
          0.74,
          `rgba(${collarR}, ${collarG}, ${collarB}, ${gumAlpha.toFixed(3)})`
        );
        gumGrad.addColorStop(
          1,
          `rgba(${Math.round(gBot[0] * gumShadeFade)}, ${Math.round(gBot[1] * gumShadeFade)}, ${Math.round(gBot[2] * gumShadeFade)}, ${gumAlpha.toFixed(3)})`
        );
        sCtx.fillStyle = gumGrad;
      }

      const traceUpperGumMargin = (dropScale: number) => {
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
            sCtx.lineTo(_gumRightX[i], _gumRightY[i] + gumDropOffset * dropScale + 0.45);
          }
          if (i < gumLim - 1) {
            const papMidX = 0.5 * (_gumRightX[i] + _gumLeftX[i + 1]);
            const showPap = (_gumEnabled[i] || _gumEnabled[i + 1]) && gumPapMul > 0.05;
            const papY = showPap
              ? 0.5 * (_gumPapApexY[i] + _gumPapApexY[i + 1]) + gumDropOffset * dropScale * 0.45
              : 0.5 * (_gumRightY[i] + _gumLeftY[i + 1]) + gumDropOffset * dropScale;
            const papHalfSpan = Math.max(0.25, (_gumLeftX[i + 1] - _gumRightX[i]) * 0.34);
            sCtx.quadraticCurveTo(
              papMidX - papHalfSpan * 0.55,
              papY + 0.32,
              papMidX,
              papY
            );
            sCtx.quadraticCurveTo(
              papMidX + papHalfSpan * 0.55,
              papY + 0.32,
              _gumLeftX[i + 1],
              _gumLeftY[i + 1] + gumDropOffset * dropScale
            );
          }
        }
      };

      sCtx.beginPath();
      sCtx.moveTo(leftOuter.x - 5, leftOuter.gumY + gumOffsetYPx - gumUpperExtend);
      sCtx.lineTo(_gumLeftX[0] - 2, _gumLeftY[0] + gumDropOffset + 0.5);
      traceUpperGumMargin(1.0);
      sCtx.lineTo(_gumRightX[gumLim - 1] + 2, _gumRightY[gumLim - 1] + gumDropOffset + 0.5);
      sCtx.lineTo(rightOuter.x + 5, rightOuter.gumY + gumOffsetYPx - gumUpperExtend);
      sCtx.closePath();
      sCtx.fill();

      // Anatomical gingival modeling clipped strictly inside gingiva silhouette
      const hasDetail =
        gumRootGlowMul > 0.02 ||
        gumSheenMul > 0.02 ||
        gumFrenMul > 0.02 ||
        gumVestibuleMul > 0.02 ||
        gumStippleMul > 0.02;
      if (hasDetail) {
        sCtx.save();
        sCtx.clip();

        // Subtle inter-radicular valleys + soft radial alveolar root eminences (juga)
        if (gumRootGlowMul > 0.02 || gumSheenMul > 0.02) {
          for (let i = 0; i < gumLim; i++) {
            if (!_gumEnabled[i]) continue;
            const role = getToothRole(i, teethCount);
            const segW = Math.max(1.8, _gumRightX[i] - _gumLeftX[i]);
            const prominence =
              role === 'canine' ? 1.0 : role === 'central' ? 0.85 : role === 'lateral' ? 0.52 : 0.42;
            const rx = Math.max(1.2, segW * (role === 'canine' ? 0.42 : 0.36));
            const ry = Math.max(1.8, toothH * (0.48 + 0.16 * gumHeightMul));
            const cyRoot = _gumMidY[i] - ry * 0.56;

            if (gumRootGlowMul > 0.02) {
              const alphaPeak = Math.min(0.45, 0.22 * prominence * gumRootGlowMul * gumShadeFade * gumAlpha);
              const rootGrad = sCtx.createRadialGradient(_gumMidX[i], cyRoot, 0, _gumMidX[i], cyRoot, Math.max(rx, ry));
              rootGrad.addColorStop(0, `rgba(255, 206, 214, ${alphaPeak.toFixed(3)})`);
              rootGrad.addColorStop(0.65, `rgba(255, 192, 202, ${(alphaPeak * 0.4).toFixed(3)})`);
              rootGrad.addColorStop(1, 'rgba(255, 192, 202, 0)');
              sCtx.fillStyle = rootGrad;
              sCtx.beginPath();
              sCtx.ellipse(_gumMidX[i], cyRoot, rx, ry, 0, 0, Math.PI * 2);
              sCtx.fill();

              // Inter-radicular vertical depression shadow between adjacent roots
              if (i < gumLim - 1 && _gumEnabled[i + 1]) {
                const vx = 0.5 * (_gumRightX[i] + _gumLeftX[i + 1]);
                const vAlpha = Math.min(0.32, 0.14 * gumRootGlowMul * gumShadeFade * gumAlpha);
                const vGrad = sCtx.createLinearGradient(vx, _gumPapApexY[i] - ry * 0.85, vx, _gumPapApexY[i]);
                vGrad.addColorStop(0, `rgba(34, 5, 10, ${vAlpha.toFixed(3)})`);
                vGrad.addColorStop(1, 'rgba(34, 5, 10, 0)');
                sCtx.strokeStyle = vGrad;
                sCtx.lineWidth = Math.max(0.8, segW * 0.14);
                sCtx.beginPath();
                sCtx.moveTo(vx, _gumPapApexY[i] - ry * 0.85);
                sCtx.lineTo(vx, _gumPapApexY[i] - 0.5);
                sCtx.stroke();
              }
            }

            if (gumSheenMul > 0.02 && Math.abs(_gumMidX[i]) < archRx * 0.78) {
              const lateralFade = 1 - Math.abs(_gumMidX[i]) / Math.max(1, archRx * 0.85);
              const sheenAlpha = Math.min(0.45, 0.14 * prominence * lateralFade * gumSheenMul * gumShadeFade * gumAlpha);
              sCtx.fillStyle = `rgba(255, 244, 246, ${sheenAlpha.toFixed(3)})`;
              sCtx.beginPath();
              sCtx.ellipse(
                _gumMidX[i],
                _gumMidY[i] - ry * 0.24,
                Math.max(0.65, rx * 0.52),
                Math.max(0.4, toothH * 0.055),
                0,
                0,
                Math.PI * 2
              );
              sCtx.fill();
            }
          }
        }

        // Healthy orange-peel gingival stippling micro-texture (zero-alloc deterministic grid)
        if (gumStippleMul > 0.02 && toothH >= 5.5) {
          const step = Math.max(1.9, toothH * 0.20);
          const rDot = Math.max(0.38, step * 0.18);
          const yLo = -toothH * (0.14 + 0.42 * gumHeightMul) + gumOffsetYPx;
          const yHi = gumOffsetYPx + toothH * 0.06;
          const xLo = -archRx * 0.76;
          const xHi = archRx * 0.76;
          const stLight = Math.min(0.18, 0.065 * gumStippleMul * gumShadeFade * gumAlpha);
          const stDark = Math.min(0.16, 0.055 * gumStippleMul * gumShadeFade * gumAlpha);
          let rowIdx = 0;
          for (let gy = yLo; gy <= yHi; gy += step) {
            const xOff = (rowIdx & 1) ? step * 0.5 : 0;
            let colIdx = 0;
            for (let gx = xLo + xOff; gx <= xHi; gx += step) {
              const seed = ((rowIdx * 73 + colIdx * 151) & 255) / 255;
              if (seed > 0.26) {
                const jx = gx + (seed - 0.5) * step * 0.35;
                const jy = gy + (((rowIdx * 37 + colIdx * 97) & 255) / 255 - 0.5) * step * 0.35;
                sCtx.fillStyle = seed > 0.62
                  ? `rgba(255, 212, 218, ${stLight.toFixed(3)})`
                  : `rgba(42, 6, 12, ${stDark.toFixed(3)})`;
                sCtx.beginPath();
                sCtx.arc(jx, jy, rDot * (0.75 + seed * 0.45), 0, Math.PI * 2);
                sCtx.fill();
              }
              colIdx++;
            }
            rowIdx++;
          }
        }

        // 3D midline maxillary labial frenulum ridge with subtle flanking tissue folds
        if (gumFrenMul > 0.02 && teethVisibility > 0.25 && toothH > 4.8) {
          const frenTopY = -toothH * (0.18 + 0.56 * gumHeightMul) + gumOffsetYPx;
          const frenBotY = -toothH * 0.03 + gumOffsetYPx;
          const frenW = Math.max(0.8, toothH * 0.09);
          const frenShAlpha = Math.min(0.32, 0.14 * gumFrenMul * gumShadeFade * gumAlpha);
          const frenHiAlpha = Math.min(0.38, 0.17 * gumFrenMul * gumShadeFade * gumAlpha);
          sCtx.lineCap = 'round';
          sCtx.strokeStyle = `rgba(38, 6, 12, ${frenShAlpha.toFixed(3)})`;
          sCtx.lineWidth = frenW * 1.1;
          sCtx.beginPath();
          sCtx.moveTo(-frenW * 0.85, frenTopY);
          sCtx.lineTo(-frenW * 0.55, frenBotY);
          sCtx.moveTo(frenW * 0.85, frenTopY);
          sCtx.lineTo(frenW * 0.55, frenBotY);
          sCtx.stroke();
          sCtx.strokeStyle = `rgba(255, 224, 230, ${frenHiAlpha.toFixed(3)})`;
          sCtx.lineWidth = frenW;
          sCtx.beginPath();
          sCtx.moveTo(0, frenTopY);
          sCtx.lineTo(0, frenBotY);
          sCtx.stroke();
        }

        // Upper mucogingival vestibule depth shadow
        if (gumVestibuleMul > 0.02) {
          const vestTopY = -gumUpperExtend + gumOffsetYPx;
          const vestBotY = -toothH * 0.14 + gumOffsetYPx;
          const vestAlpha = Math.min(0.75, 0.42 * gumVestibuleMul * gumShadeFade * gumAlpha);
          const vestShadow = sCtx.createLinearGradient(0, vestTopY, 0, vestBotY);
          vestShadow.addColorStop(0, `rgba(24, 3, 7, ${vestAlpha.toFixed(3)})`);
          vestShadow.addColorStop(0.55, `rgba(32, 5, 10, ${(vestAlpha * 0.42).toFixed(3)})`);
          vestShadow.addColorStop(1, 'rgba(28, 4, 8, 0)');
          sCtx.fillStyle = vestShadow;
          sCtx.fillRect(minOuterX - 6, vestTopY, maxOuterX - minOuterX + 12, Math.max(8, vestBotY - vestTopY + 4));
        }

        // Subtle luminous free gingival collar hugging the tooth neck
        if (gumSheenMul > 0.02 && gumStyle !== 'cartoon') {
          sCtx.strokeStyle = `rgba(255, 220, 226, ${Math.min(0.32, 0.12 * gumSheenMul * gumShadeFade * gumAlpha).toFixed(3)})`;
          sCtx.lineWidth = Math.max(0.65, toothH * 0.085);
          sCtx.lineJoin = 'round';
          sCtx.beginPath();
          traceUpperGumMargin(0.38);
          sCtx.stroke();
        }

        sCtx.restore();
      }

      // Scalloped free gingival margin contact AO shadow grounding crowns into gums
      if (gumStyle === 'dark-anime' || gumStyle === 'cartoon') {
        sCtx.strokeStyle = `rgba(${Math.round(gBot[0] * 0.45)}, ${Math.round(gBot[1] * 0.4)}, ${Math.round(gBot[2] * 0.45)}, ${(0.72 * gumAlpha * Math.min(1.3, Math.max(0.2, gumMarginShadowMul))).toFixed(3)})`;
        sCtx.lineWidth = gumStyle === 'cartoon' ? 1.1 : 0.85;
        sCtx.lineJoin = 'round';
        sCtx.beginPath();
        traceUpperGumMargin(0.75);
        sCtx.stroke();
      } else if (gumMarginShadowMul > 0.02) {
        sCtx.strokeStyle = `rgba(34, 5, 10, ${Math.min(0.78, 0.34 * gumMarginShadowMul * gumShadeFade * gumAlpha).toFixed(3)})`;
        sCtx.lineWidth = Math.max(0.65, toothH * 0.082);
        sCtx.lineJoin = 'round';
        sCtx.beginPath();
        traceUpperGumMargin(0.75);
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

      const p0 = projectUpperPt(phi0, toothZ);
      const p1 = projectUpperPt(phi1, toothZ);
      const pMid = projectUpperPt(phiMid, toothZ);

      const rawChordW = p1.x - p0.x;
      if (hasYaw && rawChordW <= 0.35) continue;
      const rawW = Math.max(1.4, rawChordW);
      const gap = Math.min(rawW * 0.42, rawW * 0.068 * gapScale);
      const shiftX = spec ? spec.offsetX * rawW : 0;
      const xL = p0.x + gap * 0.5 + shiftX;
      const xR = p1.x - gap * 0.5 + shiftX;
      const wDraw = Math.max(0.95, xR - xL);
      const xMid = 0.5 * (xL + xR);

      const isCanine = !spec && mouthStyle === 'lips' && role === 'canine';
      const defaultRoleH =
        mouthStyle === 'lips'
          ? role === 'central'
            ? 1.045
            : role === 'lateral'
              ? 0.915
              : role === 'canine'
                ? 1.055
                : 0.935
          : 1.0;
      const heightMult = spec ? spec.heightScale : defaultRoleH;
      const localH0 = Math.max(2.6, toothH * p0.persp * (1 - p0.curveZNorm * 0.16) * heightMult);
      const localH1 = Math.max(2.6, toothH * p1.persp * (1 - p1.curveZNorm * 0.16) * heightMult);
      const shiftY = spec ? spec.offsetY * toothH : 0;
      const gapFrac = rawW > 0.01 ? (gap * 0.5) / rawW : 0;
      const dGumY = p1.gumY - p0.gumY;
      const topYL = p0.gumY + dGumY * gapFrac + Math.min(0, shiftY) + gumOffsetYPx;
      const topYR = p1.gumY - dGumY * gapFrac + Math.min(0, shiftY) + gumOffsetYPx;
      const botYL = topYL + (localH0 + (localH1 - localH0) * gapFrac) + Math.abs(shiftY);
      const botYR = topYR + (localH1 - (localH1 - localH0) * gapFrac) + Math.abs(shiftY);

      const shadePhi = hasYaw ? phiMid - yawRad * 0.65 : phiMid;
      const toothZShade = 1 / (1 + Math.max(0, archOffsetZ + toothZ) * 0.52);
      const toothRelief = dentalConfig?.toothRelief ?? 1.0;
      const effViewPitch = pitchRad + archCurve.pitchTilt * 0.35;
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
        Math.max(2.6, 0.5 * (botYL + botYR - topYL - topYR)),
        true,
        isCanine,
        shadePhi,
        enamelLum * toothZShade,
        pMid.persp,
        teethVisibility,
        openness,
        role,
        mouthStyle === 'lips',
        false,
        phiMid,
        toothRelief,
        yawRad,
        effViewPitch
      );

      if (i < teethCount - 1 && gap > 0.1) {
        const cavDark = pal.cavityTop;
        const embrasureTopY = Math.max(p1.gumY + gumOffsetYPx, i < 24 ? _gumPapApexY[i] : p1.gumY + gumOffsetYPx);
        const embrasureBotY = p1.gumY + gumOffsetYPx + Math.min(toothH * 1.05, localH1 * 0.94);
        const embMidX = xR + gap * 0.5;
        // Depth-graded tapered embrasure shadow (deepest at cervical papilla, softly open toward incisal light)
        const embGrad = sCtx.createLinearGradient(0, embrasureTopY, 0, embrasureBotY);
        embGrad.addColorStop(0, `rgba(${cavDark[0]}, ${cavDark[1]}, ${cavDark[2]}, 0.96)`);
        embGrad.addColorStop(0.72, `rgba(${cavDark[0]}, ${cavDark[1]}, ${cavDark[2]}, 0.82)`);
        embGrad.addColorStop(1, `rgba(${cavDark[0]}, ${cavDark[1]}, ${cavDark[2]}, 0.42)`);
        sCtx.fillStyle = embGrad;
        sCtx.beginPath();
        sCtx.moveTo(xR - 0.12, embrasureTopY);
        sCtx.lineTo(xR + gap + 0.12, embrasureTopY);
        sCtx.lineTo(embMidX + gap * 0.34, embrasureBotY);
        sCtx.lineTo(embMidX - gap * 0.34, embrasureBotY);
        sCtx.closePath();
        sCtx.fill();
        if (effGumShow && gumPapMul > 0.05) {
          sCtx.fillStyle = `rgba(${Math.round(gPap[0] * gumShadeFade)}, ${Math.round(gPap[1] * gumShadeFade)}, ${Math.round(gPap[2] * gumShadeFade)}, ${gumAlpha.toFixed(3)})`;
          sCtx.beginPath();
          sCtx.moveTo(xR - 0.2, p1.gumY + gumOffsetYPx);
          sCtx.quadraticCurveTo(embMidX, embrasureTopY + 0.65, xR + gap + 0.2, p1.gumY + gumOffsetYPx);
          sCtx.closePath();
          sCtx.fill();
        }
      }
    }

    const corrW = archRx * 0.44;
    const cavEdge = pal.cavityTop;
    const corrTopY = -gumUpperExtend - 4;
    const corrH = gumUpperExtend + toothH * (maxUpperExtScale + 0.85) + 20;
    const leftCorr = sCtx.createLinearGradient(minOuterX - 4, 0, minOuterX + corrW, 0);
    leftCorr.addColorStop(0, `rgba(${cavEdge[0]}, ${cavEdge[1]}, ${cavEdge[2]}, 0.92)`);
    leftCorr.addColorStop(1, `rgba(${cavEdge[0]}, ${cavEdge[1]}, ${cavEdge[2]}, 0)`);
    sCtx.fillStyle = leftCorr;
    sCtx.fillRect(minOuterX - 4, corrTopY, corrW + 4, corrH);

    const rightCorr = sCtx.createLinearGradient(maxOuterX + 4, 0, maxOuterX - corrW, 0);
    rightCorr.addColorStop(0, `rgba(${cavEdge[0]}, ${cavEdge[1]}, ${cavEdge[2]}, 0.92)`);
    rightCorr.addColorStop(1, `rgba(${cavEdge[0]}, ${cavEdge[1]}, ${cavEdge[2]}, 0)`);
    sCtx.fillStyle = rightCorr;
    sCtx.fillRect(maxOuterX - corrW, corrTopY, corrW + 4, corrH);

    // Curved upper-lip overhang cast shadow following natural lip-arch contour (no flat horizontal bar)
    if (mouthStyle === 'lips') {
      const overhangAlpha = Math.min(0.72, 0.54 - Math.min(0.24, openness * 0.26) + archRecessPos * 0.14);
      const overhangCenterBotY = toothH * (0.44 + (1 - Math.min(1, openness)) * 0.20) + gumOffsetYPx * 0.35;
      const overhangSideBotY = overhangCenterBotY + toothH * 0.34;
      const overhangTopY = -gumUpperExtend - 4;
      sCtx.save();
      sCtx.beginPath();
      sCtx.moveTo(minOuterX - 4, overhangTopY);
      sCtx.lineTo(maxOuterX + 4, overhangTopY);
      sCtx.lineTo(maxOuterX + 4, overhangSideBotY);
      sCtx.quadraticCurveTo(0, overhangCenterBotY - toothH * 0.24, minOuterX - 4, overhangSideBotY);
      sCtx.closePath();
      const overhangGrad = sCtx.createLinearGradient(0, -toothH * 0.92, 0, overhangSideBotY);
      overhangGrad.addColorStop(0, `rgba(20, 4, 8, ${overhangAlpha.toFixed(3)})`);
      overhangGrad.addColorStop(0.56, `rgba(26, 6, 10, ${(overhangAlpha * 0.42).toFixed(3)})`);
      overhangGrad.addColorStop(1, 'rgba(26, 6, 10, 0)');
      sCtx.fillStyle = overhangGrad;
      sCtx.fill();
      sCtx.restore();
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

    upperTeethSprite.w = spriteW;
    upperTeethSprite.h = spriteH;
    upperTeethSprite.originX = originX;
    upperTeethSprite.originY = originY;
    upperTeethSprite.qMouthW = qMouthW;
    upperTeethSprite.qOpen = qOpen;
    upperTeethSprite.style = mouthStyle;
    upperTeethSprite.qLum = qLum;
    upperTeethSprite.qBal = qBal;
    upperTeethSprite.qGap = qGap;
    upperTeethSprite.qDentalHash = dentalHash;
    upperTeethSprite.qSpread = qSpread;
    upperTeethSprite.qPuckerHide = qPuckerHide;
    upperTeethSprite.qYaw = qYaw;
    upperTeethSprite.qPitch = qPitch;
    upperTeethSprite.valid = true;
  }

  if (upperTeethSprite.valid && upperTeethSprite.canvas) {
    // Smooth final alpha veil behind protruded lips without extra sprite re-renders
    const puckerAlpha = puckerFade < 0.45 ? puckerFade / 0.45 : 1;
    if (puckerAlpha < 0.999) {
      ctx.save();
      ctx.globalAlpha *= puckerAlpha * puckerAlpha * (3 - 2 * puckerAlpha);
      ctx.drawImage(
        upperTeethSprite.canvas,
        -upperTeethSprite.originX,
        topY - upperTeethSprite.originY
      );
      ctx.restore();
    } else {
      ctx.drawImage(
        upperTeethSprite.canvas,
        -upperTeethSprite.originX,
        topY - upperTeethSprite.originY
      );
    }
  }
}

/**
 * Draws a 3D-arc-projected lower dental arch anchored flush behind the lower lip rim.
 * Uses cylindrical horseshoe projection slightly recessed inside the upper arch, with
 * Curve-of-Spee molar rise, cosine-law depth shading, and curved 3D gingiva.
 * Kept 100% opaque (shading/recession instead of translucent alpha) so fast jaw opening
 * never shows tongue/cavity ghost bleed-through behind moving lower teeth.
 */
