// 校准板块 · profiles 领域分区（自 CastTab 拆分，JSX 与行为保持不变；窄 props）。
import { Check, ChevronDown, FileDown, FileUp, Save, Sparkles, Star, Trash2 } from 'lucide-react';
import type { CastTabProps } from '../types';

export type ProfilesSectionProps = Pick<
  CastTabProps,
  'analysis' |
  'anchorConfigName' |
  'anchorImportInputRef' |
  'anchorSaveNotice' |
  'avatarScale' |
  'defaultAnchorId' |
  'handleApplySavedAnchor' |
  'handleDeleteSavedAnchor' |
  'handleExportAnchorJson' |
  'handleImportAnchorJson' |
  'handleSaveAnchorConfig' |
  'handleToggleDefaultAnchor' |
  'horizontalSensitivity' |
  'mouthDamping' |
  'mouthResponse' |
  'savedAnchors' |
  'sensitivity' |
  'setAnchorConfigName' |
  'setAvatarProfileModalTab' |
  'setShowAvatarProfileModal' |
  'setShowSavedAnchors' |
  'showSavedAnchors' |
  'smoothing' |
  'verticalSensitivity' |
  'visualLeadFrames'
>;

export function ProfilesSection(props: ProfilesSectionProps) {
  const {
    analysis,
    anchorConfigName,
    anchorImportInputRef,
    anchorSaveNotice,
    avatarScale,
    defaultAnchorId,
    handleApplySavedAnchor,
    handleDeleteSavedAnchor,
    handleExportAnchorJson,
    handleImportAnchorJson,
    handleSaveAnchorConfig,
    handleToggleDefaultAnchor,
    horizontalSensitivity,
    mouthDamping,
    mouthResponse,
    savedAnchors,
    sensitivity,
    setAnchorConfigName,
    setAvatarProfileModalTab,
    setShowAvatarProfileModal,
    setShowSavedAnchors,
    showSavedAnchors,
    smoothing,
    verticalSensitivity,
    visualLeadFrames,
  } = props;
  return (
    <>
      {/* Group D: 角色档案 */}
      <div className="pt-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => setShowSavedAnchors((v) => !v)}
          aria-expanded={showSavedAnchors}
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-800 hover:text-blue-600 transition-colors cursor-pointer"
        >
          <ChevronDown
            className={`h-3.5 w-3.5 text-slate-500 transition-transform duration-150 ${
              showSavedAnchors ? 'rotate-180' : ''
            }`}
          />
          <span>Avatar Profiles (avatar.json)</span>
          <span className="font-normal text-slate-400 tabular-nums">
            ({savedAnchors.length})
          </span>
        </button>
        <div className="flex flex-wrap items-center gap-1.5">
          {anchorSaveNotice && (
            <span className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-700">
              <Check className="h-3 w-3" />
              {anchorSaveNotice}
            </span>
          )}
          <button
            type="button"
            onClick={() => {
              setAvatarProfileModalTab('overview');
              setShowAvatarProfileModal(true);
            }}
            title="Open Avatar Profile Studio (Overview, AI Prompt, Paste & Apply JSON)"
            className="inline-flex min-h-[44px] sm:min-h-[36px] items-center gap-1.5 rounded-md border border-blue-200 bg-blue-50 px-2.5 py-1 text-[11px] font-medium text-blue-700 hover:bg-blue-100 whitespace-nowrap cursor-pointer"
          >
            <Sparkles className="h-3 w-3" />
            <span>Profile &amp; AI Studio</span>
          </button>
          <button
            type="button"
            onClick={handleExportAnchorJson}
            title="下载完整 avatar.json"
            className="inline-flex min-h-[44px] sm:min-h-[36px] items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-600 hover:bg-slate-50 whitespace-nowrap cursor-pointer"
          >
            <FileDown className="h-3 w-3" />
            Export
          </button>
          <button
            type="button"
            onClick={() => anchorImportInputRef.current?.click()}
            title="从文件导入 avatar.json 并应用到当前图片"
            className="inline-flex min-h-[44px] sm:min-h-[36px] items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-600 hover:bg-slate-50 whitespace-nowrap cursor-pointer"
          >
            <FileUp className="h-3 w-3" />
            Import
          </button>
          <input
            ref={anchorImportInputRef}
            type="file"
            accept="application/json,.json"
            className="sr-only"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) handleImportAnchorJson(file);
              e.target.value = '';
            }}
          />
        </div>
      </div>

      <p className="mt-2 text-[11px] leading-relaxed text-slate-500">
        所有参数修改即自动保存到当前 Avatar profile，无需手动保存；下方按钮仅用于另存为新档案。
      </p>
      <div className="mt-2.5 flex items-center gap-2">
        <input
          type="text"
          value={anchorConfigName}
          onChange={(e) => setAnchorConfigName(e.target.value)}
          placeholder={`Profile name (e.g. ${analysis.speciesOrLabel.split(' ')[0]} Avatar)`}
          className="min-w-0 flex-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
        />
        <button
          type="button"
          onClick={() => {
            handleSaveAnchorConfig();
            setShowSavedAnchors(true);
          }}
          className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-medium text-white transition-colors hover:bg-slate-800 whitespace-nowrap min-h-[44px] sm:min-h-[36px] cursor-pointer"
        >
          <Save className="h-3.5 w-3.5" />
          Save Profile
        </button>
      </div>

      {showSavedAnchors && (
        savedAnchors.length > 0 ? (
          <ul className="mt-2.5 max-h-44 divide-y divide-slate-100 overflow-y-auto rounded-lg border border-slate-200 bg-slate-50/40">
            {savedAnchors.map((cfg) => {
              const isDefault = defaultAnchorId === cfg.id;
              return (
                <li
                  key={cfg.id}
                  className={`flex items-center justify-between gap-2 px-2.5 py-2 transition-colors ${
                    isDefault ? 'bg-amber-50/50' : 'hover:bg-slate-50'
                  }`}
                >
                  <div className="flex min-w-0 items-center gap-2">
                    {cfg.thumbnailDataUrl && (
                      <img
                        src={cfg.thumbnailDataUrl}
                        alt={cfg.name}
                        className="h-7 w-7 shrink-0 rounded object-cover ring-1 ring-slate-200"
                      />
                    )}
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <p className="truncate text-xs font-medium text-slate-800">
                          {cfg.name}
                        </p>
                        {isDefault && (
                          <span className="shrink-0 text-[10px] font-semibold text-amber-700">
                            · Default
                          </span>
                        )}
                      </div>
                      <p className="truncate text-[11px] text-slate-500">
                        <span className="capitalize">{cfg.mouthStyle}</span>
                        {typeof cfg.sensitivity === 'number' && (
                          <>
                            <span aria-hidden="true"> · </span>
                            <span className="tabular-nums" title="Lip Sensitivity (Master / Vertical / Horizontal)">
                              Lip {cfg.sensitivity.toFixed(2)}x
                              {(typeof cfg.verticalSensitivity === 'number' || typeof cfg.horizontalSensitivity === 'number')
                                ? ` (V ${(cfg.verticalSensitivity ?? 1).toFixed(2)}/H ${(cfg.horizontalSensitivity ?? 1).toFixed(2)})`
                                : ''}
                            </span>
                          </>
                        )}
                        {typeof cfg.mouthResponse === 'number' && (
                          <>
                            <span aria-hidden="true"> · </span>
                            <span className="tabular-nums" title="Jaw Response Speed">
                              Resp {cfg.mouthResponse.toFixed(2)}x
                            </span>
                          </>
                        )}
                        {typeof cfg.mouthDamping === 'number' && (
                          <>
                            <span aria-hidden="true"> · </span>
                            <span className="tabular-nums" title="Anti-Jitter Damping">
                              Damp {Math.round(cfg.mouthDamping * 100)}%
                            </span>
                          </>
                        )}
                        {typeof cfg.smoothing === 'number' && (
                          <>
                            <span aria-hidden="true"> · </span>
                            <span className="tabular-nums" title="Mouth Smoothing">
                              Smooth {Math.round(cfg.smoothing * 100)}%
                            </span>
                          </>
                        )}
                        {typeof cfg.visualLeadFrames === 'number' && (
                          <>
                            <span aria-hidden="true"> · </span>
                            <span className="tabular-nums" title="Audio Lead (25fps frames)">
                              Lead {cfg.visualLeadFrames.toFixed(2)}f
                            </span>
                          </>
                        )}
                        {typeof cfg.teethBalance === 'number' && (
                          <>
                            <span aria-hidden="true"> · </span>
                            <span className="tabular-nums" title="Teeth Size / Balance">
                              Teeth {cfg.teethBalance.toFixed(2)}x
                            </span>
                          </>
                        )}
                        {typeof cfg.teethGap === 'number' && (
                          <>
                            <span aria-hidden="true"> · </span>
                            <span className="tabular-nums" title="Teeth Gap / Spacing">
                              Gap {cfg.teethGap.toFixed(2)}x
                            </span>
                          </>
                        )}
                        {typeof cfg.avatarScale === 'number' && cfg.avatarScale < 0.99 && (
                          <>
                            <span aria-hidden="true"> · </span>
                            <span className="font-semibold text-blue-700 tabular-nums" title="Avatar Stature / Dwarf scale">
                              Dwarf {Math.round(cfg.avatarScale * 100)}%
                            </span>
                          </>
                        )}
                        <span aria-hidden="true"> · </span>
                        <span className="tabular-nums">
                          {new Date(cfg.updatedAt).toLocaleDateString()}
                        </span>
                      </p>
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-1">
                    <button
                      type="button"
                      onClick={() => handleToggleDefaultAnchor(cfg)}
                      title={
                        isDefault
                          ? 'Default anchor profile (click to unset)'
                          : 'Make default anchor profile on startup'
                      }
                      aria-pressed={isDefault}
                      className={`inline-flex items-center gap-1 rounded-md border px-2 py-1 text-[11px] font-medium transition-colors whitespace-nowrap min-h-[44px] sm:min-h-[36px] cursor-pointer ${
                        isDefault
                          ? 'border-amber-300 bg-amber-100 text-amber-900 hover:bg-amber-200/70'
                          : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-100'
                      }`}
                    >
                      <Star
                        className={`h-3 w-3 ${
                          isDefault
                            ? 'fill-amber-500 text-amber-600'
                            : 'text-slate-400'
                        }`}
                      />
                      {isDefault ? 'Default' : 'Set Default'}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleApplySavedAnchor(cfg)}
                      className="rounded-md border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100 whitespace-nowrap min-h-[44px] sm:min-h-[36px] cursor-pointer"
                    >
                      Apply
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteSavedAnchor(cfg.id)}
                      title="Delete saved anchor config"
                      aria-label={`Delete ${cfg.name}`}
                      className="rounded-md p-1 text-slate-400 transition-colors hover:bg-red-50 hover:text-red-600 cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="mt-2 text-[11px] text-slate-500">
            Adjust anchors on any portrait and click Save Anchors to reuse them anytime.
          </p>
        )
      )}
      </div>
    </>
  );
}
