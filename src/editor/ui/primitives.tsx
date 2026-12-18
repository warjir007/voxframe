// Shared configuration-UI primitives (presentation only, light theme).
//
// Mirrors the API of the anchor editor's dark-theme primitives
// (src/components/anchor-editor/shared.tsx: SliderRow / ToggleChip /
// CollapsibleSection / SectionHeader) so both surfaces share one control
// vocabulary, but styled for the light config panels with a single accent
// (blue-600, matching the global range accent in index.css). The anchor
// editor keeps its own dark versions untouched; do not merge the two
// without a theme prop.
//
// Mobile-first rules baked in: >=44px touch targets on small screens
// (36px from sm: up), no hover dependence, visible focus ring,
// aria-pressed / aria-expanded / aria-labels, single-column friendly
// (min-w-0 + truncate instead of overflow).
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ChevronDown, Minus, Plus, RotateCcw } from 'lucide-react';

/** Visible keyboard-focus ring shared by config controls. */
export const FOCUS_RING =
  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/80 focus-visible:ring-offset-1 focus-visible:ring-offset-white';

/** Consistent section header: title (+hint) left, actions right. */
export const SectionHeader: React.FC<{
  title: React.ReactNode;
  hint?: React.ReactNode;
  right?: React.ReactNode;
}> = ({ title, hint, right }) => (
  <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1.5">
    <div className="min-w-0">
      <span className="text-xs font-semibold text-slate-800">{title}</span>
      {hint ? <div className="mt-0.5 text-[11px] leading-snug text-slate-500">{hint}</div> : null}
    </div>
    {right ? <div className="flex flex-wrap items-center gap-1.5">{right}</div> : null}
  </div>
);

/** Card wrapper giving every config group the same chrome and spacing. */
export const ConfigSection: React.FC<{
  title?: React.ReactNode;
  hint?: React.ReactNode;
  right?: React.ReactNode;
  className?: string;
  children: React.ReactNode;
}> = ({ title, hint, right, className = '', children }) => (
  <section className={`rounded-xl border border-slate-200 bg-white p-3.5 space-y-3 ${className}`}>
    {title ? <SectionHeader title={title} hint={hint} right={right} /> : null}
    {children}
  </section>
);

export interface CollapsibleSectionProps {
  title: React.ReactNode;
  /** Start expanded (default: collapsed, for advanced/rarely-used blocks). */
  defaultOpen?: boolean;
  /** When this flips to true the section auto-expands; user can re-collapse. */
  forceOpen?: boolean;
  className?: string;
  children: React.ReactNode;
}

/**
 * Disclosure section for advanced controls: 44px header button with
 * chevron + aria-expanded; children render only while open (state is
 * lifted via props, so unmounting loses nothing).
 */
export const CollapsibleSection: React.FC<CollapsibleSectionProps> = ({
  title,
  defaultOpen = false,
  forceOpen = false,
  className = 'rounded-xl border border-slate-200 bg-slate-50/70 p-3',
  children,
}) => {
  const [open, setOpen] = useState(defaultOpen);
  useEffect(() => {
    if (forceOpen) setOpen(true);
  }, [forceOpen]);
  return (
    <div className={className}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className={`flex min-h-[44px] w-full items-center justify-between gap-2 rounded-lg px-1 text-left cursor-pointer touch-manipulation select-none ${FOCUS_RING}`}
      >
        <span className="min-w-0 truncate text-xs font-semibold text-slate-800">{title}</span>
        <ChevronDown
          className={`h-4 w-4 shrink-0 text-slate-400 transition-transform ${open ? 'rotate-180' : ''}`}
        />
      </button>
      {open ? <div className="space-y-3 pt-2">{children}</div> : null}
    </div>
  );
};

export interface ToggleChipProps {
  /** When defined, renders aria-pressed and picks active/idle styling. */
  active?: boolean;
  onClick: () => void;
  disabled?: boolean;
  title?: string;
  ariaLabel?: string;
  className?: string;
  children: React.ReactNode;
}

