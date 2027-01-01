// useLiveCallLogic: Gemini Live call, camera, ElevenLabs live re-voicing queue
// Split from App.tsx (behaviour-preserving modularization). Statements moved
// verbatim in original relative order; former App locals arrive via the typed
// AppContext (ctx). Forward references to later logic modules read ctx.* at
// call time, matching the original closure over later declarations.

import { downsampleFloat32To16kHz, float32ToPcm16Base64, pcm16Base64ToFloat32 } from '../../core/audioCodec';
import { synthesizeElevenLabs } from '../../core/elevenlabs';
import { type SearchSource, type AvatarExpression, type AudioInputMode } from '../../core/types';
import { buildAudioTimeline } from '../api/audioFeatures';
import { classifyTextExpression } from '../api/expressionDetector';
import { parseEmotionMarker } from '../lib/emotion/appraisal';
import { applyAiPhonemeAnchorsClient, applyPhonemesToAudioTimeline } from '../api/phonemeVisemes';
import { formatLiveSubtitleWindow } from '../api/subtitleEngine';
import { liveTurnClock, LIVE_START_CUSHION_SEC, parseInlineEmotionMarkers, countUnits } from '../lib/live/turnClock';
import { ensureCmudictLoaded } from '../lib/phoneme/english';
import { useEffect, useCallback } from 'react';
import type { AfterStageRenderLoop } from './useStageRenderLoop';

