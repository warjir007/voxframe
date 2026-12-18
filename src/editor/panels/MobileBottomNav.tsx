// Fixed mobile bottom thumb-zone navigation bar (setup mode).
// Split from App.tsx (behaviour-preserving modularization); JSX moved verbatim,
// former App locals arrive as props.
import { type Dispatch, type SetStateAction } from 'react';
import { AudioLines, Film, ImagePlus, SlidersHorizontal, Smile } from 'lucide-react';

export interface MobileBottomNavProps {
  isLiveRef: { current: boolean };
  setOralDebugActive: Dispatch<SetStateAction<boolean>>;
  setStudioInspectorTab: Dispatch<SetStateAction<'voice' | 'cast' | 'oral' | 'performance' | 'export'>>;
  studioInspectorTab: 'voice' | 'cast' | 'oral' | 'performance' | 'export';
}

export function MobileBottomNav(props: MobileBottomNavProps) {
  const { isLiveRef, setOralDebugActive, setStudioInspectorTab, studioInspectorTab } = props;
  return (
    <nav
      aria-label="Mobile studio navigation"
      className="lg:hidden fixed inset-x-0 bottom-0 z-40 border-t border-slate-200/90 bg-white/95 backdrop-blur-md pb-[env(safe-area-inset-bottom)]"
    >
      <div className="grid h-14 grid-cols-5 items-center">
        {(
          [
            { id: 'voice', label: 'Voice', icon: AudioLines },
            { id: 'cast', label: 'Cast', icon: ImagePlus },
            { id: 'oral', label: 'Oral', icon: SlidersHorizontal },
            { id: 'performance', label: 'Motion', icon: Smile },
            { id: 'export', label: 'Export', icon: Film },
          ] as const
        ).map((item) => {
          const Icon = item.icon;
          const active = studioInspectorTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setStudioInspectorTab(item.id);
                if (item.id === 'oral' && !isLiveRef.current) {
                  setOralDebugActive(true);
                }
                document
                  .getElementById('studio-workbench')
                  ?.scrollIntoView({ behavior: 'smooth' });
              }}
              className={`relative flex h-full min-h-[48px] flex-col items-center justify-center gap-0.5 text-[10.5px] font-medium transition-colors cursor-pointer ${
                active ? 'text-blue-600 font-semibold' : 'text-slate-500'
              }`}
            >
              {active && (
                <span className="absolute top-0 inset-x-4 h-0.5 rounded-full bg-blue-600" />
              )}
              <Icon className="h-[18px] w-[18px]" />
              <span className="tracking-tight leading-none">{item.label}</span>
            </button>
          );
        })}
      </div>
    </nav>
  );
}