/** Unified toggle/action chip: 44px touch target on mobile, 36px from sm. */
export const ToggleChip: React.FC<ToggleChipProps> = ({
  active,
  onClick,
  disabled,
  title,
  ariaLabel,
  className = '',
  children,
}) => (
  <button
    type="button"
    onClick={onClick}
    disabled={disabled}
    title={title}
    aria-label={ariaLabel}
    aria-pressed={active === undefined ? undefined : active}
    className={`inline-flex min-h-[44px] sm:min-h-[36px] items-center justify-center gap-1.5 rounded-lg border px-3 py-1.5 text-[11.5px] font-semibold whitespace-nowrap shrink-0 cursor-pointer touch-manipulation select-none transition-colors active:scale-[0.98] disabled:opacity-40 disabled:cursor-not-allowed ${FOCUS_RING} ${
      active
        ? 'border-blue-600 bg-blue-600 text-white hover:bg-blue-700'
        : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 active:bg-slate-100'
    } ${className}`}
  >
    {children}
  </button>
);

/**
 * Press-and-hold repeat for stepper buttons (same behaviour as the anchor
 * editor's usePressRepeat): quick tap fires once on release, holding
 * >=380ms repeats every 70ms, keyboard activation fires once.
 * Spread onto a <button> and do NOT also pass onClick.
 */
export function usePressRepeat(onStep: () => void) {
  const cbRef = useRef(onStep);
  cbRef.current = onStep;
  const delayRef = useRef<number | null>(null);
  const intervalRef = useRef<number | null>(null);
  const holdingRef = useRef(false);
  const repeatedRef = useRef(false);
  const pointerFiredRef = useRef(false);

  const clearTimers = useCallback(() => {
    if (delayRef.current !== null) window.clearTimeout(delayRef.current);
    if (intervalRef.current !== null) window.clearInterval(intervalRef.current);
    delayRef.current = null;
    intervalRef.current = null;
  }, []);

  useEffect(() => clearTimers, [clearTimers]);

  const onPointerDown = useCallback(
    (e: React.PointerEvent) => {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      holdingRef.current = true;
      repeatedRef.current = false;
      clearTimers();
      delayRef.current = window.setTimeout(() => {
        if (!holdingRef.current) return;
        repeatedRef.current = true;
        cbRef.current();
        intervalRef.current = window.setInterval(() => cbRef.current(), 70);
      }, 380);
    },
    [clearTimers]
  );

  const finish = useCallback(
    (fireTap: boolean) => {
      const wasHolding = holdingRef.current;
      holdingRef.current = false;
      clearTimers();
      if (fireTap && wasHolding && !repeatedRef.current) {
        pointerFiredRef.current = true;
        cbRef.current();
      } else if (wasHolding && repeatedRef.current) {
        pointerFiredRef.current = true;
      }
      repeatedRef.current = false;
    },
    [clearTimers]
  );

  const onPointerUp = useCallback(() => finish(true), [finish]);
  const onPointerLeave = useCallback(() => finish(false), [finish]);
  const onPointerCancel = useCallback(() => finish(false), [finish]);
  const onContextMenu = useCallback((e: React.MouseEvent) => e.preventDefault(), []);
  const onClick = useCallback(() => {
    if (pointerFiredRef.current) {
      pointerFiredRef.current = false;
      return;
    }
    cbRef.current();
  }, []);

  return { onPointerDown, onPointerUp, onPointerLeave, onPointerCancel, onContextMenu, onClick };
}