export function useLiveCallLogic(appCtx: AfterStageRenderLoop & { stopRecording: () => void }) {
  const { analysis, isLive, setIsLive, audioMode, setAudioMode, setMicError, defaultLanguage, ttsVoice, ttsStyle, elevenLabsSettingsRef, useElevenLabsVoice, setIsPlayingGeneratedAudio, isRecording, setRecordingSec, setAvatarExpression, setAvatarEmotionIntensity, setActiveSubtitle, liveCallStatus, setLiveCallStatus, setLiveCallMuted, setLiveCallError, setNetworkPingMs, setIsNetworkDegraded, networkPingMsRef, isNetworkDegradedRef, setLiveCallSearchingQuery, setLiveCallSources, setAvatarSentences, liveCallTextInput, setLiveCallTextInput, cameraActive, setCameraActive, cameraFacing, setCameraFacing, setCameraError, webSearchEnabled, subtitleClearTimerRef, stageMicMeterBarRef, stageMicDbRef, pipStreamRef, pipVideoTrackRef, audioCtxRef, activeBufferSourceRef, playbackTimelineRef, browserLoopTimerRef, speechLoopAllowedRef, speechSynthRef, activeSubtitleRef, audioModeRef, liveCallMutedRef, liveCallWsRef, liveCallInputCtxRef, liveCallMicStreamRef, liveCallRecordSourceRef, liveCallRecordGainRef, liveCallSilentSinkRef, liveCallMicSourceRef, liveCallMicSilentGainRef, liveCallProcessorRef, liveCallWorkletNodeRef, liveCallWorkletUrlRef, liveCallWorkletLoadedCtxRef, liveCallMicMeterBarRef, liveCallMicRmsLastUpdateRef, liveCallUserMicRmsRef, liveCallNextStartTimeRef, liveCallLastAudioEndTimeRef, liveCallActiveSourcesRef, liveCallChunksRef, liveCallPeakRmsRef, liveCallSentenceAccumRef, liveCallTurnJustEndedRef, elevenLiveBufferRef, elevenLiveQueueRef, elevenLiveBusyRef, elevenLiveAbortRef, elevenLiveFailedRef, elevenLiveGenRef, cameraActiveRef, cameraStreamRef, cameraVideoRef, cameraCaptureCanvasRef, isLiveRef, avatarExpressionRef, targetEmotionIntensityRef, lastEmotionUpdateTimeRef, liveCallToolEmotionTurnRef, autoExpressionRef, rigParamsRef, ensureAudioGraph, stopMicrophone, requestMicrophoneStream, startMicrophone } = appCtx;

  // Turn clock: assign transcript spans to scheduled Gemini audio chunks
  // and fuse phonemes before they play; sync fused timelines back into the
  // render loop's chunk list (same startTime key).
  const syncTurnClockTimelines = (nowSec: number) => {
    liveTurnClock.assign(nowSec, (tl, text) => applyPhonemesToAudioTimeline(tl, text));
    for (const tc of liveTurnClock.chunks) {
      const entry = liveCallChunksRef.current.find((c) => Math.abs(c.startTime - tc.start) < 0.001);
      if (entry && entry.timeline !== tc.timeline) entry.timeline = tc.timeline;
    }
  };
  const voicedSecOf = (timeline: { frames: Array<{ openness: number }>; fps: number }) =>
    Math.max(0.05, timeline.frames.filter((f) => f.openness >= 0.038).length / Math.max(1, timeline.fps));

  // Recording timer
  useEffect(() => {
    if (!isRecording) return;
    const id = window.setInterval(() => {
      setRecordingSec((s) => s + 1);
    }, 1000);
    return () => window.clearInterval(id);
  }, [isRecording]);

  const stopSpeechSynthesis = useCallback(() => {
    speechLoopAllowedRef.current = false;
    if (browserLoopTimerRef.current !== null) {
      window.clearTimeout(browserLoopTimerRef.current);
      browserLoopTimerRef.current = null;
    }
    speechSynthRef.current.active = false;
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
  }, []);

  const stopGeneratedAudioPlayback = useCallback(() => {
    stopSpeechSynthesis();
    if (subtitleClearTimerRef.current !== null) {
      window.clearTimeout(subtitleClearTimerRef.current);
      subtitleClearTimerRef.current = null;
    }
    if (activeBufferSourceRef.current) {
      try {
        activeBufferSourceRef.current.stop();
      } catch {
        // Ignore if already ended
      }
      activeBufferSourceRef.current = null;
    }
    playbackTimelineRef.current = null;
    setIsPlayingGeneratedAudio(false);
    if (audioModeRef.current !== 'livecall') {
      activeSubtitleRef.current = '';
      setActiveSubtitle('');
    }
  }, [stopSpeechSynthesis]);

  const captureCameraFrameBase64 = useCallback((): string | null => {
    const video = cameraVideoRef.current;
    if (!video || !cameraActiveRef.current || video.readyState < 2 || video.videoWidth <= 0) {
      return null;
    }
    const maxDim = 640;
    const scale = Math.min(1, maxDim / Math.max(video.videoWidth, video.videoHeight));
    const targetW = Math.max(2, Math.round(video.videoWidth * scale));
    const targetH = Math.max(2, Math.round(video.videoHeight * scale));
    let capCanvas = cameraCaptureCanvasRef.current;
    if (!capCanvas) {
      capCanvas = document.createElement('canvas');
      cameraCaptureCanvasRef.current = capCanvas;
    }
    if (capCanvas.width !== targetW) capCanvas.width = targetW;
    if (capCanvas.height !== targetH) capCanvas.height = targetH;
    const cctx = capCanvas.getContext('2d');
    if (!cctx) return null;
    cctx.drawImage(video, 0, 0, targetW, targetH);
    const dataUrl = capCanvas.toDataURL('image/jpeg', 0.72);
    const commaIdx = dataUrl.indexOf(',');
    return commaIdx >= 0 ? dataUrl.slice(commaIdx + 1) : null;
  }, []);

  const stopCameraStream = useCallback(() => {
    if (cameraStreamRef.current) {
      cameraStreamRef.current.getTracks().forEach((t) => t.stop());
      cameraStreamRef.current = null;
    }
    if (cameraVideoRef.current) {
      cameraVideoRef.current.srcObject = null;
    }
    cameraActiveRef.current = false;
    setCameraActive(false);
  }, []);

  const startCameraStream = useCallback(
    async (facingOverride?: 'user' | 'environment') => {
      setCameraError(null);
      const facing = facingOverride ?? cameraFacing;
      try {
        if (!navigator.mediaDevices?.getUserMedia) {
          throw new Error('Camera API is not supported in this browser.');
        }
        if (cameraStreamRef.current) {
          cameraStreamRef.current.getTracks().forEach((t) => t.stop());
          cameraStreamRef.current = null;
        }
        let stream: MediaStream;
        try {
          stream = await navigator.mediaDevices.getUserMedia({
            video: {
              facingMode: { ideal: facing },
              width: { ideal: 640 },
              height: { ideal: 480 },
            },
            audio: false,
          });
        } catch {
          stream = await navigator.mediaDevices.getUserMedia({
            video: true,
            audio: false,
          });
        }
        cameraStreamRef.current = stream;
        cameraActiveRef.current = true;
        setCameraFacing(facing);
        setCameraActive(true);
        if (cameraVideoRef.current) {
          cameraVideoRef.current.srcObject = stream;
          void cameraVideoRef.current.play().catch(() => {});
        }
        return true;
      } catch (err: unknown) {
        const msg =
          err instanceof Error
            ? err.message
            : 'Camera access denied or no camera detected.';
        setCameraError(msg);
        stopCameraStream();
        return false;
      }
    },
    [cameraFacing, stopCameraStream]
  );

  const toggleCameraStream = useCallback(async () => {
    if (cameraActiveRef.current) {
      stopCameraStream();
      return false;
    }
    return startCameraStream();
  }, [startCameraStream, stopCameraStream]);

  const flipCameraFacing = useCallback(async () => {
    const nextFacing = cameraFacing === 'user' ? 'environment' : 'user';
    setCameraFacing(nextFacing);
    if (cameraActiveRef.current) {
      await startCameraStream(nextFacing);
    }
  }, [cameraFacing, startCameraStream]);

  const stopLiveAudioCall = useCallback(() => {
    if (liveCallWsRef.current) {
      try {
        liveCallWsRef.current.onopen = null;
        liveCallWsRef.current.onmessage = null;
        liveCallWsRef.current.onerror = null;
        liveCallWsRef.current.onclose = null;
        liveCallWsRef.current.close();
      } catch {
        // Ignore close errors
      }
      liveCallWsRef.current = null;
    }

    for (const src of liveCallActiveSourcesRef.current) {
      try {
        src.stop();
      } catch {
        // Ignore already stopped
      }
    }
    liveCallActiveSourcesRef.current.clear();
    liveCallChunksRef.current = [];
    liveCallNextStartTimeRef.current = 0;
    liveCallPeakRmsRef.current = 0.06;
    liveCallUserMicRmsRef.current = -1;
    elevenLiveBufferRef.current = '';
    elevenLiveQueueRef.current = [];
    elevenLiveGenRef.current++;
    elevenLiveAbortRef.current?.abort();
    elevenLiveAbortRef.current = null;

    if (liveCallWorkletNodeRef.current) {
      try {
        liveCallWorkletNodeRef.current.port.onmessage = null;
        liveCallWorkletNodeRef.current.disconnect();
      } catch {
        // Ignore
      }
      liveCallWorkletNodeRef.current = null;
    }

    if (liveCallProcessorRef.current) {
      try {
        liveCallProcessorRef.current.onaudioprocess = null;
        liveCallProcessorRef.current.disconnect();
      } catch {
        // Ignore
      }
      liveCallProcessorRef.current = null;
    }

    if (liveCallMicSourceRef.current) {
      try {
        liveCallMicSourceRef.current.disconnect();
      } catch {
        // Ignore
      }
      liveCallMicSourceRef.current = null;
    }

    if (liveCallMicSilentGainRef.current) {
      try {
        liveCallMicSilentGainRef.current.disconnect();
      } catch {
        // Ignore
      }
      liveCallMicSilentGainRef.current = null;
    }

    if (liveCallMicMeterBarRef.current) {
      liveCallMicMeterBarRef.current.style.width = '0%';
    }
    if (stageMicMeterBarRef.current) {
      stageMicMeterBarRef.current.style.width = '0%';
    }
    if (stageMicDbRef.current) {
      stageMicDbRef.current.textContent = '-- dB';
    }

    if (liveCallInputCtxRef.current) {
      if (liveCallInputCtxRef.current !== audioCtxRef.current) {
        liveCallInputCtxRef.current.close().catch(() => {});
      }
      liveCallInputCtxRef.current = null;
    }

    if (liveCallRecordSourceRef.current) {
      try {
        liveCallRecordSourceRef.current.disconnect();
      } catch {
        // Ignore
      }
      liveCallRecordSourceRef.current = null;
    }
    if (liveCallRecordGainRef.current) {
      try {
        liveCallRecordGainRef.current.disconnect();
      } catch {
        // Ignore
      }
      liveCallRecordGainRef.current = null;
    }
    if (liveCallSilentSinkRef.current) {
      try {
        liveCallSilentSinkRef.current.disconnect();
      } catch {
        // Ignore
      }
      liveCallSilentSinkRef.current = null;
    }

    if (liveCallMicStreamRef.current) {
      liveCallMicStreamRef.current.getTracks().forEach((t) => t.stop());
      liveCallMicStreamRef.current = null;
    }

    liveCallSentenceAccumRef.current = '';
    liveCallTurnJustEndedRef.current = false;
    liveCallLastAudioEndTimeRef.current = 0;
    setLiveCallSearchingQuery(null);
    setLiveCallStatus('idle');
    setLiveCallMuted(false);
    setIsNetworkDegraded(false);
    isNetworkDegradedRef.current = false;
  }, []);

  // --- ElevenLabs live re-voicing -------------------------------------------
  // Gemini Live cannot be re-voiced natively, so when ElevenLabs is selected
  // its native audio chunks are muted and the reply transcript is buffered
  // sentence-by-sentence, synthesized by ElevenLabs, and scheduled into the
  // same liveCallChunks lip-sync timeline as native audio.
  const cancelElevenLiveQueue = useCallback(() => {
    elevenLiveBufferRef.current = '';
    elevenLiveQueueRef.current = [];
    elevenLiveGenRef.current++;
    elevenLiveAbortRef.current?.abort();
    elevenLiveAbortRef.current = null;
  }, []);

  const processElevenLiveQueue = useCallback(async () => {
    if (elevenLiveBusyRef.current) return;
    elevenLiveBusyRef.current = true;
    try {
      while (elevenLiveQueueRef.current.length > 0) {
        const rawSentence = elevenLiveQueueRef.current.shift() as string;
        // Inline [表情:强度] markers: strip from synthesis/subtitle text,
        // schedule as timed cues against this sentence's audio below.
        const { clean: sentence, cues: inlineCues } = parseInlineEmotionMarkers(rawSentence);
        const generation = elevenLiveGenRef.current;
        const controller = new AbortController();
        elevenLiveAbortRef.current = controller;
        try {
          const data = await synthesizeElevenLabs(
            elevenLabsSettingsRef.current,
            sentence,
            controller.signal
          );
          const binary = atob(data.audioBase64);
          const bytes = new Uint8Array(binary.length);
          for (let i = 0; i < binary.length; i++) {
            bytes[i] = binary.charCodeAt(i);
          }
          const { ctx, timbreInput } = await ensureAudioGraph();
          if (ctx.state === 'suspended') {
            await ctx.resume();
          }
          const audioBuffer = await ctx.decodeAudioData(bytes.buffer.slice(0));
          if (generation !== elevenLiveGenRef.current) {
            // Barged in / hung up while synthesizing or decoding: the
            // abort cannot cancel decodeAudioData, so drop the audio
            // instead of scheduling a ghost voice. Newer queued
            // sentences (next turn) are handled by the loop continuing.
            continue;
          }
          let timeline = buildAudioTimeline(audioBuffer, 120);
          timeline = applyPhonemesToAudioTimeline(timeline, sentence);
          const startTime = Math.max(
            ctx.currentTime,
            liveCallNextStartTimeRef.current
          );
          const endTime = startTime + audioBuffer.duration;
          liveCallNextStartTimeRef.current = endTime;
          liveCallLastAudioEndTimeRef.current = endTime;
          const source = ctx.createBufferSource();
          source.buffer = audioBuffer;
          source.connect(timbreInput);
          liveCallActiveSourcesRef.current.add(source);
          liveCallChunksRef.current.push({ startTime, endTime, timeline });
          const totalUnits = Math.max(1, countUnits(sentence));
          for (const ic of inlineCues) {
            liveTurnClock.cues.push({
              atUnit: ic.atUnit, expr: ic.expr, intensity: ic.intensity, fired: false,
              atTime: startTime + (ic.atUnit / totalUnits) * audioBuffer.duration,
            });
          }
          source.onended = () => {
            liveCallActiveSourcesRef.current.delete(source);
          };
          source.start(startTime);
        } catch (err) {
          if (err instanceof DOMException && err.name === 'AbortError') {
            // Sentences from the next turn may already be queued behind
            // this aborted one; keep draining instead of returning and
            // leaving them stuck (Gemini native audio is muted, so a
            // stuck queue means a silent reply).
            continue;
          }
          // Fall back to Gemini native voice for the rest of the call.
          elevenLiveFailedRef.current = true;
          elevenLiveQueueRef.current = [];
          elevenLiveBufferRef.current = '';
          setLiveCallError(
            `${
              err instanceof Error ? err.message : 'ElevenLabs 合成失败。'
            } 本次通话已切回 Gemini 原生语音。`
          );
          return;
        } finally {
          if (elevenLiveAbortRef.current === controller) {
            elevenLiveAbortRef.current = null;
          }
        }
      }
    } finally {
      elevenLiveBusyRef.current = false;
    }
  }, [ensureAudioGraph]);

  const queueElevenLiveText = useCallback(
    (fragment: string, flush: boolean) => {
      elevenLiveBufferRef.current +=
        (elevenLiveBufferRef.current ? ' ' : '') + fragment;
      const buffer = elevenLiveBufferRef.current.trim();
      const endsSentence = /[。！？.!?…]["'”’）)]?$/.test(buffer);
      if (buffer && (flush || (endsSentence && buffer.length >= 4))) {
        elevenLiveQueueRef.current.push(buffer);
        elevenLiveBufferRef.current = '';
        void processElevenLiveQueue();
      }
    },
    [processElevenLiveQueue]
  );

  const startLiveAudioCall = async () => {
    // Warm the CMUdict lazy asset so English phoneme fusion is ready
    // before the first reply chunk is assigned (upstream 62cbb85 init).
    void ensureCmudictLoaded();
    stopMicrophone();
    stopGeneratedAudioPlayback();
    stopLiveAudioCall();

    setLiveCallError(null);
    setLiveCallSearchingQuery(null);
    setLiveCallSources([]);
    setAvatarSentences([]);
    activeSubtitleRef.current = '';
    setActiveSubtitle('');
    setLiveCallStatus('connecting');
    elevenLiveFailedRef.current = false;
    cancelElevenLiveQueue();

    try {
      const { ctx, timbreInput, recordDest } = await ensureAudioGraph();
      isLiveRef.current = true;
      setIsLive(true);

      const stream = await requestMicrophoneStream();
      liveCallMicStreamRef.current = stream;

      if (ctx.state === 'suspended') {
        await ctx.resume();
      }

      // Single AudioContext architecture: anchor mic capture to primary PiP-kept AudioContext
      // so mobile OS does not suspend mic capture when backgrounded or in Picture-in-Picture.
      const callRecordSource = ctx.createMediaStreamSource(stream);
      const callRecordGain = ctx.createGain();
      callRecordGain.gain.value = liveCallMutedRef.current ? 0 : 1;
      callRecordSource.connect(callRecordGain);
      callRecordGain.connect(recordDest);
      const callSilentSink = ctx.createGain();
      callSilentSink.gain.value = 0;
      callRecordSource.connect(callSilentSink);
      callSilentSink.connect(ctx.destination);
      liveCallRecordSourceRef.current = callRecordSource;
      liveCallRecordGainRef.current = callRecordGain;
      liveCallSilentSinkRef.current = callSilentSink;
      liveCallInputCtxRef.current = ctx;

      const handleCapturedSamples = (channelData: Float32Array, sampleRate: number) => {
        if (ctx.state === 'suspended') {
          void ctx.resume().catch(() => {});
        }
        const nowMs = performance.now();
        let capturedRms = 0;
        if (!liveCallMutedRef.current) {
          let sumSq = 0;
          for (let i = 0; i < channelData.length; i += 4) {
            const s = channelData[i];
            sumSq += s * s;
          }
          capturedRms = Math.sqrt(sumSq / Math.max(1, Math.ceil(channelData.length / 4)));
          liveCallUserMicRmsRef.current = capturedRms;
        } else {
          liveCallUserMicRmsRef.current = 0;
        }
        if (nowMs - liveCallMicRmsLastUpdateRef.current >= 45) {
          liveCallMicRmsLastUpdateRef.current = nowMs;
          if (liveCallMutedRef.current) {
            if (liveCallMicMeterBarRef.current) liveCallMicMeterBarRef.current.style.width = '0%';
            if (stageMicMeterBarRef.current) stageMicMeterBarRef.current.style.width = '0%';
            if (stageMicDbRef.current) stageMicDbRef.current.textContent = 'Muted';
          } else {
            const rms = capturedRms;
            const pct = rms > 0.001 ? Math.min(100, Math.round(Math.pow(rms * 14, 0.7) * 100)) : 0;
            const rDb = rms > 0.0008 ? Math.max(-60, Math.round(20 * Math.log10(rms))) : -60;
            if (liveCallMicMeterBarRef.current) liveCallMicMeterBarRef.current.style.width = `${pct}%`;
            if (stageMicMeterBarRef.current) stageMicMeterBarRef.current.style.width = `${pct}%`;
            if (stageMicDbRef.current) stageMicDbRef.current.textContent = `${rDb} dB`;
          }
        }
        if (
          liveCallMutedRef.current ||
          !liveCallWsRef.current ||
          liveCallWsRef.current.readyState !== WebSocket.OPEN
        ) {
          return;
        }
        const resampled =
          sampleRate !== 16000
            ? downsampleFloat32To16kHz(channelData, sampleRate)
            : channelData;
        const audio = float32ToPcm16Base64(resampled);
        liveCallWsRef.current.send(JSON.stringify({ audio }));
      };

      let workletAttached = false;
      if (typeof AudioWorkletNode !== 'undefined' && ctx.audioWorklet) {
        try {
          if (liveCallWorkletLoadedCtxRef.current !== ctx) {
            const workletCode = `
              class VoxFrameLiveCallCapture extends AudioWorkletProcessor {
                constructor() {
                  super();
                  this._buf = new Float32Array(1536);
                  this._pos = 0;
                }
                process(inputs) {
                  const input = inputs[0];
                  if (input && input[0]) {
                    const ch = input[0];
                    for (let i = 0; i < ch.length; i++) {
                      this._buf[this._pos++] = ch[i];
                      if (this._pos >= this._buf.length) {
                        const out = this._buf.slice(0);
                        this.port.postMessage(out, [out.buffer]);
                        this._pos = 0;
                      }
                    }
                  }
                  return true;
                }
              }
              registerProcessor('voxframe-livecall-capture', VoxFrameLiveCallCapture);
            `;
            if (liveCallWorkletUrlRef.current) {
              URL.revokeObjectURL(liveCallWorkletUrlRef.current);
            }
            const blobUrl = URL.createObjectURL(
              new Blob([workletCode], { type: 'application/javascript' })
            );
            liveCallWorkletUrlRef.current = blobUrl;
            await ctx.audioWorklet.addModule(blobUrl);
            liveCallWorkletLoadedCtxRef.current = ctx;
          }
          const workletNode = new AudioWorkletNode(ctx, 'voxframe-livecall-capture', {
            numberOfInputs: 1,
            numberOfOutputs: 1,
            channelCount: 1,
          });
          workletNode.port.onmessage = (ev: MessageEvent<Float32Array>) => {
            if (ev.data && ev.data.length > 0) {
              handleCapturedSamples(ev.data, ctx.sampleRate);
            }
          };
          callRecordSource.connect(workletNode);
          workletNode.connect(callSilentSink);
          liveCallWorkletNodeRef.current = workletNode;
          workletAttached = true;
        } catch {
          workletAttached = false;
        }
      }

      if (!workletAttached) {
        const processor = ctx.createScriptProcessor(2048, 1, 1);
        callRecordSource.connect(processor);
        processor.connect(callSilentSink);
        processor.onaudioprocess = (ev) => {
          handleCapturedSamples(ev.inputBuffer.getChannelData(0), ctx.sampleRate);
        };
        liveCallProcessorRef.current = processor;
      }

      const wsProto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const params = new URLSearchParams({
        voiceName: ttsVoice,
        persona: analysis.speciesOrLabel || 'Portrait Avatar',
        style: ttsStyle,
        lang: defaultLanguage,
        webSearch: webSearchEnabled ? '1' : '0',
      });
      const ws = new WebSocket(`${wsProto}//${window.location.host}/api/live-call?${params.toString()}`);
      liveCallWsRef.current = ws;

      ws.onopen = () => {
        setLiveCallStatus('connecting');
        const pingInterval = window.setInterval(() => {
          if (!liveCallWsRef.current || liveCallWsRef.current.readyState !== WebSocket.OPEN) {
            window.clearInterval(pingInterval);
            return;
          }
          const t0 = performance.now();
          try {
            liveCallWsRef.current.send(JSON.stringify({ type: 'ping', t: t0 }));
          } catch {
            window.clearInterval(pingInterval);
          }
        }, 3000);
      };

      ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(event.data) as {
            type?: string;
            data?: string;
            text?: string;
            query?: string;
            sources?: SearchSource[];
            expression?: AvatarExpression;
            intensity?: number;
            marker?: unknown;
            phonemeAnchors?: unknown;
            fromTool?: boolean;
            error?: string;
            quotaExceeded?: boolean;
            t?: number;
          };

          if (msg.type === 'pong' && typeof msg.t === 'number') {
            const rtt = Math.round(performance.now() - msg.t);
            const clampedRtt = Math.max(10, Math.min(2500, rtt));
            setNetworkPingMs(clampedRtt);
            networkPingMsRef.current = clampedRtt;
            const degraded = clampedRtt > 480;
            setIsNetworkDegraded(degraded);
            isNetworkDegradedRef.current = degraded;
            return;
          }

          if (msg.type === 'ready') {
            setLiveCallStatus('connected');
            liveCallToolEmotionTurnRef.current = false;
            if (autoExpressionRef.current) {
              rigParamsRef.current.releaseExpression(performance.now());
              avatarExpressionRef.current = 'neutral';
              rigParamsRef.current.lastMirroredExpression = 'neutral';
              setAvatarExpression('neutral');
              targetEmotionIntensityRef.current = 0.6;
              setAvatarEmotionIntensity(0.6);
            }
            return;
          }

          if (msg.type === 'searching') {
            setLiveCallSearchingQuery(msg.query ? msg.query : null);
            return;
          }

          if (msg.type === 'sources') {
            setLiveCallSearchingQuery(null);
            if (Array.isArray(msg.sources) && msg.sources.length > 0) {
              setLiveCallSources(msg.sources);
            }
            return;
          }

          if ((msg.type === 'expression' || msg.type === 'emotion') && msg.expression) {
            if (autoExpressionRef.current) {
              const baseExpr = msg.expression as AvatarExpression;
              const rawInt =
                typeof msg.intensity === 'number' && Number.isFinite(msg.intensity)
                  ? Math.max(0, Math.min(1, msg.intensity))
                  : 0.6;
              if (msg.fromTool !== false) {
                liveCallToolEmotionTurnRef.current = true;
              }
              // Word-level sync: record the cue at the current received-unit
              // position; if its audio moment is still ahead, the render
              // loop fires it 150 ms before that word. Already-played or
              // no-audio-yet cues apply immediately below.
              const cue = liveTurnClock.addCue(baseExpr, rawInt, { marker: msg.marker });
              const audioNow = audioCtxRef.current?.currentTime ?? 0;
              if (cue.atTime !== undefined && cue.atTime > audioNow + 0.05) {
                return;
              }
              cue.fired = true;
              // AI tool emotion = explicit intent; schedule/acoustic/silence
              // cannot stomp it during its hold window.
              rigParamsRef.current.setExpressionIntent({
                id: baseExpr,
                source: 'explicit',
                nowMs: performance.now(),
                intensity: rawInt,
              });
              // Structured VAD marker refines the discrete label in the
              // continuous emotion engine (confidence-weighted fusion).
              const marker = parseEmotionMarker(msg.marker);
              if (marker) rigParamsRef.current.submitEmotionMarker(marker, performance.now());
              // LLM semantic head-gesture marker (head-motion plan §3):
              // peak aligned to the stressed word; keyword fallback in
              // the engine covers replies without a marker.
              const hg = (msg.marker as { headGesture?: unknown; gestureDelayMs?: unknown } | undefined);
              if (hg && typeof hg.headGesture === 'string'
                && ['affirm', 'negate', 'uncertain', 'enumerate', 'emphasis'].includes(hg.headGesture)) {
                const delay = typeof hg.gestureDelayMs === 'number' && Number.isFinite(hg.gestureDelayMs)
                  ? Math.max(0, Math.min(3000, hg.gestureDelayMs)) : 150;
                rigParamsRef.current.scheduleHeadGesture(
                  hg.headGesture as 'affirm' | 'negate' | 'uncertain' | 'enumerate' | 'emphasis',
                  performance.now() + delay, rawInt);
              }
              const exprChanged = avatarExpressionRef.current !== baseExpr;
              avatarExpressionRef.current = baseExpr;
              rigParamsRef.current.lastMirroredExpression = baseExpr;
              if (exprChanged) setAvatarExpression(baseExpr);
              targetEmotionIntensityRef.current = rawInt;
              setAvatarEmotionIntensity(rawInt);
              lastEmotionUpdateTimeRef.current = performance.now();
            }
            return;
          }

          if (msg.type === 'phonemeAnchors' && msg.phonemeAnchors) {
            // AI customized per-phoneme fine anchors: validate, persist,
            // sync runtime, log JSON for the phoneme panel to display.
            applyAiPhonemeAnchorsClient(msg.phonemeAnchors, 'live-tool');
            return;
          }

          if (msg.type === 'error') {
            setLiveCallError(msg.error || 'Live audio call error.');
            stopLiveAudioCall();
            return;
          }

          if (msg.type === 'interrupted') {
            for (const src of liveCallActiveSourcesRef.current) {
              try {
                src.stop();
              } catch {
                // Ignore
              }
            }
            liveCallActiveSourcesRef.current.clear();
            liveCallChunksRef.current = [];
            liveCallNextStartTimeRef.current = 0;
            liveCallPeakRmsRef.current = 0.06;
            cancelElevenLiveQueue();
            liveTurnClock.interrupt();
            if (autoExpressionRef.current) {
              rigParamsRef.current.setExpressionIntent({
                id: 'neutral', source: 'explicit', nowMs: performance.now(), intensity: 0.55,
              });
              avatarExpressionRef.current = 'neutral';
              setAvatarExpression('neutral');
            }
            liveCallTurnJustEndedRef.current = true;
            liveCallToolEmotionTurnRef.current = false;
            setLiveCallSearchingQuery(null);
            return;
          }

          if (msg.type === 'turnComplete') {
            if (useElevenLabsVoice() && !elevenLiveFailedRef.current) {
              queueElevenLiveText('', true);
            }
            liveCallTurnJustEndedRef.current = true;
            liveCallToolEmotionTurnRef.current = false;
            liveCallPeakRmsRef.current = 0.06;
            setLiveCallSearchingQuery(null);
            // Wait for queued audio to drain before closing the turn clock
            // (transcript/audio may arrive after turnComplete; turn id in
            // the clock discards stale data on the next beginTurn).
            const drainMs = Math.max(0, (liveCallLastAudioEndTimeRef.current - (audioCtxRef.current?.currentTime ?? 0)) * 1000);
            const closingTurn = liveTurnClock.id;
            window.setTimeout(() => {
              if (liveTurnClock.id === closingTurn) liveTurnClock.complete();
            }, drainMs + 50);
            return;
          }

          if (msg.type === 'sentence' && msg.text) {
            setLiveCallSearchingQuery(null);
            if (liveCallTurnJustEndedRef.current) {
              liveCallSentenceAccumRef.current = '';
              liveCallTurnJustEndedRef.current = false;
            }
            const isStartOfTurn = liveCallSentenceAccumRef.current.length === 0;
            if (isStartOfTurn && liveCallTurnJustEndedRef.current === false && liveTurnClock.receivedUnits > 0 && liveTurnClock.chunks.length === 0) {
              // stale clock from a drained turn
              liveTurnClock.beginTurn();
            }
            const cleanText = parseInlineEmotionMarkers(msg.text).clean;
            liveTurnClock.addText(cleanText);
            syncTurnClockTimelines(audioCtxRef.current?.currentTime ?? 0);
            liveCallSentenceAccumRef.current += cleanText;
            const nextText = liveCallSentenceAccumRef.current.trim();
            if (nextText) {
              if (autoExpressionRef.current && !liveCallToolEmotionTurnRef.current) {
                const fastExpr = classifyTextExpression(
                  nextText,
                  avatarExpressionRef.current
                );
                if (fastExpr !== rigParamsRef.current.expressionState.id) {
                  // Text classification yields to a held AI-tool emotion
                  // (liveCallToolEmotionTurnRef gate above) and to manual.
                  if (!rigParamsRef.current.setExpressionIntent({
                    id: fastExpr,
                    source: 'text-classify',
                    nowMs: performance.now(),
                  })) {
                    // held by higher-priority intent; keep current expression
                  } else {
                    const fastChanged = avatarExpressionRef.current !== fastExpr;
                    avatarExpressionRef.current = fastExpr;
                    rigParamsRef.current.lastMirroredExpression = fastExpr;
                    if (fastChanged) setAvatarExpression(fastExpr);
                    targetEmotionIntensityRef.current = fastExpr === 'neutral' ? 0.55 : 0.6;
                    setAvatarEmotionIntensity(targetEmotionIntensityRef.current);
                    lastEmotionUpdateTimeRef.current = performance.now();
                  }
                }
              }
              const formattedWindow = formatLiveSubtitleWindow(nextText);
              if (activeSubtitleRef.current !== formattedWindow) {
                activeSubtitleRef.current = formattedWindow;
                setActiveSubtitle(formattedWindow);
              }
              setAvatarSentences((prev) => {
                if (!isStartOfTurn && prev.length > 0 && prev[prev.length - 1] === nextText) {
                  return prev;
                }
                if (prev.length === 0 || isStartOfTurn) {
                  return [...prev.slice(-11), nextText];
                }
                const updated = [...prev];
                updated[updated.length - 1] = nextText;
                return updated;
              });
            }
            if (useElevenLabsVoice() && !elevenLiveFailedRef.current) {
              queueElevenLiveText(msg.text, false);
            }
            return;
          }

          if (msg.type === 'audio' && msg.data) {
            if (useElevenLabsVoice() && !elevenLiveFailedRef.current) {
              return; // ElevenLabs re-voices the reply; mute Gemini native audio.
            }
            if (ctx.state === 'suspended') {
              void ctx.resume();
            }
            const floatSamples = pcm16Base64ToFloat32(msg.data);
            if (floatSamples.length === 0) return;

            const audioBuffer = ctx.createBuffer(1, floatSamples.length, 24000);
            audioBuffer.getChannelData(0).set(floatSamples);

            let chunkPeakSq = 0;
            for (let si = 0; si < floatSamples.length; si += 4) {
              const s = floatSamples[si];
              const s2 = s * s;
              if (s2 > chunkPeakSq) chunkPeakSq = s2;
            }
            const chunkRmsEst = Math.sqrt(chunkPeakSq) * 0.65;
            if (chunkRmsEst > liveCallPeakRmsRef.current) {
              liveCallPeakRmsRef.current = liveCallPeakRmsRef.current * 0.45 + chunkRmsEst * 0.55;
            } else {
              liveCallPeakRmsRef.current = Math.max(0.045, liveCallPeakRmsRef.current * 0.96);
            }

            const timeline = buildAudioTimeline(audioBuffer, 120, {
              peakVocalRms: liveCallPeakRmsRef.current,
              noiseFloorRms: Math.max(0.004, liveCallPeakRmsRef.current * 0.032),
            });
            // 250 ms start cushion on the first chunk of a burst so the
            // transcript/tool messages can assign phonemes + emotion cues
            // before playback; back-to-back chunks keep their schedule.
            const startCushion = liveCallNextStartTimeRef.current <= ctx.currentTime
              ? LIVE_START_CUSHION_SEC : 0;
            const startTime = Math.max(
              ctx.currentTime + startCushion,
              liveCallNextStartTimeRef.current
            );
            const endTime = startTime + audioBuffer.duration;
            liveCallNextStartTimeRef.current = endTime;
            liveCallLastAudioEndTimeRef.current = endTime;

            const source = ctx.createBufferSource();
            source.buffer = audioBuffer;
            source.connect(timbreInput);

            liveCallActiveSourcesRef.current.add(source);
            liveCallChunksRef.current.push({ startTime, endTime, timeline });
            liveTurnClock.addChunk(startTime, endTime, voicedSecOf(timeline), timeline);
            syncTurnClockTimelines(ctx.currentTime);

            source.onended = () => {
              liveCallActiveSourcesRef.current.delete(source);
            };
            source.start(startTime);
          }
        } catch {
          // Ignore malformed message
        }
      };

      ws.onerror = () => {
        setLiveCallError('Could not maintain live audio call connection.');
      };

      ws.onclose = () => {
        if (liveCallWsRef.current === ws) {
          stopLiveAudioCall();
        }
      };
    } catch (err: unknown) {
      setLiveCallError(
        err instanceof Error
          ? err.message
          : 'Microphone access or audio call initialization failed.'
      );
      stopLiveAudioCall();
    }
  };

  // Bind camera stream to mounted <video> preview whenever camera turns on or mode switches
  useEffect(() => {
    cameraActiveRef.current = cameraActive;
    if (cameraActive && cameraVideoRef.current && cameraStreamRef.current) {
      if (cameraVideoRef.current.srcObject !== cameraStreamRef.current) {
        cameraVideoRef.current.srcObject = cameraStreamRef.current;
      }
      void cameraVideoRef.current.play().catch(() => {});
    }
  }, [cameraActive, audioMode]);

  // Stream live camera frames at 1 FPS during an active Live Call so avatar sees the world
  useEffect(() => {
    if (liveCallStatus !== 'connected' || !cameraActive) return;

    const sendCurrentFrame = () => {
      const ws = liveCallWsRef.current;
      if (!ws || ws.readyState !== WebSocket.OPEN) return;
      const base64 = captureCameraFrameBase64();
      if (!base64) return;
      ws.send(
        JSON.stringify({
          type: 'video',
          data: base64,
          mimeType: 'image/jpeg',
        })
      );
    };

    const initialTimer = window.setTimeout(sendCurrentFrame, 250);
    const intervalId = window.setInterval(sendCurrentFrame, 1000);
    return () => {
      window.clearTimeout(initialTimer);
      window.clearInterval(intervalId);
    };
  }, [liveCallStatus, cameraActive, captureCameraFrameBase64]);

  useEffect(() => {
    return () => {
      stopSpeechSynthesis();
      stopMicrophone();
      stopLiveAudioCall();
      stopCameraStream();
      if (pipStreamRef.current) {
        pipStreamRef.current.getTracks().forEach((t) => t.stop());
        pipStreamRef.current = null;
      }
      pipVideoTrackRef.current = null;
    };
  }, [stopSpeechSynthesis, stopMicrophone, stopLiveAudioCall, stopCameraStream]);

  const handleToggleLiveVideo = async () => {
    if (isLive) {
      if (isRecording) {
        appCtx.stopRecording();
      }
      stopMicrophone();
      stopGeneratedAudioPlayback();
      stopLiveAudioCall();
      setIsLive(false);
      return;
    }

    await ensureAudioGraph();
    isLiveRef.current = true;
    setIsLive(true);
    if (audioModeRef.current === 'microphone') {
      await startMicrophone();
    }
  };

  const handleModeChange = async (mode: AudioInputMode) => {
    setAudioMode(mode);
    setMicError(null);
    if (mode !== 'livecall') {
      stopLiveAudioCall();
    }
    if (mode !== 'microphone') {
      stopMicrophone();
    } else {
      stopGeneratedAudioPlayback();
      setActiveSubtitle('');
      if (isLive) {
        await startMicrophone();
      }
    }
    if (mode === 'audiofile') {
      setActiveSubtitle('');
    }
  };

  const handleSendLiveCallText = () => {
    const clean = liveCallTextInput.trim().slice(0, 600);
    if (
      !clean ||
      liveCallStatus !== 'connected' ||
      !liveCallWsRef.current ||
      liveCallWsRef.current.readyState !== WebSocket.OPEN
    ) {
      return;
    }
    liveCallWsRef.current.send(JSON.stringify({ type: 'text', text: clean }));
    setLiveCallTextInput('');
  };
  return { stopSpeechSynthesis, stopGeneratedAudioPlayback, captureCameraFrameBase64, stopCameraStream, startCameraStream, toggleCameraStream, flipCameraFacing, stopLiveAudioCall, cancelElevenLiveQueue, processElevenLiveQueue, queueElevenLiveText, startLiveAudioCall, handleToggleLiveVideo, handleModeChange, handleSendLiveCallText };
}

export type AfterLiveCallLogic = AfterStageRenderLoop & ReturnType<typeof useLiveCallLogic>;
