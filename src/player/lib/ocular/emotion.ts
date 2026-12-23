// Split from ocularExpression.ts (behaviour-preserving modularization): emotion responsibility.
import { EmotionEyeProfile, EmotionHeadProfile, EmotionOcularImportResult } from './types';
import { clamp, computeOcularTargetsInto, normalizeScalarValue } from './core';
import { AvatarExpression, EmotionOcularConfigMap, EmotionOcularMapping } from '../../../core/types';

export const EMOTION_EYE_PROFILES: Record<AvatarExpression, EmotionEyeProfile> = {
  neutral: {
    x: 0.0,
    y: 0.0,
    pupil: 1.0,
    saccade: 0.08,
    saccadeMinSec: 0.9,
    saccadeMaxSec: 1.8,
    blinkPeriodSec: 4.0,
    blinkDurSec: 0.3, // canonical natural blink: ~96ms close / 33ms hold / 168ms open
    upperLidOpen: -0.04,
    lowerLidRaise: 0.05,
    eyeSmile: 0.14,
    outerSquint: 0.08,
    camBias: 0.62,
  },
  happy: {
    x: 0.0,
    y: 0.15,
    pupil: 1.08,
    saccade: 0.12,
    saccadeMinSec: 0.65,
    saccadeMaxSec: 1.45,
    blinkPeriodSec: 3.4,
    blinkDurSec: 0.21,
    upperLidOpen: -0.04,
    lowerLidRaise: 0.28,
    eyeSmile: 0.72,
    outerSquint: 0.52,
    camBias: 0.74,
  },
  joy: {
    x: 0.0,
    y: 0.17,
    pupil: 1.1,
    saccade: 0.13,
    saccadeMinSec: 0.6,
    saccadeMaxSec: 1.35,
    blinkPeriodSec: 3.2,
    blinkDurSec: 0.21,
    upperLidOpen: -0.06,
    lowerLidRaise: 0.34,
    eyeSmile: 0.85,
    outerSquint: 0.66,
    camBias: 0.76,
  },
  excited: {
    x: 0.0,
    y: 0.12,
    pupil: 1.14,
    saccade: 0.14,
    saccadeMinSec: 0.44,
    saccadeMaxSec: 0.98,
    blinkPeriodSec: 3.1,
    blinkDurSec: 0.2,
    upperLidOpen: 0.12,
    lowerLidRaise: 0.2,
    eyeSmile: 0.46,
    outerSquint: 0.38,
    camBias: 0.8,
  },
  energy: {
    x: 0.0,
    y: 0.12,
    pupil: 1.12,
    saccade: 0.13,
    saccadeMinSec: 0.46,
    saccadeMaxSec: 1.05,
    blinkPeriodSec: 3.3,
    blinkDurSec: 0.2,
    upperLidOpen: 0.1,
    lowerLidRaise: 0.18,
    eyeSmile: 0.4,
    outerSquint: 0.34,
    camBias: 0.78,
  },
  sad: {
    x: 0.05,
    y: -0.25,
    pupil: 0.95,
    saccade: 0.04,
    saccadeMinSec: 1.6,
    saccadeMaxSec: 3.0,
    blinkPeriodSec: 6.5,
    blinkDurSec: 0.46,
    upperLidOpen: -0.38,
    lowerLidRaise: 0.14,
    eyeSmile: 0.0,
    outerSquint: 0.18,
    camBias: 0.22,
  },
  angry: {
    x: 0.0,
    y: -0.05,
    pupil: 0.9,
    saccade: 0.05,
    saccadeMinSec: 1.35,
    saccadeMaxSec: 2.35,
    blinkPeriodSec: 5.0,
    blinkDurSec: 0.19,
    upperLidOpen: -0.36,
    lowerLidRaise: 0.26,
    eyeSmile: 0.0,
    outerSquint: 0.42,
    camBias: 0.92,
    sharpSaccade: true,
  },
  surprise: {
    x: 0.0,
    y: 0.1,
    pupil: 1.15,
    saccade: 0.18,
    saccadeMinSec: 1.35,
    saccadeMaxSec: 2.45,
    blinkPeriodSec: 7.0,
    blinkDurSec: 0.18,
    upperLidOpen: 0.22,
    lowerLidRaise: 0.0,
    eyeSmile: 0.0,
    outerSquint: 0.0,
    camBias: 0.78,
    surpriseLock: true,
  },
  shocked: {
    x: 0.0,
    y: 0.11,
    pupil: 1.19,
    saccade: 0.18,
    saccadeMinSec: 1.45,
    saccadeMaxSec: 2.6,
    blinkPeriodSec: 7.4,
    blinkDurSec: 0.18,
    upperLidOpen: 0.26,
    lowerLidRaise: 0.0,
    eyeSmile: 0.0,
    outerSquint: 0.0,
    camBias: 0.82,
    surpriseLock: true,
  },
  shy: {
    x: -0.25,
    y: -0.15,
    pupil: 0.98,
    saccade: 0.15,
    saccadeMinSec: 0.5,
    saccadeMaxSec: 1.1,
    blinkPeriodSec: 3.3,
    blinkDurSec: 0.23,
    upperLidOpen: -0.22,
    lowerLidRaise: 0.18,
    eyeSmile: 0.28,
    outerSquint: 0.24,
    camBias: 0.36,
  },
  thoughtful: {
    x: 0.3,
    y: 0.25,
    pupil: 1.0,
    saccade: 0.06,
    saccadeMinSec: 1.25,
    saccadeMaxSec: 2.25,
    blinkPeriodSec: 4.5,
    blinkDurSec: 0.24,
    upperLidOpen: -0.24,
    lowerLidRaise: 0.16,
    eyeSmile: 0.0,
    outerSquint: 0.22,
    camBias: 0.24,
  },
  bored: {
    x: 0.04,
    y: -0.2,
    pupil: 0.96,
    saccade: 0.035,
    saccadeMinSec: 2.1,
    saccadeMaxSec: 3.6,
    blinkPeriodSec: 5.8,
    blinkDurSec: 0.54,
    upperLidOpen: -0.4,
    lowerLidRaise: 0.14,
    eyeSmile: 0.0,
    outerSquint: 0.12,
    camBias: 0.28,
  },
  fatigued: {
    x: 0.02,
    y: -0.16,
    pupil: 0.95,
    saccade: 0.035,
    saccadeMinSec: 2.0,
    saccadeMaxSec: 3.4,
    blinkPeriodSec: 5.6,
    blinkDurSec: 0.56,
    upperLidOpen: -0.38,
    lowerLidRaise: 0.14,
    eyeSmile: 0.0,
    outerSquint: 0.12,
    camBias: 0.3,
  },
  trust: {
    x: 0.0,
    y: 0.02,
    pupil: 1.07,
    saccade: 0.05,
    saccadeMinSec: 1.2,
    saccadeMaxSec: 2.2,
    blinkPeriodSec: 4.2,
    blinkDurSec: 0.72,
    upperLidOpen: -0.09,
    lowerLidRaise: 0.12,
    eyeSmile: 0.34,
    outerSquint: 0.22,
    camBias: 0.88,
  },
  anxious: {
    x: -0.08,
    y: 0.03,
    pupil: 1.11,
    saccade: 0.15,
    saccadeMinSec: 0.45,
    saccadeMaxSec: 0.95,
    blinkPeriodSec: 1.3,
    blinkDurSec: 0.175,
    upperLidOpen: 0.09,
    lowerLidRaise: 0.06,
    eyeSmile: 0.0,
    outerSquint: 0.1,
    camBias: 0.45,
    sharpSaccade: true,
  },
  ashamed: {
    x: -0.24,
    y: -0.22,
    pupil: 0.96,
    saccade: 0.09,
    saccadeMinSec: 0.85,
    saccadeMaxSec: 1.65,
    blinkPeriodSec: 3.2,
    blinkDurSec: 0.68,
    upperLidOpen: -0.32,
    lowerLidRaise: 0.16,
    eyeSmile: 0.0,
    outerSquint: 0.18,
    camBias: 0.18,
  },
  amused: {
    x: 0.1,
    y: 0.08,
    pupil: 1.08,
    saccade: 0.11,
    saccadeMinSec: 0.7,
    saccadeMaxSec: 1.45,
    blinkPeriodSec: 3.6,
    blinkDurSec: 0.22,
    upperLidOpen: -0.16,
    lowerLidRaise: 0.36,
    eyeSmile: 0.78,
    outerSquint: 0.72,
    camBias: 0.65,
  },
  curious: {
    x: -0.14,
    y: 0.1,
    pupil: 1.11,
    saccade: 0.1,
    saccadeMinSec: 0.8,
    saccadeMaxSec: 1.6,
    blinkPeriodSec: 4.3,
    blinkDurSec: 0.21,
    upperLidOpen: 0.11,
    lowerLidRaise: 0.05,
    eyeSmile: 0.08,
    outerSquint: 0.12,
    camBias: 0.62,
  },
  confident: {
    x: 0.0,
    y: 0.03,
    pupil: 0.95,
    saccade: 0.07,
    saccadeMinSec: 1.1,
    saccadeMaxSec: 2.0,
    blinkPeriodSec: 4.4,
    blinkDurSec: 0.22,
    upperLidOpen: -0.22,
    lowerLidRaise: 0.2,
    eyeSmile: 0.2,
    outerSquint: 0.34,
    camBias: 0.82,
  },
  suspicious: {
    x: 0.16,
    y: 0.02,
    pupil: 0.88,
    saccade: 0.06,
    saccadeMinSec: 1.15,
    saccadeMaxSec: 2.1,
    blinkPeriodSec: 4.35,
    blinkDurSec: 0.21,
    upperLidOpen: -0.34,
    lowerLidRaise: 0.36,
    eyeSmile: 0.0,
    outerSquint: 0.7,
    camBias: 0.7,
    sharpSaccade: true,
  },
  skeptical: {
    x: 0.18,
    y: 0.04,
    pupil: 0.9,
    saccade: 0.07,
    saccadeMinSec: 1.05,
    saccadeMaxSec: 1.95,
    blinkPeriodSec: 4.35,
    blinkDurSec: 0.22,
    upperLidOpen: -0.4,
    lowerLidRaise: 0.28,
    eyeSmile: 0.0,
    outerSquint: 0.48,
    camBias: 0.64,
    sharpSaccade: true,
  },
  sarcastic: {
    x: 0.18,
    y: 0.05,
    pupil: 0.92,
    saccade: 0.08,
    saccadeMinSec: 1.0,
    saccadeMaxSec: 1.85,
    blinkPeriodSec: 4.1,
    blinkDurSec: 0.23,
    upperLidOpen: -0.42,
    lowerLidRaise: 0.24,
    eyeSmile: 0.12,
    outerSquint: 0.42,
    camBias: 0.58,
  },
  confused: {
    x: -0.15,
    y: 0.08,
    pupil: 0.96,
    saccade: 0.1,
    saccadeMinSec: 0.8,
    saccadeMaxSec: 1.6,
    blinkPeriodSec: 3.8,
    blinkDurSec: 0.22,
    upperLidOpen: -0.15,
    lowerLidRaise: 0.18,
    eyeSmile: 0.0,
    outerSquint: 0.25,
    camBias: 0.6,
  },
  playful: {
    x: 0.1,
    y: 0.12,
    pupil: 1.1,
    saccade: 0.15,
    saccadeMinSec: 0.5,
    saccadeMaxSec: 1.2,
    blinkPeriodSec: 3.0,
    blinkDurSec: 0.2,
    upperLidOpen: 0.05,
    lowerLidRaise: 0.22,
    eyeSmile: 0.65,
    outerSquint: 0.4,
    camBias: 0.75,
  },
};

