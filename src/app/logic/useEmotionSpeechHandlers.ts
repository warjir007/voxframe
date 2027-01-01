// useEmotionSpeechHandlers: emotion-ocular JSON and text-to-speech handlers
// Split from App.tsx (behaviour-preserving modularization). Statements moved
// verbatim in original relative order; former App locals arrive via the typed
// AppContext (ctx). Forward references to later logic modules read ctx.* at
// call time, matching the original closure over later declarations.

import { arrayBufferToBase64 } from '../../core/audioCodec';
import { synthesizeElevenLabs, isElevenLabsReady } from '../../core/elevenlabs';
import { resolveEmotionSpeechProfile } from '../../core/emotionSpeechProfiles';
import { type EmotionOcularConfigMap, type AvatarExpression } from '../../core/types';
import { isProbablyLipSyncShapeJson, parseLipSyncShapeJson, parseAvatarProfileJson } from '../../editor/lib/avatarProfile';
import { sanitizeEmotionOcularMap } from '../../editor/lib/defaults';
import { buildAudioTimeline } from '../../player/api/audioFeatures';
import { type ExpressionSchedule, stripEmotionTags, buildExpressionSchedule } from '../../player/api/expressionDetector';
import { type GestureSchedule, buildGestureSchedule } from '../../player/api/gestureEngine';
import { parseEmotionOcularImportJson, setCustomEmotionOcularMap, serializeEmotionOcularConfigJson, buildEmotionOcularPromptRules } from '../../player/api/ocularExpression';
import { applyPhonemesToAudioTimeline, buildSpeechVisemeSchedule } from '../../player/api/phonemeVisemes';
import { type SubtitleSchedule, buildSubtitleScheduleFromText, formatLiveSubtitleWindow } from '../../player/api/subtitleEngine';
import type { AfterProfileShapeHandlers } from '../../editor/hooks/useProfileShapeHandlers';

