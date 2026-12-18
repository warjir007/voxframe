// Optional side-profile / off-axis lip-sync mouth perspective controls.
// Split from App.tsx (behaviour-preserving modularization); JSX moved verbatim,
// former App locals arrive as props.
import { getMouthPerspectiveConfig } from '../../core/anchorStorage';
import { type FaceLandmarks } from '../../core/types';
import { SliderRow } from '../ui/primitives';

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
            <span className="font-mono text-[11px] font-medium text-blue-700">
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
            className="rounded-md border border-blue-200 bg-blue-50 min-h-[44px] sm:min-h-[36px] px-2.5 py-1 text-[11px] font-medium text-blue-800 hover:bg-blue-100 transition-colors cursor-pointer whitespace-nowrap"
          >
            自动识别角度
          </button>
          <button
            type="button"
            onClick={handleToggleMouthPerspective}
            aria-pressed={isSideEnabled}
            className={`rounded-md border min-h-[44px] sm:min-h-[36px] px-2.5 py-1 text-[11px] font-semibold transition-colors cursor-pointer whitespace-nowrap ${
              isSideEnabled
                ? 'border-blue-600 bg-blue-600 text-white hover:bg-blue-700'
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
          className={`rounded-md border min-h-[44px] sm:min-h-[36px] px-2.5 py-1 text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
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
              className={`rounded-md border px-2 py-1 font-mono text-[11px] font-medium transition-colors min-h-[44px] sm:min-h-[36px] cursor-pointer whitespace-nowrap ${
                active
                  ? 'border-blue-600 bg-blue-600 text-white'
                  : 'border-slate-200 bg-white text-slate-700 hover:border-blue-300 hover:bg-blue-50'
              }`}
            >
              {preset.label}
            </button>
          );
        })}
      </div>

      {isSideEnabled && (
        <div className="grid grid-cols-1 gap-x-4 gap-y-3 pt-2 border-t border-slate-200/80 sm:grid-cols-2 lg:grid-cols-3">
          <SliderRow
            label="朝向角度 Yaw"
            value={persp.yawDeg}
            min={-90}
            max={90}
            step={1}
            onChange={(v) => handleUpdateMouthPerspective({ enabled: true, yawDeg: v })}
            format={(v) => `${v > 0 ? '+' : ''}${v}°`}
          />
          <SliderRow
            label="俯仰视角 Pitch"
            value={persp.pitchDeg}
            min={-35}
            max={35}
            step={1}
            onChange={(v) => handleUpdateMouthPerspective({ enabled: true, pitchDeg: v })}
            format={(v) => `${v > 0 ? '+' : ''}${v}°`}
          />
          <SliderRow
            label="齿舌 3D 转角同步"
            value={persp.teethTongueSync}
            min={0}
            max={1}
            step={0.05}
            onChange={(v) =>
              handleUpdateMouthPerspective({ enabled: true, teethTongueSync: v })
            }
            format={(v) => `${Math.round(v * 100)}%`}
          />
        </div>
      )}
    </div>
  );
}
