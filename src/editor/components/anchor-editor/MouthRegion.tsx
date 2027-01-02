import React, { useCallback, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  FlipHorizontal2,
  Plus,
  RotateCcw,
  Sparkles,
  Trash2,
} from 'lucide-react';
import {
  BASE_LIP_CONTOUR_ANCHORS,
  clampVisemeEdgeAnchors,
  countDirtyVisemeEdgeAnchors,
  DEFAULT_VISEME_TUNING_ENTRY,
  findMirrorExtraEdgeAnchor,
  getCoincidentLipPairsSummary,
  deriveNasolabialAnchors,
  getMouthPerspectiveConfig,
  getNasolabialConfig,
  sanitizeNasolabialPoints,
  isVisemeTuningEntryDirty,
  MAX_LIP_CONTOUR_ANCHORS,
  MAX_VISEME_EXTRA_EDGE_ANCHORS,
  suggestNextVisemeExtraT,
  VISEME_EDGE_ANCHOR_KEYS,
  VISEME_EDGE_ANCHOR_LABELS,
  VISEME_EDGE_ANCHOR_MIRROR,
  VISEME_TUNING_IDS,
} from '../../../core/anchorStorage';
import { ORAL_VISEME_PRESETS } from '../../../core/oralPresets';
import type {
  VisemeEdgeAnchorKey,
  VisemeEdgeAnchors,
  VisemeEdgeRim,
  VisemeExtraEdgeAnchor,
  VisemeTuningEntry,
} from '../../../core/types';
import { clampTongueShapeConfig } from '../../../core/dentalConfig';
import { PHONEME_LANGUAGE_META, type PhonemeEntry } from '../../../core/phoneme';
import { setPreviewPhonemeEdgeAnchors } from '../../../player/api/phonemeVisemes';
import {
  useSharedPhonemeLibrary,
  updateSharedPhonemeEntry,
  updateSharedPhonemeEdgeAnchors,
} from '../../hooks/useSharedPhonemeLibrary';
import type { MouthRegionProps } from './types';
import {
  CollapsibleSection,
  SliderRow,
} from './shared';

/** 嘴巴 Mouth/lips region controls.
 *  Owns only this region's controls; state is lifted via MouthRegionProps. */
