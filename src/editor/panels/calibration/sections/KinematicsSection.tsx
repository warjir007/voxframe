// 校准板块 · kinematics 领域分区（自 CastTab 拆分，JSX 与行为保持不变；窄 props）。
import { useEffect, useState } from 'react';
import { VISUAL_AUDIO_LEAD_FRAMES_25FPS } from '../../../../player/api/audioFeatures';
import { paramDefault } from '../../../../core/params/registry';
import { getParamValue, setOverride, subscribeTuning } from '../../../../core/params/tuningStore';
import type { CastTabProps } from '../types';

interface TransitionCtrl {
  id: string;
  label: string;
  min: number;
  max: number;
  step: number;
  fmt: (v: number) => string;
  hint: string;
}

const TRANSITION_CONTROLS: readonly TransitionCtrl[] = [
  {
    id: 'mouth.transition.flow', label: '口型连贯度',
    min: 0, max: 2, step: 0.05, fmt: (v) => (v === 0 ? '关闭' : `${Math.round(v * 100)}%`),
    hint: '整个嘴型的缓入缓出。调高更连贯柔和，调低更利落；闭唇音仍会闭合。',
  },
  {
    id: 'mouth.transition.glide', label: '大幅换型提前量',
    min: 0, max: 0.8, step: 0.05, fmt: (v) => `${Math.round(v * 100)}%`,
    hint: '唇形差异越大，越早从当前音素滑向下一音素。调高可减少停住后突然换型的感觉。',
  },
  {
    id: 'mouth.transition.softness', label: '过渡柔和度',
    min: 0, max: 1, step: 0.05, fmt: (v) => `${Math.round(v * 100)}%`,
    hint: '降低换型中段的速度峰值，不推迟到位时间。发音偏糊时调低。',
  },
  {
    id: 'mouth.transition.bridgeMs', label: '短音节衔接时长',
    min: 0, max: 100, step: 2, fmt: (v) => `${v}ms`,
    hint: '语音合成连读时优先留出的过渡时间，受音节长度和闭唇约束。0 表示只按比例衔接。',
  },
  {
    id: 'mouth.transition.springScale',
    label: '横向弹簧追踪速度',
    min: 0.5,
    max: 4.0,
    step: 0.05,
    fmt: (v) => `${v.toFixed(2)}x`,
    hint: '展唇/圆唇实时弹簧跟随倍速；调大更跟手、切换更利落，调小更柔和有脸颊惯性。',
  },
  {
    id: 'mouth.transition.leadMs',
    label: '横向弹簧预判提前',
    min: 0,
    max: 80,
    step: 2,
    fmt: (v) => `${Math.round(v)}ms`,
    hint: '根据目标速度提前预测下一嘴型，抵消连续切换滞后（建议 20–40ms）。',
  },
  {
    id: 'mouth.transition.fastFollow',
    label: '快语速与连读追随增强',
    min: 0,
    max: 2.0,
    step: 0.05,
    fmt: (v) => `${v.toFixed(2)}x`,
    hint: '语速加快或连读反转时自动提升口型响应并保留峰值；0 为关闭自动增强。',
  },
  {
    id: 'mouth.transition.dynSpeed',
    label: '离线口型动力学速度',
    min: 0.5,
    max: 3.0,
    step: 0.05,
    fmt: (v) => `${v.toFixed(2)}x`,
    hint: '控制音频预计算时间轴的平滑速度上限；下次播放新音频或重播时生效。',
  },
  {
    id: 'mouth.transition.overlapScale',
    label: '音素目标保持比例',
    min: 0.4,
    max: 1.0,
    step: 0.02,
    fmt: (v) => `${Math.round(v * 100)}%`,
    hint: '控制单个音素到位后再切向下一音素的比例；调高嘴型更清晰，调低更早过渡。',
  },
  {
    id: 'mouth.transition.bridgeScale',
    label: '连读跨音节过渡比例',
    min: 0.3,
    max: 1.6,
    step: 0.05,
    fmt: (v) => `${v.toFixed(2)}x`,
    hint: '控制相邻音节间的衔接窗口长度；调小减少跨字串扰，调大更顺滑连贯。',
  },
  {
    id: 'mouth.transition.roundLeadMs',
    label: '圆唇提前量（时间轴）',
    min: 0,
    max: 100,
    step: 2,
    fmt: (v) => `${Math.round(v)}ms`,
    hint: '控制 O/U 圆唇比开口提前多少毫秒开始聚拢（过大易抢占前一字）。',
  },
  {
    id: 'mouth.decay.fastMs',
    label: '连读开口衰减',
    min: 5,
    max: 120,
    step: 1,
    fmt: (v) => `${Math.round(v)}ms`,
    hint: '连读音节间开口回落的衰减时间；调小更快收口衔接下一个音节。',
  },
  {
    id: 'mouth.decay.pauseMs',
    label: '停顿开口衰减',
    min: 5,
    max: 160,
    step: 1,
    fmt: (v) => `${Math.round(v)}ms`,
    hint: '句间停顿时开口回落到闭合的时间常数；下次加载/重播音频时生效。',
  },
  {
    id: 'mouth.decay.cornerFastMs',
    label: '连读嘴角衰减',
    min: 5,
    max: 120,
    step: 1,
    fmt: (v) => `${Math.round(v)}ms`,
    hint: '连读时嘴角横向展/圆回落的衰减时间；调小切换更利落。',
  },
  {
    id: 'mouth.decay.cornerPauseMs',
    label: '停顿嘴角衰减',
    min: 5,
    max: 180,
    step: 1,
    fmt: (v) => `${Math.round(v)}ms`,
    hint: '停顿时嘴角放松归位的衰减时间；下次加载/重播音频时生效。',
  },
  {
    id: 'mouth.anticipation.openMs',
    label: '音频开口提前量',
    min: 0,
    max: 120,
    step: 2,
    fmt: (v) => `${Math.round(v)}ms`,
    hint: '预计算音频前瞻开口提前时长；下次加载/重播音频时生效。',
  },
  {
    id: 'mouth.anticipation.roundMs',
    label: '音频圆唇提前量',
    min: 0,
    max: 150,
    step: 2,
    fmt: (v) => `${Math.round(v)}ms`,
    hint: '预计算音频前瞻圆唇提前时长；下次加载/重播音频时生效。',
  },
];

