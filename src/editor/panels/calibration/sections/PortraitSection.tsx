// 校准板块 · portrait 领域分区（自 CastTab 拆分，JSX 与行为保持不变；窄 props）。
import { Check, Download, FileUp, ImagePlus, Maximize2, RefreshCw, Save, Sparkles, Undo2 } from 'lucide-react';
import type { CastTabProps } from '../types';

export type PortraitSectionProps = Pick<
  CastTabProps,
  'activeSavedPortraitId' |
  'analysis' |
  'analyzeError' |
  'autoDetectMouth' |
  'closedEyeAlignNote' |
  'closedEyeName' |
  'handleClosedEyeUpload' |
  'handleDownloadCurrentPic' |
  'handleFitCompletePersonPortrait' |
  'handlePhotoUpload' |
  'handleReplaceCurrentPhoto' |
  'handleReanalyzeCurrent' |
  'handleRestoreOriginalPortrait' |
  'handleSaveUploadedPortrait' |
  'handleToggleAutoDetectMouth' |
  'isAnalyzingFace' |
  'isDraggingFile' |
  'isFittedPortraitApplied' |
  'isSavingPortrait' |
  'portraitFitFillMode' |
  'portraitFitNotice' |
  'portraitFitScale' |
  'portraitFitVerticalAlign' |
  'portraitSaveName' |
  'portraitSaveNotice' |
  'selectedPresetId' |
  'setIsDraggingFile' |
  'setPortraitFitFillMode' |
  'setPortraitFitScale' |
  'setPortraitFitVerticalAlign' |
  'setPortraitSaveName'
>;

