// Duplex behaviour engine (plan §5-§7, §9): per-frame entry point.
// Continuous attend posture blended from state + scheduled micro-actions
// + barge-in yielding. Emits events; stopping TTS is the dialogue layer's
// job (plan §6) — the engine only ducks the mouth and looks at the user.
//
// Debug: the last input frames are ring-buffered for record/replay; the
// panel reads getBehaviorDebug(). Export mode must pass enabled=false
// (no microphone), which zeroes offsets.

import { ActionScheduler } from './actions';
import {
  ChoreographyPlayer, type ChoreographyContext, type ChoreographyHandle,
  type ChoreographyId, type ChoreographyTrigger, type PlayOptions,
} from './choreography';
import { createBehaviorState, updateState } from './state';
import {
  DEFAULT_BEHAVIOR_CONFIG, ZERO_OFFSETS,
  type BehaviorConfig, type BehaviorEvent, type BehaviorInput,
  type BehaviorOffsets, type BehaviorState,
} from './types';

export interface BehaviorTickResult {
  state: BehaviorState;
  offsets: BehaviorOffsets;
  events: BehaviorEvent[];
}

const RECORD_CAP = 60 * 30; // 30 s at 60 fps

export class BehaviorEngine {
  readonly state: BehaviorState = createBehaviorState();
  private readonly scheduler: ActionScheduler;
  readonly choreography = new ChoreographyPlayer();
  private config: BehaviorConfig;
  private readonly offsets: BehaviorOffsets = { ...ZERO_OFFSETS };
  private readonly events: BehaviorEvent[] = [];
  private tiltSign = 1;
  private prevAttend = 0;
  private prevSpeaking = 0;
  private prevUserVoiced = false;
  private userVoicedSinceMs = -1;
  private yieldFiredForMs = -1;
  private nodArmedAtMs = -1;
  recording: BehaviorInput[] = [];
  isRecording = false;

  constructor(config: Partial<BehaviorConfig> = {}) {
    this.config = { ...DEFAULT_BEHAVIOR_CONFIG, ...config, actions: { ...DEFAULT_BEHAVIOR_CONFIG.actions, ...config.actions } };
    this.scheduler = new ActionScheduler(this.config.seed);
  }

  /** behavior.play('curious'|'shy', opts) — cancellable timeline (plan §6). */
  play(id: ChoreographyId, nowMs: number, opts: PlayOptions = {}): ChoreographyHandle | null {
    if (!this.config.enabled) return null;
    if (id === 'curious' && !this.config.curiousEnabled) return null;
    if (id === 'shy' && !this.config.shyEnabled) return null;
    const handle = this.choreography.play(id, nowMs, opts);
    if (handle) {
      this.events.push({
        type: 'action', action: id,
        reason: id === 'curious' ? '好奇编排' : '害羞编排', atMs: nowMs,
      });
    }
    return handle;
  }

  triggerChoreography(kind: ChoreographyTrigger, nowMs: number, intensity = 0.6): ChoreographyHandle | null {
    if (!this.config.enabled) return null;
    return this.choreography.trigger(kind, nowMs, intensity);
  }

  setChoreographyContext(ctx: ChoreographyContext): void {
    this.choreography.setContext(ctx);
  }

  cancelChoreography(nowMs: number): void {
    this.choreography.cancel(nowMs);
  }

  setConfig(config: Partial<BehaviorConfig>): void {
    this.config = { ...this.config, ...config, actions: { ...this.config.actions, ...config.actions } };
  }

  get currentConfig(): BehaviorConfig {
    return this.config;
  }

  startRecording(): void {
    this.recording = [];
    this.isRecording = true;
  }

  stopRecording(): BehaviorInput[] {
    this.isRecording = false;
    return this.recording;
  }

  /** Replay recorded inputs through a fresh engine; deterministic (seeded). */
  static replay(inputs: BehaviorInput[], config: Partial<BehaviorConfig> = {}): BehaviorOffsets[] {
    const engine = new BehaviorEngine(config);
    return inputs.map((i) => ({ ...engine.tick(i).offsets }));
  }

