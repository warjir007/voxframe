import React from 'react';
import { Film, Play, Plus, X } from 'lucide-react';
import type { MotionStudioViewModel } from '../types';

export const MotionStudioHeader: React.FC<Pick<
    MotionStudioViewModel,
    'onClose' |
    'bodyRig' |
    'speciesOrLabel' |
    'draftClips' |
    'setSelectedClipId' |
    'setSelectedKfIdx' |
    'setPlayheadSec' |
    'playheadRef' |
    'currentClip' |
    'handleCreateNewClip' |
    'handleApplyAndPlayOnStage'
  >> = ({
  onClose,
  bodyRig,
  speciesOrLabel,
  draftClips,
  setSelectedClipId,
  setSelectedKfIdx,
  setPlayheadSec,
  playheadRef,
  currentClip,
  handleCreateNewClip,
  handleApplyAndPlayOnStage,
}) => {
  return (
    <>
        <header className="flex items-center justify-between gap-2 border-b border-slate-200 bg-slate-50 px-3 sm:px-4 py-2.5 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-slate-900 text-white">
              <Film className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <h2 className="truncate text-sm font-semibold text-slate-900">
                动作编排工作台
              </h2>
              <p className="hidden sm:block truncate text-[11px] font-mono tabular-nums text-slate-500">
                {speciesOrLabel} · 共 {draftClips.length} 段动作 ·{' '}
                {bodyRig ? '可预览与手动微调' : '请先生成或检测角色'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2">
            <select
              value={currentClip?.id ?? ''}
              onChange={(e) => {
                setSelectedClipId(e.target.value);
                setSelectedKfIdx(0);
                playheadRef.current = 0;
                setPlayheadSec(0);
              }}
              aria-label="切换动作"
              className="h-8 max-w-[130px] sm:max-w-[200px] rounded-md border border-slate-200 bg-white px-2 text-xs font-medium text-slate-800 focus:border-blue-500 focus:outline-none"
            >
              {draftClips.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} ({c.durationSec.toFixed(1)}s)
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={handleCreateNewClip}
              title="新建空白动作"
              className="inline-flex h-8 items-center gap-1 rounded-md border border-slate-200 bg-white px-2 sm:px-2.5 text-xs font-medium text-slate-700 hover:bg-slate-100 cursor-pointer whitespace-nowrap shrink-0"
            >
              <Plus className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">新建</span>
            </button>

            <button
              type="button"
              onClick={handleApplyAndPlayOnStage}
              disabled={!currentClip}
              className="hidden sm:inline-flex h-8 items-center gap-1.5 rounded-md bg-blue-600 px-3 text-xs font-medium text-white hover:bg-blue-700 disabled:opacity-50 cursor-pointer whitespace-nowrap shrink-0"
            >
              <Play className="h-3.5 w-3.5 fill-current" />
              应用并在主舞台播放
            </button>

            <button
              type="button"
              onClick={onClose}
              aria-label="关闭"
              className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-slate-200 bg-white text-slate-500 hover:bg-slate-100 hover:text-slate-800 cursor-pointer shrink-0"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </header>
    </>
  );
};
