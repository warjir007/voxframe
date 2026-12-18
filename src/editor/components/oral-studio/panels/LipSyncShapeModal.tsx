import React, { useMemo, useRef, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  FileJson2,
  RotateCcw,
  Sparkles,
  Upload,
  X,
} from 'lucide-react';
import {
  countDirtyVisemeEdgeAnchors,
  VISEME_TUNING_IDS,
} from '../../../../core/anchorStorage';
import {
  buildExternalAiLipSyncShapePrompt,
  LIPSYNC_SHAPE_FILENAME,
  parseLipSyncShapeJson,
  type LipSyncShapeJson,
  type ParseLipSyncShapeResult,
  type PortraitCropGeometry,
} from '../../../lib/avatarProfile';

interface LipSyncShapeModalProps {
  isOpen: boolean;
  initialTab?: 'overview' | 'prompt' | 'import';
  currentShape: LipSyncShapeJson;
  portraitGeometry?: PortraitCropGeometry | null;
  onClose: () => void;
  onDownloadShapeJson: () => void;
  onApplyParsedShape: (
    res: Extract<ParseLipSyncShapeResult, { ok: true }>
  ) => void;
  onResetToDefault?: () => void;
}

export const LipSyncShapeModal: React.FC<LipSyncShapeModalProps> = ({
  isOpen,
  initialTab = 'overview',
  currentShape,
  portraitGeometry,
  onClose,
  onDownloadShapeJson,
  onApplyParsedShape,
  onResetToDefault,
}) => {
  const [tab, setTab] = useState<'overview' | 'prompt' | 'import'>(initialTab);
  const [styleNote, setStyleNote] = useState('');
  const [pasteText, setPasteText] = useState('');
  const [copiedJson, setCopiedJson] = useState(false);
  const [copiedPrompt, setCopiedPrompt] = useState(false);
  const [importError, setImportError] = useState<string | null>(null);
  const [importSuccess, setImportSuccess] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const jsonString = useMemo(
    () => JSON.stringify(currentShape, null, 2),
    [currentShape]
  );

  const aiPrompt = useMemo(
    () =>
      buildExternalAiLipSyncShapePrompt({
        currentShape,
        userStyleNote: styleNote,
      }),
    [currentShape, styleNote]
  );

  const stats = useMemo(() => {
    const vtMap = currentShape.mouthExpressiveConfig.visemeTuning ?? {};
    let edgeAnchorCount = 0;
    let extraCount = 0;
    let tunedVisemeCount = 0;
    for (const id of VISEME_TUNING_IDS) {
      const entry = vtMap[id];
      if (!entry) continue;
      const dirtyEdge = countDirtyVisemeEdgeAnchors(entry.edgeAnchors);
      edgeAnchorCount += dirtyEdge;
      extraCount += entry.edgeAnchors?.extraPoints?.length ?? 0;
      if (
        dirtyEdge > 0 ||
        Math.abs(entry.opennessScale - 1) > 0.005 ||
        Math.abs(entry.widthScale - 1) > 0.005 ||
        Math.abs(entry.roundnessOffset) > 0.005 ||
        Math.abs(entry.tongueLiftOffset) > 0.005 ||
        Math.abs(entry.tongueCurlOffset ?? 0) > 0.005 ||
        Math.abs(entry.tongueBladeOffset ?? 0) > 0.005 ||
        Math.abs(entry.tongueProtrusionOffset ?? 0) > 0.005
      ) {
        tunedVisemeCount++;
      }
    }
    return { edgeAnchorCount, extraCount, tunedVisemeCount };
  }, [currentShape]);

  if (!isOpen) return null;

  const copyText = async (text: string, which: 'json' | 'prompt') => {
    try {
      await navigator.clipboard.writeText(text);
      if (which === 'json') {
        setCopiedJson(true);
        window.setTimeout(() => setCopiedJson(false), 1800);
      } else {
        setCopiedPrompt(true);
        window.setTimeout(() => setCopiedPrompt(false), 1800);
      }
    } catch {
      // Ignore clipboard permission errors
    }
  };

  const applyRawJson = (raw: string) => {
    setImportError(null);
    setImportSuccess(null);
    const res = parseLipSyncShapeJson(raw, {
      portraitGeometry,
      fallbackMouthStyle: currentShape.mouthStyle,
    });
    if (!res.ok) {
      setImportError(res.error);
      return;
    }
    onApplyParsedShape(res);
    const warnSuffix =
      res.warnings.length > 0 ? `（${res.warnings.join(' ')}）` : '';
    setImportSuccess(
      `已生效并保存至 lipsyn_shape：${res.appliedGroups.join('、')}${warnSuffix}`
    );
  };

  const handleUploadFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const text = await file.text();
      setPasteText(text);
      applyRawJson(text);
    } catch {
      setImportError('无法读取所选 JSON 文件。');
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/65 p-3 sm:p-5 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        className="flex max-h-[90vh] w-full max-w-3xl flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-3 border-b border-slate-200 bg-slate-50 px-4 py-3">
          <div className="flex items-center gap-2 min-w-0">
            <FileJson2 className="h-4 w-4 shrink-0 text-indigo-600" />
            <div className="min-w-0">
              <h3 className="truncate text-sm font-semibold text-slate-900">
                {LIPSYNC_SHAPE_FILENAME} 口型配置中心
              </h3>
              <p className="truncate text-[11px] text-slate-500">
                全面保存音素比例、边缘锚点与自定义加点、齿舌配置及灵敏度，支持其他 AI 调节生成后直接导入生效
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-200/70 hover:text-slate-900 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Navigation Tabs */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-4 py-2 bg-white">
          <div className="inline-flex rounded-lg border border-slate-200 bg-slate-100 p-0.5 text-xs">
            <button
              type="button"
              onClick={() => setTab('overview')}
              className={`rounded-md px-3 py-1.5 font-medium cursor-pointer transition-colors ${
                tab === 'overview'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              导出与配置快照
            </button>
            <button
              type="button"
              onClick={() => setTab('prompt')}
              className={`inline-flex items-center gap-1 rounded-md px-3 py-1.5 font-medium cursor-pointer transition-colors ${
                tab === 'prompt'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Sparkles className="h-3.5 w-3.5 text-indigo-500" />
              AI 生成/调节提示词
            </button>
            <button
              type="button"
              onClick={() => setTab('import')}
              className={`inline-flex items-center gap-1 rounded-md px-3 py-1.5 font-medium cursor-pointer transition-colors ${
                tab === 'import'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Upload className="h-3.5 w-3.5 text-emerald-600" />
              导入 / 粘贴生效
            </button>
          </div>

          <div className="flex items-center gap-1.5">
            {onResetToDefault && (
              <button
                type="button"
                onClick={() => {
                  onResetToDefault();
                  setImportSuccess('已恢复当前角色默认口型参数。');
                }}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50 cursor-pointer"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                恢复默认
              </button>
            )}
            <button
              type="button"
              onClick={onDownloadShapeJson}
              className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700 cursor-pointer"
            >
              <Download className="h-3.5 w-3.5" />
              下载 {LIPSYNC_SHAPE_FILENAME}
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-4 space-y-3">
          {tab === 'overview' && (
            <>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
                <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2">
                  <div className="text-[10.5px] text-slate-500">嘴型外观</div>
                  <div className="font-semibold text-slate-900">{currentShape.mouthStyle}</div>
                </div>
                <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2">
                  <div className="text-[10.5px] text-slate-500">已调优音素</div>
                  <div className="font-semibold text-slate-900">{stats.tunedVisemeCount} / 11</div>
                </div>
                <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2">
                  <div className="text-[10.5px] text-slate-500">边缘锚点 / 加点</div>
                  <div className="font-semibold text-slate-900">
                    {stats.edgeAnchorCount}（含 {stats.extraCount} 加点）
                  </div>
                </div>
                <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2">
                  <div className="text-[10.5px] text-slate-500">主灵敏度 / 平滑</div>
                  <div className="font-semibold text-slate-900">
                    {currentShape.lipSync.sensitivity.toFixed(2)}× · {Math.round(currentShape.lipSync.smoothing * 100)}%
                  </div>
                </div>
              </div>

              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-medium text-slate-600">
                  当前已生效配置内容（已自动持久化到浏览器本地，下载后即为完整 {LIPSYNC_SHAPE_FILENAME}）
                </span>
                <button
                  type="button"
                  onClick={() => copyText(jsonString, 'json')}
                  className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  {copiedJson ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
                  {copiedJson ? '已复制 JSON' : '复制 JSON'}
                </button>
              </div>
              <pre className="max-h-72 overflow-auto rounded-lg border border-slate-200 bg-slate-950 p-3 font-mono text-[11px] text-emerald-200">
                {jsonString}
              </pre>
            </>
          )}

          {tab === 'prompt' && (
            <>
              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-slate-700">
                  可选：补充给外部 AI 的口型调节要求
                </label>
                <input
                  type="text"
                  value={styleNote}
                  onChange={(e) => setStyleNote(e.target.value)}
                  placeholder="例如：让 aa/oh 更立体饱满、在 ee/fv 上唇增加对称唇弓加点、让舌位略抬高"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none"
                />
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] text-slate-500">
                  复制下方提示词发给任意 AI，AI 返回的 JSON 可在「导入 / 粘贴生效」中直接应用
                </span>
                <button
                  type="button"
                  onClick={() => copyText(aiPrompt, 'prompt')}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700 cursor-pointer"
                >
                  {copiedPrompt ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                  {copiedPrompt ? '已复制 AI 提示词' : '复制 AI 提示词'}
                </button>
              </div>
              <pre className="max-h-72 overflow-auto rounded-lg border border-slate-200 bg-slate-950 p-3 font-mono text-[11px] whitespace-pre-wrap text-slate-200">
                {aiPrompt}
              </pre>
            </>
          )}

          {tab === 'import' && (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-dashed border-slate-300 bg-slate-50 px-3 py-2.5">
                <span className="text-xs text-slate-600">
                  选择本地 <code className="font-mono text-indigo-700">{LIPSYNC_SHAPE_FILENAME}</code>（也兼容部分 AI 片段或 <code className="font-mono">avatar.json</code>）
                </span>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".json,application/json"
                  onChange={handleUploadFile}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-800 hover:bg-slate-100 cursor-pointer"
                >
                  <Upload className="h-3.5 w-3.5 text-indigo-600" />
                  上传 JSON 文件
                </button>
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-slate-700">
                  或者直接粘贴 AI 生成/修改后的 JSON（支持 ```json``` 代码块）
                </label>
                <textarea
                  value={pasteText}
                  onChange={(e) => setPasteText(e.target.value)}
                  rows={9}
                  placeholder={`{\n  "$schema": "voxframe.lipsyn_shape.v1",\n  "mouthExpressiveConfig": { ... }\n}`}
                  className="w-full rounded-lg border border-slate-300 bg-slate-950 p-3 font-mono text-[11px] text-emerald-200 placeholder:text-slate-500 focus:border-indigo-500 focus:outline-none"
                />
              </div>

              {importError && (
                <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
                  {importError}
                </div>
              )}
              {importSuccess && (
                <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-800">
                  {importSuccess}
                </div>
              )}

              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  disabled={!pasteText.trim()}
                  onClick={() => applyRawJson(pasteText)}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-45 cursor-pointer"
                >
                  <Check className="h-3.5 w-3.5" />
                  解析并立即生效
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
