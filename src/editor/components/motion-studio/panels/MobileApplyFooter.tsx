import React from 'react';
import { Play } from 'lucide-react';
import type { MotionStudioViewModel } from '../types';

export const MobileApplyFooter: React.FC<Pick<MotionStudioViewModel, 'onClose' | 'currentClip' | 'handleApplyAndPlayOnStage'>> = ({ onClose, currentClip, handleApplyAndPlayOnStage }) => {
  return (
    <>
        <footer className="flex sm:hidden items-center justify-between gap-2 border-t border-slate-200 bg-white px-3 py-2.5 shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="h-9 rounded-md border border-slate-200 bg-white px-3.5 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer whitespace-nowrap"
          >
            关闭
          </button>
          <button
            type="button"
            onClick={handleApplyAndPlayOnStage}
            disabled={!currentClip}
            className="flex-1 inline-flex h-9 items-center justify-center gap-1.5 rounded-md bg-blue-600 px-4 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-50 cursor-pointer whitespace-nowrap"
          >
            <Play className="h-3.5 w-3.5 fill-current" />
            应用到主舞台并播放
          </button>
        </footer>
    </>
  );
};
