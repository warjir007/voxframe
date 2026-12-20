// usePerformanceLiveState: performance, emotion, subtitle, live-call and chat state
// Split from App.tsx (behaviour-preserving modularization). Statements moved
// verbatim in original relative order; former App locals arrive via the typed
// AppContext (ctx). Forward references to later logic modules read ctx.* at
// call time, matching the original closure over later declarations.

import { clampMouthExpressiveConfig, DEFAULT_BIG_LAUGH_CONFIG, DEFAULT_O_PUCKER_CONFIG, DEFAULT_SPEECH_SKIN_CONFIG } from '../../core/anchorStorage';
import { clampDentalArchConfig, createDefaultDentalConfig } from '../../core/dentalConfig';
import { EMOTION_OCULAR_STORAGE_KEY, EMOTION_TRANSITION_STORAGE_KEY } from '../../core/options';
import { type OralDebugPoseParams, DEFAULT_ORAL_DEBUG_POSE } from '../../core/oralPresets';
import { type AvatarExpression, type DentalArchConfig, type MouthExpressiveConfig, type EmotionOcularConfigMap, type SearchSource, type AvatarChatMessage, type SyncExportResult, type SavedAnchorConfig, type SavedPortrait, type BodyMotionMode, type AvatarVfxMode } from '../../core/types';
import { sanitizeEmotionOcularMap } from '../../editor/lib/defaults';
import { setCustomEmotionOcularMap, serializeEmotionOcularConfigJson } from '../../player/api/ocularExpression';
import { type SubtitleStyle, type SubtitleSchedule } from '../../player/api/subtitleEngine';
import { useState, useRef } from 'react';
import type { AfterPlayerConfigState } from './usePlayerConfigState';