export const EMOTION_HEAD_PROFILES: Record<AvatarExpression, EmotionHeadProfile> = {
  neutral:    { basePitch:  0.02, baseYaw:  0.00, baseRoll:  0.000, nodAmp: 0.24, yawAmp: 0.25, rollAmp: 0.030, cadence: 1.00, upwardOnEmphasis:  0.25 },
  happy:      { basePitch:  0.14, baseYaw:  0.04, baseRoll:  0.026, nodAmp: 0.30, yawAmp: 0.28, rollAmp: 0.044, cadence: 1.18, upwardOnEmphasis:  0.75 },
  joy:        { basePitch:  0.18, baseYaw:  0.05, baseRoll:  0.034, nodAmp: 0.35, yawAmp: 0.32, rollAmp: 0.054, cadence: 1.25, upwardOnEmphasis:  0.85 },
  excited:    { basePitch:  0.22, baseYaw:  0.00, baseRoll:  0.018, nodAmp: 0.38, yawAmp: 0.36, rollAmp: 0.056, cadence: 1.48, upwardOnEmphasis:  1.00 },
  energy:     { basePitch:  0.18, baseYaw:  0.00, baseRoll:  0.016, nodAmp: 0.34, yawAmp: 0.34, rollAmp: 0.050, cadence: 1.40, upwardOnEmphasis:  0.90 },
  playful:    { basePitch:  0.10, baseYaw: -0.08, baseRoll:  0.056, nodAmp: 0.25, yawAmp: 0.34, rollAmp: 0.062, cadence: 1.28, upwardOnEmphasis:  0.70 },
  amused:     { basePitch:  0.09, baseYaw:  0.08, baseRoll:  0.040, nodAmp: 0.23, yawAmp: 0.24, rollAmp: 0.045, cadence: 1.08, upwardOnEmphasis:  0.55 },
  surprise:   { basePitch:  0.34, baseYaw: -0.06, baseRoll:  0.028, nodAmp: 0.22, yawAmp: 0.22, rollAmp: 0.038, cadence: 1.35, upwardOnEmphasis:  1.00 },
  shocked:    { basePitch:  0.40, baseYaw:  0.08, baseRoll: -0.032, nodAmp: 0.24, yawAmp: 0.24, rollAmp: 0.042, cadence: 1.42, upwardOnEmphasis:  1.00 },
  thoughtful: { basePitch:  0.16, baseYaw:  0.22, baseRoll: -0.048, nodAmp: 0.14, yawAmp: 0.22, rollAmp: 0.032, cadence: 0.78, upwardOnEmphasis:  0.40 },
  curious:    { basePitch:  0.14, baseYaw: -0.14, baseRoll:  0.078, nodAmp: 0.18, yawAmp: 0.26, rollAmp: 0.054, cadence: 1.05, upwardOnEmphasis:  0.75 },
  confused:   { basePitch:  0.08, baseYaw: -0.18, baseRoll:  0.068, nodAmp: 0.15, yawAmp: 0.28, rollAmp: 0.048, cadence: 0.92, upwardOnEmphasis:  0.50 },
  angry:      { basePitch: -0.22, baseYaw:  0.04, baseRoll: -0.024, nodAmp: 0.34, yawAmp: 0.16, rollAmp: 0.026, cadence: 1.35, upwardOnEmphasis: -0.95 },
  sarcastic:  { basePitch:  0.12, baseYaw: -0.18, baseRoll:  0.046, nodAmp: 0.14, yawAmp: 0.22, rollAmp: 0.032, cadence: 0.90, upwardOnEmphasis:  0.40 },
  skeptical:  { basePitch:  0.06, baseYaw: -0.20, baseRoll:  0.048, nodAmp: 0.12, yawAmp: 0.20, rollAmp: 0.028, cadence: 0.85, upwardOnEmphasis:  0.35 },
  suspicious: { basePitch: -0.14, baseYaw: -0.22, baseRoll: -0.028, nodAmp: 0.10, yawAmp: 0.18, rollAmp: 0.020, cadence: 0.82, upwardOnEmphasis: -0.45 },
  sad:        { basePitch: -0.32, baseYaw: -0.08, baseRoll: -0.036, nodAmp: 0.12, yawAmp: 0.12, rollAmp: 0.022, cadence: 0.62, upwardOnEmphasis: -0.75 },
  fatigued:   { basePitch: -0.28, baseYaw:  0.06, baseRoll: -0.044, nodAmp: 0.10, yawAmp: 0.10, rollAmp: 0.024, cadence: 0.55, upwardOnEmphasis: -0.60 },
  bored:      { basePitch: -0.12, baseYaw:  0.20, baseRoll:  0.050, nodAmp: 0.08, yawAmp: 0.16, rollAmp: 0.028, cadence: 0.60, upwardOnEmphasis: -0.20 },
  shy:        { basePitch: -0.26, baseYaw: -0.22, baseRoll:  0.048, nodAmp: 0.14, yawAmp: 0.18, rollAmp: 0.034, cadence: 0.88, upwardOnEmphasis: -0.55 },
  ashamed:    { basePitch: -0.38, baseYaw:  0.24, baseRoll: -0.038, nodAmp: 0.11, yawAmp: 0.14, rollAmp: 0.022, cadence: 0.68, upwardOnEmphasis: -0.85 },
  anxious:    { basePitch: -0.08, baseYaw:  0.10, baseRoll: -0.025, nodAmp: 0.22, yawAmp: 0.30, rollAmp: 0.034, cadence: 1.38, upwardOnEmphasis: -0.30 },
  confident:  { basePitch:  0.18, baseYaw:  0.06, baseRoll: -0.016, nodAmp: 0.24, yawAmp: 0.20, rollAmp: 0.022, cadence: 0.96, upwardOnEmphasis:  0.65 },
  trust:      { basePitch: -0.04, baseYaw:  0.00, baseRoll:  0.030, nodAmp: 0.20, yawAmp: 0.14, rollAmp: 0.024, cadence: 0.88, upwardOnEmphasis: -0.30 },
};

