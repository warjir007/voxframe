// ElevenLabs voice provider: settings, curated default voices, status check,
// voice listing and TTS synthesis via the app server proxy (/api/elevenlabs/*).
export type VoiceProvider = 'gemini' | 'elevenlabs';

export interface ElevenLabsSettings {
  apiKey: string;
  voiceId: string;
  voiceName: string;
  modelId: string;
  stability: number; // 0..1
  similarityBoost: number; // 0..1
  style: number; // 0..1
  useSpeakerBoost: boolean;
}

export interface ElevenLabsVoice {
  voiceId: string;
  name: string;
  category?: string;
  previewUrl?: string;
  labels?: Record<string, string>;
}

export const DEFAULT_ELEVENLABS_VOICES: ElevenLabsVoice[] = [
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

export const ELEVENLABS_MODELS: Array<{ id: string; label: string }> = [
  { id: 'eleven_flash_v2_5', label: 'Flash v2.5 · 低延迟（实时对话推荐）' },
  { id: 'eleven_multilingual_v2', label: 'Multilingual v2 · 高质量多语言' },
  { id: 'eleven_v3', label: 'Eleven v3 · 最强表现力' },
  { id: 'eleven_turbo_v2_5', label: 'Turbo v2.5 · 速度/质量平衡' },
];

export const DEFAULT_ELEVENLABS_SETTINGS: ElevenLabsSettings = {
  apiKey: '',
  voiceId: '21m00Tcm4TlvDq8ikWAM',
  voiceName: 'Rachel (Calm & Natural)',
  modelId: 'eleven_flash_v2_5',
  stability: 0.5,
  similarityBoost: 0.75,
  style: 0,
  useSpeakerBoost: true,
};

const SETTINGS_KEY = 'voxframe-elevenlabs-settings';
const PROVIDER_KEY = 'voxframe-voice-provider';

export function loadVoiceProvider(): VoiceProvider {
  try {
    return localStorage.getItem(PROVIDER_KEY) === 'elevenlabs'
      ? 'elevenlabs'
      : 'gemini';
  } catch {
    return 'gemini';
  }
}

export function saveVoiceProvider(provider: VoiceProvider): void {
  try {
    localStorage.setItem(PROVIDER_KEY, provider);
  } catch {
    // Ignore storage errors
  }
}

export function loadElevenLabsSettings(): ElevenLabsSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<ElevenLabsSettings>;
      const num = (v: unknown, fallback: number) =>
        typeof v === 'number' && Number.isFinite(v)
          ? Math.max(0, Math.min(1, v))
          : fallback;
      return {
        apiKey: typeof parsed.apiKey === 'string' ? parsed.apiKey : '',
        voiceId:
          typeof parsed.voiceId === 'string' && parsed.voiceId
            ? parsed.voiceId
            : DEFAULT_ELEVENLABS_SETTINGS.voiceId,
        voiceName:
          typeof parsed.voiceName === 'string' && parsed.voiceName
            ? parsed.voiceName
            : DEFAULT_ELEVENLABS_SETTINGS.voiceName,
        modelId:
          typeof parsed.modelId === 'string' && parsed.modelId
            ? parsed.modelId
            : DEFAULT_ELEVENLABS_SETTINGS.modelId,
        stability: num(parsed.stability, DEFAULT_ELEVENLABS_SETTINGS.stability),
        similarityBoost: num(
          parsed.similarityBoost,
          DEFAULT_ELEVENLABS_SETTINGS.similarityBoost
        ),
        style: num(parsed.style, DEFAULT_ELEVENLABS_SETTINGS.style),
        useSpeakerBoost: parsed.useSpeakerBoost !== false,
      };
    }
  } catch {
    // Ignore storage errors
  }
  return { ...DEFAULT_ELEVENLABS_SETTINGS };
}

let _elevenLabsSaveTimer: number | null = null;

export function saveElevenLabsSettings(settings: ElevenLabsSettings): void {
  if (_elevenLabsSaveTimer !== null) {
    window.clearTimeout(_elevenLabsSaveTimer);
  }
  const snapshot = { ...settings };
  _elevenLabsSaveTimer = window.setTimeout(() => {
    _elevenLabsSaveTimer = null;
    try {
      localStorage.setItem(SETTINGS_KEY, JSON.stringify(snapshot));
    } catch {
      // Ignore storage errors
    }
  }, 250);
}

