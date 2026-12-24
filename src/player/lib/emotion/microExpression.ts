// Mouth-corner micro-expressions + nasolabial linkage (plan §1/§3/§4).
//
// Pure logic, no DOM. Parameters are left/right independent 0..1 and are
// submitted as registry intents by RigParameterStore — never direct render
// writes. The renderer extends the existing cornerLift / CHEEK mesh and
// mouthSkin soft-shadow path with these values; no new deformation system.
//
// Left/right convention (verified against mediapipeHeadFit): MediaPipe
// landmark 61 -> mouthLeft (image-left), 291 -> mouthRight (image-right);
// nose-wing landmarks 98 (image-left) / 327 (image-right) pair with the
// same sides. FaceLandmarks stores no nose-wing points, so the renderer
// derives the fold path from mouth corners + eye/mouth geometry in
// mouth-local coordinates (mouthSkin NASO segment), mirrored per side.

export interface MicroParams {
  cornerPullL: number; cornerPullR: number;
  cornerDownL: number; cornerDownR: number;
  dimpleL: number; dimpleR: number;
  cheekRaiseL: number; cheekRaiseR: number;
  nasolabialL: number; nasolabialR: number;
  /** Duchenne eye-smile coupling 0..1 (true smile). */
  eyeSmile: number;
}

export const ZERO_MICRO: MicroParams = {
  cornerPullL: 0, cornerPullR: 0, cornerDownL: 0, cornerDownR: 0,
  dimpleL: 0, dimpleR: 0, cheekRaiseL: 0, cheekRaiseR: 0,
  nasolabialL: 0, nasolabialR: 0, eyeSmile: 0,
};

export type MicroTriggerKind =
  | 'sentence-end' | 'pause' | 'compliment' | 'thinking' | 'idle';

const clamp01 = (n: number) => Math.max(0, Math.min(1, Number.isFinite(n) ? n : 0));

/** Default linkage (plan §1): nasolabial follows pull + cheek raise. */
export function linkedNasolabial(cornerPull: number, cheekRaise: number): number {
  return clamp01(0.6 * cornerPull + 0.5 * cheekRaise);
}

interface ActiveMicro {
  kind: MicroTriggerKind;
  startMs: number;
  durationMs: number;
  /** Peak per-side pull/down/dimple/cheek amplitudes. */
  pullL: number; pullR: number;
  downL: number; downR: number;
  dimpleL: number; dimpleR: number;
  cheekL: number; cheekR: number;
  eyeSmile: number;
}

/** Envelope: fast attack (~30% of duration), slower release (plan §3). */
export function microEnvelope(elapsedMs: number, durationMs: number): number {
  if (elapsedMs <= 0 || elapsedMs >= durationMs) return 0;
  const attack = durationMs * 0.3;
  if (elapsedMs < attack) {
    const t = elapsedMs / attack;
    return t * t * (3 - 2 * t);
  }
  const t = (elapsedMs - attack) / (durationMs - attack);
  const inv = 1 - t;
  return inv * inv * (3 - 2 * inv);
}

export interface MicroUpdateOpts {
  speaking?: boolean;
  /** Bilabial press 0..1: corner motion zeroes near closure (lip priority). */
  press?: number;
  /** Roundness 0..1: corner pull scales by (1 - round). */
  roundness?: number;
  /** Emotion valence -1..1 for the sustained base tint. */
  valence?: number;
  intensity?: number;
  idleEnabled?: boolean;
}

export class MicroExpressionEngine {
  private active: ActiveMicro | null = null;
  private nextIdleMs = 0;
  private manual: MicroParams | null = null;
  private readonly rng: () => number;

  constructor(rng: () => number = Math.random) {
    this.rng = rng;
  }

  /** Debug-panel manual override (single entry); null releases. */
  setManual(params: MicroParams | null): void {
    this.manual = params ? { ...params } : null;
  }
  get manualOverride(): MicroParams | null { return this.manual; }

  trigger(kind: MicroTriggerKind, nowMs: number, intensity = 0.6): void {
    const amp = clamp01(intensity);
    if (amp <= 0.01) return;
    // Slight asymmetry 10-25% (plan §3); occasionally single-sided.
    const single = this.rng() < 0.18;
    const weakSide = single ? 0 : 0.75 + this.rng() * 0.15;
    const leftStrong = this.rng() < 0.5;
    const sL = leftStrong ? 1 : weakSide;
    const sR = leftStrong ? weakSide : 1;
    const durationMs = 200 + this.rng() * 300; // 200-500ms
    const base: ActiveMicro = {
      kind, startMs: nowMs, durationMs,
      pullL: 0, pullR: 0, downL: 0, downR: 0,
      dimpleL: 0, dimpleR: 0, cheekL: 0, cheekR: 0, eyeSmile: 0,
    };
    switch (kind) {
      case 'compliment': // true smile: pull + cheek + eyeSmile (Duchenne)
        base.pullL = amp * sL; base.pullR = amp * sR;
        base.cheekL = amp * 0.8 * sL; base.cheekR = amp * 0.8 * sR;
        base.eyeSmile = amp * 0.85;
        break;
      case 'sentence-end':
        base.pullL = amp * 0.55 * sL; base.pullR = amp * 0.55 * sR;
        base.cheekL = amp * 0.35 * sL; base.cheekR = amp * 0.35 * sR;
        base.eyeSmile = amp * 0.3;
        break;
      case 'pause':
        base.pullL = amp * 0.35 * sL; base.pullR = amp * 0.35 * sR;
        base.dimpleL = amp * 0.25 * sL; base.dimpleR = amp * 0.25 * sR;
        break;
      case 'thinking': // one corner draws in, slight dimple
        base.dimpleL = amp * 0.7 * sL; base.dimpleR = amp * 0.7 * sR;
        base.downL = amp * 0.2 * sL; base.downR = amp * 0.2 * sR;
        break;
      case 'idle': // extremely weak random motion
        base.pullL = amp * 0.3 * sL; base.pullR = amp * 0.3 * sR;
        base.cheekL = amp * 0.15 * sL; base.cheekR = amp * 0.15 * sR;
        break;
    }
    this.active = base;
  }

