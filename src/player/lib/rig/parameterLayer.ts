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
import { mergedTuningOverrides } from '../../../core/params/tuningStore';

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

  /** Last evaluated mouth/tongue snapshot (renderer/debug read-only). */
  get lastMouthSnapshot(): ParamSnapshot | null {
    return this.mouthSnapshot;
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
    return true;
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
  }

  /**
   * Adapter for legacy producers that write avatarExpressionRef directly
   * (UI presets, chat, TTS, profile load, emotion panels). The render loop
   * calls this when the ref differs from the last mirrored composed value,
   * turning the direct write into a typed intent: manual when
   * auto-expression is off (holds until changed), explicit when on
   * (holds 3s, then auto producers resume).
   */
  adoptExternalExpression(id: AvatarExpression, autoExpression: boolean, nowMs: number): boolean {
    if (id === this.lastMirroredExpression) return false;
    return this.setExpressionIntent({
      id,
      source: autoExpression ? 'explicit' : 'manual',
      nowMs,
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