export const DEFAULT_EMOTION_OCULAR_MAP: Record<AvatarExpression, EmotionOcularMapping> = {
  neutral: {
    pupilX: 0.0,
    pupilY: 0.01,
    eyelidClosure: 0.0,
    pupilDilation: 1.02,
    squint: 0.08,
    browHeight: 0.04,
    browArch: 0.05,
    browTilt: 0.0,
    browPinch: 0.0,
    saccadeAmp: 1.0,
    blinkCadence: 1.0,
    catchlight: 1.06,
  },
  happy: {
    pupilX: 0.0,
    pupilY: 0.14,
    eyelidClosure: 0.22,
    pupilDilation: 1.12,
    squint: 0.42,
    browHeight: 0.12,
    browArch: 0.16,
    browTilt: -0.06,
    browPinch: 0.0,
    saccadeAmp: 1.1,
    blinkCadence: 1.15,
    catchlight: 1.25,
  },
  joy: {
    pupilX: 0.0,
    pupilY: 0.16,
    eyelidClosure: 0.28,
    pupilDilation: 1.18,
    squint: 0.55,
    browHeight: 0.18,
    browArch: 0.24,
    browTilt: -0.08,
    browPinch: 0.0,
    saccadeAmp: 1.15,
    blinkCadence: 1.2,
    catchlight: 1.35,
  },
  excited: {
    pupilX: 0.0,
    pupilY: 0.12,
    eyelidClosure: -0.08,
    pupilDilation: 1.24,
    squint: 0.15,
    browHeight: 0.35,
    browArch: 0.42,
    browTilt: -0.1,
    browPinch: 0.0,
    saccadeAmp: 1.6,
    blinkCadence: 1.4,
    catchlight: 1.4,
  },
  energy: {
    pupilX: 0.0,
    pupilY: 0.12,
    eyelidClosure: -0.05,
    pupilDilation: 1.2,
    squint: 0.12,
    browHeight: 0.3,
    browArch: 0.36,
    browTilt: -0.05,
    browPinch: 0.0,
    saccadeAmp: 1.5,
    blinkCadence: 1.35,
    catchlight: 1.3,
  },
  playful: {
    pupilX: 0.1,
    pupilY: 0.12,
    eyelidClosure: 0.16,
    pupilDilation: 1.12,
    squint: 0.32,
    browHeight: 0.2,
    browArch: 0.28,
    browTilt: 0.08,
    browPinch: 0.0,
    saccadeAmp: 1.3,
    blinkCadence: 1.2,
    catchlight: 1.3,
  },
  surprise: {
    pupilX: 0.0,
    pupilY: 0.12,
    eyelidClosure: -0.22,
    pupilDilation: 1.26,
    squint: 0.0,
    browHeight: 0.58,
    browArch: 0.78,
    browTilt: -0.1,
    browPinch: 0.0,
    saccadeAmp: 0.7,
    blinkCadence: 0.45,
    catchlight: 1.2,
  },
  shocked: {
    pupilX: 0.0,
    pupilY: 0.14,
    eyelidClosure: -0.28,
    pupilDilation: 1.32,
    squint: 0.0,
    browHeight: 0.68,
    browArch: 0.92,
    browTilt: -0.14,
    browPinch: 0.0,
    saccadeAmp: 0.3,
    blinkCadence: 0.3,
    catchlight: 1.25,
  },
  sad: {
    pupilX: -0.05,
    pupilY: -0.26,
    eyelidClosure: 0.34,
    pupilDilation: 0.95,
    squint: 0.12,
    browHeight: -0.28,
    browArch: 0.18,
    browTilt: -0.78,
    browPinch: 0.42,
    saccadeAmp: 0.55,
    blinkCadence: 0.7,
    catchlight: 1.45,
  },
  angry: {
    pupilX: 0.0,
    pupilY: -0.06,
    eyelidClosure: 0.28,
    pupilDilation: 0.78,
    squint: 0.35,
    browHeight: -0.55,
    browArch: -0.35,
    browTilt: 0.88,
    browPinch: 0.92,
    saccadeAmp: 0.35,
    blinkCadence: 0.4,
    catchlight: 0.85,
  },
  fatigued: {
    pupilX: 0.04,
    pupilY: -0.22,
    eyelidClosure: 0.48,
    pupilDilation: 0.88,
    squint: 0.22,
    browHeight: -0.18,
    browArch: -0.14,
    browTilt: -0.26,
    browPinch: 0.16,
    saccadeAmp: 0.4,
    blinkCadence: 1.6,
    catchlight: 0.65,
  },
  bored: {
    pupilX: 0.04,
    pupilY: -0.2,
    eyelidClosure: 0.44,
    pupilDilation: 0.92,
    squint: 0.15,
    browHeight: -0.12,
    browArch: -0.12,
    browTilt: -0.14,
    browPinch: 0.06,
    saccadeAmp: 0.45,
    blinkCadence: 1.4,
    catchlight: 0.75,
  },
  shy: {
    pupilX: -0.24,
    pupilY: -0.15,
    eyelidClosure: 0.24,
    pupilDilation: 1.08,
    squint: 0.25,
    browHeight: 0.08,
    browArch: 0.14,
    browTilt: -0.34,
    browPinch: 0.2,
    saccadeAmp: 1.35,
    blinkCadence: 1.45,
    catchlight: 1.15,
  },
  thoughtful: {
    pupilX: 0.28,
    pupilY: 0.24,
    eyelidClosure: 0.14,
    pupilDilation: 1.02,
    squint: 0.18,
    browHeight: 0.15,
    browArch: 0.1,
    browTilt: 0.16,
    browPinch: 0.26,
    saccadeAmp: 0.65,
    blinkCadence: 0.75,
    catchlight: 1.05,
  },
  confused: {
    pupilX: -0.15,
    pupilY: 0.08,
    eyelidClosure: 0.12,
    pupilDilation: 1.05,
    squint: 0.28,
    browHeight: 0.18,
    browArch: 0.22,
    browTilt: -0.22,
    browPinch: 0.34,
    saccadeAmp: 1.25,
    blinkCadence: 1.2,
    catchlight: 1.0,
  },
  sarcastic: {
    pupilX: 0.18,
    pupilY: 0.05,
    eyelidClosure: 0.32,
    pupilDilation: 0.92,
    squint: 0.45,
    browHeight: 0.25,
    browArch: 0.3,
    browTilt: 0.28,
    browPinch: 0.22,
    saccadeAmp: 0.6,
    blinkCadence: 0.8,
    catchlight: 0.95,
  },
  confident: {
    pupilX: 0.0,
    pupilY: 0.03,
    eyelidClosure: 0.16,
    pupilDilation: 1.05,
    squint: 0.22,
    browHeight: 0.08,
    browArch: 0.12,
    browTilt: 0.22,
    browPinch: 0.08,
    saccadeAmp: 0.75,
    blinkCadence: 0.85,
    catchlight: 1.15,
  },
  curious: {
    pupilX: -0.14,
    pupilY: 0.1,
    eyelidClosure: -0.08,
    pupilDilation: 1.16,
    squint: 0.1,
    browHeight: 0.32,
    browArch: 0.48,
    browTilt: -0.08,
    browPinch: 0.04,
    saccadeAmp: 1.4,
    blinkCadence: 1.1,
    catchlight: 1.2,
  },
  amused: {
    pupilX: 0.1,
    pupilY: 0.08,
    eyelidClosure: 0.26,
    pupilDilation: 1.1,
    squint: 0.44,
    browHeight: 0.14,
    browArch: 0.22,
    browTilt: 0.06,
    browPinch: 0.0,
    saccadeAmp: 1.1,
    blinkCadence: 1.2,
    catchlight: 1.25,
  },
  skeptical: {
    pupilX: 0.18,
    pupilY: 0.04,
    eyelidClosure: 0.28,
    pupilDilation: 0.84,
    squint: 0.48,
    browHeight: 0.2,
    browArch: -0.12,
    browTilt: 0.38,
    browPinch: 0.46,
    saccadeAmp: 0.5,
    blinkCadence: 0.65,
    catchlight: 0.9,
  },
  trust: {
    pupilX: 0.0,
    pupilY: 0.02,
    eyelidClosure: 0.1,
    pupilDilation: 1.08,
    squint: 0.18,
    browHeight: 0.05,
    browArch: 0.12,
    browTilt: -0.1,
    browPinch: 0.0,
    saccadeAmp: 0.8,
    blinkCadence: 0.9,
    catchlight: 1.2,
  },
  anxious: {
    pupilX: -0.08,
    pupilY: 0.03,
    eyelidClosure: -0.06,
    pupilDilation: 1.22,
    squint: 0.12,
    browHeight: 0.3,
    browArch: 0.2,
    browTilt: -0.68,
    browPinch: 0.54,
    saccadeAmp: 1.85,
    blinkCadence: 1.9,
    catchlight: 1.2,
  },
  ashamed: {
    pupilX: -0.24,
    pupilY: -0.22,
    eyelidClosure: 0.38,
    pupilDilation: 0.94,
    squint: 0.2,
    browHeight: -0.32,
    browArch: 0.05,
    browTilt: -0.58,
    browPinch: 0.38,
    saccadeAmp: 0.6,
    blinkCadence: 1.3,
    catchlight: 1.25,
  },
  suspicious: {
    pupilX: 0.16,
    pupilY: 0.02,
    eyelidClosure: 0.32,
    pupilDilation: 0.82,
    squint: 0.52,
    browHeight: -0.22,
    browArch: -0.28,
    browTilt: 0.68,
    browPinch: 0.72,
    saccadeAmp: 0.55,
    blinkCadence: 0.5,
    catchlight: 0.88,
  },
};

