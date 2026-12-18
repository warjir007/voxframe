// Top studio bar (setup mode): brand, workbench nav, language and live toggle.
// Split from App.tsx (behaviour-preserving modularization); JSX moved verbatim,
// former App locals arrive as props.
import { type Dispatch, type SetStateAction } from 'react';
import { type DefaultLanguage, type FaceAnalysisResult } from '../../types';
import { DEFAULT_LANGUAGE_OPTIONS } from '../options';
import { Globe, Maximize2, Video, VideoOff } from 'lucide-react';

export interface StudioHeaderProps {
  analysis: FaceAnalysisResult;
  defaultLanguage: DefaultLanguage;
  handleDefaultLanguageChange: (nextLang: DefaultLanguage) => any;
  handleReturnToCleanFullscreen: () => any;
  handleToggleLiveVideo: () => any;
  isLive: boolean;
  isLiveRef: { current: boolean };
  setOralDebugActive: Dispatch<SetStateAction<boolean>>;
  setStudioInspectorTab: Dispatch<SetStateAction<'voice' | 'cast' | 'oral' | 'performance' | 'export'>>;
  studioInspectorTab: 'voice' | 'cast' | 'oral' | 'performance' | 'export';
}

export function StudioHeader(props: StudioHeaderProps) {
  const {
    analysis, defaultLanguage, handleDefaultLanguageChange, handleReturnToCleanFullscreen,
    handleToggleLiveVideo, isLive, isLiveRef, setOralDebugActive,
    setStudioInspectorTab, studioInspectorTab,
  } = props;
  return (
    <header className="sticky top-0 z-30 border-b border-slate-200/90 bg-white/95 backdrop-blur-md">
      <div className="mx-auto flex h-12 sm:h-14 max-w-[1440px] items-center justify-between gap-3 sm:gap-6 px-3 sm:px-6">
        <div className="flex min-w-0 items-center gap-3">
          <a
            href="#studio"
            onClick={() => setStudioInspectorTab('voice')}
            className="text-base font-bold tracking-tight text-slate-950 whitespace-nowrap shrink-0"
          >
            VoxFrame
          </a>
          <span className="hidden md:inline-block h-4 w-px bg-slate-200 shrink-0" />
          <button
            type="button"
            onClick={() => {
              setStudioInspectorTab('cast');
              document.getElementById('studio-workbench')?.scrollIntoView({ behavior: 'smooth' });
            }}
            title="Switch portrait or calibrate face anchors"
            className="hidden md:inline-flex min-w-0 items-center gap-1.5 text-xs text-slate-500 transition-colors hover:text-slate-900 cursor-pointer"
          >
            <span className="truncate max-w-[140px] font-medium text-slate-800">
              {analysis.speciesOrLabel}
            </span>
            <span aria-hidden="true">·</span>
            <span className="capitalize whitespace-nowrap">{analysis.mouthStyle}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums whitespace-nowrap">
              {analysis.detected ? `${Math.round(analysis.confidence * 100)}%` : 'Manual'}
            </span>
          </button>
        </div>

        <nav className="hidden lg:flex items-center gap-6 text-sm font-medium text-slate-500">
          {(
            [
              { id: 'voice', label: 'Voice' },
              { id: 'cast', label: 'Cast & Rig' },
              { id: 'oral', label: 'Oral & Teeth' },
              { id: 'performance', label: 'Performance' },
              { id: 'export', label: 'Export' },
            ] as const
          ).map((item) => {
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
                  document.getElementById('studio-workbench')?.scrollIntoView({ behavior: 'smooth' });
                }}
                className={`relative py-1 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  active ? 'text-slate-950 font-semibold' : 'hover:text-slate-900'
                }`}
              >
                {item.label}
                {active && (
                  <span className="absolute inset-x-0 -bottom-[15px] h-0.5 bg-blue-600" />
                )}
              </button>
            );
          })}
          <a
            href="#meet"
            className="py-1 transition-colors hover:text-slate-900 whitespace-nowrap shrink-0"
          >
            Google Meet
          </a>
        </nav>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleReturnToCleanFullscreen}
            title="Return to clean fullscreen avatar view"
            className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Maximize2 className="h-3.5 w-3.5 text-slate-600" />
            <span className="hidden sm:inline">Clean View</span>
          </button>

          <label
            htmlFor="header-default-lang"
            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50/70 px-2 py-1.5 text-xs font-medium text-slate-700 min-h-[36px]"
            title="Default Language for Speech & Live Call"
          >
            <Globe className="h-3.5 w-3.5 text-slate-500 shrink-0" />
            <select
              id="header-default-lang"
              value={defaultLanguage}
              onChange={(e) =>
                handleDefaultLanguageChange(e.target.value as DefaultLanguage)
              }
              className="max-w-[90px] sm:max-w-none truncate bg-transparent text-xs font-semibold text-slate-900 focus:outline-none cursor-pointer"
            >
              {DEFAULT_LANGUAGE_OPTIONS.map((opt) => (
                <option key={opt.id} value={opt.id}>
                  {opt.label}
                </option>
              ))}
            </select>
          </label>

          <button
            type="button"
            onClick={handleToggleLiveVideo}
            className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-lg px-3 sm:px-3.5 py-1.5 text-xs sm:text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 whitespace-nowrap shrink-0 cursor-pointer ${
              isLive
                ? 'bg-red-600 text-white hover:bg-red-700 focus-visible:outline-red-600'
                : 'bg-blue-600 text-white hover:bg-blue-700 focus-visible:outline-blue-600'
            }`}
          >
            {isLive ? (
              <>
                <VideoOff className="h-4 w-4" />
                <span>Stop<span className="hidden sm:inline"> Video</span></span>
              </>
            ) : (
              <>
                <Video className="h-4 w-4" />
                <span>Start<span className="hidden sm:inline"> Video</span></span>
              </>
            )}
          </button>
        </div>
      </div>
    </header>
  );
}
