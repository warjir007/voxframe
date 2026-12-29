// useRefSyncLogic: state-to-ref synchronization effects for the render loop
// Split from App.tsx (behaviour-preserving modularization). Statements moved
// verbatim in original relative order; former App locals arrive via the typed
// AppContext (ctx). Forward references to later logic modules read ctx.* at
// call time, matching the original closure over later declarations.

import { cloneLandmarks, clampEyebrowConfig, clampMouthExpressiveConfig } from '../../core/anchorStorage';
import { clampDentalArchConfig, createDefaultDentalConfig } from '../../core/dentalConfig';
import { CANVAS_SIZE, EMOTION_OCULAR_STORAGE_KEY, EMOTION_TRANSITION_STORAGE_KEY } from '../../core/options';
import { loadSavedPortraits } from '../../core/portraitStorage';
import { type FaceLandmarks } from '../../core/types';
import { sanitizeEmotionOcularMap } from '../../editor/lib/defaults';
import { buildBodySegRigCache } from '../../player/api/bodyRigEngine';
import { decodeArmRegionMaskAsync } from '../../player/lib/renderer/armRegionMask';
import { buildFaceRigMesh, createFaceRigDeformState, deformFaceRigMesh } from '../../player/api/faceRigMesh';
import { setCustomEmotionOcularMap } from '../../player/api/ocularExpression';
import { formatLiveSubtitleWindow } from '../../player/api/subtitleEngine';
import { useEffect, useCallback } from 'react';
import type { AfterUndoPlaybackLogic } from './useUndoPlaybackLogic';

