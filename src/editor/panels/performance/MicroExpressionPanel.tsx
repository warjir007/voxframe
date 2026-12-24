// Mouth-corner micro-expression debug panel (nasolabial plan §6): the
// single manual entry for L/R cornerPull/cornerDown/dimple/cheekRaise/
// nasolabial. Registry runtime params are read-only display; tuning
// (nasolabial strength, micro intensity, idle toggle) lives in the
// registry panel "micro" group.
import { useEffect, useState } from 'react';
import {
  ZERO_MICRO, getMicroDebugOverride, setMicroDebugOverride,
  subscribeMicroDebug, linkedNasolabial, type MicroParams,
} from '../../../player/lib/emotion/microExpression';
import { chipCls } from './PickerSheet';

const FIELDS: Array<{ key: keyof MicroParams; label: string }> = [
  { key: 'cornerPullL', label: '嘴角上提·左' }, { key: 'cornerPullR', label: '嘴角上提·右' },
  { key: 'cornerDownL', label: '嘴角下压·左' }, { key: 'cornerDownR', label: '嘴角下压·右' },
  { key: 'dimpleL', label: '嘴角窝·左' }, { key: 'dimpleR', label: '嘴角窝·右' },
  { key: 'cheekRaiseL', label: '苹果肌·左' }, { key: 'cheekRaiseR', label: '苹果肌·右' },
  { key: 'nasolabialL', label: '法令纹·左' }, { key: 'nasolabialR', label: '法令纹·右' },
  { key: 'eyeSmile', label: '眼笑耦合' },
];

export function MicroExpressionPanel() {
  const [, setTick] = useState(0);
  useEffect(() => subscribeMicroDebug(() => setTick((t) => t + 1)), []);
  const override = getMicroDebugOverride();
  const value: MicroParams = override ?? ZERO_MICRO;
  const set = (key: keyof MicroParams, v: number) => {
    const next = { ...value, [key]: v };
    // Keep default linkage when pull/cheek moves and nasolabial untouched
    // by hand in this edit.
    if (key === 'cornerPullL' || key === 'cheekRaiseL') {
      next.nasolabialL = linkedNasolabial(next.cornerPullL, next.cheekRaiseL);
    }
    if (key === 'cornerPullR' || key === 'cheekRaiseR') {
      next.nasolabialR = linkedNasolabial(next.cornerPullR, next.cheekRaiseR);
    }
    setMicroDebugOverride(next);
  };
  return (
    <div className="space-y-2" data-micro-panel>
      <div className="flex flex-wrap items-center gap-1.5">
        <button type="button" className={chipCls(Boolean(override))}
          onClick={() => setMicroDebugOverride(override ? null : { ...ZERO_MICRO })}>
          手动调试{override ? '开' : '关'}
        </button>
        {override && (
          <button type="button" className={chipCls(false)}
            onClick={() => setMicroDebugOverride({ ...ZERO_MICRO })}>全部归零</button>
        )}
      </div>
      <p className="text-[11px] leading-snug text-slate-500">
        左右独立控制；法令纹默认联动 = clamp(0.6×上提 + 0.5×苹果肌)，也可单独拉。
        强度/空闲随机开关在参数注册表「微表情」组。闭唇时嘴角自动归零（口型优先）。
      </p>
      <div className="grid grid-cols-2 gap-x-3 gap-y-1.5">
        {FIELDS.map(({ key, label }) => (
          <label key={key} className="space-y-0.5">
            <div className="flex justify-between text-[11px] text-slate-600">
              <span>{label}</span>
              <span className="font-mono">{value[key].toFixed(2)}</span>
            </div>
            <input type="range" min={0} max={1} step={0.01} value={value[key]}
              disabled={!override}
              onChange={(e) => set(key, Number(e.target.value))}
              className="h-1 w-full cursor-pointer disabled:opacity-40" />
          </label>
        ))}
      </div>
    </div>
  );
}
