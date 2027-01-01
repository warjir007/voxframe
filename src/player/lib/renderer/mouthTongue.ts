// Tongue rendering (single interdependent draw routine).
// Split verbatim from mouth.ts (behaviour-preserving modularization).
import { DentalArchConfig, MouthStyle } from '../../../core/types';
import { getTongueShapeConfigFast, resolveOralPaletteFast } from '../../../core/dentalConfig';
import type { TongueArticulation } from '../../../core/phoneme/types';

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
  tipOnly = false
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

  // Subtle slow organic tongue posture drift quantized at 2Hz to align cleanly with mouthStage cavity cache
  const qTimeSec = Math.floor(timeSec * 2) * 0.5;
  const openIntensity = smooth01(0.08, 0.5, openness);
  const rawNoiseX =
    Math.sin(qTimeSec * 1.95 + 0.7) * 0.65 +
    Math.cos(qTimeSec * 3.1 + 1.9) * 0.35;
  const rawNoiseY =
    Math.cos(qTimeSec * 1.75 + 1.4) * 0.6 +
    Math.sin(qTimeSec * 2.85 + 0.6) * 0.4;

  const driftScale = tc.microDrift;
  const maxDispX = Math.min(0.22, mouthSpan * 0.0024) * openIntensity * driftScale;
  const maxDispY = Math.min(0.30, cavityH * 0.008) * openIntensity * driftScale;

  const yawRad = (Math.max(-90, Math.min(90, yawDeg)) * Math.PI) / 180;
  const sinYaw = Math.sin(yawRad);
  const absSinYaw = Math.abs(sinYaw);
  // mouthStage already shifts cavity origin by cavAnchorShiftU; keep tongue parallax subtle so it stays centered inside the arch
  const yawShiftX = Math.abs(yawDeg) >= 1 ? sinYaw * mouthSpan * 0.042 : 0;
  const pitchShiftY = Math.abs(pitchDeg) >= 1 ? Math.sin((pitchDeg * Math.PI) / 180) * cavityH * 0.045 : 0;
  // Realistic 3/4 turn foreshortening: near side stays fuller, far side narrows smoothly into buccal shadow
  const leftSideScale = Math.max(0.62, Math.min(1.12, 1 + sinYaw * 0.22));
  const rightSideScale = Math.max(0.62, Math.min(1.12, 1 - sinYaw * 0.22));

  const microDispX = rawNoiseX * maxDispX;
  const microDispY = rawNoiseY * maxDispY + pitchShiftY;

  const lift = Math.max(0, Math.min(1, tongueLift));
  // Signed tongueCurl (-1..+1): +1 = upward/retroflex toward throat/palate, -1 = downward/forward mandibular slope
  const signedCurl = Math.max(-1, Math.min(1, tongueCurl));
  const curlUp = Math.max(0, signedCurl);
  const curlDown = Math.max(0, -signedCurl);
  const blade = Math.max(0, Math.min(1, tongueBlade));
  // Tongue-root raise (g/k/h/-ng/u): third control point beside tip & blade
  const back = Math.max(0, Math.min(1, tongueBack));
  const prot = Math.max(0, Math.min(1, tongueProtrusion));
  // Four-point model extras (defaults keep legacy rendering unchanged):
  // groove = S/Z midline channel, lateral = L side lowering,
  // bodyUp/bodyFront = vowel dorsum position, tipFront = tip advancement.
  const groove = Math.max(0, Math.min(1, tongue?.groove ?? 0));
  const lateral = Math.max(0, Math.min(1, tongue?.lateral ?? 0));
  const bodyUp = Math.max(0, Math.min(1, tongue?.bodyUp ?? Math.max(back, blade * 0.75)));
  const bodyFront = Math.max(0, Math.min(1, tongue?.bodyFront ?? 0.5 + blade * 0.4 - back * 0.45));
  const tipFront = Math.max(0, Math.min(1, tongue?.tipFront ?? 0.55 + prot * 0.45));

  // Actual vertical clearance between upper and lower incisors:
  // Only retract intra-oral tongue lift/curl when incisors physically overlap/close tight,
  // preserving crisp alveolar (d/t/n/l) and retroflex (zh/ch/sh/r) posture at natural Chinese openings,
  // while keeping interdental protrusion strictly gated behind wider clearance.
  const interDentalGapPx = lowerTeethCrownY - teethEdgeY;
  // const closedTeethFactor = mouthStyle === 'lips' ? smooth01(1.3, -1.4, interDentalGapPx) : 0;
  // const closedProtFactor = mouthStyle === 'lips' ? smooth01(2.2, 0.25, interDentalGapPx) : 0;
  const closedTeethFactor = mouthStyle === 'lips' ? smooth01(0.013, -0.014, interDentalGapPx / mouthSpan) : 0;
  // Responsive reach curves with balanced intra-oral clearance
  const rawUp = Math.max(lift, curlUp * 0.94);
  const lengthReachBoost = 0.85 + 0.15 * tc.lengthScale;
  const upReach = Math.min(1, smooth01(0.14, 0.84, rawUp) * (1 - closedTeethFactor * 0.48) * lengthReachBoost);
  const curlDrive = smooth01(0.18, 0.84, curlUp) * (1 - closedTeethFactor * 0.48);
  const bladeDominance = Math.max(0, blade - rawUp * 0.48) * (1 - prot);
  const bladeReach = smooth01(0.14, 0.86, bladeDominance) * (1 - closedTeethFactor * 0.32);
  // const effProt = prot * (1 - closedProtFactor);
  const effProt = prot;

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
      Math.max(bladeReach * 0.82, bodyUp * bodyFront * 0.72, jawAutoArch * (1 - oTongueFlatten * 0.48)) +
        (1 - oTongueFlatten) * jawAutoArch * 0.20
    )
  );
  const uGroovePinch = Math.min(
    0.36,
    (0.13 * finalArch + 0.05 * openness) * (1 - curlDrive * 0.45) * (1 - oTongueFlatten * 0.28) +
      groove * 0.18
  );
  // Muscular hydrostat volume conservation: lateral narrowing (lift/curl/protrusion) subtly swells vertical thickness,
  // while wide relaxed flattening (open "aa") spreads width and eases thickness smoothly.
  const lateralBulge = 1 + Math.min(0.28, effProt * 0.16 + upReach * 0.12 + curlDrive * 0.14) - Math.max(0, openness - 0.55) * 0.16 * (1 - upReach);
  const thicknessWeight = Math.max(
    0.08,
    Math.min(
      1.05,
      (0.10 + 0.44 * openness + 0.36 * Math.max(curlDrive, upReach * 0.68) + 0.22 * finalArch) *
        lateralBulge *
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
    0.10 * cornerSpreadWide * (1 - Math.min(1, upReach * 0.6 + curlDrive * 0.4 + effProt * 0.5)) +
    lateral * 0.14 -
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
  const unit = mouthStyle === 'lips' ? mouthSpan / 100 : 1;
  const extension = mouthStyle === 'lips' ? smooth01(0.12, 0.32, effProt) : effProt > 0.18 ? 1 : 0;
  const safePalateY = palateY + (mouthStyle === 'beak' ? 0.9 : 0.45 * unit);
  const dentalSafeTopY = hasUpperArch
    ? Math.max(safePalateY, teethEdgeY - unit * (upReach > 0.42 ? 0.85 : 0.15))
    : safePalateY;
  const dentalSafeBotY = hasLowerArch
    ? Math.min(bottomY - 0.6 * unit, lowerTeethCrownY + unit * (1 + 0.6 * extension))
    : bottomY - 0.6 * unit;

  
  // const safeClampTopY = effProt > 0.18 ? safePalateY : dentalSafeTopY;
  const safeClampTopY = dentalSafeTopY + (safePalateY - dentalSafeTopY) * extension;
  const safeClampBotY = Math.max(safeClampTopY + 1.5 * unit, dentalSafeBotY);

  const cavSpanSafe = Math.max(3 * unit, safeClampBotY - safeClampTopY);
  const restHeightBias = Math.max(-0.65, Math.min(0.65, tc.restHeight));
  // Natural resting baseline leaves a dark palatal air gap on open vowels ("a/o/e") instead of filling up under upper incisors,
  // while remaining linearly tunable via user "舌位" (restHeight).
  const tongueHeightNorm01 = Math.max(
    0.04,
    Math.min(0.96, 0.72 + 0.16 * openWide * (1 - upReach) - restHeightBias * 0.72)
  );
  const neutralTongueLevelY = safeClampTopY + cavSpanSafe * tongueHeightNorm01;
  // Upper alveolar contact point sits naturally tucked behind the upper incisors (now guaranteed by Z-order)
  const upperPalateTargetY = Math.max(
    safeClampTopY,
    Math.min(safeClampBotY - 1.6, safeClampTopY + Math.max(0.35, cavSpanSafe * 0.10))
  );
  const lowerFloorRestY = Math.max(
    upperPalateTargetY + 1.4,
    Math.min(safeClampBotY - 0.35, neutralTongueLevelY + closedTeethFactor * 0.8)
  );
  // Center interdental tip ("TH") cleanly between the real upper & lower incisal edges
  const interdentalMidY = hasUpperArch && hasLowerArch
    ? 0.5 * (teethEdgeY + lowerTeethCrownY)
    : safePalateY + (bottomY - safePalateY) * 0.46;
  const biteMidY = Math.max(
    safePalateY + 0.8,
    Math.min(bottomY - 1.0, interdentalMidY)
  );

  const floorEdgeY = Math.min(bottomY + 1.8, Math.max(safeClampBotY + 2.2, lowerTeethCrownY + 2.2));
  const restShiftPx = -restHeightBias * cavSpanSafe * 0.42;

  // 1) 舌尖 (Tip): independent "舌位" height + phoneme reach + gravity/negative-curl slope toward lower incisors
  // Smooth continuous blending across blade / lifted / interdental regimes (zero binary jump!)
  const tipLiftY = lowerFloorRestY + (upperPalateTargetY - lowerFloorRestY) * upReach;
  const gravityTipDrop =
    (smooth01(0.42, 0.92, openness) * 0.24 * (1 - upReach) + curlDown * 0.46) *
    Math.min(cavSpanSafe * 0.24, 4.8);
  const baseLiftTipY = tipLiftY + gravityTipDrop * (1 - upReach * 0.85);
  const bladeTipY = lowerFloorRestY + gravityTipDrop * 0.35;
  const bladeTipMix = smooth01(0.10, 0.34, bladeReach) * (1 - smooth01(0.26, 0.56, upReach));
  const nonProtTipY = baseLiftTipY + (bladeTipY - baseLiftTipY) * bladeTipMix;
  const protMix = smooth01(0.08, 0.28, effProt);
  const protTipY = tipLiftY + (biteMidY - tipLiftY) * effProt;
  const rawTipApexY = nonProtTipY + (protTipY - nonProtTipY) * protMix;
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
  const backRaisePx = back * Math.min(cavityH * 0.30, cavSpanSafe * 0.16);
  const rootTopY = Math.max(
    safeClampTopY + Math.min(cavSpanSafe * 0.16, 4.2),
    Math.min(safeClampBotY - 1.8, baseRootTopY - backRaisePx + microDispY * 0.2)
  );

  // 3) 舌背/舌身 (Dorsum Spatial Slope): arches UP and FORWARD from deep root pivot;
  // stays low and broad on open vowels ("a/o") so the dark palatal cavity vault reads clearly above it.
  const dorsalArchY = Math.max(
    upperPalateTargetY + 0.8,
    safeClampTopY + Math.max(1.2, cavSpanSafe * (0.20 - 0.06 * bladeReach))
  );
  const slopeArchTargetY = Math.max(
    dorsalArchY + 0.5,
    Math.min(
      safeClampBotY - 1.2,
      lowerFloorRestY - Math.max(1.0, cavSpanSafe * (0.12 + finalArch * 0.24))
    )
  );
  const restArchCrestY = Math.max(
    dorsalArchY + 0.4,
    Math.min(
      safeClampBotY - 1.0,
      slopeArchTargetY + closedTeethFactor * 0.9
    )
  );

  // Continuous smooth blend between flat/rounded dorsum, elevated tip arch, and raised blade (zero snap!)
  const flatOCrestTarget = Math.min(
    safeClampBotY - 0.8,
    Math.max(restArchCrestY, lowerFloorRestY + Math.max(0.4, cavSpanSafe * 0.05))
  );
  const restCrestY = Math.min(
    tipApexY - Math.max(0.45, finalArch * cavSpanSafe * 0.14),
    restArchCrestY + (flatOCrestTarget - restArchCrestY) * oTongueFlatten
  );
  const upCrestY = tipApexY + (rootTopY - tipApexY) * (0.4 - curlDrive * 0.08);
  const bladeCrestY = restArchCrestY + (dorsalArchY - restArchCrestY) * bladeReach;
  const upCrestMix = smooth01(0.24, 0.56, upReach);
  const bladeCrestMix = smooth01(0.10, 0.34, bladeReach) * (1 - smooth01(0.54, 0.82, upReach));
  const restOrUpCrestY = restCrestY + (upCrestY - restCrestY) * upCrestMix;
  let bodyCrestY = restOrUpCrestY + (bladeCrestY - restOrUpCrestY) * bladeCrestMix;
  bodyCrestY = Math.max(safeClampTopY + 0.4, Math.min(safeClampBotY - 0.9, bodyCrestY - backRaisePx * 0.45 + microDispY * 0.5));

  // Sublingual underside lift when anterior tip elevates or curls upward toward upper alveolar ridge
  const tipAirDrive = Math.max(
    upReach * (1 - bladeReach * 0.7) * (1 - effProt * 0.55),
    curlDrive * 0.95
  );
  const subArchFactor = Math.max(0, (tipAirDrive - 0.30) / 0.70);
  const subArchLift = subArchFactor * Math.min(10.5, cavityH * 0.34);
  const underCenterY = Math.max(tipApexY + 2.2, Math.min(floorEdgeY, safeClampBotY + 1.2) - subArchLift);

  ctx.save();

  // Continuous raise/curl blend eliminates the abrupt binary topology pop between flat dorsum and raised/curled tip
  const raiseDrive = Math.max(upReach, curlDrive * 1.08);
  const raiseBlend = smooth01(0.20, 0.56, raiseDrive);
  const isTipRaised = raiseBlend > 0.015;
  const restBlend = 1 - raiseBlend;

  // Hard anatomical containment clip strictly bounded by upper/lower dental safe zone (except TH interdental)
  const roof = Math.max(palateY - 0.2 * unit, safeClampTopY - 0.8 * unit);
  const clipRoofY = roof + (Math.min(palateY, teethEdgeY - 0.5 * unit) - roof) * extension;
  const clipFloorY = Math.min(floorEdgeY + 0.8 * unit, safeClampBotY + (1.8 + 0.6 * raiseBlend) * unit);
  ctx.beginPath();
  ctx.rect(-mouthSpan * 0.62, clipRoofY, mouthSpan * 1.24, Math.max(2 * unit, clipFloorY - clipRoofY));
  ctx.clip();
  if (tipOnly) {
    // Only the central tip can overlap the lower incisors, never the dorsum.
    const depth = unit * (1.4 + 2.6 * effProt);
    ctx.beginPath();
    ctx.ellipse(tipMidX, lowerTeethCrownY, mouthSpan * 0.105 * tc.tipWidthScale, depth, 0, 0, Math.PI * 2);
    ctx.clip();
    ctx.globalAlpha *= extension;
  }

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

  // The dorsum and root are already behind the lower arch. Repainting them
  // inside the overlap mask puts posterior tissue and shadows on the incisors.
  if (tipOnly && mouthStyle === 'lips' && tongueStyle === 'anatomical' && tc.forkDepth < 1) {
    const reach = Math.min(clipFloorY, tipApexY + mouthSpan * 0.13 * tc.lengthScale);
    const depth = unit * (1.4 + 2.6 * effProt);
    const top = Math.max(teethEdgeY, lowerTeethCrownY - depth);
    const end = Math.min(reach, lowerTeethCrownY + depth);
    if (interDentalGapPx > 0 && end > lowerTeethCrownY && extension > 0) {
      const halfWidth = Math.min(mouthSpan * 0.105, tongueW * (0.25 - tc.tipSharpness * 0.06));
      const roll = ctx.createLinearGradient(0, top, 0, end);
      roll.addColorStop(0, `rgba(${rTip},${gTip},${bTip},0)`);
      roll.addColorStop(0.48, `rgba(${rTip},${gTip},${bTip},${vis})`);
      roll.addColorStop(1, `rgba(${rBody},${gBody},${bBody},${vis * 0.8})`);
      ctx.fillStyle = roll;
      ctx.beginPath();
      ctx.ellipse(tipMidX, (top + end) * 0.5, halfWidth, (end - top) * 0.5, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
    return;
  }

  const rRoot = Math.min(210, Math.round(tRootRgb[0] * lumScale * oRootRetractShade));
  const gRoot = Math.min(198, Math.round(tRootRgb[1] * lumScale * oRootRetractShade));
  const bRoot = Math.min(204, Math.round(tRootRgb[2] * lumScale * oRootRetractShade));

  // -------------------------------------------------------------------------
  // PART 0.5: 腭舌弓与咽部深度锚定 (Posterior Palatoglossal Faucial Pillars)
  // Visually roots the tongue base into the oropharynx so wide open vowels never look like a floating oval
  // -------------------------------------------------------------------------
  if (cavityH > 6.5 && openness > 0.18 && mouthStyle !== 'beak') {
    const pillarAlpha = Math.min(0.46, smooth01(0.18, 0.58, openness) * 0.44) * vis;
    const pHalfW = Math.min(mouthSpan * 0.46, tongueW * 0.58);
    const pLeftX = -pHalfW * leftSideScale + bodyMidX * 0.3;
    const pRightX = pHalfW * rightSideScale + bodyMidX * 0.3;
    const pTopY = Math.max(palateY, rootTopY - cavityH * 0.22);
    const pBotY = Math.min(floorEdgeY, rootTopY + cavityH * 0.42);
    ctx.strokeStyle = `rgba(24, 5, 9, ${pillarAlpha.toFixed(3)})`;
    ctx.lineWidth = Math.max(1.4, mouthSpan * 0.032);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(pLeftX * 0.84, pTopY);
    ctx.quadraticCurveTo(pLeftX * 1.04, (pTopY + pBotY) * 0.5, pLeftX * 0.90, pBotY);
    ctx.moveTo(pRightX * 0.84, pTopY);
    ctx.quadraticCurveTo(pRightX * 1.04, (pTopY + pBotY) * 0.5, pRightX * 0.90, pBotY);
    ctx.stroke();
  }

  // -------------------------------------------------------------------------
  // PART 1: 舌根 (Posterior Tongue Root & Pharyngeal Base behind Sulcus Terminalis)
  // -------------------------------------------------------------------------
  const rootW = tongueW * (mouthStyle === 'beak' ? 0.94 : 1.05) * (1 - oTongueFlatten * 0.10);
  const rootLW = rootW * 0.5 * leftSideScale;
  const rootRW = rootW * 0.5 * rightSideScale;
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(-rootLW, floorEdgeY);
  ctx.bezierCurveTo(
    -rootLW * 0.94,
    rootTopY + cavityH * 0.08,
    -rootLW * 0.56 + bodyMidX * 0.5,
    rootTopY,
    bodyMidX * 0.45,
    rootTopY
  );
  ctx.bezierCurveTo(
    rootRW * 0.56 + bodyMidX * 0.5,
    rootTopY,
    rootRW * 0.94,
    rootTopY + cavityH * 0.08,
    rootRW,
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
  rootTopShadow.addColorStop(0, `rgba(12, 2, 5, ${0.72 * vis})`);
  rootTopShadow.addColorStop(1, 'rgba(12, 2, 5, 0)');
  ctx.fillStyle = rootTopShadow;
  ctx.fillRect(-rootLW * 1.15, palateY, (rootLW + rootRW) * 1.15, rootTopY - palateY + cavityH * 0.26);

  // V-shaped Sulcus Terminalis (人字界沟) + circumvallate papilla buds when mouth opens deep on A/O
  if (cavityH > 7.5 && mouthStyle !== 'beak' && tongueStyle !== 'anime-flat') {
    const vArmY = rootTopY + Math.max(1.5, cavityH * 0.045);
    const vCenterY = rootTopY + Math.max(3.6, cavityH * 0.13);
    const vMidX = bodyMidX * 0.45;
    const vLx = -rootLW * 0.60 + bodyMidX * 0.3;
    const vRx = rootRW * 0.60 + bodyMidX * 0.3;
    // Soft ambient groove wash
    ctx.strokeStyle = `rgba(36, 8, 14, ${(0.22 * vis).toFixed(3)})`;
    ctx.lineWidth = Math.max(1.8, mouthSpan * 0.028);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(vLx, vArmY);
    ctx.quadraticCurveTo(vMidX, vCenterY, vRx, vArmY);
    ctx.stroke();

    ctx.strokeStyle = `rgba(48, 12, 18, ${(0.40 * vis).toFixed(3)})`;
    ctx.lineWidth = Math.max(0.9, mouthSpan * 0.012);
    ctx.beginPath();
    ctx.moveTo(vLx, vArmY);
    ctx.quadraticCurveTo(vMidX, vCenterY, vRx, vArmY);
    ctx.stroke();

    // Subtle circumvallate papilla buds (轮廓乳头) along the V-arm on anatomical wide openings
    if (tongueStyle === 'anatomical' && openness > 0.38 && cavityH > 9.5) {
      const cvAlpha = Math.min(0.28, (openness - 0.38) * 0.55) * vis;
      const cvR = Math.max(0.45, Math.min(0.95, mouthSpan * 0.0082));
      ctx.fillStyle = `rgba(${Math.min(220, Math.round(rRoot * 1.15))}, ${Math.min(165, Math.round(gRoot * 1.12))}, ${Math.min(175, Math.round(bRoot * 1.12))}, ${cvAlpha.toFixed(3)})`;
      for (let i = 0; i < 5; i++) {
        const u = (i + 0.5) / 5;
        const om = 1 - u;
        const px = om * om * vLx + 2 * om * u * vMidX + u * u * vRx;
        const py = om * om * vArmY + 2 * om * u * vCenterY + u * u * vArmY - cvR * 0.9;
        ctx.beginPath();
        ctx.arc(px, py, cvR * (i === 2 ? 1.15 : 0.92), 0, Math.PI * 2);
        ctx.fill();
      }
    }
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

    // Lingual frenulum (舌系带), sublingual folds (舌下襞) & caruncles (舌下肉阜)
    if (mouthStyle !== 'beak' && tongueStyle !== 'anime-flat' && subVis > 0.14) {
      // Anchor frenulum directly from ventral tongue underside down to floor base (no floating gap!)
      const frenTopY = Math.max(tipApexY + 1.4, Math.min(underCenterY - subRy * 0.25, underCenterY + 0.3));
      const frenBotY = Math.min(bottomY - 0.25, subFloorY + subRy * 0.28);
      if (frenBotY - frenTopY > 0.8) {
        const frenBaseX = tipMidX * 0.34;
        const frenTopX = tipMidX * 0.62;
        // Soft flanking floor recess shadows around the taut frenulum cord
        ctx.strokeStyle = `rgba(28, 5, 10, ${(0.48 * subVis).toFixed(3)})`;
        ctx.lineWidth = Math.max(1.8, mouthSpan * 0.025);
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(frenTopX, frenTopY);
        ctx.quadraticCurveTo(tipMidX * 0.44, (frenTopY + frenBotY) * 0.52, frenBaseX, frenBotY);
        ctx.stroke();

        // Paired diagonal sublingual folds (舌下襞) rooting the frenulum onto the mandibular floor
        if (cavityH > 6.5) {
          const foldSpan = subRx * 0.58;
          ctx.strokeStyle = `rgba(${Math.min(220, Math.round(rBody * 0.86))}, ${Math.min(168, Math.round(gBody * 0.64))}, ${Math.min(176, Math.round(bBody * 0.68))}, ${(0.34 * subVis).toFixed(3)})`;
          ctx.lineWidth = Math.max(0.8, mouthSpan * 0.011);
          ctx.beginPath();
          ctx.moveTo(frenBaseX - 0.8, frenBotY - 0.4);
          ctx.quadraticCurveTo(frenBaseX - foldSpan * 0.55, frenBotY - subRy * 0.24, frenBaseX - foldSpan * leftSideScale, subFloorY - subRy * 0.45);
          ctx.moveTo(frenBaseX + 0.8, frenBotY - 0.4);
          ctx.quadraticCurveTo(frenBaseX + foldSpan * 0.55, frenBotY - subRy * 0.24, frenBaseX + foldSpan * rightSideScale, subFloorY - subRy * 0.45);
          ctx.stroke();
        }

        // Taut translucent pink frenulum membrane + highlight ridge
        ctx.strokeStyle = `rgba(${Math.min(242, Math.round(rBody * 0.96))}, ${Math.min(200, Math.round(gBody * 0.72))}, ${Math.min(208, Math.round(bBody * 0.76))}, ${(0.68 * subVis).toFixed(3)})`;
        ctx.lineWidth = Math.max(0.85, mouthSpan * 0.011);
        ctx.beginPath();
        ctx.moveTo(frenTopX, frenTopY);
        ctx.quadraticCurveTo(tipMidX * 0.44, (frenTopY + frenBotY) * 0.52, frenBaseX, frenBotY);
        ctx.stroke();

        // Sublingual caruncle moisture glints near frenulum base
        if (cavityH > 7.0) {
          ctx.fillStyle = `rgba(${tHighRgb[0]}, ${tHighRgb[1]}, ${tHighRgb[2]}, ${(0.28 * subVis * tc.sheenIntensity).toFixed(3)})`;
          const carR = Math.max(0.55, mouthSpan * 0.0082);
          ctx.beginPath();
          ctx.arc(frenBaseX - carR * 1.6, frenBotY - carR * 0.6, carR, 0, Math.PI * 2);
          ctx.arc(frenBaseX + carR * 1.6, frenBotY - carR * 0.6, carR, 0, Math.PI * 2);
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
  const restBodyBaseY = Math.min(floorEdgeY, Math.max(bodyCrestY + 3.0, bottomY + 1.4));
  // Smooth continuous interpolation between grounded floor base and elevated ventral base (eliminates frame jump!)
  const bodyBaseY = restBodyBaseY + (underCenterY - restBodyBaseY) * raiseBlend;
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
        (1 - upReach) * 0.05 -
        lateral * 0.14 -
        Math.max(0, 0.45 - tipFront) * 0.18
    );
  const tipDepth = Math.max(2.6, Math.min(cavityH * 0.42, mouthSpan * 0.13 * tc.lengthScale));
  const tipRearY =
    isTipRaised
      ? Math.min(bodyBaseY, tipApexY + tipDepth)
      : Math.max(bodyTopY + 1.0, tipApexY - tipDepth * 0.55);
  const tipShoulderFactor = 0.44 - sharp * 0.28;

  // Compute unified lateral silhouette bounds
  const bodyHalfLW = bodyW * 0.48 * leftSideScale;
  const bodyHalfRW = bodyW * 0.48 * rightSideScale;
  const uniHalfW = Math.max(bodyW * 0.48, tipWidth * 0.50);
  const dorsalVisibleTopY = isTipRaised
    ? bodyTopY + (Math.min(bodyTopY, tipApexY - sharp * 0.8) - bodyTopY) * raiseBlend
    : bodyTopY;
  const restBotY = Math.max(bodyBaseY, tipApexY + 1.2 + sharp * 0.9);
  const raisedBotY = Math.max(bodyBaseY, tipRearY);
  const dorsalVisibleBotY = restBotY + (raisedBotY - restBotY) * raiseBlend;

  // 3D Lateral & Ventral Thickness Skirt (tongueThickness) fades out smoothly with restBlend as tip lifts
  if (restBlend > 0.04 && mouthStyle !== 'beak' && openness > 0.22 && cavityH > 4.8 && thicknessWeight > 0.14) {
    const skirtVis = vis * restBlend;
    const skirtDropPx = Math.max(
      1.2,
      Math.min(cavityH * 0.16, mouthSpan * 0.044 * thicknessWeight)
    );
    const antWaistY = bodyTopY + Math.max(1.5, (dorsalVisibleBotY - bodyTopY) * 0.36);
    const antRimY = Math.min(safeClampBotY, Math.max(bodyTopY + 1.8, tipApexY + 0.6 + sharp * 0.9));
    const skirtApexY = Math.min(safeClampBotY + 0.8, Math.max(antRimY + 0.8, antRimY + skirtDropPx));
    const skirtSideW = Math.max(tipWidth * 0.50, uniHalfW * (0.90 - uGroovePinch * 0.35));
    const skirtSideLW = skirtSideW * leftSideScale;
    const skirtSideRW = skirtSideW * rightSideScale;
    const skirtSideY = Math.min(skirtApexY - 0.3, antWaistY + skirtDropPx * 0.45);
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(-skirtSideLW + tipMidX * 0.4, antWaistY);
    ctx.bezierCurveTo(
      -skirtSideLW * 0.78 + tipMidX * 0.5,
      skirtSideY,
      -tipWidth * 0.32 * leftSideScale + tipMidX,
      skirtApexY,
      tipMidX,
      skirtApexY
    );
    ctx.bezierCurveTo(
      tipWidth * 0.32 * rightSideScale + tipMidX,
      skirtApexY,
      skirtSideRW * 0.78 + tipMidX * 0.5,
      skirtSideY,
      skirtSideRW + tipMidX * 0.4,
      antWaistY
    );
    ctx.quadraticCurveTo(tipMidX * 0.5, antRimY - 1.0, -skirtSideLW + tipMidX * 0.4, antWaistY);
    ctx.closePath();
    if (tongueStyle === 'anime-flat') {
      ctx.fillStyle = `rgba(${Math.round(rRoot * 0.76)}, ${Math.round(gRoot * 0.64)}, ${Math.round(bRoot * 0.70)}, ${(0.96 * skirtVis).toFixed(3)})`;
    } else {
      const skirtGrad = ctx.createLinearGradient(0, antRimY - 0.4, 0, skirtApexY + 0.4);
      skirtGrad.addColorStop(0, `rgba(${Math.round(rBody * 0.72)}, ${Math.round(gBody * 0.56)}, ${Math.round(bBody * 0.62)}, ${(0.98 * skirtVis).toFixed(3)})`);
      skirtGrad.addColorStop(1, `rgba(${Math.round(rRoot * 0.52)}, ${Math.round(gRoot * 0.40)}, ${Math.round(bRoot * 0.46)}, ${(0.99 * skirtVis).toFixed(3)})`);
      ctx.fillStyle = skirtGrad;
    }
    ctx.fill();
    ctx.restore();
  }

  // Unified Muscular Dorsum (posterior lateral shoulders sweeping organically to anterior apex)
  ctx.save();
  ctx.beginPath();
  if (mouthStyle === 'beak') {
    const beakApexY = isTipRaised
      ? Math.max(bodyTopY, tipApexY) + (Math.min(bodyTopY, tipApexY) - Math.max(bodyTopY, tipApexY)) * raiseBlend
      : Math.max(bodyTopY, tipApexY);
    ctx.moveTo(-bodyW * 0.46 * leftSideScale, bodyBaseY);
    ctx.quadraticCurveTo(bodyMidX, beakApexY, bodyW * 0.46 * rightSideScale, bodyBaseY);
    ctx.quadraticCurveTo(bodyMidX * 0.5, underCenterY, -bodyW * 0.46 * leftSideScale, bodyBaseY);
  } else {
    // Single unified continuous bezier morph from resting forward-sloping dorsum to raised/curled alveolar arch
    // Eliminates the previous hard topology flip at raiseBlend === 0.5!
    const restShoulderW = bodyW * (0.43 + bladeReach * 0.04 - sharp * 0.06 - uGroovePinch * 0.30);
    const raisedShoulderW = bodyW * (0.38 + bladeReach * 0.05 - curlDrive * 0.04);
    const shoulderW = restShoulderW + (raisedShoulderW - restShoulderW) * raiseBlend;
    const restShoulderY = bodyTopY + cavityH * (0.045 + (1 - effectiveLift) * 0.03) * (1 - oTongueFlatten * 0.42);
    const raisedShoulderY = bodyTopY + cavityH * 0.04;
    const shoulderY = restShoulderY + (raisedShoulderY - restShoulderY) * raiseBlend;
    const marginY = bodyTopY + Math.max(1.5, (dorsalVisibleBotY - bodyTopY) * 0.34);
    const waistW = uniHalfW * (0.94 - sharp * 0.16 - uGroovePinch * 0.42);
    ctx.moveTo(-bodyHalfLW, bodyBaseY);
    ctx.bezierCurveTo(
      -bodyHalfLW * 0.96,
      shoulderY,
      -shoulderW * leftSideScale + bodyMidX,
      bodyTopY,
      bodyMidX,
      bodyTopY
    );
    ctx.bezierCurveTo(
      shoulderW * rightSideScale + bodyMidX,
      bodyTopY,
      bodyHalfRW * 0.96,
      shoulderY,
      bodyHalfRW,
      bodyBaseY
    );
    if (effFork > 0.04 && raiseBlend < 0.85) {
      const forkSpan = Math.max(1.2, dorsalVisibleBotY - marginY);
      const forkCleftY = tipApexY - Math.max(0.8, forkSpan * Math.min(0.62, 0.16 + effFork * 0.44));
      const prongX = tipWidth * (0.26 - sharp * 0.06);
      const forkApexY = tipApexY + (underCenterY - tipApexY) * raiseBlend;
      ctx.quadraticCurveTo(tipWidth * 0.45 * rightSideScale + tipMidX, forkApexY + 0.5, tipMidX + prongX * rightSideScale, forkApexY + 1.0);
      ctx.quadraticCurveTo(tipMidX + prongX * 0.35 * rightSideScale, forkCleftY, tipMidX, forkCleftY);
      ctx.quadraticCurveTo(tipMidX - prongX * 0.35 * leftSideScale, forkCleftY, tipMidX - prongX * leftSideScale, forkApexY + 1.0);
      ctx.quadraticCurveTo(-tipWidth * 0.45 * leftSideScale + tipMidX, forkApexY + 0.5, -bodyHalfLW, bodyBaseY);
    } else {
      const restApexY = Math.min(safeClampBotY, Math.max(bodyTopY + 1.8, tipApexY + 0.6 + sharp * 0.9));
      const restCtrlY = Math.max(marginY, restApexY - (restApexY - marginY) * (0.18 + sharp * 0.22));
      const restCtrlX = waistW;
      const restEndCtrlX = tipWidth * tipShoulderFactor;
      const morphApexY = restApexY + (underCenterY - restApexY) * raiseBlend;
      const morphCtrlY = restCtrlY + (underCenterY - restCtrlY) * raiseBlend;
      const morphCtrlXR = restCtrlX + (bodyHalfRW * 0.45 - restCtrlX) * raiseBlend;
      const morphCtrlXL = restCtrlX + (bodyHalfLW * 0.45 - restCtrlX) * raiseBlend;
      const morphEndXR = restEndCtrlX + (bodyMidX * 0.35 + tipWidth * 0.12 - restEndCtrlX) * raiseBlend;
      const morphEndXL = restEndCtrlX + (-bodyMidX * 0.35 + tipWidth * 0.12 - restEndCtrlX) * raiseBlend;
      const morphTipX = tipMidX + (bodyMidX * 0.5 - tipMidX) * raiseBlend;
      ctx.bezierCurveTo(
        morphCtrlXR * rightSideScale + morphTipX * 0.5,
        morphCtrlY,
        morphEndXR * rightSideScale + morphTipX,
        morphApexY,
        morphTipX,
        morphApexY
      );
      ctx.bezierCurveTo(
        -morphEndXL * leftSideScale + morphTipX,
        morphApexY,
        -morphCtrlXL * leftSideScale + morphTipX * 0.5,
        morphCtrlY,
        -bodyHalfLW,
        bodyBaseY
      );
    }
  }
  ctx.closePath();

  if (tongueStyle === 'anime-flat') {
    ctx.fillStyle = `rgba(${rBody}, ${gBody}, ${bBody}, ${0.98 * vis})`;
  } else {
    const bodyGrad = ctx.createLinearGradient(0, dorsalVisibleTopY, 0, dorsalVisibleBotY);
    const rb = raiseBlend;
    const stop0R = Math.round(rRoot * 0.82 + (rBody - rRoot * 0.82) * rb);
    const stop0G = Math.round(gRoot * 0.74 + (gBody - gRoot * 0.74) * rb);
    const stop0B = Math.round(bRoot * 0.78 + (bBody - bRoot * 0.78) * rb);
    const stopMidPos = 0.42 + (0.58 - 0.42) * rb;
    const stopMidR = Math.round(rBody + (rBody * 0.84 - rBody) * rb);
    const stopMidG = Math.round(gBody + (gBody * 0.75 - gBody) * rb);
    const stopMidB = Math.round(bBody + (bBody * 0.78 - bBody) * rb);
    const stop1R = Math.round(rTip + (rRoot * 0.78 - rTip) * rb);
    const stop1G = Math.round(gTip + (gRoot * 0.70 - gTip) * rb);
    const stop1B = Math.round(bTip + (bRoot * 0.74 - bTip) * rb);
    bodyGrad.addColorStop(0, `rgba(${stop0R}, ${stop0G}, ${stop0B}, ${(0.99 - 0.01 * rb) * vis})`);
    bodyGrad.addColorStop(stopMidPos, `rgba(${stopMidR}, ${stopMidG}, ${stopMidB}, ${0.99 * vis})`);
    bodyGrad.addColorStop(1, `rgba(${stop1R}, ${stop1G}, ${stop1B}, ${0.99 * vis})`);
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
    if (restBlend > 0.04 && openness > 0.16) {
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
      const sssAlpha = Math.min(0.24, (0.14 + effProt * 0.08) * retractShade * vis * restBlend);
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
      bladeReach * 0.42,
      groove * 1.15
    );
    if (troughFactor > 0.10 && (upReach < 0.42 || groove > 0.35)) {
      const troughGrad = ctx.createLinearGradient(-bodyW * 0.34 + troughCenterX, 0, bodyW * 0.34 + troughCenterX, 0);
      troughGrad.addColorStop(0, 'rgba(0, 0, 0, 0)');
      troughGrad.addColorStop(0.26, `rgba(${tHighRgb[0]}, ${tHighRgb[1]}, ${tHighRgb[2]}, ${0.11 * troughFactor * tc.sheenIntensity * vis})`);
      troughGrad.addColorStop(0.5, `rgba(${tSulcusRgb[0]}, ${tSulcusRgb[1]}, ${tSulcusRgb[2]}, ${0.36 * troughFactor * Math.max(0.45, tc.sulcusDepth) * vis})`);
      troughGrad.addColorStop(0.74, `rgba(${tHighRgb[0]}, ${tHighRgb[1]}, ${tHighRgb[2]}, ${0.10 * troughFactor * tc.sheenIntensity * vis})`);
      troughGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = troughGrad;
      ctx.fillRect(-bodyW * 0.36 + troughCenterX, dorsalVisibleTopY, bodyW * 0.72, dorsalVisibleBotY - dorsalVisibleTopY + 2);
    }

    // Natural velvety mucosal dorsal coating (slightly paler pink center transitioning to moister coral-rose lateral margins)
    if (tongueStyle === 'anatomical' && restBlend > 0.08 && openness > 0.16 && cavityH > 6.2) {
      const coatR = Math.max(2.0, bodyW * 0.30);
      const coatY = bodyTopY + (dorsalVisibleBotY - bodyTopY) * 0.46;
      const coatGrad = ctx.createRadialGradient(
        bodyMidX * 0.6 + yawInteriorShift * 0.35,
        coatY,
        Math.max(0.4, coatR * 0.12),
        bodyMidX * 0.6 + yawInteriorShift * 0.35,
        coatY,
        coatR
      );
      const coatAlpha = Math.min(0.18, 0.15 * restBlend * retractShade * vis);
      coatGrad.addColorStop(
        0,
        `rgba(${Math.min(252, rTip + 24)}, ${Math.min(226, gTip + 26)}, ${Math.min(226, bTip + 26)}, ${coatAlpha.toFixed(3)})`
      );
      coatGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = coatGrad;
      ctx.fillRect(-bodyW * 0.48 + bodyMidX, dorsalVisibleTopY, bodyW * 0.96, dorsalVisibleBotY - dorsalVisibleTopY);
    }

    // Organic zero-allocation velvety filiform & anterior-enriched fungiform papilla micro-texture
    if (
      (tongueStyle === 'anatomical' || tongueStyle === 'cute-round') &&
      restBlend > 0.06 &&
      cavityH > 6.4 &&
      openness > 0.15
    ) {
      const pSpanY = Math.max(2.0, dorsalVisibleBotY - bodyTopY - 2.0);
      const pStartY = bodyTopY + pSpanY * 0.16;
      const baseDotR = Math.max(0.30, Math.min(0.84, mouthSpan * 0.0056));
      const papAlpha = (tongueStyle === 'anatomical' ? 0.145 : 0.09) * vis * restBlend * retractShade;
      const sampleCount = tongueStyle === 'anatomical' ? 40 : 16;
      for (let i = 0; i < sampleCount; i++) {
        // Deterministic integer hash mix (zero heap allocations)
        const h1 = (((i + 1) * 2654435761) >>> 0) / 4294967296;
        const h2 = (((i * 7 + 3) * 2246822519) >>> 0) / 4294967296;
        const h3 = (((i * 13 + 11) * 3266489917) >>> 0) / 4294967296;
        const rawU = h1 * 2 - 1;
        const sideSignU = rawU >= 0 ? 1 : -1;
        const uMag = 0.08 + Math.abs(rawU) * 0.72;
        const vFrac = Math.pow(h2, 0.78);
        const taperW = bodyW * (0.45 - vFrac * 0.12);
        const px = troughCenterX * (1 - vFrac * 0.35) + tipMidX * (vFrac * 0.35) + sideSignU * uMag * taperW;
        const py = pStartY + vFrac * pSpanY * 0.76;
        const dotR = baseDotR * (0.48 + 0.72 * h3);
        // Fungiform taste buds naturally concentrate more toward the anterior tip & lateral margins
        const isFungiform = h3 + vFrac * 0.22 + uMag * 0.10 > 0.72;
        const alphaMul = isFungiform ? 0.58 + 0.42 * h3 : 0.48 + 0.48 * (1 - h3);
        ctx.fillStyle = isFungiform
          ? `rgba(${Math.min(255, rTip + 26)}, ${Math.min(216, gTip + 6)}, ${Math.min(216, bTip + 6)}, ${(papAlpha * alphaMul).toFixed(3)})`
          : `rgba(${tSulcusRgb[0]}, ${tSulcusRgb[1]}, ${tSulcusRgb[2]}, ${(papAlpha * alphaMul).toFixed(3)})`;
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

    // Dynamic upper-incisor cast shadow tracking teethEdgeY to ground the anterior tongue behind the upper arch
    if (hasUpperArch && mouthStyle === 'lips' && openness > 0.12 && teethEdgeY < dorsalVisibleBotY - 1.0) {
      const incY0 = Math.max(dorsalVisibleTopY - 1.0, teethEdgeY - 0.8);
      const incH = Math.max(2.2, Math.min(6.4, cavityH * 0.18 + closedTeethFactor * 2.2));
      const incAlpha = Math.min(0.42, (0.18 + closedTeethFactor * 0.22 + smooth01(0.12, 0.42, openness) * 0.08) * vis);
      const incSpanW = Math.min(uniHalfW * 0.92, mouthSpan * 0.34);
      const incGrad = ctx.createLinearGradient(0, incY0, 0, incY0 + incH);
      incGrad.addColorStop(0, `rgba(14, 2, 5, ${incAlpha.toFixed(3)})`);
      incGrad.addColorStop(0.55, `rgba(22, 4, 9, ${(incAlpha * 0.42).toFixed(3)})`);
      incGrad.addColorStop(1, 'rgba(22, 4, 9, 0)');
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(-incSpanW + bodyMidX * 0.3, incY0);
      ctx.lineTo(incSpanW + bodyMidX * 0.3, incY0);
      ctx.quadraticCurveTo(bodyMidX * 0.3, incY0 + incH * 1.15, -incSpanW + bodyMidX * 0.3, incY0);
      ctx.closePath();
      ctx.fillStyle = incGrad;
      ctx.fill();
      ctx.restore();
    }
  }

  // Curved lower-incisor lingual horseshoe ambient shadow matching real mandibular dental arch
  if (mouthStyle === 'lips' && restBlend > 0.08 && dorsalVisibleBotY > lowerTeethCrownY - 1.4) {
    const lingH = Math.max(2.0, Math.min(5.6, bottomY - lowerTeethCrownY + 2.6));
    const archY = dorsalVisibleBotY - lingH;
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(-uniHalfW * 1.15, dorsalVisibleBotY + 2.0);
    ctx.lineTo(uniHalfW * 1.15, dorsalVisibleBotY + 2.0);
    ctx.lineTo(uniHalfW * 1.15, archY - lingH * 0.35);
    ctx.quadraticCurveTo(tipMidX * 0.5, archY + lingH * 0.65, -uniHalfW * 1.15, archY - lingH * 0.35);
    ctx.closePath();
    const lingShadow = ctx.createLinearGradient(0, archY, 0, dorsalVisibleBotY + 1.2);
    lingShadow.addColorStop(0, 'rgba(20, 4, 8, 0)');
    lingShadow.addColorStop(1, `rgba(22, 4, 8, ${(0.40 * restBlend * vis).toFixed(3)})`);
    ctx.fillStyle = lingShadow;
    ctx.fill();
    ctx.restore();

    // Subtle bilateral mandibular molar AO & posterior scalloped edge depth on wide-open vowels
    if (tongueStyle !== 'anime-flat' && openness > 0.28 && cavityH > 7.5) {
      const sideAO = Math.min(0.28, smooth01(0.28, 0.72, openness) * 0.28) * restBlend * vis;
      ctx.strokeStyle = `rgba(22, 4, 8, ${sideAO.toFixed(3)})`;
      ctx.lineWidth = Math.max(1.2, bodyW * 0.045);
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-bodyHalfLW * 0.90, bodyTopY + cavityH * 0.26);
      ctx.quadraticCurveTo(-bodyHalfLW * 0.92, (bodyTopY + dorsalVisibleBotY) * 0.58, -tipWidth * 0.44 + tipMidX * 0.4, dorsalVisibleBotY - 1.2);
      ctx.moveTo(bodyHalfRW * 0.90, bodyTopY + cavityH * 0.26);
      ctx.quadraticCurveTo(bodyHalfRW * 0.92, (bodyTopY + dorsalVisibleBotY) * 0.58, tipWidth * 0.44 + tipMidX * 0.4, dorsalVisibleBotY - 1.2);
      ctx.stroke();
    }
  }

  // Real upper-incisor bite/contact indentation shadow across interdentally protruding blade ("TH")
  if (mouthStyle === 'lips' && effProt > 0.20 && hasUpperArch) {
    const biteAlpha = Math.min(0.52, (effProt - 0.20) * 0.68) * vis;
    const biteY = Math.max(dorsalVisibleTopY, Math.min(dorsalVisibleBotY - 0.8, teethEdgeY));
    const biteGrad = ctx.createLinearGradient(0, biteY - 1.2, 0, biteY + 2.8);
    biteGrad.addColorStop(0, `rgba(14, 2, 5, ${(biteAlpha * 0.96).toFixed(3)})`);
    biteGrad.addColorStop(0.52, `rgba(24, 4, 9, ${(biteAlpha * 0.45).toFixed(3)})`);
    biteGrad.addColorStop(1, 'rgba(24, 4, 9, 0)');
    ctx.fillStyle = biteGrad;
    ctx.fillRect(-tipWidth * 0.72 + tipMidX, biteY - 1.2, tipWidth * 1.44, 4.0);
  }

  // Median Lingual Sulcus (舌中沟) + Curvature-Tracking Dorsolateral Salivary Sheen & Specular Glints
  if (curlDrive < 0.45 && mouthStyle !== 'beak') {
    const sulcusAlpha =
      (tongueStyle === 'anime-flat' ? 0.20 : 0.32) * tc.sulcusDepth *
      Math.max(0, 1 - curlDrive * 1.6) * (1 + groove * 1.8) * vis;
    const sulcusStartX = bodyMidX + yawInteriorShift * 0.55;
    if (sulcusAlpha > 0.01) {
      const sTopY = bodyTopY + cavityH * 0.05;
      const sBotRestY = Math.min(bottomY - 0.6, tipApexY - 1.7);
      const sBotRaisedY = Math.min(bottomY - 0.8, bodyBaseY - 1.2);
      const sBotY = sBotRestY + (sBotRaisedY - sBotRestY) * raiseBlend;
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

        // S/Z sibilant central air-channel groove flanking wet ridge highlights
        if (groove > 0.30 && tongueStyle !== 'anime-flat') {
          const ridgeOff = Math.max(1.2, bodyW * 0.075);
          const ridgeAlpha = Math.min(0.32, (groove - 0.30) * 0.55 * tc.sheenIntensity) * vis;
          ctx.strokeStyle = `rgba(${tHighRgb[0]}, ${tHighRgb[1]}, ${tHighRgb[2]}, ${ridgeAlpha.toFixed(3)})`;
          ctx.lineWidth = Math.max(0.65, mouthSpan * 0.011);
          ctx.beginPath();
          ctx.moveTo(sulcusStartX - ridgeOff, sTopY + 0.6);
          ctx.quadraticCurveTo(sulcusCtrlX - ridgeOff * 0.85, (sTopY + sBotY) * 0.5, sulcusEndX - ridgeOff * 0.55, sBotY - 0.4);
          ctx.moveTo(sulcusStartX + ridgeOff, sTopY + 0.6);
          ctx.quadraticCurveTo(sulcusCtrlX + ridgeOff * 0.85, (sTopY + sBotY) * 0.5, sulcusEndX + ridgeOff * 0.55, sBotY - 0.4);
          ctx.stroke();
        }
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
      const ribbonY1Rest = Math.max(ribbonY0 + 1.8, tipApexY - Math.max(1.4, cavityH * 0.07));
      const ribbonY1Raised = Math.min(bodyBaseY - 1.0, ribbonY0 + Math.max(2.0, cavityH * 0.16));
      const ribbonY1 = ribbonY1Rest + (ribbonY1Raised - ribbonY1Rest) * raiseBlend;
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

        // Subtle anterior-inferior salivary pooling meniscus & broken lateral margin wet beads
        if (restBlend > 0.14 && cavityH > 7.2 && tongueStyle === 'anatomical') {
          const poolAlpha = Math.min(0.28, restBlend * 0.24 * tc.sheenIntensity) * vis;
          const poolY = Math.min(dorsalVisibleBotY - 0.8, lowerTeethCrownY + 0.6);
          if (poolY > bodyTopY + cavityH * 0.38) {
            ctx.strokeStyle = `rgba(255, 244, 246, ${poolAlpha.toFixed(3)})`;
            ctx.lineWidth = Math.max(0.55, mouthSpan * 0.0068);
            ctx.beginPath();
            ctx.moveTo(-tipWidth * 0.26 + tipMidX, poolY - 0.4);
            ctx.quadraticCurveTo(tipMidX, poolY + 0.55, tipWidth * 0.26 + tipMidX, poolY - 0.4);
            ctx.stroke();
          }
          ctx.fillStyle = `rgba(255, 245, 247, ${(poolAlpha * 0.85).toFixed(3)})`;
          for (let bi = 0; bi < 4; bi++) {
            const side = bi < 2 ? -1 : 1;
            const bFrac = 0.28 + (bi % 2) * 0.26;
            const bx = side * bodyW * (0.35 - bFrac * 0.08) + bodyMidX * 0.4;
            const by = bodyTopY + (dorsalVisibleBotY - bodyTopY) * bFrac;
            ctx.beginPath();
            ctx.ellipse(bx, by, Math.max(0.45, bodyW * 0.015), Math.max(0.32, cavityH * 0.012), side * 0.28, 0, Math.PI * 2);
            ctx.fill();
          }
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

  // Soft blade overhang occlusion & resting tip highlight (smoothly crossfaded with restBlend)
  if (restBlend > 0.04) {
    const restVis = vis * restBlend;
    if (bladeReach > 0.2) {
      const bladeAlpha = Math.min(1, bladeReach / 0.65) * restVis;
      const bladeGrad = ctx.createLinearGradient(0, tipApexY - 3, 0, tipApexY + 2.2);
      bladeGrad.addColorStop(0, `rgba(20, 4, 8, ${(0.30 * bladeAlpha).toFixed(3)})`);
      bladeGrad.addColorStop(1, 'rgba(20, 4, 8, 0)');
      ctx.fillStyle = bladeGrad;
      ctx.fillRect(-tipWidth * 0.6 + tipMidX, tipApexY - 3, tipWidth * 1.2, 5.2);
    }

    const tipSheenAlpha =
      ((tongueStyle === 'cute-round' || tongueStyle === 'anime-flat' || tongueStyle === 'heart' ? 0.22 : 0.14) +
        effProt * 0.06) *
      tc.sheenIntensity *
      retractShade *
      restVis;
    if (tipSheenAlpha > 0.008) {
      ctx.fillStyle = `rgba(${tHighRgb[0]}, ${tHighRgb[1]}, ${tHighRgb[2]}, ${Math.min(0.75, tipSheenAlpha).toFixed(3)})`;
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
      ((tongueStyle === 'anime-flat' ? 0.56 : 0.13) * restVis).toFixed(3)
    })`;
    ctx.lineWidth = tongueStyle === 'anime-flat' ? 1.1 : 0.72;
    ctx.stroke();
  }

  ctx.restore();
  ctx.restore();

  // -------------------------------------------------------------------------
  // PART 3 (Raised / Curled Mode): Upturned Anterior Blade + Ventral Sublingual Anatomy
  // Continuously crossfaded by raiseBlend so d/t/n/l and zh/ch/sh/r never pop or look pasted on!
  // -------------------------------------------------------------------------
  if (isTipRaised) {
    const tipVis = vis * raiseBlend;
    ctx.save();
    ctx.beginPath();
    if (effFork > 0.04) {
      const forkCleftY = tipApexY + Math.max(1.0, (tipRearY - tipApexY) * Math.min(0.68, 0.18 + effFork * 0.48));
      const prongX = tipWidth * (0.26 - sharp * 0.06);
      ctx.moveTo(-tipWidth * 0.48 * leftSideScale, tipRearY);
      ctx.quadraticCurveTo(-tipWidth * (0.40 - sharp * 0.08) * leftSideScale + tipMidX, tipApexY + 1.0, tipMidX - prongX * leftSideScale, tipApexY - 0.5);
      ctx.quadraticCurveTo(tipMidX - prongX * 0.35 * leftSideScale, forkCleftY, tipMidX, forkCleftY);
      ctx.quadraticCurveTo(tipMidX + prongX * 0.35 * rightSideScale, forkCleftY, tipMidX + prongX * rightSideScale, tipApexY - 0.5);
      ctx.quadraticCurveTo(tipWidth * (0.40 - sharp * 0.08) * rightSideScale + tipMidX, tipApexY + 1.0, tipWidth * 0.48 * rightSideScale, tipRearY);
      ctx.quadraticCurveTo(tipMidX * 0.4, Math.min(underCenterY, tipRearY + 1.5), -tipWidth * 0.48 * leftSideScale, tipRearY);
    } else {
      ctx.moveTo(-tipWidth * 0.52 * leftSideScale, tipRearY);
      ctx.bezierCurveTo(
        -tipWidth * (0.5 - sharp * 0.12) * leftSideScale,
        tipApexY + (tipRearY - tipApexY) * (0.18 + sharp * 0.22),
        -tipWidth * tipShoulderFactor * leftSideScale + tipMidX,
        tipApexY,
        tipMidX,
        tipApexY - sharp * 0.8
      );
      ctx.bezierCurveTo(
        tipWidth * tipShoulderFactor * rightSideScale + tipMidX,
        tipApexY,
        tipWidth * (0.5 - sharp * 0.12) * rightSideScale,
        tipApexY + (tipRearY - tipApexY) * (0.18 + sharp * 0.22),
        tipWidth * 0.52 * rightSideScale,
        tipRearY
      );
      ctx.quadraticCurveTo(tipMidX * 0.4, Math.min(underCenterY, tipRearY + 1.5), -tipWidth * 0.52 * leftSideScale, tipRearY);
    }
    ctx.closePath();

    if (tongueStyle === 'anime-flat') {
      ctx.fillStyle = `rgba(${rTip}, ${gTip}, ${bTip}, ${(0.98 * tipVis).toFixed(3)})`;
    } else {
      const tipGrad = ctx.createLinearGradient(0, tipApexY, 0, Math.max(tipApexY + 1, tipRearY) + 1);
      tipGrad.addColorStop(0, `rgba(${rTip}, ${gTip}, ${bTip}, ${(0.98 * tipVis).toFixed(3)})`);
      tipGrad.addColorStop(0.54, `rgba(${rBody}, ${gBody}, ${bBody}, ${(0.94 * tipVis).toFixed(3)})`);
      tipGrad.addColorStop(
        0.84,
        `rgba(${Math.round(rBody * 0.82)}, ${Math.round(gBody * 0.70)}, ${Math.round(bBody * 0.75)}, ${(0.58 * tipVis).toFixed(3)})`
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

    // Soft curved fold roll shading right below upturned anterior border (makes tip bend smoothly like muscle!)
    if (tongueStyle !== 'anime-flat' && mouthStyle !== 'beak') {
      const rollH = Math.max(1.8, Math.min(5.0, (tipRearY - tipApexY) * 0.34));
      const rollGrad = ctx.createLinearGradient(0, tipApexY, 0, tipApexY + rollH);
      rollGrad.addColorStop(0, `rgba(${Math.min(255, rTip + 18)}, ${Math.min(220, gTip + 10)}, ${Math.min(214, bTip + 6)}, ${(0.28 * tipVis).toFixed(3)})`);
      rollGrad.addColorStop(0.6, 'rgba(0, 0, 0, 0)');
      rollGrad.addColorStop(1, `rgba(60, 14, 22, ${(0.22 * tipVis).toFixed(3)})`);
      ctx.fillStyle = rollGrad;
      ctx.fillRect(-tipWidth * 0.6 * leftSideScale + tipMidX, tipApexY - 0.5, tipWidth * 1.2 * (leftSideScale + rightSideScale) * 0.5, rollH + 1.0);
    }

    if (mouthStyle !== 'beak' && curlDrive > 0.20 && cavityH > 5.2) {
      const curlAlpha = Math.min(1, (curlDrive - 0.20) / 0.50) * tipVis;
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

      // Soft warm ventral bounce rim along the curled underside margin for translucent 3D depth
      if (tongueStyle !== 'anime-flat' && cavityH > 6.4) {
        ctx.strokeStyle = `rgba(${Math.min(255, rTip + 22)}, ${Math.min(188, gTip + 8)}, ${Math.min(194, bTip + 10)}, ${(0.24 * curlAlpha).toFixed(3)})`;
        ctx.lineWidth = Math.max(0.75, mouthSpan * 0.010);
        ctx.beginPath();
        ctx.moveTo(-tipWidth * 0.30 + tipMidX * 0.7, Math.min(underCenterY - 0.5, underMidY + underH * 0.46));
        ctx.quadraticCurveTo(tipMidX * 0.65, Math.min(underCenterY - 0.2, underMidY + underH * 0.64), tipWidth * 0.30 + tipMidX * 0.7, Math.min(underCenterY - 0.5, underMidY + underH * 0.46));
        ctx.stroke();
      }
    }

    if (upReach > 0.40) {
      const contactAlpha = Math.min(0.40, (upReach - 0.40) * 0.62) * tipVis;
      const palContactGrad = ctx.createLinearGradient(0, tipApexY - 0.6, 0, tipApexY + 2.6);
      palContactGrad.addColorStop(0, `rgba(18, 3, 6, ${contactAlpha.toFixed(3)})`);
      palContactGrad.addColorStop(1, 'rgba(18, 3, 6, 0)');
      ctx.fillStyle = palContactGrad;
      ctx.fillRect(-tipWidth * 0.6 + tipMidX, tipApexY - 0.6, tipWidth * 1.2, 3.2);

      // Subtle wet saliva meniscus sheen right below the alveolar/palatal contact shadow
      if (tongueStyle !== 'anime-flat' && cavityH > 6.2) {
        const menAlpha = Math.min(0.32, (upReach - 0.40) * 0.50 * tc.sheenIntensity) * tipVis;
        ctx.strokeStyle = `rgba(255, 244, 246, ${menAlpha.toFixed(3)})`;
        ctx.lineWidth = Math.max(0.55, Math.min(1.15, mouthSpan * 0.008));
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(-tipWidth * 0.24 + tipMidX, tipApexY + 1.55);
        ctx.quadraticCurveTo(tipMidX, tipApexY + 0.85, tipWidth * 0.24 + tipMidX, tipApexY + 1.55);
        ctx.stroke();
      }
    }

    const tipSheenAlpha =
      ((tongueStyle === 'cute-round' || tongueStyle === 'anime-flat' || tongueStyle === 'heart' ? 0.22 : 0.14) +
        effectiveLift * 0.06 +
        effProt * 0.05) *
      tc.sheenIntensity *
      retractShade *
      tipVis;
    if (tipSheenAlpha > 0.008) {
      ctx.fillStyle = `rgba(${tHighRgb[0]}, ${tHighRgb[1]}, ${tHighRgb[2]}, ${Math.min(0.75, tipSheenAlpha).toFixed(3)})`;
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
      ((tongueStyle === 'anime-flat' ? 0.56 : 0.16) * tipVis).toFixed(3)
    })`;
    ctx.lineWidth = tongueStyle === 'anime-flat' ? 1.1 : 0.78;
    ctx.lineCap = 'round';
    ctx.beginPath();
    if (effFork > 0.04) {
      const forkCleftY = tipApexY + Math.max(1.0, (tipRearY - tipApexY) * Math.min(0.68, 0.18 + effFork * 0.48));
      const prongX = tipWidth * (0.26 - sharp * 0.06);
      ctx.moveTo(-tipWidth * 0.48 * leftSideScale, tipRearY);
      ctx.quadraticCurveTo(-tipWidth * (0.40 - sharp * 0.08) * leftSideScale + tipMidX, tipApexY + 1.0, tipMidX - prongX * leftSideScale, tipApexY - 0.5);
      ctx.quadraticCurveTo(tipMidX - prongX * 0.35 * leftSideScale, forkCleftY, tipMidX, forkCleftY);
      ctx.quadraticCurveTo(tipMidX + prongX * 0.35 * rightSideScale, forkCleftY, tipMidX + prongX * rightSideScale, tipApexY - 0.5);
      ctx.quadraticCurveTo(tipWidth * (0.40 - sharp * 0.08) * rightSideScale + tipMidX, tipApexY + 1.0, tipWidth * 0.48 * rightSideScale, tipRearY);
    } else {
      ctx.moveTo(-tipWidth * 0.52 * leftSideScale, tipRearY);
      ctx.bezierCurveTo(
        -tipWidth * (0.5 - sharp * 0.12) * leftSideScale,
        tipApexY + (tipRearY - tipApexY) * (0.18 + sharp * 0.22),
        -tipWidth * tipShoulderFactor * leftSideScale + tipMidX,
        tipApexY,
        tipMidX,
        tipApexY - sharp * 0.8
      );
      ctx.bezierCurveTo(
        tipWidth * tipShoulderFactor * rightSideScale + tipMidX,
        tipApexY,
        tipWidth * (0.5 - sharp * 0.12) * rightSideScale,
        tipApexY + (tipRearY - tipApexY) * (0.18 + sharp * 0.22),
        tipWidth * 0.52 * rightSideScale,
        tipRearY
      );
    }
    ctx.stroke();

    ctx.restore();
  }
  ctx.restore();
}
