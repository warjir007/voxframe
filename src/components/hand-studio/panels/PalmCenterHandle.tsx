import React from 'react';
import { X } from 'lucide-react';
import type { HandStudioViewModel } from '../types';

export const PalmCenterHandle: React.FC<Pick<
    HandStudioViewModel,
    'selectedPoint' |
    'setSelectedPoint' |
    'placingStep' |
    'dragRef' |
    'palmCenter' |
    'invScale' |
    'handHitR' |
    'handThemeColor'
  >> = ({
  selectedPoint,
  setSelectedPoint,
  placingStep,
  dragRef,
  palmCenter,
  invScale,
  handHitR,
  handThemeColor,
}) => {
  return (
    <>
                  <g
                    data-vf-hand="palmCenter"
                    data-vf-x={palmCenter.x}
                    data-vf-y={palmCenter.y}
                    transform={`translate(${palmCenter.x}, ${palmCenter.y})`}
                    onPointerDown={(e) => {
                      if (placingStep !== 'idle') return;
                      e.preventDefault();
                      e.stopPropagation();
                      setSelectedPoint('palmCenter');
                      dragRef.current = {
                        kind: 'point',
                        id: 'palmCenter',
                        pointerId: e.pointerId,
                        lastPt: { ...palmCenter },
                      };
                    }}
                    className="cursor-grab active:cursor-grabbing"
                  >
                    <circle r={handHitR(22)} fill="transparent" />
                    <title>{`掌心 Palm Center · X:${Math.round(palmCenter.x)} Y:${Math.round(palmCenter.y)}（拖拽移动）`}</title>
                    {selectedPoint === 'palmCenter' && (
                      <circle
                        r={12 * invScale}
                        fill="none"
                        stroke="#ffffff"
                        strokeWidth={2 * invScale}
                      />
                    )}
                    <circle
                      r={7 * invScale}
                      fill="rgba(15, 23, 42, 0.82)"
                      stroke={handThemeColor}
                      strokeWidth={2.5 * invScale}
                    />
                    <circle r={2.5 * invScale} fill={handThemeColor} pointerEvents="none" />
                    <text
                      y={(selectedPoint === 'palmCenter' ? 26 : 17) * invScale}
                      textAnchor="middle"
                      fill={handThemeColor}
                      fontSize={12 * invScale}
                      fontWeight="700"
                      pointerEvents="none"
                      style={{
                        paintOrder: 'stroke',
                        stroke: '#0f172a',
                        strokeWidth: `${3.5 * invScale}px`,
                      }}
                    >
                      Palm
                    </text>
                  </g>
    </>
  );
};