export interface SliderRowProps {
  label: React.ReactNode;
  value: number;
  min: number;
  max: number;
  step: number;
  onChange: (next: number) => void;
  /** Readout text, e.g. (v) => `${Math.round(v * 100)}%`. Defaults to raw value. */
  format?: (v: number) => string;
  hint?: string;
  disabled?: boolean;
  className?: string;
  /** Optional reset affordance shown next to the readout. */
  onReset?: () => void;
  resetTitle?: string;
  /** Extra controls rendered in the header row, before the readout. */
  headerExtra?: React.ReactNode;
}

const StepperButton: React.FC<{
  label: string;
  disabled?: boolean;
  onStep: () => void;
  children: React.ReactNode;
}> = ({ label, disabled, onStep, children }) => {
  const press = usePressRepeat(onStep);
  return (
    <button
      type="button"
      aria-label={label}
      title={`${label}（长按连续）`}
      disabled={disabled}
      {...press}
      className={`flex h-11 w-11 sm:h-8 sm:w-8 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 active:bg-blue-50 cursor-pointer touch-manipulation select-none disabled:opacity-40 disabled:cursor-not-allowed ${FOCUS_RING}`}
    >
      {children}
    </button>
  );
};

/**
 * Unified slider row: label + value readout (+optional reset) on the first
 * line, [-] slider [+] on the second. Steppers move by one step and
 * support press-and-hold repeat. Single blue accent for every slider.
 */
export const SliderRow: React.FC<SliderRowProps> = ({
  label,
  value,
  min,
  max,
  step,
  onChange,
  format,
  hint,
  disabled,
  className = '',
  onReset,
  resetTitle = '恢复默认值',
  headerExtra,
}) => {
  const clampSnap = useCallback(
    (v: number) => {
      const clamped = Math.min(max, Math.max(min, v));
      const snapped = min + Math.round((clamped - min) / step) * step;
      return Math.round(snapped * 1e6) / 1e6;
    },
    [min, max, step]
  );
  const readout = format ? format(value) : String(Math.round(value * 100) / 100);
  const labelText = typeof label === 'string' ? label : '参数';

  return (
    <div className={`flex min-w-0 flex-col gap-1 ${className}`}>
      <div className="flex items-center justify-between gap-2">
        <span className="min-w-0 truncate text-[11.5px] font-medium text-slate-700" title={hint}>
          {label}
        </span>
        <span className="flex shrink-0 items-center gap-1.5">
          {headerExtra}
          {onReset && (
            <button
              type="button"
              onClick={onReset}
              disabled={disabled}
              title={resetTitle}
              aria-label={`${labelText}：${resetTitle}`}
              className={`inline-flex min-h-[40px] sm:min-h-[32px] items-center gap-0.5 rounded-md bg-slate-100 px-2 text-[10.5px] text-slate-600 hover:bg-slate-200 cursor-pointer touch-manipulation disabled:opacity-40 ${FOCUS_RING}`}
            >
              <RotateCcw className="h-3 w-3" />
              重置
            </button>
          )}
          <span className="font-mono text-[11.5px] font-semibold tabular-nums text-blue-700">
            {readout}
          </span>
        </span>
      </div>
      <div className="flex items-center gap-1.5">
        <StepperButton
          label={`${labelText}减小`}
          disabled={disabled || value <= min}
          onStep={() => onChange(clampSnap(value - step))}
        >
          <Minus className="h-4 w-4" />
        </StepperButton>
        <input
          type="range"
          aria-label={labelText}
          min={min}
          max={max}
          step={step}
          value={value}
          disabled={disabled}
          onChange={(e) => onChange(Number(e.target.value))}
          className="min-w-0 flex-1 cursor-pointer touch-pan-y accent-blue-600 disabled:opacity-40"
        />
        <StepperButton
          label={`${labelText}增大`}
          disabled={disabled || value >= max}
          onStep={() => onChange(clampSnap(value + step))}
        >
          <Plus className="h-4 w-4" />
        </StepperButton>
      </div>
      {hint ? <div className="text-[10.5px] leading-snug text-slate-400">{hint}</div> : null}
    </div>
  );
};
