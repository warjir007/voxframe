/**
 * Final shaping of the precomputed lip trajectory: zero-lag spring smoothing,
 * a soft clamp. Offline (the whole segment
 * is known), so it adds no latency. Lip closures (b p m, f v) stay pinned.
 */
interface LipFrame {
  openness: number;
  spread: number;
  roundness: number;
  lipPress: number;
  labiodental: number;
}

// halfLife (s). The filter bandwidth alone bounds speed: hard velocity or
// acceleration caps act unevenly on the two passes and make the mouth lag.
const CHANNELS = {
  openness: { halfLife: 0.027 },
  spread: { halfLife: 0.034 },
  roundness: { halfLife: 0.039 },
  lipPress: { halfLife: 0.012 },
  labiodental: { halfLife: 0.0135 },
} as const;

function smooth01(edge0: number, edge1: number, x: number): number {
  const t = (x - edge0) / (edge1 - edge0);
  const c = t <= 0 ? 0 : t >= 1 ? 1 : t;
  return c * c * (3 - 2 * c);
}

function followInPlace(
  target: Float32Array,
  omega: number,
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
        v += (omegaSq * (ti - x) - twoOmega * v) * h;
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
        v += (omegaSq * (ti - x) - twoOmega * v) * h;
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

export function applyLipDynamics<T extends LipFrame>(
  frames: T[],
  fps: number,
  inPlace = false
): T[] {
  const n = frames.length;
  if (n < 3 || !(fps > 0)) return frames;
  const ramp = Math.max(1, Math.round(fps * 0.025));
  const hold = new Float32Array(n);
  const rampInv = 1 / (ramp + 1);
  for (let i = 0; i < n; i++) {
    const f = frames[i];
    const sealPeak = f.lipPress > f.labiodental ? f.lipPress : f.labiodental;
    if (sealPeak <= 0.28) continue;
    // Continuous seal strength (exact 0 below 0.28, exact 1 above 0.60) prevents abrupt hold pops
    const sealStrength = smooth01(0.28, 0.60, sealPeak);
    const dStart = Math.max(0, i - ramp);
    const dEnd = Math.min(n - 1, i + ramp);
    for (let j = dStart; j <= dEnd; j++) {
      const w = (0.5 + 0.5 * Math.cos(Math.PI * (j - i) * rampInv)) * sealStrength;
      if (w > hold[j]) hold[j] = w;
    }
  }

  let out: T[];
  if (inPlace) {
    out = frames;
  } else {
    out = new Array(n);
    for (let i = 0; i < n; i++) out[i] = { ...frames[i] };
  }

  const dt = 1 / fps;
  const src = new Float32Array(n);
  const fwd = new Float32Array(n);
  const smoothed = new Float32Array(n);
  for (let ki = 0; ki < CHANNEL_KEYS.length; ki++) {
    const key = CHANNEL_KEYS[ki];
    const c = CHANNELS[key];
    const omega = 1.6783 / c.halfLife;
    const sub = Math.max(1, Math.ceil((dt * omega) / 0.25));
    const h = dt / sub;
    for (let i = 0; i < n; i++) src[i] = frames[i][key];
    // Backward pass runs over the forward result, so the lags cancel and each
    // transition stays a single S-curve. (Averaging two independent passes
    // leaves a half-way plateau that reads as a two-step mouth movement.)
    followInPlace(src, omega, sub, h, fwd, false);
    followInPlace(fwd, omega, sub, h, smoothed, true);
    if (key === 'openness') {
      for (let i = 0; i < n; i++) {
        const wi = hold[i];
        const y = wi * src[i] + (1 - wi) * smoothed[i];
        out[i].openness = softClamp(y > 0 ? y : 0);
      }
    } else if (key === 'spread') {
      for (let i = 0; i < n; i++) {
        const y = smoothed[i];
        out[i].spread = y < -1 ? -1 : y > 1 ? 1 : y;
      }
    } else if (key === 'roundness') {
      for (let i = 0; i < n; i++) {
        const y = smoothed[i];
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
  return out;
}
