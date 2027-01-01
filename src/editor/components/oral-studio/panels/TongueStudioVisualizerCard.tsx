/**
 * 舌形实时编排与调试台（Tongue Studio Visualizer & Live Debugger）：
 * - 双视图实时 SVG 预览：
 *   1) 俯视/前伸舌体几何塑形蓝图（支持直接拖拽控制点实时调宽 widthScale、长度 lengthScale、舌尖宽 tipWidthScale）
 *   2) 侧面矢状动态舌位剖面（同步当前调试姿态与舌形/舌位偏置，实时显示接触状态标签）
 * - 一键舌形模板（仿生/二次元/圆润/尖锐/心形/分叉/猫舌）与音素舌位快速测试条
 * - 实时测试滑块（张口/抬舌/卷舌/贴腭/伸舌）只驱动调试预览姿态，不污染音素库
 */
import React, { useMemo, useRef, useState } from 'react';
import { RotateCcw } from 'lucide-react';
import {
  createDefaultTongueShapeConfig,
  getTongueShapeConfigFast,
  resolveOralPaletteFast,
} from '../../../../core/dentalConfig';
import { DEFAULT_ORAL_DEBUG_POSE, ORAL_VISEME_PRESETS, type OralDebugPoseParams } from '../../../../core/oralPresets';
import type { DentalArchConfig, TongueShapeConfig, TongueStyle } from '../../../../core/types';
import { buildOralXrayGeometry, type XrayPoint } from '../oralXray';

export interface TongueStudioVisualizerCardProps {
  dentalConfig: DentalArchConfig;
  onChangeDentalConfig: (next: DentalArchConfig) => void;
  oralParams: OralDebugPoseParams;
  oralDebugActive: boolean;
  onToggleOralDebugActive: (active: boolean) => void;
  onToggleOralDebugAutoCycle: (auto: boolean) => void;
  onChangeOralParams: (next: OralDebugPoseParams) => void;
}

const TONGUE_MORPH_PRESETS: ReadonlyArray<{ id: TongueStyle; label: string; desc: string }> = [
  { id: 'anatomical', label: '仿生肌肉舌', desc: '写实舌体轮廓、中沟与舌背高光' },
  { id: 'cute-round', label: '可爱圆润舌', desc: '宽厚圆钝萌系舌尖与湿润反光' },
  { id: 'anime-flat', label: '二次元平舌', desc: '干净动画扁平色块与简明轮廓' },
  { id: 'pointed', label: '尖锐细舌', desc: '修长收敛尖舌尖，适合精灵/拟兽' },
  { id: 'heart', label: '心形甜舌', desc: '微心形双叶前缘与甜美弧线' },
  { id: 'forked', label: '魔鬼分叉舌', desc: '细长锐利分叉信子造型' },
  { id: 'cat-rough', label: '猫咪倒刺舌', desc: '圆厚舌背叠加猫咪倒刺质感' },
];

const QUICK_TONGUE_POSES: ReadonlyArray<{ id: string; label: string }> = [
  { id: 'aa', label: '自然放松 Ah' },
  { id: 'dtnl', label: '抵龈 D/T/N/L' },
  { id: 'zh', label: '翘舌 ZH/SH/R' },
  { id: 'lr', label: '卷舌 L/R' },
  { id: 'ee', label: '贴腭 I/E' },
  { id: 'th', label: '伸舌 TH' },
  { id: 'sz', label: '嘶音 S/Z' },
  { id: 'oo', label: '圆唇低放 O/U' },
];

const LIVE_TONGUE_CONTROLS: ReadonlyArray<{
  key: 'openness' | 'tongueLift' | 'tongueCurl' | 'tongueBlade' | 'tongueProtrusion';
  label: string;
  min: number;
  max: number;
  step: number;
  fmt: (v: number) => string;
}> = [
  { key: 'openness', label: '张口度 Open', min: 0.08, max: 1.0, step: 0.02, fmt: (v) => `${Math.round(v * 100)}%` },
  { key: 'tongueLift', label: '舌尖抬升 Lift', min: 0, max: 1, step: 0.02, fmt: (v) => `${Math.round(v * 100)}%` },
  { key: 'tongueCurl', label: '卷舌曲率 Curl', min: -1, max: 1, step: 0.04, fmt: (v) => `${v >= 0 ? '+' : ''}${Math.round(v * 100)}%` },
  { key: 'tongueBlade', label: '舌面贴腭 Blade', min: 0, max: 1, step: 0.02, fmt: (v) => `${Math.round(v * 100)}%` },
  { key: 'tongueProtrusion', label: '伸舌出齿 Protrusion', min: 0, max: 1, step: 0.02, fmt: (v) => `${Math.round(v * 100)}%` },
];

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

