/**
 * 口齿调试台状态层：页签/预览模式/折叠区/音素与表情锚点编辑状态，
 * 以及由配置派生的 schematic/牙釉色/选中口型。视图组件只消费返回值，
 * 不再各自持有跨区状态（单一状态源）。
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import { DEFAULT_VISEME_TUNING_ENTRY } from '../../../../core/anchorStorage';
import { resolveOralPaletteFast } from '../../../../core/dentalConfig';
import { DEFAULT_EMOTION_MOUTH_POSE } from '../../../../core/emotionMouthPresets';
import { ALL_EXPRESSION_OPTIONS } from '../../../../core/options';
import { ORAL_VISEME_PRESETS } from '../../../../core/oralPresets';
import type { AvatarExpression, VisemeEdgeAnchors, VisemeTuningId } from '../../../../core/types';
import { setPreviewPhonemeEdgeAnchors } from '../../../../player/api/phonemeVisemes';
import { buildOralSchematic } from '../schematic';
import { oralSectionDomId, type OralPreviewMode, type OralSection } from '../catalog';
import type { OralDebugStudioProps, OralWorkbenchTab } from '../types';
import type { ActivePhonemeEdgeEditorState } from '../panels/PhonemeLibraryPanel';
import { useToothArchEditing } from './useToothArchEditing';

export function useOralStudioState(props: OralDebugStudioProps) {
  const {
    mouthStyle, dentalConfig, onChangeDentalConfig, mouthExpressiveConfig, onChangeMouthExpressiveConfig,
    oralDebugActive, onToggleOralDebugActive, oralDebugAutoCycle, onToggleOralDebugAutoCycle,
    oralParams, onChangeOralParams, isLive, sourceCanvasRef, landmarks, teethBalance, teethGap,
    avatarExpression, onPreviewExpression, focusRequest,
  } = props;
  const canRealPreview = Boolean(sourceCanvasRef && landmarks);
  const [activeTab, setActiveTab] = useState<OralWorkbenchTab>(focusRequest?.tab ?? 'visemes');
  const [selectedEmotionExpr, setSelectedEmotionExpr] = useState<AvatarExpression>(
    focusRequest?.emotionId ?? (avatarExpression && avatarExpression !== 'neutral' ? avatarExpression : 'happy'));
  const [previewMode, setPreviewMode] = useState<OralPreviewMode>(canRealPreview ? 'real' : 'schematic');
  const [mobilePreviewCollapsed, setMobilePreviewCollapsed] = useState(false);
  const [phonemePreviewLabel, setPhonemePreviewLabel] = useState<string | null>(null);
  const [phonemeEdgeState, setPhonemeEdgeState] = useState<ActivePhonemeEdgeEditorState | null>(null);
  const [showPoseDebugger, setShowPoseDebugger] = useState(false);
  const [showExpressionCards, setShowExpressionCards] = useState(false);
  const [shapeModalState, setShapeModalState] = useState<{ open: boolean; tab: 'overview' | 'prompt' | 'import' }>({ open: false, tab: 'overview' });

  useEffect(() => {
    if (!focusRequest) return;
    setActiveTab(focusRequest.tab);
    if (canRealPreview && (focusRequest.tab === 'emotionMouth' || focusRequest.tab === 'visemes' || focusRequest.tab === 'phonemes')) setPreviewMode('real');
    if (focusRequest.emotionId) {
      setSelectedEmotionExpr(focusRequest.emotionId);
      if (focusRequest.tab === 'emotionMouth') {
        if (!isLive) {
          if (oralDebugAutoCycle) onToggleOralDebugAutoCycle(false);
          if (oralDebugActive) onToggleOralDebugActive(false);
        }
        onPreviewExpression?.(focusRequest.emotionId);
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusRequest?.nonce]);

  const tooth = useToothArchEditing({ mouthStyle, dentalConfig, onChangeDentalConfig });
  const [selectedVisemeTune, setSelectedVisemeTune] = useState<VisemeTuningId>('oh');
  const oralPal = useMemo(() => resolveOralPaletteFast(dentalConfig), [dentalConfig]);
  const schematic = useMemo(() => previewMode === 'schematic'
    ? buildOralSchematic({ dentalConfig, mouthExpressiveConfig, mouthStyle, oralPal, oralParams, teethBalance, teethGap })
    : null,
  [previewMode, dentalConfig, mouthExpressiveConfig, mouthStyle, oralPal, oralParams, teethBalance, teethGap]);
  const enamelHex = useMemo(() => {
    const b = Math.max(0.65, Math.min(1.25, dentalConfig.enamelBright ?? 1));
    return `rgb(${Math.min(255, Math.round(244 * b))}, ${Math.min(255, Math.round(241 * b))}, ${Math.min(255, Math.round(234 * b))})`;
  }, [dentalConfig.enamelBright]);

  const selectedVisemeEntry = useMemo(() => ({
    ...DEFAULT_VISEME_TUNING_ENTRY, ...(mouthExpressiveConfig.visemeTuning?.[selectedVisemeTune] ?? {}),
  }), [mouthExpressiveConfig.visemeTuning, selectedVisemeTune]);
  const selectedVisemeMeta = useMemo(
    () => ORAL_VISEME_PRESETS.find((p) => p.id === selectedVisemeTune), [selectedVisemeTune]);
  const selectedEmotionMouthEntry = mouthExpressiveConfig.emotionMouthShapes?.[selectedEmotionExpr];
  const selectedEmotionMeta = useMemo(
    () => ALL_EXPRESSION_OPTIONS.find((o) => o.id === selectedEmotionExpr), [selectedEmotionExpr]);

  const handleChangeSelectedEdgeAnchors = useCallback((next: VisemeEdgeAnchors | undefined) => {
    onChangeMouthExpressiveConfig({
      ...mouthExpressiveConfig,
      visemeTuning: { ...(mouthExpressiveConfig.visemeTuning ?? {}),
        [selectedVisemeTune]: { ...selectedVisemeEntry, edgeAnchors: next } },
    });
    if (!isLive) {
      if (!oralDebugActive) onToggleOralDebugActive(true);
      if (oralDebugAutoCycle) {
        onToggleOralDebugAutoCycle(false);
        if (selectedVisemeMeta) onChangeOralParams({ ...selectedVisemeMeta.pose });
      }
    }
  }, [mouthExpressiveConfig, onChangeMouthExpressiveConfig, selectedVisemeTune, selectedVisemeEntry,
    isLive, oralDebugActive, onToggleOralDebugActive, oralDebugAutoCycle, onToggleOralDebugAutoCycle,
    selectedVisemeMeta, onChangeOralParams]);

  const handleChangeEmotionEdgeAnchors = useCallback((next: VisemeEdgeAnchors | undefined) => {
    const prevMap = mouthExpressiveConfig.emotionMouthShapes ?? {};
    const prevEntry = prevMap[selectedEmotionExpr];
    onChangeMouthExpressiveConfig({
      ...mouthExpressiveConfig,
      emotionMouthShapes: { ...prevMap, [selectedEmotionExpr]: {
        enabled: true, presetId: prevEntry?.presetId ?? 'custom', label: prevEntry?.label ?? '自定义锚点嘴型',
        pose: prevEntry?.pose ?? { ...DEFAULT_EMOTION_MOUTH_POSE }, strength: prevEntry?.strength ?? 0.9,
        speechBlend: prevEntry?.speechBlend ?? 0.22, edgeAnchors: next } },
    });
    if (!isLive) {
      if (oralDebugAutoCycle) onToggleOralDebugAutoCycle(false);
      if (oralDebugActive) onToggleOralDebugActive(false);
    }
    onPreviewExpression?.(selectedEmotionExpr);
  }, [mouthExpressiveConfig, onChangeMouthExpressiveConfig, selectedEmotionExpr, isLive,
    oralDebugAutoCycle, onToggleOralDebugAutoCycle, oralDebugActive, onToggleOralDebugActive, onPreviewExpression]);

  const handleSwitchTab = useCallback((tab: OralWorkbenchTab) => {
    setActiveTab(tab);
    if ((tab === 'phonemes' || tab === 'visemes' || tab === 'emotionMouth') && canRealPreview) setPreviewMode('real');
    // 舌头编排默认看 3D 舌头实时预览（粘性预览列，编辑时一直可见）；
    // 页内切到样式/形状分区时 TongueTab 会再切回真人预览。
    if (tab === 'tongue') setPreviewMode('tongue3d');
    if (tab === 'emotionMouth') {
      if (!isLive) {
        if (oralDebugAutoCycle) onToggleOralDebugAutoCycle(false);
        if (oralDebugActive) onToggleOralDebugActive(false);
      }
      onPreviewExpression?.(selectedEmotionExpr);
    }
    if (tab !== 'phonemes') {
      setPhonemePreviewLabel(null); setPhonemeEdgeState(null); setPreviewPhonemeEdgeAnchors(null, false);
    }
  }, [canRealPreview, isLive, oralDebugAutoCycle, onToggleOralDebugAutoCycle,
    oralDebugActive, onToggleOralDebugActive, onPreviewExpression, selectedEmotionExpr]);

  /** 搜索/快捷入口跳转：切页签 → 展开折叠区 → 切预览 → 滚动定位。 */
  const jumpToSection = useCallback((section: OralSection) => {
    handleSwitchTab(section.tab);
    if (section.expand === 'expression') setShowExpressionCards(true);
    if (section.expand === 'pose') setShowPoseDebugger(true);
    if (section.preview) setPreviewMode(section.preview);
    window.setTimeout(() => {
      document.getElementById(oralSectionDomId(section.id))
        ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 60);
  }, [handleSwitchTab]);

  const activePreviewLabel = activeTab === 'phonemes' && phonemePreviewLabel
    ? phonemePreviewLabel
    : activeTab === 'emotionMouth'
      ? `表情 · ${selectedEmotionMeta?.zh ?? selectedEmotionExpr}`
      : selectedVisemeMeta?.label ?? selectedVisemeTune.toUpperCase();

  return {
    canRealPreview, activeTab, handleSwitchTab, jumpToSection,
    selectedEmotionExpr, setSelectedEmotionExpr, previewMode, setPreviewMode,
    mobilePreviewCollapsed, setMobilePreviewCollapsed,
    setPhonemePreviewLabel, phonemeEdgeState, setPhonemeEdgeState,
    showPoseDebugger, setShowPoseDebugger, showExpressionCards, setShowExpressionCards,
    shapeModalState, setShapeModalState, tooth, selectedVisemeTune, setSelectedVisemeTune, oralPal, schematic, enamelHex,
    selectedVisemeEntry, selectedEmotionMouthEntry,
    handleChangeSelectedEdgeAnchors, handleChangeEmotionEdgeAnchors, activePreviewLabel,
  };
}
