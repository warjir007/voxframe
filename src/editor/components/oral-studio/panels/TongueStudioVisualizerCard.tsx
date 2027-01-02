/**
 * 舌形蓝图与剖面（次要视图，默认折叠在舌头页底部）：
 * 俯视蓝图拖白点调宽/长/尖宽，侧面剖面同步当前调试姿态。
 * 样式模板与姿态滑杆已分别迁到样式卡/姿态面板，这里不再重复。
 */
import React, { useMemo, useRef, useState } from 'react';
import { RotateCcw } from 'lucide-react';
import {
  createDefaultTongueShapeConfig,
  getTongueShapeConfigFast,
  resolveOralPaletteFast,
} from '../../../../core/dentalConfig';
import type { OralDebugPoseParams } from '../../../../core/oralPresets';
import type { DentalArchConfig, TongueShapeConfig, TongueStyle } from '../../../../core/types';
import { buildOralXrayGeometry, type XrayPoint } from '../oralXray';

export interface TongueStudioVisualizerCardProps {
  dentalConfig: DentalArchConfig;
  onChangeDentalConfig: (next: DentalArchConfig) => void;
  oralParams: OralDebugPoseParams;
}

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

export const TongueStudioVisualizerCard: React.FC<TongueStudioVisualizerCardProps> = ({ dentalConfig, onChangeDentalConfig, oralParams }) => {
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
      <div className="flex items-center justify-between gap-2">
        <p className="text-[12px] text-slate-500">拖白点调舌宽/舌长/舌尖宽，剖面同步当前姿态</p>
        <button type="button" onClick={() => onChangeDentalConfig({ ...dentalConfig, tongueStyle: 'anatomical', tongueColor: 'auto', tongueConfig: createDefaultTongueShapeConfig('anatomical') })}
          className="inline-flex min-h-[40px] shrink-0 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 text-[12px] font-medium text-slate-600 cursor-pointer">
          <RotateCcw className="h-3.5 w-3.5" />默认舌形
        </button>
      </div>

      {/* Dual Real-Time SVG Visualizers */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
        {/* Left: Top-Down Interactive Tongue Geometry Blueprint */}
        <div className="rounded-lg border border-slate-200 bg-slate-950 p-2">
          <div className="mb-1 flex items-center justify-between text-[11.5px] text-slate-300">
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
              r={9}
              fill={dragMode === 'width' ? '#f472b6' : '#ffffff'}
              stroke="#0f172a"
              strokeWidth={1.5}
              className="cursor-ew-resize"
              onPointerDown={handlePointerDown('width')}
            />
            <circle
              cx={blueprint.tipHandle.x}
              cy={blueprint.tipHandle.y}
              r={9}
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
          <div className="mb-1 flex items-center justify-between text-[11.5px] text-slate-300">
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
                className={`rounded-full px-1.5 py-0.5 text-[11px] font-medium ${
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

    </div>
  );
};
