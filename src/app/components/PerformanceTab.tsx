// Performance & Rig tab: expressions, VFX, physiology, 2D body IK and limb motion.
// Split from App.tsx (behaviour-preserving modularization); JSX moved verbatim,
// former App locals arrive as props.
import { type Dispatch, type SetStateAction } from 'react';
import { type AnchorOrganTab } from '../../lib/anchorTransforms';
import {
  buildDefaultBodyRigFromFace,
  deriveDefaultArmpitPoint,
  deriveDefaultUpperArmEdgePoint,
} from '../../lib/bodyRigEngine';
import { INTENT_LABELS } from '../../lib/gestureEngine';
import {
  type AvatarExpression,
  type AvatarVfxMode,
  type BodyMotionMode,
  type BodyRigState,
  type EmotionOcularConfigMap,
  type ExternalMotionDriveFrame,
  type EyebrowConfig,
  type EyeMotionConfig,
  type EyeMotionPresetId,
  type FaceAnalysisResult,
  type FaceLandmarks,
  type GestureIntent,
  type RigAnimationClip,
} from '../../types';
import { ALL_EXPRESSION_OPTIONS } from '../options';
import {
  Code2,
  Download,
  Film,
  Hand,
  HeartPulse,
  Pause,
  PersonStanding,
  Play,
  RefreshCw,
  Smile,
  Sparkles,
  Square,
  Trash2,
  Upload,
  Waves,
} from 'lucide-react';
import { EmotionOcularPanel } from './EmotionOcularPanel';
import { BrowEyeMotionPanel } from './BrowEyeMotionPanel';

export interface PerformanceTabProps {
  activeAnimationId: string | null;
  activeGestureLabelRef: { current: HTMLParagraphElement | null | null };
  analysis: FaceAnalysisResult;
  animationLoopMode: boolean;
  applyEmotionOcularJsonText: (rawText: string, mode?: 'merge' | 'replace') => any;
  autoExpression: boolean;
  avatarEmotionIntensityRef: { current: number };
  avatarExpression: AvatarExpression;
  avatarExpressionRef: { current: AvatarExpression };
  avatarScale: number;
  bodyMotionEnabled: boolean;
  bodyMotionIntensity: number;
  bodyMotionMode: BodyMotionMode;
  bodyRig: BodyRigState;
  bodyRigNotice: string | null;
  browLidCoupling: number;
  characterAnimations: RigAnimationClip[];
  chatVoiceMode: 'auto' | 'browser';
  configEmotionId: AvatarExpression;
  copiedRules: boolean;
  customStageBgUrl: string | null;
  editingAnchors: boolean;
  emotionAiContext: string;
  emotionAiRule: string;
  emotionAiScope: 'core' | 'all';
  emotionAiSummary: string | null;
  emotionJsonError: string | null;
  emotionJsonFileInputRef: { current: HTMLInputElement | null | null };
  emotionJsonNotice: string | null;
  emotionJsonText: string;
  emotionOcularMap: EmotionOcularConfigMap;
  emotionTransitionMs: number;
  externalDriveError: string | null;
  externalDriveFrame: ExternalMotionDriveFrame | null;
  externalDriveJson: any;
  eyebrowRaise: number;
  gestureIntensity: number;
  gesturesEnabled: boolean;
  handleApplyExternalDriveJson: () => any;
  handleApplyEyeMotionPreset: (presetId: EyeMotionPresetId) => any;
  handleCopyPromptRules: () => any;
  handleDetectBodyRig: () => any;
  handleEmotionOcularJsonFile: (file: File) => any;
  handleExportBodyRigJson: () => any;
  handleExportEmotionOcularJson: () => any;
  handleGenerateEmotionOcularWithAi: () => any;
  handleResetEyeMotionConfig: () => any;
  handleUpdateEyeMotionConfig: (patch: Partial<EyeMotionConfig>) => any;
  handleUpdateEyebrowConfig: (patch: Partial<EyebrowConfig>) => any;
  heartbeatBpm: number;
  heartbeatEnabled: boolean;
  isDetectingBodyRig: boolean;
  isGeneratingEmotionJson: boolean;
  isLive: boolean;
  isPlayingGeneratedAudio: boolean;
  landmarks: FaceLandmarks;
  lastEmotionUpdateTimeRef: { current: number };
  liveBpmTextRef: { current: HTMLSpanElement | null | null };
  manualGestureOverride: GestureIntent | null;
  modalBorderTransparency: number;
  previewEmotionMappingOnStage: boolean;
  setActiveAnimationId: Dispatch<SetStateAction<string | null>>;
  setAnalyzeError: Dispatch<SetStateAction<string | null>>;
  setAnchorEditTarget: Dispatch<SetStateAction<'face' | 'body'>>;
  setAnchorOrganTab: Dispatch<SetStateAction<AnchorOrganTab>>;
  setAnimationLoopMode: Dispatch<SetStateAction<boolean>>;
  setAutoExpression: Dispatch<SetStateAction<boolean>>;
  setAvatarEmotionIntensity: Dispatch<SetStateAction<number>>;
  setAvatarExpression: Dispatch<SetStateAction<AvatarExpression>>;
  setAvatarScale: Dispatch<SetStateAction<number>>;
  setAvatarScaleInput: Dispatch<SetStateAction<string>>;
  setBodyMotionEnabled: Dispatch<SetStateAction<boolean>>;
  setBodyMotionIntensity: Dispatch<SetStateAction<number>>;
  setBodyMotionMode: Dispatch<SetStateAction<BodyMotionMode>>;
  setBodyRig: Dispatch<SetStateAction<BodyRigState>>;
  setBrowLidCoupling: Dispatch<SetStateAction<number>>;
  setConfigEmotionId: Dispatch<SetStateAction<AvatarExpression>>;
  setCustomStageBgUrl: Dispatch<SetStateAction<string | null>>;
  setEditingAnchors: Dispatch<SetStateAction<boolean>>;
  setEmotionAiContext: Dispatch<SetStateAction<string>>;
  setEmotionAiRule: Dispatch<SetStateAction<string>>;
  setEmotionAiScope: Dispatch<SetStateAction<'core' | 'all'>>;
  setEmotionJsonError: Dispatch<SetStateAction<string | null>>;
  setEmotionJsonNotice: Dispatch<SetStateAction<string | null>>;
  setEmotionJsonText: Dispatch<SetStateAction<string>>;
  setEmotionOcularMap: Dispatch<SetStateAction<EmotionOcularConfigMap>>;
  setEmotionTransitionMs: Dispatch<SetStateAction<number>>;
  setExternalDriveFrame: Dispatch<SetStateAction<ExternalMotionDriveFrame | null>>;
  setExternalDriveJson: Dispatch<SetStateAction<any>>;
  setEyebrowRaise: Dispatch<SetStateAction<number>>;
  setGestureIntensity: Dispatch<SetStateAction<number>>;
  setGesturesEnabled: Dispatch<SetStateAction<boolean>>;
  setHandAnchorStudioSide: Dispatch<SetStateAction<'left' | 'right'>>;
  setHeartbeatBpm: Dispatch<SetStateAction<number>>;
  setHeartbeatEnabled: Dispatch<SetStateAction<boolean>>;
  setManualGestureOverride: Dispatch<SetStateAction<GestureIntent | null>>;
  setModalBorderTransparency: Dispatch<SetStateAction<number>>;
  setPreviewEmotionMappingOnStage: Dispatch<SetStateAction<boolean>>;
  setSelectedAnchorKey: Dispatch<SetStateAction<string | null>>;
  setShowBodySkeleton: Dispatch<SetStateAction<boolean>>;
  setShowEmotionJsonAiPanel: Dispatch<SetStateAction<boolean>>;
  setShowEmotionRealismAdvanced: Dispatch<SetStateAction<boolean>>;
  setShowExternalDrivePanel: Dispatch<SetStateAction<boolean>>;
  setShowHandAnchorStudio: Dispatch<SetStateAction<boolean>>;
  setShowMotionStudio: Dispatch<SetStateAction<boolean>>;
  setShowPromptPreview: Dispatch<SetStateAction<boolean>>;
  setVfxMode: Dispatch<SetStateAction<AvatarVfxMode>>;
  showBodySkeleton: boolean;
  showEmotionJsonAiPanel: boolean;
  showEmotionRealismAdvanced: boolean;
  showExternalDrivePanel: boolean;
  showPromptPreview: boolean;
  speakTextWithAvatar: (text: string, options?: {
      browserOnly?: boolean;
      label?: string;
      expressionFallback?: AvatarExpression;
      onNotice?: (msg: string | null) => void;
    }) => any;
  standbyOcularVersionRef: { current: number };
  stopGeneratedAudioPlayback: () => any;
  targetEmotionIntensityRef: { current: number };
  ttsText: any;
  vfxMode: AvatarVfxMode;
}

