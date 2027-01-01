// 表演 · 高级 / EmotionMappingSection（从 AdvancedSection 拆出，JSX 原样搬移）。
import { CollapsibleSection } from '../../../ui/primitives';
import { EmotionOcularPanel } from '../../EmotionOcularPanel';
import type { PerformanceTabProps } from '../types';

type Props = Pick<PerformanceTabProps, 'analysis' | 'applyEmotionOcularJsonText' | 'avatarExpressionRef' | 'browLidCoupling' | 'configEmotionId' | 'copiedRules' | 'emotionAiContext' | 'emotionAiRule' | 'emotionAiScope' | 'emotionAiSummary' | 'emotionJsonError' | 'emotionJsonFileInputRef' | 'emotionJsonNotice' | 'emotionJsonText' | 'emotionOcularMap' | 'emotionTransitionMs' | 'handleCopyPromptRules' | 'handleEmotionOcularJsonFile' | 'handleExportEmotionOcularJson' | 'handleGenerateEmotionOcularWithAi' | 'isGeneratingEmotionJson' | 'landmarks' | 'previewEmotionMappingOnStage' | 'setAutoExpression' | 'setAvatarExpression' | 'setConfigEmotionId' | 'setEmotionAiContext' | 'setEmotionAiRule' | 'setEmotionAiScope' | 'setEmotionJsonError' | 'setEmotionJsonNotice' | 'setEmotionJsonText' | 'setEmotionOcularMap' | 'setEmotionTransitionMs' | 'setPreviewEmotionMappingOnStage' | 'setShowEmotionJsonAiPanel' | 'setShowEmotionRealismAdvanced' | 'setShowPromptPreview' | 'showEmotionJsonAiPanel' | 'showEmotionRealismAdvanced' | 'showPromptPreview' | 'standbyOcularVersionRef'> & { focusId?: string | null };

export function EmotionMappingSection(props: Props) {
  const { analysis, applyEmotionOcularJsonText, avatarExpressionRef, browLidCoupling, configEmotionId, copiedRules, emotionAiContext, emotionAiRule, emotionAiScope, emotionAiSummary, emotionJsonError, emotionJsonFileInputRef, emotionJsonNotice, emotionJsonText, emotionOcularMap, emotionTransitionMs, handleCopyPromptRules, handleEmotionOcularJsonFile, handleExportEmotionOcularJson, handleGenerateEmotionOcularWithAi, isGeneratingEmotionJson, landmarks, previewEmotionMappingOnStage, setAutoExpression, setAvatarExpression, setConfigEmotionId, setEmotionAiContext, setEmotionAiRule, setEmotionAiScope, setEmotionJsonError, setEmotionJsonNotice, setEmotionJsonText, setEmotionOcularMap, setEmotionTransitionMs, setPreviewEmotionMappingOnStage, setShowEmotionJsonAiPanel, setShowEmotionRealismAdvanced, setShowPromptPreview, showEmotionJsonAiPanel, showEmotionRealismAdvanced, showPromptPreview, standbyOcularVersionRef, focusId } = props;
  return (
    <>
      <CollapsibleSection forceOpen={focusId==='emotion-ocular'} title="情绪 → 眼部映射（瞳孔/眼睑/生理微动 · JSON/AI 规则）">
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
      </CollapsibleSection>

    </>
  );
}