export function isElevenLabsReady(
  settings: ElevenLabsSettings,
  hasServerKey: boolean = false
): boolean {
  return Boolean((hasServerKey || settings.apiKey.trim()) && settings.voiceId.trim());
}

/** Check if the backend server has an ELEVENLABS_API_KEY environment variable. */
export async function fetchElevenLabsStatus(): Promise<{ hasServerKey: boolean }> {
  try {
    const res = await fetch('/api/elevenlabs/status');
    if (res.ok) {
      const data = (await res.json()) as { hasServerKey?: boolean };
      return { hasServerKey: Boolean(data.hasServerKey) };
    }
  } catch {
    // Non-fatal
  }
  return { hasServerKey: false };
}

/** Chinese, user-facing message for an ElevenLabs failure. */
export function elevenLabsErrorMessage(status: number, detail?: string): string {
  if (status === 401 || status === 403) {
    return `ElevenLabs API Key 无效或无权限${detail ? `（${detail}）` : ''}，请在设置中检查 Key。`;
  }
  if (status === 402 || status === 429) {
    return 'ElevenLabs 额度不足或请求过于频繁，请检查账户额度后重试。';
  }
  if (status === 404) {
    return 'ElevenLabs 音色不存在，请重新选择音色。';
  }
  if (status === 422) {
    return `ElevenLabs 参数不被接受${detail ? `：${detail}` : ''}，请检查模型与音色。`;
  }
  if (status === 0) {
    return '无法连接 ElevenLabs（网络错误），请检查网络后重试。';
  }
  return `ElevenLabs 请求失败（${status}）${detail ? `：${detail}` : ''}。`;
}

async function readError(res: Response): Promise<Error> {
  let detail = '';
  try {
    const data = (await res.json()) as { error?: string };
    detail = data.error || '';
  } catch {
    // Non-JSON error body
  }
  return new Error(elevenLabsErrorMessage(res.status, detail));
}

export async function fetchElevenLabsVoices(
  apiKey?: string,
  signal?: AbortSignal
): Promise<ElevenLabsVoice[]> {
  let res: Response;
  try {
    res = await fetch('/api/elevenlabs/voices', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ apiKey: (apiKey ?? '').trim() }),
      signal,
    });
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') throw err;
    // Fall back to curated voices if network is down
    return DEFAULT_ELEVENLABS_VOICES;
  }

  if (!res.ok) {
    // If upstream errored, throw user-friendly error
    throw await readError(res);
  }

  const data = (await res.json()) as {
    voices?: ElevenLabsVoice[];
    warning?: string;
  };

  if (Array.isArray(data.voices) && data.voices.length > 0) {
    return data.voices;
  }
  return DEFAULT_ELEVENLABS_VOICES;
}

export interface ElevenLabsTtsResult {
  audioBase64: string;
  mimeType: string;
}

export async function synthesizeElevenLabs(
  settings: ElevenLabsSettings,
  text: string,
  signal?: AbortSignal
): Promise<ElevenLabsTtsResult> {
  let res: Response;
  try {
    res = await fetch('/api/elevenlabs/tts', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        apiKey: settings.apiKey.trim(),
        text,
        voiceId: settings.voiceId.trim(),
        modelId: settings.modelId,
        voiceSettings: {
          stability: settings.stability,
          similarity_boost: settings.similarityBoost,
          style: settings.style,
          use_speaker_boost: settings.useSpeakerBoost,
        },
      }),
      signal,
    });
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') throw err;
    throw new Error(elevenLabsErrorMessage(0));
  }
  if (!res.ok) throw await readError(res);
  const data = (await res.json()) as Partial<ElevenLabsTtsResult>;
  if (!data.audioBase64) {
    throw new Error('ElevenLabs 未返回音频，请重试。');
  }
  return { audioBase64: data.audioBase64, mimeType: data.mimeType || 'audio/mpeg' };
}
