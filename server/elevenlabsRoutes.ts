// ElevenLabs proxy routes: GET/POST /api/elevenlabs/voices, POST /api/elevenlabs/tts, GET /api/elevenlabs/status.
// Supports both UI-provided API keys (stored only in browser localStorage) and
// server-configured ELEVENLABS_API_KEY / XI_API_KEY environment variables.
// Includes a curated fallback roster of standard ElevenLabs premade voices so the
// voice selector is always populated and responsive.
import type { Express, Request, Response } from 'express';

const ELEVENLABS_BASE = 'https://api.elevenlabs.io/v1';

export interface ElevenLabsProxyVoice {
  voiceId: string;
  name: string;
  category?: string;
  previewUrl?: string;
  labels?: Record<string, string>;
}

export const DEFAULT_ELEVENLABS_VOICES: ElevenLabsProxyVoice[] = [
  {
    voiceId: '21m00Tcm4TlvDq8ikWAM',
    name: 'Rachel (Calm & Natural)',
    category: 'premade',
    labels: { accent: 'American', gender: 'female', age: 'young', description: 'calm' },
  },
  {
    voiceId: 'pNInz6obpgDQGcFmaJgB',
    name: 'Adam (Deep & Narrator)',
    category: 'premade',
    labels: { accent: 'American', gender: 'male', age: 'middle-aged', description: 'deep' },
  },
  {
    voiceId: 'EXAVITQu4vr4xnSDxMaL',
    name: 'Bella (Soft & Gentle)',
    category: 'premade',
    labels: { accent: 'American', gender: 'female', age: 'young', description: 'soft' },
  },
  {
    voiceId: 'ErXwobaYiN019PkySvjV',
    name: 'Antoni (Warm & Well-rounded)',
    category: 'premade',
    labels: { accent: 'American', gender: 'male', age: 'young', description: 'warm' },
  },
  {
    voiceId: 'MF3mGyEYCl7XYWbV9V6O',
    name: 'Elli (Emotional & Clear)',
    category: 'premade',
    labels: { accent: 'American', gender: 'female', age: 'young', description: 'emotional' },
  },
  {
    voiceId: 'TxGEqnHWrfWFTfGW9XjX',
    name: 'Josh (Young & Expressive)',
    category: 'premade',
    labels: { accent: 'American', gender: 'male', age: 'young', description: 'casual' },
  },
  {
    voiceId: 'VR6AewLTigWG4xSOukaG',
    name: 'Arnold (Crisp & Authoritative)',
    category: 'premade',
    labels: { accent: 'American', gender: 'male', age: 'middle-aged', description: 'crisp' },
  },
  {
    voiceId: 'yoZ06aMxZJJ28mfd3POQ',
    name: 'Sam (Dynamic & Confident)',
    category: 'premade',
    labels: { accent: 'American', gender: 'male', age: 'young', description: 'dynamic' },
  },
  {
    voiceId: 'XB0fDUnXU5powFXDhCwa',
    name: 'Charlotte (English & Seductive)',
    category: 'premade',
    labels: { accent: 'English', gender: 'female', age: 'young', description: 'clear' },
  },
  {
    voiceId: 'JBFqnCBsd6RMkjVDRZzb',
    name: 'George (British & Warm)',
    category: 'premade',
    labels: { accent: 'British', gender: 'male', age: 'middle-aged', description: 'warm' },
  },
  {
    voiceId: 'bIHbv24MWmeRgasZH58o',
    name: 'Will (Friendly & Relaxed)',
    category: 'premade',
    labels: { accent: 'American', gender: 'male', age: 'young', description: 'friendly' },
  },
  {
    voiceId: 'cgSgspJ2msm6clMCkdW9',
    name: 'Jessica (Playful & Upbeat)',
    category: 'premade',
    labels: { accent: 'American', gender: 'female', age: 'young', description: 'bright' },
  },
];

