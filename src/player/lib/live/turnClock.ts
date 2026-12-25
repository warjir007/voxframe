// Turn clock: word-level emotion sync + realtime lip sync for Gemini Live
// (speech-synced emotion plan). Records each scheduled audio chunk and the
// transcript received so far, assigns text spans to future chunks and fuses
// phonemes into their timelines (applyPhonemesToAudioTimeline), and times
// emotion cues to the word they belong to instead of firing on arrival.
//
// Pure logic: audio timelines are opaque values transformed by an injected
// apply function, so assignment/timing is unit-testable without WebAudio.
import type { AvatarExpression } from '../../../core/types';

/** Playback cushion for the first chunk of a turn so transcript/tool
 *  messages arriving just after audio can still be assigned before it plays. */
export const LIVE_START_CUSHION_SEC = 0.25;
/** Emotion cues fire this early so the 200 ms attack lands on the word. */
export const CUE_LEAD_SEC = 0.15;
/** Minimum spacing between timed emotion switches. */
export const CUE_MIN_INTERVAL_SEC = 0.6;

export interface TurnChunk<T = unknown> {
  start: number; // audio-clock seconds
  end: number;
  voicedSec: number;
  timeline: T;
  unitFrom?: number;
  unitTo?: number;
  text?: string;
  source: 'pending' | 'phoneme' | 'acoustic';
}

export interface EmotionCue {
  atUnit: number;
  expr: AvatarExpression;
  intensity: number;
  fired: boolean;
  /** Audio-clock trigger time once its unit is assigned to a chunk. */
  atTime?: number;
  marker?: unknown;
  headGesture?: string;
  gestureDelayMs?: number;
}

const CJK = /[\u3400-\u9fff\uf900-\ufaff]/;
const SENTENCE_END = /[。！？.!?…]/;

/** Pronunciation units: one CJK char = 1, English by estimated syllables,
 *  punctuation counts as a pause unit. Returns unit start offsets. */
