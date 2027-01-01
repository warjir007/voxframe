/**
 * 整排牙弓弧度实时编排器：
 * - 双视图实时 SVG 预览（俯视牙弓弧 + 正视微笑/Spee弧线）
 * - 支持直接拖拽俯视图前牙控制点（调节前后拱度 depthScale）与侧角控制点（调节整排宽度 widthScale / 展开弧角 curveSpan）
 * - 支持上下牙弓同步联动或独立精调
 * - 全部参数均烘焙进离屏牙齿贴图缓存，零说话帧率损耗
 */
import React, { useMemo, useRef, useState } from 'react';
import { AlignCenterVertical, Link2, Link2Off, RotateCcw } from 'lucide-react';
import {
  ARCH_CURVE_PRESETS,
  DEFAULT_ARCH_CURVE_CONFIG,
  evalArchDepthRatio,
  getArchCurveConfigFast,
  getBaseToothWeights,
  isArchCurveDefault,
} from '../../../../core/dentalConfig';
import type { DentalArchConfig, DentalArchCurveConfig, MouthStyle, ToothSpec } from '../../../../core/types';

export interface ArchCurveEditorCardProps {
  mouthStyle: MouthStyle;
  dentalConfig: DentalArchConfig;
  activeArch: 'upper' | 'lower';
  setActiveArch: (arch: 'upper' | 'lower') => void;
  onChangeDentalConfig: (next: DentalArchConfig) => void;
  onAlignUpperLowerSymmetry?: () => void;
}

const ARCH_SLIDERS: ReadonlyArray<{
  key: keyof DentalArchCurveConfig;
  label: string;
  min: number;
  max: number;
  step: number;
  defaultVal: number;
  fmt: (v: number) => string;
  hint: string;
}> = [
  { key: 'widthScale', label: '整排宽度', min: 0.65, max: 1.45, step: 0.01, defaultVal: 1.0, fmt: (v) => `${v.toFixed(2)}x`, hint: '缩放牙弓横向展开宽度' },
  { key: 'depthScale', label: '前后拱度曲率', min: 0.30, max: 2.00, step: 0.02, defaultVal: 1.0, fmt: (v) => `${v.toFixed(2)}x`, hint: '小=平扁一字，大=深马蹄弓' },
  { key: 'smileCurveY', label: '微笑弧线 / Spee', min: -1.50, max: 2.00, step: 0.05, defaultVal: 1.0, fmt: (v) => `${v >= 0 ? '+' : ''}${v.toFixed(2)}`, hint: '0=平齐直线，负=倒弧，正=微笑上扬' },
  { key: 'curveSpan', label: '展开弧角范围', min: 0.50, max: 1.40, step: 0.02, defaultVal: 1.0, fmt: (v) => `${v.toFixed(2)}x`, hint: '控制前后牙围绕弧线的包角' },
  { key: 'depthLift', label: '后牙纵深抬升', min: 0.00, max: 2.00, step: 0.05, defaultVal: 1.0, fmt: (v) => `${v.toFixed(2)}x`, hint: '两侧后牙随景深向后抬升弧度' },
  { key: 'archPower', label: '方圆 / V尖拱型', min: -0.60, max: 0.80, step: 0.02, defaultVal: 0.0, fmt: (v) => `${v >= 0 ? '+' : ''}${v.toFixed(2)}`, hint: '负=宽方齐齿，正=尖V型拱' },
  { key: 'offsetY', label: '整排垂直高度', min: -0.80, max: 0.80, step: 0.02, defaultVal: 0.0, fmt: (v) => `${v >= 0 ? '+' : ''}${Math.round(v * 100)}%`, hint: '整体上移/下移整排牙齿与牙肉' },
  { key: 'pitchTilt', label: '咬合俯仰倾角', min: -1.00, max: 1.00, step: 0.04, defaultVal: 0.0, fmt: (v) => `${v >= 0 ? '+' : ''}${v.toFixed(2)}`, hint: '调节整排前后咬合平面倾斜' },
  { key: 'spacingScale', label: '整排紧密度/间距', min: 0.55, max: 1.35, step: 0.02, defaultVal: 1.0, fmt: (v) => `${v.toFixed(2)}x`, hint: '小=紧凑无缝，大=微开齿缝' },
];

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

