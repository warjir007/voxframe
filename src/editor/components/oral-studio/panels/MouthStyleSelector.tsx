import React from 'react';
import { MOUTH_STYLE_OPTIONS } from '../../../../core/oralPresets';
import type { OralStudioViewModel } from '../types';

export const MouthStyleSelector: React.FC<Pick<OralStudioViewModel, 'mouthStyle' | 'onChangeMouthStyle'>> = ({ mouthStyle, onChangeMouthStyle }) => {
  return (
    <>
        <div className="rounded-lg border border-slate-200 bg-slate-50/70 px-3 py-2.5 space-y-1.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-semibold text-slate-800">
              嘴型结构模式（人像 / 动物嘴型 / 二次元）
            </span>
            <span className="hidden sm:inline text-[11px] text-slate-500">
              切换「猫咪嘴 :3 / 犬狐吻部 / 兔兔瓣嘴 / 鸟喙」将自动适配张合轮廓与牙舌配置
            </span>
          </div>
          <div className="vf-chiprow flex flex-nowrap sm:flex-wrap gap-1.5 overflow-x-auto no-scrollbar pb-0.5 sm:pb-0">
            {MOUTH_STYLE_OPTIONS.map((opt) => {
              const active = mouthStyle === opt.id;
              const isAnimal = opt.group === '动物';
              return (
                <button
                  key={opt.id}
                  type="button"
                  aria-pressed={active}
                  title={`切换为${opt.zh}嘴型结构`}
                  onClick={() => onChangeMouthStyle(opt.id)}
                  className={`inline-flex items-center gap-1 rounded-md border px-2.5 py-1 text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
                    active
                      ? 'border-blue-600 bg-blue-600 text-white'
                      : isAnimal
                        ? 'border-amber-200 bg-amber-50/60 text-amber-900 hover:border-amber-300 hover:bg-amber-100/70'
                        : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  <span>{opt.zh}</span>
                  <span className={`text-[10px] ${active ? 'text-blue-100' : 'text-slate-400'}`}>
                    {opt.label}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
    </>
  );
};
