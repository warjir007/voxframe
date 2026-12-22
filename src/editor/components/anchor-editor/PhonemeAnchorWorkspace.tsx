/**
 * Dedicated Fullscreen Phoneme Mouth-Anchor Sculpting & Testing Workspace.
 * Shown inside AnchorEditorPanel whenever mouthEdgeEditMode === 'phoneme',
 * replacing generic organ-landmark tabs with a focused phoneme test bar,
 * sentence phoneme switcher, lip-edge contour sculpting, reused D-pad/fade controls,
 * and live phoneme mouth/tongue sliders.
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Crosshair,
  FlipHorizontal2,
  Play,
  Plus,
  RotateCcw,
  Search,
  Sparkles,
  Square,
  Trash2,
  Volume2,
} from 'lucide-react';
import {
  clampVisemeEdgeAnchors,
  countDirtyVisemeEdgeAnchors,
  findMirrorExtraEdgeAnchor,
  MAX_VISEME_EXTRA_EDGE_ANCHORS,
  suggestNextVisemeExtraT,
  VISEME_EDGE_ANCHOR_KEYS,
  VISEME_EDGE_ANCHOR_LABELS,
} from '../../../core/anchorStorage';
import {
  getOrCreateLanguageLibrary,
  PHONEME_LANGUAGE_META,
  suggestUniquePhonemeId,
  type PhonemeEntry,
  type PhonemeLanguageCode,
} from '../../../core/phoneme';
import type {
  VisemeEdgeAnchors,
  VisemeEdgeRim,
  VisemeExtraEdgeAnchor,
} from '../../../core/types';
import {
  analyzeSentencePhonemes,
  setPreviewPhonemeEdgeAnchors,
  type SentencePhonemeToken,
} from '../../../player/api/phonemeVisemes';
import {
  updateSharedPhonemeEdgeAnchors,
  updateSharedPhonemeEntry,
  useSharedPhonemeLibrary,
} from '../../hooks/useSharedPhonemeLibrary';
import { AnchorFadeStrip } from './AnchorFadeStrip';
import { AnchorNudgePad } from './AnchorNudgePad';
import { CollapsibleSection, SliderRow } from './shared';
import type { AnchorEditorRegionProps } from './types';

export const PhonemeAnchorWorkspace: React.FC<AnchorEditorRegionProps> = (props) => {
  const {
    onFocusMouthZoom,
    onPushUndoSnapshot,
    oralDebugActive,
    onSetOralDebugActive,
    onSetOralDebugAutoCycle,
    onSetOralDebugParams,
    isLive,
    isPlayingGeneratedAudio,
    onPlayStopSampleVoice,
    onSpeakPhonemeTestText,
    onStopPhonemeTestAudio,
    onResetSelectedAnchorToOrigin,
  } = props;

  const {
    store,
    activeLang,
    activeLibrary,
    selectedEntry,
    selectedEdgeTarget,
    setSelectedEdgeTarget,
    edgeSymmetry,
    setEdgeSymmetry,
    edgeAddMode,
    setEdgeAddMode,
    testSentence,
    setTestSentence,
    setSelectedId,
    commitStore,
    flushStore,
  } = useSharedPhonemeLibrary();

  const curLangMeta = useMemo(
    () => PHONEME_LANGUAGE_META.find((l) => l.code === activeLang) ?? PHONEME_LANGUAGE_META[0],
    [activeLang]
  );

  const effectiveSentence = testSentence.trim().length > 0 ? testSentence : curLangMeta.sampleText;

  const sentenceAnalysis = useMemo(
    () => analyzeSentencePhonemes(effectiveSentence, activeLibrary),
    [effectiveSentence, activeLibrary]
  );

  const [libraryQuery, setLibraryQuery] = useState('');
  const [activeSeqIndex, setActiveSeqIndex] = useState<number | null>(null);
  const [isPlayingSeq, setIsPlayingSeq] = useState(false);
  const seqTimerRef = useRef<number | null>(null);
  const activeTokenBtnRef = useRef<HTMLButtonElement | null>(null);

  const syncEntryToStage = useCallback(
    (entry: PhonemeEntry) => {
      setPreviewPhonemeEdgeAnchors(entry.edgeAnchors ?? null, true);
      if (!isLive) {
        onSetOralDebugActive(true);
        onSetOralDebugAutoCycle(false);
        const effOpenness = Math.min(1, entry.openness * (entry.jawDrop ?? 1.0));
        const effSpread = Math.max(-1.25, Math.min(1.25, entry.spread + (entry.cornerLift ?? 0) * 0.30));
        const retract = entry.tongueRetract ?? 0;
        onSetOralDebugParams({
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
      }
    },
    [isLive, onSetOralDebugActive, onSetOralDebugAutoCycle, onSetOralDebugParams]
  );

  const stopPhonemeSequence = useCallback(() => {
    if (seqTimerRef.current !== null) {
      window.clearTimeout(seqTimerRef.current);
      seqTimerRef.current = null;
    }
    setIsPlayingSeq(false);
  }, []);

  useEffect(() => {
    return () => {
      if (seqTimerRef.current !== null) {
        window.clearTimeout(seqTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (isPlayingSeq && activeTokenBtnRef.current) {
      activeTokenBtnRef.current.scrollIntoView({
        behavior: 'smooth',
        inline: 'center',
        block: 'nearest',
      });
    }
  }, [activeSeqIndex, isPlayingSeq]);

  // Sequence loop testing tokens in the sentence (or full library if sentence has no tokens)
  useEffect(() => {
    if (!isPlayingSeq) return;
    const tokens = sentenceAnalysis.tokens;
    if (tokens.length === 0) {
      stopPhonemeSequence();
      return;
    }

    const cur = activeSeqIndex ?? 0;
    const token = tokens[cur];
    if (!token) {
      stopPhonemeSequence();
      return;
    }

    if (!isLive) {
      const matched = token.matchedEntryId
        ? activeLibrary.phonemes.find((e) => e.id === token.matchedEntryId)
        : undefined;
      setPreviewPhonemeEdgeAnchors(matched?.edgeAnchors ?? null, true);
      if (matched) {
        setSelectedId(matched.id);
      }
      onSetOralDebugActive(true);
      onSetOralDebugAutoCycle(false);
      onSetOralDebugParams({ ...token.pose });
    }

    seqTimerRef.current = window.setTimeout(() => {
      if (cur + 1 < tokens.length) {
        setActiveSeqIndex(cur + 1);
      } else {
        setIsPlayingSeq(false);
      }
    }, 340);

    return () => {
      if (seqTimerRef.current !== null) {
        window.clearTimeout(seqTimerRef.current);
        seqTimerRef.current = null;
      }
    };
  }, [
    isPlayingSeq,
    activeSeqIndex,
    sentenceAnalysis.tokens,
    activeLibrary.phonemes,
    isLive,
    setSelectedId,
    onSetOralDebugActive,
    onSetOralDebugAutoCycle,
    onSetOralDebugParams,
    stopPhonemeSequence,
  ]);

  const handleToggleSequenceTest = () => {
    if (isLive || sentenceAnalysis.tokens.length === 0) return;
    if (isPlayingSeq) {
      stopPhonemeSequence();
      if (selectedEntry) syncEntryToStage(selectedEntry);
      return;
    }
    setActiveSeqIndex(0);
    setIsPlayingSeq(true);
  };

  const handleSpeakCurrentPhoneme = () => {
    flushStore();
    if (isPlayingGeneratedAudio) {
      onStopPhonemeTestAudio?.();
      if (!onStopPhonemeTestAudio) onPlayStopSampleVoice();
      return;
    }
    const text =
      selectedEntry && selectedEntry.examples.length > 0
        ? selectedEntry.examples.join('，')
        : effectiveSentence;
    if (onSpeakPhonemeTestText) {
      onSpeakPhonemeTestText(text);
    } else {
      onPlayStopSampleVoice();
    }
  };

  const handleSpeakSentenceTest = () => {
    flushStore();
    if (isPlayingGeneratedAudio) {
      onStopPhonemeTestAudio?.();
      if (!onStopPhonemeTestAudio) onPlayStopSampleVoice();
      return;
    }
    if (onSpeakPhonemeTestText) {
      onSpeakPhonemeTestText(effectiveSentence);
    } else {
      onPlayStopSampleVoice();
    }
  };

  const handleTapSentenceToken = (tok: SentencePhonemeToken) => {
    stopPhonemeSequence();
    setActiveSeqIndex(tok.index);
    const matched = tok.matchedEntryId
      ? activeLibrary.phonemes.find((e) => e.id === tok.matchedEntryId)
      : undefined;
    if (matched) {
      setSelectedId(matched.id);
    }
    if (!isLive) {
      setPreviewPhonemeEdgeAnchors(matched?.edgeAnchors ?? null, true);
      onSetOralDebugActive(true);
      onSetOralDebugAutoCycle(false);
      onSetOralDebugParams({ ...tok.pose });
    }
  };

  const handleCreateEntryFromSentenceToken = (tok: SentencePhonemeToken) => {
    stopPhonemeSequence();
    onPushUndoSnapshot?.();
    const sym = tok.symbol.trim() || tok.key.trim() || 'PH';
    const id = suggestUniquePhonemeId(activeLibrary.phonemes, tok.key || sym);
    const isVowel = tok.role === 'final' || tok.pose.openness >= 0.38;
    const created: PhonemeEntry = {
      id,
      symbol: sym,
      ipa: tok.ipa || `/${tok.key.toLowerCase()}/`,
      label: `${tok.sourceToken}${tok.pinyin ? ` (${tok.pinyin})` : ''} · 自定义`,
      category: isVowel ? 'vowel' : 'consonant',
      prestonBlair: tok.prestonBlair,
      examples: tok.sourceToken ? [tok.sourceToken] : [],
      aliases: tok.key ? [tok.key.toLowerCase()] : [sym.toLowerCase()],
      weight: isVowel ? 1.0 : 0.45,
      openness: tok.pose.openness,
      spread: tok.pose.spread,
      roundness: tok.pose.roundness,
      lipPress: tok.pose.lipPress,
      labiodental: tok.pose.labiodental,
      tongueLift: tok.pose.tongueLift,
      tongueCurl: tok.pose.tongueCurl,
      tongueBlade: tok.pose.tongueBlade,
      tongueProtrusion: tok.pose.tongueProtrusion,
      sourcePreset: 'custom',
    };
    const nextStore = {
      ...store,
      activeLanguage: activeLibrary.language,
      languages: {
        ...store.languages,
        [activeLibrary.language]: {
          ...activeLibrary,
          updatedAt: new Date().toISOString(),
          phonemes: [...activeLibrary.phonemes, created],
        },
      },
    };
    commitStore(nextStore, { immediate: true, selectedId: created.id });
    syncEntryToStage(created);
  };

  const handleSelectLanguage = (code: PhonemeLanguageCode) => {
    stopPhonemeSequence();
    const lib = getOrCreateLanguageLibrary(store, code);
    const first = lib.phonemes[0];
    commitStore(
      {
        ...store,
        activeLanguage: code,
        languages: {
          ...store.languages,
          [code]: lib,
        },
      },
      { immediate: true, selectedId: first?.id ?? '' }
    );
    if (first) syncEntryToStage(first);
    setActiveSeqIndex(null);
  };

  const filteredPhonemes = useMemo(() => {
    const q = libraryQuery.trim().toLowerCase();
    if (!q) return activeLibrary.phonemes;
    return activeLibrary.phonemes.filter(
      (p) =>
        p.symbol.toLowerCase().includes(q) ||
        p.id.toLowerCase().includes(q) ||
        p.ipa.toLowerCase().includes(q) ||
        p.label.toLowerCase().includes(q)
    );
  }, [activeLibrary.phonemes, libraryQuery]);

  const activeToken =
    activeSeqIndex !== null ? (sentenceAnalysis.tokens[activeSeqIndex] ?? null) : null;

  if (!selectedEntry) {
    return (
      <div className="rounded-xl border border-white/10 bg-slate-950/60 p-4 text-center text-xs text-slate-400">
        当前音素库为空，请先在「口齿与舌位」中添加或恢复默认音素。
      </div>
    );
  }

  const phEntry = selectedEntry;
  const phEdges = phEntry.edgeAnchors;
  const phExtraList = phEdges?.extraPoints ?? [];
  const phDirtyEdgeCount = countDirtyVisemeEdgeAnchors(phEdges);
  const phSelectedExtraPt =
    selectedEdgeTarget.kind === 'extra'
      ? phExtraList.find((p) => p.id === selectedEdgeTarget.id)
      : undefined;
  const phCanAddMore = phExtraList.length < MAX_VISEME_EXTRA_EDGE_ANCHORS;

  const updatePhonemeField = (patch: Partial<PhonemeEntry>, recordUndo = false) => {
    if (recordUndo) onPushUndoSnapshot?.();
    const updated = updateSharedPhonemeEntry(phEntry.id, patch, false);
    if (updated) syncEntryToStage(updated);
  };

  const commitPhonemeEdges = (nextEdges: VisemeEdgeAnchors | undefined) => {
    const updated = updateSharedPhonemeEdgeAnchors(phEntry.id, nextEdges, false);
    if (updated) syncEntryToStage(updated);
  };

  const addPhExtraEdgeAnchor = (rim: VisemeEdgeRim) => {
    if (!phCanAddMore) return;
    onPushUndoSnapshot?.();
    const t = suggestNextVisemeExtraT(phExtraList, rim);
    const id = `ea_${rim === 'upper' ? 'u' : 'l'}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`;
    const nextPt: VisemeExtraEdgeAnchor = { id, rim, t, du: 0, dv: 0 };
    const nextList = [...phExtraList, nextPt];
    if (
      edgeSymmetry &&
      Math.abs(t - 0.5) >= 0.04 &&
      nextList.length < MAX_VISEME_EXTRA_EDGE_ANCHORS &&
      !findMirrorExtraEdgeAnchor(nextList, nextPt)
    ) {
      const mt = Math.round((1 - t) * 1000) / 1000;
      const mId = `ea_${rim === 'upper' ? 'u' : 'l'}_${Date.now().toString(36)}m_${Math.random().toString(36).slice(2, 4)}`;
      nextList.push({ id: mId, rim, t: mt, du: 0, dv: 0 });
    }
    commitPhonemeEdges(
      clampVisemeEdgeAnchors({
        ...(phEdges ?? {}),
        extraPoints: nextList,
      })
    );
    setSelectedEdgeTarget({ kind: 'extra', id });
  };

  const removePhSelectedExtraPoint = () => {
    if (!phSelectedExtraPt) return;
    onPushUndoSnapshot?.();
    const mirrorPt = edgeSymmetry
      ? findMirrorExtraEdgeAnchor(phExtraList, phSelectedExtraPt)
      : undefined;
    const filtered = phExtraList.filter(
      (pt) => pt.id !== phSelectedExtraPt.id && (!mirrorPt || pt.id !== mirrorPt.id)
    );
    commitPhonemeEdges(
      clampVisemeEdgeAnchors({
        ...(phEdges ?? {}),
        extraPoints: filtered,
      })
    );
    setSelectedEdgeTarget({ kind: 'canon', key: 'ul' });
  };

  return (
    <div className="space-y-2.5">
      {/* 1) Prominent Phoneme Test Strip */}
      <div className="rounded-xl border border-indigo-400/45 bg-gradient-to-br from-indigo-950/75 to-slate-950/85 p-2.5 space-y-2 shadow-inner">
        <div className="flex flex-wrap items-center justify-between gap-1.5">
          <div className="flex items-center gap-1.5 min-w-0">
            <span className="inline-flex h-6 min-w-[28px] items-center justify-center rounded-md bg-teal-400 px-1.5 font-mono text-xs font-extrabold text-slate-950 shrink-0">
              {phEntry.symbol}
            </span>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <span className="text-[11.5px] font-bold text-white truncate">
                  {phEntry.label}
                </span>
                {phEntry.ipa && (
                  <span className="font-mono text-[10px] text-teal-300 shrink-0">
                    {phEntry.ipa}
                  </span>
                )}
              </div>
              <div className="text-[10px] text-slate-400 truncate">
                {curLangMeta.label} · 左侧画布直接拖拽唇边点，实时生效于口型引擎
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={onFocusMouthZoom}
            title="居中放大对焦嘴部 (G)"
            className="inline-flex min-h-[32px] items-center gap-1 rounded-lg bg-white/10 px-2 text-[10.5px] font-semibold text-slate-200 hover:bg-white/20 cursor-pointer shrink-0"
          >
            <Crosshair className="h-3.5 w-3.5 text-sky-300" />
            对焦嘴部
          </button>
        </div>

        {/* Dedicated Phoneme Test Buttons Row */}
        <div className="grid grid-cols-3 gap-1.5">
          <button
            type="button"
            onClick={() => {
              stopPhonemeSequence();
              const nextActive = !oralDebugActive;
              onSetOralDebugActive(nextActive);
              if (nextActive) syncEntryToStage(phEntry);
            }}
            aria-pressed={oralDebugActive}
            title="在左侧主画布锁定并预览当前音素的真人口型与锚点变形"
            className={`inline-flex min-h-[36px] items-center justify-center gap-1 rounded-lg px-2 py-1 text-[11px] font-semibold cursor-pointer transition-colors ${
              oralDebugActive
                ? 'bg-emerald-400 text-slate-950 font-bold shadow-sm'
                : 'bg-white/10 text-emerald-200 hover:bg-emerald-500/20'
            }`}
          >
            <Sparkles className="h-3.5 w-3.5 shrink-0" />
            <span className="truncate">{oralDebugActive ? '音素口型锁定中' : '测试音素口型'}</span>
          </button>

          <button
            type="button"
            disabled={isLive}
            onClick={handleSpeakCurrentPhoneme}
            title="用数字人语音朗读本音素例词，实时检验调整后的唇形与过渡效果"
            className={`inline-flex min-h-[36px] items-center justify-center gap-1 rounded-lg px-2 py-1 text-[11px] font-semibold cursor-pointer disabled:opacity-40 transition-colors ${
              isPlayingGeneratedAudio
                ? 'bg-rose-500 text-white hover:bg-rose-600'
                : 'bg-sky-500 text-white hover:bg-sky-400 shadow-sm'
            }`}
          >
            {isPlayingGeneratedAudio ? (
              <Square className="h-3 w-3 fill-current shrink-0" />
            ) : (
              <Volume2 className="h-3.5 w-3.5 shrink-0" />
            )}
            <span className="truncate">
              {isPlayingGeneratedAudio ? '停止测试' : '语音测试本音'}
            </span>
          </button>

          <button
            type="button"
            disabled={isLive || sentenceAnalysis.tokens.length === 0}
            onClick={handleToggleSequenceTest}
            title="按句内音素顺序逐个连播，对比观察各音素真人口型变化"
            className={`inline-flex min-h-[36px] items-center justify-center gap-1 rounded-lg px-2 py-1 text-[11px] font-semibold cursor-pointer disabled:opacity-40 transition-colors ${
              isPlayingSeq
                ? 'bg-amber-400 text-slate-950 font-bold'
                : 'bg-indigo-500 text-white hover:bg-indigo-400 shadow-sm'
            }`}
          >
            {isPlayingSeq ? (
              <Square className="h-3 w-3 fill-current shrink-0" />
            ) : (
              <Play className="h-3.5 w-3.5 fill-current shrink-0" />
            )}
            <span className="truncate">{isPlayingSeq ? '停止连播' : '音素序列测试'}</span>
          </button>
        </div>

        {/* Inline Sentence Phoneme Test Bar */}
        <div className="rounded-lg border border-white/10 bg-slate-950/70 p-2 space-y-1.5">
          <div className="flex items-center gap-1.5">
            <input
              type="text"
              value={effectiveSentence}
              onChange={(e) => setTestSentence(e.target.value)}
              placeholder="输入测试句子，实时拆解为音素逐个微调..."
              aria-label="全屏音素测试句子"
              className="min-w-0 flex-1 rounded-md border border-white/15 bg-white/5 px-2 py-1 text-[11px] text-white placeholder:text-slate-500 focus:border-sky-400 focus:outline-none"
            />
            <button
              type="button"
              disabled={isLive || !effectiveSentence.trim()}
              onClick={handleSpeakSentenceTest}
              title="朗读当前整句并观察所有音素锚点效果"
              className="inline-flex min-h-[28px] shrink-0 items-center gap-1 rounded-md bg-white/10 px-2 text-[10.5px] font-semibold text-sky-200 hover:bg-sky-500/25 disabled:opacity-40 cursor-pointer"
            >
              <Volume2 className="h-3 w-3" />
              朗读测试句
            </button>
          </div>

          {sentenceAnalysis.tokens.length > 0 && (
            <div className="anchor-editor-scroll flex items-center gap-1 overflow-x-auto pb-1">
              {sentenceAnalysis.tokens.map((tok) => {
                const isActSeq = activeSeqIndex === tok.index;
                const isMatchedCurrent = tok.matchedEntryId === phEntry.id;
                const dirty = tok.matchedEntryId
                  ? countDirtyVisemeEdgeAnchors(
                      activeLibrary.phonemes.find((e) => e.id === tok.matchedEntryId)?.edgeAnchors
                    )
                  : 0;
                return (
                  <button
                    key={`${tok.index}-${tok.key}`}
                    ref={isActSeq ? activeTokenBtnRef : undefined}
                    type="button"
                    onClick={() => handleTapSentenceToken(tok)}
                    title={`${tok.sourceToken}${tok.pinyin ? ` (${tok.pinyin})` : ''} · ${tok.symbol}`}
                    className={`shrink-0 rounded-md border px-2 py-1 text-left cursor-pointer transition-colors ${
                      isActSeq || isMatchedCurrent
                        ? 'border-teal-300 bg-teal-400 text-slate-950 font-bold'
                        : dirty > 0
                          ? 'border-teal-500/50 bg-teal-950/60 text-teal-100 hover:bg-teal-900/60'
                          : 'border-white/10 bg-white/5 text-slate-200 hover:bg-white/15'
                    }`}
                  >
                    <div className="flex items-center gap-1 text-[10.5px] leading-none">
                      <span>{tok.symbol}</span>
                      {dirty > 0 && (
                        <span
                          className={`rounded px-1 py-0.5 text-[8.5px] font-mono leading-none ${
                            isActSeq || isMatchedCurrent
                              ? 'bg-slate-950/20 text-slate-950'
                              : 'bg-teal-500/30 text-teal-200'
                          }`}
                        >
                          锚{dirty}
                        </span>
                      )}
                    </div>
                    <div
                      className={`mt-0.5 text-[9px] leading-none ${
                        isActSeq || isMatchedCurrent ? 'text-slate-900/80' : 'text-slate-400'
                      }`}
                    >
                      {tok.sourceToken}
                    </div>
                  </button>
                );
              })}
            </div>
          )}

          {activeToken && !activeToken.matchedEntryId && (
            <div className="flex items-center justify-between gap-2 rounded-md border border-amber-400/35 bg-amber-950/35 px-2 py-1 text-[10.5px] text-amber-100">
              <span>
                「{activeToken.sourceToken}」音素 ({activeToken.symbol}) 尚未建立独立条目
              </span>
              <button
                type="button"
                onClick={() => handleCreateEntryFromSentenceToken(activeToken)}
                className="inline-flex shrink-0 items-center gap-1 rounded bg-emerald-500 px-2 py-0.5 text-[10px] font-bold text-slate-950 hover:bg-emerald-400 cursor-pointer"
              >
                <Plus className="h-3 w-3" />
                建为音素并调锚点
              </button>
            </div>
          )}
        </div>
      </div>

      {/* 2) Lip-Edge Contour Points Selector & Actions */}
      <div className="rounded-xl border border-teal-400/40 bg-slate-950/60 p-2.5 space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-1.5">
          <span className="text-[11px] font-bold text-teal-200">
            唇边口型锚点
            {phDirtyEdgeCount > 0 && (
              <span className="ml-1 font-mono text-[10px] text-teal-300">
                (已调 {phDirtyEdgeCount})
              </span>
            )}
          </span>
          <div className="flex flex-wrap items-center gap-1">
            <button
              type="button"
              disabled={!phCanAddMore}
              onClick={() => addPhExtraEdgeAnchor('upper')}
              title="在上唇缘追加一个可调锚点"
              className="inline-flex min-h-[28px] items-center gap-0.5 rounded-md bg-sky-500/20 px-2 text-[10.5px] font-medium text-sky-200 hover:bg-sky-500/30 disabled:opacity-40 cursor-pointer"
            >
              <Plus className="h-3 w-3" />
              上唇点
            </button>
            <button
              type="button"
              disabled={!phCanAddMore}
              onClick={() => addPhExtraEdgeAnchor('lower')}
              title="在下唇缘追加一个可调锚点"
              className="inline-flex min-h-[28px] items-center gap-0.5 rounded-md bg-pink-500/20 px-2 text-[10.5px] font-medium text-pink-200 hover:bg-pink-500/30 disabled:opacity-40 cursor-pointer"
            >
              <Plus className="h-3 w-3" />
              下唇点
            </button>
            <button
              type="button"
              onClick={() => setEdgeAddMode(!edgeAddMode)}
              aria-pressed={edgeAddMode}
              title="开启后直接点击左图唇缘轮廓即可加点"
              className={`inline-flex min-h-[28px] items-center gap-1 rounded-md px-2 text-[10.5px] font-semibold cursor-pointer ${
                edgeAddMode
                  ? 'bg-sky-500 text-white'
                  : 'bg-white/10 text-sky-200 hover:bg-sky-500/20'
              }`}
            >
              {edgeAddMode ? '点线加点中' : '画布加点'}
            </button>
            <button
              type="button"
              onClick={() => setEdgeSymmetry(!edgeSymmetry)}
              aria-pressed={edgeSymmetry}
              className={`inline-flex min-h-[28px] items-center gap-1 rounded-md px-2 text-[10.5px] font-semibold cursor-pointer ${
                edgeSymmetry
                  ? 'bg-indigo-500 text-white'
                  : 'bg-white/10 text-slate-300'
              }`}
            >
              <FlipHorizontal2 className="h-3 w-3" />
              对称
            </button>
            {phSelectedExtraPt && (
              <button
                type="button"
                onClick={removePhSelectedExtraPoint}
                title="删除当前选中的加点"
                className="inline-flex min-h-[28px] items-center gap-0.5 rounded-md bg-rose-500/20 px-2 text-[10.5px] font-medium text-rose-200 hover:bg-rose-500/30 cursor-pointer"
              >
                <Trash2 className="h-3 w-3" />
                删点
              </button>
            )}
            {phDirtyEdgeCount > 0 && (
              <button
                type="button"
                onClick={() => {
                  onPushUndoSnapshot?.();
                  commitPhonemeEdges(undefined);
                }}
                title="清空当前音素的全部唇边锚点偏移"
                className="inline-flex min-h-[28px] items-center gap-1 rounded-md bg-amber-500/20 px-2 text-[10.5px] font-medium text-amber-200 hover:bg-amber-500/30 cursor-pointer"
              >
                <RotateCcw className="h-3 w-3" />
                重置全部点
              </button>
            )}
          </div>
        </div>

        <div className="flex flex-wrap gap-1">
          {VISEME_EDGE_ANCHOR_KEYS.map((key) => {
            const off = phEdges?.[key];
            const hasOff = Boolean(
              off && (Math.abs(off.du) >= 0.002 || Math.abs(off.dv) >= 0.002)
            );
            const isSel =
              selectedEdgeTarget.kind === 'canon' && selectedEdgeTarget.key === key;
            return (
              <button
                key={key}
                type="button"
                onClick={() => setSelectedEdgeTarget({ kind: 'canon', key })}
                className={`rounded-md px-2 py-1 text-[10.5px] font-medium cursor-pointer transition-colors ${
                  isSel
                    ? 'bg-teal-400 text-slate-950 font-bold'
                    : hasOff
                      ? 'bg-teal-500/25 text-teal-100 ring-1 ring-teal-400/50'
                      : 'bg-white/10 text-slate-300 hover:bg-white/15'
                }`}
              >
                {VISEME_EDGE_ANCHOR_LABELS[key]}
                {hasOff ? ' •' : ''}
              </button>
            );
          })}
          {phExtraList.map((pt) => {
            const hasOff = Math.abs(pt.du) >= 0.002 || Math.abs(pt.dv) >= 0.002;
            const isSel =
              selectedEdgeTarget.kind === 'extra' && selectedEdgeTarget.id === pt.id;
            return (
              <button
                key={pt.id}
                type="button"
                onClick={() => setSelectedEdgeTarget({ kind: 'extra', id: pt.id })}
                className={`rounded-md px-2 py-1 text-[10.5px] font-medium cursor-pointer transition-colors ${
                  isSel
                    ? 'bg-sky-400 text-slate-950 font-bold'
                    : hasOff
                      ? 'bg-sky-500/25 text-sky-100 ring-1 ring-sky-400/50'
                      : 'bg-white/10 text-sky-200/80 hover:bg-white/15'
                }`}
              >
                {pt.rim === 'upper' ? '上' : '下'}·{Math.round(pt.t * 100)}%
                {hasOff ? ' •' : ''}
              </button>
            );
          })}
        </div>
      </div>

      {/* 3) Reused Anchor Workbench Precision D-Pad, Step Selector & Shortcuts */}
      <AnchorNudgePad {...props} onResetSelectedAnchorToOrigin={onResetSelectedAnchorToOrigin} />

      {/* 4) Mouth & Tongue Live Parameters */}
      <CollapsibleSection
        title="音素口型与舌位参数（实时联动）"
        forceOpen
        className="rounded-xl border border-white/10 bg-slate-950/60 p-2.5"
        titleCls="text-sky-200"
      >
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          <SliderRow
            label="张口 Openness"
            value={phEntry.openness}
            min={0}
            max={1}
            step={0.01}
            onChange={(v) => updatePhonemeField({ openness: v })}
            editable
            unit="%"
            toDisplay={(v) => Math.round(v * 100)}
            fromDisplay={(n) => n / 100}
            valueCls="text-teal-300"
            sliderCls="accent-teal-400"
          />
          <SliderRow
            label="展合 Spread"
            value={phEntry.spread}
            min={-1}
            max={1}
            step={0.02}
            onChange={(v) => updatePhonemeField({ spread: v })}
            editable
            unit="%"
            toDisplay={(v) => Math.round(v * 100)}
            fromDisplay={(n) => n / 100}
            valueCls="text-teal-300"
            sliderCls="accent-teal-400"
          />
          <SliderRow
            label="圆拢 Roundness"
            value={phEntry.roundness}
            min={0}
            max={1}
            step={0.01}
            onChange={(v) => updatePhonemeField({ roundness: v })}
            editable
            unit="%"
            toDisplay={(v) => Math.round(v * 100)}
            fromDisplay={(n) => n / 100}
            valueCls="text-teal-300"
            sliderCls="accent-teal-400"
          />
          <SliderRow
            label="双唇压紧 LipPress"
            value={phEntry.lipPress}
            min={0}
            max={1}
            step={0.01}
            onChange={(v) => updatePhonemeField({ lipPress: v })}
            editable
            unit="%"
            toDisplay={(v) => Math.round(v * 100)}
            fromDisplay={(n) => n / 100}
            valueCls="text-teal-300"
            sliderCls="accent-teal-400"
          />
          <SliderRow
            label="唇齿咬合 F/V"
            value={phEntry.labiodental}
            min={0}
            max={1}
            step={0.01}
            onChange={(v) => updatePhonemeField({ labiodental: v })}
            editable
            unit="%"
            toDisplay={(v) => Math.round(v * 100)}
            fromDisplay={(n) => n / 100}
            valueCls="text-teal-300"
            sliderCls="accent-teal-400"
          />
          <SliderRow
            label="舌尖抬升 Lift"
            value={phEntry.tongueLift}
            min={0}
            max={1}
            step={0.01}
            onChange={(v) => updatePhonemeField({ tongueLift: v })}
            editable
            unit="%"
            toDisplay={(v) => Math.round(v * 100)}
            fromDisplay={(n) => n / 100}
            valueCls="text-rose-300"
            sliderCls="accent-rose-400"
          />
          <SliderRow
            label="卷舌曲度 Curl"
            value={phEntry.tongueCurl}
            min={-1}
            max={1}
            step={0.02}
            onChange={(v) => updatePhonemeField({ tongueCurl: v })}
            editable
            unit="%"
            toDisplay={(v) => Math.round(v * 100)}
            fromDisplay={(n) => n / 100}
            valueCls="text-rose-300"
            sliderCls="accent-rose-400"
          />
          <SliderRow
            label="舌面贴腭 Blade"
            value={phEntry.tongueBlade}
            min={0}
            max={1}
            step={0.01}
            onChange={(v) => updatePhonemeField({ tongueBlade: v })}
            editable
            unit="%"
            toDisplay={(v) => Math.round(v * 100)}
            fromDisplay={(n) => n / 100}
            valueCls="text-rose-300"
            sliderCls="accent-rose-400"
          />
          <SliderRow
            label="吐舌前伸 Protrusion"
            value={phEntry.tongueProtrusion}
            min={0}
            max={1}
            step={0.01}
            onChange={(v) => updatePhonemeField({ tongueProtrusion: v })}
            editable
            unit="%"
            toDisplay={(v) => Math.round(v * 100)}
            fromDisplay={(n) => n / 100}
            valueCls="text-rose-300"
            sliderCls="accent-rose-400"
            className="sm:col-span-2"
          />
        </div>
      </CollapsibleSection>

      {/* 5) Phoneme Library Quick Switcher */}
      <CollapsibleSection
        title={`音素库切换 (${activeLibrary.phonemes.length} 个)`}
        className="rounded-xl border border-white/10 bg-slate-950/60 p-2.5"
        titleCls="text-slate-200"
      >
        <div className="flex flex-wrap items-center justify-between gap-1.5">
          <div className="flex items-center gap-1 overflow-x-auto no-scrollbar">
            {PHONEME_LANGUAGE_META.map((lang) => (
              <button
                key={lang.code}
                type="button"
                onClick={() => handleSelectLanguage(lang.code)}
                className={`rounded-md px-2 py-1 text-[10.5px] font-semibold whitespace-nowrap cursor-pointer ${
                  lang.code === activeLang
                    ? 'bg-sky-500 text-white'
                    : 'bg-white/10 text-slate-300 hover:bg-white/15'
                }`}
              >
                {lang.shortLabel}
              </button>
            ))}
          </div>
          <div className="relative min-w-[120px] flex-1">
            <Search className="pointer-events-none absolute left-2 top-1/2 h-3 w-3 -translate-y-1/2 text-slate-500" />
            <input
              type="search"
              value={libraryQuery}
              onChange={(e) => setLibraryQuery(e.target.value)}
              placeholder="筛选音素..."
              className="w-full rounded-md border border-white/10 bg-white/5 pl-6 pr-2 py-1 text-[11px] text-white placeholder:text-slate-500 focus:border-sky-400 focus:outline-none"
            />
          </div>
        </div>
        <div className="anchor-editor-scroll grid max-h-[150px] grid-cols-4 gap-1 overflow-y-auto pt-1">
          {filteredPhonemes.map((p) => {
            const dirty = countDirtyVisemeEdgeAnchors(p.edgeAnchors);
            const isSel = p.id === phEntry.id;
            return (
              <button
                key={p.id}
                type="button"
                onClick={() => {
                  stopPhonemeSequence();
                  setSelectedId(p.id);
                  syncEntryToStage(p);
                }}
                className={`flex flex-col items-start rounded-md px-2 py-1 text-left cursor-pointer transition-colors ${
                  isSel
                    ? 'bg-teal-400 text-slate-950 font-bold'
                    : dirty > 0
                      ? 'bg-teal-500/20 text-teal-100 ring-1 ring-teal-400/40 hover:bg-teal-500/30'
                      : 'bg-white/10 text-slate-200 hover:bg-white/15'
                }`}
              >
                <span className="text-[11px] leading-tight truncate w-full">{p.symbol}</span>
                <span
                  className={`font-mono text-[9px] leading-tight truncate w-full ${
                    isSel ? 'text-slate-900/80' : 'text-slate-400'
                  }`}
                >
                  {dirty > 0 ? `锚${dirty}` : p.ipa || p.prestonBlair}
                </span>
              </button>
            );
          })}
        </div>
      </CollapsibleSection>

      {/* 6) Reused Clarity / Fade / Mesh Strip */}
      <AnchorFadeStrip {...props} />
    </div>
  );
};
