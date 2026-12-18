// Character default animation clips.
// Split verbatim from ik.ts (behaviour-preserving modularization).
import { BodyRigState, MouthStyle, RigAnimationClip, SubjectType } from '../../../core/types';

export function buildCharacterDefaultAnimations(
  subjectType: SubjectType = 'stylized',
  speciesOrLabel = '',
  mouthStyle: MouthStyle = 'anime'
): RigAnimationClip[] {
  const isChibi = mouthStyle === 'chibi' || /chibi|q版|cute|dwarf|cat|dog/i.test(speciesOrLabel);
  const isWarrior = /warrior|soldier|knight|robot|combat|hero/i.test(speciesOrLabel);

  const idleClip: RigAnimationClip = {
    id: 'idle-breathe',
    name: 'Natural Breathing Sway',
    category: 'idle',
    description: 'Gentle rhythmic chest expansion, subtle head micro-sway and relaxed limb settle.',
    durationSec: 3.6,
    loop: true,
    keyframes: [
      {
        t: 0.0,
        spine: { leanX: 0, leanY: 0, tiltDeg: 0, scale: 1.0 },
        head: { yaw: 0, pitch: 0, rollDeg: 0 },
        leftArm: { wristOffset: { x: 0, y: 0 }, shoulderLift: 0, poseClass: 'neutral' },
        rightArm: { wristOffset: { x: 0, y: 0 }, shoulderLift: 0, poseClass: 'neutral' },
        browLift: 0,
      },
      {
        t: 0.5,
        spine: { leanX: 2.2, leanY: -2.8, tiltDeg: 0.8, scale: 1.018 },
        head: { yaw: 0.04, pitch: -0.03, rollDeg: 0.6 },
        leftArm: { wristOffset: { x: -2, y: -4 }, shoulderLift: 1.2, poseClass: 'neutral' },
        rightArm: { wristOffset: { x: 2, y: -4 }, shoulderLift: 1.5, poseClass: 'neutral' },
        browLift: 0.1,
      },
      {
        t: 1.0,
        spine: { leanX: 0, leanY: 0, tiltDeg: 0, scale: 1.0 },
        head: { yaw: 0, pitch: 0, rollDeg: 0 },
        leftArm: { wristOffset: { x: 0, y: 0 }, shoulderLift: 0, poseClass: 'neutral' },
        rightArm: { wristOffset: { x: 0, y: 0 }, shoulderLift: 0, poseClass: 'neutral' },
        browLift: 0,
      },
    ],
  };

  const greetingClip: RigAnimationClip = {
    id: 'warm-greeting',
    name: 'Warm Greeting Wave',
    category: 'greeting',
    description: 'Right hand raises into a warm welcoming wave, gentle head nod and cheerful smile posture.',
    durationSec: 2.8,
    loop: false,
    keyframes: [
      {
        t: 0.0,
        spine: { leanX: 0, leanY: 0, tiltDeg: 0, scale: 1.0 },
        head: { yaw: 0, pitch: 0, rollDeg: 0 },
        rightArm: { wristOffset: { x: 0, y: 0 }, shoulderLift: 0, poseClass: 'neutral', zLayer: 'front-of-torso' },
        browLift: 0,
      },
      {
        t: 0.25,
        spine: { leanX: 2.5, leanY: -1.5, tiltDeg: 1.2, scale: 1.015 },
        head: { yaw: -0.06, pitch: -0.05, rollDeg: 1.5 },
        rightArm: { wristOffset: { x: 30, y: -85 }, shoulderLift: 6, wristWaveDeg: 12, poseClass: 'waving', zLayer: 'front-of-torso' },
        browLift: 0.45,
      },
      {
        t: 0.5,
        spine: { leanX: 2.0, leanY: -2.0, tiltDeg: 1.0, scale: 1.018 },
        head: { yaw: -0.04, pitch: 0.04, rollDeg: -1.0 },
        rightArm: { wristOffset: { x: 40, y: -105 }, shoulderLift: 7.5, wristWaveDeg: -14, poseClass: 'waving', zLayer: 'front-of-torso' },
        browLift: 0.5,
      },
      {
        t: 0.75,
        spine: { leanX: 1.5, leanY: -1.0, tiltDeg: 0.5, scale: 1.012 },
        head: { yaw: -0.02, pitch: -0.02, rollDeg: 0.8 },
        rightArm: { wristOffset: { x: 32, y: -80 }, shoulderLift: 5, wristWaveDeg: 10, poseClass: 'open-palm', zLayer: 'front-of-torso' },
        browLift: 0.35,
      },
      {
        t: 1.0,
        spine: { leanX: 0, leanY: 0, tiltDeg: 0, scale: 1.0 },
        head: { yaw: 0, pitch: 0, rollDeg: 0 },
        rightArm: { wristOffset: { x: 0, y: 0 }, shoulderLift: 0, wristWaveDeg: 0, poseClass: 'neutral', zLayer: 'front-of-torso' },
        browLift: 0,
      },
    ],
  };

  const thinkingClip: RigAnimationClip = {
    id: 'thinking-pose',
    name: 'Thoughtful Chin-Touch',
    category: 'action',
    description: 'Inward arm movement touching the chin with a curious head tilt and contemplative gaze.',
    durationSec: 3.4,
    loop: false,
    keyframes: [
      {
        t: 0.0,
        spine: { leanX: 0, leanY: 0, tiltDeg: 0, scale: 1.0 },
        head: { yaw: 0, pitch: 0, rollDeg: 0 },
        rightArm: { wristOffset: { x: 0, y: 0 }, shoulderLift: 0, poseClass: 'neutral' },
        browLift: 0,
      },
      {
        t: 0.3,
        spine: { leanX: 4.5, leanY: -1.2, tiltDeg: -2.2, scale: 1.01 },
        head: { yaw: 0.12, pitch: -0.08, rollDeg: -3.5 },
        rightArm: { wristOffset: { x: -48, y: -115 }, shoulderLift: 5.5, poseClass: 'chin-touch', zLayer: 'front-of-torso' },
        browLift: 0.32,
      },
      {
        t: 0.7,
        spine: { leanX: 5.0, leanY: -1.0, tiltDeg: -2.0, scale: 1.01 },
        head: { yaw: 0.14, pitch: -0.06, rollDeg: -3.0 },
        rightArm: { wristOffset: { x: -50, y: -118 }, shoulderLift: 5.5, poseClass: 'chin-touch', zLayer: 'front-of-torso' },
        browLift: 0.28,
      },
      {
        t: 1.0,
        spine: { leanX: 0, leanY: 0, tiltDeg: 0, scale: 1.0 },
        head: { yaw: 0, pitch: 0, rollDeg: 0 },
        rightArm: { wristOffset: { x: 0, y: 0 }, shoulderLift: 0, poseClass: 'neutral' },
        browLift: 0,
      },
    ],
  };

  const cheerClip: RigAnimationClip = {
    id: 'cheer-praise',
    name: 'Joyful Cheer & Dual Palms',
    category: 'emotion',
    description: 'Enthusiastic dual arm lift with open palms, chest expansion, and expressive brow lift.',
    durationSec: 2.6,
    loop: false,
    keyframes: [
      {
        t: 0.0,
        spine: { leanX: 0, leanY: 0, tiltDeg: 0, scale: 1.0 },
        head: { yaw: 0, pitch: 0, rollDeg: 0 },
        leftArm: { wristOffset: { x: 0, y: 0 }, shoulderLift: 0, poseClass: 'neutral' },
        rightArm: { wristOffset: { x: 0, y: 0 }, shoulderLift: 0, poseClass: 'neutral' },
        browLift: 0,
      },
      {
        t: 0.35,
        spine: { leanX: 0, leanY: -3.8, tiltDeg: 0, scale: 1.035 },
        head: { yaw: 0, pitch: 0.12, rollDeg: 0 },
        leftArm: { wristOffset: { x: -36, y: -78 }, shoulderLift: 6.5, poseClass: 'open-palm', zLayer: 'front-of-torso' },
        rightArm: { wristOffset: { x: 36, y: -78 }, shoulderLift: 6.5, poseClass: 'open-palm', zLayer: 'front-of-torso' },
        browLift: 0.75,
      },
      {
        t: 0.7,
        spine: { leanX: 0, leanY: -2.0, tiltDeg: 0, scale: 1.025 },
        head: { yaw: 0, pitch: 0.06, rollDeg: 0 },
        leftArm: { wristOffset: { x: -30, y: -64 }, shoulderLift: 5.0, poseClass: 'open-palm', zLayer: 'front-of-torso' },
        rightArm: { wristOffset: { x: 30, y: -64 }, shoulderLift: 5.0, poseClass: 'open-palm', zLayer: 'front-of-torso' },
        browLift: 0.6,
      },
      {
        t: 1.0,
        spine: { leanX: 0, leanY: 0, tiltDeg: 0, scale: 1.0 },
        head: { yaw: 0, pitch: 0, rollDeg: 0 },
        leftArm: { wristOffset: { x: 0, y: 0 }, shoulderLift: 0, poseClass: 'neutral' },
        rightArm: { wristOffset: { x: 0, y: 0 }, shoulderLift: 0, poseClass: 'neutral' },
        browLift: 0,
      },
    ],
  };

  const bowClip: RigAnimationClip = {
    id: 'respectful-bow',
    name: 'Respectful Bow & Gratitude',
    category: 'greeting',
    description: 'Polite posture lean forward with palms gathered inward and a dignified head nod.',
    durationSec: 2.8,
    loop: false,
    keyframes: [
      {
        t: 0.0,
        spine: { leanX: 0, leanY: 0, tiltDeg: 0, scale: 1.0 },
        head: { yaw: 0, pitch: 0, rollDeg: 0 },
        leftArm: { wristOffset: { x: 0, y: 0 }, shoulderLift: 0, poseClass: 'neutral' },
        rightArm: { wristOffset: { x: 0, y: 0 }, shoulderLift: 0, poseClass: 'neutral' },
        browLift: 0,
      },
      {
        t: 0.45,
        spine: { leanX: 0, leanY: 6.2, tiltDeg: 0, scale: 1.025 },
        head: { yaw: 0, pitch: -0.22, rollDeg: 0 },
        leftArm: { wristOffset: { x: 32, y: -48 }, shoulderLift: 2.5, poseClass: 'open-palm', zLayer: 'front-of-torso' },
        rightArm: { wristOffset: { x: -32, y: -48 }, shoulderLift: 2.5, poseClass: 'open-palm', zLayer: 'front-of-torso' },
        browLift: 0.25,
      },
      {
        t: 0.75,
        spine: { leanX: 0, leanY: 4.0, tiltDeg: 0, scale: 1.018 },
        head: { yaw: 0, pitch: -0.12, rollDeg: 0 },
        leftArm: { wristOffset: { x: 26, y: -38 }, shoulderLift: 1.8, poseClass: 'open-palm', zLayer: 'front-of-torso' },
        rightArm: { wristOffset: { x: -26, y: -38 }, shoulderLift: 1.8, poseClass: 'open-palm', zLayer: 'front-of-torso' },
        browLift: 0.15,
      },
      {
        t: 1.0,
        spine: { leanX: 0, leanY: 0, tiltDeg: 0, scale: 1.0 },
        head: { yaw: 0, pitch: 0, rollDeg: 0 },
        leftArm: { wristOffset: { x: 0, y: 0 }, shoulderLift: 0, poseClass: 'neutral' },
        rightArm: { wristOffset: { x: 0, y: 0 }, shoulderLift: 0, poseClass: 'neutral' },
        browLift: 0,
      },
    ],
  };

  const chibiBounceClip: RigAnimationClip = {
    id: 'chibi-bounce',
    name: 'Playful Chibi Bounce',
    category: 'dance',
    description: 'Bouncy energetic cadence with alternating shoulder sways, playful head bob, and rhythmic cheer.',
    durationSec: 1.8,
    loop: true,
    keyframes: [
      {
        t: 0.0,
        spine: { leanX: -3.5, leanY: 0, tiltDeg: -2.0, scale: 1.0 },
        head: { yaw: -0.06, pitch: 0, rollDeg: -2.5 },
        leftArm: { wristOffset: { x: -12, y: -24 }, shoulderLift: 4, poseClass: 'open-palm' },
        rightArm: { wristOffset: { x: 8, y: -10 }, shoulderLift: 1, poseClass: 'neutral' },
        browLift: 0.3,
        bodyMotionPulse: 1.3,
      },
      {
        t: 0.25,
        spine: { leanX: 0, leanY: -4.5, tiltDeg: 0, scale: 1.03 },
        head: { yaw: 0, pitch: 0.14, rollDeg: 0 },
        leftArm: { wristOffset: { x: -18, y: -36 }, shoulderLift: 5.5, poseClass: 'open-palm' },
        rightArm: { wristOffset: { x: 18, y: -36 }, shoulderLift: 5.5, poseClass: 'open-palm' },
        browLift: 0.65,
        bodyMotionPulse: 1.5,
      },
      {
        t: 0.5,
        spine: { leanX: 3.5, leanY: 0, tiltDeg: 2.0, scale: 1.0 },
        head: { yaw: 0.06, pitch: 0, rollDeg: 2.5 },
        leftArm: { wristOffset: { x: -8, y: -10 }, shoulderLift: 1, poseClass: 'neutral' },
        rightArm: { wristOffset: { x: 12, y: -24 }, shoulderLift: 4, poseClass: 'open-palm' },
        browLift: 0.3,
        bodyMotionPulse: 1.3,
      },
      {
        t: 0.75,
        spine: { leanX: 0, leanY: -4.5, tiltDeg: 0, scale: 1.03 },
        head: { yaw: 0, pitch: 0.14, rollDeg: 0 },
        leftArm: { wristOffset: { x: -18, y: -36 }, shoulderLift: 5.5, poseClass: 'open-palm' },
        rightArm: { wristOffset: { x: 18, y: -36 }, shoulderLift: 5.5, poseClass: 'open-palm' },
        browLift: 0.65,
        bodyMotionPulse: 1.5,
      },
      {
        t: 1.0,
        spine: { leanX: -3.5, leanY: 0, tiltDeg: -2.0, scale: 1.0 },
        head: { yaw: -0.06, pitch: 0, rollDeg: -2.5 },
        leftArm: { wristOffset: { x: -12, y: -24 }, shoulderLift: 4, poseClass: 'open-palm' },
        rightArm: { wristOffset: { x: 8, y: -10 }, shoulderLift: 1, poseClass: 'neutral' },
        browLift: 0.3,
        bodyMotionPulse: 1.3,
      },
    ],
  };

  if (isChibi) {
    return [idleClip, chibiBounceClip, greetingClip, cheerClip, bowClip];
  }
  if (isWarrior) {
    return [idleClip, cheerClip, greetingClip, thinkingClip, bowClip];
  }
  return [idleClip, greetingClip, thinkingClip, cheerClip, bowClip, chibiBounceClip];
}

/**
 * Remaps full BodyRigState anchors, bone lengths, capsule widths, and 21-keypoint hands
 * from uncropped rectangular photo coordinates into the active 1:1 square crop space.
 */
