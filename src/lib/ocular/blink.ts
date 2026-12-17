// Split from ocularExpression.ts (behaviour-preserving modularization): blink responsibility.
import { MicroSaccadeResult } from './types';
import { EMOTION_EYE_PROFILES } from './emotion';
import { clamp, hash01 } from './core';
import { AvatarExpression } from '../../types';

export function evalBlinkEnvelope(
  tFromStart: number,
  totalDurSec: number,
  holdPeakFrac = 0.14
): number {
  if (tFromStart <= 0 || tFromStart >= totalDurSec || totalDurSec <= 0.02) return 0;
  const safeDur = Math.min(1.35, totalDurSec);
  // Real orbicularis oculi snap closes faster (~25% of cycle) than levator reopening (~63%)
  const closeEnd = safeDur * 0.25;
  const holdEnd = safeDur * clamp(0.25 + holdPeakFrac * 0.78, 0.30, 0.48);
  if (tFromStart < closeEnd) {
    const u = clamp(tFromStart / closeEnd, 0, 1);
    const smooth = u * u * (3 - 2 * u);
    // Rapid acceleration with soft cushioned contact as upper lid meets lower lid
    return 1 - Math.pow(1 - smooth, 1.85);
  }
  if (tFromStart < holdEnd) {
    return 1.0;
  }
  const u = clamp((tFromStart - holdEnd) / Math.max(0.03, safeDur - holdEnd), 0, 1);
  // Brisk initial levator lift followed by gentle asymptotic settling near open resting lid
  const lift = u * u * (3 - 2 * u);
  return Math.pow(1 - lift, 1.45);
}

export const _blinkScratch = { left: 0, right: 0 };

/**
 * Natural emotion-calibrated blink scheduler with cadence modulation (zero allocations).
 */
export function computeNaturalBlinkInto(
  timeSec: number,
  expression: AvatarExpression,
  cadenceMultiplier = 1.0,
  out: { left: number; right: number } = _blinkScratch
): void {
  const profile = EMOTION_EYE_PROFILES[expression] ?? EMOTION_EYE_PROFILES.neutral;
  const effCadence = clamp(cadenceMultiplier, 0.2, 3.5);
  const slot = profile.blinkPeriodSec / effCadence;
  const baseIdx = Math.floor(timeSec / slot);
  let left = 0;
  let right = 0;
  const isSlow = expression === 'sad' || expression === 'bored' || expression === 'fatigued';
  const holdFrac = isSlow ? 0.20 : 0.11;
  for (let c = baseIdx - 1; c <= baseIdx; c++) {
    if (c < 0) continue;
    const hash = hash01(c + 1.3);
    const hash2 = hash01(c * 17.3 + 5.1);
    const triggerTime = c * slot + slot * 0.45 + (hash - 0.5) * (slot * 0.24);
    const durJitter = 0.90 + hash2 * 0.20;
    const blinkDur = (isSlow ? profile.blinkDurSec + hash * 0.18 : profile.blinkDurSec) * durJitter;
    const peakAmp = isSlow ? 1.0 : 0.96 + 0.04 * hash2;
    const lrDelay = 0.004 + hash2 * 0.005;

    const l = evalBlinkEnvelope(timeSec - triggerTime, blinkDur, holdFrac) * peakAmp;
    const r = evalBlinkEnvelope(timeSec - triggerTime - lrDelay, blinkDur, holdFrac) * peakAmp;
    if (l > left) left = l;
    if (r > right) right = r;

    // Occasional natural double-blink (~12% of active conversational/alert blinks)
    if (!isSlow && hash2 > 0.88 && slot > blinkDur * 2.2) {
      const secondStart = triggerTime + blinkDur * 0.90 + 0.045;
      const secondDur = blinkDur * 0.86;
      const l2 = evalBlinkEnvelope(timeSec - secondStart, secondDur, 0.08) * 0.95;
      const r2 = evalBlinkEnvelope(timeSec - secondStart - lrDelay, secondDur, 0.08) * 0.95;
      if (l2 > left) left = l2;
      if (r2 > right) right = r2;
    }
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

export function computeMicroSaccade(
  timeSec: number,
  _isStaticGaze = false,
  _staticHoldSec = 0.5,
  _intensity = 1.0
): MicroSaccadeResult {
  const driftX = Math.sin(timeSec / 0.9) * 0.012 + Math.sin(timeSec * 2.3 + 0.7) * 0.003;
  const driftY = Math.cos(timeSec / 1.1) * 0.008 + Math.cos(timeSec * 1.9 + 1.4) * 0.002;
  return { x: driftX, y: driftY, isJump: false, tremorAmp: 0, staticGazeDuration: 0 };
}
