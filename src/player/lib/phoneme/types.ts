import type { VisemeEdgeAnchors } from '../../../core/types';

// Split from phonemeVisemes.ts (behaviour-preserving modularization): types responsibility.
export interface PhonemeViseme {
  openness: number;          // 0..1
  spread: number;            // -1..1 (-1 pursed .. +1 retracted)
  roundness: number;         // 0..1
  tongueLift: number;        // 0..1 (0 = flat on floor, 1 = tip touching alveolar ridge/upper teeth)
  tongueCurl?: number;       // 0..1 retroflex backward curl (zh/ch/sh/r/er)
  tongueBlade?: number;      // 0..1 palatal dorsal/blade arch (j/q/x/i/y)
  tongueProtrusion?: number; // 0..1 gentle interdental tip forward (th only; 0 otherwise)
  tongueRetract?: number;    // 0..1 pharyngeal root retraction
  teethGap?: number;         // 0..1 vertical upper/lower teeth separation (default openness*0.8)
  tongueBack?: number;       // 0..1 tongue-root/dorsum raise for g/k/h/-ng/u (default 0)
  lipPress: number;          // 0..1 bilabial B/P/M complete seal compression
  labiodental?: number;      // 0..1 lower lip gently tucked against upper teeth (F/V/PH)
  cornerLift?: number;       // -0.5..+0.5 fine commissure corner raise/lower
  jawDrop?: number;          // 0.5..1.5 mandibular jaw drop multiplier
  holdRatio?: number;        // 0.0..0.85 plateau hold ratio
  transitionRatio?: number;  // 0.1..0.9 blend speed
  minDurationMs?: number;    // 0..300ms minimum duration floor
  soundSensitivity?: number; // ~0.12..1.80 dynamic per-sound sensitivity multiplier
  weight: number;            // relative duration weight inside a word
  isCustom?: boolean;        // true when user modified or added this phoneme relative to built-in presets
  customMix?: number;        // 0..1 interpolated weight of user customization for audio-timeline fusion
  edgeAnchors?: VisemeEdgeAnchors; // optional per-phoneme sculpted lip-edge anchor offsets
  // Zero-allocation scratch fields filled during interpolation for real-time speech blending
  edgeA?: VisemeEdgeAnchors;
  edgeWA?: number;
  edgeB?: VisemeEdgeAnchors;
  edgeWB?: number;
}

export interface WordVisemeEntry {
  charStart: number;
  charEnd: number;
  text: string;
  visemes: PhonemeViseme[];
  wordGain?: number;         // dynamic word/syllable prominence multiplier
  estDurationSec: number;
  pauseAfterSec: number;
  startSec: number; // cumulative fallback timestamp
}

export interface SpeechVisemeSchedule {
  words: WordVisemeEntry[];
  totalDurationSec: number;
}

export interface SpeechPlaybackTracker {
  active: boolean;
  startMs: number;
  lastBoundaryMs: number;
  hasReceivedBoundary: boolean;
  currentWordIdx: number;
  wordStartMs: number;
  observedSpeedScale: number; // 0.25..1.85 (>1 = faster, 0.25 = slow-mo inspection)
  schedule: SpeechVisemeSchedule | null;
}

// ============================================================================
// 1. MANDARIN PINYIN INITIAL + FINAL PHONEME ENGINE
// ============================================================================
