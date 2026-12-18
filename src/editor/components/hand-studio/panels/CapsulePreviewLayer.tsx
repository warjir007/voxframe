import React from 'react';
import { clampRange } from '../helpers';
import type { HandStudioViewModel } from '../types';

export const CapsulePreviewLayer: React.FC<Pick<
    HandStudioViewModel,
    'showCapsulePreview' |
    'arm' |
    'handKeypoints' |
    'handRadius' |
    'forearmWidth' |
    'enabledFingerMeta' |
    'handAxisAngleDeg' |
    'capsuleCenter' |
    'capsuleHalfLen' |
    'invScale' |
    'handThemeColor'
  >> = ({
  showCapsulePreview,
  arm,
  handKeypoints,
  handRadius,
  forearmWidth,
  enabledFingerMeta,
  handAxisAngleDeg,
  capsuleCenter,
  capsuleHalfLen,
  invScale,
  handThemeColor,
}) => {
  return (
    <>
                  {showCapsulePreview && (
                    <g pointerEvents="none">
                      <ellipse
                        cx={capsuleCenter.x}
                        cy={capsuleCenter.y}
                        rx={capsuleHalfLen}
                        ry={handRadius * 1.06}
                        transform={`rotate(${handAxisAngleDeg.toFixed(2)} ${capsuleCenter.x} ${capsuleCenter.y})`}
                        fill="rgba(56, 189, 248, 0.06)"
                        stroke={handThemeColor}
                        strokeWidth={1.6 * invScale}
                        strokeDasharray={`${5 * invScale} ${4 * invScale}`}
                        opacity={0.78}
                      />
                      {enabledFingerMeta.map((fMeta) => {
                        const chainPts = [
                          handKeypoints.wrist,
                          ...fMeta.keys.map((k) => handKeypoints[k]),
                        ];
                        return (
                          <polyline
                            key={`cap-${fMeta.id}`}
                            points={chainPts.map((p) => `${p.x},${p.y}`).join(' ')}
                            fill="none"
                            stroke={fMeta.color}
                            strokeWidth={clampRange(handRadius * 0.56, 12, 34)}
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            opacity={0.14}
                          />
                        );
                      })}
                      <circle
                        cx={arm.wrist.x}
                        cy={arm.wrist.y}
                        r={forearmWidth}
                        fill="none"
                        stroke="#94a3b8"
                        strokeWidth={1.3 * invScale}
                        strokeDasharray={`${4 * invScale} ${4 * invScale}`}
                        opacity={0.7}
                      />
                    </g>
                  )}
    </>
  );
};
