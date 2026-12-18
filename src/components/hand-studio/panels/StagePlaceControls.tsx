import React from 'react';
import { Crosshair, Maximize2, MousePointerClick, ZoomIn, ZoomOut } from 'lucide-react';
import { clampRange } from '../helpers';
import type { HandStudioViewModel } from '../types';

export const StagePlaceControls: React.FC<Pick<
    HandStudioViewModel,
    'bodyRig' |
    'side' |
    'zoom' |
    'setZoom' |
    'setPan' |
    'placingStep' |
    'setPlacingStep' |
    'placingFinger' |
    'setPlacingWristPt' |
    'setActionNotice' |
    'activePlacingFingerId' |
    'currentPlacingFingerMeta' |
    'isPlacingFinger' |
    'enabledFingerMeta' |
    'focusOnHand' |
    'handleStartPlaceFinger'
  >> = ({
  bodyRig,
  side,
  zoom,
  setZoom,
  setPan,
  placingStep,
  setPlacingStep,
  placingFinger,
  setPlacingWristPt,
  setActionNotice,
  activePlacingFingerId,
  currentPlacingFingerMeta,
  isPlacingFinger,
  enabledFingerMeta,
  focusOnHand,
  handleStartPlaceFinger,
}) => {
  return (
    <>
              <div className="flex shrink-0 sm:flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    if (placingStep === 'wrist' || placingStep === 'tip') {
                      setPlacingStep('idle');
                      setPlacingWristPt(null);
                    } else {
                      setPlacingWristPt(null);
                      setPlacingStep('wrist');
                      setZoom((z) => Math.max(z, 2.0));
                      setActionNotice('1/2 请点击图像中真实的手腕折痕中心位置');
                    }
                  }}
                  title="Two-click quick hand alignment: click Wrist then Middle Fingertip"
                  className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-[11px] font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                    placingStep === 'wrist' || placingStep === 'tip'
                      ? 'bg-rose-600 text-white'
                      : 'bg-emerald-600/25 text-emerald-200 hover:bg-emerald-600/40'
                  }`}
                >
                  <MousePointerClick className="h-3 w-3" />
                  {placingStep === 'wrist'
                    ? '1/2 点击手腕...'
                    : placingStep === 'tip'
                      ? '2/2 点击指尖...'
                      : 'Place Hand 两点定手'}
                </button>
                {/* 两点定指: 5根手指全支持 (大拇指、食指、中指、无名指、小指) */}
                <div className="inline-flex items-center rounded-md border border-slate-700 bg-slate-800/90 p-0.5 shadow-xs">
                  <button
                    type="button"
                    onClick={() => handleStartPlaceFinger(placingFinger)}
                    title={`两点快速定指 (当前: ${currentPlacingFingerMeta.zhLabel})：先点指根(MCP)，再点指尖(Tip)`}
                    className={`inline-flex items-center gap-1 rounded px-2 py-1 text-[11px] font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                      isPlacingFinger
                        ? 'bg-amber-500 text-slate-950 font-bold'
                        : 'text-amber-300 hover:bg-white/10'
                    }`}
                  >
                    <MousePointerClick className="h-3 w-3" />
                    {isPlacingFinger
                      ? (placingStep === 'fingerMcp' || placingStep === 'pinkyMcp'
                          ? `1/2 ${currentPlacingFingerMeta.zhLabel}根...`
                          : `2/2 ${currentPlacingFingerMeta.zhLabel}尖...`)
                      : '两点定指'}
                  </button>
                  <div className="mx-0.5 h-3.5 w-px bg-slate-700" />
                  <div className="flex items-center gap-0.5">
                    {enabledFingerMeta.length === 0 ? (
                      <span className="px-1.5 text-[10px] text-slate-400 whitespace-nowrap">0 指模式</span>
                    ) : (
                      enabledFingerMeta.map((fMeta) => {
                        const isActive = isPlacingFinger && activePlacingFingerId === fMeta.id;
                        return (
                          <button
                            key={fMeta.id}
                            type="button"
                            onClick={() => handleStartPlaceFinger(fMeta.id)}
                            title={`两点快速定${fMeta.zhLabel} (${fMeta.label})：先点击指根，再点击指尖`}
                            className={`rounded px-1.5 py-0.5 text-[11px] font-bold transition-all whitespace-nowrap cursor-pointer ${
                              isActive
                                ? 'bg-white text-slate-950 shadow-sm ring-1 ring-white'
                                : 'hover:bg-white/15'
                            }`}
                            style={{
                              color: isActive ? undefined : fMeta.color,
                            }}
                          >
                            {isActive
                              ? (placingStep === 'fingerMcp' || placingStep === 'pinkyMcp'
                                  ? `1/2 ${fMeta.zhLabel}`
                                  : `2/2 ${fMeta.zhLabel}`)
                              : fMeta.zhLabel}
                          </button>
                        );
                      })
                    )}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => focusOnHand(bodyRig, side)}
                  className="inline-flex items-center gap-1 rounded-md bg-blue-600/20 px-2 py-1 text-[11px] font-medium text-blue-300 hover:bg-blue-600/35 whitespace-nowrap cursor-pointer"
                >
                  <Crosshair className="h-3 w-3" />
                  Focus 聚焦
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setZoom(1);
                    setPan({ x: 0, y: 0 });
                  }}
                  className="inline-flex items-center gap-1 rounded-md bg-slate-800 px-2 py-1 text-[11px] font-medium text-slate-300 hover:bg-slate-700 whitespace-nowrap cursor-pointer"
                >
                  <Maximize2 className="h-3 w-3" />
                  1x
                </button>
                <div className="inline-flex items-center rounded-md border border-slate-700 bg-slate-800/80">
                  <button
                    type="button"
                    onClick={() => setZoom((z) => clampRange(Math.round((z - 0.5) * 10) / 10, 1, 6))}
                    aria-label="Zoom out"
                    className="px-1.5 py-1 text-slate-300 hover:text-white cursor-pointer"
                  >
                    <ZoomOut className="h-3 w-3" />
                  </button>
                  <span className="px-1.5 font-mono text-[11px] tabular-nums text-slate-200">
                    {zoom.toFixed(1)}x
                  </span>
                  <button
                    type="button"
                    onClick={() => setZoom((z) => clampRange(Math.round((z + 0.5) * 10) / 10, 1, 6))}
                    aria-label="Zoom in"
                    className="px-1.5 py-1 text-slate-300 hover:text-white cursor-pointer"
                  >
                    <ZoomIn className="h-3 w-3" />
                  </button>
                </div>
              </div>
    </>
  );
};
