// Emotion -> pupil offset & eyelid closure mapping editor with JSON/AI rule tools.
// Split from App.tsx (behaviour-preserving modularization); JSX moved verbatim,
// former App locals arrive as props.
import { type Dispatch, type SetStateAction } from 'react';
import {
  buildEmotionOcularPromptRules,
  clampEmotionOcularMapping,
  DEFAULT_EMOTION_OCULAR_MAP,
  serializeEmotionOcularConfigJson,
  setCustomEmotionOcularMap,
} from '../../player/api/ocularExpression';
import {
  type AvatarExpression,
  type EmotionOcularConfigMap,
  type EmotionOcularMapping,
  type FaceAnalysisResult,
  type FaceLandmarks,
} from '../../core/types';
import { ALL_EXPRESSION_OPTIONS, CORE_EMOTION_OPTIONS } from '../../core/options';
import { Check, ChevronDown, Code2, Copy, Eye, FileDown, FileUp, Sparkles } from 'lucide-react';

export interface EmotionOcularPanelProps {
  analysis: FaceAnalysisResult;
  applyEmotionOcularJsonText: (rawText: string, mode?: 'merge' | 'replace') => any;
  avatarExpressionRef: { current: AvatarExpression };
  browLidCoupling: number;
  configEmotionId: AvatarExpression;
  copiedRules: boolean;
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
  handleCopyPromptRules: () => any;
  handleEmotionOcularJsonFile: (file: File) => any;
  handleExportEmotionOcularJson: () => any;
  handleGenerateEmotionOcularWithAi: () => any;
  isGeneratingEmotionJson: boolean;
  landmarks: FaceLandmarks;
  previewEmotionMappingOnStage: boolean;
  setAutoExpression: Dispatch<SetStateAction<boolean>>;
  setAvatarExpression: Dispatch<SetStateAction<AvatarExpression>>;
  setConfigEmotionId: Dispatch<SetStateAction<AvatarExpression>>;
  setEmotionAiContext: Dispatch<SetStateAction<string>>;
  setEmotionAiRule: Dispatch<SetStateAction<string>>;
  setEmotionAiScope: Dispatch<SetStateAction<'core' | 'all'>>;
  setEmotionJsonError: Dispatch<SetStateAction<string | null>>;
  setEmotionJsonNotice: Dispatch<SetStateAction<string | null>>;
  setEmotionJsonText: Dispatch<SetStateAction<string>>;
  setEmotionOcularMap: Dispatch<SetStateAction<EmotionOcularConfigMap>>;
  setEmotionTransitionMs: Dispatch<SetStateAction<number>>;
  setPreviewEmotionMappingOnStage: Dispatch<SetStateAction<boolean>>;
  setShowEmotionJsonAiPanel: Dispatch<SetStateAction<boolean>>;
  setShowEmotionRealismAdvanced: Dispatch<SetStateAction<boolean>>;
  setShowPromptPreview: Dispatch<SetStateAction<boolean>>;
  showEmotionJsonAiPanel: boolean;
  showEmotionRealismAdvanced: boolean;
  showPromptPreview: boolean;
  standbyOcularVersionRef: { current: number };
}

