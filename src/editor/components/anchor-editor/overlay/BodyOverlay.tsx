import {
  deriveDefaultArmpitPoint,
  deriveDefaultUpperArmEdgePoint,
  FINGER_GROUP_ORDER,
  getEnabledFingersMap,
  solveTwoBoneArmIK,
} from '../../../../player/api/bodyRigEngine';
import {
  type HandKeypoints21,
  type Point2D,
} from '../../../../core/types';
import type {
  BodyDragHandle,
  OverlayContext,
} from './types';

/** Body-rig overlay: torso/arm/leg bones, 21 hand keypoints, IK targets, joint handles (selected joint rendered last). Presentational: all state/handlers arrive via the typed ctx slice. */
export interface BodyOverlayProps {
  ctx: Pick<
  OverlayContext,
  | 'bodyRig'
  | 'bodyDragMode'
  | 'show21HandKeypoints'
  | 'placingEyeStep'
  | 'selectedBodyAnchorId'
  | 'onSelectBodyAnchor'
  | 'selectionLocked'
  | 'onFocusPoint'
  | 'suppressDrag'
  | 'onBackdropDoubleClick'
  | 'svgRef'
  | 'draggingBodyHandle'
  | 'setDraggingBodyHandle'
  | 'hoveredBodyLabel'
  | 'setHoveredBodyLabel'
  | 'activeDragRef'
  | 'full'
  | 'invScale'
  | 'hitRadius'
  | 'clampPoint'
  | 'captureSvgPointer'
  | 'resolveBodyHandleAndPoint'
  | 'handleBodyPointerDown'
  | 'handleNearestAnchorPointerDownCapture'
  | 'clampedPartOpacity'
  | 'isPartFaded'
>;
}

