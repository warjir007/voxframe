// useProfileAutosaveLogic: every parameter edit autosaves into the current
// Avatar profile (SavedAnchorConfig in localStorage), debounced, with no
// manual save step. The save itself reuses handleSaveAnchorConfig with
// saveToCurrentProfile, so the autosaved profile is byte-for-byte the same
// shape a manual save produces (anchors, oral/dental/expressive configs,
// voice, body rig, animations, parameter-registry tuning, playback speed).
//
// Loop / cross-profile safety:
// - A fingerprint of the parameter set is compared with the last saved
//   fingerprint; identical state never re-saves (the save's own state
//   writes therefore cannot retrigger it).
// - When the profile identity changes (preset / photo / applied profile /
//   first load), a short hydration grace window re-baselines the
//   fingerprint instead of saving, so applying a profile never writes the
//   previous profile's parameters into the newly selected one.
// - Runtime-driven values (current expression / emotion intensity, which
//   Live and emotion cues write continuously) do not trigger autosave;
//   they are still captured whenever a real parameter edit saves.
// - Pending edits flush immediately on pagehide / tab-hidden.
import { useEffect, useRef, useState } from 'react';
import {
  getCharacterOverridesSnapshot,
  subscribeTuning,
} from '../../core/params/tuningStore';
import type { AfterProfileShapeHandlers } from '../../editor/hooks/useProfileShapeHandlers';

export const PROFILE_AUTOSAVE_DEBOUNCE_MS = 600;
export const PROFILE_AUTOSAVE_HYDRATION_GRACE_MS = 900;

/** Stable fingerprint of a parameter bag (key order independent). */
export function profileParamsFingerprint(params: unknown): string {
  const seen = new WeakSet<object>();
  return JSON.stringify(params, (_key, value: unknown) => {
    if (value && typeof value === 'object') {
      if (seen.has(value as object)) return undefined;
      seen.add(value as object);
      if (!Array.isArray(value)) {
        const sorted: Record<string, unknown> = {};
        for (const k of Object.keys(value as Record<string, unknown>).sort()) {
          sorted[k] = (value as Record<string, unknown>)[k];
        }
        return sorted;
      }
    }
    return value;
  }) ?? '';
}

