// Voice & Audio tab: speech source, live call, chat, AI script, audio file and EQ.
// Split from App.tsx (behaviour-preserving modularization); JSX moved verbatim,
// former App locals arrive as props.
import { type Dispatch, type SetStateAction } from 'react';
import { type PrecomputedAudioTimeline } from '../../lib/audioFeatures';
import { type ExpressionSchedule } from '../../lib/expressionDetector';
import { type GestureSchedule } from '../../lib/gestureEngine';
import { type SubtitleSchedule } from '../../lib/subtitleEngine';
import {
  DEFAULT_VOICE_TIMBRE,
  isNeutralTimbre,
  VOICE_TIMBRE_PRESETS,
  type VoiceTimbrePreset,
  type VoiceTimbreSettings,
} from '../../lib/voiceTimbre';
import {
  type AudioInputMode,
  type AvatarChatMessage,
  type AvatarExpression,
  type DefaultLanguage,
  type FaceAnalysisResult,
  type SearchSource,
  type VoiceOption,
} from '../../types';
import { DEFAULT_LANGUAGE_OPTIONS, VOICE_OPTIONS } from '../options';
import {
  AudioLines,
  Captions,
  ChevronDown,
  Download,
  ExternalLink,
  FileAudio,
  Globe,
  MessageSquare,
  Mic,
  MicOff,
  PhoneCall,
  PhoneOff,
  Play,
  RefreshCw,
  Repeat,
  Search,
  Send,
  Sparkles,
  Square,
  Trash2,
  Upload,
  Video,
  VideoOff,
  Volume2,
} from 'lucide-react';

export interface VoiceTabProps {
  analysis: FaceAnalysisResult;
  audioFileName: string | null;
  audioFileUrl: string | null;
  audioMode: AudioInputMode;
  avatarSentences: string[];
  browserPitch: number;
  browserRate: number;
  browserVoices: SpeechSynthesisVoice[];
  cameraActive: boolean;
  cameraError: string | null;
  cameraFacing: 'user' | 'environment';
  cameraVideoRef: { current: HTMLVideoElement | null | null };
  chatError: string | null;
  chatInput: string;
  chatMessages: AvatarChatMessage[];
  chatScrollRef: { current: HTMLDivElement | null | null };
  chatVoiceMode: 'auto' | 'browser';
  defaultLanguage: DefaultLanguage;
  flipCameraFacing: () => any;
  handleApplyEditedUploadedSubtitles: (editedText: string) => any;
  handleAudioFileUpload: (file: File) => any;
  handleDefaultLanguageChange: (nextLang: DefaultLanguage) => any;
  handleDownloadUploadedSrt: () => any;
  handleModeChange: (mode: AudioInputMode) => any;
  handlePlayUploadedAudio: () => any;
  handleSelectPlaybackSpeed: (nextSpeed: 0.25 | 0.5 | 1.0) => any;
  handleSendChatMessage: (overrideText?: string) => any;
  handleSendLiveCallText: () => any;
  handleSpeakTts: () => any;
  injectHesitationScript: () => any;
  isChatThinking: boolean;
  isGeneratingTts: boolean;
  isPlayingGeneratedAudio: boolean;
  isTranscribingSubtitles: boolean;
  latestAudioSourceRef: { current: {
    base64: string;
    mimeType: string;
    scriptText?: string;
    subtitleSchedule?: SubtitleSchedule;
    label: string;
  } | null | null };
  liveCallError: string | null;
  liveCallMicMeterBarRef: { current: HTMLDivElement | null | null };
  liveCallMuted: boolean;
  liveCallSearchingQuery: string | null;
  liveCallSources: SearchSource[];
  liveCallStatus: 'idle' | 'connecting' | 'connected';
  liveCallTextInput: string;
  loopAudio: boolean;
  micActive: boolean;
  micError: string | null;
  playbackTimelineRef: { current: {
    timeline: PrecomputedAudioTimeline;
    startTime: number;
    anchorAudioTime: number;
    anchorTimelineTime: number;
    playbackSpeed: number;
    gestureSchedule?: GestureSchedule;
    expressionSchedule?: ExpressionSchedule;
    subtitleSchedule?: SubtitleSchedule;
    wasLooped?: boolean;
  } | null | null };
  selectedBrowserVoiceUri: string;
  setBrowserPitch: Dispatch<SetStateAction<number>>;
  setBrowserRate: Dispatch<SetStateAction<number>>;
  setChatError: Dispatch<SetStateAction<string | null>>;
  setChatInput: Dispatch<SetStateAction<string>>;
  setChatMessages: Dispatch<SetStateAction<AvatarChatMessage[]>>;
  setChatVoiceMode: Dispatch<SetStateAction<'auto' | 'browser'>>;
  setLiveCallMuted: Dispatch<SetStateAction<boolean>>;
  setLiveCallTextInput: Dispatch<SetStateAction<string>>;
  setLoopAudio: Dispatch<SetStateAction<boolean>>;
  setSelectedBrowserVoiceUri: Dispatch<SetStateAction<string>>;
  setShowVoiceTimbre: Dispatch<SetStateAction<boolean>>;
  setTtsError: Dispatch<SetStateAction<string | null>>;
  setTtsStyle: Dispatch<SetStateAction<string>>;
  setTtsText: Dispatch<SetStateAction<any>>;
  setTtsVoice: Dispatch<SetStateAction<VoiceOption>>;
  setVoiceTimbre: Dispatch<SetStateAction<VoiceTimbreSettings>>;
  setWebSearchEnabled: Dispatch<SetStateAction<boolean>>;
  showVoiceTimbre: boolean;
  speakTextWithAvatar: (text: string, options?: {
      browserOnly?: boolean;
      label?: string;
      expressionFallback?: AvatarExpression;
      onNotice?: (msg: string | null) => void;
    }) => any;
  speakWithBrowserFallback: (text: string, expressionFallback?: AvatarExpression) => boolean;
  speechPlaybackSpeed: 0.25 | 0.5 | 1.0;
  startLiveAudioCall: () => any;
  startMicrophone: () => any;
  stopCameraStream: () => any;
  stopGeneratedAudioPlayback: () => any;
  stopLiveAudioCall: () => any;
  stopMicrophone: () => any;
  subtitleGenError: string | null;
  toggleCameraStream: () => any;
  transcribeAudioForSubtitles: (base64: string, mimeType: string, durationSec: number, cacheKey: string, timeline?: PrecomputedAudioTimeline) => Promise<SubtitleSchedule | null>;
  ttsError: string | null;
  ttsStyle: string;
  ttsText: any;
  ttsVoice: VoiceOption;
  uploadedSubtitleSchedule: SubtitleSchedule | null;
  voiceTimbre: VoiceTimbreSettings;
  webSearchEnabled: boolean;
}

