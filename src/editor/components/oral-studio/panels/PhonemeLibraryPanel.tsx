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
  Maximize2,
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
  applyAiPhonemeAnchorPatch,
  appendAiPhonemeAnchorLog,
  buildExternalAiPhonemeLibraryPrompt,
  extractAiPhonemeAnchorPatch,
  loadAiPhonemeAnchorLog,
  PHONEME_ANCHORS_AI_EVENT,
  buildSinglePhonemeAiPrompt,
  createDefaultLanguageLibrary,
  getOrCreateLanguageLibrary,
  importPresetIntoLibrary,
  parsePhonemeLibraryJson,
  PHONEME_CATEGORY_META,
  PHONEME_LANGUAGE_META,
  PRESTON_BLAIR_META,
  PRESTON_BLAIR_ORDER,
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
  countDirtyVisemeEdgeAnchors,
  hasDirtyVisemeEdgeAnchors,
  VISEME_EDGE_ANCHOR_KEYS,
  VISEME_EDGE_ANCHOR_LABELS,
} from '../../../../core/anchors/mouthConfig';
import type { VisemeEdgeAnchors } from '../../../../core/types';
import {
  computePhonemeSoundSensitivity,
  phonemeEntryToViseme,
  setPreviewPhonemeEdgeAnchors,
  type SentencePhonemeToken,
} from '../../../../player/api/phonemeVisemes';
import type { OralDebugPoseParams } from '../../../../core/oralPresets';
import {
  useSharedPhonemeLibrary,
  updateSharedPhonemeEdgeAnchors,
} from '../../../hooks/useSharedPhonemeLibrary';
import type { OralStudioViewModel } from '../types';
import { SentencePhonemeTester } from './SentencePhonemeTester';

export interface ActivePhonemeEdgeEditorState {
  entryId: string;
  label: string;
  edgeAnchors: VisemeEdgeAnchors | undefined;
  onChange: (next: VisemeEdgeAnchors | undefined) => void;
}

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
  /** Exposes the selected phoneme's sculpted edge anchors to the shared RealMouthPreview. */
  onActivePhonemeEdgeChange?: (state: ActivePhonemeEdgeEditorState | null) => void;
  /** Launches the fullscreen anchor editor workbench focused on mouth lip-edge sculpting for a phoneme. */
  onOpenFullscreenAnchorEditor?: (entryId?: string, poseOverride?: OralDebugPoseParams) => void;
};

