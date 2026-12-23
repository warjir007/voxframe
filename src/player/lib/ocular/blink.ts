// Split from ocularExpression.ts (behaviour-preserving modularization): blink responsibility.
import { MicroSaccadeResult } from './types';
import { EMOTION_EYE_PROFILES } from './emotion';
import { clamp, hash01 } from './core';
import { AvatarExpression } from '../../../core/types';

export function evalBlinkEnvelope(
  tFromStart: number,
  totalDurSec: number,
  holdPeakFrac = 0.04
): number {
  if (tFromStart <= 0 || tFromStart >= totalDurSec || totalDurSec <= 0.02) return 0;
  const safeDur = Math.min(1.35, totalDurSec);
  // Canonical natural blink (ported from the local full-face-rig branch):
  // ~100ms fast close / 35ms hold / 175ms slow reopen, i.e. 32% / 11% / 57%
  // of a ~310ms cycle, with cosine ease on both the closing and opening ramps.
  // Fast snap-close and slower levator reopening are asymmetric, as in a real blink.
  const closeEnd = safeDur * 0.32;
  const holdEnd = closeEnd + safeDur * clamp(0.11 + holdPeakFrac, 0.06, 0.30);
  if (tFromStart < closeEnd) {
    const u = clamp(tFromStart / closeEnd, 0, 1);
    return (1 - Math.cos(Math.PI * u)) * 0.5;
  }
  if (tFromStart < holdEnd) {
    return 1.0;
  }
  const u = clamp((tFromStart - holdEnd) / Math.max(0.03, safeDur - holdEnd), 0, 1);
  return (1 + Math.cos(Math.PI * u)) * 0.5;
}

export const _blinkScratch = { left: 0, right: 0 };

/**
 * Natural emotion-calibrated blink scheduler with cadence modulation (zero allocations).
 */