const PERF_CONTROLS: readonly TransitionCtrl[] = [
  {
    id: 'mouth.perf.levelTolDeg',
    label: '水平快路径容差角',
    min: 0,
    max: 8,
    step: 0.1,
    fmt: (v) => `${v.toFixed(1)}°`,
    hint: '头部倾角小于该角度时走极速水平扫描路径；默认 0° 保持严格几何一致。',
  },
  {
    id: 'mouth.perf.warpQuality',
    label: '唇缘双三次采样',
    min: 0,
    max: 1,
    step: 1,
    fmt: (v) => (v >= 0.5 ? '双三次（精细）' : '双线性（极速）'),
    hint: '1 为高清双三次采样；0 切到极速双线性采样，大幅降低低配设备逐帧开销。',
  },
  {
    id: 'mouth.perf.skipDiffPx',
    label: '微小位移跳过阈值',
    min: 0.02,
    max: 0.3,
    step: 0.005,
    fmt: (v) => `${v.toFixed(3)}px`,
    hint: '偏移低于该阈值的皮肤像素直接透传原图；调大更省 CPU，默认 0.045px 无损。',
  },
  {
    id: 'mouth.perf.cavityQuant',
    label: '口腔缓存量化步长',
    min: 0.25,
    max: 2.5,
    step: 0.05,
    fmt: (v) => `${v.toFixed(2)}x`,
    hint: '调高放宽口腔离屏缓存复用粒度减少重绘；调低更细腻（默认 1.00x）。',
  },
  {
    id: 'mouth.perf.cavityLiveHz',
    label: '口腔高光刷新频率',
    min: 0,
    max: 4,
    step: 0.5,
    fmt: (v) => (v <= 0 ? '关闭' : `${v.toFixed(1)}Hz`),
    hint: '控制口腔内壁呼吸湿润高光的离屏刷新频率；设为 0 可完全跳过待机重绘。',
  },
  {
    id: 'mouth.perf.cavityDetail',
    label: '口腔内壁解剖细节',
    min: 0,
    max: 1,
    step: 1,
    fmt: (v) => (v >= 0.5 ? '开启' : '极简'),
    hint: '关闭后跳过咽腔穹窿、腭皱、颊壁多段渐变，减少口腔重绘耗时。',
  },
  {
    id: 'mouth.perf.creaseEnabled',
    label: '说话微褶皱逐像素着色',
    min: 0,
    max: 1,
    step: 1,
    fmt: (v) => (v >= 0.5 ? '开启' : '关闭'),
    hint: '控制说话时法令纹与嘴角动态微褶皱的逐像素明暗计算；关闭更流畅。',
  },
];

