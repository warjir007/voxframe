// Rig parameter layer — disentangled, single-writer channels.
//
// Inspired by Google GNM's orthogonal parameter spaces (identity β /
// expression φ split by anatomical region / pose θ), adapted to this 2.5D
// photo renderer. Producers never write render parameters directly; they
// submit typed *intents* into the channel they own, and this compositor is
// the only place channels are blended into what the renderer consumes.
//
// Channel map (owner → blend rule):
//   identity/calibration  anchors, landmarks, dental/mouth config — static
//                         per character, owned by the editor; the render
//                         loop only reads them. Not arbitrated here.
//   expression            one intent slot. Explicit producers (manual UI,
//                         AI tool, chat, TTS, profile) outrank scripted
//                         schedules, which outrank acoustic inference.
//                         An explicit intent holds its slot for its hold
//                         window; lower-priority intents (including a
//                         neutral from silence/acoustics) cannot stomp it.
//                         Neutral/partial input never clears other channels.
//   speech viseme (mouth) speech timeline/mic owns openness/spread/round/
//                         tongue/lip params while live; oral-debug owns the
//                         same params only when not live; idle is rest pose.
//                         Expression lower-face shape is blended inside the
//                         renderer by speechBlend, so speaking never resets
//                         the expression channel (and vice versa).
//   eyes / blink / gaze   owned by the ocular system (computeOcularTargets);
//                         blink multiplies eye openness, photo-blink replaces
//                         synthetic closure instead of stacking (composePhotoBlink).
//   brows                 expression base + manual eyebrowRaise slider +
//                         gesture browLift + speech prosody, summed and
//                         clamped inside the ocular system (single writer of
//                         final brow params).
//   pose (head/body)      head-turn debug (manual) is additive over gesture/
//                         ocular sway in the renderer; anchor-edit freeze
//                         gates gesture/body/external/animation channels off
//                         together (composePose) instead of per-call-site ternaries.
//   gesture / body        gesture engine owns GesturePoseState; manual intent
//                         override selects the gesture, schedules drive it
//                         during playback. It never writes expression/mouth.
//
// Channel state persists until its owner changes it or its hold expires;
// expiry restores only what that intent owned (expression → neutral),
// never gaze/head/mouth.

import type { TongueArticulation } from '../../../core/phoneme/types';
import { REST_TONGUE } from '../phoneme/tongueModel';
import type { AvatarExpression } from '../../../core/types';
import { ParamEvaluator, type ParamIntent, type ParamSnapshot } from '../../../core/params/evaluate';
import { mergedTuningOverrides, getParamValue } from '../../../core/params/tuningStore';
import { EmotionEngine, type EmotionOutput } from '../emotion/state';
import { EmotionPlanner, type EmotionChannels } from '../emotion/planner';
import {
  MicroExpressionEngine, getMicroDebugOverride,
  type MicroParams, type MicroTriggerKind,
} from '../emotion/microExpression';
import {
  appraiseLabel, appraiseMarker, appraiseProsody, appraiseUserState,
  type EmotionMarker, type EmotionSource,
} from '../emotion/appraisal';
import { BehaviorEngine } from '../behavior/engine';
import { liveTurnClock } from '../live/turnClock';
import {
  HeadMotionEngine, type HeadGestureKind, type HeadMotionInput, type HeadMotionOutput,
} from '../headMotion';
import { takeBehaviorPlayRequest, type ChoreographyContext, type ChoreographyId, type ChoreographyTrigger, type PlayOptions } from '../behavior/choreography';
import {
  ZERO_OFFSETS,
  type BehaviorInput, type BehaviorOffsets, type BehaviorState,
} from '../behavior/types';

export type ExpressionSource =
  | 'manual' // user picked a preset in the UI (auto-expression off)
  | 'explicit' // AI tool / chat reply / TTS init / profile load / preview
  | 'schedule' // scripted expression schedule synced to playback
  | 'text-classify' // live-call sentence text classification
  | 'acoustic' // inferred from voice energy/prosody, incl. silence→neutral
  | 'system'; // expiry / release / reset

const EXPRESSION_PRIORITY: Record<ExpressionSource, number> = {
  manual: 50,
  explicit: 40,
  schedule: 30,
  'text-classify': 20,
  acoustic: 10,
  system: 0,
};

