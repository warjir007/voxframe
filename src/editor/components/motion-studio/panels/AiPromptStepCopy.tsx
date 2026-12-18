import React from 'react';
import { Check, ChevronDown, ChevronUp, Copy } from 'lucide-react';
import type { MotionStudioViewModel } from '../types';

export const AiPromptStepCopy: React.FC<Pick<
    MotionStudioViewModel,
    'showRawPrompt' |
    'setShowRawPrompt' |
    'copiedPrompt' |
    'generatedPrompt' |
    'handleCopyPrompt'
  >> = ({
  showRawPrompt,
  setShowRawPrompt,
  copiedPrompt,
  generatedPrompt,
  handleCopyPrompt,
}) => {
  return (
    <>
                  <div className="pt-4 space-y-2.5">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                      <div>
                        <h3 className="text-xs font-semibold text-slate-900">
                          第 2 步 · 复制指令发给其它 AI
                        </h3>
                        <p className="text-[11px] text-slate-500">
                          已自动附带当前角色的身材坐标与手势规则，发给 ChatGPT / DeepSeek / Claude / 豆包 等即可。
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={handleCopyPrompt}
                        className={`inline-flex h-9 items-center justify-center gap-1.5 rounded-md px-4 text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0 transition-colors ${
                          copiedPrompt
                            ? 'bg-emerald-600 text-white'
                            : 'bg-slate-900 text-white hover:bg-slate-800'
                        }`}
                      >
                        {copiedPrompt ? (
                          <>
                            <Check className="h-4 w-4" />
                            已复制！去粘贴给 AI 吧
                          </>
                        ) : (
                          <>
                            <Copy className="h-4 w-4" />
                            一键复制完整指令
                          </>
                        )}
                      </button>
                    </div>

                    <button
                      type="button"
                      onClick={() => setShowRawPrompt((v) => !v)}
                      className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-500 hover:text-slate-800 cursor-pointer"
                    >
                      {showRawPrompt ? (
                        <>
                          <ChevronUp className="h-3.5 w-3.5" />
                          收起详细指令内容
                        </>
                      ) : (
                        <>
                          <ChevronDown className="h-3.5 w-3.5" />
                          查看生成的指令原文（可选）
                        </>
                      )}
                    </button>

                    {showRawPrompt && (
                      <textarea
                        readOnly
                        rows={6}
                        value={generatedPrompt}
                        onFocus={(e) => e.currentTarget.select()}
                        className="w-full rounded-md border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-[11px] leading-relaxed text-slate-700 focus:border-blue-500 focus:outline-none"
                      />
                    )}
                  </div>
    </>
  );
};