export function BodyOverlay({ ctx }: BodyOverlayProps) {
  const {
    bodyRig,
    bodyDragMode,
    show21HandKeypoints,
    placingEyeStep,
    selectedBodyAnchorId,
    onSelectBodyAnchor,
    selectionLocked,
    onFocusPoint,
    suppressDrag,
    onBackdropDoubleClick,
    svgRef,
    draggingBodyHandle,
    setDraggingBodyHandle,
    hoveredBodyLabel,
    setHoveredBodyLabel,
    activeDragRef,
    full,
    invScale,
    hitRadius,
    clampPoint,
    captureSvgPointer,
    resolveBodyHandleAndPoint,
    handleBodyPointerDown,
    handleNearestAnchorPointerDownCapture,
    clampedPartOpacity,
    isPartFaded,
  } = ctx;
  if (!bodyRig) return null;
  const { neck, chestCenter, pelvis, leftArm, rightArm, leftLeg, rightLeg } = bodyRig.anchors;
  const isIkMode = bodyDragMode === 'ik' || bodyDragMode === 'preview'; // preview: drag nodes, live pose
  const leftSolved =
    isIkMode && bodyRig.ikTargets?.leftWrist
      ? solveTwoBoneArmIK(
          leftArm,
          bodyRig.ikTargets.leftWrist,
          0,
          leftArm.poseClass,
          leftArm.fingerCurls,
          0,
          leftArm.zLayer
        )
      : null;
  const rightSolved =
    isIkMode && bodyRig.ikTargets?.rightWrist
      ? solveTwoBoneArmIK(
          rightArm,
          bodyRig.ikTargets.rightWrist,
          0,
          rightArm.poseClass,
          rightArm.fingerCurls,
          0,
          rightArm.zLayer
        )
      : null;

  const selectedRegion: 'all' | 'torso' | 'leftArm' | 'rightArm' | 'leftLeg' | 'rightLeg' =
    !selectedBodyAnchorId
      ? 'all'
      : selectedBodyAnchorId === 'neck' ||
          selectedBodyAnchorId === 'chest' ||
          selectedBodyAnchorId === 'pelvis'
        ? 'torso'
        : selectedBodyAnchorId === 'l-hip' ||
            selectedBodyAnchorId === 'l-knee' ||
            selectedBodyAnchorId === 'l-ankle' ||
            selectedBodyAnchorId === 'l-foot'
          ? 'leftLeg'
          : selectedBodyAnchorId === 'r-hip' ||
              selectedBodyAnchorId === 'r-knee' ||
              selectedBodyAnchorId === 'r-ankle' ||
              selectedBodyAnchorId === 'r-foot'
            ? 'rightLeg'
            : selectedBodyAnchorId.startsWith('l-') ||
                selectedBodyAnchorId === 'ik-left' ||
                selectedBodyAnchorId.startsWith('leftArm-')
              ? 'leftArm'
              : selectedBodyAnchorId.startsWith('r-') ||
                  selectedBodyAnchorId === 'ik-right' ||
                  selectedBodyAnchorId.startsWith('rightArm-')
                ? 'rightArm'
                : 'all';

  const bodyRegionOpacity = (region: 'torso' | 'leftArm' | 'rightArm' | 'leftLeg' | 'rightLeg') => {
    if (selectedRegion === 'all' || selectedRegion === region) {
      return clampedPartOpacity;
    }
    return Math.min(0.24, clampedPartOpacity * 0.45);
  };

  const HAND_CHAIN_KEYS: Array<Array<Exclude<keyof HandKeypoints21, 'wrist'>>> = [
    ['thumbMcp', 'thumbPip', 'thumbDip', 'thumbTip'],
    ['indexMcp', 'indexPip', 'indexDip', 'indexTip'],
    ['middleMcp', 'middlePip', 'middleDip', 'middleTip'],
    ['ringMcp', 'ringPip', 'ringDip', 'ringTip'],
    ['pinkyMcp', 'pinkyPip', 'pinkyDip', 'pinkyTip'],
  ];

  const renderHand21 = (
    sideKey: 'leftArm' | 'rightArm',
    hk: HandKeypoints21 | undefined,
    strokeColor: string,
    visible: boolean,
    interactive: boolean
  ) => {
    if (!show21HandKeypoints || !hk || !visible) return null;
    const regionOp = bodyRegionOpacity(sideKey);
    const enabledMap = getEnabledFingersMap(bodyRig.anchors[sideKey]);
    return (
      <g pointerEvents={interactive ? 'auto' : 'none'} opacity={regionOp}>
        {HAND_CHAIN_KEYS.map((keys, cIdx) => {
          if (!enabledMap[FINGER_GROUP_ORDER[cIdx]]) return null;
          const chain = [hk.wrist, ...keys.map((k) => hk[k])];
          return (
            <g key={cIdx}>
              <polyline
                points={chain.map((p) => `${p.x},${p.y}`).join(' ')}
                fill="none"
                stroke={strokeColor}
                strokeWidth={(isPartFaded ? 1.5 : 2.0) * invScale}
                strokeLinecap="round"
                strokeLinejoin="round"
                opacity={0.9}
                pointerEvents="none"
              />
              {keys.map((kpKey, jIdx) => {
                const pt = hk[kpKey];
                const isTip = jIdx === 3;
                const nodeId = `${sideKey}-${kpKey}`;
                const hovered = hoveredBodyLabel === nodeId;
                const isSelected = selectedBodyAnchorId === nodeId;
                const isDraggingThis =
                  draggingBodyHandle?.kind === 'handKeypoint' &&
                  draggingBodyHandle.side === sideKey &&
                  draggingBodyHandle.kpKey === kpKey;
                return (
                  <g
                    key={kpKey}
                    data-vf-anchor={interactive ? '' : undefined}
                    data-vf-kind={interactive ? 'body' : undefined}
                    data-vf-key={interactive ? nodeId : undefined}
                    data-vf-x={pt.x}
                    data-vf-y={pt.y}
                    transform={`translate(${pt.x}, ${pt.y})`}
                    onPointerDown={
                      interactive
                        ? (e) =>
                            handleBodyPointerDown(
                              { kind: 'handKeypoint', side: sideKey, kpKey },
                              e,
                              nodeId
                            )
                        : undefined
                    }
                    onDoubleClick={
                      interactive
                        ? (e) => {
                            e.stopPropagation();
                            onSelectBodyAnchor?.(nodeId);
                            onFocusPoint?.(pt, 3.6);
                          }
                        : undefined
                    }
                    onPointerEnter={
                      interactive ? () => setHoveredBodyLabel(nodeId) : undefined
                    }
                    onPointerLeave={
                      interactive
                        ? () => setHoveredBodyLabel((curr) => (curr === nodeId ? null : curr))
                        : undefined
                    }
                    className={interactive ? 'cursor-grab active:cursor-grabbing' : undefined}
                  >
                    {interactive && (
                      <circle
                        r={hitRadius(20)}
                        fill="transparent"
                        pointerEvents="all"
                      />
                    )}
                    <title>{`${nodeId} · X:${Math.round(pt.x)} Y:${Math.round(pt.y)}（拖拽移动，方向键微调）`}</title>
                    {hovered && !isSelected && (
                      <circle
                        r={7.5 * invScale}
                        fill="none"
                        stroke="rgba(255,255,255,0.75)"
                        strokeWidth={1.4 * invScale}
                        pointerEvents="none"
                      />
                    )}
                    {isSelected && (
                      <circle
                        r={7.5 * invScale}
                        fill="none"
                        stroke="#38bdf8"
                        strokeWidth={1.6 * invScale}
                        strokeDasharray={`${3 * invScale} ${2.5 * invScale}`}
                        pointerEvents="none"
                      />
                    )}
                    <circle
                      r={((isTip ? 3.8 : 2.6) + (hovered || isSelected ? 1.4 : 0)) * invScale}
                      fill={
                        isPartFaded || isDraggingThis
                          ? 'rgba(15, 23, 42, 0.14)'
                          : isTip
                            ? '#ffffff'
                            : strokeColor
                      }
                      stroke={hovered || isSelected ? '#ffffff' : isPartFaded ? strokeColor : '#0f172a'}
                      strokeWidth={(isPartFaded ? 1.3 : 1.1) * invScale}
                      pointerEvents="none"
                    />
                    {(isPartFaded || isDraggingThis) && (
                      <circle r={1.0 * invScale} fill={strokeColor} pointerEvents="none" />
                    )}
                  </g>
                );
              })}
            </g>
          );
        })}
      </g>
    );
  };

  const renderJoint = (
    id: string,
    pt: Point2D,
    label: string,
    color: string,
    radius: number,
    handle: BodyDragHandle,
    subLabel?: string
  ) => {
    const hovered = hoveredBodyLabel === id;
    const isSelected = selectedBodyAnchorId === id;
    const isDraggingThis =
      draggingBodyHandle !== null &&
      ((draggingBodyHandle.kind === 'torso' && handle.kind === 'torso' && draggingBodyHandle.key === handle.key) ||
        (draggingBodyHandle.kind === 'arm' &&
          handle.kind === 'arm' &&
          draggingBodyHandle.side === handle.side &&
          draggingBodyHandle.joint === handle.joint) ||
        (draggingBodyHandle.kind === 'leg' &&
          handle.kind === 'leg' &&
          draggingBodyHandle.side === handle.side &&
          draggingBodyHandle.joint === handle.joint) ||
        (draggingBodyHandle.kind === 'ik' && handle.kind === 'ik' && draggingBodyHandle.side === handle.side));
    const hollow = isPartFaded || isDraggingThis;
    const showJointLabels = !isPartFaded || hovered || isDraggingThis;
    return (
      <g
        key={id}
        data-vf-anchor=""
        data-vf-kind="body"
        data-vf-key={id}
        data-vf-x={pt.x}
        data-vf-y={pt.y}
        transform={`translate(${pt.x}, ${pt.y})`}
        onPointerDown={(e) => handleBodyPointerDown(handle, e, id, pt)}
        onDoubleClick={(e) => {
          e.stopPropagation();
          onSelectBodyAnchor?.(id);
          onFocusPoint?.(
            pt,
            id.includes('armpit') ||
              id.includes('shoulder-top') ||
              id.includes('wrist') ||
              id.includes('palm')
              ? 3.2
              : 2.8
          );
        }}
        onPointerEnter={() => setHoveredBodyLabel(id)}
        onPointerLeave={() => setHoveredBodyLabel((curr) => (curr === id ? null : curr))}
        className="cursor-grab active:cursor-grabbing"
      >
        <circle
          r={hitRadius(Math.max(28, radius * 2.4))}
          fill="transparent"
          pointerEvents="all"
        />
        <title>{`${label} · X:${Math.round(pt.x)} Y:${Math.round(pt.y)}（拖拽移动，双击聚焦，方向键微调）`}</title>
        {hovered && !isSelected && (
          <circle
            r={(radius + 5) * invScale}
            fill="none"
            stroke="rgba(255,255,255,0.7)"
            strokeWidth={1.6 * invScale}
            pointerEvents="none"
          />
        )}
        {isSelected && (
          <circle
            r={(radius + 6) * invScale}
            fill="none"
            stroke="#38bdf8"
            strokeWidth={2.2 * invScale}
            strokeDasharray={`${5 * invScale} ${3.5 * invScale}`}
            pointerEvents="none"
          />
        )}
        <circle
          r={(hovered || isSelected ? radius + 2.2 : radius) * invScale}
          fill={hollow ? 'rgba(15, 23, 42, 0.12)' : 'rgba(15, 23, 42, 0.78)'}
          stroke={isSelected ? '#38bdf8' : color}
          strokeWidth={(hollow ? 2.2 : 3.0) * invScale}
          pointerEvents="none"
        />
        <circle
          r={Math.max(1.8, hollow ? 1.8 : radius * 0.35) * invScale}
          fill={isSelected ? '#38bdf8' : color}
          pointerEvents="none"
        />
        {showJointLabels && (
          <text
            y={-(radius + (isDraggingThis ? 30 : 8)) * invScale}
            textAnchor="middle"
            fill={isSelected ? '#7dd3fc' : '#ffffff'}
            fontSize={16 * invScale}
            fontWeight={isSelected ? '700' : '600'}
            pointerEvents="none"
            style={{
              paintOrder: 'stroke',
              stroke: '#0f172a',
              strokeWidth: `${4 * invScale}px`,
            }}
          >
            {label}
          </text>
        )}
        {(isSelected || isDraggingThis) && (
          <g pointerEvents="none">
            <rect
              x={-34 * invScale}
              y={-(radius + (isDraggingThis ? 48 : 26)) * invScale}
              width={68 * invScale}
              height={14 * invScale}
              rx={3 * invScale}
              fill="rgba(14, 165, 233, 0.95)"
            />
            <text
              y={-(radius + (isDraggingThis ? 37.5 : 15.5)) * invScale}
              textAnchor="middle"
              fill="#ffffff"
              fontSize={9.5 * invScale}
              fontWeight="700"
            >
              X:{Math.round(pt.x)} Y:{Math.round(pt.y)}
            </text>
          </g>
        )}
        {subLabel && showJointLabels && (
          <text
            y={(radius + 17) * invScale}
            textAnchor="middle"
            fill={color}
            fontSize={12.5 * invScale}
            fontWeight="600"
            pointerEvents="none"
            style={{
              paintOrder: 'stroke',
              stroke: '#0f172a',
              strokeWidth: `${3.5 * invScale}px`,
            }}
          >
            {subLabel}
          </text>
        )}
      </g>
    );
  };

  const lArmpit =
    leftArm.armpit ?? deriveDefaultArmpitPoint(leftArm, chestCenter, rightArm.shoulder);
  const rArmpit =
    rightArm.armpit ?? deriveDefaultArmpitPoint(rightArm, chestCenter, leftArm.shoulder);
  const lUpperEdge =
    leftArm.upperArmEdge ??
    deriveDefaultUpperArmEdgePoint(leftArm, neck, chestCenter, rightArm.shoulder);
  const rUpperEdge =
    rightArm.upperArmEdge ??
    deriveDefaultUpperArmEdgePoint(rightArm, neck, chestCenter, leftArm.shoulder);
  const lWaistGuideY = Math.min(960, (lArmpit.y + pelvis.y) * 0.55);
  const rWaistGuideY = Math.min(960, (rArmpit.y + pelvis.y) * 0.55);

  const lDisplay = leftSolved ?? {
    shoulder: leftArm.shoulder,
    elbow: leftArm.elbow,
    wrist: leftArm.wrist,
    palmCenter: leftArm.palmCenter ?? leftArm.wrist,
    handKeypoints: leftArm.handKeypoints,
    poseClass: leftArm.poseClass,
    zLayer: leftArm.zLayer ?? 'front-of-torso',
  };
  const rDisplay = rightSolved ?? {
    shoulder: rightArm.shoulder,
    elbow: rightArm.elbow,
    wrist: rightArm.wrist,
    palmCenter: rightArm.palmCenter ?? rightArm.wrist,
    handKeypoints: rightArm.handKeypoints,
    poseClass: rightArm.poseClass,
    zLayer: rightArm.zLayer ?? 'front-of-torso',
  };

  return (
    <svg
      ref={svgRef}
      viewBox="0 0 1000 1000"
      preserveAspectRatio="none"
      onPointerDown={(e) => {
        if (suppressDrag || e.button === 1 || activeDragRef.current) return;
        if (selectionLocked && selectedBodyAnchorId) {
          const locked = resolveBodyHandleAndPoint(bodyRig, selectedBodyAnchorId);
          const pt = clampPoint(e.clientX, e.clientY);
          if (locked && pt) {
            e.preventDefault();
            e.stopPropagation();
            captureSvgPointer(e.pointerId);
            activeDragRef.current = {
              kind: 'body',
              handle: locked.handle,
              pointerId: e.pointerId,
              startPt: pt,
              origPt: { ...locked.pt },
            };
            setDraggingBodyHandle(locked.handle);
            return;
          }
        }
        if (e.target === svgRef.current && !selectionLocked) {
          onSelectBodyAnchor?.(null);
        }
      }}
      onDoubleClick={(e) => {
        if (suppressDrag || placingEyeStep !== 'idle') return;
        if (e.target !== svgRef.current) return;
        const pt = clampPoint(e.clientX, e.clientY);
        if (pt) onBackdropDoubleClick?.(pt);
      }}
      onPointerDownCapture={handleNearestAnchorPointerDownCapture}
      role="application"
      aria-label="身体锚点编辑画布：拖拽锚点移动，方向键微调选中锚点，Esc 取消选中"
      style={{
        userSelect: 'none',
        WebkitUserSelect: 'none',
        WebkitTouchCallout: 'none',
      }}
      className={`absolute inset-0 z-10 h-full w-full touch-none select-none ${
        suppressDrag ? 'pointer-events-none' : ''
      } ${draggingBodyHandle ? 'cursor-grabbing' : ''}`}
    >
      {/* Spine Midline Hierarchy */}
      <polyline
        points={`${pelvis.x},${pelvis.y} ${chestCenter.x},${chestCenter.y} ${neck.x},${neck.y}`}
        fill="none"
        stroke="rgba(167, 139, 250, 0.9)"
        strokeWidth={(isPartFaded ? 2.8 : 4.2) * invScale}
        strokeLinecap="round"
        strokeLinejoin="round"
        opacity={bodyRegionOpacity('torso')}
        pointerEvents="none"
      />

      {/* Custom Shoulder Upper-Edge, Armpit Seam & Torso Protection Boundary Guides */}
      {bodyRig.partVisibility.leftArm && (
        <polyline
          points={`${neck.x},${neck.y} ${lUpperEdge.x},${lUpperEdge.y} ${lDisplay.shoulder.x},${lDisplay.shoulder.y} ${lArmpit.x},${lArmpit.y} ${lArmpit.x},${lWaistGuideY}`}
          fill="none"
          stroke="rgba(250, 204, 21, 0.78)"
          strokeWidth={(isPartFaded ? 1.8 : 2.6) * invScale}
          strokeDasharray={`${6 * invScale} ${5 * invScale}`}
          strokeLinecap="round"
          strokeLinejoin="round"
          opacity={bodyRegionOpacity('leftArm')}
          pointerEvents="none"
        />
      )}
      {bodyRig.partVisibility.rightArm && (
        <polyline
          points={`${neck.x},${neck.y} ${rUpperEdge.x},${rUpperEdge.y} ${rDisplay.shoulder.x},${rDisplay.shoulder.y} ${rArmpit.x},${rArmpit.y} ${rArmpit.x},${rWaistGuideY}`}
          fill="none"
          stroke="rgba(250, 204, 21, 0.78)"
          strokeWidth={(isPartFaded ? 1.8 : 2.6) * invScale}
          strokeDasharray={`${6 * invScale} ${5 * invScale}`}
          strokeLinecap="round"
          strokeLinejoin="round"
          opacity={bodyRegionOpacity('rightArm')}
          pointerEvents="none"
        />
      )}

      {/* Left & Right Arm Bone Hierarchies */}
      {bodyRig.partVisibility.leftArm && (
        <g pointerEvents="none" opacity={bodyRegionOpacity('leftArm')}>
          <polyline
            points={`${chestCenter.x},${chestCenter.y} ${lDisplay.shoulder.x},${lDisplay.shoulder.y} ${lDisplay.elbow.x},${lDisplay.elbow.y} ${lDisplay.wrist.x},${lDisplay.wrist.y} ${lDisplay.palmCenter.x},${lDisplay.palmCenter.y}`}
            fill="none"
            stroke="#22d3ee"
            strokeWidth={(isPartFaded ? 2.6 : 4.2) * invScale}
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeDasharray={lDisplay.zLayer === 'behind-torso' ? `${8 * invScale} ${6 * invScale}` : undefined}
          />
        </g>
      )}
      {bodyRig.partVisibility.rightArm && (
        <g pointerEvents="none" opacity={bodyRegionOpacity('rightArm')}>
          <polyline
            points={`${chestCenter.x},${chestCenter.y} ${rDisplay.shoulder.x},${rDisplay.shoulder.y} ${rDisplay.elbow.x},${rDisplay.elbow.y} ${rDisplay.wrist.x},${rDisplay.wrist.y} ${rDisplay.palmCenter.x},${rDisplay.palmCenter.y}`}
            fill="none"
            stroke="#fb923c"
            strokeWidth={(isPartFaded ? 2.6 : 4.2) * invScale}
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeDasharray={rDisplay.zLayer === 'behind-torso' ? `${8 * invScale} ${6 * invScale}` : undefined}
          />
        </g>
      )}

      {/* Left & Right Leg Bone Hierarchies */}
      {leftLeg?.visible && (
        <g pointerEvents="none" opacity={bodyRegionOpacity('leftLeg')}>
          <polyline
            points={`${pelvis.x},${pelvis.y} ${leftLeg.hip.x},${leftLeg.hip.y} ${leftLeg.knee.x},${leftLeg.knee.y} ${leftLeg.ankle.x},${leftLeg.ankle.y} ${(leftLeg.footCenter ?? leftLeg.ankle).x},${(leftLeg.footCenter ?? leftLeg.ankle).y}`}
            fill="none"
            stroke="#34d399"
            strokeWidth={(isPartFaded ? 2.6 : 4.2) * invScale}
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeDasharray={leftLeg.zLayer === 'behind-torso' ? `${8 * invScale} ${6 * invScale}` : undefined}
          />
        </g>
      )}
      {rightLeg?.visible && (
        <g pointerEvents="none" opacity={bodyRegionOpacity('rightLeg')}>
          <polyline
            points={`${pelvis.x},${pelvis.y} ${rightLeg.hip.x},${rightLeg.hip.y} ${rightLeg.knee.x},${rightLeg.knee.y} ${rightLeg.ankle.x},${rightLeg.ankle.y} ${(rightLeg.footCenter ?? rightLeg.ankle).x},${(rightLeg.footCenter ?? rightLeg.ankle).y}`}
            fill="none"
            stroke="#f472b6"
            strokeWidth={(isPartFaded ? 2.6 : 4.2) * invScale}
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeDasharray={rightLeg.zLayer === 'behind-torso' ? `${8 * invScale} ${6 * invScale}` : undefined}
          />
        </g>
      )}

      {/* 21 Hand Keypoints per hand */}
      {renderHand21(
        'leftArm',
        lDisplay.handKeypoints,
        '#22d3ee',
        bodyRig.partVisibility.leftArm && bodyRig.partVisibility.leftHand,
        !isIkMode
      )}
      {renderHand21(
        'rightArm',
        rDisplay.handKeypoints,
        '#fb923c',
        bodyRig.partVisibility.rightArm && bodyRig.partVisibility.rightHand,
        !isIkMode
      )}

      {(() => {
        const allJointEntries: Array<{
          id: string;
          region: 'torso' | 'leftArm' | 'rightArm' | 'leftLeg' | 'rightLeg';
          pt: Point2D;
          label: string;
          color: string;
          radius: number;
          handle: BodyDragHandle;
          subLabel?: string;
        }> = [
          { id: 'neck', region: 'torso', pt: neck, label: 'Neck', color: '#a78bfa', radius: isIkMode ? 10 : 11, handle: { kind: 'torso', key: 'neck' } },
          { id: 'chest', region: 'torso', pt: chestCenter, label: 'Chest', color: '#a78bfa', radius: isIkMode ? 11 : 12, handle: { kind: 'torso', key: 'chestCenter' } },
          { id: 'pelvis', region: 'torso', pt: pelvis, label: 'Pelvis', color: '#a78bfa', radius: isIkMode ? 11 : 12, handle: { kind: 'torso', key: 'pelvis' } },
        ];

        if (bodyRig.partVisibility.leftArm) {
          allJointEntries.push(
            { id: 'l-shoulder-top', region: 'leftArm', pt: lUpperEdge, label: 'L Top Edge', color: '#fde047', radius: isIkMode ? 9.5 : 10, handle: { kind: 'arm', side: 'leftArm', joint: 'upperArmEdge' } },
            { id: 'l-shoulder', region: 'leftArm', pt: isIkMode ? lDisplay.shoulder : leftArm.shoulder, label: isIkMode ? 'L Shld' : 'L Shoulder', color: '#22d3ee', radius: isIkMode ? 10.5 : 12, handle: { kind: 'arm', side: 'leftArm', joint: 'shoulder' } },
            { id: 'l-armpit', region: 'leftArm', pt: lArmpit, label: 'L Armpit', color: '#facc15', radius: isIkMode ? 9.5 : 10, handle: { kind: 'arm', side: 'leftArm', joint: 'armpit' } },
            { id: 'l-elbow', region: 'leftArm', pt: isIkMode ? lDisplay.elbow : leftArm.elbow, label: 'L Elbow', color: '#22d3ee', radius: bodyDragMode === 'preview' ? 14 : isIkMode ? 9.5 : 11, handle: { kind: 'arm', side: 'leftArm', joint: 'elbow' } },
          );
          if (bodyDragMode === 'preview' && leftArm.palmCenter) {
            allJointEntries.push({ id: 'l-palm', region: 'leftArm', pt: lDisplay.palmCenter, label: 'L Hand', color: '#67e8f9', radius: 13, handle: { kind: 'arm', side: 'leftArm', joint: 'palmCenter' } });
          }
          if (isIkMode) {
            allJointEntries.push({
              id: 'ik-left',
              region: 'leftArm',
              pt: lDisplay.wrist,
              label: 'L IK Wrist',
              color: '#22d3ee',
              radius: 15,
              handle: { kind: 'ik', side: 'left' },
              subLabel: `${Math.round(leftArm.confidence * 100)}% · ${lDisplay.poseClass}`,
            });
          } else {
            allJointEntries.push({
              id: 'l-wrist',
              region: 'leftArm',
              pt: leftArm.wrist,
              label: 'L Wrist',
              color: '#22d3ee',
              radius: 12,
              handle: { kind: 'arm', side: 'leftArm', joint: 'wrist' },
            });
            if (leftArm.palmCenter) {
              allJointEntries.push({
                id: 'l-palm',
                region: 'leftArm',
                pt: leftArm.palmCenter,
                label: 'L Palm',
                color: '#67e8f9',
                radius: 8.5,
                handle: { kind: 'arm', side: 'leftArm', joint: 'palmCenter' },
              });
            }
          }
        }

        if (bodyRig.partVisibility.rightArm) {
          allJointEntries.push(
            { id: 'r-shoulder-top', region: 'rightArm', pt: rUpperEdge, label: 'R Top Edge', color: '#fde047', radius: isIkMode ? 9.5 : 10, handle: { kind: 'arm', side: 'rightArm', joint: 'upperArmEdge' } },
            { id: 'r-shoulder', region: 'rightArm', pt: isIkMode ? rDisplay.shoulder : rightArm.shoulder, label: isIkMode ? 'R Shld' : 'R Shoulder', color: '#fb923c', radius: isIkMode ? 10.5 : 12, handle: { kind: 'arm', side: 'rightArm', joint: 'shoulder' } },
            { id: 'r-armpit', region: 'rightArm', pt: rArmpit, label: 'R Armpit', color: '#facc15', radius: isIkMode ? 9.5 : 10, handle: { kind: 'arm', side: 'rightArm', joint: 'armpit' } },
            { id: 'r-elbow', region: 'rightArm', pt: isIkMode ? rDisplay.elbow : rightArm.elbow, label: 'R Elbow', color: '#fb923c', radius: bodyDragMode === 'preview' ? 14 : isIkMode ? 9.5 : 11, handle: { kind: 'arm', side: 'rightArm', joint: 'elbow' } },
          );
          if (bodyDragMode === 'preview' && rightArm.palmCenter) {
            allJointEntries.push({ id: 'r-palm', region: 'rightArm', pt: rDisplay.palmCenter, label: 'R Hand', color: '#fdba74', radius: 13, handle: { kind: 'arm', side: 'rightArm', joint: 'palmCenter' } });
          }
          if (isIkMode) {
            allJointEntries.push({
              id: 'ik-right',
              region: 'rightArm',
              pt: rDisplay.wrist,
              label: 'R IK Wrist',
              color: '#fb923c',
              radius: 15,
              handle: { kind: 'ik', side: 'right' },
              subLabel: `${Math.round(rightArm.confidence * 100)}% · ${rDisplay.poseClass}`,
            });
          } else {
            allJointEntries.push({
              id: 'r-wrist',
              region: 'rightArm',
              pt: rightArm.wrist,
              label: 'R Wrist',
              color: '#fb923c',
              radius: 12,
              handle: { kind: 'arm', side: 'rightArm', joint: 'wrist' },
            });
            if (rightArm.palmCenter) {
              allJointEntries.push({
                id: 'r-palm',
                region: 'rightArm',
                pt: rightArm.palmCenter,
                label: 'R Palm',
                color: '#fdba74',
                radius: 8.5,
                handle: { kind: 'arm', side: 'rightArm', joint: 'palmCenter' },
              });
            }
          }
        }

        if (leftLeg?.visible) {
          allJointEntries.push(
            { id: 'l-hip', region: 'leftLeg', pt: leftLeg.hip, label: 'L Hip', color: '#34d399', radius: 10, handle: { kind: 'leg', side: 'leftLeg', joint: 'hip' } },
            { id: 'l-knee', region: 'leftLeg', pt: leftLeg.knee, label: 'L Knee', color: '#34d399', radius: 10, handle: { kind: 'leg', side: 'leftLeg', joint: 'knee' } },
            { id: 'l-ankle', region: 'leftLeg', pt: leftLeg.ankle, label: 'L Ankle', color: '#34d399', radius: 10, handle: { kind: 'leg', side: 'leftLeg', joint: 'ankle' } },
          );
          if (leftLeg.footCenter) {
            allJointEntries.push({
              id: 'l-foot',
              region: 'leftLeg',
              pt: leftLeg.footCenter,
              label: 'L Foot',
              color: '#6ee7b7',
              radius: 8.5,
              handle: { kind: 'leg', side: 'leftLeg', joint: 'footCenter' },
            });
          }
        }

        if (rightLeg?.visible) {
          allJointEntries.push(
            { id: 'r-hip', region: 'rightLeg', pt: rightLeg.hip, label: 'R Hip', color: '#f472b6', radius: 10, handle: { kind: 'leg', side: 'rightLeg', joint: 'hip' } },
            { id: 'r-knee', region: 'rightLeg', pt: rightLeg.knee, label: 'R Knee', color: '#f472b6', radius: 10, handle: { kind: 'leg', side: 'rightLeg', joint: 'knee' } },
            { id: 'r-ankle', region: 'rightLeg', pt: rightLeg.ankle, label: 'R Ankle', color: '#f472b6', radius: 10, handle: { kind: 'leg', side: 'rightLeg', joint: 'ankle' } },
          );
          if (rightLeg.footCenter) {
            allJointEntries.push({
              id: 'r-foot',
              region: 'rightLeg',
              pt: rightLeg.footCenter,
              label: 'R Foot',
              color: '#f9a8d4',
              radius: 8.5,
              handle: { kind: 'leg', side: 'rightLeg', joint: 'footCenter' },
            });
          }
        }

        // Render non-selected joints first, then selected joint LAST on top so overlapping anchors never steal pointer grabs
        const orderedJoints = selectedBodyAnchorId
          ? [
              ...allJointEntries.filter((j) => j.id !== selectedBodyAnchorId),
              ...allJointEntries.filter((j) => j.id === selectedBodyAnchorId),
            ]
          : allJointEntries;

        return orderedJoints.map((j) => (
          <g key={j.id} opacity={bodyRegionOpacity(j.region)}>
            {renderJoint(j.id, j.pt, j.label, j.color, j.radius, j.handle, j.subLabel)}
          </g>
        ));
      })()}
    </svg>
  );
}
