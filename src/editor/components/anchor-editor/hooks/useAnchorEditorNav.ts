import { useCallback, useEffect, useState } from 'react';
import type { AnchorOrganTab } from '../../../lib/anchorTransforms';
import type { AnchorCatalogEntry } from '../catalog';
import { preloadAnchorRegion } from '../lazyRegions';

export type AnchorUiMode = 'simple' | 'pro';

/**
 * 锚点编辑导航状态层：只管界面模式（新手/专业，持久化）与目录跳转，
 * 不持有任何锚点配置值（配置仍由 App 经 AnchorEditorPanelProps 注入）。
 */
export function useAnchorEditorNav(onSelectOrganTab: (tab: AnchorOrganTab) => void) {
  // Beginner-first UI by default; the full workbench lives behind 专业模式.
  const [uiMode, setUiMode] = useState<AnchorUiMode>(() => {
    try {
      return window.localStorage.getItem('voxframe-anchor-ui-mode') === 'pro' ? 'pro' : 'simple';
    } catch {
      return 'simple';
    }
  });
  useEffect(() => {
    try {
      window.localStorage.setItem('voxframe-anchor-ui-mode', uiMode);
    } catch {
      // Ignore private-mode / quota failures
    }
  }, [uiMode]);

  const selectRegion = useCallback(
    (tab: AnchorOrganTab) => {
      preloadAnchorRegion(tab);
      onSelectOrganTab(tab);
    },
    [onSelectOrganTab]
  );

  /** 搜索/快捷命中：切专业模式 + 所属部位，部位隔离照旧（只显示该部位锚点）。 */
  const jumpToEntry = useCallback(
    (entry: AnchorCatalogEntry) => {
      setUiMode('pro');
      selectRegion(entry.region);
    },
    [selectRegion]
  );

  return { uiMode, setUiMode, selectRegion, jumpToEntry };
}
