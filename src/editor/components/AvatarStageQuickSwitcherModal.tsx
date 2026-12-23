import React, { useRef, useState } from 'react';
import {
  Check,
  Image as ImageIcon,
  Layers,
  Plus,
  Save,
  Sparkles,
  Trash2,
  Upload,
  User,
  X,
} from 'lucide-react';
import type {
  AvatarPreset,
  BackdropMode,
  FaceLandmarks,
  SavedAnchorConfig,
  SavedPortrait,
} from '../../core/types';

export interface AvatarStageQuickSwitcherModalProps {
  isOpen: boolean;
  onClose: () => void;
  // Character Profiles
  presets: AvatarPreset[];
  selectedPresetId: string;
  savedAnchors: SavedAnchorConfig[];
  activeAnchorConfigId: string | null;
  savedPortraits: SavedPortrait[];
  activeSavedPortraitId: string | null;
  currentPortraitSrc: string;
  currentSpeciesOrLabel: string;
  onSelectPreset: (presetId: string) => void;
  onSelectSavedAnchor: (config: SavedAnchorConfig) => void;
  onSelectSavedPortrait: (portrait: SavedPortrait) => void;
  onSaveCurrentProfile: (name: string) => Promise<void> | void;
  onUploadPortraitFile: (file: File) => void;
  onReplacePortraitFile?: (file: File) => void;
  // Backdrop
  backdropMode: BackdropMode;
  onSelectBackdropMode: (mode: BackdropMode) => void;
  isolateSubjectCutout: boolean;
  onToggleIsolateSubjectCutout: (enabled: boolean) => void;
  customStageBgUrl: string | null;
  onSetCustomStageBgUrl: (url: string | null) => void;
  modalBorderTransparency?: number;
}

// Preset scenic wallpapers for one-click background staging
const PRESET_WALLPAPERS = [
  {
    id: 'studio-neon',
    name: '赛博演播室',
    url: 'data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" width="800" height="800"><defs><radialGradient id="g" cx="50%" cy="30%" r="70%"><stop offset="0%" stop-color="%231e1b4b"/><stop offset="50%" stop-color="%230f172a"/><stop offset="100%" stop-color="%23020617"/></radialGradient><linearGradient id="grid" x1="0%" y1="0%" x2="0%" y2="100%"><stop offset="0%" stop-color="%2306b6d4" stop-opacity="0.15"/><stop offset="100%" stop-color="%23ec4899" stop-opacity="0.05"/></linearGradient></defs><rect width="800" height="800" fill="url(%23g)"/><g stroke="url(%23grid)" stroke-width="1.5" opacity="0.4"><line x1="0" y1="560" x2="800" y2="560"/><line x1="0" y1="620" x2="800" y2="620"/><line x1="0" y1="700" x2="800" y2="700"/><line x1="400" y1="500" x2="100" y2="800"/><line x1="400" y1="500" x2="280" y2="800"/><line x1="400" y1="500" x2="400" y2="800"/><line x1="400" y1="500" x2="520" y2="800"/><line x1="400" y1="500" x2="700" y2="800"/></g><circle cx="400" cy="280" r="140" fill="%236366f1" opacity="0.18" filter="blur(40px)"/><circle cx="620" cy="180" r="90" fill="%23ec4899" opacity="0.15" filter="blur(35px)"/></svg>',
  },
  {
    id: 'cozy-office',
    name: '现代办公空间',
    url: 'data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" width="800" height="800"><defs><linearGradient id="bg" x1="0%" y1="0%" x2="100%" y2="100%"><stop offset="0%" stop-color="%231e293b"/><stop offset="45%" stop-color="%230f172a"/><stop offset="100%" stop-color="%23090d16"/></linearGradient><linearGradient id="warm" x1="0%" y1="0%" x2="0%" y2="100%"><stop offset="0%" stop-color="%23f59e0b" stop-opacity="0.16"/><stop offset="100%" stop-color="transparent"/></linearGradient></defs><rect width="800" height="800" fill="url(%23bg)"/><rect x="60" y="60" width="680" height="420" rx="16" fill="url(%23warm)" opacity="0.5"/><circle cx="650" cy="180" r="110" fill="%23fbbf24" opacity="0.14" filter="blur(30px)"/><rect x="120" y="520" width="560" height="20" rx="4" fill="%23334155" opacity="0.4"/></svg>',
  },
  {
    id: 'warm-library',
    name: '典雅书房',
    url: 'data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" width="800" height="800"><defs><radialGradient id="lib" cx="40%" cy="35%" r="65%"><stop offset="0%" stop-color="%23451a03"/><stop offset="60%" stop-color="%231c1917"/><stop offset="100%" stop-color="%230c0a09"/></radialGradient></defs><rect width="800" height="800" fill="url(%23lib)"/><circle cx="360" cy="260" r="160" fill="%23f59e0b" opacity="0.12" filter="blur(45px)"/><line x1="80" y1="520" x2="720" y2="520" stroke="%2378350f" stroke-width="2" opacity="0.3"/></svg>',
  },
  {
    id: 'clean-bokeh',
    name: '微光散景',
    url: 'data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" width="800" height="800"><defs><linearGradient id="bk" x1="0%" y1="0%" x2="100%" y2="100%"><stop offset="0%" stop-color="%230f172a"/><stop offset="100%" stop-color="%23020617"/></linearGradient></defs><rect width="800" height="800" fill="url(%23bk)"/><circle cx="220" cy="200" r="70" fill="%2338bdf8" opacity="0.22" filter="blur(25px)"/><circle cx="580" cy="240" r="90" fill="%23818cf8" opacity="0.2" filter="blur(30px)"/><circle cx="340" cy="460" r="110" fill="%23c084fc" opacity="0.16" filter="blur(40px)"/><circle cx="620" cy="520" r="60" fill="%2334d399" opacity="0.18" filter="blur(20px)"/></svg>',
  },
];

