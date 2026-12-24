/**
 * Interactive sentence-to-phoneme tester card for the Oral Studio.
 * Breaks any Chinese/English/Pinyin/custom-symbol sentence into its exact
 * phoneme sequence (synced with user custom overrides) and lets users tap
 * or sequence-play every phoneme directly on the real digital-human preview.
 */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown, ChevronUp, Crosshair, Maximize2, Play, Plus, Square, Volume2 } from 'lucide-react';
import type { LanguagePhonemeLibrary } from '../../../../core/phoneme';
import {
  analyzeSentencePhonemes,
  type SentencePhonemeToken,
} from '../../../../player/api/phonemeVisemes';
import {
  setSharedTestSentence,
  useSharedPhonemeLibrary,
} from '../../../hooks/useSharedPhonemeLibrary';

interface SentencePhonemeTesterProps {
  activeLibrary: LanguagePhonemeLibrary;
  defaultSampleText: string;
  isLive: boolean;
  entryEdgeAnchorCounts?: Record<string, number>;
  onPreviewToken: (token: SentencePhonemeToken, stepLabel: string) => void;
  onSelectLibraryEntry?: (entryId: string) => void;
  onEditTokenAnchors?: (token: SentencePhonemeToken) => void;
  onCreateEntryFromToken?: (token: SentencePhonemeToken) => void;
  onOpenFullscreenTokenAnchors?: (token: SentencePhonemeToken) => void;
  onSpeakSampleText?: (text: string) => void;
}

