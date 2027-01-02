// useProfileShapeHandlers: avatar profile and lip-sync shape import/export handlers
// Split from App.tsx (behaviour-preserving modularization). Statements moved
// verbatim in original relative order; former App locals arrive via the typed
// AppContext (ctx). Forward references to later logic modules read ctx.* at
// call time, matching the original closure over later declarations.

import { cloneLandmarks, clampEyebrowConfig, clampMouthPerspectiveConfig, clampMouthExpressiveConfig, DEFAULT_BIG_LAUGH_CONFIG, DEFAULT_O_PUCKER_CONFIG, DEFAULT_SPEECH_SKIN_CONFIG, persistDefaultAnchorId, removeAnchorConfig, clampGlassesConfig, getMouthPerspectiveConfig } from '../../core/anchorStorage';
import { clampDentalArchConfig, createDefaultDentalConfig } from '../../core/dentalConfig';
import { compressPortraitForStorage, upsertSavedPortrait } from '../../core/portraitStorage';
import { AVATAR_PRESETS } from '../../core/presets';
import { type SavedAnchorConfig } from '../../core/types';
import { buildDefaultBodyRigFromFace, buildCharacterDefaultAnimations } from '../../player/api/bodyRigEngine';
import { setCustomEmotionOcularMap } from '../../player/api/ocularExpression';
import { buildAvatarProfileJson, type ParseAvatarProfileResult, type LipSyncShapeJson, buildLipSyncShapeJson, LIPSYNC_SHAPE_FILENAME, saveCachedLipSyncShape, type ParseLipSyncShapeResult, applyMouthLandmarkSubset } from '../lib/avatarProfile';
import { sanitizeEmotionOcularMap } from '../lib/defaults';
import { useCallback, useEffect } from 'react';
import { getCharacterOverridesSnapshot, replaceCharacterOverrides } from '../../core/params/tuningStore';
import type { AfterPortraitAnchorHandlers } from './usePortraitAnchorHandlers';

