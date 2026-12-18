import React from 'react';
import { ORAL_VISEME_PRESETS } from '../../../../core/oralPresets';
import { Download, Eye, EyeOff, FileJson2, Play, RotateCcw, Square } from 'lucide-react';
import type { OralStudioViewModel } from '../types';

export const OralHeader: React.FC<Pick<
    OralStudioViewModel,
    'oralDebugActive' |
    'onToggleOralDebugActive' |
    'oralDebugAutoCycle' |
    'onToggleOralDebugAutoCycle' |
    'onChangeOralParams' |
    'isLive' |
    'onDownloadLipSyncShapeJson' |
    'onOpenLipSyncShapeModal'
  >> = ({
  oralDebugActive,
  onToggleOralDebugActive,
  oralDebugAutoCycle,
  onToggleOralDebugAutoCycle,
  onChangeOralParams,
  isLive,
  onDownloadLipSyncShapeJson,
  onOpenLipSyncShapeModal,
}) => {
  return (
    <>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">
              口型 · 牙齿 · 舌头 专属调试台
            </h2>
            <p className="text-[11px] text-slate-500">
              定义每颗牙齿类型与口腔材质，在数字人面部实时拖拽边缘锚点并保存为 lipsyn_shape.json（支持其他 AI 生成导入）
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            {onDownloadLipSyncShapeJson && (
              <button
                type="button"
                onClick={onDownloadLipSyncShapeJson}
                title="将当前全部生效的音素、边缘锚点、齿舌及灵敏度保存下载为 lipsyn_shape.json"
                className="inline-flex min-h-11 sm:min-h-[34px] items-center gap-1.5 rounded-lg border border-indigo-200 bg-indigo-50 px-2.5 py-1.5 text-xs font-medium text-indigo-700 hover:bg-indigo-100 whitespace-nowrap cursor-pointer"
              >
                <Download className="h-3.5 w-3.5" />
                保存 lipsyn_shape.json
              </button>
            )}
            {onOpenLipSyncShapeModal && (
              <button
                type="button"
                onClick={() => onOpenLipSyncShapeModal('import')}
                title="导入 lipsyn_shape.json 或复制 AI 提示词让其他 AI 调节生成"
                className="inline-flex min-h-11 sm:min-h-[34px] items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap cursor-pointer"
              >
                <FileJson2 className="h-3.5 w-3.5 text-indigo-600" />
                导入 / AI生成
              </button>
            )}
            <button
              type="button"
              onClick={() => onToggleOralDebugActive(!oralDebugActive)}
              aria-pressed={oralDebugActive}
              className={`inline-flex min-h-11 sm:min-h-[34px] items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                oralDebugActive
                  ? 'border-blue-600 bg-blue-600 text-white'
                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
              }`}
            >
              {oralDebugActive ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
              真人口型预览 {oralDebugActive ? '开' : '关'}
            </button>
            <button
              type="button"
              onClick={() => {
                if (!oralDebugActive) onToggleOralDebugActive(true);
                onToggleOralDebugAutoCycle(!oralDebugAutoCycle);
              }}
              aria-pressed={oralDebugAutoCycle}
              className={`inline-flex min-h-11 sm:min-h-[34px] items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                oralDebugAutoCycle
                  ? 'border-emerald-600 bg-emerald-600 text-white'
                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
              }`}
            >
              {oralDebugAutoCycle ? <Square className="h-3 w-3" /> : <Play className="h-3 w-3" />}
              音素演示
            </button>
            <button
              type="button"
              onClick={() => {
                onToggleOralDebugAutoCycle(false);
                onChangeOralParams(ORAL_VISEME_PRESETS[0].pose);
              }}
              className="inline-flex min-h-11 sm:min-h-[34px] items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50 whitespace-nowrap cursor-pointer"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              闭口归位
            </button>
          </div>
        </div>

        {isLive && (
          <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] text-amber-800">
            实时语音驱动中：牙齿与嘴型切换立即生效；测试静态口型请先暂停语音。
          </div>
        )}
    </>
  );
};
