import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Check,
  ChevronDown,
  Crosshair,
  Eye,
  FileUp,
  Glasses,
  Grid3x3,
  Hand,
  Lock,
  Mic,
  Minus,
  Pause,
  Plus,
  PersonStanding,
  Play,
  Redo2,
  Repeat,
  RotateCcw,
  RotateCw,
  Save,
  Shield,
  Smile,
  Sparkles,
  Square,
  Undo2,
  Unlock,
} from 'lucide-react';
import {
  BASE_LIP_CONTOUR_ANCHORS,
  DEFAULT_PERSPECTIVE_OCCLUSION,
  DEFAULT_THROAT_CONFIG,
  DEFAULT_VISEME_TUNING_ENTRY,
  formatLipAnchorKeyString,
  getBrowAnchorCount,
  getCoincidentLipPairsSummary,
  getEyeContourAnchorCount,
  getEyeCustomConfig,
  getEyeIrisScale,
  getEyeNormalizedRadius,
  getHiddenLidAnchorCount,
  getMouthPerspectiveConfig,
  getThroatConfig,
  getTotalLipContourAnchorCount,
  MAX_BROW_ANCHORS_PER_BROW,
  MAX_EYE_CONTOUR_ANCHORS_PER_EYE,
  MAX_FACE_EXTRA,
  MAX_HAIR_EXTRA,
  MAX_HIDDEN_LID_ANCHORS_PER_EYE,
  MAX_IRIS_SCALE,
  MAX_LIP_CONTOUR_ANCHORS,
  MIN_IRIS_SCALE,
  resolveContourPointByKey,
  resolveFullLandmarks,
  VISEME_TUNING_IDS,
} from '../../../core/anchorStorage';
import {
  deriveDefaultArmpitPoint,
  deriveDefaultUpperArmEdgePoint,
} from '../../../player/api/bodyRigEngine';
import { ORAL_VISEME_PRESETS, type OralDebugPoseParams } from '../../../core/oralPresets';
import { ANCHOR_META, type AnchorOrganTab } from '../../lib/anchorTransforms';
import type {
  BodyRigState,
  DentalArchConfig,
  EyebrowStylePreset,
  EyeCustomConfig,
  EyePerspectiveOcclusion,
  FaceLandmarks,
  HandKeypoints21,
  MouthExpressiveConfig,
  Point2D,
  ThroatMotionConfig,
  VisemeTuningEntry,
  VisemeTuningId,
} from '../../../core/types';
import { clampTongueShapeConfig } from '../../../core/dentalConfig';

/** Shared anchor-editor helpers: labels, point resolvers, swatches, drag-scroll.
 *  Region sections import from here; they never import each other. */
export const BODY_JOINT_LABELS: Record<string, string> = {
  neck: 'Neck 颈部',
  chest: 'Chest 胸腔',
  pelvis: 'Pelvis 骨盆',
  'l-shoulder-top': 'L Top Edge 左肩上缘',
  'l-shoulder': 'L Shoulder 左肩',
  'l-armpit': 'L Armpit 左腋下',
  'l-elbow': 'L Elbow 左肘',
  'l-wrist': 'L Wrist 左腕',
  'l-palm': 'L Palm 左手掌',
  'r-shoulder-top': 'R Top Edge 右肩上缘',
  'r-shoulder': 'R Shoulder 右肩',
  'r-armpit': 'R Armpit 右腋下',
  'r-elbow': 'R Elbow 右肘',
  'r-wrist': 'R Wrist 右腕',
  'r-palm': 'R Palm 右手掌',
  'ik-left': 'L IK Wrist 左腕目标',
  'ik-right': 'R IK Wrist 右腕目标',
  'l-hip': 'L Hip 左髋',
  'l-knee': 'L Knee 左膝',
  'l-ankle': 'L Ankle 左踝',
  'l-foot': 'L Foot 左脚',
  'r-hip': 'R Hip 右髋',
  'r-knee': 'R Knee 右膝',
  'r-ankle': 'R Ankle 右踝',
  'r-foot': 'R Foot 右脚',
};