  tick(input: BehaviorInput): BehaviorTickResult {
    const out = this.offsets;
    Object.assign(out, ZERO_OFFSETS);
    this.events.length = 0;
    if (this.isRecording && this.recording.length < RECORD_CAP) {
      this.recording.push({
        ...input,
        agent: { ...input.agent },
        user: { ...input.user },
        agentAhead: input.agentAhead ? { ...input.agentAhead } : null,
      });
    }
    if (!this.config.enabled || this.config.intensity <= 0) {
      // Disabled: state decays to rest, offsets stay zero (plan stage 1:
      // 关闭时画面无变化).
      this.choreography.cancel(input.nowMs);
      this.choreography.apply(input.nowMs, { ...ZERO_OFFSETS });
      updateState(this.state, { ...input, agent: { ...input.agent, voiced: false }, user: { ...input.user, voiced: false, onset: false }, typing: false, micPressed: false, agentJustAsked: false });
      publishBehaviorDebug(this.state, out, this.events);
      return { state: this.state, offsets: out, events: this.events };
    }

    const s = updateState(this.state, input);
    const now = input.nowMs;
    const intensity = Math.max(0, Math.min(1.5, this.config.intensity));

    // ---- continuous attend posture (plan §5) ----
    const attend = Math.max(s.listening, s.onsetProb) * (1 - s.speaking);
    if (this.prevAttend < 0.25 && attend >= 0.25) {
      // Draw the tilt side once per attend rise, not per frame.
      this.tiltSign = (Math.floor(now / 1000) + this.config.seed) % 2 === 0 ? 1 : -1;
    }
    this.prevAttend = attend;
    out.pitchDeg += 1.5 * attend;
    out.rollDeg += this.tiltSign * 2.5 * attend;
    out.browRaise += 0.12 * s.onsetProb + 0.20 * s.yielding;
    out.eyeWiden += 0.08 * s.onsetProb;

    // ---- micro-action triggers ----
    const fire = (id: Parameters<ActionScheduler['trigger']>[0], reason: string) => {
      if (!this.config.actions[id]) return;
      if (this.scheduler.trigger(id, now)) {
        this.events.push({ type: 'action', action: id, reason, atMs: now });
      }
    };

    // Nod (backchannel): listening and the user pauses 250-500 ms.
    if (s.listening > 0.5 && !input.user.voiced && input.user.pauseMs >= 250 && input.user.pauseMs <= 500) {
      if (this.nodArmedAtMs < 0) {
        fire('nod', '倾听中用户停顿，点头附和');
        this.nodArmedAtMs = now;
      }
    } else if (input.user.voiced) {
      this.nodArmedAtMs = -1;
    }
    // Brow flash: user stress (loud onset) or interruption.
    if (input.user.onset && (input.user.rms > 0.08 || s.speaking > 0.4)) {
      fire('browFlash', s.speaking > 0.4 ? '被打断，抬眉' : '用户重音，抬眉');
    }
    // Blink on turn switch (agent stops / user starts).
    if ((this.prevSpeaking > 0.5 && s.speaking <= 0.5) || input.user.onset) {
      fire('blink', '轮次切换眨眼');
    }
    // Pre-speech mouth part: agent voice ahead, currently silent.
    if (input.agentAhead?.voiced && !input.agent.voiced && s.speaking < 0.1) {
      fire('mouthPart', '开口前吸气张嘴');
    }
    // Gaze avert while thinking: user stopped >600 ms, agent not speaking.
    if (!input.user.voiced && input.user.pauseMs > 600 && s.speaking < 0.1 && s.engagement > 0.25) {
      fire('gazeAvert', '思考，看别处');
    }
    this.prevSpeaking = s.speaking;

    // ---- barge-in yielding (plan §6) ----
    if (input.user.voiced) {
      if (!this.prevUserVoiced) this.userVoicedSinceMs = now;
    } else {
      this.userVoicedSinceMs = -1;
      this.yieldFiredForMs = -1;
    }
    this.prevUserVoiced = input.user.voiced;
    const userVoicedMs = this.userVoicedSinceMs >= 0 ? now - this.userVoicedSinceMs : 0;
    if (s.yielding > 0.6 && userVoicedMs > 200) {
      // Duck the mouth toward rest and look at the user; the dialogue
      // layer stops/duck TTS on the yield event.
      out.mouthDuck = Math.min(1, s.yielding);
      out.gazeX *= 0.2;
      out.gazeY *= 0.2;
      if (this.yieldFiredForMs !== this.userVoicedSinceMs) {
        this.yieldFiredForMs = this.userVoicedSinceMs;
        this.events.push({ type: 'yield', reason: '用户打断，让话', atMs: now });
      }
    }

    this.scheduler.apply(now, out);
    // Curious/shy choreography (additive). Speech lip priority: mouth
    // channels fade out while the agent is speaking (plan §5).
    const mouthBefore = { part: out.mouthPart, pull: out.cornerPull, press: out.lipPressSoft };
    this.choreography.apply(now, out);
    if (s.speaking > 0.05) {
      const gate = Math.max(0, 1 - s.speaking);
      out.mouthPart = mouthBefore.part + (out.mouthPart - mouthBefore.part) * gate;
      out.cornerPull = mouthBefore.pull + (out.cornerPull - mouthBefore.pull) * gate;
      out.lipPressSoft = mouthBefore.press + (out.lipPressSoft - mouthBefore.press) * gate;
    }

    // Master intensity + safety clamps (offsets are additive over pose).
    out.yawDeg = clamp(out.yawDeg * intensity, -10, 10);
    out.pitchDeg = clamp(out.pitchDeg * intensity, -6, 8);
    out.rollDeg = clamp(out.rollDeg * intensity, -8, 8);
    out.browRaise = clamp(out.browRaise * intensity, 0, 0.6);
    out.eyeWiden = clamp(out.eyeWiden * intensity, 0, 0.3);
    out.gazeX = clamp(out.gazeX * intensity, -0.6, 0.6);
    out.gazeY = clamp(out.gazeY * intensity, -0.45, 0.45);
    out.mouthPart = clamp(out.mouthPart * intensity, 0, 0.2);
    out.blink = clamp(out.blink, 0, 1);
    out.mouthDuck = clamp(out.mouthDuck, 0, 1);
    out.leanIn = clamp(out.leanIn * intensity, -0.6, 1);
    out.blush = clamp(out.blush * intensity, 0, 1);
    out.cornerPull = clamp(out.cornerPull * intensity, 0, 1);
    out.lipPressSoft = clamp(out.lipPressSoft * intensity, 0, 1);
    out.eyeSmile = clamp(out.eyeSmile * intensity, 0, 1);
    out.shoulderLift = clamp(out.shoulderLift * intensity, 0, 1);
    out.browRaiseL = clamp(out.browRaiseL * intensity, 0, 0.6);
    out.browRaiseR = clamp(out.browRaiseR * intensity, 0, 0.6);
    out.browInner = clamp(out.browInner * intensity, 0, 1);

    publishBehaviorDebug(s, out, this.events);
    return { state: s, offsets: out, events: this.events };
  }