export function clampEmotionOcularMapping(
  raw: Partial<EmotionOcularMapping> | undefined,
  fallback?: EmotionOcularMapping
): EmotionOcularMapping {
  const safeFallback = fallback ?? DEFAULT_EMOTION_OCULAR_MAP.neutral;
  const px =
    typeof raw?.pupilX === 'number' && Number.isFinite(raw.pupilX)
      ? clamp(raw.pupilX, -1, 1)
      : safeFallback.pupilX;
  const py =
    typeof raw?.pupilY === 'number' && Number.isFinite(raw.pupilY)
      ? clamp(raw.pupilY, -1, 1)
      : safeFallback.pupilY;
  const cl =
    typeof raw?.eyelidClosure === 'number' && Number.isFinite(raw.eyelidClosure)
      ? clamp(raw.eyelidClosure, -0.35, 1)
      : safeFallback.eyelidClosure;
  const pd =
    typeof raw?.pupilDilation === 'number' && Number.isFinite(raw.pupilDilation)
      ? clamp(raw.pupilDilation, 0.6, 1.4)
      : (safeFallback.pupilDilation ?? 1.0);
  const sq =
    typeof raw?.squint === 'number' && Number.isFinite(raw.squint)
      ? clamp(raw.squint, 0, 1.0)
      : (safeFallback.squint ?? 0.0);
  const bh =
    typeof raw?.browHeight === 'number' && Number.isFinite(raw.browHeight)
      ? clamp(raw.browHeight, -1, 1)
      : (safeFallback.browHeight ?? 0.0);
  const ba =
    typeof raw?.browArch === 'number' && Number.isFinite(raw.browArch)
      ? clamp(raw.browArch, -1, 1)
      : (safeFallback.browArch ?? 0.0);
  const bt =
    typeof raw?.browTilt === 'number' && Number.isFinite(raw.browTilt)
      ? clamp(raw.browTilt, -1, 1)
      : (safeFallback.browTilt ?? 0.0);
  const bp =
    typeof raw?.browPinch === 'number' && Number.isFinite(raw.browPinch)
      ? clamp(raw.browPinch, 0, 1)
      : (safeFallback.browPinch ?? 0.0);
  const sa =
    typeof raw?.saccadeAmp === 'number' && Number.isFinite(raw.saccadeAmp)
      ? clamp(raw.saccadeAmp, 0.0, 2.5)
      : (safeFallback.saccadeAmp ?? 1.0);
  const bc =
    typeof raw?.blinkCadence === 'number' && Number.isFinite(raw.blinkCadence)
      ? clamp(raw.blinkCadence, 0.2, 3.0)
      : (safeFallback.blinkCadence ?? 1.0);
  const cat =
    typeof raw?.catchlight === 'number' && Number.isFinite(raw.catchlight)
      ? clamp(raw.catchlight, 0.4, 2.0)
      : (safeFallback.catchlight ?? 1.0);
  const blc =
    typeof raw?.browLidCoupling === 'number' && Number.isFinite(raw.browLidCoupling)
      ? clamp(raw.browLidCoupling, 0, 2.0)
      : safeFallback.browLidCoupling;

  return {
    pupilX: Math.round(px * 100) / 100,
    pupilY: Math.round(py * 100) / 100,
    eyelidClosure: Math.round(cl * 100) / 100,
    pupilDilation: Math.round(pd * 100) / 100,
    squint: Math.round(sq * 100) / 100,
    browHeight: Math.round(bh * 100) / 100,
    browArch: Math.round(ba * 100) / 100,
    browTilt: Math.round(bt * 100) / 100,
    browPinch: Math.round(bp * 100) / 100,
    ...(typeof blc === 'number' ? { browLidCoupling: Math.round(blc * 100) / 100 } : {}),
    saccadeAmp: Math.round(sa * 100) / 100,
    blinkCadence: Math.round(bc * 100) / 100,
    catchlight: Math.round(cat * 100) / 100,
  };
}

