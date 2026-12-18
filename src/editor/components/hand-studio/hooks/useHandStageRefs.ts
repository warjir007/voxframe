/** DOM/drag refs shared by the stage, effects and panels. */
import React, { useRef } from 'react';
import type { BodyRigState } from '../../../../core/types';
import type { DragTarget } from '../types';

export function useHandStageRefs() {
  const initialSnapshotRef = useRef<BodyRigState | null>(null);
  const nativeImgRef = useRef<HTMLImageElement | null>(null);
  const previewCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const stageContainerRef = useRef<HTMLDivElement | null>(null);
  const svgRef = useRef<SVGSVGElement | null>(null);
  const dragRef = useRef<DragTarget | null>(null);
  return { initialSnapshotRef, nativeImgRef, previewCanvasRef, stageContainerRef, svgRef, dragRef };
}
