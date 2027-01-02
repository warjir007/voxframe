import { useEffect, useRef, useState } from 'react';
import { clampTongue3D, DEFAULT_TONGUE_3D, TONGUE_3D_RANGES, type Tongue3DConfig, type TonguePose } from '../../../../core/tongue3d';
import { getTongueShapeConfigFast } from '../../../../core/dentalConfig';
import { createTongueRenderer, TONGUE_GL_H, TONGUE_GL_W } from '../../../../player/lib/renderer/tongue3dGl';
import type { OralStudioViewModel } from '../types';

const REST: TonguePose = { lift: 0, curl: 0, blade: 0, back: 0, protrude: 0 };
const POSES: [keyof TonguePose, string, number][] = [
  ['lift', '抬舌尖 (d t n l)', 0], ['curl', '卷舌 (zh ch sh r)', -1], ['blade', '舌面 (j q x)', 0],
  ['back', '舌根 (g k)', 0], ['protrude', '伸舌 (th)', 0],
];

function Slider(p: { label: string; value: number; min: number; max: number; onChange: (n: number) => void }) {
  return (
    <label className="flex items-center gap-2 text-[11px] text-slate-700">
      <span className="w-28 shrink-0">{p.label}</span>
      <input type="range" className="min-w-0 flex-1" min={p.min} max={p.max} step={0.01} value={p.value}
        onChange={(e) => p.onChange(Number(e.target.value))} />
      <span className="w-9 text-right tabular-nums">{p.value.toFixed(2)}</span>
    </label>
  );
}

/** Real 3D tongue: enable, shape it, and debug poses in a rotatable preview. */
export function Tongue3DPanel({ dentalConfig, onChangeDentalConfig }: Pick<OralStudioViewModel, 'dentalConfig' | 'onChangeDentalConfig'>) {
  const tc = getTongueShapeConfigFast(dentalConfig);
  const config = tc.real3d ?? DEFAULT_TONGUE_3D;
  const [pose, setPose] = useState(REST);
  const [view, setView] = useState({ yaw: 0, pitch: 0.5, wireframe: false, zoom: 1 });
  const [note, setNote] = useState('');
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const rendererRef = useRef<ReturnType<typeof createTongueRenderer> | undefined>(undefined);
  const drag = useRef<{ x: number; y: number } | null>(null);

  const save = (next: Tongue3DConfig) =>
    onChangeDentalConfig({ ...dentalConfig!, tongueConfig: { ...tc, real3d: next } });

  useEffect(() => {
    if (!config.enabled || !canvasRef.current) return;
    if (rendererRef.current?.canvas !== canvasRef.current) rendererRef.current = createTongueRenderer(canvasRef.current);
    if (!rendererRef.current) { setNote('此设备不支持 WebGL，将继续使用 2D 舌头。'); return; }
    rendererRef.current.draw(config, pose, view);
  }, [config, pose, view]);

  const button = 'min-h-8 rounded border border-slate-300 bg-white px-2 text-[11px] font-medium';
  return (
    <div className="space-y-2 rounded-lg border border-pink-200 bg-pink-50/40 p-3">
      <label className="flex items-center gap-2 text-xs font-semibold text-pink-900">
        <input type="checkbox" checked={config.enabled} onChange={(e) => save({ ...config, enabled: e.target.checked })} />
        使用真 3D 舌头
      </label>
      {config.enabled && (
        <>
          <canvas ref={canvasRef} width={TONGUE_GL_W} height={TONGUE_GL_H} aria-label="3D 舌头预览"
            className="w-full max-w-sm cursor-grab touch-none rounded-md bg-slate-900"
            onPointerDown={(e) => { drag.current = { x: e.clientX, y: e.clientY }; e.currentTarget.setPointerCapture(e.pointerId); }}
            onPointerUp={() => { drag.current = null; }}
            onPointerCancel={() => { drag.current = null; }}
            onPointerMove={(e) => {
              const d = drag.current;
              if (!d) return;
              const dx = e.clientX - d.x, dy = e.clientY - d.y;
              drag.current = { x: e.clientX, y: e.clientY };
              setView((v) => ({ ...v, yaw: v.yaw + dx * 0.012, pitch: Math.max(-1.5, Math.min(1.5, v.pitch + dy * 0.012)) }));
            }} />
          <div className="flex flex-wrap gap-1.5">
            <button type="button" className={button} onClick={() => setView({ ...view, yaw: 0, pitch: 0.5, zoom: 1 })}>正面</button>
            <button type="button" className={button} onClick={() => setView({ ...view, yaw: Math.PI / 2, pitch: 0, zoom: 0.72 })}>侧面</button>
            <button type="button" className={button} onClick={() => setView({ ...view, yaw: 0, pitch: 1.5, zoom: 0.72 })}>俯视</button>
            <button type="button" className={button} aria-pressed={view.wireframe}
              onClick={() => setView({ ...view, wireframe: !view.wireframe })}>{view.wireframe ? '隐藏网格' : '显示网格'}</button>
          </div>
          <div className="space-y-1">
            {Object.entries(TONGUE_3D_RANGES).map(([key, [min, max, label]]) => (
              <Slider key={key} label={label} min={min} max={max} value={config[key as keyof typeof TONGUE_3D_RANGES]}
                onChange={(n) => save({ ...config, [key]: n })} />
            ))}
            <label className="flex items-center gap-2 text-[11px] text-slate-700">
              <span className="w-28">颜色</span>
              <input type="color" value={config.color} onChange={(e) => save({ ...config, color: e.target.value })} />
            </label>
          </div>
          <div className="space-y-1 border-t border-pink-200 pt-2">
            <p className="text-[11px] font-semibold text-slate-700">姿态调试（只影响预览）</p>
            {POSES.map(([key, label, min]) => (
              <Slider key={key} label={label} min={min} max={1} value={pose[key]} onChange={(n) => setPose({ ...pose, [key]: n })} />
            ))}
          </div>
          <div className="flex flex-wrap gap-1.5">
            <button type="button" className={button} onClick={() => { save({ ...DEFAULT_TONGUE_3D, enabled: true }); setPose(REST); }}>重置</button>
            <button type="button" className={button}
              onClick={() => navigator.clipboard.writeText(JSON.stringify(config, null, 2))
                .then(() => setNote('参数已复制'), () => setNote('复制失败'))}>复制参数 JSON</button>
            <button type="button" className={button}
              onClick={() => {
                const text = window.prompt('粘贴舌头参数 JSON');
                if (!text) return;
                try { save({ ...clampTongue3D(JSON.parse(text)), enabled: true }); setNote('参数已导入'); }
                catch { setNote('JSON 格式不对'); }
              }}>导入参数</button>
          </div>
        </>
      )}
      <p role="status" className="text-[11px] text-slate-600">{note}</p>
    </div>
  );
}