export function getAnchorDisplayLabel(key: string): string {
  const meta = ANCHOR_META.find((m) => m.key === key);
  if (meta) return meta.zh;
  if (key.startsWith('leftEyeEdge:') || key.startsWith('rightEyeEdge:')) {
    const isLeft = key.startsWith('leftEyeEdge:');
    const dir = key.split(':')[1];
    const dirZh = dir === 'top' ? '上缘' : dir === 'right' ? '右缘' : dir === 'bottom' ? '下缘' : '左缘';
    return `${isLeft ? '左' : '右'}眼球${dirZh}`;
  }
  if (key.startsWith('upperLipExtra:')) return `上唇外沿 #${Number(key.slice('upperLipExtra:'.length)) + 1}`;
  if (key.startsWith('lowerLipExtra:')) return `下唇外沿 #${Number(key.slice('lowerLipExtra:'.length)) + 1}`;
  if (key.startsWith('leftUpperLidExtra:')) return `L上睑 #${Number(key.slice('leftUpperLidExtra:'.length)) + 1}`;
  if (key.startsWith('leftLowerLidExtra:')) return `L下睑 #${Number(key.slice('leftLowerLidExtra:'.length)) + 1}`;
  if (key.startsWith('rightUpperLidExtra:')) return `R上睑 #${Number(key.slice('rightUpperLidExtra:'.length)) + 1}`;
  if (key.startsWith('rightLowerLidExtra:')) return `R下睑 #${Number(key.slice('rightLowerLidExtra:'.length)) + 1}`;
  if (key.startsWith('leftBrowExtra:')) return `左眉 #${Number(key.slice('leftBrowExtra:'.length)) + 1}`;
  if (key.startsWith('rightBrowExtra:')) return `右眉 #${Number(key.slice('rightBrowExtra:'.length)) + 1}`;
  if (key.startsWith('hairExtra:')) return `发际线 #${Number(key.slice('hairExtra:'.length)) + 1}`;
  if (key.startsWith('faceExtra:')) return `脸廓点 #${Number(key.slice('faceExtra:'.length)) + 1}`;
  return key;
}

export function resolveBodyJointPoint(rig: BodyRigState, id: string): Point2D | undefined {
  const a = rig.anchors;
  if (id === 'neck') return a.neck;
  if (id === 'chest') return a.chestCenter;
  if (id === 'pelvis') return a.pelvis;
  if (id === 'l-shoulder') return a.leftArm.shoulder;
  if (id === 'r-shoulder') return a.rightArm.shoulder;
  if (id === 'l-shoulder-top') {
    return (
      a.leftArm.upperArmEdge ??
      deriveDefaultUpperArmEdgePoint(a.leftArm, a.neck, a.chestCenter, a.rightArm.shoulder)
    );
  }
  if (id === 'r-shoulder-top') {
    return (
      a.rightArm.upperArmEdge ??
      deriveDefaultUpperArmEdgePoint(a.rightArm, a.neck, a.chestCenter, a.leftArm.shoulder)
    );
  }
  if (id === 'l-armpit') {
    return a.leftArm.armpit ?? deriveDefaultArmpitPoint(a.leftArm, a.chestCenter, a.rightArm.shoulder);
  }
  if (id === 'r-armpit') {
    return a.rightArm.armpit ?? deriveDefaultArmpitPoint(a.rightArm, a.chestCenter, a.leftArm.shoulder);
  }
  if (id === 'l-elbow') return a.leftArm.elbow;
  if (id === 'r-elbow') return a.rightArm.elbow;
  if (id === 'l-wrist') return a.leftArm.wrist;
  if (id === 'r-wrist') return a.rightArm.wrist;
  if (id === 'l-palm') return a.leftArm.palmCenter ?? a.leftArm.wrist;
  if (id === 'r-palm') return a.rightArm.palmCenter ?? a.rightArm.wrist;
  if (id === 'ik-left') return rig.ikTargets?.leftWrist ?? a.leftArm.wrist;
  if (id === 'ik-right') return rig.ikTargets?.rightWrist ?? a.rightArm.wrist;
  if (id === 'l-hip') return a.leftLeg?.hip;
  if (id === 'l-knee') return a.leftLeg?.knee;
  if (id === 'l-ankle') return a.leftLeg?.ankle;
  if (id === 'l-foot') return a.leftLeg?.footCenter ?? a.leftLeg?.ankle;
  if (id === 'r-hip') return a.rightLeg?.hip;
  if (id === 'r-knee') return a.rightLeg?.knee;
  if (id === 'r-ankle') return a.rightLeg?.ankle;
  if (id === 'r-foot') return a.rightLeg?.footCenter ?? a.rightLeg?.ankle;
  if (id.startsWith('leftArm-') || id.startsWith('rightArm-')) {
    const isLeft = id.startsWith('leftArm-');
    const kpKey = id.slice(isLeft ? 'leftArm-'.length : 'rightArm-'.length) as keyof HandKeypoints21;
    const arm = isLeft ? a.leftArm : a.rightArm;
    if (arm.handKeypoints && kpKey in arm.handKeypoints) {
      return arm.handKeypoints[kpKey];
    }
  }
  return undefined;
}

