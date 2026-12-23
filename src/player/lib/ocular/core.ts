// Split from ocularExpression.ts (behaviour-preserving modularization): core responsibility.
import { ComputeOcularInput, OcularFrameState } from './types';
import { EMOTION_EYE_PROFILES, EMOTION_HEAD_PROFILES, activeEmotionOcularMap } from './emotion';
import { _blinkScratch, _microSaccadeScratch, computeMicroSaccadeInto, computeNaturalBlinkInto, evalBlinkEnvelope, sampleWanderEpisode } from './blink';
import { AvatarExpression } from '../../../core/types';
import { DEFAULT_EYE_MOTION_CONFIG } from '../../../core/anchorStorage';

export function approach(cur: number, tgt: number, k: number, dt: number): number {
  const step = 1 - Math.exp(-Math.max(0, k) * Math.max(0, dt));
  return cur + (tgt - cur) * step;
}

export function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

export function hash01(seed: number): number {
  return Math.abs(Math.sin(seed * 12.9898 + 4.1414) * 43758.5453) % 1;
}

export function normalizeScalarValue(rawVal: unknown, min: number, max: number): number | undefined {
  let num: number | undefined;
  if (typeof rawVal === 'number' && Number.isFinite(rawVal)) {
    num = rawVal;
  } else if (typeof rawVal === 'string') {
    const trimmed = rawVal.trim();
    if (!trimmed) return undefined;
    const isPct = trimmed.endsWith('%');
    const parsed = Number(isPct ? trimmed.slice(0, -1).trim() : trimmed);
    if (Number.isFinite(parsed)) {
      num = isPct ? parsed / 100 : parsed;
    }
  }
  if (num === undefined) return undefined;
  // Support 0..100 or -100..100 numbers transparently if outside normalized range
  if (Math.abs(num) > 1.5 && Math.abs(num) <= 100) {
    num = num / 100;
  }
  return Math.round(clamp(num, min, max) * 100) / 100;
}

export function createEmptyOcularFrameState(): OcularFrameState {
  return {
    eyeState: 'eye-open',
    eyeBallX: 0,
    eyeBallY: 0,
    gazeXNorm: 0,
    gazeYNorm: 0,
    highlightX: 0,
    highlightY: 0,
    saccadeX: 0,
    saccadeY: 0,
    eyeLOpen: 1,
    eyeROpen: 1,
    eyeLSmile: 0,
    eyeRSmile: 0,
    browLY: 0,
    browRY: 0,
    blinkLeft: 0,
    blinkRight: 0,
    upperLidOpen: 0,
    upperLidOpenLeft: 0,
    upperLidOpenRight: 0,
    lowerLidRaise: 0,
    lowerLidRaiseLeft: 0,
    lowerLidRaiseRight: 0,
    outerSquint: 0,
    innerBrowLeft: 0,
    innerBrowRight: 0,
    browPeakLeft: 0,
    browPeakRight: 0,
    browTailLeft: 0,
    browTailRight: 0,
    browFurrow: 0,
    glabellaCrease: 0,
    procerusTension: 0,
    foreheadCrease: 0,
    beatActive: false,
    headOffsetX: 0,
    headOffsetY: 0,
    headTiltRad: 0,
    headYaw: 0,
    headPitch: 0,
    AngleX: 0,
    AngleY: 0,
    microSaccadeX: 0,
    microSaccadeY: 0,
    isMicroSaccade: false,
    pupilScale: 1,
    irisScale: 1,
    squint: 0,
    emotionClosure: 0,
    browLidCoupling: 1.0,
    blinkCD: 3.8,
    mouseTargetPx: null,
    mouseMix: 0,
    catchlightBoost: 1,
    irisSparkle: 0.28,
    tearGlisten: 0.04,
    upperLidShadow: 0,
    _emotion: 'neutral',
    _isLive: false,
    _speaking: false,
    _pauseMs: 0,
    _emphasis: false,
    _speechRate: 1.0,
    _loudness01: 0,
  };
}

/**
 * Zero-allocation version of computeOcularTargets for the 60fps animation loop.
 */