/** Default hold window per source; Infinity = until owner/user changes it. */
const EXPRESSION_HOLD_MS: Record<ExpressionSource, number> = {
  manual: Number.POSITIVE_INFINITY,
  explicit: 3000, // matches the previous 3s auto-return-to-neutral window
  schedule: 0, // continuous producer; re-asserts every frame
  'text-classify': 3000,
  acoustic: 480,
  system: 0,
};

export interface ExpressionIntent {
  id: AvatarExpression;
  source: ExpressionSource;
  nowMs: number;
  /** Override the source's default hold window. */
  holdMs?: number;
  /** Emotion intensity 0..1 for the VAD engine (default 0.6). */
  intensity?: number;
  confidence?: number;
  reason?: string;
}

export interface ExpressionChannelState {
  id: AvatarExpression;
  source: ExpressionSource;
  updatedAtMs: number;
  holdUntilMs: number;
}

export type MouthSource = 'speech' | 'oral-debug' | 'idle';

export interface MouthParams {
  openness: number;
  spread: number;
  roundness: number;
  tongueLift: number;
  tongueCurl: number;
  tongueBlade: number;
  tongueProtrusion: number;
  teethGap: number;
  tongueBack: number;
  tongue: TongueArticulation;
  lipPress: number;
  labiodental: number;
}

export const REST_MOUTH: MouthParams = {
  openness: 0,
  spread: 0,
  roundness: 0,
  tongueLift: 0.04,
  tongueCurl: 0,
  tongueBlade: 0,
  tongueProtrusion: 0,
  teethGap: 0,
  tongueBack: 0,
  tongue: { ...REST_TONGUE },
  lipPress: 0,
  labiodental: 0,
};

export interface PoseChannels<TGesture, THeadTurn, TExternal, TAnimation, TBodyMotion, THeartbeat> {
  gesture: TGesture | null;
  headTurnDebug: THeadTurn | null;
  externalMotionDrive: TExternal | null;
  evaluatedAnimation: TAnimation | null;
  bodyMotion: TBodyMotion | null;
  heartbeat: THeartbeat | null;
  heartbeatIntensity: number;
}

interface OcularBlinkShape {
  blinkLeft?: number;
  blinkRight?: number;
  eyeLOpen: number;
  eyeROpen: number;
}

export class RigParameterStore {
  private expression: ExpressionChannelState = {
    id: 'neutral',
    source: 'system',
    updatedAtMs: 0,
    holdUntilMs: 0,
  };
  /** Last expression id mirrored back to legacy refs/UI by the render loop. */
  lastMirroredExpression: AvatarExpression = 'neutral';
  private mouthSource: MouthSource = 'idle';
  /** Mouth/tongue evaluation pipeline (registry intents -> arbitration ->
   *  blend -> constraints -> smoothing -> clamp -> reused snapshot). */
  private readonly mouthEvaluator = new ParamEvaluator();
  private mouthSnapshot: ParamSnapshot | null = null;
  private readonly mouthIntents: ParamIntent[] = [];
  /** Continuous emotion system (VAD + mood + personality). Discrete
   *  expression intents above remain the priority gate; accepted intents
   *  also feed the engine, whose planner channels are submitted as
   *  registry intents — never direct render writes. */
  readonly emotion = new EmotionEngine();
  private readonly emotionPlanner = new EmotionPlanner();
  private readonly emotionEvaluator = new ParamEvaluator();
  private emotionSnapshot: ParamSnapshot | null = null;
  private lastEmotionOutput: EmotionOutput | null = null;
  private lastEmotionChannels: EmotionChannels | null = null;
  /** Mouth-corner micro-expressions (nasolabial plan): triggers + idle. */
  readonly micro = new MicroExpressionEngine();
  private lastMicro: MicroParams | null = null;
  private wasSpeaking = false;
  private pauseSinceMs = 0;
  /** Duplex behaviour: continuous additive offsets channel (plan §2).
   *  The intent interface previously accepted only discrete expression
   *  ids; behaviour offsets are summed over pose/ocular by the render
   *  loop after manual/animation channels, then clamped there. */
  readonly behavior = new BehaviorEngine();
  private behaviorOffsetsState: BehaviorOffsets = { ...ZERO_OFFSETS };
  private behaviorEvaluator = new ParamEvaluator();
  /** Layered head motion composer (head-motion plan); sole writer of
   *  the daily head pose. Debug/animation special poses add downstream. */
  readonly headMotion = new HeadMotionEngine();
  private headEvaluator = new ParamEvaluator();
  private headSnapshot: ParamSnapshot | null = null;

