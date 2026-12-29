// useChatExportHandlers: chat, uploaded audio and synced export handlers
// Split from App.tsx (behaviour-preserving modularization). Statements moved
// verbatim in original relative order; former App locals arrive via the typed
// AppContext (ctx). Forward references to later logic modules read ctx.* at
// call time, matching the original closure over later declarations.

import { arrayBufferToBase64, base64ToArrayBuffer } from '../../core/audioCodec';
import { CANVAS_SIZE } from '../../core/options';
import { type AvatarChatMessage, type AvatarExpression, type SearchSource, type GesturePoseState } from '../../core/types';
import { isNeutralTimbre, applyTimbreToAudioBuffer } from '../../core/voiceTimbre';
import { extractAiPhonemeAnchorPatch } from '../../core/phoneme/aiAnchors';
import { applyAiPhonemeAnchorsClient } from '../../player/api/phonemeVisemes';
import { type PrecomputedAudioTimeline } from '../../player/api/audioFeatures';
import { stripEmotionTags, buildExpressionSchedule, inferAcousticExpression, sampleExpressionFromSchedule } from '../../player/api/expressionDetector';
import { buildGestureSchedule, sampleLiveGesturePose, sampleGesturePoseFromSchedule } from '../../player/api/gestureEngine';
import { renderLipSyncFrame } from '../../player/api/lipSyncRenderer';
import { OcularSmoother, createEmptyOcularFrameState, computeOcularTargetsInto } from '../../player/api/ocularExpression';
import { computeHeartbeatState } from '../../player/api/physiologyMotion';
import { type SubtitleSchedule, type SubtitleCue, buildSubtitleScheduleFromCues, buildSubtitleScheduleFromText, buildSrtFromSchedule, sampleSubtitleAt, drawCanvasSubtitles } from '../../player/api/subtitleEngine';
import type { AfterEmotionSpeechHandlers } from './useEmotionSpeechHandlers';

const EXPORT_FPS = 25;

