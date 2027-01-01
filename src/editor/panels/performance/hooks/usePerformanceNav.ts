/**
 * 表演导航状态层：当前分区 + 高级子区聚焦（搜索跳转时展开并滚动定位）。
 * 只持有导航状态，不持有任何配置值（配置仍由上层 props 单向流入）。
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  performanceFocusDomId,
  type PerformanceCatalogEntry,
  type PerformanceSectionId,
} from '../catalog';

export function usePerformanceNav() {
  const [section, setSection] = useState<PerformanceSectionId>('expression');
  const [focusId, setFocusId] = useState<string | null>(null);
  const scrollTimer = useRef<number | null>(null);

  useEffect(() => () => {
    if (scrollTimer.current) window.clearTimeout(scrollTimer.current);
  }, []);

  const jumpToEntry = useCallback((entry: PerformanceCatalogEntry) => {
    setSection(entry.section);
    setFocusId(entry.focusId ?? null);
    if (entry.focusId) {
      // 等分区渲染 + 折叠区展开后再滚动定位（避开粘性导航）。
      if (scrollTimer.current) window.clearTimeout(scrollTimer.current);
      scrollTimer.current = window.setTimeout(() => {
        document.getElementById(performanceFocusDomId(entry.focusId!))
          ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }, 80);
    }
  }, []);

  const selectSection = useCallback((id: PerformanceSectionId) => {
    setSection(id);
    setFocusId(null);
  }, []);

  return { section, focusId, jumpToEntry, selectSection };
}