function computeToothNormPhis(row: ToothSpec[], arch: 'upper' | 'lower', mouthStyle: MouthStyle): number[] {
  const baseW = getBaseToothWeights(arch, mouthStyle);
  let total = 0;
  const ws = row.map((t, i) => {
    const bw = baseW[Math.min(i, baseW.length - 1)] ?? 0.9;
    const w = bw * Math.max(0.45, Math.min(1.8, t.widthScale));
    total += w;
    return w;
  });
  let acc = 0;
  return ws.map((w) => {
    const mid = (acc + w * 0.5) / Math.max(0.01, total);
    acc += w;
    return mid * 2 - 1;
  });
}

function buildTopArchSvg(
  curve: DentalArchCurveConfig,
  arch: 'upper' | 'lower',
  row: ToothSpec[],
  mouthStyle: MouthStyle,
  w: number,
  h: number
) {
  const cx = w * 0.5;
  const frontY = 22;
  const baseHalfW = (arch === 'upper' ? 46 : 41) * curve.widthScale;
  const baseDepth = (arch === 'upper' ? 48 : 42) * curve.depthScale;
  const maxPhi = clamp((arch === 'upper' ? 1.34 : 1.30) * curve.curveSpan, 0.45, 1.50);
  const pts: Array<{ x: number; y: number }> = [];
  const segs = 28;
  for (let i = 0; i <= segs; i++) {
    const s = (i / segs) * 2 - 1;
    const phi = s * maxPhi;
    const x = cx + Math.sin(phi) * baseHalfW * 0.96;
    const zNorm = evalArchDepthRatio(phi, curve.archPower);
    const y = frontY + zNorm * baseDepth;
    pts.push({ x, y });
  }
  const d = pts.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' ');
  const dots = computeToothNormPhis(row, arch, mouthStyle).map((s, idx) => {
    const phi = s * maxPhi;
    const zNorm = evalArchDepthRatio(phi, curve.archPower);
    return {
      x: cx + Math.sin(phi) * baseHalfW * 0.96,
      y: frontY + zNorm * baseDepth,
      missing: !row[idx]?.enabled || row[idx]?.type === 'missing',
    };
  });
  return {
    d,
    dots,
    frontHandle: { x: cx, y: Math.min(h - 10, frontY + baseDepth) },
    sideHandle: { x: clamp(cx + Math.sin(maxPhi) * baseHalfW * 0.96, 10, w - 10), y: clamp(frontY + evalArchDepthRatio(maxPhi, curve.archPower) * baseDepth, 12, h - 10) },
  };
}

function buildFrontSmileSvg(
  curve: DentalArchCurveConfig,
  arch: 'upper' | 'lower',
  row: ToothSpec[],
  mouthStyle: MouthStyle,
  w: number,
  h: number
) {
  const cx = w * 0.5;
  const baseY = arch === 'upper' ? h * 0.44 : h * 0.62;
  const baseHalfW = (arch === 'upper' ? 66 : 58) * curve.widthScale;
  const maxPhi = clamp((arch === 'upper' ? 1.34 : 1.30) * curve.curveSpan, 0.45, 1.50);
  const camDist = baseHalfW * 1.86;
  const rz = baseHalfW * 1.14 * curve.depthScale;
  const segs = 28;
  const evalY = (phi: number) => {
    const zNorm = evalArchDepthRatio(phi, curve.archPower);
    const phiFrac = phi / maxPhi;
    const lift =
      (zNorm * (arch === 'upper' ? 10.5 : 9.5) * curve.depthLift +
        phiFrac * phiFrac * (arch === 'upper' ? 4.8 : 3.2) * curve.smileCurveY) -
      curve.pitchTilt * zNorm * 10;
    return baseY - lift + curve.offsetY * 14;
  };
  const evalX = (phi: number) => {
    const z = Math.max(0.1, rz * evalArchDepthRatio(phi, curve.archPower));
    const persp = camDist / (camDist + z);
    return cx + Math.sin(phi) * baseHalfW * 1.28 * persp;
  };
  const pts: string[] = [];
  for (let i = 0; i <= segs; i++) {
    const phi = ((i / segs) * 2 - 1) * maxPhi;
    pts.push(`${i === 0 ? 'M' : 'L'} ${evalX(phi).toFixed(1)} ${evalY(phi).toFixed(1)}`);
  }
  const dots = computeToothNormPhis(row, arch, mouthStyle).map((s, idx) => {
    const phi = s * maxPhi;
    return {
      x: evalX(phi),
      y: evalY(phi),
      missing: !row[idx]?.enabled || row[idx]?.type === 'missing',
    };
  });
  return { d: pts.join(' '), dots };
}

