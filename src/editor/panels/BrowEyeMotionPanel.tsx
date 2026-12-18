// Eyebrow deformation sensitivity and eye/gaze dynamics controls.
// Split from App.tsx (behaviour-preserving modularization); former App
// locals arrive as props. Layout: shared config primitives
// (src/app/ui/primitives), single blue accent, 44px touch targets;
// the 10 eye-motion fine sliders sit behind a collapsible section so the
// preset row stays the primary entry.
import {
  DEFAULT_EYEBROW_CONFIG,
  getEyebrowConfig,
  getEyeMotionConfig,
} from '../../core/anchorStorage';
import {
  type EyebrowConfig,
  type EyeMotionConfig,
  type EyeMotionPresetId,
  type FaceLandmarks,
} from '../../core/types';
import { CollapsibleSection, SectionHeader, SliderRow, ToggleChip } from '../ui/primitives';

export interface BrowEyeMotionPanelProps {
  handleApplyEyeMotionPreset: (presetId: EyeMotionPresetId) => any;
  handleResetEyeMotionConfig: () => any;
  handleUpdateEyeMotionConfig: (patch: Partial<EyeMotionConfig>) => any;
  handleUpdateEyebrowConfig: (patch: Partial<EyebrowConfig>) => any;
  landmarks: FaceLandmarks;
}

const pct = (v: number) => `${Math.round(v * 100)}%`;