export function computeOcularTargetsInto(
  {
    timeSec,
    expression,
    gesture,
    openness,
    spread = 0,
    roundness = 0,
    volumeDb = -60,
    peakHz = 0,
    f0Hz = 0,
    speechRate = 1.0,
    pauseMs = 0,
    speaking,
    emphasis,
    isLive,
    eyebrowRaise = 0,
    browLidCoupling = 1.0,
    browSensitivity = 1.0,
    speechProsodyMotion = false,
    emotionIntensity = 0.6,
    eyeMotionConfig,
  }: ComputeOcularInput,
  out: OcularFrameState
): OcularFrameState {
  const profile = EMOTION_EYE_PROFILES[expression] ?? EMOTION_EYE_PROFILES.neutral;
  const emoMap = activeEmotionOcularMap[expression] ?? activeEmotionOcularMap.neutral;
  const eyeMotionCfg = eyeMotionConfig ?? DEFAULT_EYE_MOTION_CONFIG;
  const isEyeMotionEnabled = eyeMotionCfg.enabled !== false;

  const effIntensity = clamp(emotionIntensity, 0.0, 1.0);
  const isNeutral = expression === 'neutral';
  const emoScale = isNeutral ? 1.0 : effIntensity;

  const loudness01 = clamp((volumeDb + 42) / 28, 0, 1);
  const effSpeaking = Boolean(speaking ?? (isLive && (openness > 0.042 || pauseMs < 260)));
  const vocalDrive = clamp(openness * 0.72 + loudness01 * 0.44, 0, 1.25);
  const posSpread = spread > 0 ? clamp(spread, 0, 1) : 0;
  const speechActiveMix = isLive ? clamp((vocalDrive - 0.08) * 1.4, 0, 1) : 0;
  // Prefer the real F0 contour (intonation) over spectral brightness; fall back
  // to the legacy ZCR heuristic for mic / browser-SpeechSynthesis sources.
  const voicedF0 = Number.isFinite(f0Hz) ? f0Hz : 0;
  const pitchNorm = isLive && voicedF0 > 80
    ? clamp((voicedF0 - 165) / 150, -0.55, 0.95)
    : isLive && peakHz > 180
      ? clamp((peakHz - 980) / 1350, -0.35, 0.72)
      : 0;

  const saccadeAmp = isEyeMotionEnabled ? clamp((emoMap.saccadeAmp ?? 1.0) * eyeMotionCfg.saccadeIntensity * eyeMotionCfg.gazeWanderRange, 0.0, 3.0) : 0;
  const driftScale = (isLive ? 1.0 : 0.5) * saccadeAmp;
  const freqMul = isEyeMotionEnabled ? clamp(eyeMotionCfg.saccadeFrequency, 0.25, 2.5) : 1.0;
  const driftX =
    driftScale > 0
      ? (Math.sin(timeSec * 0.75 * freqMul) * 0.012 + Math.sin(timeSec * 1.65 * freqMul) * 0.004) * driftScale
      : 0;
  const driftY =
    driftScale > 0
      ? (Math.cos(timeSec * 0.65 * freqMul) * 0.01 + Math.cos(timeSec * 1.45 * freqMul) * 0.003) * driftScale
      : 0;

  // Brief natural thinking micro-aversion during conversational pauses; lock gaze back toward listener on emphatic delivery
  let speechGazeX = 0;
  let speechGazeY = 0;
  if (isLive && driftScale > 0.05 && isEyeMotionEnabled) {
    if (!effSpeaking && pauseMs > 280 && pauseMs < 1550) {
      const pauseFade = Math.sin(clamp((pauseMs - 280) / 1270, 0, 1) * Math.PI);
      const glancePick = sampleWanderEpisode(timeSec * freqMul, 1.85, 0.38, 11.3, 3.7, 0.35);
      speechGazeX = glancePick * 0.085 * pauseFade * driftScale;
      speechGazeY = (0.042 + 0.032 * Math.sin(timeSec * 1.7 * freqMul)) * pauseFade * driftScale;
    } else if (effSpeaking) {
      const fixScale = (1 - Math.min(0.6, vocalDrive * 0.45)) * 0.014 * driftScale;
      speechGazeX = (Math.sin(timeSec * 2.9) * 0.65 + Math.cos(timeSec * 4.3) * 0.35) * fixScale;
      speechGazeY = Math.sin(timeSec * 2.4 + 0.7) * fixScale * 0.8;
    }
  }

  // Fixations with micro-saccades: organic jump-and-hold instead of a smooth sine.
  // Static-gaze stretches (long pauses) lengthen the hold and shrink the jump.
  let saccadeX = 0;
  let saccadeY = 0;
  if (isEyeMotionEnabled && driftScale > 0.05) {
    const staticGaze = !effSpeaking && pauseMs > 420;
    const micro = computeMicroSaccadeInto(
      timeSec,
      staticGaze,
      staticGaze ? Math.min(1.6, pauseMs / 1000) : 0.5,
      clamp(driftScale, 0.25, 1.8),
      _microSaccadeScratch
    );
    const saccadeWeight = effSpeaking ? 0.55 : 0.85;
    saccadeX = micro.x * saccadeWeight;
    saccadeY = micro.y * saccadeWeight;
  }

  // Emotion-driven dynamic eyeball movement choreography (zero-alloc scratch):
  // Adds realistic side-eye, eye-rolls, shy peek-aways, thinking holds, nervous darting,
  // curious peeking, downcast sadness, locked glare checks, and joyful buoyant contact.
  const emoGazeScale = isEyeMotionEnabled ? clamp(emoScale * Math.max(0.45, eyeMotionCfg.gazeWanderRange), 0, 1.8) : 0;
  let emoChoreoX = 0;
  let emoChoreoY = 0;
  let emoLidWave = 0;
  let emoSquintWave = 0;
  if (emoGazeScale > 0.01 && !isNeutral) {
    const tG = timeSec * freqMul;
    switch (expression) {
      case 'sarcastic': {
        // Periodic unimpressed side-eye & subtle upward eye-roll arc with hold
        const slot = tG % 4.6;
        if (slot < 1.8) {
          const u = Math.sin((slot / 1.8) * Math.PI);
          const env = u * u * (3 - 2 * u);
          emoChoreoX = 0.28 * env;
          emoChoreoY = 0.34 * env;
          emoLidWave = 0.10 * env;
          emoSquintWave = 0.12 * env;
        } else {
          emoChoreoX = Math.sin(tG * 0.9) * 0.06;
          emoChoreoY = -0.02;
        }
        break;
      }
      case 'bored': {
        // Heavy slow wander & occasional weary half eye-roll
        const rollEp = sampleWanderEpisode(tG, 2.8, 0.36, 7.3, 4.1, 0.32);
        emoChoreoX = rollEp * 0.26;
        const wearySlot = tG % 5.4;
        const wearyArc = wearySlot < 1.9 ? Math.sin((wearySlot / 1.9) * Math.PI) : 0;
        emoChoreoY = wearyArc * 0.32 - 0.10 * (1 - wearyArc);
        emoLidWave = 0.08 * Math.max(0, Math.sin(tG * 0.65)) + wearyArc * 0.06;
        break;
      }
      case 'fatigued': {
        // Slow drooping heavy gaze drifting slightly lower with gentle recovery waves
        const slowWave = 0.5 + 0.5 * Math.sin(tG * 0.72 + 0.6);
        emoChoreoX = sampleWanderEpisode(tG, 3.2, 0.45, 13.1, 2.7, 0.40) * 0.16;
        emoChoreoY = -0.14 * slowWave;
        emoLidWave = 0.14 * slowWave;
        break;
      }
      case 'shy': {
        // Timid downcast avert with quick shy peek back toward viewer
        const shyCycle = tG % 4.0;
        if (shyCycle < 2.2) {
          const env = Math.sin((shyCycle / 2.2) * Math.PI);
          emoChoreoX = -0.26 * env;
          emoChoreoY = -0.16 * env;
          emoLidWave = 0.08 * env;
        } else if (shyCycle < 3.1) {
          const env = Math.sin(((shyCycle - 2.2) / 0.9) * Math.PI);
          emoChoreoX = 0.20 * env;
          emoChoreoY = 0.14 * env;
          emoSquintWave = 0.10 * env;
        }
        break;
      }
      case 'ashamed': {
        // Deep downward-lateral avoidance with rare hesitant glance up
        const ashCycle = tG % 4.8;
        const peek = ashCycle > 3.5 && ashCycle < 4.35 ? Math.sin(((ashCycle - 3.5) / 0.85) * Math.PI) : 0;
        emoChoreoX = -0.18 * (1 - peek) + 0.14 * peek;
        emoChoreoY = -0.20 * (1 - peek) + 0.16 * peek;
        emoLidWave = 0.10 * (1 - peek);
        break;
      }
      case 'thoughtful': {
        // Deliberate upward-right / upward-left cognitive recall hold, then brief viewer check
        const thX = sampleWanderEpisode(tG, 2.6, 0.28, 17.9, 1.3, 0.22);
        emoChoreoX = thX * 0.30;
        emoChoreoY = thX > -0.15 ? 0.20 : 0.06;
        emoSquintWave = 0.08 * Math.max(0, Math.abs(thX) - 0.15);
        break;
      }
      case 'confused': {
        // Uncertain alternating lateral checks & slight tilt-coupled up/down scan
        const cfX = sampleWanderEpisode(tG, 1.35, 0.30, 23.1, 6.2, 0.18);
        const cfY = sampleWanderEpisode(tG, 1.75, 0.34, 9.7, 3.4, 0.25);
        emoChoreoX = cfX * 0.28;
        emoChoreoY = cfY * 0.16;
        emoSquintWave = 0.10 * (0.5 + 0.5 * Math.sin(tG * 1.4));
        break;
      }
      case 'anxious': {
        // Restless quick darting saccades left-right with uneasy scanning
        const d1 = sampleWanderEpisode(tG, 0.68, 0.20, 31.3, 1.7, 0.12);
        const d2 = sampleWanderEpisode(tG, 0.92, 0.22, 19.7, 8.1, 0.18);
        emoChoreoX = d1 * 0.36;
        emoChoreoY = d2 * 0.16;
        break;
      }
      case 'curious': {
        // Bright inquisitive diagonal peeking glances toward viewer & corners
        const crX = sampleWanderEpisode(tG, 1.55, 0.32, 15.1, 4.9, 0.24);
        const crY = sampleWanderEpisode(tG, 1.95, 0.34, 21.3, 2.2, 0.28);
        emoChoreoX = crX * 0.30;
        emoChoreoY = 0.08 + crY * 0.14;
        break;
      }
      case 'playful': {
        // Cheeky side-glances & playful winking-squint warmth
        const plCycle = tG % 3.4;
        const plX = Math.sin(tG * 1.85) * 0.22;
        emoChoreoX = plX + (plCycle > 1.8 && plCycle < 2.6 ? 0.16 : 0);
        emoChoreoY = 0.08 + Math.cos(tG * 1.3) * 0.10;
        emoSquintWave = 0.14 * (0.5 + 0.5 * Math.sin(tG * 2.1));
        emoLidWave = 0.05 * Math.max(0, Math.sin(tG * 1.9));
        break;
      }
      case 'happy':
      case 'joy':
      case 'amused': {
        // Warm buoyant eye contact with subtle joyful crinkle-squint pulses & lively small glances
        const smilePulse = 0.5 + 0.5 * Math.sin(tG * (expression === 'joy' ? 1.8 : 1.35) + 0.4);
        emoChoreoX = sampleWanderEpisode(tG, 2.2, 0.36, 11.7, 5.5, 0.45) * 0.14;
        emoChoreoY = 0.06 * smilePulse;
        emoSquintWave = (expression === 'joy' ? 0.18 : 0.12) * smilePulse;
        emoLidWave = (expression === 'joy' ? 0.09 : 0.05) * smilePulse;
        break;
      }
      case 'sad': {
        // Heavy slow downcast gaze with occasional wistful lift back toward viewer
        const sadCycle = tG % 5.2;
        const wistfulLift = sadCycle > 3.2 && sadCycle < 4.4 ? Math.sin(((sadCycle - 3.2) / 1.2) * Math.PI) : 0;
        emoChoreoX = Math.sin(tG * 0.45) * 0.10;
        emoChoreoY = -0.18 * (1 - wistfulLift) + 0.16 * wistfulLift;
        emoLidWave = 0.08 * (1 - wistfulLift);
        break;
      }
      case 'angry': {
        // Fierce locked stare with occasional sharp intimidating micro-tighten & check
        const agSlot = tG % 4.2;
        const sharpCheck = agSlot > 2.9 && agSlot < 3.45 ? Math.sin(((agSlot - 2.9) / 0.55) * Math.PI) : 0;
        emoChoreoX = sharpCheck * 0.22;
        emoChoreoY = -0.05;
        emoSquintWave = 0.12 * (0.5 + 0.5 * Math.sin(tG * 1.1));
        emoLidWave = 0.06 * (0.5 + 0.5 * Math.sin(tG * 0.9));
        break;
      }
      case 'suspicious':
      case 'skeptical': {
        // Narrowed side-eye sweep pausing on suspect then snapping back
        const spX = sampleWanderEpisode(tG, 2.0, 0.24, 27.3, 3.8, 0.20);
        emoChoreoX = spX * 0.34;
        emoChoreoY = Math.abs(spX) * -0.04;
        emoSquintWave = 0.14 * (0.4 + 0.6 * Math.abs(spX));
        emoLidWave = 0.07 * Math.abs(spX);
        break;
      }
      case 'surprise':
      case 'shocked': {
        // Wide startled fixation with tiny alert recoil saccade
        const recoil = Math.sin(tG * 5.2) * 0.03;
        emoChoreoX = recoil * (expression === 'shocked' ? 0.5 : 1.0);
        emoChoreoY = 0.04;
        break;
      }
      case 'excited':
      case 'energy': {
        // Lively bright bouncing glances staying mainly engaged with viewer
        const exX = sampleWanderEpisode(tG, 1.15, 0.32, 13.7, 9.1, 0.34);
        emoChoreoX = exX * 0.20;
        emoChoreoY = 0.05 + Math.sin(tG * 2.4) * 0.06;
        break;
      }
      case 'confident':
      case 'trust': {
        // Steady composed viewer gaze with slow subtle reassuring shifts
        emoChoreoX = Math.sin(tG * 0.62) * 0.08;
        emoChoreoY = Math.cos(tG * 0.55) * 0.04;
        emoLidWave = expression === 'confident' ? 0.04 * (0.5 + 0.5 * Math.sin(tG * 0.8)) : 0;
        break;
      }
    }
    emoChoreoX *= emoGazeScale * (effSpeaking ? 0.72 : 1.0);
    emoChoreoY *= emoGazeScale * (effSpeaking ? 0.75 : 1.0);
    emoLidWave *= emoScale;
    emoSquintWave *= emoScale;
  }

  // Eye contact lock: pull gaze toward center (0,0) during speech & emphasis if eyeContactLock > 0,
  // while preserving authentic gaze-aversion emotions (shy, sarcastic, thoughtful, bored, suspicious, etc.).
  const isGazeAversionMood =
    expression === 'shy' ||
    expression === 'ashamed' ||
    expression === 'sarcastic' ||
    expression === 'thoughtful' ||
    expression === 'bored' ||
    expression === 'suspicious' ||
    expression === 'skeptical' ||
    expression === 'sad' ||
    expression === 'playful' ||
    expression === 'curious' ||
    expression === 'anxious';
  const contactLockWeight = isEyeMotionEnabled ? clamp(eyeMotionCfg.eyeContactLock, 0, 1.5) : 1.0;
  const moodLockAtten = isGazeAversionMood ? 0.42 : 1.0;
  const rawEyeX = emoMap.pupilX * emoScale + emoChoreoX + driftX + speechGazeX + saccadeX;
  const rawEyeY = emoMap.pupilY * emoScale + emoChoreoY + driftY + speechGazeY + saccadeY;
  const lockFactor = effSpeaking || emphasis ? 0.32 * contactLockWeight * moodLockAtten : 0.08 * (contactLockWeight - 1);
  const eyeBallX = clamp(rawEyeX * (1 - Math.max(0, lockFactor)), -1, 1);
  const eyeBallY = clamp(rawEyeY * (1 - Math.max(0, lockFactor)), -1, 1);

  const rawDilation = clamp(emoMap.pupilDilation ?? 1.0, 0.6, 1.4);
  const rawProfilePupil = 1 + (profile.pupil - 1) * emoScale;
  const reactivityMul = isEyeMotionEnabled ? clamp(eyeMotionCfg.pupilReactivity, 0, 2.0) : 1.0;
  const hippus = isEyeMotionEnabled && isLive ? Math.sin(timeSec * 1.15) * 0.018 * reactivityMul : 0;
  const dilation = 1 + ((rawDilation - 1) + (vocalDrive * 0.06 + hippus)) * emoScale * reactivityMul;
  const pupilScale = clamp(rawProfilePupil * dilation, 0.55, 1.45);
  const baseEmoClosure = clamp(emoMap.eyelidClosure * emoScale, -0.35, 1);

  const blinkCadenceMul = isEyeMotionEnabled ? clamp(eyeMotionCfg.blinkRate, 0.2, 2.5) : 1.0;
  computeNaturalBlinkInto(
    timeSec,
    expression,
    (emoMap.blinkCadence ?? 1.0) * blinkCadenceMul,
    _blinkScratch,
    pauseMs,
    Boolean(emphasis),
    effSpeaking
  );

  // Duchenne orbicularis oculi coupling: genuine smiles & wide expressive vowels gently lift lower lid and add eye crinkle
  // without spiking eyelids/upper-cheeks on neutral narrow I/E speech phonemes
  const smileExprBoost =
    profile.lowerLidRaise >= 0.18 || profile.eyeSmile >= 0.35
      ? 1.0
      : 0.22 + 0.78 * clamp((openness - 0.32) / 0.22, 0, 1);
  const smileEyeDrive = clamp(
    posSpread * 0.65 * smileExprBoost + (openness > 0.48 ? (openness - 0.48) * 0.22 : 0),
    0,
    0.85
  );
  const puckerWiden =
    isLive && isNeutral && roundness > 0.45 && openness > 0.25
      ? Math.min(0.08, (roundness - 0.45) * 0.14)
      : 0;
  const upperLidOpen = profile.upperLidOpen * (isNeutral ? 1.0 : Math.max(0.25, emoScale));
  const lowerLidRaise = clamp(
    profile.lowerLidRaise * emoScale + smileEyeDrive * (isLive ? 0.22 : 0.16) + emoSquintWave * 0.45,
    0,
    0.72
  );
  const outerSquint = profile.outerSquint * emoScale;
  const baseSquint = clamp((emoMap.squint ?? (outerSquint * 0.6)) * emoScale + emoSquintWave, 0, 1.0);
  const effSensitivity = clamp(browSensitivity ?? 1.0, 0.2, 2.5);
  const emoBrow = (emoMap.browHeight ?? (emoMap.pupilY * 0.3)) * emoScale;

  // Continuous speech-prosody frontalis lift + gesture browLift + pitch intonation + emphasis flick
  // + pre-Bell's-roll gaze elevation & attentive breathing/listening micro-drift when enabled.
  const allowSpeechBrow = Boolean(speechProsodyMotion);
  const cadBrow = clamp(speechRate, 0.72, 1.45);
  const gestureBrow = isLive && gesture ? clamp(gesture.browLift, -0.75, 0.9) * 0.34 : 0;
  const prosodyBrowWave = isLive && allowSpeechBrow
    ? speechActiveMix *
      (0.055 * (0.5 + 0.5 * Math.sin(timeSec * 2.65 * cadBrow)) * vocalDrive +
        pitchNorm * 0.12 * vocalDrive)
    : 0;
  const speechBrowAccent = isLive && allowSpeechBrow && emphasis ? 0.17 : 0;
  // Physiological frontalis-to-gaze linkage (uses pre-blink eyeBallY so blinking never jiggles brows)
  const gazeBrowLift =
    isLive && (allowSpeechBrow || !isNeutral)
      ? eyeBallY > 0.04
        ? Math.min(0.14, (eyeBallY - 0.04) * 0.14)
        : eyeBallY < -0.04
          ? Math.max(-0.05, (eyeBallY + 0.04) * 0.06)
          : 0
      : 0;
  // Organic listening/breathing frontalis micro-drift during conversational pauses
  const idleMicroBrow =
    isLive && allowSpeechBrow
      ? (1 - speechActiveMix * 0.72) *
        (Math.sin(timeSec * 0.78) * 0.022 + Math.sin(timeSec * 1.37 + 1.1) * 0.011)
      : 0;
  const speechSquint =
    (isLive && openness > 0.52 ? (openness - 0.52) * 0.10 : 0) + smileEyeDrive * 0.18;
  const rawBrowHeight = clamp(
    emoBrow + eyebrowRaise + speechBrowAccent + prosodyBrowWave + gestureBrow + gazeBrowLift + idleMicroBrow,
    -1,
    1
  );
  const browHeight = clamp(rawBrowHeight * effSensitivity, -1.5, 1.5);
  const effCoupling = clamp(emoMap.browLidCoupling ?? browLidCoupling ?? 1.0, 0, 2.0);
  const rawCatchlight = clamp(emoMap.catchlight ?? 1.0, 0.4, 2.0);
  const catchlight = 1 + (rawCatchlight - 1) * emoScale;

  // Data-driven expressive brow curvature from emotion's browArch, browTilt, browPinch + speech cadence
  const emoArch = clamp(emoMap.browArch ?? 0.0, -1, 1) * effSensitivity * emoScale;
  const emoTilt = clamp(emoMap.browTilt ?? 0.0, -1, 1) * effSensitivity * emoScale;
  const emoPinch = clamp(emoMap.browPinch ?? 0.0, 0, 1) * effSensitivity * emoScale;

  const browFlickArch = isLive && allowSpeechBrow && emphasis ? 0.10 * effSensitivity : 0;
  const speechArchLift = isLive ? (prosodyBrowWave * 0.35 + Math.max(0, gestureBrow) * 0.25) * effSensitivity : 0;
  const smileBrowSoften = -smileEyeDrive * 0.035 * effSensitivity;
  let innerDelta = clamp(browHeight - emoTilt * 0.58 - emoArch * 0.12, -1.5, 1.5);
  let peakDelta = clamp(browHeight + emoArch * 0.54 + browFlickArch + speechArchLift, -1.5, 1.5);
  let tailDelta = clamp(browHeight * 0.88 + emoTilt * 0.46 - emoArch * 0.14 + smileBrowSoften, -1.5, 1.5);
  let asymLeft = 0;
  let asymRight = 0;

  if (expression === 'sarcastic' || expression === 'skeptical' || expression === 'confused') {
    asymLeft = -0.14 * effSensitivity * emoScale;
    asymRight = 0.24 * effSensitivity * emoScale;
  } else if (expression === 'curious') {
    asymLeft = -0.04 * effSensitivity * emoScale;
    asymRight = 0.16 * effSensitivity * emoScale;
  } else if (isLive && allowSpeechBrow) {
    // Ultra-subtle organic left-right brow micro-asymmetry during speech & attentive idle
    const asymEnv = 0.35 + 0.65 * speechActiveMix;
    const microAsym = Math.sin(timeSec * 0.92 + 0.4) * 0.032 * asymEnv * effSensitivity;
    asymLeft = -microAsym * 0.6;
    asymRight = microAsym;
  }

  // Corrugator effort micro-knit during concentrated low-pitch phrasing or gesture negation/thinking
  const speechEffortPinch =
    isLive && allowSpeechBrow && speechActiveMix > 0.2 && pitchNorm < 0.05 && !emphasis
      ? clamp((-pitchNorm + 0.12) * 0.18 * speechActiveMix * vocalDrive, 0, 0.12)
      : 0;
  const gesturePinch =
    isLive && gesture && (gesture.intent === 'negation' || gesture.intent === 'thinking')
      ? 0.14
      : 0;
  const furrowFromBrow = browHeight < 0 ? Math.min(1.2, -browHeight * 0.88) : 0;
  const browFurrow = clamp(
    Math.max(
      profile.outerSquint * 0.38 * effSensitivity * emoScale,
      emoPinch + speechEffortPinch + gesturePinch,
      furrowFromBrow
    ),
    0,
    1.25
  );
  // Biomechanical eyebrow-to-eyelid muscle coupling:
  // - Raising brows pulls the upper lid crease upward (widens eye aperture)
  // - Furrowing brows downward depresses the supraorbital hood & squints orbicularis oculi
  // - Clamped softly so expressive brow emotions (surprise, anger, fear, sadness) never crush
  //   or deform the ballistic kinematic headroom needed for natural blinking.
  const rawLidDelta =
    rawBrowHeight >= 0
      ? -rawBrowHeight * 0.22 * effCoupling
      : -rawBrowHeight * 0.28 * effCoupling;
  const lidDeltaFromBrow = clamp(rawLidDelta, -0.14, 0.18);
  const squintFromBrow = rawBrowHeight < 0 ? clamp((-rawBrowHeight) * 0.18 * effCoupling, 0, 0.25) : 0;

  // Distinguish angry/stern procerus downward nasal-root pull (emoTilt >= 0 & depressed inner brow)
  // from sad/anxious oblique medial frontalis lift (emoTilt < 0)
  const sternTiltFactor = emoTilt >= 0 ? clamp(emoTilt * 0.72 + 0.35, 0.35, 1.15) : clamp(0.28 + emoTilt * 0.28, 0.08, 0.32);
  const innerDropDrive = Math.max(0, -innerDelta);
  const procerusFromGlare = clamp(
    (baseSquint + squintFromBrow) * (emoTilt >= -0.05 ? 0.34 : 0.08) +
      (speechEffortPinch + gesturePinch) * 0.45,
    0,
    0.42
  );
  const procerusTension = clamp(
    Math.max(
      innerDropDrive * 0.74 + browFurrow * 0.42 * sternTiltFactor,
      emoPinch * 0.82 * sternTiltFactor + procerusFromGlare
    ),
    0,
    1.3
  );
  const glabellaCrease = clamp(
    Math.max(browFurrow * 0.92 + innerDropDrive * 0.36, procerusTension * 0.95),
    0,
    1.25
  );
  const effForeheadLift = Math.max(
    peakDelta + Math.max(asymLeft, asymRight) * 0.55,
    innerDelta * 0.85
  );
  const foreheadCrease = clamp(Math.max(0, effForeheadLift) * 0.92, 0, 1.25);

  const glareLowerLidTight = clamp(procerusTension * 0.095, 0, 0.14);
  const effLowerLidRaise = clamp(lowerLidRaise + glareLowerLidTight, 0, 0.78);
  const emotionClosure = clamp(baseEmoClosure + emoLidWave + lidDeltaFromBrow - puckerWiden, -0.26, 0.62);
  const effSquint = clamp(baseSquint + squintFromBrow + speechSquint, 0, 1.0);
  const upperLidShadow = clamp(
    Math.max(0, emotionClosure) * 0.42 + (browFurrow * 0.32 + procerusTension * 0.12) * Math.min(1.3, effCoupling),
    0,
    1
  );

  // Head Pose Dynamics:
  const headProf = EMOTION_HEAD_PROFILES[expression] ?? EMOTION_HEAD_PROFILES.neutral;

  let headPitch = 0;
  let headYaw = 0;
  let headTiltRad = 0;
  let gazeHeadLeadX = 0;
  let gazeHeadLeadY = 0;

  if (!isLive) {
    headPitch = clamp(headProf.basePitch * 0.45 * emoScale, -0.45, 0.45);
    headYaw = clamp(headProf.baseYaw * 0.45 * emoScale, -0.45, 0.45);
    headTiltRad = clamp(headProf.baseRoll * 0.45 * emoScale, -0.06, 0.06);
    gazeHeadLeadX = headYaw * 0.12;
    gazeHeadLeadY = headPitch * 0.10;
  } else {
    const rawIdleT =
      openness > 0.055 || speaking === true
        ? 0
        : clamp((pauseMs - 240) / 640, 0, 1);
    const idleMix = rawIdleT * rawIdleT * (3 - 2 * rawIdleT);
    const speakMix = 1 - idleMix;

    // 1) Idle random head wandering (coprime episode periods + micro-nod events + breathing)
    let idlePitch = 0;
    let idleYaw = 0;
    let idleRoll = 0;
    if (idleMix > 0.002) {
      const idlePace = expression === 'fatigued' || expression === 'sad' || expression === 'bored'
        ? 0.72
        : expression === 'excited' || expression === 'anxious' || expression === 'playful'
          ? 1.18
          : 1.0;
      const idleAmp = expression === 'fatigued' || expression === 'sad' ? 0.78 : 1.0;

      const randPitch = sampleWanderEpisode(timeSec * idlePace, 2.53, 0.44, 13.7, 2.1, 0.24);
      const randYaw = sampleWanderEpisode(timeSec * idlePace, 2.97, 0.42, 19.3, 5.7, 0.30);
      const randRoll = sampleWanderEpisode(timeSec * idlePace, 3.41, 0.46, 23.9, 8.3, 0.32);

      // Occasional subtle idle nod / curious chin lift (~every 4.2s)
      const microSlot = Math.floor(timeSec / 4.17);
      const microLocal = (timeSec - microSlot * 4.17) / 4.17;
      const microHash = hash01(microSlot * 31.7 + 1.9);
      let microNod = 0;
      if (microHash > 0.45 && microLocal < 0.16) {
        const u = microLocal / 0.16;
        const bell = Math.sin(u * Math.PI);
        microNod = (microHash > 0.74 ? 0.16 : -0.18) * bell * bell;
      }

      const breathNod = Math.sin(timeSec * 1.38 - 0.45) * 0.070;
      idlePitch = clamp(
        headProf.basePitch * 0.42 + randPitch * 0.56 * idleAmp + microNod + breathNod,
        -0.85,
        0.85
      );
      idleYaw = clamp(
        headProf.baseYaw * 0.42 + randYaw * 0.62 * idleAmp + Math.sin(timeSec * 0.43) * 0.06,
        -0.85,
        0.85
      );
      idleRoll = clamp(
        headProf.baseRoll * 0.42 + randRoll * 0.072 * idleAmp + Math.sin(timeSec * 0.61 + 0.8) * 0.009,
        -0.11,
        0.11
      );
    }

    // 2) Speaking emotion-driven head choreography (conversational phrase turns + emphasis nods + intonation lifts + expressive tilt)
    let speakPitch = 0;
    let speakYaw = 0;
    let speakRoll = 0;
    if (speakMix > 0.002) {
      const cad = headProf.cadence * clamp(speechRate, 0.72, 1.42);
      const isEmphatic = Boolean(emphasis || loudness01 > 0.56 || (peakHz ?? 0) > 1550);
      const driveEnvelope = 0.42 + 0.58 * Math.min(1, vocalDrive + 0.28);

      // Multi-phrase conversational yaw turns (coprime wander episodes + gentle anchor turns, avoiding metronomic pendulum oscillation)
      const macroTurnYaw = sampleWanderEpisode(timeSec, 3.05 / cad, 0.44, 11.9, 2.3, 0.24);
      const phraseYaw = sampleWanderEpisode(timeSec, 1.72 / cad, 0.50, 17.1, 4.3, 0.22);
      const microGlanceYaw = Math.sin(timeSec * 0.96 * cad + 0.5) * 0.28;
      const yawEffortBoost = Math.max(0.32, headProf.yawAmp);
      speakYaw =
        headProf.baseYaw +
        (macroTurnYaw * 0.54 + phraseYaw * 0.48 + microGlanceYaw) *
          (yawEffortBoost * 1.18) *
          driveEnvelope;
      if (isEmphatic) {
        // Subtle crisp conversational turn accent on stressed syllables
        speakYaw += Math.sin(timeSec * 2.15 + 1.2) * 0.14 * yawEffortBoost;
      }

      // Expressive pitch: affirmative syllable/clause nods (down) + vocal pitch lift (up on high pitch/emphasis)
      const phraseArchPitch = sampleWanderEpisode(timeSec, 2.18 / cad, 0.46, 23.3, 7.1, 0.24);
      const intonationPitch =
        (Math.sin(timeSec * 1.42 * cad) * 0.52 + Math.sin(timeSec * 2.64 * cad + 0.9) * 0.48) *
        Math.max(0.28, headProf.nodAmp) *
        0.78;
      const emphLift = isEmphatic
        ? (headProf.upwardOnEmphasis >= -0.15 ? 0.22 : headProf.upwardOnEmphasis * 0.28)
        : 0;
      const pitchChinFollow = pitchNorm * 0.20 * Math.max(0.3, vocalDrive);
      const beatCycle = Math.pow(Math.max(0, Math.sin(timeSec * 3.15 * cad)), 1.35);
      const beatNod =
        -Math.max(0.18, vocalDrive) *
        Math.max(0.28, headProf.nodAmp) *
        (0.34 + 1.02 * beatCycle) *
        (headProf.upwardOnEmphasis < -0.4 ? 1.12 : 0.76);
      speakPitch =
        headProf.basePitch +
        phraseArchPitch * 0.24 +
        intonationPitch +
        beatNod +
        emphLift +
        pitchChinFollow;

      // Empathetic & expressive head roll subtly contra-coupled to conversational yaw
      const phraseRoll = sampleWanderEpisode(timeSec, 2.75 / cad, 0.48, 29.1, 6.4, 0.28);
      const rollWave =
        (Math.sin(timeSec * 1.14 * cad + 0.4) * 0.56 +
          Math.sin(timeSec * 2.04 * cad + 1.7) * 0.24 +
          phraseRoll * 0.46) *
        Math.max(0.036, headProf.rollAmp * 1.18) *
        (0.50 + 0.50 * Math.min(1, vocalDrive + 0.25));
      const yawContraTilt = -speakYaw * 0.038;
      speakRoll = headProf.baseRoll + rollWave + yawContraTilt;

      if (gesture) {
        if (gesture.intent === 'negation') {
          speakYaw += Math.sin(timeSec * 6.4) * 0.34;
        } else if (gesture.intent === 'question') {
          speakPitch += 0.22;
          speakRoll += 0.048;
          speakYaw += 0.12;
        } else if (gesture.intent === 'gratitude') {
          speakPitch -= 0.32;
        } else if (gesture.intent === 'thinking') {
          speakPitch += 0.18;
          speakYaw += 0.24;
          speakRoll -= 0.036;
        } else if (gesture.intent === 'emphasis') {
          speakPitch -= 0.16 * Math.min(1, vocalDrive + 0.32);
        } else if (gesture.intent === 'greeting') {
          speakPitch += 0.14;
          speakRoll += 0.032;
        }
      }

      speakPitch = clamp(speakPitch, -1.12, 1.12);
      speakYaw = clamp(speakYaw, -0.95, 0.95);
      speakRoll = clamp(speakRoll, -0.18, 0.18);
    }

    const headIntensityScale = isNeutral ? Math.max(0.75, effIntensity * 1.05) : clamp(0.32 + effIntensity * 0.88, 0.32, 1.18);
    const curiosityMicroTilt =
      isNeutral && isLive && (peakHz ?? 0) > 1750 && openness > 0.14
        ? 0.036
        : 0;
    headPitch = clamp((idlePitch * idleMix + speakPitch * speakMix) * headIntensityScale, -1.15, 1.15);
    headYaw = clamp((idleYaw * idleMix + speakYaw * speakMix) * headIntensityScale, -0.95, 0.95);
    headTiltRad = clamp(
      (idleRoll * idleMix + speakRoll * speakMix) * headIntensityScale + curiosityMicroTilt,
      -0.20,
      0.20
    );

    // Subtle eye-gaze & head-motion coupling (idle glances lead slightly with head; speech keeps crisp viewer eye contact during head turns)
    gazeHeadLeadX = headYaw * (idleMix * 0.12 - speakMix * 0.08);
    gazeHeadLeadY = headPitch * (idleMix * 0.10 - speakMix * 0.06);
  }

  const vorMul = isEyeMotionEnabled ? clamp(eyeMotionCfg.vorStabilization, 0, 1.5) : 1.0;
  const vorX = -headYaw * 0.22 * vorMul;
  const vorY = -headPitch * 0.16 * vorMul;
  const blinkAvg = 0.5 * (_blinkScratch.left + _blinkScratch.right);
  // Subtle Bell's phenomenon: eyeball rolls gently upward during active eyelid closure
  const bellsRollUp = isLive ? clamp((blinkAvg - 0.22) / 0.78, 0, 1) * 0.16 : 0;
  const finalEyeBallX = clamp(eyeBallX + gazeHeadLeadX + vorX, -1, 1);
  const finalEyeBallY = clamp(eyeBallY + gazeHeadLeadY + vorY + bellsRollUp, -1, 1);

  out.eyeState =
    _blinkScratch.left > 0.6
      ? 'closed'
      : emotionClosure >= 0.35
        ? 'half-closed'
        : emotionClosure <= -0.15
          ? 'wide-eye'
          : 'eye-open';
  out.eyeBallX = finalEyeBallX;
  out.eyeBallY = finalEyeBallY;
  out.gazeXNorm = finalEyeBallX;
  out.gazeYNorm = -finalEyeBallY;
  out.highlightX = finalEyeBallX * 0.6;
  out.highlightY = finalEyeBallY * 0.6;
  out.saccadeX = 0;
  out.saccadeY = 0;
  out.eyeLOpen = clamp((1 - _blinkScratch.left) * (1 - emotionClosure * 0.72), 0, 1.35);
  out.eyeROpen = clamp((1 - _blinkScratch.right) * (1 - emotionClosure * 0.72), 0, 1.35);
  out.eyeLSmile = clamp(profile.eyeSmile * emoScale + effSquint * 0.35, 0, 1);
  out.eyeRSmile = clamp(profile.eyeSmile * emoScale + effSquint * 0.35, 0, 1);
  out.browLY = clamp(browHeight + asymLeft * 0.4, -1.5, 1.5);
  out.browRY = clamp(browHeight + asymRight * 0.4, -1.5, 1.5);
  out.blinkLeft = _blinkScratch.left;
  out.blinkRight = _blinkScratch.right;
  out.upperLidOpen = upperLidOpen;
  out.upperLidOpenLeft = upperLidOpen;
  out.upperLidOpenRight = upperLidOpen;
  const blinkLowerLift = isLive ? blinkAvg * 0.08 : 0;
  out.lowerLidRaise = clamp(effLowerLidRaise + blinkLowerLift, 0, 0.76);
  out.lowerLidRaiseLeft = out.lowerLidRaise;
  out.lowerLidRaiseRight = out.lowerLidRaise;
  out.outerSquint = outerSquint;
  out.innerBrowLeft = clamp(innerDelta + asymLeft * 0.5, -1.5, 1.5);
  out.innerBrowRight = clamp(innerDelta + asymRight * 0.5, -1.5, 1.5);
  out.browPeakLeft = clamp(peakDelta + asymLeft, -1.5, 1.5);
  out.browPeakRight = clamp(peakDelta + asymRight, -1.5, 1.5);
  out.browTailLeft = clamp(tailDelta + asymLeft * 0.5, -1.5, 1.5);
  out.browTailRight = clamp(tailDelta + asymRight * 0.5, -1.5, 1.5);
  out.browFurrow = browFurrow;
  out.glabellaCrease = glabellaCrease;
  out.procerusTension = procerusTension;
  out.foreheadCrease = foreheadCrease;
  out.beatActive = false;
  out.headOffsetX = 0;
  out.headOffsetY = 0;
  out.headTiltRad = headTiltRad;
  out.headYaw = headYaw;
  out.headPitch = headPitch;
  out.AngleX = headYaw * 12;
  out.AngleY = headPitch * 10;
  out.microSaccadeX = 0;
  out.microSaccadeY = 0;
  out.isMicroSaccade = false;
  out.pupilScale = pupilScale;
  out.irisScale = pupilScale;
  out.squint = effSquint;
  out.emotionClosure = emotionClosure;
  out.browLidCoupling = effCoupling;
  out.blinkCD = profile.blinkPeriodSec;
  out.mouseTargetPx = null;
  out.mouseMix = 0;
  const catchLiveliness = isEyeMotionEnabled ? clamp(eyeMotionCfg.catchlightLiveliness, 0, 2.0) : 1.0;
  const blinkCatchAtten = 1 - clamp((blinkAvg - 0.16) / 0.65, 0, 1) * 0.72;
  out.catchlightBoost = catchlight * catchLiveliness * blinkCatchAtten;
  out.irisSparkle = 0.28 * catchLiveliness;
  out.tearGlisten = 0.04 * catchLiveliness;
  out.upperLidShadow = clamp(upperLidShadow + blinkAvg * 0.28, 0, 1);
  out._emotion = expression;
  out._isLive = isLive;
  out._speaking = effSpeaking;
  out._pauseMs = pauseMs;
  out._emphasis = Boolean(emphasis);
  out._speechRate = speechRate;
  out._loudness01 = loudness01;
  return out;
}

