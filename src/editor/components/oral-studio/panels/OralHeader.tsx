import React from 'react';
import { ORAL_VISEME_PRESETS } from '../../../../core/oralPresets';
import { Download, Eye, EyeOff, FileJson2, Play, RotateCcw, Smile, Sparkles, Square } from 'lucide-react';
import type { OralStudioViewModel } from '../types';

export const OralHeader: React.FC<
  Pick<
    OralStudioViewModel,
    | 'oralDebugActive'
    | 'onToggleOralDebugActive'
    | 'oralDebugAutoCycle'
    | 'onToggleOralDebugAutoCycle'
    | 'onChangeOralParams'
    | 'isLive'
    | 'onDownloadLipSyncShapeJson'
    | 'onOpenLipSyncShapeModal'
  > & {
    isTeethTabActive?: boolean;
    onOpenTeethStudio?: () => void;
    isTongueTabActive?: boolean;
    onOpenTongueStudio?: () => void;
  }
> = ({
  oralDebugActive,
  onToggleOralDebugActive,
  oralDebugAutoCycle,
  onToggleOralDebugAutoCycle,
  onChangeOralParams,
  isLive,
  onDownloadLipSyncShapeJson,
  onOpenLipSyncShapeModal,
  isTeethTabActive,
  onOpenTeethStudio,
  isTongueTabActive,
  onOpenTongueStudio,
}) => {
  return (
    <div className="space-y-2.5">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <h2 className="text-sm font-semibold text-slate-900">口齿与舌位调试台</h2>
          <p className="text-[11px] text-slate-500">
            实时驱动数字人真人预览，按分类微调口型、自定义音素、牙齿与材质
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {/* Primary preview actions */}
          <div className="inline-flex items-center rounded-lg border border-slate-200 bg-slate-50 p-0.5">
            <button
              type="button"
              onClick={() => onToggleOralDebugActive(!oralDebugActive)}
              aria-pressed={oralDebugActive}
              className={`inline-flex min-h-[34px] items-center gap-1 rounded-md px-2.5 py-1 text-[11px] font-medium transition-colors whitespace-nowrap cursor-pointer ${
                oralDebugActive
                  ? 'bg-blue-600 text-white shadow-xs'
                  : 'text-slate-700 hover:bg-white'
              }`}
            >
              {oralDebugActive ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
              真人预览{oralDebugActive ? '开' : '关'}
            </button>
            <button
              type="button"
              onClick={() => {
                if (!oralDebugActive) onToggleOralDebugActive(true);
                onToggleOralDebugAutoCycle(!oralDebugAutoCycle);
              }}
              aria-pressed={oralDebugAutoCycle}
              className={`inline-flex min-h-[34px] items-center gap-1 rounded-md px-2.5 py-1 text-[11px] font-medium transition-colors whitespace-nowrap cursor-pointer ${
                oralDebugAutoCycle
                  ? 'bg-emerald-600 text-white shadow-xs'
                  : 'text-slate-700 hover:bg-white'
              }`}
            >
              {oralDebugAutoCycle ? <Square className="h-3 w-3" /> : <Play className="h-3 w-3" />}
              演示
            </button>
            <button
              type="button"
              onClick={() => {
                onToggleOralDebugAutoCycle(false);
                onChangeOralParams(ORAL_VISEME_PRESETS[0].pose);
              }}
              title="恢复闭口待机姿势"
              className="inline-flex min-h-[34px] items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium text-slate-600 hover:bg-white whitespace-nowrap cursor-pointer"
            >
              <RotateCcw className="h-3 w-3" />
              归位
            </button>
          </div>

          {onOpenTeethStudio && (
            <button
              type="button"
              onClick={onOpenTeethStudio}
              aria-pressed={isTeethTabActive}
              title="进入整排牙弓弧度、单颗牙齿与牙龈专业编排界面"
              className={`inline-flex min-h-[36px] items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-medium transition-colors whitespace-nowrap cursor-pointer ${
                isTeethTabActive
                  ? 'border-blue-600 bg-blue-600 text-white shadow-xs'
                  : 'border-blue-200 bg-blue-50 text-blue-700 hover:bg-blue-100'
              }`}
            >
              <Smile className="h-3.5 w-3.5" />
              牙齿编排
            </button>
          )}

          {onOpenTongueStudio && (
            <button
              type="button"
              onClick={onOpenTongueStudio}
              aria-pressed={isTongueTabActive}
              title="进入舌头造型蓝图、矢状舌位剖面与音素舌动专业编排调试界面"
              className={`inline-flex min-h-[36px] items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-medium transition-colors whitespace-nowrap cursor-pointer ${
                isTongueTabActive
                  ? 'border-pink-600 bg-pink-600 text-white shadow-xs'
                  : 'border-pink-200 bg-pink-50 text-pink-700 hover:bg-pink-100'
              }`}
            >
              <Sparkles className="h-3.5 w-3.5" />
              舌头编排
            </button>
          )}

          {/* Secondary JSON actions */}
          {(onDownloadLipSyncShapeJson || onOpenLipSyncShapeModal) && (
            <div className="inline-flex items-center gap-1">
              {onDownloadLipSyncShapeJson && (
                <button
                  type="button"
                  onClick={onDownloadLipSyncShapeJson}
                  title="保存下载 lipsyn_shape.json"
                  className="inline-flex min-h-[36px] items-center gap-1 rounded-lg border border-indigo-200 bg-indigo-50 px-2.5 py-1 text-[11px] font-medium text-indigo-700 hover:bg-indigo-100 whitespace-nowrap cursor-pointer"
                >
                  <Download className="h-3.5 w-3.5" />
                  导出
                </button>
              )}
              {onOpenLipSyncShapeModal && (
                <button
                  type="button"
                  onClick={() => onOpenLipSyncShapeModal('import')}
                  title="导入 JSON 或复制 AI 提示词"
                  className="inline-flex min-h-[36px] items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap cursor-pointer"
                >
                  <FileJson2 className="h-3.5 w-3.5 text-indigo-600" />
                  导入 / AI
                </button>
              )}
            </div>
          )}
        </div>
      </div>

      {isLive && (
        <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] text-amber-800">
          实时语音驱动中：牙齿与嘴型切换立即生效；预览静态音素请先暂停语音。
        </div>
      )}
    </div>
  );
};