export function EmotionOcularPanel(props: EmotionOcularPanelProps) {
  const {
    analysis, applyEmotionOcularJsonText, avatarExpressionRef, browLidCoupling,
    configEmotionId, copiedRules, emotionAiContext, emotionAiRule,
    emotionAiScope, emotionAiSummary, emotionJsonError, emotionJsonFileInputRef,
    emotionJsonNotice, emotionJsonText, emotionOcularMap, emotionTransitionMs,
    handleCopyPromptRules, handleEmotionOcularJsonFile, handleExportEmotionOcularJson, handleGenerateEmotionOcularWithAi,
    isGeneratingEmotionJson, landmarks, previewEmotionMappingOnStage, setAutoExpression,
    setAvatarExpression, setConfigEmotionId, setEmotionAiContext, setEmotionAiRule,
    setEmotionAiScope, setEmotionJsonError, setEmotionJsonNotice, setEmotionJsonText,
    setEmotionOcularMap, setEmotionTransitionMs, setPreviewEmotionMappingOnStage, setShowEmotionJsonAiPanel,
    setShowEmotionRealismAdvanced, setShowPromptPreview, showEmotionJsonAiPanel, showEmotionRealismAdvanced,
    showPromptPreview, standbyOcularVersionRef,
  } = props;
const combinedExpressionOptions = [
    ...ALL_EXPRESSION_OPTIONS,
    ...Object.keys(emotionOcularMap)
      .filter((k) => !ALL_EXPRESSION_OPTIONS.some((o) => o.id === k))
      .map((k) => ({ id: k as AvatarExpression, label: k.charAt(0).toUpperCase() + k.slice(1), zh: undefined as string | undefined })),
  ];
  const activeCfgMeta =
    combinedExpressionOptions.find((e) => e.id === configEmotionId) ??
    combinedExpressionOptions[0];
  const activeDef = DEFAULT_EMOTION_OCULAR_MAP[configEmotionId] ?? DEFAULT_EMOTION_OCULAR_MAP.neutral;
  const activeVal = emotionOcularMap[configEmotionId] ?? activeDef;
  const isCustomized = Boolean(
    emotionOcularMap[configEmotionId] &&
      (Math.abs(activeVal.pupilX - activeDef.pupilX) > 0.005 ||
        Math.abs(activeVal.pupilY - activeDef.pupilY) > 0.005 ||
        Math.abs(activeVal.eyelidClosure - activeDef.eyelidClosure) > 0.005 ||
        Math.abs((activeVal.pupilDilation ?? 1.0) - (activeDef.pupilDilation ?? 1.0)) > 0.005 ||
        Math.abs((activeVal.squint ?? 0.0) - (activeDef.squint ?? 0.0)) > 0.005 ||
        Math.abs((activeVal.browHeight ?? 0.0) - (activeDef.browHeight ?? 0.0)) > 0.005 ||
        Math.abs((activeVal.browArch ?? 0.0) - (activeDef.browArch ?? 0.0)) > 0.005 ||
        Math.abs((activeVal.browTilt ?? 0.0) - (activeDef.browTilt ?? 0.0)) > 0.005 ||
        Math.abs((activeVal.browPinch ?? 0.0) - (activeDef.browPinch ?? 0.0)) > 0.005 ||
        Math.abs((activeVal.saccadeAmp ?? 1.0) - (activeDef.saccadeAmp ?? 1.0)) > 0.005 ||
        Math.abs((activeVal.blinkCadence ?? 1.0) - (activeDef.blinkCadence ?? 1.0)) > 0.005 ||
        Math.abs((activeVal.catchlight ?? 1.0) - (activeDef.catchlight ?? 1.0)) > 0.005)
  );

  const updateMapping = (patch: Partial<EmotionOcularMapping>) => {
    if (previewEmotionMappingOnStage) {
      setAutoExpression(false);
      setAvatarExpression(configEmotionId);
      avatarExpressionRef.current = configEmotionId;
    }
    setEmotionOcularMap((prev) => {
      const defFallback =
        DEFAULT_EMOTION_OCULAR_MAP[configEmotionId] ?? DEFAULT_EMOTION_OCULAR_MAP.neutral;
      const base = prev[configEmotionId] ?? defFallback;
      const nextEntry = clampEmotionOcularMapping(
        { ...base, ...patch },
        defFallback
      );
      const nextMap: EmotionOcularConfigMap = {
        ...prev,
        [configEmotionId]: nextEntry,
      };
      setCustomEmotionOcularMap(nextMap);
      standbyOcularVersionRef.current += 1;
      return nextMap;
    });
  };

  const applyMappingPadPointer = (
    e: React.PointerEvent<HTMLDivElement>
  ) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const nx = ((e.clientX - rect.left) / Math.max(1, rect.width) - 0.5) * 2.3;
    const ny = -((e.clientY - rect.top) / Math.max(1, rect.height) - 0.5) * 2.3;
    updateMapping({
      pupilX: Math.max(-1, Math.min(1, nx)),
      pupilY: Math.max(-1, Math.min(1, ny)),
    });
  };

  return (
    <div className="mt-4 rounded-xl border border-slate-200 bg-slate-50/75 p-3.5 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <div className="flex items-center gap-1.5">
            <Eye className="h-3.5 w-3.5 text-blue-600" />
            <span className="text-xs font-semibold text-slate-800">
              Emotion → Pupil &amp; Eyelid Mapping (情绪眼部映射)
            </span>
          </div>
          <p className="text-[11px] text-slate-500">
            Configure independent pupil gaze offset &amp; eyelid closure per emotion with smooth interpolation
          </p>
        </div>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setPreviewEmotionMappingOnStage((p) => !p)}
            className={`rounded-md px-2 py-1 text-[10px] font-medium transition-colors min-h-[44px] sm:min-h-[36px] cursor-pointer whitespace-nowrap ${
              previewEmotionMappingOnStage
                ? 'bg-blue-600 text-white'
                : 'border border-slate-200 bg-white text-slate-600 hover:bg-slate-100'
            }`}
            title="Auto-switch avatar to the selected emotion while configuring for real-time preview"
          >
            Live Preview {previewEmotionMappingOnStage ? 'On' : 'Off'}
          </button>
          <button
            type="button"
            onClick={() => {
              setCustomEmotionOcularMap({});
              setEmotionOcularMap({});
              setEmotionTransitionMs(320);
              standbyOcularVersionRef.current += 1;
            }}
            className="rounded-md border border-slate-200 bg-white px-2 py-1 text-[10px] font-medium text-slate-600 hover:bg-slate-100 min-h-[44px] sm:min-h-[36px] cursor-pointer whitespace-nowrap"
            title="Reset all emotion-ocular mappings and transition speed to defaults"
          >
            Reset All
          </button>
        </div>
      </div>

      {/* Core Emotions Quick Config Tabs + Full Selector */}
      <div className="flex flex-wrap items-center gap-1.5">
        {CORE_EMOTION_OPTIONS.map((emo) => {
          const selected = configEmotionId === emo.id;
          const hasCustom = Boolean(emotionOcularMap[emo.id]);
          return (
            <button
              key={emo.id}
              type="button"
              onClick={() => {
                setConfigEmotionId(emo.id);
                if (previewEmotionMappingOnStage) {
                  setAutoExpression(false);
                  setAvatarExpression(emo.id);
                }
              }}
              className={`rounded-md px-2 py-1 text-[11px] font-medium transition-colors min-h-[44px] sm:min-h-[36px] cursor-pointer whitespace-nowrap ${
                selected
                  ? 'bg-slate-900 text-white'
                  : hasCustom
                    ? 'border border-blue-300 bg-blue-50 text-blue-800 hover:bg-blue-100'
                    : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-100'
              }`}
            >
              {emo.zh} {emo.label}
            </button>
          );
        })}
        <select
          aria-label="Select any emotion to configure"
          value={configEmotionId}
          onChange={(e) => {
            const nextId = e.target.value as AvatarExpression;
            setConfigEmotionId(nextId);
            if (previewEmotionMappingOnStage) {
              setAutoExpression(false);
              setAvatarExpression(nextId);
            }
          }}
          className="ml-auto rounded-md border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 min-h-[44px] sm:min-h-[36px] cursor-pointer"
        >
          {(() => {
            const combinedExpressionOptions = [
              ...ALL_EXPRESSION_OPTIONS,
              ...Object.keys(emotionOcularMap)
                .filter((k) => !ALL_EXPRESSION_OPTIONS.some((o) => o.id === k))
                .map((k) => ({ id: k as AvatarExpression, label: k.charAt(0).toUpperCase() + k.slice(1), zh: undefined as string | undefined })),
            ];
            return combinedExpressionOptions.map((opt) => (
              <option key={opt.id} value={opt.id}>
                {opt.label}
                {opt.zh ? ` (${opt.zh})` : ''}
              </option>
            ));
          })()}
        </select>
      </div>

      {/* Active Emotion Pupil 2D Pad + Offset Sliders + Eyelid Closure */}
      <div className="rounded-lg border border-slate-200/90 bg-white p-3 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] font-semibold text-slate-800">
            Editing: {activeCfgMeta.label}
            {activeCfgMeta.zh ? ` (${activeCfgMeta.zh})` : ''}
          </span>
          <div className="flex items-center gap-2">
            {isCustomized && (
              <button
                type="button"
                onClick={() => {
                  setEmotionOcularMap((prev) => {
                    const next = { ...prev };
                    delete next[configEmotionId];
                    setCustomEmotionOcularMap(next);
                    standbyOcularVersionRef.current += 1;
                    return next;
                  });
                }}
                className="rounded border border-slate-200 bg-slate-50 px-2 py-0.5 text-[10px] font-medium text-slate-600 hover:bg-slate-100 min-h-[44px] sm:min-h-[36px] cursor-pointer"
              >
                Reset {activeCfgMeta.label}
              </button>
            )}
          </div>
        </div>

        <div className="grid gap-3.5 sm:grid-cols-[96px_1fr] items-center">
          <div className="flex flex-col items-center gap-1.5">
            <div
              role="slider"
              tabIndex={0}
              aria-label="Emotion Pupil Offset 2D Pad"
              aria-valuetext={`X ${Math.round(activeVal.pupilX * 100)}%, Y ${Math.round(activeVal.pupilY * 100)}%`}
              onPointerDown={(e) => {
                e.currentTarget.setPointerCapture(e.pointerId);
                applyMappingPadPointer(e);
              }}
              onPointerMove={(e) => {
                if (e.buttons !== 1) return;
                applyMappingPadPointer(e);
              }}
              className="relative h-22 w-22 rounded-full border border-slate-300 bg-slate-100/80 cursor-crosshair touch-none select-none overflow-hidden"
            >
              <div className="pointer-events-none absolute inset-x-0 top-1/2 h-px bg-slate-300/80" />
              <div className="pointer-events-none absolute inset-y-0 left-1/2 w-px bg-slate-300/80" />
              <div
                className="pointer-events-none absolute h-3.5 w-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white bg-blue-600 shadow-sm"
                style={{
                  left: `${(activeVal.pupilX * 0.42 + 0.5) * 100}%`,
                  top: `${(-activeVal.pupilY * 0.42 + 0.5) * 100}%`,
                }}
              />
            </div>
            <button
              type="button"
              onClick={() => updateMapping({ pupilX: 0, pupilY: 0 })}
              className="rounded border border-slate-200 bg-white px-2 py-0.5 text-[10px] font-medium text-slate-600 hover:bg-slate-50 min-h-[44px] sm:min-h-[36px] cursor-pointer"
            >
              Center (归中)
            </button>
          </div>

          <div className="space-y-2">
            <div>
              <div className="flex items-center justify-between text-[11px]">
                <label
                  htmlFor="emotion-pupil-x"
                  className="font-medium text-slate-700"
                >
                  Pupil Horizontal (眼珠水平偏移)
                </label>
                <span className="font-mono tabular-nums text-slate-900">
                  {activeVal.pupilX > 0 ? '+' : ''}
                  {Math.round(activeVal.pupilX * 100)}%
                </span>
              </div>
              <input
                id="emotion-pupil-x"
                type="range"
                min={-100}
                max={100}
                step={1}
                value={Math.round(activeVal.pupilX * 100)}
                onChange={(e) =>
                  updateMapping({ pupilX: Number(e.target.value) / 100 })
                }
                className="mt-1 h-1.5 w-full cursor-pointer accent-blue-600"
              />
            </div>

            <div>
              <div className="flex items-center justify-between text-[11px]">
                <label
                  htmlFor="emotion-pupil-y"
                  className="font-medium text-slate-700"
                >
                  Pupil Vertical (眼珠垂直偏移)
                </label>
                <span className="font-mono tabular-nums text-slate-900">
                  {activeVal.pupilY > 0 ? '+' : ''}
                  {Math.round(activeVal.pupilY * 100)}%
                </span>
              </div>
              <input
                id="emotion-pupil-y"
                type="range"
                min={-100}
                max={100}
                step={1}
                value={Math.round(activeVal.pupilY * 100)}
                onChange={(e) =>
                  updateMapping({ pupilY: Number(e.target.value) / 100 })
                }
                className="mt-1 h-1.5 w-full cursor-pointer accent-blue-600"
              />
            </div>

            <div>
              <div className="flex items-center justify-between text-[11px]">
                <label
                  htmlFor="emotion-eyelid-closure"
                  className="font-medium text-slate-700"
                >
                  Eyelid Closure (眼睑闭合度)
                </label>
                <span className="font-mono tabular-nums text-slate-900">
                  {activeVal.eyelidClosure < -0.005
                    ? `Wide ${Math.round(activeVal.eyelidClosure * 100)}%`
                    : `${Math.round(activeVal.eyelidClosure * 100)}%`}
                </span>
              </div>
              <input
                id="emotion-eyelid-closure"
                type="range"
                min={-35}
                max={100}
                step={1}
                value={Math.round(activeVal.eyelidClosure * 100)}
                onChange={(e) =>
                  updateMapping({ eyelidClosure: Number(e.target.value) / 100 })
                }
                className="mt-1 h-1.5 w-full cursor-pointer accent-blue-600"
              />
            </div>
          </div>
        </div>

        {/* Biometric Realism & Dynamics (生理微动与真实感高级控制) */}
        <div className="mt-2.5 rounded-lg border border-slate-200/90 bg-slate-50/70 p-2.5 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => setShowEmotionRealismAdvanced((p) => !p)}
              className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-slate-800 hover:text-slate-900 cursor-pointer"
            >
              <Sparkles className="h-3.5 w-3.5 text-amber-500" />
              <span>Biometric Realism Controls (生理真实感高级微动)</span>
              <ChevronDown
                className={`h-3.5 w-3.5 text-slate-400 transition-transform ${
                  showEmotionRealismAdvanced ? 'rotate-180' : ''
                }`}
              />
            </button>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() =>
                  updateMapping({
                    pupilDilation: activeDef.pupilDilation ?? 1.0,
                    squint: activeDef.squint ?? 0.0,
                    browHeight: activeDef.browHeight ?? 0.0,
                    browArch: activeDef.browArch ?? 0.0,
                    browTilt: activeDef.browTilt ?? 0.0,
                    browPinch: activeDef.browPinch ?? 0.0,
                    saccadeAmp: activeDef.saccadeAmp ?? 1.0,
                    blinkCadence: activeDef.blinkCadence ?? 1.0,
                    catchlight: activeDef.catchlight ?? 1.0,
                  })
                }
                className="rounded border border-slate-200 bg-white px-2 py-0.5 text-[10px] font-medium text-slate-600 hover:bg-slate-100 min-h-[44px] sm:min-h-[36px] cursor-pointer"
                title="Reset realism dynamics for active emotion to defaults"
              >
                Reset Realism
              </button>
            </div>
          </div>
          <p className="text-[10px] text-slate-500">
            Autonomous physiological ocular parameters: pupil sympathetic dilation, Duchenne squint, brow height coupling, micro-saccades, blink cadence, and corneal tear glisten.
          </p>

          {showEmotionRealismAdvanced && (
            <div className="grid gap-2.5 pt-1 sm:grid-cols-2">
              {/* 1. Pupil Dilation */}
              <div className="rounded-md border border-slate-200/80 bg-white p-2 shadow-xs">
                <div className="flex items-center justify-between text-[11px]">
                  <label
                    htmlFor="emotion-pupil-dilation"
                    className="font-medium text-slate-700"
                    title="Sympathetic nervous system pupil scaling (dilated in surprise/joy, constricted in glare/anger)"
                  >
                    Pupil Dilation (瞳孔缩放)
                  </label>
                  <span className="font-mono tabular-nums text-slate-900">
                    {Math.round((activeVal.pupilDilation ?? 1.0) * 100)}%
                    {(activeVal.pupilDilation ?? 1.0) > 1.05
                      ? ' ✦'
                      : (activeVal.pupilDilation ?? 1.0) < 0.95
                        ? ' ⬝'
                        : ''}
                  </span>
                </div>
                <input
                  id="emotion-pupil-dilation"
                  type="range"
                  min={60}
                  max={140}
                  step={1}
                  value={Math.round((activeVal.pupilDilation ?? 1.0) * 100)}
                  onChange={(e) =>
                    updateMapping({ pupilDilation: Number(e.target.value) / 100 })
                  }
                  className="mt-1 h-1.5 w-full cursor-pointer accent-amber-500"
                />
                <div className="mt-0.5 flex justify-between text-[9px] text-slate-400">
                  <span>60% Constrict</span>
                  <span>100% Normal</span>
                  <span>140% Dilate</span>
                </div>
              </div>

              {/* 2. Duchenne Squint */}
              <div className="rounded-md border border-slate-200/80 bg-white p-2 shadow-xs">
                <div className="flex items-center justify-between text-[11px]">
                  <label
                    htmlFor="emotion-squint"
                    className="font-medium text-slate-700"
                    title="Duchenne orbicularis oculi contraction lifting the lower lid into a warm smiling eye crinkle"
                  >
                    Duchenne Squint (卧蚕眯眼)
                  </label>
                  <span className="font-mono tabular-nums text-slate-900">
                    {Math.round((activeVal.squint ?? 0.0) * 100)}%
                  </span>
                </div>
                <input
                  id="emotion-squint"
                  type="range"
                  min={0}
                  max={100}
                  step={1}
                  value={Math.round((activeVal.squint ?? 0.0) * 100)}
                  onChange={(e) =>
                    updateMapping({ squint: Number(e.target.value) / 100 })
                  }
                  className="mt-1 h-1.5 w-full cursor-pointer accent-emerald-500"
                />
                <div className="mt-0.5 flex justify-between text-[9px] text-slate-400">
                  <span>0% Relaxed</span>
                  <span>50% Crescent</span>
                  <span>100% Squeeze</span>
                </div>
              </div>

              {/* 3. Eyebrow Coupling */}
              <div className="rounded-md border border-slate-200/80 bg-white p-2 shadow-xs">
                <div className="flex items-center justify-between text-[11px]">
                  <label
                    htmlFor="emotion-brow-height"
                    className="font-medium text-slate-700"
                    title="Emotional eyebrow height coupling (raised in surprise/curiosity, furrowed in anger/sadness)"
                  >
                    Brow Coupling (眉毛联动)
                  </label>
                  <span className="font-mono tabular-nums text-slate-900">
                    {(activeVal.browHeight ?? 0) > 0 ? '+' : ''}
                    {Math.round((activeVal.browHeight ?? 0.0) * 100)}%
                  </span>
                </div>
                <input
                  id="emotion-brow-height"
                  type="range"
                  min={-100}
                  max={100}
                  step={1}
                  value={Math.round((activeVal.browHeight ?? 0.0) * 100)}
                  onChange={(e) =>
                    updateMapping({ browHeight: Number(e.target.value) / 100 })
                  }
                  className="mt-1 h-1.5 w-full cursor-pointer accent-blue-500"
                />
                <div className="mt-0.5 flex justify-between text-[9px] text-slate-400">
                  <span>-100% Furrow</span>
                  <span>0 Normal</span>
                  <span>+100% Lift</span>
                </div>
                <div className="mt-2 border-t border-slate-100 pt-1.5">
                  <div className="flex items-center justify-between text-[10px]">
                    <label
                      htmlFor="emotion-brow-lid-coupling"
                      className="font-medium text-slate-600"
                      title="Override how strongly eyebrow lift/furrow moves the upper eyelid & brow hood for this emotion"
                    >
                      Brow-Lid Link (眉睑肌肉联动)
                    </label>
                    <div className="flex items-center gap-1.5">
                      <span className="font-mono tabular-nums text-slate-800">
                        {typeof activeVal.browLidCoupling === 'number'
                          ? `${Math.round(activeVal.browLidCoupling * 100)}%`
                          : `Global (${Math.round(browLidCoupling * 100)}%)`}
                      </span>
                      {typeof activeVal.browLidCoupling === 'number' && (
                        <button
                          type="button"
                          onClick={() => updateMapping({ browLidCoupling: undefined })}
                          className="text-[9.5px] text-blue-600 hover:underline cursor-pointer"
                        >
                          Auto
                        </button>
                      )}
                    </div>
                  </div>
                  <input
                    id="emotion-brow-lid-coupling"
                    type="range"
                    min={0}
                    max={200}
                    step={5}
                    value={Math.round(
                      (activeVal.browLidCoupling ?? browLidCoupling) * 100
                    )}
                    onChange={(e) =>
                      updateMapping({ browLidCoupling: Number(e.target.value) / 100 })
                    }
                    className="mt-1 h-1.5 w-full cursor-pointer accent-blue-600"
                  />
                </div>

                {/* Per-Emotion Eyebrow Shape Deformation (Arch, Slant/Tilt, Glabella Pinch) */}
                <div className="mt-2 grid grid-cols-1 sm:grid-cols-2 gap-2.5 border-t border-slate-100 pt-2">
                  <div>
                    <div className="flex items-center justify-between text-[9.5px]">
                      <label htmlFor="emotion-brow-arch" className="font-medium text-slate-600">
                        Arch 眉峰
                      </label>
                      <span className="font-mono tabular-nums text-slate-800">
                        {(activeVal.browArch ?? 0) > 0 ? '+' : ''}
                        {Math.round((activeVal.browArch ?? 0) * 100)}%
                      </span>
                    </div>
                    <input
                      id="emotion-brow-arch"
                      type="range"
                      min={-100}
                      max={100}
                      step={2}
                      value={Math.round((activeVal.browArch ?? 0) * 100)}
                      onChange={(e) =>
                        updateMapping({ browArch: Number(e.target.value) / 100 })
                      }
                      className="mt-0.5 h-1.5 w-full cursor-pointer accent-blue-500"
                    />
                  </div>

                  <div>
                    <div className="flex items-center justify-between text-[9.5px]">
                      <label htmlFor="emotion-brow-tilt" className="font-medium text-slate-600">
                        Slant 斜度
                      </label>
                      <span className="font-mono tabular-nums text-slate-800">
                        {(activeVal.browTilt ?? 0) > 0 ? '+' : ''}
                        {Math.round((activeVal.browTilt ?? 0) * 100)}%
                      </span>
                    </div>
                    <input
                      id="emotion-brow-tilt"
                      type="range"
                      min={-100}
                      max={100}
                      step={2}
                      value={Math.round((activeVal.browTilt ?? 0) * 100)}
                      onChange={(e) =>
                        updateMapping({ browTilt: Number(e.target.value) / 100 })
                      }
                      className="mt-0.5 h-1.5 w-full cursor-pointer accent-blue-500"
                      title="Negative = oblique sad brow; Positive = fierce V-brow"
                    />
                  </div>

                  <div>
                    <div className="flex items-center justify-between text-[9.5px]">
                      <label htmlFor="emotion-brow-pinch" className="font-medium text-slate-600">
                        Pinch 紧皱
                      </label>
                      <span className="font-mono tabular-nums text-slate-800">
                        {Math.round((activeVal.browPinch ?? 0) * 100)}%
                      </span>
                    </div>
                    <input
                      id="emotion-brow-pinch"
                      type="range"
                      min={0}
                      max={100}
                      step={2}
                      value={Math.round((activeVal.browPinch ?? 0) * 100)}
                      onChange={(e) =>
                        updateMapping({ browPinch: Number(e.target.value) / 100 })
                      }
                      className="mt-0.5 h-1.5 w-full cursor-pointer accent-blue-500"
                    />
                  </div>
                </div>
              </div>

              {/* 4. Micro-Saccade Jitter */}
              <div className="rounded-md border border-slate-200/80 bg-white p-2 shadow-xs">
                <div className="flex items-center justify-between text-[11px]">
                  <label
                    htmlFor="emotion-saccade-amp"
                    className="font-medium text-slate-700"
                    title="Physiological gaze tremor & exploratory micro-saccades (0.2x locked glare, 1.8x restless scan)"
                  >
                    Micro-Saccades (微扫视动态)
                  </label>
                  <span className="font-mono tabular-nums text-slate-900">
                    {(activeVal.saccadeAmp ?? 1.0).toFixed(2)}x
                  </span>
                </div>
                <input
                  id="emotion-saccade-amp"
                  type="range"
                  min={0}
                  max={250}
                  step={5}
                  value={Math.round((activeVal.saccadeAmp ?? 1.0) * 100)}
                  onChange={(e) =>
                    updateMapping({ saccadeAmp: Number(e.target.value) / 100 })
                  }
                  className="mt-1 h-1.5 w-full cursor-pointer accent-blue-500"
                />
                <div className="mt-0.5 flex justify-between text-[9px] text-slate-400">
                  <span>0.0x Fixed Stare</span>
                  <span>1.0x Baseline</span>
                  <span>2.5x Restless</span>
                </div>
              </div>

              {/* 5. Blink Cadence */}
              <div className="rounded-md border border-slate-200/80 bg-white p-2 shadow-xs">
                <div className="flex items-center justify-between text-[11px]">
                  <label
                    htmlFor="emotion-blink-cadence"
                    className="font-medium text-slate-700"
                    title="Spontaneous blink cadence multiplier (suppressed in shock/freeze, rapid flutter in fatigue/anxiety)"
                  >
                    Blink Cadence (眨眼频度)
                  </label>
                  <span className="font-mono tabular-nums text-slate-900">
                    {(activeVal.blinkCadence ?? 1.0).toFixed(2)}x
                  </span>
                </div>
                <input
                  id="emotion-blink-cadence"
                  type="range"
                  min={20}
                  max={300}
                  step={5}
                  value={Math.round((activeVal.blinkCadence ?? 1.0) * 100)}
                  onChange={(e) =>
                    updateMapping({ blinkCadence: Number(e.target.value) / 100 })
                  }
                  className="mt-1 h-1.5 w-full cursor-pointer accent-blue-500"
                />
                <div className="mt-0.5 flex justify-between text-[9px] text-slate-400">
                  <span>0.2x Inhibited</span>
                  <span>1.0x Normal</span>
                  <span>3.0x Flutter</span>
                </div>
              </div>

              {/* 6. Catchlight & Glisten */}
              <div className="rounded-md border border-slate-200/80 bg-white p-2 shadow-xs">
                <div className="flex items-center justify-between text-[11px]">
                  <label
                    htmlFor="emotion-catchlight"
                    className="font-medium text-slate-700"
                    title="Corneal specular sparkle & tear-film glisten multiplier (tearful sadness/sparkling joy vs dry fatigue)"
                  >
                    Catchlight &amp; Glisten (眼神光水润)
                  </label>
                  <span className="font-mono tabular-nums text-slate-900">
                    {Math.round((activeVal.catchlight ?? 1.0) * 100)}%
                  </span>
                </div>
                <input
                  id="emotion-catchlight"
                  type="range"
                  min={40}
                  max={200}
                  step={5}
                  value={Math.round((activeVal.catchlight ?? 1.0) * 100)}
                  onChange={(e) =>
                    updateMapping({ catchlight: Number(e.target.value) / 100 })
                  }
                  className="mt-1 h-1.5 w-full cursor-pointer accent-blue-500"
                />
                <div className="mt-0.5 flex justify-between text-[9px] text-slate-400">
                  <span>40% Dull</span>
                  <span>100% Clear</span>
                  <span>200% Glistening</span>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Smooth Transition Interpolation Duration */}
      <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
        <div>
          <label
            htmlFor="emotion-transition-ms"
            className="text-[11px] font-medium text-slate-800 whitespace-nowrap"
          >
            Transition Smoothness (切换平滑插值)
          </label>
          <p className="text-[10px] text-slate-500">
            Smooth exponential blend duration when switching emotions
          </p>
        </div>
        <div className="flex flex-1 min-w-[170px] max-w-xs items-center gap-2.5">
          <input
            id="emotion-transition-ms"
            type="range"
            min={0}
            max={900}
            step={20}
            value={emotionTransitionMs}
            onChange={(e) => setEmotionTransitionMs(Number(e.target.value))}
            className="h-1.5 flex-1 cursor-pointer accent-blue-600"
          />
          <span className="w-14 text-right font-mono text-[11px] tabular-nums text-slate-700">
            {emotionTransitionMs <= 5 ? 'Instant' : `${emotionTransitionMs}ms`}
          </span>
        </div>
      </div>

      {/* JSON Import/Export & AI Rule-Driven Definition Drawer */}
      <div className="border-t border-slate-200/80 pt-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => {
              setShowEmotionJsonAiPanel((prev) => {
                const next = !prev;
                if (next) {
                  setEmotionJsonText(
                    serializeEmotionOcularConfigJson(
                      emotionOcularMap,
                      emotionTransitionMs,
                      true
                    )
                  );
                }
                return next;
              });
            }}
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100 min-h-[44px] sm:min-h-[36px] cursor-pointer"
          >
            <Code2 className="h-3.5 w-3.5 text-blue-600" />
            <span>
              JSON Import &amp; AI Rule Assistant (JSON 导入 / AI 辅助定义)
            </span>
            <ChevronDown
              className={`h-3.5 w-3.5 text-slate-500 transition-transform ${
                showEmotionJsonAiPanel ? 'rotate-180' : ''
              }`}
            />
          </button>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => void handleCopyPromptRules()}
              className={`inline-flex items-center gap-1 rounded-md border px-2 py-1 text-[10px] font-medium transition-colors min-h-[44px] sm:min-h-[36px] cursor-pointer ${
                copiedRules
                  ? 'border-emerald-400 bg-emerald-50 text-emerald-700'
                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100'
              }`}
              title="Copy formatted prompt rules and parameter definitions to clipboard for other LLMs"
            >
              {copiedRules ? (
                <Check className="h-3 w-3 text-emerald-600" />
              ) : (
                <Copy className="h-3 w-3 text-blue-600" />
              )}
              <span>{copiedRules ? 'Copied' : 'Copy Rules'}</span>
            </button>
            <input
              ref={emotionJsonFileInputRef}
              type="file"
              accept=".json,application/json"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) {
                  void handleEmotionOcularJsonFile(f);
                }
                e.currentTarget.value = '';
              }}
            />
            <button
              type="button"
              onClick={() => emotionJsonFileInputRef.current?.click()}
              className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-1 text-[10px] font-medium text-slate-700 hover:bg-slate-100 min-h-[44px] sm:min-h-[36px] cursor-pointer"
              title="Import emotion eyeball & eyelid closure definitions from a JSON file"
            >
              <FileUp className="h-3 w-3 text-emerald-600" />
              Import JSON
            </button>
            <button
              type="button"
              onClick={handleExportEmotionOcularJson}
              className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-1 text-[10px] font-medium text-slate-700 hover:bg-slate-100 min-h-[44px] sm:min-h-[36px] cursor-pointer"
              title="Export current emotion eyeball & eyelid closure JSON"
            >
              <FileDown className="h-3 w-3 text-blue-600" />
              Export JSON
            </button>
          </div>
        </div>

        {showEmotionJsonAiPanel && (
          <div className="mt-3 space-y-3 rounded-lg border border-slate-200 bg-white p-3">
            {/* AI Rule + Context Definition Assistant */}
            <div className="space-y-2 rounded-lg border border-blue-100 bg-blue-50/50 p-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-blue-950">
                  <Sparkles className="h-3.5 w-3.5 text-blue-600" />
                  AI Rule &amp; Context Generator (输入规则与语境由 AI 生成参数)
                </span>
                <div className="inline-flex rounded-md border border-blue-200 bg-white p-0.5 text-[10px]">
                  <button
                    type="button"
                    onClick={() => setEmotionAiScope('core')}
                    className={`rounded px-2 py-0.5 font-medium min-h-[44px] sm:min-h-[36px] cursor-pointer ${
                      emotionAiScope === 'core'
                        ? 'bg-blue-600 text-white'
                        : 'text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    Core 6
                  </button>
                  <button
                    type="button"
                    onClick={() => setEmotionAiScope('all')}
                    className={`rounded px-2 py-0.5 font-medium min-h-[44px] sm:min-h-[36px] cursor-pointer ${
                      emotionAiScope === 'all'
                        ? 'bg-blue-600 text-white'
                        : 'text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    All 24
                  </button>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-1">
                <span className="text-[10px] text-slate-500">Presets:</span>
                {[
                  {
                    label: 'Shy Streamer',
                    ctx: 'Friendly anime VTuber chatting on stream; slightly shy and expressive.',
                    rule: 'neutral centered at 0 closure; happy has warm +35% Duchenne squint, dilated pupil (1.18x) and 130% catchlight; sad averts gaze down-left (-0.18, -0.32) with 38% closure and 140% tear glisten; surprise widens -28% with 1.28x pupil and 1.5x saccades; fatigued droops 52% with slow blink cadence.',
                  },
                  {
                    label: 'Tired Detective',
                    ctx: 'Exhausted noir detective working a midnight interrogation case.',
                    rule: 'Keep baseline heavy-lidded feel: neutral has 14% closure; fatigued >= 60% closure looking down with 65% dull catchlight and 1.6x blink cadence; angry locks center gaze with 0.3x fixed stare, -50% furrowed brows, and 0.78x constricted pupils.',
                  },
                  {
                    label: 'Sharp Anchor',
                    ctx: 'Crisp studio news presenter maintaining steady camera eye contact.',
                    rule: 'Restrict |pupilX| <= 0.12 and |pupilY| <= 0.14 across all emotions; confident has 1.15x catchlight and steady 0.85x blink cadence; surprise widens -20% with 1.22x pupil; angry narrows 22% with 0.45x saccade lock.',
                  },
                ].map((ex) => (
                  <button
                    key={ex.label}
                    type="button"
                    onClick={() => {
                      setEmotionAiContext(ex.ctx);
                      setEmotionAiRule(ex.rule);
                    }}
                    className="rounded border border-blue-200 bg-white px-1.5 py-0.5 text-[10px] font-medium text-blue-700 hover:bg-blue-50 min-h-[44px] sm:min-h-[36px] cursor-pointer"
                  >
                    {ex.label}
                  </button>
                ))}
              </div>

              <div className="space-y-1.5">
                <input
                  type="text"
                  value={emotionAiContext}
                  onChange={(e) => setEmotionAiContext(e.target.value)}
                  placeholder="Context / Persona (e.g., Tired late-night streamer, tsundere character, calm news host...)"
                  className="w-full rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] text-slate-800 placeholder:text-slate-400 focus:border-blue-400 focus:outline-none"
                />
                <textarea
                  rows={2}
                  value={emotionAiRule}
                  onChange={(e) => setEmotionAiRule(e.target.value)}
                  placeholder="Mapping Rules (e.g., happy pupilY +0.18 & closure 0.25; sad looks down-left; fatigued closure >= 0.55; keep neutral centered)"
                  className="w-full rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] text-slate-800 placeholder:text-slate-400 focus:border-blue-400 focus:outline-none"
                />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void handleCopyPromptRules()}
                    className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-[11px] font-semibold border transition-colors min-h-[44px] sm:min-h-[36px] cursor-pointer ${
                      copiedRules
                        ? 'border-emerald-500 bg-emerald-50 text-emerald-700'
                        : 'border-blue-300 bg-white text-blue-700 hover:bg-blue-100/70'
                    }`}
                    title="Copy complete parameter rules and schema specification to clipboard to supply to ChatGPT, Claude, DeepSeek, or other LLMs"
                  >
                    {copiedRules ? (
                      <>
                        <Check className="h-3.5 w-3.5 text-emerald-600" />
                        <span>Copied Prompt Rules! (已复制规则)</span>
                      </>
                    ) : (
                      <>
                        <Copy className="h-3.5 w-3.5 text-blue-600" />
                        <span>Copy Rules for External LLM (复制提示词)</span>
                      </>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowPromptPreview((p) => !p)}
                    className="text-[10px] text-blue-600 hover:text-blue-800 underline cursor-pointer"
                  >
                    {showPromptPreview ? 'Hide Prompt Spec' : 'Preview Prompt Spec'}
                  </button>
                </div>
                <button
                  type="button"
                  disabled={isGeneratingEmotionJson}
                  onClick={() => void handleGenerateEmotionOcularWithAi()}
                  className="inline-flex items-center gap-1.5 rounded-md bg-blue-600 px-3 py-1 text-[11px] font-semibold text-white hover:bg-blue-700 disabled:opacity-50 min-h-[44px] sm:min-h-[36px] cursor-pointer"
                >
                  <Sparkles className="h-3 w-3" />
                  {isGeneratingEmotionJson
                    ? 'Generating...'
                    : 'Generate JSON with AI'}
                </button>
              </div>

              {showPromptPreview && (
                <div className="space-y-1.5 rounded-md border border-blue-200 bg-white p-2.5">
                  <div className="flex items-center justify-between text-[10px] text-slate-500">
                    <span className="font-semibold text-slate-700">
                      Full LLM Prompt &amp; Parameter Rules Specification:
                    </span>
                    <button
                      type="button"
                      onClick={() => void handleCopyPromptRules()}
                      className="font-medium text-blue-600 hover:underline cursor-pointer"
                    >
                      {copiedRules ? 'Copied!' : 'Copy to Clipboard'}
                    </button>
                  </div>
                  <textarea
                    readOnly
                    rows={8}
                    value={buildEmotionOcularPromptRules({
                      scope: emotionAiScope,
                      context: emotionAiContext,
                      rule: emotionAiRule,
                      subjectLabel: analysis.speciesOrLabel,
                      subjectType: analysis.subjectType,
                      mouthStyle: analysis.mouthStyle,
                      mouthPerspective: landmarks.mouthPerspective ?? null,
                      currentMap: emotionOcularMap,
                      transitionMs: emotionTransitionMs,
                    })}
                    className="w-full rounded border border-slate-200 bg-slate-50 p-2 font-mono text-[10px] leading-relaxed text-slate-800 select-all focus:outline-none"
                  />
                  <p className="text-[10px] text-slate-400">
                    Tip: Paste this prompt into any AI model (ChatGPT, Claude, DeepSeek, etc.). When it responds with JSON, paste the JSON into the editor below or import the file.
                  </p>
                </div>
              )}

              {emotionAiSummary && (
                <p className="rounded bg-white/90 px-2 py-1 text-[10px] text-blue-900 border border-blue-100">
                  {emotionAiSummary}
                </p>
              )}
            </div>

            {/* Direct JSON Editor & Import Actions */}
            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-[11px] font-semibold text-slate-700">
                  JSON Definition Editor (pupilX/Y: -1..1, eyelidClosure: -0.35..1)
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => void handleCopyPromptRules()}
                    className="rounded border border-blue-200 bg-blue-50/80 px-2 py-0.5 text-[10px] font-medium text-blue-700 hover:bg-blue-100 min-h-[44px] sm:min-h-[36px] cursor-pointer"
                    title="Copy formatted prompt rules and coordinate guide to supply to any external LLM"
                  >
                    {copiedRules ? 'Copied Prompt Rules' : 'Copy Prompt Rules'}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setEmotionJsonError(null);
                      setEmotionJsonNotice('Loaded current mappings into editor.');
                      setEmotionJsonText(
                        serializeEmotionOcularConfigJson(
                          emotionOcularMap,
                          emotionTransitionMs,
                          true
                        )
                      );
                    }}
                    className="rounded border border-slate-200 bg-slate-50 px-2 py-0.5 text-[10px] font-medium text-slate-600 hover:bg-slate-100 min-h-[44px] sm:min-h-[36px] cursor-pointer"
                  >
                    Load Current JSON
                  </button>
                </div>
              </div>

              <textarea
                rows={7}
                spellCheck={false}
                value={emotionJsonText}
                onChange={(e) => setEmotionJsonText(e.target.value)}
                className="w-full rounded-md border border-slate-200 bg-slate-950 p-2.5 font-mono text-[10.5px] leading-relaxed text-emerald-300 focus:border-blue-500 focus:outline-none"
              />

              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() =>
                      applyEmotionOcularJsonText(emotionJsonText, 'merge')
                    }
                    className="rounded-md bg-blue-600 px-2.5 py-1 text-[11px] font-medium text-white hover:bg-blue-700 min-h-[44px] sm:min-h-[36px] cursor-pointer"
                  >
                    Apply JSON (Merge)
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      applyEmotionOcularJsonText(emotionJsonText, 'replace')
                    }
                    className="rounded-md border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100 min-h-[44px] sm:min-h-[36px] cursor-pointer"
                  >
                    Replace All
                  </button>
                </div>
                <span className="text-[10px] text-slate-400">
                  Supports normalized (-1..1) or % (-100..100) values
                </span>
              </div>

              {emotionJsonError && (
                <p className="rounded-md border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-[11px] text-rose-700">
                  {emotionJsonError}
                </p>
              )}
              {emotionJsonNotice && !emotionJsonError && (
                <p className="rounded-md border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 text-[11px] text-emerald-700">
                  {emotionJsonNotice}
                </p>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