export function usePerformanceLiveState(appCtx: AfterPlayerConfigState) {
  const { initialSetup, hasPresetDefaultAnchor } = appCtx;

  // Audio file upload state
  const [audioFileName, setAudioFileName] = useState<string | null>(null);

  const [audioFileUrl, setAudioFileUrl] = useState<string | null>(null);

  // Recording & PiP state
  const [isRecording, setIsRecording] = useState(false);

  const [recordingSec, setRecordingSec] = useState(0);

  const [recordedClipUrl, setRecordedClipUrl] = useState<string | null>(null);

  const [recordedClipMime, setRecordedClipMime] = useState<string>('video/mp4');

  const [recordedClipExt, setRecordedClipExt] = useState<'mp4' | 'webm'>('mp4');

  const [isConvertingRecording, setIsConvertingRecording] = useState(false);

  const [videoShareNotice, setVideoShareNotice] = useState<string | null>(null);

  const [isPipActive, setIsPipActive] = useState(false);

  // Expression & Subtitles state
  const [avatarExpression, setAvatarExpression] = useState<AvatarExpression>('neutral');

  const [avatarEmotionIntensity, setAvatarEmotionIntensity] = useState<number>(0.6);

  const [autoExpression, setAutoExpression] = useState(true);

  const [eyebrowRaise, setEyebrowRaise] = useState<number>(() =>
    typeof initialSetup.defaultConfig?.eyebrowRaise === 'number'
      ? initialSetup.defaultConfig.eyebrowRaise
      : 0
  );

  const [browLidCoupling, setBrowLidCoupling] = useState<number>(() =>
    typeof initialSetup.defaultConfig?.browLidCoupling === 'number'
      ? initialSetup.defaultConfig.browLidCoupling
      : 1.0
  );

  const [dentalConfig, setDentalConfig] = useState<DentalArchConfig>(() => {
    const initialMouthStyle =
      hasPresetDefaultAnchor && initialSetup.defaultConfig
        ? initialSetup.defaultConfig.mouthStyle
        : initialSetup.preset.analysis.mouthStyle;
    return initialSetup.defaultConfig?.dentalConfig
      ? clampDentalArchConfig(initialSetup.defaultConfig.dentalConfig, initialMouthStyle)
      : createDefaultDentalConfig(initialMouthStyle);
  });

  const [mouthExpressiveConfig, setMouthExpressiveConfig] = useState<MouthExpressiveConfig>(() =>
    initialSetup.defaultConfig?.mouthExpressiveConfig
      ? clampMouthExpressiveConfig(initialSetup.defaultConfig.mouthExpressiveConfig)
      : {
          bigLaugh: { ...DEFAULT_BIG_LAUGH_CONFIG },
          oPucker: { ...DEFAULT_O_PUCKER_CONFIG },
          speechSkin: { ...DEFAULT_SPEECH_SKIN_CONFIG },
        }
  );

  const [oralDebugActive, setOralDebugActive] = useState(false);

  const [oralDebugAutoCycle, setOralDebugAutoCycle] = useState(false);

  const [oralDebugParams, setOralDebugParams] = useState<OralDebugPoseParams>(
    DEFAULT_ORAL_DEBUG_POSE
  );

  const [emotionOcularMap, setEmotionOcularMap] = useState<EmotionOcularConfigMap>(() => {
    let loaded: EmotionOcularConfigMap = {};
    if (initialSetup.defaultConfig?.emotionOcularMap) {
      loaded = sanitizeEmotionOcularMap(initialSetup.defaultConfig.emotionOcularMap);
    } else {
      try {
        const raw = localStorage.getItem(EMOTION_OCULAR_STORAGE_KEY);
        if (raw) {
          loaded = sanitizeEmotionOcularMap(JSON.parse(raw));
        }
      } catch {
        // Ignore storage errors
      }
    }
    setCustomEmotionOcularMap(loaded);
    return loaded;
  });

  const [emotionTransitionMs, setEmotionTransitionMs] = useState<number>(() => {
    if (typeof initialSetup.defaultConfig?.emotionTransitionMs === 'number') {
      return Math.max(0, Math.min(1000, initialSetup.defaultConfig.emotionTransitionMs));
    }
    try {
      const raw = localStorage.getItem(EMOTION_TRANSITION_STORAGE_KEY);
      if (raw !== null) {
        const parsed = Number(raw);
        if (Number.isFinite(parsed)) {
          return Math.max(0, Math.min(1000, parsed));
        }
      }
    } catch {
      // Ignore storage errors
    }
    return 500;
  });

  const [configEmotionId, setConfigEmotionId] = useState<AvatarExpression>('happy');

  const [previewEmotionMappingOnStage, setPreviewEmotionMappingOnStage] = useState<boolean>(true);

  const [showEmotionJsonAiPanel, setShowEmotionJsonAiPanel] = useState<boolean>(false);

  const [showEmotionRealismAdvanced, setShowEmotionRealismAdvanced] = useState<boolean>(true);

  const [emotionJsonText, setEmotionJsonText] = useState<string>(() =>
    serializeEmotionOcularConfigJson({}, 320, true)
  );

  const [emotionJsonError, setEmotionJsonError] = useState<string | null>(null);

  const [emotionJsonNotice, setEmotionJsonNotice] = useState<string | null>(null);

  const [emotionAiContext, setEmotionAiContext] = useState<string>('');

  const [emotionAiRule, setEmotionAiRule] = useState<string>('');

  const [emotionAiScope, setEmotionAiScope] = useState<'core' | 'all'>('core');

  const [emotionAiSummary, setEmotionAiSummary] = useState<string | null>(null);

  const [isGeneratingEmotionJson, setIsGeneratingEmotionJson] = useState<boolean>(false);

  const [copiedRules, setCopiedRules] = useState<boolean>(false);

  const [showPromptPreview, setShowPromptPreview] = useState<boolean>(false);

  const emotionJsonFileInputRef = useRef<HTMLInputElement | null>(null);

  const [subtitlesEnabled, setSubtitlesEnabled] = useState(true);

  const [subtitleStyle, setSubtitleStyle] = useState<SubtitleStyle>('classic');

  const [activeSubtitle, setActiveSubtitle] = useState('');

  const [uploadedSubtitleSchedule, setUploadedSubtitleSchedule] =
    useState<SubtitleSchedule | null>(null);

  const [isTranscribingSubtitles, setIsTranscribingSubtitles] = useState(false);

  const [subtitleGenError, setSubtitleGenError] = useState<string | null>(null);

  // Live Audio Call & Type-to-Talk Chat with Avatar state
  const [liveCallStatus, setLiveCallStatus] = useState<'idle' | 'connecting' | 'connected'>('idle');

  const [liveCallMuted, setLiveCallMuted] = useState(false);

  const [liveCallError, setLiveCallError] = useState<string | null>(null);

  const [networkPingMs, setNetworkPingMs] = useState<number>(35);

  const [isNetworkDegraded, setIsNetworkDegraded] = useState<boolean>(false);

  const networkPingMsRef = useRef<number>(35);

  const isNetworkDegradedRef = useRef<boolean>(false);

  const [liveCallSearchingQuery, setLiveCallSearchingQuery] = useState<string | null>(null);

  const [liveCallSources, setLiveCallSources] = useState<SearchSource[]>([]);

  const [avatarSentences, setAvatarSentences] = useState<string[]>([]);

  const [liveCallTextInput, setLiveCallTextInput] = useState('');

  const [cameraActive, setCameraActive] = useState(false);

  const [cameraFacing, setCameraFacing] = useState<'user' | 'environment'>('user');

  const [cameraError, setCameraError] = useState<string | null>(null);

  const [webSearchEnabled, setWebSearchEnabled] = useState(true);

  const [chatMessages, setChatMessages] = useState<AvatarChatMessage[]>([]);

  const [chatInput, setChatInput] = useState('');

  const [isChatThinking, setIsChatThinking] = useState(false);

  const [chatError, setChatError] = useState<string | null>(null);

  const [chatVoiceMode, setChatVoiceMode] = useState<'auto' | 'browser'>('auto');

  const chatScrollRef = useRef<HTMLDivElement | null>(null);

  const subtitleClearTimerRef = useRef<number | null>(null);

  // Deterministic 25fps CFR Export + 16kHz Mono + Segmented Overlap + Sync Check
  const [audioOffsetSec, setAudioOffsetSec] = useState(0);

  const [segmentFrames, setSegmentFrames] = useState(75);

  const [overlapFrames, setOverlapFrames] = useState(10);

  const [hasExportableAudio, setHasExportableAudio] = useState(false);

  const [isSyncExporting, setIsSyncExporting] = useState(false);

  const [syncExportProgress, setSyncExportProgress] = useState<string | null>(null);

  const [syncExportError, setSyncExportError] = useState<string | null>(null);

  const [syncExportResult, setSyncExportResult] = useState<SyncExportResult | null>(null);

  const [isCheckingSync, setIsCheckingSync] = useState(false);

  // Saved facial anchor profiles & saved uploaded portraits
  const [savedAnchors, setSavedAnchors] = useState<SavedAnchorConfig[]>(
    () => initialSetup.savedAnchors
  );

  const [defaultAnchorId, setDefaultAnchorId] = useState<string | null>(
    () => initialSetup.defaultAnchorId
  );

  const [activeAnchorConfigId, setActiveAnchorConfigId] = useState<string | null>(
    () => initialSetup.defaultConfig?.id ?? null
  );

  const activeAnchorConfig = savedAnchors.find((c) => c.id === activeAnchorConfigId);

  const [anchorConfigName, setAnchorConfigName] = useState('');

  const [anchorSaveNotice, setAnchorSaveNotice] = useState<string | null>(null);

  const [studioInspectorTab, setStudioInspectorTab] = useState<
    'voice' | 'cast' | 'oral' | 'performance' | 'export'
  >('voice');

  const [showSavedAnchors, setShowSavedAnchors] = useState(false);

  const [showVoiceTimbre, setShowVoiceTimbre] = useState(false);

  const [showAvatarProfileModal, setShowAvatarProfileModal] = useState(false);

  const [avatarProfileModalTab, setAvatarProfileModalTab] = useState<
    'overview' | 'prompt' | 'import'
  >('overview');

  const anchorImportInputRef = useRef<HTMLInputElement | null>(null);

  const [savedPortraits, setSavedPortraits] = useState<SavedPortrait[]>([]);

  const [activeSavedPortraitId, setActiveSavedPortraitId] = useState<string | null>(null);

  const [portraitSaveName, setPortraitSaveName] = useState('');

  const [portraitSaveNotice, setPortraitSaveNotice] = useState<string | null>(null);

  const [isSavingPortrait, setIsSavingPortrait] = useState(false);

  // Heartbeat & Sentence-Synced Gesture/Pose + Optional Body/Limb Motion state
  const [heartbeatEnabled, setHeartbeatEnabled] = useState(true);

  const [heartbeatBpm, setHeartbeatBpm] = useState(72);

  const [gesturesEnabled, setGesturesEnabled] = useState(true);

  const [gestureIntensity, setGestureIntensity] = useState(1.0);

  const [bodyMotionEnabled, setBodyMotionEnabled] = useState(false);

  const [bodyMotionMode, setBodyMotionMode] = useState<BodyMotionMode>('tentacles');

  const [bodyMotionIntensity, setBodyMotionIntensity] = useState(1.0);

  const [vfxMode, setVfxMode] = useState<AvatarVfxMode>('auto-emotion');

  // Custom stage background image & modal border transparency
  const [customStageBgUrl, setCustomStageBgUrl] = useState<string | null>(() => {
    if (initialSetup.defaultConfig?.customStageBgUrl !== undefined) {
      return initialSetup.defaultConfig.customStageBgUrl ?? null;
    }
    try {
      return localStorage.getItem('voxframe-custom-stage-bg');
    } catch {
      return null;
    }
  });

  const customBgImgRef = useRef<HTMLImageElement | null>(null);

  const [modalBorderTransparency, setModalBorderTransparency] = useState<number>(() => {
    try {
      const saved = localStorage.getItem('voxframe-modal-border-transparency');
      if (saved !== null) {
        const n = Number(saved);
        if (Number.isFinite(n)) return Math.max(0, Math.min(1, n));
      }
    } catch {}
    return 0.15;
  });
  return { audioFileName, setAudioFileName, audioFileUrl, setAudioFileUrl, isRecording, setIsRecording, recordingSec, setRecordingSec, recordedClipUrl, setRecordedClipUrl, recordedClipMime, setRecordedClipMime, recordedClipExt, setRecordedClipExt, isConvertingRecording, setIsConvertingRecording, videoShareNotice, setVideoShareNotice, isPipActive, setIsPipActive, avatarExpression, setAvatarExpression, avatarEmotionIntensity, setAvatarEmotionIntensity, autoExpression, setAutoExpression, eyebrowRaise, setEyebrowRaise, browLidCoupling, setBrowLidCoupling, dentalConfig, setDentalConfig, mouthExpressiveConfig, setMouthExpressiveConfig, oralDebugActive, setOralDebugActive, oralDebugAutoCycle, setOralDebugAutoCycle, oralDebugParams, setOralDebugParams, emotionOcularMap, setEmotionOcularMap, emotionTransitionMs, setEmotionTransitionMs, configEmotionId, setConfigEmotionId, previewEmotionMappingOnStage, setPreviewEmotionMappingOnStage, showEmotionJsonAiPanel, setShowEmotionJsonAiPanel, showEmotionRealismAdvanced, setShowEmotionRealismAdvanced, emotionJsonText, setEmotionJsonText, emotionJsonError, setEmotionJsonError, emotionJsonNotice, setEmotionJsonNotice, emotionAiContext, setEmotionAiContext, emotionAiRule, setEmotionAiRule, emotionAiScope, setEmotionAiScope, emotionAiSummary, setEmotionAiSummary, isGeneratingEmotionJson, setIsGeneratingEmotionJson, copiedRules, setCopiedRules, showPromptPreview, setShowPromptPreview, emotionJsonFileInputRef, subtitlesEnabled, setSubtitlesEnabled, subtitleStyle, setSubtitleStyle, activeSubtitle, setActiveSubtitle, uploadedSubtitleSchedule, setUploadedSubtitleSchedule, isTranscribingSubtitles, setIsTranscribingSubtitles, subtitleGenError, setSubtitleGenError, liveCallStatus, setLiveCallStatus, liveCallMuted, setLiveCallMuted, liveCallError, setLiveCallError, networkPingMs, setNetworkPingMs, isNetworkDegraded, setIsNetworkDegraded, networkPingMsRef, isNetworkDegradedRef, liveCallSearchingQuery, setLiveCallSearchingQuery, liveCallSources, setLiveCallSources, avatarSentences, setAvatarSentences, liveCallTextInput, setLiveCallTextInput, cameraActive, setCameraActive, cameraFacing, setCameraFacing, cameraError, setCameraError, webSearchEnabled, setWebSearchEnabled, chatMessages, setChatMessages, chatInput, setChatInput, isChatThinking, setIsChatThinking, chatError, setChatError, chatVoiceMode, setChatVoiceMode, chatScrollRef, subtitleClearTimerRef, audioOffsetSec, setAudioOffsetSec, segmentFrames, setSegmentFrames, overlapFrames, setOverlapFrames, hasExportableAudio, setHasExportableAudio, isSyncExporting, setIsSyncExporting, syncExportProgress, setSyncExportProgress, syncExportError, setSyncExportError, syncExportResult, setSyncExportResult, isCheckingSync, setIsCheckingSync, savedAnchors, setSavedAnchors, defaultAnchorId, setDefaultAnchorId, activeAnchorConfigId, setActiveAnchorConfigId, activeAnchorConfig, anchorConfigName, setAnchorConfigName, anchorSaveNotice, setAnchorSaveNotice, studioInspectorTab, setStudioInspectorTab, showSavedAnchors, setShowSavedAnchors, showVoiceTimbre, setShowVoiceTimbre, showAvatarProfileModal, setShowAvatarProfileModal, avatarProfileModalTab, setAvatarProfileModalTab, anchorImportInputRef, savedPortraits, setSavedPortraits, activeSavedPortraitId, setActiveSavedPortraitId, portraitSaveName, setPortraitSaveName, portraitSaveNotice, setPortraitSaveNotice, isSavingPortrait, setIsSavingPortrait, heartbeatEnabled, setHeartbeatEnabled, heartbeatBpm, setHeartbeatBpm, gesturesEnabled, setGesturesEnabled, gestureIntensity, setGestureIntensity, bodyMotionEnabled, setBodyMotionEnabled, bodyMotionMode, setBodyMotionMode, bodyMotionIntensity, setBodyMotionIntensity, vfxMode, setVfxMode, customStageBgUrl, setCustomStageBgUrl, customBgImgRef, modalBorderTransparency, setModalBorderTransparency };
}

export type AfterPerformanceLiveState = AfterPlayerConfigState & ReturnType<typeof usePerformanceLiveState>;
