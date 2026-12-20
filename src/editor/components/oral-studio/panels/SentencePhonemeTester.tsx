/**
 * Interactive sentence-to-phoneme tester card for the Oral Studio.
 * Breaks any Chinese/English/Pinyin/custom-symbol sentence into its exact
 * phoneme sequence (synced with user custom overrides) and lets users tap
 * or sequence-play every phoneme directly on the real digital-human preview.
 */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown, ChevronUp, Play, Square, Volume2 } from 'lucide-react';
import type { LanguagePhonemeLibrary } from '../../../../core/phoneme';
import {
  analyzeSentencePhonemes,
  type SentencePhonemeToken,
} from '../../../../player/api/phonemeVisemes';

interface SentencePhonemeTesterProps {
  activeLibrary: LanguagePhonemeLibrary;
  defaultSampleText: string;
  isLive: boolean;
  onPreviewToken: (token: SentencePhonemeToken, stepLabel: string) => void;
  onSelectLibraryEntry?: (entryId: string) => void;
  onSpeakSampleText?: (text: string) => void;
}

const SPEED_OPTIONS = [
  { label: '慢 0.6×', ms: 460 },
  { label: '常 1×', ms: 300 },
  { label: '快 1.5×', ms: 190 },
] as const;

const ROLE_LABEL: Record<SentencePhonemeToken['role'], string> = {
  initial: '声母',
  medial: '介音',
  final: '韵母',
  coda: '韵尾',
  phoneme: '音素',
  custom: '自定义',
};