  get lastHeadSnapshot(): ParamSnapshot | null { return this.headSnapshot; }

  /** LLM semantic-gesture marker (peak-aligned); keyword fallback is
   *  inside the engine when no marker arrives. */
  scheduleHeadGesture(kind: HeadGestureKind, peakAtMs: number, intensity = 1): boolean {
    return this.headMotion.scheduleGesture(kind, peakAtMs, intensity, true);
  }

  updateHeadMotion(input: HeadMotionInput): HeadMotionOutput {
    this.headMotion.setConfig({
      intensity: getParamValue('head.motion.intensity')
        * Math.max(0.2, Math.min(1.8, getParamValue('emotion.personality.expressiveness'))),
      frequency: getParamValue('head.motion.frequency'),
      dailyYawDeg: getParamValue('head.limit.yawDaily'),
      dailyPitchDeg: getParamValue('head.limit.pitchDaily'),
      dailyRollDeg: getParamValue('head.limit.rollDaily'),
      eyeLagMs: getParamValue('head.lag.eyeMs'),
    });
    const out = this.headMotion.tick(input);
    this.headEvaluator.setLayers({ character: mergedTuningOverrides() });
    this.headSnapshot = this.headEvaluator.evaluate([
      { id: 'head.yaw', value: out.yaw, priority: 30, source: 'headMotion' },
      { id: 'head.pitch', value: out.pitch, priority: 30, source: 'headMotion' },
      { id: 'head.roll', value: out.roll, priority: 30, source: 'headMotion' },
    ], input.dtMs);
    return out;
  }
  private behaviorSnapshot: ParamSnapshot | null = null;
  private readonly ocularHeadEvaluator = new ParamEvaluator();
  private ocularHeadSnapshot: ParamSnapshot | null = null;
  private readonly ocularIntents: ParamIntent[] = [];

  setBehaviorOffsets(offsets: BehaviorOffsets): void {
    this.behaviorOffsetsState = offsets;
  }

  get behaviorOffsets(): BehaviorOffsets {
    return this.behaviorOffsetsState;
  }

  get lastBehaviorSnapshot(): ParamSnapshot | null {
    return this.behaviorSnapshot;
  }

  /**
   * Advance the duplex behaviour engine one frame. Config comes from
   * registry tuning params (panel single entry); state values are
   * submitted as registry runtime intents for the debug panel.
   * Export mode passes enabled=false -> offsets zero.
   */
  updateBehavior(input: BehaviorInput, enabled = true): { state: BehaviorState; offsets: BehaviorOffsets; yielded: boolean } {
    // Debug-panel play requests (single entry) consumed here.
    const req = takeBehaviorPlayRequest();
    if (req.cancel) this.behavior.cancelChoreography(input.nowMs);
    this.behavior.setConfig({
      enabled: enabled && getParamValue('behavior.enabled') >= 0.5,
      curiousEnabled: getParamValue('behavior.curious.enabled') >= 0.5,
      shyEnabled: getParamValue('behavior.shy.enabled') >= 0.5,
      intensity: getParamValue('behavior.intensity'),
      actions: {
        nod: getParamValue('behavior.nod') >= 0.5,
        browFlash: getParamValue('behavior.browFlash') >= 0.5,
        blink: true,
        gazeAvert: getParamValue('behavior.gazeAvert') >= 0.5,
        mouthPart: getParamValue('behavior.mouthPart') >= 0.5,
        curious: getParamValue('behavior.curious.enabled') >= 0.5,
        shy: getParamValue('behavior.shy.enabled') >= 0.5,
      },
    });
    if (req.play) this.behavior.play(req.play.id, input.nowMs, req.play.opts);
    const { state, offsets, events } = this.behavior.tick(input);
    this.setBehaviorOffsets(offsets);
    const intents: ParamIntent[] = [
      { id: 'behavior.speaking', value: state.speaking, priority: 30, source: 'behavior' },
      { id: 'behavior.listening', value: state.listening, priority: 30, source: 'behavior' },
      { id: 'behavior.onsetProb', value: state.onsetProb, priority: 30, source: 'behavior' },
      { id: 'behavior.yielding', value: state.yielding, priority: 30, source: 'behavior' },
      { id: 'behavior.engagement', value: state.engagement, priority: 30, source: 'behavior' },
      { id: 'behavior.leanIn', value: offsets.leanIn, priority: 30, source: 'behavior' },
      { id: 'behavior.blush', value: offsets.blush, priority: 30, source: 'behavior' },
      { id: 'behavior.cornerPull', value: offsets.cornerPull, priority: 30, source: 'behavior' },
      { id: 'behavior.lipPressSoft', value: offsets.lipPressSoft, priority: 30, source: 'behavior' },
      { id: 'behavior.eyeSmile', value: offsets.eyeSmile, priority: 30, source: 'behavior' },
      { id: 'behavior.shoulderLift', value: offsets.shoulderLift, priority: 30, source: 'behavior' },
    ];
    this.behaviorEvaluator.setLayers({ character: mergedTuningOverrides() });
    this.behaviorSnapshot = this.behaviorEvaluator.evaluate(intents, input.dt * 1000);
    return { state, offsets, yielded: events.some((e) => e.type === 'yield') };
  }