export function PerformanceTab(props: PerformanceTabProps) {
  const {
    activeAnimationId, activeGestureLabelRef, analysis, animationLoopMode,
    applyEmotionOcularJsonText, autoExpression, avatarEmotionIntensityRef, avatarExpression,
    avatarExpressionRef, avatarScale, bodyMotionEnabled, bodyMotionIntensity,
    bodyMotionMode, bodyRig, bodyRigNotice, browLidCoupling,
    characterAnimations, chatVoiceMode, configEmotionId, copiedRules,
    customStageBgUrl, editingAnchors, emotionAiContext, emotionAiRule,
    emotionAiScope, emotionAiSummary, emotionJsonError, emotionJsonFileInputRef,
    emotionJsonNotice, emotionJsonText, emotionOcularMap, emotionTransitionMs,
    externalDriveError, externalDriveFrame, externalDriveJson, eyebrowRaise,
    gestureIntensity, gesturesEnabled, handleApplyExternalDriveJson, handleApplyEyeMotionPreset,
    handleCopyPromptRules, handleDetectBodyRig, handleEmotionOcularJsonFile, handleExportBodyRigJson,
    handleExportEmotionOcularJson, handleGenerateEmotionOcularWithAi, handleResetEyeMotionConfig, handleUpdateEyeMotionConfig,
    handleUpdateEyebrowConfig, heartbeatBpm, heartbeatEnabled, isDetectingBodyRig,
    isGeneratingEmotionJson, isLive, isPlayingGeneratedAudio, landmarks,
    lastEmotionUpdateTimeRef, liveBpmTextRef, manualGestureOverride, modalBorderTransparency,
    previewEmotionMappingOnStage, setActiveAnimationId, setAnalyzeError, setAnchorEditTarget,
    setAnchorOrganTab, setAnimationLoopMode, setAutoExpression, setAvatarEmotionIntensity,
    setAvatarExpression, setAvatarScale, setAvatarScaleInput, setBodyMotionEnabled,
    setBodyMotionIntensity, setBodyMotionMode, setBodyRig, setBrowLidCoupling,
    setConfigEmotionId, setCustomStageBgUrl, setEditingAnchors, setEmotionAiContext,
    setEmotionAiRule, setEmotionAiScope, setEmotionJsonError, setEmotionJsonNotice,
    setEmotionJsonText, setEmotionOcularMap, setEmotionTransitionMs, setExternalDriveFrame,
    setExternalDriveJson, setEyebrowRaise, setGestureIntensity, setGesturesEnabled,
    setHandAnchorStudioSide, setHeartbeatBpm, setHeartbeatEnabled, setManualGestureOverride,
    setModalBorderTransparency, setPreviewEmotionMappingOnStage, setSelectedAnchorKey, setShowBodySkeleton,
    setShowEmotionJsonAiPanel, setShowEmotionRealismAdvanced, setShowExternalDrivePanel, setShowHandAnchorStudio,
    setShowMotionStudio, setShowPromptPreview, setVfxMode, showBodySkeleton,
    showEmotionJsonAiPanel, showEmotionRealismAdvanced, showExternalDrivePanel, showPromptPreview,
    speakTextWithAvatar, standbyOcularVersionRef, stopGeneratedAudioPlayback, targetEmotionIntensityRef,
    ttsText, vfxMode,
  } = props;
  return (
    <div className="divide-y divide-slate-100 p-4 sm:p-5">
      {/* Group A: Facial Expression & Eyebrow Raise */}
      <div className="pb-5">
          <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
            <span className="flex items-center gap-1.5 text-xs font-semibold text-slate-800">
              <Smile className="h-3.5 w-3.5 text-blue-600" />
              Facial Expression
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => {
                  stopGeneratedAudioPlayback();
                  const testText = ttsText.trim() || `Hello! This is a live performance test for ${analysis.speciesOrLabel || 'my avatar'}.`;
                  void speakTextWithAvatar(testText, {
                    browserOnly: chatVoiceMode === 'browser',
                    label: 'Performance Test',
                    onNotice: setAnalyzeError,
                  }).catch(() => {});
                }}
                className="inline-flex items-center gap-1 rounded-md bg-blue-600 px-2.5 py-1 text-[11px] font-medium text-white hover:bg-blue-700 cursor-pointer whitespace-nowrap"
              >
                <Play className="h-3 w-3 fill-current" />
                {isPlayingGeneratedAudio ? 'Replay' : 'Test Voice'}
              </button>
              {isPlayingGeneratedAudio && (
                <button
                  type="button"
                  onClick={stopGeneratedAudioPlayback}
                  className="inline-flex items-center gap-1 rounded-md border border-red-200 bg-white px-2 py-1 text-[11px] font-medium text-red-700 hover:bg-red-50 cursor-pointer whitespace-nowrap"
                >
                  <Square className="h-3 w-3 fill-current" />
                  Stop
                </button>
              )}
              <button
                type="button"
                onClick={() => setAutoExpression((prev) => !prev)}
                className={`rounded-md px-2.5 py-1 text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
                  autoExpression
                    ? 'bg-emerald-600 text-white'
                    : 'border border-slate-200 bg-white text-slate-600 hover:bg-slate-100'
                }`}
                title="Automatically adapt facial expression to dialogue emotion"
              >
                Auto {autoExpression ? 'On' : 'Off'}
              </button>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4 lg:grid-cols-4">
            {(() => {
              const combinedExpressionOptions = [
                ...ALL_EXPRESSION_OPTIONS,
                ...Object.keys(emotionOcularMap)
                  .filter((k) => !ALL_EXPRESSION_OPTIONS.some((o) => o.id === k))
                  .map((k) => ({ id: k as AvatarExpression, label: k.charAt(0).toUpperCase() + k.slice(1), zh: undefined as string | undefined })),
              ];
              return combinedExpressionOptions.map((expr) => (
                <button
                  key={expr.id}
                  type="button"
                  onClick={() => {
                    setAutoExpression(false);
                    setAvatarExpression(expr.id);
                    avatarExpressionRef.current = expr.id;
                    targetEmotionIntensityRef.current = 0.85;
                    avatarEmotionIntensityRef.current = 0.85;
                    setAvatarEmotionIntensity(0.85);
                    lastEmotionUpdateTimeRef.current = performance.now();
                    setConfigEmotionId(expr.id);
                  }}
                  className={`rounded-lg px-2.5 py-1.5 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                    avatarExpression === expr.id
                      ? 'bg-blue-600 text-white'
                      : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  {expr.label}
                  {expr.zh ? ` ${expr.zh}` : ''}
                </button>
              ));
            })()}
          </div>

          {/* Emotion -> Pupil Offset & Eyelid Closure Independent Mapping */}
          <EmotionOcularPanel
    analysis={analysis}
    applyEmotionOcularJsonText={applyEmotionOcularJsonText}
    avatarExpressionRef={avatarExpressionRef}
    browLidCoupling={browLidCoupling}
    configEmotionId={configEmotionId}
    copiedRules={copiedRules}
    emotionAiContext={emotionAiContext}
    emotionAiRule={emotionAiRule}
    emotionAiScope={emotionAiScope}
    emotionAiSummary={emotionAiSummary}
    emotionJsonError={emotionJsonError}
    emotionJsonFileInputRef={emotionJsonFileInputRef}
    emotionJsonNotice={emotionJsonNotice}
    emotionJsonText={emotionJsonText}
    emotionOcularMap={emotionOcularMap}
    emotionTransitionMs={emotionTransitionMs}
    handleCopyPromptRules={handleCopyPromptRules}
    handleEmotionOcularJsonFile={handleEmotionOcularJsonFile}
    handleExportEmotionOcularJson={handleExportEmotionOcularJson}
    handleGenerateEmotionOcularWithAi={handleGenerateEmotionOcularWithAi}
    isGeneratingEmotionJson={isGeneratingEmotionJson}
    landmarks={landmarks}
    previewEmotionMappingOnStage={previewEmotionMappingOnStage}
    setAutoExpression={setAutoExpression}
    setAvatarExpression={setAvatarExpression}
    setConfigEmotionId={setConfigEmotionId}
    setEmotionAiContext={setEmotionAiContext}
    setEmotionAiRule={setEmotionAiRule}
    setEmotionAiScope={setEmotionAiScope}
    setEmotionJsonError={setEmotionJsonError}
    setEmotionJsonNotice={setEmotionJsonNotice}
    setEmotionJsonText={setEmotionJsonText}
    setEmotionOcularMap={setEmotionOcularMap}
    setEmotionTransitionMs={setEmotionTransitionMs}
    setPreviewEmotionMappingOnStage={setPreviewEmotionMappingOnStage}
    setShowEmotionJsonAiPanel={setShowEmotionJsonAiPanel}
    setShowEmotionRealismAdvanced={setShowEmotionRealismAdvanced}
    setShowPromptPreview={setShowPromptPreview}
    showEmotionJsonAiPanel={showEmotionJsonAiPanel}
    showEmotionRealismAdvanced={showEmotionRealismAdvanced}
    showPromptPreview={showPromptPreview}
    standbyOcularVersionRef={standbyOcularVersionRef}
    />

          <div className="mt-3.5 space-y-3 border-t border-slate-100 pt-3.5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <label
                  htmlFor="eyebrow-raise"
                  className="text-xs font-medium text-slate-800 whitespace-nowrap"
                >
                  Eyebrow Height (眉毛高低)
                </label>
                <p className="text-[11px] text-slate-500">
                  -100% furrow ↔ Auto ↔ +100% lift · coupled with upper eyelid
                </p>
              </div>
              <div className="flex flex-1 min-w-[190px] max-w-xs items-center gap-2.5">
                <input
                  id="eyebrow-raise"
                  type="range"
                  min={-1}
                  max={1}
                  step={0.05}
                  value={eyebrowRaise}
                  onChange={(e) => setEyebrowRaise(Number(e.target.value))}
                  className="h-1.5 flex-1 cursor-pointer accent-purple-600"
                  title="Manually override eyebrow height (-1 = furrow down, 0 = auto emotion height, +1 = lift up)"
                />
                <span className="w-12 text-right font-mono text-xs tabular-nums text-slate-700">
                  {Math.abs(eyebrowRaise) <= 0.005
                    ? 'Auto'
                    : `${eyebrowRaise > 0 ? '+' : ''}${Math.round(eyebrowRaise * 100)}%`}
                </span>
                {Math.abs(eyebrowRaise) > 0.005 && (
                  <button
                    type="button"
                    onClick={() => setEyebrowRaise(0)}
                    className="rounded-md border border-slate-200 bg-white px-2 py-0.5 text-[11px] font-medium text-slate-600 hover:bg-slate-100 cursor-pointer whitespace-nowrap"
                    title="Return brow height to automatic emotion control"
                  >
                    Reset
                  </button>
                )}
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <label
                  htmlFor="brow-lid-coupling"
                  className="text-xs font-medium text-slate-800 whitespace-nowrap"
                >
                  Brow-Lid Muscle Coupling (眉眼肌肉联动)
                </label>
                <p className="text-[11px] text-slate-500">
                  Supraorbital &amp; upper eyelid linkage intensity
                </p>
              </div>
              <div className="flex flex-1 min-w-[190px] max-w-xs items-center gap-2.5">
                <input
                  id="brow-lid-coupling"
                  type="range"
                  min={0}
                  max={2}
                  step={0.05}
                  value={browLidCoupling}
                  onChange={(e) => setBrowLidCoupling(Number(e.target.value))}
                  className="h-1.5 flex-1 cursor-pointer accent-purple-600"
                  title="Controls how strongly eyebrow lift & furrow move upper eyelid crease, aperture, and squint"
                />
                <span className="w-12 text-right font-mono text-xs tabular-nums text-slate-700">
                  {Math.round(browLidCoupling * 100)}%
                </span>
                {Math.abs(browLidCoupling - 1.0) > 0.02 && (
                  <button
                    type="button"
                    onClick={() => setBrowLidCoupling(1.0)}
                    className="rounded-md border border-slate-200 bg-white px-2 py-0.5 text-[11px] font-medium text-slate-600 hover:bg-slate-100 cursor-pointer whitespace-nowrap"
                    title="Reset brow-eyelid linkage strength to natural 100%"
                  >
                    Reset
                  </button>
                )}
              </div>
            </div>

            <BrowEyeMotionPanel
    handleApplyEyeMotionPreset={handleApplyEyeMotionPreset}
    handleResetEyeMotionConfig={handleResetEyeMotionConfig}
    handleUpdateEyeMotionConfig={handleUpdateEyeMotionConfig}
    handleUpdateEyebrowConfig={handleUpdateEyebrowConfig}
    landmarks={landmarks}
    />
          </div>

          <div className="mt-3.5 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-3.5">
            <div>
              <div className="flex items-center gap-1.5">
                <label
                  htmlFor="performance-avatar-scale"
                  className="text-xs font-medium text-slate-800 whitespace-nowrap"
                >
                  Dwarf &amp; Stature (身形缩放)
                </label>
                {avatarScale < 0.99 && (
                  <span className="rounded bg-indigo-50 px-1.5 py-0.5 text-[10px] font-semibold text-indigo-700">
                    Dwarf ({Math.round(avatarScale * 100)}%)
                  </span>
                )}
              </div>
              <p className="text-[11px] text-slate-500">
                Scale avatar into miniature dwarf proportions
              </p>
            </div>
            <div className="flex flex-1 min-w-[200px] sm:min-w-[220px] max-w-sm flex-col gap-2">
              <div className="grid grid-cols-2 sm:flex sm:items-center gap-1.5">
                {[
                  { s: 1.0, l: '100%' },
                  { s: 0.65, l: '65% 矮人' },
                  { s: 0.45, l: '45% 袖珍' },
                  { s: 1.15, l: '115% 特写' },
                ].map((p) => (
                  <button
                    key={p.s}
                    type="button"
                    onClick={() => {
                      setAvatarScale(p.s);
                      setAvatarScaleInput(p.s.toFixed(2));
                    }}
                    className={`flex-1 min-h-[32px] sm:min-h-0 rounded px-1.5 py-1 sm:py-0.5 text-center text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
                      Math.abs(avatarScale - p.s) < 0.02
                        ? 'bg-indigo-600 text-white'
                        : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    {p.l}
                  </button>
                ))}
              </div>
              <div className="flex items-center gap-2">
                <input
                  id="performance-avatar-scale"
                  type="range"
                  min={0.35}
                  max={1.3}
                  step={0.05}
                  value={avatarScale}
                  onChange={(e) => {
                    const s = Math.round(Number(e.target.value) * 100) / 100;
                    setAvatarScale(s);
                    setAvatarScaleInput(s.toFixed(2));
                  }}
                  className="h-1.5 flex-1 cursor-pointer accent-indigo-600"
                  title="Scale avatar down into dwarf or enlarge"
                />
                <span className="w-12 text-right font-mono text-xs tabular-nums text-slate-700">
                  {Math.round(avatarScale * 100)}%
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* Group B: Scene VFX Overlay */}
        <div className="py-5">
          <div className="mb-2.5 flex items-center justify-between gap-2">
            <span className="flex items-center gap-1.5 text-xs font-semibold text-slate-800">
              <Sparkles className="h-3.5 w-3.5 text-blue-600" />
              Special Effects (VFX)
            </span>
            <span className="text-[11px] font-medium text-slate-500">
              {vfxMode === 'auto-emotion'
                ? `Auto (${avatarExpression})`
                : vfxMode}
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-1.5 text-xs">
            {(
              [
                { id: 'none', label: 'None' },
                { id: 'auto-emotion', label: 'Auto Match' },
                { id: 'hearts', label: 'Hearts' },
                { id: 'blush-glow', label: 'Blush' },
                { id: 'anger-vein', label: 'Anger Vein' },
                { id: 'teardrops', label: 'Teardrops' },
                { id: 'sweatdrop', label: 'Sweatdrop' },
                { id: 'shock-bolts', label: 'Shock Bolts' },
                { id: 'thought-bulb', label: 'Idea Bulb' },
                { id: 'stars-aura', label: 'Stars Aura' },
                { id: 'fire', label: 'Fire Breath' },
                { id: 'rolling-eyes', label: 'Roll Eyes' },
                { id: 'laser-eyes', label: 'Laser Eyes' },
                { id: 'sparkles', label: 'Sparkles' },
              ] as const
            ).map((vfx) => (
              <button
                key={vfx.id}
                type="button"
                onClick={() => setVfxMode(vfx.id)}
                className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                  vfxMode === vfx.id
                    ? vfx.id === 'auto-emotion'
                      ? 'bg-emerald-600 text-white'
                      : 'bg-blue-600 text-white'
                    : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                }`}
              >
                {vfx.label}
              </button>
            ))}
          </div>
        </div>

        {/* Group C1: Custom Stage Background & Modal Border Transparency */}
        <div className="border-t border-slate-100 py-5 space-y-4">
          <div>
            <span className="text-xs font-semibold text-slate-800">
              舞台自定义背景图片 (Custom Stage Background)
            </span>
            <p className="text-[11px] text-slate-500">
              上传任意图片作为实时舞台背景（支持任何场景壁纸）
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <label className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer shadow-xs">
              <Upload className="h-3.5 w-3.5 text-blue-600" />
              <span>选择背景图片</span>
              <input
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) {
                    const reader = new FileReader();
                    reader.onload = (ev) => {
                      const url = ev.target?.result as string;
                      if (url) {
                        setCustomStageBgUrl(url);
                        try {
                          localStorage.setItem('voxframe-custom-stage-bg', url);
                        } catch {}
                      }
                    };
                    reader.readAsDataURL(file);
                  }
                }}
              />
            </label>
            {customStageBgUrl && (
              <button
                type="button"
                onClick={() => {
                  setCustomStageBgUrl(null);
                  try {
                    localStorage.removeItem('voxframe-custom-stage-bg');
                  } catch {}
                }}
                className="inline-flex items-center gap-1 rounded-md border border-red-200 bg-red-50 px-2.5 py-1.5 text-xs font-medium text-red-700 hover:bg-red-100 cursor-pointer"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>移除背景</span>
              </button>
            )}
            {customStageBgUrl && (
              <span className="text-[11px] font-medium text-emerald-600">
                ✓ 已应用自定义背景
              </span>
            )}
          </div>

          <div className="pt-2">
            <div className="flex items-center justify-between gap-2 mb-1.5">
              <span className="text-xs font-semibold text-slate-800">
                弹窗边框透明度 (Pop-up Window Border Transparency)
              </span>
              <span className="font-mono text-xs tabular-nums text-slate-600">
                {Math.round(modalBorderTransparency * 100)}%
              </span>
            </div>
            <div className="flex items-center gap-3">
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={modalBorderTransparency}
                onChange={(e) => setModalBorderTransparency(Number(e.target.value))}
                className="h-1.5 flex-1 cursor-pointer accent-blue-600"
              />
              <div className="flex items-center gap-1">
                {[
                  { v: 0.0, l: '实线' },
                  { v: 0.2, l: '微透' },
                  { v: 0.5, l: '半透' },
                  { v: 1.0, l: '全透' },
                ].map((p) => (
                  <button
                    key={p.v}
                    type="button"
                    onClick={() => setModalBorderTransparency(p.v)}
                    className={`rounded px-2 py-0.5 text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
                      Math.abs(modalBorderTransparency - p.v) < 0.05
                        ? 'bg-blue-600 text-white'
                        : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    {p.l}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>

        {/* Group C: Heartbeat & Speech Gestures */}
        <div className="grid grid-cols-1 gap-4 py-5 sm:grid-cols-2">
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => setHeartbeatEnabled((v) => !v)}
                className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                  heartbeatEnabled
                    ? 'bg-slate-900 text-white hover:bg-slate-800'
                    : 'border border-slate-200 bg-white text-slate-600 hover:bg-slate-100'
                }`}
              >
                <HeartPulse className="h-3.5 w-3.5" />
                Heartbeat {heartbeatEnabled ? 'On' : 'Off'}
              </button>
              <span
                ref={liveBpmTextRef}
                className="font-mono text-xs tabular-nums text-slate-600"
              >
                {heartbeatEnabled ? `${heartbeatBpm} BPM` : 'Paused'}
              </span>
            </div>
            <input
              aria-label="Heartbeat BPM"
              type="range"
              min={20}
              max={115}
              step={1}
              disabled={!heartbeatEnabled}
              value={heartbeatBpm}
              onChange={(e) => setHeartbeatBpm(Number(e.target.value))}
              className="h-1.5 w-full cursor-pointer disabled:opacity-40"
            />
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => setGesturesEnabled((v) => !v)}
                className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                  gesturesEnabled
                    ? 'bg-slate-900 text-white hover:bg-slate-800'
                    : 'border border-slate-200 bg-white text-slate-600 hover:bg-slate-100'
                }`}
              >
                <PersonStanding className="h-3.5 w-3.5" />
                Pose &amp; Gestures {gesturesEnabled ? 'On' : 'Off'}
              </button>
              <span className="font-mono text-xs tabular-nums text-slate-600">
                {gestureIntensity.toFixed(1)}x
              </span>
            </div>
            <input
              aria-label="Gesture Intensity"
              type="range"
              min={0.4}
              max={1.6}
              step={0.1}
              disabled={!gesturesEnabled}
              value={gestureIntensity}
              onChange={(e) => setGestureIntensity(Number(e.target.value))}
              className="h-1.5 w-full cursor-pointer disabled:opacity-40"
            />
            <p ref={activeGestureLabelRef} className="truncate text-[11px] text-slate-500">
              {gesturesEnabled
                ? isLive
                  ? 'Conversational · Natural Sway'
                  : 'Sentence-synced'
                : 'Static'}
            </p>
          </div>
        </div>

        {/* 2D Body Rig, 21-Keypoint Hands & Semantic Gestures */}
        <div className="py-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs">
              <Hand className="h-4 w-4 text-blue-600" />
              <span className="font-semibold text-slate-800">
                2D Body Rig &amp; 21-Pt Hands
              </span>
              <span className="font-mono text-[11px] text-slate-500">
                ·{' '}
                {bodyRig.source === 'gemini-vision'
                  ? `${Math.round(bodyRig.overallConfidence * 100)}% AI Rig`
                  : bodyRig.source === 'manual'
                    ? 'Manual Rig'
                    : 'Auto Fallback'}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={handleDetectBodyRig}
                disabled={isDetectingBodyRig}
                className="inline-flex items-center gap-1.5 rounded-md bg-blue-600 px-2.5 py-1 text-[11px] font-medium text-white transition-colors hover:bg-blue-700 disabled:opacity-50 cursor-pointer whitespace-nowrap"
              >
                <RefreshCw
                  className={`h-3 w-3 ${isDetectingBodyRig ? 'animate-spin' : ''}`}
                />
                {isDetectingBodyRig ? 'Detecting Rig...' : 'Detect Body & Hands'}
              </button>

              <button
                type="button"
                onClick={() => {
                  setAnchorOrganTab('body');
                  setAnchorEditTarget('body');
                  setSelectedAnchorKey(null);
                  if (!editingAnchors) {
                    setEditingAnchors(true);
                  }
                }}
                className="rounded-md border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100 cursor-pointer whitespace-nowrap"
              >
                Edit IK Rig
              </button>

              <button
                type="button"
                onClick={() => {
                  setHandAnchorStudioSide('right');
                  setShowHandAnchorStudio(true);
                }}
                className="inline-flex items-center gap-1 rounded-md border border-blue-200 bg-blue-50 px-2.5 py-1 text-[11px] font-medium text-blue-700 hover:bg-blue-100 cursor-pointer whitespace-nowrap"
              >
                <Hand className="h-3 w-3" />
                Hand Studio 手部锚点
              </button>

              <button
                type="button"
                onClick={() => setShowMotionStudio(true)}
                className="inline-flex items-center gap-1 rounded-md border border-indigo-200 bg-indigo-50 px-2.5 py-1 text-[11px] font-medium text-indigo-700 hover:bg-indigo-100 cursor-pointer whitespace-nowrap"
              >
                <Film className="h-3 w-3" />
                Motion Studio 动作编排
              </button>

              <button
                type="button"
                onClick={() => setShowBodySkeleton((v) => !v)}
                className={`rounded-md px-2.5 py-1 text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
                  showBodySkeleton
                    ? 'bg-slate-900 text-white'
                    : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-100'
                }`}
              >
                Bones {showBodySkeleton ? 'On' : 'Off'}
              </button>

              <button
                type="button"
                onClick={handleExportBodyRigJson}
                className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100 cursor-pointer whitespace-nowrap"
              >
                <Download className="h-3 w-3" />
                Export JSON
              </button>
            </div>
          </div>

          {bodyRigNotice && (
            <p className="text-[11px] font-medium text-blue-700">
              {bodyRigNotice}
            </p>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="font-medium text-slate-500">Parts:</span>
              {(
                [
                  { key: 'leftArm', label: 'L Arm' },
                  { key: 'leftHand', label: 'L Hand' },
                  { key: 'rightArm', label: 'R Arm' },
                  { key: 'rightHand', label: 'R Hand' },
                ] as const
              ).map((p) => {
                const active = bodyRig.partVisibility[p.key];
                return (
                  <button
                    key={p.key}
                    type="button"
                    onClick={() =>
                      setBodyRig((prev) => ({
                        ...prev,
                        partVisibility: {
                          ...prev.partVisibility,
                          [p.key]: !active,
                        },
                      }))
                    }
                    className={`rounded-md px-2 py-0.5 font-medium transition-colors cursor-pointer ${
                      active
                        ? 'bg-slate-800 text-white'
                        : 'border border-slate-200 bg-white text-slate-400'
                    }`}
                  >
                    {p.label}
                  </button>
                );
              })}

              {(
                [
                  { key: 'leftLeg', label: 'L Leg' },
                  { key: 'rightLeg', label: 'R Leg' },
                ] as const
              ).map((legItem) => {
                const curLeg = bodyRig.anchors[legItem.key];
                const legActive = Boolean(curLeg?.visible);
                return (
                  <button
                    key={legItem.key}
                    type="button"
                    onClick={() =>
                      setBodyRig((prev) => {
                        const existing = prev.anchors[legItem.key];
                        const fbLeg =
                          existing ??
                          buildDefaultBodyRigFromFace(landmarks).anchors[legItem.key];
                        if (!fbLeg) return prev;
                        return {
                          ...prev,
                          anchors: {
                            ...prev.anchors,
                            [legItem.key]: {
                              ...fbLeg,
                              visible: !legActive,
                              confidence: Math.max(0.75, fbLeg.confidence),
                            },
                          },
                        };
                      })
                    }
                    className={`rounded-md px-2 py-0.5 font-medium transition-colors cursor-pointer ${
                      legActive
                        ? 'bg-emerald-700 text-white'
                        : 'border border-slate-200 bg-white text-slate-400'
                    }`}
                  >
                    {legItem.label}
                  </button>
                );
              })}

              <button
                type="button"
                onClick={() =>
                  setBodyRig((prev) => ({
                    ...prev,
                    anchors: {
                      ...prev.anchors,
                      leftArm: {
                        ...prev.anchors.leftArm,
                        zLayer:
                          prev.anchors.leftArm.zLayer === 'behind-torso'
                            ? 'front-of-torso'
                            : 'behind-torso',
                      },
                    },
                  }))
                }
                className="rounded-md border border-slate-200 bg-white px-2 py-0.5 font-medium text-slate-600 hover:bg-slate-100 cursor-pointer"
              >
                L Depth: {bodyRig.anchors.leftArm.zLayer === 'behind-torso' ? 'Back' : 'Front'}
              </button>

              <button
                type="button"
                onClick={() =>
                  setBodyRig((prev) => ({
                    ...prev,
                    anchors: {
                      ...prev.anchors,
                      rightArm: {
                        ...prev.anchors.rightArm,
                        zLayer:
                          prev.anchors.rightArm.zLayer === 'behind-torso'
                            ? 'front-of-torso'
                            : 'behind-torso',
                      },
                    },
                  }))
                }
                className="rounded-md border border-slate-200 bg-white px-2 py-0.5 font-medium text-slate-600 hover:bg-slate-100 cursor-pointer"
              >
                R Depth: {bodyRig.anchors.rightArm.zLayer === 'behind-torso' ? 'Back' : 'Front'}
              </button>
            </div>

            <button
              type="button"
              onClick={() => setShowExternalDrivePanel((v) => !v)}
              className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 font-medium transition-colors cursor-pointer ${
                externalDriveFrame || showExternalDrivePanel
                  ? 'bg-blue-600 text-white'
                  : 'border border-slate-200 bg-white text-slate-600 hover:bg-slate-100'
              }`}
            >
              <Code2 className="h-3 w-3" />
              External Motion JSON
            </button>
          </div>

          {/* Bone Binding Mode & Custom Skinning Weights */}
          <div className="rounded-lg border border-slate-200/80 bg-slate-50/80 p-2.5 space-y-2 text-[11px]">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <span className="font-medium text-slate-600">Binding Mode:</span>
                {(
                  [
                    { id: 'unified-mesh', label: 'Unified Mesh (合并蒙皮)' },
                    { id: 'hierarchical-child-of', label: 'Child Of Spine (子级约束)' },
                  ] as const
                ).map((m) => {
                  const active = (bodyRig.bindingMode ?? 'unified-mesh') === m.id;
                  return (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() =>
                        setBodyRig((prev) => ({
                          ...prev,
                          bindingMode: m.id,
                        }))
                      }
                      className={`rounded-md px-2 py-0.5 font-medium transition-colors cursor-pointer ${
                        active
                          ? 'bg-slate-900 text-white'
                          : 'border border-slate-200 bg-white text-slate-600 hover:bg-slate-100'
                      }`}
                    >
                      {m.label}
                    </button>
                  );
                })}
              </div>

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() =>
                    setBodyRig((prev) => ({
                      ...prev,
                      anchors: {
                        ...prev.anchors,
                        leftArm: {
                          ...prev.anchors.leftArm,
                          upperArmEdge: deriveDefaultUpperArmEdgePoint(
                            prev.anchors.leftArm,
                            prev.anchors.neck,
                            prev.anchors.chestCenter,
                            prev.anchors.rightArm.shoulder
                          ),
                          armpit: deriveDefaultArmpitPoint(
                            prev.anchors.leftArm,
                            prev.anchors.chestCenter,
                            prev.anchors.rightArm.shoulder
                          ),
                        },
                        rightArm: {
                          ...prev.anchors.rightArm,
                          upperArmEdge: deriveDefaultUpperArmEdgePoint(
                            prev.anchors.rightArm,
                            prev.anchors.neck,
                            prev.anchors.chestCenter,
                            prev.anchors.leftArm.shoulder
                          ),
                          armpit: deriveDefaultArmpitPoint(
                            prev.anchors.rightArm,
                            prev.anchors.chestCenter,
                            prev.anchors.leftArm.shoulder
                          ),
                        },
                      },
                    }))
                  }
                  className="rounded-md border border-slate-200 bg-white px-2 py-0.5 font-medium text-amber-700 hover:bg-amber-50 cursor-pointer"
                >
                  Reset Shoulder Edges
                </button>

                <button
                  type="button"
                  onClick={() =>
                    setBodyRig((prev) => ({
                      ...prev,
                      bindingMode: 'unified-mesh',
                      childOfSpineWeight: 1.0,
                      skinningBlendWidth: 0.28,
                      customSkinningWeights: {
                        shoulderAnchorFalloff: 0.22,
                        elbowFalloff: 0.28,
                        wristFalloff: 0.32,
                        torsoRootBlend: 0.65,
                      },
                    }))
                  }
                  className="rounded-md border border-slate-200 bg-white px-2 py-0.5 font-medium text-slate-500 hover:bg-slate-100 cursor-pointer"
                >
                  Reset Weights
                </button>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-x-3 gap-y-1.5">
              <label className="space-y-0.5">
                <div className="flex justify-between text-[10px] text-slate-600">
                  <span>Child-Of Spine</span>
                  <span className="font-mono">
                    {(bodyRig.childOfSpineWeight ?? 1.0).toFixed(2)}
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={bodyRig.childOfSpineWeight ?? 1.0}
                  onChange={(e) =>
                    setBodyRig((prev) => ({
                      ...prev,
                      childOfSpineWeight: Number(e.target.value),
                    }))
                  }
                  className="h-1 w-full cursor-pointer"
                />
              </label>

              <label className="space-y-0.5">
                <div className="flex justify-between text-[10px] text-slate-600">
                  <span>Torso Root Blend</span>
                  <span className="font-mono">
                    {(bodyRig.customSkinningWeights?.torsoRootBlend ?? 0.65).toFixed(2)}
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={bodyRig.customSkinningWeights?.torsoRootBlend ?? 0.65}
                  onChange={(e) => {
                    const val = Number(e.target.value);
                    setBodyRig((prev) => ({
                      ...prev,
                      customSkinningWeights: {
                        ...prev.customSkinningWeights,
                        torsoRootBlend: val,
                      },
                    }));
                  }}
                  className="h-1 w-full cursor-pointer"
                />
              </label>

              <label className="space-y-0.5">
                <div className="flex justify-between text-[10px] text-slate-600">
                  <span>Shoulder Falloff</span>
                  <span className="font-mono">
                    {(bodyRig.customSkinningWeights?.shoulderAnchorFalloff ?? 0.22).toFixed(2)}
                  </span>
                </div>
                <input
                  type="range"
                  min={0.05}
                  max={0.6}
                  step={0.02}
                  value={bodyRig.customSkinningWeights?.shoulderAnchorFalloff ?? 0.22}
                  onChange={(e) => {
                    const val = Number(e.target.value);
                    setBodyRig((prev) => ({
                      ...prev,
                      customSkinningWeights: {
                        ...prev.customSkinningWeights,
                        shoulderAnchorFalloff: val,
                      },
                    }));
                  }}
                  className="h-1 w-full cursor-pointer"
                />
              </label>

              <label className="space-y-0.5">
                <div className="flex justify-between text-[10px] text-slate-600">
                  <span>Elbow Falloff</span>
                  <span className="font-mono">
                    {(
                      bodyRig.customSkinningWeights?.elbowFalloff ??
                      bodyRig.skinningBlendWidth
                    ).toFixed(2)}
                  </span>
                </div>
                <input
                  type="range"
                  min={0.08}
                  max={0.7}
                  step={0.02}
                  value={
                    bodyRig.customSkinningWeights?.elbowFalloff ??
                    bodyRig.skinningBlendWidth
                  }
                  onChange={(e) => {
                    const val = Number(e.target.value);
                    setBodyRig((prev) => ({
                      ...prev,
                      skinningBlendWidth: Math.max(0.1, Math.min(0.5, val)),
                      customSkinningWeights: {
                        ...prev.customSkinningWeights,
                        elbowFalloff: val,
                      },
                    }));
                  }}
                  className="h-1 w-full cursor-pointer"
                />
              </label>

              <label className="space-y-0.5">
                <div className="flex justify-between text-[10px] text-slate-600">
                  <span>Wrist Falloff</span>
                  <span className="font-mono">
                    {(
                      bodyRig.customSkinningWeights?.wristFalloff ??
                      bodyRig.skinningBlendWidth * 1.15
                    ).toFixed(2)}
                  </span>
                </div>
                <input
                  type="range"
                  min={0.08}
                  max={0.7}
                  step={0.02}
                  value={
                    bodyRig.customSkinningWeights?.wristFalloff ??
                    bodyRig.skinningBlendWidth * 1.15
                  }
                  onChange={(e) => {
                    const val = Number(e.target.value);
                    setBodyRig((prev) => ({
                      ...prev,
                      customSkinningWeights: {
                        ...prev.customSkinningWeights,
                        wristFalloff: val,
                      },
                    }));
                  }}
                  className="h-1 w-full cursor-pointer"
                />
              </label>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setManualGestureOverride(null)}
              className={`rounded-md px-2 py-1 text-[11px] font-medium transition-colors cursor-pointer ${
                manualGestureOverride === null
                  ? 'bg-emerald-600 text-white'
                  : 'border border-slate-200 bg-white text-slate-600 hover:bg-slate-100'
              }`}
            >
              Auto Speech-Synced
            </button>
            {(
              [
                { id: 'emphasis', label: 'Emphasis' },
                { id: 'enumeration', label: 'Counting' },
                { id: 'question', label: 'Question' },
                { id: 'negation', label: 'Negation' },
                { id: 'pointing', label: 'Pointing' },
                { id: 'thinking', label: 'Chin-Touch' },
                { id: 'invitation', label: 'Invitation' },
                { id: 'size-degree', label: 'Size/Degree' },
                { id: 'excitement', label: 'Excitement' },
                { id: 'calm', label: 'Calm' },
              ] as const
            ).map((g) => (
              <button
                key={g.id}
                type="button"
                onClick={() => {
                  setGesturesEnabled(true);
                  setManualGestureOverride(g.id);
                }}
                title={INTENT_LABELS[g.id]}
                className={`rounded-md px-2 py-1 text-[11px] font-medium transition-colors cursor-pointer ${
                  manualGestureOverride === g.id
                    ? 'bg-blue-600 text-white'
                    : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-100'
                }`}
              >
                {g.label}
              </button>
            ))}
          </div>

          {/* Character Animation Player & Quick-Trigger */}
          <div className="rounded-lg border border-slate-200/80 bg-slate-50/80 p-3 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-xs">
                <Play className="h-3.5 w-3.5 text-indigo-600" />
                <span className="font-semibold text-slate-800">Character Rig Animations</span>
                <span className="rounded bg-indigo-100 px-1.5 py-0.5 text-[10px] font-medium text-indigo-700">
                  {characterAnimations.length} Clips
                </span>
              </div>
              <div className="flex items-center gap-1.5 text-[11px]">
                <button
                  type="button"
                  onClick={() => setShowMotionStudio(true)}
                  className="inline-flex items-center gap-1 rounded border border-indigo-200 bg-indigo-50 px-2 py-0.5 font-medium text-indigo-700 hover:bg-indigo-100 cursor-pointer whitespace-nowrap"
                >
                  <Sparkles className="h-3 w-3" />
                  动作编排 & AI Prompt 调试台
                </button>
                <button
                  type="button"
                  onClick={() => setAnimationLoopMode((v) => !v)}
                  className={`rounded px-2 py-0.5 font-medium transition-colors cursor-pointer ${
                    animationLoopMode ? 'bg-indigo-600 text-white' : 'border border-slate-200 bg-white text-slate-600'
                  }`}
                >
                  Loop: {animationLoopMode ? 'On' : 'Once'}
                </button>
                {activeAnimationId && (
                  <button
                    type="button"
                    onClick={() => setActiveAnimationId(null)}
                    className="rounded border border-red-200 bg-red-50 px-2 py-0.5 font-medium text-red-600 hover:bg-red-100 cursor-pointer"
                  >
                    Stop
                  </button>
                )}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {characterAnimations.map((anim) => {
                const isPlaying = activeAnimationId === anim.id;
                return (
                  <button
                    key={anim.id}
                    type="button"
                    onClick={() => {
                      if (isPlaying) {
                        setActiveAnimationId(null);
                      } else {
                        setActiveAnimationId(anim.id);
                      }
                    }}
                    title={`${anim.name} (${anim.durationSec.toFixed(1)}s, ${anim.keyframes.length} kfs)`}
                    className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-[11px] font-medium transition-colors cursor-pointer ${
                      isPlaying
                        ? 'bg-indigo-600 text-white shadow-sm ring-1 ring-indigo-400'
                        : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    {isPlaying ? <Pause className="h-2.5 w-2.5 fill-current" /> : <Play className="h-2.5 w-2.5 fill-current" />}
                    {anim.name}
                  </button>
                );
              })}
            </div>
          </div>

          {showExternalDrivePanel && (
            <div className="rounded-lg bg-slate-50 p-3">
              <div className="mb-1.5 flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold text-slate-700">
                  External Keypoint / Motion Script Drive (0..1000 coords)
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={handleApplyExternalDriveJson}
                    className="rounded-md bg-blue-600 px-2.5 py-0.5 text-[11px] font-medium text-white hover:bg-blue-700 cursor-pointer"
                  >
                    Apply Drive
                  </button>
                  {externalDriveFrame && (
                    <button
                      type="button"
                      onClick={() => {
                        setExternalDriveFrame(null);
                        setManualGestureOverride(null);
                      }}
                      className="rounded-md border border-slate-200 bg-white px-2 py-0.5 text-[11px] font-medium text-slate-600 hover:bg-slate-100 cursor-pointer"
                    >
                      Clear
                    </button>
                  )}
                </div>
              </div>
              <textarea
                value={externalDriveJson}
                onChange={(e) => setExternalDriveJson(e.target.value)}
                rows={4}
                className="w-full rounded-md border border-slate-200 bg-white p-2 font-mono text-[11px] text-slate-800 focus:border-blue-600 focus:outline-none"
              />
              {externalDriveError && (
                <p className="mt-1 text-[11px] text-red-600">{externalDriveError}</p>
              )}
            </div>
          )}
        </div>

        {/* Limb / Tentacle / Body Motion */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-5">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setBodyMotionEnabled((v) => !v)}
              aria-pressed={bodyMotionEnabled}
              className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                bodyMotionEnabled
                  ? 'bg-blue-600 text-white hover:bg-blue-700'
                  : 'border border-slate-200 bg-white text-slate-600 hover:bg-slate-100'
              }`}
            >
              <Waves className="h-3.5 w-3.5" />
              Limb Motion {bodyMotionEnabled ? 'On' : 'Off'}
            </button>

            <div className="flex items-center rounded-md border border-slate-200 bg-slate-50 p-0.5 text-[11px]">
              {(
                [
                  { id: 'tentacles', label: 'Tentacles' },
                  { id: 'sway', label: 'Sway' },
                  { id: 'bounce', label: 'Bounce' },
                ] as const
              ).map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => {
                    setBodyMotionMode(m.id);
                    if (!bodyMotionEnabled) setBodyMotionEnabled(true);
                  }}
                  className={`rounded px-2 py-0.5 font-medium transition-colors cursor-pointer whitespace-nowrap ${
                    bodyMotionMode === m.id && bodyMotionEnabled
                      ? 'bg-white text-slate-900 shadow-2xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex items-center gap-2">
            <span className="text-[11px] font-medium text-slate-500">Intensity</span>
            <input
              aria-label="Limb Motion Intensity"
              type="range"
              min={0.4}
              max={1.6}
              step={0.1}
              disabled={!bodyMotionEnabled}
              value={bodyMotionIntensity}
              onChange={(e) => setBodyMotionIntensity(Number(e.target.value))}
              className="h-1.5 w-24 cursor-pointer disabled:opacity-40"
            />
            <span className="w-8 text-right font-mono text-[11px] tabular-nums text-slate-600">
              {bodyMotionIntensity.toFixed(1)}x
            </span>
          </div>
        </div>
      </div>
  );
}