export const SentencePhonemeTester: React.FC<SentencePhonemeTesterProps> = ({
  activeLibrary,
  defaultSampleText,
  isLive,
  onPreviewToken,
  onSelectLibraryEntry,
  onSpeakSampleText,
}) => {
  const [expanded, setExpanded] = useState(true);
  const [sentence, setSentence] = useState(defaultSampleText);
  const [viewMode, setViewMode] = useState<'grouped' | 'stream'>('grouped');
  const [speedIdx, setSpeedIdx] = useState(1);
  const [activeIndex, setActiveIndex] = useState<number | null>(null);
  const [isPlayingSeq, setIsPlayingSeq] = useState(false);

  const timerRef = useRef<number | null>(null);
  const activeChipRef = useRef<HTMLButtonElement | null>(null);
  const prevLangRef = useRef(activeLibrary.language);

  // Sync default sample text smoothly when user switches language tabs
  useEffect(() => {
    if (prevLangRef.current !== activeLibrary.language) {
      prevLangRef.current = activeLibrary.language;
      setSentence(defaultSampleText);
      stopSequence();
    }
  }, [activeLibrary.language, defaultSampleText]);

  const analysis = useMemo(
    () => analyzeSentencePhonemes(sentence, activeLibrary),
    [sentence, activeLibrary]
  );

  const stopSequence = () => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    setIsPlayingSeq(false);
  };

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
      }
    };
  }, []);

  // Auto-scroll active phoneme chip into view during sequence playback
  useEffect(() => {
    if (isPlayingSeq && activeChipRef.current) {
      activeChipRef.current.scrollIntoView({
        behavior: 'smooth',
        inline: 'center',
        block: 'nearest',
      });
    }
  }, [activeIndex, isPlayingSeq]);

  // Sequence playback loop driving the real digital-human preview
  useEffect(() => {
    if (!isPlayingSeq || analysis.tokens.length === 0) return;

    const stepMs = SPEED_OPTIONS[speedIdx]?.ms ?? 300;
    const cur = activeIndex ?? 0;
    const token = analysis.tokens[cur];
    if (!token) {
      stopSequence();
      return;
    }

    onPreviewToken(
      token,
      `${cur + 1}/${analysis.tokens.length} · ${token.sourceToken} [${token.symbol}]`
    );

    timerRef.current = window.setTimeout(() => {
      if (cur + 1 < analysis.tokens.length) {
        setActiveIndex(cur + 1);
      } else {
        setIsPlayingSeq(false);
      }
    }, stepMs);

    return () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
        timerRef.current = null;
      }
    };
  }, [isPlayingSeq, activeIndex, speedIdx, analysis.tokens, onPreviewToken]);

  const handleTogglePlay = () => {
    if (isLive || analysis.tokens.length === 0) return;
    if (isPlayingSeq) {
      stopSequence();
      return;
    }
    setActiveIndex(0);
    setIsPlayingSeq(true);
  };

  const handleTapToken = (tok: SentencePhonemeToken) => {
    stopSequence();
    setActiveIndex(tok.index);
    onPreviewToken(tok, `${tok.sourceToken} [${tok.symbol}]${tok.ipa ? ` ${tok.ipa}` : ''}`);
    if (tok.matchedEntryId && onSelectLibraryEntry) {
      onSelectLibraryEntry(tok.matchedEntryId);
    }
  };

  const quickSamples = useMemo(() => {
    if (activeLibrary.language === 'zh-CN') {
      return [
        defaultSampleText,
        '你好世界，今天天气真好！',
        '爸爸妈妈去公园吃西瓜',
      ].filter((v, i, a) => Boolean(v) && a.indexOf(v) === i);
    }
    if (activeLibrary.language === 'en-US') {
      return [
        defaultSampleText,
        'Think about blue cheese and warm tea.',
        'Hello world, five bright voices.',
      ].filter((v, i, a) => Boolean(v) && a.indexOf(v) === i);
    }
    return [defaultSampleText, '你好 Hello Think'].filter(
      (v, i, a) => Boolean(v) && a.indexOf(v) === i
    );
  }, [activeLibrary.language, defaultSampleText]);

  const renderTokenChip = (tok: SentencePhonemeToken) => {
    const isAct = activeIndex === tok.index;
    return (
      <button
        key={`${tok.index}-${tok.key}`}
        ref={isAct ? activeChipRef : undefined}
        type="button"
        onClick={() => handleTapToken(tok)}
        title={`${tok.sourceToken}${tok.pinyin ? ` (${tok.pinyin})` : ''} · ${ROLE_LABEL[tok.role]} · PB:${tok.prestonBlair}${tok.isCustom ? ' · 自定义音素' : ''}`}
        className={`snap-start shrink-0 inline-flex min-h-[40px] sm:min-h-[34px] flex-col items-start justify-center rounded-lg border px-2 py-1 text-left transition-all cursor-pointer ${
          isAct
            ? 'border-indigo-600 bg-indigo-600 text-white shadow-xs scale-[1.03]'
            : tok.isCustom
              ? 'border-amber-300 bg-amber-50 text-amber-950 hover:border-amber-400'
              : 'border-slate-200 bg-white text-slate-800 hover:border-indigo-300 hover:bg-indigo-50/40'
        }`}
      >
        <div className="flex items-center gap-1 leading-none">
          <span className="text-[11px] font-bold">{tok.symbol}</span>
          <span
            className={`rounded px-1 py-0.5 font-mono text-[8.5px] font-bold leading-none ${
              isAct ? 'bg-white/20 text-white' : 'bg-slate-100 text-slate-600'
            }`}
          >
            {tok.prestonBlair}
          </span>
          {tok.isCustom && (
            <span
              className={`rounded px-1 py-0.5 text-[8px] font-semibold leading-none ${
                isAct ? 'bg-amber-300 text-amber-950' : 'bg-amber-200/80 text-amber-900'
              }`}
            >
              自定
            </span>
          )}
        </div>
        <div
          className={`mt-0.5 font-mono text-[9.5px] leading-none truncate max-w-[78px] ${
            isAct ? 'text-indigo-100' : 'text-slate-400'
          }`}
        >
          {tok.ipa || tok.sourceToken}
        </div>
      </button>
    );
  };

  return (
    <div className="rounded-xl border border-sky-200/90 bg-sky-50/45 overflow-hidden">
      {/* Header */}
      <button
        type="button"
        onClick={() => setExpanded((v) => !v)}
        className="flex w-full items-center justify-between gap-2 px-3 py-2.5 text-left hover:bg-sky-50 cursor-pointer"
      >
        <div className="flex flex-wrap items-center gap-1.5 min-w-0">
          <span className="text-xs font-semibold text-slate-900">句子音素测试</span>
          <span className="rounded bg-white border border-sky-200 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-sky-700">
            {analysis.tokens.length} 音素
          </span>
          {analysis.customHitCount > 0 && (
            <span className="rounded bg-amber-100 border border-amber-200 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800">
              含 {analysis.customHitCount} 自定义
            </span>
          )}
        </div>
        {expanded ? (
          <ChevronUp className="h-4 w-4 shrink-0 text-slate-400" />
        ) : (
          <ChevronDown className="h-4 w-4 shrink-0 text-slate-400" />
        )}
      </button>

      {expanded && (
        <div className="border-t border-sky-200/70 p-3 space-y-2.5">
          {/* Input + Actions */}
          <div className="flex flex-col gap-2 sm:flex-row sm:items-stretch">
            <input
              type="text"
              value={sentence}
              onChange={(e) => {
                setSentence(e.target.value);
                stopSequence();
                setActiveIndex(null);
              }}
              placeholder="输入中文、英文、拼音或你新增的音素符号..."
              className="min-w-0 flex-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-sky-500 focus:outline-none"
            />
            <div className="flex flex-wrap items-center gap-1.5 shrink-0">
              <button
                type="button"
                disabled={isLive || analysis.tokens.length === 0}
                onClick={handleTogglePlay}
                className={`inline-flex min-h-[34px] items-center gap-1 rounded-lg px-3 py-1 text-[11px] font-medium transition-colors cursor-pointer disabled:opacity-40 whitespace-nowrap ${
                  isPlayingSeq
                    ? 'bg-emerald-600 text-white hover:bg-emerald-700'
                    : 'bg-indigo-600 text-white hover:bg-indigo-700'
                }`}
              >
                {isPlayingSeq ? (
                  <>
                    <Square className="h-3 w-3" />
                    停止
                  </>
                ) : (
                  <>
                    <Play className="h-3 w-3" />
                    顺序连播
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={() => setSpeedIdx((i) => (i + 1) % SPEED_OPTIONS.length)}
                className="inline-flex min-h-[34px] items-center rounded-lg border border-slate-200 bg-white px-2 py-1 font-mono text-[10.5px] font-medium text-slate-700 hover:bg-slate-50 cursor-pointer whitespace-nowrap"
              >
                {SPEED_OPTIONS[speedIdx].label}
              </button>
              {onSpeakSampleText && (
                <button
                  type="button"
                  disabled={!sentence.trim()}
                  onClick={() => {
                    stopSequence();
                    onSpeakSampleText(sentence.trim());
                  }}
                  className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-sky-200 bg-white px-2.5 py-1 text-[11px] font-medium text-sky-700 hover:bg-sky-100/70 cursor-pointer disabled:opacity-40 whitespace-nowrap"
                >
                  <Volume2 className="h-3.5 w-3.5" />
                  朗读
                </button>
              )}
            </div>
          </div>

          {/* Quick Sample Chips + View Mode Switch */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="vf-chiprow flex items-center gap-1 overflow-x-auto no-scrollbar max-w-full">
              {quickSamples.map((sample) => (
                <button
                  key={sample}
                  type="button"
                  onClick={() => {
                    setSentence(sample);
                    stopSequence();
                    setActiveIndex(null);
                  }}
                  className="shrink-0 rounded-md border border-slate-200 bg-white px-2 py-1 text-[10.5px] text-slate-600 hover:border-sky-300 hover:text-sky-700 cursor-pointer whitespace-nowrap max-w-[180px] truncate"
                >
                  {sample}
                </button>
              ))}
            </div>

            <div className="inline-flex shrink-0 rounded-md border border-slate-200 bg-white p-0.5 text-[10.5px]">
              <button
                type="button"
                onClick={() => setViewMode('grouped')}
                className={`rounded px-2 py-0.5 font-medium cursor-pointer ${
                  viewMode === 'grouped'
                    ? 'bg-slate-900 text-white'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                按字词
              </button>
              <button
                type="button"
                onClick={() => setViewMode('stream')}
                className={`rounded px-2 py-0.5 font-medium cursor-pointer ${
                  viewMode === 'stream'
                    ? 'bg-slate-900 text-white'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                顺序流
              </button>
            </div>
          </div>

          {/* Extracted Phonemes Display */}
          {analysis.tokens.length === 0 ? (
            <div className="rounded-lg border border-dashed border-sky-200 bg-white/70 py-4 text-center text-[11px] text-slate-400">
              输入句子后，将立即显示其中包含的所有音素并支持点击真人预览
            </div>
          ) : viewMode === 'stream' ? (
            <div className="vf-scroll flex gap-1.5 overflow-x-auto pb-1 snap-x lg:flex-wrap lg:overflow-x-visible">
              {analysis.tokens.map(renderTokenChip)}
            </div>
          ) : (
            <div className="vf-scroll max-h-[210px] overflow-y-auto space-y-1.5 pr-0.5">
              <div className="flex flex-wrap gap-1.5">
                {analysis.groups.map((grp) => (
                  <div
                    key={grp.id}
                    className="flex flex-wrap items-center gap-1 rounded-lg border border-slate-200/90 bg-white/90 px-2 py-1.5"
                  >
                    <div className="mr-0.5 flex flex-col items-center leading-tight min-w-[24px]">
                      <span className="text-xs font-semibold text-slate-900">
                        {grp.sourceToken}
                      </span>
                      {grp.pinyin && (
                        <span className="font-mono text-[9.5px] text-sky-600">
                          {grp.pinyin}
                        </span>
                      )}
                    </div>
                    <div className="flex flex-wrap items-center gap-1">
                      {grp.tokenIndices.map((idx) => renderTokenChip(analysis.tokens[idx]))}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Summary Footnote */}
          {analysis.tokens.length > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-1 text-[10.5px] text-slate-500">
              <span>
                共 <strong className="text-slate-800">{analysis.tokens.length}</strong> 个音素 ·{' '}
                <strong className="text-slate-800">{analysis.uniqueKeys.length}</strong> 种不重复（点击任意音素可真人预览并定位编辑）
              </span>
              {analysis.uniqueKeys.length > 0 && (
                <span className="font-mono text-[10px] text-slate-400 truncate max-w-full">
                  [{analysis.uniqueKeys.join(', ')}]
                </span>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
