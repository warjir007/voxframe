import React, { useCallback, useMemo, useRef, useState } from 'react';
import { Sparkles } from 'lucide-react';
import {
  getEyebrowConfig,
  MAX_BROW_ANCHORS_PER_BROW,
} from '../../../core/anchorStorage';
import type { BrowsRegionProps } from './types';
/** 眉毛 Eyebrows region controls.
 *  Owns only this region's controls; state is lifted via BrowsRegionProps. */
export const BrowsRegion: React.FC<BrowsRegionProps> = (props) => {
  const {
    landmarks,
    anchorOrganTab,
    onFocusBrowsZoom,
    eyebrowRaise,
    onChangeEyebrowRaise,
    onApplyEyebrowPreset,
    onUpdateEyebrowConfig,
    onAutoDetectBrowsMediaPipe,
    mediaPipeBrowFitting = false,
    mediaPipeBrowStatus = null,
    showFineBrowContour,
    onToggleFineBrowContour,
    insertBrowPointMode,
    onToggleInsertBrowPointMode,
    onAddBrowContourAnchor,
    onRemoveBrowContourAnchor,
  } = props;
  const {
    leftBrowCnt,
    rightBrowCnt,
    browEditSide,
    setBrowEditSide,
  } = props;
  const browCfg = useMemo(() => getEyebrowConfig(landmarks), [landmarks]);
  const muscleLinked = Boolean(browCfg.subBrowMuscleDeform) && Boolean(browCfg.speechProsodyMotion);
  return (
    <>
        {(anchorOrganTab === 'eyebrows' || anchorOrganTab === 'all') && (
          <div className="rounded-xl border border-indigo-500/30 bg-slate-950/55 p-2.5 space-y-2.5">
            {onAutoDetectBrowsMediaPipe && (
              <div className="rounded-lg border border-sky-400/35 bg-sky-500/10 p-2 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 text-[11.5px] font-bold text-sky-200">
                      <Sparkles className="h-3.5 w-3.5 text-sky-300 shrink-0" />
                      <span>MediaPipe 自动识别眉毛与联动肌肉</span>
                    </div>
                    <p className="text-[10px] text-slate-300/85 mt-0.5">
                      高精度扫描双眉 10 点脊线与眉色/粗细，自动开启眉下眼帘与眼神呼吸微动。
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={onAutoDetectBrowsMediaPipe}
                    disabled={mediaPipeBrowFitting}
                    className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-sky-500 hover:bg-sky-400 disabled:opacity-50 px-3 py-1.5 text-[11.5px] font-bold text-white shadow-sm shadow-sky-500/25 cursor-pointer shrink-0"
                  >
                    <Sparkles className="h-3.5 w-3.5" />
                    <span>{mediaPipeBrowFitting ? '识别精修中...' : '一键识别眉毛并联动微动'}</span>
                  </button>
                </div>

                {mediaPipeBrowStatus && (
                  <div className="rounded-md border border-sky-400/25 bg-slate-950/60 px-2 py-1 text-[10.5px] text-sky-200">
                    {mediaPipeBrowStatus}
                  </div>
                )}

                {onUpdateEyebrowConfig && (
                  <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                    <button
                      type="button"
                      onClick={() => onUpdateEyebrowConfig({ subBrowMuscleDeform: !browCfg.subBrowMuscleDeform })}
                      aria-pressed={Boolean(browCfg.subBrowMuscleDeform)}
                      className={`min-h-[32px] rounded-md px-2 py-1 text-[10.5px] font-semibold cursor-pointer ${
                        browCfg.subBrowMuscleDeform
                          ? 'bg-emerald-500/30 text-emerald-100 ring-1 ring-emerald-400/60'
                          : 'bg-white/10 text-slate-300 hover:bg-white/15'
                      }`}
                    >
                      眉下眼帘联动 {browCfg.subBrowMuscleDeform ? '开' : '关'}
                    </button>
                    <button
                      type="button"
                      onClick={() => onUpdateEyebrowConfig({ speechProsodyMotion: !browCfg.speechProsodyMotion })}
                      aria-pressed={Boolean(browCfg.speechProsodyMotion)}
                      className={`min-h-[32px] rounded-md px-2 py-1 text-[10.5px] font-semibold cursor-pointer ${
                        browCfg.speechProsodyMotion
                          ? 'bg-emerald-500/30 text-emerald-100 ring-1 ring-emerald-400/60'
                          : 'bg-white/10 text-slate-300 hover:bg-white/15'
                      }`}
                    >
                      说话/眼神微动 {browCfg.speechProsodyMotion ? '开' : '关'}
                    </button>
                    <button
                      type="button"
                      onClick={() => onUpdateEyebrowConfig({ foreheadWrinkles: !browCfg.foreheadWrinkles })}
                      aria-pressed={Boolean(browCfg.foreheadWrinkles)}
                      className={`min-h-[32px] rounded-md px-2 py-1 text-[10.5px] font-semibold cursor-pointer ${
                        browCfg.foreheadWrinkles
                          ? 'bg-indigo-500/35 text-indigo-100 ring-1 ring-indigo-400/60'
                          : 'bg-white/10 text-slate-300 hover:bg-white/15'
                      }`}
                    >
                      抬眉额纹 {browCfg.foreheadWrinkles ? '开' : '关'}
                    </button>
                    {muscleLinked && (
                      <span className="ml-auto text-[10px] font-semibold text-emerald-300">
                        联动已激活
                      </span>
                    )}
                  </div>
                )}
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-bold text-indigo-300">
                精细眉形控制 (左 {leftBrowCnt}/{MAX_BROW_ANCHORS_PER_BROW} · 右 {rightBrowCnt}/{MAX_BROW_ANCHORS_PER_BROW})
              </span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={onToggleFineBrowContour}
                  aria-pressed={showFineBrowContour}
                  className={`min-h-[44px] sm:min-h-[38px] rounded-lg px-2.5 py-1 text-[11px] font-semibold cursor-pointer ${
                    showFineBrowContour ? 'bg-indigo-500 text-white' : 'bg-white/10 text-indigo-200'
                  }`}
                >
                  精细眉形 {showFineBrowContour ? '开' : '关'}
                </button>
                <button
                  type="button"
                  onClick={onFocusBrowsZoom}
                  className="min-h-[44px] sm:min-h-[38px] rounded-lg bg-white/10 px-2.5 py-1 text-[11px] text-slate-200 cursor-pointer"
                >
                  对焦眉毛
                </button>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {(['left', 'right'] as const).map((side) => (
                <button
                  key={side}
                  type="button"
                  onClick={() => setBrowEditSide(side)}
                  aria-pressed={browEditSide === side}
                  className={`min-h-[44px] sm:min-h-[38px] rounded-lg px-2.5 py-1 text-[11px] font-semibold cursor-pointer ${
                    browEditSide === side ? 'bg-indigo-400 text-slate-950 font-bold' : 'bg-white/10 text-slate-300'
                  }`}
                >
                  {side === 'left' ? '左眉加减点' : '右眉加减点'}
                </button>
              ))}
              <button
                type="button"
                onClick={() => onAddBrowContourAnchor(browEditSide)}
                disabled={(browEditSide === 'left' ? leftBrowCnt : rightBrowCnt) >= MAX_BROW_ANCHORS_PER_BROW}
                className="min-h-[44px] sm:min-h-[38px] rounded-lg bg-emerald-500/25 px-2.5 py-1 text-[11px] font-semibold text-emerald-200 disabled:opacity-40 cursor-pointer"
              >
                +加点
              </button>
              <button
                type="button"
                onClick={() => onRemoveBrowContourAnchor(browEditSide)}
                disabled={
                  browEditSide === 'left'
                    ? (landmarks.leftBrowExtra?.length ?? 0) === 0
                    : (landmarks.rightBrowExtra?.length ?? 0) === 0
                }
                className="min-h-[44px] sm:min-h-[38px] rounded-lg bg-white/10 px-2.5 py-1 text-[11px] font-semibold text-slate-200 disabled:opacity-40 cursor-pointer"
              >
                -减点
              </button>
              <button
                type="button"
                onClick={onToggleInsertBrowPointMode}
                aria-pressed={insertBrowPointMode}
                title="开启后点击眉线任意位置插入锚点"
                className={`min-h-[44px] sm:min-h-[38px] rounded-lg px-2.5 py-1 text-[11px] font-semibold cursor-pointer ${
                  insertBrowPointMode ? 'bg-amber-400 text-slate-950 font-bold' : 'bg-white/10 text-indigo-200'
                }`}
              >
                点线加点
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-1.5 border-t border-white/10 pt-2">
              <span className="text-[10.5px] text-slate-400">眉毛高低 (Raise):</span>
              <button
                type="button"
                onClick={() => onChangeEyebrowRaise(Math.max(-1, Math.round((eyebrowRaise - 0.05) * 100) / 100))}
                aria-label="眉毛降低 5%"
                title="眉毛降低 5%（与表演页眉毛高低同一参数，-100%..+100%）"
                className="min-h-[44px] sm:min-h-[38px] rounded-lg bg-white/10 px-2.5 font-mono cursor-pointer"
              >
                -5%
              </button>
              <span className="font-mono text-cyan-300 font-bold min-w-6 text-center">
                {Math.abs(eyebrowRaise) <= 0.005 ? '自动' : `${eyebrowRaise > 0 ? '+' : ''}${Math.round(eyebrowRaise * 100)}%`}
              </span>
              <button
                type="button"
                onClick={() => onChangeEyebrowRaise(Math.min(1, Math.round((eyebrowRaise + 0.05) * 100) / 100))}
                aria-label="眉毛抬高 5%"
                title="眉毛抬高 5%（与表演页眉毛高低同一参数，-100%..+100%）"
                className="min-h-[44px] sm:min-h-[38px] rounded-lg bg-white/10 px-2.5 font-mono cursor-pointer"
              >
                +5%
              </button>
              <button
                type="button"
                onClick={() => onChangeEyebrowRaise(0)}
                className="min-h-[44px] sm:min-h-[38px] rounded-lg bg-white/10 px-2.5 text-[10.5px] text-slate-300 cursor-pointer"
              >
                归零
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[10.5px] text-slate-400">预设:</span>
              {(
                [
                  { id: 'natural', label: '自然' },
                  { id: 'arched', label: '挑眉' },
                  { id: 'straight', label: '平眉' },
                  { id: 'thick', label: '浓眉' },
                  { id: 'worried', label: '八字' },
                ] as const
              ).map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => onApplyEyebrowPreset(preset.id)}
                  className="min-h-[44px] sm:min-h-[38px] rounded-lg bg-indigo-500/20 hover:bg-indigo-500/40 text-indigo-200 px-2.5 py-1 text-[11px] font-medium cursor-pointer"
                >
                  {preset.label}
                </button>
              ))}
            </div>
          </div>
        )}
    </>
  );
};