const SPEED_OPTIONS = [
  { label: '逐帧 0.25×', ms: 1200 },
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


/** Side-profile tongue schematic (plan §7): tip/blade/body/root control points. */
const TongueProfile: React.FC<{ tongue?: import('../../../../core/phoneme/types').TongueArticulation }> = ({ tongue }) => {
  const t = tongue ?? { tipUp: 0.04, tipFront: 0.45, bladeUp: 0, bodyUp: 0.25, bodyFront: 0.5, curl: 0, groove: 0, lateral: 0 };
  const tip: [number, number] = [34 + t.tipFront * 62, 54 - t.tipUp * 36];
  const blade: [number, number] = [58, 54 - t.bladeUp * 32];
  const body: [number, number] = [26 + t.bodyFront * 34, 56 - t.bodyUp * 32];
  const root: [number, number] = [16, 52 - t.curl * 12];
  const pts = [root, body, blade, tip];
  const path = `M ${pts.map((q) => `${q[0].toFixed(1)} ${q[1].toFixed(1)}`).join(' L ')} L ${tip[0].toFixed(1)} 62 L 14 62 Z`;
  return (
    <svg width="120" height="68" viewBox="0 0 120 68" className="shrink-0 rounded bg-white border border-teal-200" aria-label="舌侧面剖视图">
      <path d="M 14 18 Q 60 4 104 16" fill="none" stroke="#94a3b8" strokeWidth="2" />
      <rect x="100" y="14" width="6" height="16" fill="#e2e8f0" stroke="#94a3b8" />
      <rect x="100" y="38" width="6" height="14" fill="#e2e8f0" stroke="#94a3b8" />
      <path d={path} fill="rgba(244,114,182,0.55)" stroke="#db2777" strokeWidth="1.6" strokeLinejoin="round" />
      {pts.map((q, i) => (
        <circle key={i} cx={q[0]} cy={q[1]} r="2.4" fill="#9d174d" />
      ))}
      <text x="102" y="10" fontSize="7" fill="#64748b">齿</text>
      <text x="8" y="66" fontSize="7" fill="#64748b">舌根→舌尖</text>
    </svg>
  );
};

export const SentencePhonemeTester: React.FC<SentencePhonemeTesterProps> = ({
  activeLibrary,
  defaultSampleText,
  isLive,
  entryEdgeAnchorCounts,
  onPreviewToken,
  onSelectLibraryEntry,
  onEditTokenAnchors,
  onCreateEntryFromToken,
  onOpenFullscreenTokenAnchors,
  onSpeakSampleText,
}) => {
  const { testSentence } = useSharedPhonemeLibrary();
  const [expanded, setExpanded] = useState(true);
  const [sentence, setSentence] = useState(() => testSentence.trim() ? testSentence : defaultSampleText);
  const [viewMode, setViewMode] = useState<'grouped' | 'stream'>('grouped');
  const [speedIdx, setSpeedIdx] = useState(2);
  const [activeIndex, setActiveIndex] = useState<number | null>(null);
  const [isPlayingSeq, setIsPlayingSeq] = useState(false);

  const timerRef = useRef<number | null>(null);
  const activeChipRef = useRef<HTMLButtonElement | null>(null);
  const prevLangRef = useRef(activeLibrary.language);

  useEffect(() => {
    setSharedTestSentence(sentence);
  }, [sentence]);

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

  const activeToken =
    activeIndex !== null ? (analysis.tokens[activeIndex] ?? null) : null;
  const activeTokenAnchorCount =
    activeToken?.matchedEntryId && entryEdgeAnchorCounts
      ? (entryEdgeAnchorCounts[activeToken.matchedEntryId] ?? 0)
      : 0;

  const renderTokenChip = (tok: SentencePhonemeToken) => {
    const isAct = activeIndex === tok.index;
    const anchorCount =
      tok.matchedEntryId && entryEdgeAnchorCounts
        ? (entryEdgeAnchorCounts[tok.matchedEntryId] ?? 0)
        : 0;
    return (
      <button
        key={`${tok.index}-${tok.key}`}
        ref={isAct ? activeChipRef : undefined}
        type="button"
        onClick={() => handleTapToken(tok)}
        title={`${tok.sourceToken}${tok.pinyin ? ` (${tok.pinyin})` : ''} · ${ROLE_LABEL[tok.role]} · PB:${tok.prestonBlair}${tok.isCustom ? ' · 自定义音素' : ''}${anchorCount > 0 ? ` · 已调 ${anchorCount} 个锚点` : ''}`}
        className={`snap-start shrink-0 inline-flex min-h-[40px] sm:min-h-[34px] flex-col items-start justify-center rounded-lg border px-2 py-1 text-left transition-all cursor-pointer ${
          isAct
            ? 'border-indigo-600 bg-indigo-600 text-white shadow-xs scale-[1.03]'
            : anchorCount > 0
              ? 'border-teal-300 bg-teal-50/80 text-teal-950 hover:border-teal-400'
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
          {anchorCount > 0 && (
            <span
              className={`rounded px-1 py-0.5 text-[8px] font-semibold leading-none ${
                isAct ? 'bg-teal-300 text-teal-950' : 'bg-teal-200/80 text-teal-900'
              }`}
            >
              锚{anchorCount}
            </span>
          )}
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

          {/* Selected Token Anchor Action Bar */}
          {activeToken && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-teal-200/90 bg-teal-50/75 px-2.5 py-2">
              <div className="flex flex-wrap items-center gap-1.5 min-w-0 text-[11px] text-teal-950">
                <span className="rounded bg-indigo-600 px-1.5 py-0.5 font-mono text-[10.5px] font-bold text-white">
                  {activeToken.symbol}
                </span>
                <span className="font-medium truncate max-w-[140px]">
                  {activeToken.sourceToken}
                  {activeToken.pinyin ? ` (${activeToken.pinyin})` : ''}
                </span>
                <span className="rounded bg-white border border-teal-200 px-1 py-0.5 font-mono text-[9.5px] font-semibold text-teal-800">
                  PB:{activeToken.prestonBlair}
                </span>
                <span className="rounded bg-white border border-teal-200 px-1 py-0.5 font-mono text-[9.5px] text-teal-800">
                  {`开${activeToken.pose.openness.toFixed(2)} 齿${(activeToken.pose.teethGap ?? activeToken.pose.openness * 0.8).toFixed(2)} 展${activeToken.pose.spread.toFixed(2)} 圆${activeToken.pose.roundness.toFixed(2)} 尖${activeToken.pose.tongueLift.toFixed(2)} 面${activeToken.pose.tongueBlade.toFixed(2)} 根${(activeToken.pose.tongueBack ?? 0).toFixed(2)} 闭${activeToken.pose.lipPress.toFixed(2)} 咬${activeToken.pose.labiodental.toFixed(2)}${activeToken.pose.tongue ? ` 尖前${activeToken.pose.tongue.tipFront.toFixed(2)} 体${activeToken.pose.tongue.bodyUp.toFixed(2)}/${activeToken.pose.tongue.bodyFront.toFixed(2)} 槽${activeToken.pose.tongue.groove.toFixed(2)} 侧${activeToken.pose.tongue.lateral.toFixed(2)}` : ''}`}
                </span>
                <TongueProfile tongue={activeToken.pose.tongue} />
                {activeTokenAnchorCount > 0 ? (
                  <span className="rounded bg-teal-200/80 px-1.5 py-0.5 text-[10px] font-semibold text-teal-900">
                    已调 {activeTokenAnchorCount} 锚点
                  </span>
                ) : (
                  <span className="text-[10.5px] text-teal-700">
                    {activeToken.matchedEntryId
                      ? '可直接拖真人预览唇边锚点'
                      : '当前音素未入库，可一键建为自定义并调锚点'}
                  </span>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                {activeToken.matchedEntryId && onEditTokenAnchors ? (
                  <button
                    type="button"
                    disabled={isLive}
                    onClick={() => {
                      stopSequence();
                      onEditTokenAnchors(activeToken);
                    }}
                    className="inline-flex min-h-[28px] items-center gap-1 rounded-md bg-teal-600 px-2.5 py-1 text-[10.5px] font-medium text-white hover:bg-teal-700 cursor-pointer disabled:opacity-40 whitespace-nowrap"
                  >
                    <Crosshair className="h-3 w-3" />
                    调口型锚点
                  </button>
                ) : (
                  !activeToken.matchedEntryId &&
                  onCreateEntryFromToken && (
                    <button
                      type="button"
                      disabled={isLive}
                      onClick={() => {
                        stopSequence();
                        onCreateEntryFromToken(activeToken);
                      }}
                      className="inline-flex min-h-[28px] items-center gap-1 rounded-md bg-emerald-600 px-2.5 py-1 text-[10.5px] font-medium text-white hover:bg-emerald-700 cursor-pointer disabled:opacity-40 whitespace-nowrap"
                    >
                      <Plus className="h-3 w-3" />
                      建为音素并调锚点
                    </button>
                  )
                )}
                {onOpenFullscreenTokenAnchors && (
                  <button
                    type="button"
                    disabled={isLive}
                    onClick={() => {
                      stopSequence();
                      onOpenFullscreenTokenAnchors(activeToken);
                    }}
                    title="在全屏锚点工作台放大精调该音素的唇边锚点与口型参数（支持撤销、快捷键、多点雕塑）"
                    className="inline-flex min-h-[28px] items-center gap-1 rounded-md bg-indigo-600 px-2.5 py-1 text-[10.5px] font-medium text-white hover:bg-indigo-700 cursor-pointer disabled:opacity-40 whitespace-nowrap"
                  >
                    <Maximize2 className="h-3 w-3" />
                    全屏编辑锚点
                  </button>
                )}
              </div>
            </div>
          )}

          {/* Summary Footnote */}
          {analysis.tokens.length > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-1 text-[10.5px] text-slate-500">
              <span>
                共 <strong className="text-slate-800">{analysis.tokens.length}</strong> 个音素 ·{' '}
                <strong className="text-slate-800">{analysis.uniqueKeys.length}</strong> 种不重复（点击任意音素可真人预览并调锚点，改动立即生效）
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
