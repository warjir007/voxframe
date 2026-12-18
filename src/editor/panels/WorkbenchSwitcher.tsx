// Workbench workspace tab switcher with expression/scale indicators.
// Split from App.tsx (behaviour-preserving modularization); JSX moved verbatim,
// former App locals arrive as props.
import { type Dispatch, type SetStateAction } from 'react';
import { type AvatarExpression } from '../../core/types';
import { ArrowUp, AudioLines, Film, ImagePlus, SlidersHorizontal, Smile } from 'lucide-react';

export interface WorkbenchSwitcherProps {
  avatarExpression: AvatarExpression;
  avatarScale: number;
  eyebrowRaise: number;
  isLiveRef: { current: boolean };
  setOralDebugActive: Dispatch<SetStateAction<boolean>>;
  setStudioInspectorTab: Dispatch<SetStateAction<'voice' | 'cast' | 'oral' | 'performance' | 'export'>>;
  studioInspectorTab: 'voice' | 'cast' | 'oral' | 'performance' | 'export';
}

export function WorkbenchSwitcher(props: WorkbenchSwitcherProps) {
  const {
    avatarExpression, avatarScale, eyebrowRaise, isLiveRef,
    setOralDebugActive, setStudioInspectorTab, studioInspectorTab,
  } = props;
  return (
    <div className="flex items-center justify-between gap-2 border-b border-slate-200/90 bg-slate-50/60 px-3 pt-2 sm:px-5">
      <div className="flex items-center gap-1 overflow-x-auto no-scrollbar">
        {(
          [
            { id: 'voice', label: 'Voice & Audio', icon: AudioLines },
            { id: 'cast', label: 'Cast & Calibration', icon: ImagePlus },
            { id: 'oral', label: '口型与齿舌', icon: SlidersHorizontal },
            { id: 'performance', label: 'Performance & Rig', icon: Smile },
            { id: 'export', label: '25fps Export', icon: Film },
          ] as const
        ).map((tab) => {
          const Icon = tab.icon;
          const active = studioInspectorTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => {
                setStudioInspectorTab(tab.id);
                if (tab.id === 'oral' && !isLiveRef.current) {
                  setOralDebugActive(true);
                }
              }}
              className={`inline-flex min-h-[44px] sm:min-h-[36px] items-center gap-1.5 border-b-2 px-3 py-2 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                active
                  ? 'border-blue-600 text-slate-950 font-semibold'
                  : 'border-transparent text-slate-500 hover:text-slate-800'
              }`}
            >
              <Icon
                className={`h-3.5 w-3.5 ${
                  active ? 'text-blue-600' : 'text-slate-400'
                }`}
              />
              {tab.label}
            </button>
          );
        })}
      </div>

      <button
        type="button"
        onClick={() => document.getElementById('studio')?.scrollIntoView({ behavior: 'smooth' })}
        className="lg:hidden inline-flex shrink-0 min-h-[44px] sm:min-h-[36px] items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium text-blue-600 hover:bg-blue-50 whitespace-nowrap"
      >
        <ArrowUp className="h-3 w-3" />
        Stage
      </button>

      <div className="hidden pb-2 text-[11px] text-slate-500 lg:flex items-center gap-1.5">
        <span className="capitalize font-medium text-slate-700">
          {avatarExpression}
        </span>
        {Math.abs(eyebrowRaise) > 0.005 && (
          <>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">
              Brow {eyebrowRaise > 0 ? '+' : ''}
              {Math.round(eyebrowRaise * 100)}%
            </span>
          </>
        )}
        {avatarScale < 0.99 && (
          <>
            <span aria-hidden="true">·</span>
            <span className="font-mono font-medium text-blue-700 tabular-nums">
              Dwarf {Math.round(avatarScale * 100)}%
            </span>
          </>
        )}
      </div>
    </div>
  );
}
