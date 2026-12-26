// Upper teeth rendering.
// Split verbatim from mouth.ts (behaviour-preserving modularization).
import { DentalArchConfig, MouthStyle } from '../../../core/types';
import { resolveOralPaletteFast } from '../../../core/dentalConfig';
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
  const archRx = baseArchRx * safeSpreadScale;
  const extraPerspW = qYaw !== 0 ? archRx * 0.72 : 0;
  const spriteW = Math.max(32, Math.ceil(archRx * 2.45 + extraPerspW + 28));
  const originY = Math.ceil(toothH * 1.28 + 22);
  const spriteH = Math.max(24, Math.ceil(originY + toothH * Math.max(1.45, maxUpperExtScale + 0.35) + 18));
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

    const archRz = archRx * (mouthStyle === 'lips' ? 1.18 : 0.96);
    const camDist = archRx * 1.86;
    const maxPhi = mouthStyle === 'lips' ? 1.34 : 1.08;
    void timeSec;

    const yawRad = ((qYaw * 2) * Math.PI) / 180;
    const pitchRad = ((qPitch * 2) * Math.PI) / 180;
    const cosY = Math.cos(yawRad);
    const sinY = Math.sin(yawRad);
    const sinP = Math.sin(pitchRad);
    const hasYaw = qYaw !== 0;
    const pivotZ = archRz * 0.28;

    // Maxillary dental arch is rigidly fused to the cranium (zero vertical jaw wobble when opening)
    const projectUpperPt = (phi: number) => {
      const z0 = Math.max(0.1, archRz * (1 - Math.cos(phi)));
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
      const depthLift = zNorm * toothH * (mouthStyle === 'lips' ? 0.56 : isAnimStyle ? 0.42 : 0.28);
      const anatSmileLift = phiFrac * phiFrac * toothH * (mouthStyle === 'lips' ? 0.20 : 0.10);
      const pitchShiftY = sinP * zNorm * toothH * 0.42;
      return {
        x: xProj,
        zNorm,
        persp,
        gumY: -depthLift - anatSmileLift + pitchShiftY,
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
    const gumAlpha = gumStyle === 'minimal' ? 0.62 : 1.0;

    // Sort teeth back-to-front by rotated depth when off-axis so nearer teeth overlap farther teeth cleanly
    let drawOrder: ArrayLike<number> = order;
    if (hasYaw && teethCount <= 24) {
      for (let oi = 0; oi < teethCount; oi++) {
        _perspToothOrder[oi] = oi;
        const sMid = cumS[oi] + cumS[oi + 1] - 1;
        const pMidDepth = projectUpperPt(sMid * maxPhi);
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
    const papillaDropBase =
      gumStyle === 'plump' ? toothH * 0.34 : gumStyle === 'minimal' ? toothH * 0.14 : toothH * 0.25;
    for (let i = 0; i < teethCount && i < 24; i++) {
      const spec = customRow ? customRow[i] : null;
      const role = getToothRole(i, teethCount);
      const s0 = cumS[i] * 2 - 1;
      const s1 = cumS[i + 1] * 2 - 1;
      const sMid = 0.5 * (s0 + s1);
      const p0 = projectUpperPt(s0 * maxPhi);
      const p1 = projectUpperPt(s1 * maxPhi);
      const pMid = projectUpperPt(sMid * maxPhi);
      const rawChordW = p1.x - p0.x;
      const rawW = Math.max(1.4, rawChordW);
      const gap = Math.min(rawW * 0.42, rawW * 0.068 * gapScale);
      const shiftX = spec ? spec.offsetX * rawW : 0;
      const shiftY = spec ? spec.offsetY * toothH : 0;
      const xL = p0.x + gap * 0.5 + shiftX;
      const xR = p1.x - gap * 0.5 + shiftX;
      const xMid = 0.5 * (xL + xR);
      const gapFrac = rawW > 0.01 ? (gap * 0.5) / rawW : 0;
      const dGumY = p1.gumY - p0.gumY;
      const topYL = p0.gumY + dGumY * gapFrac + Math.min(0, shiftY);
      const topYR = p1.gumY - dGumY * gapFrac + Math.min(0, shiftY);
      const roleZenithBoost =
        role === 'lateral' ? 0.03 : role === 'canine' ? -0.10 : -0.06;
      const localH = Math.max(2.6, toothH * pMid.persp * (1 - pMid.zNorm * 0.16));
      _gumLeftX[i] = xL;
      _gumLeftY[i] = topYL + localH * 0.07;
      _gumMidX[i] = xMid + (sMid >= 0 ? 1 : -1) * Math.max(0, xR - xL) * 0.06;
      _gumMidY[i] = 0.5 * (topYL + topYR) + localH * roleZenithBoost;
      _gumRightX[i] = xR;
      _gumRightY[i] = topYR + localH * 0.07;
      _gumPapApexY[i] =
        0.5 * (topYL + topYR) +
        papillaDropBase * pMid.persp * (1 - pMid.zNorm * 0.18) +
        localH * 0.04;
      _gumEnabled[i] = !spec || (spec.enabled && spec.type !== 'missing') ? 1 : 0;
    }

    // Soft palatal shadow behind maxillary dental arch so teeth sit clearly forward of the palate
    if (mouthStyle === 'lips' && gumStyle !== 'minimal') {
      const palGrad = sCtx.createLinearGradient(0, -toothH * 0.4, 0, toothH * 1.15);
      palGrad.addColorStop(0, `rgba(${pal.cavityTop[0]}, ${pal.cavityTop[1]}, ${pal.cavityTop[2]}, 0.55)`);
      palGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
      sCtx.fillStyle = palGrad;
      sCtx.beginPath();
      sCtx.moveTo(leftOuter.x - 2, leftOuter.gumY - 6);
      sCtx.lineTo(rightOuter.x + 2, rightOuter.gumY - 6);
      sCtx.lineTo(rightOuter.x + 2, rightOuter.gumY + toothH * 1.05);
      sCtx.lineTo(leftOuter.x - 2, leftOuter.gumY + toothH * 1.05);
      sCtx.closePath();
      sCtx.fill();
    }

    // Attached gingiva + exact per-tooth scalloped free gingival margin & interdental papillae
    if (gumStyle === 'cartoon') {
      sCtx.fillStyle = `rgb(${Math.round(gMid[0] * gumFade)}, ${Math.round(gMid[1] * gumFade)}, ${Math.round(gMid[2] * gumFade)})`;
    } else {
      const gumGrad = sCtx.createLinearGradient(0, -toothH * 1.2 - 12, 0, toothH * 0.58);
      gumGrad.addColorStop(
        0,
        `rgba(${Math.round(gTop[0] * gumFade)}, ${Math.round(gTop[1] * gumFade)}, ${Math.round(gTop[2] * gumFade)}, ${gumAlpha})`
      );
      gumGrad.addColorStop(
        0.56,
        `rgba(${Math.round(gMid[0] * gumFade)}, ${Math.round(gMid[1] * gumFade)}, ${Math.round(gMid[2] * gumFade)}, ${gumAlpha})`
      );
      gumGrad.addColorStop(
        1,
        `rgba(${Math.round(gBot[0] * gumFade)}, ${Math.round(gBot[1] * gumFade)}, ${Math.round(gBot[2] * gumFade)}, ${gumAlpha})`
      );
      sCtx.fillStyle = gumGrad;
    }

    const gumDropOffset =
      gumStyle === 'plump' ? 1.9 : gumStyle === 'minimal' ? 0.35 : 1.15;
    sCtx.beginPath();
    sCtx.moveTo(leftOuter.x - 5, leftOuter.gumY - 12);
    sCtx.lineTo(_gumLeftX[0] - 2, _gumLeftY[0] + gumDropOffset + 0.5);
    const gumLim = Math.min(teethCount, 24);
    for (let i = 0; i < gumLim; i++) {
      if (_gumEnabled[i]) {
        sCtx.quadraticCurveTo(
          _gumMidX[i],
          _gumMidY[i] + gumDropOffset * 0.65,
          _gumRightX[i],
          _gumRightY[i] + gumDropOffset
        );
      } else {
        sCtx.lineTo(_gumRightX[i], _gumRightY[i] + gumDropOffset + 0.6);
      }
      if (i < gumLim - 1) {
        const papMidX = 0.5 * (_gumRightX[i] + _gumLeftX[i + 1]);
        const papY =
          (_gumEnabled[i] || _gumEnabled[i + 1]) && gumStyle !== 'minimal'
            ? 0.5 * (_gumPapApexY[i] + _gumPapApexY[i + 1]) + gumDropOffset * 0.5
            : 0.5 * (_gumRightY[i] + _gumLeftY[i + 1]) + gumDropOffset;
        const papHalfSpan = Math.max(0.25, (_gumLeftX[i + 1] - _gumRightX[i]) * 0.34);
        sCtx.quadraticCurveTo(
          papMidX - papHalfSpan * 0.55,
          papY + 0.35,
          papMidX,
          papY
        );
        sCtx.quadraticCurveTo(
          papMidX + papHalfSpan * 0.55,
          papY + 0.35,
          _gumLeftX[i + 1],
          _gumLeftY[i + 1] + gumDropOffset
        );
      }
    }
    sCtx.lineTo(_gumRightX[gumLim - 1] + 2, _gumRightY[gumLim - 1] + gumDropOffset + 0.5);
    sCtx.lineTo(rightOuter.x + 5, rightOuter.gumY - 12);
    sCtx.closePath();
    sCtx.fill();

    // Anatomical gingival modeling: root eminences, moist alveolar sheen & mucogingival vestibule shadow
    if (gumStyle === 'natural' || gumStyle === 'plump') {
      sCtx.save();
      sCtx.clip();
      const rootGlowAlpha = (gumStyle === 'plump' ? 0.24 : 0.16) * gumFade;
      const gumSheenAlpha = (gumStyle === 'plump' ? 0.18 : 0.11) * gumFade;
      for (let i = 0; i < gumLim; i++) {
        if (!_gumEnabled[i]) continue;
        const role = getToothRole(i, teethCount);
        if (role === 'central' || role === 'canine') {
          const rx = Math.max(1.2, (_gumRightX[i] - _gumLeftX[i]) * (role === 'canine' ? 0.36 : 0.32));
          const ry = Math.max(1.8, toothH * 0.52);
          sCtx.fillStyle = `rgba(255, 198, 206, ${rootGlowAlpha})`;
          sCtx.beginPath();
          sCtx.ellipse(_gumMidX[i], _gumMidY[i] - ry * 0.55, rx, ry, 0, 0, Math.PI * 2);
          sCtx.fill();
          if (Math.abs(_gumMidX[i]) < archRx * 0.72) {
            sCtx.fillStyle = `rgba(255, 240, 242, ${gumSheenAlpha.toFixed(3)})`;
            sCtx.beginPath();
            sCtx.ellipse(_gumMidX[i], _gumMidY[i] - ry * 0.24, Math.max(0.7, rx * 0.55), Math.max(0.45, toothH * 0.055), 0, 0, Math.PI * 2);
            sCtx.fill();
          }
        }
      }
      // Subtle midline maxillary labial frenulum ridge when natural/plump upper gingiva is visible
      if (teethVisibility > 0.35 && toothH > 5.0) {
        const frenAlpha = (gumStyle === 'plump' ? 0.22 : 0.15) * gumFade;
        const frenH = toothH * 0.62;
        sCtx.strokeStyle = `rgba(255, 224, 228, ${frenAlpha.toFixed(3)})`;
        sCtx.lineWidth = Math.max(0.75, toothH * 0.085);
        sCtx.lineCap = 'round';
        sCtx.beginPath();
        sCtx.moveTo(0, -frenH - toothH * 0.12);
        sCtx.lineTo(0, -toothH * 0.04);
        sCtx.stroke();
      }
      const vestShadow = sCtx.createLinearGradient(0, -toothH * 1.1 - 8, 0, -toothH * 0.18);
      vestShadow.addColorStop(0, `rgba(28, 4, 8, ${0.42 * gumFade})`);
      vestShadow.addColorStop(1, 'rgba(28, 4, 8, 0)');
      sCtx.fillStyle = vestShadow;
      sCtx.fillRect(minOuterX - 6, -toothH * 1.2 - 12, maxOuterX - minOuterX + 12, toothH * 1.15);
      sCtx.restore();

      // Subtle scalloped free gingival margin contact shadow grounding crowns into gums
      sCtx.strokeStyle = `rgba(38, 6, 12, ${(0.34 * gumFade).toFixed(3)})`;
      sCtx.lineWidth = Math.max(0.65, toothH * 0.08);
      sCtx.lineJoin = 'round';
      sCtx.beginPath();
      sCtx.moveTo(_gumLeftX[0] - 1, _gumLeftY[0] + gumDropOffset * 0.75);
      for (let i = 0; i < gumLim; i++) {
        if (_gumEnabled[i]) {
          sCtx.quadraticCurveTo(
            _gumMidX[i],
            _gumMidY[i] + gumDropOffset * 0.45,
            _gumRightX[i],
            _gumRightY[i] + gumDropOffset * 0.75
          );
        } else {
          sCtx.moveTo(_gumRightX[i], _gumRightY[i] + gumDropOffset * 0.75);
        }
        if (i < gumLim - 1 && (_gumEnabled[i] || _gumEnabled[i + 1])) {
          const papMidX = 0.5 * (_gumRightX[i] + _gumLeftX[i + 1]);
          const papY = 0.5 * (_gumPapApexY[i] + _gumPapApexY[i + 1]) + gumDropOffset * 0.35;
          const papHalfSpan = Math.max(0.25, (_gumLeftX[i + 1] - _gumRightX[i]) * 0.34);
          sCtx.quadraticCurveTo(
            papMidX - papHalfSpan * 0.55,
            papY + 0.3,
            papMidX,
            papY
          );
          sCtx.quadraticCurveTo(
            papMidX + papHalfSpan * 0.55,
            papY + 0.3,
            _gumLeftX[i + 1],
            _gumLeftY[i + 1] + gumDropOffset * 0.75
          );
        }
      }
      sCtx.stroke();
    } else if (gumStyle === 'dark-anime' || gumStyle === 'cartoon') {
      sCtx.strokeStyle = `rgba(${Math.round(gBot[0] * 0.45)}, ${Math.round(gBot[1] * 0.4)}, ${Math.round(gBot[2] * 0.45)}, 0.72)`;
      sCtx.lineWidth = gumStyle === 'cartoon' ? 1.1 : 0.85;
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

      const p0 = projectUpperPt(phi0);
      const p1 = projectUpperPt(phi1);
      const pMid = projectUpperPt(phiMid);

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
      const localH0 = Math.max(2.6, toothH * p0.persp * (1 - p0.zNorm * 0.16) * heightMult);
      const localH1 = Math.max(2.6, toothH * p1.persp * (1 - p1.zNorm * 0.16) * heightMult);
      const shiftY = spec ? spec.offsetY * toothH : 0;
      const gapFrac = rawW > 0.01 ? (gap * 0.5) / rawW : 0;
      const dGumY = p1.gumY - p0.gumY;
      const topYL = p0.gumY + dGumY * gapFrac + Math.min(0, shiftY);
      const topYR = p1.gumY - dGumY * gapFrac + Math.min(0, shiftY);
      const botYL = topYL + (localH0 + (localH1 - localH0) * gapFrac) + Math.abs(shiftY);
      const botYR = topYR + (localH1 - (localH1 - localH0) * gapFrac) + Math.abs(shiftY);

      const shadePhi = hasYaw ? phiMid - yawRad * 0.65 : phiMid;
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
        enamelLum,
        pMid.persp,
        teethVisibility,
        openness,
        role,
        mouthStyle === 'lips'
      );

      if (i < teethCount - 1 && gap > 0.1) {
        const cavDark = pal.cavityTop;
        const embrasureTopY = Math.max(p1.gumY, i < 24 ? _gumPapApexY[i] : p1.gumY);
        const embrasureBotY = p1.gumY + Math.min(toothH * 1.05, localH1 * 0.94);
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
        if (gumStyle !== 'minimal') {
          sCtx.fillStyle = `rgb(${Math.round(gPap[0] * gumFade)}, ${Math.round(gPap[1] * gumFade)}, ${Math.round(gPap[2] * gumFade)})`;
          sCtx.beginPath();
          sCtx.moveTo(xR - 0.2, p1.gumY);
          sCtx.quadraticCurveTo(embMidX, embrasureTopY + 0.65, xR + gap + 0.2, p1.gumY);
          sCtx.closePath();
          sCtx.fill();
        }
      }
    }

    const corrW = archRx * 0.44;
    const cavEdge = pal.cavityTop;
    const corrTopY = -toothH * 1.1 - 8;
    const corrH = toothH * (maxUpperExtScale + 1.1) + 20;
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
      const overhangAlpha = 0.54 - Math.min(0.24, openness * 0.26);
      const overhangCenterBotY = toothH * (0.44 + (1 - Math.min(1, openness)) * 0.20);
      const overhangSideBotY = overhangCenterBotY + toothH * 0.34;
      const overhangTopY = -toothH * 1.15;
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
