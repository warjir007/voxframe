// 表演 · 高级 / LayeringSection（从 AdvancedSection 拆出，JSX 原样搬移）。
import { CollapsibleSection } from '../../../ui/primitives';
import { PersonLayeringPanel } from '../PersonLayeringPanel';
import type { PerformanceTabProps } from '../types';

type Props = Pick<PerformanceTabProps, 'landmarks' | 'bodyRig' | 'setBodyRig' | 'showBodySkeleton' | 'setShowBodySkeleton' | 'portraitSrc' | 'manualGestureOverride' | 'setManualGestureOverride' | 'gesturesEnabled' | 'setGesturesEnabled' | 'characterAnimations' | 'activeAnimationId' | 'setActiveAnimationId' | 'bodyMotionEnabled' | 'setBodyMotionEnabled' | 'setEditingAnchors' | 'setAnchorEditTarget'> & { focusId?: string | null };

export function LayeringSection(props: Props) {
  const { landmarks, bodyRig, setBodyRig, showBodySkeleton, setShowBodySkeleton, portraitSrc, manualGestureOverride, setManualGestureOverride, gesturesEnabled, setGesturesEnabled, characterAnimations, activeAnimationId, setActiveAnimationId, bodyMotionEnabled, setBodyMotionEnabled, setEditingAnchors, setAnchorEditTarget, focusId } = props;
  return (
    <>
      <CollapsibleSection forceOpen={focusId==='layering'} title="人物分层与骨骼部署（填格分层 · 一键部署锚点 · 直接测试动作）">
        <PersonLayeringPanel
          bodyRig={bodyRig}
          setBodyRig={setBodyRig}
          landmarks={landmarks}
          portraitSrc={portraitSrc}
          showBodySkeleton={showBodySkeleton}
          setShowBodySkeleton={setShowBodySkeleton}
          gesturesEnabled={gesturesEnabled}
          setGesturesEnabled={setGesturesEnabled}
          manualGestureOverride={manualGestureOverride}
          setManualGestureOverride={setManualGestureOverride}
          characterAnimations={characterAnimations}
          activeAnimationId={activeAnimationId}
          setActiveAnimationId={setActiveAnimationId}
          bodyMotionEnabled={bodyMotionEnabled}
          setBodyMotionEnabled={setBodyMotionEnabled}
          setEditingAnchors={setEditingAnchors}
          setAnchorEditTarget={setAnchorEditTarget}
        />
      </CollapsibleSection>

    </>
  );
}
