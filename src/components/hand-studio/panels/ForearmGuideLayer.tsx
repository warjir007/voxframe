import React from 'react';
import type { HandStudioViewModel } from '../types';

export const ForearmGuideLayer: React.FC<Pick<HandStudioViewModel, 'arm' | 'palmCenter' | 'invScale' | 'handThemeColor'>> = ({ arm, palmCenter, invScale, handThemeColor }) => {
  return (
    <>
                  <line
                    x1={arm.elbow.x}
                    y1={arm.elbow.y}
                    x2={arm.wrist.x}
                    y2={arm.wrist.y}
                    stroke={handThemeColor}
                    strokeWidth={3 * invScale}
                    strokeDasharray={`${8 * invScale} ${6 * invScale}`}
                    opacity={0.45}
                    pointerEvents="none"
                  />
                  <line
                    x1={arm.wrist.x}
                    y1={arm.wrist.y}
                    x2={palmCenter.x}
                    y2={palmCenter.y}
                    stroke={handThemeColor}
                    strokeWidth={2.5 * invScale}
                    opacity={0.75}
                    pointerEvents="none"
                  />
    </>
  );
};
