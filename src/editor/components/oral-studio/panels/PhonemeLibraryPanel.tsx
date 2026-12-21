/**
 * Per-language Phoneme-to-Viseme & Tongue Library Panel.
 * Reorganized for mobile-first clarity and instant real digital-human preview:
 * - Compact language strip + single-row merged filter bar (search + category + PB)
 * - Horizontal thumb-swipe phoneme strip on mobile / clean grid on desktop
 * - User-added custom phonemes immediately drive the shared real digital-human preview
 * - Inspector split into 3 focused tabs: 口型参数 / 舌头参数 / 基础信息
 * - Full CRUD, built-in preset import (merge/replace), JSON import/export
 * - Debounced storage & runtime library sync (zero slider jank, zero lip-sync overhead)
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  Eye,
  FileJson2,
  Plus,
  RotateCcw,
  Search,
  Sparkles,
  Trash2,
  Upload,
  Volume2,
  X,
} from 'lucide-react';
import {
  BUILTIN_PHONEME_PRESETS,
  createDefaultLanguageLibrary,
  getOrCreateLanguageLibrary,
  importPresetIntoLibrary,
  loadPhonemeLibraryStore,
  parsePhonemeLibraryJson,
  PHONEME_CATEGORY_META,
  PHONEME_LANGUAGE_META,
  PRESTON_BLAIR_META,
  PRESTON_BLAIR_ORDER,
  savePhonemeLibraryStore,
  serializePhonemeLibrary,
  suggestUniquePhonemeId,
  type LanguagePhonemeLibrary,
  type PhonemeCategory,
  type PhonemeEntry,
  type PhonemeLanguageCode,
  type PhonemeLibraryStore,
  type PhonemePresetPack,
  type PrestonBlairShape,
} from '../../../../core/phoneme';
import {
  computePhonemeSoundSensitivity,
  phonemeEntryToViseme,
  setRuntimePhonemeLibraryStore,
  type SentencePhonemeToken,
} from '../../../../player/api/phonemeVisemes';
import type { OralStudioViewModel } from '../types';
import { SentencePhonemeTester } from './SentencePhonemeTester';

type PanelProps = Pick<
  OralStudioViewModel,
  | 'oralDebugActive'
  | 'onToggleOralDebugActive'
  | 'oralDebugAutoCycle'
  | 'onToggleOralDebugAutoCycle'
  | 'onChangeOralParams'
  | 'isLive'
  | 'onSpeakSampleText'
> & {
  /** Updates the shared real digital-human preview header badge. */
  onActivePhonemePreviewChange?: (label: string | null) => void;
};

type InspectorSubTab = 'mouth' | 'tongue' | 'meta';
type NewPoseTemplate = 'copy' | 'open_aa' | 'closed_m' | 'round_oo' | 'spread_ee' | 'bite_fv';

const NEW_POSE_TEMPLATES: Record<
  Exclude<NewPoseTemplate, 'copy'>,
  { label: string; patch: Pick<PhonemeEntry, 'openness' | 'spread' | 'roundness' | 'lipPress' | 'labiodental' | 'tongueLift' | 'tongueCurl' | 'tongueBlade' | 'tongueProtrusion'> }
> = {
  open_aa: {
    label: '张口 Ah',
    patch: { openness: 0.78, spread: 0.1, roundness: 0.05, lipPress: 0, labiodental: 0, tongueLift: 0.06, tongueCurl: -0.25, tongueBlade: 0.05, tongueProtrusion: 0 },
  },
  closed_m: {
    label: '闭口 M/B/P',
    patch: { openness: 0.0, spread: 0.0, roundness: 0.0, lipPress: 0.96, labiodental: 0, tongueLift: 0.0, tongueCurl: 0.0, tongueBlade: 0.0, tongueProtrusion: 0 },
  },
  round_oo: {
    label: '圆唇 Ooh',
    patch: { openness: 0.34, spread: -0.52, roundness: 0.92, lipPress: 0, labiodental: 0, tongueLift: 0.1, tongueCurl: 0.0, tongueBlade: 0.08, tongueProtrusion: 0 },
  },
  spread_ee: {
    label: '展唇 Ee',
    patch: { openness: 0.28, spread: 0.68, roundness: 0.0, lipPress: 0, labiodental: 0, tongueLift: 0.24, tongueCurl: -0.05, tongueBlade: 0.72, tongueProtrusion: 0 },
  },
  bite_fv: {
    label: '咬唇 F/V',
    patch: { openness: 0.16, spread: 0.18, roundness: 0.0, lipPress: 0.15, labiodental: 0.94, tongueLift: 0.04, tongueCurl: 0.0, tongueBlade: 0.05, tongueProtrusion: 0 },
  },
};

interface ParamSliderProps {
  id: string;
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  accent?: string;
  format?: (v: number) => string;
  hint?: string;
  onChange: (v: number) => void;
}

const ParamSlider: React.FC<ParamSliderProps> = React.memo(({
  id,
  label,
  value,
  min,
  max,
  step,
  accent = 'accent-indigo-600',
  format,
  hint,
  onChange,
}) => (
  <div className="min-w-0">
    <div className="flex items-center justify-between gap-1 text-[11.5px]">
      <label htmlFor={id} className="truncate font-medium text-slate-700" title={hint || label}>
        {label}
      </label>
      <span className="shrink-0 font-mono tabular-nums text-[11px] font-semibold text-slate-900">
        {format ? format(value) : value.toFixed(2)}
      </span>
    </div>
    <input
      id={id}
      type="range"
      min={min}
      max={max}
      step={step}
      value={value}
      onChange={(e) => onChange(Number(e.target.value))}
      className={`mt-1 h-1.5 w-full cursor-pointer ${accent}`}
    />
    {hint && <p className="mt-0.5 text-[10px] leading-tight text-slate-400 truncate">{hint}</p>}
  </div>
));
ParamSlider.displayName = 'ParamSlider';

