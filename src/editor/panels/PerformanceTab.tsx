// Performance （表演） tab: 组装器。目录 catalog.ts 单一数据源驱动粘性导航
// （中文搜索/分段分区/快捷 chip），导航状态在 hooks/usePerformanceNav，
// 五个领域分区在 ./performance/，高级子区在 ./performance/advanced/。
import { ExpressionSection } from './performance/ExpressionSection';
import { EyeBrowSection } from './performance/EyeBrowSection';
import { MotionSection } from './performance/MotionSection';
import { VfxSection } from './performance/VfxSection';
import { AdvancedSection } from './performance/AdvancedSection';
import { PerformanceNav } from './performance/shell/PerformanceNav';
import { usePerformanceNav } from './performance/hooks/usePerformanceNav';
import type { PerformanceTabProps } from './performance/types';

export type { PerformanceTabProps } from './performance/types';

export function PerformanceTab(props: PerformanceTabProps) {
  const { section, focusId, jumpToEntry, selectSection } = usePerformanceNav();
  return (
    <div className="p-3 sm:p-5">
      <PerformanceNav section={section} onSelectSection={selectSection} onJumpToEntry={jumpToEntry} />
      <div key={section} className="vf-fade-in pt-3">
        {section === 'expression' && <ExpressionSection {...props} />}
        {section === 'eyes' && <EyeBrowSection {...props} />}
        {section === 'motion' && <MotionSection {...props} />}
        {section === 'vfx' && <VfxSection {...props} />}
        {section === 'advanced' && <AdvancedSection {...props} focusId={focusId} />}
      </div>
    </div>
  );
}
