// Tongue rendering (single interdependent draw routine).
// Split verbatim from mouth.ts (behaviour-preserving modularization).
import { DentalArchConfig, MouthStyle } from '../../../core/types';
import { getTongueShapeConfigFast, resolveOralPaletteFast } from '../../../core/dentalConfig';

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
  spread: number = 0
) {
  const tc = getTongueShapeConfigFast(dentalConfig);
  if (!tc.visible) return;
  if (openness < 0.05) return;
  const cavityH = bottomY - palateY;
  if (cavityH < 3.0) return;

  // Preserve tongue legibility inside rounded vowels ("OO/OH") + staged initial cavity depth reveal:
  // at openness 0.05..0.18, expose deep oral cavity darkness first before tongue emerges along its slope.
  const roundOcc = 1 - Math.min(0.22, roundness * 0.24);
  const visRaw = Math.min(1, (openness - 0.05) / 0.09) * roundOcc;
  if (visRaw < 0.04) return;

  const smooth01 = (edge0: number, edge1: number, x: number) => {
    const span = edge1 - edge0;
    if (Math.abs(span) < 1e-5) return x >= edge1 ? 1 : 0;
    const t = Math.max(0, Math.min(1, (x - edge0) / span));
    return t * t * (3 - 2 * t);
  };

  // Subtle slow organic tongue posture drift quantized at 4Hz so sustained vowels cache cleanly
  const qTimeSec = Math.floor(timeSec * 4) * 0.25;
  const openIntensity = smooth01(0.08, 0.5, openness);
  const rawNoiseX =
    Math.sin(qTimeSec * 2.15 + 0.7) * 0.65 +
    Math.cos(qTimeSec * 3.45 + 1.9) * 0.35;
  const rawNoiseY =
    Math.cos(qTimeSec * 1.95 + 1.4) * 0.6 +
    Math.sin(qTimeSec * 3.15 + 0.6) * 0.4;

  const driftScale = tc.microDrift;
  const maxDispX = Math.min(0.32, mouthSpan * 0.0035) * openIntensity * driftScale;
  const maxDispY = Math.min(0.45, cavityH * 0.012) * openIntensity * driftScale;

  const yawRad = (Math.max(-90, Math.min(90, yawDeg)) * Math.PI) / 180;
  const sinYaw = Math.sin(yawRad);
  const absSinYaw = Math.abs(sinYaw);
  const yawShiftX = Math.abs(yawDeg) >= 1 ? sinYaw * mouthSpan * 0.065 : 0;
  const pitchShiftY = Math.abs(pitchDeg) >= 1 ? Math.sin((pitchDeg * Math.PI) / 180) * cavityH * 0.045 : 0;

  const microDispX = rawNoiseX * maxDispX;
  const microDispY = rawNoiseY * maxDispY + pitchShiftY;

  const lift = Math.max(0, Math.min(1, tongueLift));
  // Signed tongueCurl (-1..+1): +1 = upward/retroflex toward throat/palate, -1 = downward/forward mandibular slope
  const signedCurl = Math.max(-1, Math.min(1, tongueCurl));
  const curlUp = Math.max(0, signedCurl);
  const curlDown = Math.max(0, -signedCurl);
  const blade = Math.max(0, Math.min(1, tongueBlade));
  const prot = Math.max(0, Math.min(1, tongueProtrusion));

  // Actual vertical clearance between upper and lower incisors:
  // Only retract intra-oral tongue lift/curl when incisors physically overlap/close tight,
  // preserving crisp alveolar (d/t/n/l) and retroflex (zh/ch/sh/r) posture at natural Chinese openings,
  // while keeping interdental protrusion strictly gated behind wider clearance.
  const interDentalGapPx = lowerTeethCrownY - teethEdgeY;
  const closedTeethFactor = mouthStyle === 'lips' ? smooth01(1.3, -1.4, interDentalGapPx) : 0;
  const closedProtFactor = mouthStyle === 'lips' ? smooth01(2.2, 0.25, interDentalGapPx) : 0;

  // Responsive reach curves with balanced intra-oral clearance
  const rawUp = Math.max(lift, curlUp * 0.94);
  const lengthReachBoost = 0.85 + 0.15 * tc.lengthScale;
  const upReach = Math.min(1, smooth01(0.14, 0.84, rawUp) * (1 - closedTeethFactor * 0.48) * lengthReachBoost);
  const curlDrive = smooth01(0.18, 0.84, curlUp) * (1 - closedTeethFactor * 0.48);
  const bladeDominance = Math.max(0, blade - rawUp * 0.48) * (1 - prot);
  const bladeReach = smooth01(0.14, 0.86, bladeDominance) * (1 - closedTeethFactor * 0.32);
  const effProt = prot * (1 - closedProtFactor);

  // Staged initial depth emergence: initial jaw opening reveals dark cavity depth first, then tongue emerges smoothly
  const depthEmergence = smooth01(0.08, 0.26, openness);
  const consonantEmergence = Math.max(smooth01(0.28, 0.72, upReach), smooth01(0.20, 0.65, effProt));
  const depthRevealScale = Math.max(depthEmergence, consonantEmergence * 0.88);
  const vis = visRaw * (0.28 + 0.72 * depthRevealScale);
  if (vis < 0.03) return;
  const depthAmbientScale = 0.56 + 0.44 * depthRevealScale;

  const pal = resolveOralPaletteFast(dentalConfig);
  const tongueStyle = pal.tongueStyle;
  const styleWidthMul = tc.widthScale;

  // Jaw-coupled spatial slope (tongueArch) & U-shaped lateral valley convergence
  const archSlopeGain = tc.archSlopeGain ?? 1.0;
  const thicknessGain = tc.thicknessGain ?? 1.0;
  const oTongueFlatten = Math.min(
    1,
    smooth01(0.20, 0.78, roundness) *
      (1 - smooth01(0.24, 0.55, upReach)) *
      (1 - smooth01(0.32, 0.68, bladeReach)) *
      (1 - smooth01(0.18, 0.45, effProt)) *
      tc.flattenInRound
  );
  const jawAutoArch = 0.52 * smooth01(0.20, 0.88, openness) * archSlopeGain;
  const finalArch = Math.max(
    0,
    Math.min(
      1,
      Math.max(bladeReach * 0.82, jawAutoArch * (1 - oTongueFlatten * 0.48)) +
        (1 - oTongueFlatten) * jawAutoArch * 0.20
    )
  );
  const uGroovePinch = Math.min(
    0.22,
    (0.13 * finalArch + 0.05 * openness) * (1 - curlDrive * 0.45) * (1 - oTongueFlatten * 0.28)
  );
  const thicknessWeight = Math.max(
    0.08,
    Math.min(
      1.0,
      (0.10 + 0.46 * openness + 0.35 * Math.max(curlDrive, upReach * 0.65) + 0.22 * finalArch) *
        thicknessGain
    )
  );

  // Keep entire tongue strictly inside inner dental arch so dark buccal corridors remain visible
  const innerArchLimit = mouthSpan * 0.445 * (1 - absSinYaw * 0.22);
  // Wide-open vowels: the tongue relaxes flat and spreads laterally to fill the
  // lower mouth (broad dorsum) instead of staying a narrow column. Tip-raised
  // consonants (l/t/d/n/r) keep the narrower, more muscular shape.
  const openWide = smooth01(0.55, 1.0, openness);
  // Lip-corner / tongue linkage: wide spread vowels (e.g. ee/eh) broaden the
  // flat tongue slightly, while rounded/puckered corners gather it in. Gated
  // by openness so it never changes the resting/closing mouth.
  const speechCorners = smooth01(0.12, 0.6, openness);
  const cornerSpreadWide = speechCorners * Math.max(0, Math.min(1, spread));
  const cornerSpreadNarrow = speechCorners * Math.max(0, Math.min(1, -spread));
  const openSpread =
    1 +
    0.36 * openWide * (1 - Math.min(1, upReach * 0.6 + curlDrive * 0.4 + effProt * 0.5)) +
    0.10 * cornerSpreadWide * (1 - Math.min(1, upReach * 0.6 + curlDrive * 0.4 + effProt * 0.5)) -
    0.07 * cornerSpreadNarrow * (1 - Math.min(1, effProt * 0.6));
  const baseWidth =
    (mouthStyle === 'beak'
      ? mouthSpan * 0.38
      : mouthStyle === 'bunny'
        ? mouthSpan * 0.40
        : mouthStyle === 'cat'
          ? mouthSpan * 0.44
          : mouthStyle === 'muzzle'
            ? mouthSpan * 0.47
            : mouthSpan * 0.45) *
    (1 - absSinYaw * 0.24) *
    styleWidthMul *
    openSpread;

  const effectiveLift = Math.max(upReach, bladeReach * 0.55);
  const retractNarrow = 1 - closedTeethFactor * 0.14;
  // Muscular hydrostat volume conservation + U-valley lateral border convergence when jaw opens wide
  const hydrostatFactor =
    (1.0 -
      effProt * 0.14 -
      upReach * 0.08 -
      curlDrive * 0.06 +
      bladeReach * 0.05) *
    (1 - uGroovePinch * 0.65);
  const rawTongueW = Math.max(
    baseWidth * 0.62,
    baseWidth * hydrostatFactor * retractNarrow
  );
  const tongueW =
    mouthStyle === 'lips'
      ? Math.min(innerArchLimit * 1.98, rawTongueW)
      : rawTongueW;

  // Hard dental anti-clipping envelope: tongue tip and dorsum must stay inside upper & lower teeth limits
  const hasUpperArch =
    mouthStyle !== 'beak' && (dentalConfig ? dentalConfig.upperShow : mouthStyle !== 'chibi');
  const hasLowerArch =
    mouthStyle !== 'beak' && (dentalConfig ? dentalConfig.lowerShow : mouthStyle !== 'bunny');
  const safePalateY = palateY + (mouthStyle === 'beak' ? 0.9 : 0.45);
  const dentalSafeTopY = hasUpperArch
    ? Math.max(safePalateY, teethEdgeY - (upReach > 0.42 ? 0.85 : 0.15))
    : safePalateY;
  const dentalSafeBotY = hasLowerArch
    ? Math.min(bottomY - 0.6, lowerTeethCrownY + (effProt > 0.18 ? 1.6 : 1.0))
    : bottomY - 0.6;
  const safeClampTopY = effProt > 0.18 ? safePalateY : dentalSafeTopY;
  const safeClampBotY = Math.max(safeClampTopY + 1.5, dentalSafeBotY);

  const cavSpanSafe = Math.max(3.0, safeClampBotY - safeClampTopY);
  const restHeightBias = Math.max(-0.65, Math.min(0.65, tc.restHeight));
  // Neutral resting baseline inside oral chamber (~68% down from upper safe bound toward mandibular floor),
  // raised upward linearly by positive "舌位" or dropped smoothly downward by negative "舌位".
  const tongueHeightNorm01 = Math.max(
    0.04,
    Math.min(0.96, 0.68 + 0.14 * openWide * (1 - upReach) - restHeightBias * 0.72)
  );
  const neutralTongueLevelY = safeClampTopY + cavSpanSafe * tongueHeightNorm01;
  const upperPalateTargetY = Math.max(
    safeClampTopY,
    Math.min(safeClampBotY - 1.6, safeClampTopY + Math.max(0.4, cavSpanSafe * 0.12))
  );
  const lowerFloorRestY = Math.max(
    upperPalateTargetY + 1.4,
    Math.min(safeClampBotY - 0.4, neutralTongueLevelY + closedTeethFactor * 0.8)
  );
  const biteMidY = Math.max(
    safePalateY + 0.8,
    Math.min(bottomY - 1.0, safePalateY + (bottomY - safePalateY) * 0.46)
  );

  const floorEdgeY = Math.min(bottomY + 2.0, safeClampBotY + 2.4);
  const restShiftPx = -restHeightBias * cavSpanSafe * 0.42;

  // 1) 舌尖 (Tip): independent "舌位" height + phoneme reach + gravity/negative-curl slope toward lower incisors
  const tipLiftY = lowerFloorRestY + (upperPalateTargetY - lowerFloorRestY) * upReach;
  const gravityTipDrop =
    (smooth01(0.42, 0.92, openness) * 0.24 * (1 - upReach) + curlDown * 0.46) *
    Math.min(cavSpanSafe * 0.24, 4.8);
  const rawTipApexY =
    effProt > 0.18
      ? tipLiftY + (biteMidY - tipLiftY) * effProt
      : bladeReach > 0.18 && upReach < 0.42
        ? lowerFloorRestY + gravityTipDrop * 0.35
        : tipLiftY + gravityTipDrop * (1 - upReach * 0.85);
  const unshiftedTipY = Math.max(
    safeClampTopY,
    Math.min(safeClampBotY, rawTipApexY)
  );
  const tipApexY = Math.min(
    safeClampBotY,
    Math.max(safeClampTopY, unshiftedTipY + microDispY * 0.75)
  );

  const tipMidX = microDispX * 0.65 + yawShiftX;
  const bodyMidX = microDispX * 0.4 + yawShiftX * 0.72;

  // 2) 舌根 (Root Pivot): anchored deep at posterior pharyngeal floor; damped jaw coupling lifts root relative to floor
  const rootVisSpan = Math.min(
    cavityH * 0.76,
    Math.max(
      3.6,
      cavityH *
        (0.36 +
          finalArch * 0.20 +
          bladeReach * 0.10 +
          (1 - upReach) * 0.06 * (1 - oTongueFlatten * 0.75)) *
        tc.lengthScale
    )
  );
  const oRootDropOffset = oTongueFlatten * Math.min(4.2, cavityH * 0.14);
  const jawRootArchLift = finalArch * Math.min(cavSpanSafe * 0.22, 5.2) * (1 - upReach * 0.5);
  const baseRootTopY = Math.max(
    safeClampTopY + Math.min(cavSpanSafe * 0.16, 4.2),
    Math.min(
      safeClampBotY - 1.8,
      lowerFloorRestY - rootVisSpan - jawRootArchLift + oRootDropOffset + restShiftPx * 0.35
    )
  );
  const rootTopY = Math.max(
    safeClampTopY + Math.min(cavSpanSafe * 0.16, 4.2),
    Math.min(safeClampBotY - 1.8, baseRootTopY + microDispY * 0.2)
  );

  // 3) 舌背/舌身 (Dorsum Spatial Slope): arches UP and FORWARD from deep root pivot when jaw opens wide
  const dorsalArchY = Math.max(
    upperPalateTargetY + 0.5,
    safeClampTopY + Math.max(0.9, cavSpanSafe * 0.14)
  );
  const slopeArchTargetY = Math.max(
    dorsalArchY + 0.5,
    Math.min(
      safeClampBotY - 1.2,
      lowerFloorRestY - Math.max(1.2, cavSpanSafe * (0.16 + finalArch * 0.28))
    )
  );
  const restArchCrestY = Math.max(
    dorsalArchY + 0.4,
    Math.min(
      safeClampBotY - 1.0,
      slopeArchTargetY + closedTeethFactor * 0.9
    )
  );

  let bodyCrestY: number;
  if (bladeReach > 0.18 && upReach < 0.72) {
    bodyCrestY = restArchCrestY + (dorsalArchY - restArchCrestY) * bladeReach;
  } else if (upReach > 0.38) {
    bodyCrestY = tipApexY + (rootTopY - tipApexY) * (0.4 - curlDrive * 0.08);
  } else {
    const flatOCrestTarget = Math.min(
      safeClampBotY - 0.8,
      Math.max(restArchCrestY, lowerFloorRestY + Math.max(0.4, cavSpanSafe * 0.05))
    );
    bodyCrestY = Math.min(
      tipApexY - Math.max(0.45, finalArch * cavSpanSafe * 0.14),
      restArchCrestY + (flatOCrestTarget - restArchCrestY) * oTongueFlatten
    );
  }
  bodyCrestY = Math.max(safeClampTopY + 0.4, Math.min(safeClampBotY - 0.9, bodyCrestY + microDispY * 0.5));

  // Sublingual underside lift when anterior tip elevates or curls upward toward upper alveolar ridge
  const tipAirDrive = Math.max(
    upReach * (1 - bladeReach * 0.7) * (1 - effProt * 0.55),
    curlDrive * 0.95
  );
  const subArchFactor = Math.max(0, (tipAirDrive - 0.30) / 0.70);
  const subArchLift = subArchFactor * Math.min(10.5, cavityH * 0.34);
  const underCenterY = Math.max(tipApexY + 2.2, Math.min(floorEdgeY, safeClampBotY + 1.2) - subArchLift);

  ctx.save();

  const isTipRaised = upReach > 0.34 || curlDrive > 0.24;

  // Hard anatomical containment clip strictly bounded by upper/lower dental safe zone (except TH interdental)
  const clipRoofY = effProt > 0.18 ? Math.min(palateY, teethEdgeY - 0.5) : Math.max(palateY - 0.2, safeClampTopY - 0.8);
  const clipFloorY = Math.min(floorEdgeY + 0.8, safeClampBotY + (isTipRaised ? 2.4 : 1.8));
  ctx.beginPath();
  ctx.rect(-mouthSpan * 0.62, clipRoofY, mouthSpan * 1.24, Math.max(2, clipFloorY - clipRoofY));
  ctx.clip();

  // Mucosal palette calibrated to portrait luminance, custom color palette & recessed depth
  const retractShade = (1 - closedTeethFactor * 0.28) * depthAmbientScale;
  const oRootRetractShade = retractShade * (1 - oTongueFlatten * 0.12);
  const tipGain = (0.96 + Math.max(upReach, curlDrive * 0.8, bladeReach * 0.45, effProt * 0.85) * 0.12) * retractShade;
  const muzzleBoost =
    (mouthStyle === 'muzzle' || mouthStyle === 'cat') && !pal.isCustomTongueColor ? 1.04 : 1.0;
  const tTipRgb = pal.tongueTip;
  const tBodyRgb = pal.tongueBody;
  const tRootRgb = pal.tongueRoot;
  const tSulcusRgb = pal.tongueSulcus;
  const tHighRgb = pal.tongueHighlight;

  const rTip = Math.min(248, Math.round(tTipRgb[0] * muzzleBoost * lumScale * tipGain));
  const gTip = Math.min(238, Math.round(tTipRgb[1] * muzzleBoost * lumScale * tipGain));
  const bTip = Math.min(240, Math.round(tTipRgb[2] * muzzleBoost * lumScale * tipGain));

  const rBody = Math.min(240, Math.round(tBodyRgb[0] * lumScale * retractShade));
  const gBody = Math.min(230, Math.round(tBodyRgb[1] * lumScale * retractShade));
  const bBody = Math.min(234, Math.round(tBodyRgb[2] * lumScale * retractShade));

  const rRoot = Math.min(210, Math.round(tRootRgb[0] * lumScale * oRootRetractShade));
  const gRoot = Math.min(198, Math.round(tRootRgb[1] * lumScale * oRootRetractShade));
  const bRoot = Math.min(204, Math.round(tRootRgb[2] * lumScale * oRootRetractShade));

  // -------------------------------------------------------------------------
  // PART 1: 舌根 (Posterior Tongue Root & Pharyngeal Base behind Sulcus Terminalis)
  // -------------------------------------------------------------------------
  const rootW = tongueW * (mouthStyle === 'beak' ? 0.94 : 1.05) * (1 - oTongueFlatten * 0.10);
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(-rootW * 0.5, floorEdgeY);
  ctx.bezierCurveTo(
    -rootW * 0.47,
    rootTopY + cavityH * 0.08,
    -rootW * 0.28 + bodyMidX * 0.5,
    rootTopY,
    bodyMidX * 0.45,
    rootTopY
  );
  ctx.bezierCurveTo(
    rootW * 0.28 + bodyMidX * 0.5,
    rootTopY,
    rootW * 0.47,
    rootTopY + cavityH * 0.08,
    rootW * 0.5,
    floorEdgeY
  );
  ctx.closePath();

  const rootGrad = ctx.createLinearGradient(0, rootTopY, 0, floorEdgeY);
  rootGrad.addColorStop(0, `rgba(${rRoot}, ${gRoot}, ${bRoot}, ${0.96 * vis})`);
  rootGrad.addColorStop(
    0.52,
    `rgba(${Math.round(rRoot * 0.68)}, ${Math.round(gRoot * 0.60)}, ${Math.round(bRoot * 0.64)}, ${0.98 * vis})`
  );
  rootGrad.addColorStop(1, `rgba(38, 9, 14, ${0.98 * vis})`);
  ctx.fillStyle = rootGrad;
  ctx.fill();

  ctx.clip();
  const rootTopShadow = ctx.createLinearGradient(0, palateY, 0, rootTopY + Math.max(4.5, cavityH * 0.22));
  rootTopShadow.addColorStop(0, `rgba(12, 2, 5, ${0.68 * vis})`);
  rootTopShadow.addColorStop(1, 'rgba(12, 2, 5, 0)');
  ctx.fillStyle = rootTopShadow;
  ctx.fillRect(-rootW * 0.56, palateY, rootW * 1.12, rootTopY - palateY + cavityH * 0.26);

  // V-shaped Sulcus Terminalis (人字界沟) + circumvallate shadow cues when mouth opens deep on A/O
  if (cavityH > 7.5 && mouthStyle !== 'beak' && tongueStyle !== 'anime-flat') {
    const vCenterY = rootTopY + Math.max(3.6, cavityH * 0.13);
    ctx.strokeStyle = `rgba(48, 12, 18, ${0.38 * vis})`;
    ctx.lineWidth = Math.max(0.95, mouthSpan * 0.013);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-rootW * 0.30 + bodyMidX * 0.3, rootTopY + Math.max(1.5, cavityH * 0.045));
    ctx.quadraticCurveTo(bodyMidX * 0.45, vCenterY, rootW * 0.30 + bodyMidX * 0.3, rootTopY + Math.max(1.5, cavityH * 0.045));
    ctx.stroke();
  }
  ctx.restore();

  // -------------------------------------------------------------------------
  // PART 1.5: 舌下口底与舌腹 (Sublingual Oral Floor, Deep Lingual Veins, Plica Fimbriata & Frenulum)
  // Exposed naturally whenever tip elevates (d/t/n/l) or curls backward (zh/ch/sh/r)
  // -------------------------------------------------------------------------
  if ((upReach > 0.26 || curlDrive > 0.18) && cavityH > 4.8 && bladeReach < 0.50) {
    const subStrength = Math.max(upReach, curlDrive * 0.96);
    const subVis = Math.min(1, (subStrength - 0.18) / 0.54) * vis;
    const subFloorY = bottomY - Math.max(0.8, cavityH * 0.075);
    const subRx = Math.max(1.8, tongueW * (0.43 - curlDrive * 0.04));
    const subRy = Math.max(1.8, cavityH * (0.16 + curlDrive * 0.08));

    // Recessed sublingual mucosal pocket beneath elevated ventral tongue
    const subGrad = ctx.createRadialGradient(
      tipMidX * 0.4,
      subFloorY,
      Math.max(0.6, subRx * 0.14),
      tipMidX * 0.4,
      subFloorY,
      Math.max(2.0, subRx * 1.08)
    );
    subGrad.addColorStop(
      0,
      `rgba(${Math.round(rRoot * 0.68)}, ${Math.round(gRoot * 0.46)}, ${Math.round(bRoot * 0.52)}, ${0.78 * subVis})`
    );
    subGrad.addColorStop(0.62, `rgba(42, 9, 15, ${0.68 * subVis})`);
    subGrad.addColorStop(1, `rgba(14, 2, 5, ${0.74 * subVis})`);
    ctx.fillStyle = subGrad;
    ctx.beginPath();
    ctx.ellipse(tipMidX * 0.4, subFloorY, subRx, subRy, 0, 0, Math.PI * 2);
    ctx.fill();

    // Lingual frenulum (舌系带) & sublingual caruncles (舌下肉阜)
    if (mouthStyle !== 'beak' && tongueStyle !== 'anime-flat' && subVis > 0.16) {
      const frenTopY = Math.max(tipApexY + 1.8, underCenterY - subRy * 0.52);
      const frenBotY = Math.min(bottomY - 0.3, subFloorY + subRy * 0.22);
      if (frenBotY - frenTopY > 1.0) {
        // Soft flanking floor recess shadows around the taut frenulum cord
        ctx.strokeStyle = `rgba(32, 6, 12, ${0.38 * subVis})`;
        ctx.lineWidth = Math.max(1.6, mouthSpan * 0.022);
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(tipMidX * 0.62, frenTopY);
        ctx.quadraticCurveTo(tipMidX * 0.44, (frenTopY + frenBotY) * 0.52, tipMidX * 0.34, frenBotY);
        ctx.stroke();

        // Taut translucent pink frenulum membrane + highlight ridge
        ctx.strokeStyle = `rgba(${Math.min(242, Math.round(rBody * 0.96))}, ${Math.min(200, Math.round(gBody * 0.72))}, ${Math.min(208, Math.round(bBody * 0.76))}, ${0.64 * subVis})`;
        ctx.lineWidth = Math.max(0.85, mouthSpan * 0.011);
        ctx.beginPath();
        ctx.moveTo(tipMidX * 0.62, frenTopY);
        ctx.quadraticCurveTo(tipMidX * 0.44, (frenTopY + frenBotY) * 0.52, tipMidX * 0.34, frenBotY);
        ctx.stroke();

        // Sublingual caruncle moisture glints near frenulum base
        if (cavityH > 7.0) {
          ctx.fillStyle = `rgba(${tHighRgb[0]}, ${tHighRgb[1]}, ${tHighRgb[2]}, ${0.26 * subVis * tc.sheenIntensity})`;
          const carR = Math.max(0.55, mouthSpan * 0.008);
          ctx.beginPath();
          ctx.arc(tipMidX * 0.34 - carR * 1.6, frenBotY - carR * 0.6, carR, 0, Math.PI * 2);
          ctx.arc(tipMidX * 0.34 + carR * 1.6, frenBotY - carR * 0.6, carR, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }
  }

  // -------------------------------------------------------------------------
  // PART 2 & 3: 统一肌性舌背与舌尖 (Continuous Muscular Dorsum + Articulated Anterior Tip)
  // Draws one continuous muscular organ (no harsh stacked oval seams) when relaxed/palatal,
  // or clearly distinguishes curled anterior rim + ventral sublingual underside when raised/curled.
  // -------------------------------------------------------------------------
  const bodyW = tongueW * (mouthStyle === 'beak' ? 0.88 : 0.96 + bladeReach * 0.05);
  const bodyBaseY =
    upReach > 0.38
      ? underCenterY
      : Math.min(floorEdgeY, Math.max(bodyCrestY + 3.0, bottomY + 1.4));
  const bodyTopY = Math.min(bodyCrestY, tipApexY + Math.max(1.5, cavityH * 0.12));

  const sharp = tc.tipSharpness;
  const effFork =
    tongueStyle === 'forked'
      ? Math.max(0.18, tc.forkDepth || 0.45)
      : tongueStyle === 'heart'
        ? Math.max(0.12, tc.forkDepth || 0.24)
        : tc.forkDepth;
  const tipWidth =
    tongueW *
    tc.tipWidthScale *
    Math.max(
      0.34,
      (tongueStyle === 'cute-round' || tongueStyle === 'heart'
        ? 0.68
        : tongueStyle === 'forked' || tongueStyle === 'pointed'
          ? 0.54
          : 0.62) *
        (1.08 - sharp * 0.34) -
        upReach * 0.08 -
        curlDrive * 0.08 -
        effProt * 0.06 +
        (1 - upReach) * 0.05
    );
  const tipDepth = Math.max(2.6, Math.min(cavityH * 0.42, mouthSpan * 0.13 * tc.lengthScale));
  const tipRearY =
    isTipRaised
      ? Math.min(bodyBaseY, tipApexY + tipDepth)
      : Math.max(bodyTopY + 1.0, tipApexY - tipDepth * 0.55);
  const tipShoulderFactor = 0.44 - sharp * 0.28;

  // Compute unified lateral silhouette bounds
  const uniHalfW = Math.max(bodyW * 0.48, tipWidth * 0.50);
  const dorsalVisibleTopY = isTipRaised ? Math.min(bodyTopY, tipApexY - sharp * 0.8) : bodyTopY;
  const dorsalVisibleBotY = isTipRaised
    ? Math.max(bodyBaseY, tipRearY)
    : Math.max(bodyBaseY, tipApexY + 1.2 + sharp * 0.9);

  // 3D Lateral & Ventral Thickness Skirt (tongueThickness) exposed beneath the forward-sloping anterior rim
  if (!isTipRaised && mouthStyle !== 'beak' && openness > 0.24 && cavityH > 4.8 && thicknessWeight > 0.14) {
    const skirtDropPx = Math.max(
      1.2,
      Math.min(cavityH * 0.16, mouthSpan * 0.044 * thicknessWeight)
    );
    const antWaistY = bodyTopY + Math.max(1.5, (dorsalVisibleBotY - bodyTopY) * 0.36);
    const antRimY = Math.min(safeClampBotY, Math.max(bodyTopY + 1.8, tipApexY + 0.6 + sharp * 0.9));
    const skirtApexY = Math.min(safeClampBotY + 0.8, Math.max(antRimY + 0.8, antRimY + skirtDropPx));
    const skirtSideW = Math.max(tipWidth * 0.50, uniHalfW * (0.90 - uGroovePinch * 0.35));
    const skirtSideY = Math.min(skirtApexY - 0.3, antWaistY + skirtDropPx * 0.45);
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(-skirtSideW + tipMidX * 0.4, antWaistY);
    ctx.bezierCurveTo(
      -skirtSideW * 0.78 + tipMidX * 0.5,
      skirtSideY,
      -tipWidth * 0.32 + tipMidX,
      skirtApexY,
      tipMidX,
      skirtApexY
    );
    ctx.bezierCurveTo(
      tipWidth * 0.32 + tipMidX,
      skirtApexY,
      skirtSideW * 0.78 + tipMidX * 0.5,
      skirtSideY,
      skirtSideW + tipMidX * 0.4,
      antWaistY
    );
    ctx.quadraticCurveTo(tipMidX * 0.5, antRimY - 1.0, -skirtSideW + tipMidX * 0.4, antWaistY);
    ctx.closePath();
    if (tongueStyle === 'anime-flat') {
      ctx.fillStyle = `rgba(${Math.round(rRoot * 0.76)}, ${Math.round(gRoot * 0.64)}, ${Math.round(bRoot * 0.70)}, ${0.96 * vis})`;
    } else {
      const skirtGrad = ctx.createLinearGradient(0, antRimY - 0.4, 0, skirtApexY + 0.4);
      skirtGrad.addColorStop(0, `rgba(${Math.round(rBody * 0.72)}, ${Math.round(gBody * 0.56)}, ${Math.round(bBody * 0.62)}, ${0.98 * vis})`);
      skirtGrad.addColorStop(1, `rgba(${Math.round(rRoot * 0.52)}, ${Math.round(gRoot * 0.40)}, ${Math.round(bRoot * 0.46)}, ${0.99 * vis})`);
      ctx.fillStyle = skirtGrad;
    }
    ctx.fill();
    ctx.restore();
  }

  // Unified Muscular Dorsum (posterior lateral shoulders sweeping organically to anterior apex)
  ctx.save();
  ctx.beginPath();
  if (mouthStyle === 'beak') {
    const beakApexY = isTipRaised ? Math.min(bodyTopY, tipApexY) : Math.max(bodyTopY, tipApexY);
    ctx.moveTo(-bodyW * 0.46, bodyBaseY);
    ctx.quadraticCurveTo(bodyMidX, beakApexY, bodyW * 0.46, bodyBaseY);
    ctx.quadraticCurveTo(bodyMidX * 0.5, underCenterY, -bodyW * 0.46, bodyBaseY);
  } else if (isTipRaised) {
    // Raised / Curled alveolar-retroflex dorsum arch behind upturned tip
    const bodyShoulderW = bodyW * (0.38 + bladeReach * 0.05 - curlDrive * 0.04);
    const bodyShoulderY = bodyTopY + cavityH * 0.04;
    ctx.moveTo(-bodyW * 0.48, bodyBaseY);
    ctx.bezierCurveTo(
      -bodyW * 0.46,
      bodyShoulderY,
      -bodyShoulderW + bodyMidX,
      bodyTopY,
      bodyMidX,
      bodyTopY
    );
    ctx.bezierCurveTo(
      bodyShoulderW + bodyMidX,
      bodyTopY,
      bodyW * 0.46,
      bodyShoulderY,
      bodyW * 0.48,
      bodyBaseY
    );
    ctx.quadraticCurveTo(bodyMidX * 0.5, underCenterY, -bodyW * 0.48, bodyBaseY);
  } else {
    // Unified organic dorsum -> lateral U-pinched margins -> forward-sloping tip (zero flat slab look!)
    const shoulderW = bodyW * (0.43 + bladeReach * 0.04 - sharp * 0.06 - uGroovePinch * 0.30);
    const shoulderY = bodyTopY + cavityH * (0.045 + (1 - effectiveLift) * 0.03) * (1 - oTongueFlatten * 0.42);
    const marginY = bodyTopY + Math.max(1.5, (dorsalVisibleBotY - bodyTopY) * 0.34);
    const waistW = uniHalfW * (0.94 - sharp * 0.16 - uGroovePinch * 0.42);
    ctx.moveTo(-bodyW * 0.48, bodyBaseY);
    ctx.bezierCurveTo(
      -bodyW * 0.46,
      shoulderY,
      -shoulderW + bodyMidX,
      bodyTopY,
      bodyMidX,
      bodyTopY
    );
    ctx.bezierCurveTo(
      shoulderW + bodyMidX,
      bodyTopY,
      bodyW * 0.46,
      shoulderY,
      bodyW * 0.48,
      bodyBaseY
    );
    // Smooth continuous sweep from right lateral margin down into anterior tip / cleft or rounded apex
    if (effFork > 0.04) {
      const forkSpan = Math.max(1.2, dorsalVisibleBotY - marginY);
      const forkCleftY = tipApexY - Math.max(0.8, forkSpan * Math.min(0.62, 0.16 + effFork * 0.44));
      const prongX = tipWidth * (0.26 - sharp * 0.06);
      ctx.quadraticCurveTo(tipWidth * 0.45 + tipMidX, tipApexY + 0.5, tipMidX + prongX, tipApexY + 1.0);
      ctx.quadraticCurveTo(tipMidX + prongX * 0.35, forkCleftY, tipMidX, forkCleftY);
      ctx.quadraticCurveTo(tipMidX - prongX * 0.35, forkCleftY, tipMidX - prongX, tipApexY + 1.0);
      ctx.quadraticCurveTo(-tipWidth * 0.45 + tipMidX, tipApexY + 0.5, -bodyW * 0.48, bodyBaseY);
    } else {
      const apexY = Math.min(safeClampBotY, Math.max(bodyTopY + 1.8, tipApexY + 0.6 + sharp * 0.9));
      ctx.bezierCurveTo(
        waistW + tipMidX * 0.5,
        Math.max(marginY, apexY - (apexY - marginY) * (0.18 + sharp * 0.22)),
        tipWidth * tipShoulderFactor + tipMidX,
        apexY,
        tipMidX,
        apexY
      );
      ctx.bezierCurveTo(
        -tipWidth * tipShoulderFactor + tipMidX,
        apexY,
        -waistW + tipMidX * 0.5,
        Math.max(marginY, apexY - (apexY - marginY) * (0.18 + sharp * 0.22)),
        -bodyW * 0.48,
        bodyBaseY
      );
    }
  }
  ctx.closePath();

  if (tongueStyle === 'anime-flat') {
    ctx.fillStyle = `rgba(${rBody}, ${gBody}, ${bBody}, ${0.98 * vis})`;
  } else {
    const bodyGrad = ctx.createLinearGradient(0, dorsalVisibleTopY, 0, dorsalVisibleBotY);
    if (isTipRaised) {
      bodyGrad.addColorStop(0, `rgba(${rBody}, ${gBody}, ${bBody}, ${0.98 * vis})`);
      bodyGrad.addColorStop(
        0.58,
        `rgba(${Math.round(rBody * 0.84)}, ${Math.round(gBody * 0.75)}, ${Math.round(bBody * 0.78)}, ${0.99 * vis})`
      );
      bodyGrad.addColorStop(
        1,
        `rgba(${Math.round(rRoot * 0.78)}, ${Math.round(gRoot * 0.70)}, ${Math.round(bRoot * 0.74)}, ${0.99 * vis})`
      );
    } else {
      // Natural depth-to-anterior shading along the spatial slope: deeper root transitioning to sunlit dorsum crest & pink tip
      bodyGrad.addColorStop(
        0,
        `rgba(${Math.round(rRoot * 0.82)}, ${Math.round(gRoot * 0.74)}, ${Math.round(bRoot * 0.78)}, ${0.99 * vis})`
      );
      bodyGrad.addColorStop(0.42, `rgba(${rBody}, ${gBody}, ${bBody}, ${0.99 * vis})`);
      bodyGrad.addColorStop(1, `rgba(${rTip}, ${gTip}, ${bTip}, ${0.99 * vis})`);
    }
    ctx.fillStyle = bodyGrad;
  }
  ctx.fill();

  ctx.save();
  ctx.clip();

  const yawInteriorShift = Math.abs(yawDeg) >= 1 ? sinYaw * bodyW * 0.14 : 0;

  if (tongueStyle !== 'anime-flat') {
    // 3D lateral lingual-margin occlusion defining soft rounded muscle borders inside buccal dark vault
    const sideShadow = ctx.createRadialGradient(
      bodyMidX * 0.5 + yawInteriorShift * 0.55,
      (dorsalVisibleTopY + dorsalVisibleBotY) * 0.48,
      Math.max(1, bodyW * 0.16),
      bodyMidX * 0.5,
      (dorsalVisibleTopY + dorsalVisibleBotY) * 0.50,
      Math.max(2, uniHalfW * 1.06)
    );
    sideShadow.addColorStop(0, 'rgba(0, 0, 0, 0)');
    sideShadow.addColorStop(0.64, `rgba(42, 8, 13, ${0.19 * vis})`);
    sideShadow.addColorStop(1, `rgba(14, 2, 5, ${0.56 * vis})`);
    ctx.fillStyle = sideShadow;
    ctx.fillRect(-uniHalfW * 1.15, dorsalVisibleTopY - 4, uniHalfW * 2.3, dorsalVisibleBotY - dorsalVisibleTopY + 10);

    // Subtle translucent subsurface scattering warmth through anterior-lateral lingual mucosa
    if (!isTipRaised && openness > 0.16) {
      const sssCenterY = dorsalVisibleTopY + (dorsalVisibleBotY - dorsalVisibleTopY) * 0.72;
      const sssR = Math.max(2, uniHalfW * 0.78);
      const sssGrad = ctx.createRadialGradient(
        tipMidX * 0.7 + yawInteriorShift * 0.35,
        sssCenterY,
        Math.max(0.5, sssR * 0.08),
        tipMidX * 0.7,
        sssCenterY,
        sssR
      );
      const sssAlpha = Math.min(0.24, (0.14 + effProt * 0.08) * retractShade * vis);
      sssGrad.addColorStop(
        0,
        `rgba(${Math.min(255, rTip + 24)}, ${Math.min(212, Math.round(gTip * 0.94 + 8))}, ${Math.min(206, Math.round(bTip * 0.84))}, ${sssAlpha.toFixed(3)})`
      );
      sssGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = sssGrad;
      ctx.fillRect(-uniHalfW * 1.1, dorsalVisibleTopY, uniHalfW * 2.2, dorsalVisibleBotY - dorsalVisibleTopY + 4);
    }

    // Dynamic U-shaped longitudinal trough / dorsolateral muscle bolster shading across spatial slope
    const troughCenterX = bodyMidX + yawInteriorShift * 0.48;
    const troughFactor = Math.max(
      oTongueFlatten * 0.90,
      finalArch * 0.86,
      smooth01(0.36, 0.86, openness) * 0.76,
      bladeReach * 0.42
    );
    if (troughFactor > 0.10 && upReach < 0.42) {
      const troughGrad = ctx.createLinearGradient(-bodyW * 0.34 + troughCenterX, 0, bodyW * 0.34 + troughCenterX, 0);
      troughGrad.addColorStop(0, 'rgba(0, 0, 0, 0)');
      troughGrad.addColorStop(0.26, `rgba(${tHighRgb[0]}, ${tHighRgb[1]}, ${tHighRgb[2]}, ${0.09 * troughFactor * tc.sheenIntensity * vis})`);
      troughGrad.addColorStop(0.5, `rgba(${tSulcusRgb[0]}, ${tSulcusRgb[1]}, ${tSulcusRgb[2]}, ${0.28 * troughFactor * Math.max(0.45, tc.sulcusDepth) * vis})`);
      troughGrad.addColorStop(0.74, `rgba(${tHighRgb[0]}, ${tHighRgb[1]}, ${tHighRgb[2]}, ${0.08 * troughFactor * tc.sheenIntensity * vis})`);
      troughGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = troughGrad;
      ctx.fillRect(-bodyW * 0.36 + troughCenterX, dorsalVisibleTopY, bodyW * 0.72, dorsalVisibleBotY - dorsalVisibleTopY + 2);
    }

    // Organic zero-allocation velvety filiform & scattered fungiform mucosal micro-texture across anterior 2/3 dorsum
    if (
      (tongueStyle === 'anatomical' || tongueStyle === 'cute-round') &&
      !isTipRaised &&
      cavityH > 6.8 &&
      openness > 0.16
    ) {
      const pSpanY = Math.max(2.0, dorsalVisibleBotY - bodyTopY - 2.0);
      const pStartY = bodyTopY + pSpanY * 0.18;
      const baseDotR = Math.max(0.32, Math.min(0.82, mouthSpan * 0.0056));
      const papAlpha = (tongueStyle === 'anatomical' ? 0.13 : 0.085) * vis * retractShade;
      const sampleCount = tongueStyle === 'anatomical' ? 24 : 14;
      for (let i = 0; i < sampleCount; i++) {
        // Deterministic integer hash mix (zero heap allocations)
        const h1 = (((i + 1) * 2654435761) >>> 0) / 4294967296;
        const h2 = (((i * 7 + 3) * 2246822519) >>> 0) / 4294967296;
        const h3 = (((i * 13 + 11) * 3266489917) >>> 0) / 4294967296;
        // Concentrate lightly along lateral cushions & anterior 2/3, avoiding exact deep midline sulcus
        const rawU = h1 * 2 - 1;
        const sideSignU = rawU >= 0 ? 1 : -1;
        const uMag = 0.09 + Math.abs(rawU) * 0.66;
        const vFrac = Math.pow(h2, 0.85);
        const taperW = bodyW * (0.44 - vFrac * 0.11);
        const px = troughCenterX * (1 - vFrac * 0.35) + tipMidX * (vFrac * 0.35) + sideSignU * uMag * taperW;
        const py = pStartY + vFrac * pSpanY * 0.72;
        const dotR = baseDotR * (0.52 + 0.68 * h3);
        const isFungiform = h3 > 0.56;
        ctx.fillStyle = isFungiform
          ? `rgba(${Math.min(255, tHighRgb[0] + 8)}, ${Math.min(242, tHighRgb[1])}, ${Math.min(242, tHighRgb[2])}, ${(papAlpha * (0.55 + 0.45 * h3)).toFixed(3)})`
          : `rgba(${tSulcusRgb[0]}, ${tSulcusRgb[1]}, ${tSulcusRgb[2]}, ${(papAlpha * (0.55 + 0.55 * (1 - h3))).toFixed(3)})`;
        ctx.beginPath();
        ctx.ellipse(px, py, dotR, dotR * (0.72 + 0.35 * h1), (h1 - 0.5) * 0.6, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  // Curved upper-dental / palatal horseshoe ambient occlusion over upper dorsum & lateral buccal margins
  if (tongueStyle === 'anime-flat') {
    const palateShadowH = Math.max(2.4, Math.min(7.0, cavityH * 0.16));
    const palateOcclusion = ctx.createLinearGradient(0, dorsalVisibleTopY - 0.5, 0, dorsalVisibleTopY + palateShadowH);
    palateOcclusion.addColorStop(0, `rgba(14, 2, 5, ${(0.44 + closedTeethFactor * 0.22) * vis})`);
    palateOcclusion.addColorStop(1, 'rgba(14, 2, 5, 0)');
    ctx.fillStyle = palateOcclusion;
    ctx.fillRect(-uniHalfW * 1.15, dorsalVisibleTopY - 1, uniHalfW * 2.3, palateShadowH + 1);
  } else {
    const palateShadowH = Math.max(3.0, Math.min(9.5, cavityH * 0.29));
    const archTopY = dorsalVisibleTopY + palateShadowH * 0.28;
    const archDepth = palateShadowH * 0.85;
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(-uniHalfW * 1.18, dorsalVisibleTopY - 2);
    ctx.lineTo(uniHalfW * 1.18, dorsalVisibleTopY - 2);
    ctx.lineTo(uniHalfW * 1.18, archTopY + archDepth * 0.95);
    ctx.quadraticCurveTo(bodyMidX * 0.45, archTopY - archDepth * 0.15, -uniHalfW * 1.18, archTopY + archDepth * 0.95);
    ctx.closePath();
    const archGrad = ctx.createLinearGradient(0, dorsalVisibleTopY - 1, 0, dorsalVisibleTopY + palateShadowH + 1.5);
    archGrad.addColorStop(0, `rgba(12, 2, 4, ${(0.54 + closedTeethFactor * 0.22) * vis})`);
    archGrad.addColorStop(0.65, `rgba(16, 3, 6, ${(0.22 + closedTeethFactor * 0.12) * vis})`);
    archGrad.addColorStop(1, 'rgba(16, 3, 6, 0)');
    ctx.fillStyle = archGrad;
    ctx.fill();
    ctx.restore();
  }

  // Lower-incisor lingual contact ambient shadow when tongue rests behind lower dental arch
  if (mouthStyle === 'lips' && !isTipRaised && dorsalVisibleBotY > lowerTeethCrownY - 1.0) {
    const lingH = Math.max(2.0, Math.min(5.5, bottomY - lowerTeethCrownY + 2.5));
    const lingShadow = ctx.createLinearGradient(0, dorsalVisibleBotY - lingH, 0, dorsalVisibleBotY + 1.0);
    lingShadow.addColorStop(0, 'rgba(20, 4, 8, 0)');
    lingShadow.addColorStop(1, `rgba(22, 4, 8, ${0.38 * vis})`);
    ctx.fillStyle = lingShadow;
    ctx.fillRect(-uniHalfW * 1.12, dorsalVisibleBotY - lingH, uniHalfW * 2.24, lingH + 1.5);
  }

  // Median Lingual Sulcus (舌中沟) + Curvature-Tracking Dorsolateral Salivary Sheen & Specular Glints
  if (curlDrive < 0.45 && mouthStyle !== 'beak') {
    const sulcusAlpha =
      (tongueStyle === 'anime-flat' ? 0.20 : 0.32) * tc.sulcusDepth * (1 - curlDrive * 1.6) * vis;
    const sulcusStartX = bodyMidX + yawInteriorShift * 0.55;
    if (sulcusAlpha > 0.01) {
      const sTopY = bodyTopY + cavityH * 0.05;
      const sBotY = isTipRaised
        ? Math.min(bottomY - 0.8, bodyBaseY - 1.2)
        : Math.min(bottomY - 0.6, tipApexY - 1.7);
      if (sBotY > sTopY + 1.5) {
        const sulcusCtrlX = sulcusStartX * 0.68 + tipMidX * 0.32;
        const sulcusEndX = tipMidX * 0.78 + yawInteriorShift * 0.18;
        if (tongueStyle !== 'anime-flat') {
          // Soft concave trough ambient shadow beneath central sulcus
          ctx.strokeStyle = `rgba(${tSulcusRgb[0]}, ${tSulcusRgb[1]}, ${tSulcusRgb[2]}, ${(sulcusAlpha * 0.38).toFixed(3)})`;
          ctx.lineWidth = Math.max(1.8, mouthSpan * 0.036 * Math.min(1.4, 0.75 + tc.sulcusDepth * 0.25));
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(sulcusStartX, sTopY);
          ctx.quadraticCurveTo(sulcusCtrlX, (sTopY + sBotY) * 0.5, sulcusEndX, sBotY);
          ctx.stroke();
        }
        const sulcusGrad = ctx.createLinearGradient(0, sTopY, 0, sBotY);
        sulcusGrad.addColorStop(0, `rgba(${tSulcusRgb[0]}, ${tSulcusRgb[1]}, ${tSulcusRgb[2]}, ${Math.min(0.85, sulcusAlpha * 0.72)})`);
        sulcusGrad.addColorStop(0.45, `rgba(${tSulcusRgb[0]}, ${tSulcusRgb[1]}, ${tSulcusRgb[2]}, ${Math.min(0.88, sulcusAlpha)})`);
        sulcusGrad.addColorStop(1, `rgba(${tSulcusRgb[0]}, ${tSulcusRgb[1]}, ${tSulcusRgb[2]}, ${Math.min(0.85, sulcusAlpha * 0.16)})`);
        ctx.strokeStyle = sulcusGrad;
        ctx.lineWidth = Math.max(0.85, mouthSpan * 0.012 * Math.min(1.4, 0.75 + tc.sulcusDepth * 0.25));
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(sulcusStartX, sTopY);
        ctx.quadraticCurveTo(sulcusCtrlX, (sTopY + sBotY) * 0.5, sulcusEndX, sBotY);
        ctx.stroke();
      }
    }

    // Curvature-tracking bilateral wet salivary sheen ribbons along the dorsolateral muscle cushions
    const sheenAlpha =
      (tongueStyle === 'cute-round' ? 0.19 : tongueStyle === 'anime-flat' ? 0.15 : 0.11 + bladeReach * 0.06) *
      tc.sheenIntensity *
      retractShade *
      vis;
    if (sheenAlpha > 0.008) {
      const ribbonY0 = bodyTopY + Math.max(1.5, cavityH * 0.11);
      const ribbonY1 = isTipRaised
        ? Math.min(bodyBaseY - 1.0, ribbonY0 + Math.max(2.0, cavityH * 0.16))
        : Math.max(ribbonY0 + 1.8, tipApexY - Math.max(1.4, cavityH * 0.07));
      const rxOff = bodyW * (tongueStyle === 'cute-round' ? 0.16 : 0.19);
      const sheenCenter = bodyMidX + yawInteriorShift * 0.42;
      if (tongueStyle === 'anime-flat' || tongueStyle === 'cute-round') {
        ctx.fillStyle = `rgba(${tHighRgb[0]}, ${tHighRgb[1]}, ${tHighRgb[2]}, ${Math.min(0.75, sheenAlpha)})`;
        ctx.beginPath();
        ctx.ellipse(-rxOff * 0.8 + sheenCenter, ribbonY0 + 1.2, Math.max(1.0, bodyW * 0.14), Math.max(0.8, cavityH * 0.045), -0.16, 0, Math.PI * 2);
        ctx.ellipse(rxOff * 0.8 + sheenCenter, ribbonY0 + 1.2, Math.max(1.0, bodyW * 0.14), Math.max(0.8, cavityH * 0.045), 0.16, 0, Math.PI * 2);
        ctx.fill();
      } else {
        // Broken asymmetrical wet salivary highlight patches (key light upper-left + soft right bounce + wet micro-glints)
        const midSheenY = (ribbonY0 + ribbonY1) * 0.5;
        ctx.lineCap = 'round';
        ctx.strokeStyle = `rgba(${tHighRgb[0]}, ${tHighRgb[1]}, ${tHighRgb[2]}, ${Math.min(0.46, sheenAlpha * 1.12).toFixed(3)})`;
        ctx.lineWidth = Math.max(1.1, bodyW * 0.072);
        ctx.beginPath();
        ctx.moveTo(-rxOff * 0.96 + sheenCenter, ribbonY0 + 0.4);
        ctx.quadraticCurveTo(-rxOff * 0.88 + sheenCenter * 0.65, midSheenY, -tipWidth * 0.18 + tipMidX, ribbonY1 - 0.5);
        ctx.stroke();

        ctx.strokeStyle = `rgba(${tHighRgb[0]}, ${tHighRgb[1]}, ${tHighRgb[2]}, ${Math.min(0.36, sheenAlpha * 0.82).toFixed(3)})`;
        ctx.lineWidth = Math.max(0.9, bodyW * 0.052);
        ctx.beginPath();
        ctx.moveTo(rxOff * 0.92 + sheenCenter, ribbonY0 + 0.9);
        ctx.quadraticCurveTo(rxOff * 0.84 + sheenCenter * 0.65, midSheenY * 0.52 + ribbonY1 * 0.48, tipWidth * 0.16 + tipMidX, ribbonY1 - 0.9);
        ctx.stroke();

        // Crisp localized wet mucosal micro-glints catching overhead key light
        if (cavityH > 6.5) {
          const glintAlpha = Math.min(0.48, sheenAlpha * 1.65);
          ctx.fillStyle = `rgba(255, 245, 246, ${glintAlpha.toFixed(3)})`;
          ctx.beginPath();
          ctx.ellipse(
            -rxOff * 0.72 + sheenCenter + rawNoiseX * 0.25,
            ribbonY0 + (ribbonY1 - ribbonY0) * 0.42,
            Math.max(0.65, bodyW * 0.048),
            Math.max(0.45, cavityH * 0.024),
            -0.38,
            0,
            Math.PI * 2
          );
          ctx.ellipse(
            rxOff * 0.65 + sheenCenter + rawNoiseX * 0.18,
            ribbonY0 + (ribbonY1 - ribbonY0) * 0.58,
            Math.max(0.55, bodyW * 0.036),
            Math.max(0.4, cavityH * 0.019),
            0.34,
            0,
            Math.PI * 2
          );
          ctx.fill();
        }
      }
    }
  }

  // Feline / beast staggered directional filiform spines across dorsum when cat-rough style is selected
  if (tongueStyle === 'cat-rough' && cavityH > 6.0 && openness > 0.15) {
    ctx.strokeStyle = `rgba(${tSulcusRgb[0]}, ${tSulcusRgb[1]}, ${tSulcusRgb[2]}, ${(0.30 * vis).toFixed(3)})`;
    ctx.lineCap = 'round';
    ctx.lineWidth = Math.max(0.65, Math.min(1.25, mouthSpan * 0.0085));
    const pStartY = bodyTopY + cavityH * 0.15;
    const pSpanY = Math.max(2, dorsalVisibleBotY - pStartY - 1.6);
    const spineH = Math.max(0.9, Math.min(2.1, cavityH * 0.055));
    const catCenter = bodyMidX + yawInteriorShift * 0.4;
    ctx.beginPath();
    for (let i = 0; i < 20; i++) {
      const h1 = (((i + 5) * 2654435761) >>> 0) / 4294967296;
      const h2 = (((i * 11 + 2) * 2246822519) >>> 0) / 4294967296;
      const uNorm = (h1 * 2 - 1) * 0.72;
      const vNorm = h2 * 0.78;
      const px = catCenter + uNorm * bodyW * 0.40;
      const py = pStartY + vNorm * pSpanY;
      ctx.moveTo(px - uNorm * 0.35, py);
      ctx.lineTo(px, py - spineH);
    }
    ctx.stroke();
  }

  // Soft blade overhang occlusion & resting tip highlight when in unified posture
  if (!isTipRaised) {
    if (bladeReach > 0.2) {
      const bladeAlpha = Math.min(1, bladeReach / 0.65) * vis;
      const bladeGrad = ctx.createLinearGradient(0, tipApexY - 3, 0, tipApexY + 2.2);
      bladeGrad.addColorStop(0, `rgba(20, 4, 8, ${0.30 * bladeAlpha})`);
      bladeGrad.addColorStop(1, 'rgba(20, 4, 8, 0)');
      ctx.fillStyle = bladeGrad;
      ctx.fillRect(-tipWidth * 0.6 + tipMidX, tipApexY - 3, tipWidth * 1.2, 5.2);
    }

    const tipSheenAlpha =
      ((tongueStyle === 'cute-round' || tongueStyle === 'anime-flat' || tongueStyle === 'heart' ? 0.22 : 0.14) +
        effProt * 0.06) *
      tc.sheenIntensity *
      retractShade *
      vis;
    if (tipSheenAlpha > 0.008) {
      ctx.fillStyle = `rgba(${tHighRgb[0]}, ${tHighRgb[1]}, ${tHighRgb[2]}, ${Math.min(0.75, tipSheenAlpha)})`;
      ctx.beginPath();
      ctx.ellipse(
        -tipWidth * 0.06 + tipMidX + yawInteriorShift * 0.22,
        tipApexY - Math.max(1.1, cavityH * 0.05),
        Math.max(1.0, tipWidth * (tongueStyle === 'cute-round' ? 0.24 : 0.18)),
        Math.max(0.75, Math.min(2.0, cavityH * 0.042)),
        -0.08,
        0,
        Math.PI * 2
      );
      ctx.fill();
      if (tongueStyle !== 'anime-flat' && tongueStyle !== 'cute-round' && cavityH > 6.5) {
        ctx.fillStyle = `rgba(255, 246, 247, ${Math.min(0.45, tipSheenAlpha * 1.9).toFixed(3)})`;
        ctx.beginPath();
        ctx.ellipse(
          -tipWidth * 0.10 + tipMidX + yawInteriorShift * 0.22,
          tipApexY - Math.max(1.2, cavityH * 0.052),
          Math.max(0.55, tipWidth * 0.07),
          Math.max(0.38, cavityH * 0.017),
          -0.12,
          0,
          Math.PI * 2
        );
        ctx.fill();
      }
    }

    // Soft peripheral muscular edge definition (bold outline for anime-flat, gentle ambient rim for realistic)
    ctx.strokeStyle = `rgba(${tSulcusRgb[0]}, ${tSulcusRgb[1]}, ${tSulcusRgb[2]}, ${
      ((tongueStyle === 'anime-flat' ? 0.56 : 0.13) * vis).toFixed(3)
    })`;
    ctx.lineWidth = tongueStyle === 'anime-flat' ? 1.1 : 0.72;
    ctx.stroke();
  }

  ctx.restore();
  ctx.restore();

  // -------------------------------------------------------------------------
  // PART 3 (Raised / Curled Mode Only): Upturned Anterior Blade + Ventral Sublingual Anatomy
  // Drawn ONLY when tongue lifts/curls so ventral veins, plica fimbriata, and rolled edge appear authentically
  // -------------------------------------------------------------------------
  if (isTipRaised) {
    ctx.save();
    ctx.beginPath();
    if (effFork > 0.04) {
      const forkCleftY = tipApexY + Math.max(1.0, (tipRearY - tipApexY) * Math.min(0.68, 0.18 + effFork * 0.48));
      const prongX = tipWidth * (0.26 - sharp * 0.06);
      ctx.moveTo(-tipWidth * 0.48, tipRearY);
      ctx.quadraticCurveTo(-tipWidth * (0.40 - sharp * 0.08) + tipMidX, tipApexY + 1.0, tipMidX - prongX, tipApexY - 0.5);
      ctx.quadraticCurveTo(tipMidX - prongX * 0.35, forkCleftY, tipMidX, forkCleftY);
      ctx.quadraticCurveTo(tipMidX + prongX * 0.35, forkCleftY, tipMidX + prongX, tipApexY - 0.5);
      ctx.quadraticCurveTo(tipWidth * (0.40 - sharp * 0.08) + tipMidX, tipApexY + 1.0, tipWidth * 0.48, tipRearY);
      ctx.quadraticCurveTo(tipMidX * 0.4, Math.min(underCenterY, tipRearY + 1.5), -tipWidth * 0.48, tipRearY);
    } else {
      ctx.moveTo(-tipWidth * 0.52, tipRearY);
      ctx.bezierCurveTo(
        -tipWidth * (0.5 - sharp * 0.12),
        tipApexY + (tipRearY - tipApexY) * (0.18 + sharp * 0.22),
        -tipWidth * tipShoulderFactor + tipMidX,
        tipApexY,
        tipMidX,
        tipApexY - sharp * 0.8
      );
      ctx.bezierCurveTo(
        tipWidth * tipShoulderFactor + tipMidX,
        tipApexY,
        tipWidth * (0.5 - sharp * 0.12),
        tipApexY + (tipRearY - tipApexY) * (0.18 + sharp * 0.22),
        tipWidth * 0.52,
        tipRearY
      );
      ctx.quadraticCurveTo(tipMidX * 0.4, Math.min(underCenterY, tipRearY + 1.5), -tipWidth * 0.52, tipRearY);
    }
    ctx.closePath();

    if (tongueStyle === 'anime-flat') {
      ctx.fillStyle = `rgba(${rTip}, ${gTip}, ${bTip}, ${0.98 * vis})`;
    } else {
      const tipGrad = ctx.createLinearGradient(0, tipApexY, 0, Math.max(tipApexY + 1, tipRearY) + 1);
      tipGrad.addColorStop(0, `rgba(${rTip}, ${gTip}, ${bTip}, ${0.98 * vis})`);
      tipGrad.addColorStop(0.54, `rgba(${rBody}, ${gBody}, ${bBody}, ${0.94 * vis})`);
      tipGrad.addColorStop(
        0.84,
        `rgba(${Math.round(rBody * 0.82)}, ${Math.round(gBody * 0.70)}, ${Math.round(bBody * 0.75)}, ${0.58 * vis})`
      );
      // Fade cleanly to 0 at posterior merge boundary so Part 3 blends seamlessly into Part 2 dorsum
      tipGrad.addColorStop(
        1,
        `rgba(${Math.round(rBody * 0.80)}, ${Math.round(gBody * 0.68)}, ${Math.round(bBody * 0.73)}, 0)`
      );
      ctx.fillStyle = tipGrad;
    }
    ctx.fill();

    ctx.save();
    ctx.clip();

    if (mouthStyle !== 'beak' && curlDrive > 0.20 && cavityH > 5.2) {
      const curlAlpha = Math.min(1, (curlDrive - 0.20) / 0.50) * vis;
      const underH = Math.max(2.2, Math.min(cavityH * 0.32, (underCenterY - tipApexY) * (0.52 + 0.22 * thicknessWeight)));
      const underMidY = tipApexY + underH * 0.80;

      // Sublingual ventral concave shadow with feathered radial falloff
      const ventGrad = ctx.createRadialGradient(
        tipMidX * 0.6 + yawInteriorShift * 0.25,
        underMidY,
        Math.max(0.4, tipWidth * 0.08),
        tipMidX * 0.6,
        underMidY,
        Math.max(1.4, tipWidth * 0.42)
      );
      ventGrad.addColorStop(0, `rgba(70, 18, 30, ${(0.56 * curlAlpha).toFixed(3)})`);
      ventGrad.addColorStop(0.68, `rgba(88, 26, 38, ${(0.34 * curlAlpha).toFixed(3)})`);
      ventGrad.addColorStop(1, 'rgba(88, 26, 38, 0)');
      ctx.fillStyle = ventGrad;
      ctx.beginPath();
      ctx.ellipse(
        tipMidX * 0.6,
        underMidY,
        Math.max(1.2, tipWidth * 0.40),
        Math.max(1.0, underH * 0.68),
        0,
        0,
        Math.PI * 2
      );
      ctx.fill();

      if (tongueStyle !== 'anime-flat') {
        // Bilateral Deep Lingual Veins (舌下深静脉 — soft bluish-plum vascular hints under ventral mucosa)
        if (cavityH > 6.5) {
          ctx.strokeStyle = `rgba(116, 72, 118, ${0.38 * curlAlpha})`;
          ctx.lineWidth = Math.max(0.75, mouthSpan * 0.011);
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(-tipWidth * 0.14 + tipMidX * 0.6, underMidY + underH * 0.45);
          ctx.quadraticCurveTo(-tipWidth * 0.18 + tipMidX * 0.8, underMidY, -tipWidth * 0.08 + tipMidX, tipApexY + 2.2);
          ctx.moveTo(tipWidth * 0.14 + tipMidX * 0.6, underMidY + underH * 0.45);
          ctx.quadraticCurveTo(tipWidth * 0.18 + tipMidX * 0.8, underMidY, tipWidth * 0.08 + tipMidX, tipApexY + 2.2);
          ctx.stroke();

          // Plica fimbriata (伞襞黏膜浅折纹) flanking deep lingual veins
          ctx.strokeStyle = `rgba(${Math.min(238, rTip)}, ${Math.min(190, gTip)}, ${Math.min(198, bTip)}, ${0.28 * curlAlpha})`;
          ctx.lineWidth = Math.max(0.6, mouthSpan * 0.007);
          ctx.beginPath();
          ctx.moveTo(-tipWidth * 0.26 + tipMidX * 0.6, underMidY + underH * 0.32);
          ctx.quadraticCurveTo(-tipWidth * 0.28 + tipMidX * 0.8, underMidY - underH * 0.08, -tipWidth * 0.16 + tipMidX, tipApexY + 2.5);
          ctx.moveTo(tipWidth * 0.26 + tipMidX * 0.6, underMidY + underH * 0.32);
          ctx.quadraticCurveTo(tipWidth * 0.28 + tipMidX * 0.8, underMidY - underH * 0.08, tipWidth * 0.16 + tipMidX, tipApexY + 2.5);
          ctx.stroke();
        }

        // Midline ventral frenular crest merging down toward floor
        ctx.strokeStyle = `rgba(196, 112, 126, ${0.56 * curlAlpha})`;
        ctx.lineWidth = Math.max(0.95, mouthSpan * 0.012);
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(tipMidX, tipApexY + 2.0);
        ctx.lineTo(tipMidX * 0.38, Math.min(underCenterY - 0.3, underMidY + underH * 0.78));
        ctx.stroke();
      }

      // Upturned muscular tip lip-roll meniscus catching wet overhead highlight
      ctx.strokeStyle = `rgba(${tHighRgb[0]}, ${tHighRgb[1]}, ${tHighRgb[2]}, ${Math.min(0.68, 0.42 * curlAlpha * tc.sheenIntensity)})`;
      ctx.lineWidth = Math.max(1.1, mouthSpan * 0.014);
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-tipWidth * 0.29 + tipMidX, tipApexY + 1.7);
      ctx.quadraticCurveTo(tipMidX, tipApexY + 0.35, tipWidth * 0.29 + tipMidX, tipApexY + 1.7);
      ctx.stroke();
    }

    if (upReach > 0.40) {
      const contactAlpha = Math.min(0.38, (upReach - 0.40) * 0.60) * vis;
      const palContactGrad = ctx.createLinearGradient(0, tipApexY - 0.6, 0, tipApexY + 2.4);
      palContactGrad.addColorStop(0, `rgba(18, 3, 6, ${contactAlpha})`);
      palContactGrad.addColorStop(1, 'rgba(18, 3, 6, 0)');
      ctx.fillStyle = palContactGrad;
      ctx.fillRect(-tipWidth * 0.6 + tipMidX, tipApexY - 0.6, tipWidth * 1.2, 3.0);
    }

    const tipSheenAlpha =
      ((tongueStyle === 'cute-round' || tongueStyle === 'anime-flat' || tongueStyle === 'heart' ? 0.22 : 0.14) +
        effectiveLift * 0.06 +
        effProt * 0.05) *
      tc.sheenIntensity *
      retractShade *
      vis;
    if (tipSheenAlpha > 0.008) {
      ctx.fillStyle = `rgba(${tHighRgb[0]}, ${tHighRgb[1]}, ${tHighRgb[2]}, ${Math.min(0.75, tipSheenAlpha)})`;
      ctx.beginPath();
      ctx.ellipse(
        -tipWidth * 0.05 + tipMidX + yawInteriorShift * 0.20,
        tipApexY + Math.max(1.3, cavityH * 0.075),
        Math.max(1.0, tipWidth * (tongueStyle === 'cute-round' ? 0.25 : 0.18)),
        Math.max(0.75, Math.min(2.1, cavityH * 0.044)),
        -0.08,
        0,
        Math.PI * 2
      );
      ctx.fill();
      if (tongueStyle !== 'anime-flat' && tongueStyle !== 'cute-round' && cavityH > 6.5) {
        ctx.fillStyle = `rgba(255, 246, 247, ${Math.min(0.46, tipSheenAlpha * 1.9).toFixed(3)})`;
        ctx.beginPath();
        ctx.ellipse(
          -tipWidth * 0.10 + tipMidX + yawInteriorShift * 0.20,
          tipApexY + Math.max(1.1, cavityH * 0.068),
          Math.max(0.55, tipWidth * 0.072),
          Math.max(0.38, cavityH * 0.018),
          -0.12,
          0,
          Math.PI * 2
        );
        ctx.fill();
      }
    }

    ctx.restore();

    // Open perimeter rim stroke (never stroke across tipRearY so raised tip blends seamlessly into dorsum)
    ctx.strokeStyle = `rgba(${tSulcusRgb[0]}, ${tSulcusRgb[1]}, ${tSulcusRgb[2]}, ${
      ((tongueStyle === 'anime-flat' ? 0.56 : 0.16) * vis).toFixed(3)
    })`;
    ctx.lineWidth = tongueStyle === 'anime-flat' ? 1.1 : 0.78;
    ctx.lineCap = 'round';
    ctx.beginPath();
    if (effFork > 0.04) {
      const forkCleftY = tipApexY + Math.max(1.0, (tipRearY - tipApexY) * Math.min(0.68, 0.18 + effFork * 0.48));
      const prongX = tipWidth * (0.26 - sharp * 0.06);
      ctx.moveTo(-tipWidth * 0.48, tipRearY);
      ctx.quadraticCurveTo(-tipWidth * (0.40 - sharp * 0.08) + tipMidX, tipApexY + 1.0, tipMidX - prongX, tipApexY - 0.5);
      ctx.quadraticCurveTo(tipMidX - prongX * 0.35, forkCleftY, tipMidX, forkCleftY);
      ctx.quadraticCurveTo(tipMidX + prongX * 0.35, forkCleftY, tipMidX + prongX, tipApexY - 0.5);
      ctx.quadraticCurveTo(tipWidth * (0.40 - sharp * 0.08) + tipMidX, tipApexY + 1.0, tipWidth * 0.48, tipRearY);
    } else {
      ctx.moveTo(-tipWidth * 0.52, tipRearY);
      ctx.bezierCurveTo(
        -tipWidth * (0.5 - sharp * 0.12),
        tipApexY + (tipRearY - tipApexY) * (0.18 + sharp * 0.22),
        -tipWidth * tipShoulderFactor + tipMidX,
        tipApexY,
        tipMidX,
        tipApexY - sharp * 0.8
      );
      ctx.bezierCurveTo(
        tipWidth * tipShoulderFactor + tipMidX,
        tipApexY,
        tipWidth * (0.5 - sharp * 0.12),
        tipApexY + (tipRearY - tipApexY) * (0.18 + sharp * 0.22),
        tipWidth * 0.52,
        tipRearY
      );
    }
    ctx.stroke();

    ctx.restore();
  }
  ctx.restore();
}