export function useChatExportHandlers(appCtx: AfterEmotionSpeechHandlers) {
  const { analysis, setIsLive, audioMode, defaultLanguage, ttsText, ttsStyle, audioFileName, setAudioFileName, audioFileUrl, setAudioFileUrl, setAvatarExpression, uploadedSubtitleSchedule, setUploadedSubtitleSchedule, setIsTranscribingSubtitles, setSubtitleGenError, webSearchEnabled, chatMessages, setChatMessages, chatInput, setChatInput, isChatThinking, setIsChatThinking, setChatError, chatVoiceMode, chatScrollRef, audioOffsetSec, segmentFrames, overlapFrames, setHasExportableAudio, setIsSyncExporting, setSyncExportProgress, setSyncExportError, syncExportResult, setSyncExportResult, customBgImgRef, evaluatedAnimationRef, bufferRef, voiceTimbreRef, playbackTimelineRef, subtitlesEnabledRef, subtitleStyleRef, audioSubtitleCacheRef, defaultLanguageRef, latestAudioSourceRef, cameraActiveRef, isLiveRef, landmarksRef, mouthStyleRef, sensitivityRef, verticalSensitivityRef, horizontalSensitivityRef, teethBalanceRef, teethGapRef, smoothingRef, mouthResponseRef, mouthDampingRef, visualLeadFramesRef, heartbeatEnabledRef, heartbeatBpmRef, gesturesEnabledRef, gestureIntensityRef, bodyMotionEnabledRef, bodyMotionModeRef, bodyMotionIntensityRef, vfxModeRef, bodyRigRef, bodySegCacheRef, showBodySkeletonRef, manualGestureOverrideRef, externalDriveFrameRef, avatarExpressionRef, autoExpressionRef, eyebrowRaiseRef, browLidCouplingRef, emotionTransitionMsRef, dentalConfigRef, mouthExpressiveConfigRef, avatarScaleRef, avatarOffsetYRef, backdropModeRef, isolateSubjectCutoutRef, ensureAudioGraph, stopGeneratedAudioPlayback, captureCameraFrameBase64, playAudioBufferWithLipSync, speakTextWithAvatar, handleSpeakTts } = appCtx;

  // Multi-turn Type-to-Talk conversation with avatar (text -> Gemini reply -> spoken lip-sync)
  const handleSendChatMessage = async (overrideText?: string) => {
    const cleanText = (overrideText ?? chatInput).trim();
    if (!cleanText || isChatThinking) return;

    stopGeneratedAudioPlayback();
    setChatError(null);
    if (!overrideText) {
      setChatInput('');
    }

    const userMsg: AvatarChatMessage = {
      id: `u-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      role: 'user',
      text: cleanText,
      timestamp: Date.now(),
    };
    const priorHistory = chatMessages.slice(-12).map((m) => ({
      role: m.role,
      text: m.text,
    }));
    setChatMessages((prev) => [...prev, userMsg]);
    setIsChatThinking(true);
    isLiveRef.current = true;
    setIsLive(true);

    try {
      const cameraFrameBase64 = cameraActiveRef.current
        ? captureCameraFrameBase64()
        : null;
      const res = await fetch('/api/avatar-chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: cleanText,
          history: priorHistory,
          persona: analysis.speciesOrLabel || 'Portrait Avatar',
          style: ttsStyle,
          lang: defaultLanguage,
          webSearch: webSearchEnabled,
          ...(cameraFrameBase64
            ? { cameraFrameBase64, cameraMimeType: 'image/jpeg' }
            : {}),
        }),
      });
      const data = (await res.json()) as {
        reply?: string;
        expression?: AvatarExpression;
        sources?: SearchSource[];
        searchQueries?: string[];
        error?: string;
      };

      if (!res.ok || !data.reply) {
        throw new Error(data.error || 'Avatar could not generate a reply.');
      }

      // AI may customize per-phoneme fine anchors via a ```json patch block:
      // apply + persist + log it, and never speak/show the raw block.
      const anchorPatch = extractAiPhonemeAnchorPatch(data.reply);
      if (anchorPatch) {
        applyAiPhonemeAnchorsClient(anchorPatch, 'chat');
        data.reply = data.reply.replace(/```json[\s\S]*?```/i, '').trim() || '已按你的要求调整音素口型锚点。';
      }
      const replyExpr = data.expression || 'neutral';
      if (autoExpressionRef.current) {
        avatarExpressionRef.current = replyExpr;
        setAvatarExpression(replyExpr);
      }

      const avatarMsg: AvatarChatMessage = {
        id: `a-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        role: 'avatar',
        text: data.reply,
        expression: replyExpr,
        sources: Array.isArray(data.sources) ? data.sources : [],
        searchQueries: Array.isArray(data.searchQueries) ? data.searchQueries : [],
        timestamp: Date.now(),
      };
      setChatMessages((prev) => [...prev, avatarMsg]);

      window.requestAnimationFrame(() => {
        if (chatScrollRef.current) {
          chatScrollRef.current.scrollTop = chatScrollRef.current.scrollHeight;
        }
      });

      await speakTextWithAvatar(data.reply, {
        browserOnly: chatVoiceMode === 'browser',
        label: 'Type-to-Talk Reply',
        expressionFallback: replyExpr,
        onNotice: setChatError,
      });
    } catch (err: unknown) {
      setChatError(
        err instanceof Error ? err.message : 'Unable to send message to avatar.'
      );
    } finally {
      setIsChatThinking(false);
    }
  };

  // Auto-transcribe uploaded speech audio into timed subtitle cues via Gemini 3.5 Transcribe
  const transcribeAudioForSubtitles = async (
    base64: string,
    mimeType: string,
    durationSec: number,
    cacheKey: string,
    timeline?: PrecomputedAudioTimeline
  ): Promise<SubtitleSchedule | null> => {
    const cached = audioSubtitleCacheRef.current.get(cacheKey);
    if (cached) {
      setUploadedSubtitleSchedule(cached);
      setSubtitleGenError(null);
      if (playbackTimelineRef.current) {
        playbackTimelineRef.current.subtitleSchedule = cached;
      }
      if (latestAudioSourceRef.current) {
        latestAudioSourceRef.current.subtitleSchedule = cached;
      }
      return cached;
    }

    setIsTranscribingSubtitles(true);
    setSubtitleGenError(null);
    try {
      const res = await fetch('/api/transcribe-subtitles', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          audioBase64: base64,
          mimeType,
          durationSec,
          lang: defaultLanguageRef.current,
        }),
      });
      const data = (await res.json()) as {
        cues?: SubtitleCue[];
        fullText?: string;
        error?: string;
      };
      if (!res.ok) {
        throw new Error(data.error || 'Failed to transcribe audio for subtitles.');
      }

      let schedule: SubtitleSchedule | null = null;
      if (Array.isArray(data.cues) && data.cues.length > 0) {
        schedule = buildSubtitleScheduleFromCues(data.cues, durationSec);
      } else if (data.fullText && data.fullText.trim()) {
        schedule = buildSubtitleScheduleFromText(
          data.fullText.trim(),
          durationSec,
          timeline
        );
      }

      if (schedule && schedule.cues.length > 0) {
        audioSubtitleCacheRef.current.set(cacheKey, schedule);
        setUploadedSubtitleSchedule(schedule);
        if (playbackTimelineRef.current) {
          playbackTimelineRef.current.subtitleSchedule = schedule;
        }
        if (latestAudioSourceRef.current) {
          latestAudioSourceRef.current.subtitleSchedule = schedule;
          latestAudioSourceRef.current.scriptText = schedule.sourceText;
        }
      } else {
        setUploadedSubtitleSchedule(null);
      }
      return schedule;
    } catch (err: unknown) {
      setSubtitleGenError(
        err instanceof Error ? err.message : 'Unable to generate audio captions.'
      );
      return null;
    } finally {
      setIsTranscribingSubtitles(false);
    }
  };

  // Upload & play custom audio file for lip-sync + auto-subtitles
  const handleAudioFileUpload = async (file: File) => {
    setAudioFileName(file.name);
    if (audioFileUrl) {
      URL.revokeObjectURL(audioFileUrl);
    }
    const url = URL.createObjectURL(file);
    setAudioFileUrl(url);
    const arrayBuffer = await file.arrayBuffer();
    const rawCopy = arrayBuffer.slice(0);
    const base64 = arrayBufferToBase64(rawCopy);
    const mime = file.type || 'audio/mpeg';
    const cacheKey = `${file.name}|${rawCopy.byteLength}`;
    const cachedSub = audioSubtitleCacheRef.current.get(cacheKey) ?? null;

    setUploadedSubtitleSchedule(cachedSub);
    setSubtitleGenError(null);
    latestAudioSourceRef.current = {
      base64,
      mimeType: mime,
      scriptText: cachedSub?.sourceText,
      subtitleSchedule: cachedSub ?? undefined,
      label: file.name,
    };
    setHasExportableAudio(true);

    const { ctx } = await ensureAudioGraph();
    const decoded = await ctx.decodeAudioData(arrayBuffer);
    const timeline = await playAudioBufferWithLipSync(
      decoded,
      undefined,
      'neutral',
      cachedSub
    );

    if (!cachedSub) {
      void transcribeAudioForSubtitles(
        base64,
        mime,
        decoded.duration,
        cacheKey,
        timeline
      );
    }
  };

  const handlePlayUploadedAudio = async () => {
    if (!audioFileUrl) return;
    const res = await fetch(audioFileUrl);
    const buf = await res.arrayBuffer();
    const rawCopy = buf.slice(0);
    const base64 = arrayBufferToBase64(rawCopy);
    const cacheKey = `${audioFileName || 'Audio Track'}|${rawCopy.byteLength}`;
    const existingSub =
      uploadedSubtitleSchedule ?? audioSubtitleCacheRef.current.get(cacheKey) ?? null;

    latestAudioSourceRef.current = {
      base64,
      mimeType: 'audio/mpeg',
      scriptText: existingSub?.sourceText,
      subtitleSchedule: existingSub ?? undefined,
      label: audioFileName || 'Audio Track',
    };
    setHasExportableAudio(true);

    const { ctx } = await ensureAudioGraph();
    const decoded = await ctx.decodeAudioData(buf);
    await playAudioBufferWithLipSync(decoded, undefined, 'neutral', existingSub);
  };

  const handleApplyEditedUploadedSubtitles = (editedText: string) => {
    const src = latestAudioSourceRef.current;
    const dur =
      uploadedSubtitleSchedule?.durationSec ||
      playbackTimelineRef.current?.timeline.duration ||
      5;
    const schedule = buildSubtitleScheduleFromText(
      editedText,
      dur,
      playbackTimelineRef.current?.timeline
    );
    setUploadedSubtitleSchedule(schedule);
    if (src) {
      src.subtitleSchedule = schedule;
      src.scriptText = schedule.sourceText;
    }
    if (playbackTimelineRef.current) {
      playbackTimelineRef.current.subtitleSchedule = schedule;
    }
  };

  const handleDownloadUploadedSrt = () => {
    const schedule =
      uploadedSubtitleSchedule ||
      latestAudioSourceRef.current?.subtitleSchedule ||
      playbackTimelineRef.current?.subtitleSchedule;
    if (!schedule || schedule.cues.length === 0) return;
    const srt = buildSrtFromSchedule(schedule);
    const blob = new Blob([srt], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${(audioFileName || 'voxframe-captions').replace(/\.[^.]+$/, '')}.srt`;
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const computeMouthRoiNorm = () => {
    const l = landmarksRef.current;
    const minX = Math.max(0, (l.mouthLeft.x - 45) / 1000);
    const maxX = Math.min(1, (l.mouthRight.x + 45) / 1000);
    const minY = Math.max(0, (l.upperLip.y - 30) / 1000);
    const maxY = Math.min(1, (l.lowerLip.y + 45) / 1000);
    return {
      x: minX,
      y: minY,
      w: Math.max(0.14, maxX - minX),
      h: Math.max(0.1, maxY - minY),
    };
  };

  // Deterministic 25fps CFR + 16kHz Mono + Frame-Aligned Overlapping Segment Export + Sync Check
  const handleExportSynced25fpsMp4 = async () => {
    const prepared = bufferRef.current;
    if (!prepared) {
      setSyncExportError('Portrait buffer is not ready yet.');
      return;
    }

    let audioSrc = latestAudioSourceRef.current;
    if (!audioSrc && audioMode === 'tts' && ttsText.trim()) {
      await handleSpeakTts();
      audioSrc = latestAudioSourceRef.current;
    }

    if (!audioSrc) {
      setSyncExportError(
        'Please upload an audio file or generate AI Script voice first before exporting 25fps synced MP4.'
      );
      return;
    }

    setIsSyncExporting(true);
    setSyncExportError(null);
    setSyncExportProgress('Converting audio to 16kHz mono WAV...');

    try {
      const { encodeAudioBufferToWav, parsePcm16Wav, computeSegmentedVisemeTrack } =
        await import('../../editor/lib/segmentedExport');
      let exportAudioBase64 = audioSrc.base64;
      let exportAudioMime = audioSrc.mimeType;

      if (!isNeutralTimbre(voiceTimbreRef.current)) {
        setSyncExportProgress('Applying voice timbre & EQ effects...');
        const { ctx } = await ensureAudioGraph();
        const rawBuf = base64ToArrayBuffer(audioSrc.base64);
        const decoded = await ctx.decodeAudioData(rawBuf.slice(0));
        const processed = await applyTimbreToAudioBuffer(
          decoded,
          voiceTimbreRef.current
        );
        const wavBuf = encodeAudioBufferToWav(processed);
        exportAudioBase64 = arrayBufferToBase64(wavBuf);
        exportAudioMime = 'audio/wav';
      }

      const prepRes = await fetch('/api/sync-export/prepare-audio', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          audioBase64: exportAudioBase64,
          mimeType: exportAudioMime,
        }),
      });
      const prepData = await prepRes.json();
      if (!prepRes.ok) {
        throw new Error(prepData.error || 'Failed to prepare 16kHz mono audio.');
      }

      const {
        jobId,
        audio16kWavBase64,
        sampleRate,
        durationSec,
        targetFrames,
      } = prepData as {
        jobId: string;
        audio16kWavBase64: string;
        sampleRate: number;
        durationSec: number;
        targetFrames: number;
      };

      const wavBuf = base64ToArrayBuffer(audio16kWavBase64);
      const parsed = parsePcm16Wav(wavBuf);

      setSyncExportProgress(
        `Planning ${targetFrames} frames @ ${EXPORT_FPS}fps (round(${durationSec.toFixed(2)}s × 25))...`
      );

      const exportSpokenText = audioSrc.scriptText?.trim()
        ? stripEmotionTags(audioSrc.scriptText) || audioSrc.scriptText
        : undefined;
      const { segments, frames: visemeFrames } = computeSegmentedVisemeTrack({
        pcm16k: parsed.samples,
        sampleRate: parsed.sampleRate || sampleRate,
        durationSec,
        totalFrames: targetFrames,
        fps: EXPORT_FPS,
        visualLeadFrames: visualLeadFramesRef.current,
        sensitivity: sensitivityRef.current,
        verticalSensitivity: verticalSensitivityRef.current,
        horizontalSensitivity: horizontalSensitivityRef.current,
        smoothing: smoothingRef.current,
        scriptText: exportSpokenText,
        segmentFrames,
        overlapFrames,
      });

      const offCanvas = document.createElement('canvas');
      offCanvas.width = CANVAS_SIZE;
      offCanvas.height = CANVAS_SIZE;
      const offCtx = offCanvas.getContext('2d');
      if (!offCtx) {
        throw new Error('Could not initialize offscreen 2D canvas for export.');
      }

      const exportExpressionSchedule =
        autoExpressionRef.current && audioSrc.scriptText?.trim()
          ? buildExpressionSchedule(audioSrc.scriptText)
          : null;
      const exportSubtitleSchedule =
        subtitlesEnabledRef.current
          ? audioSrc.subtitleSchedule ||
            (exportSpokenText
              ? buildSubtitleScheduleFromText(exportSpokenText, durationSec)
              : null)
          : null;
      let lastExportVocalSec = 0;
      let lastExportExprChangeSec = -10;
      let exportAutoExpr: AvatarExpression = 'neutral';
      const exportOcularSmoother = new OcularSmoother();
      const exportOcularScratch = createEmptyOcularFrameState();
      const exportGestureSchedule =
        gesturesEnabledRef.current && exportSpokenText
          ? buildGestureSchedule(exportSpokenText)
          : null;
      const exportSmoothGesture: GesturePoseState = {
        intent: 'neutral',
        label: 'Conversational · Natural Sway',
        leanX: 0,
        leanY: 0,
        tiltRad: 0,
        poseScale: 1,
        leftShoulderLift: 0,
        rightShoulderLift: 0,
        leftArmAngle: 0,
        rightArmAngle: 0,
        handWavePhase: 0,
        browLift: 0,
      };

      for (const seg of segments) {
        setSyncExportProgress(
          `Rendering segment ${seg.segmentIndex + 1}/${segments.length} (frames ${seg.coreStart}..${seg.coreEnd - 1}, window ${seg.winStart}..${seg.winEnd - 1})...`
        );
        const framesBase64: string[] = [];
        for (let k = seg.coreStart; k < seg.coreEnd; k++) {
          const v = visemeFrames[k];
          const frameTimeSec = k / EXPORT_FPS;
          const progress01 = k / Math.max(1, targetFrames);
          if (v.openness >= 0.06 || v.volumeDb >= -44) {
            lastExportVocalSec = frameTimeSec;
          }
          if (!exportExpressionSchedule && autoExpressionRef.current) {
            const candidate = inferAcousticExpression({
              openness: v.openness,
              volumeDb: v.volumeDb,
              peakHz: v.peakHz,
              speechRate: v.speechRate,
              silenceDurationSec: Math.max(0, frameTimeSec - lastExportVocalSec),
            });
            const holdSec = candidate === 'neutral' ? 0.22 : 0.48;
            if (
              candidate !== exportAutoExpr &&
              frameTimeSec - lastExportExprChangeSec > holdSec
            ) {
              exportAutoExpr = candidate;
              lastExportExprChangeSec = frameTimeSec;
            }
          }
          const frameExpression = exportExpressionSchedule
            ? sampleExpressionFromSchedule(exportExpressionSchedule, progress01)
            : autoExpressionRef.current
              ? exportAutoExpr
              : avatarExpressionRef.current;
          const hb = heartbeatEnabledRef.current
            ? computeHeartbeatState(
                frameTimeSec,
                heartbeatBpmRef.current,
                v.openness
              )
            : null;

          let frameGesture: GesturePoseState | null = null;
          if (gesturesEnabledRef.current) {
            const targetG = manualGestureOverrideRef.current
              ? sampleLiveGesturePose(
                  v.openness,
                  v.spread,
                  v.roundness,
                  v.peakHz,
                  frameTimeSec,
                  gestureIntensityRef.current,
                  manualGestureOverrideRef.current
                )
              : exportGestureSchedule
                ? sampleGesturePoseFromSchedule(
                    exportGestureSchedule,
                    progress01,
                    v.openness,
                    frameTimeSec,
                    gestureIntensityRef.current
                  )
                : sampleLiveGesturePose(
                    v.openness,
                    v.spread,
                    v.roundness,
                    v.peakHz,
                    frameTimeSec,
                    gestureIntensityRef.current
                  );
            exportSmoothGesture.intent = targetG.intent;
            exportSmoothGesture.label = targetG.label;
            exportSmoothGesture.leanX += (targetG.leanX - exportSmoothGesture.leanX) * 0.34;
            exportSmoothGesture.leanY += (targetG.leanY - exportSmoothGesture.leanY) * 0.34;
            exportSmoothGesture.tiltRad += (targetG.tiltRad - exportSmoothGesture.tiltRad) * 0.34;
            exportSmoothGesture.poseScale +=
              (targetG.poseScale - exportSmoothGesture.poseScale) * 0.34;
            exportSmoothGesture.leftShoulderLift +=
              (targetG.leftShoulderLift - exportSmoothGesture.leftShoulderLift) * 0.34;
            exportSmoothGesture.rightShoulderLift +=
              (targetG.rightShoulderLift - exportSmoothGesture.rightShoulderLift) * 0.34;
            exportSmoothGesture.leftArmAngle +=
              (targetG.leftArmAngle - exportSmoothGesture.leftArmAngle) * 0.34;
            exportSmoothGesture.rightArmAngle +=
              (targetG.rightArmAngle - exportSmoothGesture.rightArmAngle) * 0.34;
            exportSmoothGesture.handWavePhase +=
              (targetG.handWavePhase - exportSmoothGesture.handWavePhase) * 0.58;
            exportSmoothGesture.browLift +=
              (targetG.browLift - exportSmoothGesture.browLift) * 0.34;
            const eLw = targetG.leftWristDelta ?? { x: 0, y: 0 };
            const eRw = targetG.rightWristDelta ?? { x: 0, y: 0 };
            const curELw = exportSmoothGesture.leftWristDelta ?? { x: 0, y: 0 };
            const curERw = exportSmoothGesture.rightWristDelta ?? { x: 0, y: 0 };
            exportSmoothGesture.leftWristDelta = {
              x: curELw.x + (eLw.x - curELw.x) * 0.34,
              y: curELw.y + (eLw.y - curELw.y) * 0.34,
            };
            exportSmoothGesture.rightWristDelta = {
              x: curERw.x + (eRw.x - curERw.x) * 0.34,
              y: curERw.y + (eRw.y - curERw.y) * 0.34,
            };
            exportSmoothGesture.leftHandPose = targetG.leftHandPose;
            exportSmoothGesture.rightHandPose = targetG.rightHandPose;
            exportSmoothGesture.leftFingerCurls = targetG.leftFingerCurls;
            exportSmoothGesture.rightFingerCurls = targetG.rightFingerCurls;
            exportSmoothGesture.leftHandInFront = targetG.leftHandInFront;
            exportSmoothGesture.rightHandInFront = targetG.rightHandInFront;
            exportSmoothGesture.countDigit = targetG.countDigit;
            frameGesture = { ...exportSmoothGesture };
          }

          const subLine = exportSubtitleSchedule
            ? sampleSubtitleAt(exportSubtitleSchedule, frameTimeSec)
            : '';

          const exportPauseMs = Math.max(0, (frameTimeSec - lastExportVocalSec) * 1000);
          const frameOcular = exportOcularSmoother.update(
            computeOcularTargetsInto(
              {
                timeSec: frameTimeSec,
                expression: frameExpression,
                gesture: frameGesture,
                openness: v.openness,
                spread: v.spread,
                roundness: v.roundness,
                volumeDb: v.volumeDb,
                peakHz: v.peakHz,
                f0Hz: v.f0Hz ?? 0,
                speechRate: v.speechRate,
                spokenText: subLine,
                pauseMs: exportPauseMs,
                isLive: true,
                eyebrowRaise: eyebrowRaiseRef.current,
                browLidCoupling: browLidCouplingRef.current,
                browSensitivity:
                  landmarksRef.current.eyebrowConfig?.deformationSensitivity ?? 1.0,
                speechProsodyMotion:
                  Boolean(landmarksRef.current.eyebrowConfig?.speechProsodyMotion),
                eyeMotionConfig: landmarksRef.current.eyeMotionConfig,
              },
              exportOcularScratch
            ),
            60 / EXPORT_FPS,
            false,
            emotionTransitionMsRef.current
          );

          renderLipSyncFrame({
            ctx: offCtx,
            sourceCanvas: prepared.buffer,
            sourcePixels: prepared.pixels,
            width: CANVAS_SIZE,
            height: CANVAS_SIZE,
            landmarks: landmarksRef.current,
            mouthStyle: mouthStyleRef.current,
            openness: v.openness,
            spread: v.spread,
            roundness: v.roundness,
            tongueLift: v.tongueLift,
            tongueCurl: v.tongueCurl,
            tongueBlade: v.tongueBlade,
            tongueProtrusion: v.tongueProtrusion,
            lipPress: v.lipPress,
            labiodental: v.labiodental,
            speechRate: v.speechRate,
            peakHz: v.peakHz,
            timeSec: frameTimeSec,
            isLive: true,
            eyelidColorLeft: prepared.eyelidColorLeft,
            eyelidColorRight: prepared.eyelidColorRight,
            skinLuminance: prepared.skinLuminance,
            heartbeat: hb,
            heartbeatIntensity: heartbeatEnabledRef.current ? 1 : 0,
            gesture: frameGesture,
            armRig: prepared.armRig,
            expression: frameExpression,
            ocular: frameOcular,
            eyebrowRaise: eyebrowRaiseRef.current,
            browLidCoupling: browLidCouplingRef.current,
            avatarScale: avatarScaleRef.current,
            avatarOffsetY: avatarOffsetYRef.current,
            backdropMode: backdropModeRef.current,
            teethBalance: teethBalanceRef.current,
            teethGap: teethGapRef.current,
            dentalConfig: dentalConfigRef.current,
            mouthExpressiveConfig: mouthExpressiveConfigRef.current,
            mouthResponse: mouthResponseRef.current,
            mouthDamping: mouthDampingRef.current,
            vfxMode: vfxModeRef.current,
            bodyRig: bodyRigRef.current,
            bodySegCache: bodySegCacheRef.current,
            externalMotionDrive: externalDriveFrameRef.current,
            evaluatedAnimation: evaluatedAnimationRef.current,
            showBodySkeletonOverlay: showBodySkeletonRef.current,
            isPrecomputedTimeline: true,
            editingAnchors: false,
            bodyMotion: bodyMotionEnabledRef.current
              ? {
                  enabled: true,
                  mode: bodyMotionModeRef.current,
                  intensity: bodyMotionIntensityRef.current,
                }
              : null,
            customBgImage: customBgImgRef.current,
            isolateSubjectCutout: isolateSubjectCutoutRef.current,
          });
          if (subtitlesEnabledRef.current && subLine) {
            drawCanvasSubtitles(
              offCtx,
              CANVAS_SIZE,
              CANVAS_SIZE,
              subLine,
              subtitleStyleRef.current,
              34
            );
          }
          framesBase64.push(offCanvas.toDataURL('image/jpeg', 0.9));
        }

        const segRes = await fetch('/api/sync-export/segment', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            jobId,
            coreStart: seg.coreStart,
            coreEnd: seg.coreEnd,
            framesBase64,
          }),
        });
        const segData = await segRes.json();
        if (!segRes.ok) {
          throw new Error(segData.error || `Failed uploading segment ${seg.segmentIndex + 1}.`);
        }

        await new Promise((resolve) => setTimeout(resolve, 0));
      }

      setSyncExportProgress(
        `Muxing ${targetFrames} frames @ 25fps CFR (offset ${audioOffsetSec >= 0 ? '+' : ''}${audioOffsetSec.toFixed(2)}s) & running Sync check...`
      );

      const finRes = await fetch('/api/sync-export/finalize', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          jobId,
          targetFrames,
          audioOffsetSec,
          mouthRoi: computeMouthRoiNorm(),
        }),
      });
      const finData = await finRes.json();
      if (!finRes.ok) {
        throw new Error(finData.error || 'Failed to finalize 25fps MP4.');
      }

      setSyncExportResult({
        jobId,
        videoUrl: finData.videoUrl,
        durationSec,
        totalFrames: targetFrames,
        segmentCount: segments.length,
        syncReport: finData.syncReport,
      });
    } catch (err: unknown) {
      setSyncExportError(
        err instanceof Error ? err.message : 'Deterministic 25fps export failed.'
      );
    } finally {
      setIsSyncExporting(false);
      setSyncExportProgress(null);
    }
  };

  // Re-mux an already-rendered 25fps frame sequence with a new audioOffsetSec without re-rendering
  const handleReMuxWithOffset = async () => {
    if (!syncExportResult) return;
    setIsSyncExporting(true);
    setSyncExportError(null);
    setSyncExportProgress(
      `Re-muxing 25fps CFR MP4 with audio offset ${audioOffsetSec >= 0 ? '+' : ''}${audioOffsetSec.toFixed(2)}s...`
    );
    try {
      const res = await fetch('/api/sync-export/finalize', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          jobId: syncExportResult.jobId,
          targetFrames: syncExportResult.totalFrames,
          audioOffsetSec,
          mouthRoi: computeMouthRoiNorm(),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Failed to re-mux video with offset.');
      }
      setSyncExportResult((prev) =>
        prev
          ? {
              ...prev,
              videoUrl: data.videoUrl,
              syncReport: data.syncReport,
            }
          : null
      );
    } catch (err: unknown) {
      setSyncExportError(
        err instanceof Error ? err.message : 'Re-mux failed.'
      );
    } finally {
      setIsSyncExporting(false);
      setSyncExportProgress(null);
    }
  };
  return { handleSendChatMessage, transcribeAudioForSubtitles, handleAudioFileUpload, handlePlayUploadedAudio, handleApplyEditedUploadedSubtitles, handleDownloadUploadedSrt, computeMouthRoiNorm, handleExportSynced25fpsMp4, handleReMuxWithOffset };
}

export type AfterChatExportHandlers = AfterEmotionSpeechHandlers & ReturnType<typeof useChatExportHandlers>;