// Pre-resolved flat table so 60fps computeOcularTargetsInto performs zero allocations
export const activeEmotionOcularMap: Record<AvatarExpression, EmotionOcularMapping> = (
  Object.keys(DEFAULT_EMOTION_OCULAR_MAP) as AvatarExpression[]
).reduce(
  (acc, key) => {
    acc[key] = { ...DEFAULT_EMOTION_OCULAR_MAP[key] };
    return acc;
  },
  {} as Record<AvatarExpression, EmotionOcularMapping>
);

export function setCustomEmotionOcularMap(overrides?: EmotionOcularConfigMap | null): void {
  const defaultKeys = Object.keys(DEFAULT_EMOTION_OCULAR_MAP) as AvatarExpression[];
  const overrideKeys = overrides ? (Object.keys(overrides) as AvatarExpression[]) : [];
  const allKeys = Array.from(new Set([...defaultKeys, ...overrideKeys]));

  for (let i = 0; i < allKeys.length; i++) {
    const k = allKeys[i];
    const def = DEFAULT_EMOTION_OCULAR_MAP[k] ?? DEFAULT_EMOTION_OCULAR_MAP.neutral;
    const ov = overrides?.[k];
    if (!activeEmotionOcularMap[k]) {
      activeEmotionOcularMap[k] = { ...def };
    }
    const dst = activeEmotionOcularMap[k];
    if (ov) {
      dst.pupilX =
        typeof ov.pupilX === 'number' && Number.isFinite(ov.pupilX)
          ? clamp(ov.pupilX, -1, 1)
          : def.pupilX;
      dst.pupilY =
        typeof ov.pupilY === 'number' && Number.isFinite(ov.pupilY)
          ? clamp(ov.pupilY, -1, 1)
          : def.pupilY;
      dst.eyelidClosure =
        typeof ov.eyelidClosure === 'number' && Number.isFinite(ov.eyelidClosure)
          ? clamp(ov.eyelidClosure, -0.35, 1)
          : def.eyelidClosure;
      dst.pupilDilation =
        typeof ov.pupilDilation === 'number' && Number.isFinite(ov.pupilDilation)
          ? clamp(ov.pupilDilation, 0.6, 1.4)
          : (def.pupilDilation ?? 1.0);
      dst.squint =
        typeof ov.squint === 'number' && Number.isFinite(ov.squint)
          ? clamp(ov.squint, 0, 1.0)
          : (def.squint ?? 0.0);
      dst.browHeight =
        typeof ov.browHeight === 'number' && Number.isFinite(ov.browHeight)
          ? clamp(ov.browHeight, -1, 1)
          : (def.browHeight ?? 0.0);
      dst.browArch =
        typeof ov.browArch === 'number' && Number.isFinite(ov.browArch)
          ? clamp(ov.browArch, -1, 1)
          : (def.browArch ?? 0.0);
      dst.browTilt =
        typeof ov.browTilt === 'number' && Number.isFinite(ov.browTilt)
          ? clamp(ov.browTilt, -1, 1)
          : (def.browTilt ?? 0.0);
      dst.browPinch =
        typeof ov.browPinch === 'number' && Number.isFinite(ov.browPinch)
          ? clamp(ov.browPinch, 0, 1)
          : (def.browPinch ?? 0.0);
      dst.browLidCoupling =
        typeof ov.browLidCoupling === 'number' && Number.isFinite(ov.browLidCoupling)
          ? clamp(ov.browLidCoupling, 0, 2.0)
          : def.browLidCoupling;
      dst.saccadeAmp =
        typeof ov.saccadeAmp === 'number' && Number.isFinite(ov.saccadeAmp)
          ? clamp(ov.saccadeAmp, 0.0, 2.5)
          : (def.saccadeAmp ?? 1.0);
      dst.blinkCadence =
        typeof ov.blinkCadence === 'number' && Number.isFinite(ov.blinkCadence)
          ? clamp(ov.blinkCadence, 0.2, 3.0)
          : (def.blinkCadence ?? 1.0);
      dst.catchlight =
        typeof ov.catchlight === 'number' && Number.isFinite(ov.catchlight)
          ? clamp(ov.catchlight, 0.4, 2.0)
          : (def.catchlight ?? 1.0);
    } else {
      dst.pupilX = def.pupilX;
      dst.pupilY = def.pupilY;
      dst.eyelidClosure = def.eyelidClosure;
      dst.pupilDilation = def.pupilDilation ?? 1.0;
      dst.squint = def.squint ?? 0.0;
      dst.browHeight = def.browHeight ?? 0.0;
      dst.browArch = def.browArch ?? 0.0;
      dst.browTilt = def.browTilt ?? 0.0;
      dst.browPinch = def.browPinch ?? 0.0;
      dst.browLidCoupling = def.browLidCoupling;
      dst.saccadeAmp = def.saccadeAmp ?? 1.0;
      dst.blinkCadence = def.blinkCadence ?? 1.0;
      dst.catchlight = def.catchlight ?? 1.0;
    }
  }
}

export function getEmotionOcularMapping(expression: AvatarExpression): EmotionOcularMapping {
  return activeEmotionOcularMap[expression] ?? activeEmotionOcularMap.neutral;
}

export const EMOTION_IMPORT_ALIASES: Record<string, AvatarExpression> = {
  neutral: 'neutral',
  calm: 'neutral',
  idle: 'neutral',
  default: 'neutral',
  happy: 'happy',
  happiness: 'happy',
  cheerful: 'happy',
  joy: 'joy',
  joyful: 'joy',
  excited: 'excited',
  energy: 'energy',
  energetic: 'energy',
  playful: 'playful',
  surprise: 'surprise',
  surprised: 'surprise',
  shocked: 'shocked',
  sad: 'sad',
  sadness: 'sad',
  melancholy: 'sad',
  angry: 'angry',
  anger: 'angry',
  mad: 'angry',
  furious: 'angry',
  fatigued: 'fatigued',
  fatigue: 'fatigued',
  tired: 'fatigued',
  sleepy: 'fatigued',
  exhausted: 'fatigued',
  bored: 'bored',
  shy: 'shy',
  thoughtful: 'thoughtful',
  thinking: 'thoughtful',
  confused: 'confused',
  sarcastic: 'sarcastic',
  confident: 'confident',
  curious: 'curious',
  amused: 'amused',
  skeptical: 'skeptical',
  trust: 'trust',
  anxious: 'anxious',
  ashamed: 'ashamed',
  suspicious: 'suspicious',
};