/**
 * Ultra-fast mathematical ocular state calculation:
 * - 0 regex, 0 string allocations, 0 mouse tracking
 * - Smooth multi-sine physiological drift prevents static stare
 * - Emotion -> Pupil Offset + Eyelid Closure mapping lookup
 * - Natural emotion-calibrated blink envelope
 */
export function computeOcularTargets(input: ComputeOcularInput): OcularFrameState {
  return computeOcularTargetsInto(input, createEmptyOcularFrameState());
}

export function copyOcularStateInto(src: OcularFrameState, dst: OcularFrameState): void {
  dst.eyeState = src.eyeState;
  dst.eyeBallX = src.eyeBallX;
  dst.eyeBallY = src.eyeBallY;
  dst.gazeXNorm = src.gazeXNorm;
  dst.gazeYNorm = src.gazeYNorm;
  dst.highlightX = src.highlightX;
  dst.highlightY = src.highlightY;
  dst.saccadeX = src.saccadeX;
  dst.saccadeY = src.saccadeY;
  dst.eyeLOpen = src.eyeLOpen;
  dst.eyeROpen = src.eyeROpen;
  dst.eyeLSmile = src.eyeLSmile;
  dst.eyeRSmile = src.eyeRSmile;
  dst.browLY = src.browLY;
  dst.browRY = src.browRY;
  dst.gazeAversion = src.gazeAversion;
  dst.blinkLeft = src.blinkLeft;
  dst.blinkRight = src.blinkRight;
  dst.upperLidOpen = src.upperLidOpen;
  dst.upperLidOpenLeft = src.upperLidOpenLeft;
  dst.upperLidOpenRight = src.upperLidOpenRight;
  dst.lowerLidRaise = src.lowerLidRaise;
  dst.lowerLidRaiseLeft = src.lowerLidRaiseLeft;
  dst.lowerLidRaiseRight = src.lowerLidRaiseRight;
  dst.outerSquint = src.outerSquint;
  dst.innerBrowLeft = src.innerBrowLeft;
  dst.innerBrowRight = src.innerBrowRight;
  dst.browPeakLeft = src.browPeakLeft;
  dst.browPeakRight = src.browPeakRight;
  dst.browTailLeft = src.browTailLeft;
  dst.browTailRight = src.browTailRight;
  dst.browFurrow = src.browFurrow;
  dst.browTension = src.browTension;
  dst.glabellaCrease = src.glabellaCrease;
  dst.procerusTension = src.procerusTension;
  dst.foreheadCrease = src.foreheadCrease;
  dst.beatActive = src.beatActive;
  dst.headOffsetX = src.headOffsetX;
  dst.headOffsetY = src.headOffsetY;
  dst.headTiltRad = src.headTiltRad;
  dst.headYaw = src.headYaw;
  dst.headPitch = src.headPitch;
  dst.AngleX = src.AngleX;
  dst.AngleY = src.AngleY;
  dst.microSaccadeX = src.microSaccadeX;
  dst.microSaccadeY = src.microSaccadeY;
  dst.isMicroSaccade = src.isMicroSaccade;
  dst.pupilScale = src.pupilScale;
  dst.irisScale = src.irisScale;
  dst.squint = src.squint;
  dst.emotionClosure = src.emotionClosure;
  dst.browLidCoupling = src.browLidCoupling;
  dst.blinkCD = src.blinkCD;
  dst.mouseTargetPx = src.mouseTargetPx;
  dst.mouseMix = src.mouseMix;
  dst.catchlightBoost = src.catchlightBoost;
  dst.irisSparkle = src.irisSparkle;
  dst.tearGlisten = src.tearGlisten;
  dst.upperLidShadow = src.upperLidShadow;
  dst._emotion = src._emotion;
  dst._isLive = src._isLive;
  dst._speaking = src._speaking;
  dst._pauseMs = src._pauseMs;
  dst._emphasis = src._emphasis;
  dst._speechRate = src._speechRate;
  dst._loudness01 = src._loudness01;
}