const DYNAMICS_CONTROLS: readonly TransitionCtrl[] = [
  {
    id: 'mouth.dynamics.openMinCut',
    label: '下颌最小截止频率',
    min: 8,
    max: 36,
    step: 0.5,
    fmt: (v) => `${v.toFixed(1)}Hz`,
    hint: 'One-Euro 滤波器对开合的基础截止频率；越大跟拍越快，越小越稳。',
  },
  {
    id: 'mouth.dynamics.shapeMinCut',
    label: '舌形最小截止频率',
    min: 6,
    max: 28,
    step: 0.5,
    fmt: (v) => `${v.toFixed(1)}Hz`,
    hint: '控制嘴型形态与舌位参数的基础跟踪截止频率。',
  },
  {
    id: 'mouth.dynamics.openBeta',
    label: '下颌速度响应斜率',
    min: 0.5,
    max: 8.0,
    step: 0.1,
    fmt: (v) => v.toFixed(1),
    hint: '快速开口/闭口时动态提高跟踪频率的灵敏斜率；调大减少爆破音滞后。',
  },
  {
    id: 'mouth.dynamics.openMaxStep',
    label: '单帧最大开口步幅',
    min: 0.08,
    max: 0.6,
    step: 0.01,
    fmt: (v) => v.toFixed(2),
    hint: '限制单帧开合最大跳变幅度，防止极端噪音导致的瞬闪。',
  },
  {
    id: 'mouth.dynamics.softCloseRatio',
    label: '停顿柔收口频率比例',
    min: 0.4,
    max: 1.1,
    step: 0.02,
    fmt: (v) => `${Math.round(v * 100)}%`,
    hint: '收口归零时的相对截止频率；调高收口更干脆，调低更柔和。',
  },
  {
    id: 'mouth.dynamics.bilabialSnap',
    label: '双唇音闭口敏捷倍率',
    min: 0.5,
    max: 2.0,
    step: 0.05,
    fmt: (v) => `${v.toFixed(2)}x`,
    hint: '控制 b/p/m 双唇爆破闭口的瞬态响应速度。',
  },
  {
    id: 'mouth.dynamics.tongueSpeed',
    label: '舌头追踪速度倍率',
    min: 0.5,
    max: 2.0,
    step: 0.05,
    fmt: (v) => `${v.toFixed(2)}x`,
    hint: '控制舌尖抬起、卷舌、前伸等参数的实时跟踪速率。',
  },
  {
    id: 'mouth.dynamics.spreadAttackOmega',
    label: '展唇弹簧启动刚度',
    min: 8,
    max: 40,
    step: 0.5,
    fmt: (v) => `${v.toFixed(1)}`,
    hint: '展唇（i/e/笑）启动瞬间的弹簧刚度；越大到位越快。',
  },
  {
    id: 'mouth.dynamics.spreadReleaseOmega',
    label: '展唇弹簧回弹刚度',
    min: 6,
    max: 35,
    step: 0.5,
    fmt: (v) => `${v.toFixed(1)}`,
    hint: '展唇向中性或圆唇回落时的弹簧刚度。',
  },
  {
    id: 'mouth.dynamics.roundAttackOmega',
    label: '圆唇弹簧启动刚度',
    min: 8,
    max: 45,
    step: 0.5,
    fmt: (v) => `${v.toFixed(1)}`,
    hint: '圆唇（o/u）聚拢启动瞬间的弹簧刚度；越大嘟嘴越利落。',
  },
  {
    id: 'mouth.dynamics.roundReleaseOmega',
    label: '圆唇弹簧回弹刚度',
    min: 6,
    max: 38,
    step: 0.5,
    fmt: (v) => `${v.toFixed(1)}`,
    hint: '圆唇放开切向下一音素时的弹簧刚度。',
  },
  {
    id: 'mouth.dynamics.springVMax',
    label: '横向弹簧最大速度倍率',
    min: 0.5,
    max: 3.0,
    step: 0.05,
    fmt: (v) => `${v.toFixed(2)}x`,
    hint: '放大或收紧展唇/圆唇弹簧的峰值角速度上限。',
  },
  {
    id: 'mouth.dynamics.peakPreserve',
    label: '连读尖峰保留强度',
    min: 0,
    max: 2.0,
    step: 0.05,
    fmt: (v) => `${v.toFixed(2)}x`,
    hint: '离线动力学中保留快速展/圆唇峰值的补偿强度；0 为关闭峰值补偿。',
  },
  {
    id: 'mouth.dynamics.accelLimit',
    label: '离线加速度上限倍率',
    min: 0.5,
    max: 3.0,
    step: 0.05,
    fmt: (v) => `${v.toFixed(2)}x`,
    hint: '控制离线时间轴二阶动力学加速度上限；下次播放/重播音频时生效。',
  },
];

