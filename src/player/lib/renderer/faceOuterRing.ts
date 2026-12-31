// Pure outer-ring geometry & edge-alpha solver for the 3D Head Face Mesh.
//
// Replaces discrete spatial branches along the 72-vertex face-oval perimeter with:
//   1. Smooth C1 continuous region weights (`smoothstep`),
//   2. Circular ring smoothing on radial offsets `(du, dv, dz)` BEFORE applying soft limits,
//   3. Circular ring smoothing on per-ring vertex alpha (`edgeAlpha`) and mask mix (`outerMix`),
//   4. Strict non-folding outward monotonicity so cheek flanks never form fangs or jagged teeth.

export const OUTER_RING_FRACS = [0.34, 0.68, 1.0] as const;
export const OUTER_RING_MIX_SEG = [0.55, 0.92, 1.0] as const;
export const OUTER_RING_MIX_ELLIPSE = [0.68, 0.94, 1.0] as const;
export const OUTER_RING_ALPHA_SEG = [1.0, 1.0, 1.0] as const;
export const OUTER_RING_ALPHA_ELLIPSE = [1.0, 0.98, 0.88] as const;

export interface OuterRingPoint3D {
  x: number;
  y: number;
  z: number;
}

export interface OuterRingSphereMetrics {
  cx: number;
  cy: number;
  rx: number;
  ry: number;
  rz: number;
  pivotZ: number;
  capsuleStraight: number;
  tiltRad: number;
}

export interface OuterRingVertex {
  x: number;
  y: number;
  z: number;
  edgeAlpha: number;
  outerMix: number;
}

export interface ComputeFaceOuterRingParams {
  boundaryPoints: ReadonlyArray<OuterRingPoint3D>;
  sphere: OuterRingSphereMetrics;
  chinDrop?: number;
  hasSegMask: boolean;
  manualMaskEdited?: boolean;
  width: number;
  height: number;
  ringFracs?: ReadonlyArray<number>;
}

export interface FaceOuterRingResult {
  ovalLocalCenter: { u: number; v: number };
  /** Rings `[r][k]` where `r in 0..ringFracs.length-1` and `k in 0..boundaryPoints.length-1`. */
  rings: OuterRingVertex[][];
  /** Center under-chin jaw mask compatible with welded-neck seam. */
  jawMask: boolean[];
}