  reset(): void {
    Object.assign(this.state, createBehaviorState());
    this.scheduler.reset();
    this.choreography.reset();
    this.prevAttend = 0;
    this.prevSpeaking = 0;
    this.prevUserVoiced = false;
    this.userVoicedSinceMs = -1;
    this.yieldFiredForMs = -1;
    this.nodArmedAtMs = -1;
  }
}

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

// ---- debug publish (panel reads; render loop writes) ----
export interface BehaviorDebugSnapshot {
  state: BehaviorState;
  offsets: BehaviorOffsets;
  lastEvents: BehaviorEvent[];
  history: { speaking: number; listening: number; yielding: number }[];
}

let debugSnapshot: BehaviorDebugSnapshot | null = null;
const debugListeners = new Set<() => void>();
let lastPublishMs = 0;

function publishBehaviorDebug(state: BehaviorState, offsets: BehaviorOffsets, events: BehaviorEvent[]): void {
  const now = performance.now();
  if (now - lastPublishMs < 120 && events.length === 0) return;
  lastPublishMs = now;
  const history = debugSnapshot?.history ?? [];
  history.push({ speaking: state.speaking, listening: state.listening, yielding: state.yielding });
  if (history.length > 120) history.shift();
  debugSnapshot = {
    state: { ...state },
    offsets: { ...offsets },
    lastEvents: events.length ? [...events] : (debugSnapshot?.lastEvents ?? []),
    history,
  };
  for (const fn of debugListeners) fn();
}

export function getBehaviorDebug(): BehaviorDebugSnapshot | null {
  return debugSnapshot;
}

export function subscribeBehaviorDebug(fn: () => void): () => void {
  debugListeners.add(fn);
  return () => debugListeners.delete(fn);
}
