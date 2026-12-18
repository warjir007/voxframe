import React from 'react';
import { X } from 'lucide-react';
import type { HandStudioViewModel } from '../types';

export const WristHandle: React.FC<Pick<
    HandStudioViewModel,
    'selectedPoint' |
    'setSelectedPoint' |
    'placingStep' |
    'dragRef' |
    'arm' |
    'invScale' |
    'handHitR' |
    'handThemeColor'
  >> = ({
  selectedPoint,
  setSelectedPoint,
  placingStep,
  dragRef,
  arm,
  invScale,
  handHitR,
  handThemeColor,
}) => {
  return (
    <>
                  <g
                    data-vf-hand="wrist"
                    data-vf-x={arm.wrist.x}
                    data-vf-y={arm.wrist.y}
                    transform={`translate(${arm.wrist.x}, ${arm.wrist.y})`}
                    onPointerDown={(e) => {
                      if (placingStep !== 'idle') return;
                      e.preventDefault();
                      e.stopPropagation();
                      setSelectedPoint('wrist');
                      dragRef.current = {
                        kind: 'point',
                        id: 'wrist',
                        pointerId: e.pointerId,
                        lastPt: { ...arm.wrist },
                      };
                    }}
                    className="cursor-grab active:cursor-grabbing"
                  >
                    <circle r={handHitR(24)} fill="transparent" />
                    <title>{`手腕 Wrist · X:${Math.round(arm.wrist.x)} Y:${Math.round(arm.wrist.y)}（拖拽移动）`}</title>
                    {selectedPoint === 'wrist' && (
                      <circle
                        r={13.5 * invScale}
                        fill="none"
                        stroke="#ffffff"
                        strokeWidth={2 * invScale}
                      />
                    )}
                    <circle
                      r={8.5 * invScale}
                      fill="rgba(15, 23, 42, 0.88)"
                      stroke="#ffffff"
                      strokeWidth={2.4 * invScale}
                    />
                    <circle r={3.2 * invScale} fill={handThemeColor} pointerEvents="none" />
                    <text
                      y={-((selectedPoint === 'wrist' ? 30 : 13) * invScale)}
                      textAnchor="middle"
                      fill="#ffffff"
                      fontSize={13 * invScale}
                      fontWeight="700"
                      pointerEvents="none"
                      style={{
                        paintOrder: 'stroke',
                        stroke: '#0f172a',
                        strokeWidth: `${3.5 * invScale}px`,
                      }}
                    >
                      Wrist
                    </text>
                  </g>
    </>
  );
};
