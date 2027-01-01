// 表演 · 高级：组装器。四个领域子区在 ./advanced/（调试面板 / 情绪眼部
// 映射 / 人物分层 / 身体骨骼），各自 Pick 窄 props；focusId 由目录搜索
// 跳转传入，自动展开对应折叠区。
import { DebugPanelsSection } from './advanced/DebugPanelsSection';
import { EmotionMappingSection } from './advanced/EmotionMappingSection';
import { LayeringSection } from './advanced/LayeringSection';
import { BodyRigSection } from './advanced/BodyRigSection';
import { performanceFocusDomId } from './catalog';
import type { PerformanceTabProps } from './types';

type Props = Pick<PerformanceTabProps,
  'analysis' | 'applyEmotionOcularJsonText' | 'avatarExpressionRef' | 'browLidCoupling' |
  'configEmotionId' | 'copiedRules' | 'emotionAiContext' | 'emotionAiRule' | 'emotionAiScope' |
  'emotionAiSummary' | 'emotionJsonError' | 'emotionJsonFileInputRef' | 'emotionJsonNotice' |
  'emotionJsonText' | 'emotionOcularMap' | 'emotionTransitionMs' | 'handleCopyPromptRules' |
  'handleEmotionOcularJsonFile' | 'handleExportEmotionOcularJson' |
  'handleGenerateEmotionOcularWithAi' | 'isGeneratingEmotionJson' | 'landmarks' |
  'previewEmotionMappingOnStage' | 'setAutoExpression' | 'setAvatarExpression' |
  'setConfigEmotionId' | 'setEmotionAiContext' | 'setEmotionAiRule' | 'setEmotionAiScope' |
  'setEmotionJsonError' | 'setEmotionJsonNotice' | 'setEmotionJsonText' | 'setEmotionOcularMap' |
  'setEmotionTransitionMs' | 'setPreviewEmotionMappingOnStage' | 'setShowEmotionJsonAiPanel' |
  'setShowEmotionRealismAdvanced' | 'setShowPromptPreview' | 'showEmotionJsonAiPanel' |
  'showEmotionRealismAdvanced' | 'showPromptPreview' | 'standbyOcularVersionRef' |
  'bodyRig' | 'setBodyRig' | 'showBodySkeleton' | 'setShowBodySkeleton' | 'portraitSrc' |
  'handleExportBodyRigJson' | 'showExternalDrivePanel' | 'setShowExternalDrivePanel' |
  'externalDriveFrame' | 'setExternalDriveFrame' | 'externalDriveJson' | 'setExternalDriveJson' |
  'externalDriveError' | 'handleApplyExternalDriveJson' | 'manualGestureOverride' | 'setManualGestureOverride' |
  'gesturesEnabled' | 'setGesturesEnabled' | 'characterAnimations' | 'activeAnimationId' |
  'setActiveAnimationId' | 'bodyMotionEnabled' | 'setBodyMotionEnabled' |
  'setEditingAnchors' | 'setAnchorEditTarget'>;

export function AdvancedSection(props: Props & { focusId?: string | null }) {
  const { focusId } = props;
  return (
    <div className="space-y-3">
      <DebugPanelsSection focusId={focusId} />
      <div id={performanceFocusDomId('emotion-ocular')} className="scroll-mt-36">
        <EmotionMappingSection {...props} focusId={focusId} />
      </div>
      <div id={performanceFocusDomId('layering')} className="scroll-mt-36">
        <LayeringSection {...props} focusId={focusId} />
      </div>
      <div id={performanceFocusDomId('body-rig')} className="scroll-mt-36">
        <BodyRigSection {...props} focusId={focusId} />
      </div>
    </div>
  );
}
