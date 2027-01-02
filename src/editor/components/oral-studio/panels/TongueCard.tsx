/**
 * 舌头样式与色泽（2D 舌头唯一入口）：样式大按钮网格 + 颜色大色块。
 * 手机上一眼看清、手指点得准；改动实时进真人预览并自动保存。
 */
import React from 'react';
import { createDefaultTongueShapeConfig, getTongueShapeConfigFast } from '../../../../core/dentalConfig';
import { TONGUE_STYLE_OPTIONS, TONGUE_SWATCHES } from '../constants';
import type { OralStudioViewModel } from '../types';
import { matchesQuery } from './tongueUi';

export const TongueCard: React.FC<
  Pick<OralStudioViewModel, 'dentalConfig' | 'onChangeDentalConfig'> & { query?: string }
> = ({ dentalConfig, onChangeDentalConfig, query = '' }) => {
  const tc = getTongueShapeConfigFast(dentalConfig);
  const showStyle = matchesQuery(query, '样式', 'style', ...TONGUE_STYLE_OPTIONS.map((o) => o.label));
  const showColor = matchesQuery(query, '颜色', '色泽', 'color', '取色');
  if (query.trim() && !showStyle && !showColor) return null;

  return (
    <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-3.5">
      <div className="flex items-center justify-between gap-2">
        <span className="text-[13px] font-semibold text-slate-900">显示与默认</span>
        <div className="flex gap-1.5">
          <button
            type="button"
            aria-pressed={tc.visible}
            onClick={() => onChangeDentalConfig({ ...dentalConfig, tongueConfig: { ...tc, visible: !tc.visible } })}
            className={`min-h-[40px] rounded-lg border px-3 text-[12.5px] font-medium cursor-pointer ${tc.visible ? 'border-pink-500 bg-pink-100 text-pink-800' : 'border-slate-300 bg-slate-100 text-slate-500'}`}
          >
            {tc.visible ? '显示中' : '已隐藏'}
          </button>
          <button
            type="button"
            onClick={() => onChangeDentalConfig({
              ...dentalConfig,
              tongueColor: 'auto',
              tongueStyle: 'anatomical',
              tongueConfig: createDefaultTongueShapeConfig('anatomical'),
            })}
            className="min-h-[40px] rounded-lg border border-slate-200 bg-white px-3 text-[12.5px] font-medium text-slate-600 cursor-pointer"
          >
            恢复默认
          </button>
        </div>
      </div>

      {showStyle && (
        <div>
          <div className="mb-1.5 text-[12px] font-medium text-slate-600">舌头样式</div>
          <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3">
            {TONGUE_STYLE_OPTIONS.map((opt) => {
              const active = (dentalConfig.tongueStyle || 'anatomical') === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => {
                    const defs = createDefaultTongueShapeConfig(opt.id);
                    onChangeDentalConfig({
                      ...dentalConfig,
                      tongueStyle: opt.id,
                      tongueConfig: {
                        ...tc,
                        widthScale: defs.widthScale,
                        tipSharpness: defs.tipSharpness,
                        forkDepth: defs.forkDepth,
                        sulcusDepth: defs.sulcusDepth,
                        sheenIntensity: defs.sheenIntensity,
                      },
                    });
                  }}
                  className={`min-h-[44px] rounded-lg border px-2 text-[13px] font-medium cursor-pointer ${active ? 'border-pink-600 bg-pink-600 text-white' : 'border-slate-200 bg-white text-slate-700'}`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {showColor && (
        <div>
          <div className="mb-1.5 flex items-center justify-between text-[12px] font-medium text-slate-600">
            <span>舌头颜色</span>
            <span className="font-mono text-[11.5px] text-slate-500">
              {dentalConfig.tongueColor && dentalConfig.tongueColor !== 'auto' ? dentalConfig.tongueColor : '自动'}
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => onChangeDentalConfig({ ...dentalConfig, tongueColor: 'auto' })}
              className={`min-h-[44px] rounded-lg border px-3 text-[12.5px] font-medium cursor-pointer ${!dentalConfig.tongueColor || dentalConfig.tongueColor === 'auto' ? 'border-pink-600 bg-pink-100 text-pink-800' : 'border-slate-200 bg-white text-slate-700'}`}
            >
              自动
            </button>
            {TONGUE_SWATCHES.map((hex) => (
              <button
                key={hex}
                type="button"
                aria-label={`舌头颜色 ${hex}`}
                aria-pressed={dentalConfig.tongueColor === hex}
                onClick={() => onChangeDentalConfig({ ...dentalConfig, tongueColor: hex })}
                className={`h-11 w-11 rounded-full border cursor-pointer ${dentalConfig.tongueColor === hex ? 'scale-110 border-slate-900 ring-2 ring-pink-400' : 'border-white shadow-sm'}`}
                style={{ backgroundColor: hex }}
              />
            ))}
            <label className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 text-[12.5px] text-slate-700 cursor-pointer">
              <input
                type="color"
                aria-label="自定义舌头颜色"
                value={dentalConfig.tongueColor && dentalConfig.tongueColor !== 'auto' ? dentalConfig.tongueColor : '#d6747e'}
                onChange={(e) => onChangeDentalConfig({ ...dentalConfig, tongueColor: e.target.value })}
                className="h-8 w-10 cursor-pointer border-0 bg-transparent p-0"
              />
              取色
            </label>
          </div>
        </div>
      )}
    </div>
  );
};
