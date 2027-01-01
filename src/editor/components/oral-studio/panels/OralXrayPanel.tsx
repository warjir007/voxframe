/**
 * 口腔透视： sagittal cutaway of the whole oral cavity (nasal cavity, lips,
 * teeth, hard/soft palate, tongue root->tip, pharynx, jaw), live-synced to
 * the current oral debug pose — phoneme preview, pose sliders and auto-cycle
 * all move it. Mobile-compact: full-width SVG, small Chinese labels with
 * leader lines, contact chips underneath.
 */
import React, { useMemo, useState } from 'react';
import type { OralDebugPoseParams } from '../../../../core/oralPresets';
import { buildOralXrayGeometry, type XrayPoint } from '../oralXray';

const smooth = (pts: XrayPoint[]) => {
  if (pts.length < 3) return `M ${pts.map((p) => `${p.x} ${p.y}`).join(' L ')}`;
  let d = `M ${pts[0].x} ${pts[0].y}`;
  for (let i = 1; i < pts.length - 1; i++) {
    const mx = (pts[i].x + pts[i + 1].x) / 2;
    const my = (pts[i].y + pts[i + 1].y) / 2;
    d += ` Q ${pts[i].x} ${pts[i].y} ${mx} ${my}`;
  }
  const last = pts[pts.length - 1];
  return `${d} L ${last.x} ${last.y}`;
};

const Label: React.FC<{ x: number; y: number; tx: number; ty: number; text: string; anchor?: string }> = ({
  x, y, tx, ty, text, anchor = 'middle',
}) => (
  <g>
    <line x1={x} y1={y} x2={tx} y2={ty} stroke="#94a3b8" strokeWidth="0.7" strokeDasharray="2 2" />
    <circle cx={x} cy={y} r="1.6" fill="#64748b" />
    <text x={tx} y={ty} fontSize="10" fill="#334155" textAnchor={anchor as never} fontWeight="600">{text}</text>
  </g>
);

