// usePlayerConfigState: player-owned playback/voice configuration state
// Split from App.tsx (behaviour-preserving modularization). Statements moved
// verbatim in original relative order; former App locals arrive via the typed
// AppContext (ctx). Forward references to later logic modules read ctx.* at
// call time, matching the original closure over later declarations.

import { type VoiceProvider, loadVoiceProvider, type ElevenLabsSettings, loadElevenLabsSettings } from '../../core/elevenlabs';
import { DEFAULT_LANGUAGE_OPTIONS, DEFAULT_SAMPLE_SCRIPTS } from '../../core/options';
import { type AudioInputMode, type BackdropMode, type DefaultLanguage, type VoiceOption } from '../../core/types';
import { type VoiceTimbreSettings, DEFAULT_VOICE_TIMBRE } from '../../core/voiceTimbre';
import { VISUAL_AUDIO_LEAD_FRAMES_25FPS } from '../../player/api/audioFeatures';
import { useState, useRef } from 'react';
import type { AfterEditorPortraitState } from './useEditorPortraitState';

export function usePlayerConfigState(appCtx: AfterEditorPortraitState) {
  const { initialSetup } = appCtx;

  // Video & lip-sync state
  const [isLive, setIsLive] = useState(false);

  const [sensitivity, setSensitivity] = useState<number>(() =>
    typeof initialSetup.defaultConfig?.sensitivity === 'number'
      ? initialSetup.defaultConfig.sensitivity
      : 1.25
  );

  const [sensitivityInput, setSensitivityInput] = useState<string>(() =>
    (typeof initialSetup.defaultConfig?.sensitivity === 'number'
      ? initialSetup.defaultConfig.sensitivity
      : 1.25
    ).toFixed(2)
  );

  const [verticalSensitivity, setVerticalSensitivity] = useState<number>(() =>
    typeof initialSetup.defaultConfig?.verticalSensitivity === 'number'
      ? initialSetup.defaultConfig.verticalSensitivity
      : 1.0
  );

  const [verticalSensitivityInput, setVerticalSensitivityInput] = useState<string>(() =>
    (typeof initialSetup.defaultConfig?.verticalSensitivity === 'number'
      ? initialSetup.defaultConfig.verticalSensitivity
      : 1.0
    ).toFixed(2)
  );

  const [horizontalSensitivity, setHorizontalSensitivity] = useState<number>(() =>
    typeof initialSetup.defaultConfig?.horizontalSensitivity === 'number'
      ? initialSetup.defaultConfig.horizontalSensitivity
      : 1.0
  );

  const [horizontalSensitivityInput, setHorizontalSensitivityInput] = useState<string>(() =>
    (typeof initialSetup.defaultConfig?.horizontalSensitivity === 'number'
      ? initialSetup.defaultConfig.horizontalSensitivity
      : 1.0
    ).toFixed(2)
  );

  const [teethBalance, setTeethBalance] = useState<number>(() =>
    typeof initialSetup.defaultConfig?.teethBalance === 'number'
      ? initialSetup.defaultConfig.teethBalance
      : 1.0
  );

  const [teethGap, setTeethGap] = useState<number>(() =>
    typeof initialSetup.defaultConfig?.teethGap === 'number'
      ? initialSetup.defaultConfig.teethGap
      : 1.0
  );

  const [smoothing, setSmoothing] = useState<number>(() =>
    typeof initialSetup.defaultConfig?.smoothing === 'number'
      ? initialSetup.defaultConfig.smoothing
      : 0.35
  );

  const [mouthResponse, setMouthResponse] = useState<number>(() =>
    typeof initialSetup.defaultConfig?.mouthResponse === 'number'
      ? initialSetup.defaultConfig.mouthResponse
      : 1.0
  );

  const [mouthDamping, setMouthDamping] = useState<number>(() =>
    typeof initialSetup.defaultConfig?.mouthDamping === 'number'
      ? initialSetup.defaultConfig.mouthDamping
      : 0.35
  );

  const [visualLeadFrames, setVisualLeadFrames] = useState<number>(() =>
    typeof initialSetup.defaultConfig?.visualLeadFrames === 'number'
      ? initialSetup.defaultConfig.visualLeadFrames
      : VISUAL_AUDIO_LEAD_FRAMES_25FPS
  );

  const [visualLeadInput, setVisualLeadInput] = useState<string>(() =>
    (typeof initialSetup.defaultConfig?.visualLeadFrames === 'number'
      ? initialSetup.defaultConfig.visualLeadFrames
      : VISUAL_AUDIO_LEAD_FRAMES_25FPS
    ).toFixed(2)
  );

  const [audioMode, setAudioMode] = useState<AudioInputMode>('microphone');

  const [micActive, setMicActive] = useState(false);

  const [micError, setMicError] = useState<string | null>(null);

  // Avatar scale / Dwarf mode (小矮人模式) & stage backdrop alignment
  const [avatarScale, setAvatarScale] = useState<number>(() =>
    typeof initialSetup.defaultConfig?.avatarScale === 'number'
      ? initialSetup.defaultConfig.avatarScale
      : 1.0
  );

  const [avatarScaleInput, setAvatarScaleInput] = useState<string>(() =>
    (typeof initialSetup.defaultConfig?.avatarScale === 'number'
      ? initialSetup.defaultConfig.avatarScale
      : 1.0
    ).toFixed(2)
  );

  const [avatarOffsetY, setAvatarOffsetY] = useState<number>(() =>
    typeof initialSetup.defaultConfig?.avatarOffsetY === 'number'
      ? initialSetup.defaultConfig.avatarOffsetY
      : 0
  );

  const [backdropMode, setBackdropMode] = useState<BackdropMode>(() =>
    (initialSetup.defaultConfig?.backdropMode as BackdropMode) ?? 'ambient-blur'
  );

  const [isolateSubjectCutout, setIsolateSubjectCutout] = useState<boolean>(() =>
    typeof initialSetup.defaultConfig?.isolateSubjectCutout === 'boolean'
      ? initialSetup.defaultConfig.isolateSubjectCutout
      : true
  );

  const [customBgVersion, setCustomBgVersion] = useState(0);

  const [showQuickSwitcherModal, setShowQuickSwitcherModal] = useState(false);

  // Default Language & TTS state
  const [defaultLanguage, setDefaultLanguage] = useState<DefaultLanguage>(() => {
    try {
      const saved = localStorage.getItem('voxframe-default-language') as DefaultLanguage | null;
      if (saved && DEFAULT_LANGUAGE_OPTIONS.some((o) => o.id === saved)) {
        return saved;
      }
    } catch {
      // Ignore storage errors
    }
    return 'auto';
  });

  const [ttsText, setTtsText] = useState(() => {
    try {
      const saved = localStorage.getItem('voxframe-default-language') as DefaultLanguage | null;
      if (saved && DEFAULT_SAMPLE_SCRIPTS[saved]) {
        return DEFAULT_SAMPLE_SCRIPTS[saved];
      }
    } catch {
      // Ignore storage errors
    }
    return DEFAULT_SAMPLE_SCRIPTS['en-US'];
  });

  const [ttsVoice, setTtsVoice] = useState<VoiceOption>(
    initialSetup.preset.analysis.suggestedVoice
  );

  const [ttsStyle, setTtsStyle] = useState('Friendly, articulate, conversational');

  // Voice provider: Gemini built-in TTS/live voice, or ElevenLabs with the
  // user's own API key (localStorage only, see editor/lib/elevenlabs.ts) or server key.
  const [voiceProvider, setVoiceProvider] = useState<VoiceProvider>(loadVoiceProvider);

  const [elevenLabsSettings, setElevenLabsSettings] = useState<ElevenLabsSettings>(
    loadElevenLabsSettings
  );

  const voiceProviderRef = useRef(voiceProvider);

  const elevenLabsSettingsRef = useRef(elevenLabsSettings);

  const elevenHasServerKeyRef = useRef(false);

  const [isGeneratingTts, setIsGeneratingTts] = useState(false);

  const [ttsError, setTtsError] = useState<string | null>(null);

  const [isPlayingGeneratedAudio, setIsPlayingGeneratedAudio] = useState(false);

  const [loopAudio, setLoopAudio] = useState(false);

  const [browserVoices, setBrowserVoices] = useState<SpeechSynthesisVoice[]>([]);

  const [selectedBrowserVoiceUri, setSelectedBrowserVoiceUri] = useState<string>('');

  const [browserPitch, setBrowserPitch] = useState<number>(1.0);

  const [browserRate, setBrowserRate] = useState<number>(1.0);

  const [speechPlaybackSpeed, setSpeechPlaybackSpeed] = useState<0.25 | 0.5 | 1.0>(1.0);

  const speechPlaybackSpeedRef = useRef<0.25 | 0.5 | 1.0>(1.0);

  const [voiceTimbre, setVoiceTimbre] = useState<VoiceTimbreSettings>(() => {
    try {
      const raw = localStorage.getItem('voxframe-voice-timbre');
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<VoiceTimbreSettings>;
        if (typeof parsed.pitchSemitones === 'number') {
          return {
            preset: parsed.preset || 'custom',
            pitchSemitones: Math.max(-10, Math.min(10, parsed.pitchSemitones)),
            lowGainDb: Math.max(-12, Math.min(12, Number(parsed.lowGainDb) || 0)),
            midGainDb: Math.max(-12, Math.min(12, Number(parsed.midGainDb) || 0)),
            highGainDb: Math.max(-12, Math.min(12, Number(parsed.highGainDb) || 0)),
            robotMix: Math.max(0, Math.min(1, Number(parsed.robotMix) || 0)),
          };
        }
      }
    } catch {
      // Ignore storage errors
    }
    return DEFAULT_VOICE_TIMBRE;
  });
  return { isLive, setIsLive, sensitivity, setSensitivity, sensitivityInput, setSensitivityInput, verticalSensitivity, setVerticalSensitivity, verticalSensitivityInput, setVerticalSensitivityInput, horizontalSensitivity, setHorizontalSensitivity, horizontalSensitivityInput, setHorizontalSensitivityInput, teethBalance, setTeethBalance, teethGap, setTeethGap, smoothing, setSmoothing, mouthResponse, setMouthResponse, mouthDamping, setMouthDamping, visualLeadFrames, setVisualLeadFrames, visualLeadInput, setVisualLeadInput, audioMode, setAudioMode, micActive, setMicActive, micError, setMicError, avatarScale, setAvatarScale, avatarScaleInput, setAvatarScaleInput, avatarOffsetY, setAvatarOffsetY, backdropMode, setBackdropMode, isolateSubjectCutout, setIsolateSubjectCutout, customBgVersion, setCustomBgVersion, showQuickSwitcherModal, setShowQuickSwitcherModal, defaultLanguage, setDefaultLanguage, ttsText, setTtsText, ttsVoice, setTtsVoice, ttsStyle, setTtsStyle, voiceProvider, setVoiceProvider, elevenLabsSettings, setElevenLabsSettings, voiceProviderRef, elevenLabsSettingsRef, elevenHasServerKeyRef, isGeneratingTts, setIsGeneratingTts, ttsError, setTtsError, isPlayingGeneratedAudio, setIsPlayingGeneratedAudio, loopAudio, setLoopAudio, browserVoices, setBrowserVoices, selectedBrowserVoiceUri, setSelectedBrowserVoiceUri, browserPitch, setBrowserPitch, browserRate, setBrowserRate, speechPlaybackSpeed, setSpeechPlaybackSpeed, speechPlaybackSpeedRef, voiceTimbre, setVoiceTimbre };
}

export type AfterPlayerConfigState = AfterEditorPortraitState & ReturnType<typeof usePlayerConfigState>;