function readApiKey(req: Request): string {
  const fromBody = (req.body as { apiKey?: unknown } | undefined)?.apiKey;
  if (typeof fromBody === 'string' && fromBody.trim()) {
    return fromBody.trim();
  }
  const fromEnv = process.env.ELEVENLABS_API_KEY || process.env.XI_API_KEY;
  if (typeof fromEnv === 'string' && fromEnv.trim()) {
    return fromEnv.trim();
  }
  return '';
}

async function forwardError(
  upstream: globalThis.Response,
  res: Response,
  includeFallbackVoices = false
): Promise<void> {
  let detail = '';
  try {
    const raw = await upstream.text();
    try {
      const data = JSON.parse(raw) as {
        detail?: { message?: string; status?: string } | string;
        message?: string;
      };
      if (typeof data.detail === 'string') {
        detail = data.detail;
      } else if (data.detail && typeof data.detail === 'object') {
        detail = data.detail.message || data.detail.status || '';
      } else if (typeof data.message === 'string') {
        detail = data.message;
      }
    } catch {
      detail = raw;
    }
  } catch {
    // Non-parseable error
  }
  const status = upstream.status;
  const payload: Record<string, unknown> = {
    error: detail.slice(0, 300) || `ElevenLabs HTTP ${status}`,
    status,
  };
  if (includeFallbackVoices) {
    payload.voices = DEFAULT_ELEVENLABS_VOICES;
  }
  res.status(status).json(payload);
}

async function handleFetchVoices(apiKey: string, res: Response): Promise<void> {
  if (!apiKey) {
    // Return curated voices if no key is provided
    res.json({
      voices: DEFAULT_ELEVENLABS_VOICES,
      source: 'curated',
      hasKey: false,
    });
    return;
  }

  try {
    const upstream = await fetch(`${ELEVENLABS_BASE}/voices`, {
      headers: { 'xi-api-key': apiKey },
    });
    if (!upstream.ok) {
      await forwardError(upstream, res, true);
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
    const mapped: ElevenLabsProxyVoice[] = (data.voices ?? []).map((v) => ({
      voiceId: v.voice_id,
      name: v.name,
      category: v.category,
      previewUrl: v.preview_url,
      labels: v.labels,
    }));
    res.json({
      voices: mapped.length > 0 ? mapped : DEFAULT_ELEVENLABS_VOICES,
      source: 'upstream',
      hasKey: true,
    });
  } catch (err) {
    console.warn('[ElevenLabs] Failed to fetch upstream voices:', err);
    res.status(200).json({
      voices: DEFAULT_ELEVENLABS_VOICES,
      source: 'curated',
      hasKey: true,
      warning: '无法连接 ElevenLabs 服务器，已载入离线精选音色库。',
    });
  }
}

export function registerElevenLabsRoutes(app: Express): void {
  // Check if server environment has ElevenLabs API key configured
  app.get('/api/elevenlabs/status', (_req: Request, res: Response) => {
    const serverKey = (process.env.ELEVENLABS_API_KEY || process.env.XI_API_KEY || '').trim();
    res.json({
      hasServerKey: Boolean(serverKey),
    });
  });

  // GET voices: uses server key or returns default curated list
  app.get('/api/elevenlabs/voices', async (req: Request, res: Response) => {
    const apiKey = readApiKey(req);
    await handleFetchVoices(apiKey, res);
  });

  // POST voices: reads body apiKey or falls back to env key / curated list
  app.post('/api/elevenlabs/voices', async (req: Request, res: Response) => {
    const apiKey = readApiKey(req);
    await handleFetchVoices(apiKey, res);
  });

  // POST tts: synthesize audio
  app.post('/api/elevenlabs/tts', async (req: Request, res: Response) => {
    const apiKey = readApiKey(req);
    if (!apiKey) {
      res.status(401).json({
        error: 'Missing ElevenLabs API key. Please configure your API key in Voice settings.',
      });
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
        await forwardError(upstream, res, false);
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
