/** Keyboard nudge/Esc, client-to-canvas mapping and pointer drag effects. */
import React, { useEffect } from 'react';
import type { Point2D } from '../../../../core/types';
import { CANVAS_SIZE } from '../constants';
import { clampCoord, clampRange } from '../helpers';
import type { HandStudioViewModel } from '../types';

export function useHandStageInteractions(input: Pick<
    HandStudioViewModel,
    'isOpen' |
    'onClose' |
    'handleCycleFade' |
    'selectedPoint' |
    'nudgeStep' |
    'setPan' |
    'squareSizePx' |
    'placingStep' |
    'setPlacingStep' |
    'setPlacingWristPt' |
    'svgRef' |
    'dragRef' |
    'latestRef' |
    'updateArm' |
    'getPointValue' |
    'moveHandPoint'
  >) {
  const {
    isOpen,
    onClose,
    handleCycleFade,
    selectedPoint,
    nudgeStep,
    setPan,
    squareSizePx,
    placingStep,
    setPlacingStep,
    setPlacingWristPt,
    svgRef,
    dragRef,
    latestRef,
    updateArm,
    getPointValue,
    moveHandPoint,
  } = input;
  // Keyboard arrow nudge & Esc handling
  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT')
      ) {
        return;
      }
      if (e.key === 'Escape') {
        e.preventDefault();
        if (placingStep !== 'idle') {
          setPlacingStep('idle');
          setPlacingWristPt(null);
        } else {
          onClose();
        }
        return;
      }
      if (e.key === 'h' || e.key === 'H') {
        const target = e.target as HTMLElement | null;
        if (
          target &&
          (target.tagName === 'INPUT' ||
            target.tagName === 'TEXTAREA' ||
            target.isContentEditable)
        ) {
          return;
        }
        e.preventDefault();
        handleCycleFade();
        return;
      }
      const step = e.shiftKey ? 5 : nudgeStep;
      let dx = 0;
      let dy = 0;
      if (e.key === 'ArrowLeft') dx = -step;
      else if (e.key === 'ArrowRight') dx = step;
      else if (e.key === 'ArrowUp') dy = -step;
      else if (e.key === 'ArrowDown') dy = step;
      else return;

      e.preventDefault();
      const curPt = getPointValue(selectedPoint);
      moveHandPoint(selectedPoint, { x: curPt.x + dx, y: curPt.y + dy });
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    isOpen,
    nudgeStep,
    selectedPoint,
    getPointValue,
    moveHandPoint,
    onClose,
    placingStep,
    handleCycleFade,
  ]);

  const clientToCanvasPt = (clientX: number, clientY: number): Point2D | null => {
    const svg = svgRef.current;
    if (!svg) return null;
    const rect = svg.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    const rawX = ((clientX - rect.left) / rect.width) * CANVAS_SIZE;
    const rawY = ((clientY - rect.top) / rect.height) * CANVAS_SIZE;
    if (!Number.isFinite(rawX) || !Number.isFinite(rawY)) return null;
    return { x: clampCoord(rawX), y: clampCoord(rawY) };
  };

  useEffect(() => {
    const onMove = (e: PointerEvent) => {
      const drag = dragRef.current;
      if (!drag || e.pointerId !== drag.pointerId) return;

      if (drag.kind === 'pan') {
        const denom = Math.max(220, squareSizePx);
        const dxPct = ((e.clientX - drag.startClientX) / denom) * 100;
        const dyPct = ((e.clientY - drag.startClientY) / denom) * 100;
        setPan({
          x: clampRange(drag.startPanX + dxPct, -480, 480),
          y: clampRange(drag.startPanY + dyPct, -480, 480),
        });
        return;
      }

      const pt = clientToCanvasPt(e.clientX, e.clientY);
      if (!pt) return;

      if (drag.kind === 'radius') {
        const curPalm = latestRef.current.palmCenter;
        const nextR = clampRange(
          Math.round(Math.hypot(pt.x - curPalm.x, pt.y - curPalm.y)),
          14,
          135
        );
        updateArm((prevArm) => ({
          ...prevArm,
          handRadius: nextR,
        }));
        return;
      }

      if (drag.kind === 'point') {
        if (pt.x === drag.lastPt.x && pt.y === drag.lastPt.y) return;
        drag.lastPt = pt;
        moveHandPoint(drag.id, pt);
      }
    };

    const onUp = (e: PointerEvent) => {
      const drag = dragRef.current;
      if (!drag || e.pointerId !== drag.pointerId) return;
      dragRef.current = null;
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
    };
  }, [moveHandPoint, updateArm]);

  return { clientToCanvasPt };
}
