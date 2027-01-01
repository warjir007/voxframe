import React, { useCallback, useMemo, useRef, useState } from 'react';
import { Glasses } from 'lucide-react';
import type { GlassesRegionProps } from './types';
import { SectionHeader } from './shared';

/** 眼镜 Glasses region controls.
 *  Owns only this region's controls; state is lifted via GlassesRegionProps. */
export const GlassesRegion: React.FC<GlassesRegionProps> = (props) => {
  const {
    anchorOrganTab,
    onScaleEyes,
    glassesSymmetric,
    onToggleGlassesSymmetric,
    isolateGlassesLayer,
    onToggleIsolateGlassesLayer,
  } = props;
  
  return (
    <>
        {anchorOrganTab === 'glasses' && (
          <div className="rounded-xl border border-amber-500/25 bg-slate-950/55 p-2.5 space-y-2">
            <SectionHeader
              title="眼镜保护框"
              hint="拖动画面中的镜框调整位置；下方按钮整体缩放镜框"
              titleCls="text-amber-300"
            />
            <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => onScaleEyes(0.95)}
              title="镜框整体缩小 5%"
              className="min-h-[44px] sm:min-h-[38px] rounded-lg bg-amber-500/20 px-3 py-1 text-[11px] font-semibold text-amber-200 cursor-pointer"
            >
              镜框缩小
            </button>
            <button
              type="button"
              onClick={() => onScaleEyes(1.05)}
              title="镜框整体放大 5%"
              className="min-h-[44px] sm:min-h-[38px] rounded-lg bg-amber-500/20 px-3 py-1 text-[11px] font-semibold text-amber-200 cursor-pointer"
            >
              镜框放大
            </button>
            <button
              type="button"
              onClick={onToggleGlassesSymmetric}
              aria-pressed={glassesSymmetric}
              title="左右镜框镜像对称调整"
              className={`min-h-[44px] sm:min-h-[38px] rounded-lg px-3 py-1 text-[11px] font-semibold cursor-pointer ${
                glassesSymmetric ? 'bg-amber-400 text-slate-950 font-bold' : 'bg-white/10 text-slate-300'
              }`}
            >
              双镜对称 {glassesSymmetric ? '开' : '关'}
            </button>
            <button
              type="button"
              onClick={onToggleIsolateGlassesLayer}
              aria-pressed={isolateGlassesLayer}
              title="只显示眼镜图层，方便对齐镜框"
              className={`min-h-[44px] sm:min-h-[38px] rounded-lg px-3 py-1 text-[11px] font-semibold cursor-pointer ${
                isolateGlassesLayer ? 'bg-sky-500 text-white' : 'bg-white/10 text-slate-300'
              }`}
            >
              隔离图层 {isolateGlassesLayer ? '开' : '关'}
            </button>
            </div>
          </div>
        )}
    </>
  );
};
