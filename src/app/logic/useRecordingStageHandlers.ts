// useRecordingStageHandlers: recording, PiP, stage zoom/pan and focus handlers
// Split from App.tsx (behaviour-preserving modularization). Statements moved
// verbatim in original relative order; former App locals arrive via the typed
// AppContext (ctx). Forward references to later logic modules read ctx.* at
// call time, matching the original closure over later declarations.

import { resolveFullLandmarks, parseLipAnchorKeyString, getLipAnchorPoint, getEyeNormalizedRadius, deriveThroatAnchor, getGlassesConfig } from '../../core/anchorStorage';
import { handleDownloadFile } from '../../core/helpers/downloadFile';
import { CANVAS_SIZE } from '../../core/options';
import { type Point2D } from '../../core/types';
import { deriveDefaultUpperArmEdgePoint } from '../../player/api/bodyRigEngine';
import { useCallback } from 'react';
import type { AfterChatExportHandlers } from './useChatExportHandlers';

export function useRecordingStageHandlers(appCtx: AfterChatExportHandlers) {
  const { landmarks, editingAnchors, placingEyeStep, anchorOrganTab, selectedAnchorKey, setAnchorZoom, setAnchorPan, selectedBodyAnchorId, setIsLive, setIsRecording, setRecordingSec, setRecordedClipUrl, setRecordedClipMime, setRecordedClipExt, setIsConvertingRecording, setVideoShareNotice, setIsPipActive, setSyncExportError, syncExportResult, setSyncExportResult, setIsCheckingSync, bodyRig, anchorEditTarget, stageViewportRef, stageInnerTransformRef, zoomPctBadgeRef, wheelCommitTimerRef, anchorZoomRef, anchorPanRef, canvasRef, pipVideoRef, pipStreamRef, pipVideoTrackRef, pipWindowRef, pipMirrorCanvasRef, pipMirrorCtxRef, pipMirrorRafRef, forceTickRef, isPipActiveRef, syncBackgroundLoopRef, micStreamRef, mediaRecorderRef, recordedChunksRef, audioModeRef, liveCallStatusRef, isLiveRef, backdropModeRef, ensureAudioGraph, startMicrophone, startLiveAudioCall, handleToggleLiveVideo } = appCtx;

  // Re-run Sync Check on the current exported MP4
  const handleRunSyncCheck = async () => {
    if (!syncExportResult) return;
    setIsCheckingSync(true);
    setSyncExportError(null);
    try {
      const res = await fetch('/api/sync-export/check-sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ jobId: syncExportResult.jobId }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Sync check failed.');
      }
      setSyncExportResult((prev) =>
        prev ? { ...prev, syncReport: data.syncReport } : null
      );
    } catch (err: unknown) {
      setSyncExportError(
        err instanceof Error ? err.message : 'Sync check failed.'
      );
    } finally {
      setIsCheckingSync(false);
    }
  };

  // Record canvas + audio stream and automatically convert to universal H.264/AAC MP4
  const startRecording = async () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    setVideoShareNotice(null);
    const { ctx, recordDest } = await ensureAudioGraph();
    if (ctx.state === 'suspended') {
      await ctx.resume();
    }
    if (!isLiveRef.current) {
      await handleToggleLiveVideo();
    } else if (
      audioModeRef.current === 'microphone' &&
      (!micStreamRef.current ||
        !micStreamRef.current.getAudioTracks().some((t) => t.readyState === 'live'))
    ) {
      await startMicrophone();
    }

    const canvasStream = canvas.captureStream(30);
    const combined = new MediaStream([
      ...canvasStream.getVideoTracks(),
      ...recordDest.stream.getAudioTracks(),
    ]);

    const mimeCandidates = [
      'video/webm;codecs=vp9,opus',
      'video/webm;codecs=vp8,opus',
      'video/webm',
      'video/mp4',
    ];
    const mimeType =
      mimeCandidates.find((m) => MediaRecorder.isTypeSupported(m)) || '';

    recordedChunksRef.current = [];
    const recorder = new MediaRecorder(
      combined,
      mimeType
        ? { mimeType, videoBitsPerSecond: 5000000, audioBitsPerSecond: 128000 }
        : { videoBitsPerSecond: 5000000, audioBitsPerSecond: 128000 }
    );

    recorder.ondataavailable = (e) => {
      if (e.data && e.data.size > 0) {
        recordedChunksRef.current.push(e.data);
      }
    };

    recorder.onstop = async () => {
      const rawType = mimeType || 'video/webm';
      const rawBlob = new Blob(recordedChunksRef.current, { type: rawType });
      setIsRecording(false);
      setIsConvertingRecording(true);
      setVideoShareNotice(null);

      try {
        const res = await fetch('/api/convert-recording-mp4', {
          method: 'POST',
          headers: { 'Content-Type': rawBlob.type || 'video/webm' },
          body: rawBlob,
        });
        if (!res.ok) {
          throw new Error('MP4 transcode failed');
        }
        const mp4Blob = await res.blob();
        const mp4Url = URL.createObjectURL(mp4Blob);
        setRecordedClipUrl((prev) => {
          if (prev) URL.revokeObjectURL(prev);
          return mp4Url;
        });
        setRecordedClipMime('video/mp4');
        setRecordedClipExt('mp4');
      } catch {
        const fallbackUrl = URL.createObjectURL(rawBlob);
        setRecordedClipUrl((prev) => {
          if (prev) URL.revokeObjectURL(prev);
          return fallbackUrl;
        });
        const isNativeMp4 = rawType.includes('mp4');
        setRecordedClipMime(isNativeMp4 ? 'video/mp4' : 'video/webm');
        setRecordedClipExt(isNativeMp4 ? 'mp4' : 'webm');
        setVideoShareNotice('MP4 转码暂不可用，已保存原始录制文件');
      } finally {
        setIsConvertingRecording(false);
      }
    };

    mediaRecorderRef.current = recorder;
    setRecordingSec(0);
    setIsRecording(true);
    recorder.start(250);
  };

  const stopRecording = () => {
    if (
      mediaRecorderRef.current &&
      mediaRecorderRef.current.state !== 'inactive'
    ) {
      mediaRecorderRef.current.stop();
    }
    setIsRecording(false);
  };

  const handleShareVideo = async (
    url: string,
    filename: string,
    mimeType = 'video/mp4'
  ) => {
    setVideoShareNotice(null);
    try {
      const res = await fetch(url);
      const blob = await res.blob();
      const fileType = blob.type && blob.type !== 'application/octet-stream' ? blob.type : mimeType;
      const file = new File([blob], filename, { type: fileType });
      if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
        const canShareFiles =
          typeof navigator.canShare === 'function'
            ? navigator.canShare({ files: [file] })
            : true;
        if (canShareFiles) {
          try {
            await navigator.share({
              title: 'VoxFrame Avatar Video',
              files: [file],
            });
            setVideoShareNotice('已打开系统分享面板');
            return;
          } catch (shareErr) {
            if (shareErr instanceof DOMException && shareErr.name === 'AbortError') {
              return;
            }
            // Fall back to direct MP4 save below
          }
        }
      }
      await handleDownloadFile(url, filename);
      setVideoShareNotice('已下载视频文件，可直接发送给好友或转发');
    } catch {
      await handleDownloadFile(url, filename);
      setVideoShareNotice('已下载视频文件，可直接转发');
    }
  };

  const cleanupPipStream = useCallback(() => {
    const pipWin = pipWindowRef.current;
    if (pipMirrorRafRef.current !== null) {
      try {
        pipWin?.cancelAnimationFrame?.(pipMirrorRafRef.current);
      } catch {
        // ignore
      }
      try {
        window.cancelAnimationFrame(pipMirrorRafRef.current);
      } catch {
        // ignore
      }
      pipMirrorRafRef.current = null;
    }
    if (pipWin && !pipWin.closed) {
      try {
        pipWin.close();
      } catch {
        // ignore
      }
    }
    pipWindowRef.current = null;
    pipMirrorCanvasRef.current = null;
    pipMirrorCtxRef.current = null;

    if (pipStreamRef.current) {
      pipStreamRef.current.getTracks().forEach((t) => t.stop());
      pipStreamRef.current = null;
    }
    pipVideoTrackRef.current = null;
    if (pipVideoRef.current) {
      pipVideoRef.current.srcObject = null;
    }
  }, []);

  // Picture-in-Picture pop-out: prefer Document PiP mirrored canvas, with 60fps Video PiP + silent Audio keepalive & iOS Safari fallback
  const handleTogglePip = async () => {
    const videoEl = pipVideoRef.current;
    const canvas = canvasRef.current;
    if (!videoEl || !canvas) return;

    type SafariPipVideo = HTMLVideoElement & {
      webkitPresentationMode?: 'inline' | 'picture-in-picture' | 'fullscreen';
      webkitSupportsPresentationMode?: (mode: 'inline' | 'picture-in-picture' | 'fullscreen') => boolean;
      webkitSetPresentationMode?: (mode: 'inline' | 'picture-in-picture' | 'fullscreen') => void;
    };
    const safariVideoEl = videoEl as SafariPipVideo;

    if (pipWindowRef.current && !pipWindowRef.current.closed) {
      cleanupPipStream();
      isPipActiveRef.current = false;
      setIsPipActive(false);
      syncBackgroundLoopRef.current?.();
      return;
    }

    if (document.pictureInPictureElement) {
      await document.exitPictureInPicture();
      cleanupPipStream();
      isPipActiveRef.current = false;
      setIsPipActive(false);
      syncBackgroundLoopRef.current?.();
      return;
    }

    if (safariVideoEl.webkitPresentationMode === 'picture-in-picture') {
      safariVideoEl.webkitSetPresentationMode?.('inline');
      cleanupPipStream();
      isPipActiveRef.current = false;
      setIsPipActive(false);
      syncBackgroundLoopRef.current?.();
      return;
    }

    const shouldStartLive = !isLiveRef.current;
    if (shouldStartLive) {
      isLiveRef.current = true;
      setIsLive(true);
    }

    try {
      cleanupPipStream();

      // Resume AudioContext synchronously inside tap gesture and start mic/Live Call without blocking PiP gesture token
      const { pipKeepaliveDest, recordDest } = await ensureAudioGraph();
      if (shouldStartLive) {
        if (audioModeRef.current === 'livecall') {
          if (liveCallStatusRef.current === 'idle') {
            void startLiveAudioCall();
          }
        } else if (audioModeRef.current === 'microphone') {
          void startMicrophone();
        }
      }

      const docPipApi = (
        window as unknown as {
          documentPictureInPicture?: {
            requestWindow: (opts?: { width?: number; height?: number }) => Promise<Window>;
          };
        }
      ).documentPictureInPicture;

      if (docPipApi && typeof docPipApi.requestWindow === 'function') {
        try {
          const pipWin = await docPipApi.requestWindow({ width: 420, height: 420 });
          const doc = pipWin.document;
          const pipBg = backdropModeRef.current === 'transparent' ? 'transparent' : '#020617';
          doc.title = 'VoxFrame Stage · Pop-Out';
          doc.documentElement.style.cssText = `margin:0;padding:0;width:100%;height:100%;background:${pipBg};`;
          doc.body.style.cssText =
            `margin:0;padding:0;width:100%;height:100%;overflow:hidden;background:${pipBg};display:flex;align-items:center;justify-content:center;`;
          const mirrorCanvas = doc.createElement('canvas');
          mirrorCanvas.width = CANVAS_SIZE;
          mirrorCanvas.height = CANVAS_SIZE;
          mirrorCanvas.style.cssText = 'width:100%;height:100%;object-fit:contain;display:block;';
          doc.body.appendChild(mirrorCanvas);

          const mirrorCtx = mirrorCanvas.getContext('2d');
          if (mirrorCtx) {
            mirrorCtx.drawImage(canvas, 0, 0, CANVAS_SIZE, CANVAS_SIZE);
          }

          pipWindowRef.current = pipWin;
          pipMirrorCanvasRef.current = mirrorCanvas;
          pipMirrorCtxRef.current = mirrorCtx;
          isPipActiveRef.current = true;
          setIsPipActive(true);
          syncBackgroundLoopRef.current?.();

          const drivePip = () => {
            if (!pipWindowRef.current || pipWindowRef.current.closed) return;
            forceTickRef.current?.(performance.now(), true);
            if (pipMirrorCtxRef.current && canvasRef.current) {
              pipMirrorCtxRef.current.clearRect(0, 0, CANVAS_SIZE, CANVAS_SIZE);
              pipMirrorCtxRef.current.drawImage(canvasRef.current, 0, 0, CANVAS_SIZE, CANVAS_SIZE);
            }
            pipMirrorRafRef.current = pipWin.requestAnimationFrame(drivePip);
          };
          pipMirrorRafRef.current = pipWin.requestAnimationFrame(drivePip);

          pipWin.addEventListener('pagehide', () => {
            pipWindowRef.current = null;
            pipMirrorCanvasRef.current = null;
            pipMirrorCtxRef.current = null;
            pipMirrorRafRef.current = null;
            isPipActiveRef.current = false;
            setIsPipActive(false);
            syncBackgroundLoopRef.current?.();
          });
          return;
        } catch {
          // Fall back to standard HTMLVideoElement Picture-in-Picture below
        }
      }

      const canvasStream = canvas.captureStream(60);
      const tracks: MediaStreamTrack[] = [...canvasStream.getVideoTracks()];
      const keepAudioTrack =
        pipKeepaliveDest?.stream?.getAudioTracks?.()[0] ??
        recordDest?.stream?.getAudioTracks?.()[0];
      if (keepAudioTrack) {
        tracks.push(keepAudioTrack.clone());
      }
      const stream = new MediaStream(tracks);
      const videoTrack =
        (stream.getVideoTracks()[0] as (MediaStreamTrack & { requestFrame?: () => void }) | undefined) ??
        null;
      if (videoTrack && 'contentHint' in videoTrack) {
        try {
          videoTrack.contentHint = 'motion';
        } catch {
          // Ignore if read-only on current browser
        }
      }
      pipStreamRef.current = stream;
      pipVideoTrackRef.current = videoTrack;

      videoEl.autoplay = true;
      // Non-muted at 0.01 volume with ultra-quiet -100dB keepalive track prevents mobile OS from suspending WebAudio/mic in PiP
      videoEl.muted = false;
      videoEl.volume = 0.01;
      videoEl.playsInline = true;
      videoEl.playbackRate = 1.0;
      videoEl.srcObject = stream;

      try {
        videoTrack?.requestFrame?.();
      } catch {
        // Ignore if unsupported
      }

      if (videoEl.readyState < 1) {
        await new Promise<void>((resolve) => {
          let settled = false;
          const finish = () => {
            if (settled) return;
            settled = true;
            videoEl.removeEventListener('loadedmetadata', finish);
            window.clearTimeout(timer);
            resolve();
          };
          const timer = window.setTimeout(finish, 400);
          videoEl.addEventListener('loadedmetadata', finish);
          try {
            videoTrack?.requestFrame?.();
          } catch {
            // Ignore
          }
        });
      }

      try {
        await videoEl.play();
      } catch {
        videoEl.muted = true;
        await videoEl.play();
      }

      if (typeof videoEl.requestPictureInPicture === 'function') {
        await videoEl.requestPictureInPicture();
        videoEl.onleavepictureinpicture = () => {
          cleanupPipStream();
          isPipActiveRef.current = false;
          setIsPipActive(false);
          syncBackgroundLoopRef.current?.();
        };
      } else if (safariVideoEl.webkitSupportsPresentationMode?.('picture-in-picture')) {
        safariVideoEl.webkitSetPresentationMode?.('picture-in-picture');
        const onSafariModeChange = () => {
          if (safariVideoEl.webkitPresentationMode !== 'picture-in-picture') {
            safariVideoEl.removeEventListener('webkitpresentationmodechanged', onSafariModeChange);
            cleanupPipStream();
            isPipActiveRef.current = false;
            setIsPipActive(false);
            syncBackgroundLoopRef.current?.();
          }
        };
        safariVideoEl.addEventListener('webkitpresentationmodechanged', onSafariModeChange);
      } else {
        throw new Error('Picture-in-Picture is not supported by this browser.');
      }

      isPipActiveRef.current = true;
      setIsPipActive(true);
      syncBackgroundLoopRef.current?.();
    } catch (err) {
      console.error('PiP error:', err);
      cleanupPipStream();
      isPipActiveRef.current = false;
      setIsPipActive(false);
      syncBackgroundLoopRef.current?.();
    }
  };

  // Clamp pan offset within zoomed image boundaries
  const clampPan = useCallback(
    (panX: number, panY: number, zoom: number) => {
      if (zoom <= 1) return { x: 0, y: 0 };
      const size = stageViewportRef.current?.clientWidth || 560;
      const maxPan = ((zoom - 1) * size) / 2;
      return {
        x: Math.max(-maxPan, Math.min(maxPan, panX)),
        y: Math.max(-maxPan, Math.min(maxPan, panY)),
      };
    },
    []
  );

  const applyStageTransformDom = useCallback((panX: number, panY: number, zoomVal: number, disableTransition = false) => {
    const el = stageInnerTransformRef.current;
    if (el) {
      if (disableTransition) {
        el.style.transition = 'none';
      }
      el.style.transform = `translate3d(${panX.toFixed(2)}px, ${panY.toFixed(2)}px, 0) scale(${zoomVal})`;
    }
    if (zoomPctBadgeRef.current) {
      zoomPctBadgeRef.current.textContent = `${Math.round(zoomVal * 100)}%`;
    }
  }, []);

  const updateAnchorZoom = useCallback(
    (nextZoom: number, focusPoint?: { x: number; y: number }) => {
      if (wheelCommitTimerRef.current) {
        window.clearTimeout(wheelCommitTimerRef.current);
        wheelCommitTimerRef.current = 0;
      }
      // Main image zoom range: shrink to 0.5x, enlarge to max 3x.
      const clampedZoom = Math.max(0.5, Math.min(3, Number(nextZoom.toFixed(2))));
      anchorZoomRef.current = clampedZoom;
      setAnchorZoom(clampedZoom);
      if (clampedZoom <= 1) {
        const zero = { x: 0, y: 0 };
        anchorPanRef.current = zero;
        setAnchorPan(zero);
        applyStageTransformDom(0, 0, clampedZoom);
        return;
      }
      const size = stageViewportRef.current?.clientWidth || 560;
      if (focusPoint) {
        const targetPanX = -clampedZoom * ((focusPoint.x - 500) / 1000) * size;
        const targetPanY = -clampedZoom * ((focusPoint.y - 500) / 1000) * size;
        const nextPan = clampPan(targetPanX, targetPanY, clampedZoom);
        anchorPanRef.current = nextPan;
        setAnchorPan(nextPan);
        applyStageTransformDom(nextPan.x, nextPan.y, clampedZoom);
      } else {
        setAnchorPan((prev) => {
          const nextPan = clampPan(prev.x, prev.y, clampedZoom);
          anchorPanRef.current = nextPan;
          applyStageTransformDom(nextPan.x, nextPan.y, clampedZoom);
          return nextPan;
        });
      }
    },
    [clampPan, applyStageTransformDom]
  );

  const zoomAtViewportClientPoint = useCallback(
    (nextZoom: number, clientX: number, clientY: number, deferReactCommit = false) => {
      const el = stageViewportRef.current;
      if (!el) {
        updateAnchorZoom(nextZoom);
        return;
      }
      const rect = el.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) {
        updateAnchorZoom(nextZoom);
        return;
      }
      const cx = clientX - (rect.left + rect.width / 2);
      const cy = clientY - (rect.top + rect.height / 2);
      const oldZoom = anchorZoomRef.current;
      const oldPan = anchorPanRef.current;
      const ox = (cx - oldPan.x) / oldZoom;
      const oy = (cy - oldPan.y) / oldZoom;
      const clampedZoom = Math.max(0.5, Math.min(3, Number(nextZoom.toFixed(2))));
      const nextPan =
        clampedZoom <= 1
          ? { x: 0, y: 0 }
          : clampPan(cx - clampedZoom * ox, cy - clampedZoom * oy, clampedZoom);
      anchorZoomRef.current = clampedZoom;
      anchorPanRef.current = nextPan;
      applyStageTransformDom(nextPan.x, nextPan.y, clampedZoom, deferReactCommit);
      if (deferReactCommit) {
        if (wheelCommitTimerRef.current) {
          window.clearTimeout(wheelCommitTimerRef.current);
        }
        wheelCommitTimerRef.current = window.setTimeout(() => {
          wheelCommitTimerRef.current = 0;
          if (stageInnerTransformRef.current) {
            stageInnerTransformRef.current.style.transition = '';
          }
          setAnchorZoom(anchorZoomRef.current);
          setAnchorPan(anchorPanRef.current);
        }, 90);
      } else {
        setAnchorZoom(clampedZoom);
        setAnchorPan(nextPan);
      }
    },
    [clampPan, updateAnchorZoom, applyStageTransformDom]
  );

  const handleBackdropDoubleClick = useCallback(
    (pt: { x: number; y: number }) => {
      if (!editingAnchors || placingEyeStep !== 'idle') return;
      if (anchorZoomRef.current >= 2.2) {
        updateAnchorZoom(1);
      } else {
        updateAnchorZoom(2.8, pt);
      }
    },
    [editingAnchors, placingEyeStep, updateAnchorZoom]
  );

  const handleFocusActiveTarget = useCallback((overrideTarget?: string | null) => {
    const target = overrideTarget !== undefined ? overrideTarget : selectedAnchorKey;
    if (anchorEditTarget === 'body' && (selectedBodyAnchorId || overrideTarget)) {
      const bId = overrideTarget || selectedBodyAnchorId;
      if (bId) {
        let pt: Point2D | undefined;
        if (bId === 'neck') pt = bodyRig.anchors.neck;
        else if (bId === 'chest') pt = bodyRig.anchors.chestCenter;
        else if (bId === 'pelvis') pt = bodyRig.anchors.pelvis;
        else if (bId === 'l-shoulder') pt = bodyRig.anchors.leftArm.shoulder;
        else if (bId === 'r-shoulder') pt = bodyRig.anchors.rightArm.shoulder;
        else if (bId === 'l-shoulder-top')
          pt =
            bodyRig.anchors.leftArm.upperArmEdge ??
            deriveDefaultUpperArmEdgePoint(
              bodyRig.anchors.leftArm,
              bodyRig.anchors.neck,
              bodyRig.anchors.chestCenter,
              bodyRig.anchors.rightArm.shoulder
            );
        else if (bId === 'r-shoulder-top')
          pt =
            bodyRig.anchors.rightArm.upperArmEdge ??
            deriveDefaultUpperArmEdgePoint(
              bodyRig.anchors.rightArm,
              bodyRig.anchors.neck,
              bodyRig.anchors.chestCenter,
              bodyRig.anchors.leftArm.shoulder
            );
        else if (bId === 'l-armpit') pt = bodyRig.anchors.leftArm.armpit ?? bodyRig.anchors.leftArm.shoulder;
        else if (bId === 'r-armpit') pt = bodyRig.anchors.rightArm.armpit ?? bodyRig.anchors.rightArm.shoulder;
        else if (bId === 'l-elbow') pt = bodyRig.anchors.leftArm.elbow;
        else if (bId === 'r-elbow') pt = bodyRig.anchors.rightArm.elbow;
        else if (bId === 'l-wrist') pt = bodyRig.anchors.leftArm.wrist;
        else if (bId === 'r-wrist') pt = bodyRig.anchors.rightArm.wrist;
        else if (bId === 'l-palm') pt = bodyRig.anchors.leftArm.palmCenter ?? bodyRig.anchors.leftArm.wrist;
        else if (bId === 'r-palm') pt = bodyRig.anchors.rightArm.palmCenter ?? bodyRig.anchors.rightArm.wrist;
        else if (bId === 'ik-left') pt = bodyRig.ikTargets?.leftWrist ?? bodyRig.anchors.leftArm.wrist;
        else if (bId === 'ik-right') pt = bodyRig.ikTargets?.rightWrist ?? bodyRig.anchors.rightArm.wrist;
        else if (bId === 'l-hip') pt = bodyRig.anchors.leftLeg?.hip;
        else if (bId === 'r-hip') pt = bodyRig.anchors.rightLeg?.hip;
        else if (bId === 'l-knee') pt = bodyRig.anchors.leftLeg?.knee;
        else if (bId === 'r-knee') pt = bodyRig.anchors.rightLeg?.knee;
        else if (bId === 'l-ankle') pt = bodyRig.anchors.leftLeg?.ankle;
        else if (bId === 'r-ankle') pt = bodyRig.anchors.rightLeg?.ankle;
        else if (bId === 'l-foot') pt = bodyRig.anchors.leftLeg?.footCenter ?? bodyRig.anchors.leftLeg?.ankle;
        else if (bId === 'r-foot') pt = bodyRig.anchors.rightLeg?.footCenter ?? bodyRig.anchors.rightLeg?.ankle;
        else if (bId.startsWith('leftArm-') || bId.startsWith('rightArm-')) {
          const isLeft = bId.startsWith('leftArm-');
          const kpKey = bId.slice(isLeft ? 'leftArm-'.length : 'rightArm-'.length);
          const arm = isLeft ? bodyRig.anchors.leftArm : bodyRig.anchors.rightArm;
          const hk = arm.handKeypoints as Record<string, Point2D> | undefined;
          if (hk && hk[kpKey]) {
            pt = hk[kpKey];
          }
        }
        if (pt) {
          updateAnchorZoom(3, pt);
          return;
        }
      }
    }
    if (target) {
      const fullFocus = resolveFullLandmarks(landmarks);
      const lipRef = parseLipAnchorKeyString(target);
      let pt: Point2D | undefined;
      if (lipRef) {
        pt = getLipAnchorPoint(fullFocus, lipRef) ?? undefined;
      } else if (target.startsWith('leftEyeEdge:') || target.startsWith('rightEyeEdge:')) {
        const side: 'left' | 'right' = target.startsWith('leftEyeEdge:') ? 'left' : 'right';
        const dir = target.split(':')[1];
        const c = side === 'left' ? fullFocus.leftEye : fullFocus.rightEye;
        const rPx = getEyeNormalizedRadius(fullFocus, side) * 1000;
        const dx = dir === 'right' ? 1 : dir === 'left' ? -1 : 0;
        const dy = dir === 'bottom' ? 1 : dir === 'top' ? -1 : 0;
        pt = { x: c.x + dx * rPx, y: c.y + dy * rPx };
      } else if (target.includes(':')) {
        const [arrKey, idxRaw] = target.split(':');
        const idx = Number(idxRaw);
        const arr = (fullFocus as unknown as Record<string, unknown>)[arrKey];
        if (Array.isArray(arr) && Number.isInteger(idx) && idx >= 0 && idx < arr.length) {
          pt = arr[idx] as Point2D;
        }
      } else {
        pt = ((fullFocus as unknown as Record<string, unknown>)[target] ??
          (landmarks as unknown as Record<string, unknown>)[target]) as Point2D | undefined;
      }
      if (pt && typeof pt.x === 'number') {
        updateAnchorZoom(3, pt);
        return;
      }
    }
    if (anchorOrganTab === 'mouth') {
      const mx = (landmarks.mouthLeft.x + landmarks.mouthRight.x) / 2;
      const my = (landmarks.upperLip.y + landmarks.lowerLip.y) / 2;
      updateAnchorZoom(2.8, { x: mx, y: my });
    } else if (anchorOrganTab === 'eyes') {
      const ex = (landmarks.leftEye.x + landmarks.rightEye.x) / 2;
      const ey = (landmarks.leftEye.y + landmarks.rightEye.y) / 2;
      updateAnchorZoom(2.8, { x: ex, y: ey });
    } else if (anchorOrganTab === 'eyebrows') {
      const lb = landmarks.leftBrow ?? { x: 420, y: 310 };
      const rb = landmarks.rightBrow ?? { x: 580, y: 310 };
      const bx = (lb.x + rb.x) / 2;
      const by = (lb.y + rb.y) / 2;
      updateAnchorZoom(2.8, { x: bx, y: by });
    } else if (anchorOrganTab === 'chin') {
      const fullChinLm = resolveFullLandmarks(landmarks);
      const focusPt =
        selectedAnchorKey === 'throat'
          ? deriveThroatAnchor(landmarks)
          : selectedAnchorKey === 'chinJawLeft'
            ? fullChinLm.chinJawLeft
            : selectedAnchorKey === 'chinLeft'
              ? fullChinLm.chinLeft
              : selectedAnchorKey === 'chinRight'
                ? fullChinLm.chinRight
                : selectedAnchorKey === 'chinJawRight'
                  ? fullChinLm.chinJawRight
                  : landmarks.chinBottom;
      updateAnchorZoom(3.0, focusPt);
    } else if (anchorOrganTab === 'face') {
      const fullFaceLm = resolveFullLandmarks(landmarks);
      const fx = (fullFaceLm.faceCheekLeft.x + fullFaceLm.faceCheekRight.x) / 2;
      const fy = (fullFaceLm.faceTop.y + fullFaceLm.chinBottom.y) / 2;
      updateAnchorZoom(1.9, { x: fx, y: fy });
    } else if (anchorOrganTab === 'glasses') {
      const gCfg = getGlassesConfig(landmarks);
      updateAnchorZoom(2.8, { x: (gCfg.left.cx + gCfg.right.cx) / 2, y: (gCfg.left.cy + gCfg.right.cy) / 2 });
    } else if (anchorOrganTab === 'body') {
      updateAnchorZoom(2.2, bodyRig.anchors.chestCenter);
    } else {
      updateAnchorZoom(2.6, { x: 500, y: 500 });
    }
  }, [selectedAnchorKey, anchorEditTarget, selectedBodyAnchorId, bodyRig, landmarks, anchorOrganTab, updateAnchorZoom]);
  return { handleRunSyncCheck, startRecording, stopRecording, handleShareVideo, cleanupPipStream, handleTogglePip, clampPan, applyStageTransformDom, updateAnchorZoom, zoomAtViewportClientPoint, handleBackdropDoubleClick, handleFocusActiveTarget };
}

export type AfterRecordingStageHandlers = AfterChatExportHandlers & ReturnType<typeof useRecordingStageHandlers>;