  /** behavior.play('curious'|'shy') passthrough (plan §6). */
  playBehavior(id: ChoreographyId, nowMs: number, opts: PlayOptions = {}) {
    return this.behavior.play(id, nowMs, opts);
  }
  triggerBehavior(kind: ChoreographyTrigger, nowMs: number, intensity = 0.6) {
    return this.behavior.triggerChoreography(kind, nowMs, intensity);
  }
  setBehaviorContext(ctx: ChoreographyContext): void {
    this.behavior.setChoreographyContext(ctx);
  }

  get microParams(): MicroParams | null { return this.lastMicro; }
  triggerMicro(kind: MicroTriggerKind, nowMs: number, intensity = 0.6): void {
    this.micro.trigger(kind, nowMs, intensity);
  }

  get emotionOutput(): EmotionOutput | null {
    return this.lastEmotionOutput;
  }

  get emotionChannels(): EmotionChannels | null {
    return this.lastEmotionChannels;
  }

  get lastEmotionSnapshot(): ParamSnapshot | null {
    return this.emotionSnapshot;
  }

  /** Last evaluated ocular/head snapshot (renderer/debug read-only). */
  get lastOcularSnapshot(): ParamSnapshot | null {
    return this.ocularHeadSnapshot;
  }

  /** Last evaluated mouth/tongue snapshot (renderer/debug read-only). */
  get lastMouthSnapshot(): ParamSnapshot | null {
    return this.mouthSnapshot;
  }

  /**
   * Synchronize ocular openness, gaze, and head pose (deg) through the
   * parameter registry evaluator so pose-budget constraints and limits apply
   * uniformly across callers without mutating snapshots.
   */
  syncOcularAndHeadParams(
    input: {
      eyeLOpen: number;
      eyeROpen: number;
      gazeX: number;
      gazeY: number;
      headYawDeg: number;
      headPitchDeg: number;
      headRollDeg: number;
    },
    dtMs = 16.667,
  ): {
    eyeLOpen: number;
    eyeROpen: number;
    gazeX: number;
    gazeY: number;
    headYawDeg: number;
    headPitchDeg: number;
    headRollDeg: number;
  } {
    this.ocularIntents.length = 0;
    this.ocularIntents.push(
      { id: 'eyes.open.left', value: input.eyeLOpen, priority: 25, source: 'ocular' },
      { id: 'eyes.open.right', value: input.eyeROpen, priority: 25, source: 'ocular' },
      { id: 'eyes.gaze.x', value: input.gazeX, priority: 25, source: 'ocular' },
      { id: 'eyes.gaze.y', value: input.gazeY, priority: 25, source: 'ocular' },
      { id: 'head.yaw', value: input.headYawDeg, priority: 25, source: 'pose' },
      { id: 'head.pitch', value: input.headPitchDeg, priority: 25, source: 'pose' },
      { id: 'head.roll', value: input.headRollDeg, priority: 25, source: 'pose' },
    );
    this.ocularHeadEvaluator.setLayers({ character: mergedTuningOverrides() });
    const snap = this.ocularHeadEvaluator.evaluate(this.ocularIntents, dtMs);
    this.ocularHeadSnapshot = snap;
    const v = snap.values;
    return {
      eyeLOpen: v['eyes.open.left'],
      eyeROpen: v['eyes.open.right'],
      gazeX: v['eyes.gaze.x'],
      gazeY: v['eyes.gaze.y'],
      headYawDeg: v['head.yaw'],
      headPitchDeg: v['head.pitch'],
      headRollDeg: v['head.roll'],
    };
  }

  get expressionState(): Readonly<ExpressionChannelState> {
    return this.expression;
  }

