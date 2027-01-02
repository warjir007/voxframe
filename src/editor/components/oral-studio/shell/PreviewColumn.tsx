/**
 * 共享粘性预览列：真人预览 / 结构选牙 / 口腔透视 三模式分段切换，
 * 手机可收起（只留当前口型标签），桌面恒展开。单一预览实例，零重复 RAF。
 */
import React from 'react';
import { ChevronUp, Eye } from 'lucide-react';
import type { OralStudioViewModel } from '../types';
import type { OralPreviewMode } from '../catalog';
import { RealMouthPreview } from '../panels/RealMouthPreview';
import { SchematicPreview } from '../panels/SchematicPreview';
import { OralXrayPanel } from '../panels/OralXrayPanel';
import { Tongue3DPreview } from '../panels/Tongue3DPreview';
import type { VisemeEdgeAnchors } from '../../../../core/types';

export interface PreviewColumnProps extends Pick<OralStudioViewModel,
  'dentalConfig' | 'oralParams' | 'oralDebugActive' | 'sourceCanvasRef' | 'landmarks' |
  'activeArch' | 'setActiveArch' | 'setSelectedIndex' | 'safeIndex' | 'oralPal' | 'enamelHex'> {
  previewMode: OralPreviewMode;
  onChangePreviewMode: (mode: OralPreviewMode) => void;
  canRealPreview: boolean;
  collapsed: boolean;
  onToggleCollapsed: () => void;
  activePreviewLabel: string;
  schematic: OralStudioViewModel['schematic'] | null;
  edgeAnchors?: VisemeEdgeAnchors;
  onChangeEdgeAnchors?: (next: VisemeEdgeAnchors | undefined) => void;
  onOpenFullscreen?: () => void;
}

const MODES: Array<{ id: OralPreviewMode; label: string }> = [
  { id: 'real', label: '真人' },
  { id: 'schematic', label: '结构' },
  { id: 'xray', label: '🩻透视' },
  { id: 'tongue3d', label: '3D舌头' },
];

export const PreviewColumn: React.FC<PreviewColumnProps> = (p) => (
  <div className="sticky top-[136px] z-20 rounded-xl border border-slate-200/90 bg-white/95 backdrop-blur-xs p-2 shadow-sm lg:shadow-none lg:bg-transparent lg:border-0 lg:p-0 space-y-2">
    <div className="flex items-center justify-between gap-2">
      <div className="inline-flex min-w-0 flex-1 rounded-lg border border-slate-200 bg-slate-100/90 p-0.5 text-[12px]" role="tablist" aria-label="预览模式">
        {MODES.map((m) => (
          <button key={m.id} type="button" role="tab" aria-selected={p.previewMode === m.id}
            disabled={m.id === 'real' && !p.canRealPreview}
            onClick={() => p.onChangePreviewMode(m.id)}
            className={`min-h-[36px] flex-1 rounded-md px-1.5 py-1 font-medium transition-colors cursor-pointer disabled:opacity-40 whitespace-nowrap ${p.previewMode === m.id ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'}`}>
            {m.label}
          </button>
        ))}
      </div>
      <div className="flex items-center gap-1.5 min-w-0">
        {p.collapsed && (
          <span className="lg:hidden truncate rounded bg-indigo-50 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-indigo-700">{p.activePreviewLabel}</span>
        )}
        <button type="button" onClick={p.onToggleCollapsed}
          className="lg:hidden inline-flex items-center gap-0.5 rounded-lg border border-slate-200 bg-white px-2 py-1 text-[10.5px] font-medium text-slate-600 cursor-pointer whitespace-nowrap">
          {p.collapsed ? <><Eye className="h-3 w-3" />展开</> : <><ChevronUp className="h-3 w-3" />收起</>}
        </button>
      </div>
    </div>
    <div className={p.collapsed ? 'hidden lg:block' : 'block'}>
      {p.previewMode === 'tongue3d' ? (
        <Tongue3DPreview dentalConfig={p.dentalConfig} oralParams={p.oralParams} />
      ) : p.previewMode === 'xray' ? (
        <OralXrayPanel oralParams={p.oralParams} visemeLabel={p.activePreviewLabel} />
      ) : p.previewMode === 'real' && p.sourceCanvasRef && p.landmarks ? (
        <RealMouthPreview compact sourceCanvasRef={p.sourceCanvasRef} landmarks={p.landmarks}
          oralParams={p.oralParams} oralDebugActive={p.oralDebugActive} visemeLabel={p.activePreviewLabel}
          edgeAnchors={p.edgeAnchors} onChangeEdgeAnchors={p.onChangeEdgeAnchors} onOpenFullscreen={p.onOpenFullscreen} />
      ) : (
        p.schematic && (
          <SchematicPreview dentalConfig={p.dentalConfig} oralParams={p.oralParams} activeArch={p.activeArch}
            setActiveArch={p.setActiveArch} setSelectedIndex={p.setSelectedIndex} safeIndex={p.safeIndex}
            oralPal={p.oralPal} schematic={p.schematic} enamelHex={p.enamelHex} />
        )
      )}
    </div>
  </div>
);