export function resolveAnySelectedAnchorPoint(lm: FaceLandmarks, key: string): Point2D | undefined {
  const full = resolveFullLandmarks(lm);
  const contourPt = resolveContourPointByKey(full, key);
  if (contourPt) return contourPt;
  if (key.startsWith('leftEyeEdge:') || key.startsWith('rightEyeEdge:')) {
    const side: 'left' | 'right' = key.startsWith('leftEyeEdge:') ? 'left' : 'right';
    const dir = key.split(':')[1];
    const center = side === 'left' ? full.leftEye : full.rightEye;
    const rPx = getEyeNormalizedRadius(full, side) * 1000;
    const dx = dir === 'right' ? 1 : dir === 'left' ? -1 : 0;
    const dy = dir === 'bottom' ? 1 : dir === 'top' ? -1 : 0;
    return { x: center.x + dx * rPx, y: center.y + dy * rPx };
  }
  if (key.includes(':')) {
    const [arrName, idxRaw] = key.split(':');
    const idx = Number(idxRaw);
    const list = (full as unknown as Record<string, unknown>)[arrName];
    if (Array.isArray(list) && Number.isInteger(idx) && idx >= 0 && idx < list.length) {
      return list[idx] as Point2D;
    }
    return undefined;
  }
  const direct = (full as unknown as Record<string, unknown>)[key] ?? (lm as unknown as Record<string, unknown>)[key];
  if (direct && typeof (direct as Point2D).x === 'number' && typeof (direct as Point2D).y === 'number') {
    return direct as Point2D;
  }
  return undefined;
}

export const SCLERA_SWATCHES = [
  { hex: '#ffffff', label: '纯白 Pure' },
  { hex: '#faf4ea', label: '暖象牙 Ivory' },
  { hex: '#e6eef8', label: '冷蓝白 Cool' },
  { hex: '#f8d7da', label: '微粉 Blush' },
  { hex: '#fef08a', label: '金瞳 Gold' },
  { hex: '#171923', label: '暗黑 Abyss' },
];

export const LID_SWATCHES = [
  { hex: '#f1d4c4', label: '浅米肤 Porcelain' },
  { hex: '#e4b398', label: '暖蜜桃 Peach' },
  { hex: '#cf9b7c', label: '小麦 Tan' },
  { hex: '#d89ca6', label: '柔粉 Rose' },
  { hex: '#bfa9ce', label: '淡紫 Lavender' },
  { hex: '#754b3e', label: '可可 Cocoa' },
];

export const IRIS_SWATCHES = [
  { hex: '#3d2419', label: '深咖 Espresso' },
  { hex: '#8b5a2b', label: '琥珀 Amber' },
  { hex: '#2c60a3', label: '海蓝 Sapphire' },
  { hex: '#2c7858', label: '翡翠 Jade' },
  { hex: '#6f489e', label: '紫罗兰 Violet' },
  { hex: '#9e2b3e', label: '绯红 Ruby' },
];