  get currentMouthSource(): MouthSource {
    return this.mouthSource;
  }

  /**
   * Submit an expression intent. Returns true when accepted.
   * A lower-priority intent is rejected while a higher-priority intent's
   * hold window is active; same-source intents always refresh their slot.
   * A neutral intent from a non-explicit source never overrides a held
   * non-neutral expression (silence must not erase an AI/manual emotion).
   */
  setExpressionIntent(intent: ExpressionIntent): boolean {
    const cur = this.expression;
    const priority = EXPRESSION_PRIORITY[intent.source];
    const curPriority = EXPRESSION_PRIORITY[cur.source];
    const holdActive = intent.nowMs < cur.holdUntilMs;
    if (holdActive && priority < curPriority) return false;
    if (
      intent.id === 'neutral' &&
      cur.id !== 'neutral' &&
      holdActive &&
      priority <= curPriority &&
      intent.source !== 'manual' &&
      intent.source !== 'explicit'
    ) {
      return false;
    }
    const holdMs = intent.holdMs ?? EXPRESSION_HOLD_MS[intent.source];
    this.expression = {
      id: intent.id,
      source: intent.source,
      updatedAtMs: intent.nowMs,
      holdUntilMs: holdMs === Number.POSITIVE_INFINITY ? Number.POSITIVE_INFINITY : intent.nowMs + holdMs,
    };
    // Feed the continuous engine. Manual locks it; schedule re-asserts
    // every frame (cheap retarget, same target). Acoustic is prosody-like:
    // weak confidence so it tints rather than stomps.
    if (intent.source === 'manual') {
      this.manualIntensity = intent.intensity ?? 0.6;
      // Immediate instruction clears pending word-timed cues (plan §4).
      liveTurnClock.clearPendingCues();
    }
    const sourceMap: Record<ExpressionSource, EmotionSource> = {
      manual: 'manual', explicit: 'explicit', schedule: 'schedule',
      'text-classify': 'text', acoustic: 'text', system: 'context',
    };
    // Micro-expression triggers (plan §3): compliment-like labels smile,
    // thinking draws a corner in. Schedule re-asserts every frame, skip it.
    if (intent.source !== 'schedule') {
      if (['happy', 'joy', 'trust', 'shy', 'love'].includes(intent.id)) {
        this.micro.trigger('compliment', intent.nowMs, intent.intensity ?? 0.6);
      } else if (['thoughtful', 'thinking', 'curious'].includes(intent.id)) {
        this.micro.trigger('thinking', intent.nowMs, intent.intensity ?? 0.6);
      }
      // Curious/shy choreography rides the emotion label (plan §2/§3
      // triggers); acoustic inference is too frequent, schedule re-asserts.
      if (intent.source !== 'acoustic') {
        if (intent.id === 'curious') {
          this.behavior.play('curious', intent.nowMs, { intensity: intent.intensity ?? 0.6 });
        } else if (intent.id === 'shy') {
          this.behavior.play('shy', intent.nowMs, { intensity: intent.intensity ?? 0.6 });
        }
      }
    }
    this.emotion.submit(appraiseLabel(
      intent.id,
      intent.intensity ?? 0.6,
      sourceMap[intent.source],
      intent.nowMs,
      intent.confidence ?? (intent.source === 'acoustic' ? 0.4 : 0.85),
    ));
    return true;
  }

  /** Structured LLM emotion marker (tool call / JSON) — plan §2. */
  submitEmotionMarker(marker: EmotionMarker, nowMs: number): void {
    if (this.expression.source === 'manual' && nowMs < this.expression.holdUntilMs) return;
    this.emotion.submit(appraiseMarker(marker, 'llm', nowMs));
  }

  private manualIntensity = 0.6;

  /** Manual intensity slider moved: re-assert the locked manual emotion. */
  syncManualIntensity(intensity: number, nowMs: number): void {
    if (this.expression.source !== 'manual') return;
    if (Math.abs(intensity - this.manualIntensity) < 0.02) return;
    this.manualIntensity = intensity;
    this.emotion.submit(appraiseLabel(this.expression.id, intensity, 'manual', nowMs, 1));
  }

  /** Voice prosody -> arousal tint. Never overrides label sources. */
  submitProsody(input: { energy01: number; pitchNorm?: number; rateRatio?: number }, nowMs: number): void {
    this.emotion.submit(appraiseProsody({ ...input, nowMs }));
  }

