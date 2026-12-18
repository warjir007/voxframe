import React from 'react';
import { Check, Copy, Download } from 'lucide-react';
import type { MotionStudioViewModel } from '../types';

export const LibraryExportPanel: React.FC<Pick<
    MotionStudioViewModel,
    'copiedClipJson' |
    'currentClip' |
    'handleExportClipJson' |
    'handleCopyClipJson'
  >> = ({ copiedClipJson, currentClip, handleExportClipJson, handleCopyClipJson }) => {
  return (
    <>
                  {currentClip && (
                    <div className="pt-4 space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-slate-800">
                          导出与备份动作文件
                        </span>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={handleCopyClipJson}
                            className="inline-flex h-8 items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer whitespace-nowrap"
                          >
                            {copiedClipJson ? (
                              <>
                                <Check className="h-3.5 w-3.5 text-emerald-600" />
                                已复制
                              </>
                            ) : (
                              <>
                                <Copy className="h-3.5 w-3.5" />
                                复制动作数据
                              </>
                            )}
                          </button>
                          <button
                            type="button"
                            onClick={handleExportClipJson}
                            className="inline-flex h-8 items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer whitespace-nowrap"
                          >
                            <Download className="h-3.5 w-3.5" />
                            下载备份
                          </button>
                        </div>
                      </div>

                      <pre className="max-h-48 overflow-auto rounded-md border border-slate-200 bg-slate-50 p-3 font-mono text-[11px] leading-relaxed text-slate-700">
                        {JSON.stringify(currentClip, null, 2)}
                      </pre>
                    </div>
                  )}
    </>
  );
};
