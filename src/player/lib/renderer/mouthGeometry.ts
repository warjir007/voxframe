// Cached mouth/face geometry (cg): landmark-derived anchors, lip LUT inputs
// and cheek-grid rest geometry, rebuilt only when its cache key changes.
// Moved verbatim from renderLipSyncFrame; behaviour unchanged.

import { deriveThroatAnchor, estimateMouthPerspectiveFromLandmarks, resolveFullLandmarks } from '../../../core/anchorStorage';
import { evalPchipN, smoothstep, toPx } from './math';
import { CHEEK_GRID_NX, CHEEK_GRID_NY, CHEEK_GRID_STRIDE, CHEEK_VERTS, LIP_LUT_N, dedupeSortedLipPts, lutChinDropW, lutRestBot, lutRestChinV, lutRestInnerBot, lutRestInnerTop, lutRestThickBot, lutRestThickTop, lutRestTop } from './mouth';
import { R } from './state';
import { JAW_DROP_HEADROOM } from './mouthMotion';
import { LocalPt } from './types';
import type { CachedMouthGeometry } from './types';
import type { FaceLandmarks, MouthStyle } from '../../../core/types';

export interface MouthGeometryContext {
  width: number;
  landmarks: FaceLandmarks;
  mouthStyle: MouthStyle;
  perspEnabled: boolean;
  perspFarDampen: number;
  perspJawFollow: number;
  perspPitchDeg: number;
  perspYawDeg: number;
  size: number;
}

export interface MouthGeometryResult {
  cg: CachedMouthGeometry;
  ml: CachedMouthGeometry['ml'];
  mr: CachedMouthGeometry['mr'];
  ul: CachedMouthGeometry['ul'];
  ll: CachedMouthGeometry['ll'];
  chin: CachedMouthGeometry['chin'];
  throat: CachedMouthGeometry['throat'];
  le: CachedMouthGeometry['le'];
  re: CachedMouthGeometry['re'];
  leInner: CachedMouthGeometry['leInner'];
  leOuter: CachedMouthGeometry['leOuter'];
  leTop: CachedMouthGeometry['leTop'];
  leBot: CachedMouthGeometry['leBot'];
  lb: CachedMouthGeometry['lb'];
  reInner: CachedMouthGeometry['reInner'];
  reOuter: CachedMouthGeometry['reOuter'];
  reTop: CachedMouthGeometry['reTop'];
  reBot: CachedMouthGeometry['reBot'];
  rb: CachedMouthGeometry['rb'];
  mouthCenterX: number;
  mouthCenterY: number;
  mouthWidth: number;
  halfW: number;
  chinSpan: number;
  theta: number;
  cosT: number;
  sinT: number;
}

