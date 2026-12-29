// useVoiceProviderLogic: voice provider / ElevenLabs settings handlers
// Split from App.tsx (behaviour-preserving modularization). Statements moved
// verbatim in original relative order; former App locals arrive via the typed
// AppContext (ctx). Forward references to later logic modules read ctx.* at
// call time, matching the original closure over later declarations.

import { fetchElevenLabsStatus, type VoiceProvider, saveVoiceProvider, type ElevenLabsSettings, saveElevenLabsSettings, isElevenLabsReady } from '../../core/elevenlabs';
import { pickVoiceForLanguage } from '../../core/helpers/voiceSelection';
import { DEFAULT_SAMPLE_SCRIPTS } from '../../core/options';
import { loadPhonemeLibraryStore } from '../../core/phoneme';
import { type DefaultLanguage } from '../../core/types';
import { VOICE_TIMBRE_PRESETS } from '../../core/voiceTimbre';
import { setRuntimePhonemeLibraryStore } from '../../player/api/phonemeVisemes';
import { useEffect, useCallback } from 'react';
import type { AfterEditorPreviewLogic } from './useEditorPreviewLogic';

export function useVoiceProviderLogic(appCtx: AfterEditorPreviewLogic) {
  const { defaultLanguage, setDefaultLanguage, ttsText, setTtsText, setTtsStyle, setVoiceProvider, setElevenLabsSettings, voiceProviderRef, elevenLabsSettingsRef, elevenHasServerKeyRef, browserVoices, setBrowserVoices, setSelectedBrowserVoiceUri, setVoiceTimbre, setAvatarExpression } = appCtx;

  useEffect(() => {
    setRuntimePhonemeLibraryStore(loadPhonemeLibraryStore());
    const probeEleven = () => {
      void fetchElevenLabsStatus().then((status) => {
        if (status.hasServerKey) {
          elevenHasServerKeyRef.current = true;
        }
      });
    };
    const ric = (window as unknown as {
      requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
      cancelIdleCallback?: (id: number) => void;
    }).requestIdleCallback;
    const cic = (window as unknown as {
      cancelIdleCallback?: (id: number) => void;
    }).cancelIdleCallback;
    if (ric) {
      const id = ric(probeEleven, { timeout: 2000 });
      return () => cic?.(id);
    }
    const timer = window.setTimeout(probeEleven, 1200);
    return () => window.clearTimeout(timer);
  }, []);

  const handleVoiceProviderChange = (provider: VoiceProvider) => {
    voiceProviderRef.current = provider;
    setVoiceProvider(provider);
    saveVoiceProvider(provider);
  };

  const handleElevenLabsSettingsChange = (settings: ElevenLabsSettings) => {
    elevenLabsSettingsRef.current = settings;
    setElevenLabsSettings(settings);
    saveElevenLabsSettings(settings);
  };

  const useElevenLabsVoice = () =>
    voiceProviderRef.current === 'elevenlabs' &&
    isElevenLabsReady(elevenLabsSettingsRef.current, elevenHasServerKeyRef.current);

  useEffect(() => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    const updateVoices = () => {
      const voices = window.speechSynthesis.getVoices();
      setBrowserVoices(voices);
      if (voices.length > 0) {
        setSelectedBrowserVoiceUri((curr) => curr || pickVoiceForLanguage(voices, defaultLanguage));
      }
    };
    updateVoices();
    window.speechSynthesis.onvoiceschanged = updateVoices;
  }, [defaultLanguage, pickVoiceForLanguage]);

  const handleDefaultLanguageChange = (nextLang: DefaultLanguage) => {
    setDefaultLanguage(nextLang);
    try {
      localStorage.setItem('voxframe-default-language', nextLang);
    } catch {
      // Ignore storage errors
    }
    if (browserVoices.length > 0) {
      const matched = pickVoiceForLanguage(browserVoices, nextLang);
      if (matched) setSelectedBrowserVoiceUri(matched);
    }
    setTtsText((prev) => {
      const isBuiltInSample = Object.values(DEFAULT_SAMPLE_SCRIPTS).includes(prev.trim());
      return isBuiltInSample ? DEFAULT_SAMPLE_SCRIPTS[nextLang] : prev;
    });
  };

  const injectHesitationScript = useCallback(() => {
    const isZh = defaultLanguage === 'zh-CN' || /[\u4e00-\u9fff]/.test(ttsText);
    const isBuiltIn = Object.values(DEFAULT_SAMPLE_SCRIPTS).includes(ttsText.trim());
    if (!ttsText || ttsText.trim().length === 0 || isBuiltIn) {
      setTtsText(
        isZh
          ? '额……其实我……我当时真的不在场。嗯，怎么说呢……我去的时候，那个东西就已经不见了，真的不是我……'
          : 'Well... honestly, I... I was definitely in the office the whole time. Um, you know... I had no idea about that.'
      );
    } else {
      let modified = ttsText.trim();
      if (!modified.includes('...') && !modified.includes('……')) {
        if (isZh) {
          modified = '额……其实……' + modified.replace(/([，。])/g, '……嗯……');
        } else {
          modified = 'Well... honestly, ' + modified.replace(/([,.])/g, '... um, ');
        }
        setTtsText(modified);
      }
    }
    setTtsStyle(
      isZh
        ? '迟疑心虚、带有停顿与微颤语调、略显闪烁'
        : 'Hesitant, guarded, nervous deception with subtle pauses and vocal pitch strain'
    );
    const deceptivePreset = VOICE_TIMBRE_PRESETS.find((p) => p.id === 'deceptive');
    if (deceptivePreset) {
      setVoiceTimbre({
        preset: 'deceptive',
        ...deceptivePreset.settings,
      });
    }
    setAvatarExpression('thoughtful');
  }, [defaultLanguage, ttsText]);
  return { handleVoiceProviderChange, handleElevenLabsSettingsChange, useElevenLabsVoice, handleDefaultLanguageChange, injectHesitationScript };
}

export type AfterVoiceProviderLogic = AfterEditorPreviewLogic & ReturnType<typeof useVoiceProviderLogic>;