export const AvatarStageQuickSwitcherModal: React.FC<AvatarStageQuickSwitcherModalProps> = ({
  isOpen,
  onClose,
  presets,
  selectedPresetId,
  savedAnchors,
  activeAnchorConfigId,
  savedPortraits,
  activeSavedPortraitId,
  currentPortraitSrc,
  currentSpeciesOrLabel,
  onSelectPreset,
  onSelectSavedAnchor,
  onSelectSavedPortrait,
  onSaveCurrentProfile,
  onUploadPortraitFile,
  onReplacePortraitFile,
  backdropMode,
  onSelectBackdropMode,
  isolateSubjectCutout,
  onToggleIsolateSubjectCutout,
  customStageBgUrl,
  onSetCustomStageBgUrl,
  modalBorderTransparency = 0.15,
}) => {
  const [activeTab, setActiveTab] = useState<'profiles' | 'backdrop'>('profiles');
  const [newProfileName, setNewProfileName] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [saveSuccessNotice, setSaveSuccessNotice] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const replaceFileInputRef = useRef<HTMLInputElement | null>(null);
  const bgFileInputRef = useRef<HTMLInputElement | null>(null);

  if (!isOpen) return null;

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const name = newProfileName.trim() || `${currentSpeciesOrLabel} 人设`;
    setIsSaving(true);
    try {
      await onSaveCurrentProfile(name);
      setNewProfileName('');
      setSaveSuccessNotice(`已成功保存人设档案: 「${name}」`);
      window.setTimeout(() => setSaveSuccessNotice(null), 3000);
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-3 sm:p-5 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label="人设与舞台背景配置"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className="flex max-h-[92vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl bg-slate-900/95 text-white shadow-2xl backdrop-blur-xl"
        style={{
          border:
            modalBorderTransparency >= 0.95
              ? 'none'
              : `1px solid rgba(255, 255, 255, ${Math.max(
                  0.04,
                  0.3 * (1 - modalBorderTransparency)
                )})`,
        }}
      >
        {/* Header */}
        <div className="flex shrink-0 items-center justify-between border-b border-white/10 px-4 py-3 sm:px-6 sm:py-3.5">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-500/20 text-emerald-400">
              <Sparkles className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-sm sm:text-base font-semibold text-white">
                人设档案与舞台背景
              </h2>
              <p className="text-[11px] text-slate-400">
                实时切换完整角色档案或设定舞台背景，支持全透明抠图
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="关闭"
            className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 transition-colors hover:bg-white/10 hover:text-white cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Tab Switcher */}
        <div className="flex border-b border-white/10 px-4 sm:px-6 pt-2 bg-slate-950/40">
          <button
            type="button"
            onClick={() => setActiveTab('profiles')}
            className={`flex items-center gap-2 border-b-2 px-3 py-2 text-xs font-semibold transition-colors cursor-pointer ${
              activeTab === 'profiles'
                ? 'border-emerald-400 text-white'
                : 'border-transparent text-slate-400 hover:text-slate-200'
            }`}
          >
            <User className="h-3.5 w-3.5 text-emerald-400" />
            <span>切换人物档案 (Profile)</span>
            <span className="rounded-full bg-white/10 px-1.5 py-0.2 text-[10px] text-slate-300">
              {presets.length + savedAnchors.length + savedPortraits.length}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('backdrop')}
            className={`flex items-center gap-2 border-b-2 px-3 py-2 text-xs font-semibold transition-colors cursor-pointer ${
              activeTab === 'backdrop'
                ? 'border-emerald-400 text-white'
                : 'border-transparent text-slate-400 hover:text-slate-200'
            }`}
          >
            <Layers className="h-3.5 w-3.5 text-sky-400" />
            <span>切换舞台背景 (Backdrop)</span>
            {backdropMode === 'transparent' && (
              <span className="rounded-full bg-emerald-500/20 px-1.5 py-0.2 text-[10px] font-medium text-emerald-300">
                全透明
              </span>
            )}
          </button>
        </div>

        {/* Tab Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-5">
          {activeTab === 'profiles' && (
            <div className="space-y-5">
              {/* Top Quick Actions */}
              <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-xl border border-white/10 bg-white/5 p-3">
                <form onSubmit={handleSave} className="flex flex-1 min-w-[260px] items-center gap-2">
                  <input
                    type="text"
                    value={newProfileName}
                    onChange={(e) => setNewProfileName(e.target.value)}
                    placeholder={`将当前状态保存为人设 (例如: ${currentSpeciesOrLabel})`}
                    className="flex-1 rounded-lg border border-white/15 bg-slate-800/80 px-3 py-1.5 text-xs text-white placeholder:text-slate-400 focus:border-emerald-400 focus:outline-none"
                  />
                  <button
                    type="submit"
                    disabled={isSaving}
                    className="inline-flex min-h-[32px] items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-500 cursor-pointer disabled:opacity-50 whitespace-nowrap"
                  >
                    <Save className="h-3.5 w-3.5" />
                    <span>保存人设</span>
                  </button>
                </form>

                <div className="flex items-center gap-2">
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (file) {
                        onUploadPortraitFile(file);
                        e.target.value = '';
                      }
                    }}
                  />
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="inline-flex min-h-[32px] items-center gap-1.5 rounded-lg border border-white/15 bg-white/10 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-white/20 cursor-pointer whitespace-nowrap"
                  >
                    <Upload className="h-3.5 w-3.5 text-sky-400" />
                    <span>上传新人像</span>
                  </button>
                  {onReplacePortraitFile && (
                    <>
                      <input
                        ref={replaceFileInputRef}
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          if (file) {
                            onReplacePortraitFile(file);
                            e.target.value = '';
                            const notice = '已上传并覆盖当前照片，当前全部配置已完整保留并应用到新照片';
                            setSaveSuccessNotice(notice);
                            window.setTimeout(() => {
                              setSaveSuccessNotice((curr) => (curr === notice ? null : curr));
                            }, 3500);
                          }
                        }}
                      />
                      <button
                        type="button"
                        onClick={() => replaceFileInputRef.current?.click()}
                        title="上传新照片直接覆盖当前照片，保留当前所有锚点、口型、音素、音色与舞台配置"
                        className="inline-flex min-h-[32px] items-center gap-1.5 rounded-lg border border-emerald-400/30 bg-emerald-500/15 px-3 py-1.5 text-xs font-medium text-emerald-200 hover:bg-emerald-500/25 cursor-pointer whitespace-nowrap"
                      >
                        <ImageIcon className="h-3.5 w-3.5 text-emerald-400" />
                        <span>覆盖当前照片</span>
                      </button>
                    </>
                  )}
                </div>
              </div>

              {saveSuccessNotice && (
                <div className="rounded-lg bg-emerald-950/70 border border-emerald-500/40 px-3 py-2 text-xs font-medium text-emerald-200">
                  {saveSuccessNotice}
                </div>
              )}

              {/* Saved User Profiles Section */}
              {savedAnchors.length > 0 && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-slate-300">
                      我的已保存人设档案 (Saved Profiles)
                    </span>
                    <span className="text-[11px] text-slate-500">
                      包含所有绑定的嘴型结构、五官锚点与身型
                    </span>
                  </div>
                  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
                    {savedAnchors.map((item) => {
                      const isActive = activeAnchorConfigId === item.id;
                      return (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => onSelectSavedAnchor(item)}
                          className={`flex items-center gap-3 rounded-xl border p-2.5 text-left transition-all cursor-pointer ${
                            isActive
                              ? 'border-emerald-400 bg-emerald-500/15 shadow-md ring-1 ring-emerald-400/50'
                              : 'border-white/10 bg-slate-800/60 hover:border-white/25 hover:bg-slate-800/90'
                          }`}
                        >
                          <div className="relative h-12 w-12 shrink-0 overflow-hidden rounded-lg bg-slate-950 border border-white/10">
                            {item.thumbnailDataUrl ? (
                              <img
                                src={item.thumbnailDataUrl}
                                alt={item.name}
                                className="h-full w-full object-cover"
                              />
                            ) : (
                              <div className="flex h-full w-full items-center justify-center text-slate-500">
                                <User className="h-6 w-6" />
                              </div>
                            )}
                            {isActive && (
                              <div className="absolute inset-0 flex items-center justify-center bg-emerald-600/50 text-white backdrop-blur-[1px]">
                                <Check className="h-4 w-4" />
                              </div>
                            )}
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center justify-between gap-1">
                              <span className="truncate text-xs font-semibold text-white">
                                {item.name}
                              </span>
                              {isActive && (
                                <span className="shrink-0 rounded bg-emerald-500/30 px-1 py-0.2 text-[10px] font-medium text-emerald-300">
                                  使用中
                                </span>
                              )}
                            </div>
                            <p className="truncate text-[11px] text-slate-400">
                              {item.speciesOrLabel || '角色'} · {item.mouthStyle}
                            </p>
                            <p className="text-[10px] text-slate-500">
                              缩放 {Math.round((item.avatarScale ?? 1.0) * 100)}%
                              {item.backdropMode === 'transparent' ? ' · 全透底' : ''}
                            </p>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Default Avatar Presets */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-slate-300">
                    预设人物角色 (Built-in Characters)
                  </span>
                  <span className="text-[11px] text-slate-500">
                    点击一键切换完整人像、动物嘴型结构与声线
                  </span>
                </div>
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
                  {presets.map((preset) => {
                    const isActive =
                      selectedPresetId === preset.id && !activeAnchorConfigId;
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => onSelectPreset(preset.id)}
                        className={`flex items-center sm:flex-col sm:items-start gap-3 rounded-xl border p-2.5 text-left transition-all cursor-pointer ${
                          isActive
                            ? 'border-blue-400 bg-blue-500/15 shadow-md ring-1 ring-blue-400/50'
                            : 'border-white/10 bg-slate-800/60 hover:border-white/25 hover:bg-slate-800/90'
                        }`}
                      >
                        <div className="relative h-12 w-12 sm:h-24 sm:w-full shrink-0 overflow-hidden rounded-lg bg-slate-950 border border-white/10">
                          <img
                            src={preset.imageUrl}
                            alt={preset.name}
                            className="h-full w-full object-cover"
                          />
                          {isActive && (
                            <div className="absolute top-1 right-1 flex h-5 w-5 items-center justify-center rounded-full bg-blue-600 text-white shadow">
                              <Check className="h-3 w-3" />
                            </div>
                          )}
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center justify-between gap-1">
                            <span className="truncate text-xs font-semibold text-white">
                              {preset.name}
                            </span>
                          </div>
                          <p className="truncate text-[11px] text-slate-400">
                            {preset.analysis.speciesOrLabel}
                          </p>
                          <span className="inline-block mt-0.5 rounded bg-white/10 px-1.5 py-0.5 text-[10px] font-medium text-slate-300">
                            {preset.analysis.mouthStyle}
                          </span>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Uploaded Portraits Library */}
              {savedPortraits.length > 0 && (
                <div className="space-y-2">
                  <span className="text-xs font-semibold text-slate-300">
                    已上传的人像图库 (Uploaded Portraits)
                  </span>
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                    {savedPortraits.map((item) => {
                      const isActive = activeSavedPortraitId === item.id;
                      return (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => onSelectSavedPortrait(item)}
                          className={`flex items-center gap-2 rounded-lg border p-1.5 text-left transition-all cursor-pointer ${
                            isActive
                              ? 'border-emerald-400 bg-emerald-500/15'
                              : 'border-white/10 bg-slate-800/50 hover:bg-slate-800'
                          }`}
                        >
                          <img
                            src={item.thumbnailDataUrl || item.imageDataUrl}
                            alt={item.name}
                            className="h-9 w-9 shrink-0 rounded object-cover"
                          />
                          <span className="truncate text-xs text-slate-200">
                            {item.name}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          )}

          {activeTab === 'backdrop' && (
            <div className="space-y-6">
              {/* Backdrop Modes */}
              <div className="space-y-3">
                <div>
                  <span className="text-xs font-semibold text-slate-200">
                    选择舞台背景渲染模式
                  </span>
                  <p className="text-[11px] text-slate-400">
                    支持全透明抠图、沉浸式氛围虚化、舞台聚光灯或自定义任意图片壁纸
                  </p>
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                  {/* Mode 1: Transparent - Subject Only */}
                  <button
                    type="button"
                    onClick={() => {
                      onSelectBackdropMode('transparent');
                      onSetCustomStageBgUrl(null);
                    }}
                    className={`relative flex flex-col justify-between rounded-xl border p-3.5 text-left transition-all cursor-pointer ${
                      backdropMode === 'transparent'
                        ? 'border-emerald-400 bg-emerald-500/20 shadow-lg ring-1 ring-emerald-400/50'
                        : 'border-white/10 bg-slate-800/60 hover:border-white/20 hover:bg-slate-800/90'
                    }`}
                  >
                    <div>
                      {/* Checkerboard visual */}
                      <div className="mb-2.5 flex h-16 w-full items-center justify-center rounded-lg [background-image:linear-gradient(45deg,rgba(255,255,255,0.12)_25%,transparent_25%),linear-gradient(-45deg,rgba(255,255,255,0.12)_25%,transparent_25%),linear-gradient(45deg,transparent_75%,rgba(255,255,255,0.12)_75%),linear-gradient(-45deg,transparent_75%,rgba(255,255,255,0.12)_75%)] [background-size:16px_16px] [background-position:0_0,0_8px,8px_-8px,-8px_0px] bg-slate-950/80 border border-white/15">
                        <div className="flex h-8 w-8 items-center justify-center rounded-full bg-emerald-500/30 text-emerald-300">
                          <User className="h-4 w-4" />
                        </div>
                      </div>
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-bold text-white">
                          全透明 (只留人物主体)
                        </span>
                        {backdropMode === 'transparent' && (
                          <Check className="h-4 w-4 text-emerald-400" />
                        )}
                      </div>
                      <p className="mt-1 text-[11px] text-slate-300">
                        背景 100% 透明，仅呈现人物与动作
                      </p>
                    </div>
                    <span className="mt-3 inline-block rounded bg-emerald-500/30 px-2 py-0.5 text-[10px] font-medium text-emerald-200">
                      OBS / 画中画 / 会议专用
                    </span>
                  </button>

                  {/* Mode 2: Ambient Blur */}
                  <button
                    type="button"
                    onClick={() => {
                      onSelectBackdropMode('ambient-blur');
                      onSetCustomStageBgUrl(null);
                    }}
                    className={`flex flex-col justify-between rounded-xl border p-3.5 text-left transition-all cursor-pointer ${
                      backdropMode === 'ambient-blur' && !customStageBgUrl
                        ? 'border-blue-400 bg-blue-500/20 shadow-lg ring-1 ring-blue-400/50'
                        : 'border-white/10 bg-slate-800/60 hover:border-white/20 hover:bg-slate-800/90'
                    }`}
                  >
                    <div>
                      <div className="mb-2.5 flex h-16 w-full items-center justify-center rounded-lg bg-gradient-to-tr from-amber-700/40 via-purple-700/40 to-slate-900 border border-white/10 blur-[0.5px]">
                        <span className="text-lg">🌌</span>
                      </div>
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-bold text-white">
                          氛围色彩虚化
                        </span>
                        {backdropMode === 'ambient-blur' && !customStageBgUrl && (
                          <Check className="h-4 w-4 text-blue-400" />
                        )}
                      </div>
                      <p className="mt-1 text-[11px] text-slate-300">
                        提取人像主色调生成柔和微光散景
                      </p>
                    </div>
                    <span className="mt-3 inline-block rounded bg-white/10 px-2 py-0.5 text-[10px] font-medium text-slate-300">
                      自然沉浸感
                    </span>
                  </button>

                  {/* Mode 3: Stage Spotlight Gradient */}
                  <button
                    type="button"
                    onClick={() => {
                      onSelectBackdropMode('stage-gradient');
                      onSetCustomStageBgUrl(null);
                    }}
                    className={`flex flex-col justify-between rounded-xl border p-3.5 text-left transition-all cursor-pointer ${
                      backdropMode === 'stage-gradient' && !customStageBgUrl
                        ? 'border-blue-400 bg-blue-500/20 shadow-lg ring-1 ring-blue-400/50'
                        : 'border-white/10 bg-slate-800/60 hover:border-white/20 hover:bg-slate-800/90'
                    }`}
                  >
                    <div>
                      <div className="mb-2.5 flex h-16 w-full items-center justify-center rounded-lg bg-[radial-gradient(circle_at_50%_70%,#334155_0%,#090d16_80%)] border border-white/10">
                        <span className="text-lg">🎭</span>
                      </div>
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-bold text-white">
                          聚光灯舞台
                        </span>
                        {backdropMode === 'stage-gradient' && !customStageBgUrl && (
                          <Check className="h-4 w-4 text-blue-400" />
                        )}
                      </div>
                      <p className="mt-1 text-[11px] text-slate-300">
                        经典演播厅径向聚光灯投影
                      </p>
                    </div>
                    <span className="mt-3 inline-block rounded bg-white/10 px-2 py-0.5 text-[10px] font-medium text-slate-300">
                      专业演播感
                    </span>
                  </button>

                  {/* Mode 4: Solid Dark */}
                  <button
                    type="button"
                    onClick={() => {
                      onSelectBackdropMode('solid-dark');
                      onSetCustomStageBgUrl(null);
                    }}
                    className={`flex flex-col justify-between rounded-xl border p-3.5 text-left transition-all cursor-pointer ${
                      backdropMode === 'solid-dark' && !customStageBgUrl
                        ? 'border-blue-400 bg-blue-500/20 shadow-lg ring-1 ring-blue-400/50'
                        : 'border-white/10 bg-slate-800/60 hover:border-white/20 hover:bg-slate-800/90'
                    }`}
                  >
                    <div>
                      <div className="mb-2.5 flex h-16 w-full items-center justify-center rounded-lg bg-slate-950 border border-white/10">
                        <span className="text-lg">🎬</span>
                      </div>
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-bold text-white">
                          纯粹暗黑
                        </span>
                        {backdropMode === 'solid-dark' && !customStageBgUrl && (
                          <Check className="h-4 w-4 text-blue-400" />
                        )}
                      </div>
                      <p className="mt-1 text-[11px] text-slate-300">
                        极简纯色黑曜石黑底，凸显主体
                      </p>
                    </div>
                    <span className="mt-3 inline-block rounded bg-white/10 px-2 py-0.5 text-[10px] font-medium text-slate-300">
                      极简对比
                    </span>
                  </button>
                </div>
              </div>

              {/* Sub-option for Transparent Mode: Auto Subject Cutout */}
              {backdropMode === 'transparent' && (
                <div className="rounded-xl border border-emerald-500/30 bg-emerald-950/40 p-4 space-y-2">
                  <div className="flex items-center justify-between gap-3">
                    <div className="space-y-0.5">
                      <span className="text-xs font-semibold text-emerald-200">
                        人物轮廓智能抠图 (Smart Subject Cutout)
                      </span>
                      <p className="text-[11px] text-emerald-300/80">
                        开启后自动剔除普通照片的外边缘背景，无论原始图片是否透明均保留完整人物主体
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => onToggleIsolateSubjectCutout(!isolateSubjectCutout)}
                      className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors cursor-pointer ${
                        isolateSubjectCutout ? 'bg-emerald-500' : 'bg-slate-700'
                      }`}
                    >
                      <span
                        className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
                          isolateSubjectCutout ? 'translate-x-6' : 'translate-x-1'
                        }`}
                      />
                    </button>
                  </div>
                </div>
              )}

              {/* Custom Image Wallpaper */}
              <div className="space-y-3 rounded-xl border border-white/10 bg-slate-950/60 p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <span className="text-xs font-semibold text-slate-200">
                      自定义背景壁纸图片 (Custom Background Image)
                    </span>
                    <p className="text-[11px] text-slate-400">
                      上传任意场景图，或从精选演播室预设中直接选择
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <input
                      ref={bgFileInputRef}
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (file) {
                          const reader = new FileReader();
                          reader.onload = (ev) => {
                            const url = ev.target?.result as string;
                            if (url) {
                              onSetCustomStageBgUrl(url);
                              onSelectBackdropMode('none');
                            }
                          };
                          reader.readAsDataURL(file);
                        }
                      }}
                    />
                    <button
                      type="button"
                      onClick={() => bgFileInputRef.current?.click()}
                      className="inline-flex min-h-[32px] items-center gap-1.5 rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-500 cursor-pointer"
                    >
                      <Upload className="h-3.5 w-3.5" />
                      <span>上传背景图</span>
                    </button>
                    {customStageBgUrl && (
                      <button
                        type="button"
                        onClick={() => onSetCustomStageBgUrl(null)}
                        className="inline-flex min-h-[32px] items-center gap-1 rounded-lg border border-red-500/30 bg-red-500/15 px-2.5 py-1.5 text-xs font-medium text-red-300 hover:bg-red-500/25 cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        <span>移除壁纸</span>
                      </button>
                    )}
                  </div>
                </div>

                {/* Preset Wallpapers Grid */}
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 pt-1">
                  {PRESET_WALLPAPERS.map((wp) => {
                    const isSelected = customStageBgUrl === wp.url;
                    return (
                      <button
                        key={wp.id}
                        type="button"
                        onClick={() => {
                          onSetCustomStageBgUrl(wp.url);
                          onSelectBackdropMode('none');
                        }}
                        className={`group relative flex flex-col overflow-hidden rounded-lg border text-left transition-all cursor-pointer ${
                          isSelected
                            ? 'border-sky-400 ring-2 ring-sky-400/50 shadow-md'
                            : 'border-white/10 hover:border-white/30'
                        }`}
                      >
                        <div
                          className="h-16 w-full bg-cover bg-center"
                          style={{ backgroundImage: `url("${wp.url}")` }}
                        />
                        <div className="flex items-center justify-between p-1.5 bg-slate-900">
                          <span className="truncate text-[11px] font-medium text-slate-300 group-hover:text-white">
                            {wp.name}
                          </span>
                          {isSelected && <Check className="h-3.5 w-3.5 text-sky-400" />}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex shrink-0 items-center justify-between border-t border-white/10 px-4 py-3 sm:px-6 bg-slate-950/60">
          <div className="text-[11px] text-slate-400">
            {activeTab === 'profiles'
              ? `当前人设: ${currentSpeciesOrLabel}`
              : `当前背景: ${
                  backdropMode === 'transparent'
                    ? '全透明 (只留人物主体)'
                    : customStageBgUrl
                      ? '自定义壁纸'
                      : backdropMode === 'ambient-blur'
                        ? '氛围色彩虚化'
                        : backdropMode === 'stage-gradient'
                          ? '聚光灯舞台'
                          : '极简暗黑'
                }`}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[34px] rounded-lg bg-white/10 px-4 py-1.5 text-xs font-semibold text-white hover:bg-white/20 transition-colors cursor-pointer"
          >
            完成
          </button>
        </div>
      </div>
    </div>
  );
};