function readControlValues(controls: readonly TransitionCtrl[]): Record<string, number> {
  const out: Record<string, number> = {};
  for (const c of controls) out[c.id] = getParamValue(c.id);
  return out;
}

interface TuningParamGroupProps {
  idPrefix: string;
  title: string;
  subtitle: string;
  resetLabel: string;
  controls: readonly TransitionCtrl[];
  collapsible?: boolean;
  defaultOpen?: boolean;
}

function TuningParamGroup({
  idPrefix,
  title,
  subtitle,
  resetLabel,
  controls,
  collapsible = false,
  defaultOpen = false,
}: TuningParamGroupProps) {
  const [values, setValues] = useState<Record<string, number>>(() => readControlValues(controls));
  useEffect(() => {
    const sync = () => setValues(readControlValues(controls));
    return subscribeTuning(sync);
  }, [controls]);

  const grid = (
    <div className="grid grid-cols-1 gap-x-5 gap-y-3 sm:grid-cols-2">
      {controls.map((ctrl) => {
        const val = values[ctrl.id] ?? paramDefault(ctrl.id);
        const inputId = `${idPrefix}-${ctrl.id.replace(/\./g, '-')}`;
        return (
          <div key={ctrl.id}>
            <div className="flex items-center justify-between gap-2 text-xs">
              <label
                htmlFor={inputId}
                title={ctrl.hint}
                className="font-medium text-slate-700"
              >
                {ctrl.label}
              </label>
              <span className="font-mono text-[11px] tabular-nums text-slate-900">
                {ctrl.fmt(val)}
              </span>
            </div>
            <input
              id={inputId}
              type="range"
              min={ctrl.min}
              max={ctrl.max}
              step={ctrl.step}
              value={val}
              title={ctrl.hint}
              onChange={(e) => setOverride('global', ctrl.id, Number(e.target.value))}
              className="mt-1.5 h-1.5 w-full cursor-pointer"
            />
            <p className="mt-0.5 text-[10.5px] leading-snug text-slate-500">
              {ctrl.hint}
            </p>
          </div>
        );
      })}
    </div>
  );

  const resetBtn = (
    <button
      type="button"
      onClick={(e) => {
        e.preventDefault();
        e.stopPropagation();
        for (const c of controls) {
          setOverride('global', c.id, paramDefault(c.id));
        }
      }}
      className="rounded-md border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-600 hover:bg-slate-50 min-h-[36px] sm:min-h-[30px] cursor-pointer whitespace-nowrap"
    >
      {resetLabel}
    </button>
  );

  if (collapsible) {
    return (
      <details
        open={defaultOpen}
        className="group rounded-lg border border-slate-200/90 bg-slate-50/70 p-3.5"
      >
        <summary className="flex cursor-pointer list-none flex-wrap items-center justify-between gap-2 [&::-webkit-details-marker]:hidden">
          <div>
            <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-900">
              <span className="inline-block text-[10px] text-slate-400 transition-transform group-open:rotate-90">
                ▶
              </span>
              <span>{title}</span>
              <span className="font-normal text-[11px] text-slate-500">
                （{controls.length} 项）
              </span>
            </div>
            <p className="text-[11px] text-slate-500">{subtitle}</p>
          </div>
          {resetBtn}
        </summary>
        <div className="mt-3 border-t border-slate-200/70 pt-3">{grid}</div>
      </details>
    );
  }

  return (
    <div className="rounded-lg border border-slate-200/90 bg-slate-50/70 p-3.5 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <div className="text-xs font-semibold text-slate-900">{title}</div>
          <p className="text-[11px] text-slate-500">{subtitle}</p>
        </div>
        {resetBtn}
      </div>
      {grid}
    </div>
  );
}