  /** Appraised response to the user's apparent state (not mirroring). */
  submitUserState(userLabel: AvatarExpression, intensity: number, nowMs: number): void {
    this.emotion.submit(appraiseUserState(userLabel, intensity, nowMs));
  }

  /**
   * Advance the emotion system one frame and evaluate its channels through
   * the registry pipeline. Personality comes from tuning params (panel).
   * Returns planner channels for ocular/head/mouth-corner consumers.
   */
  updateEmotion(
    nowMs: number,
    dtMs: number,
    opts: { speaking?: boolean; press?: number; roundness?: number } = {},
  ): { output: EmotionOutput; channels: EmotionChannels; micro: MicroParams } {
    this.emotion.setPersonality({
      baseline: {
        v: getParamValue('emotion.personality.baselineV'),
        a: getParamValue('emotion.personality.baselineA'),
        d: getParamValue('emotion.personality.baselineD'),
      },
      sensitivity: getParamValue('emotion.personality.sensitivity'),
      expressiveness: getParamValue('emotion.personality.expressiveness'),
      recovery: getParamValue('emotion.personality.recovery'),
    });
    const output = this.emotion.update(nowMs, dtMs);
    const channels = this.emotionPlanner.plan(
      output, nowMs, dtMs, Boolean(opts.speaking), opts.press ?? 0,
    );
    // Sentence-end / pause triggers from speech transitions (plan §3).
    const speakingNow = Boolean(opts.speaking);
    if (this.wasSpeaking && !speakingNow) {
      this.micro.trigger('sentence-end', nowMs, 0.55);
      this.pauseSinceMs = nowMs;
    } else if (!speakingNow && this.pauseSinceMs > 0 && nowMs - this.pauseSinceMs > 900) {
      this.micro.trigger('pause', nowMs, 0.4);
      this.pauseSinceMs = 0;
    }
    if (speakingNow) this.pauseSinceMs = 0;
    this.wasSpeaking = speakingNow;
    this.micro.setManual(getMicroDebugOverride());
    const micro = this.micro.update(nowMs, {
      speaking: speakingNow,
      press: opts.press ?? 0,
      roundness: opts.roundness ?? 0,
      valence: output.vad.v,
      intensity: output.intensity * getParamValue('mouth.micro.intensity'),
      idleEnabled: getParamValue('mouth.micro.idleEnabled') >= 0.5,
    });
    this.lastMicro = micro;
    const intents: ParamIntent[] = [
      { id: 'emotion.v', value: output.vad.v, priority: 30, source: 'emotion' },
      { id: 'emotion.a', value: output.vad.a, priority: 30, source: 'emotion' },
      { id: 'emotion.d', value: output.vad.d, priority: 30, source: 'emotion' },
      { id: 'emotion.mood.v', value: output.mood.v, priority: 30, source: 'emotion' },
      { id: 'emotion.mood.a', value: output.mood.a, priority: 30, source: 'emotion' },
      { id: 'expression.intensity', value: output.intensity, priority: 30, source: 'emotion' },
      { id: 'mouth.corner', value: channels.mouthCorner, priority: 30, source: 'emotion' },
      { id: 'brows.raise', value: channels.browRaise, priority: 30, source: 'emotion' },
      { id: 'breath.rateMul', value: channels.breathRateMul, priority: 30, source: 'emotion' },
      { id: 'blink.rateMul', value: channels.blinkRateMul, priority: 30, source: 'emotion' },
      { id: 'mouth.cornerPull.left', value: micro.cornerPullL, priority: 30, source: 'emotion' },
      { id: 'mouth.cornerPull.right', value: micro.cornerPullR, priority: 30, source: 'emotion' },
      { id: 'mouth.cornerDown.left', value: micro.cornerDownL, priority: 30, source: 'emotion' },
      { id: 'mouth.cornerDown.right', value: micro.cornerDownR, priority: 30, source: 'emotion' },
      { id: 'mouth.dimple.left', value: micro.dimpleL, priority: 30, source: 'emotion' },
      { id: 'mouth.dimple.right', value: micro.dimpleR, priority: 30, source: 'emotion' },
      { id: 'mouth.cheekRaise.left', value: micro.cheekRaiseL, priority: 30, source: 'emotion' },
      { id: 'mouth.cheekRaise.right', value: micro.cheekRaiseR, priority: 30, source: 'emotion' },
      { id: 'mouth.nasolabial.left', value: micro.nasolabialL, priority: 30, source: 'emotion' },
      { id: 'mouth.nasolabial.right', value: micro.nasolabialR, priority: 30, source: 'emotion' },
      { id: 'eyes.smile', value: micro.eyeSmile, priority: 30, source: 'emotion' },
      { id: 'head.roll', value: channels.headRollDeg, priority: 20, source: 'emotion' },
      { id: 'head.pitch', value: channels.headPitchDeg, priority: 20, source: 'emotion' },
    ];
    this.emotionEvaluator.setLayers({ character: mergedTuningOverrides() });
    this.emotionSnapshot = this.emotionEvaluator.evaluate(intents, dtMs);
    this.lastEmotionOutput = output;
    this.lastEmotionChannels = channels;
    return { output, channels, micro };
  }

