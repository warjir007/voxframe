import { type ReactNode } from 'react';
import { formatLipAnchorKeyString } from '../../../../core/anchorStorage';
import { type Point2D } from '../../../../core/types';
import type { OverlayContext } from './types';

/** Primary face anchors plus extra lip/eye/brow/hair anchors; selected anchor rendered last, on top. Presentational: all state/handlers arrive via the typed ctx slice. */
export interface AnchorsOverlayProps {
  ctx: Pick<
  OverlayContext,
  | 'landmarks'
  | 'zoom'
  | 'detailedLipAnchors'
  | 'activeOrganTab'
  | 'selectedAnchorKey'
  | 'onSelectAnchorKey'
  | 'secondaryAnchorKey'
  | 'pickingSecondaryMode'
  | 'compatibleSecondaryKeys'
  | 'onFocusPoint'
  | 'fadeEyes'
  | 'fadeMouth'
  | 'draggingKey'
  | 'hoveredKey'
  | 'setHoveredKey'
  | 'full'
  | 'invScale'
  | 'hitRadius'
  | 'handlePointerDown'
  | 'handleExtraLipPointerDown'
  | 'handleContourExtraPointerDown'
  | 'showFineEyeNodes'
  | 'showFineBrowNodes'
  | 'visibleAnchors'
  | 'coincidentSummary'
  | 'clampedPartOpacity'
  | 'isPartFaded'
  | 'isMouthTabActive'
  | 'isLeftEyeTabActive'
  | 'isRightEyeTabActive'
  | 'isBrowsTabActive'
  | 'isFaceTabActive'
  | 'isHairTabActive'
>;
}