export function useDragScroll<T extends HTMLElement = HTMLDivElement>() {
  const ref = useRef<T | null>(null);
  const isDownRef = useRef(false);
  const startXRef = useRef(0);
  const scrollLeftRef = useRef(0);
  const hasMovedRef = useRef(false);

  const onPointerDown = useCallback((e: React.PointerEvent<T>) => {
    if (e.button !== 0) return;
    const el = ref.current;
    if (!el) return;
    isDownRef.current = true;
    startXRef.current = e.clientX;
    scrollLeftRef.current = el.scrollLeft;
    hasMovedRef.current = false;

    const handleWindowMove = (ev: PointerEvent) => {
      if (!isDownRef.current || !ref.current) return;
      const dx = ev.clientX - startXRef.current;
      if (!hasMovedRef.current && Math.abs(dx) > 4) {
        hasMovedRef.current = true;
        if (ref.current) ref.current.style.cursor = 'grabbing';
      }
      if (hasMovedRef.current && ref.current) {
        ref.current.scrollLeft = scrollLeftRef.current - dx;
      }
    };

    const handleWindowUp = () => {
      isDownRef.current = false;
      if (ref.current) ref.current.style.cursor = '';
      window.removeEventListener('pointermove', handleWindowMove);
      window.removeEventListener('pointerup', handleWindowUp);
      window.removeEventListener('pointercancel', handleWindowUp);
      setTimeout(() => {
        hasMovedRef.current = false;
      }, 60);
    };

    window.addEventListener('pointermove', handleWindowMove);
    window.addEventListener('pointerup', handleWindowUp);
    window.addEventListener('pointercancel', handleWindowUp);
  }, []);

  const onClickCapture = useCallback((e: React.MouseEvent<T>) => {
    if (hasMovedRef.current) {
      e.stopPropagation();
      e.preventDefault();
      hasMovedRef.current = false;
    }
  }, []);

  return { ref, onPointerDown, onClickCapture };
}


/* ------------------------------------------------------------------ */
/* Shared control primitives (presentation only).                      */
/* Mobile-first: >=44px touch targets on small screens, denser from    */
/* sm: up. Hover is enhancement only; every control is fully usable    */
/* by touch and keyboard (visible focus ring, aria-pressed/labels).    */
/* ------------------------------------------------------------------ */

/** Visible keyboard-focus ring shared by panel controls. */
export const FOCUS_RING =
  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/90 focus-visible:ring-offset-1 focus-visible:ring-offset-slate-950';

/**
 * Press-and-hold repeat for nudge/stepper buttons.
 * - Quick tap fires once on release (so starting a scroll on the button
 *   and sliding away does not fire, matching native click behaviour).
 * - Holding >=380ms starts repeating every 70ms until release/leave/cancel.
 * - Keyboard activation (Enter/Space -> click without pointer) fires once.
 * Spread the returned handlers onto a <button> and do NOT also pass onClick.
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

/** Small keyboard-shortcut hint chip, e.g. <Kbd>Shift</Kbd>. */
export const Kbd: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <kbd className="inline-flex min-h-[20px] items-center rounded border border-white/20 bg-white/10 px-1.5 font-mono text-[10px] font-semibold text-slate-200">
    {children}
  </kbd>
);

/** Consistent card section header: title (+hint) left, actions right. */
export const SectionHeader: React.FC<{
  title: React.ReactNode;
  hint?: React.ReactNode;
  titleCls?: string;
  right?: React.ReactNode;
}> = ({ title, hint, titleCls = 'text-slate-200', right }) => (
  <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1.5">
    <div className="min-w-0">
      <span className={`text-[12px] font-bold ${titleCls}`}>{title}</span>
      {hint ? <div className="mt-0.5 text-[10.5px] leading-snug text-slate-400">{hint}</div> : null}
    </div>
    {right ? <div className="flex flex-wrap items-center gap-1.5">{right}</div> : null}
  </div>
);

export interface CollapsibleSectionProps {
  title: React.ReactNode;
  /** Start expanded (default: collapsed, for advanced/rarely-used blocks). */
  defaultOpen?: boolean;
  /**
   * When this flips to true the section auto-expands (e.g. an active mode
   * inside it needs attention); the user can still collapse it afterwards.
   */
  forceOpen?: boolean;
  className?: string;
  titleCls?: string;
  children: React.ReactNode;
}