export function useProfileAutosaveLogic(appCtx: AfterProfileShapeHandlers) {
  const {
    selectedPresetId, activeSavedPortraitId, activeAnchorConfigId,
    analysis, landmarks,
    sensitivity, verticalSensitivity, horizontalSensitivity, smoothing,
    mouthResponse, mouthDamping, teethBalance, teethGap, visualLeadFrames,
    dentalConfig, mouthExpressiveConfig, eyebrowRaise, browLidCoupling,
    emotionOcularMap, emotionTransitionMs, autoExpression, vfxMode,
    defaultLanguage, ttsVoice, ttsStyle, browserPitch, browserRate,
    speechPlaybackSpeed, voiceTimbre,
    heartbeatEnabled, heartbeatBpm, gesturesEnabled, gestureIntensity,
    bodyMotionEnabled, bodyMotionMode, bodyMotionIntensity,
    subtitlesEnabled, subtitleStyle, bodyRig, characterAnimations,
    activeAnimationId, avatarScale, avatarOffsetY, backdropMode,
    customStageBgUrl, isolateSubjectCutout,
    handleSaveAnchorConfig,
  } = appCtx;

  const [tuningVersion, setTuningVersion] = useState(0);
  useEffect(() => subscribeTuning(() => setTuningVersion((v) => v + 1)), []);

  const identity = `${selectedPresetId}|${activeSavedPortraitId ?? ''}|${activeAnchorConfigId ?? ''}`;
  const identityRef = useRef<string | null>(null);
  const baselineRef = useRef<string | null>(null);
  const graceUntilRef = useRef(0);
  const timerRef = useRef<number | null>(null);
  const dirtyRef = useRef(false);
  const saveRef = useRef<() => void>(() => {});

  const buildParams = () => ({
    subjectType: analysis.subjectType,
    speciesOrLabel: analysis.speciesOrLabel,
    mouthStyle: analysis.mouthStyle,
    landmarks,
    sensitivity, verticalSensitivity, horizontalSensitivity, smoothing,
    mouthResponse, mouthDamping, teethBalance, teethGap, visualLeadFrames,
    dentalConfig, mouthExpressiveConfig, eyebrowRaise, browLidCoupling,
    emotionOcularMap, emotionTransitionMs, autoExpression, vfxMode,
    defaultLanguage, ttsVoice, ttsStyle, browserPitch, browserRate,
    speechPlaybackSpeed, voiceTimbre,
    heartbeatEnabled, heartbeatBpm, gesturesEnabled, gestureIntensity,
    bodyMotionEnabled, bodyMotionMode, bodyMotionIntensity,
    subtitlesEnabled, subtitleStyle, bodyRig, characterAnimations,
    activeAnimationId, avatarScale, avatarOffsetY, backdropMode,
    // Background image can be a large data URL; length + tail is enough
    // to detect a change without hashing megabytes on every edit.
    customStageBg: customStageBgUrl
      ? `${customStageBgUrl.length}:${customStageBgUrl.slice(-64)}`
      : null,
    isolateSubjectCutout,
    paramTuning: getCharacterOverridesSnapshot(),
  });
  const buildParamsRef = useRef(buildParams);
  buildParamsRef.current = buildParams;

  saveRef.current = () => {
    const fingerprint = profileParamsFingerprint(buildParamsRef.current());
    if (fingerprint === baselineRef.current) {
      dirtyRef.current = false;
      return;
    }
    baselineRef.current = fingerprint;
    dirtyRef.current = false;
    handleSaveAnchorConfig(undefined, {
      saveToCurrentProfile: true,
      autosave: true,
    });
  };

  useEffect(() => {
    if (identityRef.current !== identity) {
      // First mount or profile/preset/photo switch: re-baseline after the
      // hydration grace window instead of saving applied values back.
      identityRef.current = identity;
      baselineRef.current = null;
      dirtyRef.current = false;
      graceUntilRef.current = Date.now() + PROFILE_AUTOSAVE_HYDRATION_GRACE_MS;
    }
    if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    const graceLeft = graceUntilRef.current - Date.now();
    if (baselineRef.current === null || graceLeft > 0) {
      timerRef.current = window.setTimeout(() => {
        timerRef.current = null;
        baselineRef.current = profileParamsFingerprint(buildParamsRef.current());
        dirtyRef.current = false;
      }, Math.max(graceLeft, 0) + 50);
      return;
    }
    dirtyRef.current = true;
    timerRef.current = window.setTimeout(() => {
      timerRef.current = null;
      saveRef.current();
    }, PROFILE_AUTOSAVE_DEBOUNCE_MS);
  }, [
    identity, tuningVersion, analysis, landmarks,
    sensitivity, verticalSensitivity, horizontalSensitivity, smoothing,
    mouthResponse, mouthDamping, teethBalance, teethGap, visualLeadFrames,
    dentalConfig, mouthExpressiveConfig, eyebrowRaise, browLidCoupling,
    emotionOcularMap, emotionTransitionMs, autoExpression, vfxMode,
    defaultLanguage, ttsVoice, ttsStyle, browserPitch, browserRate,
    speechPlaybackSpeed, voiceTimbre,
    heartbeatEnabled, heartbeatBpm, gesturesEnabled, gestureIntensity,
    bodyMotionEnabled, bodyMotionMode, bodyMotionIntensity,
    subtitlesEnabled, subtitleStyle, bodyRig, characterAnimations,
    activeAnimationId, avatarScale, avatarOffsetY, backdropMode,
    customStageBgUrl, isolateSubjectCutout,
  ]);

  // Flush a pending edit when the page is hidden/closed so the last change
  // is never lost inside the debounce window.
  useEffect(() => {
    const flush = () => {
      if (!dirtyRef.current) return;
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
        timerRef.current = null;
      }
      saveRef.current();
    };
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') flush();
    };
    window.addEventListener('pagehide', flush);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.removeEventListener('pagehide', flush);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, []);

  return { profileAutosaveEnabled: true as const };
}

export type AfterProfileAutosaveLogic = AfterProfileShapeHandlers &
  ReturnType<typeof useProfileAutosaveLogic>;