export function parseEmotionOcularImportJson(input: string | unknown): EmotionOcularImportResult {
  let parsed: unknown = input;
  if (typeof input === 'string') {
    const trimmed = input.trim();
    if (!trimmed) {
      return { ok: false, map: {}, count: 0, warnings: [], error: 'JSON input is empty.' };
    }
    try {
      // Strip optional markdown code fence if pasted directly
      const unfenced = trimmed
        .replace(/^```(?:json)?\s*/i, '')
        .replace(/\s*```$/i, '')
        .trim();
      parsed = JSON.parse(unfenced);
    } catch (err) {
      return {
        ok: false,
        map: {},
        count: 0,
        warnings: [],
        error: err instanceof Error ? `Invalid JSON syntax: ${err.message}` : 'Invalid JSON syntax.',
      };
    }
  }

  if (!parsed || typeof parsed !== 'object') {
    return {
      ok: false,
      map: {},
      count: 0,
      warnings: [],
      error: 'JSON root must be an object or array of emotion entries.',
    };
  }

  const root = parsed as Record<string, unknown>;
  let transitionMs: number | undefined;
  const rawTransition = root.emotionTransitionMs ?? root.transitionMs;
  if (typeof rawTransition === 'number' && Number.isFinite(rawTransition)) {
    transitionMs = Math.round(clamp(rawTransition, 0, 1000));
  }

  let sourceCollection: unknown = parsed;
  if (!Array.isArray(parsed)) {
    if (root.emotionOcularMap && typeof root.emotionOcularMap === 'object') {
      sourceCollection = root.emotionOcularMap;
    } else if (root.mappings && typeof root.mappings === 'object') {
      sourceCollection = root.mappings;
    } else if (root.emotions && typeof root.emotions === 'object') {
      sourceCollection = root.emotions;
    }
  }

  const map: EmotionOcularConfigMap = {};
  const warnings: string[] = [];

  const applyEntry = (rawKey: string, rawObj: unknown) => {
    const trimmed = rawKey.trim().toLowerCase();
    if (!trimmed || trimmed === 'emotiontransitionms' || trimmed === 'transitionms' || trimmed === 'summary') {
      return;
    }
    const normalizedKey = (EMOTION_IMPORT_ALIASES[trimmed] ?? trimmed) as AvatarExpression;
    if (!rawObj || typeof rawObj !== 'object') {
      warnings.push(`Skipped "${rawKey}": entry must be an object`);
      return;
    }
    const rec = rawObj as Record<string, unknown>;
    const def = DEFAULT_EMOTION_OCULAR_MAP[normalizedKey] ?? DEFAULT_EMOTION_OCULAR_MAP.neutral;
    const px =
      normalizeScalarValue(
        rec.pupilX ?? rec.eyeballX ?? rec.eyeBallX ?? rec.gazeX ?? rec.x,
        -1,
        1
      ) ?? def.pupilX;
    const py =
      normalizeScalarValue(
        rec.pupilY ?? rec.eyeballY ?? rec.eyeBallY ?? rec.gazeY ?? rec.y,
        -1,
        1
      ) ?? def.pupilY;
    const cl =
      normalizeScalarValue(
        rec.eyelidClosure ?? rec.closure ?? rec.lidClosure,
        -0.35,
        1
      ) ?? def.eyelidClosure;
    const pd =
      normalizeScalarValue(
        rec.pupilDilation ?? rec.dilation ?? rec.pupilScale ?? rec.pupilSize,
        0.6,
        1.4
      ) ?? (def.pupilDilation ?? 1.0);
    const sq =
      normalizeScalarValue(
        rec.squint ?? rec.eyeSmile ?? rec.duchenneSquint ?? rec.cheekSquint,
        0,
        1.0
      ) ?? (def.squint ?? 0.0);
    const bh =
      normalizeScalarValue(
        rec.browHeight ?? rec.brow ?? rec.browRaise ?? rec.eyebrowHeight ?? rec.eyebrow,
        -1,
        1
      ) ?? (def.browHeight ?? 0.0);
    const ba =
      normalizeScalarValue(
        rec.browArch ?? rec.arch ?? rec.eyebrowArch,
        -1,
        1
      ) ?? (def.browArch ?? 0.0);
    const bt =
      normalizeScalarValue(
        rec.browTilt ?? rec.browSlant ?? rec.eyebrowTilt ?? rec.browSlope,
        -1,
        1
      ) ?? (def.browTilt ?? 0.0);
    const bp =
      normalizeScalarValue(
        rec.browPinch ?? rec.browFurrow ?? rec.glabellaPinch ?? rec.eyebrowPinch,
        0,
        1
      ) ?? (def.browPinch ?? 0.0);
    const sa =
      normalizeScalarValue(
        rec.saccadeAmp ?? rec.saccade ?? rec.jitter ?? rec.microSaccade ?? rec.gazeJitter,
        0.0,
        2.5
      ) ?? (def.saccadeAmp ?? 1.0);
    const bc =
      normalizeScalarValue(
        rec.blinkCadence ?? rec.blinkRate ?? rec.blinkFrequency ?? rec.blinks,
        0.2,
        3.0
      ) ?? (def.blinkCadence ?? 1.0);
    const cat =
      normalizeScalarValue(
        rec.catchlight ?? rec.catchlightBoost ?? rec.sparkle ?? rec.specular ?? rec.glisten,
        0.4,
        2.0
      ) ?? (def.catchlight ?? 1.0);
    const blc = normalizeScalarValue(
      rec.browLidCoupling ?? rec.browEyelidCoupling ?? rec.browMuscleCoupling,
      0,
      2.0
    );

    map[normalizedKey] = {
      pupilX: px,
      pupilY: py,
      eyelidClosure: cl,
      pupilDilation: pd,
      squint: sq,
      browHeight: bh,
      browArch: ba,
      browTilt: bt,
      browPinch: bp,
      ...(typeof blc === 'number' ? { browLidCoupling: blc } : {}),
      saccadeAmp: sa,
      blinkCadence: bc,
      catchlight: cat,
    };
  };

  if (Array.isArray(sourceCollection)) {
    for (let i = 0; i < sourceCollection.length; i++) {
      const item = sourceCollection[i];
      if (!item || typeof item !== 'object') continue;
      const rec = item as Record<string, unknown>;
      const emoName = typeof rec.emotion === 'string' ? rec.emotion : typeof rec.id === 'string' ? rec.id : '';
      if (!emoName) {
        warnings.push(`Skipped array item #${i + 1}: missing "emotion" field`);
        continue;
      }
      applyEntry(emoName, rec);
    }
  } else if (sourceCollection && typeof sourceCollection === 'object') {
    const entries = Object.entries(sourceCollection as Record<string, unknown>);
    for (let i = 0; i < entries.length; i++) {
      applyEntry(entries[i][0], entries[i][1]);
    }
  }

  const count = Object.keys(map).length;
  if (count === 0) {
    return {
      ok: false,
      map: {},
      transitionMs,
      count: 0,
      warnings,
      error: 'No valid emotion entries found. Expected keys like "neutral", "happy", "sad", "angry", "surprise", "fatigued".',
    };
  }

  return { ok: true, map, transitionMs, count, warnings };
}