  /**
   * Expire a timed explicit/text intent back to neutral (auto-return).
   * Manual and continuous producers never expire here. Returns true when
   * the channel changed. Only the expression channel is touched.
   */
  expireExpression(nowMs: number): boolean {
    const cur = this.expression;
    if (cur.id === 'neutral') return false;
    if (cur.source === 'manual' || cur.source === 'schedule' || cur.source === 'acoustic') return false;
    if (nowMs < cur.holdUntilMs) return false;
    this.expression = { id: 'neutral', source: 'system', updatedAtMs: nowMs, holdUntilMs: 0 };
    return true;
  }

  /** Release a manual/profile hold (e.g. user re-enables auto-expression). */
  releaseExpression(nowMs: number): void {
    this.expression = { id: 'neutral', source: 'system', updatedAtMs: nowMs, holdUntilMs: 0 };
    this.emotion.releaseManual(nowMs);
  }

  /**
   * Adapter for legacy producers that write avatarExpressionRef directly
   * (UI presets, chat, TTS, profile load, emotion panels). The render loop
   * calls this when the ref differs from the last mirrored composed value,
   * turning the direct write into a typed intent: manual when
   * auto-expression is off (holds until changed), explicit when on
   * (holds 3s, then auto producers resume).
   */
  adoptExternalExpression(
    id: AvatarExpression, autoExpression: boolean, nowMs: number, intensity?: number,
  ): boolean {
    if (id === this.lastMirroredExpression) return false;
    return this.setExpressionIntent({
      id,
      source: autoExpression ? 'explicit' : 'manual',
      nowMs,
      intensity,
    });
  }

  /** Mouth channel arbitration: live speech > oral-debug preview > rest. */
  selectMouthSource(input: { isLive: boolean; oralDebugActive: boolean }): MouthSource {
    this.mouthSource = input.isLive ? 'speech' : input.oralDebugActive ? 'oral-debug' : 'idle';
    return this.mouthSource;
  }

  /**
   * Compose mouth params for the selected source. Idle always yields the
   * rest pose; speech/oral-debug params pass through untouched. This never
   * reads or writes the expression channel.
   */
  composeMouth(source: MouthSource, params: MouthParams, dtMs = 16.667): MouthParams {
    this.mouthSource = source;
    const p = source === 'idle' ? REST_MOUTH : params;
    const priority = source === 'speech' ? 40 : source === 'oral-debug' ? 30 : 10;
    const t = p.tongue;
    const submit = (id: string, value: number) => {
      this.mouthIntents.push({ id, value, priority, source });
    };
    this.mouthIntents.length = 0;
    submit('mouth.jaw.open', p.openness);
    submit('mouth.teethGap', p.teethGap);
    submit('mouth.spread', p.spread);
    submit('mouth.round', p.roundness);
    submit('mouth.press', p.lipPress);
    submit('mouth.labiodental', p.labiodental);
    submit('tongue.tip.up', t.tipUp);
    submit('tongue.tip.front', t.tipFront);
    submit('tongue.blade.up', t.bladeUp);
    submit('tongue.body.up', t.bodyUp);
    submit('tongue.body.front', t.bodyFront);
    submit('tongue.curl', t.curl);
    submit('tongue.groove', t.groove);
    submit('tongue.lateral', t.lateral);
    submit('tongue.lift', p.tongueLift);
    submit('tongue.protrusion', p.tongueProtrusion);
    submit('tongue.back', p.tongueBack);
    submit('tongue.blade.legacy', p.tongueBlade);
    submit('tongue.curl.legacy', p.tongueCurl);
    // Tuning overrides (panel) form the character layer under runtime.
    this.mouthEvaluator.setLayers({ character: mergedTuningOverrides() });
    const snap = this.mouthEvaluator.evaluate(this.mouthIntents, dtMs);
    this.mouthSnapshot = snap;
    const v = snap.values;
    return {
      openness: v['mouth.jaw.open'],
      spread: v['mouth.spread'],
      roundness: v['mouth.round'],
      tongueLift: v['tongue.lift'],
      tongueCurl: v['tongue.curl.legacy'],
      tongueBlade: v['tongue.blade.legacy'],
      tongueProtrusion: v['tongue.protrusion'],
      teethGap: v['mouth.teethGap'],
      tongueBack: v['tongue.back'],
      tongue: {
        tipUp: v['tongue.tip.up'],
        tipFront: v['tongue.tip.front'],
        bladeUp: v['tongue.blade.up'],
        bodyUp: v['tongue.body.up'],
        bodyFront: v['tongue.body.front'],
        curl: v['tongue.curl'],
        groove: v['tongue.groove'],
        lateral: v['tongue.lateral'],
      },
      lipPress: v['mouth.press'],
      labiodental: v['mouth.labiodental'],
    };
  }

