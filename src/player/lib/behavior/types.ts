// Duplex behaviour system — types (plan §2).
// Signals in, continuous state, additive offsets out. The engine never
// writes render parameters directly; offsets go through the parameter
// layer's continuous-offset channel and are summed over pose/ocular.

export interface AudioFeat {
  rms: number;
  /** Fundamental frequency Hz (70-400), null when confidence is low. */
  pitch: number | null;
  voiced: boolean;
  /** Milliseconds since last voiced frame. */
  pauseMs: number;
  /** Voiced onset edge this frame (sustained above the noise floor). */
  onset: boolean;
}

export interface BehaviorInput {
  nowMs: number;
  /** Frame delta, seconds. */
  dt: number;
  agent: AudioFeat;
  /** Agent voice ~200 ms ahead (from the generated timeline). */
  agentAhead: AudioFeat | null;
  user: AudioFeat;
  micPressed: boolean;
  typing: boolean;
  agentJustAsked: boolean;
}

export interface BehaviorState {
  speaking: number;
  listening: number;
  onsetProb: number;
  yielding: number;
  engagement: number;
}

export interface BehaviorOffsets {
  /** All additive deltas. Degrees for head, ratio elsewhere. */
  yawDeg: number;
  pitchDeg: number; // + = nod down / lean in (project convention)
  rollDeg: number;
  browRaise: number;
  eyeWiden: number;
  gazeX: number;
  gazeY: number;
  blink: number;
  mouthPart: number;
  /** 0..1 mouth ducking while yielding the floor (barge-in). */
  mouthDuck: number;
}

export const ZERO_OFFSETS: BehaviorOffsets = {
  yawDeg: 0, pitchDeg: 0, rollDeg: 0, browRaise: 0, eyeWiden: 0,
  gazeX: 0, gazeY: 0, blink: 0, mouthPart: 0, mouthDuck: 0,
};

export type BehaviorActionId = 'nod' | 'browFlash' | 'blink' | 'mouthPart' | 'gazeAvert';

export interface BehaviorEvent {
  type: 'action' | 'yield';
  action?: BehaviorActionId;
  reason: string;
  atMs: number;
}

export interface BehaviorConfig {
  enabled: boolean;
  /** 0..1.5 master intensity. */
  intensity: number;
  actions: Record<BehaviorActionId, boolean>;
  seed: number;
}

export const DEFAULT_BEHAVIOR_CONFIG: BehaviorConfig = {
  enabled: true,
  intensity: 1,
  actions: { nod: true, browFlash: true, blink: true, mouthPart: true, gazeAvert: true },
  seed: 987654321,
};