export function serializeEmotionOcularConfigJson(
  overrides: EmotionOcularConfigMap,
  transitionMs: number,
  includeAllDefaults = false
): string {
  const keys = Array.from(
    new Set([
      ...(Object.keys(DEFAULT_EMOTION_OCULAR_MAP) as AvatarExpression[]),
      ...(Object.keys(overrides) as AvatarExpression[]),
    ])
  );
  const outMap: EmotionOcularConfigMap = {};
  for (let i = 0; i < keys.length; i++) {
    const k = keys[i];
    const def = DEFAULT_EMOTION_OCULAR_MAP[k] ?? DEFAULT_EMOTION_OCULAR_MAP.neutral;
    const src = overrides[k] ?? (includeAllDefaults ? def : undefined);
    if (src) {
      outMap[k] = {
        pupilX: src.pupilX,
        pupilY: src.pupilY,
        eyelidClosure: src.eyelidClosure,
        pupilDilation: src.pupilDilation ?? def.pupilDilation ?? 1.0,
        squint: src.squint ?? def.squint ?? 0.0,
        browHeight: src.browHeight ?? def.browHeight ?? 0.0,
        browArch: src.browArch ?? def.browArch ?? 0.0,
        browTilt: src.browTilt ?? def.browTilt ?? 0.0,
        browPinch: src.browPinch ?? def.browPinch ?? 0.0,
        ...(typeof src.browLidCoupling === 'number'
          ? { browLidCoupling: src.browLidCoupling }
          : {}),
        saccadeAmp: src.saccadeAmp ?? def.saccadeAmp ?? 1.0,
        blinkCadence: src.blinkCadence ?? def.blinkCadence ?? 1.0,
        catchlight: src.catchlight ?? def.catchlight ?? 1.0,
      };
    }
  }
  return JSON.stringify(
    {
      emotionTransitionMs: Math.round(clamp(transitionMs, 0, 1000)),
      emotionOcularMap: outMap,
    },
    null,
    2
  );
}