export function useProfileShapeHandlers(appCtx: AfterPortraitAnchorHandlers) {
  const { selectedPresetId, setSelectedPresetId, portraitSrc, setPortraitSrc, analysis, setAnalysis, landmarks, setLandmarks, sensitivity, setSensitivity, setSensitivityInput, verticalSensitivity, setVerticalSensitivity, setVerticalSensitivityInput, horizontalSensitivity, setHorizontalSensitivity, setHorizontalSensitivityInput, teethBalance, setTeethBalance, teethGap, setTeethGap, smoothing, setSmoothing, mouthResponse, setMouthResponse, mouthDamping, setMouthDamping, visualLeadFrames, setVisualLeadFrames, setVisualLeadInput, avatarScale, setAvatarScale, setAvatarScaleInput, avatarOffsetY, setAvatarOffsetY, backdropMode, setBackdropMode, isolateSubjectCutout, setIsolateSubjectCutout, defaultLanguage, setDefaultLanguage, ttsVoice, setTtsVoice, ttsStyle, setTtsStyle, browserPitch, setBrowserPitch, browserRate, setBrowserRate, speechPlaybackSpeed, setSpeechPlaybackSpeed, voiceTimbre, setVoiceTimbre, avatarExpression, setAvatarExpression, avatarEmotionIntensity, setAvatarEmotionIntensity, autoExpression, setAutoExpression, eyebrowRaise, setEyebrowRaise, browLidCoupling, setBrowLidCoupling, dentalConfig, setDentalConfig, mouthExpressiveConfig, setMouthExpressiveConfig, emotionOcularMap, setEmotionOcularMap, emotionTransitionMs, setEmotionTransitionMs, subtitlesEnabled, setSubtitlesEnabled, subtitleStyle, setSubtitleStyle, setSavedAnchors, defaultAnchorId, setDefaultAnchorId, setActiveAnchorConfigId, anchorConfigName, setAnchorSaveNotice, savedPortraits, setSavedPortraits, activeSavedPortraitId, setActiveSavedPortraitId, portraitSaveName, setPortraitSaveName, heartbeatEnabled, setHeartbeatEnabled, heartbeatBpm, setHeartbeatBpm, gesturesEnabled, setGesturesEnabled, gestureIntensity, setGestureIntensity, bodyMotionEnabled, setBodyMotionEnabled, bodyMotionMode, setBodyMotionMode, bodyMotionIntensity, setBodyMotionIntensity, vfxMode, setVfxMode, customStageBgUrl, setCustomStageBgUrl, bodyRig, setBodyRig, characterAnimations, setCharacterAnimations, activeAnimationId, setActiveAnimationId, characterAnimationsRef, activeAnimationIdRef, bufferRef, subtitlesEnabledRef, subtitleStyleRef, defaultLanguageRef, landmarksRef, mouthStyleRef, sensitivityRef, verticalSensitivityRef, horizontalSensitivityRef, teethBalanceRef, teethGapRef, smoothingRef, mouthResponseRef, mouthDampingRef, visualLeadFramesRef, heartbeatEnabledRef, heartbeatBpmRef, gesturesEnabledRef, gestureIntensityRef, bodyMotionEnabledRef, bodyMotionModeRef, bodyMotionIntensityRef, vfxModeRef, bodyRigRef, bodySegCacheRef, avatarExpressionRef, avatarEmotionIntensityRef, autoExpressionRef, eyebrowRaiseRef, browLidCouplingRef, emotionTransitionMsRef, standbyOcularVersionRef, dentalConfigRef, mouthExpressiveConfigRef, oralDebugVersionRef, avatarScaleRef, avatarOffsetYRef, backdropModeRef, isolateSubjectCutoutRef, handleChangeMouthStyle, handleSaveAnchorConfig } = appCtx;

  // Guarantee complete character profile persistence (including custom portrait image) for landing switcher
  const handleQuickSaveFullProfile = async (name: string) => {
    let resolvedPortraitId = activeSavedPortraitId ?? undefined;
    if (selectedPresetId === 'custom' && portraitSrc && !resolvedPortraitId) {
      try {
        const { imageDataUrl, thumbnailDataUrl } = await compressPortraitForStorage(
          portraitSrc,
          1024
        );
        const portraitLabel =
          name.trim() || portraitSaveName.trim() || analysis.speciesOrLabel || 'Uploaded Portrait';
        const updatedPortraits = await upsertSavedPortrait(savedPortraits, {
          name: portraitLabel,
          imageDataUrl,
          thumbnailDataUrl,
          analysis: {
            ...analysis,
            landmarks: landmarksRef.current,
          },
        });
        setSavedPortraits(updatedPortraits);
        const savedEntry =
          updatedPortraits.find((p) => p.name === portraitLabel) ?? updatedPortraits[0];
        if (savedEntry) {
          resolvedPortraitId = savedEntry.id;
          setActiveSavedPortraitId(savedEntry.id);
          setPortraitSaveName(savedEntry.name);
        }
      } catch {
        // Proceed saving anchor config even if portrait storage quota is tight
      }
    }
    handleSaveAnchorConfig(name, {
      savedPortraitId: resolvedPortraitId,
      backdropMode,
      customStageBgUrl,
      isolateSubjectCutout,
    });
  };

  const handleApplySavedAnchor = (
    config: SavedAnchorConfig,
    noticeText?: string
  ) => {
    if (config.presetId === 'custom') {
      const matchedPortrait = config.savedPortraitId
        ? savedPortraits.find((p) => p.id === config.savedPortraitId)
        : undefined;
      if (matchedPortrait) {
        setSelectedPresetId('custom');
        setActiveSavedPortraitId(matchedPortrait.id);
        setPortraitSaveName(matchedPortrait.name);
        setPortraitSrc(matchedPortrait.imageDataUrl);
        if (matchedPortrait.analysis.suggestedVoice && !config.ttsVoice) {
          setTtsVoice(matchedPortrait.analysis.suggestedVoice);
        }
      }
    } else {
      const matchingPreset = AVATAR_PRESETS.find((p) => p.id === config.presetId);
      if (matchingPreset && selectedPresetId !== matchingPreset.id) {
        setSelectedPresetId(matchingPreset.id);
        setActiveSavedPortraitId(null);
        setPortraitSaveName('');
        setPortraitSrc(matchingPreset.imageUrl);
        if (!config.ttsVoice) {
          setTtsVoice(matchingPreset.analysis.suggestedVoice);
        }
      }
    }
    const cloned = cloneLandmarks(config.landmarks);
    if (config.eyebrowConfig && !cloned.eyebrowConfig) {
      cloned.eyebrowConfig = clampEyebrowConfig(config.eyebrowConfig);
    }
    if (config.mouthPerspective && !cloned.mouthPerspective) {
      cloned.mouthPerspective = clampMouthPerspectiveConfig(config.mouthPerspective);
    }
    setLandmarks(cloned);
    standbyOcularVersionRef.current += 1;
    setAnalysis((prev) => ({
      ...prev,
      subjectType: config.subjectType ?? prev.subjectType,
      mouthStyle: config.mouthStyle,
      speciesOrLabel: config.speciesOrLabel || prev.speciesOrLabel,
      landmarks: cloned,
    }));
    if (typeof config.sensitivity === 'number') {
      setSensitivity(config.sensitivity);
      setSensitivityInput(config.sensitivity.toFixed(2));
    }
    const nextVertSens =
      typeof config.verticalSensitivity === 'number' ? config.verticalSensitivity : 1.0;
    setVerticalSensitivity(nextVertSens);
    setVerticalSensitivityInput(nextVertSens.toFixed(2));
    const nextHorizSens =
      typeof config.horizontalSensitivity === 'number' ? config.horizontalSensitivity : 1.0;
    setHorizontalSensitivity(nextHorizSens);
    setHorizontalSensitivityInput(nextHorizSens.toFixed(2));
    if (typeof config.smoothing === 'number') {
      setSmoothing(config.smoothing);
    }
    if (typeof config.mouthResponse === 'number') {
      setMouthResponse(config.mouthResponse);
    }
    if (typeof config.mouthDamping === 'number') {
      setMouthDamping(config.mouthDamping);
    }
    if (typeof config.teethBalance === 'number') {
      setTeethBalance(config.teethBalance);
    }
    if (typeof config.teethGap === 'number') {
      setTeethGap(config.teethGap);
    }
    if (config.dentalConfig) {
      setDentalConfig(clampDentalArchConfig(config.dentalConfig, config.mouthStyle));
    } else {
      setDentalConfig(createDefaultDentalConfig(config.mouthStyle));
    }
    if (config.mouthExpressiveConfig) {
      setMouthExpressiveConfig(clampMouthExpressiveConfig(config.mouthExpressiveConfig));
    } else {
      setMouthExpressiveConfig({
        bigLaugh: { ...DEFAULT_BIG_LAUGH_CONFIG },
        oPucker: { ...DEFAULT_O_PUCKER_CONFIG },
        speechSkin: { ...DEFAULT_SPEECH_SKIN_CONFIG },
      });
    }
    if (typeof config.visualLeadFrames === 'number') {
      setVisualLeadFrames(config.visualLeadFrames);
      setVisualLeadInput(config.visualLeadFrames.toFixed(2));
    }
    if (typeof config.eyebrowRaise === 'number') {
      setEyebrowRaise(config.eyebrowRaise);
    }
    if (typeof config.browLidCoupling === 'number') {
      setBrowLidCoupling(config.browLidCoupling);
    }
    if (config.emotionOcularMap) {
      const clean = sanitizeEmotionOcularMap(config.emotionOcularMap);
      setCustomEmotionOcularMap(clean);
      setEmotionOcularMap(clean);
    }
    if (typeof config.emotionTransitionMs === 'number') {
      setEmotionTransitionMs(Math.max(0, Math.min(1000, config.emotionTransitionMs)));
    }
    if (typeof config.autoExpression === 'boolean') setAutoExpression(config.autoExpression);
    if (config.avatarExpression) setAvatarExpression(config.avatarExpression);
    if (typeof config.avatarEmotionIntensity === 'number') {
      setAvatarEmotionIntensity(config.avatarEmotionIntensity);
    }
    if (config.vfxMode) setVfxMode(config.vfxMode);
    if (config.defaultLanguage) setDefaultLanguage(config.defaultLanguage);
    if (config.ttsVoice) setTtsVoice(config.ttsVoice);
    if (config.ttsStyle) setTtsStyle(config.ttsStyle);
    if (typeof config.browserPitch === 'number') setBrowserPitch(config.browserPitch);
    if (typeof config.browserRate === 'number') setBrowserRate(config.browserRate);
    if (config.voiceTimbre) setVoiceTimbre(config.voiceTimbre);
    if (typeof config.heartbeatEnabled === 'boolean') setHeartbeatEnabled(config.heartbeatEnabled);
    if (typeof config.heartbeatBpm === 'number') setHeartbeatBpm(config.heartbeatBpm);
    if (typeof config.gesturesEnabled === 'boolean') setGesturesEnabled(config.gesturesEnabled);
    if (typeof config.gestureIntensity === 'number') setGestureIntensity(config.gestureIntensity);
    if (typeof config.bodyMotionEnabled === 'boolean') setBodyMotionEnabled(config.bodyMotionEnabled);
    if (config.bodyMotionMode) setBodyMotionMode(config.bodyMotionMode);
    if (typeof config.bodyMotionIntensity === 'number') setBodyMotionIntensity(config.bodyMotionIntensity);
    if (typeof config.subtitlesEnabled === 'boolean') setSubtitlesEnabled(config.subtitlesEnabled);
    if (config.subtitleStyle) setSubtitleStyle(config.subtitleStyle);
    if (config.bodyRig) setBodyRig(config.bodyRig);
    if (config.animations && config.animations.length > 0) {
      setCharacterAnimations(config.animations);
      characterAnimationsRef.current = config.animations;
    }
    if (config.activeAnimationId !== undefined) {
      setActiveAnimationId(config.activeAnimationId);
      activeAnimationIdRef.current = config.activeAnimationId;
    }
    if (typeof config.avatarScale === 'number') {
      avatarScaleRef.current = config.avatarScale;
      setAvatarScale(config.avatarScale);
      setAvatarScaleInput(config.avatarScale.toFixed(2));
    }
    if (typeof config.avatarOffsetY === 'number') {
      avatarOffsetYRef.current = config.avatarOffsetY;
      setAvatarOffsetY(config.avatarOffsetY);
    }
    if (config.backdropMode) {
      backdropModeRef.current = config.backdropMode;
      setBackdropMode(config.backdropMode);
    }
    if (config.customStageBgUrl !== undefined) {
      const nextBg = config.customStageBgUrl ?? null;
      setCustomStageBgUrl(nextBg);
      try {
        if (nextBg) localStorage.setItem('voxframe-custom-stage-bg', nextBg);
        else localStorage.removeItem('voxframe-custom-stage-bg');
      } catch {
        // Ignore storage errors
      }
    }
    if (typeof config.isolateSubjectCutout === 'boolean') {
      isolateSubjectCutoutRef.current = config.isolateSubjectCutout;
      setIsolateSubjectCutout(config.isolateSubjectCutout);
    }
    if (config.paramTuning) replaceCharacterOverrides(config.paramTuning);
    if (typeof config.speechPlaybackSpeed === 'number') {
      setSpeechPlaybackSpeed(
        config.speechPlaybackSpeed <= 0.375 ? 0.25 : config.speechPlaybackSpeed <= 0.75 ? 0.5 : 1.0
      );
    }
    setActiveAnchorConfigId(config.id);
    const msg = noticeText || `Loaded "${config.name}"`;
    setAnchorSaveNotice(msg);
    window.setTimeout(() => {
      setAnchorSaveNotice((curr) => (curr === msg ? null : curr));
    }, 2000);
  };

  const handleToggleDefaultAnchor = (config: SavedAnchorConfig) => {
    const nextId = defaultAnchorId === config.id ? null : config.id;
    setDefaultAnchorId(nextId);
    persistDefaultAnchorId(nextId);
    if (nextId) {
      handleApplySavedAnchor(config, `Set "${config.name}" as default`);
    } else {
      const msg = 'Cleared default avatar profile';
      setAnchorSaveNotice(msg);
      window.setTimeout(() => {
        setAnchorSaveNotice((curr) => (curr === msg ? null : curr));
      }, 2000);
    }
  };

  const handleDeleteSavedAnchor = (id: string) => {
    setSavedAnchors((prev) => removeAnchorConfig(prev, id));
    if (defaultAnchorId === id) {
      setDefaultAnchorId(null);
      persistDefaultAnchorId(null);
    }
  };

  const buildCurrentAvatarProfilePayload = (stripLargeBlobs = false) =>
    buildAvatarProfileJson(
      {
        name:
          anchorConfigName.trim() ||
          `${analysis.speciesOrLabel || 'Portrait'} Avatar`,
        presetId: selectedPresetId,
        subjectType: analysis.subjectType,
        speciesOrLabel: analysis.speciesOrLabel,
        mouthStyle: analysis.mouthStyle,
        landmarks,
        sensitivity,
        verticalSensitivity,
        horizontalSensitivity,
        smoothing,
        mouthResponse,
        mouthDamping,
        visualLeadFrames,
        teethBalance,
        teethGap,
        dentalConfig,
        mouthExpressiveConfig,
        eyebrowRaise,
        browLidCoupling,
        autoExpression,
        avatarExpression,
        avatarEmotionIntensity,
        emotionTransitionMs,
        emotionOcularMap,
        vfxMode,
        defaultLanguage,
        ttsVoice,
        ttsStyle,
        browserPitch,
        browserRate,
        voiceTimbre,
        avatarScale,
        avatarOffsetY,
        backdropMode,
        heartbeatEnabled,
        heartbeatBpm,
        gesturesEnabled,
        gestureIntensity,
        bodyMotionEnabled,
        bodyMotionMode,
        bodyMotionIntensity,
        subtitlesEnabled,
        subtitleStyle,
        bodyRig,
        animations: characterAnimations,
        activeAnimationId,
        paramTuning: getCharacterOverridesSnapshot(),
        speechPlaybackSpeed,
      },
      { stripLargeBlobs }
    );

  const handleExportAnchorJson = () => {
    const payload = buildCurrentAvatarProfilePayload(false);
    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'avatar.json';
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const applyParsedAvatarProfile = (
    res: Extract<ParseAvatarProfileResult, { ok: true }>,
    options?: { saveToLocalList?: boolean; customName?: string }
  ) => {
    const parsed = res.profile;
    const importedLm = cloneLandmarks(parsed.landmarks);
    if (parsed.eyebrowConfig && !importedLm.eyebrowConfig) {
      importedLm.eyebrowConfig = clampEyebrowConfig(parsed.eyebrowConfig);
    }
    if (parsed.glassesConfig && !importedLm.glassesConfig) {
      importedLm.glassesConfig = clampGlassesConfig(parsed.glassesConfig, importedLm);
    }
    if (parsed.mouthPerspective && !importedLm.mouthPerspective) {
      importedLm.mouthPerspective = clampMouthPerspectiveConfig(parsed.mouthPerspective);
    }

    // Immediate ref & state sync so current portrait updates cleanly on next frame
    landmarksRef.current = importedLm;
    setLandmarks(importedLm);
    standbyOcularVersionRef.current += 1;

    const nextMouthStyle = parsed.mouthStyle ?? analysis.mouthStyle;
    const nextSubjectType = parsed.subjectType ?? analysis.subjectType;
    const nextSpecies = parsed.speciesOrLabel ?? analysis.speciesOrLabel;
    mouthStyleRef.current = nextMouthStyle;
    oralDebugVersionRef.current += 1;

    setAnalysis((prev) => ({
      ...prev,
      subjectType: nextSubjectType,
      mouthStyle: nextMouthStyle,
      speciesOrLabel: nextSpecies,
      landmarks: importedLm,
    }));

    let nextDental = dentalConfig;
    if (parsed.dentalConfig) {
      nextDental = clampDentalArchConfig(parsed.dentalConfig, nextMouthStyle);
      dentalConfigRef.current = nextDental;
      setDentalConfig(nextDental);
    } else if (parsed.mouthStyle && parsed.mouthStyle !== analysis.mouthStyle) {
      nextDental = createDefaultDentalConfig(parsed.mouthStyle);
      dentalConfigRef.current = nextDental;
      setDentalConfig(nextDental);
    }

    if (typeof parsed.sensitivity === 'number') {
      sensitivityRef.current = parsed.sensitivity;
      setSensitivity(parsed.sensitivity);
      setSensitivityInput(parsed.sensitivity.toFixed(2));
    }
    if (typeof parsed.verticalSensitivity === 'number') {
      verticalSensitivityRef.current = parsed.verticalSensitivity;
      setVerticalSensitivity(parsed.verticalSensitivity);
      setVerticalSensitivityInput(parsed.verticalSensitivity.toFixed(2));
    }
    if (typeof parsed.horizontalSensitivity === 'number') {
      horizontalSensitivityRef.current = parsed.horizontalSensitivity;
      setHorizontalSensitivity(parsed.horizontalSensitivity);
      setHorizontalSensitivityInput(parsed.horizontalSensitivity.toFixed(2));
    }
    if (typeof parsed.smoothing === 'number') {
      smoothingRef.current = parsed.smoothing;
      setSmoothing(parsed.smoothing);
    }
    if (typeof parsed.mouthResponse === 'number') {
      mouthResponseRef.current = parsed.mouthResponse;
      setMouthResponse(parsed.mouthResponse);
    }
    if (typeof parsed.mouthDamping === 'number') {
      mouthDampingRef.current = parsed.mouthDamping;
      setMouthDamping(parsed.mouthDamping);
    }
    if (typeof parsed.teethBalance === 'number') {
      teethBalanceRef.current = parsed.teethBalance;
      setTeethBalance(parsed.teethBalance);
    }
    if (typeof parsed.teethGap === 'number') {
      teethGapRef.current = parsed.teethGap;
      setTeethGap(parsed.teethGap);
    }
    if (typeof parsed.visualLeadFrames === 'number') {
      visualLeadFramesRef.current = parsed.visualLeadFrames;
      setVisualLeadFrames(parsed.visualLeadFrames);
      setVisualLeadInput(parsed.visualLeadFrames.toFixed(2));
    }
    if (typeof parsed.eyebrowRaise === 'number') {
      eyebrowRaiseRef.current = parsed.eyebrowRaise;
      setEyebrowRaise(parsed.eyebrowRaise);
    }
    if (typeof parsed.browLidCoupling === 'number') {
      browLidCouplingRef.current = parsed.browLidCoupling;
      setBrowLidCoupling(parsed.browLidCoupling);
    }
    if (typeof parsed.avatarScale === 'number') {
      avatarScaleRef.current = parsed.avatarScale;
      setAvatarScale(parsed.avatarScale);
      setAvatarScaleInput(parsed.avatarScale.toFixed(2));
    }
    if (typeof parsed.avatarOffsetY === 'number') {
      avatarOffsetYRef.current = parsed.avatarOffsetY;
      setAvatarOffsetY(parsed.avatarOffsetY);
    }
    if (parsed.backdropMode) {
      backdropModeRef.current = parsed.backdropMode;
      setBackdropMode(parsed.backdropMode);
    }

    const cleanExpressive = parsed.mouthExpressiveConfig
      ? clampMouthExpressiveConfig(parsed.mouthExpressiveConfig)
      : undefined;
    if (cleanExpressive) {
      mouthExpressiveConfigRef.current = cleanExpressive;
      setMouthExpressiveConfig(cleanExpressive);
    }

    if (typeof parsed.autoExpression === 'boolean') {
      autoExpressionRef.current = parsed.autoExpression;
      setAutoExpression(parsed.autoExpression);
    }
    if (parsed.avatarExpression) {
      avatarExpressionRef.current = parsed.avatarExpression;
      setAvatarExpression(parsed.avatarExpression);
    }
    if (typeof parsed.avatarEmotionIntensity === 'number') {
      avatarEmotionIntensityRef.current = parsed.avatarEmotionIntensity;
      setAvatarEmotionIntensity(parsed.avatarEmotionIntensity);
    }
    if (typeof parsed.emotionTransitionMs === 'number') {
      emotionTransitionMsRef.current = parsed.emotionTransitionMs;
      setEmotionTransitionMs(parsed.emotionTransitionMs);
    }
    if (parsed.emotionOcularMap) {
      const cleanMap = sanitizeEmotionOcularMap(parsed.emotionOcularMap);
      setCustomEmotionOcularMap(cleanMap);
      setEmotionOcularMap(cleanMap);
    }
    if (parsed.vfxMode) {
      vfxModeRef.current = parsed.vfxMode;
      setVfxMode(parsed.vfxMode);
    }

    if (parsed.defaultLanguage) {
      defaultLanguageRef.current = parsed.defaultLanguage;
      setDefaultLanguage(parsed.defaultLanguage);
    }
    if (parsed.ttsVoice) setTtsVoice(parsed.ttsVoice);
    if (parsed.ttsStyle) setTtsStyle(parsed.ttsStyle);
    if (typeof parsed.browserPitch === 'number') setBrowserPitch(parsed.browserPitch);
    if (typeof parsed.browserRate === 'number') setBrowserRate(parsed.browserRate);
    if (parsed.voiceTimbre) {
      setVoiceTimbre(parsed.voiceTimbre);
      try {
        localStorage.setItem('voxframe-voice-timbre', JSON.stringify(parsed.voiceTimbre));
      } catch {
        // Ignore storage errors
      }
    }

    if (typeof parsed.heartbeatEnabled === 'boolean') {
      heartbeatEnabledRef.current = parsed.heartbeatEnabled;
      setHeartbeatEnabled(parsed.heartbeatEnabled);
    }
    if (typeof parsed.heartbeatBpm === 'number') {
      heartbeatBpmRef.current = parsed.heartbeatBpm;
      setHeartbeatBpm(parsed.heartbeatBpm);
    }
    if (typeof parsed.gesturesEnabled === 'boolean') {
      gesturesEnabledRef.current = parsed.gesturesEnabled;
      setGesturesEnabled(parsed.gesturesEnabled);
    }
    if (typeof parsed.gestureIntensity === 'number') {
      gestureIntensityRef.current = parsed.gestureIntensity;
      setGestureIntensity(parsed.gestureIntensity);
    }
    if (typeof parsed.bodyMotionEnabled === 'boolean') {
      bodyMotionEnabledRef.current = parsed.bodyMotionEnabled;
      setBodyMotionEnabled(parsed.bodyMotionEnabled);
    }
    if (parsed.bodyMotionMode) {
      bodyMotionModeRef.current = parsed.bodyMotionMode;
      setBodyMotionMode(parsed.bodyMotionMode);
    }
    if (typeof parsed.bodyMotionIntensity === 'number') {
      bodyMotionIntensityRef.current = parsed.bodyMotionIntensity;
      setBodyMotionIntensity(parsed.bodyMotionIntensity);
    }
    if (typeof parsed.subtitlesEnabled === 'boolean') {
      subtitlesEnabledRef.current = parsed.subtitlesEnabled;
      setSubtitlesEnabled(parsed.subtitlesEnabled);
    }
    if (parsed.subtitleStyle) {
      subtitleStyleRef.current = parsed.subtitleStyle;
      setSubtitleStyle(parsed.subtitleStyle);
    }

    const nextBodyRig = parsed.bodyRig ?? buildDefaultBodyRigFromFace(importedLm);
    bodyRigRef.current = nextBodyRig;
    bodySegCacheRef.current = null;
    setBodyRig(nextBodyRig);

    const nextAnimations =
      parsed.animations && parsed.animations.length > 0
        ? parsed.animations
        : buildCharacterDefaultAnimations(nextSubjectType, nextSpecies, nextMouthStyle);
    characterAnimationsRef.current = nextAnimations;
    setCharacterAnimations(nextAnimations);
    const nextActiveAnim = parsed.activeAnimationId ?? null;
    activeAnimationIdRef.current = nextActiveAnim;
    setActiveAnimationId(nextActiveAnim);

    if (parsed.paramTuning) replaceCharacterOverrides(parsed.paramTuning);
    if (typeof parsed.speechPlaybackSpeed === 'number') {
      setSpeechPlaybackSpeed(
        parsed.speechPlaybackSpeed <= 0.375 ? 0.25 : parsed.speechPlaybackSpeed <= 0.75 ? 0.5 : 1.0
      );
    }

    const shouldSave = options?.saveToLocalList ?? true;
    if (shouldSave) {
      const importedName =
        options?.customName?.trim() ||
        parsed.name ||
        `${nextSpecies} Avatar`;
      handleSaveAnchorConfig(importedName, {
        subjectType: nextSubjectType,
        speciesOrLabel: nextSpecies,
        mouthStyle: nextMouthStyle,
        landmarks: importedLm,
        sensitivity: parsed.sensitivity,
        smoothing: parsed.smoothing,
        mouthResponse: parsed.mouthResponse,
        mouthDamping: parsed.mouthDamping,
        teethBalance: parsed.teethBalance,
        teethGap: parsed.teethGap,
        dentalConfig: nextDental,
        mouthExpressiveConfig: cleanExpressive,
        mouthPerspective: getMouthPerspectiveConfig(importedLm),
        visualLeadFrames: parsed.visualLeadFrames,
        eyebrowRaise: parsed.eyebrowRaise,
        browLidCoupling: parsed.browLidCoupling,
        emotionOcularMap: parsed.emotionOcularMap,
        emotionTransitionMs: parsed.emotionTransitionMs,
        autoExpression: parsed.autoExpression,
        avatarExpression: parsed.avatarExpression,
        avatarEmotionIntensity: parsed.avatarEmotionIntensity,
        vfxMode: parsed.vfxMode,
        defaultLanguage: parsed.defaultLanguage,
        ttsVoice: parsed.ttsVoice,
        ttsStyle: parsed.ttsStyle,
        browserPitch: parsed.browserPitch,
        browserRate: parsed.browserRate,
        voiceTimbre: parsed.voiceTimbre,
        heartbeatEnabled: parsed.heartbeatEnabled,
        heartbeatBpm: parsed.heartbeatBpm,
        gesturesEnabled: parsed.gesturesEnabled,
        gestureIntensity: parsed.gestureIntensity,
        bodyMotionEnabled: parsed.bodyMotionEnabled,
        bodyMotionMode: parsed.bodyMotionMode,
        bodyMotionIntensity: parsed.bodyMotionIntensity,
        subtitlesEnabled: parsed.subtitlesEnabled,
        subtitleStyle: parsed.subtitleStyle,
        bodyRig: nextBodyRig,
        animations: nextAnimations,
        activeAnimationId: nextActiveAnim,
        avatarScale: parsed.avatarScale,
        avatarOffsetY: parsed.avatarOffsetY,
        backdropMode: parsed.backdropMode,
        paramTuning: parsed.paramTuning,
        speechPlaybackSpeed: parsed.speechPlaybackSpeed,
      });
    } else {
      const msg = `Applied avatar.json (${res.appliedGroups.join(', ')})`;
      setAnchorSaveNotice(msg);
      window.setTimeout(() => {
        setAnchorSaveNotice((curr) => (curr === msg ? null : curr));
      }, 2400);
    }
  };

  const handleDownloadCroppedSquareImage = () => {
    const prepared = bufferRef.current;
    if (!prepared) return;
    const url = prepared.buffer.toDataURL('image/png');
    const a = document.createElement('a');
    a.href = url;
    a.download = `${(portraitSaveName || analysis.speciesOrLabel || 'avatar').replace(/[^a-zA-Z0-9_-]+/g, '_')}-1x1-crop.png`;
    a.click();
  };

  const buildCurrentLipSyncShapePayload = useCallback((): LipSyncShapeJson => {
    return buildLipSyncShapeJson({
      name:
        (typeof anchorConfigName === 'string' && anchorConfigName.trim()) ||
        `${analysis.speciesOrLabel || 'Avatar'} LipSync Shape`,
      presetId: selectedPresetId,
      mouthStyle: analysis.mouthStyle,
      landmarks,
      sensitivity,
      verticalSensitivity,
      horizontalSensitivity,
      smoothing,
      mouthResponse,
      mouthDamping,
      visualLeadFrames,
      teethBalance,
      teethGap,
      dentalConfig,
      mouthExpressiveConfig,
    });
  }, [
    anchorConfigName,
    analysis.speciesOrLabel,
    analysis.mouthStyle,
    selectedPresetId,
    landmarks,
    sensitivity,
    verticalSensitivity,
    horizontalSensitivity,
    smoothing,
    mouthResponse,
    mouthDamping,
    visualLeadFrames,
    teethBalance,
    teethGap,
    dentalConfig,
    mouthExpressiveConfig,
  ]);

  const handleDownloadLipSyncShapeJson = useCallback(() => {
    const payload = buildCurrentLipSyncShapePayload();
    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = LIPSYNC_SHAPE_FILENAME;
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    saveCachedLipSyncShape(payload);
    const notice = `已导出并保存 ${LIPSYNC_SHAPE_FILENAME}`;
    setAnchorSaveNotice(notice);
    window.setTimeout(() => setAnchorSaveNotice((c) => (c === notice ? null : c)), 2400);
  }, [buildCurrentLipSyncShapePayload]);

  const applyParsedLipSyncShape = useCallback(
    (res: Extract<ParseLipSyncShapeResult, { ok: true }>) => {
      const shape = res.shape;
      if (shape.mouthStyle && shape.mouthStyle !== analysis.mouthStyle) {
        handleChangeMouthStyle(shape.mouthStyle);
      }
      if (shape.mouthLandmarks) {
        setLandmarks((prev) => {
          const updated = applyMouthLandmarkSubset(prev, shape.mouthLandmarks!);
          landmarksRef.current = updated;
          standbyOcularVersionRef.current += 1;
          return updated;
        });
      }
      if (shape.mouthPerspective) {
        setLandmarks((prev) => {
          const updated = { ...prev, mouthPerspective: shape.mouthPerspective };
          landmarksRef.current = updated;
          return updated;
        });
      }
      if (shape.throatConfig) {
        setLandmarks((prev) => {
          const updated = { ...prev, throatConfig: shape.throatConfig };
          landmarksRef.current = updated;
          return updated;
        });
      }
      if (shape.lipSync) {
        const ls = shape.lipSync;
        if (typeof ls.sensitivity === 'number') {
          sensitivityRef.current = ls.sensitivity;
          setSensitivity(ls.sensitivity);
          setSensitivityInput(ls.sensitivity.toFixed(2));
        }
        if (typeof ls.verticalSensitivity === 'number') {
          verticalSensitivityRef.current = ls.verticalSensitivity;
          setVerticalSensitivity(ls.verticalSensitivity);
          setVerticalSensitivityInput(ls.verticalSensitivity.toFixed(2));
        }
        if (typeof ls.horizontalSensitivity === 'number') {
          horizontalSensitivityRef.current = ls.horizontalSensitivity;
          setHorizontalSensitivity(ls.horizontalSensitivity);
          setHorizontalSensitivityInput(ls.horizontalSensitivity.toFixed(2));
        }
        if (typeof ls.smoothing === 'number') {
          smoothingRef.current = ls.smoothing;
          setSmoothing(ls.smoothing);
        }
        if (typeof ls.mouthResponse === 'number') {
          mouthResponseRef.current = ls.mouthResponse;
          setMouthResponse(ls.mouthResponse);
        }
        if (typeof ls.mouthDamping === 'number') {
          mouthDampingRef.current = ls.mouthDamping;
          setMouthDamping(ls.mouthDamping);
        }
        if (typeof ls.visualLeadFrames === 'number') {
          visualLeadFramesRef.current = ls.visualLeadFrames;
          setVisualLeadFrames(ls.visualLeadFrames);
          setVisualLeadInput(ls.visualLeadFrames.toFixed(2));
        }
        if (typeof ls.teethBalance === 'number') {
          teethBalanceRef.current = ls.teethBalance;
          setTeethBalance(ls.teethBalance);
        }
        if (typeof ls.teethGap === 'number') {
          teethGapRef.current = ls.teethGap;
          setTeethGap(ls.teethGap);
        }
      }
      if (shape.dentalConfig) {
        dentalConfigRef.current = shape.dentalConfig;
        oralDebugVersionRef.current += 1;
        setDentalConfig(shape.dentalConfig);
      }
      if (shape.mouthExpressiveConfig) {
        mouthExpressiveConfigRef.current = shape.mouthExpressiveConfig;
        oralDebugVersionRef.current += 1;
        setMouthExpressiveConfig(shape.mouthExpressiveConfig);
      }
      saveCachedLipSyncShape(buildCurrentLipSyncShapePayload());
      const notice = `已应用 ${LIPSYNC_SHAPE_FILENAME}（${res.appliedGroups.join('、')}）`;
      setAnchorSaveNotice(notice);
      window.setTimeout(() => setAnchorSaveNotice((c) => (c === notice ? null : c)), 2600);
    },
    [analysis.mouthStyle, handleChangeMouthStyle, buildCurrentLipSyncShapePayload]
  );

  const handleResetLipSyncShapeToDefault = useCallback(() => {
    const defaultMouth = clampMouthExpressiveConfig({});
    const defaultDental = createDefaultDentalConfig(analysis.mouthStyle);
    mouthExpressiveConfigRef.current = defaultMouth;
    dentalConfigRef.current = defaultDental;
    oralDebugVersionRef.current += 1;
    standbyOcularVersionRef.current += 1;
    setMouthExpressiveConfig(defaultMouth);
    setDentalConfig(defaultDental);
    setLandmarks((prev) => {
      if (!prev.upperLipExtra && !prev.lowerLipExtra) return prev;
      const { upperLipExtra: _u, lowerLipExtra: _l, ...rest } = prev;
      landmarksRef.current = rest;
      return rest;
    });
    setAnchorSaveNotice('已将口型与齿列重置为标准预设');
    window.setTimeout(() => setAnchorSaveNotice((c) => (c?.includes('重置') ? null : c)), 2200);
  }, [analysis.mouthStyle]);

  // Debounced auto-save of current lipsyn_shape configuration to local storage
  useEffect(() => {
    const timer = window.setTimeout(() => {
      try {
        const payload = buildCurrentLipSyncShapePayload();
        saveCachedLipSyncShape(payload);
      } catch {
        // Ignore storage errors
      }
    }, 450);
    return () => window.clearTimeout(timer);
  }, [
    buildCurrentLipSyncShapePayload,
    mouthExpressiveConfig,
    dentalConfig,
    sensitivity,
    verticalSensitivity,
    horizontalSensitivity,
    smoothing,
    mouthResponse,
    mouthDamping,
    visualLeadFrames,
    teethBalance,
    teethGap,
    analysis.mouthStyle,
    landmarks,
  ]);
  return { handleQuickSaveFullProfile, handleApplySavedAnchor, handleToggleDefaultAnchor, handleDeleteSavedAnchor, buildCurrentAvatarProfilePayload, handleExportAnchorJson, applyParsedAvatarProfile, handleDownloadCroppedSquareImage, buildCurrentLipSyncShapePayload, handleDownloadLipSyncShapeJson, applyParsedLipSyncShape, handleResetLipSyncShapeToDefault };
}

export type AfterProfileShapeHandlers = AfterPortraitAnchorHandlers & ReturnType<typeof useProfileShapeHandlers>;
