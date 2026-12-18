import React from 'react';
import type { RigAnimationClip, RigAnimationKeyframe } from '../../../../core/types';
import { Trash2 } from 'lucide-react';
import { CompactSlider } from '../controls/CompactSlider';
import type { MotionStudioViewModel } from '../types';

export const KeyframeTimingControls: React.FC<Omit<Pick<
    MotionStudioViewModel,
    'setIsPlaying' |
    'setPlayheadSec' |
    'playheadRef' |
    'currentClip' |
    'safeKfIdx' |
    'currentKf' |
    'updateCurrentKeyframe' |
    'handleDuplicateKeyframe' |
    'handleDeleteKeyframe'
  >, 'currentClip' | 'currentKf'> & { currentClip: RigAnimationClip; currentKf: RigAnimationKeyframe }> = ({
  setIsPlaying,
  setPlayheadSec,
  playheadRef,
  currentClip,
  safeKfIdx,
  currentKf,
  updateCurrentKeyframe,
  handleDuplicateKeyframe,
  handleDeleteKeyframe,
}) => {
  return (
    <>
                  <div className="pt-3.5 space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-slate-900 font-mono tabular-nums">
                        正在编辑：姿势 {safeKfIdx + 1}（第 {(currentKf.t * currentClip.durationSec).toFixed(2)} 秒处）
                      </span>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={handleDuplicateKeyframe}
                          className="h-7 rounded-md border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer whitespace-nowrap"
                        >
                          复制这个姿势
                        </button>
                        <button
                          type="button"
                          onClick={handleDeleteKeyframe}
                          disabled={currentClip.keyframes.length <= 2}
                          className="inline-flex h-7 items-center gap-1 rounded-md border border-red-200 bg-red-50 px-2.5 text-xs font-medium text-red-600 hover:bg-red-100 disabled:opacity-40 cursor-pointer whitespace-nowrap"
                        >
                          <Trash2 className="h-3 w-3" />
                          删除
                        </button>
                      </div>
                    </div>

                    <CompactSlider
                      label="这个姿势出现在第几拍"
                      hint="0 = 动画开头，0.5 = 动画正中间，1 = 动画结束"
                      value={currentKf.t}
                      min={0}
                      max={1}
                      step={0.01}
                      onChange={(val) => {
                        setIsPlaying(false);
                        updateCurrentKeyframe((kf) => ({ ...kf, t: val }));
                        const nextSec = val * currentClip.durationSec;
                        playheadRef.current = nextSec;
                        setPlayheadSec(nextSec);
                      }}
                    />
                  </div>
    </>
  );
};
