import React from 'react';
import { CANVAS_SIZE } from '../constants';
import type { MotionStudioViewModel } from '../types';

export const PreviewCanvasPanel: React.FC<Pick<
    MotionStudioViewModel,
    'sourceCanvas' |
    'dragWristSide' |
    'canvasRef' |
    'isPointerDraggingCanvasRef' |
    'safeKfIdx' |
    'handleCanvasPointer'
  >> = ({
  sourceCanvas,
  dragWristSide,
  canvasRef,
  isPointerDraggingCanvasRef,
  safeKfIdx,
  handleCanvasPointer,
}) => {
  return (
    <>
              <div className="relative mx-auto aspect-square w-full max-w-[230px] sm:max-w-[320px] lg:max-w-[420px] overflow-hidden rounded-lg border border-slate-200 bg-slate-900 shadow-xs">
                <canvas
                  ref={canvasRef}
                  width={CANVAS_SIZE}
                  height={CANVAS_SIZE}
                  onPointerDown={(e) => {
                    if (dragWristSide === 'none') return;
                    isPointerDraggingCanvasRef.current = true;
                    e.currentTarget.setPointerCapture(e.pointerId);
                    handleCanvasPointer(e);
                  }}
                  onPointerMove={(e) => {
                    if (!isPointerDraggingCanvasRef.current) return;
                    handleCanvasPointer(e);
                  }}
                  onPointerUp={(e) => {
                    if (isPointerDraggingCanvasRef.current) {
                      isPointerDraggingCanvasRef.current = false;
                      e.currentTarget.releasePointerCapture(e.pointerId);
                    }
                  }}
                  className={`h-full w-full block touch-none ${
                    dragWristSide !== 'none' ? 'cursor-crosshair' : 'cursor-default'
                  }`}
                />
                {!sourceCanvas && (
                  <div className="absolute inset-0 flex items-center justify-center bg-slate-900/80 p-4 text-center text-xs text-slate-300">
                    请先在主界面上传或生成角色图片。
                  </div>
                )}
                {dragWristSide !== 'none' && (
                  <div className="pointer-events-none absolute top-2 left-2 right-2 rounded bg-slate-950/85 px-2.5 py-1.5 text-center text-[11px] font-medium text-amber-300">
                    点按或拖动画面，摆放第 {safeKfIdx + 1} 个姿势点的
                    {dragWristSide === 'left' ? '「左手」' : '「右手」'}位置
                  </div>
                )}
              </div>
    </>
  );
};