export const OralXrayPanel: React.FC<{
  oralParams: OralDebugPoseParams;
  visemeLabel?: string;
}> = ({ oralParams, visemeLabel }) => {
  const [showLabels, setShowLabels] = useState(true);
  const [showAirflow, setShowAirflow] = useState(true);
  const g = useMemo(() => buildOralXrayGeometry(oralParams), [oralParams]);
  const tonguePath = `${smooth(g.tongue)} L ${g.tongueTip.x - 6} ${196 + g.jawDrop * 0.5} L 96 204 Z`;
  const palatePath = smooth([...g.palate, g.velumTip]);
  const contactChips: Array<[string, boolean]> = [
    ['双唇闭合', g.contacts.lipClosure],
    ['唇齿接触', g.contacts.labiodental],
    ['舌尖抵龈', g.contacts.tongueTipAlveolar],
    ['舌面贴腭', g.contacts.tongueBodyPalate],
    ['软腭抬起', g.contacts.velumRaised],
  ];

  return (
    <div className="rounded-xl border border-cyan-200 bg-gradient-to-b from-cyan-50/70 to-white p-2 space-y-1.5">
      <div className="flex items-center justify-between gap-2">
        <span className="text-[11px] font-semibold text-slate-800">
          🩻 口腔透视{visemeLabel ? ` · ${visemeLabel}` : ''}
        </span>
        <span className="inline-flex gap-1">
          {([['标注', showLabels, setShowLabels], ['气流', showAirflow, setShowAirflow]] as const).map(
            ([label, on, set]) => (
              <button
                key={label}
                type="button"
                onClick={() => set(!on)}
                className={`rounded-md border px-2 py-0.5 text-[10px] font-medium cursor-pointer ${
                  on ? 'border-cyan-500 bg-cyan-600 text-white' : 'border-slate-200 bg-white text-slate-500'
                }`}
              >
                {label}
              </button>
            ),
          )}
        </span>
      </div>

      <svg viewBox={`0 0 ${g.viewW} ${g.viewH}`} className="w-full h-auto" role="img" aria-label="口腔侧面透视剖面图">
        {/* head outline hint + nasal cavity */}
        <path d="M 66 30 Q 200 6 292 44 Q 322 58 318 92" fill="none" stroke="#cbd5e1" strokeWidth="2" />
        <path d="M 84 52 Q 190 34 268 58 L 268 74 Q 180 54 92 70 Z" fill="rgba(125,211,252,0.35)" stroke="#7dd3fc" />
        {/* pharynx wall */}
        <path d={`M ${g.pharynxX} 60 L ${g.pharynxX} 210`} stroke="#94a3b8" strokeWidth="3" strokeLinecap="round" />
        {/* palate + velum */}
        <path d={palatePath} fill="none" stroke="#d97706" strokeWidth="5" strokeLinecap="round" />
        <circle cx={g.velumTip.x} cy={g.velumTip.y} r="5" fill="#f59e0b" />
        {/* jaw bone */}
        <path
          d={`M 92 ${186 + g.jawDrop * 0.35} Q 190 ${214 + g.jawDrop * 0.6} ${g.lowerTeeth.x + 8} ${g.lowerTeeth.y + 30}`}
          fill="none" stroke="#a8a29e" strokeWidth="6" strokeLinecap="round"
        />
        {/* tongue */}
        <path d={tonguePath} fill="rgba(244,114,182,0.5)" stroke="#db2777" strokeWidth="2" strokeLinejoin="round" />
        {g.tongue.map((p, i) => (
          <circle key={i} cx={p.x} cy={p.y} r="2.6" fill="#9d174d" />
        ))}
        {/* teeth */}
        <rect {...g.upperTeeth} rx="3" fill="#fffbeb" stroke="#d6d3d1" strokeWidth="1.5" />
        <rect {...g.lowerTeeth} rx="3" fill="#fffbeb" stroke="#d6d3d1" strokeWidth="1.5" />
        {/* lips */}
        <ellipse cx={g.upperLip.x} cy={g.upperLip.y} rx="13" ry="8" fill="rgba(244,63,94,0.55)" stroke="#e11d48" strokeWidth="1.6" />
        <ellipse cx={g.lowerLip.x} cy={g.lowerLip.y} rx="13" ry="8" fill="rgba(244,63,94,0.55)" stroke="#e11d48" strokeWidth="1.6" />
        {/* airflow */}
        {showAirflow && g.airflow > 0.02 && (
          <g opacity={0.35 + g.airflow * 0.65}>
            <path
              d={`M 78 150 Q 150 ${128 - g.airflow * 8} 232 ${120 + g.jawDrop * 0.2} Q 290 ${118 + g.jawDrop * 0.25} 338 ${116 + g.jawDrop * 0.28}`}
              fill="none" stroke="#0284c7" strokeWidth={2 + g.airflow * 5} strokeLinecap="round" strokeDasharray="7 6"
            />
            <path d={`M 338 ${116 + g.jawDrop * 0.28} l -10 -5 l 0 10 Z`} fill="#0284c7" />
          </g>
        )}
        {showLabels && (
          <g>
            <Label x={180} y={52} tx={180} ty={24} text="鼻腔" />
            <Label x={196} y={68} tx={196} ty={46} text="硬腭" />
            <Label x={g.velumTip.x} y={g.velumTip.y} tx={86} ty={g.velumTip.y - 14} text="软腭" />
            <Label x={g.pharynxX} y={150} tx={34} ty={150} text="咽腔" />
            <Label x={g.tongue[0].x + 8} y={g.tongue[0].y - 4} tx={118} ty={222} text="舌根" />
            <Label x={g.tongue[2].x} y={g.tongue[2].y} tx={g.tongue[2].x - 6} ty={g.tongue[2].y + 30} text="舌面" />
            <Label x={g.tongueTip.x} y={g.tongueTip.y} tx={Math.min(330, g.tongueTip.x + 26)} ty={g.tongueTip.y - 16} text="舌尖" />
            <Label x={g.upperTeeth.x + 6} y={g.upperTeeth.y + 12} tx={306} ty={84} text="上齿" />
            <Label x={g.lowerTeeth.x + 6} y={g.lowerTeeth.y + 10} tx={308} ty={g.lowerTeeth.y + 34} text="下齿" />
            <Label x={g.upperLip.x + 8} y={g.upperLip.y} tx={338} ty={g.upperLip.y - 14} text="上唇" />
            <Label x={g.lowerLip.x + 8} y={g.lowerLip.y} tx={338} ty={g.lowerLip.y + 22} text="下唇" />
            <Label x={196} y={208 + g.jawDrop * 0.55} tx={196} ty={234} text="下颌" />
          </g>
        )}
      </svg>

      <div className="flex flex-wrap gap-1">
        {contactChips.map(([label, on]) => (
          <span
            key={label}
            className={`rounded-full px-2 py-0.5 text-[10px] font-medium ${
              on ? 'bg-rose-100 text-rose-700 border border-rose-200' : 'bg-slate-50 text-slate-400 border border-slate-100'
            }`}
          >
            {label}{on ? ' ●' : ''}
          </span>
        ))}
        <span className="rounded-full bg-cyan-50 border border-cyan-100 px-2 py-0.5 text-[10px] font-mono text-cyan-800">
          开{oralParams.openness.toFixed(2)} 圆{oralParams.roundness.toFixed(2)} 尖{oralParams.tongueLift.toFixed(2)} 面{oralParams.tongueBlade.toFixed(2)}
        </span>
      </div>
    </div>
  );
};