export function PortraitSection(props: PortraitSectionProps) {
  const {
    activeSavedPortraitId,
    analysis,
    analyzeError,
    autoDetectMouth,
    closedEyeAlignNote,
    closedEyeName,
    handleClosedEyeUpload,
    handleDownloadCurrentPic,
    handleFitCompletePersonPortrait,
    handlePhotoUpload,
    handleReplaceCurrentPhoto,
    handleReanalyzeCurrent,
    handleRestoreOriginalPortrait,
    handleSaveUploadedPortrait,
    handleToggleAutoDetectMouth,
    isAnalyzingFace,
    isDraggingFile,
    isFittedPortraitApplied,
    isSavingPortrait,
    portraitFitFillMode,
    portraitFitNotice,
    portraitFitScale,
    portraitFitVerticalAlign,
    portraitSaveName,
    portraitSaveNotice,
    selectedPresetId,
    setIsDraggingFile,
    setPortraitFitFillMode,
    setPortraitFitScale,
    setPortraitFitVerticalAlign,
    setPortraitSaveName,
  } = props;
  return (
    <>
      {/* Group A: Portrait Source & AI Landmark Detection */}
      <div className="pb-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">
              素材与人像
            </h2>
            <p className="text-[11px] text-slate-500">
              上传人像或动物照片，或从下方选择样例；锚点在锚点编辑器里校准
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleToggleAutoDetectMouth}
              aria-pressed={autoDetectMouth}
              title="Toggle automatic mouth & face detection when uploading a photo"
              className={`rounded-md px-2.5 py-1 text-[11px] font-medium transition-colors min-h-[44px] sm:min-h-[36px] cursor-pointer whitespace-nowrap ${
                autoDetectMouth
                  ? 'bg-emerald-600 text-white hover:bg-emerald-700'
                  : 'border border-slate-200 bg-white text-slate-600 hover:bg-slate-100'
              }`}
            >
              自动检测 {autoDetectMouth ? '开' : '关'}
            </button>
            <button
              type="button"
              onClick={handleReanalyzeCurrent}
              disabled={isAnalyzingFace}
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-blue-600 transition-colors hover:bg-blue-50/60 disabled:opacity-50 whitespace-nowrap min-h-[44px] sm:min-h-[36px] cursor-pointer"
            >
              <RefreshCw
                className={`h-3 w-3 ${isAnalyzingFace ? 'animate-spin' : ''}`}
              />
              检测嘴部
            </button>
          </div>
        </div>

    {/* Upload Dropzone */}
    <label
      onDragOver={(e) => {
        e.preventDefault();
        setIsDraggingFile(true);
      }}
      onDragLeave={() => setIsDraggingFile(false)}
      onDrop={(e) => {
        e.preventDefault();
        setIsDraggingFile(false);
        const file = e.dataTransfer.files?.[0];
        if (file) handlePhotoUpload(file);
      }}
      className={`mt-3 flex cursor-pointer items-center gap-3.5 rounded-lg border border-dashed p-3.5 transition-colors ${
        isDraggingFile
          ? 'border-blue-600 bg-blue-50/70'
          : 'border-slate-300 bg-slate-50 hover:border-slate-400 hover:bg-slate-100/70'
      }`}
    >
      <input
        type="file"
        accept="image/png,image/jpeg,image/webp"
        className="sr-only"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) handlePhotoUpload(file);
          e.target.value = '';
        }}
      />
      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-white text-slate-700 shadow-xs ring-1 ring-slate-200">
        <ImagePlus className="h-5 w-5" />
      </div>
      <div className="min-w-0 flex-1">
        <p className="text-sm font-medium text-slate-900">
          上传人像或动物照片
        </p>
        <p className="truncate text-xs text-slate-500">
          {autoDetectMouth
            ? 'JPG, PNG, or WebP · Auto-detects mouth & eyes on upload'
            : 'JPG, PNG, or WebP · Manual anchors mode (auto-detect off)'}
        </p>
      </div>
      <span className="rounded-md bg-white px-2.5 py-1 text-xs font-medium text-slate-700 ring-1 ring-slate-200 whitespace-nowrap">
        Browse
      </span>
    </label>
    {handleReplaceCurrentPhoto && (
      <label
        onDragOver={(e) => {
          e.preventDefault();
          setIsDraggingFile(true);
        }}
        onDragLeave={() => setIsDraggingFile(false)}
        onDrop={(e) => {
          e.preventDefault();
          setIsDraggingFile(false);
          const file = e.dataTransfer.files?.[0];
          if (file) handleReplaceCurrentPhoto(file);
        }}
        className="mt-2 flex cursor-pointer items-center gap-3.5 rounded-lg border border-dashed border-emerald-300 bg-emerald-50/50 p-3.5 transition-colors hover:border-emerald-400 hover:bg-emerald-50"
      >
        <input
          type="file"
          accept="image/png,image/jpeg,image/webp"
          className="sr-only"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) handleReplaceCurrentPhoto(file);
            e.target.value = '';
          }}
        />
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-white text-emerald-700 shadow-xs ring-1 ring-emerald-200">
          <FileUp className="h-5 w-5" />
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-medium text-slate-900">
            上传覆盖当前照片（保留全部配置）
          </p>
          <p className="truncate text-xs text-slate-500">
            直接替换当前底图，将当前全部锚点、口型、音素、音色、骨骼与舞台设置完整应用到新照片
          </p>
        </div>
        <span className="rounded-md bg-emerald-600 px-2.5 py-1 text-xs font-medium text-white shadow-xs whitespace-nowrap">
          覆盖替换
        </span>
      </label>
    )}
    {portraitFitNotice?.startsWith('已覆盖当前照片') && (
      <div className="mt-2 flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 text-[11px] font-medium text-emerald-800">
        <Check className="h-3.5 w-3.5 shrink-0 text-emerald-600" />
        <span>{portraitFitNotice}</span>
      </div>
    )}
    <label className="mt-2 flex cursor-pointer items-center gap-3.5 rounded-lg border border-dashed border-slate-300 bg-slate-50 p-3.5 transition-colors hover:border-slate-400 hover:bg-slate-100/70">
      <input
        type="file"
        accept="image/png,image/jpeg,image/webp"
        className="sr-only"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) handleClosedEyeUpload(file);
          e.target.value = '';
        }}
      />
      <div className="min-w-0 flex-1">
        <p className="text-sm font-medium text-slate-900">闭眼照片（眨眼用）</p>
        <p className="truncate text-xs text-slate-500">
          {closedEyeName
            ? `已启用照片眨眼：${closedEyeName}${closedEyeAlignNote ? ` · ${closedEyeAlignNote}` : ''}`
            : '上传完全闭眼的照片（构图略有差异会自动对齐），眨眼时与睁眼主照片过渡'}
        </p>
      </div>
      <span className="rounded-md bg-white px-2.5 py-1 text-xs font-medium text-slate-700 ring-1 ring-slate-200 whitespace-nowrap">
        Browse
      </span>
    </label>

    {/* 一键完整人像适配与缩放 (Full Subject Fit & Scale) */}
    {selectedPresetId === 'custom' && (
      <div className="mt-3.5 rounded-xl border border-blue-200/90 bg-gradient-to-b from-blue-50/60 via-white to-slate-50/70 p-3.5 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-blue-600 text-white shadow-xs">
              <Maximize2 className="h-4 w-4" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-xs font-semibold text-slate-900">
                  一键完整人像适配与缩放
                </h3>
                {isFittedPortraitApplied ? (
                  <span className="inline-flex items-center gap-0.5 rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-semibold text-emerald-800">
                    <Check className="h-3 w-3 text-emerald-600" /> 已使用处理后图片
                  </span>
                ) : (
                  <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-medium text-amber-800">
                    原始正方裁剪中
                  </span>
                )}
              </div>
              <p className="text-[11px] text-slate-500">
                完整展示整个人物（消除头顶或全身裁剪），按比例自适应缩放并智能填充背景，后续口型与动作全面使用此处理后的图片
              </p>
            </div>
          </div>

          {isFittedPortraitApplied && handleRestoreOriginalPortrait && (
            <button
              type="button"
              onClick={handleRestoreOriginalPortrait}
              disabled={isAnalyzingFace}
              className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-600 hover:bg-slate-50 disabled:opacity-50 cursor-pointer min-h-[32px]"
              title="恢复为原始未适配图片"
            >
              <Undo2 className="h-3 w-3" />
              恢复原图
            </button>
          )}
        </div>

        {/* 一键完成按钮 (Primary One-Click Button) */}
        <div className="mt-3">
          <button
            type="button"
            onClick={() => handleFitCompletePersonPortrait?.()}
            disabled={isAnalyzingFace}
            className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-gradient-to-r from-blue-600 via-indigo-600 to-blue-700 px-4 py-2 text-xs font-semibold text-white shadow-xs transition-all hover:from-blue-700 hover:to-indigo-800 disabled:opacity-50 cursor-pointer min-h-[40px]"
          >
            <Sparkles className="h-4 w-4" />
            {isFittedPortraitApplied
              ? `重新应用完整人物适配 (${Math.round((portraitFitScale ?? 0.88) * 100)}% 比例缩放)`
              : `一键完整显示整个人物 (${Math.round((portraitFitScale ?? 0.88) * 100)}% 比例居中缩放)`}
          </button>
        </div>

        {/* 参数微调 (Fine Tuning Controls) */}
        <div className="mt-3 grid grid-cols-1 gap-3 border-t border-slate-200/60 pt-3 sm:grid-cols-3">
          {/* 1. 缩放比例 */}
          <div>
            <div className="flex items-center justify-between text-xs">
              <label className="font-medium text-slate-700">缩放比例 (Scale)</label>
              <span className="font-mono text-[11px] font-semibold text-blue-700 tabular-nums">
                {Math.round((portraitFitScale ?? 0.88) * 100)}%
              </span>
            </div>
            <input
              type="range"
              min={0.5}
              max={1.0}
              step={0.02}
              value={portraitFitScale ?? 0.88}
              onChange={(e) => {
                const val = Number(e.target.value);
                setPortraitFitScale?.(val);
              }}
              className="mt-1.5 h-1.5 w-full cursor-pointer accent-blue-600"
            />
            <div className="mt-1 flex items-center justify-between gap-1">
              {[
                { label: '75%', val: 0.75 },
                { label: '80%', val: 0.8 },
                { label: '88% (荐)', val: 0.88 },
                { label: '95%', val: 0.95 },
                { label: '100%', val: 1.0 },
              ].map((chip) => (
                <button
                  key={chip.val}
                  type="button"
                  onClick={() => {
                    setPortraitFitScale?.(chip.val);
                    if (isFittedPortraitApplied) {
                      handleFitCompletePersonPortrait?.({ scaleRatio: chip.val });
                    }
                  }}
                  className={`rounded px-1.5 py-0.5 text-[10px] font-mono transition-colors cursor-pointer ${
                    Math.abs((portraitFitScale ?? 0.88) - chip.val) < 0.015
                      ? 'bg-blue-600 text-white font-semibold'
                      : 'border border-slate-200 bg-white text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  {chip.label}
                </button>
              ))}
            </div>
          </div>

          {/* 2. 垂直展示对齐 */}
          <div>
            <label className="text-xs font-medium text-slate-700 block mb-1">
              垂直展示位置 (Alignment)
            </label>
            <div className="grid grid-cols-3 gap-1">
              {[
                { id: 'top', label: '偏上' },
                { id: 'center', label: '居中 (荐)' },
                { id: 'bottom', label: '靠下站立' },
              ].map((pos) => {
                const active = (portraitFitVerticalAlign ?? 'center') === pos.id;
                return (
                  <button
                    key={pos.id}
                    type="button"
                    onClick={() => {
                      setPortraitFitVerticalAlign?.(pos.id as any);
                      if (isFittedPortraitApplied) {
                        handleFitCompletePersonPortrait?.({ verticalAlign: pos.id as any });
                      }
                    }}
                    className={`rounded border py-1.5 px-1 text-center text-[11px] font-medium transition-colors cursor-pointer min-h-[30px] ${
                      active
                        ? 'border-blue-600 bg-blue-600 text-white font-semibold shadow-xs'
                        : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    {pos.label}
                  </button>
                );
              })}
            </div>
            <p className="mt-1 text-[10px] text-slate-400">
              半身照推荐居中，全身站姿照推荐靠下
            </p>
          </div>

          {/* 3. 边框背景填充 */}
          <div>
            <label className="text-xs font-medium text-slate-700 block mb-1">
              边缘背景填充 (Background)
            </label>
            <div className="grid grid-cols-2 gap-1">
              {[
                { id: 'ambient-blur', label: '智能环境模糊' },
                { id: 'studio-dark', label: '沉浸演播暗色' },
                { id: 'solid-dark', label: '纯黑背景' },
                { id: 'solid-white', label: '极简纯白' },
              ].map((bg) => {
                const active = (portraitFitFillMode ?? 'ambient-blur') === bg.id;
                return (
                  <button
                    key={bg.id}
                    type="button"
                    onClick={() => {
                      setPortraitFitFillMode?.(bg.id as any);
                      if (isFittedPortraitApplied) {
                        handleFitCompletePersonPortrait?.({ fillMode: bg.id as any });
                      }
                    }}
                    className={`rounded border py-1 px-1.5 text-left text-[10px] font-medium transition-colors cursor-pointer truncate ${
                      active
                        ? 'border-blue-600 bg-blue-50 text-blue-900 font-semibold ring-1 ring-blue-600'
                        : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    {bg.label}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Fit notice */}
        {portraitFitNotice && !portraitFitNotice.startsWith('已覆盖当前照片') && (
          <div className="mt-2.5 flex items-center gap-1.5 rounded-lg bg-emerald-50 border border-emerald-200/80 px-2.5 py-1.5 text-[11px] font-medium text-emerald-800">
            <Check className="h-3.5 w-3.5 text-emerald-600 shrink-0" />
            <span>{portraitFitNotice}</span>
          </div>
        )}
      </div>
    )}

    {!analysis.detected &&
      selectedPresetId === 'custom' &&
      !isAnalyzingFace &&
      !analyzeError && (
        <p className="mt-2.5 text-xs text-slate-600">
手动模式：拖动人像上的标记对齐嘴部，或点上方「检测嘴部」重新自动检测。
        </p>
      )}

    {selectedPresetId === 'custom' && (
      <div className="mt-3 pt-3 border-t border-slate-100">
        <div className="flex flex-wrap items-center gap-2">
          <input
            type="text"
            value={portraitSaveName}
            onChange={(e) => setPortraitSaveName(e.target.value)}
            placeholder="Name photo (e.g. Octopus)"
            className="min-w-0 flex-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
          />
          <button
            type="button"
            onClick={handleSaveUploadedPortrait}
            disabled={isSavingPortrait}
            className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-medium text-white transition-colors hover:bg-blue-700 disabled:opacity-50 whitespace-nowrap min-h-[44px] sm:min-h-[36px] cursor-pointer"
          >
            <Save className="h-3.5 w-3.5" />
            {isSavingPortrait
              ? 'Saving...'
              : activeSavedPortraitId
                ? 'Update Saved'
                : 'Save Photo'}
          </button>
          <button
            type="button"
            onClick={handleDownloadCurrentPic}
            title="Download uploaded picture file"
            className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 whitespace-nowrap min-h-[44px] sm:min-h-[36px] cursor-pointer"
          >
            <Download className="h-3.5 w-3.5" />
            Download
          </button>
        </div>
        {portraitSaveNotice && (
          <p className="mt-1.5 inline-flex items-center gap-1 text-[11px] font-medium text-emerald-700">
            <Check className="h-3 w-3" />
            {portraitSaveNotice}
          </p>
        )}
      </div>
    )}

    {analyzeError && (
      <p className="mt-2.5 text-xs font-medium text-red-600">
        {analyzeError}
      </p>
    )}

      </div>

    </>
  );
}
