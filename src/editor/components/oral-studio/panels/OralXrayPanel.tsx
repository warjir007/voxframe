/**
 * 口腔透视（写实版）: sagittal cutaway rendered as shaded human tissue —
 * skin/fat/muscle cut layers, nasal turbinates, mucosal palate with rugae,
 * enamel teeth with roots and gums, papillae-textured tongue with gloss,
 * pharynx and jaw bone — live-synced to the oral debug pose.
 * 「一键伸舌」 animates the whole tongue out past the lips (root, body,
 * blade, tip and underside all visible) and back.
 * Note: procedural realistic rendering, not a photo of the user.
 */
import React, { useEffect, useMemo, useState } from 'react';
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
  <g pointerEvents="none">
    <line x1={x} y1={y} x2={tx} y2={ty} stroke="rgba(255,255,255,0.55)" strokeWidth="0.7" strokeDasharray="2 2" />
    <circle cx={x} cy={y} r="1.6" fill="#fff" />
    <text x={tx} y={ty} fontSize="10" fill="#fff" textAnchor={anchor as never} fontWeight="700"
      style={{ textShadow: '0 1px 3px rgba(0,0,0,0.9)' }}>{text}</text>
  </g>
);

export const OralXrayPanel: React.FC<{
  oralParams: OralDebugPoseParams;
  visemeLabel?: string;
}> = ({ oralParams, visemeLabel }) => {
  const [showLabels, setShowLabels] = useState(true);
  const [showAirflow, setShowAirflow] = useState(true);
  const [protrude, setProtrude] = useState(0);
  const [tongueOut, setTongueOut] = useState(false);
  // Eased protrusion animation (~0.9s out, same back), holds fully out.
  useEffect(() => {
    const target = tongueOut ? 1 : 0;
    if (Math.abs(target - protrude) <= 0.004) return;
    const id = requestAnimationFrame(() => {
      setProtrude((p) => {
        const next = p + (target - p) * 0.085;
        return Math.abs(target - next) < 0.004 ? target : next;
      });
    });
    return () => cancelAnimationFrame(id);
  }, [protrude, tongueOut]);

  const g = useMemo(() => buildOralXrayGeometry(oralParams, protrude), [oralParams, protrude]);
  const tonguePath = `${smooth(g.tongue)} Q ${g.tongueTip.x + 7} ${g.tongueTip.y + 4} ${g.tongueUnderside[0].x} ${g.tongueUnderside[0].y} ${g.tongueUnderside.slice(1).map((p) => `L ${p.x} ${p.y}`).join(' ')} Q ${g.tongue[0].x - 14} ${g.tongue[0].y + 6} ${g.tongue[0].x} ${g.tongue[0].y} Z`;
  const palatePath = smooth([...g.palate, g.velumTip]);
  const jawY = 196 + g.jawDrop * 0.55;
  const contactChips: Array<[string, boolean]> = [
    ['双唇闭合', g.contacts.lipClosure],
    ['唇齿接触', g.contacts.labiodental],
    ['舌尖抵龈', g.contacts.tongueTipAlveolar],
    ['舌面贴腭', g.contacts.tongueBodyPalate],
    ['软腭抬起', g.contacts.velumRaised],
    ['舌头伸出', protrude > 0.85],
  ];

  return (
    <div className="rounded-xl border border-rose-200 bg-gradient-to-b from-rose-50/70 to-white p-2 space-y-1.5">
      <div className="flex flex-wrap items-center justify-between gap-1.5">
        <span className="text-[11px] font-semibold text-slate-800">
          🩻 口腔透视 · 真人组织{visemeLabel ? ` · ${visemeLabel}` : ''}
        </span>
        <span className="inline-flex flex-wrap gap-1">
          <button type="button" onClick={() => setTongueOut((v) => !v)}
            className="rounded-md border border-rose-600 bg-rose-600 px-2.5 py-1 text-[11px] font-bold text-white cursor-pointer active:scale-95">
            {tongueOut ? '👅 收回舌头' : '👅 一键伸舌看全貌'}
          </button>
          {([['标注', showLabels, setShowLabels], ['气流', showAirflow, setShowAirflow]] as const).map(
            ([label, on, set]) => (
              <button key={label} type="button" onClick={() => set(!on)}
                className={`rounded-md border px-2 py-1 text-[10px] font-medium cursor-pointer ${
                  on ? 'border-rose-500 bg-rose-500 text-white' : 'border-slate-200 bg-white text-slate-500'}`}>
                {label}
              </button>
            ),
          )}
        </span>
      </div>

      <svg viewBox={`0 0 ${g.viewW} ${g.viewH}`} className="w-full h-auto rounded-lg" role="img" aria-label="真人口腔侧面透视剖面">
        <defs>
          <radialGradient id="ox-bg" cx="62%" cy="42%" r="85%">
            <stop offset="0%" stopColor="#5b2333" /><stop offset="55%" stopColor="#3d1622" /><stop offset="100%" stopColor="#200a12" />
          </radialGradient>
          <linearGradient id="ox-flesh" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#c96f5e" /><stop offset="45%" stopColor="#a84a44" /><stop offset="100%" stopColor="#7c2d33" />
          </linearGradient>
          <linearGradient id="ox-skin" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#f2c4a7" /><stop offset="60%" stopColor="#e0a184" /><stop offset="100%" stopColor="#c47a63" />
          </linearGradient>
          <linearGradient id="ox-tongue" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#d96a7e" /><stop offset="35%" stopColor="#c2435c" /><stop offset="75%" stopColor="#9c2b44" /><stop offset="100%" stopColor="#7e1f38" />
          </linearGradient>
          <linearGradient id="ox-lip" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#e88a96" /><stop offset="50%" stopColor="#c94f66" /><stop offset="100%" stopColor="#9c2b44" />
          </linearGradient>
          <linearGradient id="ox-mucosa" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#e79aa6" /><stop offset="100%" stopColor="#b85a6e" />
          </linearGradient>
          <linearGradient id="ox-enamel" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stopColor="#fdf6e3" /><stop offset="55%" stopColor="#f3e5c0" /><stop offset="100%" stopColor="#d9c08d" />
          </linearGradient>
          <radialGradient id="ox-cavity" cx="70%" cy="45%" r="80%">
            <stop offset="0%" stopColor="#4a1420" /><stop offset="100%" stopColor="#1d060d" />
          </radialGradient>
          <pattern id="ox-papillae" width="7" height="6" patternUnits="userSpaceOnUse">
            <circle cx="2" cy="2" r="1.15" fill="rgba(255,205,215,0.5)" />
            <circle cx="5.5" cy="4.5" r="0.85" fill="rgba(120,20,40,0.45)" />
          </pattern>
          <pattern id="ox-muscle" width="9" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(-18)">
            <rect width="9" height="5" fill="#8e343c" />
            <rect y="1" width="9" height="1.4" fill="rgba(255,170,160,0.35)" />
          </pattern>
          <filter id="ox-grain"><feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="2" result="n" />
            <feColorMatrix in="n" type="matrix" values="0 0 0 0 1  0 0 0 0 0.85  0 0 0 0 0.8  0 0 0 0.16 0" /></filter>
          <filter id="ox-soft" x="-40%" y="-40%" width="180%" height="180%"><feGaussianBlur stdDeviation="3" /></filter>
          <clipPath id="ox-tongue-clip"><path d={tonguePath} /></clipPath>
          <clipPath id="ox-head-clip"><path d={`M 44 240 L 44 84 Q 46 22 140 10 Q 252 0 304 40 Q 330 60 326 94 L ${g.upperLip.x + 10} ${g.upperLip.y} L ${g.lowerLip.x + 8} ${g.lowerLip.y + 12} Q 306 ${jawY + 26} 262 ${jawY + 34} L 120 240 Z`} /></clipPath>
        </defs>

        <rect width={g.viewW} height={g.viewH} fill="url(#ox-bg)" />
        {/* flesh mass + cut layers */}
        <g clipPath="url(#ox-head-clip)">
          <rect width={g.viewW} height={g.viewH} fill="url(#ox-flesh)" />
          <path d="M 44 240 L 44 84 Q 46 22 140 10 Q 252 0 304 40" fill="none" stroke="url(#ox-muscle)" strokeWidth="17" />
          <path d="M 52 240 L 52 86 Q 54 30 142 18 Q 248 8 298 46" fill="none" stroke="#e8c98f" strokeWidth="5" opacity="0.8" />
          <path d="M 60 240 L 60 88 Q 62 38 146 26 Q 244 16 292 52" fill="none" stroke="#f2e3c2" strokeWidth="4" opacity="0.85" />
          <rect width={g.viewW} height={g.viewH} filter="url(#ox-grain)" opacity="0.5" />
          {/* nasal cavity + turbinates */}
          <path d="M 82 58 Q 190 36 272 56 L 272 76 Q 184 56 90 74 Z" fill="url(#ox-cavity)" />
          {[0, 1, 2].map((i) => (
            <path key={i} d={`M ${118 + i * 8} ${62 + i * 5} Q 190 ${48 + i * 6} 256 ${60 + i * 4}`}
              fill="none" stroke="#d98a97" strokeWidth="4.5" strokeLinecap="round" opacity={0.9 - i * 0.18} />
          ))}
          {/* oral cavity interior */}
          <path d={`M ${g.pharynxX} 78 L ${g.velumTip.x} ${g.velumTip.y} ${g.palate.slice().reverse().map((p) => `L ${p.x} ${p.y + 7}`).join(' ')} L ${g.upperLip.x} ${g.upperLip.y + 6} L ${g.lowerLip.x} ${g.lowerLip.y - 4} L ${g.lowerTeeth.x} ${g.lowerTeeth.y + 16} Q 170 ${jawY - 6} 104 ${jawY - 16} L ${g.pharynxX} 196 Z`}
            fill="url(#ox-cavity)" />
          {/* pharynx tube + epiglottis */}
          <path d={`M ${g.pharynxX - 8} 66 Q ${g.pharynxX + 16} 130 ${g.pharynxX + 6} 226 L ${g.pharynxX - 22} 226 L ${g.pharynxX - 22} 66 Z`} fill="#571c2b" />
          <path d={`M ${g.tongue[0].x - 16} ${g.tongue[0].y - 6} Q ${g.tongue[0].x - 30} ${g.tongue[0].y - 34} ${g.tongue[0].x - 12} ${g.tongue[0].y - 44} Q ${g.tongue[0].x - 2} ${g.tongue[0].y - 24} ${g.tongue[0].x - 4} ${g.tongue[0].y - 4} Z`}
            fill="url(#ox-mucosa)" opacity="0.95" />
          {/* jaw bone */}
          <path d={`M 92 ${jawY - 14} Q 190 ${jawY + 16} ${g.lowerTeeth.x + 10} ${g.lowerTeeth.y + 28}`}
            fill="none" stroke="#e9dcbc" strokeWidth="11" strokeLinecap="round" />
          <path d={`M 92 ${jawY - 14} Q 190 ${jawY + 16} ${g.lowerTeeth.x + 10} ${g.lowerTeeth.y + 28}`}
            fill="none" stroke="rgba(150,115,70,0.5)" strokeWidth="3" strokeLinecap="round" />
        </g>

        {/* palate mucosa + rugae + velum */}
        <path d={palatePath} fill="none" stroke="url(#ox-mucosa)" strokeWidth="11" strokeLinecap="round" />
        <path d={palatePath} fill="none" stroke="rgba(255,220,225,0.55)" strokeWidth="3" strokeLinecap="round" />
        {[228, 212, 196].map((x, i) => (
          <path key={x} d={`M ${x} ${74 + i * 2} q 5 5 0 10`} fill="none" stroke="rgba(140,50,70,0.6)" strokeWidth="2" />
        ))}
        <ellipse cx={g.velumTip.x} cy={g.velumTip.y} rx="9" ry="12" fill="url(#ox-mucosa)" transform={`rotate(18 ${g.velumTip.x} ${g.velumTip.y})`} />

        {/* teeth: root + enamel crown + gum */}
        <g>
          <path d={`M ${g.upperTeeth.x + 2} ${g.upperTeeth.y - 16} L ${g.upperTeeth.x + 5} ${g.upperTeeth.y + 4} L ${g.upperTeeth.x + 9} ${g.upperTeeth.y - 16} Z`} fill="#e8d9b0" />
          <path d={`M ${g.upperTeeth.x} ${g.upperTeeth.y} h ${g.upperTeeth.w} v ${g.upperTeeth.h - 5} q 0 5 -5 5 h -3 q -5 0 -5 -5 Z`} fill="url(#ox-enamel)" stroke="#c9ae76" />
          <path d={`M ${g.upperTeeth.x - 3} ${g.upperTeeth.y + 2} q 9 -7 19 0 q -3 6 -9 6 q -7 0 -10 -6 Z`} fill="url(#ox-mucosa)" />
          <path d={`M ${g.lowerTeeth.x + 2} ${g.lowerTeeth.y + g.lowerTeeth.h + 14} L ${g.lowerTeeth.x + 5} ${g.lowerTeeth.y + g.lowerTeeth.h - 4} L ${g.lowerTeeth.x + 9} ${g.lowerTeeth.y + g.lowerTeeth.h + 14} Z`} fill="#e8d9b0" />
          <path d={`M ${g.lowerTeeth.x} ${g.lowerTeeth.y + 5} q 0 -5 5 -5 h 2 q 5 0 5 5 v ${g.lowerTeeth.h - 5} h -12 Z`} fill="url(#ox-enamel)" stroke="#c9ae76" />
          <path d={`M ${g.lowerTeeth.x - 3} ${g.lowerTeeth.y + g.lowerTeeth.h - 2} q 9 7 18 0 q -3 -6 -9 -6 q -6 0 -9 6 Z`} fill="url(#ox-mucosa)" />
        </g>

        {/* tongue: tissue gradient, papillae, sulcus, gloss, underside veins */}
        <path d={tonguePath} fill="url(#ox-tongue)" stroke="#6e1830" strokeWidth="1.6" strokeLinejoin="round" />
        <g clipPath="url(#ox-tongue-clip)">
          <rect x="70" y="60" width="290" height="180" fill="url(#ox-papillae)" />
          <path d={smooth(g.tongue.map((p) => ({ x: p.x, y: p.y + 5 })))} fill="none" stroke="rgba(110,20,45,0.55)" strokeWidth="2.4" />
          <ellipse cx={(g.tongue[2].x + g.tongueTip.x) / 2} cy={g.tongue[2].y + 8} rx="52" ry="9"
            fill="rgba(255,235,240,0.4)" filter="url(#ox-soft)" transform={`rotate(-4 ${(g.tongue[2].x + g.tongueTip.x) / 2} ${g.tongue[2].y + 8})`} />
          {protrude > 0.25 && (
            <g opacity={protrude} stroke="rgba(90,40,120,0.65)" fill="none" strokeWidth="1.8">
              <path d={`M ${g.tongueUnderside[3].x} ${g.tongueUnderside[3].y - 4} Q ${g.tongueUnderside[1].x - 26} ${g.tongueUnderside[1].y - 2} ${g.tongueTip.x - 16} ${g.tongueTip.y + 6}`} />
              <path d={`M ${g.tongueUnderside[2].x} ${g.tongueUnderside[2].y - 3} Q ${g.tongueUnderside[1].x - 10} ${g.tongueUnderside[1].y + 3} ${g.tongueTip.x - 24} ${g.tongueTip.y + 9}`} />
            </g>
          )}
        </g>

        {/* lips + surrounding skin */}
        <path d={`M ${g.upperLip.x - 26} ${g.upperLip.y - 16} Q ${g.upperLip.x + 8} ${g.upperLip.y - 20} ${g.upperLip.x + 13} ${g.upperLip.y - 2} Q ${g.upperLip.x + 2} ${g.upperLip.y + 9} ${g.upperLip.x - 18} ${g.upperLip.y + 6} Q ${g.upperLip.x - 30} ${g.upperLip.y - 4} ${g.upperLip.x - 26} ${g.upperLip.y - 16} Z`}
          fill="url(#ox-lip)" stroke="#7e1f38" strokeWidth="1" />
        <path d={`M ${g.lowerLip.x - 24} ${g.lowerLip.y - 5} Q ${g.lowerLip.x + 4} ${g.lowerLip.y - 10} ${g.lowerLip.x + 13} ${g.lowerLip.y + 3} Q ${g.lowerLip.x + 4} ${g.lowerLip.y + 17} ${g.lowerLip.x - 16} ${g.lowerLip.y + 13} Q ${g.lowerLip.x - 28} ${g.lowerLip.y + 5} ${g.lowerLip.x - 24} ${g.lowerLip.y - 5} Z`}
          fill="url(#ox-lip)" stroke="#7e1f38" strokeWidth="1" />
        <ellipse cx={g.upperLip.x + 2} cy={g.upperLip.y - 7} rx="11" ry="3.4" fill="rgba(255,240,242,0.55)" filter="url(#ox-soft)" />
        <ellipse cx={g.lowerLip.x + 1} cy={g.lowerLip.y + 8} rx="11" ry="3.6" fill="rgba(255,240,242,0.45)" filter="url(#ox-soft)" />
        <path d={`M ${g.lowerLip.x - 20} ${g.lowerLip.y + 16} Q ${g.lowerLip.x + 6} ${g.lowerLip.y + 30} ${g.lowerLip.x - 8} ${jawY + 30} L 236 ${jawY + 36} Q 262 ${g.lowerLip.y + 34} ${g.lowerLip.x - 20} ${g.lowerLip.y + 16} Z`}
          fill="url(#ox-skin)" opacity="0.92" />

        {showAirflow && g.airflow > 0.02 && protrude < 0.4 && (
          <g opacity={0.3 + g.airflow * 0.6}>
            <path d={`M 78 150 Q 160 ${126 - g.airflow * 8} 238 ${120 + g.jawDrop * 0.2} Q 296 ${118 + g.jawDrop * 0.25} 340 ${116 + g.jawDrop * 0.28}`}
              fill="none" stroke="#7dd3fc" strokeWidth={2 + g.airflow * 4} strokeLinecap="round" strokeDasharray="7 6" />
          </g>
        )}
        {showLabels && (
          <g>
            <Label x={186} y={54} tx={186} ty={30} text="鼻腔" />
            <Label x={196} y={68} tx={196} ty={48} text="硬腭" />
            <Label x={g.velumTip.x} y={g.velumTip.y} tx={84} ty={g.velumTip.y - 16} text="软腭" />
            <Label x={g.pharynxX} y={150} tx={30} ty={150} text="咽腔" />
            <Label x={g.tongue[0].x + 8} y={g.tongue[0].y - 4} tx={116} ty={230} text="舌根" />
            <Label x={g.tongue[2].x} y={g.tongue[2].y} tx={g.tongue[2].x - 8} ty={Math.min(232, g.tongue[2].y + 38)} text="舌面" />
            <Label x={g.tongueTip.x} y={g.tongueTip.y} tx={Math.min(338, g.tongueTip.x + 18)} ty={Math.max(14, g.tongueTip.y - 18)} text="舌尖" />
            {protrude > 0.4 && <Label x={g.tongueUnderside[1].x} y={g.tongueUnderside[1].y} tx={g.tongueUnderside[1].x} ty={Math.min(234, g.tongueUnderside[1].y + 24)} text="舌下" />}
            <Label x={g.upperTeeth.x + 6} y={g.upperTeeth.y + 12} tx={308} ty={82} text="上齿" />
            <Label x={g.lowerTeeth.x + 6} y={g.lowerTeeth.y + 10} tx={310} ty={g.lowerTeeth.y + 36} text="下齿" />
            <Label x={g.upperLip.x + 8} y={g.upperLip.y} tx={340} ty={g.upperLip.y - 16} text="上唇" />
            <Label x={g.lowerLip.x + 8} y={g.lowerLip.y} tx={340} ty={g.lowerLip.y + 26} text="下唇" />
            <Label x={196} y={jawY + 8} tx={196} ty={236} text="下颌" />
          </g>
        )}
      </svg>

      <div className="flex flex-wrap gap-1">
        {contactChips.map(([label, on]) => (
          <span key={label} className={`rounded-full px-2 py-0.5 text-[10px] font-medium ${
            on ? 'bg-rose-100 text-rose-700 border border-rose-200' : 'bg-slate-50 text-slate-400 border border-slate-100'}`}>
            {label}{on ? ' ●' : ''}
          </span>
        ))}
        <span className="rounded-full bg-rose-50 border border-rose-100 px-2 py-0.5 text-[10px] font-mono text-rose-800">
          伸舌{Math.round(protrude * 100)}% 开{oralParams.openness.toFixed(2)} 圆{oralParams.roundness.toFixed(2)}
        </span>
      </div>
      <p className="text-[10px] text-slate-400">程序化写实组织渲染（非真人照片），随调试姿态实时同步；点「一键伸舌看全貌」舌根到舌尖整条伸出。</p>
    </div>
  );
};