export function computeNaturalBlinkInto(
  timeSec: number,
  expression: AvatarExpression,
  cadenceMultiplier = 1.0,
  out: { left: number; right: number } = _blinkScratch,
  pauseMs = 0,
  emphasis = false,
  speaking = false
): void {
  const profile = EMOTION_EYE_PROFILES[expression] ?? EMOTION_EYE_PROFILES.neutral;
  const effCadence = clamp(cadenceMultiplier, 0.2, 3.5);
  const slot = profile.blinkPeriodSec / effCadence;
  const baseIdx = Math.floor(timeSec / slot);
  let left = 0;
  let right = 0;
  const isSlow =
    expression === 'sad' ||
    expression === 'bored' ||
    expression === 'fatigued' ||
    expression === 'ashamed';
  const isWarm =
    expression === 'happy' ||
    expression === 'joy' ||
    expression === 'amused' ||
    expression === 'trust' ||
    expression === 'confident';
  const isJittery =
    expression === 'anxious' ||
    expression === 'shy' ||
    expression === 'confused';
  const isSharpAlert =
    expression === 'angry' ||
    expression === 'suspicious' ||
    expression === 'skeptical' ||
    expression === 'surprise' ||
    expression === 'shocked';
  const holdFrac = isSlow ? 0.24 : isWarm ? 0.16 : isSharpAlert ? 0.07 : 0.11;
  // Real speakers suppress blinks on stressed syllables and release them at
  // clause boundaries. Emphasis attenuates the periodic blink; the phrase-pause
  // path below adds a deliberate blink shortly after the voice drops out.
  const emphasisGate = emphasis ? 0.22 : 1.0;
  for (let c = baseIdx - 1; c <= baseIdx; c++) {
    if (c < 0) continue;
    const hash = hash01(c + 1.3);
    const hash2 = hash01(c * 17.3 + 5.1);
    const triggerTime = c * slot + slot * 0.45 + (hash - 0.5) * (slot * 0.24);
    const durJitter = 0.90 + hash2 * 0.20;
    const baseDur = isSlow
      ? profile.blinkDurSec + hash * 0.22
      : isWarm
        ? profile.blinkDurSec + 0.055 + hash * 0.04
        : isSharpAlert
          ? Math.max(0.14, profile.blinkDurSec * 0.88)
          : profile.blinkDurSec;
    const blinkDur = baseDur * durJitter;
    const peakAmp = (isSlow ? 1.0 : 0.96 + 0.04 * hash2) * emphasisGate;
    const lrDelay = 0.004 + hash2 * 0.005;

    const l = evalBlinkEnvelope(timeSec - triggerTime, blinkDur, holdFrac) * peakAmp;
    const r = evalBlinkEnvelope(timeSec - triggerTime - lrDelay, blinkDur, holdFrac) * peakAmp;
    if (l > left) left = l;
    if (r > right) right = r;

    // Occasional natural double-blink (more frequent for anxious/shy/confused, suppressed for slow/alert)
    const doubleThresh = isJittery ? 0.62 : isWarm ? 0.86 : 0.88;
    if (!isSlow && !isSharpAlert && hash2 > doubleThresh && slot > blinkDur * 2.15) {
      const secondStart = triggerTime + blinkDur * 0.88 + (isJittery ? 0.032 : 0.045);
      const secondDur = blinkDur * (isJittery ? 0.78 : 0.86);
      const l2 = evalBlinkEnvelope(timeSec - secondStart, secondDur, isJittery ? 0.06 : 0.08) * 0.96 * emphasisGate;
      const r2 = evalBlinkEnvelope(timeSec - secondStart - lrDelay, secondDur, isJittery ? 0.06 : 0.08) * 0.96 * emphasisGate;
      if (l2 > left) left = l2;
      if (r2 > right) right = r2;
    }

    // Drowsy micro-nodding half-blink between full blinks for fatigued/bored moods
    if (
      (expression === 'fatigued' || expression === 'bored') &&
      hash2 > 0.35 &&
      slot > 2.2
    ) {
      const microStart = triggerTime + slot * (0.44 + hash * 0.14);
      const microDur = 0.52 + hash2 * 0.30;
      const microPeak = (expression === 'fatigued' ? 0.68 : 0.50) * emphasisGate;
      const ml = evalBlinkEnvelope(timeSec - microStart, microDur, 0.28) * microPeak;
      const mr = evalBlinkEnvelope(timeSec - microStart - lrDelay * 1.4, microDur, 0.28) * microPeak;
      if (ml > left) left = ml;
      if (mr > right) right = mr;
    }
  }

  // Phrase-boundary blink: trigger once per pause (~120ms after voice drops),
  // keyed by pause onset so the envelope stays stable as the pause grows.
  if (!speaking && !emphasis && pauseMs >= 220 && pauseMs <= 1500) {
    const pauseStartSec = timeSec - pauseMs / 1000;
    const bucket = Math.floor(pauseStartSec * 2.6);
    const h = hash01(bucket * 19.7 + 3.1);
    const h2 = hash01(bucket * 5.3 + 11.9);
    const triggerTime = pauseStartSec + Math.min(pauseMs / 1000 * 0.5, 0.10 + h * 0.10);
    const blinkDur = (isSlow ? profile.blinkDurSec + 0.12 : isWarm ? profile.blinkDurSec + 0.05 : profile.blinkDurSec) * (0.92 + h2 * 0.16);
    const lrDelay = 0.004 + h2 * 0.005;
    const l = evalBlinkEnvelope(timeSec - triggerTime, blinkDur, holdFrac);
    const r = evalBlinkEnvelope(timeSec - triggerTime - lrDelay, blinkDur, holdFrac);
    if (l > left) left = l;
    if (r > right) right = r;
  }

  out.left = left;
  out.right = right;
}

/**
 * C2-continuous, zero-allocation deterministic pose-episode wanderer with hold plateaus.
 * Returns values in [-1, 1] with natural occasional returns toward center.
 */
