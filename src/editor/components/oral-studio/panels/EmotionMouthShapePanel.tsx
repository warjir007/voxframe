import React, { useMemo } from 'react';
import { Eye, Link2, RotateCcw, Sparkles, Unlink2 } from 'lucide-react';
import { countDirtyVisemeEdgeAnchors } from '../../../../core/anchorStorage';
import {
  DEFAULT_EMOTION_MOUTH_POSE,
  EMOTION_MOUTH_SHAPE_PRESETS,
  createEmotionMouthShapeFromPreset,
} from '../../../../core/emotionMouthPresets';
import { ALL_EXPRESSION_OPTIONS } from '../../../../core/options';
import { ORAL_VISEME_PRESETS } from '../../../../core/oralPresets';
import type {
  AvatarExpression,
  EmotionMouthShapeConfig,
  EmotionMouthShapePose,
  EmotionOcularConfigMap,
  MouthExpressiveConfig,
} from '../../../../core/types';
import { SliderRow } from '../../../ui/primitives';

interface EmotionMouthShapePanelProps {
  selectedExpr: AvatarExpression;
  onSelectExpr: (expr: AvatarExpression) => void;
  emotionOcularMap?: EmotionOcularConfigMap;
  mouthExpressiveConfig: MouthExpressiveConfig;
  onChangeMouthExpressiveConfig: (next: MouthExpressiveConfig) => void;
  oralDebugActive: boolean;
  onToggleOralDebugActive: (active: boolean) => void;
  oralDebugAutoCycle: boolean;
  onToggleOralDebugAutoCycle: (auto: boolean) => void;
  isLive: boolean;
  onPreviewExpressionOnStage?: (expr: AvatarExpression) => void;
}

const POSE_SLIDERS: Array<{
  key: keyof EmotionMouthShapePose;
  label: string;
  min: number;
  max: number;
  step: number;
  hint: string;
}> = [
  { key: 'openness', label: '张口幅度', min: 0, max: 1, step: 0.01, hint: '0 闭口 ~ 1 张大嘴' },
  { key: 'spread', label: '嘴角展收', min: -1, max: 1, step: 0.02, hint: '负值收拢，正值微笑拉宽' },
  { key: 'roundness', label: '圆唇嘟嘴', min: 0, max: 1, step: 0.01, hint: 'O / U 向前聚拢程度' },
  { key: 'lipPress', label: '双唇抿紧', min: 0, max: 1, step: 0.01, hint: '闭唇压紧程度' },
  { key: 'labiodental', label: '下唇内收', min: 0, max: 1, step: 0.01, hint: '轻咬/内收下唇感' },
];

