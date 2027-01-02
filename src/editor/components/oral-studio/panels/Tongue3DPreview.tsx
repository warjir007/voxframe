/**
 * 3D 舌头实时预览：住在共享粘性预览列里（与真人/结构/透视并排切换），
 * 编辑任何舌头滑杆时都看得见。姿态与真人预览共用同一份 oralParams，
 * 配置改动在同一帧重绘——无「应用」按钮。未启用时也预览形状，
 * 方便先编排再启用；启用后说话口型用的就是这条舌头。
 */
import React, { useEffect, useRef, useState } from 'react';
import { DEFAULT_TONGUE_3D, type TonguePose } from '../../../../core/tongue3d';
import { getTongueShapeConfigFast } from '../../../../core/dentalConfig';
import type { OralDebugPoseParams } from '../../../../core/oralPresets';
import type { DentalArchConfig } from '../../../../core/types';
import { createTongueRenderer, TONGUE_GL_H, TONGUE_GL_W, type TongueView } from '../../../../player/lib/renderer/tongue3dGl';
import { createOralRenderer } from '../../../../player/lib/renderer/oral3dGl';
import { DEFAULT_ORAL_3D } from '../../../../core/oral3d';

const VIEWS: Array<{ id: string; label: string; view: TongueView }> = [
  { id: 'front', label: '正面', view: { yaw: 0, pitch: 0.5, zoom: 1 } },
  { id: 'side', label: '侧面', view: { yaw: Math.PI / 2, pitch: 0, zoom: 0.72 } },
  { id: 'top', label: '俯视', view: { yaw: 0, pitch: 1.5, zoom: 0.72 } },
];

export const Tongue3DPreview: React.FC<{
  dentalConfig: DentalArchConfig;
  oralParams: OralDebugPoseParams;
}> = ({ dentalConfig, oralParams }) => {
  const config = getTongueShapeConfigFast(dentalConfig).real3d ?? DEFAULT_TONGUE_3D;
  const oral = dentalConfig.oral3d ?? DEFAULT_ORAL_3D;
  const [view, setView] = useState<TongueView>({ yaw: 0, pitch: 0.5, zoom: 1 });
  const [activeView, setActiveView] = useState('front');
  const [noGl, setNoGl] = useState(false);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const rendererRef = useRef<ReturnType<typeof createTongueRenderer> | undefined>(undefined);
  const oralRendererRef = useRef<ReturnType<typeof createOralRenderer> | undefined>(undefined);
  const drag = useRef<{ x: number; y: number } | null>(null);

  // 同一姿态源：与真人预览/透视/蓝图共用 oralParams，拖姿态滑杆三处同步。
  const pose: TonguePose = {
    lift: oralParams.tongueLift,
    curl: oralParams.tongueCurl,
    blade: oralParams.tongueBlade,
    back: oralParams.tongueBack ?? 0,
    protrude: oralParams.tongueProtrusion,
  };
  const { lift, curl, blade, back, protrude } = pose;

  useEffect(() => {
    if (!canvasRef.current) return;
    if (rendererRef.current?.canvas !== canvasRef.current) {
      rendererRef.current = createTongueRenderer(canvasRef.current);
    }
    if (oral.full) {
      if (oralRendererRef.current?.canvas !== canvasRef.current) {
        oralRendererRef.current = createOralRenderer(canvasRef.current);
      }
      if (!oralRendererRef.current) { setNoGl(true); return; }
      setNoGl(false);
      // Teeth read naturally head-on; the tongue-only view looks further down.
      oralRendererRef.current.draw(oral, config, { lift, curl, blade, back, protrude }, oralParams.openness,
        activeView === 'front' ? { ...view, pitch: 0.12 } : view);
      return;
    }
    if (!rendererRef.current) { setNoGl(true); return; }
    setNoGl(false);
    rendererRef.current.draw(config, { lift, curl, blade, back, protrude }, view);
  }, [config, oral, oralParams.openness, lift, curl, blade, back, protrude, view, activeView]);

  return (
    <div className="space-y-1.5">
      <div className="relative overflow-hidden rounded-lg bg-slate-900">
        <canvas
          ref={canvasRef}
          width={TONGUE_GL_W}
          height={TONGUE_GL_H}
          aria-label="3D 舌头实时预览（可拖动旋转）"
          className="block h-auto max-h-[240px] w-full cursor-grab touch-none object-contain active:cursor-grabbing"
          onPointerDown={(e) => { drag.current = { x: e.clientX, y: e.clientY }; e.currentTarget.setPointerCapture(e.pointerId); }}
          onPointerUp={() => { drag.current = null; }}
          onPointerCancel={() => { drag.current = null; }}
          onPointerMove={(e) => {
            const d = drag.current;
            if (!d) return;
            const dx = e.clientX - d.x, dy = e.clientY - d.y;
            drag.current = { x: e.clientX, y: e.clientY };
            setActiveView('');
            setView((v) => ({ ...v, yaw: v.yaw + dx * 0.012, pitch: Math.max(-1.5, Math.min(1.5, v.pitch + dy * 0.012)) }));
          }}
        />
        <span className={`absolute left-2 top-2 rounded-full px-2 py-0.5 text-[10.5px] font-medium ${oral.full || config.enabled ? 'bg-emerald-500/90 text-white' : 'bg-slate-700/85 text-slate-200'}`}>
          {oral.full ? '整个口腔 3D · 说话生效' : config.enabled ? '3D 舌头已启用 · 说话生效' : '未启用 · 仅预览形状'}
        </span>
        <span className="absolute bottom-2 right-2 rounded bg-slate-800/70 px-1.5 py-0.5 text-[10px] text-slate-300">拖动旋转</span>
        {noGl && (
          <p className="absolute inset-0 flex items-center justify-center px-4 text-center text-xs text-slate-300">
            此设备不支持 WebGL，将继续使用 2D 舌头。
          </p>
        )}
      </div>
      <div className="flex items-center gap-1.5" role="group" aria-label="3D 舌头视角">
        {VIEWS.map((v) => (
          <button
            key={v.id}
            type="button"
            aria-pressed={activeView === v.id}
            onClick={() => { setActiveView(v.id); setView((cur) => ({ ...v.view, wireframe: cur.wireframe })); }}
            className={`min-h-[36px] flex-1 rounded-lg border px-2 text-[12px] font-medium cursor-pointer ${activeView === v.id ? 'border-pink-600 bg-pink-600 text-white' : 'border-slate-200 bg-white text-slate-700'}`}
          >
            {v.label}
          </button>
        ))}
        <button
          type="button"
          aria-pressed={Boolean(view.wireframe)}
          onClick={() => setView((v) => ({ ...v, wireframe: !v.wireframe }))}
          className={`min-h-[36px] flex-1 rounded-lg border px-2 text-[12px] font-medium cursor-pointer ${view.wireframe ? 'border-teal-600 bg-teal-600 text-white' : 'border-slate-200 bg-white text-slate-700'}`}
        >
          网格
        </button>
      </div>
    </div>
  );
};
