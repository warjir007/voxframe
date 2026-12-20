// Voice provider settings: Gemini (built-in) vs ElevenLabs (user API key or server key).
// Applies to AI Script TTS, Type-to-Talk replies and Live Call re-voicing.
// The ElevenLabs key is stored only in this browser's localStorage and sent
// per-request through the app server proxy to ElevenLabs.
import { useEffect, useRef, useState } from 'react';
import { CheckCircle2, Eye, EyeOff, KeyRound, Loader2, Play, RefreshCw, Trash2 } from 'lucide-react';
import {
  DEFAULT_ELEVENLABS_VOICES,
  ELEVENLABS_MODELS,
  fetchElevenLabsStatus,
  fetchElevenLabsVoices,
  isElevenLabsReady,
  type ElevenLabsSettings as ElevenLabsSettingsValue,
  type ElevenLabsVoice,
  type VoiceProvider,
} from '../../core/elevenlabs';
import { SliderRow } from '../ui/primitives';

export interface ElevenLabsSettingsProps {
  provider: VoiceProvider;
  onProviderChange: (provider: VoiceProvider) => void;
  settings: ElevenLabsSettingsValue;
  onSettingsChange: (settings: ElevenLabsSettingsValue) => void;
  /** Speak a short sample through the current provider + lip-sync. */
  onTestSpeak: () => Promise<void>;
}

const inputClass =
  'w-full min-h-[44px] sm:min-h-[36px] rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-base sm:text-xs text-slate-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/80';
const labelClass = 'block text-xs font-medium text-slate-700 mb-1';
const smallButtonClass =
  'inline-flex min-h-[44px] sm:min-h-[36px] items-center justify-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-50 cursor-pointer whitespace-nowrap';

