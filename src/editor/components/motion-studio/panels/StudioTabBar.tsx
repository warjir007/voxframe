import React from 'react';
import { Film, SlidersHorizontal, Sparkles } from 'lucide-react';
import type { MotionStudioViewModel } from '../types';

export const StudioTabBar: React.FC<Pick<MotionStudioViewModel, 'draftClips' | 'activeTab' | 'setActiveTab'>> = ({ draftClips, activeTab, setActiveTab }) => {
  return (
    <>
            <div className="flex items-center gap-1 overflow-x-auto border-b border-slate-200 bg-slate-50/70 px-3 sm:px-4 pt-2 shrink-0">
              <button
                type="button"
                onClick={() => setActiveTab('ai-prompt')}
                className={`inline-flex items-center gap-1.5 border-b-2 px-3 py-2.5 text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0 transition-colors ${
                  activeTab === 'ai-prompt'
                    ? 'border-blue-600 text-blue-700'
                    : 'border-transparent text-slate-600 hover:text-slate-900'
                }`}
              >
                <Sparkles className="h-3.5 w-3.5" />
                AI 一句话生成动作
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('inspector')}
                className={`inline-flex items-center gap-1.5 border-b-2 px-3 py-2.5 text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0 transition-colors ${
                  activeTab === 'inspector'
                    ? 'border-blue-600 text-blue-700'
                    : 'border-transparent text-slate-600 hover:text-slate-900'
                }`}
              >
                <SlidersHorizontal className="h-3.5 w-3.5" />
                手动调动作姿势
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('library')}
                className={`inline-flex items-center gap-1.5 border-b-2 px-3 py-2.5 text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0 transition-colors ${
                  activeTab === 'library'
                    ? 'border-blue-600 text-blue-700'
                    : 'border-transparent text-slate-600 hover:text-slate-900'
                }`}
              >
                <Film className="h-3.5 w-3.5" />
                我的动作库 ({draftClips.length})
              </button>
            </div>
    </>
  );
};
