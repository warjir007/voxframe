import React from 'react';
import { X } from 'lucide-react';
import { JOINT_LABELS } from '../constants';
import type { HandStudioViewModel } from '../types';

export const FingerBoneChains: React.FC<Pick<
    HandStudioViewModel,
    'selectedPoint' |
    'setSelectedPoint' |
    'fingerFilter' |
    'showJointLabels' |
    'placingStep' |
    'dragRef' |
    'handKeypoints' |
    'hasPoseOffset' |
    'posedHandKeypoints' |
    'enabledFingerMeta' |
    'invScale' |
    'handHitR'
  >> = ({
  selectedPoint,
  setSelectedPoint,
  fingerFilter,
  showJointLabels,
  placingStep,
  dragRef,
  handKeypoints,
  hasPoseOffset,
  posedHandKeypoints,
  enabledFingerMeta,
  invScale,
  handHitR,
}) => {
  return (
    <>
                  {[...enabledFingerMeta]
                    .sort((a, b) =>
                      a.id === fingerFilter ? 1 : b.id === fingerFilter ? -1 : 0
                    )
                    .map((fMeta) => {
                      const isDimmed = fingerFilter !== 'all' && fingerFilter !== fMeta.id;
                      const isFocused = fingerFilter === fMeta.id;
                      const chainPts = [
                        handKeypoints.wrist,
                        ...fMeta.keys.map((k) => handKeypoints[k]),
                      ];
                      const posedPts = [
                        posedHandKeypoints.wrist,
                        ...fMeta.keys.map((k) => posedHandKeypoints[k]),
                      ];
                      return (
                        <g key={fMeta.id} opacity={isDimmed ? 0.25 : 1}>
                          <polyline
                            points={chainPts.map((p) => `${p.x},${p.y}`).join(' ')}
                            fill="none"
                            stroke={fMeta.color}
                            strokeWidth={(isFocused ? 3.2 : 2.2) * invScale}
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            strokeDasharray={hasPoseOffset ? `${4 * invScale} ${3 * invScale}` : undefined}
                            opacity={hasPoseOffset ? 0.42 : 0.92}
                            pointerEvents="none"
                          />
                          {hasPoseOffset && (
                            <g pointerEvents="none">
                              <polyline
                                points={posedPts.map((p) => `${p.x},${p.y}`).join(' ')}
                                fill="none"
                                stroke={fMeta.color}
                                strokeWidth={(isFocused ? 3.8 : 2.8) * invScale}
                                strokeLinecap="round"
                                strokeLinejoin="round"
                                opacity={0.96}
                              />
                              {fMeta.keys.map((k, idx) => {
                                const ptP = posedHandKeypoints[k];
                                const isTipP = idx === fMeta.keys.length - 1;
                                return (
                                  <circle
                                    key={`posed-${k}`}
                                    cx={ptP.x}
                                    cy={ptP.y}
                                    r={(isTipP ? 4.4 : 3.0) * invScale}
                                    fill={isTipP ? '#ffffff' : fMeta.color}
                                    stroke="#0f172a"
                                    strokeWidth={1.2 * invScale}
                                  />
                                );
                              })}
                            </g>
                          )}
                          {fMeta.keys.map((k, idx) => {
                            const pt = handKeypoints[k];
                            const isSelected = selectedPoint === k;
                            const isTip = idx === fMeta.keys.length - 1;
                            const r = (isTip ? (isFocused ? 6.4 : 5.2) : isFocused ? 4.8 : 3.8) * invScale;
                            return (
                              <g
                                key={k}
                                data-vf-hand={isDimmed ? undefined : k}
                                data-vf-x={pt.x}
                                data-vf-y={pt.y}
                                transform={`translate(${pt.x}, ${pt.y})`}
                                onPointerDown={
                                  isDimmed
                                    ? undefined
                                    : (e) => {
                                        if (placingStep !== 'idle') return;
                                        e.preventDefault();
                                        e.stopPropagation();
                                        setSelectedPoint(k);
                                        dragRef.current = {
                                          kind: 'point',
                                          id: k,
                                          pointerId: e.pointerId,
                                          lastPt: { ...pt },
                                        };
                                      }
                                }
                                className={
                                  isDimmed ? 'pointer-events-none' : 'cursor-grab active:cursor-grabbing'
                                }
                              >
                                {!isDimmed && (
                                  <circle r={handHitR(isFocused ? 22 : 20)} fill="transparent" />
                                )}
                                <title>{`${JOINT_LABELS[k]} · X:${Math.round(pt.x)} Y:${Math.round(pt.y)}（拖拽移动）`}</title>
                                {isSelected && (
                                  <circle
                                    r={r + 4.5 * invScale}
                                    fill="none"
                                    stroke="#ffffff"
                                    strokeWidth={1.8 * invScale}
                                  />
                                )}
                                <circle
                                  r={r}
                                  fill={isTip ? '#ffffff' : fMeta.color}
                                  stroke="#0f172a"
                                  strokeWidth={1.6 * invScale}
                                />
                                {(showJointLabels || isSelected || isFocused) && (
                                  <text
                                    y={-(r + (isSelected ? 24 : 7) * invScale)}
                                    textAnchor="middle"
                                    fill="#ffffff"
                                    fontSize={(isFocused ? 13 : 12) * invScale}
                                    fontWeight="600"
                                    pointerEvents="none"
                                    style={{
                                      paintOrder: 'stroke',
                                      stroke: '#0f172a',
                                      strokeWidth: `${3.5 * invScale}px`,
                                    }}
                                  >
                                    {k.replace(/([A-Z])/g, ' $1').replace(/^./, (c) => c.toUpperCase())}
                                  </text>
                                )}
                              </g>
                            );
                          })}
                        </g>
                      );
                    })}
    </>
  );
};
