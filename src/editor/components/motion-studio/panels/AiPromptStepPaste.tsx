import React from 'react';
import { Play, Upload } from 'lucide-react';
import type { MotionStudioViewModel } from '../types';

export const AiPromptStepPaste: React.FC<Pick<
    MotionStudioViewModel,
    'pasteJsonText' |
    'setPasteJsonText' |
    'parseFeedback' |
    'jsonFileInputRef' |
    'handleParseAndImportJson' |
    'handleUploadJsonFile'
  >> = ({
  pasteJsonText,
  setPasteJsonText,
  parseFeedback,
  jsonFileInputRef,
  handleParseAndImportJson,
  handleUploadJsonFile,
}) => {
  return (
    <>
                  <div className="pt-4 space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <h3 className="text-xs font-semibold text-slate-900">
                          第 3 步 · 把 AI 回复的内容整段贴进来
                        </h3>
                        <p className="text-[11px] text-slate-500">
                          不用自己删多余文字，直接把 AI 的整条回复粘贴进来就行。
                        </p>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <input
                          ref={jsonFileInputRef}
                          type="file"
                          accept=".json,application/json,text/plain"
                          onChange={handleUploadJsonFile}
                          className="hidden"
                        />
                        <button
                          type="button"
                          onClick={() => jsonFileInputRef.current?.click()}
                          className="inline-flex h-8 items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer whitespace-nowrap"
                        >
                          <Upload className="h-3.5 w-3.5" />
                          选文件
                        </button>
                        <button
                          type="button"
                          onClick={handleParseAndImportJson}
                          className="inline-flex h-8 items-center gap-1.5 rounded-md bg-blue-600 px-3.5 text-xs font-semibold text-white hover:bg-blue-700 cursor-pointer whitespace-nowrap"
                        >
                          <Play className="h-3.5 w-3.5 fill-current" />
                          导入并立刻预览
                        </button>
                      </div>
                    </div>

                    <textarea
                      rows={4}
                      value={pasteJsonText}
                      onChange={(e) => setPasteJsonText(e.target.value)}
                      placeholder="把其它 AI 回复的代码/结果粘贴到这里，然后点「导入并立刻预览」..."
                      className="w-full rounded-md border border-slate-200 bg-white px-3 py-2 font-mono text-[11px] leading-relaxed text-slate-800 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none"
                    />

                    {parseFeedback && (
                      <div
                        className={`rounded-md border px-3 py-2 text-xs ${
                          parseFeedback.kind === 'success'
                            ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                            : 'border-red-200 bg-red-50 text-red-700'
                        }`}
                      >
                        <p className="font-medium">{parseFeedback.message}</p>
                        {parseFeedback.warnings && parseFeedback.warnings.length > 0 && (
                          <p className="mt-1 font-mono text-[11px] opacity-85">
                            已自动优化：{parseFeedback.warnings.join('；')}
                          </p>
                        )}
                      </div>
                    )}
                  </div>
    </>
  );
};
