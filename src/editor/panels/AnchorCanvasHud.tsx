// Floating bottom-corner canvas HUD while editing anchors.
// Split from App.tsx (behaviour-preserving modularization); JSX moved verbatim,
// former App locals arrive as props.
import { type Dispatch, type SetStateAction } from 'react';
import {
  Crosshair,
  Grid3x3,
  Hand,
  Lock,
  Pause,
  RotateCcw,
  Search,
  Undo2,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';

export interface AnchorCanvasHudProps {
  anchorCanvasTool: 'edit' | 'pan' | 'box-zoom';
  anchorZoom: number;
  canUndoAnchor: boolean;
  freezeAnchorSway: boolean;
  handleFocusActiveTarget: (overrideTarget?: string | null) => any;
  handleResetViewportToOrigin: () => any;
  handleToggleFreezeAnchorSway: () => any;
  handleToggleShowAnchorMeshOverlay: () => any;
  handleUndoAnchor: () => any;
  setAnchorCanvasTool: Dispatch<SetStateAction<'edit' | 'pan' | 'box-zoom'>>;
  showAnchorMeshOverlay: boolean;
  spacePanHeld: boolean;
  updateAnchorZoom: (nextZoom: number, focusPoint?: { x: number; y: number }) => any;
  zoomPctBadgeRef: { current: HTMLSpanElement | null | null };
}

export function AnchorCanvasHud(props: AnchorCanvasHudProps) {
  const {
    anchorCanvasTool, anchorZoom, canUndoAnchor, freezeAnchorSway,
    handleFocusActiveTarget, handleResetViewportToOrigin, handleToggleFreezeAnchorSway, handleToggleShowAnchorMeshOverlay,
    handleUndoAnchor, setAnchorCanvasTool, showAnchorMeshOverlay, spacePanHeld,
    updateAnchorZoom, zoomPctBadgeRef,
  } = props;
  return (
    <div
      onPointerDown={(e) => e.stopPropagation()}
      className="absolute inset-x-1 bottom-1 z-20 flex items-center justify-between gap-1 overflow-x-auto no-scrollbar pointer-events-none lg:inset-x-1.5 lg:bottom-1.5 lg:gap-1.5 lg:overflow-visible"
    >
      <div className="pointer-events-auto flex shrink-0 items-center gap-0.5 rounded-md lg:rounded-lg border border-white/15 bg-slate-950/85 p-0.5 text-[9.5px] lg:text-[10.5px] text-white backdrop-blur-md shadow-lg">
        <button
          type="button"
          onClick={() => setAnchorCanvasTool('edit')}
          aria-pressed={anchorCanvasTool === 'edit' && !spacePanHeld}
          className={`rounded px-1.5 py-0.5 font-medium min-h-[26px] lg:min-h-[36px] lg:py-1 whitespace-nowrap cursor-pointer ${
            anchorCanvasTool === 'edit' && !spacePanHeld
              ? 'bg-emerald-500 text-slate-950 font-bold'
              : 'text-slate-300 hover:bg-white/10'
          }`}
        >
          编辑
        </button>
        <button
          type="button"
          onClick={() =>
            setAnchorCanvasTool((p) => (p === 'pan' ? 'edit' : 'pan'))
          }
          aria-pressed={anchorCanvasTool === 'pan' || spacePanHeld}
          className={`inline-flex items-center gap-0.5 rounded px-1.5 py-0.5 font-medium min-h-[26px] lg:min-h-[36px] lg:py-1 whitespace-nowrap cursor-pointer ${
            anchorCanvasTool === 'pan' || spacePanHeld
              ? 'bg-amber-500 text-slate-950 font-bold'
              : 'text-slate-300 hover:bg-white/10'
          }`}
        >
          <Hand className="h-2.5 w-2.5 lg:h-3 lg:w-3" />
          抓手
        </button>
        <button
          type="button"
          onClick={() =>
            setAnchorCanvasTool((p) => (p === 'box-zoom' ? 'edit' : 'box-zoom'))
          }
          aria-pressed={anchorCanvasTool === 'box-zoom'}
          className={`inline-flex items-center gap-0.5 rounded px-1.5 py-0.5 font-medium min-h-[26px] lg:min-h-[36px] lg:py-1 whitespace-nowrap cursor-pointer ${
            anchorCanvasTool === 'box-zoom'
              ? 'bg-blue-400 text-slate-950 font-bold'
              : 'text-blue-200 hover:bg-white/10'
          }`}
        >
          <Search className="h-2.5 w-2.5 lg:h-3 lg:w-3" />
          框选
        </button>
        <button
          type="button"
          onClick={handleToggleFreezeAnchorSway}
          aria-pressed={freezeAnchorSway}
          title="一键禁止图片摆动（锁定静止画面，不影响口型预览）"
          className={`hidden lg:inline-flex items-center gap-0.5 rounded px-1.5 py-1 font-medium min-h-[36px] whitespace-nowrap cursor-pointer ${
            freezeAnchorSway
              ? 'bg-amber-400 text-slate-950 font-bold'
              : 'text-slate-200 hover:bg-white/10'
          }`}
        >
          {freezeAnchorSway ? (
            <Lock className="h-3 w-3" />
          ) : (
            <Pause className="h-3 w-3" />
          )}
          {freezeAnchorSway ? '已禁摆动' : '禁止摆动'}
        </button>
        <button
          type="button"
          onClick={handleToggleShowAnchorMeshOverlay}
          aria-pressed={showAnchorMeshOverlay}
          title="实时显示面部/眼睑/口型/手臂网格形变"
          className={`hidden lg:inline-flex items-center gap-0.5 rounded px-1.5 py-1 font-medium min-h-[36px] whitespace-nowrap cursor-pointer ${
            showAnchorMeshOverlay
              ? 'bg-blue-400 text-slate-950 font-bold'
              : 'text-slate-200 hover:bg-white/10'
          }`}
        >
          <Grid3x3 className="h-3 w-3" />
          网格形变
        </button>
      </div>

      <div className="pointer-events-auto flex shrink-0 items-center gap-0.5 rounded-md lg:rounded-lg border border-white/15 bg-slate-950/85 p-0.5 text-[9.5px] lg:text-[10.5px] text-white backdrop-blur-md shadow-lg">
        <button
          type="button"
          onClick={() => updateAnchorZoom(Math.max(0.5, anchorZoom - 0.25))}
          disabled={anchorZoom <= 0.5}
          aria-label="缩小主图（最小 0.5 倍）"
          title="缩小主图（最小 0.5 倍）"
          className="inline-flex min-h-[26px] min-w-[26px] items-center justify-center rounded p-0.5 text-slate-200 hover:bg-white/10 disabled:opacity-35 cursor-pointer lg:min-h-[36px] lg:min-w-[36px] lg:p-1"
        >
          <ZoomOut className="h-3 w-3 lg:h-3.5 lg:w-3.5" />
        </button>
        <span
          ref={zoomPctBadgeRef}
          className="min-w-[28px] lg:min-w-[36px] text-center font-mono tabular-nums text-[9.5px] lg:text-[10.5px] text-slate-200"
        >
          {Math.round(anchorZoom * 100)}%
        </span>
        <button
          type="button"
          onClick={() => updateAnchorZoom(Math.min(3, anchorZoom + 0.25))}
          disabled={anchorZoom >= 3}
          aria-label="放大主图（最大 3 倍）"
          title="放大主图（最大 3 倍）"
          className="inline-flex min-h-[26px] min-w-[26px] items-center justify-center rounded p-0.5 text-slate-200 hover:bg-white/10 disabled:opacity-35 cursor-pointer lg:min-h-[36px] lg:min-w-[36px] lg:p-1"
        >
          <ZoomIn className="h-3 w-3 lg:h-3.5 lg:w-3.5" />
        </button>
        <button
          type="button"
          onClick={handleResetViewportToOrigin}
          title="重置视角回到原点 (100% 居中，快捷键 0)"
          className="hidden lg:inline-flex items-center gap-0.5 rounded px-1.5 py-1 font-semibold text-slate-200 hover:bg-white/10 min-h-[36px] whitespace-nowrap cursor-pointer"
        >
          <RotateCcw className="h-3 w-3" />
          原点
        </button>
        <button
          type="button"
          onClick={handleUndoAnchor}
          disabled={!canUndoAnchor}
          title="撤销当前操作 (Ctrl+Z)"
          className="hidden lg:inline-flex items-center gap-0.5 rounded px-1.5 py-1 text-slate-200 hover:bg-white/10 disabled:opacity-35 disabled:cursor-not-allowed min-h-[36px] whitespace-nowrap cursor-pointer"
        >
          <Undo2 className="h-3 w-3" />
          撤销
        </button>
        <button
          type="button"
          onClick={() => handleFocusActiveTarget()}
          title="聚焦当前锚点 (G)"
          className="inline-flex items-center gap-0.5 rounded bg-blue-500/30 px-1.5 py-0.5 font-semibold text-blue-200 hover:bg-blue-500/45 min-h-[26px] lg:min-h-[36px] lg:py-1 whitespace-nowrap cursor-pointer"
        >
          <Crosshair className="h-2.5 w-2.5 lg:h-3 lg:w-3" />
          聚焦
        </button>
      </div>
    </div>
  );
}
