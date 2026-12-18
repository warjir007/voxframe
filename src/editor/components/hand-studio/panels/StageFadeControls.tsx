import React from 'react';
import { Eye } from 'lucide-react';
import type { HandStudioViewModel } from '../types';

export const StageFadeControls: React.FC<Pick<
    HandStudioViewModel,
    'isFadedSubject' |
    'isFadedAnchors' |
    'currentOpacity' |
    'currentAnchorOpacity' |
    'setMode' |
    'handleOpacityChange' |
    'handleAnchorOpacityChange' |
    'rigidHandMove' |
    'setRigidHandMove' |
    'chainFollow' |
    'setChainFollow' |
    'showCapsulePreview' |
    'setShowCapsulePreview' |
    'showJointLabels' |
    'setShowJointLabels'
  >> = ({
  isFadedSubject,
  isFadedAnchors,
  currentOpacity,
  currentAnchorOpacity,
  setMode,
  handleOpacityChange,
  handleAnchorOpacityChange,
  rigidHandMove,
  setRigidHandMove,
  chainFollow,
  setChainFollow,
  showCapsulePreview,
  setShowCapsulePreview,
  showJointLabels,
  setShowJointLabels,
}) => {
  return (
    <>
              <div className="flex shrink-0 sm:flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setMode(isFadedSubject ? 'off' : 'subject')}
                  aria-pressed={isFadedSubject}
                  title="淡化主角底图颜色以突出显示手部21点锚点与骨骼线条 (快捷键 H 切换)"
                  className={`inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                    isFadedSubject
                      ? 'bg-amber-500 text-slate-950 font-bold'
                      : 'text-amber-300/80 hover:bg-amber-500/20'
                  }`}
                >
                  <Eye className="h-3 w-3" />
                  淡化主角 {isFadedSubject ? '开' : '关'}
                </button>
                <button
                  type="button"
                  onClick={() => setMode(isFadedAnchors ? 'off' : 'anchors')}
                  aria-pressed={isFadedAnchors}
                  title="淡化手部锚点与骨骼线条，主角底图加深以看清真实手指纹理 (快捷键 H 切换)"
                  className={`inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                    isFadedAnchors
                      ? 'bg-cyan-400 text-slate-950 font-bold'
                      : 'text-cyan-300/80 hover:bg-cyan-500/20'
                  }`}
                >
                  <Eye className="h-3 w-3" />
                  淡化锚点 {isFadedAnchors ? '开' : '关'}
                </button>
                {isFadedSubject && (
                  <div className="flex items-center gap-1 rounded bg-slate-800/90 px-1.5 py-0.5 border border-slate-700">
                    <span className="text-[10px] text-amber-200">底图亮度:</span>
                    <input
                      type="range"
                      min={0.1}
                      max={0.9}
                      step={0.05}
                      value={currentOpacity}
                      onChange={(e) => handleOpacityChange(Number(e.target.value))}
                      className="h-1.5 w-24 sm:w-16 cursor-pointer accent-amber-400"
                      title={`主角底图透明度: ${Math.round(currentOpacity * 100)}%`}
                    />
                    <span className="font-mono text-[10px] text-amber-200 tabular-nums">
                      {Math.round(currentOpacity * 100)}%
                    </span>
                  </div>
                )}
                {isFadedAnchors && (
                  <div className="flex items-center gap-1 rounded bg-slate-800/90 px-1.5 py-0.5 border border-slate-700">
                    <span className="text-[10px] text-cyan-200">锚点浓淡:</span>
                    <input
                      type="range"
                      min={0.05}
                      max={0.85}
                      step={0.05}
                      value={currentAnchorOpacity}
                      onChange={(e) => handleAnchorOpacityChange(Number(e.target.value))}
                      className="h-1.5 w-24 sm:w-16 cursor-pointer accent-cyan-400"
                      title={`锚点与线条透明度: ${Math.round(currentAnchorOpacity * 100)}%`}
                    />
                    <span className="font-mono text-[10px] text-cyan-200 tabular-nums">
                      {Math.round(currentAnchorOpacity * 100)}%
                    </span>
                  </div>
                )}
                <div className="mx-0.5 h-3.5 w-px bg-slate-700" />
                <button
                  type="button"
                  onClick={() => setRigidHandMove((v) => !v)}
                  aria-pressed={rigidHandMove}
                  title="Drag Wrist or Palm Center to translate all 21 hand points together"
                  className={`rounded-md px-2 py-1 text-[11px] font-medium transition-colors whitespace-nowrap cursor-pointer ${
                    rigidHandMove
                      ? 'bg-emerald-500/25 text-emerald-200'
                      : 'bg-slate-800 text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {rigidHandMove ? 'Rigid 整手平移' : 'Solo 单点'}
                </button>
                <button
                  type="button"
                  onClick={() => setChainFollow((v) => !v)}
                  aria-pressed={chainFollow}
                  title="Dragging MCP/PIP moves distal finger joints together"
                  className={`rounded-md px-2 py-1 text-[11px] font-medium transition-colors whitespace-nowrap cursor-pointer ${
                    chainFollow
                      ? 'bg-amber-500/25 text-amber-200'
                      : 'bg-slate-800 text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {chainFollow ? 'Chain 指节联动' : 'Joint 独立'}
                </button>
                <button
                  type="button"
                  onClick={() => setShowCapsulePreview((v) => !v)}
                  aria-pressed={showCapsulePreview}
                  title="显示/隐藏手掌抠图胶囊范围预览"
                  className={`rounded-md px-2 py-1 text-[11px] font-medium transition-colors whitespace-nowrap cursor-pointer ${
                    showCapsulePreview
                      ? 'bg-cyan-500/25 text-cyan-200'
                      : 'bg-slate-800 text-slate-400 hover:text-slate-200'
                  }`}
                >
                  Capsule 范围
                </button>
                <button
                  type="button"
                  onClick={() => setShowJointLabels((v) => !v)}
                  aria-pressed={showJointLabels}
                  title="显示/隐藏全部关节点名称标签"
                  className={`rounded-md px-2 py-1 text-[11px] font-medium transition-colors whitespace-nowrap cursor-pointer ${
                    showJointLabels
                      ? 'bg-violet-500/25 text-violet-200'
                      : 'bg-slate-800 text-slate-400 hover:text-slate-200'
                  }`}
                >
                  Labels
                </button>
              </div>
    </>
  );
};
