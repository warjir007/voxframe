import React from 'react';
import { AlignCenterVertical, ArrowLeft, ArrowRight, FlipHorizontal2, Plus, Trash2 } from 'lucide-react';
import type { OralStudioViewModel } from '../types';

export const ArchSwitcherControls: React.FC<Pick<
    OralStudioViewModel,
    'dentalConfig' |
    'activeArch' |
    'setActiveArch' |
    'setSelectedIndex' |
    'activeRow' |
    'safeIndex' |
    'handleMoveTooth' |
    'handleAddTooth' |
    'handleRemoveTooth'
  > & {
    handleMirrorArchSymmetry?: () => void;
    handleAlignUpperLowerSymmetry?: () => void;
  }> = ({
  dentalConfig,
  activeArch,
  setActiveArch,
  setSelectedIndex,
  activeRow,
  safeIndex,
  handleMoveTooth,
  handleAddTooth,
  handleRemoveTooth,
  handleMirrorArchSymmetry,
  handleAlignUpperLowerSymmetry,
}) => {
  return (
    <>
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50/60 px-3 py-2">
          <div className="inline-flex rounded-md border border-slate-200 bg-white p-0.5 text-xs">
            <button
              type="button"
              onClick={() => {
                setActiveArch('upper');
                setSelectedIndex((i) => Math.min(dentalConfig.upper.length - 1, i));
              }}
              className={`rounded px-2.5 py-1 font-medium transition-colors whitespace-nowrap cursor-pointer ${
                activeArch === 'upper'
                  ? 'bg-slate-900 text-white'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              上排牙列 ({dentalConfig.upper.length})
            </button>
            <button
              type="button"
              onClick={() => {
                setActiveArch('lower');
                setSelectedIndex((i) => Math.min(dentalConfig.lower.length - 1, i));
              }}
              className={`rounded px-2.5 py-1 font-medium transition-colors whitespace-nowrap cursor-pointer ${
                activeArch === 'lower'
                  ? 'bg-slate-900 text-white'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              下排牙列 ({dentalConfig.lower.length})
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => handleMoveTooth(-1)}
              disabled={safeIndex <= 0}
              className="inline-flex items-center gap-1 rounded border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40 cursor-pointer whitespace-nowrap"
              title="向左移动当前牙齿排布顺位"
            >
              <ArrowLeft className="h-3 w-3" />
              左移
            </button>
            <button
              type="button"
              onClick={() => handleMoveTooth(1)}
              disabled={safeIndex >= activeRow.length - 1}
              className="inline-flex items-center gap-1 rounded border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40 cursor-pointer whitespace-nowrap"
              title="向右移动当前牙齿排布顺位"
            >
              右移
              <ArrowRight className="h-3 w-3" />
            </button>
            <button
              type="button"
              onClick={handleAddTooth}
              disabled={activeRow.length >= 16}
              className="inline-flex items-center gap-1 rounded border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40 cursor-pointer whitespace-nowrap"
            >
              <Plus className="h-3 w-3" />
              加一颗
            </button>
            {handleMirrorArchSymmetry && (
              <button
                type="button"
                onClick={handleMirrorArchSymmetry}
                disabled={activeRow.length < 2}
                title="将当前牙排左侧形态镜像复制到右侧"
                className="inline-flex items-center gap-1 rounded border border-blue-200 bg-blue-50/70 px-2 py-1 text-[11px] font-medium text-blue-700 hover:bg-blue-100 disabled:opacity-40 cursor-pointer whitespace-nowrap"
              >
                <FlipHorizontal2 className="h-3 w-3" />
                镜像单排
              </button>
            )}
            {handleAlignUpperLowerSymmetry && (
              <button
                type="button"
                onClick={handleAlignUpperLowerSymmetry}
                disabled={activeRow.length < 2}
                title="一键左右对称并上下排牙列颗数/中线/宽度/倾角/牙弓弧度同步对齐"
                className="inline-flex items-center gap-1 rounded border border-indigo-200 bg-indigo-50 px-2 py-1 text-[11px] font-medium text-indigo-700 hover:bg-indigo-100 disabled:opacity-40 cursor-pointer whitespace-nowrap"
              >
                <AlignCenterVertical className="h-3 w-3" />
                一键上下排对齐对称
              </button>
            )}
            <button
              type="button"
              onClick={handleRemoveTooth}
              disabled={activeRow.length <= 2}
              className="inline-flex items-center gap-1 rounded border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-rose-600 hover:bg-rose-50 disabled:opacity-40 cursor-pointer whitespace-nowrap"
            >
              <Trash2 className="h-3 w-3" />
              删除
            </button>
          </div>
        </div>
    </>
  );
};
