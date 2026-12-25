// Parameter panel generated from core/params/registry.ts — the single
// definition source. No hand-written sliders: groups, ranges, steps,
// labels and advanced flags all come from ParamDef.ui. Tuning params are
// editable (global / current-character scope, persisted); runtime params
// are read-only here because their producers own them every frame.
// Params with wired=false render disabled with a 未接线 badge instead of
// pretending to work.
import { useEffect, useMemo, useState } from 'react';
import { PARAM_DEFS, type ParamDef } from '../../../core/params/registry';
import {
  clearOverrides, getOverrides, getParamValue, setOverride,
  subscribeTuning, tuningLoadWarnings, type TuningScope,
} from '../../../core/params/tuningStore';
import { chipCls } from './PickerSheet';

const GROUP_LABELS: Record<string, string> = {
  mouth: '口型', tongue: '舌头', head: '头部', neck: '颈部', hair: '头发',
  eyes: '眼睛', brows: '眉毛', expression: '表情', render: '渲染', emotion: '情绪', micro: '微表情',
  physiology: '生理（呼吸/心跳）', behavior: '双工行为',
};

function formatValue(def: ParamDef, v: number): string {
  const step = def.ui?.step ?? 0.01;
  const digits = step >= 1 ? 0 : step >= 0.1 ? 1 : step >= 0.01 ? 2 : 3;
  return `${v.toFixed(digits)}${def.unit === 'deg' ? '°' : def.unit === 'ms' ? 'ms' : ''}`;
}

export function ParamRegistryPanel() {
  const [, setTick] = useState(0);
  const [scope, setScope] = useState<TuningScope>('character');
  const [search, setSearch] = useState('');
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [onlyModified, setOnlyModified] = useState(false);
  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>({ mouth: true });

  useEffect(() => subscribeTuning(() => setTick((t) => t + 1)), []);

  const overrides = getOverrides(scope);
  const warnings = tuningLoadWarnings();

  const groups = useMemo(() => {
    const q = search.trim().toLowerCase();
    const byGroup = new Map<string, ParamDef[]>();
    for (const def of PARAM_DEFS) {
      if (!showAdvanced && def.ui?.advanced) continue;
      if (onlyModified && overrides[def.id] === undefined) continue;
      if (q && !def.id.toLowerCase().includes(q) && !def.label.includes(q)) continue;
      const group = def.ui?.group ?? def.id.split('.')[0];
      byGroup.set(group, [...(byGroup.get(group) ?? []), def]);
    }
    return [...byGroup.entries()];
  }, [search, showAdvanced, onlyModified, overrides]);

  const modifiedCount = Object.keys(overrides).length;

  return (
    <div className="space-y-2" data-param-panel>
      <div className="flex flex-wrap items-center gap-1.5">
        <button type="button" className={chipCls(scope === 'global')}
          onClick={() => setScope('global')}>全局</button>
        <button type="button" className={chipCls(scope === 'character')}
          onClick={() => setScope('character')}>当前角色</button>
        <button type="button" className={chipCls(showAdvanced)}
          onClick={() => setShowAdvanced((v) => !v)}>高级</button>
        <button type="button" className={chipCls(onlyModified)}
          onClick={() => setOnlyModified((v) => !v)}>只看已修改</button>
        {modifiedCount > 0 && (
          <button type="button" className={chipCls(false)}
            onClick={() => clearOverrides(scope)}>
            复位{scope === 'global' ? '全局' : '角色'}（{modifiedCount}）
          </button>
        )}
      </div>
      <input
        value={search}
        onChange={(e) => setSearch(e.target.value)}
        placeholder="搜索参数（中文名或 id）"
        className="w-full rounded-md border border-slate-200 bg-white px-2 py-1.5 text-[12px] text-slate-800 focus:border-blue-600 focus:outline-none"
      />
      <p className="text-[11px] leading-snug text-slate-500">
        调参即时生效并保存（全局 → 当前角色覆盖）。运行时参数由生产者每帧写入，此处只读；
        标「未接线」的参数尚无消费者，暂不可调。
      </p>
      {warnings.length > 0 && (
        <div className="rounded-md bg-amber-50 px-2 py-1.5 text-[11px] text-amber-700">
          {warnings.map((w, i) => (
            <div key={i}>{w.id}: {w.message}</div>
          ))}
        </div>
      )}
      {groups.length === 0 && (
        <p className="py-3 text-center text-[12px] text-slate-400">没有匹配的参数</p>
      )}
      {groups.map(([group, defs]) => {
        const open = openGroups[group] ?? false;
        return (
          <div key={group} className="overflow-hidden rounded-lg border border-slate-200 bg-white">
            <button
              type="button"
              className="flex w-full items-center justify-between px-2.5 py-2 text-left text-[12px] font-semibold text-slate-700"
              onClick={() => setOpenGroups((g) => ({ ...g, [group]: !open }))}
            >
              <span>{GROUP_LABELS[group] ?? group}</span>
              <span className="text-[11px] font-normal text-slate-400">
                {defs.length} 项 {open ? '▾' : '▸'}
              </span>
            </button>
            {open && (
              <div className="divide-y divide-slate-100 border-t border-slate-100">
                {defs.map((def) => {
                  const editable = def.layer === 'tuning' && def.wired !== false;
                  const modified = overrides[def.id] !== undefined;
                  const value = editable || def.layer === 'tuning'
                    ? (overrides[def.id] ?? getParamValue(def.id))
                    : def.default;
                  return (
                    <div key={def.id} className="px-2.5 py-1.5" data-param-id={def.id}>
                      <div className="flex items-center justify-between gap-2">
                        <span className="min-w-0 truncate text-[12px] text-slate-700">
                          {modified && <span className="mr-1 inline-block h-1.5 w-1.5 rounded-full bg-blue-600 align-middle" />}
                          {def.label}
                          <span className="ml-1 font-mono text-[10px] text-slate-400">{def.id}</span>
                          {def.wired === false && (
                            <span className="ml-1 rounded bg-slate-100 px-1 text-[10px] text-slate-500">未接线</span>
                          )}
                          {def.layer === 'runtime' && (
                            <span className="ml-1 rounded bg-slate-100 px-1 text-[10px] text-slate-500">运行时只读</span>
                          )}
                        </span>
                        <span className="flex shrink-0 items-center gap-1.5">
                          <span className="font-mono text-[11px] text-slate-600">
                            {formatValue(def, value)}
                          </span>
                          {modified && (
                            <button type="button" className="text-[11px] text-blue-600"
                              onClick={() => setOverride(scope, def.id, null)}>复位</button>
                          )}
                        </span>
                      </div>
                      <input
                        type="range"
                        min={def.min}
                        max={def.max}
                        step={def.ui?.step ?? 0.01}
                        value={value}
                        disabled={!editable}
                        onChange={(e) => setOverride(scope, def.id, Number(e.target.value))}
                        className="h-1 w-full cursor-pointer disabled:cursor-not-allowed disabled:opacity-40"
                        aria-label={def.label}
                      />
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