/**
 * Disclosure section for advanced controls: 44px header button with
 * chevron + aria-expanded; children render only while open (all state is
 * lifted via props, so unmounting loses nothing).
 */
export const CollapsibleSection: React.FC<CollapsibleSectionProps> = ({
  title,
  defaultOpen = false,
  forceOpen = false,
  className = 'rounded-xl border border-white/10 bg-slate-950/55 p-2 sm:p-2.5',
  titleCls = 'text-slate-200',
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
        className={`flex min-h-[34px] sm:min-h-[40px] w-full items-center justify-between gap-2 rounded-lg px-1 text-left cursor-pointer touch-manipulation select-none ${FOCUS_RING}`}
      >
        <span className={`min-w-0 truncate text-[11px] sm:text-[12px] font-bold ${titleCls}`}>{title}</span>
        <ChevronDown
          className={`h-3.5 w-3.5 sm:h-4 sm:w-4 shrink-0 text-slate-400 transition-transform ${open ? 'rotate-180' : ''}`}
        />
      </button>
      {open ? <div className="space-y-1.5 sm:space-y-2 pt-1.5">{children}</div> : null}
    </div>
  );
};

export interface ToggleChipProps {
  /** When defined, renders aria-pressed and picks active/idle styling. */
  active?: boolean;
  activeCls?: string;
  idleCls?: string;
  onClick: () => void;
  disabled?: boolean;
  title?: string;
  ariaLabel?: string;
  className?: string;
  children: React.ReactNode;
}

/** Unified toggle/action button: 44px touch target on mobile, 36px from sm. */
export const ToggleChip: React.FC<ToggleChipProps> = ({
  active,
  activeCls = 'bg-sky-500 text-white font-bold',
  idleCls = 'bg-white/10 text-slate-200 hover:bg-white/20 active:bg-white/25',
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
    className={`inline-flex min-h-[30px] sm:min-h-[36px] items-center justify-center gap-1 sm:gap-1.5 rounded-md sm:rounded-lg px-2 sm:px-3 py-1 sm:py-1.5 text-[10.5px] sm:text-[11.5px] font-semibold whitespace-nowrap shrink-0 cursor-pointer touch-manipulation select-none transition-colors active:scale-[0.98] disabled:opacity-40 disabled:cursor-not-allowed ${FOCUS_RING} ${
      active ? activeCls : idleCls
    } ${className}`}
  >
    {children}
  </button>
);

export interface SliderRowProps {
  label: React.ReactNode;
  value: number;
  min: number;
  max: number;
  step: number;
  onChange: (next: number) => void;
  /** Readout text, e.g. (v) => `${Math.round(v * 100)}%`. Defaults to raw value. */
  format?: (v: number) => string;
  /** Tailwind text colour for the readout, e.g. 'text-cyan-300'. */
  valueCls?: string;
  /** Tailwind accent colour for the range input, e.g. 'accent-cyan-400'. */
  sliderCls?: string;
  hint?: string;
  disabled?: boolean;
  className?: string;
  /**
   * Allow typing the value. Display units may differ from raw units via
   * toDisplay/fromDisplay (e.g. fraction <-> percent). Commits on
   * Enter/blur, clamped to [min, max] and snapped to step; Esc cancels.
   */
  editable?: boolean;
  /** Unit suffix shown after the numeric input, e.g. '%', '°', 'px'. */
  unit?: string;
  toDisplay?: (v: number) => number;
  fromDisplay?: (n: number) => number;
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
      className={`flex h-7 w-7 sm:h-8 sm:w-8 shrink-0 items-center justify-center rounded-md sm:rounded-lg bg-white/10 text-slate-100 hover:bg-white/20 active:bg-sky-500/60 cursor-pointer touch-manipulation select-none disabled:opacity-40 disabled:cursor-not-allowed ${FOCUS_RING}`}
    >
      {children}
    </button>
  );
};

/**
 * Unified slider row: label + value readout (+optional numeric input and
 * reset) on the first line, [-] slider [+] on the second. Steppers move by
 * one step and support press-and-hold repeat.
 */