function MouthTransitionTuningGroup() {
  return (
    <TuningParamGroup
      idPrefix="transition"
      title="快语速与连读过渡调优"
      subtitle="调整即时生效并自动保存；离线动力学与音频提前量在下次播放/重播音频时生效"
      resetLabel="恢复过渡默认"
      controls={TRANSITION_CONTROLS}
    />
  );
}

function MouthPerformanceTuningGroup() {
  return (
    <TuningParamGroup
      idPrefix="perf"
      title="口型渲染性能调优"
      subtitle="实时权衡帧率与画质；默认值为零失真无损配置，低配设备可降采样或关闭逐像素微褶皱"
      resetLabel="恢复性能默认"
      controls={PERF_CONTROLS}
    />
  );
}

function MouthDynamicsTuningGroup() {
  return (
    <TuningParamGroup
      idPrefix="dynamics"
      title="口型追踪与弹簧高级参数"
      subtitle="底层 One-Euro 滤波、双唇爆破敏捷度与展/圆唇弹簧刚度参数；即时生效并自动保存"
      resetLabel="恢复高级参数默认"
      controls={DYNAMICS_CONTROLS}
      collapsible
    />
  );
}

export type KinematicsSectionProps = Pick<
  CastTabProps,
  'activeAnchorConfig' |
  'horizontalSensitivity' |
  'horizontalSensitivityInput' |
  'isLiveRef' |
  'mouthDamping' |
  'mouthResponse' |
  'sensitivity' |
  'sensitivityInput' |
  'setHorizontalSensitivity' |
  'setHorizontalSensitivityInput' |
  'setMouthDamping' |
  'setMouthResponse' |
  'setOralDebugActive' |
  'setSensitivity' |
  'setSensitivityInput' |
  'setSmoothing' |
  'setStudioInspectorTab' |
  'setVerticalSensitivity' |
  'setVerticalSensitivityInput' |
  'setVisualLeadFrames' |
  'setVisualLeadInput' |
  'smoothing' |
  'verticalSensitivity' |
  'verticalSensitivityInput' |
  'visualLeadFrames' |
  'visualLeadInput'
>;