export const EmotionMouthShapePanel: React.FC<EmotionMouthShapePanelProps> = ({
  selectedExpr,
  onSelectExpr,
  emotionOcularMap,
  mouthExpressiveConfig,
  onChangeMouthExpressiveConfig,
  oralDebugActive,
  onToggleOralDebugActive,
  oralDebugAutoCycle,
  onToggleOralDebugAutoCycle,
  isLive,
  onPreviewExpressionOnStage,
}) => {
  const options = useMemo(() => {
    const customKeys = Object.keys(emotionOcularMap ?? {}).filter(
      (k) => !ALL_EXPRESSION_OPTIONS.some((o) => o.id === k)
    );
    return [
      ...ALL_EXPRESSION_OPTIONS,
      ...customKeys.map((k) => ({
        id: k as AvatarExpression,
        label: k.charAt(0).toUpperCase() + k.slice(1),
        zh: undefined as string | undefined,
      })),
    ];
  }, [emotionOcularMap]);

  const emoMap = mouthExpressiveConfig.emotionMouthShapes ?? {};
  const currentConfig: EmotionMouthShapeConfig | undefined = emoMap[selectedExpr];
  const isEnabled = Boolean(currentConfig?.enabled);
  const currentPose: EmotionMouthShapePose = currentConfig?.pose ?? DEFAULT_EMOTION_MOUTH_POSE;
  const dirtyAnchorCount = countDirtyVisemeEdgeAnchors(currentConfig?.edgeAnchors);

  const ensureStagePreview = (expr: AvatarExpression) => {
    if (!isLive) {
      if (oralDebugAutoCycle) onToggleOralDebugAutoCycle(false);
      // Turn off manual oral debug pose so the stage renders the real expression-linked mouth shape + anchors 1:1
      if (oralDebugActive) onToggleOralDebugActive(false);
    }
    onPreviewExpressionOnStage?.(expr);
  };

  const updateExprEntry = (next: EmotionMouthShapeConfig | undefined) => {
    const nextMap = { ...emoMap };
    if (!next) {
      delete nextMap[selectedExpr];
    } else {
      nextMap[selectedExpr] = next;
    }
    onChangeMouthExpressiveConfig({
      ...mouthExpressiveConfig,
      emotionMouthShapes: Object.keys(nextMap).length > 0 ? nextMap : undefined,
    });
  };

  const handleToggleEnable = () => {
    if (isEnabled) {
      updateExprEntry(
        currentConfig
          ? { ...currentConfig, enabled: false }
          : undefined
      );
      return;
    }
    if (currentConfig) {
      updateExprEntry({ ...currentConfig, enabled: true });
    } else {
      const smile = EMOTION_MOUTH_SHAPE_PRESETS[0];
      updateExprEntry(createEmotionMouthShapeFromPreset(smile));
    }
    ensureStagePreview(selectedExpr);
  };

  const handleApplyTemplate = (presetId: string) => {
    const builtIn = EMOTION_MOUTH_SHAPE_PRESETS.find((p) => p.id === presetId);
    if (builtIn) {
      updateExprEntry(createEmotionMouthShapeFromPreset(builtIn, currentConfig));
      ensureStagePreview(selectedExpr);
      return;
    }
    const viseme = ORAL_VISEME_PRESETS.find((p) => p.id === presetId);
    if (viseme) {
      updateExprEntry({
        enabled: true,
        presetId: `viseme:${viseme.id}`,
        label: `音素 ${viseme.label}`,
        pose: {
          openness: viseme.pose.openness,
          spread: viseme.pose.spread,
          roundness: viseme.pose.roundness,
          lipPress: viseme.pose.lipPress,
          labiodental: viseme.pose.labiodental,
        },
        strength: currentConfig?.strength ?? 0.9,
        speechBlend: currentConfig?.speechBlend ?? 0.22,
        // Keep clean anchors when switching to a viseme starting pose
        edgeAnchors: undefined,
      });
      ensureStagePreview(selectedExpr);
    }
  };

  const handleUpdatePose = (key: keyof EmotionMouthShapePose, val: number) => {
    const nextPose: EmotionMouthShapePose = { ...currentPose, [key]: val };
    updateExprEntry({
      enabled: true,
      presetId: 'custom',
      label: currentConfig?.label && currentConfig.presetId === 'custom' ? currentConfig.label : '自定义锚点嘴型',
      pose: nextPose,
      strength: currentConfig?.strength ?? 0.9,
      speechBlend: currentConfig?.speechBlend ?? 0.22,
      edgeAnchors: currentConfig?.edgeAnchors,
    });
    ensureStagePreview(selectedExpr);
  };

  const handleResetCurrent = () => {
    updateExprEntry(undefined);
    ensureStagePreview(selectedExpr);
  };

  const currentMeta = options.find((o) => o.id === selectedExpr);
  const linkedCount = Object.values(emoMap).filter((v) => v?.enabled).length;

  return (
    <div className="space-y-3.5">
      {/* Header & Expression Selector */}
      <div className="rounded-xl border border-slate-200 bg-white p-3.5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="min-w-0">
            <h3 className="text-xs font-semibold text-slate-900 flex items-center gap-1.5">
              <Link2 className="h-3.5 w-3.5 text-indigo-600" />
              表情关联嘴型与锚点定制
              {linkedCount > 0 && (
                <span className="rounded bg-indigo-50 px-1.5 py-0.5 text-[10px] font-medium text-indigo-700">
                  已关联 {linkedCount}
                </span>
              )}
            </h3>
            <p className="mt-0.5 text-[10.5px] text-slate-500">
              在左侧真人预览图上直接拖动嘴唇边缘锚点（可加自定义点）塑造专属嘴型；说话时会自动柔和衰减以保证口型同步准确。
            </p>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => ensureStagePreview(selectedExpr)}
              className="inline-flex min-h-[32px] items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              <Eye className="h-3 w-3" />
              预览此表情
            </button>
            <button
              type="button"
              onClick={handleToggleEnable}
              className={`inline-flex min-h-[32px] items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-medium transition-colors cursor-pointer ${
                isEnabled
                  ? 'bg-indigo-600 text-white hover:bg-indigo-700'
                  : 'border border-indigo-200 bg-indigo-50 text-indigo-700 hover:bg-indigo-100'
              }`}
            >
              {isEnabled ? (
                <>
                  <Link2 className="h-3 w-3" />
                  已启用关联
                </>
              ) : (
                <>
                  <Unlink2 className="h-3 w-3" />
                  启用关联
                </>
              )}
            </button>
          </div>
        </div>

        {/* Horizontal scrollable expression chips (mobile-friendly) */}
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1 -mx-1 px-1">
          {options.map((opt) => {
            const active = opt.id === selectedExpr;
            const cfg = emoMap[opt.id];
            const linked = Boolean(cfg?.enabled);
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => {
                  onSelectExpr(opt.id);
                  ensureStagePreview(opt.id);
                }}
                className={`relative inline-flex shrink-0 items-center gap-1 rounded-lg px-2.5 py-1.5 text-[11.5px] font-medium transition-colors cursor-pointer whitespace-nowrap min-h-[34px] ${
                  active
                    ? 'bg-slate-900 text-white shadow-xs'
                    : linked
                      ? 'border border-indigo-200 bg-indigo-50/70 text-indigo-800 hover:bg-indigo-100/80'
                      : 'border border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
                }`}
              >
                {linked && (
                  <span
                    className={`h-1.5 w-1.5 rounded-full ${active ? 'bg-indigo-300' : 'bg-indigo-500'}`}
                  />
                )}
                {opt.zh ?? opt.label}
              </button>
            );
          })}
        </div>

        {/* Active expression status line */}
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-slate-50 px-2.5 py-1.5 text-[11px] text-slate-600">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="font-medium text-slate-800">
              {currentMeta ? `${currentMeta.label}${currentMeta.zh ? ` · ${currentMeta.zh}` : ''}` : selectedExpr}
            </span>
            {isEnabled ? (
              <span className="text-indigo-700 font-medium">
                {currentConfig?.label || '自定义嘴型'}
                {dirtyAnchorCount > 0 ? ` · ${dirtyAnchorCount} 个锚点已微调` : ''}
              </span>
            ) : (
              <span className="text-slate-400">当前使用默认嘴型耦合</span>
            )}
          </div>
          {currentConfig && (
            <button
              type="button"
              onClick={handleResetCurrent}
              className="inline-flex items-center gap-1 text-[10.5px] text-slate-500 hover:text-rose-600 cursor-pointer"
            >
              <RotateCcw className="h-3 w-3" />
              清除关联
            </button>
          )}
        </div>
      </div>

      {/* Quick Mouth Shape Templates */}
      <div className="rounded-xl border border-slate-200 bg-white p-3.5 space-y-2.5">
        <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-800">
          <Sparkles className="h-3.5 w-3.5 text-amber-500" />
          快速选择嘴型模板
          <span className="font-normal text-[10.5px] text-slate-400">
            选中后可在左侧真人图拖动锚点继续精雕
          </span>
        </div>

        <div className="grid grid-cols-3 sm:grid-cols-3 gap-1.5">
          {EMOTION_MOUTH_SHAPE_PRESETS.map((preset) => {
            const active = isEnabled && currentConfig?.presetId === preset.id;
            return (
              <button
                key={preset.id}
                type="button"
                onClick={() => handleApplyTemplate(preset.id)}
                className={`rounded-lg border px-2 py-2 text-left transition-colors cursor-pointer min-h-[46px] ${
                  active
                    ? 'border-indigo-500 bg-indigo-50 text-indigo-900 ring-1 ring-indigo-500/20'
                    : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                }`}
              >
                <div className="text-[11.5px] font-medium truncate">{preset.label}</div>
                <div className="text-[10px] text-slate-400 truncate mt-0.5">{preset.hint}</div>
              </button>
            );
          })}
        </div>

        {/* Also allow picking any built-in viseme pose as starting mouth shape */}
        <div className="pt-1 border-t border-slate-100 space-y-1.5">
          <div className="text-[10.5px] font-medium text-slate-500">或从基础音素口型起步</div>
          <div className="flex flex-wrap gap-1">
            {ORAL_VISEME_PRESETS.map((vp) => {
              const active = isEnabled && currentConfig?.presetId === `viseme:${vp.id}`;
              return (
                <button
                  key={vp.id}
                  type="button"
                  onClick={() => handleApplyTemplate(vp.id)}
                  className={`rounded-md px-2 py-1 text-[10.5px] font-medium transition-colors cursor-pointer ${
                    active
                      ? 'bg-indigo-600 text-white'
                      : 'border border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  {vp.label}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Blend Weights & Base Pose Fine-tuning */}
      {isEnabled && (
        <div className="rounded-xl border border-slate-200 bg-white p-3.5 space-y-3">
          <div className="text-xs font-semibold text-slate-800">融合强度与基础姿态</div>
          <div className="space-y-2.5">
            <SliderRow
              label="静态表情权重"
              hint="静止时显示自定义嘴型的比例（100% 与左侧锚点 1:1 对应）"
              value={Math.round((currentConfig?.strength ?? 0.9) * 100)}
              min={10}
              max={100}
              step={5}
              onChange={(v) => {
                updateExprEntry({
                  ...(currentConfig ?? { enabled: true, strength: 0.9, speechBlend: 0.22 }),
                  enabled: true,
                  strength: Math.round(v) / 100,
                });
                ensureStagePreview(selectedExpr);
              }}
              format={(v) => `${Math.round(v)}%`}
            />
            <SliderRow
              label="说话时保留"
              hint="推荐 15%~30%，既保留情绪感又不影响口型同步清晰度"
              value={Math.round((currentConfig?.speechBlend ?? 0.22) * 100)}
              min={0}
              max={80}
              step={2}
              onChange={(v) => {
                updateExprEntry({
                  ...(currentConfig ?? { enabled: true, strength: 0.9, speechBlend: 0.22 }),
                  enabled: true,
                  speechBlend: Math.round(v) / 100,
                });
              }}
              format={(v) => `${Math.round(v)}%`}
            />
          </div>

          <div className="pt-2 border-t border-slate-100 space-y-2.5">
            <div className="text-[11px] font-medium text-slate-600">
              基础开合姿态（轮廓细节直接拖左侧锚点）
            </div>
            {POSE_SLIDERS.map((s) => (
              <SliderRow
                key={s.key}
                label={s.label}
                hint={s.hint}
                value={currentPose[s.key]}
                min={s.min}
                max={s.max}
                step={s.step}
                onChange={(v) => handleUpdatePose(s.key, v)}
                format={(v) => (s.min < 0 ? (v > 0 ? `+${v.toFixed(2)}` : v.toFixed(2)) : `${Math.round(v * 100)}%`)}
              />
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
