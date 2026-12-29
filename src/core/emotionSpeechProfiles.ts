import type { AvatarExpression } from './types.ts';

/**
 * Real-world prosody, speech rate, volume, pause rhythm, and voice delivery
 * modulation for each emotion. Applied subtly on top of the user's base voice
 * settings so speaking tone and pace naturally reflect emotional state.
 */
export interface EmotionSpeechProfile {
  rateMul: number;              // Speaking speed multiplier (e.g. 0.79 fatigued .. 1.19 anxious)
  pitchMul: number;             // Subtle pitch multiplier for local TTS (0.87 .. 1.18)
  volumeMul: number;            // Soft-to-full loudness multiplier (0.79 .. 1.0)
  pauseScale: number;           // Punctuation / breath pause scaling (0.78 .. 1.36)
  elevenStyleDelta: number;     // Subtle ElevenLabs style boost/soften (-0.08 .. +0.26)
  elevenStabilityDelta: number; // Slightly lower stability for vivid prosody (-0.18 .. +0.12)
  voiceCue: string;             // Natural-language tone & pacing cue for neural TTS
}

const s = (
  rateMul: number,
  pitchMul: number,
  volumeMul: number,
  pauseScale: number,
  elevenStyleDelta: number,
  elevenStabilityDelta: number,
  voiceCue: string
): EmotionSpeechProfile => ({
  rateMul,
  pitchMul,
  volumeMul,
  pauseScale,
  elevenStyleDelta,
  elevenStabilityDelta,
  voiceCue,
});

export const NEUTRAL_SPEECH_PROFILE: EmotionSpeechProfile = s(1, 1, 1, 1, 0, 0, '');