export function useEmotionSpeechHandlers(appCtx: AfterProfileShapeHandlers) {
  const { analysis, landmarks, setAnalyzeError, portraitGeometry, setIsLive, defaultLanguage, ttsText, ttsVoice, ttsStyle, voiceProviderRef, elevenLabsSettingsRef, useElevenLabsVoice, setIsGeneratingTts, setTtsError, setIsPlayingGeneratedAudio, browserVoices, selectedBrowserVoiceUri, browserPitch, browserRate, speechPlaybackSpeedRef, setAvatarExpression, setAutoExpression, emotionOcularMap, setEmotionOcularMap, emotionTransitionMs, setEmotionTransitionMs, configEmotionId, setConfigEmotionId, previewEmotionMappingOnStage, setShowEmotionJsonAiPanel, setEmotionJsonText, setEmotionJsonError, setEmotionJsonNotice, emotionAiContext, emotionAiRule, emotionAiScope, setEmotionAiSummary, setIsGeneratingEmotionJson, setCopiedRules, setShowPromptPreview, setActiveSubtitle, subtitleClearTimerRef, setHasExportableAudio, bufferRef, voiceTimbreRef, activeBufferSourceRef, playbackTimelineRef, loopAudioRef, browserLoopTimerRef, speechLoopAllowedRef, speechSynthRef, speechGestureScheduleRef, speechExpressionScheduleRef, speechSubtitleScheduleRef, activeSubtitleRef, ttsClientCacheRef, latestAudioSourceRef, isLiveRef, avatarExpressionRef, autoExpressionRef, standbyOcularVersionRef, ensureAudioGraph, stopSpeechSynthesis, analyzeSquarePortraitCanvas, applyParsedAvatarProfile, applyParsedLipSyncShape } = appCtx;

  const handleImportAnchorJson = async (file: File) => {
    try {
      const text = await file.text();
      if (isProbablyLipSyncShapeJson(text)) {
        const parsed = parseLipSyncShapeJson(text, {
          portraitGeometry,
          fallbackMouthStyle: analysis.mouthStyle,
        });
        if (!parsed.ok) {
          setAnalyzeError(parsed.error || 'Invalid lipsyn_shape.json file format.');
          return;
        }
        applyParsedLipSyncShape(parsed);
        return;
      }
      const parsed = parseAvatarProfileJson(text, { portraitGeometry });
      if (!parsed.ok) {
        // If avatar parse failed, check if it was actually a lipsyn_shape file without explicit schema
        const fallbackShape = parseLipSyncShapeJson(text, {
          portraitGeometry,
          fallbackMouthStyle: analysis.mouthStyle,
        });
        if (fallbackShape.ok && fallbackShape.appliedGroups.length > 0) {
          applyParsedLipSyncShape(fallbackShape);
          return;
        }
        setAnalyzeError(parsed.error || 'Invalid configuration file format.');
        return;
      }
      applyParsedAvatarProfile(parsed, {
        saveToLocalList: true,
        customName: parsed.profile.name || file.name.replace(/\.json$/i, '') || 'Imported Avatar',
      });
    } catch {
      setAnalyzeError('Could not read configuration file.');
    }
  };

  const handleReanalyzeCurrent = async () => {
    const prepared = bufferRef.current;
    if (!prepared) return;
    await analyzeSquarePortraitCanvas(prepared.buffer);
  };

  const applyEmotionOcularJsonText = (rawText: string, mode: 'merge' | 'replace' = 'replace') => {
    setEmotionJsonError(null);
    setEmotionJsonNotice(null);
    const parsed = parseEmotionOcularImportJson(rawText);
    if (!parsed.ok) {
      setEmotionJsonError(parsed.error || 'Failed to parse emotion mapping JSON.');
      return;
    }
    const nextTransition =
      typeof parsed.transitionMs === 'number' ? parsed.transitionMs : emotionTransitionMs;
    if (typeof parsed.transitionMs === 'number') {
      setEmotionTransitionMs(parsed.transitionMs);
    }
    setEmotionOcularMap((prev) => {
      const nextMap: EmotionOcularConfigMap =
        mode === 'replace' ? { ...parsed.map } : { ...prev, ...parsed.map };
      setCustomEmotionOcularMap(nextMap);
      standbyOcularVersionRef.current += 1;
      setEmotionJsonText(serializeEmotionOcularConfigJson(nextMap, nextTransition, true));
      return nextMap;
    });
    if (previewEmotionMappingOnStage) {
      const firstKey = Object.keys(parsed.map)[0] as AvatarExpression | undefined;
      if (firstKey) {
        setConfigEmotionId(firstKey);
        setAutoExpression(false);
        setAvatarExpression(firstKey);
        avatarExpressionRef.current = firstKey;
      }
    }
    const warnSuffix =
      parsed.warnings.length > 0 ? ` (${parsed.warnings.slice(0, 2).join('; ')})` : '';
    setEmotionJsonNotice(
      `Applied ${parsed.count} emotion mapping${parsed.count === 1 ? '' : 's'} (${mode})${warnSuffix}.`
    );
  };

  const handleEmotionOcularJsonFile = async (file: File) => {
    try {
      const text = await file.text();
      setEmotionJsonText(text);
      setShowEmotionJsonAiPanel(true);
      applyEmotionOcularJsonText(text, 'replace');
    } catch {
      setEmotionJsonError('Could not read the selected JSON file.');
    }
  };

  const handleExportEmotionOcularJson = () => {
    const payload = serializeEmotionOcularConfigJson(emotionOcularMap, emotionTransitionMs, true);
    const blob = new Blob([payload], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'voxframe-emotion-ocular-mapping.json';
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const handleGenerateEmotionOcularWithAi = async () => {
    const trimmedRule = emotionAiRule.trim();
    const trimmedContext = emotionAiContext.trim();
    if (!trimmedRule && !trimmedContext) {
      setEmotionJsonError(
        'Please supply a rule or character/scene context so AI can define the mappings.'
      );
      return;
    }
    setEmotionJsonError(null);
    setEmotionJsonNotice(null);
    setEmotionAiSummary(null);
    setIsGeneratingEmotionJson(true);
    try {
      const res = await fetch('/api/generate-emotion-ocular-json', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          rule: trimmedRule,
          context: trimmedContext,
          scope: emotionAiScope,
          subjectLabel: analysis.speciesOrLabel,
          currentMap: emotionOcularMap,
        }),
      });
      const data = (await res.json()) as {
        summary?: string;
        transitionMs?: number;
        emotionOcularMap?: EmotionOcularConfigMap;
        error?: string;
      };
      if (!res.ok) {
        setEmotionJsonError(data.error || 'AI generation failed.');
        return;
      }
      const nextTransition =
        typeof data.transitionMs === 'number'
          ? Math.max(0, Math.min(1000, Math.round(data.transitionMs)))
          : emotionTransitionMs;
      const sanitized = sanitizeEmotionOcularMap(data.emotionOcularMap);
      const count = Object.keys(sanitized).length;
      if (count === 0) {
        setEmotionJsonError('AI response did not contain valid emotion parameters.');
        return;
      }
      setEmotionTransitionMs(nextTransition);
      setEmotionOcularMap((prev) => {
        const nextMap: EmotionOcularConfigMap = { ...prev, ...sanitized };
        setCustomEmotionOcularMap(nextMap);
        standbyOcularVersionRef.current += 1;
        setEmotionJsonText(serializeEmotionOcularConfigJson(nextMap, nextTransition, true));
        return nextMap;
      });
      setEmotionAiSummary(data.summary || `Generated ${count} emotion definitions.`);
      setEmotionJsonNotice(`AI generated & applied ${count} emotion mappings.`);
      if (previewEmotionMappingOnStage) {
        const previewTarget: AvatarExpression = sanitized[configEmotionId]
          ? configEmotionId
          : ((Object.keys(sanitized)[0] as AvatarExpression | undefined) ?? 'neutral');
        setConfigEmotionId(previewTarget);
        setAutoExpression(false);
        setAvatarExpression(previewTarget);
        avatarExpressionRef.current = previewTarget;
      }
    } catch (err) {
      setEmotionJsonError(
        err instanceof Error ? err.message : 'Network error while generating emotion JSON.'
      );
    } finally {
      setIsGeneratingEmotionJson(false);
    }
  };

  const handleCopyPromptRules = async () => {
    const promptText = buildEmotionOcularPromptRules({
      scope: emotionAiScope,
      context: emotionAiContext,
      rule: emotionAiRule,
      subjectLabel: analysis.speciesOrLabel,
      subjectType: analysis.subjectType,
      mouthStyle: analysis.mouthStyle,
      mouthPerspective: landmarks.mouthPerspective ?? null,
      currentMap: emotionOcularMap,
      transitionMs: emotionTransitionMs,
    });
    setEmotionJsonError(null);
    let ok = false;
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      try {
        await navigator.clipboard.writeText(promptText);
        ok = true;
      } catch {
        ok = false;
      }
    }
    if (!ok) {
      try {
        const ta = document.createElement('textarea');
        ta.value = promptText;
        ta.style.position = 'fixed';
        ta.style.left = '-9999px';
        ta.style.top = '-9999px';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.focus();
        ta.select();
        ok = document.execCommand('copy');
        document.body.removeChild(ta);
      } catch {
        ok = false;
      }
    }
    if (ok) {
      setCopiedRules(true);
      setEmotionJsonNotice(
        'Copied eye control prompt rules to clipboard! You can paste this directly into ChatGPT, Claude, DeepSeek, or any LLM.'
      );
      window.setTimeout(() => setCopiedRules(false), 2400);
    } else {
      setShowPromptPreview(true);
      setEmotionJsonNotice('Select and copy the rule prompt text from the preview box below.');
    }
  };

  // Play an AudioBuffer through Speakers + Recorder with sample-accurate viseme & subtitle timeline
  const playAudioBufferWithLipSync = async (
    audioBuffer: AudioBuffer,
    scriptText?: string,
    expressionFallback: AvatarExpression = 'neutral',
    precomputedSubtitles?: SubtitleSchedule | null
  ) => {
    stopSpeechSynthesis();
    const { ctx, timbreInput } = await ensureAudioGraph();
    if (activeBufferSourceRef.current) {
      try {
        activeBufferSourceRef.current.stop();
      } catch {
        // Ignore already stopped
      }
    }

    let timeline = buildAudioTimeline(audioBuffer, 120);
    let gestureSchedule: GestureSchedule | undefined;
    let expressionSchedule: ExpressionSchedule | undefined;
    let subtitleSchedule: SubtitleSchedule | undefined =
      precomputedSubtitles || undefined;
    if (scriptText && scriptText.trim()) {
      const spokenClean = stripEmotionTags(scriptText) || scriptText;
      timeline = applyPhonemesToAudioTimeline(timeline, spokenClean);
      gestureSchedule = buildGestureSchedule(spokenClean);
      expressionSchedule = buildExpressionSchedule(scriptText, expressionFallback);
      if (!subtitleSchedule) {
        subtitleSchedule = buildSubtitleScheduleFromText(
          spokenClean,
          audioBuffer.duration,
          timeline
        );
      }
      if (autoExpressionRef.current && expressionSchedule.cues.length > 0) {
        const initExpr = expressionSchedule.cues[0].expression;
        avatarExpressionRef.current = initExpr;
        setAvatarExpression(initExpr);
      }
    }
    if (subtitleSchedule && latestAudioSourceRef.current) {
      latestAudioSourceRef.current.subtitleSchedule = subtitleSchedule;
    }
    const startCushion = 0;
    const startTime = ctx.currentTime + startCushion;
    const ctxLatency =
      (ctx as AudioContext & { outputLatency?: number }).outputLatency ||
      ctx.baseLatency ||
      0.015;
    const speakerLatencyMs = Math.round(Math.min(180, Math.max(0, ctxLatency * 1000)));

    const playbackSpeed = speechPlaybackSpeedRef.current;
    const source = ctx.createBufferSource();
    source.buffer = audioBuffer;
    source.playbackRate.value = playbackSpeed;
    source.loop = loopAudioRef.current;
    source.connect(timbreInput);
    activeBufferSourceRef.current = source;
    const currentTimeline = {
      timeline,
      startTime,
      anchorAudioTime: startTime,
      anchorTimelineTime: 0,
      playbackSpeed,
      gestureSchedule,
      expressionSchedule,
      subtitleSchedule,
      wasLooped: loopAudioRef.current,
    };
    playbackTimelineRef.current = currentTimeline;

    isLiveRef.current = true;
    setIsLive(true);
    setIsPlayingGeneratedAudio(true);

    source.onended = () => {
      if (activeBufferSourceRef.current === source) {
        activeBufferSourceRef.current = null;
        window.setTimeout(() => {
          if (playbackTimelineRef.current === currentTimeline) {
            playbackTimelineRef.current = null;
            setIsPlayingGeneratedAudio(false);
            if (!loopAudioRef.current) {
              subtitleClearTimerRef.current = window.setTimeout(() => {
                activeSubtitleRef.current = '';
                setActiveSubtitle('');
              }, 1800);
            }
          }
        }, speakerLatencyMs);
      }
    };
    source.start(startTime);
    return timeline;
  };

  // Fallback local Web Speech Synthesis driven by phoneme-word schedule & charIndex boundaries
  const speakWithBrowserFallback = (
    text: string,
    expressionFallback: AvatarExpression = 'neutral'
  ): boolean => {
    const clean = text.trim();
    const spokenClean = stripEmotionTags(clean) || clean;
    if (!clean) return false;
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
      return false;
    }

    if (activeBufferSourceRef.current) {
      try {
        activeBufferSourceRef.current.stop();
      } catch {
        // Ignore already stopped
      }
      activeBufferSourceRef.current = null;
    }
    playbackTimelineRef.current = null;

    if (browserLoopTimerRef.current !== null) {
      window.clearTimeout(browserLoopTimerRef.current);
      browserLoopTimerRef.current = null;
    }
    speechLoopAllowedRef.current = false;
    window.speechSynthesis.cancel();
    speechLoopAllowedRef.current = true;
    const exprSchedule = buildExpressionSchedule(clean, expressionFallback);
    speechExpressionScheduleRef.current = exprSchedule;
    const initExpr: AvatarExpression =
      exprSchedule.cues.length > 0 ? exprSchedule.cues[0].expression : expressionFallback;
    if (autoExpressionRef.current && exprSchedule.cues.length > 0) {
      avatarExpressionRef.current = initExpr;
      setAvatarExpression(initExpr);
    }
    const emoSpeech = resolveEmotionSpeechProfile(initExpr, 0.85);
    const schedule = buildSpeechVisemeSchedule(spokenClean, emoSpeech.pauseScale);
    speechGestureScheduleRef.current = buildGestureSchedule(spokenClean);
    speechSubtitleScheduleRef.current = buildSubtitleScheduleFromText(
      spokenClean,
      schedule.totalDurationSec
    );
    const utterance = new SpeechSynthesisUtterance(spokenClean);
    utterance.lang =
      defaultLanguage === 'auto'
        ? /[\u4e00-\u9fff]/.test(spokenClean)
          ? 'zh-CN'
          : 'en-US'
        : defaultLanguage;
    const effBrowserRate = Math.max(
      0.35,
      Math.min(1.85, browserRate * speechPlaybackSpeedRef.current * emoSpeech.rateMul)
    );
    utterance.rate = effBrowserRate;
    const timbrePitchRatio = Math.pow(2, voiceTimbreRef.current.pitchSemitones / 12);
    utterance.pitch = Math.max(
      0.45,
      Math.min(1.85, browserPitch * timbrePitchRatio * emoSpeech.pitchMul)
    );
    utterance.volume = Math.max(0.55, Math.min(1.0, emoSpeech.volumeMul));

    if (selectedBrowserVoiceUri && browserVoices.length > 0) {
      const v = browserVoices.find((bv) => bv.voiceURI === selectedBrowserVoiceUri);
      if (v) utterance.voice = v;
    }

    const now = performance.now();
    speechSynthRef.current = {
      active: true,
      startMs: now,
      lastBoundaryMs: now,
      hasReceivedBoundary: false,
      currentWordIdx: 0,
      wordStartMs: now,
      observedSpeedScale: Math.max(0.22, Math.min(1.85, effBrowserRate)),
      schedule,
    };

    isLiveRef.current = true;
    setIsLive(true);
    setIsPlayingGeneratedAudio(true);

    utterance.onstart = () => {
      const t0 = performance.now();
      speechSynthRef.current.startMs = t0;
      speechSynthRef.current.wordStartMs = t0;
      speechSynthRef.current.lastBoundaryMs = t0;
    };

    utterance.onboundary = (event: SpeechSynthesisEvent) => {
      const tNow = performance.now();
      const wasFirstBoundary = !speechSynthRef.current.hasReceivedBoundary;
      speechSynthRef.current.lastBoundaryMs = tNow;
      speechSynthRef.current.hasReceivedBoundary = true;

      const words = schedule.words;
      if (typeof event.charIndex === 'number' && words.length > 0) {
        let matchedIdx = speechSynthRef.current.currentWordIdx;
        for (let i = 0; i < words.length; i++) {
          if (event.charIndex < words[i].charEnd) {
            matchedIdx = i;
            break;
          }
          if (i === words.length - 1) matchedIdx = i;
        }
        if (
          matchedIdx !== speechSynthRef.current.currentWordIdx ||
          wasFirstBoundary
        ) {
          speechSynthRef.current.currentWordIdx = matchedIdx;
          speechSynthRef.current.wordStartMs = tNow;
        }

        const elapsedSec = (tNow - speechSynthRef.current.startMs) / 1000;
        const expectedSec = words[matchedIdx].startSec;
        if (matchedIdx > 0 && elapsedSec > 0.22 && expectedSec > 0.22) {
          const measuredScale = Math.max(
            0.22,
            Math.min(1.85, expectedSec / elapsedSec)
          );
          speechSynthRef.current.observedSpeedScale =
            speechSynthRef.current.observedSpeedScale * 0.5 + measuredScale * 0.5;
        }
      } else {
        speechSynthRef.current.currentWordIdx = Math.min(
          Math.max(0, words.length - 1),
          speechSynthRef.current.currentWordIdx + 1
        );
        speechSynthRef.current.wordStartMs = tNow;
      }
    };

    utterance.onend = () => {
      speechSynthRef.current.active = false;
      if (loopAudioRef.current && speechLoopAllowedRef.current && isLiveRef.current) {
        browserLoopTimerRef.current = window.setTimeout(() => {
          if (loopAudioRef.current && speechLoopAllowedRef.current && isLiveRef.current) {
            speakWithBrowserFallback(clean, expressionFallback);
          } else {
            setIsPlayingGeneratedAudio(false);
          }
        }, 120);
      } else {
        setIsPlayingGeneratedAudio(false);
        subtitleClearTimerRef.current = window.setTimeout(() => {
          activeSubtitleRef.current = '';
          setActiveSubtitle('');
        }, 1800);
      }
    };
    utterance.onerror = () => {
      speechSynthRef.current.active = false;
      speechLoopAllowedRef.current = false;
      setIsPlayingGeneratedAudio(false);
    };

    window.speechSynthesis.speak(utterance);
    return true;
  };

  // Shared text-to-avatar voice driver (Gemini TTS with client cache & browser fallback)
  const speakTextWithAvatar = async (
    text: string,
    options?: {
      browserOnly?: boolean;
      label?: string;
      expressionFallback?: AvatarExpression;
      onNotice?: (msg: string | null) => void;
    }
  ) => {
    const cleanText = text.trim();
    const spokenCleanText = stripEmotionTags(cleanText) || cleanText;
    if (!cleanText) return;
    const setNotice = options?.onNotice ?? setTtsError;
    const label = options?.label ?? 'AI Script Voice';
    const expressionFallback = options?.expressionFallback ?? 'neutral';
    setNotice(null);

    if (subtitleClearTimerRef.current !== null) {
      window.clearTimeout(subtitleClearTimerRef.current);
      subtitleClearTimerRef.current = null;
    }
    const initialSub = formatLiveSubtitleWindow(spokenCleanText);
    activeSubtitleRef.current = initialSub;
    setActiveSubtitle(initialSub);

    if (options?.browserOnly) {
      const ok = speakWithBrowserFallback(cleanText, expressionFallback);
      if (!ok) {
        setNotice('Browser speech synthesis is unavailable in this browser.');
      }
      return;
    }

    if (voiceProviderRef.current === 'elevenlabs' && !useElevenLabsVoice()) {
      const startedFallback = speakWithBrowserFallback(cleanText, expressionFallback);
      setNotice(
        startedFallback
          ? 'ElevenLabs 尚未配置完整（缺 API Key 或音色），已用浏览器语音兜底；请在声音设置补全，或切回 Gemini。'
          : 'ElevenLabs 尚未配置完整（缺 API Key 或音色），请在声音设置补全，或切回 Gemini。'
      );
      return;
    }

    const ttsExprSchedule = buildExpressionSchedule(cleanText, expressionFallback);
    const ttsEmotion: AvatarExpression =
      ttsExprSchedule.cues.length > 0 ? ttsExprSchedule.cues[0].expression : expressionFallback;
    const ttsEmoSpeech = resolveEmotionSpeechProfile(ttsEmotion, 0.85);

    if (useElevenLabsVoice()) {
      const baseSettings = elevenLabsSettingsRef.current;
      const settings = {
        ...baseSettings,
        style: Math.max(0, Math.min(1, baseSettings.style + ttsEmoSpeech.elevenStyleDelta)),
        stability: Math.max(
          0.15,
          Math.min(0.95, baseSettings.stability + ttsEmoSpeech.elevenStabilityDelta)
        ),
      };
      const elevenCacheKey =
        `elevenlabs|${settings.voiceId}|${settings.modelId}|${ttsEmotion}|` +
        `${settings.stability.toFixed(2)}|${settings.similarityBoost}|${settings.style.toFixed(2)}|${spokenCleanText}`;
      const cachedEleven = ttsClientCacheRef.current.get(elevenCacheKey);
      if (cachedEleven) {
        const { encodeAudioBufferToWav } = await import('../../editor/lib/segmentedExport');
        latestAudioSourceRef.current = {
          base64: arrayBufferToBase64(encodeAudioBufferToWav(cachedEleven)),
          mimeType: 'audio/wav',
          scriptText: cleanText,
          label,
        };
        setHasExportableAudio(true);
        await playAudioBufferWithLipSync(cachedEleven, cleanText, expressionFallback);
        return;
      }
      try {
        const data = await synthesizeElevenLabs(settings, spokenCleanText);
        latestAudioSourceRef.current = {
          base64: data.audioBase64,
          mimeType: data.mimeType,
          scriptText: cleanText,
          label,
        };
        setHasExportableAudio(true);
        const binary = atob(data.audioBase64);
        const bytes = new Uint8Array(binary.length);
        for (let i = 0; i < binary.length; i++) {
          bytes[i] = binary.charCodeAt(i);
        }
        const { ctx } = await ensureAudioGraph();
        const decoded = await ctx.decodeAudioData(bytes.buffer.slice(0));
        if (ttsClientCacheRef.current.size >= 12) {
          const oldestKey = ttsClientCacheRef.current.keys().next().value;
          if (oldestKey) ttsClientCacheRef.current.delete(oldestKey);
        }
        ttsClientCacheRef.current.set(elevenCacheKey, decoded);
        await playAudioBufferWithLipSync(decoded, cleanText, expressionFallback);
      } catch (err) {
        const message =
          err instanceof Error ? err.message : 'ElevenLabs 合成失败。';
        const startedFallback = speakWithBrowserFallback(cleanText, expressionFallback);
        setNotice(
          startedFallback
            ? `${message} 已用浏览器语音兜底播放；也可在声音设置切回 Gemini。`
            : `${message} 可在声音设置切回 Gemini。`
        );
      }
      return;
    }

    const cacheKey = `${defaultLanguage}|${ttsVoice}|${ttsEmotion}|${ttsStyle.trim()}|${spokenCleanText}`;
    const cachedBuffer = ttsClientCacheRef.current.get(cacheKey);
    if (cachedBuffer) {
      const { encodeAudioBufferToWav } = await import('../../editor/lib/segmentedExport');
      const wavBuf = encodeAudioBufferToWav(cachedBuffer);
      latestAudioSourceRef.current = {
        base64: arrayBufferToBase64(wavBuf),
        mimeType: 'audio/wav',
        scriptText: cleanText,
        label,
      };
      setHasExportableAudio(true);
      await playAudioBufferWithLipSync(cachedBuffer, cleanText, expressionFallback);
      return;
    }

    const res = await fetch('/api/tts', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        text: spokenCleanText,
        voiceName: ttsVoice,
        style: ttsStyle,
        lang: defaultLanguage,
        emotion: ttsEmotion,
        emotionIntensity: 0.85,
      }),
    });
    const data = await res.json();

    if (res.status === 429 || data.quotaExceeded) {
      const startedFallback = speakWithBrowserFallback(cleanText, expressionFallback);
      setNotice(
        startedFallback
          ? `${data.error || 'Free-tier quota reached for Gemini TTS. Select a billing-enabled API key in Settings > Secrets to increase your quota.'} Playing with local browser voice fallback.`
          : data.error ||
              'Free-tier quota reached for Gemini TTS. Select a billing-enabled API key in Settings > Secrets to increase your quota.'
      );
      return;
    }

    if (!res.ok) {
      throw new Error(data.error || 'Failed to synthesize voice.');
    }

    latestAudioSourceRef.current = {
      base64: data.audioBase64,
      mimeType: data.mimeType || 'audio/wav',
      scriptText: cleanText,
      label,
    };
    setHasExportableAudio(true);

    const binary = atob(data.audioBase64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }

    const { ctx } = await ensureAudioGraph();
    const decoded = await ctx.decodeAudioData(bytes.buffer.slice(0));
    if (ttsClientCacheRef.current.size >= 12) {
      const oldestKey = ttsClientCacheRef.current.keys().next().value;
      if (oldestKey) ttsClientCacheRef.current.delete(oldestKey);
    }
    ttsClientCacheRef.current.set(cacheKey, decoded);
    await playAudioBufferWithLipSync(decoded, cleanText, expressionFallback);
  };

  // Generate Gemini TTS speech and drive lip-sync (with local cache & browser fallback on 429 quota)
  const handleSpeakTts = async () => {
    const cleanText = ttsText.trim();
    if (!cleanText) return;
    setIsGeneratingTts(true);
    setTtsError(null);
    try {
      await speakTextWithAvatar(cleanText, {
        label: 'AI Script Voice',
        onNotice: setTtsError,
      });
    } catch (err: unknown) {
      setTtsError(
        err instanceof Error ? err.message : 'Unable to generate speech.'
      );
    } finally {
      setIsGeneratingTts(false);
    }
  };

  // ElevenLabs settings "试听": synthesize a sample and drive lip-sync.
  // Throws on failure so the settings UI can show the exact error.
  const handleTestElevenLabsVoice = async () => {
    const settings = elevenLabsSettingsRef.current;
    if (!isElevenLabsReady(settings)) {
      throw new Error('请先填写 ElevenLabs API Key 并选择音色。');
    }
    const sample =
      defaultLanguage.startsWith('zh') || defaultLanguage.startsWith('cmn')
        ? '你好，我是你的数字人，很高兴认识你。'
        : 'Hello, I am your digital avatar. Nice to meet you.';
    const data = await synthesizeElevenLabs(settings, sample);
    const binary = atob(data.audioBase64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    const { ctx } = await ensureAudioGraph();
    const decoded = await ctx.decodeAudioData(bytes.buffer.slice(0));
    await playAudioBufferWithLipSync(decoded, sample, 'happy');
  };
  return { handleImportAnchorJson, handleReanalyzeCurrent, applyEmotionOcularJsonText, handleEmotionOcularJsonFile, handleExportEmotionOcularJson, handleGenerateEmotionOcularWithAi, handleCopyPromptRules, playAudioBufferWithLipSync, speakWithBrowserFallback, speakTextWithAvatar, handleSpeakTts, handleTestElevenLabsVoice };
}

export type AfterEmotionSpeechHandlers = AfterProfileShapeHandlers & ReturnType<typeof useEmotionSpeechHandlers>;
