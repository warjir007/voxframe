import React from 'react';
import { VALID_ANIMATION_CATEGORIES } from '../../../lib/motionChoreographyPrompt';
import type { RigAnimationCategory, RigAnimationClip } from '../../../../core/types';
import { CATEGORY_LABELS } from '../constants';
import { CompactSlider } from '../controls/CompactSlider';
import type { MotionStudioViewModel } from '../types';

export const InspectorPoseGuide: React.FC<Omit<Pick<
    MotionStudioViewModel,
    'currentClip' |
    'safeKfIdx' |
    'updateCurrentClip' |
    'handleMirrorArmsOnKeyframe' |
    'handleApplyWholePosePreset'
  >, 'currentClip'> & { currentClip: RigAnimationClip }> = ({
  currentClip,
  safeKfIdx,
  updateCurrentClip,
  handleMirrorArmsOnKeyframe,
  handleApplyWholePosePreset,
}) => {
  return (
    <>
                  <div className="space-y-3">
                    <div className="rounded-md bg-blue-50/70 px-3 py-2 text-[11px] leading-relaxed text-blue-900">
                      <span className="font-semibold">新手 2 步做动画：</span>
                      先在时间轴选中第几个姿势点（比如「姿势2」），再点下面的快捷姿势或拖动滑块，动画就会在各姿势之间自动丝滑过渡。
                    </div>

                    <div className="space-y-1.5">
                      <span className="text-xs font-semibold text-slate-800">
                        一键套用第 {safeKfIdx + 1} 个姿势的造型
                      </span>
                      <div className="flex flex-wrap items-center gap-1.5">
                        {(
                          [
                            { id: 'reset', text: '站立还原' },
                            { id: 'wave', text: '👋 开心挥手' },
                            { id: 'think', text: '🤔 托腮思考' },
                            { id: 'ok', text: '👌 比 OK 欢呼' },
                            { id: 'bow', text: '🙇 礼貌鞠躬' },
                            { id: 'hips', text: '💁 双手叉腰' },
                          ] as const
                        ).map((p) => (
                          <button
                            key={p.id}
                            type="button"
                            onClick={() => handleApplyWholePosePreset(p.id)}
                            className="h-8 rounded-md border border-slate-200 bg-slate-50 px-2.5 text-xs font-medium text-slate-700 hover:bg-slate-100 cursor-pointer whitespace-nowrap"
                          >
                            {p.text}
                          </button>
                        ))}
                      </div>
                    </div>

                    {/* Clip Name & Total Time */}
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-1">
                      <label className="flex flex-col gap-1 sm:col-span-2">
                        <span className="text-[11px] font-medium text-slate-600">动作名称</span>
                        <input
                          type="text"
                          value={currentClip.name}
                          onChange={(e) =>
                            updateCurrentClip((c) => ({ ...c, name: e.target.value }))
                          }
                          className="h-8 rounded-md border border-slate-200 bg-white px-2.5 text-xs text-slate-900 focus:border-blue-500 focus:outline-none"
                        />
                      </label>
                      <label className="flex flex-col gap-1">
                        <span className="text-[11px] font-medium text-slate-600">动作类型</span>
                        <select
                          value={currentClip.category ?? 'custom'}
                          onChange={(e) =>
                            updateCurrentClip((c) => ({
                              ...c,
                              category: e.target.value as RigAnimationCategory,
                            }))
                          }
                          className="h-8 rounded-md border border-slate-200 bg-white px-2 text-xs text-slate-800"
                        >
                          {VALID_ANIMATION_CATEGORIES.map((cat) => (
                            <option key={cat} value={cat}>
                              {CATEGORY_LABELS[cat]}
                            </option>
                          ))}
                        </select>
                      </label>
                      <div className="sm:col-span-2">
                        <CompactSlider
                          label="整个动作总时长"
                          value={currentClip.durationSec}
                          min={0.6}
                          max={12}
                          step={0.1}
                          unit=" 秒"
                          onChange={(val) =>
                            updateCurrentClip((c) => ({ ...c, durationSec: val }))
                          }
                        />
                      </div>
                      <div className="flex items-end sm:justify-end">
                        <button
                          type="button"
                          onClick={handleMirrorArmsOnKeyframe}
                          className="h-8 rounded-md border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer whitespace-nowrap"
                        >
                          左右手动作对调
                        </button>
                      </div>
                    </div>
                  </div>
    </>
  );
};