export const MouthRegion: React.FC<MouthRegionProps> = (props) => {
  const {
    selectedEdgeTarget,
    setSelectedEdgeTarget,
    edgeSymmetry,
    setEdgeSymmetry,
    edgeAddMode,
    setEdgeAddMode,
    activeLanguage,
    activeLibrary,
    selectedEntry: selectedPhonemeEntry,
    setSelectedId: setSelectedPhonemeId,
    commitStore: commitPhonemeStore,
  } = (() => {
    const shared = useSharedPhonemeLibrary();
    return {
      ...shared,
      activeLanguage: shared.activeLang,
    };
  })();
  const {
    landmarks,
    anchorOrganTab,
    onFocusMouthZoom,
    syncJawWithMouth,
    onToggleSyncJawWithMouth,
    onScaleMouth,
    showDetailedLipAnchors,
    onToggleDetailedLipAnchors,
    insertLipPointMode,
    onToggleInsertLipPointMode,
    onAddLipAnchorPair,
    onRemoveLipAnchorPair,
    onAlignLipSingleLine,
    onSeparateCoincidentLips,
    onAddSingleLipAnchor,
    onAddPresetOuterLipAnchors,
    onResetOuterLipContour,
    onToggleMouthPerspective,
    onUpdateMouthPerspective,
    onAutoEstimateMouthPerspective,
    showVisemeTuneInEditor,
    onToggleVisemeTuneInEditor,
    mouthEdgeEditMode = 'off',
    onSetMouthEdgeEditMode,
    onPushUndoSnapshot,
    selectedVisemeInEditor,
    onSelectVisemeInEditor,
    mouthExpressiveConfig,
    onUpdateMouthExpressiveConfig,
    oralDebugActive,
    onSetOralDebugActive,
    onSetOralDebugAutoCycle,
    onSetOralDebugParams,
    isLive,
    onAutoDetectMouthMediaPipe,
    mediaPipeMouthFitting = false,
    mediaPipeMouthStatus = null,
    onLandmarksChange,
  } = props;
  const {
    fullLm,
  } = props;
  return (
    <>
        {(anchorOrganTab === 'mouth' || anchorOrganTab === 'all') && (
          <div className="space-y-2.5">
            <div className="rounded-xl border border-emerald-500/25 bg-slate-950/55 p-2.5 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-[11px] font-bold text-emerald-300">嘴巴形态与整体调节</span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={onToggleSyncJawWithMouth}
                    aria-pressed={syncJawWithMouth}
                    title="微调嘴巴时下巴锚点跟随移动"
                    className={`min-h-[44px] sm:min-h-[38px] rounded-lg px-2 py-1 text-[11px] font-semibold whitespace-nowrap shrink-0 cursor-pointer ${
                      syncJawWithMouth ? 'bg-violet-500 text-white' : 'bg-white/10 text-slate-300'
                    }`}
                  >
                    +下巴联动 {syncJawWithMouth ? '开' : '关'}
                  </button>
                  <button
                    type="button"
                    onClick={onFocusMouthZoom}
                    className="min-h-[44px] sm:min-h-[38px] rounded-lg bg-white/10 px-2 py-1 text-[11px] text-slate-200 hover:bg-white/20 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    对焦嘴部
                  </button>
                </div>
              </div>

              {onAutoDetectMouthMediaPipe && (
                <div className="rounded-lg border border-teal-400/35 bg-teal-950/30 p-2 space-y-1.5">
                  <button
                    type="button"
                    disabled={mediaPipeMouthFitting}
                    onClick={() => onAutoDetectMouthMediaPipe()}
                    className="inline-flex w-full min-h-[38px] sm:min-h-[34px] items-center justify-center gap-1.5 rounded-lg bg-gradient-to-r from-teal-400 to-emerald-500 px-3 py-1.5 text-[11px] font-bold text-slate-950 shadow-sm transition-opacity hover:opacity-95 disabled:opacity-60 cursor-pointer touch-manipulation"
                  >
                    <Sparkles className="h-3.5 w-3.5 shrink-0" />
                    <span className="truncate">
                      {mediaPipeMouthFitting
                        ? mediaPipeMouthStatus || '正在识别整个嘴巴...'
                        : 'MediaPipe 一键锚定整个嘴巴（40 点）'}
                    </span>
                  </button>
                  <p className="text-[10px] leading-snug text-teal-100/85">
                    {mediaPipeMouthStatus ||
                      '外唇唇红缘/丘比特弓 20 点 + 内唇湿线 20 点一次精准锚定，不动眼睛/头部锚点；完成后自动放大嘴部逐点拖动微调，撤销可恢复。'}
                  </p>
                </div>
              )}

              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[10.5px] text-slate-400">缩放:</span>
                {[
                  { label: '-10%', factor: 0.9 },
                  { label: '-5%', factor: 0.95 },
                  { label: '+5%', factor: 1.05 },
                  { label: '+10%', factor: 1.1 },
                ].map((s) => (
                  <button
                    key={s.label}
                    type="button"
                    onClick={() => onScaleMouth(s.factor)}
                    className="min-h-[44px] sm:min-h-[38px] rounded-lg bg-emerald-500/20 px-2.5 py-1 font-mono text-[11px] font-semibold text-emerald-200 hover:bg-emerald-500/40 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    {s.label}
                  </button>
                ))}
              </div>

              {/* 法令纹锚点 Nasolabial fold anchors */}
              {(() => {
                const nasoCfg = getNasolabialConfig(landmarks);
                const hasNasoPts =
                  sanitizeNasolabialPoints(landmarks.nasolabialLeft).length >= 2 &&
                  sanitizeNasolabialPoints(landmarks.nasolabialRight).length >= 2;
                const emitNaso = (patch: Partial<typeof nasoCfg>, materialize = false) => {
                  if (!onLandmarksChange) return;
                  onPushUndoSnapshot?.();
                  const derived = deriveNasolabialAnchors(landmarks);
                  onLandmarksChange({
                    ...landmarks,
                    ...(materialize && !hasNasoPts ? derived : {}),
                    ...(materialize && !landmarks.nasolabialAppleLeft ? { nasolabialAppleLeft: derived.nasolabialAppleLeft } : {}),
                    ...(materialize && !landmarks.nasolabialAppleRight ? { nasolabialAppleRight: derived.nasolabialAppleRight } : {}),
                    nasolabialConfig: { ...nasoCfg, ...patch },
                  });
                };
                const previewNaso = () => {
                  if (isLive) return;
                  onSetOralDebugActive(true);
                  onSetOralDebugAutoCycle(false);
                  onSetOralDebugParams({
                    openness: 0.38, spread: 0.62, roundness: 0.05,
                    lipPress: 0, labiodental: 0, tongueLift: 0.2,
                    tongueCurl: 0, tongueBlade: 0.2, tongueProtrusion: 0,
                  });
                };
                return (
                  <div className="rounded-xl border border-amber-500/30 bg-amber-950/20 p-2.5 space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-[11px] font-bold text-amber-300">法令纹锚点（左右各 5 点 + 苹果肌）</span>
                      <button
                        type="button"
                        aria-pressed={nasoCfg.enabled}
                        onClick={() => { emitNaso({ enabled: !nasoCfg.enabled }, true); if (!nasoCfg.enabled) previewNaso(); }}
                        className={`min-h-[44px] sm:min-h-[38px] rounded-lg px-2.5 py-1 text-[11px] font-semibold whitespace-nowrap cursor-pointer ${nasoCfg.enabled ? 'bg-amber-500 text-white' : 'bg-white/10 text-slate-300'}`}
                      >
                        说话驱动 {nasoCfg.enabled ? '开' : '关'}
                      </button>
                    </div>
                    <p className="text-[10px] leading-snug text-amber-100/85">
                      开启后主图出现左右两条黄色折线（鼻翼→嘴角）和粉色苹果肌点，逐点拖到照片真实法令纹/苹果肌上；说话时法令纹加深、苹果肌上提。修改即自动保存到当前 Avatar profile。
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      <button type="button" onClick={() => { emitNaso({ enabled: true }, true); if (onLandmarksChange) { onPushUndoSnapshot?.(); onLandmarksChange({ ...landmarks, ...deriveNasolabialAnchors(landmarks), nasolabialConfig: { ...nasoCfg, enabled: true } }); } previewNaso(); }}
                        className="min-h-[44px] sm:min-h-[38px] rounded-lg bg-amber-500/20 px-2.5 py-1 text-[11px] font-semibold text-amber-200 hover:bg-amber-500/40 cursor-pointer">
                        按嘴型自动锚定
                      </button>
                      <button type="button" onClick={previewNaso}
                        className="min-h-[44px] sm:min-h-[38px] rounded-lg bg-white/10 px-2.5 py-1 text-[11px] text-slate-200 hover:bg-white/20 cursor-pointer">
                        预览说话加深
                      </button>
                    </div>
                    {nasoCfg.enabled && (
                      <div className="space-y-1.5">
                        <SliderRow label="法令纹深度" value={nasoCfg.depth} min={0} max={2} step={0.05}
                          onChange={(v) => { emitNaso({ depth: v }); previewNaso(); }} format={(v) => `${v.toFixed(2)}x`} />
                        <SliderRow label="法令纹宽度" value={nasoCfg.width} min={0.4} max={2.2} step={0.05}
                          onChange={(v) => { emitNaso({ width: v }); previewNaso(); }} format={(v) => `${v.toFixed(2)}x`} />
                        <SliderRow label="说话驱动敏感度" value={nasoCfg.sensitivity} min={0} max={2} step={0.05}
                          onChange={(v) => { emitNaso({ sensitivity: v }); previewNaso(); }} format={(v) => `${v.toFixed(2)}x`} />
                        <SliderRow label="静息可见度" value={nasoCfg.restDepth} min={0} max={1} step={0.05}
                          onChange={(v) => emitNaso({ restDepth: v })} format={(v) => v.toFixed(2)} />
                      </div>
                    )}
                  </div>
                );
              })()}

              {/* 嘴唇外沿线锚点 (Outer Lip Border Contours) */}
              {(() => {
                const coincidentSummary = getCoincidentLipPairsSummary(fullLm);
                const coincidentCount = coincidentSummary.coincidentUpperKeys.size;
                const upperExtraCount = landmarks.upperLipExtra?.length ?? 0;
                const lowerExtraCount = landmarks.lowerLipExtra?.length ?? 0;
                const extraCount = upperExtraCount + lowerExtraCount;
                const lipCount = BASE_LIP_CONTOUR_ANCHORS + extraCount;
                const canAddLip = lipCount < MAX_LIP_CONTOUR_ANCHORS;
                const canRemoveLip = extraCount > 0;

                return (
                  <div className="rounded-xl border border-teal-500/30 bg-teal-950/20 p-2.5 space-y-2">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-1.5">
                        <span className="text-xs font-bold text-teal-300">
                          嘴唇外沿线锚点
                        </span>
                        <span className="rounded bg-teal-500/20 px-1.5 py-0.5 text-[10px] font-mono text-teal-300">
                          {lipCount} 外沿点 · 内唇 {(landmarks.upperInnerLipExtra?.length ?? 0) + (landmarks.lowerInnerLipExtra?.length ?? 0) + 4} 点
                        </span>
                        {extraCount > 0 && (
                          <span className="text-[10px] text-slate-400">
                            (上+{upperExtraCount} / 下+{lowerExtraCount})
                          </span>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={onToggleDetailedLipAnchors}
                        aria-pressed={showDetailedLipAnchors}
                        title="显示/隐藏唇外沿精细锚点"
                        className={`inline-flex min-h-[44px] sm:min-h-[36px] items-center rounded-lg px-3 py-1 text-[11px] font-semibold transition-colors cursor-pointer touch-manipulation ${
                          showDetailedLipAnchors
                            ? 'bg-teal-500 text-white'
                            : 'bg-white/10 text-slate-300 hover:bg-white/20'
                        }`}
                      >
                        {showDetailedLipAnchors ? '精细外沿已开' : '显示精细外沿'}
                      </button>
                    </div>

                    <div className="text-[11px] text-slate-300 leading-snug">
                      外沿线决定说话时嘴唇唇峰、唇红缘与唇瓣张合轮廓。点击按钮或开启“沿线加点”可在唇弓上高精度插入控制锚点。
                    </div>

                    {/* Action buttons */}
                    <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                      <button
                        type="button"
                        onClick={onAddLipAnchorPair}
                        disabled={!canAddLip}
                        className="min-h-[44px] sm:min-h-[38px] rounded-lg bg-teal-500/25 hover:bg-teal-500/40 border border-teal-500/40 px-2.5 py-1 text-[11px] font-semibold text-teal-200 disabled:opacity-40 whitespace-nowrap shrink-0 cursor-pointer transition-colors"
                        title="成对添加上唇与下唇对应外沿锚点"
                      >
                        +添加外沿点对
                      </button>

                      {onAddSingleLipAnchor && (
                        <>
                          <button
                            type="button"
                            onClick={() => onAddSingleLipAnchor('upper')}
                            disabled={!canAddLip}
                            className="min-h-[44px] sm:min-h-[38px] rounded-lg bg-cyan-500/20 hover:bg-cyan-500/35 border border-cyan-500/30 px-2.5 py-1 text-[11px] font-semibold text-cyan-200 disabled:opacity-40 whitespace-nowrap shrink-0 cursor-pointer transition-colors"
                            title="仅在上唇外沿线（丘比特弓/唇峰）增加1个锚点"
                          >
                            +上唇外沿
                          </button>
                          <button
                            type="button"
                            onClick={() => onAddSingleLipAnchor('lower')}
                            disabled={!canAddLip}
                            className="min-h-[44px] sm:min-h-[38px] rounded-lg bg-pink-500/20 hover:bg-pink-500/35 border border-pink-500/30 px-2.5 py-1 text-[11px] font-semibold text-pink-200 disabled:opacity-40 whitespace-nowrap shrink-0 cursor-pointer transition-colors"
                            title="仅在下唇外沿线下缘弧度增加1个锚点"
                          >
                            +下唇外沿
                          </button>
                        </>
                      )}

                      {onAddPresetOuterLipAnchors && canAddLip && (
                        <>
                          <button
                            type="button"
                            onClick={() => onAddPresetOuterLipAnchors(2)}
                            disabled={lipCount + 2 > MAX_LIP_CONTOUR_ANCHORS}
                            className="min-h-[44px] sm:min-h-[38px] rounded-lg bg-white/10 hover:bg-white/15 px-2 py-1 text-[10px] font-medium text-slate-300 disabled:opacity-40 whitespace-nowrap shrink-0 cursor-pointer"
                            title="快速预设：增加2个外沿点（丘比特弓左右峰）"
                          >
                            +2点预设
                          </button>
                          <button
                            type="button"
                            onClick={() => onAddPresetOuterLipAnchors(4)}
                            disabled={lipCount + 4 > MAX_LIP_CONTOUR_ANCHORS}
                            className="min-h-[44px] sm:min-h-[38px] rounded-lg bg-white/10 hover:bg-white/15 px-2 py-1 text-[10px] font-medium text-slate-300 disabled:opacity-40 whitespace-nowrap shrink-0 cursor-pointer"
                            title="快速预设：增加4个外沿点（高精细唇形）"
                          >
                            +4点精细
                          </button>
                        </>
                      )}

                      <button
                        type="button"
                        onClick={onToggleInsertLipPointMode}
                        aria-pressed={insertLipPointMode}
                        disabled={!canAddLip}
                        className={`min-h-[44px] sm:min-h-[38px] rounded-lg px-2.5 py-1 text-[11px] font-semibold whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-40 transition-colors ${
                          insertLipPointMode
                            ? 'bg-sky-500 text-white shadow-sm ring-1 ring-sky-300'
                            : 'bg-white/10 text-sky-200 hover:bg-sky-500/20'
                        }`}
                        title="开启后在画布唇线任意位置点击即可精准插入外沿锚点"
                      >
                        {insertLipPointMode ? '点击外沿线插入中...' : '沿外沿线点击加点'}
                      </button>

                      <button
                        type="button"
                        onClick={onRemoveLipAnchorPair}
                        disabled={!canRemoveLip}
                        className="min-h-[44px] sm:min-h-[38px] rounded-lg bg-white/10 hover:bg-white/15 px-2.5 py-1 text-[11px] font-semibold text-slate-200 disabled:opacity-40 whitespace-nowrap shrink-0 cursor-pointer"
                        title="删除最近添加的一个外沿锚点"
                      >
                        -减外沿点
                      </button>

                      {onResetOuterLipContour && canRemoveLip && (
                        <button
                          type="button"
                          onClick={onResetOuterLipContour}
                          className="min-h-[44px] sm:min-h-[38px] rounded-lg bg-red-500/15 hover:bg-red-500/25 border border-red-500/25 px-2 py-1 text-[10px] font-medium text-red-300 whitespace-nowrap shrink-0 cursor-pointer transition-colors"
                          title="清空所有后加的额外外沿点，恢复基础唇形"
                        >
                          重置外沿
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={onAlignLipSingleLine}
                        className={`min-h-[44px] sm:min-h-[38px] rounded-lg px-2 py-1 text-[10px] font-medium whitespace-nowrap shrink-0 cursor-pointer ${
                          coincidentCount > 0
                            ? 'bg-amber-400 text-slate-950 font-bold'
                            : 'bg-white/10 text-amber-200 hover:bg-amber-500/20'
                        }`}
                        title="闭口状态时上下唇线完全重合为单线"
                      >
                        一键闭口重合
                      </button>

                      {coincidentCount > 0 && (
                        <button
                          type="button"
                          onClick={onSeparateCoincidentLips}
                          className="min-h-[44px] sm:min-h-[38px] rounded-lg bg-pink-500/20 hover:bg-pink-500/30 px-2 py-1 text-[10px] font-medium text-pink-200 whitespace-nowrap shrink-0 cursor-pointer"
                        >
                          微分离
                        </button>
                      )}
                    </div>
                  </div>
                );
              })()}

              <div className="flex flex-wrap items-center gap-1.5 border-t border-white/10 pt-2">
                <button
                  type="button"
                  onClick={onToggleMouthPerspective}
                  aria-pressed={Boolean(landmarks.mouthPerspective?.enabled)}
                  className={`min-h-[44px] sm:min-h-[38px] rounded-lg px-2.5 py-1 text-[11px] font-semibold whitespace-nowrap shrink-0 cursor-pointer ${
                    landmarks.mouthPerspective?.enabled
                      ? 'bg-cyan-400 text-slate-950 font-bold'
                      : 'bg-white/10 text-slate-200'
                  }`}
                >
                  侧颜透视 {landmarks.mouthPerspective?.enabled ? '开' : '关'}
                </button>
                <button
                  type="button"
                  onClick={onToggleVisemeTuneInEditor}
                  aria-pressed={showVisemeTuneInEditor}
                  className={`min-h-[44px] sm:min-h-[38px] rounded-lg px-2.5 py-1 text-[11px] font-semibold whitespace-nowrap shrink-0 cursor-pointer ${
                    showVisemeTuneInEditor
                      ? 'bg-indigo-500 text-white font-bold'
                      : 'bg-white/10 text-indigo-200'
                  }`}
                >
                  音素微调 {showVisemeTuneInEditor ? '开' : '关'}
                </button>
                {onSetMouthEdgeEditMode && (
                  <button
                    type="button"
                    onClick={() => {
                      const next = mouthEdgeEditMode === 'phoneme' ? 'off' : 'phoneme';
                      if (next === 'phoneme' && showVisemeTuneInEditor) {
                        onToggleVisemeTuneInEditor();
                      }
                      onSetMouthEdgeEditMode(next);
                      if (next === 'phoneme' && selectedPhonemeEntry && !isLive) {
                        setPreviewPhonemeEdgeAnchors(selectedPhonemeEntry.edgeAnchors ?? null, true);
                        onSetOralDebugActive(true);
                        onSetOralDebugAutoCycle(false);
                        onSetOralDebugParams({
                          openness: selectedPhonemeEntry.openness,
                          spread: selectedPhonemeEntry.spread,
                          roundness: selectedPhonemeEntry.roundness,
                          lipPress: selectedPhonemeEntry.lipPress,
                          labiodental: selectedPhonemeEntry.labiodental,
                          tongueLift: selectedPhonemeEntry.tongueLift,
                          tongueCurl: selectedPhonemeEntry.tongueCurl,
                          tongueBlade: selectedPhonemeEntry.tongueBlade,
                          tongueProtrusion: selectedPhonemeEntry.tongueProtrusion,
                        });
                      }
                    }}
                    aria-pressed={mouthEdgeEditMode === 'phoneme'}
                    title="直接在全屏主舞台上拖拽与调整音素口型唇边锚点与舌齿参数"
                    className={`min-h-[44px] sm:min-h-[38px] rounded-lg px-2.5 py-1 text-[11px] font-semibold whitespace-nowrap shrink-0 cursor-pointer ${
                      mouthEdgeEditMode === 'phoneme'
                        ? 'bg-teal-400 text-slate-950 font-bold'
                        : 'bg-white/10 text-teal-200 hover:bg-teal-500/20'
                    }`}
                  >
                    音素库锚点 {mouthEdgeEditMode === 'phoneme' ? '开' : '关'}
                  </button>
                )}
              </div>
            </div>

            {props.dentalConfig && props.onUpdateDentalConfig && (() => {
              const tc = clampTongueShapeConfig(
                props.dentalConfig.tongueConfig,
                props.dentalConfig.tongueStyle || 'anatomical'
              );
              const updateRestHeight = (nextHeight: number) => {
                const clamped = Math.max(-0.65, Math.min(0.65, nextHeight));
                props.onUpdateDentalConfig!((prev) => ({
                  ...prev,
                  tongueConfig: {
                    ...clampTongueShapeConfig(prev.tongueConfig, prev.tongueStyle || 'anatomical'),
                    restHeight: clamped,
                  },
                }));
              };
              return (
                <CollapsibleSection
                  title={`舌位单独控制 (${tc.restHeight >= 0 ? '+' : ''}${Math.round(tc.restHeight * 100)}%)`}
                  className="rounded-xl border border-rose-500/35 bg-rose-950/30 p-2.5"
                  titleCls="text-rose-200"
                >
                  <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          const nextActive = !oralDebugActive;
                          onSetOralDebugActive(nextActive);
                          if (nextActive) {
                            onSetOralDebugAutoCycle(false);
                            const openPreset = ORAL_VISEME_PRESETS.find((p) => p.id === 'aa');
                            if (openPreset) onSetOralDebugParams({ ...openPreset.pose });
                          }
                        }}
                        className={`min-h-[44px] sm:min-h-[38px] rounded-lg px-2 py-0.5 text-[10.5px] font-semibold cursor-pointer ${
                          oralDebugActive
                            ? 'bg-emerald-400 text-slate-950 font-bold'
                            : 'bg-white/10 text-emerald-200'
                        }`}
                      >
                        {oralDebugActive ? '张口预览中' : '张口预览'}
                      </button>
                      <button
                        type="button"
                        onClick={() => updateRestHeight(0)}
                        className="min-h-[44px] sm:min-h-[38px] rounded-lg bg-white/10 px-2 py-0.5 text-[10.5px] text-slate-300 cursor-pointer"
                      >
                        归零
                      </button>
                  </div>
                  <SliderRow
                    label="舌位高低 (Tongue Height)"
                    hint="仅控制舌头图层，不影响上下牙位置"
                    value={tc.restHeight}
                    min={-0.65}
                    max={0.65}
                    step={0.02}
                    onChange={updateRestHeight}
                    editable
                    unit="%"
                    toDisplay={(v) => Math.round(v * 100)}
                    fromDisplay={(n) => n / 100}
                    valueCls="text-rose-300"
                    sliderCls="accent-rose-400"
                  />
                </CollapsibleSection>
              );
            })()}

            {landmarks.mouthPerspective?.enabled && (() => {
              const persp = getMouthPerspectiveConfig(landmarks);
              return (
                <CollapsibleSection
                  title={`侧颜透视 (${persp.yawDeg > 0 ? `+${persp.yawDeg}` : persp.yawDeg}°)`}
                  className="rounded-xl border border-cyan-500/35 bg-cyan-950/35 p-2.5"
                  titleCls="text-cyan-300"
                >
                  <div className="flex flex-wrap items-center justify-end gap-2">
                    <button
                      type="button"
                      onClick={onAutoEstimateMouthPerspective}
                      className="min-h-[44px] sm:min-h-[38px] rounded-lg bg-cyan-500/25 px-2.5 py-1 text-[10.5px] font-semibold text-cyan-200 whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      自动测算角度
                    </button>
                  </div>
                  <div className="flex flex-wrap gap-1">
                    {[
                      { label: '-90°', yaw: -90 },
                      { label: '-45°', yaw: -45 },
                      { label: '0°', yaw: 0 },
                      { label: '+45°', yaw: 45 },
                      { label: '+90°', yaw: 90 },
                    ].map((preset) => (
                      <button
                        key={preset.yaw}
                        type="button"
                        onClick={() => onUpdateMouthPerspective({ enabled: true, yawDeg: preset.yaw })}
                        className={`min-h-[44px] sm:min-h-[38px] rounded px-2 py-0.5 font-mono text-[10.5px] cursor-pointer ${
                          Math.round(persp.yawDeg) === preset.yaw
                            ? 'bg-cyan-400 text-slate-950 font-bold'
                            : 'bg-white/10 text-slate-200'
                        }`}
                      >
                        {preset.label}
                      </button>
                    ))}
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <SliderRow
                      label="偏航 Yaw"
                      value={persp.yawDeg}
                      min={-90}
                      max={90}
                      step={1}
                      onChange={(v) => onUpdateMouthPerspective({ enabled: true, yawDeg: v })}
                      editable
                      unit="°"
                      valueCls="text-cyan-300"
                      sliderCls="accent-cyan-400"
                    />
                    <SliderRow
                      label="俯仰 Pitch"
                      value={persp.pitchDeg}
                      min={-35}
                      max={35}
                      step={1}
                      onChange={(v) => onUpdateMouthPerspective({ enabled: true, pitchDeg: v })}
                      editable
                      unit="°"
                      valueCls="text-cyan-300"
                      sliderCls="accent-cyan-400"
                    />
                    <SliderRow
                      label="下巴轨迹"
                      value={persp.jawFollowChin}
                      min={0}
                      max={1}
                      step={0.05}
                      onChange={(v) => onUpdateMouthPerspective({ enabled: true, jawFollowChin: v })}
                      editable
                      unit="%"
                      toDisplay={(v) => Math.round(v * 100)}
                      fromDisplay={(n) => n / 100}
                      valueCls="text-cyan-300"
                      sliderCls="accent-cyan-400"
                    />
                    <SliderRow
                      label="齿舌转角"
                      value={persp.teethTongueSync}
                      min={0}
                      max={1}
                      step={0.05}
                      onChange={(v) => onUpdateMouthPerspective({ enabled: true, teethTongueSync: v })}
                      editable
                      unit="%"
                      toDisplay={(v) => Math.round(v * 100)}
                      fromDisplay={(n) => n / 100}
                      valueCls="text-cyan-300"
                      sliderCls="accent-cyan-400"
                    />
                  </div>
                </CollapsibleSection>
              );
            })()}

            {mouthEdgeEditMode === 'phoneme' && selectedPhonemeEntry && (() => {
              const phEntry = selectedPhonemeEntry;
              const phEdges = phEntry.edgeAnchors;
              const phExtraList = phEdges?.extraPoints ?? [];
              const phDirtyEdgeCount = countDirtyVisemeEdgeAnchors(phEdges);
              const phSelectedExtraPt =
                selectedEdgeTarget.kind === 'extra'
                  ? phExtraList.find((p) => p.id === selectedEdgeTarget.id)
                  : undefined;
              const phResolvedCanonKey: VisemeEdgeAnchorKey =
                selectedEdgeTarget.kind === 'canon' ? selectedEdgeTarget.key : 'ul';
              const phCurCanonPt = phEdges?.[phResolvedCanonKey];
              const phActiveLabel = phSelectedExtraPt
                ? `${phSelectedExtraPt.rim === 'upper' ? '上唇加点' : '下唇加点'} ${Math.round(phSelectedExtraPt.t * 100)}%`
                : VISEME_EDGE_ANCHOR_LABELS[phResolvedCanonKey];
              const phActiveDu = phSelectedExtraPt ? phSelectedExtraPt.du : (phCurCanonPt?.du ?? 0);
              const phActiveDv = phSelectedExtraPt ? phSelectedExtraPt.dv : (phCurCanonPt?.dv ?? 0);
              const phHasActiveOffset =
                Math.abs(phActiveDu) >= 0.002 || Math.abs(phActiveDv) >= 0.002;
              const phCanAddMore = phExtraList.length < MAX_VISEME_EXTRA_EDGE_ANCHORS;
              const curLangMeta =
                PHONEME_LANGUAGE_META.find((l) => l.code === activeLanguage) ??
                PHONEME_LANGUAGE_META[0];

              const syncEntryToStage = (entry: PhonemeEntry) => {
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
              };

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

              const nudgePhEdgePoint = (dDu: number, dDv: number) => {
                onPushUndoSnapshot?.();
                const nextDu = Math.max(-0.38, Math.min(0.38, phActiveDu + dDu));
                const nextDv = Math.max(-0.38, Math.min(0.38, phActiveDv + dDv));
                if (phSelectedExtraPt) {
                  const mirrorPt = edgeSymmetry
                    ? findMirrorExtraEdgeAnchor(phExtraList, phSelectedExtraPt)
                    : undefined;
                  const nextList = phExtraList.map((pt) => {
                    if (pt.id === phSelectedExtraPt.id) return { ...pt, du: nextDu, dv: nextDv };
                    if (mirrorPt && pt.id === mirrorPt.id) return { ...pt, du: -nextDu, dv: nextDv };
                    return pt;
                  });
                  commitPhonemeEdges(
                    clampVisemeEdgeAnchors({
                      ...(phEdges ?? {}),
                      extraPoints: nextList,
                    })
                  );
                  return;
                }
                const draft: VisemeEdgeAnchors = {
                  ...(phEdges ?? {}),
                  [phResolvedCanonKey]: { du: nextDu, dv: nextDv },
                };
                if (edgeSymmetry) {
                  const mKey = VISEME_EDGE_ANCHOR_MIRROR[phResolvedCanonKey];
                  if (mKey !== phResolvedCanonKey) {
                    draft[mKey] = { du: -nextDu, dv: nextDv };
                  }
                }
                commitPhonemeEdges(clampVisemeEdgeAnchors(draft));
              };

              const zeroPhSelectedEdgePoint = () => {
                onPushUndoSnapshot?.();
                if (phSelectedExtraPt) {
                  const mirrorPt = edgeSymmetry
                    ? findMirrorExtraEdgeAnchor(phExtraList, phSelectedExtraPt)
                    : undefined;
                  const nextList = phExtraList.map((pt) => {
                    if (pt.id === phSelectedExtraPt.id) return { ...pt, du: 0, dv: 0 };
                    if (mirrorPt && pt.id === mirrorPt.id) return { ...pt, du: 0, dv: 0 };
                    return pt;
                  });
                  commitPhonemeEdges(
                    clampVisemeEdgeAnchors({
                      ...(phEdges ?? {}),
                      extraPoints: nextList,
                    })
                  );
                  return;
                }
                const draft: VisemeEdgeAnchors = { ...(phEdges ?? {}) };
                delete draft[phResolvedCanonKey];
                if (edgeSymmetry) {
                  const mKey = VISEME_EDGE_ANCHOR_MIRROR[phResolvedCanonKey];
                  delete draft[mKey];
                }
                commitPhonemeEdges(clampVisemeEdgeAnchors(draft));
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
                <CollapsibleSection
                  title={`音素口型全屏精调 · ${phEntry.symbol} ${phEntry.ipa || ''}`}
                  forceOpen
                  className="rounded-xl border border-teal-400/45 bg-teal-950/35 p-2.5"
                  titleCls="text-teal-200"
                >
                  <div className="flex flex-wrap items-center justify-between gap-1.5">
                    <span className="rounded bg-teal-500/20 px-1.5 py-0.5 text-[10px] font-semibold text-teal-200">
                      {curLangMeta.label} · {phEntry.label}
                    </span>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          const nextActive = !oralDebugActive;
                          onSetOralDebugActive(nextActive);
                          if (nextActive) syncEntryToStage(phEntry);
                        }}
                        className={`min-h-[36px] rounded-lg px-2 py-0.5 text-[10.5px] font-semibold cursor-pointer ${
                          oralDebugActive ? 'bg-emerald-400 text-slate-950 font-bold' : 'bg-white/10 text-emerald-200'
                        }`}
                      >
                        {oralDebugActive ? '真人口型预览中' : '真人口型预览'}
                      </button>
                      <button
                        type="button"
                        onClick={onFocusMouthZoom}
                        className="min-h-[36px] rounded-lg bg-white/10 px-2 py-0.5 text-[10.5px] text-slate-200 hover:bg-white/20 cursor-pointer"
                      >
                        对焦嘴部
                      </button>
                    </div>
                  </div>

                  {/* Quick Phoneme Strip within Active Language */}
                  <div className="flex items-center gap-1 overflow-x-auto no-scrollbar pb-0.5">
                    {activeLibrary.phonemes.map((p) => {
                      const dirty = countDirtyVisemeEdgeAnchors(p.edgeAnchors);
                      const isSel = p.id === phEntry.id;
                      return (
                        <button
                          key={p.id}
                          type="button"
                          onClick={() => {
                            setSelectedPhonemeId(p.id);
                            syncEntryToStage(p);
                          }}
                          className={`min-h-[34px] rounded-lg px-2 py-0.5 text-[10.5px] font-semibold whitespace-nowrap shrink-0 cursor-pointer ${
                            isSel
                              ? 'bg-teal-400 text-slate-950 font-bold'
                              : dirty > 0
                                ? 'bg-teal-500/25 text-teal-100 ring-1 ring-teal-400/50'
                                : 'bg-white/10 text-slate-200 hover:bg-white/15'
                          }`}
                        >
                          {p.symbol}
                          {dirty > 0 ? ` ·${dirty}` : ''}
                        </button>
                      );
                    })}
                  </div>

                  {/* Phoneme Mouth & Tongue Parameters (Live Effect) */}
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

                  {/* Phoneme Edge-Contour Sculptor Controls */}
                  <div className="mt-1.5 rounded-lg border border-teal-400/30 bg-slate-950/55 p-2 space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-1.5">
                      <span className="text-[11px] font-semibold text-teal-200">
                        唇边锚点精调（可直接在左图全屏拖拽）
                        {phDirtyEdgeCount > 0 && (
                          <span className="ml-1 font-mono text-[10px] text-teal-300">
                            ({phDirtyEdgeCount})
                          </span>
                        )}
                      </span>
                      <div className="flex flex-wrap items-center gap-1">
                        <button
                          type="button"
                          disabled={!phCanAddMore}
                          onClick={() => addPhExtraEdgeAnchor('upper')}
                          title="在上唇缘追加一个可调锚点"
                          className="inline-flex items-center gap-0.5 rounded bg-sky-500/20 px-2 py-0.5 text-[10px] text-sky-200 hover:bg-sky-500/30 disabled:opacity-40 cursor-pointer"
                        >
                          <Plus className="h-2.5 w-2.5" />
                          上唇点
                        </button>
                        <button
                          type="button"
                          disabled={!phCanAddMore}
                          onClick={() => addPhExtraEdgeAnchor('lower')}
                          title="在下唇缘追加一个可调锚点"
                          className="inline-flex items-center gap-0.5 rounded bg-pink-500/20 px-2 py-0.5 text-[10px] text-pink-200 hover:bg-pink-500/30 disabled:opacity-40 cursor-pointer"
                        >
                          <Plus className="h-2.5 w-2.5" />
                          下唇点
                        </button>
                        <button
                          type="button"
                          onClick={() => setEdgeAddMode(!edgeAddMode)}
                          aria-pressed={edgeAddMode}
                          title="开启后直接点击画布上的唇缘轮廓即可加点"
                          className={`inline-flex items-center gap-1 rounded px-2 py-0.5 text-[10px] font-medium cursor-pointer ${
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
                          className={`inline-flex items-center gap-1 rounded px-2 py-0.5 text-[10px] font-medium cursor-pointer ${
                            edgeSymmetry
                              ? 'bg-indigo-500 text-white'
                              : 'bg-white/10 text-slate-300'
                          }`}
                        >
                          <FlipHorizontal2 className="h-3 w-3" />
                          对称
                        </button>
                        {phDirtyEdgeCount > 0 && (
                          <button
                            type="button"
                            onClick={() => {
                              onPushUndoSnapshot?.();
                              commitPhonemeEdges(undefined);
                            }}
                            className="inline-flex items-center gap-1 rounded bg-rose-500/20 px-2 py-0.5 text-[10px] text-rose-200 hover:bg-rose-500/30 cursor-pointer"
                          >
                            <RotateCcw className="h-2.5 w-2.5" />
                            重置边缘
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
                          selectedEdgeTarget.kind === 'canon' &&
                          selectedEdgeTarget.key === key;
                        return (
                          <button
                            key={key}
                            type="button"
                            onClick={() => setSelectedEdgeTarget({ kind: 'canon', key })}
                            className={`rounded px-2 py-1 text-[10px] font-medium cursor-pointer transition-colors ${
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
                        const hasOff =
                          Math.abs(pt.du) >= 0.002 || Math.abs(pt.dv) >= 0.002;
                        const isSel =
                          selectedEdgeTarget.kind === 'extra' &&
                          selectedEdgeTarget.id === pt.id;
                        return (
                          <button
                            key={pt.id}
                            type="button"
                            onClick={() =>
                              setSelectedEdgeTarget({ kind: 'extra', id: pt.id })
                            }
                            className={`rounded px-2 py-1 text-[10px] font-medium cursor-pointer transition-colors ${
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

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
                      <span className="font-mono text-[10px] text-slate-300">
                        {phActiveLabel}:{' '}
                        {phActiveDu >= 0 ? '+' : ''}
                        {Math.round(phActiveDu * 100)}%,{' '}
                        {phActiveDv >= 0 ? '+' : ''}
                        {Math.round(phActiveDv * 100)}%
                      </span>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => nudgePhEdgePoint(-0.02, 0)}
                          title="向左 (-2%)"
                          className="rounded bg-white/10 p-1.5 text-slate-100 hover:bg-white/20 cursor-pointer"
                        >
                          <ArrowLeft className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => nudgePhEdgePoint(0, -0.02)}
                          title="向上 (-2%)"
                          className="rounded bg-white/10 p-1.5 text-slate-100 hover:bg-white/20 cursor-pointer"
                        >
                          <ArrowUp className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => nudgePhEdgePoint(0, 0.02)}
                          title="向下 (+2%)"
                          className="rounded bg-white/10 p-1.5 text-slate-100 hover:bg-white/20 cursor-pointer"
                        >
                          <ArrowDown className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => nudgePhEdgePoint(0.02, 0)}
                          title="向右 (+2%)"
                          className="rounded bg-white/10 p-1.5 text-slate-100 hover:bg-white/20 cursor-pointer"
                        >
                          <ArrowRight className="h-3.5 w-3.5" />
                        </button>
                        {phHasActiveOffset && (
                          <button
                            type="button"
                            onClick={zeroPhSelectedEdgePoint}
                            className="rounded bg-white/10 px-2 py-1 text-[10px] text-slate-200 hover:bg-white/20 cursor-pointer"
                          >
                            归零
                          </button>
                        )}
                        {phSelectedExtraPt && (
                          <button
                            type="button"
                            onClick={removePhSelectedExtraPoint}
                            title="删除当前加点"
                            className="inline-flex items-center gap-0.5 rounded bg-rose-500/20 px-2 py-1 text-[10px] text-rose-200 hover:bg-rose-500/30 cursor-pointer"
                          >
                            <Trash2 className="h-3 w-3" />
                            删点
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                </CollapsibleSection>
              );
            })()}

            {showVisemeTuneInEditor && (() => {
              const curVt: VisemeTuningEntry = {
                ...DEFAULT_VISEME_TUNING_ENTRY,
                ...(mouthExpressiveConfig.visemeTuning?.[selectedVisemeInEditor] ?? {}),
              };
              const updateVt = (patch: Partial<VisemeTuningEntry>) => {
                onUpdateMouthExpressiveConfig((prev) => ({
                  ...prev,
                  visemeTuning: {
                    ...(prev.visemeTuning ?? {}),
                    [selectedVisemeInEditor]: {
                      ...DEFAULT_VISEME_TUNING_ENTRY,
                      ...(prev.visemeTuning?.[selectedVisemeInEditor] ?? {}),
                      ...patch,
                    },
                  },
                }));
                if (!isLive && !oralDebugActive) {
                  onSetOralDebugActive(true);
                  onSetOralDebugAutoCycle(false);
                  const matched = ORAL_VISEME_PRESETS.find((p) => p.id === selectedVisemeInEditor);
                  if (matched) onSetOralDebugParams({ ...matched.pose });
                }
              };
              const resetVt = () => {
                onUpdateMouthExpressiveConfig((prev) => {
                  const nextMap = { ...(prev.visemeTuning ?? {}) };
                  delete nextMap[selectedVisemeInEditor];
                  return {
                    ...prev,
                    visemeTuning: Object.keys(nextMap).length > 0 ? nextMap : undefined,
                  };
                });
              };
              return (
                <CollapsibleSection
                  title="音素口型微调"
                  className="rounded-xl border border-indigo-500/40 bg-indigo-950/40 p-2.5"
                  titleCls="text-indigo-300"
                >
                  <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          const nextActive = !oralDebugActive;
                          onSetOralDebugActive(nextActive);
                          if (nextActive) {
                            onSetOralDebugAutoCycle(false);
                            const matched = ORAL_VISEME_PRESETS.find((p) => p.id === selectedVisemeInEditor);
                            if (matched) onSetOralDebugParams({ ...matched.pose });
                          }
                        }}
                        className={`min-h-[44px] sm:min-h-[38px] rounded-lg px-2 py-0.5 text-[10.5px] font-semibold cursor-pointer ${
                          oralDebugActive ? 'bg-emerald-400 text-slate-950 font-bold' : 'bg-white/10 text-emerald-200'
                        }`}
                      >
                        {oralDebugActive ? '真人口型预览中' : '真人口型预览'}
                      </button>
                      <button
                        type="button"
                        onClick={resetVt}
                        className="min-h-[44px] sm:min-h-[38px] rounded-lg bg-white/10 px-2 py-0.5 text-[10.5px] text-slate-300 cursor-pointer"
                      >
                        重置
                      </button>
                  </div>
                  <div className="flex items-center gap-1 overflow-x-auto no-scrollbar pb-0.5">
                    {VISEME_TUNING_IDS.map((vid) => {
                      const presetMeta = ORAL_VISEME_PRESETS.find((p) => p.id === vid);
                      const isDirty = isVisemeTuningEntryDirty(
                        mouthExpressiveConfig.visemeTuning?.[vid]
                      );
                      return (
                        <button
                          key={vid}
                          type="button"
                          onClick={() => {
                            onSelectVisemeInEditor(vid);
                            if (!isLive && presetMeta) {
                              onSetOralDebugActive(true);
                              onSetOralDebugAutoCycle(false);
                              onSetOralDebugParams({ ...presetMeta.pose });
                            }
                          }}
                          className={`min-h-[44px] sm:min-h-[38px] rounded-lg px-2 py-0.5 text-[10.5px] font-semibold whitespace-nowrap shrink-0 cursor-pointer ${
                            selectedVisemeInEditor === vid
                              ? 'bg-indigo-400 text-slate-950'
                              : isDirty
                                ? 'bg-indigo-500/35 text-indigo-100 ring-1 ring-indigo-400/50'
                                : 'bg-white/10 text-slate-200'
                          }`}
                        >
                          {presetMeta?.label ?? vid.toUpperCase()}
                          {isDirty ? ' *' : ''}
                        </button>
                      );
                    })}
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <SliderRow
                      label="张口幅度"
                      value={curVt.opennessScale}
                      min={0.5}
                      max={1.75}
                      step={0.02}
                      onChange={(v) => updateVt({ opennessScale: v })}
                      editable
                      unit="%"
                      toDisplay={(v) => Math.round(v * 100)}
                      fromDisplay={(n) => n / 100}
                      valueCls="text-indigo-300"
                      sliderCls="accent-indigo-400"
                    />
                    <SliderRow
                      label="唇宽展合"
                      value={curVt.widthScale}
                      min={0.55}
                      max={1.65}
                      step={0.02}
                      onChange={(v) => updateVt({ widthScale: v })}
                      editable
                      unit="%"
                      toDisplay={(v) => Math.round(v * 100)}
                      fromDisplay={(n) => n / 100}
                      valueCls="text-indigo-300"
                      sliderCls="accent-indigo-400"
                    />
                    <SliderRow
                      label="圆拢度"
                      value={curVt.roundnessOffset}
                      min={-0.45}
                      max={0.55}
                      step={0.02}
                      onChange={(v) => updateVt({ roundnessOffset: v })}
                      editable
                      unit="%"
                      toDisplay={(v) => Math.round(v * 100)}
                      fromDisplay={(n) => n / 100}
                      valueCls="text-indigo-300"
                      sliderCls="accent-indigo-400"
                    />
                    <SliderRow
                      label="舌尖抬升"
                      value={curVt.tongueLiftOffset}
                      min={-0.6}
                      max={0.75}
                      step={0.02}
                      onChange={(v) => updateVt({ tongueLiftOffset: v })}
                      editable
                      unit="%"
                      toDisplay={(v) => Math.round(v * 100)}
                      fromDisplay={(n) => n / 100}
                      valueCls="text-indigo-300"
                      sliderCls="accent-indigo-400"
                    />
                    <SliderRow
                      label="卷舌曲度"
                      value={curVt.tongueCurlOffset ?? 0}
                      min={-0.6}
                      max={0.75}
                      step={0.02}
                      onChange={(v) => updateVt({ tongueCurlOffset: v })}
                      editable
                      unit="%"
                      toDisplay={(v) => Math.round(v * 100)}
                      fromDisplay={(n) => n / 100}
                      valueCls="text-indigo-300"
                      sliderCls="accent-indigo-400"
                    />
                    <SliderRow
                      label="舌面贴腭"
                      value={curVt.tongueBladeOffset ?? 0}
                      min={-0.6}
                      max={0.75}
                      step={0.02}
                      onChange={(v) => updateVt({ tongueBladeOffset: v })}
                      editable
                      unit="%"
                      toDisplay={(v) => Math.round(v * 100)}
                      fromDisplay={(n) => n / 100}
                      valueCls="text-indigo-300"
                      sliderCls="accent-indigo-400"
                    />
                    <SliderRow
                      label="吐舌伸出"
                      value={curVt.tongueProtrusionOffset ?? 0}
                      min={-0.6}
                      max={0.75}
                      step={0.02}
                      onChange={(v) => updateVt({ tongueProtrusionOffset: v })}
                      editable
                      unit="%"
                      toDisplay={(v) => Math.round(v * 100)}
                      fromDisplay={(n) => n / 100}
                      valueCls="text-indigo-300"
                      sliderCls="accent-indigo-400"
                      className="sm:col-span-2"
                    />
                  </div>

                  {(() => {
                    const edgeAnchors = curVt.edgeAnchors;
                    const extraList = edgeAnchors?.extraPoints ?? [];
                    const dirtyEdgeCount = countDirtyVisemeEdgeAnchors(edgeAnchors);
                    const selectedExtraPt =
                      selectedEdgeTarget.kind === 'extra'
                        ? extraList.find((p) => p.id === selectedEdgeTarget.id)
                        : undefined;
                    const resolvedCanonKey: VisemeEdgeAnchorKey =
                      selectedEdgeTarget.kind === 'canon' ? selectedEdgeTarget.key : 'ul';
                    const curCanonPt = edgeAnchors?.[resolvedCanonKey];
                    const activeLabel = selectedExtraPt
                      ? `${selectedExtraPt.rim === 'upper' ? '上唇加点' : '下唇加点'} ${Math.round(selectedExtraPt.t * 100)}%`
                      : VISEME_EDGE_ANCHOR_LABELS[resolvedCanonKey];
                    const activeDu = selectedExtraPt ? selectedExtraPt.du : (curCanonPt?.du ?? 0);
                    const activeDv = selectedExtraPt ? selectedExtraPt.dv : (curCanonPt?.dv ?? 0);
                    const hasActiveOffset =
                      Math.abs(activeDu) >= 0.002 || Math.abs(activeDv) >= 0.002;
                    const canAddMore = extraList.length < MAX_VISEME_EXTRA_EDGE_ANCHORS;

                    const addExtraEdgeAnchor = (rim: VisemeEdgeRim) => {
                      if (!canAddMore) return;
                      onPushUndoSnapshot?.();
                      const t = suggestNextVisemeExtraT(extraList, rim);
                      const id = `ea_${rim === 'upper' ? 'u' : 'l'}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`;
                      const nextPt: VisemeExtraEdgeAnchor = { id, rim, t, du: 0, dv: 0 };
                      const nextList = [...extraList, nextPt];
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
                      updateVt({
                        edgeAnchors: clampVisemeEdgeAnchors({
                          ...(edgeAnchors ?? {}),
                          extraPoints: nextList,
                        }),
                      });
                      setSelectedEdgeTarget({ kind: 'extra', id });
                    };

                    const nudgeEdgePoint = (dDu: number, dDv: number) => {
                      onPushUndoSnapshot?.();
                      const nextDu = Math.max(-0.38, Math.min(0.38, activeDu + dDu));
                      const nextDv = Math.max(-0.38, Math.min(0.38, activeDv + dDv));
                      if (selectedExtraPt) {
                        const mirrorPt = edgeSymmetry
                          ? findMirrorExtraEdgeAnchor(extraList, selectedExtraPt)
                          : undefined;
                        const nextList = extraList.map((pt) => {
                          if (pt.id === selectedExtraPt.id) return { ...pt, du: nextDu, dv: nextDv };
                          if (mirrorPt && pt.id === mirrorPt.id) return { ...pt, du: -nextDu, dv: nextDv };
                          return pt;
                        });
                        updateVt({
                          edgeAnchors: clampVisemeEdgeAnchors({
                            ...(edgeAnchors ?? {}),
                            extraPoints: nextList,
                          }),
                        });
                        return;
                      }
                      const draft: VisemeEdgeAnchors = {
                        ...(edgeAnchors ?? {}),
                        [resolvedCanonKey]: { du: nextDu, dv: nextDv },
                      };
                      if (edgeSymmetry) {
                        const mKey = VISEME_EDGE_ANCHOR_MIRROR[resolvedCanonKey];
                        if (mKey !== resolvedCanonKey) {
                          draft[mKey] = { du: -nextDu, dv: nextDv };
                        }
                      }
                      updateVt({ edgeAnchors: clampVisemeEdgeAnchors(draft) });
                    };

                    const zeroSelectedEdgePoint = () => {
                      onPushUndoSnapshot?.();
                      if (selectedExtraPt) {
                        const mirrorPt = edgeSymmetry
                          ? findMirrorExtraEdgeAnchor(extraList, selectedExtraPt)
                          : undefined;
                        const nextList = extraList.map((pt) => {
                          if (pt.id === selectedExtraPt.id) return { ...pt, du: 0, dv: 0 };
                          if (mirrorPt && pt.id === mirrorPt.id) return { ...pt, du: 0, dv: 0 };
                          return pt;
                        });
                        updateVt({
                          edgeAnchors: clampVisemeEdgeAnchors({
                            ...(edgeAnchors ?? {}),
                            extraPoints: nextList,
                          }),
                        });
                        return;
                      }
                      const draft: VisemeEdgeAnchors = { ...(edgeAnchors ?? {}) };
                      delete draft[resolvedCanonKey];
                      if (edgeSymmetry) {
                        const mKey = VISEME_EDGE_ANCHOR_MIRROR[resolvedCanonKey];
                        delete draft[mKey];
                      }
                      updateVt({ edgeAnchors: clampVisemeEdgeAnchors(draft) });
                    };

                    const removeSelectedExtraPoint = () => {
                      if (!selectedExtraPt) return;
                      onPushUndoSnapshot?.();
                      const mirrorPt = edgeSymmetry
                        ? findMirrorExtraEdgeAnchor(extraList, selectedExtraPt)
                        : undefined;
                      const filtered = extraList.filter(
                        (pt) => pt.id !== selectedExtraPt.id && (!mirrorPt || pt.id !== mirrorPt.id)
                      );
                      updateVt({
                        edgeAnchors: clampVisemeEdgeAnchors({
                          ...(edgeAnchors ?? {}),
                          extraPoints: filtered,
                        }),
                      });
                      setSelectedEdgeTarget({ kind: 'canon', key: 'ul' });
                    };

                    return (
                      <div className="mt-2 rounded-lg border border-indigo-400/25 bg-slate-950/50 p-2 space-y-2">
                        <div className="flex flex-wrap items-center justify-between gap-1.5">
                          <span className="text-[11px] font-semibold text-indigo-200">
                            口型边缘线锚点微调
                            {dirtyEdgeCount > 0 && (
                              <span className="ml-1 font-mono text-[10px] text-teal-300">
                                ({dirtyEdgeCount})
                              </span>
                            )}
                          </span>
                          <div className="flex flex-wrap items-center gap-1">
                            <button
                              type="button"
                              disabled={!canAddMore}
                              onClick={() => addExtraEdgeAnchor('upper')}
                              title="在上唇缘追加一个可调锚点"
                              className="inline-flex items-center gap-0.5 rounded bg-sky-500/20 px-2 py-0.5 text-[10px] text-sky-200 hover:bg-sky-500/30 disabled:opacity-40 cursor-pointer"
                            >
                              <Plus className="h-2.5 w-2.5" />
                              上唇点
                            </button>
                            <button
                              type="button"
                              disabled={!canAddMore}
                              onClick={() => addExtraEdgeAnchor('lower')}
                              title="在下唇缘追加一个可调锚点"
                              className="inline-flex items-center gap-0.5 rounded bg-pink-500/20 px-2 py-0.5 text-[10px] text-pink-200 hover:bg-pink-500/30 disabled:opacity-40 cursor-pointer"
                            >
                              <Plus className="h-2.5 w-2.5" />
                              下唇点
                            </button>
                            <button
                              type="button"
                              onClick={() => setEdgeAddMode(!edgeAddMode)}
                              aria-pressed={edgeAddMode}
                              title="开启后直接点击画布上的唇缘轮廓即可加点"
                              className={`inline-flex items-center gap-1 rounded px-2 py-0.5 text-[10px] font-medium cursor-pointer ${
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
                              className={`inline-flex items-center gap-1 rounded px-2 py-0.5 text-[10px] font-medium cursor-pointer ${
                                edgeSymmetry
                                  ? 'bg-indigo-500 text-white'
                                  : 'bg-white/10 text-slate-300'
                              }`}
                            >
                              <FlipHorizontal2 className="h-3 w-3" />
                              对称
                            </button>
                            {dirtyEdgeCount > 0 && (
                              <button
                                type="button"
                                onClick={() => {
                                  onPushUndoSnapshot?.();
                                  updateVt({ edgeAnchors: undefined });
                                }}
                                className="inline-flex items-center gap-1 rounded bg-rose-500/20 px-2 py-0.5 text-[10px] text-rose-200 hover:bg-rose-500/30 cursor-pointer"
                              >
                                <RotateCcw className="h-2.5 w-2.5" />
                                重置边缘
                              </button>
                            )}
                          </div>
                        </div>

                        <div className="flex flex-wrap gap-1">
                          {VISEME_EDGE_ANCHOR_KEYS.map((key) => {
                            const off = edgeAnchors?.[key];
                            const hasOff = Boolean(
                              off && (Math.abs(off.du) >= 0.002 || Math.abs(off.dv) >= 0.002)
                            );
                            const isSel =
                              selectedEdgeTarget.kind === 'canon' &&
                              selectedEdgeTarget.key === key;
                            return (
                              <button
                                key={key}
                                type="button"
                                onClick={() => setSelectedEdgeTarget({ kind: 'canon', key })}
                                className={`rounded px-2 py-1 text-[10px] font-medium cursor-pointer transition-colors ${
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
                          {extraList.map((pt) => {
                            const hasOff =
                              Math.abs(pt.du) >= 0.002 || Math.abs(pt.dv) >= 0.002;
                            const isSel =
                              selectedEdgeTarget.kind === 'extra' &&
                              selectedEdgeTarget.id === pt.id;
                            return (
                              <button
                                key={pt.id}
                                type="button"
                                onClick={() =>
                                  setSelectedEdgeTarget({ kind: 'extra', id: pt.id })
                                }
                                className={`rounded px-2 py-1 text-[10px] font-medium cursor-pointer transition-colors ${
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

                        <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
                          <span className="font-mono text-[10px] text-slate-300">
                            {activeLabel}:{' '}
                            {activeDu >= 0 ? '+' : ''}
                            {Math.round(activeDu * 100)}%,{' '}
                            {activeDv >= 0 ? '+' : ''}
                            {Math.round(activeDv * 100)}%
                          </span>
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => nudgeEdgePoint(-0.02, 0)}
                              title="向左 (-2%)"
                              className="rounded bg-white/10 p-1.5 text-slate-100 hover:bg-white/20 cursor-pointer"
                            >
                              <ArrowLeft className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => nudgeEdgePoint(0, -0.02)}
                              title="向上 (-2%)"
                              className="rounded bg-white/10 p-1.5 text-slate-100 hover:bg-white/20 cursor-pointer"
                            >
                              <ArrowUp className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => nudgeEdgePoint(0, 0.02)}
                              title="向下 (+2%)"
                              className="rounded bg-white/10 p-1.5 text-slate-100 hover:bg-white/20 cursor-pointer"
                            >
                              <ArrowDown className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => nudgeEdgePoint(0.02, 0)}
                              title="向右 (+2%)"
                              className="rounded bg-white/10 p-1.5 text-slate-100 hover:bg-white/20 cursor-pointer"
                            >
                              <ArrowRight className="h-3.5 w-3.5" />
                            </button>
                            {hasActiveOffset && (
                              <button
                                type="button"
                                onClick={zeroSelectedEdgePoint}
                                className="rounded bg-white/10 px-2 py-1 text-[10px] text-slate-200 hover:bg-white/20 cursor-pointer"
                              >
                                归零
                              </button>
                            )}
                            {selectedExtraPt && (
                              <button
                                type="button"
                                onClick={removeSelectedExtraPoint}
                                title="删除当前加点"
                                className="inline-flex items-center gap-0.5 rounded bg-rose-500/20 px-2 py-1 text-[10px] text-rose-200 hover:bg-rose-500/30 cursor-pointer"
                              >
                                <Trash2 className="h-3 w-3" />
                                删点
                              </button>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })()}
                </CollapsibleSection>
              );
            })()}
          </div>
        )}
    </>
  );
};
