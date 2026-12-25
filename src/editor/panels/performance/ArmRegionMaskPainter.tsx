// One-colour forearm mask painter + elbow/wrist dots (arm rig v2).
// Coordinates are 0..1000 anchor space; strokes stored versioned in
// armLayers.paintStrokes and applied at cache build. Touch friendly:
// large dot hit areas, pointer capture, paint only in paint mode.
import { useRef, useState } from 'react';
import type { PaintStroke } from '../../../player/lib/bodyrig/forearmRig';

export function ArmRegionMaskPainter({ elbow, wrist, strokes, onDots, onStrokes }: {
  elbow: { x: number; y: number };
  wrist: { x: number; y: number };
  strokes: PaintStroke[];
  onDots: (elbow: { x: number; y: number }, wrist: { x: number; y: number }) => void;
  onStrokes: (strokes: PaintStroke[]) => void;
}) {
  const [mode, setMode] = useState<'dots' | 'add' | 'erase'>('dots');
  const [brush, setBrush] = useState(46);
  const dragRef = useRef<'elbow' | 'wrist' | 'paint' | null>(null);
  const toPt = (e: React.PointerEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    return {
      x: Math.max(0, Math.min(1000, ((e.clientX - r.left) / r.width) * 1000)),
      y: Math.max(0, Math.min(1000, ((e.clientY - r.top) / r.height) * 1000)),
    };
  };
  const onDown = (e: React.PointerEvent<HTMLDivElement>) => {
    const pt = toPt(e);
    e.currentTarget.setPointerCapture(e.pointerId);
    if (mode === 'dots') {
      const dE = Math.hypot(pt.x - elbow.x, pt.y - elbow.y);
      const dW = Math.hypot(pt.x - wrist.x, pt.y - wrist.y);
      dragRef.current = dE <= dW ? 'elbow' : 'wrist';
      if (dragRef.current === 'elbow') onDots(pt, wrist); else onDots(elbow, pt);
    } else {
      dragRef.current = 'paint';
      onStrokes([...strokes, { ...pt, r: brush, mode }]);
    }
  };
  const onMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragRef.current) return;
    const pt = toPt(e);
    if (dragRef.current === 'elbow') onDots(pt, wrist);
    else if (dragRef.current === 'wrist') onDots(elbow, pt);
    else if (mode !== 'dots') onStrokes([...strokes, { ...pt, r: brush, mode }]);
  };
  const btn = 'rounded-md border border-slate-200 bg-white px-2 py-0.5 text-[11px] font-medium text-slate-600 min-h-[36px] cursor-pointer';
  const btnOn = 'rounded-md bg-slate-900 px-2 py-0.5 text-[11px] font-medium text-white min-h-[36px] cursor-pointer';
  return (
    <div className="space-y-1.5">
      <div className="flex flex-wrap items-center gap-1.5">
        <button type="button" className={mode === 'dots' ? btnOn : btn} onClick={() => setMode('dots')}>拖肘/腕点</button>
        <button type="button" className={mode === 'add' ? btnOn : btn} onClick={() => setMode('add')}>涂抹补齐</button>
        <button type="button" className={mode === 'erase' ? btnOn : btn} onClick={() => setMode('erase')}>擦除</button>
        {mode !== 'dots' && (
          <label className="flex items-center gap-1">笔刷
            <input type="range" min={16} max={110} value={brush} onChange={(e) => setBrush(+e.target.value)} />
          </label>
        )}
        {strokes.length > 0 && (
          <button type="button" className={btn} onClick={() => onStrokes([])}>清涂抹（{strokes.length}）</button>
        )}
      </div>
      <div
        className="relative h-44 rounded-md border border-dashed border-slate-300 bg-white overflow-hidden touch-none select-none"
        onPointerDown={onDown} onPointerMove={onMove}
        onPointerUp={() => { dragRef.current = null; }}
        role="application" aria-label="前臂蒙版涂抹与肘腕点拖拽区"
      >
        <svg viewBox="0 0 1000 1000" preserveAspectRatio="none" className="absolute inset-0 h-full w-full">
          <line x1={elbow.x} y1={elbow.y} x2={wrist.x} y2={wrist.y} stroke="#f59e0b" strokeWidth={26} strokeLinecap="round" opacity={0.35} />
          {strokes.map((s, i) => (
            <circle key={i} cx={s.x} cy={s.y} r={s.r}
              fill={s.mode === 'add' ? 'rgba(245,158,11,0.45)' : 'rgba(100,116,139,0.45)'} />
          ))}
          <circle cx={elbow.x} cy={elbow.y} r={34} fill="#fff" stroke="#f59e0b" strokeWidth={10} />
          <circle cx={wrist.x} cy={wrist.y} r={34} fill="#fff" stroke="#0ea5e9" strokeWidth={10} />
          <text x={elbow.x} y={elbow.y - 52} textAnchor="middle" fontSize={34} fill="#92400e">肘</text>
          <text x={wrist.x} y={wrist.y - 52} textAnchor="middle" fontSize={34} fill="#075985">腕</text>
        </svg>
        <span className="absolute left-2 top-1 text-slate-400">
          {mode === 'dots' ? '拖动肘/腕圆点对齐' : mode === 'add' ? '涂抹补齐前臂+手' : '擦掉粘连部分'}
        </span>
      </div>
    </div>
  );
}
