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
  openness: { halfLife: 0.012, vMax: 12, aMax: 320 },
  spread: { halfLife: 0.018, vMax: 10, aMax: 240 },
  roundness: { halfLife: 0.022, vMax: 9, aMax: 200 },
} as const;

/** Critically damped spring with bounded acceleration and velocity. */
function follow(target: Float32Array, pin: Uint8Array, dt: number, c: { halfLife: number; vMax: number; aMax: number }): Float32Array {
  const out = new Float32Array(target.length);
  const omega = 1.6783 / c.halfLife;
  const sub = Math.max(1, Math.ceil((dt * omega) / 0.25));
  const h = dt / sub;
  let x = target[0];
  let v = 0;
  for (let i = 0; i < target.length; i++) {
    for (let k = 0; k < sub; k++) {
      const a = Math.max(-c.aMax, Math.min(c.aMax, omega * omega * (target[i] - x) - 2 * omega * v));
      v = Math.max(-c.vMax, Math.min(c.vMax, v + a * h));
      x += v * h;
    }
    if (pin[i]) {
      v = 0;
      x = target[i];
    }
    out[i] = x;
  }
  return out;
}

/** Smoothly compresses values above `knee` so they approach `max` without a flat top. */
export function softClamp(x: number, knee = 0.9, max = 1.05): number {
  return x <= knee ? x : knee + (max - knee) * Math.tanh((x - knee) / (max - knee));
}

export function applyLipDynamics<T extends LipFrame>(frames: T[], fps: number): T[] {
  const n = frames.length;
  if (n < 3 || !(fps > 0)) return frames;
  const pin = new Uint8Array(n);
  for (let i = 0; i < n; i++) pin[i] = frames[i].lipPress >= 0.42 || frames[i].labiodental >= 0.42 ? 1 : 0;
  // Ramp into and out of each closure (~40 ms) instead of snapping to it.
  const ramp = Math.max(1, Math.round(fps * 0.04));
  const hold = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    if (!pin[i]) continue;
    for (let d = -ramp; d <= ramp; d++) {
      const j = i + d;
      if (j >= 0 && j < n) hold[j] = Math.max(hold[j], 0.5 + 0.5 * Math.cos((Math.PI * d) / (ramp + 1)));
    }
  }
  const free = new Uint8Array(n);
  const out = frames.map((f) => ({ ...f }));
  for (const key of Object.keys(CHANNELS) as (keyof typeof CHANNELS)[]) {
    const src = Float32Array.from(frames, (f) => f[key]);
    // Forward and backward passes averaged: their lags cancel.
    const fwd = follow(src, free, 1 / fps, CHANNELS[key]);
    const bwd = follow(src.slice().reverse(), free, 1 / fps, CHANNELS[key]).reverse();
    // Only the aperture is tied to closures; spread and rounding flow through.
    const w = (i: number) => (key === 'openness' ? hold[i] : 0);
    for (let i = 0; i < n; i++) {
      const y = w(i) * src[i] + (1 - w(i)) * ((fwd[i] + bwd[i]) / 2);
      out[i][key] = key === 'spread' ? Math.max(-1, Math.min(1, y)) : softClamp(Math.max(0, y));
    }
  }
  return out;
}
