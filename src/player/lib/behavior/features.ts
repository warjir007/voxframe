// Two-channel audio features (plan §3).
//
// User channel: onset = rms > noiseFloor * 2.5 sustained 40 ms; voiced
// release threshold noiseFloor * 1.8 (hysteresis, no chattering). The
// noise floor itself is owned by the render loop (micNoiseFloorRef) and
// passed in. Agent channel is derived from the generated timeline /
// mouth openness, and agentAhead reads the timeline 200 ms forward.
// Pitch by autocorrelation over 70-400 Hz; low confidence returns null.

import type { AudioFeat } from './types';

export const SILENT_FEAT: AudioFeat = {
  rms: 0, pitch: null, voiced: false, pauseMs: 0, onset: false,
};

export class UserFeatureTracker {
  private voiced = false;
  private aboveSinceMs = -1;
  private lastVoicedMs = -1;
  private feat: AudioFeat = { ...SILENT_FEAT };

  /**
   * Feed one frame of microphone rms. Returns the (reused) feature object.
   * `pitch` may be supplied by the caller's analyser; null when unknown.
   */
  update(rms: number, noiseFloor: number, nowMs: number, pitch: number | null = null): AudioFeat {
    const floor = Math.max(0.0005, noiseFloor);
    let onset = false;
    if (!this.voiced) {
      if (rms > floor * 2.5) {
        if (this.aboveSinceMs < 0) this.aboveSinceMs = nowMs;
        if (nowMs - this.aboveSinceMs >= 40) {
          this.voiced = true;
          onset = true;
          this.aboveSinceMs = -1;
        }
      } else {
        this.aboveSinceMs = -1;
      }
    } else if (rms < floor * 1.8) {
      this.voiced = false;
    }
    if (this.voiced) this.lastVoicedMs = nowMs;
    this.feat.rms = rms;
    this.feat.pitch = this.voiced ? pitch : null;
    this.feat.voiced = this.voiced;
    this.feat.pauseMs = this.lastVoicedMs < 0 ? 0 : Math.max(0, nowMs - this.lastVoicedMs);
    this.feat.onset = onset;
    return this.feat;
  }

  reset(): void {
    this.voiced = false;
    this.aboveSinceMs = -1;
    this.lastVoicedMs = -1;
    Object.assign(this.feat, SILENT_FEAT);
  }
}

/** Agent feature from mouth openness / volume (timeline-driven voice). */
export function agentFeature(
  openness: number,
  volumeDb: number,
  pauseMs: number,
  pitch: number | null,
  out: AudioFeat,
): AudioFeat {
  out.rms = Math.max(0, Math.min(1, (volumeDb + 60) / 60)) * Math.max(0.15, openness);
  out.voiced = openness > 0.05 || volumeDb > -44;
  out.pauseMs = out.voiced ? 0 : pauseMs;
  out.pitch = out.voiced && pitch && pitch >= 70 && pitch <= 400 ? pitch : null;
  out.onset = false; // agent onsets are scheduled, not detected
  return out;
}

/**
 * Autocorrelation pitch, 70-400 Hz. Returns null on low confidence.
 * `samples` is a time-domain frame; stride keeps it cheap per frame.
 */
export function estimatePitch(samples: Float32Array, sampleRate: number): number | null {
  const minLag = Math.max(2, Math.floor(sampleRate / 400));
  const maxLag = Math.min(samples.length - 2, Math.ceil(sampleRate / 70));
  if (maxLag <= minLag) return null;
  let energy = 0;
  for (let i = 0; i < samples.length; i += 2) energy += samples[i] * samples[i];
  if (energy < 1e-6) return null;
  let bestLag = -1;
  let bestCorr = 0;
  for (let lag = minLag; lag <= maxLag; lag++) {
    let dot = 0;
    let e0 = 0;
    let e1 = 0;
    const lim = samples.length - lag;
    for (let j = 0; j < lim; j += 2) {
      const a = samples[j];
      const b = samples[j + lag];
      dot += a * b;
      e0 += a * a;
      e1 += b * b;
    }
    const denom = Math.sqrt(e0 * e1);
    if (denom <= 1e-9) continue;
    const corr = dot / denom;
    if (corr > bestCorr) {
      bestCorr = corr;
      bestLag = lag;
    }
  }
  if (bestLag < 0 || bestCorr < 0.55) return null;
  const hz = sampleRate / bestLag;
  return hz >= 70 && hz <= 400 ? hz : null;
}