const smooth = (pts: XrayPoint[]) => {
  if (pts.length < 3) return `M ${pts.map((p) => `${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' L ')}`;
  let d = `M ${pts[0].x.toFixed(1)} ${pts[0].y.toFixed(1)}`;
  for (let i = 1; i < pts.length - 1; i++) {
    const mx = ((pts[i].x + pts[i + 1].x) * 0.5).toFixed(1);
    const my = ((pts[i].y + pts[i + 1].y) * 0.5).toFixed(1);
    d += ` Q ${pts[i].x.toFixed(1)} ${pts[i].y.toFixed(1)} ${mx} ${my}`;
  }
  const last = pts[pts.length - 1];
  return `${d} L ${last.x.toFixed(1)} ${last.y.toFixed(1)}`;
};

function buildTopDownTongueSvg(
  tc: TongueShapeConfig,
  tongueStyle: TongueStyle,
  oralParams: OralDebugPoseParams
) {
  const w = 180;
  const h = 112;
  const cx = w * 0.5;
  const rootY = 104;
  const protShift = Math.max(0, oralParams.tongueProtrusion * tc.protrusionGain) * 10;
  const curlPull = Math.max(0, oralParams.tongueCurl * tc.curlGain) * 12;
  const restShift = tc.restHeight * 10;
  const halfBodyW = clamp(32 * tc.widthScale, 15, 58);
  const lengthPx = clamp(52 * tc.lengthScale + protShift - curlPull - restShift * 0.35, 24, 92);
  const tipY = clamp(rootY - lengthPx, 10, rootY - 22);
  const forkRatio =
    tc.forkDepth > 0.02
      ? tc.forkDepth
      : tongueStyle === 'forked'
        ? 0.45
        : tongueStyle === 'heart'
          ? 0.24
          : 0;
  const tipSharp = tongueStyle === 'pointed' ? Math.max(tc.tipSharpness, 0.55) : tc.tipSharpness;
  const tipHalfW = clamp(halfBodyW * (0.36 + tc.tipWidthScale * 0.26) * (1 - tipSharp * 0.55), 5, halfBodyW * 0.96);
  const shoulderY = rootY - lengthPx * 0.44;
  const shoulderFactor = tongueStyle === 'cute-round' ? 1.06 : tipSharp > 0.55 ? 0.78 : 0.94;
  const shoulderW = halfBodyW * shoulderFactor;

  let path: string;
  if (forkRatio > 0.03) {
    const notchDepth = 4 + forkRatio * (tongueStyle === 'heart' ? 16 : 22);
    const lobeX = Math.max(7, tipHalfW * 0.85);
    path =
      tongueStyle === 'heart'
        ? [
            `M ${(cx - halfBodyW * 0.95).toFixed(1)} ${rootY.toFixed(1)}`,
            `Q ${(cx - shoulderW * 1.04).toFixed(1)} ${shoulderY.toFixed(1)} ${(cx - lobeX).toFixed(1)} ${(tipY + 2).toFixed(1)}`,
            `Q ${(cx - lobeX * 0.35).toFixed(1)} ${(tipY - 2).toFixed(1)} ${cx.toFixed(1)} ${(tipY + notchDepth).toFixed(1)}`,
            `Q ${(cx + lobeX * 0.35).toFixed(1)} ${(tipY - 2).toFixed(1)} ${(cx + lobeX).toFixed(1)} ${(tipY + 2).toFixed(1)}`,
            `Q ${(cx + shoulderW * 1.04).toFixed(1)} ${shoulderY.toFixed(1)} ${(cx + halfBodyW * 0.95).toFixed(1)} ${rootY.toFixed(1)} Z`,
          ].join(' ')
        : [
            `M ${(cx - halfBodyW * 0.9).toFixed(1)} ${rootY.toFixed(1)}`,
            `Q ${(cx - shoulderW).toFixed(1)} ${shoulderY.toFixed(1)} ${(cx - lobeX).toFixed(1)} ${tipY.toFixed(1)}`,
            `L ${cx.toFixed(1)} ${(tipY + notchDepth).toFixed(1)}`,
            `L ${(cx + lobeX).toFixed(1)} ${tipY.toFixed(1)}`,
            `Q ${(cx + shoulderW).toFixed(1)} ${shoulderY.toFixed(1)} ${(cx + halfBodyW * 0.9).toFixed(1)} ${rootY.toFixed(1)} Z`,
          ].join(' ');
  } else {
    path = [
      `M ${(cx - halfBodyW).toFixed(1)} ${rootY.toFixed(1)}`,
      `Q ${(cx - shoulderW).toFixed(1)} ${shoulderY.toFixed(1)} ${(cx - tipHalfW).toFixed(1)} ${(tipY + 8 + tipSharp * 3).toFixed(1)}`,
      `Q ${cx.toFixed(1)} ${(tipY - (1 - tipSharp) * 4).toFixed(1)} ${(cx + tipHalfW).toFixed(1)} ${(tipY + 8 + tipSharp * 3).toFixed(1)}`,
      `Q ${(cx + shoulderW).toFixed(1)} ${shoulderY.toFixed(1)} ${(cx + halfBodyW).toFixed(1)} ${rootY.toFixed(1)} Z`,
    ].join(' ');
  }

  return {
    w,
    h,
    cx,
    rootY,
    tipY,
    halfBodyW,
    tipHalfW,
    shoulderY,
    forkOffset: forkRatio > 0.03 ? 4 + forkRatio * 18 : 6,
    path,
    widthHandle: { x: clamp(cx + halfBodyW, cx + 12, w - 10), y: clamp(shoulderY + 8, 22, rootY - 12) },
    tipHandle: { x: clamp(cx + tipHalfW, cx + 6, w - 10), y: clamp(tipY + 4, 10, rootY - 18) },
  };
}

export const TongueStudioVisualizerCard: React.FC<TongueStudioVisualizerCardProps> = ({
  dentalConfig,
  onChangeDentalConfig,
  oralParams,
  oralDebugActive,
  onToggleOralDebugActive,
  onToggleOralDebugAutoCycle,
  onChangeOralParams,
}) => {
  const tc = getTongueShapeConfigFast(dentalConfig);
  const pal = resolveOralPaletteFast(dentalConfig);
  const curStyle = (dentalConfig.tongueStyle || 'anatomical') as TongueStyle;

  const [dragMode, setDragMode] = useState<'none' | 'width' | 'tip'>('none');
  const dragStartRef = useRef<{
    x: number;
    y: number;
    widthScale: number;
    lengthScale: number;
    tipWidthScale: number;
  } | null>(null);

  const updateTc = (patch: Partial<TongueShapeConfig>) => {
    onChangeDentalConfig({
      ...dentalConfig,
      tongueConfig: { ...tc, ...patch },
    });
  };

  const applyPose = (next: OralDebugPoseParams) => {
    if (!oralDebugActive) onToggleOralDebugActive(true);
    onToggleOralDebugAutoCycle(false);
    onChangeOralParams(next);
  };

  const blueprint = useMemo(
    () => buildTopDownTongueSvg(tc, curStyle, oralParams),
    [tc, curStyle, oralParams]
  );

  // Side sagittal cutaway driven by both live debug pose & configured tongue gain/restHeight/length
  const effectiveSidePose = useMemo<OralDebugPoseParams>(() => ({
    ...oralParams,
    openness: Math.max(0.18, oralParams.openness),
    tongueLift: clamp(oralParams.tongueLift * tc.liftGain + Math.max(0, tc.restHeight) * 0.25, 0, 1),
    tongueCurl: clamp(oralParams.tongueCurl * tc.curlGain - Math.max(0, -tc.restHeight) * 0.3, -1, 1),
    tongueBlade: clamp(oralParams.tongueBlade * tc.bladeGain + Math.max(0, tc.restHeight) * 0.15, 0, 1),
    tongueProtrusion: clamp(oralParams.tongueProtrusion * tc.protrusionGain, 0, 1),
  }), [oralParams, tc]);

  const sideGeo = useMemo(
    () => buildOralXrayGeometry(effectiveSidePose, effectiveSidePose.tongueProtrusion),
    [effectiveSidePose]
  );
  const sideTonguePath = `${smooth(sideGeo.tongue)} Q ${(sideGeo.tongueTip.x + 6).toFixed(1)} ${(sideGeo.tongueTip.y + 4).toFixed(1)} ${sideGeo.tongueUnderside[0].x.toFixed(1)} ${sideGeo.tongueUnderside[0].y.toFixed(1)} ${sideGeo.tongueUnderside.slice(1).map((p) => `L ${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' ')} Q ${(sideGeo.tongue[0].x - 12).toFixed(1)} ${(sideGeo.tongue[0].y + 6).toFixed(1)} ${sideGeo.tongue[0].x.toFixed(1)} ${sideGeo.tongue[0].y.toFixed(1)} Z`;

  const handlePointerDown = (mode: 'width' | 'tip') => (e: React.PointerEvent) => {
    e.preventDefault();
    (e.currentTarget as Element).setPointerCapture(e.pointerId);
    dragStartRef.current = {
      x: e.clientX,
      y: e.clientY,
      widthScale: tc.widthScale,
      lengthScale: tc.lengthScale,
      tipWidthScale: tc.tipWidthScale,
    };
    setDragMode(mode);
  };

  const handlePointerMove = (e: React.PointerEvent) => {
    if (dragMode === 'none' || !dragStartRef.current) return;
    const dx = e.clientX - dragStartRef.current.x;
    const dy = e.clientY - dragStartRef.current.y;
    if (dragMode === 'width') {
      const nextW = Math.round(clamp(dragStartRef.current.widthScale + dx * 0.012, 0.5, 1.55) * 50) / 50;
      updateTc({ widthScale: nextW });
    } else {
      const nextL = Math.round(clamp(dragStartRef.current.lengthScale - dy * 0.012, 0.55, 1.5) * 50) / 50;
      const nextTipW = Math.round(clamp(dragStartRef.current.tipWidthScale + dx * 0.014, 0.45, 1.55) * 50) / 50;
      updateTc({ lengthScale: nextL, tipWidthScale: nextTipW });
    }
  };

  const handlePointerUp = () => {
    dragStartRef.current = null;
    setDragMode('none');
  };

  const sideContacts: Array<[string, boolean]> = [
    ['舌尖抵龈', sideGeo.contacts.tongueTipAlveolar],
    ['舌面贴腭', sideGeo.contacts.tongueBodyPalate],
    ['齿间吐舌', effectiveSidePose.tongueProtrusion > 0.28],
    ['卷舌翘曲', effectiveSidePose.tongueCurl > 0.28],
  ];

  return (
    <div className="rounded-xl border border-pink-200/80 bg-white p-3.5 space-y-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-xs font-semibold text-slate-900">
            舌形实时编排与动态调试台（Tongue Studio &amp; Live Articulation）
          </h3>
          <p className="text-[11px] text-slate-500">
            可直接拖动蓝图白点实时调节舌宽、舌长与舌尖宽窄，右侧同步矢状剖面舌位与真实肌肉接触状态
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            onChangeDentalConfig({
              ...dentalConfig,
              tongueStyle: 'anatomical',
              tongueColor: 'auto',
              tongueConfig: createDefaultTongueShapeConfig('anatomical'),
            });
          }}
          className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-600 hover:bg-slate-50 cursor-pointer whitespace-nowrap"
        >
          <RotateCcw className="h-3 w-3" />
          恢复默认舌形
        </button>
      </div>

      {/* Quick Tongue Morph Presets */}
      <div className="flex flex-wrap items-center gap-1.5">
        {TONGUE_MORPH_PRESETS.map((preset) => {
          const active = curStyle === preset.id;
          return (
            <button
              key={preset.id}
              type="button"
              title={preset.desc}
              onClick={() => {
                const defs = createDefaultTongueShapeConfig(preset.id);
                onChangeDentalConfig({
                  ...dentalConfig,
                  tongueStyle: preset.id,
                  tongueConfig: {
                    ...tc,
                    visible: true,
                    widthScale: defs.widthScale,
                    tipSharpness: defs.tipSharpness,
                    forkDepth: defs.forkDepth,
                    sulcusDepth: defs.sulcusDepth,
                    sheenIntensity: defs.sheenIntensity,
                  },
                });
              }}
              className={`rounded-md border px-2.5 py-1 text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
                active
                  ? 'border-pink-600 bg-pink-600 text-white'
                  : 'border-slate-200 bg-slate-50/70 text-slate-700 hover:border-pink-300 hover:bg-pink-50 hover:text-pink-700'
              }`}
            >
              {preset.label}
            </button>
          );
        })}
      </div>

      {/* Dual Real-Time SVG Visualizers */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
        {/* Left: Top-Down Interactive Tongue Geometry Blueprint */}
        <div className="rounded-lg border border-slate-200 bg-slate-950 p-2">
          <div className="mb-1 flex items-center justify-between text-[10px] text-slate-400">
            <span>俯视舌形蓝图（拖白点调宽/长/尖宽）</span>
            <span className="font-mono text-slate-300">
              宽 {Math.round(tc.widthScale * 100)}% · 长 {Math.round(tc.lengthScale * 100)}% · 尖 {Math.round(tc.tipWidthScale * 100)}%
            </span>
          </div>
          <svg
            viewBox={`0 0 ${blueprint.w} ${blueprint.h}`}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerUp}
            className="w-full h-auto rounded border border-slate-800 bg-[#1a0b11] touch-none select-none"
          >
            {/* Outer dental arch reference curve */}
            <path
              d="M 28 102 Q 28 18 90 12 Q 152 18 152 102"
              fill="none"
              stroke="rgba(248, 250, 252, 0.16)"
              strokeWidth={4.5}
              strokeDasharray="6 4"
            />
            <line x1={90} y1={6} x2={90} y2={106} stroke="rgba(148,163,184,0.16)" strokeDasharray="3 3" />

            {tc.visible ? (
              <g>
                <path
                  d={blueprint.path}
                  fill={`rgb(${pal.tongueBody[0]}, ${pal.tongueBody[1]}, ${pal.tongueBody[2]})`}
                  stroke={`rgb(${pal.tongueTip[0]}, ${pal.tongueTip[1]}, ${pal.tongueTip[2]})`}
                  strokeWidth={1.6}
                />
                {tc.sulcusDepth > 0.05 && (
                  <line
                    x1={blueprint.cx}
                    y1={blueprint.tipY + blueprint.forkOffset + 4}
                    x2={blueprint.cx}
                    y2={blueprint.rootY - 4}
                    stroke={`rgb(${pal.tongueSulcus[0]}, ${pal.tongueSulcus[1]}, ${pal.tongueSulcus[2]})`}
                    strokeWidth={Math.min(3.5, 1.4 + tc.sulcusDepth)}
                    strokeLinecap="round"
                    opacity={0.7}
                  />
                )}
                {tc.sheenIntensity > 0.08 && (
                  <ellipse
                    cx={blueprint.cx - blueprint.halfBodyW * 0.34}
                    cy={blueprint.tipY + 18}
                    rx={Math.max(3, blueprint.halfBodyW * 0.18)}
                    ry={6}
                    fill={`rgb(${pal.tongueHighlight[0]}, ${pal.tongueHighlight[1]}, ${pal.tongueHighlight[2]})`}
                    opacity={Math.min(0.45, tc.sheenIntensity * 0.24)}
                    transform={`rotate(-14 ${blueprint.cx - blueprint.halfBodyW * 0.34} ${blueprint.tipY + 18})`}
                  />
                )}
                {curStyle === 'cat-rough' && (
                  <g fill={`rgb(${pal.tongueSulcus[0]}, ${pal.tongueSulcus[1]}, ${pal.tongueSulcus[2]})`} opacity={0.5}>
                    {[-10, 10, -14, 0, 14].map((dx, i) => (
                      <circle key={i} cx={blueprint.cx + dx} cy={blueprint.tipY + (i < 2 ? 22 : 34)} r={1.6} />
                    ))}
                  </g>
                )}
              </g>
            ) : (
              <text x={90} y={60} textAnchor="middle" fontSize={10} fill="rgba(248,113,113,0.8)">舌头已隐藏</text>
            )}

            {/* Drag handles */}
            <circle
              cx={blueprint.widthHandle.x}
              cy={blueprint.widthHandle.y}
              r={5.2}
              fill={dragMode === 'width' ? '#f472b6' : '#ffffff'}
              stroke="#0f172a"
              strokeWidth={1.5}
              className="cursor-ew-resize"
              onPointerDown={handlePointerDown('width')}
            />
            <circle
              cx={blueprint.tipHandle.x}
              cy={blueprint.tipHandle.y}
              r={5.2}
              fill={dragMode === 'tip' ? '#f472b6' : '#ffffff'}
              stroke="#0f172a"
              strokeWidth={1.5}
              className="cursor-move"
              onPointerDown={handlePointerDown('tip')}
            />
          </svg>
        </div>

        {/* Right: Real-Time Sagittal Articulation Profile */}
        <div className="rounded-lg border border-slate-200 bg-slate-950 p-2">
          <div className="mb-1 flex items-center justify-between text-[10px] text-slate-400">
            <span>动态矢状面舌位剖面</span>
            <span className="font-mono text-slate-300">
              舌位 {tc.restHeight >= 0 ? '+' : ''}{Math.round(tc.restHeight * 100)}% · 坡 {Math.round((tc.archSlopeGain ?? 1) * 100)}%
            </span>
          </div>
          <svg
            viewBox={`48 34 300 188`}
            className="w-full h-auto rounded border border-slate-800 bg-[#250c15]"
          >
            {/* Palate + velum */}
            <path
              d={smooth([...sideGeo.palate, sideGeo.velumTip])}
              fill="none"
              stroke="rgba(244, 168, 182, 0.72)"
              strokeWidth={6}
              strokeLinecap="round"
            />
            {/* Upper & lower teeth */}
            <rect x={sideGeo.upperTeeth.x} y={sideGeo.upperTeeth.y} width={sideGeo.upperTeeth.w} height={sideGeo.upperTeeth.h} rx={3} fill="#f6ecd2" stroke="#c8ad74" />
            <rect x={sideGeo.lowerTeeth.x} y={sideGeo.lowerTeeth.y} width={sideGeo.lowerTeeth.w} height={sideGeo.lowerTeeth.h} rx={3} fill="#f6ecd2" stroke="#c8ad74" />
            {/* Tongue body */}
            {tc.visible && (
              <>
                <path
                  d={sideTonguePath}
                  fill={`rgb(${pal.tongueBody[0]}, ${pal.tongueBody[1]}, ${pal.tongueBody[2]})`}
                  stroke={`rgb(${pal.tongueTip[0]}, ${pal.tongueTip[1]}, ${pal.tongueTip[2]})`}
                  strokeWidth={1.6}
                />
                <circle cx={sideGeo.tongueTip.x} cy={sideGeo.tongueTip.y} r={3} fill="#fff" opacity={0.85} />
              </>
            )}
            {/* Lips */}
            <circle cx={sideGeo.upperLip.x} cy={sideGeo.upperLip.y} r={8.5} fill="#cf576e" />
            <circle cx={sideGeo.lowerLip.x} cy={sideGeo.lowerLip.y} r={9} fill="#cf576e" />
          </svg>
          <div className="mt-1.5 flex flex-wrap gap-1">
            {sideContacts.map(([lbl, on]) => (
              <span
                key={lbl}
                className={`rounded-full px-1.5 py-0.5 text-[9.5px] font-medium ${
                  on
                    ? 'bg-pink-500/20 text-pink-200 border border-pink-400/40'
                    : 'bg-slate-900 text-slate-500 border border-slate-800'
                }`}
              >
                {lbl}{on ? ' ●' : ''}
              </span>
            ))}
          </div>
        </div>
      </div>

      {/* Live Articulation Pose Test Strip + Real-Time Pose Sliders */}
      <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-2.5 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-1.5">
          <div className="flex flex-wrap items-center gap-1">
            <span className="text-[11px] font-semibold text-slate-700 mr-1">实时舌位调试姿态：</span>
            {QUICK_TONGUE_POSES.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  const p = ORAL_VISEME_PRESETS.find((x) => x.id === item.id);
                  if (p) applyPose(p.pose);
                }}
                className="rounded-md border border-slate-200 bg-white px-2 py-0.5 text-[10.5px] font-medium text-slate-700 hover:border-pink-300 hover:bg-pink-50 hover:text-pink-700 cursor-pointer whitespace-nowrap"
              >
                {item.label}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={() => applyPose(DEFAULT_ORAL_DEBUG_POSE)}
            className="rounded border border-slate-200 bg-white px-2 py-0.5 text-[10px] text-slate-500 hover:text-slate-800 cursor-pointer whitespace-nowrap"
          >
            重置测试姿态
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
          {LIVE_TONGUE_CONTROLS.map((ctrl) => {
            const val = oralParams[ctrl.key];
            return (
              <div key={ctrl.key}>
                <div className="flex items-center justify-between text-[10.5px]">
                  <label htmlFor={`tongue-live-${ctrl.key}`} className="font-medium text-slate-700">
                    {ctrl.label}
                  </label>
                  <span className="font-mono tabular-nums text-slate-900">{ctrl.fmt(val)}</span>
                </div>
                <input
                  id={`tongue-live-${ctrl.key}`}
                  type="range"
                  min={ctrl.min}
                  max={ctrl.max}
                  step={ctrl.step}
                  value={val}
                  onChange={(e) =>
                    applyPose({
                      ...oralParams,
                      [ctrl.key]: Number(e.target.value),
                    })
                  }
                  className="mt-1 h-1.5 w-full cursor-pointer accent-pink-600"
                />
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