const formatPreviewBadge = (entry: PhonemeEntry): string => {
  const prefix = entry.sourcePreset === 'custom' ? '自定义 ' : '';
  const ipa = entry.ipa ? ` ${entry.ipa}` : '';
  return `${prefix}${entry.symbol}${ipa}`.trim();
};

export const PhonemeLibraryPanel: React.FC<PanelProps> = ({
  oralDebugActive,
  onToggleOralDebugActive,
  oralDebugAutoCycle,
  onToggleOralDebugAutoCycle,
  onChangeOralParams,
  isLive,
  onSpeakSampleText,
  onActivePhonemePreviewChange,
}) => {
  const [store, setStore] = useState<PhonemeLibraryStore>(() => {
    const loaded = loadPhonemeLibraryStore();
    setRuntimePhonemeLibraryStore(loaded);
    return loaded;
  });

  const activeLang = store.activeLanguage;
  const activeLibrary: LanguagePhonemeLibrary = useMemo(
    () => getOrCreateLanguageLibrary(store, activeLang),
    [store, activeLang]
  );
  const langMeta = useMemo(
    () => PHONEME_LANGUAGE_META.find((l) => l.code === activeLang) ?? PHONEME_LANGUAGE_META[0],
    [activeLang]
  );

  const [selectedId, setSelectedId] = useState<string>(
    () => activeLibrary.phonemes[0]?.id ?? ''
  );
  const [autoPreview, setAutoPreview] = useState(true);
  const [inspectorTab, setInspectorTab] = useState<InspectorSubTab>('mouth');
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<'all' | PhonemeCategory>('all');
  const [blairFilter, setBlairFilter] = useState<'all' | PrestonBlairShape>('all');
  const [showPresetModal, setShowPresetModal] = useState(false);
  const [importMode, setImportMode] = useState<'merge' | 'replace'>('merge');
  const [showJsonModal, setShowJsonModal] = useState(false);
  const [jsonText, setJsonText] = useState('');
  const [jsonStatus, setJsonStatus] = useState<{ kind: 'ok' | 'err'; msg: string } | null>(null);
  const [copiedJson, setCopiedJson] = useState(false);
  const [showAddForm, setShowAddForm] = useState(false);
  const [newSymbol, setNewSymbol] = useState('');
  const [newIpa, setNewIpa] = useState('');
  const [newLabel, setNewLabel] = useState('');
  const [newCategory, setNewCategory] = useState<PhonemeCategory>('vowel');
  const [newBlair, setNewBlair] = useState<PrestonBlairShape>('C');
  const [newPoseTemplate, setNewPoseTemplate] = useState<NewPoseTemplate>('open_aa');
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const persistTimerRef = useRef<number | null>(null);
  const pendingStoreRef = useRef<PhonemeLibraryStore | null>(null);

  const flushPendingStore = () => {
    if (persistTimerRef.current !== null) {
      window.clearTimeout(persistTimerRef.current);
      persistTimerRef.current = null;
    }
    if (pendingStoreRef.current) {
      const toFlush = pendingStoreRef.current;
      pendingStoreRef.current = null;
      savePhonemeLibraryStore(toFlush);
      setRuntimePhonemeLibraryStore(toFlush);
    }
  };

  useEffect(() => {
    return () => {
      flushPendingStore();
      onActivePhonemePreviewChange?.(null);
    };
  }, [onActivePhonemePreviewChange]);

  const commitStore = (nextStore: PhonemeLibraryStore, immediate = true) => {
    setStore(nextStore);
    // Sync runtime lip-sync lookup maps immediately (tiny ~40-entry Map rebuild; zero 60fps cost)
    // so both SentencePhonemeTester and sample playback reflect slider edits instantaneously.
    setRuntimePhonemeLibraryStore(nextStore);
    if (immediate) {
      if (persistTimerRef.current !== null) {
        window.clearTimeout(persistTimerRef.current);
        persistTimerRef.current = null;
      }
      pendingStoreRef.current = null;
      savePhonemeLibraryStore(nextStore);
      return;
    }
    pendingStoreRef.current = nextStore;
    if (persistTimerRef.current !== null) {
      window.clearTimeout(persistTimerRef.current);
    }
    persistTimerRef.current = window.setTimeout(flushPendingStore, 180);
  };

  const commitActiveLibrary = (nextLib: LanguagePhonemeLibrary, immediate = true) => {
    const nextStore: PhonemeLibraryStore = {
      ...store,
      activeLanguage: nextLib.language,
      languages: {
        ...store.languages,
        [nextLib.language]: {
          ...nextLib,
          updatedAt: new Date().toISOString(),
        },
      },
    };
    commitStore(nextStore, immediate);
  };

  const pushPoseToAvatar = (entry: PhonemeEntry, force = false) => {
    if (isLive) return;
    if (!force && !autoPreview) return;
    if (!oralDebugActive) onToggleOralDebugActive(true);
    if (oralDebugAutoCycle) onToggleOralDebugAutoCycle(false);
    onChangeOralParams({
      openness: entry.openness,
      spread: entry.spread,
      roundness: entry.roundness,
      lipPress: entry.lipPress,
      labiodental: entry.labiodental,
      tongueLift: entry.tongueLift,
      tongueCurl: entry.tongueCurl,
      tongueBlade: entry.tongueBlade,
      tongueProtrusion: entry.tongueProtrusion,
    });
    onActivePhonemePreviewChange?.(formatPreviewBadge(entry));
  };

  const filteredPhonemes = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return activeLibrary.phonemes.filter((p) => {
      if (categoryFilter !== 'all' && p.category !== categoryFilter) return false;
      if (blairFilter !== 'all' && p.prestonBlair !== blairFilter) return false;
      if (!q) return true;
      return (
        p.symbol.toLowerCase().includes(q) ||
        p.id.toLowerCase().includes(q) ||
        p.ipa.toLowerCase().includes(q) ||
        p.label.toLowerCase().includes(q) ||
        p.aliases.some((a) => a.toLowerCase().includes(q)) ||
        p.examples.some((ex) => ex.toLowerCase().includes(q))
      );
    });
  }, [activeLibrary.phonemes, searchQuery, categoryFilter, blairFilter]);

  const selectedEntry = useMemo(
    () =>
      activeLibrary.phonemes.find((p) => p.id === selectedId) ??
      filteredPhonemes[0] ??
      activeLibrary.phonemes[0] ??
      null,
    [activeLibrary.phonemes, filteredPhonemes, selectedId]
  );

  // Sync the shared real-avatar preview badge whenever active selection changes
  useEffect(() => {
    if (selectedEntry) {
      onActivePhonemePreviewChange?.(formatPreviewBadge(selectedEntry));
    }
  }, [selectedEntry?.id, selectedEntry?.symbol, selectedEntry?.ipa, selectedEntry?.sourcePreset, onActivePhonemePreviewChange]);

  const handleSelectLanguage = (code: PhonemeLanguageCode) => {
    const lib = getOrCreateLanguageLibrary(store, code);
    const nextStore: PhonemeLibraryStore = {
      ...store,
      activeLanguage: code,
      languages: {
        ...store.languages,
        [code]: lib,
      },
    };
    commitStore(nextStore);
    const first = lib.phonemes[0];
    setSelectedId(first?.id ?? '');
    if (first) pushPoseToAvatar(first);
    setSearchQuery('');
    setCategoryFilter('all');
    setBlairFilter('all');
  };

  const handleUpdateSelected = (patch: Partial<PhonemeEntry>) => {
    if (!selectedEntry) return;
    const updated: PhonemeEntry = {
      ...selectedEntry,
      ...patch,
    };
    const nextPhonemes = activeLibrary.phonemes.map((p) =>
      p.id === selectedEntry.id ? updated : p
    );
    commitActiveLibrary(
      {
        ...activeLibrary,
        phonemes: nextPhonemes,
      },
      false
    );
    pushPoseToAvatar(updated);
  };

  const handleRenameId = (rawNextId: string) => {
    if (!selectedEntry) return;
    const nextId = rawNextId.trim();
    if (!nextId || nextId === selectedEntry.id) return;
    if (activeLibrary.phonemes.some((p) => p.id === nextId)) return;
    const nextPhonemes = activeLibrary.phonemes.map((p) =>
      p.id === selectedEntry.id ? { ...p, id: nextId } : p
    );
    commitActiveLibrary({ ...activeLibrary, phonemes: nextPhonemes });
    setSelectedId(nextId);
  };

  const handleAddPhoneme = () => {
    const sym = newSymbol.trim() || 'NEW';
    const id = suggestUniquePhonemeId(activeLibrary.phonemes, sym);
    const basePose =
      newPoseTemplate === 'copy' && selectedEntry
        ? {
            openness: selectedEntry.openness,
            spread: selectedEntry.spread,
            roundness: selectedEntry.roundness,
            lipPress: selectedEntry.lipPress,
            labiodental: selectedEntry.labiodental,
            tongueLift: selectedEntry.tongueLift,
            tongueCurl: selectedEntry.tongueCurl,
            tongueBlade: selectedEntry.tongueBlade,
            tongueProtrusion: selectedEntry.tongueProtrusion,
          }
        : NEW_POSE_TEMPLATES[newPoseTemplate === 'copy' ? 'open_aa' : newPoseTemplate].patch;

    const created: PhonemeEntry = {
      id,
      symbol: sym,
      ipa: newIpa.trim() || `/${sym.toLowerCase()}/`,
      label: newLabel.trim() || `自定义音素 ${sym}`,
      category: newCategory,
      prestonBlair: newBlair,
      examples: [],
      aliases: [sym.toLowerCase()],
      weight: newCategory === 'vowel' || newCategory === 'diphthong' ? 1.1 : 0.45,
      ...basePose,
      sourcePreset: 'custom',
    };
    commitActiveLibrary({
      ...activeLibrary,
      phonemes: [...activeLibrary.phonemes, created],
    });
    // Ensure newly added custom phoneme is visible immediately (reset restrictive filters)
    setSearchQuery('');
    setCategoryFilter('all');
    setBlairFilter('all');
    setSelectedId(created.id);
    setInspectorTab('mouth');
    // Force real digital-human preview immediately so user sees the new phoneme on the real avatar
    pushPoseToAvatar(created, true);
    setNewSymbol('');
    setNewIpa('');
    setNewLabel('');
    setShowAddForm(false);
  };

  const handleDuplicateSelected = () => {
    if (!selectedEntry) return;
    const newId = suggestUniquePhonemeId(activeLibrary.phonemes, `${selectedEntry.id}_copy`);
    const copy: PhonemeEntry = {
      ...selectedEntry,
      id: newId,
      symbol: `${selectedEntry.symbol}'`,
      label: `${selectedEntry.label} (副本)`,
      examples: [...selectedEntry.examples],
      aliases: [],
      sourcePreset: 'custom',
    };
    commitActiveLibrary({
      ...activeLibrary,
      phonemes: [...activeLibrary.phonemes, copy],
    });
    setSelectedId(copy.id);
    setInspectorTab('mouth');
    pushPoseToAvatar(copy, true);
  };

  const handleDeleteSelected = () => {
    if (!selectedEntry || activeLibrary.phonemes.length <= 1) return;
    const idx = activeLibrary.phonemes.findIndex((p) => p.id === selectedEntry.id);
    const nextList = activeLibrary.phonemes.filter((p) => p.id !== selectedEntry.id);
    commitActiveLibrary({
      ...activeLibrary,
      phonemes: nextList,
    });
    const fallback = nextList[Math.max(0, idx - 1)] ?? nextList[0];
    setSelectedId(fallback?.id ?? '');
    if (fallback) pushPoseToAvatar(fallback);
  };

  const handleImportPreset = (preset: PhonemePresetPack) => {
    const nextLib = importPresetIntoLibrary(activeLibrary, preset, importMode);
    commitActiveLibrary(nextLib);
    if (nextLib.phonemes.length > 0) {
      setSelectedId(nextLib.phonemes[0].id);
      pushPoseToAvatar(nextLib.phonemes[0], true);
    }
    setShowPresetModal(false);
  };

  const handleResetLanguage = () => {
    const fresh = createDefaultLanguageLibrary(activeLang);
    commitActiveLibrary(fresh);
    if (fresh.phonemes.length > 0) {
      setSelectedId(fresh.phonemes[0].id);
      pushPoseToAvatar(fresh.phonemes[0], true);
    }
  };

  const openJsonModal = () => {
    setJsonText(serializePhonemeLibrary(activeLibrary));
    setJsonStatus(null);
    setShowJsonModal(true);
  };

  const handleDownloadJson = () => {
    const content = serializePhonemeLibrary(activeLibrary);
    const blob = new Blob([content], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `voxframe-phonemes-${activeLang}.json`;
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const handleCopyJson = async () => {
    try {
      await navigator.clipboard.writeText(serializePhonemeLibrary(activeLibrary));
      setCopiedJson(true);
      window.setTimeout(() => setCopiedJson(false), 1600);
    } catch {
      // Ignore clipboard failures
    }
  };

  const handleApplyJson = (mode: 'merge' | 'replace') => {
    const parsed = parsePhonemeLibraryJson(jsonText);
    if (!parsed.ok) {
      setJsonStatus({ kind: 'err', msg: parsed.error });
      return;
    }
    const nextPhonemes =
      mode === 'replace'
        ? parsed.phonemes
        : Array.from(
            new Map([
              ...activeLibrary.phonemes.map((p): [string, PhonemeEntry] => [p.id, p]),
              ...parsed.phonemes.map((p): [string, PhonemeEntry] => [p.id, p]),
            ]).values()
          );
    commitActiveLibrary({
      ...activeLibrary,
      phonemes: nextPhonemes,
    });
    if (nextPhonemes.length > 0) {
      setSelectedId(nextPhonemes[0].id);
      pushPoseToAvatar(nextPhonemes[0], true);
    }
    setJsonStatus({
      kind: 'ok',
      msg: `已${mode === 'replace' ? '替换' : '合并'}导入 ${parsed.phonemes.length} 个音素并实时生效。`,
    });
  };

  const handleUploadJsonFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const content = await file.text();
      setJsonText(content);
      setJsonStatus(null);
    } catch {
      setJsonStatus({ kind: 'err', msg: '无法读取所选 JSON 文件。' });
    }
  };

  const previewPropsRef = useRef({
    oralDebugActive,
    onToggleOralDebugActive,
    oralDebugAutoCycle,
    onToggleOralDebugAutoCycle,
    onChangeOralParams,
    isLive,
    onActivePhonemePreviewChange,
  });
  previewPropsRef.current = {
    oralDebugActive,
    onToggleOralDebugActive,
    oralDebugAutoCycle,
    onToggleOralDebugAutoCycle,
    onChangeOralParams,
    isLive,
    onActivePhonemePreviewChange,
  };

  const handlePreviewSentenceToken = useCallback(
    (token: SentencePhonemeToken, stepLabel: string) => {
      const p = previewPropsRef.current;
      if (p.isLive) return;
      if (!p.oralDebugActive) p.onToggleOralDebugActive(true);
      if (p.oralDebugAutoCycle) p.onToggleOralDebugAutoCycle(false);
      p.onChangeOralParams({ ...token.pose });
      p.onActivePhonemePreviewChange?.(stepLabel);
    },
    []
  );

  const handleSelectSentenceEntry = useCallback((entryId: string) => {
    setSelectedId(entryId);
    setSearchQuery('');
    setCategoryFilter('all');
    setBlairFilter('all');
  }, []);

  const computedSens = selectedEntry
    ? selectedEntry.soundSensitivity !== undefined
      ? selectedEntry.soundSensitivity
      : computePhonemeSoundSensitivity(phonemeEntryToViseme(selectedEntry))
    : 1.0;

  return (
    <div className="space-y-3">
      {/* Header + Primary Actions */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <h3 className="text-xs font-semibold text-slate-900">自定义音素库</h3>
          <span className="rounded bg-indigo-50 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-indigo-700">
            {activeLibrary.phonemes.length}
          </span>
          <span className="hidden sm:inline text-[11px] text-slate-500">
            点选或新增音素实时驱动上方/左侧数字人真人预览
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setShowAddForm((v) => !v)}
            className="inline-flex min-h-[34px] items-center gap-1 rounded-lg bg-slate-900 px-2.5 py-1 text-[11px] font-medium text-white hover:bg-slate-800 cursor-pointer whitespace-nowrap"
          >
            <Plus className="h-3.5 w-3.5" />
            新增音素
          </button>
          <button
            type="button"
            onClick={() => setShowPresetModal(true)}
            className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-indigo-200 bg-indigo-50 px-2.5 py-1 text-[11px] font-medium text-indigo-700 hover:bg-indigo-100 cursor-pointer whitespace-nowrap"
          >
            <Sparkles className="h-3 w-3" />
            预设
          </button>
          <button
            type="button"
            onClick={openJsonModal}
            className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50 cursor-pointer whitespace-nowrap"
          >
            <FileJson2 className="h-3 w-3" />
            JSON
          </button>
          <button
            type="button"
            onClick={handleResetLanguage}
            title="恢复当前语言的默认内置音素预设"
            className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-600 hover:bg-slate-50 cursor-pointer whitespace-nowrap"
          >
            <RotateCcw className="h-3 w-3" />
            重置
          </button>
        </div>
      </div>

      {/* Language Tabs */}
      <div className="vf-chiprow flex items-center gap-1 overflow-x-auto no-scrollbar rounded-lg bg-slate-100 p-1">
        {PHONEME_LANGUAGE_META.map((lang) => {
          const isSel = lang.code === activeLang;
          const count = store.languages[lang.code]?.phonemes.length;
          return (
            <button
              key={lang.code}
              type="button"
              onClick={() => handleSelectLanguage(lang.code)}
              className={`inline-flex min-h-[34px] sm:min-h-[28px] shrink-0 items-center gap-1 rounded-md px-2.5 py-1 text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
                isSel
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <span>{lang.shortLabel}</span>
              {count !== undefined && (
                <span
                  className={`font-mono text-[9.5px] ${
                    isSel ? 'text-indigo-600 font-semibold' : 'text-slate-400'
                  }`}
                >
                  {count}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* Sentence-to-Phoneme Interactive Tester */}
      <SentencePhonemeTester
        activeLibrary={activeLibrary}
        defaultSampleText={langMeta.sampleText}
        isLive={isLive}
        onPreviewToken={handlePreviewSentenceToken}
        onSelectLibraryEntry={handleSelectSentenceEntry}
        onSpeakSampleText={
          onSpeakSampleText
            ? (text) => {
                flushPendingStore();
                onSpeakSampleText(text);
              }
            : undefined
        }
      />

      {/* Add Phoneme Inline Card (with initial pose template for instant real-avatar preview) */}
      {showAddForm && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50/60 p-3 space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-emerald-900">
              新增音素到「{langMeta.label}」
            </span>
            <button
              type="button"
              onClick={() => setShowAddForm(false)}
              className="rounded p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
              aria-label="关闭新增表单"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
            <div>
              <label className="block text-[10px] font-medium text-slate-600 mb-0.5">
                符号 *
              </label>
              <input
                type="text"
                placeholder="如 AA / ü / TH"
                value={newSymbol}
                onChange={(e) => setNewSymbol(e.target.value)}
                className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs focus:border-emerald-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-[10px] font-medium text-slate-600 mb-0.5">
                IPA 音标
              </label>
              <input
                type="text"
                placeholder="/ɑː/"
                value={newIpa}
                onChange={(e) => setNewIpa(e.target.value)}
                className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-xs focus:border-emerald-500 focus:outline-none"
              />
            </div>
            <div className="col-span-2 sm:col-span-1">
              <label className="block text-[10px] font-medium text-slate-600 mb-0.5">
                说明
              </label>
              <input
                type="text"
                placeholder="如 卷舌开口音"
                value={newLabel}
                onChange={(e) => setNewLabel(e.target.value)}
                className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs focus:border-emerald-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-[10px] font-medium text-slate-600 mb-0.5">
                类别
              </label>
              <select
                value={newCategory}
                onChange={(e) => setNewCategory(e.target.value as PhonemeCategory)}
                className="w-full rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-xs focus:border-emerald-500 focus:outline-none"
              >
                <option value="vowel">元音 Vowel</option>
                <option value="diphthong">双元音</option>
                <option value="consonant">辅音</option>
                <option value="silence">静音</option>
              </select>
            </div>
            <div>
              <label className="block text-[10px] font-medium text-slate-600 mb-0.5">
                Preston Blair
              </label>
              <select
                value={newBlair}
                onChange={(e) => setNewBlair(e.target.value as PrestonBlairShape)}
                className="w-full rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-xs focus:border-emerald-500 focus:outline-none"
              >
                {PRESTON_BLAIR_ORDER.map((b) => (
                  <option key={b} value={b}>
                    {b} · {PRESTON_BLAIR_META[b].name}
                  </option>
                ))}
              </select>
            </div>
            <div className="col-span-2 sm:col-span-1">
              <label className="block text-[10px] font-medium text-slate-600 mb-0.5">
                初始真人预览口型
              </label>
              <select
                value={newPoseTemplate}
                onChange={(e) => setNewPoseTemplate(e.target.value as NewPoseTemplate)}
                className="w-full rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-xs focus:border-emerald-500 focus:outline-none"
              >
                <option value="copy">复制当前选中音素</option>
                {(Object.keys(NEW_POSE_TEMPLATES) as Array<Exclude<NewPoseTemplate, 'copy'>>).map(
                  (k) => (
                    <option key={k} value={k}>
                      {NEW_POSE_TEMPLATES[k].label}
                    </option>
                  )
                )}
              </select>
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowAddForm(false)}
              className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50 cursor-pointer"
            >
              取消
            </button>
            <button
              type="button"
              onClick={handleAddPhoneme}
              className="rounded-lg bg-emerald-600 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-emerald-700 cursor-pointer"
            >
              添加并真人预览
            </button>
          </div>
        </div>
      )}

      {/* Merged Single-Row Filter Bar */}
      <div className="grid grid-cols-[minmax(0,1fr)_auto_auto] gap-1.5">
        <div className="relative min-w-0">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            placeholder="搜索符号 / IPA / 例词..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full rounded-lg border border-slate-200 bg-white pl-8 pr-2 py-1.5 text-xs text-slate-800 focus:border-indigo-500 focus:outline-none"
          />
        </div>

        <select
          aria-label="按音素类别筛选"
          value={categoryFilter}
          onChange={(e) => setCategoryFilter(e.target.value as 'all' | PhonemeCategory)}
          className="rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-xs text-slate-700 focus:border-indigo-500 focus:outline-none cursor-pointer"
        >
          <option value="all">全部类别</option>
          <option value="vowel">元音</option>
          <option value="diphthong">双元音</option>
          <option value="consonant">辅音</option>
          <option value="silence">静音</option>
        </select>

        <select
          aria-label="按 Preston Blair 分类筛选"
          value={blairFilter}
          onChange={(e) => setBlairFilter(e.target.value as 'all' | PrestonBlairShape)}
          className="rounded-lg border border-slate-200 bg-white px-2 py-1.5 font-mono text-xs text-slate-700 focus:border-indigo-500 focus:outline-none cursor-pointer"
        >
          <option value="all">PB 全部</option>
          {PRESTON_BLAIR_ORDER.map((b) => (
            <option key={b} value={b}>
              {b} · {PRESTON_BLAIR_META[b].name}
            </option>
          ))}
        </select>
      </div>

      {/* Responsive Phoneme Picker: thumb-swipe horizontal strip on mobile, neat grid on desktop */}
      <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-2">
        {filteredPhonemes.length === 0 ? (
          <div className="py-5 text-center text-xs text-slate-400">
            没有匹配的音素，可点击「新增音素」或调整筛选条件。
          </div>
        ) : (
          <div className="vf-scroll flex gap-1.5 overflow-x-auto pb-1 snap-x lg:grid lg:grid-cols-4 xl:grid-cols-5 lg:max-h-[200px] lg:overflow-y-auto lg:pb-0">
            {filteredPhonemes.map((p) => {
              const isSel = selectedEntry?.id === p.id;
              const isCustom = p.sourcePreset === 'custom';
              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => {
                    setSelectedId(p.id);
                    pushPoseToAvatar(p);
                  }}
                  className={`snap-start shrink-0 min-w-[74px] lg:min-w-0 flex flex-col items-start rounded-lg border px-2 py-1.5 text-left transition-colors cursor-pointer ${
                    isSel
                      ? 'border-indigo-600 bg-indigo-600 text-white shadow-xs'
                      : 'border-slate-200 bg-white text-slate-800 hover:border-indigo-300 hover:bg-indigo-50/40'
                  }`}
                >
                  <div className="flex w-full items-center justify-between gap-1">
                    <span
                      className={`rounded px-1 py-0.5 font-mono text-[9px] font-bold leading-none ${
                        isSel ? 'bg-white/20 text-white' : 'bg-slate-100 text-slate-600'
                      }`}
                    >
                      {p.prestonBlair}
                    </span>
                    {isCustom && (
                      <span
                        className={`rounded px-1 py-0.5 text-[8.5px] font-semibold leading-none ${
                          isSel
                            ? 'bg-amber-300 text-amber-950'
                            : 'bg-amber-100 text-amber-800'
                        }`}
                      >
                        自定
                      </span>
                    )}
                  </div>
                  <div className="mt-1 text-xs font-semibold leading-tight truncate w-full">
                    {p.symbol}
                  </div>
                  <div
                    className={`font-mono text-[10px] leading-tight truncate w-full ${
                      isSel ? 'text-indigo-100' : 'text-slate-400'
                    }`}
                  >
                    {p.ipa || '—'}
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Selected Phoneme Inspector (split into 3 calm tabs) */}
      {selectedEntry ? (
        <div className="rounded-xl border border-slate-200 bg-white p-3 space-y-3">
          {/* Inspector Header */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <span className="inline-flex h-8 min-w-[38px] items-center justify-center rounded-lg bg-indigo-600 px-2 font-mono text-sm font-bold text-white shrink-0">
                {selectedEntry.symbol}
              </span>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="font-mono text-xs font-semibold text-slate-800">
                    {selectedEntry.ipa || '/—/'}
                  </span>
                  <span
                    className={`rounded border px-1.5 py-0.5 text-[9.5px] font-medium ${
                      PHONEME_CATEGORY_META[selectedEntry.category].colorClass
                    }`}
                  >
                    {PHONEME_CATEGORY_META[selectedEntry.category].label}
                  </span>
                  {selectedEntry.sourcePreset === 'custom' && (
                    <span className="rounded border border-amber-200 bg-amber-50 px-1.5 py-0.5 text-[9.5px] font-semibold text-amber-800">
                      自定义
                    </span>
                  )}
                </div>
                <div className="truncate text-[10.5px] text-slate-500">
                  {selectedEntry.label}
                  {selectedEntry.examples.length > 0 && ` · ${selectedEntry.examples.join(', ')}`}
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-1">
              <button
                type="button"
                aria-pressed={autoPreview}
                onClick={() => {
                  const next = !autoPreview;
                  setAutoPreview(next);
                  if (next) pushPoseToAvatar(selectedEntry, true);
                }}
                title="切换拖动参数时是否实时同步到数字人真人预览"
                className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[10.5px] font-medium cursor-pointer whitespace-nowrap transition-colors ${
                  autoPreview
                    ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                    : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                }`}
              >
                <Eye className="h-3 w-3" />
                {autoPreview ? '实时同步中' : '同步到真人'}
              </button>
              {onSpeakSampleText && (
                <button
                  type="button"
                  onClick={() => {
                    flushPendingStore();
                    onSpeakSampleText(
                      selectedEntry.examples.length > 0
                        ? selectedEntry.examples.join('，')
                        : langMeta.sampleText
                    );
                  }}
                  className="inline-flex items-center gap-1 rounded-lg border border-sky-200 bg-white px-2 py-1 text-[10.5px] font-medium text-sky-700 hover:bg-sky-50 cursor-pointer whitespace-nowrap"
                >
                  <Volume2 className="h-3 w-3" />
                  试听
                </button>
              )}
              <button
                type="button"
                onClick={handleDuplicateSelected}
                title="复制为自定义音素"
                className="inline-flex items-center justify-center rounded-lg border border-slate-200 bg-white p-1.5 text-slate-600 hover:bg-slate-100 cursor-pointer"
              >
                <Copy className="h-3 w-3" />
              </button>
              <button
                type="button"
                onClick={handleDeleteSelected}
                disabled={activeLibrary.phonemes.length <= 1}
                title="删除当前音素"
                className="inline-flex items-center justify-center rounded-lg border border-red-200 bg-white p-1.5 text-red-600 hover:bg-red-50 disabled:opacity-40 cursor-pointer"
              >
                <Trash2 className="h-3 w-3" />
              </button>
            </div>
          </div>

          {/* 3-Tab Sub-Switcher */}
          <div className="grid grid-cols-3 gap-1 rounded-lg bg-slate-100 p-0.5 text-[11px]">
            {(
              [
                ['mouth', '口型参数'],
                ['tongue', '舌头参数'],
                ['meta', '基础信息'],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setInspectorTab(id)}
                className={`min-h-[34px] sm:min-h-[28px] rounded-md font-medium transition-colors cursor-pointer ${
                  inspectorTab === id
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          {/* Sub-Tab Content */}
          {inspectorTab === 'mouth' && (
            <div className="space-y-2.5">
              <div className="flex items-center justify-between text-[10.5px] text-slate-500">
                <span>拖动即实时变形上方/左侧数字人真人嘴部</span>
                <span className="font-mono">
                  灵敏度 <strong className="text-slate-800">{computedSens.toFixed(2)}x</strong>
                </span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-3">
                <ParamSlider
                  id="ph-openness"
                  label="张口 Openness"
                  value={selectedEntry.openness}
                  min={0}
                  max={1}
                  step={0.01}
                  onChange={(v) => handleUpdateSelected({ openness: v })}
                />
                <ParamSlider
                  id="ph-spread"
                  label="展合 Spread"
                  value={selectedEntry.spread}
                  min={-1}
                  max={1}
                  step={0.02}
                  format={(v) => (v > 0 ? `+${v.toFixed(2)}` : v.toFixed(2))}
                  hint="-1 撮唇前聚 / +1 嘴角后拉"
                  onChange={(v) => handleUpdateSelected({ spread: v })}
                />
                <ParamSlider
                  id="ph-roundness"
                  label="圆拢 Roundness"
                  value={selectedEntry.roundness}
                  min={0}
                  max={1}
                  step={0.01}
                  onChange={(v) => handleUpdateSelected({ roundness: v })}
                />
                <ParamSlider
                  id="ph-lip-press"
                  label="双唇压紧 LipPress"
                  value={selectedEntry.lipPress}
                  min={0}
                  max={1}
                  step={0.01}
                  hint="M / B / P 双唇闭合压平"
                  onChange={(v) => handleUpdateSelected({ lipPress: v })}
                />
                <ParamSlider
                  id="ph-labiodental"
                  label="唇齿咬合 F/V"
                  value={selectedEntry.labiodental}
                  min={0}
                  max={1}
                  step={0.01}
                  hint="上齿轻触下唇"
                  onChange={(v) => handleUpdateSelected({ labiodental: v })}
                />
                <ParamSlider
                  id="ph-weight"
                  label="时长权重 Weight"
                  value={selectedEntry.weight}
                  min={0.1}
                  max={2.0}
                  step={0.02}
                  format={(v) => `${v.toFixed(2)}w`}
                  hint="音节内部相对停留时长"
                  onChange={(v) => handleUpdateSelected({ weight: v })}
                />
              </div>
            </div>
          )}

          {inspectorTab === 'tongue' && (
            <div className="space-y-2.5">
              <div className="text-[10.5px] text-slate-500">
                Curl 负值平压下斜 · 正值向后卷曲（需适当张口才可见舌位）
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-3">
                <ParamSlider
                  id="ph-tongue-lift"
                  label="舌尖抬升 Lift"
                  value={selectedEntry.tongueLift}
                  min={0}
                  max={1}
                  step={0.01}
                  accent="accent-rose-600"
                  hint="L / D / T / N 舌尖抵上齿龈"
                  onChange={(v) => handleUpdateSelected({ tongueLift: v })}
                />
                <ParamSlider
                  id="ph-tongue-curl"
                  label="卷舌曲度 Curl"
                  value={selectedEntry.tongueCurl}
                  min={-1}
                  max={1}
                  step={0.02}
                  accent="accent-rose-600"
                  format={(v) => (v > 0 ? `+${v.toFixed(2)}` : v.toFixed(2))}
                  hint="+1 翘舌 (zh/ch/sh/r) / -1 下压平展"
                  onChange={(v) => handleUpdateSelected({ tongueCurl: v })}
                />
                <ParamSlider
                  id="ph-tongue-blade"
                  label="舌面贴腭 Blade"
                  value={selectedEntry.tongueBlade}
                  min={0}
                  max={1}
                  step={0.01}
                  accent="accent-rose-600"
                  hint="i / j / q / x / y 舌面拱起贴硬腭"
                  onChange={(v) => handleUpdateSelected({ tongueBlade: v })}
                />
                <ParamSlider
                  id="ph-tongue-protrusion"
                  label="吐舌前伸 Protrusion"
                  value={selectedEntry.tongueProtrusion}
                  min={0}
                  max={1}
                  step={0.01}
                  accent="accent-rose-600"
                  hint="TH 齿间轻吐舌尖"
                  onChange={(v) => handleUpdateSelected({ tongueProtrusion: v })}
                />
              </div>
            </div>
          )}

          {inspectorTab === 'meta' && (
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
              <div>
                <label className="block text-[10px] font-medium text-slate-500 mb-0.5">
                  ID（键名）
                </label>
                <input
                  key={`id-${selectedEntry.id}`}
                  type="text"
                  defaultValue={selectedEntry.id}
                  onBlur={(e) => handleRenameId(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-xs focus:border-indigo-500 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-[10px] font-medium text-slate-500 mb-0.5">
                  显示符号
                </label>
                <input
                  type="text"
                  value={selectedEntry.symbol}
                  onChange={(e) => handleUpdateSelected({ symbol: e.target.value })}
                  className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs focus:border-indigo-500 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-[10px] font-medium text-slate-500 mb-0.5">
                  IPA 音标
                </label>
                <input
                  type="text"
                  value={selectedEntry.ipa}
                  onChange={(e) => handleUpdateSelected({ ipa: e.target.value })}
                  className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-xs focus:border-indigo-500 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-[10px] font-medium text-slate-500 mb-0.5">
                  Preston Blair
                </label>
                <select
                  value={selectedEntry.prestonBlair}
                  onChange={(e) =>
                    handleUpdateSelected({ prestonBlair: e.target.value as PrestonBlairShape })
                  }
                  className="w-full rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-xs focus:border-indigo-500 focus:outline-none"
                >
                  {PRESTON_BLAIR_ORDER.map((b) => (
                    <option key={b} value={b}>
                      {b} · {PRESTON_BLAIR_META[b].name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[10px] font-medium text-slate-500 mb-0.5">
                  音素类别
                </label>
                <select
                  value={selectedEntry.category}
                  onChange={(e) =>
                    handleUpdateSelected({ category: e.target.value as PhonemeCategory })
                  }
                  className="w-full rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-xs focus:border-indigo-500 focus:outline-none"
                >
                  <option value="vowel">元音</option>
                  <option value="diphthong">双元音</option>
                  <option value="consonant">辅音</option>
                  <option value="silence">静音</option>
                </select>
              </div>
              <div>
                <label
                  className="block text-[10px] font-medium text-slate-500 mb-0.5"
                  title="说话时触发此音素参数的拼音/字母别名，逗号分隔"
                >
                  触发别名
                </label>
                <input
                  type="text"
                  placeholder="zh, sh, th"
                  value={selectedEntry.aliases.join(', ')}
                  onChange={(e) =>
                    handleUpdateSelected({
                      aliases: e.target.value
                        .split(/[,，]/)
                        .map((s) => s.trim())
                        .filter(Boolean),
                    })
                  }
                  className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-xs focus:border-indigo-500 focus:outline-none"
                />
              </div>
            </div>
          )}
        </div>
      ) : (
        <div className="rounded-xl border border-dashed border-slate-200 p-6 text-center text-xs text-slate-400">
          请选择一个音素或点击「新增音素」
        </div>
      )}

      {/* Built-in Preset Import Modal */}
      {showPresetModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-3 backdrop-blur-xs"
          onClick={() => setShowPresetModal(false)}
        >
          <div
            className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-4 shadow-xl space-y-3"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <div>
                <h4 className="text-sm font-semibold text-slate-900">
                  导入内置音素预设到「{langMeta.label}」
                </h4>
                <p className="text-[11px] text-slate-500">
                  ARPAbet、汉语拼音声韵母、日语罗马音、Preston Blair 9
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowPresetModal(false)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex items-center gap-2 rounded-lg bg-slate-100 p-1 text-xs">
              <button
                type="button"
                onClick={() => setImportMode('merge')}
                className={`flex-1 rounded-md py-1.5 font-medium cursor-pointer transition-colors ${
                  importMode === 'merge'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                合并覆盖（保留自定义）
              </button>
              <button
                type="button"
                onClick={() => setImportMode('replace')}
                className={`flex-1 rounded-md py-1.5 font-medium cursor-pointer transition-colors ${
                  importMode === 'replace'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                替换当前语言全部
              </button>
            </div>

            <div className="space-y-2 max-h-[55vh] overflow-y-auto pr-0.5">
              {BUILTIN_PHONEME_PRESETS.map((preset) => (
                <div
                  key={preset.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50/70 p-3 hover:border-indigo-300 transition-colors"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-semibold text-slate-900">
                        {preset.name}
                      </span>
                      <span className="rounded bg-white px-1.5 py-0.5 font-mono text-[9.5px] font-semibold text-indigo-600 border border-indigo-100">
                        {preset.languageHint}
                      </span>
                    </div>
                    <p className="mt-0.5 text-[11px] leading-snug text-slate-500">
                      {preset.description}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleImportPreset(preset)}
                    className="shrink-0 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-indigo-700 cursor-pointer"
                  >
                    导入
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* JSON Import / Export Modal */}
      {showJsonModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-3 backdrop-blur-xs"
          onClick={() => setShowJsonModal(false)}
        >
          <div
            className="w-full max-w-2xl rounded-2xl border border-slate-200 bg-white p-4 shadow-xl space-y-3"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <div>
                <h4 className="text-sm font-semibold text-slate-900">
                  音素库 JSON（{langMeta.label}）
                </h4>
                <p className="text-[11px] text-slate-500">
                  schema: voxframe.phoneme_library.v1
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowJsonModal(false)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => void handleCopyJson()}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                {copiedJson ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
                {copiedJson ? '已复制' : '复制'}
              </button>
              <button
                type="button"
                onClick={handleDownloadJson}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                <Download className="h-3.5 w-3.5" />
                下载
              </button>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                <Upload className="h-3.5 w-3.5" />
                读取文件
              </button>
              <input
                ref={fileInputRef}
                type="file"
                accept=".json,application/json"
                onChange={(e) => void handleUploadJsonFile(e)}
                className="hidden"
              />
            </div>

            <textarea
              value={jsonText}
              onChange={(e) => setJsonText(e.target.value)}
              rows={10}
              spellCheck={false}
              className="w-full rounded-lg border border-slate-200 bg-slate-950 p-3 font-mono text-[11px] leading-relaxed text-emerald-300 focus:border-indigo-500 focus:outline-none"
            />

            {jsonStatus && (
              <p
                className={`rounded-lg px-3 py-2 text-xs font-medium ${
                  jsonStatus.kind === 'ok'
                    ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                    : 'bg-red-50 text-red-700 border border-red-200'
                }`}
              >
                {jsonStatus.msg}
              </p>
            )}

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => handleApplyJson('merge')}
                className="rounded-lg border border-indigo-200 bg-indigo-50 px-3 py-1.5 text-xs font-medium text-indigo-700 hover:bg-indigo-100 cursor-pointer"
              >
                合并导入
              </button>
              <button
                type="button"
                onClick={() => handleApplyJson('replace')}
                className="rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-indigo-700 cursor-pointer"
              >
                覆盖替换
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
