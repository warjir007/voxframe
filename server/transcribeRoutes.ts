// POST /api/transcribe-subtitles route.
// Split verbatim from server.ts (behaviour-preserving modularization).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { ServerContext } from './context.ts';
import { formatGeminiError, withRetry } from './gemini.ts';
import { sanitizeSpokenSentenceText } from './spokenText.ts';
import { Type } from '@google/genai';
import type { Express, Request, Response } from 'express';

function parseTimestampToSec(raw: string): number {
  const clean = raw.trim().replace(',', '.');
  const parts = clean.split(':').map((p) => Number(p));
  if (parts.some((n) => !Number.isFinite(n))) return 0;
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  return parts[0] || 0;
}

function normalizeAudioMimeType(mime?: string): string {
  const lower = (mime || '').toLowerCase().split(';')[0].trim();
  if (lower === 'audio/x-wav' || lower === 'audio/wave') return 'audio/wav';
  if (lower === 'audio/x-m4a' || lower === 'audio/m4a') return 'audio/mp4';
  if (lower === 'audio/mp3') return 'audio/mpeg';
  if (
    lower === 'audio/wav' ||
    lower === 'audio/mpeg' ||
    lower === 'audio/mp4' ||
    lower === 'audio/aac' ||
    lower === 'audio/ogg' ||
    lower === 'audio/webm' ||
    lower === 'audio/flac'
  ) {
    return lower;
  }
  return 'audio/mpeg';
}

// Transcribe uploaded/spoken audio into timed subtitle cues using Gemini 3.5 Transcribe
export function registerTranscribeRoutes(app: Express, ctx: ServerContext): void {
  const { ai, execFileAsync } = ctx;
app.post('/api/transcribe-subtitles', async (req: Request, res: Response) => {
  let tempDir: string | null = null;
  try {
    const { audioBase64, mimeType, durationSec, lang } = req.body as {
      audioBase64?: string;
      mimeType?: string;
      durationSec?: number;
      lang?: string;
    };

    if (!audioBase64) {
      res.status(400).json({ error: 'audioBase64 is required.' });
      return;
    }

    const cleanBase64 = audioBase64.includes(',')
      ? audioBase64.split(',')[1]
      : audioBase64;
    let payloadBase64 = cleanBase64;
    let payloadMime = normalizeAudioMimeType(mimeType);

    // Compact large/uncompressed audio uploads to 16kHz mono MP3 via ffmpeg for fast transcription
    const rawBuf = Buffer.from(cleanBase64, 'base64');
    if (rawBuf.length > 5 * 1024 * 1024) {
      tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'voxframe-stt-'));
      const inExt = payloadMime.includes('wav')
        ? 'wav'
        : payloadMime.includes('mp4')
          ? 'm4a'
          : payloadMime.includes('ogg')
            ? 'ogg'
            : payloadMime.includes('webm')
              ? 'webm'
              : 'mp3';
      const inPath = path.join(tempDir, `input.${inExt}`);
      const outPath = path.join(tempDir, 'compact.mp3');
      fs.writeFileSync(inPath, rawBuf);
      await execFileAsync('ffmpeg', [
        '-y',
        '-i',
        inPath,
        '-vn',
        '-ar',
        '16000',
        '-ac',
        '1',
        '-b:a',
        '48k',
        outPath,
      ]);
      payloadBase64 = fs.readFileSync(outPath).toString('base64');
      payloadMime = 'audio/mpeg';
    }

    const durHint =
      typeof durationSec === 'number' && durationSec > 0
        ? `Total audio duration is ${durationSec.toFixed(2)} seconds. `
        : '';
    const langHint =
      lang && lang !== 'auto'
        ? `Expected spoken language hint: ${lang} (still transcribe in the exact language actually spoken). `
        : '';

    const promptText = `${durHint}${langHint}Transcribe ONLY the spoken human dialogue/vocals verbatim in the original spoken language (do NOT translate and do NOT describe background music or sound effects unless spoken words).
Split the transcription into natural, short subtitle phrases (max ~18-20 Chinese/Japanese characters or ~8-12 English words per cue) with accurate startSec and endSec timestamps in seconds.
Output ONLY valid JSON in this exact format:
[{"startSec": 0.0, "endSec": 2.4, "text": "..."}]`;

    const response = await withRetry(() =>
      ai.models.generateContent({
        model: 'gemini-3.5-transcribe',
        contents: {
          parts: [
            {
              inlineData: {
                mimeType: payloadMime,
                data: payloadBase64,
              },
            },
            { text: promptText },
          ],
        },
      })
    );

    const rawText = (response.text || '').trim();
    if (!rawText) {
      res.json({ cues: [], fullText: '' });
      return;
    }

    let parsedCues: Array<{ startSec: number; endSec: number; text: string }> = [];

    // 1) Try JSON array extraction
    const jsonMatch = rawText.match(/\[[\s\S]*\]/);
    if (jsonMatch) {
      try {
        const arr = JSON.parse(jsonMatch[0]) as Array<{
          startSec?: number;
          endSec?: number;
          start?: number;
          end?: number;
          text?: string;
        }>;
        if (Array.isArray(arr)) {
          parsedCues = arr
            .map((item) => ({
              startSec: Number(item.startSec ?? item.start ?? 0),
              endSec: Number(item.endSec ?? item.end ?? 0),
              text: sanitizeSpokenSentenceText(String(item.text || '')).trim(),
            }))
            .filter(
              (c) =>
                Boolean(c.text) &&
                Number.isFinite(c.startSec) &&
                Number.isFinite(c.endSec) &&
                c.endSec > c.startSec
            );
        }
      } catch {
        // Fall through to timestamped line parser
      }
    }

    // 2) Fallback: parse SRT / bracketed timestamp lines if present
    if (parsedCues.length === 0) {
      const lineRegex =
        /\[?\s*(\d{1,2}:?\d{2}(?:[.,]\d+)?)\s*(?:-->|->|-|to)\s*(\d{1,2}:?\d{2}(?:[.,]\d+)?)\s*\]?\s*[:\-]?\s*(.+)/gi;
      let match: RegExpExecArray | null;
      while ((match = lineRegex.exec(rawText)) !== null) {
        const startSec = parseTimestampToSec(match[1]);
        const endSec = parseTimestampToSec(match[2]);
        const text = sanitizeSpokenSentenceText(match[3]).trim();
        if (text && endSec > startSec) {
          parsedCues.push({ startSec, endSec, text });
        }
      }
    }

    const fullText =
      parsedCues.length > 0
        ? parsedCues.map((c) => c.text).join(' ')
        : sanitizeSpokenSentenceText(
            rawText.replace(/```json|```/gi, '')
          ).trim();

    res.json({
      cues: parsedCues,
      fullText,
    });
  } catch (err: unknown) {
    const formatted = formatGeminiError(
      err,
      'Failed to transcribe audio for subtitles.'
    );
    console.error('Transcribe subtitles error:', err);
    res.status(formatted.status).json({
      error: formatted.message,
      quotaExceeded: formatted.quotaExceeded ?? false,
    });
  } finally {
    if (tempDir && fs.existsSync(tempDir)) {
      try {
        fs.rmSync(tempDir, { recursive: true, force: true });
      } catch {
        // Ignore cleanup failure
      }
    }
  }
});

// Multi-turn conversational text-to-avatar chat ("Type to Talk") via Gemini 4 Hydrogen + Google Search grounding
}
