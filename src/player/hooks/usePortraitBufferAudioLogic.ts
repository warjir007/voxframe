// usePortraitBufferAudioLogic: portrait buffer preparation, audio graph and microphone
// Split from App.tsx (behaviour-preserving modularization). Statements moved
// verbatim in original relative order; former App locals arrive via the typed
// AppContext (ctx). Forward references to later logic modules read ctx.* at
// call time, matching the original closure over later declarations.

import { CANVAS_SIZE } from '../../core/options';
import { cloneLandmarks } from '../../core/anchorStorage';
import { applyImageCorsPolicy } from '../../core/helpers/portraitImage';
import { AVATAR_PRESETS } from '../../core/presets';
import { type FaceLandmarks } from '../../core/types';
import { createVoiceTimbreChain } from '../../core/voiceTimbre';
import { buildBodySegRigCache } from '../api/bodyRigEngine';
import { type PreparedPortrait, sampleCleanEyelidColors, sampleLuminanceAt, renderLipSyncFrame, preparePortraitBuffer } from '../api/lipSyncRenderer';
import { useCallback, useEffect, useState } from 'react';
import type { AfterRefSyncLogic } from '../../app/logic/useRefSyncLogic';

export function usePortraitBufferAudioLogic(appCtx: AfterRefSyncLogic) {
  const { canvasRenderSeqRef, portraitSrc, setPortraitSrc, setSelectedPresetId, setAnalysis, setLandmarks, landmarks, editingAnchors, anchorEditTarget, anchorEditTargetRef, showBodyMuscleOverlay, showBodyMuscleOverlayRef, selectedBodyAnchorId, hoveredBodyAnchorId, activeBodyJointIdRef, faceRigWireRef, placingEyeStep, previewEyeInEditor, previewMaxClosure, previewSpeakingDeform, previewSpeakingDeformRef, showAnchorMeshOverlay, showAnchorMeshOverlayRef, setPortraitGeometry, setMicActive, setMicError, avatarScale, avatarOffsetY, backdropMode, isolateSubjectCutout, customBgVersion, customStageBgUrl, customBgImgRef, stageMicMeterBarRef, stageMicDbRef, liveUiCacheRef, bodyRig, buildStandbyHeadTurnDebug, showBodySkeleton, evaluatedAnimationRef, isDraggingAnchorOverlayRef, standbyDrawRafRef, deferredBodySegTimerRef, wheelCommitTimerRef, canvasRef, pipVideoTrackRef, pipMirrorCtxRef, isPipActiveRef, bufferRef, loadedPortraitSrcRef, portraitLoadTokenRef, audioCtxRef, analyserRef, micAnalysisInputRef, recordDestRef, pipKeepaliveDestRef, micRecordGainRef, recordKeepaliveRef, timbreChainRef, voiceTimbreRef, micStreamRef, micSourceRef, micActiveRef, micNoiseFloorRef, micVoicedHoldUntilRef, micVocalGateRef, liveCallStatusRef, isLiveRef, editingAnchorsRef, freezeAnchorSwayRef, placingEyeStepRef, previewEyeInEditorRef, previewMaxClosureRef, previewBlinkHoldRef, landmarksRef, mouthStyleRef, teethBalanceRef, teethGapRef, mouthResponseRef, mouthDampingRef, vfxModeRef, bodyRigRef, bodySegCacheRef, showBodySkeletonRef, externalDriveFrameRef, avatarExpressionRef, avatarEmotionIntensityRef, eyebrowRaiseRef, browLidCouplingRef, dentalConfigRef, mouthExpressiveConfigRef, oralDebugActiveRef, oralDebugAutoCycleRef, oralDebugParamsRef, avatarScaleRef, avatarOffsetYRef, backdropModeRef, isolateSubjectCutoutRef, cachedCanvasCtxRef, liveOcularSmootherRef } = appCtx;
  const [portraitLoadStatus, setPortraitLoadStatus] = useState<'loading' | 'ready' | 'error'>(() =>
    bufferRef.current ? 'ready' : 'loading'
  );

  // Load portrait into offscreen square buffer when portraitSrc changes, and resample eyelid/skin colors when anchors move
  const refreshPortraitBuffer = useCallback(
    (src: string, anchorLandmarks: FaceLandmarks) => {
      const updateSamplesAndDrawStandby = (
        prepared: PreparedPortrait,
        lm: FaceLandmarks,
        skipSlowColorResample = false
      ) => {
        if (!skipSlowColorResample) {
          const sampledLids = sampleCleanEyelidColors(prepared.buffer, lm, prepared.pixels);
          prepared.eyelidColorLeft = sampledLids.left;
          prepared.eyelidColorRight = sampledLids.right;
          prepared.skinLuminance = sampleLuminanceAt(
            prepared.buffer,
            (lm.mouthLeft.x + lm.mouthRight.x) * 0.5,
            Math.max(10, lm.upperLip.y - 32),
            prepared.pixels
          );
        }

        const canvas = canvasRef.current;
        const ctx =
          cachedCanvasCtxRef.current && cachedCanvasCtxRef.current.canvas === canvas
            ? cachedCanvasCtxRef.current.ctx
            : canvas?.getContext('2d') ?? null;
        if (canvas && ctx && cachedCanvasCtxRef.current?.canvas !== canvas) {
          cachedCanvasCtxRef.current = { canvas, ctx };
        }
        if (canvas && ctx && !isLiveRef.current) {
          const useOralPreview =
            oralDebugActiveRef.current &&
            !oralDebugAutoCycleRef.current;
          const dbg = oralDebugParamsRef.current;
          renderLipSyncFrame({
            ctx,
            sourceCanvas: prepared.buffer,
            sourcePixels: prepared.pixels,
            width: CANVAS_SIZE,
            height: CANVAS_SIZE,
            landmarks: landmarksRef.current,
            mouthStyle: mouthStyleRef.current,
            openness: useOralPreview ? dbg.openness : 0,
            spread: useOralPreview ? dbg.spread : 0,
            roundness: useOralPreview ? dbg.roundness : 0,
            tongueLift: useOralPreview ? dbg.tongueLift : 0.04,
            tongueCurl: useOralPreview ? dbg.tongueCurl : 0,
            tongueBlade: useOralPreview ? dbg.tongueBlade : 0,
            tongueProtrusion: useOralPreview ? dbg.tongueProtrusion : 0,
            lipPress: useOralPreview ? dbg.lipPress : 0,
            labiodental: useOralPreview ? dbg.labiodental : 0,
            timeSec: 0,
            isLive: false,
            eyelidColorLeft: prepared.eyelidColorLeft,
            eyelidColorRight: prepared.eyelidColorRight,
            skinLuminance: prepared.skinLuminance,
            armRig: prepared.armRig,
            teethBalance: teethBalanceRef.current,
            teethGap: teethGapRef.current,
            dentalConfig: dentalConfigRef.current,
            mouthExpressiveConfig: mouthExpressiveConfigRef.current,
            mouthResponse: mouthResponseRef.current,
            mouthDamping: mouthDampingRef.current,
            expression: avatarExpressionRef.current,
            ocular: editingAnchorsRef.current
              ? undefined
              : (liveOcularSmootherRef.current.getCurrentState() ?? undefined),
            eyebrowRaise: eyebrowRaiseRef.current,
            browLidCoupling: browLidCouplingRef.current,
            avatarScale: avatarScaleRef.current,
            avatarOffsetY: avatarOffsetYRef.current,
            backdropMode: backdropModeRef.current,
            vfxMode: vfxModeRef.current,
            bodyRig: bodyRigRef.current,
            bodySegCache: bodySegCacheRef.current,
            externalMotionDrive:
              editingAnchorsRef.current && freezeAnchorSwayRef.current
                ? null
                : externalDriveFrameRef.current,
            evaluatedAnimation:
              editingAnchorsRef.current && freezeAnchorSwayRef.current
                ? null
                : evaluatedAnimationRef.current,
            showBodySkeletonOverlay: showBodySkeletonRef.current,
            mouseTargetPx: null,
            editingAnchors: editingAnchorsRef.current,
            previewSpeakingDeform: previewSpeakingDeformRef.current,
            previewEyeCustomization:
              (previewEyeInEditorRef.current || previewBlinkHoldRef.current) && placingEyeStepRef.current === 'idle',
            previewMaxEyelidClosure: previewMaxClosureRef.current || previewBlinkHoldRef.current,
            emotionIntensity: avatarEmotionIntensityRef.current,
            customBgImage: customBgImgRef.current,
            isolateSubjectCutout: isolateSubjectCutoutRef.current,
            showMeshDeformOverlay: editingAnchorsRef.current && showAnchorMeshOverlayRef.current,
            faceRigWire: editingAnchorsRef.current && showAnchorMeshOverlayRef.current ? faceRigWireRef.current : null,
            showBodyMuscleOverlay:
              editingAnchorsRef.current &&
              anchorEditTargetRef.current === 'body' &&
              showBodyMuscleOverlayRef.current,
            activeBodyJointId: activeBodyJointIdRef.current,
            headTurnDebug: buildStandbyHeadTurnDebug(
              editingAnchorsRef.current && freezeAnchorSwayRef.current,
              0
            ),
          });
          canvasRenderSeqRef.current += 1;
          if (isPipActiveRef.current) {
            const mirrorCtx = pipMirrorCtxRef.current;
            if (mirrorCtx) {
              mirrorCtx.drawImage(canvas, 0, 0, CANVAS_SIZE, CANVAS_SIZE);
            }
            if (pipVideoTrackRef.current?.readyState === 'live') {
              try {
                pipVideoTrackRef.current.requestFrame?.();
              } catch {
                // Ignore if browser manages captureStream cadence automatically
              }
            }
          }
        }
      };

      if (loadedPortraitSrcRef.current === src && bufferRef.current) {
        setPortraitLoadStatus('ready');
        if (standbyDrawRafRef.current) {
          window.cancelAnimationFrame(standbyDrawRafRef.current);
        }
        standbyDrawRafRef.current = window.requestAnimationFrame(() => {
          standbyDrawRafRef.current = 0;
          const prepared = bufferRef.current;
          if (!prepared) return;
          const skipSlowResample =
            editingAnchorsRef.current && isDraggingAnchorOverlayRef.current;
          updateSamplesAndDrawStandby(prepared, landmarksRef.current, skipSlowResample);
        });
        return;
      }

      const loadToken = ++portraitLoadTokenRef.current;
      if (!bufferRef.current) {
        setPortraitLoadStatus('loading');
      }
      const img = new Image();
      const usedCors = applyImageCorsPolicy(img, src);
      let retriedWithoutCors = false;
      let retriedSameOrigin = false;
      img.decoding = 'async';
      img.onload = () => {
        if (portraitLoadTokenRef.current !== loadToken) return;
        if (img.naturalWidth <= 0 || img.naturalHeight <= 0) {
          setPortraitLoadStatus('error');
          return;
        }
        const prepared = preparePortraitBuffer(img, CANVAS_SIZE);
        loadedPortraitSrcRef.current = src;
        bufferRef.current = prepared;
        setPortraitLoadStatus('ready');
        setPortraitGeometry({
          naturalWidth: prepared.sourceWidth,
          naturalHeight: prepared.sourceHeight,
          crop: prepared.crop,
        });
        if (isLiveRef.current) {
          bodySegCacheRef.current =
            buildBodySegRigCache(
              prepared.pixels,
              CANVAS_SIZE,
              bodyRigRef.current,
              landmarksRef.current
            ) ?? null;
          updateSamplesAndDrawStandby(prepared, landmarksRef.current, false);
        } else {
          // Paint the initial standby frame immediately before deferring body segmentation setup
          updateSamplesAndDrawStandby(prepared, landmarksRef.current, false);
          if (deferredBodySegTimerRef.current) {
            window.clearTimeout(deferredBodySegTimerRef.current);
          }
          deferredBodySegTimerRef.current = window.setTimeout(() => {
            deferredBodySegTimerRef.current = 0;
            if (portraitLoadTokenRef.current !== loadToken || !bufferRef.current) return;
            bodySegCacheRef.current =
              buildBodySegRigCache(
                prepared.pixels,
                CANVAS_SIZE,
                bodyRigRef.current,
                landmarksRef.current
              ) ?? null;
          }, 0);
        }
      };
      img.onerror = () => {
        if (portraitLoadTokenRef.current !== loadToken) return;
        if (usedCors && !retriedWithoutCors) {
          retriedWithoutCors = true;
          img.removeAttribute('crossorigin');
          img.src = src;
          return;
        }
        const fallbackPreset = AVATAR_PRESETS[0];
        if (fallbackPreset && src !== fallbackPreset.imageUrl) {
          const fallbackLm = cloneLandmarks(fallbackPreset.analysis.landmarks);
          landmarksRef.current = fallbackLm;
          setSelectedPresetId(fallbackPreset.id);
          setAnalysis(fallbackPreset.analysis);
          setLandmarks(fallbackLm);
          setPortraitSrc(fallbackPreset.imageUrl);
          return;
        }
        if (!retriedSameOrigin && !src.startsWith('data:') && !src.startsWith('blob:')) {
          retriedSameOrigin = true;
          const sep = src.includes('?') ? '&' : '?';
          window.setTimeout(() => {
            if (portraitLoadTokenRef.current !== loadToken) return;
            img.src = `${src}${sep}_retry=${Date.now()}`;
          }, 350);
          return;
        }
        setPortraitLoadStatus('error');
      };
      img.src = src;
    },
    []
  );

  const retryPortraitLoad = useCallback(() => {
    loadedPortraitSrcRef.current = null;
    bufferRef.current = null;
    setPortraitLoadStatus('loading');
    refreshPortraitBuffer(portraitSrc, landmarksRef.current);
  }, [portraitSrc, refreshPortraitBuffer]);

  useEffect(() => {
    return () => {
      if (standbyDrawRafRef.current) {
        window.cancelAnimationFrame(standbyDrawRafRef.current);
        standbyDrawRafRef.current = 0;
      }
      if (deferredBodySegTimerRef.current) {
        window.clearTimeout(deferredBodySegTimerRef.current);
        deferredBodySegTimerRef.current = 0;
      }
      if (wheelCommitTimerRef.current) {
        window.clearTimeout(wheelCommitTimerRef.current);
        wheelCommitTimerRef.current = 0;
      }
    };
  }, []);

  // Redraw standby canvas preview once whenever portrait, landmarks, eye config, stature, body rig, or backdrop changes
  useEffect(() => {
    refreshPortraitBuffer(portraitSrc, landmarks);
  }, [
    portraitSrc,
    landmarks,
    avatarScale,
    avatarOffsetY,
    backdropMode,
    isolateSubjectCutout,
    customStageBgUrl,
    customBgVersion,
    editingAnchors,
    anchorEditTarget,
    previewEyeInEditor,
    previewMaxClosure,
    previewSpeakingDeform,
    showAnchorMeshOverlay,
    showBodyMuscleOverlay,
    selectedBodyAnchorId,
    hoveredBodyAnchorId,
    placingEyeStep,
    bodyRig,
    showBodySkeleton,
    refreshPortraitBuffer,
  ]);

  // Ensure AudioContext + AnalyserNode + Recording & PiP Keepalive destinations exist
  const ensureAudioGraph = useCallback(async () => {
    if (!audioCtxRef.current) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext })
          .webkitAudioContext;
      const ctx = new AudioCtx();
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 1024;
      analyser.smoothingTimeConstant = 0.08;

      // Raw direct connection to analyser with zero pre-filtering
      const micRawInput = ctx.createGain();
      micRawInput.gain.value = 1;
      micRawInput.connect(analyser);

      // Silent 0-gain sink from analyser -> ctx.destination forces Chromium to pull
      // MediaStreamAudioSourceNode (mic) continuously with zero speaker feedback.
      const silentAnalyserSink = ctx.createGain();
      silentAnalyserSink.gain.value = 0;
      analyser.connect(silentAnalyserSink);
      silentAnalyserSink.connect(ctx.destination);

      const recordDest = ctx.createMediaStreamDestination();
      const pipKeepaliveDest = ctx.createMediaStreamDestination();
      const micRecordGain = ctx.createGain();
      micRecordGain.gain.value = 1;
      micRecordGain.connect(recordDest);

      // Inaudible -100dB keepalive ensures recordDest & pipKeepaliveDest always emit PCM frames
      // so MediaRecorder and mobile Picture-in-Picture keep AudioContext + mic active in background without echo.
      if (typeof ctx.createConstantSource === 'function') {
        const keepalive = ctx.createConstantSource();
        keepalive.offset.value = 1;
        const keepaliveGain = ctx.createGain();
        keepaliveGain.gain.value = 0.00001;
        keepalive.connect(keepaliveGain);
        keepaliveGain.connect(recordDest);
        keepaliveGain.connect(pipKeepaliveDest);
        keepalive.start();
        recordKeepaliveRef.current = keepalive;
      }

      const timbreChain = createVoiceTimbreChain(ctx);
      timbreChain.update(voiceTimbreRef.current);
      timbreChain.output.connect(ctx.destination);
      timbreChain.output.connect(recordDest);

      // Auto-resume if mobile OS interrupts/suspends AudioContext while Live, PiP, or Live Call is active
      ctx.onstatechange = () => {
        if (
          ctx.state === 'suspended' &&
          (isLiveRef.current || isPipActiveRef.current || liveCallStatusRef.current !== 'idle')
        ) {
          void ctx.resume().catch(() => {});
        }
      };

      audioCtxRef.current = ctx;
      analyserRef.current = analyser;
      micAnalysisInputRef.current = micRawInput;
      recordDestRef.current = recordDest;
      pipKeepaliveDestRef.current = pipKeepaliveDest;
      micRecordGainRef.current = micRecordGain;
      timbreChainRef.current = timbreChain;
    }

    if (audioCtxRef.current.state === 'suspended') {
      await audioCtxRef.current.resume();
    }

    return {
      ctx: audioCtxRef.current,
      analyser: analyserRef.current!,
      micAnalysisInput: micAnalysisInputRef.current!,
      recordDest: recordDestRef.current!,
      pipKeepaliveDest: pipKeepaliveDestRef.current!,
      micRecordGain: micRecordGainRef.current!,
      timbreInput: timbreChainRef.current!.input,
    };
  }, []);

  const stopMicrophone = useCallback(() => {
    if (micSourceRef.current) {
      micSourceRef.current.disconnect();
      micSourceRef.current = null;
    }
    if (micStreamRef.current) {
      micStreamRef.current.getTracks().forEach((t) => t.stop());
      micStreamRef.current = null;
    }
    micVoicedHoldUntilRef.current = 0;
    micVocalGateRef.current = 0;
    micActiveRef.current = false;
    liveUiCacheRef.current.micPct = -999;
    liveUiCacheRef.current.micDb = -999;
    if (stageMicMeterBarRef.current) {
      stageMicMeterBarRef.current.style.width = '0%';
    }
    if (stageMicDbRef.current) {
      stageMicDbRef.current.textContent = '-- dB';
    }
    setMicActive(false);
  }, []);

  const requestMicrophoneStream = async (): Promise<MediaStream> => {
    if (!navigator.mediaDevices?.getUserMedia) {
      throw new Error('Microphone API is not supported in this browser.');
    }
    return await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
      video: false,
    });
  };

  const startMicrophone = useCallback(async () => {
    setMicError(null);
    try {
      const { ctx, micAnalysisInput, micRecordGain } = await ensureAudioGraph();
      if (ctx.state === 'suspended') {
        await ctx.resume();
      }
      if (
        micSourceRef.current &&
        micStreamRef.current &&
        micStreamRef.current.getAudioTracks().some((t) => t.readyState === 'live')
      ) {
        micActiveRef.current = true;
        setMicActive(true);
        return true;
      }
      if (micSourceRef.current) {
        micSourceRef.current.disconnect();
        micSourceRef.current = null;
      }
      if (micStreamRef.current) {
        micStreamRef.current.getTracks().forEach((t) => t.stop());
        micStreamRef.current = null;
      }
      const stream = await requestMicrophoneStream();
      if (ctx.state === 'suspended') {
        await ctx.resume();
      }
      micNoiseFloorRef.current = 0.004;
      micVoicedHoldUntilRef.current = 0;
      micVocalGateRef.current = 0;
      const source = ctx.createMediaStreamSource(stream);
      // Route mic through 145-4800Hz speech filter for lip-sync analysis, and clean full-band to recorder
      source.connect(micAnalysisInput);
      source.connect(micRecordGain);
      micStreamRef.current = stream;
      micSourceRef.current = source;
      micActiveRef.current = true;
      setMicActive(true);
      return true;
    } catch (err: unknown) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Microphone access denied or audio hardware busy. You can still drive lip-sync using AI Script Voice or an Audio File.';
      setMicError(msg);
      micActiveRef.current = false;
      setMicActive(false);
      return false;
    }
  }, [ensureAudioGraph]);
  return { portraitLoadStatus, retryPortraitLoad, refreshPortraitBuffer, ensureAudioGraph, stopMicrophone, requestMicrophoneStream, startMicrophone };
}

export type AfterPortraitBufferAudioLogic = AfterRefSyncLogic & ReturnType<typeof usePortraitBufferAudioLogic>;
