// ElevenLabs proxy routes: POST /api/elevenlabs/voices, /api/elevenlabs/tts.
// The user's ElevenLabs API key arrives per-request from the UI, is forwarded
// to api.elevenlabs.io as xi-api-key, and is never stored or logged here.
// Proxying avoids browser CORS issues and keeps the /api/tts response shape
// ({ audioBase64, mimeType }) so the client lip-sync pipeline is unchanged.
import type { Express, Request, Response } from 'express';

const ELEVENLABS_BASE = 'https://api.elevenlabs.io/v1';

function readApiKey(req: Request): string {
  const fromBody = (req.body as { apiKey?: unknown } | undefined)?.apiKey;
  return typeof fromBody === 'string' ? fromBody.trim() : '';
}

async function forwardError(upstream: globalThis.Response, res: Response): Promise<void> {
  let detail = '';
  try {
    const data = (await upstream.json()) as {
      detail?: { message?: string; status?: string } | string;
    };
    detail =
      typeof data.detail === 'string'
        ? data.detail
        : data.detail?.message || data.detail?.status || '';
  } catch {
    // Non-JSON upstream error body
  }
  res.status(upstream.status).json({ error: detail.slice(0, 300) });
}

export function registerElevenLabsRoutes(app: Express): void {
  app.post('/api/elevenlabs/voices', async (req: Request, res: Response) => {
    const apiKey = readApiKey(req);
    if (!apiKey) {
      res.status(401).json({ error: 'Missing ElevenLabs API key.' });
      return;
    }
    try {
      const upstream = await fetch(`${ELEVENLABS_BASE}/voices`, {
        headers: { 'xi-api-key': apiKey },
      });
      if (!upstream.ok) {
        await forwardError(upstream, res);
        return;
      }
      const data = (await upstream.json()) as {
        voices?: Array<{
          voice_id: string;
          name: string;
          category?: string;
          preview_url?: string;
          labels?: Record<string, string>;
        }>;
      };
      res.json({
        voices: (data.voices ?? []).map((v) => ({
          voiceId: v.voice_id,
          name: v.name,
          category: v.category,
          previewUrl: v.preview_url,
          labels: v.labels,
        })),
      });
    } catch {
      res.status(502).json({ error: 'Could not reach ElevenLabs.' });
    }
  });

  app.post('/api/elevenlabs/tts', async (req: Request, res: Response) => {
    const apiKey = readApiKey(req);
    if (!apiKey) {
      res.status(401).json({ error: 'Missing ElevenLabs API key.' });
      return;
    }
    const { text, voiceId, modelId, voiceSettings } = req.body as {
      text?: string;
      voiceId?: string;
      modelId?: string;
      voiceSettings?: {
        stability?: number;
        similarity_boost?: number;
        style?: number;
        use_speaker_boost?: boolean;
      };
    };
    const cleanText = (text ?? '').trim().slice(0, 2500);
    const cleanVoiceId = (voiceId ?? '').trim();
    if (!cleanText || !/^[A-Za-z0-9_-]{8,64}$/.test(cleanVoiceId)) {
      res.status(400).json({ error: 'Text and a valid voiceId are required.' });
      return;
    }
    const clamp01 = (v: unknown, fallback: number) =>
      typeof v === 'number' && Number.isFinite(v)
        ? Math.max(0, Math.min(1, v))
        : fallback;
    try {
      const upstream = await fetch(
        `${ELEVENLABS_BASE}/text-to-speech/${encodeURIComponent(cleanVoiceId)}?output_format=mp3_44100_128`,
        {
          method: 'POST',
          headers: {
            'xi-api-key': apiKey,
            'Content-Type': 'application/json',
            Accept: 'audio/mpeg',
          },
          body: JSON.stringify({
            text: cleanText,
            model_id: (modelId ?? '').trim() || 'eleven_flash_v2_5',
            voice_settings: {
              stability: clamp01(voiceSettings?.stability, 0.5),
              similarity_boost: clamp01(voiceSettings?.similarity_boost, 0.75),
              style: clamp01(voiceSettings?.style, 0),
              use_speaker_boost: voiceSettings?.use_speaker_boost !== false,
            },
          }),
        }
      );
      if (!upstream.ok) {
        await forwardError(upstream, res);
        return;
      }
      const audio = Buffer.from(await upstream.arrayBuffer());
      if (audio.length === 0) {
        res.status(502).json({ error: 'ElevenLabs returned no audio.' });
        return;
      }
      res.json({ audioBase64: audio.toString('base64'), mimeType: 'audio/mpeg' });
    } catch {
      res.status(502).json({ error: 'Could not reach ElevenLabs.' });
    }
  });
}
