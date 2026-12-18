// Eyebrow deformation sensitivity and eye/gaze dynamics controls.
// Split from App.tsx (behaviour-preserving modularization); JSX moved verbatim,
// former App locals arrive as props.
import {
  DEFAULT_EYEBROW_CONFIG,
  getEyebrowConfig,
  getEyeMotionConfig,
} from '../../lib/anchorStorage';
import {
  type EyebrowConfig,
  type EyeMotionConfig,
  type EyeMotionPresetId,
  type FaceLandmarks,
} from '../../types';

export interface BrowEyeMotionPanelProps {
  handleApplyEyeMotionPreset: (presetId: EyeMotionPresetId) => any;
  handleResetEyeMotionConfig: () => any;
  handleUpdateEyeMotionConfig: (patch: Partial<EyeMotionConfig>) => any;
  handleUpdateEyebrowConfig: (patch: Partial<EyebrowConfig>) => any;
  landmarks: FaceLandmarks;
}

export function BrowEyeMotionPanel(props: BrowEyeMotionPanelProps) {
  const {
    handleApplyEyeMotionPreset, handleResetEyeMotionConfig, handleUpdateEyeMotionConfig, handleUpdateEyebrowConfig,
    landmarks,
  } = props;
const browCfgPerf = getEyebrowConfig(landmarks);
  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <label
            htmlFor="perf-brow-sensitivity"
            className="text-xs font-medium text-slate-800 whitespace-nowrap"
          >
            Brow Deformation Sensitivity (眉毛形变敏感度)
          </label>
          <p className="text-[11px] text-slate-500">
            Scales emotion &amp; manual eyebrow arch/tilt amplitude
          </p>
        </div>
        <div className="flex flex-1 min-w-[190px] max-w-xs items-center gap-2.5">
          <input
            id="perf-brow-sensitivity"
            type="range"
            min={0.2}
            max={2.5}
            step={0.05}
            value={browCfgPerf.deformationSensitivity}
            onChange={(e) =>
              handleUpdateEyebrowConfig({
                deformationSensitivity: Number(e.target.value),
              })
            }
            className="h-1.5 flex-1 cursor-pointer accent-purple-600"
          />
          <span className="w-12 text-right font-mono text-xs tabular-nums text-slate-700">
            {Math.round(browCfgPerf.deformationSensitivity * 100)}%
          </span>
          {Math.abs(browCfgPerf.deformationSensitivity - 1.0) > 0.02 && (
            <button
              type="button"
              onClick={() =>
                handleUpdateEyebrowConfig({ deformationSensitivity: 1.0 })
              }
              className="rounded-md border border-slate-200 bg-white px-2 py-0.5 text-[11px] font-medium text-slate-600 hover:bg-slate-100 cursor-pointer whitespace-nowrap"
            >
              Reset
            </button>
          )}
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <label
            htmlFor="perf-brow-closure-coupling"
            className="text-xs font-medium text-slate-800 whitespace-nowrap"
          >
            Closure → Brow Coupling (眼帘闭合联动眉毛)
          </label>
          <p className="text-[11px] text-slate-500">
            Follow-down strength during blinks &amp; eyelid closure
          </p>
        </div>
        <div className="flex flex-1 min-w-[190px] max-w-xs items-center gap-2.5">
          <input
            id="perf-brow-closure-coupling"
            type="range"
            min={0}
            max={2.0}
            step={0.05}
            value={browCfgPerf.closureCoupling}
            onChange={(e) =>
              handleUpdateEyebrowConfig({
                closureCoupling: Number(e.target.value),
              })
            }
            className="h-1.5 flex-1 cursor-pointer accent-purple-600"
          />
          <span className="w-12 text-right font-mono text-xs tabular-nums text-slate-700">
            {Math.round(browCfgPerf.closureCoupling * 100)}%
          </span>
          {Math.abs(
            browCfgPerf.closureCoupling - DEFAULT_EYEBROW_CONFIG.closureCoupling
          ) > 0.02 && (
            <button
              type="button"
              onClick={() =>
                handleUpdateEyebrowConfig({
                  closureCoupling: DEFAULT_EYEBROW_CONFIG.closureCoupling,
                })
              }
              className="rounded-md border border-slate-200 bg-white px-2 py-0.5 text-[11px] font-medium text-slate-600 hover:bg-slate-100 cursor-pointer whitespace-nowrap"
            >
              Reset
            </button>
          )}
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <label
            htmlFor="perf-glabella-tightness"
            className="text-xs font-medium text-slate-800 whitespace-nowrap"
          >
            Glabella &amp; Nasal Root Tightness (眉心/鼻顶收紧褶皱紧度)
          </label>
          <p className="text-[11px] text-slate-500">
            Procerus &amp; corrugator nasal-bridge skin tightening and subtle creases when angry/furrowed
          </p>
        </div>
        <div className="flex flex-1 min-w-[190px] max-w-xs items-center gap-2.5">
          <input
            id="perf-glabella-tightness"
            type="range"
            min={0}
            max={2.0}
            step={0.05}
            value={browCfgPerf.glabellaTightness ?? 1.0}
            onChange={(e) =>
              handleUpdateEyebrowConfig({
                glabellaTightness: Number(e.target.value),
              })
            }
            className="h-1.5 flex-1 cursor-pointer accent-purple-600"
            title="Controls how strongly procerus & corrugator tighten skin above the nasal root and form micro-creases"
          />
          <span className="w-12 text-right font-mono text-xs tabular-nums text-slate-700">
            {Math.round((browCfgPerf.glabellaTightness ?? 1.0) * 100)}%
          </span>
          {Math.abs(
            (browCfgPerf.glabellaTightness ?? 1.0) -
              (DEFAULT_EYEBROW_CONFIG.glabellaTightness ?? 1.0)
          ) > 0.02 && (
            <button
              type="button"
              onClick={() =>
                handleUpdateEyebrowConfig({
                  glabellaTightness: DEFAULT_EYEBROW_CONFIG.glabellaTightness ?? 1.0,
                })
              }
              className="rounded-md border border-slate-200 bg-white px-2 py-0.5 text-[11px] font-medium text-slate-600 hover:bg-slate-100 cursor-pointer whitespace-nowrap"
            >
              Reset
            </button>
          )}
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <label
            htmlFor="perf-periocular-tension"
            className="text-xs font-medium text-slate-800 whitespace-nowrap"
          >
            Periocular Orbicularis Tension (眼周轮匝肌联动紧度)
          </label>
          <p className="text-[11px] text-slate-500">
            Outer-corner compression, Duchenne lower-lid cushion &amp; upper orbital hood linkage
          </p>
        </div>
        <div className="flex flex-1 min-w-[190px] max-w-xs items-center gap-2.5">
          <input
            id="perf-periocular-tension"
            type="range"
            min={0}
            max={2.0}
            step={0.05}
            value={browCfgPerf.periocularTension ?? 1.0}
            onChange={(e) =>
              handleUpdateEyebrowConfig({
                periocularTension: Number(e.target.value),
              })
            }
            className="h-1.5 flex-1 cursor-pointer accent-purple-600"
            title="Controls orbicularis oculi lateral canthus compression, lower-lid smile bulge, and supraorbital hood linkage"
          />
          <span className="w-12 text-right font-mono text-xs tabular-nums text-slate-700">
            {Math.round((browCfgPerf.periocularTension ?? 1.0) * 100)}%
          </span>
          {Math.abs(
            (browCfgPerf.periocularTension ?? 1.0) -
              (DEFAULT_EYEBROW_CONFIG.periocularTension ?? 1.0)
          ) > 0.02 && (
            <button
              type="button"
              onClick={() =>
                handleUpdateEyebrowConfig({
                  periocularTension: DEFAULT_EYEBROW_CONFIG.periocularTension ?? 1.0,
                })
              }
              className="rounded-md border border-slate-200 bg-white px-2 py-0.5 text-[11px] font-medium text-slate-600 hover:bg-slate-100 cursor-pointer whitespace-nowrap"
            >
              Reset
            </button>
          )}
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="text-xs font-medium text-slate-800 whitespace-nowrap">
            Speech Eyebrow Motion (说话眉毛肌肉微动)
          </div>
          <p className="text-[11px] text-slate-500">
            Dynamic frontalis bounce &amp; prosody wave while talking (disabled by default to avoid blinking conflict)
          </p>
        </div>
        <button
          type="button"
          onClick={() =>
            handleUpdateEyebrowConfig({
              speechProsodyMotion: !browCfgPerf.speechProsodyMotion,
            })
          }
          className={`rounded-md border px-3 py-1 text-xs font-medium transition-colors cursor-pointer ${
            Boolean(browCfgPerf.speechProsodyMotion)
              ? 'border-purple-600 bg-purple-600 text-white'
              : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-100'
          }`}
        >
          {Boolean(browCfgPerf.speechProsodyMotion) ? 'Enabled' : 'Disabled (默认禁止)'}
        </button>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="text-xs font-medium text-slate-800 whitespace-nowrap">
            Sub-Brow &amp; Lid Muscle Warp (眉下眼帘肌肉微动形变)
          </div>
          <p className="text-[11px] text-slate-500">
            Optional tissue stretch &amp; lid contour micro-deformation when brows &amp; eyelids link
          </p>
        </div>
        <button
          type="button"
          onClick={() =>
            handleUpdateEyebrowConfig({
              subBrowMuscleDeform: !browCfgPerf.subBrowMuscleDeform,
            })
          }
          className={`rounded-md border px-3 py-1 text-xs font-medium transition-colors cursor-pointer ${
            Boolean(browCfgPerf.subBrowMuscleDeform)
              ? 'border-purple-600 bg-purple-600 text-white'
              : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-100'
          }`}
        >
          {Boolean(browCfgPerf.subBrowMuscleDeform) ? 'Enabled' : 'Disabled'}
        </button>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="text-xs font-medium text-slate-800 whitespace-nowrap">
            Forehead Emotion Wrinkles (额头情绪褶皱)
          </div>
          <p className="text-[11px] text-slate-500">
            Optional forehead &amp; glabella creases during surprise, anger, worry, or sadness
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          {browCfgPerf.foreheadWrinkles && (
            <div className="flex items-center gap-2">
              <label
                htmlFor="perf-forehead-wrinkle-intensity"
                className="text-[11px] font-medium text-slate-600 whitespace-nowrap"
              >
                Depth
              </label>
              <input
                id="perf-forehead-wrinkle-intensity"
                type="range"
                min={0.2}
                max={2.0}
                step={0.05}
                value={browCfgPerf.foreheadWrinkleIntensity ?? 1.0}
                onChange={(e) =>
                  handleUpdateEyebrowConfig({
                    foreheadWrinkleIntensity: Number(e.target.value),
                  })
                }
                className="h-1.5 w-24 cursor-pointer accent-purple-600"
              />
              <span className="w-10 text-right font-mono text-xs tabular-nums text-slate-700">
                {Math.round((browCfgPerf.foreheadWrinkleIntensity ?? 1.0) * 100)}%
              </span>
            </div>
          )}
          <button
            type="button"
            onClick={() =>
              handleUpdateEyebrowConfig({
                foreheadWrinkles: !browCfgPerf.foreheadWrinkles,
              })
            }
            className={`rounded-md border px-3 py-1 text-xs font-medium transition-colors cursor-pointer ${
              browCfgPerf.foreheadWrinkles
                ? 'border-purple-600 bg-purple-600 text-white'
                : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-100'
            }`}
          >
            {browCfgPerf.foreheadWrinkles ? 'Enabled' : 'Disabled'}
          </button>
        </div>
      </div>

      {/* Eye & Gaze Dynamics card */}
      <div className="mt-4 border-t border-slate-100 pt-4">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-2.5">
          <div>
            <div className="flex items-center gap-2">
              <span className="text-xs font-semibold text-slate-800">
                Eye &amp; Gaze Dynamics (眼神与眼球运动规律)
              </span>
              <span className="rounded bg-purple-50 px-1.5 py-0.5 text-[10px] font-medium text-purple-700">
                {getEyeMotionConfig(landmarks).preset}
              </span>
            </div>
            <p className="text-[11px] text-slate-500">
              Parametric saccades, VOR head stabilization, pupil reactivity, tear glisten &amp; gaze wandering
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleResetEyeMotionConfig}
              className="rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-600 hover:bg-slate-100 cursor-pointer"
            >
              Reset
            </button>
            <button
              type="button"
              onClick={() => {
                const cur = getEyeMotionConfig(landmarks);
                handleUpdateEyeMotionConfig({ enabled: !cur.enabled });
              }}
              className={`rounded-md border px-3 py-1 text-xs font-medium transition-colors cursor-pointer ${
                getEyeMotionConfig(landmarks).enabled !== false
                  ? 'border-purple-600 bg-purple-600 text-white'
                  : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-100'
              }`}
            >
              {getEyeMotionConfig(landmarks).enabled !== false ? 'Enabled' : 'Disabled'}
            </button>
          </div>
        </div>

        {/* Presets Row */}
        <div className="grid grid-cols-3 sm:grid-cols-6 gap-1.5 mb-3">
          {[
            { id: 'natural' as const, label: '自然灵动' },
            { id: 'lively' as const, label: '活泼灵动' },
            { id: 'calm' as const, label: '沉稳温润' },
            { id: 'focused' as const, label: '锐利专注' },
            { id: 'shy' as const, label: '害羞闪躲' },
            { id: 'minimal' as const, label: '极简锁定' },
          ].map((p) => {
            const cfg = getEyeMotionConfig(landmarks);
            const isActive = cfg.preset === p.id;
            return (
              <button
                key={p.id}
                type="button"
                onClick={() => handleApplyEyeMotionPreset(p.id)}
                className={`rounded px-1.5 py-1 text-center text-[11px] font-medium transition-colors cursor-pointer ${
                  isActive
                    ? 'bg-purple-600 text-white shadow-xs'
                    : 'bg-slate-50 text-slate-700 hover:bg-slate-100 border border-slate-200/80'
                }`}
              >
                {p.label}
              </button>
            );
          })}
        </div>

        {/* Sliders Grid */}
        {getEyeMotionConfig(landmarks).enabled !== false && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-2.5 bg-slate-50/70 p-3 rounded-lg border border-slate-100">
            {[
              { key: 'saccadeIntensity' as const, label: '跳动幅度 (Saccade)', min: 0, max: 2.2, step: 0.05 },
              { key: 'saccadeFrequency' as const, label: '探索频率 (Cadence)', min: 0.25, max: 2.5, step: 0.05 },
              { key: 'saccadeSpeed' as const, label: '跳动速度 (Snap)', min: 0.4, max: 2.0, step: 0.05 },
              { key: 'gazeWanderRange' as const, label: '漫游范围 (Wander)', min: 0, max: 2.0, step: 0.05 },
              { key: 'eyeContactLock' as const, label: '视线对视锁定 (Lock)', min: 0, max: 1.5, step: 0.05 },
              { key: 'vorStabilization' as const, label: '前庭眼反射 VOR', min: 0, max: 1.5, step: 0.05 },
              { key: 'eyelidGazeFollow' as const, label: '眼睑随视线起伏', min: 0, max: 1.5, step: 0.05 },
              { key: 'pupilReactivity' as const, label: '瞳孔光反射与 hippus', min: 0, max: 2.0, step: 0.05 },
              { key: 'catchlightLiveliness' as const, label: '高光及泪膜水光', min: 0, max: 2.0, step: 0.05 },
              { key: 'blinkRate' as const, label: '眨眼频率 (Blink)', min: 0.2, max: 2.5, step: 0.05 },
            ].map((slider) => {
              const cfg = getEyeMotionConfig(landmarks);
              const val = cfg[slider.key];
              return (
                <div key={slider.key} className="flex items-center justify-between gap-2">
                  <label className="text-[11px] font-medium text-slate-600 truncate">
                    {slider.label}
                  </label>
                  <div className="flex items-center gap-2">
                    <input
                      type="range"
                      min={slider.min}
                      max={slider.max}
                      step={slider.step}
                      value={val}
                      onChange={(e) =>
                        handleUpdateEyeMotionConfig({
                          [slider.key]: Number(e.target.value),
                          preset: 'natural',
                        })
                      }
                      className="h-1.5 w-24 sm:w-28 cursor-pointer accent-purple-600"
                    />
                    <span className="w-10 text-right font-mono text-[11px] tabular-nums text-slate-700">
                      {Math.round(val * 100)}%
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </>
  );
}