type InspectorSubTab = 'mouth' | 'tongue' | 'anchors' | 'timing' | 'meta';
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
  onActivePhonemeEdgeChange,
  onOpenFullscreenAnchorEditor,
}) => {
  const {
    store,
    selectedId,
    activeLang,
    activeLibrary,
    setSelectedId,
    commitStore: commitSharedStore,
    flushStore,
  } = useSharedPhonemeLibrary();

  const langMeta = useMemo(
    () => PHONEME_LANGUAGE_META.find((l) => l.code === activeLang) ?? PHONEME_LANGUAGE_META[0],
    [activeLang]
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
  const [copiedAiPrompt, setCopiedAiPrompt] = useState(false);
  const [copiedSingleAiPrompt, setCopiedSingleAiPrompt] = useState(false);
  const [showAiAnchorBox, setShowAiAnchorBox] = useState(false);
  const [aiAnchorText, setAiAnchorText] = useState('');
  const [aiAnchorLog, setAiAnchorLog] = useState(() => loadAiPhonemeAnchorLog());
  useEffect(() => {
    const onAi = () => setAiAnchorLog(loadAiPhonemeAnchorLog());
    window.addEventListener(PHONEME_ANCHORS_AI_EVENT, onAi);
    return () => window.removeEventListener(PHONEME_ANCHORS_AI_EVENT, onAi);
  }, []);
  const [showAddForm, setShowAddForm] = useState(false);
  const [newSymbol, setNewSymbol] = useState('');
  const [newIpa, setNewIpa] = useState('');
  const [newLabel, setNewLabel] = useState('');
  const [newCategory, setNewCategory] = useState<PhonemeCategory>('vowel');
  const [newBlair, setNewBlair] = useState<PrestonBlairShape>('C');
  const [newPoseTemplate, setNewPoseTemplate] = useState<NewPoseTemplate>('open_aa');
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const skipUnmountPreviewResetRef = useRef(false);

  const flushPendingStore = useCallback(() => {
    flushStore();
  }, [flushStore]);

  useEffect(() => {
    skipUnmountPreviewResetRef.current = false;
    return () => {
      flushStore();
      if (!skipUnmountPreviewResetRef.current) {
        setPreviewPhonemeEdgeAnchors(null, false);
        onActivePhonemePreviewChange?.(null);
        onActivePhonemeEdgeChange?.(null);
      }
    };
  }, [flushStore, onActivePhonemePreviewChange, onActivePhonemeEdgeChange]);

  const commitStore = useCallback(
    (nextStore: PhonemeLibraryStore, immediate = true) => {
      commitSharedStore(nextStore, { immediate });
    },
    [commitSharedStore]
  );

  const commitActiveLibrary = useCallback(
    (nextLib: LanguagePhonemeLibrary, immediate = true) => {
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
      commitSharedStore(nextStore, { immediate });
    },
    [commitSharedStore, store]
  );

  const pushPoseToAvatar = (entry: PhonemeEntry, force = false) => {
    if (isLive) return;
    if (!force && !autoPreview) return;
    setPreviewPhonemeEdgeAnchors(entry.edgeAnchors ?? null, true);
    if (!oralDebugActive) onToggleOralDebugActive(true);
    if (oralDebugAutoCycle) onToggleOralDebugAutoCycle(false);
    const effOpenness = Math.min(1, entry.openness * (entry.jawDrop ?? 1.0));
    const effSpread = Math.max(-1.25, Math.min(1.25, entry.spread + (entry.cornerLift ?? 0) * 0.30));
    const retract = entry.tongueRetract ?? 0;
    onChangeOralParams({
      openness: effOpenness,
      spread: effSpread,
      roundness: entry.roundness,
      lipPress: entry.lipPress,
      labiodental: entry.labiodental,
      tongueLift: entry.tongueLift,
      tongueCurl: entry.tongueCurl,
      tongueBlade: Math.min(1, entry.tongueBlade + retract * 0.30),
      tongueProtrusion: Math.max(0, entry.tongueProtrusion * (1 - retract * 0.85)),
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

  const entryEdgeAnchorCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    for (let i = 0; i < activeLibrary.phonemes.length; i++) {
      const p = activeLibrary.phonemes[i];
      const n = countDirtyVisemeEdgeAnchors(p.edgeAnchors);
      if (n > 0) counts[p.id] = n;
    }
    return counts;
  }, [activeLibrary.phonemes]);

  const edgeChangeRef = useRef<(next: VisemeEdgeAnchors | undefined) => void>(() => {});
  const stableOnChangeEdge = useCallback((next: VisemeEdgeAnchors | undefined) => {
    edgeChangeRef.current(next);
  }, []);

  // Sync the shared real-avatar preview badge & active sculpted edge anchors whenever selection changes
  useEffect(() => {
    if (selectedEntry) {
      if (!isLive) {
        setPreviewPhonemeEdgeAnchors(selectedEntry.edgeAnchors ?? null, true);
      }
      onActivePhonemePreviewChange?.(formatPreviewBadge(selectedEntry));
      onActivePhonemeEdgeChange?.({
        entryId: selectedEntry.id,
        label: formatPreviewBadge(selectedEntry),
        edgeAnchors: selectedEntry.edgeAnchors,
        onChange: stableOnChangeEdge,
      });
    } else {
      setPreviewPhonemeEdgeAnchors(null, false);
      onActivePhonemeEdgeChange?.(null);
    }
  }, [
    selectedEntry,
    isLive,
    onActivePhonemePreviewChange,
    onActivePhonemeEdgeChange,
    stableOnChangeEdge,
  ]);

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

  const handleUpdateSelected = (patch: Partial<PhonemeEntry>, forcePreview = false) => {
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
    pushPoseToAvatar(updated, forcePreview);
  };

  edgeChangeRef.current = (next: VisemeEdgeAnchors | undefined) => {
    if (!selectedEntry) return;
    const cleanNext = next && hasDirtyVisemeEdgeAnchors(next) ? next : undefined;
    // Update runtime preview slot & shared store synchronously for zero-lag dragging feedback
    updateSharedPhonemeEdgeAnchors(selectedEntry.id, cleanNext, false);
    if (!isLive && !autoPreview) {
      pushPoseToAvatar({ ...selectedEntry, edgeAnchors: cleanNext }, true);
    }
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

  const handleCopyAiPrompt = async () => {
    try {
      const prompt = buildExternalAiPhonemeLibraryPrompt(activeLibrary);
      await navigator.clipboard.writeText(prompt);
      setCopiedAiPrompt(true);
      setJsonStatus({
        kind: 'ok',
        msg: '已成功复制包含全套可调生理学参数（张口、展合、压唇、舌位、口角微抬、下颌倍率、持阻平台期、过渡速率、最低时长等）的完整 AI 调优 Prompt，可直接粘贴给 ChatGPT / Claude / DeepSeek 运行并导入！',
      });
      window.setTimeout(() => setCopiedAiPrompt(false), 2400);
    } catch {
      // Ignore clipboard failures
    }
  };


  const handleApplyAiAnchors = () => {
    const patch = extractAiPhonemeAnchorPatch(aiAnchorText) ?? (() => {
      try { return JSON.parse(aiAnchorText) as unknown; } catch { return null; }
    })();
    if (!patch) {
      setJsonStatus({ kind: 'err', msg: 'AI 锚点 JSON 解析失败：需要 {"language":"zh-CN","phonemes":[...]}' });
      return;
    }
    const result = applyAiPhonemeAnchorPatch(store, patch);
    appendAiPhonemeAnchorLog({
      at: new Date().toISOString(), source: 'panel',
      applied: result.applied, skipped: result.skipped, json: result.appliedJson,
    });
    setAiAnchorLog(loadAiPhonemeAnchorLog());
    if (result.applied.length > 0) {
      commitStore(result.store);
      setJsonStatus({ kind: 'ok', msg: `AI 已自定义 ${result.applied.length} 个音素精细锚点（${result.applied.join(', ')}）并实时生效${result.skipped.length ? `；跳过未知音素 ${result.skipped.join(', ')}` : ''}。` });
    } else {
      setJsonStatus({ kind: 'err', msg: `没有可应用的音素${result.skipped.length ? `（未知：${result.skipped.join(', ')}）` : ''}。` });
    }
  };

  const handleResetAllAnchors = () => {
    commitActiveLibrary({
      ...activeLibrary,
      phonemes: activeLibrary.phonemes.map((p) => {
        const { edgeAnchors: _drop, ...rest } = p;
        return rest as PhonemeEntry;
      }),
    });
    setJsonStatus({ kind: 'ok', msg: '已清除当前语言全部音素的精细锚点，恢复内置口型。' });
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

  const activeLibRef = useRef(activeLibrary);
  activeLibRef.current = activeLibrary;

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
      const matched = token.matchedEntryId
        ? activeLibRef.current.phonemes.find((e) => e.id === token.matchedEntryId)
        : undefined;
      setPreviewPhonemeEdgeAnchors(matched?.edgeAnchors ?? null, true);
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

  const handleEditSentenceTokenAnchors = useCallback((token: SentencePhonemeToken) => {
    if (!token.matchedEntryId) return;
    const matched = activeLibRef.current.phonemes.find((e) => e.id === token.matchedEntryId);
    if (!matched) return;
    setSelectedId(matched.id);
    setSearchQuery('');
    setCategoryFilter('all');
    setBlairFilter('all');
    setInspectorTab('mouth');
    setAutoPreview(true);
    pushPoseToAvatar(matched, true);
  }, [isLive, oralDebugActive, oralDebugAutoCycle, onToggleOralDebugActive, onToggleOralDebugAutoCycle, onChangeOralParams, onActivePhonemePreviewChange]);

  const createEntryFromToken = useCallback(
    (token: SentencePhonemeToken): PhonemeEntry => {
      const sym = token.symbol.trim() || token.key.trim() || 'PH';
      const id = suggestUniquePhonemeId(activeLibrary.phonemes, token.key || sym);
      const isVowel = token.role === 'final' || token.pose.openness >= 0.38;
      const created: PhonemeEntry = {
        id,
        symbol: sym,
        ipa: token.ipa || `/${token.key.toLowerCase()}/`,
        label: `${token.sourceToken}${token.pinyin ? ` (${token.pinyin})` : ''} · 自定义`,
        category: isVowel ? 'vowel' : 'consonant',
        prestonBlair: token.prestonBlair,
        examples: token.sourceToken ? [token.sourceToken] : [],
        aliases: token.key ? [token.key.toLowerCase()] : [sym.toLowerCase()],
        weight: isVowel ? 1.0 : 0.45,
        openness: token.pose.openness,
        spread: token.pose.spread,
        roundness: token.pose.roundness,
        lipPress: token.pose.lipPress,
        labiodental: token.pose.labiodental,
        tongueLift: token.pose.tongueLift,
        tongueCurl: token.pose.tongueCurl,
        tongueBlade: token.pose.tongueBlade,
        tongueProtrusion: token.pose.tongueProtrusion,
        sourcePreset: 'custom',
      };
      commitActiveLibrary({
        ...activeLibrary,
        phonemes: [...activeLibrary.phonemes, created],
      });
      setSearchQuery('');
      setCategoryFilter('all');
      setBlairFilter('all');
      setSelectedId(created.id);
      setInspectorTab('mouth');
      setAutoPreview(true);
      pushPoseToAvatar(created, true);
      return created;
    },
    [activeLibrary, commitActiveLibrary, setSelectedId, isLive, oralDebugActive, oralDebugAutoCycle, onToggleOralDebugActive, onToggleOralDebugAutoCycle, onChangeOralParams, onActivePhonemePreviewChange]
  );

  const handleCreateEntryFromSentenceToken = useCallback(
    (token: SentencePhonemeToken) => {
      createEntryFromToken(token);
    },
    [createEntryFromToken]
  );

  const handleOpenFullscreenSentenceTokenAnchors = useCallback(
    (token: SentencePhonemeToken) => {
      if (!onOpenFullscreenAnchorEditor) return;
      flushPendingStore();
      skipUnmountPreviewResetRef.current = true;
      setSearchQuery('');
      setCategoryFilter('all');
      setBlairFilter('all');
      setInspectorTab('mouth');
      setAutoPreview(true);
      if (token.matchedEntryId) {
        const matched = activeLibRef.current.phonemes.find(
          (e) => e.id === token.matchedEntryId
        );
        if (matched) {
          setSelectedId(matched.id);
          onOpenFullscreenAnchorEditor(matched.id, { ...token.pose });
          return;
        }
      }
      const created = createEntryFromToken(token);
      onOpenFullscreenAnchorEditor(created.id, { ...token.pose });
    },
    [createEntryFromToken, flushPendingStore, onOpenFullscreenAnchorEditor, setSelectedId]
  );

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
            onClick={() => {
              openJsonModal();
              void handleCopyAiPrompt();
            }}
            title="一键生成包含完整解剖学参数与当前音素库的 AI 调优 Prompt，可直接发给 ChatGPT/Claude/DeepSeek 优化"
            className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-purple-200 bg-purple-50 px-2 py-1 text-[11px] font-medium text-purple-700 hover:bg-purple-100 cursor-pointer whitespace-nowrap"
          >
            <Sparkles className="h-3 w-3 text-purple-600" />
            复制 AI 调优 Prompt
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


      {/* AI per-phoneme fine anchors: paste patch / view last AI JSON / reset */}
      <div className="rounded-lg border border-purple-100 bg-purple-50/60 px-2.5 py-2 space-y-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-[11px] font-semibold text-purple-800">AI 音素精细锚点</span>
          <button type="button" onClick={() => setShowAiAnchorBox((v) => !v)}
            className="min-h-[30px] rounded-md border border-purple-200 bg-white px-2 py-0.5 text-[11px] text-purple-700 cursor-pointer">
            {showAiAnchorBox ? '收起' : '粘贴 AI JSON 应用'}
          </button>
          <button type="button" onClick={handleResetAllAnchors}
            className="min-h-[30px] rounded-md border border-slate-200 bg-white px-2 py-0.5 text-[11px] text-slate-600 cursor-pointer">
            清除全部锚点
          </button>
          <span className="text-[10px] text-purple-500">Live 通话/聊天里让 AI 调口型也会自动应用到这里</span>
        </div>
        {showAiAnchorBox && (
          <div className="space-y-1.5">
            <textarea value={aiAnchorText} onChange={(e) => setAiAnchorText(e.target.value)} rows={4}
              placeholder='{"language":"zh-CN","phonemes":[{"id":"a","jawDrop":1.2,"edgeAnchors":{"ll":{"du":0,"dv":0.1}}}]}'
              className="w-full rounded-md border border-purple-200 bg-white px-2 py-1.5 font-mono text-[11px]" />
            <button type="button" onClick={handleApplyAiAnchors}
              className="min-h-[32px] rounded-md bg-purple-600 px-3 py-1 text-[11px] font-medium text-white cursor-pointer">
              应用 AI 锚点
            </button>
          </div>
        )}
        {aiAnchorLog[0] && (
          <details className="text-[10px] text-purple-700">
            <summary className="cursor-pointer">
              最近 AI 锚点 JSON（{aiAnchorLog[0].source} · {aiAnchorLog[0].applied.join(', ') || '无'}）
            </summary>
            <pre className="mt-1 max-h-40 overflow-auto rounded-md bg-white p-2 font-mono text-[10px] text-slate-700">{aiAnchorLog[0].json}</pre>
          </details>
        )}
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
        entryEdgeAnchorCounts={entryEdgeAnchorCounts}
        onPreviewToken={handlePreviewSentenceToken}
        onSelectLibraryEntry={handleSelectSentenceEntry}
        onEditTokenAnchors={handleEditSentenceTokenAnchors}
        onCreateEntryFromToken={handleCreateEntryFromSentenceToken}
        onOpenFullscreenTokenAnchors={
          onOpenFullscreenAnchorEditor ? handleOpenFullscreenSentenceTokenAnchors : undefined
        }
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
              const anchorCnt = entryEdgeAnchorCounts[p.id] ?? 0;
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
                      : anchorCnt > 0
                        ? 'border-teal-300 bg-teal-50/70 text-teal-950 hover:border-teal-400'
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
                    <div className="flex items-center gap-0.5">
                      {anchorCnt > 0 && (
                        <span
                          className={`rounded px-1 py-0.5 text-[8px] font-semibold leading-none ${
                            isSel
                              ? 'bg-teal-300 text-teal-950'
                              : 'bg-teal-200/80 text-teal-900'
                          }`}
                        >
                          锚{anchorCnt}
                        </span>
                      )}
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
              {onOpenFullscreenAnchorEditor && (
                <button
                  type="button"
                  disabled={isLive}
                  onClick={() => {
                    flushPendingStore();
                    skipUnmountPreviewResetRef.current = true;
                    onOpenFullscreenAnchorEditor(selectedEntry.id);
                  }}
                  title="进入全屏锚点工作台，缩放画布并重用所有锚点编辑、撤销、快捷键与口型雕塑功能"
                  className="inline-flex items-center gap-1 rounded-lg bg-indigo-600 px-2.5 py-1 text-[10.5px] font-medium text-white hover:bg-indigo-700 disabled:opacity-40 cursor-pointer whitespace-nowrap"
                >
                  <Maximize2 className="h-3 w-3" />
                  全屏编辑锚点
                </button>
              )}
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

          {/* 5-Tab Sub-Switcher */}
          <div className="grid grid-cols-5 gap-1 rounded-lg bg-slate-100 p-0.5 text-[11px]">
            {(
              [
                ['mouth', '口型'],
                ['tongue', '舌位'],
                ['anchors', '闭环锚点'],
                ['timing', '时间微调'],
                ['meta', '信息'],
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
              <div className="flex flex-wrap items-center justify-between gap-1.5 rounded-lg border border-teal-200/80 bg-teal-50/60 px-2.5 py-1.5 text-[10.5px]">
                <span className="text-teal-900">
                  拖动参数或<strong>真人预览唇边锚点</strong>，立即生效于本音素与朗读口型
                </span>
                <div className="flex items-center gap-2 shrink-0">
                  {(entryEdgeAnchorCounts[selectedEntry.id] ?? 0) > 0 && (
                    <button
                      type="button"
                      onClick={() => edgeChangeRef.current(undefined)}
                      className="rounded border border-teal-300 bg-white px-1.5 py-0.5 text-[10px] font-medium text-teal-800 hover:bg-teal-100 cursor-pointer whitespace-nowrap"
                    >
                      清空锚点 ({entryEdgeAnchorCounts[selectedEntry.id]})
                    </button>
                  )}
                  <span className="font-mono text-slate-600">
                    灵敏度 <strong className="text-slate-900">{computedSens.toFixed(2)}x</strong>
                  </span>
                </div>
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

          {inspectorTab === 'anchors' && (
            <div className="space-y-3">
              {/* Status Header */}
              <div className="flex flex-wrap items-center justify-between gap-1.5 rounded-lg border border-teal-200/80 bg-teal-50/60 px-2.5 py-1.5 text-[10.5px]">
                <div className="flex items-center gap-2">
                  <span className="font-semibold text-teal-950">
                    8点闭环唇形轮廓微雕
                  </span>
                  {(entryEdgeAnchorCounts[selectedEntry.id] ?? 0) > 0 ? (
                    <span className="rounded bg-teal-600 px-1.5 py-0.5 text-[9.5px] font-bold text-white">
                      已生效 {entryEdgeAnchorCounts[selectedEntry.id]} 个锚点
                    </span>
                  ) : (
                    <span className="rounded bg-slate-200 px-1.5 py-0.5 text-[9.5px] font-medium text-slate-600">
                      默认平整唇形
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={async () => {
                      try {
                        const prompt = buildSinglePhonemeAiPrompt(selectedEntry, activeLang);
                        await navigator.clipboard.writeText(prompt);
                        setCopiedSingleAiPrompt(true);
                        window.setTimeout(() => setCopiedSingleAiPrompt(false), 2000);
                      } catch {}
                    }}
                    title="复制仅针对本音素的 AI 闭环锚点雕塑 Prompt"
                    className="inline-flex items-center gap-1 rounded border border-purple-300 bg-white px-2 py-0.5 text-[10px] font-medium text-purple-700 hover:bg-purple-50 cursor-pointer whitespace-nowrap"
                  >
                    {copiedSingleAiPrompt ? (
                      <Check className="h-3 w-3 text-emerald-600" />
                    ) : (
                      <Sparkles className="h-3 w-3 text-purple-600" />
                    )}
                    {copiedSingleAiPrompt ? '已复制 AI 锚点 Prompt' : '复制本音素 AI 锚点 Prompt'}
                  </button>
                  {(entryEdgeAnchorCounts[selectedEntry.id] ?? 0) > 0 && (
                    <button
                      type="button"
                      onClick={() => edgeChangeRef.current(undefined)}
                      className="rounded border border-red-200 bg-white px-1.5 py-0.5 text-[10px] font-medium text-red-600 hover:bg-red-50 cursor-pointer whitespace-nowrap"
                    >
                      清空锚点
                    </button>
                  )}
                </div>
              </div>

              {/* Quick AI-Recommended Anchor Presets */}
              <div className="space-y-1">
                <div className="text-[10px] font-medium text-slate-500">
                  快速套用拟真闭环轮廓形态（可随后拖动微调）：
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 text-[10.5px]">
                  <button
                    type="button"
                    onClick={() =>
                      edgeChangeRef.current({
                        ml: { du: -0.05, dv: -0.02 },
                        ulL: { du: -0.02, dv: -0.02 },
                        ul: { du: 0, dv: -0.03 },
                        ulR: { du: 0.02, dv: -0.02 },
                        mr: { du: 0.05, dv: -0.02 },
                        llR: { du: 0.02, dv: 0.02 },
                        ll: { du: 0, dv: 0.03 },
                        llL: { du: -0.02, dv: 0.02 },
                      })
                    }
                    className="rounded-lg border border-slate-200 bg-slate-50 px-2 py-1.5 text-slate-700 hover:border-indigo-300 hover:bg-indigo-50/40 text-center font-medium cursor-pointer"
                  >
                    展唇笑意 (i/e)
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      edgeChangeRef.current({
                        ml: { du: 0.04, dv: 0 },
                        ulL: { du: 0.02, dv: 0.02 },
                        ul: { du: 0, dv: 0.03 },
                        ulR: { du: -0.02, dv: 0.02 },
                        mr: { du: -0.04, dv: 0 },
                        llR: { du: -0.02, dv: -0.02 },
                        ll: { du: 0, dv: -0.03 },
                        llL: { du: 0.02, dv: -0.02 },
                      })
                    }
                    className="rounded-lg border border-slate-200 bg-slate-50 px-2 py-1.5 text-slate-700 hover:border-indigo-300 hover:bg-indigo-50/40 text-center font-medium cursor-pointer"
                  >
                    圆唇嘟聚 (u/o)
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      edgeChangeRef.current({
                        ml: { du: -0.02, dv: 0.01 },
                        ul: { du: 0, dv: -0.03 },
                        mr: { du: 0.02, dv: 0.01 },
                        ll: { du: 0, dv: 0.07 },
                        llL: { du: -0.02, dv: 0.04 },
                        llR: { du: 0.02, dv: 0.04 },
                      })
                    }
                    className="rounded-lg border border-slate-200 bg-slate-50 px-2 py-1.5 text-slate-700 hover:border-indigo-300 hover:bg-indigo-50/40 text-center font-medium cursor-pointer"
                  >
                    大张口下颌 (a)
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      edgeChangeRef.current({
                        ul: { du: 0, dv: -0.02 },
                        ll: { du: 0, dv: -0.05 },
                      })
                    }
                    className="rounded-lg border border-slate-200 bg-slate-50 px-2 py-1.5 text-slate-700 hover:border-indigo-300 hover:bg-indigo-50/40 text-center font-medium cursor-pointer"
                  >
                    唇齿咬合 (f/v)
                  </button>
                </div>
              </div>

              {/* 8 Canonical Points Sliders */}
              <div className="rounded-lg border border-slate-200 bg-slate-50/50 p-2.5 space-y-2">
                <div className="flex items-center justify-between text-[10px] font-medium text-slate-500">
                  <span>8点闭环微调 (归一化嘴宽 ±0.20，实时生效)：</span>
                  {onOpenFullscreenAnchorEditor && (
                    <button
                      type="button"
                      disabled={isLive}
                      onClick={() => {
                        flushPendingStore();
                        skipUnmountPreviewResetRef.current = true;
                        onOpenFullscreenAnchorEditor(selectedEntry.id);
                      }}
                      className="text-indigo-600 hover:text-indigo-700 font-semibold cursor-pointer underline underline-offset-2"
                    >
                      打开全屏交互式拖拽画布 &rarr;
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {VISEME_EDGE_ANCHOR_KEYS.map((k) => {
                    const pt = selectedEntry.edgeAnchors?.[k];
                    const du = pt?.du ?? 0;
                    const dv = pt?.dv ?? 0;
                    const isDirty = Math.abs(du) >= 0.002 || Math.abs(dv) >= 0.002;
                    return (
                      <div
                        key={k}
                        className={`rounded-lg border p-1.5 text-[10.5px] transition-colors ${
                          isDirty
                            ? 'border-teal-300 bg-white shadow-2xs'
                            : 'border-slate-200/80 bg-white/70'
                        }`}
                      >
                        <div className="flex items-center justify-between font-medium">
                          <span className="text-slate-800">{VISEME_EDGE_ANCHOR_LABELS[k]}</span>
                          <span className="font-mono text-[9.5px] text-slate-400">{k}</span>
                        </div>
                        <div className="mt-1 space-y-1">
                          <div className="flex items-center justify-between text-[10px]">
                            <span className="text-slate-500">水平 du</span>
                            <span className="font-mono text-[9px] text-slate-700">
                              {du > 0 ? `+${du.toFixed(2)}` : du.toFixed(2)}
                            </span>
                          </div>
                          <input
                            type="range"
                            min={-0.2}
                            max={0.2}
                            step={0.01}
                            value={du}
                            onChange={(e) => {
                              const nextDu = Number(e.target.value);
                              const cur = selectedEntry.edgeAnchors ?? {};
                              edgeChangeRef.current({
                                ...cur,
                                [k]: { du: nextDu, dv },
                              });
                            }}
                            className="h-1 w-full accent-teal-600 cursor-pointer"
                          />
                          <div className="flex items-center justify-between text-[10px]">
                            <span className="text-slate-500">垂直 dv</span>
                            <span className="font-mono text-[9px] text-slate-700">
                              {dv > 0 ? `+${dv.toFixed(2)}` : dv.toFixed(2)}
                            </span>
                          </div>
                          <input
                            type="range"
                            min={-0.2}
                            max={0.2}
                            step={0.01}
                            value={dv}
                            onChange={(e) => {
                              const nextDv = Number(e.target.value);
                              const cur = selectedEntry.edgeAnchors ?? {};
                              edgeChangeRef.current({
                                ...cur,
                                [k]: { du, dv: nextDv },
                              });
                            }}
                            className="h-1 w-full accent-teal-600 cursor-pointer"
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {inspectorTab === 'timing' && (
            <div className="space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-1.5 rounded-lg border border-amber-200/80 bg-amber-50/60 px-2.5 py-1.5 text-[10.5px] text-amber-900">
                <span>
                  <strong>动力学与形态微调</strong>：控制发音峰值停留时间、连音过渡速率、下颌开口倍率与嘴角微扬
                </span>
                <button
                  type="button"
                  onClick={() =>
                    handleUpdateSelected({
                      holdRatio: 0.35,
                      transitionRatio: 0.40,
                      minDurationMs: 0,
                      cornerLift: 0,
                      jawDrop: 1.0,
                      tongueRetract: 0,
                    })
                  }
                  className="rounded border border-amber-300 bg-white px-1.5 py-0.5 text-[10px] font-medium text-amber-800 hover:bg-amber-100 cursor-pointer whitespace-nowrap"
                >
                  重置微调
                </button>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-3">
                <ParamSlider
                  id="ph-hold-ratio"
                  label="持阻平台期 Hold Ratio"
                  value={selectedEntry.holdRatio ?? 0.35}
                  min={0.05}
                  max={0.85}
                  step={0.02}
                  format={(v) => `${Math.round(v * 100)}%`}
                  accent="accent-amber-600"
                  hint="发音峰值停留时长占比：塞音及核心元音建议 50%~75%"
                  onChange={(v) => handleUpdateSelected({ holdRatio: v })}
                />
                <ParamSlider
                  id="ph-transition-ratio"
                  label="过渡速率 Blend Speed"
                  value={selectedEntry.transitionRatio ?? 0.40}
                  min={0.10}
                  max={0.90}
                  step={0.02}
                  format={(v) => `${Math.round(v * 100)}%`}
                  accent="accent-amber-600"
                  hint="与相邻音素混合切入时长：低值利落爆发，高值连音平滑"
                  onChange={(v) => handleUpdateSelected({ transitionRatio: v })}
                />
                <ParamSlider
                  id="ph-min-duration"
                  label="保底物理时长 Min Duration"
                  value={selectedEntry.minDurationMs ?? 0}
                  min={0}
                  max={250}
                  step={5}
                  format={(v) => `${v}ms`}
                  accent="accent-amber-600"
                  hint="该音素在音节中的物理最低毫秒下限，防止急速语速下吞音"
                  onChange={(v) => handleUpdateSelected({ minDurationMs: v })}
                />
                <ParamSlider
                  id="ph-jaw-drop"
                  label="下颌张合倍率 Jaw Drop"
                  value={selectedEntry.jawDrop ?? 1.0}
                  min={0.5}
                  max={1.5}
                  step={0.02}
                  format={(v) => `${v.toFixed(2)}x`}
                  accent="accent-purple-600"
                  hint="下颌垂直下沉幅度倍率：宽开元音可设 1.15~1.25x"
                  onChange={(v) => handleUpdateSelected({ jawDrop: v })}
                />
                <ParamSlider
                  id="ph-corner-lift"
                  label="口角微抬 Corner Lift"
                  value={selectedEntry.cornerLift ?? 0}
                  min={-0.5}
                  max={0.5}
                  step={0.02}
                  format={(v) => (v > 0 ? `+${v.toFixed(2)}` : v.toFixed(2))}
                  accent="accent-purple-600"
                  hint="口角微抬微调：+0.2 自然微笑舒展，-0.1 适度下坠"
                  onChange={(v) => handleUpdateSelected({ cornerLift: v })}
                />
                <ParamSlider
                  id="ph-tongue-retract"
                  label="舌根深缩 Tongue Retract"
                  value={selectedEntry.tongueRetract ?? 0}
                  min={0}
                  max={1}
                  step={0.02}
                  accent="accent-rose-600"
                  hint="后低元音 a/ang/o/u 舌根向咽壁收缩度"
                  onChange={(v) => handleUpdateSelected({ tongueRetract: v })}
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
                onClick={() => void handleCopyAiPrompt()}
                className="inline-flex items-center gap-1.5 rounded-lg border border-purple-300 bg-purple-50 px-3 py-1.5 text-xs font-semibold text-purple-700 hover:bg-purple-100 cursor-pointer shadow-xs"
              >
                {copiedAiPrompt ? (
                  <Check className="h-3.5 w-3.5 text-emerald-600" />
                ) : (
                  <Sparkles className="h-3.5 w-3.5 text-purple-600" />
                )}
                {copiedAiPrompt ? '已复制 AI 调优 Prompt' : '一键复制 AI 调优 Prompt'}
              </button>
              <button
                type="button"
                onClick={() => void handleCopyJson()}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                {copiedJson ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
                {copiedJson ? '已复制 JSON' : '复制 JSON'}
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