export function ElevenLabsSettings({
  provider,
  onProviderChange,
  settings,
  onSettingsChange,
  onTestSpeak,
}: ElevenLabsSettingsProps) {
  const [showKey, setShowKey] = useState(false);
  const [hasServerKey, setHasServerKey] = useState(false);
  const [voices, setVoices] = useState<ElevenLabsVoice[]>(DEFAULT_ELEVENLABS_VOICES);
  const [voicesState, setVoicesState] = useState<'idle' | 'loading' | 'error'>('idle');
  const [voicesError, setVoicesError] = useState<string | null>(null);
  const [testing, setTesting] = useState(false);
  const [testError, setTestError] = useState<string | null>(null);
  const previewRef = useRef<HTMLAudioElement | null>(null);

  const patch = (partial: Partial<ElevenLabsSettingsValue>) =>
    onSettingsChange({ ...settings, ...partial });

  useEffect(
    () => () => {
      previewRef.current?.pause();
      previewRef.current = null;
    },
    []
  );

  // Check server-side key and fetch custom voices if key exists
  useEffect(() => {
    let cancelled = false;
    void fetchElevenLabsStatus().then((status) => {
      if (cancelled) return;
      if (status.hasServerKey) {
        setHasServerKey(true);
      }
      if (settings.apiKey.trim() || status.hasServerKey) {
        void fetchElevenLabsVoices(settings.apiKey)
          .then((list) => {
            if (!cancelled && list.length > 0) {
              setVoices(list);
            }
          })
          .catch(() => {
            // Keep default curated voices
          });
      }
    });
    return () => {
      cancelled = true;
    };
  }, [settings.apiKey]);

  const loadVoices = async () => {
    setVoicesState('loading');
    setVoicesError(null);
    try {
      const list = await fetchElevenLabsVoices(settings.apiKey);
      setVoices(list);
      setVoicesState('idle');
      if (list.length === 0) {
        setVoices(DEFAULT_ELEVENLABS_VOICES);
        setVoicesError('该 Key 下暂无音色，已载入推荐音色库。');
      } else if (!settings.voiceId) {
        patch({ voiceId: list[0].voiceId, voiceName: list[0].name });
      }
    } catch (err) {
      setVoicesState('error');
      setVoices((prev) => (prev.length > 0 ? prev : DEFAULT_ELEVENLABS_VOICES));
      setVoicesError(
        err instanceof Error
          ? err.message
          : '加载音色失败，已保留官方精选音色。'
      );
    }
  };

  const selectedVoice = voices.find((v) => v.voiceId === settings.voiceId);
  const ready = isElevenLabsReady(settings, hasServerKey);

  const handleTest = async () => {
    setTesting(true);
    setTestError(null);
    try {
      await onTestSpeak();
    } catch (err) {
      setTestError(err instanceof Error ? err.message : '试听失败。');
    } finally {
      setTesting(false);
    }
  };

  const playPreview = () => {
    if (!selectedVoice?.previewUrl) return;
    previewRef.current?.pause();
    const audio = new Audio(selectedVoice.previewUrl);
    previewRef.current = audio;
    void audio.play().catch(() => setTestError('音色预览播放失败。'));
  };

  return (
    <div className="mt-3 rounded-xl border border-slate-200 bg-slate-50/70 p-3 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs font-semibold text-slate-800">
          语音引擎 Voice Provider
        </span>
        <div
          className="flex items-center gap-1 rounded-lg bg-slate-100 p-1"
          role="group"
          aria-label="语音引擎"
        >
          {(
            [
              { id: 'gemini', label: 'Gemini' },
              { id: 'elevenlabs', label: 'ElevenLabs' },
            ] as Array<{ id: VoiceProvider; label: string }>
          ).map((option) => (
            <button
              key={option.id}
              type="button"
              aria-pressed={provider === option.id}
              onClick={() => onProviderChange(option.id)}
              className={`min-h-[36px] rounded-md px-3 py-1 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                provider === option.id
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {option.label}
            </button>
          ))}
        </div>
      </div>

      {provider === 'elevenlabs' && (
        <>
          <p className="text-[11px] leading-snug text-slate-500">
            AI 台词、打字对话回复与实时通话回复将用 ElevenLabs 音色朗读（通话时
            Gemini 负责听懂与生成回复，逐句转 ElevenLabs 发声，延迟略高于原生）。
            Key 只保存在本机浏览器，经本站服务器转发给 ElevenLabs，不会保存到服务器。
          </p>

          <div>
            <div className="flex items-center justify-between mb-1">
              <label htmlFor="elevenlabs-api-key" className="text-xs font-medium text-slate-700">
                ElevenLabs API Key
              </label>
              {hasServerKey && (
                <span className="inline-flex items-center gap-1 text-[11px] text-emerald-600 font-medium">
                  <CheckCircle2 className="h-3 w-3" />
                  已检测到服务器端 API Key
                </span>
              )}
            </div>
            <div className="flex items-center gap-1.5">
              <div className="relative min-w-0 flex-1">
                <KeyRound className="pointer-events-none absolute left-2 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                <input
                  id="elevenlabs-api-key"
                  type={showKey ? 'text' : 'password'}
                  autoComplete="off"
                  spellCheck={false}
                  placeholder={hasServerKey ? '使用服务器配置的 Key（亦可填写个人 Key 覆盖）' : 'sk_…'}
                  value={settings.apiKey}
                  onChange={(e) => patch({ apiKey: e.target.value })}
                  className={`${inputClass} pl-7`}
                />
              </div>
              <button
                type="button"
                aria-label={showKey ? '隐藏 API Key' : '显示 API Key'}
                onClick={() => setShowKey((v) => !v)}
                className={smallButtonClass}
              >
                {showKey ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
              </button>
              {settings.apiKey && (
                <button
                  type="button"
                  aria-label="清除 API Key"
                  onClick={() => {
                    patch({ apiKey: '' });
                    setVoices(DEFAULT_ELEVENLABS_VOICES);
                  }}
                  className={smallButtonClass}
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            <div className="min-w-0">
              <label htmlFor="elevenlabs-voice" className={labelClass}>
                音色 Voice
              </label>
              <div className="flex items-center gap-1.5">
                <select
                  id="elevenlabs-voice"
                  value={settings.voiceId || DEFAULT_ELEVENLABS_VOICES[0].voiceId}
                  onChange={(e) => {
                    const voice = voices.find((v) => v.voiceId === e.target.value);
                    patch({
                      voiceId: e.target.value,
                      voiceName: voice?.name ?? settings.voiceName,
                    });
                  }}
                  className={`${inputClass} min-w-0 flex-1`}
                >
                  {voices.map((voice) => (
                    <option key={voice.voiceId} value={voice.voiceId}>
                      {voice.name}
                      {voice.category ? ` · ${voice.category}` : ''}
                    </option>
                  ))}
                  {settings.voiceId && !voices.some((v) => v.voiceId === settings.voiceId) && (
                    <option value={settings.voiceId}>
                      {settings.voiceName || settings.voiceId}
                    </option>
                  )}
                </select>
                <button
                  type="button"
                  onClick={() => void loadVoices()}
                  disabled={voicesState === 'loading'}
                  title="刷新/同步 ElevenLabs 账户音色"
                  className={smallButtonClass}
                >
                  {voicesState === 'loading' ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <RefreshCw className="h-3.5 w-3.5" />
                  )}
                  加载
                </button>
                {selectedVoice?.previewUrl && (
                  <button
                    type="button"
                    aria-label="试听音色预览"
                    onClick={playPreview}
                    className={smallButtonClass}
                  >
                    <Play className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
              {voicesError && (
                <p className="mt-1 text-[11px] font-medium text-amber-600">{voicesError}</p>
              )}
            </div>

            <div className="min-w-0">
              <label htmlFor="elevenlabs-model" className={labelClass}>
                模型 Model
              </label>
              <select
                id="elevenlabs-model"
                value={settings.modelId}
                onChange={(e) => patch({ modelId: e.target.value })}
                className={inputClass}
              >
                {ELEVENLABS_MODELS.map((model) => (
                  <option key={model.id} value={model.id}>
                    {model.label}
                  </option>
                ))}
                {!ELEVENLABS_MODELS.some((m) => m.id === settings.modelId) && (
                  <option value={settings.modelId}>{settings.modelId}</option>
                )}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            <div className="min-w-0">
              <label htmlFor="elevenlabs-voice-id" className={labelClass}>
                Voice ID（可手动填写）
              </label>
              <input
                id="elevenlabs-voice-id"
                type="text"
                autoComplete="off"
                spellCheck={false}
                placeholder="例如 21m00Tcm4TlvDq8ikWAM"
                value={settings.voiceId}
                onChange={(e) => patch({ voiceId: e.target.value.trim() })}
                className={inputClass}
              />
            </div>
            <div className="min-w-0">
              <label htmlFor="elevenlabs-model-id" className={labelClass}>
                Model ID（可手动填写）
              </label>
              <input
                id="elevenlabs-model-id"
                type="text"
                autoComplete="off"
                spellCheck={false}
                value={settings.modelId}
                onChange={(e) => patch({ modelId: e.target.value.trim() })}
                className={inputClass}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
            <SliderRow
              label="稳定性 Stability"
              value={settings.stability}
              min={0}
              max={1}
              step={0.01}
              onChange={(v) => patch({ stability: v })}
              format={(v) => v.toFixed(2)}
            />
            <SliderRow
              label="相似度 Similarity"
              value={settings.similarityBoost}
              min={0}
              max={1}
              step={0.01}
              onChange={(v) => patch({ similarityBoost: v })}
              format={(v) => v.toFixed(2)}
            />
            <SliderRow
              label="风格 Style"
              value={settings.style}
              min={0}
              max={1}
              step={0.01}
              onChange={(v) => patch({ style: v })}
              format={(v) => v.toFixed(2)}
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void handleTest()}
              disabled={!ready || testing}
              className="inline-flex min-h-[44px] sm:min-h-[36px] items-center justify-center gap-1.5 rounded-lg bg-blue-600 px-3.5 py-1.5 text-xs font-medium text-white transition-colors hover:bg-blue-700 disabled:opacity-50 cursor-pointer whitespace-nowrap"
            >
              {testing ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Play className="h-3.5 w-3.5" />
              )}
              试听 Test
            </button>
            <label className="inline-flex min-h-[44px] sm:min-h-[36px] items-center gap-1.5 text-xs text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={settings.useSpeakerBoost}
                onChange={(e) => patch({ useSpeakerBoost: e.target.checked })}
                className="h-4 w-4 accent-blue-600"
              />
              Speaker Boost
            </label>
            {!ready && (
              <span className="text-[11px] text-slate-500">
                填写 Key 并选择音色后即可试听与发声。
              </span>
            )}
          </div>
          {testError && (
            <p className="text-[11px] font-medium text-red-600">{testError}</p>
          )}
        </>
      )}
    </div>
  );
}
