// Layered head motion (head-motion plan): final pose =
// emotion base + semantic gesture + speech beat + gaze follow +
// physiology micro-motion. Each layer is limited independently, then the
// sum is limited to the daily range (yaw ±12 / pitch ±8 / roll ±6 deg);
// the renderer's 28/16/9 limits remain for special actions only
// (head-turn debug, animation clips), which are added downstream.
//
// Sign convention matches the renderer (headSphere3D Rx): pitch + = up,
// yaw + = turn to character's left, roll + = tilt. Behaviour offsets use
// pitchDeg + = down; the render loop converts before feeding `choreo`.
//
// Motion quality: min-jerk envelopes s(u)=u^3(10-15u+6u^2) for gestures,
// under-damped spring (zeta 0.7, ~4.6% overshoot) toward the layered
// target, eyes lead and head follows after eyeLagMs with gaze
// counter-rotation, arc coupling (yaw drags roll/pitch), seeded low-
// frequency value noise < 0.5 deg, hold-then-move phrasing.

export interface HeadPoseDeg { yaw: number; pitch: number; roll: number }
const ZERO: HeadPoseDeg = { yaw: 0, pitch: 0, roll: 0 };

export type HeadGestureKind = 'affirm' | 'negate' | 'uncertain' | 'enumerate' | 'emphasis';

export interface HeadMotionConfig {
  /** Master amplitude 0..2 (personality expressiveness scales this). */
  intensity: number;
  /** Gesture/beat frequency multiplier 0..2. */
  frequency: number;
  dailyYawDeg: number;
  dailyPitchDeg: number;
  dailyRollDeg: number;
  /** Eye-lead: head follows gaze after this delay, 60..120 ms. */
  eyeLagMs: number;
  seed: number;
}
export const DEFAULT_HEAD_MOTION_CONFIG: HeadMotionConfig = {
  intensity: 1, frequency: 1, dailyYawDeg: 12, dailyPitchDeg: 8,
  dailyRollDeg: 6, eyeLagMs: 90, seed: 20261225,
};

export interface HeadMotionInput {
  nowMs: number;
  dtMs: number;
  emotion: string;
  emotionIntensity: number; // 0..1
  speaking: boolean;
  /** Emphasis (stress) edge this frame; beat layer gates probability. */
  emphasisEdge: boolean;
  pauseMs: number;
  /** Current spoken clause; keyword fallback + sentence boundaries. */
  text: string;
  /** Gaze target -1..1 (behaviour offsets / listening). Eyes go first. */
  gazeX: number;
  gazeY: number;
  /** Choreography pose from behaviour offsets, renderer signs, deg. */
  choreo: HeadPoseDeg;
  /** Breath phase 0..1 (physiology), null when unavailable. */
  breathPhase: number | null;
  /** Special action active: daily limit lifted to renderer limits. */
  special: boolean;
}

export interface HeadMotionOutput extends HeadPoseDeg {
  /** Gaze counter-rotation to add to eyeball (hold fixation while head moves). */
  gazeCompX: number;
  gazeCompY: number;
  velDegPerSec: HeadPoseDeg;
  layers: Record<'emotion' | 'gesture' | 'beat' | 'gaze' | 'physio', HeadPoseDeg>;
}

export const minJerk = (u: number): number => {
  const t = Math.max(0, Math.min(1, u));
  return t * t * t * (10 - 15 * t + 6 * t * t);
};
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
const clampPose = (p: HeadPoseDeg, y: number, pi: number, r: number): HeadPoseDeg => ({
  yaw: clamp(p.yaw, -y, y), pitch: clamp(p.pitch, -pi, pi), roll: clamp(p.roll, -r, r),
});
const add = (a: HeadPoseDeg, b: HeadPoseDeg): HeadPoseDeg =>
  ({ yaw: a.yaw + b.yaw, pitch: a.pitch + b.pitch, roll: a.roll + b.roll });