export function buildEmotionOcularPromptRules(options?: {
  scope?: 'core' | 'all';
  context?: string;
  rule?: string;
  subjectLabel?: string;
  subjectType?: 'human' | 'animal' | 'stylized';
  mouthStyle?: string;
  mouthPerspective?: { enabled: boolean; yawDeg: number; pitchDeg?: number } | null;
  currentMap?: EmotionOcularConfigMap;
  transitionMs?: number;
}): string {
  const scope = options?.scope ?? 'core';
  const targetEmotions: AvatarExpression[] =
    scope === 'all'
      ? (Object.keys(DEFAULT_EMOTION_OCULAR_MAP) as AvatarExpression[])
      : (['neutral', 'happy', 'sad', 'angry', 'surprise', 'fatigued'] as AvatarExpression[]);

  const contextPart = options?.context?.trim()
    ? options.context.trim()
    : 'Expressive conversational 2D portrait avatar.';

  const rulePart = options?.rule?.trim()
    ? options.rule.trim()
    : 'Differentiate each emotion clearly: happy squinting slightly up with warm catchlight; sad downcast gaze with heavy lids and tear film glisten; angry locked glare with lowered brow, constricted pupil and suppressed blinks; surprise widened aperture with dilated pupil; fatigued heavy sleepy lids and slow gaze; neutral centered at zero.';

  const baselineMap = options?.currentMap ?? {};
  const activeBaselineEntries: Record<string, EmotionOcularMapping> = {};
  for (const emo of targetEmotions) {
    activeBaselineEntries[emo] = baselineMap[emo] ?? DEFAULT_EMOTION_OCULAR_MAP[emo];
  }

  const persp = options?.mouthPerspective;
  const isSideProfile = Boolean(persp?.enabled) || Math.abs(persp?.yawDeg ?? 0) >= 12;
  const yawDeg = Math.round(persp?.yawDeg ?? 0);
  const ms = options?.mouthStyle ?? '';
  const isAnimal =
    options?.subjectType === 'animal' ||
    ms === 'cat' ||
    ms === 'muzzle' ||
    ms === 'bunny' ||
    ms === 'beak';

  const sideOcularNote = isSideProfile
    ? `\n## CRITICAL Side-Profile / 3/4 Angle Ocular Reminder (侧颜 / 斜侧面眼神专向提醒)\n- Active camera yaw: **${yawDeg > 0 ? `+${yawDeg}` : yawDeg}°** (${yawDeg < 0 ? 'facing viewer left' : yawDeg > 0 ? 'facing viewer right' : '3/4 turned'}). Keep \`neutral\` \`pupilX\` at \`0\` or tiny camera-facing micro-shift, and limit extreme horizontal \`pupilX\` toward the nose bridge/occluded far corner (keep within ±0.28 toward the nose side) so the iris never clips out of narrow foreshortened eye apertures.\n`
    : '';

  const animalOcularNote = isAnimal
    ? `\n## CRITICAL Animal Subject Ocular Reminder (动物眼神专向提醒)\n- Subject is non-human/animal (**${options?.subjectLabel || ms || 'animal'}**). Tune physiology to species behavior: alert dilated pupils (\`1.15–1.35\`) on \`surprise\`/\`curious\`, focused constricted slits/pupils (\`0.72–0.85\`) on \`angry\`/\`confident\`, snappy bird/feline saccades or calm slow mammalian blinks, and gentle \`browCoupling\` so fur/feather brow ridges remain natural.\n`
    : '';

  return `# 2D Avatar Facial Rig: Emotion to Ocular & Physiological Gaze Parameters Prompt

You are an expert character animator, facial rigger, biometric ocular specialist, and expression designer.
Generate precise numeric eyeball offset, eyelid closure, pupil dilation, squint, brow coupling, saccade dynamics, blink cadence, and corneal catchlight parameters for a 2D avatar lip-sync rig based on the character persona and rules below.
${sideOcularNote}${animalOcularNote}
## 1. Parameter Specifications & Coordinate System
- \`emotion\`:
  Must be one of the following exact keys (${targetEmotions.length} emotions):
  [${targetEmotions.map((e) => `"${e}"`).join(', ')}]

- \`pupilX\` (Horizontal Eyeball / Iris Offset):
  - Valid Range: -1.0 to 1.0 (typical natural subtle gaze: -0.35 to +0.35, dramatic glances up to ±0.75).
  - \`0.0\`: Perfectly centered horizontal gaze (looking straight into camera).
  - Negative values (\`-0.01\` to \`-1.0\`): Looking toward the VIEWER'S LEFT.
  - Positive values (\`+0.01\` to \`+1.0\`): Looking toward the VIEWER'S RIGHT.

- \`pupilY\` (Vertical Eyeball / Iris Offset):
  - Valid Range: -1.0 to 1.0 (typical natural range: -0.30 to +0.30).
  - \`0.0\`: Perfectly centered vertical eye level.
  - Positive values (\`+0.01\` to \`+1.0\`): Looking UP (e.g. smiling gaze, excited, thoughtful contemplation).
  - Negative values (\`-0.01\` to \`-1.0\`): Looking DOWN (e.g. sad downcast gaze, fatigued, shy glance).

- \`eyelidClosure\` (Eyelid Aperture & Closure Delta):
  - Valid Range: -0.35 to 1.0 (runtime emotion closure supports -0.26 wide-eye up to +0.62 heavy/squint lids while keeping full blink headroom).
  - \`0.0\`: Resting natural baseline eyelid opening.
  - Negative values (\`-0.05\` to \`-0.35\`): WIDENED eye aperture / alert / shocked (e.g. surprise: -0.22, shocked: -0.28).
  - Positive values (\`+0.10\` to \`+0.58\`): Crescent squint / heavy droopy lids (e.g. happy: 0.22, angry: 0.28, sad: 0.34, fatigued: 0.48, bored: 0.44).
  - \`1.0\`: Eyelids completely shut.
  - Note: Runtime layers realistic per-emotion dynamic eyeball choreography onto these baselines (e.g. side-eye/eye-roll for \`sarcastic\`/\`bored\`, shy downcast avert & peek-back for \`shy\`/\`ashamed\`, darting scans for \`anxious\`, upward recall holds for \`thoughtful\`, narrowed lateral checks for \`suspicious\`/\`skeptical\`, warm crinkle pulses for \`happy\`/\`joy\`, and drowsy micro-nodding half-blinks for \`fatigued\`/\`bored\`).

- \`pupilDilation\` (Sympathetic Arousal Pupil Scaling Multiplier):
  - Valid Range: 0.60 to 1.40 (default 1.0)
  - Dilated (\`1.15\` to \`1.35\`): Sympathetic nervous system activation, arousal, joy, surprise, interest, or attraction.
  - Constricted (\`0.75\` to \`0.88\`): Intense focused glare, skepticism, cold anger, or harsh light reaction.

- \`squint\` (Duchenne Orbicularis Oculi Lower-Lid Lift & Crescent AU6):
  - Valid Range: 0.0 to 1.0 (default 0.0)
  - \`0.0\`: Relaxed lower lid.
  - \`0.25\` to \`0.60\`: Warm genuine smiling eye-crinkle (AU6 Duchenne marker) or suspicious narrowing.

- \`browHeight\` (Emotional Eyebrow Coupling Offset):
  - Valid Range: -1.0 to 1.0 (default 0.0)
  - Positive (\`+0.15\` to \`+0.65\`): Frontalis activation raising brows (surprise, curiosity, awe).
  - Negative (\`-0.15\` to \`-0.65\`): Corrugator/depressor supercilii furrowing brows down (anger, sternness, sorrow).

- \`browArch\` (Emotional Eyebrow Mid-Peak Curvature):
  - Valid Range: -1.0 to 1.0 (default 0.0)
  - Positive (\`+0.25\` to \`+0.90\`): Raised mid-brow arch dome (surprise, curiosity, playful).
  - Negative (\`-0.20\` to \`-0.50\`): Flattened / compressed brow ridge (angry, suspicious, fatigued).

- \`browTilt\` (Emotional Eyebrow Inner-vs-Outer Slant):
  - Valid Range: -1.0 to 1.0 (default 0.0)
  - Negative (\`-0.30\` to \`-0.85\`): Oblique sad/worried brow (inner brow lifts up, outer tail drops down).
  - Positive (\`+0.30\` to \`+0.90\`): Fierce slanted V-brow (inner brow pulls down toward nose, outer tail lifts).

- \`browPinch\` (Emotional Glabella Corrugator Furrow Tension):
  - Valid Range: 0.0 to 1.0 (default 0.0)
  - Pulls inner eyebrow corners inward toward the nose bridge with supraorbital shadow.

- \`browLidCoupling\` (Optional Eyebrow-Eyelid Muscle Linkage Multiplier):
  - Valid Range: 0.0 to 2.0 (default 1.0)
  - \`1.0\`: Natural physiological linkage where raising brows widens upper lids and furrowing brows lowers the brow hood & narrows aperture.
  - \`1.3\` to \`1.8\`: Exaggerated expressive upper-face muscle linkage; \`0.0\`: decoupled.

- \`saccadeAmp\` (Micro-Saccade & Gaze Jitter Drift Multiplier):
  - Valid Range: 0.0 to 2.5 (default 1.0)
  - Low (\`0.1\` to \`0.4\`): Rigid, piercing locked stare (intense anger, stunned shock, profound sadness).
  - High (\`1.3\` to \`2.0\`): Restless exploratory searching, nervousness, rapid cognitive processing.

- \`blinkCadence\` (Spontaneous Blink Rate Frequency Multiplier):
  - Valid Range: 0.2 to 3.0 (default 1.0)
  - Suppressed (\`0.3\` to \`0.6\`): Shocked freeze, intense focus, intimidation glare.
  - Accelerated (\`1.3\` to \`2.2\`): Rapid nervous flutter, fatigue, distress, or animated excitement.

- \`catchlight\` (Corneal Specular Sparkle & Tear Glisten Multiplier):
  - Valid Range: 0.4 to 2.0 (default 1.0)
  - Sparkling / Glistening (\`1.2\` to \`1.6\`): Lively bright eyes, joyous sparkle, or emotional tear film glisten in sadness.
  - Dimmed / Flat (\`0.6\` to \`0.85\`): Tired, listless, vacant, or menacing gaze.

- \`emotionTransitionMs\` (Exponential Smoothing Ease Duration):
  - Value in milliseconds: 0 to 900 ms (typically 220 to 450 ms for smooth organic transitions).

## 2. Character Persona & Scene Context
Character / Subject: ${options?.subjectLabel || 'Portrait Avatar'}
Context: ${contextPart}

## 3. Custom Mapping Rules & Aesthetic Directives
${rulePart}

## 4. Current Default / Reference Baseline
\`\`\`json
${JSON.stringify({ emotionTransitionMs: options?.transitionMs ?? 320, emotionOcularMap: activeBaselineEntries }, null, 2)}
\`\`\`

## 5. Output Format Requirement
Respond strictly with valid, unadorned JSON matching this exact structure so it can be pasted directly into the application:

\`\`\`json
{
  "emotionTransitionMs": 320,
  "emotionOcularMap": {
${targetEmotions.map((e) => {
  const ent = activeBaselineEntries[e];
  return `    "${e}": {
      "pupilX": ${ent.pupilX.toFixed(2)},
      "pupilY": ${ent.pupilY.toFixed(2)},
      "eyelidClosure": ${ent.eyelidClosure.toFixed(2)},
      "pupilDilation": ${(ent.pupilDilation ?? 1.0).toFixed(2)},
      "squint": ${(ent.squint ?? 0.0).toFixed(2)},
      "browHeight": ${(ent.browHeight ?? 0.0).toFixed(2)},
      "browArch": ${(ent.browArch ?? 0.0).toFixed(2)},
      "browTilt": ${(ent.browTilt ?? 0.0).toFixed(2)},
      "browPinch": ${(ent.browPinch ?? 0.0).toFixed(2)},
      "browLidCoupling": ${(ent.browLidCoupling ?? 1.0).toFixed(2)},
      "saccadeAmp": ${(ent.saccadeAmp ?? 1.0).toFixed(2)},
      "blinkCadence": ${(ent.blinkCadence ?? 1.0).toFixed(2)},
      "catchlight": ${(ent.catchlight ?? 1.0).toFixed(2)}
    }`;
}).join(',\n')}
  }
}
\`\`\`
Round all numeric parameters to 2 decimal places. Ensure every specified emotion is included.`;
}
