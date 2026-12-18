// Optional side-profile / off-axis lip-sync mouth perspective controls.
// Split from App.tsx (behaviour-preserving modularization); JSX moved verbatim,
// former App locals arrive as props.
import { getMouthPerspectiveConfig } from '../../lib/anchorStorage';
import { type FaceLandmarks } from '../../types';

export interface MouthPerspectivePanelProps {
  handleAutoEstimateMouthPerspective: () => any;
  handleToggleMouthPerspective: () => any;
  handleUpdateMouthPerspective: (patch: Partial<NonNullable<FaceLandmarks['mouthPerspective']>>) => any;
  landmarks: FaceLandmarks;
}

export function MouthPerspectivePanel(props: MouthPerspectivePanelProps) {
  const { handleAutoEstimateMouthPerspective, handleToggleMouthPerspective, handleUpdateMouthPerspective, landmarks } = props;
const persp = getMouthPerspectiveConfig(landmarks);
  const isSideEnabled = Boolean(landmarks.mouthPerspective?.enabled);
  return (
    <div className="rounded-lg border border-slate-200 bg-slate-50/70 px-3 py-2.5 space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="text-xs font-semibold text-slate-800">
            侧面对口型（可选 · 支持 3/4 斜角与 ±90° 正侧面）
          </span>
          {isSideEnabled && (
            <span className="font-mono text-[11px] font-medium text-cyan-700">
              Yaw {persp.yawDeg > 0 ? `+${persp.yawDeg}` : persp.yawDeg}° · Pitch{' '}
              {persp.pitchDeg > 0 ? `+${persp.pitchDeg}` : persp.pitchDeg}°
            </span>
          )}
        </div>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={handleAutoEstimateMouthPerspective}
            title="根据当前脸部与嘴巴锚点自动识别侧脸方向与角度"
            className="rounded-md border border-cyan-200 bg-cyan-50 px-2 py-1 text-[11px] font-medium text-cyan-800 hover:bg-cyan-100 transition-colors cursor-pointer whitespace-nowrap"
          >
            自动识别角度
          </button>
          <button
            type="button"
            onClick={handleToggleMouthPerspective}
            aria-pressed={isSideEnabled}
            className={`rounded-md border px-2.5 py-1 text-[11px] font-semibold transition-colors cursor-pointer whitespace-nowrap ${
              isSideEnabled
                ? 'border-cyan-600 bg-cyan-600 text-white hover:bg-cyan-700'
                : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100'
            }`}
          >
            {isSideEnabled ? '已开启侧面同步' : '关闭（正面对口型）'}
          </button>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-1.5">
        <button
          type="button"
          onClick={() => handleUpdateMouthPerspective({ enabled: false })}
          className={`rounded-md border px-2 py-1 text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
            !isSideEnabled
              ? 'border-slate-700 bg-slate-800 text-white'
              : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-100'
          }`}
        >
          正面默认
        </button>
        {(
          [
            { label: '-90° 正左侧脸', yaw: -90 },
            { label: '-45° 左侧斜', yaw: -45 },
            { label: '+45° 右侧斜', yaw: 45 },
            { label: '+90° 正右侧脸', yaw: 90 },
          ] as const
        ).map((preset) => {
          const active = isSideEnabled && Math.round(persp.yawDeg) === preset.yaw;
          return (
            <button
              key={preset.yaw}
              type="button"
              onClick={() =>
                handleUpdateMouthPerspective({ enabled: true, yawDeg: preset.yaw })
              }
              className={`rounded-md border px-2 py-1 font-mono text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
                active
                  ? 'border-cyan-600 bg-cyan-600 text-white'
                  : 'border-slate-200 bg-white text-slate-700 hover:border-cyan-300 hover:bg-cyan-50'
              }`}
            >
              {preset.label}
            </button>
          );
        })}
      </div>

      {isSideEnabled && (
        <div className="grid grid-cols-1 gap-x-4 gap-y-2 pt-1 border-t border-slate-200/80 sm:grid-cols-3">
          <label className="flex flex-col gap-1">
            <span className="flex justify-between text-[11px] text-slate-600">
              <span>朝向角度 Yaw</span>
              <span className="font-mono font-semibold text-cyan-700">
                {persp.yawDeg > 0 ? `+${persp.yawDeg}` : persp.yawDeg}°
              </span>
            </span>
            <input
              type="range"
              min={-90}
              max={90}
              step={1}
              value={persp.yawDeg}
              onChange={(e) =>
                handleUpdateMouthPerspective({
                  enabled: true,
                  yawDeg: Number(e.target.value),
                })
              }
              className="h-1.5 w-full accent-cyan-600 cursor-pointer"
            />
          </label>

          <label className="flex flex-col gap-1">
            <span className="flex justify-between text-[11px] text-slate-600">
              <span>俯仰视角 Pitch</span>
              <span className="font-mono font-semibold text-cyan-700">
                {persp.pitchDeg > 0 ? `+${persp.pitchDeg}` : persp.pitchDeg}°
              </span>
            </span>
            <input
              type="range"
              min={-35}
              max={35}
              step={1}
              value={persp.pitchDeg}
              onChange={(e) =>
                handleUpdateMouthPerspective({
                  enabled: true,
                  pitchDeg: Number(e.target.value),
                })
              }
              className="h-1.5 w-full accent-cyan-600 cursor-pointer"
            />
          </label>

          <label className="flex flex-col gap-1">
            <span className="flex justify-between text-[11px] text-slate-600">
              <span>齿舌 3D 转角同步</span>
              <span className="font-mono font-semibold text-cyan-700">
                {Math.round(persp.teethTongueSync * 100)}%
              </span>
            </span>
            <input
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={persp.teethTongueSync}
              onChange={(e) =>
                handleUpdateMouthPerspective({
                  enabled: true,
                  teethTongueSync: Number(e.target.value),
                })
              }
              className="h-1.5 w-full accent-cyan-600 cursor-pointer"
            />
          </label>
        </div>
      )}
    </div>
  );
}
