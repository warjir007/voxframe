/**
 * Final shaping of the precomputed lip trajectory: zero-lag spring smoothing,
 * velocity / acceleration limits and a soft clamp. Offline (the whole segment
 * is known), so it adds no latency. Lip closures (b p m, f v) stay pinned.
 */
import { getParamValue } from '../../../core/params/tuningStore';

interface LipFrame {
  openness: number;
  spread: number;
  roundness: number;
  lipPress: number;
  labiodental: number;
  speechRate?: number;
  teethGap?: number;
  tongueBack?: number;
  tongueLift?: number;
  tongueCurl?: number;
  tongueBlade?: number;
  tongueProtrusion?: number;
  tongue?: object;
}

// Half-lives (s). Teeth move with the jaw; the tongue tip is quickest so brief
// L / D / T contacts still land.
const JAW_TONGUE = {
  teethGap: 0.0165, tongueLift: 0.012, tongueCurl: 0.016,
  tongueBlade: 0.018, tongueProtrusion: 0.014, tongueBack: 0.022,
} as const;
const TONGUE_POINTS = {
  tipUp: 0.012, tipFront: 0.014, bladeUp: 0.018, bodyUp: 0.022,
  bodyFront: 0.022, curl: 0.016, groove: 0.016, lateral: 0.016,
} as const;

/** Max (or min) filter, then a binomial blur of the same radius: ramps edges, keeps the extreme. */
function easeEdges(values: Float32Array, radius: number, peak: boolean): Float32Array {
  const n = values.length;
  const at = (a: Float32Array, i: number) => a[i < 0 ? 0 : i >= n ? n - 1 : i];
  let a = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    let v = values[i];
    for (let k = -radius; k <= radius; k++) {
      v = peak ? Math.max(v, at(values, i + k)) : Math.min(v, at(values, i + k));
    }
    a[i] = v;
  }
  for (let pass = 0; pass < radius; pass++) {
    const b = new Float32Array(n);
    for (let i = 0; i < n; i++) b[i] = 0.25 * at(a, i - 1) + 0.5 * a[i] + 0.25 * at(a, i + 1);
    a = b;
  }
  return a;
}

// halfLife (s), max speed (units/s), max acceleration (units/s^2).
// Horizontal channels (spread/roundness) move far slower than the jaw:
// lip corners are dragged through cheek soft tissue, so a spread stroke
// takes ~120-160ms, not the ~60ms the old 19ms half-life produced (which
// read as abrupt/stiff). Roundness leads spread slightly so pucker forms
// before the corners finish travelling. Openness/closure stay fast.
const CHANNELS = {
  openness: { halfLife: 0.0165, vMax: 10.6, aMax: 255 },
  spread: { halfLife: 0.0415, vMax: 7.0, aMax: 100 },
  roundness: { halfLife: 0.0305, vMax: 7.8, aMax: 142 },
  lipPress: { halfLife: 0.008, vMax: 24, aMax: 750 },
  labiodental: { halfLife: 0.009, vMax: 22, aMax: 680 },
} as const;

function smooth01(edge0: number, edge1: number, x: number): number {
  const t = (x - edge0) / (edge1 - edge0);
  const c = t <= 0 ? 0 : t >= 1 ? 1 : t;
  return c * c * (3 - 2 * c);
}

/** Identity below the knee, tanh-saturating above: no hard-clamp jerk spike. */
function softCapMag(v: number, cap: number, kneeFrac: number): number {
  const a = v < 0 ? -v : v;
  const knee = cap * kneeFrac;
  if (a <= knee) return v;
  const sat = knee + (cap - knee) * Math.tanh((a - knee) / (cap - knee));
  return v < 0 ? -sat : sat;
}