  /**
   * Pose channel gating: anchor-edit freeze silences gesture/body/external/
   * animation/heartbeat together; head-turn debug is a manual additive
   * channel and is passed through (renderer sums it over sway).
   */
  composePose<TGesture, THeadTurn, TExternal, TAnimation, TBodyMotion, THeartbeat>(
    input: PoseChannels<TGesture, THeadTurn, TExternal, TAnimation, TBodyMotion, THeartbeat> & {
      freezeSway: boolean;
    },
  ): PoseChannels<TGesture, THeadTurn, TExternal, TAnimation, TBodyMotion, THeartbeat> {
    if (!input.freezeSway) {
      const { freezeSway: _freeze, ...channels } = input;
      return channels;
    }
    return {
      gesture: null,
      headTurnDebug: null,
      externalMotionDrive: null,
      evaluatedAnimation: null,
      bodyMotion: null,
      heartbeat: null,
      heartbeatIntensity: 0,
    };
  }

  /**
   * Blink composition: photo-blink replaces synthetic eyelid closure
   * (restoring eye openness) instead of stacking into a double blink;
   * the blink amount itself drives the closed-eye photo crossfade.
   * Expression eye state (squint/smile) is preserved either way.
   */
  composePhotoBlink<T extends OcularBlinkShape>(
    ocular: T | null,
    photoBlinkActive: boolean,
  ): { ocular: T | null; photoBlinkLeft: number; photoBlinkRight: number } {
    const photoBlinkLeft = ocular?.blinkLeft ?? 0;
    const photoBlinkRight = ocular?.blinkRight ?? 0;
    if (!photoBlinkActive || !ocular) {
      return { ocular, photoBlinkLeft, photoBlinkRight };
    }
    return {
      ocular: {
        ...ocular,
        blinkLeft: 0,
        blinkRight: 0,
        eyeLOpen: Math.min(1.35, ocular.eyeLOpen / Math.max(0.08, 1 - photoBlinkLeft)),
        eyeROpen: Math.min(1.35, ocular.eyeROpen / Math.max(0.08, 1 - photoBlinkRight)),
      },
      photoBlinkLeft,
      photoBlinkRight,
    };
  }
}

export const RIG_PARAMETER_MAP = [
  { channel: 'identity/calibration', owner: 'editor (anchors/landmarks/config)', blend: 'static per character; render loop reads only' },
  { channel: 'expression', owner: 'RigParameterStore intent slot', blend: 'priority manual>explicit>schedule>text>acoustic, timed holds' },
  { channel: 'speech viseme (mouth/tongue)', owner: 'phoneme timeline / mic / oral-debug', blend: 'speech>oral-debug>rest; expression mouth via renderer speechBlend' },
  { channel: 'eyes/blink/gaze', owner: 'ocular system', blend: 'blink multiplies openness; photo-blink replaces synthetic closure' },
  { channel: 'brows', owner: 'ocular system (final writer)', blend: 'expression base + manual slider + gesture browLift + prosody, clamped sum' },
  { channel: 'head pose', owner: 'gesture/ocular sway + head-turn debug', blend: 'debug additive over sway; freeze gates motion channels' },
  { channel: 'gesture/body', owner: 'gesture engine / rig animation / external drive', blend: 'manual intent selects, schedule drives; never writes face channels' },
] as const;
