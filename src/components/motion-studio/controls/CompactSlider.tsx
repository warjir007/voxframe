/** Shared compact labelled slider control for inspector panels. */
import React from 'react';

export interface CompactSliderProps {
  label: string;
  hint?: string;
  value: number;
  min: number;
  max: number;
  step: number;
  unit?: string;
  onChange: (val: number) => void;
}

export const CompactSlider: React.FC<CompactSliderProps> = ({
  label,
  hint,
  value,
  min,
  max,
  step,
  unit = '',
  onChange,
}) => {
  const display =
    step < 0.1
      ? value.toFixed(2)
      : step < 1
        ? value.toFixed(1)
        : String(Math.round(value));
  return (
    <label className="flex flex-col gap-1.5 py-0.5">
      <div className="flex items-center justify-between gap-2 text-xs">
        <span className="font-medium text-slate-700">{label}</span>
        <span className="font-mono text-[11px] tabular-nums text-slate-500">
          {display}
          {unit}
        </span>
      </div>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="h-2.5 sm:h-1.5 w-full cursor-pointer accent-blue-600 touch-pan-y"
      />
      {hint && <span className="text-[10px] text-slate-400">{hint}</span>}
    </label>
  );
};
