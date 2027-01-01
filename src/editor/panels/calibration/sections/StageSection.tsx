// 校准板块 · stage 领域分区（自 CastTab 拆分，JSX 与行为保持不变；窄 props）。
import type { BackdropMode } from '../../../../core/types';
import type { CastTabProps } from '../types';

export type StageSectionProps = Pick<
  CastTabProps,
  'avatarOffsetY' |
  'avatarScale' |
  'backdropMode' |
  'setAvatarOffsetY' |
  'setAvatarScale' |
  'setAvatarScaleInput' |
  'setBackdropMode'
>;

export function StageSection(props: StageSectionProps) {
  const {
    avatarOffsetY,
    avatarScale,
    backdropMode,
    setAvatarOffsetY,
    setAvatarScale,
    setAvatarScaleInput,
    setBackdropMode,
  } = props;
  return (
    <>
      {/* Group B2: Stage Standing Height & Backdrop Settings */}
      <div className="py-5 space-y-4 border-t border-slate-100">
        <div className="flex flex-col gap-0.5">
          <h3 className="text-sm font-semibold text-slate-900">
            舞台高度与背景 (Stage Standing Height & Backdrop)
          </h3>
          <p className="text-[11px] text-slate-500">
            调节人物在舞台上站立的垂直高度、身材比例缩放以及舞台背景模式
          </p>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          {/* Avatar Standing Vertical Height (avatarOffsetY) */}
          <div>
            <div className="flex items-center justify-between gap-2 text-xs">
              <label htmlFor="avatar-offset-y" className="font-medium text-slate-700">
                舞台站立高度 (Standing Height)
              </label>
              <div className="flex items-center gap-1.5">
                <span className="font-mono text-[11px] tabular-nums text-slate-900 font-semibold">
                  {(avatarOffsetY ?? 0) > 0 ? `+${avatarOffsetY}` : (avatarOffsetY ?? 0)} px
                </span>
                <button
                  type="button"
                  onClick={() => setAvatarOffsetY(0)}
                  className="rounded border border-slate-200 bg-white px-1.5 py-0.5 text-[10px] font-medium text-slate-600 hover:bg-slate-100 cursor-pointer"
                >
                  重置
                </button>
              </div>
            </div>
            <input
              id="avatar-offset-y"
              type="range"
              min={-120}
              max={120}
              step={2}
              value={avatarOffsetY ?? 0}
              onChange={(e) => setAvatarOffsetY(Number(e.target.value))}
              className="mt-2 h-1.5 w-full cursor-pointer accent-blue-600"
            />
            <div className="mt-1 flex justify-between text-[10px] text-slate-400 font-mono">
              <span>靠上 (-120px)</span>
              <span>居中 (0)</span>
              <span>靠下 (+120px)</span>
            </div>
          </div>

          {/* Avatar Scale / Stature */}
          <div>
            <div className="flex items-center justify-between gap-2 text-xs">
              <label htmlFor="avatar-scale-range" className="font-medium text-slate-700">
                人物身材缩放 (Stature Scale)
              </label>
              <span className="font-mono text-[11px] tabular-nums text-slate-900 font-semibold">
                {Math.round((avatarScale ?? 1.0) * 100)}%
              </span>
            </div>
            <input
              id="avatar-scale-range"
              type="range"
              min={0.4}
              max={1.3}
              step={0.05}
              value={avatarScale ?? 1.0}
              onChange={(e) => {
                const val = Number(e.target.value);
                setAvatarScale(val);
                setAvatarScaleInput(val.toFixed(2));
              }}
              className="mt-2 h-1.5 w-full cursor-pointer accent-blue-600"
            />
            <div className="mt-1 flex justify-between text-[10px] text-slate-400 font-mono">
              <span>微缩 (40%)</span>
              <span>标准 (100%)</span>
              <span>特写 (130%)</span>
            </div>
          </div>
        </div>

        {/* Backdrop Mode Selector */}
        <div className="pt-2">
          <label className="text-xs font-medium text-slate-700 block mb-1.5">
            舞台背景样式 (Backdrop Mode)
          </label>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            {[
              { id: 'stage-gradient', label: '舞台渐变', desc: '优雅暗色演播室' },
              { id: 'ambient-blur', label: '环境模糊', desc: '毛玻璃光晕' },
              { id: 'solid-dark', label: '纯黑背景', desc: '沉浸专业视效' },
              { id: 'transparent', label: '透明网格', desc: '棋盘格透明底' },
            ].map((mode) => {
              const active = (backdropMode ?? 'stage-gradient') === mode.id;
              return (
                <button
                  key={mode.id}
                  type="button"
                  onClick={() => setBackdropMode(mode.id as BackdropMode)}
                  className={`flex flex-col items-start rounded-lg border p-2 text-left transition-colors cursor-pointer min-h-[44px] ${
                    active
                      ? 'border-blue-600 bg-blue-50/60 ring-1 ring-blue-600 text-blue-950 font-semibold'
                      : 'border-slate-200 bg-white hover:border-slate-300 text-slate-700'
                  }`}
                >
                  <span className="text-xs">{mode.label}</span>
                  <span className="text-[10px] text-slate-400 truncate w-full mt-0.5">{mode.desc}</span>
                </button>
              );
            })}
          </div>
        </div>
      </div>

    </>
  );
}