export function clampScalar(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

export function lerpScalar(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export function smoothstepScalar(edge0: number, edge1: number, x: number): number {
  if (edge0 === edge1) return x >= edge1 ? 1 : 0;
  const t = clampScalar((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

/** C-infinity smooth upper bound that prevents corner kinks on downward limits. */
export function softMinScalar(a: number, b: number, softness: number): number {
  const k = Math.max(1e-4, softness);
  const diff = a - b;
  return 0.5 * (a + b - Math.hypot(diff, k));
}

/**
 * Zero-phase periodic ring smoothing `[0.25, 0.5, 0.25]` repeated `passes` times.
 * Positive convex weights guarantee monotonicity and preserve `[0, 1]` bounds.
 */
export function circularSmoothRing(values: ReadonlyArray<number>, passes = 4): number[] {
  const n = values.length;
  if (n <= 2 || passes <= 0) return values.slice();
  let cur = values.slice();
  let next = new Array<number>(n);
  for (let p = 0; p < passes; p++) {
    for (let i = 0; i < n; i++) {
      const prev = cur[(i - 1 + n) % n];
      const self = cur[i];
      const nxt = cur[(i + 1) % n];
      next[i] = prev * 0.25 + self * 0.5 + nxt * 0.25;
    }
    const tmp = cur;
    cur = next;
    next = tmp;
  }
  return cur;
}

/**
 * Ray-intersect from interior local point `(ou, ov)` along direction `(du, dv)`
 * against the outer capsule/ellipse silhouette `(rx, ry, capsuleStraight)`.
 */
export function rayIntersectCapsuleLocal(
  ou: number,
  ov: number,
  du: number,
  dv: number,
  rx: number,
  ry: number,
  capsuleStraight: number
): number {
  const safeRx = Math.max(12, rx);
  const safeRy = Math.max(12, ry);
  const s = clampScalar(capsuleStraight, 0, 0.65);

  const invRx2 = 1 / (safeRx * safeRx);
  const invRy2 = 1 / (safeRy * safeRy);
  const a = du * du * invRx2 + dv * dv * invRy2;
  const b = 2 * (ou * du * invRx2 + ov * dv * invRy2);
  const c = ou * ou * invRx2 + ov * ov * invRy2 - 1;
  if (a <= 1e-8) return 1.05;
  const disc = Math.max(0, b * b - 4 * a * c);
  let tHit = (-b + Math.sqrt(disc)) / (2 * a);
  if (!Number.isFinite(tHit) || tHit < 1.0) tHit = 1.05;

  if (s <= 0.005) return tHit;

  const halfShaft = safeRy * s;
  const capRy = Math.max(4, safeRy * (1 - s));
  const evalCapF = (u: number, v: number): number => {
    const av = Math.abs(v);
    if (av <= halfShaft) {
      return (u / safeRx) * (u / safeRx) - 1;
    }
    const dvCap = (av - halfShaft) / capRy;
    return (u / safeRx) * (u / safeRx) + dvCap * dvCap - 1;
  };

  let lo = Math.max(1.0, tHit * 0.72);
  let hi = Math.max(lo + 0.05, tHit * 1.38);
  while (evalCapF(ou + hi * du, ov + hi * dv) < 0 && hi < 6.0) {
    hi *= 1.25;
  }
  for (let iter = 0; iter < 7; iter++) {
    const mid = (lo + hi) * 0.5;
    if (evalCapF(ou + mid * du, ov + mid * dv) <= 0) lo = mid;
    else hi = mid;
  }
  return (lo + hi) * 0.5;
}

export function computeFaceOuterRings(params: ComputeFaceOuterRingParams): FaceOuterRingResult {
  const {
    boundaryPoints,
    sphere,
    chinDrop = 0,
    hasSegMask,
    manualMaskEdited = false,
    width,
    height,
    ringFracs = OUTER_RING_FRACS,
  } = params;

  const n = boundaryPoints.length;
  const ringCount = ringFracs.length;
  const rings: OuterRingVertex[][] = Array.from({ length: ringCount }, () => new Array<OuterRingVertex>(n));
  const jawMask = new Array<boolean>(n).fill(false);

  if (n === 0) {
    return { ovalLocalCenter: { u: 0, v: 0 }, rings, jawMask };
  }

  let ovalCx = 0;
  let ovalCy = 0;
  for (let k = 0; k < n; k++) {
    ovalCx += boundaryPoints[k].x;
    ovalCy += boundaryPoints[k].y;
  }
  ovalCx /= n;
  ovalCy /= n;

  const cosT = Math.cos(sphere.tiltRad);
  const sinT = Math.sin(sphere.tiltRad);
  const toLocal = (px: number, py: number) => {
    const dx = px - sphere.cx;
    const dy = py - sphere.cy;
    return {
      u: dx * cosT + dy * sinT,
      v: -dx * sinT + dy * cosT,
    };
  };
  const fromLocal = (u: number, v: number) => ({
    x: sphere.cx + u * cosT - v * sinT,
    y: sphere.cy + u * sinT + v * cosT,
  });

  const ovalLocalCenter = toLocal(ovalCx, ovalCy);
  const rx = Math.max(12, sphere.rx);
  const ry = Math.max(12, sphere.ry);
  const rz = Math.max(8, sphere.rz);
  const outerScale = hasSegMask ? 1.62 : 1.45;
  const outerRx = rx * outerScale;
  const outerRy = ry * outerScale;
  const ringAlphas = hasSegMask ? OUTER_RING_ALPHA_SEG : OUTER_RING_ALPHA_ELLIPSE;
  const ringMix = hasSegMask ? OUTER_RING_MIX_SEG : OUTER_RING_MIX_ELLIPSE;
  const chinSafeDrop = Math.max(2, ry * (chinDrop / 100));
  const neckCapDrop = Math.min(chinSafeDrop, Math.max(2, ry * 0.02));
  const collarCapDrop = chinSafeDrop + Math.max(3, ry * 0.032);

  const locBs = new Array<{ u: number; v: number }>(n);
  const dus = new Array<number>(n);
  const dvs = new Array<number>(n);
  const targetOffU = new Array<number>(n);
  const targetOffV = new Array<number>(n);
  const targetOffZ = new Array<number>(n);
  const rawBelowJawW = new Array<number>(n);
  const rawJawMixW = new Array<number>(n);

  // Stage 1: Compute continuous per-vertex target offsets BEFORE circular ring smoothing.
  for (let k = 0; k < n; k++) {
    const bp = boundaryPoints[k];
    const locB = toLocal(bp.x, bp.y);
    locBs[k] = locB;

    const du = locB.u - ovalLocalCenter.u;
    const dv = locB.v - ovalLocalCenter.v;
    dus[k] = du;
    dvs[k] = dv;

    if (dv > ry * 0.18 && Math.abs(du) < rx * 0.56) {
      jawMask[k] = true;
    }

    const tHit = Math.max(
      1.03,
      rayIntersectCapsuleLocal(
        ovalLocalCenter.u,
        ovalLocalCenter.v,
        du,
        dv,
        outerRx,
        outerRy,
        sphere.capsuleStraight
      )
    );

    const rawOutU = ovalLocalCenter.u + tHit * du;
    const rawOutV = ovalLocalCenter.v + tHit * dv;
    const rawOffU = rawOutU - locB.u;
    const rawOffV = rawOutV - locB.v;

    const absU = Math.abs(rawOutU - ovalLocalCenter.u);
    const belowJawW = smoothstepScalar(ry * 0.02, ry * 0.36, dv);
    const jawMixW = smoothstepScalar(-ry * 0.04, ry * 0.32, dv);
    const centralNeckW = 1 - smoothstepScalar(rx * 0.34, rx * 0.78, absU);
    const collarZoneW = 1 - smoothstepScalar(rx * 0.52, rx * 1.26, absU);
    rawBelowJawW[k] = belowJawW;
    rawJawMixW[k] = jawMixW;

    const chinCollarDrop = lerpScalar(collarCapDrop, neckCapDrop, centralNeckW);
    let desiredOffU = rawOffU;
    let desiredOffV = rawOffV;

    if (hasSegMask) {
      const lateralSlopeCap = manualMaskEdited
        ? rawOffV
        : Math.max(chinCollarDrop, Math.min(rawOffV, Math.max(chinCollarDrop + ry * 0.24, rawOffV * 0.74)));
      const lateralBlended = lerpScalar(lateralSlopeCap, chinCollarDrop, collarZoneW);
      const safeBoundedV = softMinScalar(rawOffV, lateralBlended, Math.max(4, ry * 0.06));
      desiredOffV = lerpScalar(rawOffV, safeBoundedV, belowJawW);
    } else {
      const noMaskMaxV = Math.max(locB.v, ry * 0.75) + chinSafeDrop - locB.v;
      const sideBounded = softMinScalar(rawOffV, noMaskMaxV, Math.max(4, ry * 0.06));
      const noMaskCap = lerpScalar(sideBounded, softMinScalar(rawOffV, chinCollarDrop, Math.max(4, ry * 0.06)), collarZoneW);
      desiredOffV = lerpScalar(rawOffV, noMaskCap, belowJawW);
    }

    // Attenuate lateral offset coherently with vertical jaw damping so spokes stay radial
    // rather than shearing horizontally across neighboring cheek/chin vertices.
    if (rawOffV > 1e-3 && desiredOffV < rawOffV) {
      const radialKeep = clampScalar(desiredOffV / rawOffV, 0.04, 1.0);
      const uBlend = lerpScalar(1.0, radialKeep, belowJawW * 0.85);
      desiredOffU = rawOffU * uBlend;
    }

    targetOffU[k] = desiredOffU;
    targetOffV[k] = desiredOffV;

    // Continuous 3D cranium / temple curvature + smooth cervical ease under central mandible.
    const topWeight = lerpScalar(1.0, 0.82, smoothstepScalar(-ry * 0.12, ry * 0.18, dv));
    let outZ = Math.min(bp.z - rz * 0.14 * topWeight, -rz * 0.48 * topWeight);
    const colFrac = clampScalar(absU / Math.max(1, rx * 0.65), 0, 1);
    const jawEase = (1 - colFrac * colFrac) * belowJawW * centralNeckW;
    const cervicalZ = Math.max(sphere.pivotZ + rz * 0.24, bp.z - rz * 0.09);
    outZ = lerpScalar(outZ, cervicalZ, jawEase * 0.82);
    targetOffZ[k] = outZ - bp.z;
  }

  // Stage 2: Circularly smooth radial offsets `(du, dv, dz)` along the cyclic 72-vertex ring
  // BEFORE applying soft post-limits so cheek flanks are C1-continuous with zero abrupt kinks.
  const smoothedOffU = circularSmoothRing(targetOffU, 6);
  const smoothedOffV = circularSmoothRing(targetOffV, 6);
  const smoothedOffZ = circularSmoothRing(targetOffZ, 4);

  const finalOutX = new Array<number>(n);
  const finalOutY = new Array<number>(n);
  const radialReach = new Array<number>(n);
  const finalOutZ = new Array<number>(n);
  const rawAlphas: number[][] = Array.from({ length: ringCount }, () => new Array<number>(n));
  const rawMixes: number[][] = Array.from({ length: ringCount }, () => new Array<number>(n));

  // Stage 3: Apply soft continuous constraints AFTER circular smoothing + compute continuous raw alpha & mix.
  for (let k = 0; k < n; k++) {
    const bp = boundaryPoints[k];
    const locB = locBs[k];
    const du = dus[k];
    const dv = dvs[k];
    const radLen = Math.hypot(du, dv);
    const dirU = radLen > 1e-5 ? du / radLen : 0;
    const dirV = radLen > 1e-5 ? dv / radLen : -1;

    let offU = smoothedOffU[k];
    let offV = smoothedOffV[k];

    // Softly guard the central neck/collar column after ring smoothing so lateral cheek reach
    // never bleeds downward over the stationary shirt collar or throat.
    const postOutU = locB.u + offU;
    const absU = Math.abs(postOutU - ovalLocalCenter.u);
    const belowJawW = rawBelowJawW[k];
    const jawMixW = rawJawMixW[k];
    const centralNeckW = 1 - smoothstepScalar(rx * 0.34, rx * 0.78, absU);
    const collarZoneW = 1 - smoothstepScalar(rx * 0.52, rx * 1.26, absU);

    const chinLockW = belowJawW * centralNeckW;
    if (chinLockW > 0.01 && offV > 1e-3) {
      const tightCeil = lerpScalar(collarCapDrop, neckCapDrop, centralNeckW) + Math.max(2.5, ry * 0.02);
      const wideRelax = Math.max(Math.abs(offV), tightCeil) + ry * 0.45;
      const blendedCeil = lerpScalar(wideRelax, tightCeil, chinLockW);
      const boundedV = softMinScalar(offV, blendedCeil, Math.max(5, ry * 0.05));
      if (boundedV < offV) {
        const keep = clampScalar(boundedV / offV, 0.12, 1.0);
        offU *= lerpScalar(1.0, keep, chinLockW * 0.85);
        offV = boundedV;
      }
    }

    if (!hasSegMask && offV > 1e-3) {
      const noMaskSideFloor = Math.max(locB.v, ry * 0.75) + chinSafeDrop - locB.v;
      const noMaskRelax = Math.max(Math.abs(offV), noMaskSideFloor) + ry * 0.45;
      const noMaskCeil = lerpScalar(noMaskRelax, noMaskSideFloor, belowJawW);
      const boundedV = softMinScalar(offV, noMaskCeil, Math.max(5, ry * 0.05));
      if (boundedV < offV) {
        const keep = clampScalar(boundedV / offV, 0.12, 1.0);
        offU *= lerpScalar(1.0, keep, belowJawW * 0.85);
        offV = boundedV;
      }
    }

    // Enforce smooth minimum outward projection AFTER limits so thin under-chin strips stay strictly convex
    // outside the face oval with positive triangle area and zero quad foldover.
    const minOutward = Math.max(4.5, radLen * 0.032);
    const dotOut = offU * dirU + offV * dirV;
    if (dotOut < minOutward) {
      const push = minOutward - dotOut;
      offU += dirU * push;
      offV += dirV * push;
    }

    const outPt = fromLocal(locB.u + offU, locB.v + offV);
    finalOutX[k] = clampScalar(outPt.x, 0, width);
    finalOutY[k] = clampScalar(outPt.y, 0, height);
    radialReach[k] = (offU * dirU + offV * dirV) / Math.max(1, radLen);
    finalOutZ[k] = bp.z + smoothedOffZ[k];

    // Continuous vertex alpha & mask mix (no threshold discontinuities across jaw/collar boundaries).
    for (let r = 0; r < ringCount; r++) {
      const chinFade = r === 0 ? 0.28 : 0.0;
      const collarSideFade = r === 0 ? 0.46 : r === 1 ? 0.12 : 0.0;
      const outerLateralFade =
        hasSegMask && manualMaskEdited
          ? r === 0
            ? 0.92
            : r === 1
              ? 0.72
              : 0.36
          : r === 0
            ? 0.88
            : r === 1
              ? 0.56
              : 0.2;

      let jawLocalFade = lerpScalar(outerLateralFade, collarSideFade, collarZoneW);
      jawLocalFade = lerpScalar(jawLocalFade, chinFade, centralNeckW);
      const targetJawFade = lerpScalar(1.0, jawLocalFade, belowJawW);
      const baseAlpha = r < ringAlphas.length ? ringAlphas[r] : ringAlphas[ringAlphas.length - 1];
      const baseMix = r < ringMix.length ? ringMix[r] : ringMix[ringMix.length - 1];
      rawAlphas[r][k] = clampScalar(baseAlpha * targetJawFade, 0, 1);
      rawMixes[r][k] = clampScalar(lerpScalar(baseMix, 1.0, jawMixW), 0, 1);
    }
  }

  // Stage 4: Circularly smooth per-ring vertex alpha & outerMix along the cyclic ring.
  const smoothAlphas = rawAlphas.map((arr) => circularSmoothRing(arr, 5));
  const smoothMixes = rawMixes.map((arr) => circularSmoothRing(arr, 4));
  // The collar limits can reintroduce kinks. Smooth distance, not positions:
  // each strip stays on the original oval rays, so spokes cannot cross.
  const reach = circularSmoothRing(radialReach, 4);

  // Enforce inward-to-outward monotonic alpha (`ring[r] >= ring[r+1]`) & populate output rings.
  for (let k = 0; k < n; k++) {
    const bp = boundaryPoints[k];
    const outPt = fromLocal(locBs[k].u + dus[k] * reach[k], locBs[k].v + dvs[k] * reach[k]);
    const dx = clampScalar(outPt.x, 0, width) - bp.x;
    const dy = clampScalar(outPt.y, 0, height) - bp.y;
    const dz = finalOutZ[k] - bp.z;
    let prevAlpha = 1.0;
    for (let r = 0; r < ringCount; r++) {
      const f = ringFracs[r];
      const zCurve = Math.pow(f, 1.32);
      const a = clampScalar(Math.min(prevAlpha, smoothAlphas[r][k]), 0, 1);
      prevAlpha = a;
      rings[r][k] = {
        x: bp.x + dx * f,
        y: bp.y + dy * f,
        z: bp.z + dz * zCurve,
        edgeAlpha: a,
        outerMix: clampScalar(smoothMixes[r][k], 0, 1),
      };
    }
  }

  return { ovalLocalCenter, rings, jawMask };
}
