// Performance （表演） tab: segmented sub-nav, one section at a time.
// 表情 / 眼神 / 动作 / 特效 / 高级 — everyday controls first, rig and
// mapping internals collapsed under 高级. Sections in ./performance/.
import { useState } from 'react';
import { ExpressionSection } from './performance/ExpressionSection';
import { EyeBrowSection } from './performance/EyeBrowSection';
import { MotionSection } from './performance/MotionSection';
import { VfxSection } from './performance/VfxSection';
import { AdvancedSection } from './performance/AdvancedSection';
import type { PerformanceTabProps } from './performance/types';

export type { PerformanceTabProps } from './performance/types';

const SECTIONS = [
  { id: 'expression', label: '表情' },
  { id: 'eyes', label: '眼神' },
  { id: 'motion', label: '动作' },
  { id: 'vfx', label: '特效' },
  { id: 'advanced', label: '高级' },
] as const;
type SectionId = (typeof SECTIONS)[number]['id'];

export function PerformanceTab(props: PerformanceTabProps) {
  const [section, setSection] = useState<SectionId>('expression');
  return (
    <div className="p-3 sm:p-5">
      <div className="sticky top-0 z-10 -mx-3 -mt-3 bg-white/95 px-3 py-2 backdrop-blur sm:-mx-5 sm:-mt-5 sm:px-5"
        role="tablist" aria-label="表演分区">
        <div className="flex rounded-lg bg-slate-100 p-0.5">
          {SECTIONS.map((s) => (
            <button key={s.id} type="button" role="tab" aria-selected={section === s.id}
              onClick={() => setSection(s.id)}
              className={`min-h-[36px] flex-1 rounded-md text-[13px] font-medium transition-colors cursor-pointer ${
                section === s.id
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-500 hover:text-slate-800'}`}>
              {s.label}
            </button>
          ))}
        </div>
      </div>
      <div className="pt-3">
        {section === 'expression' && <ExpressionSection {...props} />}
        {section === 'eyes' && <EyeBrowSection {...props} />}
        {section === 'motion' && <MotionSection {...props} />}
        {section === 'vfx' && <VfxSection {...props} />}
        {section === 'advanced' && <AdvancedSection {...props} />}
      </div>
    </div>
  );
}