const SPEECH_PROFILES: Partial<Record<AvatarExpression, EmotionSpeechProfile>> = {
  neutral: NEUTRAL_SPEECH_PROFILE,
  joy: s(
    1.11,
    1.11,
    1.0,
    0.86,
    0.16,
    -0.1,
    'warm, joyful, bright smiling tone, slightly brisk lively pace, light buoyant intonation'
  ),
  happy: s(
    1.07,
    1.07,
    1.0,
    0.9,
    0.12,
    -0.06,
    'friendly, upbeat, cheerful tone, gently brisk conversational pace, soft bright lift'
  ),
  excited: s(
    1.18,
    1.15,
    1.0,
    0.78,
    0.24,
    -0.16,
    'excited, energetic, enthusiastic tone, noticeably faster animated pace, brisk short pauses, expressive pitch rises'
  ),
  energy: s(
    1.15,
    1.1,
    1.0,
    0.82,
    0.2,
    -0.12,
    'energetic, vibrant, motivated tone, crisp upbeat pace, clear punchy emphasis'
  ),
  playful: s(
    1.09,
    1.09,
    0.98,
    0.88,
    0.16,
    -0.1,
    'playful, teasing, lighthearted tone, nimble rhythmic pace, mischievous upward inflections'
  ),
  amused: s(
    1.04,
    1.06,
    0.97,
    0.94,
    0.1,
    -0.06,
    'amused, lightly smiling tone, relaxed buoyant pace, gentle warmth'
  ),
  surprise: s(
    1.08,
    1.16,
    1.0,
    0.96,
    0.2,
    -0.16,
    'surprised, bright startled tone, brief catch-breath beat then quick lively phrasing, clear upward pitch jump'
  ),
  shocked: s(
    1.04,
    1.18,
    1.0,
    1.12,
    0.26,
    -0.18,
    'shocked, stunned tone, brief stunned pause followed by sharp heightened phrasing and crisp breath'
  ),
  angry: s(
    1.12,
    0.95,
    1.0,
    0.8,
    0.22,
    -0.14,
    'firm, irritated, tense tone, sharper faster clipped pace, tight brief pauses, forceful stressed syllables'
  ),
  anxious: s(
    1.19,
    1.08,
    0.93,
    0.78,
    0.14,
    -0.14,
    'anxious, hurried, slightly breathless tone, faster uneven pace, quick short hesitations'
  ),
  sad: s(
    0.82,
    0.89,
    0.82,
    1.32,
    0.08,
    0.06,
    'sad, quiet, subdued tone, noticeably slower unhurried pace, softer low volume, longer gentle breath pauses and drooping phrase endings'
  ),
  fatigued: s(
    0.79,
    0.87,
    0.8,
    1.36,
    -0.04,
    0.1,
    'tired, weary, low-energy tone, slow relaxed drooping pace, soft breathy voice, longer restful pauses'
  ),
  bored: s(
    0.86,
    0.91,
    0.86,
    1.24,
    -0.08,
    0.12,
    'bored, flat, unenthusiastic tone, slightly dragged slow pace, narrow monotone pitch range'
  ),
  ashamed: s(
    0.85,
    0.92,
    0.79,
    1.26,
    0.04,
    0.04,
    'hesitant, apologetic, subdued tone, softer lowered volume, slower tentative pace with small pauses'
  ),
  shy: s(
    0.91,
    1.05,
    0.83,
    1.16,
    0.06,
    -0.04,
    'shy, soft, bashful tone, gentle slightly slower pace, quiet warm volume, delicate brief pauses'
  ),
  thoughtful: s(
    0.89,
    0.96,
    0.92,
    1.26,
    0.0,
    0.06,
    'thoughtful, reflective, measured tone, unhurried steady pace with natural thinking pauses between clauses'
  ),
  confused: s(
    0.92,
    1.04,
    0.93,
    1.14,
    0.06,
    -0.04,
    'confused, uncertain, questioning tone, slightly hesitant uneven pace, curious rising endings'
  ),
  curious: s(
    1.03,
    1.07,
    0.97,
    0.98,
    0.1,
    -0.06,
    'curious, intrigued, attentive tone, light engaged pace, gentle upward inflection'
  ),
  confident: s(
    0.96,
    0.95,
    1.0,
    1.04,
    0.06,
    0.08,
    'confident, calm, assured tone, steady grounded pace, clear deliberate pauses and firm endings'
  ),
  trust: s(
    0.95,
    0.98,
    0.95,
    1.08,
    0.04,
    0.08,
    'warm, sincere, reassuring tone, calm unhurried pace, gentle even cadence'
  ),
  skeptical: s(
    0.93,
    0.96,
    0.95,
    1.1,
    0.06,
    0.02,
    'skeptical, doubtful, dry tone, measured slightly slower pace, subtle questioning edge'
  ),
  sarcastic: s(
    0.92,
    0.97,
    0.96,
    1.14,
    0.1,
    -0.02,
    'dry, wry, slightly ironic tone, unhurried drawling cadence, deliberate stressed phrasing'
  ),
  suspicious: s(
    0.9,
    0.94,
    0.9,
    1.18,
    0.04,
    0.04,
    'cautious, guarded, suspicious tone, slower controlled pace, low steady voice, watchful pauses'
  ),
};

export function getEmotionSpeechProfile(
  expression: AvatarExpression | string | undefined
): EmotionSpeechProfile {
  if (!expression) return NEUTRAL_SPEECH_PROFILE;
  return SPEECH_PROFILES[expression as AvatarExpression] || NEUTRAL_SPEECH_PROFILE;
}

/**
 * Interpolate speech prosody cleanly from neutral according to emotion intensity (0..1).
 */
export function resolveEmotionSpeechProfile(
  expression: AvatarExpression | string | undefined,
  intensity = 0.85
): EmotionSpeechProfile {
  const base = getEmotionSpeechProfile(expression);
  if (base === NEUTRAL_SPEECH_PROFILE) return base;
  const k = Math.max(0, Math.min(1, Number.isFinite(intensity) ? intensity : 0.85));
  return {
    rateMul: 1 + (base.rateMul - 1) * k,
    pitchMul: 1 + (base.pitchMul - 1) * k,
    volumeMul: 1 + (base.volumeMul - 1) * k,
    pauseScale: 1 + (base.pauseScale - 1) * k,
    elevenStyleDelta: base.elevenStyleDelta * k,
    elevenStabilityDelta: base.elevenStabilityDelta * k,
    voiceCue: k >= 0.25 ? base.voiceCue : '',
  };
}