export function VoiceTab(props: VoiceTabProps) {
  const {
    analysis, audioFileName, audioFileUrl, audioMode,
    avatarSentences, browserPitch, browserRate, browserVoices,
    cameraActive, cameraError, cameraFacing, cameraVideoRef,
    chatError, chatInput, chatMessages, chatScrollRef,
    chatVoiceMode, defaultLanguage, flipCameraFacing, handleApplyEditedUploadedSubtitles,
    handleAudioFileUpload, handleDefaultLanguageChange, handleDownloadUploadedSrt, handleModeChange,
    handlePlayUploadedAudio, handleSelectPlaybackSpeed, handleSendChatMessage, handleSendLiveCallText,
    handleSpeakTts, injectHesitationScript, isChatThinking, isGeneratingTts,
    isPlayingGeneratedAudio, isTranscribingSubtitles, latestAudioSourceRef, liveCallError,
    liveCallMicMeterBarRef, liveCallMuted, liveCallSearchingQuery, liveCallSources,
    liveCallStatus, liveCallTextInput, loopAudio, micActive,
    micError, playbackTimelineRef, selectedBrowserVoiceUri, setBrowserPitch,
    setBrowserRate, setChatError, setChatInput, setChatMessages,
    setChatVoiceMode, setLiveCallMuted, setLiveCallTextInput, setLoopAudio,
    setSelectedBrowserVoiceUri, setShowVoiceTimbre, setTtsError, setTtsStyle,
    setTtsText, setTtsVoice, setVoiceTimbre, setWebSearchEnabled,
    showVoiceTimbre, speakTextWithAvatar, speakWithBrowserFallback, speechPlaybackSpeed,
    startLiveAudioCall, startMicrophone, stopCameraStream, stopGeneratedAudioPlayback,
    stopLiveAudioCall, stopMicrophone, subtitleGenError, toggleCameraStream,
    transcribeAudioForSubtitles, ttsError, ttsStyle, ttsText,
    ttsVoice, uploadedSubtitleSchedule, voiceTimbre, webSearchEnabled,
  } = props;
  return (
    <div className="p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-sm font-semibold text-slate-900">
            Speech &amp; Audio Input
          </h2>
          <p className="text-[11px] text-slate-500">
            Select how your avatar hears, speaks, or converses in real time
          </p>
        </div>
        <div className="flex items-center gap-2">
          {(audioMode === 'tts' || audioMode === 'audiofile') && (
            <button
              type="button"
              onClick={() => setLoopAudio((v) => !v)}
              aria-pressed={loopAudio}
              title="Loop AI-generated or uploaded audio"
              className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                loopAudio
                  ? 'bg-blue-600 text-white hover:bg-blue-700'
                  : 'border border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
              }`}
            >
              <Repeat className="h-3 w-3" />
              {loopAudio ? 'Loop On' : 'Loop Off'}
            </button>
          )}
        </div>
      </div>

    {/* Audio Mode Segmented Control */}
    <div className="mt-3 flex items-center gap-1 overflow-x-auto no-scrollbar rounded-lg bg-slate-100 p-1 sm:grid sm:grid-cols-5">
      <button
        type="button"
        onClick={() => handleModeChange('microphone')}
        className={`flex min-h-[38px] shrink-0 items-center justify-center gap-1.5 rounded-md px-3 sm:px-2 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
          audioMode === 'microphone'
            ? 'bg-white text-slate-900 shadow-xs'
            : 'text-slate-600 hover:text-slate-900'
        }`}
      >
        <Mic className="h-3.5 w-3.5 shrink-0" />
        Live Mic
      </button>
      <button
        type="button"
        onClick={() => handleModeChange('livecall')}
        className={`flex min-h-[38px] shrink-0 items-center justify-center gap-1.5 rounded-md px-3 sm:px-2 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
          audioMode === 'livecall'
            ? 'bg-white text-slate-900 shadow-xs'
            : 'text-slate-600 hover:text-slate-900'
        }`}
      >
        <PhoneCall className="h-3.5 w-3.5 shrink-0" />
        Live Call
      </button>
      <button
        type="button"
        onClick={() => handleModeChange('typetotalk')}
        className={`flex min-h-[38px] shrink-0 items-center justify-center gap-1.5 rounded-md px-3 sm:px-2 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
          audioMode === 'typetotalk'
            ? 'bg-white text-slate-900 shadow-xs'
            : 'text-slate-600 hover:text-slate-900'
        }`}
      >
        <MessageSquare className="h-3.5 w-3.5 shrink-0" />
        Type to Talk
      </button>
      <button
        type="button"
        onClick={() => handleModeChange('tts')}
        className={`flex min-h-[38px] shrink-0 items-center justify-center gap-1.5 rounded-md px-3 sm:px-2 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
          audioMode === 'tts'
            ? 'bg-white text-slate-900 shadow-xs'
            : 'text-slate-600 hover:text-slate-900'
        }`}
      >
        <Volume2 className="h-3.5 w-3.5 shrink-0" />
        AI Script
      </button>
      <button
        type="button"
        onClick={() => handleModeChange('audiofile')}
        className={`flex min-h-[38px] shrink-0 items-center justify-center gap-1.5 rounded-md px-3 sm:px-2 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
          audioMode === 'audiofile'
            ? 'bg-white text-slate-900 shadow-xs'
            : 'text-slate-600 hover:text-slate-900'
        }`}
      >
        <FileAudio className="h-3.5 w-3.5 shrink-0" />
        Audio File
      </button>
    </div>

    {/* Mode-Specific Controls */}
    {audioMode === 'microphone' && (
      <div className="mt-4 space-y-3">
        <p className="text-xs leading-relaxed text-slate-600">
          Speak into your microphone while live video is running. Your voice frequencies modulate jaw drop and mouth width in real time.
        </p>
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={() =>
              micActive ? stopMicrophone() : startMicrophone()
            }
            className={`inline-flex items-center gap-2 rounded-lg border px-3.5 py-2 text-xs font-medium transition-colors whitespace-nowrap ${
              micActive
                ? 'border-emerald-300 bg-emerald-50 text-emerald-800'
                : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
            }`}
          >
            {micActive ? (
              <>
                <Mic className="h-3.5 w-3.5" />
                Microphone Listening (Click to Mute)
              </>
            ) : (
              <>
                <MicOff className="h-3.5 w-3.5" />
                Enable Microphone
              </>
            )}
          </button>
        </div>
        {micError && (
          <p className="text-xs font-medium text-red-600">
            {micError}
          </p>
        )}
      </div>
    )}

    {audioMode === 'livecall' && (
      <div className="mt-4 space-y-3">
        <p className="text-xs leading-relaxed text-slate-600">
          Start a real-time voice or video call with your avatar. Turn on the camera so the avatar can see you and the world around you while talking naturally.
        </p>

        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
          <div>
            <label
              htmlFor="livecall-lang"
              className="block text-xs font-medium text-slate-700"
            >
              Default Language
            </label>
            <select
              id="livecall-lang"
              disabled={liveCallStatus !== 'idle'}
              value={defaultLanguage}
              onChange={(e) =>
                handleDefaultLanguageChange(e.target.value as DefaultLanguage)
              }
              className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs text-slate-900 focus:border-blue-600 focus:outline-none disabled:opacity-60"
            >
              {DEFAULT_LANGUAGE_OPTIONS.map((opt) => (
                <option key={opt.id} value={opt.id}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label
              htmlFor="livecall-voice"
              className="block text-xs font-medium text-slate-700"
            >
              Avatar Voice
            </label>
            <select
              id="livecall-voice"
              disabled={liveCallStatus !== 'idle'}
              value={ttsVoice}
              onChange={(e) =>
                setTtsVoice(e.target.value as VoiceOption)
              }
              className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs text-slate-900 focus:border-blue-600 focus:outline-none disabled:opacity-60"
            >
              {VOICE_OPTIONS.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.label}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label
              htmlFor="livecall-style"
              className="block text-xs font-medium text-slate-700"
            >
              Speaking Style
            </label>
            <input
              id="livecall-style"
              type="text"
              disabled={liveCallStatus !== 'idle'}
              value={ttsStyle}
              onChange={(e) => setTtsStyle(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-200 px-2.5 py-2 text-xs text-slate-900 focus:border-blue-600 focus:outline-none disabled:opacity-60"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {liveCallStatus === 'idle' ? (
            <button
              type="button"
              onClick={startLiveAudioCall}
              className="inline-flex flex-1 items-center justify-center gap-2 rounded-lg bg-emerald-600 px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-emerald-700 cursor-pointer whitespace-nowrap"
            >
              {cameraActive ? (
                <Video className="h-4 w-4" />
              ) : (
                <PhoneCall className="h-4 w-4" />
              )}
              {cameraActive ? 'Start Video Call' : 'Start Audio Call'}
            </button>
          ) : (
            <>
              <button
                type="button"
                onClick={stopLiveAudioCall}
                className="inline-flex flex-1 items-center justify-center gap-2 rounded-lg bg-red-600 px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-red-700 cursor-pointer whitespace-nowrap"
              >
                <PhoneOff className="h-4 w-4" />
                {liveCallStatus === 'connecting'
                  ? 'Cancel Call...'
                  : cameraActive
                    ? 'End Video Call'
                    : 'End Audio Call'}
              </button>
              <button
                type="button"
                onClick={() => setLiveCallMuted((m) => !m)}
                className={`inline-flex items-center justify-center gap-1.5 rounded-lg border px-3.5 py-2.5 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                  liveCallMuted
                    ? 'border-amber-300 bg-amber-50 text-amber-800'
                    : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                }`}
              >
                {liveCallMuted ? (
                  <>
                    <MicOff className="h-3.5 w-3.5" />
                    Muted
                  </>
                ) : (
                  <>
                    <Mic className="h-3.5 w-3.5" />
                    Mic Live
                  </>
                )}
              </button>
            </>
          )}

          <button
            type="button"
            disabled={liveCallStatus !== 'idle'}
            onClick={() => setWebSearchEnabled((v) => !v)}
            title="Allow avatar to look up latest real-world knowledge via Google Search"
            className={`inline-flex items-center justify-center gap-1.5 rounded-lg border px-3 py-2.5 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap disabled:opacity-60 ${
              webSearchEnabled
                ? 'border-sky-300 bg-sky-50 text-sky-800 hover:bg-sky-100'
                : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
            }`}
          >
            <Search className="h-3.5 w-3.5" />
            {webSearchEnabled ? 'Web Search On' : 'Web Search Off'}
          </button>

          <button
            type="button"
            onClick={() => void toggleCameraStream()}
            className={`inline-flex items-center justify-center gap-1.5 rounded-lg border px-3.5 py-2.5 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
              cameraActive
                ? 'border-blue-300 bg-blue-50 text-blue-800 hover:bg-blue-100'
                : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
            }`}
          >
            {cameraActive ? (
              <>
                <Video className="h-3.5 w-3.5" />
                Camera On
              </>
            ) : (
              <>
                <VideoOff className="h-3.5 w-3.5" />
                Open Camera
              </>
            )}
          </button>
        </div>

        {liveCallStatus !== 'idle' && (
          <div className="flex items-center justify-between gap-3 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2">
            <span className="text-[11px] font-medium text-slate-700">
              {liveCallStatus === 'connecting'
                ? 'Connecting live voice session...'
                : liveCallMuted
                  ? 'Microphone muted'
                  : 'Mic Input Level'}
            </span>
            <div className="h-2 w-28 overflow-hidden rounded-full bg-slate-200">
              <div
                ref={liveCallMicMeterBarRef}
                className={`h-full rounded-full transition-[width] duration-75 ${
                  liveCallMuted ? 'bg-amber-400' : 'bg-emerald-500'
                }`}
                style={{ width: '0%' }}
              />
            </div>
          </div>
        )}

        {cameraActive && (
          <div className="relative overflow-hidden rounded-lg border border-slate-200 bg-slate-950">
            <video
              ref={cameraVideoRef}
              autoPlay
              playsInline
              muted
              className={`h-40 w-full object-cover ${
                cameraFacing === 'user' ? 'scale-x-[-1]' : ''
              }`}
            />
            <div className="pointer-events-none absolute inset-x-0 top-0 flex items-center justify-between bg-gradient-to-b from-black/60 to-transparent px-2.5 py-2">
              <span className="inline-flex items-center gap-1.5 rounded bg-black/55 px-2 py-0.5 text-[11px] font-medium text-white backdrop-blur-xs">
                <span
                  className={`h-2 w-2 rounded-full ${
                    liveCallStatus === 'connected'
                      ? 'bg-emerald-400'
                      : 'bg-sky-400'
                  }`}
                />
                {liveCallStatus === 'connected'
                  ? 'Avatar Seeing Live Camera (1 FPS)'
                  : 'Camera Ready for Video Call'}
              </span>
              <div className="pointer-events-auto flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => void flipCameraFacing()}
                  title="Switch front/rear camera"
                  className="inline-flex items-center gap-1 rounded bg-black/55 px-2 py-1 text-[11px] font-medium text-white transition-colors hover:bg-black/75 cursor-pointer"
                >
                  <RefreshCw className="h-3 w-3" />
                  Flip
                </button>
                <button
                  type="button"
                  onClick={stopCameraStream}
                  title="Turn off camera"
                  className="inline-flex items-center gap-1 rounded bg-black/55 px-2 py-1 text-[11px] font-medium text-white transition-colors hover:bg-red-600/80 cursor-pointer"
                >
                  <VideoOff className="h-3 w-3" />
                  Off
                </button>
              </div>
            </div>
          </div>
        )}

        {cameraError && (
          <p className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-700">
            {cameraError}
          </p>
        )}

        {liveCallStatus === 'connected' && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleSendLiveCallText();
            }}
            className="flex items-center gap-2"
          >
            <input
              type="text"
              value={liveCallTextInput}
              onChange={(e) => setLiveCallTextInput(e.target.value)}
              placeholder="Type a message to the avatar during this call..."
              className="min-w-0 flex-1 rounded-lg border border-slate-200 px-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none"
            />
            <button
              type="submit"
              disabled={!liveCallTextInput.trim()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-2 text-xs font-medium text-white transition-colors hover:bg-slate-800 disabled:opacity-45 cursor-pointer whitespace-nowrap"
            >
              <Send className="h-3.5 w-3.5" />
              Send
            </button>
          </form>
        )}

        {liveCallError && (
          <p
            className={`rounded-lg px-3 py-2 text-xs leading-relaxed font-medium ${
              liveCallError.includes('quota')
                ? 'border border-amber-200 bg-amber-50 text-amber-900'
                : 'border border-red-200 bg-red-50 text-red-700'
            }`}
          >
            {liveCallError}
          </p>
        )}

        {liveCallSearchingQuery && (
          <div className="inline-flex items-center gap-2 rounded-lg border border-sky-200 bg-sky-50 px-3 py-1.5 text-xs font-medium text-sky-800">
            <Search className="h-3.5 w-3.5" />
            Searching Google for latest info: {liveCallSearchingQuery}
          </div>
        )}

        {avatarSentences.length > 0 && (
          <div className="border-t border-slate-100 pt-3">
            <div className="mb-2 text-xs font-semibold text-slate-700">
              Live Avatar Transcript
            </div>
            <div className="max-h-36 space-y-1.5 overflow-y-auto pr-1">
              {avatarSentences.map((sentence, idx) => (
                <p
                  key={`${idx}-${sentence.slice(0, 12)}`}
                  className="rounded-md bg-slate-50 px-2.5 py-1.5 text-xs leading-relaxed text-slate-800"
                >
                  {sentence}
                </p>
              ))}
            </div>
          </div>
        )}

        {liveCallSources.length > 0 && (
          <div className="border-t border-slate-100 pt-3">
            <div className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold text-sky-800">
              <Globe className="h-3.5 w-3.5" />
              Web Search Sources
            </div>
            <div className="flex flex-wrap gap-1.5">
              {liveCallSources.map((src) => (
                <a
                  key={src.uri}
                  href={src.uri}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex max-w-[230px] items-center gap-1 truncate rounded-md border border-sky-200 bg-sky-50/40 px-2 py-1 text-[11px] font-medium text-sky-700 transition-colors hover:bg-sky-50 hover:text-sky-900"
                >
                  <ExternalLink className="h-2.5 w-2.5 shrink-0" />
                  <span className="truncate">{src.title}</span>
                </a>
              ))}
            </div>
          </div>
        )}
      </div>
    )}

    {audioMode === 'typetotalk' && (
      <div className="mt-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs leading-relaxed text-slate-600">
            Type a message and{' '}
            <span className="font-medium text-slate-800">
              {analysis.speciesOrLabel || 'the avatar'}
            </span>{' '}
            will reply out loud with lip-sync, eye gaze, and facial expressions.
          </p>
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setWebSearchEnabled((v) => !v)}
              title="Let avatar look up real-time news, facts, and latest knowledge via Google Search"
              className={`inline-flex items-center gap-1 rounded-md border px-2 py-1 text-[11px] font-medium transition-colors cursor-pointer ${
                webSearchEnabled
                  ? 'border-sky-300 bg-sky-50 text-sky-800 hover:bg-sky-100'
                  : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
              }`}
            >
              <Search className="h-3 w-3" />
              {webSearchEnabled ? 'Search On' : 'Search Off'}
            </button>
            <button
              type="button"
              onClick={() => void toggleCameraStream()}
              className={`inline-flex items-center gap-1 rounded-md border px-2 py-1 text-[11px] font-medium transition-colors cursor-pointer ${
                cameraActive
                  ? 'border-blue-300 bg-blue-50 text-blue-800 hover:bg-blue-100'
                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
              }`}
            >
              {cameraActive ? (
                <>
                  <Video className="h-3 w-3" />
                  Camera On
                </>
              ) : (
                <>
                  <VideoOff className="h-3 w-3" />
                  Camera
                </>
              )}
            </button>
            <div className="inline-flex rounded-md border border-slate-200 bg-slate-50 p-0.5 text-[11px]">
              <button
                type="button"
                onClick={() => setChatVoiceMode('auto')}
                className={`rounded px-2 py-1 font-medium transition-colors ${
                  chatVoiceMode === 'auto'
                    ? 'bg-white text-slate-900 shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Gemini Voice
              </button>
              <button
                type="button"
                onClick={() => setChatVoiceMode('browser')}
                className={`rounded px-2 py-1 font-medium transition-colors ${
                  chatVoiceMode === 'browser'
                    ? 'bg-white text-slate-900 shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Browser Voice
              </button>
            </div>
            {chatMessages.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  stopGeneratedAudioPlayback();
                  setChatMessages([]);
                  setChatError(null);
                }}
                title="Clear conversation"
                className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-600 transition-colors hover:bg-slate-50 hover:text-slate-900"
              >
                <Trash2 className="h-3 w-3" />
                Clear
              </button>
            )}
          </div>
        </div>

        {cameraActive && (
          <div className="relative overflow-hidden rounded-lg border border-slate-200 bg-slate-950">
            <video
              ref={cameraVideoRef}
              autoPlay
              playsInline
              muted
              className={`h-36 w-full object-cover ${
                cameraFacing === 'user' ? 'scale-x-[-1]' : ''
              }`}
            />
            <div className="pointer-events-none absolute inset-x-0 top-0 flex items-center justify-between bg-gradient-to-b from-black/60 to-transparent px-2.5 py-2">
              <span className="inline-flex items-center gap-1.5 rounded bg-black/55 px-2 py-0.5 text-[11px] font-medium text-white">
                <span className="h-2 w-2 rounded-full bg-emerald-400" />
                Camera Snapshot Attached on Send
              </span>
              <div className="pointer-events-auto flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => void flipCameraFacing()}
                  title="Switch front/rear camera"
                  className="inline-flex items-center gap-1 rounded bg-black/55 px-2 py-1 text-[11px] font-medium text-white transition-colors hover:bg-black/75 cursor-pointer"
                >
                  <RefreshCw className="h-3 w-3" />
                  Flip
                </button>
                <button
                  type="button"
                  onClick={stopCameraStream}
                  title="Turn off camera"
                  className="inline-flex items-center gap-1 rounded bg-black/55 px-2 py-1 text-[11px] font-medium text-white transition-colors hover:bg-red-600/80 cursor-pointer"
                >
                  <VideoOff className="h-3 w-3" />
                  Off
                </button>
              </div>
            </div>
          </div>
        )}

        {cameraError && (
          <p className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-700">
            {cameraError}
          </p>
        )}

        {/* Voice & Language quick selectors */}
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          <div>
            <label
              htmlFor="chat-voice"
              className="block text-xs font-medium text-slate-700"
            >
              Avatar Voice
            </label>
            <select
              id="chat-voice"
              value={ttsVoice}
              onChange={(e) => setTtsVoice(e.target.value as VoiceOption)}
              className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
            >
              {VOICE_OPTIONS.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.label}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label
              htmlFor="chat-style"
              className="block text-xs font-medium text-slate-700"
            >
              Personality / Style
            </label>
            <input
              id="chat-style"
              type="text"
              value={ttsStyle}
              onChange={(e) => setTtsStyle(e.target.value)}
              placeholder="Friendly, witty, curious..."
              className="mt-1 w-full rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
            />
          </div>
        </div>

        {/* Conversation History */}
        <div
          ref={chatScrollRef}
          className="max-h-52 min-h-[120px] space-y-2 overflow-y-auto rounded-lg border border-slate-200 bg-slate-50/70 p-3"
        >
          {chatMessages.length === 0 ? (
            <div className="flex flex-col items-start gap-2">
              <p className="text-xs text-slate-500">
                Start a conversation below or try a quick prompt:
              </p>
              <div className="flex flex-wrap gap-1.5">
                {(cameraActive
                  ? [
                      'What do you see in front of the camera right now?',
                      '看看我摄像头画面里有什么？',
                      'How is the lighting and background around me?',
                    ]
                  : webSearchEnabled
                    ? [
                        'Hi! Introduce yourself.',
                        "What's the latest AI and tech news today?",
                        '今天有哪些最新热点新闻？',
                        'What is the weather in Tokyo right now?',
                      ]
                    : [
                        'Hi! Introduce yourself.',
                        'What are you thinking about right now?',
                        'Tell me something surprising!',
                        '你好！介绍一下你自己吧。',
                      ]
                ).map((prompt) => (
                  <button
                    key={prompt}
                    type="button"
                    onClick={() => handleSendChatMessage(prompt)}
                    disabled={isChatThinking}
                    className="rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 transition-colors hover:border-blue-300 hover:bg-blue-50/60 hover:text-blue-700 disabled:opacity-50"
                  >
                    {prompt}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            chatMessages.map((msg) => (
              <div
                key={msg.id}
                className={`flex ${
                  msg.role === 'user' ? 'justify-end' : 'justify-start'
                }`}
              >
                <div
                  className={`max-w-[85%] rounded-lg px-3 py-2 text-xs leading-relaxed ${
                    msg.role === 'user'
                      ? 'bg-slate-900 text-white'
                      : 'border border-slate-200 bg-white text-slate-800 shadow-2xs'
                  }`}
                >
                  <div className="mb-0.5 flex items-center justify-between gap-2 text-[11px] font-medium opacity-75">
                    <span>
                      {msg.role === 'user'
                        ? 'You'
                        : analysis.speciesOrLabel || 'Avatar'}
                    </span>
                    {msg.role === 'avatar' && (
                      <button
                        type="button"
                        onClick={() => {
                          stopGeneratedAudioPlayback();
                          void speakTextWithAvatar(msg.text, {
                            browserOnly: chatVoiceMode === 'browser',
                            label: 'Type-to-Talk Reply',
                            onNotice: setChatError,
                          }).catch((err: unknown) => {
                            setChatError(
                              err instanceof Error
                                ? err.message
                                : 'Could not replay avatar reply.'
                            );
                          });
                        }}
                        title="Replay spoken reply"
                        className="inline-flex items-center gap-0.5 text-[10px] text-blue-600 hover:text-blue-700"
                      >
                        <Volume2 className="h-3 w-3" />
                        Replay
                      </button>
                    )}
                  </div>
                  <p>{msg.text}</p>
                  {msg.role === 'avatar' &&
                    msg.sources &&
                    msg.sources.length > 0 && (
                      <div className="mt-2 border-t border-slate-100 pt-1.5">
                        <div className="mb-1 flex items-center gap-1 text-[11px] font-medium text-sky-700">
                          <Globe className="h-2.5 w-2.5" />
                          Sources
                        </div>
                        <div className="flex flex-wrap gap-1">
                          {msg.sources.map((src) => (
                            <a
                              key={src.uri}
                              href={src.uri}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex max-w-[200px] items-center gap-1 truncate rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 text-[10px] font-medium text-sky-700 transition-colors hover:border-sky-300 hover:bg-sky-50"
                            >
                              <ExternalLink className="h-2.5 w-2.5 shrink-0" />
                              <span className="truncate">{src.title}</span>
                            </a>
                          ))}
                        </div>
                      </div>
                    )}
                </div>
              </div>
            ))
          )}
          {isChatThinking && (
            <div className="flex justify-start">
              <div className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-500 shadow-2xs">
                <RefreshCw className="h-3 w-3 animate-spin text-blue-600" />
                {webSearchEnabled
                  ? 'Searching web & thinking...'
                  : 'Thinking of a reply...'}
              </div>
            </div>
          )}
        </div>

        {/* Message Composer */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void handleSendChatMessage();
          }}
          className="flex items-center gap-2"
        >
          <input
            type="text"
            value={chatInput}
            onChange={(e) => setChatInput(e.target.value)}
            placeholder="Type what you want to say to the avatar..."
            className="min-w-0 flex-1 rounded-lg border border-slate-200 px-3 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none"
          />
          <button
            type="submit"
            disabled={isChatThinking || !chatInput.trim()}
            className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-slate-900 px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-slate-800 disabled:opacity-50 cursor-pointer whitespace-nowrap"
          >
            <Send className="h-4 w-4" />
            {isChatThinking ? 'Thinking...' : 'Send'}
          </button>
          {isPlayingGeneratedAudio && (
            <button
              type="button"
              onClick={stopGeneratedAudioPlayback}
              className="inline-flex items-center justify-center gap-1 rounded-lg border border-red-200 bg-red-50 px-3 py-2.5 text-xs font-medium text-red-700 transition-colors hover:bg-red-100 whitespace-nowrap"
            >
              <Square className="h-3 w-3 fill-current" />
              Stop
            </button>
          )}
        </form>

        {chatError && (
          <p
            className={`rounded-lg px-3 py-2 text-xs leading-relaxed font-medium ${
              chatError.includes('quota')
                ? 'border border-amber-200 bg-amber-50 text-amber-900'
                : 'border border-red-200 bg-red-50 text-red-700'
            }`}
          >
            {chatError}
          </p>
        )}
      </div>
    )}

    {audioMode === 'tts' && (
      <div className="mt-4 space-y-3">
        <div>
          <div className="flex flex-wrap items-center justify-between gap-1.5">
            <label
              htmlFor="tts-script"
              className="block text-xs font-medium text-slate-700"
            >
              Script to Speak
            </label>
            <div className="flex flex-wrap items-center gap-1">
              {(['妈妈', '啊哦', '衣服', '我不怕'] as const).map((phrase) => (
                <button
                  key={phrase}
                  type="button"
                  onClick={() => setTtsText(phrase)}
                  className="rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 text-[10px] font-medium text-slate-700 transition-colors hover:bg-slate-100 cursor-pointer"
                  title={`Test viseme & transitions: ${phrase}`}
                >
                  {phrase}
                </button>
              ))}
              <button
                type="button"
                onClick={injectHesitationScript}
                className="inline-flex items-center gap-1 rounded-md border border-amber-300 bg-amber-50 px-2 py-0.5 text-[11px] font-medium text-amber-900 transition-colors hover:bg-amber-100 cursor-pointer shadow-2xs"
                title="Inject pauses, hesitations, and vocal tone changes characteristic of convincing lying or guarded speech"
              >
                <Sparkles className="h-3 w-3 text-amber-600" />
                Inject Hesitations (撒谎/迟疑停顿)
              </button>
            </div>
          </div>
          <textarea
            id="tts-script"
            rows={3}
            value={ttsText}
            onChange={(e) => setTtsText(e.target.value)}
            placeholder="Type what you want your avatar to say..."
            className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
          />
        </div>

        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
          <div>
            <label
              htmlFor="tts-voice"
              className="block text-xs font-medium text-slate-700"
            >
              Voice Persona
            </label>
            <select
              id="tts-voice"
              value={ttsVoice}
              onChange={(e) =>
                setTtsVoice(e.target.value as VoiceOption)
              }
              className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
            >
              {VOICE_OPTIONS.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.label}
                </option>
              ))}
            </select>
          </div>
          <div>
            <div className="flex items-center justify-between">
              <label
                htmlFor="tts-style"
                className="block text-xs font-medium text-slate-700"
              >
                Delivery Style
              </label>
              <span className="text-[10px] text-slate-400">Tone &amp; Inflection</span>
            </div>
            <input
              id="tts-style"
              type="text"
              value={ttsStyle}
              onChange={(e) => setTtsStyle(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-200 px-2.5 py-2 text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
            />
            <div className="mt-1.5 flex flex-wrap gap-1">
              <button
                type="button"
                onClick={() =>
                  setTtsStyle(
                    'Hesitant, guarded, nervous deception with subtle pauses and vocal pitch strain'
                  )
                }
                className="rounded border border-amber-200 bg-amber-50/80 px-1.5 py-0.5 text-[10px] font-medium text-amber-800 hover:bg-amber-100 cursor-pointer"
              >
                Hesitant / Deceptive (撒谎迟疑)
              </button>
              <button
                type="button"
                onClick={() => setTtsStyle('Friendly, articulate, conversational')}
                className="rounded border border-slate-200 bg-white px-1.5 py-0.5 text-[10px] text-slate-600 hover:bg-slate-100 cursor-pointer"
              >
                Friendly
              </button>
              <button
                type="button"
                onClick={() => setTtsStyle('Confident, steady, authoritative')}
                className="rounded border border-slate-200 bg-white px-1.5 py-0.5 text-[10px] text-slate-600 hover:bg-slate-100 cursor-pointer"
              >
                Confident
              </button>
            </div>
          </div>
        </div>

        {browserVoices.length > 0 && (
          <div className="space-y-2.5">
            <div>
              <label
                htmlFor="browser-voice-select"
                className="block text-xs font-medium text-slate-700"
              >
                Browser Voice (Local TTS)
              </label>
              <select
                id="browser-voice-select"
                value={selectedBrowserVoiceUri}
                onChange={(e) => setSelectedBrowserVoiceUri(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
              >
                {browserVoices.map((bv) => (
                  <option key={bv.voiceURI} value={bv.voiceURI}>
                    {bv.name} ({bv.lang})
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-1 gap-4 pt-1 sm:grid-cols-2">
              <div>
                <div className="flex items-center justify-between text-xs">
                  <label htmlFor="browser-pitch" className="font-medium text-slate-700">
                    Local Pitch
                  </label>
                  <span className="font-mono tabular-nums text-slate-900">
                    {browserPitch.toFixed(1)}x
                  </span>
                </div>
                <input
                  id="browser-pitch"
                  type="range"
                  min={0.5}
                  max={2.0}
                  step={0.1}
                  value={browserPitch}
                  onChange={(e) => setBrowserPitch(Number(e.target.value))}
                  className="mt-2 h-1.5 w-full cursor-pointer"
                />
              </div>

              <div>
                <div className="flex items-center justify-between text-xs">
                  <label htmlFor="browser-rate" className="font-medium text-slate-700">
                    Local Speed
                  </label>
                  <span className="font-mono tabular-nums text-slate-900">
                    {browserRate.toFixed(2)}x
                  </span>
                </div>
                <input
                  id="browser-rate"
                  type="range"
                  min={0.25}
                  max={2.0}
                  step={0.05}
                  value={browserRate}
                  onChange={(e) => setBrowserRate(Number(e.target.value))}
                  className="mt-2 h-1.5 w-full cursor-pointer"
                />
              </div>
            </div>
          </div>
        )}

        <div className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50/70 px-2.5 py-1.5 text-xs">
          <span className="font-medium text-slate-600">Playback Speed (慢放验收)</span>
          <div className="flex items-center gap-1">
            {([1.0, 0.5, 0.25] as const).map((spd) => (
              <button
                key={spd}
                type="button"
                onClick={() => handleSelectPlaybackSpeed(spd)}
                className={`rounded px-2 py-0.5 text-[11px] font-medium transition-colors cursor-pointer ${
                  speechPlaybackSpeed === spd
                    ? 'bg-slate-900 text-white'
                    : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-100'
                }`}
              >
                {spd === 0.25 ? '0.25x' : `${spd.toFixed(spd === 1 ? 0 : 1)}x`}
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-col gap-2 sm:flex-row">
          <button
            type="button"
            onClick={handleSpeakTts}
            disabled={isGeneratingTts || !ttsText.trim()}
            className="inline-flex flex-1 items-center justify-center gap-2 rounded-lg bg-slate-900 px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-slate-800 disabled:opacity-50 whitespace-nowrap"
          >
            <AudioLines className="h-4 w-4" />
            {isGeneratingTts
              ? 'Synthesizing Voice...'
              : 'Speak & Lip-Sync'}
          </button>
          <button
            type="button"
            onClick={() => {
              setTtsError(null);
              const ok = speakWithBrowserFallback(ttsText);
              if (!ok) {
                setTtsError(
                  'Browser speech synthesis is unavailable in this browser.'
                );
              }
            }}
            disabled={!ttsText.trim()}
            className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap"
          >
            <Volume2 className="h-3.5 w-3.5" />
            Browser Voice
          </button>
          {isPlayingGeneratedAudio && (
            <button
              type="button"
              onClick={stopGeneratedAudioPlayback}
              className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-red-200 bg-red-50 px-3 py-2.5 text-xs font-medium text-red-700 transition-colors hover:bg-red-100 whitespace-nowrap"
            >
              <Square className="h-3 w-3 fill-current" />
              Stop
            </button>
          )}
        </div>

        {ttsError && (
          <p
            className={`rounded-lg px-3 py-2 text-xs leading-relaxed font-medium ${
              ttsError.includes('quota')
                ? 'border border-amber-200 bg-amber-50 text-amber-900'
                : 'border border-red-200 bg-red-50 text-red-700'
            }`}
          >
            {ttsError}
          </p>
        )}
      </div>
    )}

    {audioMode === 'audiofile' && (
      <div className="mt-4 space-y-3">
        <label className="flex cursor-pointer items-center justify-between gap-3 rounded-lg border border-dashed border-slate-300 bg-slate-50 px-3.5 py-3 hover:border-slate-400">
          <input
            type="file"
            accept="audio/*"
            className="sr-only"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) handleAudioFileUpload(f);
              e.target.value = '';
            }}
          />
          <div className="flex items-center gap-2.5 min-w-0">
            <Upload className="h-4 w-4 shrink-0 text-slate-600" />
            <span className="truncate text-xs font-medium text-slate-700">
              {audioFileName || 'Choose WAV, MP3, or M4A audio file'}
            </span>
          </div>
          <span className="text-xs font-medium text-blue-600 whitespace-nowrap">
            Select
          </span>
        </label>

        {audioFileUrl && (
          <div className="space-y-2.5">
            <div className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50/70 px-2.5 py-1.5 text-xs">
              <span className="font-medium text-slate-600">Playback Speed (慢放验收)</span>
              <div className="flex items-center gap-1">
                {([1.0, 0.5, 0.25] as const).map((spd) => (
                  <button
                    key={spd}
                    type="button"
                    onClick={() => handleSelectPlaybackSpeed(spd)}
                    className={`rounded px-2 py-0.5 text-[11px] font-medium transition-colors cursor-pointer ${
                      speechPlaybackSpeed === spd
                        ? 'bg-slate-900 text-white'
                        : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    {spd === 0.25 ? '0.25x' : `${spd.toFixed(spd === 1 ? 0 : 1)}x`}
                  </button>
                ))}
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handlePlayUploadedAudio}
                className="inline-flex flex-1 items-center justify-center gap-2 rounded-lg bg-slate-900 px-4 py-2 text-xs font-medium text-white hover:bg-slate-800 whitespace-nowrap"
              >
                <Play className="h-3.5 w-3.5" />
                Replay Audio with Lip Sync
              </button>
              {isPlayingGeneratedAudio && (
                <button
                  type="button"
                  onClick={stopGeneratedAudioPlayback}
                  className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-700 transition-colors hover:bg-red-100 whitespace-nowrap"
                >
                  <Square className="h-3 w-3 fill-current" />
                  Stop
                </button>
              )}
            </div>

            <div className="border-t border-slate-100 pt-3 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="flex items-center gap-1.5 font-medium text-slate-700">
                  <Captions className="h-3.5 w-3.5 text-blue-600" />
                  {isTranscribingSubtitles
                    ? 'Generating AI timed subtitles...'
                    : uploadedSubtitleSchedule &&
                        uploadedSubtitleSchedule.cues.length > 0
                      ? `Auto Subtitles Ready (${uploadedSubtitleSchedule.cues.length} cues)`
                      : 'Auto Subtitles'}
                </span>
                <div className="flex items-center gap-1.5">
                  {uploadedSubtitleSchedule &&
                    uploadedSubtitleSchedule.cues.length > 0 && (
                      <button
                        type="button"
                        onClick={handleDownloadUploadedSrt}
                        className="inline-flex items-center gap-1 rounded border border-slate-200 bg-white px-2 py-0.5 text-[11px] font-medium text-slate-700 hover:bg-slate-100"
                      >
                        <Download className="h-3 w-3" />
                        .SRT
                      </button>
                    )}
                  {latestAudioSourceRef.current && !isTranscribingSubtitles && (
                    <button
                      type="button"
                      onClick={() => {
                        const src = latestAudioSourceRef.current;
                        if (!src) return;
                        const dur =
                          uploadedSubtitleSchedule?.durationSec ||
                          playbackTimelineRef.current?.timeline.duration ||
                          5;
                        const cacheKey = `${audioFileName || src.label}|regen-${Date.now()}`;
                        void transcribeAudioForSubtitles(
                          src.base64,
                          src.mimeType,
                          dur,
                          cacheKey,
                          playbackTimelineRef.current?.timeline
                        );
                      }}
                      className="inline-flex items-center gap-1 rounded border border-slate-200 bg-white px-2 py-0.5 text-[11px] font-medium text-slate-700 hover:bg-slate-100"
                    >
                      <RefreshCw className="h-3 w-3" />
                      Regenerate
                    </button>
                  )}
                </div>
              </div>
              {subtitleGenError && (
                <p className="mt-1.5 text-[11px] text-amber-700">
                  {subtitleGenError}
                </p>
              )}
              <textarea
                rows={2}
                value={uploadedSubtitleSchedule?.sourceText || ''}
                onChange={(e) =>
                  handleApplyEditedUploadedSubtitles(e.target.value)
                }
                placeholder={
                  isTranscribingSubtitles
                    ? 'Transcribing speech into timed captions...'
                    : 'Auto-transcribed captions appear here (or type/paste custom subtitles)...'
                }
                className="mt-2 w-full rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] text-slate-800 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none"
              />
            </div>
          </div>
        )}
      </div>
    )}
    {/* Collapsible Voice Timbre & EQ Studio */}
    {audioMode !== 'microphone' && (
      <div className="mt-4 border-t border-slate-100 pt-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => setShowVoiceTimbre((v) => !v)}
            aria-expanded={showVoiceTimbre}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-800 hover:text-blue-600 transition-colors cursor-pointer"
          >
            <ChevronDown
              className={`h-3.5 w-3.5 text-slate-500 transition-transform duration-150 ${
                showVoiceTimbre ? 'rotate-180' : ''
              }`}
            />
            <span>Voice Timbre &amp; EQ</span>
            <span className="font-normal text-slate-500">
              ·{' '}
              {VOICE_TIMBRE_PRESETS.find((p) => p.id === voiceTimbre.preset)
                ?.shortLabel ?? 'Custom'}
            </span>
          </button>
          {!isNeutralTimbre(voiceTimbre) && (
            <button
              type="button"
              onClick={() => setVoiceTimbre(DEFAULT_VOICE_TIMBRE)}
              className="rounded-md border border-slate-200 bg-white px-2 py-0.5 text-[11px] font-medium text-slate-600 transition-colors hover:bg-slate-100 cursor-pointer"
            >
              Reset
            </button>
          )}
        </div>

        {showVoiceTimbre && (
          <div className="mt-3 space-y-3">
            <div className="flex flex-wrap gap-1.5">
              {VOICE_TIMBRE_PRESETS.map((preset: VoiceTimbrePreset) => {
                const active = voiceTimbre.preset === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() =>
                      setVoiceTimbre({
                        preset: preset.id,
                        ...preset.settings,
                      })
                    }
                    title={preset.label}
                    className={`rounded-md px-2.5 py-1 text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
                      active
                        ? 'bg-blue-600 text-white shadow-2xs'
                        : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    {preset.label}
                  </button>
                );
              })}
            </div>

            <div className="grid grid-cols-2 gap-x-4 gap-y-3 sm:grid-cols-3">
              <div>
                <div className="flex items-center justify-between text-[11px]">
                  <label htmlFor="timbre-pitch" className="font-medium text-slate-700">
                    Pitch
                  </label>
                  <span className="font-mono tabular-nums text-slate-900">
                    {voiceTimbre.pitchSemitones >= 0 ? '+' : ''}
                    {voiceTimbre.pitchSemitones.toFixed(1)} st
                  </span>
                </div>
                <input
                  id="timbre-pitch"
                  type="range"
                  min={-10}
                  max={10}
                  step={0.5}
                  value={voiceTimbre.pitchSemitones}
                  onChange={(e) =>
                    setVoiceTimbre((prev) => ({
                      ...prev,
                      preset: 'custom',
                      pitchSemitones: Number(e.target.value),
                    }))
                  }
                  className="mt-1.5 h-1.5 w-full cursor-pointer"
                />
              </div>

              <div>
                <div className="flex items-center justify-between text-[11px]">
                  <label htmlFor="timbre-low" className="font-medium text-slate-700">
                    Low EQ
                  </label>
                  <span className="font-mono tabular-nums text-slate-900">
                    {voiceTimbre.lowGainDb >= 0 ? '+' : ''}
                    {voiceTimbre.lowGainDb.toFixed(1)} dB
                  </span>
                </div>
                <input
                  id="timbre-low"
                  type="range"
                  min={-12}
                  max={12}
                  step={0.5}
                  value={voiceTimbre.lowGainDb}
                  onChange={(e) =>
                    setVoiceTimbre((prev) => ({
                      ...prev,
                      preset: 'custom',
                      lowGainDb: Number(e.target.value),
                    }))
                  }
                  className="mt-1.5 h-1.5 w-full cursor-pointer"
                />
              </div>

              <div>
                <div className="flex items-center justify-between text-[11px]">
                  <label htmlFor="timbre-mid" className="font-medium text-slate-700">
                    Mid EQ
                  </label>
                  <span className="font-mono tabular-nums text-slate-900">
                    {voiceTimbre.midGainDb >= 0 ? '+' : ''}
                    {voiceTimbre.midGainDb.toFixed(1)} dB
                  </span>
                </div>
                <input
                  id="timbre-mid"
                  type="range"
                  min={-12}
                  max={12}
                  step={0.5}
                  value={voiceTimbre.midGainDb}
                  onChange={(e) =>
                    setVoiceTimbre((prev) => ({
                      ...prev,
                      preset: 'custom',
                      midGainDb: Number(e.target.value),
                    }))
                  }
                  className="mt-1.5 h-1.5 w-full cursor-pointer"
                />
              </div>

              <div>
                <div className="flex items-center justify-between text-[11px]">
                  <label htmlFor="timbre-high" className="font-medium text-slate-700">
                    High EQ
                  </label>
                  <span className="font-mono tabular-nums text-slate-900">
                    {voiceTimbre.highGainDb >= 0 ? '+' : ''}
                    {voiceTimbre.highGainDb.toFixed(1)} dB
                  </span>
                </div>
                <input
                  id="timbre-high"
                  type="range"
                  min={-12}
                  max={12}
                  step={0.5}
                  value={voiceTimbre.highGainDb}
                  onChange={(e) =>
                    setVoiceTimbre((prev) => ({
                      ...prev,
                      preset: 'custom',
                      highGainDb: Number(e.target.value),
                    }))
                  }
                  className="mt-1.5 h-1.5 w-full cursor-pointer"
                />
              </div>

              <div className="col-span-2 sm:col-span-2">
                <div className="flex items-center justify-between text-[11px]">
                  <label htmlFor="timbre-robot" className="font-medium text-slate-700">
                    Mecha Mod
                  </label>
                  <span className="font-mono tabular-nums text-slate-900">
                    {Math.round(voiceTimbre.robotMix * 100)}%
                  </span>
                </div>
                <input
                  id="timbre-robot"
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={voiceTimbre.robotMix}
                  onChange={(e) =>
                    setVoiceTimbre((prev) => ({
                      ...prev,
                      preset: 'custom',
                      robotMix: Number(e.target.value),
                    }))
                  }
                  className="mt-1.5 h-1.5 w-full cursor-pointer"
                />
              </div>
            </div>
          </div>
        )}
      </div>
    )}
    </div>
  );
}
