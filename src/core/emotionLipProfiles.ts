import type { AvatarExpression } from './types';

/**
 * How an emotion deforms the lips *while speaking*. Applied on top of the
 * phoneme pose, so vowels stay readable and bilabial closures stay closed.
 */
export interface EmotionLipProfile {
  openGain: number; // multiplies aperture
  spread: number;   // + wider / stretched, - narrower
  round: number;    // protrusion
  width: number;    // multiplies mouth width
  press: number;    // lip tension, only on nearly closed frames
}

const p = (openGain: number, spread: number, round: number, width: number, press: number): EmotionLipProfile =>
  ({ openGain, spread, round, width, press });

export const NEUTRAL_LIP_PROFILE = p(1, 0, 0, 1, 0);

const PROFILES: Partial<Record<AvatarExpression, EmotionLipProfile>> = {
  joy: p(1.14, 0.22, 0, 1.07, 0),
  happy: p(1.08, 0.18, 0, 1.05, 0),
  excited: p(1.22, 0.14, 0, 1.05, 0),
  playful: p(1.08, 0.14, 0, 1.03, 0),
  amused: p(1.02, 0.14, 0, 1.04, 0),
  sad: p(0.74, -0.10, 0.08, 0.94, 0.06),
  fatigued: p(0.70, -0.04, 0, 0.97, 0),
  bored: p(0.76, -0.04, 0, 0.97, 0),
  angry: p(1.05, -0.06, 0, 0.98, 0.24),
  anxious: p(0.86, 0.10, 0, 1.02, 0.14),
  surprise: p(1.20, -0.14, 0.22, 0.95, 0),
  shocked: p(1.26, -0.10, 0.18, 0.96, 0),
  curious: p(1.02, -0.04, 0.10, 0.98, 0),
  thoughtful: p(0.86, -0.08, 0.12, 0.97, 0.08),
  shy: p(0.78, 0.04, 0.06, 0.95, 0.10),
  ashamed: p(0.72, -0.06, 0.04, 0.95, 0.12),
  confident: p(1.08, 0.08, 0, 1.02, 0),
  energy: p(1.18, 0.16, 0, 1.05, 0),
  confused: p(0.92, -0.06, 0.08, 0.97, 0.04),
  sarcastic: p(0.92, 0.08, 0, 1.01, 0.06),
  trust: p(1.04, 0.10, 0, 1.03, 0),
  skeptical: p(0.90, -0.04, 0.04, 0.98, 0.10),
  suspicious: p(0.84, -0.02, 0, 0.98, 0.16),
};

export function getEmotionLipProfile(expression: AvatarExpression | undefined): EmotionLipProfile {
  return (expression && PROFILES[expression]) || NEUTRAL_LIP_PROFILE;
}