function followInPlace(
  target: Float32Array,
  omega: number,
  vMax: number,
  aMax: number,
  sub: number,
  h: number,
  out: Float32Array,
  reverse: boolean
): void {
  const n = target.length;
  const omegaSq = omega * omega;
  const twoOmega = 2 * omega;
  if (!reverse) {
    let x = target[0];
    let v = 0;
    for (let i = 0; i < n; i++) {
      const ti = target[i];
      for (let k = 0; k < sub; k++) {
        // Soft (tanh) accel/velocity caps: hard clamps switch on/off in one
        // substep and spike jerk; tanh saturates gradually, so the stroke
        // eases into its speed limit instead of hitting a wall.
        const a = softCapMag(omegaSq * (ti - x) - twoOmega * v, aMax, 0.5);
        v = softCapMag(v + a * h, vMax, 0.65);
        x += v * h;
      }
      out[i] = x;
    }
  } else {
    let x = target[n - 1];
    let v = 0;
    for (let i = n - 1; i >= 0; i--) {
      const ti = target[i];
      for (let k = 0; k < sub; k++) {
        // Soft (tanh) accel/velocity caps: hard clamps switch on/off in one
        // substep and spike jerk; tanh saturates gradually, so the stroke
        // eases into its speed limit instead of hitting a wall.
        const a = softCapMag(omegaSq * (ti - x) - twoOmega * v, aMax, 0.5);
        v = softCapMag(v + a * h, vMax, 0.65);
        x += v * h;
      }
      out[i] = x;
    }
  }
}

/** Smoothly compresses values above `knee` so they approach `max` without a flat top. */
export function softClamp(x: number, knee = 0.9, max = 1.05): number {
  return x <= knee ? x : knee + (max - knee) * Math.tanh((x - knee) / (max - knee));
}

const CHANNEL_KEYS: readonly (keyof typeof CHANNELS)[] = [
  'openness',
  'spread',
  'roundness',
  'lipPress',
  'labiodental',
];

let _dynCap = 0;
let _dynHold = new Float32Array(0);
let _dynSrc = new Float32Array(0);
let _dynFwd = new Float32Array(0);
let _dynBwd = new Float32Array(0);
let _rampLutSize = -1;
let _rampLut = new Float32Array(0);

function ensureDynBuffers(n: number): void {
  if (n <= _dynCap) return;
  _dynCap = Math.max(256, n + 128);
  _dynHold = new Float32Array(_dynCap);
  _dynSrc = new Float32Array(_dynCap);
  _dynFwd = new Float32Array(_dynCap);
  _dynBwd = new Float32Array(_dynCap);
}

function getRampLut(ramp: number): Float32Array {
  if (ramp === _rampLutSize) return _rampLut;
  _rampLutSize = ramp;
  _rampLut = new Float32Array(ramp + 1);
  const rampInv = 1 / (ramp + 1);
  for (let d = 0; d <= ramp; d++) {
    _rampLut[d] = 0.5 + 0.5 * Math.cos(Math.PI * d * rampInv);
  }
  return _rampLut;
}

