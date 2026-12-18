import type { OverlayContext } from './types';

/** Live drag HUDs: eye radius, iris scale, rotation angle readouts. Presentational: all state/handlers arrive via the typed ctx slice. */
export interface HudOverlayProps {
  ctx: Pick<
  OverlayContext,
  | 'eyeResizeHud'
  | 'irisResizeHud'
  | 'rotationHud'
  | 'invScale'
>;
}

export function HudOverlay({ ctx }: HudOverlayProps) {
  const {
    eyeResizeHud,
    irisResizeHud,
    rotationHud,
    invScale,
  } = ctx;
  return (
    <>
      {/* Live eye radius % readout HUD during orange perimeter handle drag */}
      {eyeResizeHud && (
        <g pointerEvents="none">
          <circle
            cx={eyeResizeHud.cx}
            cy={eyeResizeHud.cy}
            r={eyeResizeHud.r}
            fill="none"
            stroke="#fb923c"
            strokeWidth={2 * invScale}
            strokeDasharray={`${4 * invScale} ${4 * invScale}`}
          />
          <text
            x={eyeResizeHud.cx}
            y={eyeResizeHud.cy - eyeResizeHud.r - 14 * invScale}
            textAnchor="middle"
            fill="#ffedd5"
            fontSize={16 * invScale}
            fontWeight="700"
            style={{
              paintOrder: 'stroke',
              stroke: '#0f172a',
              strokeWidth: `${5 * invScale}px`,
            }}
          >
            Eye Radius {eyeResizeHud.pct.toFixed(1)}%
          </text>
        </g>
      )}

      {/* Live iris scale % readout HUD during cyan inner handle drag */}
      {irisResizeHud && (
        <g pointerEvents="none">
          <circle
            cx={irisResizeHud.cx}
            cy={irisResizeHud.cy}
            r={irisResizeHud.irisR}
            fill="none"
            stroke="#22d3ee"
            strokeWidth={2.2 * invScale}
            strokeDasharray={`${4 * invScale} ${3 * invScale}`}
          />
          <text
            x={irisResizeHud.cx}
            y={irisResizeHud.cy - irisResizeHud.irisR - 14 * invScale}
            textAnchor="middle"
            fill="#cffafe"
            fontSize={16 * invScale}
            fontWeight="700"
            style={{
              paintOrder: 'stroke',
              stroke: '#0f172a',
              strokeWidth: `${5 * invScale}px`,
            }}
          >
            Iris Size {irisResizeHud.pct}%
          </text>
        </g>
      )}

      {/* Live rotation pivot & angle readout HUD during interactive drag */}
      {rotationHud && (
        <g pointerEvents="none">
          <line
            x1={rotationHud.pivot.x}
            y1={rotationHud.pivot.y}
            x2={rotationHud.handlePt.x}
            y2={rotationHud.handlePt.y}
            stroke={rotationHud.color}
            strokeWidth={1.8 * invScale}
            strokeDasharray={`${4 * invScale} ${4 * invScale}`}
            opacity={0.9}
          />
          <circle
            cx={rotationHud.pivot.x}
            cy={rotationHud.pivot.y}
            r={6 * invScale}
            fill="rgba(15, 23, 42, 0.85)"
            stroke={rotationHud.color}
            strokeWidth={2 * invScale}
          />
          <text
            x={rotationHud.pivot.x}
            y={rotationHud.pivot.y - 16 * invScale}
            textAnchor="middle"
            fill="#ffffff"
            fontSize={16 * invScale}
            fontWeight="700"
            style={{
              paintOrder: 'stroke',
              stroke: '#0f172a',
              strokeWidth: `${5 * invScale}px`,
            }}
          >
            {rotationHud.deg > 0 ? `+${rotationHud.deg}°` : `${rotationHud.deg}°`}
          </text>
        </g>
      )}
    </>
  );
}