export function sampleWanderEpisode(
  timeSec: number,
  slotSec: number,
  moveFrac: number,
  seedA: number,
  seedB: number,
  centerBias = 0.28
): number {
  const safeSlot = Math.max(0.4, slotSec);
  const slotIdx = Math.floor(timeSec / safeSlot);
  const localFrac = (timeSec - slotIdx * safeSlot) / safeSlot;

  const evalSlotTarget = (idx: number): number => {
    const h = hash01(idx * seedA + seedB);
    if (h < centerBias) {
      return (h / Math.max(0.01, centerBias) - 0.5) * 0.22;
    }
    const norm = (h - centerBias) / Math.max(0.01, 1 - centerBias);
    return norm * 2 - 1;
  };

  const currTarget = evalSlotTarget(slotIdx);
  if (localFrac >= moveFrac) {
    return currTarget;
  }
  const prevTarget = evalSlotTarget(slotIdx - 1);
  const u = clamp(localFrac / Math.max(0.05, moveFrac), 0, 1);
  const s = u * u * u * (u * (u * 6 - 15) + 10);
  return prevTarget + (currTarget - prevTarget) * s;
}

export const _microSaccadeScratch: MicroSaccadeResult = {
  x: 0,
  y: 0,
  isJump: false,
  tremorAmp: 0,
  staticGazeDuration: 0,
};

/**
 * Deterministic fixation / micro-saccade generator.
 *
 * Real gaze is not a smooth sine: the eyes hold a fixation for a few hundred
 * milliseconds, jump 10-40 arcminutes in ~25ms, then hold again with a tiny
 * physiological tremor. Each slot has a hashed target and a hashed trigger
 * time, so the motion is organic but perfectly reproducible for export.
 */
export function computeMicroSaccadeInto(
  timeSec: number,
  isStaticGaze = false,
  staticHoldSec = 0.5,
  intensity = 1.0,
  out: MicroSaccadeResult = _microSaccadeScratch
): MicroSaccadeResult {
  const t = Math.max(0, timeSec);
  const amp = clamp(intensity, 0, 3);
  const holdSec = isStaticGaze
    ? clamp(staticHoldSec, 0.3, 2.4)
    : 0.62 + hash01(7.7) * 0.55;
  const slotSec = Math.max(0.12, holdSec + 0.05);
  const idx = Math.floor(t / slotSec);

  // Evaluate the current slot and its immediate neighbours so a jump that
  // starts near a slot boundary still renders on both sides of the seam.
  let x = 0;
  let y = 0;
  let isJump = false;
  let sinceLast = slotSec;

  for (let c = idx - 1; c <= idx; c++) {
    if (c < 0) continue;
    const hx = hash01(c * 13.17 + 2.3);
    const hy = hash01(c * 31.71 + 9.4);
    const ht = hash01(c * 7.13 + 17.8);
    const trigger = c * slotSec + holdSec * (0.55 + ht * 0.35);
    const jumpDur = 0.022 + hash01(c * 3.91 + 5.2) * 0.014;
    const elapsed = t - trigger;

    if (elapsed >= 0 && elapsed <= jumpDur) {
      const u = clamp(elapsed / jumpDur, 0, 1);
      const e = u * u * u * (u * (u * 6 - 15) + 10); // C2 quintic saccade profile
      const range = (isStaticGaze ? 0.010 : 0.030) * amp;
      x = ((hx - 0.5) * 2 * range) * e;
      y = ((hy - 0.5) * 2 * range * 0.7) * e;
      isJump = true;
      sinceLast = 0;
    } else if (elapsed > jumpDur) {
      sinceLast = Math.min(sinceLast, elapsed);
    }
  }

  // Fixation micro-tremor: tiny high-frequency noise, suppressed during a jump.
  const tremorAmp = (isStaticGaze ? 0.0012 : 0.0024) * amp;
  const tremorX = Math.sin(t * 47.3 + 1.7) * tremorAmp;
  const tremorY = Math.cos(t * 41.9 + 0.4) * tremorAmp * 0.8;

  out.x = x + (isJump ? 0 : tremorX);
  out.y = y + (isJump ? 0 : tremorY);
  out.isJump = isJump;
  out.tremorAmp = isJump ? 0 : tremorAmp;
  out.staticGazeDuration = sinceLast;
  return out;
}

export function computeMicroSaccade(
  timeSec: number,
  isStaticGaze = false,
  staticHoldSec = 0.5,
  intensity = 1.0
): MicroSaccadeResult {
  return computeMicroSaccadeInto(timeSec, isStaticGaze, staticHoldSec, intensity, {
    x: 0,
    y: 0,
    isJump: false,
    tremorAmp: 0,
    staticGazeDuration: 0,
  });
}