export function KinematicsSection(props: KinematicsSectionProps) {
  const {
    activeAnchorConfig,
    horizontalSensitivity,
    horizontalSensitivityInput,
    isLiveRef,
    mouthDamping,
    mouthResponse,
    sensitivity,
    sensitivityInput,
    setHorizontalSensitivity,
    setHorizontalSensitivityInput,
    setMouthDamping,
    setMouthResponse,
    setOralDebugActive,
    setSensitivity,
    setSensitivityInput,
    setSmoothing,
    setStudioInspectorTab,
    setVerticalSensitivity,
    setVerticalSensitivityInput,
    setVisualLeadFrames,
    setVisualLeadInput,
    smoothing,
    verticalSensitivity,
    verticalSensitivityInput,
    visualLeadFrames,
    visualLeadInput,
  } = props;
  return (
    <>
      {/* Group C: Lip & Teeth Kinematics */}
      <div className="py-5 space-y-4">
        <div className="-mx-1 flex flex-wrap items-center justify-between gap-2 bg-white/95 px-1 py-2 backdrop-blur">
          <div className="flex flex-col gap-0.5">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-sm font-semibold text-slate-900">
                口型动力学
              </h3>
              <span className="text-[11px] text-slate-400">·</span>
              <span className="text-[11px] font-medium text-blue-700">
                {activeAnchorConfig ? activeAnchorConfig.name : 'Custom Profile'}
              </span>
            </div>
            <p className="text-[11px] text-slate-500">
              灵敏度、响应速度、抗抖阻尼与音频提前的唯一入口（口齿舌头页不再重复）；侧脸透视在锚点编辑器嘴巴部位调
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setSensitivity(1.25);
                setSensitivityInput('1.25');
                setVerticalSensitivity(1.0);
                setVerticalSensitivityInput('1.00');
                setHorizontalSensitivity(1.0);
                setHorizontalSensitivityInput('1.00');
                setSmoothing(0.25);
                setMouthResponse(1.25);
                setMouthDamping(0.25);
                setVisualLeadFrames(VISUAL_AUDIO_LEAD_FRAMES_25FPS);
                setVisualLeadInput(VISUAL_AUDIO_LEAD_FRAMES_25FPS.toFixed(2));
              }}
              className="rounded-md border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-600 hover:bg-slate-50 min-h-[44px] sm:min-h-[36px] cursor-pointer whitespace-nowrap"
            >
              恢复动力学默认
            </button>
          </div>
        </div>


        <div className="grid grid-cols-1 gap-x-5 gap-y-3.5 sm:grid-cols-2">
          <div>
            <div className="flex items-center justify-between gap-2 text-xs">
              <label
                htmlFor="jaw-sensitivity"
                title="Direct lip & jaw opening sensitivity multiplier"
                className="font-medium text-slate-700"
              >
                Lip Sensitivity
              </label>
              <div className="flex items-center gap-1">
                <input
                  id="jaw-sensitivity-number"
                  type="number"
                  min={0}
                  max={3.0}
                  step={0.05}
                  value={sensitivityInput}
                  aria-label="Lip Sensitivity multiplier"
                  onChange={(e) => {
                    const raw = e.target.value;
                    setSensitivityInput(raw);
                    if (raw.trim() === '' || raw === '.' || raw === '-.') {
                      return;
                    }
                    const num = Number(raw);
                    if (Number.isFinite(num)) {
                      const clamped = Math.round(Math.max(0, Math.min(3.0, num)) * 100) / 100;
                      setSensitivity(clamped);
                    }
                  }}
                  onBlur={() => {
                    const num = Number(sensitivityInput);
                    const next = Number.isFinite(num)
                      ? Math.round(Math.max(0, Math.min(3.0, num)) * 100) / 100
                      : sensitivity;
                    setSensitivity(next);
                    setSensitivityInput(next.toFixed(2));
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      (e.currentTarget as HTMLInputElement).blur();
                    }
                  }}
                  className="w-16 rounded border border-slate-200 bg-white min-h-[44px] sm:min-h-[32px] px-1.5 py-0.5 text-right font-mono text-[11px] tabular-nums text-slate-900 focus:border-blue-600 focus:outline-none"
                />
                <span className="font-mono text-[11px] text-slate-500">x</span>
              </div>
            </div>
            <input
              id="jaw-sensitivity"
              type="range"
              min={0}
              max={2.2}
              step={0.05}
              value={sensitivity}
              onChange={(e) => {
                const next = Math.round(Number(e.target.value) * 100) / 100;
                setSensitivity(next);
                setSensitivityInput(next.toFixed(2));
              }}
              title="Master lip & jaw sensitivity multiplier"
              className="mt-2 h-1.5 w-full cursor-pointer"
            />
          </div>

          <div>
            <div className="flex items-center justify-between gap-2 text-xs">
              <label
                htmlFor="vertical-jaw-sensitivity"
                title="Vertical jaw drop & mouth aperture opening sensitivity (纵向敏感度)"
                className="font-medium text-slate-700"
              >
                纵向敏感度 Vertical
              </label>
              <div className="flex items-center gap-1">
                <input
                  id="vertical-jaw-sensitivity-number"
                  type="number"
                  min={0}
                  max={2.5}
                  step={0.05}
                  value={verticalSensitivityInput}
                  aria-label="Vertical lip-sync sensitivity multiplier"
                  onChange={(e) => {
                    const raw = e.target.value;
                    setVerticalSensitivityInput(raw);
                    if (raw.trim() === '' || raw === '.' || raw === '-.') {
                      return;
                    }
                    const num = Number(raw);
                    if (Number.isFinite(num)) {
                      const clamped = Math.round(Math.max(0, Math.min(2.5, num)) * 100) / 100;
                      setVerticalSensitivity(clamped);
                    }
                  }}
                  onBlur={() => {
                    const num = Number(verticalSensitivityInput);
                    const next = Number.isFinite(num)
                      ? Math.round(Math.max(0, Math.min(2.5, num)) * 100) / 100
                      : verticalSensitivity;
                    setVerticalSensitivity(next);
                    setVerticalSensitivityInput(next.toFixed(2));
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      (e.currentTarget as HTMLInputElement).blur();
                    }
                  }}
                  className="w-16 rounded border border-slate-200 bg-white min-h-[44px] sm:min-h-[32px] px-1.5 py-0.5 text-right font-mono text-[11px] tabular-nums text-slate-900 focus:border-blue-600 focus:outline-none"
                />
                <span className="font-mono text-[11px] text-slate-500">x</span>
              </div>
            </div>
            <input
              id="vertical-jaw-sensitivity"
              type="range"
              min={0}
              max={2.5}
              step={0.05}
              value={verticalSensitivity}
              onChange={(e) => {
                const next = Math.round(Number(e.target.value) * 100) / 100;
                setVerticalSensitivity(next);
                setVerticalSensitivityInput(next.toFixed(2));
              }}
              title="Vertical jaw drop & mouth opening sensitivity (纵向敏感度)"
              className="mt-2 h-1.5 w-full cursor-pointer"
            />
          </div>

          <div>
            <div className="flex items-center justify-between gap-2 text-xs">
              <label
                htmlFor="horizontal-lip-sensitivity"
                title="Horizontal corner spread, smile stretch & O-pucker width sensitivity (横向敏感度)"
                className="font-medium text-slate-700"
              >
                横向敏感度 Horizontal
              </label>
              <div className="flex items-center gap-1">
                <input
                  id="horizontal-lip-sensitivity-number"
                  type="number"
                  min={0}
                  max={2.5}
                  step={0.05}
                  value={horizontalSensitivityInput}
                  aria-label="Horizontal lip-sync sensitivity multiplier"
                  onChange={(e) => {
                    const raw = e.target.value;
                    setHorizontalSensitivityInput(raw);
                    if (raw.trim() === '' || raw === '.' || raw === '-.') {
                      return;
                    }
                    const num = Number(raw);
                    if (Number.isFinite(num)) {
                      const clamped = Math.round(Math.max(0, Math.min(2.5, num)) * 100) / 100;
                      setHorizontalSensitivity(clamped);
                    }
                  }}
                  onBlur={() => {
                    const num = Number(horizontalSensitivityInput);
                    const next = Number.isFinite(num)
                      ? Math.round(Math.max(0, Math.min(2.5, num)) * 100) / 100
                      : horizontalSensitivity;
                    setHorizontalSensitivity(next);
                    setHorizontalSensitivityInput(next.toFixed(2));
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      (e.currentTarget as HTMLInputElement).blur();
                    }
                  }}
                  className="w-16 rounded border border-slate-200 bg-white min-h-[44px] sm:min-h-[32px] px-1.5 py-0.5 text-right font-mono text-[11px] tabular-nums text-slate-900 focus:border-blue-600 focus:outline-none"
                />
                <span className="font-mono text-[11px] text-slate-500">x</span>
              </div>
            </div>
            <input
              id="horizontal-lip-sensitivity"
              type="range"
              min={0}
              max={2.5}
              step={0.05}
              value={horizontalSensitivity}
              onChange={(e) => {
                const next = Math.round(Number(e.target.value) * 100) / 100;
                setHorizontalSensitivity(next);
                setHorizontalSensitivityInput(next.toFixed(2));
              }}
              title="Horizontal lip corner spread & O-pucker width sensitivity (横向敏感度)"
              className="mt-2 h-1.5 w-full cursor-pointer"
            />
            <p className="mt-1 text-[11px] text-slate-500">1.00x 为自然档（推荐）；曲线已柔和，调大只缓增、不再横向拉扯脸颊</p>
          </div>

          <div>
            <div className="flex items-center justify-between text-xs">
              <label
                htmlFor="mouth-response"
                title="Jaw & lip tracking speed — raise for zero-lag snappy speech transitions, lower for heavier inertia"
                className="font-medium text-slate-700"
              >
                Jaw Response
              </label>
              <span className="font-mono tabular-nums text-slate-900">
                {mouthResponse.toFixed(2)}x
              </span>
            </div>
            <input
              id="mouth-response"
              type="range"
              min={0.5}
              max={2.5}
              step={0.05}
              value={mouthResponse}
              onChange={(e) => setMouthResponse(Number(e.target.value))}
              title="Jaw & lip tracking speed — raise for zero-lag snappy transitions"
              className="mt-2 h-1.5 w-full cursor-pointer"
            />
          </div>

          <div>
            <div className="flex items-center justify-between text-xs">
              <label
                htmlFor="mouth-damping"
                title="Anti-jitter & C1 turnaround damping — 0% disables extra corner/mic-envelope delay; raise to smooth fast wide chatter"
                className="font-medium text-slate-700"
              >
                Anti-Jitter Damping
              </label>
              <span className="font-mono tabular-nums text-slate-900">
                {Math.round(mouthDamping * 100)}%
              </span>
            </div>
            <input
              id="mouth-damping"
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={mouthDamping}
              onChange={(e) => setMouthDamping(Number(e.target.value))}
              title="Anti-jitter & C1 turnaround damping — 0% for lowest lag, raise to tame rapid jitter"
              className="mt-2 h-1.5 w-full cursor-pointer"
            />
          </div>

          <div>
            <div className="flex items-center justify-between text-xs">
              <label
                htmlFor="mouth-smoothing"
                title="Filter smoothing strength — 0% passes direct curves cleanly; raise to blend noisy mic audio"
                className="font-medium text-slate-700"
              >
                Smoothing
              </label>
              <span className="font-mono tabular-nums text-slate-900">
                {Math.round(smoothing * 100)}%
              </span>
            </div>
            <input
              id="mouth-smoothing"
              type="range"
              min={0}
              max={0.85}
              step={0.05}
              value={smoothing}
              onChange={(e) => setSmoothing(Number(e.target.value))}
              className="mt-2 h-1.5 w-full cursor-pointer"
            />
          </div>

          <div>
            <div className="flex items-center justify-between gap-2 text-xs">
              <label
                htmlFor="visual-lead-frames"
                title="Shifts mouth keyframes relative to audio at 25fps (+ = mouth leads audio, - = mouth delays; 0.05f = 2ms)"
                className="font-medium text-slate-700"
              >
                Audio Lead
              </label>
              <div className="flex items-center gap-1">
                <span className="font-mono text-[10px] tabular-nums text-slate-400">
                  ({Math.round(visualLeadFrames * 40) >= 0 ? '+' : ''}
                  {Math.round(visualLeadFrames * 40)}ms)
                </span>
                <input
                  id="visual-lead-number"
                  type="number"
                  min={-10}
                  max={15}
                  step={0.05}
                  value={visualLeadInput}
                  aria-label="Audio Lead in frames (25fps)"
                  onChange={(e) => {
                    const raw = e.target.value;
                    setVisualLeadInput(raw);
                    if (raw.trim() === '' || raw === '-' || raw === '.' || raw === '-.') {
                      return;
                    }
                    const num = Number(raw);
                    if (Number.isFinite(num)) {
                      const clamped = Math.round(Math.max(-10, Math.min(15, num)) * 100) / 100;
                      setVisualLeadFrames(clamped);
                    }
                  }}
                  onBlur={() => {
                    const num = Number(visualLeadInput);
                    const next = Number.isFinite(num)
                      ? Math.round(Math.max(-10, Math.min(15, num)) * 100) / 100
                      : visualLeadFrames;
                    setVisualLeadFrames(next);
                    setVisualLeadInput(next.toFixed(2));
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      (e.currentTarget as HTMLInputElement).blur();
                    }
                  }}
                  className="w-16 rounded border border-slate-200 bg-white min-h-[44px] sm:min-h-[32px] px-1.5 py-0.5 text-right font-mono text-[11px] tabular-nums text-slate-900 focus:border-blue-600 focus:outline-none"
                />
                <span className="font-mono text-[11px] text-slate-500">f</span>
              </div>
            </div>
            <input
              id="visual-lead-frames"
              type="range"
              min={-10}
              max={15}
              step={0.05}
              value={visualLeadFrames}
              onChange={(e) => {
                const next = Math.round(Number(e.target.value) * 100) / 100;
                setVisualLeadFrames(next);
                setVisualLeadInput(next.toFixed(2));
              }}
              className="mt-2 h-1.5 w-full cursor-pointer"
            />
          </div>
        </div>

        <MouthTransitionTuningGroup />
        <MouthPerformanceTuningGroup />
        <MouthDynamicsTuningGroup />

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3">
          <span className="text-[11px] text-slate-500">
            牙齿、牙龈、舌头与大笑/O 型嘟嘴在口齿舌头页调
          </span>
          <button
            type="button"
            onClick={() => {
              setStudioInspectorTab('oral');
              if (!isLiveRef.current) setOralDebugActive(true);
            }}
            className="inline-flex items-center gap-1 text-xs font-semibold text-blue-600 hover:text-blue-700 hover:underline whitespace-nowrap cursor-pointer"
          >
            去口齿舌头 →
          </button>
        </div>

      </div>

    </>
  );
}
