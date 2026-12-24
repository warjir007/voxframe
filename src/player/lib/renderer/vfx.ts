// Avatar VFX and debug overlays (skeleton/lattice/deform meshes).
// Split from lipSyncRenderer.ts (behaviour-preserving modularization).
import { CachedMouthGeometry, MeshBrowLiveState } from './types';
import { MESH_BROW_COLS, NUM_NAT_SAMPLES, evalCatmullRomChainZeroAlloc, sampleBellLut, sortCtrlPointsByU } from './math';
import { _browLinkedEyeCfgScratch, _browLinkedEyeMaskScratch, _browTargetX, _browTargetY, _meshBrowLowerX, _meshBrowLowerY, _meshBrowMidX, _meshBrowMidY, _meshBrowUpperX, _meshBrowUpperY, _meshEyeMaskBezScratch, _tearTrailX, _tearTrailY } from './eye';
import { CHEEK_GRID_NX, CHEEK_GRID_NY, CHEEK_GRID_STRIDE, LIP_LUT_N, LUT_COS_BELL, LUT_JAW_ARCH, MESH_LIP_COLS, _meshLipX, _meshLipY, _meshMouthLive, _natChordX, _natChordY, _natCtrlX, _natCtrlY, _natCurLoV, _natCurUpV, _natHidChordU, _natHidV, _natLoChordU, _natLoV, _natTmpV, _natUpChordU, _natUpV, cheekVertDispU, cheekVertDispV, lutChinDropW, lutLowerArch, lutRestChinV, lutRestInnerBot, lutRestInnerTop, lutRestThickBot, lutRestThickTop, lutUpperArch, resampleNatCurveByU, sampleLipLut } from './mouth';
import { R } from './state';
import { AvatarExpression, AvatarVfxMode, BodyRigState, EyebrowConfig, FaceLandmarks, Point2D } from '../../../core/types';
import { DEFAULT_EYEBROW_CONFIG, computeEyeEllipse, computeEyeMaskBezierInto, getEyeCustomConfigFast, getEyeMotionConfigFast, getEyeNormalizedRadius } from '../../../core/anchorStorage';
import { BodySegRigCache, SolvedArmPose } from '../bodyRigEngine';
import { OcularFrameState } from '../ocularExpression';

export function createMeshBrowLiveState(): MeshBrowLiveState {
  return {
    active: false,
    bInX: 0,
    bInY: 0,
    bPkX: 0,
    bPkY: 0,
    bTlX: 0,
    bTlY: 0,
    effDInnerY: 0,
    effDPeakY: 0,
    effDTailY: 0,
    inwardSign: 1,
    pinchPx: 0,
    lidGuardY: 0,
    safeFloorY: 0,
    eyeRadiusPx: 14,
    sortedCount: 0,
    sortX: new Float32Array(12),
    sortY: new Float32Array(12),
    sortDy: new Float32Array(12),
    sortProj: new Float32Array(12),
  };
}

export const _natStartV = new Float32Array(NUM_NAT_SAMPLES);