  update(nowMs: number, opts: MicroUpdateOpts = {}): MicroParams {
    if (this.manual) return this.applyLipPriority({ ...this.manual }, opts);
    // Idle random micro-motion every 4-12s, toggleable (plan §3).
    if (opts.idleEnabled !== false && !opts.speaking) {
      if (this.nextIdleMs === 0) this.nextIdleMs = nowMs + 4000 + this.rng() * 8000;
      if (nowMs >= this.nextIdleMs && !this.active) {
        this.trigger('idle', nowMs, 0.35 + this.rng() * 0.3);
        this.nextIdleMs = nowMs + 4000 + this.rng() * 8000;
      }
    }
    const out: MicroParams = { ...ZERO_MICRO };
    // Sustained base from valence with deadzone so neutral rest is exact.
    const v = opts.valence ?? 0;
    const inten = clamp01(opts.intensity ?? 0.6);
    if (v > 0.15) {
      const pull = clamp01((v - 0.15) * 0.9) * inten;
      out.cornerPullL = pull; out.cornerPullR = pull * 0.92;
      out.cheekRaiseL = pull * 0.7; out.cheekRaiseR = pull * 0.65;
      out.eyeSmile = pull * 0.75;
    } else if (v < -0.15) {
      const down = clamp01((-v - 0.15) * 0.8) * inten;
      out.cornerDownL = down; out.cornerDownR = down * 0.92;
    }
    if (this.active) {
      const env = microEnvelope(nowMs - this.active.startMs, this.active.durationMs);
      if (env <= 0 && nowMs - this.active.startMs >= this.active.durationMs) {
        this.active = null;
      } else {
        const a = this.active;
        out.cornerPullL = clamp01(out.cornerPullL + a.pullL * env);
        out.cornerPullR = clamp01(out.cornerPullR + a.pullR * env);
        out.cornerDownL = clamp01(out.cornerDownL + a.downL * env);
        out.cornerDownR = clamp01(out.cornerDownR + a.downR * env);
        out.dimpleL = clamp01(out.dimpleL + a.dimpleL * env);
        out.dimpleR = clamp01(out.dimpleR + a.dimpleR * env);
        out.cheekRaiseL = clamp01(out.cheekRaiseL + a.cheekL * env);
        out.cheekRaiseR = clamp01(out.cheekRaiseR + a.cheekR * env);
        out.eyeSmile = clamp01(out.eyeSmile + a.eyeSmile * env);
      }
    }
    out.nasolabialL = linkedNasolabial(out.cornerPullL, out.cheekRaiseL);
    out.nasolabialR = linkedNasolabial(out.cornerPullR, out.cheekRaiseR);
    return this.applyLipPriority(out, opts);
  }

  /** Plan §4: lip shape first; closure zeroes corners, round scales pull. */
  private applyLipPriority(p: MicroParams, opts: MicroUpdateOpts): MicroParams {
    const press = clamp01(opts.press ?? 0);
    const closure = press >= 0.6 ? 0 : 1 - press / 0.6;
    const roundScale = 1 - clamp01(opts.roundness ?? 0);
    const pullScale = closure * roundScale;
    p.cornerPullL *= pullScale; p.cornerPullR *= pullScale;
    p.cornerDownL *= closure; p.cornerDownR *= closure;
    p.dimpleL *= closure; p.dimpleR *= closure;
    // Cheek/nasolabial may persist through closure (skin, not lips), damped.
    const skin = 0.35 + 0.65 * closure;
    p.cheekRaiseL *= skin; p.cheekRaiseR *= skin;
    p.nasolabialL = clamp01(p.nasolabialL * skin);
    p.nasolabialR = clamp01(p.nasolabialR * skin);
    return p;
  }
}

// --- Debug override store (panel is the single entry point) ---
let debugOverride: MicroParams | null = null;
const debugListeners = new Set<() => void>();
export function getMicroDebugOverride(): MicroParams | null { return debugOverride; }
export function setMicroDebugOverride(p: MicroParams | null): void {
  debugOverride = p ? { ...p } : null;
  for (const fn of debugListeners) fn();
}
export function subscribeMicroDebug(fn: () => void): () => void {
  debugListeners.add(fn);
  return () => { debugListeners.delete(fn); };
}
