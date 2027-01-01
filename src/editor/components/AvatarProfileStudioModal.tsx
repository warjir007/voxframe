import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Check,
  Copy,
  FileDown,
  FileUp,
  Sparkles,
  Wand2,
  X,
} from 'lucide-react';
import {
  buildExternalAiAvatarPrompt,
  detectProfilePromptContexts,
} from '../lib/profile/prompt';
import {
  parseAvatarProfileJson,
  type AvatarCoordSpace,
  type AvatarProfileJson,
  type ParseAvatarProfileResult,
  type PortraitCropGeometry,
} from '../lib/avatarProfile';

interface AvatarProfileStudioModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialTab?: 'overview' | 'prompt' | 'import';
  currentProfile: AvatarProfileJson;
  promptBaselineProfile: AvatarProfileJson;
  portraitGeometry?: PortraitCropGeometry | null;
  onDownloadCroppedSquareImage?: () => void;
  onExportAvatarJson: () => void;
  onApplyParsedProfile: (
    result: Extract<ParseAvatarProfileResult, { ok: true }>,
    options: { saveToLocalList: boolean; customName?: string }
  ) => void;
  modalBorderTransparency?: number;
}

const STYLE_QUICK_CHIPS: Array<{ label: string; text: string }> = [
  {
    label: '日系猫娘 + 小虎牙',
    text: '日系二次元猫娘风格：大眼高光、微尖小虎牙（L3/R3 fang）、粉嫩猫系粗糙舌（cat-rough）、活力萌音（anime timbre）。',
  },
  {
    label: '暗夜吸血鬼',
    text: '暗夜吸血鬼人设：锐利双尖牙（fang）、暗色牙龈（dark-anime）、深邃阴影口腔（shadowed）、神秘分叉或平滑舌、低沉磁性嗓音。',
  },
  {
    label: '3/4 与侧面对口型',
    text: '人物为斜角(3/4)或正侧面(±90°)视角，请准确估计面部偏航并开启 mouthPerspective（enabled: true），设置合理的 yawDeg(-90..+90)/pitchDeg 与 jawFollowChin/teethTongueSync。',
  },
  {
    label: '萌系矮人 / Q版',
    text: 'Q版萌系矮人（chibi）：小巧身体比例（avatarScale: 0.65）、开启轻微身体律动（bodyMotionEnabled: true）、圆润可爱口腔与大眼。',
  },
];

