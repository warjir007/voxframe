import React, { useCallback, useMemo, useRef, useState } from 'react';
import { MAX_FACE_EXTRA } from '../../../core/anchorStorage';
import type { FaceContourRegionProps } from './types';
import { SliderRow } from './shared';

/** 脸部轮廓 Face contour / jaw region controls.
 *  Owns only this region's controls; state is lifted via FaceContourRegionProps. */
export const FaceContourRegion: React.FC<FaceContourRegionProps> = (props) => {
  const {
    landmarks,
    anchorOrganTab,
    insertFacePointMode = false,
    onToggleInsertFacePointMode,
    onAddFaceAnchor,
    onRemoveFaceAnchor,
    onResetFaceAnchors,
    onScaleFace,
    onUpdateFaceWarpParams,
  } = props;
  const {
    fullLm,
  } = props;
  return (
    <>
        {(anchorOrganTab === 'face' || anchorOrganTab === 'all') && (
          <div className="space-y-2.5">
            <div className="rounded-xl border border-cyan-500/35 bg-slate-950/60 p-2.5 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  <span className="font-bold text-cyan-300">
                    脸部外轮廓刚性边界 ({10 + fullLm.faceExtra.length} 点 · 附加 {fullLm.faceExtra.length}/{MAX_FACE_EXTRA})
                  </span>
                </div>
                <button
                  type="button"
                  onClick={onResetFaceAnchors}
                  className="min-h-[44px] sm:min-h-[38px] rounded-lg bg-white/10 px-2.5 py-1 text-[11px] text-slate-200 hover:bg-white/20 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  重置脸廓锚点
                </button>
              </div>
              <p className="text-[10.5px] leading-relaxed text-slate-300/90">
                用蓝绿色虚线紧贴左右脸颊、太阳穴、额顶与下颌贴合面部外缘。轮廓线内部会在转头/点头时整体刚性协同移动，线外平滑渐弱至背景，杜绝边缘与下颌撕裂。
              </p>
              <div className="flex flex-wrap items-center gap-1.5 border-t border-white/10 pt-2">
                <button
                  type="button"
                  onClick={onAddFaceAnchor}
                  disabled={fullLm.faceExtra.length >= MAX_FACE_EXTRA}
                  className="min-h-[44px] sm:min-h-[38px] rounded-lg bg-cyan-500/25 px-2.5 py-1 text-[11px] font-semibold text-cyan-200 disabled:opacity-40 cursor-pointer"
                >
                  + 加脸廓点
                </button>
                <button
                  type="button"
                  onClick={onToggleInsertFacePointMode}
                  disabled={fullLm.faceExtra.length >= MAX_FACE_EXTRA}
                  className={`min-h-[44px] sm:min-h-[38px] rounded-lg px-2.5 py-1 text-[11px] font-semibold disabled:opacity-40 cursor-pointer ${
                    insertFacePointMode
                      ? 'bg-cyan-400 text-slate-950 font-bold'
                      : 'bg-white/10 text-cyan-200 hover:bg-cyan-500/20'
                  }`}
                >
                  {insertFacePointMode ? '点线加点中...' : '沿脸廓线点击加点'}
                </button>
                <button
                  type="button"
                  onClick={onRemoveFaceAnchor}
                  disabled={fullLm.faceExtra.length === 0}
                  className="min-h-[44px] sm:min-h-[38px] rounded-lg bg-white/10 px-2.5 py-1 text-[11px] font-semibold text-slate-200 disabled:opacity-40 cursor-pointer"
                >
                  - 减点
                </button>
                <button
                  type="button"
                  onClick={() => onScaleFace?.(0.96)}
                  className="min-h-[44px] sm:min-h-[38px] rounded-lg bg-white/10 px-2.5 py-1 text-[11px] font-semibold text-slate-200 hover:bg-white/20 cursor-pointer"
                >
                  轮廓收窄 -4%
                </button>
                <button
                  type="button"
                  onClick={() => onScaleFace?.(1.04)}
                  className="min-h-[44px] sm:min-h-[38px] rounded-lg bg-white/10 px-2.5 py-1 text-[11px] font-semibold text-slate-200 hover:bg-white/20 cursor-pointer"
                >
                  轮廓外扩 +4%
                </button>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 border-t border-white/10 pt-2">
                <SliderRow
                  label="刚性外扩保护边距"
                  value={landmarks.faceRigidMargin ?? 8}
                  min={0}
                  max={48}
                  step={2}
                  onChange={(v) => onUpdateFaceWarpParams?.({ faceRigidMargin: v })}
                  editable
                  unit="px"
                  valueCls="text-cyan-200"
                  sliderCls="accent-cyan-400"
                />
                <SliderRow
                  label="边缘防撕裂羽化带"
                  value={landmarks.faceFeatherScale ?? 1}
                  min={0.5}
                  max={2.0}
                  step={0.05}
                  onChange={(v) => onUpdateFaceWarpParams?.({ faceFeatherScale: v })}
                  editable
                  unit="x"
                  valueCls="text-cyan-200"
                  sliderCls="accent-cyan-400"
                />
              </div>
            </div>
          </div>
        )}
    </>
  );
};