export function useRefSyncLogic(appCtx: AfterUndoPlaybackLogic) {
  const { initialSetupRef, setSelectedPresetId, portraitSrc, setPortraitSrc, analysis, setAnalysis, landmarks, setLandmarks, editingAnchors, anchorEditTarget, anchorEditTargetRef, showBodyMuscleOverlay, showBodyMuscleOverlayRef, selectedBodyAnchorId, hoveredBodyAnchorId, activeBodyJointIdRef, faceRigMeshRef, faceRigStateRef, faceRigRestKeyRef, faceRigBuiltForEditRef, faceRigWireRef, placingEyeStep, previewEyeInEditor, setPreviewEyeInEditor, previewMaxClosure, showAnchorMeshOverlay, showAnchorMeshOverlayRef, previewBlinkHold, freezeAnchorSway, anchorZoom, anchorPan, isDraggingAnchorOverlay, isLive, sensitivity, setSensitivity, setSensitivityInput, verticalSensitivity, setVerticalSensitivity, setVerticalSensitivityInput, horizontalSensitivity, setHorizontalSensitivity, setHorizontalSensitivityInput, teethBalance, setTeethBalance, teethGap, setTeethGap, smoothing, setSmoothing, mouthResponse, setMouthResponse, mouthDamping, setMouthDamping, visualLeadFrames, setVisualLeadFrames, setVisualLeadInput, audioMode, micActive, avatarScale, setAvatarScale, setAvatarScaleInput, avatarOffsetY, setAvatarOffsetY, backdropMode, setBackdropMode, isolateSubjectCutout, setIsolateSubjectCutout, defaultLanguage, setDefaultLanguage, setTtsVoice, setTtsStyle, loopAudio, setBrowserPitch, setBrowserRate, voiceTimbre, setVoiceTimbre, avatarExpression, setAvatarExpression, avatarEmotionIntensity, setAvatarEmotionIntensity, autoExpression, setAutoExpression, eyebrowRaise, setEyebrowRaise, browLidCoupling, setBrowLidCoupling, dentalConfig, setDentalConfig, mouthExpressiveConfig, setMouthExpressiveConfig, oralDebugActive, oralDebugAutoCycle, oralDebugParams, emotionOcularMap, setEmotionOcularMap, emotionTransitionMs, setEmotionTransitionMs, subtitlesEnabled, setSubtitlesEnabled, subtitleStyle, setSubtitleStyle, activeSubtitle, setActiveSubtitle, liveCallStatus, liveCallMuted, setActiveAnchorConfigId, setSavedPortraits, setActiveSavedPortraitId, setPortraitSaveName, heartbeatEnabled, setHeartbeatEnabled, heartbeatBpm, setHeartbeatBpm, gesturesEnabled, setGesturesEnabled, gestureIntensity, setGestureIntensity, bodyMotionEnabled, setBodyMotionEnabled, bodyMotionMode, setBodyMotionMode, bodyMotionIntensity, setBodyMotionIntensity, vfxMode, setVfxMode, setCustomStageBgUrl, bodyRig, setBodyRig, showBodySkeleton, manualGestureOverride, externalDriveFrame, characterAnimations, activeAnimationId, animationLoopMode, animationLoopModeRef, characterAnimationsRef, activeAnimationIdRef, animationStartTimeRef, anchorZoomRef, anchorPanRef, bufferRef, timbreChainRef, voiceTimbreRef, micActiveRef, activeBufferSourceRef, playbackTimelineRef, loopAudioRef, subtitlesEnabledRef, subtitleStyleRef, activeSubtitleRef, defaultLanguageRef, liveMicSubtitleTimerRef, audioModeRef, liveCallStatusRef, liveCallMutedRef, liveCallRecordGainRef, isLiveRef, editingAnchorsRef, freezeAnchorSwayRef, placingEyeStepRef, previewEyeInEditorRef, previewMaxClosureRef, previewBlinkHoldRef, landmarksRef, mouthStyleRef, sensitivityRef, verticalSensitivityRef, horizontalSensitivityRef, teethBalanceRef, teethGapRef, smoothingRef, mouthResponseRef, mouthDampingRef, visualLeadFramesRef, heartbeatEnabledRef, heartbeatBpmRef, gesturesEnabledRef, gestureIntensityRef, bodyMotionEnabledRef, bodyMotionModeRef, bodyMotionIntensityRef, vfxModeRef, bodyRigRef, bodySegCacheRef, showBodySkeletonRef, manualGestureOverrideRef, externalDriveFrameRef, avatarExpressionRef, avatarEmotionIntensityRef, autoExpressionRef, eyebrowRaiseRef, browLidCouplingRef, emotionTransitionMsRef, standbyOcularVersionRef, dentalConfigRef, mouthExpressiveConfigRef, oralDebugActiveRef, oralDebugAutoCycleRef, oralDebugParamsRef, oralDebugVersionRef, avatarScaleRef, avatarOffsetYRef, backdropModeRef, isolateSubjectCutoutRef } = appCtx;

  useEffect(() => {
    isLiveRef.current = isLive;
  }, [isLive]);

  useEffect(() => {
    editingAnchorsRef.current = editingAnchors;
  }, [editingAnchors]);

  useEffect(() => {
    freezeAnchorSwayRef.current = freezeAnchorSway;
    standbyOcularVersionRef.current += 1;
  }, [freezeAnchorSway]);

  useEffect(() => {
    showAnchorMeshOverlayRef.current = showAnchorMeshOverlay;
    standbyOcularVersionRef.current += 1;
  }, [showAnchorMeshOverlay]);

  useEffect(() => {
    anchorEditTargetRef.current = anchorEditTarget;
    standbyOcularVersionRef.current += 1;
  }, [anchorEditTarget]);

  useEffect(() => {
    showBodyMuscleOverlayRef.current = showBodyMuscleOverlay;
    standbyOcularVersionRef.current += 1;
  }, [showBodyMuscleOverlay]);

  useEffect(() => {
    activeBodyJointIdRef.current = hoveredBodyAnchorId ?? selectedBodyAnchorId ?? null;
    standbyOcularVersionRef.current += 1;
  }, [hoveredBodyAnchorId, selectedBodyAnchorId]);

  useEffect(() => {
    placingEyeStepRef.current = placingEyeStep;
  }, [placingEyeStep]);

  useEffect(() => {
    previewEyeInEditorRef.current = previewEyeInEditor;
  }, [previewEyeInEditor]);

  useEffect(() => {
    previewMaxClosureRef.current = previewMaxClosure;
  }, [previewMaxClosure]);

  useEffect(() => {
    previewBlinkHoldRef.current = previewBlinkHold;
  }, [previewBlinkHold]);

  useEffect(() => {
    landmarksRef.current = landmarks;
    standbyOcularVersionRef.current += 1;
  }, [landmarks]);

  // Keep the unified binding mesh in sync only when the Rig/Wire overlay is visible.
  // The rest lattice is snapshotted at the moment anchor editing begins (so displacements
  // are relative to the pose the user started from), and rebuilt per portrait.
  useEffect(() => {
    if (!showAnchorMeshOverlay) return;
    const restKey = portraitSrc.length + ':' + portraitSrc.slice(0, 64) + ':' + (editingAnchors ? 1 : 0);
    const needRebuild =
      !faceRigMeshRef.current ||
      faceRigRestKeyRef.current !== restKey ||
      (editingAnchors && faceRigBuiltForEditRef.current === false);
    if (needRebuild) {
      faceRigMeshRef.current = buildFaceRigMesh(landmarks, 25, 25, 0.24, 6);
      faceRigStateRef.current = createFaceRigDeformState(faceRigMeshRef.current);
      faceRigRestKeyRef.current = restKey;
      faceRigBuiltForEditRef.current = editingAnchors;
    }
    const mesh = faceRigMeshRef.current;
    const state = faceRigStateRef.current;
    if (mesh && state) {
      deformFaceRigMesh(mesh, landmarks, state);
      faceRigWireRef.current = { mesh, state };
    }
  }, [landmarks, portraitSrc, editingAnchors, showAnchorMeshOverlay]);

  useEffect(() => {
    mouthStyleRef.current = analysis.mouthStyle;
    oralDebugVersionRef.current += 1;
  }, [analysis.mouthStyle]);

  useEffect(() => {
    sensitivityRef.current = sensitivity;
  }, [sensitivity]);

  useEffect(() => {
    verticalSensitivityRef.current = verticalSensitivity;
  }, [verticalSensitivity]);

  useEffect(() => {
    horizontalSensitivityRef.current = horizontalSensitivity;
  }, [horizontalSensitivity]);

  useEffect(() => {
    teethBalanceRef.current = teethBalance;
    oralDebugVersionRef.current += 1;
  }, [teethBalance]);

  useEffect(() => {
    teethGapRef.current = teethGap;
    oralDebugVersionRef.current += 1;
  }, [teethGap]);

  useEffect(() => {
    smoothingRef.current = smoothing;
  }, [smoothing]);

  useEffect(() => {
    mouthResponseRef.current = mouthResponse;
  }, [mouthResponse]);

  useEffect(() => {
    mouthDampingRef.current = mouthDamping;
  }, [mouthDamping]);

  useEffect(() => {
    visualLeadFramesRef.current = visualLeadFrames;
    setVisualLeadInput((prev) => {
      const parsed = Number(prev);
      return Number.isFinite(parsed) && Math.abs(parsed - visualLeadFrames) < 0.0005 && prev.trim() !== ''
        ? prev
        : visualLeadFrames.toFixed(2);
    });
  }, [visualLeadFrames]);

  useEffect(() => {
    heartbeatEnabledRef.current = heartbeatEnabled;
  }, [heartbeatEnabled]);

  useEffect(() => {
    heartbeatBpmRef.current = heartbeatBpm;
  }, [heartbeatBpm]);

  useEffect(() => {
    gesturesEnabledRef.current = gesturesEnabled;
  }, [gesturesEnabled]);

  useEffect(() => {
    gestureIntensityRef.current = gestureIntensity;
  }, [gestureIntensity]);

  useEffect(() => {
    bodyMotionEnabledRef.current = bodyMotionEnabled;
  }, [bodyMotionEnabled]);

  useEffect(() => {
    bodyMotionModeRef.current = bodyMotionMode;
  }, [bodyMotionMode]);

  useEffect(() => {
    bodyMotionIntensityRef.current = bodyMotionIntensity;
  }, [bodyMotionIntensity]);

  useEffect(() => {
    vfxModeRef.current = vfxMode;
  }, [vfxMode]);

  useEffect(() => {
    anchorZoomRef.current = anchorZoom;
  }, [anchorZoom]);

  useEffect(() => {
    anchorPanRef.current = anchorPan;
  }, [anchorPan]);

  const armMaskUrl = landmarks.armRegionMaskDataUrl ?? '';
  const armMaskEnabled = landmarks.armRegionMaskEnabled !== false;

  useEffect(() => {
    bodyRigRef.current = bodyRig;
    if (!bufferRef.current) return;
    const needsInitialCache = bodyRig.hasVisibleArms && !bodySegCacheRef.current;
    if (editingAnchors && isDraggingAnchorOverlay && !needsInitialCache) return;
    let cancelled = false;
    const rebuildCache = () => {
      if (cancelled || !bufferRef.current) return;
      bodySegCacheRef.current =
        buildBodySegRigCache(
          bufferRef.current.pixels,
          CANVAS_SIZE,
          bodyRig,
          landmarksRef.current
        ) ?? null;
      standbyOcularVersionRef.current += 1;
    };
    const triggerBuild = () => {
      rebuildCache();
      if (armMaskUrl && armMaskEnabled) {
        decodeArmRegionMaskAsync(landmarksRef.current, rebuildCache);
      }
    };
    if (!editingAnchors || needsInitialCache) {
      triggerBuild();
      return () => {
        cancelled = true;
      };
    }
    const timer = window.setTimeout(triggerBuild, 180);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [bodyRig, editingAnchors, isDraggingAnchorOverlay, armMaskUrl, armMaskEnabled]);

  useEffect(() => {
    showBodySkeletonRef.current = showBodySkeleton;
  }, [showBodySkeleton]);

  useEffect(() => {
    manualGestureOverrideRef.current = manualGestureOverride;
  }, [manualGestureOverride]);

  useEffect(() => {
    externalDriveFrameRef.current = externalDriveFrame;
  }, [externalDriveFrame]);

  useEffect(() => {
    characterAnimationsRef.current = characterAnimations;
  }, [characterAnimations]);

  useEffect(() => {
    activeAnimationIdRef.current = activeAnimationId;
    animationStartTimeRef.current = performance.now() / 1000;
  }, [activeAnimationId]);

  useEffect(() => {
    animationLoopModeRef.current = animationLoopMode;
  }, [animationLoopMode]);

  useEffect(() => {
    loadSavedPortraits().then((portraits) => {
      setSavedPortraits(portraits);
      const defCfg = initialSetupRef.current?.defaultConfig;
      if (defCfg && defCfg.presetId === 'custom') {
        const matched = defCfg.savedPortraitId
          ? portraits.find((p) => p.id === defCfg.savedPortraitId)
          : portraits.find(
              (p) =>
                p.name.toLowerCase() === defCfg.name.toLowerCase() ||
                p.analysis.speciesOrLabel === defCfg.speciesOrLabel
            );
        if (matched) {
          setSelectedPresetId('custom');
          setActiveSavedPortraitId(matched.id);
          setPortraitSaveName(matched.name);
          setPortraitSrc(matched.imageDataUrl);
          const clonedLm = cloneLandmarks(defCfg.landmarks);
          if (defCfg.eyebrowConfig && !clonedLm.eyebrowConfig) {
            clonedLm.eyebrowConfig = clampEyebrowConfig(defCfg.eyebrowConfig);
          }
          setLandmarks(clonedLm);
          setAnalysis({
            ...matched.analysis,
            mouthStyle: defCfg.mouthStyle,
            speciesOrLabel: defCfg.speciesOrLabel || matched.analysis.speciesOrLabel,
            landmarks: clonedLm,
          });
          if (matched.analysis.suggestedVoice) {
            setTtsVoice(matched.analysis.suggestedVoice);
          }
        } else {
          const clonedLm = cloneLandmarks(defCfg.landmarks);
          if (defCfg.eyebrowConfig && !clonedLm.eyebrowConfig) {
            clonedLm.eyebrowConfig = clampEyebrowConfig(defCfg.eyebrowConfig);
          }
          setLandmarks(clonedLm);
          setAnalysis((prev) => ({
            ...prev,
            mouthStyle: defCfg.mouthStyle,
            speciesOrLabel: defCfg.speciesOrLabel || prev.speciesOrLabel,
            landmarks: clonedLm,
          }));
        }
        if (defCfg && defCfg.id) {
          setActiveAnchorConfigId(defCfg.id);
        }
        if (typeof defCfg?.sensitivity === 'number') {
          setSensitivity(defCfg.sensitivity);
          setSensitivityInput(defCfg.sensitivity.toFixed(2));
        }
        if (typeof defCfg?.verticalSensitivity === 'number') {
          setVerticalSensitivity(defCfg.verticalSensitivity);
          setVerticalSensitivityInput(defCfg.verticalSensitivity.toFixed(2));
        }
        if (typeof defCfg?.horizontalSensitivity === 'number') {
          setHorizontalSensitivity(defCfg.horizontalSensitivity);
          setHorizontalSensitivityInput(defCfg.horizontalSensitivity.toFixed(2));
        }
        if (typeof defCfg?.smoothing === 'number') setSmoothing(defCfg.smoothing);
        if (typeof defCfg?.mouthResponse === 'number') setMouthResponse(defCfg.mouthResponse);
        if (typeof defCfg?.mouthDamping === 'number') setMouthDamping(defCfg.mouthDamping);
        if (typeof defCfg?.visualLeadFrames === 'number') {
          setVisualLeadFrames(defCfg.visualLeadFrames);
          setVisualLeadInput(defCfg.visualLeadFrames.toFixed(2));
        }
        if (typeof defCfg?.teethBalance === 'number') setTeethBalance(defCfg.teethBalance);
        if (typeof defCfg?.teethGap === 'number') setTeethGap(defCfg.teethGap);
        if (typeof defCfg?.eyebrowRaise === 'number') setEyebrowRaise(defCfg.eyebrowRaise);
        if (typeof defCfg?.browLidCoupling === 'number') setBrowLidCoupling(defCfg.browLidCoupling);
        if (defCfg?.dentalConfig) {
          setDentalConfig(
            clampDentalArchConfig(
              defCfg.dentalConfig,
              defCfg.mouthStyle || analysis.mouthStyle
            )
          );
        } else if (defCfg?.mouthStyle) {
          setDentalConfig(createDefaultDentalConfig(defCfg.mouthStyle));
        }
        if (defCfg?.mouthExpressiveConfig) {
          setMouthExpressiveConfig(clampMouthExpressiveConfig(defCfg.mouthExpressiveConfig));
        }
        if (defCfg?.emotionOcularMap) {
          const clean = sanitizeEmotionOcularMap(defCfg.emotionOcularMap);
          setCustomEmotionOcularMap(clean);
          setEmotionOcularMap(clean);
        }
        if (typeof defCfg?.emotionTransitionMs === 'number') {
          setEmotionTransitionMs(Math.max(0, Math.min(1000, defCfg.emotionTransitionMs)));
        }
        if (typeof defCfg?.avatarScale === 'number') {
          setAvatarScale(defCfg.avatarScale);
          setAvatarScaleInput(defCfg.avatarScale.toFixed(2));
        }
        if (typeof defCfg?.avatarOffsetY === 'number') setAvatarOffsetY(defCfg.avatarOffsetY);
        if (defCfg?.backdropMode) setBackdropMode(defCfg.backdropMode);
        if (defCfg?.customStageBgUrl !== undefined) {
          setCustomStageBgUrl(defCfg.customStageBgUrl ?? null);
        }
        if (typeof defCfg?.isolateSubjectCutout === 'boolean') {
          setIsolateSubjectCutout(defCfg.isolateSubjectCutout);
          isolateSubjectCutoutRef.current = defCfg.isolateSubjectCutout;
        }
        if (typeof defCfg?.autoExpression === 'boolean') setAutoExpression(defCfg.autoExpression);
        if (defCfg?.avatarExpression) setAvatarExpression(defCfg.avatarExpression);
        if (typeof defCfg?.avatarEmotionIntensity === 'number') {
          setAvatarEmotionIntensity(defCfg.avatarEmotionIntensity);
        }
        if (defCfg?.vfxMode) setVfxMode(defCfg.vfxMode);
        if (defCfg?.defaultLanguage) setDefaultLanguage(defCfg.defaultLanguage);
        if (defCfg?.ttsVoice) setTtsVoice(defCfg.ttsVoice);
        if (defCfg?.ttsStyle) setTtsStyle(defCfg.ttsStyle);
        if (typeof defCfg?.browserPitch === 'number') setBrowserPitch(defCfg.browserPitch);
        if (typeof defCfg?.browserRate === 'number') setBrowserRate(defCfg.browserRate);
        if (defCfg?.voiceTimbre) setVoiceTimbre(defCfg.voiceTimbre);
        if (typeof defCfg?.heartbeatEnabled === 'boolean') setHeartbeatEnabled(defCfg.heartbeatEnabled);
        if (typeof defCfg?.heartbeatBpm === 'number') setHeartbeatBpm(defCfg.heartbeatBpm);
        if (typeof defCfg?.gesturesEnabled === 'boolean') setGesturesEnabled(defCfg.gesturesEnabled);
        if (typeof defCfg?.gestureIntensity === 'number') setGestureIntensity(defCfg.gestureIntensity);
        if (typeof defCfg?.bodyMotionEnabled === 'boolean') setBodyMotionEnabled(defCfg.bodyMotionEnabled);
        if (defCfg?.bodyMotionMode) setBodyMotionMode(defCfg.bodyMotionMode);
        if (typeof defCfg?.bodyMotionIntensity === 'number') setBodyMotionIntensity(defCfg.bodyMotionIntensity);
        if (typeof defCfg?.subtitlesEnabled === 'boolean') setSubtitlesEnabled(defCfg.subtitlesEnabled);
        if (defCfg?.subtitleStyle) setSubtitleStyle(defCfg.subtitleStyle);
        if (defCfg?.bodyRig) setBodyRig(defCfg.bodyRig);
      }
    });
  }, []);

  useEffect(() => {
    avatarExpressionRef.current = avatarExpression;
  }, [avatarExpression]);

  useEffect(() => {
    avatarEmotionIntensityRef.current = avatarEmotionIntensity;
  }, [avatarEmotionIntensity]);

  useEffect(() => {
    autoExpressionRef.current = autoExpression;
  }, [autoExpression]);

  useEffect(() => {
    eyebrowRaiseRef.current = eyebrowRaise;
    standbyOcularVersionRef.current += 1;
  }, [eyebrowRaise]);

  useEffect(() => {
    browLidCouplingRef.current = browLidCoupling;
    standbyOcularVersionRef.current += 1;
  }, [browLidCoupling]);

  useEffect(() => {
    dentalConfigRef.current = dentalConfig;
    oralDebugVersionRef.current += 1;
    standbyOcularVersionRef.current += 1;
  }, [dentalConfig]);

  useEffect(() => {
    mouthExpressiveConfigRef.current = mouthExpressiveConfig;
    oralDebugVersionRef.current += 1;
    standbyOcularVersionRef.current += 1;
  }, [mouthExpressiveConfig]);

  useEffect(() => {
    oralDebugActiveRef.current = oralDebugActive;
    oralDebugVersionRef.current += 1;
  }, [oralDebugActive]);

  useEffect(() => {
    oralDebugAutoCycleRef.current = oralDebugAutoCycle;
    oralDebugVersionRef.current += 1;
  }, [oralDebugAutoCycle]);

  useEffect(() => {
    oralDebugParamsRef.current = oralDebugParams;
    oralDebugVersionRef.current += 1;
  }, [oralDebugParams]);

  useEffect(() => {
    setCustomEmotionOcularMap(emotionOcularMap);
    standbyOcularVersionRef.current += 1;
    const timer = window.setTimeout(() => {
      try {
        localStorage.setItem(EMOTION_OCULAR_STORAGE_KEY, JSON.stringify(emotionOcularMap));
      } catch {
        // Ignore storage quota errors
      }
    }, 200);
    return () => window.clearTimeout(timer);
  }, [emotionOcularMap]);

  useEffect(() => {
    emotionTransitionMsRef.current = emotionTransitionMs;
    standbyOcularVersionRef.current += 1;
    const timer = window.setTimeout(() => {
      try {
        localStorage.setItem(EMOTION_TRANSITION_STORAGE_KEY, String(emotionTransitionMs));
      } catch {
        // Ignore storage errors
      }
    }, 200);
    return () => window.clearTimeout(timer);
  }, [emotionTransitionMs]);

  useEffect(() => {
    avatarEmotionIntensityRef.current = avatarEmotionIntensity;
    standbyOcularVersionRef.current += 1;
  }, [avatarEmotionIntensity]);

  useEffect(() => {
    avatarScaleRef.current = avatarScale;
  }, [avatarScale]);

  useEffect(() => {
    avatarOffsetYRef.current = avatarOffsetY;
  }, [avatarOffsetY]);

  useEffect(() => {
    backdropModeRef.current = backdropMode;
  }, [backdropMode]);

  useEffect(() => {
    isolateSubjectCutoutRef.current = isolateSubjectCutout;
  }, [isolateSubjectCutout]);

  useEffect(() => {
    subtitlesEnabledRef.current = subtitlesEnabled;
  }, [subtitlesEnabled]);

  useEffect(() => {
    subtitleStyleRef.current = subtitleStyle;
  }, [subtitleStyle]);

  useEffect(() => {
    activeSubtitleRef.current = activeSubtitle;
  }, [activeSubtitle]);

  useEffect(() => {
    defaultLanguageRef.current = defaultLanguage;
  }, [defaultLanguage]);

  // Real-time speech-to-subtitle capture when Live Microphone + Captions are active
  useEffect(() => {
    if (!isLive || !micActive || audioMode !== 'microphone' || !subtitlesEnabled) {
      if (liveMicSubtitleTimerRef.current !== null) {
        window.clearTimeout(liveMicSubtitleTimerRef.current);
        liveMicSubtitleTimerRef.current = null;
      }
      return;
    }

    type BrowserSpeechRec = {
      continuous: boolean;
      interimResults: boolean;
      lang: string;
      onresult: ((ev: {
        resultIndex: number;
        results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }>;
      }) => void) | null;
      onerror: (() => void) | null;
      onend: (() => void) | null;
      start: () => void;
      stop: () => void;
    };
    const win = window as unknown as {
      SpeechRecognition?: new () => BrowserSpeechRec;
      webkitSpeechRecognition?: new () => BrowserSpeechRec;
    };
    const RecCtor = win.SpeechRecognition || win.webkitSpeechRecognition;
    if (!RecCtor) return;

    let stopped = false;
    const rec = new RecCtor();
    rec.continuous = true;
    rec.interimResults = true;
    rec.lang =
      defaultLanguage !== 'auto'
        ? defaultLanguage
        : typeof navigator !== 'undefined' && navigator.language
          ? navigator.language
          : 'zh-CN';

    rec.onresult = (event) => {
      if (stopped) return;
      let latestText = '';
      for (let i = Math.max(0, event.resultIndex); i < event.results.length; i++) {
        const piece = event.results[i]?.[0]?.transcript || '';
        if (piece) latestText += (latestText ? ' ' : '') + piece;
      }
      const formatted = formatLiveSubtitleWindow(latestText);
      if (formatted) {
        activeSubtitleRef.current = formatted;
        setActiveSubtitle(formatted);
        if (liveMicSubtitleTimerRef.current !== null) {
          window.clearTimeout(liveMicSubtitleTimerRef.current);
        }
        liveMicSubtitleTimerRef.current = window.setTimeout(() => {
          activeSubtitleRef.current = '';
          setActiveSubtitle('');
        }, 2400);
      }
    };

    rec.onerror = () => {
      // Non-fatal: audio lip-sync keeps running cleanly even if browser STT pauses
    };

    rec.onend = () => {
      if (!stopped && isLiveRef.current && audioModeRef.current === 'microphone' && subtitlesEnabledRef.current) {
        try {
          rec.start();
        } catch {
          // Ignore restart race
        }
      }
    };

    try {
      rec.start();
    } catch {
      // Ignore permission/busy error
    }

    return () => {
      stopped = true;
      if (liveMicSubtitleTimerRef.current !== null) {
        window.clearTimeout(liveMicSubtitleTimerRef.current);
        liveMicSubtitleTimerRef.current = null;
      }
      try {
        rec.onend = null;
        rec.stop();
      } catch {
        // Ignore stop errors
      }
    };
  }, [isLive, micActive, audioMode, subtitlesEnabled, defaultLanguage]);

  useEffect(() => {
    loopAudioRef.current = loopAudio;
    if (activeBufferSourceRef.current) {
      activeBufferSourceRef.current.loop = loopAudio;
    }
    if (loopAudio && playbackTimelineRef.current) {
      playbackTimelineRef.current.wasLooped = true;
    }
  }, [loopAudio]);

  useEffect(() => {
    voiceTimbreRef.current = voiceTimbre;
    timbreChainRef.current?.update(voiceTimbre);
    const timer = window.setTimeout(() => {
      try {
        localStorage.setItem('voxframe-voice-timbre', JSON.stringify(voiceTimbre));
      } catch {
        // Ignore storage errors
      }
    }, 200);
    return () => window.clearTimeout(timer);
  }, [voiceTimbre]);

  useEffect(() => {
    audioModeRef.current = audioMode;
  }, [audioMode]);

  useEffect(() => {
    micActiveRef.current = micActive;
  }, [micActive]);

  useEffect(() => {
    liveCallStatusRef.current = liveCallStatus;
  }, [liveCallStatus]);

  useEffect(() => {
    liveCallMutedRef.current = liveCallMuted;
    if (liveCallRecordGainRef.current) {
      liveCallRecordGainRef.current.gain.value = liveCallMuted ? 0 : 1;
    }
  }, [liveCallMuted]);

  const handleLandmarksChange = useCallback((next: FaceLandmarks) => {
    const prev = landmarksRef.current;
    if (
      next.leftEyeConfig !== prev.leftEyeConfig ||
      next.rightEyeConfig !== prev.rightEyeConfig
    ) {
      previewEyeInEditorRef.current = true;
      setPreviewEyeInEditor(true);
    }
    landmarksRef.current = next;
    standbyOcularVersionRef.current += 1;
    setLandmarks(next);
  }, []);
  return { handleLandmarksChange };
}

export type AfterRefSyncLogic = AfterUndoPlaybackLogic & ReturnType<typeof useRefSyncLogic>;
