/**
 * 锚点编辑导航壳（手机优先，紧凑）：新手/专业分段 + 中文搜索 + 部位 chip 横滑行。
 * 部位/快捷/搜索结果全部由 catalog.ts 单一数据源生成；同一套导航供所有断点，
 * 不再有移动 sheet 与桌面网格两份重复 tablist。导航位于面板 flex 列顶部
 * （shrink-0），滚动控件区时始终可见，预览画布在面板外不受影响。
 */
import { useMemo, useState } from 'react';
import {
  Crosshair,
  Eye,
  Glasses,
  Hand,
  PersonStanding,
  Search,
  Shield,
  Smile,
  Sparkles,
  X,
} from 'lucide-react';
import type { AnchorOrganTab } from '../../../lib/anchorTransforms';
import {
  ANCHOR_CATALOG,
  ANCHOR_REGIONS,
  searchAnchorCatalog,
  type AnchorCatalogEntry,
} from '../catalog';
import { preloadAnchorRegion } from '../lazyRegions';
import type { AnchorUiMode } from '../hooks/useAnchorEditorNav';

const REGION_ICONS: Record<AnchorOrganTab, React.ComponentType<{ className?: string }>> = {
  mouth: Smile,
  eyes: Eye,
  eyebrows: Sparkles,
  face: Shield,
  hair: Sparkles,
  chin: PersonStanding,
  glasses: Glasses,
  body: Hand,
  all: Crosshair,
};

export interface AnchorEditorNavProps {
  uiMode: AnchorUiMode;
  onSetUiMode: (mode: AnchorUiMode) => void;
  region: AnchorOrganTab;
  onSelectRegion: (tab: AnchorOrganTab) => void;
  onJumpToEntry: (entry: AnchorCatalogEntry) => void;
}

export function AnchorEditorNav({
  uiMode,
  onSetUiMode,
  region,
  onSelectRegion,
  onJumpToEntry,
}: AnchorEditorNavProps) {
  const [query, setQuery] = useState('');
  const results = useMemo(() => searchAnchorCatalog(query), [query]);
  const shortcuts = useMemo(() => ANCHOR_CATALOG.filter((e) => e.shortcut), []);
  const jump = (e: AnchorCatalogEntry) => {
    setQuery('');
    onJumpToEntry(e);
  };

  return (
    <div
      style={{
        paddingLeft: 'max(0.5rem, env(safe-area-inset-left))',
        paddingRight: 'max(0.5rem, env(safe-area-inset-right))',
      }}
      className="shrink-0 border-b border-white/10 bg-slate-950/80 py-1.5"
    >
      <div className="flex items-center gap-1.5">
        <div className="flex shrink-0 items-center gap-1" role="group" aria-label="界面模式">
          {(
            [
              ['simple', '新手'],
              ['pro', '专业'],
            ] as const
          ).map(([mode, label]) => (
            <button
              key={mode}
              type="button"
              onClick={() => onSetUiMode(mode)}
              aria-pressed={uiMode === mode}
              className={`min-h-[28px] rounded-md px-2 text-[11px] font-semibold cursor-pointer touch-manipulation ${
                uiMode === mode
                  ? 'bg-sky-500 text-white shadow-sm shadow-sky-500/30'
                  : 'bg-white/10 text-slate-300 hover:bg-white/20'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
        <div className="relative min-w-0 flex-1">
          <Search className="pointer-events-none absolute left-2 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-500" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="搜索：嘴巴 / 眼镜 / 转头 / 骨骼…"
            aria-label="搜索锚点配置"
            className="w-full rounded-lg border border-white/10 bg-white/5 py-1.5 pl-7 pr-7 text-[16px] text-slate-100 placeholder:text-slate-500 sm:text-[12px]"
          />
          {query && (
            <button
              type="button"
              aria-label="清除搜索"
              onClick={() => setQuery('')}
              className="absolute right-1 top-1/2 flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded-full text-slate-400 hover:bg-white/10 cursor-pointer"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>

      {query ? (
        <div className="mt-1.5 flex flex-wrap gap-1">
          {results.length === 0 && <span className="text-[11px] text-slate-500">没有匹配的配置</span>}
          {results.map((e) => (
            <button
              key={e.id}
              type="button"
              onClick={() => jump(e)}
              className="min-h-[28px] rounded-full border border-sky-400/40 bg-sky-500/15 px-2.5 text-[11px] font-medium text-sky-200 active:scale-[.98] cursor-pointer touch-manipulation"
            >
              {e.title}
            </button>
          ))}
        </div>
      ) : (
        <div className="relative mt-1.5">
          <div
            role="tablist"
            aria-label="编辑部位"
            className="flex gap-1 overflow-x-auto no-scrollbar pr-6"
          >
            {ANCHOR_REGIONS.map((r) => {
              const active = region === r.id;
              const Icon = REGION_ICONS[r.id];
              return (
                <button
                  key={r.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  data-organ-tab={r.id}
                  title={`编辑${r.label}锚点`}
                  onClick={() => onSelectRegion(r.id)}
                  onPointerEnter={() => preloadAnchorRegion(r.id)}
                  onTouchStart={() => preloadAnchorRegion(r.id)}
                  onFocus={() => preloadAnchorRegion(r.id)}
                  className={`flex min-h-[30px] shrink-0 items-center gap-1 rounded-full border px-2.5 text-[11px] font-semibold whitespace-nowrap transition-colors cursor-pointer touch-manipulation active:scale-[0.98] ${
                    active
                      ? 'border-sky-300/70 bg-sky-500 text-white shadow-sm shadow-sky-500/30'
                      : 'border-white/10 bg-white/5 text-slate-300 hover:bg-white/10 hover:text-white'
                  }`}
                >
                  <Icon className="h-3 w-3 shrink-0" />
                  {r.label}
                </button>
              );
            })}
            <span className="mx-0.5 w-px shrink-0 self-stretch bg-white/10" aria-hidden />
            {shortcuts.map((e) => (
              <button
                key={e.id}
                type="button"
                onClick={() => jump(e)}
                className="min-h-[30px] shrink-0 rounded-full border border-white/10 bg-transparent px-2.5 text-[11px] font-medium whitespace-nowrap text-slate-400 hover:bg-white/10 hover:text-slate-200 cursor-pointer touch-manipulation"
              >
                {e.title}
              </button>
            ))}
          </div>
          {/* 边缘渐隐提示 chip 行可横滑 */}
          <div className="pointer-events-none absolute inset-y-0 right-0 w-8 bg-gradient-to-l from-slate-950/90 to-transparent" />
        </div>
      )}
    </div>
  );
}
