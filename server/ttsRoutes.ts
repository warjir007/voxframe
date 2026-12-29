// POST /api/tts route.
// Split verbatim from server.ts (behaviour-preserving modularization).
import type { ServerContext } from './context.ts';
import { formatGeminiError, withRetry } from './gemini.ts';
import type { Express, Request, Response } from 'express';

import { resolveEmotionSpeechProfile } from '../src/core/emotionSpeechProfiles.ts';

export function registerTtsRoutes(app: Express, ctx: ServerContext): void {
  const { ai, tts } = ctx;
app.post('/api/tts', async (req: Request, res: Response) => {
  try {
    const { text, voiceName, style, lang, emotion, emotionIntensity } = req.body as {
      text?: string;
      voiceName?: string;
      style?: string;
      lang?: string;
      emotion?: string;
      emotionIntensity?: number;
    };

    if (!text || !text.trim()) {
      res.status(400).json({ error: 'Text prompt is required.' });
      return;
    }

    const allowedVoices = ['Kore', 'Puck', 'Charon', 'Fenrir', 'Zephyr'];
    const selectedVoice = allowedVoices.includes(voiceName ?? '')
      ? (voiceName as string)
      : 'Kore';

    const cleanText = text.trim().slice(0, 600);
    const cleanStyle = style ? style.trim().slice(0, 120) : '';
    const cleanLang = lang && lang !== 'auto' ? lang.trim().slice(0, 16) : '';
    const cleanEmotion = typeof emotion === 'string' ? emotion.trim().toLowerCase().slice(0, 24) : '';
    const effEmotionInt =
      typeof emotionIntensity === 'number' && Number.isFinite(emotionIntensity)
        ? Math.max(0, Math.min(1, emotionIntensity))
        : 0.85;
    const emoCue = resolveEmotionSpeechProfile(cleanEmotion, effEmotionInt).voiceCue;
    const pacingStyle =
      'natural human conversational rhythm and tone, subtle breath pause at commas and opening phrases, gentle lengthening on phrase-final words, soft pitch taper on statements, natural upward lift on questions, and clear pauses between sentences';
    const baseStyle = [cleanStyle, emoCue, pacingStyle].filter(Boolean).join(', ');
    const styleWithLang = cleanLang
      ? `${baseStyle}, spoken naturally in ${cleanLang}`
      : baseStyle;
    const cacheKey = `${selectedVoice}|${cleanEmotion}|${styleWithLang}|${cleanText}`;

    const cached = tts.cache.get(cacheKey);
    if (cached) {
      res.json(cached);
      return;
    }

    if (tts.quotaExhaustedUntil > Date.now()) {
      res.status(200).json({
        quotaExceeded: true,
        fallback: 'browser',
        error:
          'Free-tier quota reached for the Gemini API. Select a billing-enabled API key in Settings > Secrets to increase your quota.',
      });
      return;
    }

    const partPayload: {
      text: string;
      speechMetadata?: { style: string };
    } = {
      text: cleanText,
    };

    if (styleWithLang) {
      partPayload.speechMetadata = { style: styleWithLang };
    }

    const response = await withRetry(() =>
      ai.models.generateContent({
        model: 'gemini-3.8-flash-lite-tts',
        contents: [
          {
            role: 'user',
            parts: [partPayload],
          },
        ],
        config: {
          responseModalities: ['AUDIO'],
          speechConfig: {
            voiceConfig: {
              prebuiltVoiceConfig: { voiceName: selectedVoice },
            },
          },
        },
      })
    );

    const inlineAudio =
      response.candidates?.[0]?.content?.parts?.[0]?.inlineData;

    if (!inlineAudio?.data) {
      res.status(502).json({ error: 'TTS model returned no audio output.' });
      return;
    }

    const payload = {
      audioBase64: inlineAudio.data,
      mimeType: inlineAudio.mimeType || 'audio/wav',
    };

    if (tts.cache.size >= 24) {
      const oldestKey = tts.cache.keys().next().value;
      if (oldestKey) tts.cache.delete(oldestKey);
    }
    tts.cache.set(cacheKey, payload);
    tts.save();

    res.json(payload);
  } catch (err: unknown) {
    const formatted = formatGeminiError(err, 'Failed to generate speech audio.');
    if (formatted.quotaExceeded) {
      tts.quotaExhaustedUntil = Date.now() + 5 * 60 * 1000;
      console.warn('[TTS] Free-tier daily quota reached; activating browser voice fallback.');
      res.status(200).json({
        quotaExceeded: true,
        fallback: 'browser',
        error: formatted.message,
      });
      return;
    }
    console.error('TTS error:', err);
    res.status(formatted.status).json({
      error: formatted.message,
      quotaExceeded: false,
    });
  }
});
}