export function applyLipDynamics<T extends LipFrame>(
  frames: T[],
  fps: number,
  inPlace = false
): T[] {
  const n = frames.length;
  if (n < 3 || !(fps > 0)) return frames;
  const ramp = Math.max(1, Math.round(fps * 0.025));
  ensureDynBuffers(n);
  const hold = _dynHold.subarray(0, n);
  hold.fill(0);
  const rampLut = getRampLut(ramp);
  for (let i = 0; i < n; i++) {
    const f = frames[i];
    const sealPeak = f.lipPress > f.labiodental ? f.lipPress : f.labiodental;
    if (sealPeak <= 0.28) continue;
    // Continuous seal strength (exact 0 below 0.28, exact 1 above 0.60) prevents abrupt hold pops
    const sealStrength = smooth01(0.28, 0.60, sealPeak);
    const dStart = i > ramp ? i - ramp : 0;
    const dEnd = i + ramp < n ? i + ramp : n - 1;
    for (let j = dStart; j <= dEnd; j++) {
      const dist = j >= i ? j - i : i - j;
      const w = rampLut[dist] * sealStrength;
      if (w > hold[j]) hold[j] = w;
    }
  }

  let out: T[];
  if (inPlace) {
    out = frames;
  } else {
    out = new Array(n);
    for (let i = 0; i < n; i++) {
      const t = frames[i].tongue;
      out[i] = t ? { ...frames[i], tongue: { ...t } } : { ...frames[i] };
    }
  }

  const dynSpeed = Math.max(0.5, Math.min(3.0, getParamValue('mouth.transition.dynSpeed')));
  const fastFollow = Math.max(0, Math.min(2.0, getParamValue('mouth.transition.fastFollow')));
  const peakPreserve = Math.max(0, Math.min(2.0, getParamValue('mouth.dynamics.peakPreserve')));
  const accelLimit = Math.max(0.5, Math.min(3.0, getParamValue('mouth.dynamics.accelLimit')));
  let rateSum = 0;
  let rateCnt = 0;
  for (let i = 0; i < n; i++) {
    const f = frames[i];
    if (f.speechRate !== undefined && Number.isFinite(f.speechRate) && f.openness > 0.05) {
      rateSum += f.speechRate;
      rateCnt++;
    }
  }
  const avgRate = rateCnt > 0 ? Math.max(0.85, Math.min(1.9, rateSum / rateCnt)) : 1.0;
  const speedMul = dynSpeed * (1 + Math.max(0, avgRate - 1.0) * 0.9 * fastFollow);
  const vMul = Math.pow(speedMul, 1.15);
  const aMul = speedMul * speedMul * accelLimit;
  const peakRadius = Math.max(2, Math.round(fps * 0.055));

  const dt = 1 / fps;
  const src = _dynSrc.subarray(0, n);
  const fwd = _dynFwd.subarray(0, n);
  const bwd = _dynBwd.subarray(0, n);
  const fwdBwd = new Float32Array(n);
  const bwdFwd = new Float32Array(n);
  // Each pass runs over the other's result, so a transition stays one S-curve
  // (averaging two one-way passes left a half-way stall). Both orders are
  // averaged so the soft caps cannot skew the timing.
  const zeroLag = (omega: number, vMax: number, aMax: number, sub: number, h: number) => {
    followInPlace(src, omega, vMax, aMax, sub, h, fwd, false);
    followInPlace(src, omega, vMax, aMax, sub, h, bwd, true);
    followInPlace(fwd, omega, vMax, aMax, sub, h, fwdBwd, true);
    followInPlace(bwd, omega, vMax, aMax, sub, h, bwdFwd, false);
    for (let i = 0; i < n; i++) fwdBwd[i] = (fwdBwd[i] + bwdFwd[i]) * 0.5;
    return fwdBwd;
  };
  for (let ki = 0; ki < CHANNEL_KEYS.length; ki++) {
    const key = CHANNEL_KEYS[ki];
    const c = CHANNELS[key];
    const omega = (1.6783 / c.halfLife) * speedMul;
    const sub = Math.max(1, Math.ceil((dt * omega) / 0.25));
    const h = dt / sub;
    for (let i = 0; i < n; i++) src[i] = frames[i][key];
    const smoothed = zeroLag(omega, c.vMax * vMul, c.aMax * aMul, sub, h);
    if (key === 'openness') {
      for (let i = 0; i < n; i++) {
        const wi = hold[i];
        const y = wi * src[i] + (1 - wi) * smoothed[i];
        out[i].openness = softClamp(y > 0 ? y : 0);
      }
    } else if (key === 'spread') {
      const peakGain = fastFollow * 0.58 * peakPreserve;
      for (let i = 0; i < n; i++) {
        const s = src[i];
        let y = smoothed[i];
        if (peakGain > 0.001 && i >= peakRadius && i + peakRadius < n) {
          const sL = src[i - peakRadius];
          const sR = src[i + peakRadius];
          const avgSide = (sL + sR) * 0.5;
          const isPeak = (s > sL && s > sR) || (s < sL && s < sR);
          if (isPeak) {
            const prom = Math.abs(s - avgSide);
            const boostW = smooth01(0.14, 0.42, prom) * Math.min(0.82, peakGain);
            y += (s - y) * boostW;
          }
        }
        out[i].spread = y < -1 ? -1 : y > 1 ? 1 : y;
      }
    } else if (key === 'roundness') {
      const peakGain = fastFollow * 0.52 * peakPreserve;
      for (let i = 0; i < n; i++) {
        const s = src[i];
        let y = smoothed[i];
        if (peakGain > 0.001 && i >= peakRadius && i + peakRadius < n) {
          const sL = src[i - peakRadius];
          const sR = src[i + peakRadius];
          if (s > sL && s > sR) {
            const prom = s - (sL + sR) * 0.5;
            const boostW = smooth01(0.14, 0.42, prom) * Math.min(0.78, peakGain);
            y += (s - y) * boostW;
          }
        }
        out[i].roundness = softClamp(y > 0 ? y : 0);
      }
    } else if (key === 'lipPress') {
      for (let i = 0; i < n; i++) {
        const y = smoothed[i];
        const s = src[i];
        // Keep firm bilabial peaks pinned while spring-smoothing entry/release flanks
        const keep = smooth01(0.42, 0.72, s);
        const blended = y + (s - y) * keep;
        out[i].lipPress = blended < 0 ? 0 : blended > 1 ? 1 : blended;
      }
    } else {
      for (let i = 0; i < n; i++) {
        const y = smoothed[i];
        const s = src[i];
        const keep = smooth01(0.40, 0.70, s);
        const blended = y + (s - y) * keep;
        out[i].labiodental = blended < 0 ? 0 : blended > 1 ? 1 : blended;
      }
    }
  }

  const extra = (halfLife: number) => {
    const omega = (1.6783 / halfLife) * speedMul;
    const sub = Math.max(1, Math.ceil((dt * omega) / 0.25));
    return zeroLag(omega, Infinity, Infinity, sub, dt / sub);
  };
  for (const key of Object.keys(JAW_TONGUE) as (keyof typeof JAW_TONGUE)[]) {
    if (!frames.every((f) => Number.isFinite(f[key]))) continue;
    for (let i = 0; i < n; i++) src[i] = frames[i][key]!;
    const smoothed = extra(JAW_TONGUE[key]);
    for (let i = 0; i < n; i++) out[i][key] = smoothed[i];
  }
  if (frames.every((f) => f.tongue)) {
    const points = out.map((f) => f.tongue as Record<keyof typeof TONGUE_POINTS, number>);
    for (const key of Object.keys(TONGUE_POINTS) as (keyof typeof TONGUE_POINTS)[]) {
      for (let i = 0; i < n; i++) src[i] = points[i][key];
      const smoothed = extra(TONGUE_POINTS[key]);
      for (let i = 0; i < n; i++) points[i][key] = smoothed[i];
    }
  }

  // Lips close and part over a few frames instead of in one step.
  const edge = Math.round(fps / 60);
  const lipEdge = Math.round(fps / 120);
  if (lipEdge > 0) {
    for (const key of ['lipPress', 'labiodental'] as const) {
      const eased = easeEdges(Float32Array.from(out, (f) => f[key]), lipEdge, true);
      for (let i = 0; i < n; i++) out[i][key] = eased[i];
    }
  }

  // Preserve fast stop releases but let sustained, lighter contacts ease out.
  // Use elapsed time rather than frame counts for the compression envelope.
  let held = 0;
  for (let i = 0; i < n; i++) {
    const f = out[i];
    const seal = smooth01(0.50, 0.80, f.lipPress);
    const tuck = smooth01(0.45, 0.78, f.labiodental);
    const compression = seal * (1 - tuck);
    held = compression > 0 ? held + dt : 0;
    const sustained = smooth01(0.035, 0.090, held);
    f.openness *= 1 - compression * (1 - 0.05 * sustained);
    f.openness += (Math.min(f.openness, 0.20) - f.openness) * tuck;
    if (i + 1 < n && compression > 0) {
      const release = smooth01(0.12, 0.55, (f.lipPress - out[i + 1].lipPress) * fps * 0.015);
      f.lipPress += (1 - f.lipPress) * compression * release * (1 - sustained) * 0.35;
    }
  }
  if (edge > 0) {
    const eased = easeEdges(Float32Array.from(out, (f) => f.openness), edge, false);
    for (let i = 0; i < n; i++) out[i].openness += (eased[i] - out[i].openness) * hold[i];
  }
  return out;
}

/** One-pole follower for already-smoothed timelines: absorbs jumps (chunk gaps, stop, seek) only. */
export function lightFollow(cur: number, target: number, tau: number, dtSec: number): number {
  return cur + (target - cur) * (1 - Math.exp(-dtSec / Math.max(0.001, tau)));
}