export const SliderRow: React.FC<SliderRowProps> = ({
  label,
  value,
  min,
  max,
  step,
  onChange,
  format,
  valueCls = 'text-sky-300',
  sliderCls = 'accent-sky-400',
  hint,
  disabled,
  className = '',
  editable = false,
  unit,
  toDisplay,
  fromDisplay,
  onReset,
  resetTitle = '恢复默认值',
  headerExtra,
}) => {
  const [draft, setDraft] = useState<string | null>(null);
  const clampSnap = useCallback(
    (v: number) => {
      const clamped = Math.min(max, Math.max(min, v));
      const snapped = min + Math.round((clamped - min) / step) * step;
      // Avoid float dust like 0.30000000004 reaching callbacks.
      return Math.round(snapped * 1e6) / 1e6;
    },
    [min, max, step]
  );
  const displayNum = toDisplay ? toDisplay(value) : value;
  const readout = format ? format(value) : String(Math.round(displayNum * 100) / 100);
  const labelText = typeof label === 'string' ? label : '参数';

  const commitDraft = () => {
    if (draft === null) return;
    const parsed = Number(draft);
    setDraft(null);
    if (!Number.isFinite(parsed)) return;
    onChange(clampSnap(fromDisplay ? fromDisplay(parsed) : parsed));
  };

  return (
    <div className={`flex min-w-0 flex-col gap-1 ${className}`}>
      <div className="flex items-center justify-between gap-2">
        <span className="min-w-0 truncate text-[11.5px] font-medium text-slate-200" title={hint}>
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
              className={`inline-flex min-h-[26px] sm:min-h-[30px] items-center gap-0.5 rounded-md bg-white/10 px-1.5 sm:px-2 text-[9.5px] sm:text-[10.5px] text-slate-300 hover:bg-white/20 cursor-pointer touch-manipulation disabled:opacity-40 ${FOCUS_RING}`}
            >
              <RotateCcw className="h-2.5 w-2.5 sm:h-3 sm:w-3" />
              重置
            </button>
          )}
          {editable ? (
            <input
              type="text"
              inputMode="decimal"
              aria-label={`${labelText}数值`}
              title="点击输入精确数值，回车确认"
              disabled={disabled}
              value={draft ?? String(Math.round(displayNum * 100) / 100)}
              onFocus={(e) => {
                setDraft(String(Math.round(displayNum * 100) / 100));
                e.target.select();
              }}
              onChange={(e) => setDraft(e.target.value)}
              onBlur={commitDraft}
              onKeyDown={(e) => {
                if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
                if (e.key === 'Escape') {
                  setDraft(null);
                  (e.target as HTMLInputElement).blur();
                }
              }}
              className={`h-6 sm:h-7 w-[52px] sm:w-[64px] rounded-md border border-white/10 bg-white/5 px-1 sm:px-1.5 text-right font-mono text-[10.5px] sm:text-[11.5px] font-semibold tabular-nums ${valueCls} ${FOCUS_RING}`}
            />
          ) : (
            <span className={`font-mono text-[10.5px] sm:text-[11.5px] font-semibold tabular-nums ${valueCls}`}>
              {readout}
            </span>
          )}
          {editable && unit ? (
            <span className="font-mono text-[9.5px] sm:text-[10.5px] text-slate-400">{unit}</span>
          ) : null}
        </span>
      </div>
      <div className="flex items-center gap-1 sm:gap-1.5">
        <StepperButton
          label={`${labelText}减小`}
          disabled={disabled || value <= min}
          onStep={() => onChange(clampSnap(value - step))}
        >
          <Minus className="h-3 w-3 sm:h-4 sm:w-4" />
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
          className={`min-w-0 flex-1 cursor-pointer touch-pan-y disabled:opacity-40 ${sliderCls}`}
        />
        <StepperButton
          label={`${labelText}增大`}
          disabled={disabled || value >= max}
          onStep={() => onChange(clampSnap(value + step))}
        >
          <Plus className="h-3 w-3 sm:h-4 sm:w-4" />
        </StepperButton>
      </div>
      {hint ? <div className="text-[10px] leading-snug text-slate-500">{hint}</div> : null}
    </div>
  );
};
