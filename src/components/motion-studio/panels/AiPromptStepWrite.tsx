import React from 'react';
import { MOTION_PROMPT_QUICK_IDEAS } from '../../../lib/motionChoreographyPrompt';
import type { MotionStudioViewModel } from '../types';

export const AiPromptStepWrite: React.FC<Pick<
    MotionStudioViewModel,
    'userSentence' |
    'setUserSentence' |
    'promptMode' |
    'setPromptMode' |
    'promptTargetDuration' |
    'setPromptTargetDuration' |
    'promptTargetLoop' |
    'setPromptTargetLoop' |
    'currentClip'
  >> = ({
  userSentence,
  setUserSentence,
  promptMode,
  setPromptMode,
  promptTargetDuration,
  setPromptTargetDuration,
  promptTargetLoop,
  setPromptTargetLoop,
  currentClip,
}) => {
  return (
    <>
                  <div className="space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <h3 className="text-xs font-semibold text-slate-900">
                          第 1 步 · 用大白话描述想要的动作
                        </h3>
                        <p className="text-[11px] text-slate-500">
                          写下动作或点一个例子，不用懂任何代码或参数。
                        </p>
                      </div>
                      <div className="flex items-center gap-1 text-[11px]">
                        <button
                          type="button"
                          onClick={() => setPromptMode('new-clip')}
                          className={`rounded-md px-2.5 py-1 font-medium cursor-pointer whitespace-nowrap ${
                            promptMode === 'new-clip'
                              ? 'bg-slate-900 text-white'
                              : 'border border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                          }`}
                        >
                          做新动作
                        </button>
                        <button
                          type="button"
                          onClick={() => setPromptMode('refine-clip')}
                          disabled={!currentClip}
                          className={`rounded-md px-2.5 py-1 font-medium cursor-pointer whitespace-nowrap disabled:opacity-40 ${
                            promptMode === 'refine-clip'
                              ? 'bg-slate-900 text-white'
                              : 'border border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                          }`}
                        >
                          改当前动作
                        </button>
                      </div>
                    </div>

                    <textarea
                      rows={2}
                      value={userSentence}
                      onChange={(e) => setUserSentence(e.target.value)}
                      placeholder="例如：右手抬起到胸前比OK手势并歪头微笑，然后轻轻挥手"
                      className="w-full rounded-md border border-slate-200 bg-white px-3 py-2 text-xs text-slate-800 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none"
                    />

                    <div className="flex flex-wrap items-center gap-1.5">
                      {MOTION_PROMPT_QUICK_IDEAS.map((idea) => (
                        <button
                          key={idea.id}
                          type="button"
                          onClick={() => setUserSentence(idea.sentence)}
                          className="rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] text-slate-700 hover:bg-slate-100 cursor-pointer whitespace-nowrap"
                        >
                          {idea.label}
                        </button>
                      ))}
                    </div>

                    <div className="flex flex-wrap items-center gap-3 pt-0.5 text-[11px]">
                      <label className="flex items-center gap-1.5 text-slate-600">
                        <span>时长</span>
                        <select
                          value={promptTargetDuration}
                          onChange={(e) => setPromptTargetDuration(e.target.value)}
                          className="h-7 rounded border border-slate-200 bg-white px-2 font-mono text-[11px] text-slate-800"
                        >
                          <option value="auto">AI 自动</option>
                          <option value="1.8">1.8 秒（轻快）</option>
                          <option value="2.8">2.8 秒（标准）</option>
                          <option value="4.0">4.0 秒（舒展）</option>
                          <option value="6.0">6.0 秒（连贯多段）</option>
                        </select>
                      </label>
                      <label className="flex items-center gap-1.5 text-slate-600">
                        <span>播放方式</span>
                        <select
                          value={promptTargetLoop}
                          onChange={(e) =>
                            setPromptTargetLoop(e.target.value as 'auto' | 'true' | 'false')
                          }
                          className="h-7 rounded border border-slate-200 bg-white px-2 text-[11px] text-slate-800"
                        >
                          <option value="auto">自动判断</option>
                          <option value="false">做完停住</option>
                          <option value="true">一直循环</option>
                        </select>
                      </label>
                    </div>
                  </div>
    </>
  );
};
