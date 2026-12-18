import React from 'react';
import { clampCoord } from '../helpers';
import type { HandStudioViewModel } from '../types';

export const PalmRadiusRing: React.FC<Pick<
    HandStudioViewModel,
    'placingStep' |
    'dragRef' |
    'palmCenter' |
    'handRadius' |
    'invScale' |
    'handHitR' |
    'handThemeColor'
  >> = ({
  placingStep,
  dragRef,
  palmCenter,
  handRadius,
  invScale,
  handHitR,
  handThemeColor,
}) => {
  return (
    <>
                  <circle
                    cx={palmCenter.x}
                    cy={palmCenter.y}
                    r={handRadius}
                    fill="none"
                    stroke={handThemeColor}
                    strokeWidth={1.5 * invScale}
                    opacity={0.55}
                    pointerEvents="none"
                  />
                  <g
                    transform={`translate(${clampCoord(palmCenter.x + handRadius)}, ${palmCenter.y})`}
                    onPointerDown={(e) => {
                      if (placingStep !== 'idle') return;
                      e.preventDefault();
                      e.stopPropagation();
                      dragRef.current = { kind: 'radius', pointerId: e.pointerId };
                    }}
                    className="cursor-ew-resize"
                  >
                    <circle r={handHitR(20)} fill="transparent" />
                    <title>拖拽调整手掌包裹半径</title>
                    <rect
                      x={-4.5 * invScale}
                      y={-4.5 * invScale}
                      width={9 * invScale}
                      height={9 * invScale}
                      rx={2 * invScale}
                      fill="#0f172a"
                      stroke={handThemeColor}
                      strokeWidth={1.8 * invScale}
                    />
                  </g>
    </>
  );
};