export const ArchCurveEditorCard: React.FC<ArchCurveEditorCardProps> = ({
  mouthStyle,
  dentalConfig,
  activeArch,
  setActiveArch,
  onChangeDentalConfig,
  onAlignUpperLowerSymmetry,
}) => {
  const isLinked = dentalConfig.archLinked !== false;
  const editingArch: 'upper' | 'lower' = isLinked ? 'upper' : activeArch;
  const currentCurve = getArchCurveConfigFast(dentalConfig, editingArch);
  const upperCurve = getArchCurveConfigFast(dentalConfig, 'upper');
  const lowerCurve = getArchCurveConfigFast(dentalConfig, 'lower');

  const topSvgRef = useRef<SVGSVGElement | null>(null);
  const [dragMode, setDragMode] = useState<'none' | 'width' | 'depth'>('none');
  const dragStartRef = useRef<{ x: number; y: number; widthScale: number; depthScale: number } | null>(null);

  const applyCurve = (nextCurve: DentalArchCurveConfig, targetArch: 'upper' | 'lower' = editingArch) => {
    if (isLinked) {
      onChangeDentalConfig({
        ...dentalConfig,
        archLinked: true,
        upperArchCurve: nextCurve,
        lowerArchCurve: undefined,
      });
    } else if (targetArch === 'upper') {
      onChangeDentalConfig({
        ...dentalConfig,
        archLinked: false,
        upperArchCurve: nextCurve,
        lowerArchCurve: dentalConfig.lowerArchCurve ?? { ...lowerCurve },
      });
    } else {
      onChangeDentalConfig({
        ...dentalConfig,
        archLinked: false,
        upperArchCurve: dentalConfig.upperArchCurve ?? { ...upperCurve },
        lowerArchCurve: nextCurve,
      });
    }
  };

  const updateKey = (key: keyof DentalArchCurveConfig, value: number) => {
    applyCurve({ ...currentCurve, [key]: value });
  };

  const toggleLinked = () => {
    if (isLinked) {
      const shared = { ...upperCurve };
      onChangeDentalConfig({
        ...dentalConfig,
        archLinked: false,
        upperArchCurve: shared,
        lowerArchCurve: { ...shared },
      });
    } else {
      const shared = { ...(activeArch === 'upper' ? upperCurve : lowerCurve) };
      onChangeDentalConfig({
        ...dentalConfig,
        archLinked: true,
        upperArchCurve: shared,
        lowerArchCurve: undefined,
      });
    }
  };

  const resetCurve = () => {
    if (isLinked) {
      onChangeDentalConfig({
        ...dentalConfig,
        archLinked: true,
        upperArchCurve: undefined,
        lowerArchCurve: undefined,
      });
    } else {
      applyCurve({ ...DEFAULT_ARCH_CURVE_CONFIG }, editingArch);
    }
  };

  const topUpper = useMemo(() => buildTopArchSvg(upperCurve, 'upper', dentalConfig.upper, mouthStyle, 180, 112), [upperCurve, dentalConfig.upper, mouthStyle]);
  const topLower = useMemo(() => buildTopArchSvg(lowerCurve, 'lower', dentalConfig.lower, mouthStyle, 180, 112), [lowerCurve, dentalConfig.lower, mouthStyle]);
  const frontUpper = useMemo(() => buildFrontSmileSvg(upperCurve, 'upper', dentalConfig.upper, mouthStyle, 180, 112), [upperCurve, dentalConfig.upper, mouthStyle]);
  const frontLower = useMemo(() => buildFrontSmileSvg(lowerCurve, 'lower', dentalConfig.lower, mouthStyle, 180, 112), [lowerCurve, dentalConfig.lower, mouthStyle]);

  const handlePointerDown = (mode: 'width' | 'depth') => (e: React.PointerEvent) => {
    e.preventDefault();
    (e.currentTarget as Element).setPointerCapture(e.pointerId);
    dragStartRef.current = {
      x: e.clientX,
      y: e.clientY,
      widthScale: currentCurve.widthScale,
      depthScale: currentCurve.depthScale,
    };
    setDragMode(mode);
  };

  const handlePointerMove = (e: React.PointerEvent) => {
    if (dragMode === 'none' || !dragStartRef.current) return;
    const dx = e.clientX - dragStartRef.current.x;
    const dy = e.clientY - dragStartRef.current.y;
    if (dragMode === 'width') {
      const nextW = Math.round(clamp(dragStartRef.current.widthScale + dx * 0.008, 0.65, 1.45) * 100) / 100;
      const nextD = Math.round(clamp(dragStartRef.current.depthScale + dy * 0.012, 0.30, 2.00) * 50) / 50;
      applyCurve({ ...currentCurve, widthScale: nextW, depthScale: nextD });
    } else {
      const nextD = Math.round(clamp(dragStartRef.current.depthScale + dy * 0.018, 0.30, 2.00) * 50) / 50;
      applyCurve({ ...currentCurve, depthScale: nextD });
    }
  };

  const handlePointerUp = () => {
    dragStartRef.current = null;
    setDragMode('none');
  };

  const activeTop = editingArch === 'upper' ? topUpper : topLower;
  const dirty = !isArchCurveDefault(currentCurve);

  return (
    <div className="space-y-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-xs font-semibold text-slate-900">
            整排牙弓弧度与咬合曲线（Arch Curve Studio）
          </h3>
          <p className="text-[11px] text-slate-500">
            直接拖动俯视图控制点或滑动参数，实时塑形整排牙齿弧度、微笑曲线与牙列紧密度（零口型性能损耗）
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={toggleLinked}
            aria-pressed={isLinked}
            className={`inline-flex items-center gap-1 rounded-md border px-2 py-1 text-[11px] font-medium cursor-pointer whitespace-nowrap transition-colors ${
              isLinked
                ? 'border-blue-200 bg-blue-50 text-blue-700'
                : 'border-amber-200 bg-amber-50 text-amber-800'
            }`}
            title={isLinked ? '当前上下排牙弓联动，点击改为上下独立调节' : '当前上下排牙弓独立调节，点击恢复联动'}
          >
            {isLinked ? <Link2 className="h-3.5 w-3.5" /> : <Link2Off className="h-3.5 w-3.5" />}
            {isLinked ? '上下同步联动' : '上下独立调节'}
          </button>

          {!isLinked && (
            <div className="inline-flex rounded-md border border-slate-200 bg-white p-0.5 text-[10.5px]">
              <button
                type="button"
                onClick={() => setActiveArch('upper')}
                className={`rounded px-2 py-0.5 font-medium cursor-pointer ${
                  activeArch === 'upper' ? 'bg-blue-600 text-white' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                上排
              </button>
              <button
                type="button"
                onClick={() => setActiveArch('lower')}
                className={`rounded px-2 py-0.5 font-medium cursor-pointer ${
                  activeArch === 'lower' ? 'bg-rose-600 text-white' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                下排
              </button>
            </div>
          )}

          {onAlignUpperLowerSymmetry && (
            <button
              type="button"
              onClick={onAlignUpperLowerSymmetry}
              title="一键左右镜像对称并将上下排牙齿颗数、宽度比例、中线、倾角与牙弓弧度同步对齐"
              className="inline-flex items-center gap-1 rounded-md border border-indigo-200 bg-indigo-50 px-2 py-1 text-[11px] font-medium text-indigo-700 hover:bg-indigo-100 cursor-pointer whitespace-nowrap"
            >
              <AlignCenterVertical className="h-3.5 w-3.5" />
              上下对齐对称
            </button>
          )}

          <button
            type="button"
            onClick={resetCurve}
            disabled={!dirty && isLinked}
            className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-600 hover:bg-slate-50 disabled:opacity-40 cursor-pointer whitespace-nowrap"
          >
            <RotateCcw className="h-3 w-3" />
            重置弧度
          </button>
        </div>
      </div>

      {/* Arch Curve Presets */}
      <div className="flex flex-wrap items-center gap-1.5">
        {ARCH_CURVE_PRESETS.map((p) => (
          <button
            key={p.id}
            type="button"
            title={p.desc}
            onClick={() => applyCurve({ ...p.curve })}
            className="rounded-md border border-slate-200 bg-slate-50/70 px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:border-blue-300 hover:bg-blue-50 hover:text-blue-700 transition-colors cursor-pointer whitespace-nowrap"
          >
            {p.label}
          </button>
        ))}
      </div>

      {/* Dual Interactive Live SVG Visualizers */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
        <div className="rounded-lg border border-slate-200 bg-slate-950 p-2">
          <div className="mb-1 flex items-center justify-between text-[10px] text-slate-400">
            <span>俯视牙弓弧度（可拖白点调宽/曲率）</span>
            <span className="font-mono text-slate-300">
              宽 {currentCurve.widthScale.toFixed(2)} · 曲 {currentCurve.depthScale.toFixed(2)}
            </span>
          </div>
          <svg
            ref={topSvgRef}
            viewBox="0 0 180 112"
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerUp}
            className="w-full h-auto rounded border border-slate-800 bg-[#0e1522] touch-none select-none"
          >
            <line x1={90} y1={6} x2={90} y2={106} stroke="rgba(148,163,184,0.18)" strokeDasharray="3 3" />
            <line x1={12} y1={22} x2={168} y2={22} stroke="rgba(148,163,184,0.15)" strokeDasharray="2 3" />
            <text x={94} y={14} fontSize={8} fill="rgba(148,163,184,0.65)">前牙切缘</text>
            {/* Lower arch */}
            <path d={topLower.d} fill="none" stroke="#fb7185" strokeWidth={1.6} opacity={editingArch === 'lower' || isLinked ? 0.92 : 0.45} />
            {topLower.dots.map((pt, i) => (
              <circle key={`tl-${i}`} cx={pt.x} cy={pt.y} r={pt.missing ? 1.8 : 2.3} fill={pt.missing ? 'none' : '#fda4af'} stroke={pt.missing ? '#fb7185' : 'none'} strokeWidth={0.8} opacity={editingArch === 'lower' || isLinked ? 0.85 : 0.35} />
            ))}
            {/* Upper arch */}
            <path d={topUpper.d} fill="none" stroke="#60a5fa" strokeWidth={2} opacity={editingArch === 'upper' || isLinked ? 0.98 : 0.45} />
            {topUpper.dots.map((pt, i) => (
              <circle key={`tu-${i}`} cx={pt.x} cy={pt.y} r={pt.missing ? 2.0 : 2.6} fill={pt.missing ? 'none' : '#e0f2fe'} stroke={pt.missing ? '#60a5fa' : '#2563eb'} strokeWidth={0.8} opacity={editingArch === 'upper' || isLinked ? 0.95 : 0.35} />
            ))}
            {/* Interactive drag handles */}
            <circle
              cx={activeTop.frontHandle.x}
              cy={activeTop.frontHandle.y}
              r={5.5}
              fill={dragMode === 'depth' ? '#38bdf8' : '#ffffff'}
              stroke="#0f172a"
              strokeWidth={1.5}
              className="cursor-ns-resize"
              onPointerDown={handlePointerDown('depth')}
            />
            <circle
              cx={activeTop.sideHandle.x}
              cy={activeTop.sideHandle.y}
              r={5.5}
              fill={dragMode === 'width' ? '#38bdf8' : '#ffffff'}
              stroke="#0f172a"
              strokeWidth={1.5}
              className="cursor-move"
              onPointerDown={handlePointerDown('width')}
            />
          </svg>
        </div>

        <div className="rounded-lg border border-slate-200 bg-slate-950 p-2">
          <div className="mb-1 flex items-center justify-between text-[10px] text-slate-400">
            <span>正视微笑弧线 / Spee 曲线</span>
            <span className="font-mono text-slate-300">
              弧 {currentCurve.smileCurveY >= 0 ? '+' : ''}{currentCurve.smileCurveY.toFixed(2)} · 高 {Math.round(currentCurve.offsetY * 100)}%
            </span>
          </div>
          <svg viewBox="0 0 180 112" className="w-full h-auto rounded border border-slate-800 bg-[#140d14]">
            <line x1={90} y1={8} x2={90} y2={104} stroke="rgba(148,163,184,0.18)" strokeDasharray="3 3" />
            <line x1={12} y1={56} x2={168} y2={56} stroke="rgba(148,163,184,0.22)" strokeDasharray="3 3" />
            <text x={14} y={52} fontSize={7.5} fill="rgba(148,163,184,0.58)">水平基准</text>
            {/* Lower curve */}
            <path d={frontLower.d} fill="none" stroke="#fb7185" strokeWidth={1.7} opacity={editingArch === 'lower' || isLinked ? 0.92 : 0.45} />
            {frontLower.dots.map((pt, i) => (
              <circle key={`fl-${i}`} cx={pt.x} cy={pt.y} r={pt.missing ? 1.8 : 2.5} fill={pt.missing ? 'none' : '#fda4af'} stroke={pt.missing ? '#fb7185' : 'none'} strokeWidth={0.8} opacity={editingArch === 'lower' || isLinked ? 0.9 : 0.35} />
            ))}
            {/* Upper curve */}
            <path d={frontUpper.d} fill="none" stroke="#60a5fa" strokeWidth={2.1} opacity={editingArch === 'upper' || isLinked ? 0.98 : 0.45} />
            {frontUpper.dots.map((pt, i) => (
              <circle key={`fu-${i}`} cx={pt.x} cy={pt.y} r={pt.missing ? 2.0 : 2.8} fill={pt.missing ? 'none' : '#f8fafc'} stroke={pt.missing ? '#60a5fa' : '#2563eb'} strokeWidth={0.8} opacity={editingArch === 'upper' || isLinked ? 0.95 : 0.35} />
            ))}
          </svg>
        </div>
      </div>

      {/* All 9 Arch Curvature Sliders */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-x-4 gap-y-2.5 rounded-lg border border-slate-200 bg-slate-50/50 p-3">
        {ARCH_SLIDERS.map((sl) => {
          const val = currentCurve[sl.key];
          const isModified = Math.abs(val - sl.defaultVal) > 1e-3;
          return (
            <div key={sl.key} title={sl.hint}>
              <div className="flex items-center justify-between text-xs">
                <label
                  htmlFor={`arch-curve-${sl.key}`}
                  className={`font-medium ${isModified ? 'text-blue-700' : 'text-slate-700'}`}
                >
                  {sl.label}
                </label>
                <button
                  type="button"
                  onClick={() => updateKey(sl.key, sl.defaultVal)}
                  title="点击恢复默认值"
                  className="font-mono text-[11px] tabular-nums text-slate-800 hover:text-blue-600 cursor-pointer"
                >
                  {sl.fmt(val)}
                </button>
              </div>
              <input
                id={`arch-curve-${sl.key}`}
                type="range"
                min={sl.min}
                max={sl.max}
                step={sl.step}
                value={val}
                onChange={(e) => updateKey(sl.key, Number(e.target.value))}
                className="mt-1 h-1.5 w-full cursor-pointer accent-blue-600"
              />
            </div>
          );
        })}
      </div>
    </div>
  );
};
