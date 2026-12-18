import React from 'react';
import { Hand, Plus } from 'lucide-react';
import type { MotionStudioViewModel } from '../types';

export const TimelineStoryboard: React.FC<Pick<
    MotionStudioViewModel,
    'setActiveTab' |
    'playheadSec' |
    'dragWristSide' |
    'setDragWristSide' |
    'currentClip' |
    'safeKfIdx' |
    'jumpToKeyframe' |
    'handleScrubSec' |
    'handleInsertKeyframeAtPlayhead' |
    'durationSec'
  >> = ({
  setActiveTab,
  playheadSec,
  dragWristSide,
  setDragWristSide,
  currentClip,
  safeKfIdx,
  jumpToKeyframe,
  handleScrubSec,
  handleInsertKeyframeAtPlayhead,
  durationSec,
}) => {
  return (
    <>
              <div className="rounded-lg border border-slate-200 bg-white p-3 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-slate-800">
                    动画进度与姿势点
                  </span>
                  <span className="font-mono text-[11px] tabular-nums text-slate-500">
                    {playheadSec.toFixed(1)}s / {durationSec.toFixed(1)}s
                  </span>
                </div>

                {/* Progress Track with Proportional Keyframe Markers */}
                <div className="relative pt-1">
                  <input
                    type="range"
                    min={0}
                    max={durationSec}
                    step={0.01}
                    value={Math.min(durationSec, playheadSec)}
                    onChange={(e) => handleScrubSec(Number(e.target.value))}
                    aria-label="拖动查看每一秒的动作"
                    className="h-2.5 sm:h-2 w-full cursor-pointer accent-blue-600"
                  />
                  {/* Relative marker ticks */}
                  <div className="relative h-3 mx-1">
                    {currentClip?.keyframes.map((kf, idx) => (
                      <button
                        key={`tick-${idx}-${kf.t}`}
                        type="button"
                        onClick={() => jumpToKeyframe(idx)}
                        style={{ left: `${Math.max(0, Math.min(100, kf.t * 100))}%` }}
                        title={`跳到第 ${idx + 1} 个姿势点 (${(kf.t * durationSec).toFixed(1)}s)`}
                        className={`absolute top-0 -translate-x-1/2 h-2.5 w-2.5 rotate-45 border cursor-pointer transition-transform ${
                          idx === safeKfIdx
                            ? 'scale-125 border-slate-900 bg-blue-600'
                            : 'border-slate-400 bg-white hover:bg-slate-200'
                        }`}
                      />
                    ))}
                  </div>
                </div>

                {/* Keyframe Selector Chips + Touch Drag Controls */}
                <div className="flex flex-wrap items-center gap-1.5">
                  {currentClip?.keyframes.map((kf, idx) => {
                    const isSelected = idx === safeKfIdx;
                    const sec = (kf.t * durationSec).toFixed(1);
                    return (
                      <button
                        key={`kf-${kf.t}-${idx}`}
                        type="button"
                        onClick={() => {
                          jumpToKeyframe(idx);
                          setActiveTab('inspector');
                        }}
                        className={`inline-flex h-7 items-center gap-1 rounded-md px-2 font-mono text-[11px] tabular-nums cursor-pointer whitespace-nowrap transition-colors ${
                          isSelected
                            ? 'bg-slate-900 text-white'
                            : 'border border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
                        }`}
                      >
                        <span>姿势{idx + 1}</span>
                        <span className="opacity-70">{sec}s</span>
                      </button>
                    );
                  })}
                  <button
                    type="button"
                    onClick={handleInsertKeyframeAtPlayhead}
                    className="inline-flex h-7 items-center gap-1 rounded-md border border-blue-200 bg-blue-50 px-2 text-[11px] font-medium text-blue-700 hover:bg-blue-100 cursor-pointer whitespace-nowrap"
                  >
                    <Plus className="h-3 w-3" />
                    在当前时间加姿势
                  </button>
                </div>

                {/* Direct Hand Drag Shortcuts */}
                <div className="flex flex-wrap items-center justify-between gap-1.5 border-t border-slate-100 pt-2">
                  <span className="text-[11px] text-slate-500">
                    想直接摆手？点按钮后在画面上拖动：
                  </span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() =>
                        setDragWristSide((s) => (s === 'left' ? 'none' : 'left'))
                      }
                      className={`inline-flex h-7 items-center gap-1 rounded-md px-2 text-[11px] font-medium cursor-pointer whitespace-nowrap ${
                        dragWristSide === 'left'
                          ? 'bg-amber-500 text-white'
                          : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      <Hand className="h-3 w-3" />
                      {dragWristSide === 'left' ? '正在拖左手' : '拖左手'}
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setDragWristSide((s) => (s === 'right' ? 'none' : 'right'))
                      }
                      className={`inline-flex h-7 items-center gap-1 rounded-md px-2 text-[11px] font-medium cursor-pointer whitespace-nowrap ${
                        dragWristSide === 'right'
                          ? 'bg-amber-500 text-white'
                          : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      <Hand className="h-3 w-3" />
                      {dragWristSide === 'right' ? '正在拖右手' : '拖右手'}
                    </button>
                  </div>
                </div>
              </div>
    </>
  );
};
