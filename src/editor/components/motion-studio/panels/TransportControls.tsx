import React from 'react';
import { Eye, EyeOff, HelpCircle, Pause, Play } from 'lucide-react';
import type { MotionStudioViewModel } from '../types';

export const TransportControls: React.FC<Pick<
    MotionStudioViewModel,
    'isPlaying' |
    'setIsPlaying' |
    'playbackSpeed' |
    'setPlaybackSpeed' |
    'setPlayheadSec' |
    'showBones' |
    'setShowBones' |
    'showGuideLegend' |
    'setShowGuideLegend' |
    'playheadRef' |
    'currentClip' |
    'updateCurrentClip'
  >> = ({
  isPlaying,
  setIsPlaying,
  playbackSpeed,
  setPlaybackSpeed,
  setPlayheadSec,
  showBones,
  setShowBones,
  showGuideLegend,
  setShowGuideLegend,
  playheadRef,
  currentClip,
  updateCurrentClip,
}) => {
  return (
    <>
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-2.5 py-2">
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      if (!currentClip) return;
                      if (!isPlaying && playheadRef.current >= currentClip.durationSec - 0.02) {
                        playheadRef.current = 0;
                        setPlayheadSec(0);
                      }
                      setIsPlaying((v) => !v);
                    }}
                    className="inline-flex h-8 items-center gap-1 rounded-md bg-slate-900 px-3 text-xs font-medium text-white hover:bg-slate-800 cursor-pointer whitespace-nowrap shrink-0"
                  >
                    {isPlaying ? (
                      <>
                        <Pause className="h-3.5 w-3.5 fill-current" /> 暂停
                      </>
                    ) : (
                      <>
                        <Play className="h-3.5 w-3.5 fill-current" /> 播放
                      </>
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      updateCurrentClip((c) => ({ ...c, loop: !c.loop }))
                    }
                    className={`h-8 rounded-md px-2.5 text-xs font-medium cursor-pointer whitespace-nowrap shrink-0 ${
                      currentClip?.loop
                        ? 'bg-blue-50 text-blue-700 border border-blue-200'
                        : 'border border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    {currentClip?.loop ? '循环播' : '播一次'}
                  </button>

                  <select
                    value={playbackSpeed}
                    onChange={(e) => setPlaybackSpeed(Number(e.target.value))}
                    aria-label="播放速度"
                    className="h-8 rounded-md border border-slate-200 bg-white px-1.5 text-xs font-mono tabular-nums text-slate-700"
                  >
                    <option value={0.5}>0.5x</option>
                    <option value={1}>1x</option>
                    <option value={1.5}>1.5x</option>
                  </select>
                </div>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setShowBones((v) => !v)}
                    title="平时保持关闭即可；仅在排查手臂穿帮或骨架位置时开启"
                    className={`inline-flex h-8 items-center gap-1 rounded-md px-2 text-[11px] font-medium cursor-pointer whitespace-nowrap shrink-0 ${
                      showBones
                        ? 'bg-slate-800 text-white'
                        : 'border border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    {showBones ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
                    参考线
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowGuideLegend((v) => !v)}
                    aria-label="什么是参考线"
                    title="查看参考线说明"
                    className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-slate-200 bg-white text-slate-500 hover:bg-slate-50 cursor-pointer shrink-0"
                  >
                    <HelpCircle className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>

              {(showBones || showGuideLegend) && (
                <div className="rounded-md border border-slate-200 bg-white px-3 py-2 text-[11px] leading-relaxed text-slate-600">
                  <span className="font-semibold text-slate-800">参考线是什么？</span>
                  紫线代表脊柱中轴，青/绿线代表左右手臂与 21 个手指骨点，蓝虚线是躯干防变形保护区。
                  <span className="font-medium text-slate-800">
                    做动作时无需开启，觉得画面乱时点「参考线」关掉即可。
                  </span>
                </div>
              )}
    </>
  );
};