export function unitOffsets(text: string): number[] {
  const offs: number[] = [];
  let i = 0;
  while (i < text.length) {
    const ch = text[i];
    if (/\s/.test(ch)) { i++; continue; }
    if (CJK.test(ch) || SENTENCE_END.test(ch) || /[，、；：,;:]/.test(ch)) {
      offs.push(i); i++; continue;
    }
    if (/[A-Za-z']/.test(ch)) {
      let j = i;
      while (j < text.length && /[A-Za-z']/.test(text[j])) j++;
      const word = text.slice(i, j).toLowerCase();
      const syll = Math.max(1, (word.match(/[aeiouy]+/g) || []).length - (/e$/.test(word) && word.length > 2 ? 1 : 0));
      for (let k = 0; k < syll; k++) offs.push(i + Math.floor((j - i) * k / syll));
      i = j; continue;
    }
    i++;
  }
  return offs;
}

export function countUnits(text: string): number {
  return unitOffsets(text).length;
}

/** Take up to n units starting at unit `from`. complete=false when the
 *  transcript has not arrived far enough yet. */
export function takeUnits(text: string, from: number, n: number): { text: string; units: number; complete: boolean } {
  const offs = unitOffsets(text);
  if (from >= offs.length) return { text: '', units: 0, complete: false };
  const avail = offs.length - from;
  const take = Math.min(n, avail);
  const start = offs[from];
  const end = from + take < offs.length ? offs[from + take] : text.length;
  return { text: text.slice(start, end), units: take, complete: avail >= n };
}

/** Map external emotion labels onto the 24-expression set (disgust/fear
 *  have no native slot yet; nearest neighbours per plan §现状). */
export function mapEmotionLabel(label: string): AvatarExpression | null {
  const m: Record<string, AvatarExpression> = {
    disgust: 'sarcastic', disgusted: 'sarcastic', fear: 'anxious', afraid: 'anxious',
    scared: 'shocked', concern: 'thoughtful', concerned: 'thoughtful',
    joy: 'joy', happy: 'happy', sad: 'sad', angry: 'angry', surprise: 'surprise',
    curious: 'curious', shy: 'shy', neutral: 'neutral',
  };
  return m[label.toLowerCase()] ?? null;
}

/** Parse ElevenLabs inline [表情:强度] markers; returns cleaned text + cues
 *  positioned by unit offset in the cleaned text. */
export function parseInlineEmotionMarkers(text: string): { clean: string; cues: Array<{ atUnit: number; expr: AvatarExpression; intensity: number }> } {
  const cues: Array<{ atUnit: number; expr: AvatarExpression; intensity: number }> = [];
  let clean = '';
  const re = /\[([^\]:：]{1,16})[:：]\s*([0-9.]+)\]/g;
  let last = 0; let m: RegExpExecArray | null;
  const zh: Record<string, AvatarExpression> = {
    开心: 'happy', 高兴: 'happy', 喜悦: 'joy', 惊讶: 'surprise', 难过: 'sad', 悲伤: 'sad',
    生气: 'angry', 愤怒: 'angry', 好奇: 'curious', 害羞: 'shy', 思考: 'thoughtful',
    厌恶: 'sarcastic', 害怕: 'anxious', 恐惧: 'anxious', 平静: 'neutral', 中性: 'neutral',
  };
  while ((m = re.exec(text))) {
    clean += text.slice(last, m.index);
    const expr = zh[m[1].trim()] ?? mapEmotionLabel(m[1].trim());
    if (expr) cues.push({ atUnit: countUnits(clean), expr, intensity: Math.max(0, Math.min(1, parseFloat(m[2]) || 0.6)) });
    last = m.index + m[0].length;
  }
  clean += text.slice(last);
  return { clean, cues };
}

export class TurnClock<T = unknown> {
  id = 0;
  chunks: TurnChunk<T>[] = [];
  text = '';
  assigned = 0; // units assigned to chunks (or skipped as acoustic)
  secPerUnit = 0.22;
  cues: EmotionCue[] = [];
  private lastCueFireAt = -Infinity;
  private turnVoicedSec = 0;
  private turnUnits = 0;

  beginTurn(): number {
    this.id++;
    this.chunks = []; this.text = ''; this.assigned = 0; this.cues = [];
    this.turnVoicedSec = 0; this.turnUnits = 0;
    return this.id;
  }

  addText(fragment: string): void {
    if (!fragment) return;
    if (/[A-Za-z]$/.test(this.text) && /^[A-Za-z]/.test(fragment)) this.text += ' ';
    this.text += fragment;
    if (/[\u3400-\u9fff]/.test(fragment) && this.secPerUnit === 0.19) this.secPerUnit = 0.22;
    else if (!/[\u3400-\u9fff]/.test(this.text) && this.text.length > 8) this.secPerUnit = 0.19;
  }

  get receivedUnits(): number { return countUnits(this.text); }

  addChunk(start: number, end: number, voicedSec: number, timeline: T): TurnChunk<T> {
    const c: TurnChunk<T> = { start, end, voicedSec: Math.max(0.01, voicedSec), timeline, source: 'pending' };
    this.chunks.push(c);
    return c;
  }

  /** Assign transcript spans to future chunks and fuse phonemes.
   *  Short chunks merge: assignment waits until a run of pending chunks
   *  totals >=0.4 s voiced (or a sentence end is in the text), so
   *  applyPhonemesToAudioTimeline sees a usable span; the merged span is
   *  applied per chunk proportionally. Late text: chunk keeps acoustic
   *  timeline and the pointer advances by estimate so drift cannot pile up. */
  assign(now: number, apply: (timeline: T, text: string) => T): void {
    let i = 0;
    while (i < this.chunks.length) {
      const c = this.chunks[i];
      if (c.source !== 'pending') { i++; continue; }
      if (c.start <= now + 0.03) {
        // Already playing: acoustic, advance pointer by estimate.
        const n = Math.max(1, Math.round(c.voicedSec / this.secPerUnit));
        c.unitFrom = this.assigned; c.unitTo = this.assigned + n;
        this.assigned += n; c.source = 'acoustic';
        this.resolveCueTimes();
        i++; continue;
      }
      // Merge run of pending future chunks up to ~0.8 s voiced.
      let j = i; let voiced = 0;
      while (j < this.chunks.length && this.chunks[j].source === 'pending' && voiced < 0.8) {
        voiced += this.chunks[j].voicedSec; j++;
        if (voiced >= 0.4) break;
      }
      const n = Math.max(1, Math.round(voiced / this.secPerUnit));
      const piece = takeUnits(this.text, this.assigned, n);
      const sentenceDone = SENTENCE_END.test(this.text.slice(unitOffsets(this.text)[this.assigned] ?? this.text.length));
      if (!piece.complete && !sentenceDone && piece.units === 0) break; // text not arrived
      if (!piece.complete && !sentenceDone && c.start > now + 0.35) break; // wait for more text
      if (piece.units === 0) {
        // No text for this span and it starts soon: acoustic + advance.
        for (let k = i; k < j; k++) {
          const cc = this.chunks[k];
          const cn = Math.max(1, Math.round(cc.voicedSec / this.secPerUnit));
          cc.unitFrom = this.assigned; cc.unitTo = this.assigned + cn;
          this.assigned += cn; cc.source = 'acoustic';
        }
        this.resolveCueTimes();
        i = j; continue;
      }
      // Distribute piece units across merged chunks by voiced share.
      let unitCursor = this.assigned;
      for (let k = i; k < j; k++) {
        const cc = this.chunks[k];
        const share = k === j - 1
          ? this.assigned + piece.units - unitCursor
          : Math.max(1, Math.round(piece.units * cc.voicedSec / voiced));
        const sub = takeUnits(this.text, unitCursor, share);
        cc.unitFrom = unitCursor; cc.unitTo = unitCursor + sub.units;
        cc.text = sub.text;
        if (sub.text.trim()) {
          cc.timeline = apply(cc.timeline, sub.text);
          cc.source = 'phoneme';
        } else cc.source = 'acoustic';
        unitCursor += sub.units;
        this.turnVoicedSec += cc.voicedSec;
        this.turnUnits += sub.units;
      }
      this.assigned = unitCursor;
      // Sentence end / long silence: realign pointer to just past the
      // sentence terminator so accumulated estimate error resets.
      if (sentenceDone) {
        const offs = unitOffsets(this.text);
        for (let u = this.assigned; u < offs.length; u++) {
          if (SENTENCE_END.test(this.text[offs[u]])) { this.assigned = u + 1; break; }
          if (u - this.assigned > 2) break;
        }
      }
      this.resolveCueTimes();
      i = j;
    }
  }

  addCue(expr: AvatarExpression, intensity: number, extra?: Partial<EmotionCue>): EmotionCue {
    const cue: EmotionCue = { atUnit: this.receivedUnits, expr, intensity, fired: false, ...extra };
    this.cues.push(cue);
    this.resolveCueTimes();
    return cue;
  }

  private resolveCueTimes(): void {
    for (const cue of this.cues) {
      if (cue.fired || cue.atTime !== undefined) continue;
      for (const c of this.chunks) {
        if (c.unitFrom === undefined || c.unitTo === undefined) continue;
        if (cue.atUnit >= c.unitFrom && cue.atUnit <= c.unitTo) {
          const span = Math.max(1, c.unitTo - c.unitFrom);
          cue.atTime = c.start + ((cue.atUnit - c.unitFrom) / span) * (c.end - c.start);
          break;
        }
      }
    }
  }

  /** Cues due at audio-clock `now` (fired CUE_LEAD_SEC early, min interval
   *  enforced; a cue whose moment already passed fires immediately). */
  dueCues(now: number): EmotionCue[] {
    const out: EmotionCue[] = [];
    for (const cue of this.cues) {
      if (cue.fired) continue;
      const t = cue.atTime;
      const due = t === undefined
        ? cue.atUnit <= this.assigned // position already played/assigned past
        : now >= t - CUE_LEAD_SEC;
      if (!due) continue;
      if (now - this.lastCueFireAt < CUE_MIN_INTERVAL_SEC && out.length === 0 && t !== undefined && now < t) continue;
      cue.fired = true;
      this.lastCueFireAt = now;
      out.push(cue);
    }
    return out;
  }

  /** Immediate instruction (manual/interrupt) clears pending timed cues. */
  clearPendingCues(): void {
    for (const cue of this.cues) cue.fired = true;
  }

  interrupt(): void {
    this.beginTurn();
  }

  /** Turn finished and audio drained: fold observed rate into secPerUnit. */
  complete(): void {
    if (this.turnUnits >= 4 && this.turnVoicedSec > 0.3) {
      const observed = this.turnVoicedSec / this.turnUnits;
      if (observed > 0.05 && observed < 0.8) {
        this.secPerUnit = this.secPerUnit * 0.7 + observed * 0.3;
      }
    }
    this.beginTurn();
  }

  debugSnapshot(now: number): string {
    const lines = this.chunks.slice(-6).map((c) =>
      `${c.start.toFixed(2)}-${c.end.toFixed(2)}s ${c.source} units ${c.unitFrom ?? '?'}..${c.unitTo ?? '?'} ${JSON.stringify(c.text ?? '')}`);
    const pending = this.cues.filter((c) => !c.fired)
      .map((c) => `${c.expr}@unit${c.atUnit}${c.atTime !== undefined ? ' t=' + c.atTime.toFixed(2) : ''}`);
    const phonemeChunks = this.chunks.filter((c) => c.source === 'phoneme').length;
    const decided = this.chunks.filter((c) => c.source !== 'pending').length;
    return [
      `turn ${this.id} now=${now.toFixed(2)} secPerUnit=${this.secPerUnit.toFixed(3)} assigned=${this.assigned}/${this.receivedUnits}`,
      `phoneme chunks ${phonemeChunks}/${decided}`,
      ...lines,
      pending.length ? `pending cues: ${pending.join(', ')}` : 'pending cues: none',
    ].join('\n');
  }
}

/** Shared instance for the live call (one call at a time). */
export const liveTurnClock = new TurnClock<any>();