export function AnchorsOverlay({ ctx }: AnchorsOverlayProps) {
  const {
    landmarks,
    zoom,
    detailedLipAnchors,
    activeOrganTab,
    selectedAnchorKey,
    onSelectAnchorKey,
    secondaryAnchorKey,
    pickingSecondaryMode,
    compatibleSecondaryKeys,
    onFocusPoint,
    fadeEyes,
    fadeMouth,
    draggingKey,
    hoveredKey,
    setHoveredKey,
    full,
    invScale,
    hitRadius,
    handlePointerDown,
    handleExtraLipPointerDown,
    handleContourExtraPointerDown,
    showFineEyeNodes,
    showFineBrowNodes,
    visibleAnchors,
    coincidentSummary,
    clampedPartOpacity,
    isPartFaded,
    isMouthTabActive,
    isLeftEyeTabActive,
    isRightEyeTabActive,
    isBrowsTabActive,
    isFaceTabActive,
    isHairTabActive,
  } = ctx;
  return (
    <>
      {/* Primary face anchors + Extra lip/eye/brow/hair anchors (selected anchor rendered LAST on top) */}
      {(() => {
        const primaryNodes: Array<{ key: string; isSelected: boolean; node: ReactNode }> = [];
        visibleAnchors.forEach(({ key, label, color, sub, organ }) => {
          if (coincidentSummary.hiddenCoincidentLowerKeys.has(key)) {
            return;
          }
          const pt = (full as Record<string, unknown>)[key] as Point2D;
          if (!pt) return;
          const isEyeCenter = key === 'leftEye' || key === 'rightEye';
          const isActive = draggingKey === key;
          const isHovered = hoveredKey === key;
          const isSelected = selectedAnchorKey === key;
          const isSecondary = secondaryAnchorKey === key;
          const isCandidateB = Boolean(pickingSecondaryMode && compatibleSecondaryKeys?.has(key));
          const isOrganMatch =
            !activeOrganTab || activeOrganTab === 'all' || organ === activeOrganTab;
          // Region isolation: anchors of other regions are not rendered
          // at all (hence not hit-testable / not nearest-capture targets).
          if (!isOrganMatch) return;
          if (organ === 'eyes' && key.startsWith('left') && !isLeftEyeTabActive) return;
          if (organ === 'eyes' && key.startsWith('right') && !isRightEyeTabActive) return;
          const isSideMatch =
            key.startsWith('leftEye')
              ? isLeftEyeTabActive
              : key.startsWith('rightEye')
                ? isRightEyeTabActive
                : isOrganMatch;

          const isEyeAnchor =
            organ === 'eyes' ||
            key === 'leftEye' ||
            key === 'rightEye' ||
            key.startsWith('leftHiddenLid') ||
            key.startsWith('rightHiddenLid');
          const isAnyEyeSelected = Boolean(
            selectedAnchorKey &&
              (selectedAnchorKey === 'leftEye' ||
                selectedAnchorKey === 'rightEye' ||
                selectedAnchorKey.startsWith('leftEye') ||
                selectedAnchorKey.startsWith('rightEye') ||
                selectedAnchorKey.startsWith('leftUpperLid') ||
                selectedAnchorKey.startsWith('leftLowerLid') ||
                selectedAnchorKey.startsWith('leftHiddenLid') ||
                selectedAnchorKey.startsWith('rightUpperLid') ||
                selectedAnchorKey.startsWith('rightLowerLid') ||
                selectedAnchorKey.startsWith('rightHiddenLid') ||
                selectedAnchorKey.startsWith('leftIris') ||
                selectedAnchorKey.startsWith('rightIris'))
          );

          const inactiveAnchorOp = Math.min(0.16, clampedPartOpacity * 0.45);
          const isFadedOrgan =
            (fadeEyes && (organ === 'eyes' || organ === 'eyebrows')) ||
            (fadeMouth && (organ === 'mouth' || organ === 'chin'));
          const nodeOpacity = isFadedOrgan
            ? 0.05
            : isHovered || isActive || isSelected || isSecondary || isCandidateB
              ? 1
              : isEyeAnchor
                ? isAnyEyeSelected
                  ? Math.min(0.12, clampedPartOpacity * 0.25)
                  : Math.min(0.38, clampedPartOpacity)
                : isSideMatch
                  ? clampedPartOpacity
                  : inactiveAnchorOp;
          const hollowNode = isPartFaded || isActive;
          const baseOuter = isEyeAnchor
            ? isEyeCenter
              ? 4.0
              : 3.4
            : sub
              ? 9.5
              : 14.5;
          const outerR = (isEyeAnchor
            ? isActive || isSelected || isSecondary
              ? baseOuter + 1.4
              : isHovered
                ? baseOuter + 0.8
                : baseOuter
            : isActive || isSelected || isSecondary
              ? baseOuter + 4.5
              : isHovered
                ? baseOuter + 2
                : baseOuter) * invScale;
          const innerR = (isEyeAnchor
            ? isSelected
              ? 1.7
              : 1.2
            : hollowNode
              ? 1.8
              : sub
                ? 2.8
                : 4) * invScale;
          const strokeW = (isEyeAnchor
            ? isSelected
              ? 1.5
              : 1.1
            : hollowNode
              ? 2.1
              : sub
                ? 2.4
                : 3.4) * invScale;
          const fontSize = (sub ? 14 : 19) * invScale;
          const labelOffset = (
            key === 'throat'
              ? 25
              : sub && (key.startsWith('lower') || key.endsWith('Outer'))
                ? 22
                : isEyeCenter
                  ? -13
                  : -17
          ) * invScale;
          const showLabel = isEyeAnchor
            ? isHovered || isActive || isSecondary || isSelected
            : isHovered ||
              isActive ||
              isSecondary ||
              (!isPartFaded && (isSelected || (isSideMatch && (!sub || zoom >= 1.35))));

          primaryNodes.push({
            key,
            isSelected,
            node: (
              <g
                key={key}
                data-vf-anchor=""
                data-vf-kind="key"
                data-vf-key={key}
                data-vf-x={pt.x}
                data-vf-y={pt.y}
                data-vf-disabled={isFadedOrgan ? '1' : undefined}
                transform={`translate(${pt.x}, ${pt.y})`}
                opacity={nodeOpacity}
                pointerEvents={isFadedOrgan ? 'none' : undefined}
                onPointerDown={(e) => handlePointerDown(key, e)}
                onDoubleClick={(e) => {
                  e.stopPropagation();
                  onSelectAnchorKey?.(key);
                  onFocusPoint?.(pt, 3);
                }}
                onPointerEnter={() => setHoveredKey(key)}
                onPointerLeave={() => setHoveredKey((curr) => (curr === key ? null : curr))}
                className="cursor-grab active:cursor-grabbing"
              >
                <circle r={hitRadius(isEyeAnchor ? 17 : sub ? 24 : 30)} fill="transparent" pointerEvents="all" />
                <title>{`${label} · X:${Math.round(pt.x)} Y:${Math.round(pt.y)}（拖拽移动，双击聚焦，方向键微调）`}</title>
                {isHovered && !isSelected && !isSecondary && (
                  <circle
                    r={outerR + (isEyeAnchor ? 3.5 : 5) * invScale}
                    fill="none"
                    stroke="rgba(255,255,255,0.75)"
                    strokeWidth={1.6 * invScale}
                    pointerEvents="none"
                  />
                )}
                {isCandidateB && !isSelected && !isSecondary && !isEyeAnchor && (
                  <circle
                    r={outerR + 5.5 * invScale}
                    fill="none"
                    stroke="#34d399"
                    strokeWidth={2.2 * invScale}
                    strokeDasharray={`${3.5 * invScale} ${2.5 * invScale}`}
                    pointerEvents="none"
                  />
                )}
                {isSecondary && !isEyeAnchor && (
                  <circle
                    r={outerR + 7 * invScale}
                    fill="none"
                    stroke="#fbbf24"
                    strokeWidth={2.6 * invScale}
                    strokeDasharray={`${4 * invScale} ${3 * invScale}`}
                    pointerEvents="none"
                  />
                )}
                {isSelected && (
                  <circle
                    r={outerR + (isEyeAnchor ? 4 : 7) * invScale}
                    fill="none"
                    stroke="#38bdf8"
                    strokeWidth={(isEyeAnchor ? 1.8 : 2.6) * invScale}
                    strokeDasharray={`${5 * invScale} ${4 * invScale}`}
                    pointerEvents="none"
                  />
                )}
                <circle
                  r={outerR}
                  fill={
                    hollowNode
                      ? 'rgba(15, 23, 42, 0.10)'
                      : isSelected
                        ? '#38bdf8'
                        : isSecondary
                          ? '#d97706'
                          : isEyeCenter
                            ? 'rgba(168, 85, 247, 0.85)'
                            : 'rgba(15, 23, 42, 0.74)'
                  }
                  stroke={
                    isSelected
                      ? '#ffffff'
                      : isSecondary
                        ? '#fbbf24'
                        : isCandidateB
                          ? '#34d399'
                          : isEyeCenter
                            ? hollowNode
                              ? '#c084fc'
                              : '#ffffff'
                            : color
                  }
                  strokeWidth={isSelected || isSecondary ? (isEyeAnchor ? strokeW : strokeW + 1.2 * invScale) : strokeW}
                  pointerEvents="none"
                />
                <circle
                  r={innerR}
                  fill={isSelected ? '#ffffff' : isSecondary ? '#fde68a' : isEyeCenter ? '#e9d5ff' : color}
                  pointerEvents="none"
                />
                {showLabel && (
                  <text
                    y={isActive ? -(outerR + 20 * invScale) : labelOffset}
                    textAnchor="middle"
                    fill={isSelected ? '#38bdf8' : isSecondary ? '#fde68a' : '#ffffff'}
                    fontSize={isEyeAnchor ? 11.5 * invScale : fontSize}
                    fontWeight={isSelected || isSecondary ? '700' : '600'}
                    pointerEvents="none"
                    style={{
                      paintOrder: 'stroke',
                      stroke: '#0f172a',
                      strokeWidth: `${4 * invScale}px`,
                    }}
                  >
                    {isSecondary ? `${label} [B]` : isSelected && secondaryAnchorKey ? `${label} [A]` : label}
                  </text>
                )}
                {(isSelected || isActive) && (!isPartFaded || isHovered || isActive) && (
                  <g pointerEvents="none">
                    <rect
                      x={-34 * invScale}
                      y={
                        isActive
                          ? -(outerR + 38 * invScale)
                          : labelOffset - (labelOffset < 0 ? 17 : -7) * invScale
                      }
                      width={68 * invScale}
                      height={14 * invScale}
                      rx={3 * invScale}
                      fill="rgba(14, 165, 233, 0.95)"
                    />
                    <text
                      y={
                        isActive
                          ? -(outerR + 27.5 * invScale)
                          : labelOffset - (labelOffset < 0 ? 6.5 : -17.5) * invScale
                      }
                      textAnchor="middle"
                      fill="#ffffff"
                      fontSize={9.5 * invScale}
                      fontWeight="700"
                    >
                      X:{Math.round(pt.x)} Y:{Math.round(pt.y)}
                    </text>
                  </g>
                )}
              </g>
            ),
          });
        });

        const lipExtraNodes: Array<{ key: string; isSelected: boolean; node: ReactNode }> = [];
        if (detailedLipAnchors) {
          (['upper', 'lower'] as const).forEach((side) => {
            const pts = side === 'upper' ? full.upperLipExtra : full.lowerLipExtra;
            pts.forEach((pt, index) => {
              const keyStr = formatLipAnchorKeyString({ kind: 'extra', side, index });
              if (coincidentSummary.hiddenCoincidentLowerKeys.has(keyStr)) return;
              const isActive = draggingKey === keyStr;
              const isHovered = hoveredKey === keyStr;
              const isSelected = selectedAnchorKey === keyStr;
              const isSecondary = secondaryAnchorKey === keyStr;
              const isCandidateB = Boolean(pickingSecondaryMode && compatibleSecondaryKeys?.has(keyStr));
              const inactiveAnchorOp = Math.min(0.16, clampedPartOpacity * 0.45);
              const nodeOpacity = fadeMouth
                ? 0.05
                : isHovered || isActive || isSelected || isSecondary || isCandidateB
                  ? Math.max(0.85, clampedPartOpacity)
                  : isMouthTabActive
                    ? clampedPartOpacity
                    : inactiveAnchorOp;
              const hollowNode = isPartFaded || isActive;
              const baseOuter = 8.5;
              const outerR = (isActive || isSelected || isSecondary ? baseOuter + 4 : isHovered ? baseOuter + 2 : baseOuter) * invScale;
              const innerR = (hollowNode ? 1.8 : 2.6) * invScale;
              const strokeW = (hollowNode ? 2.0 : 2.3) * invScale;
              const baseColor = side === 'upper' ? '#2dd4bf' : '#f472b6';
              const labelOffset = (side === 'lower' ? 20 : -15) * invScale;
              const showLabel =
                isHovered ||
                isActive ||
                isSecondary ||
                (!isPartFaded && (isSelected || (isMouthTabActive && zoom >= 1.35)));
              const rawLabel = side === 'upper' ? `U+${index + 1}` : `L+${index + 1}`;
              const displayLabel = isSecondary ? `${rawLabel} [B]` : isSelected && secondaryAnchorKey ? `${rawLabel} [A]` : rawLabel;

              lipExtraNodes.push({
                key: keyStr,
                isSelected,
                node: (
                  <g
                    key={keyStr}
                    data-vf-anchor=""
                    data-vf-kind="lipExtra"
                    data-vf-key={keyStr}
                    data-vf-side={side}
                    data-vf-index={index}
                    data-vf-x={pt.x}
                    data-vf-y={pt.y}
                    data-vf-disabled={fadeMouth ? '1' : undefined}
                    transform={`translate(${pt.x}, ${pt.y})`}
                    opacity={nodeOpacity}
                    pointerEvents={fadeMouth ? 'none' : undefined}
                    onPointerDown={(e) => handleExtraLipPointerDown(side, index, e)}
                    onDoubleClick={(e) => {
                      e.stopPropagation();
                      onSelectAnchorKey?.(keyStr);
                      onFocusPoint?.(pt, 3);
                    }}
                    onPointerEnter={() => setHoveredKey(keyStr)}
                    onPointerLeave={() => setHoveredKey((curr) => (curr === keyStr ? null : curr))}
                    className="cursor-grab active:cursor-grabbing"
                  >
                    <circle r={hitRadius(22)} fill="transparent" pointerEvents="all" />
                    <title>{`${rawLabel} · X:${Math.round(pt.x)} Y:${Math.round(pt.y)}（拖拽移动，方向键微调）`}</title>
                    {isHovered && !isSelected && !isSecondary && (
                      <circle
                        r={outerR + 4.5 * invScale}
                        fill="none"
                        stroke="rgba(255,255,255,0.75)"
                        strokeWidth={1.5 * invScale}
                        pointerEvents="none"
                      />
                    )}
                    {isCandidateB && !isSelected && !isSecondary && (
                      <circle
                        r={outerR + 5 * invScale}
                        fill="none"
                        stroke="#34d399"
                        strokeWidth={2 * invScale}
                        strokeDasharray={`${3 * invScale} ${2.5 * invScale}`}
                        pointerEvents="none"
                      />
                    )}
                    {isSecondary && (
                      <circle
                        r={outerR + 6.5 * invScale}
                        fill="none"
                        stroke="#fbbf24"
                        strokeWidth={2.4 * invScale}
                        strokeDasharray={`${4 * invScale} ${3 * invScale}`}
                        pointerEvents="none"
                      />
                    )}
                    {isSelected && (
                      <circle
                        r={outerR + 6.5 * invScale}
                        fill="none"
                        stroke="#38bdf8"
                        strokeWidth={2.4 * invScale}
                        strokeDasharray={`${4 * invScale} ${3.5 * invScale}`}
                        pointerEvents="none"
                      />
                    )}
                    <circle
                      r={outerR}
                      fill={
                        hollowNode
                          ? 'rgba(15, 23, 42, 0.10)'
                          : isSelected
                            ? '#0284c7'
                            : isSecondary
                              ? '#d97706'
                              : 'rgba(15, 23, 42, 0.76)'
                      }
                      stroke={isSelected ? '#38bdf8' : isSecondary ? '#fbbf24' : isCandidateB ? '#34d399' : baseColor}
                      strokeWidth={isSelected || isSecondary ? strokeW + 1.1 * invScale : strokeW}
                      pointerEvents="none"
                    />
                    <circle
                      r={innerR}
                      fill={isSelected ? '#38bdf8' : isSecondary ? '#fde68a' : baseColor}
                      pointerEvents="none"
                    />
                    {showLabel && (
                      <text
                        y={isActive ? -(outerR + 18 * invScale) : labelOffset}
                        textAnchor="middle"
                        fill={isSelected ? '#38bdf8' : isSecondary ? '#fde68a' : '#ffffff'}
                        fontSize={12.5 * invScale}
                        fontWeight={isSelected || isSecondary ? '700' : '600'}
                        pointerEvents="none"
                        style={{
                          paintOrder: 'stroke',
                          stroke: '#0f172a',
                          strokeWidth: `${3.5 * invScale}px`,
                        }}
                      >
                        {displayLabel}
                      </text>
                    )}
                    {(isSelected || isActive) && (!isPartFaded || isHovered || isActive) && (
                      <g pointerEvents="none">
                        <rect
                          x={-34 * invScale}
                          y={
                            isActive
                              ? -(outerR + 36 * invScale)
                              : labelOffset - (labelOffset < 0 ? 16 : -6) * invScale
                          }
                          width={68 * invScale}
                          height={14 * invScale}
                          rx={3 * invScale}
                          fill="rgba(14, 165, 233, 0.95)"
                        />
                        <text
                          y={
                            isActive
                              ? -(outerR + 25.5 * invScale)
                              : labelOffset - (labelOffset < 0 ? 5.5 : -16.5) * invScale
                          }
                          textAnchor="middle"
                          fill="#ffffff"
                          fontSize={9.5 * invScale}
                          fontWeight="700"
                        >
                          X:{Math.round(pt.x)} Y:{Math.round(pt.y)}
                        </text>
                      </g>
                    )}
                  </g>
                ),
              });
            });
          });
        }

        const contourExtraGroups = [
          ...(detailedLipAnchors
            ? ([
                { field: 'upperInnerLipExtra' as const, pts: full.upperInnerLipExtra, prefix: 'UI', color: '#fbbf24', isEye: false, sideActive: isMouthTabActive },
                { field: 'lowerInnerLipExtra' as const, pts: full.lowerInnerLipExtra, prefix: 'LI', color: '#fb923c', isEye: false, sideActive: isMouthTabActive },
              ] as const)
            : []),
          ...(showFineEyeNodes
            ? ([
                { field: 'leftUpperLidExtra' as const, pts: full.leftUpperLidExtra, prefix: 'LU', color: '#34d399', isEye: true, sideActive: isLeftEyeTabActive },
                { field: 'leftLowerLidExtra' as const, pts: full.leftLowerLidExtra, prefix: 'LL', color: '#2dd4bf', isEye: true, sideActive: isLeftEyeTabActive },
                { field: 'leftHiddenLidExtra' as const, pts: full.leftHiddenLidExtra, prefix: 'LH', color: '#f59e0b', isEye: true, sideActive: isLeftEyeTabActive },
                { field: 'rightUpperLidExtra' as const, pts: full.rightUpperLidExtra, prefix: 'RU', color: '#34d399', isEye: true, sideActive: isRightEyeTabActive },
                { field: 'rightLowerLidExtra' as const, pts: full.rightLowerLidExtra, prefix: 'RL', color: '#2dd4bf', isEye: true, sideActive: isRightEyeTabActive },
                { field: 'rightHiddenLidExtra' as const, pts: full.rightHiddenLidExtra, prefix: 'RH', color: '#f59e0b', isEye: true, sideActive: isRightEyeTabActive },
              ] as const)
            : []),
          ...(showFineBrowNodes
            ? ([
                { field: 'leftBrowExtra' as const, pts: full.leftBrowExtra, prefix: 'LB', color: '#a5b4fc', isEye: false, sideActive: isBrowsTabActive },
                { field: 'rightBrowExtra' as const, pts: full.rightBrowExtra, prefix: 'RB', color: '#a5b4fc', isEye: false, sideActive: isBrowsTabActive },
              ] as const)
            : []),
          ...(isHairTabActive
            ? ([
                { field: 'hairExtra' as const, pts: full.hairExtra, prefix: 'HR', color: '#f472b6', isEye: false, sideActive: isHairTabActive },
              ] as const)
            : []),
          ...(isFaceTabActive
            ? ([
                { field: 'faceExtra' as const, pts: full.faceExtra, prefix: 'FC', color: '#38bdf8', isEye: false, sideActive: isFaceTabActive },
              ] as const)
            : []),
        ];

        const contourExtraNodes: Array<{ key: string; isSelected: boolean; node: ReactNode }> = [];
        contourExtraGroups.filter((group) => group.sideActive).forEach((group) => {
          group.pts.forEach((pt, index) => {
            const keyStr = `${group.field}:${index}`;
            const isActive = draggingKey === keyStr;
            const isHovered = hoveredKey === keyStr;
            const isSelected = selectedAnchorKey === keyStr;
            const isSecondary = secondaryAnchorKey === keyStr;
            const isCandidateB = Boolean(pickingSecondaryMode && compatibleSecondaryKeys?.has(keyStr));
            const isAnyEyeSelected = Boolean(
              selectedAnchorKey &&
                (selectedAnchorKey === 'leftEye' ||
                  selectedAnchorKey === 'rightEye' ||
                  selectedAnchorKey.startsWith('leftEye') ||
                  selectedAnchorKey.startsWith('rightEye') ||
                  selectedAnchorKey.startsWith('leftUpperLid') ||
                  selectedAnchorKey.startsWith('leftLowerLid') ||
                  selectedAnchorKey.startsWith('leftHiddenLid') ||
                  selectedAnchorKey.startsWith('rightUpperLid') ||
                  selectedAnchorKey.startsWith('rightLowerLid') ||
                  selectedAnchorKey.startsWith('rightHiddenLid') ||
                  selectedAnchorKey.startsWith('leftIris') ||
                  selectedAnchorKey.startsWith('rightIris'))
            );
            const fadedByEye = group.isEye && fadeEyes;
            const nodeOpacity = fadedByEye
              ? 0.05
              : isHovered || isActive || isSelected || isSecondary || isCandidateB
                ? 1
                : group.isEye
                  ? isAnyEyeSelected
                    ? Math.min(0.12, clampedPartOpacity * 0.25)
                    : Math.min(0.38, clampedPartOpacity)
                  : group.sideActive
                    ? clampedPartOpacity
                    : Math.min(0.16, clampedPartOpacity * 0.45);
            const hollowNode = isPartFaded || isActive;
            const outerR = (group.isEye
              ? isActive || isSelected || isSecondary
                ? 4.8
                : isHovered
                  ? 4.2
                  : 3.2
              : isActive || isSelected || isSecondary
                ? 11.5
                : isHovered
                  ? 9.5
                  : 8) * invScale;
            const innerR = (group.isEye ? (isSelected ? 1.6 : 1.1) : hollowNode ? 1.8 : 2.5) * invScale;
            const strokeW = (group.isEye ? (isSelected ? 1.4 : 1.0) : hollowNode ? 1.9 : 2.2) * invScale;
            const rawLbl = `${group.prefix}+${index + 1}`;
            const dispLbl = isSecondary ? `${rawLbl} [B]` : isSelected && secondaryAnchorKey ? `${rawLbl} [A]` : rawLbl;

            contourExtraNodes.push({
              key: keyStr,
              isSelected,
              node: (
                <g
                  key={keyStr}
                  data-vf-anchor=""
                  data-vf-kind="contourExtra"
                  data-vf-key={keyStr}
                  data-vf-field={group.field}
                  data-vf-index={index}
                  data-vf-x={pt.x}
                  data-vf-y={pt.y}
                  data-vf-disabled={fadedByEye ? '1' : undefined}
                  transform={`translate(${pt.x}, ${pt.y})`}
                  opacity={nodeOpacity}
                  pointerEvents={fadedByEye ? 'none' : undefined}
                  onPointerDown={(ev) => handleContourExtraPointerDown(group.field, index, ev)}
                  onDoubleClick={(ev) => {
                    ev.stopPropagation();
                    onSelectAnchorKey?.(keyStr);
                    onFocusPoint?.(pt, 3.6);
                  }}
                  onPointerEnter={() => setHoveredKey(keyStr)}
                  onPointerLeave={() => setHoveredKey((curr) => (curr === keyStr ? null : curr))}
                  className="cursor-grab active:cursor-grabbing"
                >
                  <circle r={hitRadius(group.isEye ? 17 : 24)} fill="transparent" pointerEvents="all" />
                  <title>{`${rawLbl} · X:${Math.round(pt.x)} Y:${Math.round(pt.y)}（拖拽移动，方向键微调）`}</title>
                  {isHovered && !isSelected && !isSecondary && (
                    <circle
                      r={outerR + 4 * invScale}
                      fill="none"
                      stroke="rgba(255,255,255,0.75)"
                      strokeWidth={1.5 * invScale}
                      pointerEvents="none"
                    />
                  )}
                  {isCandidateB && !isSelected && !isSecondary && !group.isEye && (
                    <circle
                      r={outerR + 4.5 * invScale}
                      fill="none"
                      stroke="#34d399"
                      strokeWidth={2 * invScale}
                      strokeDasharray={`${3 * invScale} ${2.5 * invScale}`}
                      pointerEvents="none"
                    />
                  )}
                  {isSecondary && !group.isEye && (
                    <circle
                      r={outerR + 6 * invScale}
                      fill="none"
                      stroke="#fbbf24"
                      strokeWidth={2.2 * invScale}
                      strokeDasharray={`${4 * invScale} ${3 * invScale}`}
                      pointerEvents="none"
                    />
                  )}
                  {isSelected && (
                    <circle
                      r={outerR + (group.isEye ? 3.5 : 6) * invScale}
                      fill="none"
                      stroke="#38bdf8"
                      strokeWidth={2.2 * invScale}
                      strokeDasharray={`${4 * invScale} ${3 * invScale}`}
                      pointerEvents="none"
                    />
                  )}
                  <circle
                    r={outerR}
                    fill={hollowNode ? 'rgba(15, 23, 42, 0.10)' : isSelected ? '#38bdf8' : isSecondary ? '#d97706' : 'rgba(15, 23, 42, 0.78)'}
                    stroke={isSelected ? '#ffffff' : isSecondary ? '#fbbf24' : isCandidateB ? '#34d399' : group.color}
                    strokeWidth={isSelected || isSecondary ? (group.isEye ? strokeW : strokeW + 1 * invScale) : strokeW}
                    pointerEvents="none"
                  />
                  <circle
                    r={innerR}
                    fill={isSelected ? '#ffffff' : isSecondary ? '#fde68a' : group.color}
                    pointerEvents="none"
                  />
                  {(group.isEye
                    ? isHovered || isActive || isSecondary || isSelected
                    : isHovered || isActive || isSelected || isSecondary || (!isPartFaded && group.sideActive && zoom >= 1.6)) && (
                    <text
                      y={isActive ? -(outerR + 16 * invScale) : -12 * invScale}
                      textAnchor="middle"
                      fill={isSelected ? '#38bdf8' : isSecondary ? '#fde68a' : '#ffffff'}
                      fontSize={11 * invScale}
                      fontWeight="700"
                      pointerEvents="none"
                      style={{ paintOrder: 'stroke', stroke: '#0f172a', strokeWidth: `${3.5 * invScale}px` }}
                    >
                      {dispLbl}
                    </text>
                  )}
                  {(isSelected || isActive) && (
                    <g pointerEvents="none">
                      <rect
                        x={-34 * invScale}
                        y={-(outerR + (isActive ? 34 : 30) * invScale)}
                        width={68 * invScale}
                        height={14 * invScale}
                        rx={3 * invScale}
                        fill="rgba(14, 165, 233, 0.95)"
                      />
                      <text
                        y={-(outerR + (isActive ? 23.5 : 19.5) * invScale)}
                        textAnchor="middle"
                        fill="#ffffff"
                        fontSize={9.5 * invScale}
                        fontWeight="700"
                      >
                        X:{Math.round(pt.x)} Y:{Math.round(pt.y)}
                      </text>
                    </g>
                  )}
                </g>
              ),
            });
          });
        });

        const allFaceNodes = [...primaryNodes, ...lipExtraNodes, ...contourExtraNodes];
        const orderedFaceNodes = selectedAnchorKey
          ? [
              ...allFaceNodes.filter((n) => !n.isSelected),
              ...allFaceNodes.filter((n) => n.isSelected),
            ]
          : allFaceNodes;
        return orderedFaceNodes.map((n) => n.node);
      })()}
    </>
  );
}