// Emotion base poses (plan §2). pitch + = up. speed: base transition ms.
interface BasePose extends HeadPoseDeg { speedMs: number; freqMul: number }
const BASE: Record<string, BasePose> = {
  neutral:   { yaw: 0, pitch: 0.5, roll: 0, speedMs: 600, freqMul: 1 },
  happy:     { yaw: 0, pitch: 2, roll: 3, speedMs: 380, freqMul: 1.3 },
  joy:       { yaw: 0, pitch: 2.5, roll: 3.5, speedMs: 340, freqMul: 1.45 },
  excited:   { yaw: 0, pitch: 3, roll: 2, speedMs: 300, freqMul: 1.6 },
  playful:   { yaw: -2, pitch: 1.5, roll: 4, speedMs: 360, freqMul: 1.35 },
  amused:    { yaw: 2, pitch: 1.5, roll: 3, speedMs: 420, freqMul: 1.15 },
  confident: { yaw: 0, pitch: 2, roll: 1, speedMs: 500, freqMul: 0.9 },
  curious:   { yaw: 0, pitch: 1, roll: 6, speedMs: 450, freqMul: 1.05 },
  confused:  { yaw: -3, pitch: 0.5, roll: 5, speedMs: 520, freqMul: 0.9 },
  skeptical: { yaw: -3, pitch: 0, roll: 4, speedMs: 560, freqMul: 0.8 },
  shy:       { yaw: 6, pitch: -5, roll: 4, speedMs: 800, freqMul: 0.8 },
  ashamed:   { yaw: 7, pitch: -6, roll: 3, speedMs: 900, freqMul: 0.65 },
  concern:   { yaw: 0, pitch: -3, roll: 5, speedMs: 750, freqMul: 0.7 },
  trust:     { yaw: 0, pitch: -1, roll: 3, speedMs: 700, freqMul: 0.8 },
  sad:       { yaw: 0, pitch: -6, roll: 2, speedMs: 1100, freqMul: 0.5 },
  fatigued:  { yaw: 1, pitch: -5, roll: 2, speedMs: 1200, freqMul: 0.45 },
  bored:     { yaw: 4, pitch: -2, roll: 3, speedMs: 1000, freqMul: 0.5 },
  thoughtful:{ yaw: 8, pitch: 4, roll: 3, speedMs: 700, freqMul: 0.7 },
  thinking:  { yaw: 8, pitch: 4, roll: 3, speedMs: 700, freqMul: 0.7 },
  surprise:  { yaw: 0, pitch: 4, roll: 0, speedMs: 220, freqMul: 1.4 },
  shocked:   { yaw: 0, pitch: 4.5, roll: 0, speedMs: 200, freqMul: 1.4 },
  angry:     { yaw: 0, pitch: -3, roll: 0, speedMs: 350, freqMul: 1.3 },
  anxious:   { yaw: 2, pitch: -1, roll: 2, speedMs: 400, freqMul: 1.4 },
  sarcastic: { yaw: -4, pitch: 1, roll: 4, speedMs: 550, freqMul: 0.85 },
  suspicious:{ yaw: -4, pitch: -2, roll: 2, speedMs: 650, freqMul: 0.7 },
};