export const AvatarProfileStudioModal: React.FC<AvatarProfileStudioModalProps> = ({
  isOpen,
  onClose,
  initialTab = 'overview',
  currentProfile,
  promptBaselineProfile,
  portraitGeometry,
  onDownloadCroppedSquareImage,
  onExportAvatarJson,
  onApplyParsedProfile,
  modalBorderTransparency,
}) => {
  const [activeTab, setActiveTab] = useState<'overview' | 'prompt' | 'import'>(initialTab);
  useEffect(() => {
    if (isOpen) {
      setActiveTab(initialTab);
      setImportFeedback(null);
    }
  }, [isOpen, initialTab]);
  const [promptMode, setPromptMode] = useState<'vision-new' | 'refine-current'>('vision-new');
  const [userStyleNote, setUserStyleNote] = useState('');
  const [copiedPrompt, setCopiedPrompt] = useState(false);
  const [copiedJson, setCopiedJson] = useState(false);

  const [importText, setImportText] = useState('');
  const [coordSpaceOverride, setCoordSpaceOverride] = useState<'auto' | AvatarCoordSpace>('auto');
  const [customProfileName, setCustomProfileName] = useState('');
  const [saveToLocalList, setSaveToLocalList] = useState(true);
  const [importFeedback, setImportFeedback] = useState<{
    type: 'success' | 'error';
    message: string;
    details?: string[];
  } | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const isRectPortrait = Boolean(
    portraitGeometry &&
      portraitGeometry.naturalWidth > 0 &&
      portraitGeometry.naturalHeight > 0 &&
      Math.abs(portraitGeometry.naturalWidth - portraitGeometry.naturalHeight) > 1
  );

  const serializedCurrentJson = useMemo(
    () => JSON.stringify(currentProfile, null, 2),
    [currentProfile]
  );

  const promptCtx = useMemo(
    () => detectProfilePromptContexts(promptBaselineProfile),
    [promptBaselineProfile]
  );
  const [sideReminderOverride, setSideReminderOverride] = useState<'auto' | 'on' | 'off'>('auto');
  const [animalReminderOverride, setAnimalReminderOverride] = useState<'auto' | 'on' | 'off'>('auto');

  useEffect(() => {
    if (isOpen) {
      setSideReminderOverride('auto');
      setAnimalReminderOverride('auto');
    }
  }, [isOpen]);

  const effectiveForceSide =
    sideReminderOverride === 'on' ? true : sideReminderOverride === 'off' ? false : undefined;
  const effectiveForceAnimal =
    animalReminderOverride === 'on' ? true : animalReminderOverride === 'off' ? false : undefined;

  const isSideReminderActive =
    sideReminderOverride === 'on' || (sideReminderOverride === 'auto' && promptCtx.isSideOrOblique);
  const isAnimalReminderActive =
    animalReminderOverride === 'on' || (animalReminderOverride === 'auto' && promptCtx.isAnimal);

  const generatedPrompt = useMemo(
    () =>
      buildExternalAiAvatarPrompt({
        mode: promptMode,
        currentProfile: promptBaselineProfile,
        userStyleNote,
        portraitGeometry,
        forceSideReminder: effectiveForceSide,
        forceAnimalReminder: effectiveForceAnimal,
      }),
    [
      promptMode,
      promptBaselineProfile,
      userStyleNote,
      portraitGeometry,
      effectiveForceSide,
      effectiveForceAnimal,
    ]
  );

  if (!isOpen) return null;

  const handleCopyPrompt = async () => {
    try {
      await navigator.clipboard.writeText(generatedPrompt);
      setCopiedPrompt(true);
      window.setTimeout(() => setCopiedPrompt(false), 2000);
    } catch {
      // Fallback ignored
    }
  };

  const handleCopyJson = async () => {
    try {
      await navigator.clipboard.writeText(serializedCurrentJson);
      setCopiedJson(true);
      window.setTimeout(() => setCopiedJson(false), 2000);
    } catch {
      // Fallback ignored
    }
  };

  const handleApplyText = (rawText: string, overrideMode = coordSpaceOverride) => {
    const parsed = parseAvatarProfileJson(rawText, {
      portraitGeometry,
      coordSpaceOverride: overrideMode,
    });
    if (!parsed.ok) {
      setImportFeedback({
        type: 'error',
        message: parsed.error,
      });
      return;
    }
    onApplyParsedProfile(parsed, {
      saveToLocalList,
      customName: customProfileName.trim() || undefined,
    });
    setImportFeedback({
      type: 'success',
      message: `已成功应用到当前图片（更新 ${parsed.appliedGroups.length} 组参数：${parsed.appliedGroups.join('、')}）`,
      details: parsed.warnings.length > 0 ? parsed.warnings : undefined,
    });
  };

  const handleFileUpload = async (file: File) => {
    try {
      const text = await file.text();
      setImportText(text);
      if (!customProfileName.trim()) {
        setCustomProfileName(file.name.replace(/\.json$/i, ''));
      }
      handleApplyText(text);
    } catch {
      setImportFeedback({
        type: 'error',
        message: '无法读取所选 JSON 文件，请检查文件编码。',
      });
    }
  };

  const dental = currentProfile.oral.dentalConfig;
  const persp = currentProfile.oral.mouthPerspective;
  const leftEyeCfg = currentProfile.eyesAndBrows.leftEyeConfig;
  const browCfg = currentProfile.eyesAndBrows.eyebrowConfig;
  const glassesCfg = currentProfile.eyesAndBrows.glassesConfig;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-0 sm:p-5 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label="Avatar Profile (avatar.json) Studio"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className="flex h-[100dvh] sm:h-auto sm:max-h-[90vh] w-full max-w-4xl flex-col overflow-hidden rounded-none sm:rounded-2xl bg-white shadow-2xl"
        style={{
          border: (modalBorderTransparency ?? 0.15) >= 0.95
            ? 'none'
            : `1px solid rgba(255, 255, 255, ${Math.max(0.02, 0.28 * (1 - (modalBorderTransparency ?? 0.15)))})`,
        }}
      >
        {/* Header */}
        <div className="flex shrink-0 items-center justify-between gap-3 border-b border-slate-200 bg-slate-50/80 px-4 py-3 sm:px-5 sm:py-3.5">
          <div className="min-w-0">
            <div className="flex items-center gap-2 min-w-0">
              <h2 className="truncate text-sm sm:text-base font-semibold text-slate-900">
                角色全参数档案 · avatar.json
              </h2>
              <span className="shrink-0 font-mono text-[10px] text-slate-400">
                v2
              </span>
            </div>
            <p className="hidden sm:block mt-0.5 text-xs text-slate-500">
              统一整理所有锚点、口腔/牙齿/舌头、眼眉眼镜、情绪眼神、声线与身体动作参数，支持导出 avatar.json 与其它 AI 一键生成导入
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-slate-400 transition-colors hover:bg-slate-200/70 hover:text-slate-700 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Navigation Tabs */}
        <div className="flex shrink-0 flex-nowrap sm:flex-wrap items-center gap-1.5 overflow-x-auto no-scrollbar border-b border-slate-200 bg-white px-4 py-2 sm:px-5 sm:py-2.5">
          <button
            type="button"
            onClick={() => setActiveTab('overview')}
            className={`inline-flex min-h-[34px] shrink-0 items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
              activeTab === 'overview'
                ? 'bg-slate-900 text-white'
                : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
            }`}
          >
            <FileDown className="h-3.5 w-3.5" />
            <span>1. 参数总览与导出</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('prompt')}
            className={`inline-flex min-h-[34px] shrink-0 items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
              activeTab === 'prompt'
                ? 'bg-indigo-600 text-white'
                : 'bg-indigo-50 text-indigo-700 hover:bg-indigo-100'
            }`}
          >
            <Sparkles className="h-3.5 w-3.5" />
            <span>2. AI 生成 Prompt</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('import')}
            className={`inline-flex min-h-[34px] shrink-0 items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
              activeTab === 'import'
                ? 'bg-emerald-600 text-white'
                : 'bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
            }`}
          >
            <FileUp className="h-3.5 w-3.5" />
            <span>3. 导入 / 粘贴应用</span>
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5">
          {activeTab === 'overview' && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 px-4 py-3">
                <div className="text-xs text-slate-600">
                  当前档案：<span className="font-semibold text-slate-900">{currentProfile.name}</span>
                  {' · '}共整理 <span className="font-semibold text-slate-900">8 大模块</span> 全量参数
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handleCopyJson}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 cursor-pointer"
                  >
                    {copiedJson ? (
                      <>
                        <Check className="h-3.5 w-3.5 text-emerald-600" />
                        <span>已复制 JSON</span>
                      </>
                    ) : (
                      <>
                        <Copy className="h-3.5 w-3.5" />
                        <span>复制完整 JSON</span>
                      </>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={onExportAvatarJson}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-slate-800 cursor-pointer"
                  >
                    <FileDown className="h-3.5 w-3.5" />
                    <span>下载 avatar.json</span>
                  </button>
                </div>
              </div>

              {/* 8 organized parameter groups */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="rounded-xl border border-slate-200 p-3">
                  <h3 className="text-xs font-semibold text-slate-900">① 角色身份 (identity)</h3>
                  <p className="mt-1 text-[11px] text-slate-600 leading-relaxed">
                    类别：{currentProfile.identity.subjectType} · 标签：{currentProfile.identity.speciesOrLabel} · 嘴型：{currentProfile.identity.mouthStyle}
                  </p>
                </div>
                <div className="rounded-xl border border-slate-200 p-3">
                  <h3 className="text-xs font-semibold text-slate-900">② 面部锚点 (landmarks)</h3>
                  <p className="mt-1 text-[11px] text-slate-600 leading-relaxed">
                    包含眼眶/虹膜/眼睑、眉毛、嘴角/唇缘/内唇/下巴共 {Object.keys(currentProfile.landmarks).length} 个高精度 0..1000 锚点坐标
                  </p>
                </div>
                <div className="rounded-xl border border-slate-200 p-3">
                  <h3 className="text-xs font-semibold text-slate-900">③ 口型响应力学 (lipSync)</h3>
                  <p className="mt-1 text-[11px] text-slate-600 leading-relaxed tabular-nums">
                    总体 {currentProfile.lipSync.sensitivity}x · 纵向 {currentProfile.lipSync.verticalSensitivity ?? 1}x · 横向 {currentProfile.lipSync.horizontalSensitivity ?? 1}x · 速度 {currentProfile.lipSync.mouthResponse}x · 阻尼 {Math.round(currentProfile.lipSync.mouthDamping * 100)}% · 平滑 {Math.round(currentProfile.lipSync.smoothing * 100)}% · 音画提前 {currentProfile.lipSync.visualLeadFrames}f
                  </p>
                </div>
                <div className="rounded-xl border border-slate-200 p-3">
                  <h3 className="text-xs font-semibold text-slate-900">④ 口腔 · 牙肉 · 舌头 · 侧脸 (oral)</h3>
                  <p className="mt-1 text-[11px] text-slate-600 leading-relaxed">
                    牙肉 {dental.gumStyle || 'natural'} ({dental.gumColor || 'auto'}) · 内腔 {dental.cavityStyle || 'natural-depth'} · 舌头 {dental.tongueStyle || 'anatomical'} · 侧脸透视 {persp.enabled ? `开启 (${persp.yawDeg}°)` : '关闭'}
                  </p>
                </div>
                <div className="rounded-xl border border-slate-200 p-3">
                  <h3 className="text-xs font-semibold text-slate-900">⑤ 眼睛 · 睫毛 · 眉毛 · 眼镜 (eyesAndBrows)</h3>
                  <p className="mt-1 text-[11px] text-slate-600 leading-relaxed">
                    眼型 {leftEyeCfg?.eyeStyle || 'standard'} / {leftEyeCfg?.maskPreset || 'circle'} · 眉毛 {browCfg.style} ({browCfg.overlayMode}) · 眼镜保护 {glassesCfg.enabled ? glassesCfg.preset : '关闭'}
                  </p>
                </div>
                <div className="rounded-xl border border-slate-200 p-3">
                  <h3 className="text-xs font-semibold text-slate-900">⑥ 情绪 · 眼神映射 · 特效 (expression)</h3>
                  <p className="mt-1 text-[11px] text-slate-600 leading-relaxed">
                    自动情绪 {currentProfile.expression.autoExpression ? '开' : '关'} · 默认 {currentProfile.expression.defaultExpression} · 强度 {Math.round(currentProfile.expression.emotionIntensity * 100)}% · 特效 {currentProfile.expression.vfxMode}
                  </p>
                </div>
                <div className="rounded-xl border border-slate-200 p-3">
                  <h3 className="text-xs font-semibold text-slate-900">⑦ 语音 · 语言 · 声线音色 (voice)</h3>
                  <p className="mt-1 text-[11px] text-slate-600 leading-relaxed">
                    语言 {currentProfile.voice.defaultLanguage} · 音色 {currentProfile.voice.ttsVoice} · 变声预设 {currentProfile.voice.voiceTimbre.preset} ({currentProfile.voice.voiceTimbre.pitchSemitones >= 0 ? '+' : ''}{currentProfile.voice.voiceTimbre.pitchSemitones} st)
                  </p>
                </div>
                <div className="rounded-xl border border-slate-200 p-3">
                  <h3 className="text-xs font-semibold text-slate-900">⑧ 舞台 · 缩放 · 心跳与躯干 (stageAndBody)</h3>
                  <p className="mt-1 text-[11px] text-slate-600 leading-relaxed tabular-nums">
                    缩放 {Math.round(currentProfile.stageAndBody.avatarScale * 100)}% · 心跳 {currentProfile.stageAndBody.heartbeatEnabled ? `${currentProfile.stageAndBody.heartbeatBpm} BPM` : '关'} · 肢体动作 {currentProfile.stageAndBody.bodyMotionEnabled ? currentProfile.stageAndBody.bodyMotionMode : '关'} · 字幕 {currentProfile.stageAndBody.subtitleStyle}
                  </p>
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <span className="text-xs font-medium text-slate-700">avatar.json 预览</span>
                  <span className="text-[11px] text-slate-400">
                    导入时完全兼容旧版 voxframe-anchors JSON
                  </span>
                </div>
                <pre className="max-h-64 overflow-auto rounded-xl border border-slate-200 bg-slate-950 p-3.5 text-[11px] leading-relaxed text-emerald-300 font-mono">
                  {serializedCurrentJson}
                </pre>
              </div>
            </div>
          )}

          {activeTab === 'prompt' && (
            <div className="space-y-4">
              <div className="rounded-xl border border-indigo-200 bg-indigo-50/70 p-3.5 text-xs text-indigo-950">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="font-semibold">如何用其它 AI（ChatGPT / Claude / Gemini）生成 avatar.json：</p>
                    <ol className="mt-1.5 list-decimal list-inside space-y-1 text-[11px] text-indigo-900">
                      <li>推荐先下载下方「1:1 裁剪方图」连同 Prompt 发给识图 AI，可彻底避免长方形原图上下裁剪造成的眼口垂直偏差；</li>
                      <li>若直接发送非正方形原图，Prompt 已提示 AI 标注 <code className="rounded bg-indigo-100 px-1">coordSpace: &quot;full-image&quot;</code>，导入时会自动换算。</li>
                    </ol>
                  </div>
                  {onDownloadCroppedSquareImage && (
                    <button
                      type="button"
                      onClick={onDownloadCroppedSquareImage}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-indigo-300 bg-white px-3 py-1.5 text-xs font-medium text-indigo-700 hover:bg-indigo-100 cursor-pointer shrink-0"
                    >
                      <FileDown className="h-3.5 w-3.5" />
                      <span>下载 1:1 裁剪图（发给 AI）</span>
                    </button>
                  )}
                </div>
                {isRectPortrait && portraitGeometry && (
                  <p className="mt-2 rounded-lg bg-amber-50 px-2.5 py-1.5 text-[11px] text-amber-900 ring-1 ring-amber-200">
                    检测到当前底图为非正方形（{portraitGeometry.naturalWidth}×{portraitGeometry.naturalHeight}），应用画面会裁剪为 1:1（y 起点 {Math.round(portraitGeometry.crop.sy)}px），建议发给 AI 使用「1:1 裁剪图」或在导入时开启原图比例换算。
                  </p>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setPromptMode('vision-new')}
                  className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                    promptMode === 'vision-new'
                      ? 'bg-indigo-600 text-white'
                      : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  看图从零生成 avatar.json（附完整模板）
                </button>
                <button
                  type="button"
                  onClick={() => setPromptMode('refine-current')}
                  className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                    promptMode === 'refine-current'
                      ? 'bg-indigo-600 text-white'
                      : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  基于当前配置微调 / 改风格（附当前 JSON）
                </button>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  补充风格 / 设定要求（可选，会写入 Prompt）
                </label>
                <input
                  type="text"
                  value={userStyleNote}
                  onChange={(e) => setUserStyleNote(e.target.value)}
                  placeholder="例如：这是个偏 3/4 侧脸的二次元吸血鬼少女，请配尖牙和暗红色口腔，音色偏娇俏..."
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs text-slate-900 focus:border-indigo-500 focus:outline-none"
                />
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {STYLE_QUICK_CHIPS.map((chip) => (
                    <button
                      key={chip.label}
                      type="button"
                      onClick={() => setUserStyleNote(chip.text)}
                      className="rounded-md border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] text-slate-700 hover:border-indigo-300 hover:bg-indigo-50 hover:text-indigo-700 cursor-pointer"
                    >
                      + {chip.label}
                    </button>
                  ))}
                </div>
                <div className="mt-2.5 flex flex-wrap items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50/80 px-2.5 py-2 text-[11px]">
                  <span className="font-medium text-slate-700 mr-0.5">专项提示词规则:</span>
                  <button
                    type="button"
                    onClick={() =>
                      setSideReminderOverride((prev) =>
                        prev === 'auto'
                          ? promptCtx.isSideOrOblique
                            ? 'off'
                            : 'on'
                          : 'auto'
                      )
                    }
                    className={`rounded-md border px-2 py-0.5 font-medium transition-colors cursor-pointer ${
                      isSideReminderActive
                        ? 'border-cyan-500 bg-cyan-50 text-cyan-800'
                        : 'border-slate-200 bg-white text-slate-500 hover:bg-slate-100'
                    }`}
                    title="根据侧颜透视参数或锚点偏角自动带入 3/4 与正侧面提醒，点击可手动切换"
                  >
                    {isSideReminderActive ? '✓ ' : '+ '}侧面/斜侧面专项提醒
                    {sideReminderOverride === 'auto' && promptCtx.isSideOrOblique
                      ? ` (参数自动触发 ${promptCtx.effectiveYawDeg > 0 ? `+${promptCtx.effectiveYawDeg}` : promptCtx.effectiveYawDeg}°)`
                      : sideReminderOverride === 'on'
                        ? ' (已手动开启)'
                        : ''}
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setAnimalReminderOverride((prev) =>
                        prev === 'auto'
                          ? promptCtx.isAnimal
                            ? 'off'
                            : 'on'
                          : 'auto'
                      )
                    }
                    className={`rounded-md border px-2 py-0.5 font-medium transition-colors cursor-pointer ${
                      isAnimalReminderActive
                        ? 'border-amber-500 bg-amber-50 text-amber-800'
                        : 'border-slate-200 bg-white text-slate-500 hover:bg-slate-100'
                    }`}
                    title="根据主体类型或动物嘴型(cat/muzzle/bunny/beak)自动带入动物解剖与齿舌提示词，点击可手动切换"
                  >
                    {isAnimalReminderActive ? '✓ ' : '+ '}动物角色专项提醒
                    {animalReminderOverride === 'auto' && promptCtx.isAnimal
                      ? ` (参数自动触发 · ${promptBaselineProfile.identity.mouthStyle})`
                      : animalReminderOverride === 'on'
                        ? ' (已手动开启)'
                        : ''}
                  </button>
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <span className="text-xs font-medium text-slate-700">
                    给其它 AI 使用的完整 Prompt（约 {generatedPrompt.length} 字符）
                  </span>
                  <button
                    type="button"
                    onClick={handleCopyPrompt}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-indigo-500 cursor-pointer"
                  >
                    {copiedPrompt ? (
                      <>
                        <Check className="h-3.5 w-3.5" />
                        <span>已复制 Prompt</span>
                      </>
                    ) : (
                      <>
                        <Copy className="h-3.5 w-3.5" />
                        <span>一键复制 Prompt</span>
                      </>
                    )}
                  </button>
                </div>
                <textarea
                  readOnly
                  value={generatedPrompt}
                  rows={14}
                  className="w-full rounded-xl border border-slate-200 bg-slate-950 p-3.5 text-[11px] leading-relaxed text-slate-100 font-mono focus:outline-none"
                />
              </div>
            </div>
          )}

          {activeTab === 'import' && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs text-slate-600">
                  支持直接粘贴其它 AI 返回的 JSON（自动识别 <code className="rounded bg-slate-100 px-1 py-0.5 text-[11px]">```json</code> 代码块与 0..1 归一化坐标），或上传本地 <code className="rounded bg-slate-100 px-1 py-0.5 text-[11px]">avatar.json</code> 文件并立即应用到当前图片。
                </p>
                <div>
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                  >
                    <FileUp className="h-3.5 w-3.5" />
                    <span>选择 avatar.json 文件</span>
                  </button>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="application/json,.json"
                    className="sr-only"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) handleFileUpload(f);
                      e.target.value = '';
                    }}
                  />
                </div>
              </div>

              <textarea
                value={importText}
                onChange={(e) => {
                  setImportText(e.target.value);
                  if (importFeedback) setImportFeedback(null);
                }}
                rows={11}
                placeholder={'在此粘贴其它 AI 生成的 avatar.json 内容（可直接包含 ```json ... ``` 代码块）...'}
                className="w-full rounded-xl border border-slate-300 bg-slate-50 p-3.5 text-xs leading-relaxed text-slate-900 font-mono focus:border-emerald-600 focus:bg-white focus:outline-none"
              />

              {isRectPortrait && portraitGeometry && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-200 bg-amber-50/70 px-3 py-2 text-xs text-amber-950">
                  <span className="text-[11px] font-medium">
                    非正方形底图坐标对齐（原图 {portraitGeometry.naturalWidth}×{portraitGeometry.naturalHeight}）：
                  </span>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {(
                      [
                        { id: 'auto', label: '自动识别' },
                        { id: 'full-image', label: '按原图整幅比例换算（修复眼口垂直偏移）' },
                        { id: 'square-crop', label: '已是 1:1 裁剪坐标' },
                      ] as const
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => {
                          setCoordSpaceOverride(opt.id);
                          if (importText.trim()) {
                            handleApplyText(importText, opt.id);
                          }
                        }}
                        className={`rounded-md px-2 py-1 text-[11px] font-medium transition-colors cursor-pointer ${
                          coordSpaceOverride === opt.id
                            ? 'bg-amber-600 text-white'
                            : 'bg-white text-amber-900 ring-1 ring-amber-200 hover:bg-amber-100'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-3">
                  <label className="inline-flex items-center gap-1.5 text-xs text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={saveToLocalList}
                      onChange={(e) => setSaveToLocalList(e.target.checked)}
                      className="h-3.5 w-3.5 rounded border-slate-300 text-emerald-600"
                    />
                    <span>应用后同时保存到本地档案列表</span>
                  </label>
                  {saveToLocalList && (
                    <input
                      type="text"
                      value={customProfileName}
                      onChange={(e) => setCustomProfileName(e.target.value)}
                      placeholder="档案名称（留空则使用 JSON 内 name）"
                      className="rounded-lg border border-slate-200 px-2.5 py-1 text-xs text-slate-900 focus:border-emerald-600 focus:outline-none"
                    />
                  )}
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setImportText(serializedCurrentJson)}
                    className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50 cursor-pointer"
                  >
                    填入当前配置便于修改
                  </button>
                  <button
                    type="button"
                    onClick={() => handleApplyText(importText)}
                    disabled={!importText.trim()}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-1.5 text-xs font-medium text-white hover:bg-emerald-500 disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer"
                  >
                    <Wand2 className="h-3.5 w-3.5" />
                    <span>立即应用到当前图片</span>
                  </button>
                </div>
              </div>

              {importFeedback && (
                <div
                  className={`rounded-xl border p-3 text-xs ${
                    importFeedback.type === 'success'
                      ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
                      : 'border-red-200 bg-red-50 text-red-900'
                  }`}
                >
                  <div className="flex items-start gap-2">
                    {importFeedback.type === 'success' ? (
                      <Check className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                    ) : (
                      <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
                    )}
                    <div>
                      <p className="font-medium">{importFeedback.message}</p>
                      {importFeedback.details && importFeedback.details.length > 0 && (
                        <ul className="mt-1 list-disc list-inside text-[11px] opacity-85">
                          {importFeedback.details.map((d, idx) => (
                            <li key={idx}>{d}</li>
                          ))}
                        </ul>
                      )}
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
