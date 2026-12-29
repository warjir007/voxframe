/**
 * Final shaping of the precomputed lip trajectory: zero-lag spring smoothing,
 * velocity / acceleration limits and a soft clamp. Offline (the whole segment
 * is known), so it adds no latency. Lip closures (b p m, f v) stay pinned.
 */
interface LipFrame {
  openness: number;
  spread: number;
  roundness: number;
  lipPress: number;
  labiodental: number;
}

// halfLife (s), max speed (units/s), max acceleration (units/s^2)
const CHANNELS = {
  openness: { halfLife: 0.015, vMax: 9.8, aMax: 225 },
  spread: { halfLife: 0.021, vMax: 7.8, aMax: 175 },
  roundness: { halfLife: 0.025, vMax: 7.2, aMax: 155 },
} as const;

function followInPlace(
  target: Float32Array,
  dt: number,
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
        let a = omegaSq * (ti - x) - twoOmega * v;
        if (a > aMax) a = aMax;
        else if (a < -aMax) a = -aMax;
        v += a * h;
        if (v > vMax) v = vMax;
        else if (v < -vMax) v = -vMax;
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
        let a = omegaSq * (ti - x) - twoOmega * v;
        if (a > aMax) a = aMax;
        else if (a < -aMax) a = -aMax;
        v += a * h;
        if (v > vMax) v = vMax;
        else if (v < -vMax) v = -vMax;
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
    if (f.lipPress < 0.48 && f.labiodental < 0.48) continue;
    const dStart = Math.max(0, i - ramp);
    const dEnd = Math.min(n - 1, i + ramp);
    for (let j = dStart; j <= dEnd; j++) {
      const w = 0.5 + 0.5 * Math.cos(Math.PI * (j - i) * rampInv);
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
  const bwd = new Float32Array(n);
  const keys = Object.keys(CHANNELS) as (keyof typeof CHANNELS)[];
  for (let ki = 0; ki < keys.length; ki++) {
    const key = keys[ki];
    const c = CHANNELS[key];
    const omega = 1.6783 / c.halfLife;
    const sub = Math.max(1, Math.ceil((dt * omega) / 0.25));
    const h = dt / sub;
    for (let i = 0; i < n; i++) src[i] = frames[i][key];
    // Forward and backward passes averaged: their lags cancel.
    followInPlace(src, dt, omega, c.vMax, c.aMax, sub, h, fwd, false);
    followInPlace(src, dt, omega, c.vMax, c.aMax, sub, h, bwd, true);
    if (key === 'openness') {
      for (let i = 0; i < n; i++) {
        const wi = hold[i];
        const y = wi * src[i] + (1 - wi) * ((fwd[i] + bwd[i]) * 0.5);
        out[i].openness = softClamp(y > 0 ? y : 0);
      }
    } else if (key === 'spread') {
      for (let i = 0; i < n; i++) {
        const y = (fwd[i] + bwd[i]) * 0.5;
        out[i].spread = y < -1 ? -1 : y > 1 ? 1 : y;
      }
    } else {
      for (let i = 0; i < n; i++) {
        const y = (fwd[i] + bwd[i]) * 0.5;
        out[i].roundness = softClamp(y > 0 ? y : 0);
      }
    }
  }
  return out;
}