export function renderLiveBodySkeletonOverlay(
  ctx: CanvasRenderingContext2D,
  size: number,
  bodyRig: BodyRigState,
  solvedBody: { left: SolvedArmPose; right: SolvedArmPose },
  bodySegCache: BodySegRigCache | null = null
) {
  const px = (pt: { x: number; y: number }) => ({
    x: (pt.x / 1000) * size,
    y: (pt.y / 1000) * size,
  });

  const neck = px(bodyRig.anchors.neck);
  const chest = px(bodyRig.anchors.chestCenter);
  const pelvis = px(bodyRig.anchors.pelvis);

  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  // Diagnostic mask overlay when skeleton debug is enabled (Blue=Protect, Yellow=Feather, Green=ArmMask)
  if (bodySegCache) {
    for (const sideCache of [bodySegCache.leftArm, bodySegCache.rightArm]) {
      if (!sideCache) continue;
      if (sideCache.debugMaskCanvas) {
        ctx.drawImage(sideCache.debugMaskCanvas, sideCache.roiX, sideCache.roiY);
      }
      if (sideCache.torsoPolyPx && sideCache.torsoPolyPx.length >= 3) {
        ctx.save();
        ctx.strokeStyle = 'rgba(59, 130, 246, 0.9)';
        ctx.lineWidth = 1.5;
        ctx.setLineDash([4, 3]);
        ctx.beginPath();
        sideCache.torsoPolyPx.forEach((p, idx) => {
          if (idx === 0) ctx.moveTo(p.x, p.y);
          else ctx.lineTo(p.x, p.y);
        });
        ctx.closePath();
        ctx.stroke();
        ctx.restore();
      }
      if (sideCache.armpitPx) {
        ctx.save();
        ctx.fillStyle = '#facc15';
        ctx.strokeStyle = '#0f172a';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(sideCache.armpitPx.x, sideCache.armpitPx.y, 4, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      }
      if (sideCache.upperArmEdgePx) {
        ctx.save();
        ctx.fillStyle = '#fde047';
        ctx.strokeStyle = '#0f172a';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(sideCache.upperArmEdgePx.x, sideCache.upperArmEdgePx.y, 4, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      }
    }
  }

  // Torso midline bone
  ctx.strokeStyle = 'rgba(167, 139, 250, 0.85)';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(pelvis.x, pelvis.y);
  ctx.lineTo(chest.x, chest.y);
  ctx.lineTo(neck.x, neck.y);
  ctx.stroke();

  const drawArm = (
    solved: SolvedArmPose,
    color: string,
    visible: boolean,
    showHand: boolean
  ) => {
    if (!visible) return;
    const s = px(solved.shoulder);
    const e = px(solved.elbow);
    const w = px(solved.wrist);
    const p = px(solved.palmCenter);

    ctx.strokeStyle = color;
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.moveTo(chest.x, chest.y);
    ctx.lineTo(s.x, s.y);
    ctx.lineTo(e.x, e.y);
    ctx.lineTo(w.x, w.y);
    ctx.lineTo(p.x, p.y);
    ctx.stroke();

    for (const j of [s, e, w]) {
      ctx.fillStyle = '#0f172a';
      ctx.beginPath();
      ctx.arc(j.x, j.y, 4.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = color;
      ctx.lineWidth = 2;
      ctx.stroke();
    }

    if (showHand && solved.handKeypoints) {
      const hk = solved.handKeypoints;
      const chains = [
        [hk.wrist, hk.thumbMcp, hk.thumbPip, hk.thumbDip, hk.thumbTip],
        [hk.wrist, hk.indexMcp, hk.indexPip, hk.indexDip, hk.indexTip],
        [hk.wrist, hk.middleMcp, hk.middlePip, hk.middleDip, hk.middleTip],
        [hk.wrist, hk.ringMcp, hk.ringPip, hk.ringDip, hk.ringTip],
        [hk.wrist, hk.pinkyMcp, hk.pinkyPip, hk.pinkyDip, hk.pinkyTip],
      ];
      ctx.lineWidth = 1.3;
      ctx.strokeStyle = color;
      for (const chain of chains) {
        ctx.beginPath();
        chain.forEach((pt, idx) => {
          const gp = px(pt);
          if (idx === 0) ctx.moveTo(gp.x, gp.y);
          else ctx.lineTo(gp.x, gp.y);
        });
        ctx.stroke();
        for (let i = 1; i < chain.length; i++) {
          const gp = px(chain[i]);
          ctx.fillStyle = i === chain.length - 1 ? '#ffffff' : color;
          ctx.beginPath();
          ctx.arc(gp.x, gp.y, i === chain.length - 1 ? 2.2 : 1.7, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }
  };

  drawArm(
    solvedBody.left,
    'rgba(34, 211, 238, 0.92)',
    bodyRig.partVisibility.leftArm,
    bodyRig.partVisibility.leftHand
  );
  drawArm(
    solvedBody.right,
    'rgba(251, 146, 60, 0.92)',
    bodyRig.partVisibility.rightArm,
    bodyRig.partVisibility.rightHand
  );

  const drawLeg = (
    leg: BodyRigState['anchors']['leftLeg'],
    color: string
  ) => {
    if (!leg || !leg.visible) return;
    const h = px(leg.hip);
    const k = px(leg.knee);
    const a = px(leg.ankle);
    const f = px(leg.footCenter ?? leg.ankle);

    ctx.strokeStyle = color;
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.moveTo(pelvis.x, pelvis.y);
    ctx.lineTo(h.x, h.y);
    ctx.lineTo(k.x, k.y);
    ctx.lineTo(a.x, a.y);
    ctx.lineTo(f.x, f.y);
    ctx.stroke();

    for (const j of [h, k, a]) {
      ctx.fillStyle = '#0f172a';
      ctx.beginPath();
      ctx.arc(j.x, j.y, 4.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = color;
      ctx.lineWidth = 2;
      ctx.stroke();
    }
  };

  drawLeg(bodyRig.anchors.leftLeg, 'rgba(52, 211, 153, 0.9)');
  drawLeg(bodyRig.anchors.rightLeg, 'rgba(244, 114, 182, 0.9)');

  ctx.restore();
}

export function resolveEmotionVfx(expression: AvatarExpression): Exclude<AvatarVfxMode, 'auto-emotion'> {
  switch (expression) {
    case 'joy':
    case 'happy':
      return 'hearts';
    case 'amused':
    case 'trust':
    case 'shy':
      return 'blush-glow';
    case 'angry':
      return 'anger-vein';
    case 'sad':
      return 'teardrops';
    case 'surprise':
    case 'shocked':
      return 'shock-bolts';
    case 'skeptical':
    case 'sarcastic':
    case 'anxious':
    case 'suspicious':
      return 'sweatdrop';
    case 'thoughtful':
    case 'curious':
      return 'thought-bulb';
    case 'confident':
    case 'excited':
    case 'energy':
      return 'stars-aura';
    case 'bored':
    case 'fatigued':
    case 'ashamed':
    case 'neutral':
    default:
      return 'none';
  }
}

export function drawHeartShape(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  size: number
) {
  ctx.beginPath();
  ctx.moveTo(cx, cy + size * 0.35);
  ctx.bezierCurveTo(cx - size * 0.9, cy - size * 0.25, cx - size * 0.65, cy - size * 0.95, cx, cy - size * 0.42);
  ctx.bezierCurveTo(cx + size * 0.65, cy - size * 0.95, cx + size * 0.9, cy - size * 0.25, cx, cy + size * 0.35);
  ctx.closePath();
}

export function drawStarPolygon(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  outerR: number,
  innerR: number,
  points: number,
  rotRad: number
) {
  ctx.beginPath();
  for (let i = 0; i < points * 2; i++) {
    const r = i % 2 === 0 ? outerR : innerR;
    const a = rotRad + (i * Math.PI) / points;
    const px = cx + Math.cos(a) * r;
    const py = cy + Math.sin(a) * r;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
}

export function renderAvatarVfx(
  ctx: CanvasRenderingContext2D,
  vfxMode: AvatarVfxMode,
  expression: AvatarExpression,
  timeSec: number,
  mouthCenterX: number,
  mouthCenterY: number,
  le: { x: number; y: number },
  re: { x: number; y: number },
  chin: { x: number; y: number },
  openness: number,
  eyeContour?: {
    leInner: { x: number; y: number };
    leOuter: { x: number; y: number };
    leTop: { x: number; y: number };
    leBot: { x: number; y: number };
    reInner: { x: number; y: number };
    reOuter: { x: number; y: number };
    reTop: { x: number; y: number };
    reBot: { x: number; y: number };
  },
  skinLuminance = 0.65,
  /** Choreography blush channel 0..1 (curious-shy plan §4); drawn even
   *  when VFX mode is none, max-combined with blush-glow to avoid double. */
  blush = 0,
  blushAnimeLines = false,
  headYawRad = 0
) {
  const activeVfx = vfxMode === 'auto-emotion' ? resolveEmotionVfx(expression) : vfxMode;
  const blushStrength = Math.max(activeVfx === 'blush-glow' ? 1 : 0, Math.min(1, Math.max(0, blush)));
  if (activeVfx === 'none' && blushStrength <= 0.003) return;

  const eyeMidX = (le.x + re.x) * 0.5;
  const eyeMidY = (le.y + re.y) * 0.5;
  const eyeSpan = Math.max(24, Math.hypot(re.x - le.x, re.y - le.y));

  ctx.save();
  if (activeVfx === 'hearts') {
    const heartCount = 9;
    for (let i = 0; i < heartCount; i++) {
      const cycle = (timeSec * 0.52 + i * 0.27) % 1;
      const alpha = Math.sin(cycle * Math.PI) * 0.9;
      const side = i % 2 === 0 ? -1 : 1;
      const spreadX = eyeSpan * (0.58 + ((i * 19) % 7) * 0.08);
      const hx = eyeMidX + side * spreadX + Math.sin(timeSec * 2.4 + i * 1.7) * eyeSpan * 0.1;
      const hy = (mouthCenterY - eyeSpan * 0.15) - cycle * eyeSpan * 1.55;
      const hSize = eyeSpan * (0.14 + (i % 3) * 0.03) * (0.75 + 0.35 * Math.sin(cycle * Math.PI));

      ctx.save();
      ctx.translate(hx, hy);
      ctx.rotate(Math.sin(timeSec * 2.2 + i) * 0.22);
      ctx.translate(-hx, -hy);

      const hGrad = ctx.createRadialGradient(hx - hSize * 0.2, hy - hSize * 0.3, hSize * 0.1, hx, hy, hSize);
      hGrad.addColorStop(0, `rgba(255, 190, 215, ${alpha})`);
      hGrad.addColorStop(0.55, `rgba(244, 63, 94, ${alpha * 0.92})`);
      hGrad.addColorStop(1, `rgba(225, 29, 72, ${alpha * 0.78})`);
      ctx.fillStyle = hGrad;
      drawHeartShape(ctx, hx, hy, hSize);
      ctx.fill();

      ctx.strokeStyle = `rgba(255, 240, 246, ${alpha * 0.75})`;
      ctx.lineWidth = Math.max(1, eyeSpan * 0.018);
      ctx.stroke();
      ctx.restore();
    }
  } else if (activeVfx === 'anger-vein') {
    const pulse = 1 + Math.sin(timeSec * 9.5) * 0.14;
    const vx = re.x + eyeSpan * 0.56;
    const vy = re.y - eyeSpan * 0.48;
    const r = eyeSpan * 0.24 * pulse;

    // Subtle rising frustration steam puffs
    for (let i = 0; i < 3; i++) {
      const pCycle = (timeSec * 0.7 + i * 0.33) % 1;
      const pAlpha = Math.sin(pCycle * Math.PI) * 0.52;
      const px = vx + (i - 1) * eyeSpan * 0.16 + Math.sin(timeSec * 3 + i) * 4;
      const py = vy - eyeSpan * 0.22 - pCycle * eyeSpan * 0.55;
      const pr = eyeSpan * (0.08 + pCycle * 0.12);
      ctx.fillStyle = `rgba(255, 255, 255, ${pAlpha})`;
      ctx.beginPath();
      ctx.arc(px, py, pr, 0, Math.PI * 2);
      ctx.fill();
    }

    // Crisp 4-quadrant anime cross-vein emblem
    ctx.save();
    ctx.translate(vx, vy);
    ctx.rotate(-0.18 + Math.sin(timeSec * 7) * 0.05);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.shadowColor = 'rgba(239, 68, 68, 0.55)';
    ctx.shadowBlur = 8;

    const armOffset = r * 0.24;
    const armOut = r * 0.92;
    const drawCorner = (sx: number, sy: number) => {
      ctx.beginPath();
      ctx.moveTo(sx * armOut, sy * armOffset);
      ctx.quadraticCurveTo(sx * armOffset * 1.1, sy * armOffset * 1.1, sx * armOffset, sy * armOut);
      ctx.stroke();
    };

    ctx.strokeStyle = 'rgba(255, 255, 255, 0.92)';
    ctx.lineWidth = Math.max(3.5, eyeSpan * 0.075);
    drawCorner(1, 1);
    drawCorner(-1, 1);
    drawCorner(1, -1);
    drawCorner(-1, -1);

    ctx.strokeStyle = '#ef4444';
    ctx.lineWidth = Math.max(2, eyeSpan * 0.044);
    drawCorner(1, 1);
    drawCorner(-1, 1);
    drawCorner(1, -1);
    drawCorner(-1, -1);
    ctx.restore();
  } else if (activeVfx === 'teardrops') {
    const baseEyeAngle = Math.max(
      -0.35,
      Math.min(0.35, Math.atan2(re.y - le.y, Math.max(8, re.x - le.x)))
    );

    const drawEyeTears = (
      eye: { x: number; y: number },
      innerPt: { x: number; y: number },
      topPt: { x: number; y: number },
      botPt: { x: number; y: number },
      outerPt: { x: number; y: number },
      isLeftEye: boolean,
      side: -1 | 1, // -1 = viewer-left eye, +1 = viewer-right eye
      rateHz: number,
      phaseOffset: number
    ) => {
      const rig = computeEyeEllipse(
        eye,
        outerPt,
        topPt,
        isLeftEye,
        baseEyeAngle,
        innerPt,
        botPt
      );
      const eyeW = Math.max(eyeSpan * 0.24, rig.rx * 2);
      // True bottom eyelid edge (guaranteed outside/below the eyeball & lower iris)
      const lowerMarginY = Math.max(
        botPt.y,
        rig.centerY + Math.max(rig.ry * 1.12, eyeSpan * 0.115)
      );
      const lowerDepth = Math.max(eyeSpan * 0.09, lowerMarginY - rig.centerY);

      // Evaluates a point along the outer rim of the lower eyelid for normalized x in [-1, 1]
      // where nx = 0 is bottom-center of the lower lid, and -side*0.5 is toward the inner lower lid
      const evalLowerLidRim = (nx: number) => {
        const clamped = Math.max(-0.92, Math.min(0.92, nx));
        const x = rig.centerX + clamped * rig.rx;
        const y = rig.centerY + lowerDepth * Math.sqrt(Math.max(0.18, 1 - clamped * clamped * 0.78));
        return { x, y };
      };

      ctx.save();
      ctx.lineCap = 'round';

      // Helper to evaluate a natural curved downward cheek path at progress p in [0, 1]
      const evalTearPath = (
        ox: number,
        oy: number,
        fallLen: number,
        cheekCurveOut: number,
        p: number,
        seed: number
      ) => {
        const x =
          ox +
          side * cheekCurveOut * Math.sin(p * Math.PI * 0.92) +
          Math.sin(p * 7.5 + seed) * eyeW * 0.032 * p;
        const y = oy + p * fallLen;
        return { x, y };
      };

      // Two streams originating strictly from the bottom eyelid rim:
      // stream 0: inner-bottom eyelid curve (nx = -side * 0.32 -> inner-center bottom lid)
      // stream 1: outer-bottom eyelid curve (nx = side * 0.24 -> outer-center bottom lid)
      const rim0 = evalLowerLidRim(-side * 0.32);
      const rim1 = evalLowerLidRim(side * 0.24);

      const streams = [
        {
          rimX: rim0.x,
          rimY: rim0.y,
          fallLen: Math.max(eyeSpan * 0.68, (chin.y - rim0.y) * 0.64),
          curveOut: eyeSpan * 0.055,
          rate: rateHz,
          phase: phaseOffset,
          scale: 1.0,
          seed: side * 1.3,
        },
        {
          rimX: rim1.x,
          rimY: rim1.y,
          fallLen: Math.max(eyeSpan * 0.54, (chin.y - rim1.y) * 0.52),
          curveOut: eyeSpan * 0.068,
          rate: rateHz * 0.81,
          phase: phaseOffset + 0.53,
          scale: 0.78,
          seed: side * 2.7 + 1.4,
        },
      ];

      for (const st of streams) {
        const u = (timeSec * st.rate + st.phase) % 1;
        const baseR = Math.max(2.0, eyeSpan * 0.048 * st.scale);

        // Stage 1 (0..0.24): Water swells & hangs strictly UNDER the bottom eyelid margin (zero eyeball overlap)
        if (u < 0.24) {
          const g = u / 0.24;
          const easeG = 1 - Math.pow(1 - g, 2);
          const alpha = Math.min(1, g * 2.4);
          const beadW = baseR * (0.6 + easeG * 0.55);
          const beadH = baseR * (0.35 + easeG * 0.85);
          const bx = st.rimX;
          const topLidY = st.rimY;
          const botHangY = topLidY + beadH * 1.55;

          // Subtle shadow just below hanging tear meniscus
          ctx.fillStyle = `rgba(38, 22, 18, ${(alpha * 0.2).toFixed(3)})`;
          ctx.beginPath();
          ctx.moveTo(bx - beadW, topLidY + 1);
          ctx.quadraticCurveTo(bx, botHangY + beadH * 0.35, bx + beadW, topLidY + 1);
          ctx.closePath();
          ctx.fill();

          // Clear swelling droplet anchored to bottom eyelid edge
          const poolGrad = ctx.createRadialGradient(bx, topLidY + beadH * 0.4, 0.5, bx, topLidY + beadH * 0.65, beadW * 1.2);
          poolGrad.addColorStop(0, `rgba(245, 252, 255, ${(alpha * 0.22).toFixed(3)})`);
          poolGrad.addColorStop(0.65, `rgba(200, 234, 252, ${(alpha * 0.4).toFixed(3)})`);
          poolGrad.addColorStop(1, `rgba(255, 255, 255, ${(alpha * 0.62).toFixed(3)})`);
          ctx.fillStyle = poolGrad;
          ctx.strokeStyle = `rgba(240, 250, 255, ${(alpha * 0.55).toFixed(3)})`;
          ctx.lineWidth = Math.max(0.75, baseR * 0.14);
          ctx.beginPath();
          ctx.moveTo(bx - beadW, topLidY);
          ctx.bezierCurveTo(
            bx - beadW * 1.05,
            botHangY,
            bx + beadW * 1.05,
            botHangY,
            bx + beadW,
            topLidY
          );
          ctx.closePath();
          ctx.fill();
          ctx.stroke();

          ctx.fillStyle = `rgba(255, 255, 255, ${(alpha * 0.9).toFixed(3)})`;
          ctx.beginPath();
          ctx.arc(bx - beadW * 0.26, topLidY + beadH * 0.72, Math.max(0.7, beadW * 0.22), 0, Math.PI * 2);
          ctx.fill();
          continue;
        }

        // Stage 2 (0.24..0.88) & Stage 3 (0.88..1.0): Tear detaches from bottom eyelid & rolls down cheek
        let fallP = 0;
        let radiusMul = 1;
        let alpha = 1;

        if (u < 0.88) {
          const s = (u - 0.24) / 0.64;
          const mono = 0.66 * Math.pow(s, 1.55) + 0.34 * s - 0.032 * Math.sin(s * Math.PI * 2);
          fallP = Math.max(0, Math.min(1, mono)) * 0.94;
          radiusMul = 1.0 - s * 0.18;
          alpha = 1 - Math.pow(s, 4) * 0.18;
        } else {
          const d = (u - 0.88) / 0.12;
          fallP = 0.94 + d * 0.06;
          radiusMul = 0.82 * (1 - d * 0.5);
          alpha = 0.82 * (1 - d);
        }

        const tr = baseR * radiusMul;
        // Origin placed strictly below st.rimY so even topY = head.y - tr*1.42 starts cleanly at the bottom eyelid rim
        const detachOriginY = st.rimY + tr * 1.42;
        const head = evalTearPath(st.rimX, detachOriginY, st.fallLen, st.curveOut, fallP, st.seed);

        // Soft glistening wet trail anchored strictly from bottom eyelid rim down to sliding bead (zero alloc)
        if (fallP > 0.02) {
          const trailStartP = Math.max(0, fallP - 0.42);
          const steps = 10;
          for (let k = 0; k <= steps; k++) {
            const p = trailStartP + ((fallP - trailStartP) * k) / steps;
            const tp = evalTearPath(st.rimX, detachOriginY, st.fallLen, st.curveOut, p, st.seed);
            _tearTrailX[k] = tp.x;
            _tearTrailY[k] = Math.max(st.rimY, tp.y - tr * 0.6);
          }
          const trailGrad = ctx.createLinearGradient(
            _tearTrailX[0],
            _tearTrailY[0],
            _tearTrailX[steps],
            _tearTrailY[steps]
          );
          trailGrad.addColorStop(0, 'rgba(225, 245, 255, 0)');
          trailGrad.addColorStop(0.55, `rgba(225, 245, 255, ${(alpha * 0.22).toFixed(3)})`);
          trailGrad.addColorStop(1, `rgba(245, 252, 255, ${(alpha * 0.42).toFixed(3)})`);

          ctx.strokeStyle = trailGrad;
          ctx.lineWidth = Math.max(1.0, tr * 0.42);
          ctx.beginPath();
          ctx.moveTo(_tearTrailX[0], _tearTrailY[0]);
          for (let k = 1; k <= steps; k++) {
            ctx.lineTo(_tearTrailX[k], _tearTrailY[k]);
          }
          ctx.stroke();
        }

        const traceWaterDrop = (cx: number, cy: number, r: number, stretchY = 1.0) => {
          const topY = cy - r * (1.42 * stretchY);
          const botY = cy + r * 0.96;
          ctx.beginPath();
          ctx.moveTo(cx, topY);
          ctx.bezierCurveTo(
            cx + r * 0.36,
            cy - r * 0.45,
            cx + r * 1.02,
            cy + r * 0.16,
            cx + r * 0.92,
            cy + r * 0.56
          );
          ctx.bezierCurveTo(
            cx + r * 0.82,
            botY + r * 0.1,
            cx + r * 0.38,
            botY,
            cx,
            botY
          );
          ctx.bezierCurveTo(
            cx - r * 0.38,
            botY,
            cx - r * 0.82,
            botY + r * 0.1,
            cx - r * 0.92,
            cy + r * 0.56
          );
          ctx.bezierCurveTo(
            cx - r * 1.02,
            cy + r * 0.16,
            cx - r * 0.36,
            cy - r * 0.45,
            cx,
            topY
          );
          ctx.closePath();
        };

        const stretch = fallP < 0.06 ? 0.85 : 1.05;

        // Subtle contact / refraction shadow directly under the bottom meniscus on skin
        traceWaterDrop(head.x + tr * 0.08, head.y + tr * 0.22, tr * 1.02, stretch);
        ctx.fillStyle = `rgba(38, 22, 18, ${(alpha * 0.22).toFixed(3)})`;
        ctx.fill();

        // Translucent refractive water body
        traceWaterDrop(head.x, head.y, tr, stretch);
        const waterGrad = ctx.createRadialGradient(
          head.x - tr * 0.18,
          head.y - tr * 0.1,
          tr * 0.08,
          head.x,
          head.y + tr * 0.25,
          tr * 1.15
        );
        waterGrad.addColorStop(0, `rgba(245, 252, 255, ${(alpha * 0.16).toFixed(3)})`);
        waterGrad.addColorStop(0.58, `rgba(195, 232, 252, ${(alpha * 0.28).toFixed(3)})`);
        waterGrad.addColorStop(0.88, `rgba(225, 245, 255, ${(alpha * 0.52).toFixed(3)})`);
        waterGrad.addColorStop(1, `rgba(255, 255, 255, ${(alpha * 0.62).toFixed(3)})`);
        ctx.fillStyle = waterGrad;
        ctx.fill();

        ctx.strokeStyle = `rgba(240, 250, 255, ${(alpha * 0.58).toFixed(3)})`;
        ctx.lineWidth = Math.max(0.75, tr * 0.14);
        ctx.stroke();

        // Crisp upper specular catchlight + tiny lower internal caustic shimmer
        ctx.fillStyle = `rgba(255, 255, 255, ${(alpha * 0.92).toFixed(3)})`;
        ctx.beginPath();
        ctx.ellipse(
          head.x - tr * 0.3,
          head.y + tr * 0.08,
          Math.max(0.8, tr * 0.18),
          Math.max(1.1, tr * 0.28),
          -0.25,
          0,
          Math.PI * 2
        );
        ctx.fill();

        ctx.fillStyle = `rgba(255, 252, 242, ${(alpha * 0.72).toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(head.x + tr * 0.16, head.y + tr * 0.64, Math.max(0.6, tr * 0.15), 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    };

    const lInner = eyeContour?.leInner ?? { x: le.x + eyeSpan * 0.16, y: le.y + eyeSpan * 0.02 };
    const lTop = eyeContour?.leTop ?? { x: le.x, y: le.y - eyeSpan * 0.1 };
    const lBot = eyeContour?.leBot ?? { x: le.x, y: le.y + eyeSpan * 0.1 };
    const lOuter = eyeContour?.leOuter ?? { x: le.x - eyeSpan * 0.16, y: le.y };

    const rInner = eyeContour?.reInner ?? { x: re.x - eyeSpan * 0.16, y: re.y + eyeSpan * 0.02 };
    const rTop = eyeContour?.reTop ?? { x: re.x, y: re.y - eyeSpan * 0.1 };
    const rBot = eyeContour?.reBot ?? { x: re.x, y: re.y + eyeSpan * 0.1 };
    const rOuter = eyeContour?.reOuter ?? { x: re.x + eyeSpan * 0.16, y: re.y };

    drawEyeTears(le, lInner, lTop, lBot, lOuter, true, -1, 0.23, 0.08);
    drawEyeTears(re, rInner, rTop, rBot, rOuter, false, 1, 0.20, 0.44);
  } else if (activeVfx === 'sweatdrop') {
    const cycle = (timeSec * 0.45) % 1;
    const slideY = Math.pow(cycle, 1.3) * eyeSpan * 0.28;
    const alpha = cycle < 0.12 ? cycle / 0.12 : cycle > 0.82 ? (1 - cycle) / 0.18 : 1;
    const sx = re.x + eyeSpan * 0.54;
    const sy = re.y - eyeSpan * 0.22 + slideY;
    const sr = eyeSpan * 0.13;

    ctx.save();
    ctx.globalAlpha = alpha * 0.94;
    const dropGrad = ctx.createLinearGradient(sx, sy - sr * 1.6, sx, sy + sr);
    dropGrad.addColorStop(0, 'rgba(224, 242, 254, 0.96)');
    dropGrad.addColorStop(0.55, 'rgba(56, 189, 248, 0.9)');
    dropGrad.addColorStop(1, 'rgba(14, 165, 233, 0.95)');

    ctx.fillStyle = dropGrad;
    ctx.strokeStyle = 'rgba(12, 74, 110, 0.65)';
    ctx.lineWidth = Math.max(1.4, eyeSpan * 0.025);
    ctx.beginPath();
    ctx.moveTo(sx, sy - sr * 1.75);
    ctx.bezierCurveTo(sx + sr * 1.1, sy - sr * 0.25, sx + sr * 1.15, sy + sr * 0.95, sx, sy + sr);
    ctx.bezierCurveTo(sx - sr * 1.15, sy + sr * 0.95, sx - sr * 1.1, sy - sr * 0.25, sx, sy - sr * 1.75);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Glossy highlight
    ctx.fillStyle = 'rgba(255, 255, 255, 0.95)';
    ctx.beginPath();
    ctx.ellipse(sx - sr * 0.34, sy + sr * 0.1, sr * 0.18, sr * 0.36, 0.25, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  } else if (activeVfx === 'shock-bolts') {
    const jitter = Math.sin(timeSec * 24) * 0.08;
    const drawBolt = (cx: number, cy: number, angle: number, len: number, color: string) => {
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(angle + jitter);
      ctx.strokeStyle = color;
      ctx.lineWidth = Math.max(2, eyeSpan * 0.042);
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.shadowColor = 'rgba(250, 204, 21, 0.85)';
      ctx.shadowBlur = 10;

      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(len * 0.36, -len * 0.16);
      ctx.lineTo(len * 0.28, len * 0.12);
      ctx.lineTo(len * 0.72, -len * 0.12);
      ctx.lineTo(len * 0.62, len * 0.14);
      ctx.lineTo(len, -len * 0.04);
      ctx.stroke();

      ctx.strokeStyle = 'rgba(255, 255, 255, 0.95)';
      ctx.lineWidth = Math.max(1.1, eyeSpan * 0.018);
      ctx.stroke();
      ctx.restore();
    };

    const pulseScale = 0.88 + Math.abs(Math.sin(timeSec * 12)) * 0.24;
    drawBolt(le.x - eyeSpan * 0.55, le.y - eyeSpan * 0.52, -2.55, eyeSpan * 0.58 * pulseScale, '#facc15');
    drawBolt(re.x + eyeSpan * 0.55, re.y - eyeSpan * 0.52, -0.58, eyeSpan * 0.58 * pulseScale, '#facc15');
    drawBolt(eyeMidX, eyeMidY - eyeSpan * 0.92, -Math.PI * 0.5, eyeSpan * 0.45 * pulseScale, '#38bdf8');
  } else if (activeVfx === 'blush-glow' || (activeVfx === 'none' && blushStrength > 0.003)) {
    const pulse = (0.9 + Math.sin(timeSec * 1.85) * 0.1) * blushStrength;
    const faceAngle = Math.max(
      -0.42,
      Math.min(0.42, Math.atan2(re.y - le.y, Math.max(8, re.x - le.x)))
    );
    const ux = Math.cos(faceAngle);
    const uy = Math.sin(faceAngle);
    const vx = -uy;
    const vy = ux;

    // Eye-to-mouth anatomical vertical span
    const eyeToMouth = Math.max(
      eyeSpan * 0.62,
      (mouthCenterX - eyeMidX) * vx + (mouthCenterY - eyeMidY) * vy
    );
    const lum = Math.max(0.2, Math.min(0.92, skinLuminance));
    // Lighter skin benefits from rich capillary multiply; deeper skin gains extra subsurface warm scatter
    const multiplyGain = Math.min(0.34, (0.34 + (lum - 0.5) * 0.12) * pulse); // core alpha <=~0.25
    const scatterGain = (0.14 + (1 - lum) * 0.22) * pulse;

    const drawGaussianFlush = (
      cx: number,
      cy: number,
      rx: number,
      ry: number,
      tiltRad: number,
      rgbCore: string,
      rgbMid: string,
      alpha: number
    ) => {
      if (alpha <= 0.004 || rx < 2 || ry < 2) return;
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(tiltRad);
      ctx.scale(rx, ry);
      const grad = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
      grad.addColorStop(0, `rgba(${rgbCore}, ${alpha.toFixed(3)})`);
      grad.addColorStop(0.26, `rgba(${rgbCore}, ${(alpha * 0.78).toFixed(3)})`);
      grad.addColorStop(0.54, `rgba(${rgbMid}, ${(alpha * 0.42).toFixed(3)})`);
      grad.addColorStop(0.79, `rgba(${rgbMid}, ${(alpha * 0.13).toFixed(3)})`);
      grad.addColorStop(1, `rgba(${rgbMid}, 0)`);
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(0, 0, 1, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    };

    const renderBlushLayers = (
      composite: GlobalCompositeOperation,
      strength: number,
      rgbCore: string,
      rgbMid: string
    ) => {
      ctx.save();
      ctx.globalCompositeOperation = composite;

      const renderCheek = (eyePt: { x: number; y: number }, side: -1 | 1, sideScale = 1) => {
        const sStrength = strength * sideScale;
        // Malar apple center: slightly outward from eye center, ~43% down toward mouth
        const baseU = side * eyeSpan * 0.05;
        const baseV = eyeToMouth * 0.43;
        const cx = eyePt.x + ux * baseU + vx * baseV;
        const cy = eyePt.y + uy * baseU + vy * baseV;
        // Left cheek tilts +0.22 (up-left toward temple), right cheek tilts -0.22 (up-right toward temple)
        const cheekTilt = faceAngle + (side === -1 ? 0.22 : -0.22);

        // 1) Broad diffuse cheek cushion (preserves pores/shading underneath)
        drawGaussianFlush(
          cx,
          cy,
          eyeSpan * 0.34,
          eyeToMouth * 0.24,
          cheekTilt,
          rgbCore,
          rgbMid,
          sStrength * 0.74
        );

        // 2) Upper cheekbone core (richer hemoglobin concentration on malar prominence)
        drawGaussianFlush(
          cx + ux * (side * eyeSpan * 0.045) - vx * (eyeToMouth * 0.055),
          cy + uy * (side * eyeSpan * 0.045) - vy * (eyeToMouth * 0.055),
          eyeSpan * 0.22,
          eyeToMouth * 0.145,
          cheekTilt,
          rgbCore,
          rgbMid,
          sStrength * 0.56
        );

        // 3) Paranasal inner feather (softly blends toward upper nose side)
        drawGaussianFlush(
          cx - ux * (side * eyeSpan * 0.11) + vx * (eyeToMouth * 0.02),
          cy - uy * (side * eyeSpan * 0.11) + vy * (eyeToMouth * 0.02),
          eyeSpan * 0.18,
          eyeToMouth * 0.125,
          faceAngle,
          rgbCore,
          rgbMid,
          sStrength * 0.38
        );

        // 4) Outer zygomatic / temple feather
        drawGaussianFlush(
          cx + ux * (side * eyeSpan * 0.14) - vx * (eyeToMouth * 0.09),
          cy + uy * (side * eyeSpan * 0.14) - vy * (eyeToMouth * 0.09),
          eyeSpan * 0.16,
          eyeToMouth * 0.105,
          cheekTilt * 1.15,
          rgbCore,
          rgbMid,
          sStrength * 0.32
        );

        // 5) Subtle lower-eyelid rim warmth
        drawGaussianFlush(
          eyePt.x + vx * (eyeToMouth * 0.18),
          eyePt.y + vy * (eyeToMouth * 0.18),
          eyeSpan * 0.17,
          eyeToMouth * 0.065,
          faceAngle,
          rgbCore,
          rgbMid,
          sStrength * 0.22
        );
      };

      // Side turn: far cheek weakens (plan §4). headYawRad > 0 turns
      // toward image-right, so the image-left cheek is far.
      const farFade = Math.min(0.55, Math.abs(headYawRad) * 1.1);
      renderCheek(le, -1, headYawRad > 0 ? 1 - farFade : 1);
      renderCheek(re, 1, headYawRad < 0 ? 1 - farFade : 1);

      // Subtle nasal bridge & mid-face shy warmth connecting both cheeks
      const bridgeX = eyeMidX + vx * (eyeToMouth * 0.31);
      const bridgeY = eyeMidY + vy * (eyeToMouth * 0.31);
      drawGaussianFlush(
        bridgeX,
        bridgeY,
        eyeSpan * 0.28,
        eyeToMouth * 0.095,
        faceAngle,
        rgbCore,
        rgbMid,
        strength * 0.42
      );

      ctx.restore();
    };

    // Pass 1: Multiply capillary hemoglobin flush (preserves skin texture, shadows, highlights, fur)
    renderBlushLayers('multiply', multiplyGain, '208, 62, 66', '218, 86, 86');
    // Pass 2: Soft-light subsurface warm bounce (prevents muddiness on shadowed/darker tones)
    renderBlushLayers('soft-light', scatterGain, '246, 98, 92', '236, 82, 84');
    if (blushAnimeLines && blushStrength > 0.03) {
      // Optional anime diagonal hatch on both cheeks (plan §4).
      ctx.save();
      ctx.strokeStyle = `rgba(232, 90, 100, ${(0.4 * blushStrength).toFixed(3)})`;
      ctx.lineWidth = Math.max(1.2, eyeSpan * 0.018);
      ctx.lineCap = 'round';
      for (const [eyePt, side] of [[le, -1], [re, 1]] as const) {
        const cx = eyePt.x + ux * side * eyeSpan * 0.05 + vx * eyeToMouth * 0.43;
        const cy = eyePt.y + uy * side * eyeSpan * 0.05 + vy * eyeToMouth * 0.43;
        for (let i = -1; i <= 1; i++) {
          const ox = ux * i * eyeSpan * 0.09, oy = uy * i * eyeSpan * 0.09;
          ctx.beginPath();
          ctx.moveTo(cx + ox - eyeSpan * 0.07, cy + oy + eyeToMouth * 0.07);
          ctx.lineTo(cx + ox + eyeSpan * 0.07, cy + oy - eyeToMouth * 0.07);
          ctx.stroke();
        }
      }
      ctx.restore();
    }
  } else if (activeVfx === 'sleepy-zzz') {
    const bob = Math.sin(timeSec * 2.0) * eyeSpan * 0.05;
    const zCount = 3;
    for (let i = 0; i < zCount; i++) {
      const p = ((timeSec * 0.8 + i * 0.33) % 1.0);
      const zx = re.x + eyeSpan * (0.35 + p * 0.45 + Math.sin(timeSec * 3 + i) * 0.1);
      const zy = re.y - eyeSpan * (0.4 + p * 0.95) + bob;
      const alpha = Math.max(0, Math.sin(p * Math.PI) * 0.92);
      const fontSize = Math.round(eyeSpan * (0.28 + i * 0.1));

      ctx.save();
      ctx.font = `bold ${fontSize}px 'Plus Jakarta Sans', sans-serif`;
      ctx.fillStyle = `rgba(147, 197, 253, ${alpha})`;
      ctx.shadowColor = 'rgba(30, 58, 138, 0.6)';
      ctx.shadowBlur = 8;
      ctx.fillText(i === 2 ? 'Zzz...' : i === 1 ? 'ZZz' : 'z', zx, zy);
      ctx.restore();
    }
    const bulbBob = Math.sin(timeSec * 2.6) * eyeSpan * 0.06;
    const bx = re.x + eyeSpan * 0.62;
    const by = re.y - eyeSpan * 0.85 + bulbBob;
    const br = eyeSpan * 0.2;

    // Halo glow
    const glow = ctx.createRadialGradient(bx, by, br * 0.15, bx, by, br * 2.1);
    glow.addColorStop(0, 'rgba(254, 240, 138, 0.72)');
    glow.addColorStop(0.5, 'rgba(250, 204, 21, 0.28)');
    glow.addColorStop(1, 'rgba(250, 204, 21, 0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(bx, by, br * 2.1, 0, Math.PI * 2);
    ctx.fill();

    // Rays around bulb
    ctx.strokeStyle = 'rgba(253, 224, 71, 0.9)';
    ctx.lineWidth = Math.max(1.5, eyeSpan * 0.025);
    ctx.lineCap = 'round';
    for (let i = 0; i < 6; i++) {
      const a = -Math.PI + (i / 5) * Math.PI + Math.sin(timeSec * 3) * 0.04;
      const r1 = br * 1.3;
      const r2 = br * (1.72 + Math.sin(timeSec * 5 + i) * 0.16);
      ctx.beginPath();
      ctx.moveTo(bx + Math.cos(a) * r1, by + Math.sin(a) * r1);
      ctx.lineTo(bx + Math.cos(a) * r2, by + Math.sin(a) * r2);
      ctx.stroke();
    }

    // Bulb glass
    ctx.fillStyle = '#fef08a';
    ctx.strokeStyle = '#ca8a04';
    ctx.lineWidth = Math.max(1.4, eyeSpan * 0.022);
    ctx.beginPath();
    ctx.arc(bx, by, br, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Base cap
    ctx.fillStyle = '#94a3b8';
    ctx.fillRect(bx - br * 0.42, by + br * 0.88, br * 0.84, br * 0.44);
  } else if (activeVfx === 'stars-aura') {
    const count = 10;
    for (let i = 0; i < count; i++) {
      const orbitA = timeSec * 1.15 + (i / count) * Math.PI * 2;
      const twinkle = 0.45 + 0.55 * Math.abs(Math.sin(timeSec * 3.8 + i * 1.3));
      const rx = eyeSpan * (1.15 + (i % 3) * 0.22);
      const ry = eyeSpan * (0.95 + (i % 2) * 0.2);
      const sx = eyeMidX + Math.cos(orbitA) * rx;
      const sy = eyeMidY - eyeSpan * 0.22 + Math.sin(orbitA) * ry * 0.72;
      const outerR = eyeSpan * (0.1 + (i % 3) * 0.03) * (0.7 + 0.3 * twinkle);

      ctx.save();
      ctx.fillStyle = i % 2 === 0
        ? `rgba(250, 204, 21, ${twinkle * 0.94})`
        : `rgba(254, 240, 138, ${twinkle * 0.9})`;
      ctx.strokeStyle = `rgba(255, 255, 255, ${twinkle * 0.85})`;
      ctx.lineWidth = 1;
      drawStarPolygon(ctx, sx, sy, outerR, outerR * 0.44, i % 2 === 0 ? 5 : 4, timeSec * 1.4 + i);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }
  } else if (activeVfx === 'fire') {
    const flameIntensity = Math.max(0.2, openness * 2.2);
    const particleCount = 26;
    for (let i = 0; i < particleCount; i++) {
      const pHash = (i * 37.17 + timeSec * 6.5) % 3.5;
      const pAge = pHash / 3.5;
      const angle = (i / particleCount) * Math.PI * 0.7 - Math.PI * 0.35 + Math.sin(timeSec * 8 + i) * 0.2;
      const dist = pAge * 70 * flameIntensity;
      const px = mouthCenterX + Math.cos(angle) * dist;
      const py = mouthCenterY + Math.sin(angle) * dist - pAge * 40;
      const radius = Math.max(2, (1 - pAge) * 16 * flameIntensity);

      const grad = ctx.createRadialGradient(px, py, 0, px, py, radius);
      grad.addColorStop(0, `rgba(255, 235, 120, ${(1 - pAge) * 0.92})`);
      grad.addColorStop(0.4, `rgba(255, 120, 25, ${(1 - pAge) * 0.78})`);
      grad.addColorStop(1, `rgba(180, 25, 10, 0)`);
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(px, py, radius, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (activeVfx === 'rolling-eyes') {
    const rollAngle = timeSec * 5.5;
    const drawEyeSwirl = (ex: number, ey: number) => {
      ctx.strokeStyle = 'rgba(99, 102, 241, 0.8)';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.arc(ex, ey, 15, rollAngle, rollAngle + Math.PI * 1.5);
      ctx.stroke();

      ctx.strokeStyle = 'rgba(236, 72, 153, 0.7)';
      ctx.beginPath();
      ctx.arc(ex, ey, 10, -rollAngle, -rollAngle + Math.PI);
      ctx.stroke();
    };
    drawEyeSwirl(le.x, le.y);
    drawEyeSwirl(re.x, re.y);
  } else if (activeVfx === 'laser-eyes') {
    const beamAlpha = 0.8 + Math.sin(timeSec * 16) * 0.2;
    ctx.strokeStyle = `rgba(239, 68, 68, ${beamAlpha})`;
    ctx.lineWidth = 4.5;
    ctx.shadowColor = 'rgba(239, 68, 68, 0.95)';
    ctx.shadowBlur = 14;

    ctx.beginPath();
    ctx.moveTo(le.x, le.y);
    ctx.lineTo(le.x - 45, le.y + 130);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(re.x, re.y);
    ctx.lineTo(re.x + 45, re.y + 130);
    ctx.stroke();
    ctx.shadowBlur = 0;
  } else if (activeVfx === 'sparkles') {
    const sparkCount = 20;
    for (let i = 0; i < sparkCount; i++) {
      const sPhase = (timeSec * 2.8 + i * 1.618) % (Math.PI * 2);
      const scale = Math.abs(Math.sin(sPhase));
      const cx = (le.x + re.x) * 0.5 + Math.sin(i * 4.7 + timeSec) * 95;
      const cy = (le.y + re.y) * 0.5 + Math.cos(i * 3.1 + timeSec * 1.2) * 85 - 25;

      ctx.fillStyle = `rgba(250, 204, 21, ${scale * 0.95})`;
      ctx.beginPath();
      ctx.arc(cx, cy, scale * 4.8, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = `rgba(255, 255, 255, ${scale * 0.85})`;
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      ctx.moveTo(cx - scale * 8, cy);
      ctx.lineTo(cx + scale * 8, cy);
      ctx.moveTo(cx, cy - scale * 8);
      ctx.lineTo(cx, cy + scale * 8);
      ctx.stroke();
    }
  }
  ctx.restore();
}

/**
 * Renders the 2.5D head-turn displacement lattice (amber) from R.cachedGridDx/Dy/Mask with zero allocations.
 */
export function drawHeadPoseLatticeOverlay(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  step: number
): void {
  const gw = R.cachedGridW;
  const gh = R.cachedGridH;
  if (gw < 2 || gh < 2) return;
  const stride = 2; // 24px lattice lines so wireframe remains crisp & readable

  ctx.save();
  ctx.strokeStyle = 'rgba(251, 191, 36, 0.34)';
  ctx.lineWidth = 1;
  ctx.beginPath();

  for (let gy = 0; gy < gh; gy += stride) {
    const y0 = Math.min(height - 1, gy * step);
    let penDown = false;
    for (let gx = 0; gx < gw; gx += stride) {
      const gi = gy * gw + gx;
      const m = R.cachedGridMask[gi];
      if (m <= 0.04) {
        penDown = false;
        continue;
      }
      const x = Math.min(width - 1, gx * step) + R.cachedGridDx[gi];
      const y = y0 + R.cachedGridDy[gi];
      if (!penDown) {
        ctx.moveTo(x, y);
        penDown = true;
      } else {
        ctx.lineTo(x, y);
      }
    }
  }

  for (let gx = 0; gx < gw; gx += stride) {
    const x0 = Math.min(width - 1, gx * step);
    let penDown = false;
    for (let gy = 0; gy < gh; gy += stride) {
      const gi = gy * gw + gx;
      const m = R.cachedGridMask[gi];
      if (m <= 0.04) {
        penDown = false;
        continue;
      }
      const x = x0 + R.cachedGridDx[gi];
      const y = Math.min(height - 1, gy * step) + R.cachedGridDy[gi];
      if (!penDown) {
        ctx.moveTo(x, y);
        penDown = true;
      } else {
        ctx.lineTo(x, y);
      }
    }
  }

  ctx.stroke();
  ctx.restore();
}

/**
 * Renders the live 2D Cheek Vertex Deformation Lattice (emerald) + Lip-Ring & Mandible/Chin Mesh
 * (rose lip contour + amber jawline) with zero per-frame allocations.
 */
export function drawMouthJawCheekDeformMesh(
  ctx: CanvasRenderingContext2D,
  cg: CachedMouthGeometry
): void {
  const { mouthCenterX, mouthCenterY, cosT, sinT, cheekLatCheekW: cheekHalfW, cheekTopReach, cheekSpanU, cheekSpanV, cheekPin } = cg;
  const active = _meshMouthLive.active;
  const useCheekDisp = active && _meshMouthLive.hasCheekActive;

  ctx.save();

  // 1) Cheek Vertex Deformation Lattice (24x20 stepped by 2 => 12x10 quads)
  const cellStep = 2;
  ctx.strokeStyle = 'rgba(52, 211, 153, 0.36)';
  ctx.lineWidth = 0.9;
  ctx.beginPath();

  for (let iy = 0; iy <= CHEEK_GRID_NY; iy += cellStep) {
    const v0 = -cheekTopReach + (iy / CHEEK_GRID_NY) * cheekSpanV;
    let penDown = false;
    for (let ix = 0; ix <= CHEEK_GRID_NX; ix += cellStep) {
      const idx = iy * CHEEK_GRID_STRIDE + ix;
      if (cheekPin[idx] <= 0.025) {
        penDown = false;
        continue;
      }
      const u0 = -cheekHalfW + (ix / CHEEK_GRID_NX) * cheekSpanU;
      const u = useCheekDisp ? u0 + cheekVertDispU[idx] : u0;
      const v = useCheekDisp ? v0 + cheekVertDispV[idx] : v0;
      const px = mouthCenterX + u * cosT - v * sinT;
      const py = mouthCenterY + u * sinT + v * cosT;
      if (!penDown) {
        ctx.moveTo(px, py);
        penDown = true;
      } else {
        ctx.lineTo(px, py);
      }
    }
  }

  for (let ix = 0; ix <= CHEEK_GRID_NX; ix += cellStep) {
    const u0 = -cheekHalfW + (ix / CHEEK_GRID_NX) * cheekSpanU;
    let penDown = false;
    for (let iy = 0; iy <= CHEEK_GRID_NY; iy += cellStep) {
      const idx = iy * CHEEK_GRID_STRIDE + ix;
      if (cheekPin[idx] <= 0.025) {
        penDown = false;
        continue;
      }
      const v0 = -cheekTopReach + (iy / CHEEK_GRID_NY) * cheekSpanV;
      const u = useCheekDisp ? u0 + cheekVertDispU[idx] : u0;
      const v = useCheekDisp ? v0 + cheekVertDispV[idx] : v0;
      const px = mouthCenterX + u * cosT - v * sinT;
      const py = mouthCenterY + u * sinT + v * cosT;
      if (!penDown) {
        ctx.moveTo(px, py);
        penDown = true;
      } else {
        ctx.lineTo(px, py);
      }
    }
  }
  ctx.stroke();

  // 2) Lip-Ring (rows 0..4) + Mandible/Chin Mesh (rows 5..6)
  const uLeft = cg.uLeft;
  const uRight = cg.uRight;
  const localSpan = cg.localSpan;
  const perspPivotU = active ? _meshMouthLive.perspPivotU : cg.perspPivotU;
  const piv01 = active ? _meshMouthLive.piv01 : 0.5;
  const omPiv01 = 1 - piv01;
  const widthModL = active ? _meshMouthLive.widthModL : 1;
  const widthModR = active ? _meshMouthLive.widthModR : 1;
  const sideOPoutPx = active ? _meshMouthLive.sideOPoutPx : 0;
  const sideISpreadRetractPx = active ? _meshMouthLive.sideISpreadRetractPx : 0;
  const farSideSign = active ? _meshMouthLive.farSideSign : cg.farSideSign;
  const sideProfileMix = active ? _meshMouthLive.sideProfileMix : cg.sideProfileMix;
  const upLiftCenter = active ? _meshMouthLive.upLiftCenter : 0;
  const jawDropCenter = active ? _meshMouthLive.jawDropCenter : 0;
  const restRimBlend = active ? _meshMouthLive.restRimBlend : 1;
  const thickScaleTop = active ? _meshMouthLive.thickScaleTop : 1;
  const thickScaleBot = active ? _meshMouthLive.thickScaleBot : 1;
  const labioTuck = active ? _meshMouthLive.labioTuck : 0;
  const pressOffset = active ? _meshMouthLive.pressOffset : 0;
  const cornerLiftL = active ? _meshMouthLive.cornerLiftL : 0;
  const cornerLiftR = active ? _meshMouthLive.cornerLiftR : 0;
  const jawApertureShearU = active ? _meshMouthLive.jawApertureShearU : 0;
  const effHalfW = active ? _meshMouthLive.effectiveHalfW : cg.halfW;
  const jawHalfW = active ? _meshMouthLive.jawHalfW : Math.max(cg.halfW * 1.66, cg.mouthWidth * 1.44);
  const invJawHalfW = 1 / Math.max(8, jawHalfW);
  const mWidth = cg.mouthWidth;
  const jawSpanHalf = Math.max(effHalfW * 1.12, cg.chinHalfSpanU * 0.92);

  for (let c = 0; c < MESH_LIP_COLS; c++) {
    const u01 = c / (MESH_LIP_COLS - 1);
    const restU = uLeft + u01 * localSpan;
    const isRight = restU >= perspPivotU;
    const restDist = Math.abs(restU - perspPivotU);
    const baseSpanSide = Math.max(4, isRight ? uRight - perspPivotU : perspPivotU - uLeft);
    const hx = Math.min(1, restDist / baseSpanSide);

    const wMod = isRight ? widthModR : widthModL;
    let uLip = perspPivotU + (restU - perspPivotU) * wMod;
    if (sideOPoutPx > 0.05) {
      const poutBias =
        farSideSign > 0
          ? isRight
            ? 1
            : Math.max(0, 1 - hx * 0.9)
          : !isRight
            ? 1
            : Math.max(0, 1 - hx * 0.9);
      uLip += farSideSign * sideOPoutPx * poutBias;
    }
    if (sideISpreadRetractPx > 0.05) {
      uLip -= farSideSign * sideISpreadRetractPx;
    }

    const restTopIn = sampleLipLut(lutRestInnerTop, u01);
    const restBotIn = sampleLipLut(lutRestInnerBot, u01);
    const restThickT = sampleLipLut(lutRestThickTop, u01);
    const restThickB = sampleLipLut(lutRestThickBot, u01);
    const restMid = 0.5 * (restTopIn + restBotIn);

    const upperArch = active ? sampleLipLut(lutUpperArch, u01) : 0;
    const lowerArch = active ? sampleLipLut(lutLowerArch, u01) : 0;
    const lipArch = upperArch > lowerArch ? upperArch : lowerArch;
    const jx = Math.abs(uLip) * invJawHalfW;
    const jawArch = jx >= 1 ? 0 : sampleLipLut(LUT_JAW_ARCH, jx);
    const sideCornerLift = isRight ? cornerLiftR : cornerLiftL;
    const cornerPinFreeW = Math.max(
      jawArch,
      sampleBellLut(LUT_COS_BELL, Math.min(1, Math.abs(uLip - perspPivotU) / Math.max(8, effHalfW * 1.25)))
    );
    const smileLiftUpper =
      sideCornerLift > 0
        ? sideCornerLift * (1 - upperArch) * cornerPinFreeW
        : sideCornerLift * (1 - lipArch) * cornerPinFreeW;
    const smileLiftLower =
      sideCornerLift > 0
        ? sideCornerLift * (1 - lowerArch) * cornerPinFreeW
        : sideCornerLift * (1 - lipArch) * cornerPinFreeW;
    const labioTuckCenterW =
      labioTuck > 0.05 && hx < 0.82 ? sampleBellLut(LUT_COS_BELL, hx / 0.82) * 2 - 1 : 0;
    const labioTuckTopOffset = labioTuck * mWidth * 0.026 * labioTuckCenterW;
    const labioTuckBotOffset = labioTuck * mWidth * 0.062 * labioTuckCenterW;

    const topEdge =
      restMid -
      (restMid - restTopIn) * restRimBlend -
      upLiftCenter * upperArch -
      labioTuckTopOffset -
      smileLiftUpper;
    const botEdge =
      restMid +
      (restBotIn - restMid) * restRimBlend +
      jawDropCenter * lowerArch -
      labioTuckBotOffset -
      smileLiftLower;
    const outerTopEdge = topEdge - restThickT * thickScaleTop;
    const outerBotEdge = botEdge + restThickB * thickScaleBot;
    const midSlit = 0.5 * (topEdge + botEdge);

    // Rows 0..4: lip contour & slit
    const setPt = (r: number, uVal: number, vVal: number) => {
      const idx = r * MESH_LIP_COLS + c;
      _meshLipX[idx] = mouthCenterX + uVal * cosT - vVal * sinT;
      _meshLipY[idx] = mouthCenterY + uVal * sinT + vVal * cosT;
    };
    setPt(0, uLip, outerTopEdge);
    setPt(1, uLip, topEdge);
    setPt(2, uLip + jawApertureShearU * 0.5, midSlit);
    setPt(3, uLip + jawApertureShearU, botEdge);
    setPt(4, uLip + jawApertureShearU, outerBotEdge);

    // Rows 5..6: mandibular body & 5-point chin contour across [-jawSpanHalf, +jawSpanHalf]
    const jawU = (u01 * 2 - 1) * jawSpanHalf;
    const chinU01 = (jawU + cg.chinHalfSpanU) * cg.inv2ChinHalfSpanU;
    const restChinV =
      chinU01 <= 0
        ? lutRestChinV[0]
        : chinU01 >= 1
          ? lutRestChinV[LIP_LUT_N]
          : sampleLipLut(lutRestChinV, chinU01);
    const chinArchW =
      chinU01 <= 0 || chinU01 >= 1 ? 0 : sampleLipLut(lutChinDropW, chinU01);
    const jxJaw = Math.abs(jawU) * invJawHalfW;
    const jawArchW = jxJaw >= 1 ? 0 : sampleLipLut(LUT_JAW_ARCH, jxJaw);
    const effMandibleW = chinArchW > jawArchW * 0.82 ? chinArchW : jawArchW * 0.82;
    const chinDropAtU =
      jawDropCenter * effMandibleW -
      pressOffset * 0.45 * effMandibleW -
      labioTuck * mWidth * 0.014 * effMandibleW -
      smileLiftLower * 0.28;
    const minBodyChinV = outerBotEdge + Math.max(6, cg.chinSpan * 0.16);
    const deformedChinV = Math.max(minBodyChinV, restChinV + chinDropAtU);
    const midMandibleV = 0.5 * (outerBotEdge + deformedChinV);
    const jawShearShift = active ? cg.jawShearSlope * chinDropAtU * 0.35 : 0;

    setPt(5, jawU + jawShearShift * 0.5, midMandibleV);
    setPt(6, jawU + jawShearShift, deformedChinV);
  }

  // Suppress unused warning on piv01/omPiv01/sideProfileMix when profile mode inactive
  void piv01;
  void omPiv01;
  void sideProfileMix;

  // Draw lip cross-ribs & outer vermilion contour (soft pink-rose)
  ctx.strokeStyle = 'rgba(244, 114, 182, 0.48)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (const r of [0, 2, 4]) {
    const off = r * MESH_LIP_COLS;
    ctx.moveTo(_meshLipX[off], _meshLipY[off]);
    for (let c = 1; c < MESH_LIP_COLS; c++) {
      ctx.lineTo(_meshLipX[off + c], _meshLipY[off + c]);
    }
  }
  for (let c = 0; c < MESH_LIP_COLS; c += 2) {
    ctx.moveTo(_meshLipX[c], _meshLipY[c]);
    for (let r = 1; r <= 4; r++) {
      const idx = r * MESH_LIP_COLS + c;
      ctx.lineTo(_meshLipX[idx], _meshLipY[idx]);
    }
  }
  ctx.stroke();

  // Draw inner lip opening rim (bright coral-rose)
  ctx.strokeStyle = 'rgba(251, 113, 133, 0.85)';
  ctx.lineWidth = 1.35;
  ctx.beginPath();
  for (const r of [1, 3]) {
    const off = r * MESH_LIP_COLS;
    ctx.moveTo(_meshLipX[off], _meshLipY[off]);
    for (let c = 1; c < MESH_LIP_COLS; c++) {
      ctx.lineTo(_meshLipX[off + c], _meshLipY[off + c]);
    }
  }
  ctx.stroke();

  // Draw mandible / chin deformation grid (amber-orange)
  ctx.strokeStyle = 'rgba(251, 146, 60, 0.68)';
  ctx.lineWidth = 1.1;
  ctx.beginPath();
  for (const r of [5, 6]) {
    const off = r * MESH_LIP_COLS;
    ctx.moveTo(_meshLipX[off], _meshLipY[off]);
    for (let c = 1; c < MESH_LIP_COLS; c++) {
      ctx.lineTo(_meshLipX[off + c], _meshLipY[off + c]);
    }
  }
  for (let c = 0; c < MESH_LIP_COLS; c += 2) {
    const idx4 = 4 * MESH_LIP_COLS + c;
    const idx5 = 5 * MESH_LIP_COLS + c;
    const idx6 = 6 * MESH_LIP_COLS + c;
    ctx.moveTo(_meshLipX[idx4], _meshLipY[idx4]);
    ctx.lineTo(_meshLipX[idx5], _meshLipY[idx5]);
    ctx.lineTo(_meshLipX[idx6], _meshLipY[idx6]);
  }
  ctx.stroke();

  ctx.restore();
}

/**
 * Renders either the Native Eyelid sliding skin curtain mesh or the Overlay eye aperture mesh (cyan/sky).
 */
export function drawEyeDeformMeshOverlay(
  ctx: CanvasRenderingContext2D,
  landmarks: FaceLandmarks,
  cg: CachedMouthGeometry,
  side: 'left' | 'right',
  width: number,
  height: number,
  size: number,
  activeOcular: OcularFrameState | null,
  effIsLive: boolean,
  editingAnchors: boolean,
  effExpression: AvatarExpression,
  effOcularInput: OcularFrameState | null | undefined,
  effEyebrowRaise: number,
  previewMaxEyelidClosure: boolean,
  browCfg: EyebrowConfig,
  browLidCoupling: number
): void {
  const isLeft = side === 'left';
  const cfg = getEyeCustomConfigFast(landmarks, side);
  const liveGazeActive =
    (!editingAnchors || effIsLive) &&
    (effIsLive ||
      effExpression !== 'neutral' ||
      Boolean(effOcularInput) ||
      Math.abs(effEyebrowRaise) > 0.005) &&
    activeOcular !== null;

  const oc = activeOcular;
  const perioTension = Math.max(
    0,
    Math.min(2.0, browCfg.periocularTension ?? DEFAULT_EYEBROW_CONFIG.periocularTension ?? 1.0)
  );
  const rawLowerLidDrv = liveGazeActive && oc
    ? Math.max(0, (oc.lowerLidRaise ?? 0) * 0.85 + (oc.squint ?? 0) * 0.45)
    : 0;
  const eyeLowerLidDrv = Math.round(rawLowerLidDrv * perioTension * 50) / 50;

  const baseClosure = cfg.eyelidClosure;
  const maxClosure = cfg.maxEyelidClosure >= baseClosure ? cfg.maxEyelidClosure : baseClosure;
  const liveBlink = effIsLive && oc ? (isLeft ? oc.blinkLeft : oc.blinkRight) : 0;
  const emoClosure = liveGazeActive && oc
    ? typeof oc.emotionClosure === 'number'
      ? oc.emotionClosure
      : Math.max(0, oc.squint ?? 0) * 0.34
    : 0;
  const baseLookY = liveGazeActive && oc ? (oc.eyeBallY ?? -(oc.gazeYNorm ?? 0)) : 0;
  const eyeMotionCfgFast = getEyeMotionConfigFast(landmarks);
  const rawGazeLidDelta = liveGazeActive
    ? Math.max(-0.09, Math.min(0.12, -baseLookY * 0.16 * eyeMotionCfgFast.eyelidGazeFollow))
    : 0;
  const qGazeLidDelta = Math.round(rawGazeLidDelta * 50) / 50;
  const restingWithEmotion = Math.max(-0.35, Math.min(maxClosure, baseClosure + emoClosure));
  const effectiveClosure =
    !effIsLive && previewMaxEyelidClosure
      ? maxClosure
      : Math.max(
          -0.35,
          Math.min(
            maxClosure,
            restingWithEmotion + (maxClosure - restingWithEmotion) * liveBlink + qGazeLidDelta
          )
        );

  ctx.save();

  if (cfg.eyeRenderMode === 'native-lid') {
    const flm = cg.fullLm;
    const pInnerRaw = isLeft ? flm.leftEyeInner : flm.rightEyeInner;
    const pOuterRaw = isLeft ? flm.leftEyeOuter : flm.rightEyeOuter;
    const pTopRaw = isLeft ? flm.leftEyeTop : flm.rightEyeTop;
    const pBotRaw = isLeft ? flm.leftEyeBottom : flm.rightEyeBottom;
    const uq1Raw = isLeft ? flm.leftUpperLidQ1 : flm.rightUpperLidQ1;
    const uq2Raw = isLeft ? flm.leftUpperLidQ2 : flm.rightUpperLidQ2;
    const lq1Raw = isLeft ? flm.leftLowerLidQ1 : flm.rightLowerLidQ1;
    const lq2Raw = isLeft ? flm.leftLowerLidQ2 : flm.rightLowerLidQ2;
    const uExtra = isLeft ? (landmarks.leftUpperLidExtra ?? []) : (landmarks.rightUpperLidExtra ?? []);
    const lExtra = isLeft ? (landmarks.leftLowerLidExtra ?? []) : (landmarks.rightLowerLidExtra ?? []);
    const hInRaw = isLeft ? flm.leftHiddenLidInner : flm.rightHiddenLidInner;
    const hMidRaw = isLeft ? flm.leftHiddenLid : flm.rightHiddenLid;
    const hOutRaw = isLeft ? flm.leftHiddenLidOuter : flm.rightHiddenLidOuter;
    const hExtra = isLeft ? (landmarks.leftHiddenLidExtra ?? []) : (landmarks.rightHiddenLidExtra ?? []);

    const sx = width / 1000;
    const sy = height / 1000;
    const pInnerX = pInnerRaw.x * sx;
    const pInnerY = pInnerRaw.y * sy;
    const pOuterX = pOuterRaw.x * sx;
    const pOuterY = pOuterRaw.y * sy;
    const cdx = pOuterX - pInnerX;
    const cdy = pOuterY - pInnerY;
    const chordLen = Math.hypot(cdx, cdy);
    if (chordLen < 6) {
      ctx.restore();
      return;
    }

    const ux = cdx / chordLen;
    const uy = cdy / chordLen;
    let nx = -uy;
    let ny = ux;
    const pBotX = pBotRaw.x * sx;
    const pBotY = pBotRaw.y * sy;
    if ((pBotX - pInnerX) * nx + (pBotY - pInnerY) * ny < 0) {
      nx = -nx;
      ny = -ny;
    }
    const projU = (px: number, py: number) => (px - pInnerX) * ux + (py - pInnerY) * uy;
    const projV = (px: number, py: number) => (px - pInnerX) * nx + (py - pInnerY) * ny;

    let nUp = 0;
    _natCtrlX[nUp] = 0;
    _natCtrlY[nUp] = 0;
    nUp++;
    const pushUp = (pt: Point2D) => {
      if (nUp >= 31) return;
      _natCtrlX[nUp] = projU(pt.x * sx, pt.y * sy);
      _natCtrlY[nUp] = projV(pt.x * sx, pt.y * sy);
      nUp++;
    };
    pushUp(uq1Raw);
    pushUp(pTopRaw);
    pushUp(uq2Raw);
    for (let i = 0; i < uExtra.length; i++) pushUp(uExtra[i]);
    _natCtrlX[nUp] = chordLen;
    _natCtrlY[nUp] = 0;
    nUp++;
    sortCtrlPointsByU(_natCtrlX, _natCtrlY, nUp);
    evalCatmullRomChainZeroAlloc(_natCtrlX, _natCtrlY, nUp, _natUpChordU, _natTmpV, NUM_NAT_SAMPLES);
    resampleNatCurveByU(_natUpChordU, _natTmpV, NUM_NAT_SAMPLES, chordLen, _natUpV, false);

    let nLo = 0;
    _natCtrlX[nLo] = 0;
    _natCtrlY[nLo] = 0;
    nLo++;
    const pushLo = (pt: Point2D) => {
      if (nLo >= 31) return;
      _natCtrlX[nLo] = projU(pt.x * sx, pt.y * sy);
      _natCtrlY[nLo] = projV(pt.x * sx, pt.y * sy);
      nLo++;
    };
    pushLo(lq1Raw);
    pushLo(pBotRaw);
    pushLo(lq2Raw);
    for (let i = 0; i < lExtra.length; i++) pushLo(lExtra[i]);
    _natCtrlX[nLo] = chordLen;
    _natCtrlY[nLo] = 0;
    nLo++;
    sortCtrlPointsByU(_natCtrlX, _natCtrlY, nLo);
    evalCatmullRomChainZeroAlloc(_natCtrlX, _natCtrlY, nLo, _natLoChordU, _natTmpV, NUM_NAT_SAMPLES);
    resampleNatCurveByU(_natLoChordU, _natTmpV, NUM_NAT_SAMPLES, chordLen, _natLoV, false);

    let nHid = 0;
    const pushHid = (pt: Point2D) => {
      if (nHid >= 31) return;
      _natCtrlX[nHid] = projU(pt.x * sx, pt.y * sy);
      _natCtrlY[nHid] = projV(pt.x * sx, pt.y * sy);
      nHid++;
    };
    pushHid(hInRaw);
    pushHid(hMidRaw);
    for (let i = 0; i < hExtra.length; i++) pushHid(hExtra[i]);
    pushHid(hOutRaw);
    sortCtrlPointsByU(_natCtrlX, _natCtrlY, nHid);
    evalCatmullRomChainZeroAlloc(_natCtrlX, _natCtrlY, nHid, _natHidChordU, _natTmpV, NUM_NAT_SAMPLES);
    resampleNatCurveByU(_natHidChordU, _natTmpV, NUM_NAT_SAMPLES, chordLen, _natHidV, true);

    const safeMinInteriorBand = Math.max(1.8 * sy, chordLen * 0.032);
    const clNorm = Math.max(0, Math.min(1.0, effectiveClosure));
    for (let s = 0; s < NUM_NAT_SAMPLES; s++) {
      const uFrac = s / (NUM_NAT_SAMPLES - 1);
      const cornerTaper = Math.min(1, Math.min(uFrac, 1 - uFrac) / 0.08);
      const vUp = _natUpV[s];
      const minBand = safeMinInteriorBand * cornerTaper;
      if (vUp - _natHidV[s] < minBand) {
        _natHidV[s] = vUp - minBand;
      }
      const u = uFrac * chordLen;
      _natChordX[s] = pInnerX + ux * u;
      _natChordY[s] = pInnerY + uy * u;
      const vLo = _natLoV[s];
      const meetV = vUp * 0.22 + vLo * 0.78;
      const curUp = vUp + (meetV - vUp) * clNorm;
      const rawCurLo = vLo + (meetV - vLo) * Math.min(1.0, clNorm * 0.92 + eyeLowerLidDrv * 0.35);
      _natCurUpV[s] = curUp;
      _natCurLoV[s] = Math.max(curUp, rawCurLo);
    }

    // Upper hidden-eyelid sliding curtain mesh (cyan)
    ctx.strokeStyle = 'rgba(34, 211, 238, 0.50)';
    ctx.lineWidth = 0.95;
    ctx.beginPath();
    for (const frac of [0, 0.33, 0.67, 1.0]) {
      for (let s = 0; s < NUM_NAT_SAMPLES; s++) {
        const vVal = _natHidV[s] + (_natCurUpV[s] - _natHidV[s]) * frac;
        const px = _natChordX[s] + nx * vVal;
        const py = _natChordY[s] + ny * vVal;
        if (s === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
    }
    for (let k = 0; k <= 10; k++) {
      const s = Math.min(NUM_NAT_SAMPLES - 1, Math.round((k / 10) * (NUM_NAT_SAMPLES - 1)));
      const x0 = _natChordX[s] + nx * _natHidV[s];
      const y0 = _natChordY[s] + ny * _natHidV[s];
      const x1 = _natChordX[s] + nx * _natCurUpV[s];
      const y1 = _natChordY[s] + ny * _natCurUpV[s];
      ctx.moveTo(x0, y0);
      ctx.lineTo(x1, y1);
    }
    ctx.stroke();

    // Lower lid rising curtain mesh (violet-cyan)
    ctx.strokeStyle = 'rgba(167, 139, 250, 0.45)';
    ctx.lineWidth = 0.9;
    ctx.beginPath();
    for (let s = 0; s < NUM_NAT_SAMPLES; s++) {
      const px = _natChordX[s] + nx * _natCurLoV[s];
      const py = _natChordY[s] + ny * _natCurLoV[s];
      if (s === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    for (let s = 0; s < NUM_NAT_SAMPLES; s++) {
      const bandH = Math.max(1.5 * sy, _natUpV[s] - _natHidV[s]);
      const loBandH = Math.max(4 * sy, Math.min(bandH * 0.85, Math.max(4 * sy, (_natLoV[s] - _natUpV[s]) * 0.28)));
      const px = _natChordX[s] + nx * (_natLoV[s] + loBandH);
      const py = _natChordY[s] + ny * (_natLoV[s] + loBandH);
      if (s === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    for (let k = 1; k < 10; k++) {
      const s = Math.min(NUM_NAT_SAMPLES - 1, Math.round((k / 10) * (NUM_NAT_SAMPLES - 1)));
      const bandH = Math.max(1.5 * sy, _natUpV[s] - _natHidV[s]);
      const loBandH = Math.max(4 * sy, Math.min(bandH * 0.85, Math.max(4 * sy, (_natLoV[s] - _natUpV[s]) * 0.28)));
      ctx.moveTo(_natChordX[s] + nx * _natCurLoV[s], _natChordY[s] + ny * _natCurLoV[s]);
      ctx.lineTo(_natChordX[s] + nx * (_natLoV[s] + loBandH), _natChordY[s] + ny * (_natLoV[s] + loBandH));
    }
    ctx.stroke();

    // Crisp live upper & lower eyelid closure rims
    ctx.strokeStyle = 'rgba(34, 211, 238, 0.9)';
    ctx.lineWidth = 1.35;
    ctx.beginPath();
    for (let s = 0; s < NUM_NAT_SAMPLES; s++) {
      const px = _natChordX[s] + nx * _natCurUpV[s];
      const py = _natChordY[s] + ny * _natCurUpV[s];
      if (s === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.stroke();

    ctx.restore();
    return;
  }

  // Overlay mode eye aperture mesh
  const anchorNorm = isLeft ? landmarks.leftEye : landmarks.rightEye;
  const cx = (anchorNorm.x / 1000) * width;
  const cy = (anchorNorm.y / 1000) * height;
  const r = Math.max(4, getEyeNormalizedRadius(landmarks, side) * size);
  const subBrowDeformActive = Boolean(browCfg.subBrowMuscleDeform);
  const effBrowCoupling = Math.max(0, Math.min(2.0, (oc?.browLidCoupling ?? browLidCoupling ?? 1.0)));
  const eyeMuscleLinkScale =
    !editingAnchors || effIsLive ? (subBrowDeformActive ? 1.0 : 0.48) * effBrowCoupling * perioTension : 0;
  const innerDrv = liveGazeActive && oc ? (isLeft ? oc.innerBrowLeft : oc.innerBrowRight) : 0;
  const peakDrv = liveGazeActive && oc ? (isLeft ? oc.browPeakLeft : oc.browPeakRight) : 0;
  const tailDrv = liveGazeActive && oc ? (isLeft ? oc.browTailLeft : oc.browTailRight) : 0;
  const avgBrowDrv = 0.3 * innerDrv + 0.48 * peakDrv + 0.22 * tailDrv;
  const browFurrowNow = liveGazeActive && oc ? Math.max(0, Math.min(1.25, oc.browFurrow ?? 0)) : 0;
  const procerusNow = liveGazeActive && oc ? Math.max(0, Math.min(1.25, oc.procerusTension ?? 0)) : 0;
  const eyeOuterSquintLift = liveGazeActive && oc ? Math.min(0.14, Math.max(0, oc.squint ?? 0) * 0.10 * perioTension) : 0;

  const clTaperRaw = Math.max(0, Math.min(1, (Math.max(0, effectiveClosure) - 0.12) / 0.60));
  const blinkMaskTaper = 1 - clTaperRaw * clTaperRaw * (3 - 2 * clTaperRaw);
  const effMaskLinkScale =
    eyeMuscleLinkScale * (subBrowDeformActive ? 1.0 : 0.42) * blinkMaskTaper;

  const baseMask = cfg.mask;
  _browLinkedEyeMaskScratch.widthScale = baseMask.widthScale;
  _browLinkedEyeMaskScratch.heightScale = Math.max(
    0.2,
    Math.min(1.5, baseMask.heightScale * (1 + avgBrowDrv * 0.14 * effMaskLinkScale - procerusNow * 0.04 * perioTension * blinkMaskTaper))
  );
  _browLinkedEyeMaskScratch.upperArch = Math.max(
    -0.25,
    Math.min(1.0, baseMask.upperArch + avgBrowDrv * 0.15 * effMaskLinkScale - procerusNow * 0.05 * perioTension * blinkMaskTaper)
  );
  _browLinkedEyeMaskScratch.upperPeakX = baseMask.upperPeakX;
  _browLinkedEyeMaskScratch.lowerArch = Math.max(
    -0.25,
    Math.min(1.0, baseMask.lowerArch - Math.max(0, browFurrowNow) * 0.06 * effMaskLinkScale - Math.min(0.45, eyeLowerLidDrv * 0.42))
  );
  _browLinkedEyeMaskScratch.lowerPeakX = baseMask.lowerPeakX;
  _browLinkedEyeMaskScratch.tiltDeg = baseMask.tiltDeg + (tailDrv - innerDrv) * 7.5 * effMaskLinkScale;
  _browLinkedEyeMaskScratch.innerLift = baseMask.innerLift + (innerDrv * 0.12 - browFurrowNow * 0.08 - procerusNow * 0.06) * effMaskLinkScale;
  _browLinkedEyeMaskScratch.outerLift = baseMask.outerLift + tailDrv * 0.10 * effMaskLinkScale + eyeOuterSquintLift;
  _browLinkedEyeMaskScratch.feather = baseMask.feather;

  _browLinkedEyeCfgScratch.eyelidClosure = cfg.eyelidClosure;
  _browLinkedEyeCfgScratch.maxEyelidClosure = cfg.maxEyelidClosure;
  _browLinkedEyeCfgScratch.pupilOffsetX = cfg.pupilOffsetX;
  _browLinkedEyeCfgScratch.pupilOffsetY = cfg.pupilOffsetY;
  _browLinkedEyeCfgScratch.maskPreset = cfg.maskPreset;

  const maskBez = computeEyeMaskBezierInto(
    cx,
    cy,
    r,
    side,
    _browLinkedEyeCfgScratch,
    effectiveClosure,
    _meshEyeMaskBezScratch
  );

  // Draw Bezier aperture + cross-ribs across upper/lower curves
  const steps = 12;
  ctx.strokeStyle = 'rgba(56, 189, 248, 0.58)';
  ctx.lineWidth = 1.05;
  ctx.beginPath();
  for (let i = 0; i <= steps; i++) {
    const u = i / steps;
    if (u <= 0.5) {
      const t = u * 2;
      const omt = 1 - t;
      const upX =
        omt * omt * omt * maskBez.inner.x +
        3 * omt * omt * t * maskBez.u1c1.x +
        3 * omt * t * t * maskBez.u1c2.x +
        t * t * t * maskBez.upperPeak.x;
      const upY =
        omt * omt * omt * maskBez.inner.y +
        3 * omt * omt * t * maskBez.u1c1.y +
        3 * omt * t * t * maskBez.u1c2.y +
        t * t * t * maskBez.upperPeak.y;
      const loX =
        omt * omt * omt * maskBez.inner.x +
        3 * omt * omt * t * maskBez.l2c2.x +
        3 * omt * t * t * maskBez.l2c1.x +
        t * t * t * maskBez.lowerTrough.x;
      const loY =
        omt * omt * omt * maskBez.inner.y +
        3 * omt * omt * t * maskBez.l2c2.y +
        3 * omt * t * t * maskBez.l2c1.y +
        t * t * t * maskBez.lowerTrough.y;
      ctx.moveTo(upX, upY);
      ctx.lineTo(loX, loY);
    } else {
      const t = (u - 0.5) * 2;
      const omt = 1 - t;
      const upX =
        omt * omt * omt * maskBez.upperPeak.x +
        3 * omt * omt * t * maskBez.u2c1.x +
        3 * omt * t * t * maskBez.u2c2.x +
        t * t * t * maskBez.outer.x;
      const upY =
        omt * omt * omt * maskBez.upperPeak.y +
        3 * omt * omt * t * maskBez.u2c1.y +
        3 * omt * t * t * maskBez.u2c2.y +
        t * t * t * maskBez.outer.y;
      const loX =
        omt * omt * omt * maskBez.lowerTrough.x +
        3 * omt * omt * t * maskBez.l1c2.x +
        3 * omt * t * t * maskBez.l1c1.x +
        t * t * t * maskBez.outer.x;
      const loY =
        omt * omt * omt * maskBez.lowerTrough.y +
        3 * omt * omt * t * maskBez.l1c2.y +
        3 * omt * t * t * maskBez.l1c1.y +
        t * t * t * maskBez.outer.y;
      ctx.moveTo(upX, upY);
      ctx.lineTo(loX, loY);
    }
  }
  ctx.stroke();

  ctx.strokeStyle = 'rgba(34, 211, 238, 0.88)';
  ctx.lineWidth = 1.35;
  ctx.beginPath();
  ctx.moveTo(maskBez.inner.x, maskBez.inner.y);
  ctx.bezierCurveTo(maskBez.u1c1.x, maskBez.u1c1.y, maskBez.u1c2.x, maskBez.u1c2.y, maskBez.upperPeak.x, maskBez.upperPeak.y);
  ctx.bezierCurveTo(maskBez.u2c1.x, maskBez.u2c1.y, maskBez.u2c2.x, maskBez.u2c2.y, maskBez.outer.x, maskBez.outer.y);
  ctx.bezierCurveTo(maskBez.l1c1.x, maskBez.l1c1.y, maskBez.l1c2.x, maskBez.l1c2.y, maskBez.lowerTrough.x, maskBez.lowerTrough.y);
  ctx.bezierCurveTo(maskBez.l2c1.x, maskBez.l2c1.y, maskBez.l2c2.x, maskBez.l2c2.y, maskBez.inner.x, maskBez.inner.y);
  ctx.stroke();

  ctx.restore();
}

/**
 * Renders the curved Eyebrow Muscle Spline Mesh (violet) and supraorbital eyelid guard line (dashed yellow).
 */
export function drawBrowDeformMeshOverlay(
  ctx: CanvasRenderingContext2D,
  cg: CachedMouthGeometry,
  size: number,
  isLeft: boolean,
  browCfg: EyebrowConfig,
  liveState: MeshBrowLiveState
): void {
  const flm = cg.fullLm;
  const inNorm = isLeft ? flm.leftBrowInner : flm.rightBrowInner;
  const pkNorm = isLeft ? flm.leftBrowPeak : flm.rightBrowPeak;
  const tlNorm = isLeft ? flm.leftBrowTail : flm.rightBrowTail;
  const eyeTopPx = isLeft ? cg.leTop : cg.reTop;
  const eyeCenterPx = isLeft ? cg.le : cg.re;
  const hiddenLidTopNorm = isLeft ? flm.leftHiddenLid : flm.rightHiddenLid;

  let bInX: number;
  let bInY: number;
  let bPkX: number;
  let bPkY: number;
  let bTlX: number;
  let bTlY: number;
  let effDInnerY = 0;
  let effDPeakY = 0;
  let effDTailY = 0;
  let inwardSign = isLeft ? 1 : -1;
  let pinchPx = 0;
  let eyeRadiusPx: number;
  let guardY: number;

  if (liveState.active) {
    bInX = liveState.bInX;
    bInY = liveState.bInY;
    bPkX = liveState.bPkX;
    bPkY = liveState.bPkY;
    bTlX = liveState.bTlX;
    bTlY = liveState.bTlY;
    effDInnerY = liveState.effDInnerY;
    effDPeakY = liveState.effDPeakY;
    effDTailY = liveState.effDTailY;
    inwardSign = liveState.inwardSign;
    pinchPx = liveState.pinchPx;
    eyeRadiusPx = liveState.eyeRadiusPx;
    guardY = browCfg.subBrowMuscleDeform ? liveState.safeFloorY : liveState.lidGuardY;
  } else {
    const rawInX = (inNorm.x / 1000) * size;
    bInY = (inNorm.y / 1000) * size;
    bPkX = (pkNorm.x / 1000) * size;
    bPkY = (pkNorm.y / 1000) * size;
    const rawTlX = (tlNorm.x / 1000) * size;
    bTlY = (tlNorm.y / 1000) * size;
    const spanMidX = (rawInX + rawTlX) * 0.5;
    bInX = spanMidX + (rawInX - spanMidX) * browCfg.lengthScale;
    bTlX = spanMidX + (rawTlX - spanMidX) * browCfg.lengthScale;
    eyeRadiusPx = Math.max(8, getEyeNormalizedRadius(cg.fullLm, isLeft ? 'left' : 'right') * size);
    const hiddenLidTopY = (hiddenLidTopNorm.y / 1000) * size;
    const eyeCfgB = getEyeCustomConfigFast(cg.fullLm, isLeft ? 'left' : 'right');
    const isNativeLid = eyeCfgB.eyeRenderMode === 'native-lid';
    const lidGuardY = isNativeLid
      ? Math.min(eyeTopPx.y - Math.max(4, eyeRadiusPx * 0.24), hiddenLidTopY - 2)
      : eyeTopPx.y - Math.max(2.5, eyeRadiusPx * 0.16);
    const browMaxY = Math.max(bInY, bPkY, bTlY);
    const rawSafeFloorY = Math.min(eyeCenterPx.y - eyeRadiusPx * 0.14, Math.max(browMaxY + 14, eyeTopPx.y + eyeRadiusPx * 0.16));
    const safeFloorY = isNativeLid
      ? Math.max(browMaxY + 3, Math.min(rawSafeFloorY, eyeTopPx.y - 2, hiddenLidTopY))
      : rawSafeFloorY;
    guardY = browCfg.subBrowMuscleDeform ? safeFloorY : lidGuardY;
  }

  const inX = bInX + inwardSign * pinchPx;
  const inY = bInY + effDInnerY;
  const pkX = bPkX + inwardSign * pinchPx * 0.35;
  const pkY = bPkY + effDPeakY;
  const tlX = bTlX;
  const tlY = bTlY + effDTailY;
  const ctrlX = 2 * pkX - 0.5 * (inX + tlX);
  const ctrlY = 2 * pkY - 0.5 * (inY + tlY);

  const halfBand = Math.max(2.5, eyeRadiusPx * (browCfg.subBrowMuscleDeform ? 0.32 : 0.18) * browCfg.thickness);
  const useSpline = liveState.active && liveState.sortedCount >= 3;
  if (useSpline) {
    const pEnd = liveState.sortProj[liveState.sortedCount - 1] || 1;
    for (let si = 0; si < liveState.sortedCount; si++) {
      const frac = Math.max(0, Math.min(1, liveState.sortProj[si] / pEnd));
      _browTargetX[si] = liveState.sortX[si] + inwardSign * pinchPx * (1 - frac);
      _browTargetY[si] = liveState.sortY[si] + liveState.sortDy[si];
    }
    evalCatmullRomChainZeroAlloc(
      _browTargetX,
      _browTargetY,
      liveState.sortedCount,
      _meshBrowMidX,
      _meshBrowMidY,
      MESH_BROW_COLS
    );
  }

  for (let i = 0; i < MESH_BROW_COLS; i++) {
    const t = i / (MESH_BROW_COLS - 1);
    let bx: number;
    let by: number;
    let tx: number;
    let ty: number;
    if (useSpline) {
      bx = _meshBrowMidX[i];
      by = _meshBrowMidY[i];
      const p0 = i > 0 ? i - 1 : 0;
      const p1 = i < MESH_BROW_COLS - 1 ? i + 1 : MESH_BROW_COLS - 1;
      tx = _meshBrowMidX[p1] - _meshBrowMidX[p0];
      ty = _meshBrowMidY[p1] - _meshBrowMidY[p0];
    } else {
      const omt = 1 - t;
      bx = omt * omt * inX + 2 * omt * t * ctrlX + t * t * tlX;
      by = omt * omt * inY + 2 * omt * t * ctrlY + t * t * tlY;
      tx = 2 * omt * (ctrlX - inX) + 2 * t * (tlX - ctrlX);
      ty = 2 * omt * (ctrlY - inY) + 2 * t * (tlY - ctrlY);
      _meshBrowMidX[i] = bx;
      _meshBrowMidY[i] = by;
    }
    const len = Math.hypot(tx, ty) || 1;
    let nx = -ty / len;
    let ny = tx / len;
    if (ny > 0) {
      nx = -nx;
      ny = -ny;
    }
    const taper = t <= 0.5 ? 1.0 - t * 0.1 : Math.max(0.32, 0.95 - (t - 0.5) * 1.15);
    const hw = halfBand * taper;
    _meshBrowUpperX[i] = bx + nx * hw;
    _meshBrowUpperY[i] = by + ny * hw;
    _meshBrowLowerX[i] = bx - nx * hw * 0.85;
    _meshBrowLowerY[i] = by - ny * hw * 0.85;
  }

  ctx.save();
  ctx.strokeStyle = 'rgba(192, 132, 252, 0.72)';
  ctx.lineWidth = 1.1;
  ctx.beginPath();
  for (let r = 0; r < 3; r++) {
    const arrX = r === 0 ? _meshBrowUpperX : r === 1 ? _meshBrowMidX : _meshBrowLowerX;
    const arrY = r === 0 ? _meshBrowUpperY : r === 1 ? _meshBrowMidY : _meshBrowLowerY;
    ctx.moveTo(arrX[0], arrY[0]);
    for (let i = 1; i < MESH_BROW_COLS; i++) {
      ctx.lineTo(arrX[i], arrY[i]);
    }
  }
  for (let i = 0; i < MESH_BROW_COLS; i++) {
    ctx.moveTo(_meshBrowUpperX[i], _meshBrowUpperY[i]);
    ctx.lineTo(_meshBrowLowerX[i], _meshBrowLowerY[i]);
  }
  ctx.stroke();

  // Dashed supraorbital eyelid protection guard boundary
  const gLeft = Math.min(bInX, bTlX) - 6;
  const gRight = Math.max(bInX, bTlX) + 6;
  ctx.strokeStyle = 'rgba(250, 204, 21, 0.45)';
  ctx.lineWidth = 1;
  ctx.setLineDash([4, 3]);
  ctx.beginPath();
  ctx.moveTo(gLeft, guardY);
  ctx.lineTo(gRight, guardY);
  ctx.stroke();
  ctx.restore();
}
