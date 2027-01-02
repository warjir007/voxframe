/**
 * 3D 舌头编排控制（只含控件，预览在粘性预览列的 Tongue3DPreview）：
 * 形状 / 位置 / 外观 / 高级 四组折叠，手机上一次只看一组；
 * 每项改动立即写入 dentalConfig（自动保存到当前 Avatar profile），
 * 预览与说话口型同帧生效，无「应用」按钮。
 */
import React, { useState } from 'react';
import { clampTongue3D, DEFAULT_TONGUE_3D, TONGUE_3D_RANGES, type Tongue3DConfig } from '../../../../core/tongue3d';
import { getTongueShapeConfigFast } from '../../../../core/dentalConfig';
import type { OralStudioViewModel } from '../types';
import { BigSlider, TongueGroup, matchesQuery } from './tongueUi';

type RangeKey = keyof typeof TONGUE_3D_RANGES;

const GROUPS: Array<{ title: string; summary: string; keys: RangeKey[]; defaultOpen?: boolean }> = [
  { title: '形状', summary: '宽 · 长 · 厚 · 舌根 · 舌面 · 侧缘', keys: ['width', 'length', 'thickness', 'tip', 'arch', 'groove', 'root', 'bladeWidth', 'lateral', 'frenulum'], defaultOpen: true },
  { title: '位置', summary: '卷曲 · 前伸 · 上下 · 大小', keys: ['curl', 'protrude', 'offsetY', 'size'] },
  { title: '外观', summary: '高光 · 颗粒 · 颜色', keys: ['gloss', 'papillae'] },
];

export const Tongue3DPanel: React.FC<
  Pick<OralStudioViewModel, 'dentalConfig' | 'onChangeDentalConfig'> & { query?: string }
> = ({ dentalConfig, onChangeDentalConfig, query = '' }) => {
  const tc = getTongueShapeConfigFast(dentalConfig);
  const config = tc.real3d ?? DEFAULT_TONGUE_3D;
  const [note, setNote] = useState('');
  const searching = query.trim().length > 0;

  const save = (next: Tongue3DConfig) =>
    onChangeDentalConfig({ ...dentalConfig!, tongueConfig: { ...tc, real3d: next } });

  const groupVisible = (keys: RangeKey[]) =>
    keys.some((k) => matchesQuery(query, TONGUE_3D_RANGES[k][2], k));
  const colorVisible = matchesQuery(query, '颜色', 'color', '外观');
  const anyVisible = GROUPS.some((g) => groupVisible(g.keys)) || colorVisible
    || matchesQuery(query, '3d舌头', '启用', '重置', 'json', '高级');
  if (searching && !anyVisible) return null;

  return (
    <div className="space-y-2.5">
      <button
        type="button"
        role="switch"
        aria-checked={config.enabled}
        onClick={() => save({ ...config, enabled: !config.enabled })}
        className={`flex min-h-[52px] w-full items-center justify-between gap-3 rounded-xl border px-3.5 py-2.5 text-left cursor-pointer ${config.enabled ? 'border-pink-300 bg-pink-50' : 'border-slate-200 bg-white'}`}
      >
        <span>
          <span className="block text-[13.5px] font-semibold text-slate-900">使用真 3D 舌头</span>
          <span className="block text-[11px] text-slate-500">
            {config.enabled ? '说话时用这条舌头，改动实时生效' : '关着也能先编排形状，上方预览实时显示'}
          </span>
        </span>
        <span className={`relative h-7 w-12 shrink-0 rounded-full transition-colors ${config.enabled ? 'bg-pink-600' : 'bg-slate-300'}`}>
          <span className={`absolute top-0.5 h-6 w-6 rounded-full bg-white shadow transition-all ${config.enabled ? 'left-[22px]' : 'left-0.5'}`} />
        </span>
      </button>

      {GROUPS.map((g) => {
        if (searching && !groupVisible(g.keys) && !(g.title === '外观' && colorVisible)) return null;
        return (
          <TongueGroup key={g.title} title={g.title} summary={g.summary} defaultOpen={g.defaultOpen} forceOpen={searching}>
            {g.keys
              .filter((k) => matchesQuery(query, TONGUE_3D_RANGES[k][2], k))
              .map((k) => {
                const [min, max, label] = TONGUE_3D_RANGES[k];
                return (
                  <BigSlider
                    key={k}
                    label={label}
                    min={min}
                    max={max}
                    value={config[k]}
                    onChange={(n) => save({ ...config, [k]: n })}
                  />
                );
              })}
            {g.title === '外观' && colorVisible && (
              <div className="flex min-h-[52px] items-center justify-between gap-3 py-1">
                <span className="text-[13px] font-medium text-slate-800">舌头颜色</span>
                <span className="flex items-center gap-2">
                  <span className="font-mono text-[12px] text-slate-500">{config.color}</span>
                  <input
                    type="color"
                    aria-label="3D 舌头颜色"
                    value={config.color}
                    onChange={(e) => save({ ...config, color: e.target.value })}
                    className="h-11 w-14 cursor-pointer rounded-lg border border-slate-200 bg-white p-1"
                  />
                </span>
              </div>
            )}
          </TongueGroup>
        );
      })}

      <TongueGroup title="高级" summary="重置 · 参数 JSON" forceOpen={searching && matchesQuery(query, '重置', 'json', '高级')}>
        <div className="flex flex-col gap-2 pt-1.5">
          <button
            type="button"
            className="min-h-[44px] rounded-lg border border-slate-200 bg-white px-3 text-[13px] font-medium text-slate-700 cursor-pointer"
            onClick={() => { save({ ...DEFAULT_TONGUE_3D, enabled: config.enabled }); setNote('已重置为默认形状'); }}
          >
            重置 3D 舌头形状
          </button>
          <button
            type="button"
            className="min-h-[44px] rounded-lg border border-slate-200 bg-white px-3 text-[13px] font-medium text-slate-700 cursor-pointer"
            onClick={() => navigator.clipboard.writeText(JSON.stringify(config, null, 2))
              .then(() => setNote('参数已复制'), () => setNote('复制失败'))}
          >
            复制参数 JSON
          </button>
          <button
            type="button"
            className="min-h-[44px] rounded-lg border border-slate-200 bg-white px-3 text-[13px] font-medium text-slate-700 cursor-pointer"
            onClick={() => {
              const text = window.prompt('粘贴舌头参数 JSON');
              if (!text) return;
              try { save({ ...clampTongue3D(JSON.parse(text)), enabled: true }); setNote('参数已导入并启用'); }
              catch { setNote('JSON 格式不对'); }
            }}
          >
            导入参数 JSON
          </button>
        </div>
      </TongueGroup>
      {note && <p role="status" className="px-1 text-[12px] text-slate-500">{note}</p>}
    </div>
  );
};