/** Keyword fallback for semantic gestures (plan §3); LLM markers win. */
export function classifyHeadGesture(text: string): HeadGestureKind | null {
  const t = text.toLowerCase();
  if (/(是的|没错|当然|好的|嗯嗯)/.test(t)) return 'affirm';
  if (/\b(no|not|never|don't|can't|cannot|won't)\b/.test(t) || /(不行|不要|不是|不对|不能|不会|别|没有|绝不|不可能|拒绝)/.test(t)) return 'negate';
  if (/\b(first|second|third|finally|next|also)\b/.test(t) || /(首先|其次|第一|第二|第三|最后|另外|此外)/.test(t)) return 'enumerate';
  if (/\b(maybe|perhaps|not sure|hmm)\b/.test(t) || /(也许|可能|不确定|嗯……|大概)/.test(t)) return 'uncertain';
  if (/\b(yes|yeah|exactly|right|agreed|of course)\b/.test(t) || /(是的|对|没错|当然|好的|嗯嗯)/.test(t)) return 'affirm';
  if (/\b(really|very|important|must)\b/.test(t) || /(真的|非常|重要|必须|特别)/.test(t)) return 'emphasis';
  return null;
}

interface ActiveGesture { kind: HeadGestureKind; startMs: number; peakMs: number; durMs: number; amp: number; side: number }

export class HeadMotionEngine {
  private cfg: HeadMotionConfig = { ...DEFAULT_HEAD_MOTION_CONFIG };
  private rngState: number;
  private pose: HeadPoseDeg = { ...ZERO };
  private vel: HeadPoseDeg = { ...ZERO };
  private baseFrom: HeadPoseDeg = { ...ZERO };
  private baseTo: HeadPoseDeg = { ...ZERO };
  private baseStartMs = 0;
  private baseDurMs = 600;
  private baseKey = '';
  private gestures: ActiveGesture[] = [];
  private history: HeadGestureKind[] = [];
  private lastSide = 1;
  private lastBeatMs = -1e9;
  private beat: { startMs: number; amp: number } | null = null;
  private sentencePose: HeadPoseDeg = { ...ZERO };
  private lastText = '';
  private lastClauseKey = '';
  private gazeQueue: { atMs: number; x: number; y: number }[] = [];
  private noiseFrom: HeadPoseDeg = { ...ZERO };
  private noiseTo: HeadPoseDeg = { ...ZERO };
  private noiseStartMs = 0;
  private noiseDurMs = 2400;
  private lastNowMs: number | null = null;

  constructor(seed = DEFAULT_HEAD_MOTION_CONFIG.seed) { this.rngState = seed >>> 0; }
  setConfig(p: Partial<HeadMotionConfig>): void { Object.assign(this.cfg, p); }
  get recentGestures(): readonly HeadGestureKind[] { return this.history; }

  private rand(): number {
    // mulberry32 — seeded, reproducible offline export.
    this.rngState = (this.rngState + 0x6d2b79f5) >>> 0;
    let t = this.rngState;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  /**
   * Schedule a semantic gesture whose peak lands on `peakAtMs`
   * (stress alignment, plan §3): motion starts 100-200 ms earlier.
   * Anti-repetition (§6): same kind in recent 5 lowers acceptance
   * probability; sides alternate with bias, not strict rotation.
   * Returns false when suppressed by anti-repetition.
   */
  scheduleGesture(kind: HeadGestureKind, peakAtMs: number, intensity = 1, force = false): boolean {
    if (!force) {
      const repeats = this.history.filter((k) => k === kind).length;
      const accept = Math.pow(0.45, repeats);
      if (this.rand() > accept) return false;
    }
    const lead = 100 + this.rand() * 100;
    const dur = kind === 'negate' ? 900 : kind === 'affirm' ? 850 : kind === 'uncertain' ? 1100 : 520;
    const side = this.rand() < 0.72 ? -this.lastSide : this.lastSide;
    this.lastSide = side;
    this.gestures.push({ kind, startMs: peakAtMs - lead, peakMs: peakAtMs, durMs: dur, amp: clamp(intensity, 0.2, 1.4), side });
    this.history.push(kind);
    if (this.history.length > 5) this.history.shift();
    return true;
  }

  private gestureLayer(nowMs: number): HeadPoseDeg {
    let out: HeadPoseDeg = { ...ZERO };
    this.gestures = this.gestures.filter((g) => nowMs - g.startMs < g.durMs + 400);
    for (const g of this.gestures) {
      const t = nowMs - g.startMs;
      if (t < 0) continue;
      const u = clamp(t / g.durMs, 0, 1);
      const a = g.amp * this.cfg.intensity;
      // Bump envelope peaking near the scheduled peak (lead/dur through).
      const peakU = clamp((g.peakMs - g.startMs) / g.durMs, 0.1, 0.6);
      const bump = u < peakU ? minJerk(u / peakU) : 1 - minJerk((u - peakU) / (1 - peakU));
      if (g.kind === 'affirm') {
        // 1-2 nods, second weaker (plan §3).
        const nod = Math.sin(u * Math.PI * 2.6) * (1 - u * 0.55);
        out.pitch += -3.2 * a * Math.max(0, nod) * (u < 0.08 ? minJerk(u / 0.08) : 1);
        out.roll += g.side * 0.8 * a * bump;
      } else if (g.kind === 'negate') {
        out.yaw += g.side * 5 * a * Math.sin(u * Math.PI * 2) * (1 - u * 0.35);
        out.roll += g.side * 1.2 * a * Math.sin(u * Math.PI * 2 + 0.6) * (1 - u * 0.35);
      } else if (g.kind === 'uncertain') {
        out.roll += g.side * 5 * a * bump;
        out.yaw += g.side * 2.5 * a * bump;
        out.pitch += 1 * a * bump;
      } else if (g.kind === 'enumerate') {
        out.yaw += g.side * 3.5 * a * bump;
        out.pitch += -1.2 * a * bump;
        out.roll += g.side * 1.5 * a * bump;
      } else { // emphasis: down-beat on stress
        out.pitch += -2.6 * a * bump;
        out.yaw += g.side * 0.8 * a * bump;
      }
    }
    return clampPose(out, 8, 6, 6);
  }

  tick(input: HeadMotionInput): HeadMotionOutput {
    const { nowMs } = input;
    const dt = this.lastNowMs === null ? 16 : clamp(nowMs - this.lastNowMs, 0, 100);
    this.lastNowMs = nowMs;
    const inten = clamp(this.cfg.intensity, 0, 2);
    const freq = clamp(this.cfg.frequency, 0, 2);

    // --- emotion base layer (min-jerk transition, hold afterwards) ---
    const prof = BASE[input.emotion] ?? BASE.neutral;
    const key = input.emotion;
    if (key !== this.baseKey) {
      this.baseKey = key;
      this.baseFrom = { ...this.currentBase(nowMs) };
      const s = clamp(input.emotionIntensity, 0, 1) * inten;
      this.baseTo = { yaw: prof.yaw * s, pitch: prof.pitch * s, roll: prof.roll * s };
      this.baseStartMs = nowMs;
      const amp = Math.hypot(this.baseTo.yaw - this.baseFrom.yaw, this.baseTo.pitch - this.baseFrom.pitch);
      this.baseDurMs = clamp(prof.speedMs * (0.7 + amp / 14), 220, 1300);
    }
    const emotionLayer = clampPose(this.currentBase(nowMs), 9, 7, 6);

    // --- semantic gestures: keyword fallback on new clause ---
    const clauseKey = input.text.trim().slice(-24);
    if (input.speaking && clauseKey && clauseKey !== this.lastClauseKey) {
      this.lastClauseKey = clauseKey;
      const kind = classifyHeadGesture(input.text);
      if (kind && freq > 0.05) this.scheduleGesture(kind, nowMs + 150, 0.8);
    }
    const gestureLayer = this.gestureLayer(nowMs);

    // --- speech beat + sentence phrasing (§4) ---
    if (input.emphasisEdge && input.speaking && freq > 0.05) {
      const minGap = 750 / Math.max(0.2, freq * prof.freqMul);
      // Only some stresses move the head.
      if (nowMs - this.lastBeatMs > minGap && this.rand() < 0.42 * freq) {
        this.lastBeatMs = nowMs;
        this.beat = { startMs: nowMs - 120, amp: 0.8 + this.rand() * 0.5 };
      }
    }
    const text = input.text.trim();
    if (text && text !== this.lastText) {
      const prevEnded = /[。！？.!?…]$/.test(this.lastText);
      if (prevEnded || !this.lastText) {
        // Sentence start: settle into a fresh small angle.
        const side = this.rand() < 0.7 ? -this.lastSide : this.lastSide;
        this.lastSide = side;
        this.sentencePose = { yaw: side * (1.5 + this.rand() * 2), pitch: (this.rand() - 0.5) * 1.6, roll: side * (0.6 + this.rand()) };
      }
      if (/[。！？.!?…]$/.test(text)) this.sentencePose = { ...ZERO }; // end: return, look at user
      this.lastText = text;
    }
    let beatLayer: HeadPoseDeg = { ...this.sentencePose };
    if (this.beat) {
      const u = (nowMs - this.beat.startMs) / 460;
      if (u >= 1) this.beat = null;
      else if (u > 0) {
        const bump = u < 0.35 ? minJerk(u / 0.35) : 1 - minJerk((u - 0.35) / 0.65);
        beatLayer.pitch += -1.7 * this.beat.amp * inten * bump;
        beatLayer.roll += 0.5 * inten * bump;
      }
    }
    // Long pause: decay toward stillness (§4).
    const still = input.pauseMs > 2500 ? clamp(1 - (input.pauseMs - 2500) / 3000, 0.15, 1) : 1;
    beatLayer = clampPose(
      { yaw: beatLayer.yaw * still, pitch: beatLayer.pitch * still, roll: beatLayer.roll * still }, 5, 4, 3);

    // --- gaze follow: eyes first, head after eyeLagMs (§5) ---
    this.gazeQueue.push({ atMs: nowMs, x: input.gazeX, y: input.gazeY });
    const lagAt = nowMs - clamp(this.cfg.eyeLagMs, 60, 120);
    while (this.gazeQueue.length > 2 && this.gazeQueue[1].atMs <= lagAt) this.gazeQueue.shift();
    const g = this.gazeQueue[0] ?? { x: 0, y: 0 };
    const gazeLayer = clampPose(
      { yaw: g.x * 7 * inten, pitch: g.y * 4 * inten, roll: g.x * 1.6 * inten }, 8, 5, 3);

    // --- physiology: breath + seeded low-freq noise < 0.5 deg ---
    if (nowMs - this.noiseStartMs > this.noiseDurMs) {
      this.noiseFrom = { ...this.noiseTo };
      const n = () => (this.rand() * 2 - 1) * 0.42;
      this.noiseTo = { yaw: n(), pitch: n() * 0.8, roll: n() * 0.7 };
      this.noiseStartMs = nowMs;
      this.noiseDurMs = 1800 + this.rand() * 2600; // hold-then-move
    }
    const nu = minJerk((nowMs - this.noiseStartMs) / this.noiseDurMs);
    const breathPitch = input.breathPhase === null ? 0
      : Math.sin(input.breathPhase * Math.PI * 2 - 0.6) * 0.32;
    const physioLayer: HeadPoseDeg = {
      yaw: (this.noiseFrom.yaw + (this.noiseTo.yaw - this.noiseFrom.yaw) * nu) * still,
      pitch: (this.noiseFrom.pitch + (this.noiseTo.pitch - this.noiseFrom.pitch) * nu + breathPitch) * still,
      roll: (this.noiseFrom.roll + (this.noiseTo.roll - this.noiseFrom.roll) * nu) * still,
    };

    // Choreography (curious/shy/listening) rides the gaze layer budget.
    const choreo = clampPose(input.choreo, 9, 7, 7);

    let target = add(add(add(emotionLayer, gestureLayer), beatLayer), add(gazeLayer, physioLayer));
    target = add(target, choreo);
    // Arc coupling: turning drags a little roll + nod, never single-axis.
    target.roll += -target.yaw * 0.10;
    target.pitch += -Math.abs(target.yaw) * 0.045;

    const lim = input.special
      ? { y: 28, p: 16, r: 9 }
      : { y: this.cfg.dailyYawDeg, p: this.cfg.dailyPitchDeg, r: this.cfg.dailyRollDeg };
    target = clampPose(target, lim.y, lim.p, lim.r);

    // Under-damped spring toward target (zeta 0.7 -> ~4.6% overshoot);
    // stiffness by travel amplitude: small 250-400 ms, large 500-800 ms.
    const dist = Math.hypot(target.yaw - this.pose.yaw, target.pitch - this.pose.pitch, target.roll - this.pose.roll);
    const settleMs = clamp(280 + dist * 55, 260, 820);
    const omega = (2 * Math.PI) / (settleMs / 1000) * 0.62;
    const zeta = 0.7;
    const step = Math.min(dt, 50) / 1000;
    const sub = Math.max(1, Math.ceil(step / (1 / 240)));
    const h = step / sub;
    for (let i = 0; i < sub; i++) {
      for (const axis of ['yaw', 'pitch', 'roll'] as const) {
        const acc = omega * omega * (target[axis] - this.pose[axis]) - 2 * zeta * omega * this.vel[axis];
        this.vel[axis] += acc * h;
        this.pose[axis] += this.vel[axis] * h;
      }
    }
    // Hard total limit incl. overshoot (daily; special uses renderer box).
    this.pose = clampPose(this.pose, lim.y, lim.p, lim.r);

    return {
      ...this.pose,
      // Counter-rotate eyes so fixation holds while the head turns.
      gazeCompX: clamp(-this.pose.yaw / 55, -0.35, 0.35),
      gazeCompY: clamp(this.pose.pitch / 55, -0.3, 0.3),
      velDegPerSec: { ...this.vel },
      layers: { emotion: emotionLayer, gesture: gestureLayer, beat: beatLayer, gaze: add(gazeLayer, choreo), physio: physioLayer },
    };
  }

  private currentBase(nowMs: number): HeadPoseDeg {
    const u = clamp((nowMs - this.baseStartMs) / Math.max(1, this.baseDurMs), 0, 1);
    const s = minJerk(u);
    return {
      yaw: this.baseFrom.yaw + (this.baseTo.yaw - this.baseFrom.yaw) * s,
      pitch: this.baseFrom.pitch + (this.baseTo.pitch - this.baseFrom.pitch) * s,
      roll: this.baseFrom.roll + (this.baseTo.roll - this.baseFrom.roll) * s,
    };
  }
}
