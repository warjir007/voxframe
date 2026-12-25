// Emotion debug panel (plan §7): VAD trajectory, per-source contributions,
// trigger reason. Personality/mood editing lives in the registry panel
// (emotion.* tuning params) — this panel is read-only, single entry each.
import { useEffect, useState } from 'react';
import {
  getEmotionDebug, subscribeEmotionDebug,
} from '../../../player/lib/emotion/state';
import { liveTurnClock } from '../../../player/lib/live/turnClock';

const SOURCE_LABELS: Record<string, string> = {
  manual: '手动', llm: '大模型标记', explicit: 'AI/聊天', schedule: '脚本',
  text: '文本分类', prosody: '语音韵律', context: '上下文评价',
};

function Bar({ label, value }: { label: string; value: number }) {
  const pct = Math.max(0, Math.min(100, ((value + 1) / 2) * 100));
  return (
    <div className="flex items-center gap-1.5 text-[11px] text-slate-600">
      <span className="w-14 shrink-0">{label}</span>
      <div className="relative h-1.5 flex-1 rounded bg-slate-200">
        <div className="absolute inset-y-0 left-1/2 w-px bg-slate-400" />
        <div
          className="absolute inset-y-0 rounded bg-blue-500"
          style={value >= 0
            ? { left: '50%', width: `${pct - 50}%` }
            : { left: `${pct}%`, width: `${50 - pct}%` }}
        />
      </div>
      <span className="w-10 shrink-0 text-right tabular-nums">{value.toFixed(2)}</span>
    </div>
  );
}

export function EmotionDebugPanel() {
  const [, setTick] = useState(0);
  useEffect(() => subscribeEmotionDebug(() => setTick((t) => t + 1)), []);
  useEffect(() => {
    const id = window.setInterval(() => setTick((t) => t + 1), 500);
    return () => window.clearInterval(id);
  }, []);
  const snap = getEmotionDebug();
  if (!snap) {
    return (
      <div className="space-y-2">
        <p className="text-[11px] text-slate-500">情绪引擎尚未运行（开始表演/通话后显示 V/A/D 轨迹）。性格参数在上方参数注册表的「情绪」组。</p>
        <pre className="overflow-x-auto rounded bg-slate-50 p-1.5 text-[10px] leading-relaxed text-slate-600">{liveTurnClock.debugSnapshot(0)}</pre>
      </div>
    );
  }
  const { output, trajectory } = snap;
  const points = (key: 'v' | 'a' | 'd') =>
    trajectory.map((p, i) => `${(i / Math.max(1, trajectory.length - 1)) * 100},${50 - p[key] * 45}`).join(' ');
  return (
    <div className="space-y-2" data-emotion-debug>
      <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
        <span className="rounded bg-blue-50 px-1.5 py-0.5 font-medium text-blue-700">
          {output.label} · 强度 {output.intensity.toFixed(2)}
        </span>
        {output.manualLock && <span className="rounded bg-amber-50 px-1.5 py-0.5 text-amber-700">手动锁定</span>}
        {output.reason && <span className="text-slate-500">原因：{output.reason}</span>}
      </div>
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="h-16 w-full rounded bg-slate-50">
        <line x1="0" y1="50" x2="100" y2="50" stroke="#cbd5e1" strokeWidth="0.5" />
        <polyline points={points('v')} fill="none" stroke="#2563eb" strokeWidth="1.2" />
        <polyline points={points('a')} fill="none" stroke="#dc2626" strokeWidth="1.2" />
        <polyline points={points('d')} fill="none" stroke="#059669" strokeWidth="1.2" />
      </svg>
      <div className="flex gap-3 text-[10px] text-slate-500">
        <span className="text-blue-600">— 愉悦 V</span>
        <span className="text-red-600">— 唤醒 A</span>
        <span className="text-emerald-600">— 掌控 D</span>
      </div>
      <Bar label="愉悦 V" value={output.vad.v} />
      <Bar label="唤醒 A" value={output.vad.a} />
      <Bar label="掌控 D" value={output.vad.d} />
      <Bar label="心境 V" value={output.mood.v} />
      <Bar label="心境 A" value={output.mood.a} />
      {Object.keys(output.contributions).length > 0 && (
        <p className="text-[11px] leading-snug text-slate-500">
          来源贡献：
          {Object.entries(output.contributions)
            .map(([k, w]) => `${SOURCE_LABELS[k] ?? k} ${Math.round((w ?? 0) * 100)}%`)
            .join(' · ')}
        </p>
      )}
      <p className="text-[11px] leading-snug text-slate-500">
        性格（基线/敏感度/外显/恢复）在参数注册表「情绪」组调整，全局或当前角色覆盖。
      </p>
      <pre className="overflow-x-auto rounded bg-slate-50 p-1.5 text-[10px] leading-relaxed text-slate-600">{liveTurnClock.debugSnapshot(performance.now() / 1000)}</pre>
    </div>
  );
}