export function BrowEyeMotionPanel(props: BrowEyeMotionPanelProps) {
  const {
    handleApplyEyeMotionPreset, handleResetEyeMotionConfig, handleUpdateEyeMotionConfig, handleUpdateEyebrowConfig,
    landmarks,
  } = props;
  const browCfgPerf = getEyebrowConfig(landmarks);
  const eyeCfg = getEyeMotionConfig(landmarks);
  const glabella = browCfgPerf.glabellaTightness ?? 1.0;
  const periocular = browCfgPerf.periocularTension ?? 1.0;
  const foreheadDepth = browCfgPerf.foreheadWrinkleIntensity ?? 1.0;

  const browSliders = [
    {
      label: 'Brow Deformation Sensitivity (眉毛形变敏感度)',
      hint: 'Scales emotion & manual eyebrow arch/tilt amplitude',
      value: browCfgPerf.deformationSensitivity,
      min: 0.2,
      max: 2.5,
      apply: (v: number) => handleUpdateEyebrowConfig({ deformationSensitivity: v }),
      resetTo: 1.0,
    },
    {
      label: 'Closure → Brow Coupling (眼帘闭合联动眉毛)',
      hint: 'Follow-down strength during blinks & eyelid closure',
      value: browCfgPerf.closureCoupling,
      min: 0,
      max: 2.0,
      apply: (v: number) => handleUpdateEyebrowConfig({ closureCoupling: v }),
      resetTo: DEFAULT_EYEBROW_CONFIG.closureCoupling,
    },
    {
      label: 'Glabella & Nasal Root Tightness (眉心/鼻顶收紧褶皱紧度)',
      hint: 'Procerus & corrugator nasal-bridge skin tightening and subtle creases when angry/furrowed',
      value: glabella,
      min: 0,
      max: 2.0,
      apply: (v: number) => handleUpdateEyebrowConfig({ glabellaTightness: v }),
      resetTo: DEFAULT_EYEBROW_CONFIG.glabellaTightness ?? 1.0,
    },
    {
      label: 'Periocular Orbicularis Tension (眼周轮匝肌联动紧度)',
      hint: 'Outer-corner compression, Duchenne lower-lid cushion & upper orbital hood linkage',
      value: periocular,
      min: 0,
      max: 2.0,
      apply: (v: number) => handleUpdateEyebrowConfig({ periocularTension: v }),
      resetTo: DEFAULT_EYEBROW_CONFIG.periocularTension ?? 1.0,
    },
  ];

  const browToggles = [
    {
      label: 'Speech Eyebrow Motion (说话眉毛肌肉微动)',
      hint: 'Dynamic frontalis bounce & prosody wave while talking (disabled by default to avoid blinking conflict)',
      active: Boolean(browCfgPerf.speechProsodyMotion),
      toggle: () =>
        handleUpdateEyebrowConfig({ speechProsodyMotion: !browCfgPerf.speechProsodyMotion }),
      activeText: 'Enabled',
      idleText: 'Disabled (默认禁止)',
    },
    {
      label: 'Sub-Brow & Lid Muscle Warp (眉下眼帘肌肉微动形变)',
      hint: 'Optional tissue stretch & lid contour micro-deformation when brows & eyelids link',
      active: Boolean(browCfgPerf.subBrowMuscleDeform),
      toggle: () =>
        handleUpdateEyebrowConfig({ subBrowMuscleDeform: !browCfgPerf.subBrowMuscleDeform }),
      activeText: 'Enabled',
      idleText: 'Disabled',
    },
  ];

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 gap-x-5 gap-y-3 sm:grid-cols-2">
        {browSliders.map((s) => (
          <SliderRow
            key={s.label}
            label={s.label}
            hint={s.hint}
            value={s.value}
            min={s.min}
            max={s.max}
            step={0.05}
            onChange={s.apply}
            format={pct}
            onReset={Math.abs(s.value - s.resetTo) > 0.02 ? () => s.apply(s.resetTo) : undefined}
            resetTitle="Reset"
          />
        ))}
      </div>

      <div className="space-y-3">
        {browToggles.map((t) => (
          <div key={t.label} className="flex flex-wrap items-center justify-between gap-2">
            <div className="min-w-0 flex-1 basis-56">
              <div className="text-xs font-medium text-slate-800">{t.label}</div>
              <p className="text-[11px] leading-snug text-slate-500">{t.hint}</p>
            </div>
            <ToggleChip active={t.active} onClick={t.toggle}>
              {t.active ? t.activeText : t.idleText}
            </ToggleChip>
          </div>
        ))}

        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="min-w-0 flex-1 basis-56">
            <div className="text-xs font-medium text-slate-800">
              Forehead Emotion Wrinkles (额头情绪褶皱)
            </div>
            <p className="text-[11px] leading-snug text-slate-500">
              Optional forehead &amp; glabella creases during surprise, anger, worry, or sadness
            </p>
          </div>
          <ToggleChip
            active={Boolean(browCfgPerf.foreheadWrinkles)}
            onClick={() =>
              handleUpdateEyebrowConfig({ foreheadWrinkles: !browCfgPerf.foreheadWrinkles })
            }
          >
            {browCfgPerf.foreheadWrinkles ? 'Enabled' : 'Disabled'}
          </ToggleChip>
        </div>
        {browCfgPerf.foreheadWrinkles && (
          <SliderRow
            label="Depth (额头褶皱深度)"
            value={foreheadDepth}
            min={0.2}
            max={2.0}
            step={0.05}
            onChange={(v) => handleUpdateEyebrowConfig({ foreheadWrinkleIntensity: v })}
            format={pct}
            className="sm:max-w-xs"
          />
        )}
      </div>

      {/* Eye & Gaze Dynamics card */}
      <div className="border-t border-slate-100 pt-4 space-y-3">
        <SectionHeader
          title={
            <>
              Eye &amp; Gaze Dynamics (眼神与眼球运动规律){' '}
              <span className="ml-1 rounded bg-blue-50 px-1.5 py-0.5 text-[10px] font-medium text-blue-700">
                {eyeCfg.preset}
              </span>
            </>
          }
          hint="Parametric saccades, VOR head stabilization, pupil reactivity, tear glisten & gaze wandering"
          right={
            <>
              <ToggleChip onClick={handleResetEyeMotionConfig}>Reset</ToggleChip>
              <ToggleChip
                active={eyeCfg.enabled !== false}
                onClick={() => handleUpdateEyeMotionConfig({ enabled: !eyeCfg.enabled })}
              >
                {eyeCfg.enabled !== false ? 'Enabled' : 'Disabled'}
              </ToggleChip>
            </>
          }
        />

        {/* Presets: primary entry, always visible */}
        <div className="grid grid-cols-3 gap-1.5">
          {[
            { id: 'natural' as const, label: '自然灵动' },
            { id: 'lively' as const, label: '活泼灵动' },
            { id: 'calm' as const, label: '沉稳温润' },
            { id: 'focused' as const, label: '锐利专注' },
            { id: 'shy' as const, label: '害羞闪躲' },
            { id: 'minimal' as const, label: '极简锁定' },
          ].map((p) => (
            <ToggleChip
              key={p.id}
              active={eyeCfg.preset === p.id}
              onClick={() => handleApplyEyeMotionPreset(p.id)}
              className="w-full"
            >
              {p.label}
            </ToggleChip>
          ))}
        </div>

        {/* Fine sliders: advanced, collapsed by default */}
        {eyeCfg.enabled !== false && (
          <CollapsibleSection title="眼球运动细调 (10 项)">
            <div className="grid grid-cols-1 gap-x-5 gap-y-3 sm:grid-cols-2">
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
              ].map((slider) => (
                <SliderRow
                  key={slider.key}
                  label={slider.label}
                  value={eyeCfg[slider.key]}
                  min={slider.min}
                  max={slider.max}
                  step={slider.step}
                  onChange={(v) =>
                    handleUpdateEyeMotionConfig({ [slider.key]: v, preset: 'natural' })
                  }
                  format={pct}
                />
              ))}
            </div>
          </CollapsibleSection>
        )}
      </div>
    </div>
  );
}