/** Return the cached geometry bundle plus its destructured anchor points. */
export function resolveMouthGeometry(frame: MouthGeometryContext): MouthGeometryResult {
  const { width, landmarks, mouthStyle, perspEnabled, perspFarDampen, perspJawFollow, perspPitchDeg, perspYawDeg, size } = frame;
  const cg =
    R._cachedMouthGeom &&
    R._cachedMouthGeom.landmarksRef === landmarks &&
    R._cachedMouthGeom.size === size &&
    R._cachedMouthGeom.mouthStyle === mouthStyle &&
    R._cachedMouthGeom.ulX === landmarks.upperLip.x &&
    R._cachedMouthGeom.ulY === landmarks.upperLip.y &&
    R._cachedMouthGeom.llX === landmarks.lowerLip.x &&
    R._cachedMouthGeom.llY === landmarks.lowerLip.y &&
    R._cachedMouthGeom.uiX === landmarks.upperInnerLip?.x &&
    R._cachedMouthGeom.uiY === landmarks.upperInnerLip?.y &&
    R._cachedMouthGeom.liX === landmarks.lowerInnerLip?.x &&
    R._cachedMouthGeom.liY === landmarks.lowerInnerLip?.y &&
    R._cachedMouthGeom.mlX === landmarks.mouthLeft.x &&
    R._cachedMouthGeom.mlY === landmarks.mouthLeft.y &&
    R._cachedMouthGeom.leX === landmarks.leftEye.x &&
    R._cachedMouthGeom.reX === landmarks.rightEye.x &&
    R._cachedMouthGeom.chinX === landmarks.chinBottom.x &&
    R._cachedMouthGeom.chinY === landmarks.chinBottom.y &&
    R._cachedMouthGeom.chinJawLeftX === landmarks.chinJawLeft?.x &&
    R._cachedMouthGeom.chinJawLeftY === landmarks.chinJawLeft?.y &&
    R._cachedMouthGeom.chinLeftX === landmarks.chinLeft?.x &&
    R._cachedMouthGeom.chinLeftY === landmarks.chinLeft?.y &&
    R._cachedMouthGeom.chinRightX === landmarks.chinRight?.x &&
    R._cachedMouthGeom.chinRightY === landmarks.chinRight?.y &&
    R._cachedMouthGeom.chinJawRightX === landmarks.chinJawRight?.x &&
    R._cachedMouthGeom.chinJawRightY === landmarks.chinJawRight?.y &&
    R._cachedMouthGeom.throatX === landmarks.throat?.x &&
    R._cachedMouthGeom.throatY === landmarks.throat?.y &&
    R._cachedMouthGeom.upperLipExtraRef === landmarks.upperLipExtra &&
    R._cachedMouthGeom.lowerLipExtraRef === landmarks.lowerLipExtra &&
    R._cachedMouthGeom.upperExtraLen === (landmarks.upperLipExtra?.length ?? 0) &&
    R._cachedMouthGeom.lowerExtraLen === (landmarks.lowerLipExtra?.length ?? 0) &&
    R._cachedMouthGeom.upperInnerExtraRef === landmarks.upperInnerLipExtra &&
    R._cachedMouthGeom.lowerInnerExtraRef === landmarks.lowerInnerLipExtra &&
    R._cachedMouthGeom.upperInnerExtraLen === (landmarks.upperInnerLipExtra?.length ?? 0) &&
    R._cachedMouthGeom.lowerInnerExtraLen === (landmarks.lowerInnerLipExtra?.length ?? 0) &&
    R._cachedMouthGeom.perspEnabled === perspEnabled &&
    R._cachedMouthGeom.perspYawDeg === perspYawDeg &&
    R._cachedMouthGeom.perspPitchDeg === perspPitchDeg &&
    R._cachedMouthGeom.perspJawFollow === perspJawFollow &&
    R._cachedMouthGeom.perspFarDampen === perspFarDampen
      ? R._cachedMouthGeom
      : (() => {
          const fullLm = resolveFullLandmarks(landmarks);
          const ml = toPx(fullLm.mouthLeft, size);
          const mr = toPx(fullLm.mouthRight, size);
          const ul = toPx(fullLm.upperLip, size);
          const ll = toPx(fullLm.lowerLip, size);
          const chin = toPx(fullLm.chinBottom, size);
          const throat = toPx(fullLm.throat ?? deriveThroatAnchor(landmarks), size);
          const le = toPx(fullLm.leftEye, size);
          const re = toPx(fullLm.rightEye, size);
          const leInner = toPx(fullLm.leftEyeInner, size);
          const leOuter = toPx(fullLm.leftEyeOuter, size);
          const leTop = toPx(fullLm.leftEyeTop, size);
          const leBot = toPx(fullLm.leftEyeBottom, size);
          const lb = toPx(fullLm.leftBrowPeak ?? fullLm.leftBrow, size);
          const reInner = toPx(fullLm.rightEyeInner, size);
          const reOuter = toPx(fullLm.rightEyeOuter, size);
          const reTop = toPx(fullLm.rightEyeTop, size);
          const reBot = toPx(fullLm.rightEyeBottom, size);
          const rb = toPx(fullLm.rightBrowPeak ?? fullLm.rightBrow, size);

          const mouthCenterX = (ml.x + mr.x) * 0.5;
          const mouthCenterY = (ul.y + ll.y) * 0.5;
          const rawDx = mr.x - ml.x;
          const rawDy = mr.y - ml.y;
          const mouthWidth = Math.max(28, Math.hypot(rawDx, rawDy));
          const halfW = mouthWidth * 0.5;
          const chinSpan = Math.max(36, Math.hypot(chin.x - ul.x, chin.y - ul.y), chin.y - ul.y);
          const theta = Math.hypot(rawDx, rawDy) > 2 ? Math.atan2(rawDy, rawDx) : 0;
          const cosT = Math.cos(theta);
          const sinT = Math.sin(theta);
          const lipGapProj = (ll.x - ul.x) * -sinT + (ll.y - ul.y) * cosT;
          const restHalfGap = Math.max(0.5, Math.min(mouthWidth * 0.14, lipGapProj * 0.5));
          const eyeSpan = Math.max(36, Math.hypot(re.x - le.x, re.y - le.y));

          const toL = (pt: { x: number; y: number }): LocalPt => {
            const ldx = pt.x - mouthCenterX;
            const ldy = pt.y - mouthCenterY;
            return { u: ldx * cosT + ldy * sinT, v: -ldx * sinT + ldy * cosT };
          };
          const toLF = (pt: { x: number; y: number }): LocalPt => toL(toPx(pt, size));

          const leBotL = toL(leBot);
          const reBotL = toL(reBot);
          const lowerEyeClearanceV = Math.max(mouthWidth * 0.64, Math.min(-leBotL.v, -reBotL.v) - 3);
          const cheekTopReach = Math.max(mouthWidth * 0.72, Math.min(mouthWidth * 1.38, lowerEyeClearanceV * 0.9));
          const cheekHalfWBase = Math.max(mouthWidth * 1.62, eyeSpan * 0.96);

          const mlL = toLF(fullLm.mouthLeft);
          const mrL = toLF(fullLm.mouthRight);
          const ullL = toLF(fullLm.upperLipLeft);
          const ulL = toLF(fullLm.upperLip);
          const ulrL = toLF(fullLm.upperLipRight);
          const lllL = toLF(fullLm.lowerLipLeft);
          const llL = toLF(fullLm.lowerLip);
          const llrL = toLF(fullLm.lowerLipRight);
          const uiL = toLF(fullLm.upperInnerLip);
          const liL = toLF(fullLm.lowerInnerLip);
          const chinJawLeftL = toLF(fullLm.chinJawLeft);
          const chinLeftL = toLF(fullLm.chinLeft);
          const chinL = toLF(fullLm.chinBottom);
          const chinRightL = toLF(fullLm.chinRight);
          const chinJawRightL = toLF(fullLm.chinJawRight);

          const chinHalfSpanU = Math.max(
            mouthWidth * 1.45,
            eyeSpan * 0.88,
            Math.abs(chinJawLeftL.u) + mouthWidth * 0.18,
            Math.abs(chinJawRightL.u) + mouthWidth * 0.18
          );
          const inv2ChinHalfSpanU = 1 / (2 * chinHalfSpanU);
          const chinOrdered = dedupeSortedLipPts(
            [chinJawLeftL, chinLeftL, chinL, chinRightL, chinJawRightL].sort((a, b) => a.u - b.u)
          );
          const chinDropWeightsOrdered = dedupeSortedLipPts(
            [
              { u: chinJawLeftL.u, v: 0.66 },
              { u: chinLeftL.u, v: 0.92 },
              { u: chinL.u, v: 1.0 },
              { u: chinRightL.u, v: 0.92 },
              { u: chinJawRightL.u, v: 0.66 },
            ].sort((a, b) => a.u - b.u)
          );
          const chinMinU = chinOrdered[0].u;
          const chinMaxU = chinOrdered[chinOrdered.length - 1].u;
          for (let i = 0; i <= LIP_LUT_N; i++) {
            const uSample = -chinHalfSpanU + (i / LIP_LUT_N) * 2 * chinHalfSpanU;
            if (uSample < chinMinU) {
              const outDist = chinMinU - uSample;
              const outSpan = Math.max(6, chinHalfSpanU + chinMinU);
              const outT = Math.min(1, outDist / outSpan);
              lutRestChinV[i] = chinOrdered[0].v - outDist * 0.18;
              lutChinDropW[i] = 0.66 * (0.5 * (1 + Math.cos(Math.PI * outT)));
            } else if (uSample > chinMaxU) {
              const outDist = uSample - chinMaxU;
              const outSpan = Math.max(6, chinHalfSpanU - chinMaxU);
              const outT = Math.min(1, outDist / outSpan);
              lutRestChinV[i] = chinOrdered[chinOrdered.length - 1].v - outDist * 0.18;
              lutChinDropW[i] = 0.66 * (0.5 * (1 + Math.cos(Math.PI * outT)));
            } else {
              lutRestChinV[i] = evalPchipN(chinOrdered, uSample);
              lutChinDropW[i] = Math.max(0, Math.min(1, evalPchipN(chinDropWeightsOrdered, uSample)));
            }
          }

          const chinEarlyDist = Math.max(12, chinL.v - llL.v);
          const chinLocalVPre = Math.max(mouthWidth * 0.42, chinL.v);
          const chinMaxRestV = Math.max(
            chinLocalVPre,
            chinJawLeftL.v,
            chinLeftL.v,
            chinRightL.v,
            chinJawRightL.v
          );
          // Resting-range jaw travel (unchanged for ordinary speech)...
          const maxJawDropBase = Math.min(
            chinSpan * 0.72,
            Math.max(mouthWidth * 0.36, Math.min(mouthWidth * 0.56, chinSpan * 0.64))
          );
          // ...plus headroom so wide-open vowels (a/ah/aw) can drop the jaw much
          // further than the linear range. The mouth stage only spends this extra
          // travel at high openness (see JAW_DROP_HEADROOM in mouthStage).
          const maxJawDrop = Math.min(chinSpan * 0.92, maxJawDropBase * JAW_DROP_HEADROOM);
          const submentalTaperSpan = Math.max(
            14,
            Math.min(chinSpan * 0.56, Math.max(chinEarlyDist * 0.52, maxJawDropBase * 0.92))
          );
          const chinFloorEndPre = chinMaxRestV + maxJawDrop + submentalTaperSpan;
          const cheekBotEnd = chinMaxRestV + maxJawDropBase * 0.48 + Math.max(8, eyeSpan * 0.10);

          const upperExtraL = fullLm.upperLipExtra.map(toLF);
          const lowerExtraL = fullLm.lowerLipExtra.map(toLF);
          const upperOrdered = dedupeSortedLipPts(
            [mlL, ullL, ulL, ulrL, ...upperExtraL, mrL].sort((a, b) => a.u - b.u)
          );
          const lowerOrdered = dedupeSortedLipPts(
            [mlL, lllL, llL, llrL, ...lowerExtraL, mrL].sort((a, b) => a.u - b.u)
          );
          const ullIn = { u: ullL.u, v: ullL.v + Math.max(0, uiL.v - ulL.v) * 0.72 };
          const ulrIn = { u: ulrL.u, v: ulrL.v + Math.max(0, uiL.v - ulL.v) * 0.72 };
          const lllIn = { u: lllL.u, v: lllL.v - Math.max(0, llL.v - liL.v) * 0.72 };
          const llrIn = { u: llrL.u, v: llrL.v - Math.max(0, llL.v - liL.v) * 0.72 };
          // Inner wet-line multi-anchors (MediaPipe one-click) drive the inner
          // rim directly when present; otherwise fall back to the derived
          // 0.72-thickness shoulders so old profiles render unchanged.
          const innerCornerLL = toLF(fullLm.innerCornerLeft);
          const innerCornerRL = toLF(fullLm.innerCornerRight);
          const upperInnerExtraL = fullLm.upperInnerLipExtra.map(toLF);
          const lowerInnerExtraL = fullLm.lowerInnerLipExtra.map(toLF);
          const innerUpperOrdered = dedupeSortedLipPts(
            (upperInnerExtraL.length > 0
              ? [innerCornerLL, ...upperInnerExtraL, uiL, innerCornerRL]
              : [mlL, ullIn, uiL, ulrIn, mrL]
            ).sort((a, b) => a.u - b.u)
          );
          const innerLowerOrdered = dedupeSortedLipPts(
            (lowerInnerExtraL.length > 0
              ? [innerCornerLL, ...lowerInnerExtraL, liL, innerCornerRL]
              : [mlL, lllIn, liL, llrIn, mrL]
            ).sort((a, b) => a.u - b.u)
          );

          const uLeft = mlL.u;
          const uRight = Math.max(uLeft + 8, mrL.u);
          const localSpan = uRight - uLeft;
          const uMidTop = Math.max(uLeft + 4, Math.min(uRight - 4, ulL.u));
          const uMidBot = Math.max(uLeft + 4, Math.min(uRight - 4, llL.u));

          // Optional side-angle / full side-profile mouth perspective invariants (0 overhead when disabled)
          const yawRadGeom = (perspYawDeg * Math.PI) / 180;
          const sinYawGeom = Math.sin(yawRadGeom);
          const absSinYawGeom = Math.abs(sinYawGeom);
          const farSideSign = perspEnabled ? (sinYawGeom < -0.02 ? -1 : sinYawGeom > 0.02 ? 1 : 0) : 0;
          const sideProfileMix =
            perspEnabled && farSideSign !== 0
              ? Math.max(0, Math.min(1, (Math.abs(perspYawDeg) - 42) / 42))
              : 0;
          const midLipU = 0.5 * (uMidTop + uMidBot);
          const obliquePivotU = midLipU * Math.min(1, absSinYawGeom * 1.15 + 0.25);
          const frontSideU = farSideSign > 0 ? uRight : farSideSign < 0 ? uLeft : midLipU;
          const perspPivotU = perspEnabled
            ? obliquePivotU + (frontSideU - obliquePivotU) * (sideProfileMix * 0.62)
            : 0;
          const chinMidOffsetU = chinL.u - 0.5 * (ulL.u + llL.u);
          const chinDropDistGeom = Math.max(16, chinL.v - llL.v);
          const rawChinSlope = Math.max(-0.72, Math.min(0.72, chinMidOffsetU / chinDropDistGeom));
          const jawShearSlope = perspEnabled
            ? Math.max(
                -0.78,
                Math.min(
                  0.78,
                  rawChinSlope * perspJawFollow -
                    sinYawGeom * (0.16 + 0.10 * sideProfileMix) * (1 - perspJawFollow * 0.28) * absSinYawGeom
                )
              )
            : 0;

          const spanTopL = Math.max(4, uMidTop - uLeft);
          const spanTopR = Math.max(4, uRight - uMidTop);
          const ratioTopL = Math.max(0.22, Math.min(0.78, (uMidTop - ullL.u) / spanTopL));
          const ratioTopR = Math.max(0.22, Math.min(0.78, (ulrL.u - uMidTop) / spanTopR));
          const powTopL = Math.log(0.5) / Math.log(ratioTopL);
          const powTopR = Math.log(0.5) / Math.log(ratioTopR);

          const spanBotL = Math.max(4, uMidBot - uLeft);
          const spanBotR = Math.max(4, uRight - uMidBot);
          const ratioBotL = Math.max(0.22, Math.min(0.78, (uMidBot - lllL.u) / spanBotL));
          const ratioBotR = Math.max(0.22, Math.min(0.78, (llrL.u - uMidBot) / spanBotR));
          const powBotL = Math.log(0.5) / Math.log(ratioBotL);
          const powBotR = Math.log(0.5) / Math.log(ratioBotR);

          const ullChordV = mlL.v + (ulL.v - mlL.v) * (1 - ratioTopL);
          const ulrChordV = mrL.v + (ulL.v - mrL.v) * (1 - ratioTopR);
          const topSideLiftL = Math.max(-0.18, Math.min(0.28, (ullChordV - ullL.v) / Math.max(6, mouthWidth * 0.24)));
          const topSideLiftR = Math.max(-0.18, Math.min(0.28, (ulrChordV - ulrL.v) / Math.max(6, mouthWidth * 0.24)));

          const lllChordV = mlL.v + (llL.v - mlL.v) * (1 - ratioBotL);
          const llrChordV = mrL.v + (llL.v - mrL.v) * (1 - ratioBotR);
          const botSideDropL = Math.max(-0.18, Math.min(0.28, (lllL.v - lllChordV) / Math.max(6, mouthWidth * 0.24)));
          const botSideDropR = Math.max(-0.18, Math.min(0.28, (llrL.v - llrChordV) / Math.max(6, mouthWidth * 0.24)));

          const cupidBase =
            mouthStyle === 'lips'
              ? Math.min(0.18, ((ulL.v - 0.5 * (ullL.v + ulrL.v)) / Math.max(6, mouthWidth * 0.16)) * 0.12)
              : 0;

          // Bake static inner-rim & outer lip-ring LUTs once per geometry change (thickness converges to 0 at corners)
          for (let i = 0; i <= LIP_LUT_N; i++) {
            const t01 = i / LIP_LUT_N;
            const uSample = uLeft + t01 * localSpan;
            const rawOutTop = evalPchipN(upperOrdered, uSample);
            const rawOutBot = evalPchipN(lowerOrdered, uSample);
            const rawInTop = evalPchipN(innerUpperOrdered, uSample);
            const rawInBot = evalPchipN(innerLowerOrdered, uSample);
            const inMid = 0.5 * (rawInTop + rawInBot);
            const inTop = Math.max(rawOutTop, Math.min(inMid, rawInTop));
            const inBot = Math.min(rawOutBot, Math.max(inMid, rawInBot));
            const archBell = Math.sin(Math.PI * t01);
            const cornerLock = i === 0 || i === LIP_LUT_N ? 0 : Math.min(1, archBell * 3.5);
            const minEnv =
              (mouthStyle === 'lips' ? mouthWidth * 0.044 : mouthWidth * 0.022) *
              Math.pow(Math.max(0, archBell), 0.78);
            const thickT = Math.max(inTop - rawOutTop, minEnv) * cornerLock;
            const thickB = Math.max(rawOutBot - inBot, minEnv * 1.15) * cornerLock;
            lutRestInnerTop[i] = inTop;
            lutRestInnerBot[i] = inBot;
            lutRestThickTop[i] = thickT;
            lutRestThickBot[i] = thickB;
            lutRestTop[i] = inTop - thickT;
            lutRestBot[i] = inBot + thickB;
          }

          // Precompute static cheek lattice weights once per geometry
          const restMidCenterV = 0.5 * (ulL.v + llL.v);
          const chinLocalV = chinLocalVPre;
          const cheekLatCheekW = Math.min(width * 0.45, cheekHalfWBase);
          const cheekSpanU = Math.max(1, 2 * cheekLatCheekW);
          const cheekSpanV = Math.max(1, cheekTopReach + cheekBotEnd);

          const nasoAu = Math.min(cheekLatCheekW * 0.68, Math.max(halfW * 1.12, mouthWidth * 0.64));
          const nasoAv = restMidCenterV - mouthWidth * 0.24;
          const nasoRu = Math.max(14, mouthWidth * 0.42);
          const nasoRv = Math.max(12, mouthWidth * 0.36);

          const malarAu = Math.min(cheekLatCheekW * 0.72, Math.max(mouthWidth * 0.84, eyeSpan * 0.56));
          const malarAv = Math.max(-cheekTopReach * 0.62, -mouthWidth * 0.50);
          const malarRu = Math.max(16, mouthWidth * 0.52);
          const malarRv = Math.max(14, cheekTopReach * 0.48);

          const buccalAu = Math.min(cheekLatCheekW * 0.76, Math.max(halfW * 1.24, mouthWidth * 0.92, eyeSpan * 0.62));
          const buccalAv = restMidCenterV + mouthWidth * 0.08;
          const buccalRu = Math.max(16, mouthWidth * 0.52);
          const buccalRv = Math.max(14, mouthWidth * 0.46);

          const jawAu = Math.min(cheekLatCheekW * 0.72, Math.max(mouthWidth * 0.80, eyeSpan * 0.54));
          const jawAv = Math.min(cheekBotEnd * 0.62, Math.max(mouthWidth * 0.38, chinLocalV * 0.58));
          const jawRu = Math.max(15, mouthWidth * 0.48);
          const jawRv = Math.max(12, chinLocalV * 0.40);

          const coreRx = Math.max(12, halfW * 0.78);
          const coreRy = Math.max(10, mouthWidth * 0.38);

          const cheekWNaso = R._cachedMouthGeom?.cheekWNaso ?? new Float32Array(CHEEK_VERTS);
          const cheekWMalar = R._cachedMouthGeom?.cheekWMalar ?? new Float32Array(CHEEK_VERTS);
          const cheekWBuccal = R._cachedMouthGeom?.cheekWBuccal ?? new Float32Array(CHEEK_VERTS);
          const cheekWJaw = R._cachedMouthGeom?.cheekWJaw ?? new Float32Array(CHEEK_VERTS);
          const cheekSideSign = R._cachedMouthGeom?.cheekSideSign ?? new Int8Array(CHEEK_VERTS);
          const cheekPin = R._cachedMouthGeom?.cheekPin ?? new Float32Array(CHEEK_VERTS);
          const cheekWNorm = R._cachedMouthGeom?.cheekWNorm ?? new Float32Array(CHEEK_VERTS);

          for (let gy = 0; gy <= CHEEK_GRID_NY; gy++) {
            const v = -cheekTopReach + (gy / CHEEK_GRID_NY) * cheekSpanV;
            const topPin = smoothstep(-cheekTopReach, -cheekTopReach * 0.36, v);
            const botPin = 1 - smoothstep(chinLocalV * 0.68, cheekBotEnd, v);
            const aboveLipUpper = 1 - smoothstep(-mouthWidth * 0.36, -mouthWidth * 0.02, v);

            for (let gx = 0; gx <= CHEEK_GRID_NX; gx++) {
              const u = -cheekLatCheekW + (gx / CHEEK_GRID_NX) * cheekSpanU;
              const absU = Math.abs(u);
              const vIdx = gy * CHEEK_GRID_STRIDE + gx;
              cheekSideSign[vIdx] = u >= 0 ? 1 : -1;

              const latNorm = Math.min(1, absU / Math.max(1, cheekLatCheekW));
              const latPin =
                latNorm < 0.42
                  ? 1
                  : latNorm >= 1
                    ? 0
                    : 0.5 * (1 + Math.cos((Math.PI * (latNorm - 0.42)) / 0.58));
              const lateralNoseClear = smoothstep(mouthWidth * 0.24, mouthWidth * 0.60, absU);
              const nosePin = 1 - aboveLipUpper * (1 - lateralNoseClear);
              const coreEllipseR = Math.hypot(u / coreRx, (v - restMidCenterV) / coreRy);
              const centerCorePin = smoothstep(0.52, 1.18, coreEllipseR);
              const centerAxisPin = smoothstep(mouthWidth * 0.12, mouthWidth * 0.44, absU);
              let farCheekAtten = 1;
              if (perspEnabled && farSideSign !== 0 && (u - perspPivotU) * farSideSign > 0) {
                const farDist = Math.abs(u - perspPivotU);
                const farT = smoothstep(0, mouthWidth * 0.48, farDist);
                farCheekAtten = 1 - perspFarDampen * absSinYawGeom * 0.78 * farT;
                if (sideProfileMix > 0.01) {
                  const frontOver = (u - frontSideU) * farSideSign;
                  if (frontOver > 0) {
                    farCheekAtten *= Math.max(0, 1 - smoothstep(0, mouthWidth * 0.14, frontOver) * sideProfileMix);
                  }
                }
              }
              const pin = latPin * topPin * botPin * nosePin * centerCorePin * centerAxisPin * farCheekAtten;

              cheekPin[vIdx] = pin;
              if (pin <= 0.0005) {
                cheekWNaso[vIdx] = 0;
                cheekWMalar[vIdx] = 0;
                cheekWBuccal[vIdx] = 0;
                cheekWJaw[vIdx] = 0;
                cheekWNorm[vIdx] = 1;
                continue;
              }

              const dNasoU = (absU - nasoAu) / nasoRu;
              const dNasoV = (v - nasoAv) / nasoRv;
              const wNaso = Math.exp(-(dNasoU * dNasoU + dNasoV * dNasoV));

              const dMalarU = (absU - malarAu) / malarRu;
              const dMalarV = (v - malarAv) / malarRv;
              const wMalar = Math.exp(-(dMalarU * dMalarU + dMalarV * dMalarV));

              const dBuccalU = (absU - buccalAu) / buccalRu;
              const dBuccalV = (v - buccalAv) / buccalRv;
              const wBuccal = Math.exp(-(dBuccalU * dBuccalU + dBuccalV * dBuccalV));

              const dJawU = (absU - jawAu) / jawRu;
              const dJawV = (v - jawAv) / jawRv;
              const wJaw = Math.exp(-(dJawU * dJawU + dJawV * dJawV));

              const wNorm = Math.max(1, wNaso + wMalar + wBuccal + wJaw);
              cheekWNaso[vIdx] = wNaso;
              cheekWMalar[vIdx] = wMalar;
              cheekWBuccal[vIdx] = wBuccal;
              cheekWJaw[vIdx] = wJaw;
              cheekWNorm[vIdx] = pin / wNorm;
            }
          }

          R._cachedMouthGeom = {
            landmarksRef: landmarks,
            size,
            mouthStyle,
            ulX: landmarks.upperLip.x,
            ulY: landmarks.upperLip.y,
            llX: landmarks.lowerLip.x,
            llY: landmarks.lowerLip.y,
            uiX: landmarks.upperInnerLip?.x,
            uiY: landmarks.upperInnerLip?.y,
            liX: landmarks.lowerInnerLip?.x,
            liY: landmarks.lowerInnerLip?.y,
            mlX: landmarks.mouthLeft.x,
            mlY: landmarks.mouthLeft.y,
            leX: landmarks.leftEye.x,
            reX: landmarks.rightEye.x,
            chinX: landmarks.chinBottom.x,
            chinY: landmarks.chinBottom.y,
            chinJawLeftX: landmarks.chinJawLeft?.x,
            chinJawLeftY: landmarks.chinJawLeft?.y,
            chinLeftX: landmarks.chinLeft?.x,
            chinLeftY: landmarks.chinLeft?.y,
            chinRightX: landmarks.chinRight?.x,
            chinRightY: landmarks.chinRight?.y,
            chinJawRightX: landmarks.chinJawRight?.x,
            chinJawRightY: landmarks.chinJawRight?.y,
            throatX: landmarks.throat?.x,
            throatY: landmarks.throat?.y,
            upperLipExtraRef: landmarks.upperLipExtra,
            lowerLipExtraRef: landmarks.lowerLipExtra,
            upperExtraLen: landmarks.upperLipExtra?.length ?? 0,
            lowerExtraLen: landmarks.lowerLipExtra?.length ?? 0,
            upperInnerExtraRef: landmarks.upperInnerLipExtra,
            lowerInnerExtraRef: landmarks.lowerInnerLipExtra,
            upperInnerExtraLen: landmarks.upperInnerLipExtra?.length ?? 0,
            lowerInnerExtraLen: landmarks.lowerInnerLipExtra?.length ?? 0,
            version: ++R._geomVersionCounter,
            fullLm,
            ml,
            mr,
            ul,
            ll,
            chin,
            throat,
            le,
            re,
            leInner,
            leOuter,
            leTop,
            leBot,
            lb,
            reInner,
            reOuter,
            reTop,
            reBot,
            rb,
            mouthCenterX,
            mouthCenterY,
            mouthWidth,
            halfW,
            chinSpan,
            theta,
            cosT,
            sinT,
            restHalfGap,
            eyeSpan,
            lowerEyeClearanceV,
            cheekTopReach,
            cheekHalfWBase,
            chinHalfSpanU,
            inv2ChinHalfSpanU,
            chinMaxRestV,
            submentalTaperSpan,
            chinFloorEndPre,
            maxJawDrop,
            uLeft,
            uRight,
            localSpan,
            uMidTop,
            uMidBot,
            spanTopL,
            spanTopR,
            powTopL,
            powTopR,
            spanBotL,
            spanBotR,
            powBotL,
            powBotR,
            topSideLiftL,
            topSideLiftR,
            botSideDropL,
            botSideDropR,
            cupidBase,
            restMidCenterV,
            chinLocalV,
            cheekWNaso,
            cheekWMalar,
            cheekWBuccal,
            cheekWJaw,
            cheekSideSign,
            cheekPin,
            cheekWNorm,
            cheekLatCheekW,
            cheekSpanU,
            cheekSpanV,
            lastArchVersion: -1,
            lastArchRoundness: -1,
            lastArchRingBoost: -1,
            lastArchLaughWeight: -1,
            lastArchSideMix: -1,
            lastArchOpenness: -1,
            lastArchSpread: -1,
            lastArchLabio: -1,
            lastArchPress: -1,
            perspEnabled,
            perspYawDeg,
            perspPitchDeg,
            perspJawFollow,
            perspFarDampen,
            perspPivotU,
            jawShearSlope,
            farSideSign,
            sideProfileMix,
            autoEstYawDeg: estimateMouthPerspectiveFromLandmarks(landmarks).yawDeg,
          };
          return R._cachedMouthGeom;
        })();

  const {
    fullLm,
    ml,
    mr,
    ul,
    ll,
    chin,
    throat,
    le,
    re,
    leInner,
    leOuter,
    leTop,
    leBot,
    lb,
    reInner,
    reOuter,
    reTop,
    reBot,
    rb,
    mouthCenterX,
    mouthCenterY,
    mouthWidth,
    halfW,
    chinSpan,
    theta,
    cosT,
    sinT,
    restHalfGap,
  } = cg;
  return { cg, ml, mr, ul, ll, chin, throat, le, re, leInner, leOuter, leTop, leBot, lb, reInner, reOuter, reTop, reBot, rb, mouthCenterX, mouthCenterY, mouthWidth, halfW, chinSpan, theta, cosT, sinT };
}