/**
 * Zero-allocation exponential ocular interpolator for smooth emotion transitions.
 * Preserves crisp blinks while smoothly interpolating gaze, pupil offset, and eyelid closure.
 */
export class OcularSmoother {
  private readonly smoothed: OcularFrameState = createEmptyOcularFrameState();
  private initialized = false;
  private settling = false;
  private lastEmotion: AvatarExpression | null = null;
  private changeBlinkTimerSec = -1;
  private wasSpeaking = false;
  private pauseBlinkTimerSec = -1;
  private timeSinceLastBlinkSec = 3.0;

  reset(): void {
    this.initialized = false;
    this.settling = false;
    this.lastEmotion = null;
    this.changeBlinkTimerSec = -1;
    this.wasSpeaking = false;
    this.pauseBlinkTimerSec = -1;
    this.timeSinceLastBlinkSec = 3.0;
  }

  isSettling(): boolean {
    return this.settling;
  }

  getCurrentState(): OcularFrameState | null {
    return this.initialized ? this.smoothed : null;
  }

  update(
    target: OcularFrameState,
    dtFrames: number,
    _scriptedEyeHold = false,
    transitionMs = 320
  ): OcularFrameState {
    const s = this.smoothed;
    if (!this.initialized || transitionMs <= 5) {
      copyOcularStateInto(target, s);
      this.initialized = true;
      this.settling = false;
      this.lastEmotion = target._emotion ?? 'neutral';
      this.changeBlinkTimerSec = -1;
      this.wasSpeaking = Boolean(target._speaking);
      this.pauseBlinkTimerSec = -1;
      this.timeSinceLastBlinkSec = 3.0;
      return s;
    }

    const dtSec = clamp((dtFrames * 16.667) / 1000, 0.001, 0.1);
    const nextEmotion = target._emotion ?? 'neutral';
    const emotionChanged = this.lastEmotion !== null && nextEmotion !== this.lastEmotion && target._isLive;
    if (emotionChanged) {
      this.changeBlinkTimerSec = 0;
    }
    this.lastEmotion = nextEmotion;

    let changeBlink = 0;
    if (this.changeBlinkTimerSec >= 0) {
      const quickBlinkDur = 0.175;
      changeBlink = evalBlinkEnvelope(this.changeBlinkTimerSec, quickBlinkDur, 0.10);
      this.changeBlinkTimerSec += dtSec;
      if (this.changeBlinkTimerSec >= quickBlinkDur) {
        this.changeBlinkTimerSec = -1;
      }
    }

    // Utterance/phrase-pause reflex blink: natural blink shortly after speech stops when no blink occurred recently
    const nowSpeaking = Boolean(target._speaking);
    if (
      target._isLive &&
      this.wasSpeaking &&
      !nowSpeaking &&
      (target._loudness01 ?? 0) < 0.14 &&
      this.pauseBlinkTimerSec < 0 &&
      this.timeSinceLastBlinkSec >= 1.85 &&
      target.blinkLeft < 0.08
    ) {
      this.pauseBlinkTimerSec = 0;
    }
    this.wasSpeaking = nowSpeaking;

    let pauseBlink = 0;
    if (this.pauseBlinkTimerSec >= 0) {
      const pauseBlinkDur = 0.205;
      pauseBlink = evalBlinkEnvelope(this.pauseBlinkTimerSec, pauseBlinkDur, 0.11);
      this.pauseBlinkTimerSec += dtSec;
      if (this.pauseBlinkTimerSec >= pauseBlinkDur) {
        this.pauseBlinkTimerSec = -1;
      }
    }

    const k = 4.2 / Math.max(0.05, transitionMs / 1000);
    const step = 1 - Math.exp(-k * dtSec);
    // Keep mood/closure transitions smooth over transitionMs, while allowing live speech brow/squint/gaze muscles
    // to track syllables & prosody with natural 65-110ms biomechanical responsiveness when settled in an emotion
    const speechRateClamp = clamp(target._speechRate ?? 1.0, 0.72, 1.5);
    const speechMuscleK =
      target._isLive && this.changeBlinkTimerSec < 0
        ? Math.max(k, 13.5 + 3.2 * (speechRateClamp - 1.0))
        : k;
    const muscleStep = 1 - Math.exp(-speechMuscleK * dtSec);
    const gazeStep =
      target._isLive && this.changeBlinkTimerSec < 0
        ? 1 - Math.exp(-Math.max(k, 15.0) * dtSec)
        : step;

    s.eyeBallX = s.eyeBallX + (target.eyeBallX - s.eyeBallX) * gazeStep;
    s.eyeBallY = s.eyeBallY + (target.eyeBallY - s.eyeBallY) * gazeStep;
    s.gazeXNorm = s.eyeBallX;
    s.gazeYNorm = -s.eyeBallY;
    s.highlightX = s.eyeBallX * 0.6;
    s.highlightY = s.eyeBallY * 0.6;

    const curClosure = s.emotionClosure ?? 0;
    const tgtClosure = target.emotionClosure ?? 0;
    const nextClosure = curClosure + (tgtClosure - curClosure) * step;
    s.emotionClosure = nextClosure;

    s.upperLidOpen = s.upperLidOpen + (target.upperLidOpen - s.upperLidOpen) * step;
    s.upperLidOpenLeft = s.upperLidOpen;
    s.upperLidOpenRight = s.upperLidOpen;
    const cheekLidStep =
      target._isLive && this.changeBlinkTimerSec < 0
        ? Math.min(muscleStep, 1 - Math.exp(-Math.max(k, 7.2) * dtSec))
        : muscleStep;
    s.lowerLidRaise = s.lowerLidRaise + (target.lowerLidRaise - s.lowerLidRaise) * cheekLidStep;
    s.lowerLidRaiseLeft = s.lowerLidRaise;
    s.lowerLidRaiseRight = s.lowerLidRaise;
    s.outerSquint = s.outerSquint + (target.outerSquint - s.outerSquint) * cheekLidStep;
    s.squint = (s.squint ?? 0) + ((target.squint ?? 0) - (s.squint ?? 0)) * cheekLidStep;

    s.eyeLSmile = s.eyeLSmile + (target.eyeLSmile - s.eyeLSmile) * cheekLidStep;
    s.eyeRSmile = s.eyeRSmile + (target.eyeRSmile - s.eyeRSmile) * cheekLidStep;

    const curPupil = s.pupilScale ?? 1;
    const tgtPupil = target.pupilScale ?? 1;
    const nextPupil = curPupil + (tgtPupil - curPupil) * step;
    s.pupilScale = nextPupil;
    s.irisScale = nextPupil;

    s.browLY = s.browLY + (target.browLY - s.browLY) * muscleStep;
    s.browRY = s.browRY + (target.browRY - s.browRY) * muscleStep;
    s.innerBrowLeft = s.innerBrowLeft + (target.innerBrowLeft - s.innerBrowLeft) * muscleStep;
    s.innerBrowRight = s.innerBrowRight + (target.innerBrowRight - s.innerBrowRight) * muscleStep;
    s.browPeakLeft = s.browPeakLeft + (target.browPeakLeft - s.browPeakLeft) * muscleStep;
    s.browPeakRight = s.browPeakRight + (target.browPeakRight - s.browPeakRight) * muscleStep;
    s.browTailLeft = s.browTailLeft + (target.browTailLeft - s.browTailLeft) * muscleStep;
    s.browTailRight = s.browTailRight + (target.browTailRight - s.browTailRight) * muscleStep;
    s.browFurrow = s.browFurrow + (target.browFurrow - s.browFurrow) * muscleStep;
    s.glabellaCrease = s.glabellaCrease + (target.glabellaCrease - s.glabellaCrease) * muscleStep;
    const curProc = s.procerusTension ?? 0;
    const tgtProc = target.procerusTension ?? 0;
    s.procerusTension = curProc + (tgtProc - curProc) * muscleStep;
    s.foreheadCrease = s.foreheadCrease + (target.foreheadCrease - s.foreheadCrease) * muscleStep;
    const curCoupling = s.browLidCoupling ?? 1.0;
    const tgtCoupling = target.browLidCoupling ?? 1.0;
    s.browLidCoupling = curCoupling + (tgtCoupling - curCoupling) * step;

    // Keep fast blinks (including quick blink on emotion change and phrase-pause blinks) snappy and unlagged
    s.blinkLeft = Math.max(target.blinkLeft, changeBlink, pauseBlink);
    s.blinkRight = Math.max(target.blinkRight, changeBlink, pauseBlink);
    if (s.blinkLeft > 0.45 || s.blinkRight > 0.45) {
      this.timeSinceLastBlinkSec = 0;
    } else {
      this.timeSinceLastBlinkSec += dtSec;
    }
    s.eyeLOpen = clamp((1 - s.blinkLeft) * (1 - nextClosure * 0.72), 0, 1.35);
    s.eyeROpen = clamp((1 - s.blinkRight) * (1 - nextClosure * 0.72), 0, 1.35);
    s.eyeState =
      s.blinkLeft > 0.6
        ? 'closed'
        : nextClosure >= 0.35
          ? 'half-closed'
          : nextClosure <= -0.15
            ? 'wide-eye'
            : 'eye-open';

    const curCatch = s.catchlightBoost ?? 1.0;
    const tgtCatch = target.catchlightBoost ?? 1.0;
    s.catchlightBoost = curCatch + (tgtCatch - curCatch) * step;

    const curShadow = s.upperLidShadow ?? 0;
    const tgtShadow = target.upperLidShadow ?? 0;
    s.upperLidShadow = curShadow + (tgtShadow - curShadow) * step;

    // Smooth biomechanical neck dynamics for head pitch, yaw, and tilt
    const neckK = nowSpeaking ? 7.2 : 5.4;
    const neckStep = Math.min(Math.max(step * 1.15, muscleStep * 0.55), 1 - Math.exp(-neckK * dtSec));
    s.headPitch = s.headPitch + (target.headPitch - s.headPitch) * neckStep;
    s.headYaw = s.headYaw + (target.headYaw - s.headYaw) * neckStep;
    s.headTiltRad = s.headTiltRad + (target.headTiltRad - s.headTiltRad) * neckStep;
    s.headOffsetX = s.headOffsetX + (target.headOffsetX - s.headOffsetX) * neckStep;
    s.headOffsetY = s.headOffsetY + (target.headOffsetY - s.headOffsetY) * neckStep;
    s.AngleX = s.headYaw * 12;
    s.AngleY = s.headPitch * 10;

    s.irisSparkle = target.irisSparkle;
    s.tearGlisten = target.tearGlisten;
    s.blinkCD = target.blinkCD;
    s._emotion = target._emotion;
    s._isLive = target._isLive;
    s._speaking = target._speaking;
    s._pauseMs = target._pauseMs;
    s._emphasis = target._emphasis;
    s._speechRate = target._speechRate;
    s._loudness01 = target._loudness01;

    const settled =
      Math.abs(s.eyeBallX - target.eyeBallX) <= 0.002 &&
      Math.abs(s.eyeBallY - target.eyeBallY) <= 0.002 &&
      Math.abs(nextClosure - tgtClosure) <= 0.002 &&
      Math.abs((s.squint ?? 0) - (target.squint ?? 0)) <= 0.004 &&
      Math.abs(s.lowerLidRaise - target.lowerLidRaise) <= 0.004 &&
      Math.abs(s.outerSquint - target.outerSquint) <= 0.004 &&
      Math.abs(s.eyeLSmile - target.eyeLSmile) <= 0.004 &&
      Math.abs(nextPupil - tgtPupil) <= 0.004 &&
      Math.abs(s.browLY - target.browLY) <= 0.004 &&
      Math.abs(s.innerBrowLeft - target.innerBrowLeft) <= 0.004 &&
      Math.abs(s.browPeakLeft - target.browPeakLeft) <= 0.004 &&
      Math.abs(s.browFurrow - target.browFurrow) <= 0.004 &&
      Math.abs((s.catchlightBoost ?? 1.0) - tgtCatch) <= 0.005 &&
      Math.abs(s.headPitch - target.headPitch) <= 0.003 &&
      Math.abs(s.headYaw - target.headYaw) <= 0.003 &&
      Math.abs(s.headTiltRad - target.headTiltRad) <= 0.0008;

    if (settled) {
      s.eyeBallX = target.eyeBallX;
      s.eyeBallY = target.eyeBallY;
      s.gazeXNorm = target.eyeBallX;
      s.gazeYNorm = -target.eyeBallY;
      s.highlightX = target.eyeBallX * 0.6;
      s.highlightY = target.eyeBallY * 0.6;
      s.emotionClosure = tgtClosure;
      s.squint = target.squint;
      s.lowerLidRaise = target.lowerLidRaise;
      s.lowerLidRaiseLeft = target.lowerLidRaise;
      s.lowerLidRaiseRight = target.lowerLidRaise;
      s.outerSquint = target.outerSquint;
      s.eyeLSmile = target.eyeLSmile;
      s.eyeRSmile = target.eyeRSmile;
      s.pupilScale = tgtPupil;
      s.irisScale = tgtPupil;
      s.browLY = target.browLY;
      s.browRY = target.browRY;
      s.innerBrowLeft = target.innerBrowLeft;
      s.innerBrowRight = target.innerBrowRight;
      s.browPeakLeft = target.browPeakLeft;
      s.browPeakRight = target.browPeakRight;
      s.browTailLeft = target.browTailLeft;
      s.browTailRight = target.browTailRight;
      s.browFurrow = target.browFurrow;
      s.glabellaCrease = target.glabellaCrease;
      s.procerusTension = target.procerusTension ?? 0;
      s.foreheadCrease = target.foreheadCrease;
      s.browLidCoupling = tgtCoupling;
      s.catchlightBoost = tgtCatch;
      s.upperLidShadow = tgtShadow;
      s.headPitch = target.headPitch;
      s.headYaw = target.headYaw;
      s.headTiltRad = target.headTiltRad;
      s.headOffsetX = target.headOffsetX;
      s.headOffsetY = target.headOffsetY;
      s.AngleX = target.AngleX;
      s.AngleY = target.AngleY;
      this.settling = false;
    } else {
      this.settling = true;
    }
    return s;
  }
}
