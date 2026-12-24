// Duplex behaviour debug panel (plan §9): five state values live,
// triggered actions + reasons. Switches/intensity live in the registry
// panel (behavior.* tuning) — single entry each; this panel is read-only.
import { useEffect, useState } from 'react';
import {
  getBehaviorDebug, subscribeBehaviorDebug,
} from '../../../player/lib/behavior/engine';
import {
  requestBehaviorPlay, requestBehaviorCancel, type CuriousVariant,
} from '../../../player/lib/behavior/choreography';
import { chipCls } from './PickerSheet';

function Bar({ label, value }: { label: string; value: number }) {
  const pct = Math.max(0, Math.min(100, value * 100));
  return (
    <div className="flex items-center gap-1.5 text-[11px] text-slate-600">
      <span className="w-16 shrink-0">{label}</span>
      <div className="relative h-1.5 flex-1 rounded bg-slate-200">
        <div className="absolute inset-y-0 left-0 rounded bg-teal-500" style={{ width: `${pct}%` }} />
      </div>
      <span className="w-10 shrink-0 text-right tabular-nums">{value.toFixed(2)}</span>
    </div>
  );
}

export function BehaviorDebugPanel() {
  const [, setTick] = useState(0);
  const [intensity, setIntensity] = useState(0.6);
  const [speed, setSpeed] = useState(1);
  const [variant, setVariant] = useState<CuriousVariant>('standard');
  useEffect(() => subscribeBehaviorDebug(() => setTick((t) => t + 1)), []);

  const choreoControls = (
    <div className="space-y-1.5" data-choreography-debug>
      <div className="flex flex-wrap items-center gap-1.5">
        <button type="button" className={chipCls(false)}
          onClick={() => requestBehaviorPlay('curious', { intensity, speed, variant, side: 'left' })}>
          ▶ 好奇
        </button>
        <button type="button" className={chipCls(false)}
          onClick={() => requestBehaviorPlay('shy', { intensity, speed })}>
          ▶ 害羞
        </button>
        <button type="button" className={chipCls(false)} onClick={() => requestBehaviorCancel()}>
          取消
        </button>
        {([0.3, 0.6, 1.0] as const).map((v) => (
          <button key={v} type="button" className={chipCls(intensity === v)}
            onClick={() => setIntensity(v)}>{v.toFixed(1)}</button>
        ))}
        <button type="button" className={chipCls(speed === 0.25)}
          onClick={() => setSpeed(speed === 0.25 ? 1 : 0.25)}>0.25×</button>
      </div>
      <div className="flex flex-wrap items-center gap-1.5">
        {([['standard', '标准'], ['puzzled', '疑惑'], ['surprised', '惊喜好奇']] as const).map(([v, label]) => (
          <button key={v} type="button" className={chipCls(variant === v)}
            onClick={() => setVariant(v)}>{label}</button>
        ))}
        <span className="text-[10px] text-slate-500">强度/脸红开关在参数注册表 behavior 组</span>
      </div>
    </div>
  );
  const snap = getBehaviorDebug();
  if (!snap) {
    return (
      <div className="space-y-2">
        {choreoControls}
        <p className="text-[11px] text-slate-500">
          双工行为引擎尚未运行（开始表演/通话后显示状态；播放好奇/害羞需先开始表演）。
        </p>
      </div>
    );
  }
  const { state, offsets, lastEvents, history } = snap;
  const points = (key: 'speaking' | 'listening' | 'yielding') =>
    history.map((p, i) => `${(i / Math.max(1, history.length - 1)) * 100},${95 - p[key] * 90}`).join(' ');
  return (
    <div className="space-y-2" data-behavior-debug>
      {choreoControls}
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="h-14 w-full rounded bg-slate-50">
        <polyline points={points('speaking')} fill="none" stroke="#2563eb" strokeWidth="1.2" />
        <polyline points={points('listening')} fill="none" stroke="#059669" strokeWidth="1.2" />
        <polyline points={points('yielding')} fill="none" stroke="#dc2626" strokeWidth="1.2" />
      </svg>
      <div className="flex gap-3 text-[10px] text-slate-500">
        <span className="text-blue-600">— 说话</span>
        <span className="text-emerald-600">— 倾听</span>
        <span className="text-red-600">— 让话</span>
      </div>
      <Bar label="说话" value={state.speaking} />
      <Bar label="倾听" value={state.listening} />
      <Bar label="起音概率" value={state.onsetProb} />
      <Bar label="让话" value={state.yielding} />
      <Bar label="参与度" value={state.engagement} />
      <p className="text-[11px] leading-snug text-slate-500">
        偏移：点头 {offsets.pitchDeg.toFixed(1)}° · 歪头 {offsets.rollDeg.toFixed(1)}° ·
        抬眉 {offsets.browRaise.toFixed(2)} · 视线 {offsets.gazeX.toFixed(2)}/{offsets.gazeY.toFixed(2)} ·
        张嘴 {offsets.mouthPart.toFixed(2)} · 压嘴 {offsets.mouthDuck.toFixed(2)} ·
        前倾 {offsets.leanIn.toFixed(2)} · 脸红 {offsets.blush.toFixed(2)} ·
        嘴角 {offsets.cornerPull.toFixed(2)} · 抿嘴 {offsets.lipPressSoft.toFixed(2)} ·
        眼笑 {offsets.eyeSmile.toFixed(2)} · 耸肩 {offsets.shoulderLift.toFixed(2)}
      </p>
      {lastEvents.length > 0 && (
        <p className="text-[11px] leading-snug text-slate-500">
          最近动作：{lastEvents.map((e) => e.reason).join('；')}
        </p>
      )}
      <p className="text-[11px] leading-snug text-slate-500">
        总开关/强度/各动作开关在参数注册表「behavior」组；呼吸与心跳在「physiology」组。
      </p>
    </div>
  );
}
