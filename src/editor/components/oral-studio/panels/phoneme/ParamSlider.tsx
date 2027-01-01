/** 音素参数滑杆（memo 化，拖动只重渲染自身）。 */
import React from 'react';

export interface ParamSliderProps {
  id: string;
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  accent?: string;
  format?: (v: number) => string;
  hint?: string;
  onChange: (v: number) => void;
}

export const ParamSlider: React.FC<ParamSliderProps> = React.memo(({
  id,
  label,
  value,
  min,
  max,
  step,
  accent = 'accent-indigo-600',
  format,
  hint,
  onChange,
}) => (
  <div className="min-w-0">
    <div className="flex items-center justify-between gap-1 text-[11.5px]">
      <label htmlFor={id} className="truncate font-medium text-slate-700" title={hint || label}>
        {label}
      </label>
      <span className="shrink-0 font-mono tabular-nums text-[11px] font-semibold text-slate-900">
        {format ? format(value) : value.toFixed(2)}
      </span>
    </div>
    <input
      id={id}
      type="range"
      min={min}
      max={max}
      step={step}
      value={value}
      onChange={(e) => onChange(Number(e.target.value))}
      className={`mt-1 h-1.5 w-full cursor-pointer ${accent}`}
    />
    {hint && <p className="mt-0.5 text-[10px] leading-tight text-slate-400 truncate">{hint}</p>}
  </div>
));
ParamSlider.displayName = 'ParamSlider';
